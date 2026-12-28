import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
import type {
  ArtistCarveMark,
  ArtistFrameId,
  ArtistGlazeId,
  ArtistMark,
  ArtistMedium,
  ArtistPotteryData,
  ArtistPotteryFormId,
  ArtistPotteryPatternId,
  ArtistRatioId,
  ArtistSealId,
  ArtistStampMark,
  ArtistStrokeMark,
  ArtistTopicId,
  ArtistWoodData,
  ArtistWoodShapeId,
  ArtistWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  ARTIST_BRUSHES,
  ARTIST_CARVE_MIN_PROGRESS,
  ARTIST_CLAYS,
  ARTIST_COLORS,
  ARTIST_COLOR_BY_ID,
  ARTIST_FRAMES,
  ARTIST_GLAZES,
  ARTIST_LIMITS,
  ARTIST_MEDIUMS,
  ARTIST_POTTERY_FORMS,
  ARTIST_POTTERY_PATTERNS,
  ARTIST_RATIOS,
  ARTIST_SEALS,
  ARTIST_STAMPS,
  ARTIST_TOPICS,
  ARTIST_WOOD_CHISELS,
  ARTIST_WOOD_SHAPES,
  ARTIST_WOOD_TONES,
  BRUSH_BY_ID,
  FRAME_BY_ID,
  RATIO_BY_ID,
  SEAL_BY_ID,
  STAMP_BY_ID,
  TOPIC_BY_ID,
  WOOD_CHISEL_BY_ID,
  artistCarveProgress,
  artistMediumOf,
  autoCarveMarks,
  emptyArtistPotteryData,
  emptyArtistWoodData,
  evaluateArtistCondition,
  evaluateArtistOrder,
  sanitizeArtistPayload,
  suggestArtistTitle,
  usedArtistColors,
  type ArtistStampId,
  type ArtistTool,
} from '../data/artist';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import {
  ARTIST_BASE_W,
  ARTIST_FRAME_RATIO,
  artistCanvasSize,
  drawArtistFrameRing,
  drawArtistSealInPaper,
  drawPottery,
  drawWoodCarving,
  getArtistGuideLayer,
  getArtistPaper,
  renderArtistPaintLayer,
} from '../render/artist';
import { measureArtistEvidence } from '../render/artistCoverage';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 1 | 2 | 3;

