import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeFarmerDraft } from '../domain/activityDrafts';
import { Modal } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import FarmerCodexModal from '../components/FarmerCodexModal';
import type {
  FarmerBaseCropId,
  FarmerBasketId,
  FarmerCropId,
  FarmerGridId,
  FarmerRibbonId,
  FarmerTagId,
  FarmerTileState,
  FarmerCross,
  FarmerWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  BASKET_BY_ID,
  CROP_BY_ID,
  DEFAULT_FARMER_GRID,
  FARMER_BASE_CROP_IDS,
  FARMER_BASE_CROPS,
  FARMER_BASKETS,
  FARMER_GRIDS,
  FARMER_RIBBONS,
  FARMER_TAGS,
  GRID_BY_ID,
  HYBRID_BY_ID,
  RIBBON_BY_ID,
  TAG_BY_ID,
  applyFarmerSolution,
  buildFarmerPuzzle,
  computeFarmerWater,
  crossSeeds,
  evaluateFarmerOrder,
  farmerSurpriseOf,
  isFarmerPuzzleSolved,
  sanitizeFarmerPayload,
  suggestFarmerTitle,
} from '../data/farmer';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import {
  FARMER_HARVEST_TABS,
  FARMER_HARVEST_TAB_LABEL,
  FARMER_PLANT_TABS,
  FARMER_PLANT_TAB_LABEL,
  farmerNextBlockReason,
  orderChipText,
  visibleTab,
  type FarmerHarvestTab,
  type FarmerPlantTab,
} from '../domain/v2';
import { farmerCropAsset, farmerPestAsset, farmerPipeAsset, farmerStageAsset } from '../render/farmer';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Step = 1 | 2 | 3;
type FarmerTab = FarmerPlantTab | FarmerHarvestTab;

/** 무대 배경(stage-farmer.jpg) 비율 — 배경을 cover 로 깔았을 때의 좌표계(장면 프레임)를 맞춘다 */
const FARMER_SCENE_ASPECT = 1344 / 756;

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

