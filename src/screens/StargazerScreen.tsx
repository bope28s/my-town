import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeStargazerDraft } from '../domain/activityDrafts';
import { Modal, WorkImg } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import type {
  OrderCheck,
  RewardResult,
  StargazerBeadId,
  StargazerCharmId,
  StargazerConstellationId,
  StargazerRibbonId,
  StargazerToneId,
  StargazerWorkPayload,
} from '../domain/types';
import {
  STARGAZER_BEADS,
  STARGAZER_CHARMS,
  STARGAZER_CONSTELLATION_BY_ID,
  STARGAZER_RIBBONS,
  STARGAZER_TONES,
  STARGAZER_TONE_BY_ID,
  STARGAZER_VESSELS,
  STARGAZER_VESSEL_BY_ID,
  blurPxFor,
  clarityFor,
  completeStargazerConditions,
  connectStargazerStars,
  defaultStargazerExtras,
  evaluateStargazerOrder,
  focusTargetFor,
  isConstellationComplete,
  remainingEdges,
  rollStargazerSky,
  sanitizeStargazerPayload,
  stargazerHintNeighbor,
  suggestStargazerTitle,
} from '../data/stargazer';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import {
  STARGAZER_S1_TABS,
  STARGAZER_S3_TABS,
  STARGAZER_TAB_LABEL,
  orderChipText,
  stargazerNextBlockReason,
  visibleTab,
  type StargazerS1Tab,
  type StargazerS3Tab,
  type StargazerTab,
} from '../domain/v2';
import { mulberry32, rrPath, starPath } from '../render/canvas';
import { constellationPoint, drawStargazerArt, drawStargazerConstellation } from '../render/stargazer';
import { sound } from '../audio/sound';
import { assetUrl } from '../assets';

type Step = 1 | 2 | 3;

interface StargazerDraftData {
  [key: string]: unknown;
  step: Step;
  tone: StargazerToneId;
  constellation: StargazerConstellationId;
  focus: number;
  edges: number[];
  vessel: 'jar' | 'mobile' | 'lantern';
  bead: StargazerBeadId;
  ribbon: StargazerRibbonId;
  charm: StargazerCharmId;
  history: number[][];
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

/** 캔버스 논리 좌표 (16:9) — CSS 로 무대 안에 비율을 지켜 맞춘다 */
const FW = 1000;
const FH = 560;
const DPR = 2;
const STAGE_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

/** 1단계 망원경 렌즈 하늘 원 */
export const STARGAZER_DISC = { cx: 326, cy: 278, r: 224 };
/** 1단계 숨은 별자리 별들을 담는 정사각 하늘 상자 한 변 */
export const STARGAZER_FOCUS_BOX = 316;
/** 2단계 별자리 선 잇기 하늘 원 */
export const STARGAZER_CONNECT_DISC = { cx: 500, cy: 280, r: 230 };
/** 2단계 별자리 별들을 담는 정사각 하늘 상자 한 변 */
export const STARGAZER_CONNECT_BOX = 392;
/** 2단계 별을 누르는 판정 반지름 (논리 px) */
export const STARGAZER_STAR_HIT = 36;
/** 3단계 미리보기 작품 상자 */
export const STARGAZER_ART_BOX = { x: 74, y: 88, s: 424 };
/** v2.0 — 낮은 가로 화면의 컴팩트 하늘 원·상자 (위 안내 줄 아래에 들어오도록 조금 낮춘다) */
export const STARGAZER_COMPACT_S1 = { cx: 500, cy: 296, r: 256 };
export const STARGAZER_COMPACT_S2 = { cx: 500, cy: 296, r: 250 };
export const STARGAZER_COMPACT_S2_BOX = 424;
export const STARGAZER_COMPACT_ART_BOX = { x: 260, y: 44, s: 480 };

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/** 캔버스 논리 좌표 → 2단계 별자리 별 (없으면 null) */
export function stargazerStarAt(
  lx: number,
  ly: number,
  constellation: StargazerConstellationId,
  radius = STARGAZER_STAR_HIT,
  disc: { cx: number; cy: number; r: number } = STARGAZER_CONNECT_DISC,
  box = STARGAZER_CONNECT_BOX,
): number | null {
  const def = STARGAZER_CONSTELLATION_BY_ID[constellation];
  let best = -1;
  let bestD = radius;
  for (let i = 0; i < def.stars.length; i++) {
    const p = constellationPoint(def, i, disc.cx, disc.cy, box);
    const d = Math.hypot(p.x - lx, p.y - ly);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best >= 0 ? best : null;
}

/** 밤하늘 원(렌즈 뷰) — 색조 그라데이션 + 작은 배경 별 + 가장자리 비네트 */
function drawSkyDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, toneId: StargazerToneId, seed: number): void {
  const tone = STARGAZER_TONE_BY_ID[toneId] ?? STARGAZER_TONES[0];
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  g.addColorStop(0, tone.deep);
  g.addColorStop(1, tone.light);
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // 은은한 별가루 구름
  const neb = ctx.createRadialGradient(cx + r * 0.35, cy - r * 0.3, 0, cx + r * 0.35, cy - r * 0.3, r * 0.9);
  neb.addColorStop(0, hexA(tone.glow, 0.18));
  neb.addColorStop(1, hexA(tone.glow, 0));
  ctx.fillStyle = neb;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // 배경 별
  const rnd = mulberry32(seed);
  for (let i = 0; i < 80; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r * 0.98;
    const sx = cx + Math.cos(a) * d;
    const sy = cy + Math.sin(a) * d;
    const sr = 1 + rnd() * 2.4;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fillStyle = hexA('#FFFDF4', 0.25 + rnd() * 0.5);
    ctx.fill();
  }
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r * 0.9;
    starPath(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 4, r * 0.045, r * 0.015, -Math.PI / 2);
    ctx.fillStyle = hexA(tone.glow, 0.8);
    ctx.fill();
  }
  // 비네트
  const vg = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  vg.addColorStop(0, 'rgba(12, 10, 30, 0)');
  vg.addColorStop(1, 'rgba(12, 10, 30, 0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

/** 둥근 반투명 패널 */
function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 30): void {
  ctx.save();
  rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.66)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(168, 160, 214, 0.55)';
  ctx.stroke();
  ctx.restore();
}

/**
 * 신규 직업 ① 별지기(별빛 천문대) 3단계 미니게임.
 *  1) 망원경 초점 맞추기 — 흐릿한 별무리를 다이얼/슬라이더([−][+]·키보드)로 맞춰 숨은 별자리를 발견
 *  2) 별자리 선 잇기 — 별을 차례로 눌러 별자리 그림을 완성 (되돌리기·잘못된 연결 부드러운 피드백)
 *  3) 별빛 유리병·초승달 모빌·별 등불에 담고 구슬 색·리본·장식 참으로 마무리
 */
