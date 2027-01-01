import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeVetDraft } from '../domain/activityDrafts';
import { Modal } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import CodexModal from '../components/CodexModal';
import { josa } from '../domain/josa';
import type {
  OrderCheck,
  RewardResult,
  VetAnimalId,
  VetCardId,
  VetEffectTag,
  VetFormula,
  VetHeatId,
  VetIngredientId,
  VetSymptomId,
  VetWorkPayload,
  VetZoneId,
} from '../domain/types';
import {
  ANIMAL_BY_ID,
  INGREDIENT_BY_ID,
  SYMPTOM_BY_ID,
  VET_ANIMALS,
  VET_CARDS,
  VET_EFFECTS,
  VET_FORMS,
  VET_GRIND_LEVELS,
  VET_GRIND_MAX,
  VET_HEATS,
  VET_INGREDIENTS,
  VET_INGREDIENTS as VET_INGREDIENT_LIST,
  VET_MAX_INGREDIENTS,
  VET_MIN_INGREDIENTS,
  VET_ZONES,
  animalDisplayName,
  buildVetOutcome,
  evaluateVetOrder,
  suggestVetTitle,
  summarizeFormula,
  vetPatientOf,
} from '../data/vet';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import {
  orderChipText,
  vetIconName,
  vetMixTabs,
  vetNextBlockReason,
  visibleTab,
  VET_HEAT_FLAMES,
  type VetMixTab,
} from '../domain/v2';
import { potionSpriteUrl } from '../render/vet';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type VetStage = 'scan' | 'mix' | 'result';
const STAGES: Array<{ id: VetStage; label: string }> = [
  { id: 'scan', label: '관찰' },
  { id: 'mix', label: '조제' },
  { id: 'result', label: '완성' },
];

/** 무대 배경(stage-vet.jpg) 비율 — 배경을 cover 로 깔았을 때의 좌표계(장면 프레임)를 f로 맞춘다 */
const VET_SCENE_ASPECT = 1344 / 756;

/**
 * 배경이 cover 로 그려지는 실제 영역(장면 프레임)을 잰다.
 * 프레임 안에서는 % 좌표가 배경 그림(작업대·창문)과 그대로 맞아떨어져서,
 * 동물·영양제·절구를 작업대 상판 위에 정확히 앉힐 수 있다.
 */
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

