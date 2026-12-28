import type {
  FashionBaseId,
  FashionDecoPlacement,
  FashionDyeId,
  FashionDyeMix,
  FashionDyeStyleId,
  FashionFabricId,
  FashionPatternPlacement,
  FashionStroke,
  FashionWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

export type FashionTool = 'brush' | 'eraser' | 'pattern' | 'deco';

/** 크게 그리기 모드에 들어갈 때의 도구 — 바에 보이는 붓·지우개와 드래그 동작이 항상 같도록 장식·도장은 붓으로 바꿔 준다 */
export function toolWhenEnteringBig(tool: FashionTool): FashionTool {
  return tool === 'deco' || tool === 'pattern' ? 'brush' : tool;
}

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

/** 의상 본 그림의 가로÷세로 비율 — 3D 클레이 에셋 원본 크기 기준 (도메인 계산과 렌더러가 같은 배치를 쓴다) */
export const FASHION_BASE_ASPECT: Record<FashionBaseId, number> = {
  dress: 385 / 420,
  tee: 420 / 358,
  jacket: 420 / 314,
  hat: 420 / 286,
};

/** 512 캔버스 안에서 의상 본이 차지하는 사각형 (정규화 0~1 아님, 캔버스 픽셀 좌표) */
export function fashionBaseBox(base: FashionBaseId, S = 512): { x: number; y: number; w: number; h: number } {
  const aspect = FASHION_BASE_ASPECT[base] ?? FASHION_BASE_ASPECT.dress;
  // 가로:세로 = aspect:1, 긴 쪽이 0.82*S 를 넘지 않게
  let w: number;
  let h: number;
  if (aspect >= 1) {
    w = S * 0.82;
    h = w / aspect;
  } else {
    h = S * 0.82;
    w = h * aspect;
  }
  return { x: (S - w) / 2, y: S * 0.52 - h / 2, w, h };
}

export interface FashionColorDef {
  id: string;
  name: string;
  hex: string;
}

/** 예전 자유 그리기 팔레트 (옛 저장·옛 주문 호환) */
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

/** 3차 개편(v2) 부티크에서 옷 한 벌에 달 수 있는 장식 최대 개수 */
export const FASHION_V2_MAX_DECOS = 8;

export function emptyFashionPayload(base: FashionBaseId = 'dress'): FashionWorkPayload {
  return { kind: 'fashion', base, strokes: [], patterns: [], decos: [] };
}

function clamp01(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

// ════════════════════════════════════════════════════════════════════
// 3차 개편(v2) — 「별빛 부티크 · 원단·염색·패치 실험실」
//  1단계: 실루엣 + 원단 질감 + 두 물감 염색 배합(섞기·투톤·물들임)
//  2단계: 3D 클레이 패치·단추·리본·브로치를 옷 위에 배치
//  3단계: 런웨이에서 완성 의상 공개 → 저장하면 주인공이 마을에서 입고 다닌다
// ════════════════════════════════════════════════════════════════════

export interface FashionFabricDef {
  id: FashionFabricId;
  name: string;
  hint: string;
}

export const FASHION_FABRICS: FashionFabricDef[] = [
  { id: 'cotton', name: '면', hint: '보들보들 매끈한 면 원단' },
  { id: 'denim', name: '데님', hint: '사선 결이 보이는 튼튼한 데님' },
  { id: 'velvet', name: '벨벳', hint: '빛이 스며드는 부드러운 벨벳' },
  { id: 'knit', name: '니트', hint: '골골 짜인 포근한 니트' },
  { id: 'check', name: '체크', hint: '커다란 격자무늬 체크' },
  { id: 'stripe', name: '줄무늬', hint: '나란히 선 세로 줄무늬' },
];

export const FABRIC_BY_ID: Record<string, FashionFabricDef> = Object.fromEntries(FASHION_FABRICS.map((f) => [f.id, f]));

export interface FashionDyeDef {
  id: FashionDyeId;
  name: string;
  hex: string;
}

/** 염색 물감 8종 */
export const FASHION_DYES: FashionDyeDef[] = [
  { id: 'berry', name: '딸기', hex: '#E0536E' },
  { id: 'peach', name: '복숭아', hex: '#FFA35C' },
  { id: 'lemon', name: '레몬', hex: '#F7D94A' },
  { id: 'mint', name: '민트', hex: '#5BC48F' },
  { id: 'sky', name: '하늘', hex: '#4F9BE8' },
  { id: 'grape', name: '포도', hex: '#8F6BE3' },
  { id: 'cocoa', name: '코코아', hex: '#8A5F47' },
  { id: 'cream', name: '크림', hex: '#FFF3DD' },
];

export const DYE_BY_ID: Record<string, FashionDyeDef> = Object.fromEntries(FASHION_DYES.map((d) => [d.id, d]));

export interface FashionDyeStyleDef {
  id: FashionDyeStyleId;
  name: string;
  hint: string;
}

export const FASHION_DYE_STYLES: FashionDyeStyleDef[] = [
  { id: 'solid', name: '한 가지 색', hint: '두 물감을 섞어 한 가지 색으로 염색해요' },
  { id: 'twotone', name: '투톤', hint: '위는 섞은 색, 아래는 물감 B 색으로 나눠요' },
  { id: 'gradient', name: '물들임', hint: '위는 진하게, 아래로 갈수록 옅게 물들여요' },
];

export const DYE_STYLE_BY_ID: Record<string, FashionDyeStyleDef> = Object.fromEntries(FASHION_DYE_STYLES.map((d) => [d.id, d]));

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [240, 180, 190];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: [number, number, number]): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase();
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

/** 두 물감을 비율(mix = B 의 %, 0~100)로 섞은 색 */
export function mixDyeHex(a: FashionDyeId, b: FashionDyeId, mix: number): string {
  const A = hexToRgb(DYE_BY_ID[a]?.hex ?? '#E0536E');
  const B = hexToRgb(DYE_BY_ID[b]?.hex ?? '#FFF3DD');
  const t = Math.max(0, Math.min(100, Number(mix) || 0)) / 100;
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

export function colorDistanceHex(a: string, b: string): number {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}

/** 목표 색 이름 팔레트 — 모두 두 물감을 섞어 만든 색이라 직접 배합해 맞출 수 있다 */
export interface FashionColorTarget {
  id: string;
  name: string;
  hex: string;
}

export const FASHION_TARGET_COLORS: FashionColorTarget[] = [
  { id: 'pink', name: '분홍', hex: mixDyeHex('berry', 'cream', 55) },
  { id: 'coral', name: '산호', hex: mixDyeHex('berry', 'peach', 50) },
  { id: 'apricot', name: '살구', hex: mixDyeHex('peach', 'cream', 45) },
  { id: 'butter', name: '버터', hex: mixDyeHex('lemon', 'cream', 50) },
  { id: 'lime', name: '연두', hex: mixDyeHex('lemon', 'mint', 50) },
  { id: 'mint', name: '민트', hex: mixDyeHex('mint', 'cream', 40) },
  { id: 'sky', name: '하늘', hex: mixDyeHex('sky', 'cream', 40) },
  { id: 'lavender', name: '라벤더', hex: mixDyeHex('grape', 'cream', 55) },
  { id: 'plum', name: '자줏빛', hex: mixDyeHex('grape', 'berry', 50) },
  { id: 'cocoa', name: '코코아', hex: mixDyeHex('cocoa', 'cream', 30) },
];

export const TARGET_COLOR_BY_ID: Record<string, FashionColorTarget> = Object.fromEntries(FASHION_TARGET_COLORS.map((c) => [c.id, c]));

/** 목표 색과 이만큼 가까우면(색 공간 거리) 맞춘 것으로 본다 */
export const FASHION_COLOR_TOLERANCE = 25;

/** 지금 섞은 색과 가장 비슷한 색 이름 */
export function nearestTargetColor(hex: string): { target: FashionColorTarget; distance: number } {
  let best = FASHION_TARGET_COLORS[0];
  let bestD = Infinity;
  for (const t of FASHION_TARGET_COLORS) {
    const d = colorDistanceHex(hex, t.hex);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return { target: best, distance: bestD };
}

/** v2 페이로드인지 */
export function isFashionV2(p: Partial<FashionWorkPayload> | null | undefined): boolean {
  return !!p && p.rev === 2 && !!p.fabric && !!p.dye;
}

/** 지금 섞은 염색 색 (hex) — v2 가 아니면 null */
export function fashionMixedHex(payload: Partial<FashionWorkPayload> | null | undefined): string | null {
  if (!payload || !payload.dye) return null;
  const { a, b, mix } = payload.dye;
  if (!(a in DYE_BY_ID) || !(b in DYE_BY_ID)) return null;
  return mixDyeHex(a, b, mix);
}

export function defaultDyeMix(): FashionDyeMix {
  return { a: 'berry', b: 'cream', mix: 50 };
}

/** 옷 위 장식 자리 구역 — 의상 본 사각형 기준 위/가운데/아래 */
export type FashionDecoZone = 'top' | 'middle' | 'bottom' | 'outside';

/** 512 캔버스 기준 꾸밈 좌표가 의상 본 사각형 안 어디쯤인지 */
export function decoZoneOf(base: FashionBaseId, x: number, y: number, S = 512): FashionDecoZone {
  const box = fashionBaseBox(base, S);
  const gx = (x * S - box.x) / box.w;
  const gy = (y * S - box.y) / box.h;
  if (gx < -0.02 || gx > 1.02 || gy < -0.02 || gy > 1.02) return 'outside';
  if (gy <= 0.42) return 'top';
  if (gy >= 0.6) return 'bottom';
  return 'middle';
}

export const FASHION_DECO_ZONE_NAMES: Record<FashionDecoZone, string> = {
  top: '위쪽',
  middle: '가운데',
  bottom: '아래쪽',
  outside: '옷 밖',
};

function sanitizeDye(p: Partial<FashionWorkPayload>): FashionDyeMix {
  const raw = (p.dye ?? {}) as Partial<FashionDyeMix>;
  const a: FashionDyeId = raw.a && raw.a in DYE_BY_ID ? (raw.a as FashionDyeId) : 'berry';
  const b: FashionDyeId = raw.b && raw.b in DYE_BY_ID ? (raw.b as FashionDyeId) : 'cream';
  const mix = Math.max(0, Math.min(100, Math.round((Number(raw.mix) || 0) / 5) * 5));
  return { a, b, mix };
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
  const out: FashionWorkPayload = { kind: 'fashion', base, strokes, patterns, decos };
  if (p && p.rev === 2 && p.fabric && p.fabric in FABRIC_BY_ID && p.dye) {
    out.rev = 2;
    out.fabric = p.fabric;
    out.dye = sanitizeDye(p);
    out.dyeStyle = p.dyeStyle && p.dyeStyle in DYE_STYLE_BY_ID ? p.dyeStyle : 'solid';
  }
  return out;
}

/** v2 페이로드를 만든다 (화면 저장용) */
export function buildFashionPayload(
  base: FashionBaseId,
  fabric: FashionFabricId,
  dye: FashionDyeMix,
  dyeStyle: FashionDyeStyleId,
  decos: FashionDecoPlacement[],
): FashionWorkPayload {
  return sanitizeFashionPayload({ kind: 'fashion', base, rev: 2, fabric, dye, dyeStyle, strokes: [], patterns: [], decos });
}

export function usedFashionColors(payload: FashionWorkPayload): string[] {
  if (isFashionV2(payload)) {
    const set = new Set<string>();
    if (payload.dye) {
      set.add(payload.dye.a);
      set.add(payload.dye.b);
    }
    return [...set];
  }
  const set = new Set<string>();
  for (const s of payload.strokes) if (!s.erase) set.add(s.color);
  for (const pt of payload.patterns) set.add(pt.color);
  return [...set];
}

export function dominantFashionColor(payload: FashionWorkPayload): string | null {
  if (isFashionV2(payload) && payload.dye) {
    const hex = fashionMixedHex(payload);
    if (!hex) return null;
    const { target } = nearestTargetColor(hex);
    return target.id;
  }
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

/**
 * 드로잉 조건 판정 증거 — 브라우저에서는 의상 실루엣(마스크) 안쪽에 실제로 남은 픽셀을 재어 채운다.
 * (픽셀을 잴 수 없는 환경에서는 아래 기하학 근사로 대신 판정한다)
 */
export interface FashionEvidence {
  source: 'pixels' | 'fallback';
  clothPixels?: number;
  /** 옷 영역 대비 남아 있는 색상 픽셀 비율 (0~1) */
  colorRatio?: Record<string, number>;
  /** decos 와 같은 순서 — 이 장식의 중심이 의상 실루엣 위에 있는지 */
  decoOnCloth?: boolean[];
}

/** 색 조건 충족 최소 비율 — 옷 영역의 0.05% 이상 (아주 작은 붓 점 하나도 통과하되, 바깥 빈 곳은 0) */
export const FASHION_COLOR_MIN_RATIO = 0.0005;

/** 픽셀 측정을 할 수 없을 때 쓰는 근사 의상 영역 (캔버스 정규화 좌표의 타원) */
const FALLBACK_CLOTH = { cx: 0.5, cy: 0.52, rx: 0.36, ry: 0.3 };

function inFallbackCloth(x: number, y: number): boolean {
  const dx = (x - FALLBACK_CLOTH.cx) / FALLBACK_CLOTH.rx;
  const dy = (y - FALLBACK_CLOTH.cy) / FALLBACK_CLOTH.ry;
  return dx * dx + dy * dy <= 1;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

export function eraseCoverageAt(payload: FashionWorkPayload, x: number, y: number): boolean {
  for (const st of payload.strokes) {
    if (!st.erase || st.pts.length === 0) continue;
    const r = st.size / 2;
    if (st.pts.length === 1) {
      if (Math.hypot(x - st.pts[0][0], y - st.pts[0][1]) <= r) return true;
      continue;
    }
    for (let i = 1; i < st.pts.length; i++) {
      if (segDist(x, y, st.pts[i - 1][0], st.pts[i - 1][1], st.pts[i][0], st.pts[i][1]) <= r) return true;
    }
  }
  return false;
}

/**
 * 픽셀을 잴 수 없을 때(단위 테스트 등)의 기하학 근사 — 붓질 샘플이 의상 영역 안에 남아 있는지 세어 비율을 낸다.
 * 지우개가 샘플을 모두 덮으면 그 색의 비율은 0 이 된다.
 */
export function fashionColorCoverageFallback(payload: FashionWorkPayload): Record<string, number> {
  const clothArea = Math.PI * FALLBACK_CLOTH.rx * FALLBACK_CLOTH.ry;
  const areas: Record<string, number> = {};
  for (const st of payload.strokes) {
    if (st.erase || st.pts.length === 0) continue;
    const size = Math.max(0.008, st.size);
    if (st.pts.length === 1) {
      const [x, y] = st.pts[0];
      if (inFallbackCloth(x, y) && !eraseCoverageAt(payload, x, y)) {
        areas[st.color] = (areas[st.color] ?? 0) + Math.PI * (size / 2) ** 2;
      }
      continue;
    }
    const step = Math.max(0.006, size / 3);
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, ay] = st.pts[i - 1];
      const [bx, by] = st.pts[i];
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        if (!inFallbackCloth(x, y) || eraseCoverageAt(payload, x, y)) continue;
        areas[st.color] = (areas[st.color] ?? 0) + (len / n) * size;
      }
    }
  }
  for (const pt of payload.patterns) {
    if (!inFallbackCloth(pt.x, pt.y)) continue;
    const s = Math.max(0.03, pt.size ?? 0.08);
    areas[pt.color] = (areas[pt.color] ?? 0) + 0.28 * s * s;
  }
  const ratio: Record<string, number> = {};
  for (const [c, a] of Object.entries(areas)) ratio[c] = a / clothArea;
  return ratio;
}

export function fashionDecoOnClothFallback(payload: FashionWorkPayload): boolean[] {
  return payload.decos.map((d) => inFallbackCloth(d.x, d.y));
}

// ── 주문 템플릿 (3차 개편) ──────────────────────────────────────────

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
  title: '분홍빛 면 원피스',
  icon: '👗',
  fromName: '토토',
  type: 'normal',
  conditions: [
    { key: 'base', label: '원피스 실루엣', icon: '👗', value: 'dress', hint: '1단계에서 [원피스]를 골라요' },
    { key: 'fabric', label: '면 원단', icon: '🧵', value: 'cotton', hint: '원단에서 [면]을 골라요' },
    { key: 'color', label: '분홍빛으로 염색', icon: '🎨', value: 'pink', hint: '두 물감을 섞어 분홍빛을 만들어요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const FASHION_ORDER_POOL: FashionOrderTemplate[] = [
  {
    templateId: 'fashion-sky-denim-jacket',
    title: '하늘빛 데님 재킷',
    icon: '🧥',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '재킷 실루엣', icon: '🧥', value: 'jacket', hint: '1단계에서 [재킷]을 골라요' },
      { key: 'fabric', label: '데님 원단', icon: '🧵', value: 'denim', hint: '원단에서 [데님]을 골라요' },
      { key: 'color', label: '하늘빛으로 염색', icon: '🎨', value: 'sky', hint: '두 물감을 섞어 하늘빛을 만들어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'fashion-lavender-velvet-dress',
    title: '라벤더 벨벳 원피스',
    icon: '👗',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '원피스 실루엣', icon: '👗', value: 'dress', hint: '1단계에서 [원피스]를 골라요' },
      { key: 'fabric', label: '벨벳 원단', icon: '🧵', value: 'velvet', hint: '원단에서 [벨벳]을 골라요' },
      { key: 'color', label: '라벤더빛으로 염색', icon: '🎨', value: 'lavender', hint: '두 물감을 섞어 라벤더빛을 만들어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'fashion-butter-knit-tee',
    title: '버터빛 니트 티셔츠',
    icon: '👕',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '티셔츠 실루엣', icon: '👕', value: 'tee', hint: '1단계에서 [티셔츠]를 골라요' },
      { key: 'fabric', label: '니트 원단', icon: '🧵', value: 'knit', hint: '원단에서 [니트]를 골라요' },
      { key: 'color', label: '버터빛으로 염색', icon: '🎨', value: 'butter', hint: '두 물감을 섞어 버터빛을 만들어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'fashion-check-flower-hat',
    title: '꽃 장식 체크 모자',
    icon: '👒',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '모자 실루엣', icon: '👒', value: 'hat', hint: '1단계에서 [모자]를 골라요' },
      { key: 'fabric', label: '체크 원단', icon: '🧵', value: 'check', hint: '원단에서 [체크]를 골라요' },
      { key: 'deco:flower', label: '꽃 와펜 달기', icon: '🌸', value: 'top', hint: '2단계에서 꽃 와펜을 모자 위쪽에 달아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'fashion-star-stripe-jacket',
    title: '별 패치 줄무늬 재킷',
    icon: '⭐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '재킷 실루엣', icon: '🧥', value: 'jacket', hint: '1단계에서 [재킷]을 골라요' },
      { key: 'fabric', label: '줄무늬 원단', icon: '🧵', value: 'stripe', hint: '원단에서 [줄무늬]를 골라요' },
      { key: 'deco:star', label: '위쪽에 별 와펜', icon: '⭐', value: 'top', hint: '2단계에서 별 와펜을 옷 위쪽에 달아요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'fashion-mint-twotone-dress',
    title: '민트 투톤 원피스',
    icon: '👗',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '원피스 실루엣', icon: '👗', value: 'dress', hint: '1단계에서 [원피스]를 골라요' },
      { key: 'dyeStyle', label: '투톤 염색', icon: '🎨', value: 'twotone', hint: '염색 스타일에서 [투톤]을 골라요' },
      { key: 'color', label: '민트빛으로 염색', icon: '🎨', value: 'mint', hint: '두 물감을 섞어 민트빛을 만들어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'fashion-ribbon-apricot-tee',
    title: '리본 단 살구빛 티셔츠',
    icon: '🎀',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'base', label: '티셔츠 실루엣', icon: '👕', value: 'tee', hint: '1단계에서 [티셔츠]를 골라요' },
      { key: 'color', label: '살구빛으로 염색', icon: '🎨', value: 'apricot', hint: '두 물감을 섞어 살구빛을 만들어요' },
      { key: 'deco:ribbon', label: '리본 달기', icon: '🎀', value: true, hint: '2단계에서 리본을 달아요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'fashion-coral-gradient-hat',
    title: '산호빛 물들임 모자',
    icon: '👒',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'base', label: '모자 실루엣', icon: '👒', value: 'hat', hint: '1단계에서 [모자]를 골라요' },
      { key: 'dyeStyle', label: '물들임 염색', icon: '🎨', value: 'gradient', hint: '염색 스타일에서 [물들임]을 골라요' },
      { key: 'color', label: '산호빛으로 염색', icon: '🎨', value: 'coral', hint: '두 물감을 섞어 산호빛을 만들어요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
];

export function isFashionConditionKeyValid(key: string): boolean {
  if (key === 'base' || key === 'fabric' || key === 'color' || key === 'dyeStyle' || key === 'decoCount') return true;
  if (key.startsWith('color:')) return key.slice('color:'.length) in COLOR_BY_ID;
  if (key.startsWith('deco:')) return key.slice('deco:'.length) in DECO_BY_ID;
  return false;
}

export function validateFashionConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!isFashionConditionKeyValid(c.key)) return false;
    if (c.key === 'base' && !(String(c.value) in BASE_BY_ID)) return false;
    if (c.key === 'fabric' && !(String(c.value) in FABRIC_BY_ID)) return false;
    if (c.key === 'color' && !(String(c.value) in TARGET_COLOR_BY_ID)) return false;
    if (c.key === 'dyeStyle' && !(String(c.value) in DYE_STYLE_BY_ID)) return false;
    if (c.key === 'decoCount') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > FASHION_V2_MAX_DECOS) return false;
    }
    if (c.key.startsWith('deco:')) {
      const v = c.value;
      const okZone = v === true || v === 'true' || ['top', 'middle', 'bottom'].includes(String(v));
      if (!okZone) return false;
    }
  }
  return true;
}

