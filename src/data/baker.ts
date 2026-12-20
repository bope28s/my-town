import type {
  BakerDish,
  BakerShapeId,
  BakerToppingPlacement,
  BakerWorkPayload,
  BakeLevel,
  DishShapeId,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

export const ROOM_COLS = 9;
export const ROOM_ROWS = 5;

export interface BakerShapeDef {
  id: BakerShapeId;
  name: string;
  /** 카드에 짧게 보여 주는 이름 (v0.3) */
  short: string;
  emoji: string;
  hint: string;
}

export const BAKER_SHAPES: BakerShapeDef[] = [
  { id: 'cookie', name: '동그란 쿠키', short: '동그란', emoji: '🍪', hint: '동글동글 맛있는 쿠키' },
  { id: 'star', name: '별 쿠키', short: '별', emoji: '⭐', hint: '반짝반짝 별 모양' },
  { id: 'heart', name: '하트 쿠키', short: '하트', emoji: '💗', hint: '사랑을 담은 하트' },
  { id: 'toast', name: '식빵', short: '식빵', emoji: '🍞', hint: '폭신폭신 식빵' },
];

export interface DoughColorDef {
  id: string;
  name: string;
  emoji: string;
  base: string;
  light: string;
  dark: string;
}

export const DOUGH_COLORS: DoughColorDef[] = [
  { id: 'butter', name: '버터 노랑', emoji: '🧈', base: '#f0cc8c', light: '#fae3bb', dark: '#d4a35f' },
  { id: 'cocoa', name: '초코 갈색', emoji: '🍫', base: '#b58b6f', light: '#d8b49c', dark: '#8c6750' },
  { id: 'strawberry', name: '딸기 분홍', emoji: '🍓', base: '#efaabc', light: '#fad3dd', dark: '#d08397' },
  { id: 'matcha', name: '말차 초록', emoji: '🍵', base: '#accd90', light: '#d2e7be', dark: '#87aa6c' },
];

export interface CreamDef {
  id: string;
  name: string;
  emoji: string;
  base: string;
  light: string;
  dark: string;
}

export const CREAMS: CreamDef[] = [
  { id: 'pink', name: '분홍 크림', emoji: '🌸', base: '#F2C4CE', light: '#FBE4E9', dark: '#D79FAA' },
  { id: 'white', name: '하양 크림', emoji: '🤍', base: '#FFF8EE', light: '#ffffff', dark: '#E8D9C6' },
  { id: 'choco', name: '초코 크림', emoji: '🍫', base: '#A67F68', light: '#C9A894', dark: '#7E5C49' },
  { id: 'mint', name: '민트 크림', emoji: '🌿', base: '#BEDFD2', light: '#E0F3EB', dark: '#96C2B1' },
  { id: 'lavender', name: '보라 크림', emoji: '💜', base: '#D3C7EA', light: '#EEE8F8', dark: '#AFA0CC' },
];

export interface ToppingDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  size: number;
}

export const TOPPINGS: ToppingDef[] = [
  { id: 'strawberry', name: '딸기', emoji: '🍓', color: '#ff6b81', size: 1.15 },
  { id: 'blueberry', name: '블루베리', emoji: '🫐', color: '#7b86e8', size: 0.8 },
  { id: 'candle', name: '생일 초', emoji: '🕯️', color: '#ffd166', size: 1.1 },
  { id: 'chocochip', name: '초코칩', emoji: '🍫', color: '#7a4a30', size: 0.7 },
  { id: 'star_candy', name: '별 사탕', emoji: '⭐', color: '#ffd93d', size: 0.9 },
  { id: 'heart_candy', name: '하트 사탕', emoji: '💗', color: '#ff8fb1', size: 0.9 },
];

export const TOPPING_BY_ID: Record<string, ToppingDef> = Object.fromEntries(TOPPINGS.map((t) => [t.id, t]));
export const CREAM_BY_ID: Record<string, CreamDef> = Object.fromEntries(CREAMS.map((c) => [c.id, c]));
export const DOUGH_BY_ID: Record<string, DoughColorDef> = Object.fromEntries(DOUGH_COLORS.map((d) => [d.id, d]));
export const SHAPE_BY_ID: Record<string, BakerShapeDef> = Object.fromEntries(BAKER_SHAPES.map((s) => [s.id, s]));

