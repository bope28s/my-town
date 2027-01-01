import type {
  BakerDish,
  BakerToppingPlacement,
  BakerWorkPayload,
  BakeLevel,
  CakeCreamId,
  CakeFillingId,
  CakeIcingId,
  CakeIcingStyleId,
  CakeLayer,
  CakeSpongeId,
  DishShapeId,
  MissionCondition,
  MissionType,
  OrderCheck,
  OvenHeatId,
} from '../domain/types';

/**
 * 빵집 2차 개편 — 「달콤 베이커리 · 단면 케이크 실험실」
 *  1단계: 층별 시트·크림 맛을 조합해 쌓고 오븐(겉/속 두 게이지 + 불 세기 + 스팀)으로 굽는다
 *  2단계: 속재료 · 겉 아이싱(맛·모양) · 토핑 · 접시를 설계한다
 *  3단계: 케이크를 잘라 입체 단면(속층·필링·토핑)을 공개하고 주문 조건을 평가한다
 */

export const ROOM_COLS = 9;
export const ROOM_ROWS = 5;

// ── 시트(빵) 5종 ──────────────────────────────────────────────
export interface SpongeDef {
  id: CakeSpongeId;
  name: string;
  short: string;
  emoji: string;
  base: string;
  light: string;
  dark: string;
  hint: string;
}

export const CAKE_SPONGES: SpongeDef[] = [
  { id: 'vanilla', name: '바닐라 시트', short: '바닐라', emoji: '🍦', base: '#F5DE9F', light: '#FCF0C8', dark: '#D7B66A', hint: '폭신폭신 달콤한 기본 시트' },
  { id: 'choco', name: '초코 시트', short: '초코', emoji: '🍫', base: '#9B6B4F', light: '#BF9074', dark: '#6E4632', hint: '진하고 고소한 초코 시트' },
  { id: 'strawberry', name: '딸기 시트', short: '딸기', emoji: '🍓', base: '#F3A9BA', light: '#FBD2DC', dark: '#D48397', hint: '새콤달콤 분홍 시트' },
  { id: 'matcha', name: '말차 시트', short: '말차', emoji: '🍵', base: '#B4CE90', light: '#D7E7BD', dark: '#89A868', hint: '쌉싸름한 초록 시트' },
  { id: 'carrot', name: '당근 시트', short: '당근', emoji: '🥕', base: '#ECA35D', light: '#F8C994', dark: '#C77C3A', hint: '촉촉한 주황 당근 시트' },
];

// ── 층 사이 크림 5종 ──────────────────────────────────────────
export interface CakeCreamDef {
  id: CakeCreamId;
  name: string;
  short: string;
  emoji: string;
  base: string;
  light: string;
  dark: string;
}

export const CAKE_CREAMS: CakeCreamDef[] = [
  { id: 'milk', name: '우유 생크림', short: '생크림', emoji: '🥛', base: '#FFF6E6', light: '#FFFFFF', dark: '#E3D2B9' },
  { id: 'choco', name: '초코 크림', short: '초코크림', emoji: '🍫', base: '#A67F68', light: '#C9A894', dark: '#7E5C49' },
  { id: 'strawberry', name: '딸기 크림', short: '딸기크림', emoji: '🍓', base: '#F5B5C4', light: '#FCE0E7', dark: '#D88EA0' },
  { id: 'matcha', name: '말차 크림', short: '말차크림', emoji: '🍵', base: '#C6DCA4', light: '#E6F2D2', dark: '#9DBA7E' },
  { id: 'blueberry', name: '블루베리 크림', short: '베리크림', emoji: '🫐', base: '#B8B2E6', light: '#E0DCF7', dark: '#8F88C8' },
];

// ── 속재료 6종 (단면에 보이는 조각) ────────────────────────────
export interface CakeFillingDef {
  id: CakeFillingId;
  name: string;
  emoji: string;
  color: string;
  light: string;
  dark: string;
  /** 단면에 그리는 조각 모양 */
  piece: 'slice' | 'berry' | 'chunk' | 'coin' | 'cherry' | 'cube';
  hint: string;
}

