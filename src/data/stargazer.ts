import type {
  MissionCondition,
  MissionType,
  OrderCheck,
  StargazerBeadId,
  StargazerCharmId,
  StargazerConstellationId,
  StargazerRibbonId,
  StargazerToneId,
  StargazerVesselId,
  StargazerWorkPayload,
} from '../domain/types';

/**
 * 신규 직업 ① 별지기(별빛 천문대) — 3단계 별빛 미니게임 데이터.
 *
 *  1단계: 망원경 초점 맞추기 — 흐릿한 밤하늘에서 다이얼/슬라이더로 초점을 맞춰 숨은 별자리를 발견한다.
 *  2단계: 별자리 선 잇기 — 발견한 별자리의 별들을 선으로 이어 그림(토끼·곰·백조·왕관·고래·여우)을 완성한다.
 *  3단계: 별빛 유리병 · 초승달 모빌 · 별 등불 중 그릇을 고르고 밤하늘 구슬 색·리본·장식 참으로 작품을 마무리한다.
 *
 * 기존 7종과 손맛이 겹치지 않도록 '찾기(초점)' → '순서/자유 잇기(퍼즐)' → '꾸미기' 로 이어진다.
 * 매번 다른 밤하늘 색조(5종)와 별자리(6종)가 주어지고, 초점 목표 값은 별자리마다 정해져 있다.
 */

// ──────────────────────────────────────────────────────────
// 1단계 — 밤하늘 색조 5종
// ──────────────────────────────────────────────────────────
export interface StargazerToneDef {
  id: StargazerToneId;
  name: string;
  /** 완성 이름·기억 카드에 쓰는 짧은 말 */
  noun: string;
  hint: string;
  /** 밤하늘 위쪽(먼 하늘) 색 */
  deep: string;
  /** 밤하늘 아래쪽(지평선 쪽) 색 */
  light: string;
  /** 별빛 후광 색 */
  glow: string;
}

export const STARGAZER_TONES: StargazerToneDef[] = [
  { id: 'indigo', name: '쪽빛 밤하늘', noun: '쪽빛', hint: '깊고 고요한 남보라 밤하늘', deep: '#2A2E6E', light: '#5558AE', glow: '#FFE9A8' },
  { id: 'violet', name: '보랏빛 밤하늘', noun: '보랏빛', hint: '포근한 자주빛 밤하늘', deep: '#43286B', light: '#8458B3', glow: '#FFE1C2' },
  { id: 'teal', name: '청록빛 밤하늘', noun: '청록빛', hint: '시원한 바다빛 밤하늘', deep: '#194857', light: '#3E8C97', glow: '#DDF7E8' },
  { id: 'rose', name: '장밋빛 밤하늘', noun: '장밋빛', hint: '달콤한 분홍빛 밤하늘', deep: '#5B2B4D', light: '#A85C88', glow: '#FFE3EC' },
  { id: 'midnight', name: '먹빛 밤하늘', noun: '먹빛', hint: '별이 더 반짝이는 검푸른 밤하늘', deep: '#171C3A', light: '#34406E', glow: '#FFF2C4' },
];
export const STARGAZER_TONE_BY_ID: Record<string, StargazerToneDef> = Object.fromEntries(STARGAZER_TONES.map((t) => [t.id, t]));

// ──────────────────────────────────────────────────────────
// 별자리 6종 — 별 좌표(0~1 정사각 하늘)와 이어야 할 선(edges)
// ──────────────────────────────────────────────────────────
export interface StargazerStar {
  x: number;
  y: number;
}

export interface StargazerConstellationDef {
  id: StargazerConstellationId;
  /** 짧은 이름 (예: 토끼) */
  name: string;
  /** 완성 이름·기억 카드용 (예: 토끼 별자리) */
  noun: string;
  hint: string;
  stars: StargazerStar[];
  /** 이어야 할 별 쌍 (stars 인덱스) — 이 모두를 이으면 별자리 완성 */
  edges: Array<[number, number]>;
}

