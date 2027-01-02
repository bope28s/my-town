/**
 * 소프트 3D 미니어처 에셋 로더
 * - public/assets/ 아래에 생성·최적화된 이미지를 쓴다.
 * - 앱 시작 시에는 **핵심(core) 에셋만** 미리 불러오고, 직업별 미니게임·실내 에셋과
 *   기본 조합이 아닌 통짜 인형 조합은 그 화면에 들어갈 때 지연 로딩한다(런타임 캐시).
 * - 모든 화면·PixiJS 텍스처·Canvas 합성은 여기서 준비된 HTMLImageElement를 동기적으로 사용한다.
 */
import { isRuntimeAssetPath, jobIdOfAssetPath } from './pwa/assetPolicy';

export const CHAR_HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long', 'buzz', 'side', 'curly'] as const;
export const CHAR_OUTFITS = ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat', 'shirt', 'vest', 'sweater'] as const;

export const FURNITURE_IDS = [
  'oven', 'dough_table', 'display_case', 'mixer', 'counter', 'cake_stand',
  'table_round', 'table_long', 'chair_pink', 'chair_mint', 'bench', 'shelf', 'bookcase', 'sofa', 'stool',
  'rug_flower', 'rug_star', 'rug_rainbow',
  'balloon', 'teddy', 'cake_model', 'lamp', 'star_lamp',
  'frame_croissant', 'window_round', 'clock', 'bunting', 'wall_shelf',
  'plant_monstera', 'plant_tulip', 'plant_cactus', 'plant_sunflower', 'flower_stand',
  // 2단계 꽃집 · 동물병원 · 부티크 전용 가구
  'florist_table', 'flower_display', 'watering_can', 'blossom_stand',
  'exam_table', 'medicine_shelf', 'pet_bed', 'cat_tree',
  'sewing_table', 'outfit_display', 'mannequin', 'wall_mirror',
  // v3 6단계 예술가 화실 전용 가구
  'easel', 'paint_shelf', 'art_table', 'paint_cart',
  // v3 7단계 농부 햇살 농장 전용 가구
  'seed_shelf', 'sprout_stand', 'harvest_table', 'watering_cart',
  // v3 8단계 작곡가 별빛 음악실 전용 가구
  'piano', 'music_shelf', 'composing_desk', 'gramophone',
  // 신규 직업 ① 별지기 별빛 천문대 전용 가구
  'telescope', 'star_shelf', 'starchart_desk', 'celestial_globe',
  // 신규 직업 ② 교사 무지개 학교 전용 가구
  'chalkboard', 'story_shelf', 'story_desk', 'puppet_stage',
  // 신규 직업 ③ 호텔리어 구름 호텔 전용 가구
  'reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack',
] as const;

