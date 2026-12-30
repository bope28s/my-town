import type { AccessoryId, AccessorySlot, HairStyleId, OutfitStyleId, ResidentAppearance } from './types';

/** 옷 색 팔레트 값 — render/resident.ts 의 OUTFIT_* 상수와 같은 값 (순수 도메인 모듈이라 중복 정의) */
const OUTFIT_DEFAULT_COLOR = '#E8B6B5';
const OUTFIT_WHITE_COLOR = '#F8F4EC';

/** 부위별 소품 맵 → 저장용 외형 필드(맵 + 옛 호환 대표 1개) */
function withAccessories(map: Partial<Record<AccessorySlot, AccessoryId>>): Pick<ResidentAppearance, 'accessory' | 'accessories'> {
  const order: AccessorySlot[] = ['head', 'face', 'neck', 'bag'];
  const accessories: Partial<Record<AccessorySlot, AccessoryId>> = {};
  for (const s of order) if (map[s]) accessories[s] = map[s];
  const primary = order.map((s) => accessories[s]).find((v): v is AccessoryId => !!v) ?? 'none';
  return { accessory: primary, accessories };
}

/** 라운드10-2차 — 7개 가게 전담 크루의 전용 외형 (헤어·복장·소품·색감을 모두 다르게) */
export interface CrewLook {
  hairStyle: HairStyleId;
  hairColor: string;
  outfitStyle: OutfitStyleId;
  outfitColor: string;
  accessories: Partial<Record<AccessorySlot, AccessoryId>>;
  expression: 'smile' | 'eyeSmile' | 'bigSmile';
  /** 한 줄 소개 (크루 말풍선·기본 외형 안내) */
  tagline: string;
}

export const CREW_LOOKS: Record<string, CrewLook> = {
  // 제빵사 콩이 — 동그리 머리 · 조리복(살구빛) · 제빵사 모자
  baker: {
    hairStyle: 'bun',
    hairColor: '#8A5E45',
    outfitStyle: 'baker_chef',
    outfitColor: '#E0B394',
    accessories: { head: 'baker_hat' },
    expression: 'smile',
    tagline: '갓 구운 빵 냄새가 솔솔 ~ 제빵사 모자와 조리복',
  },
  // 플로리스트 루루 — 양갈래(분홍) · 꽃 원피스 · 꽃 화관
  florist: {
    hairStyle: 'ponytail',
    hairColor: '#D49AA8',
    outfitStyle: 'dress',
    outfitColor: '#E8B6B5',
    accessories: { head: 'flower_crown' },
    expression: 'eyeSmile',
    tagline: '꽃밭에서 온 친구 · 꽃 화관과 분홍 원피스',
  },
  // 수의사 보리 — 짧은 머리(밤색) · 하얀 의사 가운 · 청진기
  vet: {
    hairStyle: 'short',
    hairColor: '#5A463C',
    outfitStyle: 'vet_coat',
    outfitColor: OUTFIT_WHITE_COLOR,
    accessories: { neck: 'stethoscope' },
    expression: 'smile',
    tagline: '동물을 돌보는 다정한 의사 · 청진기가 목에',
  },
  // 패션디자이너 별이 — 긴 웨이브(흑발) · 보라빛 남방 · 머리핀 + 리본 브로치
  fashion: {
    hairStyle: 'long',
    hairColor: '#3F3A38',
    outfitStyle: 'shirt',
    outfitColor: '#C2B1DA',
    accessories: { head: 'hairpin', neck: 'ribbon_brooch' },
    expression: 'eyeSmile',
    tagline: '멋을 아는 디자이너 · 머리핀과 리본 브로치를 함께',
  },
  // 예술가 그림이 — 단발(파랑) · 물감 묻은 멜빵(노랑) · 베레모
  artist: {
    hairStyle: 'bob',
    hairColor: '#93AFC8',
    outfitStyle: 'overalls',
    outfitColor: '#E3CB97',
    accessories: { head: 'beret' },
    expression: 'eyeSmile',
    tagline: '물감 범벅 베레모 화가 · 노란 멜빵 작업복',
  },
  // 농부 단비 — 옆가르마(금발) · 민트 티셔츠 · 밀짚모자
  farmer: {
    hairStyle: 'side',
    hairColor: '#D9B577',
    outfitStyle: 'tee',
    outfitColor: '#A8BCA1',
    accessories: { head: 'straw_hat' },
    expression: 'eyeSmile',
    tagline: '햇살 아래 텃밭지기 · 밀짚모자와 민트 티셔츠',
  },
  // 작곡가 도레미 — 곱슬머리(별빛 보라) · 하늘빛 니트 · 음표 머리핀 + 동그란 안경
  composer: {
    hairStyle: 'curly',
    hairColor: '#7C6BB3',
    outfitStyle: 'sweater',
    outfitColor: '#9DBBD1',
    accessories: { head: 'hairpin', face: 'glasses' },
    expression: 'eyeSmile',
    tagline: '별빛 음악실의 작곡가 · 곱슬머리에 안경, 음표 머리핀',
  },
  // 별지기 루나 — 스포츠머리(별빛 보라) · 보랏빛 조끼 · 머리핀 + 별 도구 가방
  stargazer: {
    hairStyle: 'buzz',
    hairColor: '#7C6BB3',
    outfitStyle: 'vest',
    outfitColor: '#C2B1DA',
    accessories: { head: 'hairpin', bag: 'bag' },
    expression: 'eyeSmile',
    tagline: '별빛 천문대의 별지기 · 보랏빛 조끼에 머리핀, 별 도구 가방',
  },
  // 교사 초롱 — 동그리 머리(고동색) · 노란 후드 · 동그란 안경 + 책 가방
  teacher: {
    hairStyle: 'bun',
    hairColor: '#8A5E45',
    outfitStyle: 'hoodie',
    outfitColor: '#E3CB97',
    accessories: { face: 'glasses', bag: 'bag' },
    expression: 'bigSmile',
    tagline: '무지개 학교의 선생님 · 동그란 안경과 노란 후드, 책 가방',
  },
  // 호텔리어 하늬 — 긴 웨이브(밤색) · 하늘빛 앞치마 · 리본 브로치 + 객실 열쇠 가방
  hotelier: {
    hairStyle: 'long',
    hairColor: '#5A463C',
    outfitStyle: 'baker_apron',
    outfitColor: '#9DBBD1',
    accessories: { neck: 'ribbon_brooch', bag: 'bag' },
    expression: 'eyeSmile',
    tagline: '구름 호텔의 호텔리어 · 하늘빛 앞치마에 리본 브로치, 객실 열쇠 가방',
  },
};

