import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeFloristDraft } from '../domain/activityDrafts';
import { CoinPill, Modal, XpPill, TopBar } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import { josa } from '../domain/josa';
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
  FLORIST_FLOWER_NEEDS,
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
  floristVesselColorName,
  floristVesselLayout,
  floristVesselMouth,
  floristVesselName,
  isFloristV2,
  suggestFloristTitle,
} from '../data/florist';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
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
  const arrangeScrollRef = useRef<HTMLDivElement | null>(null);
  const flowerGroupRef = useRef<HTMLDivElement | null>(null);
  const leafGroupRef = useRef<HTMLDivElement | null>(null);
  const vesselGroupRef = useRef<HTMLDivElement | null>(null);
  const scrollToolsTo = (which: 'vessel' | 'flower' | 'leaf') => {
    const sc = arrangeScrollRef.current;
    const g = which === 'flower' ? flowerGroupRef.current : which === 'leaf' ? leafGroupRef.current : vesselGroupRef.current;
    if (!sc || !g) return;
    const sr = sc.getBoundingClientRect();
    const gr = g.getBoundingClientRect();
    const left = Math.max(0, sc.scrollLeft + (gr.left - sr.left) - 6);
    const top = Math.max(0, sc.scrollTop + (gr.top - sr.top) - 4);
    sc.scrollTo({ left, top, behavior: 'smooth' });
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
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'florist');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;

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
    setVessel(id);
    const def = VESSEL_BY_ID[id];
    if (!def.colors.some((c) => c.id === vesselColor)) setVesselColor(def.colors[0].id);
    sound.play('select');
    // 그릇을 골랐으면 이어서 꽃 목록이 보이도록 도구판을 꽃 그룹으로 넘긴다
    window.requestAnimationFrame(() => scrollToolsTo('flower'));
  };
  const chooseVesselColor = (c: string) => {
    setVesselColor(c);
    sound.play('snap');
  };
  const tapFlowerSlot = (slotId: number) => {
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
    setStems([]);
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
      const next: FloristCare = { ...prev, [key]: v };
      // 물을 줄 때마다 영양제가 조금씩 씻겨 내려가요 — 물 먼저, 영양제는 나중에!
      if (key === 'water' && delta > 0) next.nutrient = Math.max(0, prev.nutrient - 5);
      return next;
    });
    sound.play(key === 'water' ? 'water' : key === 'sun' ? 'tap' : 'pop');
  };
  const trimWilted = () => {
    if (wiltedLeft <= 0) return;
    setTrimmedLeaves((n) => Math.min(FLORIST_WILTED_COUNT, n + 1));
    sound.play('snip');
    if (wiltedLeft === 1) setTimeout(() => sound.play('sparkle'), 140);
  };

  const goCare = () => {
    if (stems.length === 0) {
      sound.play('softError');
      setToast('꽃 봉오리를 하나 이상 꽂아 주세요! 자리를 누르면 꽂혀요.', 'info', 'soft');
      return;
    }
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
    setMissing(null);
    sound.play('bloom');
    setStage('bloom');
  };
  const goArrange = () => {
    setMissing(null);
    sound.play('page');
    setStage('arrange');
  };
  const goCareBack = () => {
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

  const speech =
    stage === 'arrange'
      ? stems.length === 0
        ? '그릇을 고르고, 꽃 봉오리와 잎을 자리에 꽂아요!'
        : `봉오리 ${stems.length}송이 · 잎 ${leaves.length}가지 — 자리를 눌러 빼거나 바꿀 수 있어요`
      : stage === 'care'
        ? wiltedLeft > 0
          ? `시든 잎이 ${wiltedLeft}장 남았어요! 무대에서 시든 잎을 눌러 정리해요`
          : careOk
            ? '물·햇빛·영양제 모두 알맞아요! 이제 꽃을 피워 볼까요?'
            : '물·햇빛·영양제를 초록 구간에 맞춰요. 물을 주면 영양제가 조금 씻겨 내려가요!'
        : '봉오리가 활짝 피었어요! 리본과 카드로 마무리해요';

  return (
    <div className="screen baker-screen activity-screen florist-screen florist-lab" data-testid="florist-screen" data-stage={stage}>
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="florist-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name={isFree ? 'palette' : 'flower'} size={16} /> {isFree ? '자유 창작' : '꽃내음 화원 · 봉오리 개화 꽃꽂이'}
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
            <button className="btn btn-hud btn-sage" data-testid="florist-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel florist-order" data-testid="order-panel">
          <div className="order-panel-scroll">
            <div className="order-head">
              <span className="order-icon" data-testid="order-icon">
                <Icon name={isFree ? 'palette' : 'flower'} size={26} strokeWidth={1.4} />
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
                    <small>그릇 색 · 꽃 색 · 자리 · 잎 · 리본 · 카드를 자유롭게</small>
                  </span>
                </div>
              </>
            )}
            {isFree && (
              <div className="free-ribbon big">
                <Icon name="palette" size={20} />
                <span>
                  무엇이든 <b>마음대로!</b>
                  <small>그릇·꽃·색·자리·가꾸기·마무리를 내 마음껏 꾸며요.</small>
                </span>
              </div>
            )}
            {/* 꽃꽂이 메모 — 지금까지 꽂은 구성 */}
            <div className="flo-memo-card" data-testid="flo-memo-card">
              <div className="flo-memo-head">
                <img src={vesselImg} alt="" draggable={false} />
                <div>
                  <b>{floristVesselName(vessel)} · {floristVesselColorName(vessel, vesselColor)}</b>
                  <small>봉오리 {stems.length}송이 · 잎 {leaves.length}가지</small>
                </div>
              </div>
              <div className="flo-memo-care">
                {FLORIST_CARE_KEYS.map((k) => {
                  const ok = floristCareInZone(care[k], zone[k]);
                  return (
                    <span key={k} className={`flo-care-chip ${ok ? 'ok' : ''}`} data-testid={`flo-care-chip-${k}`} data-ok={ok ? 'true' : 'false'}>
                      {FLORIST_CARE_LABELS[k].icon} {FLORIST_CARE_LABELS[k].name} {ok ? '✓' : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="order-panel-foot">
            <div className="baker-steps" aria-label="꽃꽂이 순서">
              {STAGES.map((s, i) => (
                <span key={s.id} className={`bstep ${stage === s.id ? 'now' : ''} ${STAGES.findIndex((x) => x.id === stage) > i ? 'done' : ''}`} data-testid={`florist-stage-${s.id}`}>
                  <b>{i + 1}</b>
                  {s.label}
                </span>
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
                    className={`flo-flower-slot ${st ? 'filled' : ''} ${st && bloomed ? 'reveal' : ''}`}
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

          {/* ── 단계별 도구판 ── */}
          {stage === 'arrange' && (
            <div className="baker-tools activity-tools flo-tools flo-arrange-tools" data-testid="flo-arrange-tools">
              <div className="activity-tool-scroll" ref={arrangeScrollRef}>
                <div className="tool-group scroll-x" ref={vesselGroupRef}>
                  <span className="tool-label">
                    그릇 <small>꽃을 꽂을 그릇을 골라요</small>
                  </span>
                  <div className="chip-row">
                    {FLORIST_VESSELS.map((v) => (
                      <button
                        key={v.id}
                        className={`cake-chip flo-vessel-chip ${vessel === v.id ? 'on' : ''}`}
                        data-testid={`flo-vessel-${v.id}`}
                        aria-pressed={vessel === v.id}
                        title={v.hint}
                        onClick={() => chooseVessel(v.id)}
                      >
                        {v.name}
                      </button>
                    ))}
                    <span className="flo-chip-sep" aria-hidden="true" />
                    {vesselDef.colors.map((c) => (
                      <button
                        key={c.id}
                        className={`flo-color-chip ${vesselColor === c.id ? 'on' : ''}`}
                        data-testid={`flo-vessel-color-${c.id}`}
                        aria-pressed={vesselColor === c.id}
                        title={c.name}
                        onClick={() => chooseVesselColor(c.id)}
                      >
                        <i style={{ background: vesselColorSwatch(c.id) }} /> {c.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="cake-chip flo-goto-chip"
                      data-testid="flo-goto-flowers"
                      onClick={() => scrollToolsTo('flower')}
                    >
                      꽃 고르기 <Icon name="arrowRight" size={13} />
                    </button>
                  </div>
                </div>
                <div className="tool-group scroll-x" ref={flowerGroupRef}>
                  <span className="tool-label">
                    꽃 봉오리 <small>꽃을 고르고 무대의 빈 자리를 누르면 꽂혀요</small>
                    <button type="button" className="flo-goto-back" aria-label="그릇 고르기로 돌아가기" onClick={() => scrollToolsTo('vessel')}>
                      <Icon name="arrowLeft" size={12} /> 그릇
                    </button>
                  </span>
                  <div className="chip-row">
                    {FLORIST_FLOWERS.map((f) => (
                      <button
                        key={f.id}
                        className={`shape-card pick-card flo-flower-btn ${selectedFlower === f.id ? 'on' : ''}`}
                        data-testid={`flo-flower-${f.id}`}
                        aria-pressed={selectedFlower === f.id}
                        title={f.hint}
                        onClick={() => {
                          setSelectedFlower(f.id);
                          sound.play('select');
                        }}
                      >
                        <span className="pick-thumb">
                          <img src={floristFlowerSpriteUrl('bud', f.id, selectedTint)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">{f.name}</span>
                      </button>
                    ))}
                    <span className="flo-chip-sep" aria-hidden="true" />
                    {FLORIST_TINTS.map((t) => (
                      <button
                        key={t.id}
                        className={`flo-tint-chip ${selectedTint === t.id ? 'on' : ''}`}
                        data-testid={`flo-tint-${t.id}`}
                        aria-pressed={selectedTint === t.id}
                        title={`${t.name} 꽃`}
                        onClick={() => {
                          setSelectedTint(t.id);
                          sound.play('snap');
                        }}
                      >
                        <i style={{ background: t.hex }} />
                        <span>{t.name}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="cake-chip flo-goto-chip"
                      data-testid="flo-goto-leaves"
                      onClick={() => scrollToolsTo('leaf')}
                    >
                      잎 가지 <Icon name="arrowRight" size={13} />
                    </button>
                  </div>
                </div>
                <div className="tool-group scroll-x" ref={leafGroupRef}>
                  <span className="tool-label">
                    잎 가지 <small>꽃 뒤 왼쪽·오른쪽 자리를 눌러 꽂아요</small>
                  </span>
                  <div className="chip-row">
                    {FLORIST_LEAVES.map((l) => (
                      <button
                        key={l.id}
                        className={`shape-card pick-card flo-leaf-btn ${selectedLeaf === l.id ? 'on' : ''}`}
                        data-testid={`flo-leaf-${l.id}`}
                        aria-pressed={selectedLeaf === l.id}
                        title={l.hint}
                        onClick={() => {
                          setSelectedLeaf(l.id);
                          sound.play('select');
                        }}
                      >
                        <span className="pick-thumb">
                          <img src={floristLeafSpriteUrl(l.id)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">{l.name}</span>
                      </button>
                    ))}
                    {(stems.length > 0 || leaves.length > 0) && (
                      <button className="cake-chip" data-testid="flo-clear-btn" onClick={clearArrangement}>
                        <Icon name="undo" size={13} /> 모두 비우기
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="tool-actions">
                {isFree && (
                  <button className="btn btn-ghost" data-testid="flo-quick-btn" onClick={quickFill}>
                    <Icon name="sparkle" size={15} /> 빠르게 꽂기
                  </button>
                )}
                <button
                  className={`btn btn-primary btn-lg tool-next ${stems.length > 0 ? '' : 'is-locked'}`}
                  data-testid="flo-next-btn"
                  data-step="arrange"
                  onClick={goCare}
                >
                  가꾸기로 <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          )}

          {stage === 'care' && (
            <div className="baker-tools activity-tools flo-tools flo-care-tools" data-testid="flo-care-tools">
              <div className="activity-tool-scroll">
                <div className="flo-care-row">
                  {FLORIST_CARE_KEYS.map((k) => {
                    const z = zone[k];
                    const v = care[k];
                    const inZone = floristCareInZone(v, z);
                    const left = Math.max(0, z.center - z.tol);
                    const right = Math.min(100, z.center + z.tol);
                    return (
                      <div
                        key={k}
                        className={`flo-gauge-card ${inZone ? 'ok' : ''}`}
                        data-testid={`flo-gauge-${k}`}
                        data-value={v}
                        data-inzone={inZone ? 'true' : 'false'}
                      >
                        <div className="flo-gauge-head">
                          <span>{FLORIST_CARE_LABELS[k].icon} {FLORIST_CARE_LABELS[k].name}</span>
                          <b>{inZone ? '알맞음!' : String(v)}</b>
                        </div>
                        <div className="flo-gauge" aria-hidden="true">
                          <span className="flo-gauge-zone" style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }} />
                          <span className="flo-gauge-marker" data-inzone={inZone ? 'true' : 'false'} style={{ left: `${v}%` }} />
                        </div>
                        <div className="flo-gauge-btns">
                          <button type="button" className="btn btn-ghost btn-sm" data-testid={`flo-step-${k}-minus`} aria-label={`${FLORIST_CARE_LABELS[k].name} 줄이기`} onClick={() => adjustCare(k, -FLORIST_CARE_STEP)}>
                            <Icon name="minus" size={14} />
                          </button>
                          <button type="button" className="btn btn-wood btn-sm" data-testid={`flo-step-${k}-plus`} aria-label={`${FLORIST_CARE_LABELS[k].name} 늘리기`} onClick={() => adjustCare(k, FLORIST_CARE_STEP)}>
                            <Icon name="plus" size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flo-needs-row">
                  {zone.flowers.map((f) => (
                    <span key={f} className="flo-need-chip" data-testid={`flo-need-${f}`}>
                      <b>{FLORIST_FLOWERS.find((x) => x.id === f)?.name}</b>
                      💧{FLORIST_FLOWER_NEEDS[f].water} · ☀️{FLORIST_FLOWER_NEEDS[f].sun} · 🌿{FLORIST_FLOWER_NEEDS[f].nutrient}
                    </span>
                  ))}
                  <span className="flo-care-tip">
                    <Icon name="drop" size={13} /> 물을 주면 영양제가 조금씩 씻겨 내려가요 — 물을 먼저, 영양제는 나중에!
                  </span>
                </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost btn-sm" data-testid="flo-prev-btn" onClick={goArrange}>
                  <Icon name="arrowLeft" size={14} /> 다시 꽂기
                </button>
                {isFree && (
                  <button className="btn btn-ghost" data-testid="flo-quick-btn" onClick={quickFill}>
                    <Icon name="sparkle" size={15} /> 빠르게 가꾸기
                  </button>
                )}
                <button
                  className={`btn btn-primary btn-lg tool-next ${careOk && wiltedLeft === 0 ? '' : 'is-locked'}`}
                  data-testid="flo-next-btn"
                  data-step="care"
                  onClick={goBloom}
                >
                  꽃 피우기 <Icon name="sparkle" size={16} />
                </button>
              </div>
            </div>
          )}

          {stage === 'bloom' && (
            <div className="baker-tools activity-tools flo-tools flo-bloom-tools" data-testid="flo-bloom-tools">
              <div className="activity-tool-scroll">
                <div className="tool-group scroll-x">
                  <span className="tool-label">
                    리본 <small>그릇에 리본을 매어요</small>
                  </span>
                  <div className="chip-row">
                    {FLORIST_RIBBONS.map((r) => (
                      <button
                        key={r.id}
                        className={`flo-color-chip ${ribbon === r.id ? 'on' : ''}`}
                        data-testid={`flo-ribbon-${r.id}`}
                        aria-pressed={ribbon === r.id}
                        title={r.hint}
                        onClick={() => {
                          setRibbon(r.id);
                          sound.play('snap');
                        }}
                      >
                        <i style={{ background: ribbonSwatch(r.id) }} /> {r.name.replace(' 리본', '')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tool-group scroll-x">
                  <span className="tool-label">
                    카드 <small>꽃에 이름표 카드를 달아요</small>
                  </span>
                  <div className="chip-row">
                    {FLORIST_CARDS.map((c) => (
                      <button
                        key={c.id}
                        className={`shape-card pick-card flo-card-btn ${card === c.id ? 'on' : ''}`}
                        data-testid={`flo-card-${c.id}`}
                        aria-pressed={card === c.id}
                        title={c.hint}
                        onClick={() => {
                          setCard(c.id);
                          sound.play('snap');
                        }}
                      >
                        <span className="pick-thumb">
                          <img src={assetUrl(`florist/card-${c.id}.png`)} alt="" draggable={false} />
                        </span>
                        <span className="shape-name">{c.name.replace(' 카드', '')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="tool-actions">
                <button className="btn btn-ghost btn-sm" data-testid="flo-edit-btn" onClick={goCareBack}>
                  <Icon name="arrowLeft" size={14} /> 가꾸기로
                </button>
                {isFree && (
                  <button className="btn btn-ghost" data-testid="flo-quick-btn" onClick={quickFill}>
                    <Icon name="sparkle" size={15} /> 빠르게 완성
                  </button>
                )}
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="flo-complete-btn" onClick={onComplete}>
                  {isFree ? '작품 완성!' : '꽃꽂이 완성!'} <Icon name="sparkle" size={16} />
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
                <button
                  className="btn btn-info btn-sm"
                  onClick={() => {
                    setMissing(null);
                    setStage('arrange');
                  }}
                >
                  <Icon name="flower" size={14} /> 꽂기로 돌아가기
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
                  알겠어요!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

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