export const STARGAZER_CONSTELLATIONS: StargazerConstellationDef[] = [
  {
    id: 'rabbit',
    name: '토끼',
    noun: '토끼 별자리',
    hint: '길쭉한 두 귀와 동그란 꼬리를 가진 토끼',
    stars: [
      { x: 0.30, y: 0.12 },
      { x: 0.52, y: 0.08 },
      { x: 0.42, y: 0.34 },
      { x: 0.62, y: 0.58 },
      { x: 0.42, y: 0.86 },
      { x: 0.84, y: 0.66 },
    ],
    edges: [
      [0, 2],
      [1, 2],
      [2, 3],
      [3, 4],
      [3, 5],
    ],
  },
  {
    id: 'bear',
    name: '곰',
    noun: '곰 별자리',
    hint: '커다란 등줄기와 앞발을 가진 곰',
    stars: [
      { x: 0.10, y: 0.44 },
      { x: 0.30, y: 0.26 },
      { x: 0.52, y: 0.30 },
      { x: 0.72, y: 0.36 },
      { x: 0.90, y: 0.24 },
      { x: 0.42, y: 0.76 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 5],
    ],
  },
  {
    id: 'swan',
    name: '백조',
    noun: '백조 별자리',
    hint: '양 날개를 활짝 편 백조',
    stars: [
      { x: 0.50, y: 0.10 },
      { x: 0.50, y: 0.44 },
      { x: 0.14, y: 0.30 },
      { x: 0.86, y: 0.30 },
      { x: 0.52, y: 0.86 },
    ],
    edges: [
      [0, 1],
      [2, 1],
      [3, 1],
      [1, 4],
    ],
  },
  {
    id: 'crown',
    name: '왕관',
    noun: '왕관 별자리',
    hint: '뾰족한 세 꼭지가 달린 반짝이는 왕관',
    stars: [
      { x: 0.14, y: 0.72 },
      { x: 0.14, y: 0.28 },
      { x: 0.32, y: 0.50 },
      { x: 0.50, y: 0.18 },
      { x: 0.68, y: 0.50 },
      { x: 0.86, y: 0.28 },
      { x: 0.86, y: 0.72 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [0, 6],
    ],
  },
  {
    id: 'whale',
    name: '고래',
    noun: '고래 별자리',
    hint: '커다란 꼬리를 찰랑이는 고래',
    stars: [
      { x: 0.12, y: 0.46 },
      { x: 0.34, y: 0.28 },
      { x: 0.66, y: 0.40 },
      { x: 0.88, y: 0.16 },
      { x: 0.90, y: 0.44 },
      { x: 0.40, y: 0.72 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 4],
      [0, 5],
      [5, 2],
    ],
  },
  {
    id: 'fox',
    name: '여우',
    noun: '여우 별자리',
    hint: '뾰족한 귀와 복슬복슬 꼬리를 가진 여우',
    stars: [
      { x: 0.22, y: 0.16 },
      { x: 0.56, y: 0.12 },
      { x: 0.34, y: 0.42 },
      { x: 0.58, y: 0.46 },
      { x: 0.70, y: 0.66 },
      { x: 0.90, y: 0.84 },
    ],
    edges: [
      [0, 2],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ],
  },
];
export const STARGAZER_CONSTELLATION_BY_ID: Record<string, StargazerConstellationDef> = Object.fromEntries(
  STARGAZER_CONSTELLATIONS.map((c) => [c.id, c]),
);

// ──────────────────────────────────────────────────────────
// 1단계 초점 — 별자리마다 목표 초점 값이 정해져 있다
// ──────────────────────────────────────────────────────────
/** 초점이 맞았다고 보는 목표와의 거리 */
export const STARGAZER_FOCUS_TOLERANCE = 0.05;
/** [−][+] 버튼 한 번에 움직이는 다이얼 양 */
export const STARGAZER_FOCUS_STEP = 0.02;
/** 화면의 초점 슬라이더 범위는 0~1 */

function hashUnit(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000003;
  return h / 1000003;
}

/** 별자리마다 정해진 목표 초점 값 (0.22 ~ 0.78) — 같은 별자리는 언제나 같은 목표다 */
export function focusTargetFor(constellation: StargazerConstellationId): number {
  const v = 0.22 + hashUnit(`stargazer-focus:${constellation}`) * 0.56;
  return Math.round(v * 1000) / 1000;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** 초점 다이얼 값 → 선명도. 목표 범위 안이면 1(또렷), 멀수록 0에 가깝다 (최대 0.95) */
export function clarityFor(constellation: StargazerConstellationId, focus: number): number {
  const d = Math.abs(clamp01(focus) - focusTargetFor(constellation));
  if (d <= STARGAZER_FOCUS_TOLERANCE) return 1;
  const t = (d - STARGAZER_FOCUS_TOLERANCE) / 0.42;
  return Math.round(Math.max(0, Math.min(0.95, 1 - t)) * 100) / 100;
}

/** 화면에서 흐릿함(blur 반경, px)으로 바꾸는 값 — 선명도 1이면 0 */
export function blurPxFor(clarity: number): number {
  const c = clamp01(clarity);
  return Math.round((1 - c) * 14 * 10) / 10;
}

export interface StargazerSky {
  tone: StargazerToneId;
  constellation: StargazerConstellationId;
  focus: number;
}

/** 매번 다른 밤하늘 — 색조 5종 × 별자리 6종을 무작위로 고르고, 초점 다이얼도 어긋난 값에서 시작한다 */
export function rollStargazerSky(rand: () => number = Math.random): StargazerSky {
  const t = Math.min(STARGAZER_TONES.length - 1, Math.floor(rand() * STARGAZER_TONES.length));
  const c = Math.min(STARGAZER_CONSTELLATIONS.length - 1, Math.floor(rand() * STARGAZER_CONSTELLATIONS.length));
  const tone = STARGAZER_TONES[t].id;
  const constellation = STARGAZER_CONSTELLATIONS[c].id;
  const target = focusTargetFor(constellation);
  // 목표에서 충분히 먼 곳에서 시작한다 (처음부터 맞아 있지 않게)
  let focus = Math.round(rand() * 100) / 100;
  if (Math.abs(focus - target) < 0.22) focus = target > 0.5 ? target - 0.3 : target + 0.3;
  focus = Math.round(clamp01(focus) * 100) / 100;
  return { tone, constellation, focus };
}

// ──────────────────────────────────────────────────────────
// 2단계 — 별자리 선 잇기
// ──────────────────────────────────────────────────────────
/** 두 별 (a, b) 를 잇는 선이 그 별자리에 있으면 그 인덱스, 없으면 -1 */
export function edgeIndexOf(constellation: StargazerConstellationDef, a: number, b: number): number {
  if (a === b) return -1;
  for (let i = 0; i < constellation.edges.length; i++) {
    const [p, q] = constellation.edges[i];
    if ((p === a && q === b) || (p === b && q === a)) return i;
  }
  return -1;
}

export function edgePairOf(constellation: StargazerConstellationDef, idx: number): [number, number] | null {
  const e = constellation.edges[idx];
  return e ? [e[0], e[1]] : null;
}

/** 아직 잇지 않은 선 인덱스 */
export function remainingEdges(constellation: StargazerConstellationDef, edges: number[]): number[] {
  const set = new Set(edges);
  const out: number[] = [];
  for (let i = 0; i < constellation.edges.length; i++) if (!set.has(i)) out.push(i);
  return out;
}

export function isConstellationComplete(constellation: StargazerConstellationDef, edges: number[]): boolean {
  return remainingEdges(constellation, edges).length === 0;
}

export type StargazerConnectResult = 'added' | 'already' | 'invalid' | 'same';

/** 같은 별에서 두 번 엇갈렸을 때 잠깐 테두리로 보여 줄 힌트 — 지금 별에서 이으면 되는(아직 안 이은) 별 하나 */
export function stargazerHintNeighbor(constellation: StargazerConstellationDef, edges: number[], from: number): number | null {
  for (const idx of remainingEdges(constellation, edges)) {
    const pair = edgePairOf(constellation, idx);
    if (!pair) continue;
    if (pair[0] === from) return pair[1];
    if (pair[1] === from) return pair[0];
  }
  return null;
}

/** 별 a 와 별 b 를 선으로 잇는다 — 별자리의 선이 아니면 'invalid'(부드러운 피드백용, edges 그대로) */
export function connectStargazerStars(
  constellation: StargazerConstellationDef,
  edges: number[],
  a: number,
  b: number,
): { edges: number[]; result: StargazerConnectResult } {
  if (a === b) return { edges, result: 'same' };
  const idx = edgeIndexOf(constellation, a, b);
  if (idx < 0) return { edges, result: 'invalid' };
  if (edges.includes(idx)) return { edges, result: 'already' };
  return { edges: [...edges, idx], result: 'added' };
}

// ──────────────────────────────────────────────────────────
// 3단계 — 그릇 3종 · 밤하늘 구슬 색 6종 · 리본 4종 · 장식 참 5종
// ──────────────────────────────────────────────────────────
export interface StargazerVesselDef {
  id: StargazerVesselId;
  /** 완성 이름 (예: 별빛 유리병) */
  name: string;
  /** 완성 이름에 붙는 짧은 말 (예: 유리병) */
  noun: string;
  hint: string;
  /** public/assets 기준 3D 클레이 에셋 */
  asset: string;
  /** 별자리를 담는 방식 — 'inside' = 그릇 안 창에 담기 · 'hanging' = 초승달 아래에 매달기 */
  mode: 'inside' | 'hanging';
  /** 별자리 자리 — 정사각 그림 상자 기준 정규화 (cx·cy = 0~1 중심, r = 별자리 상자 기준 반지름)
   *  rx·ry 를 주면 별하늘을 담는 유리 창 모양(타원, 상자 한 변 대비 반지름)을 따로 정한다.
   *  유리병은 가운데가 부푼 둥근 배(배 중심 0.5·0.622 · 유리 안쪽 반지름 0.352)에 맞춘다. */
  window: { cx: number; cy: number; r: number; rx?: number; ry?: number };
  /** 유리 앞면 레이어 — 별하늘 위에 덮어 그리는 유리 광택·명줄·금빛 별 장식 (그림 상자와 같은 비율의 PNG) */
  front?: string;
  /** 리본을 두는 자리 (그림 상자 기준 정규화) */
  ribbon: { cx: number; cy: number; w: number };
  /** 장식 참 — 단 자리(cx·cy)와 줄이 시작하는 곳(fx·fy), 크기(상자 한 변 대비) */
  charm: { cx: number; cy: number; fx: number; fy: number; scale: number };
}

export const STARGAZER_VESSELS: StargazerVesselDef[] = [
  {
    id: 'jar',
    name: '별빛 유리병',
    noun: '유리병',
    hint: '동그란 유리병 안에 별자리를 담아요',
    asset: 'stargazer/vessel-jar.png',
    mode: 'inside',
    window: { cx: 0.5, cy: 0.622, r: 0.3, rx: 0.352, ry: 0.352 },
    front: 'stargazer/vessel-jar-front.png',
    ribbon: { cx: 0.5, cy: 0.315, w: 0.17 },
    charm: { cx: 0.315, cy: 0.43, fx: 0.4, fy: 0.31, scale: 0.17 },
  },
  {
    id: 'mobile',
    name: '초승달 모빌',
    noun: '모빌',
    hint: '초승달 아래로 별자리가 살랑살랑 매달려요',
    asset: 'stargazer/vessel-mobile.png',
    mode: 'hanging',
    window: { cx: 0.5, cy: 0.65, r: 0.3 },
    ribbon: { cx: 0.5, cy: 0.267, w: 0.12 },
    charm: { cx: 0.5, cy: 0.955, fx: 0.5, fy: 0.84, scale: 0.14 },
  },
  {
    id: 'lantern',
    name: '별 등불',
    noun: '등불',
    hint: '따뜻한 등불 창에 별자리가 반짝여요',
    asset: 'stargazer/vessel-lantern.png',
    mode: 'inside',
    window: { cx: 0.5, cy: 0.555, r: 0.158 },
    ribbon: { cx: 0.5, cy: 0.215, w: 0.13 },
    charm: { cx: 0.845, cy: 0.3, fx: 0.575, fy: 0.12, scale: 0.155 },
  },
];
export const STARGAZER_VESSEL_BY_ID: Record<string, StargazerVesselDef> = Object.fromEntries(STARGAZER_VESSELS.map((v) => [v.id, v]));

export interface StargazerBeadDef {
  id: StargazerBeadId;
  name: string;
  hint: string;
  hex: string;
  light: string;
}

export const STARGAZER_BEADS: StargazerBeadDef[] = [
  { id: 'gold', name: '금빛 구슬', hint: '반짝반짝 금빛 별가루', hex: '#F2C75C', light: '#FFF3C4' },
  { id: 'rose', name: '분홍 구슬', hint: '사르르 분홍빛 별가루', hex: '#F2A8C0', light: '#FFE2EC' },
  { id: 'violet', name: '보라 구슬', hint: '몽글몽글 보랏빛 별가루', hex: '#B49CE8', light: '#EBE2FF' },
  { id: 'sky', name: '하늘 구슬', hint: '시원한 하늘빛 별가루', hex: '#8EC8F0', light: '#E1F2FF' },
  { id: 'mint', name: '민트 구슬', hint: '산뜻한 민트빛 별가루', hex: '#9EDCC0', light: '#E3F8EE' },
  { id: 'peach', name: '복숭아 구슬', hint: '달콤한 복숭아빛 별가루', hex: '#F7B88E', light: '#FFEAD9' },
];
export const STARGAZER_BEAD_BY_ID: Record<string, StargazerBeadDef> = Object.fromEntries(STARGAZER_BEADS.map((b) => [b.id, b]));

export interface StargazerRibbonDef {
  id: StargazerRibbonId;
  name: string;
  hex: string;
  dark: string;
  light: string;
}

export const STARGAZER_RIBBONS: StargazerRibbonDef[] = [
  { id: 'pink', name: '분홍 리본', hex: '#F0A6B8', dark: '#C9788E', light: '#FFDCE4' },
  { id: 'butter', name: '버터 리본', hex: '#F3D27A', dark: '#C7A24A', light: '#FFF1C0' },
  { id: 'sage', name: '세이지 리본', hex: '#A8BCA1', dark: '#7A9273', light: '#DCEAD6' },
  { id: 'sky', name: '하늘 리본', hex: '#9CC4E4', dark: '#6E97BC', light: '#DCEEFF' },
];
export const STARGAZER_RIBBON_BY_ID: Record<string, StargazerRibbonDef> = Object.fromEntries(STARGAZER_RIBBONS.map((r) => [r.id, r]));

export interface StargazerCharmDef {
  id: StargazerCharmId;
  name: string;
  hint: string;
  /** public/assets 기준 3D 클레이 에셋 (none 이면 없음) */
  asset: string | null;
}

export const STARGAZER_CHARMS: StargazerCharmDef[] = [
  { id: 'none', name: '없음', hint: '장식 참 없이 깔끔하게', asset: null },
  { id: 'moon', name: '달 참', hint: '초승달 모양 장식 참', asset: 'stargazer/charm-moon.png' },
  { id: 'star', name: '별 참', hint: '반짝이는 별 모양 장식 참', asset: 'stargazer/charm-star.png' },
  { id: 'cloud', name: '구름 참', hint: '몽글몽글 구름 모양 장식 참', asset: 'stargazer/charm-cloud.png' },
  { id: 'comet', name: '혜성 참', hint: '웃는 혜성 모양 장식 참', asset: 'stargazer/charm-comet.png' },
];
export const STARGAZER_CHARM_BY_ID: Record<string, StargazerCharmDef> = Object.fromEntries(STARGAZER_CHARMS.map((c) => [c.id, c]));

// ──────────────────────────────────────────────────────────
// 페이로드 기본값 · 정리
// ──────────────────────────────────────────────────────────
export function emptyStargazerPayload(): StargazerWorkPayload {
  return {
    kind: 'stargazer',
    tone: 'indigo',
    constellation: 'rabbit',
    focus: 0.5,
    clarity: clarityFor('rabbit', 0.5),
    edges: [],
    vessel: 'jar',
    bead: 'gold',
    ribbon: 'pink',
    charm: 'none',
  };
}

/** 저장·가져오기·불러오기 공통 — 이상한 값은 기본값으로 정리한다 */
export function sanitizeStargazerPayload(p: Partial<StargazerWorkPayload> | null | undefined): StargazerWorkPayload {
  const tone: StargazerToneId =
    p && typeof p.tone === 'string' && p.tone in STARGAZER_TONE_BY_ID ? (p.tone as StargazerToneId) : 'indigo';
  const constellation: StargazerConstellationId =
    p && typeof p.constellation === 'string' && p.constellation in STARGAZER_CONSTELLATION_BY_ID
      ? (p.constellation as StargazerConstellationId)
      : 'rabbit';
  const def = STARGAZER_CONSTELLATION_BY_ID[constellation];
  const rawFocus = Number(p?.focus);
  const focus = Number.isFinite(rawFocus) ? Math.round(clamp01(rawFocus) * 1000) / 1000 : 0.5;
  const rawEdges = Array.isArray(p?.edges) ? p!.edges : [];
  const seen = new Set<number>();
  const edges: number[] = [];
  for (const e of rawEdges) {
    const n = Math.floor(Number(e));
    if (!Number.isFinite(n) || n < 0 || n >= def.edges.length) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    edges.push(n);
  }
  const vessel: StargazerVesselId =
    p && typeof p.vessel === 'string' && p.vessel in STARGAZER_VESSEL_BY_ID ? (p.vessel as StargazerVesselId) : 'jar';
  const bead: StargazerBeadId = p && typeof p.bead === 'string' && p.bead in STARGAZER_BEAD_BY_ID ? (p.bead as StargazerBeadId) : 'gold';
  const ribbon: StargazerRibbonId =
    p && typeof p.ribbon === 'string' && p.ribbon in STARGAZER_RIBBON_BY_ID ? (p.ribbon as StargazerRibbonId) : 'pink';
  const charm: StargazerCharmId =
    p && typeof p.charm === 'string' && p.charm in STARGAZER_CHARM_BY_ID ? (p.charm as StargazerCharmId) : 'none';
  return {
    kind: 'stargazer',
    tone,
    constellation,
    focus,
    clarity: clarityFor(constellation, focus),
    edges: edges.slice(0, def.edges.length),
    vessel,
    bead,
    ribbon,
    charm,
  };
}

/** 별자리 선을 모두 이었는지 (작품 제출 조건) */
export function isStargazerEdgesComplete(payload: Pick<StargazerWorkPayload, 'constellation' | 'edges'>): boolean {
  return isConstellationComplete(STARGAZER_CONSTELLATION_BY_ID[payload.constellation], payload.edges);
}

/** 이은 선 개수 */
export function stargazerEdgeCount(payload: StargazerWorkPayload): number {
  return payload.edges.length;
}

/** 작품에 쓴 대표 색 (기억 카드·토큰용) — 구슬 색 · 리본 색 · 밤하늘 색 */
export function stargazerColors(payload: StargazerWorkPayload, max = 3): string[] {
  const out = [
    STARGAZER_BEAD_BY_ID[payload.bead]?.hex,
    STARGAZER_RIBBON_BY_ID[payload.ribbon]?.hex,
    STARGAZER_TONE_BY_ID[payload.tone]?.deep,
  ].filter((c): c is string => !!c);
  return out.slice(0, max);
}

export function suggestStargazerTitle(payload: StargazerWorkPayload): string {
  const c = STARGAZER_CONSTELLATION_BY_ID[payload.constellation] ?? STARGAZER_CONSTELLATIONS[0];
  const v = STARGAZER_VESSEL_BY_ID[payload.vessel] ?? STARGAZER_VESSELS[0];
  let title = `${c.name} 별자리 ${v.noun}`;
  if (title.length > 16) title = title.slice(0, 16);
  return title;
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────
export function isStargazerConditionKeyValid(key: string): boolean {
  if (key === 'tone' || key === 'constellation' || key === 'clarity' || key === 'vessel' || key === 'bead' || key === 'ribbon' || key === 'charm' || key === 'edges') {
    return true;
  }
  if (key.startsWith('tone:')) return key.slice('tone:'.length) in STARGAZER_TONE_BY_ID;
  if (key.startsWith('constellation:')) return key.slice('constellation:'.length) in STARGAZER_CONSTELLATION_BY_ID;
  if (key.startsWith('vessel:')) return key.slice('vessel:'.length) in STARGAZER_VESSEL_BY_ID;
  if (key.startsWith('bead:')) return key.slice('bead:'.length) in STARGAZER_BEAD_BY_ID;
  if (key.startsWith('ribbon:')) return key.slice('ribbon:'.length) in STARGAZER_RIBBON_BY_ID;
  if (key.startsWith('charm:')) return key.slice('charm:'.length) in STARGAZER_CHARM_BY_ID;
  return false;
}

export function validateStargazerConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isStargazerConditionKeyValid(c.key)) return false;
    const val = String(c.value);
    if (c.key === 'tone' && !(val in STARGAZER_TONE_BY_ID)) return false;
    if (c.key === 'constellation' && !(val in STARGAZER_CONSTELLATION_BY_ID)) return false;
    if (c.key === 'vessel' && !(val in STARGAZER_VESSEL_BY_ID)) return false;
    if (c.key === 'bead' && !(val in STARGAZER_BEAD_BY_ID)) return false;
    if (c.key === 'ribbon' && !(val in STARGAZER_RIBBON_BY_ID)) return false;
    if (c.key === 'charm' && !(val in STARGAZER_CHARM_BY_ID)) return false;
  }
  return true;
}

