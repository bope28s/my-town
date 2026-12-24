import type { TownDatabase } from './db';
import type { GameData, SlotId, SlotSummary } from '../domain/types';
import {
  buildBackup,
  importBackupToData,
  migrateGameData,
  parseBackupText,
  cleanName,
} from '../domain/logic';
import { protagonistOf } from '../domain/firstJob';
import { JOB_BY_ID } from '../data/jobs';

const ALL_TABLES = (db: TownDatabase) => [
  db.slots,
  db.villages,
  db.residents,
  db.jobProgress,
  db.itemUnlocks,
  db.buildings,
  db.placements,
  db.works,
  db.missions,
  db.settings,
];

/** 같은 슬롯을 연 다른 탭이 먼저 저장했을 때(버전 불일치) 던지는 오류 */
export class SlotConflictError extends Error {
  readonly code = 'SLOT_CONFLICT';
  readonly slotId: SlotId;
  readonly expectedRevision: number;
  readonly actualRevision: number;
  constructor(slotId: SlotId, expectedRevision: number, actualRevision: number) {
    super('다른 탭에서 이 마을이 바뀌었어요. 최신 저장을 불러왔어요.');
    this.name = 'SlotConflictError';
    this.slotId = slotId;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export function isSlotConflictError(err: unknown): err is SlotConflictError {
  return !!err && typeof err === 'object' && (err as { code?: string }).code === 'SLOT_CONFLICT';
}

export interface SaveGameOptions {
  /** 저장 직전에 기대하는 슬롯 버전 — 저장소의 현재 버전과 다르면 덮어쓰지 않고 SlotConflictError 를 던진다 */
  expectedRevision?: number;
}

/**
 * 게임 데이터를 한 트랜잭션으로 저장한다.
 * @returns 저장 후 슬롯 버전(저장할 때마다 1씩 증가)
 */
export async function saveGame(db: TownDatabase, data: GameData, opts?: SaveGameOptions): Promise<number> {
  const villageId = data.village.id;
  const slotId = data.slot.slotId;
  let nextRevision = 0;
  await db.transaction('rw', ALL_TABLES(db), async () => {
    const existing = await db.slots.get(slotId);
    const actualRevision = existing ? (existing.revision ?? 0) : 0;
    if (opts?.expectedRevision !== undefined && opts.expectedRevision !== actualRevision) {
      throw new SlotConflictError(slotId, opts.expectedRevision, actualRevision);
    }
    nextRevision = actualRevision + 1;
    // 서로 다른 테이블의 요청은 한 트랜잭션 안에서 동시에 보낸다 (기기 저장 속도 개선)
    await Promise.all([
      db.slots.put({ ...data.slot, slotId, villageId, revision: nextRevision }),
      db.settings.put({ ...data.settings, slotId }),
      db.villages.put({ ...data.village, slotId }),
      (async () => {
        await db.residents.where('villageId').equals(villageId).delete();
        await db.residents.bulkPut(data.residents);
      })(),
      (async () => {
        await db.jobProgress.where('villageId').equals(villageId).delete();
        await db.jobProgress.bulkPut(data.jobProgress);
      })(),
      (async () => {
        await db.itemUnlocks.where('villageId').equals(villageId).delete();
        await db.itemUnlocks.bulkPut(data.itemUnlocks);
      })(),
      (async () => {
        await db.buildings.where('villageId').equals(villageId).delete();
        await db.buildings.bulkPut(data.buildings);
      })(),
      (async () => {
        await db.placements.where('villageId').equals(villageId).delete();
        await db.placements.bulkPut(data.placements);
      })(),
      (async () => {
        await db.works.where('villageId').equals(villageId).delete();
        await db.works.bulkPut(data.works);
      })(),
      (async () => {
        await db.missions.where('villageId').equals(villageId).delete();
        await db.missions.bulkPut(data.missions);
      })(),
    ]);
  });
  return nextRevision;
}

export async function loadGame(db: TownDatabase, slotId: SlotId): Promise<GameData | null> {
  const slot = await db.slots.get(slotId);
  if (!slot) return null;
  const village = await db.villages.get(slot.villageId);
  if (!village) return null;
  const villageId = village.id;
  const [residents, jobProgress, itemUnlocks, buildings, placements, works, missions, settings] = await Promise.all([
    db.residents.where('villageId').equals(villageId).toArray(),
    db.jobProgress.where('villageId').equals(villageId).toArray(),
    db.itemUnlocks.where('villageId').equals(villageId).toArray(),
    db.buildings.where('villageId').equals(villageId).toArray(),
    db.placements.where('villageId').equals(villageId).toArray(),
    db.works.where('villageId').equals(villageId).toArray(),
    db.missions.where('villageId').equals(villageId).toArray(),
    db.settings.get(slotId),
  ]);
  if (!settings) return null;
  // 예전 저장에 없던 revision 은 0 으로 본다
  const slotWithRev = { ...slot, revision: slot.revision ?? 0 };
  return migrateGameData({ slot: slotWithRev, village, residents, jobProgress, itemUnlocks, buildings, placements, works, missions, settings });
}

export async function listSlotSummaries(db: TownDatabase): Promise<SlotSummary[]> {
  const out: SlotSummary[] = [];
  for (const slotId of [1, 2, 3] as SlotId[]) {
    const game = await loadGame(db, slotId).catch(() => null);
    if (!game) {
      out.push({ slotId, exists: false, villageName: '', residentName: '', day: 1, coins: 0, tier: 1, workCount: 0, updatedAt: 0, jobId: null });
      continue;
    }
    const player = protagonistOf(game) ?? game.residents[0];
    out.push({
      slotId,
      exists: true,
      villageName: game.village.name,
      residentName: player?.name ?? '',
      day: game.village.day,
      coins: game.village.coins,
      tier: game.village.tier,
      workCount: game.works.length,
      updatedAt: game.slot.updatedAt,
      jobId: player?.jobId ?? null,
    });
  }
  return out;
}

export async function deleteSlot(db: TownDatabase, slotId: SlotId): Promise<void> {
  await db.transaction('rw', ALL_TABLES(db), async () => {
    const slot = await db.slots.get(slotId);
    if (slot) {
      const villageId = slot.villageId;
      await Promise.all([
        db.residents.where('villageId').equals(villageId).delete(),
        db.jobProgress.where('villageId').equals(villageId).delete(),
        db.itemUnlocks.where('villageId').equals(villageId).delete(),
        db.buildings.where('villageId').equals(villageId).delete(),
        db.placements.where('villageId').equals(villageId).delete(),
        db.works.where('villageId').equals(villageId).delete(),
        db.missions.where('villageId').equals(villageId).delete(),
        db.villages.delete(villageId),
      ]);
    }
    await Promise.all([db.settings.delete(slotId), db.slots.delete(slotId)]);
  });
}

export async function exportBackupText(db: TownDatabase, slotId: SlotId): Promise<string> {
  const game = await loadGame(db, slotId);
  if (!game) throw new Error('내보낼 저장 슬롯이 없어요.');
  const backup = buildBackup(game);
  return JSON.stringify(backup, null, 2);
}

export interface ImportResult {
  ok: boolean;
  errors: string[];
  data?: GameData;
}

export async function importBackupText(db: TownDatabase, text: string, targetSlotId: SlotId, opts?: { legacySize?: boolean }): Promise<ImportResult> {
  const parsed = parseBackupText(text, { targetSlotId, legacySize: opts?.legacySize });
  if (!parsed.ok || !parsed.backup) return { ok: false, errors: parsed.errors };
  const data = migrateGameData(importBackupToData(parsed.backup, targetSlotId));
  try {
    await saveGame(db, data);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : '저장에 실패했어요.'] };
  }
  // 저장 완료 검증 — 작품 수는 바뀌지 않지만, 주문 기록은 요약 후 저장되므로 누적 수로 확인한다
  const verify = await loadGame(db, targetSlotId);
  if (!verify || verify.village.name !== data.village.name || verify.works.length !== data.works.length) {
    return { ok: false, errors: ['저장을 확인하지 못했어요.'] };
  }
  return { ok: true, errors: [], data: verify };
}

export async function exportAllSlotsText(db: TownDatabase): Promise<string | null> {
  for (const slotId of [1, 2, 3] as SlotId[]) {
    const game = await loadGame(db, slotId);
    if (game) return exportBackupText(db, slotId);
  }
  return null;
}

export function slotJobName(summary: SlotSummary): string {
  return summary.jobId ? JOB_BY_ID[summary.jobId]?.name ?? '' : '';
}

export { cleanName };
