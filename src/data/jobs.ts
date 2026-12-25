import type { EngineId, JobId } from '../domain/types';

export interface JobDefinition {
  id: JobId;
  name: string;
  engine: EngineId;
  emoji: string;
  color: string;
  colorSoft: string;
  tagline: string;
  buildingName: string;
  firstJob: boolean;
  /** 1단계에서 실제로 플레이 가능한 직업 */
  playable: boolean;
  plotId: string;
  futureNote?: string;
  /** 빈 부지에 늘 보이는 작은 해금 조건 (v0.3) */
  unlockLabel: string;
  unlockDetail: string;
}

export const ENGINE_INFO: Record<EngineId, { name: string; how: string; emoji: string }> = {
  A: { name: '꾸미기·그리기', how: '골라서 그리고 꾸며요', emoji: '🖌️' },
  B: { name: '과정·타이밍 조립', how: '차근차근 만들고 때를 맞춰요', emoji: '⏱️' },
  C: { name: '단서·경로 퍼즐', how: '살펴보고 길을 찾아요', emoji: '🔍' },
  D: { name: '리듬·통합 세팅', how: '소리와 공간을 어울리게 짜요', emoji: '🎵' },
};

export const JOBS: JobDefinition[] = [
  {
    id: 'baker',
    name: '제빵사',
    engine: 'B',
    emoji: '🥐',
    color: '#ff9a76',
    colorSoft: '#ffe4d6',
    tagline: '빵과 쿠키를 맛있게 만들어요!',
    buildingName: '달콤 베이커리',
    firstJob: true,
    playable: true,
    plotId: 'p1',
    unlockLabel: '영업 중',
    unlockDetail: '지금 바로 운영해요!',
  },
  {
    id: 'florist',
    name: '플로리스트',
    engine: 'B',
    emoji: '🌷',
    color: '#ff86b3',
    colorSoft: '#ffe0ec',
    tagline: '꽃다발과 정원을 예쁘게 꾸며요!',
    buildingName: '꽃송이 꽃집',
    firstJob: true,
    playable: true,
    plotId: 'p2',
    unlockLabel: '영업 중',
    unlockDetail: '지금 바로 운영해요!',
  },
  {
    id: 'vet',
    name: '수의사',
    engine: 'C',
    emoji: '🐶',
    color: '#6ec6f5',
    colorSoft: '#dff2ff',
    tagline: '아픈 동물 친구를 돌봐 줘요!',
    buildingName: '몽글 동물병원',
    firstJob: true,
    playable: true,
    plotId: 'p3',
    unlockLabel: '영업 중',
    unlockDetail: '지금 바로 운영해요!',
  },
  {
    id: 'fashion',
    name: '패션디자이너',
    engine: 'A',
    emoji: '👗',
    color: '#b79cf5',
    colorSoft: '#ece4ff',
    tagline: '멋진 옷을 직접 디자인해요!',
    buildingName: '반짝 부티크',
    firstJob: true,
    playable: true,
    plotId: 'p4',
    unlockLabel: '영업 중',
    unlockDetail: '지금 바로 운영해요!',
  },
  {
    id: 'farmer',
    name: '농부',
    engine: 'B',
    emoji: '🌱',
    color: '#7fc96b',
    colorSoft: '#e2f6da',
    tagline: '텃밭에 씨앗을 심고 수확해요!',
    buildingName: '해님 텃밭',
    firstJob: false,
    playable: false,
    plotId: 'p5',
    futureNote: '2챕터에서 열려요',
    unlockLabel: 'Lv.5',
    unlockDetail: '제빵사 Lv.5를 달성하면 열려요 · 다음 업데이트',
  },
  {
    id: 'artist',
    name: '예술가',
    engine: 'A',
    emoji: '🎨',
    color: '#ffb347',
    colorSoft: '#ffeed4',
    tagline: '물감으로 캔버스에 멋진 그림을 그려요!',
    buildingName: '알록 화실',
    firstJob: false,
    playable: true,
    plotId: 'p6',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 예술가 가게를 지어요!',
  },
  {
    id: 'composer',
    name: '작곡가',
    engine: 'D',
    emoji: '🎼',
    color: '#8f8ff5',
    colorSoft: '#e7e7ff',
    tagline: '음표를 놓아 멜로디를 만들어요!',
    buildingName: '도레미 음악실',
    firstJob: false,
    playable: false,
    plotId: 'p7',
    futureNote: '3챕터에서 열려요',
    unlockLabel: '3챕터',
    unlockDetail: '3챕터가 열리면 만나요 · 다음 업데이트',
  },
  {
    id: 'firefighter',
    name: '소방관',
    engine: 'C',
    emoji: '🚒',
    color: '#ff7361',
    colorSoft: '#ffe2dd',
    tagline: '안전한 길을 찾아 도와줘요!',
    buildingName: '씩씩 소방서',
    firstJob: false,
    playable: false,
    plotId: 'p8',
    futureNote: '3챕터에서 열려요',
    unlockLabel: '3챕터',
    unlockDetail: '3챕터가 열리면 만나요 · 다음 업데이트',
  },
  {
    id: 'teacher',
    name: '교사',
    engine: 'C',
    emoji: '📚',
    color: '#f2b84b',
    colorSoft: '#fff1d2',
    tagline: '이야기와 교실을 멋지게 만들어요!',
    buildingName: '무지개 학교',
    firstJob: false,
    playable: false,
    plotId: 'p9',
    futureNote: '3챕터에서 열려요',
    unlockLabel: '3챕터',
    unlockDetail: '3챕터가 열리면 만나요 · 다음 업데이트',
  },
  {
    id: 'hotelier',
    name: '호텔리어',
    engine: 'D',
    emoji: '🏨',
    color: '#5fbfb3',
    colorSoft: '#daf5f1',
    tagline: '손님을 위한 멋진 공간을 꾸며요!',
    buildingName: '구름 호텔',
    firstJob: false,
    playable: false,
    plotId: 'p10',
    futureNote: '4챕터에서 열려요',
    unlockLabel: '4챕터',
    unlockDetail: '4챕터가 열리면 만나요 · 다음 업데이트',
  },
];

