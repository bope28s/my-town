import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import {
  addPlacement,
  buildBackup,
  canPlace,
  checkInvariants,
  createInitialGame,
  importBackupToData,
  migrateGameData,
  movePlacement,
  parseBackupText,
  placementCollides,
  removePlacement,
  resetLayout,
  rotatePlacement,
  unlockItem,
  validateBackupObject,
} from '../src/domain/logic';
import {
  addTabletopPlacement,
  canBeTabletop,
  canPlaceTabletop,
  isTabletopHost,
  moveTabletopPlacement,
  nearestTabletopSlot,
  normalizeTabletopPlacements,
  surfaceTopContains,
  surfaceTopPoint,
  surfaceTopUV,
  tabletopChildrenOf,
  tabletopHostOf,
  tabletopPropSize,
  tabletopSlotOccupant,
  type HostSpriteBox,
} from '../src/domain/tabletop';
import { ITEM_BY_ID, TABLETOP_HOST_IDS, TABLETOP_PROP_IDS } from '../src/data/catalog';
import { makeTestDb, getDb } from '../src/db/db';
import { deleteSlot, loadGame, saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type { GameData, Placement, ResidentAppearance, Rotation, SlotId } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#ffe1c4', hairStyle: 'bob', hairColor: '#8b5a3c', outfitStyle: 'dress', outfitColor: '#ff9db8' };
const NOW = 1_700_000_000_000;

function baseGame(coins = 500): GameData {
  let g = createInitialGame(1, '탁자 마을', 'baker', '하늘이', APP, NOW);
  g = { ...g, village: { ...g.village, coins } };
  return g;
}

function bakerId(g: GameData): string {
  return g.buildings.find((b) => b.jobId === 'baker')!.id;
}

function placementOf(g: GameData, itemId: string, index = 0): Placement {
  const list = g.placements.filter((p) => p.itemId === itemId && p.buildingId === bakerId(g));
  const found = list[index];
  if (!found) throw new Error(`no placement for ${itemId}`);
  return found;
}

function ttOf(g: GameData, itemId: string): Placement {
  const found = g.placements.find((p) => p.itemId === itemId && p.surfaceId === 'table');
  if (!found) throw new Error(`no tabletop placement for ${itemId}`);
  return found;
}

function unlock(g: GameData, ...ids: string[]): GameData {
  let out = g;
  for (const id of ids) {
    if (out.itemUnlocks.some((u) => u.itemId === id)) continue; // 기본 배치에 들어 있어 처음부터 열린 아이템
    const res = unlockItem(out, id, NOW);
    expect(res.ok, `unlock ${id}: ${res.reason}`).toBe(true);
    out = res.data;
  }
  return out;
}

describe('탁자 위 소품 — 카탈로그와 상판 기하', () => {
  it('평평한 상판이 있는 가구 5종이 surfaceTop(상판 영역·소품 자리)을 가진다', () => {
    expect([...TABLETOP_HOST_IDS].sort()).toEqual(['counter', 'dough_table', 'medicine_shelf', 'table_long', 'table_round'].sort());
    for (const id of TABLETOP_HOST_IDS) {
      const item = ITEM_BY_ID[id];
      expect(isTabletopHost(item), id).toBe(true);
      const st = item.surfaceTop!;
      expect(st.slots.length, id).toBeGreaterThanOrEqual(1);
      expect(['round', 'rect']).toContain(st.shape);
      expect(st.cx).toBeGreaterThan(0);
      expect(st.cx).toBeLessThan(1);
      expect(st.cy).toBeGreaterThan(0);
      expect(st.cy).toBeLessThan(0.6); // 상판은 그림 위쪽에 있다
      expect(st.halfW).toBeGreaterThan(0.2);
      expect(st.halfH).toBeGreaterThan(0.08);
      expect(st.itemScale).toBeGreaterThan(0.2);
      expect(st.itemScale).toBeLessThan(0.6);
      // 모든 자리는 상판 윗면 안에 있다
      for (const s of st.slots) {
        expect(surfaceTopContains(st, s.u, s.v, 1), `${id} slot ${s.u},${s.v}`).toBe(true);
      }
      // 자리끼리 겹치지 않는다
      for (let i = 0; i < st.slots.length; i++) {
        for (let j = i + 1; j < st.slots.length; j++) {
          expect(Math.hypot(st.slots[i].u - st.slots[j].u, st.slots[i].v - st.slots[j].v), `${id} ${i}-${j}`).toBeGreaterThan(0.3);
        }
      }
    }
  });

  it('기존 소품 8종이 placement [floor, tabletop] 겸용으로 지정되고 바닥 배치도 그대로 가능하다', () => {
    for (const id of ['cake_model', 'plant_tulip', 'plant_cactus', 'lamp', 'star_lamp', 'teddy', 'plant_sunflower', 'watering_can']) {
      expect(TABLETOP_PROP_IDS, id).toContain(id);
      const item = ITEM_BY_ID[id];
      expect(canBeTabletop(item), id).toBe(true);
      expect(item.allowedSurfaces, id).toContain('floor');
      expect(item.supportsTabletop ?? false, id).toBe(false);
    }
    // 상판이 있는 가구는 소품으로 올릴 수 없다
    for (const id of TABLETOP_HOST_IDS) expect(canBeTabletop(ITEM_BY_ID[id]), id).toBe(false);
    // 벽 소품·러그는 상판에 올릴 수 없다
    expect(canBeTabletop(ITEM_BY_ID.window_round)).toBe(false);
    expect(canBeTabletop(ITEM_BY_ID.rug_flower)).toBe(false);
  });

  it('상판 좌표 (u,v) ↔ 논리 좌표 변환이 왕복하고, 모양(원·네모) 경계를 지킨다', () => {
    const st = ITEM_BY_ID.table_round.surfaceTop!;
    const box: HostSpriteBox = { cx: 300, bottom: 420, w: 109, h: 118, flipped: false };
    const p = surfaceTopPoint(st, box, 0.44, 0.12);
    const back = surfaceTopUV(st, box, p.x, p.y);
    expect(back.u).toBeCloseTo(0.44, 6);
    expect(back.v).toBeCloseTo(0.12, 6);
    // (0,0) 은 상판 중심 — 그림 상자 안 정규화 중심 (st.cx, st.cy)
    expect(surfaceTopPoint(st, box, 0, 0)).toEqual({
      x: box.cx + (st.cx - 0.5) * box.w,
      y: box.bottom - box.h + st.cy * box.h,
    });
    // 동그란 상판: (0.8, 0.8) 은 밖, (0.6, 0.6) 은 안
    expect(surfaceTopContains(st, 0.8, 0.8)).toBe(false);
    expect(surfaceTopContains(st, 0.6, 0.6)).toBe(true);
    // 좌우 반전(90/270도 회전)되면 x 가 중심 기준으로 뒤집힌다
    const flipped = surfaceTopPoint(st, { ...box, flipped: true }, 0.44, 0.12);
    expect(flipped.x).toBeCloseTo(2 * box.cx - p.x, 6);
    expect(flipped.y).toBeCloseTo(p.y, 6);
    expect(surfaceTopUV(st, { ...box, flipped: true }, flipped.x, flipped.y).u).toBeCloseTo(0.44, 6);

    const rect = ITEM_BY_ID.table_long.surfaceTop!;
    expect(surfaceTopContains(rect, 0.6, 0.4)).toBe(true);
    expect(surfaceTopContains(rect, 0.6, 0.5)).toBe(false); // 마름모 밖
    expect(surfaceTopContains(rect, -0.9, 0)).toBe(true);
  });

  it('상판 위 소품 크기는 받침 가구 그림 높이 × itemScale × 소품 배율로 정해진다', () => {
    const st = ITEM_BY_ID.table_round.surfaceTop!;
    const box: HostSpriteBox = { cx: 0, bottom: 0, w: 100, h: 100, flipped: false };
    const cake = tabletopPropSize(st, box, ITEM_BY_ID.cake_model, 238 / 300);
    expect(cake.h).toBeCloseTo(100 * st.itemScale * 1.1, 5);
    expect(cake.w).toBeCloseTo(cake.h * (238 / 300), 5);
    const cactus = tabletopPropSize(st, box, ITEM_BY_ID.plant_cactus, 190 / 300);
    expect(cactus.h).toBeLessThan(cake.h);
  });
});

describe('탁자 위 소품 — 배치·이동·치우기', () => {
  it('탁자를 누르면 가장 가까운 빈 자리로 스냅하고, 찬 자리는 피해 다음 자리로 간다', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip', 'plant_cactus');
    const table = placementOf(g, 'table_round');
    const bakery = bakerId(g);

    // 탁자 왼쪽 절반을 누르면 왼쪽 자리(0번)가 가장 가깝다
    const left = nearestTabletopSlot(g, bakery, 'cake_model', table.placementId, -0.4, 0.1);
    expect(left).toMatchObject({ slot: 0, ok: true });
    const r1 = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, left.slot, NOW + 1);
    expect(r1.ok).toBe(true);
    g = r1.data;
    const cake = r1.placement!;
    expect(cake.surfaceId).toBe('table');
    expect(cake.hostPlacementId).toBe(table.placementId);
    expect(cake.tabletopSlot).toBe(0);
    expect(cake.x).toBe(table.x);
    expect(cake.y).toBe(table.y);
    expect(tabletopHostOf(g.placements, cake)?.placementId).toBe(table.placementId);

    // 왼쪽 자리는 이미 찼으니 같은 지점에서 다음 빈 자리를 고른다
    const again = nearestTabletopSlot(g, bakery, 'plant_tulip', table.placementId, -0.4, 0.1);
    expect(again.ok).toBe(true);
    expect(again.slot).not.toBe(0);
    const r2 = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, again.slot, NOW + 2);
    expect(r2.ok).toBe(true);
    g = r2.data;

    // 직접 찬 자리를 지정하면 occupied
    const occupied = addTabletopPlacement(g, bakery, 'plant_cactus', table.placementId, 0, NOW + 3);
    expect(occupied.ok).toBe(false);
    expect(occupied.reason).toBe('occupied');

    // 남은 자리를 다 채우면 그다음은 occupied
    const freeSlot = ITEM_BY_ID.table_round.surfaceTop!.slots.findIndex((_, i) => !tabletopSlotOccupant(g.placements, table.placementId, i));
    const r3 = addTabletopPlacement(g, bakery, 'plant_cactus', table.placementId, freeSlot, NOW + 4);
    expect(r3.ok).toBe(true);
    g = r3.data;
    expect(tabletopChildrenOf(g.placements, table.placementId)).toHaveLength(3);
    const full = nearestTabletopSlot(g, bakery, 'plant_cactus', table.placementId, 0, 0);
    expect(full.ok).toBe(false);
    expect(full.reason).toBe('occupied');
    expect(checkInvariants(g)).toEqual([]);
  });

  it('상판에 올릴 수 없는 아이템·가구·잘못된 자리는 거부한다', () => {
    const g = unlock(baseGame(), 'cake_model');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    const chair = placementOf(g, 'chair_pink');
    const dough = placementOf(g, 'dough_table');

    expect(canPlaceTabletop(g, bakery, 'chair_pink', table.placementId, 0)).toMatchObject({ ok: false, reason: 'wrong_surface' });
    expect(canPlaceTabletop(g, bakery, 'rug_flower', table.placementId, 0)).toMatchObject({ ok: false, reason: 'wrong_surface' });
    expect(canPlaceTabletop(g, bakery, 'table_long', table.placementId, 0)).toMatchObject({ ok: false, reason: 'wrong_surface' });
    expect(canPlaceTabletop(g, bakery, 'cake_model', chair.placementId, 0)).toMatchObject({ ok: false, reason: 'host_invalid' });
    expect(canPlaceTabletop(g, bakery, 'cake_model', 'no-such-host', 0)).toMatchObject({ ok: false, reason: 'no_host' });
    expect(canPlaceTabletop(g, bakery, 'cake_model', table.placementId, 99)).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(canPlaceTabletop(g, bakery, 'cake_model', table.placementId, -1)).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    // 반죽대(상판 있는 작업대)에도 올릴 수 있다
    expect(canPlaceTabletop(g, bakery, 'cake_model', dough.placementId, 0).ok).toBe(true);
    // 다른 가게 건물 id 로는 못 올린다
    const floristId = g.buildings.find((b) => b.jobId === 'florist')!.id;
    expect(canPlaceTabletop(g, floristId, 'cake_model', table.placementId, 0)).toMatchObject({ ok: false, reason: 'host_invalid' });
    // 상판이 없는 잠긴 소품은 not_unlocked
    expect(canPlaceTabletop(g, bakery, 'teddy', table.placementId, 0)).toMatchObject({ ok: false, reason: 'not_unlocked' });
  });

  it('상판 위 소품은 바닥 칸을 막지 않고, 바닥 배치와 서로 간섭하지 않는다', () => {
    let g = unlock(baseGame(), 'cake_model');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    const cake = ttOf(g, 'cake_model');
    // 소품의 x,y 를 그대로 쓴 바닥 가구도 겹치지 않는다
    expect(placementCollides([cake], bakery, ITEM_BY_ID.chair_pink, cake.x, cake.y, 0 as Rotation, 'floor')).toBe(false);
    // 바닥 배치로 케이크 모형을 빈 칸(4,4)에 놓는 것은 그대로 가능
    const floorAdd = addPlacement(g, bakery, 'cake_model', 4, 4, 0, 'floor', NOW + 2);
    expect(floorAdd.ok).toBe(true);
    expect(floorAdd.placement!.surfaceId).toBe('floor');
    expect(floorAdd.placement!.hostPlacementId).toBeUndefined();
    // 바닥에 놓은 케이크는 그 칸을 막고, 탁자 위 케이크는 막지 않는다 (탁자 위 소품은 바닥 판정에 끼지 않는다)
    expect(canPlace(floorAdd.data, bakery, 'chair_pink', 4, 4, 0, 'floor').reason).toBe('occupied');
    expect(placementCollides([cake], bakery, ITEM_BY_ID.chair_pink, cake.x, cake.y, 0 as Rotation, 'floor')).toBe(false);
  });

  it('탁자를 옮기면 위에 올린 소품도 함께 따라 움직인다 (저장 x,y·자리 연결 유지)', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round'); // (7,2)
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 1, NOW + 2).data;
    const kidsBefore = tabletopChildrenOf(g.placements, table.placementId);
    expect(kidsBefore).toHaveLength(2);

    const moved = movePlacement(g, table.placementId, 4, 4, undefined, NOW + 3);
    expect(moved.ok, moved.reason).toBe(true);
    g = moved.data;
    const movedTable = g.placements.find((p) => p.placementId === table.placementId)!;
    expect([movedTable.x, movedTable.y]).toEqual([4, 4]);
    const kidsAfter = tabletopChildrenOf(g.placements, table.placementId);
    expect(kidsAfter.map((k) => k.placementId)).toEqual(kidsBefore.map((k) => k.placementId));
    for (const k of kidsAfter) {
      const before = kidsBefore.find((b) => b.placementId === k.placementId)!;
      expect(k.x).toBe(4);
      expect(k.y).toBe(4);
      expect(k.hostPlacementId).toBe(before.hostPlacementId);
      expect(k.tabletopSlot).toBe(before.tabletopSlot);
    }
    // 옮긴 뒤에도 소품이 놓인 화면 위치는 새 탁자 위치 기준으로 계산된다 — 자리 연결이 살아 있다
    expect(tabletopHostOf(g.placements, kidsAfter[0])?.placementId).toBe(table.placementId);
  });

  it('탁자를 돌리면 위 소품은 자리(연결)를 유지한 채 상판 좌표를 따라 반전해 그려진다', () => {
    let g = unlock(baseGame(), 'cake_model');
    const bakery = bakerId(g);
    const counter = placementOf(g, 'counter'); // 2x1, 회전 가능 (5,1)
    g = addTabletopPlacement(g, bakery, 'cake_model', counter.placementId, 0, NOW + 1).data;
    const rot = rotatePlacement(g, counter.placementId, NOW + 2);
    expect(rot.ok, rot.reason).toBe(true);
    g = rot.data;
    const rotated = g.placements.find((p) => p.placementId === counter.placementId)!;
    expect(rotated.rotation).toBe(90);
    const cake = ttOf(g, 'cake_model');
    expect(cake.hostPlacementId).toBe(counter.placementId);
    expect(tabletopHostOf(g.placements, cake)?.placementId).toBe(counter.placementId);
    // 상판 좌표: 90도 회전은 좌우 반전 — 같은 자리(u,v)가 중심 반대편에 그려진다
    const st = ITEM_BY_ID.counter.surfaceTop!;
    const box: HostSpriteBox = { cx: 500, bottom: 300, w: 128, h: 133, flipped: true };
    const s = st.slots[cake.tabletopSlot ?? 0];
    const pt = surfaceTopPoint(st, box, s.u, s.v);
    expect(pt.x).toBeCloseTo(2 * box.cx - surfaceTopPoint(st, { ...box, flipped: false }, s.u, s.v).x, 6);
  });

  it('탁자를 치우면 위 소품도 함께 치워지고, 소품만 치우면 탁자는 남는다', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 1, NOW + 2).data;
    const cakeId = ttOf(g, 'cake_model').placementId;
    const tulipId = ttOf(g, 'plant_tulip').placementId;

    // 소품만 치우기 → 탁자·다른 소품은 남는다
    const afterChild = removePlacement(g, cakeId, NOW + 3);
    expect(afterChild.placements.some((p) => p.placementId === cakeId)).toBe(false);
    expect(afterChild.placements.some((p) => p.placementId === table.placementId)).toBe(true);
    expect(afterChild.placements.some((p) => p.placementId === tulipId)).toBe(true);

    // 탁자를 치우면 위 소품도 함께 사라진다 (도크에는 그대로 남아 다시 놓을 수 있다)
    const afterHost = removePlacement(g, table.placementId, NOW + 4);
    expect(afterHost.placements.some((p) => p.placementId === table.placementId)).toBe(false);
    expect(afterHost.placements.some((p) => p.placementId === cakeId || p.placementId === tulipId)).toBe(false);
    expect(afterHost.placements.filter((p) => p.buildingId === bakery && p.surfaceId === 'table')).toHaveLength(0);
    expect(checkInvariants(afterHost)).toEqual([]);
  });

  it('상판 위 소품을 다른 자리로·다른 탁자 위로 옮길 수 있고, 찬 자리로는 못 옮긴다', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip', 'table_long');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 1, NOW + 2).data;
    const cakeId = ttOf(g, 'cake_model').placementId;

    // 같은 탁자의 빈 자리 2번으로 이동
    const moved = moveTabletopPlacement(g, cakeId, table.placementId, 2, NOW + 3);
    expect(moved.ok, moved.reason).toBe(true);
    g = moved.data;
    expect(g.placements.find((p) => p.placementId === cakeId)!.tabletopSlot).toBe(2);
    // 이미 찬 자리(1번 = 튤립)로는 못 간다
    const blocked = moveTabletopPlacement(g, cakeId, table.placementId, 1, NOW + 4);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe('occupied');
    // 자기 자리로 다시 끌어 놓는 것(같은 자리)은 ok
    expect(moveTabletopPlacement(g, cakeId, table.placementId, 2, NOW + 5).ok).toBe(true);

    // 새 긴 테이블을 빈 곳(2,4)에 놓고 그 위로 옮긴다
    const added = addPlacement(g, bakery, 'table_long', 2, 4, 0, 'floor', NOW + 6);
    expect(added.ok, added.reason).toBe(true);
    g = added.data;
    const longTable = added.placement!;
    const picked = nearestTabletopSlot(g, bakery, 'cake_model', longTable.placementId, 0.5, 0);
    expect(picked.ok).toBe(true);
    const moved2 = moveTabletopPlacement(g, cakeId, longTable.placementId, picked.slot, NOW + 7);
    expect(moved2.ok, moved2.reason).toBe(true);
    g = moved2.data;
    const cake = g.placements.find((p) => p.placementId === cakeId)!;
    expect(cake.hostPlacementId).toBe(longTable.placementId);
    expect(cake.x).toBe(2);
    expect(cake.y).toBe(4);
    // 바닥 배치를 상판 위로 옮기는 것도 같은 함수로 된다 (moveTabletopPlacement 는 상판 소품만 받는다)
    expect(moveTabletopPlacement(g, table.placementId, longTable.placementId, 0, NOW + 8)).toMatchObject({ ok: false, reason: 'wrong_surface' });
  });

  it('기본 배치로 되돌리면 탁자 위 소품도 함께 정리된다', () => {
    let g = unlock(baseGame(), 'cake_model');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    const reset = resetLayout(g, bakery, 1, NOW + 2);
    expect(reset.placements.filter((p) => p.buildingId === bakery && p.surfaceId === 'table')).toHaveLength(0);
    // 기본 배치의 탁자·카운터·반죽대는 그대로 있다
    expect(reset.placements.filter((p) => p.buildingId === bakery).map((p) => p.itemId)).toContain('table_round');
  });
});

