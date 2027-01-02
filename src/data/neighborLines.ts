/**
 * v2.2 (Phase 1 · 축 4-2/4-5) — 단짝이 아닌 ‘다른 이웃’과의 일반 교류 대사, 그리고 보상·부탁 없는 일상 장면 대사.
 *
 * 고정 단짝 5쌍은 ‘특별한 사이’일 뿐, 교류는 거기에 갇히지 않는다.
 * 직업 쌍마다 조금씩 다른 놀러 가기 대사 + 어느 쌍에나 어울리는 공용 대사 + 광장 벤치 수다·음악 감상 대사를 둔다.
 * 문장 안의 `{shop}` 은 상대 가게 이름, `{name}` 은 상대 크루 이름으로 바꿔 읽는다.
 */
import type { WorkKind } from '../domain/types';

export interface NeighborPairLines {
  /** 놀러 간 크루가 건네는 말 */
  visitor: string;
  /** 맞아 주는 크루의 대답 */
  host: string;
  /** 한 번 더 주고받는 말 (선택) */
  visitor2?: string;
}

/** 직업 쌍(놀러 가는 직업 → 놀러 받는 직업)별 일반 교류 대사 */
const PAIR_LINES: Record<string, NeighborPairLines> = {
  'teacher>florist': { visitor: '안녕! 예쁜 꽃 구경하러 왔어요.', host: '어서 와요! 오늘 꽃이 정말 예뻐요.', visitor2: '아이들에게 들려줄 이야깃거리가 생겼어요!' },
  'farmer>baker': { visitor: '오늘 딸기 좋던데! 빵에 넣어 볼래?', host: '어서 와! 방금 구운 빵 냄새가 솔솔~', visitor2: '빵이랑 딸기, 정말 잘 어울려!' },
  'vet>teacher': { visitor: '오늘 아기 토끼 이야기 들으러 왔어요.', host: '마침 아이들 들려줄 동화를 골라 봐요.', visitor2: '동물 친구 이야기가 동화가 되다니 신나요!' },
  'artist>fashion': { visitor: '이 색, 옷으로 만들면 정말 예쁠 것 같아!', host: '와, 그 색 정말 반짝여요. 같이 골라 봐요!', visitor2: '그림 속 색을 옷에 담아도 좋겠어!' },
  'composer>stargazer': { visitor: '어젯밤 별 이야기 들으러 왔어!', host: '마침 새 별자리를 찾았어. 같이 볼래?', visitor2: '이 별자리엔 어떤 노래가 어울릴까?' },
  'stargazer>composer': { visitor: '별빛 노래가 듣고 싶어서 왔어요.', host: '마침 멜로디가 떠올랐어. 들어 볼래요?', visitor2: '음표가 별처럼 반짝여요!' },
  'hotelier>florist': { visitor: '로비에 놓을 꽃을 찾으러 왔어요.', host: '어서 와요! 로비에 어울리는 꽃을 골라 봐요.', visitor2: '손님이 꽃향기에 반할 거예요!' },
  'florist>artist': { visitor: '전에 그린 꽃 그림이 보고 싶어서 왔어!', host: '마침 꽃 색을 그리고 있었어. 어때?', visitor2: '그림 속 꽃이 정말 살아있는 것 같아!' },
  'fashion>hotelier': { visitor: '호텔 유니폼 이야기하러 왔어요.', host: '어서 와요! 단정한 유니폼을 같이 골라 봐요.', visitor2: '이 옷이면 손님을 반갑게 맞이할 수 있겠어요!' },
  'baker>farmer': { visitor: '빵에 넣을 딸기 보러 왔어!', host: '안녕! 오늘 딸기가 아주 잘 익었어.', visitor2: '이 딸기면 케이크가 정말 맛있겠다!' },
  'teacher>artist': { visitor: '동화에 넣을 그림을 보러 왔어요.', host: '마침 새 그림을 그렸어. 구경해요!', visitor2: '이 그림이면 아이들이 좋아하겠어요!' },
  'vet>farmer': { visitor: '채소가 얼마나 자랐는지 보러 왔어!', host: '싱싱하게 잘 자랐어. 한번 봐!', visitor2: '동물 친구들이 좋아할 채소가 잔뜩이네!' },
  'composer>baker': { visitor: '빵 냄새에 반해서 왔어요!', host: '갓 구운 빵이에요. 냄새가 음악 같지요?', visitor2: '이 냄새로 노래를 지어도 되겠어요!' },
};

