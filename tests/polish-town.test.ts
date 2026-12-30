import { describe, expect, it } from 'vitest';
import {
  canPlayerStandAt,
  checkInvariants,
  createInitialGame,
  migrateGameData,
  moveBuildingToPlot,
  syncPlotAssignments,
} from '../src/domain/logic';
import { FOCUS, PLOT_LAYOUT, PLAZA, PLAZA_WALK, TOTO_PATH, VILLAGE_BG_TOP, VILLAGE_H, VILLAGE_W, focusRectForPlots } from '../src/data/npc';
import { JOBS, OPEN_JOB_IDS, VILLAGE_PLOT_IDS } from '../src/data/jobs';
import {
  BAKERY_SCALE,
  PLOT_BADGE,
  PLOT_FOOTPRINT,
  PLOT_SCALE,
  PLOT_SPRITE,
  SHOP_FOOTPRINT,
  SHOP_SPRITE,
  SHOP_SPRITES,
  TEX_DPR,
} from '../src/render/village';
import type { ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

function baseGame() {
  return createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1_000);
}

describe('마을 부지 10곳 재배치', () => {
  it('건물·부지의 실제 월드 표시 크기가 설계값과 같다 (DPR 2 캔버스 배율 보정 포함)', () => {
    // village.ts 캔버스는 makeSurface(..., 2)로 그린 2배 픽셀(Dpr 2) → 스프라이트 배율은 SCALE / TEX_DPR
    expect(TEX_DPR).toBe(2);
    const shopW = SHOP_SPRITE.W * (BAKERY_SCALE / TEX_DPR) * TEX_DPR;
    const shopH = SHOP_SPRITE.H * (BAKERY_SCALE / TEX_DPR) * TEX_DPR;
    // 라운드4: 가게를 0.5 → 0.56 으로 키워 310×347 월드 px
    expect(shopW).toBeCloseTo(310.24, 4);
    expect(shopH).toBeCloseTo(347.2, 4);
    // 기준점(발밑)에서 스프라이트 윗변(291 위)까지 — 그림 지붕 꼭대기는 282 위, 그림 바닥은 13 아래
    expect(SHOP_SPRITE.GROUND_Y * BAKERY_SCALE).toBeCloseTo(291.2, 4);
    expect(SHOP_FOOTPRINT.ROOF_TOP).toBeLessThan(SHOP_SPRITE.GROUND_Y * BAKERY_SCALE);
    expect(SHOP_FOOTPRINT.HALF_W * 2).toBeLessThan(shopW);
    // 빈 부지 187×173, 배지 163×40
    expect(PLOT_SPRITE.W * PLOT_SCALE).toBeCloseTo(187.2, 1);
    expect(PLOT_SPRITE.H * PLOT_SCALE).toBeCloseTo(172.6, 1);
    expect(PLOT_SPRITE.GROUND_Y * PLOT_SCALE).toBeCloseTo(143.5, 1);
    expect(PLOT_BADGE.W * 0.86).toBeCloseTo(163.4, 1);
    expect(PLOT_BADGE.H * 0.86).toBeCloseTo(39.6, 1);
    // 라운드12: 전체 보기에서 가장자리 빈터 표지판이 잘리지 않도록 ±100으로 넓힘
    expect(PLOT_FOOTPRINT.HALF_W).toBe(100);
    expect(PLOT_FOOTPRINT.TOP).toBe(182);
  });

  it('p1~p10 모두 정의되어 있고 그림·지붕까지 지도(월드 + 위 여유) 안에 들어온다', () => {
    expect(Object.keys(PLOT_LAYOUT).sort()).toEqual([...VILLAGE_PLOT_IDS].sort());
    for (const pid of VILLAGE_PLOT_IDS) {
      const d = PLOT_LAYOUT[pid];
      expect(d.x - SHOP_FOOTPRINT.HALF_W).toBeGreaterThanOrEqual(0);
      expect(d.x + SHOP_FOOTPRINT.HALF_W).toBeLessThanOrEqual(VILLAGE_W);
      expect(d.y - SHOP_FOOTPRINT.ROOF_TOP).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
      expect(d.y + SHOP_FOOTPRINT.FOOT).toBeLessThanOrEqual(VILLAGE_H);
    }
  });

  it('10개 부지가 서로 겹치지 않는다 (실제 표시 크기: 가게 310×347 기준 — |dx| ≥ 292 또는 |dy| ≥ 360)', () => {
    const ids = [...VILLAGE_PLOT_IDS];
    // 그림만 겹치지 않는 최소값은 |dx| ≥ 288(±144) · |dy| ≥ 296(−282~+14) — 빈 부지 배지(±82 · 위 182)와 여유까지 두고 292 / 360을 요구한다
    const minDx = 292;
    const minDy = 360;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = PLOT_LAYOUT[ids[i]];
        const b = PLOT_LAYOUT[ids[j]];
        const overlapping = Math.abs(a.x - b.x) < minDx && Math.abs(a.y - b.y) < minDy;
        expect(overlapping, `${ids[i]} ↔ ${ids[j]} (${a.x},${a.y}) vs (${b.x},${b.y})`).toBe(false);
      }
    }
  });

  it('기본 4개 가게(p1~p4)는 서로 멀리 떨어진 네 구역에 분산돼 있다', () => {
    const P = ['p1', 'p2', 'p3', 'p4'].map((id) => PLOT_LAYOUT[id]);
    for (let i = 0; i < P.length; i++) {
      for (let j = i + 1; j < P.length; j++) {
        const gap = Math.max(Math.abs(P[i].x - P[j].x), Math.abs(P[i].y - P[j].y));
        expect(gap, `p${i + 1} ↔ p${j + 1}`).toBeGreaterThanOrEqual(350);
      }
    }
    const xs = P.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(1500);
  });

  it('미나의 산책 타원(광장 안)과 말풍선 범위가 어떤 부지의 그림·배지도 가리지 않는다', () => {
    for (const [tx, ty] of [
      [PLAZA_WALK.cx - PLAZA_WALK.rx, PLAZA_WALK.cy - PLAZA_WALK.ry],
      [PLAZA_WALK.cx + PLAZA_WALK.rx, PLAZA_WALK.cy + PLAZA_WALK.ry],
    ] as Array<[number, number]>) {
      const e = ((tx - PLAZA.cx) / PLAZA.rx) ** 2 + ((ty - PLAZA.cy) / PLAZA.ry) ** 2;
      expect(e).toBeLessThan(1);
    }
    // 말풍선은 가로 ±135 · 발밑에서 148~240 위 (getBubbleSprite 최대 폭·높이)
    const A = {
      x0: PLAZA_WALK.cx - PLAZA_WALK.rx - 135,
      x1: PLAZA_WALK.cx + PLAZA_WALK.rx + 135,
      y0: PLAZA_WALK.cy - PLAZA_WALK.ry - 240,
      y1: PLAZA_WALK.cy + PLAZA_WALK.ry - 148,
    };
    const overlap = (r: { x0: number; x1: number; y0: number; y1: number }) => !(r.x1 <= A.x0 || r.x0 >= A.x1 || r.y1 <= A.y0 || r.y0 >= A.y1);
    for (const pid of VILLAGE_PLOT_IDS) {
      const d = PLOT_LAYOUT[pid];
      const isShop = ['p1', 'p2', 'p3', 'p4'].includes(pid);
      const r = isShop
        ? { x0: d.x - SHOP_FOOTPRINT.HALF_W, x1: d.x + SHOP_FOOTPRINT.HALF_W, y0: d.y - SHOP_FOOTPRINT.ROOF_TOP, y1: d.y + SHOP_FOOTPRINT.FOOT }
        : { x0: d.x - PLOT_FOOTPRINT.HALF_W, x1: d.x + PLOT_FOOTPRINT.HALF_W, y0: d.y - PLOT_FOOTPRINT.TOP, y1: d.y + PLOT_FOOTPRINT.BOTTOM };
      expect(overlap(r), `${pid} 가 미나 말풍선 범위와 겹침`).toBe(false);
    }
  });

  it('토토의 산책길은 가게·부지 그림을 지나지 않는다', () => {
    for (const [x, y] of TOTO_PATH) {
      for (const pid of VILLAGE_PLOT_IDS) {
        const d = PLOT_LAYOUT[pid];
        const isShop = ['p1', 'p2', 'p3', 'p4'].includes(pid);
        const halfW = isShop ? SHOP_FOOTPRINT.HALF_W : PLOT_FOOTPRINT.HALF_W;
        const top = isShop ? SHOP_FOOTPRINT.ROOF_TOP : PLOT_FOOTPRINT.TOP;
        const bottom = isShop ? SHOP_FOOTPRINT.FOOT : PLOT_FOOTPRINT.BOTTOM;
        const inside = Math.abs(x - d.x) < halfW - 20 && y > d.y - top + 20 && y < d.y + bottom;
        expect(inside, `토토 (${x},${y}) 가 ${pid} 그림 위`).toBe(false);
      }
    }
  });

  it('나무·시냇물·다리·광장 한가운데에 몰려 있던 예전 좌표를 버렸다', () => {
    // 1차 재배치 이전(나무·시냇가 위) + 직전(광장에 몰려 4채가 겹치던) 좌표
    const old: Record<string, Array<[number, number]>> = {
      p1: [[700, 690]],
      p2: [[640, 225], [665, 300]],
      p3: [[1110, 200], [450, 810]],
      p4: [[1700, 290], [990, 800]],
      p5: [[1950, 720], [150, 640]],
      p6: [[190, 560], [2030, 815]],
      p7: [[335, 975], [1710, 880]],
      p8: [[620, 1280], [620, 1360]],
      p9: [[990, 1290], [920, 1470]],
      p10: [[1670, 985], [1050, 1110]],
    };
    for (const [pid, list] of Object.entries(old)) {
      for (const [ox, oy] of list) {
        expect(PLOT_LAYOUT[pid].x === ox && PLOT_LAYOUT[pid].y === oy, `${pid} 가 예전 좌표 (${ox},${oy}) 그대로`).toBe(false);
      }
    }
  });

  it('기본 4개 가게(p1~p4)는 부지 배정과 맞고, 2~4챕터 직업은 p5~p10 에 고정된다', () => {
    const g = baseGame();
    expect(g.village.plotAssignments.p1).toBe('baker');
    expect(g.village.plotAssignments.p2).toBe('florist');
    expect(g.village.plotAssignments.p3).toBe('vet');
    expect(g.village.plotAssignments.p4).toBe('fashion');
    for (const pid of ['p5', 'p6', 'p7', 'p8', 'p9', 'p10']) expect(g.village.plotAssignments[pid]).toBeNull();
    for (const job of JOBS) {
      if ((OPEN_JOB_IDS as string[]).includes(job.id)) expect(['p1', 'p2', 'p3', 'p4']).toContain(job.plotId);
      else expect(['p5', 'p6', 'p7', 'p8', 'p9', 'p10']).toContain(job.plotId);
    }
  });

  it('포커스 영역은 현재 가게 위치를 따라가고 기본 4개 가게를 모두 담는다', () => {
    const fr = focusRectForPlots(['p1', 'p2', 'p3', 'p4']);
    expect(fr).toEqual(FOCUS);
    for (const pid of ['p1', 'p2', 'p3', 'p4']) {
      const d = PLOT_LAYOUT[pid];
      // 가게 그림(좌우 ±131 · 지붕 꼭대기 y−252 · 바닥 y+12)이 여유 있게 영역 안에 들어온다
      expect(d.x - SHOP_FOOTPRINT.HALF_W).toBeGreaterThanOrEqual(fr.cx - fr.w / 2);
      expect(d.x + SHOP_FOOTPRINT.HALF_W).toBeLessThanOrEqual(fr.cx + fr.w / 2);
      expect(d.y - SHOP_FOOTPRINT.ROOF_TOP).toBeGreaterThanOrEqual(fr.cy - fr.h / 2);
      expect(d.y + SHOP_FOOTPRINT.FOOT).toBeLessThanOrEqual(fr.cy + fr.h / 2);
    }
    // 가게들을 남쪽 부지로 옮기면 포커스 영역도 그쪽으로 따라 내려간다
    const far = focusRectForPlots(['p5', 'p6', 'p8', 'p9']);
    expect(far.cy).toBeGreaterThan(fr.cy);
    // 영역은 항상 지도 범위 안 + 위 여유 안
    expect(far.cx - far.w / 2).toBeGreaterThanOrEqual(0);
    expect(far.cy - far.h / 2).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
  });
});

