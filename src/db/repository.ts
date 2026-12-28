import type { TownDatabase } from './db';
import { SCHEMA_VERSION, type GameData, type SlotId, type SlotSummary } from '../domain/types';
import {
  buildBackup,
  importBackupToData,
  migrateGameData,
  parseBackupText,
  cleanName,
  legacyVillageInstanceIdOf,
  newVillageInstanceId,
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

/** 같은 슬롯을 연 다른 탭이 먼저 저장·삭제했을 때(버전·마을 인스턴스 불일치) 던지는 오류 */
export class SlotConflictError extends Error {
  readonly code = 'SLOT_CONFLICT';
  readonly slotId: SlotId;
  readonly expectedRevision: number;
  readonly actualRevision: number;
  /** 'deleted' = 슬롯이 다른 탭에서 삭제됨 · 'instance' = 슬롯을 지우고 새 마을을 만듦 · 'revision' = 같은 마을을 먼저 저장함 */
  readonly reason: 'deleted' | 'instance' | 'revision';
  readonly expectedInstanceId?: string;
  readonly actualInstanceId?: string | null;
  constructor(
    slotId: SlotId,
    expectedRevision: number,
    actualRevision: number,
    opts?: { reason?: 'deleted' | 'instance' | 'revision'; expectedInstanceId?: string; actualInstanceId?: string | null },
  ) {
    super(
      opts?.reason === 'deleted'
        ? '다른 탭에서 이 마을을 지웠어요. 오래된 화면으로 저장하지 않았어요.'
        : '다른 탭에서 이 마을이 바뀌었어요. 최신 저장을 불러왔어요.',
    );
    this.name = 'SlotConflictError';
    this.slotId = slotId;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
    this.reason = opts?.reason ?? 'revision';
    this.expectedInstanceId = opts?.expectedInstanceId;
    this.actualInstanceId = opts?.actualInstanceId;
  }
}

export function isSlotConflictError(err: unknown): err is SlotConflictError {
  return !!err && typeof err === 'object' && (err as { code?: string }).code === 'SLOT_CONFLICT';
}

export interface SaveGameOptions {
  /** 저장 직전에 기대하는 슬롯 버전 — 저장소의 현재 버전과 다르면 덮어쓰지 않고 SlotConflictError 를 던진다 */
  expectedRevision?: number;
  /** 저장 직전에 기대하는 마을 인스턴스 ID — 슬롯이 지워졌거나 새 마을로 바뀌었으면 SlotConflictError 를 던진다 */
  expectedVillageInstanceId?: string;
  /** 저장 직전에 기대하는 마을 ID — 슬롯 레코드가 다른 마을을 가리키면 덮어쓰지 않는다 */
  expectedVillageId?: string;
  /** 백업 복원 직전에 사용자가 보고 선택한 슬롯 상태 — 빈 슬롯이었는데 새 마을이 생겼거나 다른 마을로 바뀌었으면 덮어쓰지 않는다 */
  expectedSlotState?: SlotExpectation;
  /** 백업 복원처럼 슬롯을 새 마을 인스턴스로 통째로 바꾸는 것이 의도된 쓰기 — 기본 인스턴스 대조를 건너뛴다 */
  replaceVillageInstance?: boolean;
}

/** 삭제·복원 확인창을 연 당시 사용자가 보고 있던 슬롯 상태 */
export interface SlotExpectation {
  slotId: SlotId;
  /** 그때 슬롯이 비어 있었는지 */
  exists: boolean;
  villageId?: string;
  revision?: number;
  villageInstanceId?: string;
}

/** 현재 저장소의 슬롯이 사용자가 보고 있던 상태와 같은지 비교한다(확인창을 연 뒤 다른 탭에서 바뀌었으면 false) */
function slotMatchesExpectation(
  slot: { slotId: SlotId; villageId: string; updatedAt: number; revision?: number; villageInstanceId?: string } | undefined,
  expected: SlotExpectation,
): boolean {
  if (!expected.exists) return !slot;
  if (!slot) return false;
  if (expected.villageId !== undefined && slot.villageId !== expected.villageId) return false;
  if (expected.villageInstanceId !== undefined && instanceIdOfSlot(slot) !== expected.villageInstanceId) return false;
  if (expected.revision !== undefined && (slot.revision ?? 0) !== expected.revision) return false;
  return true;
}

/** 슬롯에 저장된 마을 인스턴스 ID — 예전 저장(villageInstanceId 없음)은 레코드에서 안정적으로 파생한다 */
function instanceIdOfSlot(slot: { slotId: SlotId; villageId: string; updatedAt: number; villageInstanceId?: string }): string {
  return slot.villageInstanceId ?? legacyVillageInstanceIdOf(slot);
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
    const actualInstanceId = existing ? instanceIdOfSlot(existing) : null;
    // 백업 복원: 확인창을 연 뒤 다른 탭에서 빈 슬롯에 새 마을을 만들거나 마을이 바뀌었으면 덮어쓰지 않는다
    if (opts?.expectedSlotState && !slotMatchesExpectation(existing, opts.expectedSlotState)) {
      throw new SlotConflictError(slotId, opts.expectedSlotState.revision ?? 0, actualRevision, {
        reason: existing ? 'instance' : 'deleted',
        expectedInstanceId: opts.expectedSlotState.villageInstanceId,
        actualInstanceId,
      });
    }
    const expectedInstanceId = opts?.expectedVillageInstanceId;
    // 슬롯 삭제·새 마을 생성으로 revision 이 1부터 다시 시작해도 마을 인스턴스 ID 가 다르면 덮어쓰지 않는다
    if (expectedInstanceId !== undefined && expectedInstanceId !== actualInstanceId) {
      throw new SlotConflictError(slotId, opts?.expectedRevision ?? actualRevision, actualRevision, {
        reason: existing ? 'instance' : 'deleted',
        expectedInstanceId,
        actualInstanceId,
      });
    }
    // 모든 쓰기 경로 공통 대조(P0): 데이터에 담긴 마을 인스턴스(data.slot.villageInstanceId)가 슬롯 메타의 인스턴스와
    // 다르면 다른 탭에서 슬롯을 지우고 새 마을을 만든 뒤 옛 화면의 작품·보상으로 저장하려는 것이다 — 호출자가
    // expectedVillageInstanceId 를 빠뜨려도 저장소가 직접 거절한다. (백업 복원처럼 슬롯을 통째로 바꾸는 쓰기만 예외)
    const dataInstanceId = data.slot.villageInstanceId;
    if (
      !opts?.replaceVillageInstance &&
      !opts?.expectedSlotState &&
      dataInstanceId !== undefined &&
      existing &&
      dataInstanceId !== actualInstanceId
    ) {
      throw new SlotConflictError(slotId, opts?.expectedRevision ?? actualRevision, actualRevision, {
        reason: 'instance',
        expectedInstanceId: dataInstanceId,
        actualInstanceId,
      });
    }
    // 마을 ID·인스턴스 대조 — 데이터 안의 마을(village.id)과 슬롯 레코드가 다른 마을을 가리키면 거절한다
    if (existing && opts?.expectedVillageId !== undefined && existing.villageId !== opts.expectedVillageId) {
      throw new SlotConflictError(slotId, opts?.expectedRevision ?? actualRevision, actualRevision, {
        reason: 'instance',
        expectedInstanceId,
        actualInstanceId,
      });
    }
    if (data.village.id !== (existing?.villageId ?? data.village.id) || (data.slot.villageId && data.slot.villageId !== data.village.id)) {
      throw new SlotConflictError(slotId, opts?.expectedRevision ?? actualRevision, actualRevision, {
        reason: 'instance',
        expectedInstanceId,
        actualInstanceId,
      });
    }
    if (opts?.expectedRevision !== undefined && opts.expectedRevision !== actualRevision) {
      throw new SlotConflictError(slotId, opts.expectedRevision, actualRevision, { reason: 'revision', actualInstanceId });
    }
    nextRevision = actualRevision + 1;
    const instanceId = data.slot.villageInstanceId ?? expectedInstanceId ?? newVillageInstanceId();
    // 서로 다른 테이블의 요청은 한 트랜잭션 안에서 동시에 보낸다 (기기 저장 속도 개선)
    await Promise.all([
      db.slots.put({ ...data.slot, slotId, villageId, revision: nextRevision, villageInstanceId: instanceId }),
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
  // 새 버전 첫 실행: 예전 스키마(SCHEMA_VERSION 미만)의 슬롯은 통째로 비우고 새 구조로 시작한다
  if ((slot.schemaVersion ?? 0) < SCHEMA_VERSION) {
    await resetSlotRows(db, slotId, slot.villageId);
    return null;
  }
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
  // 예전 저장에 없던 revision 은 0 으로, villageInstanceId 는 슬롯 레코드에서 파생한 값으로 본다
  const slotWithRev = {
    ...slot,
    revision: slot.revision ?? 0,
    villageInstanceId: instanceIdOfSlot(slot),
  };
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
      villageId: game.slot.villageId,
      revision: game.slot.revision ?? 0,
      villageInstanceId: game.slot.villageInstanceId,
    });
  }
  return out;
}

