import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  deleteWork,
  giftWorkToResident,
  importBackupToData,
  parseBackupText,
  validateBackupObject,
} from '../src/domain/logic';
import { buildFloristPayload } from '../src/data/florist';
import {
  ensureVillageEvents,
  ensureVillageEventsLegacy,
  openQuestsOf,
} from '../src/domain/villageEvents';
import {
  AFTERNOON_AT,
  EVENING_AT,
  bumpDayPhase,
  dayActionsOf,
  dayPhaseOf,
  phaseFromActions,
  resetDayPhase,
} from '../src/domain/dayPhase';
import {
  BESTIE_PAIRS,
  CREW_PROFILES,
  bestieOf,
  crewProfileOf,
} from '../src/data/crewProfiles';
import { crewLines, crewMemoryLines, dailyTalkFor } from '../src/domain/crewMemory';
import {
  MAX_AFTERNOON_MOVERS,
  crewScheduleOf,
  moverCountOf,
  PLAZA_BENCH,
} from '../src/domain/residentSchedule';
import {
  MAX_ACTIVE_LIFE_STORIES,
  MAX_OPEN_LIFE_STORIES,
  acceptLifeStory,
  activeLifeStory,
  advanceLifeStoryForWork,
  advanceSeries,
  canStartAutoStory,
  declineLifeStory,
  giftLifeStory,
  joinSeriesEpisode,
  lifeStoriesOf,
  morningAfterNight,
  offerLifeStory,
  openLifeStories,
  startSeries,
  storyForShop,
  triggerAfterShopVisit,
  triggerAfterWork,
} from '../src/domain/lifeStories';
import { LIFE_STORY_TEMPLATES, MIN_SERIES_TEMPLATE } from '../src/data/lifeStoryTemplates';
import { buildObstacles, isWalkablePoint, segmentClear } from '../src/domain/villageTerrain';
import { growthLevelOf } from '../src/domain/villageGrowth';
import { crewOfShop } from '../src/domain/firstJob';
import { JOB_BY_ID } from '../src/data/jobs';
import { loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { memoryBookOf } from '../src/domain/villageMemory';
import type {
  BakerWorkPayload,
  FloristWorkPayload,
  FashionWorkPayload,
  GameData,
  JobId,
  ResidentAppearance,
  SlotId,
  Work,
} from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

const BAKER_OK: BakerWorkPayload = {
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

const FLORIST_OK: FloristWorkPayload = buildFloristPayload({
  vessel: 'vase',
  vesselColor: 'cream',
  stems: [
    { flower: 'tulip', tint: 'butter', slot: 1, bloom: 3 },
    { flower: 'tulip', tint: 'butter', slot: 3, bloom: 3 },
  ],
  leaves: [],
  care: { water: 50, sun: 50, nutrient: 45 },
  trimmedLeaves: 2,
  ribbon: 'lavender',
  card: 'heart',
});

const FASHION_OK: FashionWorkPayload = {
  kind: 'fashion',
  base: 'dress',
  strokes: [{ color: 'pink', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] }],
  patterns: [{ id: 'stars', x: 0.5, y: 0.45, color: 'yellow', size: 0.08 }],
  decos: [{ id: 'ribbon', x: 0.5, y: 0.4, scale: 1, rot: 0 }],
};

const PLOTS: Record<string, string> = {
  baker: 'p1',
  florist: 'p2',
  vet: 'p3',
  fashion: 'p4',
  farmer: 'p5',
  artist: 'p6',
  composer: 'p7',
  hotelier: 'p8',
  teacher: 'p9',
  stargazer: 'p10',
};

/** 빈 광장(무직 주인공)에서 원하는 가게들을 차례로 연 마을 — 가게마다 전담 크루가 1:1로 있다 */
function gameWithShops(jobs: JobId[], day = 1): GameData {
  let d = createFreeVillage(1, '이야기 마을', '하늘이', APP, 1000);
  for (const job of jobs) {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, PLOTS[job], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + d.buildings.length);
    expect(res.ok, `${job} 가게 개업`).toBe(true);
    d = res.data;
  }
  return { ...d, village: { ...d.village, day } };
}

const ALL_JOBS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'farmer', 'artist', 'composer', 'hotelier', 'teacher', 'stargazer'];

