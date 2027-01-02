/**
 * v2.2 (Phase 1 · 축 6) — 서사형 생활 사건 템플릿 (S1~S9 + 부탁 없는 사건 1 + 연작 골격 1).
 *
 * 각 이야기는 ‘심부름’이 아니라 ‘사건 경험’이다:
 *   ① 발단 — 먼저 일어난 작은 사건을 한두 문장으로 (부탁 금지)
 *   ② 동기 — 인물·상황·감정이 붙은 한 줄 대화. [응, 해 볼게] / [다음에] / [이미 만든 작품 선물하기]
 *   ③ 여운 — 해결 순간의 반응 · 마을 변화 · 추억 한 줄 · 다음 날 기억 대사
 *
 * 문장은 만들 때 실제 이름(크루 이름·가게 이름·작품 제목)으로 채운다. 하드코딩 이름 금지.
 * 길 잡는 규칙: 대상 가게가 아직 없으면 그 이야기는 열리지 않는다(억지로 다른 가게에 붙이지 않는다).
 */
import type { JobId, WorkKind } from '../domain/types';

export interface StoryCtx {
  /** 동기를 건네는 크루 이름 */
  fromName: string;
  /** 짝이 되는(또는 작품을 만든) 가게 크루 이름 */
  aboutName: string;
  /** 동기를 건네는 가게 이름 */
  fromShop: string;
  aboutShop: string;
  /** 방금 만든 작품 제목 */
  title: string;
  guestName: string;
}

export interface LifeStoryTemplate {
  id: string;
  title: string;
  /** 동기를 건네는 가게(크루) 직업 */
  fromJob: WorkKind;
  /** 짝이 되는 가게 — 있으면 둘 다 열려 있어야 열린다 */
  aboutJob?: WorkKind | null;
  /** 참여 방식 */
  acceptKind: 'make' | 'gift' | 'join';
  reward: { coins: number; xp: number };
  /** 이 이야기가 작품 완성 직후에 열릴 때, 그 작품의 직업 */
  triggerWorkKind?: WorkKind;
  /** 발단 문장 */
  prologue: (c: StoryCtx) => string;
  /** 동기 문장 — 반드시 인물·상황·감정이 들어간다 */
  motive: (c: StoryCtx) => string;
  /** 여운: 반응 한 줄 */
  react: (c: StoryCtx) => string;
  /** 여운: 마을 변화 한 줄 */
  world: (c: StoryCtx) => string;
  /** 여운: 추억첩에 남는 이야기 한 줄 */
  memory: (c: StoryCtx) => string;
  /** 다음 날 기억 대사 */
  tomorrow: (c: StoryCtx) => string;
}

