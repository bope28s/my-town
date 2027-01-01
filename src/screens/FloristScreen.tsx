import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeFloristDraft } from '../domain/activityDrafts';
import { Modal } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import type {
  FloristCare,
  FloristFlowerId,
  FloristLeafId,
  FloristLeafPlacement,
  FloristStem,
  FloristTintId,
  FloristVesselId,
  FloristWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  EMPTY_CARE,
  FLORIST_CARDS,
  FLORIST_FRAME_ASPECT,
  FLORIST_CARE_KEYS,
  FLORIST_CARE_LABELS,
  FLORIST_CARE_STEP,
  FLORIST_FLOWERS,
  FLORIST_LEAVES,
  FLORIST_RIBBONS,
  FLORIST_TINTS,
  FLORIST_VESSELS,
  FLORIST_WILTED_COUNT,
  TINT_BY_ID,
  VESSEL_BY_ID,
  buildFloristPayload,
  evaluateFloristOrder,
  floristCareInZone,
  floristCareOk,
  floristCareZone,
  floristLeafDefs,
  floristSlotDefs,
  floristStemGuides,
  floristVesselLayout,
  floristVesselMouth,
  floristVesselName,
  isFloristV2,
  suggestFloristTitle,
} from '../data/florist';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { floristNextBlockReason, floristOrderChipText, type FloristArrangeTab } from '../domain/v13';
import {
  floristFlowerSpriteUrl,
  floristLeafSpriteUrl,
  floristVesselSpriteUrl,
  type FloristSpriteKind,
} from '../render/florist';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Stage = 'arrange' | 'care' | 'bloom';
const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'arrange', label: '꽂기' },
  { id: 'care', label: '가꾸기' },
  { id: 'bloom', label: '개화' },
];

/** 무대 배경(stage-florist.jpg) 비율 — 배경을 cover 로 깔았을 때의 좌표계(장면 프레임)를 맞춘다 */
const FLORIST_SCENE_ASPECT = 1344 / 756;

function useCoverFrame(aspect: number, contain = false) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      // 라운드13 — 개화(완성) 화면은 장면을 무대 안에 '맞춤(contain)'으로 넣어 화병 위아래가 잘리지 않게 한다
      const w = contain ? Math.min(r.width, r.height * aspect) : Math.max(r.width, r.height * aspect);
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
  }, [aspect, contain]);
  return { ref, size };
}

