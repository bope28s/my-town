import type { JobId } from '../domain/types';
import { GROWTH_REWARDS } from './baker';

export interface JobGrowthReward {
  level: number;
  xpNeeded: number;
  recipe: { name: string; thumb: string };
  furniture: { name: string; itemId: string };
  outfit: { name: string; accessory: string };
}

/** 제빵사 보상 레시피 아이콘 → 실제로 있는 에셋 파일 (라운드13 — 없던 baker/cake.png 404 제거) */
const BAKER_RECIPE_THUMB: Record<string, string> = {
  cake: 'baker/dish-round.png',
};

export function bakerRecipeThumb(icon: string): string {
  return BAKER_RECIPE_THUMB[icon] ?? `baker/${icon}.png`;
}

export const JOB_GROWTH_REWARDS: Record<JobId, Record<number, JobGrowthReward>> = {
  baker: Object.fromEntries(
    Object.entries(GROWTH_REWARDS).map(([lv, r]) => [
      Number(lv),
      {
        level: r.level,
        xpNeeded: r.xpNeeded,
        recipe: { name: r.recipe.name, thumb: bakerRecipeThumb(r.recipe.icon) },
        furniture: r.furniture,
        outfit: r.outfit,
      },
    ]),
  ) as Record<number, JobGrowthReward>,
  florist: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '라벤더 리본 꽃다발', thumb: 'florist/ribbon-lavender.png' }, furniture: { name: '꽃 진열장', itemId: 'flower_display' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '해바라기 화분', thumb: 'florist/flower-sunflower.png' }, furniture: { name: '꽃 작업대', itemId: 'florist_table' }, outfit: { name: '베레모', accessory: 'beret' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '버터 리본 부케', thumb: 'florist/ribbon-butter.png' }, furniture: { name: '민트 물뿌리개', itemId: 'watering_can' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '축제 꽃바구니', thumb: 'florist/wrap-pink.png' }, furniture: { name: '해바라기 꽃대', itemId: 'blossom_stand' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
  vet: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '강아지 진찰 카드', thumb: 'vet/clue-fever.png' }, furniture: { name: '진찰대', itemId: 'exam_table' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '고양이 케어 카드', thumb: 'vet/card-paw.png' }, furniture: { name: '약품 선반', itemId: 'medicine_shelf' }, outfit: { name: '베레모', accessory: 'beret' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '토끼 회복 카드', thumb: 'vet/card-star.png' }, furniture: { name: '동물 침대', itemId: 'pet_bed' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '동물 건강 대장', thumb: 'vet/card-rainbow.png' }, furniture: { name: '캣타워', itemId: 'cat_tree' }, outfit: { name: '청진기', accessory: 'stethoscope' } },
  },
  fashion: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '도트 티셔츠', thumb: 'fashion/base-tee.png' }, furniture: { name: '재봉 작업대', itemId: 'sewing_table' }, outfit: { name: '베레모', accessory: 'beret' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '리본 원피스', thumb: 'fashion/base-dress.png' }, furniture: { name: '의상 진열대', itemId: 'outfit_display' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '와펜 재킷', thumb: 'fashion/base-jacket.png' }, furniture: { name: '마네킹', itemId: 'mannequin' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '축제 의상', thumb: 'fashion/base-hat.png' }, furniture: { name: '벽 거울', itemId: 'wall_mirror' }, outfit: { name: '리본 브로치', accessory: 'ribbon_brooch' } },
  },
  farmer: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '딸기 씨앗 봉지', thumb: 'farmer/crop-strawberry.png' }, furniture: { name: '씨앗 선반', itemId: 'seed_shelf' }, outfit: { name: '밀짚모자', accessory: 'straw_hat' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '당근 씨앗 봉지', thumb: 'farmer/crop-carrot.png' }, furniture: { name: '모종 진열대', itemId: 'sprout_stand' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '옥수수 씨앗 봉지', thumb: 'farmer/crop-corn.png' }, furniture: { name: '물뿌리개 수레', itemId: 'watering_cart' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '축제 수확 바구니', thumb: 'farmer/crop-sunflower.png' }, furniture: { name: '수확 작업대', itemId: 'harvest_table' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
  artist: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '별 스탬프 그림', thumb: 'artist/stamp-star.png' }, furniture: { name: '물감 진열대', itemId: 'paint_shelf' }, outfit: { name: '베레모', accessory: 'beret' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '나뭇잎 풍경화', thumb: 'artist/stamp-leaf.png' }, furniture: { name: '그림 작업대', itemId: 'art_table' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '반짝이 별밤 그림', thumb: 'artist/stamp-sparkle.png' }, furniture: { name: '물감 수레', itemId: 'paint_cart' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '축제 전시회 그림', thumb: 'artist/stamp-star.png' }, furniture: { name: '이젤', itemId: 'easel' }, outfit: { name: '리본 브로치', accessory: 'ribbon_brooch' } },
  },
  composer: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '별빛 레코드 앨범', thumb: 'furniture/gramophone.png' }, furniture: { name: '악보 진열대', itemId: 'music_shelf' }, outfit: { name: '음표 머리핀', accessory: 'hairpin' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '포근한 오르골 자장가', thumb: 'furniture/piano.png' }, furniture: { name: '작곡 책상', itemId: 'composing_desk' }, outfit: { name: '베레모', accessory: 'beret' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '신나는 실로폰 행진곡', thumb: 'furniture/music_shelf.png' }, furniture: { name: '축음기 스탠드', itemId: 'gramophone' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '별빛 축제 피날레 곡', thumb: 'furniture/composing_desk.png' }, furniture: { name: '피아노', itemId: 'piano' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
  // 신규 직업 ① 별지기(별빛 천문대)
  stargazer: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '반짝이는 별빛 유리병', thumb: 'stargazer/vessel-jar.png' }, furniture: { name: '별빛 진열대', itemId: 'star_shelf' }, outfit: { name: '별 머리핀', accessory: 'hairpin' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '초승달 별자리 모빌', thumb: 'stargazer/vessel-mobile.png' }, furniture: { name: '별지도 책상', itemId: 'starchart_desk' }, outfit: { name: '베레모', accessory: 'beret' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '따뜻한 별 등불', thumb: 'stargazer/vessel-lantern.png' }, furniture: { name: '천구의', itemId: 'celestial_globe' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '축제 별빛 천체도', thumb: 'stargazer/charm-comet.png' }, furniture: { name: '망원경', itemId: 'telescope' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
  firefighter: {},
  // 신규 직업 ② 교사(무지개 학교)
  teacher: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '반짝 3컷 동화책', thumb: 'teacher/place-cabin.png' }, furniture: { name: '동화 책꽂이', itemId: 'story_shelf' }, outfit: { name: '베레모', accessory: 'beret' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '구름 위 섬 이야기', thumb: 'teacher/place-cloud.png' }, furniture: { name: '칠판', itemId: 'chalkboard' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '밤하늘 열차 동화', thumb: 'teacher/place-train.png' }, furniture: { name: '인형극 무대', itemId: 'puppet_stage' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '무지개 언덕 축제 동화', thumb: 'teacher/place-hill.png' }, furniture: { name: '그림책 책상', itemId: 'story_desk' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
  // 신규 직업 ③ 호텔리어(구름 호텔)
  hotelier: {
    2: { level: 2, xpNeeded: 60, recipe: { name: '포근 햇살 객실 카드', thumb: 'hotelier/theme-sunny.png' }, furniture: { name: '객실 열쇠 진열대', itemId: 'key_rack' }, outfit: { name: '베레모', accessory: 'beret' } },
    3: { level: 3, xpNeeded: 160, recipe: { name: '별빛 구름 객실 카드', thumb: 'hotelier/theme-cloud.png' }, furniture: { name: '수화물 카트', itemId: 'luggage_cart' }, outfit: { name: '머리핀', accessory: 'hairpin' } },
    4: { level: 4, xpNeeded: 300, recipe: { name: '숲속 티룸 객실 카드', thumb: 'hotelier/theme-forest.png' }, furniture: { name: '로비 소파', itemId: 'lobby_sofa' }, outfit: { name: '작은 가방', accessory: 'bag' } },
    5: { level: 5, xpNeeded: 480, recipe: { name: '노을 바다 스위트 카드', thumb: 'hotelier/theme-sunset.png' }, furniture: { name: '리셉션 데스크', itemId: 'reception_desk' }, outfit: { name: '꽃 화관', accessory: 'flower_crown' } },
  },
};

const XP_THRESHOLDS = [0, 60, 160, 300, 480];

export function jobGrowthGoal(jobId: JobId, xp: number): { currentLevel: number; next: JobGrowthReward | null; xp: number; ratio: number; intoLevel: number; need: number } {
  let level = 1;
  for (let i = 0; i < XP_THRESHOLDS.length; i++) if (xp >= XP_THRESHOLDS[i]) level = i + 1;
  level = Math.min(level, 5);
  if (level >= 5) return { currentLevel: 5, next: null, xp, ratio: 1, intoLevel: xp - XP_THRESHOLDS[4], need: 1 };
  const cur = XP_THRESHOLDS[level - 1];
  const nxt = XP_THRESHOLDS[level];
  const table = JOB_GROWTH_REWARDS[jobId] ?? JOB_GROWTH_REWARDS.baker;
  return {
    currentLevel: level,
    next: table[level + 1] ?? null,
    xp,
    ratio: Math.max(0, Math.min(1, (xp - cur) / (nxt - cur))),
    intoLevel: xp - cur,
    need: nxt - cur,
  };
}
