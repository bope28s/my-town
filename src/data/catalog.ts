import type { ItemDefinition, LayerId, ItemCategory, SurfaceId, JobId } from '../domain/types';
import { CATALOG_VERSION } from '../domain/types';

interface ItemSeed {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  w: number;
  h: number;
  layer: LayerId;
  surfaces: SurfaceId[];
  cost?: number;
  shop?: boolean;
  rotatable?: boolean;
  blocks?: boolean;
  job?: JobId | null;
}

const SEEDS: ItemSeed[] = [
  // ── 제빵 설비 ────────────────────────────────────────────────
  { id: 'oven', name: '포근 오븐', category: 'equipment', description: '빵을 맛있게 구워요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'dough_table', name: '반죽대', category: 'equipment', description: '반죽을 밀고 펴는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'display_case', name: '빵 진열장', category: 'equipment', description: '갓 구운 빵을 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'mixer', name: '몽글 반죽기', category: 'equipment', description: '반죽을 부드럽게 섞어요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, blocks: true },
  { id: 'counter', name: '주문 카운터', category: 'equipment', description: '손님을 반갑게 맞아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 50, shop: true, blocks: true, rotatable: true },
  { id: 'cake_stand', name: '케이크 진열대', category: 'equipment', description: '케이크를 높이 놓아요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── 가구 ────────────────────────────────────────────────────
  { id: 'table_round', name: '동그란 테이블', category: 'furniture', description: '우유빛 동그란 탁자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'table_long', name: '긴 나무 테이블', category: 'furniture', description: '친구들이 함께 앉아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, blocks: true, rotatable: true },
  { id: 'chair_pink', name: '분홍 의자', category: 'furniture', description: '말랑말랑 분홍 의자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'chair_mint', name: '민트 의자', category: 'furniture', description: '산뜻한 민트 의자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 20, shop: true, blocks: true, rotatable: true },
  { id: 'bench', name: '포근 벤치', category: 'furniture', description: '나무 벤치에 잠깐 앉아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 30, shop: true, blocks: true, rotatable: true },
  { id: 'shelf', name: '나무 선반', category: 'furniture', description: '잼과 컵을 차곡차곡', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'bookcase', name: '책장', category: 'furniture', description: '재미있는 책이 가득', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 55, shop: true, blocks: true },
  { id: 'sofa', name: '몽글 소파', category: 'furniture', description: '폭신폭신 소파', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 70, shop: true, blocks: true, rotatable: true },
  { id: 'stool', name: '몽글 스툴', category: 'furniture', description: '동글동글 의자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 15, shop: true, blocks: true, rotatable: true },
  // ── 러그 ────────────────────────────────────────────────────
  { id: 'rug_flower', name: '꽃무늬 러그', category: 'rug', description: '바닥을 폭신하게', w: 2, h: 2, layer: 'ground', surfaces: ['floor'], blocks: false },
  { id: 'rug_star', name: '별무늬 러그', category: 'rug', description: '반짝반짝 별 러그', w: 2, h: 2, layer: 'ground', surfaces: ['floor'], cost: 35, shop: true, blocks: false },
  { id: 'rug_rainbow', name: '무지개 러그', category: 'rug', description: '무지개가 쭉- 펼쳐져요', w: 3, h: 2, layer: 'ground', surfaces: ['floor'], cost: 45, shop: true, blocks: false },
  // ── 소품(바닥) ──────────────────────────────────────────────
  { id: 'balloon', name: '풍선 세트', category: 'decor', description: '둥실둥실 풍선 다발', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 30, shop: true },
  { id: 'teddy', name: '곰인형', category: 'decor', description: '안아 주고 싶은 곰인형', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true },
  { id: 'cake_model', name: '케이크 모형', category: 'decor', description: '탐스러운 딸기 케이크', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 25, shop: true },
  { id: 'lamp', name: '스탠드 조명', category: 'decor', description: '방을 따뜻하게 비춰요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true },
  { id: 'star_lamp', name: '별 조명', category: 'decor', description: '반짝이는 별 전구', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 50, shop: true },
  // ── 소품(벽) ────────────────────────────────────────────────
  { id: 'frame_croissant', name: '크루아상 액자', category: 'decor', description: '맛있어 보이는 그림', w: 1, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'window_round', name: '동그란 창문', category: 'decor', description: '햇살이 쏙 들어와요', w: 2, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'clock', name: '벽시계', category: 'decor', description: '똑딱똑딱 귀여운 시계', w: 1, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'bunting', name: '알록 가랜드', category: 'decor', description: '축제 분위기 장식', w: 3, h: 1, layer: 'wall', surfaces: ['wall'], cost: 40, shop: true },
  { id: 'wall_shelf', name: '벽 선반', category: 'decor', description: '작은 화분을 올려요', w: 2, h: 1, layer: 'wall', surfaces: ['wall'], cost: 30, shop: true },
  // ── 꽃과 식물 ────────────────────────────────────────────────
  { id: 'plant_monstera', name: '몬스테라 화분', category: 'plant', description: '싱그러운 초록 잎', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'plant_tulip', name: '튤립 화분', category: 'plant', description: '봄 햇살 같은 튤립', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 25, shop: true, blocks: true },
  { id: 'plant_cactus', name: '선인장', category: 'plant', description: '동글동글 가시 없는 선인장', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 20, shop: true, blocks: true },
  { id: 'plant_sunflower', name: '해바라기', category: 'plant', description: '해님을 닮은 꽃', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 30, shop: true, blocks: true },
  { id: 'flower_stand', name: '꽃 진열대', category: 'plant', description: '꽃이 가득한 작은 선반', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 60, shop: true, blocks: true, rotatable: true },
  // ── 벽지 테마 ────────────────────────────────────────────────
  { id: 'wp_cream', name: '크림 콕콕 벽지', category: 'wallpaper', description: '포근한 크림색 벽지', w: 0, h: 0, layer: 'wall', surfaces: [] },
  { id: 'wp_mint', name: '민트 콕콕 벽지', category: 'wallpaper', description: '산뜻한 민트색 벽지', w: 0, h: 0, layer: 'wall', surfaces: [] },
  { id: 'wp_peach', name: '복숭아 줄무늬 벽지', category: 'wallpaper', description: '사랑스러운 복숭아 벽지', w: 0, h: 0, layer: 'wall', surfaces: [], cost: 25, shop: true },
  { id: 'wp_sky', name: '하늘 구름 벽지', category: 'wallpaper', description: '구름이 떠다니는 하늘 벽지', w: 0, h: 0, layer: 'wall', surfaces: [], cost: 35, shop: true },
  // ── 바닥 테마 ────────────────────────────────────────────────
  { id: 'fl_wood', name: '꿀빛 나무 바닥', category: 'floor', description: '따뜻한 나무 마루', w: 0, h: 0, layer: 'ground', surfaces: [] },
  { id: 'fl_checker', name: '크림 체크 바닥', category: 'floor', description: '포근한 체크 타일', w: 0, h: 0, layer: 'ground', surfaces: [] },
  { id: 'fl_pink', name: '핑크 테라조 바닥', category: 'floor', description: '알록달록 핑크 바닥', w: 0, h: 0, layer: 'ground', surfaces: [], cost: 25, shop: true },
  { id: 'fl_mint', name: '민트 타일 바닥', category: 'floor', description: '상쾌한 민트 타일', w: 0, h: 0, layer: 'ground', surfaces: [], cost: 35, shop: true },
];

export const ITEM_CATALOG: ItemDefinition[] = SEEDS.map((s) => ({
  id: s.id,
  category: s.category,
  spriteRef: `item:${s.id}`,
  name: s.name,
  variants: ['default'],
  allowedSurfaces: s.surfaces,
  size: { w: s.w, h: s.h },
  unlockRule: s.shop ? 'shop' : 'default',
  cost: s.shop ? s.cost ?? 20 : 0,
  jobRestriction: s.job ?? null,
  layer: s.layer,
  rotatable: !!s.rotatable,
  blocks: s.blocks ?? s.category !== 'rug',
  description: s.description,
  catalogVersion: CATALOG_VERSION,
}));

export const ITEM_BY_ID: Record<string, ItemDefinition> = Object.fromEntries(ITEM_CATALOG.map((i) => [i.id, i]));

export const DEFAULT_ITEM_IDS = ITEM_CATALOG.filter((i) => i.unlockRule === 'default').map((i) => i.id);

export const SHOP_ITEM_IDS = ITEM_CATALOG.filter((i) => i.unlockRule === 'shop').map((i) => i.id);

export type DockTab = 'equipment' | 'furniture' | 'decor' | 'plant' | 'theme';

export const DOCK_TABS: Array<{ id: DockTab; label: string; emoji: string }> = [
  { id: 'equipment', label: '설비', emoji: '🍞' },
  { id: 'furniture', label: '가구', emoji: '🪑' },
  { id: 'decor', label: '소품', emoji: '🎀' },
  { id: 'plant', label: '꽃', emoji: '🌷' },
  { id: 'theme', label: '벽지·바닥', emoji: '🎨' },
];

export function itemsForTab(tab: DockTab): ItemDefinition[] {
  switch (tab) {
    case 'equipment':
      return ITEM_CATALOG.filter((i) => i.category === 'equipment');
    case 'furniture':
      return ITEM_CATALOG.filter((i) => i.category === 'furniture' || i.category === 'rug');
    case 'decor':
      return ITEM_CATALOG.filter((i) => i.category === 'decor');
    case 'plant':
      return ITEM_CATALOG.filter((i) => i.category === 'plant');
    case 'theme':
      return ITEM_CATALOG.filter((i) => i.category === 'wallpaper' || i.category === 'floor');
  }
}

/** 1단계 기본 방 배치 (건물 내부 9×5 격자, 벽 슬롯 y=0) */
export interface DefaultPlacementSeed {
  itemId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  surfaceId: 'floor' | 'wall';
}

export const DEFAULT_BAKERY_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'window_round', x: 3, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'frame_croissant', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 7, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'oven', x: 6, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'dough_table', x: 1, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'display_case', x: 4, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'table_round', x: 7, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 7, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_flower', x: 1, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
  { itemId: 'shelf', x: 0, y: 1, rotation: 0, surfaceId: 'floor' },
];
