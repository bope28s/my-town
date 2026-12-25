import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import type {
  FashionBaseId,
  FashionDecoPlacement,
  FashionPatternPlacement,
  FashionStroke,
  FashionWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  BASE_BY_ID,
  DECO_BY_ID,
  FASHION_BASES,
  FASHION_BRUSHES,
  FASHION_COLORS,
  FASHION_DECOS,
  FASHION_LIMITS,
  FASHION_PATTERNS,
  PATTERN_BY_ID,
  evaluateFashionOrder,
  sanitizeFashionPayload,
  suggestFashionTitle,
  toolWhenEnteringBig,
  usedFashionColors,
} from '../data/fashion';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import { FASHION_CANVAS, drawFashionBase, drawFashionDecos, renderFashionLayer } from '../render/fashion';
import { measureFashionEvidence } from '../render/fashionCoverage';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Tool = 'brush' | 'eraser' | 'pattern' | 'deco';

interface FashionDraftData {
  base: FashionBaseId;
  strokes: FashionStroke[];
  patterns: FashionPatternPlacement[];
  decos: FashionDecoPlacement[];
  ops: Array<'stroke' | 'pattern' | 'deco'>;
  tool: Tool;
  color: string;
  brushId: string;
  patternId: string;
  decoId: string;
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

export default function FashionScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'fashion') {
        return sanitizeFashionPayload(w.payload as unknown as FashionWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('fashion', session);
  // 앨범·설정을 잠깐 다녀와도 만들던 옷·붓질·패턴·장식이 그대로 남도록 메모리 초안에서 복원한다
  const [initialDraft] = useState<FashionDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FashionDraftData | undefined) ?? null;
  });
  const [base, setBase] = useState<FashionBaseId>(initialDraft?.base ?? seedWork?.base ?? 'dress');
  const [strokes, setStrokes] = useState<FashionStroke[]>(initialDraft?.strokes ?? seedWork?.strokes ?? []);
  const [patterns, setPatterns] = useState<FashionPatternPlacement[]>(initialDraft?.patterns ?? seedWork?.patterns ?? []);
  const [decos, setDecos] = useState<FashionDecoPlacement[]>(initialDraft?.decos ?? seedWork?.decos ?? []);
  const [ops, setOps] = useState<Array<'stroke' | 'pattern' | 'deco'>>(() =>
    initialDraft?.ops ??
    (seedWork ? [...seedWork.strokes.map(() => 'stroke' as const), ...seedWork.patterns.map(() => 'pattern' as const), ...seedWork.decos.map(() => 'deco' as const)] : []),
  );
  const [tool, setTool] = useState<Tool>(initialDraft?.tool ?? 'brush');
  const [color, setColor] = useState(initialDraft?.color ?? 'pink');
  const [brushId, setBrushId] = useState(initialDraft?.brushId ?? 'medium');
  const [patternId, setPatternId] = useState(initialDraft?.patternId ?? 'dots');
  const [decoId, setDecoId] = useState(initialDraft?.decoId ?? 'ribbon');
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);
  const [big, setBig] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<{ active: boolean; pointerId: number; stroke: FashionStroke | null; lastSound: number }>({
    active: false,
    pointerId: -1,
    stroke: null,
    lastSound: 0,
  });
  const rafRef = useRef<number | null>(null);
  const strokesRef = useRef(strokes);
  const patternsRef = useRef(patterns);
  const decosRef = useRef(decos);
  strokesRef.current = strokes;
  patternsRef.current = patterns;
  decosRef.current = decos;
  const stateRef = useRef({ base, strokes, patterns, decos, tool, color });
  stateRef.current = { base, strokes, patterns, decos, tool, color };
  const payload: FashionWorkPayload = { kind: 'fashion', base, strokes, patterns, decos };
  // 의상 마스크 안에 실제로 남은 색상 픽셀로 조건을 판정한다 (바깥 빈 곳 터치·지우개로 지우기 → 미충족)
  const evidence = useMemo(() => measureFashionEvidence(payload), [base, strokes, patterns, decos]); // eslint-disable-line react-hooks/exhaustive-deps
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('fashion');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_FASHION__?: unknown }).__MT_FASHION__ = {
      getState: () => {
        const s = stateRef.current;
        const payload: FashionWorkPayload = { kind: 'fashion', base: s.base, strokes: s.strokes, patterns: s.patterns, decos: s.decos };
        return {
          base: s.base,
          strokes: s.strokes.length,
          patterns: s.patterns.length,
          decos: s.decos.length,
          colors: usedFashionColors(payload),
          tool: s.tool,
          color: s.color,
          coverage: evidenceRef.current.colorRatio ?? null,
          decoOnCloth: evidenceRef.current.decoOnCloth ?? null,
          evidenceSource: evidenceRef.current.source,
        };
      },
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── 캔버스 다시 그리기 (의상 본 → 마스킹된 드로잉 레이어 → 입체 장식) ──
  const paint = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, FASHION_CANVAS, FASHION_CANVAS);
    drawFashionBase(ctx, base, FASHION_CANVAS);
    const live = liveRef.current;
    const allStrokes = live.active && live.stroke ? [...strokes, live.stroke] : strokes;
    if (allStrokes.length > 0 || patterns.length > 0) {
      const layer = renderFashionLayer(base, allStrokes, patterns, FASHION_CANVAS);
      ctx.drawImage(layer, 0, 0);
    }
    drawFashionDecos(ctx, decos, FASHION_CANVAS);
  };
  const paintRef = useRef(paint);
  paintRef.current = paint;

  useEffect(() => {
    paintRef.current();
  }); // 상태가 바뀔 때마다 다시 그린다

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'fashion', { base, strokes, patterns, decos, ops, tool, color, brushId, patternId, decoId });
  }, [draftKey, saved, base, strokes, patterns, decos, ops, tool, color, brushId, patternId, decoId]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateFashionOrder(conditions, payload, evidence) : [];
  const suggested = suggestFashionTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'fashion');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'fashion');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const brushDef = FASHION_BRUSHES.find((b) => b.id === brushId) ?? FASHION_BRUSHES[1];
  const hasWork =
    base !== (seedWork?.base ?? 'dress') || strokes.length > 0 || patterns.length > 0 || decos.length > 0;
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const commitStrokes = (next: FashionStroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
  };
  const commitPatterns = (next: FashionPatternPlacement[]) => {
    patternsRef.current = next;
    setPatterns(next);
  };
  const commitDecos = (next: FashionDecoPlacement[]) => {
    decosRef.current = next;
    setDecos(next);
  };

  const normFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [clamp01((e.clientX - rect.left) / Math.max(1, rect.width)), clamp01((e.clientY - rect.top) / Math.max(1, rect.height))];
  };

  const schedulePaint = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      paintRef.current();
    });
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    const [nx, ny] = normFromEvent(e);
    if (tool === 'pattern') {
      if (patternsRef.current.length >= FASHION_LIMITS.patterns) {
        setToast('도장이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
        return;
      }
      const pt: FashionPatternPlacement = { id: patternId, x: nx, y: ny, color, size: 0.1 };
      commitPatterns([...patternsRef.current, pt]);
      setOps((o) => [...o, 'pattern']);
      sound.play('stamp');
      return;
    }
    if (tool === 'deco') {
      if (decosRef.current.length >= FASHION_LIMITS.decos) {
        setToast('장식이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
        return;
      }
      const d: FashionDecoPlacement = { id: decoId, x: nx, y: ny, scale: 1, rot: 0 };
      commitDecos([...decosRef.current, d]);
      setOps((o) => [...o, 'deco']);
      sound.play('place');
      return;
    }
    // 붓 / 지우개 — 손가락·마우스 드래그로 실시간 드로잉
    const stroke: FashionStroke = {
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
    if (Math.hypot(nx - last[0], ny - last[1]) < 0.006) return;
    if (pts.length >= FASHION_LIMITS.pointsPerStroke) return;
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
    if (strokesRef.current.length >= FASHION_LIMITS.strokes) {
      setToast('그림이 가득 찼어요! 되돌리기나 전체 지우기로 정리해 봐요.', 'info', 'soft');
      paintRef.current();
      return;
    }
    commitStrokes([...strokesRef.current, st]);
    setOps((o) => [...o, 'stroke']);
    paintRef.current();
  };

  const undo = () => {
    if (ops.length === 0) return;
    const last = ops[ops.length - 1];
    if (last === 'stroke') commitStrokes(strokesRef.current.slice(0, -1));
    else if (last === 'pattern') commitPatterns(patternsRef.current.slice(0, -1));
    else commitDecos(decosRef.current.slice(0, -1));
    setOps(ops.slice(0, -1));
    sound.play('remove');
  };

  const clearAll = () => {
    if (strokes.length === 0 && patterns.length === 0 && decos.length === 0) return;
    // 실수로 다 지우지 않도록 확인 창을 거친다 (그만두면 그대로 유지)
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    commitStrokes([]);
    commitPatterns([]);
    commitDecos([]);
    setOps([]);
    sound.play('remove');
    setToast('그림과 장식을 모두 지웠어요! 되돌리기로 하나씩 되살릴 수도 있어요.', 'info', 'info');
  };

  const onComplete = () => {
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
    if (isFree) {
      setMissing(null);
      setCheckOpen(true);
      return;
    }
    const strokesBefore = strokesRef.current.length;
    const decosBefore = decosRef.current.length;
    let nb = base;
    let ns = strokesRef.current;
    let np = patternsRef.current;
    let nd = decosRef.current;
    for (const c of conditions) {
      const cur: FashionWorkPayload = { kind: 'fashion', base: nb, strokes: ns, patterns: np, decos: nd };
      if (evaluateFashionOrder([c], cur, measureFashionEvidence(cur))[0]?.met) continue;
      if (c.key === 'base') {
        nb = (c.value as FashionBaseId) ?? nb;
      } else if (c.key.startsWith('color:')) {
        const col = c.key.slice('color:'.length);
        const line: FashionStroke = {
          color: col,
          size: 0.05,
          pts: [[0.38, 0.56], [0.5, 0.5], [0.62, 0.56]],
        };
        ns = [...ns, line];
      } else if (c.key.startsWith('deco:')) {
        const id = c.key.slice('deco:'.length);
        nd = [...nd, { id: id in DECO_BY_ID ? id : 'star', x: 0.5, y: 0.52, scale: 1, rot: 0 }];
      }
    }
    setBase(nb);
    commitStrokes(ns);
    commitPatterns(np);
    commitDecos(nd);
    setOps((o) => [
      ...o,
      ...Array.from({ length: Math.max(0, ns.length - strokesBefore) }, () => 'stroke' as const),
      ...Array.from({ length: Math.max(0, nd.length - decosBefore) }, () => 'deco' as const),
    ]);
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const res = isFree ? await saveFreeCreation(title, payload) : await completeOrder(title, payload);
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 작품은 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 만들어 봐요!', 'lock', 'soft');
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
      useGame.getState().setActivityDraft(draftKey, 'fashion', { base, strokes, patterns, decos, ops, tool, color, brushId, patternId, decoId });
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
    setBase('dress');
    commitStrokes([]);
    commitPatterns([]);
    commitDecos([]);
    setOps([]);
    setTool('brush');
    setColor('pink');
    setBrushId('medium');
    setPatternId('dots');
    setDecoId('ribbon');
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
    else await openBaker('order', null, 'fashion');
  };

  return (
    <div className={`screen baker-screen activity-screen fashion-screen ${big ? 'fashion-big' : ''}`} data-testid="fashion-screen" data-tool={tool} data-big={big ? 'true' : 'false'}>
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="fashion-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'hanger'} size={16} /> {isFree ? '자유 창작' : '패션디자이너 주문'}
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
            <button className="btn btn-hud btn-sage" data-testid="fashion-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name={isFree ? 'palette' : 'hanger'} size={26} strokeWidth={1.4} />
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
                  <small>색·무늬·장식·이름 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>옷 모양에 직접 그리고 장식도 올려요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps" aria-label="디자인 순서">
            <span className={`bstep ${strokes.length + patterns.length > 0 ? 'done' : 'now'}`}>
              <b>1</b>그리기
            </span>
            <span className={`bstep ${decos.length > 0 ? 'done' : strokes.length + patterns.length > 0 ? 'now' : ''}`}>
              <b>2</b>장식
            </span>
            <span className={`bstep ${strokes.length + patterns.length + decos.length > 0 ? 'now' : ''}`}>
              <b>3</b>완성
            </span>
          </div>
          {data.works.length >= 200 && (
            <div className="works-limit-pill" data-testid="works-limit-pill">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 새 작품 저장 전에 하나를 정리해요
            </div>
          )}
        </aside>

        <div className="baker-stage-wrap">
          <div className="activity-stage fashion-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-fashion.jpg')})` }}>
            <button
              type="button"
              className="fashion-big-toggle"
              data-testid="fashion-big-toggle"
              aria-pressed={big}
              onClick={() => {
                sound.play('tap');
                const next = !big;
                // 크게 그리기 바에는 붓·지우개만 있다 — 장식/도장 상태로 들어가면 보이는 도구와 드래그 동작이 어긋나므로 붓으로 맞춘다
                if (next) setTool((t) => toolWhenEnteringBig(t));
                setBig(next);
              }}
            >
              <Icon name={big ? 'undo' : 'eye'} size={14} /> {big ? '도구 보이기' : '크게 그리기'}
            </button>
            <div className="fashion-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FASHION_CANVAS}
                height={FASHION_CANVAS}
                className="fashion-canvas"
                data-testid="fashion-canvas"
                data-tool={tool}
                aria-label="옷 위에 그리고 꾸미는 캔버스"
                onPointerDown={onCanvasPointerDown}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onLostPointerCapture={finishStroke}
              />
            </div>
            {/* 도구 안내는 캔버스 바깥(무대 아래 띠)에 둔다 — 옷 밑단을 가리지 않는다 */}
            <span className="fashion-tool-badge" data-testid="fashion-tool-badge">
              {tool === 'brush' ? '붓' : tool === 'eraser' ? '지우개' : tool === 'pattern' ? `${PATTERN_BY_ID[patternId]?.name ?? '도장'}` : `${DECO_BY_ID[decoId]?.name ?? '장식'}`}
              {tool === 'deco' ? ' · 옷을 눌러 올려요' : tool === 'pattern' ? ' · 옷을 눌러 찍어요' : ' · 손가락으로 그려요'}
            </span>
            <div className="fashion-summary" data-testid="fashion-summary">
              {BASE_BY_ID[base]?.name} · 붓질 {strokes.length} · 도장 {patterns.length} · 장식 {decos.length}
            </div>
          </div>

          {big && (
            <div className="fashion-big-bar" data-testid="fashion-big-bar" role="toolbar" aria-label="크게 그리기 간소화 도구">
              <button className={`tool-chip ${tool === 'brush' ? 'on' : ''}`} data-testid="fashion-big-brush" aria-pressed={tool === 'brush'} onClick={() => { setTool('brush'); sound.play('select'); }}>
                <Icon name="palette" size={14} /> 붓
              </button>
              <button className={`tool-chip ${tool === 'eraser' ? 'on' : ''}`} data-testid="fashion-big-eraser" aria-pressed={tool === 'eraser'} onClick={() => { setTool('eraser'); sound.play('select'); }}>
                <Icon name="refresh" size={14} /> 지우개
              </button>
              <span className="fashion-sep" aria-hidden="true" />
              {FASHION_COLORS.map((c) => (
                <button
                  key={c.id}
                  className={`color-dot fashion-color ${color === c.id && tool !== 'eraser' ? 'on' : ''}`}
                  data-testid={`fashion-big-color-${c.id}`}
                  aria-label={`색 ${c.name}`}
                  aria-pressed={color === c.id}
                  title={c.name}
                  style={{ background: `radial-gradient(circle at 35% 30%, #ffffff88, ${c.hex} 58%, #00000022)` }}
                  onClick={() => {
                    setColor(c.id);
                    if (tool === 'eraser') setTool('brush');
                    sound.play('snap');
                  }}
                >
                  {color === c.id && tool !== 'eraser' ? <Icon name="check" size={12} strokeWidth={2.6} /> : null}
                </button>
              ))}
              <span className="fashion-sep" aria-hidden="true" />
              <button className="tool-chip" data-testid="fashion-big-undo" disabled={ops.length === 0} onClick={undo}>
                <Icon name="undo" size={14} /> 되돌리기
              </button>
            </div>
          )}

          <div className="baker-tools activity-tools fashion-tools" data-testid="fashion-tools">
            <div className="activity-tool-scroll fashion-tool-scroll">
              <div className="tool-group fashion-row">
                <span className="tool-label">옷 모양</span>
                <HScroll className="fashion-base-row" testId="fashion-base-row">
                  <div className="shape-row">
                    {FASHION_BASES.map((b) => (
                      <button
                        key={b.id}
                        className={`shape-card pick-card fashion-base-card ${base === b.id ? 'on' : ''}`}
                        data-testid={`fashion-base-${b.id}`}
                        aria-pressed={base === b.id}
                        title={b.hint}
                        onClick={() => {
                          setBase(b.id);
                          sound.play('snap');
                        }}
                      >
                        <span className="pick-thumb">
                          <img src={assetUrl(`fashion/base-${b.id}.png`)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">{b.name}</span>
                        {base === b.id && (
                          <span className="thumb-check" aria-hidden="true">
                            <Icon name="check" size={11} strokeWidth={2.4} />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </HScroll>
              </div>

              <div className="tool-group fashion-row">
                <span className="tool-label">그리기 도구</span>
                <HScroll className="fashion-tool-row" testId="fashion-tool-row">
                  <button className={`tool-chip ${tool === 'brush' ? 'on' : ''}`} data-testid="fashion-tool-brush" aria-pressed={tool === 'brush'} onClick={() => { setTool('brush'); sound.play('select'); }}>
                    {tool === 'brush' && <Icon name="check" size={13} strokeWidth={2.4} />}
                    <Icon name="palette" size={15} /> 붓
                  </button>
                  <button className={`tool-chip ${tool === 'eraser' ? 'on' : ''}`} data-testid="fashion-tool-eraser" aria-pressed={tool === 'eraser'} onClick={() => { setTool('eraser'); sound.play('select'); }}>
                    {tool === 'eraser' && <Icon name="check" size={13} strokeWidth={2.4} />}
                    <Icon name="refresh" size={15} /> 지우개
                  </button>
                  <button className={`tool-chip ${tool === 'pattern' ? 'on' : ''}`} data-testid="fashion-tool-pattern" aria-pressed={tool === 'pattern'} onClick={() => { setTool('pattern'); sound.play('select'); }}>
                    {tool === 'pattern' && <Icon name="check" size={13} strokeWidth={2.4} />}
                    <Icon name="stars" size={15} /> 패턴 도장
                  </button>
                  <button className={`tool-chip ${tool === 'deco' ? 'on' : ''}`} data-testid="fashion-tool-deco" aria-pressed={tool === 'deco'} onClick={() => { setTool('deco'); sound.play('select'); }}>
                    {tool === 'deco' && <Icon name="check" size={13} strokeWidth={2.4} />}
                    <Icon name="gift" size={15} /> 입체 장식
                  </button>
                  {tool === 'pattern' && (
                    <>
                      <span className="fashion-sep" aria-hidden="true" />
                      <span className="fashion-sub-label">무늬</span>
                      {FASHION_PATTERNS.map((p) => (
                        <button
                          key={p.id}
                          className={`tool-chip ${patternId === p.id ? 'on' : ''}`}
                          data-testid={`fashion-pattern-${p.id}`}
                          aria-pressed={patternId === p.id}
                          title={p.hint}
                          onClick={() => {
                            setPatternId(p.id);
                            sound.play('select');
                          }}
                        >
                          {patternId === p.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                          {p.name}
                        </button>
                      ))}
                    </>
                  )}
                  {tool === 'deco' && (
                    <>
                      <span className="fashion-sep" aria-hidden="true" />
                      <span className="fashion-sub-label">장식</span>
                      {FASHION_DECOS.map((d) => (
                        <button
                          key={d.id}
                          className={`shape-card pick-card deco-card ${decoId === d.id ? 'on' : ''}`}
                          data-testid={`fashion-deco-${d.id}`}
                          aria-pressed={decoId === d.id}
                          title={d.hint}
                          onClick={() => {
                            setDecoId(d.id);
                            sound.play('select');
                          }}
                        >
                          <span className="pick-thumb">
                            <img src={assetUrl(`fashion/deco-${d.id}.png`)} alt="" draggable={false} />
                          </span>
                          <span className="shape-name">{d.name}</span>
                          {decoId === d.id && (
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

              {/* 색깔 · 붓 굵기 — 좁은 화면에서도 스크롤 없이 한눈에 보이게 별도 줄로 분리 */}
              {tool !== 'deco' && (
                <div className="tool-group fashion-row fashion-color-group">
                  <span className="tool-label">
                    색깔 {tool === 'eraser' ? <small>· 지우개는 색 없이</small> : <small>· {FASHION_COLORS.find((c) => c.id === color)?.name ?? ''}</small>}
                  </span>
                  <div className="fashion-palette" data-testid="fashion-palette">
                    {FASHION_COLORS.map((c) => (
                      <button
                        key={c.id}
                        className={`color-dot fashion-color ${color === c.id && tool !== 'eraser' ? 'on' : ''}`}
                        data-testid={`fashion-color-${c.id}`}
                        aria-label={`색 ${c.name}`}
                        aria-pressed={color === c.id}
                        title={c.name}
                        style={{ background: `radial-gradient(circle at 35% 30%, #ffffff88, ${c.hex} 58%, #00000022)` }}
                        onClick={() => {
                          setColor(c.id);
                          if (tool === 'eraser') setTool('brush');
                          sound.play('snap');
                        }}
                      >
                        {color === c.id && tool !== 'eraser' ? <Icon name="check" size={13} strokeWidth={2.6} /> : null}
                      </button>
                    ))}
                    <span className="fashion-sep" aria-hidden="true" />
                    <span className="fashion-sub-label">굵기</span>
                    {FASHION_BRUSHES.map((b) => (
                      <button
                        key={b.id}
                        className={`tool-chip size-chip ${brushId === b.id && tool !== 'eraser' ? 'on' : ''}`}
                        data-testid={`fashion-size-${b.id}`}
                        aria-label={`${b.name}`}
                        aria-pressed={brushId === b.id}
                        title={b.name}
                        onClick={() => {
                          setBrushId(b.id);
                          if (tool === 'pattern') setTool('brush');
                          sound.play('snap');
                        }}
                      >
                        <span className="size-dot" style={{ width: 6 + b.size * 120, height: 6 + b.size * 120 }} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="tool-actions fashion-actions">
              <button className="btn btn-ghost btn-sm" data-testid="fashion-undo-btn" disabled={ops.length === 0} onClick={undo}>
                <Icon name="undo" size={14} /> 되돌리기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="fashion-clear-btn" disabled={strokes.length + patterns.length + decos.length === 0} onClick={clearAll}>
                <Icon name="trash" size={14} /> 전체 지우기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="fashion-quick-btn" onClick={quickComplete}>
                <Icon name="sparkle" size={14} /> 빠른 완성
              </button>
              <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="fashion-complete-btn" onClick={onComplete}>
                {isFree ? '작품 완성!' : '의상 완성!'} <Icon name="sparkle" size={16} />
              </button>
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
          title="그림과 장식을 모두 지울까요?"
          icon="trash"
          onClose={() => setClearConfirm(false)}
          className="confirm-card"
          testId="fashion-clear-confirm"
        >
          <p className="modal-text">
            지금까지 그린 붓질 {strokes.length}개 · 도장 {patterns.length}개 · 장식 {decos.length}개가 모두 사라져요.
          </p>
          <p className="modal-text soft">하나씩 지우고 싶으면 [되돌리기]를 눌러요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="fashion-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="fashion-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 지우기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="만들던 옷을 그만둘까요?"
          icon="hanger"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 그린 붓질·패턴·장식이 사라져요.</p>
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
        jobId="fashion"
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
          // 저장 완료 창 X → 가게 화면으로 정상 복귀 (뒤에서 이어 그린 데이터가 유실되지 않게)
          setCheckOpen(false);
          leaveBaker();
        }}
        onRework={() => {
          const wid = reward?.workId;
          if (wid) void openBaker('free', wid, 'fashion');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="반짝 부티크"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}
