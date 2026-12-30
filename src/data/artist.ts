import type {
  ArtistBleedMark,
  ArtistCarveMark,
  ArtistClayId,
  ArtistClayPart,
  ArtistClayPartId,
  ArtistFrameId,
  ArtistGlazeId,
  ArtistGlazeStyleId,
  ArtistMark,
  ArtistMedium,
  ArtistPaintTextureId,
  ArtistPigmentId,
  ArtistPotteryData,
  ArtistPotteryFormId,
  ArtistPotteryPatternId,
  ArtistRatioId,
  ArtistSealId,
  ArtistStampMark,
  ArtistStencil,
  ArtistStencilShapeId,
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
  if (p && p.rev === 2) return sanitizeArtistV2(p);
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
  // 4차 개편 — 스텐실·물감·파츠·유약·가마 반전 조건 키
  if (
    key === 'stencils' ||
    key === 'parts' ||
    key === 'texture' ||
    key === 'clay' ||
    key === 'glaze2' ||
    key === 'glazeStyle' ||
    key === 'shape' ||
    key === 'fired'
  )
    return true;
  if (key.startsWith('stencil:')) return key.slice('stencil:'.length) in STENCIL_BY_ID;
  if (key.startsWith('part:')) return key.slice('part:'.length) in CLAY_PART_BY_ID;
  if (key.startsWith('color:')) return key.slice('color:'.length) in ARTIST_COLOR_BY_ID;
  if (key.startsWith('stamp:')) return key.slice('stamp:'.length) in STAMP_BY_ID;
  if (key.startsWith('frame:')) return key.slice('frame:'.length) in FRAME_BY_ID;
  return false;
}

export function validateArtistConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!isArtistConditionKeyValid(c.key)) return false;
    const v = String(c.value);
    if (c.key === 'topic' && !(v in TOPIC_BY_ID)) return false;
    if (c.key === 'ratio' && !(v in RATIO_BY_ID)) return false;
    if (c.key === 'seal' && c.value !== true && !(v in SEAL_BY_ID)) return false;
    if (c.key === 'medium' && !(v in MEDIUM_BY_ID)) return false;
    if (c.key === 'wood_shape' && !(v in WOOD_SHAPE_BY_ID)) return false;
    if (c.key === 'pottery_form' && !(v in POTTERY_FORM_BY_ID)) return false;
    if (c.key === 'glaze' && !(v in GLAZE_BY_ID)) return false;
    if (c.key === 'glaze2' && !(v in GLAZE_BY_ID)) return false;
    if (c.key === 'glazeStyle' && !['solid', 'twotone', 'gradient'].includes(v)) return false;
    if (c.key === 'clay' && !(v in CLAY_BY_ID)) return false;
    if (c.key === 'shape' && !['tall', 'round', 'wide', 'slim'].includes(v)) return false;
    if (c.key === 'fired' && !(v in FIRED_BY_ID)) return false;
    if (c.key === 'texture' && c.value !== true && !['sponge', 'wave'].includes(v)) return false;
    if (c.key === 'pottery_pattern' && !(v in POTTERY_PATTERN_BY_ID)) return false;
    if (c.key === 'stencils' || c.key === 'parts') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > 6) return false;
    }
    if (c.key.startsWith('stencil:')) {
      if (c.value !== true) {
        const n = Number(c.value);
        if (!Number.isFinite(n) || n < 1 || n > 3) return false;
      }
    }
  }
  return true;
}