export function evaluateFashionCondition(condition: MissionCondition, payload: FashionWorkPayload, evidence?: FashionEvidence): boolean {
  if (isFashionV2(payload)) return evaluateFashionConditionV2(condition, payload);
  if (condition.key === 'base') return payload.base === condition.value;
  if (condition.key.startsWith('color:')) {
    const id = condition.key.slice('color:'.length);
    // 칠한 기록(획)이 아니라 의상 영역 안에 실제로 남아 있는 색상 픽셀 비율로 판정한다
    const ratio = evidence?.colorRatio?.[id] ?? fashionColorCoverageFallback(payload)[id] ?? 0;
    return ratio >= FASHION_COLOR_MIN_RATIO;
  }
  if (condition.key.startsWith('deco:')) {
    const id = condition.key.slice('deco:'.length);
    const flags = evidence?.decoOnCloth ?? fashionDecoOnClothFallback(payload);
    return payload.decos.some((d, i) => d.id === id && flags[i]);
  }
  return false;
}

export function evaluateFashionConditionV2(condition: MissionCondition, payload: FashionWorkPayload): boolean {
  switch (condition.key) {
    case 'base':
      return payload.base === condition.value;
    case 'fabric':
      return payload.fabric === condition.value;
    case 'dyeStyle':
      return (payload.dyeStyle ?? 'solid') === condition.value;
    case 'color': {
      const hex = fashionMixedHex(payload);
      const target = TARGET_COLOR_BY_ID[String(condition.value)];
      if (!hex || !target) return false;
      return colorDistanceHex(hex, target.hex) <= FASHION_COLOR_TOLERANCE;
    }
    case 'decoCount':
      return payload.decos.length >= Number(condition.value);
    case 'wrap':
      return false;
    default: {
      if (condition.key.startsWith('deco:')) {
        const id = condition.key.slice('deco:'.length);
        const v = condition.value;
        const needZone = v === true || v === 'true' || v === undefined ? null : String(v);
        return payload.decos.some((d) => {
          if (d.id !== id) return false;
          const zone = decoZoneOf(payload.base, d.x, d.y);
          if (zone === 'outside') return false;
          return needZone ? zone === needZone : true;
        });
      }
      if (condition.key === 'flower') return false;
      return false;
    }
  }
}

