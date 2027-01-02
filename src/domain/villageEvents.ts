/**
 * v3 3+4단계 — 작품의 마을 반영(광장 전시·주민 착용) + 손님·단골(작품 기억) + 개업 가게 수 맞춤 이벤트.
 * DOM·Pixi 없이 계산만 하는 순수 함수 모음이라 단위 테스트에서 그대로 검증한다.
 * 모든 신규 상태는 Village/Resident 의 optional 필드(villageEvents · guestStamps · plazaDisplay · wornWorkId)에 들어가
 * 기존 4종 마을 세이브와 100% 호환된다.
 */
import type {
  ActiveVillageEvent,
  Building,
  EventStep,
  GameData,
  GuestStamp,
  JobId,
  Resident,
  Village,
  VillageEventsState,
  Work,
  WorkKind,
} from './types';
import { XP_THRESHOLDS } from './types';
import { GUEST_POOL, MAX_VILLAGE_GUESTS, RARE_GIFT_ITEM_IDS, STARTER_GUEST_IDS, guestDefOf, guestTasteLine, type GuestDef } from '../data/guests';
import { JOB_BY_ID } from '../data/jobs';
import { ITEM_BY_ID } from '../data/catalog';
import { josa } from './josa';
import { recordEventMemory, recordRegularMemory, syncVillageGrowth } from './villageMemory';
import { isWorkKind, saveLegacyRelayTableau } from './tableaux';

/** logic.ts 와의 순환 참조를 피하려는 작은 레벨 계산 (logic.levelFromXp 와 같은 식) */
function levelFor(xp: number): number {
  let level = 1;
  for (let i = 0; i < XP_THRESHOLDS.length; i++) if (xp >= XP_THRESHOLDS[i]) level = i + 1;
  return Math.min(level, 5);
}

export const MAX_PLAZA_DISPLAY = 3;
export const MAX_SURPRISE_EVENTS = 2;
export const REGULAR_STAMP_GOAL = 3;
const HISTORY_KEEP = 40;

/** 릴레이 이벤트에서 먼저 쓰는 가게 순서 — 빵집 → 꽃집 → 부티크 → 농장(농부) → 화실(예술가) → 음악실(작곡가) → 동물병원 → 천문대(별지기) → 학교(교사) → 호텔(호텔리어) (10종) */
const RELAY_ORDER: JobId[] = ['baker', 'florist', 'fashion', 'farmer', 'artist', 'composer', 'vet', 'stargazer', 'teacher', 'hotelier'];

/** 신규 직업 ③ 호텔리어 추가 — 열 가게가 모두 모이면 대형 릴레이 '마을 별빛 축제'가 열린다 */
export const STAR_FESTIVAL_MIN_SHOPS = 10;
export const STAR_FESTIVAL_TEMPLATE_PREFIX = 'festival-starlight';

export function isStarFestivalEvent(event: { templateId?: string | null } | null | undefined): boolean {
  return !!event && typeof event.templateId === 'string' && event.templateId.startsWith(STAR_FESTIVAL_TEMPLATE_PREFIX);
}

export const SHOP_SHORT: Record<string, string> = {
  baker: '빵집',
  florist: '꽃집',
  vet: '동물병원',
  fashion: '부티크',
  farmer: '텃밭',
  artist: '화실',
  composer: '음악실',
  stargazer: '천문대',
  firefighter: '소방서',
  teacher: '학교',
  hotelier: '호텔',
};

const KIND_ICON: Record<WorkKind, string> = {
  baker: 'cookie',
  florist: 'flower',
  vet: 'paw',
  fashion: 'hanger',
  artist: 'palette',
  farmer: 'sprout',
  composer: 'music',
  stargazer: 'telescope',
  teacher: 'book',
  hotelier: 'hotel',
};

const KIND_ACTION: Record<string, string> = {
  baker: '따뜻한 빵과 쿠키를 만들어요',
  florist: '예쁜 꽃다발이나 화분을 만들어요',
  vet: '아픈 동물 친구를 돌봐요',
  fashion: '멋진 옷을 만들어요',
  artist: '멋진 그림을 그려요',
  farmer: '텃밭을 가꾸어 수확 바구니를 만들어요',
  composer: '컬러 음표로 멋진 멜로디를 만들어요',
  stargazer: '망원경으로 별자리를 찾아 별빛 그릇에 담아요',
  teacher: '동화 카드로 3컷 이야기를 만들고 그림책 표지를 꾸며요',
  hotelier: '구름 호텔 객실을 테마·내 작품·웰컴 카드로 꾸며요',
};

/** 작품 종류와 직업이 같은 10개 직업(제빵·꽃·동물·옷·그림·농장·음악·천문대·학교·호텔)인지 */
export function isWorkKindJob(jobId: string | null | undefined): jobId is WorkKind {
  return jobId === 'baker' || jobId === 'florist' || jobId === 'vet' || jobId === 'fashion' || jobId === 'artist' || jobId === 'farmer' || jobId === 'composer' || jobId === 'stargazer' || jobId === 'teacher' || jobId === 'hotelier';
}

function touchVillage(data: GameData, village: Village, now = Date.now()): GameData {
  return { ...data, village: { ...village, updatedAt: now } };
}

function shopNameOf(data: GameData, jobId: JobId): string {
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (!b) return JOB_BY_ID[jobId]?.buildingName ?? '가게';
  return b.customName || b.facade.signText || JOB_BY_ID[jobId]?.buildingName || '가게';
}

function jobOfKind(kind: WorkKind): JobId {
  return kind;
}

// ──────────────────────────────────────────────────────────
// 상태 정규화
// ──────────────────────────────────────────────────────────

export function eventsStateOf(village: Village | null | undefined): VillageEventsState {
  const st = village?.villageEvents;
  const unlocked = Array.isArray(st?.unlockedGuestIds) ? st!.unlockedGuestIds!.filter((id) => !!guestDefOf(id)) : [];
  return {
    events: Array.isArray(st?.events) ? st!.events! : [],
    generatedDay: st?.generatedDay,
    shopSig: st?.shopSig,
    mainDoneDay: st?.mainDoneDay,
    skippedDay: st?.skippedDay,
    seq: st?.seq ?? 0,
    unlockedGuestIds: unlocked.length > 0 ? Array.from(new Set(unlocked)) : [...STARTER_GUEST_IDS],
    rareItemsGiven: Array.isArray(st?.rareItemsGiven) ? st!.rareItemsGiven! : [],
  };
}

/** 지금 문을 연 가게들의 직업 — 릴레이 순서(빵집→꽃집→부티크→동물병원) 기준 */
export function openShopJobsOf(data: GameData): JobId[] {
  const open = new Set(data.buildings.map((b) => b.jobId));
  const ordered = RELAY_ORDER.filter((j) => open.has(j));
  for (const b of data.buildings) if (!ordered.includes(b.jobId)) ordered.push(b.jobId);
  return ordered;
}

export function unlockedGuestsOf(state: VillageEventsState): GuestDef[] {
  const ids = state.unlockedGuestIds && state.unlockedGuestIds.length > 0 ? state.unlockedGuestIds : STARTER_GUEST_IDS;
  return ids.map((id) => guestDefOf(id)).filter((g): g is GuestDef => !!g);
}

export function activeEventsOf(data: GameData): ActiveVillageEvent[] {
  // 라운드9: 예전 이름은 그대로 두고 '마을에 열려 있는 부탁(미수락·진행중·보고대기)'을 돌려준다
  return eventsStateOf(data.village).events.filter((e) => e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report');
}

/** 라운드9: 수락해 진행 중(active)인 부탁만 */
export function inProgressQuestsOf(data: GameData): ActiveVillageEvent[] {
  return eventsStateOf(data.village).events.filter((e) => e.status === 'active');
}

/** 라운드9: 아직 수락하지 않은 새 부탁(건물 위 느낌표 !) — available */
export function availableQuestsOf(data: GameData): ActiveVillageEvent[] {
  return eventsStateOf(data.village).events.filter((e) => e.status === 'available');
}

/** 라운드9: 수락해서 '소식' 수첩에 담긴 부탁(진행중 · 보고대기) */
export function acceptedQuestsOf(data: GameData): ActiveVillageEvent[] {
  return eventsStateOf(data.village).events.filter((e) => e.status === 'active' || e.status === 'ready_to_report');
}

/** 라운드9: 마을에 열려 있는 모든 부탁(미수락·진행중·보고대기) — 손님·뱃지·진행 표시용 */
export function openQuestsOf(data: GameData): ActiveVillageEvent[] {
  return eventsStateOf(data.village).events.filter((e) => e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report');
}

export function isOpenQuest(e: { status?: string } | null | undefined): boolean {
  return !!e && (e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report');
}

/** 부탁을 전하는 담당 가게(직업) — 예전 세이브처럼 giverJobId 가 없으면 첫 작업 가게 */
export function giverJobOf(event: ActiveVillageEvent): JobId | null {
  if (event.giverJobId !== undefined) return event.giverJobId ?? null;
  return event.steps.find((s) => s.jobId)?.jobId ?? null;
}

export function currentStepOf(event: ActiveVillageEvent): EventStep | null {
  if (!Array.isArray(event.steps)) return null;
  if (event.step < 0 || event.step >= event.steps.length) return null;
  return event.steps[event.step];
}

export interface EventBadge {
  eventId: string;
  scope: 'main' | 'surprise';
  /** 이 부탁을 전한(수락·보고하는) 가게의 직업 — 광장 파티(finale)는 null */
  jobId: JobId | null;
  icon: string;
  title: string;
  step: number;
  steps: number;
  /** 라운드9: 'available' = 동그란 노란 말풍선 안 느낌표(!) · 'ready_to_report' = 초록 체크(✓) */
  marker: 'available' | 'ready_to_report';
}

/**
 * 마을 지도 가게 위에 띄울 부탁 표시 — 라운드9.
 *  · 새 부탁(미수락)이 생긴 건물: 노란 말풍선 안 느낌표(!)
 *  · 수락한 부탁을 모두 해결하고 보고를 기다리는 건물: 초록 체크(✓) (느낌표보다 우선)
 *  건물마다 하나만 — 보고 대기 → 미수락 → (진행 중단계가 이 가게인 경우는 표시하지 않음) 순
 */
export function eventBadgesOf(data: GameData): EventBadge[] {
  const open = openQuestsOf(data).sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'main' ? -1 : 1));
  const out: EventBadge[] = [];
  const seenJobs = new Set<string>();
  // 1) 보고 대기(✓) 먼저
  for (const ev of open) {
    if (ev.status !== 'ready_to_report') continue;
    const job = giverJobOf(ev);
    if (!job || seenJobs.has(job)) continue;
    seenJobs.add(job);
    out.push({ eventId: ev.eventId, scope: ev.scope, jobId: job, icon: ev.icon, title: ev.title, step: ev.step, steps: ev.steps.length, marker: 'ready_to_report' });
  }
  // 2) 미수락 새 부탁(!)
  for (const ev of open) {
    if (ev.status !== 'available') continue;
    const job = giverJobOf(ev);
    if (!job || seenJobs.has(job)) continue;
    seenJobs.add(job);
    out.push({ eventId: ev.eventId, scope: ev.scope, jobId: job, icon: ev.icon, title: ev.title, step: ev.step, steps: ev.steps.length, marker: 'available' });
  }
  return out;
}

/** 이 가게(직업)에서 지금 진행 중인 이벤트 — 가게 안 전담 크루가 사정을 설명한다 */
export function eventForJob(data: GameData, jobId: JobId): { event: ActiveVillageEvent; step: EventStep; stepIndex: number } | null {
  const open = openQuestsOf(data);
  const ordered = [...open].sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'main' ? -1 : 1));
  for (const event of ordered) {
    const stepIndex = event.step;
    const step = currentStepOf(event);
    if (step && step.jobId === jobId) return { event, step, stepIndex };
  }
  for (const event of ordered) {
    if (event.status === 'available' && giverJobOf(event) === jobId) {
      return { event, step: event.steps[0], stepIndex: 0 };
    }
  }
  return null;
}

