import type {
  ArtistBleedMark,
  ArtistCarveMark,
  ArtistClayId,
  ArtistFrameId,
  ArtistGlazeId,
  ArtistMark,
  ArtistMedium,
  ArtistPotteryData,
  ArtistPotteryFormId,
  ArtistPotteryPatternId,
  ArtistRatioId,
  ArtistSealId,
  ArtistStampMark,
  ArtistStrokeMark,
  ArtistTopicId,
  ArtistWoodData,
  ArtistWoodShapeId,
  ArtistWoodToneId,
  ArtistWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

/**
 * v3 6단계 — 예술가(아뜰리에/화실) 3단계 미니게임 데이터.
 *
 *  1단계: 도화지·밑그림 고르기 — 주제(풍경·꽃·동물·자유 캔버스) × 캔버스 비율(정사각·가로·세로)
 *  2단계: 물감 색칠·꾸미기 — 붓 굵기 3종 · 물감 번짐 · 별/나뭇잎/반짝이 스탬프 · 지우개로 직접 그리기
 *  3단계: 액자·사인 완성 — 액자 테두리 4종 + 화가 사인 도장
 *
 * 패션디자이너(옷 모양 위에 꾸미기)와 달리, 예술가는 빈 캔버스 위에 밑그림을 따라
 * 물감으로 칠하고 번짐·스탬프로 꾸민 뒤 액자에 담아 완성한다(코어 엔진 A '직접 그리기').
 */

export type ArtistTool = 'brush' | 'eraser' | 'bleed' | 'stamp';

export interface ArtistTopicDef {
  id: ArtistTopicId;
  name: string;
  hint: string;
  /** 추천 완성 이름에 쓰는 명사 */
  noun: string;
}

export const ARTIST_TOPICS: ArtistTopicDef[] = [
  { id: 'landscape', name: '풍경', hint: '언덕·해·구름이 있는 풍경 밑그림', noun: '풍경화' },
  { id: 'flower', name: '꽃', hint: '꽃밭과 꽃다발이 있는 꽃 밑그림', noun: '꽃 그림' },
  { id: 'animal', name: '동물', hint: '아기 고양이와 새가 있는 동물 밑그림', noun: '동물 그림' },
  { id: 'free', name: '자유 캔버스', hint: '아무것도 없는 하얀 캔버스에 내 마음대로', noun: '그림' },
];
export const TOPIC_BY_ID: Record<string, ArtistTopicDef> = Object.fromEntries(ARTIST_TOPICS.map((t) => [t.id, t]));

export interface ArtistRatioDef {
  id: ArtistRatioId;
  name: string;
  hint: string;
  /** 가로 ÷ 세로 */
  aspect: number;
}

export const ARTIST_RATIOS: ArtistRatioDef[] = [
  { id: 'square', name: '정사각', hint: '1 : 1 동그란 느낌의 정사각 캔버스', aspect: 1 },
  { id: 'wide', name: '가로', hint: '4 : 3 넓게 펼쳐진 풍경 캔버스', aspect: 4 / 3 },
  { id: 'tall', name: '세로', hint: '3 : 4 길쭉한 초상화 캔버스', aspect: 3 / 4 },
];
export const RATIO_BY_ID: Record<string, ArtistRatioDef> = Object.fromEntries(ARTIST_RATIOS.map((r) => [r.id, r]));

export interface ArtistColorDef {
  id: string;
  name: string;
  hex: string;
}

/** 물감 팔레트 12색 — 크림·세이지 아트 톤에 맞춘 부드럽고 선명한 물감 색 */
export const ARTIST_COLORS: ArtistColorDef[] = [
  { id: 'red', name: '빨강', hex: '#E86A5E' },
  { id: 'orange', name: '주황', hex: '#F29B4B' },
  { id: 'yellow', name: '노랑', hex: '#F4CE5A' },
  { id: 'green', name: '초록', hex: '#6FB97A' },
  { id: 'leaf', name: '연두', hex: '#A9CE6B' },
  { id: 'sky', name: '하늘', hex: '#7BC4E8' },
  { id: 'blue', name: '파랑', hex: '#5E8FD8' },
  { id: 'purple', name: '보라', hex: '#9B7FD4' },
  { id: 'pink', name: '분홍', hex: '#F28FA8' },
  { id: 'brown', name: '갈색', hex: '#A9744F' },
  { id: 'white', name: '하양', hex: '#FFFDF8' },
  { id: 'ink', name: '먹색', hex: '#4A3B36' },
];
export const ARTIST_COLOR_BY_ID: Record<string, ArtistColorDef> = Object.fromEntries(ARTIST_COLORS.map((c) => [c.id, c]));

export function artistColorHex(id: string): string {
  return ARTIST_COLOR_BY_ID[id]?.hex ?? '#F28FA8';
}

export interface ArtistBrushDef {
  id: string;
  name: string;
  /** 캔버스 폭 기준 정규화 굵기 */
  size: number;
  /** 물감 번짐 지름 (캔버스 폭 기준) */
  bleed: number;
}

export const ARTIST_BRUSHES: ArtistBrushDef[] = [
  { id: 'small', name: '가는 붓', size: 0.018, bleed: 0.11 },
  { id: 'medium', name: '중간 붓', size: 0.036, bleed: 0.17 },
  { id: 'large', name: '굵은 붓', size: 0.064, bleed: 0.25 },
];
export const BRUSH_BY_ID: Record<string, ArtistBrushDef> = Object.fromEntries(ARTIST_BRUSHES.map((b) => [b.id, b]));

export type ArtistStampId = 'star' | 'leaf' | 'sparkle';

export interface ArtistStampDef {
  id: ArtistStampId;
  name: string;
  hint: string;
  asset: string;
}

export const ARTIST_STAMPS: ArtistStampDef[] = [
  { id: 'star', name: '별 스탬프', hint: '반짝반짝 별 모양 도장', asset: 'artist/stamp-star.png' },
  { id: 'leaf', name: '나뭇잎 스탬프', hint: '싱그러운 나뭇잎 도장', asset: 'artist/stamp-leaf.png' },
  { id: 'sparkle', name: '반짝이 스탬프', hint: '보석처럼 빛나는 반짝이 도장', asset: 'artist/stamp-sparkle.png' },
];
export const STAMP_BY_ID: Record<string, ArtistStampDef> = Object.fromEntries(ARTIST_STAMPS.map((s) => [s.id, s]));

export interface ArtistFrameDef {
  id: ArtistFrameId;
  name: string;
  hint: string;
}

export const ARTIST_FRAMES: ArtistFrameDef[] = [
  { id: 'wood', name: '나무 액자', hint: '따뜻한 원목 액자 테두리' },
  { id: 'gold', name: '금빛 액자', hint: '반짝이는 노란 금빛 액자' },
  { id: 'mint', name: '민트 액자', hint: '산뜻한 세이지 민트 액자' },
  { id: 'cream', name: '크림 액자', hint: '포근한 우유빛 크림 액자' },
];
export const FRAME_BY_ID: Record<string, ArtistFrameDef> = Object.fromEntries(ARTIST_FRAMES.map((f) => [f.id, f]));

export interface ArtistSealDef {
  id: ArtistSealId;
  name: string;
  hint: string;
}

export const ARTIST_SEALS: ArtistSealDef[] = [
  { id: 'heart', name: '하트 도장', hint: '몽글몽글 하트 사인' },
  { id: 'star', name: '별 도장', hint: '반짝반짝 별 사인' },
  { id: 'flower', name: '꽃 도장', hint: '활짝 핀 꽃 사인' },
  { id: 'paw', name: '발바닥 도장', hint: '톡톡 찍은 발바닥 사인' },
];
export const SEAL_BY_ID: Record<string, ArtistSealDef> = Object.fromEntries(ARTIST_SEALS.map((s) => [s.id, s]));

export const ARTIST_LIMITS = {
  marks: 160,
  pointsPerStroke: 140,
  /** 나무 조각 깎 획 상한 */
  carveMarks: 80,
  /** 조각칼 깎 한 붓의 점 상한 */
  carvePoints: 90,
};

// ──────────────────────────────────────────────────
// 라운드10-2차 — 화실 창작 확대: 나무 조각(wood) · 물레 도자기(pottery)
// ──────────────────────────────────────────────────

export interface ArtistMediumDef {
  id: ArtistMedium;
  name: string;
  hint: string;
  icon: string;
}

export const ARTIST_MEDIUMS: ArtistMediumDef[] = [
  { id: 'paint', name: '그림', hint: '캔버스에 물감으로 그려요', icon: 'brush' },
  { id: 'wood', name: '나무 조각', hint: '나무판을 조각칼로 깎어 모양을 만들어요', icon: 'pencil' },
  { id: 'pottery', name: '물레 도자기', hint: '돌아가는 물레 위에서 흙을 빚어요', icon: 'pot' },
];
export const MEDIUM_BY_ID: Record<string, ArtistMediumDef> = Object.fromEntries(ARTIST_MEDIUMS.map((m) => [m.id, m]));

export interface ArtistWoodShapeDef {
  id: ArtistWoodShapeId;
  name: string;
  noun: string;
  hint: string;
}
export const ARTIST_WOOD_SHAPES: ArtistWoodShapeDef[] = [
  { id: 'cat', name: '아기 고양이', noun: '고양이 조각', hint: '뾰족 귀와 동그란 얼굴의 아기 고양이' },
  { id: 'fish', name: '물고기', noun: '물고기 조각', hint: '꼬리지느러미가 살랑거리는 물고기' },
  { id: 'star', name: '별', noun: '별 조각', hint: '반짝이는 다섯 갈래 별' },
  { id: 'leaf', name: '나뭇잎', noun: '나뭇잎 조각', hint: '잎맥이 살아 있는 나뭇잎' },
];
export const WOOD_SHAPE_BY_ID: Record<string, ArtistWoodShapeDef> = Object.fromEntries(ARTIST_WOOD_SHAPES.map((s) => [s.id, s]));

export interface ArtistWoodToneDef {
  id: ArtistWoodToneId;
  name: string;
  light: string;
  mid: string;
  dark: string;
}
export const ARTIST_WOOD_TONES: ArtistWoodToneDef[] = [
  { id: 'light', name: '밝은 원목', light: '#F2D9AE', mid: '#E3BE86', dark: '#B98B58' },
  { id: 'walnut', name: '월넛', light: '#BE8F66', mid: '#9C6E4A', dark: '#6F4A2F' },
  { id: 'cherry', name: '벚나무', light: '#E6B594', mid: '#D29472', dark: '#9E6648' },
];
export const WOOD_TONE_BY_ID: Record<string, ArtistWoodToneDef> = Object.fromEntries(ARTIST_WOOD_TONES.map((t) => [t.id, t]));

/** 조각칼 굵기 2종 (정규화 좌표 굵기 — 캔버스 변 1 기준) */
export const ARTIST_WOOD_CHISELS: Array<{ id: string; name: string; size: number }> = [
  { id: 'fine', name: '가는 조각칼', size: 0.05 },
  { id: 'wide', name: '굵은 조각칼', size: 0.095 },
];
export const WOOD_CHISEL_BY_ID: Record<string, { id: string; name: string; size: number }> = Object.fromEntries(
  ARTIST_WOOD_CHISELS.map((c) => [c.id, c]),
);

/** 나무 조각 완성 인정 진행도 — 모양 안의 55% 이상을 깎어 내면 완성! */
export const ARTIST_CARVE_MIN_PROGRESS = 0.55;

function inTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** 나무 조각 모양 안쪽인지 판정 (정규화 정사각 0~1) */
export function artistWoodShapeContains(shape: ArtistWoodShapeId, x: number, y: number): boolean {
  if (shape === 'star') {
    const dx = x - 0.5;
    const dy = y - 0.5;
    const ang = Math.atan2(dx, -dy);
    const r = Math.hypot(dx, dy);
    const R = 0.4;
    const rIn = 0.17;
    const k = 1 - Math.abs(((ang / (Math.PI / 5)) % 2 + 2) % 2 - 1);
    return r <= rIn + (R - rIn) * k;
  }
  if (shape === 'cat') {
    // 얼굴 원 + 두 귀 삼각형 + 작은 몸통
    const hx = x - 0.5;
    const hy = y - 0.5;
    if (hx * hx + hy * hy <= 0.215 * 0.215) return true;
    if (inTriangle(x, y, 0.29, 0.4, 0.27, 0.12, 0.47, 0.34)) return true;
    if (inTriangle(x, y, 0.71, 0.4, 0.73, 0.12, 0.53, 0.34)) return true;
    const bx = (x - 0.5) / 0.15;
    const by = (y - 0.8) / 0.115;
    return bx * bx + by * by <= 1;
  }
  if (shape === 'fish') {
    const ex = (x - 0.45) / 0.31;
    const ey = (y - 0.5) / 0.2;
    if (ex * ex + ey * ey <= 1) return true;
    return inTriangle(x, y, 0.71, 0.5, 0.94, 0.28, 0.94, 0.72);
  }
  // leaf — 42도 기울인 잎사귀 (자루 포함)
  const ang = -0.73;
  const u = (x - 0.5) * Math.cos(ang) + (y - 0.5) * Math.sin(ang);
  const v = -(x - 0.5) * Math.sin(ang) + (y - 0.5) * Math.cos(ang);
  if (Math.abs(u) <= 0.37 && Math.abs(v) <= 0.2 * Math.sin(Math.PI * (u + 0.37) / 0.74)) return true;
  return u >= -0.49 && u <= -0.35 && Math.abs(v) <= 0.025;
}

const woodSampleCache = new Map<ArtistWoodShapeId, Array<[number, number]>>();

/** 나무 조각 모양 안쪽 샘플 점 (진행도 계산용) */
export function artistWoodShapeSamples(shape: ArtistWoodShapeId, step = 0.05): Array<[number, number]> {
  const hit = woodSampleCache.get(shape);
  if (hit) return hit;
  const pts: Array<[number, number]> = [];
  for (let y = step / 2; y < 1; y += step) {
    for (let x = step / 2; x < 1; x += step) {
      if (artistWoodShapeContains(shape, x, y)) pts.push([Number(x.toFixed(3)), Number(y.toFixed(3))]);
    }
  }
  woodSampleCache.set(shape, pts);
  return pts;
}

/** 나무 조각 진행도 (0~1) — 모양 안 샘플 점이 조각칼 깎에 덮인 비율 */
export function artistCarveProgress(wood: Pick<ArtistWoodData, 'shape' | 'carve'>): number {
  const samples = artistWoodShapeSamples(wood.shape);
  if (samples.length === 0) return 0;
  const carve = Array.isArray(wood.carve) ? wood.carve : [];
  if (carve.length === 0) return 0;
  let covered = 0;
  for (const [sx, sy] of samples) {
    let ok = false;
    for (const m of carve) {
      const r = (m.size / 2) * 0.95;
      if (!m.pts || m.pts.length === 0) continue;
      if (m.pts.length === 1) {
        if (Math.hypot(sx - m.pts[0][0], sy - m.pts[0][1]) <= r) {
          ok = true;
          break;
        }
        continue;
      }
      for (let i = 1; i < m.pts.length; i++) {
        if (segDist(sx, sy, m.pts[i - 1][0], m.pts[i - 1][1], m.pts[i][0], m.pts[i][1]) <= r) {
          ok = true;
          break;
        }
      }
      if (ok) break;
    }
    if (ok) covered += 1;
  }
  return covered / samples.length;
}

/** [빠른 완성]나무 조각 깎을 자동으로 채운다 — 모양을 가로줄로 싹싹 깎어 가는 선 */
export function autoCarveMarks(shape: ArtistWoodShapeId): ArtistCarveMark[] {
  const marks: ArtistCarveMark[] = [];
  const rowGap = 0.07;
  for (let y = 0.06; y < 0.97; y += rowGap) {
    let start: number | null = null;
    for (let x = 0; x <= 1.0001; x += 0.005) {
      const inside = x <= 1 && artistWoodShapeContains(shape, x, y);
      if (inside && start === null) start = x;
      if (!inside && start !== null) {
        const s0 = start;
        const e0 = x;
        start = null;
        const n = Math.max(2, Math.ceil((e0 - s0) / 0.04));
        const pts: Array<[number, number]> = [];
        for (let i = 0; i <= n; i++) {
          const px = Number(Math.max(0, Math.min(1, s0 + (e0 - s0) * (i / n))).toFixed(3));
          pts.push([px, Number(Math.min(1, y).toFixed(3))]);
        }
        marks.push({ pts, size: 0.095 });
      }
    }
  }
  return marks;
}

// ── 물레 도자기 데이터 ───────────────────────────────
export interface ArtistPotteryFormDef {
  id: ArtistPotteryFormId;
  name: string;
  noun: string;
  hint: string;
}
export const ARTIST_POTTERY_FORMS: ArtistPotteryFormDef[] = [
  { id: 'cup', name: '컵', noun: '컵', hint: '손잡이가 달린 동그란 컵' },
  { id: 'bowl', name: '밥그릇', noun: '밥그릇', hint: '위로 넓게 벌어지는 밥그릇' },
  { id: 'vase', name: '화병', noun: '화병', hint: '배가 불룩하고 목이 좁은 화병' },
  { id: 'jar', name: '단지', noun: '단지', hint: '아가리가 넓은 옹기 단지' },
];
export const POTTERY_FORM_BY_ID: Record<string, ArtistPotteryFormDef> = Object.fromEntries(ARTIST_POTTERY_FORMS.map((f) => [f.id, f]));

export interface ArtistClayDef {
  id: ArtistClayId;
  name: string;
  light: string;
  mid: string;
  dark: string;
}
export const ARTIST_CLAYS: ArtistClayDef[] = [
  { id: 'white', name: '백토', light: '#F7EEE0', mid: '#EBDCC5', dark: '#C9B69B' },
  { id: 'terra', name: '황토', light: '#E8B083', mid: '#D49462', dark: '#A46E45' },
  { id: 'rosy', name: '분홍흙', light: '#F0C6BC', mid: '#DFA79C', dark: '#B37D74' },
  { id: 'charcoal', name: '먹흙', light: '#A9A099', mid: '#8A8179', dark: '#615A55' },
];
export const CLAY_BY_ID: Record<string, ArtistClayDef> = Object.fromEntries(ARTIST_CLAYS.map((c) => [c.id, c]));

export interface ArtistGlazeDef {
  id: ArtistGlazeId;
  name: string;
  light: string;
  mid: string;
  dark: string;
}
export const ARTIST_GLAZES: ArtistGlazeDef[] = [
  { id: 'cream', name: '크림 유약', light: '#FFF6E4', mid: '#F2DEC0', dark: '#C9AE86' },
  { id: 'sky', name: '하늘 유약', light: '#CFE7F4', mid: '#9FC6DF', dark: '#6D97B5' },
  { id: 'pink', name: '분홍 유약', light: '#FAD6D8', mid: '#EAB0B7', dark: '#B37F89' },
  { id: 'mint', name: '민트 유약', light: '#D8EBD0', mid: '#B2D3A8', dark: '#7FA377' },
  { id: 'night', name: '밤빛 유약', light: '#9C97D4', mid: '#6C67A8', dark: '#443F74' },
];
export const GLAZE_BY_ID: Record<string, ArtistGlazeDef> = Object.fromEntries(ARTIST_GLAZES.map((g) => [g.id, g]));

export interface ArtistPotteryPatternDef {
  id: ArtistPotteryPatternId;
  name: string;
}
export const ARTIST_POTTERY_PATTERNS: ArtistPotteryPatternDef[] = [
  { id: 'none', name: '없음' },
  { id: 'line', name: '줄무늬' },
  { id: 'dots', name: '점' },
  { id: 'star', name: '별' },
  { id: 'heart', name: '하트' },
];
export const POTTERY_PATTERN_BY_ID: Record<string, ArtistPotteryPatternDef> = Object.fromEntries(
  ARTIST_POTTERY_PATTERNS.map((p) => [p.id, p]),
);

export function emptyArtistWoodData(): ArtistWoodData {
  return { shape: 'cat', wood: 'light', carve: [] };
}

export function emptyArtistPotteryData(): ArtistPotteryData {
  return { form: 'cup', clay: 'white', height: 0.8, belly: 0.5, rim: 0.5, glaze: 'cream', pattern: 'none' };
}

/**
 * 물레 도자기 옆선 반지름 (0~1, t=0 밑면 ~ t=1 입) — 모양별 기본 실루엣에
 * 높이·배 불룩함(belly)·입 벌림(rim) 조절을 입혠 값. (그리기·조건 판정 공용)
 */
export function potteryHalfWidth(
  form: ArtistPotteryFormId,
  belly: number,
  rim: number,
  t: number,
): number {
  const tt = Math.max(0, Math.min(1, t));
  let base: number;
  if (form === 'bowl') base = 0.42 + 0.58 * Math.sin((tt * Math.PI) / 2);
  else if (form === 'vase') {
    if (tt <= 0.86) base = 0.52 + 0.48 * Math.sin(Math.PI * (tt / 0.86));
    else base = 0.52 - 0.14 * ((tt - 0.86) / 0.14) + 0.08 * Math.pow((tt - 0.86) / 0.14, 2);
  } else if (form === 'jar') base = 0.7 + 0.3 * Math.sin(Math.PI * tt);
  else base = 0.84 + 0.12 * tt;
  const bell = 1 + (belly - 0.5) * 0.85 * Math.sin(Math.PI * tt);
  const rimK = 1 + (rim - 0.5) * 0.6 * Math.pow(tt, 2.4);
  return Math.max(0.2, Math.min(1.3, base * bell * rimK));
}

export function emptyArtistPayload(topic: ArtistTopicId = 'landscape', ratio: ArtistRatioId = 'wide'): ArtistWorkPayload {
  return { kind: 'artist', topic, ratio, marks: [], frame: 'wood', seal: null };
}

function clamp01(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeArtistPayload(p: Partial<ArtistWorkPayload> | null | undefined): ArtistWorkPayload {
  const topic: ArtistTopicId = p && typeof p.topic === 'string' && p.topic in TOPIC_BY_ID ? (p.topic as ArtistTopicId) : 'landscape';
  const ratio: ArtistRatioId = p && typeof p.ratio === 'string' && p.ratio in RATIO_BY_ID ? (p.ratio as ArtistRatioId) : 'square';
  const rawMarks = Array.isArray(p?.marks) ? p!.marks : [];
  const marks: ArtistMark[] = [];
  for (const raw of rawMarks.slice(0, ARTIST_LIMITS.marks)) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Partial<ArtistMark> & Record<string, unknown>;
    if (m.kind === 'stroke') {
      const color = typeof m.color === 'string' && m.color in ARTIST_COLOR_BY_ID ? m.color : 'pink';
      const pts = (Array.isArray(m.pts) ? m.pts : [])
        .slice(0, ARTIST_LIMITS.pointsPerStroke)
        .map((pt) => [clamp01((pt as ArrayLike<number>)?.[0]), clamp01((pt as ArrayLike<number>)?.[1])] as [number, number]);
      if (pts.length === 0) continue;
      const stroke: ArtistStrokeMark = {
        kind: 'stroke',
        color,
        size: Math.max(0.008, Math.min(0.13, num(m.size, 0.036))),
        ...(m.erase ? { erase: true } : {}),
        pts,
      };
      marks.push(stroke);
    } else if (m.kind === 'bleed') {
      const color = typeof m.color === 'string' && m.color in ARTIST_COLOR_BY_ID ? m.color : 'pink';
      const bleed: ArtistBleedMark = {
        kind: 'bleed',
        color,
        x: clamp01(m.x),
        y: clamp01(m.y),
        size: Math.max(0.05, Math.min(0.4, num(m.size, 0.17))),
      };
      marks.push(bleed);
    } else if (m.kind === 'stamp') {
      const id = typeof m.id === 'string' && m.id in STAMP_BY_ID ? (m.id as ArtistStampId) : 'star';
      const color = typeof m.color === 'string' && m.color in ARTIST_COLOR_BY_ID ? m.color : 'yellow';
      const stamp: ArtistStampMark = {
        kind: 'stamp',
        id,
        x: clamp01(m.x),
        y: clamp01(m.y),
        color,
        size: Math.max(0.05, Math.min(0.24, num(m.size, 0.13))),
        rot: Number.isFinite(Number(m.rot)) ? Math.max(-180, Math.min(180, Number(m.rot))) : 0,
      };
      marks.push(stamp);
    }
  }
  const frame: ArtistFrameId = p && typeof p.frame === 'string' && p.frame in FRAME_BY_ID ? (p.frame as ArtistFrameId) : 'wood';
  const seal: ArtistSealId | null = p && typeof p.seal === 'string' && p.seal in SEAL_BY_ID ? (p.seal as ArtistSealId) : null;
  const out: ArtistWorkPayload = { kind: 'artist', topic, ratio, marks, frame, seal };
  if (seal) out.sealColor = p && typeof p.sealColor === 'string' && p.sealColor in ARTIST_COLOR_BY_ID ? p.sealColor : 'red';
  // 라운드10-2차: 매체(나무 조각·물레 도자기) — 그림(paint)은 old payload 그대로 (medium 키를 넣지 않는다)
  const medium = p?.medium === 'wood' || p?.medium === 'pottery' ? p.medium : 'paint';
  if (medium === 'wood') {
    const w = (p?.wood ?? {}) as Partial<ArtistWoodData>;
    const shape: ArtistWoodShapeId =
      typeof w.shape === 'string' && w.shape in WOOD_SHAPE_BY_ID ? (w.shape as ArtistWoodShapeId) : 'cat';
    const wood: ArtistWoodToneId =
      typeof w.wood === 'string' && w.wood in WOOD_TONE_BY_ID ? (w.wood as ArtistWoodToneId) : 'light';
    const carve: ArtistCarveMark[] = [];
    const rawCarve = Array.isArray(w.carve) ? w.carve : [];
    for (const raw of rawCarve.slice(0, ARTIST_LIMITS.carveMarks)) {
      if (!raw || typeof raw !== 'object') continue;
      const pts = (Array.isArray(raw.pts) ? raw.pts : [])
        .slice(0, ARTIST_LIMITS.carvePoints)
        .map((pt) => [clamp01((pt as ArrayLike<number>)?.[0]), clamp01((pt as ArrayLike<number>)?.[1])] as [number, number]);
      if (pts.length === 0) continue;
      carve.push({ pts, size: Math.max(0.02, Math.min(0.16, num(raw.size, 0.075))) });
    }
    out.medium = 'wood';
    out.wood = { shape, wood, carve };
  } else if (medium === 'pottery') {
    const q = (p?.pottery ?? {}) as Partial<ArtistPotteryData>;
    out.medium = 'pottery';
    out.pottery = {
      form: typeof q.form === 'string' && q.form in POTTERY_FORM_BY_ID ? (q.form as ArtistPotteryFormId) : 'cup',
      clay: typeof q.clay === 'string' && q.clay in CLAY_BY_ID ? (q.clay as ArtistClayId) : 'white',
      height: Math.max(0.5, Math.min(1, num(q.height, 0.8))),
      belly: Math.max(0, Math.min(1, num(q.belly, 0.5))),
      rim: Math.max(0, Math.min(1, num(q.rim, 0.5))),
      glaze: typeof q.glaze === 'string' && q.glaze in GLAZE_BY_ID ? (q.glaze as ArtistGlazeId) : 'cream',
      pattern:
        typeof q.pattern === 'string' && q.pattern in POTTERY_PATTERN_BY_ID ? (q.pattern as ArtistPotteryPatternId) : 'none',
    };
  }
  return out;
}

/** 작품의 창작 매체 — 없으면 그림(paint) */
export function artistMediumOf(p: Pick<ArtistWorkPayload, 'medium'> | null | undefined): ArtistMedium {
  return p?.medium === 'wood' || p?.medium === 'pottery' ? p.medium : 'paint';
}

/** 작품에 실제로 쓰인 물감 색 (지우개 제외, 그린 순서대로) */
export function usedArtistColors(payload: ArtistWorkPayload): string[] {
  const out: string[] = [];
  for (const m of payload.marks) {
    if (m.kind === 'stroke') {
      if (!m.erase && !out.includes(m.color)) out.push(m.color);
    } else if (!out.includes(m.color)) {
      out.push(m.color);
    }
  }
  return out;
}

/** 가장 많이 쓴 물감 색 */
export function dominantArtistColor(payload: ArtistWorkPayload): string | null {
  const counts = new Map<string, number>();
  for (const m of payload.marks) {
    if (m.kind === 'stroke') {
      if (m.erase) continue;
      counts.set(m.color, (counts.get(m.color) ?? 0) + m.pts.length + 2);
    } else if (m.kind === 'bleed') {
      counts.set(m.color, (counts.get(m.color) ?? 0) + 8);
    } else {
      counts.set(m.color, (counts.get(m.color) ?? 0) + 3);
    }
  }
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

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────

export interface ArtistEvidence {
  source: 'pixels' | 'fallback';
  /** 캔버스 전체 면적 대비 남아 있는 색 비율 (0~1) */
  colorRatio?: Record<string, number>;
}

/** 색 조건 충족 최소 비율 — 캔버스 전체 면적의 0.1% 이상 (작은 붓 점 하나도 통과) */
export const ARTIST_COLOR_MIN_RATIO = 0.001;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** i번째 이후(더 늦게 그린) 지우개 획이 이 점을 덮는지 */
function erasedByLater(marks: ArtistMark[], fromIndex: number, x: number, y: number): boolean {
  for (let i = fromIndex + 1; i < marks.length; i++) {
    const m = marks[i];
    if (m.kind !== 'stroke' || !m.erase) continue;
    const r = m.size / 2;
    if (m.pts.length === 1) {
      if (Math.hypot(x - m.pts[0][0], y - m.pts[0][1]) <= r) return true;
      continue;
    }
    for (let k = 1; k < m.pts.length; k++) {
      if (segDist(x, y, m.pts[k - 1][0], m.pts[k - 1][1], m.pts[k][0], m.pts[k][1]) <= r) return true;
    }
  }
  return false;
}

/**
 * 픽셀을 잴 수 없을 때(단위 테스트 등)의 기하학 근사 — 캔버스 전체 면적(정규화 좌표계) 대비
 * 지우개로 지워지지 않고 남은 각 색의 면적 비율을 계산한다.
 */
export function artistColorCoverageFallback(payload: ArtistWorkPayload): Record<string, number> {
  const aspect = RATIO_BY_ID[payload.ratio]?.aspect ?? 1;
  const areaByColor: Record<string, number> = {};
  const add = (color: string, area: number) => {
    areaByColor[color] = (areaByColor[color] ?? 0) + area;
  };
  for (let idx = 0; idx < payload.marks.length; idx++) {
    const m = payload.marks[idx];
    if (m.kind === 'stroke') {
      if (m.erase) continue;
      const size = Math.max(0.008, m.size);
      if (m.pts.length === 1) {
        const [x, y] = m.pts[0];
        if (!erasedByLater(payload.marks, idx, x, y)) add(m.color, Math.PI * (size / 2) ** 2 * aspect);
        continue;
      }
      const stepPx = Math.max(0.008, size / 2.5);
      for (let i = 1; i < m.pts.length; i++) {
        const [ax, ay] = m.pts[i - 1];
        const [bx, by] = m.pts[i];
        // 정규화 y 는 캔버스 높이 기준이므로 폭 기준 길이로 환산 (폭 기준 길이 = hypot(dx, dy / aspect))
        const len = Math.hypot(bx - ax, (by - ay) / aspect);
        const n = Math.max(1, Math.ceil(len / stepPx));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const x = ax + (bx - ax) * t;
          const y = ay + (by - ay) * t;
          if (erasedByLater(payload.marks, idx, x, y)) continue;
          add(m.color, (len / n) * size * aspect);
        }
      }
    } else if (m.kind === 'bleed') {
      if (erasedByLater(payload.marks, idx, m.x, m.y)) continue;
      add(m.color, Math.PI * (m.size / 2) ** 2 * aspect);
    }
    // 스탬프는 장식(물감 색으로 살짝 물들여 찍는 도장)이라 색 면적 판정에서 제외한다 — 획·번짐만 센다
  }
  return areaByColor;
}

export function isArtistConditionKeyValid(key: string): boolean {
  if (key === 'topic' || key === 'ratio' || key === 'seal' || key === 'frame') return true;
  // 라운드10-2차 — 나무 조각·물레 도자기 조건 키
  if (
    key === 'medium' ||
    key === 'wood_shape' ||
    key === 'carve' ||
    key === 'pottery_form' ||
    key === 'glaze' ||
    key === 'pottery_pattern'
  )
    return true;
  if (key.startsWith('color:')) return key.slice('color:'.length) in ARTIST_COLOR_BY_ID;
  if (key.startsWith('stamp:')) return key.slice('stamp:'.length) in STAMP_BY_ID;
  if (key.startsWith('frame:')) return key.slice('frame:'.length) in FRAME_BY_ID;
  return false;
}

export function validateArtistConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isArtistConditionKeyValid(c.key)) return false;
    if (c.key === 'topic' && !(String(c.value) in TOPIC_BY_ID)) return false;
    if (c.key === 'ratio' && !(String(c.value) in RATIO_BY_ID)) return false;
    if (c.key === 'seal' && c.value !== true && !(String(c.value) in SEAL_BY_ID)) return false;
    if (c.key === 'medium' && !(String(c.value) in MEDIUM_BY_ID)) return false;
    if (c.key === 'wood_shape' && !(String(c.value) in WOOD_SHAPE_BY_ID)) return false;
    if (c.key === 'pottery_form' && !(String(c.value) in POTTERY_FORM_BY_ID)) return false;
    if (c.key === 'glaze' && !(String(c.value) in GLAZE_BY_ID)) return false;
    if (c.key === 'pottery_pattern' && !(String(c.value) in POTTERY_PATTERN_BY_ID)) return false;
  }
  return true;
}