function FarmerScene({ children, className }: { children: ReactNode; className?: string }) {
  const { ref, size } = useCoverFrame(FARMER_SCENE_ASPECT);
  return (
    <div className="farmer-scene" ref={ref}>
      <div
        className={`farmer-scene-frame ${className ?? ''}`}
        style={{ width: size.w || undefined, height: size.h || undefined, visibility: size.w ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function puzzleSeedFor(baseSeed: number, gridId: FarmerGridId): number {
  const gi = Math.max(0, FARMER_GRIDS.findIndex((g) => g.id === gridId));
  return (baseSeed + gi * 1013) | 0;
}

/** 밭에 심은 작물 목록 (밭 타일 순서) */
function plotEntries(tiles: FarmerTileState[]): Array<{ idx: number; crop: FarmerCropId | null }> {
  const out: Array<{ idx: number; crop: FarmerCropId | null }> = [];
  tiles.forEach((t, i) => {
    if (t.kind === 'plot') out.push({ idx: i, crop: t.crop ?? null });
  });
  return out;
}

interface FarmerDraftData {
  [key: string]: unknown;
  step: Step;
  gridId: FarmerGridId;
  baseSeed: number;
  tiles: FarmerTileState[];
  a: FarmerBaseCropId;
  b: FarmerBaseCropId;
  harvested: FarmerCropId[];
  harvestedPlots: number[];
  growth: Record<number, number>;
  pestsCleared: number;
  basket: FarmerBasketId;
  ribbon: FarmerRibbonId;
  tag: FarmerTagId;
  growthDone: boolean;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

function cloneTiles(tiles: FarmerTileState[]): FarmerTileState[] {
  return tiles.map((t) => ({ ...t }));
}

export default function FarmerScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'farmer') {
        return sanitizeFarmerPayload(w.payload as unknown as FarmerWorkPayload);
      }
    }
    return null;
  }, [session, data]);
  const seedV2 = !!seedWork && seedWork.rev === 2;

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('farmer', session);
  const [initialDraft] = useState<FarmerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FarmerDraftData | undefined) ?? null;
  });

  const missionSeed = mission?.templateId ? hashSeed(`farmer:${mission.templateId}`) : hashSeed(`free:${session?.seedWorkId ?? 'new'}`);
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedV2 ? 3 : 1));
  const [gridId, setGridId] = useState<FarmerGridId>(
    initialDraft?.gridId ?? (seedV2 && seedWork?.gridId ? seedWork.gridId : DEFAULT_FARMER_GRID),
  );
  const [baseSeed, setBaseSeed] = useState<number>(initialDraft?.baseSeed ?? missionSeed);
  const puzzle = useMemo(() => buildFarmerPuzzle(gridId, puzzleSeedFor(baseSeed, gridId)), [gridId, baseSeed]);
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;
  const gridDef = GRID_BY_ID[gridId] ?? FARMER_GRIDS[0];

  const [a, setA] = useState<FarmerBaseCropId>(
    initialDraft?.a ?? (seedV2 && seedWork?.cross ? (seedWork.cross.a as FarmerBaseCropId) : 'strawberry'),
  );
  const [b, setB] = useState<FarmerBaseCropId>(
    initialDraft?.b ?? (seedV2 && seedWork?.cross ? (seedWork.cross.b as FarmerBaseCropId) : 'tomato'),
  );
  const cross: FarmerCross = useMemo(() => crossSeeds(a, b), [a, b]);

  const [tiles, setTiles] = useState<FarmerTileState[]>(() => {
    if (initialDraft?.tiles && initialDraft.tiles.length === puzzle.tiles.length) return cloneTiles(initialDraft.tiles);
    if (seedV2 && seedWork?.tiles && seedWork.tiles.length === puzzle.tiles.length) return cloneTiles(seedWork.tiles);
    return cloneTiles(puzzle.tiles);
  });
  const [harvested, setHarvested] = useState<FarmerCropId[]>(() => initialDraft?.harvested ?? (seedV2 ? [...(seedWork?.harvested ?? [])] : []));
  const [harvestedPlots, setHarvestedPlots] = useState<number[]>(() => initialDraft?.harvestedPlots ?? []);
  const [growth, setGrowth] = useState<Record<number, number>>(() => {
    if (initialDraft?.growth) return { ...initialDraft.growth };
    if (seedV2) {
      const g: Record<number, number> = {};
      plotEntries(seedWork?.tiles ?? []).forEach((p) => {
        g[p.idx] = 3;
      });
      return g;
    }
    return {};
  });
  const [pestsCleared, setPestsCleared] = useState<number>(initialDraft?.pestsCleared ?? (seedV2 ? seedWork?.pestsCleared ?? 0 : 0));
  const [basket, setBasket] = useState<FarmerBasketId>(initialDraft?.basket ?? seedWork?.basket ?? 'wicker');
  const [ribbon, setRibbon] = useState<FarmerRibbonId>(initialDraft?.ribbon ?? seedWork?.ribbon ?? 'pink');
  const [tag, setTag] = useState<FarmerTagId>(initialDraft?.tag ?? seedWork?.tag ?? 'heart');
  const [growthDone, setGrowthDone] = useState<boolean>(initialDraft?.growthDone ?? seedV2);
  const [history, setHistory] = useState<{ tiles: FarmerTileState[]; cleared: number }[]>([]);
  const [burst, setBurst] = useState<{ idx: number; kind: 'water' | 'pop' | 'pest' } | null>(null);
  /** 1단계에서 마지막으로 누른 밭 칸 — 이름표는 이 칸에만 보여 이웃 칸을 가리지 않는다 */
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [plantAllConfirm, setPlantAllConfirm] = useState(false);

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  // ── v2.0 작업대 정리: 한 번에 한 도구 그룹만 펼치고, 편집은 되돌리기로 되돌린다 ──
  const [tab, setTab] = useState<FarmerTab>('seedA');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);

  const growTimers = useRef<number[]>([]);
  /** 화면에 처음 들어왔을 때의 초안 스냅샷 — 1단계에서 씨앗·밭을 바꿨으면 이탈 확인을 띄운다 */
  const initialSnapRef = useRef<string | null>(null);
  const stateRef = useRef({ step, gridId, tiles, a, b, cross, harvested, harvestedPlots, growth, pestsCleared, basket, ribbon, tag, growthDone });
  stateRef.current = { step, gridId, tiles, a, b, cross, harvested, harvestedPlots, growth, pestsCleared, basket, ribbon, tag, growthDone };

  const water = useMemo(() => computeFarmerWater(tiles, gridDef.cols, gridDef.rows), [tiles, gridDef.cols, gridDef.rows]);
  const plots = useMemo(() => plotEntries(tiles), [tiles]);
  const plantedCount = plots.filter((p) => p.crop !== null).length;
  const allPlanted = plots.length > 0 && plantedCount === plots.length;
  const pestsRemaining = tiles.filter((t) => t.pest).length;
  const solved = isFarmerPuzzleSolved(tiles, gridDef.cols, gridDef.rows);

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('farmer');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_FARMER__?: unknown }).__MT_FARMER__ = {
      getState: () => {
        const s = stateRef.current;
        const gd = GRID_BY_ID[s.gridId] ?? FARMER_GRIDS[0];
        const w = computeFarmerWater(s.tiles, gd.cols, gd.rows);
        const plotsNow = plotEntries(s.tiles);
        return {
          step: s.step,
          gridId: s.gridId,
          cols: gd.cols,
          rows: gd.rows,
          a: s.a,
          b: s.b,
          cross: s.cross,
          tiles: cloneTiles(s.tiles),
          planted: plotsNow.filter((p) => p.crop !== null).length,
          plots: plotsNow.length,
          harvested: [...s.harvested],
          harvestedPlots: [...s.harvestedPlots],
          growth: { ...s.growth },
          growthDone: s.growthDone,
          pestsRemaining: s.tiles.filter((t) => t.pest).length,
          pestsCleared: s.pestsCleared,
          wateredPlots: w.wateredPlots,
          wet: w.wet,
          solved: isFarmerPuzzleSolved(s.tiles, gd.cols, gd.rows),
          solutionRots: { ...puzzleRef.current.solutionRots },
          puzzleSeed: puzzleRef.current.seed,
          basket: s.basket,
          ribbon: s.ribbon,
          tag: s.tag,
          stageAssetsReady: plotsNow.every((p) => {
            if (!p.crop) return true;
            const g = s.growth[p.idx] ?? 3;
            if (g >= 3) return true;
            return !!farmerStageAsset(p.crop, g);
          }),
        };
      },
    };
    return () => {
      for (const id of growTimers.current) window.clearTimeout(id);
      growTimers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 작업 초안 저장 — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: FarmerDraftData = serializeFarmerDraft({ step, gridId, baseSeed, tiles, a, b, harvested, harvestedPlots, growth, pestsCleared, basket, ribbon, tag, growthDone, workName });
    useGame.getState().setActivityDraft(draftKey, 'farmer', d);
  }, [draftKey, saved, step, gridId, baseSeed, tiles, a, b, harvested, harvestedPlots, growth, pestsCleared, basket, ribbon, tag, growthDone, workName]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const payload: FarmerWorkPayload = sanitizeFarmerPayload({
    kind: 'farmer',
    layout: 'beds4',
    plants: [],
    harvested,
    basket,
    ribbon,
    tag,
    rev: 2,
    gridId,
    cols: gridDef.cols,
    rows: gridDef.rows,
    tiles,
    cross,
    pestsCleared,
    ...(growthDone && cross.hybrid
      ? (({ id, title, line }) => ({ surpriseId: id, surpriseTitle: title, surpriseLine: line }))(farmerSurpriseOf(cross, true))
      : {}),
  });
  const checks = conditions.length > 0 ? evaluateFarmerOrder(conditions, payload) : [];
  const suggested = suggestFarmerTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'farmer');
  const shopName = getShopName(building);
  const codex = data.village.farmerCodex ?? [];
  const codexCount = codex.filter((e) => e.crop in HYBRID_BY_ID).length;
  const crossDef = CROP_BY_ID[cross.result];
  const crossHybrid = cross.hybrid ? HYBRID_BY_ID[cross.result] : null;
  const snapNow = JSON.stringify({ step, gridId, tiles, a, b, harvested, harvestedPlots, pestsCleared, basket, ribbon, tag });
  if (initialSnapRef.current === null) initialSnapRef.current = snapNow;
  const draftChanged = snapNow !== initialSnapRef.current;
  const hasWork = plantedCount > 0 || pestsCleared > 0 || harvested.length > 0;
  const kindsCond = !isFree ? conditions.find((c) => c.key === 'kinds') : undefined;
  const wantKinds = kindsCond ? Math.max(1, Number(kindsCond.value) || 1) : 0;

  // ── 3단계 개화 애니메이션 ──
  const startGrowth = () => {
    for (const id of growTimers.current) window.clearTimeout(id);
    growTimers.current = [];
    const px = plotEntries(stateRef.current.tiles).map((p) => p.idx);
    const next: Record<number, number> = {};
    px.forEach((idx) => (next[idx] = 0));
    setGrowth(next);
    setGrowthDone(false);
    px.forEach((idx, k) => {
      for (let g = 1; g <= 3; g++) {
        const id = window.setTimeout(() => {
          setGrowth((cur) => ({ ...cur, [idx]: g }));
          if (g === 3) sound.play('bloom');
          else if (g === 2) sound.play('sparkle');
        }, 220 + k * 130 + g * 260);
        growTimers.current.push(id);
      }
    });
    const doneId = window.setTimeout(() => setGrowthDone(true), 260 + px.length * 130 + 3 * 260 + 260);
    growTimers.current.push(doneId);
  };

  const pushHistory = () => setHistory((h) => [...h.slice(-29), { tiles: cloneTiles(stateRef.current.tiles), cleared: stateRef.current.pestsCleared }]);
  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setTiles(last.tiles);
    setPestsCleared(last.cleared);
    sound.play('remove');
  };

  const applyGrid = (id: FarmerGridId) => {
    if (id === gridId) return;
    sound.play('page');
    const nextPuzzle = buildFarmerPuzzle(id, puzzleSeedFor(baseSeed, id));
    setGridId(id);
    setTiles(cloneTiles(nextPuzzle.tiles));
    setHarvested([]);
    setHarvestedPlots([]);
    setGrowth({});
    setGrowthDone(false);
    setPestsCleared(0);
    setHistory([]);
  };

  const chooseParent = (slot: 'a' | 'b', id: FarmerBaseCropId) => {
    const cur = stateRef.current;
    let na = cur.a;
    let nb = cur.b;
    if (slot === 'a') {
      na = id;
      if (id === nb) nb = FARMER_BASE_CROP_IDS.find((x) => x !== id) ?? 'carrot';
    } else {
      nb = id;
      if (id === na) na = FARMER_BASE_CROP_IDS.find((x) => x !== id) ?? 'strawberry';
    }
    const nc = crossSeeds(na, nb);
    setA(na);
    setB(nb);
    sound.play('snap');
    // 바꾼 씨앗은 다음에 심을 칸에만 사용한다. 전체 변경은 모두 심기로 한다.
    if (cur.step === 1) {
      const def = CROP_BY_ID[nc.result];
      setToast(
        nc.hybrid
          ? `교배 성공! ${def?.name ?? '새 품종'}${josa(def?.name ?? '새 품종', '이/가')} 태어났어요! 이제 빈 밭 칸을 눌러 심어요.`
          : `${def?.name ?? '작물'} 씨앗이에요 — 다른 조합도 해 봐요!`,
        'sprout',
        nc.hybrid ? 'good' : 'info',
      );
    }
  };

  const plantPlot = (idx: number) => {
    const cur = stateRef.current;
    const t = cur.tiles[idx];
    if (!t || t.kind !== 'plot') return;
    pushHistory();
    const next = cloneTiles(cur.tiles);
    if (next[idx].crop) {
      next[idx] = { ...next[idx], crop: null };
      setSelectedPlot(null);
      sound.play('remove');
    } else {
      next[idx] = { ...next[idx], crop: cur.cross.result };
      setSelectedPlot(idx);
      sound.play('pop');
      setBurst({ idx, kind: 'pop' });
    }
    setTiles(next);
    setHarvestedPlots((h) => h.filter((i) => i !== idx));
    setHarvested([]);
  };

  const doPlantAll = () => {
    const cur = stateRef.current;
    pushHistory();
    setTiles(cloneTiles(cur.tiles).map((t) => (t.kind === 'plot' ? { ...t, crop: cur.cross.result } : t)));
    setHarvestedPlots([]);
    setHarvested([]);
    setSelectedPlot(null);
    setPlantAllConfirm(false);
    sound.play('place');
    setToast(
      cross.hybrid ? `${crossDef?.name ?? '작물'} 씨앗 ${plots.length}개를 밭에 심었어요!` : `${crossDef?.name ?? '작물'} 씨앗을 밭에 심었어요. 다른 교배 조합도 해 볼까요?`,
      'sprout',
      'good',
    );
  };

  const plantAll = () => {
    const cur = stateRef.current;
    // 여러 종류가 이미 심겨 있으면 모두 같은 씨앗으로 덮어쓰기 전에 한 번 더 묻는다
    const planted = cur.tiles.filter((t) => t.kind === 'plot' && t.crop);
    const overwrites = planted.some((t) => t.crop !== cur.cross.result);
    if (overwrites) {
      sound.play('tap');
      setPlantAllConfirm(true);
      return;
    }
    doPlantAll();
  };

  const tapTileStep2 = (idx: number) => {
    const cur = stateRef.current;
    const t = cur.tiles[idx];
    if (!t) return;
    if (t.pest) {
      pushHistory();
      const next = cloneTiles(cur.tiles);
      const { pest: _p, pestKind: _pk, ...rest } = next[idx];
      void _p;
      void _pk;
      next[idx] = rest;
      setTiles(next);
      setPestsCleared((n) => n + 1);
      sound.play('pop');
      setBurst({ idx, kind: 'pest' });
      setToast(t.pestKind === 'weed' ? '잡초를 뽑았어요! 물길이 트여요.' : '해충을 살살 쫓아냈어요!', 'check', 'good');
      return;
    }
    if (t.kind === 'pipe') {
      pushHistory();
      const next = cloneTiles(cur.tiles);
      next[idx] = { ...next[idx], rot: (((t.rot ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 };
      setTiles(next);
      sound.play('tap');
      setBurst({ idx, kind: 'water' });
      return;
    }
    sound.play('softError');
    setToast('물길 관 타일을 눌러 회전시켜요! 해충이 있으면 먼저 눌러 정리해요.', 'info', 'soft');
  };

  const harvestPlot = (idx: number) => {
    const cur = stateRef.current;
    const t = cur.tiles[idx];
    if (!t || t.kind !== 'plot' || !t.crop) return;
    if (!cur.growthDone || (cur.growth[idx] ?? 0) < 3) {
      sound.play('softError');
      setToast('아직 작물이 자라는 중이에요!', 'info', 'soft');
      return;
    }
    if (cur.harvestedPlots.includes(idx)) {
      sound.play('tap');
      return;
    }
    const cropName = CROP_BY_ID[t.crop]?.name ?? '작물';
    setHarvestedPlots((h) => [...h, idx]);
    setHarvested((h) => [...h, t.crop as FarmerCropId]);
    sound.play('pop');
    setBurst({ idx, kind: 'pop' });
    setToast(`${cropName}${josa(cropName, '을/를')} 바구니에 담았어요! (${cur.harvested.length + 1}/${plots.length})`, 'sprout', 'good');
  };

  const onStageTap = (idx: number) => {
    const cur = stateRef.current;
    if (cur.step === 1) {
      plantPlot(idx);
    } else if (cur.step === 2) {
      tapTileStep2(idx);
    } else {
      harvestPlot(idx);
    }
  };

  const goStep = (next: Step) => {
    const cur = stateRef.current;
    if (next === cur.step) return;
    if (next === 2) {
      if (!allPlanted) {
        sound.play('softError');
        setToast('먼저 밭에 씨앗을 모두 심어 주세요!', 'sprout', 'soft');
        return;
      }
    }
    if (next === 3) {
      const solvedNow = isFarmerPuzzleSolved(cur.tiles, gridDef.cols, gridDef.rows);
      if (!solvedNow) {
        sound.play('softError');
        setToast('아직 물이 닿지 않은 밭이 있어요! 물길을 이어 주세요.', 'info', 'soft');
        return;
      }
    }
    sound.play('page');
    setHistory([]);
    setStep(next);
    if (next === 3 && !cur.growthDone) startGrowth();
  };

  const onBack = () => {
    // 1단계라도 씨앗·밭을 바꿨거나(초안 변경) 심은 작물이 있으면 이탈 확인을 띄운다
    if (!saved && (hasWork || draftChanged)) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const onComplete = () => {
    if (harvested.length === 0 || harvestedPlots.length < plots.length) {
      sound.play('softError');
      setToast('다 자란 작물을 톡톡 눌러 모두 수확해 주세요!', 'sprout', 'soft');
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
    let targetCross = cur.cross;
    let nextTiles = cloneTiles(cur.tiles);
    let nextGrid = cur.gridId;
    let nextPests = cur.pestsCleared;
    if (!isFree && conditions.length > 0) {
      // 주문 조건에 맞는 교배·밭 판·해충 상태를 만든다
      const gridCond = conditions.find((c) => c.key === 'grid');
      const gId: FarmerGridId = gridCond && GRID_BY_ID[String(gridCond.value)] ? (gridCond.value as FarmerGridId) : cur.gridId;
      nextGrid = gId;
      const crossCond = conditions.find((c) => c.key === 'cross');
      const seedCond = conditions.find((c) => c.key === 'seed');
      let harvestTarget: string | null = null;
      for (const c of conditions) {
        if (c.key === 'harvest' || c.key === 'crop') harvestTarget = String(c.value);
        else if (c.key.startsWith('harvest:') || c.key.startsWith('crop:')) harvestTarget = c.key.slice(c.key.indexOf(':') + 1);
        if (harvestTarget) break;
      }
      const wantResult = crossCond ? String(crossCond.value) : harvestTarget;
      const wantSeed = seedCond ? String(seedCond.value) : null;
      let pair: [FarmerBaseCropId, FarmerBaseCropId] | null = null;
      const allPairs: Array<[FarmerBaseCropId, FarmerBaseCropId]> = [];
      for (let i = 0; i < FARMER_BASE_CROP_IDS.length; i++)
        for (let j = i + 1; j < FARMER_BASE_CROP_IDS.length; j++) allPairs.push([FARMER_BASE_CROP_IDS[i], FARMER_BASE_CROP_IDS[j]]);
      const matches = allPairs.filter(([pa, pb]) => {
        const cc = crossSeeds(pa, pb);
        if (wantResult && !(cc.result === wantResult)) return false;
        if (wantSeed && pa !== wantSeed && pb !== wantSeed) return false;
        return true;
      });
      if (matches.length > 0) pair = matches[0];
      else if (wantResult && (FARMER_BASE_CROP_IDS as string[]).includes(wantResult)) {
        const base = FARMER_BASE_CROP_IDS.find((id) => id !== wantResult) ?? 'carrot';
        pair = [wantResult as FarmerBaseCropId, base];
      } else pair = allPairs[0];
      targetCross = crossSeeds(pair[0], pair[1]);
      const pz = buildFarmerPuzzle(gId, puzzleSeedFor(baseSeed, gId));
      nextTiles = applyFarmerSolution(pz.tiles, pz.solutionRots);
      nextPests = pz.pests;
    } else {
      // 자유 창작 — 지금 밭 판의 정답 회전 적용·해충 정리
      const pz = buildFarmerPuzzle(cur.gridId, puzzleSeedFor(baseSeed, cur.gridId));
      nextTiles = applyFarmerSolution(pz.tiles, pz.solutionRots);
      nextPests = pz.pests;
    }
    const pEntries = plotEntries(nextTiles);
    // 서로 다른 작물 조건(kinds)이 있으면 밭마다 다른 기본 작물도 심는다
    const kindsCondQ = conditions.find((c) => c.key === 'kinds');
    const wantKindsQ = kindsCondQ ? Math.max(1, Number(kindsCondQ.value) || 1) : 1;
    const extras = Object.keys(CROP_BY_ID).filter((id) => id !== targetCross.result) as FarmerCropId[];
    const crops: FarmerCropId[] = [];
    pEntries.forEach((p, k) => {
      const crop = k === 0 ? targetCross.result : k < wantKindsQ ? extras[k - 1] ?? targetCross.result : targetCross.result;
      nextTiles[p.idx] = { ...nextTiles[p.idx], crop };
      crops.push(crop);
    });
    const g3: Record<number, number> = {};
    pEntries.forEach((p) => (g3[p.idx] = 3));
    // 바구니·리본·라벨 조건 반영
    const pickVal = (key: string) => conditions.find((c) => c.key === key)?.value;
    const bRaw = String(pickVal('basket') ?? cur.basket);
    const rRaw = String(pickVal('ribbon') ?? cur.ribbon);
    const tRaw = String(pickVal('tag') ?? cur.tag);
    if (nextGrid !== cur.gridId) setGridId(nextGrid);
    setA(targetCross.a);
    setB(targetCross.b);
    setHistory([]);
    setTiles(nextTiles);
    setPestsCleared(nextPests);
    setGrowth(g3);
    setGrowthDone(true);
    setHarvested(crops);
    setHarvestedPlots(pEntries.map((p) => p.idx));
    setBasket(bRaw in BASKET_BY_ID ? (bRaw as FarmerBasketId) : cur.basket);
    setRibbon(rRaw in RIBBON_BY_ID ? (rRaw as FarmerRibbonId) : cur.ribbon);
    setTag(tRaw in TAG_BY_ID ? (tRaw as FarmerTagId) : cur.tag);
    setStep(3);
    for (const id of growTimers.current) window.clearTimeout(id);
    growTimers.current = [];
    sound.play('page');
    setMissing(null);
    setToast('빠른 완성! 주문 조건을 한 번에 채웠어요.', 'sparkle', 'good');
  };

  const buildOutPayload = (): FarmerWorkPayload => {
    const cur = stateRef.current;
    const surprise = farmerSurpriseOf(cur.cross, cur.cross.hybrid);
    return sanitizeFarmerPayload({
      kind: 'farmer',
      layout: 'beds4',
      plants: [],
      harvested: cur.harvested,
      basket: cur.basket,
      ribbon: cur.ribbon,
      tag: cur.tag,
      rev: 2,
      gridId: cur.gridId,
      cols: gridDef.cols,
      rows: gridDef.rows,
      tiles: cur.tiles,
      cross: cur.cross,
      pestsCleared: cur.pestsCleared,
      surpriseId: surprise.id,
      surpriseTitle: surprise.title,
      surpriseLine: surprise.line,
    });
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = buildOutPayload();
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 바구니는 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 농사를 지어 봐요!', 'lock', 'soft');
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
      const d: FarmerDraftData = serializeFarmerDraft({ step, gridId, baseSeed, tiles, a, b, harvested, harvestedPlots, growth, pestsCleared, basket, ribbon, tag, growthDone, workName });
      useGame.getState().setActivityDraft(draftKey, 'farmer', d);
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
      // 자유 창작 새 밭 — 새 퍼즐로 초기화
      for (const id of growTimers.current) window.clearTimeout(id);
      growTimers.current = [];
      useGame.getState().clearActivityDraft(draftKey);
      const nSeed = (Math.floor(Math.random() * 1_000_000) + 1) | 0;
      setBaseSeed(nSeed);
      setGridId(DEFAULT_FARMER_GRID);
      setTiles(cloneTiles(buildFarmerPuzzle(DEFAULT_FARMER_GRID, nSeed).tiles));
      setStep(1);
      setA('strawberry');
      setB('tomato');
      setHarvested([]);
      setHarvestedPlots([]);
      setGrowth({});
      setGrowthDone(false);
      setPestsCleared(0);
      setBasket('wicker');
      setRibbon('pink');
      setTag('heart');
      setHistory([]);
      setMissing(null);
      setSaved(false);
      setReward(null);
      setWorkName('');
      setCheckOpen(false);
    } else {
      await openBaker('order', null, 'farmer');
    }
  };

  /** 더보기 — 밭을 처음 퍼즐 상태로 되돌린다 */
  const clearField = () => {
    setMoreOpen(false);
    for (const id of growTimers.current) window.clearTimeout(id);
    growTimers.current = [];
    const pz = buildFarmerPuzzle(gridId, puzzleSeedFor(baseSeed, gridId));
    setTiles(cloneTiles(pz.tiles));
    setHarvested([]);
    setHarvestedPlots([]);
    setGrowth({});
    setGrowthDone(false);
    setPestsCleared(0);
    setSelectedPlot(null);
    setHistory([]);
    setMissing(null);
    sound.play('remove');
  };

  // ── 표시 문구 (짧은 안내) ──
  const speech =
    step === 1
      ? allPlanted
        ? `${crossDef?.name ?? '작물'} 다 심었어요!`
        : '씨앗을 골라 밭에 심어요'
      : step === 2
        ? solved
          ? '물길 완성! 개화하러 가요'
          : pestsRemaining > 0
            ? '해충을 먼저 정리해요'
            : '관을 돌려 물길을 이어요'
        : growthDone
          ? harvestedPlots.length >= plots.length
            ? '수확 끝! 바구니를 골라요'
            : '밭을 눌러 톡톡 수확해요'
          : '씨앗이 자라는 중…';

  const toolBadge =
    step === 1 ? '1단계 교배·심기' : step === 2 ? '2단계 물길 퍼즐' : '3단계 수확·바구니';

  const summaryText =
    step === 1
      ? `${gridDef.name} · ${plantedCount}/${plots.length} 심음`
      : step === 2
        ? `물길 ${water.wateredPlots.length}/${plots.length} 밭`
        : `수확 ${harvested.length}/${plots.length}`;

  const growthOf = (idx: number): number => {
    if (step < 3) return 0;
    if (growthDone && growth[idx] === undefined) return 3;
    return growth[idx] ?? 0;
  };

  const isWetTile = (idx: number) => water.wet.includes(idx);
  const plotWatered = (idx: number) => water.wateredPlots.includes(idx);

  // ── v2.0: 상단 바·트레이에 필요한 값 ──────────────────────────────
  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(checks);
  const blockReason = farmerNextBlockReason(step, {
    unplanted: plots.length - plantedCount,
    solved,
    pestsLeft: pestsRemaining,
    growthDone,
    leftHarvest: plots.length - harvestedPlots.length,
    unmet: unmetCount,
  });
  const plantTabs = [...FARMER_PLANT_TABS];
  const harvestTabs = [...FARMER_HARVEST_TABS];
  const tabNow: FarmerTab = step === 1 ? visibleTab<FarmerPlantTab>(tab as FarmerPlantTab, plantTabs as FarmerPlantTab[]) : visibleTab<FarmerHarvestTab>(tab as FarmerHarvestTab, harvestTabs as FarmerHarvestTab[]);
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen mg4-farmer farmer-v2"
      data-testid="farmer-screen"
      data-step={step}
      data-grid={gridId}
      data-cross={cross.result}
    >
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="farmer-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="농사 순서">
            {(
              [
                { id: 1 as Step, label: '교배·심기' },
                { id: 2 as Step, label: '물길' },
                { id: 3 as Step, label: '수확' },
              ]
            ).map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`farmer-step-tab-${s.id}`}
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
            data-testid="farmer-undo-btn"
            disabled={history.length === 0}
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
            data-testid="farmer-more-btn"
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
          <div className="village-menu-panel v2-more-panel" data-testid="farmer-more-panel" role="menu" aria-label="더보기">
            <button type="button" className="village-menu-item" data-testid="farmer-codex-btn" role="menuitem" onClick={() => { setMoreOpen(false); sound.play('page'); setCodexOpen(true); }}>
              <Icon name="book" size={18} /> 교배 도감 {codexCount}/4
            </button>
            <button type="button" className="village-menu-item" data-testid="farmer-album-btn" role="menuitem" onClick={() => { setMoreOpen(false); openAlbum(); }}>
              <Icon name="book" size={18} /> 앨범
            </button>
            <button type="button" className="village-menu-item" data-testid="farmer-quick-btn" role="menuitem" onClick={() => { setMoreOpen(false); quickComplete(); }}>
              <Icon name="sparkle" size={18} /> 빠르게 완성
            </button>
            {hasWork && (
              <button type="button" className="village-menu-item" data-testid="farmer-clear-btn" role="menuitem" onClick={clearField}>
                <Icon name="undo" size={18} /> 밭 비우기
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
                data-testid="farmer-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="sprout" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          <div
            className={`activity-stage farmer-stage mg4-farm-stage v2-stage step-${step}`}
            data-testid="farmer-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-farmer.jpg')})` }}
          >
            <div className="v2-stage-top">
              <span className="v2-stage-chip mg4-tool-badge" data-testid="farmer-tool-badge">{toolBadge}</span>
              {step === 3 && blockReason ? (
                <span className="v2-block-pill" data-testid="farmer-block-hint">{blockReason}</span>
              ) : (
                <span className="v2-speech" data-testid="farmer-speech">{speech}</span>
              )}
              <span className="v2-stage-chip mg4-summary" data-testid="farmer-summary">{summaryText}</span>
            </div>
            <FarmerScene>
              <div
                className={`mg4-board-wrap ${solved && step === 2 ? 'solved' : ''}`}
                data-cols={gridDef.cols}
                data-rows={gridDef.rows}
              >
                <div
                  className="mg4-board"
                  data-testid="farmer-board"
                  style={{
                    aspectRatio: `${gridDef.cols} / ${gridDef.rows}`,
                    gridTemplateColumns: `repeat(${gridDef.cols}, 1fr)`,
                    gridTemplateRows: `repeat(${gridDef.rows}, 1fr)`,
                  }}
                >
                  {tiles.map((t, idx) => {
                    const wet = isWetTile(idx);
                    const entry = t.kind === 'plot' ? growthOf(idx) : 0;
                    const crop = t.crop ?? null;
                    const watered = plotWatered(idx);
                    const donePlot = harvestedPlots.includes(idx);
                    const cropStageAsset =
                      t.kind === 'plot' && crop
                        ? entry >= 3
                          ? farmerCropAsset(crop)
                          : farmerStageAsset(crop, entry)
                        : null;
                    return (
                      <div
                        key={idx}
                        className={`mg4-tile mg4-tile-${t.kind} ${wet ? 'wet' : ''} ${t.pest ? 'has-pest' : ''} ${watered ? 'watered' : ''} ${donePlot ? 'picked' : ''}`}
                        data-testid={`farmer-tile-${idx}`}
                        data-kind={t.kind}
                        data-wet={wet ? 'true' : 'false'}
                        data-rot={t.kind === 'pipe' ? t.rot ?? 0 : undefined}
                        data-pest={t.pest ? 'true' : 'false'}
                        data-crop={crop ?? ''}
                        data-watered={watered ? 'true' : 'false'}
                      >
                        <button
                          type="button"
                          className="mg4-tile-btn"
                          data-testid={`farmer-cell-${idx}`}
                          data-selected-plot={selectedPlot === idx ? 'true' : undefined}
                          aria-label={
                            t.kind === 'source'
                              ? '수원 우물'
                              : t.kind === 'plot'
                                ? crop
                                  ? `${CROP_BY_ID[crop]?.name ?? '작물'} 밭`
                                  : '빈 밭'
                                : t.kind === 'pipe'
                                  ? t.pest
                                    ? '해충이 막은 물길 관'
                                    : '물길 관 회전'
                                  : t.kind === 'rock'
                                    ? '바위'
                                    : '빈 흙'
                          }
                          onClick={() => onStageTap(idx)}
                        >
                          {t.kind === 'source' && <img className="mg4-tile-img" src={assetUrl('farmer2/source.png')} alt="수원" draggable={false} />}
                          {t.kind === 'pipe' && (
                            <img
                              className={`mg4-tile-img mg4-pipe-img ${wet ? 'wet' : ''}`}
                              src={assetUrl(farmerPipeAsset(t.pipe))}
                              alt=""
                              draggable={false}
                              style={{ transform: `rotate(${(t.rot ?? 0) * 90}deg)` }}
                            />
                          )}
                          {t.kind === 'rock' && <img className="mg4-tile-img mg4-rock-img" src={assetUrl('farmer2/pest-pebble.png')} alt="바위" draggable={false} />}
                          {t.kind === 'plot' && (
                            <span className="mg4-soil">
                              {crop && (
                                <img
                                  key={`${crop}-${entry}`}
                                  className={`mg4-crop-img ${entry <= 2 && step === 3 ? 'growing' : ''}`}
                                  src={assetUrl(cropStageAsset ?? '')}
                                  alt={CROP_BY_ID[crop]?.name ?? '작물'}
                                  draggable={false}
                                  data-stage={entry}
                                />
                              )}
                              {!crop && step === 1 && (
                                <span className="mg4-plant-hint" aria-hidden="true">
                                  <Icon name="plus" size={15} />
                                </span>
                              )}
                              {crop && step === 1 && selectedPlot === idx && (
                                <span className="mg4-seed-dot" data-testid={`farmer-seed-dot-${idx}`} aria-hidden="true">
                                  {CROP_BY_ID[crop]?.name}
                                </span>
                              )}
                              {step === 2 && watered && (
                                <span className="mg4-drop-badge" aria-hidden="true">
                                  <Icon name="drop" size={12} />
                                </span>
                              )}
                              {step === 3 && growthDone && entry >= 3 && !donePlot && (
                                <span className="mg4-harvest-badge" aria-hidden="true">
                                  <Icon name="sparkle" size={13} />
                                </span>
                              )}
                              {donePlot && (
                                <span className="mg4-picked-badge" aria-hidden="true">
                                  <Icon name="check" size={12} strokeWidth={2.4} />
                                </span>
                              )}
                            </span>
                          )}
                          {t.pest && (
                            <img
                              className="mg4-pest-img"
                              src={assetUrl(farmerPestAsset(t.pestKind))}
                              alt={t.pestKind === 'weed' ? '잡초' : '해충'}
                              draggable={false}
                            />
                          )}
                          {wet && t.kind === 'pipe' && <span className="mg4-water-shine" aria-hidden="true" />}
                          {burst && burst.idx === idx && <span className={`mg4-burst burst-${burst.kind}`} aria-hidden="true" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <span className="mg4-board-shadow" aria-hidden="true" />
              </div>
            </FarmerScene>
          </div>

          {/* 3단계 새 품종 안내 — 완성품 무대 밖, 트레이 위 별도 슬롯 */}
          {step === 3 && growthDone && (
            <div className="v2-surprise-bar mg4-surprise-bar" data-testid="farmer-surprise">
              <b data-testid="farmer-surprise-title">
                <Icon name="sparkle" size={14} /> {farmerSurpriseOf(cross, cross.hybrid).title}
              </b>
              <span data-testid="farmer-surprise-line">{farmerSurpriseOf(cross, cross.hybrid).line}</span>
            </div>
          )}

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray farmer-tray" data-testid="farmer-tools" data-step={step}>
            {step === 1 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="씨앗·밭 도구">
                    {plantTabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tabNow === t}
                        className={`v2-tray-tab ${tabNow === t ? 'on' : ''}`}
                        data-testid={`farmer-tab-${t}`}
                        onClick={() => {
                          sound.play('tap');
                          setTab(t);
                        }}
                      >
                        {FARMER_PLANT_TAB_LABEL[t]}
                      </button>
                    ))}
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="v2-ghost-btn" data-testid="farmer-plant-all-btn" onClick={plantAll}>
                      <Icon name="sprout" size={14} /> 모두 심기
                    </button>
                    {blockReason && <span className="v2-block-hint" data-testid="farmer-block-hint">{blockReason}</span>}
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="farmer-step-next"
                      onClick={() => goStep(2)}
                    >
                      다음: 물길 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                {wantKinds > 0 && (
                  <div className="v2-tray-guide" data-testid="farmer-kinds-tip">
                    <Icon name="sprout" size={13} /> 서로 다른 작물 {wantKinds}가지 — 한 칸에 심고, 씨앗을 바꿔 다음 칸에 심어 봐!
                  </div>
                )}
                <div className="v2-tray-row" role="tabpanel" data-tab={tabNow}>
                  {tabNow === 'grid' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">밭 크기</span>
                      {FARMER_GRIDS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          className={`v2-pick ${gridId === g.id ? 'on' : ''}`}
                          data-testid={`farmer-grid-${g.id}`}
                          aria-pressed={gridId === g.id}
                          title={g.hint}
                          onClick={() => applyGrid(g.id)}
                        >
                          <span className="v2-pick-name">{g.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'seedA' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label"><i className="mg4-seed-num a" aria-hidden="true">①</i> 씨앗</span>
                      {FARMER_BASE_CROPS.map((c) => (
                        <button
                          key={`a-${c.id}`}
                          type="button"
                          className={`v2-pick v2-thumb-pick ${a === c.id ? 'on' : ''}`}
                          data-testid={`farmer-parentA-${c.id}`}
                          aria-pressed={a === c.id}
                          aria-label={`씨앗 ① ${c.name}`}
                          title={c.hint}
                          onClick={() => chooseParent('a', c.id as FarmerBaseCropId)}
                        >
                          <img src={assetUrl(c.asset)} alt="" draggable={false} />
                          <span className="v2-pick-name">{c.name}</span>
                          <span className="mg4-parent-tag a" aria-hidden="true">①</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'seedB' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label"><i className="mg4-seed-num b" aria-hidden="true">②</i> 씨앗</span>
                      {FARMER_BASE_CROPS.map((c) => (
                        <button
                          key={`b-${c.id}`}
                          type="button"
                          className={`v2-pick v2-thumb-pick ${b === c.id ? 'on' : ''}`}
                          data-testid={`farmer-parentB-${c.id}`}
                          aria-pressed={b === c.id}
                          aria-label={`씨앗 ② ${c.name}`}
                          title={c.hint}
                          onClick={() => chooseParent('b', c.id as FarmerBaseCropId)}
                        >
                          <img src={assetUrl(c.asset)} alt="" draggable={false} />
                          <span className="v2-pick-name">{c.name}</span>
                          <span className="mg4-parent-tag b" aria-hidden="true">②</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'cross' && (
                    <div className="v2-tray-options">
                      <div className="flo-memo-card mg4-farm-memo v2-cross-card" data-testid="farmer-memo-card">
                        <div className="mg4-cross-mini">
                          <span className="mg4-cross-parent">
                            <i className="mg4-seed-num a" aria-hidden="true">①</i>
                            <img src={assetUrl(CROP_BY_ID[a]?.asset ?? '')} alt="" draggable={false} />
                          </span>
                          <Icon name="plus" size={13} />
                          <span className="mg4-cross-parent">
                            <i className="mg4-seed-num b" aria-hidden="true">②</i>
                            <img src={assetUrl(CROP_BY_ID[b]?.asset ?? '')} alt="" draggable={false} />
                          </span>
                          <Icon name="arrowRight" size={13} />
                          <span className={`mg4-cross-result ${cross.hybrid ? 'hybrid' : ''}`}>
                            <img src={assetUrl(crossDef?.asset ?? '')} alt="" draggable={false} />
                          </span>
                        </div>
                        <b data-testid="farmer-cross-name">
                          {crossDef?.name ?? '작물'} {cross.hybrid ? (crossHybrid?.rare ? <><Icon name="star" size={12} /> 희귀 품종!</> : '· 새 품종!') : '(새 품종 아님)'}
                        </b>
                        <small>
                          {cross.hybrid ? crossHybrid?.desc : '두 씨앗이 닮아 새 품종이 안 나왔어요. 다른 조합을 찾아봐요!'}
                        </small>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs v2-tray-static" aria-label="물길 퍼즐">
                    <span className="v2-tray-label">물길 퍼즐</span>
                  </div>
                  <div className="v2-tray-action">
                    {blockReason && <span className="v2-block-hint" data-testid="farmer-block-hint">{blockReason}</span>}
                    <button type="button" className="v2-ghost-btn" data-testid="farmer-prev-btn" onClick={() => goStep(1)}>
                      <Icon name="arrowLeft" size={14} /> 이전
                    </button>
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="farmer-step-next-2"
                      disabled={!solved}
                      onClick={() => goStep(3)}
                    >
                      다음: 수확 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row">
                  <div className="v2-tray-options">
                    <span className="v2-tray-note"><Icon name="rotate" size={13} /> 관을 누르면 90° 회전</span>
                    <span className={`v2-tray-note ${solved ? 'ok' : ''}`} data-testid="farmer-water-status">
                      <Icon name="drop" size={13} /> 물이 닿은 밭 {water.wateredPlots.length}/{plots.length}
                    </span>
                    <span className="v2-tray-note" data-testid="farmer-pest-status">
                      <Icon name="warn" size={13} /> 남은 해충 {pestsRemaining}
                    </span>
                    <button
                      type="button"
                      className="v2-ghost-btn"
                      data-testid="farmer-shuffle-btn"
                      onClick={() => {
                        // 같은 밭 크기로 새 물길 판을 섞는다 (심어 둔 밭 작물은 그대로)
                        const nextSeed = baseSeed + 7;
                        const pz = buildFarmerPuzzle(gridId, puzzleSeedFor(nextSeed, gridId));
                        const cur = stateRef.current;
                        const merged = cloneTiles(pz.tiles).map((t, i) => {
                          const oldT = cur.tiles[i];
                          return t.kind === 'plot' && oldT && oldT.kind === 'plot' ? { ...t, crop: oldT.crop ?? cur.cross.result } : t;
                        });
                        setBaseSeed(nextSeed);
                        setTiles(merged);
                        setPestsCleared(0);
                        setHistory([]);
                        sound.play('whoosh');
                        setToast('물길을 새로 섞었어요!', 'info', 'info');
                      }}
                    >
                      <Icon name="refresh" size={14} /> 다시 섞기
                    </button>
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="바구니 꾸미기 도구">
                    {harvestTabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tabNow === t}
                        className={`v2-tray-tab ${tabNow === t ? 'on' : ''}`}
                        data-testid={`farmer-tab-${t}`}
                        onClick={() => {
                          sound.play('tap');
                          setTab(t);
                        }}
                      >
                        {FARMER_HARVEST_TAB_LABEL[t]}
                      </button>
                    ))}
                  </div>
                  <div className="v2-tray-action">
                    <button
                      type="button"
                      className="v2-ghost-btn"
                      data-testid="farmer-harvest-all-btn"
                      onClick={() => {
                        const cur = stateRef.current;
                        if (!cur.growthDone) return;
                        const remaining = plotEntries(cur.tiles).filter((p) => p.crop && !cur.harvestedPlots.includes(p.idx));
                        if (remaining.length === 0) return;
                        setHarvestedPlots((h) => [...h, ...remaining.map((p) => p.idx)]);
                        setHarvested((h) => [...h, ...remaining.map((p) => p.crop as FarmerCropId)]);
                        sound.play('pop');
                      }}
                    >
                      <Icon name="sprout" size={14} /> 모두 수확
                    </button>
                    <button type="button" className="v2-ghost-btn" data-testid="farmer-prev-btn" onClick={() => goStep(2)}>
                      <Icon name="arrowLeft" size={14} /> 이전
                    </button>
                    <button
                      type="button"
                      className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                      data-testid="farmer-complete-btn"
                      onClick={onComplete}
                    >
                      바구니 완성! <Icon name="sparkle" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={tabNow}>
                  {tabNow === 'basket' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">바구니</span>
                      {FARMER_BASKETS.map((bs) => (
                        <button
                          key={bs.id}
                          type="button"
                          className={`v2-pick v2-thumb-pick ${basket === bs.id ? 'on' : ''}`}
                          data-testid={`farmer-basket-${bs.id}`}
                          aria-pressed={basket === bs.id}
                          title={bs.hint}
                          onClick={() => {
                            setBasket(bs.id);
                            sound.play('select');
                          }}
                        >
                          <img src={assetUrl(bs.asset)} alt="" draggable={false} />
                          <span className="v2-pick-name">{bs.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'ribbon' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">리본 색</span>
                      {FARMER_RIBBONS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className={`v2-pick v2-swatch-pick ${ribbon === r.id ? 'on' : ''}`}
                          data-testid={`farmer-ribbon-${r.id}`}
                          aria-pressed={ribbon === r.id}
                          title={r.hint}
                          onClick={() => {
                            setRibbon(r.id);
                            sound.play('snap');
                          }}
                        >
                          <i className="v2-swatch" style={{ background: r.hex }} aria-hidden="true" />
                          <span className="v2-pick-name">{r.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'tag' && (
                    <div className="v2-tray-options">
                      <span className="v2-tray-label">라벨 태그</span>
                      {FARMER_TAGS.map((tg) => (
                        <button
                          key={tg.id}
                          type="button"
                          className={`v2-pick ${tag === tg.id ? 'on' : ''}`}
                          data-testid={`farmer-tag-${tg.id}`}
                          aria-pressed={tag === tg.id}
                          title={tg.hint}
                          onClick={() => {
                            setTag(tg.id);
                            sound.play('stamp');
                          }}
                        >
                          <Icon name={tg.id === 'heart' ? 'heart' : tg.id === 'star' ? 'star' : tg.id === 'leaf' ? 'leaf' : 'sun'} size={15} />
                          <span className="v2-pick-name">{tg.name.replace(' 라벨', '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {tabNow === 'species' && (
                    <div className="v2-tray-options">
                      <div className={`mg4-species-card v2-species-card ${cross.hybrid ? 'hybrid' : ''}`} data-testid="farmer-species-card">
                        <span className="mg4-species-thumb">
                          <img src={assetUrl(crossDef?.asset ?? '')} alt="" draggable={false} />
                        </span>
                        <span className="mg4-species-text">
                          <b>
                            {crossDef?.name ?? '작물'} {crossHybrid?.rare ? <><Icon name="star" size={12} /> 숨은 희귀 품종</> : cross.hybrid ? '· 새 품종' : ''}
                          </b>
                          <small>{cross.hybrid ? crossHybrid?.desc : '두 씨앗이 닮아 새 품종이 안 나왔어요 — 다른 조합에 도전해 봐요!'}</small>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="sprout" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="farmer-order-modal">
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
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="farmer-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="sprout" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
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

      {plantAllConfirm && (
        <Modal
          title="밭에 모두 심을까요?"
          icon="sprout"
          onClose={() => setPlantAllConfirm(false)}
          className="confirm-card"
          testId="farmer-plant-all-confirm"
        >
          <p className="modal-text">
            밭에 이미 다른 작물이 심겨 있어요. 모두 <b>{crossDef?.name ?? '작물'}</b> 씨앗으로 바뀌어요.
            <br />
            서로 다른 작물이 필요할 때는 한 칸씩 심어요!
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="farmer-plant-all-cancel" onClick={() => setPlantAllConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-primary" data-testid="farmer-plant-all-confirm-btn" onClick={doPlantAll}>
              모두 바꿔 심기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="농사 짓던 밭을 그만둘까요?"
          icon="sprout"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 심은 씨앗과 물길 퍼즐이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 농사짓기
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
        jobId="farmer"
        isFree={!!isFree}
        mission={mission}
        checks={checks}
        payload={buildOutPayload()}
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
          if (wid) void openBaker('free', wid, 'farmer');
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

      <FarmerCodexModal open={codexOpen} codex={codex} onClose={() => setCodexOpen(false)} />
    </div>
  );
}
