import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeBakerDraft } from '../domain/activityDrafts';
import CakeStage from '../components/CakeStage';
import { Modal } from '../components/common';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import { Icon, bakeLevelIcon, conditionIcon } from '../components/Icon';
import type {
  BakerWorkPayload,
  BakeLevel,
  CakeCreamId,
  CakeFillingId,
  CakeIcingId,
  CakeIcingStyleId,
  CakeLayer,
  CakeSpongeId,
  DishShapeId,
  OrderCheck,
  OvenHeatId,
  RewardResult,
} from '../domain/types';
import {
  BAKE_LEVELS,
  CAKE_CREAMS,
  CAKE_FILLINGS,
  CAKE_ICINGS,
  CAKE_ICING_STYLES,
  CAKE_SPONGES,
  DISH_COLORS,
  DISH_SHAPES,
  FILLING_BY_ID,
  ICING_BY_ID,
  OVEN_HEATS,
  OVEN_METER_MAX,
  OVEN_ZONES,
  TOPPINGS,
  TOPPING_BY_ID,
  allConditionsMet,
  bakeLevelFromMeters,
  cakeSurprise,
  defaultCakePayload,
  evaluateBakerOrder,
  normalizeFillings,
  normalizeLayers,
  ovenStatusHint,
  sanitizePayloadToppings,
  stepOven,
  suggestWorkTitle,
} from '../data/baker';
import { getDishCanvas } from '../render/cake';
import { getShopName } from '../domain/logic';
import {
  BAKER_BUILD_TABS,
  BAKER_DECO_TABS,
  bakerNextBlockReason,
  orderChipText,
  visibleTab,
  type BakerBuildTab,
  type BakerDecoTab,
} from '../domain/v2';
import { sound } from '../audio/sound';

const dishThumbCache = new Map<string, string>();
function dishThumb(shape: DishShapeId, color: string): string {
  const key = `${shape}|${color}`;
  let url = dishThumbCache.get(key);
  if (!url) {
    url = getDishCanvas(shape, color, 128).toDataURL('image/png');
    dishThumbCache.set(key, url);
  }
  return url;
}

type CakeStep = 1 | 2 | 3;
type OvenPhase = 'build' | 'oven' | 'baked';

interface BakerDraftData {
  [key: string]: unknown;
  step: CakeStep;
  phase: OvenPhase;
  layers: CakeLayer[];
  selectedLayer: number;
  fillings: CakeFillingId[];
  bake: BakeLevel;
  inner: number;
  outer: number;
  heat: OvenHeatId;
  steamed: boolean;
  icing: CakeIcingId;
  icingStyle: CakeIcingStyleId;
  toppings: BakerWorkPayload['toppings'];
  dishShape: DishShapeId;
  dishColor: string;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 (앨범에 다녀와도 제목이 사라지지 않게) */
  workName?: string;
}

const MAX_TOPPINGS = 8;
const STEP_LABELS: Array<{ id: CakeStep; label: string; short: string }> = [
  { id: 1, label: '층·굽기', short: '쌓기' },
  { id: 2, label: '꾸미기', short: '꾸미기' },
  { id: 3, label: '단면 컷', short: '자르기' },
];