export const CAKE_FILLINGS: CakeFillingDef[] = [
  { id: 'strawberry', name: '딸기 조각', emoji: '🍓', color: '#F0677A', light: '#FFA6B4', dark: '#C24458', piece: 'slice', hint: '새콤한 빨간 딸기 조각' },
  { id: 'blueberry', name: '블루베리', emoji: '🫐', color: '#6D6AD0', light: '#A6A4EE', dark: '#464399', piece: 'berry', hint: '톡톡 터지는 보라 블루베리' },
  { id: 'choco_chip', name: '초코칩', emoji: '🍫', color: '#6B432E', light: '#9A6E56', dark: '#442718', piece: 'chunk', hint: '고소한 진한 초코 조각' },
  { id: 'banana', name: '바나나 조각', emoji: '🍌', color: '#F6E3A1', light: '#FFF4CC', dark: '#CFB56A', piece: 'coin', hint: '부드러운 노란 바나나' },
  { id: 'cherry', name: '체리', emoji: '🍒', color: '#D9364F', light: '#F47186', dark: '#9E1E33', piece: 'cherry', hint: '반짝이는 빨간 체리' },
  { id: 'mango', name: '망고 조각', emoji: '🥭', color: '#F5B23E', light: '#FFD583', dark: '#C9861C', piece: 'cube', hint: '달콤한 주황 망고' },
];

// ── 겉 아이싱 5종 + 모양 3종 ──────────────────────────────────
export interface CakeIcingDef {
  id: CakeIcingId;
  name: string;
  short: string;
  emoji: string;
  base: string;
  light: string;
  dark: string;
}

export const CAKE_ICINGS: CakeIcingDef[] = [
  { id: 'milk', name: '우유 아이싱', short: '우유', emoji: '🤍', base: '#FFF7EA', light: '#FFFFFF', dark: '#E3D3BC' },
  { id: 'pink', name: '딸기 분홍 아이싱', short: '분홍', emoji: '🌸', base: '#F4BECB', light: '#FDE1E8', dark: '#D895A6' },
  { id: 'choco', name: '초코 아이싱', short: '초코', emoji: '🍫', base: '#9E7359', light: '#C0947B', dark: '#74503B' },
  { id: 'mint', name: '민트 아이싱', short: '민트', emoji: '🌿', base: '#BFE2D4', light: '#E2F4EC', dark: '#93C2B0' },
  { id: 'lavender', name: '라벤더 아이싱', short: '라벤더', emoji: '💜', base: '#D5C9EE', light: '#EFE9FA', dark: '#AE9ECE' },
];

export interface CakeIcingStyleDef {
  id: CakeIcingStyleId;
  name: string;
  hint: string;
}

export const CAKE_ICING_STYLES: CakeIcingStyleDef[] = [
  { id: 'smooth', name: '매끈', hint: '반질반질 매끈하게 바른 아이싱' },
  { id: 'drip', name: '흘러내림', hint: '가장자리로 촉흘러내리는 아이싱' },
  { id: 'swirl', name: '소용돌이', hint: '빙글빙글 소용돌이 짜기' },
];

// ── 토핑 6종 (기존 3D 클레이 PNG 재사용) ──────────────────────
export interface ToppingDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  size: number;
}

export const TOPPINGS: ToppingDef[] = [
  { id: 'strawberry', name: '딸기', emoji: '🍓', color: '#ff6b81', size: 0.82 },
  { id: 'blueberry', name: '블루베리', emoji: '🫐', color: '#7b86e8', size: 0.8 },
  { id: 'candle', name: '생일 초', emoji: '🕯️', color: '#ffd166', size: 1.1 },
  { id: 'chocochip', name: '초코칩', emoji: '🍫', color: '#7a4a30', size: 0.7 },
  { id: 'star_candy', name: '별 사탕', emoji: '⭐', color: '#ffd93d', size: 0.9 },
  { id: 'heart_candy', name: '하트 사탕', emoji: '💗', color: '#ff8fb1', size: 0.9 },
];

export const TOPPING_BY_ID: Record<string, ToppingDef> = Object.fromEntries(TOPPINGS.map((t) => [t.id, t]));
export const SPONGE_BY_ID: Record<string, SpongeDef> = Object.fromEntries(CAKE_SPONGES.map((s) => [s.id, s]));
export const CAKE_CREAM_BY_ID: Record<string, CakeCreamDef> = Object.fromEntries(CAKE_CREAMS.map((c) => [c.id, c]));
export const FILLING_BY_ID: Record<string, CakeFillingDef> = Object.fromEntries(CAKE_FILLINGS.map((f) => [f.id, f]));
export const ICING_BY_ID: Record<string, CakeIcingDef> = Object.fromEntries(CAKE_ICINGS.map((i) => [i.id, i]));
export const ICING_STYLE_BY_ID: Record<string, CakeIcingStyleDef> = Object.fromEntries(CAKE_ICING_STYLES.map((s) => [s.id, s]));
// 예전 이름 호환 (다른 모듈·테스트가 참조)
export const CREAM_BY_ID = CAKE_CREAM_BY_ID;