export type DeleteSlotResult =
  | { ok: true }
  | { ok: false; reason: 'changed' | 'missing' };

/** 예전 스키마 슬롯을 깔끔하게 비운다 — 해당 마을의 모든 데이터와 슬롯·설정 레코드를 지운다 */
async function resetSlotRows(db: TownDatabase, slotId: SlotId, villageId?: string): Promise<void> {
  await db.transaction('rw', ALL_TABLES(db), async () => {
    const cur = await db.slots.get(slotId);
    const vid = villageId ?? cur?.villageId;
    if (vid) {
      await Promise.all([
        db.residents.where('villageId').equals(vid).delete(),
        db.jobProgress.where('villageId').equals(vid).delete(),
        db.itemUnlocks.where('villageId').equals(vid).delete(),
        db.buildings.where('villageId').equals(vid).delete(),
        db.placements.where('villageId').equals(vid).delete(),
        db.works.where('villageId').equals(vid).delete(),
        db.missions.where('villageId').equals(vid).delete(),
        db.villages.delete(vid),
      ]);
    }
    await Promise.all([db.settings.delete(slotId), db.slots.delete(slotId)]);
  });
}

/**
 * 슬롯을 지운다. expected 를 주면 그 트랜잭션 안에서 현재 슬롯 상태가 확인창을 연 당시와 같은지 대조하고,
 * 다른 마을로 바뀌었거나 이미 지워졌으면 아무것도 지우지 않고 실패를 돌려준다(다중 탭 삭제 레이스 방지).
 */