// ── 2단계 직업 3종 에셋 (플로리스트·수의사·패션디자이너) ───────
export const FLORIST_FLOWER_IDS = ['rose', 'tulip', 'sunflower', 'daisy'] as const;
export const FLORIST_LEAF_IDS = ['green', 'silver', 'heart', 'wilted'] as const;
export const FLORIST_WRAP_IDS = ['cream', 'pink', 'mint', 'sky'] as const;
export const FLORIST_RIBBON_IDS = ['pink', 'sage', 'butter', 'lavender'] as const;
export const FLORIST_CARD_IDS = ['heart', 'star', 'flower'] as const;
export const FLORIST_POT_IDS = ['terracotta', 'sage'] as const;
export const VET_ANIMAL_IDS = ['dog', 'cat', 'rabbit'] as const;
export const VET_TOOL_IDS = ['thermometer', 'bandage', 'snack', 'ointment', 'water_bowl', 'warm_pack'] as const;
export const VET_CLUE_IDS = ['fever', 'paw', 'tummy', 'ear', 'thirsty', 'tired'] as const;
export const VET_CARD_IDS = ['heart', 'star', 'paw', 'rainbow'] as const;
export const FASHION_BASE_IDS = ['dress', 'tee', 'jacket', 'hat'] as const;
export const FASHION_DECO_IDS = ['ribbon', 'button', 'star', 'flower', 'heart', 'pearl'] as const;
// v3 6단계 예술가 3단계 스탬프 도장 (3D 점토 PNG)
export const ARTIST_STAMP_IDS = ['star', 'leaf', 'sparkle'] as const;
// v3 7단계 농부 3단계 수확 작물 6종 · 완성 바구니 3종 (3D 점토 PNG)
export const FARMER_CROP_IDS = ['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower'] as const;
export const FARMER_BASKET_IDS = ['wicker', 'crate', 'cloth'] as const;
// v3 8+9단계 시안 피드백 — 농부 텃밭 성장 0~2단계(씨앗 · 새싹 · 작물 색 꽃) 3D 점토 PNG
export const FARMER_STAGE_COMMON_IDS = ['seed', 'sprout'] as const;
export const FARMER_STAGE_FLOWER_IDS = ['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower', 'rainbowcarrot', 'hearttomato', 'candycorn', 'moonberry'] as const;
// 4차 개편 — 농부 물길 타일·교배 작물·해충 3D 클레이 에셋 + 화실 스텐실·가마
const FARMER2_PIPE_IDS = ['source', 'pipe-straight', 'pipe-elbow', 'pipe-tee'] as const;
const FARMER2_HYBRID_IDS = ['rainbowcarrot', 'hearttomato', 'candycorn', 'moonberry'] as const;
const FARMER2_PEST_IDS = ['caterpillar', 'snail', 'weed', 'pebble'] as const;
export const FARMER2_ASSET_PATHS: string[] = [
  ...FARMER2_PIPE_IDS.map((id) => `farmer2/${id}.png`),
  ...FARMER2_HYBRID_IDS.map((id) => `farmer2/hybrid-${id}.png`),
  ...FARMER2_PEST_IDS.map((id) => `farmer2/pest-${id}.png`),
];
const ARTIST2_STENCIL_IDS = ['cloud', 'mountain', 'flower', 'star', 'house', 'cat'] as const;
export const ARTIST2_ASSET_PATHS: string[] = [
  ...ARTIST2_STENCIL_IDS.map((id) => `artist2/stencil-${id}.png`),
  'artist2/kiln-closed.png',
  'artist2/kiln-open.png',
  'artist2/pedestal.png',
  'artist2/glaze-jar.png',
];
// 신규 직업 ① 별지기(별빛 천문대) — 3단계 그릇 3종·장식 참 4종 3D 클레이 에셋 (assets/stargazer/ 폴더 — 런타임 캐시)
export const STARGAZER_VESSEL_ASSET_IDS = ['jar', 'mobile', 'lantern'] as const;
export const STARGAZER_CHARM_ASSET_IDS = ['moon', 'star', 'cloud', 'comet'] as const;
export const STARGAZER_ASSET_PATHS: string[] = [
  ...STARGAZER_VESSEL_ASSET_IDS.map((id) => `stargazer/vessel-${id}.png`),
  // 유리병 앞면 레이어 — 별하늘 위에 덮어 그리는 유리 윤기·명줄·금빛 별 장식
  'stargazer/vessel-jar-front.png',
  ...STARGAZER_CHARM_ASSET_IDS.map((id) => `stargazer/charm-${id}.png`),
];
// 신규 직업 ② 교사(무지개 학교) — 1단계 주인공 인형 4종·장소 배경 4종 · 2단계 소품 스티커 9종 (assets/teacher/ 폴더 — 런타임 캐시)
export const TEACHER_HERO_ASSET_IDS = ['dragon', 'rabbit', 'squirrel', 'cat'] as const;
export const TEACHER_PLACE_ASSET_IDS = ['cabin', 'cloud', 'train', 'hill'] as const;
export const TEACHER_STICKER_ASSET_IDS = ['key', 'star', 'umbrella', 'heart', 'letter', 'note', 'lantern', 'flower', 'rainbow'] as const;
export const TEACHER_ASSET_PATHS: string[] = [
  ...TEACHER_HERO_ASSET_IDS.map((id) => `teacher/hero-${id}.png`),
  ...TEACHER_PLACE_ASSET_IDS.map((id) => `teacher/place-${id}.png`),
  ...TEACHER_STICKER_ASSET_IDS.map((id) => `teacher/sticker-${id}.png`),
];
// 신규 직업 ③ 호텔리어(구름 호텔) — 1단계 객실 테마 4종 · 2단계 기본 소품 6종 · 3단계 웰컴 기프트 4종 (assets/hotelier/ 폴더 — 런타임 캐시)
export const HOTELIER_THEME_ASSET_IDS = ['sunny', 'cloud', 'forest', 'sunset'] as const;
export const HOTELIER_PROP_ASSET_IDS = ['cake', 'vase', 'teacup', 'cushion', 'lamp', 'teddy'] as const;
export const HOTELIER_GIFT_ASSET_IDS = ['macaron', 'herbtea', 'starcookie', 'flowerletter'] as const;
export const HOTELIER_ASSET_PATHS: string[] = [
  ...HOTELIER_THEME_ASSET_IDS.map((id) => `hotelier/theme-${id}.png`),
  ...HOTELIER_PROP_ASSET_IDS.map((id) => `hotelier/prop-${id}.png`),
  ...HOTELIER_GIFT_ASSET_IDS.map((id) => `hotelier/gift-${id}.png`),
];
// 라운드10 — 마을 성장 풍경 3D 클레이 에셋 8종(분수·꽃화단 2종·노점·가로등·무대·축제 배너 2종)
export const GROWTH_SCENERY_ASSET_IDS = ['fountain', 'flowerbed-1', 'flowerbed-2', 'stall', 'lamp', 'stage', 'banner-1', 'banner-2'] as const;
// v3.0 후속 — 실제 광장 무대(plazaStage) 소품 6종 3D 클레이 에셋(풍선 묶음·가랜드·파티 테이블·선물 상자·무대 배너·랜턴)
export const STAGE_CLAY_ASSET_IDS = ['balloons', 'garland', 'party-table', 'gift-box', 'stage-banner', 'lantern'] as const;
// v3.0 후속(clay cake) — 생일 파티 테이블 위 3D 클레이 딸기 크림 케이크(촛불 2개 · 2D 초 2개 대체)
export const STAGE_CLAY_CAKE_ASSET_IDS = ['birthday-cake'] as const;
// v3.0 후속(clay cake) — 한 컷 추억첩 대체 토큰 3D 클레이 아이콘(빵집 미니 케이크·작곡가 음표, 글자 스티커 대체)
export const TABLEAU_TOKEN_ASSET_IDS = ['token-baker', 'token-composer'] as const;
export const STAGE_ASSET_PATHS: string[] = [
  ...STAGE_CLAY_ASSET_IDS.map((id) => `stage/${id}.png`),
  ...STAGE_CLAY_CAKE_ASSET_IDS.map((id) => `stage/${id}.png`),
  ...TABLEAU_TOKEN_ASSET_IDS.map((id) => `stage/${id}.png`),
];
// 2차 개편 보정 — 동물병원 3D 클레이 조제 소품(절구 · 영양제 4형태 · 빈 플라스크)
export const VET2_ASSET_IDS = ['mortar', 'potion-syrup', 'potion-pill', 'potion-powder', 'potion-jelly', 'potion-empty'] as const;
// 3차 개편 — 꽃집 3D 클레이 봉오리·반개화·활짝 꽃·꽃병
/** 흰 클레이 꽃(꽃 색으로 틴트) — 봉오리·반개화·활짝 4종씩 + 꽃병 2종 */
export const FLORIST2_FLOWER_IDS = ['rose', 'tulip', 'sunflower', 'daisy'] as const;
export const FLORIST2_SPRITE_KINDS = ['bud', 'half', 'bloom'] as const;
export const FLORIST2_ASSET_PATHS: string[] = [
  ...FLORIST2_SPRITE_KINDS.flatMap((k) => FLORIST2_FLOWER_IDS.map((f) => `florist2/${k}-${f}.png`)),
  'florist2/vase-tall.png',
  'florist2/vase-round.png',
];