// ── 굽기 결과 ─────────────────────────────────────────────────
export const BAKE_LEVELS: Record<BakeLevel, { name: string; emoji: string; message: string }> = {
  soft: { name: '촉촉 몽글', emoji: '🤍', message: '말랑촉촉! 숟가락으로 떠먹는 케이크예요' },
  perfect: { name: '노릇노릇 딱 좋음', emoji: '✨', message: '속은 폭신, 겉은 노릇노릇 완벽해요!' },
  toasty: { name: '바삭 구움', emoji: '🍯', message: '겉이 바삭! 한입 베물면 소리가 나요' },
  burnt: { name: '까맣게 탐', emoji: '🔥', message: '아이쿠, 겉이 탔어요! 다시 구워 볼까요?' },
};

// ── 오븐 시뮬레이션 ───────────────────────────────────────────
// 속(inner)·겉(outer) 두 게이지가 불 세기에 따라 다른 속도로 오른다.
//   약불: 속이 겉보다 빨리 익는다(고르게) · 중불: 똑같이 · 강불: 겉만 빠르게 굽는다(타기 쉬움)
export interface OvenHeatDef {
  id: OvenHeatId;
  name: string;
  temp: string;
  /** 속 익힘 속도 배율 */
  inner: number;
  /** 겉 굽기 속도 배율 */
  outer: number;
  hint: string;
}

export const OVEN_HEATS: OvenHeatDef[] = [
  { id: 'low', name: '약불', temp: '150℃', inner: 0.93, outer: 0.62, hint: '천천히 고르게 익어요' },
  { id: 'mid', name: '중불', temp: '170℃', inner: 1.0, outer: 1.0, hint: '속과 겉이 딱 맞게 익어요' },
  { id: 'high', name: '강불', temp: '190℃', inner: 0.72, outer: 1.55, hint: '빠르지만 겉이 먼저 타요' },
];

export const OVEN_HEAT_BY_ID: Record<string, OvenHeatDef> = Object.fromEntries(OVEN_HEATS.map((h) => [h.id, h]));

/** 게이지 기본 속도 (/초) — 중불에서 약 13초면 겉이 1.0 에 닿는다 */
export const OVEN_BASE_RATE = 0.075;
/** 게이지 최댓값 여유분 */
export const OVEN_METER_MAX = 1.2;
/** 스팀을 뿌리면 겉이 타는 속도가 15% 느려진다 */
export const OVEN_STEAM_OUTER_FACTOR = 0.85;

export const OVEN_ZONES = {
  innerDone: 0.5, // 속이 다 익었다고 보는 기준
  outerSweetMin: 0.5, // 노릇노릇 구간 시작
  outerToastyMin: 0.84, // 바삭 구움 구간 시작
  outerBurn: 1.0, // 탄 기준
} as const;

/** 층 수에 따른 속 익힘 배율 — 두꺼운 케이크는 속까지 더 오래 걸린다 */
export function thicknessFactor(layers: number): number {
  if (layers <= 2) return 0.85;
  if (layers >= 4) return 1.16;
  return 1.0;
}

export interface OvenState {
  inner: number;
  outer: number;
}

/** 오븐 게이지를 dtSec 만큼 진행시킨다 (순수 함수 — 테스트·시뮬레이션 공용) */
export function stepOven(state: OvenState, dtSec: number, heat: OvenHeatId, layers: number, steamed: boolean): OvenState {
  const h = OVEN_HEAT_BY_ID[heat] ?? OVEN_HEAT_BY_ID.mid;
  const inner = Math.min(OVEN_METER_MAX, state.inner + dtSec * OVEN_BASE_RATE * h.inner * thicknessFactor(layers));
  const outer = Math.min(
    OVEN_METER_MAX,
    state.outer + dtSec * OVEN_BASE_RATE * h.outer * (steamed ? OVEN_STEAM_OUTER_FACTOR : 1),
  );
  return { inner, outer };
}