/**
 * v1.1 — 주문 조건(그릇·구슬·리본·참)과 겹치지 않는 3단계 기본값.
 * 기본값이 주문 조건과 같으면 1단계에 들어가자마자 체크리스트에 '했어요!'가 미리 체크된다.
 * 조건과 같은 기본값만 다른 값으로 비켜 두어, 아이가 직접 골라야 체크되게 한다.
 */
export function defaultStargazerExtras(conditions: ReadonlyArray<MissionCondition>): {
  vessel: 'jar' | 'mobile' | 'lantern';
  bead: StargazerBeadId;
  ribbon: StargazerRibbonId;
  charm: StargazerCharmId;
} {
  const want = (key: string): string | undefined => {
    for (const c of conditions) {
      if (c.key === key) return String(c.value);
      if (c.key.startsWith(`${key}:`)) return c.key.slice(key.length + 1);
    }
    return undefined;
  };
  const pickAvoid = <T,>(list: readonly T[], preferred: T, avoid?: string): T => {
    if (avoid === undefined || String(preferred) !== avoid) return preferred;
    return list.find((x) => String(x) !== avoid) ?? preferred;
  };
  return {
    vessel: pickAvoid(['jar', 'mobile', 'lantern'] as const, 'jar', want('vessel')),
    bead: pickAvoid(STARGAZER_BEADS.map((b) => b.id), 'gold', want('bead')),
    ribbon: pickAvoid(STARGAZER_RIBBONS.map((r) => r.id), 'pink', want('ribbon')),
    charm: pickAvoid(['none', ...STARGAZER_CHARMS.map((c) => c.id)] as const, 'none', want('charm')),
  };
}