export async function deleteSlot(db: TownDatabase, slotId: SlotId, expected?: SlotExpectation): Promise<DeleteSlotResult> {
  let result: DeleteSlotResult = { ok: true };
  await db.transaction('rw', ALL_TABLES(db), async () => {
    const slot = await db.slots.get(slotId);
    if (expected) {
      if (!slot) {
        result = { ok: false, reason: 'missing' };
        return;
      }
      if (!slotMatchesExpectation(slot, expected)) {
        result = { ok: false, reason: 'changed' };
        return;
      }
    }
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
  return result;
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
  /** 복원 직전에 대상 슬롯이 확인창을 연 당시와 달라서 중단함 */
  conflict?: boolean;
}

export async function importBackupText(db: TownDatabase, text: string, targetSlotId: SlotId, opts?: { legacySize?: boolean; expectedSlotState?: SlotExpectation }): Promise<ImportResult> {
  const parsed = parseBackupText(text, { targetSlotId, legacySize: opts?.legacySize });
  if (!parsed.ok || !parsed.backup) return { ok: false, errors: parsed.errors };
  const data = migrateGameData(importBackupToData(parsed.backup, targetSlotId));
  try {
    await saveGame(db, data, { expectedSlotState: opts?.expectedSlotState, replaceVillageInstance: true });
  } catch (err) {
    if (isSlotConflictError(err)) {
      return {
        ok: false,
        conflict: true,
        errors: ['선택한 슬롯이 그 사이에 바뀌었어요. 새로 만들어진 마을은 그대로 두었어요. 최신 내용을 확인한 뒤 다시 불러와 주세요.'],
      };
    }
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
