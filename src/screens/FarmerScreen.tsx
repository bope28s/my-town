import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import type {
  FarmerBasketId,
  FarmerCareId,
  FarmerCropId,
  FarmerLayoutId,
  FarmerPlant,
  FarmerRibbonId,
  FarmerTagId,
  FarmerWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  BASKET_BY_ID,
  CARE_BY_ID,
  CROP_BY_ID,
  FARMER_BASKETS,
  FARMER_CARE,
  FARMER_CROPS,
  FARMER_LIMITS,
  FARMER_LAYOUTS,
  FARMER_RIBBONS,
  FARMER_TAGS,
  LAYOUT_BY_ID,
  RIBBON_BY_ID,
  TAG_BY_ID,
  completeFarmerConditions,
  evaluateFarmerOrder,
  harvestableIndices,
  nextCareOf,
  resizeFarmerPlants,
  sanitizeFarmerPayload,
  suggestFarmerTitle,
} from '../data/farmer';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import { rrPath, starPath } from '../render/canvas';
import { drawFarmerArtInBox, farmerBasketBox } from '../render/farmer';
import { assetUrl, assetSize, getImage, hasImage } from '../assets';
import { sound } from '../audio/sound';

type Step = 1 | 2 | 3;

interface FarmerDraftData {
  step: Step;
  layout: FarmerLayoutId;
  plants: FarmerPlant[];
  harvested: FarmerCropId[];
  basket: FarmerBasketId;
  ribbon: FarmerRibbonId;
  tag: FarmerTagId;
  tool: FarmerCareId;
  seed: FarmerCropId;
  history: Array<{ plants: FarmerPlant[]; harvested: FarmerCropId[] }>;
}

/** 캔버스 논리 좌표 (16:9) — CSS 로 무대 안에 비율을 지켜 맞춘다 */
const FW = 1000;
const FH = 560;
const DPR = 2;
const STAGE_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

interface PlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 텃밭 구획 4칸(2×2) · 6칸(3×2) 의 밭 칸 자리 */
function plotRectsFor(layout: FarmerLayoutId): PlotRect[] {
  const count = LAYOUT_BY_ID[layout]?.count ?? 4;
  const cols = count === 6 ? 3 : 2;
  const rows = 2;
  const area = { x: 30, y: 58, w: 610, h: 478 };
  const gap = 16;
  const cw = (area.w - gap * (cols - 1)) / cols;
  const ch = (area.h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return { x: area.x + c * (cw + gap), y: area.y + r * (ch + gap), w: cw, h: ch };
  });
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  dur: number;
  color: string;
  size: number;
  kind: 'drop' | 'spark' | 'seed';
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** 가로 스크롤 줄 — 내용이 넘칠 때만 양끝 화살표(스크롤 단서)를 보여 준다 */
function HScroll({ className = '', testId, children }: { className?: string; testId: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [ov, setOv] = useState({ left: false, right: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max > 2 && el.scrollLeft < max - 2;
    setOv((cur) => (cur.left === left && cur.right === right ? cur : { left, right }));
  };
  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);
  const nudge = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(110, el.clientWidth - 8);
    el.scrollLeft = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + dir * step));
    update();
  };
  return (
    <div className={`h-scroll-wrap ${ov.left ? 'more-left' : ''} ${ov.right ? 'more-right' : ''}`}>
      {ov.left && (
        <button type="button" className="h-scroll-arrow left" data-testid={`${testId}-left`} aria-label="왼쪽으로 더 보기" onClick={() => nudge(-1)}>
          <Icon name="arrowLeft" size={14} />
        </button>
      )}
      <div className={`h-scroll ${className}`} ref={ref} onScroll={update} data-testid={testId}>
        {children}
      </div>
      {ov.right && (
        <button type="button" className="h-scroll-arrow right" data-testid={`${testId}-right`} aria-label="오른쪽으로 더 보기" onClick={() => nudge(1)}>
          <Icon name="arrowRight" size={14} />
        </button>
      )}
    </div>
  );
}

/** 작물 PNG 를 상자 안에 비율을 지켜 그린다 */
function drawCropImage(ctx: CanvasRenderingContext2D, crop: FarmerCropId, cx: number, cy: number, maxW: number, maxH: number, alpha = 1): void {
  const def = CROP_BY_ID[crop];
  if (!def) return;
  const img = getImage(def.asset);
  const sz = hasImage(def.asset) ? assetSize(def.asset) : { w: 1, h: 1 };
  const aspect = sz.w / Math.max(1, sz.h);
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
}

