import type {
  FarmerBasketId,
  FarmerCareId,
  FarmerCropId,
  FarmerLayoutId,
  FarmerPlant,
  FarmerRibbonId,
  FarmerTagId,
  FarmerWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

/**
 * v3 7단계 — 농부(햇살 농장 / 텃밭 온실) 3단계 미니게임 데이터.
 *
 *  1단계: 씨앗 고르기 & 텃밭 구획에 심기 — 4칸/6칸 텃밭 구획에 작물 6종 씨앗을 심는다
 *  2단계: 햇빛·물·영양 흙으로 가꾸기 — 작물마다 순서가 다른 돌봄(햇빛 창문 · 물뿌리개 · 영양 흙)으로
 *         새싹 → 꽃 → 열매 순서로 키운다
 *  3단계: 수확 & 바구니 담기 — 다 자란 작물을 톡톡 수확해 바구니(3종)에 담고 리본·라벨 태그를 골라 완성
 *
 * 예술가(빈 캔버스에 직접 그리기)와 달리, 정해진 텃밭 구획에 씨앗을 심고 때에 맞는 돌봄으로 키워
 * 수확한 작물을 바구니에 담는 '과정·조립(코어 엔진 B)' 손맛이다. 실시간 대기 없이 한 번에 완성된다.
 */

export type FarmerTool = FarmerCareId | 'plant' | 'harvest';

export interface FarmerCropDef {
  id: FarmerCropId;
  /** 작물 이름 (딸기 · 당근 …) */
  name: string;
  /** 완성 이름에 쓰는 말 (딸기 바구니 …) */
  noun: string;
  hint: string;
  /** 3D 점토 작물 PNG 에셋 */
  asset: string;
  /** 기억 카드·견본 색 */
  hex: string;
  /** 기억 카드의 대표 이름 */
  lookLabel: string;
  /** 성장 단계(0→1 새싹 · 1→2 꽃 · 2→3 열매)마다 필요한 돌봄 — 씨앗마다 순서가 다르다 */
  care: [FarmerCareId, FarmerCareId, FarmerCareId];
}

export const FARMER_CROPS: FarmerCropDef[] = [
  {
    id: 'strawberry',
    name: '딸기',
    noun: '딸기 바구니',
    hint: '달콤한 빨간 딸기 — 물을 좋아해요',
    asset: 'farmer/crop-strawberry.png',
    hex: '#E86A5E',
    lookLabel: '딸기',
    care: ['water', 'sun', 'fertilizer'],
  },
  {
    id: 'carrot',
    name: '당근',
    noun: '당근 바구니',
    hint: '주황빛 당근 — 영양 흙을 좋아해요',
    asset: 'farmer/crop-carrot.png',
    hex: '#F29B4B',
    lookLabel: '당근',
    care: ['water', 'fertilizer', 'water'],
  },
  {
    id: 'tomato',
    name: '방울토마토',
    noun: '방울토마토 바구니',
    hint: '톡톡 터지는 방울토마토 — 햇빛을 좋아해요',
    asset: 'farmer/crop-tomato.png',
    hex: '#E0564B',
    lookLabel: '방울토마토',
    care: ['sun', 'water', 'fertilizer'],
  },
  {
    id: 'corn',
    name: '옥수수',
    noun: '옥수수 바구니',
    hint: '노랗고 알찬 옥수수 — 햇빛을 듬뿍 받아요',
    asset: 'farmer/crop-corn.png',
    hex: '#F4CE5A',
    lookLabel: '옥수수',
    care: ['water', 'sun', 'sun'],
  },
  {
    id: 'herb',
    name: '허브',
    noun: '허브 향기 바구니',
    hint: '향긋한 초록 허브 — 물을 자주 마셔요',
    asset: 'farmer/crop-herb.png',
    hex: '#6FB97A',
    lookLabel: '허브',
    care: ['water', 'water', 'sun'],
  },
  {
    id: 'sunflower',
    name: '해바라기',
    noun: '해바라기 바구니',
    hint: '해 닮은 노란 해바라기 — 햇빛이 제일 좋아요',
    asset: 'farmer/crop-sunflower.png',
    hex: '#F2B33D',
    lookLabel: '해바라기',
    care: ['sun', 'water', 'sun'],
  },
];
export const CROP_BY_ID: Record<string, FarmerCropDef> = Object.fromEntries(FARMER_CROPS.map((c) => [c.id, c]));

export interface FarmerCareDef {
  id: FarmerCareId;
  name: string;
  /** 도구 이름 (버튼 글자) */
  toolName: string;
  hint: string;
  /** 작물이 이 돌봄을 기다릴 때 보여 주는 말 */
  needLine: string;
  /** 잘못된 돌봄을 줬을 때 한 마디 */
  wrongLine: string;
  iconKey: string;
}

export const FARMER_CARE: FarmerCareDef[] = [
  {
    id: 'sun',
    name: '햇빛',
    toolName: '햇빛 창문',
    hint: '햇빛 창문을 활짝 열어 햇빛을 쬐어 줘요',
    needLine: '햇빛이 기다려요!',
    wrongLine: '지금은 햇빛이 아니라 다른 돌봄이 필요해요.',
    iconKey: 'sun',
  },
  {
    id: 'water',
    name: '물주기',
    toolName: '물뿌리개',
    hint: '물뿌리개로 흠뻑 물을 줘요',
    needLine: '목이 말라요!',
    wrongLine: '지금은 물을 줄 때가 아니에요.',
    iconKey: 'drop',
  },
  {
    id: 'fertilizer',
    name: '영양 흙',
    toolName: '영양 흙',
    hint: '영양 흙을 뿌려 든든하게 키워요',
    needLine: '영양 흙이 필요해요!',
    wrongLine: '지금은 영양 흙을 줄 때가 아니에요.',
    iconKey: 'sprout',
  },
];
export const CARE_BY_ID: Record<string, FarmerCareDef> = Object.fromEntries(FARMER_CARE.map((c) => [c.id, c]));

export interface FarmerLayoutDef {
  id: FarmerLayoutId;
  name: string;
  hint: string;
  count: number;
  cols: number;
}

export const FARMER_LAYOUTS: FarmerLayoutDef[] = [
  { id: 'beds4', name: '4칸 텃밭', hint: '아담한 네 칸 텃밭 — 처음 시작하기 좋아요', count: 4, cols: 2 },
  { id: 'beds6', name: '6칸 텃밭', hint: '넓은 여섯 칸 텃밭 — 작물을 가득 심어요', count: 6, cols: 3 },
];
export const LAYOUT_BY_ID: Record<string, FarmerLayoutDef> = Object.fromEntries(FARMER_LAYOUTS.map((l) => [l.id, l]));

export interface FarmerBasketDef {
  id: FarmerBasketId;
  name: string;
  hint: string;
  asset: string;
}

export const FARMER_BASKETS: FarmerBasketDef[] = [
  { id: 'wicker', name: '고리 바구니', hint: '둥글둥글 따뜻한 고리버들 바구니', asset: 'farmer/basket-wicker.png' },
  { id: 'crate', name: '나무 상자', hint: '튼튼한 나무 상자에 차곡차곡', asset: 'farmer/basket-crate.png' },
  { id: 'cloth', name: '천 바구니', hint: '크림 천을 덮어 포근한 바구니', asset: 'farmer/basket-cloth.png' },
];
export const BASKET_BY_ID: Record<string, FarmerBasketDef> = Object.fromEntries(FARMER_BASKETS.map((b) => [b.id, b]));

export interface FarmerRibbonDef {
  id: FarmerRibbonId;
  name: string;
  hex: string;
  hint: string;
}

export const FARMER_RIBBONS: FarmerRibbonDef[] = [
  { id: 'pink', name: '분홍 리본', hex: '#F28FA8', hint: '사랑스러운 분홍 리본' },
  { id: 'butter', name: '버터 리본', hex: '#F0D58C', hint: '따뜻한 버터 노랑 리본' },
  { id: 'sage', name: '세이지 리본', hex: '#A8BCA1', hint: '싱그러운 세이지 초록 리본' },
  { id: 'sky', name: '하늘 리본', hex: '#9CCBE8', hint: '맑은 하늘빛 리본' },
];
export const RIBBON_BY_ID: Record<string, FarmerRibbonDef> = Object.fromEntries(FARMER_RIBBONS.map((r) => [r.id, r]));

export interface FarmerTagDef {
  id: FarmerTagId;
  name: string;
  hint: string;
  hex: string;
}

export const FARMER_TAGS: FarmerTagDef[] = [
  { id: 'heart', name: '하트 라벨', hint: '몽글몽글 하트 라벨', hex: '#E8757F' },
  { id: 'star', name: '별 라벨', hint: '반짝반짝 별 라벨', hex: '#E8B84C' },
  { id: 'leaf', name: '잎 라벨', hint: '싱그러운 나뭇잎 라벨', hex: '#7FAE6E' },
  { id: 'sun', name: '해 라벨', hint: '따뜻한 해님 라벨', hex: '#F0A23F' },
];
export const TAG_BY_ID: Record<string, FarmerTagDef> = Object.fromEntries(FARMER_TAGS.map((t) => [t.id, t]));

export const FARMER_LIMITS = {
  harvested: 24,
} as const;

export const FARMER_GROWTH_LABELS = ['씨앗', '새싹', '꽃', '열매'] as const;

export function plantsForLayout(layout: FarmerLayoutId): FarmerPlant[] {
  const count = LAYOUT_BY_ID[layout]?.count ?? 4;
  return Array.from({ length: count }, () => ({ crop: null, growth: 0 as const }));
}

export function emptyFarmerPayload(layout: FarmerLayoutId = 'beds4'): FarmerWorkPayload {
  return { kind: 'farmer', layout, plants: plantsForLayout(layout), harvested: [], basket: 'wicker', ribbon: 'pink', tag: 'heart' };
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeFarmerPayload(p: Partial<FarmerWorkPayload> | null | undefined): FarmerWorkPayload {
  const layout: FarmerLayoutId = p && typeof p.layout === 'string' && p.layout in LAYOUT_BY_ID ? (p.layout as FarmerLayoutId) : 'beds4';
  const count = LAYOUT_BY_ID[layout].count;
  const rawPlants = Array.isArray(p?.plants) ? p!.plants : [];
  const plants: FarmerPlant[] = [];
  for (let i = 0; i < count; i++) {
    const raw = rawPlants[i] as Partial<FarmerPlant> | undefined;
    const crop = raw && typeof raw.crop === 'string' && raw.crop in CROP_BY_ID ? (raw.crop as FarmerCropId) : null;
    const g = crop ? Math.max(0, Math.min(3, Math.floor(num(raw?.growth, 0)))) : 0;
    const picked = !!(crop && g >= 3 && raw?.harvested);
    plants.push({ crop, growth: g as FarmerPlant['growth'], ...(picked ? { harvested: true } : {}) });
  }
  const rawHarvested = Array.isArray(p?.harvested) ? p!.harvested : [];
  const harvested: FarmerCropId[] = [];
  for (const h of rawHarvested) {
    if (harvested.length >= FARMER_LIMITS.harvested) break;
    if (typeof h === 'string' && h in CROP_BY_ID) harvested.push(h as FarmerCropId);
  }
  const basket: FarmerBasketId = p && typeof p.basket === 'string' && p.basket in BASKET_BY_ID ? (p.basket as FarmerBasketId) : 'wicker';
  const ribbon: FarmerRibbonId = p && typeof p.ribbon === 'string' && p.ribbon in RIBBON_BY_ID ? (p.ribbon as FarmerRibbonId) : 'pink';
  const tag: FarmerTagId = p && typeof p.tag === 'string' && p.tag in TAG_BY_ID ? (p.tag as FarmerTagId) : 'heart';
  const tagColor = p && typeof p.tagColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.tagColor) ? p.tagColor : TAG_BY_ID[tag].hex;
  return { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag, tagColor };
}

/** 지금 작물이 기다리는 돌봄 — 다 자랐으면 null */
export function nextCareOf(plant: FarmerPlant): FarmerCareId | null {
  if (!plant.crop || plant.growth >= 3) return null;
  return CROP_BY_ID[plant.crop]?.care[Math.min(2, plant.growth)] ?? null;
}

/** 작물마다 심을 수 있는 칸 수 — 텃밭 구획 수 */
export function plantedCount(payload: FarmerWorkPayload): number {
  return payload.plants.filter((pl) => pl.crop !== null).length;
}

export function readyCount(payload: FarmerWorkPayload): number {
  return payload.plants.filter((pl) => pl.crop !== null && pl.growth >= 3 && !pl.harvested).length;
}

/** 3단계에서 아직 바구니에 담지 않은, 다 자란(수확 가능) 작물 칸 번호 */
export function harvestableIndices(payload: FarmerWorkPayload): number[] {
  const out: number[] = [];
  payload.plants.forEach((pl, i) => {
    if (pl.crop !== null && pl.growth >= 3 && !pl.harvested) out.push(i);
  });
  return out;
}

/** 다음에 심으면 좋은 빈 칸 번호 — 빈 칸이 없으면 -1 */
export function firstEmptyPlot(payload: FarmerWorkPayload): number {
  return payload.plants.findIndex((pl) => pl.crop === null);
}

/** 이 작물이 텃밭에 심어져 있는지 */
export function hasCrop(payload: FarmerWorkPayload, crop: FarmerCropId): boolean {
  return payload.plants.some((pl) => pl.crop === crop);
}

/** 바구니에 가장 많이 담긴(없으면 텃밭에 가장 많이 심은) 작물 */
export function dominantFarmerCrop(payload: FarmerWorkPayload): FarmerCropId | null {
  const countHarvested = new Map<FarmerCropId, number>();
  for (const h of payload.harvested) countHarvested.set(h, (countHarvested.get(h) ?? 0) + 1);
  let best: FarmerCropId | null = null;
  let bestN = 0;
  for (const c of FARMER_CROPS) {
    const n = countHarvested.get(c.id) ?? 0;
    if (n > bestN) {
      best = c.id;
      bestN = n;
    }
  }
  if (best) return best;
  const counts = new Map<FarmerCropId, number>();
  for (const pl of payload.plants) {
    if (pl.crop) counts.set(pl.crop, (counts.get(pl.crop) ?? 0) + 1);
  }
  for (const c of FARMER_CROPS) {
    const n = counts.get(c.id) ?? 0;
    if (n > bestN) {
      best = c.id;
      bestN = n;
    }
  }
  return best;
}

/** 바구니에 담긴 작물 색 (담은 순서대로, 중복 제거) */
export function harvestedColors(payload: FarmerWorkPayload): string[] {
  const out: string[] = [];
  for (const h of payload.harvested) {
    const hex = CROP_BY_ID[h]?.hex;
    if (hex && !out.includes(hex)) out.push(hex);
  }
  return out;
}

/** 수확한 작물 종류 수 */
export function harvestedKindCount(payload: FarmerWorkPayload): number {
  return new Set(payload.harvested).size;
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────

export function isFarmerConditionKeyValid(key: string): boolean {
  if (key === 'crop' || key === 'harvest' || key === 'layout' || key === 'basket' || key === 'ribbon' || key === 'tag' || key === 'count') return true;
  if (key.startsWith('crop:')) return key.slice('crop:'.length) in CROP_BY_ID;
  if (key.startsWith('harvest:')) return key.slice('harvest:'.length) in CROP_BY_ID;
  if (key.startsWith('basket:')) return key.slice('basket:'.length) in BASKET_BY_ID;
  if (key.startsWith('ribbon:')) return key.slice('ribbon:'.length) in RIBBON_BY_ID;
  if (key.startsWith('tag:')) return key.slice('tag:'.length) in TAG_BY_ID;
  return false;
}

export function validateFarmerConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isFarmerConditionKeyValid(c.key)) return false;
    if (c.key === 'crop' && !(String(c.value) in CROP_BY_ID)) return false;
    if (c.key === 'harvest' && !(String(c.value) in CROP_BY_ID)) return false;
    if (c.key === 'layout' && !(String(c.value) in LAYOUT_BY_ID)) return false;
    if (c.key === 'basket' && !(String(c.value) in BASKET_BY_ID)) return false;
    if (c.key === 'ribbon' && !(String(c.value) in RIBBON_BY_ID)) return false;
    if (c.key === 'tag' && !(String(c.value) in TAG_BY_ID)) return false;
    if (c.key === 'count') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > FARMER_LIMITS.harvested) return false;
    }
  }
  return true;
}

