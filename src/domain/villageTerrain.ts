import { PLOT_LAYOUT, VILLAGE_H, VILLAGE_W } from '../data/npc';
import { VILLAGE_PLOT_IDS } from '../data/jobs';
import type { Building } from './types';
import { growthObstaclesFor } from './villageGrowth';

/**
 * 마을 지도 지형 판정 — 주인공이 개울(시냇물) 위나 건물 안을 걸어가지 않도록
 * "걸을 수 있는 땅"을 계산한다. (라운드8 P2-7)
 *
 * - 시냇물: village-bg.jpg(3040×1900, 위 300px 는 지도 위 여유)에서 푸른기 있는 물줄기를 추출해
 *   중심선 좌표 + 반지름으로 단순화했다. 반지름은 물가를 조금 넉넉하게 잡아 발이 물에 안 닿게 한다.
 * - 나무다리: 시냇물 위를 가로지르는 다리 상자 안은 걸을 수 있고, 강 건너편을 누르면 다리를 경유한다.
 * - 건물(가게)·빈터 표지판: 밟고 지나가지 않도록 장애물 상자로 둔다.
 * - 그 밖의 길·광장·빈 땅(초원)은 걸을 수 있다.
 */

export interface TerrainPoint {
  x: number;
  y: number;
}

/** 월드 좌표(px)로 적은 시냇물 중심선 — 위(개울 시작)에서 아래로 흐른다. r = 물 반지름 */
export const STREAM_POINTS: Array<TerrainPoint & { r: number }> = [
  { x: 2170, y: -300, r: 28 },
  { x: 2286, y: -220, r: 44 },
  { x: 2352, y: -180, r: 48 },
  { x: 2415, y: -140, r: 52 },
  { x: 2443, y: -100, r: 56 },
  { x: 2473, y: -60, r: 58 },
  { x: 2495, y: -10, r: 64 },
  { x: 2480, y: 50, r: 60 },
  { x: 2441, y: 100, r: 56 },
  { x: 2413, y: 140, r: 52 },
  { x: 2352, y: 180, r: 48 },
  { x: 2286, y: 220, r: 46 },
  { x: 2193, y: 260, r: 42 },
  { x: 2143, y: 300, r: 40 },
  { x: 2125, y: 350, r: 42 },
  { x: 2115, y: 400, r: 50 },
  { x: 2120, y: 460, r: 54 },
  { x: 2110, y: 500, r: 54 },
  { x: 2080, y: 545, r: 56 },
  { x: 2010, y: 580, r: 62 },
  { x: 1920, y: 610, r: 70 },
  { x: 1840, y: 650, r: 68 },
  { x: 1790, y: 700, r: 60 },
  { x: 1750, y: 760, r: 54 },
  { x: 1710, y: 820, r: 56 },
  { x: 1700, y: 870, r: 56 },
  { x: 1710, y: 920, r: 52 },
  { x: 1720, y: 980, r: 46 },
  { x: 1750, y: 1030, r: 46 },
  { x: 1790, y: 1065, r: 48 },
  { x: 1860, y: 1105, r: 46 },
  { x: 1950, y: 1145, r: 44 },
  { x: 2040, y: 1180, r: 60 },
  { x: 2140, y: 1220, r: 58 },
  { x: 2195, y: 1260, r: 60 },
  { x: 2250, y: 1300, r: 46 },
  { x: 2280, y: 1340, r: 42 },
  { x: 2300, y: 1380, r: 46 },
  { x: 2315, y: 1420, r: 56 },
  { x: 2345, y: 1460, r: 44 },
  { x: 2370, y: 1500, r: 44 },
  { x: 2415, y: 1540, r: 64 },
  { x: 2450, y: 1580, r: 54 },
  { x: 2495, y: 1620, r: 52 },
  // 라운드11: 오른쪽 확장 띠(2720~3040)의 거울 반전된 시냇물(오른쪽 아래 모서리) — 물 위를 걷지 않게 함께 표시
  { x: 3050, y: 1500, r: 44 },
  { x: 3025, y: 1540, r: 64 },
  { x: 2990, y: 1580, r: 54 },
  { x: 2945, y: 1620, r: 52 },
];