/** 앉는 가구의 반대 방향(뒷모습) 에셋 — 4방향 회전(180/270도)에 쓴다 */
export const FURNITURE_BACK_IDS = ['chair_pink', 'chair_mint', 'stool', 'sofa', 'bench'] as const;

export const BAKER_SHAPE_IDS = ['cookie', 'star', 'heart', 'toast'] as const;
export const DISH_SHAPE_IDS = ['round', 'lace', 'wood', 'tray'] as const;
export const TOPPING_IDS = ['strawberry', 'blueberry', 'candle', 'chocochip', 'star_candy', 'heart_candy'] as const;

/** 통짜 v2 인형 베이스 80종 (char-v032/char-{hair}-{outfit}.png) + 마스크·표정 패치 — v0.2의 238×400 `char/` 캐시와 URL을 분리한다 */
export const CHAR_BASE_IDS: string[] = CHAR_HAIRS.flatMap((h) => CHAR_OUTFITS.map((o) => `char-${h}-${o}`));
/** 소품 9종 레이어 (공용 5종 + 2단계 직업 소품 3종 + v3 7단계 농부 밀짚모자) */
export const CHAR_ACC_IDS = ['baker_hat', 'beret', 'hairpin', 'glasses', 'bag', 'flower_crown', 'stethoscope', 'ribbon_brooch', 'straw_hat'] as const;
/** 표정 오버레이 스프라이트 */
export const CHAR_EXPR_IDS = ['expr-eyes-happy', 'expr-mouth-cat'] as const;
export const BIG_SMILE_ASSET = 'char-v032/expr-mouth-soft.svg';

