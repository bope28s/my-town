import type {
  FloristFlowerId,
  FloristLeafId,
  FloristStyleId,
  FloristWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
  WaterLevel,
} from '../domain/types';

/** 물주기 게이지: 0.55~0.85 가 '촉촉 싱그러움' 구간 */
export const WATER_SWEET_MIN = 0.55;
export const WATER_SWEET_MAX = 0.85;
export const WATER_FILL_PER_SEC = 0.62;

export function waterLevelFromMeter(meter: number): WaterLevel {
  const m = Math.max(0, Math.min(1, Number(meter) || 0));
  if (m < WATER_SWEET_MIN) return 'thirsty';
  if (m <= WATER_SWEET_MAX) return 'perfect';
  return 'over';
}

export interface FloristWaterUi {
  /** 실제 성공 조건(초록 구간)을 채웠는지 — 다음 단계·꾸미기 가능 조건 */
  waterOk: boolean;
  pourLabel: string;
  retryLabel: string;
  retryStrong: boolean;
  nextDisabled: boolean;
  guide: string;
}

/** 물주기 버튼·설명·다음 단계 활성화가 모두 같은 성공 조건(초록 구간)을 쓰도록 한 곳에서 만든다 */
export function floristWaterUi(level: WaterLevel, watered: boolean, pouring: boolean): FloristWaterUi {
  const waterOk = level === 'perfect';
  const pourLabel = watered
    ? waterOk
      ? '물 줬어요!'
      : level === 'thirsty'
        ? '물이 부족해요'
        : '물이 너무 많아요'
    : pouring
      ? '물 주는 중...'
      : '꾹 눌러 물 주기';
  const retryLabel = waterOk ? '다시 물 주기' : level === 'thirsty' ? '다시 물 주기 (부족)' : '다시 물 주기 (과다)';
  const guide = waterOk
    ? '초록 구간에 딱 맞췄어요!'
    : watered
      ? level === 'thirsty'
        ? '물이 부족해요 — 다시 물 주기!'
        : '물이 너무 많아요 — 다시 물 주기!'
      : '꾹 누르고 있다가 초록 구간에서 손을 떼요!';
  return { waterOk, pourLabel, retryLabel, retryStrong: watered && !waterOk, nextDisabled: !waterOk, guide };
}

export const WATER_LEVELS: Record<WaterLevel, { name: string; message: string }> = {
  thirsty: { name: '물이 부족해요', message: '물을 조금 더 줘서 초록 구간에서 멈춰야 해요!' },
  perfect: { name: '촉촉 싱그러움', message: '꽃들이 기분 좋아 보여요! 다음 단계로 가요' },
  over: { name: '물이 너무 많아요', message: '물을 다시 줘서 초록 구간에서 멈춰야 해요!' },
};

export interface FloristStyleDef {
  id: FloristStyleId;
  name: string;
  hint: string;
}

export const FLORIST_STYLES: FloristStyleDef[] = [
  { id: 'bouquet', name: '꽃다발', hint: '포장지에 싸서 선물하기 좋아요' },
  { id: 'pot', name: '화분', hint: '화분에 심어 오래오래 곁에 둬요' },
];

export interface FloristFlowerDef {
  id: FloristFlowerId;
  name: string;
  color: string;
  hint: string;
}

export const FLORIST_FLOWERS: FloristFlowerDef[] = [
  { id: 'rose', name: '장미', color: '#EFA9BC', hint: '포근한 분홍 장미' },
  { id: 'tulip', name: '튤립', color: '#F3B26B', hint: '봄 햇살 같은 튤립' },
  { id: 'sunflower', name: '해바라기', color: '#F4CE5A', hint: '해님을 닮은 해바라기' },
  { id: 'daisy', name: '데이지', color: '#FFFDF8', hint: '하얀 꽃잎의 데이지' },
];

export interface FloristLeafDef {
  id: FloristLeafId;
  name: string;
  hint: string;
}

export const FLORIST_LEAVES: FloristLeafDef[] = [
  { id: 'green', name: '초록 잎', hint: '싱그러운 초록 잎' },
  { id: 'silver', name: '은빛 잎', hint: '부드러운 은빛 잎' },
  { id: 'heart', name: '하트 잎', hint: '사랑스런 하트 잎' },
];

