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
    this.version(1).stores({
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