export function evaluateArtistCondition(condition: MissionCondition, payload: ArtistWorkPayload, evidence?: ArtistEvidence): boolean {
  if (isArtistV2(payload)) return evaluateArtistConditionV2(condition, payload, evidence);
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
  if (isArtistV2(payload) && medium === 'pottery' && payload.pottery) {
    const form = POTTERY_FORM_BY_ID[payload.pottery.form];
    const fired = potteryFiredOf(payload.pottery);
    return `${fired.name.replace(' 유약', '')} ${form?.noun ?? '컵'}`.slice(0, 16);
  }
  if (isArtistV2(payload) && medium === 'paint') {
    const filled = (payload.stencils ?? []).filter((s) => s.filled);
    if (filled.length === 0) return '스텐실 아트'.slice(0, 16);
    const shapes = filled.map((s) => s.shape);
    const dom = shapes.reduce((best, s) => (shapes.filter((x) => x === s).length > shapes.filter((x) => x === best).length ? s : best), shapes[0]);
    const col = nearestArtistColor(mixPigmentHex(filled[0].a, filled[0].b, filled[0].mix)).name;
    return `${col} ${STENCIL_BY_ID[dom]?.noun ?? '스텐실'} ${(payload.stencils ?? []).length >= 2 ? '이야기' : '아트'}`.slice(0, 16);
  }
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
  title: '구름 위 하늘빛 풍경',
  icon: '☁️',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'stencil:cloud', label: '구름 스텐실 놓기', icon: '☁️', value: 1, hint: '1단계에서 구름 스텐실 틀을 캔버스에 올려요' },
    { key: 'color:sky', label: '하늘빛으로 채우기', icon: '💙', value: true, hint: '2단계 팔레트에서 파랑과 하양을 섞어 하늘색을 만들어요' },
    { key: 'frame:wood', label: '나무 액자 고르기', icon: '🖼️', value: true, hint: '3단계에서 나무 액자를 골라요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const ARTIST_ORDER_POOL: ArtistOrderTemplate[] = [
  {
    templateId: 'artist-pink-cat',
    title: '분홍 아기 고양이 액자',
    icon: '🐱',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'stencil:cat', label: '고양이 스텐실 놓기', icon: '🐱', value: 1, hint: '1단계에서 고양이 스텐실 틀을 올려요' },
      { key: 'color:pink', label: '분홍빛으로 채우기', icon: '💗', value: true, hint: '빨강과 하양을 섞으면 분홍빛이 돼요' },
      { key: 'part:heart', label: '하트 파츠 올리기', icon: '❤️', value: true, hint: '2단계에서 하트 입체 파츠를 캔버스에 올려요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-flower-garden',
    title: '초록 꽃 피는 정원',
    icon: '🌸',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'stencil:flower', label: '꽃 스텐실 2개', icon: '🌸', value: 2, hint: '1단계에서 꽃 스텐실 틀을 두 개 올려요' },
      { key: 'color:green', label: '초록빛으로 채우기', icon: '💚', value: true, hint: '노랑과 파랑을 섞으면 초록빛이 돼요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-star-wave',
    title: '보라 별 물결 그림',
    icon: '🌟',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'stencil:star', label: '별 스텐실 놓기', icon: '⭐', value: 1, hint: '1단계에서 별 스텐실 틀을 올려요' },
      { key: 'color:purple', label: '보랏빛으로 채우기', icon: '💜', value: true, hint: '빨강과 파랑을 섞으면 보랏빛이 돼요' },
      { key: 'texture', label: '물결 붓질로 채우기', icon: '🌊', value: 'wave', hint: '2단계 채우기 질감에서 [물결 붓질]을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-parts-gold',
    title: '입체 파츠 3개 금빛 액자',
    icon: '✨',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'parts', label: '입체 파츠 3개 올리기', icon: '🔘', value: 3, hint: '2단계에서 단추·별·하트 같은 입체 파츠를 3개 올려요' },
      { key: 'color:orange', label: '주황빛으로 채우기', icon: '🧡', value: true, hint: '빨강과 노랑을 섞으면 주황빛이 돼요' },
      { key: 'frame:gold', label: '금빛 액자 고르기', icon: '🖼️', value: true, hint: '3단계에서 금빛 액자를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-house-mountain',
    title: '산 아래 아늑한 집',
    icon: '🏠',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'stencil:house', label: '집 스텐실 놓기', icon: '🏠', value: 1, hint: '1단계에서 집 스텐실 틀을 올려요' },
      { key: 'stencil:mountain', label: '산 스텐실 놓기', icon: '⛰️', value: 1, hint: '1단계에서 산 스텐실 틀을 올려요' },
      { key: 'part:star', label: '별 파츠 올리기', icon: '⭐', value: true, hint: '2단계에서 별 입체 파츠를 올려요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'artist-pottery-cup-sky',
    title: '하늘빛 유약 컵',
    icon: '🏺',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '도자기 트랙 고르기', icon: '🏺', value: 'pottery', hint: '1단계에서 [도자기] 물레를 골라요' },
      { key: 'pottery_form', label: '컵 모양 빚기', icon: '🏺', value: 'cup', hint: '1단계에서 컵 모양을 골라요' },
      { key: 'glaze', label: '하늘 유약 바르기', icon: '🎨', value: 'sky', hint: '2단계에서 하늘 유약을 발라요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
  {
    templateId: 'artist-pottery-round-pink',
    title: '동그란 분홍 단지',
    icon: '🫙',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '도자기 트랙 고르기', icon: '🏺', value: 'pottery', hint: '1단계에서 [도자기] 물레를 골라요' },
      { key: 'shape', label: '동그란 모양 빚기', icon: '⚪', value: 'round', hint: '1단계에서 배 불룩함을 0.7 이상으로 올려요' },
      { key: 'glaze', label: '분홍 유약 바르기', icon: '🎨', value: 'pink', hint: '2단계에서 분홍 유약을 발라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-pottery-galaxy-jar',
    title: '은하수 유약 항아리',
    icon: '🌌',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '도자기 트랙 고르기', icon: '🏺', value: 'pottery', hint: '1단계에서 [도자기] 물레를 골라요' },
      { key: 'pottery_form', label: '단지 모양 빚기', icon: '🫙', value: 'jar', hint: '1단계에서 단지 모양을 골라요' },
      { key: 'fired', label: '은하수 유약으로 굽기', icon: '🌌', value: 'galaxy', hint: '2단계에서 밤빛 유약을 넣고 [물들임]으로 발라요' },
    ],
    reward: { coins: 38, xp: 22 },
  },
  {
    templateId: 'artist-pottery-mint-dots',
    title: '민트빛 점무늬 화병',
    icon: '🏺',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '도자기 트랙 고르기', icon: '🏺', value: 'pottery', hint: '1단계에서 [도자기] 물레를 골라요' },
      { key: 'pottery_form', label: '화병 모양 빚기', icon: '🏺', value: 'vase', hint: '1단계에서 화병 모양을 골라요' },
      { key: 'pottery_pattern', label: '점 문양 넣기', icon: '⚪', value: 'dots', hint: '2단계에서 점 문양을 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'artist-pottery-tall-forest',
    title: '높은 숲빛 별 화병',
    icon: '🌲',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'medium', label: '도자기 트랙 고르기', icon: '🏺', value: 'pottery', hint: '1단계에서 [도자기] 물레를 골라요' },
      { key: 'shape', label: '높은 모양 빚기', icon: '📏', value: 'tall', hint: '1단계에서 높이를 0.8 이상으로 올려요' },
      { key: 'pottery_pattern', label: '별 문양 넣기', icon: '⭐', value: 'star', hint: '2단계에서 별 문양을 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
];

// ══════════════════════════════════════════════════════════════
// 4차 개편: 화실 「입체 물감·스텐실 아트 & 물레 가마 반전」
//   · 트랙 A 회화: 스텐실 모양 틀 배치 → 원색 2가지 섞기·질감 채우기·3D 파츠 → 스텐실 떼기(서프라이즈)·액자
//   · 트랙 B 도자기: 물레 성형(높이·배·입) → 유약 2색 배합·문양 → 가마 굽기 반전(은하수·솜사탕 등)
// ══════════════════════════════════════════════════════════════