describe('빈터로 건물 옮기기 · 자리 바꾸기 (village.plotAssignments)', () => {
  it('열린 가게를 빈 부지로 옮기면 buildings.plotId 와 plotAssignments 가 함께 바뀐다', () => {
    const g = baseGame();
    const res = moveBuildingToPlot(g, 'baker', 'p5', 2_000);
    expect(res.ok).toBe(true);
    expect(res.swappedWith).toBeUndefined();
    const moved = res.data;
    expect(moved.buildings.find((b) => b.jobId === 'baker')?.plotId).toBe('p5');
    expect(moved.village.plotAssignments.p5).toBe('baker');
    expect(moved.village.plotAssignments.p1).toBeNull();
    expect(moved.village.plotAssignments.p2).toBe('florist');
    expect(checkInvariants(moved)).toEqual([]);
    // 자리 수·건물 수 그대로
    expect(moved.buildings).toHaveLength(4);
    expect(Object.keys(moved.village.plotAssignments)).toHaveLength(10);
  });

  it('다른 가게가 있는 부지를 고르면 서로 자리를 바꾼다', () => {
    const g = baseGame();
    const res = moveBuildingToPlot(g, 'florist', 'p4', 2_100);
    expect(res.ok).toBe(true);
    expect(res.swappedWith).toBe('fashion');
    const b = res.data.buildings;
    expect(b.find((x) => x.jobId === 'florist')?.plotId).toBe('p4');
    expect(b.find((x) => x.jobId === 'fashion')?.plotId).toBe('p2');
    expect(res.data.village.plotAssignments.p4).toBe('florist');
    expect(res.data.village.plotAssignments.p2).toBe('fashion');
    expect(res.data.village.plotAssignments.p1).toBe('baker');
    expect(checkInvariants(res.data)).toEqual([]);
  });

  it('같은 부지·없는 가게·없는 부지는 거절한다', () => {
    const g = baseGame();
    expect(moveBuildingToPlot(g, 'baker', 'p1').ok).toBe(false);
    expect(moveBuildingToPlot(g, 'baker', 'p99').ok).toBe(false);
    expect(moveBuildingToPlot(g, 'farmer', 'p5').ok).toBe(false);
  });

  it('옮긴 저장을 다시 불러와도(마이그레이션) 부지가 되돌아가지 않는다', () => {
    const g = baseGame();
    const moved = moveBuildingToPlot(g, 'vet', 'p9', 2_200).data;
    const reloaded = migrateGameData(moved, 2_300);
    expect(reloaded.buildings.find((b) => b.jobId === 'vet')?.plotId).toBe('p9');
    expect(reloaded.village.plotAssignments.p9).toBe('vet');
    expect(reloaded.village.plotAssignments.p3).toBeNull();
    expect(checkInvariants(reloaded)).toEqual([]);
    // 건물이 하나 빠진 예전 저장을 채울 때도, 이미 차 있는 부지는 피해 빈 부지에 앉힌다
    const partial = {
      ...moved,
      buildings: moved.buildings.filter((b) => b.jobId !== 'fashion'),
      placements: moved.placements.filter((p) => !p.buildingId.startsWith('b-s1-fashion')),
      village: { ...moved.village, plotAssignments: syncPlotAssignments(moved.buildings.filter((b) => b.jobId !== 'fashion')) },
    };
    expect(partial.village.plotAssignments.p4).toBeNull();
    const filled = migrateGameData(partial, 2_400);
    const fashion = filled.buildings.find((b) => b.jobId === 'fashion');
    expect(fashion?.plotId).toBe('p4');
    expect(checkInvariants(filled)).toEqual([]);
  });
});

