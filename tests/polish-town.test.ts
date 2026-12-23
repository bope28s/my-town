import { describe, expect, it } from 'vitest';
import {
  canPlayerStandAt,
  checkInvariants,
  createInitialGame,
  migrateGameData,
  moveBuildingToPlot,
  syncPlotAssignments,
} from '../src/domain/logic';
import { FOCUS, PLOT_LAYOUT, VILLAGE_BG_TOP, VILLAGE_H, VILLAGE_W, focusRectForPlots } from '../src/data/npc';
import { JOBS, OPEN_JOB_IDS, VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { SHOP_SPRITES } from '../src/render/village';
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
  it('p1~p10 모두 정의되어 있고 지도(월드 + 위 여유) 안의 실제 땅 좌표다', () => {
    expect(Object.keys(PLOT_LAYOUT).sort()).toEqual([...VILLAGE_PLOT_IDS].sort());
    for (const pid of VILLAGE_PLOT_IDS) {
      const d = PLOT_LAYOUT[pid];
      expect(d.x).toBeGreaterThanOrEqual(140);
      expect(d.x).toBeLessThanOrEqual(VILLAGE_W - 140);
      expect(d.y).toBeGreaterThanOrEqual(200);
      expect(d.y).toBeLessThanOrEqual(VILLAGE_H - 80);
    }
  });

  it('10개 부지가 서로 겹치지 않는다 (건물 스프라이트 폭 277 · 높이 280 기준)', () => {
    const ids = [...VILLAGE_PLOT_IDS];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = PLOT_LAYOUT[ids[i]];
        const b = PLOT_LAYOUT[ids[j]];
        const overlapping = Math.abs(a.x - b.x) < 250 && Math.abs(a.y - b.y) < 280;
        expect(overlapping, `${ids[i]} ↔ ${ids[j]} (${a.x},${a.y}) vs (${b.x},${b.y})`).toBe(false);
      }
    }
  });

  it('나무·시냇물·다리 위에 뜨던 예전 p2·p3·p6·p7·p10 좌표를 버렸다', () => {
    // 예전 좌표(나무·시냇가 위)와 모두 달라야 한다
    const old: Record<string, [number, number]> = {
      p2: [640, 225],
      p3: [1110, 200],
      p4: [1700, 290],
      p6: [190, 560],
      p7: [335, 975],
      p10: [1670, 985],
    };
    for (const [pid, [ox, oy]] of Object.entries(old)) {
      expect(PLOT_LAYOUT[pid].x === ox && PLOT_LAYOUT[pid].y === oy, `${pid} 가 예전 좌표 그대로`).toBe(false);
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
      // 건물 지붕 꼭대기(발밑에서 약 505 위)와 발밑(y+20)까지 여유 있게 영역 안에 들어온다
      expect(d.x - 139).toBeGreaterThanOrEqual(fr.cx - fr.w / 2);
      expect(d.x + 139).toBeLessThanOrEqual(fr.cx + fr.w / 2);
      expect(d.y - 510).toBeGreaterThanOrEqual(fr.cy - fr.h / 2);
      expect(d.y + 20).toBeLessThanOrEqual(fr.cy + fr.h / 2);
    }
    // 가게들을 멀리 옮기면 포커스 영역도 넓어진다
    const far = focusRectForPlots(['p5', 'p6', 'p8', 'p9']);
    expect(far.w).toBeGreaterThan(fr.w);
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