export function evaluateFashionOrder(conditions: MissionCondition[], payload: FashionWorkPayload, evidence?: FashionEvidence): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateFashionCondition(c, payload, evidence),
  }));
}

export function suggestFashionTitle(payload: FashionWorkPayload): string {
  const base = BASE_BY_ID[payload.base]?.name ?? '의상';
  if (isFashionV2(payload)) {
    const hex = fashionMixedHex(payload);
    const colorName = hex ? nearestTargetColor(hex).target.name : '';
    const fabric = FABRIC_BY_ID[payload.fabric ?? 'cotton']?.name ?? '';
    // '면 원단' → '면' 처럼 짧게
    const parts = [colorName, fabric, base].filter(Boolean);
    const baseTitle = parts.join(' ');
    return baseTitle.length > 16 ? baseTitle.slice(0, 16) : baseTitle;
  }
  const colorId = dominantFashionColor(payload);
  const color = colorId ? COLOR_BY_ID[colorId]?.name : '';
  const deco = payload.decos[0] ? DECO_BY_ID[payload.decos[0].id]?.name : '';
  const parts = [color, deco ? `${deco}` : '', base].filter(Boolean);
  const baseTitle = parts.join(' ');
  return baseTitle.length > 16 ? baseTitle.slice(0, 16) : baseTitle;
}
