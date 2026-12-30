import type { ResidentAppearance, WorkKind } from '../domain/types';
import { josa } from '../domain/josa';

/**
 * v3 4단계 — 외부 방문 손님 풀(10명).
 * 새 전신 원화 없이 기존 주민 파츠(머리·의상·모자·표정·피부)를 재조합한 경량 손님이며,
 * 일부는 동물병원 동물 친구(pet: dog/cat/rabbit)를 데리고 다닌다.
 * 마을 지도에 동시에 보이는 외부 손님은 최대 MAX_VILLAGE_GUESTS(3명)로 제한한다.
 */
export interface GuestDef {
  id: string;
  name: string;
  appearance: ResidentAppearance;
  /** 진열 작품·가게 분위기에 끌리는 취향 */
  likesKind: WorkKind;
  /** 좋아하는 것 한 줄 (예: '딸기 쿠키') */
  likesLabel: string;
  /** 처음 만났을 때 인사 */
  greeting: string;
  /** 지난번 작품을 기억해 하는 한마디의 끝부분 (예: '정말 맛있었어!') */
  memoryTail: string;
  /** 정을 나눴을 때 감사 인사 */
  thanks: string;
  /** 3회 단골이 됐을 때 한마디 */
  regularLine: string;
  /** 처음부터 방문 가능한 기본 손님 */
  starter?: boolean;
  /** 단골 3회 달성 시 소개할 새 친구 id (없으면 다음 잠긴 손님) */
  introduces?: string;
  /** 데리고 다니는 동물 친구 (동물병원 에셋 이름) */
  pet?: 'dog' | 'cat' | 'rabbit' | null;
}