export interface FloristOptionDef {
  id: string;
  name: string;
  hint: string;
}

export const FLORIST_WRAPS: FloristOptionDef[] = [
  { id: 'cream', name: '크림 포장지', hint: '포근한 크림색' },
  { id: 'pink', name: '분홍 포장지', hint: '사랑스러운 분홍색' },
  { id: 'mint', name: '민트 포장지', hint: '산뜻한 민트색' },
  { id: 'sky', name: '하늘 포장지', hint: '맑은 하늘색' },
];

export const FLORIST_RIBBONS: FloristOptionDef[] = [
  { id: 'pink', name: '분홍 리본', hint: '말랑한 분홍 리본' },
  { id: 'sage', name: '세이지 리본', hint: '차분한 세이지 리본' },
  { id: 'butter', name: '버터 리본', hint: '노란 버터 리본' },
  { id: 'lavender', name: '라벤더 리본', hint: '보랏빛 라벤더 리본' },
];

export const FLORIST_CARDS: FloristOptionDef[] = [
  { id: 'heart', name: '하트 카드', hint: '고마운 마음을 담아요' },
  { id: 'star', name: '별 카드', hint: '반짝이는 축하 카드' },
  { id: 'flower', name: '꽃 카드', hint: '꽃이 피어난 카드' },
];

export const FLORIST_POTS: FloristOptionDef[] = [
  { id: 'terracotta', name: '테라코타 화분', hint: '따뜻한 흙빛 화분' },
  { id: 'sage', name: '세이지 화분', hint: '산뜻한 민트빛 화분' },
];

export const STYLE_BY_ID: Record<string, FloristStyleDef> = Object.fromEntries(FLORIST_STYLES.map((s) => [s.id, s]));
export const FLOWER_BY_ID: Record<string, FloristFlowerDef> = Object.fromEntries(FLORIST_FLOWERS.map((f) => [f.id, f]));
export const LEAF_BY_ID: Record<string, FloristLeafDef> = Object.fromEntries(FLORIST_LEAVES.map((l) => [l.id, l]));
export const WRAP_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_WRAPS.map((w) => [w.id, w]));
export const RIBBON_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_RIBBONS.map((r) => [r.id, r]));
export const CARD_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_CARDS.map((c) => [c.id, c]));
export const POT_BY_ID: Record<string, FloristOptionDef> = Object.fromEntries(FLORIST_POTS.map((p) => [p.id, p]));

export interface FloristOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_FLORIST_ORDER: FloristOrderTemplate = {
  templateId: 'florist-first',
  title: '라벤더 리본 장미 꽃다발',
  icon: '💐',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'flower', label: '장미 꽃', icon: '🌹', value: 'rose', hint: '꽃 고르기에서 장미를 골라요' },
    { key: 'ribbon', label: '라벤더 리본', icon: '🎀', value: 'lavender', hint: '꾸미기에서 라벤더 리본을 달아요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FLORIST_ORDER_POOL: FloristOrderTemplate[] = [
  {
    templateId: 'florist-tulip-pot',
    title: '봄 햇살 튤립 화분',
    icon: '🌷',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'flower', label: '튤립 꽃', icon: '🌷', value: 'tulip', hint: '꽃 고르기에서 튤립을 골라요' },
      { key: 'style', label: '화분 스타일', icon: '🪴', value: 'pot', hint: '꽃 스타일에서 화분을 골라요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'florist-sunflower-star',
    title: '해바라기 별 카드',
    icon: '🌻',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'flower', label: '해바라기', icon: '🌻', value: 'sunflower', hint: '꽃 고르기에서 해바라기를 골라요' },
      { key: 'card', label: '별 카드', icon: '⭐', value: 'star', hint: '꾸미기에서 별 카드를 달아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'florist-daisy-sky',
    title: '하늘 포장지 데이지',
    icon: '🌼',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'flower', label: '데이지', icon: '🌼', value: 'daisy', hint: '꽃 고르기에서 데이지를 골라요' },
      { key: 'wrap', label: '하늘 포장지', icon: '💙', value: 'sky', hint: '꾸미기에서 하늘 포장지를 골라요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'florist-silver-leaf-pot',
    title: '은빛 잎 화분',
    icon: '🍃',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'style', label: '화분 스타일', icon: '🪴', value: 'pot', hint: '꽃 스타일에서 화분을 골라요' },
      { key: 'leaf', label: '은빛 잎', icon: '🍃', value: 'silver', hint: '잎 고르기에서 은빛 잎을 골라요' },
    ],
    reward: { coins: 28, xp: 14 },
  },
  {
    templateId: 'florist-water-perfect',
    title: '촉촉 물주기 꽃다발',
    icon: '💧',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'style', label: '꽃다발', icon: '💐', value: 'bouquet', hint: '꽃 스타일에서 꽃다발을 골라요' },
      { key: 'water', label: '촉촉 싱그러움', icon: '💧', value: 'perfect', hint: '물주기 게이지를 초록 구간에서 멈춰요' },
    ],
    reward: { coins: 25, xp: 12 },
  },
  {
    templateId: 'florist-butter-daisy',
    title: '버터 리본 데이지',
    icon: '🎀',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'flower', label: '데이지', icon: '🌼', value: 'daisy', hint: '꽃 고르기에서 데이지를 골라요' },
      { key: 'ribbon', label: '버터 리본', icon: '🎀', value: 'butter', hint: '꾸미기에서 버터 리본을 달아요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
];

