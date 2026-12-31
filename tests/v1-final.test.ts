import { describe, expect, it } from 'vitest';
import {
  PLOT_LAYOUT,
  PLAYER_HOME,
  PLAZA,
  PLAZA_WALK,
  TOTO_PATH,
  VILLAGE_BG_TOP,
  VILLAGE_H,
  VILLAGE_W,
} from '../src/data/npc';
import { VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { SHOP_FOOTPRINT, PLOT_FOOTPRINT } from '../src/render/village';
import {
  BRIDGE_RECT,
  FENCE_RECTS,
  STREAM_POINTS,
  buildObstacles,
  isWalkablePoint,
  isWaterAt,
  planWalk,
  type ObstacleRect,
} from '../src/domain/villageTerrain';
import { GROWTH_SCENERY } from '../src/domain/villageGrowth';
import type { Building } from '../src/domain/types';

/**
 * 라운드13 2단계(안 B) — 10개 부지 맞춤 최종 마을 배경 + 주인공 이동 동선 전면 재설계 검증.
 * 새 배경(3040×1900) 픽셀에서 실측한 PLOT_LAYOUT · STREAM_POINTS · BRIDGE_RECT 기준.
 */

function allBuilt(): Building[] {
  return [...VILLAGE_PLOT_IDS].map(
    (pid) =>
      ({
        id: `b-${pid}`,
        villageId: 'v',
        jobId: 'baker',
        plotId: pid,
        expansionTier: 1,
        facade: { wallColor: '#fff', roofColor: '#fff', signText: 'x', awningColor: '#fff' },
        interiorLayout: { wallpaper: 'wp_cream', floor: 'fl_wood', roomW: 10, roomH: 10 },
        savedPresets: [],
      }) as unknown as Building,
  );
}

/** 게임의 doorFrontOf(VillageScene)와 같은 후보 순서 */
function doorFrontOf(pid: string, obstacles: ObstacleRect[]): { x: number; y: number } {
  const d = PLOT_LAYOUT[pid];
  const cands: Array<[number, number]> = [
    [d.x, d.y + 42],
    [d.x - 26, d.y + 46],
    [d.x + 26, d.y + 46],
    [d.x, d.y + 60],
    [d.x - 56, d.y + 46],
    [d.x + 56, d.y + 46],
  ];
  for (const [cx, cy] of cands) if (isWalkablePoint(cx, cy, obstacles)) return { x: cx, y: cy };
  return { x: d.x, y: d.y + 42 };
}

/** 경로의 모든 구간을 8px 간격으로 샘플링해 걸을 수 없는 땅(개울·건물·장식)을 지나지 않는지 확인 */
function assertPathWalkable(from: { x: number; y: number }, path: Array<{ x: number; y: number }>, obstacles: ObstacleRect[], label: string) {
  let prev = from;
  for (const pt of path) {
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    const steps = Math.max(1, Math.ceil(dist / 8));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = prev.x + (pt.x - prev.x) * t;
      const y = prev.y + (pt.y - prev.y) * t;
      if (!isWalkablePoint(x, y, obstacles)) {
        throw new Error(`${label}: 막힌 지점 (${x.toFixed(0)},${y.toFixed(0)})`);
      }
    }
    prev = pt;
  }
}