export function evaluateFarmerCondition(condition: MissionCondition, payload: FarmerWorkPayload): boolean {
  const key = condition.key;
  if (key === 'crop') return hasCrop(payload, condition.value as FarmerCropId);
  if (key === 'harvest') return payload.harvested.includes(condition.value as FarmerCropId);
  if (key === 'layout') return payload.layout === condition.value;
  if (key === 'basket') return payload.basket === condition.value;
  if (key === 'ribbon') return payload.ribbon === condition.value;
  if (key === 'tag') return payload.tag === condition.value;
  if (key === 'count') return payload.harvested.length >= Number(condition.value);
  if (key.startsWith('crop:')) return hasCrop(payload, key.slice('crop:'.length) as FarmerCropId);
  if (key.startsWith('harvest:')) return payload.harvested.includes(key.slice('harvest:'.length) as FarmerCropId);
  if (key.startsWith('basket:')) return payload.basket === key.slice('basket:'.length);
  if (key.startsWith('ribbon:')) return payload.ribbon === key.slice('ribbon:'.length);
  if (key.startsWith('tag:')) return payload.tag === key.slice('tag:'.length);
  return false;
}

export function evaluateFarmerOrder(conditions: MissionCondition[], payload: FarmerWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateFarmerCondition(c, payload),
  }));
}