export function evaluateArtistCondition(condition: MissionCondition, payload: ArtistWorkPayload, evidence?: ArtistEvidence): boolean {
  const key = condition.key;
  if (key === 'medium') return artistMediumOf(payload) === condition.value;
  if (key === 'wood_shape') return artistMediumOf(payload) === 'wood' && payload.wood?.shape === condition.value;
  if (key === 'carve') {
    const prog = payload.wood ? artistCarveProgress(payload.wood) : 0;
    return condition.value === false ? prog < ARTIST_CARVE_MIN_PROGRESS : prog >= ARTIST_CARVE_MIN_PROGRESS;
  }
  if (key === 'pottery_form') return artistMediumOf(payload) === 'pottery' && payload.pottery?.form === condition.value;
  if (key === 'glaze') return artistMediumOf(payload) === 'pottery' && payload.pottery?.glaze === condition.value;
  if (key === 'pottery_pattern') return artistMediumOf(payload) === 'pottery' && payload.pottery?.pattern === condition.value;
  if (key === 'topic') return payload.topic === condition.value;
  if (key === 'ratio') return payload.ratio === condition.value;
  if (key === 'seal') {
    if (condition.value === true) return payload.seal !== null;
    return payload.seal === condition.value;
  }
  if (key === 'frame') return payload.frame === condition.value;
  if (key.startsWith('color:')) {
    const id = key.slice('color:'.length);
    const ratio = evidence?.colorRatio?.[id] ?? artistColorCoverageFallback(payload)[id] ?? 0;
    return ratio >= ARTIST_COLOR_MIN_RATIO;
  }
  if (key.startsWith('stamp:')) {
    const id = key.slice('stamp:'.length);
    return payload.marks.some((m) => m.kind === 'stamp' && m.id === id);
  }
  if (key.startsWith('frame:')) {
    const id = key.slice('frame:'.length);
    return payload.frame === id;
  }
  return false;
}