describe('탁자 위 소품 — 스토어(되돌리기·다시)', () => {
  it('추가 → 탁자 이동 → 탁자 치우기를 되돌리기/다시로 오간다', async () => {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
    const g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    await saveGame(db, g, { expectedRevision: 0 });
    useGame.setState({ screen: 'title', modal: null, data: null, history: { past: [], future: [] }, selectedPlacementId: null, activeJobId: 'baker' });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    useGame.getState().enterInterior('baker');
    const st = () => useGame.getState();
    const table = st().data!.placements.find((p) => p.itemId === 'table_round')!;

    expect(await st().addTabletopPlacement('cake_model', table.placementId, 0)).toBe(true);
    expect(await st().addTabletopPlacement('plant_tulip', table.placementId, 1)).toBe(true);
    expect(await st().addTabletopPlacement('plant_tulip', table.placementId, 1)).toBe(false); // 찬 자리
    const ttCount = () => st().data!.placements.filter((p) => p.surfaceId === 'table' && p.hostPlacementId === table.placementId).length;
    expect(ttCount()).toBe(2);

    // 탁자 이동 → 소품도 따라움 (되돌리기 한 번에 둘 다 돌아온다)
    expect(await st().movePlacement(table.placementId, 4, 4)).toBe(true);
    expect(st().data!.placements.find((p) => p.placementId === table.placementId)).toMatchObject({ x: 4, y: 4 });
    await st().undoPlacement();
    expect(st().data!.placements.find((p) => p.placementId === table.placementId)).toMatchObject({ x: 7, y: 2 });
    await st().redoPlacement();
    expect(st().data!.placements.find((p) => p.placementId === table.placementId)).toMatchObject({ x: 4, y: 4 });

    // 탁자 위 소품을 고른 채 탁자를 치우면 선택도 풀리고, 되돌리기로 탁자+소품이 되살아난다
    const cakeId = st().data!.placements.find((p) => p.itemId === 'cake_model' && p.surfaceId === 'table')!.placementId;
    st().selectPlacement(cakeId);
    await st().removePlacement(table.placementId);
    expect(st().selectedPlacementId).toBeNull();
    expect(st().data!.placements.some((p) => p.placementId === table.placementId || p.placementId === cakeId)).toBe(false);
    await st().undoPlacement();
    expect(st().data!.placements.some((p) => p.placementId === table.placementId)).toBe(true);
    expect(ttCount()).toBe(2);

    // 소품을 다른 자리로 옮기고 되돌리기
    const tulipId = st().data!.placements.find((p) => p.itemId === 'plant_tulip' && p.surfaceId === 'table')!.placementId;
    expect(await st().movePlacementToTabletop(tulipId, table.placementId, 2)).toBe(true);
    expect(st().data!.placements.find((p) => p.placementId === tulipId)!.tabletopSlot).toBe(2);
    await st().undoPlacement();
    expect(st().data!.placements.find((p) => p.placementId === tulipId)!.tabletopSlot).toBe(1);

    useGame.setState({ screen: 'title', data: null, history: { past: [], future: [] }, selectedPlacementId: null });
  });
});

