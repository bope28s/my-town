import { describe, it, expect } from 'vitest';
import {
  createFreeVillage,
  buildShopOnPlot,
  buildBackup,
  buildCompactBackup,
  importBackupToData,
  checkInvariants,
} from '../src/domain/logic';
import { defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { buildFloristPayload, evaluateFloristConditionV2, FLORIST_ORDER_POOL, FIRST_FLORIST_ORDER } from '../src/data/florist';
import {
  FIRST_STARGAZER_ORDER,
  STARGAZER_CONSTELLATION_BY_ID,
  evaluateStargazerCondition,
  isConstellationComplete,
  stargazerHintNeighbor,
} from '../src/data/stargazer';
import { sanitizeHotelierPayload, hotelierWorkCount } from '../src/data/hotelier';
import type { GameData, HotelierWorkPayload, MissionCondition, SlotId, StargazerWorkPayload, Work } from '../src/domain/types';

const OTHER_APP = {
  skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile',
} as const;

function freeVillage(): GameData {
  return createFreeVillage(1 as SlotId, '구름 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
}
function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}
function addShop(data: GameData, plotId: string, jobId: string, crewName: string): GameData {
  const res = buildShopOnPlot(rich(data), plotId as never, jobId as never, undefined, { name: crewName, appearance: OTHER_APP as never }, 2000);
  if (!res.ok) throw new Error(`shop failed: ${String(res.reason)}`);
  return res.data;
}

function mkWork(data: GameData, id: string, jobId: Work['jobId'], title: string, payload: Record<string, unknown>): Work {
  return {
    id,
    villageId: data.village.id,
    jobId,
    type: 'free',
    title,
    payload,
    createdAt: 5000,
    updatedAt: 5000,
    version: 1,
  };
}

describe('라운드13 ① 호텔리어 백업 복원 — 진열 작품 workId·workJob 재연결', () => {
  const roomPayload = () =>
    sanitizeHotelierPayload({
      kind: 'hotelier',
      theme: 'sunny',
      bedding: 'cream',
      light: 'morning',
      placements: [
        { spot: 'nightstand', kind: 'prop', prop: 'cake' } as never,
        { spot: 'wall', kind: 'work', workId: 'w-baker-a', workJob: 'baker', workTitle: '달콤 도넛 세트' } as never,
        { spot: 'window', kind: 'prop', prop: 'vase' } as never,
        { spot: 'bedfoot', kind: 'work', workId: 'w-teacher-a', workJob: 'teacher', workTitle: '반짝 열쇠 동화' } as never,
      ],
      card: 'welcome',
      seal: 'rose',
      gift: 'macaron',
    }) as unknown as Record<string, unknown>;

  function buildData(): GameData {
    let g = addShop(freeVillage(), 'p8', 'hotelier', '하늬');
    g = addShop(g, 'p1', 'baker', '콩이');
    g = addShop(g, 'p9', 'teacher', '초롱');
    const bakerWork = mkWork(g, 'w-baker-a', 'baker', '달콤 도넛 세트', { kind: 'baker', recipe: 'donut' });
    const teacherWork = mkWork(g, 'w-teacher-a', 'teacher', '반짝 열쇠 동화', { kind: 'teacher', hero: 'rabbit', place: 'forest', event: 'key' });
    const hotelierWork = mkWork(g, 'w-hotel-a', 'hotelier', '포근 햇살 스위트', roomPayload());
    return { ...g, works: [bakerWork, teacherWork, hotelierWork] };
  }

  function checkImported(backup: ReturnType<typeof buildBackup>) {
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const iw = imp.works.find((w) => w.jobId === 'hotelier')!;
    const hp = iw.payload as unknown as HotelierWorkPayload;
    const works = hp.placements.filter((p) => p.kind === 'work');
    expect(works).toHaveLength(2);
    // 원래 작품 ID(w-baker-a / w-teacher-a)는 새 ID로 바뀌었고, 새 ID가 같은 직업의 실제 작품을 가리킨다
    for (const pl of works) {
      expect(pl.workId).not.toBe('w-baker-a');
      expect(pl.workId).not.toBe('w-teacher-a');
      const target = imp.works.find((w) => w.id === pl.workId);
      expect(target, `placement ${pl.spot} → ${pl.workId}`).toBeTruthy();
      expect(pl.workJob).toBe(target!.jobId);
      expect(pl.workJob).toBe(pl.spot === 'wall' ? 'baker' : 'teacher');
    }
    expect(hotelierWorkCount(hp)).toBe(2);
    expect(checkInvariants(imp)).toEqual([]);
  }

  it('일반 백업을 다른 슬롯으로 불러와도 진열 작품의 workId·workJob이 새 작품으로 이어진다', () => {
    const g = buildData();
    const backup = buildBackup(g, 7100);
    // 백업 안에서 호텔리어 진열은 아직 옛 ID를 들고 있다
    const before = (backup.data.works.find((w) => w.jobId === 'hotelier')!.payload as unknown as HotelierWorkPayload).placements.filter((p) => p.kind === 'work');
    expect(before.map((p) => p.workId).sort()).toEqual(['w-baker-a', 'w-teacher-a']);
    checkImported(backup);
  });

  it('가벼운(compact) 백업에서도 진열 작품 workId·workJob이 새 작품으로 이어진다', () => {
    const g = buildData();
    const compact = buildCompactBackup(g, 7300);
    const cw = compact.data.works.find((w) => w.jobId === 'hotelier')!;
    expect((cw.payload as unknown as HotelierWorkPayload).placements.length).toBe(4);
    checkImported(compact);
  });
});

describe('라운드13 ② 꽃집 — "버터빛 튤립"은 같은 줄기에서 꽃종과 색이 함께 맞아야 한다', () => {
  const mk = (stems: Array<{ flower: 'tulip' | 'rose'; tint: 'butter' | 'pink' | 'cream'; slot: number }>) =>
    buildFloristPayload({
      vessel: 'vase',
      vesselColor: 'cream',
      stems: stems.map((s) => ({ ...s, bloom: 3 as const })),
      leaves: [],
      ribbon: 'cream',
      card: 'none',
    });

  const tintButter = FIRST_FLORIST_ORDER.conditions.find((c) => c.key === 'tint:butter')!;
  const flowerTulip = FIRST_FLORIST_ORDER.conditions.find((c) => c.key === 'flower:tulip')!;

  it('첫 주문의 버터빛 조건에는 튤립 조건(matchFlower)이 붙어 있다', () => {
    expect(tintButter.matchFlower).toBe('tulip');
    expect(tintButter.label).toContain('버터빛 튤립');
  });

  it('튤립 1송이 + 다른 꽃 버터빛 1송이는 통과하지 못한다(같은 줄기 2송이 필요)', () => {
    const p = mk([
      { flower: 'tulip', tint: 'butter', slot: 1 },
      { flower: 'rose', tint: 'butter', slot: 3 },
    ]);
    expect(evaluateFloristConditionV2(tintButter, p)).toBe(false);
    expect(evaluateFloristConditionV2(flowerTulip, p)).toBe(false);
  });

  it('버터빛 튤립 2송이는 통과한다', () => {
    const p = mk([
      { flower: 'tulip', tint: 'butter', slot: 1 },
      { flower: 'tulip', tint: 'butter', slot: 3 },
    ]);
    expect(evaluateFloristConditionV2(tintButter, p)).toBe(true);
    expect(evaluateFloristConditionV2(flowerTulip, p)).toBe(true);
  });

  it("단순 '버터빛 꽃' 주문(matchFlower 없음)은 꽃종과 무관하게 버터빛 줄기 수로 센다", () => {
    const generic: MissionCondition = { key: 'tint:butter', label: '버터빛 꽃 2송이', icon: '💛', value: 2, hint: '' };
    const p = mk([
      { flower: 'tulip', tint: 'butter', slot: 1 },
      { flower: 'rose', tint: 'butter', slot: 3 },
    ]);
    expect(evaluateFloristConditionV2(generic, p)).toBe(true);
    // 주문 풀에는 꽃종 없는 일반 '버터빛' 색 조건이 남아 있다
    const poolGeneric = FLORIST_ORDER_POOL.flatMap((o) => o.conditions).filter((c) => c.key === 'tint:butter' && !c.matchFlower);
    expect(poolGeneric.length).toBeGreaterThan(0);
  });
});

describe('라운드13 ③ 별지기 — constellation 조건은 실제 진행(선명도·별자리 선)을 검사한다', () => {
  const cond = FIRST_STARGAZER_ORDER.conditions.find((c) => c.key === 'constellation')!;
  const rabbit = STARGAZER_CONSTELLATION_BY_ID.rabbit;
  const allEdges = rabbit.edges.map((_, i) => i);
  const payload = (over: Partial<StargazerWorkPayload>): StargazerWorkPayload =>
    ({ kind: 'stargazer', tone: 'violet', constellation: 'rabbit', focus: 1, clarity: 1, edges: allEdges, vessel: 'jar', bead: 'gold', ribbon: 'pink', charm: 'none', ...over }) as StargazerWorkPayload;

  it('초점·선명도 0%면 별자리 ID만 같아도 통과하지 못한다', () => {
    expect(cond.key).toBe('constellation');
    expect(evaluateStargazerCondition(cond, payload({ clarity: 0, edges: [] }))).toBe(false);
    expect(evaluateStargazerCondition(cond, payload({ clarity: 0, edges: allEdges }))).toBe(false);
  });

  it('선명도 100%여도 별자리 선을 다 잇지 않으면 통과하지 못한다', () => {
    expect(evaluateStargazerCondition(cond, payload({ clarity: 1, edges: allEdges.slice(0, -1) }))).toBe(false);
    expect(evaluateStargazerCondition(cond, payload({ clarity: 0.999, edges: allEdges }))).toBe(true);
  });

  it('다른 별자리로 바뀌면 실패하고, 초점이 다시 흐려져도 실패한다', () => {
    expect(evaluateStargazerCondition(cond, payload({ constellation: 'bear', clarity: 1, edges: allEdges }))).toBe(false);
    expect(evaluateStargazerCondition(cond, payload({ clarity: 0.5, edges: allEdges }))).toBe(false);
  });

  it('별 잇기 힌트는 아직 이으면 되는 이웃 별을 주고, 다 이으면 null이다', () => {
    expect(isConstellationComplete(rabbit, allEdges)).toBe(true);
    expect(stargazerHintNeighbor(rabbit, allEdges, 0)).toBeNull();
    // 0번 별은 2번 별과만 이어진다 (edge 0 = [0,2], edge 1 = [1,2])
    expect(stargazerHintNeighbor(rabbit, [], 0)).toBe(2);
    expect(stargazerHintNeighbor(rabbit, [], 1)).toBe(2);
    // 0-2·1-2 를 이미 이었으면 0번 별에 남은 선은 없고, 2번 별은 3번 별로 이어야 한다
    expect(stargazerHintNeighbor(rabbit, [0, 1], 0)).toBeNull();
    expect(stargazerHintNeighbor(rabbit, [0, 1], 2)).toBe(3);
  });
});