describe('가게 안 플레이어 캐릭터 자리', () => {
  it('기본 배치에서 빈 바닥 칸에는 설 수 있고, 가구가 있는 칸·방 밖은 안 된다', () => {
    const g = baseGame();
    const b1 = g.buildings.find((b) => b.jobId === 'baker')!;
    const placements = g.placements.filter((p) => p.buildingId === b1.id);
    // 가구가 차지한 칸 하나를 찾는다
    const occupied = placements.find((p) => p.itemId && p.surfaceId === 'floor');
    expect(occupied).toBeTruthy();
    expect(canPlayerStandAt(g, b1.id, occupied!.x, occupied!.y)).toBe(false);
    // 비어 있는 칸을 찾는다
    let free: [number, number] | null = null;
    for (let r = 0; r < 5 && !free; r++) {
      for (let c = 0; c < 9 && !free; c++) {
        if (canPlayerStandAt(g, b1.id, c, r)) free = [c, r];
      }
    }
    expect(free).toBeTruthy();
    expect(canPlayerStandAt(g, b1.id, free![0], free![1])).toBe(true);
    expect(canPlayerStandAt(g, b1.id, -1, 0)).toBe(false);
    expect(canPlayerStandAt(g, b1.id, 9, 0)).toBe(false);
    expect(canPlayerStandAt(g, b1.id, 0, 5)).toBe(false);
    expect(canPlayerStandAt(g, b1.id, 1.5, 1)).toBe(false);
  });
});

describe('건물 3종(꽃집·동물병원·부티크) 간판면', () => {
  it('세 건물 모두 새 이미지를 쓰고 간판면 네 모서리가 스프라이트 안에 들어온다', () => {
    expect(SHOP_SPRITES.florist.img).toBe('img/shop-florist.png');
    expect(SHOP_SPRITES.vet.img).toBe('img/shop-vet.png');
    expect(SHOP_SPRITES.fashion.img).toBe('img/shop-fashion.png');
    for (const key of ['florist', 'vet', 'fashion']) {
      const q = SHOP_SPRITES[key].signQuad;
      expect(q).toHaveLength(4);
      const w = Math.abs(q[1][0] - q[0][0]);
      const h = Math.abs(q[3][1] - q[0][1]);
      expect(w).toBeGreaterThanOrEqual(36);
      expect(h).toBeGreaterThanOrEqual(36);
      for (const [x, y] of q) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(554);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(560);
      }
    }
  });
});