function VetScene({ children, className }: { children: ReactNode; className?: string }) {
  const { ref, size } = useCoverFrame(VET_SCENE_ASPECT);
  return (
    <div className="vet-stage-scene" ref={ref}>
      <div
        className={`vet-scene-frame ${className ?? ''}`}
        style={{ width: size.w || undefined, height: size.h || undefined, visibility: size.w ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

interface VetDraftData {
  [key: string]: unknown;
  stage: VetStage;
  animal: VetAnimalId;
  scanned: VetZoneId[];
  foundClues: VetSymptomId[];
  ingredients: VetIngredientId[];
  main: VetIngredientId | null;
  grind: number;
  heat: VetHeatId;
  card: VetCardId;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

export default function VetScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'vet') return w.payload as unknown as VetWorkPayload;
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('vet', session);
  const [initialDraft] = useState<VetDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as VetDraftData | undefined) ?? null;
  });

  const [stage, setStage] = useState<VetStage>(initialDraft?.stage ?? (seedWork ? 'result' : 'scan'));
  const [animal, setAnimalState] = useState<VetAnimalId>(initialDraft?.animal ?? seedWork?.animal ?? 'dog');
  const [scanned, setScanned] = useState<VetZoneId[]>(initialDraft?.scanned ?? (seedWork ? VET_ZONES.map((z) => z.id) : []));
  const [foundClues, setFoundClues] = useState<VetSymptomId[]>(
    initialDraft?.foundClues ?? (seedWork ? [...seedWork.clues] : []),
  );
  const [scanningZone, setScanningZone] = useState<VetZoneId | null>(null);
  const [ingredients, setIngredients] = useState<VetIngredientId[]>(
    initialDraft?.ingredients ?? (seedWork ? seedWork.formula.ingredients.filter((id) => id in INGREDIENT_BY_ID) : []),
  );
  const [main, setMain] = useState<VetIngredientId | null>(
    initialDraft?.main ?? seedWork?.formula.main ?? null,
  );
  const [grind, setGrind] = useState<number>(initialDraft?.grind ?? seedWork?.formula.grind ?? 0);
  const [heat, setHeat] = useState<VetHeatId>(initialDraft?.heat ?? seedWork?.formula.heat ?? 'none');
  const [card, setCard] = useState<VetCardId>(initialDraft?.card ?? seedWork?.card ?? 'heart');
  const [grindPulse, setGrindPulse] = useState(0);
  const [codexOpen, setCodexOpen] = useState(false);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  // ── v2.0 작업대 정리: 한 번에 한 도구 그룹만 펼치고, 편집은 되돌리기로 되돌린다 ──
  const [mixTab, setMixTab] = useState<VetMixTab>('ingredient');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  type UndoSnap = { ingredients: VetIngredientId[]; main: VetIngredientId | null; grind: number; heat: VetHeatId; card: VetCardId };
  const [undoStack, setUndoStack] = useState<UndoSnap[]>([]);
  const pushUndo = () => {
    setUndoStack((prev) => [...prev.slice(-29), { ingredients: [...ingredients], main, grind, heat, card }]);
  };
  const undoLast = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setIngredients([...last.ingredients]);
    setMain(last.main);
    setGrind(last.grind);
    setHeat(last.heat);
    setCard(last.card);
    setMissing(null);
    setUndoStack((prev) => prev.slice(0, -1));
    sound.play('page');
  };

  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('vet');
  }, [session, mission, ensureJobMission]);

  // 환자(주문) — 주문 모드면 주문 템플릿의 동물·단서, 자유 창작이면 고른 동물의 기본 단서
  const patient = useMemo(() => {
    if (!isFree && mission) return vetPatientOf(mission.templateId, animal);
    const def = ANIMAL_BY_ID[animal] ?? ANIMAL_BY_ID.dog;
    return { animal: def.id, clues: [...def.defaultClues] };
  }, [isFree, mission, animal]);
  const patientClues = patient.clues;
  const patientAnimal = patient.animal;

  // 주문 환자가 바뀌면 동물을 맞춰 주고 관찰 상태를 초기화한다
  const prevPatientKey = useRef('');
  useEffect(() => {
    const key = `${patientAnimal}|${patientClues.join(',')}`;
    if (prevPatientKey.current === key) return;
    const first = prevPatientKey.current === '';
    prevPatientKey.current = key;
    if (first && initialDraft) return;
    if (first && seedWork) return;
    if (!isFree && mission) {
      setAnimalState(patientAnimal);
      setScanned([]);
      setFoundClues([]);
      setStage('scan');
      setIngredients([]);
      setMain(null);
      setGrind(0);
      setHeat('none');
    }
  }, [patientAnimal, patientClues, initialDraft, seedWork, isFree, mission]);

  useEffect(() => {
    return () => {
      if (scanTimer.current) clearTimeout(scanTimer.current);
    };
  }, []);

  const stateRef = useRef({ stage, animal: patientAnimal, scanned, foundClues, ingredients, main, grind, heat, card });
  stateRef.current = { stage, animal: patientAnimal, scanned, foundClues, ingredients, main, grind, heat, card };

  useEffect(() => {
    (window as unknown as { __MT_VET__?: unknown }).__MT_VET__ = {
      getState: () => {
        const s = stateRef.current;
        return {
          stage: s.stage,
          animal: s.animal,
          scanned: s.scanned,
          foundClues: s.foundClues,
          ingredients: s.ingredients,
          main: s.main,
          grind: s.grind,
          heat: s.heat,
          card: s.card,
          stageLabel: s.stage,
        };
      },
    };
  }, []);

  // 작업 초안 저장 — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: VetDraftData = serializeVetDraft({ stage, animal, scanned, foundClues, ingredients, main, grind, heat, card, workName });
    useGame.getState().setActivityDraft(draftKey, 'vet', d);
  }, [draftKey, saved, stage, animal, scanned, foundClues, ingredients, main, grind, heat, card, workName]);

  if (!data || !session) return null;

  const zoneClue = (zoneId: VetZoneId): VetSymptomId | null =>
    patientClues.find((c) => SYMPTOM_BY_ID[c]?.zone === zoneId) ?? null;
  const allCluesFound = patientClues.every((c) => foundClues.includes(c));
  const cluesFoundCount = patientClues.filter((c) => foundClues.includes(c)).length;

  // 처방 미리보기
  const safeMain: VetIngredientId = main && ingredients.includes(main) ? main : ingredients[0] ?? 'ginseng';
  const formula: VetFormula = { ingredients, main: safeMain, grind, heat };
  const summary = summarizeFormula(formula, patientClues);
  const outcome = buildVetOutcome(patientAnimal, patientClues, formula);
  const payload: VetWorkPayload = { ...outcome, card };
  // 조제실 무대에 앉히는 3D 클레이 영양제 스프라이트(투명 배경, 재료 색으로 틴트)
  const previewUrl = useMemo(() => potionSpriteUrl(payload), [ingredients.join(','), safeMain, grind, heat]);
  const emptyFlaskUrl = useMemo(() => potionSpriteUrl(payload, true), [payload.form]);

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateVetOrder(conditions, payload) : [];
  const sidebarChecks: OrderCheck[] = checks.map((c) => {
    if (c.key.startsWith('clue:')) {
      const id = c.key.slice('clue:'.length);
      return { ...c, met: foundClues.includes(id as VetSymptomId) };
    }
    if (stage === 'scan' && (c.key === 'ingredient' || c.key === 'main' || c.key === 'grind' || c.key === 'heat' || c.key === 'form')) {
      return { ...c, met: false };
    }
    return c;
  });
  const suggested = suggestVetTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'vet');
  const shopName = getShopName(building);
  const codex = data.village.vetCodex ?? [];
  const canPickAnimal = isFree;
  const animalName = animalDisplayName(patientAnimal);

  // ── 관찰(X-레이 스캐너) ──
  const scanZone = (zoneId: VetZoneId) => {
    if (scanningZone || scanned.includes(zoneId)) return;
    setScanningZone(zoneId);
    sound.play('stetho');
    scanTimer.current = setTimeout(() => {
      const clue = zoneClue(zoneId);
      setScanned((prev) => (prev.includes(zoneId) ? prev : [...prev, zoneId]));
      if (clue) {
        setFoundClues((prev) => (prev.includes(clue) ? prev : [...prev, clue]));
        sound.play('sparkle');
      } else {
        sound.play('tap');
      }
      setScanningZone(null);
    }, 380);
  };
  const chooseAnimal = (id: VetAnimalId) => {
    if (!canPickAnimal) return;
    setAnimalState(id);
    setScanned([]);
    setFoundClues([]);
    setIngredients([]);
    setMain(null);
    setGrind(0);
    setHeat('none');
    setStage('scan');
    sound.play('select');
  };

  // ── 조제 (재료 · 절구 · 플라스크) ──
  const toggleIngredient = (id: VetIngredientId) => {
    if (ingredients.includes(id)) {
      pushUndo();
      const next = ingredients.filter((x) => x !== id);
      setIngredients(next);
      if (main === id) setMain(next[0] ?? null);
      sound.play('remove');
      return;
    }
    if (ingredients.length >= VET_MAX_INGREDIENTS) {
      sound.play('softError');
      setToast('재료는 세 가지까지! 하나를 빼고 넣어 봐요.', 'info', 'soft');
      return;
    }
    pushUndo();
    setIngredients([...ingredients, id]);
    if (!main) setMain(id);
    sound.play('pop');
  };
  const pickMain = (id: VetIngredientId) => {
    if (main === id) return;
    pushUndo();
    setMain(id);
    sound.play('snap');
  };
  const poundMortar = () => {
    if (ingredients.length === 0) {
      sound.play('softError');
      setToast('먼저 절구에 재료를 넣어 봐! 위 재료 칩을 눌러 골라.', 'info', 'soft');
      return;
    }
    if (grind >= VET_GRIND_MAX) {
      sound.play('softError');
      setToast('이미 곱게 빻았어! 더 빻으려면 절구를 비워.', 'info', 'soft');
      return;
    }
    pushUndo();
    setGrind(Math.min(VET_GRIND_MAX, grind + 1));
    setGrindPulse((n) => n + 1);
    sound.play('stamp');
  };
  const clearMortar = () => {
    if (grind === 0) return;
    pushUndo();
    setGrind(0);
    sound.play('remove');
  };
  const chooseHeat = (id: VetHeatId) => {
    if (id === heat) return;
    pushUndo();
    setHeat(id);
    sound.play(id === 'high' ? 'ovenStart' : id === 'none' ? 'tap' : 'water');
  };

  const goMix = () => {
    if (!allCluesFound) {
      sound.play('softError');
      setToast('아직 단서를 다 찾지 못했어요! 몸의 5곳을 모두 스캔해 봐요.', 'info', 'soft');
      return;
    }
    sound.play('page');
    setStage('mix');
  };
  const goResult = () => {
    if (ingredients.length < VET_MIN_INGREDIENTS) {
      sound.play('softError');
      setToast('재료를 두 가지 이상 넣어야 영양제가 돼요!', 'info', 'soft');
      return;
    }
    sound.play('heal');
    setStage('result');
  };

  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateVetOrder(conditions, payload);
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

  const quickFill = () => {
    setMoreOpen(false);
    pushUndo();
    if (stage === 'scan') {
      const allZones = VET_ZONES.map((z) => z.id);
      setScanned(allZones);
      setFoundClues([...patientClues]);
      setScanningZone(null);
      sound.play('sparkle');
      setStage('mix');
      return;
    }
    if (stage === 'mix') {
      // 단서에 맞는 재료를 골라 채운다
      const picks: VetIngredientId[] = [];
      for (const c of patientClues) {
        const tag = SYMPTOM_BY_ID[c]?.tag;
        const ing = VET_INGREDIENT_LIST.find((i) => i.tag === tag && !picks.includes(i.id));
        if (ing && picks.length < VET_MAX_INGREDIENTS) picks.push(ing.id);
      }
      while (picks.length < VET_MIN_INGREDIENTS) {
        const extra = VET_INGREDIENT_LIST.find((i) => !picks.includes(i.id));
        if (!extra) break;
        picks.push(extra.id);
      }
      setIngredients(picks);
      setMain(picks[0] ?? null);
      setGrind(2);
      setHeat('mid');
      sound.play('heal');
      setStage('result');
      return;
    }
    onComplete();
  };

  /** 더보기 — 조제한 재료를 모두 비운다 */
  const clearMix = () => {
    setMoreOpen(false);
    pushUndo();
    setIngredients([]);
    setMain(null);
    setGrind(0);
    setHeat('none');
    setMixTab('ingredient');
    sound.play('remove');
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
      const d: VetDraftData = serializeVetDraft({ stage, animal, scanned, foundClues, ingredients, main, grind, heat, card, workName });
      useGame.getState().setActivityDraft(draftKey, 'vet', d);
    }
    openAlbum({ returnToActivity: true });
  };

  const resetForNew = () => {
    useGame.getState().clearActivityDraft(draftKey);
    setStage('scan');
    setAnimalState('dog');
    setScanned([]);
    setFoundClues([]);
    setScanningZone(null);
    setIngredients([]);
    setMain(null);
    setGrind(0);
    setHeat('none');
    setCard('heart');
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
    else await openBaker('order', null, 'vet');
  };

  const hasWork = !seedWork && (stage !== 'scan' || scanned.length > 0 || foundClues.length > 0 || ingredients.length > 0);
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  // 단서별 효과 충족 여부
  const clueCoverage = patientClues.map((c) => {
    const sym = SYMPTOM_BY_ID[c];
    const tag = sym?.tag as VetEffectTag;
    return { clue: c, sym, covered: summary.tags.includes(tag), effect: VET_EFFECTS[tag] };
  });
  const effectTags = summary.tags;

  const cluesLeft = patientClues.length - cluesFoundCount;
  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(sidebarChecks);
  const blockReason = vetNextBlockReason(stage, { cluesLeft, ingredients: ingredients.length, unmet: unmetCount });
  const vetTabs = vetMixTabs(ingredients.length);
  const mixTabNow = visibleTab<VetMixTab>(mixTab, vetTabs, 'ingredient');
  const quickLabel = stage === 'scan' ? '빠르게 스캔' : stage === 'mix' ? '빠르게 조제' : '빠르게 완성';
  const formName = VET_FORMS[summary.form].name;
  const speech =
    stage === 'scan'
      ? allCluesFound
        ? `${animalName} 단서를 다 찾았어!`
        : '몸 5곳을 눌러 단서를 찾아'
      : stage === 'mix'
        ? ingredients.length === 0
          ? '재료를 2~3가지 골라 봐'
          : `${formName}${josa(formName, '이/가')} 될 거야`
        : '';
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div className="screen baker-screen activity-screen vet-screen vet-lab vet-v2" data-testid="vet-screen" data-stage={stage}>
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="vet-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="약국 순서">
            {STAGES.map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${stage === s.id ? 'now' : ''} ${STAGES.findIndex((x) => x.id === stage) > i ? 'done' : ''}`}
                data-testid={`vet-stage-${s.id}`}
                aria-current={stage === s.id ? 'step' : undefined}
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
            data-testid="vet-undo-btn"
            disabled={undoStack.length === 0}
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
            data-testid="vet-more-btn"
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
          <div className="village-menu-panel v2-more-panel" data-testid="vet-more-panel" role="menu" aria-label="더보기">
            <button type="button" className="village-menu-item" data-testid="vet-codex-btn" role="menuitem" onClick={() => { setMoreOpen(false); sound.play('page'); setCodexOpen(true); }}>
              <Icon name="book" size={18} /> 도감 {codex.length}
            </button>
            {isFree && (
              <button type="button" className="village-menu-item" data-testid="vet-quick-btn" role="menuitem" onClick={quickFill}>
                <Icon name="sparkle" size={18} /> {quickLabel}
              </button>
            )}
            {ingredients.length > 0 && (
              <button type="button" className="village-menu-item" data-testid="vet-clear-btn" role="menuitem" onClick={clearMix}>
                <Icon name="undo" size={18} /> 재료 비우기
              </button>
            )}
          </div>
        </>
      )}

      <div className="baker-body v2-body">
        <div className={`baker-stage-wrap v2-stage-wrap ${!isFree && mission && stage !== 'result' ? 'has-order-chip' : ''}`}>
          {!isFree && mission && stage !== 'result' && (
            <div className="v2-top-chips">
              <button
                type="button"
                className="v2-order-chip"
                data-testid="vet-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="paw" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          {/* ── 1단계: X-레이 스캐너 관찰 ── */}
          {stage === 'scan' && (
            <div className="activity-stage vet-stage xray-stage v2-stage" data-scanning={scanningZone ? 'true' : 'false'} style={{ backgroundImage: `url(${assetUrl('img/stage-vet.jpg')})` }}>
              <div className="vet-speech" data-testid="vet-speech">
                {speech}
              </div>
              <VetScene>
                {/* 작업대 상판 위에 앉은 동물 친구 — 접지 그림자 포함 */}
                <div className="vet-animal vet-animal-scan">
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img src={assetUrl(`vet/animal-${patientAnimal}.png`)} alt={animalName} className="vet-animal-img" data-testid="vet-animal-img" draggable={false} />
                  <div className="xray-scanline" aria-hidden="true" />
                </div>
                {/* 스캔 부위 핀 — 몸 밖에 두고 점선으로 몸의 부위를 가리킨다 */}
                <svg className="xray-links" viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true">
                  {VET_ZONES.map((z) => {
                    const isScanned = scanned.includes(z.id);
                    const clue = zoneClue(z.id);
                    return (
                      <line
                        key={z.id}
                        x1={z.x * 1.6}
                        y1={z.y * 0.9}
                        x2={z.ax * 1.6}
                        y2={z.ay * 0.9}
                        className={`xray-link ${isScanned ? 'done' : ''} ${isScanned && clue ? 'has-clue' : ''}`}
                      />
                    );
                  })}
                </svg>
                {VET_ZONES.map((z) => {
                  const isScanned = scanned.includes(z.id);
                  return <span key={`dot-${z.id}`} className={`xray-dot ${isScanned ? 'scanned' : ''}`} style={{ left: `${z.ax}%`, top: `${z.ay}%` }} aria-hidden="true" />;
                })}
                {VET_ZONES.map((z) => {
                  const isScanned = scanned.includes(z.id);
                  const isScanning = scanningZone === z.id;
                  const clue = zoneClue(z.id);
                  const sym = clue ? SYMPTOM_BY_ID[clue] : null;
                  return (
                    <button
                      key={z.id}
                      className={`xray-zone ${isScanned ? 'scanned' : ''} ${isScanning ? 'scanning' : ''} ${isScanned && clue ? 'has-clue' : ''} ${isScanned && !clue ? 'clean' : ''}`}
                      style={{ left: `${z.x}%`, top: `${z.y}%` }}
                      data-testid={`xray-zone-${z.id}`}
                      data-scanned={isScanned ? 'true' : 'false'}
                      data-clue={isScanned && clue ? clue : ''}
                      disabled={isScanned || !!scanningZone}
                      onClick={() => scanZone(z.id)}
                      aria-label={`${z.label} 부위 스캔`}
                    >
                      {isScanning ? (
                        <span className="xray-zone-ico"><Icon name="search" size={14} /></span>
                      ) : isScanned && sym ? (
                        <span className="xray-zone-ico clue">{sym.asset ? <img src={assetUrl(`vet/${sym.asset}.png`)} alt="" draggable={false} /> : <Icon name={vetIconName('symptom', sym.id)} size={16} />}</span>
                      ) : isScanned ? (
                        <span className="xray-zone-ico ok">
                          <Icon name="check" size={13} strokeWidth={2.4} />
                        </span>
                      ) : (
                        <span className="xray-zone-ico"><Icon name="search" size={14} /></span>
                      )}
                      <span className="xray-zone-label">{isScanned && sym ? sym.short : isScanned ? '이상 없음' : z.label}</span>
                    </button>
                  );
                })}
              </VetScene>
              {foundClues.length > 0 && (
                <div className="xray-findings" data-testid="xray-findings">
                  {foundClues.map((c) => {
                    const sym = SYMPTOM_BY_ID[c];
                    return (
                      <span key={c} className="xray-finding" data-testid={`xray-finding-${c}`}>
                        <b>
                          {sym.asset ? <img className="xray-finding-ico" src={assetUrl(`vet/${sym.asset}.png`)} alt="" draggable={false} /> : <Icon name={vetIconName('symptom', sym.id)} size={14} />} {sym.label}
                        </b>
                        <small>{sym.finding}</small>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── 2단계: 약국 조제 (재료 · 절구 · 플라스크) ── */}
          {stage === 'mix' && (
            <div className="activity-stage vet-stage potion-stage v2-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-vet.jpg')})` }}>
              <div className="vet-speech" data-testid="vet-speech">
                {speech}
              </div>
              <VetScene>
                {/* 작업대 위 세 주인공 — 동물 · 영양제(빈 플라스크) · 절구 */}
                <div className="vet-animal vet-animal-mix">
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img src={assetUrl(`vet/animal-${patientAnimal}.png`)} alt={animalName} className="vet-animal-img" draggable={false} />
                </div>
                <div className={`vet-potion ${ingredients.length === 0 ? 'is-empty' : ''}`}>
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img src={ingredients.length === 0 ? emptyFlaskUrl : previewUrl} alt="조제 중인 영양제" data-testid="vet-potion-preview" draggable={false} />
                </div>
                <div className="vet-mortar" data-testid="vet-mortar" data-grind={grind}>
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img
                    key={grindPulse}
                    src={assetUrl('vet2/mortar.png')}
                    alt="절구"
                    className={`vet-mortar-img ${grindPulse ? 'pounded' : ''}`}
                    draggable={false}
                  />
                </div>
                {/* 재료를 골랐을 때만 이름표 — 빈 상태 배지는 두지 않는다 */}
                {ingredients.length > 0 && (
                  <>
                    <div className="vet-stage-label potion-label" data-testid="vet-remedy-name">{summary.name}</div>
                    <div className="vet-stage-label mortar-label">
                      <span className="mortar-dots" aria-hidden="true">
                        {[1, 2, 3].map((n) => (
                          <i key={n} className={grind >= n ? 'on' : ''} />
                        ))}
                      </span>
                      절구 {VET_GRIND_LEVELS[grind]?.name}
                    </div>
                  </>
                )}
              </VetScene>
              <div className="potion-clue-mini">
                {clueCoverage.map((c) => (
                  <span key={c.clue} className={`potion-clue-dot ${c.covered ? 'ok' : ''}`} title={c.sym?.short}>
                    {c.covered ? <Icon name="check" size={11} strokeWidth={2.4} /> : <Icon name="close" size={11} strokeWidth={2.2} />} {c.sym?.short}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* ── 3단계: 결과 · 코믹 반전 리액션 · 기념 카드 ── */}
          {stage === 'result' && (
            <div className="activity-stage vet-stage potion-stage result-stage v2-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-vet.jpg')})` }}>
              <VetScene>
                <div className="vet-animal vet-animal-result">
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img src={assetUrl(`vet/animal-${patientAnimal}.png`)} alt={animalName} className="vet-animal-img vet-result-animal" draggable={false} />
                </div>
                <div className="vet-potion vet-potion-result">
                  <span className="vet-contact-shadow" aria-hidden="true" />
                  <img src={previewUrl} alt="완성한 영양제" data-testid="vet-result-potion" draggable={false} />
                </div>
              </VetScene>
              <div className={`vet-reaction-card ${outcome.matched ? 'great' : 'oops'}`} data-testid="vet-reaction" data-mood={outcome.matched ? 'great' : 'oops'}>
                <b data-testid="vet-reaction-title">{outcome.reactionTitle}</b>
                <span data-testid="vet-reaction-line">{outcome.reactionLine}</span>
              </div>
              <div className="vet-potion-meta">
                <b data-testid="vet-result-name">{outcome.remedyName}</b>
                <div className="vet-effect-chips">
                  <span className="vet-effect-chip form">
                    <Icon name={vetIconName('form', summary.form)} size={14} /> {formName}
                  </span>
                  {effectTags.map((t) => (
                    <span key={t} className="vet-effect-chip" style={{ background: `${VET_EFFECTS[t].color}33` }}>
                      <Icon name={vetIconName('tag', t)} size={14} /> {VET_EFFECTS[t].label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 완성 화면 — 위쪽에 반전 리액션 카드·영양제 이름표가 있어 주문 칩은 무대 아래 한 줄 띠로 */}
          {!isFree && mission && stage === 'result' && (
            <div className="v2-order-bar">
              <button
                type="button"
                className="v2-order-chip"
                data-testid="vet-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="paw" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray" data-testid="vet-tray" data-stage={stage}>
            {stage === 'scan' && (
              <div className="v2-tray-row">
                <div className="v2-tray-options" data-testid="vet-scan-tools">
                    {canPickAnimal && (
                      <>
                        <span className="v2-tray-label">돌볼 동물</span>
                        {VET_ANIMALS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className={`v2-pick v2-animal-pick ${patientAnimal === a.id ? 'on' : ''}`}
                            data-testid={`vet-animal-${a.id}`}
                            aria-pressed={patientAnimal === a.id}
                            onClick={() => chooseAnimal(a.id)}
                          >
                            <img src={assetUrl(`vet/animal-${a.id}.png`)} alt="" draggable={false} />
                            <span className="v2-pick-name">{a.kind} {a.name}</span>
                          </button>
                        ))}
                        <span className="v2-tray-sep" aria-hidden="true" />
                      </>
                    )}
                    <span className="v2-tray-label">찾은 단서 {cluesFoundCount}/{patientClues.length}</span>
                    {patientClues.map((c) => {
                      const sym = SYMPTOM_BY_ID[c];
                      const found = foundClues.includes(c);
                      return (
                        <span key={c} className={`v2-clue-chip ${found ? 'found' : ''}`} data-testid={`clue-chip-${c}`} data-found={found ? 'true' : 'false'}>
                          {found ? sym?.short : '???'}
                        </span>
                      );
                    })}
                </div>
                <div className="v2-tray-action v2-scan-action">
                  {blockReason && <span className="v2-block-hint" data-testid="vet-block-hint">{blockReason}</span>}
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="vet-next-btn"
                    data-step="scan"
                    onClick={goMix}
                  >
                    조제실로 가기 <Icon name="arrowRight" size={16} />
                  </button>
                </div>
              </div>
            )}

            {stage === 'mix' && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="조제 도구">
                    {vetTabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={mixTabNow === t}
                        className={`v2-tray-tab ${mixTabNow === t ? 'on' : ''}`}
                        data-testid={`vet-tab-${t}`}
                        onClick={() => { sound.play('tap'); setMixTab(t); }}
                      >
                        {t === 'ingredient' ? '재료' : t === 'main' ? '주 재료' : t === 'grind' ? '빻기' : '불'}
                      </button>
                    ))}
                  </div>
                  <div className="v2-tray-action">
                    {blockReason && <span className="v2-block-hint" data-testid="vet-block-hint">{blockReason}</span>}
                    <button type="button" className="v2-ghost-btn" data-testid="vet-prev-btn" onClick={() => { sound.play('page'); setStage('scan'); }}>
                      <Icon name="arrowLeft" size={14} /> 관찰
                    </button>
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="vet-next-btn"
                      data-step="mix"
                      onClick={goResult}
                    >
                      영양제 완성 <Icon name="sparkle" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={mixTabNow}>
                  {mixTabNow === 'ingredient' && (
                    <div className="v2-tray-options" data-testid="vet-mix-tools">
                      <span className="v2-tray-label">재료 {ingredients.length}/{VET_MAX_INGREDIENTS}</span>
                      {VET_INGREDIENTS.map((ing) => {
                        const on = ingredients.includes(ing.id);
                        return (
                          <button
                            key={ing.id}
                            type="button"
                            className={`v2-pick v2-ing-pick ${on ? 'on' : ''}`}
                            data-testid={`vet-ing-${ing.id}`}
                            aria-pressed={on}
                            title={ing.hint}
                            onClick={() => toggleIngredient(ing.id)}
                          >
                            <Icon name={vetIconName('ingredient', ing.id)} size={18} />
                            <span className="v2-pick-name">{ing.name}</span>
                            <small className="v2-pick-sub">{VET_EFFECTS[ing.tag].label}</small>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {mixTabNow === 'main' && (
                    <div className="v2-tray-options" data-testid="vet-main-group">
                      <span className="v2-tray-label">주 재료</span>
                      {ingredients.map((id) => {
                        const def = INGREDIENT_BY_ID[id];
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`v2-pick ${safeMain === id ? 'on' : ''}`}
                            data-testid={`vet-main-${id}`}
                            aria-pressed={safeMain === id}
                            onClick={() => pickMain(id)}
                          >
                            <Icon name={vetIconName('ingredient', id)} size={18} />
                            <span className="v2-pick-name">{def.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {mixTabNow === 'grind' && (
                    <div className="v2-tray-options" data-testid="vet-grind-group">
                      <button type="button" className="v2-pick v2-grind-btn" data-testid="vet-grind-btn" onClick={poundMortar}>
                        <Icon name="jar" size={18} />
                        <span className="v2-pick-name">쿵! 빻기 {grind}/{VET_GRIND_MAX}</span>
                      </button>
                      <button type="button" className="v2-ghost-btn" data-testid="vet-grind-clear-btn" onClick={clearMortar} disabled={grind === 0}>
                        <Icon name="undo" size={13} /> 절구 비우기
                      </button>
                      <span className="v2-tray-note">{VET_GRIND_LEVELS[grind]?.name} — {VET_GRIND_LEVELS[grind]?.desc}</span>
                    </div>
                  )}
                  {mixTabNow === 'heat' && (
                    <div className="v2-tray-options" data-testid="vet-heat-group">
                      {VET_HEATS.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          className={`v2-pick v2-heat-pick ${heat === h.id ? 'on' : ''}`}
                          data-testid={`vet-heat-${h.id}`}
                          aria-pressed={heat === h.id}
                          title={h.hint}
                          onClick={() => chooseHeat(h.id)}
                        >
                          <span className="v2-heat-ico" aria-hidden="true">
                            {h.id === 'none' ? (
                              <Icon name="snowflake" size={16} />
                            ) : (
                              Array.from({ length: VET_HEAT_FLAMES[h.id] ?? 1 }).map((_, i) => <Icon key={i} name="flame" size={14} />)
                            )}
                          </span>
                          <b>{h.name}</b> <small>{h.temp}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {stage === 'result' && (
              <>
                <div className="v2-tray-row">
                  <div className="v2-tray-options" data-testid="vet-result-tools">
                    <span className="v2-tray-label">단서 맞춤</span>
                    {clueCoverage.map((c) => (
                      <span key={c.clue} className={`v2-cover-chip ${c.covered ? 'ok' : 'no'}`} data-testid={`vet-cover-${c.clue}`} data-covered={c.covered ? 'true' : 'false'}>
                        <Icon name={c.covered ? 'check' : 'close'} size={12} strokeWidth={2.2} /> {c.sym?.short} → <Icon name={vetIconName('tag', c.effect.id)} size={14} /> {c.effect.label}
                      </span>
                    ))}
                    <span className="v2-tray-sep" aria-hidden="true" />
                    <span className="v2-tray-label">기념 카드</span>
                    {VET_CARDS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`v2-pick v2-card-pick ${card === c.id ? 'on' : ''}`}
                        data-testid={`vet-card-${c.id}`}
                        aria-pressed={card === c.id}
                        title={c.hint}
                        onClick={() => {
                          if (card !== c.id) pushUndo();
                          setCard(c.id);
                          sound.play('snap');
                        }}
                      >
                        <img src={assetUrl(`vet/card-${c.id}.png`)} alt="" draggable={false} />
                        <span className="v2-pick-name">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="v2-tray-foot">
                  {blockReason && <span className="v2-block-hint" data-testid="vet-block-hint">{blockReason}</span>}
                  <button type="button" className="v2-ghost-btn" data-testid="vet-edit-btn" onClick={() => { sound.play('page'); setStage('mix'); }}>
                    <Icon name="pencil" size={14} /> 다시 조제
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="vet-complete-btn"
                    onClick={onComplete}
                  >
                    {isFree ? '작품 완성!' : '처방 완성!'} <Icon name="sparkle" size={16} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="paw" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="vet-order-modal">
          <p className="modal-text soft">
            {mission.fromName}의 부탁 · <span data-testid="order-title-short">{`${animalName} 진료`}</span>
          </p>
          <ul className="cond-list">
            {sidebarChecks.map((c) => (
              <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                <span className="cond-mark" aria-hidden="true">{c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}</span>
                <span className="cond-ico" aria-hidden="true"><Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} /></span>
                <span className="cond-text"><b>{c.label}</b><small>{c.hint}</small></span>
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="vet-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="paw" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
          <ul className="missing-list">
            {missing.map((m) => (
              <li key={m.key}>
                <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-info btn-sm"
              onClick={() => {
                setMissing(null);
                setStage('mix');
              }}
            >
              <Icon name="search" size={14} /> 조제실로 돌아가기
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
              알겠어요!
            </button>
          </div>
        </Modal>
      )}

      <WorkResultModal
        open={checkOpen}
        jobId="vet"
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
          if (wid) void openBaker('free', wid, 'vet');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      <CodexModal open={codexOpen} codex={codex} onClose={() => setCodexOpen(false)} shopName={shopName} />

      {limitOpen && (
        <WorksLimitModal
          jobLabel={shopName}
          onClose={() => setLimitOpen(false)}
          onContinue={() => setLimitOpen(false)}
          onCleanup={limitCleanup}
        />
      )}

      {exitConfirm && (
        <Modal
          title="조제를 그만둘까요?"
          icon="paw"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 찾은 단서·조제 기록이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 조제하기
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
    </div>
  );
}
