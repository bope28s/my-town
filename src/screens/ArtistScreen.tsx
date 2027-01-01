import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeArtistDraft } from '../domain/activityDrafts';
import { Modal } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import type {
  ArtistClayPart,
  ArtistClayPartId,
  ArtistFrameId,
  ArtistGlazeId,
  ArtistGlazeStyleId,
  ArtistPaintTextureId,
  ArtistPigmentId,
  ArtistPotteryData,
  ArtistPotteryFormId,
  ArtistPotteryPatternId,
  ArtistSealId,
  ArtistStencil,
  ArtistStencilShapeId,
  ArtistWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  ARTIST_CLAY_PARTS,
  ARTIST_CLAYS,
  ARTIST_COLORS,
  ARTIST_FIRED,
  ARTIST_FRAMES,
  ARTIST_GLAZES,
  ARTIST_PIGMENTS,
  ARTIST_POTTERY_FORMS,
  ARTIST_POTTERY_PATTERNS,
  ARTIST_SEALS,
  ARTIST_STENCILS,
  ARTIST_TEXTURES,
  ARTIST_V2_LIMITS,
  CLAY_PART_BY_ID,
  FRAME_BY_ID,
  GLAZE_BY_ID,
  POTTERY_FORM_BY_ID,
  POTTERY_PATTERN_BY_ID,
  POTTERY_SHAPES,
  STENCIL_BY_ID,
  artistColorHex,
  artistSurpriseOf,
  completeArtistV2,
  emptyArtistPotteryData,
  evaluateArtistOrder,
  mixPigmentHex,
  nearestArtistColor,
  potteryFiredOf,
  potterySilhouetteOf,
  sanitizeArtistPayload,
  stencilColorId,
  suggestArtistTitle,
} from '../data/artist';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import {
  ARTIST_TAB_LABEL,
  artistNextBlockReason,
  artistTabsFor,
  orderChipText,
  visibleTab,
  type ArtistTab,
} from '../domain/v2';
import { artistCanvasSize, drawPottery, renderArtistV2Canvas } from '../render/artist';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 1 | 2 | 3;
type Track = 'paint' | 'pottery';
type ArtistHistorySnap = {
  stencils: ArtistStencil[];
  parts: ArtistClayPart[];
  pottery: ArtistPotteryData;
  pigA: ArtistPigmentId;
  pigB: ArtistPigmentId;
  mix: number;
  texture: ArtistPaintTextureId;
  armedPart: ArtistClayPartId | null;
  frame: ArtistFrameId;
  seal: ArtistSealId | null;
};

const ARTIST_SCENE_ASPECT = 1344 / 756;
const PAINT_CANVAS = artistCanvasSize('wide'); // 800 × 600
const POTTERY_CANVAS = 640;

