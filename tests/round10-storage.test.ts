import { afterEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { createFreeVillage, buildShopOnPlot, makeJobMissionFromTemplate } from '../src/domain/logic';
import { defaultAppearanceForJob as outfit } from '../src/domain/jobOutfit';
import { FIRST_BAKER_ORDER } from '../src/data/baker';
import { SlotConflictError, deleteSlot, isSlotConflictError, loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import type { BakerWorkPayload, GameData, ResidentAppearance, SlotId } from '../src/domain/types';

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

/** 빈 마을 + 빵집(선택: 열린 첫 주문 포함) */
function bakerVillage(name: string, resident: string, now: number, withOpenOrder: boolean): GameData {
  let v = createFreeVillage(1, name, resident, APP, now);
  v = buildShopOnPlot(v, 'p1', 'baker', undefined, { name: '단비', appearance: outfit('baker') }).data;
  if (withOpenOrder) {
    v = {
      ...v,
      missions: [
        makeJobMissionFromTemplate(
          v.village.id,
          1,
          'baker',
          {
            templateId: FIRST_BAKER_ORDER.templateId,
            title: FIRST_BAKER_ORDER.title,
            icon: FIRST_BAKER_ORDER.icon,
            fromName: FIRST_BAKER_ORDER.fromName,
            type: FIRST_BAKER_ORDER.type,
            conditions: FIRST_BAKER_ORDER.conditions,
            reward: FIRST_BAKER_ORDER.reward,
          },
          1,
          now + 100,
        ),
      ],
    };
  }
  return v;
}

async function setup() {
  const db = getDb();
  for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
  resetStoreState();
  return db;
}

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreState();
});