export function evaluateStargazerCondition(condition: MissionCondition, payload: StargazerWorkPayload): boolean {
  const key = condition.key;
  const val = String(condition.value);
  if (key === 'tone') return payload.tone === val;
  if (key.startsWith('tone:')) return payload.tone === key.slice('tone:'.length);
  // 라운드13 — '○○ 별자리 찾기'는 별자리 ID만 같은 게 아니라 실제로 초점을 맞춰 찾고(clarity 100%) 별자리 선을 모두 이어야 통과한다
  if (key === 'constellation' || key.startsWith('constellation:')) {
    const want = key === 'constellation' ? val : key.slice('constellation:'.length);
    if (payload.constellation !== want) return false;
    const def = STARGAZER_CONSTELLATION_BY_ID[payload.constellation];
    if (!def) return false;
    return payload.clarity >= 0.999 && isConstellationComplete(def, payload.edges);
  }
  if (key === 'clarity') return val === 'false' ? payload.clarity < 1 : payload.clarity >= 0.999;
  if (key === 'edges') return val === 'false' ? !isStargazerEdgesComplete(payload) : isStargazerEdgesComplete(payload);
  if (key === 'vessel') return payload.vessel === val;
  if (key.startsWith('vessel:')) return payload.vessel === key.slice('vessel:'.length);
  if (key === 'bead') return payload.bead === val;
  if (key.startsWith('bead:')) return payload.bead === key.slice('bead:'.length);
  if (key === 'ribbon') return payload.ribbon === val;
  if (key.startsWith('ribbon:')) return payload.ribbon === key.slice('ribbon:'.length);
  if (key === 'charm') return payload.charm === val;
  if (key.startsWith('charm:')) return payload.charm === key.slice('charm:'.length);
  return false;
}

