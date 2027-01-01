import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeFashionDraft } from '../domain/activityDrafts';
import { AvatarImg, Modal } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import { josa } from '../domain/josa';
import type {
  FashionBaseId,
  FashionDecoPlacement,
  FashionDyeId,
  FashionDyeStyleId,
  FashionFabricId,
  FashionWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  DYE_BY_ID,
  FABRIC_BY_ID,
  FASHION_BASES,
  FASHION_DECOS,
  FASHION_DYES,
  FASHION_DYE_STYLES,
  FASHION_FABRICS,
  FASHION_V2_MAX_DECOS,
  TARGET_COLOR_BY_ID,
  FASHION_COLOR_TOLERANCE,
  buildFashionPayload,
  colorDistanceHex,
  evaluateFashionOrder,
  fashionBaseBox,
  isFashionV2,
  mixDyeHex,
  nearestTargetColor,
  suggestFashionTitle,
} from '../data/fashion';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import {
  BOUTIQUE_DYE_TABS,
  boutiqueNextBlockReason,
  orderChipText,
  visibleTab,
  type BoutiqueDyeTab,
} from '../domain/v2';
import { fashionPointOnGarment, renderFashionTransparentCanvas } from '../render/fashion';
import { tintClaySprite } from '../render/florist';
import { assetUrl } from '../assets';
import { sound } from '../audio/sound';

type Stage = 'dye' | 'deco' | 'runway';
const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'dye', label: '염색' },
  { id: 'deco', label: '패치' },
  { id: 'runway', label: '런웨이' },
];

/** 무대 배경(stage-fashion.jpg) 비율 */
const FASHION_SCENE_ASPECT = 1344 / 756;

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

