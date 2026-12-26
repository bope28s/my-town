import { afterEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyFreeWork,
  applyMissionCompletion,
  buildBackup,
  buildShopOnPlot,
  compactMissions,
  completedOrderCount,
  createInitialGame,
  importBackupToData,
  MAX_STORED_MISSIONS,
  migrateGameData,
  newVillageInstanceId,
  totalCompletedOrders,
} from '../src/domain/logic';
import { isFirstOrderDone, protagonistOf, protagonistNameOf, playerJobIdOf } from '../src/domain/firstJob';
import {
  SlotConflictError,
  deleteSlot,
  isSlotConflictError,
  loadGame,
  saveGame,
} from '../src/db/repository';
import { getDb, makeTestDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { FIRST_BAKER_ORDER } from '../src/data/baker';
import { OPEN_JOB_IDS, VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { toolWhenEnteringBig } from '../src/data/fashion';
import { CREAM_LAYOUT, creamPlacement } from '../src/render/pastry';
import type {
  BakerWorkPayload,
  FashionWorkPayload,
  GameData,
  JobId,
  Mission,
  ResidentAppearance,
  SlotId,
} from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#ffe1c4',
  hairStyle: 'bob',
  hairColor: '#8b5a3c',
  outfitStyle: 'dress',
  outfitColor: '#ff9db8',
};
const BROWN_PAYLOAD: BakerWorkPayload = {
  kind: 'baker',
  shape: 'cookie',
  doughColor: 'butter',
  bake: 'perfect',
  bakeMeter: 0.5,
  cream: 'pink',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
};
const FASHION_PAYLOAD: FashionWorkPayload = {
  kind: 'fashion',
  base: 'dress',
  strokes: [{ color: 'pink', size: 0.08, pts: [[0.5, 0.45], [0.55, 0.5]] }],
  patterns: [],
  decos: [],
};

function freshTestDb(name: string) {
  return makeTestDb(`round7-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
}

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<boolean> {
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
  for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
  await saveGame(db, data, { expectedRevision: 0 });
  resetStoreState();
  const ok = await useGame.getState().continueGame(data.slot.slotId);
  expect(ok).toBe(true);
  return db;
}

function makeMission(data: GameData, index: number, status: 'completed' | 'open', templateId?: string): Mission {
  return {
    id: `m-old-${index}-${status}`,
    villageId: data.village.id,
    type: 'normal',
    jobId: 'baker',
    templateId: templateId ?? (index % 2 === 0 ? 'baker-first' : 'baker-other'),
    concreteConditions: FIRST_BAKER_ORDER.conditions.map((c) => ({ ...c })),
    progress: status === 'completed' ? 1 : 0,
    status,
    reward: { coins: 25, xp: 10 },
    day: 1 + index,
    ...(status === 'completed' ? { completedAt: 5000 + index } : {}),
    orderTitle: '분홍 크림 딸기 쿠키',
    orderIcon: '🍓',
    fromName: '미나',
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 1-A(P0): 슬롯 삭제 후 새 마을 덮어쓰기 방지 — villageInstanceId', () => {
  it('새 마을마다 고유한 villageInstanceId 가 생기고 저장 레코드에 남는다', async () => {
    const a = createInitialGame(1, '동물병원 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    const b = createInitialGame(1, '꽃집 마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p2', startMode: 'empty' });
    expect(a.slot.villageInstanceId).toBeTruthy();
    expect(b.slot.villageInstanceId).toBeTruthy();
    expect(a.slot.villageInstanceId).not.toBe(b.slot.villageInstanceId);
    expect(newVillageInstanceId(1000)).not.toBe(newVillageInstanceId(1000));
    const db = freshTestDb('instance-id');
    await saveGame(db, a, { expectedRevision: 0 });
    const loaded = (await loadGame(db, 1))!;
    expect(loaded.slot.villageInstanceId).toBe(a.slot.villageInstanceId);
    await db.close();
  });

  it('다른 탭이 슬롯을 삭제하고 새 마을(revision 1)을 만든 뒤 이전 탭이 저장하면 SlotConflictError 로 막고 새 마을을 지킨다', async () => {
    const db = freshTestDb('delete-recreate');
    const gA = createInitialGame(1, '동물병원 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    await saveGame(db, gA, { expectedRevision: 0 });
    const tabA = (await loadGame(db, 1))!;
    const instanceA = tabA.slot.villageInstanceId!;
    expect(tabA.slot.revision).toBe(1);

    // B 탭: 슬롯 삭제 후 꽃집 마을을 새로 만들어 revision 이 1부터 다시 시작한다
    await deleteSlot(db, 1);
    const gB = createInitialGame(1, '꽃집 마을', 'florist', '하늘이', APP, 2000, undefined, { plotId: 'p2', startMode: 'empty' });
    expect(gB.slot.villageInstanceId).not.toBe(instanceA);
    const revB = await saveGame(db, gB, { expectedRevision: 0 });
    expect(revB).toBe(1);

    // A 탭: 같은 revision(1) 이지만 마을 인스턴스가 다르므로 덮어쓰지 않는다
    const stale: GameData = {
      ...tabA,
      village: { ...tabA.village, name: '오래된 동물병원', coins: 9999 },
    };
    let caught: unknown = null;
    try {
      await saveGame(db, stale, { expectedRevision: 1, expectedVillageInstanceId: instanceA });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SlotConflictError);
    expect(isSlotConflictError(caught)).toBe(true);
    expect((caught as SlotConflictError).reason).toBe('instance');
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.name).toBe('꽃집 마을');
    expect(kept.slot.villageInstanceId).toBe(gB.slot.villageInstanceId);
    expect(kept.slot.revision).toBe(1);
    expect(kept.village.coins).toBe(gB.village.coins);
    await db.close();
  });

  it('스토어의 이전 탭이 저장을 시도하면 충돌로 막히고 새 마을의 데이터를 다시 불러온다', async () => {
    const gA = createInitialGame(1, '동물병원 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    const db = await storeWithSavedGame(gA);
    expect(useGame.getState().data!.slot.villageInstanceId).toBe(gA.slot.villageInstanceId);
    // 다른 탭: 삭제 + 꽃집 마을 생성(rev 1)
    await deleteSlot(db, 1);
    const gB = createInitialGame(1, '꽃집 마을', 'florist', '하늘이', APP, 2000, undefined, { plotId: 'p2', startMode: 'empty' });
    await saveGame(db, gB, { expectedRevision: 0 });
    // 이전 탭이 저장 시도 → 충돌
    await useGame.getState()._saveNow({ ...useGame.getState().data!, village: { ...useGame.getState().data!.village, name: '오래된 탭 마을' } });
    expect(useGame.getState().saveConflict).toBe(true);
    expect(useGame.getState().saveConflictMissing).toBe(false);
    const st = useGame.getState();
    expect(st.data!.village.name).toBe('꽃집 마을');
    expect(st.data!.slot.villageInstanceId).toBe(gB.slot.villageInstanceId);
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.name).toBe('꽃집 마을');
    expect(kept.slot.revision).toBe(1);
    st.dismissSaveConflict();
    expect(useGame.getState().saveConflict).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 1-B(P1): 삭제된 슬롯에 저장 시도 — 조용히 넘어가거나 되살리지 않고 충돌 안내', () => {
  it('저장소: 슬롯이 삭제된 뒤 이전 탭이 저장하면 SlotConflictError(deleted) 이고 슬롯을 되살리지 않는다', async () => {
    const db = freshTestDb('deleted-slot');
    const g = createInitialGame(1, '삭제될 마을', 'baker', '하늘이', APP, 1000);
    await saveGame(db, g, { expectedRevision: 0 });
    const tab = (await loadGame(db, 1))!;
    const instanceId = tab.slot.villageInstanceId!;
    await deleteSlot(db, 1);
    let caught: unknown = null;
    try {
      await saveGame(db, tab, { expectedRevision: 1, expectedVillageInstanceId: instanceId });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SlotConflictError);
    expect((caught as SlotConflictError).reason).toBe('deleted');
    expect(await db.slots.get(1)).toBeUndefined();
    expect(await db.villages.get(g.village.id)).toBeUndefined();
    await db.close();
  });

  it('스토어: 삭제된 슬롯에서 저장하면 충돌 모달 상태가 되고 DB 를 덮어쓰지 않으며, 확인하면 타이틀로 돌아간다', async () => {
    const g = createInitialGame(1, '삭제될 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    useGame.getState().enterInterior('baker');
    expect(useGame.getState().screen).toBe('interior');
    await deleteSlot(db, 1);
    await useGame.getState()._saveNow({ ...useGame.getState().data!, village: { ...useGame.getState().data!.village, coins: 7777 } });
    const st = useGame.getState();
    expect(st.saveConflict).toBe(true);
    expect(st.saveConflictMissing).toBe(true);
    // 화면·메모리 데이터는 유지되지만 저장소에는 아무것도 새로 쓰이지 않는다
    expect(st.data).toBeTruthy();
    expect(st.screen).toBe('interior');
    expect(await db.slots.get(1)).toBeUndefined();
    expect(await db.villages.get(g.village.id)).toBeUndefined();
    // 확인 → 타이틀 복귀, 오래된 데이터로 슬롯을 되살리지 않는다
    st.dismissSaveConflict();
    const after = useGame.getState();
    expect(after.saveConflict).toBe(false);
    expect(after.saveConflictMissing).toBe(false);
    expect(after.screen).toBe('title');
    expect(after.data).toBeNull();
    await waitFor(() => useGame.getState().slots.length === 3);
    expect(useGame.getState().slots.find((s) => s.slotId === 1)?.exists).toBe(false);
    expect(await db.slots.get(1)).toBeUndefined();
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 1-C(P1): 충돌 후 확인·최신 불러오기 — 제작 화면이 비지 않고 조작 가능', () => {
  it('빵집 주문 저장 충돌 뒤에도 screen=baker·baker 세션이 남아 있고, 최신 저장을 다시 불러온 뒤에도 이어진다', async () => {
    const g = createInitialGame(1, '충돌 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = useGame.getState().data!.missions.find((m) => m.status === 'open')!.id;
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'order', missionId, seedWorkId: null } });
    // 다른 탭이 먼저 주문을 완료해 rev2 로 저장
    const other = (await loadGame(db, 1))!;
    const done = applyMissionCompletion(other, { missionId: other.missions.find((m) => m.status === 'open')!.id, work: { title: '다른 탭 쿠키', payload: BROWN_PAYLOAD }, now: 2500 });
    await saveGame(db, done.data, { expectedRevision: 1 });
    // 이 탭이 작품을 저장하려다 충돌
    const res = await useGame.getState().completeOrder('내 쿠키', BROWN_PAYLOAD);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('slot_conflict');
    const st = useGame.getState();
    expect(st.saveConflict).toBe(true);
    expect(st.saveConflictMissing).toBe(false);
    // 제작 화면과 세션이 그대로 남아 있어야 한다(예전에는 baker:null 로 비어 버렸다)
    expect(st.screen).toBe('baker');
    expect(st.baker).not.toBeNull();
    expect(st.baker?.mode).toBe('order');
    // 데이터는 다른 탭의 최신 저장(작품 1개)
    expect(st.data!.works).toHaveLength(1);
    expect(st.data!.slot.revision).toBe(2);
    // '최신 저장 다시 불러오기' → 안내가 닫히고 화면·세션 유지
    await useGame.getState().reloadLatestSave();
    const afterReload = useGame.getState();
    expect(afterReload.saveConflict).toBe(false);
    expect(afterReload.screen).toBe('baker');
    expect(afterReload.baker).not.toBeNull();
    expect(afterReload.data!.works).toHaveLength(1);
    // 최신 저장 위에서 새 주문 세션을 이어서 만들 수 있다(조작 가능)
    const nextMission = await useGame.getState().ensureJobMission('baker');
    expect(nextMission).toBeTruthy();
    expect(useGame.getState().screen).toBe('baker');
    expect(useGame.getState().baker).not.toBeNull();
  });

  it('부티크 자유 창작 충돌 뒤에도 확인을 누르면 화면·세션이 그대로 남는다', async () => {
    const g = createInitialGame(1, '충돌 마을', 'fashion', '하늘이', APP, 1000, undefined, { plotId: 'p4', startMode: 'empty' });
    const db = await storeWithSavedGame(g);
    useGame.setState({ screen: 'fashion', activeJobId: 'fashion', baker: { mode: 'free', missionId: null, seedWorkId: null } });
    const other = (await loadGame(db, 1))!;
    // 다른 탭이 자유 작품을 하나 저장(rev2)
    const otherNext = applyFreeWork(other, FASHION_PAYLOAD, '다른 탭 옷').data;
    await saveGame(db, otherNext, { expectedRevision: 1 });
    const res = await useGame.getState().saveFreeCreation('내 옷', FASHION_PAYLOAD);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('slot_conflict');
    expect(useGame.getState().saveConflict).toBe(true);
    expect(useGame.getState().screen).toBe('fashion');
    expect(useGame.getState().baker?.mode).toBe('free');
    expect(useGame.getState().data!.works).toHaveLength(1);
    useGame.getState().dismissSaveConflict();
    const st = useGame.getState();
    expect(st.saveConflict).toBe(false);
    expect(st.screen).toBe('fashion');
    expect(st.baker?.mode).toBe('free');
    expect(st.data!.works).toHaveLength(1);
  });

  it('충돌 안내 컴포넌트는 삭제/변경 원인을 구분해 보여 준다', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SaveStatus.tsx')).toString('utf8');
    expect(src).toContain('data-conflict-kind={saveConflictMissing ? \'missing\' : \'changed\'}');
    expect(src).toContain('다른 탭에서 이 마을을 지웠어요');
    expect(src).toContain('{!saveConflictMissing && (');
    expect(src).toContain('data-error-kind={saveErrorKind');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 1-D(P1): 상단 다시 저장의 거짓 성공 분리', () => {
  it('작품 저장 실패 뒤 retrySave 는 빈 데이터를 저장해 성공으로 알리지 않는다 — 작품 화면의 다시 저장으로만 복구', async () => {
    const g = createInitialGame(1, '저장 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = g.missions[0].id;
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'order', missionId, seedWorkId: null } });
    const beforeCoins = useGame.getState().data!.village.coins;
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError: 저장 공간이 가득 찼어요', 'QuotaExceededError');
    });
    const failed = await useGame.getState().completeOrder('딸기 쿠키', BROWN_PAYLOAD);
    expect(failed.ok).toBe(false);
    expect(failed.reason).toBe('save_failed');
    expect(useGame.getState().saveError).toBeTruthy();
    expect(useGame.getState().saveErrorKind).toBe('work');
    expect(useGame.getState().data!.works).toHaveLength(0);
    // 상단 배너의 다시 저장을 불러도 성공 안내가 나오지 않고 빈 작품이 저장되지 않는다
    const retried = await useGame.getState().retrySave();
    expect(retried).toBe(false);
    expect(useGame.getState().toast?.text ?? '').not.toContain('저장했어요');
    expect(useGame.getState().toast?.text ?? '').toContain('작품 화면');
    expect(useGame.getState().data!.works).toHaveLength(0);
    expect(useGame.getState().data!.village.coins).toBe(beforeCoins);
    expect(useGame.getState().saveErrorKind).toBe('work');
    expect((await loadGame(db, 1))!.works).toHaveLength(0);
    // 작품 화면의 다시 저장(completeOrder)으로만 실제 저장·보상
    putSpy.mockRestore();
    const ok = await useGame.getState().completeOrder('딸기 쿠키', BROWN_PAYLOAD);
    expect(ok.ok).toBe(true);
    expect(useGame.getState().saveError).toBeNull();
    expect(useGame.getState().saveErrorKind).toBeNull();
    expect(useGame.getState().data!.works).toHaveLength(1);
    expect((await loadGame(db, 1))!.works).toHaveLength(1);
  });

  it('일반 자동 저장 실패는 원인이 general 로 분리되고, 상단 다시 저장으로 실제 복구된다', async () => {
    const g = createInitialGame(1, '일반 저장 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const day0 = useGame.getState().data!.village.day;
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    await useGame.getState()._saveNow({ ...useGame.getState().data!, village: { ...useGame.getState().data!.village, day: day0 + 1 } });
    expect(useGame.getState().saveError).toBeTruthy();
    expect(useGame.getState().saveErrorKind).toBe('general');
    expect((await loadGame(db, 1))!.village.day).toBe(day0);
    putSpy.mockRestore();
    const ok = await useGame.getState().retrySave();
    expect(ok).toBe(true);
    expect(useGame.getState().toast?.text ?? '').toContain('저장했어요');
    expect(useGame.getState().saveError).toBeNull();
    expect(useGame.getState().saveErrorKind).toBeNull();
    expect((await loadGame(db, 1))!.village.day).toBe(day0 + 1);
  });

  it('상단 배너는 작품 저장 실패일 때 [다시 저장] 버튼 대신 작품 화면에서 다시 저장하라고 안내한다', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SaveStatus.tsx')).toString('utf8');
    expect(src).toContain("saveErrorKind === 'work' ? ' 작품 화면의 [다시 저장]을 눌러 주세요.' : ''");
    expect(src).toContain("{saveErrorKind !== 'work' && (");
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 1-E(P1): 저장 실패 상태의 백업은 DB 옛 데이터가 아니라 현재 메모리 최신 상태 기준', () => {
  it('저장이 밀린 사이 바뀐 코인·날짜가 백업 JSON 에 반영된다(일반·가벼운 백업 모두)', async () => {
    const g = createInitialGame(1, '백업 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const day0 = useGame.getState().data!.village.day;
    const coins0 = useGame.getState().data!.village.coins;
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    await useGame.getState()._saveNow({
      ...useGame.getState().data!,
      village: { ...useGame.getState().data!.village, day: day0 + 1, coins: coins0 + 42 },
    });
    expect(useGame.getState().saveError).toBeTruthy();
    // DB 는 아직 옛 상태
    const dbState = (await loadGame(db, 1))!;
    expect(dbState.village.day).toBe(day0);
    expect(dbState.village.coins).toBe(coins0);
    // 메모리 최신 상태(day+1, coins+42)로 백업된다
    const fullText = await useGame.getState().exportBackup();
    expect(fullText).toBeTruthy();
    const full = JSON.parse(fullText!) as { data: { village: { day: number; coins: number } } };
    expect(full.data.village.day).toBe(day0 + 1);
    expect(full.data.village.coins).toBe(coins0 + 42);
    expect(useGame.getState().saveError).toBeTruthy();
    const compactText = await useGame.getState().exportBackup({ compact: true });
    expect(compactText).toBeTruthy();
    const compact = JSON.parse(compactText!) as { data: { village: { day: number; coins: number } } };
    expect(compact.data.village.day).toBe(day0 + 1);
    expect(compact.data.village.coins).toBe(coins0 + 42);
    putSpy.mockRestore();
  });

  it('작품 저장 실패 상태에서 백업해도 오류가 지워지지 않고 현재 작품 목록 그대로 내보낸다', async () => {
    const g = createInitialGame(1, '작품 백업 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = g.missions[0].id;
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'order', missionId, seedWorkId: null } });
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });
    await useGame.getState().completeOrder('쿠키', BROWN_PAYLOAD);
    expect(useGame.getState().saveErrorKind).toBe('work');
    const text = await useGame.getState().exportBackup();
    expect(text).toBeTruthy();
    const parsed = JSON.parse(text!) as { data: { works: unknown[]; village: { coins: number } } };
    expect(parsed.data.works).toHaveLength(0);
    expect(parsed.data.village.coins).toBe(useGame.getState().data!.village.coins);
    expect(useGame.getState().saveError).toBeTruthy();
    expect(useGame.getState().saveErrorKind).toBe('work');
    putSpy.mockRestore();
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 2-A(P1): 구버전 다른 슬롯으로 옮긴 마을의 주인공 유지 — 192개 조합', () => {
  function permutations<T>(arr: T[]): T[][] {
    if (arr.length <= 1) return [arr];
    const out: T[][] = [];
    arr.forEach((v, i) => {
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      permutations(rest).forEach((p) => out.push([v, ...p]));
    });
    return out;
  }

  it('4가지 첫 직업 × 24가지 가게 순서 × 2가지 슬롯 이동 = 192조합에서 protagonistOf·이름·직업·마이그레이션이 주인공을 유지한다', () => {
    const perms = permutations([...OPEN_JOB_IDS]);
    expect(perms.length).toBe(24);
    const firstJobs: JobId[] = ['baker', 'florist', 'vet', 'fashion'];
    const moves: Array<{ from: SlotId; to: SlotId }> = [
      { from: 1, to: 2 },
      { from: 2, to: 3 },
    ];
    let combos = 0;
    let idx = 0;
    for (const firstJob of firstJobs) {
      for (const order of perms) {
        for (const mv of moves) {
          const target = mv.to;
          // 새 마을을 target 슬롯에 firstJob 으로 시작하고, 나머지 가게를 order 순서대로 짓는다
          let g = createInitialGame(target, '옮긴 마을', firstJob, '첫주민', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
          g = { ...g, village: { ...g.village, coins: 50000 } };
          const plots = VILLAGE_PLOT_IDS.filter((p) => p !== 'p1');
          const rest = order.filter((j) => j !== firstJob);
          let pi = 0;
          for (const job of rest) {
            const res = buildShopOnPlot(g, plots[pi++], job, undefined, { name: `친구${pi}`, appearance: APP }, 3000);
            expect(res.ok).toBe(true);
            g = res.data;
          }
          expect(g.buildings).toHaveLength(4);
          // 구버전에서 다른 슬롯(from)에 있던 저장을 이 슬롯(target)으로 옮긴 상태를 만든다:
          // 주인공 ID 는 r-s{from}-player 이고 protagonistId 는 없다
          const movedResidents = g.residents.map((r) => (r.id === `r-s${target}-player` ? { ...r, id: `r-s${mv.from}-player` } : r));
          const rot = idx % movedResidents.length;
          const shuffled = [...movedResidents.slice(rot), ...movedResidents.slice(0, rot)];
          if (idx % 2 === 0) shuffled.reverse();
          const legacy: GameData = {
            ...g,
            residents: shuffled,
            village: { ...g.village, protagonistId: undefined },
            slot: { ...g.slot, villageInstanceId: undefined },
          };
          expect(protagonistOf(legacy)?.name).toBe('첫주민');
          expect(protagonistOf(legacy)?.jobId).toBe(firstJob);
          expect(protagonistNameOf(legacy)).toBe('첫주민');
          expect(playerJobIdOf(legacy)).toBe(firstJob);
          // 마이그레이션이 옮겨진 주인공 ID 를 protagonistId 로 고정한다
          const migrated = migrateGameData(legacy);
          expect(migrated.village.protagonistId).toBe(`r-s${mv.from}-player`);
          expect(protagonistOf(migrated)?.name).toBe('첫주민');
          // 백업 복원(다른 슬롯)에서도 옮겨진 주인공이 유지된다
          const imported = importBackupToData(buildBackup(migrated), (((target % 3) + 1) as SlotId), 7000);
          expect(protagonistOf(imported)?.name).toBe('첫주민');
          expect(protagonistOf(imported)?.jobId).toBe(firstJob);
          expect(imported.village.protagonistId).toBe(protagonistOf(imported)?.id);
          combos += 1;
          idx += 1;
        }
      }
    }
    expect(combos).toBe(192);
  });

  it('현재 슬롯 번호 주인공(r-s{n}-player)이 있으면 다른 슬롯 패턴보다 먼저 고른다', () => {
    const g = createInitialGame(2, '슬롯 마을', 'baker', '현재주민', APP, 1000);
    const withOld = g.residents.map((r) =>
      r.id === 'r-s2-player' ? r : r.isGuide ? r : { ...r, id: 'r-s1-player', name: '옛주민' },
    );
    const data: GameData = { ...g, residents: withOld, village: { ...g.village, protagonistId: undefined } };
    expect(protagonistOf(data)?.name).toBe('현재주민');
    expect(protagonistOf(data)?.id).toBe('r-s2-player');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 2-B(P2): 장기 플레이 401건+ — 전체 완료 주문 수·첫 주문 판정이 누적치 반영', () => {
  function compacted401(): GameData {
    const base = createInitialGame(1, '긴 마을', 'baker', '하늘이', APP, 1000);
    // 첫 주문(baker-first)은 가장 오래돼 정리에서 빠지도록 index 0 에만 둔다
    const completed: Mission[] = Array.from({ length: 401 }, (_, i) =>
      makeMission(base, i, 'completed', i === 0 ? 'baker-first' : 'baker-other'),
    );
    const open = makeMission(base, 9999, 'open', 'baker-first');
    const raw: GameData = {
      ...base,
      missions: [...completed, open],
      village: { ...base.village, orderCounts: { baker: 401, florist: 0, vet: 0, fashion: 0 } },
    };
    const compacted = compactMissions(raw);
    expect(compacted.missions.length).toBeLessThanOrEqual(MAX_STORED_MISSIONS);
    expect(compacted.missions.some((m) => m.status === 'completed' && m.templateId === 'baker-first')).toBe(false);
    return compacted;
  }

  it('150건으로 정리된 마을에서도 누적 완료 주문 수·첫 주문 완료 판정이 401건을 반영한다', () => {
    const data = compacted401();
    expect(data.missions.filter((m) => m.status === 'completed')).toHaveLength(149);
    expect(completedOrderCount(data, 'baker')).toBe(401);
    expect(totalCompletedOrders(data)).toBe(401);
    // 첫 주문 기록은 정리에서 사라졌지만 누적치로 완료 판정 → 첫 주문 안내가 다시 뜨지 않는다
    expect(isFirstOrderDone(data, 'baker')).toBe(true);
    expect(isFirstOrderDone(data)).toBe(true);
    // 네 직업 누적 합산
    const multi: GameData = {
      ...data,
      village: { ...data.village, orderCounts: { baker: 401, florist: 120, vet: 33, fashion: 7 } },
    };
    expect(totalCompletedOrders(multi)).toBe(561);
    // 막 시작한 마을은 여전히 미완료
    const fresh = createInitialGame(1, '새 마을', 'baker', '하늘이', APP, 1000);
    expect(isFirstOrderDone(fresh, 'baker')).toBe(false);
    expect(totalCompletedOrders(fresh)).toBe(0);
  });

  it('마이그레이션·백업 복원으로 401건이 정리돼도 누적 수와 첫 주문 판정이 유지된다', () => {
    const base = createInitialGame(1, '긴 마을', 'baker', '하늘이', APP, 1000);
    const completed: Mission[] = Array.from({ length: 401 }, (_, i) => makeMission(base, i, 'completed', i === 0 ? 'baker-first' : 'baker-other'));
    const open = makeMission(base, 9999, 'open', 'baker-first');
    // orderCounts 가 없던 옛 저장: 정리 전 주문 목록에서 누적 수를 채운다
    const legacy: GameData = { ...base, missions: [...completed, open], village: { ...base.village, orderCounts: undefined } };
    const migrated = migrateGameData(legacy);
    expect(migrated.village.orderCounts?.baker).toBe(401);
    expect(migrated.missions.length).toBeLessThanOrEqual(MAX_STORED_MISSIONS);
    expect(completedOrderCount(migrated, 'baker')).toBe(401);
    expect(totalCompletedOrders(migrated)).toBe(401);
    expect(isFirstOrderDone(migrated, 'baker')).toBe(true);
    const imported = importBackupToData(buildBackup(legacy), 2, 9000);
    expect(imported.village.orderCounts?.baker).toBe(401);
    expect(totalCompletedOrders(imported)).toBe(401);
    expect(isFirstOrderDone(imported, 'baker')).toBe(true);
  });

  it('오늘의 마을 완료 주문 표시는 missions 건수가 아니라 누적 합산(totalCompletedOrders)을 쓴다', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Modals.tsx')).toString('utf8');
    expect(src).toContain('const completed = totalCompletedOrders(data);');
    expect(src).not.toContain("data.missions.filter((m) => m.status === 'completed' && (OPEN_JOB_IDS as string[]).includes(m.jobId)).length");
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 3-A(P0): 부티크 크게 그리기 — 장식·도장 상태로 진입하면 붓으로 전환', () => {
  it('toolWhenEnteringBig 은 deco·pattern 을 brush 로, brush·eraser 는 그대로 둔다', () => {
    expect(toolWhenEnteringBig('deco')).toBe('brush');
    expect(toolWhenEnteringBig('pattern')).toBe('brush');
    expect(toolWhenEnteringBig('brush')).toBe('brush');
    expect(toolWhenEnteringBig('eraser')).toBe('eraser');
  });

  it('FashionScreen 의 크게 그리기 토글이 toolWhenEnteringBig 으로 도구를 맞추고, 큰 도구 바에는 붓·지우개만 있다', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/FashionScreen.tsx')).toString('utf8');
    expect(src).toContain('if (next) setTool((t) => toolWhenEnteringBig(t));');
    expect(src).toContain('setBig(next);');
    // 크게 그리기 바에는 붓·지우개만 있고 장식/도장 버튼이 없다
    const barStart = src.indexOf('fashion-big-bar');
    const barEnd = src.indexOf('data-testid="fashion-tools"', barStart);
    expect(barStart).toBeGreaterThan(0);
    const bar = src.slice(barStart, barEnd);
    expect(bar).toContain('fashion-big-brush');
    expect(bar).toContain('fashion-big-eraser');
    expect(bar).not.toContain('fashion-tool-deco');
    expect(bar).not.toContain('fashion-tool-pattern');
    // 캔버스는 현재 tool 을 그대로 쓰므로 화면 data-tool·배지·드래그 동작이 같은 상태를 공유한다
    expect(src).toContain('data-tool={tool}');
    expect(src).toContain('data-tool={tool}');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 3-B(P2): 작은 화면 겹침·글자 넘침·완성 모달 닫기·제빵 단계 UX', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css')).toString('utf8');
  const bakerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/BakerScreen.tsx')).toString('utf8');
  const fashionSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/FashionScreen.tsx')).toString('utf8');
  const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pixi/BakerStage.tsx')).toString('utf8');
  const resultSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/WorkResultModal.tsx')).toString('utf8');

  it('플로리스트 첫 안내 겹침: 좁은 화면(≤839px)에서 마을 안내 배너를 칩·성장 배지 줄 아래로 내린다', () => {
    expect(css).toContain('@media (max-width: 839px) {');
    const m = css.match(/@media \(max-width: 839px\) \{\s*\.village-hint-wrap \{([^}]*)\}/);
    expect(m).toBeTruthy();
    expect(m![1]).toContain('top: 50px;');
    expect(m![1]).toContain('max-width: calc(100% - 20px);');
  });

  it('동물병원 도구 이름 줄바꿈: 어느 해상도에서도 .vet-tool-card .shape-name 이 줄바꿈된다', () => {
    // 미디어 쿼리 밖 전역 규칙이 white-space: normal 을 보장한다
    const idx = css.lastIndexOf('.vet-tool-card .shape-name {');
    expect(idx).toBeGreaterThan(0);
    const block = css.slice(idx, css.indexOf('}', idx));
    expect(block).toContain('white-space: normal;');
    expect(block).toContain('overflow-wrap: anywhere;');
    expect(css).toContain('.vet-tool-card {\n  height: auto;');
  });

  it('제빵·부티크 완성 모달: 저장 전에도 X·편집으로 돌아가기로 편집 화면에 돌아갈 수 있다', () => {
    // 부티크: WorkResultModal 에 allowClose 를 항상 연결
    expect(fashionSrc).toContain('        allowClose\n        onEditClose={() => setCheckOpen(false)}');
    expect(fashionSrc.includes('data-testid="result-edit-close-btn"')).toBe(false); // 버튼은 공통 모달에 있다
    expect(resultSrc).toContain('onClose={saved ? onClose : allowClose ? onEditClose : undefined}');
    expect(resultSrc).toContain('data-testid="result-edit-close-btn"');
    expect(resultSrc).toContain('{allowClose && onEditClose && (');
    // 제빵: 인라인 결과 모달도 저장 전 닫기 허용
    expect(bakerSrc).toContain('? () => { setCheckOpen(false); setCelebrate(false); leaveBaker(); }\n              : () => { setCheckOpen(false); setCelebrate(false); }');
    expect(bakerSrc).toContain('lockBackdrop={!saved}');
    expect(bakerSrc).toContain('data-testid="result-edit-close-btn"');
  });

  it('제빵 1단계: 밀대질(rollProgress<1) 전에는 오븐에 굽기로 넘어가지 않는다', () => {
    expect(bakerSrc).toContain('if (rollProgress < 1) {');
    expect(bakerSrc).toContain("setToast('밀대로 반죽을 먼저 쫙 펴 주세요!', 'rotate', 'soft');");
    expect(bakerSrc).toContain("data-ready={rollProgress >= 1 ? 'true' : 'false'}");
    expect(bakerSrc).toContain("rollProgress < 1 ? 'is-locked' : ''");
    expect(bakerSrc).toContain("aria-label={rollProgress < 1 ? '오븐에 굽기 (밀대로 반죽을 먼저 펴 주세요)' : '오븐에 굽기'}");
  });

  it('제빵 3단계: 놓인 토핑은 바로 삭제하지 않고 선택해 크기·회전을 조절한 뒤 빼기 버튼으로 뺀다', () => {
    // 무대: 토핑 탭 히트 시 삭제가 아니라 선택 콜백
    expect(stageSrc).toContain('latest.current.onSelectTopping(i);');
    expect(stageSrc).not.toContain('onRemoveTopping');
    expect(stageSrc).toContain("ring.label = 'topping-selection-ring';");
    expect(stageSrc).toContain('selectedTopping');
    // 화면: 선택한 토핑에 크기·회전 변경을 적용하고, 빼기 버튼으로만 삭제
    expect(bakerSrc).toContain('const [selectedTopping, setSelectedTopping] = useState<number | null>(null);');
    expect(bakerSrc).toContain('const applyTuneScale = (next: number) => {');
    expect(bakerSrc).toContain('const applyTuneRot = (delta: number) => {');
    expect(bakerSrc).toContain('data-testid="top-remove-btn"');
    expect(bakerSrc).toContain('selectedTopping={selectedTopping}');
    expect(bakerSrc).toContain('data-selected-topping={selectedTopping ?? \'\'}');
    // 좁은 화면에서 쿠키 위에 겹치는 꾸미기 안내 알약이 캔버스 탭을 가로채지 않는다
    const hintIdx = css.indexOf('.baker-topbar .decorate-hint {');
    expect(hintIdx).toBeGreaterThan(0);
    expect(css.slice(hintIdx, css.indexOf('}', hintIdx))).toContain('pointer-events: none;');
  });

  it('하트 쿠키 크림이 모양 중심에 놓인다(우하단 치우침 보정)', () => {
    expect(Math.abs(CREAM_LAYOUT.heart.dx)).toBeLessThan(0.001);
    expect(Math.abs(CREAM_LAYOUT.heart.dy)).toBeLessThan(0.001);
    const cp = creamPlacement('heart', 100, 100, 200);
    expect(cp.cx).toBeCloseTo(100);
    expect(cp.cy).toBeCloseTo(100);
    expect(CREAM_LAYOUT.heart.w).toBeLessThan(CREAM_LAYOUT.cookie.w);
    expect(CREAM_LAYOUT.heart.w).toBeGreaterThan(CREAM_LAYOUT.star.w);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드7 4: 마을 내 주인공 이동 — 선택 링·걸어가기·터치 우선순위', () => {
  const sceneSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pixi/VillageScene.tsx')).toString('utf8');
  const screenSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/VillageScreen.tsx')).toString('utf8');

  it('VillageScene: 주인공 선택·이동 API 와 스냅샷(playerWalk)이 있고, 걷기 속도·도착 정지가 구현돼 있다', () => {
    expect(sceneSrc).toContain('selectPlayer(): void;');
    expect(sceneSrc).toContain('clearPlayerSelection(): void;');
    expect(sceneSrc).toContain('walkPlayerTo(lx: number, ly: number): boolean;');
    expect(sceneSrc).toContain('getPlayerClientPoint(): { x: number; y: number } | null;');
    expect(sceneSrc).toContain('playerWalk: {');
    expect(sceneSrc).toContain('moving: playerWalking && !!playerTarget,');
    // 라운드9: 다리 건너 장거리 이동도 경쾌하게 — 걷기 속도 상향(430)
    expect(sceneSrc).toContain("const PLAYER_WALK_SPEED = 430;");
    expect(sceneSrc).toContain('playerRing.visible = false;');
    // 도착·정지: 목표를 비우고 걷기 표시를 끈다(라운드8: 다리 경유 경로를 차례로 걷는 구조로 바뀜)
    expect(sceneSrc).toContain('player.moving = false;\n            setPlayerWalking(false);');
    expect(sceneSrc).toContain("player.phase += dt * (player.moving ? 1.7 : 0.8);");
  });

  it('VillageScene: 주인공 탭 → 선택(링), 길/빈 땅 탭 → 걸어가기, 건물·NPC·빈 부지는 기존 동작 유지', () => {
    // 내 캐릭터를 탭하면 선택 + 말풍선
    expect(sceneSrc).toContain('setPlayerSelected(true);\n        sound.play(\'select\');');
    // 라운드9: 건물을 누르면 항상 문 앞까지 걸어간 뒤 입장 확인(바로 입장하지 않음)
    expect(sceneSrc).toContain('startWalkToBuilding(b.jobId);');
    expect(sceneSrc).toContain('const startWalkToBuilding = (jobId: JobId): boolean => {');
    // 빈터도 표지판 앞까지 걸어간 뒤 짓기 창·안내를 연다
    expect(sceneSrc).toContain('startWalkToPlot(v.plotId, v.futureJob ?? undefined);');
    // 길·빈 땅을 누르면(선택했거나 걷는 중) 새 방향으로 걷는다 (라운드8: 지형·경로 판정 planWalk 사용)
    expect(sceneSrc).toContain('if (playerSelected || playerTarget || playerWalking) {\n        startPlayerWalk(lx, ly);');
    expect(sceneSrc).toContain('const plan = planWalk(from, { x: lx, y: ly }, obstacles);');
    expect(sceneSrc).toContain('buildObstacles');
  });

  it('VillageScreen: 좌상단 내 이름·직업 칩이 선택 버튼이고, 선택 시 이동 안내 배너·취소가 뜬다', () => {
    expect(screenSrc).toContain('const [playerSelected, setPlayerSelected] = useState(false);');
    expect(screenSrc).toContain('onPlayerSelectChange={(sel) => {');
    expect(screenSrc).toContain('<button\n            type="button"\n            className={`village-player-chip ${playerSelected ? \'is-selected\' : \'\'} ${playerSelected && playerWalking ? \'is-walking\' : \'\'}`}\n            data-testid="player-chip"');
    expect(screenSrc).toContain('if (playerSelected) apiRef.current?.clearPlayerSelection();\n              else apiRef.current?.selectPlayer();');
    expect(screenSrc).toContain('data-testid="village-player-move-banner"');
    expect(screenSrc).toContain('data-testid="village-player-move-cancel"');
    expect(screenSrc).toContain('{!hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops && (');
  });

  it('마을 플레이어 칩 CSS: 버튼 클릭 가능·선택 상태 스타일', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css')).toString('utf8');
    const idx = css.indexOf('.village-player-chip {');
    const block = css.slice(idx, css.indexOf('}', idx));
    expect(block).toContain('pointer-events: auto;');
    expect(block).toContain('cursor: pointer;');
    expect(css).toContain('.village-player-chip.is-selected {');
    expect(css).toContain('.player-move-banner.village-player-banner {');
  });
});