export function evaluateStargazerOrder(conditions: MissionCondition[], payload: StargazerWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateStargazerCondition(c, payload),
  }));
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  조건에 맞는 밤하늘 색조·별자리·그릇·구슬·리본·참을 고르고,
 *  별자리 선은 모두 이은 상태로, 초점은 목표 값에 맞춘 상태로 만든다.
 */
export function completeStargazerConditions(payload: StargazerWorkPayload, conditions: MissionCondition[]): StargazerWorkPayload {
  let tone = payload.tone;
  let constellation = payload.constellation;
  let vessel = payload.vessel;
  let bead = payload.bead;
  let ribbon = payload.ribbon;
  let charm = payload.charm;
  for (const c of conditions) {
    const key = c.key;
    const val = String(c.value);
    if (key === 'tone' && val in STARGAZER_TONE_BY_ID) tone = val as StargazerToneId;
    else if (key.startsWith('tone:') && key.slice(5) in STARGAZER_TONE_BY_ID) tone = key.slice(5) as StargazerToneId;
    else if (key === 'constellation' && val in STARGAZER_CONSTELLATION_BY_ID) constellation = val as StargazerConstellationId;
    else if (key.startsWith('constellation:') && key.slice(14) in STARGAZER_CONSTELLATION_BY_ID) constellation = key.slice(14) as StargazerConstellationId;
    else if (key === 'vessel' && val in STARGAZER_VESSEL_BY_ID) vessel = val as StargazerVesselId;
    else if (key.startsWith('vessel:') && key.slice(7) in STARGAZER_VESSEL_BY_ID) vessel = key.slice(7) as StargazerVesselId;
    else if (key === 'bead' && val in STARGAZER_BEAD_BY_ID) bead = val as StargazerBeadId;
    else if (key.startsWith('bead:') && key.slice(5) in STARGAZER_BEAD_BY_ID) bead = key.slice(5) as StargazerBeadId;
    else if (key === 'ribbon' && val in STARGAZER_RIBBON_BY_ID) ribbon = val as StargazerRibbonId;
    else if (key.startsWith('ribbon:') && key.slice(7) in STARGAZER_RIBBON_BY_ID) ribbon = key.slice(7) as StargazerRibbonId;
    else if (key === 'charm' && val in STARGAZER_CHARM_BY_ID) charm = val as StargazerCharmId;
    else if (key.startsWith('charm:') && key.slice(6) in STARGAZER_CHARM_BY_ID) charm = key.slice(6) as StargazerCharmId;
  }
  const def = STARGAZER_CONSTELLATION_BY_ID[constellation];
  const fullEdges = def.edges.map((_, i) => i);
  const sameConstellation = constellation === payload.constellation;
  // 별자리가 그대로면 이어 둔 선을 살리고, 빠진 선이 있으면 채운다
  const edges = sameConstellation ? Array.from(new Set([...payload.edges, ...fullEdges])).sort((a, b) => a - b) : fullEdges;
  return sanitizeStargazerPayload({
    kind: 'stargazer',
    tone,
    constellation,
    focus: focusTargetFor(constellation),
    clarity: 1,
    edges,
    vessel,
    bead,
    ribbon,
    charm,
  });
}