describe('라운드13 2단계(안 B) — 최종 마을 배치 · 지형 · 동선', () => {
  it('배경은 3040×1900 규격이고 울타리 없이 10개 부지를 모두 같은 잔디 마당으로 둔다', () => {
    expect(VILLAGE_W).toBe(3040);
    expect(VILLAGE_H).toBe(1600);
    expect(VILLAGE_BG_TOP).toBe(300);
  });

  it('부지 p1~p10 은 지도·위 여유 안에 들어오고 서로 겹치지 않는다 (|dx| ≥ 292 또는 |dy| ≥ 360)', () => {
    const ids = [...VILLAGE_PLOT_IDS];
    expect(Object.keys(PLOT_LAYOUT).sort()).toEqual([...ids].sort());
    for (const pid of ids) {
      const d = PLOT_LAYOUT[pid];
      expect(d.x - SHOP_FOOTPRINT.HALF_W, pid).toBeGreaterThanOrEqual(0);
      expect(d.x + SHOP_FOOTPRINT.HALF_W, pid).toBeLessThanOrEqual(VILLAGE_W);
      expect(d.y - SHOP_FOOTPRINT.ROOF_TOP, pid).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
      expect(d.y + SHOP_FOOTPRINT.FOOT, pid).toBeLessThanOrEqual(VILLAGE_H);
    }
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = PLOT_LAYOUT[ids[i]];
        const b = PLOT_LAYOUT[ids[j]];
        const overlapping = Math.abs(a.x - b.x) < 292 && Math.abs(a.y - b.y) < 360;
        expect(overlapping, `${ids[i]} ↔ ${ids[j]}`).toBe(false);
      }
    }
  });

  it('10개 건물은 각 둥근 잔디 마당의 시각적 정중앙(중심 + 아래 40px)에 앉는다 — p4·p10 만 이름표 자리만큼 좌우로 비켜 앉는다', () => {
    // village-bg.jpg(3040×1900) 픽셀에서 실측한 잔디 마당 타원의 중심 (cx, cy) — scripts/round13_village_bg.py 와 같은 값
    const lawn: Record<string, [number, number]> = {
      p1: [395, 40],
      p2: [1055, 262],
      p3: [1545, 175],
      p4: [2570, 362],
      p5: [1185, 1365],
      p6: [579, 590],
      p7: [1753, 809],
      p8: [2670, 1105],
      p9: [345, 1099],
      p10: [2790, 90],
    };
    for (const pid of VILLAGE_PLOT_IDS) {
      const d = PLOT_LAYOUT[pid];
      const [cx, cy] = lawn[pid];
      // 발밑 기준점 = 마당 중심 + 아래 40px (건물 밑단이 마당 안 아래쪽에 앉고 지붕은 위로 솟는다)
      expect(Math.abs(d.y - (cy + 40)), `${pid} y`).toBeLessThanOrEqual(1);
      // p4(반짝 부티크)는 이름표가 별빛 천문대 건물 모서리를 가리지 않도록 36px 왼쪽, p10 은 36px 오른쪽
      const allowX = pid === 'p4' || pid === 'p10' ? 48 : 1;
      expect(Math.abs(d.x - cx), `${pid} x`).toBeLessThanOrEqual(allowX);
    }
    expect(PLOT_LAYOUT.p4.x).toBeLessThan(lawn.p4[0]);
    expect(PLOT_LAYOUT.p10.x).toBeGreaterThan(lawn.p10[0]);
  });

  it('울타리 장애물이 없다 — 장애물은 가게·빈터·성장 풍경뿐', () => {
    expect(FENCE_RECTS).toHaveLength(0);
    const obs = buildObstacles(allBuilt(), 4);
    expect(obs.filter((o) => o.kind === 'fence')).toHaveLength(0);
    expect(obs.filter((o) => o.kind === 'shop')).toHaveLength(10);
    expect(obs.filter((o) => o.kind === 'scenery').length).toBeGreaterThanOrEqual(3);
  });

  it('시냇물·나무다리 좌표가 새 배경 픽셀 실측값이다', () => {
    expect(STREAM_POINTS.length).toBeGreaterThanOrEqual(30);
    // 시냇물은 북쪽(위 여유)에서 남쪽 가장자리까지 이어진다
    expect(STREAM_POINTS[0].y).toBeLessThanOrEqual(-300);
    expect(STREAM_POINTS[STREAM_POINTS.length - 1].y).toBeGreaterThanOrEqual(1550);
    // 물줄기 중심은 새 배경 물가 실측(대표점)
    const at = (y: number) => STREAM_POINTS.reduce((best, p) => (Math.abs(p.y - y) < Math.abs(best.y - y) ? p : best));
    expect(Math.abs(at(0).x - 2524)).toBeLessThanOrEqual(4);
    expect(Math.abs(at(950).x - 2242)).toBeLessThanOrEqual(4);
    expect(Math.abs(at(1500).x - 2373)).toBeLessThanOrEqual(4);
    // 다리는 새 나무다리(1985~2325 · 505~695) 자리
    expect(BRIDGE_RECT).toMatchObject({ x0: 1985, x1: 2325, y0: 505, y1: 695 });
    // 시냇물 중심은 물이고 나무다리 상자는 물이 아니다
    expect(isWaterAt(at(900).x, 900)).toBe(true);
    expect(isWaterAt(at(1200).x, 1200)).toBe(true);
    expect(isWaterAt((BRIDGE_RECT.x0 + BRIDGE_RECT.x1) / 2, (BRIDGE_RECT.y0 + BRIDGE_RECT.y1) / 2)).toBe(false);
    // 다리 남쪽·북쪽 가장자리 바깥 물은 막힌다
    expect(isWaterAt(at(560).x + 60, 740) || isWaterAt(at(760).x, 740)).toBe(true);
  });

  it('중앙 광장과 미나의 산책 타원이 새 돌 광장 안에 있다', () => {
    expect(PLAZA).toEqual({ cx: 1077, cy: 822, rx: 378, ry: 212 });
    for (const [tx, ty] of [
      [PLAZA_WALK.cx - PLAZA_WALK.rx, PLAZA_WALK.cy - PLAZA_WALK.ry],
      [PLAZA_WALK.cx + PLAZA_WALK.rx, PLAZA_WALK.cy + PLAZA_WALK.ry],
    ] as Array<[number, number]>) {
      const e = ((tx - PLAZA.cx) / PLAZA.rx) ** 2 + ((ty - PLAZA.cy) / PLAZA.ry) ** 2;
      expect(e).toBeLessThan(1);
    }
    // 분수대 자리(중앙 메달리온)는 광장 한가운데
    const fountain = GROWTH_SCENERY.find((g) => g.kind === 'fountain')!;
    expect(Math.hypot(fountain.x - 1040, fountain.y - 787)).toBeLessThanOrEqual(4);
    // 미나 산책 타원은 분수대 밑판과 겹치지 않는다
    expect(Math.hypot(PLAZA_WALK.cx + PLAZA_WALK.rx - fountain.x, PLAZA_WALK.cy - fountain.y)).toBeGreaterThan(fountain.rx - 4);
  });

  it('10개 가게 문 앞(doorFrontOf)은 모두 걸을 수 있는 땅에 떨어진다 (모든 가게 + 성장 4단계)', () => {
    const obs = buildObstacles(allBuilt(), 4);
    for (const pid of VILLAGE_PLOT_IDS) {
      const door = doorFrontOf(pid, obs);
      expect(isWalkablePoint(door.x, door.y, obs), `${pid} 문 앞 (${door.x},${door.y})`).toBe(true);
      expect(isWaterAt(door.x, door.y), `${pid} 문 앞이 물`).toBe(false);
    }
  });

  it('중앙 광장 ↔ 10개 가게 문 앞 왕복 A* 경로가 모두 열려 있고 개울·건물·장식을 가로지르지 않는다', () => {
    for (const level of [1, 4]) {
      const obs = buildObstacles(allBuilt(), level);
      const origin = PLAYER_HOME; // 광장 안(분수대 남서쪽 돌판)
      expect(isWalkablePoint(origin.x, origin.y, obs), '광장 시작점').toBe(true);
      for (const pid of VILLAGE_PLOT_IDS) {
        const door = doorFrontOf(pid, obs);
        // 광장 → 문 앞
        const go = planWalk(origin, door, obs);
        expect(go.path.length, `${pid} 가는 길 (lv${level})`).toBeGreaterThan(0);
        const endGo = go.path[go.path.length - 1];
        expect(Math.hypot(endGo.x - door.x, endGo.y - door.y), `${pid} 가는 길 도착 (lv${level})`).toBeLessThan(4);
        expect(go.adjusted, `${pid} 가는 길 조정`).toBe(0);
        assertPathWalkable(origin, go.path, obs, `${pid} 가는 길 lv${level}`);
        // 문 앞 → 광장 (왕복)
        const back = planWalk(door, origin, obs);
        expect(back.path.length, `${pid} 오는 길 (lv${level})`).toBeGreaterThan(0);
        const endBack = back.path[back.path.length - 1];
        expect(Math.hypot(endBack.x - origin.x, endBack.y - origin.y), `${pid} 오는 길 도착 (lv${level})`).toBeLessThan(4);
        assertPathWalkable(door, back.path, obs, `${pid} 오는 길 lv${level}`);
        // 다리 건너(동쪽) 마당은 나무다리를 지난다
        const onEast = ['p4', 'p8', 'p10'];
        if (onEast.includes(pid)) {
          const crossed = go.path.some((p) => p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1);
          expect(crossed, `${pid} 가는 길이 나무다리를 지난다`).toBe(true);
        }
      }
    }
  });

  it('개울을 바로 가로지르는 직선 경로는 물 위로 가지 않는다 — 물가를 누르면 물 밖에서 멈추고, 강 건너편은 다리를 경유한다', () => {
    const obs = buildObstacles(allBuilt(), 1);
    const waterSpot = { x: 2242, y: 950 };
    expect(isWaterAt(waterSpot.x, waterSpot.y)).toBe(true);
    const toWater = planWalk(PLAYER_HOME, waterSpot, obs);
    expect(toWater.path.length).toBeGreaterThan(0);
    expect(toWater.adjusted).toBeGreaterThan(0);
    assertPathWalkable(PLAYER_HOME, toWater.path, obs, '물가로');
    // 강 동쪽(door of p4)은 다리를 경유한다
    const doorEast = doorFrontOf('p4', obs);
    const east = planWalk(PLAYER_HOME, doorEast, obs);
    expect(east.path.some((p) => p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1)).toBe(true);
    // 동쪽에서 서쪽으로도 왕복
    const back = planWalk(doorEast, doorFrontOf('p1', obs), obs);
    expect(back.path.length).toBeGreaterThan(0);
    expect(back.path.some((p) => p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1)).toBe(true);
    assertPathWalkable(doorEast, back.path, obs, '동→서');
  });

  it('토토의 산책길은 돌길·나무다리 위로 이어지고 어떤 부지 그림도 지나지 않는다', () => {
    expect(TOTO_PATH.length).toBeGreaterThanOrEqual(20);
    for (const [x, y] of TOTO_PATH) {
      expect(isWaterAt(x, y), `토토 (${x},${y}) 물 위`).toBe(false);
      for (const pid of VILLAGE_PLOT_IDS) {
        const d = PLOT_LAYOUT[pid];
        const inside = Math.abs(x - d.x) < PLOT_FOOTPRINT.HALF_W - 20 && y > d.y - PLOT_FOOTPRINT.TOP + 20 && y < d.y + PLOT_FOOTPRINT.BOTTOM;
        expect(inside, `토토 (${x},${y}) 가 ${pid} 그림 위`).toBe(false);
      }
    }
    // 다리를 지난다
    expect(TOTO_PATH.some(([x, y]) => x >= BRIDGE_RECT.x0 && x <= BRIDGE_RECT.x1 && y >= BRIDGE_RECT.y0 && y <= BRIDGE_RECT.y1)).toBe(true);
  });
});