export const JOB_BY_ID: Record<JobId, JobDefinition> = Object.fromEntries(
  JOBS.map((j) => [j.id, j]),
) as Record<JobId, JobDefinition>;

export const FIRST_JOBS = JOBS.filter((j) => j.firstJob);
/** 처음부터 바로 열려 있던 기본 4개 직업 (제빵사·플로리스트·수의사·패션디자이너) — 예전 저장 호환용 */
export const OPEN_JOB_IDS: JobId[] = ['baker', 'florist', 'vet', 'fashion'];
export const OPEN_JOBS = JOBS.filter((j) => OPEN_JOB_IDS.includes(j.id));
/**
 * v3 6단계 — 빈 마을 성장 해금으로 지을 수 있는 직업 5종 (기본 4종 + 예술가).
 *  새 마을·빈 마을(성장 해금) 세이브의 남은 가게 목록은 이 목록을 쓰고,
 *  예전 4개 가게 시작 세이브(OPEN_JOB_IDS)는 그대로 둔다.
 */
export const GROWABLE_JOB_IDS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist'];
export const GROWABLE_JOBS = JOBS.filter((j) => GROWABLE_JOB_IDS.includes(j.id));
/** 화면 라우팅·가게 입장에 쓸 수 있는 플레이 가능 직업 (5종) */
export function isOpenJob(jobId: string): boolean {
  return (GROWABLE_JOB_IDS as string[]).includes(jobId);
}
/** 예전 4종 직업에만 들어 있던 빈 마을이었는지(5종이 되기 전 저장) 판별용 목록 */
export const LEGACY_OPEN_JOB_IDS: JobId[] = ['baker', 'florist', 'vet', 'fashion'];
export const VILLAGE_PLOT_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] as const;

/** 빈 마을 성장 해금: 가게를 지을 때 드는 코인 — 첫 가게는 무료, 2번째 100 → 3번째 150 → 4번째 200 → 5번째 250 */
export const SHOP_BUILD_COSTS = [0, 100, 150, 200, 250] as const;
/** 빈 마을 시작 코인 — 첫 주문 1~2판을 하면 두 번째 가게를 지을 수 있는 정도의 가벼운 시작 */
export const EMPTY_START_COINS = 40;
/** 빈 마을에서 아직 지을 가게가 남아 있을 때 주문을 완성하면 주는 ‘가게 성장 응원 보너스’ 코인 — 1~2판이면 다음 가게를 지을 수 있다 */
export const GROWTH_ORDER_BONUS = 80;

/** 지금까지 지은 가게 수 기준으로 다음 가게 비용 (5개를 다 지었으면 null) */
export function nextShopCost(builtCount: number): number | null {
  if (builtCount >= GROWABLE_JOB_IDS.length) return null;
  return SHOP_BUILD_COSTS[Math.max(0, builtCount)] ?? null;
}

/** 아직 짓지 않은(남은) 열린 직업 목록 */
export function remainingShopJobs(builtJobIds: string[]): JobId[] {
  return GROWABLE_JOB_IDS.filter((id) => !builtJobIds.includes(id));
}

export const VILLAGE_NAME_SUGGESTIONS = ['초록빛 마을', '몽글몽글 마을', '별빛 마을', '꿈나무 마을', '해바라기 마을'];
export const RESIDENT_NAME_SUGGESTIONS = ['하늘이', '별이', '콩이', '루루', '보리', '단비'];