export function evaluateArtistOrder(conditions: MissionCondition[], payload: ArtistWorkPayload, evidence?: ArtistEvidence): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateArtistCondition(c, payload, evidence),
  }));
}

export function suggestArtistTitle(payload: ArtistWorkPayload): string {
  const medium = artistMediumOf(payload);
  if (medium === 'wood') {
    const shape = WOOD_SHAPE_BY_ID[payload.wood?.shape ?? 'cat'];
    const tone = payload.wood?.wood ?? 'light';
    const prefix = tone === 'walnut' ? '월넛' : tone === 'cherry' ? '벚나무' : '원목';
    return `${prefix} ${shape?.noun ?? '나무 조각'}`.slice(0, 16);
  }
  if (medium === 'pottery') {
    const form = POTTERY_FORM_BY_ID[payload.pottery?.form ?? 'cup'];
    const glaze = GLAZE_BY_ID[payload.pottery?.glaze ?? 'cream'];
    const pat = POTTERY_PATTERN_BY_ID[payload.pottery?.pattern ?? 'none'];
    const head = pat && pat.id !== 'none' ? `${pat.name} ` : '';
    return `${head}${glaze?.name.replace(' 유약', '') ?? '크림'} ${form?.noun ?? '컵'}`.slice(0, 16);
  }
  const topic = TOPIC_BY_ID[payload.topic]?.noun ?? '그림';
  const colorId = dominantArtistColor(payload);
  const color = colorId ? ARTIST_COLOR_BY_ID[colorId]?.name : '';
  const stampMark = [...payload.marks].reverse().find((m) => m.kind === 'stamp') as ArtistStampMark | undefined;
  const stampPrefix = stampMark ? `${STAMP_BY_ID[stampMark.id]?.name.replace(' 스탬프', '') ?? ''} ` : '';
  let title = `${color ? `${color} ` : ''}${stampPrefix}${topic}`.trim();
  if (title.length > 16) title = title.slice(0, 16);
  return title || '내 마음 그림';
}