// Use a fresh URL for the restored tabletop, even on devices with old assets cached.
export function furnitureAssetPath(itemId: string): string {
  return `furniture/${itemId === 'table_round' ? 'table_round-v2' : itemId}.png`;
}

export const ASSET_PATHS: string[] = [
  'img/title-bg.jpg',
  'img/village-bg.jpg',
  'img/bakery.png',
  'img/shop-florist.png',
  'img/shop-vet.png',
  'img/shop-fashion.png',
  'img/shop-artist.png',
  'img/shop-farmer.png',
  'img/shop-composer.png',
  'img/shop-stargazer.png',
  'img/shop-teacher.png',
  'img/shop-hotelier.png',
  'img/home-exterior.png',
  'img/plot.png',
  'img/stage-florist.jpg',
  'img/stage-vet.jpg',
  'img/stage-fashion.jpg',
  'img/stage-artist.jpg',
  'img/stage-farmer.jpg',
  'img/stage-composer.jpg',
  'img/stage-stargazer.jpg',
  'img/stage-teacher.jpg',
  'img/stage-hotelier.jpg',
  'room/room-shell.jpg',
  'room/room-florist.jpg',
  'room/room-vet.jpg',
  'room/room-fashion.jpg',
  'room/room-artist.jpg',
  'room/room-farmer.jpg',
  'room/room-composer.jpg',
  'room/room-stargazer.jpg',
  'room/room-teacher.jpg',
  'room/room-hotelier.jpg',
  // 신규 직업 ① 별지기(별빛 천문대) 3단계 그릇·장식 참 3D 클레이 에셋
  ...STARGAZER_ASSET_PATHS,
  // 신규 직업 ② 교사(무지개 학교) 1단계 주인공·장소 · 2단계 소품 스티커 3D 클레이 에셋
  ...TEACHER_ASSET_PATHS,
  // 신규 직업 ③ 호텔리어(구름 호텔) 객실 테마·기본 소품·웰컴 기프트 3D 클레이 에셋
  ...HOTELIER_ASSET_PATHS,
  // v3.0 후속 — 광장 무대 3D 클레이 소품 6종(핵심 프리캐시: 광장 연출은 마을 화면에서 바로 그린다)
  ...STAGE_ASSET_PATHS,
  'baker/bench-bg.jpg',
  'baker/plate.png',
  'baker/cream.png',
  ...DISH_SHAPE_IDS.map((d) => `baker/dish-${d}.png`),
  ...BAKER_SHAPE_IDS.map((s) => `baker/${s}.png`),
  ...TOPPING_IDS.map((t) => `baker/topping-${t}.png`),
  ...FURNITURE_IDS.map(furnitureAssetPath),
  // v2.4 — 주인공의 집 실내 침대·책상 3D 클레이 PNG (가구 목록에 없는 집 전용 그림)
  'furniture/home-bed.png',
  'furniture/home-desk.png',
  ...FURNITURE_BACK_IDS.map((f) => `furniture/${f}_back.png`),
  ...FLORIST_FLOWER_IDS.map((id) => `florist/flower-${id}.png`),
  ...FLORIST_LEAF_IDS.map((id) => `florist/leaf-${id}.png`),
  ...FLORIST_WRAP_IDS.map((id) => `florist/wrap-${id}.png`),
  ...FLORIST_RIBBON_IDS.map((id) => `florist/ribbon-${id}.png`),
  ...FLORIST_CARD_IDS.map((id) => `florist/card-${id}.png`),
  ...FLORIST_POT_IDS.map((id) => `florist/pot-${id}.png`),
  ...VET_ANIMAL_IDS.map((id) => `vet/animal-${id}.png`),
  ...VET_TOOL_IDS.map((id) => `vet/tool-${id}.png`),
  ...VET_CLUE_IDS.map((id) => `vet/clue-${id}.png`),
  ...VET_CARD_IDS.map((id) => `vet/card-${id}.png`),
  'vet/clue-fur.png',
  'vet/clue-sleep.png',
  ...VET2_ASSET_IDS.map((id) => `vet2/${id}.png`),
  ...FLORIST2_ASSET_PATHS,
  ...FASHION_BASE_IDS.map((id) => `fashion/base-${id}.png`),
  ...FASHION_DECO_IDS.map((id) => `fashion/deco-${id}.png`),
  ...ARTIST_STAMP_IDS.map((id) => `artist/stamp-${id}.png`),
  // 라운드10 보정 — 화실 나무 조각·물레 도자기 3D 클레이 에셋
  'artist/wood-board-light.png',
  'artist/wood-board-walnut.png',
  'artist/wood-board-cherry.png',
  'artist/wood-carve-tex.jpg',
  'artist/pottery-wheel.png',
  ...FARMER_CROP_IDS.map((id) => `farmer/crop-${id}.png`),
  ...FARMER2_ASSET_PATHS,
  ...ARTIST2_ASSET_PATHS,
  ...FARMER_BASKET_IDS.map((id) => `farmer/basket-${id}.png`),
  ...FARMER_STAGE_COMMON_IDS.map((id) => `farmer/stage-${id}.png`),
  ...FARMER_STAGE_FLOWER_IDS.map((id) => `farmer/stage-flower-${id}.png`),
  ...GROWTH_SCENERY_ASSET_IDS.map((id) => `growth/growth-${id}.png`),
  ...CHAR_BASE_IDS.flatMap((b) => [`char-v032/${b}.png`, `char-v032/${b}.mask.png`, `char-v032/${b}.pe.png`, `char-v032/${b}.pm.png`]),
  ...CHAR_ACC_IDS.map((a) => `char-v032/acc-${a}.png`),
  'char-v032/acc-bag-strap.png',
  ...CHAR_EXPR_IDS.map((e) => `char-v032/${e}.png`),
  BIG_SMILE_ASSET,
];