export interface InteriorQuestView {
  /** ready_to_report: 보고하기 · available: 수락하기 · active_work: 이 가게에서 작업 · active_waiting: 다른 가게에서 작업 중 */
  phase: 'ready_to_report' | 'available' | 'active_work' | 'active_waiting';
  event: ActiveVillageEvent;
  step: EventStep | null;
  stepIndex: number;
}

/**
 * 가게 실내에 들어갔을 때 전담 크루가 안내할 부탁 — 라운드9.
 * 우선순위: 보고 대기(이 가게가 의뢰한 부탁) → 미수락 부탁(이 가게가 의뢰) → 진행중인 부탁의 현재 작업이 이 가게 → 의뢰는 했는데 다른 가게에서 작업 중
 */
export function interiorQuestForJob(data: GameData, jobId: JobId): InteriorQuestView | null {
  const open = [...openQuestsOf(data)].sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'main' ? -1 : 1));
  const ready = open.find((e) => e.status === 'ready_to_report' && giverJobOf(e) === jobId);
  if (ready) return { phase: 'ready_to_report', event: ready, step: currentStepOf(ready), stepIndex: ready.step };
  const avail = open.find((e) => e.status === 'available' && giverJobOf(e) === jobId);
  if (avail) return { phase: 'available', event: avail, step: avail.steps[0] ?? null, stepIndex: 0 };
  const work = open.find((e) => {
    if (e.status !== 'active') return false;
    const st = currentStepOf(e);
    return !!st && st.jobId === jobId;
  });
  if (work) return { phase: 'active_work', event: work, step: currentStepOf(work), stepIndex: work.step };
  const waiting = open.find((e) => e.status === 'active' && giverJobOf(e) === jobId);
  if (waiting) return { phase: 'active_waiting', event: waiting, step: currentStepOf(waiting), stepIndex: waiting.step };
  return null;
}

/** 광장 파티(finale)를 기다리는 활성 이벤트 — 모든 가게 작업을 마쳐 보고 대기(ready_to_report)가 되어도 포함한다 */
export function finaleEventOf(data: GameData): ActiveVillageEvent | null {
  for (const event of openQuestsOf(data)) {
    if (event.status === 'available') continue;
    const st = currentStepOf(event);
    if (st && st.jobId === null) return event;
  }
  return null;
}

/** 단계 이름표: '1/3 빵집' 형태 (작업하기 좋은 짧은 이름) */
export function eventStepLabel(event: ActiveVillageEvent, index: number): string {
  const step = event.steps[index];
  const total = event.steps.length;
  const where = step && step.jobId ? SHOP_SHORT[step.jobId] ?? JOB_BY_ID[step.jobId]?.name ?? '가게' : '광장 파티';
  return `${index + 1}/${total} ${where}`;
}

/** 이벤트에 쓸 수 있는지 — 완료된 단계 수 */
export function eventProgressCount(event: ActiveVillageEvent): number {
  return event.steps.filter((s) => s.done).length;
}

// ──────────────────────────────────────────────────────────
// 이벤트 템플릿 (가게 수 자동 맞춤)
// ──────────────────────────────────────────────────────────

const SOLO_GUEST_TEMPLATES: Record<WorkKind, { templateId: string; title: string; summary: string; instruction: string }> = {
  baker: {
    templateId: 'solo-guest-baker',
    title: '달콤 손님의 첫 쿠키 부탁',
    summary: '달콤한 냄새를 맡고 첫 손님이 찾아왔어요. 맛있는 쿠키를 선물해 볼까요?',
    instruction: '가게에서 쿠키·빵을 만들거나, 이미 만든 빵 작품을 전해 주세요!',
  },
  florist: {
    templateId: 'solo-guest-florist',
    title: '꽃 향기에 이끌린 손님',
    summary: '예쁜 꽃 향기를 따라 손님이 찾아왔어요. 꽃다발을 선물해 볼까요?',
    instruction: '가게에서 꽃다발·화분을 만들거나, 이미 만든 꽃 작품을 전해 주세요!',
  },
  vet: {
    templateId: 'solo-guest-vet',
    title: '아픈 아기 동물을 데려온 손님',
    summary: '아기 동물이 아파서 손님이 동물병원을 찾아왔어요. 잘 돌봐 줄까요?',
    instruction: '가게에서 동물 친구를 돌보거나, 이미 만든 케어 카드를 전해 주세요!',
  },
  fashion: {
    templateId: 'solo-guest-fashion',
    title: '새 옷을 찾아온 손님',
    summary: '산책길에 입을 멋진 옷을 찾는 손님이 부티크에 왔어요.',
    instruction: '가게에서 옷을 디자인하거나, 이미 만든 옷 작품을 보여 주세요!',
  },
  artist: {
    templateId: 'solo-guest-artist',
    title: '새 그림을 기다리는 손님',
    summary: '화실 벽에 걸 멋진 그림을 찾는 손님이 알록 화실에 왔어요.',
    instruction: '가게에서 그림을 그리거나, 이미 만든 그림 작품을 보여 주세요!',
  },
  farmer: {
    templateId: 'solo-guest-farmer',
    title: '싱싱한 채소를 찾는 손님',
    summary: '오늘 먹을 싱싱한 채소를 찾는 손님이 햇살 농장에 왔어요.',
    instruction: '가게에서 수확 바구니를 만들거나, 이미 만든 농산물 작품을 보여 주세요!',
  },
  composer: {
    templateId: 'solo-guest-composer',
    title: '멜로디를 듣고 찾아온 손님',
    summary: '반짝이는 멜로디를 따라 손님이 별빛 음악실에 왔어요.',
    instruction: '가게에서 멜로디 앨범을 만들거나, 이미 만든 음악 작품을 들려주세요!',
  },
  stargazer: {
    templateId: 'solo-guest-stargazer',
    title: '별빛을 보고 찾아온 손님',
    summary: '반짝이는 별빛을 따라 손님이 별빛 천문대에 왔어요.',
    instruction: '가게에서 별빛 그릇 작품을 만들거나, 이미 만든 별자리 작품을 보여 주세요!',
  },
  teacher: {
    templateId: 'solo-guest-teacher',
    title: '재미있는 동화를 찾는 손님',
    summary: '반짝이는 3컷 동화를 읽고 싶다는 손님이 무지개 학교에 왔어요.',
    instruction: '가게에서 3컷 동화책을 만들거나, 이미 만든 동화 작품을 보여 주세요!',
  },
  hotelier: {
    templateId: 'solo-guest-hotelier',
    title: '포근한 객실을 찾는 손님',
    summary: '구름처럼 포근한 호텔 객실에서 쉬고 싶다는 손님이 구름 호텔에 왔어요.',
    instruction: '가게에서 호텔 객실 작품을 만들거나, 이미 만든 객실 작품을 보여 주세요!',
  },
};

const SOLO_VISIT_TEMPLATES: Record<WorkKind, { templateId: string; title: string; summary: string; instruction: string }> = {
  baker: {
    templateId: 'solo-visit-baker',
    title: '친구가 빵 냄새를 따라왔어요',
    summary: '미나가 우리 가게 구경에 왔어요. 새 작품을 보여 주며 반겨요!',
    instruction: '가게에서 첫 작품을 만들어 친구에게 보여 주세요!',
  },
  florist: {
    templateId: 'solo-visit-florist',
    title: '친구가 꽃집 구경에 왔어요',
    summary: '토토가 꽃 향기를 맡으러 우리 가게에 놀러 왔어요.',
    instruction: '가게에서 꽃 작품을 만들어 친구에게 보여 주세요!',
  },
  vet: {
    templateId: 'solo-visit-vet',
    title: '친구가 아기 동물과 함께 왔어요',
    summary: '미나가 아기 동물과 함께 병원 구경에 왔어요. 건강 카드를 보여 주세요!',
    instruction: '가게에서 동물을 돌보고 케어 카드를 만들어 보여 주세요!',
  },
  fashion: {
    templateId: 'solo-visit-fashion',
    title: '친구가 예쁜 옷 구경에 왔어요',
    summary: '토토가 예쁜 옷을 구경하러 부티크에 놀러 왔어요.',
    instruction: '가게에서 옷을 디자인해 친구에게 보여 주세요!',
  },
  artist: {
    templateId: 'solo-visit-artist',
    title: '친구가 그림 구경에 왔어요',
    summary: '미나가 화실에 걸린 그림을 구경하러 놀러 왔어요.',
    instruction: '가게에서 그림을 그려 친구에게 보여 주세요!',
  },
  farmer: {
    templateId: 'solo-visit-farmer',
    title: '친구가 텃밭 구경에 왔어요',
    summary: '토토가 싱싱한 작물을 구경하러 햇살 농장에 놀러 왔어요.',
    instruction: '가게에서 수확 바구니를 만들어 친구에게 보여 주세요!',
  },
  composer: {
    templateId: 'solo-visit-composer',
    title: '친구가 음악 구경에 왔어요',
    summary: '미나가 반짝이는 멜로디를 들으러 별빛 음악실에 놀러 왔어요.',
    instruction: '가게에서 멜로디 앨범을 만들어 친구에게 들려주세요!',
  },
  stargazer: {
    templateId: 'solo-visit-stargazer',
    title: '친구가 별 구경에 왔어요',
    summary: '미나가 반짝이는 별자리를 보러 별빛 천문대에 놀러 왔어요.',
    instruction: '가게에서 별빛 그릇 작품을 만들어 친구에게 보여 주세요!',
  },
  teacher: {
    templateId: 'solo-visit-teacher',
    title: '친구가 동화 읽으러 왔어요',
    summary: '토토가 재미있는 3컷 동화를 읽으러 무지개 학교에 놀러 왔어요.',
    instruction: '가게에서 3컷 동화책을 만들어 친구에게 보여 주세요!',
  },
  hotelier: {
    templateId: 'solo-visit-hotelier',
    title: '친구가 호텔 구경하러 왔어요',
    summary: '미나가 포근한 객실을 구경하러 구름 호텔에 놀러 왔어요.',
    instruction: '가게에서 호텔 객실 작품을 만들어 친구에게 보여 주세요!',
  },
};