export interface ArtistOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_ARTIST_ORDER: ArtistOrderTemplate = {
  templateId: 'artist-first',
  title: '초록 언덕 풍경화',
  icon: '🖼️',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'topic', label: '풍경 밑그림', icon: '🏞️', value: 'landscape', hint: '1단계 밑그림에서 풍경을 골라요' },
    { key: 'color:green', label: '초록 물감 칠하기', icon: '🖌️', value: true, hint: '초록 물감으로 캔버스에 칠해요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const ARTIST_ORDER_POOL: ArtistOrderTemplate[] = [
  {
    templateId: 'artist-flower-pink',
    title: '분홍 꽃밭 그림',
    icon: '🌸',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '꽃 밑그림', icon: '🌸', value: 'flower', hint: '1단계 밑그림에서 꽃을 골라요' },
      { key: 'color:pink', label: '분홍 물감 칠하기', icon: '🖌️', value: true, hint: '분홍 물감으로 꽃을 칠해요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'artist-night-star',
    title: '별이 반짝이는 밤 풍경',
    icon: '🌙',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '풍경 밑그림', icon: '🏞️', value: 'landscape', hint: '1단계 밑그림에서 풍경을 골라요' },
      { key: 'stamp:star', label: '별 스탬프 찍기', icon: '⭐', value: true, hint: '2단계에서 별 스탬프를 캔버스에 찍어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-animal-orange',
    title: '주황 아기 고양이',
    icon: '🐱',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '동물 밑그림', icon: '🐾', value: 'animal', hint: '1단계 밑그림에서 동물을 골라요' },
      { key: 'color:orange', label: '주황 물감 칠하기', icon: '🖌️', value: true, hint: '주황 물감으로 고양이를 칠해요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  {
    templateId: 'artist-forest-leaf',
    title: '나뭇잎 숲 그림',
    icon: '🌿',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '풍경 밑그림', icon: '🏞️', value: 'landscape', hint: '1단계 밑그림에서 풍경을 골라요' },
      { key: 'stamp:leaf', label: '나뭇잎 스탬프 찍기', icon: '🍃', value: true, hint: '2단계에서 나뭇잎 스탬프를 캔버스에 찍어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-sparkle-flower',
    title: '반짝이 꽃다발',
    icon: '✨',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '꽃 밑그림', icon: '🌸', value: 'flower', hint: '1단계 밑그림에서 꽃을 골라요' },
      { key: 'stamp:sparkle', label: '반짝이 스탬프 찍기', icon: '✨', value: true, hint: '2단계에서 반짝이 스탬프를 캔버스에 찍어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-frame-wood',
    title: '나무 액자에 담은 자유 그림',
    icon: '🖼️',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '자유 캔버스', icon: '🎨', value: 'free', hint: '1단계 밑그림에서 자유 캔버스를 골라요' },
      { key: 'frame:wood', label: '나무 액자 고르기', icon: '🖼️', value: true, hint: '3단계에서 나무 액자를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-sky-sea',
    title: '하늘빛 바다 그림',
    icon: '🌊',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'topic', label: '자유 캔버스', icon: '🎨', value: 'free', hint: '1단계 밑그림에서 자유 캔버스를 골라요' },
      { key: 'color:sky', label: '하늘 물감 칠하기', icon: '🖌️', value: true, hint: '하늘 물감으로 바다를 칠해요' },
    ],
    reward: { coins: 30, xp: 15 },
  },
  // 라운드10-2차 — 나무 조각 · 물레 도자기 주문
  {
    templateId: 'artist-wood-cat',
    title: '아기 고양이 나무 조각',
    icon: '🐱',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '나무 조각 고르기', icon: '🪵', value: 'wood', hint: '1단계 매체에서 나무 조각을 골라요' },
      { key: 'wood_shape', label: '아기 고양이 모양 고르기', icon: '🐱', value: 'cat', hint: '1단계에서 아기 고양이 모양을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-wood-carve',
    title: '조각칼로 깎어 낸 나무 조각',
    icon: '🪵',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '나무 조각 고르기', icon: '🪵', value: 'wood', hint: '1단계 매체에서 나무 조각을 골라요' },
      { key: 'carve', label: '모양을 조각하기', icon: '✏️', value: true, hint: '2단계에서 조각칼로 모양 안을 깎어 내요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-pottery-cup-sky',
    title: '하늘빛 유약 컵',
    icon: '🏺',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'pottery_form', label: '컵 모양 빚기', icon: '🏺', value: 'cup', hint: '1단계 매체에서 물레 도자기를 고르고 컵 모양을 골라요' },
      { key: 'glaze', label: '하늘 유약 바르기', icon: '🎨', value: 'sky', hint: '3단계에서 하늘 유약을 골라요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
  {
    templateId: 'artist-pottery-vase-star',
    title: '별 무늬 화병',
    icon: '🌟',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'pottery_form', label: '화병 모양 빚기', icon: '🏺', value: 'vase', hint: '1단계에서 화병 모양을 골라요' },
      { key: 'pottery_pattern', label: '별 문양 넣기', icon: '⭐', value: 'star', hint: '3단계에서 별 문양을 골라요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
];
