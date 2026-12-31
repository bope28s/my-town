import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeTeacherDraft } from '../domain/activityDrafts';
import { CoinPill, Modal, XpPill, TopBar, WorkImg } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
import type {
  OrderCheck,
  RewardResult,
  TeacherBubbleId,
  TeacherCoverId,
  TeacherCutIndex,
  TeacherEventId,
  TeacherHeroId,
  TeacherPlaceId,
  TeacherRibbonId,
  TeacherStickerId,
  TeacherStickerPlacement,
  TeacherWorkPayload,
} from '../domain/types';
import {
  TEACHER_BUBBLE_BY_ID,
  TEACHER_COVERS,
  TEACHER_COVER_BY_ID,
  TEACHER_CUTS,
  TEACHER_EVENTS,
  TEACHER_EVENT_BY_ID,
  TEACHER_HEROES,
  TEACHER_HERO_BY_ID,
  TEACHER_PLACES,
  TEACHER_PLACE_BY_ID,
  TEACHER_RIBBONS,
  TEACHER_RIBBON_BY_ID,
  TEACHER_SLOTS_PER_CUT,
  TEACHER_STICKERS,
  TEACHER_STICKER_BY_ID,
  TEACHER_STICKER_SLOTS,
  buildTeacherStoryLines,
  completeTeacherConditions,
  defaultTeacherFinish,
  evaluateTeacherOrder,
  isTeacherDecorated,
  rollTeacherStoryAvoidingOrder,
  sanitizeTeacherPayload,
  suggestTeacherTitle,
  suggestTeacherTitles,
  teacherBubblesForCut,
  teacherStickerCount,
} from '../data/teacher';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import { rrPath, starPath } from '../render/canvas';
import { drawTeacherCover, drawTeacherCut, TEACHER_FONT, wrapTeacherText } from '../render/teacher';
import { sound } from '../audio/sound';
import { assetUrl } from '../assets';

type Step = 1 | 2 | 3;
type BubblePair = [TeacherBubbleId | null, TeacherBubbleId | null, TeacherBubbleId | null];
type SideTriple = ['left' | 'right', 'left' | 'right', 'left' | 'right'];