const DUO_TEMPLATES: Record<string, { templateId: string; title: string; summary: string }> = {
  'baker|florist': { templateId: 'duo-baker-florist', title: '미나의 깜짝 생일 선물 세트', summary: '빵집의 달콤한 쿠키와 꽃집의 축하 꽃다발을 함께 준비해요!' },
  'baker|fashion': { templateId: 'duo-baker-fashion', title: '빵집 친구의 새 앞치마', summary: '따뜻한 빵과 어울리는 멋진 앞치마를 함께 만들어요!' },
  'baker|vet': { templateId: 'duo-baker-vet', title: '아기 동물의 건강 간식 날', summary: '건강한 간식과 케어 카드를 함께 준비해 동물 친구를 기쁘게 해요!' },
  'fashion|florist': { templateId: 'duo-florist-fashion', title: '봄 소풍 패션쇼', summary: '꽃다발과 예쁜 옷으로 봄 소풍 패션쇼를 열어요!' },
  'florist|vet': { templateId: 'duo-florist-vet', title: '동물 친구의 꽃밭 산책', summary: '꽃다발과 케어 카드로 동물 친구의 산책을 함께 챙겨요!' },
  'fashion|vet': { templateId: 'duo-fashion-vet', title: '동물 친구의 멋진 산책 옷', summary: '산책에 어울리는 옷과 건강 카드를 함께 준비해요!' },
  // v3 6단계: 예술가(화실)가 낀 두 가게 합동 소식
  'artist|baker': { templateId: 'duo-baker-artist', title: '빵집의 그림 같은 케이크', summary: '빵집의 달콤한 디저트와 화실의 그림을 함께 준비해요!' },
  'artist|florist': { templateId: 'duo-florist-artist', title: '꽃과 그림의 봄 전시회', summary: '꽃다발과 꽃 그림으로 봄 전시회를 열어요!' },
  'artist|fashion': { templateId: 'duo-fashion-artist', title: '패션쇼 무대 배경 그림', summary: '멋진 옷과 무대를 빛낼 그림을 함께 준비해요!' },
  'artist|vet': { templateId: 'duo-vet-artist', title: '동물 친구 초상화 액자', summary: '건강 카드와 동물 친구 그림으로 병원을 꾸며요!' },
  // v3 7단계: 농부(텃밭)가 낀 두 가게 합동 소식 (pairKey 는 알파벳 순 정렬)
  'artist|farmer': { templateId: 'duo-artist-farmer', title: '그림 같은 텃밭 풍경', summary: '화실의 그림과 텃밭의 싱싱한 채소로 마을 풍경 전시회를 열어요!' },
  'baker|farmer': { templateId: 'duo-baker-farmer', title: '빵집의 싱싱한 채소 샌드위치', summary: '따뜻한 빵과 방금 수확한 채소로 싱싱한 샌드위치를 만들어요!' },
  'farmer|fashion': { templateId: 'duo-farmer-fashion', title: '텃밭 소풍 패션쇼', summary: '싱싱한 채소 바구니와 멋진 옷으로 텃밭 소풍을 즐겨요!' },
  'farmer|florist': { templateId: 'duo-farmer-florist', title: '꽃과 채소의 봄 바구니', summary: '꽃다발과 싱싱한 채소 바구니로 봄 선물 세트를 만들어요!' },
  'farmer|vet': { templateId: 'duo-farmer-vet', title: '동물 친구의 건강 채소 간식', summary: '건강 카드와 싱싱한 채소 간식으로 동물 친구를 기쁘게 해요!' },
  // v3 8단계: 작곡가(음악실)가 낀 두 가게 합동 소식 — pairKey 는 알파벳 순 정렬
  'artist|composer': { templateId: 'duo-artist-composer', title: '그림과 음악의 알록 음악회', summary: '화실의 그림과 음악실의 멜로디로 알록 음악회를 열어요!' },
  'baker|composer': { templateId: 'duo-baker-composer', title: '빵집의 달콤한 음악 방송', summary: '따뜻한 빵과 반짝이는 멜로디로 달콤한 티타임 음악회를 열어요!' },
  'composer|fashion': { templateId: 'duo-composer-fashion', title: '패션쇼 런웨이 음악', summary: '멋진 옷과 신나는 멜로디로 패션쇼 런웨이를 빛내요!' },
  'composer|farmer': { templateId: 'duo-composer-farmer', title: '텃밭 수확 노래', summary: '싱싱한 채소 바구니와 흥겨운 멜로디로 수확 노래를 만들어요!' },
  'composer|florist': { templateId: 'duo-composer-florist', title: '꽃과 멜로디의 봄 음악회', summary: '예쁜 꽃다발과 포근한 멜로디로 봄 음악회를 열어요!' },
  'composer|vet': { templateId: 'duo-composer-vet', title: '동물 친구들의 포근한 자장가', summary: '건강 카드와 포근한 멜로디로 동물 친구에게 자장가를 들려줘요!' },
  // 신규 직업 ① 별지기(천문대)가 낀 두 가게 합동 소식 — pairKey 는 알파벳 순 정렬
  'artist|stargazer': { templateId: 'duo-artist-stargazer', title: '그림과 별자리의 밤하늘 전시회', summary: '화실의 그림과 천문대의 별자리로 밤하늘 전시회를 열어요!' },
  'baker|stargazer': { templateId: 'duo-baker-stargazer', title: '별빛 달콤 간식 상자', summary: '따뜻한 빵과 반짝이는 별자리로 별빛 간식 상자를 만들어요!' },
  'composer|stargazer': { templateId: 'duo-composer-stargazer', title: '별빛 음악회와 별자리 무대', summary: '반짝이는 멜로디와 별자리로 밤하늘 음악회를 열어요!' },
  'farmer|stargazer': { templateId: 'duo-farmer-stargazer', title: '별 보는 텃밭 소풍', summary: '싱싱한 수확 바구니와 별자리로 밤하늘 소풍을 즐겨요!' },
  'fashion|stargazer': { templateId: 'duo-fashion-stargazer', title: '별빛 패션쇼 무대', summary: '멋진 옷과 반짝이는 별자리로 별빛 패션쇼를 열어요!' },
  'florist|stargazer': { templateId: 'duo-florist-stargazer', title: '꽃과 별자리의 밤 정원', summary: '예쁜 꽃다발과 별자리로 반짝이는 밤 정원을 꾸며요!' },
  'stargazer|vet': { templateId: 'duo-stargazer-vet', title: '동물 친구의 별자리 자장가', summary: '건강 카드와 별자리 그릇으로 동물 친구에게 별빛 자장가를 들려줘요!' },
  // 신규 직업 ② 교사(학교)가 낀 두 가게 합동 소식 — pairKey 는 알파벳 순 정렬
  'artist|teacher': { templateId: 'duo-artist-teacher', title: '그림과 동화의 3컷 그림책', summary: '화실의 그림과 학교의 3컷 동화로 반짝이는 그림책을 만들어요!' },
  'baker|teacher': { templateId: 'duo-baker-teacher', title: '빵 냄새 나는 동화 이야기', summary: '따뜻한 빵과 3컷 동화로 달콤한 이야기책을 만들어요!' },
  'composer|teacher': { templateId: 'duo-composer-teacher', title: '멜로디가 흐르는 동화책', summary: '반짝이는 멜로디와 3컷 동화로 노래하는 그림책을 만들어요!' },
  'farmer|teacher': { templateId: 'duo-farmer-teacher', title: '텃밭에서 피어난 동화', summary: '싱싱한 수확 바구니와 3컷 동화로 텃밭 이야기책을 만들어요!' },
  'fashion|teacher': { templateId: 'duo-fashion-teacher', title: '동화 속 주인공의 멋진 옷', summary: '멋진 옷과 3컷 동화로 주인공의 패션 동화책을 만들어요!' },
  'florist|teacher': { templateId: 'duo-florist-teacher', title: '꽃 이야기가 피어난 그림책', summary: '예쁜 꽃다발과 3컷 동화로 꽃 향기 나는 이야기책을 만들어요!' },
  'stargazer|teacher': { templateId: 'duo-stargazer-teacher', title: '별자리와 동화의 밤하늘 그림책', summary: '천문대의 별자리와 학교의 3컷 동화로 밤하늘 그림책을 만들어요!' },
  'teacher|vet': { templateId: 'duo-teacher-vet', title: '동물 친구의 동화 그림책', summary: '건강 카드와 3컷 동화로 동물 친구 이야기책을 만들어요!' },
  // 신규 직업 ③ 호텔리어(구름 호텔)가 낀 두 가게 합동 소식 — pairKey 는 알파벳 순 정렬 (9쌍)
  'artist|hotelier': { templateId: 'duo-artist-hotelier', title: '그림이 걸린 호텔 갤러리 객실', summary: '화실의 그림과 구름 호텔 객실로 작은 갤러리 객실을 꾸며요!' },
  'baker|hotelier': { templateId: 'duo-baker-hotelier', title: '갓 구운 빵 냄새 나는 호텔 조식', summary: '따뜻한 빵과 구름 호텔 객실로 손님을 반기는 조식 시간을 만들어요!' },
  'composer|hotelier': { templateId: 'duo-composer-hotelier', title: '멜로디가 흐르는 호텔 라운지', summary: '반짝이는 멜로디와 구름 호텔 객실로 포근한 라운지를 꾸며요!' },
  'farmer|hotelier': { templateId: 'duo-farmer-hotelier', title: '텃밭 채소가 놓인 호텔 웰컴 바구니', summary: '싱싱한 수확 바구니와 구름 호텔 객실로 손님 웰컴 바구니를 준비해요!' },
  'fashion|hotelier': { templateId: 'duo-fashion-hotelier', title: '호텔 직원의 단정한 유니폼', summary: '멋진 옷과 구름 호텔 객실로 단정한 유니폼을 준비해요!' },
  'florist|hotelier': { templateId: 'duo-florist-hotelier', title: '꽃으로 맞이하는 호텔 로비', summary: '예쁜 꽃다발과 구름 호텔 객실로 꽃 향기 가득한 로비를 꾸며요!' },
  'hotelier|stargazer': { templateId: 'duo-stargazer-hotelier', title: '별빛이 쏟아지는 호텔 룸', summary: '천문대의 별자리와 구름 호텔 객실로 별빛 가득한 객실을 꾸며요!' },
  'hotelier|teacher': { templateId: 'duo-teacher-hotelier', title: '동화가 흐르는 호텔 손님방', summary: '3컷 동화책과 구름 호텔 객실로 동화 손님방을 꾸며요!' },
  'hotelier|vet': { templateId: 'duo-vet-hotelier', title: '아기 동물도 쉬는 호텔 객실', summary: '건강 카드와 구름 호텔 객실로 아기 동물도 쉴 수 있는 객실을 만들어요!' },
};