/** 나무다리 상자 — 이 안에서는 시냇물 위를 걸을 수 있고, 강 건너편은 이 다리를 경유한다 */
export const BRIDGE_RECT = { x0: 1530, x1: 1885, y0: 688, y1: 868 } as const;

/** 걸을 수 있는 지도 범위(지도 배경 밖·하늘 너머로는 걷지 않는다) */
export const WALK_BOUNDS = { minX: 24, maxX: VILLAGE_W - 24, minY: 24, maxY: VILLAGE_H - 24 } as const;

/** 가게 건물 장애물 — 실제 그림(±144, 지붕 −282 ~ 바닥 +14)보다 발이 살짝 걸치지 않게 여유를 준다 */
const SHOP_BLOCK = { halfW: 138, top: 268, foot: 22 } as const;
/** 빈터 표지판 장애물 — 표지판 그림만 막고 그 주변 풀밭은 걸을 수 있다 */
const PLOT_BLOCK = { halfW: 62, top: 136, bottom: 8 } as const;

export interface ObstacleRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  kind: 'shop' | 'plot' | 'scenery';
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** 현재 마을의 건물·빈터 표지판·성장 풍경(분수·무대·노점) 장애물 상자 목록.
 *  growthLevel(기본 1)에 열린 큰 풍경까지 포함해 주인공이 분수대·무대를 뚫고 지나가지 않는다. */
export function buildObstacles(buildings: Building[], growthLevel = 1): ObstacleRect[] {
  const out: ObstacleRect[] = [];
  const builtPlots = new Set(buildings.map((b) => b.plotId));
  for (const b of buildings) {
    const def = PLOT_LAYOUT[b.plotId];
    if (!def) continue;
    out.push({ x0: def.x - SHOP_BLOCK.halfW, x1: def.x + SHOP_BLOCK.halfW, y0: def.y - SHOP_BLOCK.top, y1: def.y + SHOP_BLOCK.foot, kind: 'shop' });
  }
  for (const pid of VILLAGE_PLOT_IDS) {
    if (builtPlots.has(pid)) continue;
    const def = PLOT_LAYOUT[pid];
    if (!def) continue;
    out.push({ x0: def.x - PLOT_BLOCK.halfW, x1: def.x + PLOT_BLOCK.halfW, y0: def.y - PLOT_BLOCK.top, y1: def.y - PLOT_BLOCK.bottom, kind: 'plot' });
  }
  for (const g of growthObstaclesFor(growthLevel)) {
    out.push({ x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1, kind: 'scenery' });
  }
  return out;
}

export function isOnBridge(x: number, y: number): boolean {
  return x >= BRIDGE_RECT.x0 && x <= BRIDGE_RECT.x1 && y >= BRIDGE_RECT.y0 && y <= BRIDGE_RECT.y1;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): { d: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { d: Math.hypot(px - cx, py - cy), t };
}

/**
 * 라운드9: 주인공 발 너비(반폭) — 물 경계에 발이 살짝 걸치지 않도록 물 반지름에 이만큼 더해 판정한다.
 * (QA: 740×360 꽃집 아래 다리 옆 물가 월드 (1337, 969)에서 발이 물 위에 겹쳐 보임)
 */
export const WATER_FOOT_MARGIN = 16;