// ──────────────────────────────────────────────────────────
// 주문 템플릿 — 첫 주문 1건 + 보관함 13건
// ──────────────────────────────────────────────────────────
export interface StargazerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_STARGAZER_ORDER: StargazerOrderTemplate = {
  templateId: 'stargazer-first',
  title: '토끼 별자리 유리병',
  icon: '🌟',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'constellation', label: '토끼 별자리 찾기', icon: '🐰', value: 'rabbit', hint: '1단계에서 초점을 맞춰 토끼 별자리를 찾고, 2단계에서 별을 이어요' },
    { key: 'vessel', label: '별빛 유리병에 담기', icon: '🫙', value: 'jar', hint: '3단계에서 별빛 유리병을 골라요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const STARGAZER_ORDER_POOL: StargazerOrderTemplate[] = [
  {
    templateId: 'stargazer-jar-moon',
    title: '달 참을 단 별빛 유리병',
    icon: '🌙',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'vessel', label: '별빛 유리병 고르기', icon: '🫙', value: 'jar', hint: '3단계에서 별빛 유리병을 골라요' },
      { key: 'charm', label: '달 참 달기', icon: '🌙', value: 'moon', hint: '3단계에서 달 참을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'stargazer-swan-mobile',
    title: '백조 별자리 초승달 모빌',
    icon: '🦢',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'constellation', label: '백조 별자리 찾기', icon: '🦢', value: 'swan', hint: '1단계에서 초점을 맞춰 백조 별자리를 찾아요' },
      { key: 'vessel', label: '초승달 모빌 고르기', icon: '🌙', value: 'mobile', hint: '3단계에서 초승달 모빌을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-crown-lantern',
    title: '왕관 별자리 별 등불',
    icon: '👑',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'constellation', label: '왕관 별자리 찾기', icon: '👑', value: 'crown', hint: '1단계에서 초점을 맞춰 왕관 별자리를 찾아요' },
      { key: 'vessel', label: '별 등불 고르기', icon: '🏮', value: 'lantern', hint: '3단계에서 별 등불을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-whale-skybead',
    title: '고래 별자리와 하늘 구슬',
    icon: '🐋',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'constellation', label: '고래 별자리 찾기', icon: '🐋', value: 'whale', hint: '1단계에서 초점을 맞춰 고래 별자리를 찾아요' },
      { key: 'bead', label: '하늘 구슬 넣기', icon: '🔵', value: 'sky', hint: '3단계에서 하늘 구슬 색을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-bear-jar',
    title: '곰 별자리 유리병',
    icon: '🐻',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'constellation', label: '곰 별자리 찾기', icon: '🐻', value: 'bear', hint: '1단계에서 초점을 맞춰 곰 별자리를 찾아요' },
      { key: 'vessel', label: '별빛 유리병 고르기', icon: '🫙', value: 'jar', hint: '3단계에서 별빛 유리병을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-fox-mobile',
    title: '여우 별자리 초승달 모빌',
    icon: '🦊',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'constellation', label: '여우 별자리 찾기', icon: '🦊', value: 'fox', hint: '1단계에서 초점을 맞춰 여우 별자리를 찾아요' },
      { key: 'vessel', label: '초승달 모빌 고르기', icon: '🌙', value: 'mobile', hint: '3단계에서 초승달 모빌을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-pink-jar',
    title: '분홍 리본 별빛 유리병',
    icon: '🎀',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'ribbon', label: '분홍 리본 묶기', icon: '🎀', value: 'pink', hint: '3단계에서 분홍 리본을 골라요' },
      { key: 'vessel', label: '별빛 유리병 고르기', icon: '🫙', value: 'jar', hint: '3단계에서 별빛 유리병을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'stargazer-butter-lantern',
    title: '버터 리본 별 등불',
    icon: '🏮',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'ribbon', label: '버터 리본 묶기', icon: '🎀', value: 'butter', hint: '3단계에서 버터 리본을 골라요' },
      { key: 'vessel', label: '별 등불 고르기', icon: '🏮', value: 'lantern', hint: '3단계에서 별 등불을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'stargazer-comet-mobile',
    title: '혜성 참을 단 초승달 모빌',
    icon: '☄️',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'charm', label: '혜성 참 달기', icon: '☄️', value: 'comet', hint: '3단계에서 혜성 참을 골라요' },
      { key: 'vessel', label: '초승달 모빌 고르기', icon: '🌙', value: 'mobile', hint: '3단계에서 초승달 모빌을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-cloud-lantern',
    title: '구름 참을 단 별 등불',
    icon: '☁️',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'charm', label: '구름 참 달기', icon: '☁️', value: 'cloud', hint: '3단계에서 구름 참을 골라요' },
      { key: 'vessel', label: '별 등불 고르기', icon: '🏮', value: 'lantern', hint: '3단계에서 별 등불을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-violet-tone',
    title: '보랏빛 밤하늘 토끼 별자리',
    icon: '🌌',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'tone', label: '보랏빛 밤하늘 고르기', icon: '🌌', value: 'violet', hint: '1단계에서 보랏빛 밤하늘을 골라요' },
      { key: 'constellation', label: '토끼 별자리 찾기', icon: '🐰', value: 'rabbit', hint: '1단계에서 초점을 맞춰 토끼 별자리를 찾아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-teal-tone',
    title: '청록빛 밤하늘 고래 별자리',
    icon: '🌌',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'tone', label: '청록빛 밤하늘 고르기', icon: '🌌', value: 'teal', hint: '1단계에서 청록빛 밤하늘을 골라요' },
      { key: 'constellation', label: '고래 별자리 찾기', icon: '🐋', value: 'whale', hint: '1단계에서 초점을 맞춰 고래 별자리를 찾아요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'stargazer-gold-jar',
    title: '금빛 구슬이 든 별빛 유리병',
    icon: '✨',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'bead', label: '금빛 구슬 넣기', icon: '🟡', value: 'gold', hint: '3단계에서 금빛 구슬 색을 골라요' },
      { key: 'vessel', label: '별빛 유리병 고르기', icon: '🫙', value: 'jar', hint: '3단계에서 별빛 유리병을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'stargazer-star-charm-lantern',
    title: '별 참을 단 별 등불',
    icon: '⭐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'charm', label: '별 참 달기', icon: '⭐', value: 'star', hint: '3단계에서 별 참을 골라요' },
      { key: 'vessel', label: '별 등불 고르기', icon: '🏮', value: 'lantern', hint: '3단계에서 별 등불을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
];