export const GUEST_POOL: GuestDef[] = [
  {
    id: 'g_dalcom',
    name: '달콤이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bun', hairColor: '#8A5E45', outfitStyle: 'baker_apron', outfitColor: '#E8B6B5', accessory: 'baker_hat', expression: 'bigSmile' },
    likesKind: 'baker',
    likesLabel: '딸기 쿠키',
    greeting: '안녕! 나는 달콤이야. 고소한 냄새가 나서 놀러 왔어!',
    memoryTail: '정말 맛있었어!',
    thanks: '와아, 정말 맛있겠다! 고마워!',
    regularLine: '이제 단짝 단골 친구야! 내가 제일 좋아하는 가게야!',
    starter: true,
    introduces: 'g_seolgi',
    pet: null,
  },
  {
    id: 'g_kkotnimi',
    name: '꽃님이',
    appearance: { skin: '#FBE3CE', hairStyle: 'long', hairColor: '#5A463C', outfitStyle: 'dress', outfitColor: '#A8BCA1', accessory: 'flower_crown', expression: 'eyeSmile' },
    likesKind: 'florist',
    likesLabel: '꽃다발',
    greeting: '안녕! 나는 꽃님이야. 예쁜 꽃 향기를 따라왔어!',
    memoryTail: '정말 예뻤어!',
    thanks: '우와, 꽃 냄새가 솔솔~ 정말 예뻐! 고마워!',
    regularLine: '이제 꽃 단골 친구야! 우리 우주만큼 예쁜 가게야!',
    starter: true,
    introduces: 'g_nabi',
    pet: null,
  },
  {
    id: 'g_haepi',
    name: '해피',
    appearance: { skin: '#FBE3CE', hairStyle: 'short', hairColor: '#8A5E45', outfitStyle: 'tee', outfitColor: '#9DBBD1', accessory: 'glasses', expression: 'bigSmile' },
    likesKind: 'vet',
    likesLabel: '케어 카드',
    greeting: '안녕! 나는 해피야. 아픈 동물 친구를 돌봐 준다며?',
    memoryTail: '정말 따뜻했어!',
    thanks: '우와, 동물 친구가 건강해졌어! 고마워!',
    regularLine: '이제 동물 친구들의 단골 친구야! 항상 고마워!',
    starter: true,
    introduces: 'g_kongdol',
    pet: 'dog',
  },
  {
    id: 'g_banjjagi',
    name: '반짝이',
    appearance: { skin: '#FBE3CE', hairStyle: 'ponytail', hairColor: '#3F3A38', outfitStyle: 'overalls', outfitColor: '#C2B1DA', accessory: 'ribbon_brooch', expression: 'eyeSmile' },
    likesKind: 'fashion',
    likesLabel: '멋진 옷',
    greeting: '안녕! 나는 반짝이야. 멋진 옷이 눈에 띄어서 왔어!',
    memoryTail: '정말 멋졌어!',
    thanks: '와아, 이 옷 나도 입어 보고 싶어! 고마워!',
    regularLine: '이제 패션 단짝 단골 친구야! 여기가 나의 패션 성지야!',
    starter: true,
    introduces: 'g_yeppeong',
    pet: null,
  },
  {
    id: 'g_seolgi',
    name: '설기',
    appearance: { skin: '#FBE3CE', hairStyle: 'short', hairColor: '#D49AA8', outfitStyle: 'hoodie', outfitColor: '#E3CB97', accessory: 'hairpin', expression: 'smile' },
    likesKind: 'baker',
    likesLabel: '별사탕 쿠키',
    greeting: '나는 설기야! 달콤이한테 소문 듣고 놀러 왔어!',
    memoryTail: '정말 달콤했어!',
    thanks: '냠냠! 별사탕처럼 행복해졌어! 고마워!',
    regularLine: '단골 도장 세 개! 이제 우리 가족 같은 친구야!',
    starter: false,
    introduces: 'g_haessal',
    pet: null,
  },
  {
    id: 'g_nabi',
    name: '나비',
    appearance: { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#3F3A38', outfitStyle: 'dress', outfitColor: '#E8B6B5', accessory: 'beret', expression: 'bigSmile' },
    likesKind: 'florist',
    likesLabel: '튤립 화분',
    greeting: '나는 나비야! 꽃님이가 알려 줬어. 여기 꽃이 많다며?',
    memoryTail: '정말 사랑스러웠어!',
    thanks: '꽃처럼 환하게 웃게 됐어! 고마워!',
    regularLine: '단골 도장 세 개! 꽃 단골 친구가 됐어!',
    starter: false,
    introduces: 'g_gureum',
    pet: null,
  },
  {
    id: 'g_kongdol',
    name: '콩돌이',
    appearance: { skin: '#F1CCA9', hairStyle: 'short', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#A8BCA1', accessory: 'none', expression: 'eyeSmile' },
    likesKind: 'vet',
    likesLabel: '아기 토끼 카드',
    greeting: '나는 콩돌이야. 토끼 친구가 아파서 잘 고쳐 주는 곳을 찾았어!',
    memoryTail: '정말 든든했어!',
    thanks: '토끼가 다시 폴짝폴짝 뛰어! 고마워!',
    regularLine: '단골 도장 세 개! 이제 우리 토끼의 주치의야!',
    starter: false,
    introduces: 'g_haessal',
    pet: 'rabbit',
  },
  {
    id: 'g_yeppeong',
    name: '예쁨이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#93AFC8', outfitStyle: 'dress', outfitColor: '#F8F4EC', accessory: 'ribbon_brooch', expression: 'smile' },
    likesKind: 'fashion',
    likesLabel: '리본 옷',
    greeting: '나는 예쁨이야! 반짝이가 여기 옷이 예쁘다고 했어!',
    memoryTail: '정말 예뻤어!',
    thanks: '리본처럼 반짝반짝 예뻐! 고마워!',
    regularLine: '단골 도장 세 개! 나의 패션 친구야!',
    starter: false,
    introduces: 'g_gureum',
    pet: null,
  },
  {
    id: 'g_haessal',
    name: '햇살이',
    appearance: { skin: '#F1CCA9', hairStyle: 'long', hairColor: '#D9B577', outfitStyle: 'tee', outfitColor: '#E0B394', accessory: 'none', expression: 'bigSmile' },
    likesKind: 'baker',
    likesLabel: '꿀빛 토스트',
    greeting: '나는 햇살이야! 따뜻한 빵 냄새에 이끌려 왔어!',
    memoryTail: '정말 포근했어!',
    thanks: '햇살처럼 따뜻해! 고마워!',
    regularLine: '단골 도장 세 개! 매일 아침 들르고 싶어!',
    starter: false,
    introduces: 'g_seolgi',
    pet: null,
  },
  {
    id: 'g_gureum',
    name: '구름이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bun', hairColor: '#93AFC8', outfitStyle: 'hoodie', outfitColor: '#9DBBD1', accessory: 'beret', expression: 'eyeSmile' },
    likesKind: 'fashion',
    likesLabel: '하늘빛 모자',
    greeting: '나는 구름이야! 하늘처럼 예쁜 옷을 구경하러 왔어!',
    memoryTail: '정말 포근했어!',
    thanks: '구름처럼 폭신한 기분이야! 고마워!',
    regularLine: '단골 도장 세 개! 마음이 구름처럼 뭉글뭉글해!',
    starter: false,
    introduces: 'g_yeppeong',
    pet: 'cat',
  },
  // ── v3 6단계: 예술가 화실(그림)을 좋아하는 취향 손님 2명 ──
  {
    id: 'g_allok',
    name: '알록이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'overalls', outfitColor: '#E3CB97', accessory: 'beret', expression: 'bigSmile' },
    likesKind: 'artist',
    likesLabel: '알록 그림',
    greeting: '안녕! 나는 알록이야. 알록달록한 그림이 보고 싶어서 왔어!',
    memoryTail: '정말 알록달록했어!',
    thanks: '와아, 물감 냄새가 솔솔~ 정말 멋져! 고마워!',
    regularLine: '이제 그림 단짝 단골 친구야! 이 화실이 제일 좋아!',
    starter: false,
    introduces: 'g_saekdong',
    pet: null,
  },
  {
    id: 'g_saekdong',
    name: '색동이',
    appearance: { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#3F3A38', outfitStyle: 'tee', outfitColor: '#F28FA8', accessory: 'hairpin', expression: 'eyeSmile' },
    likesKind: 'artist',
    likesLabel: '반짝 액자 그림',
    greeting: '나는 색동이야! 알록이가 여기 그림이 멋지다고 알려 줬어!',
    memoryTail: '정말 반짝반짝했어!',
    thanks: '이 그림 액자에 걸어 두고 싶어! 고마워!',
    regularLine: '단골 도장 세 개! 우리 집 화랑에 걸고 싶어!',
    starter: false,
    pet: null,
  },
  // ── v3 7단계: 농부 햇살 농장(채소·작물)을 좋아하는 취향 손님 2명 ──
  {
    id: 'g_ssakssak',
    name: '새싹이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#6B4F3A', outfitStyle: 'overalls', outfitColor: '#A8BCA1', accessory: 'straw_hat', expression: 'bigSmile' },
    likesKind: 'farmer',
    likesLabel: '싱싱한 채소 바구니',
    greeting: '안녕! 나는 새싹이야. 싱싱한 채소 냄새가 솔솔 나서 왔어!',
    memoryTail: '정말 싱싱했어!',
    thanks: '와아, 방금 딴 것처럼 싱싱해! 고마워!',
    regularLine: '이제 텃밭 단짝 단골 친구야! 매일 아침 들르고 싶어!',
    starter: false,
    introduces: 'g_yeolmae',
    pet: null,
  },
  {
    id: 'g_yeolmae',
    name: '열매',
    appearance: { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#5A463C', outfitStyle: 'tee', outfitColor: '#F0D58C', accessory: 'hairpin', expression: 'eyeSmile' },
    likesKind: 'farmer',
    likesLabel: '알찬 수확 바구니',
    greeting: '나는 열매야! 새싹이가 여기 채소가 맛있다고 알려 줬어!',
    memoryTail: '정말 탐스러웠어!',
    thanks: '이 바구니 시장에 내놓고 싶어! 고마워!',
    regularLine: '단골 도장 세 개! 우리 집 식탁에 올리고 싶어!',
    starter: false,
    introduces: 'g_rideum',
    pet: null,
  },
  // ── v3 8단계: 작곡가 별빛 음악실(멜로디·음악)을 좋아하는 취향 손님 2명 ──
  {
    id: 'g_rideum',
    name: '리듬이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bun', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#C2B1DA', accessory: 'ribbon_brooch', expression: 'bigSmile' },
    likesKind: 'composer',
    likesLabel: '반짝이는 멜로디',
    greeting: '안녕! 나는 리듬이야. 반짝이는 멜로디가 들려서 놀러 왔어!',
    memoryTail: '정말 반짝반짝했어!',
    thanks: '와아, 콧노래가 저절로 나와! 고마워!',
    regularLine: '이제 음악 단짝 단골 친구야! 매일 들으러 올래!',
    starter: false,
    introduces: 'g_melody',
    pet: null,
  },
  {
    id: 'g_melody',
    name: '멜로디',
    appearance: { skin: '#F1CCA9', hairStyle: 'long', hairColor: '#D49AA8', outfitStyle: 'dress', outfitColor: '#9DBBD1', accessory: 'hairpin', expression: 'eyeSmile' },
    likesKind: 'composer',
    likesLabel: '포근한 오르골 곡',
    greeting: '나는 멜로디야! 리듬이가 여기 음악이 좋다고 알려 줬어!',
    memoryTail: '정말 포근했어!',
    thanks: '이 멜로디로 오늘 하루가 행복해졌어! 고마워!',
    regularLine: '단골 도장 세 개! 우리 집 음악회에 꼭 초대할게!',
    starter: false,
    introduces: 'g_dalbit',
    pet: null,
  },
  // ── 신규 직업 ① 별지기 별빛 천문대(별자리·별빛 그릇)를 좋아하는 취향 손님 2명 ──
  {
    id: 'g_dalbit',
    name: '달빛이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bun', hairColor: '#4E4A8A', outfitStyle: 'hoodie', outfitColor: '#8E86D8', accessory: 'hairpin', expression: 'eyeSmile' },
    likesKind: 'stargazer',
    likesLabel: '반짝이는 별자리',
    greeting: '안녕! 나는 달빛이야. 반짝이는 별자리가 보여서 놀러 왔어!',
    memoryTail: '정말 신비로웠어!',
    thanks: '와아, 별이 반짝반짝! 밤하늘을 선물 받은 기분이야!',
    regularLine: '이제 별지기 단짝 단골 친구야! 매일 밤 별 보러 올래!',
    starter: false,
    introduces: 'g_byeolsong',
    pet: null,
  },
  {
    id: 'g_byeolsong',
    name: '별송이',
    appearance: { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#34305F', outfitStyle: 'dress', outfitColor: '#5A5FB0', accessory: 'flower_crown', expression: 'bigSmile' },
    likesKind: 'stargazer',
    likesLabel: '별빛 유리병',
    greeting: '나는 별송이야! 달빛이가 여기 별빛 그릇이 멋지다고 알려 줬어!',
    memoryTail: '정말 반짝반짝했어!',
    thanks: '이 별빛 그릇을 내 방 창가에 놓을래! 고마워!',
    regularLine: '단골 도장 세 개! 우리 집 밤 풍경에 꼭 걸어 둘게!',
    starter: false,
    introduces: 'g_story',
    pet: null,
  },
  // ── 신규 직업 ② 교사 무지개 학교(3컷 동화·그림책)를 좋아하는 취향 손님 2명 ──
  {
    id: 'g_story',
    name: '이야기',
    appearance: { skin: '#FBE3CE', hairStyle: 'short', hairColor: '#6B4B3A', outfitStyle: 'hoodie', outfitColor: '#F2B84B', accessory: 'glasses', expression: 'eyeSmile' },
    likesKind: 'teacher',
    likesLabel: '반짝 3컷 동화',
    greeting: '안녕! 나는 이야기야. 별송이가 여기 3컷 동화가 멋지다고 알려 줬어!',
    memoryTail: '정말 재미있었어!',
    thanks: '와아, 내가 좋아하는 동화책을 선물 받은 기분이야! 고마워!',
    regularLine: '이제 무지개 학교 단짝 단골 친구야! 매일 동화 들으러 올래!',
    starter: false,
    introduces: 'g_donghwa',
    pet: null,
  },
  {
    id: 'g_donghwa',
    name: '동화',
    appearance: { skin: '#F1CCA9', hairStyle: 'bob', hairColor: '#B9763D', outfitStyle: 'tee', outfitColor: '#F3D27A', accessory: 'hairpin', expression: 'bigSmile' },
    likesKind: 'teacher',
    likesLabel: '반짝 그림책 표지',
    greeting: '나는 동화야! 이야기가 여기 그림책 표지가 반짝인다고 했어!',
    memoryTail: '정말 반짝반짝했어!',
    thanks: '이 그림책을 내 책상 위에 제일 먼저 놓을래! 고마워!',
    regularLine: '단골 도장 세 개! 다음엔 내 친구들도 다 데려올게!',
    starter: false,
    introduces: 'g_pogeun',
    pet: null,
  },
  // ── 신규 직업 ③ 호텔리어 구름 호텔(객실·웰컴 카드)을 좋아하는 취향 손님 2명 ──
  {
    id: 'g_pogeun',
    name: '포근이',
    appearance: { skin: '#FBE3CE', hairStyle: 'bun', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#9DBBD1', accessory: 'ribbon_brooch', expression: 'eyeSmile' },
    likesKind: 'hotelier',
    likesLabel: '포근한 구름 호텔 객실',
    greeting: '안녕! 나는 포근이야. 동화가 구름 호텔 객실이 포근하다고 알려 줬어!',
    memoryTail: '정말 포근했어!',
    thanks: '와아, 구름처럼 폭신한 객실에서 자고 싶어! 고마워!',
    regularLine: '이제 구름 호텔 단짝 단골 친구야! 매일 놀러 올래!',
    starter: false,
    introduces: 'g_kkumdol',
    pet: null,
  },
  {
    id: 'g_kkumdol',
    name: '꿈돌이',
    appearance: { skin: '#F1CCA9', hairStyle: 'short', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#E8B6B5', accessory: 'bag', expression: 'bigSmile' },
    likesKind: 'hotelier',
    likesLabel: '웰컴 카드와 객실 열쇠',
    greeting: '나는 꿈돌이야! 포근이가 여기 웰컴 카드가 정말 반짝인다고 했어!',
    memoryTail: '정말 반짝반짝했어!',
    thanks: '이 열쇠와 웰컴 카드를 내 방 벽에 꼭 걸어 둘게! 고마워!',
    regularLine: '단골 도장 세 개! 다음엔 내 친구들도 다 데려올게!',
    starter: false,
    pet: null,
  },
];

export const GUEST_BY_ID: Record<string, GuestDef> = Object.fromEntries(GUEST_POOL.map((g) => [g.id, g]));
export const STARTER_GUEST_IDS: string[] = GUEST_POOL.filter((g) => g.starter).map((g) => g.id);
/** 마을 지도에 동시에 보이는 외부 방문 손님 최대 수 */
export const MAX_VILLAGE_GUESTS = 3;
/** 단골 3회 달성 시 선물하는 희귀 가구 후보 (위에서부터 아직 안 연 것 하나를 준다) */
export const RARE_GIFT_ITEM_IDS = ['star_lamp', 'sofa', 'cat_tree', 'flower_stand', 'bookcase', 'mannequin', 'bunting', 'wall_shelf', 'balloon', 'teddy', 'lamp', 'cake_model'];

export function guestDefOf(id: string | null | undefined): GuestDef | null {
  return id ? GUEST_BY_ID[id] ?? null : null;
}

/** 취향 한 줄 — 손님이 어떤 진열 작품·가게 분위기에 끌렸는지 */
export function guestTasteLine(guest: GuestDef, jobName?: string): string {
  const where = jobName ? `${jobName} 가게` : '우리 마을';
  return `${guest.likesLabel}${josa(guest.likesLabel, '을/를')} 좋아해서 ${where}에 놀러 왔어요!`;
}
