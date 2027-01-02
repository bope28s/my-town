/**
 * v2.2 (Phase 1 · 축 4) — 크루 프로필 10종.
 *
 * 지금까지 모든 크루가 ‘우리 마을 새 친구 · 초록색/딸기 우유/마을 산책 · 가을 3일’ 더미값을 쓰고 있었다.
 * 직업마다 **성격·취향·가상 생일·기본 인사·잡담·고정 단짝(5쌍)** 을 두고,
 * 가게를 지을 때 `buildShopOnPlot()` 이 이 값을 `Resident.personality/preferences/fictionalBirthday` 에 넣는다.
 * 기존 세이브(더미값)는 `crewProfileOf(jobId)` 가 읽을 때 프로필을 돌려줘 덮어쓴다(저장 필드 추가 없음).
 *
 * 문장 안의 `{name}` 은 그 크루(또는 단짝 크루)의 실제 이름으로, `{title}` 은 작품 제목으로 바꿔 읽는다.
 */
import type { JobId, WorkKind } from '../domain/types';

export interface CrewProfile {
  jobId: WorkKind;
  /** 한 줄 성격 — Resident.personality 에 들어간다 */
  personality: string;
  /** 취향 — Resident.preferences 에 들어간다 */
  likes: { color: string; food: string; hobby: string };
  /** 가상 생일 — Resident.fictionalBirthday 에 들어간다 */
  birthday: string;
  /** 기본 인사 3줄 (기억 대사가 없을 때) */
  greeting: string[];
  /** 가벼운 잡담 (일상 대화용) */
  dailyLines: string[];
  /** 고정 단짝 직업 — 10개 직업이 5쌍으로 모두 이어진다 */
  bestie: WorkKind;
  /** 단짝 소개 한 줄 — {name} 은 단짝 크루의 실제 이름 */
  relationLine: string;
  /** 단짝 가게에 놀러 갔을 때 건네는 말 */
  visitLine: string;
  /** 놀러 온 단짝에게 답하는 말 */
  visitReply: string;
  /** 다른 이웃 가게에 놀러 갔을 때 건네는 말 — {shop} 은 그 가게 이름 */
  neighborVisitLine: string;
  /** 선물 받은 작품에 대한 고마움 한 줄 — {title} 은 작품 제목 */
  thanksLine: string;
}

