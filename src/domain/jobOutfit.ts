import type { ResidentAppearance } from './types';

/** 옷 색 팔레트 값 — render/resident.ts 의 OUTFIT_* 상수와 같은 값 (순수 도메인 모듈이라 중복 정의) */
const OUTFIT_DEFAULT_COLOR = '#E8B6B5';
const OUTFIT_WHITE_COLOR = '#F8F4EC';

/**
 * 직업별 기본 의상 세팅 — 빈터에 가게를 고르면 그 가게에 어울리는 옷을 입은 채로 캐릭터 꾸미기를 시작한다.
 *  동물병원 = 하얀 의사 가운(vet_coat + 하양) · 빵집 = 제빵사 앞치마 · 꽃집 = 플로리스트 분홍 원피스 ·
 *  부티크 = 패션디자이너 보라 원피스. 꾸미기 화면에서 머리·옷·색상은 언제든 자유롭게 바꿀 수 있다.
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
    accessory: 'none',
  };
  if (jobId === 'vet') return { ...base, outfitStyle: 'vet_coat', outfitColor: OUTFIT_WHITE_COLOR };
  if (jobId === 'baker') return { ...base, outfitStyle: 'baker_apron', outfitColor: '#E0B394' };
  if (jobId === 'florist') return { ...base, outfitStyle: 'dress', outfitColor: '#E8B6B5' };
  if (jobId === 'fashion') return { ...base, outfitStyle: 'dress', outfitColor: '#C2B1DA' };
  // v3 6단계 예술가 — 화실 작업복(멜빵 옷)에 물감이 묻은 듯한 살구빛, 베레모
  if (jobId === 'artist') return { ...base, outfitStyle: 'overalls', outfitColor: '#E3CB97', accessory: 'beret' };
  // v3 7단계 농부 — 텃밭 멜빵 옷(세이지빛)에 밀짚모자
  if (jobId === 'farmer') return { ...base, outfitStyle: 'overalls', outfitColor: '#A8BCA1', accessory: 'straw_hat' };
  // v3 8단계 작곡가 — 라벤더빛 음악회 드레스에 베레모
  if (jobId === 'composer') return { ...base, outfitStyle: 'dress', outfitColor: '#C2B1DA', accessory: 'beret' };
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
    accessory: 'none',
  };
}