interface ArtistDraftData {
  step: Step;
  topic: ArtistTopicId;
  ratio: ArtistRatioId;
  marks: ArtistMark[];
  frame: ArtistFrameId;
  seal: ArtistSealId | null;
  sealColor: string;
  tool: ArtistTool;
  color: string;
  brushId: string;
  stampId: ArtistStampId;
  /** 라운드10-2차 — 매체·나무 조각·물레 도자기 */
  medium?: ArtistMedium;
  wood?: ArtistWoodData;
  pottery?: ArtistPotteryData;
  chiselId?: string;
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

/**
 * v3 6단계 — 예술가(알록 화실) 3단계 미니게임.
 *  1) 도화지·밑그림 고르기 — 주제(풍경·꽃·동물·자유 캔버스) × 캔버스 비율(정사각·가로·세로)
 *  2) 물감 색칠·꾸미기 — 붓 굵기 · 지우개 · 물감 번짐 · 별/나뭇잎/반짝이 스탬프 · 12색 팔레트
 *  3) 액자·사인 완성 — 액자 테두리 4종 + 화가 사인 도장(색 선택)
 * 패션디자이너(옷 모양 위에 꾸미기)와 달리 빈 캔버스 위에 직접 그리는 '손맛'이 다르다.
 */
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

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('artist', session);
  // 앨범·설정을 잠깐 다녀와도 그리던 그림·단계가 그대로 남도록 메모리 초안에서 복원한다
  const [initialDraft] = useState<ArtistDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as ArtistDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 2 : 1));
  const [topic, setTopic] = useState<ArtistTopicId>(initialDraft?.topic ?? seedWork?.topic ?? 'landscape');
  const [ratio, setRatio] = useState<ArtistRatioId>(initialDraft?.ratio ?? seedWork?.ratio ?? 'wide');
  const [marks, setMarks] = useState<ArtistMark[]>(initialDraft?.marks ?? seedWork?.marks ?? []);
  const [frame, setFrame] = useState<ArtistFrameId>(initialDraft?.frame ?? seedWork?.frame ?? 'wood');
  const [seal, setSeal] = useState<ArtistSealId | null>(initialDraft ? initialDraft.seal : seedWork?.seal ?? null);
  const [sealColor, setSealColor] = useState(initialDraft?.sealColor ?? seedWork?.sealColor ?? 'red');
  const [tool, setTool] = useState<ArtistTool>(initialDraft?.tool ?? 'brush');
  const [color, setColor] = useState(initialDraft?.color ?? 'green');
  const [brushId, setBrushId] = useState(initialDraft?.brushId ?? 'medium');
  const [stampId, setStampId] = useState<ArtistStampId>(initialDraft?.stampId ?? 'star');
  // 라운드10-2차 — 창작 매체(그림·나무 조각·물레 도자기)
  const [medium, setMedium] = useState<ArtistMedium>(initialDraft?.medium ?? (seedWork ? artistMediumOf(seedWork) : 'paint'));
  const [wood, setWood] = useState<ArtistWoodData>(initialDraft?.wood ?? seedWork?.wood ?? emptyArtistWoodData());
  const [pottery, setPottery] = useState<ArtistPotteryData>(initialDraft?.pottery ?? seedWork?.pottery ?? emptyArtistPotteryData());
  const [chiselId, setChiselId] = useState(initialDraft?.chiselId ?? 'wide');
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [condDetailOpen, setCondDetailOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  /** 전체 지우기·모양 초기화 직전 상태 — 다음 작업 전까지 [되돌리기] 한 번으로 통째로 복구한다 */
  const [clearSnapshot, setClearSnapshot] = useState<
    | { medium: 'wood'; wood: ArtistWoodData }
    | { medium: 'pottery'; pottery: ArtistPotteryData }
    | { medium: 'paint'; marks: ArtistMark[] }
    | null
  >(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<{ active: boolean; pointerId: number; stroke: ArtistStrokeMark | null; carve?: ArtistCarveMark | null; lastSound: number }>({
    active: false,
    pointerId: -1,
    stroke: null,
    carve: null,
    lastSound: 0,
  });
  /** 물레 도자기 — 끌기 시작점과 시작 값 (위아래=높이, 좌우=배) */
  const potDragRef = useRef<{ pointerId: number; x: number; y: number; height: number; belly: number } | null>(null);
  const carveDoneNotifiedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const stateRef = useRef({ step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId, medium, wood, pottery, chiselId });
  stateRef.current = { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId, medium, wood, pottery, chiselId };

  const payload: ArtistWorkPayload =
    medium === 'wood'
      ? { kind: 'artist', medium: 'wood', topic, ratio, marks: [], frame, seal, ...(seal ? { sealColor } : {}), wood }
      : medium === 'pottery'
        ? { kind: 'artist', medium: 'pottery', topic, ratio: 'square', marks: [], frame, seal, ...(seal ? { sealColor } : {}), pottery }
        : { kind: 'artist', topic, ratio, marks, frame, seal, ...(seal ? { sealColor } : {}) };
  // 나무 조각·물레 도자기는 정사각 무대, 그림은 캔버스 비율
  const cs = medium === 'paint' ? artistCanvasSize(ratio) : { w: ARTIST_BASE_W, h: ARTIST_BASE_W };
  // 물감 레이어(획·번짐)에 실제로 남은 색 픽셀 비율로 조건을 판정한다 (지우개로 지우면 줄어든다)
  const evidence = useMemo(() => measureArtistEvidence(payload), [medium, topic, ratio, marks, frame, seal, sealColor, wood, pottery]); // eslint-disable-line react-hooks/exhaustive-deps
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;
  // 나무 조각 진행도 (0~1)
  const carveProgress = medium === 'wood' ? artistCarveProgress(wood) : 0;

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('artist');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_ARTIST__?: unknown }).__MT_ARTIST__ = {
      getState: () => {
        const s = stateRef.current;
        const med = s.medium;
        const p: ArtistWorkPayload =
          med === 'wood'
            ? { kind: 'artist', medium: 'wood', topic: s.topic, ratio: s.ratio, marks: [], frame: s.frame, seal: s.seal, ...(s.seal ? { sealColor: s.sealColor } : {}), wood: s.wood }
            : med === 'pottery'
              ? { kind: 'artist', medium: 'pottery', topic: s.topic, ratio: s.ratio, marks: [], frame: s.frame, seal: s.seal, ...(s.seal ? { sealColor: s.sealColor } : {}), pottery: s.pottery }
              : { kind: 'artist', topic: s.topic, ratio: s.ratio, marks: s.marks, frame: s.frame, seal: s.seal, ...(s.seal ? { sealColor: s.sealColor } : {}) };
        return {
          step: s.step,
          medium: med,
          topic: s.topic,
          ratio: s.ratio,
          marks: s.marks.length,
          strokes: s.marks.filter((m) => m.kind === 'stroke' && !m.erase).length,
          bleeds: s.marks.filter((m) => m.kind === 'bleed').length,
          stamps: s.marks.filter((m) => m.kind === 'stamp').length,
          colors: usedArtistColors(p),
          frame: s.frame,
          seal: s.seal,
          sealColor: s.sealColor,
          tool: s.tool,
          color: s.color,
          brushId: s.brushId,
          stampId: s.stampId,
          chiselId: s.chiselId,
          wood: { shape: s.wood.shape, wood: s.wood.wood, carveMarks: s.wood.carve.length, progress: med === 'wood' ? artistCarveProgress(s.wood) : 0 },
          pottery: { form: s.pottery.form, clay: s.pottery.clay, height: s.pottery.height, belly: s.pottery.belly, rim: s.pottery.rim, glaze: s.pottery.glaze, pattern: s.pottery.pattern },
          coverage: evidenceRef.current.colorRatio ?? null,
          evidenceSource: evidenceRef.current.source,
        };
      },
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── 캔버스 다시 그리기 (그림: 도화지→밑그림→물감→사인→액자 / 나무 조각 / 물레 도자기) ──
  const paint = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cs.w;
    const H = cs.h;
    ctx.clearRect(0, 0, W, H);
    if (medium === 'wood') {
      // 조각칼로 깎는 중인 획을 바로 그려 미리 보여 준다
      const live = liveRef.current;
      const liveCarve = live.active && live.carve ? live.carve : null;
      const data: ArtistWoodData = { ...wood, carve: liveCarve ? [...wood.carve, liveCarve] : wood.carve };
      drawWoodCarving(ctx, data, seal, sealColor, 0, 0, W, { showGuide: true });
      return;
    }
    if (medium === 'pottery') {
      drawPottery(ctx, pottery, seal, sealColor, 0, 0, W, { bg: true });
      return;
    }
    const border = Math.min(W, H) * ARTIST_FRAME_RATIO;
    const px = border;
    const py = border;
    const pw = W - border * 2;
    const ph = H - border * 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();
    ctx.translate(px, py);
    ctx.scale(pw / W, ph / H);
    ctx.drawImage(getArtistPaper(W, H), 0, 0);
    const guide = getArtistGuideLayer(topic, W, H);
    if (guide) ctx.drawImage(guide, 0, 0);
    const live = liveRef.current;
    const liveMark = live.active && live.stroke ? live.stroke : null;
    if (marks.length > 0 || liveMark) {
      ctx.drawImage(renderArtistPaintLayer(marks, W, H, liveMark), 0, 0);
    }
    drawArtistSealInPaper(ctx, W, H, seal, sealColor);
    ctx.restore();
    drawArtistFrameRing(ctx, 0, 0, W, H, border, frame);
  };
  const paintRef = useRef(paint);
  paintRef.current = paint;

  useEffect(() => {
    paintRef.current();
  }); // 상태가 바뀔 때마다 다시 그린다

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'artist', { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId, medium, wood, pottery, chiselId });
  }, [draftKey, saved, step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId, medium, wood, pottery, chiselId]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateArtistOrder(conditions, payload, evidence) : [];
  const suggested = suggestArtistTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'artist');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'artist');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const brushDef = BRUSH_BY_ID[brushId] ?? ARTIST_BRUSHES[1];
  const chiselDef = WOOD_CHISEL_BY_ID[chiselId] ?? ARTIST_WOOD_CHISELS[1];
  const hasWork =
    medium === 'wood'
      ? wood.carve.length > 0 || seal !== null
      : medium === 'pottery'
        ? true
        : marks.length > 0 || seal !== null;
  const strokeCount = marks.filter((m) => m.kind === 'stroke' && !m.erase).length;
  const bleedCount = marks.filter((m) => m.kind === 'bleed').length;
  const stampCount = marks.filter((m) => m.kind === 'stamp').length;
  const erasedStrokeCount = marks.filter((m) => m.kind === 'stroke' && m.erase).length;

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const commitMarks = (next: ArtistMark[]) => {
    marksRef.current = next;
    setMarks(next);
  };

  /** 캔버스(액자 포함) 클릭 좌표를 도화지 정규화 좌표(0~1)로 바꾼다 */
  const normFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const border = Math.min(cs.w, cs.h) * ARTIST_FRAME_RATIO;
    const pw = cs.w - border * 2;
    const ph = cs.h - border * 2;
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * cs.w;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * cs.h;
    return [clamp01((px - border) / pw), clamp01((py - border) / ph)];
  };

  /** 나무 조각·물레 도자기 — 캔버스 전체 기준 정규화 좌표 (0~1) */
  const normSquareFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * cs.w;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * cs.h;
    return [clamp01(px / cs.w), clamp01(py / cs.h)];
  };

  const schedulePaint = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      paintRef.current();
    });
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (step !== 2) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // 새 작업을 시작하면 지우기 직전 상태 복구 기회는 끝난다
    if (clearSnapshot) setClearSnapshot(null);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    // 라운드10-2차 — 나무 조각: 누르고 끌면 조각칼로 깎는다
    if (medium === 'wood') {
      const [nx, ny] = normSquareFromEvent(e);
      if (wood.carve.length >= ARTIST_LIMITS.carveMarks) {
        setToast('조각이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
        return;
      }
      const carve: ArtistCarveMark = { pts: [[nx, ny]], size: chiselDef.size };
      liveRef.current = { active: true, pointerId: e.pointerId, stroke: null, carve, lastSound: performance.now() };
      sound.play('brush');
      return;
    }
    // 라운드10-2차 — 물레 도자기: 위아래로 끌면 높이, 좌우로 끌면 배
    if (medium === 'pottery') {
      const [nx, ny] = normSquareFromEvent(e);
      potDragRef.current = { pointerId: e.pointerId, x: nx, y: ny, height: pottery.height, belly: pottery.belly };
      sound.play('tap');
      return;
    }
    const [nx, ny] = normFromEvent(e);
    if (marksRef.current.length >= ARTIST_LIMITS.marks) {
      setToast('그림이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
      return;
    }
    if (tool === 'stamp') {
      const stamp: ArtistStampMark = {
        kind: 'stamp',
        id: stampId,
        x: nx,
        y: ny,
        color,
        size: 0.14,
        rot: ((marksRef.current.length * 37) % 31) - 15,
      };
      commitMarks([...marksRef.current, stamp]);
      sound.play('stamp');
      return;
    }
    if (tool === 'bleed') {
      commitMarks([...marksRef.current, { kind: 'bleed', color, x: nx, y: ny, size: brushDef.bleed }]);
      sound.play('water');
      return;
    }
    // 붓 / 지우개 — 손가락·마우스 드래그로 실시간 드로잉
    const stroke: ArtistStrokeMark = {
      kind: 'stroke',
      color,
      size: brushDef.size,
      ...(tool === 'eraser' ? { erase: true } : {}),
      pts: [[nx, ny]],
    };
    liveRef.current = { active: true, pointerId: e.pointerId, stroke, lastSound: performance.now() };
    sound.play('brush');
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (medium === 'pottery') {
      const drag = potDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const [nx, ny] = normSquareFromEvent(e);
      const nextHeight = Math.max(0.5, Math.min(1, drag.height - (ny - drag.y) * 2.2));
      const nextBelly = Math.max(0, Math.min(1, drag.belly + (nx - drag.x) * 2.4));
      setPottery((p) =>
        Math.abs(p.height - nextHeight) < 0.004 && Math.abs(p.belly - nextBelly) < 0.004
          ? p
          : { ...p, height: Number(nextHeight.toFixed(3)), belly: Number(nextBelly.toFixed(3)) },
      );
      return;
    }
    const live = liveRef.current;
    if (!live.active || live.pointerId !== e.pointerId) return;
    // 나무 조각 — 깎는 중인 획을 실시간으로 늘려 간다
    if (medium === 'wood') {
      const c = live.carve;
      if (!c) return;
      const [nx, ny] = normSquareFromEvent(e);
      const last = c.pts[c.pts.length - 1];
      if (Math.hypot(nx - last[0], ny - last[1]) < 0.012) return;
      if (c.pts.length >= ARTIST_LIMITS.carvePoints) return;
      c.pts.push([nx, ny]);
      const now = performance.now();
      if (now - live.lastSound > 220) {
        live.lastSound = now;
        sound.play('brush');
      }
      schedulePaint();
      return;
    }
    if (!live.stroke) return;
    const [nx, ny] = normFromEvent(e);
    const pts = live.stroke.pts;
    const last = pts[pts.length - 1];
    if (Math.hypot(nx - last[0], (ny - last[1]) / Math.max(0.2, RATIO_BY_ID[ratio]?.aspect ?? 1)) < 0.006) return;
    if (pts.length >= ARTIST_LIMITS.pointsPerStroke) return;
    pts.push([nx, ny]);
    const now = performance.now();
    if (now - live.lastSound > 260) {
      live.lastSound = now;
      sound.play('brush');
    }
    schedulePaint();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (medium === 'pottery') {
      if (potDragRef.current && potDragRef.current.pointerId === e.pointerId) {
        potDragRef.current = null;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* noop */
        }
      }
      return;
    }
    const live = liveRef.current;
    if (!live.active || live.pointerId !== e.pointerId) return;
    live.active = false;
    const st = live.stroke;
    const cv = live.carve;
    live.stroke = null;
    live.carve = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    // 나무 조각 — 획을 목록에 더하고 진행도를 확인
    if (medium === 'wood') {
      if (!cv || cv.pts.length === 0) return;
      if (wood.carve.length >= ARTIST_LIMITS.carveMarks) {
        setToast('조각이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
        paintRef.current();
        return;
      }
      const next = [...wood.carve, cv];
      setWood((w) => ({ ...w, carve: next }));
      const prog = artistCarveProgress({ shape: wood.shape, carve: next });
      if (prog >= ARTIST_CARVE_MIN_PROGRESS && !carveDoneNotifiedRef.current) {
        carveDoneNotifiedRef.current = true;
        setToast('모양이 나무판 위에 드러났어요! 멋진 조각이에요 ✨', 'sparkle', 'good');
        sound.play('select');
      }
      paintRef.current();
      return;
    }
    if (!st || st.pts.length === 0) return;
    if (marksRef.current.length >= ARTIST_LIMITS.marks) {
      setToast('그림이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
      paintRef.current();
      return;
    }
    commitMarks([...marksRef.current, st]);
    paintRef.current();
  };

  /** 물레 도자기 모양(높이·배·입)이 기본값에서 바뀌었는지 — '모양 초기화' 버튼 기준 */
  const potteryDefault = emptyArtistPotteryData();
  const potteryShapeChanged =
    Math.abs(pottery.height - potteryDefault.height) > 0.004 ||
    Math.abs(pottery.belly - potteryDefault.belly) > 0.004 ||
    Math.abs(pottery.rim - potteryDefault.rim) > 0.004;
  /** [되돌리기]로 통째로 복구할 수 있는 지우기 직전 상태가 있는지 */
  const canRestoreClear = clearSnapshot !== null && clearSnapshot.medium === medium;

  const undo = () => {
    if (medium === 'wood') {
      if (wood.carve.length === 0) {
        if (clearSnapshot?.medium === 'wood') {
          // 전체 지우기 직후 — [되돌리기] 한 번으로 지우기 전 조각을 통째로 되살린다
          setWood(clearSnapshot.wood);
          carveDoneNotifiedRef.current = false;
          setClearSnapshot(null);
          sound.play('place');
          setToast('지우기 전 나무 조각으로 되돌렸어요!', 'info', 'info');
        }
        return;
      }
      const next = wood.carve.slice(0, -1);
      setWood((w) => ({ ...w, carve: next }));
      if (artistCarveProgress({ shape: wood.shape, carve: next }) < ARTIST_CARVE_MIN_PROGRESS) carveDoneNotifiedRef.current = false;
      sound.play('remove');
      return;
    }
    if (medium === 'pottery') {
      // 되돌리기 한 번은 높이·배 불룩함·입 벌림 세 값을 함께 되돌린다 (모양·흙·유약·문양은 그대로)
      if (clearSnapshot?.medium === 'pottery') {
        setPottery(clearSnapshot.pottery);
        setClearSnapshot(null);
        setToast('초기화 전 물레 모양으로 되돌렸어요!', 'info', 'info');
      } else {
        setPottery((p) => ({ ...emptyArtistPotteryData(), form: p.form, clay: p.clay, glaze: p.glaze, pattern: p.pattern }));
      }
      sound.play('remove');
      return;
    }
    if (marks.length === 0) {
      if (clearSnapshot?.medium === 'paint') {
        // 전체 지우기 직후 — [되돌리기] 한 번으로 지우기 전 그림을 통째로 되살린다
        commitMarks(clearSnapshot.marks);
        setClearSnapshot(null);
        sound.play('place');
        setToast('지우기 전 그림으로 되돌렸어요!', 'info', 'info');
        return;
      }
      if (clearSnapshot?.medium === 'wood' || clearSnapshot?.medium === 'pottery') return;
      return;
    }
    commitMarks(marksRef.current.slice(0, -1));
    sound.play('remove');
  };

  const clearAll = () => {
    if (medium === 'wood') {
      if (wood.carve.length === 0) return;
    } else if (medium === 'pottery') {
      if (!potteryShapeChanged) return;
    } else if (marks.length === 0) return;
    // 실수로 다 지우지 않도록 확인 창을 거친다 (그만두면 그대로 유지)
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    if (medium === 'wood') {
      // 지우기 직전 상태를 한 번 보관 — 다음 작업 전까지 [되돌리기]로 통째로 복구
      setClearSnapshot({ medium: 'wood', wood: { ...wood, carve: wood.carve.map((c) => ({ ...c, pts: c.pts.map((p) => [p[0], p[1]] as [number, number]) })) } });
      setWood((w) => ({ ...w, carve: [] }));
      carveDoneNotifiedRef.current = false;
      sound.play('remove');
      setToast('깎은 조각을 모두 지웠어요! [되돌리기]를 한 번 누르면 지우기 전으로 되살아나요.', 'info', 'info');
      return;
    }
    if (medium === 'pottery') {
      setClearSnapshot({ medium: 'pottery', pottery: { ...pottery } });
      setPottery((p) => ({ ...emptyArtistPotteryData(), form: p.form, clay: p.clay, glaze: p.glaze, pattern: p.pattern }));
      sound.play('remove');
      setToast('물레 위의 흙을 처음 모양으로 되돌렸어요! [되돌리기]를 누르면 초기화 전 모양으로 돌아가요.', 'info', 'info');
      return;
    }
    setClearSnapshot({ medium: 'paint', marks: marksRef.current.map((m) => ({ ...m })) });
    commitMarks([]);
    sound.play('remove');
    setToast('그린 물감과 스탬프를 모두 지웠어요! [되돌리기]를 한 번 누르면 지우기 전으로 되살아나요.', 'info', 'info');
  };

  const applyColor = (id: string) => {
    setColor(id);
    if (tool === 'eraser') setTool('brush');
    sound.play('snap');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    if (next === 3 && !seal) setSeal('heart');
    sound.play('page');
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (medium === 'wood' && carveProgress < 0.2) {
      sound.play('softError');
      setToast('조각칼로 나무판을 깎어 모양을 만들어 보세요! 조각칼을 누르고 문질러요.', 'pencil', 'soft');
      return;
    }
    if (!seal) {
      sound.play('softError');
      setToast('사인 도장을 골라 주세요!', 'pencil', 'soft');
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    if (isFree) {
      if (medium === 'wood' && artistCarveProgress(wood) < ARTIST_CARVE_MIN_PROGRESS) {
        setWood((w) => ({ ...w, carve: autoCarveMarks(w.shape) }));
        carveDoneNotifiedRef.current = true;
      }
      if (!seal) setSeal('heart');
      setMissing(null);
      setCheckOpen(true);
      return;
    }
    let nmed: ArtistMedium = medium;
    // 도자기 주문(형태·유약·문양 조건)은 그림 탭에서 시작했어도 물레 도자기로 만든다
    if (conditions.some((c) => c.key === 'pottery_form' || c.key === 'glaze' || c.key === 'pottery_pattern')) {
      nmed = 'pottery';
    }
    let nt = topic;
    let nr = ratio;
    let nf = frame;
    let ns = seal;
    let nsc = sealColor;
    let nm = [...marksRef.current];
    let nw: ArtistWoodData = { ...wood, carve: [...wood.carve] };
    let npo: ArtistPotteryData = { ...pottery };
    const build = (): ArtistWorkPayload =>
      nmed === 'wood'
        ? { kind: 'artist', medium: 'wood', topic: nt, ratio: nr, marks: [], frame: nf, seal: ns, ...(ns ? { sealColor: nsc } : {}), wood: nw }
        : nmed === 'pottery'
          ? { kind: 'artist', medium: 'pottery', topic: nt, ratio: nr, marks: [], frame: nf, seal: ns, ...(ns ? { sealColor: nsc } : {}), pottery: npo }
          : { kind: 'artist', topic: nt, ratio: nr, marks: nm, frame: nf, seal: ns, ...(ns ? { sealColor: nsc } : {}) };
    for (let pass = 0; pass < 2; pass++) {
      for (const c of conditions) {
        const cur = build();
        if (evaluateArtistCondition(c, cur, measureArtistEvidence(cur))) continue;
        if (c.key === 'medium') {
          nmed = (c.value as ArtistMedium) ?? nmed;
        } else if (c.key === 'wood_shape') {
          nw = { ...nw, shape: (c.value as ArtistWoodShapeId) ?? nw.shape };
        } else if (c.key === 'carve') {
          nw = { ...nw, carve: autoCarveMarks(nw.shape) };
          carveDoneNotifiedRef.current = true;
        } else if (c.key === 'pottery_form') {
          npo = { ...npo, form: (c.value as ArtistPotteryFormId) ?? npo.form };
        } else if (c.key === 'glaze') {
          npo = { ...npo, glaze: (c.value as ArtistGlazeId) ?? npo.glaze };
        } else if (c.key === 'pottery_pattern') {
          npo = { ...npo, pattern: (c.value as ArtistPotteryPatternId) ?? npo.pattern };
        } else if (c.key === 'topic') {
          nt = (c.value as ArtistTopicId) ?? nt;
        } else if (c.key === 'ratio') {
          nr = (c.value as ArtistRatioId) ?? nr;
        } else if (c.key === 'frame') {
          nf = (c.value as ArtistFrameId) ?? nf;
        } else if (c.key.startsWith('frame:')) {
          const id = c.key.slice('frame:'.length);
          if (id in FRAME_BY_ID) nf = id as ArtistFrameId;
        } else if (c.key === 'seal') {
          ns = typeof c.value === 'string' && c.value in SEAL_BY_ID ? (c.value as ArtistSealId) : ns ?? 'heart';
          if (!nsc) nsc = 'red';
        } else if (c.key.startsWith('color:')) {
          const col = c.key.slice('color:'.length);
          const stroke: ArtistStrokeMark = {
            kind: 'stroke',
            color: col in ARTIST_COLOR_BY_ID ? col : 'green',
            size: 0.06,
            pts: [
              [0.34, 0.56],
              [0.44, 0.46],
              [0.54, 0.52],
              [0.64, 0.42],
            ],
          };
          nm = [...nm, stroke];
        } else if (c.key.startsWith('stamp:')) {
          const id = c.key.slice('stamp:'.length);
          const stamp: ArtistStampMark = { kind: 'stamp', id: id in STAMP_BY_ID ? (id as ArtistStampId) : 'star', x: 0.5, y: 0.52, color: 'yellow', size: 0.14, rot: 0 };
          nm = [...nm, stamp];
        }
      }
    }
    // 나무 조각으로 빠졌는데 깎은 자리가 너무 적으면 자동으로 깎어 둔다
    if (nmed === 'wood' && artistCarveProgress(nw) < 0.2) {
      nw = { ...nw, carve: autoCarveMarks(nw.shape) };
      carveDoneNotifiedRef.current = true;
    }
    if (!ns && step === 3) ns = 'heart';
    // 주문 모드: 마지막 조건 검사까지 통과했을 때만 완성 창을 연다 — 못 채운 조건이 있으면 남은 조건과 도구를 안내한다
    if (conditions.length > 0) {
      const finalPayload = build();
      const finalChecks = evaluateArtistOrder(conditions, finalPayload, measureArtistEvidence(finalPayload));
      const unmet = finalChecks.filter((c) => !c.met);
      if (unmet.length > 0) {
        setMedium(nmed);
        setTopic(nt);
        setRatio(nr);
        setFrame(nf);
        if (ns) setSeal(ns);
        if (nsc) setSealColor(nsc);
        setWood(nw);
        setPottery(npo);
        commitMarks(nm);
        setMissing(unmet);
        sound.play('softError');
        setToast(`아직 남은 조건이 있어요: ${unmet.map((c) => `${c.label} — ${c.hint}`).join(' / ')}`, 'info', 'soft');
        return;
      }
    }
    setMedium(nmed);
    setTopic(nt);
    setRatio(nr);
    setFrame(nf);
    if (ns) setSeal(ns);
    if (nsc) setSealColor(nsc);
    setWood(nw);
    setPottery(npo);
    commitMarks(nm);
    if (!ns) setSeal('heart');
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const finalSeal = seal ?? 'heart';
    const outPayload: ArtistWorkPayload = sanitizeArtistPayload({ ...payload, seal: finalSeal, sealColor });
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
      // 다른 창이 같은 주문을 먼저 끝내 이 작품은 실제로 저장되지 않았다 — 성공으로 안내하지 않는다
      sound.play('softError');
      setSaved(false);
      setReward(null);
      setCheckOpen(false);
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 그림은 저장되지 않았어요.', 'info', 'soft');
    } else if (res.reason === 'works_limit') {
      // 앨범 200개 만석: 갇히지 않도록 선택지 창을 띄운다 (임시 초안은 activityDrafts 에 남아 있다)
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 그려 봐요!', 'lock', 'soft');
      setCheckOpen(false);
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
    }
  };

  /** 만석 창 — 앨범 정리하러 가기 전에 지금 작업을 임시 초안으로 확실히 남긴다 */
  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    if (draftKey) {
      useGame.getState().setActivityDraft(draftKey, 'artist', { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId, medium, wood, pottery, chiselId });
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
    setMedium('paint');
    setTopic('landscape');
    setRatio('wide');
    commitMarks([]);
    setWood(emptyArtistWoodData());
    setPottery(emptyArtistPotteryData());
    setChiselId('wide');
    carveDoneNotifiedRef.current = false;
    setFrame('wood');
    setSeal(null);
    setSealColor('red');
    setTool('brush');
    setColor('green');
    setBrushId('medium');
    setStampId('star');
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
    else await openBaker('order', null, 'artist');
  };

  return (
    <div
      className="screen baker-screen activity-screen artist-screen"
      data-testid="artist-screen"
      data-tool={tool}
      data-step={step}
      data-topic={topic}
      data-ratio={ratio}
      data-medium={medium}
      data-carve={medium === 'wood' ? Math.round(carveProgress * 100) : undefined}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="artist-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'brush'} size={16} /> {isFree ? '자유 창작' : '예술가 주문'}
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
              <Icon name={isFree ? 'palette' : 'brush'} size={26} strokeWidth={1.4} />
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
              <OrderCondCompact checks={checks} open={condDetailOpen} onOpen={() => setCondDetailOpen(true)} onClose={() => setCondDetailOpen(false)} testIdPrefix="artist-cond" />
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>물감 색·붓·번짐·스탬프·액자 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>하얀 캔버스에 물감으로 직접 그려요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps step-tabs" role="tablist" aria-label="그리는 순서 — 단계를 눌러 언제든 돌아가요">
            {(
              [
                { id: 1 as Step, label: '밑그림' },
                { id: 2 as Step, label: '그리기' },
                { id: 3 as Step, label: '액자·사인' },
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
        </aside>

        <div className="baker-stage-wrap">
          <div className="activity-stage artist-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-artist.jpg')})` }}>
            <div className="artist-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={cs.w}
                height={cs.h}
                className={`artist-canvas artist-canvas-${medium}`}
                data-testid="artist-canvas"
                data-tool={tool}
                data-step={step}
                data-medium={medium}
                aria-label={
                  medium === 'wood'
                    ? '조각칼로 나무판을 깎어 모양을 만드는 무대'
                    : medium === 'pottery'
                      ? '물레 위에서 흙을 빚어 도자기를 만드는 무대'
                      : '물감으로 그림을 그리는 캔버스'
                }
                onPointerDown={onCanvasPointerDown}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onLostPointerCapture={finishStroke}
              />
            </div>
            <span className="fashion-tool-badge artist-tool-badge" data-testid="artist-tool-badge">
              {step === 1
                ? medium === 'paint'
                  ? '1단계 · 밑그림과 캔버스 모양을 골라요'
                  : medium === 'wood'
                    ? '1단계 · 조각할 모양과 나무를 골라요'
                    : '1단계 · 빚을 모양과 흙을 골라요'
                : step === 3
                  ? medium === 'pottery'
                    ? '3단계 · 유약과 문양, 사인 도장을 골라요'
                    : '3단계 · 액자와 사인 도장을 골라요'
                  : medium === 'wood'
                    ? `${chiselDef.name} · 나무판을 누르고 끌어 깎어요`
                    : medium === 'pottery'
                      ? '위아래로 끌면 높이 · 좌우로 끌면 배가 불룩해져요'
                      : tool === 'brush'
                        ? `${brushDef.name} · 손가락으로 그려요`
                        : tool === 'eraser'
                          ? '지우개 · 문지르면 지워져요'
                          : tool === 'bleed'
                            ? '물감 번짐 · 캔버스를 눌러 번지게 해요'
                            : `${STAMP_BY_ID[stampId]?.name ?? '스탬프'} · 캔버스를 눌러 찍어요`}
            </span>
            <div className="fashion-summary artist-summary" data-testid="artist-summary">
              {medium === 'wood'
                ? `${ARTIST_WOOD_SHAPES.find((s) => s.id === wood.shape)?.name} · ${ARTIST_WOOD_TONES.find((t) => t.id === wood.wood)?.name} · 조각 ${Math.round(carveProgress * 100)}%`
                : medium === 'pottery'
                  ? `${ARTIST_POTTERY_FORMS.find((f) => f.id === pottery.form)?.name} · ${ARTIST_CLAYS.find((c) => c.id === pottery.clay)?.name} · 높이 ${Math.round(pottery.height * 100)}% · 배 ${Math.round(pottery.belly * 100)}%`
                  : `${TOPIC_BY_ID[topic]?.name} · ${RATIO_BY_ID[ratio]?.name} · 물감 ${strokeCount + bleedCount} · 스탬프 ${stampCount}`}
            </div>
          </div>

          <div className="baker-tools activity-tools fashion-tools artist-tools" data-testid="artist-tools">
            <div className="activity-tool-scroll artist-tool-scroll">
              {step === 1 && (
                <>
                  <div className="tool-group fashion-row artist-row-full">
                    <span className="tool-label">1단계 · 무엇을 만들까요? <small>· 화실에서는 그림·나무 조각·물레 도자기를 만들 수 있어요</small></span>
                    <div className="composer-chip-row artist-medium-row" role="group" aria-label="만들기 종류 고르기">
                      {ARTIST_MEDIUMS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`tool-chip artist-medium-chip ${medium === m.id ? 'on' : ''}`}
                          data-testid={`artist-medium-${m.id}`}
                          aria-pressed={medium === m.id}
                          title={m.hint}
                          onClick={() => {
                            setMedium(m.id);
                            sound.play('page');
                          }}
                        >
                          {medium === m.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <Icon name={m.icon as 'brush'} size={15} /> {m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  {medium === 'paint' && (
                    <>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">1단계 · 어떤 밑그림을 그릴까요?</span>
                        <HScroll className="fashion-tool-row" testId="artist-topic-row">
                          {ARTIST_TOPICS.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              className={`tool-chip artist-topic-chip ${topic === t.id ? 'on' : ''}`}
                              data-testid={`artist-topic-${t.id}`}
                              aria-pressed={topic === t.id}
                              title={t.hint}
                              onClick={() => {
                                setTopic(t.id);
                                sound.play('select');
                              }}
                            >
                              {topic === t.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <Icon name={conditionIcon('topic', t.id)} size={15} /> {t.name}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">캔버스 모양</span>
                        <div className="artist-ratio-row" role="group" aria-label="캔버스 비율 고르기">
                          {ARTIST_RATIOS.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              className={`tool-chip artist-ratio-chip ${ratio === r.id ? 'on' : ''}`}
                              data-testid={`artist-ratio-${r.id}`}
                              aria-pressed={ratio === r.id}
                              title={r.hint}
                              onClick={() => {
                                setRatio(r.id);
                                sound.play('select');
                              }}
                            >
                              {ratio === r.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <span
                                className="artist-ratio-shape"
                                aria-hidden="true"
                                style={{ width: r.aspect >= 1 ? 22 : Math.round(22 * r.aspect), height: r.aspect >= 1 ? Math.round(22 / r.aspect) : 22 }}
                              />
                              {r.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                  {medium === 'wood' && (
                    <>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">어떤 모양을 조각할까요? <small>· 모양 안을 조각칼로 깎어 내요</small></span>
                        <HScroll className="fashion-tool-row" testId="artist-wood-shape-row">
                          {ARTIST_WOOD_SHAPES.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              className={`tool-chip artist-wood-shape-chip ${wood.shape === s.id ? 'on' : ''}`}
                              data-testid={`artist-wood-shape-${s.id}`}
                              aria-pressed={wood.shape === s.id}
                              title={s.hint}
                              onClick={() => {
                                setWood((w) => ({ ...w, shape: s.id, carve: [] }));
                                carveDoneNotifiedRef.current = false;
                                sound.play('select');
                              }}
                            >
                              {wood.shape === s.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              {s.name}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">나무 종류</span>
                        <div className="artist-ratio-row" role="group" aria-label="나무 종류 고르기">
                          {ARTIST_WOOD_TONES.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              className={`tool-chip artist-wood-tone-chip ${wood.wood === t.id ? 'on' : ''}`}
                              data-testid={`artist-wood-tone-${t.id}`}
                              aria-pressed={wood.wood === t.id}
                              onClick={() => {
                                setWood((w) => ({ ...w, wood: t.id }));
                                sound.play('select');
                              }}
                            >
                              {wood.wood === t.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <span className="artist-tone-dot" aria-hidden="true" style={{ background: t.mid }} />
                              {t.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                  {medium === 'pottery' && (
                    <>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">무엇을 빚을까요? <small>· 물레 위에서 흙을 빚어요</small></span>
                        <HScroll className="fashion-tool-row" testId="artist-pottery-form-row">
                          {ARTIST_POTTERY_FORMS.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              className={`tool-chip artist-pottery-form-chip ${pottery.form === f.id ? 'on' : ''}`}
                              data-testid={`artist-pottery-form-${f.id}`}
                              aria-pressed={pottery.form === f.id}
                              title={f.hint}
                              onClick={() => {
                                setPottery((p) => ({ ...p, form: f.id }));
                                sound.play('select');
                              }}
                            >
                              {pottery.form === f.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              {f.name}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">흙 종류</span>
                        <div className="artist-ratio-row" role="group" aria-label="흙 종류 고르기">
                          {ARTIST_CLAYS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`tool-chip artist-clay-chip ${pottery.clay === c.id ? 'on' : ''}`}
                              data-testid={`artist-clay-${c.id}`}
                              aria-pressed={pottery.clay === c.id}
                              onClick={() => {
                                setPottery((p) => ({ ...p, clay: c.id }));
                                sound.play('select');
                              }}
                            >
                              {pottery.clay === c.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <span className="artist-tone-dot" aria-hidden="true" style={{ background: c.mid }} />
                              {c.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {step === 2 && (
                <>
                  {medium === 'wood' && (
                    <>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">
                          2단계 · 조각칼로 깎어요
                          <small>
                            {' '}
                            · 진행도 {Math.round(carveProgress * 100)}%{' '}
                            {carveProgress >= ARTIST_CARVE_MIN_PROGRESS
                              ? '· 모양이 드러났어요!'
                              : `· ${Math.round(ARTIST_CARVE_MIN_PROGRESS * 100)}%부터 모양이 드러나요`}
                          </small>
                        </span>
                        <HScroll className="fashion-tool-row" testId="artist-chisel-row">
                          {ARTIST_WOOD_CHISELS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`tool-chip artist-chisel-chip ${chiselId === c.id ? 'on' : ''}`}
                              data-testid={`artist-chisel-${c.id}`}
                              aria-pressed={chiselId === c.id}
                              title={c.name}
                              onClick={() => {
                                setChiselId(c.id);
                                sound.play('select');
                              }}
                            >
                              {chiselId === c.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <span
                                className="size-dot"
                                style={{ width: Math.round(10 + c.size * 100), height: Math.round(10 + c.size * 100) }}
                              />{' '}
                              {c.name}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                      <div className="tool-group fashion-row composer-row-full">
                        <div className="composer-tip">
                          조각칼을 누르고 <b>나무판을 문질러</b> 모양 안을 깎어 내요. 밝은 속살이 드러나면 나무 조각 완성! (
                          {ARTIST_WOOD_SHAPES.find((s) => s.id === wood.shape)?.name})
                        </div>
                      </div>
                    </>
                  )}
                  {medium === 'pottery' && (
                    <>
                      <div className="tool-group fashion-row">
                        <span className="tool-label">
                          2단계 · 물레로 빚어요
                          <small> · 높이 {Math.round(pottery.height * 100)}% · 배 {Math.round(pottery.belly * 100)}%</small>
                        </span>
                        <div className="composer-chip-row" role="group" aria-label="도자기 입 벌리기">
                          {([
                            { id: 'narrow', v: 0.18, label: '좁은 입' },
                            { id: 'mid', v: 0.5, label: '보통 입' },
                            { id: 'wide', v: 0.85, label: '넓은 입' },
                          ] as const).map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              className={`tool-chip artist-rim-chip ${Math.abs(pottery.rim - r.v) < 0.15 ? 'on' : ''}`}
                              data-testid={`artist-rim-${r.id}`}
                              aria-pressed={Math.abs(pottery.rim - r.v) < 0.15}
                              onClick={() => {
                                setPottery((p) => ({ ...p, rim: r.v }));
                                sound.play('select');
                              }}
                            >
                              <Icon name="drop" size={14} /> {r.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="tool-group fashion-row composer-row-full">
                        <div className="composer-tip">
                          도자기 <b>무대를 위아래로</b> 끌면 높이가, <b>좌우로</b> 끌면 배가 불룩해져요. 입은 위 버튼으로 넓게·좁게!
                        </div>
                      </div>
                    </>
                  )}
                  {medium === 'paint' && (
                <>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">2단계 · 그리기 도구</span>
                    <HScroll className="fashion-tool-row" testId="artist-tool-row">
                      <button
                        type="button"
                        className={`tool-chip ${tool === 'brush' ? 'on' : ''}`}
                        data-testid="artist-tool-brush"
                        aria-pressed={tool === 'brush'}
                        onClick={() => {
                          setTool('brush');
                          sound.play('select');
                        }}
                      >
                        {tool === 'brush' && <Icon name="check" size={13} strokeWidth={2.4} />}
                        <Icon name="brush" size={15} /> 붓
                      </button>
                      <button
                        type="button"
                        className={`tool-chip ${tool === 'bleed' ? 'on' : ''}`}
                        data-testid="artist-tool-bleed"
                        aria-pressed={tool === 'bleed'}
                        onClick={() => {
                          setTool('bleed');
                          sound.play('select');
                        }}
                      >
                        {tool === 'bleed' && <Icon name="check" size={13} strokeWidth={2.4} />}
                        <Icon name="drop" size={15} /> 물감 번짐
                      </button>
                      <button
                        type="button"
                        className={`tool-chip ${tool === 'stamp' ? 'on' : ''}`}
                        data-testid="artist-tool-stamp"
                        aria-pressed={tool === 'stamp'}
                        onClick={() => {
                          setTool('stamp');
                          sound.play('select');
                        }}
                      >
                        {tool === 'stamp' && <Icon name="check" size={13} strokeWidth={2.4} />}
                        <Icon name="stars" size={15} /> 스탬프
                      </button>
                      <button
                        type="button"
                        className={`tool-chip ${tool === 'eraser' ? 'on' : ''}`}
                        data-testid="artist-tool-eraser"
                        aria-pressed={tool === 'eraser'}
                        onClick={() => {
                          setTool('eraser');
                          sound.play('select');
                        }}
                      >
                        {tool === 'eraser' && <Icon name="check" size={13} strokeWidth={2.4} />}
                        <Icon name="refresh" size={15} /> 지우개
                      </button>
                      {tool === 'stamp' && (
                        <>
                          <span className="fashion-sep" aria-hidden="true" />
                          <span className="fashion-sub-label">도장</span>
                          {ARTIST_STAMPS.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              className={`shape-card pick-card deco-card artist-stamp-card ${stampId === s.id ? 'on' : ''}`}
                              data-testid={`artist-stamp-${s.id}`}
                              aria-pressed={stampId === s.id}
                              title={s.hint}
                              onClick={() => {
                                setStampId(s.id);
                                sound.play('select');
                              }}
                            >
                              <span className="pick-thumb">
                                <img src={assetUrl(s.asset)} alt="" draggable={false} />
                              </span>
                              <span className="shape-name">{s.name.replace(' 스탬프', '')}</span>
                              {stampId === s.id && (
                                <span className="thumb-check" aria-hidden="true">
                                  <Icon name="check" size={11} strokeWidth={2.4} />
                                </span>
                              )}
                            </button>
                          ))}
                        </>
                      )}
                    </HScroll>
                  </div>

                  <div className="tool-group fashion-row fashion-color-group">
                    <span className="tool-label">
                      물감 색 {tool === 'eraser' ? <small>· 지우개는 색 없이</small> : <small>· {ARTIST_COLOR_BY_ID[color]?.name ?? ''}</small>}
                    </span>
                    <div className="fashion-palette artist-palette" data-testid="artist-palette">
                      {ARTIST_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`color-dot fashion-color artist-color ${color === c.id && tool !== 'eraser' ? 'on' : ''}`}
                          data-testid={`artist-color-${c.id}`}
                          aria-label={`물감 ${c.name}`}
                          aria-pressed={color === c.id}
                          title={c.name}
                          style={{ background: `radial-gradient(circle at 35% 30%, #ffffff88, ${c.hex} 58%, #00000022)` }}
                          onClick={() => applyColor(c.id)}
                        >
                          {color === c.id && tool !== 'eraser' ? <Icon name="check" size={13} strokeWidth={2.6} /> : null}
                        </button>
                      ))}
                      <span className="fashion-sep" aria-hidden="true" />
                      <span className="fashion-sub-label">굵기</span>
                      {ARTIST_BRUSHES.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`tool-chip size-chip ${brushId === b.id ? 'on' : ''}`}
                          data-testid={`artist-brush-${b.id}`}
                          aria-label={b.name}
                          aria-pressed={brushId === b.id}
                          title={b.name}
                          onClick={() => {
                            setBrushId(b.id);
                            sound.play('snap');
                          }}
                        >
                          <span className="size-dot" style={{ width: Math.round(6 + b.size * 80), height: Math.round(6 + b.size * 80) }} />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
                  )}
                </>
              )}

              {step === 3 && (
                <>
                  {medium !== 'pottery' && (
                  <div className="tool-group fashion-row artist-row-full">
                    <span className="tool-label">{medium === 'wood' ? '3단계 · 조각을 담을 액자' : '3단계 · 어울리는 액자'}</span>
                    <HScroll className="fashion-tool-row" testId="artist-frame-row">
                      {ARTIST_FRAMES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`tool-chip artist-frame-chip ${frame === f.id ? 'on' : ''}`}
                          data-testid={`artist-frame-${f.id}`}
                          aria-pressed={frame === f.id}
                          title={f.hint}
                          onClick={() => {
                            setFrame(f.id);
                            sound.play('select');
                          }}
                        >
                          {frame === f.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <span className={`artist-frame-swatch artist-frame-swatch-${f.id}`} aria-hidden="true" />
                          {f.name}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                  )}
                  {medium === 'pottery' && (
                    <>
                      <div className="tool-group fashion-row artist-row-full">
                        <span className="tool-label">
                          3단계 · 유약 색 <small>· {ARTIST_GLAZES.find((g) => g.id === pottery.glaze)?.name}</small>
                        </span>
                        <HScroll className="fashion-tool-row" testId="artist-glaze-row">
                          {ARTIST_GLAZES.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              className={`tool-chip artist-glaze-chip ${pottery.glaze === g.id ? 'on' : ''}`}
                              data-testid={`artist-glaze-${g.id}`}
                              aria-pressed={pottery.glaze === g.id}
                              onClick={() => {
                                setPottery((p) => ({ ...p, glaze: g.id }));
                                sound.play('select');
                              }}
                            >
                              {pottery.glaze === g.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              <span className="artist-tone-dot" aria-hidden="true" style={{ background: g.mid }} /> {g.name.replace(' 유약', '')}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                      <div className="tool-group fashion-row artist-row-full">
                        <span className="tool-label">문양</span>
                        <HScroll className="fashion-tool-row" testId="artist-pottery-pattern-row">
                          {ARTIST_POTTERY_PATTERNS.map((pt) => (
                            <button
                              key={pt.id}
                              type="button"
                              className={`tool-chip artist-pottery-pattern-chip ${pottery.pattern === pt.id ? 'on' : ''}`}
                              data-testid={`artist-pottery-pattern-${pt.id}`}
                              aria-pressed={pottery.pattern === pt.id}
                              onClick={() => {
                                setPottery((p) => ({ ...p, pattern: pt.id }));
                                sound.play('stamp');
                              }}
                            >
                              {pottery.pattern === pt.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                              {pt.name}
                            </button>
                          ))}
                        </HScroll>
                      </div>
                    </>
                  )}
                  <div className="tool-group fashion-row artist-row-full">
                    <span className="tool-label">화가 사인 도장</span>
                    <HScroll className="fashion-tool-row artist-seal-row" testId="artist-seal-row">
                      {ARTIST_SEALS.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`tool-chip artist-seal-chip ${seal === s.id ? 'on' : ''}`}
                          data-testid={`artist-seal-${s.id}`}
                          aria-pressed={seal === s.id}
                          title={s.hint}
                          onClick={() => {
                            setSeal(s.id);
                            sound.play('stamp');
                          }}
                        >
                          {seal === s.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <Icon name={s.id === 'heart' ? 'heart' : s.id === 'star' ? 'star' : s.id === 'flower' ? 'flower' : 'paw'} size={15} /> {s.name.replace(' 도장', '')}
                        </button>
                      ))}
                      <span className="fashion-sep" aria-hidden="true" />
                      <span className="fashion-sub-label">도장 색</span>
                      {ARTIST_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`color-dot fashion-color artist-color artist-seal-color ${sealColor === c.id ? 'on' : ''}`}
                          data-testid={`artist-seal-color-${c.id}`}
                          aria-label={`도장 색 ${c.name}`}
                          aria-pressed={sealColor === c.id}
                          title={c.name}
                          style={{ background: `radial-gradient(circle at 35% 30%, #ffffff88, ${c.hex} 58%, #00000022)` }}
                          onClick={() => {
                            setSealColor(c.id);
                            if (!seal) setSeal('heart');
                            sound.play('snap');
                          }}
                        >
                          {sealColor === c.id ? <Icon name="check" size={13} strokeWidth={2.6} /> : null}
                        </button>
                      ))}
                    </HScroll>
                  </div>
                </>
              )}

            </div>

            <div className="tool-actions fashion-actions artist-actions">
              <button
                className="btn btn-ghost btn-sm"
                data-testid="artist-undo-btn"
                disabled={step !== 2 || (medium === 'wood' ? wood.carve.length === 0 && !canRestoreClear : medium === 'pottery' ? false : marks.length === 0 && !canRestoreClear)}
                title={medium === 'pottery' ? '높이·배 불룩함·입 벌림을 함께 처음 모양으로 되돌려요' : canRestoreClear ? '전체 지우기 직전 상태를 통째로 되살려요' : '마지막 작업을 하나 되돌려요'}
                onClick={undo}
              >
                <Icon name="undo" size={14} /> 되돌리기
              </button>
              <button
                className="btn btn-ghost btn-sm"
                data-testid="artist-clear-btn"
                disabled={step !== 2 || (medium === 'wood' ? wood.carve.length === 0 : medium === 'pottery' ? !potteryShapeChanged : marks.length === 0)}
                title={medium === 'pottery' ? '물레 모양(높이·배·입)을 처음 모양으로 초기화해요' : '그린 것을 모두 지워요'}
                onClick={clearAll}
              >
                <Icon name="trash" size={14} /> {medium === 'pottery' ? '모양 초기화' : '전체 지우기'}
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="artist-quick-btn" onClick={quickComplete}>
                <Icon name="sparkle" size={14} /> 빠른 완성
              </button>
              {step === 1 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next" onClick={() => goStep(2)}>
                  다음: {medium === 'paint' ? '그리기' : medium === 'wood' ? '조각하기' : '물레로 빚기'} <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 2 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next-2" onClick={() => goStep(3)}>
                  다음: {medium === 'pottery' ? '유약·문양' : '액자'} <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 3 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-complete-btn" onClick={onComplete}>
                  {medium === 'wood' ? '조각 완성!' : medium === 'pottery' ? '도자기 완성!' : '그림 완성!'} <Icon name="sparkle" size={16} />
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
          title={medium === 'wood' ? '깎은 조각을 모두 지울까요?' : medium === 'pottery' ? '물레 위의 흙을 처음 모양으로 되돌릴까요?' : '그린 물감을 모두 지울까요?'}
          icon="trash"
          onClose={() => setClearConfirm(false)}
          className="confirm-card"
          testId="artist-clear-confirm"
        >
          <p className="modal-text">
            {medium === 'wood'
              ? `지금까지 깎은 조각칼 자국 ${wood.carve.length}개가 모두 사라져요.`
              : medium === 'pottery'
                ? '높이·배 불룩함·입 벌림이 처음 모양으로 돌아가요. 모양·흙·유약·문양은 그대로 남아요.'
                : `지금까지 그린 물감 ${strokeCount + bleedCount}개 · 스탬프 ${stampCount}개 · 지우개 ${erasedStrokeCount}번이 모두 사라져요.`}
          </p>
          <p className="modal-text soft">
            {medium === 'pottery'
              ? '되돌리기는 높이·배 불룩함·입 벌림 세 값을 함께 되돌려요. 초기화 직후에는 [되돌리기] 한 번으로 초기화 전 모양을 통째로 되살릴 수 있어요.'
              : '지우기 직후 [되돌리기]를 한 번 누르면 지우기 전 상태를 통째로 되살릴 수 있어요. 그 전에 하나씩 지우고 싶어도 [되돌리기]를 눌러요.'}
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="artist-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="artist-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 지우기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="그리던 그림을 그만둘까요?"
          icon="brush"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 그린 물감·스탬프·액자가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 그리기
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
        payload={{ ...payload, seal: seal ?? 'heart', sealColor }}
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
          // 저장 완료 창 X → 가게 화면으로 정상 복귀 (뒤에서 이어 그린 데이터가 유실되지 않게)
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
