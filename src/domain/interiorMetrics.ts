/**
 * 실내 가구 스프라이트 배치 기하 — DOM·Pixi 없이 계산만 하는 순수 모듈.
 *
 * InteriorScene 의 itemMetrics 가 쓰던 계산을 그대로 옮기면서 두 가지를 바로잡았다.
 *  1) 회전해도 같은 기준 스케일: 기준 높이(targetH)를 회전한 칸(fp.w/fp.h)이 아니라
 *     아이템 원래 칸(item.size)으로 정한다. 90°/270° 는 칸 수만 바뀌고(2×1 → 1×2) 가구 크기는 그대로다.
 *  2) 발밑 접지 중심을 칸 정중앙 아래에: 스프라이트 밑변 가운데를 칸 영역의 가로 정중앙(cx)에서
 *     아래 경계선과 만나는 점에 둔다. 1×1 칸은 마름모 정중앙 바로 아래(앞 모서리 정점보다 9px 위),
 *     90°/270° 로 돌린 1×2 칸은 길게 기운 대각선 영역의 정중앙 아래에 발이 선다 —
 *     회전할 때마다 가구가 칸 밖으로 삐져나가 보이던 문제가 없어진다.
 */
import type { ItemDefinition } from './types';

export interface IsoGrid {
  ORIGIN_X: number;
  ORIGIN_Y: number;
  U_X: number;
  U_Y: number;
  V_X: number;
  V_Y: number;
}

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  bottom: number;
}

export function gridIsoPoint(g: IsoGrid, u: number, v: number): { x: number; y: number } {
  return {
    x: g.ORIGIN_X + u * g.U_X + v * g.V_X,
    y: g.ORIGIN_Y + u * g.U_Y + v * g.V_Y,
  };
}

export function gridRegionRect(g: IsoGrid, x: number, y: number, w: number, h: number): GridRect {
  const pts = [
    gridIsoPoint(g, x, y),
    gridIsoPoint(g, x + w, y),
    gridIsoPoint(g, x + w, y + h),
    gridIsoPoint(g, x, y + h),
  ];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return { x: left, y: top, w: right - left, h: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2, bottom };
}

/**
 * 칸 영역(평행사변형)의 가로 정중앙 x=cx 에서 아래 경계선과 만나는 y.
 * 마름모의 정중앙 바로 아래에 있는 발밑 접지점 — 1×1 칸이면 앞 모서리 정점보다 살짝 위,
 * 90°/270° 의 1×2 칸이면 길게 기운 대각선 영역의 아래 경계 중앙이다.
 */
export function gridLowerEdgeYAtCenterX(g: IsoGrid, x: number, y: number, w: number, h: number): number {
  const pts = [
    gridIsoPoint(g, x, y),
    gridIsoPoint(g, x + w, y),
    gridIsoPoint(g, x + w, y + h),
    gridIsoPoint(g, x, y + h),
  ];
  const rr = gridRegionRect(g, x, y, w, h);
  let best = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const lo = Math.min(a.x, b.x);
    const hi = Math.max(a.x, b.x);
    if (rr.cx < lo - 1e-6 || rr.cx > hi + 1e-6) continue;
    let yy: number;
    if (Math.abs(b.x - a.x) < 1e-9) yy = Math.max(a.y, b.y);
    else {
      const t = (rr.cx - a.x) / (b.x - a.x);
      yy = a.y + (b.y - a.y) * t;
    }
    if (yy > best) best = yy;
  }
  return Number.isFinite(best) ? best : rr.bottom;
}

export interface FloorSpriteMetrics {
  cx: number;
  bottom: number;
  w: number;
  h: number;
  rr: GridRect;
}

/**
 * 바닥에 서는(러그 제외) 가구·소품의 스프라이트 상자.
 *  - aspect = 그림 캔버스의 가로/세로 비
 *  - fp      = footprintOf(item, x, y, rotation) 결과 (회전 시 바뀌는 실제 칸 크기)
 *  - 기준 높이 targetH = 118 + (원래 가로칸-1)×15 + (원래 세로칸-1)×20 — 회전과 무관하게 고정
 *  - 가로 한계 maxW = 원래(0°) 칸 투영 폭 × 1.02 — 90°/270° 의 1×2 칸은 투영이 길고 좁은
 *    대각선이라, 넓은 가구 그림이 칸 밖으로 삐져나가지 않게 원래 칸 폭을 넘지 않는다
 *  - 밑변(bottom) = 칸 정중앙 아래 경계점 + 4px (발밑 여유)
 */
export function floorSpriteMetrics(
  g: IsoGrid,
  item: Pick<ItemDefinition, 'size'>,
  x: number,
  y: number,
  fp: { w: number; h: number },
  aspect: number,
): FloorSpriteMetrics {
  const rr = gridRegionRect(g, x, y, fp.w, fp.h);
  const base = gridRegionRect(g, 0, 0, item.size.w, item.size.h);
  const targetH = 118 + (item.size.w - 1) * 15 + (item.size.h - 1) * 20;
  const maxW = base.w * 1.02;
  let h = targetH;
  let w = h * aspect;
  if (w > maxW) {
    w = maxW;
    h = w / aspect;
  }
  const groundY = gridLowerEdgeYAtCenterX(g, x, y, fp.w, fp.h);
  return { cx: rr.cx, bottom: groundY + 4, w, h, rr };
}