const RELAY_THEMES = [
  {
    key: 'birthday',
    icon: 'cake',
    title: '미나의 생일 파티',
    summary: '가게마다 하나씩 선물을 모아 광장에서 생일 파티를 열어요!',
    finale: '광장에 모여 다 함께 생일 파티를 열어요!',
    actions: { baker: '생일 케이크를 만들어요', florist: '축하 꽃다발을 만들어요', fashion: '파티 의상을 만들어요', vet: '파티에 올 아기 동물을 돌봐요', artist: '파티 초대 그림을 그려요', farmer: '파티에 올 싱싱한 과일 바구니를 수확해요', composer: '생일 축하 노래를 작곡해요', stargazer: '생일 별자리 별빛 등불을 만들어요', teacher: '생일 축하 3컷 동화책을 만들어요', hotelier: '생일 손님을 위한 객실을 꾸며요' } as Record<string, string>,
    doneLine: '광장에 풍선이 둥실둥실! 다 같이 생일 축하 노래를 불러요!',
  },
  {
    key: 'exhibition',
    icon: 'palette',
    title: '마을 알록 전시회',
    summary: '가게의 멋진 작품을 모아 광장에서 전시회를 열어요!',
    finale: '광장에 작품을 모아 알록 전시회를 열어요!',
    actions: { baker: '전시회에 놓을 과자 작품을 만들어요', florist: '전시회 꽃 장식을 만들어요', fashion: '전시회 패션쇼 옷을 만들어요', vet: '동물 친구 케어 카드를 만들어요', artist: '전시회에 걸 그림을 그려요', farmer: '전시회에 놓을 수확 바구니를 만들어요', composer: '전시회 축하 멜로디를 작곡해요', stargazer: '전시회 별자리 천체도를 만들어요', teacher: '전시회 반짝 3컷 그림책을 만들어요', hotelier: '전시회 손님이 쉬어 가는 객실을 꾸며요' } as Record<string, string>,
    doneLine: '광장이 알록달록 작품으로 가득해요! 다 같이 구경하고 박수쳐요!',
  },
] as const;

function pairKey(a: JobId, b: JobId): string {
  return [a, b].sort().join('|');
}

/** 별빛 축제 — 열 가게마다 하나씩 작품·멜로디·별자리·동화·호텔 객실을 모아 광장 별빛 무대에서 축제를 연다 */
const STAR_FESTIVAL_ACTIONS: Record<string, string> = {
  baker: '축제 간식을 만들어요',
  florist: '축제 꽃 장식을 만들어요',
  vet: '축제에 올 아기 동물을 돌봐요',
  fashion: '축제 무대 의상을 만들어요',
  farmer: '축제 수확 바구니를 만들어요',
  artist: '축제 배너 그림을 그려요',
  composer: '축제 피날레 멜로디를 작곡해요',
  stargazer: '축제 별빛 별자리를 찾아요',
  teacher: '축제 3컷 동화책을 만들어요',
  hotelier: '축제 손님을 위한 별빛 객실을 꾸며요',
};

export const STAR_FESTIVAL = {
  title: '마을 별빛 축제',
  templateId: 'festival-starlight-10',
  icon: 'stars',
  summary: '열 가게의 멋진 작품과 멜로디, 별자리, 동화, 호텔 객실을 모아 광장 별빛 무대에서 축제를 열어요!',
  finale: '광장 별빛 무대에 모여 다 함께 마을 별빛 축제를 축하해요!',
  doneLine: '광장 별빛 무대에 별이 쏟아져요! 노래와 웃음이 가득한 별빛 축제를 다 같이 즐겨요!',
  reward: { coins: 160, xp: 100 },
} as const;

function buildStarFestivalEvent(
  data: GameData,
  open: JobId[],
  unlocked: GuestDef[],
  seq: number,
  eventId: string,
): ActiveVillageEvent | null {
  const day = data.village.day;
  const shopJobs = open.filter(isWorkKindJob);
  if (shopJobs.length === 0) return null;
  const steps: EventStep[] = shopJobs.map((job) => ({
    jobId: job,
    instruction: `${SHOP_SHORT[job] ?? '가게'}에서 ${STAR_FESTIVAL_ACTIONS[job] ?? KIND_ACTION[job] ?? '작품을 만들어요'}`,
    acceptKind: job,
    done: false,
  }));
  steps.push({ jobId: null, instruction: STAR_FESTIVAL.finale, acceptKind: null, done: false });
  const guest = findUnlockedGuestForKind(unlocked, shopJobs[0], seq);
  return {
    eventId,
    templateId: STAR_FESTIVAL.templateId,
    scope: 'main',
    kind: 'relay',
    title: STAR_FESTIVAL.title,
    summary: STAR_FESTIVAL.summary,
    icon: STAR_FESTIVAL.icon,
    steps,
    step: 0,
    status: 'available',
    giverJobId: shopJobs[0],
    guestId: guest?.id ?? null,
    createdDay: day,
    reward: { ...STAR_FESTIVAL.reward },
    doneLine: STAR_FESTIVAL.doneLine,
    seq,
  };
}

function findUnlockedGuestForKind(unlocked: GuestDef[], kind: WorkKind, seq: number): GuestDef | null {
  const pool = unlocked.filter((g) => g.likesKind === kind);
  if (pool.length === 0) return null;
  return pool[Math.abs(seq) % pool.length];
}

/** 오늘의 메인 이벤트 1건 — 열린 가게 수(1 / 2 / 3~4)에 맞춰 자동 구성 */
export function buildMainEvent(data: GameData, state: VillageEventsState, seq: number, _now = Date.now()): ActiveVillageEvent | null {
  const open = openShopJobsOf(data);
  const day = data.village.day;
  const eventId = `ev-s${data.village.slotId}-d${day}-${seq}`;
  const unlocked = unlockedGuestsOf(state);

  if (open.length === 1) {
    const job = open[0];
    if (!isWorkKindJob(job)) return null;
    const guest = findUnlockedGuestForKind(unlocked, job, seq);
    // 손님 의뢰와 친구 방문을 번갈아 — 손님 후보가 없으면 친구 방문
    const useVisit = !guest || seq % 2 === 1;
    const tpl = useVisit ? SOLO_VISIT_TEMPLATES[job] : SOLO_GUEST_TEMPLATES[job];
    return {
      eventId,
      templateId: tpl.templateId,
      scope: 'main',
      kind: 'solo',
      title: tpl.title,
      summary: tpl.summary,
      icon: useVisit ? 'heart' : KIND_ICON[job],
      steps: [{ jobId: job, instruction: tpl.instruction, acceptKind: job, done: false }],
      step: 0,
      status: 'available',
      giverJobId: job,
      guestId: useVisit ? null : guest?.id ?? null,
      createdDay: day,
      reward: { coins: 30, xp: 20 },
      seq,
    };
  }

  if (open.length === 2) {
    const [a, b] = open;
    if (!isWorkKindJob(a) || !isWorkKindJob(b)) return null;
    const tpl = DUO_TEMPLATES[pairKey(a, b)] ?? {
      templateId: `duo-${a}-${b}`,
      title: `${SHOP_SHORT[a] ?? '가게'}${josa(SHOP_SHORT[a] ?? '가게', '과/와')} ${SHOP_SHORT[b] ?? '가게'}의 두 가게 합동 선물`,
      summary: '두 가게의 작품을 모아 특별한 선물을 만들어요!',
    };
    const leadKind = isWorkKindJob(a) ? a : b;
    const guest = findUnlockedGuestForKind(unlocked, leadKind, seq);
    const first = open[0];
    const second = open[1];
    return {
      eventId,
      templateId: tpl.templateId,
      scope: 'main',
      kind: 'duo',
      title: tpl.title,
      summary: tpl.summary,
      icon: 'gift',
      steps: [
        { jobId: first, instruction: `${SHOP_SHORT[first] ?? '첫 가게'}에서 ${KIND_ACTION[first] ?? '작품을 만들어요'}`, acceptKind: isWorkKindJob(first) ? first : null, done: false },
        { jobId: second, instruction: `${SHOP_SHORT[second] ?? '둘째 가게'}에서 ${KIND_ACTION[second] ?? '작품을 만들어요'}`, acceptKind: isWorkKindJob(second) ? second : null, done: false },
      ],
      step: 0,
      status: 'available',
      giverJobId: first,
      guestId: guest?.id ?? null,
      createdDay: day,
      reward: { coins: 55, xp: 35 },
      seq,
    };
  }

  // 신규 직업 ① 별지기: 여덟 가게가 모두 모이면 — 대형 릴레이 '마을 별빛 축제' + 광장 별빛 무대 축하
  if (open.length >= STAR_FESTIVAL_MIN_SHOPS) {
    return buildStarFestivalEvent(data, open, unlocked, seq, eventId);
  }

  // 3~6개 가게: 릴레이 — 참여 가능한(열린) 가게만으로 자동 구성한다 (안 연 가게 때문에 막히지 않음)
  const theme = RELAY_THEMES[Math.abs(seq + day) % RELAY_THEMES.length];
  const shopJobs = open.slice(0, Math.max(1, open.length - 1)).filter(isWorkKindJob);
  const steps: EventStep[] = shopJobs.map((job) => ({
    jobId: job,
    instruction: `${SHOP_SHORT[job] ?? '가게'}에서 ${theme.actions[job] ?? KIND_ACTION[job] ?? '작품을 만들어요'}`,
    acceptKind: job,
    done: false,
  }));
  // 열린 가게가 모두 작품 종류가 아니면(방어) 최소 1개 가게 단계로
  if (steps.length === 0) {
    const job = open[0];
    steps.push({ jobId: job, instruction: theme.actions[job] ?? '가게에서 작품을 만들어요', acceptKind: isWorkKindJob(job) ? job : null, done: false });
  }
  steps.push({ jobId: null, instruction: theme.finale, acceptKind: null, done: false });
  const guest = shopJobs[0] ? findUnlockedGuestForKind(unlocked, shopJobs[0], seq) : null;
  return {
    eventId,
    templateId: `relay-${theme.key}-${open.length}`,
    scope: 'main',
    kind: 'relay',
    title: theme.title,
    summary: theme.summary,
    icon: theme.icon,
    steps,
    step: 0,
    status: 'available',
    giverJobId: steps.find((x) => x.jobId)?.jobId ?? null,
    guestId: guest?.id ?? null,
    createdDay: day,
    reward: { coins: 75, xp: 45 },
    doneLine: theme.doneLine,
    seq,
  };
}