export function isFloristConditionKeyValid(key: string): boolean {
  return ['style', 'flower', 'leaf', 'water', 'wrap', 'ribbon', 'card'].includes(key);
}

export function validateFloristConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isFloristConditionKeyValid(c.key)) return false;
    const v = String(c.value);
    if (c.key === 'style' && !(v in STYLE_BY_ID)) return false;
    if (c.key === 'flower' && !(v in FLOWER_BY_ID)) return false;
    if (c.key === 'leaf' && !(v in LEAF_BY_ID)) return false;
    if (c.key === 'water' && !['thirsty', 'perfect', 'over'].includes(v)) return false;
    if (c.key === 'wrap' && !(v in WRAP_BY_ID)) return false;
    if (c.key === 'ribbon' && !(v in RIBBON_BY_ID)) return false;
    if (c.key === 'card' && !(v in CARD_BY_ID)) return false;
  }
  return true;
}

export function evaluateFloristCondition(condition: MissionCondition, payload: FloristWorkPayload): boolean {
  switch (condition.key) {
    case 'style':
      return payload.style === condition.value;
    case 'flower':
      return payload.flower === condition.value;
    case 'leaf':
      return payload.leaf === condition.value;
    case 'water':
      return payload.waterLevel === condition.value;
    case 'wrap':
      // 포장지는 꽃다발에만 입혀진다 — 화분 스타일에서는 포장지 옵션이 보이지 않으므로 조건도 충족되지 않는다
      return payload.style === 'bouquet' && payload.wrap === condition.value;
    case 'ribbon':
      return payload.ribbon === condition.value;
    case 'card':
      return payload.card === condition.value;
    default:
      return false;
  }
}

export function evaluateFloristOrder(conditions: MissionCondition[], payload: FloristWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    // 화분 스타일에서 포장지 조건이 남아 있으면 왜 안 되는지 알려 준다
    hint: c.key === 'wrap' && payload.style === 'pot' ? '꽃다발 스타일로 바꾸고 꾸미기에서 포장지를 골라요' : c.hint,
    met: evaluateFloristCondition(c, payload),
  }));
}

export function suggestFloristTitle(payload: FloristWorkPayload): string {
  const ribbon = payload.ribbon !== 'none' ? RIBBON_BY_ID[payload.ribbon]?.name.replace(' 리본', '') : '';
  const flower = FLOWER_BY_ID[payload.flower]?.name ?? '꽃';
  const style = STYLE_BY_ID[payload.style]?.name ?? '꽃다발';
  const parts = [ribbon, flower, style].filter(Boolean);
  const base = parts.join(' ');
  return base.length > 16 ? base.slice(0, 16) : base;
}