/** 직업 쌍 전용 대사가 없을 때 쓰는 공용 대사 (결정적으로 고른다) */
const GENERIC_LINES: NeighborPairLines[] = [
  { visitor: '안녕! 오늘 {shop} 구경하러 왔어.', host: '어서 와! 마침 너를 생각했어.', visitor2: '여기 구경하는 게 참 즐거워!' },
  { visitor: '안녕! {shop}에 들러 볼까 해서 왔어.', host: '잘 왔어! 같이 이야기해.', visitor2: '다음엔 나도 우리 가게에 초대할게!' },
  { visitor: '{shop} 소문을 듣고 왔어!', host: '와, 반가워! 오늘은 어떤 게 궁금해?', visitor2: '정말 멋진 가게구나!' },
  { visitor: '잠깐 들렀어. 오늘 기분 어때?', host: '덕분에 기분이 좋아졌어!', visitor2: '같이 이야기하니 시간이 금방 가!' },
];

/** 광장 벤치 수다 — 두 크루가 나란히 앉아 주고받는 한 마디 (결정적 순환) */
export const PLAZA_CHAT_LINES: Array<{ a: string; b: string }> = [
  { a: '오늘 광장 햇살이 참 좋다, 그치?', b: '맞아! 여기 앉아 있으면 마음이 편안해져.' },
  { a: '아까 지나가는 구름이 고양이처럼 생겼어!', b: '헤헤, 나도 봤어! 정말 귀여웠지.' },
  { a: '오늘 마을에 새 소식 있던데, 들었어?', b: '응! 친구들이랑 같이 하면 더 재밌을 것 같아.' },
  { a: '우리 가게 손님이 칭찬해 줬어!', b: '와, 축하해! 너 정말 열심히 했잖아.' },
  { a: '분수 물소리를 들으니 마음이 시원해.', b: '맞아, 여기가 마을에서 제일 좋은 자리야.' },
  { a: '오늘은 어떤 이야기가 생길까?', b: '둘러보면 재밌는 일이 꼭 하나씩 있더라!' },
];

/** 음악실 앞 감상 (D-3) — 음악을 들으며 건네는 말 */
export const MUSIC_LISTEN_LINES: string[] = [
  '와… 음표가 통통 튀는 게 들려!',
  '이 멜로디, 마음이 몽글몽글해져.',
  '조용히 눈을 감고 들어 보자…',
  '음악실 앞에 서 있으면 발걸음이 느려져.',
];

/** 선물 받은 옷을 입고 산책할 때 (D-4) */
export const OUTFIT_WALK_LINES: string[] = [
  '이 옷, 선물 받은 거야! 잘 어울려?',
  '새 옷을 입고 걸으니 날아갈 것 같아!',
  '광장을 한 바퀴 돌아 봐야지!',
];

/** 저녁 귀가 인사 (D-5) */
export const EVENING_HOME_LINES: string[] = [
  '오늘도 즐거웠어! 내일 또 만나.',
  '해가 지네. 가게로 돌아가 볼까?',
  '오늘 만든 것들, 내일도 기대돼!',
];

export function pairLinesFor(visitor: WorkKind, host: WorkKind, seed = 0): NeighborPairLines {
  const exact = PAIR_LINES[`${visitor}>${host}`];
  if (exact) return exact;
  return GENERIC_LINES[Math.abs(seed) % GENERIC_LINES.length];
}