/** 이 지점이 시냇물(개울) 안인지 — 나무다리 위는 제외. 발 너비(WATER_FOOT_MARGIN)를 반영해 물가에 두 발이 닿지 않는다 */
export function isWaterAt(x: number, y: number): boolean {
  if (isOnBridge(x, y)) return false;
  for (let i = 0; i < STREAM_POINTS.length - 1; i++) {
    const a = STREAM_POINTS[i];
    const b = STREAM_POINTS[i + 1];
    // 빠른 배제: 이 구간의 y 범위보다 멀리 있으면 건너뛴다
    if (y < Math.min(a.y, b.y) - 90 || y > Math.max(a.y, b.y) + 90) continue;
    const { d, t } = distToSegment(x, y, a.x, a.y, b.x, b.y);
    const r = a.r + (b.r - a.r) * t + WATER_FOOT_MARGIN;
    if (d < r) return true;
  }
  return false;
}

/** 두 발(발 너비 WATER_FOOT_MARGIN)이 모두 물 밖 땅에 놓이는지 — 물가 정지 판정용 */
export function feetDryAt(x: number, y: number): boolean {
  return !isWaterAt(x, y) && !isWaterAt(x - WATER_FOOT_MARGIN * 0.6, y) && !isWaterAt(x + WATER_FOOT_MARGIN * 0.6, y);
}

/** 시냇물 중심선의 x 좌표(같은 y 높이에서) — 어느 쪽 물가인지 판정할 때 쓴다 */
export function streamCenterXAt(y: number): number {
  const pts = STREAM_POINTS;
  if (y <= pts[0].y) return pts[0].x;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = (y - a.y) / Math.max(1e-6, b.y - a.y);
      return a.x + (b.x - a.x) * t;
    }
  }
  return pts[pts.length - 1].x;
}

/** 시냇물의 어느 쪽인지: -1 = 서쪽(광장 쪽), +1 = 동쪽(다리 건너 목장 쪽) */
export function streamSideOf(x: number, y: number): -1 | 1 {
  return x < streamCenterXAt(y) ? -1 : 1;
}

export function inBounds(x: number, y: number): boolean {
  return x >= WALK_BOUNDS.minX && x <= WALK_BOUNDS.maxX && y >= WALK_BOUNDS.minY && y <= WALK_BOUNDS.maxY;
}

export function inObstacle(x: number, y: number, obstacles: ObstacleRect[]): boolean {
  for (const o of obstacles) {
    if (x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1) return true;
  }
  return false;
}

/** 이 지점에 발을 딛고 설 수 있는지(지도 안 · 시냇물 아님 · 건물/표지판 아님) */
export function isWalkablePoint(x: number, y: number, obstacles: ObstacleRect[]): boolean {
  return inBounds(x, y) && !isWaterAt(x, y) && !inObstacle(x, y, obstacles);
}

/** 두 지점 사이를 직선으로 걸어도 되는지(물·장애물·지도 밖을 지나지 않는지) — 10px 간격으로 촘촘히 본다 */
export function segmentClear(a: TerrainPoint, b: TerrainPoint, obstacles: ObstacleRect[]): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / 10));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (!isWalkablePoint(x, y, obstacles)) return false;
  }
  return true;
}

const BRIDGE_MID_Y = (BRIDGE_RECT.y0 + BRIDGE_RECT.y1) / 2;
const BRIDGE_WEST: TerrainPoint = { x: BRIDGE_RECT.x0 + 26, y: BRIDGE_MID_Y };
const BRIDGE_EAST: TerrainPoint = { x: BRIDGE_RECT.x1 - 26, y: BRIDGE_MID_Y };

/** a→b 직선 처음에 막히는 장애물 상자(물·지도 밖이 막으면 null) */
function firstBlockedObstacle(a: TerrainPoint, b: TerrainPoint, obstacles: ObstacleRect[]): ObstacleRect | null {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / 10));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (!inBounds(x, y) || isWaterAt(x, y)) return null;
    if (inObstacle(x, y, obstacles)) {
      for (const o of obstacles) {
        if (x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1) return o;
      }
    }
  }
  return null;
}