// ── 지연 로딩(Lazy Load) 분류 — 핵심 프리캐시 vs 직업별 런타임 캐시 ─────────────
// 규칙은 src/pwa/assetPolicy.ts 한 곳에 있고, vite.config.ts(Workbox)도 같은 규칙을 쓴다.

/** 설치 직후 바로 쓸 수 있어야 하는 핵심 에셋(앱 셸·타이틀/마을·가구·기본 크루·공용 소품) */
export const CORE_ASSET_PATHS: string[] = ASSET_PATHS.filter((p) => !isRuntimeAssetPath(p));
/** 각 직업 미니게임·실내 전용 — 그 직업에 들어갈 때 처음 받아 런타임 캐시에 둔다 */
export const RUNTIME_ASSET_PATHS: string[] = ASSET_PATHS.filter((p) => isRuntimeAssetPath(p));

/** 한 직업의 런타임 에셋 목록(미니게임 폴더 + 그 직업의 무대·방 배경). 모르는 직업이면 빈 배열 */
export function jobAssetPaths(jobId: string): string[] {
  return RUNTIME_ASSET_PATHS.filter((p) => jobIdOfAssetPath(p) === jobId);
}

/**
 * 부티크 염색 도구가 빌려 쓰는 동물병원(vet2) 클레이 에셋 — 물감병 2개(빈 플라스크)·염색 그릇(절구).
 * 부티크를 동물병원보다 먼저 지어도 물감이 깨지지 않도록, 부티크 화면 게이트가 이 두 파일을 함께 준비한다.
 */