describe('탁자 위 소품 — 하위 호환(저장·마이그레이션·백업)', () => {
  it('옛 저장(상판 필드 없음)은 마이그레이션에서 그대로다 — 레코드 모양·참조가 바뀌지 않는다', () => {
    const g = baseGame();
    for (const p of g.placements) {
      expect(p.hostPlacementId).toBeUndefined();
      expect(p.tabletopSlot).toBeUndefined();
    }
    const migrated = migrateGameData(g);
    expect(migrated.placements).toEqual(g.placements); // 배치 레코드는 한 글자도 바뀌지 않는다
    expect(migrated.placements.some((p) => p.surfaceId === 'table')).toBe(false);
    expect(checkInvariants(migrated)).toEqual([]);
    // 옛 저장의 바닥·벽 배치 판정도 그대로다
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    expect(canPlace(g, bakery, 'chair_pink', table.x, table.y, 0, 'floor').reason).toBe('occupied');
  });

  it('탁자 위 소품이 IndexedDB 저장→불러오기 왕복에서 필드가 그대로 보존된다', async () => {
    const db = makeTestDb('my-town-tabletop-test');
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 2, NOW + 2).data;
    await saveGame(db, g);
    const loaded = await loadGame(db, 1);
    expect(loaded).not.toBeNull();
    const cake = ttOf(loaded!, 'cake_model');
    const tulip = ttOf(loaded!, 'plant_tulip');
    expect(cake).toMatchObject({ surfaceId: 'table', hostPlacementId: table.placementId, tabletopSlot: 0 });
    expect(tulip).toMatchObject({ surfaceId: 'table', hostPlacementId: table.placementId, tabletopSlot: 2 });
    expect(loaded!.placements.filter((p) => p.surfaceId === 'table')).toHaveLength(2);
    await db.delete();
  });

  it('백업 내보내기→검증→가져오기에서 받침 가구 연결(hostPlacementId)이 새 배치 ID로 다시 이어진다', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 1, NOW + 2).data;

    const backup = buildBackup(g, NOW + 3);
    const parsed = parseBackupText(JSON.stringify(backup), { targetSlotId: 2 });
    expect(parsed.ok, parsed.errors.join(',')).toBe(true);

    const imported = importBackupToData(parsed.backup!, 2, NOW + 4);
    const tt = imported.placements.filter((p) => p.surfaceId === 'table');
    expect(tt).toHaveLength(2);
    for (const p of tt) {
      const host = imported.placements.find((h) => h.placementId === p.hostPlacementId);
      expect(host, `host of ${p.itemId}`).toBeTruthy();
      expect(host!.itemId).toBe('table_round');
      expect(host!.surfaceId).toBe('floor');
      // 새 ID 로 바뀌었고 옛 ID 와 다르다
      expect(host!.placementId).not.toBe(table.placementId);
      expect(host!.placementId).toMatch(/^pl-s2-/);
    }
    expect(checkInvariants(imported)).toEqual([]);
    // 가져온 뒤에도 그 위 소품이 대표받침으로 인식된다
    expect(tabletopHostOf(imported.placements, tt[0])?.itemId).toBe('table_round');
  });

  it('탁자 위 소품 연결이 깨진 백업은 검증에서 이유를 알려 준다', () => {
    let g = unlock(baseGame(), 'cake_model');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    const backup = buildBackup(g, NOW + 2);

    const badHost = JSON.parse(JSON.stringify(backup));
    const tt = badHost.data.placements.find((p: Placement) => p.surfaceId === 'table');
    tt.hostPlacementId = 'no-such-host';
    expect(validateBackupObject(badHost).ok).toBe(false);
    expect(validateBackupObject(badHost).errors.join(' ')).toContain('탁자 위 소품');

    const badSlot = JSON.parse(JSON.stringify(backup));
    badSlot.data.placements.find((p: Placement) => p.surfaceId === 'table').tabletopSlot = 9;
    expect(validateBackupObject(badSlot).ok).toBe(false);

    const badItem = JSON.parse(JSON.stringify(backup));
    badItem.data.placements.find((p: Placement) => p.surfaceId === 'table').itemId = 'chair_pink';
    expect(validateBackupObject(badItem).ok).toBe(false);
  });

  it('받침 가구가 사라진 유령 상판 배치는 마이그레이션에서 정리되고, 정상 배치는 그대로다', () => {
    let g = unlock(baseGame(), 'cake_model', 'plant_tulip');
    const bakery = bakerId(g);
    const table = placementOf(g, 'table_round');
    g = addTabletopPlacement(g, bakery, 'cake_model', table.placementId, 0, NOW + 1).data;
    g = addTabletopPlacement(g, bakery, 'plant_tulip', table.placementId, 1, NOW + 2).data;
    const cake = ttOf(g, 'cake_model');
    const tulip = ttOf(g, 'plant_tulip');

    // 정상 저장은 바뀐 것이 없다
    expect(normalizeTabletopPlacements(g.placements).changed).toBe(false);
    expect(migrateGameData(g).placements).toEqual(g.placements);

    // 받침 가구를 지우고 소품만 남긴 손상 저장 → 유령 소품을 정리한다
    const orphaned: GameData = {
      ...g,
      placements: g.placements.filter((p) => p.placementId !== table.placementId),
    };
    const fixed = migrateGameData(orphaned);
    expect(fixed.placements.some((p) => p.placementId === cake.placementId)).toBe(false);
    expect(fixed.placements.some((p) => p.placementId === tulip.placementId)).toBe(false);
    expect(checkInvariants(fixed)).toEqual([]);

    // 자리 번호가 범위 밖이면 빈 자리로 옮겨 살린다
    const badSlot: GameData = {
      ...g,
      placements: g.placements.map((p) => (p.placementId === cake.placementId ? { ...p, tabletopSlot: 99 } : p)),
    };
    const healed = migrateGameData(badSlot);
    const healedCake = healed.placements.find((p) => p.placementId === cake.placementId)!;
    expect(healedCake.tabletopSlot).toBe(0); // 범위 밖 자리 → 빈 자리(0번)로 살려 낸다
    expect(healed.placements.filter((p) => p.surfaceId === 'table').map((p) => p.tabletopSlot).sort()).toEqual([0, 1]);
    // 같은 자리를 두 소품이 차지하면 뒤의 하나를 다른 빈 자리로 옮긴다
    const dupSlot: GameData = {
      ...g,
      placements: g.placements.map((p) => (p.placementId === tulip.placementId ? { ...p, tabletopSlot: 0 } : p)),
    };
    const healedDup = migrateGameData(dupSlot);
    const slots = healedDup.placements.filter((p) => p.surfaceId === 'table').map((p) => p.tabletopSlot).sort();
    expect(slots).toEqual([0, 1]);
  });
});