export const CREW_PROFILES: Record<WorkKind, CrewProfile> = {
  baker: {
    jobId: 'baker',
    personality: '다정하고 빵 굽는 걸 좋아하는',
    likes: { color: '크림색', food: '딸기 우유', hobby: '빵 굽기' },
    birthday: '봄 7일',
    greeting: [
      '안녕! 나는 빵집 친구야. 갓 구운 빵 냄새가 솔솔~',
      '빵 굽는 날은 하루가 참 빨라!',
      '따뜻한 빵이 있으면 마음도 따뜻해져!',
    ],
    dailyLines: [
      '오늘은 어떤 빵을 구워 볼까?',
      '버터가 녹는 냄새를 맡으면 기분이 좋아져!',
      '빵 굽는 소리는 언제 들어도 신나!',
      '크림색 앞치마가 제일 편해!',
    ],
    bestie: 'farmer',
    relationLine: '{name}가 키운 딸기로 내가 케이크를 구워. 우리는 최고의 짝꿍이야!',
    visitLine: '안녕! 오늘 너희 가게 냄새가 유독 달콤하던데?',
    visitReply: '왔다! 방금 구운 빵 있어. 같이 먹자!',
    neighborVisitLine: '안녕! {shop} 구경하러 왔어. 빵 냄새가 맛있어 보이지?',
    thanksLine: '지난번에 선물해 준 「{title}」, 정말 맛있었어! 고마워!',
  },
  florist: {
    jobId: 'florist',
    personality: '포근하고 꽃을 사랑하는',
    likes: { color: '라벤더색', food: '꿀 차', hobby: '꽃 구경' },
    birthday: '봄 18일',
    greeting: [
      '안녕! 나는 꽃집 친구야. 오늘도 꽃향기가 가득해!',
      '꽃 한 송이를 보면 마음이 몽글몽글해져.',
      '어떤 꽃이 제일 좋아? 나는 다 좋아!',
    ],
    dailyLines: [
      '오늘 꽃집 창문에 햇살이 참 예쁘게 들어와!',
      '꿀 차 한 잔 마시고 싶은 날이야.',
      '꽃을 만져 보면 하루 종일 기분이 좋아!',
      '라벤더색 리본, 오늘 특히 예쁘지 않아?',
    ],
    bestie: 'artist',
    relationLine: '{name}가 내가 꺼낸 꽃을 그림으로 그려 줘. 우리는 색과 그림의 짝꿍이야!',
    visitLine: '안녕! 오늘 어떤 색으로 그림을 그렸어?',
    visitReply: '어서 와! 네 꽃에서 나온 색이야, 정말 예뻐!',
    neighborVisitLine: '안녕! {shop} 구경하러 왔어. 꽃 이야기가 그려져 있을 것 같아서!',
    thanksLine: '지난번에 선물해 준 「{title}」, 볼 때마다 꽃 생각이 나! 고마워!',
  },
  vet: {
    jobId: 'vet',
    personality: '다정하고 동물을 살뜰히 챙기는',
    likes: { color: '하늘색', food: '꿀 쿠키', hobby: '동물 산책' },
    birthday: '여름 11일',
    greeting: [
      '안녕! 나는 동물병원 친구야. 아프고 지친 친구들을 돌보고 있어.',
      '아기 동물이 폴짝폴짝 뛰는 걸 보면 마음이 놓여!',
      '동물 친구들은 말 대신 꼬리를 흔들어서 알려 줘!',
    ],
    dailyLines: [
      '오늘 아기 토끼가 잘 먹어서 다행이야.',
      '동물 친구와 산책하면 하루가 참 포근해져.',
      '하늘색 청진기가 제일 아끼는 도구야!',
      '꿀 쿠키 냄새를 맡으면 기분이 좋아져!',
    ],
    bestie: 'teacher',
    relationLine: '{name}랑 나는 동물 이야기로 동화를 만들어. 우리는 이야기 짝꿍이야!',
    visitLine: '안녕! 오늘은 동물 친구들 이야기를 들려줄게.',
    visitReply: '어서 와! 마침 오늘 아이들 들려줄 동화를 골라 볼까?',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 아픈 친구가 잘 챙겨지는지 구경하러!',
    thanksLine: '지난번에 선물해 준 「{title}」, 동물 친구들이랑 같이 보고 있어! 고마워!',
  },
  fashion: {
    jobId: 'fashion',
    personality: '반짝이고 멋 내는 걸 좋아하는',
    likes: { color: '분홍색', food: '딸기 마카롱', hobby: '옷 만들기' },
    birthday: '가을 4일',
    greeting: [
      '안녕! 나는 부티크 친구야. 오늘도 옷이 반짝반짝!',
      '어떤 옷을 입을지 고민하는 시간이 제일 좋아!',
      '리본 하나만 달아도 분위기가 확 달라져!',
    ],
    dailyLines: [
      '오늘은 분홍 리본을 달아 볼까?',
      '마을을 걸을 때마다 새 옷을 상상해!',
      '옷감을 만져 보면 촉감이 재밌어!',
      '딸기 마카롱 먹고 싶은 날이야!',
    ],
    bestie: 'hotelier',
    relationLine: '{name}랑 나는 호텔 유니폼을 같이 만들어. 우리는 단정한 짝꿍이야!',
    visitLine: '안녕! 오늘 유니폼 색은 어떻게 할까?',
    visitReply: '와, 와 줘서 고마워! 이 옷 한번 봐 줄래?',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 좋은 색감을 찾으러 왔지!',
    thanksLine: '지난번에 선물해 준 「{title}」, 매일 아끼며 입고 있어! 고마워!',
  },
  farmer: {
    jobId: 'farmer',
    personality: '부지런하고 햇살 같은',
    likes: { color: '연두색', food: '딸기 우유', hobby: '흙 만지기' },
    birthday: '봄 12일',
    greeting: [
      '안녕! 나는 농장 친구야. 오늘도 햇살이 따뜻해!',
      '흙을 만지고 있으면 마음이 편해져!',
      '텃밭에 새싹이 났어! 내일은 더 클 거야.',
    ],
    dailyLines: [
      '오늘 딸기가 아주 빨갛게 익었어!',
      '아침에 물을 주면 채소가 반짝반짝해!',
      '연두색 새싹을 보면 기분이 좋아져!',
      '흙 냄새를 맡으면 마을이 살아있어!',
    ],
    bestie: 'baker',
    relationLine: '내 딸기로 {name}가 케이크를 구워. 우리는 최고의 짝꿍이야!',
    visitLine: '오늘 딸기 좋던데! 빵에 넣어 볼래?',
    visitReply: '어서 와! 방금 구운 빵 냄새가 솔솔~',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 오늘 수확한 걸 보여 주려고!',
    thanksLine: '지난번에 선물해 준 「{title}」, 밭에서 일할 때 큰 힘이 돼! 고마워!',
  },
  artist: {
    jobId: 'artist',
    personality: '호기심 많고 붓끝을 좋아하는',
    likes: { color: '초록색', food: '딸기 케이크', hobby: '그림 그리기' },
    birthday: '여름 2일',
    greeting: [
      '안녕! 나는 화실 친구야. 오늘도 예쁜 색을 찾고 있어!',
      '붓으로 그으면 마음속 이야기가 보여!',
      '세상은 다 예쁜 색으로 가득해!',
    ],
    dailyLines: [
      '오늘은 어떤 색으로 칠해 볼까?',
      '창밖 풍경이 너무 예뻐서 그리고 싶어!',
      '초록색 물감이 제일 많이 줄어들었어.',
      '그림을 그리고 나면 마음이 맑아져!',
    ],
    bestie: 'florist',
    relationLine: '{name}가 꺼낸 꽃을 내가 그림으로 그려. 우리는 색과 그림의 짝꿍이야!',
    visitLine: '안녕! 오늘 꽃빛을 그림에 담고 싶어서 왔어.',
    visitReply: '왔다! 마침 예쁜 꽃이 폈어. 그림으로 그려 줄래?',
    neighborVisitLine: '안녕! {shop} 벽에 걸 그림을 생각하러 왔어!',
    thanksLine: '지난번에 선물해 준 「{title}」, 화실 벽에 걸어 두고 볼 때마다 힘이 나! 고마워!',
  },
  composer: {
    jobId: 'composer',
    personality: '반짝이는 소리를 좋아하는',
    likes: { color: '보라색', food: '허니 레몬차', hobby: '멜로디 만들기' },
    birthday: '가을 9일',
    greeting: [
      '안녕! 나는 음악실 친구야. 오늘도 반짝이는 소리를 찾고 있어!',
      '멜로디를 만들면 마음이 두둥실 떠올라!',
      '바람 소리도 음악 같지 않아?',
    ],
    dailyLines: [
      '오늘은 어떤 멜로디를 지어 볼까?',
      '음표가 통통 튀는 소리가 좋아!',
      '허니 레몬차 한 잔 하면서 노래를 생각해.',
      '마을에 음악이 흐르면 기분이 좋아져!',
    ],
    bestie: 'stargazer',
    relationLine: '{name}가 찾은 별자리에 내가 노래를 지어. 우리는 별빛 음악회 짝꿍이야!',
    visitLine: '안녕! 어젯밤에 어떤 별을 찾았어? 노래로 만들어 주고 싶어!',
    visitReply: '어서 와! 마침 별자리 생각하고 있었어. 같이 볼래?',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 여기서 어떤 소리가 들릴지 궁금해서!',
    thanksLine: '지난번에 선물해 준 「{title}」, 노래를 지을 때 큰 힘이 됐어! 고마워!',
  },
  stargazer: {
    jobId: 'stargazer',
    personality: '조용하고 별을 좋아하는',
    likes: { color: '남보라색', food: '별사탕', hobby: '별 보기' },
    birthday: '겨울 3일',
    greeting: [
      '안녕! 나는 천문대 친구야. 밤하늘이 오늘따라 반짝여!',
      '별자리를 찾고 있으면 시간 가는 줄 몰라!',
      '별은 멀리 있어도 늘 우리를 비춰 줘!',
    ],
    dailyLines: [
      '오늘 밤에는 어떤 별자리가 보일까?',
      '망원경을 닦으면 별이 더 반짝여 보여!',
      '남보라색 밤하늘이 제일 좋아!',
      '별사탕 한 알 먹으면 밤이 더 달콤해져!',
    ],
    bestie: 'composer',
    relationLine: '내가 찾은 별자리에 {name}가 노래를 지어. 우리는 별빛 음악회 짝꿍이야!',
    visitLine: '안녕! 새별자리 이야기를 노래로 들려줄래?',
    visitReply: '와, 마침 별 생각을 하고 있었어. 같이 들어 볼래?',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 밤하늘 얘기를 나누고 싶어서!',
    thanksLine: '지난번에 선물해 준 「{title}」, 별을 보며 아껴 먹고 있어! 고마워!',
  },
  teacher: {
    jobId: 'teacher',
    personality: '다정하고 이야기를 좋아하는',
    likes: { color: '노란색', food: '꿀 우유', hobby: '이야기 읽기' },
    birthday: '여름 21일',
    greeting: [
      '안녕! 나는 학교 친구야. 오늘도 신나는 이야기를 준비하고 있어!',
      '아이들이 웃는 얼굴을 보면 마음이 따뜻해져!',
      '이야기 속에는 언제나 반짝이는 하나가 숨어 있어!',
    ],
    dailyLines: [
      '오늘은 어떤 이야기를 들려줄까?',
      '아이들이 만든 동화를 읽는 게 제일 좋아!',
      '노란 칠판에 그림을 그리면 신나!',
      '꿀 우유 한 잔 마시면서 책을 펼쳐 볼까?',
    ],
    bestie: 'vet',
    relationLine: '{name}랑 나는 동물 친구 이야기로 동화를 만들어. 우리는 이야기 짝꿍이야!',
    visitLine: '안녕! 오늘 아기 동물 이야기를 들려줄래?',
    visitReply: '어서 와! 마침 아이들 들려줄 이야기를 고르고 있었어.',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 아이들에게 들려줄 이야깃거리를 찾아서!',
    thanksLine: '지난번에 선물해 준 「{title}」, 아이들이 정말 좋아했어! 고마워!',
  },
  hotelier: {
    jobId: 'hotelier',
    personality: '단정하고 손님을 반갑게 맞이하는',
    likes: { color: '하늘색', food: '따뜻한 홍차', hobby: '객실 꾸미기' },
    birthday: '겨울 14일',
    greeting: [
      '안녕! 나는 구름 호텔 친구야. 손님을 반갑게 맞이할 준비가 됐어!',
      '객실을 반짝반짝하게 꾸미면 기분이 좋아져!',
      '따뜻한 차 한 잔이면 누구든 쉬어 갈 수 있어!',
    ],
    dailyLines: [
      '오늘은 어떤 테마의 객실을 꾸며 볼까?',
      '베개를 두드려 폭신하게 만들면 기분이 좋아!',
      '따뜻한 홍차 향이 호텔에 퍼졌으면 좋겠어!',
      '손님이 웃으며 돌아가면 제일 뿌듯해!',
    ],
    bestie: 'fashion',
    relationLine: '{name}랑 나는 호텔 유니폼을 같이 만들어. 우리는 단정한 짝꿍이야!',
    visitLine: '안녕! 새 유니폼이 정말 멋져 보여. 잘 어울려!',
    visitReply: '어서 와! 마침 유니폼을 다듬고 있었어. 어때?',
    neighborVisitLine: '안녕! {shop}에 놀러 왔어. 호텔 손님께 보여 줄 게 있을까 해서!',
    thanksLine: '지난번에 선물해 준 「{title}」, 호텔 로비에 놓아 두고 손님이 감탄했어! 고마워!',
  },
};