export const BAKE_LEVELS: Record<BakeLevel, { name: string; emoji: string; message: string }> = {
  soft: { name: '몽글몽글 덜 익음', emoji: '🤍', message: '말랑말랑! 쫀득한 식감이에요' },
  perfect: { name: '노릇노릇 딱 좋음', emoji: '✨', message: '따뜻한 빵 냄새가 솔솔~' },
  toasty: { name: '바삭바삭 살짝 구움', emoji: '🍯', message: '바삭한 식감도 맛있어요' },
};

// ── 그릇 선택 (v0.3): 모양 4종 × 파스텔 색상 5종 ───────────────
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

/** 레벨별 성장 목표 · 보상 미리보기 (v0.3) */
export interface GrowthRewardPreview {
  level: number;
  xpNeeded: number;
  recipe: { name: string; icon: BakerShapeId };
  furniture: { name: string; itemId: string };
  outfit: { name: string; accessory: string };
}

export const GROWTH_REWARDS: Record<number, GrowthRewardPreview> = {
  2: {
    level: 2,
    xpNeeded: 60,
    recipe: { name: '시나몬 롤 쿠키', icon: 'cookie' },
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
    recipe: { name: '무지개 식빵', icon: 'toast' },
    furniture: { name: '별 조명', itemId: 'star_lamp' },
    outfit: { name: '제빵사 조리복', accessory: 'baker_hat' },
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

/** 오븐 타이머: 0~1을 왕복하며, 0.28~0.72 구간이 '딱 좋음' */
export const OVEN_SWEET_MIN = 0.28;
export const OVEN_SWEET_MAX = 0.72;
export const OVEN_SWEEP_PERIOD = 1.9; // 초

export function bakeLevelFromMeter(meter: number): BakeLevel {
  if (meter < OVEN_SWEET_MIN || meter > OVEN_SWEET_MAX + 0.14) {
    return meter < OVEN_SWEET_MIN ? 'soft' : 'toasty';
  }
  if (meter <= OVEN_SWEET_MAX) return 'perfect';
  return 'toasty';
}

export function isSweetZone(meter: number): boolean {
  return meter >= OVEN_SWEET_MIN && meter <= OVEN_SWEET_MAX;
}

export interface BakerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

/** 첫 주문 — 꼭 필요한 조건은 딱 2가지! 나머지는 모두 아이 마음대로 */
export const FIRST_BAKER_ORDER: BakerOrderTemplate = {
  templateId: 'baker-first',
  title: '분홍 크림 딸기 쿠키',
  icon: '🍓',
  fromName: '미나',
  type: 'normal',
  conditions: [
    {
      key: 'cream',
      label: '분홍 크림',
      icon: '🌸',
      value: 'pink',
      hint: '꾸미기에서 분홍 크림을 골라요',
    },
    {
      key: 'topping:strawberry',
      label: '딸기 토핑',
      icon: '🍓',
      value: true,
      hint: '딸기를 쿠키 위에 올려요',
    },
  ],
  reward: { coins: 35, xp: 20 },
};

/** 다음 주문들 — 모두 조건 1~2개, 모양·색·토핑·이름은 자유 */
export const BAKER_ORDER_POOL: BakerOrderTemplate[] = [
  {
    templateId: 'baker-heart-choco',
    title: '하트 초코 쿠키',
    icon: '🍫',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'shape', label: '하트 모양', icon: '💗', value: 'heart', hint: '하트 모양 반죽을 골라요' },
      { key: 'cream', label: '초코 크림', icon: '🍫', value: 'choco', hint: '초코 크림을 발라요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'baker-star-party',
    title: '별빛 생일 쿠키',
    icon: '⭐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'shape', label: '별 모양', icon: '⭐', value: 'star', hint: '별 모양 반죽을 골라요' },
      { key: 'topping:candle', label: '생일 초', icon: '🕯️', value: true, hint: '생일 초를 꽂아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'baker-mint-dream',
    title: '몽글 민트 쿠키',
    icon: '🌿',
    fromName: '토토',
    type: 'normal',
    conditions: [{ key: 'cream', label: '민트 크림', icon: '🌿', value: 'mint', hint: '민트 크림을 발라요' }],
    reward: { coins: 25, xp: 12 },
  },
  {
    templateId: 'baker-berry-berry',
    title: '베리베리 간식',
    icon: '🫐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'topping:blueberry', label: '블루베리', icon: '🫐', value: true, hint: '블루베리를 올려요' },
      { key: 'topping:strawberry', label: '딸기', icon: '🍓', value: true, hint: '딸기도 같이 올려요' },
    ],
    reward: { coins: 35, xp: 18 },
  },
  {
    templateId: 'baker-heart-party',
    title: '생일 축하 쿠키',
    icon: '🎂',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'topping:candle', label: '생일 초', icon: '🕯️', value: true, hint: '생일 초를 꽂아요' },
      { key: 'topping:heart_candy', label: '하트 사탕', icon: '💗', value: true, hint: '하트 사탕을 올려요' },
    ],
    reward: { coins: 35, xp: 18 },
  },
  {
    templateId: 'baker-bread-strawberry',
    title: '달콤 딸기 식빵',
    icon: '🍞',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'shape', label: '식빵 모양', icon: '🍞', value: 'toast', hint: '식빵 모양 반죽을 골라요' },
      { key: 'topping:strawberry', label: '딸기', icon: '🍓', value: true, hint: '딸기를 올려요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
];

const ALLOWED_CONDITION_KEYS = new Set(['shape', 'dough', 'bake', 'cream']);

export function isConditionKeyValid(key: string): boolean {
  if (ALLOWED_CONDITION_KEYS.has(key)) return true;
  if (key.startsWith('topping:')) {
    const id = key.slice('topping:'.length);
    return id in TOPPING_BY_ID;
  }
  return false;
}

/** 미션 조건이 현재 레시피·재료와 맞는지 검증 (GDD §9.3) */
export function validateMissionConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isConditionKeyValid(c.key)) return false;
    if (c.key === 'shape' && !(String(c.value) in SHAPE_BY_ID)) return false;
    if (c.key === 'dough' && !(String(c.value) in DOUGH_BY_ID)) return false;
    if (c.key === 'cream' && !(String(c.value) in CREAM_BY_ID)) return false;
    if (c.key === 'bake' && !['soft', 'perfect', 'toasty'].includes(String(c.value))) return false;
  }
  return true;
}