/** 두 게이지로 굽기 결과를 판정한다 */
export function bakeLevelFromMeters(inner: number, outer: number): BakeLevel {
  if (outer >= OVEN_ZONES.outerBurn) return 'burnt';
  if (inner < OVEN_ZONES.innerDone || outer < OVEN_ZONES.outerSweetMin) return 'soft';
  if (outer >= OVEN_ZONES.outerToastyMin) return 'toasty';
  return 'perfect';
}

/** 이 오븐 상태가 목표 결과(bake)에 얼마나 가까운지 한 줄 안내 (계산된 결과) */
export function ovenStatusHint(inner: number, outer: number, layers: number, heat: OvenHeatId): string {
  const lvl = bakeLevelFromMeters(inner, outer);
  if (lvl === 'burnt') return '앗, 겉이 탔어요! 불을 줄이거나 일찍 꺼내요';
  if (inner < OVEN_ZONES.innerDone && outer >= OVEN_ZONES.outerToastyMin) return '겉만 익었어요 — 약불로 속을 기다려요';
  if (inner < OVEN_ZONES.innerDone) return layers >= 4 ? '4층은 속까지 오래 걸려요 — 천천히 기다려요' : '아직 속이 몽글몽글해요';
  if (outer < OVEN_ZONES.outerSweetMin) return '속은 익었어요! 겉을 조금 더 노릇하게';
  if (outer >= OVEN_ZONES.outerToastyMin) return '바삭 구움 구간! 지금 꺼내면 바삭해요';
  if (heat === 'high') return '지금이 노릇노릇! 얼른 꺼내요';
  return '지금이 딱 좋아요! 꺼내 볼까요?';
}

// ── 그릇 선택 (기존 3D 접시 PNG 4종 × 파스텔 색 5종) ──────────
export interface DishShapeDef {
  id: DishShapeId;
  name: string;
  hint: string;
}

export const DISH_SHAPES: DishShapeDef[] = [
  { id: 'round', name: '둥근 접시', hint: '동글동글 도자기 접시' },
  { id: 'lace', name: '꽃잎 접시', hint: '꽃잎처럼 물결치는 접시' },
  { id: 'wood', name: '나무 도마', hint: '따뜻한 원목 도마' },
  { id: 'tray', name: '모서리 트레이', hint: '네모난 파스텔 트레이' },
];

export interface DishColorDef {
  id: string;
  name: string;
  light: string;
  base: string;
  dark: string;
  rim: string;
}

export const DISH_COLORS: DishColorDef[] = [
  { id: 'cream', name: '크림', light: '#FFFDF8', base: '#F4EBDD', dark: '#DFD0BB', rim: '#E8D8C0' },
  { id: 'pink', name: '분홍', light: '#FFE9EC', base: '#F3C9D2', dark: '#DBA6B3', rim: '#E8B6C0' },
  { id: 'mint', name: '민트', light: '#E8F5EE', base: '#C4E3D7', dark: '#A3CBBC', rim: '#B2D7C8' },
  { id: 'sky', name: '하늘', light: '#E7F2FA', base: '#C0D9EC', dark: '#9EBFD9', rim: '#AECCE2' },
  { id: 'butter', name: '버터', light: '#FFF6DC', base: '#F2DFA9', dark: '#DCC283', rim: '#E8D18F' },
];

export const DISH_SHAPE_BY_ID: Record<string, DishShapeDef> = Object.fromEntries(DISH_SHAPES.map((d) => [d.id, d]));
export const DISH_COLOR_BY_ID: Record<string, DishColorDef> = Object.fromEntries(DISH_COLORS.map((d) => [d.id, d]));
export const DEFAULT_DISH: BakerDish = { shape: 'round', color: 'cream' };

export function normalizeDish(dish: unknown): BakerDish {
  if (!dish || typeof dish !== 'object') return { ...DEFAULT_DISH };
  const d = dish as Partial<BakerDish>;
  return {
    shape: d.shape && d.shape in DISH_SHAPE_BY_ID ? (d.shape as DishShapeId) : DEFAULT_DISH.shape,
    color: d.color && d.color in DISH_COLOR_BY_ID ? String(d.color) : DEFAULT_DISH.color,
  };
}

// ── 성장 목표 · 보상 (기존 유지) ───────────────────────────────
export interface GrowthRewardPreview {
  level: number;
  xpNeeded: number;
  recipe: { name: string; icon: string };
  furniture: { name: string; itemId: string };
  outfit: { name: string; accessory: string };
}

