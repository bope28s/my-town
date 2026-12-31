import type { ItemDefinition, LayerId, ItemCategory, SurfaceId, JobId, ItemPlacement, SurfaceTop } from '../domain/types';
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
  /** 평평한 상판(테이블·책상·카운터 등) — 위에 소품을 올릴 수 있다 */
  surfaceTop?: SurfaceTop;
  /** 놓을 수 있는 곳 (없으면 surfaces 기준 바닥·벽) — ['floor','tabletop'] 이면 탁자 위에도 올린다 */
  placement?: ItemPlacement[];
  /** 상판 위에서의 크기 배율 */
  tabletopScale?: number;
}

// 상판 윗면 좌표(surfaceTop)는 public/assets/furniture/*.png 그림을 0~1 격자로 재어 적었다.
//   cx·cy = 상판 윗면 중심, halfW·halfH = 가로·세로 반지름 (그림 상자 대비 비율)
//   slots = 소품 자리 (u=가로, v=세로 — 양수일수록 앞쪽). 그림에 이미 놓인 물건(화병·화분·금전함)을 피해 잡았다.
const TOP_TABLE_ROUND: SurfaceTop = {
  cx: 0.49, cy: 0.225, halfW: 0.41, halfH: 0.17, shape: 'round', itemScale: 0.42,
  slots: [{ u: -0.44, v: 0.12 }, { u: 0.44, v: 0.12 }, { u: 0, v: -0.42 }],
};
const TOP_TABLE_LONG: SurfaceTop = {
  cx: 0.515, cy: 0.28, halfW: 0.37, halfH: 0.2, shape: 'rect', itemScale: 0.38,
  // 가운데는 그림의 작은 꽃병 자리라 앞뒤 가장자리와 양쪽 끝에 놓는다
  slots: [{ u: -0.56, v: 0.02 }, { u: 0.56, v: 0.02 }, { u: -0.02, v: 0.62 }],
};
const TOP_COUNTER: SurfaceTop = {
  cx: 0.5, cy: 0.435, halfW: 0.455, halfH: 0.15, shape: 'rect', itemScale: 0.36,
  // 왼쪽 화분과 오른쪽 금전함 사이 빈 상판에 놓는다
  slots: [{ u: -0.36, v: -0.08 }, { u: 0.03, v: 0.5 }],
};
const TOP_DOUGH_TABLE: SurfaceTop = {
  cx: 0.435, cy: 0.375, halfW: 0.385, halfH: 0.185, shape: 'rect', itemScale: 0.36,
  // 밀대·반죽·그릇을 피해 왼쪽 앞과 오른쪽에 놓는다
  slots: [{ u: -0.66, v: 0.28 }, { u: 0.74, v: 0.02 }],
};
const TOP_MEDICINE_SHELF: SurfaceTop = {
  cx: 0.47, cy: 0.16, halfW: 0.33, halfH: 0.122, shape: 'rect', itemScale: 0.36,
  slots: [{ u: -0.42, v: 0.02 }, { u: 0.42, v: 0.02 }],
};

