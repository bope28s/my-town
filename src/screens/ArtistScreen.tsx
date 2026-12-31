import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeArtistDraft } from '../domain/activityDrafts';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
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
import { josa } from '../domain/josa';
import { artistCanvasSize, drawPottery, renderArtistV2Canvas } from '../render/artist';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 1 | 2 | 3;
type Track = 'paint' | 'pottery';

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
  const openModal = useGame((s) => s.openModal);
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

  const [history, setHistory] = useState<Array<{ stencils: ArtistStencil[]; parts: ArtistClayPart[] }>>([]);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [condOpen, setCondOpen] = useState(false);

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
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'artist');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;

  const filledCount = stencils.filter((s) => s.filled).length;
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
  const pushHistory = () => setHistory((h) => [...h.slice(-19), { stencils: stencils.map((s) => ({ ...s })), parts: parts.map((p) => ({ ...p })) }]);
  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setStencils(last.stencils);
    setParts(last.parts);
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
    setPottery((p) => ({ ...p, [key]: value }));
    sound.play('tap');
  };

  const nudgePottery = (key: 'height' | 'belly' | 'rim', delta: number) => {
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

  // ── 표시 문구 ──
  const speech =
    step === 1
      ? track === 'paint'
        ? stencils.length === 0
          ? '빈 캔버스에 바로 그리지 않아요! 스텐실 모양 틀을 골라 캔버스에 놓아요.'
          : '캔버스를 눌러 스텐실 자리를 옮기고, 크기를 조절해 겹쳐 놓아요!'
        : '물레 위에서 높이·배·입을 조절해 원하는 모양을 빚어요!'
      : step === 2
        ? track === 'paint'
          ? '팔레트에서 두 원색을 섞어 새 색을 만들고, 스텐실을 눌러 채워요!'
          : '유약 두 가지를 고르고 문양을 찍어요. 가마에 넣으면 어떤 색이 될까요?'
        : track === 'paint'
          ? '스텐실 틀을 떼어 내자 그림이 짠! 액자와 사인을 골라 완성해요!'
          : kilnOpen
            ? '가마 문이 활짝 열렸어요! 예상 밖의 유약 색이 반짝반짝!'
            : '가마에 불을 지피는 중… 두근두근!';

  const toolBadge =
    step === 1
      ? track === 'paint'
        ? '1단계 · 도안 & 스텐실 배치 — 모양 틀을 고르고 눌러서 옮겨요'
        : '1단계 · 물레 성형 — 높이·배·입을 조절해 빚어요'
      : step === 2
        ? track === 'paint'
          ? '2단계 · 색 섞기 & 입체 질감 — 스텐실을 눌러 채우고 파츠를 올려요'
          : '2단계 · 유약 배합 & 문양 — 두 유약과 문양을 골라요'
        : track === 'paint'
          ? '3단계 · 액자 마감 & 서프라이즈 전시'
          : '3단계 · 가마 굽기 반전 & 받침대 전시';

  const summaryText =
    track === 'paint'
      ? step === 1
        ? `스텐실 ${stencils.length}/${ARTIST_V2_LIMITS.stencils}개 · ${stencils[selectedIdx] ? `${STENCIL_BY_ID[stencils[selectedIdx].shape]?.name} 크기 ${Math.round(stencils[selectedIdx].size * 100)}%` : '캔버스가 비어 있어요'}`
        : step === 2
          ? `채운 스텐실 ${filledCount}/${stencils.length} · 파츠 ${parts.length}개 · 섞은 색 ${mixColorName}`
          : `스텐실 ${stencils.length}개 · 파츠 ${parts.length}개 · ${FRAME_BY_ID[frame]?.name ?? ''}`
      : step === 1
        ? `${POTTERY_FORM_BY_ID[pottery.form]?.name ?? ''} · 높이 ${Math.round(pottery.height * 100)} · 배 ${Math.round(pottery.belly * 100)} · 입 ${Math.round(pottery.rim * 100)} · ${silhouetteName}`
        : step === 2
          ? `${GLAZE_BY_ID[pottery.glaze]?.name ?? ''} + ${GLAZE_BY_ID[pottery.glaze2 ?? pottery.glaze]?.name ?? ''} · ${pottery.glazeStyle === 'twotone' ? '투톤' : pottery.glazeStyle === 'gradient' ? '물들임' : '한 가지 색'} · ${POTTERY_PATTERN_BY_ID[pottery.pattern]?.name ?? ''}`
          : `${fired.name} · ${POTTERY_FORM_BY_ID[pottery.form]?.name ?? ''}`;

  const activeStencil = stencils[clamp(selectedIdx, 0, Math.max(0, stencils.length - 1))] ?? null;

  return (
    <div
      className="screen baker-screen activity-screen artist-screen mg4-artist"
      data-testid="artist-screen"
      data-step={step}
      data-track={track}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="artist-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={track === 'pottery' ? 'pot' : 'palette'} size={16} /> {isFree ? '자유 창작' : track === 'pottery' ? '도자기 주문' : '회화 주문'}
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
            <button className="btn btn-hud btn-sage" data-testid="artist-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel artist-order" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name="palette" size={26} strokeWidth={1.4} />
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
              <OrderCondCompact checks={checks} open={condOpen} onOpen={() => setCondOpen(true)} onClose={() => setCondOpen(false)} testIdPrefix="artist-cond" />
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>스텐실 모양·색·질감·파츠·액자 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>스텐실에 색을 섞어 채우거나 물레로 도자기를 빚어요.</small>
              </span>
            </div>
          )}
          <div className="flo-memo-card mg4-art-memo" data-testid="artist-memo-card">
            {track === 'paint' ? (
              <>
                <b>{mixColorName}빛 물감</b>
                <div className="mg4-mix-preview">
                  <span className="mg4-pig-chip" style={{ background: ARTIST_PIGMENTS.find((p) => p.id === pigA)?.hex }} title="물감 A" />
                  <span className="mg4-mix-plus">+</span>
                  <span className="mg4-pig-chip" style={{ background: ARTIST_PIGMENTS.find((p) => p.id === pigB)?.hex }} title="물감 B" />
                  <Icon name="arrowRight" size={13} />
                  <span className="mg4-mix-swatch" data-testid="art-mix-swatch" style={{ background: mixHex }} />
                  <small>{mix}%</small>
                </div>
                <small>
                  스텐실 {stencils.length}개 · 파츠 {parts.length}개
                </small>
              </>
            ) : (
              <>
                <b>
                  {silhouetteName} · {POTTERY_FORM_BY_ID[pottery.form]?.name ?? '도자기'}
                </b>
                <div className="mg4-mix-preview">
                  <span className="mg4-pig-chip" style={{ background: GLAZE_BY_ID[pottery.glaze]?.mid }} title="유약 1" />
                  <span className="mg4-mix-plus">+</span>
                  <span className="mg4-pig-chip" style={{ background: GLAZE_BY_ID[pottery.glaze2 ?? pottery.glaze]?.mid }} title="유약 2" />
                  <Icon name="arrowRight" size={13} />
                  <span className="mg4-mix-swatch" style={{ background: step === 3 && kilnOpen ? fired.mid : GLAZE_BY_ID[pottery.glaze]?.mid }} />
                  <small>{step === 3 && kilnOpen ? fired.name : '굽기 전'}</small>
                </div>
                <small>
                  높이 {Math.round(pottery.height * 100)} · 배 {Math.round(pottery.belly * 100)} · 입 {Math.round(pottery.rim * 100)}
                </small>
              </>
            )}
          </div>
          <div className="order-panel-foot">
            <div className="baker-steps step-tabs" role="tablist" aria-label="화실 작업 순서 — 단계를 눌러 언제든 돌아가요">
              {(
                [
                  { id: 1 as Step, label: track === 'paint' ? '도안' : '성형' },
                  { id: 2 as Step, label: track === 'paint' ? '채우기' : '유약·문양' },
                  { id: 3 as Step, label: '전시' },
                ]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={step === s.id}
                  className={`bstep step-tab ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                  data-testid={`artist-step-tab-${s.id}`}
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
          </div>
        </aside>

        <div className="baker-stage-wrap">
          <div
            className={`activity-stage artist-stage mg4-art-stage track-${track} step-${step} ${step === 3 && track === 'pottery' && kilnOpen ? 'kiln-open' : ''}`}
            data-testid="artist-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-artist.jpg')})` }}
          >
            <div className="vet-speech" data-testid="artist-speech">
              {speech}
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

            {step === 3 && track === 'pottery' && kilnOpen && (
              <div className="flo-surprise mg4-surprise" data-testid="art-fired-card">
                <b data-testid="art-fired-name">
                  <Icon name="sparkle" size={14} /> 가마 반전! {fired.name}
                </b>
                <span data-testid="art-fired-line">{fired.line}</span>
              </div>
            )}
            {step === 3 && track === 'paint' && (
              <div className="flo-surprise mg4-surprise" data-testid="art-surprise-card">
                <b data-testid="art-surprise-title">
                  <Icon name="sparkle" size={14} /> {surprise.title}
                </b>
                <span data-testid="art-surprise-line">{surprise.line}</span>
              </div>
            )}
            <span className="fashion-tool-badge farmer-tool-badge mg4-tool-badge" data-testid="artist-tool-badge">
              {toolBadge}
            </span>
            <div className="fashion-summary farmer-summary mg4-summary" data-testid="artist-summary">
              {summaryText}
            </div>
          </div>

          {/* ── 1단계 도구판 ── */}
          {step === 1 && (
            <div className="baker-tools activity-tools artist-tools mg4-tools" data-testid="artist-tools">
              <div className="activity-tool-scroll">
                <div className="tool-group scroll-x mg4-track-group">
                  <span className="tool-label">
                    만들기 트랙 <small>회화(스텐실 아트)와 도자기(물레·가마) 중 골라요</small>
                  </span>
                  <div className="chip-row">
                    <button
                      type="button"
                      className={`tool-chip mg4-track-chip ${track === 'paint' ? 'on' : ''}`}
                      data-testid="artist-track-paint"
                      aria-pressed={track === 'paint'}
                      onClick={() => switchTrack('paint')}
                    >
                      {track === 'paint' && <Icon name="check" size={13} strokeWidth={2.4} />}
                      <Icon name="palette" size={14} /> 회화 · 스텐실 아트
                    </button>
                    <button
                      type="button"
                      className={`tool-chip mg4-track-chip ${track === 'pottery' ? 'on' : ''}`}
                      data-testid="artist-track-pottery"
                      aria-pressed={track === 'pottery'}
                      onClick={() => switchTrack('pottery')}
                    >
                      {track === 'pottery' && <Icon name="check" size={13} strokeWidth={2.4} />}
                      <Icon name="pot" size={14} /> 도자기 · 물레·가마
                    </button>
                  </div>
                </div>
                {track === 'paint' ? (
                  <>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        스텐실 모양 틀 <small>고르면 캔버스에 놓여요 (최대 3개)</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_STENCILS.map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            className="shape-card pick-card mg4-stencil-card"
                            data-testid={`art-shape-${sh.id}`}
                            title={sh.hint}
                            onClick={() => addStencil(sh.id)}
                          >
                            <span className="pick-thumb">
                              <img src={assetUrl(sh.asset)} alt="" draggable={false} />
                            </span>
                            <span className="shape-name">{sh.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        선택한 스텐실 <small>{activeStencil ? `${STENCIL_BY_ID[activeStencil.shape]?.name} · 크기 ${Math.round(activeStencil.size * 100)}%` : '캔버스 위 스텐실을 누르면 선택돼요'}</small>
                      </span>
                      <div className="chip-row">
                        <button type="button" className="tool-chip mg4-round-chip" data-testid="art-size-minus" onClick={() => resizeSelected(-0.04)}>
                          <Icon name="minus" size={13} /> 작게
                        </button>
                        <button type="button" className="tool-chip mg4-round-chip" data-testid="art-size-plus" onClick={() => resizeSelected(0.04)}>
                          <Icon name="plus" size={13} /> 크게
                        </button>
                        <button type="button" className="tool-chip mg4-round-chip" data-testid="art-stencil-remove" onClick={removeSelected}>
                          <Icon name="trash" size={13} /> 스텐실 빼기
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        모양 <small>물레 위에서 빚을 그릇을 골라요</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_POTTERY_FORMS.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className={`tool-chip mg4-form-chip ${pottery.form === f.id ? 'on' : ''}`}
                            data-testid={`art-form-${f.id}`}
                            aria-pressed={pottery.form === f.id}
                            title={f.hint}
                            onClick={() => setPotteryField('form', f.id as ArtistPotteryFormId)}
                          >
                            {pottery.form === f.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {f.name}
                          </button>
                        ))}
                        <span className="flo-chip-sep" aria-hidden="true" />
                        {ARTIST_CLAYS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`tool-chip mg4-clay-chip ${pottery.clay === c.id ? 'on' : ''}`}
                            data-testid={`art-clay-${c.id}`}
                            aria-pressed={pottery.clay === c.id}
                            title={`${c.name} 흙`}
                            onClick={() => setPotteryField('clay', c.id)}
                          >
                            {pottery.clay === c.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="mg4-pig-chip" style={{ background: c.mid }} /> {c.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        정밀 성형 <small>높이 · 배 불룩함 · 입 벌림을 조절해 빚어요</small>
                      </span>
                      <div className="chip-row mg4-slider-row">
                        {(
                          [
                            { key: 'height' as const, label: '높이', step: 0.05, min: 0.5, max: 1 },
                            { key: 'belly' as const, label: '배', step: 0.1, min: 0, max: 1 },
                            { key: 'rim' as const, label: '입', step: 0.1, min: 0, max: 1 },
                          ]
                        ).map((sl) => (
                          <span key={sl.key} className="mg4-slider-group">
                            <span className="mg4-slider-label">{sl.label}</span>
                            <button type="button" className="tool-chip mg4-step-btn" data-testid={`art-${sl.key}-minus`} onClick={() => nudgePottery(sl.key, -sl.step)}>
                              <Icon name="minus" size={13} />
                            </button>
                            <span className="mg4-slider-value" data-testid={`art-${sl.key}-value`}>
                              {Math.round((pottery[sl.key] as number) * 100)}
                            </span>
                            <button type="button" className="tool-chip mg4-step-btn" data-testid={`art-${sl.key}-plus`} onClick={() => nudgePottery(sl.key, sl.step)}>
                              <Icon name="plus" size={13} />
                            </button>
                          </span>
                        ))}
                        <span className="mg4-tip-chip ok" data-testid="art-silhouette">
                          <Icon name="pot" size={13} /> {silhouetteName}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="tool-actions mg4-actions">
                {track === 'paint' && (
                  <button className="btn btn-sm btn-ghost" data-testid="artist-undo-btn" disabled={history.length === 0} onClick={undo}>
                    <Icon name="undo" size={14} /> 되돌리기
                  </button>
                )}
                <button className="btn btn-sm btn-ghost" data-testid="artist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={14} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next" onClick={() => goStep(2)}>
                  다음: {track === 'paint' ? '색 섞기·채우기' : '유약·문양'} <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ── 2단계 도구판 ── */}
          {step === 2 && (
            <div className="baker-tools activity-tools artist-tools mg4-tools" data-testid="artist-tools">
              <div className="activity-tool-scroll">
                {track === 'paint' ? (
                  <>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        팔레트 원색 <small>물감 A와 B를 섞어 새 색을 만들어요</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_PIGMENTS.map((p) => (
                          <button
                            key={`pa-${p.id}`}
                            type="button"
                            className={`tool-chip mg4-pig-chip-btn ${pigA === p.id ? 'on' : ''}`}
                            data-testid={`art-pig-a-${p.id}`}
                            aria-pressed={pigA === p.id}
                            onClick={() => {
                              setPigA(p.id);
                              sound.play('select');
                            }}
                          >
                            <span className="mg4-pig-chip" style={{ background: p.hex }} /> A·{p.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">물감 B & 섞기 비율</span>
                      <div className="chip-row">
                        {ARTIST_PIGMENTS.map((p) => (
                          <button
                            key={`pb-${p.id}`}
                            type="button"
                            className={`tool-chip mg4-pig-chip-btn b ${pigB === p.id ? 'on' : ''}`}
                            data-testid={`art-pig-b-${p.id}`}
                            aria-pressed={pigB === p.id}
                            onClick={() => {
                              setPigB(p.id);
                              sound.play('select');
                            }}
                          >
                            <span className="mg4-pig-chip" style={{ background: p.hex }} /> B·{p.name}
                          </button>
                        ))}
                        <span className="flo-chip-sep" aria-hidden="true" />
                        <button type="button" className="tool-chip mg4-step-btn" data-testid="art-mix-minus" onClick={() => { setMix((m) => clamp(m - 10, 0, 100)); sound.play('tap'); }}>
                          <Icon name="minus" size={13} />
                        </button>
                        <span className="mg4-mix-readout" data-testid="art-mix-name">
                          <span className="mg4-mix-swatch" style={{ background: mixHex }} /> {mixColorName} · B {mix}%
                        </span>
                        <button type="button" className="tool-chip mg4-step-btn" data-testid="art-mix-plus" onClick={() => { setMix((m) => clamp(m + 10, 0, 100)); sound.play('tap'); }}>
                          <Icon name="plus" size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        질감 & 입체 파츠 <small>스텐실을 누르면 지금 색으로 채워져요</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_TEXTURES.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className={`tool-chip ${texture === t.id ? 'on' : ''}`}
                            data-testid={`art-texture-${t.id}`}
                            aria-pressed={texture === t.id}
                            title={t.hint}
                            onClick={() => {
                              setTexture(t.id);
                              sound.play('select');
                            }}
                          >
                            {texture === t.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {t.name}
                          </button>
                        ))}
                        <span className="flo-chip-sep" aria-hidden="true" />
                        <button
                          type="button"
                          className={`tool-chip ${armedPart === null ? 'on' : ''}`}
                          data-testid="art-mode-fill"
                          aria-pressed={armedPart === null}
                          onClick={() => {
                            setArmedPart(null);
                            sound.play('select');
                          }}
                        >
                          <Icon name="brush" size={14} /> 물감 채우기
                        </button>
                        {ARTIST_CLAY_PARTS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`tool-chip mg4-part-chip ${armedPart === p.id ? 'on' : ''}`}
                            data-testid={`art-part-${p.id}`}
                            aria-pressed={armedPart === p.id}
                            title={p.hint}
                            onClick={() => {
                              setArmedPart(armedPart === p.id ? null : p.id);
                              sound.play('select');
                            }}
                          >
                            <img src={assetUrl(p.asset)} alt="" draggable={false} />
                            {p.name}
                          </button>
                        ))}
                        <button type="button" className="tool-chip" data-testid="art-fill-all-btn" onClick={fillAllStencils}>
                          <Icon name="palette" size={14} /> 모두 이 색으로 채우기
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        유약 색 1 · 2 <small>두 유약을 겹쳐 발라요 (굽기 전엔 차분한 흙빛)</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_GLAZES.map((g) => (
                          <button
                            key={`g1-${g.id}`}
                            type="button"
                            className={`tool-chip mg4-glaze-chip ${pottery.glaze === g.id ? 'on' : ''}`}
                            data-testid={`art-glaze-${g.id}`}
                            aria-pressed={pottery.glaze === g.id}
                            onClick={() => {
                              setPottery((p) => ({ ...p, glaze: g.id as ArtistGlazeId }));
                              sound.play('select');
                            }}
                          >
                            {pottery.glaze === g.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="mg4-pig-chip" style={{ background: g.mid }} /> {g.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">유약 2 & 바르기 스타일</span>
                      <div className="chip-row">
                        {ARTIST_GLAZES.map((g) => (
                          <button
                            key={`g2-${g.id}`}
                            type="button"
                            className={`tool-chip mg4-glaze-chip b ${(pottery.glaze2 ?? pottery.glaze) === g.id ? 'on' : ''}`}
                            data-testid={`art-glaze2-${g.id}`}
                            aria-pressed={(pottery.glaze2 ?? pottery.glaze) === g.id}
                            onClick={() => {
                              setPottery((p) => ({ ...p, glaze2: g.id as ArtistGlazeId }));
                              sound.play('select');
                            }}
                          >
                            <span className="mg4-pig-chip" style={{ background: g.mid }} /> 2·{g.name}
                          </button>
                        ))}
                        <span className="flo-chip-sep" aria-hidden="true" />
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
                            className={`tool-chip ${(pottery.glazeStyle ?? 'solid') === st.id ? 'on' : ''}`}
                            data-testid={`art-glazestyle-${st.id}`}
                            aria-pressed={(pottery.glazeStyle ?? 'solid') === st.id}
                            onClick={() => {
                              setPottery((p) => ({ ...p, glazeStyle: st.id }));
                              sound.play('snap');
                            }}
                          >
                            {(pottery.glazeStyle ?? 'solid') === st.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {st.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="tool-group scroll-x">
                      <span className="tool-label">
                        문양 스탬프 <small>도자기 둘레에 찍어요</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_POTTERY_PATTERNS.map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            className={`tool-chip ${pottery.pattern === pt.id ? 'on' : ''}`}
                            data-testid={`art-pattern-${pt.id}`}
                            aria-pressed={pottery.pattern === pt.id}
                            onClick={() => {
                              setPottery((p) => ({ ...p, pattern: pt.id as ArtistPotteryPatternId }));
                              sound.play('stamp');
                            }}
                          >
                            {pottery.pattern === pt.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {pt.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="tool-actions mg4-actions">
                {track === 'paint' && (
                  <button className="btn btn-sm btn-ghost" data-testid="artist-undo-btn" disabled={history.length === 0} onClick={undo}>
                    <Icon name="undo" size={14} /> 되돌리기
                  </button>
                )}
                <button className="btn btn-sm btn-ghost" data-testid="artist-prev-btn" onClick={() => goStep(1)}>
                  <Icon name="arrowLeft" size={14} /> 이전
                </button>
                <button className="btn btn-sm btn-ghost" data-testid="artist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={14} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next-2" onClick={() => goStep(3)}>
                  다음: {track === 'paint' ? '액자·전시' : '가마 굽기'} <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ── 3단계 도구판 ── */}
          {step === 3 && (
            <div className="baker-tools activity-tools artist-tools mg4-tools" data-testid="artist-tools">
              <div className="activity-tool-scroll">
                {track === 'paint' && (
                <div className="tool-group scroll-x">
                    <>
                      <span className="tool-label">
                        액자 <small>그림을 담을 3D 액자를 골라요</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_FRAMES.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className={`tool-chip ${frame === f.id ? 'on' : ''}`}
                            data-testid={`art-frame-${f.id}`}
                            aria-pressed={frame === f.id}
                            title={f.hint}
                            onClick={() => {
                              setFrame(f.id);
                              sound.play('select');
                            }}
                          >
                            {frame === f.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {f.name}
                          </button>
                        ))}
                      </div>
                    </>
                </div>
                )}
                {track === 'pottery' && (
                <div className="tool-group scroll-x">
                    <>
                      <span className="tool-label">
                        가마 결과 <small>{step === 3 && kilnOpen ? `${fired.name} — ${fired.line}` : '굽는 중…'}</small>
                      </span>
                      <div className="chip-row">
                        {ARTIST_FIRED.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className={`tool-chip mg4-fired-chip ${fired.id === f.id ? 'on' : ''}`}
                            data-testid={`art-fired-${f.id}`}
                            disabled={fired.id !== f.id}
                            title={f.name}
                          >
                            {fired.id === f.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="mg4-pig-chip" style={{ background: f.mid }} /> {f.name.replace(' 유약', '')}
                          </button>
                        ))}
                      </div>
                    </>
                </div>
                )}
                <div className="tool-group scroll-x">
                  <span className="tool-label">사인 도장 <small>작품 모서리에 콕 찍어요</small></span>
                  <div className="chip-row">
                    {ARTIST_SEALS.map((sl) => (
                      <button
                        key={sl.id}
                        type="button"
                        className={`tool-chip ${seal === sl.id ? 'on' : ''}`}
                        data-testid={`art-seal-${sl.id}`}
                        aria-pressed={seal === sl.id}
                        title={sl.hint}
                        onClick={() => {
                          setSeal(seal === sl.id ? null : sl.id);
                          sound.play('stamp');
                        }}
                      >
                        {seal === sl.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                        <span className="mg4-pig-chip" style={{ background: artistColorHex(sealColor) }} /> {sl.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="tool-actions mg4-actions">
                <button className="btn btn-sm btn-ghost" data-testid="artist-prev-btn" onClick={() => goStep(2)}>
                  <Icon name="arrowLeft" size={14} /> 이전
                </button>
                <button className="btn btn-sm btn-ghost" data-testid="artist-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={14} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-complete-btn" onClick={onComplete}>
                  작품 완성! <Icon name="sparkle" size={16} />
                </button>
              </div>
            </div>
          )}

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
          jobLabel="알록 화실"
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