/**
 * 직업별 기본 의상 세팅 — 빈터에 가게를 고르면 그 가게 전담 크루의 전용 외형으로 꾸미기를 시작한다.
 *  v3 8단계 — 호텔리어까지 10개 가게(제빵·꽃집·동물병원·부티크·화실·농장·음악실·천문대·학교·호텔)는 헤어·복장·소품·색감 조합이 모두 다르다.
 *  꾸미기 화면에서 머리·옷·색상·소품은 언제든 자유롭게 바꿀 수 있다.
 */
export function defaultAppearanceForJob(jobId: string): ResidentAppearance {
  const base: ResidentAppearance = {
    skin: '#FBE3CE',
    hairStyle: 'bob',
    hairColor: '#8A5E45',
    outfitStyle: 'dress',
    outfitColor: OUTFIT_DEFAULT_COLOR,
    faceShape: 'round',
    eyeStyle: 'round',
    noseStyle: 'dot',
    mouthStyle: 'smile',
    earStyle: 'round',
    ...withAccessories({}),
  };
  const look = CREW_LOOKS[jobId];
  if (look) {
    return {
      ...base,
      hairStyle: look.hairStyle,
      hairColor: look.hairColor,
      outfitStyle: look.outfitStyle,
      outfitColor: look.outfitColor,
      expression: look.expression,
      ...withAccessories(look.accessories),
    };
  }
  return base;
}

/**
 * v3 5단계 — 직업에 묶이지 않은 '마을 주인공'의 기본 모습.
 *  새 마을을 시작할 때 특정 가게 옷이 아니라 가장 기본 옷(분홍 원피스)으로 시작해,
 *  어떤 가게에 들어가도 '나'로서 어울리게 한다.
 */
export function defaultAppearanceForProtagonist(): ResidentAppearance {
  return {
    skin: '#FBE3CE',
    hairStyle: 'bob',
    hairColor: '#8A5E45',
    outfitStyle: 'dress',
    outfitColor: OUTFIT_DEFAULT_COLOR,
    faceShape: 'round',
    eyeStyle: 'round',
    noseStyle: 'dot',
    mouthStyle: 'smile',
    earStyle: 'round',
    ...withAccessories({}),
  };
}
