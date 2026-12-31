import { afterEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import {
  applyMissionCompletion,
  buildBackup,
  buildShopOnPlot,
  createInitialGame,
  migrateGameData,
} from '../src/domain/logic';
import { protagonistOf, protagonistNameOf, playerJobIdOf } from '../src/domain/firstJob';
import {
  SlotConflictError,
  deleteSlot,
  importBackupText,
  isSlotConflictError,
  loadGame,
  saveGame,
} from '../src/db/repository';
import { getDb, makeTestDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { OPEN_JOB_IDS, VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { PLOT_LAYOUT } from '../src/data/npc';
import {
  BRIDGE_RECT,
  buildObstacles,
  inObstacle,
  isOnBridge,
  isWalkablePoint,
  isWaterAt,
  planWalk,
  segmentClear,
  streamSideOf,
  WALK_BOUNDS,
} from '../src/domain/villageTerrain';
import type { BakerWorkPayload, GameData, JobId, ResidentAppearance, SlotId } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#ffe1c4', hairStyle: 'bob', hairColor: '#8b5a3c', outfitStyle: 'dress', outfitColor: '#ff9db8' };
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

function freshTestDb(name: string) {
  return makeTestDb(`round8-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
}

async function waitFor(cond: () => boolean, timeoutMs = 2500): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 15));
  }
  return cond();
}

function resetStoreState() {
  useGame.setState({
    screen: 'title',
    modal: null,
    editing: false,
    data: null,
    baker: null,
    activityDrafts: {},
    lastReward: null,
    history: { past: [], future: [] },
    selectedPlacementId: null,
    saveError: null,
    saveErrorKind: null,
    saveConflict: false,
    saveConflictMissing: false,
    busy: false,
    toast: null,
    activeJobId: 'baker',
    slots: [],
  });
}

async function storeWithSavedGame(data: GameData) {
  const db = getDb();
  for (const id of [1, 2, 3] as SlotId[]) {
    await deleteSlot(db, id);
  }
  await saveGame(db, data, { expectedRevision: 0 });
  resetStoreState();
  const ok = await useGame.getState().continueGame(data.slot.slotId);
  expect(ok).toBe(true);
  return db;
}

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P0-1: 다중 탭 슬롯 삭제 레이스 — 확인창을 연 당시 슬롯과 대조', () => {
  it('A탭이 봄마을 삭제창을 연 뒤 B탭이 삭제+여름마을 생성하면, A탭의 삭제는 중단되고 여름마을이 보존된다', async () => {
    const db = freshTestDb('delete-race');
    const spring = createInitialGame(1, '봄마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await saveGame(db, spring, { expectedRevision: 0 });
    const before = (await loadGame(db, 1))!;
    // A탭이 삭제 확인창을 연 시점의 스냅샷(목록 요약과 같은 값)
    const snapshot = {
      slotId: 1 as SlotId,
      exists: true,
      villageId: before.slot.villageId,
      revision: before.slot.revision,
      villageInstanceId: before.slot.villageInstanceId,
    };
    // B탭: 봄마을 삭제 → 같은 슬롯에 여름마을 생성
    expect((await deleteSlot(db, 1)).ok).toBe(true);
    const summer = createInitialGame(1, '여름마을', 'florist', '여름이', APP, 2000, undefined, { plotId: 'p2', startMode: 'empty' });
    await saveGame(db, summer, { expectedRevision: 0 });
    // A탭: 오래된 확인창에서 삭제 클릭 → 대조 실패
    const res = await deleteSlot(db, 1, snapshot);
    expect(res.ok).toBe(false);
    expect((res as { reason?: string }).reason).toBe('changed');
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.name).toBe('여름마을');
    expect(kept.slot.villageInstanceId).toBe(summer.slot.villageInstanceId);
    // 최신 스냅샷으로 다시 확인하면 정상 삭제된다
    const fresh = { slotId: 1 as SlotId, exists: true, villageId: kept.slot.villageId, revision: kept.slot.revision, villageInstanceId: kept.slot.villageInstanceId };
    expect((await deleteSlot(db, 1, fresh)).ok).toBe(true);
    expect(await loadGame(db, 1)).toBeNull();
    await db.close();
  });

  it('같은 마을이라도 revision 이 바뀌었으면(다른 탭 저장) 삭제를 멈추고, 이미 지워진 슬롯은 missing 을 돌려준다', async () => {
    const db = freshTestDb('delete-rev');
    const g = createInitialGame(2, '가을마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    await saveGame(db, g, { expectedRevision: 0 });
    const loaded = (await loadGame(db, 2))!;
    const snap = { slotId: 2 as SlotId, exists: true, villageId: loaded.slot.villageId, revision: 1, villageInstanceId: loaded.slot.villageInstanceId };
    // 다른 탭이 저장(revision 2)
    await saveGame(db, { ...loaded, village: { ...loaded.village, coins: loaded.village.coins + 99 } }, { expectedRevision: 1, expectedVillageInstanceId: loaded.slot.villageInstanceId });
    const res = await deleteSlot(db, 2, snap);
    expect(res).toEqual({ ok: false, reason: 'changed' });
    expect((await loadGame(db, 2))!.village.coins).toBe(loaded.village.coins + 99);
    // 이미 지워진 슬롯
    const resMissing = await deleteSlot(db, 3, { slotId: 3 as SlotId, exists: true, villageId: 'v-s3', revision: 1, villageInstanceId: 'vi-x' });
    expect(resMissing).toEqual({ ok: false, reason: 'missing' });
    await db.close();
  });

  it('스토어: 타이틀에서 오래된 삭제 요청이 들어오면 지우지 않고 슬롯 목록을 최신으로 바꾼다', async () => {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
    const spring = createInitialGame(1, '봄마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await saveGame(db, spring, { expectedRevision: 0 });
    resetStoreState();
    await useGame.getState().refreshSlots();
    const stale = useGame.getState().slots.find((s) => s.slotId === 1)!;
    expect(stale.exists).toBe(true);
    expect(stale.villageId).toBeTruthy();
    expect(stale.revision).toBe(1);
    // 다른 탭: 삭제 + 여름마을 생성
    await deleteSlot(db, 1);
    const summer = createInitialGame(1, '여름마을', 'florist', '여름이', APP, 2000, undefined, { plotId: 'p2', startMode: 'empty' });
    await saveGame(db, summer, { expectedRevision: 0 });
    // 이전 목록을 보고 있던 탭이 삭제 시도
    const res = await useGame.getState().deleteSaveSlot(1, {
      slotId: 1,
      exists: true,
      villageId: stale.villageId,
      revision: stale.revision,
      villageInstanceId: stale.villageInstanceId,
    });
    expect(res.ok).toBe(false);
    expect((res as { reason?: string }).reason).toBe('changed');
    expect((await loadGame(db, 1))!.village.name).toBe('여름마을');
    // 최신 목록 반영
    const latest = useGame.getState().slots.find((s) => s.slotId === 1)!;
    expect(latest.exists).toBe(true);
    expect(latest.villageName).toBe('여름마을');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P0-2: 백업 복원 시 그사이 생긴 새 마을 덮어쓰기 방지', () => {
  it('저장소: 빈 슬롯이라 믿고 복원하려는데 그사이 새 마을이 생겼으면 conflict 로 막고 새 마을을 지킨다', async () => {
    const db = freshTestDb('import-race');
    const source = createInitialGame(1, '옮길 마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const backupText = JSON.stringify(buildBackup(source, 5000));
    // 사용자가 빈 슬롯 2를 선택한 시점: 슬롯 2는 비어 있었다
    const expectedEmpty = { slotId: 2 as SlotId, exists: false };
    // 다른 탭이 슬롯 2에 여름마을을 만든다
    const summer = createInitialGame(2, '여름마을', 'vet', '여름이', APP, 2000, undefined, { plotId: 'p3', startMode: 'empty' });
    await saveGame(db, summer, { expectedRevision: 0 });
    const res = await importBackupText(db, backupText, 2, { expectedSlotState: expectedEmpty });
    expect(res.ok).toBe(false);
    expect(res.conflict).toBe(true);
    const kept = (await loadGame(db, 2))!;
    expect(kept.village.name).toBe('여름마을');
    expect(kept.slot.villageInstanceId).toBe(summer.slot.villageInstanceId);
    // 최신 상태(여름마을 존재)로 다시 확인하면 그때는 덮어쓴다
    const fresh = { slotId: 2 as SlotId, exists: true, villageId: kept.slot.villageId, revision: kept.slot.revision, villageInstanceId: kept.slot.villageInstanceId };
    const res2 = await importBackupText(db, backupText, 2, { expectedSlotState: fresh });
    expect(res2.ok).toBe(true);
    expect((await loadGame(db, 2))!.village.name).toBe('옮길 마을');
    await db.close();
  });

  it('저장소: 이미 있던 슬롯을 복원할 때 그사이 다른 탭이 바꿨으면(인스턴스·revision 불일치) SlotConflictError', async () => {
    const db = freshTestDb('import-changed');
    const orig = createInitialGame(3, '원래 마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await saveGame(db, orig, { expectedRevision: 0 });
    const loaded = (await loadGame(db, 3))!;
    const expected = { slotId: 3 as SlotId, exists: true, villageId: loaded.slot.villageId, revision: loaded.slot.revision, villageInstanceId: loaded.slot.villageInstanceId };
    // 다른 탭에서 새 마을로 교체
    await deleteSlot(db, 3);
    const other = createInitialGame(3, '다른 마을', 'florist', '다른이', APP, 3000, undefined, { plotId: 'p2', startMode: 'empty' });
    await saveGame(db, other, { expectedRevision: 0 });
    const backupText = JSON.stringify(buildBackup(orig, 5000));
    const res = await importBackupText(db, backupText, 3, { expectedSlotState: expected });
    expect(res.ok).toBe(false);
    expect(res.conflict).toBe(true);
    expect((await loadGame(db, 3))!.village.name).toBe('다른 마을');
    // saveGame 자체도 expectedSlotState 불일치를 SlotConflictError 로 막는다
    let caught: unknown = null;
    try {
      await saveGame(db, migrateGameData(loaded), { expectedSlotState: expected });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SlotConflictError);
    expect(isSlotConflictError(caught)).toBe(true);
    await db.close();
  });

  it('스토어: importBackup 이 충돌하면 conflict:true 와 안내를 돌려주고 슬롯 목록을 새로 읽는다', async () => {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
    const source = createInitialGame(1, '옮길 마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await saveGame(db, source, { expectedRevision: 0 });
    resetStoreState();
    await useGame.getState().refreshSlots();
    const text = JSON.stringify(buildBackup(source, 5000));
    // 슬롯 2는 비어 있었다(선택 당시 스냅샷)
    expect(useGame.getState().slots.find((s) => s.slotId === 2)!.exists).toBe(false);
    // 다른 탭이 슬롯 2에 새 마을 생성
    const summer = createInitialGame(2, '여름마을', 'vet', '여름이', APP, 2000, undefined, { plotId: 'p3', startMode: 'empty' });
    await saveGame(db, summer, { expectedRevision: 0 });
    const res = await useGame.getState().importBackup(text, 2, { expected: { slotId: 2, exists: false } });
    expect(res.ok).toBe(false);
    expect(res.conflict).toBe(true);
    expect(res.errors.join(' ')).toContain('바뀌었어요');
    expect((await loadGame(db, 2))!.village.name).toBe('여름마을');
    expect(useGame.getState().slots.find((s) => s.slotId === 2)!.villageName).toBe('여름마을');
    const latest = useGame.getState().slots.find((s) => s.slotId === 2)!;
    const okRes = await useGame.getState().importBackup(text, 2, {
      expected: { slotId: 2, exists: true, villageId: latest.villageId, revision: latest.revision, villageInstanceId: latest.villageInstanceId },
    });
    expect(okRes.ok).toBe(true);
    expect((await loadGame(db, 2))!.village.name).toBe('옮길 마을');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P1-3: 충돌 뒤 재저장의 성공 오안내 — 실제로 커밋된 경우에만 성공', () => {
  it('다른 탭이 같은 주문을 먼저 끝내 충돌한 뒤 다시 저장하면 성공이 아니라 order_taken(저장 안 됨)을 돌려준다', async () => {
    const g = createInitialGame(1, '충돌 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = useGame.getState().data!.missions.find((m) => m.status === 'open')!.id;
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'order', missionId, seedWorkId: null } });
    // 다른 탭: 같은 주문을 '다른 작품'으로 완료해 rev2 저장
    const other = (await loadGame(db, 1))!;
    const done = applyMissionCompletion(other, { missionId, work: { title: '다른 탭 쿠키', payload: PAYLOAD }, now: 2500 });
    expect(done.result.ok).toBe(true);
    await saveGame(db, done.data, { expectedRevision: 1, expectedVillageInstanceId: other.slot.villageInstanceId });
    // 이 탭: 저장 시도 → 충돌
    const first = await useGame.getState().completeOrder('내 쿠키', PAYLOAD);
    expect(first.ok).toBe(false);
    expect(first.reason).toBe('slot_conflict');
    expect(useGame.getState().saveConflict).toBe(true);
    useGame.getState().dismissSaveConflict();
    expect(useGame.getState().saveConflict).toBe(false);
    // '최신 저장 다시 불러오기' 뒤 세션 유지 — 다시 저장하면 예전엔 already_completed 로 성공 안내가 났다
    const before2 = useGame.getState().data!;
    expect(before2.works.map((w) => w.title)).toEqual(['다른 탭 쿠키']);
    const second = await useGame.getState().completeOrder('내 쿠키', PAYLOAD);
    expect(second.ok).toBe(false);
    expect(second.reason).toBe('order_taken');
    expect(second.workId).toBeUndefined();
    expect(second.coinsGained).toBe(0);
    expect(useGame.getState().lastReward).toBeNull();
    // 실제 저장소에도 이 탭의 작품은 없다(다른 탭 작품 1개뿐)
    const dbAfter = (await loadGame(db, 1))!;
    expect(dbAfter.works).toHaveLength(1);
    expect(dbAfter.works[0].title).toBe('다른 탭 쿠키');
    expect(dbAfter.village.coins).toBe(done.data.village.coins);
  });

  it('같은 시도의 작품이 실제로 저장소에 커밋돼 있으면(재시도) 성공으로 확인해 준다', async () => {
    const g = createInitialGame(1, '재시도 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = useGame.getState().data!.missions.find((m) => m.status === 'open')!.id;
    const attemptWorkId = 'w-s1-attempt-fixed';
    const committed = applyMissionCompletion(useGame.getState().data!, { missionId, work: { title: '내 쿠키', payload: PAYLOAD }, workId: attemptWorkId, now: 3333 });
    expect(committed.result.ok).toBe(true);
    await saveGame(db, committed.data, { expectedRevision: 1, expectedVillageInstanceId: g.slot.villageInstanceId });
    await useGame.getState().reloadLatestSave();
    useGame.setState({
      screen: 'baker',
      activeJobId: 'baker',
      baker: { mode: 'order', missionId, seedWorkId: null, attemptWorkId },
    });
    const res = await useGame.getState().completeOrder('내 쿠키', PAYLOAD);
    expect(res.ok).toBe(true);
    expect(res.workId).toBe(attemptWorkId);
    expect((await loadGame(db, 1))!.works).toHaveLength(1);
  });

  it('작업 화면 4종은 already_completed 를 성공으로 처리하지 않고 order_taken 안내를 한다', () => {
    for (const f of ['BakerScreen.tsx', 'FloristScreen.tsx', 'VetScreen.tsx', 'FashionScreen.tsx']) {
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens', f)).toString('utf8');
      expect(src).toContain("res.reason === 'order_taken' || res.reason === 'already_completed'");
      const branchStart = src.indexOf("res.reason === 'order_taken' || res.reason === 'already_completed'");
      const branch = src.slice(branchStart, branchStart + 520);
      expect(branch).toContain('setSaved(false)');
      expect(branch).toContain('setReward(null)');
      expect(branch).not.toContain('clearActivityDraft');
      expect(src).not.toContain("setSaved(true);\n      setToast('이미 저장한 작품이에요!");
      // 이미 저장된 작품 안내로 성공 처리하던 예전 분기 제거
      expect(src).not.toContain("} else if (res.reason === 'already_completed') {\n      useGame.getState().clearActivityDraft(draftKey);");
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P1-4: 저장 실패 후 타이틀 복귀 — 진행(2일차) 보존·재시도', () => {
  it('2일차 저장이 실패한 채 타이틀로 가도 목록엔 2일차가 보이고, 타이틀 [다시 저장]으로 실제 2일차가 저장된다', async () => {
    const g = createInitialGame(1, '진행 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    await useGame.getState().nextDay();
    expect(await waitFor(() => !!useGame.getState().saveError)).toBe(true);
    expect(useGame.getState().data!.village.day).toBe(2);
    expect((await loadGame(db, 1))!.village.day).toBe(1);
    // 저장 실패 상태로 타이틀로 이동
    await useGame.getState().backToTitle();
    const st = useGame.getState();
    expect(st.screen).toBe('title');
    expect(st.data).toBeNull();
    // 타이틀 슬롯 요약은 보관해 둔 최신 메모리 상태(2일차)를 보여 준다
    expect(st.slots.find((s) => s.slotId === 1)!.day).toBe(2);
    // 저장이 되면 [다시 저장]으로 실제 반영
    putSpy.mockRestore();
    const ok = await useGame.getState().retrySave();
    expect(ok).toBe(true);
    expect((await loadGame(db, 1))!.village.day).toBe(2);
    expect(useGame.getState().slots.find((s) => s.slotId === 1)!.day).toBe(2);
    expect(useGame.getState().saveError).toBeNull();
  });

  it('저장 실패 뒤 타이틀에서 다시 이어하기하면 1일차가 아니라 보관한 2일차 상태로 이어 간다', async () => {
    const g = createInitialGame(1, '이어 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    await useGame.getState().nextDay();
    expect(await waitFor(() => !!useGame.getState().saveError)).toBe(true);
    await useGame.getState().backToTitle();
    putSpy.mockRestore();
    const ok = await useGame.getState().continueGame(1);
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.data!.village.day).toBe(2);
    expect(st.saveError).toBeTruthy(); // 아직 저장되지 않았다는 안내 유지
    // 다시 저장하면 2일차가 저장소에 반영된다
    expect(await useGame.getState().retrySave()).toBe(true);
    expect((await loadGame(db, 1))!.village.day).toBe(2);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P1-5: 구버전 주인공 변경 — 192개 조합 모두 통과 (옛 백업의 슬롯 접두어가 겹친 ID)', () => {
  function permutations<T>(arr: T[]): T[][] {
    if (arr.length <= 1) return [arr];
    const out: T[][] = [];
    arr.forEach((v, i) => {
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      permutations(rest).forEach((p) => out.push([v, ...p]));
    });
    return out;
  }

  /** 가게를 여는 순서 64가지: 1·2·3·4개 가게 순서(4 + 12 + 24 + 24) */
  function openingOrders(): JobId[][] {
    const all = permutations([...OPEN_JOB_IDS]);
    const seen = new Set<string>();
    const out: JobId[][] = [];
    for (let n = 1; n <= 4; n++) {
      for (const p of all) {
        const seq = p.slice(0, n);
        const key = `${n}:${seq.join(',')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(seq);
      }
    }
    return out;
  }

  it('가게를 여는 순서 64가지 × 3개 슬롯(옛 버전의 다른 슬롯 복원: r-s{대상}-r-s{원래}-player) = 192조합 모두 주인공 유지', () => {
    const orders = openingOrders();
    expect(orders.length).toBe(64);
    let combos = 0;
    let failures = 0;
    for (const target of [1, 2, 3] as SlotId[]) {
      const source: SlotId = (((target % 3) + 1) as SlotId); // 다른 슬롯에서 복원
      for (const seq of orders) {
        const n = seq.length;
        const firstJob = seq[0];
        // 원래 슬롯(source)에 firstJob 으로 시작해 나머지 가게를 순서대로 지은 마을
        let g = createInitialGame(source, '옛 마을', firstJob, '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
        g = { ...g, village: { ...g.village, coins: 50000 } };
        const plots = VILLAGE_PLOT_IDS.filter((p) => p !== 'p1');
        let pi = 0;
        for (let k = 1; k < n; k++) {
          const res = buildShopOnPlot(g, plots[pi++], seq[k], undefined, { name: `친구${k}`, appearance: APP }, 3000);
          expect(res.ok).toBe(true);
          g = res.data;
        }
        // 라운드5 이전 버전의 다른 슬롯 복원: 모든 주민 ID 앞에 r-s{target}- 접두어가 다시 붙고
        // protagonistId 는 저장되지 않았다. IndexedDB 는 기본키(ID 문자열) 순으로 읽는다.
        const legacy: GameData = {
          ...g,
          residents: g.residents
            .map((r) => ({ ...r, id: `r-s${target}-${r.id}` }))
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
          village: { ...g.village, id: `v-s${target}`, slotId: target, protagonistId: undefined },
          slot: { ...g.slot, slotId: target, villageInstanceId: undefined },
        };
        const p = protagonistOf(legacy);
        const migrated = migrateGameData(legacy);
        // 한 번 더 다른 슬롯으로 옛 방식 복원(접두어가 두 겹 더)
        const imported = migrateGameData({
          ...legacy,
          residents: legacy.residents.map((r) => ({ ...r, id: `r-s${((target % 3) + 1) as SlotId}-${r.id}` })),
          village: { ...legacy.village, protagonistId: undefined },
        });
        const ok =
          p?.name === '하늘이' &&
          p?.jobId === firstJob &&
          protagonistNameOf(legacy) === '하늘이' &&
          playerJobIdOf(legacy) === firstJob &&
          migrated.village.protagonistId === `r-s${target}-r-s${source}-player` &&
          protagonistOf(migrated)?.jobId === firstJob &&
          protagonistOf(imported)?.name === '하늘이' &&
          protagonistOf(imported)?.jobId === firstJob;
        if (!ok) failures += 1;
        combos += 1;
      }
    }
    expect(combos).toBe(192);
    expect(failures).toBe(0);
  });

  it('구버전 주민 ID 패턴은 겹친 슬롯 접두어(r-s3-r-s2-r-s1-player)도 주인공으로 찾는다', () => {
    const g = createInitialGame(1, '겹침 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const legacy = {
      ...g,
      residents: g.residents.map((r) => (r.id === 'r-s1-player' ? { ...r, id: 'r-s3-r-s2-r-s1-player' } : r)),
      village: { ...g.village, protagonistId: undefined },
    };
    expect(protagonistOf(legacy)?.id).toBe('r-s3-r-s2-r-s1-player');
    expect(protagonistOf(legacy)?.jobId).toBe('vet');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P2-7: 마을 지형 판정 — 개울·다리·건물 장애물과 경로', () => {
  const buildings = createInitialGame(1, '지형 마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' }).buildings;
  const obstacles = buildObstacles(buildings);
  const p1 = PLOT_LAYOUT.p1;

  it('시냇물 중심은 물이고, 나무다리 상자 안은 물이 아니다', () => {
    // 라운드13 2단계(안 B): 새 배경 실측 — (2524,0) · (2242,950) · (2304,1400) 이 물줄기 한가운데
    expect(isWaterAt(2524, 0)).toBe(true);
    expect(isWaterAt(2242, 950)).toBe(true);
    expect(isWaterAt(2304, 1400)).toBe(true);
    expect(isWaterAt(1005, 905)).toBe(false); // 광장
    expect(isWaterAt(620, 740)).toBe(false);
    const midBridge = { x: (BRIDGE_RECT.x0 + BRIDGE_RECT.x1) / 2, y: (BRIDGE_RECT.y0 + BRIDGE_RECT.y1) / 2 };
    expect(isOnBridge(midBridge.x, midBridge.y)).toBe(true);
    expect(isWaterAt(midBridge.x, midBridge.y)).toBe(false);
    expect(isWalkablePoint(midBridge.x, midBridge.y, obstacles)).toBe(true);
  });

  it('물 위를 누르면 물속이 아니라 같은 쪽 걸을 수 있는 물가로 멈춘다', () => {
    const from = { x: 1005, y: 905 };
    const water = { x: 2242, y: 950 };
    expect(isWaterAt(water.x, water.y)).toBe(true);
    const plan = planWalk(from, water, obstacles);
    expect(plan.path.length).toBeGreaterThan(0);
    const end = plan.path[plan.path.length - 1];
    expect(isWaterAt(end.x, end.y)).toBe(false);
    expect(isWalkablePoint(end.x, end.y, obstacles)).toBe(true);
    expect(streamSideOf(end.x, end.y)).toBe(streamSideOf(from.x, from.y));
    expect(plan.adjusted).toBeGreaterThan(0);
    expect(segmentClear(from, end, obstacles)).toBe(true);
    // 굽이치는 물가(2135, 500 — 다리 바로 위)처럼 같은 쪽 물가로 바로 못 가는 곳은 다리를 건너 반대쪽 물가에서 멈출 수도 있다(둘 다 걸을 수 있는 땅)
    const bend = planWalk(from, { x: 2135, y: 500 }, obstacles);
    const bendEnd = bend.path[bend.path.length - 1];
    expect(isWalkablePoint(bendEnd.x, bendEnd.y, obstacles)).toBe(true);
    expect(isWaterAt(bendEnd.x, bendEnd.y)).toBe(false);
  });

  it('강 건너편을 누르면 나무다리를 경유하는 경로를 만든다', () => {
    const from = { x: 1005, y: 905 };
    const target = { x: 2700, y: 900 }; // 다리 건너 동쪽 빈 땅
    expect(streamSideOf(from.x, from.y)).toBe(-1);
    expect(streamSideOf(target.x, target.y)).toBe(1);
    const plan = planWalk(from, target, obstacles);
    expect(plan.path.length).toBeGreaterThanOrEqual(3);
    const end = plan.path[plan.path.length - 1];
    // 라운드13 2단계: 다리 입구까지 장애물을 돌아가는 꺾임점이 앞에 붙을 수 있어, 다리 상자 안 웨이포인트가 있는지로 본다
    const onBridgePts = plan.path.filter((pt) => isOnBridge(pt.x, pt.y));
    expect(onBridgePts.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...onBridgePts.map((pt) => pt.x))).toBeLessThanOrEqual(BRIDGE_RECT.x0 + 30);
    expect(Math.max(...onBridgePts.map((pt) => pt.x))).toBeGreaterThanOrEqual(BRIDGE_RECT.x1 - 30);
    expect(end.x).toBe(target.x);
    expect(end.y).toBe(target.y);
    // 각 구간은 물·장애물을 지나지 않는다
    let prev = from;
    for (const wp of plan.path) {
      expect(segmentClear(prev, wp, obstacles)).toBe(true);
      prev = wp;
    }
  });

  it('건물 안을 누르면 건물 밖 걸을 수 있는 땅까지만 가고, 건물에 가로막힌 직선은 막히기 직전에서 멈춘다', () => {
    const p1 = PLOT_LAYOUT.p1;
    const inside = planWalk({ x: 1005, y: 905 }, { x: p1.x, y: p1.y - 60 }, obstacles);
    const end = inside.path[inside.path.length - 1];
    expect(isWalkablePoint(end.x, end.y, obstacles)).toBe(true);
    expect(end.y).toBeGreaterThan(p1.y - 268 - 30); // 지붕 영역 안으로 들어가지 않는다
    // 건물 p1(405,95)을 사이에 두고 반대편(250,60)을 누르면 건물을 관통하지 않고 모서리로 빙 돌아간다
    const blocked = planWalk({ x: 1005, y: 905 }, { x: 250, y: 60 }, obstacles);
    expect(blocked.path.length).toBeGreaterThan(1);
    const stop = blocked.path[blocked.path.length - 1];
    expect(isWalkablePoint(stop.x, stop.y, obstacles)).toBe(true);
    expect(stop.x).toBe(250);
    let prev = { x: 1005, y: 905 };
    for (const wp of blocked.path) {
      expect(isWalkablePoint(wp.x, wp.y, obstacles)).toBe(true);
      expect(segmentClear(prev, wp, obstacles)).toBe(true);
      prev = wp;
    }
    // 어떤 웨이포인트도 건물 상자 안이 아니다
    for (const wp of blocked.path) expect(inObstacle(wp.x, wp.y, obstacles)).toBe(false);
  });

  it('지도 밖을 누르면 걸을 수 있는 지도 안으로 제한된다', () => {
    const plan = planWalk({ x: 1005, y: 905 }, { x: 9999, y: -500 }, obstacles);
    const end = plan.path[plan.path.length - 1];
    expect(end.x).toBeLessThanOrEqual(WALK_BOUNDS.maxX);
    expect(end.y).toBeGreaterThanOrEqual(WALK_BOUNDS.minY);
    expect(isWalkablePoint(end.x, end.y, obstacles)).toBe(true);
  });

  it('장애물 상자에는 지어진 가게와 빈터 표지판이 들어가고, 걸을 수 있는 광장·길은 비어 있다', () => {
    expect(obstacles.some((o) => o.kind === 'shop')).toBe(true);
    expect(obstacles.some((o) => o.kind === 'plot')).toBe(true);
    expect(isWalkablePoint(1005, 905, obstacles)).toBe(true); // 광장
    expect(isWalkablePoint(p1.x, p1.y - 100, obstacles)).toBe(false); // 빌트 가게(p1) 안
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P2-8: 주인공 선택 — 화면 밖이면 카메라 이동 · 걷는 중 표시 · 빈 땅 탭', () => {
  const sceneSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pixi/VillageScene.tsx')).toString('utf8');
  const screenSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/VillageScreen.tsx')).toString('utf8');
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css')).toString('utf8');

  it('선택 시 주인공이 화면 밖에 있으면 카메라를 부드럽게 주인공으로 옮긴다', () => {
    expect(sceneSrc).toContain('const ensurePlayerVisible = () => {');
    expect(sceneSrc).toContain('setCam(false, z, clampMapX(cx, S2), clampMapY(cy, S2), true);');
    expect(sceneSrc).toMatch(/selectPlayer\(\) \{[\s\S]*?setPlayerSelected\(true\);[\s\S]*?ensurePlayerVisible\(\);/);
  });

  it("'걷는 중' 표시는 실제로 걸을 때(playerSelected && playerWalking)만 켜진다", () => {
    expect(css).not.toContain('.village-player-chip.is-selected::after');
    expect(css).toContain('.village-player-chip.is-walking::after');
    expect(screenSrc).toContain('const [playerWalking, setPlayerWalking] = useState(false);');
    expect(screenSrc).toContain('onPlayerWalkChange={setPlayerWalking}');
    expect(screenSrc).toContain("${playerSelected && playerWalking ? 'is-walking' : ''}");
    // 숨김 스냅샷: moving 은 실제 걷기 상태(playerWalking && target)만 true
    expect(sceneSrc).toContain('moving: playerWalking && !!playerTarget,');
    expect(sceneSrc).toContain('setPlayerWalking(true);');
    expect(sceneSrc).toContain('setPlayerWalking(false);');
  });

  it('한 번 이동해도 선택(이동 모드)이 유지되고, 선택 중 빈터 히트박스는 표지판 부분만 잡는다', () => {
    const walkFn = sceneSrc.slice(sceneSrc.indexOf('const startPlayerWalk = (lx: number, ly: number): boolean => {'), sceneSrc.indexOf('const startWalkToBuilding = (jobId: JobId)'));
    expect(walkFn).not.toContain('setPlayerSelected(false)');
    expect(sceneSrc).toContain('const hit = playerSelected\n          ? Math.abs(lx - v.def.x) < 58 && ly > v.def.y - 170 && ly < v.def.y - 10\n          : Math.abs(lx - v.def.x) < 88 && ly > v.def.y - 122 && ly < v.def.y + 30;');
    // 빈 땅을 누르면 경로 판정으로 걸어간다 (라운드9: 선택·걷는 중 어느 쪽이든 새 방향으로 전환)
    expect(sceneSrc).toContain('if (playerSelected || playerTarget || playerWalking) {\n        startPlayerWalk(lx, ly);\n        return;\n      }');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P2-9: 마을 이름표가 화면 배율과 같은 월드 단위로 붙는다', () => {
  const sceneSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pixi/VillageScene.tsx')).toString('utf8');
  it('이름표 크기(tagW·tagH × tagScreenScale)로 후보 자리를 겹침 계산한다 — 고정 +31·+12 제거', () => {
    expect(sceneSrc).toContain('tagW: tsz.w,');
    expect(sceneSrc).toContain('tagH: tsz.h,');
    expect(sceneSrc).toContain('const tw = a.tagW * tagScreenScale;');
    expect(sceneSrc).toContain('const th = a.tagH * tagScreenScale;');
    expect(sceneSrc).toContain('{ dx: 0, dy: 4, cost: 0 }, // 발밑 가운데');
    // 라운드13 2단계: 이름표는 발밑 가운데 고정 — 붐빌 때만 살짝(0.32·0.68 폭) 비켜 세운다
    expect(sceneSrc).toContain('{ dx: -(tw * 0.32 + 4), dy: 4, cost: 16 }, // 살짝 왼쪽');
    expect(sceneSrc).toContain('{ dx: tw * 0.32 + 4, dy: 4, cost: 16 }, // 살짝 오른쪽');
    expect(sceneSrc).not.toContain('ty = Math.max(ty, r.y + 31);');
    expect(sceneSrc).not.toContain('ty = Math.max(ty, o.y + 12);');
    // 라운드12: 이름표는 걷는 동안 위아래로 튀지 않도록 발밑 높이에 고정한다
    expect(sceneSrc).toContain('a.tag.position.set(a.x + a.tagDx, a.y + 2 + a.tagOffset);');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P2-10: 제빵사 꾸미기 667×320 가림·글자 잘림', () => {
  const bakerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/BakerScreen.tsx')).toString('utf8');
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css')).toString('utf8');
  it('낮은 화면에서도 무대 안내 알약은 캔버스 탭을 가로채지 않는다', () => {
    expect(bakerSrc).toContain('className="cake-stage-pill"');
    expect(bakerSrc).toContain('data-testid="cake-stage-pill"');
    expect(css).toContain('.cake-stage-pill {');
    const idx = css.indexOf('.cake-stage-pill {');
    expect(css.slice(idx, css.indexOf('}', idx))).toContain('pointer-events: none;');
  });
  it('667×320 도구판: 재료 목록은 가로 스크롤 한 줄, 라벨 잘림 없이 액션 바는 아래 줄', () => {
    const m = css.slice(css.indexOf('라운드8: 제빵사 꾸미기')).match(/@media \(max-height: 380px\) \{\n  \/\* 도구판:[\s\S]*?\n\}/);
    expect(m).toBeTruthy();
    const block = m![0];
    expect(block).toContain('flex-direction: column;');
    expect(block).toContain('.decorate-tools .baker-tool-scroll {\n    flex: 1 1 auto;\n    flex-wrap: nowrap;');
    expect(block).toContain('overflow-x: auto;');
    expect(block).toContain('.decorate-tools .tool-label small {\n    display: none;\n  }');
    expect(block).toContain('.decorate-tools .cream-btn {\n    width: 24px;');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P2-11 → 3차 개편: 꽃집 시든 잎은 탁자 위 그릇 옆에 놓인다', () => {
  it('WILTED_POS 2장이 그릇 좌우 탁자 위(세로 55~75%)에 놓여 있고 손가락이 겹치지 않게 떨어져 있다', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/FloristScreen.tsx')).toString('utf8');
    const block = src.slice(src.indexOf('const WILTED_POS = ['), src.indexOf('];', src.indexOf('const WILTED_POS = [')));
    const nums = [...block.matchAll(/\{ left: '(\d+)%', top: '(\d+)%'/g)].map((m) => ({ left: Number(m[1]), top: Number(m[2]) }));
    expect(nums).toHaveLength(2);
    for (const n of nums) {
      expect(n.top).toBeGreaterThanOrEqual(55);
      expect(n.top).toBeLessThanOrEqual(75);
      expect(n.left).toBeGreaterThanOrEqual(18);
      expect(n.left).toBeLessThanOrEqual(82);
    }
    expect(nums[0].left).toBeLessThan(40);
    expect(nums[1].left).toBeGreaterThan(60);
    expect(Math.hypot(nums[1].left - nums[0].left, nums[1].top - nums[0].top)).toBeGreaterThan(30);
  });
});

// ══════════════════════════════════════════════════════════════
function decodePngRGBA(file: string): { w: number; h: number; data: Uint8Array } {
  const buf = fs.readFileSync(file);
  const readU32 = (o: number) => buf.readUInt32BE(o);
  let off = 8;
  let w = 0;
  let h = 0;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (off < buf.length) {
    const len = readU32(off);
    const type = buf.subarray(off + 4, off + 8);
    const typeStr = String.fromCharCode(...type);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (typeStr === 'IHDR') {
      w = (data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3];
      h = (data[4] << 24) | (data[5] << 16) | (data[6] << 8) | data[7];
      expect(data[8]).toBe(8); // 8-bit
      expect(data[9]).toBe(6); // RGBA
    } else if (typeStr === 'IDAT') {
      chunks.push(data);
      total += data.length;
    }
    off += 12 + len;
  }
  const z = new Uint8Array(total);
  let zp = 0;
  for (const c of chunks) {
    z.set(c, zp);
    zp += c.length;
  }
  const raw = inflateSync(z);
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const r0 = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
      let v = raw[r0 + x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) v = (v + paeth(a, b, c)) & 255;
      out[y * stride + x] = v;
    }
  }
  return { w, h, data: out };
}

/** 반투명 경계 픽셀이 가장 가까운 불투명 픽셀 색에서 얼마나 벗어났는지(디프린지 정도) — 흰 배경 색이 남으면 커진다 */
function edgeColorDrift(img: { w: number; h: number; data: Uint8Array }): { semi: number; mean: number; p90: number } {
  const { w, h, data } = img;
  const opaque = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] >= 245) opaque[i] = 1;
  // 불투명 픽셀에서 BFS 로 거리 순서를 매긴다
  const near = new Int32Array(w * h).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!opaque[i]) continue;
    // 경계에 닿은 불투명 픽셀만 시드
    const x = i % w;
    const y = (i - x) / w;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !opaque[i - 1] || !opaque[i + 1] || !opaque[i - w] || !opaque[i + w];
    if (edge) {
      near[i] = i;
      q.push(i);
    }
  }
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi];
    const x = i % w;
    const y = (i - x) / w;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of nb) {
      if (j < 0 || near[j] !== -1 || opaque[j]) continue;
      near[j] = near[i];
      q.push(j);
    }
  }
  const drifts: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3];
    if (a <= 8 || a >= 245 || near[i] < 0) continue;
    const j = near[i];
    const d = (Math.abs(data[i * 4] - data[j * 4]) + Math.abs(data[i * 4 + 1] - data[j * 4 + 1]) + Math.abs(data[i * 4 + 2] - data[j * 4 + 2])) / 3;
    drifts.push(d);
  }
  drifts.sort((a, b) => a - b);
  const mean = drifts.reduce((s, v) => s + v, 0) / Math.max(1, drifts.length);
  const p90 = drifts[Math.floor(drifts.length * 0.9)] ?? 0;
  return { semi: drifts.length, mean, p90 };
}

