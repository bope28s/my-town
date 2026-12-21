import type {
  MissionCondition,
  MissionType,
  OrderCheck,
  VetAnimalId,
  VetCardId,
  VetCluePair,
  VetWorkPayload,
} from '../domain/types';

export interface VetToolDef {
  id: string;
  name: string;
  hint: string;
}

export const VET_TOOLS: VetToolDef[] = [
  { id: 'thermometer', name: '체온계', hint: '열이 나는지 콕 찍어 재요' },
  { id: 'bandage', name: '붕대', hint: '다친 곳을 부드럽게 감아요' },
  { id: 'warm_pack', name: '따뜻한 찜질팩', hint: '아픈 배를 따뜻하게 해요' },
  { id: 'ointment', name: '연고', hint: '가려운 곳에 살살 발라요' },
  { id: 'water_bowl', name: '물그릇', hint: '시원한 물을 마시게 해요' },
  { id: 'snack', name: '영양 간식', hint: '기운을 북돋아 줘요' },
];

export const TOOL_BY_ID: Record<string, VetToolDef> = Object.fromEntries(VET_TOOLS.map((t) => [t.id, t]));

export interface VetSymptomDef {
  id: string;
  label: string;
  hint: string;
}

export const VET_SYMPTOMS: VetSymptomDef[] = [
  { id: 'fever', label: '열이 펄펄 나요', hint: '체온을 재 봐요' },
  { id: 'paw', label: '발이 빨개요', hint: '다친 곳을 감아 줘요' },
  { id: 'tummy', label: '배가 콕콕 아파요', hint: '배를 따뜻하게 해 줘요' },
  { id: 'ear', label: '귀를 자꾸 긁어요', hint: '연고를 살살 발라요' },
  { id: 'thirsty', label: '물을 찾아요', hint: '시원한 물을 줘요' },
  { id: 'tired', label: '기운이 없어요', hint: '영양 간식을 줘요' },
];

export const SYMPTOM_BY_ID: Record<string, VetSymptomDef> = Object.fromEntries(VET_SYMPTOMS.map((s) => [s.id, s]));

export interface VetAnimalDef {
  id: VetAnimalId;
  name: string;
  kind: string;
  /** 이 동물 친구가 오늘 보여 주는 단서 3가지와 알맞은 돌봄 */
  pairs: VetCluePair[];
  card: VetCardId;
}

export const VET_ANIMALS: VetAnimalDef[] = [
  {
    id: 'dog',
    name: '콩이',
    kind: '강아지',
    pairs: [
      { symptom: 'fever', tool: 'thermometer' },
      { symptom: 'paw', tool: 'bandage' },
      { symptom: 'tired', tool: 'snack' },
    ],
    card: 'heart',
  },
  {
    id: 'cat',
    name: '보리',
    kind: '고양이',
    pairs: [
      { symptom: 'ear', tool: 'ointment' },
      { symptom: 'fever', tool: 'thermometer' },
      { symptom: 'thirsty', tool: 'water_bowl' },
    ],
    card: 'paw',
  },
  {
    id: 'rabbit',
    name: '루루',
    kind: '토끼',
    pairs: [
      { symptom: 'tummy', tool: 'warm_pack' },
      { symptom: 'paw', tool: 'bandage' },
      { symptom: 'tired', tool: 'snack' },
    ],
    card: 'star',
  },
];

export const ANIMAL_BY_ID: Record<string, VetAnimalDef> = Object.fromEntries(VET_ANIMALS.map((a) => [a.id, a]));

export interface VetCardDef {
  id: VetCardId;
  name: string;
  hint: string;
}

export const VET_CARDS: VetCardDef[] = [
  { id: 'heart', name: '하트 케어 카드', hint: '따뜻한 마음이 담긴 카드' },
  { id: 'star', name: '별 케어 카드', hint: '반짝반짝 회복을 축하해요' },
  { id: 'paw', name: '발바닥 케어 카드', hint: '발바닥 도장이 찍힌 카드' },
  { id: 'rainbow', name: '무지개 케어 카드', hint: '무지개처럼 환해진 카드' },
];

export const CARD_BY_ID: Record<string, VetCardDef> = Object.fromEntries(VET_CARDS.map((c) => [c.id, c]));

export function animalDisplayName(animal: VetAnimalId): string {
  const def = ANIMAL_BY_ID[animal];
  return def ? `${def.kind} ${def.name}` : '동물 친구';
}

