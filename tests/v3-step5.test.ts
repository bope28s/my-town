import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import {
  buildBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  createInitialGame,
  deleteWork,
  importBackupToData,
  migrateGameData,
  parseBackupText,
  validateBackupObject,
  applyFreeWork,
  updateProtagonistProfile,
} from '../src/domain/logic';
import {
  GROWTH_LEVELS,
  GROWTH_SCENERY,
  MAX_GROWTH_LEVEL,
  growthInfoOf,
  growthLevelOf,
  growthPointsOf,
  growthSceneryFor,
} from '../src/domain/villageGrowth';
import {
  MAX_MEMORY_ENTRIES,
  addMemoryEntry,
  memoryBookOf,
  syncVillageGrowth,
  updateMemoryEntry,
  workTokenOf,
} from '../src/domain/villageMemory';
import {
  acceptEventQuest,
  activeEventsOf,
  reportEventQuest,
  advanceEventsForWork,
  completeFinaleEvent,
  currentStepOf,
  ensureVillageEventsLegacy,
  eventsStateOf,
  applyGuestStamp,
} from '../src/domain/villageEvents';
import { crewOfShop, greeterOfShop, homeJobIdOf, isFreeProtagonist, playerJobIdOf, protagonistOf } from '../src/domain/firstJob';
import { crewPresetFor } from '../src/domain/crewPreset';
import { defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { buildObstacles, isWalkablePoint, isWaterAt, planWalk, BRIDGE_RECT } from '../src/domain/villageTerrain';
import { PLOT_LAYOUT, PLAYER_HOME, PLAZA, PLAZA_WALK, TOTO_PATH } from '../src/data/npc';
import { JOBS, VILLAGE_PLOT_IDS } from '../src/data/jobs';
import { guestDefOf } from '../src/data/guests';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import type {
  BakerWorkPayload,
  Building,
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

const FLORIST_OK: FloristWorkPayload = {
  kind: 'florist',
  style: 'bouquet',
  flower: 'rose',
  leaf: 'green',
  trimmed: 3,
  water: 0.7,
  waterLevel: 'perfect',
  wrap: 'cream',
  ribbon: 'lavender',
  card: 'heart',
};

const FASHION_OK: FashionWorkPayload = {
  kind: 'fashion',
  base: 'dress',
  strokes: [{ color: 'pink', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] }],
  patterns: [{ id: 'stars', x: 0.5, y: 0.45, color: 'yellow', size: 0.08 }],
  decos: [{ id: 'ribbon', x: 0.5, y: 0.4, scale: 1, rot: 0 }],
};

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(): GameData {
  return createFreeVillage(1, '새싹 마을', '하늘이', APP, 1000);
}

/** 무직 주인공 마을에 가게를 연다 (플롯·직업·크루 이름) */
function addShop(data: GameData, plotId: string, jobId: JobId, crewName = `${jobId} 친구`): GameData {
  const res = buildShopOnPlot(rich(data), plotId, jobId, undefined, { name: crewName, appearance: OTHER_APP }, 2000);
  expect(res.ok, `${jobId} 가게 열기`).toBe(true);
  return res.data;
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

afterEach(() => {
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('v3 5단계 ①: 무직 주인공 시작 + 건물별 전담 크루', () => {
  it('새 마을은 마을 이름과 무직 "마을 주인공"만으로 빈 광장(가게 0곳)에서 시작한다', () => {
    const g = freeVillage();
    expect(g.buildings).toEqual([]);
    expect(g.placements).toEqual([]);
    expect(g.village.startMode).toBe('empty');
    expect(g.village.growthLevel).toBe(1);
    const hero = protagonistOf(g)!;
    expect(hero.jobId).toBeNull();
    expect(hero.id).toBe(g.village.protagonistId);
    expect(hero.name).toBe('하늘이');
    expect(isFreeProtagonist(g)).toBe(true);
    expect(homeJobIdOf(g)).toBe('baker');
    // 첫걸음 추억 카드가 한 장 남는다
    const mem = memoryBookOf(g.village);
    expect(mem).toHaveLength(1);
    expect(mem[0].kind).toBe('start');
    expect(mem[0].title).toContain('새싹 마을');
    expect(mem[0].residents[0].name).toBe('하늘이');
    expect(checkInvariants(g)).toEqual([]);
  });

  it('첫 가게를 지으면(무료) 그 가게의 전담 크루가 함께 생기고, 주인공은 직업 없이 마을 대표로 남는다', () => {
    const g0 = freeVillage();
    const preset = crewPresetFor('florist', ['하늘이']);
    expect(preset.name).not.toBe('하늘이');
    const res = buildShopOnPlot(g0, 'p2', 'florist', '꽃송이 꽃집', preset, 2000);
    expect(res.ok).toBe(true);
    expect(res.cost).toBe(0);
    const g1 = res.data;
    expect(g1.buildings).toHaveLength(1);
    expect(g1.village.coins).toBe(g0.village.coins); // 첫 가게는 무료
    const hero = protagonistOf(g1)!;
    expect(hero.id).toBe(g0.village.protagonistId);
    expect(hero.jobId).toBeNull(); // 주인공은 여전히 무직 '마을 주인공'
    // 전담 크루가 1:1 로 생긴다
    const crew = crewOfShop(g1, 'florist')!;
    expect(crew).toBeDefined();
    expect(crew.id).not.toBe(hero.id);
    expect(crew.jobId).toBe('florist');
    expect(crew.name).toBe(preset.name);
    expect(crew.appearance.outfitStyle).toBe(preset.appearance.outfitStyle);
    // 이 가게를 맞이하는 크루는 주인공이 아니라 전담 크루
    expect(greeterOfShop(g1, 'florist')!.id).toBe(crew.id);
    expect(homeJobIdOf(g1)).toBe('florist'); // 주인공의 집 가게 = 처음 지은 가게
    expect(checkInvariants(g1)).toEqual([]);
  });

  it('무직 주인공도 꾸미기(이름·외형 변경)로 직업 없이 그대로 유지된다', () => {
    const g = freeVillage();
    const res = updateProtagonistProfile(g, { name: '별빛이', appearance: OTHER_APP }, 2500);
    expect(res.ok).toBe(true);
    const hero = protagonistOf(res.data)!;
    expect(hero.name).toBe('별빛이');
    expect(hero.appearance.outfitStyle).toBe(OTHER_APP.outfitStyle);
    expect(hero.jobId).toBeNull();
    expect(isFreeProtagonist(res.data)).toBe(true);
    expect(checkInvariants(res.data)).toEqual([]);
  });

  it('추천 프리셋은 가게 직업에 어울리는 옷·머리를 쓰고, 이미 있는 이름은 피한다', () => {
    const baker = crewPresetFor('baker', []);
    const vet = crewPresetFor('vet', []);
    expect(baker.appearance.outfitStyle).toBe('baker_chef');
    expect(vet.appearance.outfitStyle).toBe('vet_coat');
    expect(baker.appearance.hairStyle).not.toBe(vet.appearance.hairStyle);
    const avoided = crewPresetFor('baker', [baker.name]);
    expect(avoided.name).not.toBe(baker.name);
  });

  it('기존 세이브(주인공이 첫 가게 직업을 겸하던 저장)는 100% 호환된다', () => {
    // 빈 마을 1가게 시작 저장 (기존 방식)
    const legacy = createInitialGame(1, '초록빛 마을', 'vet', '하늘이', APP, 1000, undefined, { plotId: 'p3', startMode: 'empty' });
    expect(isFreeProtagonist(legacy)).toBe(false);
    expect(playerJobIdOf(legacy)).toBe('vet');
    expect(homeJobIdOf(legacy)).toBe('vet');
    // 첫 가게는 주인공이 그 가게를 겸한다(전담 크루 없음 → 주인공이 맞이)
    expect(crewOfShop(legacy, 'vet')).toBe(protagonistOf(legacy));
    expect(greeterOfShop(legacy, 'vet')!.id).toBe(protagonistOf(legacy)!.id);
    // 새 가게를 지으면 그 가게 전담 크루가 생기고 주인공은 그대로
    const grown = addShop(legacy, 'p1', 'baker', '보리');
    const hero = protagonistOf(grown)!;
    expect(hero.jobId).toBe('vet');
    expect(grown.village.protagonistId).toBe(hero.id);
    const bakerCrew = crewOfShop(grown, 'baker')!;
    expect(bakerCrew.id).not.toBe(hero.id);
    expect(bakerCrew.jobId).toBe('baker');
    expect(checkInvariants(grown)).toEqual([]);
    // 예전 4가게 시작 저장도 그대로 동작
    const full = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    expect(isFreeProtagonist(full)).toBe(false);
    expect(playerJobIdOf(full)).toBe('baker');
    expect(crewOfShop(full, 'baker')).toBe(protagonistOf(full));
    expect(migrateGameData(full, 2000).buildings).toHaveLength(4);
    expect(checkInvariants(full)).toEqual([]);
  });

  it('스토어: 새 마을 시작 → 빈 광장 → 추천 프리셋 [이대로 바로 열기] → [직접 꾸미기] 두 흐름 모두 동작한다', async () => {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
    resetStoreState();

    useGame.getState().beginNewGame(3);
    const d0 = useGame.getState().draft!;
    expect(d0.mode).toBe('new-village');
    expect(d0.appearance.outfitStyle).toBe(defaultAppearanceForProtagonist().outfitStyle);
    useGame.getState().updateDraft({ villageName: '몽글 마을' });
    useGame.getState().confirmVillage();
    expect(useGame.getState().screen).toBe('create-resident');
    useGame.getState().updateDraft({ residentName: '루리' });
    const created = await useGame.getState().createGame();
    expect(created).toBe(true);
    const data0 = useGame.getState().data!;
    expect(useGame.getState().screen).toBe('village');
    expect(data0.buildings).toHaveLength(0);
    expect(protagonistOf(data0)!.jobId).toBeNull();
    expect(protagonistOf(data0)!.name).toBe('루리');
    expect(data0.slot.slotId).toBe(3);

    // ① [이대로 바로 열기] — 빈터 p1 을 눌러 첫 가게(꽃집)를 추천 프리셋 크루와 연다
    useGame.getState().openBuildShop('p1');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p1');
    const okQuick = await useGame.getState().buildShopWithPreset('florist', '꽃향기 가게');
    expect(okQuick).toBe(true);
    const data1 = useGame.getState().data!;
    expect(data1.buildings).toHaveLength(1);
    expect(data1.buildings[0].jobId).toBe('florist');
    expect(data1.buildings[0].plotId).toBe('p1');
    const crew1 = crewOfShop(data1, 'florist')!;
    expect(crew1.name).toBe(crewPresetFor('florist', ['루리']).name);
    expect(crew1.id).not.toBe(protagonistOf(data1)!.id);
    expect(useGame.getState().screen).toBe('village');
    expect(useGame.getState().growthCelebration?.level).toBe(2);
    // 성장·개업 추억이 남는다
    const kinds1 = memoryBookOf(data1.village).map((e) => e.kind);
    expect(kinds1).toContain('shop');
    expect(kinds1).toContain('growth');
    // v2.2(Phase 1, D3-A): 건물을 지어도 자동 ! 부탁은 하나도 생기지 않는다
    expect(activeEventsOf(data1)).toHaveLength(0);

    // ② [직접 꾸미기] — 두 번째 가게(빵집)는 이름·외형을 바꿔 전담 크루를 만든다
    const richData = rich(data1, 500);
    await useGame.getState()._saveNow(richData);
    useGame.getState().openBuildShop('p2');
    useGame.getState().beginBuildShop('baker', '단맛 가게');
    expect(useGame.getState().screen).toBe('create-resident');
    const draft = useGame.getState().draft!;
    expect(draft.mode).toBe('new-shop');
    expect(draft.residentName).toBe(crewPresetFor('baker', ['루리', crew1.name]).name);
    useGame.getState().updateDraft({ residentName: '내친구', appearance: OTHER_APP });
    const okCustom = await useGame.getState().confirmBuildShop();
    expect(okCustom).toBe(true);
    const data2 = useGame.getState().data!;
    expect(data2.buildings).toHaveLength(2);
    const crew2 = crewOfShop(data2, 'baker')!;
    expect(crew2.name).toBe('내친구');
    expect(crew2.appearance.outfitStyle).toBe('overalls');
    expect(crew2.id).not.toBe(protagonistOf(data2)!.id);
    expect(useGame.getState().screen).toBe('village');
    expect(protagonistOf(data2)!.id).toBe(protagonistOf(data0)!.id);
    expect(checkInvariants(data2)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 5단계 ②: 마을 추억첩 (경량 스냅샷 · 삭제 보호 · 백업)', () => {
  it('첫 작품을 만들면 작품 스타일 토큰 스냅샷이 추억첩에 남고, 원본 작품을 지워도 그대로 보존된다', () => {
    let g = addShop(freeVillage(), 'p1', 'baker', '콩이');
    const first = applyFreeWork(g, BAKER_OK, '꿀 쿠키', 3000);
    expect(first.result.ok).toBe(true);
    g = first.data;
    const workId = first.workId!;
    const card = memoryBookOf(g.village).find((e) => e.kind === 'first-work')!;
    expect(card).toBeDefined();
    expect(card.title).toContain('꿀 쿠키');
    expect(card.work).not.toBeNull();
    expect(card.work!.jobId).toBe('baker');
    expect(card.work!.look).toBe('vanilla');
    expect(card.work!.colors).toEqual(['pink', 'vanilla', 'cream']);
    expect(card.residents.map((r) => r.name)).toEqual(expect.arrayContaining(['하늘이', '콩이']));
    expect(card.residents[0].appearance.outfitColor).toBe(APP.outfitColor);
    // 같은 직업의 두 번째 작품은 첫 작품 카드를 또 만들지 않는다
    const second = applyFreeWork(g, BAKER_OK, '별 쿠키', 3100);
    g = second.data;
    expect(memoryBookOf(g.village).filter((e) => e.kind === 'first-work')).toHaveLength(1);
    // 원본 작품 삭제 — 추억첩 카드와 스냅샷은 그대로 남는다
    const beforeCards = JSON.stringify(memoryBookOf(g.village));
    const after = deleteWork(g, workId, 4000);
    expect(after.works.some((w) => w.id === workId)).toBe(false);
    expect(JSON.stringify(memoryBookOf(after.village))).toBe(beforeCards);
    expect(memoryBookOf(after.village).find((e) => e.kind === 'first-work')!.work!.title).toBe('꿀 쿠키');
    expect(checkInvariants(after)).toEqual([]);
  });

  it('이벤트 완료·단골 달성도 추억첩에 기록되고, 참여 작품을 지워도 카드가 유지된다', () => {
    let g = addShop(freeVillage(), 'p1', 'baker', '콩이');
    g = ensureVillageEventsLegacy(g, 5000).data;
    let guard = 0;
    let completedGuestId: string | null = null;
    while (guard < 8) {
      guard += 1;
      let ev = activeEventsOf(g).find((e) => e.scope === 'main');
      if (!ev) break;
      // 라운드9: 부탁은 수락(active) 후 진행 → 다 해결하면 크루에게 보고(reportEventQuest)해야 완료·보상
      if (ev.status === 'available') {
        g = acceptEventQuest(g, ev.eventId, 5900 + guard).data;
        ev = activeEventsOf(g).find((e) => e.scope === 'main')!;
      }
      // 손님 단골 3회 달성 직전 상태로 맞춰 단골 카드도 함께 기록되게 한다
      if (ev.guestId) {
        completedGuestId = ev.guestId;
        if (ev.step === 0) {
          g = { ...g, village: { ...g.village, guestStamps: { ...(g.village.guestStamps ?? {}), [ev.guestId]: { stamps: 2, visits: 2 } } } };
        }
      }
      const st = currentStepOf(ev);
      if (!st) break;
      if (st.jobId === null) {
        const fin = completeFinaleEvent(g, ev.eventId, 6000 + guard);
        expect(fin.ok).toBe(true);
        g = fin.data;
        break;
      }
      const jid = st.jobId;
      const payload = jid === 'baker' ? BAKER_OK : jid === 'florist' ? FLORIST_OK : FASHION_OK;
      const workId = `w-ev-${guard}`;
      const work: Work = { id: workId, villageId: g.village.id, jobId: jid, type: 'free', title: `이벤트 작품 ${guard}`, payload: payload as unknown as Record<string, unknown>, createdAt: 6000 + guard, updatedAt: 6000 + guard, version: 1 };
      const adv = advanceEventsForWork({ ...g, works: [...g.works, work] }, { id: workId, title: work.title, jobId: jid }, 6000 + guard);
      g = adv.data;
      if (adv.readyEventId) {
        const rep = reportEventQuest(g, adv.readyEventId, 6000 + guard + 0.5);
        expect(rep.ok).toBe(true);
        expect(rep.completion).toBeTruthy();
        g = rep.data;
      }
    }
    const cards = memoryBookOf(g.village);
    const eventCards = cards.filter((e) => e.kind === 'event');
    expect(eventCards.length).toBeGreaterThan(0);
    expect(eventCards[0].work?.title ?? eventCards[0].title).toBeTruthy();
    if (completedGuestId && guestDefOf(completedGuestId)) {
      const reg = cards.find((e) => e.kind === 'regular');
      expect(reg).toBeDefined();
      expect(reg!.guestId).toBe(completedGuestId);
      expect(reg!.summary.length).toBeGreaterThan(0);
    }
    // 이벤트에 쓴 작품을 지워도 이벤트 카드 스냅샷은 남는다
    const withWorkCard = cards.find((e) => e.kind === 'event' && e.work);
    if (withWorkCard) {
      const snapshot = JSON.stringify(withWorkCard);
      const cleaned = deleteWork(g, withWorkCard.work!.title === '이벤트 작품 1' ? 'w-ev-1' : (g.works.find((w) => w.title === withWorkCard.work!.title)?.id ?? 'none'), 7000);
      expect(JSON.stringify(memoryBookOf(cleaned.village).find((e) => e.id === withWorkCard.id))).toBe(snapshot);
    }
    expect(checkInvariants(g)).toEqual([]);
  });

  it('추억첩은 최신 60장만 남기고(용량 보호), 제목·스티커를 바꿀 수 있다', () => {
    let g = freeVillage();
    for (let i = 0; i < MAX_MEMORY_ENTRIES + 12; i++) {
      g = addMemoryEntry(g, { kind: 'event', title: `추억 ${i}`, summary: `요약 ${i}`, createdAt: 10000 + i }, 10000 + i);
    }
    const book = memoryBookOf(g.village);
    expect(book).toHaveLength(MAX_MEMORY_ENTRIES);
    expect(book[0].title).toBe('추억 12'); // 오래된 카드부터 정리
    expect(book[book.length - 1].title).toBe(`추억 ${MAX_MEMORY_ENTRIES + 11}`);
    expect(new Set(book.map((e) => e.id)).size).toBe(book.length);
    const target = book[book.length - 1];
    const edited = updateMemoryEntry(g, target.id, { title: '우리들의 첫 축제', sticker: '⭐' }, 20000);
    const card = memoryBookOf(edited.village).find((e) => e.id === target.id)!;
    expect(card.title).toBe('우리들의 첫 축제');
    expect(card.sticker).toBe('⭐');
    // 스티커 떼기
    const off = updateMemoryEntry(edited, target.id, { sticker: null }, 20001);
    expect(memoryBookOf(off.village).find((e) => e.id === target.id)!.sticker).toBeNull();
    expect(checkInvariants(edited)).toEqual([]);
  });

  it('백업 내보내기·가져오기에 추억첩이 함께 오가고, 빈 광장(가게 0곳) 백업도 검증을 통과한다', () => {
    let g = addShop(freeVillage(), 'p1', 'fashion', '별이');
    g = applyFreeWork(g, FASHION_OK, '반짝 드레스', 3000).data;
    const backup = buildBackup(g, 9000);
    expect(backup.data.village.memoryBook?.length).toBeGreaterThan(0);
    const parsed = parseBackupText(JSON.stringify(backup), { targetSlotId: 2 });
    expect(parsed.ok, parsed.errors.join(', ')).toBe(true);
    const imported = importBackupToData(parsed.backup!, 2, 9100);
    expect(imported.village.memoryBook?.length).toBe(backup.data.village.memoryBook!.length);
    expect(imported.village.memoryBook!.some((e) => e.kind === 'first-work' && e.work?.title === '반짝 드레스')).toBe(true);
    expect(imported.village.memoryBook!.find((e) => e.kind === 'first-work')!.residents[0].name).toBe('하늘이');
    expect(checkInvariants(imported)).toEqual([]);
    // 빈 광장(가게 0곳) 백업도 유효하다
    const emptyBackup = buildBackup(freeVillage(), 9200);
    const emptyRes = validateBackupObject(JSON.parse(JSON.stringify(emptyBackup)), { targetSlotId: 2 });
    expect(emptyRes.ok, emptyRes.errors.join(', ')).toBe(true);
    const importedEmpty = importBackupToData(emptyRes.backup!, 2, 9300);
    expect(importedEmpty.buildings).toHaveLength(0);
    expect(importedEmpty.village.memoryBook?.[0].kind).toBe('start');
    // 잘못된 추억첩은 거절한다
    const bad = JSON.parse(JSON.stringify(backup));
    bad.data.village.memoryBook = [{ id: 'x', kind: 'bogus', title: 't', summary: 's', createdAt: 1 }];
    expect(validateBackupObject(bad).ok).toBe(false);
  });

  it('작품 스타일 토큰은 종류별 대표 토큰만 추린다', () => {
    const g = freeVillage();
    const t1 = workTokenOf({ jobId: 'florist', title: '봄 꽃다발', payload: FLORIST_OK as unknown as Record<string, unknown> })!;
    expect(t1.look).toBe('rose');
    expect(t1.colors).toEqual(['cream', 'lavender']);
    expect(t1.note).toBe('꽃다발');
    const t2 = workTokenOf({ jobId: 'fashion', title: '별 드레스', payload: FASHION_OK as unknown as Record<string, unknown> })!;
    expect(t2.look).toBe('dress');
    expect(t2.colors).toEqual(['pink', 'yellow']);
    expect(t2.note).toBe('꾸밈 2개');
    expect(g.village.name).toBe('새싹 마을');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 5단계 ③: 마을 성장 (광장 분수 · 꽃 화단 · 거리 노점 · 가로등 · 작은 무대 · 축제 배너)', () => {
  it('가게·완료 소식·단골이 쌓이면 성장 포인트와 단계가 오르고, 축하·추억첩에 기록된다', () => {
    // 1단계: 빈 광장
    let g = freeVillage();
    expect(growthLevelOf(g)).toBe(1);
    expect(growthPointsOf(g)).toBe(0);
    expect(growthSceneryFor(1)).toHaveLength(0);
    expect(g.village.memoryBook!.some((e) => e.kind === 'growth')).toBe(false);

    // 가게 1곳 → 2점 → 2단계 (분수 + 꽃 화단 2개)
    const res1 = buildShopOnPlot(g, 'p1', 'baker', undefined, { name: '콩이', appearance: OTHER_APP }, 2000);
    g = res1.data;
    expect(g.village.growthLevel).toBe(2);
    expect(growthLevelOf(g)).toBe(2);
    expect(growthInfoOf(g).def.title).toContain('분수');
    expect(growthSceneryFor(2).map((s) => s.kind).sort()).toEqual(['flowerbed', 'flowerbed', 'fountain']);
    const growthCards = memoryBookOf(g.village).filter((e) => e.kind === 'growth');
    expect(growthCards).toHaveLength(1);
    expect(growthCards[0].title).toContain('중앙 분수');

    // 가게 2곳(4점) + 완료 소식 2건(2점) = 6점 → 3단계 (노점 + 가로등 3개)
    g = addShop(g, 'p2', 'florist', '루루');
    expect(growthLevelOf(g)).toBe(2); // 4점
    g = { ...g, village: { ...g.village, completedEvents: ['ev-1', 'ev-2'] } };
    const sync3 = syncVillageGrowth(g, 3000);
    expect(sync3.leveledUp).toBe(true);
    expect(sync3.toLevel).toBe(3);
    g = sync3.data;
    expect(g.village.growthLevel).toBe(3);
    expect(growthLevelOf(g)).toBe(3);
    expect(growthSceneryFor(3).filter((s) => s.kind === 'stall')).toHaveLength(1);
    expect(growthSceneryFor(3).filter((s) => s.kind === 'lamp')).toHaveLength(3);
    const growthTitles = memoryBookOf(g.village).filter((e) => e.kind === 'growth').map((e) => e.title);
    expect(growthTitles).toHaveLength(2);
    expect(growthTitles[0]).toContain('중앙 분수');
    expect(growthTitles[1]).toContain('거리 노점');

    // 가게 3곳(6점) + 소식 3건(3점) + 단골 1명(2점) = 11점 → 4단계 (작은 무대 + 배너 2개)
    g = addShop(g, 'p3', 'fashion', '별이');
    expect(growthLevelOf(g)).toBe(3); // 6 + 2 = 8점
    const guest = Object.keys(g.village.guestStamps ?? {})[0] ?? 'guest-x';
    g = { ...g, village: { ...g.village, completedEvents: ['ev-1', 'ev-2', 'ev-3'], guestStamps: { [guest]: { stamps: 3, visits: 3, regular: true } } } };
    const sync4 = syncVillageGrowth(g, 4000);
    expect(sync4.leveledUp).toBe(true);
    expect(sync4.toLevel).toBe(MAX_GROWTH_LEVEL);
    g = sync4.data;
    expect(growthPointsOf(g)).toBe(11);
    expect(g.village.growthLevel).toBe(4);
    expect(growthInfoOf(g).next).toBeNull();
    expect(growthSceneryFor(4)).toHaveLength(GROWTH_SCENERY.length);
    expect(growthSceneryFor(4).map((s) => s.kind)).toEqual(expect.arrayContaining(['fountain', 'flowerbed', 'stall', 'lamp', 'stage', 'banner']));
    expect(growthSceneryFor(4).filter((s) => s.kind === 'banner')).toHaveLength(2);
    expect(memoryBookOf(g.village).filter((e) => e.kind === 'growth')).toHaveLength(3);
    expect(GROWTH_LEVELS.map((l) => l.points)).toEqual([0, 2, 6, 11]);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('단골이 늘어나도(applyGuestStamp 3회) 성장 동기화가 안전하고, 기존 세이브는 조용히 기준선만 잡는다', () => {
    // 기존 4가게 세이브(growthLevel 없음): 계산된 단계(가게 4곳 = 8점 → 3단계)를 기준선으로 조용히 저장하고 축하·추억은 만들지 않는다
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    expect(legacy.village.growthLevel).toBeUndefined();
    expect(growthLevelOf(legacy)).toBe(3);
    const synced = syncVillageGrowth(legacy, 2000);
    expect(synced.leveledUp).toBe(false);
    expect(synced.data.village.growthLevel).toBe(3);
    expect(memoryBookOf(synced.data.village).some((e) => e.kind === 'growth')).toBe(false);
    // 한 번 기준선이 잡히면 이후 같은 단계로는 축하하지 않는다
    expect(syncVillageGrowth(synced.data, 2100).leveledUp).toBe(false);
    // 단골 도장 3회 → regular 표시
    let g = addShop(freeVillage(), 'p1', 'baker', '콩이');
    for (let i = 0; i < 3; i++) g = applyGuestStamp(g, 'strawberry', { workTitle: '쿠키' }, 3000 + i).data;
    expect(GROWTH_SCENERY.some((s) => s.kind === 'stage')).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('성장 풍경은 기존 건물·빈터·시냇물·다리·광장 전시·안내 친구 걷기 경로와 겹치지 않는 안전한 자리에 있다', () => {
    // 10개 부지 전부에 가게가 서 있다고 가정한 장애물 상자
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
    const obstacles = buildObstacles(allBuilt);
    // 라운드12: 울타리 장애물(kind 'fence')이 함께 들어오므로 가게 상자만 센다
    expect(obstacles.filter((o) => o.kind === 'shop').length).toBe(VILLAGE_PLOT_IDS.length);

    const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    };
    const plazaSpots: Array<[number, number]> = [[1022, 910], [1078, 900], [966, 912]];
    // 라운드10 보정: 밑판 '타원 둘레' 기준 거리로 검사한다 (스프라이트 밑판은 rx≫ry 인 납작한 타원인데
    // 중심 한 점에서 rx+6 원을 재면 큰 분수·무대가 지나치게 멀리 밀려난다)
    const FOOT_GAP = 6;
    const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n: number): Array<[number, number]> =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number];
      });
    const orbit = ellipsePts(PLAZA_WALK.cx, PLAZA_WALK.cy, PLAZA_WALK.rx, PLAZA_WALK.ry, 180);

    for (const item of GROWTH_SCENERY) {
      // 1) 부지·건물 장애물 상자와 겹치지 않는다 (밑판 타원을 감싸는 상자 기준 — 장애물 상자 자체가
      //    건물 그림보다 바깥 여유를 가진 값이라 추가 여유는 두지 않는다)
      const box = { x0: item.x - item.rx, x1: item.x + item.rx, y0: item.y - item.ry, y1: item.y + item.ry };
      for (const o of obstacles) {
        const overlap = !(box.x1 <= o.x0 || box.x0 >= o.x1 || box.y1 <= o.y0 || box.y0 >= o.y1);
        expect(overlap, `${item.id} ↔ 장애물 (${o.kind} ${o.x0},${o.y0})`).toBe(false);
      }
      // 2) 시냇물·나무다리 위가 아니다
      expect(isWaterAt(item.x, item.y), `${item.id} 물 위`).toBe(false);
      const onBridge = item.x >= BRIDGE_RECT.x0 && item.x <= BRIDGE_RECT.x1 && item.y >= BRIDGE_RECT.y0 && item.y <= BRIDGE_RECT.y1;
      expect(onBridge, `${item.id} 다리 위`).toBe(false);
      // 3) 토토 돌길·미나 산책 타원·플레이어 기본 자리·광장 전시 자리에서 밑판 타원 둘레가 떨어져 있다
      const foot = ellipsePts(item.x, item.y, item.rx, item.ry, 96);
      let clearance = Infinity;
      for (let i = 0; i < TOTO_PATH.length - 1; i++) {
        for (const [fx, fy] of foot) {
          clearance = Math.min(clearance, segDist(fx, fy, TOTO_PATH[i][0], TOTO_PATH[i][1], TOTO_PATH[i + 1][0], TOTO_PATH[i + 1][1]));
        }
      }
      for (const [fx, fy] of foot) {
        for (const [ox, oy] of orbit) clearance = Math.min(clearance, Math.hypot(fx - ox, fy - oy));
        clearance = Math.min(clearance, Math.hypot(fx - PLAYER_HOME.x, fy - PLAYER_HOME.y));
        for (const [sx, sy] of plazaSpots) clearance = Math.min(clearance, Math.hypot(fx - sx, fy - sy) - 30);
      }
      expect(clearance, `${item.id} 걷기 경로·전시 자리와 밑판이 너무 가까움 (${clearance.toFixed(1)})`).toBeGreaterThanOrEqual(FOOT_GAP);
      // 4) 지도 안이고 광장 근처(기본 보기에서 보이는 범위)에 있다
      expect(item.x).toBeGreaterThan(PLAZA.cx - PLAZA.rx - 80);
      expect(item.x).toBeLessThan(PLAZA.cx + PLAZA.rx + 220);
      expect(item.y).toBeGreaterThan(PLAZA.cy - PLAZA.ry - 110);
      expect(item.y).toBeLessThan(PLAZA.cy + PLAZA.ry + 80);
    }
    // 라운드13 2단계(안 B) — 분수대는 새 배경의 원형 돌 광장(중심 1077,822) 안쪽 메달리온(1040,787) 한가운데에 서고,
    // 작은 무대·축제 배너는 광장 북쪽 돌판 위에 선다 (배경에 그려진 꽃 화단을 덮지 않는다)
    const STONE_PLAZA = { cx: 1077, cy: 822, rx: 355, ry: 200 };
    const inStonePlaza = (x: number, y: number): boolean => {
      const nx = (x - STONE_PLAZA.cx) / STONE_PLAZA.rx;
      const ny = (y - STONE_PLAZA.cy) / STONE_PLAZA.ry;
      return nx * nx + ny * ny <= 1;
    };
    const fountain = GROWTH_SCENERY.find((s) => s.kind === 'fountain')!;
    expect(Math.hypot(fountain.x - 1040, fountain.y - 787)).toBeLessThanOrEqual(8);
    for (const it of GROWTH_SCENERY.filter((s) => s.kind === 'stage' || s.kind === 'banner')) {
      expect(inStonePlaza(it.x, it.y), `${it.id} 광장 돌 원판 위`).toBe(true);
      expect(it.y, `${it.id} 광장 북쪽 가장자리`).toBeLessThan(720);
    }
    // 걷기 충돌: 성장 단계에 열린 분수·무대·노점은 걷기 장애물이 된다 (분수대 자리로는 걸어 들어가지 못하고 가장 가까운 가장자리에서 멈춘다)
    const obsLv1 = buildObstacles(allBuilt, 1);
    const obsLv2 = buildObstacles(allBuilt, 2);
    const obsLv4 = buildObstacles(allBuilt, 4);
    expect(obsLv1.filter((o) => o.kind === 'scenery')).toHaveLength(0);
    expect(obsLv2.filter((o) => o.kind === 'scenery')).toHaveLength(1);
    expect(obsLv4.filter((o) => o.kind === 'scenery')).toHaveLength(3);
    expect(obsLv4.some((o) => fountain.x >= o.x0 && fountain.x <= o.x1 && fountain.y >= o.y0 && fountain.y <= o.y1 && o.kind === 'scenery')).toBe(true);
    // 시작점은 전 부지를 지은 가상 마을에서도 걸을 수 있는 광장 서쪽(분수 왼쪽)
    const startPt = { x: 955, y: 760 };
    expect(isWalkablePoint(startPt.x, startPt.y, obsLv4)).toBe(true);
    const toFountain = planWalk(startPt, { x: fountain.x, y: fountain.y }, obsLv4);
    expect(toFountain.path.length).toBeGreaterThan(0);
    expect(toFountain.adjusted).toBeGreaterThan(0);
    const lastPt = toFountain.path[toFountain.path.length - 1];
    expect(isWalkablePoint(lastPt.x, lastPt.y, obsLv4)).toBe(true);
    expect(Math.hypot(lastPt.x - fountain.x, lastPt.y - fountain.y)).toBeGreaterThan(fountain.ry);
    // 분수대를 사이에 둔 반대편(광장 남동쪽)으로도 우회해서 걸어간다
    const acrossTarget = { x: 1220, y: 870 };
    expect(isWalkablePoint(acrossTarget.x, acrossTarget.y, obsLv4)).toBe(true);
    const across = planWalk(startPt, acrossTarget, obsLv4);
    expect(across.path.length).toBeGreaterThan(0);
    expect(across.adjusted).toBe(0);
    for (const pt of across.path) expect(isWalkablePoint(pt.x, pt.y, obsLv4)).toBe(true);
    // 2단계에서도 분수대 자리는 막혀 있다 (분수만 장애물)
    expect(isWalkablePoint(fountain.x, fountain.y, obsLv2)).toBe(false);
    expect(isWalkablePoint(fountain.x, fountain.y, obsLv1)).toBe(true);
    // 풍경끼리도 밑판이 겹치지 않는다
    for (let i = 0; i < GROWTH_SCENERY.length; i++) {
      for (let j = i + 1; j < GROWTH_SCENERY.length; j++) {
        const a = GROWTH_SCENERY[i];
        const b = GROWTH_SCENERY[j];
        const apart = Math.abs(a.x - b.x) >= a.rx + b.rx || Math.abs(a.y - b.y) >= a.ry + b.ry;
        expect(apart, `${a.id} ↔ ${b.id} 겹침`).toBe(true);
      }
    }
    // 각 단계는 필요한 풍경만 차례로 연다
    expect(growthSceneryFor(1).length).toBe(0);
    expect(growthSceneryFor(2).every((s) => s.level <= 2)).toBe(true);
    expect(growthSceneryFor(3).filter((s) => s.level === 3).length).toBe(4);
    expect(growthSceneryFor(4).filter((s) => s.level === 4).length).toBe(3);
    // 직업 목록의 부지 좌표와 풍경 좌표가 같은 마을 안에 있다 (참조 확인)
    expect(JOBS.length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(PLOT_LAYOUT)).toHaveLength(10);
  });

  it('이벤트 완료로도 성장 단계가 오르면 completion.growthLevel 이 전해진다', () => {
    // 가게 1곳(2점) + 주문 1건(첫 작품) → 소식 완료 1건(1점)… 두 번째 가게 없이 이벤트 4건이면 6점 → 3단계
    let g = addShop(freeVillage(), 'p1', 'baker', '콩이');
    expect(g.village.growthLevel).toBe(2);
    g = { ...g, village: { ...g.village, completedEvents: ['a', 'b', 'c'] } }; // 2 + 3 = 5점 (아직 2단계)
    g = ensureVillageEventsLegacy(g, 5000).data;
    let lastCompletion: { growthLevel?: number } | null = null;
    let guard = 0;
    while (guard < 6) {
      guard += 1;
      let ev = activeEventsOf(g).find((e) => e.scope === 'main');
      if (!ev) break;
      if (ev.status === 'available') {
        g = acceptEventQuest(g, ev.eventId, 5900 + guard).data;
        ev = activeEventsOf(g).find((e) => e.scope === 'main')!;
      }
      const st = currentStepOf(ev);
      if (!st || st.jobId === null) break;
      const wid = `w-g-${guard}`;
      const work: Work = { id: wid, villageId: g.village.id, jobId: 'baker', type: 'free', title: `성장 쿠키 ${guard}`, payload: BAKER_OK as unknown as Record<string, unknown>, createdAt: 6000 + guard, updatedAt: 6000 + guard, version: 1 };
      const adv = advanceEventsForWork({ ...g, works: [...g.works, work] }, { id: wid, title: work.title, jobId: 'baker' }, 6000 + guard);
      g = adv.data;
      if (adv.readyEventId) {
        const rep = reportEventQuest(g, adv.readyEventId, 6000 + guard + 0.2);
        expect(rep.ok).toBe(true);
        lastCompletion = rep.completion ?? null;
        g = rep.data;
      }
      if (g.village.growthLevel && g.village.growthLevel >= 3) break;
    }
    expect(g.village.growthLevel).toBe(3);
    expect(lastCompletion?.growthLevel).toBe(3);
    expect(growthInfoOf(g).level).toBe(3);
    expect(eventsStateOf(g.village).events.some((e) => e.status === 'done')).toBe(true);
  });
});