/** S2~S9 — 작품을 만들면 이어지거나, 상황이 무르익으면 열리는 이야기들 */
export const LIFE_STORY_TEMPLATES: LifeStoryTemplate[] = [
  {
    id: 'story-cake-flower',
    title: '케이크 옆의 꽃 한 다발',
    fromJob: 'florist',
    aboutJob: 'baker',
    acceptKind: 'gift',
    reward: { coins: 30, xp: 20 },
    triggerWorkKind: 'baker',
    prologue: (c) => `「${c.aboutShop}」에서 갓 구운 「${c.title}」이 완성됐어요. 그때 「${c.fromShop}」의 ${c.fromName}가 창문을 열고 말했어요 — “고소한 냄새가 여기까지 송솔~”`,
    motive: (c) =>
      `방금 구운 케이크 냄새가 여기까지 송솔~ 케이크 옆에 놓을 꽃 한 다발, 우리 꽃으로 만들어 줄래? ${c.aboutName}의 케이크 곁에 두고 싶어!`,
    react: (c) => `${c.fromName}가 꽃다발을 받아 안고 활짝 웃었어요. “${c.aboutName}의 케이크와 꽃이 나란히 있으니 정말 예뻐!”`,
    world: (c) => `「${c.aboutShop}」의 케이크 옆에 「${c.fromShop}」의 꽃다발이 놓였어요 — 오늘의 작은 잔치가 열렸어요.`,
    memory: (c) => `꽃과 빵이 나란히 놓인 작은 잔치 — ${c.fromName}와 ${c.aboutName}가 함께 웃었어요.`,
    tomorrow: () => '어제 그 자리, 정말 좋았어! 케이크랑 꽃이 나란히 서 있는 걸 보니 마음이 따뜻해져.',
  },
  {
    id: 'story-berry-cake',
    title: '딸기 케이크를 나눠 주고 싶어',
    fromJob: 'baker',
    aboutJob: 'farmer',
    acceptKind: 'gift',
    reward: { coins: 30, xp: 20 },
    triggerWorkKind: 'farmer',
    prologue: (c) => `「${c.aboutShop}」에 딸기가 빨갛게 익었어요. ${c.aboutName}가 한 바구니를 들고 「${c.fromShop}」의 ${c.fromName}에게 달려갔어요 — “오늘 딸기 좋던데!”`,
    motive: (c) =>
      `방금 딴 딸기가 이렇게 싱싱한데… 우리 가게에서 딸기 케이크를 구워 주민들에게 나눠 주고 싶어. ${c.aboutName}가 키운 딸기로, 케이크 하나 구워 줄래?`,
    react: (c) => `${c.fromName}가 케이크를 한 입 베어 물고 환하게 웃었어요. “와, ${c.aboutName}의 딸기가 이렇게 달콤하다니!”`,
    world: () => '방금 구운 딸기 케이크 냄새가 마을 가득 퍼졌어요. 지나가던 친구들이 한 번씩 돌아봤어요.',
    memory: (c) => `${c.aboutName}의 딸기가 ${c.fromName}의 케이크가 되어 마을 냄새를 달콤하게 했어요.`,
    tomorrow: () => '딸기 케이크, 정말 맛있었어! 마을 냄새가 아직도 달콤한 것 같아.',
  },
  {
    id: 'story-sick-rabbit-book',
    title: '토끼의 폴짝폴짝 이야기',
    fromJob: 'teacher',
    aboutJob: 'vet',
    acceptKind: 'make',
    reward: { coins: 25, xp: 20 },
    triggerWorkKind: 'vet',
    prologue: (c) => `「${c.aboutShop}」 마당에서 완치된 아기 토끼가 폴짝폴짝 뛰노는 걸 봤어요. ${c.fromName}가 그 모습을 한참 바라봤어요.`,
    motive: (c) =>
      `저 아이가 아팠다가 이렇게 폴짝폴짝 뛰는 걸 보니… 아이들에게 들려줄 3컷 동화를 만들고 싶어. ${c.aboutName}가 돌봐 준 토끼 이야기를 지어 줄래?`,
    react: (c) => `${c.fromName}가 동화를 읽어 주다가 환하게 웃었어요. “이야기가 정말 따뜻해! ${c.aboutName}에게도 꼭 들려줘야지.”`,
    world: () => '학교 이야기 게시판에 토끼의 모험이 걸렸어요. 아이들이 모여 앉아 읽고 있어요.',
    memory: (c) => `${c.aboutName}가 돌본 아기 토끼가 ${c.fromName}의 3컷 동화 속 주인공이 됐어요.`,
    tomorrow: () => '아이들이 그 토끼 동화를 또 읽어 달래! 정말 좋아하더라.',
  },
  {
    id: 'story-painting-dress',
    title: '그림이 옷이 되어',
    fromJob: 'fashion',
    aboutJob: 'artist',
    acceptKind: 'make',
    reward: { coins: 25, xp: 20 },
    triggerWorkKind: 'artist',
    prologue: (c) => `「${c.aboutShop}」에 새 그림 「${c.title}」이 걸렸어요. ${c.fromName}가 그림 앞에 한참 서서 구경했어요.`,
    motive: (c) =>
      `이 그림 색, 정말 예쁘다. ${c.aboutName}가 그린 이 색으로 봄옷을 물들여 입고 싶어. 옷 한 벌 만들어 줄래?`,
    react: (c) => `${c.fromName}가 새 옷을 입고 거울 앞에서 빙글 돌았어요. “와, ${c.aboutName}의 그림 색이 그대로 옷에 담겼어!”`,
    world: () => '그림 속 색을 입은 새 옷이 부티크 진열대에 반짝하고 올라갔어요.',
    memory: (c) => `${c.aboutName}의 그림 색이 ${c.fromName}의 손끝에서 옷이 되어 마을을 걸었어요.`,
    tomorrow: () => '그 옷 입은 친구, 정말 예뻤어! 나도 그 색이 자꾸 생각나.',
  },
  {
    id: 'story-constellation-lullaby',
    title: '별자리에게 들려줄 자장가',
    fromJob: 'composer',
    aboutJob: 'stargazer',
    acceptKind: 'make',
    reward: { coins: 25, xp: 20 },
    triggerWorkKind: 'stargazer',
    prologue: (c) => `「${c.aboutShop}」에서 ${c.aboutName}가 새 별자리 「${c.title}」을 찾았어요. 밤하늘에 별이 유난히 반짝여요.`,
    motive: (c) =>
      `${c.aboutName}가 찾은 별자리가 이렇게 반짝이는데… 이 별자리엔 어떤 노래가 어울릴까? 별자리에게 들려줄 자장가 한 곡 지어 줄래?`,
    react: (c) => `${c.fromName}가 눈을 감고 멜로디를 들었어요. “${c.aboutName}의 별자리가 노래를 입은 것 같아!”`,
    world: () => '별빛 음악실에서 잔잔한 자장가가 흘러나와요. 밤하늘이 한결 더 반짝이는 것 같아요.',
    memory: (c) => `${c.aboutName}가 찾은 별자리에 ${c.fromName}의 자장가가 어울렸어요.`,
    tomorrow: () => '별자리 노래 덕에 어젯밤 꿈에 별이 나왔어! 고마워.',
  },
  {
    id: 'story-lobby-melody',
    title: '호텔 라운지에 머무는 음악',
    fromJob: 'hotelier',
    aboutJob: 'composer',
    acceptKind: 'make',
    reward: { coins: 25, xp: 20 },
    triggerWorkKind: 'composer',
    prologue: (c) => `「${c.aboutShop}」의 멜로디 「${c.title}」이 완성됐어요. 그 소리를 들은 ${c.fromName}가 가만히 귀를 기울였어요.`,
    motive: (c) =>
      `손님이 쉬어 가는 라운지에 흐를 음악이 있으면 좋겠어. ${c.aboutName}가 만든 곡을 우리 호텔에 걸어 둘래?`,
    react: (c) => `${c.fromName}가 새 곡이 담긴 카드를 로비에 정성껏 걸었어요. “${c.aboutName}의 음악이 호텔에 머물게 됐어!”`,
    world: () => '구름 호텔 라운지에 잔잔한 멜로디가 흐르기 시작했어요.',
    memory: (c) => `${c.aboutName}의 곡이 ${c.fromName}의 호텔 라운지에 머물게 됐어요.`,
    tomorrow: () => '호텔 손님이 그 음악을 찾더라! 아침부터 기분이 좋아졌어.',
  },
  {
    id: 'story-flower-dress',
    title: '꽃잎 같은 옷 한 벌',
    fromJob: 'fashion',
    aboutJob: 'florist',
    acceptKind: 'gift',
    reward: { coins: 25, xp: 20 },
    triggerWorkKind: 'florist',
    prologue: (c) => `「${c.aboutShop}」의 꽃 「${c.title}」이 참 곱게 폈어요. ${c.fromName}가 그 꽃을 오래 들여다봤어요.`,
    motive: (c) =>
      `꽃 손님이 “꽃 축제에 뭘 입고 갈지” 고민하시더라. ${c.aboutName}가 꺼낸 꽃처럼 꽃잎 같은 옷 한 벌 만들어 줄래?`,
    react: (c) => `${c.fromName}가 꽃잎처럼 흩날리는 옷을 들고 빙글 돌았어요. “${c.aboutName}의 꽃 색이 그대로 옷에 담겼어!”`,
    world: () => '꽃잎 같은 옷이 부티크 진열대에 피어났어요. 꽃 손님이 그 앞을 지나가다 멈춰 섰어요.',
    memory: (c) => `${c.aboutName}의 꽃이 ${c.fromName}의 옷이 되어, 꽃손님이 입고 광장을 빙글빙글 돌았어요.`,
    tomorrow: () => '꽃 손님이 어제 그 옷 입고 또 왔어! 정말 기뻐 보였어.',
  },
  {
    id: 'story-petal-picnic',
    title: '꽃밭에서의 작은 피크닉',
    fromJob: 'florist',
    aboutJob: 'farmer',
    acceptKind: 'join',
    reward: { coins: 0, xp: 0 },
    triggerWorkKind: 'farmer',
    prologue: (c) => `「${c.aboutShop}」 꽃밭이 활짝 폈어요. ${c.fromName}가 돗자리를 들고 와서 ${c.aboutName}에게 손짓했어요.`,
    motive: (c) => `${c.aboutName}의 꽃밭이 이렇게 예쁜데, 그냥 지나가기 아쉬워! 돗자리를 폈어. 같이 꽃 구경하며 앉았다 갈래?`,
    react: (c) => `${c.fromName}와 ${c.aboutName}가 나란히 앉아 한참 동안 꽃을 바라봤어요. “이런 시간이 참 좋다!”`,
    world: () => '꽃밭 옆에 작은 돗자리가 펴졌어요. 바람이 꽃향기를 살랑살랑 실어 와요.',
    memory: (c) => `${c.aboutName}의 꽃밭에서 ${c.fromName}와 작은 피크닉을 함께했어요.`,
    tomorrow: () => '어제 꽃밭 피크닉, 정말 좋았어! 바람도 꽃 향기로 달콤했지.',
  },
];