/** 취향 손님 한 명이 어떤 진열 작품·가구 분위기에 끌려 왔는지 */
export function eventAttractionLine(data: GameData, guest: GuestDef, building: Building | undefined): string {
  const works = data.works;
  if (building) {
    const shown = (building.displayedWorkIds ?? [])
      .map((id) => works.find((w) => w.id === id))
      .filter((w): w is Work => !!w && w.jobId === guest.likesKind);
    if (shown.length > 0) {
      const title = shown[0].title?.trim() || guest.likesLabel;
      return `진열대에 놓인 「${title}」${josa(title, '을/를')} 보고 찾아왔어요!`;
    }
  }
  const plaza = (data.village.plazaDisplay ?? [])
    .map((id) => works.find((w) => w.id === id))
    .filter((w): w is Work => !!w && w.jobId === guest.likesKind);
  if (plaza.length > 0) {
    const title = plaza[0].title?.trim() || guest.likesLabel;
    return `광장에 전시된 「${title}」${josa(title, '을/를')} 보고 찾아왔어요!`;
  }
  if (building) {
    const ps = data.placements.filter((p) => p.buildingId === building.id && p.itemId && p.surfaceId === 'floor');
    const sorted = [...ps].sort((a, b) => b.y - a.y || b.x - a.x);
    const item = sorted[0]?.itemId ? ITEM_BY_ID[sorted[0].itemId] : null;
    if (item) return `${item.name}${josa(item.name, '이/가')} 놓인 아늑한 분위기에 끌렸어요!`;
  }
  return guestTasteLine(guest, JOB_BY_ID[guest.likesKind]?.name);
}

/** 깜짝 손님 이벤트 1건 — 취향 손님이 그 손님이 좋아하는 가게(열렸을 때)로 놀러 온다 */
export function buildSurpriseEvent(
  data: GameData,
  state: VillageEventsState,
  seq: number,
  opts: { guestId?: string; jobId?: JobId } = {},
  _now = Date.now(),
): ActiveVillageEvent | null {
  const open = openShopJobsOf(data);
  if (open.length === 0) return null;
  const unlocked = unlockedGuestsOf(state);
  const activeGuestIds = new Set(state.events.filter((e) => e.status === 'active').map((e) => e.guestId).filter(Boolean) as string[]);

  let guest: GuestDef | null = null;
  if (opts.guestId) {
    const wanted = guestDefOf(opts.guestId);
    if (wanted && state.unlockedGuestIds?.includes(wanted.id)) guest = wanted;
    else if (wanted && !state.unlockedGuestIds) guest = wanted;
  }
  if (!guest) {
    const fresh = unlocked.filter((g) => !activeGuestIds.has(g.id));
    const pool = fresh.length > 0 ? fresh : unlocked;
    guest = pool[Math.abs(seq) % Math.max(1, pool.length)] ?? null;
  }
  if (!guest) return null;

  // 가게: 지정한 열린 가게 → 손님이 좋아하는 가게가 열려 있으면 그곳 → 열린 첫 가게
  let job: JobId | undefined = opts.jobId && open.includes(opts.jobId) ? opts.jobId : undefined;
  if (!job && open.includes(jobOfKind(guest.likesKind))) job = jobOfKind(guest.likesKind);
  if (!job) job = open[Math.abs(seq) % open.length];
  const building = data.buildings.find((b) => b.jobId === job);
  const shopName = shopNameOf(data, job);
  const attraction = eventAttractionLine(data, guest, building);
  const instruction = `「${shopName}」에서 ${job ? KIND_ACTION[job] ?? '작품을 만들어요' : '작품을 만들어요'} — 이미 만든 작품이 있어도 좋아요!`;

  return {
    eventId: `ev-s${data.village.slotId}-d${data.village.day}-${seq}`,
    templateId: `surprise-${guest.id}`,
    scope: 'surprise',
    kind: 'solo',
    title: `${guest.name} 손님이 「${shopName}」에 놀러 왔어요`,
    summary: attraction,
    icon: 'gift',
    steps: [{ jobId: job, instruction, acceptKind: job && isWorkKindJob(job) ? job : null, done: false }],
    step: 0,
    status: 'available',
    giverJobId: job,
    guestId: guest.id,
    createdDay: data.village.day,
    reward: { coins: 15, xp: 10 },
    doneLine: `${guest.name} 손님이 환하게 웃으며 고마워해요!`,
    seq,
  };
}

/**
 * v2.2 (Phase 1 · 축 6, D3-A 확정) — 구 자동 이벤트 정리만 한다. 새 자동 `!` 부탁은 만들지 않는다.
 *
 * 폐지된 동작: 건물을 지을 때·날짜가 바뀔 때 메인 1건 + 깜짝 손님 1~2건을 기계적으로 생성하던 것.
 * 새 이야기는 `domain/lifeStories.ts` 의 서사형 생활 사건(발단 → 동기 → 여운)만 쓴다.
 * 구 세이브에 이미 열려 있는 자동 이벤트(available/active/ready_to_report)는 그대로 두어 기존 방식으로 마무리할 수 있고,
 * 끝난 이벤트 이력만 오늘 것만 남기고 정리한다(시간 제한 없음).
 */
export function ensureVillageEvents(data: GameData, now = Date.now()): { data: GameData; changed: boolean } {
  const day = data.village.day;
  const st = eventsStateOf(data.village);
  if (st.events.length === 0) return { data, changed: false };
  // 열려 있는 부탁(미수락·진행중·보고대기)은 모두 유지하고, 오늘 만든/끝낸 기록만 함께 남긴다
  const events = st.events.filter((e) => (e && (isOpenQuest(e) || e.createdDay === day || e.doneDay === day) ? true : false));
  if (events.length === st.events.length) return { data, changed: false };
  const active = events.filter((e) => isOpenQuest(e));
  const history = events.filter((e) => !isOpenQuest(e)).slice(-HISTORY_KEEP);
  const nextState: VillageEventsState = { ...st, events: [...active, ...history] };
  return { data: touchVillage(data, { ...data.village, villageEvents: nextState }, now), changed: true };
}

/**
 * v2.2에서 폐지된 구 자동 생성기(호환용으로만 남김).
 *  · 하루가 바뀌면: 메인 1건 + 깜짝 손님 1~2건을 새로 만든다.
 *  · 같은 날 새 가게가 열리면: 깜짝 손님을 한 건만 더 채운다.
 *  · 이제 앱의 어떤 경로도 이 함수를 부르지 않는다 — 구 자동 이벤트 흐름을 검증하는 호환 테스트만 쓴다.
 */
export function ensureVillageEventsLegacy(data: GameData, now = Date.now()): { data: GameData; changed: boolean } {
  const open = openShopJobsOf(data);
  if (open.length === 0) return { data, changed: false };
  const day = data.village.day;
  const st = eventsStateOf(data.village);
  const shopSig = open.join(',');

  let changed = false;
  // 열려 있는 부탁(미수락·진행중·보고대기)은 모두 유지하고, 오늘 만든/끝낸 기록만 함께 남긴다
  let events = st.events.filter((e) => (e && (isOpenQuest(e) || e.createdDay === day || e.doneDay === day) ? true : false));
  // 활성 이벤트가 없는데 같은 날 이미 구성한 기록만 남은 경우(건너뜀 포함)는 그대로 둔다
  if (events.length !== st.events.length) changed = true;
  // 어제까지 아직 수락하지 않은 '깜짝 손님'은 오늘 새 손님으로 교체한다 (메인·수락한 부탁은 그대로 유지 — 시간 제한 없음)
  if (st.generatedDay !== day) {
    const swapped = events.map((e) =>
      e.status === 'available' && e.scope === 'surprise' && e.createdDay < day ? ({ ...e, status: 'skipped' as const, doneAt: now } as ActiveVillageEvent) : e,
    );
    if (swapped.some((e, i) => e !== events[i])) {
      events = swapped;
      changed = true;
    }
  }
  let seq = st.seq ?? 0;
  let generatedDay = st.generatedDay;
  let stateShopSig = st.shopSig;
  let mainDoneDay = st.mainDoneDay;
  const skippedDay = st.skippedDay;

  const newDay = generatedDay !== day;
  const newShops = stateShopSig !== shopSig;
  if (newDay) mainDoneDay = undefined;

  if (skippedDay !== day && (newDay || newShops)) {
    let working: VillageEventsState = { ...st, events, seq, unlockedGuestIds: st.unlockedGuestIds };

    // 신규 직업 ① 별지기: 여덟 가게가 모두 모이면, 아직 손대지 않은(fresh) 메인 소식은 「마을 별빛 축제」로 바뀐다
    // (진행 중이던 메인 소식을 이미 시작했다면 그대로 두고, 다음 메인 소식이 별빛 축제가 된다)
    const openMain = events.find((e) => e.status === 'available' && e.scope === 'main');
    if (open.length >= STAR_FESTIVAL_MIN_SHOPS && openMain && !isStarFestivalEvent(openMain) && (openMain.step ?? 0) === 0) {
      events = events.map((e) => (e === openMain ? ({ ...e, status: 'skipped' as const, doneAt: now } as ActiveVillageEvent) : e));
      working = { ...working, events };
      changed = true;
    }
    const starFestivalPending = open.length >= STAR_FESTIVAL_MIN_SHOPS && !events.some((e) => isStarFestivalEvent(e) && e.status !== 'skipped');

    // 1) 메인 이벤트 1건 — 오늘 이미 완료(mainDoneDay === day)했으면 만들지 않는다 (여덟 가게의 별빛 축제는 예외)
    if (!events.some((e) => isOpenQuest(e) && e.scope === 'main') && (mainDoneDay !== day || starFestivalPending)) {
      const ev = buildMainEvent(data, working, seq, now);
      if (ev) {
        events = [...events, ev];
        working = { ...working, events };
        seq += 1;
        changed = true;
      }
    }

    // 2) 깜짝 손님 1~2건
    let activeSur = events.filter((e) => isOpenQuest(e) && e.scope === 'surprise');
    const target = newDay ? Math.min(MAX_SURPRISE_EVENTS, Math.max(1, unlockedGuestsOf(working).length >= 2 ? 2 : 1)) : MAX_SURPRISE_EVENTS;
    let guard = 0;
    let added = 0;
    while (activeSur.length < target && guard < 4) {
      guard += 1;
      const ev = buildSurpriseEvent(data, working, seq, newShops && !newDay ? { jobId: open[open.length - 1] } : {}, now);
      if (!ev) break;
      events = [...events, ev];
      working = { ...working, events };
      activeSur = [...activeSur, ev];
      seq += 1;
      added += 1;
      changed = true;
      if (!newDay) break; // 같은 날 새 가게가 열렸을 때는 한 건만 더
    }

    generatedDay = day;
    stateShopSig = shopSig;
    changed = true;
    void added;
  }

  if (!changed && generatedDay === st.generatedDay && stateShopSig === st.shopSig && mainDoneDay === st.mainDoneDay && seq === st.seq) {
    return { data, changed: false };
  }
  // 이력은 최근 것만 남긴다 (열려 있는 부탁은 모두 유지)
  const active = events.filter((e) => isOpenQuest(e));
  const history = events.filter((e) => !isOpenQuest(e)).slice(-HISTORY_KEEP);
  const nextState: VillageEventsState = {
    events: [...active, ...history],
    generatedDay,
    shopSig: stateShopSig,
    mainDoneDay,
    skippedDay,
    seq,
    unlockedGuestIds: st.unlockedGuestIds,
    rareItemsGiven: st.rareItemsGiven,
  };
  const next: GameData = touchVillage(data, { ...data.village, villageEvents: nextState }, now);
  return { data: next, changed: true };
}