function FloristScene({ children, className, fit = false }: { children: ReactNode; className?: string; fit?: boolean }) {
  const { ref, size } = useCoverFrame(FLORIST_SCENE_ASPECT, fit);
  return (
    <div className="flo-stage-scene" ref={ref}>
      <div
        className={`flo-scene-frame ${className ?? ''}`}
        style={{ width: size.w || undefined, height: size.h || undefined, visibility: size.w ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

/** 그릇이 놓이는 높이(%)와 그릇 크기(% of frame height) — 탁자 위에 발이 닿는다 */
const VESSEL_DRAW: Record<FloristVesselId, { hPct: number; bottomPct: number }> = {
  vase: { hPct: 27.5, bottomPct: 21 },
  bowl: { hPct: 21, bottomPct: 21 },
  pot: { hPct: 19.5, bottomPct: 21 },
  bouquet: { hPct: 30, bottomPct: 20 },
};

/** 시든 잎 2장 — 그릇 옆 탁자 위에 놓여 있다가 눌러서 정리한다 */
const WILTED_POS = [
  { left: '27%', top: '66%', rot: -24 },
  { left: '73%', top: '67%', rot: 22 },
];

/** 꽃 크기(% of frame height) — 봉오리·반개화·활짝 */
const FLOWER_H: Record<FloristSpriteKind, number> = { bud: 13.5, half: 15.5, bloom: 17.5 };

interface FloristDraftData {
  [key: string]: unknown;
  stage: Stage;
  vessel: FloristVesselId;
  vesselColor: string;
  stems: FloristStem[];
  leaves: FloristLeafPlacement[];
  care: FloristCare;
  trimmedLeaves: number;
  ribbon: string;
  card: string;
  selectedFlower: FloristFlowerId;
  selectedTint: FloristTintId;
  selectedLeaf: FloristLeafId;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export default function FloristScreen() {
  const data = useGame((s) => s.data);
  const session = useGame((s) => s.baker);
  const ensureJobMission = useGame((s) => s.ensureJobMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const openBaker = useGame((s) => s.openBaker);
  const setToast = useGame((s) => s.setToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'florist') {
        return w.payload as unknown as FloristWorkPayload;
      }
    }
    return null;
  }, [session, data]);
  const seedV2 = !!seedWork && isFloristV2(seedWork);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('florist', session);
  const [initialDraft] = useState<FloristDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FloristDraftData | undefined) ?? null;
  });

  const [stage, setStage] = useState<Stage>(initialDraft?.stage ?? (seedWork ? 'bloom' : 'arrange'));
  const [vessel, setVessel] = useState<FloristVesselId>(
    initialDraft?.vessel ?? (seedV2 ? (seedWork!.vessel as FloristVesselId) : 'vase'),
  );
  const [vesselColor, setVesselColor] = useState<string>(
    initialDraft?.vesselColor ?? (seedV2 ? seedWork!.vesselColor ?? 'cream' : 'cream'),
  );
  const [stems, setStems] = useState<FloristStem[]>(
    initialDraft?.stems ??
      (seedV2
        ? (seedWork!.stems ?? []).map((s) => ({ ...s }))
        : seedWork
          ? [
              { flower: seedWork.flower, tint: 'pink' as FloristTintId, slot: 0, bloom: 3 as const },
              { flower: seedWork.flower, tint: 'pink' as FloristTintId, slot: 2, bloom: 3 as const },
              { flower: seedWork.flower, tint: 'pink' as FloristTintId, slot: 4, bloom: 3 as const },
            ]
          : []),
  );
  const [leaves, setLeaves] = useState<FloristLeafPlacement[]>(
    initialDraft?.leaves ?? (seedV2 ? (seedWork!.leaves ?? []).map((l) => ({ ...l })) : []),
  );
  const [care, setCare] = useState<FloristCare>(initialDraft?.care ?? (seedV2 && seedWork!.care ? { ...seedWork!.care } : { ...EMPTY_CARE }));
  const [trimmedLeaves, setTrimmedLeaves] = useState<number>(
    initialDraft?.trimmedLeaves ?? (seedV2 ? seedWork!.trimmedLeaves ?? 0 : 0),
  );
  const [ribbon, setRibbon] = useState<string>(
    initialDraft?.ribbon ?? (seedWork && seedWork.ribbon !== 'none' ? seedWork.ribbon : 'pink'),
  );
  const [card, setCard] = useState<string>(
    initialDraft?.card ?? (seedWork && seedWork.card !== 'none' ? seedWork.card : 'heart'),
  );
  // 첫 주문의 꽃·색 조건을 기본 선택으로 맞춰 둔다 (예: '봄 햇살 튤립 꽃병' → 튤립 · 버터)
  const orderFlower = mission?.concreteConditions.find((c) => c.key.startsWith('flower:'))?.key.slice('flower:'.length);
  const orderTint = mission?.concreteConditions.find((c) => c.key.startsWith('tint:'))?.key.slice('tint:'.length);
  const [selectedFlower, setSelectedFlower] = useState<FloristFlowerId>(
    initialDraft?.selectedFlower ?? (orderFlower && FLORIST_FLOWERS.some((f) => f.id === orderFlower) ? (orderFlower as FloristFlowerId) : 'rose'),
  );
  const [selectedTint, setSelectedTint] = useState<FloristTintId>(
    initialDraft?.selectedTint ?? (orderTint && FLORIST_TINTS.some((t) => t.id === orderTint) ? (orderTint as FloristTintId) : 'pink'),
  );
  const [selectedLeaf, setSelectedLeaf] = useState<FloristLeafId>(initialDraft?.selectedLeaf ?? 'green');
  // ── v1.3 작업대 정리: 한 번에 한 단계·한 도구 그룹만 펼친다 ──────────────────
  const [arrangeTab, setArrangeTab] = useState<FloristArrangeTab>('vessel');
  const [tintPaletteOpen, setTintPaletteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  type UndoSnap = {
    vessel: FloristVesselId; vesselColor: string; stems: FloristStem[]; leaves: FloristLeafPlacement[];
    care: FloristCare; trimmedLeaves: number; ribbon: string; card: string; stage: Stage;
  };
  const [undoStack, setUndoStack] = useState<UndoSnap[]>([]);
  const pushUndo = () => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      { vessel, vesselColor, stems: stems.map((x) => ({ ...x })), leaves: leaves.map((x) => ({ ...x })), care: { ...care }, trimmedLeaves, ribbon, card, stage },
    ]);
  };
  const undoLast = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setVessel(last.vessel);
    setVesselColor(last.vesselColor);
    setStems(last.stems);
    setLeaves(last.leaves);
    setCare(last.care);
    setTrimmedLeaves(last.trimmedLeaves);
    setRibbon(last.ribbon);
    setCard(last.card);
    setStage(last.stage);
    setMissing(null);
    setUndoStack((prev) => prev.slice(0, -1));
    sound.play('page');
  };
  // v1.3 — 그릇·꽃·잎은 한 번에 하나만 펼친다: 그룹 이동은 탭 전환
  const scrollToolsTo = (which: 'vessel' | 'flower' | 'leaf') => {
    setArrangeTab(which);
    setTintPaletteOpen(false);
  };

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);

  const stateRef = useRef({ stage, vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card, selectedFlower, selectedTint, selectedLeaf });
  stateRef.current = { stage, vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card, selectedFlower, selectedTint, selectedLeaf };

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('florist');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_FLORIST__?: unknown }).__MT_FLORIST__ = {
      getState: () => {
        const s = stateRef.current;
        const z = floristCareZone(s.stems);
        return {
          stage: s.stage,
          vessel: s.vessel,
          vesselColor: s.vesselColor,
          stems: s.stems.map((x) => ({ ...x, bloom: s.stage === 'bloom' ? 3 : s.stage === 'care' && floristCareOk(s.care, z) ? 2 : x.bloom })),
          leaves: s.leaves.length,
          care: { ...s.care },
          careOk: floristCareOk(s.care, z),
          zone: z,
          trimmedLeaves: s.trimmedLeaves,
          ribbon: s.ribbon,
          card: s.card,
          selectedFlower: s.selectedFlower,
          selectedTint: s.selectedTint,
          selectedLeaf: s.selectedLeaf,
        };
      },
    };
  }, []);

  // 작업 초안 저장 — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: FloristDraftData = serializeFloristDraft({
      stage, vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card, selectedFlower, selectedTint, selectedLeaf, workName,
    });
    useGame.getState().setActivityDraft(draftKey, 'florist', d);
  }, [draftKey, saved, stage, vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card, selectedFlower, selectedTint, selectedLeaf, workName]);

  if (!data || !session) return null;

  const zone = floristCareZone(stems);
  const careOk = floristCareOk(care, zone);
  const wiltedLeft = Math.max(0, FLORIST_WILTED_COUNT - trimmedLeaves);
  const bloomed = stage === 'bloom';

  const payload: FloristWorkPayload = buildFloristPayload({
    vessel,
    vesselColor,
    stems: stems.map((s) => ({ ...s, bloom: bloomed ? 3 : 1 })),
    leaves,
    care,
    trimmedLeaves,
    ribbon,
    card,
  });

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateFloristOrder(conditions, payload) : [];
  const suggested = suggestFloristTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'florist');
  const shopName = getShopName(building);

  const vesselDef = VESSEL_BY_ID[vessel];
  const vesselImg = useMemo(() => floristVesselSpriteUrl(vessel, vesselColor), [vessel, vesselColor]);
  // 그릇 림 높이에 맞춘 꽃·잎 자리와 줄기 안내선 (그릇을 바꾸면 함께 움직인다)
  const slotDefs = useMemo(() => floristSlotDefs(vessel), [vessel]);
  const leafDefs = useMemo(() => floristLeafDefs(vessel), [vessel]);
  const stemGuides = floristStemGuides(vessel, stems.map((s) => s.slot));
  /** 꽃줄기 클립(무대 SVG 좌표) — 그릇 입구 타원. 입구 중심 높이 위는 모두 통과, 그 아래는 입구 앞림(아래 호) 반달 안쪽만 통과 */
  const stemClip = (() => {
    const draw = VESSEL_DRAW[vessel];
    const hV = draw.hPct * 10; // 그릇 높이(SVG 단위, 1H = 10)
    const rimY = 100 - draw.bottomPct - draw.hPct;
    const mm = floristVesselMouth(vessel);
    return {
      cx: 888.89 + mm.dx * hV,
      cy: (rimY + mm.dy * draw.hPct) * 10,
      rx: mm.rx * hV,
      ry: mm.ry * hV,
    };
  })();
  // 리본 활은 그릇 앞면(림 아래)에 매어 줄기·입구를 가리지 않는다 — 리본 이미지 180×151 비율
  const vesselLayout = floristVesselLayout(vessel);
  const ribbonW = vesselLayout.ribbonW;
  const ribbonH = ribbonW * FLORIST_FRAME_ASPECT * (151 / 180);
  const ribbonBottom = 100 - (vesselLayout.rimY + vesselLayout.ribbonLift) - ribbonH;
  const leafSlotOf = (slot: number) => leaves.find((l) => l.slot === slot) ?? null;
  const stemSlotOf = (slot: number) => stems.find((s) => s.slot === slot) ?? null;
  // 잎가지 줄기 — 잎가지 아래 끝(줄기 밑동)에서 그릇 입구 속까지 이어져 잎이 공중에 뜨지 않는다
  const LEAF_STEM_BASE = { x: 0.22, y: 0.9 }; // 잎 이미지(세로 기준) 줄기 밑동 위치 비율
  const leafStems = leafDefs.flatMap((ls) => {
    if (!leafSlotOf(ls.id)) return [];
    const rad = (ls.rot * Math.PI) / 180;
    const hSvg = 120; // 잎 자리 높이 12% (SVG 1000 기준)
    const cxp = ls.x * (1777.78 / 100);
    const cyp = ls.y * 10;
    const lx = (LEAF_STEM_BASE.x - 0.5) * hSvg;
    const ly = (LEAF_STEM_BASE.y - 0.5) * hSvg;
    const bx = cxp + lx * Math.cos(rad) - ly * Math.sin(rad);
    const by = cyp + lx * Math.sin(rad) + ly * Math.cos(rad);
    const ex = 888.89 + (ls.id === 0 ? -0.62 : 0.62) * vesselLayout.mouthHalfW * 10;
    const ey = vesselLayout.mouthY * 10;
    return [{ id: ls.id, bx, by, ex, ey }];
  });

  const spriteForStem = (st: FloristStem): { url: string; kind: FloristSpriteKind } => {
    // 2단계에서 물·햇빛·영양이 모두 맞으면 봉오리가 반쯤 열리고(half), 3단계에서 활짝(bloom) 핀다
    const kind: FloristSpriteKind = bloomed ? 'bloom' : stage === 'care' && careOk ? 'half' : 'bud';
    return { url: floristFlowerSpriteUrl(kind, st.flower, st.tint), kind };
  };

  // ── 1단계: 그릇·봉오리·잎 ───────────────────────────────────────
  const chooseVessel = (id: FloristVesselId) => {
    pushUndo();
    setVessel(id);
    const def = VESSEL_BY_ID[id];
    if (!def.colors.some((c) => c.id === vesselColor)) setVesselColor(def.colors[0].id);
    sound.play('select');
    // 그릇을 골랐으면 이어서 꽃 목록이 보이도록 도구판을 꽃 그룹으로 넘긴다
    window.requestAnimationFrame(() => scrollToolsTo('flower'));
  };
  const chooseVesselColor = (c: string) => {
    pushUndo();
    setVesselColor(c);
    sound.play('snap');
  };
  const tapFlowerSlot = (slotId: number) => {
    pushUndo();
    const occupied = stemSlotOf(slotId);
    if (occupied) {
      setStems((prev) => prev.filter((s) => s.slot !== slotId));
      sound.play('remove');
      return;
    }
    setStems((prev) => [...prev, { flower: selectedFlower, tint: selectedTint, slot: slotId, bloom: 1 as const }]);
    sound.play('pop');
  };
  const tapLeafSlot = (slotId: number) => {
    pushUndo();
    const occupied = leafSlotOf(slotId);
    if (occupied) {
      setLeaves((prev) => prev.filter((l) => l.slot !== slotId));
      sound.play('remove');
      return;
    }
    setLeaves((prev) => [...prev, { kind: selectedLeaf, slot: slotId }]);
    sound.play('place');
  };
  const clearArrangement = () => {
    pushUndo();
    setStems([]);
    setMoreOpen(false);
    setLeaves([]);
    sound.play('remove');
  };

  // ── 2단계: 가꾸기 ────────────────────────────────────────────────
  const adjustCare = (key: keyof FloristCare, delta: number) => {
    setCare((prev) => {
      const v = clamp(prev[key] + delta, 0, 100);
      if (v === prev[key]) {
        sound.play('softError');
        return prev;
      }
      pushUndo();
      const next: FloristCare = { ...prev, [key]: v };
      // 물을 줄 때마다 영양제가 조금씩 씻겨 내려가요 — 물 먼저, 영양제는 나중에!
      if (key === 'water' && delta > 0) next.nutrient = Math.max(0, prev.nutrient - 5);
      return next;
    });
    sound.play(key === 'water' ? 'water' : key === 'sun' ? 'tap' : 'pop');
  };
  const trimWilted = () => {
    if (wiltedLeft <= 0) return;
    pushUndo();
    setTrimmedLeaves((n) => Math.min(FLORIST_WILTED_COUNT, n + 1));
    sound.play('snip');
    if (wiltedLeft === 1) setTimeout(() => sound.play('sparkle'), 140);
  };

  const goCare = () => {
    if (stems.length === 0) {
      // v1.3 — 색으로만 막지 않고 한 가지 행동을 문장으로 알려 준다
      sound.play('softError');
      setToast('꽃 봉오리를 하나 이상 꽂아 주세요! 자리를 누르면 꽂혀요.', 'info', 'soft');
      return;
    }
    pushUndo();
    setMissing(null);
    sound.play('whoosh');
    setStage('care');
  };
  const goBloom = () => {
    if (wiltedLeft > 0) {
      sound.play('softError');
      setToast('시든 잎이 아직 남았어요! 무대 위 시든 잎을 눌러 정리해 주세요.', 'info', 'soft');
      return;
    }
    if (!careOk) {
      sound.play('softError');
      setToast('물·햇빛·영양제를 모두 초록 구간에 맞춰야 꽃이 활짝 펴요!', 'info', 'soft');
      return;
    }
    pushUndo();
    setMissing(null);
    sound.play('bloom');
    setStage('bloom');
  };
  const goArrange = () => {
    pushUndo();
    setMissing(null);
    sound.play('page');
    setStage('arrange');
    setArrangeTab('vessel');
  };
  const goCareBack = () => {
    pushUndo();
    setMissing(null);
    sound.play('page');
    setStage('care');
  };

  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateFloristOrder(conditions, payload);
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

  /** 자유 창작 — 빠르게 예쁜 조합을 채워 준다 */
  const quickFill = () => {
    setMoreOpen(false);
    pushUndo();
    if (stage === 'arrange') {
      const picks: FloristStem[] = [
        { flower: selectedFlower, tint: selectedTint, slot: 0, bloom: 1 },
        { flower: selectedFlower, tint: selectedTint, slot: 2, bloom: 1 },
        { flower: selectedFlower, tint: selectedTint, slot: 4, bloom: 1 },
      ];
      setStems(picks);
      setLeaves([{ kind: selectedLeaf, slot: 0 }, { kind: selectedLeaf, slot: 1 }]);
      sound.play('sparkle');
      setStage('care');
      return;
    }
    if (stage === 'care') {
      const z = floristCareZone(stems);
      const snap = (c: number) => clamp(Math.round(c / FLORIST_CARE_STEP) * FLORIST_CARE_STEP, 0, 100);
      setCare({ water: snap(z.water.center), sun: snap(z.sun.center), nutrient: snap(z.nutrient.center) });
      setTrimmedLeaves(FLORIST_WILTED_COUNT);
      sound.play('bloom');
      setStage('bloom');
      return;
    }
    onComplete();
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
      const d: FloristDraftData = serializeFloristDraft({
        stage, vessel, vesselColor, stems, leaves, care, trimmedLeaves, ribbon, card, selectedFlower, selectedTint, selectedLeaf, workName,
      });
      useGame.getState().setActivityDraft(draftKey, 'florist', d);
    }
    openAlbum({ returnToActivity: true });
  };

  const resetForNew = () => {
    useGame.getState().clearActivityDraft(draftKey);
    setStage('arrange');
    setVessel('vase');
    setVesselColor('cream');
    setStems([]);
    setLeaves([]);
    setCare({ ...EMPTY_CARE });
    setTrimmedLeaves(0);
    setRibbon('pink');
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
    else await openBaker('order', null, 'florist');
  };

  const hasWork = !seedWork && (stage !== 'arrange' || stems.length > 0 || leaves.length > 0);
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  // v1.3 — 무대 위 안내도 짧은 한마디만
  const speech =
    stage === 'arrange'
      ? stems.length === 0
        ? '빈 자리를 눌러 꽃을 꽂아 봐'
        : `${stems.length}송이 · 자리를 눌러 바꿔요`
      : stage === 'care'
        ? wiltedLeft > 0
          ? `시든 잎 ${wiltedLeft}장을 눌러 정리해`
          : careOk
            ? '알맞아! 이제 꽃을 피워 봐'
            : '물·햇빛·영양제를 초록에 맞춰 봐'
        : '리본과 카드로 마무리해 봐';

  const blockReason = floristNextBlockReason(stage, { stems: stems.length, careOk, wiltedLeft });
  const orderChipText = isFree ? '' : floristOrderChipText(checks);
  const firstEmptySlotId = stems.length === 0 && stage === 'arrange' ? (slotDefs.find((s) => !stemSlotOf(s.id))?.id ?? null) : null;
  const displayCheckList = checks;

  return (
    <div className="screen baker-screen activity-screen florist-screen florist-lab florist-v13" data-testid="florist-screen" data-stage={stage}>
      <header className="hud hud-v13 flo-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="florist-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="flo-steps" aria-label="꽃꽂이 순서">
            {STAGES.map((s, i) => (
              <li
                key={s.id}
                className={`flo-step ${stage === s.id ? 'now' : ''} ${STAGES.findIndex((x) => x.id === stage) > i ? 'done' : ''}`}
                data-testid={`florist-stage-${s.id}`}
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
            className="btn-hud-v13 flo-undo"
            data-testid="flo-undo-btn"
            disabled={undoStack.length === 0}
            aria-label="되돌리기"
            title="되돌리기"
            onClick={undoLast}
          >
            <Icon name="undo" size={17} />
            <span className="hud-btn-label">되돌리기</span>
          </button>
          {(isFree || stems.length > 0 || leaves.length > 0) && (
            <button
              type="button"
              className="btn-hud-v13 flo-more-btn"
              data-testid="flo-more-btn"
              aria-label="더보기"
              aria-expanded={moreOpen}
              onClick={() => {
                sound.play('tap');
                setMoreOpen((v) => !v);
              }}
            >
              <Icon name="menu" size={19} />
            </button>
          )}
        </div>
      </header>

      {moreOpen && (
        <>
          <button type="button" className="village-menu-backdrop" aria-label="더보기 닫기" onClick={() => setMoreOpen(false)} />
          <div className="village-menu-panel flo-more-panel" data-testid="flo-more-panel" role="menu" aria-label="더보기">
            {isFree && (
              <button type="button" className="village-menu-item" data-testid="flo-quick-btn" role="menuitem" onClick={quickFill}>
                <Icon name="sparkle" size={18} /> {stage === 'arrange' ? '빠르게 꽂기' : stage === 'care' ? '빠르게 가꾸기' : '빠르게 완성'}
              </button>
            )}
            {(stems.length > 0 || leaves.length > 0) && (
              <button type="button" className="village-menu-item" data-testid="flo-clear-btn" role="menuitem" onClick={clearArrangement}>
                <Icon name="undo" size={18} /> 모두 비우기
              </button>
            )}
          </div>
        </>
      )}

      <div className="baker-body flo-body-v13">
        <div className="baker-stage-wrap">
          {!isFree && mission && (
            <div className="flo-top-chips">
              <button
                type="button"
                className="flo-order-chip"
                data-testid="flo-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="flower" size={13} /> {orderChipText} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="flo-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}
          {/* 무대 — 1·2·3단계가 같은 탁자 위에서 이어진다 */}
          <div
            className={`activity-stage flo-stage ${stage === 'bloom' ? 'is-bloom' : ''} ${stage === 'care' ? 'is-care' : ''}`}
            data-testid="flo-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-florist.jpg')})` }}
          >
            <div className="vet-speech" data-testid="flo-speech">
              {speech}
            </div>
            <FloristScene fit={stage === 'bloom'}>
              {/* 잎가지 줄기 — 잎 뒤·그릇 앞, 입구 반달 안쪽까지만 보이게 클립 */}
              {leafStems.length > 0 && (
                <svg
                  className="flo-stems flo-leaf-stems"
                  viewBox="0 0 1777.78 1000"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  data-testid="flo-leaf-stems"
                >
                  <defs>
                    <clipPath id="flo-leaf-stems-clip" clipPathUnits="userSpaceOnUse">
                      <rect x="0" y="0" width="1777.78" height={stemClip.cy} />
                      <path
                        d={`M ${stemClip.cx - stemClip.rx} ${stemClip.cy} A ${stemClip.rx} ${stemClip.ry} 0 0 0 ${stemClip.cx + stemClip.rx} ${stemClip.cy} Z`}
                      />
                    </clipPath>
                    {leafStems.map((g) => (
                      <linearGradient
                        key={g.id}
                        id={`flo-leaf-grad-${g.id}`}
                        gradientUnits="userSpaceOnUse"
                        x1={g.bx}
                        y1={g.by}
                        x2={g.ex}
                        y2={g.ey}
                      >
                        <stop offset="0%" stopColor="#b7c79a" />
                        <stop offset="50%" stopColor="#7f9e64" />
                        <stop offset="100%" stopColor="#4e7343" />
                      </linearGradient>
                    ))}
                  </defs>
                  <g clipPath="url(#flo-leaf-stems-clip)">
                    {leafStems.map((g) => {
                      const d = `M ${g.bx.toFixed(2)} ${g.by.toFixed(2)} C ${(g.bx + (g.ex - g.bx) * 0.3).toFixed(2)} ${(g.by + (g.ey - g.by) * 0.4).toFixed(2)}, ${(g.ex + (g.bx - g.ex) * 0.35).toFixed(2)} ${(g.ey - (g.ey - g.by) * 0.35).toFixed(2)}, ${g.ex.toFixed(2)} ${g.ey.toFixed(2)}`;
                      const common = { d, fill: 'none', strokeLinecap: 'round' as const };
                      return (
                        <g key={g.id} data-testid={`flo-leaf-stem-${g.id}`}>
                          <path {...common} stroke="rgba(36,44,22,0.2)" strokeWidth={9} transform="translate(1.2 1.8)" />
                          <path {...common} stroke="#3d5a33" strokeWidth={8.4} />
                          <path {...common} stroke={`url(#flo-leaf-grad-${g.id})`} strokeWidth={5.8} />
                        </g>
                      );
                    })}
                  </g>
                </svg>
              )}

              {/* 잎 자리 (꽃 뒤) */}
              {leafDefs.map((ls) => {
                const placed = leafSlotOf(ls.id);
                if (!placed && stage !== 'arrange') return null;
                return (
                  <button
                    key={`leaf-${ls.id}`}
                    type="button"
                    className={`flo-leaf-slot ${placed ? 'filled' : ''}`}
                    style={{
                      left: `${ls.x}%`,
                      top: `${ls.y}%`,
                      height: `${placed ? 12 : 8}%`,
                      width: placed ? undefined : `${8 / (16 / 9)}%`,
                      transform: `translate(-50%, -50%) rotate(${placed ? ls.rot : 0}deg)`,
                    }}
                    data-testid={`flo-leaf-slot-${ls.id}`}
                    aria-label={placed ? '잎 빼기' : '잎 꽂기'}
                    onClick={() => tapLeafSlot(ls.id)}
                  >
                    {placed ? (
                      <img src={floristLeafSpriteUrl(placed.kind)} alt="" draggable={false} />
                    ) : (
                      <span className="flo-slot-hint leaf">
                        <Icon name="leaf" size={15} />
                      </span>
                    )}
                  </button>
                );
              })}

              {/* 꽃 줄기 — 꽃 중심에서 그릇 입구 속으로 모인다 (꽃 뒤 · 그릇 입구 앞림 뒤, 입구 반달 안쪽까지만 보이게 클립) */}
              {stemGuides.length > 0 && (
                <svg
                  className="flo-stems"
                  viewBox="0 0 1777.78 1000"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  data-testid="flo-stems"
                >
                  <defs>
                    <clipPath id="flo-stems-clip" clipPathUnits="userSpaceOnUse">
                      <rect x="0" y="0" width="1777.78" height={stemClip.cy} />
                      <path
                        d={`M ${stemClip.cx - stemClip.rx} ${stemClip.cy} A ${stemClip.rx} ${stemClip.ry} 0 0 0 ${stemClip.cx + stemClip.rx} ${stemClip.cy} Z`}
                      />
                    </clipPath>
                    {stemGuides.map((g) => (
                      <linearGradient
                        key={g.slot}
                        id={`flo-stem-grad-${g.slot}`}
                        gradientUnits="userSpaceOnUse"
                        x1={888.89 + g.fx * 10}
                        y1={g.fy * 10}
                        x2={888.89 + g.mx * 10}
                        y2={g.my * 10}
                      >
                        <stop offset="0%" stopColor="#b0e38c" />
                        <stop offset="45%" stopColor="#78bc60" />
                        <stop offset="100%" stopColor="#41793b" />
                      </linearGradient>
                    ))}
                  </defs>
                  <g clipPath="url(#flo-stems-clip)">
                  {stemGuides.map((g) => {
                    const x1 = 888.89 + g.fx * 10;
                    const y1 = g.fy * 10;
                    const x2 = 888.89 + g.mx * 10;
                    const y2 = g.my * 10;
                    const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${(x1 + (x2 - x1) * 0.22).toFixed(2)} ${(y1 + (y2 - y1) * 0.45).toFixed(2)}, ${(x2 + (x1 - x2) * 0.4).toFixed(2)} ${(y2 - (y2 - y1) * 0.32).toFixed(2)}, ${x2.toFixed(2)} ${y2.toFixed(2)}`;
                    const w = g.slot === 2 ? 13 : g.slot === 1 || g.slot === 3 ? 12 : 10.5;
                    const common = { d, fill: 'none', strokeLinecap: 'round' as const };
                    return (
                      <g key={g.slot} data-testid={`flo-stem-${g.slot}`}>
                        <path {...common} stroke="rgba(36,44,22,0.22)" strokeWidth={w + 4} transform="translate(1.6 2.4)" />
                        <path {...common} stroke="#2e5a2b" strokeWidth={w + 2.6} />
                        <path {...common} stroke={`url(#flo-stem-grad-${g.slot})`} strokeWidth={w} />
                        <path {...common} stroke="rgba(26,66,30,0.34)" strokeWidth={w * 0.26} transform={`translate(${(w * 0.26).toFixed(2)} 0)`} />
                        <path {...common} stroke="rgba(232,248,210,0.9)" strokeWidth={w * 0.28} transform={`translate(${(-w * 0.24).toFixed(2)} 0)`} />
                      </g>
                    );
                  })}
                  </g>
                </svg>
              )}

              {/* 꽃 자리 5곳 */}
              {slotDefs.map((slot) => {
                const st = stemSlotOf(slot.id);
                if (!st && stage !== 'arrange') return null;
                return (
                  <button
                    key={`slot-${slot.id}`}
                    type="button"
                    className={`flo-flower-slot ${st ? 'filled' : ''} ${st && bloomed ? 'reveal' : ''} ${slot.id === firstEmptySlotId ? 'is-first-hint' : ''}`}
                    style={{
                      left: `${slot.x}%`,
                      top: `${slot.y}%`,
                      height: `${(st ? FLOWER_H[spriteForStem(st).kind] : 8) * slot.scale}%`,
                      width: st ? undefined : `${(8 * slot.scale) / (16 / 9)}%`,
                      ...(st && bloomed ? { animationDelay: `${slot.id * 0.09}s` } : {}),
                    }}
                    data-testid={`flo-slot-${slot.id}`}
                    data-flower={st?.flower ?? ''}
                    data-tint={st?.tint ?? ''}
                    aria-label={st ? `${slot.name} 꽃 빼기` : `${slot.name}에 꽂기`}
                    onClick={() => tapFlowerSlot(slot.id)}
                  >
                    {st ? (
                      <img
                        src={spriteForStem(st).url}
                        alt={`${slot.name} ${st.flower}`}
                        className={`flo-flower-img rot-${slot.rot}`}
                        draggable={false}
                      />
                    ) : (
                      <span className="flo-slot-hint plus">
                        <Icon name="plus" size={16} />
                      </span>
                    )}
                  </button>
                );
              })}

              {/* 그릇 — 꽃 줄기를 앞에서 가려 준다 */}
              <div className="flo-vessel" style={{ bottom: `${VESSEL_DRAW[vessel].bottomPct}%`, height: `${VESSEL_DRAW[vessel].hPct}%` }}>
                <span className="flo-contact-shadow" aria-hidden="true" />
                <img src={vesselImg} alt={floristVesselName(vessel)} data-testid="flo-vessel-img" draggable={false} />
              </div>

              {/* 3단계: 리본 · 카드 */}
              {bloomed && (
                <>
                  <div className="flo-ribbon" style={{ bottom: `${ribbonBottom}%`, width: `${ribbonW}%` }}>
                    <img src={assetUrl(`florist/ribbon-${ribbon}.png`)} alt="리본" data-testid="flo-ribbon-img" draggable={false} />
                  </div>
                  <div className="flo-card" style={{ bottom: `${VESSEL_DRAW[vessel].bottomPct + VESSEL_DRAW[vessel].hPct * 0.06}%` }}>
                    <img src={assetUrl(`florist/card-${card}.png`)} alt="카드" data-testid="flo-card-img" draggable={false} />
                  </div>
                </>
              )}

              {/* 2단계: 시든 잎 — 눌러서 정리 */}
              {stage === 'care' &&
                WILTED_POS.slice(0, wiltedLeft).map((w, i) => (
                  <button
                    key={`wilted-${i}`}
                    type="button"
                    className="flo-wilted"
                    style={{ left: w.left, top: w.top, ['--rot' as string]: `${w.rot}deg` }}
                    data-testid={`flo-wilted-${i}`}
                    aria-label="시든 잎 정리"
                    onClick={trimWilted}
                  >
                    <img src={assetUrl('florist/leaf-wilted.png')} alt="" draggable={false} />
                    <span className="flo-wilted-x" aria-hidden="true">
                      <Icon name="close" size={12} strokeWidth={2.4} />
                    </span>
                  </button>
                ))}

              {/* 3단계: 개화 반짝임 */}
              {bloomed && (
                <div className="flo-sparkles" aria-hidden="true">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <span key={i} className={`flo-spark s${i}`} style={{ animationDelay: `${0.25 + i * 0.11}s` }}>
                      <Icon name="sparkle" size={i % 2 ? 16 : 22} />
                    </span>
                  ))}
                </div>
              )}
            </FloristScene>
          </div>

          {/* 3단계 개화 안내 — 완성품 무대 밖, 도구판 위 별도 슬롯 */}
          {bloomed && payload.surpriseTitle && (
            <div className="flo-surprise-bar" data-testid="flo-surprise">
              <b data-testid="flo-surprise-title">
                <Icon name="sparkle" size={14} /> {payload.surpriseTitle}
              </b>
              <span data-testid="flo-surprise-line">{payload.surpriseLine}</span>
            </div>
          )}

          {/* ── v1.3 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className={`flo-tray flo-tray-${stage}`} data-testid="flo-tray" data-stage={stage}>
            {stage === 'arrange' && (
              <>
                {/* v1.3 보정 — 탭과 다음 단계 버튼을 한 줄에 두고, 도구 칩 줄에는 트레이 전체 폭을 내준다 */}
                <div className="flo-tray-head">
                  <div className="flo-tray-tabs" role="tablist" aria-label="꽃기 도구">
                    <button type="button" role="tab" aria-selected={arrangeTab === 'vessel'} className={`flo-tray-tab ${arrangeTab === 'vessel' ? 'on' : ''}`} data-testid="flo-tab-vessel" onClick={() => { sound.play('tap'); scrollToolsTo('vessel'); }}>그릇</button>
                    <button type="button" role="tab" aria-selected={arrangeTab === 'flower'} className={`flo-tray-tab ${arrangeTab === 'flower' ? 'on' : ''}`} data-testid="flo-goto-flowers" onClick={() => { sound.play('tap'); scrollToolsTo('flower'); }}>꽃</button>
                    <button type="button" role="tab" aria-selected={arrangeTab === 'leaf'} className={`flo-tray-tab ${arrangeTab === 'leaf' ? 'on' : ''}`} data-testid="flo-goto-leaves" onClick={() => { sound.play('tap'); scrollToolsTo('leaf'); }}>잎</button>
                  </div>
                  <div className="flo-tray-action">
                    {blockReason && <span className="flo-block-hint" data-testid="flo-block-hint">{blockReason}</span>}
                    <button type="button" className={`btn btn-primary btn-lg flo-next-btn ${blockReason ? 'is-blocked' : ''}`} data-testid="flo-next-btn" data-step="arrange" onClick={goCare}>
                      가꾸기로 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="flo-tray-row" role="tabpanel" data-tab={arrangeTab}>
                  {arrangeTab === 'vessel' && (
                    <div className="flo-tray-options" data-testid="flo-tray-vessel">
                      {FLORIST_VESSELS.map((v) => (
                        <button key={v.id} type="button" className={`flo-pick ${vessel === v.id ? 'on' : ''}`} data-testid={`flo-vessel-${v.id}`} aria-pressed={vessel === v.id} title={v.hint} onClick={() => chooseVessel(v.id)}>
                          {v.name}
                        </button>
                      ))}
                      <span className="flo-tray-sep" aria-hidden="true" />
                      {vesselDef.colors.map((c) => (
                        <button key={c.id} type="button" className={`flo-tint ${vesselColor === c.id ? 'on' : ''}`} data-testid={`flo-vessel-color-${c.id}`} aria-pressed={vesselColor === c.id} title={c.name} aria-label={c.name} onClick={() => chooseVesselColor(c.id)}>
                          <i style={{ background: vesselColorSwatch(c.id) }} />
                        </button>
                      ))}
                    </div>
                  )}
                  {arrangeTab === 'flower' && (
                    <div className="flo-tray-options" data-testid="flo-tray-flower">
                      {FLORIST_FLOWERS.map((f) => (
                        <button key={f.id} type="button" className={`flo-pick flo-flower-btn ${selectedFlower === f.id ? 'on' : ''}`} data-testid={`flo-flower-${f.id}`} aria-pressed={selectedFlower === f.id} title={f.hint} onClick={() => { setSelectedFlower(f.id); sound.play('select'); }}>
                          {/* v2.0 보정 — 모두 같은 분홍 점이 아니라, 고른 색이 입혀진 그 꽃의 실제 모습(활짝 핀 썸네일)을 보여 준다 */}
                          <img className="flo-flower-thumb" src={floristFlowerSpriteUrl('bloom', f.id, selectedTint)} alt="" aria-hidden="true" draggable={false} />
                          <span className="flo-pick-name">{f.name}</span>
                        </button>
                      ))}
                      <span className="flo-tray-sep" aria-hidden="true" />
                      <button type="button" className={`flo-current-tint ${tintPaletteOpen ? 'open' : ''}`} data-testid="flo-tint-toggle" aria-expanded={tintPaletteOpen} aria-label={`꽃 색 고르기 — 지금 ${TINT_BY_ID[selectedTint]?.name ?? ''}`} onClick={() => { sound.play('tap'); setTintPaletteOpen((v) => !v); }}>
                        {/* v2.0 보정 — 다섯 번째 꽃처럼 보이지 않게 '색 · 분홍 ▾' 색상 선택 버튼으로 */}
                        <span className="flo-tint-kicker">색 ·</span>
                        <i style={{ background: TINT_BY_ID[selectedTint]?.hex ?? '#F2B4C6' }} aria-hidden="true" />
                        <span className="flo-tint-name">{TINT_BY_ID[selectedTint]?.name ?? '색'}</span>
                        <Icon name="caretDown" size={14} className={`flo-tint-caret ${tintPaletteOpen ? 'up' : ''}`} />
                      </button>
                    </div>
                  )}
                  {arrangeTab === 'leaf' && (
                    <div className="flo-tray-options" data-testid="flo-tray-leaf">
                      {FLORIST_LEAVES.map((l) => (
                        <button key={l.id} type="button" className={`flo-pick flo-leaf-btn ${selectedLeaf === l.id ? 'on' : ''}`} data-testid={`flo-leaf-${l.id}`} aria-pressed={selectedLeaf === l.id} title={l.hint} onClick={() => { setSelectedLeaf(l.id); sound.play('select'); }}>
                          <img src={floristLeafSpriteUrl(l.id)} alt="" draggable={false} />
                          <span className="flo-pick-name">{l.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {arrangeTab === 'flower' && tintPaletteOpen && (
                  <div className="flo-tint-palette" data-testid="flo-tint-palette" role="radiogroup" aria-label="꽃 색">
                    {FLORIST_TINTS.map((t) => (
                      <button key={t.id} type="button" role="radio" aria-checked={selectedTint === t.id} className={`flo-tint ${selectedTint === t.id ? 'on' : ''}`} data-testid={`flo-tint-${t.id}`} aria-pressed={selectedTint === t.id} title={`${t.name} 꽃`} onClick={() => { setSelectedTint(t.id); sound.play('snap'); setTintPaletteOpen(false); }}>
                        <i style={{ background: t.hex }} />
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {stage === 'care' && (
              <div className="flo-care-row" data-testid="flo-care-tools">
                {FLORIST_CARE_KEYS.map((k) => {
                  const z = zone[k];
                  const v = care[k];
                  const inZone = floristCareInZone(v, z);
                  const left = Math.max(0, z.center - z.tol);
                  const right = Math.min(100, z.center + z.tol);
                  const careIcon: 'drop' | 'sun' | 'sprout' = k === 'water' ? 'drop' : k === 'sun' ? 'sun' : 'sprout';
                  return (
                    <div key={k} className={`flo-care-card ${inZone ? 'ok' : ''}`} data-testid={`flo-gauge-${k}`} data-value={v} data-inzone={inZone ? 'true' : 'false'}>
                      <div className="flo-care-head">
                        <span className="flo-care-name">
                          <Icon name={careIcon} size={16} /> {FLORIST_CARE_LABELS[k].name}
                        </span>
                        <b>{inZone ? '알맞음' : String(v)}</b>
                      </div>
                      <div className="flo-care-meter">
                        <button type="button" className="btn btn-ghost btn-round flo-step-btn" data-testid={`flo-step-${k}-minus`} aria-label={`${FLORIST_CARE_LABELS[k].name} 줄이기`} onClick={() => adjustCare(k, -FLORIST_CARE_STEP)}>
                          <Icon name="minus" size={15} />
                        </button>
                        <div className="flo-gauge-v13" aria-hidden="true">
                          <span className="flo-gauge-zone" style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }} />
                          <span className="flo-gauge-marker" data-inzone={inZone ? 'true' : 'false'} style={{ left: `${v}%` }} />
                        </div>
                        <button type="button" className="btn btn-wood btn-round flo-step-btn" data-testid={`flo-step-${k}-plus`} aria-label={`${FLORIST_CARE_LABELS[k].name} 늘리기`} onClick={() => adjustCare(k, FLORIST_CARE_STEP)}>
                          <Icon name="plus" size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {stage === 'care' && (
              <div className="flo-tray-foot">
                {blockReason && <span className="flo-block-hint" data-testid="flo-block-hint">{blockReason}</span>}
                <button type="button" className="btn btn-ghost btn-sm" data-testid="flo-prev-btn" onClick={goArrange}>
                  <Icon name="arrowLeft" size={14} /> 다시 꽂기
                </button>
                <button type="button" className={`btn btn-primary btn-lg flo-next-btn ${blockReason ? 'is-blocked' : ''}`} data-testid="flo-next-btn" data-step="care" onClick={goBloom}>
                  꽃 피우기 <Icon name="sparkle" size={16} />
                </button>
              </div>
            )}

            {stage === 'bloom' && (
              <>
                <div className="flo-tray-options flo-bloom-options" data-testid="flo-bloom-tools">
                  <span className="flo-tray-label">리본</span>
                  {FLORIST_RIBBONS.map((r) => (
                    <button key={r.id} type="button" className={`flo-tint ${ribbon === r.id ? 'on' : ''}`} data-testid={`flo-ribbon-${r.id}`} aria-pressed={ribbon === r.id} title={r.hint} onClick={() => { pushUndo(); setRibbon(r.id); sound.play('snap'); }}>
                      <i style={{ background: ribbonSwatch(r.id) }} />
                      <span>{r.name.replace(' 리본', '')}</span>
                    </button>
                  ))}
                  <span className="flo-tray-sep" aria-hidden="true" />
                  <span className="flo-tray-label">카드</span>
                  {FLORIST_CARDS.map((c) => (
                    <button key={c.id} type="button" className={`flo-pick flo-card-btn ${card === c.id ? 'on' : ''}`} data-testid={`flo-card-${c.id}`} aria-pressed={card === c.id} title={c.hint} onClick={() => { pushUndo(); setCard(c.id); sound.play('snap'); }}>
                      <span className="flo-pick-name">{c.name}</span>
                    </button>
                  ))}
                </div>
                <div className="flo-tray-foot">
                  <button type="button" className="btn btn-ghost btn-sm" data-testid="flo-edit-btn" onClick={goCareBack}>
                    <Icon name="arrowLeft" size={14} /> 가꾸기로
                  </button>
                  <button type="button" className="btn btn-primary btn-lg tool-next complete-btn flo-complete-btn" data-testid="flo-complete-btn" onClick={onComplete}>
                    {isFree ? '작품 완성!' : '꽃꽂이 완성!'} <Icon name="sparkle" size={16} />
                  </button>
                </div>
              </>
            )}
          </div>

        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="flower" onClose={() => setOrderOpen(false)} className="confirm-card flo-order-modal" testId="flo-order-modal">
          <p className="modal-text soft">{mission.fromName}의 부탁 · {orderChipText}</p>
          <ul className="cond-list">
            {displayCheckList.map((c) => (
              <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                <span className="cond-mark" aria-hidden="true">{c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}</span>
                <span className="cond-ico" aria-hidden="true"><Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} /></span>
                <span className="cond-text"><b>{c.label}</b><small>{c.hint}</small></span>
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="flo-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="flower" onClose={() => setMissing(null)} className="confirm-card flo-missing-modal" testId="missing-card">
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
                setStage('arrange');
                setArrangeTab('vessel');
              }}
            >
              <Icon name="flower" size={14} /> 꽂기로 돌아가기
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
              알겠어요!
            </button>
          </div>
        </Modal>
      )}

      <WorkResultModal
        open={checkOpen}
        jobId="florist"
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
          if (wid) void openBaker('free', wid, 'florist');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="꽃내음 화원"
          onClose={() => setLimitOpen(false)}
          onContinue={() => setLimitOpen(false)}
          onCleanup={limitCleanup}
        />
      )}

      {exitConfirm && (
        <Modal
          title="꽃꽂이를 그만둘까요?"
          icon="flower"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 꽂은 꽃과 가꾸기 기록이 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 꽂기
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

function vesselColorSwatch(id: string): string {
  const map: Record<string, string> = {
    cream: '#F6ECDC',
    pink: '#F2B4C6',
    sky: '#A9CDEE',
    lavender: '#C9B8EC',
    mint: '#A8DCC4',
    terracotta: '#D4957A',
    sage: '#A8BCA1',
  };
  return map[id] ?? '#E7DCC9';
}

function ribbonSwatch(id: string): string {
  const map: Record<string, string> = {
    pink: '#F2A0B8',
    sage: '#A8BCA1',
    butter: '#F0D58C',
    lavender: '#C9B6EF',
  };
  return map[id] ?? TINT_BY_ID.pink.hex;
}
