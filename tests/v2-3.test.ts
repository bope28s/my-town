import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import {
  buildBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  deleteWork,
  importBackupToData,
  parseBackupText,
  validateBackupObject,
} from '../src/domain/logic';
import { JOB_BY_ID } from '../src/data/jobs';
import { VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { PLOT_LAYOUT, PLAZA, PLAZA_WALK, PLAYER_HOME, TOTO_PATH, VILLAGE_BG_TOP, TRACE_PLAZA_SPOTS, TRACE_SHOP_OFFSETS } from '../src/data/npc';
import { STORY_BOARD_SPOT, HOTEL_WELCOME_SPOT, boardSpotOf, hotelWelcomeGuestPos } from '../src/data/storyBoard';
import { GROWTH_SCENERY, growthLevelOf } from '../src/domain/villageGrowth';
import { buildObstacles, isWaterAt, isWalkablePoint, segmentClear, BRIDGE_RECT } from '../src/domain/villageTerrain';
import { composerMelodyPlan } from '../src/audio/composerMelody';
import { emptyComposerPayload } from '../src/data/composer';
import { emptyStargazerPayload, STARGAZER_CONSTELLATION_BY_ID } from '../src/data/stargazer';
import { emptyTeacherPayload } from '../src/data/teacher';
import { emptyHotelierPayload } from '../src/data/hotelier';
import { sanitizeFloristPayload } from '../src/data/florist';
import { emptyFashionPayload } from '../src/data/fashion';
import { emptyArtistPayload } from '../src/data/artist';
import { emptyFarmerPayload } from '../src/data/farmer';
import {
  MAX_TRACE_PICKS,
  ORRERY_MAX_INTERVAL_MS,
  ORRERY_MIN_INTERVAL_MS,
  TRACE_CREW_LINES,
  TRACE_KINDS,
  clearTracePick,
  composerTraceOf,
  curedWalkOf,
  hotelWelcomeGuestOf,
  orreryIntervalMs,
  setTracePick,
  stargazerTraceOf,
  traceAnchorsOf,
  traceCrewLine,
  traceFashionWearOf,
  tracePickOf,
  traceSignatureOf,
  traceSummariesOf,
  traceTokenOf,
  traceWorkOf,
  traceWornWorkFor,
  tracesOf,
  validateTraces,
} from '../src/domain/villageTraces';
import { crewLines, crewMemoryLines, dailyTalkFor } from '../src/domain/crewMemory';
import { crewScheduleOf, PLAZA_BENCH, MUSIC_LISTEN_OFFSETS, CREW_SPOT } from '../src/domain/residentSchedule';
import { crewOfShop } from '../src/domain/firstJob';
import { crewProfileOf } from '../src/data/crewProfiles';
import type {
  BakerWorkPayload,
  Building,
  GameData,
  JobId,
  ResidentAppearance,
  Work,
  WorkKind,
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
const ALL_JOBS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];

/** 직업별 대표 작품 payload — 흔적 계산이 읽는 필드(kind·별자리 edges·멜로디 notes 등)를 현실적으로 채운다 */
function workPayloadOfKind(kind: WorkKind): Record<string, unknown> {
  switch (kind) {
    case 'baker':
      return BAKER_OK as unknown as Record<string, unknown>;
    case 'florist':
      return sanitizeFloristPayload({ kind: 'florist', style: 'bouquet', flower: 'rose', leaf: 'green', trimmed: 3, water: 0.7, waterLevel: 'perfect', wrap: 'cream', ribbon: 'lavender', card: 'heart' } as never) as unknown as Record<string, unknown>;
    case 'vet':
      return {
        kind: 'vet',
        animal: 'dog',
        clues: ['tummy'],
        formula: { ingredients: ['ginseng', 'honey'], main: 'ginseng', grind: 2, heat: 'low' },
        remedyName: '활력 충전 인삼 시럽',
        form: 'syrup',
        formColor: '#E8B84C',
        matched: true,
        reactionId: 'r1',
        reactionTitle: '활력 충전!',
        reactionLine: '꼬리가 힘차게 흔들려요!',
        card: 'heart',
      };
    case 'fashion':
      return emptyFashionPayload('dress') as unknown as Record<string, unknown>;
    case 'artist':
      return emptyArtistPayload() as unknown as Record<string, unknown>;
    case 'farmer':
      return emptyFarmerPayload() as unknown as Record<string, unknown>;
    case 'composer':
      return {
        ...emptyComposerPayload(),
        notes: [
          { beat: 0, pitch: 0 },
          { beat: 1, pitch: 2 },
          { beat: 2, pitch: 4 },
          { beat: 3, pitch: 2 },
        ],
      } as unknown as Record<string, unknown>;
    case 'stargazer':
      return { ...emptyStargazerPayload(), constellation: 'rabbit', edges: [0, 1, 2], tone: 'indigo' } as unknown as Record<string, unknown>;
    case 'teacher':
      return { ...emptyTeacherPayload(), hero: 'rabbit', place: 'cabin', event: 'lostkey', titleIdx: 1 } as unknown as Record<string, unknown>;
    case 'hotelier':
      return { ...emptyHotelierPayload(), card: 'cozy', seal: 'mint' } as unknown as Record<string, unknown>;
  }
}

function gameWithShops(jobs: JobId[], day = 1): GameData {
  let d = createFreeVillage(1, '흔적 마을', '하늘이', APP, 1000);
  for (const job of jobs) {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, PLOTS[job], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + d.buildings.length);
    expect(res.ok, `${job} 가게 개업`).toBe(true);
    d = res.data;
  }
  return { ...d, village: { ...d.village, day } };
}

