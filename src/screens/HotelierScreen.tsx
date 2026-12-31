import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeHotelierDraft } from '../domain/activityDrafts';
import { CoinPill, Modal, XpPill, TopBar, WorkImg } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
import type {
  HotelierBeddingId,
  HotelierCardId,
  HotelierGiftId,
  HotelierLightId,
  HotelierPlacement,
  HotelierPropId,
  HotelierSealId,
  HotelierSpotId,
  HotelierThemeId,
  HotelierWorkPayload,
  OrderCheck,
  RewardResult,
  Work,
  WorkKind,
} from '../domain/types';
import {
  HOTELIER_BEDDINGS,
  HOTELIER_BEDDING_BY_ID,
  HOTELIER_CARD_BY_ID,
  HOTELIER_CARDS,
  HOTELIER_GIFTS,
  HOTELIER_GIFT_BY_ID,
  HOTELIER_LIGHTS,
  HOTELIER_LIGHT_BY_ID,
  HOTELIER_PROPS,
  HOTELIER_PROP_BY_ID,
  HOTELIER_SEALS,
  HOTELIER_SEAL_BY_ID,
  HOTELIER_SPOTS,
  HOTELIER_SPOT_BY_ID,
  HOTELIER_THEMES,
  HOTELIER_THEME_BY_ID,
  HOTELIER_WORK_KIND_BY_ID,
  completeHotelierConditions,
  defaultHotelierFinish,
  evaluateHotelierOrder,
  hotelierPlacementAt,
  hotelierSparkleLevel,
  hotelierWorkCount,
  isHotelierDecorated,
  isHotelierWorkKind,
  rollHotelierRoomAvoidingOrder,
  sanitizeHotelierPayload,
  suggestHotelierTitle,
} from '../data/hotelier';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import { rrPath, starPath } from '../render/canvas';
import {
  drawHotelierRoom,
  drawHotelierWelcome,
  HOTELIER_FONT,
  wrapHotelierText,
  wrapHotelierWords,
} from '../render/hotelier';
import { ensureJobAssets, jobAssetPaths, missingAssets } from '../assets';
import { workPayloadOf, renderWorkDataUrl } from '../render/works';
import { sound } from '../audio/sound';
import { assetUrl } from '../assets';

type Step = 1 | 2 | 3;

interface HotelierDraftData {
  [key: string]: unknown;
  step: Step;
  theme: HotelierThemeId;
  bedding: HotelierBeddingId;
  light: HotelierLightId;
  placements: HotelierPlacement[];
  card: HotelierCardId;
  seal: HotelierSealId;
  gift: HotelierGiftId;
  spot: HotelierSpotId;
  history: HotelierPlacement[][];
  /** v1.1 — 입력해 둔 작품 이름도 임시 저장한다 (앨범에 다녀와도 이름이 사라지지 않게) */
  workName?: string;
}

/** 캔버스 논리 좌표 (16:9) — CSS 로 무대 안에 비율을 지켜 맞춘다 */
const FW = 1000;
const FH = 560;
const DPR = 2;

/** 1단계 객실 미리보기 상자 */
export const HOTELIER_STAGE_BOX = { x: 40, y: 68, s: 432 };
/** 2단계 객실 꾸미기 상자 */
export const HOTELIER_ROOM_BOX = { x: 56, y: 76, s: 440 };
/** 3단계 웰컴 카드 + 룸서비스 키 상자 */
export const HOTELIER_WELCOME_BOX = { x: 40, y: 40, W: 486, H: 484 };
/** 2단계 자리 판정 반지름 (논리 px, 객실 상자 한 변 대비) */
export const HOTELIER_SPOT_HIT_R = 0.09;
/** 라운드13 — 낮은 가로 화면에서 캔버스 안 설명판을 빼고 객실 장면을 크게 놓는 상자 */
export const HOTELIER_COMPACT_BOX = { x: 226, y: 6, s: 548 };

/** 객실 상자 안 진열 자리 중심의 논리 좌표 */
export function hotelierSpotPoint(spot: HotelierSpotId, box = HOTELIER_ROOM_BOX): { x: number; y: number } {
  const def = HOTELIER_SPOT_BY_ID[spot];
  return { x: box.x + def.x * box.s, y: box.y + def.y * box.s };
}