interface TeacherDraftData {
  [key: string]: unknown;
  step: Step;
  hero: TeacherHeroId;
  place: TeacherPlaceId;
  event: TeacherEventId;
  stickers: TeacherStickerPlacement[];
  bubbles: BubblePair;
  bubbleSide: SideTriple;
  cover: TeacherCoverId;
  ribbon: TeacherRibbonId;
  coverSticker: TeacherStickerId | 'none';
  titleIdx: number;
  cut: TeacherCutIndex;
  history: { cut?: TeacherCutIndex; stickers: TeacherStickerPlacement[]; bubbles: BubblePair; bubbleSide: SideTriple }[];
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

/** 캔버스 논리 좌표 (16:9) — CSS 로 무대 안에 비율을 지켜 맞춘다 */
const FW = 1000;
const FH = 560;
const DPR = 2;

/** 1단계 이야기 뼈대 미리보기 장면 상자 */
export const TEACHER_STAGE_BOX = { x: 40, y: 68, s: 432 };
/** 2단계 현재 컷 장면 상자 */
export const TEACHER_CUT_BOX = { x: 56, y: 76, s: 440 };
/** 2단계 3컷 미니 썸네일 (오른쪽 패널 안) */
export const TEACHER_MINI_BOX = { x: 540, y: 96, s: 122, gap: 16 };
/** 2단계 스티커 판정 반지름 (논리 px, 장면 상자 한 변 대비) */
export const TEACHER_STICKER_HIT_R = 0.085;
/** 3단계 그림책 표지 상자 */
export const TEACHER_COVER_BOX = { x: 58, y: 62, h: 440 };

/** 2단계 장면 상자 안 스티커 자리(0~5)의 논리 좌표 */
export function teacherSlotPoint(box: { x: number; y: number; s: number }, slot: number): { x: number; y: number } {
  const p = TEACHER_STICKER_SLOTS[slot] ?? TEACHER_STICKER_SLOTS[0];
  return { x: box.x + p.x * box.s, y: box.y + p.y * box.s };
}

/** 2단계 캔버스 논리 좌표 (lx, ly) 아래에 있는 스티커의 전역 인덱스 (없으면 -1) */
export function teacherStickerHit(lx: number, ly: number, stickers: TeacherStickerPlacement[], cut: TeacherCutIndex, box = TEACHER_CUT_BOX): number {
  const R = box.s * TEACHER_STICKER_HIT_R + 6;
  let best = -1;
  let bestD = R;
  stickers.forEach((st, i) => {
    if (st.cut !== cut) return;
    const p = teacherSlotPoint(box, st.slot);
    const d = Math.hypot(p.x - lx, p.y - ly);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** 2단계 말풍선 영역 — 누르면 왼쪽↔오른쪽으로 움직인다 */
export function teacherBubbleHit(lx: number, ly: number, side: 'left' | 'right', box = TEACHER_CUT_BOX): boolean {
  const S = box.s;
  const by0 = box.y + S * 0.045;
  const by1 = box.y + S * 0.045 + S * 0.24;
  const bx0 = side === 'left' ? box.x + S * 0.04 : box.x + S * 0.44;
  const bx1 = side === 'left' ? box.x + S * 0.56 : box.x + S * 0.96;
  return lx >= bx0 && lx <= bx1 && ly >= by0 && ly <= by1;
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

function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 30): void {
  ctx.save();
  rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.78)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(226, 190, 120, 0.6)';
  ctx.stroke();
  ctx.restore();
}

/**
 * 신규 직업 ② 교사(무지개 학교) 3단계 미니게임.
 *  1) 동화 카드 고르기 — 주인공 인형 × 장소 × 반짝 사건으로 3컷 이야기 뼈대를 만든다 (3줄 동화 자동 생성)
 *  2) 3컷 장면 꾸미기 — 1컷(시작)·2컷(사건)·3컷(결말)을 오가며 소품 스티커와 말풍선 배치 (되돌리기·이 컷 지우기)
 *  3) 그림책 표지 & 제본 — 표지 스타일(3종) × 제목 카드(4안) × 책등 리본(4종) × 표지 장식 스티커로 완성
 */
export default function TeacherScreen() {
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
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'teacher') {
        return sanitizeTeacherPayload(w.payload as unknown as TeacherWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';

  // 주문 조건 중 1단계 카드(주인공·장소·사건)가 정해져 있으면 그 카드로 시작한다
  const ordered = useMemo(() => {
    if (isFree || !mission) return { hero: undefined, place: undefined, event: undefined };
    const pickKey = (name: string): string | undefined => {
      for (const c of mission.concreteConditions) {
        if (c.key === name && typeof c.value === 'string') return c.value;
        if (c.key.startsWith(`${name}:`)) return c.key.slice(name.length + 1);
      }
      return undefined;
    };
    const h = pickKey('hero');
    const p = pickKey('place');
    const e = pickKey('event');
    return {
      hero: h && h in TEACHER_HERO_BY_ID ? (h as TeacherHeroId) : undefined,
      place: p && p in TEACHER_PLACE_BY_ID ? (p as TeacherPlaceId) : undefined,
      event: e && e in TEACHER_EVENT_BY_ID ? (e as TeacherEventId) : undefined,
    };
  }, [isFree, mission]);
  // 주문 조건 중 3단계(표지·책등 리본) 값 — 처음 기본값이 조건과 겹치면 '했어요!'가 미리 체크되므로 비켜 둔다
  const orderedFinish = useMemo(() => {
    if (isFree || !mission) return { cover: undefined, ribbon: undefined };
    const pickKey = (name: string): string | undefined => {
      for (const c of mission.concreteConditions) {
        if (c.key === name && typeof c.value === 'string') return c.value;
        if (c.key.startsWith(`${name}:`)) return c.key.slice(name.length + 1);
      }
      return undefined;
    };
    const cv = pickKey('cover');
    const rb = pickKey('ribbon');
    return {
      cover: cv && cv in TEACHER_COVER_BY_ID ? (cv as TeacherCoverId) : undefined,
      ribbon: rb && rb in TEACHER_RIBBON_BY_ID ? (rb as TeacherRibbonId) : undefined,
    };
  }, [isFree, mission]);

  const draftKey = activityDraftKey('teacher', session);
  const [initialDraft] = useState<TeacherDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as TeacherDraftData | undefined) ?? null;
  });

  // 새 이야기 — 매번 다른 주인공·장소·사건 조합이 주어진다 (주문 모드에서는 주문 조건과 겹치지 않는 카드로 시작)
  const [initialStory] = useState(() => {
    if (initialDraft) return { hero: initialDraft.hero, place: initialDraft.place, event: initialDraft.event };
    if (seedWork) return { hero: seedWork.hero, place: seedWork.place, event: seedWork.event };
    return rollTeacherStoryAvoidingOrder(Math.random, ordered);
  });
  const [initialFinish] = useState(() => defaultTeacherFinish(orderedFinish));

  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 3 : 1));
  const [hero, setHero] = useState<TeacherHeroId>(initialStory.hero);
  const [place, setPlace] = useState<TeacherPlaceId>(initialStory.place);
  const [event, setEvent] = useState<TeacherEventId>(initialStory.event);
  const [stickers, setStickers] = useState<TeacherStickerPlacement[]>(initialDraft?.stickers ?? seedWork?.stickers ?? []);
  const [bubbles, setBubbles] = useState<BubblePair>((initialDraft?.bubbles ?? seedWork?.bubbles ?? [null, null, null]) as BubblePair);
  const [bubbleSide, setBubbleSide] = useState<SideTriple>((initialDraft?.bubbleSide ?? seedWork?.bubbleSide ?? ['left', 'left', 'left']) as SideTriple);
  const [cover, setCover] = useState<TeacherCoverId>(initialDraft?.cover ?? seedWork?.cover ?? initialFinish.cover);
  const [ribbon, setRibbon] = useState<TeacherRibbonId>(initialDraft?.ribbon ?? seedWork?.ribbon ?? initialFinish.ribbon);
  const [coverSticker, setCoverSticker] = useState<TeacherStickerId | 'none'>(initialDraft?.coverSticker ?? seedWork?.coverSticker ?? 'none');
  const [titleIdx, setTitleIdx] = useState<number>(initialDraft?.titleIdx ?? seedWork?.titleIdx ?? 0);
  const [cut, setCut] = useState<TeacherCutIndex>(initialDraft?.cut ?? 0);
  const [history, setHistory] = useState<{ cut?: TeacherCutIndex; stickers: TeacherStickerPlacement[]; bubbles: BubblePair; bubbleSide: SideTriple }[]>(initialDraft?.history ?? []);

  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [condDetailOpen, setCondDetailOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  // v1.2 — 낮은 가로 화면(667×320 등)에서 2단계 도구를 「소품 스티커」·「말풍선」 탭으로 나눠 보여 준다
  // (한 화면에 4줄을 모두 넣으면 말풍선 버튼이 윗부분만 걸쳐 보인다)
  const [step2Tab, setStep2Tab] = useState<'sticker' | 'bubble'>('sticker');
  useEffect(() => {
    if (step !== 2) setStep2Tab('sticker');
  }, [step]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // 라운드13 — 낮은 가로 화면(667×320·844×390): 캔버스 안 설명판을 빼고 동화 장면·표지를 크게 보여 준다
  const [compactStage, setCompactStage] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-height: 480px) and (max-width: 900px)');
    const on = () => setCompactStage(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const stateRef = useRef({
    step, hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx, cut, compact: compactStage,
  });
  stateRef.current = { step, hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx, cut, compact: compactStage };
  const paintRef = useRef<(now?: number) => void>(() => {});

  const payload: TeacherWorkPayload = {
    kind: 'teacher', hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx,
  };
  const decorated = isTeacherDecorated(payload);
  const titles = suggestTeacherTitles(payload);

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('teacher');
  }, [session, mission, ensureJobMission]);

  // v1.1 — 주문 미션이 화면이 열린 뒤에 생겼을 때: 아직 손대지 않았다면 주문 조건과 겹치는 카드만 다른 값으로 비킨다
  // (예전에는 주문 카드로 맞춰 두어, 아이가 아무것도 고르지 않았는데 '했어요!'가 미리 체크됐다)
  const forcedAppliedRef = useRef(false);
  useEffect(() => {
    if (forcedAppliedRef.current || isFree || mission === null) return;
    if (initialDraft || seedWork) {
      forcedAppliedRef.current = true;
      return;
    }
    if (stickers.length > 0 || bubbles.some(Boolean)) {
      forcedAppliedRef.current = true;
      return;
    }
    forcedAppliedRef.current = true;
    if (ordered.hero && ordered.hero === hero) setHero(TEACHER_HEROES.find((h) => h.id !== ordered.hero)?.id ?? hero);
    if (ordered.place && ordered.place === place) setPlace(TEACHER_PLACES.find((p) => p.id !== ordered.place)?.id ?? place);
    if (ordered.event && ordered.event === event) setEvent(TEACHER_EVENTS.find((e) => e.id !== ordered.event)?.id ?? event);
    if (orderedFinish.cover && orderedFinish.cover === cover) setCover(TEACHER_COVERS.find((c) => c.id !== orderedFinish.cover)?.id ?? cover);
    if (orderedFinish.ribbon && orderedFinish.ribbon === ribbon) setRibbon(TEACHER_RIBBONS.find((r) => r.id !== orderedFinish.ribbon)?.id ?? ribbon);
  }, [isFree, mission, ordered, orderedFinish, initialDraft, seedWork, hero, place, event, cover, ribbon, stickers.length, bubbles]);

  useEffect(() => {
    (window as unknown as { __MT_TEACHER__?: unknown }).__MT_TEACHER__ = {
      getState: () => {
        const s = stateRef.current;
        const p = sanitizeTeacherPayload({
          kind: 'teacher', hero: s.hero, place: s.place, event: s.event, stickers: s.stickers, bubbles: s.bubbles,
          bubbleSide: s.bubbleSide, cover: s.cover, ribbon: s.ribbon, coverSticker: s.coverSticker, titleIdx: s.titleIdx,
        });
        return {
          step: s.step,
          hero: s.hero,
          place: s.place,
          event: s.event,
          heroName: TEACHER_HERO_BY_ID[s.hero]?.name,
          heroCall: TEACHER_HERO_BY_ID[s.hero]?.call,
          placeName: TEACHER_PLACE_BY_ID[s.place]?.name,
          eventName: TEACHER_EVENT_BY_ID[s.event]?.name,
          storyLines: buildTeacherStoryLines(p),
          stickers: s.stickers.map((x) => ({ ...x })),
          stickerCount: s.stickers.length,
          bubbles: [...s.bubbles],
          bubbleSide: [...s.bubbleSide],
          bubbleCount: s.bubbles.filter(Boolean).length,
          cover: s.cover,
          ribbon: s.ribbon,
          coverSticker: s.coverSticker,
          titleIdx: s.titleIdx,
          titleOptions: suggestTeacherTitles(p),
          title: suggestTeacherTitle(p),
          cut: s.cut,
          decorated: isTeacherDecorated(p),
        };
      },
      cutBox: TEACHER_CUT_BOX,
      stageBox: TEACHER_STAGE_BOX,
      coverBox: TEACHER_COVER_BOX,
      slotPoint: (slot: number) => teacherSlotPoint(TEACHER_CUT_BOX, slot),
      stickerPoint: (index: number) => {
        const s = stateRef.current;
        const st = s.stickers[index];
        if (!st || st.cut !== s.cut) return null;
        return teacherSlotPoint(TEACHER_CUT_BOX, st.slot);
      },
      bubblePoint: () => {
        const s = stateRef.current;
        const side = s.bubbleSide[s.cut];
        const box = TEACHER_CUT_BOX;
        return { x: box.x + box.s * (side === 'left' ? 0.3 : 0.7), y: box.y + box.s * 0.15 };
      },
      fw: FW,
      fh: FH,
    };
    return () => {};
  }, []);

  // ── 캔버스 그리기 ──
  const paint = (now = performance.now()) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const s = stateRef.current;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, FW, FH);
    ctx.textBaseline = 'middle';
    const p = sanitizeTeacherPayload({
      kind: 'teacher', hero: s.hero, place: s.place, event: s.event, stickers: s.stickers, bubbles: s.bubbles,
      bubbleSide: s.bubbleSide, cover: s.cover, ribbon: s.ribbon, coverSticker: s.coverSticker, titleIdx: s.titleIdx,
    });
    const heroDef = TEACHER_HERO_BY_ID[p.hero];
    const placeDef = TEACHER_PLACE_BY_ID[p.place];
    const eventDef = TEACHER_EVENT_BY_ID[p.event];
    const lines = buildTeacherStoryLines(p);

    if (s.step === 1) {
      // ── 1단계: 이야기 뼈대 미리보기 + 3줄 동화 ──
      const B = s.compact ? { x: 226, y: 6, s: 548 } : TEACHER_STAGE_BOX;
      drawTeacherCut(ctx, { ...p, stickers: [], bubbles: [null, null, null] }, 0, B.x, B.y, B.s, { label: false, frame: 'rgba(255, 253, 248, 0.95)' });
      if (s.compact) return;
      // 위쪽 이름표
      ctx.save();
      const tag = `${heroDef.name} ${heroDef.call} · ${placeDef.name}`;
      ctx.font = `700 20px ${TEACHER_FONT}`;
      const tw = ctx.measureText(tag).width;
      rrPath(ctx, B.x + 4, B.y - 44, tw + 34, 34, 17);
      ctx.fillStyle = 'rgba(255, 251, 240, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 190, 120, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#6B5233';
      ctx.textAlign = 'left';
      ctx.fillText(tag, B.x + 21, B.y - 26);
      ctx.restore();

      // 오른쪽 패널 — 3줄 동화 카드
      drawPanel(ctx, 496, 30, 472, 500, 30);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = `700 24px ${TEACHER_FONT}`;
      ctx.fillStyle = '#6B5233';
      ctx.fillText('반짝 3컷 동화 뼈대', 524, 68);
      ctx.font = `600 16px ${TEACHER_FONT}`;
      ctx.fillStyle = '#9A845F';
      ctx.fillText(`${heroDef.name} · ${placeDef.name} · ${eventDef.icon} ${eventDef.name}`, 524, 98);

      const cutLabels = ['1컷 · 시작', '2컷 · 사건', '3컷 · 결말'];
      const cutColors = ['#8FC5A8', '#F2B84B', '#E8A0B5'];
      lines.forEach((line, i) => {
        const cy = 124 + i * 124;
        rrPath(ctx, 518, cy, 428, 112, 22);
        ctx.fillStyle = i === 0 ? 'rgba(237, 247, 240, 0.95)' : i === 1 ? 'rgba(255, 246, 226, 0.95)' : 'rgba(255, 238, 243, 0.95)';
        ctx.fill();
        ctx.strokeStyle = cutColors[i];
        ctx.lineWidth = 3;
        ctx.stroke();
        // 컷 번호
        ctx.beginPath();
        ctx.arc(546, cy + 28, 15, 0, Math.PI * 2);
        ctx.fillStyle = cutColors[i];
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 17px ${TEACHER_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), 546, cy + 29);
        ctx.textAlign = 'left';
        ctx.font = `700 15px ${TEACHER_FONT}`;
        ctx.fillStyle = '#7A6A4F';
        ctx.fillText(cutLabels[i], 568, cy + 28);
        // 본문
        ctx.font = `600 16.5px ${TEACHER_FONT}`;
        ctx.fillStyle = '#554B45';
        const wrapped = wrapTeacherText(ctx, line, 396, 3);
        wrapped.forEach((w, k) => ctx.fillText(w, 534, cy + 56 + k * 20));
      });
      ctx.font = `600 14.5px ${TEACHER_FONT}`;
      ctx.fillStyle = '#9A845F';
      ctx.fillText('아래에서 주인공·장소·반짝 사건을 바꾸면 이야기도 새로 만들어져요!', 524, 512);
      ctx.restore();
      // 반짝이 점
      for (let i = 0; i < 3; i++) {
        const t = now / 700 + i * 2.1;
        starPath(ctx, 930 + Math.sin(t) * 8, 48 + i * 14, 4, 6, 2, -Math.PI / 2);
        ctx.fillStyle = 'rgba(242, 199, 92, 0.85)';
        ctx.fill();
      }
      return;
    }

    if (s.step === 2) {
      // ── 2단계: 현재 컷 크게 + 오른쪽 3컷 미니 + 이야기 ──
      const B = s.compact ? { x: 280, y: 8, s: 544 } : TEACHER_CUT_BOX;
      drawTeacherCut(ctx, p, s.cut, B.x, B.y, B.s, { label: !s.compact, frame: '#F2B84B' });
      if (s.compact) return;

      drawPanel(ctx, 520, 30, 450, 500, 30);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = `700 23px ${TEACHER_FONT}`;
      ctx.fillStyle = '#6B5233';
      ctx.fillText(`2단계 · ${TEACHER_CUTS[s.cut].label} 꾸미기`, 546, 66);

      // 3컷 미니 썸네일
      const Mb = TEACHER_MINI_BOX;
      for (let i = 0 as TeacherCutIndex; i < 3; i = (i + 1) as TeacherCutIndex) {
        const mx = Mb.x + i * (Mb.s + Mb.gap);
        drawTeacherCut(ctx, p, i, mx, Mb.y, Mb.s, { label: false, frame: i === s.cut ? '#F2B84B' : 'rgba(255,255,255,0.85)' });
        // 컷 이름
        ctx.font = `700 13.5px ${TEACHER_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = i === s.cut ? '#B4601E' : '#9A845F';
        ctx.fillText(TEACHER_CUTS[i].label, mx + Mb.s / 2, Mb.y + Mb.s + 16);
      }

      // 현재 컷 이야기 줄
      const sy = 258;
      rrPath(ctx, 540, sy, 410, 108, 20);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242, 184, 75, 0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `700 15px ${TEACHER_FONT}`;
      ctx.fillStyle = '#9A845F';
      ctx.fillText(`${TEACHER_CUTS[s.cut].label} 이야기`, 558, sy + 24);
      ctx.font = `600 16px ${TEACHER_FONT}`;
      ctx.fillStyle = '#554B45';
      wrapTeacherText(ctx, lines[s.cut], 374, 3).forEach((w, k) => ctx.fillText(w, 558, sy + 52 + k * 20));

      // 말풍선 미리보기 안내
      const bId = s.bubbles[s.cut];
      const sideTxt = s.bubbleSide[s.cut] === 'left' ? '왼쪽 위' : '오른쪽 위';
      rrPath(ctx, 540, 380, 410, 74, 20);
      ctx.fillStyle = 'rgba(255, 243, 238, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 160, 181, 0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = `700 15px ${TEACHER_FONT}`;
      ctx.fillStyle = '#B4687E';
      ctx.fillText('말풍선', 558, 404);
      ctx.font = `600 16px ${TEACHER_FONT}`;
      ctx.fillStyle = '#554B45';
      if (bId && TEACHER_BUBBLE_BY_ID[bId]) {
        ctx.fillText(`“${TEACHER_BUBBLE_BY_ID[bId].text}”`, 558, 432);
        ctx.font = `600 13px ${TEACHER_FONT}`;
        ctx.fillStyle = '#B4687E';
        ctx.textAlign = 'right';
        ctx.fillText(sideTxt, 938, 404);
      } else {
        ctx.fillStyle = '#A89583';
        ctx.fillText('아직 말풍선이 없어요 — 아래에서 골라요!', 558, 432);
      }

      ctx.textAlign = 'left';
      ctx.font = `600 13.5px ${TEACHER_FONT}`;
      ctx.fillStyle = '#9A845F';
      ctx.fillText('장면 속 스티커를 누르면 떼어지고, 말풍선을 누르면 왼쪽↔오른쪽으로 옮겨요.', 546, 486);
      ctx.fillText(`이 컷 스티커 ${s.stickers.filter((x) => x.cut === s.cut).length} / ${TEACHER_SLOTS_PER_CUT}`, 546, 508);
      ctx.restore();
      return;
    }

    // ── 3단계: 그림책 표지 미리보기 + 요약 ──
    const C = s.compact ? { x: 307, y: 30, h: 500 } : TEACHER_COVER_BOX;
    const bookW = C.h / 1.3;
    drawTeacherCover(ctx, p, C.x, C.y, bookW, C.h, { shadow: true });
    if (s.compact) return;

    drawPanel(ctx, 448, 30, 522, 500, 30);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = `700 24px ${TEACHER_FONT}`;
    ctx.fillStyle = '#6B5233';
    ctx.fillText('3단계 · 그림책 표지 & 제본', 476, 68);

    const coverDef = TEACHER_COVERS.find((c) => c.id === p.cover) ?? TEACHER_COVERS[0];
    const ribbonDef = TEACHER_RIBBONS.find((r) => r.id === p.ribbon) ?? TEACHER_RIBBONS[0];
    const csName = p.coverSticker === 'none' ? '없음' : TEACHER_STICKER_BY_ID[p.coverSticker]?.name ?? '없음';
    const rows: Array<[string, string]> = [
      ['주인공', `${heroDef.name} ${heroDef.call}`],
      ['장소 · 사건', `${placeDef.name} · ${eventDef.name}`],
      ['표지', coverDef.name],
      ['책등 리본', ribbonDef.name.replace(' 리본', ' 리본')],
      ['표지 스티커', csName],
    ];
    rows.forEach(([label, value], i) => {
      const y = 104 + i * 34;
      ctx.font = `600 14.5px ${TEACHER_FONT}`;
      ctx.fillStyle = '#9A845F';
      ctx.fillText(label, 478, y);
      ctx.font = `700 17px ${TEACHER_FONT}`;
      ctx.fillStyle = '#554B45';
      ctx.fillText(value, 600, y);
    });

    // 제목 카드 4안
    const ty = 282;
    rrPath(ctx, 472, ty, 474, 236, 22);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 184, 75, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `700 15px ${TEACHER_FONT}`;
    ctx.fillStyle = '#9A845F';
    ctx.fillText('제목 카드 — 마음에 드는 제목을 골라요', 492, ty + 26);
    suggestTeacherTitles(p).forEach((t, i) => {
      const ry = ty + 46 + i * 45;
      const on = p.titleIdx === i;
      rrPath(ctx, 490, ry, 438, 38, 14);
      ctx.fillStyle = on ? '#FFF1C9' : 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
      ctx.strokeStyle = on ? '#E0A83C' : 'rgba(206, 186, 150, 0.6)';
      ctx.lineWidth = on ? 2.5 : 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(512, ry + 19, 8, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#E0A83C' : 'rgba(255,255,255,0.9)';
      ctx.fill();
      ctx.strokeStyle = '#C9A66B';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (on) {
        ctx.beginPath();
        ctx.arc(512, ry + 19, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }
      ctx.font = `700 17px ${TEACHER_FONT}`;
      ctx.fillStyle = on ? '#7A4E12' : '#6B5A45';
      const tlines = wrapTeacherText(ctx, t, 380, 1);
      ctx.fillText(tlines[0] ?? t, 532, ry + 20);
    });
    ctx.restore();
  };
  paintRef.current = paint;

  useEffect(() => {
    paintRef.current(performance.now());
  });

  // 작업 초안 저장 (완료·저장된 작품은 제외) — 입력해 둔 작품 제목(workName)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: TeacherDraftData = serializeTeacherDraft({
      step, hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx, cut, history, workName,
    });
    useGame.getState().setActivityDraft(draftKey, 'teacher', d);
  }, [draftKey, saved, step, hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx, cut, history, workName]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateTeacherOrder(conditions, payload) : [];
  const suggested = suggestTeacherTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'teacher');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'teacher');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const hasWork =
    stickers.length > 0 ||
    bubbles.some(Boolean) ||
    cover !== 'linen' ||
    ribbon !== 'red' ||
    coverSticker !== 'none' ||
    titleIdx !== 0 ||
    hero !== initialStory.hero ||
    place !== initialStory.place ||
    event !== initialStory.event;

  const pushHistory = () =>
    setHistory((h) => [...h.slice(-39), { cut, stickers: stickers.map((x) => ({ ...x })), bubbles: [bubbles[0], bubbles[1], bubbles[2]] as BubblePair, bubbleSide: [bubbleSide[0], bubbleSide[1], bubbleSide[2]] as SideTriple }]);

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  // ── 1단계: 동화 카드 고르기 ──
  const applyHero = (id: TeacherHeroId) => {
    if (id === hero) return;
    setHero(id);
    sound.play('select');
  };
  const applyPlace = (id: TeacherPlaceId) => {
    if (id === place) return;
    setPlace(id);
    sound.play('select');
  };
  const applyEvent = (id: TeacherEventId) => {
    if (id === event) return;
    setEvent(id);
    sound.play('select');
  };
  const reroll = () => {
    let next = rollTeacherStoryAvoidingOrder(Math.random, ordered);
    for (let k = 0; k < 12 && next.hero === hero && next.place === place && next.event === event; k++) {
      next = rollTeacherStoryAvoidingOrder(Math.random, ordered);
    }
    setHero(next.hero);
    setPlace(next.place);
    setEvent(next.event);
    sound.play('page');
    setToast(
      `새 이야기! ${TEACHER_HERO_BY_ID[next.hero].name} ${TEACHER_HERO_BY_ID[next.hero].call} · ${TEACHER_PLACE_BY_ID[next.place].name} · ${TEACHER_EVENT_BY_ID[next.event].icon} ${TEACHER_EVENT_BY_ID[next.event].name}`,
      'book',
      'info',
    );
  };

  // ── 2단계: 3컷 꾸미기 ──
  const addSticker = (id: TeacherStickerId) => {
    let slot = -1;
    for (let i = 0; i < TEACHER_SLOTS_PER_CUT; i++) {
      if (!stickers.some((s) => s.cut === cut && s.slot === i)) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      sound.play('softError');
      setToast('이 컷에는 스티커 자리가 가득 찼어요! 다른 컷에 붙이거나 하나를 떼어요.', 'info', 'soft');
      return;
    }
    pushHistory();
    setStickers((cur) => [...cur, { cut, slot, id }].sort((a, b) => a.cut - b.cut || a.slot - b.slot));
    sound.play('stamp');
  };
  const removeStickerAt = (index: number) => {
    const target = stickers[index];
    if (!target) return;
    pushHistory();
    setStickers((cur) => cur.filter((_, i) => i !== index));
    sound.play('remove');
    setToast(`${TEACHER_STICKER_BY_ID[target.id]?.name ?? '스티커'}를 떼었어요.`, 'info', 'info');
  };
  const setBubble = (id: TeacherBubbleId | null) => {
    if (bubbles[cut] === id) return;
    pushHistory();
    setBubbles((cur) => {
      const next: BubblePair = [cur[0], cur[1], cur[2]];
      next[cut] = id;
      return next;
    });
    sound.play(id ? 'select' : 'remove');
  };
  const toggleBubbleSide = (side?: 'left' | 'right') => {
    if (!bubbles[cut] && !side) return;
    pushHistory();
    setBubbleSide((cur) => {
      const next: SideTriple = [cur[0], cur[1], cur[2]];
      next[cut] = side ?? (cur[cut] === 'left' ? 'right' : 'left');
      return next;
    });
    sound.play('tap');
  };
  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setStickers(last.stickers.map((x) => ({ ...x })));
    setBubbles([last.bubbles[0], last.bubbles[1], last.bubbles[2]] as BubblePair);
    setBubbleSide([last.bubbleSide[0], last.bubbleSide[1], last.bubbleSide[2]] as SideTriple);
    // 되돌리는 기록이 어느 컷에서 바꿨던 것인지 함께 기억한다 — 다른 컷에서 되돌려도 바뀐 컷으로 이동해 보여 준다
    const targetCut = last.cut ?? cut;
    if (targetCut !== cut) {
      setCut(targetCut);
      setToast(`${TEACHER_CUTS[targetCut].label} 컷으로 돌아가 되돌렸어요!`, 'book', 'info');
    }
    sound.play('remove');
  };
  const clearCut = () => {
    const inCut = stickers.some((s) => s.cut === cut) || !!bubbles[cut];
    if (!inCut) return;
    pushHistory();
    setStickers((cur) => cur.filter((s) => s.cut !== cut));
    setBubbles((cur) => {
      const next: BubblePair = [cur[0], cur[1], cur[2]];
      next[cut] = null;
      return next;
    });
    sound.play('remove');
    setToast(`${TEACHER_CUTS[cut].label}을 처음 상태로 돌렸어요!`, 'info', 'info');
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = stateRef.current;
    if (st.step !== 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * FW;
    const ly = ((e.clientY - rect.top) / Math.max(1, rect.height)) * FH;
    const B = st.compact ? { x: 280, y: 8, s: 544 } : TEACHER_CUT_BOX;
    if (lx < B.x || lx > B.x + B.s || ly < B.y || ly > B.y + B.s) return;
    const hit = teacherStickerHit(lx, ly, st.stickers, st.cut, B);
    if (hit >= 0) {
      removeStickerAt(hit);
      return;
    }
    if (st.bubbles[st.cut] && teacherBubbleHit(lx, ly, st.bubbleSide[st.cut], B)) {
      toggleBubbleSide();
    }
  };

  const clearAll = () => {
    if (!hasWork) return;
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    pushHistory();
    setStickers([]);
    setBubbles([null, null, null]);
    setBubbleSide(['left', 'left', 'left']);
    setCover('linen');
    setRibbon('red');
    setCoverSticker('none');
    setTitleIdx(0);
    sound.play('remove');
    setToast('꾸민 것을 모두 처음 상태로 돌렸어요! 이야기 카드는 그대로예요.', 'info', 'info');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    if (next === 3 && !decorated) {
      sound.play('softError');
      setToast('먼저 2단계에서 소품 스티커와 말풍선을 하나씩 넣어 주세요!', 'book', 'soft');
      return;
    }
    sound.play('page');
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (!decorated) {
      sound.play('softError');
      setToast('2단계에서 소품 스티커와 말풍선을 하나씩 넣어 주세요!', 'book', 'soft');
      return;
    }
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const applyCompleted = (out: TeacherWorkPayload) => {
    setHero(out.hero);
    setPlace(out.place);
    setEvent(out.event);
    setStickers(out.stickers);
    setBubbles(out.bubbles);
    setBubbleSide(out.bubbleSide);
    setCover(out.cover);
    setRibbon(out.ribbon);
    setCoverSticker(out.coverSticker);
    setTitleIdx(out.titleIdx);
  };

  /** 2단계 빠른 완성 — 남은 조건과 최소 꾸미기를 채우고 3단계로 넘어간다 */
  const quickCompleteStep2 = () => {
    let out = sanitizeTeacherPayload(payload);
    if (!isFree) out = completeTeacherConditions(out, conditions);
    else if (!isTeacherDecorated(out)) {
      out = sanitizeTeacherPayload({
        ...out,
        stickers: out.stickers.length ? out.stickers : [{ cut: 0, slot: 0, id: 'star' }],
        bubbles: out.bubbles.some(Boolean) ? out.bubbles : ['hello', out.bubbles[1], out.bubbles[2]],
      });
    }
    pushHistory();
    applyCompleted(out);
    setMissing(null);
    sound.play('page');
    setStep(3);
  };

  /** 3단계 빠른 완성 — 조건을 모두 채우고 결과 확인 창을 연다 */
  const quickCompleteStep3 = () => {
    let out = sanitizeTeacherPayload(payload);
    if (!isFree) out = completeTeacherConditions(out, conditions);
    else if (!isTeacherDecorated(out)) {
      out = sanitizeTeacherPayload({
        ...out,
        stickers: out.stickers.length ? out.stickers : [{ cut: 0, slot: 0, id: 'star' }],
        bubbles: out.bubbles.some(Boolean) ? out.bubbles : ['hello', out.bubbles[1], out.bubbles[2]],
      });
    }
    applyCompleted(out);
    setMissing(null);
    sound.play('page');
    setCheckOpen(true);
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = sanitizeTeacherPayload(payload);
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
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 동화책은 저장되지 않았어요.', 'info', 'soft');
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
      setToast('아직 문을 열지 않은 가게예요. 지어진 학교에서 교사를 해요!', 'lock', 'soft');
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
      const d: TeacherDraftData = serializeTeacherDraft({
        step, hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx, cut, history, workName,
      });
      useGame.getState().setActivityDraft(draftKey, 'teacher', d);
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
    const story = rollTeacherStoryAvoidingOrder(Math.random, ordered);
    const finish = defaultTeacherFinish(orderedFinish);
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setHero(story.hero);
    setPlace(story.place);
    setEvent(story.event);
    setStickers([]);
    setBubbles([null, null, null]);
    setBubbleSide(['left', 'left', 'left']);
    setCover(finish.cover);
    setRibbon(finish.ribbon);
    setCoverSticker('none');
    setTitleIdx(0);
    setCut(0);
    setHistory([]);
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
    else await openBaker('order', null, 'teacher');
  };

  const stickersInCut = stickers.filter((s) => s.cut === cut).length;

  const toolBadge =
    step === 1
      ? `1단계 · ${TEACHER_HERO_BY_ID[hero].name} ${TEACHER_HERO_BY_ID[hero].call}의 ${TEACHER_EVENT_BY_ID[event].name} 이야기`
      : step === 2
        ? decorated
          ? `2단계 · ${TEACHER_CUTS[cut].label} 꾸미는 중 — 다음은 표지 꾸미기`
          : `2단계 · ${TEACHER_CUTS[cut].label}에 스티커와 말풍선을 넣어요`
        : `3단계 · ${(TEACHER_COVERS.find((c) => c.id === cover) ?? TEACHER_COVERS[0]).name} 표지로 내 동화책을 완성해요`;

  const summaryText =
    step === 1
      ? `${TEACHER_HERO_BY_ID[hero].name} ${TEACHER_HERO_BY_ID[hero].call} · ${TEACHER_PLACE_BY_ID[place].name} · ${TEACHER_EVENT_BY_ID[event].name}`
      : step === 2
        ? `${TEACHER_CUTS[cut].label} · 스티커 ${stickersInCut}/${TEACHER_SLOTS_PER_CUT} · 말풍선 ${bubbles[cut] ? '있음' : '없음'}`
        : `${(TEACHER_COVERS.find((c) => c.id === cover) ?? TEACHER_COVERS[0]).name} · “${suggested}” · 스티커 ${teacherStickerCount(payload)}개`;

  const cutBubbles = teacherBubblesForCut(cut);

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen teacher-screen"
      data-testid="teacher-screen"
      data-step={step}
      data-hero={hero}
      data-place={place}
      data-event={event}
      data-cover={cover}
      data-ribbon={ribbon}
      data-cover-sticker={coverSticker}
      data-title-idx={titleIdx}
      data-cut={cut}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="teacher-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name="book" size={16} /> {isFree ? '자유 창작' : '교사 주문'}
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
            <button className="btn btn-hud btn-sage" data-testid="teacher-album-btn" onClick={() => openAlbum()}>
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
        <aside className="order-panel farmer-order teacher-order" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name="book" size={26} strokeWidth={1.4} />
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
              <OrderCondCompact checks={checks} open={condDetailOpen} onOpen={() => setCondDetailOpen(true)} onClose={() => setCondDetailOpen(false)} testIdPrefix="teacher-cond" />
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>주인공·장소·사건·스티커·표지 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="book" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>동화 카드로 3컷 이야기를 만들고 그림책 표지를 꾸며요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps step-tabs" role="tablist" aria-label="교사 순서 — 단계를 눌러 언제든 돌아가요">
            {(
              [
                { id: 1 as Step, label: '카드', full: '1단계 · 동화 카드 고르기' },
                { id: 2 as Step, label: '꾸미기', full: '2단계 · 3컷 장면 꾸미기' },
                { id: 3 as Step, label: '표지', full: '3단계 · 그림책 표지 & 제본' },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                className={`bstep step-tab ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`teacher-step-tab-${s.id}`}
                title={s.full}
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
          <div className="activity-stage farmer-stage teacher-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-teacher.jpg')})` }}>
            <div className="farmer-canvas-wrap teacher-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FW * DPR}
                height={FH * DPR}
                className="farmer-canvas teacher-canvas"
                data-testid="teacher-canvas"
                data-step={step}
                aria-label="3컷 동화 이야기 뼈대, 3컷 장면 꾸미기, 그림책 표지 미리보기 무대"
                onPointerDown={onCanvasPointerDown}
              />
            </div>
            <span className="fashion-tool-badge farmer-tool-badge teacher-tool-badge" data-testid="teacher-tool-badge">
              {toolBadge}
            </span>
            <div className="fashion-summary farmer-summary teacher-summary" data-testid="teacher-summary">
              {summaryText}
            </div>
            {compactStage && (
              <div className="small-goal" data-testid="teacher-small-goal">
                {step === 1 ? `${TEACHER_HERO_BY_ID[hero].name} ${TEACHER_HERO_BY_ID[hero].call} · ${TEACHER_PLACE_BY_ID[place].name} · ${TEACHER_EVENT_BY_ID[event].name}` : toolBadge}
              </div>
            )}
            {compactStage && step === 2 && (
              // v1.2 — 현재 컷의 동화 본문 한 줄을 무대 아래에 바로 읽을 수 있게 보여 준다
              <div className="teacher-story-line" data-testid="teacher-story-line">
                {buildTeacherStoryLines(payload)[cut]}
              </div>
            )}
          </div>

          <div className="baker-tools activity-tools fashion-tools farmer-tools teacher-tools" data-testid="teacher-tools">
            <div className="activity-tool-scroll farmer-tool-scroll teacher-tool-scroll" data-step2-tab={step2Tab}>
              {step === 1 && (
                <>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">
                      1단계 · 주인공 인형 <small>누가 나올까요?</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-hero-row">
                      <div className="teacher-card-row" role="group" aria-label="주인공 인형 고르기">
                        {TEACHER_HEROES.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            className={`teacher-pick-card teacher-hero-card ${hero === h.id ? 'on' : ''}`}
                            data-testid={`teacher-hero-${h.id}`}
                            aria-pressed={hero === h.id}
                            title={h.hint}
                            onClick={() => applyHero(h.id)}
                          >
                            <img src={assetUrl(h.asset)} alt="" className="teacher-pick-thumb teacher-hero-thumb" draggable={false} />
                            <span className="teacher-pick-name">{h.name}</span>
                            {hero === h.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">
                      1단계 · 장소 <small>어디에서 펼쳐질까요?</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-place-row">
                      <div className="teacher-card-row">
                        {TEACHER_PLACES.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`teacher-pick-card teacher-place-card ${place === p.id ? 'on' : ''}`}
                            data-testid={`teacher-place-${p.id}`}
                            aria-pressed={place === p.id}
                            title={p.hint}
                            onClick={() => applyPlace(p.id)}
                          >
                            <img src={assetUrl(p.asset)} alt="" className="teacher-pick-thumb teacher-place-thumb" draggable={false} />
                            <span className="teacher-pick-name">{p.name}</span>
                            {place === p.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">
                      1단계 · 반짝 사건 <small>무슨 일이 일어날까요?</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-event-row">
                      <div className="teacher-chip-row">
                        {TEACHER_EVENTS.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            className={`tool-chip teacher-event-chip ${event === e.id ? 'on' : ''}`}
                            data-testid={`teacher-event-${e.id}`}
                            aria-pressed={event === e.id}
                            title={e.hint}
                            onClick={() => applyEvent(e.id)}
                          >
                            {event === e.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="teacher-event-emoji" aria-hidden="true">{e.icon}</span>
                            {e.name}
                          </button>
                        ))}
                        <button type="button" className="btn btn-ghost btn-sm teacher-dice-btn" data-testid="teacher-reroll" title="다른 이야기 받기" onClick={reroll}>
                          <Icon name="dice" size={14} /> 다른 이야기
                        </button>
                      </div>
                    </HScroll>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  {compactStage && (
                    <div className="tool-group teacher-step2-tabs">
                      <div className="teacher-subtabs" role="tablist" aria-label="2단계 도구 고르기">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={step2Tab === 'sticker'}
                          className={`tool-chip teacher-subtab ${step2Tab === 'sticker' ? 'on' : ''}`}
                          data-testid="teacher-step2-tab-sticker"
                          onClick={() => {
                            setStep2Tab('sticker');
                            sound.play('tap');
                          }}
                        >
                          <Icon name="stars" size={14} /> 소품 스티커
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={step2Tab === 'bubble'}
                          className={`tool-chip teacher-subtab ${step2Tab === 'bubble' ? 'on' : ''}`}
                          data-testid="teacher-step2-tab-bubble"
                          onClick={() => {
                            setStep2Tab('bubble');
                            sound.play('tap');
                          }}
                        >
                          <Icon name="pencil" size={14} /> 말풍선
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="tool-group fashion-row teacher-row-full" data-teacher-row="cut">
                    <span className="tool-label">
                      2단계 · 꾸밀 컷 <small>1컷 시작 · 2컷 사건 · 3컷 결말</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-cut-row">
                      <div className="teacher-chip-row" role="tablist" aria-label="꾸밀 컷 고르기">
                        {TEACHER_CUTS.map((c) => (
                          <button
                            key={c.index}
                            type="button"
                            role="tab"
                            aria-selected={cut === c.index}
                            className={`tool-chip teacher-cut-chip ${cut === c.index ? 'on' : ''}`}
                            data-testid={`teacher-cut-${c.index}`}
                            aria-pressed={cut === c.index}
                            onClick={() => {
                              if (cut === c.index) return;
                              setCut(c.index);
                              sound.play('page');
                            }}
                          >
                            {cut === c.index && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full" data-teacher-tab="sticker">
                    <span className="tool-label">
                      2단계 · 소품 스티커 <small>누르면 이 컷에 톡 붙어요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-sticker-row">
                      <div className="teacher-chip-row">
                        {TEACHER_STICKERS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            className="tool-chip teacher-sticker-chip"
                            data-testid={`teacher-sticker-${st.id}`}
                            title={st.hint}
                            onClick={() => addSticker(st.id)}
                          >
                            <img src={assetUrl(st.asset)} alt="" className="teacher-sticker-thumb" draggable={false} />
                            {st.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full" data-teacher-tab="bubble" data-teacher-row="bubble-text">
                    <span className="tool-label">
                      2단계 · 말풍선 문구 <small>{TEACHER_CUTS[cut].label}에 넣을 한마디</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-bubble-row">
                      <div className="teacher-chip-row">
                        <button
                          type="button"
                          className={`tool-chip teacher-bubble-chip ${bubbles[cut] === null ? 'on' : ''}`}
                          data-testid="teacher-bubble-none"
                          aria-pressed={bubbles[cut] === null}
                          onClick={() => setBubble(null)}
                        >
                          {bubbles[cut] === null && <Icon name="check" size={13} strokeWidth={2.4} />}
                          없음
                        </button>
                        {cutBubbles.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className={`tool-chip teacher-bubble-chip ${bubbles[cut] === b.id ? 'on' : ''}`}
                            data-testid={`teacher-bubble-${b.id}`}
                            aria-pressed={bubbles[cut] === b.id}
                            onClick={() => setBubble(b.id)}
                          >
                            {bubbles[cut] === b.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            “{b.text}”
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full" data-teacher-tab="bubble" data-teacher-row="bubble-side">
                    <span className="tool-label">말풍선 자리</span>
                    <HScroll className="fashion-tool-row" testId="teacher-bubble-side-row">
                      <div className="teacher-chip-row">
                        {(['left', 'right'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            className={`tool-chip teacher-side-chip ${bubbleSide[cut] === side ? 'on' : ''}`}
                            data-testid={`teacher-bubble-side-${side}`}
                            aria-pressed={bubbleSide[cut] === side}
                            onClick={() => toggleBubbleSide(side)}
                          >
                            {bubbleSide[cut] === side && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {side === 'left' ? '왼쪽 위' : '오른쪽 위'}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">
                      3단계 · 표지 스타일 <small>그림책 겉장</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-cover-row">
                      <div className="teacher-card-row">
                        {TEACHER_COVERS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`teacher-pick-card teacher-cover-card ${cover === c.id ? 'on' : ''}`}
                            data-testid={`teacher-cover-${c.id}`}
                            aria-pressed={cover === c.id}
                            title={c.hint}
                            onClick={() => {
                              if (cover === c.id) return;
                              setCover(c.id);
                              sound.play('page');
                            }}
                          >
                            <WorkImg payload={{ ...payload, cover: c.id }} size={46} />
                            <span className="teacher-pick-name">{c.name}</span>
                            {cover === c.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">
                      3단계 · 제목 카드 <small>표지에 크게 쓰여요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="teacher-title-row">
                      <div className="teacher-chip-row">
                        {titles.map((t, i) => (
                          <button
                            key={i}
                            type="button"
                            className={`tool-chip teacher-title-chip ${titleIdx === i ? 'on' : ''}`}
                            data-testid={`teacher-title-${i}`}
                            aria-pressed={titleIdx === i}
                            onClick={() => {
                              if (titleIdx === i) return;
                              setTitleIdx(i);
                              sound.play('select');
                            }}
                          >
                            {titleIdx === i && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {t}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">책등 리본</span>
                    <HScroll className="fashion-tool-row" testId="teacher-ribbon-row">
                      <div className="teacher-chip-row">
                        {TEACHER_RIBBONS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            className={`tool-chip teacher-ribbon-chip ${ribbon === r.id ? 'on' : ''}`}
                            data-testid={`teacher-ribbon-${r.id}`}
                            aria-pressed={ribbon === r.id}
                            title={r.name}
                            onClick={() => {
                              if (ribbon === r.id) return;
                              setRibbon(r.id);
                              sound.play('select');
                            }}
                          >
                            {ribbon === r.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="teacher-ribbon-swatch" style={{ background: r.hex }} aria-hidden="true" />
                            {r.name.replace(' 리본', '')}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row teacher-row-full">
                    <span className="tool-label">표지 장식 스티커</span>
                    <HScroll className="fashion-tool-row" testId="teacher-cover-sticker-row">
                      <div className="teacher-chip-row">
                        <button
                          type="button"
                          className={`tool-chip teacher-cover-sticker-chip ${coverSticker === 'none' ? 'on' : ''}`}
                          data-testid="teacher-cover-sticker-none"
                          aria-pressed={coverSticker === 'none'}
                          onClick={() => {
                            if (coverSticker === 'none') return;
                            setCoverSticker('none');
                            sound.play('remove');
                          }}
                        >
                          {coverSticker === 'none' && <Icon name="check" size={13} strokeWidth={2.4} />}
                          <span className="teacher-sticker-none" aria-hidden="true">✕</span>
                          없음
                        </button>
                        {TEACHER_STICKERS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            className={`tool-chip teacher-cover-sticker-chip ${coverSticker === st.id ? 'on' : ''}`}
                            data-testid={`teacher-cover-sticker-${st.id}`}
                            aria-pressed={coverSticker === st.id}
                            title={st.hint}
                            onClick={() => {
                              if (coverSticker === st.id) return;
                              setCoverSticker(st.id);
                              sound.play('stamp');
                            }}
                          >
                            {coverSticker === st.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <img src={assetUrl(st.asset)} alt="" className="teacher-sticker-thumb" draggable={false} />
                            {st.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}
            </div>

            <div className="tool-actions fashion-actions farmer-actions teacher-actions">
              {step === 1 && (
                <>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="teacher-step-next" onClick={() => goStep(2)}>
                    다음: 3컷 꾸미기 <Icon name="arrowRight" size={16} />
                  </button>
                </>
              )}
              {step === 2 && (
                <>
                  <button className="btn btn-ghost btn-sm" data-testid="teacher-undo-btn" disabled={history.length === 0} onClick={undo}>
                    <Icon name="undo" size={14} /> 되돌리기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="teacher-clear-cut-btn" disabled={stickersInCut === 0 && !bubbles[cut]} onClick={clearCut}>
                    <Icon name="trash" size={14} /> 이 컷 지우기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="teacher-quick-btn" onClick={quickCompleteStep2}>
                    <Icon name="sparkle" size={14} /> 빠른 완성
                  </button>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="teacher-step-next-2" disabled={!decorated} onClick={() => goStep(3)}>
                    다음: 표지 꾸미기 <Icon name="arrowRight" size={16} />
                  </button>
                </>
              )}
              {step === 3 && (
                <>
                  <button className="btn btn-ghost btn-sm" data-testid="teacher-clear-btn" disabled={!hasWork} onClick={clearAll}>
                    <Icon name="trash" size={14} /> 전체 지우기
                  </button>
                  <button className="btn btn-ghost btn-sm" data-testid="teacher-quick-btn-3" onClick={quickCompleteStep3}>
                    <Icon name="sparkle" size={14} /> 빠른 완성
                  </button>
                  <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="teacher-complete-btn" onClick={onComplete}>
                    반짝 동화 완성! <Icon name="sparkle" size={16} />
                  </button>
                </>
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
        <Modal title="꾸민 것을 모두 처음 상태로 돌릴까요?" icon="trash" onClose={() => setClearConfirm(false)} className="confirm-card" testId="teacher-clear-confirm">
          <p className="modal-text">3컷에 붙인 스티커·말풍선과 고른 표지·제목·리본·표지 스티커가 모두 처음 상태로 돌아가요. 이야기 카드는 그대로 남아요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="teacher-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="teacher-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 되돌리기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal title="만들던 동화책을 그만둘까요?" icon="book" onClose={() => setExitConfirm(false)} className="confirm-card" testId="work-exit-confirm">
          <p className="modal-text">지금 나가면 만든 3컷 이야기와 그림책 표지가 사라져요.</p>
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
        jobId="teacher"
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
          if (wid) void openBaker('free', wid, 'teacher');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal jobLabel="무지개 학교" onClose={limitClose} onContinue={limitContinue} onCleanup={limitCleanup} />
      )}
    </div>
  );
}