/**
 * 직선 구간(a→b). 직선이 장애물(가게·표지판·성장 풍경)에 가로막히면 그 상자 모서리를 빙 돌아가는
 * 꺾임점을 끼워 본다. 모서리 하나로 안 뚫리면(광장 분수 + 부티크처럼 장애물 둘이 연달아 막으면)
 * 모서리에서 한 번 더 우회를 시도한다(라운드10 보정). 물이나 지도 밖이 막으면 null(다른 경로가 필요).
 */
function legWithDetour(a: TerrainPoint, b: TerrainPoint, obstacles: ObstacleRect[], depth = 0): TerrainPoint[] | null {
  if (isWalkablePoint(b.x, b.y, obstacles) && segmentClear(a, b, obstacles)) return [{ x: b.x, y: b.y }];
  const rect = firstBlockedObstacle(a, b, obstacles);
  if (!rect) return null;
  const pad = 20;
  const corners: TerrainPoint[] = [
    { x: rect.x0 - pad, y: rect.y0 - pad },
    { x: rect.x1 + pad, y: rect.y0 - pad },
    { x: rect.x0 - pad, y: rect.y1 + pad },
    { x: rect.x1 + pad, y: rect.y1 + pad },
  ]
    .map((c) => ({ x: clamp(c.x, WALK_BOUNDS.minX, WALK_BOUNDS.maxX), y: clamp(c.y, WALK_BOUNDS.minY, WALK_BOUNDS.maxY) }))
    .filter((c) => isWalkablePoint(c.x, c.y, obstacles))
    .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) + Math.hypot(p.x - b.x, p.y - b.y) - (Math.hypot(q.x - a.x, q.y - a.y) + Math.hypot(q.x - b.x, q.y - b.y)));
  for (const c of corners) {
    if (Math.hypot(c.x - a.x, c.y - a.y) < 4) continue;
    if (!segmentClear(a, c, obstacles)) continue;
    if (segmentClear(c, b, obstacles)) return [{ x: c.x, y: c.y }, { x: b.x, y: b.y }];
    if (depth < 2) {
      const rest = legWithDetour(c, b, obstacles, depth + 1);
      if (rest) return [{ x: c.x, y: c.y }, ...rest];
    }
  }
  return null;
}

/** from → to 로 갈 수 있는 경로(웨이포인트). 직선이 막히면 나무다리·장애물 우회를 시도한다. 없으면 null */
export function routeBetween(from: TerrainPoint, to: TerrainPoint, obstacles: ObstacleRect[]): TerrainPoint[] | null {
  // 1) 같은 쪽 직접 경로(장애물은 모서리로 우회)
  if (streamSideOf(from.x, from.y) === streamSideOf(to.x, to.y)) {
    const leg = legWithDetour(from, to, obstacles);
    if (leg) return leg;
  }
  // 2) 나무다리 경유 — 서쪽 끝/동쪽 끝을 차례로 지난다
  if (!isWalkablePoint(to.x, to.y, obstacles)) return null;
  for (const [entry, exit] of [
    [BRIDGE_WEST, BRIDGE_EAST],
    [BRIDGE_EAST, BRIDGE_WEST],
  ] as Array<[TerrainPoint, TerrainPoint]>) {
    if (!segmentClear(from, entry, obstacles)) continue;
    if (!segmentClear(entry, exit, obstacles)) continue;
    const leg = legWithDetour(exit, to, obstacles);
    if (leg) return [{ x: entry.x, y: entry.y }, { x: exit.x, y: exit.y }, ...leg];
  }
  return null;
}

/** 목표 주변에서 걸을 수 있는 지점을 가까운 순으로 모은다 */
function walkableCandidatesNear(tx: number, ty: number, obstacles: ObstacleRect[], maxRadius: number): TerrainPoint[] {
  const out: TerrainPoint[] = [];
  for (let r = 0; r <= maxRadius; r += 14) {
    const count = r === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * r) / 26));
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2;
      const x = clamp(tx + Math.cos(ang) * r, WALK_BOUNDS.minX, WALK_BOUNDS.maxX);
      const y = clamp(ty + Math.sin(ang) * r, WALK_BOUNDS.minY, WALK_BOUNDS.maxY);
      if (isWalkablePoint(x, y, obstacles)) out.push({ x, y });
    }
    if (out.length >= 24) break;
  }
  return out;
}

