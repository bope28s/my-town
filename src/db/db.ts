import Dexie, { type Table } from 'dexie';
import type {
  Building,
  ItemUnlock,
  JobProgress,
  Mission,
  Placement,
  Resident,
  SaveSlot,
  Settings,
  Village,
  Work,
} from '../domain/types';

export class TownDatabase extends Dexie {
  slots!: Table<SaveSlot, number>;
  villages!: Table<Village, string>;
  residents!: Table<Resident, string>;
  jobProgress!: Table<JobProgress, string>;
  itemUnlocks!: Table<ItemUnlock, string>;
  buildings!: Table<Building, string>;
  placements!: Table<Placement, string>;
  works!: Table<Work, string>;
  missions!: Table<Mission, string>;
  settings!: Table<Settings, number>;

  constructor(name = 'my-town-db') {
    super(name);
    const stores = {
      slots: 'slotId',
      villages: 'id, slotId',
      residents: 'id, villageId',
      jobProgress: 'id, villageId, jobId',
      itemUnlocks: 'id, villageId, itemId',
      buildings: 'id, villageId, jobId',
      placements: 'placementId, villageId, buildingId',
      works: 'id, villageId, jobId',
      missions: 'id, villageId, jobId, status',
      settings: 'slotId',
    };
    this.version(1).stores(stores);
    // v2 (2026-12-28): 빵집·동물병원 미니게임 전면 개편 — 새 버전 첫 실행 시 예전 저장(마을·작품·진행도)을 깔끔하게 비운다
    this.version(2)
      .stores(stores)
      .upgrade(async (tx) => {
        await Promise.all(
          ['slots', 'villages', 'residents', 'jobProgress', 'itemUnlocks', 'buildings', 'placements', 'works', 'missions', 'settings'].map((t) =>
            tx.table(t).clear(),
          ),
        );
      });
  }
}

let singleton: TownDatabase | null = null;

export function getDb(): TownDatabase {
  if (typeof indexedDB === 'undefined') {
    throw new Error('이 브라우저에서는 저장소(IndexedDB)를 사용할 수 없어요.');
  }
  if (!singleton) singleton = new TownDatabase('my-town-db');
  return singleton;
}

export function makeTestDb(name: string): TownDatabase {
  return new TownDatabase(name);
}
