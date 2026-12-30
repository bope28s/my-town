import { describe, expect, it } from 'vitest';
import { canPlace, canPlayerStandAt, checkInvariants, createInitialGame } from '../src/domain/logic';
import {
  DEFAULT_LAYOUTS,
  ITEM_BY_ID,
  ROOM_SHELL_BY_JOB,
  STARTER_LAYOUT_ITEM_IDS,
  STARTER_UNLOCK_ITEM_IDS,
  defaultLayoutFor,
  roomShellPath,
} from '../src/data/catalog';
import { ROOM_COLS, ROOM_ROWS } from '../src/data/baker';
import { OPEN_JOB_IDS } from '../src/data/jobs';
import type { JobId, ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

const gameFor = (jobId: JobId = 'baker') => createInitialGame(1, '초록빛 마을', jobId, '하늘이', APP, 1_000);

/** 9×5 바닥 칸 중 가구가 막지 않은 칸들 */
function freeCells(jobId: string): Set<string> {
  const g = gameFor();
  const b = g.buildings.find((x) => x.jobId === jobId)!;
  const out = new Set<string>();
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (let c = 0; c < ROOM_COLS; c++) {
      if (canPlayerStandAt(g, b.id, c, r)) out.add(`${c},${r}`);
    }
  }
  return out;
}

function largestComponent(cells: Set<string>): number {
  const seen = new Set<string>();
  let best = 0;
  for (const start of cells) {
    if (seen.has(start)) continue;
    const queue = [start];
    seen.add(start);
    let n = 0;
    while (queue.length) {
      const cur = queue.shift()!;
      n += 1;
      const [c, r] = cur.split(',').map(Number);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const k = `${c + dc},${r + dr}`;
        if (cells.has(k) && !seen.has(k)) {
          seen.add(k);
          queue.push(k);
        }
      }
    }
    best = Math.max(best, n);
  }
  return best;
}

describe('라운드4: 가게별 기본 인테리어(가구 배치)', () => {
  it('네 가게 모두 기본 배치가 canPlace 를 통과한다 (겹침 0 · 방 안 · 해금됨)', () => {
    for (const jobId of OPEN_JOB_IDS) {
      const g = gameFor(jobId);
      expect(checkInvariants(g), jobId).toEqual([]);
      const b = g.buildings.find((x) => x.jobId === jobId)!;
      const placements = g.placements.filter((p) => p.buildingId === b.id);
      expect(placements.length, jobId).toBe(defaultLayoutFor(jobId).length);
      for (const p of placements) {
        expect(p.itemId, `${jobId}:${p.placementId}`).toBeTruthy();
        const res = canPlace(g, b.id, p.itemId!, p.x, p.y, p.rotation, p.surfaceId, p.placementId);
        expect(res.ok, `${jobId} ${p.itemId} (${p.x},${p.y},${p.rotation},${p.surfaceId}) → ${res.reason}`).toBe(true);
      }
    }
  });

  it('네 가게의 기본 배치가 서로 다르다 — 각자 전용 가구가 2종 이상 들어간다', () => {
    const sig: Record<string, string> = {};
    for (const jobId of OPEN_JOB_IDS) {
      const ids = defaultLayoutFor(jobId).map((p) => p.itemId).sort();
      sig[jobId] = ids.join(',');
      expect(ids.length, jobId).toBeGreaterThanOrEqual(12);
    }
    const uniq = new Set(Object.values(sig));
    expect(uniq.size).toBe(4);
    expect(sig.baker).toContain('oven');
    expect(sig.florist).toContain('florist_table');
    expect(sig.vet).toContain('exam_table');
    expect(sig.fashion).toContain('sewing_table');
  });

  it('기본 배치에 미리 놓인 상점 가구는 처음부터 열려 있고, 그 밖의 상점 가구는 잠겨 있다', () => {
    const g = gameFor();
    expect(STARTER_LAYOUT_ITEM_IDS.length).toBeGreaterThan(5);
    for (const id of STARTER_LAYOUT_ITEM_IDS) {
      expect(STARTER_UNLOCK_ITEM_IDS, id).toContain(id);
      expect(g.itemUnlocks.some((u) => u.itemId === id), id).toBe(true);
    }
    // 사용 예정인 전용 상점 가구가 기본 배치에 들어 있다
    for (const id of ['watering_can', 'blossom_stand', 'cat_tree', 'mannequin', 'counter', 'bookcase', 'rug_rainbow']) {
      expect(STARTER_LAYOUT_ITEM_IDS, id).toContain(id);
    }
    for (const id of ['sofa', 'stool', 'bench', 'teddy', 'balloon', 'star_lamp', 'cake_model']) {
      expect(g.itemUnlocks.some((u) => u.itemId === id), id).toBe(false);
    }
  });

  it('캐릭터가 설 빈 바닥이 넉넉하고 서로 이어져 있다 (가구에 갇히는 칸 없음)', () => {
    for (const jobId of OPEN_JOB_IDS) {
      const free = freeCells(jobId);
      expect(free.size, jobId).toBeGreaterThanOrEqual(24);
      // 가장 넓은 빈 바닥 덩어리가 빈 칸의 80% 이상 — 캐릭터가 어디든 걸어갈 수 있다
      expect(largestComponent(free) / free.size, jobId).toBeGreaterThanOrEqual(0.8);
    }
  });
});

describe('라운드4: 가게 외관과 맞춘 직업별 방 배경 셸', () => {
  it('네 직업 각각 서로 다른 방 셸을 쓰고, 빵집은 기존 room-shell.jpg 를 유지한다', () => {
    const paths = OPEN_JOB_IDS.map((j) => roomShellPath(j));
    expect(roomShellPath('baker')).toBe('room/room-shell.jpg');
    expect(roomShellPath('florist')).toBe('room/room-florist.jpg');
    expect(roomShellPath('vet')).toBe('room/room-vet.jpg');
    expect(roomShellPath('fashion')).toBe('room/room-fashion.jpg');
    expect(roomShellPath('artist')).toBe('room/room-artist.jpg');
    expect(roomShellPath('farmer')).toBe('room/room-farmer.jpg');
    expect(roomShellPath('composer')).toBe('room/room-composer.jpg');
    expect(roomShellPath('stargazer')).toBe('room/room-stargazer.jpg');
    expect(roomShellPath('teacher')).toBe('room/room-teacher.jpg');
    expect(roomShellPath('hotelier')).toBe('room/room-hotelier.jpg');
    expect(new Set(paths).size).toBe(4);
    // 신규 직업 ③ 호텔리어: 예술가 화실·농부 농장·작곡가 음악실·별지기 천문대·교사 학교·호텔리어 호텔 로비 배경이 더해져 10개가 됐다
    expect(Object.keys(ROOM_SHELL_BY_JOB).length).toBe(10);
    // 기본 벽지·바닥 테마는 직업별로 그대로 유지된다
    expect(DEFAULT_LAYOUTS.florist.length).toBeGreaterThan(0);
  });

  it('기본 배치의 모든 가구는 카탈로그에 있는 실제 에셋이다', () => {
    for (const jobId of OPEN_JOB_IDS) {
      for (const p of defaultLayoutFor(jobId)) {
        expect(ITEM_BY_ID[p.itemId], `${jobId}:${p.itemId}`).toBeTruthy();
      }
    }
  });
});
