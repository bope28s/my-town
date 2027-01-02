import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShopOnPlot,
  checkInvariants,
  createInitialGame,
  deleteWork,
  displayWorkInCase,
  buildBackup,
  importBackupToData,
  parseBackupText,
  renameWork,
} from '../src/domain/logic';
import { FIRST_FLORIST_ORDER, buildFloristPayload } from '../src/data/florist';
import {
  MAX_PLAZA_DISPLAY,
  MAX_SURPRISE_EVENTS,
  REGULAR_STAMP_GOAL,
  acceptEventQuest,
  activeEventsOf,
  reportEventQuest,
  advanceEventsForWork,
  applyGuestStamp,
  buildSurpriseEvent,
  completeFinaleEvent,
  currentStepOf,
  ensureVillageEventsLegacy,
  eventAttractionLine,
  eventBadgesOf,
  eventForJob,
  eventsStateOf,
  finaleEventOf,
  guestLinesFor,
  guestsVisibleInVillage,
  inviteGuestToday,
  joinEventWithWork,
  plazaDisplayIdsOf,
  plazaDisplayWorksOf,
  restartTodayEvents,
  skipTodayEvents,
  togglePlazaDisplay,
  unlockedGuestsOf,
  wearSignatureOf,
  wearWork,
  wearingResidentsOf,
  wornWorkOf,
} from '../src/domain/villageEvents';
import { GUEST_POOL, GUEST_BY_ID, MAX_VILLAGE_GUESTS, STARTER_GUEST_IDS, guestDefOf } from '../src/data/guests';
import { OPEN_JOB_IDS, JOB_BY_ID } from '../src/data/jobs';
import { ITEM_BY_ID } from '../src/data/catalog';
import { protagonistOf, protagonistIdOf } from '../src/domain/firstJob';
import { loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import type {
  BakerWorkPayload,
  FashionWorkPayload,
  FloristWorkPayload,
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

// 3차 개편(v2) 꽃꽂이 — 첫 주문(높은 꽃병 · 버터빛 튤립 2송이)을 만족하는 조합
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

function makeWork(data: GameData, id: string, jobId: 'baker' | 'florist' | 'fashion', title: string, payload: BakerWorkPayload | FloristWorkPayload | FashionWorkPayload, createdAt = 5000): Work {
  return { id, villageId: data.village.id, jobId, type: 'free', title, payload: payload as unknown as Record<string, unknown>, createdAt, updatedAt: createdAt, version: 1 };
}

/** 빈 마을(빈터)에서 첫 가게 하나로 시작한 저장 — 기본 값으로 다른 가게를 차례로 연다 */
function gameWithShops(jobs: JobId[]): GameData {
  const first = jobs[0];
  let d = createInitialGame(1, '소식 마을', first, '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
  const plots = ['p2', 'p3', 'p4', 'p6'];
  jobs.slice(1).forEach((job, i) => {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, plots[i], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + i);
    expect(res.ok, `${job} 가게 개업`).toBe(true);
    d = res.data;
  });
  return d;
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
describe('v3 3단계 ①: 만든 옷 주민 착용 · 삭제/수정 보호', () => {
  it('부티크 옷은 주인공·동료 크루에게 입히고, 벗기면 기본 의상으로 돌아간다', () => {
    const base = gameWithShops(['baker', 'fashion']);
    const work = makeWork(base, 'w-fashion-1', 'fashion', '별무늬 드레스', FASHION_OK);
    const d: GameData = { ...base, works: [work] };
    const target = protagonistOf(d)!;
    expect(wornWorkOf(d, target)).toBeNull();

    const res = wearWork(d, target.id, work.id, 6000);
    expect(res.ok).toBe(true);
    const dressed = protagonistOf(res.data)!;
    expect(dressed.wornWorkId).toBe(work.id);
    expect(wornWorkOf(res.data, dressed)?.id).toBe(work.id);
    expect(wearingResidentsOf(res.data, work.id).map((r) => r.id)).toEqual([target.id]);
    expect(checkInvariants(res.data)).toEqual([]);
    // 다른 주민(동료 크루)에게도 입힐 수 있다
    const crew = res.data.residents.find((r) => !r.isGuide && r.id !== target.id)!;
    const res2 = wearWork(res.data, crew.id, work.id, 6100);
    expect(wearingResidentsOf(res2.data, work.id).length).toBe(2);
    // 벗기기 → 기본 의상 복귀
    const off = wearWork(res2.data, target.id, null, 6200);
    expect(off.ok).toBe(true);
    expect(protagonistOf(off.data)!.wornWorkId).toBeNull();
    expect(wornWorkOf(off.data, protagonistOf(off.data))).toBeNull();
    expect(wearingResidentsOf(off.data, work.id).map((r) => r.id)).toEqual([crew.id]);
  });

  it('옷이 아닌 작품·없는 주민에게는 입힐 수 없다', () => {
    const base = gameWithShops(['baker']);
    const bakerWork = makeWork(base, 'w-baker-1', 'baker', '딸기 쿠키', BAKER_OK);
    const d: GameData = { ...base, works: [bakerWork] };
    const p = protagonistOf(d)!;
    expect(wearWork(d, p.id, bakerWork.id).reason).toBe('wrong_kind');
    expect(wearWork(d, 'no-such-resident', bakerWork.id).reason).toBe('no_resident');
    expect(wearWork(d, p.id, 'no-such-work').reason).toBe('no_work');
    // 착용 정보가 전혀 없는 기존 세이브에서도 안전
    expect(wornWorkOf(d, p)).toBeNull();
    expect(protagonistOf(d)!.wornWorkId ?? null).toBeNull();
  });

  it('착용 중인 옷을 앨범에서 지우면 기본 의상으로 자동 복귀하고 크래시 없이 정리된다 (연결 데이터 보호)', () => {
    let d = gameWithShops(['baker', 'fashion']);
    const work = makeWork(d, 'w-fashion-del', 'fashion', '하늘 드레스', FASHION_OK);
    d = { ...d, works: [work] };
    const target = protagonistOf(d)!;
    d = wearWork(d, target.id, work.id, 6000).data;
    expect(protagonistOf(d)!.wornWorkId).toBe(work.id);

    const after = deleteWork(d, work.id, 7000);
    expect(after.works.some((w) => w.id === work.id)).toBe(false);
    expect(protagonistOf(after)!.wornWorkId).toBeNull();
    expect(wornWorkOf(after, protagonistOf(after))).toBeNull();
    expect(checkInvariants(after)).toEqual([]);
  });

  it('작품 이름을 바꿔도 착용·전시 연결은 그대로 유지되고, 착용 서명이 바뀌어 화면이 다시 그려진다', () => {
    let d = gameWithShops(['baker', 'fashion']);
    const work = makeWork(d, 'w-fashion-rn', 'fashion', '원래 이름', FASHION_OK);
    d = { ...d, works: [work] };
    const target = protagonistOf(d)!;
    d = wearWork(d, target.id, work.id, 6000).data;
    d = togglePlazaDisplay(d, work.id, 6001).data;
    const sigBefore = wearSignatureOf(d);
    const renamed = renameWork(d, work.id, '새로운 이름', 7000);
    expect(wornWorkOf(renamed, protagonistOf(renamed))?.title).toBe('새로운 이름');
    expect(plazaDisplayWorksOf(renamed).map((w) => w.title)).toEqual(['새로운 이름']);
    expect(wearSignatureOf(renamed)).not.toBe(sigBefore);
    expect(checkInvariants(renamed)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 3단계 ②: 작품 마을/가게 전시(광장·진열대) · 삭제 보호', () => {
  it('광장에는 작품을 최대 3개까지 전시하고, 가득 차면 더 못 올리며, 다시 누르면 내린다', () => {
    let d = gameWithShops(['baker', 'florist']);
    const works = [
      makeWork(d, 'w-fl-1', 'florist', '노을 꽃다발', FLORIST_OK, 5001),
      makeWork(d, 'w-fl-2', 'florist', '봄 튤립 화분', { ...FLORIST_OK, style: 'pot', flower: 'tulip' }, 5002),
      makeWork(d, 'w-fl-3', 'florist', '해바라기 다발', { ...FLORIST_OK, flower: 'sunflower' }, 5003),
      makeWork(d, 'w-bk-1', 'baker', '딸기 쿠키', BAKER_OK, 5004),
    ];
    d = { ...d, works };
    for (const w of works.slice(0, MAX_PLAZA_DISPLAY)) {
      const res = togglePlazaDisplay(d, w.id, 6000);
      expect(res.ok).toBe(true);
      expect(res.on).toBe(true);
      d = res.data;
    }
    expect(plazaDisplayIdsOf(d.village)).toHaveLength(3);
    expect(plazaDisplayWorksOf(d).map((w) => w.title)).toEqual(['노을 꽃다발', '봄 튤립 화분', '해바라기 다발']);
    // 4번째는 가득 참
    const full = togglePlazaDisplay(d, works[3].id, 6100);
    expect(full.ok).toBe(false);
    expect(full.reason).toBe('full');
    expect(full.data).toBe(d);
    // 다시 누르면 내려간다
    const off = togglePlazaDisplay(d, works[0].id, 6200);
    expect(off.ok).toBe(true);
    expect(off.on).toBe(false);
    expect(plazaDisplayIdsOf(off.data.village)).toEqual(['w-fl-2', 'w-fl-3']);
    // 내린 자리에 4번째 작품을 올릴 수 있다
    const now = togglePlazaDisplay(off.data, works[3].id, 6300);
    expect(now.ok).toBe(true);
    expect(now.on).toBe(true);
    expect(checkInvariants(now.data)).toEqual([]);
    // 없는 작품은 거절
    expect(togglePlazaDisplay(d, 'w-missing', 6400).reason).toBe('no_work');
  });

  it('광장·진열대·이벤트에 연결된 작품을 앨범에서 지우면 연결만 자동 해제되고 나머지 기록은 안전하다 (연결 데이터 보호)', () => {
    let d = gameWithShops(['baker', 'florist']);
    const florist = makeWork(d, 'w-fl-del', 'florist', '삭제될 꽃다발', FLORIST_OK, 5001);
    const baker = makeWork(d, 'w-bk-keep', 'baker', '남을 쿠키', BAKER_OK, 5002);
    d = { ...d, works: [florist, baker] };
    const floristBuilding = d.buildings.find((b) => b.jobId === 'florist')!;
    d = displayWorkInCase(d, floristBuilding.id, florist.id, 5500).data;
    d = togglePlazaDisplay(d, florist.id, 5600).data;
    d = togglePlazaDisplay(d, baker.id, 5601).data;
    const ensured = ensureVillageEventsLegacy(d, 6000).data;
    const main = activeEventsOf(ensured).find((e) => e.scope === 'main')!;
    // 이벤트 단계에 florist 작품을 사용했다고 표시해 둔다
    const withStep: GameData = {
      ...ensured,
      village: {
        ...ensured.village,
        villageEvents: {
          ...eventsStateOf(ensured.village),
          events: eventsStateOf(ensured.village).events.map((e) =>
            e.eventId === main.eventId ? { ...e, steps: e.steps.map((s) => (s.jobId === 'florist' ? { ...s, workId: florist.id, workTitle: florist.title } : s)) } : e,
          ),
        },
      },
    };
    expect(checkInvariants(withStep)).toEqual([]);

    const after = deleteWork(withStep, florist.id, 7000);
    expect(after.works.map((w) => w.id)).toEqual([baker.id]);
    expect(plazaDisplayIdsOf(after.village)).toEqual([baker.id]);
    expect(after.buildings.find((b) => b.jobId === 'florist')!.displayedWorkIds).toEqual([]);
    const clearedMain = eventsStateOf(after.village).events.find((e) => e.eventId === main.eventId)!;
    expect(clearedMain.steps.every((s) => !s.workId)).toBe(true);
    expect(clearedMain.status).toBe('available');
    expect(checkInvariants(after)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 4단계 ①: 방문 손님 풀 · 취향 손님 · 단골 도장(작품 기억)', () => {
  it('방문 손님 풀은 8~12명이고, 모두 기존 주민 파츠로 만든 유효한 모습이며 기본 손님 4명으로 시작한다', () => {
    expect(GUEST_POOL.length).toBeGreaterThanOrEqual(8);
    expect(GUEST_POOL.length).toBeLessThanOrEqual(22);
    expect(new Set(GUEST_POOL.map((g) => g.id)).size).toBe(GUEST_POOL.length);
    expect(new Set(GUEST_POOL.map((g) => g.name)).size).toBe(GUEST_POOL.length);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    expect(MAX_VILLAGE_GUESTS).toBe(3);
    const hair = new Set(['bob', 'short', 'ponytail', 'bun', 'long']);
    const outfit = new Set(['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat']);
    for (const g of GUEST_POOL) {
      expect(hair.has(g.appearance.hairStyle), g.id).toBe(true);
      expect(outfit.has(g.appearance.outfitStyle), g.id).toBe(true);
      // 열 가지 취향(빵·꽃·동물·옷·그림·농장·음악·천문대·학교·호텔)이 모두 손님 풀에 있다 (신규 직업 ③ 호텔리어 취향 추가)
      expect(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']).toContain(g.likesKind);
    }
    for (const kind of ['baker', 'florist', 'vet', 'fashion'] as const) {
      expect(GUEST_POOL.some((g) => g.likesKind === kind)).toBe(true);
      expect(GUEST_POOL.filter((g) => g.likesKind === kind && g.starter).length).toBeGreaterThan(0);
    }
    // 예술가(그림) 취향 손님은 기본 손님이 아니라 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'artist').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'artist' && g.starter).length).toBe(0);
    // 농부(텃밭) 취향 손님도 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'farmer').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'farmer' && g.starter).length).toBe(0);
    // 작곡가(음악) 취향 손님도 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'composer').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'composer' && g.starter).length).toBe(0);
    // 별지기(별자리) 취향 손님도 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'stargazer').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'stargazer' && g.starter).length).toBe(0);
    // 교사(3컷 동화) 취향 손님도 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'teacher').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'teacher' && g.starter).length).toBe(0);
    // 호텔리어(구름 호텔 객실) 취향 손님도 단골 소개로 만난다 (2명)
    expect(GUEST_POOL.filter((g) => g.likesKind === 'hotelier').length).toBe(2);
    expect(GUEST_POOL.filter((g) => g.likesKind === 'hotelier' && g.starter).length).toBe(0);
    // 소개 체인이 실제 손님을 가리킨다
    for (const g of GUEST_POOL) if (g.introduces) expect(guestDefOf(g.introduces)).toBeTruthy();
  });

  it('단골 도장이 쌓이고, 재방문 때 지난번 작품을 기억해 대사가 달라지며, 3회 달성 시 희귀 가구 + 새 친구를 선물한다', () => {
    let d = gameWithShops(['baker', 'florist', 'fashion', 'vet']);
    const guestId = 'g_dalcom';
    const before = eventsStateOf(d.village).unlockedGuestIds!;
    expect(before).toEqual(STARTER_GUEST_IDS);

    // 1회차: 아직 지난 작품 기억이 없다
    let res = applyGuestStamp(d, guestId, { workTitle: '딸기 쿠키', workKind: 'baker', workId: 'w-1' }, 6000);
    d = res.data;
    expect(res.stamp.stamps).toBe(1);
    expect(res.stamp.visits).toBe(1);
    expect(res.stamp.lastWorkTitle).toBe('딸기 쿠키');
    expect(res.regularReached).toBe(false);
    expect(guestLinesFor(d, guestId).some((l) => l.includes('지난번에 만들어 준 「딸기 쿠키」가 정말 맛있었어!'))).toBe(true);
    expect(guestLinesFor(d, guestId).some((l) => l.includes('또 만나러 왔어'))).toBe(true);

    // 2회차: 새 작품을 기억으로 갱신
    res = applyGuestStamp(d, guestId, { workTitle: '별사탕 쿠키', workKind: 'baker', workId: 'w-2' }, 7000);
    d = res.data;
    expect(res.stamp.stamps).toBe(2);
    expect(res.stamp.lastWorkTitle).toBe('별사탕 쿠키');
    expect(guestLinesFor(d, guestId).some((l) => l.includes('「별사탕 쿠키」가 정말 맛있었어!'))).toBe(true);
    expect(res.regularReached).toBe(false);

    // 3회차: 단골 달성 — 희귀 가구 선물 + 새 친구 소개
    const unlocksBefore = d.itemUnlocks.length;
    res = applyGuestStamp(d, guestId, { workTitle: '꿀빛 쿠키', workKind: 'baker', workId: 'w-3' }, 8000);
    d = res.data;
    expect(REGULAR_STAMP_GOAL).toBe(3);
    expect(res.stamp.stamps).toBe(3);
    expect(res.stamp.regular).toBe(true);
    expect(res.regularReached).toBe(true);
    expect(res.rareItemId).toBeTruthy();
    expect(ITEM_BY_ID[res.rareItemId!]).toBeTruthy();
    expect(res.rareItemName).toBe(ITEM_BY_ID[res.rareItemId!].name);
    expect(d.itemUnlocks.length).toBe(unlocksBefore + 1);
    expect(d.itemUnlocks.find((u) => u.itemId === res.rareItemId)?.source).toBe('reward');
    expect(res.newFriendId).toBe(GUEST_BY_ID[guestId].introduces);
    expect(eventsStateOf(d.village).unlockedGuestIds).toContain(res.newFriendId!);
    expect(unlockedGuestsOf(eventsStateOf(d.village)).length).toBe(before.length + 1);
    expect(guestLinesFor(d, guestId).some((l) => l.includes('단짝 단골'))).toBe(true);
    expect(checkInvariants(d)).toEqual([]);

    // 4회차: 이미 단골이면 다시 보상을 주지 않는다
    const again = applyGuestStamp(d, guestId, { workTitle: '또 쿠키', workKind: 'baker' }, 9000);
    expect(again.regularReached).toBe(false);
    expect(again.stamp.stamps).toBe(3);
    expect(again.data.itemUnlocks.length).toBe(d.itemUnlocks.length);
  });

  it('손님은 진열 작품 → 광장 전시 → 가구 분위기 순으로 끌린 이유가 달라진다', () => {
    const base = gameWithShops(['baker']);
    const guest = GUEST_BY_ID.g_dalcom;
    const building = base.buildings[0];
    let d = base;
    // 가구만 있을 때 — 최근에 놓인 가구 이름
    const furnLine = eventAttractionLine(d, guest, building);
    expect(furnLine).toMatch(/끌렸어요/);
    // 광장 전시 작품이 있으면 그 제목
    const plazaWork = makeWork(d, 'w-pl', 'baker', '반짝 쿠키', BAKER_OK);
    d = { ...d, works: [plazaWork] };
    d = togglePlazaDisplay(d, plazaWork.id, 6000).data;
    expect(eventAttractionLine(d, guest, building)).toBe('광장에 전시된 「반짝 쿠키」를 보고 찾아왔어요!');
    // 진열대 작품이 최우선
    const caseWork = makeWork(d, 'w-case', 'baker', '진열대 쿠키', BAKER_OK, 5001);
    d = { ...d, works: [plazaWork, caseWork], buildings: d.buildings.map((b) => (b.id === building.id ? { ...b, displayedWorkIds: [caseWork.id] } : b)) };
    const building2 = d.buildings.find((b) => b.id === building.id)!;
    expect(eventAttractionLine(d, guest, building2)).toBe('진열대에 놓인 「진열대 쿠키」를 보고 찾아왔어요!');
    // 다른 취향(꽃) 손님은 빵 작품에 끌리지 않는다
    expect(eventAttractionLine(d, GUEST_BY_ID.g_kkotnimi, building2)).not.toContain('진열대에 놓인');
  });

  it('마을 지도에 동시에 보이는 외부 손님은 3명 이하로 제한되고 중복되지 않는다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist']), 6000).data;
    // 깜짝 손님을 두 명 더 불러 총 활성 손님이 4명이 되게 해도 노출은 3명
    d = inviteGuestToday(d, { guestId: 'g_haepi' }, 6100).data;
    d = inviteGuestToday(d, { guestId: 'g_banjjagi' }, 6200).data;
    const withGuests = activeEventsOf(d).filter((e) => e.guestId);
    expect(withGuests.length).toBeGreaterThanOrEqual(3);
    const visible = guestsVisibleInVillage(d);
    expect(visible.length).toBeLessThanOrEqual(3);
    expect(visible.length).toBeGreaterThanOrEqual(1);
    expect(new Set(visible.map((v) => v.guestId)).size).toBe(visible.length);
    expect(checkInvariants(d)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 4단계 ②: 개업 가게 수 맞춤 이벤트(1·2·3·4) · 릴레이 · 숙제화 방지', () => {
  it('가게 1개: 단독 손님 의뢰·친구 방문 메인 1건 + 깜짝 손님 1~2건만 활성화된다', () => {
    const base = gameWithShops(['florist']);
    const ensured = ensureVillageEventsLegacy(base, 6000);
    expect(ensured.changed).toBe(true);
    const active = activeEventsOf(ensured.data);
    const main = active.filter((e) => e.scope === 'main');
    const surprises = active.filter((e) => e.scope === 'surprise');
    expect(main).toHaveLength(1);
    expect(main[0].kind).toBe('solo');
    expect(main[0].steps).toHaveLength(1);
    expect(main[0].steps[0].jobId).toBe('florist');
    expect(main[0].steps[0].acceptKind).toBe('florist');
    expect(surprises.length).toBeGreaterThanOrEqual(1);
    expect(surprises.length).toBeLessThanOrEqual(MAX_SURPRISE_EVENTS);
    for (const s of surprises) {
      expect(s.kind).toBe('solo');
      expect(s.steps[0].jobId).toBe('florist');
      expect(guestDefOf(s.guestId)).toBeTruthy();
    }
    // 손님 손님들은 모두 실제 손님 풀에서 오고, 메인의 손님은 그 가게 취향이다
    expect(active.filter((e) => e.guestId).every((e) => !!guestDefOf(e.guestId))).toBe(true);
    expect(guestDefOf(main[0].guestId)?.likesKind).toBe('florist');
    // 뱃지는 가게 지붕(꽃집) 한 곳으로 모인다
    const badges = eventBadgesOf(ensured.data);
    expect(badges.length).toBeGreaterThanOrEqual(1);
    expect(badges.every((b) => b.jobId === 'florist')).toBe(true);
    expect(eventForJob(ensured.data, 'florist')?.event.eventId).toBe(main[0].eventId);
    expect(checkInvariants(ensured.data)).toEqual([]);
    // 멱등: 두 번 불러도 더 만들지 않는다
    const again = ensureVillageEventsLegacy(ensured.data, 6100);
    expect(again.changed).toBe(false);
    expect(activeEventsOf(again.data).length).toBe(active.length);
    // 오늘 메인을 마치면 다음 날에는 친구 방문 메인으로 번갈아 새 소식이 온다 (seq 증가)
    const firstWork = makeWork(ensured.data, 'w-d1', 'florist', '첫 꽃다발', FLORIST_OK);
    // 라운드9: 작품을 전하면 먼저 '보고 대기(ready_to_report)'가 되고, 크루에게 보고해야 완료·보상
    const solved1 = joinEventWithWork({ ...ensured.data, works: [firstWork] }, main[0].eventId, firstWork.id, 6150).data;
    expect(eventsStateOf(solved1.village).events.find((e) => e.eventId === main[0].eventId)!.status).toBe('ready_to_report');
    expect(eventBadgesOf(solved1).find((b) => b.jobId === 'florist')?.marker).toBe('ready_to_report');
    const reported1 = reportEventQuest(solved1, main[0].eventId, 6170);
    expect(reported1.ok).toBe(true);
    expect(reported1.completion?.eventId).toBe(main[0].eventId);
    const done1 = reported1.data;
    expect(eventsStateOf(done1.village).events.find((e) => e.eventId === main[0].eventId)!.status).toBe('done');
    const day2 = ensureVillageEventsLegacy({ ...done1, village: { ...done1.village, day: 2 } }, 6200).data;
    const main2 = activeEventsOf(day2).find((e) => e.scope === 'main')!;
    expect(main2.eventId).not.toBe(main[0].eventId);
    expect(main2.templateId).toBe('solo-visit-florist');
    expect(main2.guestId ?? null).toBeNull();
  });

  it('가게 2개: 두 가게를 잇는 연계 이벤트(2단계)가 열린 두 가게만으로 구성된다', () => {
    const base = gameWithShops(['baker', 'florist']);
    const d = ensureVillageEventsLegacy(base, 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    expect(main.kind).toBe('duo');
    expect(main.steps).toHaveLength(2);
    const stepJobs = main.steps.map((s) => s.jobId);
    expect(stepJobs).toEqual(['baker', 'florist']);
    expect(main.steps.map((s) => s.acceptKind)).toEqual(['baker', 'florist']);
    expect(main.title.length).toBeGreaterThan(4);
    expect(checkInvariants(d)).toEqual([]);
    // 다른 조합(꽃집+부티크)도 두 가게만 나온다
    const other = ensureVillageEventsLegacy(gameWithShops(['florist', 'fashion']), 6000).data;
    const mainOther = activeEventsOf(other).find((e) => e.scope === 'main')!;
    expect(mainOther.kind).toBe('duo');
    expect(mainOther.steps.map((s) => s.jobId).sort()).toEqual(['fashion', 'florist']);
  });

  it('가게 3개: 1/3 빵집 → 2/3 꽃집 → 3/3 광장 파티 릴레이로 자동 구성된다', () => {
    const base = gameWithShops(['baker', 'florist', 'vet']);
    const d = ensureVillageEventsLegacy(base, 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    expect(main.kind).toBe('relay');
    expect(main.steps).toHaveLength(3);
    expect(main.steps.map((s) => s.jobId)).toEqual(['baker', 'florist', null]);
    expect(main.steps[0].acceptKind).toBe('baker');
    expect(main.steps[1].acceptKind).toBe('florist');
    expect(main.steps[2].acceptKind).toBeNull();
    expect(main.steps[2].instruction).toContain('광장');
    // 안 연 가게(부티크)는 등장하지 않는다
    expect(main.steps.some((s) => s.jobId === 'fashion')).toBe(false);
    expect(checkInvariants(d)).toEqual([]);
    // 뱃지: 아직 수락 전인 새 부탁은 의뢰한 빵집 위 노란 느낌표(!)
    expect(eventBadgesOf(d).find((b) => b.scope === 'main')?.jobId).toBe('baker');
    expect(eventBadgesOf(d).find((b) => b.scope === 'main')?.marker).toBe('available');
    const work = makeWork(d, 'w-bk-r', 'baker', '릴레이 쿠키', BAKER_OK);
    const withWork: GameData = { ...d, works: [work] };
    const step1 = joinEventWithWork(withWork, main.eventId, work.id, 6100);
    expect(step1.ok).toBe(true);
    expect(step1.completion).toBeUndefined();
    const mid = activeEventsOf(step1.data).find((e) => e.eventId === main.eventId)!;
    expect(mid.status).toBe('active');
    expect(mid.step).toBe(1);
    // 진행 중에는 건물 위 ! 를 내리고, 다음 작업 가게는 '소식' 수첩이 안내한다
    expect(eventBadgesOf(step1.data).find((b) => b.scope === 'main')).toBeUndefined();
    expect(eventForJob(step1.data, 'florist')?.event.eventId).toBe(main.eventId);
    const flWork = makeWork(step1.data, 'w-fl-r', 'florist', '릴레이 꽃다발', FLORIST_OK, 5002);
    const step2 = joinEventWithWork({ ...step1.data, works: [...step1.data.works, flWork] }, main.eventId, flWork.id, 6200);
    expect(step2.ok).toBe(true);
    expect(step2.completion).toBeUndefined();
    expect(step2.readyToReport).toBe(true);
    const finaleReady = activeEventsOf(step2.data).find((e) => e.eventId === main.eventId)!;
    expect(finaleReady.status).toBe('ready_to_report');
    expect(currentStepOf(finaleReady)?.jobId).toBeNull();
    expect(finaleEventOf(step2.data)?.eventId).toBe(main.eventId);
    // 보고 대기(✓) は 의뢰한 빵집 위에 뜬다
    expect(eventBadgesOf(step2.data).find((b) => b.scope === 'main')?.jobId).toBe('baker');
    expect(eventBadgesOf(step2.data).find((b) => b.scope === 'main')?.marker).toBe('ready_to_report');
    // 마지막 단계는 광장 파티로 완료
    const party = completeFinaleEvent(step2.data, main.eventId, 6300);
    expect(party.ok).toBe(true);
    expect(party.completion?.title).toBe(main.title);
    expect(party.completion?.rewardCoins).toBe(75);
    const done = eventsStateOf(party.data.village).events.find((e) => e.eventId === main.eventId)!;
    expect(done.status).toBe('done');
    expect(done.step).toBe(3);
    expect(party.data.village.coins).toBe(step2.data.village.coins + 75);
    expect(finaleEventOf(party.data)).toBeNull();
    expect(checkInvariants(party.data)).toEqual([]);
  });

  it('가게 4개: 1/4 → 2/4 → 3/4 → 4/4 광장 파티 릴레이(4단계)가 열린 가게만으로 구성된다', () => {
    const d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist', 'vet', 'fashion']), 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    expect(main.kind).toBe('relay');
    expect(main.steps).toHaveLength(4);
    const shopSteps = main.steps.filter((s) => s.jobId !== null).map((s) => s.jobId);
    expect(shopSteps).toEqual(['baker', 'florist', 'fashion']);
    expect(main.steps[3].jobId).toBeNull();
    const open = new Set(d.buildings.map((b) => b.jobId));
    for (const s of main.steps) if (s.jobId) expect(open.has(s.jobId)).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('숙제화 방지: 오늘 건너뛰기 → 다시 소식 받기 → 완료 후에는 오늘 새 메인을 강제로 연쇄하지 않는다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist']), 6000).data;
    const activeBefore = activeEventsOf(d).length;
    expect(activeBefore).toBeGreaterThanOrEqual(1);

    // 오늘 건너뛰기 → 활성 0, 같은 날 다시 ensure 해도 새로 만들지 않는다
    const skipped = skipTodayEvents(d, 6100);
    expect(skipped.skipped).toBe(activeBefore);
    d = skipped.data;
    expect(activeEventsOf(d)).toHaveLength(0);
    expect(eventsStateOf(d.village).skippedDay).toBe(1);
    const afterSkipEnsure = ensureVillageEventsLegacy(d, 6200);
    expect(afterSkipEnsure.changed).toBe(false);
    expect(activeEventsOf(afterSkipEnsure.data)).toHaveLength(0);

    // 다시 소식 받기 → 오늘의 새 이벤트가 다시 생긴다
    const restarted = restartTodayEvents(d, 6300);
    expect(restarted.changed).toBe(true);
    d = restarted.data;
    expect(activeEventsOf(d).length).toBeGreaterThanOrEqual(1);
    expect(eventsStateOf(d.village).skippedDay).toBeUndefined();

    // 다음 날에는 건너뛴 날과 상관없이 새 소식이 온다
    const nextDaySkipped = ensureVillageEventsLegacy({ ...skipped.data, village: { ...skipped.data.village, day: 2 } }, 6400).data;
    expect(activeEventsOf(nextDaySkipped).length).toBeGreaterThanOrEqual(1);
  });

  it('메인 이벤트를 완료하면 오늘은 새 메인을 다시 만들지 않고, 내일 다시 새 소식이 온다 (끝없는 연쇄 없음)', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker']), 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    const work = makeWork(d, 'w-bk-main', 'baker', '고마운 쿠키', BAKER_OK);
    d = { ...d, works: [work] };
    const solved = joinEventWithWork(d, main.eventId, work.id, 6100);
    expect(solved.ok).toBe(true);
    expect(solved.readyToReport).toBe(true);
    expect(eventsStateOf(solved.data.village).mainDoneDay).toBeUndefined();
    d = reportEventQuest(solved.data, main.eventId, 6150).data;
    expect(eventsStateOf(d.village).mainDoneDay).toBe(1);
    const mainAfter = activeEventsOf(d).filter((e) => e.scope === 'main');
    expect(mainAfter).toHaveLength(0);
    // 같은 날 다시 ensure 해도 메인이 다시 생기지 않는다
    const again = ensureVillageEventsLegacy(d, 6200);
    expect(again.changed).toBe(false);
    expect(activeEventsOf(again.data).filter((e) => e.scope === 'main')).toHaveLength(0);
    // 깜짝 손님은 최대 2건 유지
    expect(activeEventsOf(again.data).filter((e) => e.scope === 'surprise').length).toBeLessThanOrEqual(MAX_SURPRISE_EVENTS);
    // 다음 날에는 새 메인 소식이 다시 온다
    const next = ensureVillageEventsLegacy({ ...d, village: { ...d.village, day: 2 } }, 6300).data;
    expect(activeEventsOf(next).filter((e) => e.scope === 'main')).toHaveLength(1);
  });

  it('같은 날 새 가게가 열리면 깜짝 손님을 한 건만 더 채우고, 활성 상한(메인 1 + 깜짝 2)을 넘지 않는다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker']), 6000).data;
    const beforeSur = activeEventsOf(d).filter((e) => e.scope === 'surprise').length;
    expect(beforeSur).toBe(MAX_SURPRISE_EVENTS);
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const grown = buildShopOnPlot(rich, 'p2', 'florist', '꽃송이 꽃집', { name: '꽃친구', appearance: OTHER_APP }, 6100).data;
    const shaped = ensureVillageEventsLegacy(grown, 6200).data;
    const actives = activeEventsOf(shaped);
    expect(actives.filter((e) => e.scope === 'main')).toHaveLength(1);
    expect(actives.filter((e) => e.scope === 'surprise').length).toBeLessThanOrEqual(MAX_SURPRISE_EVENTS);
    expect(checkInvariants(shaped)).toEqual([]);
  });

  it('손님 직접 초대하기: 잠금 해제된 손님을 가게에 부르고, 깜짝 손님은 2건까지만 유지한다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['florist', 'fashion']), 6000).data;
    const inv = inviteGuestToday(d, { guestId: 'g_dalcom' }, 6100);
    expect(inv.ok).toBe(true);
    expect(inv.event?.guestId).toBe('g_dalcom');
    // 좋아하는 가게(빵집)가 안 열렸으니 열린 가게 중 한 곳에 온다
    expect(['florist', 'fashion']).toContain(inv.event?.steps[0].jobId);
    d = inv.data;
    expect(activeEventsOf(d).filter((e) => e.scope === 'surprise').length).toBeLessThanOrEqual(MAX_SURPRISE_EVENTS);
    // 지정한 가게로 초대
    const inv2 = inviteGuestToday(d, { guestId: 'g_banjjagi', jobId: 'fashion' }, 6200);
    expect(inv2.ok).toBe(true);
    expect(inv2.event?.steps[0].jobId).toBe('fashion');
    d = inv2.data;
    // 두 번째까지 이미 있으니, 세 번째를 부르면 가장 오래된 깜짝 손님을 쉬게 한다
    const inv3 = inviteGuestToday(d, { guestId: 'g_haepi', jobId: 'florist' }, 6300);
    expect(inv3.ok).toBe(true);
    d = inv3.data;
    const surprises = activeEventsOf(d).filter((e) => e.scope === 'surprise');
    expect(surprises.length).toBe(MAX_SURPRISE_EVENTS);
    expect(surprises.some((e) => e.guestId === 'g_haepi')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
    // 가게가 하나도 없으면 초대 불가
    const empty: GameData = { ...gameWithShops(['baker']), buildings: [] };
    expect(inviteGuestToday(empty, {}, 6400).reason).toBe('no_shop');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 4단계 ③: 이벤트 해결 — 미니게임(주문)·이미 만든 작품 전달·finale 규칙', () => {
  it('미니게임 주문 완료(advanceEventsForWork)는 수락한 부탁 1건씩 진행하고, 보고(reportEventQuest)해야 보상·단골 도장을 준다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist']), 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    expect(main.kind).toBe('duo');
    expect(main.steps[0].jobId).toBe('baker');
    // 수락 전(available)에는 작품을 만들어도 진행되지 않는다
    const preWork = makeWork(d, 'w-bk-pre', 'baker', '수락 전 쿠키', BAKER_OK, 6400);
    const preAdv = advanceEventsForWork({ ...d, works: [preWork] }, { id: preWork.id, title: preWork.title, jobId: 'baker' }, 6450);
    expect(preAdv.completions).toHaveLength(0);
    expect(eventsStateOf(preAdv.data.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('available');
    // 수락 → active('소식' 수첩에 등록)
    d = acceptEventQuest(d, main.eventId, 6500).data;
    const coins0 = d.village.coins;
    const xp0 = d.jobProgress.find((p) => p.jobId === 'baker')!.xp;
    const work = makeWork(d, 'w-bk-adv', 'baker', '주문 쿠키', BAKER_OK, 6501);
    d = { ...d, works: [work] };
    // 1) 빵집 작품 → 메인 1단계 완료, 아직 이벤트 완료는 아니다
    const adv1 = advanceEventsForWork(d, { id: work.id, title: work.title, jobId: 'baker' }, 6600);
    expect(adv1.completions).toHaveLength(0);
    const mainMid = eventsStateOf(adv1.data.village).events.find((e) => e.eventId === main.eventId)!;
    expect(mainMid.status).toBe('active');
    expect(mainMid.step).toBe(1);
    expect(currentStepOf(mainMid)?.jobId).toBe('florist');
    expect(mainMid.steps[0].done).toBe(true);
    expect(mainMid.steps[0].workId).toBe(work.id);
    expect(mainMid.steps[0].workTitle).toBe('주문 쿠키');
    expect(adv1.data.village.coins).toBe(coins0);
    // 2) 꽃집 작품 하나 → 메인 마지막 단계만 해결하고 '보고 대기'(여러 부탁 동시 완료 없음, 보상도 보고 전에는 없다)
    const flWork = makeWork(adv1.data, 'w-fl-adv', 'florist', '주문 꽃다발', FLORIST_OK, 6601);
    const adv2 = advanceEventsForWork({ ...adv1.data, works: [...adv1.data.works, flWork] }, { id: flWork.id, title: flWork.title, jobId: 'florist' }, 6700);
    expect(adv2.completions).toHaveLength(0);
    expect(adv2.readyEventId).toBe(main.eventId);
    const mainAfter = eventsStateOf(adv2.data.village).events.find((e) => e.eventId === main.eventId)!;
    expect(mainAfter.status).toBe('ready_to_report');
    expect(mainAfter.step).toBe(2);
    expect(mainAfter.steps[1].workId).toBe(flWork.id);
    expect(mainAfter.steps[1].workTitle).toBe('주문 꽃다발');
    expect(adv2.data.village.coins).toBe(coins0);
    // 깜짝 손님 부탁은 아직 진행되지 않았다 — 작품 1개당 부탁 1건씩
    const surpriseUntouched = eventsStateOf(adv2.data.village).events.filter((e) => e.scope === 'surprise' && e.status === 'active' && e.step === 0);
    expect(surpriseUntouched.length).toBe(eventsStateOf(adv2.data.village).events.filter((e) => e.scope === 'surprise' && e.status === 'active').length);
    // 3) 크루에게 보고 → 완료·보상·단골 도장
    const rep = reportEventQuest(adv2.data, main.eventId, 6750);
    expect(rep.ok).toBe(true);
    expect(rep.completion?.eventId).toBe(main.eventId);
    const mainDone = rep.completion!;
    expect(mainDone.rewardCoins).toBe(main.reward.coins);
    expect(mainDone.rewardXp).toBe(main.reward.xp);
    const doneData = rep.data;
    expect(eventsStateOf(doneData.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('done');
    expect(doneData.village.coins).toBe(coins0 + main.reward.coins);
    expect(doneData.jobProgress.find((p) => p.jobId === 'baker')!.xp).toBe(xp0 + main.reward.xp);
    // 메인에 손님이 있었다면 단골 도장이 찍히고 마지막 작품을 기억한다
    if (main.guestId) {
      const stamp = doneData.village.guestStamps?.[main.guestId];
      expect(stamp?.stamps).toBeGreaterThanOrEqual(1);
      expect(stamp?.lastWorkTitle).toBe('주문 꽃다발');
      expect(mainDone.guestId).toBe(main.guestId);
    }
    expect(checkInvariants(doneData)).toEqual([]);
    // 같은 작품으로 다시 호출해도 이미 끝난 이벤트를 다시 완료하지 않는다
    const again = advanceEventsForWork(doneData, { id: flWork.id, title: flWork.title, jobId: 'florist' }, 6800);
    expect(again.completions).toHaveLength(0);
    expect(reportEventQuest(doneData, main.eventId, 6900).ok).toBe(false);
  });

  it('이미 만든 작품으로 참여하기: 같은 종류면 단계가 해결되고, 다른 종류·없는 작품은 거절된다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist']), 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    const bk = makeWork(d, 'w-exist-bk', 'baker', '이미 만든 쿠키', BAKER_OK);
    const fl = makeWork(d, 'w-exist-fl', 'florist', '이미 만든 꽃', FLORIST_OK, 5001);
    d = { ...d, works: [bk, fl] };
    expect(joinEventWithWork(d, main.eventId, 'w-nope').reason).toBe('no_work');
    expect(joinEventWithWork(d, main.eventId, fl.id).reason).toBe('wrong_kind');
    const ok = joinEventWithWork(d, main.eventId, bk.id, 7000);
    expect(ok.ok).toBe(true);
    const after = eventsStateOf(ok.data.village).events.find((e) => e.eventId === main.eventId)!;
    expect(after.step).toBe(1);
    expect(after.steps[0].workId).toBe(bk.id);
    expect(after.steps[0].workTitle).toBe('이미 만든 쿠키');
    expect(after.steps[0].done).toBe(true);
    // 완료된 이벤트에는 다시 참여할 수 없다
    const fl2 = makeWork(d, 'w-exist-fl2', 'florist', '두 번째 꽃', FLORIST_OK, 5002);
    const fin = joinEventWithWork({ ...ok.data, works: [...ok.data.works, fl2] }, main.eventId, fl2.id, 7100);
    expect(fin.ok).toBe(true);
    expect(fin.readyToReport).toBe(true);
    expect(fin.completion).toBeUndefined();
    const rep = reportEventQuest(fin.data, main.eventId, 7150);
    expect(rep.ok).toBe(true);
    expect(rep.completion).toBeTruthy();
    const again = joinEventWithWork(rep.data, main.eventId, bk.id, 7200);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('done');
  });

  it('광장 파티가 아닌 단계는 finale 로 끝낼 수 없고, 광장 파티 단계는 작품 전달로 끝낼 수 없다', () => {
    const d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist', 'vet']), 6000).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    expect(completeFinaleEvent(d, main.eventId, 7000).ok).toBe(false); // 아직 1/3 빵집 단계
    const work = makeWork(d, 'w-t', 'baker', '쿠키', BAKER_OK);
    const s1 = joinEventWithWork({ ...d, works: [work] }, main.eventId, work.id, 7100).data;
    const s2 = joinEventWithWork({ ...s1, works: [...s1.works, makeWork(s1, 'w-t2', 'florist', '꽃', FLORIST_OK, 5001)] }, main.eventId, 'w-t2', 7200).data;
    const finale = activeEventsOf(s2).find((e) => e.eventId === main.eventId)!;
    expect(currentStepOf(finale)?.jobId).toBeNull();
    const tryWork = joinEventWithWork(s2, main.eventId, 'w-t', 7300);
    expect(tryWork.ok).toBe(false);
    expect(tryWork.reason).toBe('finale');
    expect(completeFinaleEvent(s2, main.eventId, 7400).ok).toBe(true);
  });

  it('buildSurpriseEvent 는 열린 가게가 없으면 null 이고, 손님 취향 가게가 열려 있으면 그 가게로 온다', () => {
    const noShop: GameData = { ...gameWithShops(['baker']), buildings: [] };
    const st = eventsStateOf(noShop.village);
    expect(buildSurpriseEvent(noShop, st, 1, {}, 6000)).toBeNull();
    const d = gameWithShops(['baker', 'fashion']);
    const ev = buildSurpriseEvent(d, eventsStateOf(d.village), 1, { guestId: 'g_banjjagi' }, 6000)!;
    expect(ev.steps[0].jobId).toBe('fashion');
    expect(ev.guestId).toBe('g_banjjagi');
    expect(ev.scope).toBe('surprise');
    expect(ev.title).toContain('반짝이');
    expect(ev.summary.length).toBeGreaterThan(4);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 4단계 ④: 기존 4종 세이브 100% 호환 · 저장 안정성 계승', () => {
  it('신규 필드가 없는 기존 4종 마을 세이브도 무결성 검사를 통과하고, 열면 오늘의 소식이 만들어져 저장된다', () => {
    for (const jobId of OPEN_JOB_IDS) {
      const legacy = createInitialGame(1, `${JOB_BY_ID[jobId].name} 마을`, jobId, '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
      // 신규 필드를 모두 지운 예전 저장 모양
      const stripped: GameData = {
        ...legacy,
        village: { ...legacy.village, plazaDisplay: undefined, guestStamps: undefined, villageEvents: undefined },
        residents: legacy.residents.map((r) => ({ ...r, wornWorkId: undefined })),
      };
      expect(checkInvariants(stripped)).toEqual([]);
      expect(eventsStateOf(stripped.village).events).toEqual([]);
      expect(plazaDisplayIdsOf(stripped.village)).toEqual([]);
      expect(guestLinesFor(stripped, 'g_dalcom').length).toBeGreaterThan(0);
      const ensured = ensureVillageEventsLegacy(stripped, 6000);
      expect(ensured.changed).toBe(true);
      expect(activeEventsOf(ensured.data).length).toBeGreaterThanOrEqual(1);
      expect(activeEventsOf(ensured.data).filter((e) => e.scope === 'main')).toHaveLength(1);
      expect(ensured.data.buildings).toEqual(legacy.buildings);
      expect(ensured.data.residents.map((r) => r.appearance)).toEqual(legacy.residents.map((r) => r.appearance));
      expect(protagonistIdOf(ensured.data)).toBe(protagonistIdOf(legacy));
      expect(checkInvariants(ensured.data)).toEqual([]);
      // JSON 직렬화 가능(IndexedDB 저장 형태)
      expect(() => JSON.parse(JSON.stringify(ensured.data))).not.toThrow();
    }
  });

  it('백업 내보내기 → 가져오기에서 착용 옷·광장 전시·이벤트 작품 참조·손님 기억이 새 ID로 안전하게 옮겨진다', () => {
    let d = ensureVillageEventsLegacy(gameWithShops(['baker', 'florist', 'fashion']), 6000).data;
    const dress = makeWork(d, 'w-dress', 'fashion', '백업 드레스', FASHION_OK, 5001);
    const flower = makeWork(d, 'w-flower', 'florist', '백업 꽃다발', FLORIST_OK, 5002);
    d = { ...d, works: [dress, flower] };
    const p = protagonistOf(d)!;
    d = wearWork(d, p.id, dress.id, 6100).data;
    d = togglePlazaDisplay(d, flower.id, 6200).data;
    const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
    if (main.steps[0].jobId === 'baker' || main.steps[0].jobId === 'florist') {
      const stepWork = main.steps[0].jobId === 'florist' ? flower : makeWork(d, 'w-step-bk', 'baker', '단계 쿠키', BAKER_OK, 5003);
      if (stepWork.id !== flower.id) d = { ...d, works: [...d.works, stepWork] };
      const joined = joinEventWithWork(d, main.eventId, stepWork.id, 6300);
      d = joined.data;
    }
    // 손님 기억
    d = applyGuestStamp(d, 'g_kkotnimi', { workTitle: flower.title, workKind: 'florist', workId: flower.id }, 6400).data;
    expect(checkInvariants(d)).toEqual([]);

    const backup = buildBackup(d, 7000);
    const parsed = parseBackupText(JSON.stringify(backup), { targetSlotId: 2 });
    expect(parsed.ok, parsed.errors.join(', ')).toBe(true);
    const imported = importBackupToData(parsed.backup!, 2, 7100);
    expect(checkInvariants(imported)).toEqual([]);
    // 모든 작품 ID가 새 슬롯 전용으로 바뀌었다
    expect(imported.works.every((w) => w.id.startsWith('w-s2-'))).toBe(true);
    // 착용 옷이 새 ID를 가리키고 실제 작품이 있다
    const p2 = protagonistOf(imported)!;
    expect(p2.wornWorkId?.startsWith('w-s2-')).toBe(true);
    expect(wornWorkOf(imported, p2)?.title).toBe('백업 드레스');
    // 광장 전시도 새 ID
    expect(plazaDisplayIdsOf(imported.village).length).toBe(1);
    expect(plazaDisplayWorksOf(imported)[0].title).toBe('백업 꽃다발');
    // 손님 기억의 작품 ID
    expect(imported.village.guestStamps?.g_kkotnimi?.lastWorkId?.startsWith('w-s2-')).toBe(true);
    // 이벤트 단계의 작품 참조도 새 ID
    for (const e of imported.village.villageEvents?.events ?? []) {
      for (const s of e.steps) if (s.workId) expect(imported.works.some((w) => w.id === s.workId)).toBe(true);
    }
  });

  it('store(구 세이브 호환): 이미 열린 자동 소식이 있는 저장은 ensureEventsToday 가 그대로 유지하고, 부탁 수락 → 주문 완료(보고 대기) → 크루 보고 축하 카드·코인·단골이 반영된다', async () => {
    // v2.2(Phase 1, D3-A): 새 자동 생성은 폐지 — 구 세이브에 이미 열려 있는 자동 소식만 기존 방식으로 마무리한다
    const fresh = createInitialGame(1, '꽃소식 마을', 'florist', '하늘이', APP, 1000, '꽃송이 꽃집', { plotId: 'p1', startMode: 'empty' });
    const base = ensureVillageEventsLegacy(fresh, 900).data;
    const db = await storeWithSavedGame(base);
    useGame.getState().ensureEventsToday();
    const st1 = useGame.getState();
    const active = activeEventsOf(st1.data!);
    expect(active.length).toBeGreaterThanOrEqual(1);
    expect(active.filter((e) => e.scope === 'main')).toHaveLength(1);
    const main = active.find((e) => e.scope === 'main')!;
    // 새 부탁은 수락 전(available) — 수락하면 '소식' 수첩에 담긴다
    expect(main.status).toBe('available');
    expect(await useGame.getState().acceptQuest(main.eventId)).toBe(true);
    expect(eventsStateOf(useGame.getState().data!.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('active');

    // 첫 주문(플로리스트) 세션을 열고 미니게임 결과를 저장
    await useGame.getState().openBaker('order', null, 'florist');
    const sess = useGame.getState().baker!;
    expect(sess.mode).toBe('order');
    expect(sess.missionId).toBeTruthy();
    // 미션은 FIRST_FLORIST_ORDER 조건(꽃병·버터빛 튤립 2송이) — FLORIST_OK 가 통과한다
    const coinsBefore = useGame.getState().data!.village.coins;
    const res = await useGame.getState().completeOrder('소식 꽃다발', FLORIST_OK);
    expect(res.ok).toBe(true);
    expect(res.baseCoins).toBe(FIRST_FLORIST_ORDER.reward.coins);
    expect(res.coinsGained).toBeGreaterThanOrEqual(FIRST_FLORIST_ORDER.reward.coins);
    const st2 = useGame.getState();
    const data2 = st2.data!;
    // 주문 보상만 들어가고, 부탁 보상은 보고 전까지 없다 — 주문 결과 창의 보상과 실제 증가량이 일치
    expect(data2.village.coins).toBe(coinsBefore + res.coinsGained);
    expect(st2.eventCelebration).toBeNull();
    const mainAfter = eventsStateOf(data2.village).events.find((e) => e.eventId === main.eventId)!;
    expect(mainAfter.status).toBe('ready_to_report');
    // 크루에게 보고 → 보상·축하 카드·단골 도장
    expect(await useGame.getState().reportQuest(main.eventId)).toBe(true);
    const st3 = useGame.getState();
    const data3 = st3.data!;
    expect(data3.village.coins).toBe(coinsBefore + res.coinsGained + main.reward.coins);
    expect(eventsStateOf(data3.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('done');
    expect(st3.eventCelebration?.eventId).toBe(main.eventId);
    expect(st3.eventCelebration?.title).toBe(main.title);
    // 손님 단골 도장·작품 기억
    if (main.guestId) {
      expect(data3.village.guestStamps?.[main.guestId]?.stamps).toBe(1);
      expect(data3.village.guestStamps?.[main.guestId]?.lastWorkTitle).toBe('소식 꽃다발');
    }
    expect(checkInvariants(data3)).toEqual([]);
    // 저장소에도 반영되어 있다
    const saved = (await loadGame(db, 1))!;
    expect(saved.village.villageEvents?.events.some((e) => e.eventId === main.eventId && e.status === 'done')).toBe(true);
    // 축하 카드 닫기
    useGame.getState().dismissEventCelebration();
    expect(useGame.getState().eventCelebration).toBeNull();
    expect(data3.slot.revision).toBeGreaterThan(base.slot.revision ?? 0);
  });

  it('store: 광장 전시·옷 입히기·건너뛰기·다시 받기·손님 초대·finale 파티가 저장까지 이어진다', async () => {
    const base = ensureVillageEventsLegacy(gameWithShops(['florist', 'fashion']), 3000).data;
    await storeWithSavedGame(base);
    useGame.getState().ensureEventsToday();
    // 작품을 하나 넣어 둔다 (기존 세션 데이터에 직접)
    const cur = useGame.getState().data!;
    const work: Work = {
      id: 'w-store-fl',
      villageId: cur.village.id,
      jobId: 'florist',
      type: 'free',
      title: '광장 꽃다발',
      payload: { ...FLORIST_OK } as unknown as Record<string, unknown>,
      createdAt: 4000,
      updatedAt: 4000,
      version: 1,
    };
    const dress: Work = {
      id: 'w-store-fa',
      villageId: cur.village.id,
      jobId: 'fashion',
      type: 'free',
      title: '광장 드레스',
      payload: { ...FASHION_OK } as unknown as Record<string, unknown>,
      createdAt: 4001,
      updatedAt: 4001,
      version: 1,
    };
    await useGame.getState()._saveNow({ ...cur, works: [...cur.works, work, dress] });
    // 광장 전시
    const p1 = await useGame.getState().togglePlazaWork(work.id);
    expect(p1.ok).toBe(true);
    expect(p1.on).toBe(true);
    expect(plazaDisplayIdsOf(useGame.getState().data!.village)).toContain(work.id);
    // 옷 입히기
    const pid = protagonistIdOf(useGame.getState().data!)!;
    const w1 = await useGame.getState().wearWorkOn(pid, dress.id);
    expect(w1.ok).toBe(true);
    expect(protagonistOf(useGame.getState().data!)!.wornWorkId).toBe(dress.id);
    // 건너뛰기 → 다시 받기
    await useGame.getState().skipEventsToday();
    expect(activeEventsOf(useGame.getState().data!)).toHaveLength(0);
    await useGame.getState().restartEventsToday();
    expect(activeEventsOf(useGame.getState().data!).length).toBeGreaterThanOrEqual(1);
    // 손님 초대
    const inv = await useGame.getState().inviteGuest('g_dalcom', 'fashion');
    expect(inv.ok).toBe(true);
    expect(activeEventsOf(useGame.getState().data!).some((e) => e.guestId === 'g_dalcom' && e.scope === 'surprise')).toBe(true);
    // finale 이벤트를 직접 세워 열어 본다
    const d2 = useGame.getState().data!;
    const ev = activeEventsOf(d2).find((e) => e.scope === 'main')!;
    const finaleEvent = { ...ev, status: 'active' as const, steps: [...ev.steps.map((s) => ({ ...s, done: true })), { jobId: null, instruction: '광장 파티!', acceptKind: null, done: false }], step: ev.steps.length };
    await useGame.getState()._saveNow({
      ...d2,
      village: { ...d2.village, villageEvents: { ...eventsStateOf(d2.village), events: eventsStateOf(d2.village).events.map((e) => (e.eventId === ev.eventId ? finaleEvent : e)) } },
    });
    const party = await useGame.getState().openFinaleParty(ev.eventId);
    expect(party.ok).toBe(true);
    expect(useGame.getState().eventCelebration?.eventId).toBe(ev.eventId);
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });

  it('기존 4종 마을의 구 세이브(열린 자동 소식 있음): continueGame → ensureEventsToday 가 열린 소식을 유지하고 오류 없이 동작한다', async () => {
    for (const jobId of OPEN_JOB_IDS) {
      const fresh = createInitialGame(1, `${JOB_BY_ID[jobId].name} 소식`, jobId, '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
      // 구 세이브처럼 예전 자동 생성기가 만든 열린 소식이 이미 들어 있는 상태
      const base = ensureVillageEventsLegacy(fresh, 900).data;
      await storeWithSavedGame(base);
      useGame.getState().ensureEventsToday();
      const d = useGame.getState().data!;
      const main = activeEventsOf(d).find((e) => e.scope === 'main')!;
      expect(main.steps[0].jobId).toBe(jobId);
      expect(checkInvariants(d)).toEqual([]);
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 3+4단계: 화면·소스 연결 확인', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p)).toString('utf8');
  const villageSrc = read('src/screens/VillageScreen.tsx');
  const villageScene = read('src/pixi/VillageScene.tsx');
  const interiorSrc = read('src/screens/InteriorScreen.tsx');
  const interiorScene = read('src/pixi/InteriorScene.tsx');
  const albumSrc = read('src/screens/AlbumScreen.tsx');
  const newsSrc = read('src/components/NewsBoardModal.tsx');
  const residentSrc = read('src/render/resident.ts');
  const css = read('src/styles.css');
  const appSrc = read('src/App.tsx');

  it('VillageScreen: 상단에 오늘의 마을 소식 보드 버튼(새 소식 배지)이 있고, 마을 진입 시 이벤트를 보장하며 광장 파티 배너가 있다', () => {
    expect(villageSrc).toContain('data-testid="open-news"');
    expect(villageSrc).toContain('data-testid="news-count-badge"');
    expect(villageSrc).toContain('ensureEventsToday()');
    expect(villageSrc).toContain('data-testid="plaza-party-banner"');
    expect(villageSrc).toContain('onOpenNews={() => openModal(\'news\')}');
    expect(villageSrc.indexOf('data-testid="open-news"')).toBeLessThan(villageSrc.indexOf('data-testid="open-today"'));
  });

  it('NewsBoardModal: 건너뛰기 · 나중에 하기 · 이미 만든 작품으로 참여 · 손님 직접 초대 · 광장 파티 열기 UI 가 있다', () => {
    expect(newsSrc).toContain('testId="news-board"');
    expect(newsSrc).toContain('news-skip-btn');
    expect(newsSrc).toContain('event-later-btn-');
    expect(newsSrc).toContain('event-join-btn-');
    expect(newsSrc).toContain('news-work-picker');
    expect(newsSrc).toContain('news-invite-btn');
    expect(newsSrc).toContain('invite-guest-');
    expect(newsSrc).toContain('event-finale-btn-');
    // 라운드9: '소식' 창은 수락한 부탁의 진행 상황만 보여 주는 퀘스트 수첩 — 순간이동(가게로 바로 가기) 버튼 없음
    expect(newsSrc).not.toContain('event-go-btn-');
    expect(newsSrc).toContain('내 퀘스트 수첩');
    expect(newsSrc).toContain('acceptedQuestsOf(data)');
    expect(newsSrc).toContain('data-testid="event-celebration"');
    expect(newsSrc).toContain('testId="news-board"');
    expect(appSrc).toContain("modal === 'news' && <NewsBoardModal />");
    expect(appSrc).toContain('<EventCelebration />');
  });

  it('VillageScene: 이벤트 뱃지·외부 손님(최대 3)·광장 전시·옷 착용을 그리고, 뱃지 탭으로 가게 입장/소식 보드가 열린다', () => {
    expect(villageScene).toContain('makeLayer(\'event-badges\')');
    expect(villageScene).toContain('eventBadgesOf(d)');
    expect(villageScene).toContain('guestsVisibleInVillage(d)');
    expect(villageScene).toContain('plazaDisplayWorksOf(d)');
    expect(villageScene).toContain('wornWorkOf(d, resident)');
    expect(villageScene).toContain('eventBadgeViews');
    expect(villageScene).toContain('latest.current.onOpenNews?.()');
    expect(villageScene).toContain('guestLinesFor(d, guest.id)');
    expect(villageScene).toContain('renderWorkTransparentCanvas(payload, 96)');
    // 외부 손님 수 제한은 도메인 상수(MAX_VILLAGE_GUESTS=3)가 정한다
    expect(villageScene).not.toContain('GUEST_SPOTS[99]');
  });

  it('InteriorScreen/InteriorScene: 가게 안 동료 크루가 사정을 설명하는 소식 배너와 작품 전달 창이 있고, 착용 옷이 반영된다', () => {
    expect(interiorSrc).toContain('data-testid="interior-event-banner"');
    expect(interiorSrc).toContain('data-testid="interior-event-help-btn"');
    expect(interiorSrc).toContain('data-testid="interior-event-join-btn"');
    expect(interiorSrc).toContain('testId="interior-event-picker"');
    expect(interiorScene).toContain('wornLookOfResident(latest.current.data, playerResident)');
    expect(interiorScene).toContain('wornLookOfResident(latest.current.data, v.resident)');
    expect(interiorScene).toContain('wornKey');
  });

  it('AlbumScreen: 광장 전시 토글·주민에게 옷 입히기 UI 가 있고, resident 렌더러가 착용 옷을 그린다', () => {
    expect(albumSrc).toContain('data-testid="work-plaza-btn"');
    expect(albumSrc).toContain('data-testid="work-wear-section"');
    expect(albumSrc).toContain('data-testid={`wear-resident-${r.id}`}');
    expect(residentSrc).toContain('drawWornLook');
    expect(residentSrc).toContain('getResidentSprite(app: ResidentAppearance, happy = false, worn?: WornLook | null)');
    expect(residentSrc).toContain('drawFashionWorkImpl(lctx, worn.payload, S)');
    expect(css).toContain('.news-card {');
    expect(css).toContain('.interior-event-banner {');
    expect(css).toContain('.event-celebration-layer {');
    expect(css).toContain('.work-town-section {');
  });
});