export const GROWTH_REWARDS: Record<number, GrowthRewardPreview> = {
  2: {
    level: 2,
    xpNeeded: 60,
    recipe: { name: '시나몬 롤 케이크', icon: 'cake' },
    furniture: { name: '무지개 진열장', itemId: 'cake_stand' },
    outfit: { name: '제빵사 모자', accessory: 'baker_hat' },
  },
  3: {
    level: 3,
    xpNeeded: 160,
    recipe: { name: '별빛 마카롱', icon: 'star' },
    furniture: { name: '꽃잎 진열대', itemId: 'flower_stand' },
    outfit: { name: '머리핀', accessory: 'hairpin' },
  },
  4: {
    level: 4,
    xpNeeded: 300,
    recipe: { name: '하트 타르트', icon: 'heart' },
    furniture: { name: '몽글 소파', itemId: 'sofa' },
    outfit: { name: '작은 가방', accessory: 'bag' },
  },
  5: {
    level: 5,
    xpNeeded: 480,
    recipe: { name: '무지개 케이크', icon: 'cake' },
    furniture: { name: '별 조명', itemId: 'star_lamp' },
    outfit: { name: '조리복', accessory: 'baker_hat' },
  },
};

export function growthGoalFor(xp: number): { currentLevel: number; next: GrowthRewardPreview | null; xp: number; ratio: number; intoLevel: number; need: number } {
  let level = 1;
  const thresholds = [0, 60, 160, 300, 480];
  for (let i = 0; i < thresholds.length; i++) if (xp >= thresholds[i]) level = i + 1;
  level = Math.min(level, 5);
  if (level >= 5) return { currentLevel: 5, next: null, xp, ratio: 1, intoLevel: getInto(xp, thresholds, 5), need: 1 };
  const cur = thresholds[level - 1];
  const nxt = thresholds[level];
  return { currentLevel: level, next: GROWTH_REWARDS[level + 1] ?? null, xp, ratio: Math.max(0, Math.min(1, (xp - cur) / (nxt - cur))), intoLevel: xp - cur, need: nxt - cur };
}

function getInto(xp: number, thresholds: number[], level: number): number {
  return xp - thresholds[level - 1];
}

// ── 주문 템플릿 ───────────────────────────────────────────────
export interface BakerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