function FashionScene({ children, className }: { children: ReactNode; className?: string }) {
  const { ref, size } = useCoverFrame(FASHION_SCENE_ASPECT);
  return (
    <div className="fa-stage-scene" ref={ref}>
      <div
        className={`fa-scene-frame ${className ?? ''}`}
        style={{ width: size.w || undefined, height: size.h || undefined, visibility: size.w ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

interface FashionDraftData {
  [key: string]: unknown;
  stage: Stage;
  base: FashionBaseId;
  fabric: FashionFabricId;
  dyeA: FashionDyeId;
  dyeB: FashionDyeId;
  mix: number;
  dyeStyle: FashionDyeStyleId;
  decos: FashionDecoPlacement[];
  selectedDeco: string;
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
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
  const setToast = useGame((s) => s.setToast);
  const clearToast = useGame((s) => s.clearToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'fashion') {
        return w.payload as unknown as FashionWorkPayload;
      }
    }
    return null;
  }, [session, data]);
  const seedV2 = !!seedWork && isFashionV2(seedWork);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('fashion', session);
  const [initialDraft] = useState<FashionDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as FashionDraftData | undefined) ?? null;
  });

  const [stage, setStage] = useState<Stage>(initialDraft?.stage ?? (seedWork ? 'runway' : 'dye'));
  const [base, setBase] = useState<FashionBaseId>(
    initialDraft?.base ?? (seedV2 ? (seedWork!.base as FashionBaseId) : 'dress'),
  );
  const [fabric, setFabric] = useState<FashionFabricId>(
    initialDraft?.fabric ?? (seedV2 ? (seedWork!.fabric as FashionFabricId) : 'cotton'),
  );
  const [dyeA, setDyeA] = useState<FashionDyeId>(initialDraft?.dyeA ?? (seedV2 ? (seedWork!.dye?.a as FashionDyeId) : 'berry'));
  const [dyeB, setDyeB] = useState<FashionDyeId>(initialDraft?.dyeB ?? (seedV2 ? (seedWork!.dye?.b as FashionDyeId) : 'cream'));
  // 첫 주문('분홍빛 면 원피스')은 기본값 그대로면 색 조건이 이미 맞아 버려 섞을 필요가 없다 —
  // 일부러 진한 쪽(딸기 위주 25%)에서 시작해 아이가 직접 크림을 더 넣어 분홍빛을 만들도록 유도한다
  const firstOrderStartMix = mission?.templateId === 'fashion-first' && !seedV2 ? 25 : 55;
  const [mix, setMix] = useState<number>(initialDraft?.mix ?? (seedV2 ? seedWork!.dye?.mix ?? 50 : firstOrderStartMix));
  const [dyeStyle, setDyeStyle] = useState<FashionDyeStyleId>(
    initialDraft?.dyeStyle ?? (seedV2 ? seedWork!.dyeStyle ?? 'solid' : 'solid'),
  );
  const [decos, setDecos] = useState<FashionDecoPlacement[]>(
    initialDraft?.decos ?? (seedV2 ? (seedWork!.decos ?? []).map((d) => ({ ...d })) : []),
  );
  const [selectedDeco, setSelectedDeco] = useState<string>(initialDraft?.selectedDeco ?? 'ribbon');

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  // ── v2.0 작업대 정리: 한 번에 한 도구 그룹만 펼치고, 편집은 되돌리기로 되돌린다 ──
  const [dyeTab, setDyeTab] = useState<BoutiqueDyeTab>('base');
  const [moreOpen, setMoreOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  type UndoSnap = {
    base: FashionBaseId; fabric: FashionFabricId; dyeA: FashionDyeId; dyeB: FashionDyeId;
    mix: number; dyeStyle: FashionDyeStyleId; decos: FashionDecoPlacement[];
  };
  const [undoStack, setUndoStack] = useState<UndoSnap[]>([]);
  const pushUndo = () => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      { base, fabric, dyeA, dyeB, mix, dyeStyle, decos: decos.map((d) => ({ ...d })) },
    ]);
  };
  const undoLast = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setBase(last.base);
    setFabric(last.fabric);
    setDyeA(last.dyeA);
    setDyeB(last.dyeB);
    setMix(last.mix);
    setDyeStyle(last.dyeStyle);
    setDecos(last.decos.map((d) => ({ ...d })));
    setMissing(null);
    setUndoStack((prev) => prev.slice(0, -1));
    sound.play('page');
  };

  /** 단계별 경고 토스트 — 무대 안 하단 중앙에만 띄워 상단 안내 말풍선·런웨이 이름표와 겹치지 않게 한다 */
  const [stageToast, setStageToast] = useState<{ id: number; text: string; tone: 'soft' | 'info' } | null>(null);
  const stageToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStageRef = useRef<Stage>(stage);

  const garmentAreaRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ index: number; moved: boolean; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const stateRef = useRef({ stage, base, fabric, dyeA, dyeB, mix, dyeStyle, decos, selectedDeco });
  stateRef.current = { stage, base, fabric, dyeA, dyeB, mix, dyeStyle, decos, selectedDeco };

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('fashion');
  }, [session, mission, ensureJobMission]);

  // 단계별 경고 토스트 표시 (2.6초 뒤 자동으로 사라진다)
  const showStageToast = (text: string, tone: 'soft' | 'info' = 'soft') => {
    if (stageToastTimer.current) clearTimeout(stageToastTimer.current);
    const t = { id: Date.now(), text, tone };
    setStageToast(t);
    stageToastTimer.current = setTimeout(() => {
      setStageToast((p) => (p && p.id === t.id ? null : p));
    }, 2600);
  };
  // 단계가 바뀌면 이전 단계의 토스트·경고 메시지를 즉시 지운다 (전역 토스트도 함께)
  useEffect(() => {
    if (prevStageRef.current === stage) return;
    prevStageRef.current = stage;
    if (stageToastTimer.current) {
      clearTimeout(stageToastTimer.current);
      stageToastTimer.current = null;
    }
    setStageToast(null);
    clearToast();
  }, [stage, clearToast]);
  useEffect(
    () => () => {
      if (stageToastTimer.current) clearTimeout(stageToastTimer.current);
    },
    [],
  );

  useEffect(() => {
    (window as unknown as { __MT_FASHION__?: unknown }).__MT_FASHION__ = {
      getState: () => {
        const s = stateRef.current;
        const hex = mixDyeHex(s.dyeA, s.dyeB, s.mix);
        return {
          stage: s.stage,
          base: s.base,
          fabric: s.fabric,
          dyeA: s.dyeA,
          dyeB: s.dyeB,
          mix: s.mix,
          dyeStyle: s.dyeStyle,
          mixedHex: hex,
          colorName: nearestTargetColor(hex).target.name,
          colorTarget: nearestTargetColor(hex).target.id,
          decos: s.decos.map((d) => ({ ...d })),
          selectedDeco: s.selectedDeco,
        };
      },
    };
  }, []);

  // 작업 초안 저장 — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: FashionDraftData = serializeFashionDraft({ stage, base, fabric, dyeA, dyeB, mix, dyeStyle, decos, selectedDeco, workName });
    useGame.getState().setActivityDraft(draftKey, 'fashion', d);
  }, [draftKey, saved, stage, base, fabric, dyeA, dyeB, mix, dyeStyle, decos, selectedDeco, workName]);

  const payload: FashionWorkPayload = useMemo(
    () => buildFashionPayload(base, fabric, { a: dyeA, b: dyeB, mix }, dyeStyle, decos),
    [base, fabric, dyeA, dyeB, mix, dyeStyle, decos],
  );
  const mixedHex = useMemo(() => mixDyeHex(dyeA, dyeB, mix), [dyeA, dyeB, mix]);
  const nearest = useMemo(() => nearestTargetColor(mixedHex), [mixedHex]);
  const garmentUrl = useMemo(() => renderFashionTransparentCanvas(payload, 320).toDataURL('image/png'), [payload]);
  const bottleAUrl = useMemo(() => tintClaySprite('vet2/potion-empty.png', DYE_BY_ID[dyeA]?.hex ?? '#E0536E')?.toDataURL('image/png') ?? '', [dyeA]);
  const bottleBUrl = useMemo(() => tintClaySprite('vet2/potion-empty.png', DYE_BY_ID[dyeB]?.hex ?? '#FFF3DD')?.toDataURL('image/png') ?? '', [dyeB]);
  const bowlUrl = useMemo(() => tintClaySprite('vet2/mortar.png', mixedHex)?.toDataURL('image/png') ?? '', [mixedHex]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateFashionOrder(conditions, payload) : [];
  const suggested = suggestFashionTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'fashion');
  const shopName = getShopName(building);
  const colorCond = conditions.find((c) => c.key === 'color');
  const colorTarget = colorCond ? TARGET_COLOR_BY_ID[String(colorCond.value)] ?? null : null;
  const colorCondMet = colorTarget ? nearest.distance <= FASHION_COLOR_TOLERANCE : false;
  // 목표 색과 다를 때 방향 안내 — 같은 두 물감으로 목표에 가장 가까운 비율을 찾아 어느 물감을 더 넣을지 알려 준다
  const colorGuide = (() => {
    if (!colorTarget || colorCondMet) return '';
    let bestMix = mix;
    let bestD = Infinity;
    for (let m = 0; m <= 100; m += 5) {
      const d = colorDistanceHex(mixDyeHex(dyeA, dyeB, m), colorTarget.hex);
      if (d < bestD) {
        bestD = d;
        bestMix = m;
      }
    }
    if (bestD <= FASHION_COLOR_TOLERANCE + 8) {
      const nameB = DYE_BY_ID[dyeB]?.name ?? 'B';
      const nameA = DYE_BY_ID[dyeA]?.name ?? 'A';
      if (bestMix > mix) return `지금 색이 진해요 — 「${nameB}」${josa(nameB, '을/를')} 더 넣어 봐!`;
      return `지금 색이 연해요 — 「${nameA}」${josa(nameA, '을/를')} 더 넣어 봐!`;
    }
    const lum = (hex: string) => {
      const n = parseInt(hex.replace('#', ''), 16);
      return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    };
    const cur = lum(mixedHex);
    const tgt = lum(colorTarget.hex);
    if (cur < tgt - 8) return '지금 색이 진해요 — 크림 같은 밝은 물감을 더 넣어 봐!';
    if (cur > tgt + 8) return '지금 색이 연해요 — 진한 물감을 더 넣어 봐!';
    return '물감 종류를 바꿔서 섞어 봐!';
  })();
  const decoCondZones = conditions.filter((c) => c.key.startsWith('deco:') && ['top', 'middle', 'bottom'].includes(String(c.value)));

  // 무대에 표시할 꾸밈 구역 안내 (조건이 요구하는 위/아래 구역)
  const zoneBoxes = decoCondZones.map((c) => {
    const box = fashionBaseBox(base, 512);
    const z = String(c.value);
    const y0 = z === 'top' ? box.y : z === 'bottom' ? box.y + box.h * 0.6 : box.y + box.h * 0.42;
    const y1 = z === 'top' ? box.y + box.h * 0.42 : z === 'bottom' ? box.y + box.h : box.y + box.h * 0.6;
    return {
      key: c.key,
      label: z === 'top' ? '위쪽' : z === 'bottom' ? '아래쪽' : '가운데',
      left: (box.x / 512) * 100,
      top: (y0 / 512) * 100,
      width: (box.w / 512) * 100,
      height: ((y1 - y0) / 512) * 100,
      met: checks.find((k) => k.key === c.key)?.met ?? false,
    };
  });

  // ── 1단계: 실루엣·원단·염색 ──────────────────────────────────────
  const stepMix = (delta: number) => {
    const next = Math.max(0, Math.min(100, mix + delta));
    if (next === mix) return;
    pushUndo();
    setMix(next);
    sound.play('water');
  };
  const swapDyes = () => {
    pushUndo();
    setDyeA(dyeB);
    setDyeB(dyeA);
    setMix(100 - mix);
    sound.play('snap');
  };

  const goDeco = () => {
    setMissing(null);
    sound.play('page');
    setStage('deco');
  };
  const goRunway = () => {
    setMissing(null);
    sound.play('fanfare');
    setStage('runway');
  };
  const goDye = () => {
    setMissing(null);
    sound.play('page');
    setStage('dye');
  };
  const goDecoBack = () => {
    setMissing(null);
    sound.play('page');
    setStage('deco');
  };

  // ── 2단계: 패치 배치 ─────────────────────────────────────────────
  const normFromPointer = (e: React.PointerEvent<HTMLDivElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [clamp01((e.clientX - rect.left) / Math.max(1, rect.width)), clamp01((e.clientY - rect.top) / Math.max(1, rect.height))];
  };
  const hitDecoIndex = (nx: number, ny: number): number => {
    for (let i = decos.length - 1; i >= 0; i--) {
      const d = decos[i];
      if (Math.hypot(d.x - nx, d.y - ny) <= 0.085) return i;
    }
    return -1;
  };
  const onGarmentPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [nx, ny] = normFromPointer(e);
    const hit = hitDecoIndex(nx, ny);
    if (hit >= 0) {
      pushUndo();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      dragRef.current = { index: hit, moved: false, startX: nx, startY: ny, origX: decos[hit]?.x ?? nx, origY: decos[hit]?.y ?? ny };
      return;
    }
    if (!fashionPointOnGarment(base, nx, ny)) {
      sound.play('softError');
      showStageToast('옷 위에 올려 주세요! 옷 모양 안쪽을 누르면 패치가 붙어요.');
      return;
    }
    if (decos.length >= FASHION_V2_MAX_DECOS) {
      sound.play('softError');
      showStageToast(`장식은 ${FASHION_V2_MAX_DECOS}개까지 달 수 있어요! 하나를 빼고 달아요.`);
      return;
    }
    pushUndo();
    setDecos((prev) => [...prev, { id: selectedDeco, x: nx, y: ny, scale: 1, rot: 0 }]);
    sound.play('place');
  };
  const onGarmentPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const [nx, ny] = normFromPointer(e);
    if (Math.hypot(nx - drag.startX, ny - drag.startY) > 0.012) drag.moved = true;
    if (!fashionPointOnGarment(base, nx, ny)) return;
    setDecos((prev) => prev.map((d, i) => (i === drag.index ? { ...d, x: nx, y: ny } : d)));
  };
  const onGarmentPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (!drag.moved) {
      // 콕 누르면 빼기 (pointerdown 에서 이미 되돌리기 지점을 저장했다)
      setDecos((prev) => prev.filter((_, i) => i !== drag.index));
      sound.play('remove');
    } else {
      sound.play('snap');
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };
  // v1.1 — 시스템이 터치를 취소했을 때(pointercancel)는 탭이 아니다: 패치를 빼지 않고 원래 자리로 되돌린다
  const onGarmentPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag) {
      // 이동 중이었든 아니든 원래 자리로 되돌린다 — 취소는 빼기가 아니다
      setDecos((prev) => prev.map((d, i) => (i === drag.index ? { ...d, x: drag.origX, y: drag.origY } : d)));
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };
  const undoDeco = () => {
    if (decos.length === 0) return;
    pushUndo();
    setDecos(decos.slice(0, -1));
    sound.play('remove');
  };
  const clearDecos = () => {
    if (decos.length === 0) return;
    pushUndo();
    setDecos([]);
    sound.play('remove');
  };

  const onComplete = () => {
    if (!isFree) {
      const cks = evaluateFashionOrder(conditions, payload);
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
    if (stage === 'dye') {
      setFabric('velvet');
      setDyeStyle('gradient');
      sound.play('sparkle');
      setStage('deco');
      return;
    }
    if (stage === 'deco') {
      const box = fashionBaseBox(base, 512);
      const cx = (box.x + box.w / 2) / 512;
      const ty = (box.y + box.h * 0.26) / 512;
      setDecos((prev) => (prev.length > 0 ? prev : [{ id: selectedDeco, x: cx, y: ty, scale: 1, rot: 0 }]));
      sound.play('place');
      setStage('runway');
      return;
    }
    onComplete();
  };

  /** 더보기 — 옷을 처음 상태로 비운다 */
  const clearDesign = () => {
    setMoreOpen(false);
    pushUndo();
    setBase('dress');
    setFabric('cotton');
    setDyeA('berry');
    setDyeB('cream');
    setMix(55);
    setDyeStyle('solid');
    setDecos([]);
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
      setToast('주인공이 새 옷을 입었어요! 마을에서 걸어 다니는 모습을 볼 수 있어요.', 'hanger', 'good');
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
      const d: FashionDraftData = serializeFashionDraft({ stage, base, fabric, dyeA, dyeB, mix, dyeStyle, decos, selectedDeco, workName });
      useGame.getState().setActivityDraft(draftKey, 'fashion', d);
    }
    openAlbum({ returnToActivity: true });
  };

  const resetForNew = () => {
    useGame.getState().clearActivityDraft(draftKey);
    setStage('dye');
    setBase('dress');
    setFabric('cotton');
    setDyeA('berry');
    setDyeB('cream');
    setMix(55);
    setDyeStyle('solid');
    setDecos([]);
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
    else await openBaker('order', null, 'fashion');
  };

  const hasWork = !seedWork && (stage !== 'dye' || decos.length > 0 || fabric !== 'cotton' || dyeStyle !== 'solid' || base !== 'dress');
  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const protagonist = data.residents.find((r) => r.id === data.village.protagonistId && !r.isGuide) ?? data.residents.find((r) => !r.isGuide) ?? data.residents[0];
  const crew = data.residents.find((r) => r.jobId === 'fashion' && !r.isGuide) ?? null;
  const audience = [protagonist, crew].filter(Boolean) as typeof data.residents;

  // v2.0 — 무대 위 안내도 짧은 한마디만 (12~15자 내외)
  const speech =
    stage === 'dye'
      ? `지금 색은 ${nearest.target.name}${nearest.distance <= 25 ? ' — 딱 좋아!' : ''}`
      : stage === 'deco'
        ? decos.length === 0
          ? '옷 위를 눌러 패치를 붙여'
          : `패치 ${decos.length}개 — 콕 누르면 빼요`
        : '런웨이 조명이 켜졌어!';

  const unmetCount = checks.filter((c) => !c.met).length;
  const orderChip = isFree ? '' : orderChipText(checks);
  const blockReason = boutiqueNextBlockReason(stage, { decos: decos.length, maxDecos: FASHION_V2_MAX_DECOS, unmet: unmetCount });
  const dyeTabNow = visibleTab<BoutiqueDyeTab>(dyeTab, BOUTIQUE_DYE_TABS, 'base');
  const quickLabel = stage === 'dye' ? '빠르게 염색' : stage === 'deco' ? '빠르게 달기' : '빠르게 완성';
  const activeDye = dyeTabNow === 'dyeB' ? dyeB : dyeA;
  const openMore = () => {
    sound.play('tap');
    setMoreOpen((v) => !v);
  };

  return (
    <div className="screen baker-screen activity-screen fashion-screen fashion-lab boutique-v2" data-testid="fashion-screen" data-stage={stage}>
      <header className="hud hud-v13 v2-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="fashion-back-btn" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> <span>{shopName}</span>
          </button>
        </div>
        <div className="hud-center">
          <ol className="v2-steps" aria-label="부티크 순서">
            {STAGES.map((s, i) => (
              <li
                key={s.id}
                className={`v2-step ${stage === s.id ? 'now' : ''} ${STAGES.findIndex((x) => x.id === stage) > i ? 'done' : ''}`}
                data-testid={`fashion-stage-${s.id}`}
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
            data-testid="fashion-undo-btn"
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
              data-testid="fashion-more-btn"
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
          <div className="village-menu-panel v2-more-panel" data-testid="fashion-more-panel" role="menu" aria-label="더보기">
            {isFree && (
              <button type="button" className="village-menu-item" data-testid="fa-quick-btn" role="menuitem" onClick={quickFill}>
                <Icon name="sparkle" size={18} /> {quickLabel}
              </button>
            )}
            {hasWork && (
              <button type="button" className="village-menu-item" data-testid="fa-clear-btn" role="menuitem" onClick={clearDesign}>
                <Icon name="undo" size={18} /> 디자인 비우기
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
                data-testid="fa-order-chip"
                aria-label="주문 조건 전체 보기"
                onClick={() => {
                  sound.play('tap');
                  setOrderOpen(true);
                }}
              >
                <Icon name="hanger" size={13} /> {orderChip} <Icon name="arrowRight" size={12} />
              </button>
            </div>
          )}
          {data.works.length >= 200 && (
            <div className="v2-album-full" data-testid="works-limit-pill" role="alert">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 저장 전에 하나를 정리해요
            </div>
          )}

          <div
            className={`activity-stage fa-stage fa-stage-${stage} v2-stage`}
            data-testid="fa-stage"
            style={{ backgroundImage: `url(${assetUrl('img/stage-fashion.jpg')})` }}
          >
            <div className="vet-speech" data-testid="fa-speech" hidden={stage === 'runway'}>
              {speech}
            </div>

            {stage === 'dye' && (
              <FashionScene>
                <div className="fa-garment-wrap fa-garment-dye">
                  <span className="fa-contact-shadow" aria-hidden="true" />
                  <img src={garmentUrl} alt="만드는 중인 옷" data-testid="fa-garment-img" draggable={false} />
                </div>
                <div className="fa-dye-bottle bottle-a" data-testid="fa-bottle-a">
                  <span className="fa-contact-shadow small" aria-hidden="true" />
                  <img src={bottleAUrl} alt="물감 A" draggable={false} />
                  <b>A</b>
                </div>
                <div className="fa-dye-bottle bottle-b" data-testid="fa-bottle-b">
                  <span className="fa-contact-shadow small" aria-hidden="true" />
                  <img src={bottleBUrl} alt="물감 B" draggable={false} />
                  <b>B</b>
                </div>
                <div className="fa-dye-bowl" data-testid="fa-bowl">
                  <span className="fa-contact-shadow small" aria-hidden="true" />
                  <img src={bowlUrl} alt="섞은 염색물" draggable={false} />
                </div>
              </FashionScene>
            )}

            {stage === 'deco' && (
              <FashionScene>
                <div
                  className="fa-garment-area"
                  ref={garmentAreaRef}
                  data-testid="fa-garment-area"
                  onPointerDown={onGarmentPointerDown}
                  onPointerMove={onGarmentPointerMove}
                  onPointerUp={onGarmentPointerUp}
                  onPointerCancel={onGarmentPointerCancel}
                >
                  <img src={garmentUrl} alt="패치를 다는 옷" data-testid="fa-garment-deco-img" draggable={false} />
                  {zoneBoxes.map((z) => (
                    <div
                      key={z.key}
                      className={`fa-zone-hint ${z.met ? 'met' : ''}`}
                      data-testid={`fa-zone-hint-${z.key}`}
                      style={{ left: `${z.left}%`, top: `${z.top}%`, width: `${z.width}%`, height: `${z.height}%` }}
                    >
                      <span>{z.label}</span>
                    </div>
                  ))}
                </div>
              </FashionScene>
            )}

            {stage === 'runway' && (
              <div className="fa-runway" data-testid="fa-runway">
                <div className="fa-runway-glow" aria-hidden="true" />
                <span className="fa-spot fa-spot-l" aria-hidden="true" />
                <span className="fa-spot fa-spot-r" aria-hidden="true" />
                <div className="fa-runway-floor" aria-hidden="true" />
                <div className="fa-runway-look" data-testid="fa-runway-look">
                  <span className="fa-contact-shadow" aria-hidden="true" />
                  <img src={garmentUrl} alt="완성한 옷" draggable={false} />
                </div>
                <div className="fa-sparkles" aria-hidden="true">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                    <span key={i} className={`fa-spark s${i}`} style={{ animationDelay: `${0.2 + i * 0.13}s` }}>
                      <Icon name="sparkle" size={i % 2 ? 14 : 20} />
                    </span>
                  ))}
                </div>
                <div className="fa-audience" aria-hidden="true">
                  {audience.map((r, i) => (
                    <span key={r.id} className={`fa-fan fan-${i} ${i === 0 ? 'clap' : ''}`}>
                      <AvatarImg appearance={r.appearance} size={64} />
                    </span>
                  ))}
                </div>
                <div className="fa-runway-caption" data-testid="fa-runway-caption">
                  <b>{suggested}</b>
                  <span>{FABRIC_BY_ID[fabric]?.name} 원단 · {nearest.target.name} · 패치 {decos.length}개</span>
                </div>
              </div>
            )}

            {stageToast && (
              <div
                key={stageToast.id}
                className={`toast toast-${stageToast.tone} fa-stage-toast`}
                role="status"
                data-testid="fa-stage-toast"
              >
                <span className="toast-ico">
                  <Icon name="info" size={16} />
                </span>
                <span className="toast-text">{stageToast.text}</span>
              </div>
            )}
          </div>

          {/* ── v2.0 하단 떠 있는 크림 트레이 — 지금 단계에서 쓸 도구만 펼친다 ── */}
          <div className="v2-tray" data-testid="fa-tray" data-stage={stage}>
            {stage === 'dye' && (
              <>
                <div className="v2-tray-head">
                  <div className="v2-tray-tabs" role="tablist" aria-label="염색 도구">
                    <button type="button" role="tab" aria-selected={dyeTabNow === 'base'} className={`v2-tray-tab ${dyeTabNow === 'base' ? 'on' : ''}`} data-testid="fa-tab-base" onClick={() => { sound.play('tap'); setDyeTab('base'); }}>모양</button>
                    <button type="button" role="tab" aria-selected={dyeTabNow === 'fabric'} className={`v2-tray-tab ${dyeTabNow === 'fabric' ? 'on' : ''}`} data-testid="fa-tab-fabric" onClick={() => { sound.play('tap'); setDyeTab('fabric'); }}>원단</button>
                    <button type="button" role="tab" aria-selected={dyeTabNow === 'dyeA'} className={`v2-tray-tab ${dyeTabNow === 'dyeA' ? 'on' : ''}`} data-testid="fa-tab-dyeA" onClick={() => { sound.play('tap'); setDyeTab('dyeA'); }}>물감 A</button>
                    <button type="button" role="tab" aria-selected={dyeTabNow === 'dyeB'} className={`v2-tray-tab ${dyeTabNow === 'dyeB' ? 'on' : ''}`} data-testid="fa-tab-dyeB" onClick={() => { sound.play('tap'); setDyeTab('dyeB'); }}>물감 B</button>
                    <button type="button" role="tab" aria-selected={dyeTabNow === 'mix'} className={`v2-tray-tab ${dyeTabNow === 'mix' ? 'on' : ''}`} data-testid="fa-tab-mix" onClick={() => { sound.play('tap'); setDyeTab('mix'); }}>섞기</button>
                  </div>
                  <div className="v2-tray-action">
                    <button type="button" className="btn btn-primary btn-lg v2-next-btn" data-testid="fa-next-btn" data-step="dye" onClick={goDeco}>
                      패치 달기 <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </div>
                <div className="v2-tray-row" role="tabpanel" data-tab={dyeTabNow}>
                  {dyeTabNow === 'base' && (
                    <div className="v2-tray-options" data-testid="fa-dye-tools">
                      {FASHION_BASES.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`v2-pick v2-thumb-pick ${base === b.id ? 'on' : ''}`}
                          data-testid={`fa-base-${b.id}`}
                          aria-pressed={base === b.id}
                          title={b.hint}
                          onClick={() => {
                            if (base !== b.id) pushUndo();
                            setBase(b.id);
                            sound.play('select');
                          }}
                        >
                          <img src={assetUrl(`fashion/base-${b.id}.png`)} alt="" draggable={false} />
                          <span className="v2-pick-name">{b.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {dyeTabNow === 'fabric' && (
                    <div className="v2-tray-options" data-testid="fa-fabric-group">
                      {FASHION_FABRICS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`v2-pick v2-fabric-pick ${fabric === f.id ? 'on' : ''}`}
                          data-testid={`fa-fabric-${f.id}`}
                          aria-pressed={fabric === f.id}
                          title={f.hint}
                          onClick={() => {
                            if (fabric !== f.id) pushUndo();
                            setFabric(f.id);
                            sound.play('snap');
                          }}
                        >
                          <i className={`fa-fabric-sw fabric-${f.id}`} aria-hidden="true" /> <span className="v2-pick-name">{f.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {(dyeTabNow === 'dyeA' || dyeTabNow === 'dyeB') && (
                    <div className="v2-tray-options" data-testid="fa-dye-group">
                      <span className="v2-tray-label">{dyeTabNow === 'dyeA' ? '물감 A' : '물감 B'}</span>
                      {FASHION_DYES.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          className={`v2-pick v2-dye-pick ${activeDye === d.id ? 'on' : ''}`}
                          data-testid={dyeTabNow === 'dyeA' ? `fa-dye-a-${d.id}` : `fa-dye-b-${d.id}`}
                          aria-pressed={activeDye === d.id}
                          title={`${dyeTabNow === 'dyeA' ? '물감 A' : '물감 B'}: ${d.name}`}
                          onClick={() => {
                            if (dyeTabNow === 'dyeA') {
                              if (dyeA !== d.id) pushUndo();
                              setDyeA(d.id);
                            } else {
                              if (dyeB !== d.id) pushUndo();
                              setDyeB(d.id);
                            }
                            sound.play('snap');
                          }}
                        >
                          <i className="v2-swatch" style={{ background: d.hex }} aria-hidden="true" />
                          <span className="v2-pick-name">{d.name}</span>
                        </button>
                      ))}
                      <span className="v2-tray-sep" aria-hidden="true" />
                      <button type="button" className="v2-ghost-btn" data-testid="fa-swap-dyes" aria-label="물감 A와 B 바꾸기" title="물감 A와 B 바꾸기" onClick={swapDyes}>
                        <Icon name="refresh" size={14} /> A↔B
                      </button>
                    </div>
                  )}
                  {dyeTabNow === 'mix' && (
                    <div className="v2-tray-options" data-testid="fa-mix-group">
                      <div className="fa-mix-ctrl" data-testid="fa-mix-ctrl">
                        <button type="button" className="v2-round-btn" data-testid="fa-mix-minus" aria-label="물감 B 조금 줄이기" title="물감 B를 10% 줄여요" onClick={() => stepMix(-10)}>
                          <Icon name="minus" size={14} />
                        </button>
                        <div className="fa-mix-bar" aria-hidden="true">
                          <span className="fa-mix-fill" style={{ width: `${mix}%`, background: mixedHex }} />
                          <span className="fa-mix-knob" style={{ left: `${mix}%` }} />
                        </div>
                        <button type="button" className="v2-round-btn wood" data-testid="fa-mix-plus" aria-label="물감 B 조금 더 넣기" title="물감 B를 10% 더 넣어요" onClick={() => stepMix(10)}>
                          <Icon name="plus" size={14} />
                        </button>
                        <span className="fa-mix-val" data-testid="fa-mix-val">
                          A {100 - mix}% · B {mix}%
                        </span>
                        <i className="fa-swatch big" style={{ background: mixedHex }} aria-hidden="true" />
                        <b className="fa-mix-name" data-testid="fa-mix-name">{nearest.target.name}</b>
                      </div>
                      <span className="v2-tray-sep" aria-hidden="true" />
                      {FASHION_DYE_STYLES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`v2-pick ${dyeStyle === s.id ? 'on' : ''}`}
                          data-testid={`fa-style-${s.id}`}
                          aria-pressed={dyeStyle === s.id}
                          title={s.hint}
                          onClick={() => {
                            if (dyeStyle !== s.id) pushUndo();
                            setDyeStyle(s.id);
                            sound.play('snap');
                          }}
                        >
                          <span className="v2-pick-name">{s.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {dyeTabNow === 'mix' && colorTarget && (
                  <div className="v2-tray-guide" data-testid="fa-target-row" data-met={colorCondMet ? 'true' : 'false'}>
                    <span className="fa-target-label">주문 색</span>
                    <i className="fa-swatch" style={{ background: colorTarget.hex }} aria-hidden="true" />
                    <b>{colorTarget.name}</b>
                    <span className="fa-target-now">
                      지금 <i className="fa-swatch" style={{ background: mixedHex }} aria-hidden="true" /> {nearest.target.name}
                    </span>
                    <span className={`fa-match ${colorCondMet ? 'ok' : ''}`}>{colorCondMet ? '딱 맞아요!' : nearest.distance < 60 ? '거의 다 됐어요' : '더 비슷하게!'}</span>
                    {colorGuide && (
                      <span className="fa-color-guide" data-testid="fa-color-guide">
                        <Icon name="info" size={12} /> {colorGuide}
                      </span>
                    )}
                  </div>
                )}
              </>
            )}

            {stage === 'deco' && (
              <>
                <div className="v2-tray-row">
                  <div className="v2-tray-options" data-testid="fa-deco-tools">
                    <span className="v2-tray-label">패치 {decos.length}/{FASHION_V2_MAX_DECOS}</span>
                    {FASHION_DECOS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className={`v2-pick v2-thumb-pick deco ${selectedDeco === d.id ? 'on' : ''}`}
                        data-testid={`fa-deco-${d.id}`}
                        aria-pressed={selectedDeco === d.id}
                        title={d.hint}
                        onClick={() => {
                          setSelectedDeco(d.id);
                          sound.play('select');
                        }}
                      >
                        <img src={assetUrl(`fashion/deco-${d.id}.png`)} alt="" draggable={false} />
                        <span className="v2-pick-name">{d.name}</span>
                      </button>
                    ))}
                    <span className="v2-tray-sep" aria-hidden="true" />
                    <button type="button" className="v2-ghost-btn" data-testid="fa-deco-undo" onClick={undoDeco} disabled={decos.length === 0}>
                      <Icon name="undo" size={13} /> 하나 빼기
                    </button>
                    <button type="button" className="v2-ghost-btn" data-testid="fa-deco-clear" onClick={clearDecos} disabled={decos.length === 0}>
                      <Icon name="trash" size={13} /> 모두 빼기
                    </button>
                  </div>
                </div>
                <div className="v2-tray-foot">
                  {blockReason && <span className="v2-block-hint" data-testid="fa-block-hint">{blockReason}</span>}
                  <button type="button" className="v2-ghost-btn" data-testid="fa-prev-btn" onClick={goDye}>
                    <Icon name="arrowLeft" size={14} /> 염색
                  </button>
                  <button type="button" className="btn btn-primary btn-lg v2-next-btn" data-testid="fa-next-btn" data-step="deco" onClick={goRunway}>
                    런웨이로 <Icon name="arrowRight" size={16} />
                  </button>
                </div>
              </>
            )}

            {stage === 'runway' && (
              <>
                <div className="v2-tray-row">
                  <div className="v2-tray-options" data-testid="fa-runway-tools">
                    {!isFree &&
                      checks.map((c) => (
                        <span key={c.key} className={`v2-cover-chip ${c.met ? 'ok' : 'no'}`} data-testid={`fa-check-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                          <Icon name={c.met ? 'check' : 'close'} size={12} strokeWidth={2.2} /> {c.label}
                        </span>
                      ))}
                    {isFree && <span className="v2-tray-note">자유롭게 만든 옷이야. 어떤 모습도 멋져!</span>}
                  </div>
                </div>
                <div className="v2-tray-foot">
                  {blockReason && <span className="v2-block-hint" data-testid="fa-block-hint">{blockReason}</span>}
                  <button type="button" className="v2-ghost-btn" data-testid="fa-edit-btn" onClick={goDecoBack}>
                    <Icon name="arrowLeft" size={14} /> 패치
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-lg v2-next-btn v2-complete-btn ${blockReason ? 'is-blocked' : ''}`}
                    data-testid="fa-complete-btn"
                    onClick={onComplete}
                  >
                    {isFree ? '작품 완성!' : '런웨이 완성!'} <Icon name="sparkle" size={16} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {orderOpen && mission && (
        <Modal title={mission.orderTitle} icon="hanger" onClose={() => setOrderOpen(false)} className="confirm-card v2-order-modal" testId="fa-order-modal">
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
            <button type="button" className="btn btn-primary" onClick={() => setOrderOpen(false)} data-testid="fa-order-close">
              알겠어요
            </button>
          </div>
        </Modal>
      )}

      {missing && missing.length > 0 && (
        <Modal title="거의 다 됐어요!" icon="hanger" onClose={() => setMissing(null)} className="confirm-card v2-missing-modal" testId="missing-card">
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
                setStage(missing.some((m) => m.key === 'color' || m.key === 'fabric' || m.key === 'base' || m.key === 'dyeStyle') ? 'dye' : 'deco');
              }}
            >
              <Icon name="palette" size={14} /> 고치러 가기
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
              알겠어요!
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
          jobLabel={shopName}
          onClose={() => setLimitOpen(false)}
          onContinue={() => setLimitOpen(false)}
          onCleanup={limitCleanup}
        />
      )}

      {exitConfirm && (
        <Modal
          title="디자인을 그만둘까요?"
          icon="hanger"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 지금까지 고른 원단·염색·패치가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 꾸미기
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
