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
    tagline: '텃밭에 씨앗을 심고 바구니에 수확해요!',
    buildingName: '햇살 농장',
    firstJob: false,
    playable: true,
    plotId: 'p5',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 농부 가게를 지어요!',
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
    tagline: '컬러 음표를 놓아 멜로디를 만들어요!',
    buildingName: '별빛 음악실',
    firstJob: false,
    playable: true,
    plotId: 'p7',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 작곡가 가게를 지어요!',
  },
  {
    id: 'stargazer',
    name: '별지기',
    engine: 'C',
    emoji: '🌟',
    color: '#8E86D8',
    colorSoft: '#E9E6FB',
    tagline: '망원경으로 별자리를 찾아 별빛 그릇에 담아요!',
    buildingName: '별빛 천문대',
    firstJob: false,
    playable: true,
    // 신규 직업 ① 별지기 자리 — 북동쪽 끝 초원 (별을 보기 좋은 조용한 언덕)
    plotId: 'p10',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 별지기 가게를 지어요!',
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
    engine: 'A',
    emoji: '📖',
    color: '#f2b84b',
    colorSoft: '#fff1d2',
    tagline: '주인공과 장소와 반짝 사건을 골라 3컷 동화책을 만들어요!',
    buildingName: '무지개 학교',
    firstJob: false,
    playable: true,
    // 신규 직업 ② 교사 자리 — 남동 텃밭 옆 초원 (p8 은 마지막 호텔리어 자리로 남긴다)
    plotId: 'p9',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 교사 가게를 지어요!',
  },
  {
    id: 'hotelier',
    name: '호텔리어',
    engine: 'D',
    emoji: '🏨',
    color: '#5fbfb3',
    colorSoft: '#daf5f1',
    tagline: '테마·내 작품·웰컴 카드로 손님을 위한 구름 호텔 객실을 꾸며요!',
    buildingName: '구름 호텔',
    firstJob: false,
    playable: true,
    // 신규 직업 ③ 호텔리어(마지막 10번째) 자리 — 동남쪽 끝 클로버 초원 (마지막 남은 빈터 p8)
    plotId: 'p8',
    unlockLabel: '영업 중',
    unlockDetail: '빈터를 눌러 호텔리어 가게를 지어요!',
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
 * 신규 직업 ① 별지기 · ② 교사 · ③ 호텔리어 추가 — 빈 마을 성장 해금으로 지을 수 있는 직업 10종 (기본 4종 + 예술가 + 농부 + 작곡가 + 별지기 + 교사 + 호텔리어).
 *  새 마을·빈 마을(성장 해금) 세이브의 남은 가게 목록은 이 목록을 쓰고,
 *  예전 4개 가게 시작 세이브(OPEN_JOB_IDS)는 그대로 둔다.
 */
export const GROWABLE_JOB_IDS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
export const GROWABLE_JOBS = JOBS.filter((j) => GROWABLE_JOB_IDS.includes(j.id));
/** 화면 라우팅·가게 입장에 쓸 수 있는 플레이 가능 직업 (7종) */
export function isOpenJob(jobId: string): boolean {
  return (GROWABLE_JOB_IDS as string[]).includes(jobId);
}
/** 예전 4종 직업에만 들어 있던 빈 마을이었는지(5종이 되기 전 저장) 판별용 목록 */
export const LEGACY_OPEN_JOB_IDS: JobId[] = ['baker', 'florist', 'vet', 'fashion'];
export const VILLAGE_PLOT_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] as const;

/** 빈 마을 성장 해금: 가게를 지을 때 드는 코인 — 첫 가게는 무료, 2번째 100 → 3번째 150 → 4번째 200 → 5번째 250 → 6번째 300 → 7번째 350 → 8번째 400 → 9번째 450 → 10번째 500 */
export const SHOP_BUILD_COSTS = [0, 100, 150, 200, 250, 300, 350, 400, 450, 500] as const;
/** 빈 마을 시작 코인 — 첫 주문 1~2판을 하면 두 번째 가게를 지을 수 있는 정도의 가벼운 시작 */
export const EMPTY_START_COINS = 40;
/** 빈 마을에서 아직 지을 가게가 남아 있을 때 주문을 완성하면 주는 ‘가게 성장 응원 보너스’ 코인 — 1~2판이면 다음 가게를 지을 수 있다 */
export const GROWTH_ORDER_BONUS = 80;

/** 지금까지 지은 가게 수 기준으로 다음 가게 비용 (7개를 다 지었으면 null) */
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
/** 별지기 전담 크루 추천 이름 (다른 직업 추천 이름과 겹치지 않는 따뜻한 이름) */
export const STARGAZER_CREW_NAME = '루나';
/** 교사 전담 크루 추천 이름 (다른 직업 추천 이름·주인공 기본 이름과 겹치지 않는 따뜻한 이름) */
export const TEACHER_CREW_NAME = '초롱';
/** 호텔리어 전담 크루 추천 이름 — 구름 호텔의 호텔리어 (다른 크루·손님 이름과 겹치지 않는 하늘빛 이름) */
export const HOTELIER_CREW_NAME = '하늬';