/** 2단계 캔버스 논리 좌표 (lx, ly) 아래의 진열 자리 (없으면 null) */
export function hotelierSpotHit(lx: number, ly: number, box = HOTELIER_ROOM_BOX): HotelierSpotId | null {
  let best: HotelierSpotId | null = null;
  let bestD = box.s * HOTELIER_SPOT_HIT_R + 8;
  for (const s of HOTELIER_SPOTS) {
    const cx = box.x + s.x * box.s;
    const cy = box.y + s.y * box.s;
    const d = Math.hypot(cx - lx, cy - ly);
    if (d <= bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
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

function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 30): void {
  ctx.save();
  rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.8)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(95, 191, 179, 0.55)';
  ctx.stroke();
  ctx.restore();
}

/**
 * 신규 직업 ③ 호텔리어(구름 호텔) — 마지막 10번째 직업의 3단계 미니게임.
 *  1) 객실 테마 & 침구·조명 고르기 — 테마 4종 × 침구 색 4종 × 조명 분위기 3종
 *  2) 마을 작품 & 소품으로 객실 꾸미기 — 진열 자리 6곳에 다른 9개 직업의 내 앨범 작품 또는 기본 호텔 소품 배치 (되돌리기·이 자리 비우기)
 *  3) 웰컴 카드 & 룸서비스 키 완성 — 웰컴 카드 문구 4안 × 리본·실링 색 4종 × 웰컴 기프트 4종
 */
export default function HotelierScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'hotelier') {
        return sanitizeHotelierPayload(w.payload as unknown as HotelierWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';

  // 주문 조건 중 1단계(테마·침구·조명)가 정해져 있으면 그 값으로 시작한다
  const ordered = useMemo(() => {
    if (isFree || !mission) return { theme: undefined, bedding: undefined, light: undefined };
    const pickKey = (name: string): string | undefined => {
      for (const c of mission.concreteConditions) {
        if (c.key === name && typeof c.value === 'string') return c.value;
        if (c.key.startsWith(`${name}:`)) return c.key.slice(name.length + 1);
      }
      return undefined;
    };
    const t = pickKey('theme');
    const b = pickKey('bedding');
    const l = pickKey('light');
    return {
      theme: t && t in HOTELIER_THEME_BY_ID ? (t as HotelierThemeId) : undefined,
      bedding: b && b in HOTELIER_BEDDING_BY_ID ? (b as HotelierBeddingId) : undefined,
      light: l && l in HOTELIER_LIGHT_BY_ID ? (l as HotelierLightId) : undefined,
    };
  }, [isFree, mission]);

  // 주문 조건 중 3단계(웰컴 카드·리본·기프트) 값 — 처음 기본값이 조건과 겹치면 '했어요!'가 미리 체크되므로 비켜 둔다
  const orderedFinish = useMemo(() => {
    if (isFree || !mission) return { card: undefined, seal: undefined, gift: undefined };
    const pickKey = (name: string): string | undefined => {
      for (const c of mission.concreteConditions) {
        if (c.key === name && typeof c.value === 'string') return c.value;
        if (c.key.startsWith(`${name}:`)) return c.key.slice(name.length + 1);
      }
      return undefined;
    };
    const cd = pickKey('card');
    const sl = pickKey('seal');
    const gf = pickKey('gift');
    return {
      card: cd && cd in HOTELIER_CARD_BY_ID ? (cd as HotelierCardId) : undefined,
      seal: sl && sl in HOTELIER_SEAL_BY_ID ? (sl as HotelierSealId) : undefined,
      gift: gf && gf in HOTELIER_GIFT_BY_ID ? (gf as HotelierGiftId) : undefined,
    };
  }, [isFree, mission]);

  const draftKey = activityDraftKey('hotelier', session);
  const [initialDraft] = useState<HotelierDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as HotelierDraftData | undefined) ?? null;
  });

  // 새 객실 — 매번 다른 테마·침구·조명이 주어진다 (주문 모드에서는 주문 조건과 겹치지 않는 값으로 시작)
  const [initialRoom] = useState(() => {
    if (initialDraft) return { theme: initialDraft.theme, bedding: initialDraft.bedding, light: initialDraft.light };
    if (seedWork) return { theme: seedWork.theme, bedding: seedWork.bedding, light: seedWork.light };
    return rollHotelierRoomAvoidingOrder(Math.random, ordered);
  });
  const [initialFinish] = useState(() => defaultHotelierFinish(orderedFinish));
  // v1.1 — 앨범에서 지워진 작품을 가리키는 진열은 임시 저장본에서도 치운다 (삭제한 작품이 객실에 다시 저장되지 않게)
  const aliveWorkIds = useMemo(() => new Set((data?.works ?? []).map((w) => w.id)), [data]);
  const prunePlacements = (list: HotelierPlacement[]): HotelierPlacement[] =>
    list.filter((p) => p.kind !== 'work' || !p.workId || aliveWorkIds.has(p.workId));
  // v1.2 — 앨범에서 진열 중인 작품을 지우고 돌아오면 빈 자리가 생긴 것을 한 번 알려 준다 (진열 자체는 조용히 지운다)
  const [restoredPruned] = useState(() =>
    (initialDraft?.placements ?? seedWork?.placements ?? []).some((p) => p.kind === 'work' && !!p.workId && !aliveWorkIds.has(p.workId)),
  );
  useEffect(() => {
    if (restoredPruned) setToast('앨범에서 지운 작품은 객실 진열에서 빠졌어요. 빈 자리에 다른 작품을 놓아 보세요!', 'hotel', 'info');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoredPruned]);

  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 3 : 1));
  const [theme, setTheme] = useState<HotelierThemeId>(initialRoom.theme);
  const [bedding, setBedding] = useState<HotelierBeddingId>(initialRoom.bedding);
  const [light, setLight] = useState<HotelierLightId>(initialRoom.light);
  const [placements, setPlacements] = useState<HotelierPlacement[]>(() =>
    prunePlacements(initialDraft?.placements ?? seedWork?.placements ?? []),
  );
  const [card, setCard] = useState<HotelierCardId>(initialDraft?.card ?? seedWork?.card ?? initialFinish.card);
  const [seal, setSeal] = useState<HotelierSealId>(initialDraft?.seal ?? seedWork?.seal ?? initialFinish.seal);
  const [gift, setGift] = useState<HotelierGiftId>(initialDraft?.gift ?? seedWork?.gift ?? initialFinish.gift);
  const [spot, setSpot] = useState<HotelierSpotId>(hotelierSpotAfterPrune(initialDraft?.placements ?? seedWork?.placements ?? [], aliveWorkIds));
  const [history, setHistory] = useState<HotelierPlacement[][]>(() =>
    (initialDraft?.history ?? []).map((snap) => prunePlacements(snap)),
  );

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [condDetailOpen, setCondDetailOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // 라운드13 — 667×320·844×390처럼 낮은 가로 화면: 캔버스 안 설명판(작은 글씨)을 줄이고 작업면을 크게 보여 준다
  const [compactStage, setCompactStage] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-height: 480px) and (max-width: 900px)');
    const on = () => setCompactStage(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const stateRef = useRef({
    step, theme, bedding, light, placements, card, seal, gift, spot, compact: compactStage,
  });
  stateRef.current = { step, theme, bedding, light, placements, card, seal, gift, spot, compact: compactStage };
  const paintRef = useRef<(now?: number) => void>(() => {});

  const payload: HotelierWorkPayload = {
    kind: 'hotelier', theme, bedding, light, placements, card, seal, gift,
  };
  const decorated = isHotelierDecorated(payload);

  // ── 앨범의 내 작품 (다른 9개 직업) — 진열 목록 ──
  const albumWorks = useMemo<Work[]>(() => {
    if (!data) return [];
    return data.works
      .filter((w) => isHotelierWorkKind(w.jobId) && w.payload && (w.payload as { kind?: string }).kind !== 'hotelier')
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [data]);
  const albumRefs = useMemo(() => albumWorks.map((w) => ({ id: w.id, jobId: w.jobId, title: w.title })), [albumWorks]);

  // 캔버스에 그릴 내 작품 그림 (필요한 직업 에셋을 지연 로딩한 뒤 한 번만 그려 둔다)
  const workImgRef = useRef<Record<string, HTMLImageElement>>({});
  const workLoadingRef = useRef<Set<string>>(new Set());
  const [, setImgTick] = useState(0);
  useEffect(() => {
    if (!data) return;
    for (const p of placements) {
      if (p.kind !== 'work' || !p.workId) continue;
      const id = p.workId;
      if (workImgRef.current[id] || workLoadingRef.current.has(id)) continue;
      const w = data.works.find((x) => x.id === id);
      if (!w) continue;
      const wp = workPayloadOf(w);
      if (!wp) continue;
      workLoadingRef.current.add(id);
      const kind = w.jobId as WorkKind;
      const finish = () => {
        try {
          const url = renderWorkDataUrl(wp, 220);
          const img = new Image();
          img.onload = () => {
            workImgRef.current[id] = img;
            setImgTick((t) => t + 1);
          };
          img.src = url;
        } catch {
          /* 그림을 못 그리면 직업 메달로 대신한다 */
        }
      };
      const need = missingAssets(jobAssetPaths(kind));
      if (need.length === 0) finish();
      else void ensureJobAssets(kind).then(finish);
    }
  }, [placements, data]);

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('hotelier');
  }, [session, mission, ensureJobMission]);

  // v1.1 — 주문 미션이 화면이 열린 뒤에 생겼을 때: 아직 손대지 않았다면 주문 조건과 겹치는 값만 다른 값으로 비킨다
  // (예전에는 주문 조건 값으로 맞춰 두어, 아이가 아무것도 고르지 않았는데 '했어요!'가 미리 체크됐다)
  const forcedAppliedRef = useRef(false);
  useEffect(() => {
    if (forcedAppliedRef.current || isFree || mission === null) return;
    if (initialDraft || seedWork) {
      forcedAppliedRef.current = true;
      return;
    }
    if (placements.length > 0) {
      forcedAppliedRef.current = true;
      return;
    }
    forcedAppliedRef.current = true;
    if (ordered.theme && ordered.theme === theme) setTheme(HOTELIER_THEMES.find((t) => t.id !== ordered.theme)?.id ?? theme);
    if (ordered.bedding && ordered.bedding === bedding) setBedding(HOTELIER_BEDDINGS.find((b) => b.id !== ordered.bedding)?.id ?? bedding);
    if (ordered.light && ordered.light === light) setLight(HOTELIER_LIGHTS.find((l) => l.id !== ordered.light)?.id ?? light);
    if (orderedFinish.card && orderedFinish.card === card) setCard(HOTELIER_CARDS.find((c) => c.id !== orderedFinish.card)?.id ?? card);
    if (orderedFinish.seal && orderedFinish.seal === seal) setSeal(HOTELIER_SEALS.find((s) => s.id !== orderedFinish.seal)?.id ?? seal);
    if (orderedFinish.gift && orderedFinish.gift === gift) setGift(HOTELIER_GIFTS.find((g) => g.id !== orderedFinish.gift)?.id ?? gift);
  }, [isFree, mission, ordered, orderedFinish, initialDraft, seedWork, theme, bedding, light, card, seal, gift, placements.length]);

  // v1.1 — 앨범에서 작품을 지우고 돌아오면(또는 백업을 불러오면) 사라진 작품을 가리키는 진열·되돌리기 기록을 정리한다
  useEffect(() => {
    setPlacements((cur) => {
      const next = cur.filter((p) => p.kind !== 'work' || !p.workId || aliveWorkIds.has(p.workId));
      return next.length === cur.length ? cur : next;
    });
    setHistory((h) => {
      let changed = false;
      const next = h.map((snap) => {
        const cleaned = snap.filter((p) => p.kind !== 'work' || !p.workId || aliveWorkIds.has(p.workId));
        if (cleaned.length !== snap.length) changed = true;
        return cleaned;
      });
      return changed ? next : h;
    });
  }, [aliveWorkIds]);

  useEffect(() => {
    (window as unknown as { __MT_HOTELIER__?: unknown }).__MT_HOTELIER__ = {
      getState: () => {
        const s = stateRef.current;
        const p = sanitizeHotelierPayload({
          kind: 'hotelier', theme: s.theme, bedding: s.bedding, light: s.light, placements: s.placements,
          card: s.card, seal: s.seal, gift: s.gift,
        });
        return {
          step: s.step,
          theme: s.theme,
          bedding: s.bedding,
          light: s.light,
          themeName: HOTELIER_THEME_BY_ID[s.theme]?.name,
          beddingName: HOTELIER_BEDDING_BY_ID[s.bedding]?.name,
          lightName: HOTELIER_LIGHT_BY_ID[s.light]?.name,
          placements: s.placements.map((x) => ({ ...x })),
          placementCount: s.placements.length,
          workCount: hotelierWorkCount(p),
          propCount: s.placements.filter((x) => x.kind === 'prop').length,
          decorated: isHotelierDecorated(p),
          sparkle: hotelierSparkleLevel(p),
          card: s.card,
          seal: s.seal,
          gift: s.gift,
          cardText: HOTELIER_CARD_BY_ID[s.card]?.text,
          sealName: HOTELIER_SEAL_BY_ID[s.seal]?.name,
          giftName: HOTELIER_GIFT_BY_ID[s.gift]?.name,
          spot: s.spot,
          spotName: HOTELIER_SPOT_BY_ID[s.spot]?.name,
          title: suggestHotelierTitle(p),
        };
      },
      stageBox: HOTELIER_STAGE_BOX,
      roomBox: HOTELIER_ROOM_BOX,
      welcomeBox: HOTELIER_WELCOME_BOX,
      spotPoint: (id: HotelierSpotId) => hotelierSpotPoint(id, HOTELIER_ROOM_BOX),
      fw: FW,
      fh: FH,
    };
    return () => {};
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
    const p = sanitizeHotelierPayload({
      kind: 'hotelier', theme: s.theme, bedding: s.bedding, light: s.light, placements: s.placements,
      card: s.card, seal: s.seal, gift: s.gift,
    });
    const themeDef = HOTELIER_THEME_BY_ID[p.theme];
    const beddingDef = HOTELIER_BEDDING_BY_ID[p.bedding];
    const lightDef = HOTELIER_LIGHT_BY_ID[p.light];

    if (s.step === 1) {
      const B = s.compact ? HOTELIER_COMPACT_BOX : HOTELIER_STAGE_BOX;
      drawHotelierRoom(ctx, p, B.x, B.y, B.s, { now, frame: 'rgba(255, 253, 248, 0.95)' });
      if (s.compact) return;
      // 위쪽 이름표
      ctx.save();
      const tag = `${themeDef.name} · ${beddingDef.name} 침구 · ${lightDef.name}`;
      ctx.font = `700 19px ${HOTELIER_FONT}`;
      const tw = Math.min(430, ctx.measureText(tag).width);
      rrPath(ctx, B.x + 4, B.y - 42, tw + 32, 32, 16);
      ctx.fillStyle = 'rgba(255, 251, 240, 0.95)'; 
      ctx.fill();
      ctx.strokeStyle = 'rgba(95, 191, 179, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#3E6F68';
      ctx.textAlign = 'left';
      ctx.fillText(tag, B.x + 20, B.y - 26);
      ctx.restore();

      // 오른쪽 패널 — 1단계 안내
      drawPanel(ctx, 496, 30, 472, 500, 30);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = `700 24px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#3E6F68';
      ctx.fillText('1단계 · 객실 테마 & 침구·조명', 524, 68);
      ctx.font = `600 15px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#5E8C86';
      ctx.fillText('마음에 드는 객실을 골라 손님을 맞을 준비를 해요!', 524, 98);

      const rows: Array<{ label: string; value: string; hint: string; swatch: string; }> = [
        { label: '객실 테마', value: themeDef.name, hint: themeDef.hint, swatch: themeDef.color },
        { label: '침구 색', value: beddingDef.name, hint: beddingDef.hint, swatch: beddingDef.swatch },
        { label: '조명 분위기', value: lightDef.name, hint: lightDef.hint, swatch: lightDef.dark ? '#3B4688' : lightDef.top },
      ];
      rows.forEach((row, i) => {
        const cy = 122 + i * 116;
        rrPath(ctx, 518, cy, 428, 102, 22);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(95, 191, 179, 0.45)';
        ctx.lineWidth = 3;
        ctx.stroke();
        // 스와치
        rrPath(ctx, 536, cy + 22, 58, 58, 18);
        ctx.fillStyle = row.swatch;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = `700 15px ${HOTELIER_FONT}`;
        ctx.fillStyle = '#5E8C86';
        ctx.fillText(row.label, 610, cy + 26);
        ctx.font = `700 20px ${HOTELIER_FONT}`;
        ctx.fillStyle = '#554B45';
        ctx.fillText(row.value, 610, cy + 52);
        ctx.font = `600 14px ${HOTELIER_FONT}`;
        ctx.fillStyle = '#8A9A97';
        ctx.fillText(wrapHotelierText(ctx, row.hint, 314, 1)[0] ?? row.hint, 610, cy + 78);
      });
      ctx.font = `600 14.5px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#5E8C86';
      ctx.fillText('아래에서 테마·침구·조명을 고르면 객실이 바로 바뀌어요!', 524, 512);
      ctx.restore();
      // 반짝이
      for (let i = 0; i < 3; i++) {
        const t = now / 700 + i * 2.1;
        starPath(ctx, 932 + Math.sin(t) * 8, 50 + i * 14, 4, 6, 2, -Math.PI / 2);
        ctx.fillStyle = 'rgba(95, 191, 179, 0.8)';
        ctx.fill();
      }
      return;
    }

    if (s.step === 2) {
      const B = s.compact ? HOTELIER_COMPACT_BOX : HOTELIER_ROOM_BOX;
      drawHotelierRoom(ctx, p, B.x, B.y, B.s, {
        now,
        showEmptySpots: true,
        activeSpot: s.spot,
        workImages: workImgRef.current,
        labels: !s.compact,
        frame: '#5FBFB3',
      });
      if (s.compact) return;

      drawPanel(ctx, 520, 30, 450, 500, 30);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = `700 23px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#3E6F68';
      ctx.fillText(`2단계 · ${HOTELIER_SPOT_BY_ID[s.spot].name} 꾸미기`, 546, 66);

      // 자리 6곳 목록 (2열 × 3행)
      HOTELIER_SPOTS.forEach((sp, i) => {
        const col = i % 2;
        const row = i >> 1;
        const x = 540 + col * 214;
        const y = 92 + row * 62;
        const placed = p.placements.find((q) => q.spot === sp.id);
        const active = s.spot === sp.id;
        rrPath(ctx, x, y, 204, 52, 16);
        ctx.fillStyle = active ? '#FFF4D2' : 'rgba(255, 255, 255, 0.7)';
        ctx.fill();
        ctx.strokeStyle = active ? '#E0A83C' : 'rgba(95, 191, 179, 0.45)';
        ctx.lineWidth = active ? 3 : 2;
        ctx.stroke();
        ctx.font = `700 15px ${HOTELIER_FONT}`;
        ctx.fillStyle = active ? '#7A4E12' : '#4B6B66';
        ctx.fillText(sp.name, x + 12, y + 18);
        ctx.font = `600 13px ${HOTELIER_FONT}`;
        let sub = '빈 자리 · 눌러서 고르기';
        let subColor = '#9AA7A5';
        if (placed?.kind === 'work') {
          const kd = HOTELIER_WORK_KIND_BY_ID[placed.workJob ?? ''];
          sub = `내 작품 · ${kd?.noun ?? '작품'}`;
          subColor = '#B4682B';
        } else if (placed?.kind === 'prop') {
          sub = `기본 소품 · ${HOTELIER_PROP_BY_ID[placed.prop ?? '']?.name ?? '소품'}`;
          subColor = '#3E7F77';
        }
        ctx.fillStyle = subColor;
        ctx.fillText(wrapHotelierText(ctx, sub, 178, 1)[0] ?? sub, x + 12, y + 38);
        // 작은 상태 점
        ctx.beginPath();
        ctx.arc(x + 186, y + 17, 6, 0, Math.PI * 2);
        ctx.fillStyle = placed ? (placed.kind === 'work' ? '#F2B84B' : '#5FBFB3') : 'rgba(160, 175, 172, 0.5)';
        ctx.fill();
      });

      // 반짝 배지 + 진열 현황
      const sparkle = hotelierSparkleLevel(p);
      const wc = hotelierWorkCount(p);
      rrPath(ctx, 540, 292, 410, 74, 20);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242, 184, 75, 0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = `700 15px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#9A6A1E';
      ctx.fillText('내 작품 진열 반짝 배지', 558, 314);
      for (let i = 0; i < 3; i++) {
        starPath(ctx, 700 + i * 28, 314, 5, 11, 5, -Math.PI / 2);
        ctx.fillStyle = i < sparkle ? '#F2B84B' : 'rgba(200, 190, 170, 0.45)';
        ctx.fill();
      }
      ctx.font = `600 15px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#554B45';
      ctx.fillText(
        wc > 0 ? `다른 9개 직업의 내 작품 ${wc}개를 진열했어요!` : '앨범에 있는 내 작품을 진열하면 반짝 배지가 켜져요!',
        558,
        346,
      );

      // 지금 자리 안내
      rrPath(ctx, 540, 378, 410, 92, 20);
      ctx.fillStyle = 'rgba(240, 250, 248, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(95, 191, 179, 0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = `700 15px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#3E7F77';
      ctx.fillText('지금 고른 자리', 558, 400);
      ctx.font = `700 18px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#554B45';
      const curSpot = HOTELIER_SPOT_BY_ID[s.spot];
      ctx.fillText(`${curSpot.name} — ${curSpot.hint}`, 558, 426);
      ctx.font = `600 13.5px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#6E8B86';
      ctx.fillText('빈 자리를 누르거나 아래에서 「내 작품」·「기본 소품」을 골라 톡 놓아요.', 558, 452);

      ctx.font = `600 13.5px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#5E8C86';
      ctx.fillText('같은 자리에 다른 작품을 놓으면 새것으로 바뀌고, [이 자리 비우기]로 비워요.', 546, 490);
      ctx.fillText(`진열한 자리 ${p.placements.length} / ${HOTELIER_SPOTS.length}`, 546, 512);
      ctx.restore();
      return;
    }

    // ── 3단계: 웰컴 카드 + 룸서비스 키 미리보기 ──
    const C = s.compact ? { x: 257, y: 38, W: 486, H: 484 } : HOTELIER_WELCOME_BOX;
    drawHotelierWelcome(ctx, p, C.x, C.y, C.W, C.H, { shadow: true });
    if (s.compact) return;

    drawPanel(ctx, 548, 30, 422, 500, 30);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = `700 23px ${HOTELIER_FONT}`;
    ctx.fillStyle = '#3E6F68';
    ctx.fillText('3단계 · 웰컴 카드 & 룸서비스 키', 572, 66);

    const cardDef = HOTELIER_CARD_BY_ID[p.card];
    const sealDef = HOTELIER_SEAL_BY_ID[p.seal];
    const giftDef = HOTELIER_GIFT_BY_ID[p.gift];
    const rows: Array<[string, string]> = [
      ['객실', `${themeDef.name}`],
      ['침구 · 조명', `${beddingDef.name} · ${lightDef.name}`],
      ['진열 자리', `${p.placements.length}곳 (내 작품 ${hotelierWorkCount(p)}개)`],
      ['웰컴 카드', `“${cardDef.text}”`],
      ['리본·실링', sealDef.name],
      ['웰컴 기프트', giftDef.name],
    ];
    rows.forEach(([label, value], i) => {
      const y = 102 + i * 40;
      ctx.font = `600 14px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#7E9A96';
      ctx.fillText(label, 576, y);
      ctx.font = `700 16px ${HOTELIER_FONT}`;
      ctx.fillStyle = '#554B45';
      ctx.fillText(wrapHotelierText(ctx, value, 262, 1)[0] ?? value, 676, y);
    });

    // 웰컴 카드 문구 칩 미리보기
    const ty = 356;
    rrPath(ctx, 568, ty, 384, 120, 20);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 184, 75, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `700 14.5px ${HOTELIER_FONT}`;
    ctx.fillStyle = '#9A6A1E';
    ctx.fillText('카드에 크게 쓰이는 문구', 586, ty + 26);
    ctx.font = `700 19px ${HOTELIER_FONT}`;
    ctx.fillStyle = '#5B4326';
    wrapHotelierWords(ctx, cardDef.text, 348, 2).forEach((l, i) => ctx.fillText(l, 586, ty + 58 + i * 24));
    ctx.font = `600 14px ${HOTELIER_FONT}`;
    ctx.fillStyle = '#9A845F';
    ctx.fillText(cardDef.sub, 586, ty + 100);

    ctx.font = `600 13.5px ${HOTELIER_FONT}`;
    ctx.fillStyle = '#5E8C86';
    ctx.fillText('문구·리본 색·기프트를 고르면 카드와 열쇠 태그가 함께 바뀌어요.', 576, 494);
    ctx.fillText(`완성 제목: 「${suggestHotelierTitle(p)}」`, 576, 515);
    ctx.restore();
  };
  paintRef.current = paint;

  useEffect(() => {
    paintRef.current(performance.now());
  });

  // 스타 램프 반짝임 — 3단계가 아니고 별빛 램프일 때만 천천히 다시 그린다
  useEffect(() => {
    if (light !== 'starlamp' || step === 3) return;
    const id = window.setInterval(() => paintRef.current(performance.now()), 260);
    return () => window.clearInterval(id);
  }, [light, step]);

  // 작업 초안 저장 (완료·저장된 작품은 제외) — 입력해 둔 작품 이름도 함께 저장해 앨범에 다녀와도 남는다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: HotelierDraftData = serializeHotelierDraft({
      step, theme, bedding, light, placements, card, seal, gift, spot, history, workName,
    });
    useGame.getState().setActivityDraft(draftKey, 'hotelier', d);
  }, [draftKey, saved, step, theme, bedding, light, placements, card, seal, gift, spot, history, workName]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateHotelierOrder(conditions, payload) : [];
  const suggested = suggestHotelierTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'hotelier');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'hotelier');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '손님'}의 부탁`;
  const hasWork =
    placements.length > 0 ||
    card !== 'welcome' ||
    seal !== 'rose' ||
    gift !== 'macaron' ||
    theme !== initialRoom.theme ||
    bedding !== initialRoom.bedding ||
    light !== initialRoom.light;

  const pushHistory = () => setHistory((h) => [...h.slice(-39), placements.map((x) => ({ ...x }))]);

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  // ── 1단계: 테마·침구·조명 ──
  const applyTheme = (id: HotelierThemeId) => {
    if (id === theme) return;
    setTheme(id);
    sound.play('select');
  };
  const applyBedding = (id: HotelierBeddingId) => {
    if (id === bedding) return;
    setBedding(id);
    sound.play('select');
  };
  const applyLight = (id: HotelierLightId) => {
    if (id === light) return;
    setLight(id);
    sound.play('select');
  };
  const reroll = () => {
    let next = rollHotelierRoomAvoidingOrder(Math.random, ordered);
    for (let k = 0; k < 12 && next.theme === theme && next.bedding === bedding && next.light === light; k++) {
      next = rollHotelierRoomAvoidingOrder(Math.random, ordered);
    }
    setTheme(next.theme);
    setBedding(next.bedding);
    setLight(next.light);
    sound.play('page');
    setToast(
      `새 객실! ${HOTELIER_THEME_BY_ID[next.theme].name} · ${HOTELIER_BEDDING_BY_ID[next.bedding].name} 침구 · ${HOTELIER_LIGHT_BY_ID[next.light].name}`,
      'hotel',
      'info',
    );
  };

  // ── 2단계: 진열 자리 꾸미기 ──
  const placeItem = (item: Omit<HotelierPlacement, 'spot'>) => {
    pushHistory();
    setPlacements((cur) => {
      const next = cur.filter((q) => q.spot !== spot && !(item.kind === 'work' && q.kind === 'work' && q.workId === item.workId));
      next.push({ ...item, spot } as HotelierPlacement);
      return next.sort((a, b) => HOTELIER_SPOTS.findIndex((s) => s.id === a.spot) - HOTELIER_SPOTS.findIndex((s) => s.id === b.spot));
    });
    sound.play('place');
  };
  const applyProp = (prop: HotelierPropId) => {
    placeItem({ kind: 'prop', prop });
    // 다음 빈 자리로 자동 이동
    const filled = new Set([...placements.filter((q) => q.spot !== spot).map((q) => q.spot), spot]);
    const nextEmpty = HOTELIER_SPOTS.find((s) => !filled.has(s.id));
    if (nextEmpty) setSpot(nextEmpty.id);
  };
  const applyWork = (w: Work) => {
    if (!isHotelierWorkKind(w.jobId)) return;
    placeItem({ kind: 'work', workId: w.id, workJob: w.jobId, workTitle: (w.title ?? '').slice(0, 24) });
    const filled = new Set([...placements.filter((q) => q.spot !== spot && q.workId !== w.id).map((q) => q.spot), spot]);
    const nextEmpty = HOTELIER_SPOTS.find((s) => !filled.has(s.id));
    if (nextEmpty) setSpot(nextEmpty.id);
  };
  const clearSpot = () => {
    if (!placements.some((q) => q.spot === spot)) return;
    pushHistory();
    setPlacements((cur) => cur.filter((q) => q.spot !== spot));
    sound.play('remove');
    setToast(`${HOTELIER_SPOT_BY_ID[spot].name} 자리를 비웠어요.`, 'info', 'info');
  };
  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setPlacements(last.map((x) => ({ ...x })));
    sound.play('remove');
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = stateRef.current;
    if (st.step !== 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * FW;
    const ly = ((e.clientY - rect.top) / Math.max(1, rect.height)) * FH;
    const B = st.compact ? HOTELIER_COMPACT_BOX : HOTELIER_ROOM_BOX;
    if (lx < B.x || lx > B.x + B.s || ly < B.y || ly > B.y + B.s) return;
    const hit = hotelierSpotHit(lx, ly, B);
    if (hit && hit !== st.spot) {
      setSpot(hit);
      sound.play('tap');
    }
  };

  const clearAll = () => {
    if (!hasWork) return;
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    pushHistory();
    setPlacements([]);
    setCard('welcome');
    setSeal('rose');
    setGift('macaron');
    setTheme(initialRoom.theme);
    setBedding(initialRoom.bedding);
    setLight(initialRoom.light);
    setSpot(HOTELIER_SPOTS[0].id);
    sound.play('remove');
    setToast('객실 꾸밈을 처음 상태로 돌렸어요!', 'info', 'info');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    if (next === 3 && !decorated) {
      sound.play('softError');
      setToast('먼저 2단계에서 진열 자리 한 곳 이상에 내 작품이나 기본 소품을 놓아 주세요!', 'hotel', 'soft');
      return;
    }
    sound.play('page');
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (!decorated) {
      sound.play('softError');
      setToast('2단계에서 진열 자리 한 곳 이상에 내 작품이나 기본 소품을 놓아 주세요!', 'hotel', 'soft');
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const applyCompleted = (out: HotelierWorkPayload) => {
    setTheme(out.theme);
    setBedding(out.bedding);
    setLight(out.light);
    setPlacements(out.placements);
    setCard(out.card);
    setSeal(out.seal);
    setGift(out.gift);
  };

  /** 2단계 빠른 완성 — 남은 조건과 최소 꾸미기를 채우고 3단계로 넘어간다 */
  const quickCompleteStep2 = () => {
    let out = sanitizeHotelierPayload(payload);
    if (!isFree) out = completeHotelierConditions(out, conditions, albumRefs);
    else if (!isHotelierDecorated(out)) {
      out = sanitizeHotelierPayload({
        ...out,
        placements: out.placements.length ? out.placements : [{ spot: 'nightstand', kind: 'prop', prop: 'cake' }],
      });
    }
    pushHistory();
    applyCompleted(out);
    setMissing(null);
    sound.play('page');
    setStep(3);
  };

  /** 3단계 빠른 완성 — 조건을 모두 채우고 결과 확인 창을 연다 */
  const quickCompleteStep3 = () => {
    let out = sanitizeHotelierPayload(payload);
    if (!isFree) out = completeHotelierConditions(out, conditions, albumRefs);
    else if (!isHotelierDecorated(out)) {
      out = sanitizeHotelierPayload({
        ...out,
        placements: out.placements.length ? out.placements : [{ spot: 'nightstand', kind: 'prop', prop: 'cake' }],
      });
    }
    applyCompleted(out);
    setMissing(null);
    sound.play('page');
    setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = sanitizeHotelierPayload(payload);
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 객실은 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 호텔에서 호텔리어를 해요!', 'lock', 'soft');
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
      const d: HotelierDraftData = serializeHotelierDraft({
        step, theme, bedding, light, placements, card, seal, gift, spot, history, workName,
      });
      useGame.getState().setActivityDraft(draftKey, 'hotelier', d);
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
    const room = rollHotelierRoomAvoidingOrder(Math.random, ordered);
    const finish = defaultHotelierFinish(orderedFinish);
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setTheme(room.theme);
    setBedding(room.bedding);
    setLight(room.light);
    setPlacements([]);
    setCard(finish.card);
    setSeal(finish.seal);
    setGift(finish.gift);
    setSpot(HOTELIER_SPOTS[0].id);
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
    else await openBaker('order', null, 'hotelier');
  };

  const currentPlacement = hotelierPlacementAt(payload, spot);
  const sparkle = hotelierSparkleLevel(payload);

  const toolBadge =
    step === 1
      ? `1단계 · ${HOTELIER_THEME_BY_ID[theme].name} · ${HOTELIER_BEDDING_BY_ID[bedding].name} 침구 · ${HOTELIER_LIGHT_BY_ID[light].name}`
      : step === 2
        ? decorated
          ? `2단계 · ${HOTELIER_SPOT_BY_ID[spot].name} 꾸미는 중 — 다음은 웰컴 카드`
          : `2단계 · 진열 자리를 눌러 내 작품·소품을 놓아요`
        : `3단계 · ${HOTELIER_CARD_BY_ID[card].name} 카드 · ${HOTELIER_SEAL_BY_ID[seal].name} · ${HOTELIER_GIFT_BY_ID[gift].name}`;

  const summaryText =
    step === 1
      ? `${HOTELIER_THEME_BY_ID[theme].name} · ${HOTELIER_BEDDING_BY_ID[bedding].name} · ${HOTELIER_LIGHT_BY_ID[light].name}`
      : step === 2
        ? `${HOTELIER_SPOT_BY_ID[spot].name} · 진열 ${placements.length}/${HOTELIER_SPOTS.length} · 내 작품 ${hotelierWorkCount(payload)}개 · 반짝 배지 Lv.${sparkle}`
        : `“${HOTELIER_CARD_BY_ID[card].text}” · ${HOTELIER_SEAL_BY_ID[seal].name} · ${HOTELIER_GIFT_BY_ID[gift].name}`;

  const spotFilled = (id: HotelierSpotId) => placements.some((q) => q.spot === id);

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen hotelier-screen"
      data-testid="hotelier-screen"
      data-step={step}
      data-theme={theme}
      data-bedding={bedding}
      data-light={light}
      data-card={card}
      data-seal={seal}
      data-gift={gift}
      data-spot={spot}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="hotelier-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name="hotel" size={16} /> {isFree ? '자유 창작' : '호텔리어 주문'}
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
            <button className="btn btn-hud btn-sage" data-testid="hotelier-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel farmer-order hotelier-order" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name="hotel" size={26} strokeWidth={1.4} />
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
              <OrderCondCompact checks={checks} open={condDetailOpen} onOpen={() => setCondDetailOpen(true)} onClose={() => setCondDetailOpen(false)} testIdPrefix="hotelier-cond" />
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>테마·침구·조명·진열·웰컴 카드 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="hotel" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>구름 호텔 객실을 테마·내 작품·웰컴 카드로 꾸며요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps step-tabs" role="tablist" aria-label="호텔리어 순서 — 단계를 눌러 언제든 돌아가요">
            {(
              [
                { id: 1 as Step, label: '객실', full: '1단계 · 객실 테마 & 침구·조명' },
                { id: 2 as Step, label: '진열', full: '2단계 · 마을 작품 & 소품으로 꾸미기' },
                { id: 3 as Step, label: '웰컴', full: '3단계 · 웰컴 카드 & 룸서비스 키' },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                className={`bstep step-tab ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`hotelier-step-tab-${s.id}`}
                title={s.full}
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
          <div className="activity-stage farmer-stage hotelier-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-hotelier.jpg')})` }}>
            <div className="farmer-canvas-wrap hotelier-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FW * DPR}
                height={FH * DPR}
                className="farmer-canvas hotelier-canvas"
                data-testid="hotelier-canvas"
                data-step={step}
                aria-label="객실 테마·침구·조명 미리보기, 진열 자리 꾸미기, 웰컴 카드·룸서비스 키 미리보기 무대"
                onPointerDown={onCanvasPointerDown}
              />
            </div>
            <span className="fashion-tool-badge farmer-tool-badge hotelier-tool-badge" data-testid="hotelier-tool-badge">
              {toolBadge}
            </span>
            <div className="fashion-summary farmer-summary hotelier-summary" data-testid="hotelier-summary">
              {summaryText}
            </div>
            {compactStage && (
              <div className="small-goal" data-testid="hotelier-small-goal">
                {toolBadge}
              </div>
            )}
          </div>

          <div className="baker-tools activity-tools fashion-tools farmer-tools hotelier-tools" data-testid="hotelier-tools">
            <div className="activity-tool-scroll farmer-tool-scroll hotelier-tool-scroll">
              {step === 1 && (
                <>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      1단계 · 객실 테마 <small>어떤 분위기의 객실일까요?</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-theme-row">
                      <div className="hotelier-card-row" role="group" aria-label="객실 테마 고르기">
                        {HOTELIER_THEMES.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className={`hotelier-pick-card hotelier-theme-card ${theme === t.id ? 'on' : ''}`}
                            data-testid={`hotelier-theme-${t.id}`}
                            aria-pressed={theme === t.id}
                            title={t.hint}
                            onClick={() => applyTheme(t.id)}
                          >
                            <img src={assetUrl(t.asset)} alt="" className="hotelier-pick-thumb hotelier-theme-thumb" draggable={false} />
                            <span className="hotelier-pick-name">{t.name}</span>
                            {theme === t.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      1단계 · 침구 색 <small>이불에 스며드는 색</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-bedding-row">
                      <div className="hotelier-chip-row">
                        {HOTELIER_BEDDINGS.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className={`tool-chip hotelier-bedding-chip ${bedding === b.id ? 'on' : ''}`}
                            data-testid={`hotelier-bedding-${b.id}`}
                            aria-pressed={bedding === b.id}
                            title={b.hint}
                            onClick={() => applyBedding(b.id)}
                          >
                            {bedding === b.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="hotelier-swatch" style={{ background: b.swatch }} aria-hidden="true" />
                            {b.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      1단계 · 조명 분위기 <small>방에 드는 빛</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-light-row">
                      <div className="hotelier-chip-row">
                        {HOTELIER_LIGHTS.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            className={`tool-chip hotelier-light-chip ${light === l.id ? 'on' : ''}`}
                            data-testid={`hotelier-light-${l.id}`}
                            aria-pressed={light === l.id}
                            title={l.hint}
                            onClick={() => applyLight(l.id)}
                          >
                            {light === l.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="hotelier-light-dot" style={{ background: l.dark ? 'linear-gradient(135deg,#4A58A8,#232B60)' : l.top }} aria-hidden="true" />
                            {l.name}
                          </button>
                        ))}
                        <button type="button" className="btn btn-ghost btn-sm hotelier-dice-btn" data-testid="hotelier-reroll" title="다른 객실 받기" onClick={reroll}>
                          <Icon name="dice" size={14} /> 다른 객실
                        </button>
                      </div>
                    </HScroll>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      2단계 · 진열 자리 <small>빈 자리를 누르거나 칩으로 골라요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-spot-row">
                      <div className="hotelier-chip-row" role="tablist" aria-label="진열 자리 고르기">
                        {HOTELIER_SPOTS.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            role="tab"
                            aria-selected={spot === s.id}
                            className={`tool-chip hotelier-spot-chip ${spot === s.id ? 'on' : ''} ${spotFilled(s.id) ? 'filled' : ''}`}
                            data-testid={`hotelier-spot-${s.id}`}
                            aria-pressed={spot === s.id}
                            title={s.hint}
                            onClick={() => {
                              if (spot === s.id) return;
                              setSpot(s.id);
                              sound.play('tap');
                            }}
                          >
                            {spot === s.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {s.name}
                            {spotFilled(s.id) && <span className="hotelier-spot-dot" aria-hidden="true" />}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      2단계 · 내 작품 (앨범) <small>다른 9개 직업에서 만든 작품을 진열해요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-work-row">
                      <div className="hotelier-card-row">
                        {albumWorks.length === 0 && (
                          <span className="hotelier-empty-note" data-testid="hotelier-work-empty">
                            아직 앨범에 진열할 작품이 없어요 — 기본 소품으로도 꾸밀 수 있어요!
                          </span>
                        )}
                        {albumWorks.map((w, i) => {
                          const kd = HOTELIER_WORK_KIND_BY_ID[w.jobId];
                          const on = currentPlacement?.kind === 'work' && currentPlacement.workId === w.id;
                          const placedElsewhere = placements.some((q) => q.kind === 'work' && q.workId === w.id && q.spot !== spot);
                          return (
                            <button
                              key={w.id}
                              type="button"
                              className={`hotelier-pick-card hotelier-work-card ${on ? 'on' : ''} ${placedElsewhere ? 'elsewhere' : ''}`}
                              data-testid={`hotelier-work-${i}`}
                              data-job={w.jobId}
                              data-work-id={w.id}
                              aria-pressed={on}
                              title={`${kd?.jobName} · ${w.title}`}
                              onClick={() => applyWork(w)}
                            >
                              <WorkImg payload={workPayloadOf(w)!} size={40} />
                              <span className="hotelier-pick-name">{kd?.noun ?? '작품'}</span>
                              {on && (
                                <span className="thumb-check" aria-hidden="true">
                                  <Icon name="check" size={11} strokeWidth={2.4} />
                                </span>
                              )}
                              {placedElsewhere && !on && <span className="hotelier-elsewhere-dot" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      2단계 · 기본 호텔 소품 <small>아직 작품이 없어도 꾸밀 수 있어요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-prop-row">
                      <div className="hotelier-chip-row">
                        {HOTELIER_PROPS.map((pr) => (
                          <button
                            key={pr.id}
                            type="button"
                            className={`tool-chip hotelier-prop-chip ${currentPlacement?.kind === 'prop' && currentPlacement.prop === pr.id ? 'on' : ''}`}
                            data-testid={`hotelier-prop-${pr.id}`}
                            title={pr.hint}
                            onClick={() => applyProp(pr.id)}
                          >
                            <img src={assetUrl(pr.asset)} alt="" className="hotelier-prop-thumb" draggable={false} />
                            {pr.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      3단계 · 웰컴 카드 문구 <small>카드에 크게 쓰여요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-card-row">
                      <div className="hotelier-chip-row">
                        {HOTELIER_CARDS.map((cd) => (
                          <button
                            key={cd.id}
                            type="button"
                            className={`tool-chip hotelier-card-chip ${card === cd.id ? 'on' : ''}`}
                            data-testid={`hotelier-card-${cd.id}`}
                            aria-pressed={card === cd.id}
                            title={`${cd.text} — ${cd.sub}`}
                            onClick={() => {
                              if (card === cd.id) return;
                              setCard(cd.id);
                              sound.play('select');
                            }}
                          >
                            {card === cd.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {cd.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      3단계 · 리본·실링 색 <small>열쇠 태그와 카드 봉인</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-seal-row">
                      <div className="hotelier-chip-row">
                        {HOTELIER_SEALS.map((sl) => (
                          <button
                            key={sl.id}
                            type="button"
                            className={`tool-chip hotelier-seal-chip ${seal === sl.id ? 'on' : ''}`}
                            data-testid={`hotelier-seal-${sl.id}`}
                            aria-pressed={seal === sl.id}
                            title={sl.name}
                            onClick={() => {
                              if (seal === sl.id) return;
                              setSeal(sl.id);
                              sound.play('select');
                            }}
                          >
                            {seal === sl.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="hotelier-swatch" style={{ background: sl.hex }} aria-hidden="true" />
                            {sl.name.replace(' 리본', '')}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row hotelier-row-full">
                    <span className="tool-label">
                      3단계 · 웰컴 기프트 <small>손님께 드리는 작은 선물</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="hotelier-gift-row">
                      <div className="hotelier-card-row">
                        {HOTELIER_GIFTS.map((gf) => (
                          <button
                            key={gf.id}
                            type="button"
                            className={`hotelier-pick-card hotelier-gift-card ${gift === gf.id ? 'on' : ''}`}
                            data-testid={`hotelier-gift-${gf.id}`}
                            aria-pressed={gift === gf.id}
                            title={gf.hint}
                            onClick={() => {
                              if (gift === gf.id) return;
                              setGift(gf.id);
                              sound.play('select');
                            }}
                          >
                            <img src={assetUrl(gf.asset)} alt="" className="hotelier-pick-thumb hotelier-gift-thumb" draggable={false} />
                            <span className="hotelier-pick-name">{gf.name}</span>
                            {gift === gf.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}
            </div>

            <div className="tool-actions fashion-actions farmer-actions hotelier-actions">
              {step === 1 && (
                <>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="hotelier-step-next" onClick={() => goStep(2)}>
                    다음: 진열 꾸미기 <Icon name="arrowRight" size={16} />
                  </button>
                </>
              )}
              {step === 2 && (
                <>
                  <button className="btn btn-ghost btn-sm" data-testid="hotelier-undo-btn" disabled={history.length === 0} onClick={undo}>
                    <Icon name="undo" size={14} /> 되돌리기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="hotelier-clear-spot-btn" disabled={!currentPlacement} onClick={clearSpot}>
                    <Icon name="trash" size={14} /> 이 자리 비우기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="hotelier-quick-btn" onClick={quickCompleteStep2}>
                    <Icon name="sparkle" size={14} /> 빠른 완성
                  </button>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="hotelier-step-next-2" disabled={!decorated} onClick={() => goStep(3)}>
                    다음: 웰컴 카드 <Icon name="arrowRight" size={16} />
                  </button>
                </>
              )}
              {step === 3 && (
                <>
                  <button className="btn btn-ghost btn-sm" data-testid="hotelier-clear-btn" disabled={!hasWork} onClick={clearAll}>
                    <Icon name="trash" size={14} /> 전체 되돌리기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="hotelier-quick-btn-3" onClick={quickCompleteStep3}>
                    <Icon name="sparkle" size={14} /> 빠른 완성
                  </button>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="hotelier-complete-btn" onClick={onComplete}>
                    구름 호텔 객실 완성! <Icon name="sparkle" size={16} />
                  </button>
                </>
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
        <Modal title="객실 꾸밈을 모두 처음 상태로 돌릴까요?" icon="trash" onClose={() => setClearConfirm(false)} className="confirm-card" testId="hotelier-clear-confirm">
          <p className="modal-text">객실 테마·침구·조명, 진열한 작품과 소품, 웰컴 카드·리본·기프트가 모두 처음 상태로 돌아가요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="hotelier-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="hotelier-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 되돌리기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal title="꾸미던 객실을 그만둘까요?" icon="hotel" onClose={() => setExitConfirm(false)} className="confirm-card" testId="work-exit-confirm">
          <p className="modal-text">지금 나가면 꾸민 객실과 웰컴 카드가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 꾸미기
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
        jobId="hotelier"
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
          if (wid) void openBaker('free', wid, 'hotelier');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal jobLabel="구름 호텔" onClose={limitClose} onContinue={limitContinue} onCleanup={limitCleanup} />
      )}
    </div>
  );
}

function firstEmptySpot(placements: HotelierPlacement[]): HotelierSpotId {
  for (const s of HOTELIER_SPOTS) if (!placements.some((p) => p.spot === s.id)) return s.id;
  return HOTELIER_SPOTS[0].id;
}

/** v1.1 — 지워진 작품을 가리키는 진열을 치운 뒤 첫 빈 자리 (임시 저장본에서 복귀할 때) */
function hotelierSpotAfterPrune(placements: HotelierPlacement[], aliveWorkIds: Set<string>): HotelierSpotId {
  const cleaned = placements.filter((p) => p.kind !== 'work' || !p.workId || aliveWorkIds.has(p.workId));
  return firstEmptySpot(cleaned);
}