export default function BakerScreen() {
  const data = useGame((s) => s.data);
  const baker = useGame((s) => s.baker);
  const mission = useMemo(
    () => (baker?.missionId ? data?.missions.find((m) => m.id === baker.missionId) ?? null : null),
    [data, baker],
  );
  const ensureBakerMission = useGame((s) => s.ensureBakerMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const setToast = useGame((s) => s.setToast);
  const markTutorial = useGame((s) => s.markTutorial);

  const seedWork = useMemo(() => {
    if (baker?.mode === 'free' && baker.seedWorkId && data) {
      const w = data.works.find((x) => x.id === baker.seedWorkId);
      if (w && (w.payload as { kind?: string }).kind === 'baker') return w.payload as unknown as BakerWorkPayload;
    }
    return null;
  }, [baker, data]);

  const isFree = baker?.mode === 'free';
  const draftKey = activityDraftKey('baker', baker);
  const [initialDraft] = useState<BakerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as BakerDraftData | undefined) ?? null;
  });

  // ── 상태 초기값 (초안 → 복사한 작품 → 새 케이크 순) ──
  const def = defaultCakePayload();
  const [step, setStep] = useState<CakeStep>(initialDraft?.step ?? (seedWork ? 2 : 1));
  const [phase, setPhase] = useState<OvenPhase>(initialDraft?.phase ?? (seedWork ? 'baked' : 'build'));
  const [layers, setLayers] = useState<CakeLayer[]>(
    initialDraft?.layers ?? (seedWork ? normalizeLayers(seedWork.layers) : def.layers),
  );
  const [selectedLayer, setSelectedLayer] = useState(initialDraft?.selectedLayer ?? 0);
  const [fillings, setFillings] = useState<CakeFillingId[]>(
    initialDraft?.fillings ?? (seedWork ? normalizeFillings(seedWork.fillings) : []),
  );
  const [bake, setBake] = useState<BakeLevel>(initialDraft?.bake ?? seedWork?.bake ?? 'perfect');
  const [inner, setInner] = useState(initialDraft?.inner ?? seedWork?.bakeMeter ?? 0.78);
  const [outer, setOuter] = useState(initialDraft?.outer ?? seedWork?.outerMeter ?? 0.78);
  const [heat, setHeat] = useState<OvenHeatId>(initialDraft?.heat ?? seedWork?.heat ?? 'mid');
  const [steamed, setSteamed] = useState(initialDraft?.steamed ?? seedWork?.steamed ?? false);
  const [icing, setIcing] = useState<CakeIcingId>(initialDraft?.icing ?? seedWork?.icing ?? 'milk');
  const [icingStyle, setIcingStyle] = useState<CakeIcingStyleId>(initialDraft?.icingStyle ?? seedWork?.icingStyle ?? 'smooth');
  const [toppings, setToppings] = useState<BakerWorkPayload['toppings']>(
    initialDraft?.toppings ?? (seedWork?.toppings ? sanitizePayloadToppings(seedWork.toppings) : []),
  );
  const [dishShape, setDishShape] = useState<DishShapeId>(initialDraft?.dishShape ?? (seedWork?.dish?.shape as DishShapeId) ?? 'round');
  const [dishColor, setDishColor] = useState(initialDraft?.dishColor ?? seedWork?.dish?.color ?? 'cream');

  const [tapTopping, setTapTopping] = useState<string | null>(null);
  const [cutKey, setCutKey] = useState(0);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  // ── v2.0 작업대 정리: 한 번에 한 도구 그룹만 펼치고, 편집은 되돌리기로 되돌린다 ──
  const [buildTab, setBuildTab] = useState<BakerBuildTab>('tier');
  const [decoTab, setDecoTab] = useState<BakerDecoTab>('filling');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  type UndoSnap = {
    layers: CakeLayer[]; selectedLayer: number; fillings: CakeFillingId[]; icing: CakeIcingId;
    icingStyle: CakeIcingStyleId; toppings: BakerWorkPayload['toppings']; dishShape: DishShapeId; dishColor: string; heat: OvenHeatId;
  };
  const [undoStack, setUndoStack] = useState<UndoSnap[]>([]);
  const pushUndo = () => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        layers: layers.map((l) => ({ ...l })), selectedLayer, fillings: [...fillings], icing, icingStyle,
        toppings: toppings.map((t) => ({ ...t })), dishShape, dishColor, heat,
      },
    ]);
  };
  const undoLast = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setLayers(last.layers.map((l) => ({ ...l })));
    setSelectedLayer(last.selectedLayer);
    setFillings([...last.fillings]);
    setIcing(last.icing);
    setIcingStyle(last.icingStyle);
    setToppings(last.toppings.map((t) => ({ ...t })));
    setDishShape(last.dishShape);
    setDishColor(last.dishColor);
    setHeat(last.heat);
    ovenRef.current.heat = last.heat;
    setMissing(null);
    setUndoStack((prev) => prev.slice(0, -1));
    sound.play('page');
  };

  // 오븐 루프 — 최신 값을 ref 로 읽어 rAF 안에서 안전하게 진행시킨다
  const ovenRef = useRef({ inner, outer, heat, steamed, layers, running: false, last: 0 });
  ovenRef.current.inner = inner;
  ovenRef.current.outer = outer;
  ovenRef.current.heat = heat;
  ovenRef.current.steamed = steamed;
  ovenRef.current.layers = layers;
  const rafRef = useRef<number | null>(null);
  const steamRef = useRef(steamed);
  steamRef.current = steamed;

  useEffect(() => {
    if (baker?.mode === 'order' && !mission) void ensureBakerMission();
  }, [baker, mission, ensureBakerMission]);

  useEffect(() => {
    if (seedWork) markTutorial('baker-guided');
  }, [seedWork, markTutorial]);

  // 테스트·검증용 상태 훅
  useEffect(() => {
    (window as unknown as { __MT_BAKER__?: unknown }).__MT_BAKER__ = {
      getState: () => ({
        step: stateRef.current.step,
        phase: stateRef.current.phase,
        layers: stateRef.current.layers,
        fillings: stateRef.current.fillings,
        bake: stateRef.current.bake,
        inner: stateRef.current.inner,
        outer: stateRef.current.outer,
        heat: stateRef.current.heat,
        steamed: stateRef.current.steamed,
        icing: stateRef.current.icing,
        icingStyle: stateRef.current.icingStyle,
        toppings: stateRef.current.toppings.length,
        selectedLayer: stateRef.current.selectedLayer,
        tapTopping: stateRef.current.tapTopping,
      }),
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const stateRef = useRef({ step, phase, layers, fillings, bake, inner, outer, heat, steamed, icing, icingStyle, toppings, selectedLayer, tapTopping });
  stateRef.current = { step, phase, layers, fillings, bake, inner, outer, heat, steamed, icing, icingStyle, toppings, selectedLayer, tapTopping };

  // 작업 초안 저장 (완료·저장된 작품은 제외) — 입력해 둔 작품 제목도 함께 저장해 앨범에 다녀와도 남는다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: BakerDraftData = serializeBakerDraft({
      step, phase, layers, selectedLayer, fillings, bake, inner, outer, heat, steamed, icing, icingStyle, toppings, dishShape, dishColor, workName,
    });
    useGame.getState().setActivityDraft(draftKey, 'baker', d);
  }, [draftKey, saved, step, phase, layers, selectedLayer, fillings, bake, inner, outer, heat, steamed, icing, icingStyle, toppings, dishShape, dishColor, workName]);

  if (!data || !baker) return null;

  const surprise = cakeSurprise({ ...def, layers, fillings, bake, bakeMeter: inner, outerMeter: outer, heat, steamed, icing, icingStyle, toppings, dish: { shape: dishShape, color: dishColor } });
  const payload: BakerWorkPayload = {
    kind: 'baker',
    layers,
    fillings,
    bake,
    bakeMeter: Math.round(inner * 1000) / 1000,
    outerMeter: Math.round(outer * 1000) / 1000,
    heat,
    steamed,
    icing,
    icingStyle,
    toppings,
    dish: { shape: dishShape, color: dishColor },
    surpriseId: surprise.id,
  };
  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateBakerOrder(conditions, payload) : [];
  const allMet = checks.length === 0 || allConditionsMet(checks);
  const suggested = suggestWorkTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;

  // ── 층 편집 ──
  const changeLayerCount = (n: number) => {
    if (n === layers.length) return;
    pushUndo();
    if (n > layers.length) {
      const added: CakeLayer[] = [];
      for (let i = layers.length; i < n; i++) added.push({ sponge: 'vanilla', cream: 'milk' });
      setLayers([...layers, ...added]);
    } else {
      setLayers(layers.slice(0, n));
    }
    setSelectedLayer((cur) => Math.max(0, Math.min(n - 1, cur)));
    sound.play('snap');
  };
  const patchLayer = (idx: number, patch: Partial<CakeLayer>) => {
    setLayers((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };
  const pickSponge = (id: CakeSpongeId) => {
    pushUndo();
    patchLayer(selectedLayer, { sponge: id });
    sound.play('snap');
  };
  const pickCream = (id: CakeCreamId) => {
    pushUndo();
    patchLayer(selectedLayer, { cream: id });
    sound.play('snap');
  };

  // ── 오븐 ──
  const cancelOven = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    ovenRef.current.running = false;
  };
  const startOven = () => {
    cancelOven();
    setPhase('oven');
    ovenRef.current.inner = inner;
    ovenRef.current.outer = outer;
    ovenRef.current.running = true;
    ovenRef.current.last = performance.now();
    sound.play('ovenStart');
    const loop = (now: number) => {
      const o = ovenRef.current;
      if (!o.running) return;
      const dt = Math.min(0.12, Math.max(0, (now - o.last) / 1000));
      o.last = now;
      const next = stepOven({ inner: o.inner, outer: o.outer }, dt, o.heat, o.layers.length, o.steamed);
      o.inner = next.inner;
      o.outer = next.outer;
      setInner(Math.round(next.inner * 1000) / 1000);
      setOuter(Math.round(next.outer * 1000) / 1000);
      if (next.inner >= OVEN_METER_MAX && next.outer >= OVEN_METER_MAX) {
        cancelOven();
        return;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };
  const stopOven = () => {
    cancelOven();
    const lvl = bakeLevelFromMeters(inner, outer);
    setBake(lvl);
    setPhase('baked');
    sound.play(lvl === 'burnt' ? 'softError' : 'ovenDone');
  };
  const retryOven = () => {
    setInner(0);
    setOuter(0);
    setSteamed(false);
    setBake('perfect');
    ovenRef.current.inner = 0;
    ovenRef.current.outer = 0;
    startOven();
  };
  const sprinkleSteam = () => {
    if (steamed) return;
    setSteamed(true);
    ovenRef.current.steamed = true;
    sound.play('sparkle');
  };
  const chooseHeat = (id: OvenHeatId) => {
    if (id === heat) return;
    pushUndo();
    setHeat(id);
    ovenRef.current.heat = id;
    sound.play('tap');
  };

  useEffect(() => {
    if (phase === 'oven' && !ovenRef.current.running) {
      // 초안에서 오븐 단계로 돌아온 경우 이어서 굽는다
      startOven();
    }
    return () => cancelOven();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 2단계: 속재료·아이싱·토핑 ──
  const toggleFilling = (id: CakeFillingId) => {
    if (fillings.includes(id)) {
      pushUndo();
      setFillings(fillings.filter((x) => x !== id));
      sound.play('remove');
      return;
    }
    if (fillings.length >= 2) {
      sound.play('softError');
      setToast('속재료는 두 가지까지! 하나를 빼고 넣어 봐요.', 'info', 'soft');
      return;
    }
    pushUndo();
    setFillings([...fillings, id]);
    sound.play('pop');
  };
  const placeToppingAt = (nx: number, ny: number, inside: boolean) => {
    if (!tapTopping) return;
    if (!inside) {
      sound.play('softError');
      setToast('케이크 윗면 안쪽을 눌러 주세요!', 'info', 'soft');
      return;
    }
    if (toppings.length >= MAX_TOPPINGS) {
      sound.play('softError');
      setToast('토핑이 가득 찼어요! 마지막 토핑을 빼고 올려요.', 'info', 'soft');
      return;
    }
    if (!TOPPING_BY_ID[tapTopping]) return;
    pushUndo();
    setToppings([
      ...toppings,
      { id: tapTopping, x: Math.max(-0.95, Math.min(0.95, nx)), y: Math.max(-0.95, Math.min(0.95, ny)), rot: (Math.random() - 0.5) * 0.2, scale: 1 },
    ]);
    sound.play('pop');
  };
  const removeLastTopping = () => {
    if (toppings.length === 0) return;
    pushUndo();
    setToppings(toppings.slice(0, -1));
    sound.play('remove');
  };

  // ── 단계 이동 ──
  const goOven = () => {
    sound.play('whoosh');
    setInner(0);
    setOuter(0);
    setSteamed(false);
    setMissing(null);
    startOven();
  };
  const goDecorate = () => {
    cancelOven();
    sound.play('page');
    setMissing(null);
    setStep(2);
  };
  const goCut = () => {
    cancelOven();
    sound.play('page');
    setStep(3);
    setCutKey((k) => k + 1);
  };
  const backToStep1 = () => {
    setStep(1);
    setOuter(0);
    setInner(0);
    setPhase('build');
    setBake('perfect');
    setSteamed(false);
    sound.play('page');
  };
  const backToStep2 = () => {
    setStep(2);
    setMissing(null);
    sound.play('page');
  };

  // ── 완성 · 저장 ──
  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateBakerOrder(conditions, payload);
      if (!allConditionsMet(cks)) {
        sound.play('softError');
        setMissing(cks.filter((c) => !c.met));
        return;
      }
    }
    setMissing(null);
    sound.play('page');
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
      sound.play('softError');
      setSaved(false);
      setReward(null);
      setCheckOpen(false);
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 작품은 저장되지 않았어요.', 'info', 'soft');
    } else if (res.reason === 'works_limit') {
      sound.play('softError');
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

  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    if (draftKey) {
      // 일반 임시 저장과 같은 직렬화 함수 — 제목(workName)까지 그대로 보존한다
      const d: BakerDraftData = serializeBakerDraft({
        step, phase, layers, selectedLayer, fillings, bake, inner, outer, heat, steamed, icing, icingStyle, toppings, dishShape, dishColor, workName,
      });
      useGame.getState().setActivityDraft(draftKey, 'baker', d);
    }
    openAlbum({ returnToActivity: true });
  };

  const resetForNew = () => {
    cancelOven();
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setPhase('build');
    setLayers(def.layers);
    setSelectedLayer(0);
    setFillings([]);
    setBake('perfect');
    setInner(0);
    setOuter(0);
    setHeat('mid');
    setSteamed(false);
    setIcing('milk');
    setIcingStyle('smooth');
    setToppings([]);
    setDishShape('round');
    setDishColor('cream');
    setTapTopping(null);
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setMissing(null);
    setLimitOpen(false);
  };

  const again = async () => {
    setCheckOpen(false);
    if (isFree) resetForNew();
    else await openBaker('order');
  };

  /** 자유 창작 전용 빠른 채우기 — 주문 모드에는 없다 */
  const quickFill = () => {
    setMoreOpen(false);
    pushUndo();
    if (step === 1) {
      cancelOven();
      if (phase === 'build') {
        setInner(0.8);
        setOuter(0.78);
        setBake('perfect');
        setHeat('mid');
        setPhase('baked');
      } else if (phase === 'oven') {
        cancelOven();
        setInner(0.8);
        setOuter(0.78);
        setBake('perfect');
        setPhase('baked');
      } else {
        goDecorate();
      }
      sound.play('page');
    } else if (step === 2) {
      goCut();
    } else {
      onComplete();
    }
  };

  /** 더보기 — 케이크를 처음 상태로 비운다 */
  const clearCake = () => {
    setMoreOpen(false);
    pushUndo();
    setLayers(def.layers.map((l) => ({ ...l })));
    setSelectedLayer(0);
    setFillings([]);
    setIcing('milk');
    setIcingStyle('smooth');
    setToppings([]);
    setDishShape('round');
    setDishColor('cream');
    sound.play('remove');
  };

  const hasWork =
    !seedWork &&
    (step > 1 ||
      phase !== 'build' ||
      layers.length !== def.layers.length ||
      layers.some((l, i) => l.sponge !== def.layers[i]?.sponge || l.cream !== def.layers[i]?.cream) ||
      fillings.length > 0 ||
      toppings.length > 0 ||
      icing !== 'milk' ||
      icingStyle !== 'smooth' ||
      steamed);

  const selectedSponge = layers[selectedLayer]?.sponge ?? 'vanilla';
  const selectedCream = layers[selectedLayer]?.cream ?? 'milk';
  const innerPct = Math.min(100, (inner / OVEN_METER_MAX) * 100);
  const outerPct = Math.min(100, (outer / OVEN_METER_MAX) * 100);
  // 게이지 세로 구간(%) — OVEN_METER_MAX 기준
  const zonePct = (v: number) => `${(v / OVEN_METER_MAX) * 100}%`;
  const stageMode = step === 3 ? 'cut' : step === 2 ? 'decorate' : phase === 'build' ? 'build' : 'oven';
  const bakeDef = BAKE_LEVELS[bake];
  const missingHasBake = missing?.some((m) => m.key === 'bake' || m.key === 'steam');
  const missingHasStep1 = missing?.some((m) => ['layers', 'sponge', 'cream', 'bake', 'steam'].includes(m.key));

  // ── v2.0: 상단 바·트레이에 필요한 값 ──────────────────────────────
  const shopName = getShopName(data.buildings.find((b) => b.jobId === 'baker'));
  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(checks);
  const blockReason = bakerNextBlockReason(step, { unmet: unmetCount });
  const buildTabNow = visibleTab(buildTab, BAKER_BUILD_TABS);
  const decoTabNow = visibleTab(decoTab, BAKER_DECO_TABS);
  const heatDef = OVEN_HEATS.find((h) => h.id === heat);
  const chosenToppingName = tapTopping ? TOPPING_BY_ID[tapTopping]?.name ?? '' : '';
  const quickLabel = step === 1 ? (phase === 'baked' ? '빠르게 꾸미기' : '빠르게 굽기') : step === 2 ? '빠르게 자르기' : '빠르게 완성';
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    cancelOven();
    sound.play('whoosh');
    leaveBaker();
  };
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div className="screen baker-screen cake-lab baker-v2" data-testid="baker-screen" data-step={step} data-phase={phase}>
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="baker-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="만드는 순서">
            {STEP_LABELS.map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`baker-step-${s.id}`}
                aria-current={step === s.id ? 'step' : undefined}
              >
                <b>{i + 1}</b> <span className="bstep-label-full">{s.label}</span>
                <span className="bstep-label-short">{s.short}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="hud-right">
          <button
            type="button"
            className="btn-hud-v13 v2-undo"
            data-testid="baker-undo-btn"
            disabled={undoStack.length === 0}
            aria-label="되돌리기"
            title="되돌리기"
            onClick={undoLast}
          >
            <Icon name="undo" size={17} />
            <span className="hud-btn-label">되돌리기</span>
          </button>
          {(isFree || hasWork) && (
            <button
              type="button"
              className="btn-hud-v13 v2-more-btn"
              data-testid="baker-more-btn"
              aria-label="더보기"
              aria-expanded={moreOpen}
              onClick={openMore}
            >
              <Icon name="menu" size={19} />
            </button>
          )}
        </div>
      </header>

      {moreOpen && (
        <>
          <button type="button" className="village-menu-backdrop" aria-label="더보기 닫기" onClick={() => setMoreOpen(false)} />
          <div className="village-menu-panel v2-more-panel" data-testid="baker-more-panel" role="menu" aria-label="더보기">
            {isFree && (
              <button type="button" className="village-menu-item" data-testid="baker-quick-btn" role="menuitem" onClick={quickFill}>
                <Icon name="sparkle" size={18} /> {quickLabel}
              </button>
            )}
            {hasWork && (
              <button type="button" className="village-menu-item" data-testid="baker-clear-btn" role="menuitem" onClick={clearCake}>
                <Icon name="undo" size={18} /> 케이크 비우기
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
                data-testid="baker-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="cake" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          {/* 무대 — 층 쌓기 · 오븐 · 꾸미기 · 단면이 같은 작업대 위에서 이어진다 */}
          <div className="activity-stage cake-stage-area v2-stage">
            <CakeStage
              mode={stageMode}
              payload={payload}
              highlightLayer={step === 1 && phase === 'build' ? selectedLayer : -1}
              placeHint={step === 2 && !!tapTopping}
              steam={steamed}
              cutKey={cutKey}
              reducedMotion={data.settings.reducedMotion}
              onPlaceAt={step === 2 ? placeToppingAt : undefined}
              onSelectLayer={
                step === 1 && phase === 'build'
                  ? (i) => {
                      setSelectedLayer(i);
                      sound.play('tap');
                    }
                  : undefined
              }
            />
            {/* 무대 위 안내 한 줄 */}
            <div className="cake-stage-pill" data-testid="cake-stage-pill">
              {step === 1 && phase === 'build' && (
                <>
                  <Icon name="cake" size={14} /> {layers.length}층 · <b>{selectedLayer + 1}층</b> 꾸미는 중
                </>
              )}
              {step === 1 && phase === 'oven' && (
                <>
                  <Icon name="flame" size={14} /> {heatDef?.name} · {ovenStatusHint(inner, outer, layers.length, heat)}
                </>
              )}
              {step === 1 && phase === 'baked' && (
                <>
                  <Icon name={bakeLevelIcon(bake)} size={14} /> {bakeDef.name} · 오븐에서 꺼냈어!
                </>
              )}
              {step === 2 && (
                <>
                  <Icon name="palette" size={14} /> {tapTopping ? `${chosenToppingName} — 케이크 윗면을 눌러 올려` : '아래 도구로 케이크를 꾸며 봐'}
                </>
              )}
              {step === 3 && (
                <>
                  <Icon name="sparkle" size={14} /> 단면을 열어 봤어!
                </>
              )}
            </div>
          </div>

          {/* 3단계 — 단면 서프라이즈는 무대 밖 한 줄 띠로 */}
          {step === 3 && (
            <div className="v2-surprise-bar" data-testid="cake-surprise">
              <b>
                <Icon name="sparkle" size={14} /> 단면 서프라이즈 · {surprise.title}
              </b>
              <span>{surprise.line}</span>
            </div>
          )}

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray" data-testid="baker-tray" data-step={step} data-phase={phase}>
            {/* 1단계 · 층 쌓기 */}
            {step === 1 && phase === 'build' && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="층 쌓기 도구">
                    <button type="button" role="tab" aria-selected={buildTabNow === 'tier'} className={`v2-tray-tab ${buildTabNow === 'tier' ? 'on' : ''}`} data-testid="baker-tab-tier" onClick={() => { sound.play('tap'); setBuildTab('tier'); }}>층</button>
                    <button type="button" role="tab" aria-selected={buildTabNow === 'sponge'} className={`v2-tray-tab ${buildTabNow === 'sponge' ? 'on' : ''}`} data-testid="baker-tab-sponge" onClick={() => { sound.play('tap'); setBuildTab('sponge'); }}>시트</button>
                    <button type="button" role="tab" aria-selected={buildTabNow === 'cream'} className={`v2-tray-tab ${buildTabNow === 'cream' ? 'on' : ''}`} data-testid="baker-tab-cream" onClick={() => { sound.play('tap'); setBuildTab('cream'); }}>크림</button>
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="btn btn-primary btn-lg v2-next-btn" data-testid="baker-next-btn" data-step="1" onClick={goOven}>
                      오븐에 굽기 <Icon name="flame" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={buildTabNow}>
                  {buildTabNow === 'tier' && (
                    <div className="v2-tray-options" data-testid="baker-tray-tier">
                      <span className="v2-tray-label">층 수</span>
                      {[2, 3, 4].map((n) => (
                        <button key={n} type="button" className={`v2-pick ${layers.length === n ? 'on' : ''}`} data-testid={`cake-layers-${n}`} aria-pressed={layers.length === n} onClick={() => changeLayerCount(n)}>
                          <b>{n}층</b>
                        </button>
                      ))}
                      <span className="v2-tray-sep" aria-hidden="true" />
                      <span className="v2-tray-label">편집할 층</span>
                      {layers.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          className={`v2-pick ${selectedLayer === i ? 'on' : ''}`}
                          data-testid={`cake-layer-${i + 1}`}
                          aria-pressed={selectedLayer === i}
                          onClick={() => {
                            setSelectedLayer(i);
                            sound.play('tap');
                          }}
                        >
                          {i + 1}층{i === layers.length - 1 ? ' 맨위' : i === 0 ? ' 맨아래' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  {buildTabNow === 'sponge' && (
                    <div className="v2-tray-options" data-testid="baker-tray-sponge">
                      <span className="v2-tray-label">{selectedLayer + 1}층 시트</span>
                      {CAKE_SPONGES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${selectedSponge === s.id ? 'on' : ''}`}
                          data-testid={`sponge-${s.id}`}
                          aria-pressed={selectedSponge === s.id}
                          title={s.hint}
                          onClick={() => pickSponge(s.id)}
                        >
                          <i className="v2-swatch" style={{ background: `radial-gradient(circle at 35% 30%, ${s.light}, ${s.base} 58%, ${s.dark})` }} aria-hidden="true" />
                          <span className="v2-pick-name">{s.short}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {buildTabNow === 'cream' && (
                    <div className="v2-tray-options" data-testid="baker-tray-cream">
                      <span className="v2-tray-label">{selectedLayer + 1}층 크림</span>
                      {CAKE_CREAMS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${selectedCream === c.id ? 'on' : ''}`}
                          data-testid={`cream-${c.id}`}
                          aria-pressed={selectedCream === c.id}
                          onClick={() => pickCream(c.id)}
                        >
                          <i className="v2-swatch" style={{ background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 58%, ${c.dark})` }} aria-hidden="true" />
                          <span className="v2-pick-name">{c.short}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 1단계 · 오븐 */}
            {step === 1 && phase === 'oven' && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs v2-tray-static" aria-label="불 세기">
                    <span className="v2-tray-label">불 세기</span>
                  </div>
                  <div className="v2-tray-options v2-heat-options" data-testid="oven-tools">
                    {OVEN_HEATS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        className={`v2-pick v2-heat-pick ${heat === h.id ? 'on' : ''}`}
                        data-testid={`oven-heat-${h.id}`}
                        aria-pressed={heat === h.id}
                        title={h.hint}
                        onClick={() => chooseHeat(h.id)}
                      >
                        <b>{h.name}</b> <small>{h.temp}</small>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`v2-pick v2-steam-pick ${steamed ? 'used' : ''}`}
                      data-testid="oven-steam-btn"
                      disabled={steamed}
                      onClick={sprinkleSteam}
                    >
                      <Icon name="drop" size={15} /> {steamed ? '스팀 완료' : '스팀 뿌리기'}
                    </button>
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="btn btn-primary btn-lg v2-next-btn v2-stop-btn" data-testid="oven-stop-btn" onClick={stopOven}>
                      지금! 꺼내기
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row">
                  <div className="oven-gauges v2-oven-gauges" data-testid="oven-meters">
                    <div className="meter-row v2-meter-row" data-testid="oven-meter-inner">
                      <span className="meter-name">속 익힘</span>
                      <div className="meter-bar inner">
                        <span className="meter-target" style={{ left: zonePct(OVEN_ZONES.innerDone) }} />
                        <span className="meter-fill" style={{ width: `${innerPct}%` }} />
                      </div>
                      <span className="meter-val">{Math.round(inner * 100)}%</span>
                    </div>
                    <div className="meter-row v2-meter-row" data-testid="oven-meter-outer">
                      <span className="meter-name">겉 굽기</span>
                      <div className="meter-bar outer">
                        <span className="meter-zone z-soft" style={{ left: 0, width: zonePct(OVEN_ZONES.outerSweetMin) }} />
                        <span className="meter-zone z-gold" style={{ left: zonePct(OVEN_ZONES.outerSweetMin), width: zonePct(OVEN_ZONES.outerToastyMin - OVEN_ZONES.outerSweetMin) }} />
                        <span className="meter-zone z-crisp" style={{ left: zonePct(OVEN_ZONES.outerToastyMin), width: zonePct(OVEN_ZONES.outerBurn - OVEN_ZONES.outerToastyMin) }} />
                        <span className="meter-zone z-burn" style={{ left: zonePct(OVEN_ZONES.outerBurn), right: 0 }} />
                        <span className="meter-needle" style={{ left: `${outerPct}%` }} />
                      </div>
                      <span className="meter-val">{Math.round(outer * 100)}%</span>
                    </div>
                    <div className="meter-legend" aria-hidden="true">
                      <span><i className="lg soft" /> 몽글</span>
                      <span><i className="lg gold" /> 노릇</span>
                      <span><i className="lg crisp" /> 바삭</span>
                      <span><i className="lg burn" /> 탐</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* 1단계 · 구워 낸 결과 */}
            {step === 1 && phase === 'baked' && (
              <>
                <div className="v2-tray-row">
                  <div className={`bake-result-card v2-bake-card ${bake}`} data-testid="bake-result">
                    <span className="bake-emoji">
                      <Icon name={bakeLevelIcon(bake)} size={22} />
                    </span>
                    <span className="v2-bake-text">
                      <b data-testid="bake-level-name">{bakeDef.name}</b>
                      <small>{bakeDef.message}</small>
                    </span>
                    <span className="bake-meters-mini">
                      속 {Math.round(Math.min(1, inner) * 100)}% · 겉 {Math.round(Math.min(1, outer) * 100)}%
                    </span>
                  </div>
                </div>
                <div className="v2-tray-foot">
                  <button type="button" className="v2-ghost-btn" data-testid="oven-retry-btn" onClick={retryOven}>
                    <Icon name="refresh" size={14} /> 다시 굽기
                  </button>
                  <button type="button" className="btn btn-primary btn-lg v2-next-btn" data-testid="baker-next-btn" data-step="1" onClick={goDecorate}>
                    꾸미러 가기 <Icon name="arrowRight" size={16} />
                  </button>
                </div>
              </>
            )}

            {/* 2단계 · 꾸미기 */}
            {step === 2 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="꾸미기 도구">
                    <button type="button" role="tab" aria-selected={decoTabNow === 'filling'} className={`v2-tray-tab ${decoTabNow === 'filling' ? 'on' : ''}`} data-testid="baker-tab-filling" onClick={() => { sound.play('tap'); setDecoTab('filling'); }}>속재료</button>
                    <button type="button" role="tab" aria-selected={decoTabNow === 'icing'} className={`v2-tray-tab ${decoTabNow === 'icing' ? 'on' : ''}`} data-testid="baker-tab-icing" onClick={() => { sound.play('tap'); setDecoTab('icing'); }}>아이싱</button>
                    <button type="button" role="tab" aria-selected={decoTabNow === 'topping'} className={`v2-tray-tab ${decoTabNow === 'topping' ? 'on' : ''}`} data-testid="baker-tab-topping" onClick={() => { sound.play('tap'); setDecoTab('topping'); }}>토핑</button>
                    <button type="button" role="tab" aria-selected={decoTabNow === 'dish'} className={`v2-tray-tab ${decoTabNow === 'dish' ? 'on' : ''}`} data-testid="baker-tab-dish" onClick={() => { sound.play('tap'); setDecoTab('dish'); }}>접시</button>
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="v2-ghost-btn" data-testid="cake-prev-btn" onClick={backToStep1}>
                      <Icon name="arrowLeft" size={14} /> 층·굽기
                    </button>
                    <button type="button" className="btn btn-primary btn-lg v2-next-btn" data-testid="baker-next-btn" data-step="2" onClick={goCut}>
                      단면 보기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={decoTabNow}>
                  {decoTabNow === 'filling' && (
                    <div className="v2-tray-options" data-testid="baker-tray-filling">
                      <span className="v2-tray-label">속재료 {fillings.length}/2</span>
                      {CAKE_FILLINGS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${fillings.includes(f.id) ? 'on' : ''}`}
                          data-testid={`filling-${f.id}`}
                          aria-pressed={fillings.includes(f.id)}
                          title={f.hint}
                          onClick={() => toggleFilling(f.id)}
                        >
                          <i className="v2-swatch piece" style={{ background: `radial-gradient(circle at 35% 30%, ${f.light}, ${f.color} 58%, ${f.dark})` }} aria-hidden="true" />
                          <span className="v2-pick-name">{f.name.split(' ')[0]}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {decoTabNow === 'icing' && (
                    <div className="v2-tray-options" data-testid="baker-tray-icing">
                      <span className="v2-tray-label">겉 아이싱</span>
                      {CAKE_ICINGS.map((ic) => (
                        <button
                          key={ic.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${icing === ic.id ? 'on' : ''}`}
                          data-testid={`icing-${ic.id}`}
                          aria-pressed={icing === ic.id}
                          title={ic.name}
                          onClick={() => {
                            if (icing !== ic.id) pushUndo();
                            setIcing(ic.id);
                            sound.play('cream');
                          }}
                        >
                          <i className="v2-swatch" style={{ background: `radial-gradient(circle at 35% 30%, ${ic.light}, ${ic.base} 58%, ${ic.dark})` }} aria-hidden="true" />
                          <span className="v2-pick-name">{ic.short}</span>
                        </button>
                      ))}
                      <span className="v2-tray-sep" aria-hidden="true" />
                      {CAKE_ICING_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className={`v2-pick ${icingStyle === st.id ? 'on' : ''}`}
                          data-testid={`icing-style-${st.id}`}
                          aria-pressed={icingStyle === st.id}
                          title={st.hint}
                          onClick={() => {
                            if (icingStyle !== st.id) pushUndo();
                            setIcingStyle(st.id);
                            sound.play('snap');
                          }}
                        >
                          <span className="v2-pick-name">{st.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {decoTabNow === 'topping' && (
                    <div className="v2-tray-options" data-testid="baker-tray-topping">
                      <span className="v2-tray-label">토핑 {toppings.length}/{MAX_TOPPINGS}</span>
                      {TOPPINGS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`v2-pick ${tapTopping === t.id ? 'on' : ''}`}
                          data-testid={`topping-${t.id}`}
                          aria-pressed={tapTopping === t.id}
                          onClick={() => {
                            sound.play('select');
                            setTapTopping((cur) => (cur === t.id ? null : t.id));
                          }}
                        >
                          <span className="v2-pick-name">{t.name}</span>
                        </button>
                      ))}
                      <span className="v2-tray-sep" aria-hidden="true" />
                      <button type="button" className="v2-ghost-btn" data-testid="topping-undo-btn" disabled={toppings.length === 0} onClick={removeLastTopping}>
                        <Icon name="undo" size={13} /> 하나 빼기
                      </button>
                    </div>
                  )}
                  {decoTabNow === 'dish' && (
                    <div className="v2-tray-options" data-testid="dish-bar" role="group" aria-label="그릇 고르기">
                      <span className="v2-tray-label">접시</span>
                      {DISH_SHAPES.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          className={`v2-pick v2-dish-pick ${dishShape === d.id ? 'on' : ''}`}
                          data-testid={`dish-shape-${d.id}`}
                          aria-pressed={dishShape === d.id}
                          aria-label={`그릇 모양 ${d.name}`}
                          title={d.hint}
                          onClick={() => {
                            if (dishShape !== d.id) pushUndo();
                            setDishShape(d.id);
                            sound.play('snap');
                          }}
                        >
                          <img src={dishThumb(d.id, dishColor)} alt="" draggable={false} />
                        </button>
                      ))}
                      <span className="v2-tray-sep" aria-hidden="true" />
                      {DISH_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`v2-dish-color ${dishColor === c.id ? 'on' : ''}`}
                          data-testid={`dish-color-${c.id}`}
                          style={{ background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 60%, ${c.dark})` }}
                          aria-label={`그릇 색 ${c.name}`}
                          aria-pressed={dishColor === c.id}
                          title={c.name}
                          onClick={() => {
                            if (dishColor !== c.id) pushUndo();
                            setDishColor(c.id);
                            sound.play('snap');
                          }}
                        >
                          {dishColor === c.id ? <Icon name="check" size={11} strokeWidth={2.4} /> : null}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 3단계 · 단면 커팅 */}
            {step === 3 && (
              <>
                <div className="v2-tray-row">
                  <div className="v2-tray-options v2-cut-options" data-testid="cake-cut-tools">
                    <span className="v2-cut-fact"><b>{layers.length}층</b></span>
                    <span className="v2-cut-fact">속재료 <b>{fillings.length > 0 ? fillings.map((f) => FILLING_BY_ID[f]?.name.split(' ')[0]).join('·') : '없음'}</b></span>
                    <span className="v2-cut-fact">{ICING_BY_ID[icing]?.name} <b>{CAKE_ICING_STYLES.find((s) => s.id === icingStyle)?.name}</b></span>
                    <span className={`v2-cut-fact bake ${bake}`}>{bakeDef.name}</span>
                    <span className="v2-cut-fact">토핑 <b>{toppings.length}개</b></span>
                    {!isFree && (
                      <span className="v2-cut-checks" data-testid="cut-checks">
                        {checks.map((c) => (
                          <span key={c.key} className={`v2-cut-check ${c.met ? 'ok' : 'no'}`} data-testid={`cut-check-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                            <Icon name={c.met ? 'check' : 'close'} size={13} strokeWidth={2.2} />
                            <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={14} />
                            <span>{c.label}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                </div>
                <div className="v2-tray-foot">
                  {blockReason && <span className="v2-block-hint" data-testid="baker-block-hint">{blockReason}</span>}
                  <button type="button" className="v2-ghost-btn" data-testid="cake-edit-btn" onClick={backToStep2}>
                    <Icon name="pencil" size={14} /> 다시 꾸미기
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="baker-complete-btn"
                    onClick={onComplete}
                  >
                    {isFree ? '작품 완성!' : allMet ? '케이크 완성!' : '한 번 더 확인'} <Icon name="sparkle" size={16} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="cake" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="baker-order-modal">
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
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="baker-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="cake" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
          <ul className="missing-list">
            {missing.map((m) => (
              <li key={m.key}>
                <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            {missingHasStep1 && (
              <button
                type="button"
                className="btn btn-info btn-sm"
                onClick={() => {
                  setMissing(null);
                  backToStep1();
                }}
              >
                <Icon name="cake" size={14} /> 층·굽기 다시 하기
              </button>
            )}
            {!missingHasBake && !missingHasStep1 && (
              <button type="button" className="btn btn-info btn-sm" onClick={() => { setMissing(null); backToStep2(); }}>
                <Icon name="palette" size={14} /> 꾸미기로 돌아가기
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
              알겠어요!
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="만들던 케이크를 그만둘까요?"
          icon="chef"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 쌓은 층·아이싱·토핑이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 만들기
            </button>
            <button
              className="btn btn-rose"
              data-testid="work-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
                cancelOven();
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
        jobId="baker"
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
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel={shopName}
          onClose={() => setLimitOpen(false)}
          onContinue={() => setLimitOpen(false)}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}