// ──────────────────────────────────────────────────────────
// 이벤트 진행 · 완료 보상 · 단골 도장
// ──────────────────────────────────────────────────────────

export interface EventCompletion {
  eventId: string;
  templateId: string;
  scope: 'main' | 'surprise';
  kind: 'solo' | 'duo' | 'relay';
  title: string;
  icon: string;
  /** 이 이벤트의 첫 가게 직업 — 축하 카드에 그 가게 동료 크루를 함께 보여 준다 */
  heroJobId?: JobId | null;
  doneLine: string;
  rewardCoins: number;
  rewardXp: number;
  guestId?: string | null;
  guestName?: string | null;
  guestStamps?: number;
  regularReached?: boolean;
  rareItemId?: string | null;
  rareItemName?: string | null;
  newFriendId?: string | null;
  newFriendName?: string | null;
  /** v3 5단계: 이 완료로 마을 성장 단계가 오르면 새 단계(1~4) */
  growthLevel?: number;
  /** v3.0: 구 자동 릴레이(생일 파티·전시회·별빛 축제) 호환으로 만들어진 한 컷 id */
  tableauId?: string | null;
}

export interface GuestStampResult {
  data: GameData;
  stamp: GuestStamp;
  regularReached: boolean;
  rareItemId?: string | null;
  rareItemName?: string | null;
  newFriendId?: string | null;
  newFriendName?: string | null;
}

/** 손님에게 단골 도장을 하나 찍는다 — 3회가 되면 희귀 가구 선물 + 새 친구 소개 */
export function applyGuestStamp(
  data: GameData,
  guestId: string,
  info: { workTitle?: string | null; workKind?: WorkKind | null; workId?: string | null } = {},
  now = Date.now(),
): GuestStampResult {
  const guest = guestDefOf(guestId);
  const village = data.village;
  const stampsMap = { ...(village.guestStamps ?? {}) };
  const prev: GuestStamp = stampsMap[guestId] ?? { stamps: 0, visits: 0 };
  const stamp: GuestStamp = {
    ...prev,
    stamps: Math.min(REGULAR_STAMP_GOAL, (prev.stamps ?? 0) + 1),
    visits: (prev.visits ?? 0) + 1,
    lastWorkTitle: info.workTitle ?? prev.lastWorkTitle ?? null,
    lastWorkKind: info.workKind ?? prev.lastWorkKind ?? null,
    lastWorkId: info.workId ?? prev.lastWorkId ?? null,
    regular: prev.regular,
  };
  let itemUnlocks = data.itemUnlocks;
  let newFriendId: string | null = null;
  let rareItemId: string | null = null;
  const st = eventsStateOf(village);
  const rareItemsGiven = [...(st.rareItemsGiven ?? [])];
  const unlockedGuestIds = [...(st.unlockedGuestIds ?? STARTER_GUEST_IDS)];
  let regularReached = false;

  if (stamp.stamps >= REGULAR_STAMP_GOAL && !prev.regular) {
    regularReached = true;
    stamp.regular = true;
    // 1) 희귀 소품·가구 선물 — 아직 안 열린 희귀 후보 하나를 reward 로 열어 준다
    for (const itemId of RARE_GIFT_ITEM_IDS) {
      if (!ITEM_BY_ID[itemId]) continue;
      if (itemUnlocks.some((u) => u.itemId === itemId) || rareItemsGiven.includes(itemId)) continue;
      rareItemId = itemId;
      rareItemsGiven.push(itemId);
      itemUnlocks = [
        ...itemUnlocks,
        { id: `u-s${data.slot.slotId}-${itemId}-reward`, villageId: village.id, itemId, unlockedAt: now, source: 'reward' as const },
      ];
      break;
    }
    // 2) 새 친구 소개 — 손님이 추천한 친구(없으면 다음 잠긴 손님)
    const candidates = [guest?.introduces, ...GUEST_POOL.map((g) => g.id)].filter((id): id is string => !!id && !!guestDefOf(id));
    for (const id of candidates) {
      if (unlockedGuestIds.includes(id)) continue;
      newFriendId = id;
      unlockedGuestIds.push(id);
      break;
    }
    stamp.introducedGuestId = newFriendId;
  }
  stampsMap[guestId] = stamp;

  const nextState: VillageEventsState = {
    ...st,
    unlockedGuestIds,
    rareItemsGiven,
  };
  const next: GameData = {
    ...data,
    village: { ...village, guestStamps: stampsMap, villageEvents: nextState, updatedAt: now },
    itemUnlocks,
  };
  return {
    data: next,
    stamp,
    regularReached,
    rareItemId,
    rareItemName: rareItemId ? ITEM_BY_ID[rareItemId]?.name ?? null : null,
    newFriendId,
    newFriendName: newFriendId ? guestDefOf(newFriendId)?.name ?? null : null,
  };
}

function finishEvent(
  data: GameData,
  event: ActiveVillageEvent,
  allEvents: ActiveVillageEvent[],
  now: number,
): { data: GameData; completion: EventCompletion } {
  let working = data;
  const village = working.village;
  const reward = event.reward ?? { coins: 0, xp: 0 };
  const coinsAfter = Math.max(0, Math.round(village.coins + (reward.coins || 0)));
  // 경험치는 첫 가게 단계의 직업에 들어간다 (없으면 열린 첫 가게)
  const xpJob = event.steps.find((s) => s.jobId)?.jobId ?? openShopJobsOf(working)[0] ?? null;
  const jobProgress = xpJob
    ? working.jobProgress.map((jp) =>
        jp.jobId === xpJob ? { ...jp, xp: jp.xp + (reward.xp || 0), level: levelFor(jp.xp + (reward.xp || 0)) } : jp,
      )
    : working.jobProgress;

  const st = eventsStateOf(village);
  const completedStages = event.steps.filter((s) => s.done);
  const lastStage = [...completedStages].reverse().find((s) => s.workTitle || s.workId);
  let completion: EventCompletion = {
    eventId: event.eventId,
    templateId: event.templateId,
    scope: event.scope,
    kind: event.kind,
    title: event.title,
    icon: event.icon,
    heroJobId: event.steps.find((s) => s.jobId)?.jobId ?? openShopJobsOf(data)[0] ?? null,
    doneLine: event.doneLine || '다 같이 신나게 축하해요!',
    rewardCoins: reward.coins || 0,
    rewardXp: reward.xp || 0,
    guestId: event.guestId ?? null,
  };

  const doneEvents = allEvents.map((e) => (e.eventId === event.eventId ? { ...event, status: 'done' as const, doneAt: now, doneDay: village.day } : e));
  const nextState: VillageEventsState = {
    ...st,
    events: doneEvents,
    mainDoneDay: event.scope === 'main' ? village.day : st.mainDoneDay,
  };
  working = {
    ...working,
    village: {
      ...village,
      coins: coinsAfter,
      completedEvents: [...(village.completedEvents ?? []), event.eventId].slice(-HISTORY_KEEP),
      villageEvents: nextState,
      updatedAt: now,
    },
    jobProgress,
  };

  // v3.0 (호환) — 구 자동 릴레이(미나의 생일 파티·알록 전시회) · 별빛 축제 완료도 같은 파이프라인으로
  // 실제 광장 연출 + 한 컷을 만든다. 참여 가게는 단계를 마친 가게만.
  if (event.kind === 'relay') {
    const doneKinds = Array.from(
      new Set(
        event.steps
          .filter((s) => s.done && s.jobId && isWorkKind(s.jobId))
          .map((s) => s.acceptKind ?? (s.jobId as WorkKind))
          .filter(isWorkKind),
      ),
    );
    const legacy = saveLegacyRelayTableau(
      working,
      {
        eventTemplateId: event.templateId,
        title: event.title,
        doneLine: completion.doneLine,
        participantJobIds: doneKinds,
      },
      now,
    );
    if (legacy.tableau) {
      working = legacy.data;
      completion = { ...completion, tableauId: legacy.tableau.id };
    }
  }

  if (event.guestId) {
    const guest = guestDefOf(event.guestId);
    const res = applyGuestStamp(
      working,
      event.guestId,
      {
        workTitle: lastStage?.workTitle ?? null,
        workKind: lastStage?.acceptKind ?? null,
        workId: lastStage?.workId ?? null,
      },
      now,
    );
    working = res.data;
    completion = {
      ...completion,
      guestName: guest?.name ?? null,
      guestStamps: res.stamp.stamps,
      regularReached: res.regularReached,
      rareItemId: res.rareItemId ?? null,
      rareItemName: res.rareItemName ?? null,
      newFriendId: res.newFriendId ?? null,
      newFriendName: res.newFriendName ?? null,
    };
  }
  // v3 5단계: 이벤트 기념 카드 → 단골 달성 카드 → 마을 성장 동기화(단계가 오르면 성장 카드까지) 순서로 추억첩에 남긴다
  let withMemory = recordEventMemory(
    working,
    {
      title: event.title,
      templateId: event.templateId,
      jobId: completion.heroJobId ?? null,
      doneLine: completion.doneLine,
      guestId: completion.guestId ?? null,
      guestName: completion.guestName ?? null,
      workId: lastStage?.workId ?? null,
      workTitle: lastStage?.workTitle ?? null,
      ...(completion.tableauId ? { tableauId: completion.tableauId, seriesId: null } : {}),
    },
    now,
  );
  if (completion.regularReached && completion.guestId) {
    withMemory = recordRegularMemory(withMemory, completion.guestId, now);
  }
  const grown = syncVillageGrowth(withMemory, now);
  working = grown.data;
  if (grown.leveledUp) completion = { ...completion, growthLevel: grown.toLevel };
  return { data: working, completion };
}