export interface ArtistStencilShapeDef {
  id: ArtistStencilShapeId;
  name: string;
  /** 완성 이름·조건에 쓰는 말 */
  noun: string;
  hint: string;
  asset: string;
}
export const ARTIST_STENCILS: ArtistStencilShapeDef[] = [
  { id: 'cloud', name: '구름', noun: '구름', hint: '몽글몽글 구름 스텐실 틀', asset: 'artist2/stencil-cloud.png' },
  { id: 'mountain', name: '산', noun: '산', hint: '뾰족뾰족 두 봉우리 산 스텐실 틀', asset: 'artist2/stencil-mountain.png' },
  { id: 'flower', name: '꽃', noun: '꽃', hint: '다섯 잎 꽃 스텐실 틀', asset: 'artist2/stencil-flower.png' },
  { id: 'star', name: '별', noun: '별', hint: '반짝반짝 별 스텐실 틀', asset: 'artist2/stencil-star.png' },
  { id: 'house', name: '집', noun: '집', hint: '아늑한 지붕 집 스텐실 틀', asset: 'artist2/stencil-house.png' },
  { id: 'cat', name: '고양이', noun: '고양이', hint: '수줍은 앉은 고양이 스텐실 틀', asset: 'artist2/stencil-cat.png' },
];
export const STENCIL_BY_ID: Record<string, ArtistStencilShapeDef> = Object.fromEntries(ARTIST_STENCILS.map((s) => [s.id, s]));

export interface ArtistPigmentDef {
  id: ArtistPigmentId;
  name: string;
  hex: string;
}
/** 팔레트 원색 물감 5종 */
export const ARTIST_PIGMENTS: ArtistPigmentDef[] = [
  { id: 'red', name: '빨강', hex: '#E4574D' },
  { id: 'yellow', name: '노랑', hex: '#F5C93E' },
  { id: 'blue', name: '파랑', hex: '#3F7CD8' },
  { id: 'white', name: '하양', hex: '#FFFDF8' },
  { id: 'ink', name: '먹색', hex: '#4A3B36' },
];
export const PIGMENT_BY_ID: Record<string, ArtistPigmentDef> = Object.fromEntries(ARTIST_PIGMENTS.map((p) => [p.id, p]));

export interface ArtistTextureDef {
  id: ArtistPaintTextureId;
  name: string;
  hint: string;
}
export const ARTIST_TEXTURES: ArtistTextureDef[] = [
  { id: 'sponge', name: '스폰지 톡톡', hint: '스폰지로 콕콕 찍어 포근한 점박이 질감' },
  { id: 'wave', name: '물결 붓질', hint: '붓으로 살살 그어 물결치는 입체 질감' },
];
export const TEXTURE_BY_ID: Record<string, ArtistTextureDef> = Object.fromEntries(ARTIST_TEXTURES.map((t) => [t.id, t]));

export interface ArtistClayPartDef {
  id: ArtistClayPartId;
  name: string;
  hint: string;
  asset: string;
  /** 캔버스 높이 대비 크기 */
  size: number;
}
/** 입체 클레이 파츠 6종 — 기존 3D 클레이 에셋 재사용 */
export const ARTIST_CLAY_PARTS: ArtistClayPartDef[] = [
  { id: 'button', name: '단추', hint: '동글동글 3D 클레이 단추', asset: 'fashion/deco-button.png', size: 0.12 },
  { id: 'star', name: '별', hint: '반짝이는 3D 클레이 별', asset: 'fashion/deco-star.png', size: 0.14 },
  { id: 'heart', name: '하트', hint: '몽글몽글 3D 클레이 하트', asset: 'fashion/deco-heart.png', size: 0.13 },
  { id: 'pearl', name: '진주', hint: '영롱한 3D 클레이 진주', asset: 'fashion/deco-pearl.png', size: 0.1 },
  { id: 'ribbon', name: '리본', hint: '사랑스러운 3D 클레이 리본', asset: 'fashion/deco-ribbon.png', size: 0.16 },
  { id: 'leaf', name: '나뭇잎', hint: '싱그러운 3D 클레이 나뭇잎', asset: 'artist/stamp-leaf.png', size: 0.15 },
];
export const CLAY_PART_BY_ID: Record<string, ArtistClayPartDef> = Object.fromEntries(ARTIST_CLAY_PARTS.map((p) => [p.id, p]));

export const ARTIST_V2_LIMITS = {
  stencils: 3,
  parts: 6,
} as const;

export function isArtistV2(p: Partial<ArtistWorkPayload> | null | undefined): boolean {
  return !!p && p.rev === 2;
}