export interface VetOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_VET_ORDER: VetOrderTemplate = {
  templateId: 'vet-first',
  title: '열이 나는 강아지 콩이',
  icon: '🐶',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'animal', label: '강아지 콩이', icon: '🐶', value: 'dog', hint: '오늘은 강아지 콩이를 돌봐요' },
    { key: 'tool:thermometer', label: '체온계로 열 재기', icon: '🌡️', value: true, hint: '열이 난다는 단서에 체온계를 짝지어요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const VET_ORDER_POOL: VetOrderTemplate[] = [
  {
    templateId: 'vet-cat-ear',
    title: '귀를 긁는 고양이 보리',
    icon: '🐱',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'animal', label: '고양이 보리', icon: '🐱', value: 'cat', hint: '고양이 보리를 돌봐요' },
      { key: 'tool:ointment', label: '연고 발라 주기', icon: '🧴', value: true, hint: '귀를 긁는다는 단서에 연고를 짝지어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'vet-cat-water',
    title: '물을 찾는 고양이 보리',
    icon: '🐱',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'animal', label: '고양이 보리', icon: '🐱', value: 'cat', hint: '고양이 보리를 돌봐요' },
      { key: 'tool:water_bowl', label: '물그릇 주기', icon: '💧', value: true, hint: '물을 찾는다는 단서에 물그릇을 짝지어요' },
    ],
    reward: { coins: 28, xp: 14 },
  },
  {
    templateId: 'vet-rabbit-tummy',
    title: '배가 아픈 토끼 루루',
    icon: '🐰',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'animal', label: '토끼 루루', icon: '🐰', value: 'rabbit', hint: '토끼 루루를 돌봐요' },
      { key: 'tool:warm_pack', label: '따뜻한 찜질팩', icon: '💗', value: true, hint: '배가 아프다는 단서에 찜질팩을 짝지어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'vet-dog-paw',
    title: '발을 다친 강아지 콩이',
    icon: '🐶',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'animal', label: '강아지 콩이', icon: '🐶', value: 'dog', hint: '강아지 콩이를 돌봐요' },
      { key: 'tool:bandage', label: '붕대로 감아 주기', icon: '🩹', value: true, hint: '발이 빨갛다는 단서에 붕대를 짝지어요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'vet-rabbit-tired',
    title: '기운 없는 토끼 루루',
    icon: '🐰',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'animal', label: '토끼 루루', icon: '🐰', value: 'rabbit', hint: '토끼 루루를 돌봐요' },
      { key: 'tool:snack', label: '영양 간식 주기', icon: '🍪', value: true, hint: '기운이 없다는 단서에 간식을 짝지어요' },
    ],
    reward: { coins: 28, xp: 14 },
  },
  {
    templateId: 'vet-star-card',
    title: '반짝 별 케어 카드',
    icon: '⭐',
    fromName: '미나',
    type: 'normal',
    conditions: [{ key: 'card', label: '별 케어 카드', icon: '⭐', value: 'star', hint: '케어 카드에서 별 카드를 골라요' }],
    reward: { coins: 25, xp: 12 },
  },
];

export function isVetConditionKeyValid(key: string): boolean {
  if (key === 'animal' || key === 'card') return true;
  if (key.startsWith('tool:')) return key.slice('tool:'.length) in TOOL_BY_ID;
  return false;
}

export function validateVetConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  let animal: string | null = null;
  for (const c of conditions) {
    if (!isVetConditionKeyValid(c.key)) return false;
    if (c.key === 'animal') {
      if (!(String(c.value) in ANIMAL_BY_ID)) return false;
      animal = String(c.value);
    }
    if (c.key === 'card' && !(String(c.value) in CARD_BY_ID)) return false;
  }
  for (const c of conditions) {
    if (c.key.startsWith('tool:')) {
      const tool = c.key.slice('tool:'.length);
      if (!animal) return false;
      const def = ANIMAL_BY_ID[animal];
      if (!def.pairs.some((p) => p.tool === tool)) return false;
    }
  }
  return true;
}

export function evaluateVetCondition(condition: MissionCondition, payload: VetWorkPayload): boolean {
  if (condition.key === 'animal') return payload.animal === condition.value;
  if (condition.key === 'card') return payload.card === condition.value;
  if (condition.key.startsWith('tool:')) {
    const id = condition.key.slice('tool:'.length);
    return payload.pairs.some((p) => p.tool === id);
  }
  return false;
}

export function evaluateVetOrder(conditions: MissionCondition[], payload: VetWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateVetCondition(c, payload),
  }));
}

export function suggestVetTitle(payload: VetWorkPayload): string {
  const name = animalDisplayName(payload.animal);
  const card = CARD_BY_ID[payload.card]?.name.replace(' 케어 카드', '') ?? '';
  const base = card ? `${name} ${card} 카드` : `${name} 케어 카드`;
  return base.length > 16 ? base.slice(0, 16) : base;
}