/** 첫 주문 — 3가지만 맞추면 되고 나머지는 모두 자유 (3층 · 딸기 크림 · 딸기 속재료) */
export const FIRST_BAKER_ORDER: BakerOrderTemplate = {
  templateId: 'baker-first',
  title: '분홍 딸기 3층 케이크',
  icon: '🍓',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'layers', label: '3층으로 쌓기', icon: 'cake', value: 3, hint: '1단계에서 층 수를 3층으로 고르고 시트·크림을 채워요' },
    { key: 'cream', label: '딸기 크림', icon: '🌸', value: 'strawberry', hint: '층 사이에 딸기 크림을 넣어요' },
    { key: 'filling', label: '딸기 속재료', icon: '🍓', value: 'strawberry', hint: '2단계에서 속재료 딸기 조각을 넣어요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const BAKER_ORDER_POOL: BakerOrderTemplate[] = [
  {
    templateId: 'baker-choco-banana',
    title: '초코 바나나 3층 케이크',
    icon: '🍫',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'layers', label: '3층으로 쌓기', icon: 'cake', value: 3, hint: '층 수를 3층으로 골라요' },
      { key: 'sponge', label: '초코 시트', icon: '🍫', value: 'choco', hint: '한 층이라도 초코 시트로 구워요' },
      { key: 'filling', label: '바나나 속재료', icon: '🍌', value: 'banana', hint: '2단계에서 바나나 조각을 넣어요' },
    ],
    reward: { coins: 40, xp: 20 },
  },
  {
    templateId: 'baker-matcha-berry',
    title: '말차 베리 케이크',
    icon: '🍵',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'sponge', label: '말차 시트', icon: '🍵', value: 'matcha', hint: '한 층이라도 말차 시트를 넣어요' },
      { key: 'filling', label: '블루베리 속재료', icon: '🫐', value: 'blueberry', hint: '2단계에서 블루베리를 넣어요' },
      { key: 'bake', label: '노릇노릇 굽기', icon: '✨', value: 'perfect', hint: '오븐에서 속·겉 모두 딱 좋을 때 꺼내요' },
    ],
    reward: { coins: 42, xp: 20 },
  },
  {
    templateId: 'baker-crispy-carrot',
    title: '바삭 당근 케이크',
    icon: '🥕',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'sponge', label: '당근 시트', icon: '🥕', value: 'carrot', hint: '한 층이라도 당근 시트를 넣어요' },
      { key: 'bake', label: '바삭 구움', icon: '🍯', value: 'toasty', hint: '겉 게이지를 바삭 구간까지 올려요' },
      { key: 'icing', label: '우유 아이싱', icon: '🤍', value: 'milk', hint: '2단계에서 우유 아이싱을 골라요' },
    ],
    reward: { coins: 40, xp: 20 },
  },
  {
    templateId: 'baker-steam-cloud',
    title: '구름 스팀 케이크',
    icon: '☁️',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'layers', label: '2층으로 쌓기', icon: 'cake', value: 2, hint: '아담한 2층으로 쌓아요' },
      { key: 'steam', label: '스팀 뿌려 굽기', icon: '💨', value: true, hint: '오븐에서 스팀(물뿌리기)을 뿌려요' },
      { key: 'bake', label: '촉촉 몽글 굽기', icon: '🤍', value: 'soft', hint: '속이 몽글하거나 겉이 하얗게 촉촉할 때 꺼내요' },
    ],
    reward: { coins: 38, xp: 18 },
  },
  {
    templateId: 'baker-cherry-drip',
    title: '체리 흘러내림 케이크',
    icon: '🍒',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'filling', label: '체리 속재료', icon: '🍒', value: 'cherry', hint: '2단계에서 체리를 넣어요' },
      { key: 'icingStyle', label: '흘러내림 아이싱', icon: '💧', value: 'drip', hint: '2단계에서 아이싱 모양을 흘러내림으로 골라요' },
      { key: 'icing', label: '초코 아이싱', icon: '🍫', value: 'choco', hint: '초코 아이싱을 골라요' },
    ],
    reward: { coins: 42, xp: 22 },
  },
  {
    templateId: 'baker-rainbow-4',
    title: '욕심쟁이 4층 케이크',
    icon: '🌈',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'layers', label: '4층으로 쌓기', icon: 'cake', value: 4, hint: '4층까지 차곡차곡 쌓아요' },
      { key: 'bake', label: '노릇노릇 굽기', icon: '✨', value: 'perfect', hint: '4층은 속이 늦게 익어요 — 약불로 천천히!' },
      { key: 'topping:star_candy', label: '별 사탕 토핑', icon: '⭐', value: true, hint: '별 사탕을 케이크 위에 올려요' },
    ],
    reward: { coins: 46, xp: 24 },
  },
  {
    templateId: 'baker-heart-party',
    title: '파티 하트 케이크',
    icon: '💗',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'icing', label: '분홍 아이싱', icon: '🌸', value: 'pink', hint: '분홍 아이싱을 골라요' },
      { key: 'topping:candle', label: '생일 초 토핑', icon: '🕯️', value: true, hint: '생일 초를 케이크 위에 꽂아요' },
      { key: 'topping:heart_candy', label: '하트 사탕 토핑', icon: '💗', value: true, hint: '하트 사탕도 올려요' },
    ],
    reward: { coins: 40, xp: 20 },
  },
  {
    templateId: 'baker-blueberry-swirl',
    title: '블루베리 소용돌이',
    icon: '🫐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'cream', label: '블루베리 크림', icon: '🫐', value: 'blueberry', hint: '층 사이에 블루베리 크림을 넣어요' },
      { key: 'icingStyle', label: '소용돌이 아이싱', icon: '🌀', value: 'swirl', hint: '2단계에서 아이싱 모양을 소용돌이로 골라요' },
      { key: 'topping:blueberry', label: '블루베리 토핑', icon: '🫐', value: true, hint: '블루베리를 위에 올려요' },
    ],
    reward: { coins: 40, xp: 20 },
  },
];

const ALLOWED_CONDITION_KEYS = new Set(['layers', 'sponge', 'cream', 'filling', 'bake', 'steam', 'icing', 'icingStyle']);

export function isConditionKeyValid(key: string): boolean {
  if (ALLOWED_CONDITION_KEYS.has(key)) return true;
  if (key.startsWith('topping:')) return key.slice('topping:'.length) in TOPPING_BY_ID;
  return false;
}

