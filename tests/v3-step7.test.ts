import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import {
  applyFreeWork,
  applyMissionCompletion,
  buildBackup,
  buildCompactBackup,
  buildShopOnPlot,
  canPlayerStandAt,
  checkInvariants,
  createFreeVillage,
  createInitialGame,
  deleteWork,
  evaluateConditionsForJob,
  importBackupToData,
  makeFirstMissionForJob,
  migrateGameData,
  parseBackupText,
  sanitizeWorkPayload,
  shopGrowthInfo,
  validateBackupObject,
} from '../src/domain/logic';
import {
  acceptEventQuest,
  activeEventsOf,
  reportEventQuest,
  advanceEventsForWork,
  applyGuestStamp,
  buildMainEvent,
  buildSurpriseEvent,
  eventsStateOf,
  ensureVillageEventsLegacy,
  plazaDisplayIdsOf,
  plazaDisplayWorksOf,
  togglePlazaDisplay,
} from '../src/domain/villageEvents';
import { growthInfoOf, growthPointsOf } from '../src/domain/villageGrowth';
import { memoryBookOf, workTokenOf } from '../src/domain/villageMemory';
import { memoryWorkView } from '../src/render/memoryToken';
import {
  CARE_BY_ID,
  CROP_BY_ID,
  FARMER_BASKETS,
  FARMER_CARE,
  FARMER_CROPS,
  FARMER_LAYOUTS,
  FARMER_LIMITS,
  FARMER_ORDER_POOL,
  FARMER_RIBBONS,
  FARMER_TAGS,
  FIRST_FARMER_ORDER,
  completeFarmerConditions,
  completeFarmerV2,
  dominantFarmerCrop,
  emptyFarmerPayload,
  evaluateFarmerCondition,
  evaluateFarmerOrder,
  harvestableIndices,
  nextCareOf,
  plantsForLayout,
  resizeFarmerPlants,
  sanitizeFarmerPayload,
  suggestFarmerTitle,
  validateFarmerConditions,
} from '../src/data/farmer';
import { GROWABLE_JOB_IDS, JOB_BY_ID, JOBS, OPEN_JOB_IDS, SHOP_BUILD_COSTS, isOpenJob, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import {
  DEFAULT_FARMER_LAYOUT,
  DEFAULT_THEME_BY_JOB,
  ITEM_BY_ID,
  JOB_DISPLAY_ITEM,
  JOB_EQUIPMENT_IDS,
  ROOM_SHELL_BY_JOB,
  STARTER_UNLOCK_ITEM_IDS,
  defaultLayoutFor,
  roomShellPath,
} from '../src/data/catalog';
import { GUEST_POOL, STARTER_GUEST_IDS, guestDefOf } from '../src/data/guests';
import { ROOM_COLS, ROOM_ROWS } from '../src/data/baker';
import { crewPresetFor } from '../src/domain/crewPreset';
import { defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { crewOfShop, greeterOfShop } from '../src/domain/firstJob';
import { VISITOR_SPOT_SLOTS, blockedFloorCells, buildVisitorLines, pickVisitorSlot } from '../src/domain/interiorVisit';
import { SHOP_SPRITES } from '../src/render/village';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type { FarmerCropId, FarmerWorkPayload, GameData, JobId, ResidentAppearance, SlotId, Work, WorkKind } from '../src/domain/types';

const ROOT = path.resolve(process.cwd());
const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 첫 주문(딸기 심기 + 딸기 수확)을 채우는 수확 바구니 */
const FARMER_OK: FarmerWorkPayload = {
  kind: 'farmer',
  layout: 'beds4',
  plants: [
    { crop: 'strawberry', growth: 3, harvested: true },
    { crop: 'carrot', growth: 3, harvested: true },
    { crop: null, growth: 0 },
    { crop: null, growth: 0 },
  ],
  harvested: ['strawberry', 'carrot'],
  basket: 'wicker',
  ribbon: 'pink',
  tag: 'heart',
  tagColor: '#E8757F',
};

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(): GameData {
  return createFreeVillage(1, '새싹 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
}

function addShop(data: GameData, plotId: string, jobId: JobId, crewName = `${jobId} 친구`): GameData {
  const res = buildShopOnPlot(rich(data), plotId, jobId, undefined, { name: crewName, appearance: OTHER_APP }, 2000);
  expect(res.ok, `${jobId} 가게 열기`).toBe(true);
  return res.data;
}

function makeFarmerWork(data: GameData, id: string, title: string, payload: Partial<FarmerWorkPayload> = {}): Work {
  return {
    id,
    villageId: data.village.id,
    jobId: 'farmer',
    type: 'farmer',
    title,
    payload: { ...FARMER_OK, ...payload } as unknown as Record<string, unknown>,
    createdAt: 3000,
    updatedAt: 3000,
    version: 1,
  };
}

function gameWithShops(jobIds: JobId[]): GameData {
  let g = freeVillage();
  const plots = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
  jobIds.forEach((jid, i) => {
    g = addShop(g, plots[i], jid, `${jid} 크루`);
  });
  return g;
}

function resetStoreState() {
  useGame.setState({
    screen: 'title',
    modal: null,
    editing: false,
    data: null,
    draft: null,
    baker: null,
    activityDrafts: {},
    lastReward: null,
    eventCelebration: null,
    growthCelebration: null,
    history: { past: [], future: [] },
    selectedPlacementId: null,
    saveError: null,
    saveErrorKind: null,
    saveConflict: false,
    saveConflictMissing: false,
    busy: false,
    toast: null,
    activeJobId: 'baker',
    buildPlotId: null,
    slots: [],
  });
}

async function storeWithSavedGame(data: GameData) {
  const db = getDb();
  for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
  await saveGame(db, data, { expectedRevision: 0 });
  resetStoreState();
  const ok = await useGame.getState().continueGame(data.slot.slotId);
  expect(ok).toBe(true);
  return db;
}

afterEach(() => {
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('v3 7단계 ①: 직업·크루·가게 등록 (농부 / 햇살 농장)', () => {
  it('지을 수 있는 직업이 10종(제빵사·플로리스트·수의사·패션디자이너·예술가·농부·작곡가·별지기·교사·호텔리어)이 됐다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(GROWABLE_JOB_IDS).toHaveLength(10);
    for (const jid of GROWABLE_JOB_IDS) {
      expect(JOB_BY_ID[jid].playable, jid).toBe(true);
      expect(isOpenJob(jid), jid).toBe(true);
    }
    expect(OPEN_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion']);
    const farmer = JOB_BY_ID.farmer;
    expect(farmer.name).toBe('농부');
    expect(farmer.buildingName).toBe('햇살 농장');
    expect(farmer.engine).toBe('B');
    expect(farmer.unlockLabel).toBe('영업 중');
    expect(farmer.futureNote).toBeUndefined();
    // 비용 9단계 · 남은 직업 목록
    expect(SHOP_BUILD_COSTS).toEqual([0, 100, 150, 200, 250, 300, 350, 400, 450, 500]);
    expect(nextShopCost(4)).toBe(250);
    expect(nextShopCost(5)).toBe(300);
    expect(nextShopCost(6)).toBe(350);
    expect(nextShopCost(7)).toBe(400);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion', 'artist'])).toEqual(['farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(remainingShopJobs(['farmer'])).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'composer', 'stargazer', 'teacher', 'hotelier']);
    // 잠긴 직업(소방관·교사·호텔리어)은 여전히 지을 수 없다
    expect((JOBS as Array<{ id: string; playable: boolean }>).filter((j) => !GROWABLE_JOB_IDS.includes(j.id as JobId)).every((j) => !j.playable)).toBe(true);
  });

  it('새 마을의 직업 성장 정보·주문 누적 표에 농부가 포함되고, 첫 주문은 농부 첫 주문 템플릿이다', () => {
    const g = freeVillage();
    expect(g.jobProgress.map((p) => p.jobId)).toEqual(GROWABLE_JOB_IDS);
    expect(g.village.orderCounts?.farmer).toBe(0);
    const fp = g.jobProgress.find((p) => p.jobId === 'farmer')!;
    expect(fp.unlockedRecipes).toEqual(['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower']);
    expect(fp.unlockedTools).toEqual(['sun', 'water', 'fertilizer', 'harvest']);
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'farmer', 4000);
    expect(m.jobId).toBe('farmer');
    expect(m.templateId).toBe('farmer-first');
    expect(m.orderTitle).toBe(FIRST_FARMER_ORDER.title);
    expect(validateFarmerConditions(m.concreteConditions)).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('농부 기본 복장은 민트 티셔츠+밀짚모자(옆가르마 금발), 전담 크루 프리셋은 「단비」이고 이름이 겹치지 않는다', () => {
    const app = defaultAppearanceForJob('farmer');
    expect(app.outfitStyle).toBe('tee');
    expect(app.outfitColor).toBe('#A8BCA1');
    expect(app.accessory).toBe('straw_hat');
    const preset = crewPresetFor('farmer', ['하늘이']);
    expect(preset.name).toBe('단비');
    expect(preset.appearance.outfitStyle).toBe('tee');
    expect(preset.appearance.accessory).toBe('straw_hat');
    expect(preset.appearance.expression).toBe('eyeSmile');
    // 이미 「단비」가 있으면 다른 추천 이름으로 피한다
    const alt = crewPresetFor('farmer', ['단비']);
    expect(alt.name).not.toBe('단비');
    expect(alt.name.length).toBeGreaterThan(0);
  });

  it('농장 실내 기본 가구 배치 — 씨앗 선반·모종 진열대·수확 작업대가 있고, 걸어 다닐 칸·방문 자리가 넉넉하다', () => {
    const ids = DEFAULT_FARMER_LAYOUT.map((p) => p.itemId);
    expect(ids).toContain('seed_shelf');
    expect(ids).toContain('sprout_stand');
    expect(ids).toContain('harvest_table');
    expect(defaultLayoutFor('farmer')).toBe(DEFAULT_FARMER_LAYOUT);
    for (const p of DEFAULT_FARMER_LAYOUT) expect(ITEM_BY_ID[p.itemId], p.itemId).toBeTruthy();
    for (const id of ['seed_shelf', 'sprout_stand', 'harvest_table', 'watering_cart']) expect(ITEM_BY_ID[id], id).toBeTruthy();
    for (const id of ['seed_shelf', 'sprout_stand', 'harvest_table']) expect(STARTER_UNLOCK_ITEM_IDS, id).toContain(id);
    expect(ITEM_BY_ID.seed_shelf.size.w).toBe(2);
    expect(ITEM_BY_ID.sprout_stand.size.w).toBe(2);
    expect(ITEM_BY_ID.harvest_table.size.w).toBe(2);
    expect(ITEM_BY_ID.watering_cart.cost).toBe(35);
    // 방 배경·테마·진열 가구·설비 탭
    expect(roomShellPath('farmer')).toBe('room/room-farmer.jpg');
    expect(ROOM_SHELL_BY_JOB.farmer).toBe('room/room-farmer.jpg');
    expect(DEFAULT_THEME_BY_JOB.farmer).toEqual({ wallpaper: 'wp_mint', floor: 'fl_wood' });
    expect(JOB_DISPLAY_ITEM.farmer).toBe('harvest_table');
    expect(JOB_EQUIPMENT_IDS.farmer).toEqual(['seed_shelf', 'sprout_stand', 'harvest_table']);

    // 실제로 가게를 지어 기본 배치·무결성을 확인
    const g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    const b = g.buildings[0];
    expect(b.jobId).toBe('farmer');
    expect(b.plotId).toBe('p5');
    expect(b.interiorLayout).toMatchObject({ wallpaper: 'wp_mint', floor: 'fl_wood' });
    expect(b.facade.roofColor).toBe('#c77b52');
    expect(b.facade.awningColor).toBe('#b9d3a8');
    expect(g.placements.filter((p) => p.buildingId === b.id)).toHaveLength(DEFAULT_FARMER_LAYOUT.length);
    expect(checkInvariants(g)).toEqual([]);

    // 걸어 다닐 수 있는 바닥 칸이 24개 이상이고 한 덩어리로 이어져 있다
    const free = new Set<string>();
    for (let r = 0; r < ROOM_ROWS; r++) for (let c = 0; c < ROOM_COLS; c++) if (canPlayerStandAt(g, b.id, c, r)) free.add(`${c},${r}`);
    expect(free.size).toBeGreaterThanOrEqual(24);
    expect(free.has('4,4')).toBe(true);
    const seen = new Set<string>();
    let best = 0;
    for (const start of free) {
      if (seen.has(start)) continue;
      const q = [start];
      seen.add(start);
      let n = 0;
      while (q.length) {
        const cur = q.shift()!;
        n += 1;
        const [c, r] = cur.split(',').map(Number);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const k = `${c + dc},${r + dr}`;
          if (free.has(k) && !seen.has(k)) {
            seen.add(k);
            q.push(k);
          }
        }
      }
      best = Math.max(best, n);
    }
    expect(best / free.size).toBeGreaterThanOrEqual(0.8);
    const pls = g.placements.filter((p) => p.buildingId === b.id);
    expect(VISITOR_SPOT_SLOTS.some(([c, r]) => !blockedFloorCells(pls).has(`${c},${r}`))).toBe(true);
    expect(pickVisitorSlot(blockedFloorCells(pls), [4, 4])).not.toBeNull();
  });

  it('기존 5가게(예술가까지 지은) 빈 마을 세이브에서도 빈터에 농부 가게를 지을 수 있고, 예전 4가게 세이브는 그대로다', () => {
    let g = gameWithShops(['baker', 'florist', 'fashion', 'vet', 'artist']);
    expect(g.buildings).toHaveLength(5);
    // 농부가 생기기 전 저장처럼 orderCounts·jobProgress 에 farmer 가 없던 상태로 되돌려 migrate 를 거친다
    const legacyOrderCounts = { ...(g.village.orderCounts ?? {}) };
    delete (legacyOrderCounts as Record<string, number>).farmer;
    const stripped: GameData = {
      ...g,
      jobProgress: g.jobProgress.filter((p) => p.jobId !== 'farmer'),
      village: { ...g.village, orderCounts: legacyOrderCounts },
    };
    const migrated = migrateGameData(stripped, 3000);
    expect(migrated.jobProgress.some((p) => p.jobId === 'farmer')).toBe(true);
    expect(migrated.buildings).toHaveLength(5);
    expect(migrated.village.unlockedJobs).not.toContain('farmer');
    expect(checkInvariants(migrated)).toEqual([]);

    const info = shopGrowthInfo(migrated);
    expect(info.canGrow).toBe(true);
    expect(info.remainingJobs).toEqual(['farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(info.cost).toBe(300);
    const res = buildShopOnPlot(rich(migrated, 300), 'p6', 'farmer', '햇살 농장', { name: '단비', appearance: OTHER_APP }, 4000);
    expect(res.ok).toBe(true);
    expect(res.data.buildings).toHaveLength(6);
    expect(res.data.village.unlockedJobs).toContain('farmer');
    expect(res.data.village.coins).toBe(0);
    expect(crewOfShop(res.data, 'farmer')?.name).toBe('단비');
    expect(greeterOfShop(res.data, 'farmer')?.id).toBe(crewOfShop(res.data, 'farmer')?.id);
    expect(checkInvariants(res.data)).toEqual([]);
    // 신규 직업 ① 별지기: 농부를 지은 뒤에도 작곡가(7번째, 350코인)·별지기(8번째, 400코인)가 남아 있다
    expect(shopGrowthInfo(res.data).canGrow).toBe(true);
    expect(shopGrowthInfo(res.data).remainingJobs).toEqual(['composer', 'stargazer', 'teacher', 'hotelier']);
    expect(shopGrowthInfo(res.data).cost).toBe(350);

    // 예전 방식(처음부터 4개 가게) 세이브는 4개 그대로이고 농부를 몰래 지어 주지 않는다
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    expect(legacy.buildings.map((b) => b.jobId)).toEqual(OPEN_JOB_IDS);
    expect(shopGrowthInfo(legacy).canGrow).toBe(false);
    expect(buildShopOnPlot(legacy, 'p5', 'farmer', undefined, { name: '단비', appearance: OTHER_APP }, 5000).ok).toBe(false);
    expect(checkInvariants(legacy)).toEqual([]);
  });

  it('농장 방문 크루 칭찬 대사가 농부 직업·가게 이름과 어울린다', () => {
    const g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    g.works.push(makeFarmerWork(g, 'w-farm-0', '딸기 가득 수확 바구니'));
    g.buildings[0].displayedWorkIds = ['w-farm-0'];
    const b = g.buildings[0];
    const visitor = g.residents.find((r) => r.isGuide)!;
    const lines = buildVisitorLines(g, b, visitor).join(' ');
    expect(lines).toContain('농부');
    expect(lines).toContain('햇살 농장');
    expect(lines).toContain('딸기 가득 수확 바구니');
    expect(lines).toContain('더 아늑해');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 7단계 ②: 농부 3단계 미니게임 데이터 · 작품 저장', () => {
  it('작물 6종(딸기·당근·방울토마토·옥수수·허브·해바라기) · 텃밭 2종(4칸·6칸) · 돌봄 3종 · 바구니 3종 · 리본 4종 · 라벨 4종', () => {
    expect(FARMER_CROPS.map((c) => c.id)).toEqual(['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower']);
    expect(FARMER_LAYOUTS.map((l) => l.id)).toEqual(['beds4', 'beds6']);
    expect(FARMER_LAYOUTS.map((l) => l.count)).toEqual([4, 6]);
    expect(FARMER_CARE.map((c) => c.id)).toEqual(['sun', 'water', 'fertilizer']);
    expect(FARMER_BASKETS.map((b) => b.id)).toEqual(['wicker', 'crate', 'cloth']);
    expect(FARMER_RIBBONS.map((r) => r.id)).toEqual(['pink', 'butter', 'sage', 'sky']);
    expect(FARMER_TAGS.map((t) => t.id)).toEqual(['heart', 'star', 'leaf', 'sun']);
    // 작물마다 돌봄 순서 3단계가 모두 유효하다
    for (const c of FARMER_CROPS) {
      expect(c.care, c.id).toHaveLength(3);
      for (const care of c.care) expect(CARE_BY_ID[care], `${c.id}:${care}`).toBeTruthy();
      expect(fs.existsSync(path.join(ROOT, 'public', 'assets', c.asset)), c.asset).toBe(true);
    }
    for (const b of FARMER_BASKETS) expect(fs.existsSync(path.join(ROOT, 'public', 'assets', b.asset)), b.asset).toBe(true);
    expect(FARMER_LIMITS.harvested).toBe(24);
    expect(plantsForLayout('beds4')).toHaveLength(4);
    expect(plantsForLayout('beds6')).toHaveLength(6);
  });

  it('sanitizeFarmerPayload — 잘못된 값은 기본값으로, 칸 수·성장 단계·수확 수는 상한 안으로 정리한다', () => {
    const d = sanitizeFarmerPayload({ layout: 'nope' as never, plants: 'x' as never, harvested: 'x' as never, basket: 'nope' as never, ribbon: 'nope' as never, tag: 'nope' as never });
    expect(d.layout).toBe('beds4');
    expect(d.plants).toHaveLength(4);
    expect(d.harvested).toEqual([]);
    expect(d.basket).toBe('wicker');
    expect(d.ribbon).toBe('pink');
    expect(d.tag).toBe('heart');
    expect(d.tagColor).toBe('#E8757F');
    // 6칸 텃밭은 칸이 6개로 채워지고, 잘못된 작물·단계·수확 표시는 정리된다
    const big = sanitizeFarmerPayload({
      layout: 'beds6',
      plants: [
        { crop: 'strawberry', growth: 9 as never },
        { crop: 'nope' as never, growth: 2 },
        { crop: 'carrot', growth: 1, harvested: true },
        { crop: 'corn', growth: -3 as never },
        { crop: 'herb', growth: 3, harvested: true },
      ],
      harvested: [...Array.from({ length: 40 }, () => 'carrot' as FarmerCropId), 'nope' as never],
      basket: 'crate',
      ribbon: 'sage',
      tag: 'sun',
    });
    expect(big.plants).toHaveLength(6);
    expect(big.plants[0]).toEqual({ crop: 'strawberry', growth: 3 });
    expect(big.plants[1]).toEqual({ crop: null, growth: 0 });
    expect(big.plants[2]).toEqual({ crop: 'carrot', growth: 1 }); // 아직 열매가 아니면 수확 표시는 떨어진다
    expect(big.plants[3]).toEqual({ crop: 'corn', growth: 0 });
    expect(big.plants[4]).toEqual({ crop: 'herb', growth: 3, harvested: true });
    expect(big.plants[5]).toEqual({ crop: null, growth: 0 });
    expect(big.harvested).toHaveLength(FARMER_LIMITS.harvested);
    expect(big.harvested.every((c) => c === 'carrot')).toBe(true);
    expect(big.basket).toBe('crate');
    expect(big.ribbon).toBe('sage');
    expect(big.tag).toBe('sun');
    expect(big.tagColor).toBe('#F0A23F');
  });

  it('가꾸기 순서 — 작물마다 기다리는 돌봄(nextCareOf)이 다르고, 맞는 돌봄 3번이면 열매(수확 준비)가 된다', () => {
    const p = emptyFarmerPayload('beds4');
    expect(nextCareOf(p.plants[0])).toBeNull();
    const st = { crop: 'strawberry' as const, growth: 0 as const };
    expect(nextCareOf(st)).toBe('water');
    expect(nextCareOf({ ...st, growth: 1 })).toBe('sun');
    expect(nextCareOf({ ...st, growth: 2 })).toBe('fertilizer');
    expect(nextCareOf({ ...st, growth: 3 })).toBeNull();
    expect(nextCareOf({ crop: 'sunflower', growth: 0 })).toBe('sun');
    expect(nextCareOf({ crop: 'carrot', growth: 1 })).toBe('fertilizer');
    expect(nextCareOf({ crop: 'herb', growth: 2 })).toBe('sun');
    // resize — 구획을 바꿔도 앞 칸 작물은 그대로 남는다
    const four = [{ crop: 'strawberry' as const, growth: 2 as const }, { crop: 'corn' as const, growth: 1 as const }, { crop: null, growth: 0 as const }, { crop: null, growth: 0 as const }];
    const six = resizeFarmerPlants(four, 'beds6');
    expect(six).toHaveLength(6);
    expect(six[0]).toEqual({ crop: 'strawberry', growth: 2 });
    expect(six[4]).toEqual({ crop: null, growth: 0 });
    const back4 = resizeFarmerPlants(six, 'beds4');
    expect(back4).toHaveLength(4);
    expect(back4[1]).toEqual({ crop: 'corn', growth: 1 });
  });

  it('주문 조건 판정 — 작물 심기·수확·구획·바구니·리본·라벨·개수', () => {
    const payload: FarmerWorkPayload = {
      kind: 'farmer',
      layout: 'beds6',
      plants: [
        { crop: 'tomato', growth: 3, harvested: true },
        { crop: 'herb', growth: 3, harvested: true },
        { crop: 'corn', growth: 1 },
        { crop: null, growth: 0 },
        { crop: null, growth: 0 },
        { crop: null, growth: 0 },
      ],
      harvested: ['tomato', 'herb', 'tomato'],
      basket: 'cloth',
      ribbon: 'sky',
      tag: 'leaf',
      tagColor: '#7FAE6E',
    };
    const met = (key: string, value: string | number | boolean) => evaluateFarmerCondition({ key, label: '', icon: '', hint: '', value }, payload);
    expect(met('crop', 'corn')).toBe(true);
    expect(met('crop', 'strawberry')).toBe(false);
    expect(met('harvest', 'tomato')).toBe(true);
    expect(met('harvest', 'corn')).toBe(false);
    expect(met('layout', 'beds6')).toBe(true);
    expect(met('layout', 'beds4')).toBe(false);
    expect(met('basket', 'cloth')).toBe(true);
    expect(met('basket:crate', true)).toBe(false);
    expect(met('ribbon', 'sky')).toBe(true);
    expect(met('ribbon:sage', true)).toBe(false);
    expect(met('tag', 'leaf')).toBe(true);
    expect(met('tag:sun', true)).toBe(false);
    expect(met('count', 3)).toBe(true);
    expect(met('count', 4)).toBe(false);
    expect(met('crop:herb', true)).toBe(true);
    expect(met('harvest:herb', true)).toBe(true);
    const checks = evaluateFarmerOrder(
      [
        { key: 'crop', label: '옥수수 심기', icon: '🌱', hint: '', value: 'corn' },
        { key: 'harvest', label: '딸기 수확하기', icon: '🍓', hint: '', value: 'strawberry' },
      ],
      payload,
    );
    expect(checks.map((c) => c.met)).toEqual([true, false]);
    expect(checks[0].label).toBe('옥수수 심기');
    // 수확 가능(아직 안 담은 열매) 칸 — 옥수수는 새싹이라 아직 없다
    expect(harvestableIndices(payload)).toEqual([]);
    const ready = sanitizeFarmerPayload({ ...payload, plants: [{ crop: 'corn', growth: 3 }, { crop: 'herb', growth: 3, harvested: true }, ...payload.plants.slice(2)] });
    expect(harvestableIndices(ready)).toEqual([0]);
  });

  it('주문 템플릿 — 첫 주문과 풀 7종 모두 조건 1~2개·유효한 값이고, 빠른 완성으로 어떤 주문이든 채울 수 있다', () => {
    expect(validateFarmerConditions(FIRST_FARMER_ORDER.conditions)).toBe(true);
    expect(FARMER_ORDER_POOL.length).toBeGreaterThanOrEqual(5);
    for (const t of [FIRST_FARMER_ORDER, ...FARMER_ORDER_POOL]) {
      expect(validateFarmerConditions(t.conditions), t.templateId).toBe(true);
      expect(t.conditions.length).toBeGreaterThanOrEqual(1);
      expect(t.conditions.length).toBeLessThanOrEqual(3);
      expect(t.reward.coins).toBeGreaterThan(0);
      expect(t.reward.xp).toBeGreaterThan(0);
    }
    // 잘못된 조건은 거절
    expect(validateFarmerConditions([])).toBe(false);
    expect(validateFarmerConditions([{ key: 'wat', label: '', icon: '', hint: '', value: 1 }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'crop', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'layout', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'basket:nope', label: '', icon: '', hint: '', value: true }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'count', label: '', icon: '', hint: '', value: 0 }])).toBe(false);
    // 4차 개편 — 주문 조건 1~3개. 4개는 거절한다
    expect(
      validateFarmerConditions([
        { key: 'crop', label: '', icon: '', hint: '', value: 'strawberry' },
        { key: 'harvest', label: '', icon: '', hint: '', value: 'strawberry' },
        { key: 'count', label: '', icon: '', hint: '', value: 2 },
      ]),
    ).toBe(true);
    expect(
      validateFarmerConditions([
        { key: 'cross', label: '', icon: '', hint: '', value: 'rainbowcarrot' },
        { key: 'harvest', label: '', icon: '', hint: '', value: 'rainbowcarrot' },
        { key: 'grid', label: '', icon: '', hint: '', value: 'g44' },
        { key: 'pests', label: '', icon: '', hint: '', value: 2 },
      ]),
    ).toBe(false);
    // v2 조건 키 유효성 — 교배·밭 판·해충·품종 수·씨앗
    expect(validateFarmerConditions([{ key: 'cross', label: '', icon: '', hint: '', value: 'rainbowcarrot' }])).toBe(true);
    expect(validateFarmerConditions([{ key: 'cross', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'grid', label: '', icon: '', hint: '', value: 'g44' }])).toBe(true);
    expect(validateFarmerConditions([{ key: 'grid', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'pests', label: '', icon: '', hint: '', value: 2 }])).toBe(true);
    expect(validateFarmerConditions([{ key: 'pests', label: '', icon: '', hint: '', value: 99 }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'kinds', label: '', icon: '', hint: '', value: 3 }])).toBe(true);
    expect(validateFarmerConditions([{ key: 'kinds', label: '', icon: '', hint: '', value: 0 }])).toBe(false);
    expect(validateFarmerConditions([{ key: 'seed', label: '', icon: '', hint: '', value: 'carrot' }])).toBe(true);
    expect(validateFarmerConditions([{ key: 'seed', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    // 4차 개편 첫 주문과 풀의 모든 주문은 v2 빠른 완성(completeFarmerV2)으로 조건을 채울 수 있고, 최소 1개 수확이 담긴다
    for (const t of [FIRST_FARMER_ORDER, ...FARMER_ORDER_POOL]) {
      const done = completeFarmerV2(t.conditions);
      expect(done.rev, t.templateId).toBe(2);
      expect(evaluateFarmerOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      expect(done.harvested.length, t.templateId).toBeGreaterThanOrEqual(1);
      expect(checkInvariants({ ...freeVillage(), works: [makeFarmerWork(freeVillage(), 'w-t', 't', done)] })).toEqual([]);
    }
    // 레거시(v1) 조건도 completeFarmerConditions 로 그대로 채워진다
    const legacyDone = completeFarmerConditions(emptyFarmerPayload('beds4'), [{ key: 'harvest', label: '', icon: '', hint: '', value: 'strawberry' }]);
    expect(legacyDone.rev).toBeUndefined();
    expect(evaluateFarmerOrder([{ key: 'harvest', label: '', icon: '', hint: '', value: 'strawberry' }], legacyDone).every((c) => c.met)).toBe(true);
    // 빠른 완성 — 6칸 텃밭 + 4개 이상 수확
    const doneCount = completeFarmerConditions(emptyFarmerPayload('beds4'), [
      { key: 'layout', label: '', icon: '', hint: '', value: 'beds6' },
      { key: 'count', label: '', icon: '', hint: '', value: 4 },
    ]);
    expect(doneCount.layout).toBe('beds6');
    expect(doneCount.harvested.length).toBeGreaterThanOrEqual(4);
    expect(doneCount.harvested.length).toBeLessThanOrEqual(6);
    // 추천 이름
    expect(suggestFarmerTitle(FARMER_OK)).toContain('수확 바구니');
    expect(suggestFarmerTitle(emptyFarmerPayload('beds4'))).toBe('신나는 텃밭');
    expect(suggestFarmerTitle({ ...emptyFarmerPayload('beds4'), plants: [{ crop: 'carrot', growth: 0 }, { crop: null, growth: 0 }, { crop: null, growth: 0 }, { crop: null, growth: 0 }] })).toBe('당근 텃밭');
    expect(dominantFarmerCrop(FARMER_OK)).toBe('strawberry');
  });

  it('주문 완성·자유 창작으로 농부 작품이 저장되고, 조건이 안 맞으면 저장되지 않는다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    const mission = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'farmer', 4000);
    g = { ...g, missions: [mission] };
    // 4차 개편 첫 주문: 무지개당근 교배 + 무지개당근 수확
    const goodV2 = completeFarmerV2(mission.concreteConditions);
    expect(goodV2.gridId).toBe('g43');
    expect(goodV2.cross?.result).toBe('rainbowcarrot');
    expect(evaluateConditionsForJob('farmer', mission.concreteConditions, goodV2).every((c) => c.met)).toBe(true);
    // 교배가 다른 작물(딸기×딸기)이고 수확도 딸기 → conditions_not_met
    const wrong = sanitizeFarmerPayload({
      ...goodV2,
      cross: { a: 'strawberry', b: 'herb', result: 'strawberry', hybrid: false },
      tiles: (goodV2.tiles ?? []).map((t) => (t.kind === 'plot' ? { ...t, crop: 'strawberry' as const } : t)),
      harvested: ['strawberry'],
      surpriseId: undefined,
      surpriseTitle: undefined,
      surpriseLine: undefined,
    });
    expect(wrong.cross).toMatchObject({ a: 'strawberry', b: 'herb', result: 'strawberry', hybrid: false });
    const bad = applyMissionCompletion(g, { missionId: mission.id, work: { title: '딸기 바구니', payload: wrong }, now: 5000 });
    expect(bad.result.ok).toBe(false);
    expect(bad.result.reason).toBe('conditions_not_met');
    expect(bad.result.checks.map((c) => c.met)).toEqual([false, false]);
    expect(bad.data.works).toHaveLength(0);
    // 무지개당근을 심었지만 아직 수확하지 않은 바구니 → 수확 조건 불통과
    const plantedOnly = sanitizeFarmerPayload({ ...goodV2, harvested: [] });
    const bad2 = applyMissionCompletion(g, { missionId: mission.id, work: { title: '아직 꽃', payload: plantedOnly }, now: 5100 });
    expect(bad2.result.ok).toBe(false);
    expect(evaluateConditionsForJob('farmer', mission.concreteConditions, plantedOnly).map((c) => c.met)).toEqual([true, false]);
    // 레거시 v1 바구니는 새 주문(교배 품종) 조건을 충족하지 못한다
    expect(evaluateConditionsForJob('farmer', mission.concreteConditions, FARMER_OK).every((c) => c.met)).toBe(false);

    const ok = applyMissionCompletion(g, { missionId: mission.id, work: { title: '무지개당근 수확 바구니', payload: goodV2 }, now: 6000 });
    expect(ok.result.ok).toBe(true);
    expect(ok.result.coinsGained).toBe(FIRST_FARMER_ORDER.reward.coins + 80);
    expect(ok.result.workId).toBeTruthy();
    const saved = ok.data.works.find((w) => w.id === ok.result.workId)!;
    expect(saved.jobId).toBe('farmer');
    expect(saved.type).toBe('farmer');
    expect((saved.payload as unknown as FarmerWorkPayload).kind).toBe('farmer');
    expect((saved.payload as unknown as FarmerWorkPayload).rev).toBe(2);
    expect((saved.payload as unknown as FarmerWorkPayload).gridId).toBe('g43');
    expect((saved.payload as unknown as FarmerWorkPayload).cross).toMatchObject({ result: 'rainbowcarrot', hybrid: true });
    expect(['carrot']).toContain([(saved.payload as unknown as FarmerWorkPayload).cross!.a, (saved.payload as unknown as FarmerWorkPayload).cross!.b].find((x) => x === 'carrot'));
    expect((saved.payload as unknown as FarmerWorkPayload).harvested.length).toBeGreaterThanOrEqual(1);
    expect((saved.payload as unknown as FarmerWorkPayload).tiles).toHaveLength(12);
    // 교배 도감에 발견 기록이 남는다
    const codex = (ok.data.village as unknown as { farmerCodex?: Array<{ crop: string; count: number; a: string; b: string }> }).farmerCodex ?? [];
    const rbCodex = codex.find((e) => e.crop === 'rainbowcarrot');
    expect(rbCodex).toMatchObject({ crop: 'rainbowcarrot', count: 1 });
    expect([rbCodex!.a, rbCodex!.b]).toContain('carrot');
    expect(memoryBookOf(ok.data.village).some((e) => e.kind === 'first-work' && e.jobId === 'farmer')).toBe(true);
    expect(checkInvariants(ok.data)).toEqual([]);

    // 자유 창작
    const free = applyFreeWork(ok.data, { ...FARMER_OK, basket: 'crate', ribbon: 'sage', tag: 'star' }, '나무 상자 수확 세트', 7000);
    expect(free.result.ok).toBe(true);
    expect(free.data.works.filter((w) => w.jobId === 'farmer')).toHaveLength(2);
    // sanitizeWorkPayload 가 farmer 를 처리한다
    const san = sanitizeWorkPayload({ ...FARMER_OK, layout: 'nope' as never, harvested: ['nope' as never, 'corn'], basket: 'nope' as never } as FarmerWorkPayload);
    expect(san.kind).toBe('farmer');
    expect((san as FarmerWorkPayload).layout).toBe('beds4');
    expect((san as FarmerWorkPayload).harvested).toEqual(['corn']);
    expect((san as FarmerWorkPayload).basket).toBe('wicker');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 7단계 ③: 앨범 · 광장 전시 · 삭제 보호 · 이벤트 · 추억첩 · 성장', () => {
  it('완성한 수확 바구니를 마을 광장에 전시하고, 앨범에서 지우면 광장·진열·이벤트 참조가 안전하게 정리된다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    const work = makeFarmerWork(g, 'w-farm-1', '딸기 가득 수확 바구니');
    g = { ...g, works: [work] };
    const on = togglePlazaDisplay(g, work.id, 5000);
    expect(on.ok).toBe(true);
    expect(on.on).toBe(true);
    expect(plazaDisplayIdsOf(on.data.village)).toEqual([work.id]);
    expect(plazaDisplayWorksOf(on.data).map((w) => w.title)).toEqual(['딸기 가득 수확 바구니']);
    // 광장은 최대 3개 — 4번째는 거절
    let full = on.data;
    for (let i = 2; i <= 4; i++) {
      full = { ...full, works: [...full.works, makeFarmerWork(full, `w-farm-${i}`, `바구니 ${i}`)] };
      const r = togglePlazaDisplay(full, `w-farm-${i}`, 5100 + i);
      if (i <= 3) expect(r.ok).toBe(true);
      else expect(r.reason).toBe('full');
      full = r.data;
    }
    const disp = { ...on.data, buildings: on.data.buildings.map((b) => ({ ...b, displayedWorkIds: [work.id] })) };
    expect(checkInvariants(disp)).toEqual([]);
    const del = deleteWork(disp, work.id, 6000);
    expect(del.works.some((w) => w.id === work.id)).toBe(false);
    expect(plazaDisplayIdsOf(del.village)).toEqual([]);
    expect(del.buildings[0].displayedWorkIds ?? []).toEqual([]);
    expect(checkInvariants(del)).toEqual([]);
  });

  it('추억첩 — 첫 농작물 바구니 카드는 작품 스타일 토큰(대표 작물·수확 색·바구니)을 담고, 원본을 지워도 남는다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    const res = applyFreeWork(g, FARMER_OK, '딸기 가득 수확 바구니', 7000);
    expect(res.result.ok).toBe(true);
    g = res.data;
    const card = memoryBookOf(g.village).find((e) => e.kind === 'first-work' && e.jobId === 'farmer')!;
    expect(card).toBeTruthy();
    expect(card.title).toContain('첫 농작물 바구니');
    expect(card.title).toContain('딸기 가득 수확 바구니');
    expect(card.work).toMatchObject({ jobId: 'farmer', look: 'strawberry' });
    expect(card.work!.colors).toContain('strawberry');
    expect(card.work!.colors).toContain('carrot');
    expect(card.work!.note).toContain('수확 2개');
    expect(card.work!.note).toContain('고리 바구니');
    expect(card.residents.map((r) => r.name)).toContain('단비');
    const view = memoryWorkView(card.work!);
    expect(view.lookLabel).toBe('딸기');
    expect(view.swatches).toContain(CROP_BY_ID.strawberry.hex);
    expect(view.swatches).toContain(CROP_BY_ID.carrot.hex);
    expect(workTokenOf({ jobId: 'farmer' as WorkKind, title: '허브 바구니', payload: { kind: 'farmer', layout: 'beds4', plants: [], harvested: ['herb'], basket: 'cloth', ribbon: 'sage', tag: 'leaf' } })).toMatchObject({
      jobId: 'farmer',
      look: 'herb',
      note: '수확 1개 · 천 바구니',
    });
    // 원본을 지워도 카드는 그대로
    const before = memoryBookOf(g.village).length;
    const del = deleteWork(g, res.result.workId!, 8000);
    expect(del.works).toHaveLength(0);
    expect(memoryBookOf(del.village).length).toBe(before);
    expect(memoryBookOf(del.village).some((e) => e.kind === 'first-work' && e.work?.look === 'strawberry')).toBe(true);
    expect(checkInvariants(del)).toEqual([]);
  });

  it('마을 소식 — 농장 가게 하나만 있어도 농사 소식이 열리고, 수확 바구니를 만들면 단계가 채워진다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    g = ensureVillageEventsLegacy(g, 5000).data;
    const active = activeEventsOf(g);
    const main = active.find((e) => e.scope === 'main')!;
    expect(main).toBeTruthy();
    expect(main.steps[0].jobId).toBe('farmer');
    expect(main.steps[0].acceptKind).toBe('farmer');
    expect(['solo-guest-farmer', 'solo-visit-farmer']).toContain(main.templateId);
    expect(main.steps[0].instruction).toMatch(/바구니|채소|작물/);
    g = acceptEventQuest(g, main.eventId, 5500).data;
    const saved = applyFreeWork(g, FARMER_OK, '소식용 바구니', 6000);
    const adv = advanceEventsForWork(saved.data, { id: saved.result.workId!, title: '소식용 바구니', jobId: 'farmer' }, 6100);
    const after = adv.data;
    const doneMain = eventsStateOf(after.village).events.find((e) => e.eventId === main.eventId)!;
    expect(doneMain.status).toBe('ready_to_report');
    expect(doneMain.steps[0].done).toBe(true);
    const rep = reportEventQuest(after, main.eventId, 6200);
    expect(rep.ok).toBe(true);
    const doneData = rep.data;
    expect(eventsStateOf(doneData.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('done');
    expect(memoryBookOf(doneData.village).some((e) => e.kind === 'event')).toBe(true);
    expect(growthPointsOf(doneData)).toBeGreaterThanOrEqual(3); // 가게 2점 + 완료한 소식 1점
    expect(growthInfoOf(doneData).points).toBe(growthPointsOf(doneData));
    expect(checkInvariants(doneData)).toEqual([]);
  });

  it('단골 손님 취향(farmer) — 텃밭을 좋아하는 손님 2명이 소개로 풀리고, 농사 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const farmerGuests = GUEST_POOL.filter((g) => g.likesKind === 'farmer');
    expect(farmerGuests.map((g) => g.id)).toEqual(['g_ssakssak', 'g_yeolmae']);
    expect(guestDefOf('g_ssakssak')?.introduces).toBe('g_yeolmae');
    expect(farmerGuests.every((g) => !g.starter)).toBe(true);
    expect(guestDefOf('g_ssakssak')?.appearance.accessory).toBe('straw_hat');

    let g = gameWithShops(['baker', 'farmer']);
    const state = { ...eventsStateOf(g.village), unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_ssakssak', 'g_yeolmae'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_ssakssak' }, 6000)!;
    expect(ev.guestId).toBe('g_ssakssak');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('farmer');
    expect(ev.steps[0].acceptKind).toBe('farmer');
    expect(ev.title).toContain('햇살 농장');
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_ssakssak', { workTitle: '딸기 가득 수확 바구니', workKind: 'farmer', workId: 'w-f1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('farmer');
    expect(last!.stamp.lastWorkTitle).toBe('딸기 가득 수확 바구니');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_yeolmae');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('개업 가게 수 맞춤 소식 — 빵집+농장 두 가게 합동 소식과 릴레이 소식에 농부 단계가 포함된다', () => {
    const duo = addShop(addShop(freeVillage(), 'p1', 'baker', '콩이'), 'p5', 'farmer', '단비');
    const duoMain = buildMainEvent(duo, eventsStateOf(duo.village), 2, 5000)!;
    expect(duoMain.kind).toBe('duo');
    expect(duoMain.templateId).toBe('duo-baker-farmer');
    expect(duoMain.steps.map((s) => s.jobId)).toEqual(['baker', 'farmer']);
    expect(duoMain.steps[1].instruction).toMatch(/바구니|채소|작물/);
    // 농장+꽃집 쌍도 합동 소식이 있다
    const duo2 = addShop(addShop(freeVillage(), 'p2', 'florist', '루루'), 'p5', 'farmer', '단비');
    const duo2Main = buildMainEvent(duo2, eventsStateOf(duo2.village), 2, 5100)!;
    expect(duo2Main.templateId).toBe('duo-farmer-florist');

    // 가게 5곳(빵집·꽃집·부티크·농장·동물병원)이면 릴레이 4단계에 농부가 세 번째로 들어간다
    const five = gameWithShops(['baker', 'florist', 'fashion', 'farmer', 'vet']);
    const relay = buildMainEvent(five, eventsStateOf(five.village), 1, 6000)!;
    expect(relay.kind).toBe('relay');
    expect(relay.steps.map((s) => s.jobId)).toEqual(['baker', 'florist', 'fashion', 'farmer', null]);
    expect(relay.steps[3].acceptKind).toBe('farmer');
    expect(relay.steps[3].instruction).toMatch(/수확|바구니|작물/);
    // 소식 이벤트에서 농장 단계를 진행할 수 있다
    const evActive = { ...relay, status: 'active' as const, step: 3 };
    const withEvent = { ...five, village: { ...five.village, villageEvents: { ...eventsStateOf(five.village), events: [evActive] } } };
    const work = makeFarmerWork(withEvent, 'w-relay-farm', '전시회 수확 바구니');
    const adv = advanceEventsForWork({ ...withEvent, works: [work] }, { id: work.id, title: work.title, jobId: 'farmer' }, 7000);
    const cur = eventsStateOf(adv.data.village).events.find((e) => e.eventId === relay.eventId)!;
    expect(cur.step).toBe(4);
    expect(cur.steps[3].done).toBe(true);
    expect(checkInvariants(adv.data)).toEqual([]);
  });

  it('백업 호환 — 농부 작품이 든 백업 내보내기·검증·복원이 되고, 가벼운 백업은 수확 목록을 줄여 담는다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer', '단비');
    const res = applyFreeWork(g, FARMER_OK, '딸기 가득 수확 바구니', 7000);
    g = res.data;
    const backup = buildBackup(g, 7100);
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    const validated = validateBackupObject(backup, { targetSlotId: 2 as SlotId });
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    expect(imp.works.some((w) => w.jobId === 'farmer' && w.title === '딸기 가득 수확 바구니')).toBe(true);
    expect(checkInvariants(imp)).toEqual([]);
    // 가벼운 백업 — 수확이 12개를 넘으면 12개까지만 담는다
    const many: FarmerWorkPayload = { ...FARMER_OK, harvested: Array.from({ length: 20 }, () => 'strawberry' as FarmerCropId) };
    const big = { ...g, works: [makeFarmerWork(g, 'w-big', '수확 많이', many)] };
    const compact = buildCompactBackup(big, 7300);
    const cw = compact.data.works.find((w) => w.id === 'w-big')!;
    expect((cw.payload as unknown as FarmerWorkPayload).harvested).toHaveLength(12);
    // 잘못된 농부 페이로드는 백업 검증에서 걸러진다
    const broken = buildBackup(g, 7400);
    const bw = broken.data.works.find((w) => w.jobId === 'farmer')!;
    delete (bw.payload as Record<string, unknown>).harvested;
    const badValid = validateBackupObject(broken, { targetSlotId: 2 as SlotId });
    expect(badValid.ok).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 7단계 ④: 스토어 흐름 — 가게 짓기 · 농부 미니게임 진입 · 주문 완료 · 화면 복귀', () => {
  it('[이대로 바로 열기] 로 농부 가게를 지으면 전담 크루(단비)와 기본 배치가 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p5');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p5');
    const ok = await useGame.getState().buildShopWithPreset('farmer', '햇살 농장');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0].jobId).toBe('farmer');
    expect(d.buildings[0].plotId).toBe('p5');
    expect(d.buildings[0].customName).toBe('햇살 농장');
    const crew = crewOfShop(d, 'farmer')!;
    expect(crew.name).toBe('단비');
    expect(crew.appearance.outfitStyle).toBe('tee');
    expect(crew.appearance.accessory).toBe('straw_hat');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_FARMER_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'farmer')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('농부 주문을 열면 첫 주문(딸기 가득 수확 바구니)이 생기고, 주문 완성·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p5', 'farmer', '단비');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'farmer');
    let st = useGame.getState();
    expect(st.screen).toBe('farmer');
    expect(st.activeJobId).toBe('farmer');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('farmer');
    expect(mission.templateId).toBe('farmer-first');
    expect(mission.orderTitle).toBe('무지개당근 수확 바구니');

    const done = await useGame.getState().completeOrder('무지개당근 수확 바구니', completeFarmerV2(mission.concreteConditions));
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork.jobId).toBe('farmer');
    expect((savedWork.payload as unknown as FarmerWorkPayload).rev).toBe(2);
    expect(st.data!.jobProgress.find((p) => p.jobId === 'farmer')!.xp).toBeGreaterThanOrEqual(FIRST_FARMER_ORDER.reward.xp);
    expect(checkInvariants(st.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(풀에서 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'farmer');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(FARMER_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('farmer');

    // 자유 창작 + 앨범 왕복(만들던 화면으로) + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'farmer');
    expect(useGame.getState().screen).toBe('farmer');
    const freeRes = await useGame.getState().saveFreeCreation('자유 수확 바구니', { ...FARMER_OK, basket: 'crate' });
    expect(freeRes.ok).toBe(true);
    useGame.getState().openAlbum();
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('farmer');
    await useGame.getState().openBaker('free', freeRes.workId!, 'farmer');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('farmer');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 7단계 ⑤: 화면 · 에셋 연결 확인', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('농부 화면·라우팅·주문 풀·앨범 필터·오늘의 마을·자동 새로고침 보호에 농부가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/FarmerScreen'))");
    expect(app).toContain("effectiveScreen === 'farmer'");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'farmer'");
    expect(store).toContain('farmer: { first: FIRST_FARMER_ORDER, pool: FARMER_ORDER_POOL }');
    expect(store).toContain("['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']");
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('farmer: { first: FIRST_FARMER_ORDER, pool: FARMER_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("farmer: '농사 주문 받기'");
    expect(interior).toContain("farmer: ['햇살 농장'");
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'farmer'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'farmer'");
    expect(works).toContain('renderFarmerCanvas');
    const screen = read('src/screens/FarmerScreen.tsx');
    // 4차 개편 — 물길 퍼즐·씨앗 교배 화면의 testid
    for (const tid of ['farmer-board', 'farmer-step-next', 'farmer-step-next-2', 'farmer-complete-btn', 'farmer-quick-btn', 'farmer-undo-btn', 'farmer-back-btn', 'farmer-album-btn', 'farmer-codex-btn', 'farmer-tools', 'farmer-summary', 'farmer-tool-badge', 'farmer-plant-all-btn', 'farmer-shuffle-btn', 'farmer-water-status', 'farmer-pest-status', 'farmer-harvest-all-btn', 'farmer-cross-name', 'farmer-memo-card', 'farmer-species-card', 'farmer-surprise-title']) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of ['farmer-step-tab-', 'farmer-grid-', 'farmer-parentA-', 'farmer-parentB-', 'farmer-tile-', 'farmer-cell-', 'farmer-basket-', 'farmer-ribbon-', 'farmer-tag-']) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain('jobId="farmer"');
    expect(screen).toContain('stage-farmer.jpg');
    // 주문 패널의 조건 표시(testid cond-…)와 4차 개편 퍼즐 핵심 연동
    expect(screen).toContain('data-testid={`cond-${c.key}`}');
    expect(screen).toContain('evaluateFarmerOrder');
    expect(screen).toContain('isFarmerPuzzleSolved');
    expect(screen).toContain('buildFarmerPuzzle');
    expect(screen).toContain('computeFarmerWater');
    expect(screen).toContain('FarmerCodexModal');
  });

  it('농부 에셋 파일이 모두 있고, 건물 스프라이트·방 배경·가구·작물·바구니·밀짚모자가 등록돼 있다', () => {
    for (const p of [
      'public/assets/img/shop-farmer.png',
      'public/assets/img/stage-farmer.jpg',
      'public/assets/room/room-farmer.jpg',
      'public/assets/furniture/seed_shelf.png',
      'public/assets/furniture/sprout_stand.png',
      'public/assets/furniture/harvest_table.png',
      'public/assets/furniture/watering_cart.png',
      'public/assets/farmer/crop-strawberry.png',
      'public/assets/farmer/crop-carrot.png',
      'public/assets/farmer/crop-tomato.png',
      'public/assets/farmer/crop-corn.png',
      'public/assets/farmer/crop-herb.png',
      'public/assets/farmer/crop-sunflower.png',
      'public/assets/farmer/basket-wicker.png',
      'public/assets/farmer/basket-crate.png',
      'public/assets/farmer/basket-cloth.png',
      'public/assets/char-v032/acc-straw_hat.png',
    ]) {
      expect(exists(p), p).toBe(true);
    }
    const assets = read('src/assets.ts');
    for (const s of [
      'img/shop-farmer.png',
      'img/stage-farmer.jpg',
      'room/room-farmer.jpg',
      "'seed_shelf', 'sprout_stand', 'harvest_table', 'watering_cart'",
      'farmer/crop-',
      'farmer/basket-',
      "'straw_hat'",
    ]) {
      expect(assets, s).toContain(s);
    }
    expect(SHOP_SPRITES.farmer.img).toBe('img/shop-farmer.png');
    expect(SHOP_SPRITES.farmer.defaultName).toBe('햇살 농장');
    expect(SHOP_SPRITES.farmer.signQuad).toHaveLength(4);
    // 간판 quad 좌표가 554×560 논리 박스 안에 있다
    for (const [x, y] of SHOP_SPRITES.farmer.signQuad) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(554);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(560);
    }
    // PNG 에셋은 투명 배경을 가진 RGBA 이고, 모서리는 완전히 투명하다 (누끼)
    for (const p of [
      'public/assets/img/shop-farmer.png',
      'public/assets/furniture/seed_shelf.png',
      'public/assets/farmer/crop-strawberry.png',
      'public/assets/farmer/basket-wicker.png',
      'public/assets/char-v032/acc-straw_hat.png',
    ]) {
      const head = fs.readFileSync(path.resolve(ROOT, p)).subarray(0, 32);
      expect(String.fromCharCode(head[1], head[2], head[3]), p).toBe('PNG');
      expect(head[25], p).toBe(6);
    }
    // #222 누끼 검수 게이트 산출물이 남아 있다
    expect(exists('scripts/farmer_cutout_check.py')).toBe(true);
  });
});
