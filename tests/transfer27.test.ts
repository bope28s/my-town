/**
 * 12-27 검수 리포트 P1-1 회귀 검사 — 겸용 소품을 바닥 ↔ 탁자(상판) 양방향으로 옮긴다.
 * (검수 리포트의 tests/transfer27.test.ts 를 이 저장소 형식에 맞춰 옮겼다)
 */
import { expect, it } from 'vitest';
import { TABLETOP_HOST_IDS, TABLETOP_PROP_IDS, ITEM_BY_ID } from '../src/data/catalog';
import { addPlacement, createInitialGame, unlockItem, movePlacement, canPlace, checkInvariants } from '../src/domain/logic';
import { addTabletopPlacement, moveTabletopPlacement } from '../src/domain/tabletop';
import { defaultAppearanceForJob } from '../src/domain/jobOutfit';

it('겸용 소품을 바닥과 상판 사이에서 양방향으로 옮긴다', () => {
  const g = createInitialGame(1, '별마을', 'baker', '단비', defaultAppearanceForJob('baker'));
  g.village.coins = 5000;
  let cases = 0;
  let up = 0;
  let down = 0;
  for (const hostId of TABLETOP_HOST_IDS) {
    const host = g.placements.find((p) => p.itemId === hostId)!;
    expect(host, hostId).toBeDefined();
    for (const prop of TABLETOP_PROP_IDS) {
      const d = g.itemUnlocks.some((u) => u.itemId === prop) ? g : unlockItem(g, prop).data;
      const bid = host.buildingId;
      const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)] as [number, number]);
      const [x, y] = cells.find(([a, b]) => canPlace(d, bid, prop, a, b, 0, 'floor').ok)!;
      const f = addPlacement(d, bid, prop, x, y, 0, 'floor');
      expect(f.ok).toBe(true);
      for (const slot of ITEM_BY_ID[hostId].surfaceTop!.slots.keys()) {
        const a = moveTabletopPlacement(f.data, f.placement!.placementId, host.placementId, slot);
        const t = addTabletopPlacement(d, bid, prop, host.placementId, slot);
        expect(t.ok).toBe(true);
        const b = movePlacement(t.data, t.placement!.placementId, x, y, 0);
        const on = a.data.placements.find((p) => p.placementId === f.placement!.placementId)!;
        const off = b.data.placements.find((p) => p.placementId === t.placement!.placementId)!;
        if (a.ok && on.surfaceId === 'table' && on.hostPlacementId === host.placementId && on.tabletopSlot === slot) up += 1;
        if (b.ok && off.surfaceId === 'floor' && off.hostPlacementId === undefined && off.tabletopSlot === undefined && off.x === x && off.y === y) down += 1;
        expect(movePlacement(t.data, t.placement!.placementId, host.x, host.y, 0).ok).toBe(false);
        expect(moveTabletopPlacement(t.data, t.placement!.placementId, host.placementId, 99).ok).toBe(false);
        expect(checkInvariants(a.data)).toEqual([]);
        expect(checkInvariants(b.data)).toEqual([]);
        cases += 1;
      }
    }
  }
  expect(cases).toBeGreaterThan(0);
  expect([up, down]).toEqual([cases, cases]);
});