describe('라운드10 P0: 다중 탭 작품·보상 혼입 차단', () => {
  it('저장소: 호출자가 expectedVillageInstanceId 를 빠뜨려도 data.slot.villageInstanceId 가 슬롯 메타와 다르면 SlotConflictError(instance)', async () => {
    const db = await setup();
    const a = bakerVillage('옛 마을', '하늘이', 1000, false);
    await saveGame(db, a, { expectedRevision: 0 });
    const stale = (await loadGame(db, 1))!;
    // 다른 탭: 슬롯 삭제 후 새 마을(revision 1)
    await deleteSlot(db, 1);
    const b = bakerVillage('새 마을', '새싹', 2000, false);
    await saveGame(db, b, { expectedRevision: 0 });
    // 옛 탭 데이터에는 옛 마을 인스턴스가 그대로 담겨 있다 — 옵션 없이 저장해도 저장소가 막는다
    const staleWithWork: GameData = { ...stale, village: { ...stale.village, coins: 999 } };
    let caught: unknown = null;
    try {
      await saveGame(db, staleWithWork, { expectedRevision: 1 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SlotConflictError);
    expect(isSlotConflictError(caught)).toBe(true);
    expect((caught as SlotConflictError).reason).toBe('instance');
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.name).toBe('새 마을');
    expect(kept.village.coins).toBe(b.village.coins);
    expect(kept.slot.villageInstanceId).toBe(b.slot.villageInstanceId);
  });

  it('스토어: 다른 탭이 슬롯 삭제 후 새 마을을 만든 뒤 옛 탭이 주문을 저장하면 차단되고 새 마을에 옛 작품·35코인이 들어가지 않는다', async () => {
    const db = await setup();
    const a = bakerVillage('옛 마을', '하늘이', 1000, false);
    await saveGame(db, a, { expectedRevision: 0 });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    await useGame.getState().openBaker('order', null, 'baker');
    const oldSess = useGame.getState().baker!;
    expect(oldSess.mode).toBe('order');
    expect(oldSess.villageInstanceId).toBe(a.slot.villageInstanceId);
    const oldCoins = useGame.getState().data!.village.coins;

    // 다른 탭: 슬롯 삭제 후 빵집과 열린 주문이 있는 새 마을 생성
    await deleteSlot(db, 1);
    const b = bakerVillage('새 마을', '새싹', 3000, true);
    await saveGame(db, b, { expectedRevision: 0 });
    const bCoins = b.village.coins;

    // 옛 탭: 주문 저장 시도 → 충돌, 최신(새 마을)을 불러오고 옛 세션·초안은 버린다
    const first = await useGame.getState().completeOrder('옛 쿠키', PAYLOAD);
    expect(first.ok).toBe(false);
    expect(first.reason).toBe('slot_conflict');
    const st = useGame.getState();
    expect(st.saveConflict).toBe(true);
    expect(st.data!.village.name).toBe('새 마을');
    expect(st.data!.slot.villageInstanceId).toBe(b.slot.villageInstanceId);
    expect(st.baker).toBeNull();
    expect(st.screen).toBe('village');
    expect(st.data!.works).toHaveLength(0);
    expect(st.data!.village.coins).toBe(bCoins);
    expect(oldCoins).toBe(40);

    // 새 마을 주문이 열려 있어도 옛 세션이 재연결되지 않는다 — 확인 뒤 저장해도 새 마을에 옛 작품이 없다
    useGame.getState().dismissSaveConflict();
    const second = await useGame.getState().completeOrder('옛 쿠키', PAYLOAD);
    expect(second.ok).toBe(false);
    expect(second.coinsGained).toBe(0);
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.name).toBe('새 마을');
    expect(kept.village.coins).toBe(bCoins);
    expect(kept.works).toHaveLength(0);
  });

  it('스토어: 옛 마을 인스턴스가 기록된 주문 세션은 새 마을의 열린 주문에 재연결되지 않고 저장도 막힌다', async () => {
    const db = await setup();
    const b = bakerVillage('새 마을', '새싹', 3000, true);
    await saveGame(db, b, { expectedRevision: 0 });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    const bCoins = useGame.getState().data!.village.coins;
    const bMissionId = useGame.getState().data!.missions.find((m) => m.status === 'open')!.id;
    // 세션에 옛 마을 인스턴스를 기록해 둔 상황(옛 탭이 충돌 뒤 세션을 붙잡고 있던 경우)
    const staleInstance = 'vi-old-village-000';
    useGame.setState({
      screen: 'baker',
      activeJobId: 'baker',
      baker: { mode: 'order', missionId: bMissionId, seedWorkId: null, villageInstanceId: staleInstance },
    });
    // ensureJobMission 이 옛 세션을 새 마을 주문으로 재연결하지 않는다
    const rebound = await useGame.getState().ensureJobMission('baker');
    expect(rebound).toBeNull();
    expect(useGame.getState().baker!.villageInstanceId).toBe(staleInstance);
    // 저장 시도 → slot_conflict 로 막고 DB 를 바꾸지 않는다
    const res = await useGame.getState().completeOrder('옛 쿠키', PAYLOAD);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('slot_conflict');
    expect(useGame.getState().saveConflict).toBe(true);
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.coins).toBe(bCoins);
    expect(kept.works).toHaveLength(0);
    expect(kept.missions.find((m) => m.id === bMissionId)?.status).toBe('open');
  });

  it('스토어: 옛 마을 인스턴스의 자유 창작 세션도 새 마을에 저장되지 않는다', async () => {
    const db = await setup();
    const b = bakerVillage('새 마을', '새싹', 3000, false);
    await saveGame(db, b, { expectedRevision: 0 });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    const bCoins = useGame.getState().data!.village.coins;
    useGame.setState({
      screen: 'baker',
      activeJobId: 'baker',
      baker: { mode: 'free', missionId: null, seedWorkId: null, villageInstanceId: 'vi-old-village-000' },
    });
    const res = await useGame.getState().saveFreeCreation('옛 쿠키', PAYLOAD);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('slot_conflict');
    expect(useGame.getState().saveConflict).toBe(true);
    const kept = (await loadGame(db, 1))!;
    expect(kept.village.coins).toBe(bCoins);
    expect(kept.works).toHaveLength(0);
  });

  it('기존 정상 흐름: 같은 마을에서 충돌(revision) 후 세션은 유지되고 정상 저장은 그대로 된다', async () => {
    const db = await setup();
    const a = bakerVillage('같은 마을', '하늘이', 1000, true);
    await saveGame(db, a, { expectedRevision: 0 });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    const missionId = useGame.getState().data!.missions.find((m) => m.status === 'open')!.id;
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'order', missionId, seedWorkId: null, villageInstanceId: a.slot.villageInstanceId } });
    const res = await useGame.getState().completeOrder('내 쿠키', PAYLOAD);
    expect(res.ok).toBe(true);
    const kept = (await loadGame(db, 1))!;
    expect(kept.works).toHaveLength(1);
    expect(kept.works[0].title).toBe('내 쿠키');
    expect(kept.village.coins).toBeGreaterThan(a.village.coins);
  });
});
