import { afterEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  addPlacement,
  applyMissionCompletion,
  buildBackup,
  buildCompactBackup,
  checkBackupTextSize,
  compactMissions,
  completedOrderCount,
  createInitialGame,
  hasShopForJob,
  importBackupToData,
  isLegacyFloristHiddenPlacement,
  MAX_STORED_MISSIONS,
  migrateGameData,
  parseBackupText,
  primaryShopJobId,
  validateBackupObject,
  visiblePlacements,
  visiblePlacementsForBuilding,
  BACKUP_MAX_CHARS,
  COMPACT_BACKUP_FASHION,
} from '../src/domain/logic';
import {
  DEFAULT_RESIDENT_NAME,
  orderedGiftResidents,
  playerJobIdOf,
  protagonistNameOf,
  protagonistOf,
} from '../src/domain/firstJob';
import {
  SlotConflictError,
  deleteSlot,
  importBackupText,
  isSlotConflictError,
  listSlotSummaries,
  loadGame,
  saveGame,
} from '../src/db/repository';
import { getDb, makeTestDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { FIRST_BAKER_ORDER } from '../src/data/baker';
import { floristWaterUi, WATER_SWEET_MAX, WATER_SWEET_MIN, waterLevelFromMeter } from '../src/data/florist';
import { DEFAULT_FLORIST_LAYOUT, INITIAL_PLAYER_SPOT_PREF, ITEM_BY_ID, defaultLayoutFor } from '../src/data/catalog';
import { footprintOf } from '../src/domain/logic';
import { VILLAGE_PLOT_IDS, OPEN_JOB_IDS } from '../src/data/jobs';
import type {
  BakerWorkPayload,
  FashionStroke,
  FashionWorkPayload,
  GameData,
  JobId,
  Mission,
  Placement,
  ResidentAppearance,
  SlotId,
  VetWorkPayload,
  FloristWorkPayload,
} from '../src/domain/types';
import {
  applyPendingUpdate,
  isReloadSafeState,
  isUpdatePending,
  markUpdateWaiting,
  subscribeUpdatePending,
  watchServiceWorkerUpdates,
  SKIP_WAITING_MESSAGE,
} from '../src/pwa/autoUpdate';

const APP: ResidentAppearance = {
  skin: '#ffe1c4',
  hairStyle: 'bob',
  hairColor: '#8b5a3c',
  outfitStyle: 'dress',
  outfitColor: '#ff9db8',
};
const BROWN_PAYLOAD: BakerWorkPayload = {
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
const VET_PAYLOAD: VetWorkPayload = {
  kind: 'vet',
  animal: 'dog',
  clues: ['tired', 'tummy', 'throat'],
  formula: { ingredients: ['ginseng', 'ginger', 'bellflower'], main: 'ginseng', grind: 2, heat: 'mid' },
  remedyName: '활력 충전 인삼 시럽',
  form: 'syrup',
  formColor: '#E2B45F',
  matched: true,
  reactionId: 'great-syrup',
  reactionTitle: '한 모금 반짝!',
  reactionLine: '강아지 콩이가 시럽을 홀짝! 눈이 반짝반짝 별빛으로 빛나요!',
  card: 'heart',
};
const FLORIST_PAYLOAD: FloristWorkPayload = {
  kind: 'florist',
  style: 'bouquet',
  flower: 'rose',
  leaf: 'green',
  trimmed: 0,
  water: 0.7,
  waterLevel: 'perfect',
  wrap: 'cream',
  ribbon: 'pink',
  card: 'heart',
};

function freshTestDb(name: string) {
  return makeTestDb(`round6-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
}

async function waitFor(cond: () => boolean, timeoutMs = 1500): Promise<boolean> {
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
    data: null,
    baker: null,
    activityDrafts: {},
    lastReward: null,
    history: { past: [], future: [] },
    selectedPlacementId: null,
    saveError: null,
    saveConflict: false,
    busy: false,
    modal: null,
    editing: false,
    toast: null,
    activeJobId: 'baker',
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

function makeMission(data: GameData, index: number, status: 'completed' | 'open'): Mission {
  return {
    id: `m-old-${index}-${status}`,
    villageId: data.village.id,
    type: 'normal',
    jobId: 'baker',
    templateId: index % 2 === 0 ? 'baker-first' : 'baker-other',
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
  applyPendingUpdate();
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 01: 저장 실패 — 실제 저장 뒤에만 보상 확정, 재시도 중복 없음', () => {
  it('IndexedDB 쓰기가 실패하면 보상·성공 안내 없이 편집 상태를 유지하고, 다시 저장하면 한 번만 보상한다', async () => {
    const g = createInitialGame(1, '저장 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    const missionId = g.missions[0].id;
    useGame.setState({
      screen: 'baker',
      activeJobId: 'baker',
      baker: { mode: 'order', missionId, seedWorkId: null },
    });
    const beforeCoins = useGame.getState().data!.village.coins;
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new Error('QuotaExceededError: 저장 공간이 가득 찼어요');
    });
    const failed = await useGame.getState().completeOrder('딸기 쿠키', BROWN_PAYLOAD);
    expect(failed.ok).toBe(false);
    expect(failed.reason).toBe('save_failed');
    expect(failed.coinsGained).toBe(0);
    // 실패: 메모리 데이터도 그대로(작품 0, 코인 그대로, 주문 미완료) → 편집·재시도 가능
    const mid = useGame.getState().data!;
    expect(mid.works).toHaveLength(0);
    expect(mid.village.coins).toBe(beforeCoins);
    expect(mid.missions.find((m) => m.id === missionId)?.status).toBe('open');
    expect(useGame.getState().saveError).toBeTruthy();
    expect((await loadGame(db, 1))!.works).toHaveLength(0);

    putSpy.mockRestore();
    const retried = await useGame.getState().completeOrder('딸기 쿠키', BROWN_PAYLOAD);
    expect(retried.ok).toBe(true);
    expect(retried.coinsGained).toBe(35);
    const after = useGame.getState().data!;
    expect(after.works).toHaveLength(1);
    expect(after.village.coins).toBe(beforeCoins + 35);
    expect(useGame.getState().saveError).toBeNull();
    const persisted = await loadGame(db, 1);
    expect(persisted!.works).toHaveLength(1);
    expect(persisted!.village.coins).toBe(beforeCoins + 35);
    // 다시 눌러도 이미 완료된 주문이라 보상이 두 번 들어가지 않는다
    const again = await useGame.getState().completeOrder('딸기 쿠키', BROWN_PAYLOAD);
    expect(again.ok).toBe(false);
    expect(useGame.getState().data!.works).toHaveLength(1);
    expect(useGame.getState().data!.village.coins).toBe(beforeCoins + 35);
  });

  it('자유 창작도 저장 실패 시 작품이 남지 않고, 재시도하면 XP 보상은 처음 한 번만 준다', async () => {
    const g = createInitialGame(1, '저장 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    useGame.setState({ screen: 'baker', activeJobId: 'baker', baker: { mode: 'free', missionId: null, seedWorkId: null } });
    const putSpy = vi.spyOn(db.slots, 'put').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const fail = await useGame.getState().saveFreeCreation('자유 쿠키', BROWN_PAYLOAD);
    expect(fail.ok).toBe(false);
    expect(fail.reason).toBe('save_failed');
    expect(useGame.getState().data!.works).toHaveLength(0);
    putSpy.mockRestore();
    const ok1 = await useGame.getState().saveFreeCreation('자유 쿠키', BROWN_PAYLOAD);
    expect(ok1.ok).toBe(true);
    expect(ok1.xpGained).toBe(5);
    const ok2 = await useGame.getState().saveFreeCreation('자유 쿠키', BROWN_PAYLOAD);
    expect(ok2.ok).toBe(true);
    expect(ok2.xpGained).toBe(0);
    expect(useGame.getState().data!.works).toHaveLength(2);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 02: 같은 슬롯 두 탭 — 버전 원자 확인으로 덮어쓰기 차단', () => {
  it('저장 직전 슬롯 버전이 다르면 SlotConflictError 로 거절하고 최신 저장은 그대로 남는다', async () => {
    const db = freshTestDb('conflict');
    const g = createInitialGame(1, '충돌 마을', 'baker', '하늘이', APP, 1000);
    const rev1 = await saveGame(db, g, { expectedRevision: 0 });
    expect(rev1).toBe(1);
    const tabA = (await loadGame(db, 1))!;
    const tabB = (await loadGame(db, 1))!;
    const done = applyMissionCompletion(tabA, { missionId: tabA.missions[0].id, work: { title: '쿠키', payload: BROWN_PAYLOAD }, now: 2000 });
    const rev2 = await saveGame(db, done.data, { expectedRevision: 1 });
    expect(rev2).toBe(2);
    // B 는 오래된 버전(1)으로 저장 시도 → 거절, DB 는 A 의 결과 유지
    await expect(saveGame(db, tabB, { expectedRevision: 1 })).rejects.toBeInstanceOf(SlotConflictError);
    try {
      await saveGame(db, tabB, { expectedRevision: 1 });
    } catch (err) {
      expect(isSlotConflictError(err)).toBe(true);
    }
    const loaded = await loadGame(db, 1);
    expect(loaded!.slot.revision).toBe(2);
    expect(loaded!.works).toHaveLength(1);
    expect(loaded!.village.coins).toBe(done.data.village.coins);
    await db.close();
  });

  it('오래된 탭이 가게에 들어가 저장하려다 충돌하면 최신 저장을 다시 불러오고 충돌 안내 상태가 된다', async () => {
    const g = createInitialGame(1, '충돌 마을', 'baker', '하늘이', APP, 1000);
    const db = await storeWithSavedGame(g);
    // B 탭(현재 스토어)은 rev1 데이터를 들고 있다
    const staleSnapshot = useGame.getState().data!;
    expect(staleSnapshot.slot.revision).toBe(1);
    // A 탭이 먼저 주문을 완료해 rev2 로 저장
    const aLoaded = (await loadGame(db, 1))!;
    const aDone = applyMissionCompletion(aLoaded, { missionId: aLoaded.missions[0].id, work: { title: '쿠키', payload: BROWN_PAYLOAD }, now: 2500 });
    await saveGame(db, aDone.data, { expectedRevision: 1 });
    // B 탭에서 가게에 들어간다(체크포인트 저장 예약) → 충돌
    useGame.getState().goVillage();
    const ok = await waitFor(() => useGame.getState().saveConflict === true);
    expect(ok).toBe(true);
    const latest = await loadGame(db, 1);
    expect(latest!.slot.revision).toBe(2);
    expect(latest!.works).toHaveLength(1);
    // 스토어 데이터도 최신 저장으로 바뀌어 A 의 작품·코인이 사라지지 않는다
    const st = useGame.getState();
    expect(st.data!.works).toHaveLength(1);
    expect(st.data!.village.coins).toBe(aDone.data.village.coins);
    expect(st.data!.slot.revision).toBe(2);
    st.dismissSaveConflict();
    expect(useGame.getState().saveConflict).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 03: 장기 플레이 401건 이상 주문 백업 — 누적 수·다음 순서 보존', () => {
  it('401건 완료 주문이 든 옛 백업을 복원하고, 요약 저장 뒤에도 누적 수 401 과 다음 주문 순서가 유지된다', async () => {
    const db = freshTestDb('missions');
    const base = createInitialGame(1, '긴 마을', 'baker', '하늘이', APP, 1000);
    const open = makeMission(base, 9999, 'open');
    const completed = Array.from({ length: 401 }, (_, i) => makeMission(base, i, 'completed'));
    const legacy: GameData = {
      ...base,
      missions: [...completed, open],
      village: { ...base.village, orderCounts: undefined },
    };
    expect(legacy.missions.length).toBe(402);
    const backup = buildBackup(legacy);
    const text = JSON.stringify(backup);
    expect(text.length).toBeLessThan(2_000_000);
    const parsed = parseBackupText(text, { targetSlotId: 2 });
    expect(parsed.ok).toBe(true);
    expect(parsed.errors).toEqual([]);
    const res = await importBackupText(db, text, 2);
    expect(res.ok).toBe(true);
    const loaded = (await loadGame(db, 2))!;
    expect(loaded.village.orderCounts?.baker).toBe(401);
    expect(completedOrderCount(loaded, 'baker')).toBe(401);
    // 정리되어 저장된 주문 기록은 상한 이하, 진행 중 주문은 보존
    expect(loaded.missions.length).toBeLessThanOrEqual(MAX_STORED_MISSIONS);
    const openLoaded = loaded.missions.find((m) => m.status === 'open');
    expect(openLoaded).toBeTruthy();
    const next = applyMissionCompletion(loaded, { missionId: openLoaded!.id, work: { title: '쿠키', payload: BROWN_PAYLOAD }, now: 9000 });
    expect(next.result.ok).toBe(true);
    expect(next.data.village.orderCounts?.baker).toBe(402);
    expect(compactMissions(next.data).missions.length).toBeLessThanOrEqual(MAX_STORED_MISSIONS);
  });

  it('401건 주문 목록도 백업 검증을 통과한다(기존 400건 상한 제거)', () => {
    const base = createInitialGame(1, '긴 마을', 'baker', '하늘이', APP, 1000);
    const missions = Array.from({ length: 401 }, (_, i) => makeMission(base, i, 'completed'));
    const backup = buildBackup({ ...base, missions });
    expect(validateBackupObject(JSON.parse(JSON.stringify(backup))).ok).toBe(true);
    const tooMany = buildBackup({ ...base, missions: Array.from({ length: 5001 }, (_, i) => makeMission(base, i, 'completed')) });
    expect(validateBackupObject(JSON.parse(JSON.stringify(tooMany))).ok).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 04: 의상 그림 용량 — 내보내기·가져오기 공통 기준과 기존 백업 복구', () => {
  function heavyFashionGame(strokeCount = 20, pointCount = 40): GameData {
    const base = createInitialGame(1, '그림 마을', 'fashion', '하늘이', APP, 1000);
    const strokes: FashionStroke[] = Array.from({ length: strokeCount }, (_, si) => ({
      color: 'pink',
      size: 0.045,
      pts: Array.from({ length: pointCount }, (_, pi) => [Number(((si * 0.031 + pi * 0.0247) % 1).toFixed(9)), Number(((pi * 0.0137 + si * 0.011) % 1).toFixed(9))] as [number, number]),
    }));
    const payload: FashionWorkPayload = { kind: 'fashion', base: 'dress', strokes, patterns: [], decos: [] };
    const works = Array.from({ length: 40 }, (_, i) => ({
      id: `w-f-${i}`,
      villageId: base.village.id,
      jobId: 'fashion' as JobId,
      type: 'fashion',
      title: `원피스 ${i}`,
      payload: payload as unknown as Record<string, unknown>,
      createdAt: 1000 + i,
      updatedAt: 1000 + i,
      version: 1,
    }));
    return { ...base, works };
  }

  it('약 3.7MB 급 의상 40벌 JSON 이 내보내기·가져오기 공통 기준을 통과하고 그대로 복원된다', async () => {
    const db = freshTestDb('size');
    const g = heavyFashionGame();
    const text = JSON.stringify(buildBackup(g), null, 2);
    expect(text.length).toBeGreaterThan(2_000_000); // 예전 2,000,000자 제한에는 걸리던 크기
    expect(checkBackupTextSize(text).ok).toBe(true);
    const parsed = parseBackupText(text, { targetSlotId: 1 });
    expect(parsed.ok).toBe(true);
    const res = await importBackupText(db, text, 1);
    expect(res.ok).toBe(true);
    const loaded = (await loadGame(db, 1))!;
    expect(loaded.works).toHaveLength(40);
    expect((loaded.works[0].payload as unknown as FashionWorkPayload).strokes[0].pts).toHaveLength(40);
    await db.close();
  });

  it('기준을 넘는 이전 백업은 일반 가져오기에서 거절되지만 복구 모드로 불러올 수 있고, 가벼운 백업은 기준 안에 든다', () => {
    const g = heavyFashionGame();
    const heavy = buildBackup(g) as unknown as Record<string, unknown>;
    heavy.pad = 'x'.repeat(BACKUP_MAX_CHARS + 100);
    const huge = JSON.stringify(heavy);
    expect(checkBackupTextSize(huge).ok).toBe(false);
    const strict = parseBackupText(huge, { targetSlotId: 2 });
    expect(strict.ok).toBe(false);
    expect(strict.errors.join(' ')).toContain('너무 커요');
    expect(strict.errors.join(' ')).toContain('복구 모드');
    const legacy = parseBackupText(huge, { targetSlotId: 2, legacySize: true });
    expect(legacy.ok).toBe(true);

    const big = heavyFashionGame(30, 60);
    const compact = buildCompactBackup(big);
    const compactText = JSON.stringify(compact, null, 2);
    expect(compactText.length).toBeLessThan(JSON.stringify(buildBackup(big), null, 2).length);
    expect(checkBackupTextSize(compactText).ok).toBe(true);
    const p = (compact.data.works[0].payload as unknown as FashionWorkPayload).strokes;
    expect(p.length).toBeLessThanOrEqual(COMPACT_BACKUP_FASHION.strokes);
    expect(p[0].pts.length).toBeLessThanOrEqual(COMPACT_BACKUP_FASHION.pointsPerStroke);
    expect(parseBackupText(compactText, { targetSlotId: 2 }).ok).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 05: 가구 수 한도 — 가게별 100개·전체는 건물 수 × 100', () => {
  it('네 가게 50·50·50·51개(총 201개) 배치 백업이 복원된다', async () => {
    const db = freshTestDb('furniture');
    let g = createInitialGame(1, '가구 마을', 'baker', '하늘이', APP, 1000);
    g = { ...g, placements: [] };
    if (!g.itemUnlocks.some((u) => u.itemId === 'rug_flower')) {
      g = { ...g, itemUnlocks: [...g.itemUnlocks, { id: 'u-s1-rug_flower', villageId: g.village.id, itemId: 'rug_flower', unlockedAt: 1, source: 'default' }] };
    }
    const counts = [50, 50, 50, 51];
    g.buildings.forEach((b, bi) => {
      for (let i = 0; i < counts[bi]; i++) {
        const res = addPlacement(g, b.id, 'rug_flower', 0, 1, 0, 'floor', 2000 + i);
        expect(res.ok).toBe(true);
        g = res.data;
      }
    });
    expect(g.placements).toHaveLength(201);
    const backup = buildBackup(g);
    const parsed = validateBackupObject(JSON.parse(JSON.stringify(backup)));
    expect(parsed.ok).toBe(true);
    const res = await importBackupText(db, JSON.stringify(backup), 3);
    expect(res.ok).toBe(true);
    const loaded = (await loadGame(db, 3))!;
    expect(loaded.placements).toHaveLength(201);
    await db.close();
  });

  it('가게 하나에 101개가 넘는 배치는 거절된다', () => {
    const g = createInitialGame(1, '가구 마을', 'baker', '하늘이', APP, 1000);
    const buildingId = g.buildings[0].id;
    const extra: Placement[] = Array.from({ length: 101 }, (_, i) => ({
      placementId: `pl-x-${i}`,
      villageId: g.village.id,
      buildingId,
      itemId: 'rug_flower',
      workId: null,
      x: 0,
      y: 1,
      rotation: 0,
      variant: 'default',
      surfaceId: 'floor',
    }));
    const backup = buildBackup({ ...g, placements: extra });
    const parsed = validateBackupObject(JSON.parse(JSON.stringify(backup)));
    expect(parsed.ok).toBe(false);
    expect(parsed.errors.join(' ')).toContain('가게별 배치');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 06: 주인공 고정 — 저장 데이터 protagonistId · 64가지+ 조합', () => {
  function permutations<T>(arr: T[]): T[][] {
    if (arr.length <= 1) return [arr];
    const out: T[][] = [];
    arr.forEach((v, i) => {
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      permutations(rest).forEach((p) => out.push([v, ...p]));
    });
    return out;
  }

  it('가게 순서 24가지 × 슬롯 3개 = 72조합: 저장 순서가 바뀌어도 슬롯·지도·실내·오늘·앨범·백업 복원이 같은 주인공을 가리킨다', async () => {
    const perms = permutations([...OPEN_JOB_IDS]);
    expect(perms.length).toBe(24);
    let combos = 0;
    const db = freshTestDb('protagonist');
    for (const slot of [1, 2, 3] as SlotId[]) {
      for (let pi = 0; pi < perms.length; pi++) {
        const order = perms[pi];
        let g = createInitialGame(slot, '주인공 마을', order[0], '첫주민', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
        g = { ...g, village: { ...g.village, coins: 50000 } };
        const plots = VILLAGE_PLOT_IDS.filter((p) => p !== 'p1');
        for (let i = 1; i < order.length; i++) {
          const res = buildShopForTest(g, plots[i - 1], order[i], `친구${i}`);
          expect(res.ok).toBe(true);
          g = res.data;
        }
        expect(g.buildings).toHaveLength(4);
        // IndexedDB 순서가 바뀐 상황 시뮬레이션 — 주민 순서를 조합마다 다르게 섞는다
        const shuffled = [...g.residents];
        const rot = (pi + slot) % shuffled.length;
        const mixed = [...shuffled.slice(rot), ...shuffled.slice(0, rot)];
        if (pi % 2 === 0) mixed.reverse();
        // 1) 예전 저장(protagonistId 없음) → 마이그레이션이 첫 플레이어 주민을 주인공으로 복구
        const legacy: GameData = { ...g, residents: mixed, village: { ...g.village, protagonistId: undefined } };
        const migrated = migrateGameData(legacy);
        expect(migrated.village.protagonistId).toBe(`r-s${slot}-player`);
        expect(protagonistOf(migrated)?.name).toBe('첫주민');
        expect(protagonistOf(migrated)?.jobId).toBe(order[0]);
        expect(protagonistNameOf(migrated)).toBe('첫주민');
        expect(playerJobIdOf(migrated)).toBe(order[0]);
        // 선물·안내 순서도 항상 안내 주민 다음에 주인공
        const giftOrder = orderedGiftResidents(migrated);
        expect(giftOrder.filter((r) => !r.isGuide)[0].name).toBe('첫주민');
        // 2) 백업 복원(다른 슬롯) — 주민 ID 가 바뀌어도 protagonistId 가 함께 변환된다
        const backup = buildBackup(migrated);
        const imported = importBackupToData(backup, (((slot % 3) + 1) as SlotId), 7000);
        const importedProtagonist = protagonistOf(imported);
        expect(importedProtagonist?.name).toBe('첫주민');
        expect(importedProtagonist?.jobId).toBe(order[0]);
        expect(imported.village.protagonistId).toBe(importedProtagonist?.id);
        expect(playerJobIdOf(imported)).toBe(order[0]);
        // 3) 명시된 protagonistId 는 주민 순서가 바뀌어도 유지된다
        const shuffledAgain = { ...migrated, residents: [...migrated.residents].reverse() };
        expect(protagonistOf(shuffledAgain)?.name).toBe('첫주민');
        expect(playerJobIdOf(shuffledAgain)).toBe(order[0]);
        combos += 1;
      }
    }
    expect(combos).toBe(72);
    // 실제 저장소에서도 슬롯 목록이 주인공을 가리킨다(주민 순서가 뒤섞여 저장돼도)
    const sample = perms[0];
    let g = createInitialGame(1, '슬롯 확인', sample[0], '첫주민', APP, 1000);
    g = { ...g, residents: [...g.residents].reverse().map((r) => (r.isGuide ? r : { ...r, name: r.name })) };
    await saveGame(db, g, { expectedRevision: 0 });
    const summaries = await listSlotSummaries(db);
    expect(summaries[0].residentName).toBe('첫주민');
    expect(summaries[0].jobId).toBe(sample[0]);
    await db.close();
  });

  it('예전 저장의 protagonistId 없음 + r-s{n}-player 가 없는 경우에도 비안내 주민으로 안전하게 정한다', () => {
    const g = createInitialGame(2, '옛 마을', 'florist', '첫주민', APP, 1000);
    const legacy = { ...g, village: { ...g.village, protagonistId: undefined }, residents: g.residents.map((r) => (r.isGuide ? r : { ...r, id: r.id === 'r-s2-player' ? 'r-old-custom' : r.id })) };
    const migrated = migrateGameData(legacy);
    expect(migrated.village.protagonistId).toBe('r-old-custom');
    expect(protagonistOf(migrated)?.name).toBe('첫주민');
  });
});

// buildShopOnPlot helper import (logic) — 위 describe 안에서 사용
import { buildShopOnPlot } from '../src/domain/logic';
function buildShopForTest(g: GameData, plotId: string, jobId: JobId, name: string) {
  return buildShopOnPlot(g, plotId, jobId, undefined, { name, appearance: APP }, 3000);
}

// ══════════════════════════════════════════════════════════════
describe('라운드6 07: 없는 가게에서 주문 불가 — 실내 입장·주문 생성·자유 창작·오늘 잠금', () => {
  it('수의사만 있는 빈 마을에서 빵집 주문·자유 창작·실내 입장은 막히고 지어진 가게로 안내한다', async () => {
    const g = createInitialGame(1, '빈 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    expect(g.buildings.map((b) => b.jobId)).toEqual(['vet']);
    expect(hasShopForJob(g, 'baker')).toBe(false);
    expect(hasShopForJob(g, 'vet')).toBe(true);
    expect(primaryShopJobId(g, 'baker')).toBe('vet');
    expect(primaryShopJobId(g, 'vet')).toBe('vet');
    const db = await storeWithSavedGame(g);
    const missionsBefore = useGame.getState().data!.missions.length;
    await useGame.getState().openBaker('order', null, 'baker');
    expect(useGame.getState().screen).not.toBe('baker');
    expect(useGame.getState().baker).toBeNull();
    expect(useGame.getState().data!.missions.length).toBe(missionsBefore);
    expect(useGame.getState().toast?.text ?? '').toContain('문을 열지 않은');
    expect(await useGame.getState().ensureJobMission('baker')).toBeNull();

    const freeRes = await useGame.getState().saveFreeCreation('쿠키', BROWN_PAYLOAD);
    expect(freeRes.ok).toBe(false);
    expect(freeRes.reason).toBe('no_shop');
    const floristFree = await useGame.getState().saveFreeCreation('꽃다발', FLORIST_PAYLOAD);
    expect(floristFree.ok).toBe(false);
    expect(floristFree.reason).toBe('no_shop');
    const vetFree = await useGame.getState().saveFreeCreation('진료 카드', VET_PAYLOAD);
    expect(vetFree.ok).toBe(true);

    // 실내 입장은 지어진 수의사 가게로 대신 들어간다
    useGame.getState().enterInterior('baker');
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('vet');

    // 몰래 만든 빵집 주문 세션도 저장 단계에서 거절
    const cur = useGame.getState().data!;
    const fakeBakerMission: Mission = {
      ...makeMission({ ...cur, village: { ...cur.village, id: cur.village.id } }, 0, 'open'),
      villageId: cur.village.id,
      jobId: 'baker',
    };
    const coins = cur.village.coins;
    useGame.setState({
      screen: 'baker',
      activeJobId: 'baker',
      data: { ...cur, missions: [...cur.missions, fakeBakerMission] },
      baker: { mode: 'order', missionId: fakeBakerMission.id, seedWorkId: null },
    });
    const forged = await useGame.getState().completeOrder('쿠키', BROWN_PAYLOAD);
    expect(forged.ok).toBe(false);
    expect(forged.reason).toBe('no_shop');
    expect(useGame.getState().data!.village.coins).toBe(coins);
    void db;
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 08: 꽃집 보이지 않는 벽 장식 — 옛 기본 배치만 숨기고 수동 장식 보존', () => {
  function floristData() {
    const g = createInitialGame(1, '꽃 마을', 'florist', '하늘이', APP, 1000);
    const florist = g.buildings.find((b) => b.jobId === 'florist')!;
    const mk = (id: string, itemId: string, x: number, variant = 'default'): Placement => ({
      placementId: id,
      villageId: g.village.id,
      buildingId: florist.id,
      itemId,
      workId: null,
      x,
      y: 0,
      rotation: 0,
      variant,
      surfaceId: 'wall',
    });
    const legacy = [mk('pl-s1-florist-0', 'clock', 0), mk('pl-s1-florist-1', 'window_round', 2), mk('pl-s1-florist-2', 'window_round', 5)];
    const manualClock = mk('pl-s1-manual-clock', 'clock', 7);
    const manualWindow = mk('pl-s1-manual-window', 'window_round', 1);
    const movedLegacy = { ...mk('pl-s1-florist-0', 'clock', 0), placementId: 'pl-s1-florist-0-moved', x: 7 };
    return { g, florist, legacy, manualClock, manualWindow, movedLegacy };
  }

  it('옛 기본 시계·둥근 창문은 숨기고, 사용자가 직접 놓거나 옮긴 장식은 그대로 보이며 충돌 판정도 같은 목록을 쓴다', () => {
    const { g, florist, legacy, manualClock, manualWindow, movedLegacy } = floristData();
    const data: GameData = { ...g, placements: [...g.placements.filter((p) => p.buildingId !== florist.id), ...legacy, manualClock, manualWindow] };
    const visible = visiblePlacementsForBuilding(data, florist.id);
    expect(visible.some((p) => p.placementId === 'pl-s1-florist-0')).toBe(false);
    expect(visible.some((p) => p.placementId === 'pl-s1-florist-1')).toBe(false);
    expect(visible.some((p) => p.placementId === 'pl-s1-florist-2')).toBe(false);
    expect(visible.some((p) => p.placementId === manualClock.placementId)).toBe(true);
    expect(visible.some((p) => p.placementId === manualWindow.placementId)).toBe(true);
    // 저장 데이터 자체는 보존(화면에서만 숨김)
    expect(data.placements.filter((p) => p.buildingId === florist.id)).toHaveLength(5);
    expect(visiblePlacements(data).filter((p) => p.buildingId === florist.id)).toHaveLength(2);

    // 사용자가 직접 놓은 시계 자리(x=7)는 충돌, 숨긴 옛 기본 시계 자리(x=0)는 충돌 없음
    const addUnlocked: GameData = {
      ...data,
      itemUnlocks: data.itemUnlocks.some((u) => u.itemId === 'frame_croissant')
        ? data.itemUnlocks
        : [...data.itemUnlocks, { id: 'u-s1-frame_croissant', villageId: data.village.id, itemId: 'frame_croissant', unlockedAt: 1, source: 'default' as const }],
    };
    const atHidden = addPlacement(addUnlocked, florist.id, 'frame_croissant', 0, 0, 0, 'wall', 4000);
    expect(atHidden.ok).toBe(true);
    const atManual = addPlacement(addUnlocked, florist.id, 'frame_croissant', 7, 0, 0, 'wall', 4000);
    expect(atManual.ok).toBe(false);
    expect(atManual.reason).toBe('occupied');

    // ID 가 같은 옛 기본이라도 사용자가 옮겼으면(x 변경) 숨기지 않는다
    expect(isLegacyFloristHiddenPlacement(legacy[0])).toBe(true);
    expect(isLegacyFloristHiddenPlacement(movedLegacy)).toBe(false);
    // 랜덤 ID 로 직접 놓은 장식은 같은 자리·같은 아이템이어도 숨기지 않는다
    expect(isLegacyFloristHiddenPlacement(manualClock)).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 09: 꽃집 물주기 안내 — 실제 성공 조건(초록 구간)과 UI 일치', () => {
  it('초록 구간에서만 꾸미기 가능, 부족·과다는 구별해 다시 물 주기를 강조한다', () => {
    const thirsty = floristWaterUi('thirsty', true, false);
    expect(thirsty.waterOk).toBe(false);
    expect(thirsty.nextDisabled).toBe(true);
    expect(thirsty.retryStrong).toBe(true);
    expect(thirsty.pourLabel).toBe('물이 부족해요');
    expect(thirsty.retryLabel).toContain('부족');
    expect(thirsty.guide).toContain('부족');

    const over = floristWaterUi('over', true, false);
    expect(over.waterOk).toBe(false);
    expect(over.nextDisabled).toBe(true);
    expect(over.retryStrong).toBe(true);
    expect(over.pourLabel).toBe('물이 너무 많아요');
    expect(over.retryLabel).toContain('과다');
    expect(over.guide).toContain('너무 많');

    const perfect = floristWaterUi('perfect', true, false);
    expect(perfect.waterOk).toBe(true);
    expect(perfect.nextDisabled).toBe(false);
    expect(perfect.retryStrong).toBe(false);
    expect(perfect.pourLabel).toBe('물 줬어요!');
    expect(perfect.retryLabel).toBe('다시 물 주기');

    const idle = floristWaterUi('thirsty', false, false);
    expect(idle.nextDisabled).toBe(true);
    expect(idle.pourLabel).toBe('꾹 눌러 물 주기');
    expect(floristWaterUi('thirsty', false, true).pourLabel).toBe('물 주는 중...');
    expect(waterLevelFromMeter(WATER_SWEET_MIN - 0.01)).toBe('thirsty');
    expect(waterLevelFromMeter(WATER_SWEET_MIN)).toBe('perfect');
    expect(waterLevelFromMeter(WATER_SWEET_MAX)).toBe('perfect');
    expect(waterLevelFromMeter(WATER_SWEET_MAX + 0.01)).toBe('over');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 10~13 + 2단계 UI: CSS·기본 이름·첫 등장 위치·말풍선 최소 글씨', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css')).toString('utf8');

  it('10: 슬롯 마을 이름 줄은 찌그러지지 않게 최소 높이를 확보하고 좁은 화면에서 삭제 버튼과 분리', () => {
    const baseRule = css.slice(css.indexOf('.slot-name {'), css.indexOf('.slot-sub {'));
    expect(baseRule).toContain('flex: 0 0 auto');
    expect(baseRule).toContain('min-height: 1.3em');
    expect(css).toContain('@media (max-height: 400px)');
    const compact = css.slice(css.indexOf('@media (max-height: 400px)'), css.indexOf('/* P2 12-a'));
    expect(compact).toContain('min-height: 1.35em');
    expect(compact).toContain('.slot-del');
    expect(compact).toContain('margin-top: 18px');
  });

  it('11: 추가 주민을 빈 이름으로 만들 때 미리보기와 저장 결과가 같은 기본 이름', () => {
    expect(DEFAULT_RESIDENT_NAME).toBe('하늘이');
    let g = createInitialGame(1, '이름 마을', 'baker', '   ', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    expect(g.residents.find((r) => !r.isGuide)?.name).toBe('하늘이');
    g = { ...g, village: { ...g.village, coins: 50000 } };
    const res = buildShopOnPlot(g, 'p2', 'florist', undefined, { name: '', appearance: APP }, 2000);
    expect(res.ok).toBe(true);
    expect(res.resident?.name).toBe('하늘이'); // 예전에는 직업명(플로리스트)이 저장됐다
    const res2 = buildShopOnPlot(res.data, 'p3', 'vet', undefined, { name: '   ', appearance: APP }, 2100);
    expect(res2.resident?.name).toBe('하늘이');
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/CreateResidentScreen.tsx')).toString('utf8');
    expect(src).toContain('DEFAULT_RESIDENT_NAME');
  });

  it('12: 좁은 가로 화면 보정 규칙(667×320 진료 단서, 부티크 붓 안내 분리, 가구 안내·확대 버튼)이 적용돼 있다', () => {
    expect(css).toContain('@media (max-height: 340px)');
    expect(css).toContain('.vet-clue-ico {\n    width: 25px;');
    expect(css).toContain('.fashion-screen:not(.fashion-big) .fashion-canvas-wrap');
    expect(css).toContain('max-height: calc(100% - 34px)');
    expect(css).toContain('.interior-hint {\n  left: 152px;\n  right: 8px;');
    expect(css).toContain('.interior-stage .pending-banner {\n  left: 152px;\n  right: 8px;');
    const fashion = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/FashionScreen.tsx')).toString('utf8');
    // 붓 안내 배지가 캔버스 래퍼 바깥(무대 아래 띠)에 있다
    const wrapStart = fashion.indexOf('className="fashion-canvas-wrap"');
    const badge = fashion.indexOf('className="fashion-tool-badge"');
    const wrapEnd = fashion.indexOf('</div>', fashion.indexOf('<canvas', wrapStart));
    expect(badge).toBeGreaterThan(wrapEnd);
  });

  it('2단계 3: 부티크 장식 칩 선택 체크가 글자와 겹치지 않게 오른쪽 여백을 확보한다', () => {
    expect(css).toContain('.fashion-tools .deco-card.on {\n  /* 선택 체크(15px)가 글자와 겹치지 않게 오른쪽 여백을 넉넉히 둔다 */\n  padding-right: 24px;');
    expect(css).toContain('width: 15px;\n  height: 15px;');
  });

  it('13-a: 실내 첫 등장 위치는 앞쪽·가운데 트인 바닥을 먼저 고른다(꽃집 의자 뒤에 가려지지 않음)', () => {
    // 꽃집 기본 배치의 막는 가구 칸을 계산
    const occ = new Set<string>();
    for (const seed of DEFAULT_FLORIST_LAYOUT) {
      if (seed.surfaceId === 'wall') continue;
      const item = ITEM_BY_ID[seed.itemId];
      if (!item || !item.blocks) continue;
      const fp = footprintOf(item, seed.x, seed.y, seed.rotation);
      for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) occ.add(`${seed.x + dx},${seed.y + dy}`);
    }
    const spot = INITIAL_PLAYER_SPOT_PREF.find(([c, r]) => c >= 0 && c < 9 && r >= 0 && r < 5 && !occ.has(`${c},${r}`))!;
    expect(spot).toBeTruthy();
    expect(spot[1]).toBeGreaterThanOrEqual(3); // 앞쪽(아래 row) 우선
    expect(spot[0]).toBeGreaterThanOrEqual(2);
    expect(spot[0]).toBeLessThanOrEqual(6);
    // 기본 배치(모든 가게)에서도 첫 선택 칸이 막힌 가구 칸과 겹치지 않는다
    for (const job of OPEN_JOB_IDS) {
      const occ2 = new Set<string>();
      for (const seed of defaultLayoutFor(job)) {
        if (seed.surfaceId === 'wall') continue;
        const item = ITEM_BY_ID[seed.itemId];
        if (!item || !item.blocks) continue;
        const fp = footprintOf(item, seed.x, seed.y, seed.rotation);
        for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) occ2.add(`${seed.x + dx},${seed.y + dy}`);
      }
      const s = INITIAL_PLAYER_SPOT_PREF.find(([c, r]) => !occ2.has(`${c},${r}`));
      expect(s).toBeTruthy();
    }
  });

  it('13-b: 전체 보기에서도 말풍선 글씨가 화면에 14px 이상으로 보인다', async () => {
    const mod = await import('../src/render/village');
    expect(mod.BUBBLE_FONT_SIZE).toBe(18);
    expect(mod.BUBBLE_MIN_SCREEN_SCALE).toBeCloseTo(14 / 18, 5);
    expect(mod.bubbleScreenScale(0.2) * mod.BUBBLE_FONT_SIZE).toBeGreaterThanOrEqual(14 - 1e-6);
    expect(mod.bubbleScreenScale(0.5) * mod.BUBBLE_FONT_SIZE).toBeGreaterThanOrEqual(14 - 1e-6);
    expect(mod.bubbleScreenScale(0.6) * mod.BUBBLE_FONT_SIZE).toBeGreaterThan(14);
  });

  it('2단계 1: 전체 보기 바깥 배경은 거울 반전·늘어난 띠 대신 지도를 뭉갠 흐릿한 색 구름 백드롭을 쓴다(라운드10: 이음새·띠 제거)', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/pixi/VillageScene.tsx')).toString('utf8');
    expect(src).not.toContain("bctx.filter = 'blur(16px) saturate(0.92) brightness(0.96)'");
    expect(src).toContain('지도 전체를 아주 작게 뭉갠 색 구름을 넓게 펴서');
    expect(src).toContain('아주 부드러운 색 구름으로 만든다');
  });

  it('2단계 4: 누끼·테두리 보정 대상 에셋이 존재하고 진주 장식의 크림 덩어리가 제거됐다', () => {
    for (const rel of [
      'public/assets/fashion/deco-pearl.png',
      'public/assets/vet/animal-dog.png',
      'public/assets/florist/leaf-green.png',
      'public/assets/furniture/sewing_table.png',
      'public/assets/furniture/outfit_display.png',
      'public/assets/vet/card-heart.png',
      'public/assets/baker/cookie.png',
      'public/assets/baker/cream.png',
    ]) {
      expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
    }
    const pearl = fs.readFileSync(path.resolve(process.cwd(), 'public/assets/fashion/deco-pearl.png'));
    expect(pearl.length).toBeGreaterThan(1000);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드6 PWA: skipWaiting:false + 대기 워커는 안전 화면에서만 교체', () => {
  function fakeWaitingReg() {
    const listeners = new Map<string, Set<() => void>>();
    const posted: unknown[] = [];
    const waiting = { postMessage: (m: unknown) => posted.push(m) };
    return {
      posted,
      waiting,
      registration: {
        waiting: null as unknown,
        update: vi.fn().mockResolvedValue(undefined),
        addEventListener: (t: string, fn: () => void) => {
          if (!listeners.has(t)) listeners.set(t, new Set());
          listeners.get(t)!.add(fn);
        },
        removeEventListener: (t: string, fn: () => void) => listeners.get(t)?.delete(fn),
        fire: (t: string) => listeners.get(t)?.forEach((fn) => fn()),
      },
    };
  }

  it('isReloadSafeState 는 모달·편집 입력이 열려 있으면 미룬다', () => {
    expect(isReloadSafeState('village', 0, { modal: 'settings', editing: false })).toBe(false);
    expect(isReloadSafeState('interior', 0, { modal: null, editing: true })).toBe(false);
    expect(isReloadSafeState('village', 0, { modal: null, editing: false })).toBe(true);
    expect(isReloadSafeState('baker', 0)).toBe(false);
    expect(isReloadSafeState('create-resident', 0)).toBe(false);
  });

  it('waiting 워커는 즉시 교체하지 않고 applyPendingUpdate 때 SKIP_WAITING 만 보낸다', () => {
    const { registration, waiting, posted } = fakeWaitingReg();
    registration.waiting = waiting;
    const states: boolean[] = [];
    const off = subscribeUpdatePending((p) => states.push(p));
    expect(markUpdateWaiting(registration as never)).toBe(true);
    expect(isUpdatePending()).toBe(true);
    expect(posted).toEqual([]); // 아직 교체하지 않음
    expect(applyPendingUpdate()).toBe(true);
    expect(posted).toEqual([SKIP_WAITING_MESSAGE]);
    expect(isUpdatePending()).toBe(false);
    expect(states[states.length - 1]).toBe(false);
    off();
  });

  it('업데이트 확인 후 waiting 이 생기면 감시가 대기 상태를 알린다', async () => {
    const { registration, waiting } = fakeWaitingReg();
    const update = vi.fn().mockImplementation(async () => {
      registration.waiting = waiting;
    });
    registration.update = update;
    const listeners = new Map<string, Set<() => void>>();
    const doc = {
      visibilityState: 'visible',
      addEventListener: (t: string, fn: () => void) => {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t)!.add(fn);
      },
      removeEventListener: (t: string, fn: () => void) => listeners.get(t)?.delete(fn),
    };
    const stop = watchServiceWorkerUpdates(registration as never, {
      document: doc,
      window: { addEventListener: () => {}, removeEventListener: () => {} },
    });
    // 등록 직후 waiting 은 없지만, 화면이 다시 보여 업데이트를 확인하다 waiting 이 생기면 감지
    listeners.get('visibilitychange')?.forEach((fn) => fn());
    expect(update).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(isUpdatePending()).toBe(true);
    applyPendingUpdate();
    stop();
  });

  it('vite 설정은 skipWaiting:false 와 sw-custom.js 를 쓰고, 커스텀 워커가 SKIP_WAITING 메시지를 처리한다', () => {
    const vite = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts')).toString('utf8');
    expect(vite).toContain('skipWaiting: false');
    expect(vite).toContain("importScripts: ['sw-custom.js']");
    const custom = fs.readFileSync(path.resolve(process.cwd(), 'public/sw-custom.js')).toString('utf8');
    expect(custom).toContain('SKIP_WAITING');
    expect(custom).toContain('self.skipWaiting()');
  });
});