/** 2단계 돌봄 표시 — 햇빛 · 물 · 영양 흙 작은 원형 배지 */
function drawCareBadge(ctx: CanvasRenderingContext2D, care: FarmerCareId, cx: number, cy: number, r: number): void {
  const color = care === 'sun' ? '#F2B33D' : care === 'water' ? '#6FB4E0' : '#B08055';
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.2);
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  if (care === 'sun') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.54, cy + Math.sin(a) * r * 0.54);
      ctx.lineTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
      ctx.stroke();
    }
  } else if (care === 'water') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.52);
    ctx.bezierCurveTo(cx + r * 0.5, cy - r * 0.04, cx + r * 0.42, cy + r * 0.46, cx, cy + r * 0.46);
    ctx.bezierCurveTo(cx - r * 0.42, cy + r * 0.46, cx - r * 0.5, cy - r * 0.04, cx, cy - r * 0.52);
    ctx.fill();
  } else {
    // 영양 흙: 흙더미 + 작은 싹
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.3, r * 0.5, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.2);
    ctx.lineTo(cx, cy - r * 0.28);
    ctx.lineWidth = Math.max(1.5, r * 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.2, cy - r * 0.26, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.2, cy - r * 0.34, r * 0.24, r * 0.14, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 밭 한 칸에 흙·작물(성장 단계)·돌봄 표시를 그린다 */
function drawPlot(ctx: CanvasRenderingContext2D, r: PlotRect, plant: FarmerPlant, step: Step, popScale = 1, pulse = 0): void {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  ctx.save();
  // 밭 그림자
  ctx.fillStyle = 'rgba(60, 44, 32, 0.22)';
  rrPath(ctx, r.x + 5, r.y + 10, r.w, r.h, 28);
  ctx.fill();
  // 흙 두둑
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(popScale, popScale);
  ctx.translate(-cx, -cy);
  const soil = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  soil.addColorStop(0, '#C4996F');
  soil.addColorStop(0.45, '#B0845B');
  soil.addColorStop(1, '#8D6446');
  rrPath(ctx, r.x, r.y, r.w, r.h, 28);
  ctx.fillStyle = soil;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#D9B88F';
  ctx.stroke();
  // 흙 결 점박이
  ctx.save();
  rrPath(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 24);
  ctx.clip();
  for (let i = 0; i < 26; i++) {
    const px = r.x + ((i * 97 + 31) % 100) / 100 * r.w;
    const py = r.y + ((i * 53 + 17) % 100) / 100 * r.h;
    ctx.beginPath();
    ctx.ellipse(px, py, 5 + (i % 3) * 2, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(110, 76, 48, 0.35)' : 'rgba(232, 200, 160, 0.25)';
    ctx.fill();
  }
  ctx.restore();

  if (!plant.crop) {
    // 빈 밭 — 점선 테두리와 씨앗 구멍
    ctx.save();
    ctx.setLineDash([9, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.55)';
    rrPath(ctx, r.x + 14, r.y + 14, r.w - 28, r.h - 28, 20);
    ctx.stroke();
    ctx.restore();
    const holeR = Math.min(30, r.h * 0.14);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, holeR, holeR * 0.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(96, 64, 40, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 6);
    ctx.lineTo(cx + 12, cy + 6);
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx, cy + 18);
    ctx.stroke();
  } else if (plant.growth === 0) {
    // 씨앗 — 흙더미와 씨앗 알갱이
    const g = ctx.createLinearGradient(0, cy - 26, 0, cy + 34);
    g.addColorStop(0, '#9E7250');
    g.addColorStop(1, '#7B563B');
    ctx.beginPath();
    ctx.ellipse(cx, cy + 14, r.w * 0.2, r.h * 0.14, 0, Math.PI, Math.PI * 2);
    ctx.ellipse(cx, cy + 14, r.w * 0.2, r.h * 0.08, 0, 0, Math.PI);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#D9B88F';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#F2DCA8';
    for (const [dx, dy] of [[-10, 4], [6, -2], [12, 8]] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dx, cy + 6 + dy, 6, 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 갓 돋은 싹 끝
    ctx.strokeStyle = '#7FAE6E';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 4);
    ctx.quadraticCurveTo(cx - 2, cy - 10, cx + 3, cy - 18);
    ctx.stroke();
  } else if (plant.growth === 1) {
    // 새싹 — 줄기와 두 잎
    ctx.strokeStyle = '#6FA65F';
    ctx.lineWidth = Math.max(5, r.h * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 26);
    ctx.quadraticCurveTo(cx - 4, cy + 4, cx, cy - 18);
    ctx.stroke();
    ctx.fillStyle = '#8CC47A';
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * 22, cy - 18 - (dir === 1 ? 6 : 0), 24, 13, dir * -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5E9152';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  } else if (plant.growth === 2) {
    // 꽃 — 키 큰 줄기와 꽃송이
    const col = CROP_BY_ID[plant.crop]?.hex ?? '#F28FA8';
    ctx.strokeStyle = '#6FA65F';
    ctx.lineWidth = Math.max(5, r.h * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 34);
    ctx.quadraticCurveTo(cx - 5, cy + 6, cx, cy - 22);
    ctx.stroke();
    ctx.fillStyle = '#8CC47A';
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * 24, cy + 10, 26, 13, dir * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // 꽃잎 6장 + 꽃심
    const fr = Math.min(34, r.h * 0.16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * fr, cy - 30 + Math.sin(a) * fr, fr * 0.62, fr * 0.42, a, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 62, 48, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy - 30, fr * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = '#F6D86B';
    ctx.fill();
  } else {
    // 열매 — 다 자란 작물 PNG (수확한 자리면 흐리게 + 체크)
    const picked = !!plant.harvested;
    ctx.save();
    ctx.globalAlpha = picked ? 0.32 : 1;
    drawCropImage(ctx, plant.crop, cx, cy - 4, r.w * 0.62, r.h * 0.7);
    ctx.restore();
    if (picked) {
      // 수확한 자리 — 초록 체크 배지
      ctx.beginPath();
      ctx.arc(cx + r.w * 0.24, cy - r.h * 0.26, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#7FAE6E';
      ctx.fill();
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + r.w * 0.24 - 8, cy - r.h * 0.26 + 1);
      ctx.lineTo(cx + r.w * 0.24 - 2, cy - r.h * 0.26 + 7);
      ctx.lineTo(cx + r.w * 0.24 + 9, cy - r.h * 0.26 - 6);
      ctx.stroke();
    } else if (step === 3) {
      // 수확 기다리는 반짝임 고리
      ctx.save();
      ctx.strokeStyle = `rgba(255, 224, 130, ${0.65 + 0.3 * Math.sin(pulse * Math.PI * 2)})`;
      ctx.lineWidth = 6;
      rrPath(ctx, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 24);
      ctx.stroke();
      ctx.fillStyle = '#FFE08A';
      for (const [dx, dy] of [[-0.3, -0.3], [0.32, -0.22], [0.26, 0.3]] as const) {
        starPath(ctx, cx + dx * r.w, cy + dy * r.h, 4, 11, 4, pulse * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();

  // 2단계 — 다음에 필요한 돌봄 배지
  if (step === 2 && plant.crop && plant.growth < 3) {
    const need = nextCareOf(plant);
    if (need) drawCareBadge(ctx, need, r.x + r.w - 26, r.y + 26, 20);
  }
  ctx.restore();
}

/**
 * v3 7단계 — 농부(햇살 농장) 3단계 미니게임.
 *  1) 씨앗 고르기 & 텃밭 구획에 심기 — 4칸/6칸 텃밭에 작물 6종 씨앗을 심는다
 *  2) 햇빛 창문 · 물뿌리개 · 영양 흙으로 가꾸기 — 작물이 기다리는 돌봄을 골라 눌러 새싹→꽃→열매로 키운다
 *  3) 수확 & 바구니 담기 — 다 자란 작물을 톡톡 수확해 바구니(3종)에 담고 리본(4색)·라벨 태그(4종)를 골라 완성
 */
export default function FarmerScreen() {
  const data = useGame((s) => s.data);
  const session = useGame((s) => s.baker);
  const ensureJobMission = useGame((s) => s.ensureJobMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'farmer') {
        return sanitizeFarmerPayload(w.payload as unknown as FarmerWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('farmer', session);
  const [initialDraft] = useState<FarmerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FarmerDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 2 : 1));
  const [layout, setLayout] = useState<FarmerLayoutId>(initialDraft?.layout ?? seedWork?.layout ?? 'beds4');
  const [plants, setPlants] = useState<FarmerPlant[]>(initialDraft?.plants ?? seedWork?.plants ?? resizeFarmerPlants([], seedWork?.layout ?? 'beds4'));
  const [harvested, setHarvested] = useState<FarmerCropId[]>(initialDraft?.harvested ?? seedWork?.harvested ?? []);
  const [basket, setBasket] = useState<FarmerBasketId>(initialDraft?.basket ?? seedWork?.basket ?? 'wicker');
  const [ribbon, setRibbon] = useState<FarmerRibbonId>(initialDraft?.ribbon ?? seedWork?.ribbon ?? 'pink');
  const [tag, setTag] = useState<FarmerTagId>(initialDraft?.tag ?? seedWork?.tag ?? 'heart');
  const [tool, setTool] = useState<FarmerCareId>(initialDraft?.tool ?? 'water');
  const [seed, setSeed] = useState<FarmerCropId>(initialDraft?.seed ?? 'strawberry');
  const [history, setHistory] = useState<FarmerDraftData['history']>(initialDraft?.history ?? []);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ step, layout, plants, harvested, basket, ribbon, tag, tool, seed });
  stateRef.current = { step, layout, plants, harvested, basket, ribbon, tag, tool, seed };
  const fxRef = useRef<FxParticle[]>([]);
  const popRef = useRef<{ index: number; start: number } | null>(null);
  const animRef = useRef<number | null>(null);
  const paintRef = useRef<(now?: number) => void>(() => {});

  const payload: FarmerWorkPayload = {
    kind: 'farmer',
    layout,
    plants,
    harvested,
    basket,
    ribbon,
    tag,
    tagColor: TAG_BY_ID[tag]?.hex ?? '#E8757F',
  };
  const rects = useMemo(() => plotRectsFor(layout), [layout]);
  const rectsRef = useRef(rects);
  rectsRef.current = rects;

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('farmer');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_FARMER__?: unknown }).__MT_FARMER__ = {
      getState: () => {
        const s = stateRef.current;
        return {
          step: s.step,
          layout: s.layout,
          plants: s.plants.map((p) => ({ crop: p.crop, growth: p.growth, harvested: !!p.harvested })),
          planted: s.plants.filter((p) => p.crop !== null).length,
          ready: harvestableIndices({ kind: 'farmer', layout: s.layout, plants: s.plants, harvested: s.harvested, basket: s.basket, ribbon: s.ribbon, tag: s.tag }).length,
          harvested: s.harvested,
          basket: s.basket,
          ribbon: s.ribbon,
          tag: s.tag,
          tool: s.tool,
          seed: s.seed,
        };
      },
    };
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  // ── 캔버스 그리기: 텃밭 구획 4~6칸 → 작물(성장 단계) → 수확 바구니 → 반짝이 효과 ──
  const paint = (now = performance.now()) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const s = stateRef.current;
    const currentRects = rectsRef.current;
    const curPayload: FarmerWorkPayload = {
      kind: 'farmer',
      layout: s.layout,
      plants: s.plants,
      harvested: s.harvested,
      basket: s.basket,
      ribbon: s.ribbon,
      tag: s.tag,
      tagColor: TAG_BY_ID[s.tag]?.hex ?? '#E8757F',
    };
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, FW, FH);

    // 왼쪽: 텃밭 두둑 판
    ctx.save();
    const tray = { x: 14, y: 40, w: 642, h: 506 };
    ctx.fillStyle = 'rgba(255, 251, 240, 0.55)';
    rrPath(ctx, tray.x, tray.y, tray.w, tray.h, 34);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(201, 167, 127, 0.55)';
    ctx.stroke();
    ctx.font = `700 26px ${STAGE_FONT}`;
    ctx.fillStyle = '#6B4F3A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const trayTitle =
      s.step === 1
        ? '🌱 씨앗을 심을 텃밭'
        : s.step === 2
          ? '☀️💧🟤 돌봄으로 키우는 텃밭'
          : '🧺 다 자란 작물을 톡톡 수확해요';
    ctx.fillText(trayTitle, tray.x + 26, tray.y - 14);
    ctx.restore();

    // 밭 칸들
    const pulse = popRef.current ? clamp01((now - popRef.current.start) / 320) : 0;
    currentRects.forEach((r, i) => {
      const plant = s.plants[i] ?? { crop: null, growth: 0 as const };
      let popScale = 1;
      if (popRef.current && popRef.current.index === i) {
        const t = clamp01((now - popRef.current.start) / 320);
        popScale = 1 + Math.sin(t * Math.PI) * 0.07;
      }
      drawPlot(ctx, r, plant, s.step, popScale, pulse);
    });

    // 오른쪽: 수확 바구니 판
    ctx.save();
    const bz = { x: 668, y: 40, w: 318, h: 506 };
    ctx.fillStyle = 'rgba(255, 251, 240, 0.62)';
    rrPath(ctx, bz.x, bz.y, bz.w, bz.h, 34);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(201, 167, 127, 0.55)';
    ctx.stroke();
    ctx.font = `700 24px ${STAGE_FONT}`;
    ctx.fillStyle = '#6B4F3A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`수확 바구니 · ${s.harvested.length}개`, bz.x + bz.w / 2, bz.y + 70);
    ctx.font = `600 17px ${STAGE_FONT}`;
    ctx.fillStyle = '#8A6E58';
    ctx.fillText(
      s.step === 3 ? (s.harvested.length === 0 ? '다 자란 작물을 톡톡 눌러 담아요' : `${BASKET_BY_ID[s.basket]?.name ?? '바구니'} · ${RIBBON_BY_ID[s.ribbon]?.name ?? '리본'}`) : '3단계에서 수확한 작물이 담겨요',
      bz.x + bz.w / 2,
      bz.y + 98,
    );
    ctx.restore();
    // 바구니 그림 (render/farmer 와 같은 렌더러)
    const size = 360;
    const bb = farmerBasketBox(curPayload, size);
    const box = { x: 643 + bb.x, y: 172 + bb.y, w: bb.w, h: bb.h };
    ctx.save();
    if (s.step !== 3) ctx.globalAlpha = 0.82;
    drawFarmerArtInBox(ctx, curPayload, box);
    ctx.restore();

    // 돌보기·수확 반짝이 효과
    for (const fx of fxRef.current) {
      const t = clamp01((now - fx.born) / fx.dur);
      const x = fx.x + fx.vx * t;
      const y = fx.y + fx.vy * t + 40 * t * t;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      if (fx.kind === 'drop') {
        ctx.beginPath();
        ctx.arc(x, y, fx.size * (1 - 0.3 * t), 0, Math.PI * 2);
        ctx.fillStyle = fx.color;
        ctx.fill();
      } else if (fx.kind === 'spark') {
        starPath(ctx, x, y, 4, fx.size * (1 + 0.4 * t), fx.size * 0.4, t * 2);
        ctx.fillStyle = fx.color;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(x, y, fx.size, fx.size * 0.68, 0.4, 0, Math.PI * 2);
        ctx.fillStyle = fx.color;
        ctx.fill();
      }
      ctx.restore();
    }
  };
  paintRef.current = paint;

  const schedulePaint = () => {
    if (animRef.current !== null) return;
    animRef.current = requestAnimationFrame((now) => {
      animRef.current = null;
      const live = fxRef.current.filter((f) => now - f.born < f.dur);
      fxRef.current = live;
      if (popRef.current && now - popRef.current.start > 340) popRef.current = null;
      paintRef.current(now);
      if (fxRef.current.length > 0 || popRef.current) schedulePaint();
    });
  };

  useEffect(() => {
    paintRef.current(performance.now());
  });

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'farmer', { step, layout, plants, harvested, basket, ribbon, tag, tool, seed, history });
  }, [draftKey, saved, step, layout, plants, harvested, basket, ribbon, tag, tool, seed, history]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateFarmerOrder(conditions, payload) : [];
  const suggested = suggestFarmerTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'farmer');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'farmer');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const seedDef = CROP_BY_ID[seed];
  const planted = plants.filter((p) => p.crop !== null).length;
  const readyCount = harvestableIndices(payload).length;
  const sproutN = plants.filter((p) => p.crop && p.growth === 1).length;
  const flowerN = plants.filter((p) => p.crop && p.growth === 2).length;
  const fruitN = plants.filter((p) => p.crop && p.growth === 3).length;
  const hasWork = plants.some((p) => p.crop !== null) || harvested.length > 0;
  const canUndo = history.length > 0;

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const snapshot = () => ({
    plants: plants.map((p) => ({ ...p })),
    harvested: [...harvested],
  });
  const commit = (nextPlants: FarmerPlant[], nextHarvested: FarmerCropId[], push = true) => {
    if (push) setHistory((h) => [...h.slice(-39), snapshot()]);
    setPlants(nextPlants);
    setHarvested(nextHarvested);
  };

  const spawnFx = (index: number, kind: FxParticle['kind'], color: string, n = 10) => {
    const r = rectsRef.current[index];
    if (!r) return;
    const now = performance.now();
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const parts: FxParticle[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 30 + Math.random() * 46;
      parts.push({
        x: cx + (Math.random() - 0.5) * r.w * 0.3,
        y: cy + (Math.random() - 0.5) * r.h * 0.25,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 26,
        born: now,
        dur: 560 + Math.random() * 240,
        color,
        size: 5 + Math.random() * 4,
        kind,
      });
    }
    fxRef.current = [...fxRef.current, ...parts];
    popRef.current = { index, start: now };
    schedulePaint();
  };

  /** 캔버스 클릭 좌표 → 밭 칸 번호 */
  const plotFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * FW;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * FH;
    return rectsRef.current.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  };

  const onPlotTap = (idx: number) => {
    if (idx < 0) return;
    const cur = stateRef.current;
    const plant = cur.plants[idx] ?? { crop: null, growth: 0 as const };
    const next = cur.plants.map((p) => ({ ...p }));
    const curHarvested = [...cur.harvested];

    if (cur.step === 1) {
      const sd = CROP_BY_ID[cur.seed];
      if (plant.crop === null) {
        next[idx] = { crop: cur.seed, growth: 0 };
        commit(next, curHarvested);
        sound.play('pop');
        spawnFx(idx, 'seed', sd?.hex ?? '#F2DCA8', 8);
        setToast(`${sd?.name ?? '씨앗'} 씨앗을 심었어요!`, 'sprout', 'good');
      } else if (plant.crop === cur.seed) {
        next[idx] = { crop: null, growth: 0 };
        commit(next, curHarvested);
        sound.play('remove');
        setToast(`${sd?.name ?? '작물'}을 뽑았어요.`, 'info', 'info');
      } else {
        const prevName = CROP_BY_ID[plant.crop]?.name ?? '작물';
        next[idx] = { crop: cur.seed, growth: 0 };
        commit(next, curHarvested);
        sound.play('pop');
        spawnFx(idx, 'seed', sd?.hex ?? '#F2DCA8', 8);
        setToast(`${prevName} 자리에 ${sd?.name ?? '씨앗'} 씨앗을 다시 심었어요!`, 'sprout', 'good');
      }
      return;
    }

    if (cur.step === 2) {
      if (!plant.crop) {
        sound.play('softError');
        setToast('먼저 1단계에서 씨앗을 심어 주세요!', 'info', 'soft');
        return;
      }
      const cropDef = CROP_BY_ID[plant.crop];
      if (plant.growth >= 3) {
        sound.play('tap');
        setToast(`${cropDef?.name ?? '작물'}는 벌써 다 자랐어요! 3단계에서 수확해요.`, 'sparkle', 'info');
        return;
      }
      const need = nextCareOf(plant);
      if (need === cur.tool) {
        next[idx] = { ...plant, growth: (plant.growth + 1) as FarmerPlant['growth'] };
        commit(next, curHarvested);
        const g = plant.growth + 1;
        sound.play(g === 1 ? 'water' : g === 2 ? 'bloom' : 'sparkle');
        spawnFx(
          idx,
          cur.tool === 'water' ? 'drop' : cur.tool === 'sun' ? 'spark' : 'seed',
          cur.tool === 'water' ? '#8FCBF0' : cur.tool === 'sun' ? '#FFE08A' : '#C89B6D',
          12,
        );
        const stageName = g === 1 ? '새싹이 쑥!' : g === 2 ? '꽃이 활짝!' : '열매가 탐스럽게 열렸어요!';
        setToast(`${cropDef?.name ?? '작물'} — ${stageName}`, 'sprout', 'good');
      } else if (need) {
        sound.play('softError');
        const needDef = CARE_BY_ID[need];
        setToast(`${cropDef?.name ?? '작물'}는 지금 ${needDef?.name}이 필요해요! (${needDef?.toolName})`, 'info', 'soft');
      }
      return;
    }

    // step 3 — 수확
    if (!plant.crop) return;
    const cropDef = CROP_BY_ID[plant.crop];
    if (plant.growth < 3) {
      sound.play('softError');
      setToast(`아직 ${cropDef?.name ?? '작물'}이 다 자라지 않았어요. 2단계에서 돌봐 주세요!`, 'info', 'soft');
      return;
    }
    if (plant.harvested) {
      sound.play('tap');
      setToast(`${cropDef?.name ?? '작물'}은 이미 바구니에 담았어요!`, 'info', 'info');
      return;
    }
    if (curHarvested.length >= FARMER_LIMITS.harvested) {
      sound.play('softError');
      setToast('바구니가 가득 찼어요! 되돌리기로 조금 덜어 주세요.', 'info', 'soft');
      return;
    }
    next[idx] = { ...plant, harvested: true };
    curHarvested.push(plant.crop);
    commit(next, curHarvested);
    sound.play('pop');
    spawnFx(idx, 'spark', cropDef?.hex ?? '#FFE08A', 10);
    setToast(`${cropDef?.name ?? '작물'}을 바구니에 담았어요! (${curHarvested.length}개)`, 'sprout', 'good');
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    onPlotTap(plotFromEvent(e));
  };

  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setPlants(last.plants.map((p) => ({ ...p })));
    setHarvested([...last.harvested]);
    sound.play('remove');
  };

  const clearAll = () => {
    if (!hasWork) return;
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    setHistory((h) => [...h.slice(-39), snapshot()]);
    const layoutCount = LAYOUT_BY_ID[layout]?.count ?? 4;
    setPlants(Array.from({ length: layoutCount }, () => ({ crop: null, growth: 0 as const })));
    setHarvested([]);
    sound.play('remove');
    setToast('텃밭과 바구니를 모두 비웠어요! 되돌리기로 하나씩 되살릴 수도 있어요.', 'info', 'info');
  };

  const applySeed = (id: FarmerCropId) => {
    setSeed(id);
    sound.play('snap');
  };

  const applyLayout = (id: FarmerLayoutId) => {
    if (id === layout) return;
    const before = plants;
    const resized = resizeFarmerPlants(before, id);
    const kept = resized.filter((p) => p.crop !== null).length;
    const beforePlanted = before.filter((p) => p.crop !== null).length;
    const dropped = beforePlanted - kept;
    if (beforePlanted > 0) setHistory((h) => [...h.slice(-39), snapshot()]);
    setLayout(id);
    setPlants(resized);
    // 줄어서 사라진 칸의 수확 표시 정리
    if (dropped > 0) {
      const keptCrops = new Set<FarmerCropId>();
      resized.forEach((p) => {
        if (p.crop && p.harvested) keptCrops.add(p.crop);
      });
      setHarvested((h) => h.filter((c) => keptCrops.has(c)));
    }
    sound.play('select');
  };

  const applyCareTool = (id: FarmerCareId) => {
    setTool(id);
    sound.play('select');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    sound.play('page');
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (harvested.length === 0) {
      sound.play('softError');
      setToast('다 자란 작물을 톡톡 눌러 바구니에 담아 주세요!', 'sprout', 'soft');
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    if (isFree) {
      // 자유 창작: 심은 작물을 다 자라게 해 하나 수확하고 바구니를 완성한다
      let p = sanitizeFarmerPayload({ ...payload });
      const idxs = harvestableIndices(p);
      let plants2 = p.plants.map((pl) => ({ ...pl }));
      let harvested2 = [...p.harvested];
      if (idxs.length > 0) {
        const i = idxs[0];
        plants2[i] = { ...plants2[i], harvested: true };
        harvested2.push(plants2[i].crop as FarmerCropId);
      } else if (plants2.some((pl) => pl.crop)) {
        const i = plants2.findIndex((pl) => pl.crop !== null);
        plants2[i] = { ...plants2[i], growth: 3, harvested: true };
        harvested2.push(plants2[i].crop as FarmerCropId);
      } else {
        plants2[0] = { crop: seed, growth: 3, harvested: true };
        harvested2.push(seed);
      }
      p = sanitizeFarmerPayload({ ...p, plants: plants2, harvested: harvested2 });
      setHistory((h) => [...h.slice(-39), snapshot()]);
      setPlants(p.plants);
      setHarvested(p.harvested);
      setMissing(null);
      setCheckOpen(true);
      return;
    }
    const out = completeFarmerConditions(payload, conditions);
    setHistory((h) => [...h.slice(-39), snapshot()]);
    setLayout(out.layout);
    setPlants(out.plants);
    setHarvested(out.harvested);
    setBasket(out.basket);
    setRibbon(out.ribbon);
    setTag(out.tag);
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = sanitizeFarmerPayload(payload);
    const res = isFree ? await saveFreeCreation(title, outPayload) : await completeOrder(title, outPayload);
    setSavingNow(false);
    if (res.ok) {
      useGame.getState().clearActivityDraft(draftKey);
      setSaved(true);
      setReward(res);
      sound.play('fanfare');
      setTimeout(() => sound.play('coin'), 340);
      if (res.leveledUp) setTimeout(() => sound.play('levelUp'), 950);
    } else if (res.reason === 'order_taken' || res.reason === 'already_completed') {
      sound.play('softError');
      setSaved(false);
      setReward(null);
      setCheckOpen(false);
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 바구니는 저장되지 않았어요.', 'info', 'soft');
    } else if (res.reason === 'works_limit') {
      sound.play('softError');
      setLimitTried(true);
      setLimitOpen(true);
    } else if (res.reason === 'save_failed') {
      sound.play('softError');
      setSaved(false);
      setReward(null);
    } else if (res.reason === 'slot_conflict') {
      sound.play('softError');
      setCheckOpen(false);
    } else if (res.reason === 'no_shop') {
      sound.play('softError');
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 농사를 지어 봐요!', 'lock', 'soft');
      setCheckOpen(false);
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
    }
  };

  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    if (draftKey) {
      useGame.getState().setActivityDraft(draftKey, 'farmer', { step, layout, plants, harvested, basket, ribbon, tag, tool, seed, history });
    }
    openAlbum({ returnToActivity: true });
  };
  const limitContinue = () => {
    setLimitOpen(false);
    setCheckOpen(false);
  };
  const limitClose = () => {
    setLimitOpen(false);
  };

  const resetForNew = () => {
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setLayout('beds4');
    setPlants(resizeFarmerPlants([], 'beds4'));
    setHarvested([]);
    setBasket('wicker');
    setRibbon('pink');
    setTag('heart');
    setTool('water');
    setSeed('strawberry');
    setHistory([]);
    setMissing(null);
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setLimitOpen(false);
    setLimitTried(false);
  };

  const again = async () => {
    setCheckOpen(false);
    if (isFree) resetForNew();
    else await openBaker('order', null, 'farmer');
  };

  const toolBadge =
    step === 1
      ? `1단계 · ${seedDef?.name ?? '씨앗'} 씨앗을 고르고 텃밭 칸을 눌러 심어요`
      : step === 2
        ? `2단계 · ${CARE_BY_ID[tool]?.toolName ?? ''} — 표시가 있는 밭 칸을 눌러요`
        : harvested.length === 0 && readyCount === 0
          ? '3단계 · 2단계에서 작물을 먼저 키워요'
          : harvested.length === 0
            ? '3단계 · 반짝이는 밭 칸을 눌러 수확해요'
            : '3단계 · 바구니와 리본, 라벨을 골라요';

  const summaryText =
    step === 1
      ? `${LAYOUT_BY_ID[layout]?.name ?? ''} · 심은 씨앗 ${planted}개`
      : step === 2
        ? `씨앗 ${plants.filter((p) => p.crop && p.growth === 0).length} · 새싹 ${sproutN} · 꽃 ${flowerN} · 열매 ${fruitN}`
        : `수확 ${harvested.length}개 · ${BASKET_BY_ID[basket]?.name ?? ''} · ${RIBBON_BY_ID[ribbon]?.name ?? ''} · ${TAG_BY_ID[tag]?.name ?? ''}`;

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen"
      data-testid="farmer-screen"
      data-step={step}
      data-layout={layout}
      data-tool={tool}
      data-seed={seed}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="farmer-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'sprout' : 'sprout'} size={16} /> {isFree ? '자유 창작' : '농부 주문'}
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={jobProgress} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-sage" data-testid="farmer-album-btn" onClick={() => openAlbum()}>
              <Icon name="book" size={18} />
              <span className="hud-btn-label">앨범</span>
            </button>
            <button className="btn btn-hud btn-ghost" onClick={() => openModal('settings')}>
              <Icon name="settings" size={18} />
              <span className="hud-btn-label">설정</span>
            </button>
          </>
        }
      />

      <div className="baker-body">
        <aside className="order-panel farmer-order" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name="sprout" size={26} strokeWidth={1.4} />
            </span>
            <div>
              <div className="order-from">{orderFrom}</div>
              <div className="order-title" data-testid="order-title">
                {orderTitle}
              </div>
            </div>
          </div>
          {!isFree && (
            <>
              <div className="order-label">꼭 필요한 것 {conditions.length}가지</div>
              <ul className="cond-list">
                {checks.map((c) => (
                  <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                    <span className="cond-mark" aria-hidden="true">
                      {c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                    </span>
                    <span className="cond-ico" aria-hidden="true">
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} />
                    </span>
                    <span className="cond-text">
                      <b>{c.label}</b>
                      <small>{c.met ? '했어요!' : c.hint}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>텃밭 구획·작물·바구니·리본 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="sprout" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>씨앗을 심고 가꿔 나만의 수확 바구니를 만들어요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps step-tabs" role="tablist" aria-label="농사 순서 — 단계를 눌러 언제든 돌아가요">
            {(
              [
                { id: 1 as Step, label: '심기' },
                { id: 2 as Step, label: '가꾸기' },
                { id: 3 as Step, label: '수확·바구니' },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                className={`bstep step-tab ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`farmer-step-tab-${s.id}`}
                onClick={() => goStep(s.id)}
              >
                <b>{step > s.id ? <Icon name="check" size={10} strokeWidth={2.4} /> : s.id}</b>
                {s.label}
              </button>
            ))}
          </div>
          {data.works.length >= 200 && (
            <div className="works-limit-pill" data-testid="works-limit-pill">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 새 작품 저장 전에 하나를 정리해요
            </div>
          )}
        </aside>

        <div className="baker-stage-wrap">
          <div className="activity-stage farmer-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-farmer.jpg')})` }}>
            <div className="farmer-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FW * DPR}
                height={FH * DPR}
                className="farmer-canvas"
                data-testid="farmer-canvas"
                data-step={step}
                aria-label="텃밭에 씨앗을 심고 작물을 키워 바구니에 담는 무대"
                onPointerDown={onCanvasPointerDown}
              />
            </div>
            <span className="fashion-tool-badge farmer-tool-badge" data-testid="farmer-tool-badge">
              {toolBadge}
            </span>
            <div className="fashion-summary farmer-summary" data-testid="farmer-summary">
              {summaryText}
            </div>
          </div>

          <div className="baker-tools activity-tools fashion-tools farmer-tools" data-testid="farmer-tools">
            <div className="activity-tool-scroll farmer-tool-scroll">
              {step === 1 && (
                <>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">1단계 · 텃밭 구획을 골라요</span>
                    <div className="farmer-layout-row" role="group" aria-label="텃밭 구획 고르기">
                      {FARMER_LAYOUTS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          className={`tool-chip farmer-layout-chip ${layout === l.id ? 'on' : ''}`}
                          data-testid={`farmer-layout-${l.id}`}
                          aria-pressed={layout === l.id}
                          title={l.hint}
                          onClick={() => applyLayout(l.id)}
                        >
                          {layout === l.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <span className={`farmer-layout-shape farmer-layout-${l.id}`} aria-hidden="true">
                            {Array.from({ length: l.count }, (_, i) => (
                              <i key={i} />
                            ))}
                          </span>
                          {l.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">
                      씨앗 고르기 {seedDef ? <small>· {seedDef.hint}</small> : null}
                    </span>
                    <HScroll className="fashion-tool-row" testId="farmer-seed-row">
                      {FARMER_CROPS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`pick-card farmer-seed-card ${seed === c.id ? 'on' : ''}`}
                          data-testid={`farmer-seed-${c.id}`}
                          aria-pressed={seed === c.id}
                          title={c.hint}
                          onClick={() => applySeed(c.id)}
                        >
                          <span className="pick-thumb">
                            <img src={assetUrl(c.asset)} alt="" draggable={false} />
                          </span>
                          <span className="shape-name">{c.name}</span>
                          {seed === c.id && (
                            <span className="thumb-check" aria-hidden="true">
                              <Icon name="check" size={11} strokeWidth={2.4} />
                            </span>
                          )}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">2단계 · 돌봄 도구를 골라 밭 칸을 눌러요</span>
                    <HScroll className="fashion-tool-row" testId="farmer-care-row">
                      {FARMER_CARE.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`tool-chip farmer-care-chip ${tool === c.id ? 'on' : ''}`}
                          data-testid={`farmer-care-${c.id}`}
                          aria-pressed={tool === c.id}
                          title={c.hint}
                          onClick={() => applyCareTool(c.id)}
                        >
                          {tool === c.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <Icon name={c.id === 'sun' ? 'sun' : c.id === 'water' ? 'drop' : 'sprout'} size={15} /> {c.toolName}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">
                      {CARE_BY_ID[tool]?.name} <small>· {CARE_BY_ID[tool]?.hint}</small>
                    </span>
                    <div className="farmer-care-tip">
                      밭 칸 위의 <b>돌봄 표시</b>와 같은 도구를 골라 칸을 누르면 <b>새싹 → 꽃 → 열매</b>로 쑥쑥 자라요!
                    </div>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="tool-group fashion-row farmer-row-full">
                    <span className="tool-label">3단계 · 완성 바구니</span>
                    <HScroll className="fashion-tool-row" testId="farmer-basket-row">
                      {FARMER_BASKETS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`pick-card farmer-basket-card ${basket === b.id ? 'on' : ''}`}
                          data-testid={`farmer-basket-${b.id}`}
                          aria-pressed={basket === b.id}
                          title={b.hint}
                          onClick={() => {
                            setBasket(b.id);
                            sound.play('select');
                          }}
                        >
                          <span className="pick-thumb">
                            <img src={assetUrl(b.asset)} alt="" draggable={false} />
                          </span>
                          <span className="shape-name">{b.name}</span>
                          {basket === b.id && (
                            <span className="thumb-check" aria-hidden="true">
                              <Icon name="check" size={11} strokeWidth={2.4} />
                            </span>
                          )}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row farmer-row-full">
                    <span className="tool-label">리본 색</span>
                    <HScroll className="fashion-tool-row" testId="farmer-ribbon-row">
                      {FARMER_RIBBONS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className={`tool-chip farmer-ribbon-chip ${ribbon === r.id ? 'on' : ''}`}
                          data-testid={`farmer-ribbon-${r.id}`}
                          aria-pressed={ribbon === r.id}
                          title={r.hint}
                          onClick={() => {
                            setRibbon(r.id);
                            sound.play('snap');
                          }}
                        >
                          {ribbon === r.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <span className="farmer-ribbon-swatch" aria-hidden="true" style={{ background: r.hex }} />
                          {r.name}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row farmer-row-full">
                    <span className="tool-label">라벨 태그</span>
                    <HScroll className="fashion-tool-row" testId="farmer-tag-row">
                      {FARMER_TAGS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`tool-chip farmer-tag-chip ${tag === t.id ? 'on' : ''}`}
                          data-testid={`farmer-tag-${t.id}`}
                          aria-pressed={tag === t.id}
                          title={t.hint}
                          onClick={() => {
                            setTag(t.id);
                            sound.play('stamp');
                          }}
                        >
                          {tag === t.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <Icon name={t.id === 'heart' ? 'heart' : t.id === 'star' ? 'star' : t.id === 'leaf' ? 'leaf' : 'sun'} size={15} /> {t.name.replace(' 라벨', '')}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                </>
              )}
            </div>

            <div className="tool-actions fashion-actions farmer-actions">
              <button className="btn btn-ghost btn-sm" data-testid="farmer-undo-btn" disabled={!canUndo} onClick={undo}>
                <Icon name="undo" size={14} /> 되돌리기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="farmer-clear-btn" disabled={!hasWork} onClick={clearAll}>
                <Icon name="trash" size={14} /> 전체 비우기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="farmer-quick-btn" onClick={quickComplete}>
                <Icon name="sparkle" size={14} /> 빠른 완성
              </button>
              {step === 1 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="farmer-step-next" onClick={() => goStep(2)}>
                  다음: 가꾸기 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 2 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="farmer-step-next-2" onClick={() => goStep(3)}>
                  다음: 수확 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 3 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="farmer-complete-btn" onClick={onComplete}>
                  바구니 완성! <Icon name="sparkle" size={16} />
                </button>
              )}
            </div>
          </div>

          {missing && missing.length > 0 && (
            <div className="missing-card" data-testid="missing-card">
              <div className="missing-head">거의 다 됐어요!</div>
              <ul className="missing-list">
                {missing.map((m) => (
                  <li key={m.key}>
                    <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
                  </li>
                ))}
              </ul>
              <div className="missing-note">나머지는 정말 마음대로 해도 돼요!</div>
              <div className="modal-actions">
                <button className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
                  알겠어요!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {clearConfirm && (
        <Modal
          title="텃밭과 바구니를 모두 비울까요?"
          icon="trash"
          onClose={() => setClearConfirm(false)}
          className="confirm-card"
          testId="farmer-clear-confirm"
        >
          <p className="modal-text">
            지금 심은 작물 {planted}개 · 수확한 작물 {harvested.length}개가 모두 사라져요.
          </p>
          <p className="modal-text soft">하나씩 되돌리고 싶으면 [되돌리기]를 눌러요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="farmer-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="farmer-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 비우기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="농사 짓던 텃밭을 그만둘까요?"
          icon="sprout"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 심은 씨앗과 가꾼 작물, 바구니가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 농사짓기
            </button>
            <button
              className="btn btn-rose"
              data-testid="work-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
                useGame.getState().clearActivityDraft(draftKey);
                sound.play('whoosh');
                leaveBaker();
              }}
            >
              그만두기
            </button>
          </div>
        </Modal>
      )}

      <WorkResultModal
        open={checkOpen}
        jobId="farmer"
        isFree={!!isFree}
        mission={mission}
        checks={checks}
        payload={payload}
        suggested={suggested}
        workName={workName}
        setWorkName={setWorkName}
        saved={saved}
        reward={reward}
        freeXp={freeXp}
        savingNow={savingNow}
        onSave={() => void doSave()}
        onAgain={() => void again()}
        onGotoInterior={() => {
          setCheckOpen(false);
          leaveBaker();
        }}
        onClose={() => {
          setCheckOpen(false);
          leaveBaker();
        }}
        onRework={() => {
          const wid = reward?.workId;
          if (wid) void openBaker('free', wid, 'farmer');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="햇살 농장"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}