export default function StargazerScreen() {
  const data = useGame((s) => s.data);
  const session = useGame((s) => s.baker);
  const ensureJobMission = useGame((s) => s.ensureJobMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const setToast = useGame((s) => s.setToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'stargazer') {
        return sanitizeStargazerPayload(w.payload as unknown as StargazerWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  // 주문에 '별자리' 조건이 있으면 그 별자리가 이번 밤하늘에 나타난다 (자유 창작·조건 없는 주문은 매번 무작위)
  const orderedConstellation = !isFree
    ? (mission?.concreteConditions.find((c) => c.key === 'constellation')?.value as StargazerConstellationId | undefined)
    : undefined;
  const draftKey = activityDraftKey('stargazer', session);
  const [initialDraft] = useState<StargazerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as StargazerDraftData | undefined) ?? null;
  });
  // 새 밤하늘 — 매번 다른 색조(5종)·별자리(6종)가 주어지고 초점도 어긋난 값에서 시작한다
  // (주문 별자리가 정해져 있으면 그 별자리 기준으로도 반드시 흐릿한 초점에서 시작한다)
  const [initialSky] = useState(() => {
    const sky = rollStargazerSky();
    const startedConst = initialDraft?.constellation ?? seedWork?.constellation ?? orderedConstellation ?? sky.constellation;
    let startFocus = sky.focus;
    for (let k = 0; k < 12 && clarityFor(startedConst, startFocus) >= 1; k++) startFocus = rollStargazerSky().focus;
    return { ...sky, focus: startFocus };
  });

  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 3 : 1));
  const [tone, setTone] = useState<StargazerToneId>(initialDraft?.tone ?? seedWork?.tone ?? initialSky.tone);
  const [constellation, setConstellation] = useState<StargazerConstellationId>(
    initialDraft?.constellation ?? seedWork?.constellation ?? orderedConstellation ?? initialSky.constellation,
  );
  const [focus, setFocus] = useState<number>(initialDraft?.focus ?? seedWork?.focus ?? initialSky.focus);
  const [edges, setEdges] = useState<number[]>(initialDraft?.edges ?? seedWork?.edges ?? []);
  // v1.1 — 그릇·구슬·리본·참 기본값은 주문 조건과 겹치지 않게 골라, 첫 진입부터 '했어요!'가 미리 체크되지 않는다
  const [initialExtras] = useState(() =>
    defaultStargazerExtras(!isFree && mission ? mission.concreteConditions : []),
  );
  const [vessel, setVessel] = useState<'jar' | 'mobile' | 'lantern'>(initialDraft?.vessel ?? seedWork?.vessel ?? initialExtras.vessel);
  const [bead, setBead] = useState<StargazerBeadId>(initialDraft?.bead ?? seedWork?.bead ?? initialExtras.bead);
  const [ribbon, setRibbon] = useState<StargazerRibbonId>(initialDraft?.ribbon ?? seedWork?.ribbon ?? initialExtras.ribbon);
  const [charm, setCharm] = useState<StargazerCharmId>(initialDraft?.charm ?? seedWork?.charm ?? initialExtras.charm);
  const [history, setHistory] = useState<number[][]>(initialDraft?.history ?? []);
  const [selectedStar, setSelectedStar] = useState<number | null>(null);
  const [wrongStar, setWrongStar] = useState<number | null>(null);
  // 같은 별에서 두 번 엇갈리면 이으면 되는 별 하나를 잠깐 금빛 테두리로 힌트한다
  const [hintStar, setHintStar] = useState<number | null>(null);
  const wrongStreakRef = useRef<{ from: number | null; count: number }>({ from: null, count: 0 });
  const hintTimerRef = useRef<number | null>(null);
  const hintAnimRef = useRef<number | null>(null);
  const [discSeed, setDiscSeed] = useState<number>(() => Math.floor(Math.random() * 99991) + 1);

  const clearHintStar = () => {
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    if (hintAnimRef.current !== null) {
      window.clearInterval(hintAnimRef.current);
      hintAnimRef.current = null;
    }
    setHintStar(null);
  };

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  // ── v2.0 작업대 정리: 지금 단계의 도구 탭만 펼치고, 보조 기능은 더보기로 수납 ──
  const [tab, setTab] = useState<StargazerTab>('focus');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // 라운드13 — 낮은 가로 화면(667×320·844×390): 캔버스 안 설명판을 빼고 밤하늘·그릇을 크게 보여 준다
  const [compactStage, setCompactStage] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-height: 480px) and (max-width: 900px)');
    const on = () => setCompactStage(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const stateRef = useRef({ step, tone, constellation, focus, edges, vessel, bead, ribbon, charm, selectedStar, wrongStar, hintStar, discSeed, compact: compactStage });
  stateRef.current = { step, tone, constellation, focus, edges, vessel, bead, ribbon, charm, selectedStar, wrongStar, hintStar, discSeed, compact: compactStage };
  const animRef = useRef<number | null>(null);
  const paintRef = useRef<(now?: number) => void>(() => {});
  const sparksRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; born: number; dur: number; color: string; size: number }>>([]);
  const shakeRef = useRef<{ t0: number } | null>(null);
  const popRef = useRef<{ t0: number } | null>(null);

  const clarity = clarityFor(constellation, focus);
  const focused = clarity >= 0.999;
  const cdef = STARGAZER_CONSTELLATION_BY_ID[constellation];

  const payload: StargazerWorkPayload = {
    kind: 'stargazer',
    tone,
    constellation,
    focus,
    clarity,
    edges,
    vessel,
    bead,
    ribbon,
    charm,
  };
  const edgesComplete = isConstellationComplete(cdef, edges);

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('stargazer');
  }, [session, mission, ensureJobMission]);

  // 주문 미션이 화면이 열린 뒤에 생겼을 때 — 아직 아무것도 건드리지 않았다면 주문 별자리로 맞춘다
  const forcedAppliedRef = useRef(false);
  useEffect(() => {
    if (forcedAppliedRef.current || isFree || !orderedConstellation) return;
    if (initialDraft || seedWork) {
      forcedAppliedRef.current = true;
      return;
    }
    if (constellation === orderedConstellation) {
      forcedAppliedRef.current = true;
      return;
    }
    if (step === 1 && edges.length === 0 && !focused) {
      forcedAppliedRef.current = true;
      setConstellation(orderedConstellation);
      if (clarityFor(orderedConstellation, focus) >= 0.999) {
        let f = rollStargazerSky().focus;
        for (let k = 0; k < 12 && clarityFor(orderedConstellation, f) >= 0.999; k++) f = rollStargazerSky().focus;
        setFocus(f);
      }
    }
  }, [isFree, orderedConstellation, initialDraft, seedWork, constellation, step, edges.length, focused, focus]);

  useEffect(() => {
    (window as unknown as { __MT_STARGAZER__?: unknown }).__MT_STARGAZER__ = {
      getState: () => {
        const s = stateRef.current;
        const def = STARGAZER_CONSTELLATION_BY_ID[s.constellation];
        const clarityNow = clarityFor(s.constellation, s.focus);
        return {
          step: s.step,
          tone: s.tone,
          constellation: s.constellation,
          constellationName: def.name,
          focus: s.focus,
          focusTarget: focusTargetFor(s.constellation),
          clarity: clarityNow,
          focused: clarityNow >= 0.999,
          edges: [...s.edges],
          edgeCount: s.edges.length,
          edgeTotal: def.edges.length,
          edgeList: def.edges.map((e) => [e[0], e[1]]),
          starCount: def.stars.length,
          complete: isConstellationComplete(def, s.edges),
          vessel: s.vessel,
          bead: s.bead,
          ribbon: s.ribbon,
          charm: s.charm,
          selected: s.selectedStar,
        };
      },
      /** 별 i 의 캔버스 논리 좌표 (1·2단계 하늘 원 기준 — 컴팩트 화면은 컴팩트 원 기준) */
      starPoint: (i: number) => {
        const s = stateRef.current;
        const def = STARGAZER_CONSTELLATION_BY_ID[s.constellation];
        if (s.step === 1) {
          const D = s.compact ? STARGAZER_COMPACT_S1 : STARGAZER_DISC;
          return constellationPoint(def, i, D.cx, D.cy, STARGAZER_FOCUS_BOX);
        }
        const D = s.compact ? STARGAZER_COMPACT_S2 : STARGAZER_CONNECT_DISC;
        return constellationPoint(def, i, D.cx, D.cy, s.compact ? STARGAZER_COMPACT_S2_BOX : STARGAZER_CONNECT_BOX);
      },
      /** 지금 그려지는 하늘 원과 별 상자 (검증 스크립트용) */
      disc: () => {
        const s = stateRef.current;
        if (s.step === 1) return s.compact ? STARGAZER_COMPACT_S1 : STARGAZER_DISC;
        return s.compact ? STARGAZER_COMPACT_S2 : STARGAZER_CONNECT_DISC;
      },
      fw: FW,
      fh: FH,
    };
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  // ── 캔버스 그리기 ──
  const paint = (now = performance.now()) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const s = stateRef.current;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, FW, FH);
    ctx.textBaseline = 'middle';

    const def = STARGAZER_CONSTELLATION_BY_ID[s.constellation];
    const toneDef = STARGAZER_TONE_BY_ID[s.tone] ?? STARGAZER_TONES[0];
    const clarityNow = clarityFor(s.constellation, s.focus);
    const focusOk = clarityNow >= 0.999;

    if (s.step === 1) {
      // ── 1단계: 망원경 렌즈 뷰 ──
      const D = s.compact ? STARGAZER_COMPACT_S1 : STARGAZER_DISC;
      ctx.save();
      // 렌즈 테두리(두툼한 황동 링)
      ctx.beginPath();
      ctx.arc(D.cx, D.cy, D.r + 14, 0, Math.PI * 2);
      const ring = ctx.createLinearGradient(D.cx - D.r, D.cy - D.r, D.cx + D.r, D.cy + D.r);
      ring.addColorStop(0, '#F3D48A');
      ring.addColorStop(0.5, '#C89A4E');
      ring.addColorStop(1, '#9A6F30');
      ctx.fillStyle = ring;
      ctx.fill();
      ctx.restore();
      drawSkyDisc(ctx, D.cx, D.cy, D.r, s.tone, s.discSeed);
      // 흐릿한 별무리 — 선명도에 따라 흐림(blur)이 풀린다
      ctx.save();
      ctx.beginPath();
      ctx.arc(D.cx, D.cy, D.r - 2, 0, Math.PI * 2);
      ctx.clip();
      const blur = blurPxFor(clarityNow) * 0.9;
      const ctxAny = ctx as CanvasRenderingContext2D & { filter?: string };
      const canFilter = typeof ctxAny.filter === 'string';
      if (focusOk) {
        // 또렷! — 반짝 링과 함께 별자리가 드러난다
        const pulse = 0.5 + 0.5 * Math.sin(now / 320);
        ctx.save();
        ctx.beginPath();
        ctx.arc(D.cx, D.cy, D.r * 0.86, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(toneDef.glow, 0.35 + 0.35 * pulse);
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.restore();
        drawStargazerConstellation(ctx, def, [], D.cx, D.cy, STARGAZER_FOCUS_BOX, {
          glowColor: toneDef.glow,
          lineColor: toneDef.glow,
          intensity: 1,
          sparkle: true,
        });
      } else if (canFilter) {
        ctxAny.filter = `blur(${Math.max(0.4, blur).toFixed(1)}px)`;
        drawStargazerConstellation(ctx, def, [], D.cx, D.cy, STARGAZER_FOCUS_BOX, {
          glowColor: toneDef.glow,
          lineColor: toneDef.glow,
          intensity: 0.55 + (1 - clarityNow) * 0.35,
        });
        ctxAny.filter = 'none';
      } else {
        // blur 필터가 없는 브라우저 — 흩어진 반투명 별로 흐릿함을 흉내 낸다
        const rnd = mulberry32(s.discSeed + 17);
        const spread = Math.max(2, blur * 1.15);
        for (let k = 0; k < 5; k++) {
          ctx.save();
          ctx.translate((rnd() - 0.5) * spread * 2, (rnd() - 0.5) * spread * 2);
          drawStargazerConstellation(ctx, def, [], D.cx, D.cy, STARGAZER_FOCUS_BOX, {
            glowColor: toneDef.glow,
            lineColor: toneDef.glow,
            intensity: 0.28,
          });
          ctx.restore();
        }
      }
      ctx.restore();
      // 렌즈 십자선 (가는 선)
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 253, 244, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(D.cx - D.r * 0.92, D.cy);
      ctx.lineTo(D.cx - D.r * 0.78, D.cy);
      ctx.moveTo(D.cx + D.r * 0.78, D.cy);
      ctx.lineTo(D.cx + D.r * 0.92, D.cy);
      ctx.moveTo(D.cx, D.cy - D.r * 0.92);
      ctx.lineTo(D.cx, D.cy - D.r * 0.78);
      ctx.moveTo(D.cx, D.cy + D.r * 0.78);
      ctx.lineTo(D.cx, D.cy + D.r * 0.92);
      ctx.stroke();
      ctx.restore();

      if (s.compact) return;
      // 초점 막대 (렌즈 아래)
      const bx = 84;
      const bw = 484;
      const by = 530;
      ctx.save();
      rrPath(ctx, bx, by - 9, bw, 18, 9);
      ctx.fillStyle = 'rgba(255, 253, 244, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(168, 160, 214, 0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 또렷한 구간 표시는 하지 않고, 눈금만
      ctx.fillStyle = 'rgba(120, 108, 150, 0.45)';
      for (let i = 0; i <= 10; i++) {
        const tx = bx + (bw * i) / 10;
        ctx.fillRect(tx - 1, by - 4, 2, 8);
      }
      const mx = bx + bw * clamp01(s.focus);
      ctx.beginPath();
      ctx.arc(mx, by, 15, 0, Math.PI * 2);
      ctx.fillStyle = focusOk ? '#F6C95C' : '#8E86D8';
      ctx.fill();
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 3;
      ctx.stroke();
      // 망원경 다이얼 손잡이 :: 작은 별
      starPath(ctx, mx, by, 4, 7, 2.6, -Math.PI / 2);
      ctx.fillStyle = '#FFFDF8';
      ctx.fill();
      ctx.restore();

      // 오른쪽 안내 패널
      drawPanel(ctx, 600, 30, 380, 500, 32);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = `700 25px ${STAGE_FONT}`;
      ctx.fillStyle = '#3F3A78';
      ctx.fillText('1단계 · 망원경 초점', 626, 72);
      ctx.font = `600 17px ${STAGE_FONT}`;
      ctx.fillStyle = '#6B6396';
      ctx.fillText(toneDef.name, 626, 106);

      // 발견 카드
      rrPath(ctx, 624, 134, 332, 150, 24);
      ctx.fillStyle = focusOk ? hexA(toneDef.deep, 0.92) : 'rgba(60, 54, 110, 0.9)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = focusOk ? '#F6C95C' : 'rgba(255,255,255,0.22)';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `700 22px ${STAGE_FONT}`;
      ctx.fillStyle = focusOk ? '#FFE9A8' : 'rgba(255,253,244,0.75)';
      ctx.fillText(focusOk ? '별자리 발견!' : '아직 흐릿해요', 790, 168);
      ctx.font = `700 34px ${STAGE_FONT}`;
      ctx.fillStyle = '#FFFDF4';
      ctx.fillText(focusOk ? def.noun : '? ? ?', 790, 214);
      if (focusOk) {
        const tw = 0.5 + 0.5 * Math.sin(now / 260);
        starPath(ctx, 655, 214 - 26, 4, 12 + tw * 4, 4, -Math.PI / 2);
        ctx.fillStyle = '#FFE9A8';
        ctx.fill();
        starPath(ctx, 925, 214 - 20, 4, 10 + tw * 3, 3.4, -Math.PI / 2);
        ctx.fillStyle = '#FFE9A8';
        ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.font = `600 16.5px ${STAGE_FONT}`;
      ctx.fillStyle = '#6B6396';
      ctx.fillText(focusOk ? '초점이 딱 맞았어요! 이제 별을 이어요.' : '아래 초점 다이얼을 움직여요.', 626, 318);
      ctx.fillText('또렷해지면 숨은 별자리가 나타나요.', 626, 344);

      // 선명도 막대
      ctx.font = `700 15px ${STAGE_FONT}`;
      ctx.fillStyle = '#7A72A4';
      ctx.fillText(`선명도 ${Math.round(clarityNow * 100)}%`, 626, 388);
      rrPath(ctx, 626, 404, 326, 16, 8);
      ctx.fillStyle = 'rgba(255, 253, 244, 0.8)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(168, 160, 214, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      rrPath(ctx, 628, 406, Math.max(4, 322 * clarityNow), 12, 6);
      ctx.fillStyle = focusOk ? '#F6C95C' : '#8E86D8';
      ctx.fill();
      ctx.font = `600 15px ${STAGE_FONT}`;
      ctx.fillStyle = '#8A82B0';
      ctx.fillText('목표는 선명도 100% — 딱 맞으면 반짝 링이 떠요!', 626, 446);
      ctx.restore();

      // 반짝이
      for (const sp of sparksRef.current) {
        const t = clamp01((now - sp.born) / sp.dur);
        if (t >= 1) continue;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        starPath(ctx, sp.x + sp.vx * t, sp.y + sp.vy * t + 22 * t * t, 4, sp.size * (1 + t * 0.5), sp.size * 0.36, -Math.PI / 2);
        ctx.fillStyle = sp.color;
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (s.step === 2) {
      // ── 2단계: 별자리 선 잇기 ──
      const D = s.compact ? STARGAZER_COMPACT_S2 : STARGAZER_CONNECT_DISC;
      const cruxBox = s.compact ? STARGAZER_COMPACT_S2_BOX : STARGAZER_CONNECT_BOX;
      // 흔들림(잘못 이었을 때) — 하늘 원만 살짝 흔든다
      let shake = 0;
      if (shakeRef.current) {
        const dt = now - shakeRef.current.t0;
        if (dt < 340) shake = Math.sin(dt / 34) * (1 - dt / 340) * 6;
        else shakeRef.current = null;
      }
      ctx.save();
      ctx.translate(shake, 0);
      ctx.beginPath();
      ctx.arc(D.cx, D.cy, D.r + 12, 0, Math.PI * 2);
      ctx.fillStyle = '#3C3776';
      ctx.fill();
      drawSkyDisc(ctx, D.cx, D.cy, D.r, s.tone, s.discSeed);
      ctx.save();
      ctx.beginPath();
      ctx.arc(D.cx, D.cy, D.r - 2, 0, Math.PI * 2);
      ctx.clip();
      drawStargazerConstellation(ctx, def, s.edges, D.cx, D.cy, cruxBox, {
        glowColor: toneDef.glow,
        lineColor: '#FFF4CC',
        intensity: 1,
        sparkle: true,
        selected: s.selectedStar,
        wrong: s.wrongStar,
        hint: s.hintStar,
      });
      // 별 연결 잔불
      for (const sp of sparksRef.current) {
        const t = clamp01((now - sp.born) / sp.dur);
        if (t >= 1) continue;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        starPath(ctx, sp.x + sp.vx * t, sp.y + sp.vy * t + 22 * t * t, 4, sp.size * (1 + t * 0.5), sp.size * 0.36, -Math.PI / 2);
        ctx.fillStyle = sp.color;
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      ctx.restore();

      if (s.compact) return;
      // 오른쪽 안내 패널
      drawPanel(ctx, 760, 30, 220, 500, 30);
      const remain = remainingEdges(def, s.edges).length;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `700 22px ${STAGE_FONT}`;
      ctx.fillStyle = '#3F3A78';
      ctx.fillText('2단계 · 별 잇기', 870, 70);
      ctx.font = `700 26px ${STAGE_FONT}`;
      ctx.fillStyle = '#4B458A';
      ctx.fillText(def.noun, 870, 116);
      // 별자리 작은 미리보기 그림 (완성된 모습은 숨기고 진행 막대만)
      rrPath(ctx, 786, 148, 168, 168, 22);
      ctx.fillStyle = hexA(toneDef.deep, 0.9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(168,160,214,0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      drawStargazerConstellation(ctx, def, s.edges, 870, 232, 136, {
        glowColor: toneDef.glow,
        lineColor: '#FFF4CC',
        intensity: 1,
        selected: null,
        wrong: null,
      });
      ctx.font = `700 20px ${STAGE_FONT}`;
      ctx.fillStyle = s.edges.length >= def.edges.length ? '#C98F27' : '#5A5490';
      ctx.fillText(remain === 0 ? '별자리 완성!' : `남은 선 ${remain}개`, 870, 352);
      ctx.font = `600 15px ${STAGE_FONT}`;
      ctx.fillStyle = '#7A72A4';
      ctx.fillText(`이은 선 ${s.edges.length} / ${def.edges.length}`, 870, 382);
      ctx.fillText(s.selectedStar === null ? '별 하나를 눌러요' : '이을 별을 눌러요', 870, 424);
      ctx.font = `600 13.5px ${STAGE_FONT}`;
      ctx.fillStyle = '#9A92BC';
      ctx.fillText('이어지는 별이 아니면', 870, 458);
      ctx.fillText('다시 골라요!', 870, 478);
      ctx.restore();
      return;
    }

    // ── 3단계: 그릇에 담고 꾸미기 ──
    if (s.compact) {
      drawStargazerArt(ctx, payload, STARGAZER_COMPACT_ART_BOX.x, STARGAZER_COMPACT_ART_BOX.y, STARGAZER_COMPACT_ART_BOX.s, { background: true });
      return;
    }
    drawPanel(ctx, 40, 30, 512, 508, 32);
    drawStargazerArt(ctx, payload, STARGAZER_ART_BOX.x, STARGAZER_ART_BOX.y, STARGAZER_ART_BOX.s, { background: true });
    // 제목
    ctx.save();
    ctx.font = `700 21px ${STAGE_FONT}`;
    ctx.fillStyle = '#3F3A78';
    ctx.textAlign = 'left';
    ctx.fillText('3단계 · 내 별빛 작품', 64, 56);

    // 오른쪽 요약 패널
    drawPanel(ctx, 572, 30, 408, 508, 32);
    const vDef = STARGAZER_VESSEL_BY_ID[s.vessel] ?? STARGAZER_VESSELS[0];
    const beadDef = STARGAZER_BEADS.find((b) => b.id === s.bead) ?? STARGAZER_BEADS[0];
    const ribbonDef = STARGAZER_RIBBONS.find((r) => r.id === s.ribbon) ?? STARGAZER_RIBBONS[0];
    const charmDef = STARGAZER_CHARMS.find((c) => c.id === s.charm) ?? STARGAZER_CHARMS[0];
    ctx.textAlign = 'left';
    ctx.font = `700 28px ${STAGE_FONT}`;
    ctx.fillStyle = '#3F3A78';
    ctx.fillText(vDef.name, 600, 82);
    ctx.font = `700 20px ${STAGE_FONT}`;
    ctx.fillStyle = '#5A5490';
    ctx.fillText(`${def.noun} · ${toneDef.name}`, 600, 122);
    const rows: Array<[string, string, string]> = [
      ['그릇', vDef.name, '#8E86D8'],
      ['밤하늘 구슬', beadDef.name, beadDef.hex],
      ['리본', ribbonDef.name, ribbonDef.hex],
      ['장식 참', charmDef.name, '#F2C75C'],
    ];
    rows.forEach(([label, value, dot], i) => {
      const y = 190 + i * 54;
      ctx.beginPath();
      ctx.arc(614, y, 11, 0, Math.PI * 2);
      ctx.fillStyle = dot;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `600 16px ${STAGE_FONT}`;
      ctx.fillStyle = '#8A82B0';
      ctx.fillText(label, 638, y);
      ctx.font = `700 20px ${STAGE_FONT}`;
      ctx.fillStyle = '#4B458A';
      ctx.fillText(value, 638, y + 25);
    });
    ctx.font = `600 15px ${STAGE_FONT}`;
    ctx.fillStyle = '#8A82B0';
    ctx.fillText('아래에서 그릇·구슬·리본·참을 바꿔요.', 600, 446);
    ctx.fillText('마음에 들면 [별빛 작품 완성!]을 눌러요.', 600, 472);
    ctx.restore();
  };
  paintRef.current = paint;

  const schedulePaint = () => {
    if (animRef.current !== null) return;
    animRef.current = requestAnimationFrame((now) => {
      animRef.current = null;
      const live = sparksRef.current.filter((f) => now - f.born < f.dur);
      sparksRef.current = live;
      paintRef.current(now);
      const shaking = shakeRef.current && now - shakeRef.current.t0 < 360;
      const popping = sparksRef.current.length > 0 || !!(shakeRef.current && shaking);
      if (popRef.current && now - popRef.current.t0 > 300) popRef.current = null;
      if (popping || popRef.current) schedulePaint();
    });
  };

  useEffect(() => {
    paintRef.current(performance.now());
  });

  // 작업 초안 저장 (완료·저장된 작품은 제외) — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: StargazerDraftData = serializeStargazerDraft({ step, tone, constellation, focus, edges, vessel, bead, ribbon, charm, history, workName });
    useGame.getState().setActivityDraft(draftKey, 'stargazer', d);
  }, [draftKey, saved, step, tone, constellation, focus, edges, vessel, bead, ribbon, charm, history, workName]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateStargazerOrder(conditions, payload) : [];
  const suggested = suggestStargazerTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'stargazer');
  const shopName = getShopName(building);
  const hasWork = focused || edges.length > 0 || vessel !== 'jar' || bead !== 'gold' || ribbon !== 'pink' || charm !== 'none';

  const snapshot = (): number[] => [...edges];

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const spawnSparks = (x: number, y: number, color: string, n = 10) => {
    const now = performance.now();
    const parts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 20 + Math.random() * 34;
      return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 18, born: now, dur: 480 + Math.random() * 220, color, size: 5 + Math.random() * 4 };
    });
    sparksRef.current = [...sparksRef.current, ...parts];
    schedulePaint();
  };

  // ── 1단계: 초점 ──
  const applyFocus = (next: number) => {
    const v = Math.round(Math.max(0, Math.min(1, next)) * 100) / 100;
    if (v === focus) return;
    const wasFocused = clarityFor(constellation, focus) >= 0.999;
    setFocus(v);
    const nowFocused = clarityFor(constellation, v) >= 0.999;
    if (nowFocused && !wasFocused) {
      sound.play('sparkle');
      const def = STARGAZER_CONSTELLATION_BY_ID[constellation];
      for (let i = 0; i < def.stars.length; i++) {
        const p = constellationPoint(def, i, STARGAZER_DISC.cx, STARGAZER_DISC.cy, STARGAZER_FOCUS_BOX);
        spawnSparks(p.x, p.y, '#FFE9A8', 5);
      }
      popRef.current = { t0: performance.now() };
      schedulePaint();
      setToast(`${def.noun}가 또렷하게 보여요! 별자리를 발견했어요!`, 'stars', 'good');
    } else if (!nowFocused) {
      sound.play('tap');
    }
  };

  const applyTone = (id: StargazerToneId) => {
    if (id === tone) return;
    setTone(id);
    sound.play('select');
  };

  const rerollSky = () => {
    const sky = rollStargazerSky();
    // 주문 모드 — 주문 별자리는 그대로 두고 밤하늘 색조와 초점만 새로 섞는다
    const keepConst = !isFree ? orderedConstellation ?? constellation : null;
    const nextConst = keepConst ?? sky.constellation;
    const tones = STARGAZER_TONES.filter((t) => t.id !== tone);
    const pickedTone = keepConst ? tones[Math.floor(Math.random() * Math.max(1, tones.length))].id : sky.tone;
    let nextFocus = sky.focus;
    for (let k = 0; k < 8 && clarityFor(nextConst, nextFocus) >= 0.999; k++) nextFocus = rollStargazerSky().focus;
    setTone(pickedTone);
    setConstellation(nextConst);
    setFocus(nextFocus);
    setEdges([]);
    setHistory([]);
    setSelectedStar(null);
    setWrongStar(null);
    clearHintStar();
    wrongStreakRef.current = { from: null, count: 0 };
    setDiscSeed(Math.floor(Math.random() * 99991) + 1);
    sound.play('page');
    setToast(
      keepConst
        ? `새 밤하늘! ${STARGAZER_TONE_BY_ID[pickedTone].name}에서 ${STARGAZER_CONSTELLATION_BY_ID[nextConst].noun}를 다시 찾아요`
        : `새 밤하늘! ${STARGAZER_TONE_BY_ID[pickedTone].name}에서 ${STARGAZER_CONSTELLATION_BY_ID[nextConst].noun}를 찾아요`,
      'stars',
      'info',
    );
  };

  // ── 2단계: 별 잇기 ──
  const onStarTap = (i: number) => {
    if (selectedStar === null) {
      setSelectedStar(i);
      sound.play('select');
      return;
    }
    if (selectedStar === i) {
      setSelectedStar(null);
      sound.play('tap');
      return;
    }
    const res = connectStargazerStars(cdef, edges, selectedStar, i);
    const cd = compactStage ? STARGAZER_COMPACT_S2 : STARGAZER_CONNECT_DISC;
    const cb = compactStage ? STARGAZER_COMPACT_S2_BOX : STARGAZER_CONNECT_BOX;
    if (res.result === 'added') {
      setHistory((h) => [...h.slice(-39), snapshot()]);
      setEdges(res.edges);
      setSelectedStar(null);
      setWrongStar(null);
      clearHintStar();
      wrongStreakRef.current = { from: null, count: 0 };
      const a = constellationPoint(cdef, selectedStar, cd.cx, cd.cy, cb);
      const b = constellationPoint(cdef, i, cd.cx, cd.cy, cb);
      spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFF4CC', 8);
      sound.play('snap');
      if (isConstellationComplete(cdef, res.edges)) {
        sound.play('sparkle');
        for (let k = 0; k < cdef.stars.length; k++) {
          const p = constellationPoint(cdef, k, cd.cx, cd.cy, cb);
          spawnSparks(p.x, p.y, '#FFE9A8', 6);
        }
        setToast(`${cdef.noun} 완성! 정말 멋져요!`, 'stars', 'good');
      }
    } else if (res.result === 'already') {
      sound.play('tap');
      setSelectedStar(i);
    } else if (res.result === 'invalid') {
      sound.play('softError');
      setWrongStar(i);
      shakeRef.current = { t0: performance.now() };
      schedulePaint();
      window.setTimeout(() => setWrongStar((cur) => (cur === i ? null : cur)), 520);
      // 같은 별에서 두 번 엇갈리면 이으면 되는 별 하나에 잠깐 금빛 테두리 힌트
      const streak = wrongStreakRef.current;
      streak.count = streak.from === selectedStar ? streak.count + 1 : 1;
      streak.from = selectedStar;
      let hinted = false;
      if (streak.count >= 2) {
        const nb = stargazerHintNeighbor(cdef, edges, selectedStar);
        streak.count = 0;
        if (nb !== null) {
          hinted = true;
          if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
          if (hintAnimRef.current !== null) window.clearInterval(hintAnimRef.current);
          setHintStar(nb);
          hintAnimRef.current = window.setInterval(() => schedulePaint(), 70);
          hintTimerRef.current = window.setTimeout(() => {
            clearHintStar();
            schedulePaint();
          }, 1500);
        }
      }
      setToast(
        hinted ? '힌트! 반짝이는 별을 눌러 이어 봐요!' : '그 두 별은 이어지지 않아요. 가까운 별을 찾아봐요!',
        hinted ? 'stars' : 'info',
        hinted ? 'good' : 'soft',
      );
    }
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = stateRef.current;
    if (st.step !== 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * FW;
    const ly = ((e.clientY - rect.top) / Math.max(1, rect.height)) * FH;
    const star = st.compact
      ? stargazerStarAt(lx, ly, st.constellation, STARGAZER_STAR_HIT, STARGAZER_COMPACT_S2, STARGAZER_COMPACT_S2_BOX)
      : stargazerStarAt(lx, ly, st.constellation);
    if (star !== null) onStarTap(star);
  };

  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setEdges([...last]);
    setSelectedStar(null);
    clearHintStar();
    wrongStreakRef.current = { from: null, count: 0 };
    sound.play('remove');
  };

  const clearEdges = () => {
    if (edges.length === 0) return;
    sound.play('remove');
    setHistory((h) => [...h.slice(-39), snapshot()]);
    setEdges([]);
    setSelectedStar(null);
    clearHintStar();
    wrongStreakRef.current = { from: null, count: 0 };
    setToast('이은 선을 모두 풀었어요! 다시 이어 봐요.', 'info', 'info');
  };

  const clearAll = () => {
    if (!hasWork) return;
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    setHistory([]);
    setEdges([]);
    setSelectedStar(null);
    setVessel('jar');
    setBead('gold');
    setRibbon('pink');
    setCharm('none');
    sound.play('remove');
    setToast('꾸민 것을 모두 처음 상태로 돌렸어요!', 'info', 'info');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    if (next === 2 && !focused) {
      sound.play('softError');
      setToast('먼저 1단계에서 초점을 딱 맞춰 별자리를 찾아요!', 'search', 'soft');
      return;
    }
    sound.play('page');
    setSelectedStar(null);
    setWrongStar(null);
    clearHintStar();
    wrongStreakRef.current = { from: null, count: 0 };
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (!focused) {
      sound.play('softError');
      setToast('1단계에서 초점을 딱 맞춰 별자리를 찾아 주세요!', 'search', 'soft');
      return;
    }
    if (!edgesComplete) {
      sound.play('softError');
      setToast('2단계에서 별자리 선을 모두 이어 주세요!', 'stars', 'soft');
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    // 2단계에서 빠른 완성은 3단계(그릇 꾸미기)로 이동한다 — 완료 창을 바로 띄우지 않는다
    const gotoDecorStep = step < 3;
    if (isFree) {
      const next = sanitizeStargazerPayload({ ...payload, focus: focusTargetFor(constellation), edges: cdef.edges.map((_, i) => i) });
      setFocus(next.focus);
      setEdges(next.edges);
      setMissing(null);
      clearHintStar();
      sound.play('page');
      if (gotoDecorStep) {
        setSelectedStar(null);
        setStep(3);
      } else setCheckOpen(true);
      return;
    }
    const out = completeStargazerConditions(payload, conditions);
    setTone(out.tone);
    setConstellation(out.constellation);
    setFocus(out.focus);
    setEdges(out.edges);
    setVessel(out.vessel);
    setBead(out.bead);
    setRibbon(out.ribbon);
    setCharm(out.charm);
    setMissing(null);
    clearHintStar();
    sound.play('page');
    if (gotoDecorStep) {
      setSelectedStar(null);
      setStep(3);
    } else setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = sanitizeStargazerPayload(payload);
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 별빛 작품은 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 천문대에서 별지기를 해요!', 'lock', 'soft');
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
      const d: StargazerDraftData = serializeStargazerDraft({ step, tone, constellation, focus, edges, vessel, bead, ribbon, charm, history, workName });
      useGame.getState().setActivityDraft(draftKey, 'stargazer', d);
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
    const sky = rollStargazerSky();
    const nextConst = !isFree ? orderedConstellation ?? sky.constellation : sky.constellation;
    let nextFocus = sky.focus;
    for (let k = 0; k < 8 && clarityFor(nextConst, nextFocus) >= 0.999; k++) nextFocus = rollStargazerSky().focus;
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setTone(sky.tone);
    setConstellation(nextConst);
    setFocus(nextFocus);
    setEdges([]);
    setHistory([]);
    setSelectedStar(null);
    setWrongStar(null);
    clearHintStar();
    wrongStreakRef.current = { from: null, count: 0 };
    setVessel('jar');
    setBead('gold');
    setRibbon('pink');
    setCharm('none');
    setDiscSeed(Math.floor(Math.random() * 99991) + 1);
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
    else await openBaker('order', null, 'stargazer');
  };

  const remainCount = remainingEdges(cdef, edges).length;
  const focusPct = Math.round(focus * 100);
  const hasExtras = vessel !== 'jar' || bead !== 'gold' || ribbon !== 'pink' || charm !== 'none';
  const canUndo = history.length > 0;

  // ── 표시 문구 (12~15자 안쪽의 짧은 안내) ──
  const speech =
    step === 1
      ? focused
        ? '별자리를 찾았어요! 별을 이어요'
        : '다이얼을 돌려 초점을 맞춰요'
      : step === 2
        ? edgesComplete
          ? '별자리 완성! 그릇에 담아요'
          : selectedStar === null
            ? '별 하나를 눌러 선을 이어요'
            : '이어지는 별을 눌러요'
        : '그릇·구슬·리본·참을 골라요';

  const toolBadge = step === 1 ? '1단계 초점' : step === 2 ? '2단계 별 잇기' : '3단계 그릇';

  const summaryText =
    step === 1
      ? `초점 ${focusPct}% · 선명도 ${Math.round(clarity * 100)}%`
      : step === 2
        ? `${cdef.noun} · 이은 선 ${edges.length}/${cdef.edges.length}`
        : `${STARGAZER_VESSEL_BY_ID[vessel].name} · ${(STARGAZER_BEADS.find((b) => b.id === bead)?.name ?? '').replace(' 구슬', '')} · ${(STARGAZER_RIBBONS.find((r) => r.id === ribbon)?.name ?? '').replace(' 리본', '')}`;

  // ── v2.0: 상단 바·트레이에 필요한 값 ──────────────────────────────
  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(checks);
  const blockReason = stargazerNextBlockReason(step, { focused, edgesLeft: remainCount, unmet: unmetCount });
  const s1Tabs = [...STARGAZER_S1_TABS];
  const s3Tabs = [...STARGAZER_S3_TABS];
  const tabNow: StargazerTab = step === 1
    ? visibleTab<StargazerS1Tab>(tab as StargazerS1Tab, s1Tabs as StargazerS1Tab[])
    : step === 3
      ? visibleTab<StargazerS3Tab>(tab as StargazerS3Tab, s3Tabs as StargazerS3Tab[])
      : tab;
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen stargazer-screen stargazer-v2"
      data-testid="stargazer-screen"
      data-step={step}
      data-tone={tone}
      data-constellation={constellation}
      data-vessel={vessel}
      data-bead={bead}
      data-ribbon={ribbon}
      data-charm={charm}
      data-focused={focused ? 'true' : 'false'}
    >
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="stargazer-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="별지기 순서">
            {(
              [
                { id: 1 as Step, label: '초점' },
                { id: 2 as Step, label: '잇기' },
                { id: 3 as Step, label: '그릇' },
              ]
            ).map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`stargazer-step-tab-${s.id}`}
                aria-current={step === s.id ? 'step' : undefined}
              >
                <b>{i + 1}</b> {s.label}
              </li>
            ))}
          </ol>
        </div>
        <div className="hud-right">
          <button
            type="button"
            className="btn-hud-v13 v2-undo"
            data-testid="stargazer-undo-btn"
            disabled={!canUndo}
            aria-label="되돌리기"
            title="되돌리기"
            onClick={undo}
          >
            <Icon name="undo" size={17} />
            <span className="hud-btn-label">되돌리기</span>
          </button>
          <button
            type="button"
            className="btn-hud-v13 v2-more-btn"
            data-testid="stargazer-more-btn"
            aria-label="더보기"
            aria-expanded={moreOpen}
            onClick={openMore}
          >
            <Icon name="menu" size={19} />
          </button>
        </div>
      </header>

      {moreOpen && (
        <>
          <button type="button" className="village-menu-backdrop" aria-label="더보기 닫기" onClick={() => setMoreOpen(false)} />
          <div className="village-menu-panel v2-more-panel" data-testid="stargazer-more-panel" role="menu" aria-label="더보기">
            <button type="button" className="village-menu-item" data-testid="stargazer-quick-btn" role="menuitem" onClick={() => { setMoreOpen(false); quickComplete(); }}>
              <Icon name="sparkle" size={18} /> 빠르게 완성
            </button>
            <button type="button" className="village-menu-item" data-testid="stargazer-album-btn" role="menuitem" onClick={() => { setMoreOpen(false); openAlbum(); }}>
              <Icon name="book" size={18} /> 앨범
            </button>
            {hasExtras && (
              <button type="button" className="village-menu-item" data-testid="stargazer-clear-btn" role="menuitem" onClick={() => { setMoreOpen(false); clearAll(); }}>
                <Icon name="trash" size={18} /> 꾸밈 비우기
              </button>
            )}
          </div>
        </>
      )}

      <div className="baker-body v2-body">
        <div className={`baker-stage-wrap v2-stage-wrap ${!isFree && mission ? 'has-order-chip' : ''}`}>
          {!isFree && mission && (
            <div className="v2-top-chips">
              <button
                type="button"
                className="v2-order-chip"
                data-testid="stargazer-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="telescope" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          <div
            className="activity-stage farmer-stage stargazer-stage v2-stage"
            data-testid="stargazer-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-stargazer.jpg')})` }}
          >
            <div className="v2-stage-top">
              <span className="v2-stage-chip mg4-tool-badge" data-testid="stargazer-tool-badge">{toolBadge}</span>
              {step === 3 && blockReason ? (
                <span className="v2-block-pill" data-testid="stargazer-block-hint">{blockReason}</span>
              ) : (
                <span className="v2-speech" data-testid="stargazer-speech">{speech}</span>
              )}
              <span className="v2-stage-chip mg4-summary" data-testid="stargazer-summary">{summaryText}</span>
            </div>
            <div className="farmer-canvas-wrap stargazer-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FW * DPR}
                height={FH * DPR}
                className="farmer-canvas stargazer-canvas"
                data-testid="stargazer-canvas"
                data-step={step}
                aria-label="망원경 밤하늘, 별자리 선 잇기, 별빛 그릇 미리보기 무대"
                onPointerDown={onCanvasPointerDown}
              />
            </div>
          </div>

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray stargazer-tray" data-testid="stargazer-tools" data-step={step}>
            {step === 1 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="초점 도구">
                    {s1Tabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tabNow === t}
                        className={`v2-tray-tab ${tabNow === t ? 'on' : ''}`}
                        data-testid={`stargazer-tab-${t}`}
                        onClick={() => {
                          sound.play('tap');
                          setTab(t);
                        }}
                      >
                        {STARGAZER_TAB_LABEL[t]}
                      </button>
                    ))}
                  </div>
                  <div className="v2-tray-action">
                    {blockReason && (
                      <span className="v2-block-hint" data-testid="stargazer-block-hint">{blockReason}</span>
                    )}
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="stargazer-step-next"
                      disabled={!focused}
                      onClick={() => goStep(2)}
                    >
                      다음: 별 잇기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={tabNow}>
                  {tabNow === 'focus' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">초점</span>
                      <button
                        type="button"
                        className="v2-round-btn"
                        data-testid="stargazer-focus-minus"
                        aria-label="초점 줄이기"
                        onClick={() => applyFocus(focus - 0.02)}
                      >
                        <Icon name="minus" size={15} />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={focusPct}
                        className="stargazer-focus-slider"
                        data-testid="stargazer-focus-slider"
                        aria-label="망원경 초점 다이얼"
                        aria-valuetext={`선명도 ${Math.round(clarity * 100)}%`}
                        title={focused ? '초점이 딱 맞았어요!' : '선명도가 100%가 될 때까지 다이얼을 맞춰 주세요'}
                        onChange={(e) => applyFocus(Number(e.target.value) / 100)}
                      />
                      <button
                        type="button"
                        className="v2-round-btn"
                        data-testid="stargazer-focus-plus"
                        aria-label="초점 키우기"
                        onClick={() => applyFocus(focus + 0.02)}
                      >
                        <Icon name="plus" size={15} />
                      </button>
                      <span className="v2-tray-readout" data-testid="stargazer-clarity-readout">
                        선명도 {Math.round(clarity * 100)}%
                      </span>
                    </div>
                  )}
                  {tabNow === 'tone' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">밤하늘</span>
                      {STARGAZER_TONES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${tone === t.id ? 'on' : ''}`}
                          data-testid={`stargazer-tone-${t.id}`}
                          aria-pressed={tone === t.id}
                          title={t.hint}
                          onClick={() => applyTone(t.id)}
                        >
                          <i className="v2-swatch" style={{ background: `linear-gradient(180deg, ${t.deep}, ${t.light})` }} aria-hidden="true" />
                          <span className="v2-pick-name">{t.noun}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        className="v2-ghost-btn"
                        data-testid="stargazer-reroll"
                        title="다른 밤하늘·별자리 받기"
                        onClick={rerollSky}
                      >
                        <Icon name="dice" size={14} /> 다른 밤하늘
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs v2-tray-static" aria-label="별자리 선 잇기">
                    <span className="v2-tray-label">별자리 선 잇기</span>
                  </div>
                  <div className="v2-tray-action">
                    {blockReason && (
                      <span className="v2-block-hint" data-testid="stargazer-block-hint">{blockReason}</span>
                    )}
                    <button type="button" className="v2-ghost-btn" data-testid="stargazer-prev-btn" onClick={() => goStep(1)}>
                      <Icon name="arrowLeft" size={14} /> 이전
                    </button>
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="stargazer-step-next-2"
                      disabled={!edgesComplete}
                      onClick={() => goStep(3)}
                    >
                      다음: 그릇 꾸미기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row">
                  <div className="v2-tray-options">
                    <span className={`v2-tray-note ${edgesComplete ? 'ok' : ''}`}>
                      <Icon name="stars" size={13} /> 남은 선 {remainCount}개 · 이은 선 {edges.length}/{cdef.edges.length}
                    </span>
                    <span className="v2-tray-note">
                      <Icon name="tap" size={13} /> 별을 차례로 눌러 이어요
                    </span>
                    <button
                      type="button"
                      className="v2-ghost-btn"
                      data-testid="stargazer-clear-edges-btn"
                      disabled={edges.length === 0}
                      onClick={clearEdges}
                    >
                      <Icon name="trash" size={14} /> 모두 풀기
                    </button>
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="그릇 꾸미기 도구">
                    {s3Tabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tabNow === t}
                        className={`v2-tray-tab ${tabNow === t ? 'on' : ''}`}
                        data-testid={`stargazer-tab-${t}`}
                        onClick={() => {
                          sound.play('tap');
                          setTab(t);
                        }}
                      >
                        {STARGAZER_TAB_LABEL[t]}
                      </button>
                    ))}
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="v2-ghost-btn" data-testid="stargazer-prev-btn" onClick={() => goStep(2)}>
                      <Icon name="arrowLeft" size={14} /> 이전
                    </button>
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="stargazer-complete-btn"
                      onClick={onComplete}
                    >
                      별빛 작품 완성! <Icon name="sparkle" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={tabNow}>
                  {tabNow === 'vessel' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">그릇</span>
                      {STARGAZER_VESSELS.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          className={`v2-pick v2-thumb-pick stargazer-vessel-pick ${vessel === v.id ? 'on' : ''}`}
                          data-testid={`stargazer-vessel-${v.id}`}
                          aria-pressed={vessel === v.id}
                          title={v.hint}
                          onClick={() => {
                            setVessel(v.id);
                            sound.play('page');
                          }}
                        >
                          <WorkImg payload={{ ...payload, vessel: v.id }} size={34} />
                          <span className="v2-pick-name">{v.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'bead' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">구슬</span>
                      {STARGAZER_BEADS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${bead === b.id ? 'on' : ''}`}
                          data-testid={`stargazer-bead-${b.id}`}
                          aria-pressed={bead === b.id}
                          title={b.hint}
                          onClick={() => {
                            setBead(b.id);
                            sound.play('select');
                          }}
                        >
                          <i className="v2-swatch" style={{ background: b.hex }} aria-hidden="true" />
                          <span className="v2-pick-name">{b.name.replace(' 구슬', '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'ribbon' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">리본</span>
                      {STARGAZER_RIBBONS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${ribbon === r.id ? 'on' : ''}`}
                          data-testid={`stargazer-ribbon-${r.id}`}
                          aria-pressed={ribbon === r.id}
                          title={r.name}
                          onClick={() => {
                            setRibbon(r.id);
                            sound.play('select');
                          }}
                        >
                          <i className="v2-swatch" style={{ background: r.hex }} aria-hidden="true" />
                          <span className="v2-pick-name">{r.name.replace(' 리본', '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'charm' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">참</span>
                      {STARGAZER_CHARMS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`v2-pick v2-thumb-pick ${charm === c.id ? 'on' : ''}`}
                          data-testid={`stargazer-charm-${c.id}`}
                          aria-pressed={charm === c.id}
                          title={c.hint}
                          onClick={() => {
                            setCharm(c.id);
                            sound.play('stamp');
                          }}
                        >
                          {c.asset ? (
                            <img src={assetUrl(c.asset)} alt="" draggable={false} />
                          ) : (
                            <Icon name="close" size={14} />
                          )}
                          <span className="v2-pick-name">{c.name.replace(' 참', '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="telescope" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="stargazer-order-modal">
          <p className="modal-text soft">{mission.fromName}의 부탁 · {orderChip}</p>
          <ul className="cond-list">
            {checks.map((c) => (
              <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                <span className="cond-mark" aria-hidden="true">{c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}</span>
                <span className="cond-ico" aria-hidden="true"><Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} /></span>
                <span className="cond-text"><b>{c.label}</b><small>{c.hint}</small></span>
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="stargazer-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="telescope" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
          <ul className="missing-list">
            {missing.map((m) => (
              <li key={m.key}>
                <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
              알겠어요!
            </button>
          </div>
        </Modal>
      )}

      {clearConfirm && (
        <Modal title="꾸민 것을 모두 처음 상태로 돌릴까요?" icon="trash" onClose={() => setClearConfirm(false)} className="confirm-card" testId="stargazer-clear-confirm">
          <p className="modal-text">고른 그릇·구슬·리본·장식 참이 모두 처음 상태로 돌아가요. 별자리 선은 그대로 남아요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="stargazer-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="stargazer-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 되돌리기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal title="만들던 별빛 작품을 그만둘까요?" icon="telescope" onClose={() => setExitConfirm(false)} className="confirm-card" testId="work-exit-confirm">
          <p className="modal-text">지금 나가면 찾은 별자리와 꾸민 그릇이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 별지기 하기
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
        jobId="stargazer"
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
          if (wid) void openBaker('free', wid, 'stargazer');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal jobLabel={shopName} onClose={limitClose} onContinue={limitContinue} onCleanup={limitCleanup} />
      )}
    </div>
  );
}
