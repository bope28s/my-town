import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import BakerStage, { type BakerApi } from '../pixi/BakerStage';
import { AvatarImg, CoinPill, XpPill, Modal, TopBar, WorkImg } from '../components/common';
import WorksLimitModal from '../components/WorksLimitModal';
import { Icon, bakeLevelIcon, conditionIcon, shapeIcon } from '../components/Icon';
import type { BakerShapeId, BakerToppingPlacement, BakerWorkPayload, BakeLevel, DishShapeId, OrderCheck, RewardResult, Resident } from '../domain/types';
import {
  BAKER_SHAPES,
  BAKE_LEVELS,
  CREAMS,
  CREAM_BY_ID,
  DISH_COLORS,
  DISH_SHAPES,
  DOUGH_COLORS,
  OVEN_SWEEP_PERIOD,
  TOPPINGS,
  TOPPING_BY_ID,
  allConditionsMet,
  bakeLevelFromMeter,
  evaluateBakerOrder,
  isSweetZone,
  sanitizePayloadToppings,
  suggestWorkTitle,
} from '../data/baker';
import { getDishCanvas } from '../render/pastry';
import { growthBonusFor } from '../domain/logic';
import { orderedGiftResidents, protagonistNameOf } from '../domain/firstJob';
import { assetUrl } from '../assets';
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

type Step = 'dough' | 'bake' | 'decorate';

interface BakerDraftData {
  step: Step;
  shape: BakerShapeId;
  doughColor: string;
  bake: BakeLevel;
  bakeMeter: number;
  cream: string | null;
  toppings: BakerToppingPlacement[];
  dishShape: DishShapeId;
  dishColor: string;
  rollProgress: number;
  bakeLocked: boolean;
  ovenMeter: number;
  topScale: number;
  topRot: number;
}