function makeWork(data: GameData, id: string, kind: WorkKind, title: string, createdAt = 5000, updatedAt = createdAt): Work {
  return {
    id,
    villageId: data.village.id,
    jobId: kind,
    type: 'free',
    title,
    payload: workPayloadOfKind(kind),
    createdAt,
    updatedAt,
    version: 1,
  };
}

function withWorks(data: GameData, works: Work[]): GameData {
  return { ...data, works: [...data.works, ...works] };
}

// ══════════════════════════════════════════════════════════════
describe('v2.3 ①: 10개 직업 마을 흔적 — 최신 작품 자동 · 바꾸면 따라 바뀜 · 지우면 다음 최신', () => {
  it('10개 직업 모두 흔적 규칙(TRACE_KINDS)이 있고, 작품을 만들면 그 직업의 흔적이 그 작품이 된다', () => {
    expect(TRACE_KINDS).toHaveLength(10);
    expect(TRACE_KINDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(MAX_TRACE_PICKS).toBe(10);
    // 아무 작품도 없으면 흔적도 없다(오류 없음)
    const empty = gameWithShops(ALL_JOBS);
    for (const kind of TRACE_KINDS) expect(traceWorkOf(empty, kind)).toBeNull();
    expect(traceSummariesOf(empty)).toEqual([]);
    expect(traceTokenOf(empty, 'baker')).toBeNull();

    const works = TRACE_KINDS.map((kind, i) => makeWork(empty, `w-${kind}-1`, kind, `${JOB_BY_ID[kind].name} 첫 작품`, 5000 + i));
    const d = withWorks(empty, works);
    for (const kind of TRACE_KINDS) {
      const w = traceWorkOf(d, kind);
      expect(w, `${kind} 흔적`).not.toBeNull();
      expect(w!.id).toBe(`w-${kind}-1`);
      expect(w!.jobId).toBe(kind);
      const token = traceTokenOf(d, kind);
      expect(token?.jobId).toBe(kind);
      expect(token?.title).toBe(`${JOB_BY_ID[kind].name} 첫 작품`);
    }
    const summaries = traceSummariesOf(d);
    expect(summaries).toHaveLength(10);
    expect(summaries.every((s) => !s.picked)).toBe(true);
    // 직업별 흔적 자리 — fashion(입고 다님)만 고정 자리가 없고 나머지 9개 직업은 자리가 있다
    for (const kind of TRACE_KINDS) {
      const anchors = traceAnchorsOf(d, kind);
      if (kind === 'fashion') expect(anchors).toHaveLength(0);
      else expect(anchors.length, `${kind} 자리`).toBeGreaterThanOrEqual(1);
    }
    // 패션 흔적은 대표 착용자(부티크 크루)가 생긴다
    const wear = traceFashionWearOf(d);
    expect(wear).not.toBeNull();
    expect(wear!.work.id).toBe('w-fashion-1');
    expect(wear!.resident.id).toBe(crewOfShop(d, 'fashion')!.id);
    expect(wear!.derived).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('최신 작품(updatedAt ?? createdAt)이 흔적이 되고, 새 작품을 만들면 흔적이 따라 바뀐다', () => {
    const base = gameWithShops(['baker']);
    const w1 = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const w2 = makeWork(base, 'w-b-2', 'baker', '초코 케이크', 2000);
    let d = withWorks(base, [w1]);
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-1');
    const sig1 = traceSignatureOf(d);
    d = withWorks(d, [w2]);
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-2');
    expect(traceSignatureOf(d)).not.toBe(sig1);
    // 더 오래된 created라도 updatedAt이 더 최근이면 그 작품이 최신이다
    const w1b = { ...w1, createdAt: 500, updatedAt: 9000 };
    d = { ...d, works: [w1b, w2] };
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-1');
  });

  it('구 세이브(작품만 있고 traces 필드가 없어도) 최신 작품이 그대로 흔적으로 보인다', () => {
    const base = gameWithShops(['baker', 'florist']);
    const legacy = withWorks(base, [
      makeWork(base, 'w-b-old', 'baker', '옛날 케이크', 100),
      makeWork(base, 'w-f-old', 'florist', '옛날 꽃다발', 100),
      makeWork(base, 'w-b-new', 'baker', '새 케이크', 300),
    ]);
    expect(legacy.village.traces).toBeUndefined();
    expect(tracesOf(legacy.village)).toEqual({});
    expect(traceWorkOf(legacy, 'baker')!.id).toBe('w-b-new');
    expect(traceWorkOf(legacy, 'florist')!.id).toBe('w-f-old');
    expect(checkInvariants(legacy)).toEqual([]);
  });

  it('흔적 고정(picks): 오래된 작품을 골라 고정하고, 풀면 최신으로 돌아간다', () => {
    const base = gameWithShops(['baker', 'florist']);
    const w1 = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const w2 = makeWork(base, 'w-b-2', 'baker', '초코 케이크', 2000);
    const wf = makeWork(base, 'w-f-1', 'florist', '장미 꽃다발', 1500);
    let d = withWorks(base, [w1, w2, wf]);
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-2');
    const pick = setTracePick(d, 'baker', 'w-b-1', 7000);
    expect(pick.ok).toBe(true);
    d = pick.data;
    expect(tracePickOf(d, 'baker')).toBe('w-b-1');
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-1');
    expect(traceSummariesOf(d).find((s) => s.kind === 'baker')!.picked).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
    // 다른 직업 작품은 고정할 수 없다
    expect(setTracePick(d, 'florist', 'w-b-1').ok).toBe(false);
    expect(setTracePick(d, 'florist', 'no-such-work').reason).toBe('no_work');
    expect(setTracePick(d, 'not-a-kind' as never, 'w-b-1').reason).toBe('bad_kind');
    // 풀면 다시 최신
    const cleared = clearTracePick(d, 'baker', 7100);
    expect(cleared.changed).toBe(true);
    d = cleared.data;
    expect(tracePickOf(d, 'baker')).toBeNull();
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-2');
    expect(clearTracePick(d, 'baker').changed).toBe(false);
  });

  it('작품을 지우면(deleteWork) 흔적이 사라지거나 다음 최신으로 넘어가고, 고정 참조도 안전하게 정리된다', () => {
    const base = gameWithShops(['baker', 'teacher']);
    const w1 = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const w2 = makeWork(base, 'w-b-2', 'baker', '초코 케이크', 2000);
    const wt = makeWork(base, 'w-t-1', 'teacher', '토끼의 반짝 열쇠', 3000);
    let d = withWorks(base, [w1, w2, wt]);
    // 최신(w2)을 지우면 → 이전 최신(w1)으로
    d = deleteWork(d, 'w-b-2', 8000);
    expect(traceWorkOf(d, 'baker')!.id).toBe('w-b-1');
    // 고정해 둔 작품(w1)을 지우면 → 고정이 정리되고, 남은 작품이 없으니 흔적 없음
    d = setTracePick(d, 'baker', 'w-b-1', 8100).data;
    d = deleteWork(d, 'w-b-1', 8200);
    expect(tracePickOf(d, 'baker')).toBeNull();
    expect(d.village.traces?.picks?.baker).toBeUndefined();
    expect(traceWorkOf(d, 'baker')).toBeNull();
    expect(traceAnchorsOf(d, 'baker')).toHaveLength(1); // 자리는 그대로 있어도(작품만 없음) 오류 없음
    // 교사 작품은 남아 있다
    expect(traceWorkOf(d, 'teacher')!.id).toBe('w-t-1');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('다른 직업의 같은 kind 가 아닌 이상한 payload 는 흔적으로 쓰지 않는다', () => {
    const base = gameWithShops(['baker']);
    const bogus: Work = { id: 'w-bogus', villageId: base.village.id, jobId: 'baker', type: 'free', title: '이상한 케이크', payload: { kind: 'florist' }, createdAt: 100, updatedAt: 100, version: 1 };
    const d = withWorks(base, [bogus]);
    expect(traceWorkOf(d, 'baker')).toBeNull();
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.3 ②: 저장 호환 · 백업 왕복 · 검증 · 불변식', () => {
  it('구 백업(traces 없음)을 그대로 검증·가져오기하고, traces 가 있으면 검증·재매핑·불변식이 통과한다', () => {
    const base = gameWithShops(['baker', 'florist']);
    const w1 = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const w2 = makeWork(base, 'w-b-2', 'baker', '초코 케이크', 2000);
    const wf = makeWork(base, 'w-f-1', 'florist', '장미 꽃다발', 1500);
    let d = withWorks(base, [w1, w2, wf]);
    d = setTracePick(d, 'baker', 'w-b-1', 7000).data;

    // 내보내기 → 원본과 picks 가 분리(깊은 복사)돼 있다
    const backup = buildBackup(d, 8000);
    expect(backup.data.village.traces?.picks?.baker).toBe('w-b-1');
    (backup.data.village.traces!.picks as Record<string, string>).baker = 'mutated';
    expect(d.village.traces?.picks?.baker).toBe('w-b-1');

    const backup2 = buildBackup(d, 8000);
    const text = JSON.stringify(backup2);
    const parsed = parseBackupText(text);
    expect(parsed.ok).toBe(true);
    const validated = validateBackupObject(parsed.backup);
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);

    // 가져오기 — 작품 ID가 새로 만들어지고 picks 도 새 ID로 이어진다
    const imported = importBackupToData(parsed.backup!, 2, 9000);
    const newPicks = imported.village.traces?.picks ?? {};
    expect(newPicks.baker).toBeTruthy();
    expect(newPicks.baker).not.toBe('w-b-1');
    const target = imported.works.find((w) => w.id === newPicks.baker)!;
    expect(target.title).toBe('딸기 케이크');
    expect(target.jobId).toBe('baker');
    expect(traceWorkOf(imported, 'baker')!.title).toBe('딸기 케이크');
    expect(checkInvariants(imported)).toEqual([]);

    // 구 백업: traces 필드를 통째로 뺀 백업도 검증·가져오기 통과 + 최신 작품 파생
    const legacyBackup = JSON.parse(JSON.stringify(backup2));
    delete legacyBackup.data.village.traces;
    expect(validateBackupObject(legacyBackup).ok).toBe(true);
    const importedLegacy = importBackupToData(legacyBackup, 3, 9100);
    expect(importedLegacy.village.traces).toBeUndefined();
    expect(traceWorkOf(importedLegacy, 'baker')!.title).toBe('초코 케이크');
    expect(checkInvariants(importedLegacy)).toEqual([]);
  });

  it('잘못된 마을 흔적 정보(모양·죽은 작품 참조·직업 불일치)는 백업 검증과 불변식이 잡아낸다', () => {
    expect(validateTraces(undefined)).toBeNull();
    expect(validateTraces({ picks: { baker: 'w-1' } })).toBeNull();
    expect(validateTraces('nope')).not.toBeNull();
    expect(validateTraces({ picks: [] })).not.toBeNull();
    expect(validateTraces({ picks: { unknownJob: 'w-1' } })).not.toBeNull();
    expect(validateTraces({ picks: { baker: 5 } })).not.toBeNull();
    expect(validateTraces({ updatedAt: 'yesterday' })).not.toBeNull();

    const base = gameWithShops(['baker', 'florist']);
    const wb = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const wf = makeWork(base, 'w-f-1', 'florist', '장미 꽃다발', 1500);
    const d = withWorks(base, [wb, wf]);
    // 없는 작품을 가리키는 picks
    const dead = { ...d, village: { ...d.village, traces: { picks: { baker: 'w-ghost' } } } };
    expect(checkInvariants(dead).some((x) => x.includes('마을 흔적이 없는 작품'))).toBe(true);
    const deadBackup = buildBackup(dead, 8000);
    expect(validateBackupObject(JSON.parse(JSON.stringify(deadBackup))).ok).toBe(false);
    // 직업이 다른 작품을 고정
    const wrong = { ...d, village: { ...d.village, traces: { picks: { baker: 'w-f-1' } } } };
    expect(checkInvariants(wrong).some((x) => x.includes('마을 흔적 직업이 작품과 달라요'))).toBe(true);
    expect(validateBackupObject(JSON.parse(JSON.stringify(buildBackup(wrong, 8000)))).ok).toBe(false);
    // 백업의 잘못된 traces 모양
    const malformed = JSON.parse(JSON.stringify(buildBackup(d, 8000)));
    malformed.data.village.traces = { picks: { baker: 123 } };
    expect(validateBackupObject(malformed).ok).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.3 ③: 별지기 저녁 별자리 · 작곡가 오르골 · 수의사 완치 동물 산책', () => {
  it('별지기 별자리는 아침·오후엔 하늘에 뜨지 않고, 저녁(dayPhase evening)에만 보인다', () => {
    const base = gameWithShops(['stargazer']);
    const ws = makeWork(base, 'w-s-1', 'stargazer', '토끼 별자리 그릇', 1000);
    let d = withWorks(base, [ws]);
    expect(d.village.dayPhase ?? 'morning').toBe('morning');
    const morning = stargazerTraceOf(d)!;
    expect(morning.visible).toBe(false);
    expect(morning.constellationId).toBe('rabbit');
    expect(morning.constellationName).toBe(STARGAZER_CONSTELLATION_BY_ID.rabbit.noun);
    expect(morning.edges).toEqual([0, 1, 2]);
    // 활동 2회 → 오후, 4회 → 저녁 (v2.2 상태를 그대로 읽는다)
    d = { ...d, village: { ...d.village, dayActions: 2, dayPhase: 'afternoon' } };
    expect(stargazerTraceOf(d)!.visible).toBe(false);
    d = { ...d, village: { ...d.village, dayActions: 4, dayPhase: 'evening' } };
    expect(stargazerTraceOf(d)!.visible).toBe(true);
    // 작품이 없으면 별자리 흔적도 없다
    expect(stargazerTraceOf(withWorks(base, []))).toBeNull();
    // 하늘 띠 자리는 지도 위 하늘 여유 공간(모든 가게 지붕보다 위)이다
    const sky = TRACE_PLAZA_SPOTS.stargazerSky;
    expect(sky.y + sky.ry).toBeLessThan(-40);
    expect(sky.y - sky.ry).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
  });

  it('작곡가 — 최신 곡의 앞 12~16음 오르골 계획과 60~90초 간격이 결정적이다', () => {
    const base = gameWithShops(['composer']);
    const wc = makeWork(base, 'w-c-1', 'composer', '별빛 자장가', 1000);
    const d = withWorks(base, [wc]);
    const trace = composerTraceOf(d)!;
    expect(trace.work.id).toBe('w-c-1');
    expect(trace.payload.notes.length).toBe(4);
    const plan = composerMelodyPlan(trace.payload, { maxNotes: 14 });
    expect(plan.notes.length).toBe(4);
    expect(plan.durationMs).toBeGreaterThan(0);
    const interval = orreryIntervalMs(d.village.day, trace.work.id);
    expect(interval).toBeGreaterThanOrEqual(ORRERY_MIN_INTERVAL_MS);
    expect(interval).toBeLessThanOrEqual(ORRERY_MAX_INTERVAL_MS);
    expect(orreryIntervalMs(d.village.day, trace.work.id)).toBe(interval);
    expect(orreryIntervalMs(d.village.day + 1, trace.work.id)).not.toBe(interval);
    expect(composerTraceOf(withWorks(base, []))).toBeNull();
  });

  it('수의사 — 오후에는 완치 동물 1마리가 동물병원 앞마당을 나와 광장까지 산책하는 경로가 있다', () => {
    const base = gameWithShops(ALL_JOBS);
    const noVisitors = curedWalkOf({ ...base, village: { ...base.village, dayPhase: 'afternoon', dayActions: 2 } });
    expect(noVisitors).toBeNull();
    const withCured: GameData = {
      ...base,
      village: {
        ...base.village,
        dayActions: 2,
        dayPhase: 'afternoon',
        curedVisitors: [
          { id: 'cured-dog', animal: 'dog', animalName: '강아지', remedyName: '활력 시럽', workTitle: '활력 충전!', form: 'syrup', color: '#E8B84C', curedAt: 5000, day: 1 },
          { id: 'cured-cat', animal: 'cat', animalName: '고양이', remedyName: '포근 시럽', workTitle: '포근 충전!', form: 'syrup', color: '#E8B6B5', curedAt: 5100, day: 1 },
        ],
      },
    };
    const plan = curedWalkOf(withCured, 'afternoon')!;
    expect(plan).not.toBeNull();
    expect(plan.animal).toBe('dog');
    expect(plan.route.length).toBeGreaterThan(4);
    expect(curedWalkOf(withCured, 'morning')).toBeNull();
    expect(curedWalkOf(withCured, 'evening')).toBeNull();
    // 실제로 걸을 수 있는 길(물·건물·동선 밖을 지나지 않는다) — 오르내림 왕복 경로
    const obstacles = buildObstacles(withCured.buildings, growthLevelOf(withCured));
    for (const pt of plan.route) expect(isWalkablePoint(pt.x, pt.y, obstacles), `walkable ${pt.x},${pt.y}`).toBe(true);
    for (let i = 1; i < plan.route.length; i++) expect(segmentClear(plan.route[i - 1], plan.route[i], obstacles)).toBe(true);
    // 왕복 — 끝점은 출발점(수의사 앞마당)으로 돌아온다
    const first = plan.route[0];
    const last = plan.route[plan.route.length - 1];
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeLessThan(1.5);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.3 ④: 패션 흔적(대표 옷·선물한 옷)과 D-4 산책 연동 · 크루 기억 대사(반말)', () => {
  it('대표 옷은 저장된 wornWorkId → 선물한 크루 → 부티크 크루 순으로 입고, D-4 산책 대사에 옷 제목이 나온다', () => {
    const base = gameWithShops(ALL_JOBS, 1);
    const dress1 = makeWork(base, 'w-dress-1', 'fashion', '별무늬 드레스', 1000);
    const dress2 = makeWork(base, 'w-dress-2', 'fashion', '하늘빛 드레스', 2000);
    let d = withWorks(base, [dress1, dress2]);
    const stylist = crewOfShop(d, 'fashion')!;

    // ① 아무도 입지 않았고 선물도 없음 → 부티크 크루가 대표 옷(최신 dress2)을 파생으로 입는다
    let wear = traceFashionWearOf(d)!;
    expect(wear.work.id).toBe('w-dress-2');
    expect(wear.resident.id).toBe(stylist.id);
    expect(wear.derived).toBe(true);
    expect(traceWornWorkFor(d, stylist)?.id).toBe('w-dress-2');
    expect(traceWornWorkFor(d, crewOfShop(d, 'baker')!)).toBeNull();

    // ② 선물한 옷(giftedTo) → 선물받은 크루가 입는다
    const bakerCrew = crewOfShop(d, 'baker')!;
    d = { ...d, works: [dress1, { ...dress2, giftedTo: bakerCrew.id }] };
    wear = traceFashionWearOf(d)!;
    expect(wear.resident.id).toBe(bakerCrew.id);
    expect(wear.derived).toBe(true);

    // ③ 저장된 wornWorkId 가 있으면 그 주민이 최우선(파생 아님)
    d = { ...d, residents: d.residents.map((r) => (r.id === stylist.id ? { ...r, wornWorkId: 'w-dress-2' } : r)) };
    wear = traceFashionWearOf(d)!;
    expect(wear.resident.id).toBe(stylist.id);
    expect(wear.derived).toBe(false);
    expect(traceWornWorkFor(d, stylist)).toBeNull(); // 저장된 착용은 wornWorkOf 가 맡는다
  });

  it('D-4 산책 — 오후 일정에서 대표 옷(파생 포함) 입은 크루가 광장을 한 바퀴 돌고, 감상·산책 대사에 흔적 작품 제목이 나온다', () => {
    const base = gameWithShops(ALL_JOBS, 1);
    const dress = makeWork(base, 'w-dress-1', 'fashion', '무지개 드레스', 1000);
    const song = makeWork(base, 'w-song-1', 'composer', '별빛 자장가', 2000);
    const d = withWorks(base, [dress, song]);
    const sched = crewScheduleOf(d, 'afternoon');
    expect(sched.scenes).toContain('D-4');
    const walker = sched.plans.find((p) => p.scene === 'D-4');
    expect(walker).toBeDefined();
    expect(walker!.worn).toBe(true);
    expect(walker!.jobId).toBe('fashion');
    expect(walker!.route && walker!.route.length).toBeGreaterThan(0);
    const walkTalk = sched.talks.filter((t) => t.scene === 'D-4');
    expect(walkTalk.some((t) => t.text.includes('무지개 드레스'))).toBe(true);
    // 같은 날 음악실 앞 감상(D-3) 대사에도 최신 곡 제목이 나온다
    expect(sched.scenes).toContain('D-3');
    const musicTalks = sched.talks.filter((t) => t.scene === 'D-3');
    expect(musicTalks.some((t) => t.text.includes('별빛 자장가'))).toBe(true);
    // 대사는 반말 — 해요체(요·습니다)가 섞이지 않는다
    for (const t of [...walkTalk, ...musicTalks]) {
      expect(t.text, t.text).not.toMatch(/(습니다|해요|예요|이에요|어요|아요)[.!]?$/);
    }
    expect(checkInvariants(d)).toEqual([]);
  });

  it('크루 기억 대사 — 자기 가게 흔적을 언급하고, 선물 기억 다음 우선순위에 놓인다 (반말 통일)', () => {
    for (const kind of TRACE_KINDS) {
      expect(TRACE_CREW_LINES[kind]).toContain('{title}');
      expect(TRACE_CREW_LINES[kind]).not.toMatch(/(습니다|해요|예요|이에요|어요|아요)[.!]?$/);
      expect(traceCrewLine(kind, '테스트 작품')).toContain('「테스트 작품」');
      expect(traceCrewLine(kind, '테스트 작품')).not.toContain('{title}');
    }
    const base = gameWithShops(ALL_JOBS);
    const cake = makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 1000);
    const d = withWorks(base, [cake]);
    const lines = crewMemoryLines(d, 'baker');
    expect(lines[0]).toContain('딸기 케이크');
    expect(lines[0]).toContain('광장');
    // 일상 대화 카드의 기억 대사도 같은 흔적 대사를 쓴다
    expect(dailyTalkFor(d, 'baker', 0).memory).toBe(lines[0]);
    // 기본 인사 뒤로도 흔적 대사가 남는다
    expect(crewLines(d, 'baker')[0]).toBe(lines[0]);
    // 흔적이 없는 직업은 흔적 대사가 없고 선물 기억이 먼저다
    const gifted: GameData = { ...d, works: [cake, { ...makeWork(base, 'w-t-1', 'teacher', '토끼의 반짝 열쇠', 2000), giftedTo: crewOfShop(d, 'teacher')!.id }] };
    const tLines = crewMemoryLines(gifted, 'teacher');
    expect(tLines[0]).toContain('고마워');
    expect(tLines[1]).toContain('토끼의 반짝 열쇠');
    expect(tLines[1]).toContain('게시판');
    expect(crewMemoryLines(withWorks(base, []), 'florist')[0] ?? '').not.toContain('화단 옆에 세워');
    // 크루 프로필·기존 기본 인사는 그대로 있다
    expect(crewProfileOf('baker')?.greeting.length ?? 0).toBeGreaterThan(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.3 ⑤: 흔적 자리 겹침 0 (10개 가게 · 성장 4단계 기준)', () => {
  const allBuilt: Building[] = VILLAGE_PLOT_IDS.map((pid) => ({
    id: `b-${pid}`,
    villageId: 'v',
    jobId: 'baker',
    plotId: pid,
    expansionTier: 1,
    facade: { wallColor: '#fff', roofColor: '#fff', signText: 'x', awningColor: '#fff' },
    interiorLayout: { wallpaper: 'wp_cream', floor: 'fl_wood', roomW: 10, roomH: 10 },
    savedPresets: [],
  }));

  it('10개 직업의 모든 흔적 자리는 건물·빈터·시냇물·다리·동선·광장 전시·성장 풍경·손님·크루 자리와 겹치지 않는다', () => {
    const d = gameWithShops(ALL_JOBS);
    const rich: GameData = { ...d, village: { ...d.village, growthLevel: 4 } };
    expect(growthLevelOf(rich)).toBe(4);
    const obstacles = buildObstacles(allBuilt, 4);
    expect(obstacles.filter((o) => o.kind === 'shop').length).toBe(VILLAGE_PLOT_IDS.length);

    const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    };
    const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n: number): Array<[number, number]> =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number];
      });
    const plazaSpots: Array<[number, number]> = [[1022, 910], [1078, 900], [966, 912]];
    const guestSpots: Array<[number, number]> = [[808, 873], [868, 851], [920, 861]];
    const orbit = ellipsePts(PLAZA_WALK.cx, PLAZA_WALK.cy, PLAZA_WALK.rx, PLAZA_WALK.ry, 180);
    const vetBase = PLOT_LAYOUT.p3;
    const curedSpots: Array<[number, number]> = [
      [vetBase.x - 96, vetBase.y + 44],
      [vetBase.x + 92, vetBase.y + 42],
      [vetBase.x + 214, vetBase.y - 6],
      [vetBase.x - 218, vetBase.y + 30],
    ];
    const crewSpots: Array<[number, number]> = Object.values(PLOT_LAYOUT).map((p) => [p.x + CREW_SPOT.dx, p.y + CREW_SPOT.dy]);
    const crewAnchors: Array<[number, number]> = [
      ...PLAZA_BENCH.map((b) => [b.x, b.y] as [number, number]),
      ...Object.values(PLOT_LAYOUT).flatMap((p) =>
        MUSIC_LISTEN_OFFSETS.map((o) => [p.x + CREW_SPOT.dx + o.dx, p.y + CREW_SPOT.dy + o.dy] as [number, number]),
      ),
    ];

    const anchors: Array<{ kind: WorkKind; id: string; x: number; y: number; rx: number; ry: number; sky?: boolean }> = [];
    for (const kind of TRACE_KINDS) {
      if (kind === 'fashion') continue;
      for (const [i, a] of traceAnchorsOf(rich, kind).entries()) {
        anchors.push({ kind, id: `${kind}#${i}`, x: a.x, y: a.y, rx: a.rx, ry: a.ry, sky: kind === 'stargazer' });
      }
    }
    expect(anchors.filter((a) => a.kind !== 'stargazer')).toHaveLength(9); // baker1 florist2 vet1 farmer1 artist1 composer1 teacher1 hotelier1

    for (const a of anchors) {
      const box = { x0: a.x - a.rx, x1: a.x + a.rx, y0: a.y - a.ry, y1: a.y + a.ry };
      if (a.sky) {
        // 하늘 띠: 지도 위 여유(하늘) 안이고, 가로로 겹치는 어떤 가게 지붕(y-252)보다도 위다
        expect(box.y0).toBeGreaterThanOrEqual(-VILLAGE_BG_TOP);
        for (const p of Object.values(PLOT_LAYOUT)) {
          const xOverlap = !(box.x1 <= p.x - 138 || box.x0 >= p.x + 138);
          if (xOverlap) expect(box.y1, `${a.id} ↔ 가게 지붕 ${p.id}`).toBeLessThan(p.y - 252);
        }
        expect(isWaterAt(a.x, a.y)).toBe(false);
        continue;
      }
      // 1) 건물·빈터·성장 풍경 장애물 상자와 겹치지 않는다 (farmer 는 노점 카운터 ‘위’에 얹는 의도된 자리라 노점 상자와 겹침)
      for (const o of obstacles) {
        if (a.kind === 'farmer' && o.kind === 'scenery') continue;
        const overlap = !(box.x1 <= o.x0 || box.x0 >= o.x1 || box.y1 <= o.y0 || box.y0 >= o.y1);
        expect(overlap, `${a.id} ↔ 장애물 (${o.kind} ${o.x0},${o.y0})`).toBe(false);
      }
      // 2) 성장 풍경 밑판과 겹치지 않는다 (farmer 노점은 위에 얹으므로 예외)
      for (const g of GROWTH_SCENERY) {
        if (a.kind === 'farmer' && g.kind === 'stall') continue;
        const gb = { x0: g.x - g.rx, x1: g.x + g.rx, y0: g.y - g.ry, y1: g.y + g.ry };
        const overlap = !(box.x1 <= gb.x0 || box.x0 >= gb.x1 || box.y1 <= gb.y0 || box.y0 >= gb.y1);
        expect(overlap, `${a.id} ↔ 성장 풍경 ${g.id}`).toBe(false);
      }
      // 3) 시냇물·나무다리 위가 아니다
      for (const fx of [0, -0.8, 0.8]) {
        for (const fy of [0, -0.8, 0.8]) {
          const wx = a.x + fx * a.rx;
          const wy = a.y + fy * a.ry;
          expect(isWaterAt(wx, wy), `${a.id} 물 위 ${wx},${wy}`).toBe(false);
          const onBridge = wx >= BRIDGE_RECT.x0 && wx <= BRIDGE_RECT.x1 && wy >= BRIDGE_RECT.y0 && wy <= BRIDGE_RECT.y1;
          expect(onBridge, `${a.id} 다리 위`).toBe(false);
        }
      }
      // 4) 토토 돌길·미나 산책 타원·플레이어 자리·광장 전시·손님 자리·크루 자리와 떨어져 있다
      const foot = ellipsePts(a.x, a.y, a.rx, a.ry, 48);
      let clearance = Infinity;
      for (let i = 0; i < TOTO_PATH.length - 1; i++) {
        for (const [fx, fy] of foot) clearance = Math.min(clearance, segDist(fx, fy, TOTO_PATH[i][0], TOTO_PATH[i][1], TOTO_PATH[i + 1][0], TOTO_PATH[i + 1][1]));
      }
      for (const [fx, fy] of foot) {
        for (const [ox, oy] of orbit) clearance = Math.min(clearance, Math.hypot(fx - ox, fy - oy));
        clearance = Math.min(clearance, Math.hypot(fx - PLAYER_HOME.x, fy - PLAYER_HOME.y));
        for (const [sx, sy] of plazaSpots) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 30);
        for (const [sx, sy] of guestSpots) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 24);
        for (const [sx, sy] of curedSpots) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 24);
        for (const [sx, sy] of crewSpots) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 24);
        for (const [sx, sy] of crewAnchors) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 24);
      }
      expect(clearance, `${a.id} 동선·자리와 너무 가까움 (${clearance.toFixed(1)})`).toBeGreaterThanOrEqual(4);
    }

    // 흔적끼리도 밑판이 겹치지 않는다
    for (let i = 0; i < anchors.length; i++) {
      for (let j = i + 1; j < anchors.length; j++) {
        const a = anchors[i];
        const b = anchors[j];
        const apart = Math.abs(a.x - b.x) >= a.rx + b.rx || Math.abs(a.y - b.y) >= a.ry + b.ry;
        expect(apart, `${a.id} ↔ ${b.id} 겹침`).toBe(true);
      }
    }

    // 농부 — 성장 3 미만(노점 없음)이면 같은 자리 땅 위 상자(다른 풍경·장애물과 겹침 0)
    const level1: GameData = { ...d, village: { ...d.village, growthLevel: 1 } };
    const farmerGround = traceAnchorsOf(level1, 'farmer')[0];
    expect(farmerGround.x).toBe(TRACE_PLAZA_SPOTS.farmerGround.x);
    const gbox = { x0: farmerGround.x - farmerGround.rx, x1: farmerGround.x + farmerGround.rx, y0: farmerGround.y - farmerGround.ry, y1: farmerGround.y + farmerGround.ry };
    for (const o of buildObstacles(allBuilt, 4)) {
      const overlap = !(gbox.x1 <= o.x0 || gbox.x0 >= o.x1 || gbox.y1 <= o.y0 || gbox.y0 >= o.y1);
      expect(overlap, `farmerGround ↔ ${o.kind}`).toBe(false);
    }
    // 가게에 붙는 흔적은 부지 기준 상대 좌표 — 가게를 옮기면 흔적도 따라간다
    expect(TRACE_SHOP_OFFSETS.vet && TRACE_SHOP_OFFSETS.artist && TRACE_SHOP_OFFSETS.composer).toBeTruthy();
    const moved: GameData = { ...rich, buildings: rich.buildings.map((b) => (b.jobId === 'artist' ? { ...b, plotId: 'p1' } : b)) };
    expect(traceAnchorsOf(moved, 'artist')[0]).toEqual(boardSpotOf(PLOT_LAYOUT.p1, TRACE_SHOP_OFFSETS.artist!));
  });

  it('교사 이야기 게시판 · 호텔 웰컴 입간판 · 웰컴 손님 자리는 걸을 수 있는 땅이고 건물 밖에 선다', () => {
    const d = gameWithShops(ALL_JOBS);
    const obstacles = buildObstacles(d.buildings, 4);
    const teacherBase = PLOT_LAYOUT[d.buildings.find((b) => b.jobId === 'teacher')!.plotId];
    const board = boardSpotOf(teacherBase, STORY_BOARD_SPOT);
    expect(isWalkablePoint(board.x, board.y, obstacles)).toBe(true);
    const hotelBase = PLOT_LAYOUT[d.buildings.find((b) => b.jobId === 'hotelier')!.plotId];
    const sign = boardSpotOf(hotelBase, HOTEL_WELCOME_SPOT);
    expect(isWalkablePoint(sign.x, sign.y, obstacles)).toBe(true);
    const guestPos = hotelWelcomeGuestPos(hotelBase);
    expect(isWalkablePoint(guestPos.x, guestPos.y, obstacles)).toBe(true);
    expect(isWaterAt(guestPos.x, guestPos.y)).toBe(false);
    expect(Math.hypot(guestPos.x - sign.x, guestPos.y - sign.y)).toBeGreaterThan(30);
    // 웰컴 손님 1명 — 작품 id 로 결정적, 기본 손님 중 하나
    const w = makeWork(d, 'w-h-1', 'hotelier', '포근한 객실', 1000);
    const g1 = hotelWelcomeGuestOf(w)!;
    const g2 = hotelWelcomeGuestOf({ ...w, id: 'w-h-2' });
    expect(g1!.starter).toBe(true);
    expect(g1!.id).toBeTruthy();
    expect(g2!.id).toBeTruthy();
    expect(hotelWelcomeGuestOf(w)!.id).toBe(g1!.id);
    // 웰컴 입간판 내용(카드 문구·실링) 이 작품 payload 에서 나온다
    const hp = w.payload as { card?: string; seal?: string };
    expect(hp.card).toBe('cozy');
    expect(hp.seal).toBe('mint');
    // 아직 안 지은 가게도 기본 부지 자리는 오류 없이 계산된다(흔적은 작품이 있을 때만 그려진다)
    expect(boardSpotOf({ x: PLAZA.cx, y: PLAZA.cy }, STORY_BOARD_SPOT).x).toBeGreaterThan(0);
    void PLAZA;
  });
});
