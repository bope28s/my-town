import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { makeTestDb } from '../src/db/db';
import {
  deleteSlot,
  exportBackupText,
  importBackupText,
  listSlotSummaries,
  loadGame,
  saveGame,
} from '../src/db/repository';
import {
  addPlacement,
  applyMissionCompletion,
  buildBackup,
  createInitialGame,
  deleteWork,
  unlockItem,
} from '../src/domain/logic';
import type { BakerWorkPayload, ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#ffe1c4',
  hairStyle: 'bob',
  hairColor: '#8b5a3c',
  outfitStyle: 'dress',
  outfitColor: '#ff9db8',
};
const PAYLOAD: BakerWorkPayload = {
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
  ],
  fillings: ['strawberry'],
  bake: 'perfect',
  bakeMeter: 0.5,
  icing: 'pink',
  icingStyle: 'smooth',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
};

let dbCounter = 0;
function freshDb() {
  dbCounter += 1;
  return makeTestDb(`my-town-test-${Date.now()}-${dbCounter}-${Math.floor(Math.random() * 1e6)}`);
}

describe('Dexie(IndexedDB) 저장소 — 저장·복원·슬롯 독립성', () => {
  it('빈 저장소는 슬롯 3개가 모두 비어 있다', async () => {
    const db = freshDb();
    const sums = await listSlotSummaries(db);
    expect(sums.map((s) => s.slotId)).toEqual([1, 2, 3]);
    expect(sums.every((s) => !s.exists)).toBe(true);
    expect(await loadGame(db, 1)).toBeNull();
    await db.close();
  });

  it('저장한 마을을 그대로 복원한다', async () => {
    const db = freshDb();
    let g = createInitialGame(1, '몽글 마을', 'baker', '별이', APP, 1000);
    g = unlockItem(g, 'stool', 1100).data;
    g = addPlacement(g, g.buildings[0].id, 'table_long', 4, 4, 0, 'floor', 1200).data;
    g = applyMissionCompletion(g, {
      missionId: g.missions[0].id,
      work: { title: '분홍 딸기 쿠키', payload: PAYLOAD },
      now: 1300,
    }).data;
    await saveGame(db, g);
    const loaded = await loadGame(db, 1);
    expect(loaded).not.toBeNull();
    expect(loaded!.village.name).toBe('몽글 마을');
    expect(loaded!.village.coins).toBe(g.village.coins);
    expect(loaded!.itemUnlocks).toHaveLength(g.itemUnlocks.length);
    expect(loaded!.placements).toHaveLength(g.placements.length);
    expect(loaded!.works).toHaveLength(1);
    expect(loaded!.works[0].title).toBe('분홍 딸기 쿠키');
    expect(loaded!.missions[0].status).toBe('completed');
    expect(loaded!.residents).toHaveLength(g.residents.length);
    expect(loaded!.settings.slotId).toBe(1);
    const sums = await listSlotSummaries(db);
    expect(sums[0]).toMatchObject({ exists: true, villageName: '몽글 마을', residentName: '별이', workCount: 1, coins: g.village.coins, jobId: 'baker' });
    expect(sums[1].exists).toBe(false);
    await db.close();
  });

  it('같은 슬롯을 다시 저장하면 이전 레코드가 깔끔히 교체된다', async () => {
    const db = freshDb();
    let g = createInitialGame(1, '마을', 'baker', '별이', APP);
    g = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '작품1', payload: PAYLOAD } }).data;
    const workId = g.works[0].id;
    await saveGame(db, g);
    expect((await loadGame(db, 1))!.works).toHaveLength(1);
    // 작품 삭제 후 다시 저장 → 저장소에서도 사라져야 한다
    g = deleteWork(g, workId);
    await saveGame(db, g);
    const loaded = await loadGame(db, 1);
    expect(loaded!.works).toHaveLength(0);
    await db.close();
  });

  it('슬롯 3개는 서로 영향을 주지 않는다', async () => {
    const db = freshDb();
    const g1 = createInitialGame(1, '첫 마을', 'baker', '하늘이', APP);
    const g2 = createInitialGame(2, '둘째 마을', 'baker', '콩이', APP);
    const g3 = createInitialGame(3, '셋째 마을', 'baker', '루루', APP);
    await saveGame(db, g1);
    await saveGame(db, g2);
    await saveGame(db, g3);
    // 슬롯 2만 바꿔 저장
    const g2b = { ...g2, village: { ...g2.village, coins: 999 } };
    await saveGame(db, g2b);
    expect((await loadGame(db, 1))!.village.name).toBe('첫 마을');
    expect((await loadGame(db, 1))!.village.coins).toBe(150);
    expect((await loadGame(db, 2))!.village.coins).toBe(999);
    expect((await loadGame(db, 3))!.village.name).toBe('셋째 마을');
    await db.close();
  });

  it('슬롯을 지우면 그 슬롯의 모든 레코드가 사라지고 다른 슬롯은 남는다', async () => {
    const db = freshDb();
    const g1 = createInitialGame(1, '첫 마을', 'baker', '하늘이', APP);
    const g2 = createInitialGame(2, '둘째 마을', 'baker', '콩이', APP);
    await saveGame(db, g1);
    await saveGame(db, g2);
    await deleteSlot(db, 1);
    expect(await loadGame(db, 1)).toBeNull();
    expect(await db.slots.get(1)).toBeUndefined();
    expect(await db.villages.get(g1.village.id)).toBeUndefined();
    expect(await db.placements.where('villageId').equals(g1.village.id).count()).toBe(0);
    expect(await db.works.where('villageId').equals(g1.village.id).count()).toBe(0);
    expect((await loadGame(db, 2))!.village.name).toBe('둘째 마을');
    await db.close();
  });

  it('백업 내보내기 → 다른 슬롯으로 가져오기 (덮어쓰기, 다른 슬롯 보존)', async () => {
    const db = freshDb();
    let g1 = createInitialGame(1, '반짝 마을', 'baker', '하늘이', APP, 1000);
    g1 = unlockItem(g1, 'stool', 1100).data;
    g1 = applyMissionCompletion(g1, { missionId: g1.missions[0].id, work: { title: '별쿠키', payload: PAYLOAD }, now: 1200 }).data;
    await saveGame(db, g1);
    const g3 = createInitialGame(3, '셋째 마을', 'baker', '루루', APP);
    await saveGame(db, g3);
    const g2old = createInitialGame(2, '옛 마을', 'baker', '콩이', APP);
    await saveGame(db, g2old);

    const text = await exportBackupText(db, 1);
    expect(text.length).toBeGreaterThan(200);
    const res = await importBackupText(db, text, 2);
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.data!.village.name).toBe('반짝 마을');
    // 슬롯 2가 새 내용으로 완전히 바뀌었다 (옛 마을 흔적 없음)
    const loaded2 = await loadGame(db, 2);
    expect(loaded2!.village.name).toBe('반짝 마을');
    expect(loaded2!.village.id).toBe('v-s2');
    expect(loaded2!.works).toHaveLength(1);
    expect(loaded2!.works[0].title).toBe('별쿠키');
    expect(loaded2!.itemUnlocks.some((u) => u.itemId === 'stool')).toBe(true);
    // 옛 슬롯 2의 레코드는 남아 있지 않다 (마을 레코드는 새 내용으로 덮어써짐)
    expect((await db.villages.get(g2old.village.id))!.name).toBe('반짝 마을');
    expect(await db.residents.get('r-s2-player')).toBeUndefined();
    const worksInSlot2 = await db.works.where('villageId').equals('v-s2').toArray();
    expect(worksInSlot2.map((w) => w.title)).toEqual(['별쿠키']);
    // 슬롯 1, 3은 그대로
    expect((await loadGame(db, 1))!.village.name).toBe('반짝 마을');
    expect((await loadGame(db, 3))!.village.name).toBe('셋째 마을');
    await db.close();
  });

  it('잘못된 백업 파일은 저장소를 건드리지 않고 거부한다', async () => {
    const db = freshDb();
    const g = createInitialGame(1, '지켜질 마을', 'baker', '하늘이', APP);
    await saveGame(db, g);
    const bad1 = await importBackupText(db, '{"hello":"world"}', 1);
    expect(bad1.ok).toBe(false);
    expect(bad1.errors.length).toBeGreaterThan(0);
    const tampered = JSON.parse(JSON.stringify(buildBackup(g)));
    tampered.data.village.coins = -999;
    const bad2 = await importBackupText(db, JSON.stringify(tampered), 1);
    expect(bad2.ok).toBe(false);
    const still = await loadGame(db, 1);
    expect(still!.village.name).toBe('지켜질 마을');
    expect(still!.village.coins).toBe(150);
    await db.close();
  });
});