describe('라운드8 P2-12: 동물병원 잔여 누끼 — 보리 발끝 그림자 제거·발바닥 구멍 메움·카드 아이콘 흰 테두리 정리', () => {
  const vetDir = path.resolve(process.cwd(), 'public/assets/vet');
  it('보리(animal-dog): 발끝 아래 흰 그림자 잔여가 없고, 발가락 사이 뚫린 투명 구멍이 메워졌으며, 경계에 흰 테두리(디프린지)가 없다', () => {
    const img = decodePngRGBA(path.join(vetDir, 'animal-dog.png'));
    const { w, h, data } = img;
    const A = (x: number, y: number) => data[(y * w + x) * 4 + 3];
    // 1) 발끝 아래(불투명 끝 y≈265) 이후 순수 그림자 잔여 픽셀 없음
    let shadowPx = 0;
    for (let y = 266; y < h; y++) for (let x = 0; x < w; x++) if (A(x, y) > 0) shadowPx++;
    expect(shadowPx).toBe(0);
    // 2) 왼쪽 앞발의 뚫린 투명 구멍(이전엔 배경이 비쳐 카드 색이 보였음) 메움 — 실루엣 안쪽 투명 구멍 8px 이상 없음
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
    while (stack.length) {
      const i = stack.pop()!;
      if (seen[i]) continue;
      if (data[i * 4 + 3] >= 24) continue;
      seen[i] = 1;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0) stack.push(i - 1);
      if (x < w - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - w);
      if (y < h - 1) stack.push(i + w);
    }
    let enclosed = 0;
    for (let i = 0; i < w * h; i++) if (!seen[i] && data[i * 4 + 3] < 24) enclosed++;
    expect(enclosed).toBeLessThan(8);
    // 3) 반투명 경계 픽셀이 안쪽 불투명 색과 거의 같다(디프린지) — 흰 배경 색이 남던 이전 상태는 평균 69 이상
    const drift = edgeColorDrift(img);
    expect(drift.semi).toBeGreaterThan(100);
    expect(drift.mean).toBeLessThan(25);
    expect(drift.p90).toBeLessThan(110);
  });

  it('카드 아이콘(연고·체온계·물그릇): 원본 크림 그림자 덩어리가 잘려 밖은 투명하고, 알파 경계에 흰 테두리가 없다', () => {
    const checks: Array<[string, [number, number], [number, number]]> = [
      ['tool-water_bowl.png', [152, 82], [160, 100]], // 오른쪽·아래 그림자 덩어리(이전엔 불투명 크림)
      ['tool-ointment.png', [150, 120], [140, 140]],
      ['tool-thermometer.png', [150, 110], [110, 110]],
    ];
    for (const [file, p1, p2] of checks) {
      const img = decodePngRGBA(path.join(vetDir, file));
      const { w, h, data } = img;
      const A = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? data[(y * w + x) * 4 + 3] : 0);
      for (const [x, y] of [p1, p2]) expect(A(x, y)).toBe(0);
      const drift = edgeColorDrift(img);
      expect(drift.semi).toBeGreaterThan(50);
      expect(drift.mean).toBeLessThan(4.5);
      expect(drift.p90).toBeLessThan(16);
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드8 P1-6: 동물병원 3단계(케어 카드) 결과 모달 닫기·뒤로가기', () => {
  it('꽃집·동물병원 결과 모달도 저장 전에 닫아 편집·뒤로가기로 돌아갈 수 있다(allowClose)', () => {
    const vet = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/VetScreen.tsx')).toString('utf8');
    const florist = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/FloristScreen.tsx')).toString('utf8');
    expect(vet).toContain('\n        allowClose\n        onEditClose={() => setCheckOpen(false)}');
    expect(florist).toContain('\n        allowClose\n        onEditClose={() => setCheckOpen(false)}');
    expect(vet).not.toContain('allowClose={limitTried}');
    expect(florist).not.toContain('allowClose={limitTried}');
    // 카드 단계 뒤로가기: 작업이 있으면 확인 모달을 띄운다
    expect(vet).toContain("if (!saved && hasWork) {\n      sound.play('tap');\n      setExitConfirm(true);\n      return;\n    }");
  });
});
