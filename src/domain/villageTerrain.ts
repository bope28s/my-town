import { PLOT_LAYOUT, VILLAGE_H, VILLAGE_W } from '../data/npc';
import { VILLAGE_PLOT_IDS } from '../data/jobs';
import { HOME_ANCHOR, HOME_BLOCK } from '../data/home';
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
  // 라운드13 2단계(안 B) — 새 배경(3040×1900)의 푸른 물줄기 실측 중심선 (위 y=-300 → 아래 y=1600)
  // 다리 밑(505~695) 구간은 나무다리에 가려 물이 안 보이므로 다리 서쪽 입구(~2135,500)와 동쪽 출구(~2085,650)를 잇는다
  { x: 2453, y: -300, r: 24 },
  { x: 2473, y: -250, r: 36 },
  { x: 2387, y: -200, r: 32 },
  { x: 2325, y: -150, r: 50 },
  { x: 2396, y: -100, r: 34 },
  { x: 2493, y: -50, r: 42 },
  { x: 2524, y: 0, r: 54 },
  { x: 2468, y: 50, r: 48 },
  { x: 2434, y: 100, r: 53 },
  { x: 2395, y: 150, r: 45 },
  { x: 2314, y: 200, r: 58 },
  { x: 2217, y: 250, r: 57 },
  { x: 2138, y: 300, r: 56 },
  { x: 2106, y: 350, r: 45 },
  { x: 2114, y: 400, r: 41 },
  { x: 2153, y: 450, r: 53 },
  { x: 2135, y: 500, r: 48 },
  { x: 2115, y: 550, r: 42 },
  { x: 2095, y: 600, r: 36 },
  { x: 2085, y: 650, r: 34 },
  { x: 2096, y: 700, r: 57 },
  { x: 2112, y: 750, r: 40 },
  { x: 2152, y: 800, r: 44 },
  { x: 2190, y: 850, r: 41 },
  { x: 2233, y: 900, r: 45 },
  { x: 2242, y: 950, r: 40 },
  { x: 2212, y: 1000, r: 55 },
  { x: 2144, y: 1050, r: 43 },
  { x: 2129, y: 1100, r: 52 },
  { x: 2140, y: 1150, r: 39 },
  { x: 2145, y: 1200, r: 65 },
  { x: 2195, y: 1250, r: 69 },
  { x: 2245, y: 1300, r: 60 },
  { x: 2277, y: 1350, r: 66 },
  { x: 2304, y: 1400, r: 65 },
  { x: 2339, y: 1450, r: 46 },
  { x: 2373, y: 1500, r: 75 },
  { x: 2427, y: 1550, r: 84 },
  { x: 2480, y: 1600, r: 96 },
];

/** 나무다리 상자 — 새 배경의 아치형 나무다리(월드 x 1985~2325 · y 505~695) 안은 걸을 수 있고,
 *  강 건너편(동쪽 마당 p4·p8·p10)은 이 다리를 경유한다 */
export const BRIDGE_RECT = { x0: 1985, x1: 2325, y0: 505, y1: 695 } as const;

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
  kind: 'shop' | 'plot' | 'scenery' | 'fence' | 'home';
}

/**
 * 배경 그림에 그려진 나무 울타리 구간 — 월드 좌표(px).
 * 라운드13 2단계(안 B): 새 배경은 들쑥날쑥한 울타리를 모두 없애고 10개 부지 모두 같은 둥근 잔디 마당 +
 * 돌길/디딤돌로 통일했으므로 막을 울타리가 없다(빈 목록). kind 'fence' 타입은 호환용으로 남겨 둔다.
 */
export const FENCE_RECTS: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];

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
  for (const f of FENCE_RECTS) {
    out.push({ x0: f.x0, x1: f.x1, y0: f.y0, y1: f.y1, kind: 'fence' });
  }
  // v2.4 — 주인공의 집(광장 남동쪽, D1 A안). 문 앞(HOME_DOOR)은 이 상자 아래라 걸을 수 있다.
  out.push({
    x0: HOME_ANCHOR.x - HOME_BLOCK.halfW,
    x1: HOME_ANCHOR.x + HOME_BLOCK.halfW,
    y0: HOME_ANCHOR.y - HOME_BLOCK.top,
    y1: HOME_ANCHOR.y + HOME_BLOCK.foot,
    kind: 'home',
  });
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
  if (!rect) {
    // 직선이 물·지도 밖에 막혔다 — 모서리 우회 대상이 없어도(신규 직업 ① 별지기: 다리 동쪽 → 울타리 너머 북동쪽 천문대 문 앞)
    // 격자 A* 우회로가 있으면 그 길로 돌아간다
    if (depth === 0) {
      const grid = gridRoute(a, b, obstacles);
      if (grid) return grid;
    }
    return null;
  }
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
  // 모서리 우회로를 못 찾았을 때(울타리 여러 칸이 이어져 갈 곳을 막은 경우 등) — 작은 견직선 목록에서 A*로 돌아간다
  if (depth === 0) {
    const grid = gridRoute(a, b, obstacles);
    if (grid) return grid;
  }
  return null;
}

/**
 * (라운드12) 견직선 목록 방식이 실패할 때를 위한 단계식 A* 우회로.
 * a·b를 감싸는 영역만 22px 칸으로 나눠 걸을 수 있는 칸만 목8방향으로 이어 보고,
 * 찾은 길은 시야(line-of-sight) 정리로 짧게 축약한다.
 */
