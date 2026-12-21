import type {
  FashionBaseId,
  FashionDecoPlacement,
  FashionPatternPlacement,
  FashionStroke,
  FashionWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

export interface FashionBaseDef {
  id: FashionBaseId;
  name: string;
  hint: string;
}

export const FASHION_BASES: FashionBaseDef[] = [
  { id: 'dress', name: '원피스', hint: '사랑스러운 리본 원피스' },
  { id: 'tee', name: '티셔츠', hint: '편하고 산뜻한 반팔 티셔츠' },
  { id: 'jacket', name: '재킷', hint: '단추가 달린 귀여운 재킷' },
  { id: 'hat', name: '모자', hint: '챙이 넓은 햇빛 모자' },
];

export const BASE_BY_ID: Record<string, FashionBaseDef> = Object.fromEntries(FASHION_BASES.map((b) => [b.id, b]));

export interface FashionColorDef {
  id: string;
  name: string;
  hex: string;
}

export const FASHION_COLORS: FashionColorDef[] = [
  { id: 'pink', name: '분홍', hex: '#F28FA8' },
  { id: 'blue', name: '파랑', hex: '#6FA8E8' },
  { id: 'yellow', name: '노랑', hex: '#F4CE5A' },
  { id: 'green', name: '초록', hex: '#7FC98B' },
  { id: 'purple', name: '보라', hex: '#B79CF5' },
  { id: 'orange', name: '주황', hex: '#F5A15B' },
  { id: 'white', name: '하양', hex: '#FFFDF8' },
  { id: 'ink', name: '먹색', hex: '#554B45' },
];

export const COLOR_BY_ID: Record<string, FashionColorDef> = Object.fromEntries(FASHION_COLORS.map((c) => [c.id, c]));

export interface FashionBrushDef {
  id: string;
  name: string;
  size: number;
}

/** 굵기는 캔버스 크기 기준 정규화 값 (0.02 ≈ 작은 붓) */
export const FASHION_BRUSHES: FashionBrushDef[] = [
  { id: 'small', name: '가는 붓', size: 0.02 },
  { id: 'medium', name: '중간 붓', size: 0.045 },
  { id: 'large', name: '굵은 붓', size: 0.08 },
];

export interface FashionPatternDef {
  id: string;
  name: string;
  hint: string;
}

export const FASHION_PATTERNS: FashionPatternDef[] = [
  { id: 'dots', name: '콕콕 도트', hint: '동글동글 점 도장' },
  { id: 'stripes', name: '줄무늬', hint: '나란히 줄 도장' },
  { id: 'stars', name: '별 도장', hint: '반짝반짝 별 도장' },
  { id: 'hearts', name: '하트 도장', hint: '몽글몽글 하트 도장' },
];

export const PATTERN_BY_ID: Record<string, FashionPatternDef> = Object.fromEntries(FASHION_PATTERNS.map((p) => [p.id, p]));

export interface FashionDecoDef {
  id: string;
  name: string;
  hint: string;
}

export const FASHION_DECOS: FashionDecoDef[] = [
  { id: 'ribbon', name: '리본', hint: '사랑스러운 리본 장식' },
  { id: 'button', name: '단추', hint: '동그란 단추 장식' },
  { id: 'star', name: '별 와펜', hint: '반짝이는 별 와펜' },
  { id: 'flower', name: '꽃 와펜', hint: '귀여운 꽃 와펜' },
  { id: 'heart', name: '하트 와펜', hint: '몽글몽글 하트 와펜' },
  { id: 'pearl', name: '진주 구슬', hint: '반짝반짝 진주 구슬' },
];

export const DECO_BY_ID: Record<string, FashionDecoDef> = Object.fromEntries(FASHION_DECOS.map((d) => [d.id, d]));

export const FASHION_LIMITS = {
  strokes: 80,
  pointsPerStroke: 140,
  patterns: 40,
  decos: 16,
};

export function emptyFashionPayload(base: FashionBaseId = 'dress'): FashionWorkPayload {
  return { kind: 'fashion', base, strokes: [], patterns: [], decos: [] };
}

function clamp01(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function sanitizeFashionPayload(p: Partial<FashionWorkPayload> | null | undefined): FashionWorkPayload {
  const base: FashionBaseId = p && p.base && p.base in BASE_BY_ID ? p.base : 'dress';
  const strokes: FashionStroke[] = Array.isArray(p?.strokes)
    ? p!.strokes.slice(0, FASHION_LIMITS.strokes).map((s) => ({
        color: s && typeof s.color === 'string' && s.color in COLOR_BY_ID ? s.color : 'pink',
        size: Math.max(0.008, Math.min(0.14, Number(s?.size) || 0.045)),
        ...(s?.erase ? { erase: true } : {}),
        pts: (Array.isArray(s?.pts) ? s.pts : [])
          .slice(0, FASHION_LIMITS.pointsPerStroke)
          .map((pt) => [clamp01(pt?.[0]), clamp01(pt?.[1])] as [number, number]),
      })).filter((s) => s.pts.length > 0)
    : [];
  const patterns: FashionPatternPlacement[] = Array.isArray(p?.patterns)
    ? p!.patterns.slice(0, FASHION_LIMITS.patterns).map((pt) => ({
        id: pt && typeof pt.id === 'string' && pt.id in PATTERN_BY_ID ? pt.id : 'dots',
        x: clamp01(pt?.x),
        y: clamp01(pt?.y),
        color: pt && typeof pt.color === 'string' && pt.color in COLOR_BY_ID ? pt.color : 'pink',
        size: Math.max(0.03, Math.min(0.2, Number(pt?.size) || 0.08)),
      }))
    : [];
  const decos: FashionDecoPlacement[] = Array.isArray(p?.decos)
    ? p!.decos.slice(0, FASHION_LIMITS.decos).map((d) => ({
        id: d && typeof d.id === 'string' && d.id in DECO_BY_ID ? d.id : 'star',
        x: clamp01(d?.x),
        y: clamp01(d?.y),
        scale: Math.max(0.5, Math.min(2, Number(d?.scale) || 1)),
        rot: Number.isFinite(Number(d?.rot)) ? Number(d?.rot) : 0,
      }))
    : [];
  return { kind: 'fashion', base, strokes, patterns, decos };
}

export function usedFashionColors(payload: FashionWorkPayload): string[] {
  const set = new Set<string>();
  for (const s of payload.strokes) if (!s.erase) set.add(s.color);
  for (const pt of payload.patterns) set.add(pt.color);
  return [...set];
}

export function dominantFashionColor(payload: FashionWorkPayload): string | null {
  const counts = new Map<string, number>();
  for (const s of payload.strokes) {
    if (s.erase) continue;
    counts.set(s.color, (counts.get(s.color) ?? 0) + s.pts.length);
  }
  for (const pt of payload.patterns) counts.set(pt.color, (counts.get(pt.color) ?? 0) + 6);
  let best: string | null = null;
  let bestN = 0;
  for (const [c, n] of counts) {
    if (n > bestN) {
      best = c;
      bestN = n;
    }
  }
  return best;
}

export interface FashionOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_FASHION_ORDER: FashionOrderTemplate = {
  templateId: 'fashion-first',
  title: '파랑 물결 티셔츠',
  icon: '👕',
  fromName: '토토',
  type: 'normal',
  conditions: [
    { key: 'base', label: '티셔츠', icon: '👕', value: 'tee', hint: '의상 본에서 티셔츠를 골라요' },
    { key: 'color:blue', label: '파란색 그리기', icon: '🖌️', value: true, hint: '파랑 팔레트로 옷 위에 그려요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FASHION_ORDER_POOL: FashionOrderTemplate[] = [
  {
    templateId: 'fashion-pink-dress',
    title: '분홍빛 원피스',
    icon: '👗',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '원피스', icon: '👗', value: 'dress', hint: '의상 본에서 원피스를 골라요' },
      { key: 'color:pink', label: '분홍색 그리기', icon: '🖌️', value: true, hint: '분홍 팔레트로 옷 위에 그려요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'fashion-star-jacket',
    title: '별 와펜 재킷',
    icon: '🧥',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '재킷', icon: '🧥', value: 'jacket', hint: '의상 본에서 재킷을 골라요' },
      { key: 'deco:star', label: '별 와펜 달기', icon: '⭐', value: true, hint: '장식에서 별 와펜을 골라 옷에 올려요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'fashion-flower-hat',
    title: '꽃 장식 모자',
    icon: '👒',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '모자', icon: '👒', value: 'hat', hint: '의상 본에서 모자를 골라요' },
      { key: 'deco:flower', label: '꽃 와펜 달기', icon: '🌸', value: true, hint: '장식에서 꽃 와펜을 골라 모자에 올려요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'fashion-ribbon-tee',
    title: '리본 달린 티셔츠',
    icon: '👕',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '티셔츠', icon: '👕', value: 'tee', hint: '의상 본에서 티셔츠를 골라요' },
      { key: 'deco:ribbon', label: '리본 장식 달기', icon: '🎀', value: true, hint: '장식에서 리본을 골라 옷에 올려요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'fashion-heart-jacket',
    title: '하트 와펜 재킷',
    icon: '🧥',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '재킷', icon: '🧥', value: 'jacket', hint: '의상 본에서 재킷을 골라요' },
      { key: 'deco:heart', label: '하트 와펜 달기', icon: '💗', value: true, hint: '장식에서 하트 와펜을 골라 옷에 올려요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'fashion-yellow-dress',
    title: '노란 도트 원피스',
    icon: '👗',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '원피스', icon: '👗', value: 'dress', hint: '의상 본에서 원피스를 골라요' },
      { key: 'color:yellow', label: '노란색 그리기', icon: '🖌️', value: true, hint: '노랑 팔레트로 옷 위에 그려요' },
    ],
    reward: { coins: 28, xp: 14 },
  },
];

export function isFashionConditionKeyValid(key: string): boolean {
  if (key === 'base') return true;
  if (key.startsWith('color:')) return key.slice('color:'.length) in COLOR_BY_ID;
  if (key.startsWith('deco:')) return key.slice('deco:'.length) in DECO_BY_ID;
  return false;
}

export function validateFashionConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isFashionConditionKeyValid(c.key)) return false;
    if (c.key === 'base' && !(String(c.value) in BASE_BY_ID)) return false;
  }
  return true;
}

export function evaluateFashionCondition(condition: MissionCondition, payload: FashionWorkPayload): boolean {
  if (condition.key === 'base') return payload.base === condition.value;
  if (condition.key.startsWith('color:')) {
    const id = condition.key.slice('color:'.length);
    return usedFashionColors(payload).includes(id);
  }
  if (condition.key.startsWith('deco:')) {
    const id = condition.key.slice('deco:'.length);
    return payload.decos.some((d) => d.id === id);
  }
  return false;
}

export function evaluateFashionOrder(conditions: MissionCondition[], payload: FashionWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateFashionCondition(c, payload),
  }));
}

export function suggestFashionTitle(payload: FashionWorkPayload): string {
  const base = BASE_BY_ID[payload.base]?.name ?? '의상';
  const colorId = dominantFashionColor(payload);
  const color = colorId ? COLOR_BY_ID[colorId]?.name : '';
  const deco = payload.decos[0] ? DECO_BY_ID[payload.decos[0].id]?.name : '';
  const parts = [color, deco ? `${deco}` : '', base].filter(Boolean);
  const baseTitle = parts.join(' ');
  return baseTitle.length > 16 ? baseTitle.slice(0, 16) : baseTitle;
}