/** 미션 조건이 현재 레시피·재료와 맞는지 검증 — 꼭 필요한 조건 1~3가지 */
export function validateMissionConditions(conditions: MissionCondition[]): boolean {
  if (!Array.isArray(conditions) || conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!c || typeof c.key !== 'string' || !isConditionKeyValid(c.key)) return false;
    if (c.key === 'layers' && ![2, 3, 4].includes(Number(c.value))) return false;
    if (c.key === 'sponge' && !(String(c.value) in SPONGE_BY_ID)) return false;
    if (c.key === 'cream' && !(String(c.value) in CAKE_CREAM_BY_ID)) return false;
    if (c.key === 'filling' && !(String(c.value) in FILLING_BY_ID)) return false;
    if (c.key === 'bake' && !['soft', 'perfect', 'toasty'].includes(String(c.value))) return false;
    if (c.key === 'icing' && !(String(c.value) in ICING_BY_ID)) return false;
    if (c.key === 'icingStyle' && !(String(c.value) in ICING_STYLE_BY_ID)) return false;
    if (c.key === 'steam' && c.value !== true && c.value !== 'true') return false;
  }
  return true;
}

export function evaluateCondition(condition: MissionCondition, payload: BakerWorkPayload): boolean {
  const layers = Array.isArray(payload.layers) ? payload.layers : [];
  switch (condition.key) {
    case 'layers':
      return layers.length === Number(condition.value);
    case 'sponge':
      return layers.some((l) => l.sponge === condition.value);
    case 'cream':
      return layers.some((l) => l.cream === condition.value);
    case 'filling':
      return (payload.fillings ?? []).includes(condition.value as CakeFillingId);
    case 'bake':
      return payload.bake === condition.value;
    case 'steam':
      return Boolean(payload.steamed) === (condition.value === true || condition.value === 'true');
    case 'icing':
      return payload.icing === condition.value;
    case 'icingStyle':
      return payload.icingStyle === condition.value;
    default: {
      if (condition.key.startsWith('topping:')) {
        const id = condition.key.slice('topping:'.length);
        const has = (payload.toppings ?? []).some((t) => t.id === id);
        return Boolean(condition.value) === has;
      }
      return false;
    }
  }
}

export function evaluateBakerOrder(conditions: MissionCondition[], payload: BakerWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateCondition(c, payload),
  }));
}

export function allConditionsMet(checks: OrderCheck[]): boolean {
  return checks.every((c) => c.met);
}

// ── 페이로드 정리 · 기본값 ────────────────────────────────────
export function normalizeLayers(raw: unknown): CakeLayer[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: CakeLayer[] = [];
  for (const item of list.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const l = item as { sponge?: unknown; cream?: unknown };
    const sponge = String(l.sponge) in SPONGE_BY_ID ? (l.sponge as CakeSpongeId) : 'vanilla';
    const cream = String(l.cream) in CAKE_CREAM_BY_ID ? (l.cream as CakeCreamId) : 'milk';
    out.push({ sponge, cream });
  }
  while (out.length < 2) out.push({ sponge: 'vanilla', cream: 'milk' });
  return out;
}

export function normalizeFillings(raw: unknown): CakeFillingId[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: CakeFillingId[] = [];
  for (const x of list) {
    const id = String(x);
    if (id in FILLING_BY_ID && !out.includes(id as CakeFillingId)) out.push(id as CakeFillingId);
    if (out.length >= 2) break;
  }
  return out;
}

export function normalizeIcing(raw: unknown): CakeIcingId {
  return String(raw) in ICING_BY_ID ? (raw as CakeIcingId) : 'milk';
}

export function normalizeIcingStyle(raw: unknown): CakeIcingStyleId {
  return String(raw) in ICING_STYLE_BY_ID ? (raw as CakeIcingStyleId) : 'smooth';
}

export function sanitizePayloadToppings(list: BakerToppingPlacement[]): BakerToppingPlacement[] {
  return (list || []).slice(0, 16).map((t) => {
    const out: BakerToppingPlacement = {
      id: String(t.id),
      x: Math.max(-1, Math.min(1, Number(t.x) || 0)),
      y: Math.max(-1, Math.min(1, Number(t.y) || 0)),
      rot: Number(t.rot) || 0,
    };
    if (t.scale !== undefined && Number.isFinite(Number(t.scale))) {
      out.scale = Math.max(0.6, Math.min(1.6, Number(t.scale)));
    }
    return out;
  });
}