export interface AdvanceResult {
  data: GameData;
  ok: boolean;
  reason?: 'no_event' | 'not_active' | 'no_work' | 'wrong_kind' | 'finale' | 'done' | 'not_accepted' | 'not_ready';
  completion?: EventCompletion;
  /** 라운드9: 이 작품으로 부탁을 모두 해결해 '보고 대기(ready_to_report)'가 되었는지 */
  readyToReport?: boolean;
}

/** 이 부탁을 수락한다 — available(건물 위 느낌표 !) → active('소식' 수첩에 등록) */
export function acceptEventQuest(data: GameData, eventId: string, now = Date.now()): AdvanceResult {
  const st = eventsStateOf(data.village);
  const event = st.events.find((e) => e.eventId === eventId);
  if (!event) return { data, ok: false, reason: 'no_event' };
  if (event.status === 'active' || event.status === 'ready_to_report') return { data, ok: true };
  if (event.status !== 'available') return { data, ok: false, reason: 'done' };
  const accepted: ActiveVillageEvent = { ...event, status: 'active', acceptedAt: now, giverJobId: event.giverJobId ?? giverJobOf(event) };
  const events = st.events.map((e) => (e.eventId === eventId ? accepted : e));
  const next: GameData = {
    ...data,
    village: { ...data.village, villageEvents: { ...st, events }, updatedAt: now },
  };
  return { data: next, ok: true };
}

/** 한 단계를 완료 처리하고 다음 단계로 — 남은 단계가 없거나 마지막이 광장 파티면 '보고 대기'가 된다 */
function completeStep(
  data: GameData,
  eventId: string,
  mark: { workId?: string | null; workTitle?: string | null },
  now: number,
): AdvanceResult {
  const st = eventsStateOf(data.village);
  const event = st.events.find((e) => e.eventId === eventId);
  if (!event) return { data, ok: false, reason: 'no_event' };
  if (event.status === 'done' || event.status === 'skipped') return { data, ok: false, reason: 'done' };
  if (event.status === 'available') return { data, ok: false, reason: 'not_accepted' };
  if (event.status === 'ready_to_report') return { data, ok: false, reason: 'done' };
  const stepIndex = event.step;
  const step = currentStepOf(event);
  if (!step) return { data, ok: false, reason: 'done' };
  if (step.jobId === null) return { data, ok: false, reason: 'finale' };

  const steps = event.steps.map((s, i) =>
    i === stepIndex ? { ...s, done: true, workId: mark.workId ?? null, workTitle: mark.workTitle ?? null, doneAt: now } : s,
  );
  const nextStep = stepIndex + 1;
  // 남은 단계가 광장 파티(finale)뿐이거나 더 없으면 — 모든 가게 작업을 마쳤으니 보고 대기!
  const remainingShopSteps = steps.slice(nextStep).filter((s) => s.jobId !== null).length;
  const allShopDone = steps.every((s) => s.jobId === null || s.done);
  const ready = allShopDone || remainingShopSteps === 0;
  const baseEvent: ActiveVillageEvent = ready
    ? {
        ...event,
        steps,
        step: Math.max(nextStep, steps.findIndex((s) => s.jobId === null)),
        status: 'ready_to_report',
        readyAt: now,
        giverJobId: event.giverJobId ?? giverJobOf(event),
      }
    : { ...event, steps, step: nextStep };
  const events = st.events.map((e) => (e.eventId === eventId ? baseEvent : e));
  const next: GameData = {
    ...data,
    village: { ...data.village, villageEvents: { ...st, events }, updatedAt: now },
  };
  return { data: next, ok: true, readyToReport: ready };
}

/**
 * 미니게임(주문·자유 창작)으로 만든 작품 하나가 수락한 부탁의 현재 단계와 맞으면 그 부탁 하나만 진행한다.
 * 라운드9: 작품 1개당 부탁 1건씩 — 여러 부탁이 한꺼번에 완료되지 않는다.
 * 모든 가게 단계를 해결하면 ready_to_report(보고 대기)가 되고, 보상은 의뢰한 가게의 크루에게 보고할 때 받는다.
 */
export function advanceEventsForWork(
  data: GameData,
  work: { id: string; title: string; jobId: JobId },
  now = Date.now(),
): { data: GameData; completions: EventCompletion[]; readyEventId?: string } {
  const completions: EventCompletion[] = [];
  if (!data.village.villageEvents) return { data, completions };
  const accepted = inProgressQuestsOf(data);
  const target = [...accepted]
    .sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'main' ? -1 : 1))
    .find((e) => {
      const step = currentStepOf(e);
      return !!step && step.jobId === work.jobId && step.acceptKind === work.jobId;
    });
  if (!target) return { data, completions };
  const res = completeStep(data, target.eventId, { workId: work.id, workTitle: work.title }, now);
  if (!res.ok) return { data, completions };
  return { data: res.data, completions, ...(res.readyToReport ? { readyEventId: target.eventId } : {}) };
}

/**
 * 이미 만든 작품을 전달해 부탁 단계를 해결한다.
 * 아직 수락 전(available)이면 전달과 함께 수락한 것으로 보고 진행한다.
 */
export function joinEventWithWork(data: GameData, eventId: string, workId: string, now = Date.now()): AdvanceResult {
  const ev = eventsStateOf(data.village).events.find((e) => e.eventId === eventId);
  if (!ev) return { data, ok: false, reason: 'no_event' };
  if (ev.status === 'done' || ev.status === 'skipped') return { data, ok: false, reason: 'done' };
  if (ev.status === 'ready_to_report') {
    const cur = currentStepOf(ev);
    return { data, ok: false, reason: cur && cur.jobId === null ? 'finale' : 'done' };
  }
  let working = data;
  let event = ev;
  if (event.status === 'available') {
    const acc = acceptEventQuest(data, eventId, now);
    if (!acc.ok) return acc;
    working = acc.data;
    event = eventsStateOf(working.village).events.find((e) => e.eventId === eventId)!;
  }
  const step = currentStepOf(event);
  if (!step) return { data: working, ok: false, reason: 'done' };
  if (step.jobId === null) return { data: working, ok: false, reason: 'finale' };
  const work = working.works.find((w) => w.id === workId);
  if (!work) return { data: working, ok: false, reason: 'no_work' };
  const kindOk = (step.acceptKind ? work.jobId === step.acceptKind : work.jobId === step.jobId) && (work.payload as { kind?: string })?.kind === work.jobId;
  if (!kindOk) return { data: working, ok: false, reason: 'wrong_kind' };
  return completeStep(working, eventId, { workId: work.id, workTitle: work.title }, now);
}

/**
 * 라운드9: 의뢰한 가게의 크루에게 보고(완료) — 보고 대기(ready_to_report)인 부탁을 마치고 보상·단골 도장·추억을 받는다.
 * (광장 파티 단계가 남아 있으면 그 단계도 함께 마친다)
 */
export function reportEventQuest(data: GameData, eventId: string, now = Date.now()): AdvanceResult {
  const st = eventsStateOf(data.village);
  const event = st.events.find((e) => e.eventId === eventId);
  if (!event) return { data, ok: false, reason: 'no_event' };
  if (event.status === 'done' || event.status === 'skipped') return { data, ok: false, reason: 'done' };
  if (event.status === 'available' || event.status === 'active') {
    const cur = currentStepOf(event);
    const allShopDone = event.steps.every((s) => s.jobId === null || s.done);
    // 예전 세이브 호환: 가게 단계는 다 했는데 아직 active 로 남아 있거나, 광장 파티 단계를 직접 마무리하는 경우
    if (!(allShopDone || (cur && cur.jobId === null))) return { data, ok: false, reason: 'not_ready' };
  }
  const steps = event.steps.map((s, i) => (s.jobId === null && !s.done ? { ...s, done: true, doneAt: now } : i === event.step && !s.done ? { ...s, done: true, doneAt: now } : s));
  const baseEvent: ActiveVillageEvent = { ...event, steps, step: steps.length, status: 'ready_to_report' };
  const finished = finishEvent(data, baseEvent, st.events, now);
  return { data: finished.data, ok: true, completion: finished.completion, readyToReport: true };
}

/** 광장 파티(finale) — 마지막 단계가 광장 파티인 이벤트를 다 함께 축하하며 마무리한다 */
export function completeFinaleEvent(data: GameData, eventId: string, now = Date.now()): AdvanceResult {
  const st = eventsStateOf(data.village);
  const event = st.events.find((e) => e.eventId === eventId);
  if (!event) return { data, ok: false, reason: 'no_event' };
  if (event.status === 'done' || event.status === 'skipped') return { data, ok: false, reason: 'done' };
  const stepIndex = event.step;
  const step = currentStepOf(event);
  if (!step || step.jobId !== null) return { data, ok: false, reason: 'wrong_kind' };
  if (event.status === 'available') return { data, ok: false, reason: 'not_accepted' };
  const steps = event.steps.map((s, i) => (i === stepIndex ? { ...s, done: true, doneAt: now } : s));
  const baseEvent: ActiveVillageEvent = { ...event, steps, step: stepIndex + 1, status: 'ready_to_report' };
  const finished = finishEvent(data, baseEvent, st.events, now);
  return { data: finished.data, ok: true, completion: finished.completion };
}