/** 첫 가게(새 가게) 공통 — 개업 첫 방문/대화에서 열리는 첫 이야기 (S1) */
export const FIRST_GREETING_TEMPLATE_ID = 'story-first-greeting';
export function firstGreetingReward(): { coins: number; xp: number } {
  return { coins: 20, xp: 15 };
}

export function lifeStoryTemplateOf(templateId: string): LifeStoryTemplate | null {
  // 첫 인사 이야기는 직업마다 따로 저장되지만 문장 규칙은 하나다
  if (templateId.startsWith(FIRST_GREETING_TEMPLATE_ID)) return null;
  return LIFE_STORY_TEMPLATES.find((t) => t.id === templateId) ?? null;
}

// ──────────────────────────────────────────────────────────
// 연작(StorySeries) 골격 — Phase 1에서는 필드·자동 진행만, 본편 5편·광장 피날레·한 컷은 v3.0(Phase 4)
// ──────────────────────────────────────────────────────────

export interface StorySeriesTemplate {
  templateId: string;
  title: string;
  totalEpisodes: number;
  /** 편별 공개 일차 오프셋 (startedDay 기준) */
  episodeOffsets: number[];
  /** 이 가게들이 모두 열려야 시작할 수 있다 */
  requires: WorkKind[];
  episodes: Array<{ line: string; jobId?: WorkKind | null }>;
}

/** 테스트용 최소 연작 1편 — 게임 속 날짜만 쓴다 */
export const MIN_SERIES_TEMPLATE: StorySeriesTemplate = {
  templateId: 'series-mini-harvest',
  title: '첫 수확 감사 피크닉',
  totalEpisodes: 3,
  episodeOffsets: [0, 1, 2],
  requires: ['farmer'],
  episodes: [
    { line: '첫 수확이 빨갛게 익었어요!', jobId: 'farmer' },
    { line: '이웃들이 수확을 같이 나눠요.', jobId: 'farmer' },
    { line: '광장에서 작은 수확 피크닉을 열어요.', jobId: 'farmer' },
  ],
};

export const SERIES_TEMPLATES: StorySeriesTemplate[] = [MIN_SERIES_TEMPLATE];

export function seriesTemplateOf(templateId: string): StorySeriesTemplate | null {
  return SERIES_TEMPLATES.find((t) => t.templateId === templateId) ?? null;
}

/** 첫 인사 이야기의 템플릿 id — 직업별 */
export function firstGreetingTemplateId(jobId: JobId): string {
  return `${FIRST_GREETING_TEMPLATE_ID}-${jobId}`;
}