export const FASHION_SHARED_ASSET_PATHS: string[] = ['vet2/potion-empty.png', 'vet2/mortar.png'];

/** 주민 한 명을 그리는 데 필요한 통짜 인형 조합 4장(본체·마스크·눈패치·입패치) */
export function residentComboPaths(app: { hairStyle?: string; outfitStyle?: string }): string[] {
  // 옛 저장의 'cap' 헤어는 normalizeAppearance 와 같게 'short' 로 본다
  const rawHair = app.hairStyle === 'cap' ? 'short' : app.hairStyle;
  const hair = (CHAR_HAIRS as readonly string[]).includes(rawHair ?? '') ? (rawHair as string) : 'bob';
  const outfit = (CHAR_OUTFITS as readonly string[]).includes(app.outfitStyle ?? '') ? (app.outfitStyle as string) : 'dress';
  const base = `char-v032/char-${hair}-${outfit}`;
  return [`${base}.png`, `${base}.mask.png`, `${base}.pe.png`, `${base}.pm.png`];
}

/** 여러 주민 외형에 필요한 조합 경로를 중복 없이 모은다 */
export function residentComboPathsFor(appearances: ReadonlyArray<{ hairStyle?: string; outfitStyle?: string }>): string[] {
  const set = new Set<string>();
  for (const a of appearances) for (const p of residentComboPaths(a)) set.add(p);
  return [...set];
}

const images = new Map<string, HTMLImageElement>();
const loading = new Map<string, Promise<void>>();
let preloadPromise: Promise<void> | null = null;

export function assetUrl(path: string): string {
  return `/assets/${path}`;
}

function loadOne(path: string): Promise<void> {
  if (images.has(path)) return Promise.resolve();
  const inFlight = loading.get(path);
  if (inFlight) return inFlight;
  const p = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      images.set(path, img);
      loading.delete(path);
      resolve();
    };
    img.onerror = () => {
      console.warn('[assets] failed to load', path);
      loading.delete(path);
      resolve();
    };
    img.src = assetUrl(path);
  });
  loading.set(path, p);
  return p;
}

/** 목록을 6개씩 나눠 불러온다 (브라우저 요청 한도 보호) */
async function loadLimited(paths: ReadonlyArray<string>, concurrency = 6): Promise<void> {
  const queue = paths.filter((p) => !images.has(p));
  if (queue.length === 0) return;
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next) await loadOne(next);
    }
  });
  await Promise.all(workers);
}