export function evaluateCondition(condition: MissionCondition, payload: BakerWorkPayload): boolean {
  switch (condition.key) {
    case 'shape':
      return payload.shape === condition.value;
    case 'dough':
      return payload.doughColor === condition.value;
    case 'bake':
      return payload.bake === condition.value;
    case 'cream':
      return payload.cream === condition.value;
    default: {
      if (condition.key.startsWith('topping:')) {
        const id = condition.key.slice('topping:'.length);
        const has = payload.toppings.some((t) => t.id === id);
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

/** 작품 이름 기본 추천 (아이는 마음대로 바꿀 수 있어요) */export function sanitizePayloadToppings(list: BakerToppingPlacement[]): BakerToppingPlacement[] {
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

export function suggestWorkTitle(payload: BakerWorkPayload): string {
  const shape = SHAPE_BY_ID[payload.shape]?.name.replace(' 쿠키', '') ?? '쿠키';
  const cream = payload.cream ? CREAM_BY_ID[payload.cream]?.name.replace(' 크림', '') : '';
  const top = payload.toppings[0] ? TOPPING_BY_ID[payload.toppings[0].id]?.name : '';
  const parts = [cream, top, shape].filter(Boolean);
  const base = parts.length > 0 ? parts.join(' ') : '몽글 쿠키';
  return base.length > 16 ? base.slice(0, 16) : base;
}