/** 오늘의 이벤트 건너뛰기 — 아직 하지 않은 부탁(미수락·진행중)은 오늘 쉬어 가고, 내일 다시 새 소식이 온다. 보고 대기 부탁은 남긴다 */
export function skipTodayEvents(data: GameData, now = Date.now()): { data: GameData; skipped: number } {
  const st = eventsStateOf(data.village);
  let skipped = 0;
  const events = st.events.map((e) => {
    if (e.status !== 'available' && e.status !== 'active') return e;
    skipped += 1;
    return { ...e, status: 'skipped' as const, doneAt: now, doneDay: data.village.day };
  });
  if (skipped === 0) return { data, skipped: 0 };
  const nextState: VillageEventsState = { ...st, events, skippedDay: data.village.day, mainDoneDay: data.village.day };
  return { data: touchVillage(data, { ...data.village, villageEvents: nextState }, now), skipped };
}

/** 건너뛴 오늘의 이벤트를 다시 소식 받기 — 오늘 만든 이벤트를 새로 구성한다 */
export function restartTodayEvents(data: GameData, now = Date.now()): { data: GameData; changed: boolean } {
  const st = eventsStateOf(data.village);
  const events = st.events.filter((e) => isOpenQuest(e));
  const cleared: GameData = {
    ...data,
    village: {
      ...data.village,
      villageEvents: { ...st, events, skippedDay: undefined, mainDoneDay: undefined, generatedDay: undefined, shopSig: undefined },
    },
  };
  // 구 자동 이벤트 호환용 — ‘다시 소식 받기’는 예전 생성기로 오늘의 소식을 다시 만든다
  return ensureVillageEventsLegacy(cleared, now);
}

/** 손님 직접 초대하기 — 잠금 해제된 손님 하나를 골라 가게에 부른다 (깜짝 손님 최대 2건 유지) */
export function inviteGuestToday(
  data: GameData,
  opts: { guestId?: string; jobId?: JobId } = {},
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: 'no_shop' | 'no_guest' | 'guests_busy'; event?: ActiveVillageEvent } {
  const open = openShopJobsOf(data);
  if (open.length === 0) return { data, ok: false, reason: 'no_shop' };
  const st = eventsStateOf(data.village);
  const unlocked = unlockedGuestsOf(st);
  if (unlocked.length === 0) return { data, ok: false, reason: 'no_guest' };

  let working: GameData = data;
  let events = [...st.events];
  let seq = st.seq ?? 0;

  // 같은 손님이 이미 놀러 와 있으면 그 이벤트를 그대로 안내한다
  const already = events.find((e) => isOpenQuest(e) && e.scope === 'surprise' && e.guestId === opts.guestId);
  if (already) return { data, ok: true, event: already };

  const activeSur = events.filter((e) => isOpenQuest(e) && e.scope === 'surprise');
  // 최대 2건 — 넘치면 가장 오래된 아직 수락하지 않은 깜짝 손님을 오늘은 쉬게 한다
  if (activeSur.length >= MAX_SURPRISE_EVENTS) {
    const oldest = activeSur.find((e) => e.status === 'available');
    if (!oldest) return { data, ok: false, reason: 'guests_busy' };
    events = events.map((e) => (e.eventId === oldest.eventId ? { ...e, status: 'skipped' as const, doneAt: now, doneDay: data.village.day } : e));
  }
  const event = buildSurpriseEvent(working, { ...st, events, seq }, seq, { guestId: opts.guestId, jobId: opts.jobId }, now);
  if (!event) return { data, ok: false, reason: 'no_guest' };
  events = [...events, event];
  seq += 1;
  // 손님을 부른 가게가 아직 없는 맵이면 shopSig/생성일이 그대로라 ensure 가 다시 지우지 않는다
  const nextState: VillageEventsState = { ...st, events, seq };
  working = touchVillage(working, { ...working.village, villageEvents: nextState }, now);
  return { data: working, ok: true, event };
}

// ──────────────────────────────────────────────────────────
// 광장 전시 (plazaDisplay)
// ──────────────────────────────────────────────────────────

export function plazaDisplayIdsOf(village: Village | null | undefined): string[] {
  const raw = Array.isArray(village?.plazaDisplay) ? village!.plazaDisplay! : [];
  return Array.from(new Set(raw.filter((id) => typeof id === 'string'))).slice(0, MAX_PLAZA_DISPLAY);
}

/** 마을 광장에 실제로 전시 중인(지금도 있는) 작품 목록 — 없는 작품 참조는 안전하게 무시 */
export function plazaDisplayWorksOf(data: GameData): Work[] {
  const ids = plazaDisplayIdsOf(data.village);
  return ids.map((id) => data.works.find((w) => w.id === id)).filter((w): w is Work => !!w);
}

export function togglePlazaDisplay(
  data: GameData,
  workId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; on: boolean; count: number; reason?: 'no_work' | 'full' } {
  const work = data.works.find((w) => w.id === workId);
  if (!work) return { data, ok: false, on: false, count: plazaDisplayIdsOf(data.village).length, reason: 'no_work' };
  const cur = plazaDisplayIdsOf(data.village).filter((id) => data.works.some((w) => w.id === id));
  if (cur.includes(workId)) {
    const next = cur.filter((id) => id !== workId);
    return {
      data: touchVillage(data, { ...data.village, plazaDisplay: next }, now),
      ok: true,
      on: false,
      count: next.length,
    };
  }
  if (cur.length >= MAX_PLAZA_DISPLAY) {
    return { data, ok: false, on: false, count: cur.length, reason: 'full' };
  }
  const next = [...cur, workId];
  return {
    data: touchVillage(data, { ...data.village, plazaDisplay: next }, now),
    ok: true,
    on: true,
    count: next.length,
  };
}

// ──────────────────────────────────────────────────────────
// 옷 착용 (wornWorkId)
// ──────────────────────────────────────────────────────────

/** 주민이 입고 있는 부티크 옷 작품 — 삭제됐거나 옷이 아니면 null(기본 의상으로 보임) */
export function wornWorkOf(data: GameData, resident: Resident | null | undefined): Work | null {
  const id = resident?.wornWorkId;
  if (!id) return null;
  const work = data.works.find((w) => w.id === id);
  if (!work || work.jobId !== 'fashion') return null;
  if ((work.payload as { kind?: string })?.kind !== 'fashion') return null;
  return work;
}

export function wearingResidentsOf(data: GameData, workId: string): Resident[] {
  return data.residents.filter((r) => r.wornWorkId === workId);
}

/** 주민에게 옷을 입히거나 벗긴다 (workId = null 이면 기본 의상 복귀) */
export function wearWork(
  data: GameData,
  residentId: string,
  workId: string | null,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: 'no_resident' | 'no_work' | 'wrong_kind' } {
  const resident = data.residents.find((r) => r.id === residentId);
  if (!resident) return { data, ok: false, reason: 'no_resident' };
  let nextWorn: string | null = null;
  if (workId !== null) {
    const work = data.works.find((w) => w.id === workId);
    if (!work) return { data, ok: false, reason: 'no_work' };
    if (work.jobId !== 'fashion' || (work.payload as { kind?: string })?.kind !== 'fashion') {
      return { data, ok: false, reason: 'wrong_kind' };
    }
    nextWorn = workId;
  }
  const next: GameData = {
    ...data,
    residents: data.residents.map((r) => (r.id === residentId ? { ...r, wornWorkId: nextWorn } : r)),
  };
  return { data: touchVillage(next, data.village, now), ok: true };
}

/** 화면 동기화용 서명 — 착용 작품·수정 시각이 바뀌면 달라진다 */
export function wearSignatureOf(data: GameData): string {
  return data.residents
    .map((r) => {
      if (!r.wornWorkId) return `${r.id}:-`;
      const w = data.works.find((x) => x.id === r.wornWorkId);
      return `${r.id}:${r.wornWorkId}:${w?.updatedAt ?? 0}`;
    })
    .join('|');
}

// ──────────────────────────────────────────────────────────
// 손님 대사 · 마을 노출
// ──────────────────────────────────────────────────────────

export function guestLinesFor(data: GameData, guestId: string): string[] {
  const guest = guestDefOf(guestId);
  if (!guest) return [];
  const stamp = data.village.guestStamps?.[guestId];
  const lines: string[] = [];
  if (stamp && (stamp.stamps ?? 0) >= REGULAR_STAMP_GOAL) lines.push(guest.regularLine);
  if (stamp && stamp.lastWorkTitle) {
    lines.push(`지난번에 만들어 준 「${stamp.lastWorkTitle}」${josa(stamp.lastWorkTitle, '이/가')} ${guest.memoryTail}`);
  }
  lines.push(stamp && (stamp.visits ?? 0) > 0 ? `또 만나러 왔어! ${guest.greeting}` : guest.greeting);
  lines.push(`${guest.likesLabel}${josa(guest.likesLabel, '을/를')} 좋아하는 ${guest.name}${josa(guest.name, '이/가')} 왔어요!`);
  return lines;
}

export interface VillageGuestView {
  guestId: string;
  name: string;
  eventId: string;
  scope: 'main' | 'surprise';
  /** 이 손님을 끌어온 이벤트 한 줄 */
  line: string;
}

/** 마을 지도에 동시에 보이는 외부 손님 — 최대 MAX_VILLAGE_GUESTS(3명) */
export function guestsVisibleInVillage(data: GameData): VillageGuestView[] {
  const out: VillageGuestView[] = [];
  const seen = new Set<string>();
  const active = [...openQuestsOf(data)].sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'main' ? -1 : 1));
  for (const ev of active) {
    if (!ev.guestId) continue;
    const guest = guestDefOf(ev.guestId);
    if (!guest || seen.has(guest.id)) continue;
    seen.add(guest.id);
    out.push({ guestId: guest.id, name: guest.name, eventId: ev.eventId, scope: ev.scope, line: ev.summary });
    if (out.length >= MAX_VILLAGE_GUESTS) break;
  }
  return out;
}

/** 손님에게 보여 줄 단골 도장 현황 (보드·손님 카드용) */
export function guestStampOf(data: GameData, guestId: string): GuestStamp {
  return data.village.guestStamps?.[guestId] ?? { stamps: 0, visits: 0 };
}