export function suggestFarmerTitle(payload: FarmerWorkPayload): string {
  const dom = dominantFarmerCrop(payload);
  const crop = dom ? CROP_BY_ID[dom] : null;
  if (payload.harvested.length === 0) return crop ? `${crop.name} 텃밭` : '신나는 텃밭';
  const kinds = harvestedKindCount(payload);
  let title = kinds >= 2 ? `${crop?.name ?? '싱싱'} 가득 수확 바구니` : `${crop?.noun ?? '수확 바구니'}`;
  if (title.length > 16) title = title.slice(0, 16);
  return title;
}

/** 텃밭 구획을 바꿔도 심어 둔 작물은 앞 칸부터 그대로 남긴다 (늘리면 빈 칸 추가, 줄이면 뒤 칸은 정리) */
export function resizeFarmerPlants(plants: FarmerPlant[], layout: FarmerLayoutId): FarmerPlant[] {
  const count = LAYOUT_BY_ID[layout]?.count ?? 4;
  const out: FarmerPlant[] = [];
  for (let i = 0; i < count; i++) {
    const p = plants[i];
    out.push(p ? { ...p } : { crop: null, growth: 0 });
  }
  return out;
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  조건에 맞는 씨앗을 심고 · 다 자란 열매로 바꿔 수확하고 · 구획·바구니·리본·라벨을 고른다.
 *  조건과 상관없이 바구니에는 최소 1개 수확이 담기도록 맞춘다.
 */
export function completeFarmerConditions(payload: FarmerWorkPayload, conditions: MissionCondition[]): FarmerWorkPayload {
  let layout = payload.layout;
  let plants = payload.plants.map((p) => ({ ...p }));
  let harvested = [...payload.harvested];
  let basket = payload.basket;
  let ribbon = payload.ribbon;
  let tag = payload.tag;
  const ensureCapacity = () => {
    if (plants.length < (LAYOUT_BY_ID[layout]?.count ?? 4)) plants = resizeFarmerPlants(plants, layout);
    if (firstEmptyPlot({ kind: 'farmer', layout, plants, harvested, basket, ribbon, tag }) < 0) {
      // 빈 칸이 없으면 뒤쪽 칸을 새 작물 자리로 비운다
      const last = plants.length - 1;
      plants[last] = { crop: null, growth: 0 };
    }
  };
  const plantCrop = (crop: FarmerCropId) => {
    if (hasCrop({ kind: 'farmer', layout, plants, harvested, basket, ribbon, tag }, crop)) return;
    ensureCapacity();
    const idx = plants.findIndex((p) => p.crop === null);
    if (idx >= 0) plants[idx] = { crop, growth: 0 };
  };
  const growAndHarvest = (crop: FarmerCropId) => {
    let idx = plants.findIndex((p) => p.crop === crop);
    if (idx < 0) {
      ensureCapacity();
      idx = plants.findIndex((p) => p.crop === null);
      if (idx < 0) idx = plants.length - 1;
      plants[idx] = { crop, growth: 0 };
    }
    plants[idx] = { crop, growth: 3, harvested: true };
    if (!harvested.includes(crop)) harvested.push(crop);
  };
  for (const c of conditions) {
    if (evaluateFarmerCondition(c, { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag })) continue;
    const key = c.key;
    const val = String(c.value);
    if (key === 'layout' && val in LAYOUT_BY_ID) {
      layout = val as FarmerLayoutId;
      plants = resizeFarmerPlants(plants, layout);
    } else if (key === 'basket' && val in BASKET_BY_ID) {
      basket = val as FarmerBasketId;
    } else if (key.startsWith('basket:') && key.slice(7) in BASKET_BY_ID) {
      basket = key.slice(7) as FarmerBasketId;
    } else if (key === 'ribbon' && val in RIBBON_BY_ID) {
      ribbon = val as FarmerRibbonId;
    } else if (key.startsWith('ribbon:') && key.slice(7) in RIBBON_BY_ID) {
      ribbon = key.slice(7) as FarmerRibbonId;
    } else if (key === 'tag' && val in TAG_BY_ID) {
      tag = val as FarmerTagId;
    } else if (key.startsWith('tag:') && key.slice(4) in TAG_BY_ID) {
      tag = key.slice(4) as FarmerTagId;
    } else if (key === 'crop' || key.startsWith('crop:')) {
      const id = (key === 'crop' ? val : key.slice(5)) as FarmerCropId;
      if (id in CROP_BY_ID) plantCrop(id);
    } else if (key === 'harvest' || key.startsWith('harvest:')) {
      const id = (key === 'harvest' ? val : key.slice(8)) as FarmerCropId;
      if (id in CROP_BY_ID) growAndHarvest(id);
    } else if (key === 'count') {
      const want = Math.max(1, Math.min(FARMER_LIMITS.harvested, Math.floor(Number(c.value) || 1)));
      // 이미 다 자란 칸을 먼저 바구니에 담고, 모자라면 씨앗을 심어 바로 수확한다
      for (let i = 0; i < plants.length && harvested.length < want; i++) {
        const p = plants[i];
        if (p.crop && p.growth >= 3 && !p.harvested) {
          p.harvested = true;
          harvested.push(p.crop);
        }
      }
      for (let i = 0; i < plants.length && harvested.length < want; i++) {
        const p = plants[i];
        if (p.crop && p.growth < 3) {
          plants[i] = { crop: p.crop, growth: 3, harvested: true };
          harvested.push(p.crop);
        }
      }
      let guard = 0;
      while (harvested.length < want && guard < 24) {
        guard += 1;
        let idx = plants.findIndex((p) => p.crop === null);
        if (idx < 0) {
          // 텃밭이 가득 차면 6칸으로 늘려 자리를 만든다
          if (layout === 'beds4') {
            layout = 'beds6';
            plants = resizeFarmerPlants(plants, layout);
            idx = plants.findIndex((p) => p.crop === null);
          }
          if (idx < 0) {
            idx = plants.length - 1;
            plants[idx] = { crop: 'strawberry', growth: 3, harvested: true };
            harvested.push('strawberry');
            continue;
          }
        }
        plants[idx] = { crop: 'strawberry', growth: 3, harvested: true };
        harvested.push('strawberry');
      }
    }
  }
  // 조건과 상관없이 바구니에는 최소 1개 수확이 담겨 있어야 완성이 된다
  if (harvested.length === 0) {
    const ready = plants.findIndex((p) => p.crop !== null && p.growth >= 3 && !p.harvested);
    if (ready >= 0) {
      const p = plants[ready];
      p.harvested = true;
      harvested.push(p.crop as FarmerCropId);
    } else {
      const idx = plants.findIndex((p) => p.crop !== null);
      if (idx >= 0) {
        const p = plants[idx];
        plants[idx] = { crop: p.crop, growth: 3, harvested: true };
        harvested.push(p.crop as FarmerCropId);
      }
    }
  }
  const out: FarmerWorkPayload = { kind: 'farmer', layout, plants, harvested, basket, ribbon, tag, tagColor: TAG_BY_ID[tag].hex };
  return sanitizeFarmerPayload(out);
}

export interface FarmerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_FARMER_ORDER: FarmerOrderTemplate = {
  templateId: 'farmer-first',
  title: '딸기 가득 수확 바구니',
  icon: '🌱',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'crop', label: '딸기 씨앗 심기', icon: '🌱', value: 'strawberry', hint: '1단계 텃밭에 딸기 씨앗을 심어요' },
    { key: 'harvest', label: '딸기 수확하기', icon: '🍓', value: 'strawberry', hint: '2단계로 딸기를 키워 3단계에서 바구니에 담아요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FARMER_ORDER_POOL: FarmerOrderTemplate[] = [
  {
    templateId: 'farmer-carrot',
    title: '주황 당근 바구니',
    icon: '🥕',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'crop', label: '당근 씨앗 심기', icon: '🌱', value: 'carrot', hint: '1단계 텃밭에 당근 씨앗을 심어요' },
      { key: 'harvest', label: '당근 수확하기', icon: '🥕', value: 'carrot', hint: '2단계로 당근을 키워 3단계에서 바구니에 담아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'farmer-tomato-pink',
    title: '분홍 리본 토마토 바구니',
    icon: '🍅',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'harvest', label: '방울토마토 수확하기', icon: '🍅', value: 'tomato', hint: '방울토마토를 키워 바구니에 담아요' },
      { key: 'ribbon', label: '분홍 리본 달기', icon: '🎀', value: 'pink', hint: '3단계에서 분홍 리본을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'farmer-corn-six',
    title: '햇살 옥수수 바구니',
    icon: '🌽',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'layout', label: '6칸 텃밭 고르기', icon: '🟫', value: 'beds6', hint: '1단계에서 6칸 텃밭을 골라요' },
      { key: 'harvest', label: '옥수수 수확하기', icon: '🌽', value: 'corn', hint: '옥수수를 키워 바구니에 담아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'farmer-herb-sage',
    title: '허브 향기 바구니',
    icon: '🌿',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'harvest', label: '허브 수확하기', icon: '🌿', value: 'herb', hint: '허브를 키워 바구니에 담아요' },
      { key: 'ribbon', label: '세이지 리본 달기', icon: '🎀', value: 'sage', hint: '3단계에서 세이지 리본을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'farmer-sunflower-sun',
    title: '해바라기 해님 바구니',
    icon: '🌻',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'harvest', label: '해바라기 수확하기', icon: '🌻', value: 'sunflower', hint: '해바라기를 키워 바구니에 담아요' },
      { key: 'tag', label: '해 라벨 달기', icon: '🏷️', value: 'sun', hint: '3단계에서 해 라벨을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'farmer-six-count',
    title: '알찬 수확 바구니',
    icon: '🧺',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'layout', label: '6칸 텃밭 고르기', icon: '🟫', value: 'beds6', hint: '1단계에서 6칸 텃밭을 골라요' },
      { key: 'count', label: '수확 4개 이상 담기', icon: '🧺', value: 4, hint: '다 자란 작물을 4개 이상 바구니에 담아요' },
    ],
    reward: { coins: 36, xp: 20 },
  },
  {
    templateId: 'farmer-crate-mix',
    title: '나무 상자 수확 세트',
    icon: '📦',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'basket', label: '나무 상자 고르기', icon: '📦', value: 'crate', hint: '3단계에서 나무 상자를 골라요' },
      { key: 'count', label: '수확 3개 이상 담기', icon: '🧺', value: 3, hint: '다 자란 작물을 3개 이상 바구니에 담아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
];