/** 고정 단짝 5쌍 — 10개 직업 모두 한 쌍에 들어간다 */
export const BESTIE_PAIRS: Array<[WorkKind, WorkKind]> = [
  ['baker', 'farmer'],
  ['florist', 'artist'],
  ['vet', 'teacher'],
  ['composer', 'stargazer'],
  ['fashion', 'hotelier'],
];

const PROFILE_BY_JOB: Partial<Record<string, CrewProfile>> = CREW_PROFILES as unknown as Partial<Record<string, CrewProfile>>;

export function isWorkKindJobId(jobId: string | null | undefined): jobId is WorkKind {
  return !!jobId && !!PROFILE_BY_JOB[jobId];
}

/** 직업의 크루 프로필 — 직업이 없거나(주인공) 열 가지 밖이면 null */
export function crewProfileOf(jobId: JobId | null | undefined): CrewProfile | null {
  if (!jobId) return null;
  return PROFILE_BY_JOB[jobId] ?? null;
}

/** 그 직업의 고정 단짝 직업 */
export function bestieOf(jobId: JobId | null | undefined): WorkKind | null {
  return crewProfileOf(jobId)?.bestie ?? null;
}

export function isBestiePair(a: JobId | null | undefined, b: JobId | null | undefined): boolean {
  const p = crewProfileOf(a);
  return !!p && !!b && p.bestie === b;
}

/** 프로필 문장의 {name}·{shop}·{title} 자리를 실제 값으로 바꾼다 */
export function fillProfileLine(line: string, vars: { name?: string; shop?: string; title?: string }): string {
  return line
    .replace(/\{name\}/g, vars.name ?? '친구')
    .replace(/\{shop\}/g, vars.shop ?? '가게')
    .replace(/\{title\}/g, vars.title ?? '작품');
}