/** 앱 시작 시 핵심 에셋만 6개씩 나눠 미리 불러온다. 직업 에셋·나머지 인형 조합은 쓰는 순간 불러온다. */
export function preloadAssets(): Promise<void> {
  if (!preloadPromise) preloadPromise = loadLimited(CORE_ASSET_PATHS);
  return preloadPromise;
}

/** 경로들이 모두 메모리에 준비됐는지 */
export function hasAllAssets(paths: ReadonlyArray<string>): boolean {
  return paths.every((p) => images.has(p));
}

/** 에셋을 (이미 있으면 건너뛰고, 진행 중이면 같은 요청을 함께 기다리며) 불러온다 */
export function ensureAssets(paths: ReadonlyArray<string>): Promise<void> {
  return loadLimited(paths);
}

const jobEnsure = new Map<string, Promise<void>>();

/** 한 직업의 미니게임·실내 전용 에셋을 모두 불러온다 — 첫 호출은 같은 약속을 함께 기다리고, 실패분은 다음 기회에 다시 시도한다 */
export function ensureJobAssets(jobId: string): Promise<void> {
  const paths = jobAssetPaths(jobId);
  if (paths.length === 0) return Promise.resolve();
  let p = jobEnsure.get(jobId);
  if (!p) {
    p = loadLimited(paths).then(() => {
      if (!hasAllAssets(paths)) jobEnsure.delete(jobId);
    });
    jobEnsure.set(jobId, p);
  }
  return p;
}

/** 화면 전환을 막지 않고 해당 직업 에셋을 뒤에서 미리 받아 둔다 */
export function prefetchJobAssets(jobId: string): void {
  void ensureJobAssets(jobId);
}

/** 주민 외형들의 통짜 인형 조합을 불러온다 */
export function ensureResidentAssets(
  appearances: ReadonlyArray<{ hairStyle?: string; outfitStyle?: string }>,
): Promise<void> {
  return loadLimited(residentComboPathsFor(appearances));
}

/** 미리 불러온 이미지 (없으면 빈 1x1 캔버스를 돌려줘 화면이 깨지지 않게 한다) */
export function getImage(path: string): HTMLImageElement | HTMLCanvasElement {
  const img = images.get(path);
  if (img) return img;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  return c;
}

export function hasImage(path: string): boolean {
  return images.has(path);
}

/** 화면 판정용 — 메모리에 없는 경로만 골라 둔다 */
export function missingAssets(paths: ReadonlyArray<string>): string[] {
  return paths.filter((p) => !images.has(p));
}

/** v1.2 — 한 직업의 그림 에셋(그 직업 미니게임·실내 폴더 + 부티크 공유분)이 모두 메모리에 있는지 */
export function workJobAssetsReady(jobId: string): boolean {
  const paths = jobAssetPaths(jobId);
  if (paths.length === 0) return true;
  const extra = jobId === 'fashion' ? FASHION_SHARED_ASSET_PATHS : [];
  return hasAllAssets(paths) && hasAllAssets(extra);
}

/** v1.2 — 주민 한 명의 통짜 인형 조합(본체·마스크·표정 패치)이 메모리에 있는지 */
export function residentComboReady(appearance: { hairStyle?: string; outfitStyle?: string }): boolean {
  return hasAllAssets(residentComboPaths(appearance));
}

/** 이미지를 캔버스로 복사 (색 바꾸기·합성용) */
export function imageToCanvas(path: string): HTMLCanvasElement {
  const img = getImage(path);
  const c = document.createElement('canvas');
  c.width = Math.max(1, (img as HTMLImageElement).naturalWidth || img.width);
  c.height = Math.max(1, (img as HTMLImageElement).naturalHeight || img.height);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(img, 0, 0);
  return c;
}

export function assetSize(path: string): { w: number; h: number } {
  const img = getImage(path) as HTMLImageElement;
  return { w: img.naturalWidth || img.width || 1, h: img.naturalHeight || img.height || 1 };
}