function gridRoute(a: TerrainPoint, b: TerrainPoint, obstacles: ObstacleRect[]): TerrainPoint[] | null {
  const STEP = 22;
  const margin = 140;
  const minX = Math.max(WALK_BOUNDS.minX, Math.min(a.x, b.x) - margin);
  const maxX = Math.min(WALK_BOUNDS.maxX, Math.max(a.x, b.x) + margin);
  const minY = Math.max(WALK_BOUNDS.minY, Math.min(a.y, b.y) - margin);
  const maxY = Math.min(WALK_BOUNDS.maxY, Math.max(a.y, b.y) + margin);
  const cols = Math.floor((maxX - minX) / STEP) + 1;
  const rows = Math.floor((maxY - minY) / STEP) + 1;
  if (cols < 2 || rows < 2 || cols * rows > 9000) return null;
  const idx = (c: number, r: number) => r * cols + c;
  const px = (c: number) => minX + c * STEP;
  const py = (r: number) => minY + r * STEP;
  const walk = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isWalkablePoint(px(c), py(r), obstacles)) walk[idx(c, r)] = 1;
    }
  }
  const nearestCell = (p: TerrainPoint): [number, number] | null => {
    const c0 = clamp(Math.round((p.x - minX) / STEP), 0, cols - 1);
    const r0 = clamp(Math.round((p.y - minY) / STEP), 0, rows - 1);
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let r = Math.max(0, r0 - 2); r <= Math.min(rows - 1, r0 + 2); r++) {
      for (let c = Math.max(0, c0 - 2); c <= Math.min(cols - 1, c0 + 2); c++) {
        if (!walk[idx(c, r)]) continue;
        const d = Math.hypot(px(c) - p.x, py(r) - p.y);
        if (d < bestD) {
          bestD = d;
          best = [c, r];
        }
      }
    }
    return best;
  };
  const start = nearestCell(a);
  const goal = nearestCell(b);
  if (!start || !goal) return null;
  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const came = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const heap: Array<{ i: number; f: number }> = [];
  const push = (i: number, f: number) => {
    heap.push({ i, f });
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p].f <= heap[k].f) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const si = idx(start[0], start[1]);
  const gi = idx(goal[0], goal[1]);
  gScore[si] = 0;
  push(si, 0);
  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ] as const;
  let found = false;
  let guard = 0;
  while (heap.length && guard++ < 12000) {
    const cur = pop();
    if (closed[cur.i]) continue;
    closed[cur.i] = 1;
    if (cur.i === gi) {
      found = true;
      break;
    }
    const cc = cur.i % cols;
    const cr = Math.floor(cur.i / cols);
    for (const [dc, dr, w] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const ni = idx(nc, nr);
      if (!walk[ni] || closed[ni]) continue;
      // 대각선은 양冽 모통가 막혔으면 건너지 않는다
      if (dc !== 0 && dr !== 0 && (!walk[idx(cc + dc, cr)] || !walk[idx(cc, cr + dr)])) continue;
      const ng = gScore[cur.i] + w;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        came[ni] = cur.i;
        push(ni, ng + Math.hypot(nc - goal[0], nr - goal[1]));
      }
    }
  }
  if (!found) return null;
  const cells: TerrainPoint[] = [];
  for (let i = gi; i !== -1; i = came[i]) cells.push({ x: px(i % cols), y: py(Math.floor(i / cols)) });
  cells.reverse();
  // a → (칸 목록) → b 로 이어 두고, 보이는 점까지만 남기는 시야 정리
  const raw: TerrainPoint[] = [a, ...cells, b];
  const out: TerrainPoint[] = [];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && !segmentClear(raw[i], raw[j], obstacles)) j--;
    out.push(raw[j]);
    i = j;
  }
  return out;
}

/** from → to 로 갈 수 있는 경로(웨이포인트). 직선이 막히면 나무다리·장애물 우회를 시도한다. 없으면 null */
export function routeBetween(from: TerrainPoint, to: TerrainPoint, obstacles: ObstacleRect[]): TerrainPoint[] | null {
  // 1) 같은 쪽 직접 경로(장애물은 모서리로 우회)
  if (streamSideOf(from.x, from.y) === streamSideOf(to.x, to.y)) {
    const leg = legWithDetour(from, to, obstacles);
    if (leg) return leg;
  }
  // 2) 나무다리 경유 — 서쪽 끝/동쪽 끝을 차례로 지난다
  //    (라운드13 2단계: 다리 입구까지 가는 길이 가게·풍경에 막히면 모서리·격자 우회로로 다리 입구까지 간다)
  if (!isWalkablePoint(to.x, to.y, obstacles)) return null;
  for (const [entry, exit] of [
    [BRIDGE_WEST, BRIDGE_EAST],
    [BRIDGE_EAST, BRIDGE_WEST],
  ] as Array<[TerrainPoint, TerrainPoint]>) {
    if (!segmentClear(entry, exit, obstacles)) continue;
    let toEntry: TerrainPoint[] | null;
    if (segmentClear(from, entry, obstacles)) {
      toEntry = [{ x: entry.x, y: entry.y }];
    } else {
      // 다리 입구까지 직선이 막혔다 — 같은 쪽 땅에서 장애물을 돌아 입구로 간다
      toEntry = legWithDetour(from, entry, obstacles);
    }
    if (!toEntry) continue;
    const leg = legWithDetour(exit, to, obstacles);
    if (leg) return [...toEntry, { x: exit.x, y: exit.y }, ...leg];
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
      // 라운드13 2단계: 물가에 멈출 때 두 발(WATER_FOOT_MARGIN)이 모두 물 밖인 자리만 고른다
      if (isWalkablePoint(x, y, obstacles) && feetDryAt(x, y)) out.push({ x, y });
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
