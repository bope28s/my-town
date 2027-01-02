import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import {
  applyFreeWork,
  buildBackup,
  buildCompactBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  importBackupToData,
  makeFirstMissionForJob,
  migrateGameData,
  parseBackupText,
  sanitizeWorkPayload,
  validateBackupObject,
  validateConditionsForJob,
  evaluateConditionsForJob,
} from '../src/domain/logic';
import { crewOfShop } from '../src/domain/firstJob';
import {
  STAR_FESTIVAL,
  STAR_FESTIVAL_MIN_SHOPS,
  activeEventsOf,
  applyGuestStamp,
  buildMainEvent,
  buildSurpriseEvent,
  ensureVillageEventsLegacy,
  eventsStateOf,
  isStarFestivalEvent,
  isWorkKindJob,
} from '../src/domain/villageEvents';
import { memoryBookOf, workTokenOf } from '../src/domain/villageMemory';
import { memoryWorkView } from '../src/render/memoryToken';
import {
  FIRST_TEACHER_ORDER,
  TEACHER_BUBBLES,
  TEACHER_BUBBLE_BY_ID,
  TEACHER_COVERS,
  TEACHER_COVER_BY_ID,
  TEACHER_CUTS,
  TEACHER_EVENTS,
  TEACHER_HEROES,
  TEACHER_HERO_BY_ID,
  TEACHER_ORDER_POOL,
  TEACHER_PLACES,
  TEACHER_PLACE_BY_ID,
  TEACHER_RIBBONS,
  TEACHER_RIBBON_BY_ID,
  TEACHER_SLOTS_PER_CUT,
  TEACHER_STICKERS,
  TEACHER_STICKER_BY_ID,
  TEACHER_STICKER_SLOTS,
  buildTeacherStoryLines,
  completeTeacherConditions,
  emptyTeacherPayload,
  evaluateTeacherCondition,
  evaluateTeacherOrder,
  isTeacherDecorated,
  rollTeacherStory,
  sanitizeTeacherPayload,
  suggestTeacherTitle,
  suggestTeacherTitles,
  teacherBubblesForCut,
  teacherColors,
  teacherStickerCount,
  validateTeacherConditions,
} from '../src/data/teacher';
import { DEFAULT_LAYOUTS, DEFAULT_TEACHER_LAYOUT, ITEM_BY_ID as CATALOG_BY_ID, JOB_DISPLAY_ITEM, JOB_EQUIPMENT_IDS, ROOM_SHELL_BY_JOB, DEFAULT_THEME_BY_JOB as ROOM_THEME_BY_JOB } from '../src/data/catalog';
import { GROWABLE_JOB_IDS, JOB_BY_ID, SHOP_BUILD_COSTS, TEACHER_CREW_NAME, isOpenJob, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import { GUEST_POOL, STARTER_GUEST_IDS, guestDefOf } from '../src/data/guests';
import { crewPresetFor } from '../src/domain/crewPreset';
import { CREW_LOOKS, defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { jobAssetPaths, CORE_ASSET_PATHS } from '../src/assets';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type { GameData, JobId, MissionCondition, ResidentAppearance, SlotId, TeacherStickerId, TeacherWorkPayload, Work } from '../src/domain/types';
import { PLAYER_HOME, PLOT_LAYOUT } from '../src/data/npc';
import { buildObstacles, isWalkablePoint, isWaterAt, planWalk } from '../src/domain/villageTerrain';

const ROOT = path.resolve(process.cwd());
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 1~3단계를 끝까지 마친 '꼬물이의 반짝 열쇠 동화' (아기 용 + 잃어버린 열쇠 + 별 스티커 + 말풍선 + 표지) */
function dragonKeyPayload(over: Partial<TeacherWorkPayload> = {}): TeacherWorkPayload {
  return sanitizeTeacherPayload({
    kind: 'teacher',
    hero: 'dragon',
    place: 'cabin',
    event: 'lostkey',
    stickers: [
      { cut: 0, slot: 0, id: 'star' },
      { cut: 1, slot: 2, id: 'key' },
      { cut: 2, slot: 5, id: 'heart' },
    ],
    bubbles: ['hello', 'wow', 'happy'],
    bubbleSide: ['left', 'right', 'left'],
    cover: 'linen',
    ribbon: 'red',
    coverSticker: 'star',
    titleIdx: 0,
    ...over,
  });
}

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(name = '무지개 마을'): GameData {
  return createFreeVillage(1, name, '하늘이', defaultAppearanceForProtagonist(), 1000);
}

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
describe('신규 직업 ② 교사 — 직업·크루·가게·가구 등록', () => {
  it('교사 직업이 9번째로 등록되고 무지개 학교·전담 크루 초롱이 붙는다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    const job = JOB_BY_ID.teacher;
    expect(job.name).toBe('교사');
    expect(job.buildingName).toBe('무지개 학교');
    expect(job.emoji).toBe('📖');
    expect(job.engine).toBe('A');
    expect(job.playable).toBe(true);
    expect(isOpenJob('teacher')).toBe(true);
    expect(job.plotId).toBe('p9');
    expect(job.unlockLabel).toBe('영업 중');
    expect(job.futureNote).toBeUndefined();
    // 잠긴 직업 1종(소방관)만 남았다 — 마지막 남은 빈터 p8 은 호텔리어 자리였고 이제 영업 중이다
    const locked = ['firefighter'];
    for (const id of locked) expect(JOB_BY_ID[id as JobId].playable, id).toBe(false);
    expect(JOB_BY_ID.hotelier.playable).toBe(true);
    expect(JOB_BY_ID.hotelier.plotId).toBe('p8');
    // 10개 가게는 10개의 서로 다른 부지
    const plots = GROWABLE_JOB_IDS.map((j) => JOB_BY_ID[j].plotId);
    expect(new Set(plots).size).toBe(10);
    expect(plots).toContain('p9');
    expect(plots).toContain('p8');
    // 비용 10단계
    expect(SHOP_BUILD_COSTS).toHaveLength(10);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer'])).toEqual(['teacher', 'hotelier']);
    // 전담 크루 '초롱' — 다른 8크루 이름·외형 조합과 겹치지 않는다
    expect(TEACHER_CREW_NAME).toBe('초롱');
    expect(crewPresetFor('teacher').name).toBe('초롱');
    expect(crewPresetFor('teacher').tagline).toBe(CREW_LOOKS.teacher.tagline);
    expect(CREW_LOOKS.teacher).toMatchObject({ hairStyle: 'bun', hairColor: '#8A5E45', outfitStyle: 'hoodie', outfitColor: '#E3CB97' });
    expect(CREW_LOOKS.teacher.accessories).toEqual({ face: 'glasses', bag: 'bag' });
    const app = defaultAppearanceForJob('teacher');
    expect(app.hairStyle).toBe('bun');
    expect(app.outfitStyle).toBe('hoodie');
    expect(app.outfitColor).toBe('#E3CB97');
    expect(app.accessory).toBe('glasses');
    expect(GROWABLE_JOB_IDS.filter((j) => j !== 'teacher').map((j) => crewPresetFor(j).name)).not.toContain('초롱');
  });

  it('교사 전용 가구 4종(칠판·동화 책꽂이·그림책 책상·인형극 무대)과 기본 방 배치·방 셸이 있다', () => {
    expect(CATALOG_BY_ID.chalkboard).toMatchObject({ name: '칠판', category: 'equipment', size: { w: 1, h: 1 } });
    expect(CATALOG_BY_ID.story_shelf).toMatchObject({ name: '동화 책꽂이', category: 'equipment', size: { w: 1, h: 1 } });
    expect(CATALOG_BY_ID.story_desk).toMatchObject({ name: '그림책 책상', category: 'equipment', size: { w: 2, h: 1 } });
    expect(CATALOG_BY_ID.puppet_stage).toMatchObject({ name: '인형극 무대', category: 'decor', cost: 35, unlockRule: 'shop' });
    expect(JOB_DISPLAY_ITEM.teacher).toBe('story_desk');
    expect(JOB_EQUIPMENT_IDS.teacher).toEqual(['chalkboard', 'story_shelf', 'story_desk']);
    expect(ROOM_SHELL_BY_JOB.teacher).toBe('room/room-teacher.jpg');
    expect(ROOM_THEME_BY_JOB.teacher).toEqual({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(DEFAULT_LAYOUTS.teacher).toBe(DEFAULT_TEACHER_LAYOUT);
    // 기본 배치 — 13점, 서로 겹치지 않고 모두 9×5 격자 안 · 교사 설비 3종 + 인형극 무대 포함
    expect(DEFAULT_TEACHER_LAYOUT.length).toBe(13);
    const used = new Set<string>();
    for (const p of DEFAULT_TEACHER_LAYOUT) {
      const item = CATALOG_BY_ID[p.itemId];
      expect(item, p.itemId).toBeTruthy();
      const surface = p.surfaceId === 'wall' ? 'wall' : 'floor';
      expect(item.allowedSurfaces, p.itemId).toContain(surface);
      if (p.surfaceId !== 'wall') {
        for (let dx = 0; dx < item.size.w; dx++) {
          for (let dy = 0; dy < item.size.h; dy++) {
            const key = `${p.x + dx},${p.y + dy}`;
            expect(used.has(key), `겹침 ${p.itemId}@${key}`).toBe(false);
            used.add(key);
            expect(p.x + dx).toBeLessThan(9);
            expect(p.y + dy).toBeLessThan(5);
          }
        }
      }
    }
    for (const id of ['chalkboard', 'story_shelf', 'story_desk', 'puppet_stage']) expect(DEFAULT_TEACHER_LAYOUT.some((p) => p.itemId === id), id).toBe(true);
  });

  it('무지개 학교 문 앞까지 주인공이 걸어갈 수 있다 (남서 마당 p9 · 개울 서쪽)', () => {
    let g = freeVillage();
    g = addShop(g, 'p1', 'baker', '콩이');
    g = addShop(g, 'p2', 'florist', '루루');
    g = addShop(g, 'p5', 'farmer', '단비');
    g = addShop(g, 'p7', 'composer', '도레미');
    g = addShop(g, 'p10', 'stargazer', '루나');
    g = addShop(g, 'p9', 'teacher', '초롱');
    const obs = buildObstacles(g.buildings, 1);
    // 게임의 문 앞 좌표(doorFrontOf)와 같은 후보 순서 — p9(345,1139) 문 앞은 남서 마당 아래 디딤돌 위 (345,1181)
    const d = PLOT_LAYOUT.p9;
    expect(d).toMatchObject({ id: 'p9', x: 345, y: 1139 });
    const cands: Array<[number, number]> = [[d.x, d.y + 42], [d.x - 26, d.y + 46], [d.x + 26, d.y + 46], [d.x, d.y + 60], [d.x - 56, d.y + 46], [d.x + 56, d.y + 46]];
    const door = cands.find(([cx, cy]) => isWalkablePoint(cx, cy, obs));
    expect(door).toEqual([345, 1181]);
    const plan = planWalk(PLAYER_HOME, { x: door![0], y: door![1] }, obs);
    expect(plan.path.length).toBeGreaterThan(1);
    const end = plan.path[plan.path.length - 1];
    expect(Math.hypot(end.x - door![0], end.y - door![1])).toBeLessThan(4);
    // 광장에서 개울을 건너지 않고 걸어간다 (p9 는 광장 서남쪽 같은 땅)
    expect(isWaterAt(end.x, end.y)).toBe(false);
    let cur: { x: number; y: number } = PLAYER_HOME;
    for (const pt of plan.path) {
      expect(isWalkablePoint(pt.x, pt.y, obs)).toBe(true);
      cur = pt;
    }
    expect(cur).toBeTruthy();
    expect(checkInvariants(g)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('교사 데이터 — 동화 카드·스티커·말풍선·표지', () => {
  it('주인공 4종 · 장소 4종 · 반짝 사건 4종 · 표지 3종 · 리본 4종 · 스티커 9종 · 말풍선 9종이 모두 유효하다', () => {
    expect(TEACHER_HEROES.map((h) => h.id)).toEqual(['dragon', 'rabbit', 'squirrel', 'cat']);
    expect(TEACHER_HEROES.map((h) => h.name)).toEqual(['아기 용', '달 토끼', '모험 다람쥐', '별 고양이']);
    expect(TEACHER_PLACES.map((p) => p.id)).toEqual(['cabin', 'cloud', 'train', 'hill']);
    expect(TEACHER_PLACES.map((p) => p.name)).toEqual(['숲속 오두막', '구름 위 섬', '밤하늘 열차', '무지개 언덕']);
    expect(TEACHER_EVENTS.map((e) => e.id)).toEqual(['lostkey', 'footprint', 'singingflower', 'windletter']);
    expect(TEACHER_EVENTS.map((e) => e.name)).toEqual(['잃어버린 열쇠', '수상한 발자국', '노래하는 꽃', '바람에 날린 편지']);
    expect(TEACHER_COVERS.map((c) => c.id)).toEqual(['linen', 'pastel', 'gold']);
    expect(TEACHER_COVERS.map((c) => c.name)).toEqual(['린넨 양장', '파스텔 노트', '금박 동화책']);
    expect(TEACHER_RIBBONS.map((r) => r.id)).toEqual(['red', 'gold', 'mint', 'lavender']);
    expect(TEACHER_STICKERS.map((s) => s.id)).toEqual(['key', 'star', 'umbrella', 'heart', 'letter', 'note', 'lantern', 'flower', 'rainbow']);
    expect(TEACHER_STICKERS.every((s) => fs.existsSync(path.resolve(ROOT, 'public/assets', s.asset)))).toBe(true);
    expect(TEACHER_HEROES.every((h) => fs.existsSync(path.resolve(ROOT, 'public/assets', h.asset)))).toBe(true);
    expect(TEACHER_PLACES.every((p) => fs.existsSync(path.resolve(ROOT, 'public/assets', p.asset)))).toBe(true);
    // 말풍선 — 컷마다 3개씩 9개
    expect(TEACHER_BUBBLES).toHaveLength(9);
    for (const cut of [0, 1, 2] as const) {
      expect(teacherBubblesForCut(cut)).toHaveLength(3);
      expect(teacherBubblesForCut(cut).every((b) => b.cut === cut && b.text.length > 2)).toBe(true);
    }
    expect(TEACHER_BUBBLE_BY_ID.hello.cut).toBe(0);
    expect(TEACHER_BUBBLE_BY_ID.wow.cut).toBe(1);
    expect(TEACHER_BUBBLE_BY_ID.happy.cut).toBe(2);
    // 3컷 이름 · 스티커 자리 6곳 (정규화 좌표)
    expect(TEACHER_CUTS.map((c) => c.name)).toEqual(['시작', '사건', '결말']);
    expect(TEACHER_STICKER_SLOTS).toHaveLength(6);
    expect(TEACHER_SLOTS_PER_CUT).toBe(6);
    for (const s of TEACHER_STICKER_SLOTS) {
      expect(s.x).toBeGreaterThan(0.05);
      expect(s.x).toBeLessThan(0.95);
      expect(s.y).toBeGreaterThan(0.2);
      expect(s.y).toBeLessThan(0.95);
    }
    // 같은 자리 중복 없음
    expect(new Set(TEACHER_STICKER_SLOTS.map((s) => `${s.x},${s.y}`)).size).toBe(6);
  });

  it('3줄 동화 문장 — 64가지 조합마다 서로 다른 3줄 이야기를 만들고 고른 이름이 들어간다', () => {
    const seen = new Set<string>();
    for (const h of TEACHER_HEROES) {
      for (const p of TEACHER_PLACES) {
        for (const e of TEACHER_EVENTS) {
          const lines = buildTeacherStoryLines({ hero: h.id, place: p.id, event: e.id });
          expect(lines).toHaveLength(3);
          expect(lines[0]).toContain(h.call);
          expect(lines[0]).toContain(p.lead.slice(0, 4));
          expect(lines[1].length).toBeGreaterThan(10);
          expect(lines[2].length).toBeGreaterThan(10);
          expect(lines.every((l) => l.trim().length > 8 && !l.includes('{'))).toBe(true);
          seen.add(lines.join('|'));
        }
      }
    }
    expect(seen.size).toBe(64);
  });

  it('제목 카드 4안 — 조합마다 4개의 서로 다른 제목이 나오고, titleIdx 로 고른 제목이 정해진다', () => {
    for (const h of TEACHER_HEROES) {
      for (const e of TEACHER_EVENTS) {
        const titles = suggestTeacherTitles({ hero: h.id, place: 'cabin', event: e.id });
        expect(titles).toHaveLength(4);
        expect(new Set(titles).size).toBe(4);
        expect(titles.every((t) => t.length > 3 && t.length <= 18)).toBe(true);
      }
    }
    const t0 = suggestTeacherTitles({ hero: 'dragon', place: 'cabin', event: 'lostkey' });
    expect(t0[0]).toBe('꼬물이의 반짝 열쇠');
    expect(t0[1]).toBe('숲속 오두막의 비밀');
    expect(suggestTeacherTitle({ hero: 'dragon', place: 'cabin', event: 'lostkey', titleIdx: 0 })).toBe(t0[0]);
    expect(suggestTeacherTitle({ hero: 'dragon', place: 'cabin', event: 'lostkey', titleIdx: 3 })).toBe(t0[3]);
    expect(suggestTeacherTitle({ hero: 'dragon', place: 'cabin', event: 'lostkey', titleIdx: 99 })).toBe(t0[3]);
    expect(suggestTeacherTitles({ hero: 'rabbit', place: 'hill', event: 'singingflower' }).some((t) => t.includes('방울이'))).toBe(true);
  });

  it('무작위 이야기 — 주인공·장소·사건이 모두 나오고, 정해 둔 카드(주문 조건)는 그대로 지킨다', () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const heroes = new Set<string>();
    const places = new Set<string>();
    const events = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const r = rollTeacherStory(rand);
      heroes.add(r.hero);
      places.add(r.place);
      events.add(r.event);
    }
    expect(heroes.size).toBe(4);
    expect(places.size).toBe(4);
    expect(events.size).toBe(4);
    const forced = rollTeacherStory(rand, { hero: 'cat', event: 'windletter' });
    expect(forced.hero).toBe('cat');
    expect(forced.event).toBe('windletter');
    expect(TEACHER_PLACE_BY_ID[forced.place]).toBeTruthy();
  });

  it('작품 페이로드 정리 — 이상한 값은 기본값으로, 스티커·말풍선·표지·제목을 정리한다', () => {
    const p = sanitizeTeacherPayload({
      kind: 'teacher',
      hero: 'cat',
      place: 'train',
      event: 'windletter',
      stickers: [
        { cut: 0, slot: 1, id: 'heart' },
        { cut: 0, slot: 1, id: 'star' }, // 같은 자리 중복 → 첫 번째만
        { cut: 5 as never, slot: 0, id: 'star' }, // 잘못된 컷
        { cut: 1, slot: 9, id: 'star' }, // 잘못된 자리
        { cut: 2, slot: 3, id: 'nope' as never }, // 잘못된 스티커
      ],
      bubbles: ['hello', 'happy', 'curious'], // happy 는 2컷용 → 1컷 자리에서 걸러짐, curious 는 0컷용 → 2컷에서 걸러짐
      bubbleSide: ['right', 'dunno' as never, 'left'],
      cover: 'gold',
      ribbon: 'mint',
      coverSticker: 'rainbow',
      titleIdx: 2.6,
    });
    expect(p.hero).toBe('cat');
    expect(p.place).toBe('train');
    expect(p.event).toBe('windletter');
    expect(p.stickers).toEqual([{ cut: 0, slot: 1, id: 'heart' }]);
    expect(p.bubbles).toEqual(['hello', null, null]);
    expect(p.bubbleSide).toEqual(['right', 'left', 'left']);
    expect(p.cover).toBe('gold');
    expect(p.ribbon).toBe('mint');
    expect(p.coverSticker).toBe('rainbow');
    expect(p.titleIdx).toBe(2);
    const wrong = sanitizeTeacherPayload({ hero: 'nope', place: 'nope', event: 'nope', cover: 'nope', ribbon: 'nope', coverSticker: 'nope', titleIdx: -3, stickers: 'x' as never } as unknown as Partial<TeacherWorkPayload>);
    expect(wrong).toMatchObject({ kind: 'teacher', hero: 'dragon', place: 'cabin', event: 'lostkey', stickers: [], bubbles: [null, null, null], bubbleSide: ['left', 'left', 'left'], cover: 'linen', ribbon: 'red', coverSticker: 'none', titleIdx: 0 });
    expect(emptyTeacherPayload()).toMatchObject({ kind: 'teacher', hero: 'dragon', place: 'cabin', event: 'lostkey', stickers: [], cover: 'linen' });
    // 마법사 앨범·저장용 공통 정리
    const viaLogic = sanitizeWorkPayload(p as never) as TeacherWorkPayload;
    expect(viaLogic).toEqual(p);
    expect(teacherStickerCount(p)).toBe(1);
    expect(isTeacherDecorated(p)).toBe(true);
    expect(isTeacherDecorated(emptyTeacherPayload())).toBe(false);
    expect(isTeacherDecorated(sanitizeTeacherPayload({ stickers: [{ cut: 0, slot: 0, id: 'star' }] }))).toBe(false); // 말풍선 없음
    expect(teacherColors(dragonKeyPayload())).toEqual([TEACHER_COVER_BY_ID.linen.base, TEACHER_RIBBON_BY_ID.red.hex, TEACHER_HERO_BY_ID.dragon.color]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('교사 주문 — 첫 주문 「꼬물이의 반짝 열쇠 동화」와 주문 보관함 14건', () => {
  it('첫 주문은 아기 용 + 잃어버린 열쇠 사건이고, 조건 1~2개·유효한 값만 쓴다', () => {
    expect(FIRST_TEACHER_ORDER.templateId).toBe('teacher-first');
    expect(FIRST_TEACHER_ORDER.title).toBe('꼬물이의 반짝 열쇠 동화');
    expect(FIRST_TEACHER_ORDER.conditions.map((c) => `${c.key}=${c.value}`)).toEqual(['hero=dragon', 'event=lostkey']);
    expect(FIRST_TEACHER_ORDER.reward).toEqual({ coins: 35, xp: 20 });
    expect(validateTeacherConditions(FIRST_TEACHER_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('teacher', FIRST_TEACHER_ORDER.conditions)).toBe(true);

    expect(TEACHER_ORDER_POOL).toHaveLength(14);
    expect(new Set(TEACHER_ORDER_POOL.map((t) => t.templateId)).size).toBe(14);
    expect(new Set([FIRST_TEACHER_ORDER, ...TEACHER_ORDER_POOL].map((t) => t.title)).size).toBe(15);
    for (const t of TEACHER_ORDER_POOL) {
      expect(validateTeacherConditions(t.conditions), t.templateId).toBe(true);
      expect(t.fromName.length, t.templateId).toBeGreaterThan(0);
      expect(t.reward.coins, t.templateId).toBeGreaterThan(0);
    }
    // 주문 조건 종류가 다양하다 (주인공·장소·사건·표지·리본·스티커·표지 스티커·말풍선)
    const keys = new Set<string>();
    for (const t of [FIRST_TEACHER_ORDER, ...TEACHER_ORDER_POOL]) for (const c of t.conditions) keys.add(c.key);
    expect(keys).toEqual(new Set(['hero', 'place', 'event', 'cover', 'ribbon', 'sticker', 'coverSticker', 'bubble']));
    // 잘못된 조건은 거른다
    expect(validateTeacherConditions([])).toBe(false);
    expect(validateTeacherConditions([{ key: 'hero', label: 'x', hint: '' }, { key: 'place', label: 'x', hint: '' }, { key: 'event', label: 'x', hint: '' }] as MissionCondition[])).toBe(false);
    expect(validateTeacherConditions([{ key: 'hero', label: 'x', hint: '', value: 'unicorn' }] as MissionCondition[])).toBe(false);
    expect(validateTeacherConditions([{ key: 'coverSticker', label: 'x', hint: '', value: 'nope' }] as MissionCondition[])).toBe(false);
    expect(validateTeacherConditions([{ key: 'unknown', label: 'x', hint: '', value: 'a' }] as MissionCondition[])).toBe(false);
    expect(validateTeacherConditions([{ key: 'cover:gold', label: 'x', hint: '' }] as MissionCondition[])).toBe(true);
  });

  it('조건 판정 — 만족·불만족을 맞게 가리고, 빠른 완성은 모든 주문 템플릿을 한 번에 통과한다', () => {
    const ok = dragonKeyPayload();
    const checks = evaluateTeacherOrder(FIRST_TEACHER_ORDER.conditions, ok);
    expect(checks.every((c) => c.met)).toBe(true);
    expect(evaluateConditionsForJob('teacher', FIRST_TEACHER_ORDER.conditions, ok as never).every((c) => c.met)).toBe(true);
    // 주인공이 다르면 실패
    const cat = dragonKeyPayload({ hero: 'cat' });
    expect(evaluateTeacherOrder(FIRST_TEACHER_ORDER.conditions, cat).map((c) => c.met)).toEqual([false, true]);
    // 스티커·말풍선·표지 스티커·표지 조건
    expect(evaluateTeacherCondition({ key: 'sticker', label: '', hint: '', value: 'key' } as MissionCondition, ok)).toBe(true);
    expect(evaluateTeacherCondition({ key: 'sticker', label: '', hint: '', value: 'umbrella' } as MissionCondition, ok)).toBe(false);
    expect(evaluateTeacherCondition({ key: 'sticker', label: '', hint: '' } as MissionCondition, emptyTeacherPayload())).toBe(false);
    expect(evaluateTeacherCondition({ key: 'bubble', label: '', hint: '', value: 'true' } as MissionCondition, ok)).toBe(true);
    expect(evaluateTeacherCondition({ key: 'bubble', label: '', hint: '' } as MissionCondition, emptyTeacherPayload())).toBe(false);
    expect(evaluateTeacherCondition({ key: 'coverSticker', label: '', hint: '', value: 'none' } as MissionCondition, emptyTeacherPayload())).toBe(true);
    expect(evaluateTeacherCondition({ key: 'cover:gold', label: '', hint: '' } as MissionCondition, dragonKeyPayload({ cover: 'gold' }))).toBe(true);
    expect(evaluateTeacherCondition({ key: 'ribbon:mint', label: '', hint: '' } as MissionCondition, dragonKeyPayload({ ribbon: 'mint' }))).toBe(true);
    expect(evaluateTeacherCondition({ key: 'place:hill', label: '', hint: '' } as MissionCondition, dragonKeyPayload())).toBe(false);

    // 모든 주문 템플릿: 빠른 완성 → 조건 전부 통과·2단계 최소 꾸미기 충족·페이로드 정리 유효
    for (const t of [FIRST_TEACHER_ORDER, ...TEACHER_ORDER_POOL]) {
      const start = emptyTeacherPayload();
      const done = completeTeacherConditions(start, t.conditions);
      expect(evaluateTeacherOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      expect(isTeacherDecorated(done), t.templateId).toBe(true);
      expect(done.stickers.length, t.templateId).toBeGreaterThanOrEqual(1);
      expect(done.bubbles.some(Boolean), t.templateId).toBe(true);
      expect(sanitizeTeacherPayload(done)).toEqual(done);
    }
    // 빠른 완성은 이미 붙인 스티커를 살린다
    const partial = sanitizeTeacherPayload({ stickers: [{ cut: 0, slot: 0, id: 'heart' }], bubbles: ['hello', null, null] });
    const kept = completeTeacherConditions(partial, [{ key: 'sticker', label: '', hint: '', value: 'key' }] as MissionCondition[]);
    expect(kept.stickers.some((s) => s.id === 'heart')).toBe(true);
    expect(kept.stickers.some((s) => s.id === 'key')).toBe(true);
    expect(kept.bubbles[0]).toBe('hello');
  });
});

// ══════════════════════════════════════════════════════════════
describe('교사 마을·퀘스트·앨범·추억첩·성장 통합', () => {
  it('새 마을 교사 주문은 첫 주문 템플릿으로 만들어지고, 빈터 p9 에 가게를 지으면 크루 초롱·기본 배치가 생긴다', () => {
    let g = freeVillage();
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'teacher', 4000);
    expect(m.jobId).toBe('teacher');
    expect(m.templateId).toBe('teacher-first');
    expect(m.orderTitle).toBe('꼬물이의 반짝 열쇠 동화');
    expect(validateConditionsForJob('teacher', m.concreteConditions)).toBe(true);
    const jp = g.jobProgress.find((p) => p.jobId === 'teacher')!;
    expect(jp.xp).toBe(0);
    expect(jp.level).toBe(1);
    expect(jp.unlockedRecipes).toContain('dragon');
    expect(jp.unlockedRecipes).toContain('lostkey');
    expect(jp.unlockedTools).toEqual(['hero', 'place', 'event', 'book']);

    const res = buildShopOnPlot(g, 'p9', 'teacher', '무지개 학교', { name: '초롱', appearance: defaultAppearanceForJob('teacher') }, 5000);
    expect(res.ok).toBe(true);
    g = res.data;
    expect(g.buildings.some((b) => b.jobId === 'teacher' && b.plotId === 'p9')).toBe(true);
    expect(crewOfShop(g, 'teacher')?.name).toBe('초롱');
    expect(crewOfShop(g, 'teacher')?.appearance.outfitStyle).toBe('hoodie');
    expect(crewOfShop(g, 'teacher')?.appearance.accessory).toBe('glasses');
    expect(g.placements.filter((p) => p.buildingId === res.building!.id)).toHaveLength(DEFAULT_TEACHER_LAYOUT.length);
    expect(checkInvariants(g)).toEqual([]);
    // 다른 직업 주문과 섞이지 않는다
    const m2 = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'stargazer', 4000);
    expect(m2.jobId).toBe('stargazer');
    const m3 = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'composer', 4000);
    expect(m3.jobId).toBe('composer');
  });

  it('자유 창작으로 만든 3컷 동화책은 저장·앨범·추억첩 토큰·백업 내보내기/불러오기까지 그대로 이어진다', () => {
    let g = addShop(freeVillage(), 'p9', 'teacher', '초롱');
    g = addShop(g, 'p1', 'baker', '콩이');
    const payload = dragonKeyPayload();
    const res = applyFreeWork(g, payload, '꼬물이의 반짝 열쇠 동화', 6000);
    g = res.data;
    const w = g.works.find((x) => x.jobId === 'teacher')!;
    expect(w.title).toBe('꼬물이의 반짝 열쇠 동화');
    expect((w.payload as unknown as TeacherWorkPayload).hero).toBe('dragon');
    expect((w.payload as unknown as TeacherWorkPayload).stickers).toHaveLength(3);
    expect(checkInvariants(g)).toEqual([]);

    // 추억첩 토큰 — 주인공·표지·리본 색으로 카드가 남는다
    const token = workTokenOf(w as Work)!;
    expect(token.jobId).toBe('teacher');
    expect(token.look).toBe('dragon');
    expect(token.colors).toEqual(teacherColors(payload));
    expect(token.note).toContain('아기 용');
    expect(token.note).toContain('잃어버린 열쇠');
    expect(token.note).toContain('스티커 3개');
    const view = memoryWorkView(token);
    expect(view.lookLabel).toBe('아기 용');
    expect(view.swatches.length).toBeGreaterThan(0);
    expect(memoryBookOf(g.village).some((e) => e.jobId === 'teacher')).toBe(true);

    // 백업 내보내기 → 검증 → 다른 슬롯으로 불러오기
    const backup = buildBackup(g, 7100);
    expect(parseBackupText(JSON.stringify(backup)).ok).toBe(true);
    const validated = validateBackupObject(backup, { targetSlotId: 2 as SlotId });
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const iw = imp.works.find((x) => x.jobId === 'teacher')!;
    expect((iw.payload as unknown as TeacherWorkPayload).stickers).toHaveLength(3);
    expect(checkInvariants(imp)).toEqual([]);

    // 가벼운 백업 — 소품 스티커는 상한(6개) 안에서 남는다
    const many = Array.from({ length: 12 }, (_, i) => ({ cut: Math.floor(i / 6) as 0 | 1, slot: i % 6, id: 'star' as TeacherStickerId }));
    const big: GameData = { ...g, works: g.works.map((x) => (x.id === w.id ? { ...x, payload: { ...(x.payload as object), stickers: many } as never } : x)) };
    const compact = buildCompactBackup(big, 7300);
    const cw = compact.data.works.find((x) => x.id === w.id)!;
    expect((cw.payload as unknown as TeacherWorkPayload).stickers).toHaveLength(6);
    // 잘못된 동화책 페이로드는 백업 검증에서 걸러진다
    const broken = buildBackup(g, 7400);
    const bw = broken.data.works.find((x) => x.jobId === 'teacher')!;
    delete (bw.payload as Record<string, unknown>).hero;
    const bad = validateBackupObject(broken, { targetSlotId: 2 as SlotId });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('동화책 작품'))).toBe(true);
  });

  it('옛 세이브 마이그레이션 — 교사 진행 정보·주문 누적이 없던 저장도 깨지지 않고 9번째 가게로 이어진다', () => {
    const base = createFreeVillage(1, '무지개 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    const old: GameData = {
      ...base,
      jobProgress: base.jobProgress.filter((p) => p.jobId !== 'teacher'),
      village: { ...base.village, orderCounts: Object.fromEntries(Object.entries(base.village.orderCounts ?? {}).filter(([k]) => k !== 'teacher')) },
    };
    const migrated = migrateGameData(old, 3000);
    expect(migrated.jobProgress.some((p) => p.jobId === 'teacher')).toBe(true);
    expect(migrated.village.orderCounts?.teacher).toBe(0);
    expect(checkInvariants(migrated)).toEqual([]);
  });

  it('이벤트 — 교사 혼자 소식·두 가게 합동 소식이 있고, 아홉 가게가 모이면 별빛 축제 9단계에 교사 단계가 들어간다', () => {
    // 혼자 운영: 교사 한 가게
    const solo = addShop(freeVillage(), 'p9', 'teacher', '초롱');
    const soloMain = buildMainEvent(solo, eventsStateOf(solo.village), 1, 5000)!;
    expect(isWorkKindJob('teacher')).toBe(true);
    expect(soloMain.kind).toBe('solo');
    expect(soloMain.steps[0].jobId).toBe('teacher');
    expect(soloMain.steps[0].acceptKind).toBe('teacher');
    expect(soloMain.title.length).toBeGreaterThan(0);
    // 두 가게: 교사 + 다른 가게들의 합동 소식 템플릿이 모두 있다 (8쌍)
    const pairings: Array<[JobId, string]> = [['baker', 'p1'], ['florist', 'p2'], ['vet', 'p3'], ['fashion', 'p4'], ['artist', 'p6'], ['farmer', 'p5'], ['composer', 'p7'], ['stargazer', 'p10']];
    const seenTemplates = new Set<string>();
    for (const [other, plot] of pairings) {
      const g = addShop(addShop(freeVillage(), plot, other, `${other} 크루`), 'p9', 'teacher', '초롱');
      const ev = buildMainEvent(g, eventsStateOf(g.village), 2, 6000)!;
      expect(ev.kind, other).toBe('duo');
      const key = [other, 'teacher'].sort().join('|');
      // 기본 합동 문구('두 가게 합동 선물')가 아니라 교사 전용 템플릿이 붙는다
      expect(ev.title, key).not.toContain('두 가게 합동 선물');
      expect(ev.summary, key).not.toContain('특별한 선물을 만들어요');
      expect(ev.templateId, key).toContain('teacher');
      expect(seenTemplates.has(ev.templateId), key).toBe(false);
      seenTemplates.add(ev.templateId);
      expect(ev.steps.map((s) => s.jobId).sort()).toEqual([other, 'teacher'].sort());
    }
    expect(seenTemplates.size).toBe(8);

    // 열 가게 별빛 축제 (교사 단계가 들어간다)
    expect(STAR_FESTIVAL_MIN_SHOPS).toBe(10);
    let g = freeVillage();
    const plots: Record<string, string> = { baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4', farmer: 'p5', artist: 'p6', composer: 'p7', stargazer: 'p10', teacher: 'p9', hotelier: 'p8' };
    for (const j of ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'] as JobId[]) g = addShop(g, plots[j], j, `${j} 크루`);
    g = ensureVillageEventsLegacy(g, 8000).data;
    const main = activeEventsOf(g).find((e) => e.scope === 'main')!;
    expect(isStarFestivalEvent(main)).toBe(true);
    expect(main.title).toBe(STAR_FESTIVAL.title);
    expect(main.steps).toHaveLength(11);
    const tStep = main.steps.find((s) => s.jobId === 'teacher')!;
    expect(tStep.acceptKind).toBe('teacher');
    expect(tStep.instruction).toContain('학교');
    expect(tStep.instruction).toContain('동화');
    expect(main.steps[10].jobId).toBeNull();
    expect(main.summary).toContain('열 가게');
  });

  it('취향 손님 — 3컷 동화를 좋아하는 손님 2명(이야기→동화)이 소개로 풀리고 교사 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const fans = GUEST_POOL.filter((g) => g.likesKind === 'teacher');
    expect(fans.map((g) => g.id)).toEqual(['g_story', 'g_donghwa']);
    expect(fans.every((g) => !g.starter)).toBe(true);
    expect(guestDefOf('g_story')?.introduces).toBe('g_donghwa');
    // 앞 취향 손님(별지기 별송이)이 교사 손님을 소개한다 — 소개 사슬이 끊기지 않는다
    expect(guestDefOf('g_byeolsong')?.introduces).toBe('g_story');
    expect(guestDefOf('g_story')?.likesLabel).toContain('동화');

    let g = addShop(addShop(freeVillage(), 'p1', 'baker', '콩이'), 'p9', 'teacher', '초롱');
    const state = { ...eventsStateOf(g.village), unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_story', 'g_donghwa'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_story' }, 6000)!;
    expect(ev.guestId).toBe('g_story');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('teacher');
    expect(ev.steps[0].acceptKind).toBe('teacher');
    expect(ev.title).toContain('무지개 학교');
    // 단골 도장 3개 — 교사 작품 기억 + 세 번째에 동화 소개 + 희귀 선물
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_story', { workTitle: '꼬물이의 반짝 열쇠 동화', workKind: 'teacher', workId: 'w-tc1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('teacher');
    expect(last!.stamp.lastWorkTitle).toBe('꼬물이의 반짝 열쇠 동화');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_donghwa');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('성장 보상 — 교사 레벨 2~5 보상(레시피·가구·꾸미기)이 있고 가구는 실제 카탈로그에 있다', async () => {
    const { JOB_GROWTH_REWARDS } = await import('../src/data/growth');
    const { XP_THRESHOLDS } = await import('../src/domain/types');
    const rew = JOB_GROWTH_REWARDS.teacher;
    expect(Object.keys(rew).map(Number).sort()).toEqual([2, 3, 4, 5]);
    for (const lv of [2, 3, 4, 5] as const) {
      const r = rew[lv];
      expect(r.recipe.name.length).toBeGreaterThan(1);
      expect(fs.existsSync(path.resolve(ROOT, 'public/assets', r.recipe.thumb)), r.recipe.thumb).toBe(true);
      expect(CATALOG_BY_ID[r.furniture.itemId], r.furniture.itemId).toBeTruthy();
      expect(r.outfit.name.length).toBeGreaterThan(1);
    }
    expect(rew[5].xpNeeded).toBe(XP_THRESHOLDS[4]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('교사 스토어 흐름 — 가게 짓기 · 3단계 완주 주문 저장 · 자유 창작 · 재접속(다시 불러오기) · 앨범', () => {
  it('[이대로 바로 열기] 로 교사 가게를 지으면 크루 초롱과 기본 배치 13점이 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p9');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p9');
    const ok = await useGame.getState().buildShopWithPreset('teacher', '무지개 학교');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0]).toMatchObject({ jobId: 'teacher', plotId: 'p9', customName: '무지개 학교' });
    const crew = crewOfShop(d, 'teacher')!;
    expect(crew.name).toBe('초롱');
    expect(crew.appearance.outfitStyle).toBe('hoodie');
    expect(crew.appearance.outfitColor).toBe('#E3CB97');
    expect(crew.appearance.accessory).toBe('glasses');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_TEACHER_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'teacher')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('교사 주문을 열면 첫 주문이 생기고, 3단계 완주 작품으로 주문 완성·다음 주문·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p9', 'teacher', '초롱');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'teacher');
    let st = useGame.getState();
    expect(st.screen).toBe('teacher');
    expect(st.activeJobId).toBe('teacher');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('teacher');
    expect(mission.templateId).toBe('teacher-first');
    expect(mission.orderTitle).toBe('꼬물이의 반짝 열쇠 동화');
    expect(useGame.getState().activityDrafts).toEqual({});

    // 주문과 다른 주인공(달 토끼)으로 만든 작품은 조건 불통과로 막힌다
    const wrongPayload = dragonKeyPayload({ hero: 'rabbit' });
    const blocked = await useGame.getState().completeOrder('꼬물이의 반짝 열쇠 동화', wrongPayload);
    expect(blocked.ok).toBe(false);
    expect(useGame.getState().data!.works.filter((w) => w.jobId === 'teacher')).toHaveLength(0);

    // 3단계 완주 작품(아기 용 + 잃어버린 열쇠 + 스티커 3개 + 말풍선 3개 + 린넨 양장 + 별 표지 스티커)
    const done = await useGame.getState().completeOrder('꼬물이의 반짝 열쇠 동화', dragonKeyPayload());
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork).toMatchObject({ jobId: 'teacher', type: 'teacher', title: '꼬물이의 반짝 열쇠 동화' });
    const tp = savedWork.payload as unknown as TeacherWorkPayload;
    expect(tp).toMatchObject({ kind: 'teacher', hero: 'dragon', event: 'lostkey', cover: 'linen', ribbon: 'red', coverSticker: 'star', titleIdx: 0 });
    expect(tp.stickers).toHaveLength(3);
    expect(tp.bubbles).toEqual(['hello', 'wow', 'happy']);
    expect(st.data!.jobProgress.find((p) => p.jobId === 'teacher')!.xp).toBeGreaterThanOrEqual(FIRST_TEACHER_ORDER.reward.xp);
    expect(st.data!.village.orderCounts?.teacher).toBe(1);
    expect(st.data!.missions.find((m) => m.id === mission.id)!.status).toBe('completed');
    expect(checkInvariants(st.data!)).toEqual([]);

    // 재접속(저장본 다시 불러오기) — 저장된 동화책과 진행이 그대로
    await useGame.getState()._saveNow(null);
    resetStoreState();
    const reloaded = await useGame.getState().continueGame(base.slot.slotId);
    expect(reloaded).toBe(true);
    const stR = useGame.getState();
    const w2 = stR.data!.works.find((w) => w.id === done.workId)!;
    expect(w2.title).toBe('꼬물이의 반짝 열쇠 동화');
    expect((w2.payload as unknown as TeacherWorkPayload).stickers).toHaveLength(3);
    expect(stR.data!.jobProgress.find((p) => p.jobId === 'teacher')!.xp).toBeGreaterThanOrEqual(20);
    expect(checkInvariants(stR.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(보관함 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'teacher');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(TEACHER_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('teacher');

    // 자유 창작 + 앨범 왕복 + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'teacher');
    expect(useGame.getState().screen).toBe('teacher');
    const freeRes = await useGame.getState().saveFreeCreation('숲속 오두막의 달 토끼', dragonKeyPayload({ hero: 'rabbit', cover: 'pastel', ribbon: 'lavender', titleIdx: 1 }));
    expect(freeRes.ok).toBe(true);
    expect(freeRes.reason).toBeUndefined();
    useGame.getState().openAlbum({ returnToActivity: true });
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('teacher');
    await useGame.getState().openBaker('free', freeRes.workId!, 'teacher');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('teacher');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('교사 화면 · 에셋 · 지연 로딩 연결', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('화면·라우팅·주문 풀·오늘의 마을·앨범 필터·자동 새로고침 보호에 교사가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/TeacherScreen'))");
    expect(app).toContain("effectiveScreen === 'teacher'");
    expect(app).toContain("planKey={`teacher|${lookKey}`}");
    expect(app).toContain("jobAssetPaths('teacher')");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'teacher'");
    expect(store).toContain('teacher: { first: FIRST_TEACHER_ORDER, pool: TEACHER_ORDER_POOL }');
    expect(store).toContain("'teacher'");
    expect(store).toContain("teacher: 'teacher'");
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('teacher: { first: FIRST_TEACHER_ORDER, pool: TEACHER_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("teacher: '교사 주문 받기'");
    expect(interior).toContain("teacher: ['무지개 학교'");
    const createVillage = read('src/screens/CreateVillageScreen.tsx');
    expect(createVillage).toContain('teacher:');
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'teacher'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'teacher'");
    expect(works).toContain('renderTeacherCanvas');
    const soundSrc = read('src/audio/sound.ts');
    expect(soundSrc).toContain("'teacher'");
    expect(soundSrc).toContain('teacher: {');
    const icon = read('src/components/Icon.tsx');
    expect(icon).toContain("case 'teacher': return 'book'");
    expect(icon).toContain("if (key === 'hero' || key.startsWith('hero:')) return 'user'");
    expect(icon).toContain("if (key === 'coverSticker' || key.startsWith('coverSticker:')) return 'star'");
    const village = read('src/render/village.ts');
    expect(village).toContain("img: 'img/shop-teacher.png'");
    expect(village).toContain("defaultName: '무지개 학교'");
    expect(village).toContain('teacher:');
    const logicSrc = read('src/domain/logic.ts');
    expect(logicSrc).toContain('FIRST_TEACHER_ORDER');
    expect(logicSrc).toContain("jobId === 'teacher'");
    const policy = read('src/pwa/assetPolicy.ts');
    expect(policy).toContain("'bun-hoodie'");
    const screen = read('src/screens/TeacherScreen.tsx');
    for (const tid of [
      'teacher-screen',
      'teacher-canvas',
      'teacher-step-next',
      'teacher-step-next-2',
      'teacher-complete-btn',
      'teacher-quick-btn',
      'teacher-quick-btn-3',
      'teacher-undo-btn',
      'teacher-clear-cut-btn',
      'teacher-clear-btn',
      'teacher-back-btn',
      'teacher-album-btn',
      'teacher-tools',
      'teacher-summary',
      'teacher-tool-badge',
      'teacher-reroll',
      'teacher-bubble-none',
    ]) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of [
      'teacher-step-tab-',
      'teacher-hero-',
      'teacher-place-',
      'teacher-event-',
      'teacher-cut-',
      'teacher-sticker-',
      'teacher-bubble-',
      'teacher-bubble-side-',
      'teacher-cover-',
      'teacher-title-',
      'teacher-ribbon-',
      'teacher-cover-sticker-',
    ]) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain('jobId="teacher"');
    expect(screen).toContain('stage-teacher.jpg');
    expect(screen).toContain('data-testid={`cond-${c.key}`}');
    expect(screen).toContain('completeTeacherConditions');
    expect(screen).toContain('drawTeacherCut');
    expect(screen).toContain('drawTeacherCover');
    // 화면 코드 스플리팅 — 라우트에서 React.lazy 로 불러온다
    expect(app).toMatch(/const TeacherScreen = lazy\(\(\) => import\('\.\/screens\/TeacherScreen'\)\)/);
  });

  it('교사 에셋 — 건물·무대·방 배경과 주인공·장소·스티커 3D 클레이 파일이 있고, 지연 로딩 목록과 정확히 맞는다', () => {
    for (const p of [
      'public/assets/img/shop-teacher.png',
      'public/assets/img/stage-teacher.jpg',
      'public/assets/room/room-teacher.jpg',
      'public/assets/furniture/chalkboard.png',
      'public/assets/furniture/story_shelf.png',
      'public/assets/furniture/story_desk.png',
      'public/assets/furniture/puppet_stage.png',
      'public/assets/teacher/hero-dragon.png',
      'public/assets/teacher/hero-rabbit.png',
      'public/assets/teacher/hero-squirrel.png',
      'public/assets/teacher/hero-cat.png',
      'public/assets/teacher/place-cabin.png',
      'public/assets/teacher/place-cloud.png',
      'public/assets/teacher/place-train.png',
      'public/assets/teacher/place-hill.png',
      'public/assets/teacher/sticker-key.png',
      'public/assets/teacher/sticker-star.png',
      'public/assets/teacher/sticker-umbrella.png',
      'public/assets/teacher/sticker-heart.png',
      'public/assets/teacher/sticker-letter.png',
      'public/assets/teacher/sticker-note.png',
      'public/assets/teacher/sticker-lantern.png',
      'public/assets/teacher/sticker-flower.png',
      'public/assets/teacher/sticker-rainbow.png',
    ]) {
      expect(exists(p), p).toBe(true);
      expect(fs.readFileSync(path.resolve(ROOT, p)).length, p).toBeGreaterThan(2000);
    }
    const paths = [...jobAssetPaths('teacher')].sort();
    expect(paths).toEqual(
      [
        'teacher/hero-dragon.png',
        'teacher/hero-rabbit.png',
        'teacher/hero-squirrel.png',
        'teacher/hero-cat.png',
        'teacher/place-cabin.png',
        'teacher/place-cloud.png',
        'teacher/place-train.png',
        'teacher/place-hill.png',
        'teacher/sticker-key.png',
        'teacher/sticker-star.png',
        'teacher/sticker-umbrella.png',
        'teacher/sticker-heart.png',
        'teacher/sticker-letter.png',
        'teacher/sticker-note.png',
        'teacher/sticker-lantern.png',
        'teacher/sticker-flower.png',
        'teacher/sticker-rainbow.png',
        'img/stage-teacher.jpg',
        'room/room-teacher.jpg',
      ].sort(),
    );
    // 건물 외관(shop-teacher.png)은 마을 핵심 표시 — img/*.png 프리캐시에 걸려 핵심이다
    expect(CORE_ASSET_PATHS).toContain('img/shop-teacher.png');
    expect(paths).not.toContain('img/shop-teacher.png');
    // 방·무대 배경은 배열·바인딩 목록과도 맞다
    expect(Object.values(TEACHER_HERO_BY_ID).every((h) => paths.includes(h.asset))).toBe(true);
    expect(Object.values(TEACHER_PLACE_BY_ID).every((p) => paths.includes(p.asset))).toBe(true);
    expect(Object.values(TEACHER_STICKER_BY_ID).every((s) => paths.includes(s.asset))).toBe(true);
  });
});