const SEEDS: ItemSeed[] = [
  // ── 제빵 설비 ────────────────────────────────────────────────
  { id: 'oven', name: '포근 오븐', category: 'equipment', description: '빵을 맛있게 구워요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'dough_table', name: '반죽대', category: 'equipment', description: '반죽을 밀고 펴는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true, surfaceTop: TOP_DOUGH_TABLE },
  { id: 'display_case', name: '빵 진열장', category: 'equipment', description: '갓 구운 빵을 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'mixer', name: '몽글 반죽기', category: 'equipment', description: '반죽을 부드럽게 섞어요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, blocks: true },
  { id: 'counter', name: '주문 카운터', category: 'equipment', description: '손님을 반갑게 맞아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 50, shop: true, blocks: true, rotatable: true, surfaceTop: TOP_COUNTER },
  { id: 'cake_stand', name: '케이크 진열대', category: 'equipment', description: '케이크를 높이 놓아요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── 가구 ────────────────────────────────────────────────────
  { id: 'table_round', name: '동그란 테이블', category: 'furniture', description: '우유빛 동그란 탁자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, surfaceTop: TOP_TABLE_ROUND },
  { id: 'table_long', name: '긴 나무 테이블', category: 'furniture', description: '친구들이 함께 앉아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, blocks: true, rotatable: true, surfaceTop: TOP_TABLE_LONG },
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
  { id: 'teddy', name: '곰인형', category: 'decor', description: '안아 주고 싶은 곰인형', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, placement: ['floor', 'tabletop'], tabletopScale: 1.0 },
  { id: 'cake_model', name: '케이크 모형', category: 'decor', description: '탐스러운 딸기 케이크', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 25, shop: true, placement: ['floor', 'tabletop'], tabletopScale: 1.1 },
  { id: 'lamp', name: '스탠드 조명', category: 'decor', description: '방을 따뜻하게 비춰요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, placement: ['floor', 'tabletop'], tabletopScale: 1.05 },
  { id: 'star_lamp', name: '별 조명', category: 'decor', description: '반짝이는 별 전구', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 50, shop: true, placement: ['floor', 'tabletop'], tabletopScale: 0.8 },
  // ── 소품(벽) ────────────────────────────────────────────────
  { id: 'frame_croissant', name: '크루아상 액자', category: 'decor', description: '맛있어 보이는 그림', w: 1, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'window_round', name: '동그란 창문', category: 'decor', description: '햇살이 쏙 들어와요', w: 2, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'clock', name: '벽시계', category: 'decor', description: '똑딱똑딱 귀여운 시계', w: 1, h: 1, layer: 'wall', surfaces: ['wall'] },
  { id: 'bunting', name: '알록 가랜드', category: 'decor', description: '축제 분위기 장식', w: 3, h: 1, layer: 'wall', surfaces: ['wall'], cost: 40, shop: true },
  { id: 'wall_shelf', name: '벽 선반', category: 'decor', description: '작은 화분을 올려요', w: 2, h: 1, layer: 'wall', surfaces: ['wall'], cost: 30, shop: true },
  // ── 꽃과 식물 ────────────────────────────────────────────────
  // ── 2단계 전용: 꽃집 ────────────────────────────────────────
  { id: 'florist_table', name: '꽃 작업대', category: 'equipment', description: '꽃다발과 화분을 다듬는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'flower_display', name: '꽃 진열대', category: 'equipment', description: '완성한 꽃 작품을 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'watering_can', name: '민트 물뿌리개', category: 'decor', description: '꽃에 촉촉한 물을 줘요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 30, shop: true, placement: ['floor', 'tabletop'], tabletopScale: 0.7 },
  { id: 'blossom_stand', name: '해바라기 꽃대', category: 'plant', description: '큼직한 해바라기 꽃다발', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 40, shop: true, blocks: true },
  // ── 2단계 전용: 동물병원 ────────────────────────────────────
  { id: 'exam_table', name: '진찰대', category: 'equipment', description: '아픈 동물 친구를 살펴보는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'medicine_shelf', name: '약품 선반', category: 'equipment', description: '작은 약병과 붕대를 정리해요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, surfaceTop: TOP_MEDICINE_SHELF },
  { id: 'pet_bed', name: '동물 침대', category: 'furniture', description: '폭신폭신 회복 침대', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'cat_tree', name: '고양이 캣타워', category: 'decor', description: '올라가 노는 캣타워', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 50, shop: true, blocks: true },
  // ── 2단계 전용: 패션 부티크 ─────────────────────────────────
  { id: 'sewing_table', name: '재봉 작업대', category: 'equipment', description: '옷을 짓고 다듬는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'outfit_display', name: '의상 진열대', category: 'equipment', description: '완성한 의상 작품을 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'mannequin', name: '마네킹', category: 'furniture', description: '분홍 원피스가 걸린 마네킹', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 45, shop: true, blocks: true },
  { id: 'wall_mirror', name: '벽 거울', category: 'decor', description: '리본이 달린 우드 거울', w: 1, h: 1, layer: 'wall', surfaces: ['wall'] },
  // ── v3 6단계 전용: 예술가 화실 ───────────────────────────────
  // 아이소메트릭 시트(shop-iso-artist)에서 왼쪽 위=이젤 · 오른쪽 위=물감 진열대 · 왼쪽 아래=그림 작업대 · 오른쪽 아래=물감 수레
  { id: 'easel', name: '이젤', category: 'equipment', description: '완성한 그림을 캔버스에 걸어 보여 줘요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'paint_shelf', name: '물감 진열대', category: 'equipment', description: '알록달록 물감 단지를 정리해요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'art_table', name: '그림 작업대', category: 'equipment', description: '캔버스를 펼쳐 놓고 그리는 곳', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'paint_cart', name: '물감 수레', category: 'decor', description: '물감 단지와 붓을 실어 나르는 수레', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── v3 7단계 전용: 농부 햇살 농장 ───────────────────────────
  // 아이소메트릭 시트(shop-iso-farmer)에서 왼쪽 위=씨앗 선반 · 오른쪽 위=모종 진열대 · 왼쪽 아래=수확 작업대 · 오른쪽 아래=물뿌리개 수레
  { id: 'seed_shelf', name: '씨앗 선반', category: 'equipment', description: '알록달록 씨앗 봉지와 씨앗 단지를 정리해요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'sprout_stand', name: '모종 진열대', category: 'equipment', description: '싱그러운 모종 화분을 두 줄로 올려 놓아요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'harvest_table', name: '수확 작업대', category: 'equipment', description: '완성한 수확 바구니를 놓고 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'watering_cart', name: '물뿌리개 수레', category: 'decor', description: '물뿌리개와 영양 흙, 장갑을 실어 나르는 수레', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── v3 8단계 전용: 작곡가 별빛 음악실 ───────────────────────
  // 아이소메트릭 시트(shop-iso-composer)에서 왼쪽 위=피아노 · 오른쪽 위=악보 진열대 · 왼쪽 아래=작곡 책상 · 오른쪽 아래=축음기·오르골 스탠드
  { id: 'piano', name: '피아노', category: 'equipment', description: '딩동댕 멜로디를 만드는 업라이트 피아노', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'music_shelf', name: '악보 진열대', category: 'equipment', description: '알록달록 악보와 음악 책을 정리해요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'composing_desk', name: '작곡 책상', category: 'equipment', description: '완성한 곡 악보를 펼쳐 놓고 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'gramophone', name: '축음기 스탠드', category: 'decor', description: '황금 나팔 축음기와 작은 오르골 상자', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── 신규 직업 ① 전용: 별지기 별빛 천문대 ─────────────────────
  // 아이소메트릭 시트(shop-iso-stargazer)에서 왼쪽 위=망원경 · 오른쪽 위=별지도 책상 · 왼쪽 아래=별빛 진열대 · 오른쪽 아래=천구의
  { id: 'telescope', name: '망원경', category: 'equipment', description: '별을 크게 보여 주는 황동 망원경', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'star_shelf', name: '별빛 진열대', category: 'equipment', description: '반짝이는 별 유리병을 진열해요', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'starchart_desk', name: '별지도 책상', category: 'equipment', description: '완성한 별자리 별지도를 펼쳐 놓고 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'celestial_globe', name: '천구의', category: 'decor', description: '황금 고리가 돌아가는 천구의와 원목 받침', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── 신규 직업 ② 전용: 교사 무지개 학교 ─────────────────────
  // 아이소메트릭 시트(shop-iso-teacher)에서 왼쪽 위=칠판 · 오른쪽 위=동화 책꽂이 · 왼쪽 아래=그림책 책상 · 오른쪽 아래=인형극 무대
  { id: 'chalkboard', name: '칠판', category: 'equipment', description: '초크로 그림을 그리는 초록 칠판', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'story_shelf', name: '동화 책꽂이', category: 'equipment', description: '알록달록 그림책을 꽂아 둔 책꽂이', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'story_desk', name: '그림책 책상', category: 'equipment', description: '완성한 3컷 동화책을 펼쳐 놓고 보여 줘요', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'puppet_stage', name: '인형극 무대', category: 'decor', description: '빨간 막이 달린 작은 동화 인형극 무대', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true },
  // ── 신규 직업 ③ 전용: 호텔리어 구름 호텔 ────────────────────
  // 아이소메트릭 시트(shop-iso-hotelier)에서 왼쪽 위=리셉션 데스크 · 오른쪽 위=수화물 카트 · 왼쪽 아래=로비 소파 · 오른쪽 아래=객실 열쇠 진열대
  { id: 'reception_desk', name: '리셉션 데스크', category: 'equipment', description: '초인종과 손님을 반기는 접수대', w: 2, h: 1, layer: 'object', surfaces: ['floor'], blocks: true, rotatable: true },
  { id: 'luggage_cart', name: '수화물 카트', category: 'equipment', description: '손님 짐가방을 실어 나르는 황금 손수레', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'key_rack', name: '객실 열쇠 진열대', category: 'equipment', description: '구름 열쇠고리가 걸린 나무 열쇠함', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'lobby_sofa', name: '로비 소파', category: 'decor', description: '분홍 쿠션이 포근한 로비 소파', w: 2, h: 1, layer: 'object', surfaces: ['floor'], cost: 35, shop: true, blocks: true, rotatable: true },
  { id: 'plant_monstera', name: '몬스테라 화분', category: 'plant', description: '싱그러운 초록 잎', w: 1, h: 1, layer: 'object', surfaces: ['floor'], blocks: true },
  { id: 'plant_tulip', name: '튤립 화분', category: 'plant', description: '봄 햇살 같은 튤립', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 25, shop: true, blocks: true, placement: ['floor', 'tabletop'], tabletopScale: 0.95 },
  { id: 'plant_cactus', name: '선인장', category: 'plant', description: '동글동글 가시 없는 선인장', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 20, shop: true, blocks: true, placement: ['floor', 'tabletop'], tabletopScale: 0.85 },
  { id: 'plant_sunflower', name: '해바라기', category: 'plant', description: '해님을 닮은 꽃', w: 1, h: 1, layer: 'object', surfaces: ['floor'], cost: 30, shop: true, blocks: true, placement: ['floor', 'tabletop'], tabletopScale: 1.0 },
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
  ...(s.surfaceTop ? { supportsTabletop: true, surfaceTop: s.surfaceTop } : {}),
  ...(s.placement ? { placement: s.placement } : {}),
  ...(s.tabletopScale !== undefined ? { tabletopScale: s.tabletopScale } : {}),
}));

/** 상판(테이블·책상·카운터 등) 위에 소품을 올릴 수 있는 가구 ID 목록 */
export const TABLETOP_HOST_IDS: string[] = ITEM_CATALOG.filter((i) => i.supportsTabletop && i.surfaceTop).map((i) => i.id);

/** 탁자 위에 올릴 수 있는 소품 ID 목록 */
export const TABLETOP_PROP_IDS: string[] = ITEM_CATALOG.filter((i) => i.placement?.includes('tabletop')).map((i) => i.id);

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

/** 제빵사 달콤 베이커리 기본 방 배치 (벽지 wp_cream · 바닥 fl_wood — room-shell.jpg 그대로)
 *  오븐·반죽대·진열장·카운터·케이크 진열대가 한 줄로 놓인 따뜻한 빵집.
 *  (0,0)은 비워 두고 dough_table 은 (1,0), 창문은 벽 3~4 에 둔다(기존 테스트·플레이 동선 유지). */
export const DEFAULT_BAKERY_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'frame_croissant', x: 0, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'window_round', x: 3, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'bunting', x: 6, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'dough_table', x: 1, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'cake_stand', x: 3, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'oven', x: 6, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'shelf', x: 0, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'counter', x: 5, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_flower', x: 1, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'display_case', x: 5, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'table_round', x: 7, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 7, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 꽃송이 꽃집 기본 방 배치 (벽지 wp_mint · 바닥 fl_wood — room-florist.jpg)
 *  큰 창 두 개와 꽃 작업대·꽃 진열대·해바라기 꽃대·긴 나무 테이블이 있는 유리 온실 꽃집.
 *  라운드5: 온실 유리창 위에 공통 둥근 나무 창문·벽시계가 겹쳐 보이지 않게 기본 배치에서 뺐다
 *  (기존 저장에 남아 있는 것은 화면 렌더에서 숨긴다 — InteriorScreen). */
export const DEFAULT_FLORIST_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'florist_table', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'flower_display', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'blossom_stand', x: 4, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'flower_stand', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_sunflower', x: 7, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'watering_can', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 0, y: 1, rotation: 90, surfaceId: 'floor' },
  { itemId: 'table_long', x: 2, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 4, y: 1, rotation: 270, surfaceId: 'floor' },
  { itemId: 'rug_flower', x: 0, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 5, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 몽글 동물병원 기본 방 배치 (벽지 wp_sky · 바닥 fl_checker — room-vet.jpg)
 *  진찰대·약품 선반·회복 침대·캣타워·카운터·책장, 별 러그 위 민트 의자 대기석. */
export const DEFAULT_VET_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'wall_mirror', x: 0, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'window_round', x: 2, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 5, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'window_round', x: 7, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'exam_table', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'medicine_shelf', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'pet_bed', x: 3, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'cat_tree', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'counter', x: 6, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'bookcase', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 1, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 0, y: 2, rotation: 90, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 3, y: 2, rotation: 270, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 반짝 부티크 기본 방 배치 (벽지 wp_peach · 바닥 fl_pink — room-fashion.jpg)
 *  재봉 작업대·의상 진열대·마네킹과 무지개 러그·분홍 의자·스탠드 조명이 있는 파리지앵 부티크. */
export const DEFAULT_FASHION_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'wall_mirror', x: 0, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'window_round', x: 2, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 5, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'bunting', x: 6, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'sewing_table', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'outfit_display', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'mannequin', x: 4, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_rainbow', x: 3, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 2, y: 2, rotation: 90, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 6, y: 2, rotation: 270, surfaceId: 'floor' },
  { itemId: 'lamp', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 알록 화실 기본 방 배치 (벽지 wp_cream · 바닥 fl_wood — room-artist.jpg)
 *  2026-12-25 차별화: 다른 가게와 같은 좌표 복사본을 버리고 화실답게 재구성.
 *  뒤쪽 벽면에는 그림 작업대·물감 진열대·이젤을 한 줄로(이젤이 창가 앞 주인공), 오른쪽에는 1인 휴식석
 *  (분홍 의자 + 작은 탁자 + 스탠드 조명)만 작게 둔다. 별무늬 러그는 이젤 앞 중앙에 깐다. */
export const DEFAULT_ARTIST_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'wall_shelf', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'clock', x: 7, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'art_table', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'paint_shelf', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'easel', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'paint_cart', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_sunflower', x: 7, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 4, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 7, y: 2, rotation: 270, surfaceId: 'floor' },
  { itemId: 'table_round', x: 7, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'lamp', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 햇살 농장 기본 방 배치 (벽지 wp_mint · 바닥 fl_wood — room-farmer.jpg)
 *  2026-12-25 차별화: 햇살 창가(왼쪽 벽 온실 창) 쪽에 모종 진열대·씨앗 선반을 붙이고 수확 작업대는
 *  가운데 뒤쪽에, 해바라기는 오른쪽 구석에 둔다. 꽃무늬 러그 옆에는 민트 의자 + 작은 탁자의 1인 휴식석. */
export const DEFAULT_FARMER_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'wall_shelf', x: 0, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'bunting', x: 5, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'sprout_stand', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'seed_shelf', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'harvest_table', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_sunflower', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'watering_cart', x: 8, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 4, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_flower', x: 0, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 2, y: 3, rotation: 90, surfaceId: 'floor' },
  { itemId: 'table_round', x: 3, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_monstera', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 별빛 음악실 기본 방 배치 (벽지 wp_cream · 바닥 fl_wood — room-composer.jpg)
 *  2026-12-25 차별화: 뒤쪽 구석 단상(피아노 연주 코너)에 피아노를 두고 악보 진열대·작곡 책상·축음기가
 *  한 줄로 이어진다. 중앙 별무늬 러그 옆에는 감상용 분홍 의자 + 작은 탁자 — 포근한 연주홀. */
export const DEFAULT_COMPOSER_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'clock', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'window_round', x: 6, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'piano', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'music_shelf', x: 3, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'composing_desk', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'gramophone', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 6, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 3, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 2, y: 2, rotation: 90, surfaceId: 'floor' },
  { itemId: 'table_round', x: 5, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'lamp', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 8, y: 3, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_cactus', x: 0, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 별빛 천문대 기본 방 배치 (벽지 wp_cream · 바닥 fl_wood — room-stargazer.jpg)
 *  2026-12-31 신규 직업 ① 별지기: 뒤쪽 벽면에 망원경·별빛 진열대·별지도 책상·천구의를 한 줄로 두고,
 *  가운데 별무늬 러그 앞에 분홍 의자 + 작은 동그란 탁자, 오른쪽 스탠드 조명의 별 관측 코너. */
export const DEFAULT_STARGAZER_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'clock', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'wall_shelf', x: 6, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'telescope', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'star_shelf', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'starchart_desk', x: 4, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'celestial_globe', x: 8, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 6, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 2, y: 2, rotation: 90, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 3, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'table_round', x: 5, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'lamp', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 8, y: 3, rotation: 0, surfaceId: 'floor' },
  // 라운드13 2단계: 왼쪽 창가 커튼·벽틀에 닿던 선인장 화분(0,4)을 한 칸 안쪽(1,4)으로 옮겼다
  { itemId: 'plant_cactus', x: 1, y: 4, rotation: 0, surfaceId: 'floor' },
];

/** 무지개 학교 기본 방 배치 (벽지 wp_cream · 바닥 fl_wood — room-teacher.jpg)
 *  2026-12-31 신규 직업 ② 교사: 뒤쪽 벽면에 동화 책꽂이·칠판·그림책 책상·인형극 무대를 한 줄로 두고,
 *  가운데 별무늬 러그 앞에 분홍·민트 의자 + 작은 동그란 탁자, 오른쪽 스탠드 조명의 동화 읽기 코너. */
export const DEFAULT_TEACHER_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'clock', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'bunting', x: 5, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'story_shelf', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  // 라운드13 2단계: 입식 칠판은 왼쪽 벽에 그려진 벽 칠판 앞(1,0)을 피해 앞쪽 오른쪽 빈 바닥(7,4)으로 옮겼다
  { itemId: 'chalkboard', x: 7, y: 4, rotation: 0, surfaceId: 'floor' },
  { itemId: 'story_desk', x: 4, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'puppet_stage', x: 7, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 3, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 6, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 3, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'table_round', x: 5, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'lamp', x: 8, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 8, y: 3, rotation: 0, surfaceId: 'floor' },
  // 라운드13 2단계: 왼쪽 벽에 붙던 화분(0,4)은 벽에서 한 칸 안쪽(1,4)으로 옮겨 벽·창틀과 닿지 않게 했다
  { itemId: 'plant_monstera', x: 1, y: 4, rotation: 0, surfaceId: 'floor' },
];

export const DEFAULT_HOTELIER_LAYOUT: DefaultPlacementSeed[] = [
  { itemId: 'clock', x: 1, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'bunting', x: 5, y: 0, rotation: 0, surfaceId: 'wall' },
  { itemId: 'reception_desk', x: 0, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'key_rack', x: 2, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'luggage_cart', x: 5, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'lobby_sofa', x: 7, y: 0, rotation: 0, surfaceId: 'floor' },
  { itemId: 'shelf', x: 0, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_mint', x: 3, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'chair_pink', x: 6, y: 1, rotation: 0, surfaceId: 'floor' },
  { itemId: 'rug_star', x: 3, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'table_round', x: 5, y: 2, rotation: 0, surfaceId: 'floor' },
  { itemId: 'plant_tulip', x: 8, y: 3, rotation: 0, surfaceId: 'floor' },
  // 라운드13 2단계: 왼쪽 벽 몰딩에 닿던 몬스테라 화분(0,4)을 한 칸 안쪽(1,4)으로 옮겼다
  { itemId: 'plant_monstera', x: 1, y: 4, rotation: 0, surfaceId: 'floor' },
];

export const DEFAULT_LAYOUTS: Record<string, DefaultPlacementSeed[]> = {
  baker: DEFAULT_BAKERY_LAYOUT,
  florist: DEFAULT_FLORIST_LAYOUT,
  vet: DEFAULT_VET_LAYOUT,
  fashion: DEFAULT_FASHION_LAYOUT,
  artist: DEFAULT_ARTIST_LAYOUT,
  farmer: DEFAULT_FARMER_LAYOUT,
  composer: DEFAULT_COMPOSER_LAYOUT,
  stargazer: DEFAULT_STARGAZER_LAYOUT,
  teacher: DEFAULT_TEACHER_LAYOUT,
  hotelier: DEFAULT_HOTELIER_LAYOUT,
};

export function defaultLayoutFor(jobId: string): DefaultPlacementSeed[] {
  return DEFAULT_LAYOUTS[jobId] ?? DEFAULT_BAKERY_LAYOUT;
}

/**
 * 실내 첫 등장 칸 우선순위 — 앞쪽(화면 아래)·가운데의 트인 바닥부터 고른다.
 * 의자·화분 뒤에 서서 얼굴이 가려지는 일이 없도록 뒤쪽 칸은 마지막에 둔다.
 */
export const INITIAL_PLAYER_SPOT_PREF: Array<[number, number]> = [
  [4, 4], [3, 4], [5, 4], [4, 3], [3, 3], [5, 3], [2, 4], [6, 4],
  [4, 2], [3, 2], [5, 2], [2, 3], [6, 3], [1, 3], [7, 3],
  [4, 1], [3, 1], [5, 1], [2, 1], [6, 1], [1, 4], [7, 4], [0, 3], [8, 3],
  [8, 1], [8, 2], [8, 4], [1, 1], [7, 1], [2, 2], [6, 2],
];

/**
 * 기본 방 배치에 미리 놓여 있는 가구 중 상점 해금 가구 — 처음부터 열려 있어야
 * 기본 배치 검증(canPlace)·되돌리기(resetLayout)가 막히지 않는다.
 */
export const STARTER_LAYOUT_ITEM_IDS: string[] = Array.from(
  new Set(Object.values(DEFAULT_LAYOUTS).flat().map((p) => p.itemId)),
).filter((id) => ITEM_BY_ID[id]?.unlockRule === 'shop');

/** 처음부터 열려 있는 가구 전체 (기본 해금 + 기본 방 배치에 포함된 가구) */
export const STARTER_UNLOCK_ITEM_IDS: string[] = Array.from(new Set([...DEFAULT_ITEM_IDS, ...STARTER_LAYOUT_ITEM_IDS]));

/** 직업별 기본 벽지·바닥 테마 */
export const DEFAULT_THEME_BY_JOB: Record<string, { wallpaper: string; floor: string }> = {
  baker: { wallpaper: 'wp_cream', floor: 'fl_wood' },
  florist: { wallpaper: 'wp_mint', floor: 'fl_wood' },
  vet: { wallpaper: 'wp_sky', floor: 'fl_checker' },
  fashion: { wallpaper: 'wp_peach', floor: 'fl_pink' },
  artist: { wallpaper: 'wp_cream', floor: 'fl_wood' },
  farmer: { wallpaper: 'wp_mint', floor: 'fl_wood' },
  composer: { wallpaper: 'wp_cream', floor: 'fl_wood' },
  stargazer: { wallpaper: 'wp_cream', floor: 'fl_wood' },
  teacher: { wallpaper: 'wp_cream', floor: 'fl_wood' },
  hotelier: { wallpaper: 'wp_cream', floor: 'fl_wood' },
};

/** 직업별 가게 내부 빈 방 셸 배경 — 모두 room-shell.jpg 와 같은 1005×655 좌표계/원근 */
export const ROOM_SHELL_BY_JOB: Record<string, string> = {
  baker: 'room/room-shell.jpg',
  florist: 'room/room-florist.jpg',
  vet: 'room/room-vet.jpg',
  fashion: 'room/room-fashion.jpg',
  artist: 'room/room-artist.jpg',
  farmer: 'room/room-farmer.jpg',
  composer: 'room/room-composer.jpg',
  stargazer: 'room/room-stargazer.jpg',
  teacher: 'room/room-teacher.jpg',
  hotelier: 'room/room-hotelier.jpg',
};
export function roomShellPath(jobId: string): string {
  return ROOM_SHELL_BY_JOB[jobId] ?? ROOM_SHELL_BY_JOB.baker;
}

/** 직업별 완성 작품을 올려 보여 주는 진열 가구 */
export const JOB_DISPLAY_ITEM: Record<string, string> = {
  baker: 'display_case',
  florist: 'flower_display',
  vet: 'exam_table',
  fashion: 'outfit_display',
  artist: 'easel',
  farmer: 'harvest_table',
  composer: 'composing_desk',
  stargazer: 'starchart_desk',
  teacher: 'story_desk',
  hotelier: 'reception_desk',
};

/** 직업별 '설비' 탭 전용 설비 (가게 내부 설비 탭의 기본 필터) */
export const JOB_EQUIPMENT_IDS: Record<string, string[]> = {
  baker: ['oven', 'dough_table', 'display_case', 'mixer', 'counter', 'cake_stand'],
  florist: ['florist_table', 'flower_display'],
  vet: ['exam_table', 'medicine_shelf'],
  fashion: ['sewing_table', 'outfit_display'],
  artist: ['easel', 'paint_shelf', 'art_table'],
  farmer: ['seed_shelf', 'sprout_stand', 'harvest_table'],
  composer: ['piano', 'music_shelf', 'composing_desk'],
  stargazer: ['telescope', 'star_shelf', 'starchart_desk'],
  teacher: ['chalkboard', 'story_shelf', 'story_desk'],
  hotelier: ['reception_desk', 'luggage_cart', 'key_rack'],
};