function clampNorm(n: number): number {
  if (n > 0.95) return 0.95;
  if (n < -0.95) return -0.95;
  return n;
}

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
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);
  const markTutorial = useGame((s) => s.markTutorial);
  const displayWork = useGame((s) => s.displayWork);
  const giftWork = useGame((s) => s.giftWork);
  const saveError = useGame((s) => s.saveError);

  const seedWork = useMemo(() => {
    if (baker?.mode === 'free' && baker.seedWorkId && data) {
      const w = data.works.find((x) => x.id === baker.seedWorkId);
      if (w) return w.payload as unknown as BakerWorkPayload;
    }
    return null;
  }, [baker, data]);

  const isFree = baker?.mode === 'free';
  const draftKey = activityDraftKey('baker', baker);
  // 앨범·설정을 잠깐 다녀와도 만들던 쿠키가 그대로 남도록 메모리 초안에서 복원한다
  const [initialDraft] = useState<BakerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as BakerDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 'decorate' : 'dough'));
  const [shape, setShape] = useState<BakerShapeId>(initialDraft?.shape ?? seedWork?.shape ?? 'cookie');
  const [doughColor, setDoughColor] = useState(initialDraft?.doughColor ?? seedWork?.doughColor ?? 'butter');
  const [bake, setBake] = useState<BakeLevel>(initialDraft?.bake ?? seedWork?.bake ?? 'perfect');
  const [bakeMeter, setBakeMeter] = useState(initialDraft?.bakeMeter ?? seedWork?.bakeMeter ?? 0.5);
  const [cream, setCream] = useState<string | null>(initialDraft?.cream ?? seedWork?.cream ?? null);
  const [toppings, setToppings] = useState<BakerToppingPlacement[]>(initialDraft?.toppings ?? (seedWork?.toppings ? sanitizePayloadToppings(seedWork.toppings) : []));
  const [dishShape, setDishShape] = useState<DishShapeId>(initialDraft?.dishShape ?? seedWork?.dish?.shape ?? 'round');
  const [dishColor, setDishColor] = useState(initialDraft?.dishColor ?? seedWork?.dish?.color ?? 'cream');
  const [rollProgress, setRollProgress] = useState(initialDraft?.rollProgress ?? (seedWork ? 1 : 0));
  const [topScale, setTopScale] = useState(1);
  const [topRot, setTopRot] = useState(0);
  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const [giftMsg, setGiftMsg] = useState<{ name: string; line: string } | null>(null);
  const [displayedNow, setDisplayedNow] = useState(false);
  const [displayCount, setDisplayCount] = useState(0);
  const [tapTopping, setTapTopping] = useState<string | null>(null);
  /** 쿠키 위에 놓인 토핑 중 선택한 것(크기·각도 조절 대상) — 누르면 바로 삭제하지 않는다 */
  const [selectedTopping, setSelectedTopping] = useState<number | null>(null);
  const [dragTopping, setDragTopping] = useState<{ id: string; clientX: number; clientY: number } | null>(null);
  const [bakeLocked, setBakeLocked] = useState(initialDraft?.bakeLocked ?? !!seedWork);
  const [ovenRunning, setOvenRunning] = useState(false);
  const [ovenMeter, setOvenMeter] = useState(initialDraft?.ovenMeter ?? seedWork?.bakeMeter ?? 0);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState('');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  // 꾸미기 도구판 접기/펼치기 — 접으면 쿠키·접시가 있는 무대가 넓어진다
  const [toolsOpen, setToolsOpen] = useState(true);

  const meterRef = useRef(initialDraft?.bakeMeter ?? seedWork?.bakeMeter ?? 0);
  const rafRef = useRef<number | null>(null);
  const stageApiRef = useRef<BakerApi | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const debugRef = useRef({ step, ovenRunning, bakeLocked, toppings, selectedTopping });
  debugRef.current = { step, ovenRunning, bakeLocked, toppings, selectedTopping };

  useEffect(() => {
    if (baker?.mode === 'order' && !mission) {
      void ensureBakerMission();
    }
  }, [baker, mission, ensureBakerMission]);

  useEffect(() => {
    (window as unknown as { __MT_BAKER__?: unknown }).__MT_BAKER__ = {
      getOven: () => ({
        meter: meterRef.current,
        sweet: isSweetZone(meterRef.current),
        running: debugRef.current.ovenRunning,
        locked: debugRef.current.bakeLocked,
        step: debugRef.current.step,
      }),
      getStep: () => debugRef.current.step,
      getToppings: () => debugRef.current.toppings.map((t) => ({ id: t.id, x: t.x, y: t.y, rot: t.rot, scale: t.scale ?? 1 })),
      getSelectedTopping: () => debugRef.current.selectedTopping,
    };
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (seedWork) markTutorial('baker-guided');
  }, [seedWork, markTutorial]);

  // 작업 초안 저장 (완료·저장된 작품은 제외)
  useEffect(() => {
    if (!draftKey || saved) return;
    useGame.getState().setActivityDraft(draftKey, 'baker', {
      step, shape, doughColor, bake, bakeMeter, cream, toppings, dishShape, dishColor, rollProgress, bakeLocked, ovenMeter, topScale, topRot,
    });
  }, [draftKey, saved, step, shape, doughColor, bake, bakeMeter, cream, toppings, dishShape, dishColor, rollProgress, bakeLocked, ovenMeter, topScale, topRot]);

  // 오븐 단계에서 나갔다 돌아온 경우 오븐을 다시 돌린다
  useEffect(() => {
    if (step === 'bake' && !bakeLocked && !initialDraft?.bakeLocked) startOven();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data || !baker) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const payload: BakerWorkPayload = { kind: 'baker', shape, doughColor, bake, bakeMeter, cream, toppings, dish: { shape: dishShape, color: dishColor } };
  const checks = conditions.length > 0 ? evaluateBakerOrder(conditions, payload) : [];
  const suggested = suggestWorkTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const savedWorkId = reward?.workId ?? null;
  const giftResidents: Resident[] = orderedGiftResidents(data);

  // ── 오븐 타이머 ──
  const cancelOven = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };
  const startOven = () => {
    cancelOven();
    setBakeLocked(false);
    setOvenRunning(true);
    setOvenMeter(0);
    meterRef.current = 0;
    sound.play('ovenStart');
    const t0 = performance.now();
    const loop = () => {
      const p = ((performance.now() - t0) / 1000 / OVEN_SWEEP_PERIOD) % 1;
      const m = p < 0.5 ? p * 2 : 2 - p * 2;
      meterRef.current = m;
      setOvenMeter(m);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };
  const stopOven = () => {
    cancelOven();
    const m = meterRef.current;
    const lvl = bakeLevelFromMeter(m);
    setBake(lvl);
    setBakeMeter(m);
    setBakeLocked(true);
    setOvenRunning(false);
    sound.play('ovenDone');
  };

  const goBake = () => {
    // 밀대질을 마치기 전에는 오븐으로 넘어가지 않는다(빠른 완성으로는 건너뛸 수 있다)
    if (rollProgress < 1) {
      sound.play('softError');
      setToast('밀대로 반죽을 먼저 쫙 펴 주세요!', 'rotate', 'soft');
      return;
    }
    setMissing(null);
    sound.play('whoosh');
    setStep('bake');
    startOven();
  };
  const goDecorate = () => {
    cancelOven();
    setOvenRunning(false);
    setBakeLocked(true);
    sound.play('page');
    setStep('decorate');
  };
  const retryBake = () => {
    setBakeLocked(false);
    startOven();
  };

  // ── 꾸미기 ──
  const addTopping = (id: string, nx: number, ny: number) => {
    if (!TOPPING_BY_ID[id]) return;
    if (toppings.length >= 14) {
      sound.play('softError');
      setToast('토핑이 가득 찼어요! 쿠키 위 토핑을 눌러 하나 빼 볼까요?', 'info', 'soft');
      return;
    }
    setToppings((prev) => [
      ...prev,
      { id, x: clampNorm(nx), y: clampNorm(ny), rot: (topRot * Math.PI) / 180 + (Math.random() - 0.5) * 0.12, scale: topScale },
    ]);
    sound.play('pop');
  };
  const removeTopping = (index: number) => {
    setToppings((prev) => prev.filter((_, i) => i !== index));
    setSelectedTopping((cur) => (cur === null ? null : cur === index ? null : cur > index ? cur - 1 : cur));
    sound.play('remove');
  };
  /** 쿠키 위 놓인 토핑을 선택 — 누르면 바로 뺴지 않고 크기·회전을 조절하게 한다 */
  const selectPlacedTopping = (index: number) => {
    sound.play('select');
    setTapTopping(null);
    setSelectedTopping(index);
  };
  const selectedToppingDef = selectedTopping !== null ? toppings[selectedTopping] ?? null : null;
  const tuneScale = selectedToppingDef ? selectedToppingDef.scale ?? 1 : topScale;
  const tuneDeg = selectedToppingDef
    ? Math.round(((selectedToppingDef.rot || 0) * 180) / Math.PI)
    : topRot;
  const applyTuneScale = (next: number) => {
    setTopScale(next);
    if (selectedTopping !== null) {
      const idx = selectedTopping;
      setToppings((prev) => prev.map((t, i) => (i === idx ? { ...t, scale: next } : t)));
    }
  };
  const applyTuneRot = (delta: number) => {
    const raw = tuneDeg + delta;
    const next = ((((raw + 180) % 360) + 360) % 360) - 180;
    setTopRot(next);
    if (selectedTopping !== null) {
      const idx = selectedTopping;
      setToppings((prev) => prev.map((t, i) => (i === idx ? { ...t, rot: (next * Math.PI) / 180 } : t)));
    }
  };
  const applyCream = (id: string | null) => {
    setCream(id);
    sound.play(id ? 'cream' : 'remove');
    if (id) setTapTopping(null);
  };

  const onToppingPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };
  function onWindowMove(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 9) d.moved = true;
    if (d.moved) setDragTopping({ id: d.id, clientX: e.clientX, clientY: e.clientY });
  }
  function onWindowUp(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    window.removeEventListener('pointermove', onWindowMove);
    window.removeEventListener('pointerup', onWindowUp);
    window.removeEventListener('pointercancel', onWindowUp);
    setDragTopping(null);
    if (!d.moved) return;
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
    const api = stageApiRef.current;
    const res = api?.toPastryNorm(e.clientX, e.clientY);
    if (res && res.inside) {
      addTopping(d.id, res.x, res.y);
    } else {
      sound.play('softError');
      setToast('쿠키 위에 올려 주세요! 쿠키를 누른 뒤 토핑을 눌러도 돼요.', 'info', 'soft');
    }
  }

  // ── 완성 ──
  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateBakerOrder(conditions, payload);
      if (!allConditionsMet(cks)) {
        sound.play('softError');
        setMissing(cks.filter((c) => !c.met));
        return;
      }
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
    setCelebrate(true);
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
      sound.play('softError');
      setLimitTried(true);
      setLimitOpen(true);
    } else if (res.reason === 'save_failed') {
      // 저장이 실제로 끝나지 않았다 — 편집 가능한 결과 창을 그대로 두고 다시 저장하게 한다
      sound.play('softError');
      setSaved(false);
      setReward(null);
    } else if (res.reason === 'slot_conflict') {
      sound.play('softError');
      setCheckOpen(false);
      setCelebrate(false);
    } else if (res.reason === 'no_shop') {
      sound.play('softError');
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 만들어 봐요!', 'lock', 'soft');
      setCheckOpen(false);
      setCelebrate(false);
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
      setCelebrate(false);
    }
  };

  /** 만석 창 — 앨범 정리하러 가기 전에 지금 작업을 임시 초안으로 확실히 남긴다 */
  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    setCelebrate(false);
    if (draftKey) {
      useGame.getState().setActivityDraft(draftKey, 'baker', {
        step, shape, doughColor, bake, bakeMeter, cream, toppings, dishShape, dishColor, rollProgress, bakeLocked, ovenMeter, topScale, topRot,
      });
    }
    openAlbum({ returnToActivity: true });
  };
  const limitContinue = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    setCelebrate(false);
  };
  const limitClose = () => {
    setLimitOpen(false);
  };

  // ── 빠른 완성 / 건너뛰기 (반복 플레이용 원터치) ──
  const quickComplete = () => {
    if (step === 'dough') {
      // 반죽 펴기와 오븐 타이밍을 건너뛰고 바로 꾸미기로
      cancelOven();
      setRollProgress(1);
      setBake('perfect');
      setBakeMeter(0.5);
      meterRef.current = 0.5;
      setBakeLocked(true);
      setOvenRunning(false);
      sound.play('page');
      setStep('decorate');
    } else if (step === 'bake') {
      cancelOven();
      meterRef.current = 0.5;
      setBake('perfect');
      setBakeMeter(0.5);
      setOvenMeter(0.5);
      setBakeLocked(true);
      setOvenRunning(false);
      sound.play('ovenDone');
    } else {
      onComplete();
    }
  };

  // ── 완성 후: 진열장에 전시 / 주민에게 선물 ──
  const doDisplay = async () => {
    if (!savedWorkId) return;
    const res = await displayWork(savedWorkId);
    if (res.ok) {
      sound.play('place');
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setToast(`빵집 진열장에 전시했어요! (${res.count}/6)`, 'check', 'good');
    } else if (res.reason === 'already_displayed') {
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setToast('이미 진열장에 전시된 작품이에요!', 'info', 'info');
    } else if (res.reason === 'full') {
      sound.play('softError');
      setToast('진열장이 가득 찼어요! 앨범에서 다른 작품을 내려 주세요.', 'info', 'soft');
    }
  };

  const doGift = async (resident: Resident) => {
    if (!savedWorkId) return;
    const res = await giftWork(savedWorkId, resident.id);
    if (res.ok) {
      setGiftPickerOpen(false);
      setGiftMsg({ name: res.residentName, line: res.line });
      sound.play('fanfare');
      setToast(`${res.residentName}가 기뻐해요! 호감도 +1 · 보너스 XP +${res.xpGained}`, 'heart', 'good');
    } else if (res.reason === 'already_gifted') {
      setToast('이미 선물한 작품이에요! 다른 작품으로 선물해 봐요.', 'info', 'info');
    }
  };

  const resetForNew = () => {
    cancelOven();
    useGame.getState().clearActivityDraft(draftKey);
    setShape('cookie');
    setDoughColor('butter');
    setBake('perfect');
    setBakeMeter(0.5);
    setCream(null);
    setToppings([]);
    setDishShape('round');
    setDishColor('cream');
    setRollProgress(0);
    setTopScale(1);
    setTopRot(0);
    setGiftPickerOpen(false);
    setGiftMsg(null);
    setDisplayedNow(false);
    setDisplayCount(0);
    setTapTopping(null);
    setSelectedTopping(null);
    setBakeLocked(false);
    setStep('dough');
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setCelebrate(false);
    setMissing(null);
    setOvenRunning(false);
    setOvenMeter(0);
    meterRef.current = 0;
    setLimitOpen(false);
    setLimitTried(false);
  };

  const again = async () => {
    setCheckOpen(false);
    setCelebrate(false);
    if (isFree) {
      resetForNew();
    } else {
      await openBaker('order');
    }
  };

  const hasWork =
    step !== (seedWork ? 'decorate' : 'dough') ||
    shape !== (seedWork?.shape ?? 'cookie') ||
    doughColor !== (seedWork?.doughColor ?? 'butter') ||
    cream !== (seedWork?.cream ?? null) ||
    toppings.length > 0 ||
    dishShape !== (seedWork?.dish?.shape ?? 'round') ||
    dishColor !== (seedWork?.dish?.color ?? 'cream');
  const missingHasBake = missing?.some((m) => m.key === 'bake');
  const missingHasDough = missing?.some((m) => m.key === 'shape' || m.key === 'dough');
  const selectedCreamDef = cream ? CREAM_BY_ID[cream] : null;
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  // 주문 보상 미리보기와 저장 후 보상 표시를 같은 기준으로 — 빈 마을 성장 보너스(+80)가 붙으면 함께 보여 준다
  const previewBaseCoins = isFree ? 0 : mission?.reward.coins ?? 0;
  const previewBonusCoins = isFree || !mission ? 0 : growthBonusFor(data);
  const previewCoins = previewBaseCoins + previewBonusCoins;
  const savedTotalCoins = reward?.coinsGained ?? 0;
  const savedBonusCoins =
    reward?.bonusCoins ?? (saved ? Math.max(0, savedTotalCoins - (isFree ? 0 : mission?.reward.coins ?? 0)) : 0);
  const savedBaseCoins = reward?.baseCoins ?? Math.max(0, savedTotalCoins - savedBonusCoins);

  return (
    <div className="screen baker-screen" data-testid="baker-screen" data-tools={toolsOpen ? 'open' : 'closed'} data-selected-topping={selectedTopping ?? ''}>
      <TopBar
        left={
          <>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="baker-back-btn"
              onClick={() => {
                if (!saved && hasWork) {
                  sound.play('tap');
                  setExitConfirm(true);
                  return;
                }
                cancelOven();
                sound.play('whoosh');
                leaveBaker();
              }}
            >
              <Icon name="arrowLeft" size={15} /> <span>빵집으로</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'chef'} size={16} /> {isFree ? '자유 창작' : '제빵사 주문'}
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={data.jobProgress.find((p) => p.jobId === 'baker')} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-sage" data-testid="baker-album-btn" onClick={() => openAlbum()}>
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
        {/* 왼쪽: 주문 카드 */}
        <aside className="order-panel" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name={isFree ? 'palette' : 'bread'} size={26} strokeWidth={1.4} />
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
                  <small>모양 · 반죽색 · 토핑 · 이름 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="palette" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>모양, 반죽색, 크림, 토핑, 이름을 내 마음껏 만들어요.</small>
              </span>
            </div>
          )}

          <div className="baker-steps" aria-label="만드는 순서">
            {(['dough', 'bake', 'decorate'] as Step[]).map((s, i) => (
              <span key={s} className={`bstep ${step === s ? 'now' : ''} ${(['dough', 'bake', 'decorate'] as Step[]).indexOf(step) > i ? 'done' : ''}`}>
                <b>{i + 1}</b>
                {s === 'dough' ? '반죽' : s === 'bake' ? '굽기' : '꾸미기'}
              </span>
            ))}
          </div>
          {data.works.length >= 200 && (
            <div className="works-limit-pill" data-testid="works-limit-pill">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 새 작품 저장 전에 하나를 정리해요
            </div>
          )}
        </aside>

        {/* 가운데: 무대 + 도구 */}
        <div className="baker-stage-wrap">
          <div className="baker-stage-area">
          <button
            type="button"
            className="baker-tools-toggle"
            data-testid="baker-tools-toggle"
            aria-expanded={toolsOpen}
            aria-pressed={!toolsOpen}
            onClick={() => {
              sound.play('tap');
              setToolsOpen((v) => !v);
            }}
          >
            <Icon name={toolsOpen ? 'eye' : 'palette'} size={14} /> {toolsOpen ? '도구 접기' : '도구 펼치기'}
          </button>
          <BakerStage
            step={step}
            payload={payload}
            ovenRunning={ovenRunning}
            ovenMeter={ovenMeter}
            bakeLocked={bakeLocked}
            celebrate={celebrate}
            reducedMotion={data.settings.reducedMotion}
            tapToppingId={tapTopping}
            selectedTopping={selectedTopping}
            rollProgress={rollProgress}
            onRoll={(d) => {
              setRollProgress((cur) => {
                const next = Math.max(0, Math.min(1, cur + d));
                if (cur < 1 && next >= 1) sound.play('pop');
                return next;
              });
            }}
            onSelectTopping={selectPlacedTopping}
            onPlaceTopping={(nx, ny) => {
              if (tapTopping) addTopping(tapTopping, nx, ny);
            }}
            bindApi={(api) => {
              stageApiRef.current = api;
            }}
          />

          {/* 상단 줄: 그릇 선택 바 + (꾸미기) 상태 알약 — flex 줄바꿈으로 겹치지 않게 */}
          {(step === 'dough' || step === 'decorate') && (
            <div className="baker-topbar">
              <div className="dish-bar" data-testid="dish-bar" role="group" aria-label="그릇 고르기">
                <span className="dish-bar-label">그릇</span>
                {DISH_SHAPES.map((d) => (
                  <button
                    key={d.id}
                    className={`dish-mini ${dishShape === d.id ? 'on' : ''}`}
                    data-testid={`dish-shape-${d.id}`}
                    aria-pressed={dishShape === d.id}
                    aria-label={`그릇 모양 ${d.name}`}
                    title={d.hint}
                    onClick={() => {
                      setDishShape(d.id);
                      sound.play('snap');
                    }}
                  >
                    <img src={dishThumb(d.id, dishColor)} alt="" draggable={false} />
                    <span>{d.name}</span>
                  </button>
                ))}
                <span className="dish-bar-sep" aria-hidden="true" />
                {DISH_COLORS.map((c) => (
                  <button
                    key={c.id}
                    className={`dish-color ${dishColor === c.id ? 'on' : ''}`}
                    data-testid={`dish-color-${c.id}`}
                    style={{ background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 60%, ${c.dark})` }}
                    aria-label={`그릇 색 ${c.name}`}
                    aria-pressed={dishColor === c.id}
                    title={c.name}
                    onClick={() => {
                      setDishColor(c.id);
                      sound.play('snap');
                    }}
                  >
                    {dishColor === c.id ? <Icon name="check" size={11} strokeWidth={2.4} /> : null}
                  </button>
                ))}
              </div>
              {step === 'decorate' && toppings.length > 0 && (
                <div className="decorate-hint" data-testid="decorate-hint">
                  쿠키 위 토핑을 누르면 선택돼요 · 크기·각도 조절 후 빼기 · {toppings.length}개 올림
                </div>
              )}
            </div>
          )}
          {/* 667×320 같은 아주 낮은 화면: 긴 안내 알약이 쿠키·딸기를 가리지 않도록 무대 왼쪽 아래에 짧은 안내만 띄운다 */}
          {step === 'decorate' && toppings.length > 0 && (
            <div className="decorate-hint decorate-hint-compact" data-testid="decorate-hint-compact">
              토핑 누르면 선택 · {toppings.length}개 올림
            </div>
          )}
          {step === 'dough' && (
            <div className={`roll-hint ${rollProgress >= 1 ? 'done' : ''}`} data-testid="roll-meter">
              <Icon name={rollProgress >= 1 ? 'check' : 'rotate'} size={14} />
              {rollProgress >= 1 ? '반죽이 쫙 펴졌어요!' : `밀대를 문질러 펴요 ${Math.min(3, Math.floor(rollProgress * 3) + 1)}/3 · ${Math.round(rollProgress * 100)}%`}
            </div>
          )}
          </div>

          {toolsOpen && step === 'dough' && (
            <div className="baker-tools dough-tools" data-testid="dough-tools">
              <div className="baker-tool-scroll">
              <div className="tool-group scroll-x">
                <span className="tool-label">모양</span>
                <div className="shape-row">
                  {BAKER_SHAPES.map((s) => (
                    <button
                      key={s.id}
                      className={`shape-card ${shape === s.id ? 'on' : ''}`}
                      data-testid={`shape-${s.id}`}
                      aria-pressed={shape === s.id}
                      onClick={() => {
                        setShape(s.id);
                        sound.play('snap');
                      }}
                    >
                      <span className="shape-emoji">
                        <Icon name={shapeIcon(s.id)} size={22} />
                      </span>
                      <span className="shape-name">{s.short}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="tool-group">
                <span className="tool-label">반죽색</span>
                <div className="cream-row">
                  {DOUGH_COLORS.map((d) => (
                    <button
                      key={d.id}
                      className={`color-dot ${doughColor === d.id ? 'on' : ''}`}
                      data-testid={`dough-${d.id}`}
                      style={{ background: `radial-gradient(circle at 35% 30%, ${d.light}, ${d.base} 55%, ${d.dark})` }}
                      aria-label={`반죽색 ${d.name}`}
                      aria-pressed={doughColor === d.id}
                      title={d.name}
                      onClick={() => {
                        setDoughColor(d.id);
                        sound.play('snap');
                      }}
                    >
                      {doughColor === d.id ? <Icon name="check" size={13} strokeWidth={2.4} /> : null}
                    </button>
                  ))}
                </div>
              </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="baker-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button
                  className={`btn btn-primary btn-lg tool-next ${rollProgress < 1 ? 'is-locked' : ''}`}
                  data-testid="baker-next-btn"
                  data-ready={rollProgress >= 1 ? 'true' : 'false'}
                  aria-label={rollProgress < 1 ? '오븐에 굽기 (밀대로 반죽을 먼저 펴 주세요)' : '오븐에 굽기'}
                  onClick={goBake}
                >
                  오븐에 굽기 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {toolsOpen && step === 'bake' && (
            <div className="baker-tools bake-tools" data-testid="bake-tools">
              {!bakeLocked ? (
                <>
                  <div className="oven-gauge-wrap">
                    <div className="oven-gauge-labels">
                      <span>몽글</span>
                      <span className="sweet-label">노릇노릇 딱 좋음</span>
                      <span>바삭</span>
                    </div>
                    <div className="oven-gauge" data-testid="oven-gauge">
                      <span className="oven-zone" style={{ left: '28%', width: '44%' }} />
                      <span
                        className={`oven-marker ${isSweetZone(ovenMeter) ? 'sweet' : ''}`}
                        style={{ left: `${Math.round(ovenMeter * 100)}%` }}
                      />
                    </div>
                  </div>
                  <button className="btn btn-rose btn-lg tool-next oven-stop-btn" data-testid="oven-stop-btn" onClick={stopOven}>
                    지금! 멈추기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="baker-quick-btn" onClick={quickComplete}>
                    <Icon name="sparkle" size={14} /> 빠른 완성 (노릇노릇)
                  </button>
                </>
              ) : (
                <>
                  <div className="bake-result" data-testid="bake-result">
                    <span className="bake-emoji">
                      <Icon name={bakeLevelIcon(bake)} size={24} />
                    </span>
                    <span>
                      <b>{BAKE_LEVELS[bake].name}</b>
                      <small>{BAKE_LEVELS[bake].message}</small>
                    </span>
                  </div>
                  <div className="bake-actions">
                    <button className="btn btn-ghost btn-sm" data-testid="oven-retry-btn" onClick={retryBake}>
                      <Icon name="refresh" size={14} /> 다시 굽기
                    </button>
                    <button className="btn btn-primary btn-lg" data-testid="baker-next-btn" onClick={goDecorate}>
                      꾸미러 가기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {toolsOpen && step === 'decorate' && (
            <div className="baker-tools decorate-tools" data-testid="decorate-tools">
              <div className="baker-tool-scroll">
              <div className="tool-group cream-group">
                <span className="tool-label">크림 {selectedCreamDef ? `· ${selectedCreamDef.name}` : '· 없음'}</span>
                <div className="cream-row scroll-x">
                  {CREAMS.map((c) => (
                    <button
                      key={c.id}
                      className={`cream-btn ${cream === c.id ? 'on' : ''}`}
                      data-testid={`cream-${c.id}`}
                      style={{ background: `radial-gradient(circle at 35% 30%, ${c.light}, ${c.base} 60%, ${c.dark})` }}
                      aria-label={c.name}
                      aria-pressed={cream === c.id}
                      title={c.name}
                      onClick={() => applyCream(c.id)}
                    />
                  ))}
                  <button
                    className={`cream-none ${cream === null ? 'on' : ''}`}
                    data-testid="cream-none"
                    onClick={() => applyCream(null)}
                    title="크림 없이"
                  >
                    없음
                  </button>
                </div>
              </div>
              <div className="tool-group topping-group">
                <span className="tool-label">
                  토핑 <small>누르거나 끌어서 올려요 · 크기·각도도 내 마음대로</small>
                </span>
                <div className="topping-row scroll-x">
                  {TOPPINGS.map((t) => (
                    <button
                      key={t.id}
                      className={`topping-btn ${tapTopping === t.id ? 'on' : ''}`}
                      data-testid={`topping-${t.id}`}
                      aria-pressed={tapTopping === t.id}
                      onPointerDown={(e) => onToppingPointerDown(e, t.id)}
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        sound.play('select');
                        setSelectedTopping(null);
                        setTapTopping((cur) => (cur === t.id ? null : t.id));
                      }}
                    >
                      <span className="topping-emoji" aria-hidden="true">
                        {/* 팔레트 아이콘은 항상 기본 크기·0° 고정 (회전·확대는 보드 위 토핑에만 적용) */}
                        <img src={assetUrl(`baker/topping-${t.id}.png`)} alt="" draggable={false} />
                      </span>
                      <span className="topping-name">{t.name}</span>
                    </button>
                  ))}
                </div>
                <div className="topping-tune" role="group" aria-label="토핑 크기와 각도">
                  <span className="tune-label">{selectedToppingDef ? '선택한 토핑' : '새 토핑'}</span>
                  <button className="tune-btn" data-testid="top-size-down" aria-label="토핑 작게" onClick={() => { applyTuneScale(Math.max(0.7, Math.round((tuneScale - 0.15) * 100) / 100)); sound.play('tap'); }}>
                    <Icon name="minus" size={13} /> 작게
                  </button>
                  <span className="tune-val" data-testid="top-size-val">×{tuneScale.toFixed(2)}</span>
                  <button className="tune-btn" data-testid="top-size-up" aria-label="토핑 크게" onClick={() => { applyTuneScale(Math.min(1.6, Math.round((tuneScale + 0.15) * 100) / 100)); sound.play('tap'); }}>
                    <Icon name="plus" size={13} /> 크게
                  </button>
                  <button className="tune-btn" data-testid="top-rot-left" aria-label="토핑 왼쪽으로 돌리기" onClick={() => { applyTuneRot(-45); sound.play('tap'); }}>
                    <Icon name="rotate" size={13} /> 왼쪽
                  </button>
                  <span className="tune-val" data-testid="top-rot-val">{tuneDeg}°</span>
                  <button className="tune-btn" data-testid="top-rot-right" aria-label="토핑 오른쪽으로 돌리기" onClick={() => { applyTuneRot(45); sound.play('tap'); }}>
                    <Icon name="rotate" size={13} /> 오른쪽
                  </button>
                  <button
                    type="button"
                    className="tune-btn tune-remove"
                    data-testid="top-remove-btn"
                    aria-label="선택한 토핑 빼기"
                    disabled={selectedTopping === null}
                    onClick={() => {
                      if (selectedTopping !== null) removeTopping(selectedTopping);
                    }}
                  >
                    <Icon name="trash" size={13} /> 빼기
                  </button>
                </div>
              </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost" data-testid="baker-quick-btn" onClick={quickComplete}>
                  <Icon name="sparkle" size={15} /> 빠른 완성
                </button>
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="baker-complete-btn" onClick={onComplete}>
                  {isFree ? '작품 완성!' : '쿠키 완성!'} <Icon name="sparkle" size={16} />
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
                {missingHasDough && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      cancelOven();
                      setOvenRunning(false);
                      setStep('dough');
                    }}
                  >
                    <Icon name="cookie" size={14} /> 반죽 다시 고르기
                  </button>
                )}
                {missingHasBake && (
                  <button
                    className="btn btn-info btn-sm"
                    onClick={() => {
                      setMissing(null);
                      setStep('bake');
                      startOven();
                    }}
                  >
                    <Icon name="flame" size={14} /> 오븐 다시 굽기
                  </button>
                )}
                <button className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
                  알겠어요!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {dragTopping && (
        <div className="drag-ghost topping-ghost" style={{ left: dragTopping.clientX, top: dragTopping.clientY }} aria-hidden="true">
          <img src={assetUrl(`baker/topping-${dragTopping.id}.png`)} alt="" />
        </div>
      )}

      {exitConfirm && (
        <Modal
          title="만들던 쿠키를 그만둘까요?"
          icon="chef"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 만든 반죽·크림·토핑이 사라져요.</p>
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

      {checkOpen && (
        <Modal
          title={saved ? '앨범에 저장했어요!' : '멋진 작품이 완성됐어요!'}
          icon={saved ? 'book' : 'sparkle'}
          onClose={
            saved
              ? () => { setCheckOpen(false); setCelebrate(false); leaveBaker(); }
              : () => { setCheckOpen(false); setCelebrate(false); }
          }
          lockBackdrop={!saved}
          className="result-card"
          testId="result-modal"
        >
          <div className="result-layout">
            <div className="result-preview">
              <WorkImg payload={payload} size={172} />
              <div className="result-artist">
                <Icon name="palette" size={13} /> {protagonistNameOf(data)}의 작품
              </div>
            </div>
            <div className="result-info">
              <div className="result-order-line">
                <Icon name={isFree ? 'palette' : 'bread'} size={16} /> {orderTitle}
                {!isFree && mission ? ` — ${mission.fromName}의 주문` : ' — 자유 창작'}
              </div>
              {!isFree && checks.length > 0 && (
                <ul className="check-list" data-testid="result-checks">
                  {checks.map((c) => (
                    <li key={c.key} className={c.met ? 'ok' : 'no'}>
                      <Icon name={c.met ? 'check' : 'close'} size={13} strokeWidth={2} />
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={14} />
                      <span>{c.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {isFree && <p className="result-free-note">자유롭게 만든 작품이에요. 어떤 모양도 멋져요!</p>}

              {!saved ? (
                <>
                  <div className="reward-row" data-testid="reward-row">
                    <span className="reward-chip coin" data-testid="reward-coin">
                      <Icon name="coin" size={14} /> +{previewCoins}
                    </span>
                    <span className="reward-chip xp" data-testid="reward-xp">
                      <Icon name="star" size={13} /> +{isFree ? freeXp : mission?.reward.xp ?? 0} XP
                    </span>
                  </div>
                  {previewBonusCoins > 0 && (
                    <div className="reward-breakdown" data-testid="reward-breakdown">
                      <Icon name="sprout" size={13} /> 기본 {previewBaseCoins} + 보너스 {previewBonusCoins} (가게 성장 응원)
                    </div>
                  )}
                  <label className="opt-label" htmlFor="work-name-input">
                    <Icon name="pencil" size={15} /> 작품 이름을 지어 보세요 <span className="opt-hint">(마음대로!)</span>
                  </label>
                  <div className="name-field">
                    <input
                      id="work-name-input"
                      className="text-input"
                      data-testid="work-name-input"
                      value={workName}
                      maxLength={24}
                      placeholder={suggested}
                      onChange={(e) => setWorkName(e.target.value)}
                      onFocus={() => sound.play('select')}
                    />
                    <button className="btn btn-wood btn-round" title="추천 이름 넣기" aria-label="추천 이름 넣기" onClick={() => setWorkName(suggested)}>
                      <Icon name="dice" size={18} />
                    </button>
                  </div>
                  <div className="suggest-line">
                    추천 이름: <b>{suggested}</b> — 마음에 안 들면 직접 지어도 돼요!
                  </div>
                  {saveError && (
                    <div className="save-fail-box" role="alert" data-testid="save-fail-box">
                      <Icon name="warn" size={15} />
                      <span>
                        <b>저장하지 못했어요.</b> 쿠키는 그대로 있으니 다시 눌러 주세요. ({saveError})
                      </span>
                    </div>
                  )}
                  <button className="btn btn-primary btn-lg result-save" data-testid="save-work-btn" disabled={savingNow} onClick={() => void doSave()}>
                    <Icon name="book" size={16} /> {saveError ? '다시 저장' : '작품 앨범에 저장'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm result-edit-close"
                    data-testid="result-edit-close-btn"
                    onClick={() => {
                      setCheckOpen(false);
                      setCelebrate(false);
                    }}
                  >
                    <Icon name="pencil" size={14} /> 편집으로 돌아가기
                  </button>
                  <p className="result-note">저장하면 코인과 경험치를 받고, 앨범에서 다시 꺼내 꾸밀 수 있어요!</p>
                </>
              ) : (
                <div className="saved-box" data-testid="saved-box">
                  {reward?.leveledUp && (
                    <div className="levelup-banner" data-testid="levelup-banner">
                      <Icon name="star" size={16} /> 레벨 업! Lv.{reward.newLevel}이 됐어요!
                    </div>
                  )}
                  <div className="reward-row" data-testid="reward-row">
                    <span className="reward-chip coin" data-testid="reward-coin">
                      <Icon name="coin" size={14} /> +{savedTotalCoins}
                    </span>
                    <span className="reward-chip xp" data-testid="reward-xp">
                      <Icon name="star" size={13} /> +{reward?.xpGained ?? 0} XP
                    </span>
                  </div>
                  {savedBonusCoins > 0 && (
                    <div className="reward-breakdown" data-testid="reward-breakdown">
                      <Icon name="sprout" size={13} /> 기본 {savedBaseCoins} + 보너스 {savedBonusCoins} (가게 성장 응원)
                    </div>
                  )}
                  <div className="saved-name">「{workName.trim() || suggested}」</div>
                  <div className="after-title">
                    <Icon name="heart" size={15} /> 이 작품을 어떻게 할까요?
                  </div>
                  <div className="after-choices">
                    <button
                      className={`after-choice display ${displayedNow ? 'done' : ''}`}
                      data-testid="result-display-btn"
                      onClick={() => void doDisplay()}
                    >
                      <span className="after-ico">
                        <Icon name={displayedNow ? 'check' : 'shop'} size={18} />
                      </span>
                      <span className="after-text">
                        <b>{displayedNow ? `진열장에 전시됨! (${displayCount}/6)` : '진열장에 전시하기'}</b>
                        <small>빵집 진열장에 내 쿠키가 올라가요</small>
                      </span>
                    </button>
                    <button
                      className="after-choice gift"
                      data-testid="result-gift-btn"
                      onClick={() => {
                        sound.play('tap');
                        setGiftPickerOpen((v) => !v);
                      }}
                    >
                      <span className="after-ico">
                        <Icon name="gift" size={18} />
                      </span>
                      <span className="after-text">
                        <b>주민에게 선물하기</b>
                        <small>좋아하는 마음을 받아요 · 호감도 +1</small>
                      </span>
                    </button>
                    <button
                      className="after-choice album"
                      data-testid="result-album-btn"
                      onClick={() => {
                        setCheckOpen(false);
                        setCelebrate(false);
                        openAlbum();
                      }}
                    >
                      <span className="after-ico">
                        <Icon name="book" size={18} />
                      </span>
                      <span className="after-text">
                        <b>앨범에 보관하기</b>
                        <small>앨범에서 언제든 다시 보고 꾸며요</small>
                      </span>
                    </button>
                  </div>
                  {giftPickerOpen && (
                    <div className="gift-picker" data-testid="gift-picker">
                      <div className="gift-picker-title">누구에게 선물할까요?</div>
                      <div className="gift-row">
                        {giftResidents.map((r) => {
                          const key = r.isGuide ? (r.name === '미나' ? 'mina' : 'toto') : 'player';
                          return (
                            <button
                              key={r.id}
                              className="gift-resident"
                              data-testid={`gift-to-${key}`}
                              onClick={() => void doGift(r)}
                            >
                              <AvatarImg appearance={r.appearance} size={50} />
                              <span className="gift-resident-name">{r.name}</span>
                              <span className="gift-affinity">호감도 {r.affinity ?? 0}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {giftMsg && (
                    <div className="gift-reaction" data-testid="gift-reaction">
                      <span className="gift-hearts" aria-hidden="true">
                        <Icon name="heart" size={16} />
                        <Icon name="heart" size={20} />
                        <Icon name="heart" size={14} />
                      </span>
                      <span className="gift-say">
                        <b>{giftMsg.name}</b> 「{giftMsg.line}」
                        <small>호감도 +1 · 보너스 XP +3</small>
                      </span>
                    </div>
                  )}
                  <div className="modal-actions secondary result-secondary">
                    <button
                      className="btn btn-ghost btn-sm"
                      data-testid="result-interior-btn"
                      onClick={() => {
                        setCheckOpen(false);
                        setCelebrate(false);
                        leaveBaker();
                      }}
                    >
                      <Icon name="home" size={14} /> 빵집으로
                    </button>
                    {savedWorkId && (
                      <button
                        className="btn btn-ghost btn-sm"
                        data-testid="result-rework-btn"
                        onClick={() => {
                          setCheckOpen(false);
                          setCelebrate(false);
                          void openBaker('free', savedWorkId, 'baker');
                        }}
                      >
                        <Icon name="refresh" size={14} /> 복사해서 다시 꾸미기
                      </button>
                    )}
                    <button className="btn btn-primary btn-sm" data-testid="result-again-btn" onClick={() => void again()}>
                      <Icon name="sparkle" size={14} /> 한 번 더
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {limitOpen && (
        <WorksLimitModal
          jobLabel="달콤 베이커리"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}