function useCoverFrame(aspect: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const w = Math.max(r.width, r.height * aspect);
      const h = w / aspect;
      setSize((p) => (Math.abs(p.w - w) < 0.5 && Math.abs(p.h - h) < 0.5 ? p : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [aspect]);
  return { ref, size };
}

function ArtistScene({ children, className }: { children: ReactNode; className?: string }) {
  const { ref, size } = useCoverFrame(ARTIST_SCENE_ASPECT);
  return (
    <div className="artist-scene" ref={ref}>
      <div
        className={`artist-scene-frame ${className ?? ''}`}
        style={{ width: size.w || undefined, height: size.h || undefined, visibility: size.w ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

const DEFAULT_STENCIL_POS: Array<{ x: number; y: number }> = [
  { x: 0.31, y: 0.42 },
  { x: 0.68, y: 0.4 },
  { x: 0.5, y: 0.68 },
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

interface ArtistDraftData {
  [key: string]: unknown;
  step: Step;
  track: Track;
  stencils: ArtistStencil[];
  parts: ArtistClayPart[];
  selectedIdx: number;
  pigA: ArtistPigmentId;
  pigB: ArtistPigmentId;
  mix: number;
  texture: ArtistPaintTextureId;
  armedPart: ArtistClayPartId | null;
  frame: ArtistFrameId;
  seal: ArtistSealId | null;
  sealColor: string;
  pottery: ArtistPotteryData;
  kilnOpen: boolean;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

function makePottery(): ArtistPotteryData {
  return { ...emptyArtistPotteryData(), glazeStyle: 'solid', glaze2: 'sky', height: 0.65, belly: 0.5, rim: 0.5 };
}

export default function ArtistScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'artist') {
        return sanitizeArtistPayload(w.payload as unknown as ArtistWorkPayload);
      }
    }
    return null;
  }, [session, data]);
  const seedV2 = !!seedWork && seedWork.rev === 2;

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('artist', session);
  const [initialDraft] = useState<ArtistDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as ArtistDraftData | undefined) ?? null;
  });

  const seedPottery: ArtistPotteryData | null = seedV2 && seedWork?.medium === 'pottery' && seedWork.pottery ? seedWork.pottery : null;

  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedV2 ? 3 : 1));
  const [track, setTrack] = useState<Track>(
    initialDraft?.track ?? (seedV2 && seedWork?.medium === 'pottery' ? 'pottery' : 'paint'),
  );
  const [stencils, setStencils] = useState<ArtistStencil[]>(
    initialDraft?.stencils ??
      (seedV2 && seedWork?.medium !== 'pottery' && seedWork?.stencils
        ? seedWork.stencils.map((s) => ({ ...s, filled: true }))
        : []),
  );
  const [parts, setParts] = useState<ArtistClayPart[]>(
    initialDraft?.parts ?? (seedV2 && seedWork?.medium !== 'pottery' ? (seedWork?.parts ?? []).map((p) => ({ ...p })) : []),
  );
  const [selectedIdx, setSelectedIdx] = useState<number>(initialDraft?.selectedIdx ?? 0);
  const [pigA, setPigA] = useState<ArtistPigmentId>(initialDraft?.pigA ?? 'blue');
  const [pigB, setPigB] = useState<ArtistPigmentId>(initialDraft?.pigB ?? 'white');
  const [mix, setMix] = useState<number>(initialDraft?.mix ?? 50);
  const [texture, setTexture] = useState<ArtistPaintTextureId>(initialDraft?.texture ?? 'sponge');
  const [armedPart, setArmedPart] = useState<ArtistClayPartId | null>(initialDraft?.armedPart ?? null);
  const [frame, setFrame] = useState<ArtistFrameId>(initialDraft?.frame ?? seedWork?.frame ?? 'wood');
  const [seal, setSeal] = useState<ArtistSealId | null>(initialDraft?.seal ?? seedWork?.seal ?? null);
  const [sealColor] = useState<string>(initialDraft?.sealColor ?? seedWork?.sealColor ?? 'red');
  const [pottery, setPottery] = useState<ArtistPotteryData>(
    initialDraft?.pottery ?? (seedPottery ? { ...seedPottery } : makePottery()),
  );
  const [kilnOpen, setKilnOpen] = useState<boolean>(initialDraft?.kilnOpen ?? (seedV2 ? true : false));

  const [history, setHistory] = useState<ArtistHistorySnap[]>([]);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  // ── v2.0 작업대 정리: 한 번에 한 도구 그룹만 펼치고, 편집은 되돌리기로 되돌린다 ──
  const [tab, setTab] = useState<ArtistTab>('track');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);

  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const potteryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const kilnTimer = useRef<number | null>(null);
  const stateRef = useRef({ step, track, stencils, parts, selectedIdx, pigA, pigB, mix, texture, armedPart, frame, seal, sealColor, pottery, kilnOpen });
  stateRef.current = { step, track, stencils, parts, selectedIdx, pigA, pigB, mix, texture, armedPart, frame, seal, sealColor, pottery, kilnOpen };
  /** 화면에 처음 들어왔을 때의 초안 스냅샷 — 1단계에서도 바꿈이 있으면 이탈 확인을 띄운다 */
  const initialSnapRef = useRef<string | null>(null);

  const mixHex = mixPigmentHex(pigA, pigB, mix);
  const mixNear = nearestArtistColor(mixHex);
  const mixedStencilColor = stencilColorId({ a: pigA, b: pigB, mix });
  const mixColorName = ARTIST_COLORS.find((c) => c.id === mixedStencilColor)?.name ?? mixNear.name;

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('artist');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    return () => {
      if (kilnTimer.current) window.clearTimeout(kilnTimer.current);
    };
  }, []);

  if (!data || !session) return null;

  const snapNow = JSON.stringify({ track, stencils, parts, frame, seal, pottery });
  if (initialSnapRef.current === null) initialSnapRef.current = snapNow;
  const draftChanged = snapNow !== initialSnapRef.current;

  // ── 페이로드 ──
  const surprise = artistSurpriseOf(stencils, parts);
  const paintPayload: ArtistWorkPayload = sanitizeArtistPayload({
    kind: 'artist',
    medium: 'paint',
    rev: 2,
    topic: 'free',
    ratio: 'wide',
    marks: [],
    frame,
    seal,
    sealColor,
    stencils,
    parts,
    surpriseId: surprise.id,
    surpriseTitle: surprise.title,
    surpriseLine: surprise.line,
  });
  const fired = potteryFiredOf(pottery);
  const potteryPayload: ArtistWorkPayload = sanitizeArtistPayload({
    kind: 'artist',
    medium: 'pottery',
    rev: 2,
    topic: 'landscape',
    ratio: 'square',
    marks: [],
    frame,
    seal,
    sealColor,
    pottery,
  });
  const payload: ArtistWorkPayload = track === 'pottery' ? potteryPayload : paintPayload;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateArtistOrder(conditions, payload) : [];
  const suggested = suggestArtistTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'artist');
  const shopName = getShopName(building);

  const filledCount = stencils.filter((s) => s.filled).length;
  const unfilledCount = stencils.length - filledCount;
  const silhouette = potterySilhouetteOf(pottery);
  const silhouetteName = POTTERY_SHAPES.find((s) => s.id === silhouette)?.name ?? '기본 모양';

  useEffect(() => {
    (window as unknown as { __MT_ARTIST__?: unknown }).__MT_ARTIST__ = {
      getState: () => {
        const s = stateRef.current;
        const hex = mixPigmentHex(s.pigA, s.pigB, s.mix);
        const near = nearestArtistColor(hex);
        const sur = artistSurpriseOf(s.stencils, s.parts);
        const fd = potteryFiredOf(s.pottery);
        return {
          step: s.step,
          track: s.track,
          stencils: s.stencils.map((x) => ({ ...x, colorId: stencilColorId(x) })),
          parts: s.parts.map((p) => ({ ...p })),
          filledCount: s.stencils.filter((x) => x.filled).length,
          selectedIdx: s.selectedIdx,
          pigA: s.pigA,
          pigB: s.pigB,
          mix: s.mix,
          mixHex: hex,
          mixColorId: near.id,
          mixColorName: ARTIST_COLORS.find((c) => c.id === stencilColorId({ a: s.pigA, b: s.pigB, mix: s.mix }))?.name ?? near.name,
          texture: s.texture,
          armedPart: s.armedPart,
          frame: s.frame,
          seal: s.seal,
          surpriseTitle: sur.title,
          pottery: { ...s.pottery },
          silhouette: potterySilhouetteOf(s.pottery),
          firedId: fd.id,
          firedName: fd.name,
          kilnOpen: s.kilnOpen,
        };
      },
    };
  }, []);

  // 작업 초안 저장 — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: ArtistDraftData = serializeArtistDraft({ step, track, stencils, parts, selectedIdx, pigA, pigB, mix, texture, armedPart, frame, seal, sealColor, pottery, kilnOpen, workName });
    useGame.getState().setActivityDraft(draftKey, 'artist', d);
  }, [draftKey, saved, step, track, stencils, parts, selectedIdx, pigA, pigB, mix, texture, armedPart, frame, seal, sealColor, pottery, kilnOpen, workName]);

  // ── 캔버스 그리기 ──
  useEffect(() => {
    const cv = paintCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = PAINT_CANVAS.w;
    const H = PAINT_CANVAS.h;
    const revealed = step === 3;
    const shown = stencils.map((s) => ({ ...s, filled: revealed ? true : s.filled }));
    const art = renderArtistV2Canvas({ ...paintPayload, stencils: shown }, W, H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(art, 0, 0, cv.width, cv.height);
  }, [step, stencils, parts, frame, seal, sealColor, track, paintPayload]);

  useEffect(() => {
    const cv = potteryCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const S = cv.width;
    const revealed = step === 3 && kilnOpen;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    drawPottery(ctx, pottery, seal, sealColor, 0, 0, S, { bg: false, firedOn: revealed, wheel: step < 3 });
  }, [pottery, seal, sealColor, step, kilnOpen, track]);

  // ── 3단계 진입: 가마 문이 열리는 반전 ──
  const openKilnReveal = () => {
    if (kilnTimer.current) window.clearTimeout(kilnTimer.current);
    setKilnOpen(false);
    kilnTimer.current = window.setTimeout(() => {
      setKilnOpen(true);
      sound.play('fanfare');
      setTimeout(() => sound.play('sparkle'), 300);
    }, 720);
  };

  // ── 도우미 ──
  /** 되돌리기 스냅샷 — 스텐실·파츠와 물레 도자기 값을 함께 기억한다 */
  const pushHistory = () =>
    setHistory((h) => [
      ...h.slice(-19),
      {
        stencils: stencils.map((s) => ({ ...s })),
        parts: parts.map((p) => ({ ...p })),
        pottery: { ...pottery },
        pigA,
        pigB,
        mix,
        texture,
        armedPart,
        frame,
        seal,
      },
    ]);
  const undoLast = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(history.slice(0, -1));
    setStencils(last.stencils.map((s) => ({ ...s })));
    setParts(last.parts.map((p) => ({ ...p })));
    setPottery({ ...last.pottery });
    setPigA(last.pigA);
    setPigB(last.pigB);
    setMix(last.mix);
    setTexture(last.texture);
    setArmedPart(last.armedPart);
    setFrame(last.frame);
    setSeal(last.seal);
    setMissing(null);
    sound.play('remove');
  };

  const addStencil = (shape: ArtistStencilShapeId) => {
    if (stencils.length >= ARTIST_V2_LIMITS.stencils) {
      sound.play('softError');
      setToast('스텐실은 3개까지 놓을 수 있어요! 하나를 빼고 놓아 주세요.', 'info', 'soft');
      return;
    }
    pushHistory();
    const pos = DEFAULT_STENCIL_POS[stencils.length] ?? { x: 0.5, y: 0.5 };
    const next: ArtistStencil = {
      shape,
      x: pos.x,
      y: pos.y,
      size: 0.36,
      a: pigA,
      b: pigB,
      mix,
      texture,
      filled: false,
    };
    setStencils((prev) => [...prev, next]);
    setSelectedIdx(stencils.length);
    sound.play('place');
    setToast(`${STENCIL_BY_ID[shape]?.name ?? ''} 스텐실을 놓았어요. 캔버스를 눌러 자리를 옮겨요!`, 'palette', 'good');
  };

  const canvasNorm = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
    };
  };

  /** 캔버스 위 점이 스텐실 안에 있는지 (대략 타원 판정) */
  const stencilHit = (st: ArtistStencil, x: number, y: number): boolean => {
    const aspect = PAINT_CANVAS.w / PAINT_CANVAS.h;
    const halfW = (st.size * 0.62) / aspect;
    const halfH = st.size * 0.55;
    return Math.abs(x - st.x) <= halfW && Math.abs(y - st.y) <= halfH;
  };

  const onPaintCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const { x, y } = canvasNorm(e);
    const cur = stateRef.current;
    if (cur.track !== 'paint') return;
    if (cur.step === 1) {
      // 기존 스텐실을 누르면 선택, 빈 곳을 누르면 선택한 스텐실을 그 자리로 이동
      for (let i = cur.stencils.length - 1; i >= 0; i--) {
        if (stencilHit(cur.stencils[i], x, y)) {
          setSelectedIdx(i);
          sound.play('select');
          return;
        }
      }
      if (cur.stencils.length === 0) {
        setToast('먼저 아래에서 스텐실 모양 틀을 골라 놓아요!', 'palette', 'soft');
        sound.play('softError');
        return;
      }
      const idx = Math.min(cur.selectedIdx, cur.stencils.length - 1);
      pushHistory();
      setStencils((prev) => prev.map((s, i) => (i === idx ? { ...s, x: clamp(x, 0.12, 0.88), y: clamp(y, 0.14, 0.86) } : s)));
      sound.play('place');
      return;
    }
    if (cur.step === 2) {
      if (cur.armedPart) {
        if (cur.parts.length >= ARTIST_V2_LIMITS.parts) {
          sound.play('softError');
          setToast('입체 파츠는 6개까지 올릴 수 있어요!', 'info', 'soft');
          return;
        }
        pushHistory();
        setParts((prev) => [...prev, { id: cur.armedPart as ArtistClayPartId, x: clamp(x, 0.06, 0.94), y: clamp(y, 0.06, 0.94) }]);
        sound.play('stamp');
        setToast(`${CLAY_PART_BY_ID[cur.armedPart]?.name ?? '파츠'}를 캔버스에 콕 올렸어요!`, 'palette', 'good');
        return;
      }
      // 물감 채우기 모드 — 누른 스텐실에 지금 섞은 색·질감 채우기
      for (let i = cur.stencils.length - 1; i >= 0; i--) {
        if (stencilHit(cur.stencils[i], x, y)) {
          pushHistory();
          setStencils((prev) =>
            prev.map((s, k) => (k === i ? { ...s, a: cur.pigA, b: cur.pigB, mix: cur.mix, texture: cur.texture, filled: true } : s)),
          );
          setSelectedIdx(i);
          sound.play('water');
          setToast(`${STENCIL_BY_ID[cur.stencils[i].shape]?.name ?? ''} 스텐실을 ${mixColorName}빛으로 채웠어요!`, 'palette', 'good');
          return;
        }
      }
      sound.play('softError');
      setToast('스텐실 위를 누르면 지금 섞은 물감으로 채워져요!', 'palette', 'soft');
    }
  };

  const fillAllStencils = () => {
    const cur = stateRef.current;
    if (cur.stencils.length === 0) return;
    pushHistory();
    setStencils((prev) => prev.map((s) => ({ ...s, a: cur.pigA, b: cur.pigB, mix: cur.mix, texture: cur.texture, filled: true })));
    sound.play('water');
    setToast(`스텐실 ${cur.stencils.length}개를 ${mixColorName}빛으로 채웠어요!`, 'palette', 'good');
  };

  const resizeSelected = (delta: number) => {
    const cur = stateRef.current;
    if (cur.stencils.length === 0) return;
    const idx = clamp(cur.selectedIdx, 0, cur.stencils.length - 1);
    pushHistory();
    setStencils((prev) => prev.map((s, i) => (i === idx ? { ...s, size: clamp(Math.round((s.size + delta) * 100) / 100, 0.18, 0.66) } : s)));
    sound.play('tap');
  };

  const removeSelected = () => {
    const cur = stateRef.current;
    if (cur.stencils.length === 0) return;
    const idx = clamp(cur.selectedIdx, 0, cur.stencils.length - 1);
    pushHistory();
    setStencils((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((i) => Math.max(0, Math.min(i, cur.stencils.length - 2)));
    sound.play('remove');
  };

  const removePart = (idx: number) => {
    pushHistory();
    setParts((prev) => prev.filter((_, i) => i !== idx));
    sound.play('remove');
  };

  const setPotteryField = <K extends keyof ArtistPotteryData>(key: K, value: ArtistPotteryData[K]) => {
    pushHistory();
    setPottery((p) => ({ ...p, [key]: value }));
    sound.play('tap');
  };

  const patchPottery = (patch: Partial<ArtistPotteryData>, sfx: 'select' | 'snap' | 'stamp' | 'tap' = 'select') => {
    pushHistory();
    setPottery((p) => ({ ...p, ...patch }));
    sound.play(sfx);
  };

  const nudgePottery = (key: 'height' | 'belly' | 'rim', delta: number) => {
    pushHistory();
    setPottery((p) => {
      const lo = key === 'height' ? 0.5 : 0;
      const hi = 1;
      const v = Math.round(clamp(p[key] + delta, lo, hi) * 100) / 100;
      return { ...p, [key]: v };
    });
    sound.play('tap');
  };

  // ── 단계 이동 ──
  const goStep = (next: Step) => {
    const cur = stateRef.current;
    if (next === cur.step) return;
    if (next === 2) {
      if (cur.track === 'paint' && cur.stencils.length === 0) {
        sound.play('softError');
        setToast('먼저 스텐실 모양 틀을 캔버스에 놓아 주세요!', 'palette', 'soft');
        return;
      }
    }
    if (next === 3) {
      if (cur.track === 'paint' && cur.stencils.some((s) => !s.filled)) {
        sound.play('softError');
        setToast('아직 물감을 채우지 않은 스텐실이 있어요! 스텐실을 눌러 채워 주세요.', 'palette', 'soft');
        return;
      }
    }
    sound.play('page');
    setStep(next);
    if (next === 3 && cur.track === 'pottery' && !cur.kilnOpen) openKilnReveal();
  };

  const onBack = () => {
    const cur = stateRef.current;
    const hasWork = cur.track === 'paint' ? cur.stencils.length > 0 : cur.step > 1 || cur.pottery.form !== 'cup';
    if (!saved && (hasWork || draftChanged)) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const onComplete = () => {
    if (track === 'paint' && stencils.some((s) => !s.filled)) {
      sound.play('softError');
      setToast('모든 스텐실에 물감을 채워 주세요!', 'palette', 'soft');
      return;
    }
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    const cur = stateRef.current;
    if (isFree) {
      // 자유 창작 — 지금 트랙 그대로 완성
      if (cur.track === 'paint') {
        setStencils((prev) => (prev.length === 0 ? [{ shape: 'cloud', x: 0.4, y: 0.45, size: 0.36, a: cur.pigA, b: cur.pigB, mix: cur.mix, texture: cur.texture, filled: true }] : prev.map((s) => ({ ...s, filled: true }))));
      } else {
        setPottery((p) => ({ ...p }));
        setKilnOpen(true);
      }
      setStep(3);
      sound.play('page');
      return;
    }
    // 주문 조건 → 한 번에 완성
    const wantMedium = conditions.find((c) => c.key === 'medium')?.value;
    const nextTrack: Track = wantMedium === 'pottery' || conditions.some((c) => ['pottery_form', 'glaze', 'glaze2', 'glazeStyle', 'shape', 'fired', 'pottery_pattern', 'clay'].includes(c.key)) ? 'pottery' : 'paint';
    // 조건별로 만든 페이로드에서 상태를 그대로 가져온다
    const built = buildFromConditions(conditions);
    // 만든 결과를 다시 판정 — 현행 도구로 채울 수 없는 옛 주문이면 성공 문구를 내지 않고 부족한 조건만 알려 준다
    const builtChecks = evaluateArtistOrder(conditions, built);
    if (!allConditionsMet(builtChecks)) {
      sound.play('softError');
      setMissing(builtChecks.filter((c) => !c.met));
      return;
    }
    setMissing(null);
    setTrack(nextTrack);
    if (built.medium === 'pottery' && built.pottery) {
      setPottery({ ...built.pottery });
      setKilnOpen(true);
    } else {
      const st = (built.stencils ?? []).map((s) => ({ ...s, filled: true }));
      const pts = built.parts ?? [];
      setStencils(st);
      setParts(pts);
      if (st[0]) {
        setPigA(st[0].a);
        setPigB(st[0].b);
        setMix(st[0].mix);
        setTexture(st[0].texture);
      }
      setSelectedIdx(0);
    }
    setFrame(built.frame);
    setSeal(built.seal);
    setStep(3);
    sound.play('page');
    setToast('빠른 완성! 주문 조건을 한 번에 채웠어요.', 'sparkle', 'good');
  };

  const buildFromConditions = (conds: typeof conditions): ArtistWorkPayload => {
    // evaluateArtistOrder 와 같은 규칙으로 조건을 채운다 (completeArtistV2 재사용)
    return completeArtistConditions(conds);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = track === 'pottery' ? potteryPayload : paintPayload;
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 작품은 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 그림을 그려 봐요!', 'lock', 'soft');
      setCheckOpen(false);
    } else if (res.reason === 'conditions_not_met') {
      sound.play('softError');
      setCheckOpen(false);
      setMissing((res.checks ?? []).filter((c) => !c.met));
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
      const d: ArtistDraftData = serializeArtistDraft({ step, track, stencils, parts, selectedIdx, pigA, pigB, mix, texture, armedPart, frame, seal, sealColor, pottery, kilnOpen, workName });
      useGame.getState().setActivityDraft(draftKey, 'artist', d);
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

  const again = async () => {
    setCheckOpen(false);
    if (isFree) {
      useGame.getState().clearActivityDraft(draftKey);
      setStep(1);
      setStencils([]);
      setParts([]);
      setSelectedIdx(0);
      setFrame('wood');
      setSeal(null);
      setPottery(makePottery());
      setKilnOpen(false);
      setHistory([]);
      setMissing(null);
      setSaved(false);
      setReward(null);
      setWorkName('');
      setCheckOpen(false);
    } else {
      await openBaker('order', null, 'artist');
    }
  };

  const switchTrack = (t: Track) => {
    if (t === track) return;
    sound.play('page');
    setTrack(t);
    setHistory([]);
  };

  /** 더보기 — 지금 만든 것을 처음 상태로 비운다 */
  const clearWork = () => {
    setMoreOpen(false);
    pushHistory();
    setStencils([]);
    setParts([]);
    setSelectedIdx(0);
    setPottery(makePottery());
    setKilnOpen(false);
    setMissing(null);
    sound.play('remove');
  };

  // ── 표시 문구 (12~15자 안쪽의 짧은 안내) ──
  const speech =
    step === 1
      ? track === 'paint'
        ? stencils.length === 0
          ? '모양 틀을 골라 놓아요'
          : '눌러 옮기고 크기를 조절해요'
        : '물레 위에서 모양을 빚어요'
      : step === 2
        ? track === 'paint'
          ? '스텐실을 눌러 물감을 채워요'
          : '유약과 문양을 골라요'
        : track === 'paint'
          ? '액자와 사인을 골라요'
          : kilnOpen
            ? '가마 문이 활짝 열렸어요!'
            : '가마에 굽는 중…';

  const toolBadge =
    step === 1
      ? `${track === 'pottery' ? '도자기' : '회화'} · 1단계`
      : step === 2
        ? `${track === 'pottery' ? '도자기' : '회화'} · 2단계`
        : '3단계 전시';

  const summaryText =
    track === 'paint'
      ? step === 1
        ? `스텐실 ${stencils.length}/${ARTIST_V2_LIMITS.stencils}`
        : step === 2
          ? `${mixColorName} · ${filledCount}/${stencils.length}`
          : `${FRAME_BY_ID[frame]?.name ?? ''} · 파츠 ${parts.length}`
      : step === 1
        ? `${POTTERY_FORM_BY_ID[pottery.form]?.name ?? ''} · ${silhouetteName}`
        : step === 2
          ? `${GLAZE_BY_ID[pottery.glaze]?.name ?? ''} · ${POTTERY_PATTERN_BY_ID[pottery.pattern]?.name ?? ''}`
          : `${fired.name}`;

  const activeStencil = stencils[clamp(selectedIdx, 0, Math.max(0, stencils.length - 1))] ?? null;

  // ── v2.0: 상단 바·트레이에 필요한 값 ──────────────────────────────
  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(checks);
  const blockReason = artistNextBlockReason(track, step, { stencils: stencils.length, unfilled: unfilledCount, unmet: unmetCount });
  const tabsNow = artistTabsFor(track, step);
  const tabNow = visibleTab<ArtistTab>(tab, tabsNow);
  const hasWork =
    stencils.length > 0 ||
    parts.length > 0 ||
    pottery.form !== 'cup' ||
    pottery.glaze !== 'cream' ||
    pottery.pattern !== 'none' ||
    step > 1;
  const onBackClick = () => onBack();
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div
      className="screen baker-screen activity-screen artist-screen mg4-artist artist-v2"
      data-testid="artist-screen"
      data-step={step}
      data-track={track}
    >
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="artist-back-btn" onClick={onBackClick}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="만드는 순서">
            {(
              [
                { id: 1 as Step, label: track === 'paint' ? '도안' : '성형' },
                { id: 2 as Step, label: track === 'paint' ? '채우기' : '유약' },
                { id: 3 as Step, label: '전시' },
              ]
            ).map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`artist-step-tab-${s.id}`}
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
            data-testid="artist-undo-btn"
            disabled={history.length === 0}
            aria-label="되돌리기"
            title="되돌리기"
            onClick={undoLast}
          >
            <Icon name="undo" size={17} />
            <span className="hud-btn-label">되돌리기</span>
          </button>
          <button
            type="button"
            className="btn-hud-v13 v2-more-btn"
            data-testid="artist-more-btn"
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
          <div className="village-menu-panel v2-more-panel" data-testid="artist-more-panel" role="menu" aria-label="더보기">
            <button type="button" className="village-menu-item" data-testid="artist-quick-btn" role="menuitem" onClick={() => { setMoreOpen(false); quickComplete(); }}>
              <Icon name="sparkle" size={18} /> 빠르게 완성
            </button>
            <button type="button" className="village-menu-item" data-testid="artist-album-btn" role="menuitem" onClick={() => { setMoreOpen(false); openAlbum(); }}>
              <Icon name="book" size={18} /> 앨범
            </button>
            {hasWork && (
              <button type="button" className="village-menu-item" data-testid="artist-clear-btn" role="menuitem" onClick={clearWork}>
                <Icon name="undo" size={18} /> 작품 비우기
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
                data-testid="artist-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name={track === 'pottery' ? 'pot' : 'palette'} size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          <div
            className={`activity-stage artist-stage mg4-art-stage v2-stage track-${track} step-${step} ${step === 3 && track === 'pottery' && kilnOpen ? 'kiln-open' : ''}`}
            data-testid="artist-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-artist.jpg')})` }}
          >
            <div className="v2-stage-top">
              <span className="v2-stage-chip mg4-tool-badge" data-testid="artist-tool-badge">{toolBadge}</span>
              {step === 3 && blockReason ? (
                <span className="v2-block-pill" data-testid="artist-block-hint">{blockReason}</span>
              ) : (
                <span className="v2-speech" data-testid="artist-speech">{speech}</span>
              )}
              <span className="v2-stage-chip mg4-summary" data-testid="artist-summary">{summaryText}</span>
            </div>
            <ArtistScene>
              {track === 'paint' && (
                <div className={`mg4-easel-wrap ${step === 3 ? 'reveal' : ''}`}>
                  <span className="mg4-easel-leg left" aria-hidden="true" />
                  <span className="mg4-easel-leg right" aria-hidden="true" />
                  <div className="mg4-easel-canvas" data-testid="art-canvas-wrap">
                    <canvas
                      ref={paintCanvasRef}
                      width={PAINT_CANVAS.w}
                      height={PAINT_CANVAS.h}
                      className="mg4-art-canvas"
                      data-testid="artist-canvas"
                      onPointerDown={onPaintCanvasTap}
                    />
                    {/* 스텐실 선택 표시 & 파츠 빼기 오버레이 */}
                    {step < 3 &&
                      stencils.map((s, i) => (
                        <span
                          key={i}
                          className={`mg4-stencil-ring ${i === selectedIdx && step === 1 ? 'selected' : ''} ${s.filled ? 'filled' : ''}`}
                          data-testid={`art-stencil-ring-${i}`}
                          style={{
                            left: `${s.x * 100}%`,
                            top: `${s.y * 100}%`,
                            height: `${s.size * 100}%`,
                            aspectRatio: '1 / 0.9',
                          }}
                        />
                      ))}
                    {step === 2 &&
                      parts.map((p, i) => (
                        <button
                          key={`part-${i}`}
                          type="button"
                          className="mg4-part-remove"
                          data-testid={`art-part-remove-${i}`}
                          style={{
                            left: `${p.x * 100}%`,
                            top: `${p.y * 100}%`,
                          }}
                          aria-label={`${CLAY_PART_BY_ID[p.id]?.name ?? '파츠'} 빼기`}
                          onClick={(e) => {
                            e.stopPropagation();
                            removePart(i);
                          }}
                        >
                          <Icon name="close" size={10} strokeWidth={2.6} />
                        </button>
                      ))}
                  </div>
                  <span className="mg4-easel-ledge" aria-hidden="true" />
                  <span className="mg4-easel-shadow" aria-hidden="true" />
                </div>
              )}

              {track === 'pottery' && (
                <div className={`mg4-kiln-area ${step === 3 ? 'firing' : ''}`}>
                  <div className="mg4-kiln" data-testid="art-kiln">
                    <img
                      className="mg4-kiln-img"
                      src={assetUrl(step === 3 && kilnOpen ? 'artist2/kiln-open.png' : 'artist2/kiln-closed.png')}
                      alt="가마"
                      draggable={false}
                    />
                    <span className="mg4-kiln-shadow" aria-hidden="true" />
                  </div>
                  <div className={`mg4-pottery-spot ${step === 3 ? 'on-pedestal' : 'on-wheel'}`}>
                    {step === 3 ? (
                      <>
                        <span className="mg4-pedestal-shadow" aria-hidden="true" />
                        <img className="mg4-pedestal-img" src={assetUrl('artist2/pedestal.png')} alt="받침대" draggable={false} />
                        <span className="mg4-pedestal-contact" aria-hidden="true" />
                      </>
                    ) : (
                      <span className="mg4-wheel-contact" aria-hidden="true" />
                    )}
                    <div className={`mg4-pottery-canvas-wrap ${step < 3 ? 'spinning' : ''} ${step === 3 && kilnOpen ? 'revealed' : ''}`}>
                      <canvas
                        ref={potteryCanvasRef}
                        width={POTTERY_CANVAS}
                        height={POTTERY_CANVAS}
                        className="mg4-pottery-canvas"
                        data-testid="artist-pottery-canvas"
                      />
                    </div>
                  </div>
                  {step === 3 && kilnOpen && (
                    <div className="flo-sparkles mg4-kiln-sparkles" aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                        <span key={i} className={`flo-spark s${i}`} style={{ animationDelay: `${0.15 + i * 0.09}s` }}>
                          <Icon name="sparkle" size={i % 2 ? 16 : 24} />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </ArtistScene>
          </div>

          {/* 3단계 — 서프라이즈는 무대 밖 한 줄 띠로 */}
          {step === 3 && track === 'pottery' && kilnOpen && (
            <div className="v2-surprise-bar" data-testid="art-fired-card">
              <b data-testid="art-fired-name">
                <Icon name="sparkle" size={14} /> 가마 반전! {fired.name}
              </b>
              <span data-testid="art-fired-line">{fired.line}</span>
            </div>
          )}
          {step === 3 && track === 'paint' && (
            <div className="v2-surprise-bar" data-testid="art-surprise-card">
              <b data-testid="art-surprise-title">
                <Icon name="sparkle" size={14} /> {surprise.title}
              </b>
              <span data-testid="art-surprise-line">{surprise.line}</span>
            </div>
          )}

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray artist-tray" data-testid="artist-tools" data-step={step} data-track={track}>
            <div className="v2-tray-head">
              <div className="v2-tray-tabs" role="tablist" aria-label="화실 도구">
                {tabsNow.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tabNow === t}
                    className={`v2-tray-tab ${tabNow === t ? 'on' : ''}`}
                    data-testid={`artist-tab-${t}`}
                    onClick={() => {
                      sound.play('tap');
                      setTab(t);
                    }}
                  >
                    {ARTIST_TAB_LABEL[t]}
                  </button>
                ))}
              </div>
              <div className="v2-tray-action">
                {(step === 2 || step === 3) && (
                  <button type="button" className="v2-ghost-btn" data-testid="artist-prev-btn" onClick={() => goStep((step - 1) as Step)}>
                    <Icon name="arrowLeft" size={14} /> 이전
                  </button>
                )}
                {step < 3 && blockReason && (
                  <span className="v2-block-hint" data-testid="artist-block-hint">{blockReason}</span>
                )}
                {step === 1 && (
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="artist-step-next"
                    onClick={() => goStep(2)}
                  >
                    다음: {track === 'paint' ? '색 섞기' : '유약·문양'} <Icon name="arrowRight" size={16} />
                  </button>
                )}
                {step === 2 && (
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="artist-step-next-2"
                    onClick={() => goStep(3)}
                  >
                    다음: {track === 'paint' ? '액자·전시' : '가마·전시'} <Icon name="arrowRight" size={16} />
                  </button>
                )}
                {step === 3 && (
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="artist-complete-btn"
                    onClick={onComplete}
                  >
                    {isFree ? '작품 완성!' : allConditionsMet(checks) ? '작품 완성!' : '한 번 더 확인'} <Icon name="sparkle" size={16} />
                  </button>
                )}
              </div>
            </div>

            <div className="v2-tray-row" role="tabpanel" data-tab={tabNow}>
              {/* 1단계 · 만들기 종류 */}
              {tabNow === 'track' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">만들기</span>
                  <button
                    type="button"
                    className={`v2-pick ${track === 'paint' ? 'on' : ''}`}
                    data-testid="artist-track-paint"
                    aria-pressed={track === 'paint'}
                    onClick={() => switchTrack('paint')}
                  >
                    <Icon name="palette" size={15} /> 회화 · 스텐실 아트
                  </button>
                  <button
                    type="button"
                    className={`v2-pick ${track === 'pottery' ? 'on' : ''}`}
                    data-testid="artist-track-pottery"
                    aria-pressed={track === 'pottery'}
                    onClick={() => switchTrack('pottery')}
                  >
                    <Icon name="pot" size={15} /> 도자기 · 물레·가마
                  </button>
                </div>
              )}

              {/* 1단계 · 회화: 스텐실 모양 틀 */}
              {step === 1 && track === 'paint' && tabNow === 'shape' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">모양 틀 {stencils.length}/3</span>
                  {ARTIST_STENCILS.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      className="v2-pick v2-thumb-pick"
                      data-testid={`art-shape-${sh.id}`}
                      title={sh.hint}
                      onClick={() => addStencil(sh.id)}
                    >
                      <img src={assetUrl(sh.asset)} alt="" draggable={false} />
                      <span className="v2-pick-name">{sh.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 1단계 · 회화: 선택한 스텐실 크기 */}
              {step === 1 && track === 'paint' && tabNow === 'size' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">
                    {activeStencil ? `${STENCIL_BY_ID[activeStencil.shape]?.name ?? ''} ${Math.round(activeStencil.size * 100)}%` : '스텐실을 골라요'}
                  </span>
                  <button type="button" className="v2-pick" data-testid="art-size-minus" onClick={() => resizeSelected(-0.04)}>
                    <Icon name="minus" size={14} /> 작게
                  </button>
                  <button type="button" className="v2-pick" data-testid="art-size-plus" onClick={() => resizeSelected(0.04)}>
                    <Icon name="plus" size={14} /> 크게
                  </button>
                  <button type="button" className="v2-pick" data-testid="art-stencil-remove" onClick={removeSelected}>
                    <Icon name="trash" size={14} /> 빼기
                  </button>
                </div>
              )}

              {/* 1단계 · 도자기: 모양·흙 */}
              {step === 1 && track === 'pottery' && tabNow === 'form' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">모양</span>
                  {ARTIST_POTTERY_FORMS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`v2-pick ${pottery.form === f.id ? 'on' : ''}`}
                      data-testid={`art-form-${f.id}`}
                      aria-pressed={pottery.form === f.id}
                      title={f.hint}
                      onClick={() => setPotteryField('form', f.id as ArtistPotteryFormId)}
                    >
                      <span className="v2-pick-name">{f.name}</span>
                    </button>
                  ))}
                  <span className="v2-tray-sep" aria-hidden="true" />
                  <span className="v2-tray-label">흙</span>
                  {ARTIST_CLAYS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${pottery.clay === c.id ? 'on' : ''}`}
                      data-testid={`art-clay-${c.id}`}
                      aria-pressed={pottery.clay === c.id}
                      title={`${c.name} 흙`}
                      onClick={() => setPotteryField('clay', c.id)}
                    >
                      <i className="v2-swatch" style={{ background: c.mid }} aria-hidden="true" />
                      <span className="v2-pick-name">{c.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 1단계 · 도자기: 정밀 성형 */}
              {step === 1 && track === 'pottery' && tabNow === 'shape' && (
                <div className="v2-tray-options">
                  {(
                    [
                      { key: 'height' as const, label: '높이', step: 0.05 },
                      { key: 'belly' as const, label: '배', step: 0.1 },
                      { key: 'rim' as const, label: '입', step: 0.1 },
                    ]
                  ).map((sl) => (
                    <span key={sl.key} className="v2-stepper">
                      <span className="v2-tray-label">{sl.label}</span>
                      <button
                        type="button"
                        className="v2-round-btn"
                        data-testid={`art-${sl.key}-minus`}
                        aria-label={`${sl.label} 줄이기`}
                        onClick={() => nudgePottery(sl.key, -sl.step)}
                      >
                        <Icon name="minus" size={15} />
                      </button>
                      <span className="v2-stepper-val" data-testid={`art-${sl.key}-value`}>
                        {Math.round((pottery[sl.key] as number) * 100)}
                      </span>
                      <button
                        type="button"
                        className="v2-round-btn"
                        data-testid={`art-${sl.key}-plus`}
                        aria-label={`${sl.label} 늘리기`}
                        onClick={() => nudgePottery(sl.key, sl.step)}
                      >
                        <Icon name="plus" size={15} />
                      </button>
                    </span>
                  ))}
                  <span className="v2-tray-note" data-testid="art-silhouette">
                    <Icon name="pot" size={13} /> {silhouetteName}
                  </span>
                </div>
              )}

              {/* 2단계 · 회화: 물감 A */}
              {step === 2 && track === 'paint' && tabNow === 'pigA' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">물감 A</span>
                  {ARTIST_PIGMENTS.map((p) => (
                    <button
                      key={`pa-${p.id}`}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${pigA === p.id ? 'on' : ''}`}
                      data-testid={`art-pig-a-${p.id}`}
                      aria-pressed={pigA === p.id}
                      onClick={() => {
                        pushHistory();
                        setPigA(p.id);
                        sound.play('select');
                      }}
                    >
                      <i className="v2-swatch" style={{ background: p.hex }} aria-hidden="true" />
                      <span className="v2-pick-name">{p.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 2단계 · 회화: 물감 B & 섞기 비율 */}
              {step === 2 && track === 'paint' && tabNow === 'pigB' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">물감 B</span>
                  {ARTIST_PIGMENTS.map((p) => (
                    <button
                      key={`pb-${p.id}`}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${pigB === p.id ? 'on' : ''}`}
                      data-testid={`art-pig-b-${p.id}`}
                      aria-pressed={pigB === p.id}
                      onClick={() => {
                        pushHistory();
                        setPigB(p.id);
                        sound.play('select');
                      }}
                    >
                      <i className="v2-swatch" style={{ background: p.hex }} aria-hidden="true" />
                      <span className="v2-pick-name">{p.name}</span>
                    </button>
                  ))}
                  <span className="v2-tray-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className="v2-round-btn"
                    data-testid="art-mix-minus"
                    aria-label="물감 B 조금 줄이기"
                    onClick={() => {
                      pushHistory();
                      setMix((m) => clamp(m - 10, 0, 100));
                      sound.play('tap');
                    }}
                  >
                    <Icon name="minus" size={15} />
                  </button>
                  <span className="v2-tray-readout" data-testid="art-mix-name">
                    <i className="v2-swatch" style={{ background: mixHex }} aria-hidden="true" /> {mixColorName} · B {mix}%
                  </span>
                  <button
                    type="button"
                    className="v2-round-btn"
                    data-testid="art-mix-plus"
                    aria-label="물감 B 조금 더 넣기"
                    onClick={() => {
                      pushHistory();
                      setMix((m) => clamp(m + 10, 0, 100));
                      sound.play('tap');
                    }}
                  >
                    <Icon name="plus" size={15} />
                  </button>
                </div>
              )}

              {/* 2단계 · 회화: 질감 & 입체 파츠 */}
              {step === 2 && track === 'paint' && tabNow === 'texture' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">질감</span>
                  {ARTIST_TEXTURES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`v2-pick ${texture === t.id ? 'on' : ''}`}
                      data-testid={`art-texture-${t.id}`}
                      aria-pressed={texture === t.id}
                      title={t.hint}
                      onClick={() => {
                        pushHistory();
                        setTexture(t.id);
                        sound.play('select');
                      }}
                    >
                      <span className="v2-pick-name">{t.name}</span>
                    </button>
                  ))}
                  <span className="v2-tray-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className={`v2-pick ${armedPart === null ? 'on' : ''}`}
                    data-testid="art-mode-fill"
                    aria-pressed={armedPart === null}
                    onClick={() => {
                      if (armedPart !== null) pushHistory();
                      setArmedPart(null);
                      sound.play('select');
                    }}
                  >
                    <Icon name="brush" size={14} /> <span className="v2-pick-name">물감 채우기</span>
                  </button>
                  {ARTIST_CLAY_PARTS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`v2-pick v2-thumb-pick ${armedPart === p.id ? 'on' : ''}`}
                      data-testid={`art-part-${p.id}`}
                      aria-pressed={armedPart === p.id}
                      title={p.hint}
                      onClick={() => {
                        pushHistory();
                        setArmedPart(armedPart === p.id ? null : p.id);
                        sound.play('select');
                      }}
                    >
                      <img src={assetUrl(p.asset)} alt="" draggable={false} />
                      <span className="v2-pick-name">{p.name}</span>
                    </button>
                  ))}
                  <button type="button" className="v2-ghost-btn" data-testid="art-fill-all-btn" onClick={fillAllStencils}>
                    <Icon name="palette" size={14} /> 모두 채우기
                  </button>
                </div>
              )}

              {/* 2단계 · 도자기: 유약 1 */}
              {step === 2 && track === 'pottery' && tabNow === 'glazeA' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">유약 1</span>
                  {ARTIST_GLAZES.map((g) => (
                    <button
                      key={`g1-${g.id}`}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${pottery.glaze === g.id ? 'on' : ''}`}
                      data-testid={`art-glaze-${g.id}`}
                      aria-pressed={pottery.glaze === g.id}
                      onClick={() => patchPottery({ glaze: g.id as ArtistGlazeId })}
                    >
                      <i className="v2-swatch" style={{ background: g.mid }} aria-hidden="true" />
                      <span className="v2-pick-name">{g.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 2단계 · 도자기: 유약 2 & 바르기 스타일 */}
              {step === 2 && track === 'pottery' && tabNow === 'glazeB' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">유약 2</span>
                  {ARTIST_GLAZES.map((g) => (
                    <button
                      key={`g2-${g.id}`}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${(pottery.glaze2 ?? pottery.glaze) === g.id ? 'on' : ''}`}
                      data-testid={`art-glaze2-${g.id}`}
                      aria-pressed={(pottery.glaze2 ?? pottery.glaze) === g.id}
                      onClick={() => patchPottery({ glaze2: g.id as ArtistGlazeId })}
                    >
                      <i className="v2-swatch" style={{ background: g.mid }} aria-hidden="true" />
                      <span className="v2-pick-name">{g.name}</span>
                    </button>
                  ))}
                  <span className="v2-tray-sep" aria-hidden="true" />
                  {(
                    [
                      { id: 'solid' as ArtistGlazeStyleId, name: '한 가지 색' },
                      { id: 'twotone' as ArtistGlazeStyleId, name: '투톤' },
                      { id: 'gradient' as ArtistGlazeStyleId, name: '물들임' },
                    ]
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={`v2-pick ${(pottery.glazeStyle ?? 'solid') === st.id ? 'on' : ''}`}
                      data-testid={`art-glazestyle-${st.id}`}
                      aria-pressed={(pottery.glazeStyle ?? 'solid') === st.id}
                      onClick={() => patchPottery({ glazeStyle: st.id }, 'snap')}
                    >
                      <span className="v2-pick-name">{st.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 2단계 · 도자기: 문양 스탬프 */}
              {step === 2 && track === 'pottery' && tabNow === 'pattern' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">문양</span>
                  {ARTIST_POTTERY_PATTERNS.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      className={`v2-pick ${pottery.pattern === pt.id ? 'on' : ''}`}
                      data-testid={`art-pattern-${pt.id}`}
                      aria-pressed={pottery.pattern === pt.id}
                      onClick={() => patchPottery({ pattern: pt.id as ArtistPotteryPatternId }, 'stamp')}
                    >
                      <span className="v2-pick-name">{pt.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 3단계 · 회화: 액자 */}
              {step === 3 && track === 'paint' && tabNow === 'frame' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">액자</span>
                  {ARTIST_FRAMES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`v2-pick ${frame === f.id ? 'on' : ''}`}
                      data-testid={`art-frame-${f.id}`}
                      aria-pressed={frame === f.id}
                      title={f.hint}
                      onClick={() => {
                        if (frame !== f.id) pushHistory();
                        setFrame(f.id);
                        sound.play('select');
                      }}
                    >
                      <span className="v2-pick-name">{f.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 3단계 · 도자기: 가마 결과 */}
              {step === 3 && track === 'pottery' && tabNow === 'fired' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">가마 결과</span>
                  {ARTIST_FIRED.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${fired.id === f.id ? 'on' : ''}`}
                      data-testid={`art-fired-${f.id}`}
                      disabled={fired.id !== f.id}
                      title={f.name}
                    >
                      <i className="v2-swatch" style={{ background: f.mid }} aria-hidden="true" />
                      <span className="v2-pick-name">{f.name.replace(' 유약', '')}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 3단계 · 사인 도장 */}
              {step === 3 && tabNow === 'seal' && (
                <div className="v2-tray-options">
                  <span className="v2-tray-label">사인</span>
                  {ARTIST_SEALS.map((sl) => (
                    <button
                      key={sl.id}
                      type="button"
                      className={`v2-pick v2-swatch-pick ${seal === sl.id ? 'on' : ''}`}
                      data-testid={`art-seal-${sl.id}`}
                      aria-pressed={seal === sl.id}
                      title={sl.hint}
                      onClick={() => {
                        pushHistory();
                        setSeal(seal === sl.id ? null : sl.id);
                        sound.play('stamp');
                      }}
                    >
                      <i className="v2-swatch" style={{ background: artistColorHex(sealColor) }} aria-hidden="true" />
                      <span className="v2-pick-name">{sl.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="palette" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="artist-order-modal">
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
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="artist-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="palette" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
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

      {exitConfirm && (
        <Modal
          title="만들던 작품을 그만둘까요?"
          icon="palette"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 스텐실과 빚은 도자기가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 만들기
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
        jobId="artist"
        isFree={!!isFree}
        mission={mission}
        checks={checks}
        payload={track === 'pottery' ? potteryPayload : paintPayload}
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
          if (wid) void openBaker('free', wid, 'artist');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel={shopName}
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}

/** 주문 조건을 한 번에 채운 v2 작품 페이로드 (빠른 완성·테스트 공용) */
function completeArtistConditions(conditions: Parameters<typeof evaluateArtistOrder>[0]): ArtistWorkPayload {
  return completeArtistV2(conditions);
}