export function defaultCakePayload(): BakerWorkPayload {
  return {
    kind: 'baker',
    layers: [
      { sponge: 'vanilla', cream: 'milk' },
      { sponge: 'vanilla', cream: 'milk' },
      { sponge: 'vanilla', cream: 'milk' },
    ],
    fillings: [],
    bake: 'perfect',
    bakeMeter: 0.7,
    outerMeter: 0.75,
    heat: 'mid',
    steamed: false,
    icing: 'milk',
    icingStyle: 'smooth',
    toppings: [],
    dish: { ...DEFAULT_DISH },
  };
}

// ── 단면 서프라이즈 한 줄 ─────────────────────────────────────
export interface CakeSurprise {
  id: string;
  title: string;
  line: string;
}

export function cakeSurprise(payload: BakerWorkPayload): CakeSurprise {
  const has = (id: CakeFillingId) => (payload.fillings ?? []).includes(id);
  const layers = payload.layers ?? [];
  const sponges = layers.map((l) => l.sponge);
  const creams = layers.map((l) => l.cream);
  if (has('strawberry') && has('choco_chip')) return { id: 'straw-choco', title: '달콤 쌍둥이!', line: '딸기+초코칩이 단면에 콕콕콕! 최고 인기 조합이에요.' };
  if (has('blueberry') && (sponges.includes('matcha') || creams.includes('matcha'))) return { id: 'matcha-berry', title: '숲속 베리!', line: '말차+블루베리는 숲속을 걷는 초록 보라 조합!' };
  if (has('banana') && (sponges.includes('choco') || creams.includes('choco'))) return { id: 'choco-banana', title: '환상의 단짝!', line: '초코+바나나는 달콤함이 두 배가 되는 단짝!' };
  if (has('cherry') && payload.icingStyle === 'drip') return { id: 'cherry-drip', title: '빨간 물방울!', line: '체리가 흘러내리는 아이싱 위에서 반짝!' };
  if (has('mango') && has('cherry')) return { id: 'tropical-red', title: '열대 과일 파티!', line: '망고와 체리가 단면에서 빨강 주황 물결을 그려요!' };
  if (payload.steamed) return { id: 'steam-cloud', title: '구름처럼 폭신!', line: '스팀을 부렸더니 단면이 구름처럼 촉촉해졌어요!' };
  if (payload.bake === 'toasty') return { id: 'toasty', title: '바삭 소리!', line: '바삭 구움! 단면 가장자리가 황금빛으로 반짝!' };
  if (payload.bake === 'soft') return { id: 'soft', title: '촉촉 몽글!', line: '촉촉 몽글! 숟가락으로 떠먹으면 폭신해요!' };
  if (layers.length >= 4) return { id: 'four-layer', title: '욕심쟁이 4층!', line: '한입에 다 못 먹는 4층! 단면에 네 줄 무늬가 켜켜이!' };
  if (payload.icingStyle === 'swirl') return { id: 'swirl', title: '빙글빙글 소용돌이!', line: '단면에도 소용돌이 아이싱이 돌고 돌아요!' };
  if (new Set(sponges).size >= 3) return { id: 'rainbow', title: '무지개 단면!', line: '층마다 다른 색 시트! 단면이 무지개 줄무늬!' };
  if (sponges.includes('carrot')) return { id: 'carrot', title: '촉촉 당근 케이크!', line: '당근 시트의 달콤한 향이 단면 가득 퍼져요!' };
  return { id: 'one-and-only', title: '세상에 하나뿐!', line: '단면이 궁금해지는 세상에 하나뿐인 케이크 완성!' };
}

// ── 작품 이름 추천 ────────────────────────────────────────────
export function suggestWorkTitle(payload: BakerWorkPayload): string {
  const layers = payload.layers ?? [];
  const icing = ICING_BY_ID[payload.icing]?.short ?? '';
  const top = (payload.toppings ?? [])[0] ? TOPPING_BY_ID[payload.toppings[0].id]?.name : '';
  const filling = (payload.fillings ?? [])[0] ? FILLING_BY_ID[payload.fillings[0]].name.split(' ')[0] : '';
  const main = filling || top || icing || '몽글';
  const base = `${main} ${layers.length}층 케이크`;
  return base.length > 16 ? base.slice(0, 16) : base;
}
