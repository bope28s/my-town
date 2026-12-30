import { describe, expect, it } from 'vitest';
import {
  applyMissionCompletion,
  buildShopOnPlot,
  checkInvariants,
  createInitialGame,
  growthBonusFor,
  makeJobMissionFromTemplate,
  migrateGameData,
  shopGrowthInfo,
} from '../src/domain/logic';
import { FIRST_BAKER_ORDER } from '../src/data/baker';
import { EMPTY_START_COINS, GROWTH_ORDER_BONUS, OPEN_JOB_IDS, SHOP_BUILD_COSTS, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import { defaultAppearanceForJob } from '../src/domain/jobOutfit';
import { OUTFIT_WHITE_COLOR } from '../src/render/resident';
import type { BakerWorkPayload, ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

const emptyGame = (plotId = 'p4', job: 'baker' | 'florist' | 'vet' | 'fashion' = 'vet') =>
  createInitialGame(1, '초록빛 마을', job, '하늘이', APP, 1_000, undefined, { plotId, startMode: 'empty' });

describe('빈 마을 시작 & 성장 해금', () => {
  it('새 마을은 고른 빈터 1곳에 첫 가게 하나만 짓고 나머지 9곳은 빈터로 둔다', () => {
    const g = emptyGame('p4', 'vet');
    expect(g.village.startMode).toBe('empty');
    expect(g.buildings).toHaveLength(1);
    expect(g.buildings[0].jobId).toBe('vet');
    expect(g.buildings[0].plotId).toBe('p4');
    expect(g.village.plotAssignments.p4).toBe('vet');
    for (const pid of ['p1', 'p2', 'p3', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']) expect(g.village.plotAssignments[pid]).toBeNull();
    expect(g.village.unlockedJobs).toEqual(['vet']);
    expect(g.village.coins).toBe(EMPTY_START_COINS);
    // 기본 가구 배치·첫 주문·내 주민 + 안내 친구 2명
    expect(g.placements.length).toBeGreaterThan(0);
    expect(g.missions).toHaveLength(1);
    expect(g.missions[0].jobId).toBe('vet');
    expect(g.residents.filter((r) => !r.isGuide)).toHaveLength(1);
    expect(g.residents.filter((r) => r.isGuide)).toHaveLength(2);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('기존 저장(빈 마을 표시 없음)은 예전처럼 4개 가게 그대로 유지·호환된다', () => {
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1_000);
    expect(legacy.village.startMode).toBeUndefined();
    expect(legacy.buildings).toHaveLength(4);
    expect(legacy.village.unlockedJobs).toEqual(OPEN_JOB_IDS);
    // 빈 마을 저장을 migrate 해도 나머지 가게를 몰래 채워 넣지 않는다
    const g = emptyGame('p6', 'florist');
    const migrated = migrateGameData(g, 2_000);
    expect(migrated.buildings).toHaveLength(1);
    expect(migrated.buildings[0].plotId).toBe('p6');
    expect(migrated.village.unlockedJobs).toEqual(['florist']);
    // 예전 저장은 migrate 해도 그대로 4개
    expect(migrateGameData(legacy, 2_000).buildings).toHaveLength(4);
  });

  it('첫 가게는 무료 · 이후 100 → 150 → 200 → 250 → 300 → 350 → 400 → 450 → 500 코인, 남은 직업에서만 고를 수 있다', () => {
    // 신규 직업 ③ 호텔리어: 호텔리어까지 더해져 지을 수 있는 가게가 10곳(비용 10단계)이 됐다
    expect(SHOP_BUILD_COSTS).toEqual([0, 100, 150, 200, 250, 300, 350, 400, 450, 500]);
    expect(nextShopCost(1)).toBe(100);
    expect(nextShopCost(2)).toBe(150);
    expect(nextShopCost(3)).toBe(200);
    expect(nextShopCost(4)).toBe(250);
    expect(nextShopCost(5)).toBe(300);
    expect(nextShopCost(6)).toBe(350);
    expect(nextShopCost(7)).toBe(400);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['vet'])).toEqual(['baker', 'florist', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);

    let g = emptyGame('p4', 'vet');
    const info0 = shopGrowthInfo(g);
    expect(info0.canGrow).toBe(true);
    expect(info0.cost).toBe(100);
    expect(info0.affordable).toBe(false);
    expect(info0.remainingJobs).not.toContain('vet');
  });

  it('코인이 모자라면 짓지 못하고, 모이면 빈터에 새 가게+새 주민이 함께 만들어진다', () => {
    let g = emptyGame('p4', 'vet');
    const fail = buildShopOnPlot(g, 'p6', 'baker', '해님 빵집', { name: '보리', appearance: APP }, 3_000);
    expect(fail.ok).toBe(false);
    expect(fail.reason).toBe('not_enough_coins');

    // 코인 100을 모으면 2번째 가게
    g = { ...g, village: { ...g.village, coins: 100 } };
    const r1 = buildShopOnPlot(g, 'p6', 'baker', '해님 빵집', { name: '보리', appearance: APP }, 4_000);
    expect(r1.ok).toBe(true);
    expect(r1.cost).toBe(100);
    const g1 = r1.data;
    expect(g1.village.coins).toBe(0);
    expect(g1.buildings.map((b) => [b.jobId, b.plotId])).toEqual([['vet', 'p4'], ['baker', 'p6']]);
    expect(g1.village.plotAssignments.p6).toBe('baker');
    expect(g1.village.unlockedJobs.sort()).toEqual(['baker', 'vet']);
    expect(g1.residents.filter((r) => !r.isGuide).map((r) => [r.name, r.jobId])).toEqual([['하늘이', 'vet'], ['보리', 'baker']]);
    expect(r1.building?.customName).toBe('해님 빵집');
    expect(g1.placements.some((p) => p.buildingId === r1.building!.id)).toBe(true);
    expect(checkInvariants(g1)).toEqual([]);

    // 같은 부지·이미 지은 직업은 거절
    expect(buildShopOnPlot(g1, 'p6', 'florist', undefined, { name: '루루', appearance: APP }).reason).toBe('not_empty');
    expect(buildShopOnPlot(g1, 'p1', 'baker', undefined, { name: '루루', appearance: APP }).reason).toBe('already_built');
    expect(buildShopOnPlot(g1, 'p1', 'firefighter', undefined, { name: '루루', appearance: APP }).reason).toBe('not_open_job');

    // 3번째 150 · 4번째 200
    let g2 = { ...g1, village: { ...g1.village, coins: 150 } };
    const r2 = buildShopOnPlot(g2, 'p1', 'florist', undefined, { name: '루루', appearance: APP }, 5_000);
    expect(r2.ok).toBe(true);
    expect(r2.cost).toBe(150);
    const g3 = { ...r2.data, village: { ...r2.data.village, coins: 200 } };
    const r3 = buildShopOnPlot(g3, 'p9', 'fashion', undefined, { name: '콩이', appearance: APP }, 6_000);
    expect(r3.ok).toBe(true);
    expect(r3.cost).toBe(200);
    expect(r3.data.buildings).toHaveLength(4);
    expect(r3.data.residents.filter((r) => !r.isGuide)).toHaveLength(4);
    expect(checkInvariants(r3.data)).toEqual([]);
    // 신규 직업 ② 교사: 4개 가게 뒤에는 예술가(5번째, 250코인)·농부(6번째, 300코인)·작곡가(7번째, 350코인)·별지기(8번째, 400코인)·교사(9번째, 450코인)가 남아 있다
    expect(shopGrowthInfo(r3.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r3.data).cost).toBe(250);
    expect(shopGrowthInfo(r3.data).remainingJobs).toEqual(['artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    let g4 = { ...r3.data, village: { ...r3.data.village, coins: 250 } };
    const r4 = buildShopOnPlot(g4, 'p2', 'artist', undefined, { name: '그림이', appearance: APP }, 7_000);
    expect(r4.ok).toBe(true);
    expect(r4.cost).toBe(250);
    expect(r4.data.buildings).toHaveLength(5);
    expect(r4.data.residents.filter((r) => !r.isGuide)).toHaveLength(5);
    expect(checkInvariants(r4.data)).toEqual([]);
    // 신규 직업 ② 교사: 5개 가게 뒤에도 농부(6번째, 300코인)·작곡가(7번째, 350코인)·별지기(8번째, 400코인)·교사(9번째, 450코인)가 남아 있다
    expect(shopGrowthInfo(r4.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r4.data).cost).toBe(300);
    expect(shopGrowthInfo(r4.data).remainingJobs).toEqual(['farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    let g5 = { ...r4.data, village: { ...r4.data.village, coins: 300 } };
    const r5 = buildShopOnPlot(g5, 'p10', 'farmer', undefined, { name: '단비', appearance: APP }, 8_000);
    expect(r5.ok).toBe(true);
    expect(r5.cost).toBe(300);
    expect(r5.data.buildings).toHaveLength(6);
    expect(r5.data.residents.filter((r) => !r.isGuide)).toHaveLength(6);
    expect(checkInvariants(r5.data)).toEqual([]);
    // 신규 직업 ② 교사: 6개 가게 뒤에도 작곡가(7번째, 350코인)·별지기(8번째, 400코인)·교사(9번째, 450코인)가 남아 있다
    expect(shopGrowthInfo(r5.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r5.data).cost).toBe(350);
    expect(shopGrowthInfo(r5.data).remainingJobs).toEqual(['composer', 'stargazer', 'teacher', 'hotelier']);
    let g6 = { ...r5.data, village: { ...r5.data.village, coins: 350 } };
    const r6 = buildShopOnPlot(g6, 'p7', 'composer', undefined, { name: '도레미', appearance: APP }, 9_000);
    expect(r6.ok).toBe(true);
    expect(r6.cost).toBe(350);
    expect(r6.data.buildings).toHaveLength(7);
    expect(r6.data.residents.filter((r) => !r.isGuide)).toHaveLength(7);
    expect(checkInvariants(r6.data)).toEqual([]);
    // 신규 직업 ② 교사: 7개 가게 뒤에도 별지기(8번째, 400코인)·교사(9번째, 450코인)가 남아 있다
    expect(shopGrowthInfo(r6.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r6.data).cost).toBe(400);
    expect(shopGrowthInfo(r6.data).remainingJobs).toEqual(['stargazer', 'teacher', 'hotelier']);
    let g7 = { ...r6.data, village: { ...r6.data.village, coins: 400 } };
    const r7 = buildShopOnPlot(g7, 'p8', 'stargazer', undefined, { name: '루나', appearance: APP }, 10_000);
    expect(r7.ok).toBe(true);
    expect(r7.cost).toBe(400);
    expect(r7.data.buildings).toHaveLength(8);
    expect(r7.data.residents.filter((r) => !r.isGuide)).toHaveLength(8);
    expect(checkInvariants(r7.data)).toEqual([]);
    // 신규 직업 ③ 호텔리어: 8개 가게 뒤에도 교사(9번째, 450코인)·호텔리어(10번째, 500코인)가 남아 있다
    expect(shopGrowthInfo(r7.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r7.data).cost).toBe(450);
    expect(shopGrowthInfo(r7.data).remainingJobs).toEqual(['teacher', 'hotelier']);
    let g8 = { ...r7.data, village: { ...r7.data.village, coins: 450 } };
    const r8 = buildShopOnPlot(g8, 'p5', 'teacher', undefined, { name: '초롱', appearance: APP }, 11_000);
    expect(r8.ok).toBe(true);
    expect(r8.cost).toBe(450);
    expect(r8.data.buildings).toHaveLength(9);
    expect(r8.data.residents.filter((r) => !r.isGuide)).toHaveLength(9);
    expect(checkInvariants(r8.data)).toEqual([]);
    // 신규 직업 ③ 호텔리어: 9개 가게 뒤에도 호텔리어(10번째, 500코인)가 남아 있다
    expect(shopGrowthInfo(r8.data).canGrow).toBe(true);
    expect(shopGrowthInfo(r8.data).cost).toBe(500);
    expect(shopGrowthInfo(r8.data).remainingJobs).toEqual(['hotelier']);
    let g9 = { ...r8.data, village: { ...r8.data.village, coins: 500 } };
    const r9 = buildShopOnPlot(g9, 'p3', 'hotelier', undefined, { name: '하늬', appearance: APP }, 12_000);
    expect(r9.ok).toBe(true);
    expect(r9.cost).toBe(500);
    expect(r9.data.buildings).toHaveLength(10);
    expect(r9.data.residents.filter((r) => !r.isGuide)).toHaveLength(10);
    expect(checkInvariants(r9.data)).toEqual([]);
    expect(shopGrowthInfo(r9.data).canGrow).toBe(false);
    expect(nextShopCost(10)).toBeNull();
  });

  it('빈 마을에서는 아직 지을 가게가 남아 있으면 주문 완성에 성장 응원 보너스 코인이 붙는다', () => {
    const g = emptyGame('p4', 'vet');
    expect(growthBonusFor(g)).toBe(GROWTH_ORDER_BONUS);
    const mission = g.missions[0];
    const payload: BakerWorkPayload = {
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
    // vet 첫 주문 조건에 맞는 페이로드 대신 — 보너스 계산만 확인하기 위해 베이커 미션을 추가해 완성해 본다
    const bakerMission = makeJobMissionFromTemplate(g.village.id, g.slot.slotId, 'baker', FIRST_BAKER_ORDER, 1, 1_100);
    const withMission = { ...g, missions: [...g.missions, bakerMission] };
    const res = applyMissionCompletion(withMission, { missionId: bakerMission.id, work: { title: '쿠키', payload }, now: 2_000 });
    expect(res.result.ok).toBe(true);
    expect(res.result.coinsGained).toBe(FIRST_BAKER_ORDER.reward.coins + GROWTH_ORDER_BONUS);
    expect(res.data.village.coins).toBe(EMPTY_START_COINS + FIRST_BAKER_ORDER.reward.coins + GROWTH_ORDER_BONUS);
    expect(mission.jobId).toBe('vet');
    // 예전(4개 가게) 마을에는 보너스가 없다
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1_000);
    expect(growthBonusFor(legacy)).toBe(0);
  });
});

describe('직업별 기본 의상 세팅 (빈터·가게 고르기 → 꾸미기 순서)', () => {
  it('동물병원은 하얀 의사 가운, 빵집은 제빵사 앞치마, 꽃집·부티크는 어울리는 색 원피스로 시작한다', () => {
    const vet = defaultAppearanceForJob('vet');
    expect(vet.outfitStyle).toBe('vet_coat');
    expect(vet.outfitColor.toUpperCase()).toBe(OUTFIT_WHITE_COLOR.toUpperCase());
    expect(defaultAppearanceForJob('baker').outfitStyle).toBe('baker_chef');
    expect(defaultAppearanceForJob('florist').outfitStyle).toBe('dress');
    expect(defaultAppearanceForJob('fashion').outfitStyle).toBe('shirt');
    expect(defaultAppearanceForJob('florist').outfitColor).not.toBe(defaultAppearanceForJob('fashion').outfitColor);
  });
});