function hexToHsl(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let s = 0;
  let hue = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue /= 6;
  }
  return [hue, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r: number;
  let g: number;
  let b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/**
 * 원색 물감 두 가지를 섞은 색 — 색상(H)은 가장 짧은 호로 잇고 채도·밝기는 평균.
 *  빨강+노랑→주황 · 노랑+파랑→초록 · 빨강+파랑→보라
 *  하양·먹색처럼 무채색에 가까운 물감은 RGB 를 그대로 섞는다 (빨강+하양→분홍, 파랑+하양→하늘)
 */
export function mixPigmentHex(a: ArtistPigmentId, b: ArtistPigmentId, mix: number): string {
  const A = PIGMENT_BY_ID[a] ?? ARTIST_PIGMENTS[0];
  const B = PIGMENT_BY_ID[b] ?? ARTIST_PIGMENTS[0];
  const t = Math.max(0, Math.min(100, Math.round((Number(mix) || 0) / 10) * 10)) / 100;
  if (t <= 0) return A.hex;
  if (t >= 1) return B.hex;
  const [ha, sa, la] = hexToHsl(A.hex);
  const [hb, sb, lb] = hexToHsl(B.hex);
  // 하양·먹색처럼 거의 무채색인 물감은 HSL 채도가 과장되므로 RGB 로 섞는다
  const chroma = (hex: string) => {
    const h = hex.replace('#', '');
    const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    return { d: Math.max(...c) - Math.min(...c), mx: Math.max(...c), mn: Math.min(...c) };
  };
  const isAchromatic = (hex: string) => {
    const ch = chroma(hex);
    return ch.d < 0.12 || ch.mx > 0.9 || ch.mx < 0.32;
  };
  if (isAchromatic(A.hex) || isAchromatic(B.hex)) {
    const ch = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const ca = ch(A.hex);
    const cb = ch(B.hex);
    const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
    return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  let dh = hb - ha;
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;
  const h = (ha + dh * t + 1) % 1;
  const s = Math.max(0, Math.min(1, sa + (sb - sa) * t));
  const l = Math.max(0, Math.min(1, la + (lb - la) * t));
  return hslToHex(h, s, l);
}

/** 섞은 색에 가장 가까운 물감 색 이름 (ARTIST_COLORS 12색) */
export function nearestArtistColor(hex: string): { id: string; name: string; hex: string; dist: number } {
  const h = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const c = h(hex);
  let best = ARTIST_COLORS[0];
  let bestD = Infinity;
  for (const col of ARTIST_COLORS) {
    const k = h(col.hex);
    const d = Math.hypot(c[0] - k[0], c[1] - k[1], c[2] - k[2]);
    if (d < bestD) {
      best = col;
      bestD = d;
    }
  }
  return { id: best.id, name: best.name, hex: best.hex, dist: bestD };
}

export interface ArtistMixChoice {
  a: ArtistPigmentId;
  b: ArtistPigmentId;
  mix: number;
  hex: string;
  dist: number;
}

const mixChoiceCache = new Map<string, ArtistMixChoice[]>();
/** 어떤 색 이름을 만들 수 있는 원색 배합 목록 (가까운 순) — 빠른 완성·힌트용 */
export function mixChoicesForColor(colorId: string): ArtistMixChoice[] {
  const hit = mixChoiceCache.get(colorId);
  if (hit) return hit;
  const out: ArtistMixChoice[] = [];
  for (const pa of ARTIST_PIGMENTS) {
    for (const pb of ARTIST_PIGMENTS) {
      if (pa.id === pb.id) continue;
      for (let m = 10; m <= 90; m += 10) {
        const hex = mixPigmentHex(pa.id, pb.id, m);
        const near = nearestArtistColor(hex);
        if (near.id === colorId) out.push({ a: pa.id, b: pb.id, mix: m, hex, dist: near.dist });
      }
    }
  }
  out.sort((x, y) => x.dist - y.dist);
  mixChoiceCache.set(colorId, out);
  return out;
}

/** 스텐실 하나에 칠한 물감의 색 이름 */
export function stencilColorId(s: Pick<ArtistStencil, 'a' | 'b' | 'mix'>): string {
  return nearestArtistColor(mixPigmentHex(s.a, s.b, s.mix)).id;
}

// ── 가마 굽기 반전 — 유약 배합에 따라 예상 밖 발색이 나온다 ──────────
export interface ArtistFiredDef {
  id: string;
  name: string;
  line: string;
  light: string;
  mid: string;
  dark: string;
  accent: string;
  glitter?: boolean;
}
export const ARTIST_FIRED: ArtistFiredDef[] = [
  { id: 'galaxy', name: '은하수 유약', line: '깊은 밤하늘에 별가루가 흩날려요!', light: '#EFE6FF', mid: '#7B5FDC', dark: '#2A1D5E', accent: '#FFDDF6', glitter: true },
  { id: 'midnight', name: '밤바다 유약', line: '깊고 고요한 밤바다가 손안에 담겼어요', light: '#BBD4F2', mid: '#4F63B8', dark: '#1F2657', accent: '#B9F0FF' },
  { id: 'lagoon', name: '라군 바다 유약', line: '반짝이는 바다빛 물결이 유약에 고였어요', light: '#DCF8F1', mid: '#6ECFCB', dark: '#2E7F8A', accent: '#FFF7C9' },
  { id: 'candy', name: '솜사탕 유약', line: '분홍과 하늘이 소용돌이치며 녹았어요', light: '#FFF0F6', mid: '#F3A8CF', dark: '#8E6FC8', accent: '#BDE8FF' },
  { id: 'peach', name: '복숭아꽃 유약', line: '복숭아꽃 잎이 살포시 번진 유약이에요', light: '#FFF3EC', mid: '#F5BCB4', dark: '#B77A86', accent: '#FFF0B8' },
  { id: 'sorbet', name: '크림 소르베 유약', line: '부드러운 크림빛에 은은한 과일빛이 돌아요', light: '#FFFDF3', mid: '#F7E6C4', dark: '#BFA982', accent: '#FFE3C2' },
  { id: 'forest', name: '이끼 숲 유약', line: '숲속 이슬을 머금은 초록빛이 흘러내려요', light: '#E6F7DA', mid: '#7CC189', dark: '#2F6B4B', accent: '#FFF3B0' },
  { id: 'milk', name: '우윳빛 옥 유약', line: '옥처럼 맑고 하얗게 빛나는 우윳빛이에요', light: '#FFFEF8', mid: '#F5EAD4', dark: '#CBB898', accent: '#FFFFFF' },
  { id: 'prism', name: '무지갯빛 유약', line: '두 유약이 만나 무지갯빛으로 번쩍였어요!', light: '#FFF8E7', mid: '#E9B7CE', dark: '#7A6AA8', accent: '#FFE9A8', glitter: true },
];
export const FIRED_BY_ID: Record<string, ArtistFiredDef> = Object.fromEntries(ARTIST_FIRED.map((f) => [f.id, f]));

/** 가마에 구워질 결과 — 유약 색 배합·스타일로 결정된다 (굽기 전엔 모른다) */
export function potteryFiredOf(p: Pick<ArtistPotteryData, 'glaze' | 'glaze2' | 'glazeStyle'>): ArtistFiredDef {
  const g1 = p.glaze;
  const g2 = p.glaze2 ?? p.glaze;
  const style = p.glazeStyle ?? 'solid';
  const set = [g1, g2].sort().join('+');
  const hasNight = g1 === 'night' || g2 === 'night';
  if (hasNight) return FIRED_BY_ID[style === 'gradient' ? 'galaxy' : 'midnight'];
  if (set === 'cream+cream') return FIRED_BY_ID.milk;
  if (set === 'sky+sky') return FIRED_BY_ID.lagoon;
  if (set === 'mint+mint') return FIRED_BY_ID.forest;
  if (set === 'pink+pink') return FIRED_BY_ID.peach;
  if (set === 'mint+sky') return FIRED_BY_ID.lagoon;
  if (set === 'pink+sky') return FIRED_BY_ID.candy;
  if (set === 'mint+pink') return FIRED_BY_ID.peach;
  if (set.startsWith('cream+')) return FIRED_BY_ID.sorbet;
  return FIRED_BY_ID.prism;
}

/** 도자기 실루엣 이름 — 높이·배·입 조절로 목표 모양을 만든다 */
export type ArtistPotteryShapeId = 'tall' | 'round' | 'wide' | 'slim' | 'classic';
export const POTTERY_SHAPES: Array<{ id: ArtistPotteryShapeId; name: string; hint: string }> = [
  { id: 'tall', name: '높은 모양', hint: '높이를 0.8 이상으로 올려요' },
  { id: 'round', name: '동그란 모양', hint: '배를 0.7 이상으로 불룩하게 해요' },
  { id: 'wide', name: '넓은 입', hint: '입을 0.7 이상으로 벌려요' },
  { id: 'slim', name: '홀쭉한 모양', hint: '배를 0.35 이하, 입을 0.35 이하로 줄여요' },
];
export function potterySilhouetteOf(p: Pick<ArtistPotteryData, 'height' | 'belly' | 'rim'>): ArtistPotteryShapeId {
  if (p.height >= 0.8) return 'tall';
  if (p.belly >= 0.7) return 'round';
  if (p.rim >= 0.7) return 'wide';
  if (p.belly <= 0.35 && p.rim <= 0.35) return 'slim';
  return 'classic';
}

/** 굽기 전 유약 — 차분한 흙빛/파스텔 톤으로 낮춘 팔레트 (가마 반전 대비) */
export function unfiredGlazePalette(light: string, mid: string, dark: string): { light: string; mid: string; dark: string } {
  const desat = (hex: string, k: number, lift: number) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const l = (r + g + b) / 3;
    const mix = (v: number) => Math.round((v + (l - v) * k) * 255 + lift * 255);
    const to = (v: number) => Math.max(0, Math.min(255, mix(v))).toString(16).padStart(2, '0');
    return `#${to(r)}${to(g)}${to(b)}`;
  };
  return { light: desat(light, 0.55, 0.04), mid: desat(mid, 0.5, 0.07), dark: desat(dark, 0.4, 0.1) };
}

// ── v2 페이로드 정리 ─────────────────────────────────────────
const PIGMENT_IDS: ArtistPigmentId[] = ['red', 'yellow', 'blue', 'white', 'ink'];
const STENCIL_IDS: ArtistStencilShapeId[] = ['cloud', 'mountain', 'flower', 'star', 'house', 'cat'];
const PART_IDS: ArtistClayPartId[] = ['button', 'star', 'heart', 'pearl', 'ribbon', 'leaf'];

/** 3단계 서프라이즈 — 스텐실·파츠 조합에 따라 달라진다 */
export function artistSurpriseOf(stencils: ArtistStencil[], parts: ArtistClayPart[]): { id: string; title: string; line: string } {
  const filled = stencils.filter((s) => s.filled);
  if (filled.length === 0) return { id: 'blank', title: '아직 채우지 않은 도안', line: '스텐실에 물감을 채워 주세요!' };
  const shapes = filled.map((s) => s.shape);
  const kinds = Array.from(new Set(shapes));
  const dom = shapes.reduce((best, s) => (shapes.filter((x) => x === s).length > shapes.filter((x) => x === best).length ? s : best), shapes[0]);
  const domName = STENCIL_BY_ID[dom]?.noun ?? '그림';
  const colCounts = new Map<string, number>();
  for (const s of filled) {
    const id = stencilColorId(s);
    colCounts.set(id, (colCounts.get(id) ?? 0) + 1);
  }
  let topColor = 'pink';
  let topN = 0;
  for (const [id, n] of colCounts) if (n > topN) { topColor = id; topN = n; }
  const colorName = ARTIST_COLOR_BY_ID[topColor]?.name ?? '';
  if (kinds.length >= 3) {
    return { id: `mix-${kinds.slice().sort().join('-')}`, title: '알록달록 스텐실 컬렉션', line: `${kinds.map((k) => STENCIL_BY_ID[k]?.noun).join('·')}이 한 화면에 모였어요!` };
  }
  if (kinds.length === 1 && filled.length >= 2) {
    return { id: `trio-${dom}`, title: `${colorName} ${domName} 삼총사`, line: `${domName} 스텐실을 ${filled.length}개나 찍어 꽉 찬 그림이 됐어요!` };
  }
  if (dom === 'cat' && parts.length > 0) return { id: 'cat-party', title: `${colorName} 아기 고양이 이야기`, line: '입체 파츠가 고양이 그림에 반짝임을 더했어요!' };
  if (dom === 'star') return { id: 'star-night', title: `${colorName} 별빛 소원`, line: '스텐실 틀을 떼자 별빛이 환하게 나타났어요!' };
  if (dom === 'cloud') return { id: 'cloud-dream', title: `${colorName} 구름 위 산책`, line: '몽글몽글 구름이 완성됐어요!' };
  if (dom === 'mountain') return { id: 'mountain-view', title: `${colorName} 산 위의 풍경`, line: '뾰족한 산봉우리가 멋지게 드러났어요!' };
  if (dom === 'flower') return { id: 'flower-garden', title: `${colorName} 꽃 피는 정원`, line: '스텐실을 떼자 활짝 핀 꽃이 나타났어요!' };
  if (dom === 'house') return { id: 'cozy-house', title: `${colorName} 아늑한 우리 집`, line: '지붕 위로 따뜻한 색이 번졌어요!' };
  return { id: `art-${dom}`, title: `${colorName} ${domName} 아트`, line: '스텐실을 떼자 멋진 그림이 완성됐어요!' };
}

function sanitizeArtistV2(raw: Partial<ArtistWorkPayload>): ArtistWorkPayload {
  const medium: ArtistMedium = raw.medium === 'pottery' || raw.medium === 'wood' ? raw.medium : 'paint';
  let ratio: ArtistRatioId = raw.ratio && raw.ratio in RATIO_BY_ID ? (raw.ratio as ArtistRatioId) : 'wide';
  if (medium === 'pottery') ratio = raw.ratio && raw.ratio in RATIO_BY_ID ? (raw.ratio as ArtistRatioId) : 'square';
  const frame: ArtistFrameId = raw.frame && raw.frame in FRAME_BY_ID ? (raw.frame as ArtistFrameId) : 'wood';
  const seal: ArtistSealId | null = raw.seal && raw.seal in SEAL_BY_ID ? (raw.seal as ArtistSealId) : null;
  const sealColor = seal && raw.sealColor && raw.sealColor in ARTIST_COLOR_BY_ID ? raw.sealColor : seal ? 'red' : undefined;
  if (medium === 'pottery') {
    const q = (raw.pottery ?? {}) as Partial<ArtistPotteryData>;
    const glaze = q.glaze && q.glaze in GLAZE_BY_ID ? (q.glaze as ArtistGlazeId) : 'cream';
    const glaze2 = q.glaze2 && q.glaze2 in GLAZE_BY_ID ? (q.glaze2 as ArtistGlazeId) : glaze;
    const glazeStyle: ArtistGlazeStyleId = q.glazeStyle === 'twotone' || q.glazeStyle === 'gradient' ? q.glazeStyle : 'solid';
    const potteryBase: ArtistPotteryData = {
      form: q.form && q.form in POTTERY_FORM_BY_ID ? (q.form as ArtistPotteryFormId) : 'cup',
      clay: q.clay && q.clay in CLAY_BY_ID ? (q.clay as ArtistClayId) : 'white',
      height: Math.max(0.5, Math.min(1, num(q.height, 0.8))),
      belly: Math.max(0, Math.min(1, num(q.belly, 0.5))),
      rim: Math.max(0, Math.min(1, num(q.rim, 0.5))),
      glaze,
      pattern: q.pattern && q.pattern in POTTERY_PATTERN_BY_ID ? (q.pattern as ArtistPotteryPatternId) : 'none',
    };
    const fired = potteryFiredOf({ glaze, glaze2, glazeStyle });
    const pottery: ArtistPotteryData = { ...potteryBase, glaze2, glazeStyle, firedId: fired.id, firedName: fired.name, firedLine: fired.line };
    const out: ArtistWorkPayload = {
      kind: 'artist',
      medium: 'pottery',
      topic: raw.topic && raw.topic in TOPIC_BY_ID ? (raw.topic as ArtistTopicId) : 'landscape',
      ratio,
      marks: [],
      frame,
      seal,
      rev: 2,
      pottery,
      firedId: fired.id,
      firedName: fired.name,
      firedLine: fired.line,
    };
    if (sealColor) out.sealColor = sealColor;
    return out;
  }
  const rawStencils = Array.isArray(raw.stencils) ? raw.stencils : [];
  const stencils: ArtistStencil[] = [];
  for (const s of rawStencils.slice(0, ARTIST_V2_LIMITS.stencils)) {
    if (!s || typeof s !== 'object') continue;
    const sh = (s as ArtistStencil).shape;
    if (!STENCIL_IDS.includes(sh)) continue;
    const a = PIGMENT_IDS.includes((s as ArtistStencil).a) ? (s as ArtistStencil).a : 'red';
    const b = PIGMENT_IDS.includes((s as ArtistStencil).b) ? (s as ArtistStencil).b : 'yellow';
    const tex: ArtistPaintTextureId = (s as ArtistStencil).texture === 'wave' ? 'wave' : 'sponge';
    stencils.push({
      shape: sh,
      x: Math.max(0.08, Math.min(0.92, clamp01((s as ArtistStencil).x))),
      y: Math.max(0.1, Math.min(0.9, clamp01((s as ArtistStencil).y))),
      size: Math.max(0.18, Math.min(0.66, num((s as ArtistStencil).size, 0.36))),
      a,
      b,
      mix: Math.max(0, Math.min(100, Math.round(num((s as ArtistStencil).mix, 50) / 10) * 10)),
      texture: tex,
      filled: !!(s as ArtistStencil).filled,
    });
  }
  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const parts: ArtistClayPart[] = [];
  for (const p of rawParts.slice(0, ARTIST_V2_LIMITS.parts)) {
    if (!p || typeof p !== 'object') continue;
    const id = (p as ArtistClayPart).id;
    if (!PART_IDS.includes(id)) continue;
    parts.push({ id, x: clamp01((p as ArtistClayPart).x), y: clamp01((p as ArtistClayPart).y) });
  }
  const surprise = artistSurpriseOf(stencils, parts);
  const out: ArtistWorkPayload = {
    kind: 'artist',
    medium: 'paint',
    topic: raw.topic && raw.topic in TOPIC_BY_ID ? (raw.topic as ArtistTopicId) : 'free',
    ratio,
    marks: [],
    frame,
    seal,
    rev: 2,
    stencils,
    parts,
    surpriseId: surprise.id,
    surpriseTitle: surprise.title,
    surpriseLine: surprise.line,
  };
  if (sealColor) out.sealColor = sealColor;
  return out;
}

/** v2 회화 조건 판정 */
export function evaluateArtistConditionV2(condition: MissionCondition, payload: ArtistWorkPayload, evidence?: ArtistEvidence): boolean {
  const key = condition.key;
  const val = String(condition.value);
  const medium = artistMediumOf(payload);
  const pot = payload.pottery;
  const stencils = payload.stencils ?? [];
  const parts = payload.parts ?? [];
  if (key === 'medium') return medium === val;
  if (key === 'stencils') return stencils.length >= Number(condition.value);
  if (key.startsWith('stencil:')) {
    const shape = key.slice('stencil:'.length);
    const need = condition.value === true ? 1 : Number(condition.value);
    return stencils.filter((s) => s.shape === shape).length >= (Number.isFinite(need) && need > 0 ? need : 1);
  }
  if (key === 'parts') return parts.length >= Number(condition.value);
  if (key.startsWith('part:')) return parts.some((p) => p.id === key.slice('part:'.length));
  if (key === 'texture') {
    if (condition.value === true) return stencils.some((s) => s.filled);
    return stencils.some((s) => s.filled && s.texture === val);
  }
  if (key === 'clay') return medium === 'pottery' && pot?.clay === val;
  if (key === 'glaze') return medium === 'pottery' && (pot?.glaze === val || pot?.glaze2 === val);
  if (key === 'glaze2') return medium === 'pottery' && (pot?.glaze2 ?? pot?.glaze) === val;
  if (key === 'glazeStyle') return medium === 'pottery' && (pot?.glazeStyle ?? 'solid') === val;
  if (key === 'shape') return medium === 'pottery' && !!pot && potterySilhouetteOf(pot) === val;
  if (key === 'fired') return medium === 'pottery' && !!pot && potteryFiredOf(pot).id === val;
  if (key === 'pottery_form') return medium === 'pottery' && pot?.form === val;
  if (key === 'pottery_pattern') return medium === 'pottery' && pot?.pattern === val;
  if (key === 'frame') return payload.frame === val;
  if (key.startsWith('frame:')) return payload.frame === key.slice('frame:'.length);
  if (key === 'seal') {
    if (condition.value === true) return payload.seal !== null;
    return payload.seal === val;
  }
  if (key === 'ratio') return payload.ratio === val;
  if (key === 'topic') return payload.topic === val;
  if (key.startsWith('color:')) {
    const id = key.slice('color:'.length);
    if (medium === 'paint') {
      if (stencils.some((s) => s.filled && stencilColorId(s) === id)) return true;
      // 예전 스탬프·획이 남아 있는 경우(호환) — 면적 근사
      if (payload.marks.length === 0) return false;
      const r = evidence?.colorRatio?.[id] ?? artistColorCoverageFallback(payload)[id] ?? 0;
      return r >= ARTIST_COLOR_MIN_RATIO;
    }
    return false;
  }
  if (key.startsWith('stamp:')) {
    const id = key.slice('stamp:'.length);
    return payload.marks.some((m) => m.kind === 'stamp' && m.id === id);
  }
  return false;
}

/** 조건에 맞는 회화 v2 페이로드를 한 번에 만든다 (빠른 완성·테스트 공용) */
export function completeArtistV2(conditions: MissionCondition[]): ArtistWorkPayload {
  // (구 v2 주문 호환 판정 isArtistOrderFulfillable 이 이 함수를 재사용한다)
  const wantMedium = conditions.find((c) => c.key === 'medium')?.value;
  const track: ArtistMedium = wantMedium === 'pottery' ? 'pottery' : wantMedium === 'wood' ? 'pottery' : 'paint';
  const pickFrame = (): ArtistFrameId => {
    const fc = conditions.find((c) => c.key === 'frame');
    if (fc && FRAME_BY_ID[String(fc.value)]) return fc.value as ArtistFrameId;
    const fp = conditions.find((c) => c.key.startsWith('frame:'));
    if (fp && FRAME_BY_ID[fp.key.slice('frame:'.length)]) return fp.key.slice('frame:'.length) as ArtistFrameId;
    return 'wood';
  };
  const pickSeal = (): ArtistSealId | null => {
    const sc = conditions.find((c) => c.key === 'seal');
    if (!sc) return null;
    if (sc.value === true) return 'heart';
    return SEAL_BY_ID[String(sc.value)] ? (sc.value as ArtistSealId) : 'heart';
  };
  const frame = pickFrame();
  const seal = pickSeal();
  if (track === 'pottery') {
    const pot = { ...emptyArtistPotteryData() } as ArtistPotteryData;
    pot.glazeStyle = 'solid';
    pot.glaze2 = pot.glaze;
    for (const c of conditions) {
      const v = String(c.value);
      if (c.key === 'pottery_form' && v in POTTERY_FORM_BY_ID) pot.form = v as ArtistPotteryFormId;
      if ((c.key === 'glaze' || c.key === 'glaze2') && v in GLAZE_BY_ID) {
        if (c.key === 'glaze') pot.glaze = v as ArtistGlazeId;
        else pot.glaze2 = v as ArtistGlazeId;
      }
      if (c.key === 'glazeStyle' && (v === 'solid' || v === 'twotone' || v === 'gradient')) {
        pot.glazeStyle = v;
        if (pot.glaze2 === pot.glaze && v !== 'solid') pot.glaze2 = pot.glaze === 'night' ? 'cream' : 'night';
      }
      if (c.key === 'clay' && v in CLAY_BY_ID) pot.clay = v as ArtistClayId;
      if (c.key === 'pottery_pattern' && v in POTTERY_PATTERN_BY_ID) pot.pattern = v as ArtistPotteryPatternId;
      if (c.key === 'shape') {
        if (v === 'tall') { pot.height = 1; pot.belly = 0.45; pot.rim = 0.4; }
        else if (v === 'round') { pot.belly = 0.9; pot.height = 0.65; pot.rim = 0.5; }
        else if (v === 'wide') { pot.rim = 0.9; pot.belly = 0.5; pot.height = 0.65; }
        else if (v === 'slim') { pot.belly = 0.2; pot.rim = 0.2; pot.height = 0.75; }
      }
      if (c.key === 'fired') {
        // 원하는 굽기 결과가 나오는 유약 배합 찾기
        const combos: Array<[ArtistGlazeId, ArtistGlazeId, ArtistGlazeStyleId]> = [
          ['night', 'pink', 'gradient'],
          ['night', 'night', 'solid'],
          ['sky', 'mint', 'gradient'],
          ['pink', 'sky', 'twotone'],
          ['pink', 'mint', 'solid'],
          ['cream', 'pink', 'solid'],
          ['mint', 'mint', 'solid'],
          ['sky', 'sky', 'solid'],
          ['pink', 'pink', 'solid'],
          ['cream', 'cream', 'solid'],
          ['cream', 'sky', 'solid'],
        ];
        const hit = combos.find(([g1, g2, st]) => potteryFiredOf({ glaze: g1, glaze2: g2, glazeStyle: st }).id === v);
        if (hit) {
          [pot.glaze, pot.glaze2, pot.glazeStyle] = hit;
        }
      }
    }
    return sanitizeArtistPayload({ kind: 'artist', medium: 'pottery', rev: 2, frame, seal, pottery: pot, topic: 'landscape', ratio: 'square', marks: [] });
  }
  // 회화 트랙
  const stencils: ArtistStencil[] = [];
  const parts: ArtistClayPart[] = [];
  const addStencil = (shape: ArtistStencilShapeId) => {
    if (stencils.length >= ARTIST_V2_LIMITS.stencils || !STENCIL_BY_ID[shape]) return;
    const order = stencils.length;
    const pos = [
      { x: 0.34, y: 0.46 },
      { x: 0.66, y: 0.42 },
      { x: 0.5, y: 0.72 },
    ][order] ?? { x: 0.5, y: 0.5 };
    stencils.push({ shape, x: pos.x, y: pos.y, size: 0.34, a: 'red', b: 'yellow', mix: 50, texture: 'sponge', filled: true });
  };
  for (const c of conditions) {
    if (c.key.startsWith('stencil:')) {
      const shape = c.key.slice('stencil:'.length) as ArtistStencilShapeId;
      const need = c.value === true ? 1 : Math.max(1, Number(c.value) || 1);
      for (let i = 0; i < need && stencils.length < ARTIST_V2_LIMITS.stencils; i++) addStencil(shape);
    } else if (c.key === 'stencils') {
      const need = Math.min(ARTIST_V2_LIMITS.stencils, Math.max(1, Number(c.value) || 1));
      while (stencils.length < need) addStencil(STENCIL_IDS[stencils.length % STENCIL_IDS.length]);
    }
  }
  // 물감 색 조건 — 가장 가까운 원색 배합으로 채운다
  const colorConds = conditions.filter((c) => c.key.startsWith('color:'));
  colorConds.forEach((c, i) => {
    const cid = c.key.slice('color:'.length);
    const choice = mixChoicesForColor(cid)[0];
    if (!choice) return;
    if (stencils.length <= i) addStencil(STENCIL_IDS[(stencils.length + 2) % STENCIL_IDS.length]);
    const s = stencils[i];
    if (s) {
      s.a = choice.a;
      s.b = choice.b;
      s.mix = choice.mix;
      s.filled = true;
    }
  });
  for (const c of conditions) {
    const v = String(c.value);
    if (c.key === 'texture') {
      const tex: ArtistPaintTextureId = v === 'wave' ? 'wave' : 'sponge';
      if (stencils.length === 0) addStencil('star');
      for (const s of stencils) s.texture = tex;
    } else if (c.key === 'parts') {
      const need = Math.min(ARTIST_V2_LIMITS.parts, Math.max(1, Number(c.value) || 1));
      while (parts.length < need) parts.push({ id: PART_IDS[parts.length % PART_IDS.length], x: 0.3 + 0.1 * parts.length, y: 0.7 });
    } else if (c.key.startsWith('part:')) {
      const id = c.key.slice('part:'.length) as ArtistClayPartId;
      if (PART_IDS.includes(id) && !parts.some((p) => p.id === id) && parts.length < ARTIST_V2_LIMITS.parts) {
        parts.push({ id, x: 0.7 - 0.08 * parts.length, y: 0.68 });
      }
    }
  }
  if (stencils.length === 0) addStencil('cloud');
  for (const s of stencils) s.filled = true;
  return sanitizeArtistPayload({ kind: 'artist', medium: 'paint', rev: 2, frame, seal, topic: 'free', ratio: 'wide', marks: [], stencils, parts });
}

/**
 * 이 화실 주문을 현행(4차 개편 v2) 게임에서 이행할 수 있는지 판정한다.
 * 개편 전 v2 주문(예: '초록 언덕 풍경화'의 topic·color:green, 나무 조각 wood_shape·carve, 스탬프 stamp:*)은
 * ID(templateId 'artist-first' 등)가 지금 주문과 같아도 현행 도구로는 만들 수 없다 —
 * 그래서 ID 비교가 아니라 조건 자체를 현재의 빠른 완성(completeArtistV2)으로 만들어 평가해 본다.
 */
export function isArtistOrderFulfillable(conditions: MissionCondition[]): boolean {
  if (!validateArtistConditions(conditions)) return false;
  try {
    const payload = completeArtistV2(conditions);
    return evaluateArtistOrder(conditions, payload).every((c) => c.met);
  } catch {
    return false;
  }
}