/** from 에서 to 방향으로 걷다가 막히기 직전까지의 지점 — 장애물·물에 발을 들이지 않는 최대 지점 */
function clampAlongRay(from: TerrainPoint, to: TerrainPoint, obstacles: ObstacleRect[]): TerrainPoint | null {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 6) return null;
  const steps = Math.max(1, Math.ceil(dist / 8));
  let last: TerrainPoint | null = null;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    if (!isWalkablePoint(x, y, obstacles)) break;
    last = { x, y };
  }
  if (!last) return null;
  if (Math.hypot(last.x - from.x, last.y - from.y) < 8) return null;
  return last;
}

export interface WalkPlan {
  /** from 다음에 차례로 걸어갈 좌표들(마지막이 최종 목표) */
  path: TerrainPoint[];
  /** 사용자가 누른 지점에서 실제로 멈출 지점까지 얼마나 옮겨졌는지(px) — 0이면 그대로 도착 */
  adjusted: number;
}

/**
 * 마을에서 주인공을 from → target 으로 걷게 할 경로를 만든다.
 * - 목표가 물/건물 안이면 걸을 수 있는 가장 가까운 땅으로 옮기고,
 * - 직선 경로가 시냇물로 막히면 나무다리를 경유하며,
 * - 건물에 가로막히면 막히기 직전(이동 가능 지점)까지만 걷는다.
 */
export function planWalk(from: TerrainPoint, target: TerrainPoint, obstacles: ObstacleRect[]): WalkPlan {
  const to = { x: clamp(target.x, WALK_BOUNDS.minX, WALK_BOUNDS.maxX), y: clamp(target.y, WALK_BOUNDS.minY, WALK_BOUNDS.maxY) };
  const adjusted = Math.hypot(to.x - target.x, to.y - target.y);

  // 1) 목표가 걸을 수 있는 땅이면: 직선 또는 다리 경유
  if (isWalkablePoint(to.x, to.y, obstacles)) {
    const direct = routeBetween(from, to, obstacles);
    if (direct) return { path: direct, adjusted };
    // 직선도 다리 경유도 막혔다(건물이 사이에 있음) → 막히기 직전까지
    const ray = clampAlongRay(from, to, obstacles);
    return { path: ray ? [ray] : [], adjusted: adjusted + (ray ? Math.hypot(to.x - ray.x, to.y - ray.y) : 0) };
  }

  // 2) 목표가 물/장애물 안 — 같은 쪽 물가의 걸을 수 있는 땅을 먼저 찾고, 없으면 다리 건너편까지 본다
  const fromSide = streamSideOf(from.x, from.y);
  const cands = walkableCandidatesNear(to.x, to.y, obstacles, 480);
  let crossFallback: WalkPlan | null = null;
  for (const c of cands) {
    const side = streamSideOf(c.x, c.y);
    const dist = Math.hypot(c.x - target.x, c.y - target.y);
    if (side === fromSide) {
      if (segmentClear(from, c, obstacles)) return { path: [{ x: c.x, y: c.y }], adjusted: dist };
      continue; // 같은 쪽이지만 건물에 가려 바로 못 감 — 더 가까운 후보를 계속 본다
    }
    if (!crossFallback) {
      const r = routeBetween(from, c, obstacles);
      if (r) crossFallback = { path: r, adjusted: dist };
    }
  }
  if (crossFallback) return crossFallback;
  // 3) 갈 수 있는 땅이 없다 → 막히기 직전까지
  const ray = clampAlongRay(from, to, obstacles);
  return { path: ray ? [ray] : [], adjusted: adjusted + (ray ? Math.hypot(to.x - ray.x, to.y - ray.y) : 0) };
}