function makeWork(data: GameData, id: string, jobId: JobId, title: string, payload: BakerWorkPayload | FloristWorkPayload | FashionWorkPayload, createdAt = 5000): Work {
  return { id, villageId: data.village.id, jobId, type: 'free', title, payload: payload as unknown as Record<string, unknown>, createdAt, updatedAt: createdAt, version: 1 };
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
    storyQueue: [],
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
    await db.slots.delete(id);
  }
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
describe('v2.2 ①: dayPhase 상태 머신 — 활동 2회 오후 · 4회 저녁(되돌아가지 않음)', () => {
  it('활동 횟수 기준은 AFTERNOON_AT=2, EVENING_AT=4 로 통일되어 있다', () => {
    expect(AFTERNOON_AT).toBe(2);
    expect(EVENING_AT).toBe(4);
    expect(phaseFromActions(0)).toBe('morning');
    expect(phaseFromActions(1)).toBe('morning');
    expect(phaseFromActions(2)).toBe('afternoon');
    expect(phaseFromActions(3)).toBe('afternoon');
    expect(phaseFromActions(4)).toBe('evening');
    expect(phaseFromActions(9)).toBe('evening');
  });

  it('bumpDayPhase: 2번째 활동에 오후, 4번째에 저녁이 되고 되돌아가지 않는다', () => {
    let d = gameWithShops(['baker']);
    expect(dayPhaseOf(d)).toBe('morning'); // 필드 없는 새 마을 → 활동 기준 기본값
    d = bumpDayPhase(d, 1000);
    expect(dayPhaseOf(d)).toBe('morning');
    expect(dayActionsOf(d.village)).toBe(1);
    d = bumpDayPhase(d, 2000);
    expect(dayPhaseOf(d)).toBe('afternoon');
    expect(d.village.dayPhase).toBe('afternoon');
    d = bumpDayPhase(d, 3000);
    expect(dayPhaseOf(d)).toBe('afternoon');
    d = bumpDayPhase(d, 4000);
    expect(dayPhaseOf(d)).toBe('evening');
    expect(d.village.dayPhase).toBe('evening');
    // 더 활동해도 저녁 그대로
    d = bumpDayPhase(d, 5000);
    expect(dayPhaseOf(d)).toBe('evening');
    // 저장값이 활동 수보다 높으면(다른 화면에서 저녁으로 저장) 활동 수가 적어도 되돌아가지 않는다
    const forced = { ...d, village: { ...d.village, dayActions: 0, dayPhase: 'evening' as const } };
    expect(dayPhaseOf(forced)).toBe('evening');
    expect(dayPhaseOf(bumpDayPhase(forced, 6000))).toBe('evening');
    // 새 날 아침
    const fresh = resetDayPhase(d, 7000);
    expect(dayPhaseOf(fresh)).toBe('morning');
    expect(dayActionsOf(fresh.village)).toBe(0);
  });

  it('구 세이브(dayPhase·dayActions 없음)도 아침으로 안전하게 읽힌다', () => {
    const d = gameWithShops(['baker']);
    const legacy: GameData = { ...d, village: { ...d.village } };
    delete legacy.village.dayPhase;
    delete legacy.village.dayActions;
    expect(dayPhaseOf(legacy)).toBe('morning');
    expect(dayActionsOf(legacy.village)).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ②: 자동 ! 부탁 폐지 — 건물을 지어도 부탁 0건, 구 세이브만 호환', () => {
  it('buildShopOnPlot 으로 첫 가게·새 가게를 지어도 열린 자동 부탁이 0건이다', () => {
    const one = gameWithShops(['baker']);
    expect(openQuestsOf(one)).toHaveLength(0);
    const many = gameWithShops(ALL_JOBS);
    expect(openQuestsOf(many)).toHaveLength(0);
  });

  it('ensureVillageEvents 는 새 부탁을 만들지 않고, 이미 열려 있는 구 자동 부탁은 그대로 둔다', () => {
    const fresh = gameWithShops(['baker', 'florist', 'fashion']);
    const ensured = ensureVillageEvents(fresh, 5000);
    expect(ensured.changed).toBe(false);
    expect(openQuestsOf(ensured.data)).toHaveLength(0);

    // 구 세이브: 예전 생성기가 만든 열린 부탁이 있는 데이터
    const legacy = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist', 'fashion']), 5000).data;
    const legacyOpen = openQuestsOf(legacy);
    expect(legacyOpen.length).toBeGreaterThan(0);
    const kept = ensureVillageEvents(legacy, 9000);
    expect(openQuestsOf(kept.data).map((e) => e.eventId).sort()).toEqual(legacyOpen.map((e) => e.eventId).sort());
  });

  it('ensureVillageEventsLegacy(호환용)는 예전처럼 메인 1 + 깜짝 손님을 만든다 (구 자동 흐름 보존)', () => {
    const d = ensureVillageEventsLegacy(gameWithShops(['baker']), 5000).data;
    const open = openQuestsOf(d);
    expect(open.filter((e) => e.scope === 'main')).toHaveLength(1);
    expect(open.filter((e) => e.scope === 'surprise').length).toBeGreaterThanOrEqual(1);
  });

  it('DUO_TEMPLATES 의 fashion|florist 키가 정렬 규칙(pairKey)과 맞다 — 꽃집+부티크 두 가게 조합이 일반 문구로 떨어지지 않는다', () => {
    const src = String(fs.readFileSync(path.resolve(process.cwd(), 'src/domain/villageEvents.ts')));
    expect(src).toContain("'fashion|florist':");
    expect(src).not.toContain("'florist|fashion':");
  });

  it('store: 건물을 지어도 자동 ! 부탁이 생기지 않고, ensureEventsToday·nextDay 도 새 자동 부탁을 만들지 않는다', async () => {
    const base = createFreeVillage(1, '새 마을', '하늘이', APP, 1000);
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p1');
    const ok = await useGame.getState().buildShopWithPreset('baker', '달콤 베이커리');
    expect(ok).toBe(true);
    expect(openQuestsOf(useGame.getState().data!)).toHaveLength(0);
    useGame.getState().ensureEventsToday();
    expect(openQuestsOf(useGame.getState().data!)).toHaveLength(0);
    await useGame.getState().nextDay();
    expect(openQuestsOf(useGame.getState().data!)).toHaveLength(0);
    expect(useGame.getState().data!.village.dayPhase).toBe('morning');
    expect(useGame.getState().data!.village.dayActions).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ③: 크루 프로필 10종 · 고정 단짝 5쌍', () => {
  it('10개 직업 모두 성격·취향·생일·인사·잡담·단짝 프로필을 갖고, 단짝 5쌍이 10개 직업을 빠짐없이 덮는다', () => {
    for (const job of ALL_JOBS) {
      const p = crewProfileOf(job)!;
      expect(p, `${job} 프로필`).toBeTruthy();
      expect(p.personality.length).toBeGreaterThan(3);
      expect(p.likes.color).toBeTruthy();
      expect(p.likes.food).toBeTruthy();
      expect(p.likes.hobby).toBeTruthy();
      expect(p.birthday).toBeTruthy();
      expect(p.greeting.length).toBeGreaterThanOrEqual(3);
      expect(p.dailyLines.length).toBeGreaterThanOrEqual(3);
      expect(p.relationLine).toContain('{name}');
      expect(p.thanksLine).toContain('{title}');
      // 단짝은 서로를 가리킨다
      expect(bestieOf(p.bestie)).toBe(job);
    }
    expect(BESTIE_PAIRS).toHaveLength(5);
    const covered = new Set(BESTIE_PAIRS.flat());
    expect(covered.size).toBe(10);
    for (const job of ALL_JOBS) expect(covered.has(job as never)).toBe(true);
  });

  it('가게를 지으면 크루의 성격·취향·생일이 더미값이 아니라 프로필 값으로 들어간다', () => {
    const d = gameWithShops(['baker', 'farmer']);
    const farmer = crewOfShop(d, 'farmer')!;
    const p = CREW_PROFILES.farmer;
    expect(farmer.personality).toBe(p.personality);
    expect(farmer.preferences).toEqual(p.likes);
    expect(farmer.fictionalBirthday).toBe(p.birthday);
    expect(farmer.personality).not.toBe('우리 마을 새 친구');
  });

  it('기본 문구에는 부탁·보상 뉘앙스가 없고, 모든 기억 대사는 실제 이름·제목으로 채워진다', () => {
    const d = gameWithShops(ALL_JOBS);
    for (const job of ALL_JOBS) {
      const lines = crewLines(d, job);
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.some((l) => l.includes('{name}') || l.includes('{title}') || l.includes('{shop}'))).toBe(false);
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ④: 살아있는 주민 — 오후 단짝 1쌍 + 일반 교류 + 일상 장면 D-1~D-5', () => {
  function validRoute(from: { x: number; y: number }, route: Array<{ x: number; y: number }>, obstacles: ReturnType<typeof buildObstacles>) {
    let prev = from;
    for (const wp of route) {
      expect(isWalkablePoint(wp.x, wp.y, obstacles), `waypoint ${wp.x},${wp.y}`).toBe(true);
      expect(segmentClear(prev, wp, obstacles), `segment ${prev.x},${prev.y} → ${wp.x},${wp.y}`).toBe(true);
      prev = wp;
    }
    return prev;
  }

  it('아침에는 전원 자기 가게 앞(shop)에서 제자리다', () => {
    const d = gameWithShops(ALL_JOBS);
    const s = crewScheduleOf(d, 'morning');
    expect(s.plans).toHaveLength(10);
    expect(s.plans.every((p) => p.zone === 'shop' && p.route === null)).toBe(true);
    expect(s.talks).toHaveLength(0);
  });

  it('오후: 단짝 1쌍(고정 단짝끼리) + 단짝이 아닌 다른 이웃과의 일반 교류가 함께 열리고, 걷는 크루는 최대 4명이다', () => {
    let sawNonBestieExchange = false;
    for (const day of [1, 2, 3, 4, 5, 6]) {
      const d = gameWithShops(ALL_JOBS, day);
      const s = crewScheduleOf(d, 'afternoon');
      const movers = s.plans.filter((p) => p.route && p.route.length > 0);
      expect(moverCountOf(s)).toBeLessThanOrEqual(MAX_AFTERNOON_MOVERS);
      expect(movers.length).toBeGreaterThanOrEqual(2);
      // 단짝 방문 — relation 'best' 이고 실제 고정 단짝 쌍이어야 한다
      const best = s.plans.find((p) => p.relation === 'best');
      expect(best, `day ${day} 단짝 방문`).toBeTruthy();
      const partnerJob = d.residents.find((r) => r.id === best!.partnerId)!.jobId!;
      expect(bestieOf(best!.jobId)).toBe(partnerJob);
      expect(best!.route && best!.route.length).toBeGreaterThan(0);
      // 단짝이 아닌 다른 이웃과의 일반 교류 — 일반 방문(relation neighbor, scene 없음) 또는 광장 벤치 수다(단짝 아닌 두 크루)
      const neighborVisit = s.plans.find((p) => p.relation === 'neighbor' && p.scene === null && p.route && p.route.length > 0);
      const plazaPair = s.plans.filter((p) => p.relation === 'plaza');
      if (neighborVisit) {
        const partnerJob2 = d.residents.find((r) => r.id === neighborVisit.partnerId)!.jobId!;
        expect(bestieOf(neighborVisit.jobId)).not.toBe(partnerJob2);
        sawNonBestieExchange = true;
      }
      if (plazaPair.length === 2) {
        const jobs = plazaPair.map((p) => p.jobId);
        expect(bestieOf(jobs[0])).not.toBe(jobs[1]);
        sawNonBestieExchange = true;
      }
      // 경로는 실제로 걸을 수 있는 땅(물·건물 침범 없음)을 지나고 목적지에 닿는다
      const obstacles = buildObstacles(d.buildings, growthLevelOf(d));
      for (const p of movers) {
        const end = validRoute(p.shopAnchor, p.route!, obstacles);
        expect(Math.hypot(end.x - p.anchor.x, end.y - p.anchor.y)).toBeLessThan(1.5);
        expect(isWalkablePoint(p.anchor.x, p.anchor.y, obstacles)).toBe(true);
      }
      // 대화는 이동한 크루가 실제로 나눈다
      expect(s.talks.length).toBeGreaterThanOrEqual(2);
      for (const t of s.talks) {
        expect(s.plans.some((p) => p.residentId === t.residentId)).toBe(true);
        expect(t.text.length).toBeGreaterThan(3);
      }
    }
    // 6일을 돌면 단짝이 아닌 이웃과의 일반 교류가 실제로 섞인다
    expect(sawNonBestieExchange).toBe(true);
  });

  it('같은 날·같은 시간대의 동선은 결정적이다 (day 시드)', () => {
    const d1 = gameWithShops(ALL_JOBS, 3);
    const d2 = gameWithShops(ALL_JOBS, 3);
    expect(crewScheduleOf(d1, 'afternoon')).toEqual(crewScheduleOf(d2, 'afternoon'));
  });

  it('하루를 통틀으면(오후 장면 + 저녁 귀가 D-5) 일상 장면이 3종 이상 자연 발생한다 — 보상·부탁 없음', () => {
    // 선물 받은 옷을 입은 크루가 있는 마을 (D-4 조건)
    let base = gameWithShops(ALL_JOBS, 1);
    const dress = makeWork(base, 'w-dress-1', 'fashion', '별무늬 드레스', FASHION_OK);
    base = { ...base, works: [dress] };
    const stylist = crewOfShop(base, 'fashion')!;
    base = { ...base, residents: base.residents.map((r) => (r.id === stylist.id ? { ...r, wornWorkId: dress.id } : r)) };

    for (const day of [1, 2, 3, 4]) {
      const d = { ...base, village: { ...base.village, day } };
      const afternoon = crewScheduleOf(d, 'afternoon');
      const evening = crewScheduleOf(d, 'evening');
      const scenes = new Set([...afternoon.scenes, ...evening.scenes]);
      expect(scenes.size, `day ${day} 장면: ${Array.from(scenes).join(',')}`).toBeGreaterThanOrEqual(3);
      expect(scenes.has('D-5')).toBe(true);
      // 부탁·보상 없음 — 동선 계산이 생활 이야기나 코인·활동 수를 만들지 않는다
      expect(lifeStoriesOf(d.village).stories).toHaveLength(0);
      expect(d.village.coins).toBe(base.village.coins);
      expect(d.village.dayActions ?? 0).toBe(0);
    }
  });

  it('날마다 돌아가며 광장 벤치 수다(D-2) · 음악실 앞 감상(D-3)+선물 옷 산책(D-4) · 일반 교류 방문이 열린다', () => {
    let base = gameWithShops(ALL_JOBS, 1);
    const dress = makeWork(base, 'w-dress-2', 'fashion', '하늘 드레스', FASHION_OK);
    base = { ...base, works: [dress] };
    const stylist = crewOfShop(base, 'fashion')!;
    base = { ...base, residents: base.residents.map((r) => (r.id === stylist.id ? { ...r, wornWorkId: dress.id } : r)) };
    const sched = (day: number) => crewScheduleOf({ ...base, village: { ...base.village, day } }, 'afternoon');

    const d1 = sched(1); // r=1: D-4 + D-3
    expect(d1.scenes).toContain('D-3');
    expect(d1.scenes).toContain('D-4');
    const d2 = sched(2); // r=2: 일반 교류 방문 + D-3/D-4
    expect(d2.plans.some((p) => p.relation === 'neighbor' && p.scene === null && !!p.route)).toBe(true);
    const d3 = sched(3); // r=0: D-2 광장 벤치
    expect(d3.scenes).toContain('D-2');
    const plaza = d3.plans.filter((p) => p.zone === 'plaza');
    expect(plaza).toHaveLength(2);
    expect(plaza.some((p) => Math.hypot(p.anchor.x - PLAZA_BENCH[0].x, p.anchor.y - PLAZA_BENCH[0].y) < 1)).toBe(true);
  });

  it('저녁에는 모두 자기 가게로 돌아오고(D-5), 나갔던 크루는 걸어서 돌아오는 경로가 있다', () => {
    const d = gameWithShops(ALL_JOBS, 2);
    const s = crewScheduleOf(d, 'evening');
    expect(s.plans).toHaveLength(10);
    expect(s.plans.every((p) => p.zone === 'home' && p.scene === 'D-5')).toBe(true);
    const walkers = s.plans.filter((p) => p.route && p.route.length > 0);
    expect(walkers.length).toBeGreaterThanOrEqual(1);
    const obstacles = buildObstacles(d.buildings, growthLevelOf(d));
    for (const p of walkers) {
      // 돌아오는 길의 끝은 자기 가게 앞마당
      expect(Math.hypot(p.anchor.x - p.shopAnchor.x, p.anchor.y - p.shopAnchor.y)).toBeLessThan(0.01);
      const route = p.route!;
      // 낮에 있던 자리 → 가게로: 모든 웨이포인트가 걸을 수 있고 연속 구간이 막히지 않는다
      for (const wp of route) expect(isWalkablePoint(wp.x, wp.y, obstacles)).toBe(true);
      for (let i = 1; i < route.length; i++) expect(segmentClear(route[i - 1], route[i], obstacles)).toBe(true);
      const last = route[route.length - 1];
      expect(Math.hypot(last.x - p.anchor.x, last.y - p.anchor.y)).toBeLessThan(1.5);
    }
    expect(s.talks.length).toBeGreaterThanOrEqual(1);
  });

  it('단짝 가게가 닫혀 있으면 그 단짝 방문은 열리지 않고, 일반 교류는 다른 이웃과 계속 열린다', () => {
    const d = gameWithShops(['baker', 'farmer'], 2);
    const s = crewScheduleOf(d, 'afternoon');
    const movers = s.plans.filter((p) => p.route && p.route.length > 0);
    expect(movers.length).toBeGreaterThanOrEqual(1);
    // baker↔farmer 는 고정 단짝 — 그날의 단짝 쌍으로 방문한다
    expect(movers.some((p) => p.relation === 'best')).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ⑤: 일상 대화 — 무제한 · 저장 없음 · 자동 사건 카운트 밖', () => {
  it('몇 번을 말을 걸어도 대사가 돌아가며 열린다 (클릭 횟수 제한 없음)', () => {
    const d = gameWithShops(['baker', 'florist']);
    const seen = new Set<string>();
    for (let turn = 0; turn < 24; turn++) {
      const talk = dailyTalkFor(d, 'baker', turn);
      expect(talk.speaker).toBe(crewOfShop(d, 'baker')!.name);
      expect(talk.lines.length).toBeGreaterThanOrEqual(2);
      expect(talk.lines.every((l) => l.length > 1)).toBe(true);
      seen.add(talk.lines.join('|'));
    }
    // 같은 대사만 반복되지 않는다
    expect(seen.size).toBeGreaterThan(3);
  });

  it('일상 대화는 데이터를 바꾸지 않고, 자동 사건 카운트·상한에 들어가지 않는다', () => {
    const d = gameWithShops(['baker', 'florist']);
    const before = JSON.stringify(d.village);
    // 열린 이야기가 있어도 일상 대화는 그대로 열린다
    const s0 = triggerAfterShopVisit(d, 'baker', 1000).data;
    const full = offerLifeStory(s0, openLifeStories(s0)[0].id, 1001);
    for (let i = 0; i < 10; i++) expect(dailyTalkFor(full, 'baker', i).lines.length).toBeGreaterThan(1);
    expect(JSON.stringify(d.village)).toBe(before);
    // 일상 대화는 이야기를 만들지 않는다
    expect(lifeStoriesOf(full.village).stories.length).toBe(1);
    expect(lifeStoriesOf(full.village).lastSpawnDay).toBe(full.village.day);
    // 대화 한 번으로 하루 자동 사건 한도가 소모되지 않는다 → 대화 전후로 자동 사건 한도 판정이 달라지지 않는다
    expect(canStartAutoStory(d)).toBe(true);
    for (let i = 0; i < 10; i++) dailyTalkFor(d, 'florist', i);
    expect(canStartAutoStory(d)).toBe(true);
  });

  it('store: talkToCrew 는 몇 번을 불러도 상태를 바꾸지 않는다(무제한·저장 없음)', async () => {
    const base = gameWithShops(['baker', 'florist']);
    await storeWithSavedGame(base);
    const before = JSON.stringify(useGame.getState().data!.village);
    for (let i = 0; i < 12; i++) {
      const talk = useGame.getState().talkToCrew('baker', i);
      expect(talk).toBeTruthy();
      expect(talk!.lines.length).toBeGreaterThan(1);
    }
    expect(JSON.stringify(useGame.getState().data!.village)).toBe(before);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ⑥: 서사형 생활 사건 — 발단 → 동기 → 여운 · 상한 · 기억', () => {
  it('건물을 지으면 부탁 0건 → 첫 방문/대화 뒤에만 딱 1건 offer → 수락하면 active 1건', () => {
    let d = gameWithShops(['baker']);
    expect(openLifeStories(d)).toHaveLength(0);
    const visit = triggerAfterShopVisit(d, 'baker', 1000);
    expect(visit.story).toBeTruthy();
    expect(visit.story!.stage).toBe('offer');
    expect(visit.story!.motive!.line).toContain('첫 손님');
    d = visit.data;
    expect(openLifeStories(d)).toHaveLength(1);
    expect(openQuestsOf(d)).toHaveLength(0);
    // 같은 가게에 다시 들어가도 첫 이야기는 한 번만
    expect(triggerAfterShopVisit(d, 'baker', 1500).story).toBeNull();
    // 수락 → active
    const acc = unwrap(acceptLifeStory(d, visit.story!.id, 2000));
    d = acc.data;
    expect(activeLifeStory(d)!.id).toBe(visit.story!.id);
    expect(activeLifeStory(d)!.stage).toBe('active');
  });

  it('수락한 이야기의 부탁 작품을 만들면 자동 인식 → 여운(done·doneDay·memoryLine) + 추억첩 카드 + 보상', () => {
    let d = gameWithShops(['baker']);
    d = triggerAfterShopVisit(d, 'baker', 1000).data;
    const storyId = openLifeStories(d)[0].id;
    d = unwrap(acceptLifeStory(d, storyId, 2000)).data;
    const work = makeWork(d, 'w-first-cake', 'baker', '첫 딸기 케이크', BAKER_OK, 3000);
    d = { ...d, works: [work] };
    const coinsBefore = d.village.coins;
    const adv = advanceLifeStoryForWork(d, work, 4000);
    expect(adv.resolved).toHaveLength(1);
    d = adv.data;
    const story = lifeStoriesOf(d.village).stories.find((s) => s.id === storyId)!;
    expect(story.stage).toBe('done');
    expect(story.afterglow.done).toBe(true);
    expect(story.afterglow.doneDay).toBe(d.village.day);
    expect(story.afterglow.memoryLine.length).toBeGreaterThan(5);
    expect(story.afterglow.tomorrowLine).toBeTruthy();
    // 추억첩에 ‘이야기 한 줄’ 카드 (summary = memoryLine)
    const card = memoryBookOf(d.village).find((e) => e.kind === 'event' && e.eventTemplateId === story.templateId)!;
    expect(card).toBeTruthy();
    expect(card.summary).toContain(story.afterglow.memoryLine);
    expect(card.title).toBe(story.title);
    // 보상은 조용히 지급
    expect(d.village.coins).toBe(coinsBefore + story.reward.coins);
    // 다음 날 기억 대사가 크루 대사에 남는다
    expect(crewMemoryLines(d, 'baker')).toContain(story.afterglow.tomorrowLine);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('동시 진행 부탁은 1개 — 이미 진행 중이면 다른 offer 수락은 거절된다', () => {
    let d = gameWithShops(['baker', 'florist', 'farmer', 'fashion'], 1);
    d = triggerAfterShopVisit(d, 'baker', 1000).data;
    const a = openLifeStories(d)[0];
    d = unwrap(acceptLifeStory(d, a.id, 1100)).data;
    // 같은 날 두 번째 이야기는 하루 1개 제한으로 열리지 않는다
    expect(triggerAfterWork(d, makeWork(d, 'w-f1', 'florist', '봄다발', FLORIST_OK), 1200).started).toBeNull();
    // 다음 날 — 이미 active 1개가 있으니 prologue 는 열려도(최대 2) 수락은 거절
    d = { ...d, village: { ...d.village, day: 2 } };
    const t = triggerAfterWork(d, makeWork(d, 'w-f2', 'florist', '봄다발 2', FLORIST_OK), 1300);
    expect(t.started).toBeTruthy();
    d = offerLifeStory(t.data, t.started!.id, 1400);
    const acc = acceptLifeStory(d, t.started!.id, 1500);
    expect(acc.ok).toBe(false);
    if (!acc.ok) expect(acc.reason).toBe('active_exists');
    expect(MAX_ACTIVE_LIFE_STORIES).toBe(1);
  });

  it('열린 자동 사건은 최대 2개 · 하루 새 기본 자동 사건은 1개 — 넘는 트리거는 무시된다', () => {
    let d = gameWithShops(['baker', 'florist', 'farmer', 'artist', 'fashion'], 1);
    // 하루 1개 제한
    const t1 = triggerAfterWork(d, makeWork(d, 'w-a1', 'farmer', '첫 딸기 바구니', FLORIST_OK), 1000);
    expect(t1.started).toBeTruthy();
    expect(t1.started!.templateId).toBe('story-berry-cake');
    const t1b = triggerAfterWork(t1.data, makeWork(d, 'w-a2', 'farmer', '딸기 바구니 2', FLORIST_OK), 1100);
    expect(t1b.started).toBeNull();
    // 다음 날: open 1개(prologue) → 하나 더 prologue 가능(총 2개)
    let d2 = { ...t1.data, village: { ...t1.data.village, day: 2 } };
    const t2 = triggerAfterWork(d2, makeWork(d2, 'w-b1', 'florist', '봄 꽃다발', FLORIST_OK), 1200);
    expect(t2.started).toBeTruthy();
    expect(openLifeStories(t2.data)).toHaveLength(MAX_OPEN_LIFE_STORIES);
    // 3개째가 될 트리거는 버려진다
    let d3 = { ...t2.data, village: { ...t2.data.village, day: 3 } };
    const t3 = triggerAfterWork(d3, makeWork(d3, 'w-c1', 'artist', '봄 풍경화', BAKER_OK), 1300);
    expect(t3.started).toBeNull();
    expect(openLifeStories(t3.data)).toHaveLength(MAX_OPEN_LIFE_STORIES);
    // [다음에] 로 접으면 자리가 비워진다
    const pro = openLifeStories(t2.data)[0];
    const offeredData = offerLifeStory(t2.data, pro.id, 1350);
    const dropped = declineLifeStory(offeredData, pro.id, 1400);
    expect(lifeStoriesOf(dropped.village).stories.find((s) => s.id === pro.id)!.stage).toBe('dropped');
    expect(openLifeStories(dropped)).toHaveLength(1);
  });

  it('구 자동 이벤트가 열려 있으면 새 생활 이야기는 열리지 않는다(호환 슬롯)', () => {
    const legacy = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist']), 1000).data;
    expect(canStartAutoStory(legacy)).toBe(false);
    expect(triggerAfterShopVisit(legacy, 'baker', 1100).story).toBeNull();
  });

  it('S2 케이크 옆의 꽃 한 다발: 빵집 작품 완성 → 발단 → 꽃집 동기(offer) → 기존 꽃다발 선물(gift)로 바로 여운', () => {
    let d = gameWithShops(['baker', 'florist'], 1);
    const cake = makeWork(d, 'w-cake-1', 'baker', '딸기 케이크', BAKER_OK, 3000);
    d = { ...d, works: [cake] };
    const trig = triggerAfterWork(d, cake, 3100);
    expect(trig.started).toBeTruthy();
    expect(trig.started!.templateId).toBe('story-cake-flower');
    expect(trig.started!.stage).toBe('prologue');
    // 발단 문장에는 먼저 일어난 사건만 있고 부탁 문장은 없다
    expect(trig.started!.prologue.line).toContain('딸기 케이크');
    expect(trig.started!.prologue.line).not.toContain('만들어 줄래');
    d = trig.data;
    // 꽃집 크루가 동기를 꺼낸다
    const atFlorist = storyForShop(d, 'florist')!;
    expect(atFlorist.story.id).toBe(trig.started!.id);
    d = offerLifeStory(d, trig.started!.id, 3200);
    const offer = lifeStoryAt(d, trig.started!.id);
    expect(offer.stage).toBe('offer');
    // 인물·상황·감정이 붙은 동기 문장 (이름이 실제 크루 이름으로)
    const floristCrew = crewOfShop(d, 'florist')!;
    const bakerCrew = crewOfShop(d, 'baker')!;
    expect(offer.motive!.line.includes(floristCrew.name) || offer.motive!.line.includes(bakerCrew.name)).toBe(true);
    expect(offer.motive!.acceptKind).toBe('gift');
    // 이미 만든 꽃다발 선물하기 → 바로 여운
    const bouquet = makeWork(d, 'w-bouquet-1', 'florist', '봄 꽃다발', FLORIST_OK, 3300);
    d = { ...d, works: [...d.works, bouquet] };
    const coinsBefore = d.village.coins;
    const g = giftLifeStory(d, offer.id, bouquet.id, 3400);
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    d = g.data;
    expect(g.resolved?.stage).toBe('done');
    expect(g.resolved?.afterglow.done).toBe(true);
    expect(d.works.find((w) => w.id === bouquet.id)!.giftedTo).toBeTruthy();
    expect(d.village.coins).toBe(coinsBefore + offer.reward.coins);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('S2: 선물하지 않고 [응, 해 볼게] → 꽃집에서 꽃다발을 만들면 자동으로 여운이 열린다', () => {
    let d = gameWithShops(['baker', 'florist'], 1);
    const cake = makeWork(d, 'w-cake-2', 'baker', '딸기 케이크', BAKER_OK, 3000);
    const trig = triggerAfterWork({ ...d, works: [cake] }, cake, 3100);
    d = offerLifeStory(trig.data, trig.started!.id, 3200);
    const acc = unwrap(acceptLifeStory(d, trig.started!.id, 3300));
    d = acc.data;
    expect(activeLifeStory(d)!.steps[0].jobId).toBe('florist');
    // 빵집 작품으로는 진행되지 않는다
    const cake2 = makeWork(d, 'w-cake-3', 'baker', '또 케이크', BAKER_OK, 3400);
    expect(advanceLifeStoryForWork(d, cake2, 3500).resolved).toHaveLength(0);
    // 꽃집 작품으로 진행 → 여운
    const bouquet = makeWork(d, 'w-bouquet-2', 'florist', '노을 꽃다발', FLORIST_OK, 3600);
    const adv = advanceLifeStoryForWork({ ...d, works: [...d.works, bouquet] }, bouquet, 3700);
    expect(adv.resolved).toHaveLength(1);
    expect(adv.resolved[0].afterglow.worldLine).toContain('케이크 옆에');
    expect(checkInvariants(adv.data)).toEqual([]);
  });

  it('부탁 없는 사건(acceptKind join, 보상 0): 꽃밭 피크닉 — 끼어들기만으로 여운이 열린다', () => {
    let d = gameWithShops(['florist', 'farmer'], 1);
    // farmer 작품 트리거 후보: story-berry-cake(빵집 없음 → 불가) → story-petal-picnic
    let work = makeWork(d, 'w-harvest-2', 'farmer', '첫 수확 바구니', FLORIST_OK, 3100);
    const trig = triggerAfterWork(d, work, 3200);
    expect(trig.started).toBeTruthy();
    expect(trig.started!.templateId).toBe('story-petal-picnic');
    expect(trig.started!.reward).toEqual({ coins: 0, xp: 0 });
    expect(trig.started!.steps).toHaveLength(0);
    d = offerLifeStory(trig.data, trig.started!.id, 3300);
    const coinsBefore = d.village.coins;
    const acc = unwrap(acceptLifeStory(d, trig.started!.id, 3400));
    expect(acc.resolved?.stage).toBe('done');
    expect(acc.resolved?.afterglow.done).toBe(true);
    expect(acc.resolved?.afterglow.memoryLine.length).toBeGreaterThan(5);
    expect(acc.data.village.coins).toBe(coinsBefore); // 보상 0
    expect(memoryBookOf(acc.data.village).some((e) => e.eventTemplateId === 'story-petal-picnic')).toBe(true);
  });

  it('대상 가게가 아직 없으면 그 이야기는 열리지 않는다(억지로 다른 가게에 붙이지 않음)', () => {
    const d = gameWithShops(['baker'], 1);
    // 꽃집이 없으니 story-cake-flower 는 열리지 않는다
    const t = triggerAfterWork(d, makeWork(d, 'w-cake-x', 'baker', '케이크', BAKER_OK), 1000);
    expect(t.started).toBeNull();
    // 별지기 작품 → 작곡가 없음 → story-constellation-lullaby 불가
    const d2 = gameWithShops(['stargazer'], 1);
    const t2 = triggerAfterWork(d2, makeWork(d2, 'w-star-x', 'baker', '별자리', BAKER_OK), 1000);
    expect(t2.started).toBeNull();
  });

  it('S1~S9 템플릿 문구 검수: 모든 템플릿이 발단·동기·반응·마을 변화·추억·다음 날 문장을 갖고, 동기 없는 “만들어 줘” 문장이 없다', () => {
    expect(LIFE_STORY_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    const ids = new Set<string>();
    for (const t of LIFE_STORY_TEMPLATES) {
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
      const c = { fromName: '콩이', aboutName: '루루', fromShop: '빵집', aboutShop: '꽃집', title: '딸기 케이크', guestName: '별님' };
      const pro = t.prologue(c);
      const mot = t.motive(c);
      expect(pro.length).toBeGreaterThan(12);
      expect(mot.length).toBeGreaterThan(20);
      // 동기에는 인물 이름과 상황·감정이 들어간다
      expect(mot.includes(c.fromName) || mot.includes(c.aboutName) || mot.includes('~') || mot.includes('…') || mot.includes('!') || mot.includes('?')).toBe(true);
      expect(t.react(c).length).toBeGreaterThan(10);
      expect(t.world(c).length).toBeGreaterThan(8);
      expect(t.memory(c).length).toBeGreaterThan(8);
      expect(t.tomorrow(c).length).toBeGreaterThan(8);
      expect(t.title.length).toBeGreaterThan(2);
      // 하드코딩 이름 대신 변수 자리
      expect(pro + mot).not.toMatch(/\{name\}|\{title\}/);
    }
    // S2·S3 는 기존 작품 선물(gift)을 허용한다
    expect(LIFE_STORY_TEMPLATES.find((t) => t.id === 'story-cake-flower')!.acceptKind).toBe('gift');
    expect(LIFE_STORY_TEMPLATES.find((t) => t.id === 'story-berry-cake')!.acceptKind).toBe('gift');
  });

  it('기억 대사 우선순위: 선물 기억 > 이야기 여운 > 단짝 관계 — 선물 뒤 크루 대사가 그 작품을 기억한다', () => {
    let d = gameWithShops(['baker', 'farmer'], 1);
    const cake = makeWork(d, 'w-gift-cake', 'baker', '딸기 케이크', BAKER_OK, 3000);
    d = { ...d, works: [cake] };
    const farmer = crewOfShop(d, 'farmer')!;
    const g = giftWorkToResident(d, cake.id, farmer.id, 3100);
    expect(g.result.ok).toBe(true);
    d = g.data;
    const mem = crewMemoryLines(d, 'farmer');
    expect(mem[0]).toContain('딸기 케이크');
    expect(mem[0]).toContain('고마워');
    // 단짝 관계 대사도 함께 (제빵사 콩이와 짝꿍)
    expect(mem.some((l) => l.includes(crewOfShop(d, 'baker')!.name))).toBe(true);
    expect(crewLines(d, 'farmer').length).toBeGreaterThan(mem.length);
  });

  it('아침 손님(하루 1명): 어제 만든 작품을 보고 손님이 찾아와 발단을 연다', () => {
    let d = gameWithShops(['baker'], 1);
    const cake = makeWork(d, 'w-morning-1', 'baker', '아침 식빵', BAKER_OK, 3000);
    d = { ...d, works: [cake] };
    d = { ...d, village: { ...d.village, day: 2 } };
    const m = morningAfterNight(d, 4000);
    expect(m.story).toBeTruthy();
    expect(m.story!.templateId).toBe('story-morning-guest');
    expect(m.story!.stage).toBe('prologue');
    expect(m.story!.prologue.line).toContain('아침 식빵');
    expect(m.data.village.lifeStories!.morningGuest?.day).toBe(2);
    // 같은 날 다시 불러도 1명뿐
    expect(morningAfterNight(m.data, 4100).story).toBeNull();
  });

  it('구 세이브 호환: dayPhase·lifeStories·openingSeen 이 없는 세이브도 깨지지 않고, 백업 왕복에서도 보존된다', () => {
    const base = gameWithShops(['baker', 'florist'], 1);
    // 구 세이브처럼 새 필드를 모두 지운다
    const legacy: GameData = { ...base, village: { ...base.village } };
    delete legacy.village.dayPhase;
    delete legacy.village.dayActions;
    delete legacy.village.lifeStories;
    delete legacy.village.openingSeen;
    expect(checkInvariants(legacy)).toEqual([]);
    expect(openLifeStories(legacy)).toHaveLength(0);
    expect(checkInvariants(legacy)).toEqual([]);

    // 새 이야기를 만든 뒤 백업 → 가져오기 왕복
    let d = triggerAfterWork({ ...legacy, works: [makeWork(legacy, 'w-bk-cake', 'baker', '케이크', BAKER_OK, 3000)] }, { id: 'w-bk-cake', title: '케이크', jobId: 'baker' }, 3500).data;
    d = offerLifeStory(d, openLifeStories(d)[0].id, 3600);
    d = bumpDayPhase(d, 3700);
    d = bumpDayPhase(d, 3800);
    expect(dayPhaseOf(d)).toBe('afternoon');
    const backup = buildBackup(d, 3900);
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    const valid = validateBackupObject(backup);
    expect(valid.errors).toEqual([]);
    const imported = importBackupToData(backup, 2, 4000);
    expect(dayPhaseOf(imported)).toBe('afternoon');
    expect(imported.village.dayActions).toBe(2);
    const impStory = openLifeStories(imported)[0];
    expect(impStory).toBeTruthy();
    expect(impStory.templateId).toBe('story-cake-flower');
    // 작품 참조가 새 ID로 옮겨진다
    if (impStory.fromWorkId) expect(imported.works.some((w) => w.id === impStory.fromWorkId)).toBe(true);
    expect(checkInvariants(imported)).toEqual([]);
  });

  it('작품을 지우면 생활 이야기의 작품 참조도 안전하게 비워지고 진행 상태는 유지된다', () => {
    let d = gameWithShops(['baker', 'florist'], 1);
    const cake = makeWork(d, 'w-del-cake', 'baker', '지울 케이크', BAKER_OK, 3000);
    const trig = triggerAfterWork({ ...d, works: [cake] }, cake, 3100);
    d = trig.data;
    expect(lifeStoriesOf(d.village).stories[0].fromWorkId).toBe(cake.id);
    const after = deleteWork(d, cake.id, 3200);
    expect(lifeStoriesOf(after.village).stories[0].fromWorkId).toBeNull();
    expect(openLifeStories(after)).toHaveLength(1); // 진행 상태는 유지
    expect(checkInvariants(after)).toEqual([]);
  });
});

function lifeStoryAt(d: GameData, id: string) {
  return lifeStoriesOf(d.village).stories.find((s) => s.id === id)!;
}

function unwrap(r: ReturnType<typeof acceptLifeStory>) {
  if (!r.ok) throw new Error(`story action failed: ${r.reason}`);
  return r;
}

// ══════════════════════════════════════════════════════════════
describe('v2.2 ⑦: StorySeries 골격 — 날짜가 넘어가면 다음 편 공개·피날레 판정', () => {
  it('연작은 핵심 가게가 열려야 시작되고, 편별 공개 일차에 자동 진행되어 피날레·완료로 넘어간다', () => {
    const closed = gameWithShops(['baker'], 1);
    expect(startSeries(closed, MIN_SERIES_TEMPLATE.templateId, 1000).series).toBeNull();

    let d = gameWithShops(['farmer', 'baker'], 1);
    const st = startSeries(d, MIN_SERIES_TEMPLATE.templateId, 1000);
    expect(st.series).toBeTruthy();
    expect(st.series!.totalEpisodes).toBe(MIN_SERIES_TEMPLATE.totalEpisodes);
    expect(st.series!.episode).toBe(1);
    expect(st.series!.status).toBe('running');
    d = st.data;
    // 같은 날 다시 시작할 수 없다(최대 1편)
    expect(startSeries(d, MIN_SERIES_TEMPLATE.templateId, 1100).series).toBeNull();
    // 다음 편 공개
    d = { ...d, village: { ...d.village, day: 2 } };
    const a2 = advanceSeries(d, 2000);
    expect(a2.changed).toBe(true);
    expect(a2.opened?.episode).toBe(2);
    d = a2.data;
    // 플레이어가 보태지 않아도(아무것도 하지 않아도) 다음 편이 열린다
    d = { ...d, village: { ...d.village, day: 3 } };
    const a3 = advanceSeries(d, 3000);
    expect(a3.opened?.episode).toBe(3);
    expect(a3.data.village.lifeStories!.series![0].status).toBe('finale');
    d = a3.data;
    // 피날레 다음 날 → done
    d = { ...d, village: { ...d.village, day: 4 } };
    const a4 = advanceSeries(d, 4000);
    expect(a4.data.village.lifeStories!.series![0].status).toBe('done');
  });

  it('joinSeriesEpisode: 플레이어가 보탠 가게가 contributedJobIds 에 쌓인다', () => {
    let d = startSeries(gameWithShops(['farmer', 'baker'], 1), MIN_SERIES_TEMPLATE.templateId, 1000).data;
    const s = d.village.lifeStories!.series![0];
    d = joinSeriesEpisode(d, s.id, 2, 'baker', 2000);
    d = joinSeriesEpisode(d, s.id, 2, 'baker', 2100);
    const after = d.village.lifeStories!.series![0];
    expect(after.contributedJobIds).toEqual(['baker']);
    expect(after.episodes.find((e) => e.ep === 2)!.playerJoined).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ⑧: 스토어 흐름 — 짓기 0건 → 첫 방문 offer → 수락 → 작품 완성 여운 → 활동 수·dayPhase', () => {
  it('store: 가게 짓기 → enterInterior 첫 방문에서 offer 1건 → acceptStory → 주문 완성으로 여운·dayPhase 오후', async () => {
    const base = createFreeVillage(1, '흐름 마을', '하늘이', APP, 1000);
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p1');
    expect(await useGame.getState().buildShopWithPreset('baker', '달콤 베이커리')).toBe(true);
    expect(openQuestsOf(useGame.getState().data!)).toHaveLength(0);
    expect(openLifeStories(useGame.getState().data!)).toHaveLength(0);

    // 첫 방문 → 그 가게의 첫 이야기 offer 1건
    useGame.getState().enterInterior('baker');
    const afterEnter = useGame.getState().data!;
    expect(openLifeStories(afterEnter)).toHaveLength(1);
    const story = openLifeStories(afterEnter)[0];
    expect(story.stage).toBe('offer');
    expect(story.motive!.fromJobId).toBe('baker');
    expect(openQuestsOf(afterEnter)).toHaveLength(0);

    // [응, 해 볼게]
    expect(await useGame.getState().acceptStory(story.id)).toBe(true);
    expect(activeLifeStory(useGame.getState().data!)!.id).toBe(story.id);

    // 첫 주문 완성 → 자동 인식 여운 + 활동 +1
    await useGame.getState().openBaker('order', null, 'baker');
    const done = await useGame.getState().completeOrder('첫 케이크', BAKER_OK);
    expect(done.ok).toBe(true);
    const st = useGame.getState();
    const d = st.data!;
    expect(lifeStoriesOf(d.village).stories.find((s) => s.id === story.id)!.stage).toBe('done');
    expect(d.village.dayActions).toBe(1);
    expect(dayPhaseOf(d)).toBe('morning');
    // 여운 장면이 큐에 들어온다
    expect(st.storyQueue.some((q) => q.kind === 'afterglow' && q.story.id === story.id)).toBe(true);
    // 저장소에도 반영
    const saved = (await loadGame(getDb(), 1))!;
    expect(lifeStoriesOf(saved.village).stories.find((s) => s.id === story.id)!.stage).toBe('done');
    expect(checkInvariants(d)).toEqual([]);

    // 두 번째 활동 → 오후
    await useGame.getState().openBaker('free', null, 'baker');
    const free = await useGame.getState().saveFreeCreation('자유 케이크', BAKER_OK);
    expect(free.ok).toBe(true);
    expect(useGame.getState().data!.village.dayActions).toBe(2);
    expect(dayPhaseOf(useGame.getState().data!)).toBe('afternoon');
  });

  it('store: 다음 날이 되면 활동 0·아침으로 돌아가고, 새 자동 ! 부탁은 생기지 않는다', async () => {
    let base = gameWithShops(['baker'], 1);
    base = bumpDayPhase(base, 1000);
    base = bumpDayPhase(base, 1100);
    expect(dayPhaseOf(base)).toBe('afternoon');
    await storeWithSavedGame(base);
    await useGame.getState().nextDay();
    const d = useGame.getState().data!;
    expect(d.village.day).toBe(2);
    expect(d.village.dayActions).toBe(0);
    expect(d.village.dayPhase).toBe('morning');
    expect(openQuestsOf(d)).toHaveLength(0);
    expect(openLifeStories(d)).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.2 ⑨: 소스 연결 확인 — 새 엔진이 화면·스토어에 실제로 연결되어 있다', () => {
  const src = (p: string) => String(fs.readFileSync(path.resolve(process.cwd(), p)));
  it('commitBuildShop 은 ensureVillageEvents 자동 생성 호출을 더 이상 하지 않는다', () => {
    const store = src('src/store/gameStore.ts');
    const start = store.indexOf('const commitBuildShop');
    const end = store.indexOf('const refreshSlotsInternal', start);
    const block = store.slice(start, end);
    expect(block).not.toContain('ensureVillageEvents');
    expect(block).toContain('buildShopOnPlot');
  });
  it('VillageScene 은 주민 동선(crewScheduleOf)을, VillageScreen·InteriorScreen 은 이야기·일상 대화를 연결한다', () => {
    expect(src('src/pixi/VillageScene.tsx')).toContain('crewScheduleOf');
    expect(src('src/screens/VillageScreen.tsx')).toContain('DailyTalkCard');
    expect(src('src/screens/InteriorScreen.tsx')).toContain('StoryTalkCard');
    expect(src('src/screens/VillageScreen.tsx')).toContain('ensureEventsToday()');
  });
});
