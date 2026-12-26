import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
import type {
  ArtistFrameId,
  ArtistMark,
  ArtistRatioId,
  ArtistSealId,
  ArtistStampMark,
  ArtistStrokeMark,
  ArtistTopicId,
  ArtistWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  ARTIST_BRUSHES,
  ARTIST_COLORS,
  ARTIST_COLOR_BY_ID,
  ARTIST_FRAMES,
  ARTIST_LIMITS,
  ARTIST_RATIOS,
  ARTIST_SEALS,
  ARTIST_STAMPS,
  ARTIST_TOPICS,
  BRUSH_BY_ID,
  FRAME_BY_ID,
  RATIO_BY_ID,
  SEAL_BY_ID,
  STAMP_BY_ID,
  TOPIC_BY_ID,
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
  ARTIST_FRAME_RATIO,
  artistCanvasSize,
  drawArtistFrameRing,
  drawArtistSealInPaper,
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<{ active: boolean; pointerId: number; stroke: ArtistStrokeMark | null; lastSound: number }>({
    active: false,
    pointerId: -1,
    stroke: null,
    lastSound: 0,
  });
  const rafRef = useRef<number | null>(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const stateRef = useRef({ step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId });
  stateRef.current = { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId };

  const payload: ArtistWorkPayload = {
    kind: 'artist',
    topic,
    ratio,
    marks,
    frame,
    seal,
    ...(seal ? { sealColor } : {}),
  };
  const cs = artistCanvasSize(ratio);
  // 물감 레이어(획·번짐)에 실제로 남은 색 픽셀 비율로 조건을 판정한다 (지우개로 지우면 줄어든다)
  const evidence = useMemo(() => measureArtistEvidence(payload), [topic, ratio, marks, frame, seal, sealColor]); // eslint-disable-line react-hooks/exhaustive-deps
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('artist');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_ARTIST__?: unknown }).__MT_ARTIST__ = {
      getState: () => {
        const s = stateRef.current;
        const p: ArtistWorkPayload = { kind: 'artist', topic: s.topic, ratio: s.ratio, marks: s.marks, frame: s.frame, seal: s.seal, ...(s.seal ? { sealColor: s.sealColor } : {}) };
        return {
          step: s.step,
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
          coverage: evidenceRef.current.colorRatio ?? null,
          evidenceSource: evidenceRef.current.source,
        };
      },
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── 캔버스 다시 그리기 (도화지 → 밑그림 가이드 → 물감 레이어 → 사인 도장 → 액자) ──
  const paint = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cs.w;
    const H = cs.h;
    ctx.clearRect(0, 0, W, H);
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
    useGame.getState().setActivityDraft(draftKey, 'artist', { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId });
  }, [draftKey, saved, step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId]);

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
  const hasWork = marks.length > 0 || seal !== null;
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
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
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
    const live = liveRef.current;
    if (!live.active || !live.stroke || live.pointerId !== e.pointerId) return;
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
    const live = liveRef.current;
    if (!live.active || live.pointerId !== e.pointerId) return;
    live.active = false;
    const st = live.stroke;
    live.stroke = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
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

  const undo = () => {
    if (marks.length === 0) return;
    commitMarks(marksRef.current.slice(0, -1));
    sound.play('remove');
  };

  const clearAll = () => {
    if (marks.length === 0) return;
    // 실수로 다 지우지 않도록 확인 창을 거친다 (그만두면 그대로 유지)
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    commitMarks([]);
    sound.play('remove');
    setToast('그린 물감과 스탬프를 모두 지웠어요! 되돌리기로 하나씩 되살릴 수도 있어요.', 'info', 'info');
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
      if (!seal) setSeal('heart');
      setMissing(null);
      setCheckOpen(true);
      return;
    }
    let nt = topic;
    let nr = ratio;
    let nf = frame;
    let ns = seal;
    let nsc = sealColor;
    let nm = [...marksRef.current];
    for (const c of conditions) {
      const cur: ArtistWorkPayload = { kind: 'artist', topic: nt, ratio: nr, marks: nm, frame: nf, seal: ns, ...(ns ? { sealColor: nsc } : {}) };
      if (evaluateArtistCondition(c, cur, measureArtistEvidence(cur))) continue;
      if (c.key === 'topic') {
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
    if (!ns && step === 3) ns = 'heart';
    setTopic(nt);
    setRatio(nr);
    setFrame(nf);
    if (ns) setSeal(ns);
    if (nsc) setSealColor(nsc);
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
    const outPayload: ArtistWorkPayload = { kind: 'artist', topic, ratio, marks, frame, seal: finalSeal, sealColor };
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
      useGame.getState().setActivityDraft(draftKey, 'artist', { step, topic, ratio, marks, frame, seal, sealColor, tool, color, brushId, stampId });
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
    setTopic('landscape');
    setRatio('wide');
    commitMarks([]);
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
                className="artist-canvas"
                data-testid="artist-canvas"
                data-tool={tool}
                data-step={step}
                aria-label="물감으로 그림을 그리는 캔버스"
                onPointerDown={onCanvasPointerDown}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onLostPointerCapture={finishStroke}
              />
            </div>
            <span className="fashion-tool-badge artist-tool-badge" data-testid="artist-tool-badge">
              {step === 1
                ? '1단계 · 밑그림과 캔버스 모양을 골라요'
                : step === 3
                  ? '3단계 · 액자와 사인 도장을 골라요'
                  : tool === 'brush'
                    ? `${brushDef.name} · 손가락으로 그려요`
                    : tool === 'eraser'
                      ? '지우개 · 문지르면 지워져요'
                      : tool === 'bleed'
                        ? '물감 번짐 · 캔버스를 눌러 번지게 해요'
                        : `${STAMP_BY_ID[stampId]?.name ?? '스탬프'} · 캔버스를 눌러 찍어요`}
            </span>
            <div className="fashion-summary artist-summary" data-testid="artist-summary">
              {TOPIC_BY_ID[topic]?.name} · {RATIO_BY_ID[ratio]?.name} · 물감 {strokeCount + bleedCount} · 스탬프 {stampCount}
            </div>
          </div>

          <div className="baker-tools activity-tools fashion-tools artist-tools" data-testid="artist-tools">
            <div className="activity-tool-scroll artist-tool-scroll">
              {step === 1 && (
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

              {step === 2 && (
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

              {step === 3 && (
                <>
                  <div className="tool-group fashion-row artist-row-full">
                    <span className="tool-label">3단계 · 어울리는 액자</span>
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
              <button className="btn btn-ghost btn-sm" data-testid="artist-undo-btn" disabled={marks.length === 0 || step !== 2} onClick={undo}>
                <Icon name="undo" size={14} /> 되돌리기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="artist-clear-btn" disabled={marks.length === 0 || step !== 2} onClick={clearAll}>
                <Icon name="trash" size={14} /> 전체 지우기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="artist-quick-btn" onClick={quickComplete}>
                <Icon name="sparkle" size={14} /> 빠른 완성
              </button>
              {step === 1 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next" onClick={() => goStep(2)}>
                  다음: 그리기 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 2 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-step-next-2" onClick={() => goStep(3)}>
                  다음: 액자 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 3 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="artist-complete-btn" onClick={onComplete}>
                  {isFree ? '그림 완성!' : '그림 완성!'} <Icon name="sparkle" size={16} />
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
          title="그린 물감을 모두 지울까요?"
          icon="trash"
          onClose={() => setClearConfirm(false)}
          className="confirm-card"
          testId="artist-clear-confirm"
        >
          <p className="modal-text">
            지금까지 그린 물감 {strokeCount + bleedCount}개 · 스탬프 {stampCount}개 · 지우개 {erasedStrokeCount}번이 모두 사라져요.
          </p>
          <p className="modal-text soft">하나씩 지우고 싶으면 [되돌리기]를 눌러요.</p>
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
