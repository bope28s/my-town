import type {
  ArtistBleedMark,
  ArtistFrameId,
  ArtistMark,
  ArtistRatioId,
  ArtistSealId,
  ArtistStampMark,
  ArtistStrokeMark,
  ArtistTopicId,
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
};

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
  return out;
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
  }
  return true;
}

export function evaluateArtistCondition(condition: MissionCondition, payload: ArtistWorkPayload, evidence?: ArtistEvidence): boolean {
  const key = condition.key;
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
];
