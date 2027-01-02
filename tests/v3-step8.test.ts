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
  validateConditionsForJob,
} from '../src/domain/logic';
import {
  STAR_FESTIVAL,
  STAR_FESTIVAL_MIN_SHOPS,
  acceptEventQuest,
  activeEventsOf,
  reportEventQuest,
  advanceEventsForWork,
  applyGuestStamp,
  buildMainEvent,
  buildSurpriseEvent,
  completeFinaleEvent,
  currentStepOf,
  ensureVillageEventsLegacy,
  eventsStateOf,
  finaleEventOf,
  isStarFestivalEvent,
  isWorkKindJob,
  plazaDisplayIdsOf,
  plazaDisplayWorksOf,
  togglePlazaDisplay,
} from '../src/domain/villageEvents';
import { growthInfoOf, growthPointsOf } from '../src/domain/villageGrowth';
import { memoryBookOf, workTokenOf } from '../src/domain/villageMemory';
import { memoryWorkView } from '../src/render/memoryToken';
import {
  COMPOSER_COVERS,
  COMPOSER_INSTRUMENTS,
  COMPOSER_LIMITS,
  COMPOSER_MOODS,
  COMPOSER_ORDER_POOL,
  COMPOSER_PITCHES,
  COMPOSER_SEALS,
  COMPOSER_STICKERS,
  FIRST_COMPOSER_ORDER,
  INSTRUMENT_BY_ID,
  MOOD_BY_ID,
  PITCH_BY_INDEX,
  SEAL_BY_ID,
  completeComposerConditions,
  composerBeatMs,
  composerFreqOf,
  composerHasPitch,
  composerMelodyBeats,
  composerMelodyDurationMs,
  composerMidiOf,
  composerNoteColors,
  composerNoteCount,
  composerPitchesUsed,
  composerTopPitchIds,
  emptyComposerPayload,
  evaluateComposerCondition,
  evaluateComposerOrder,
  presetMelodyFor,
  sanitizeComposerPayload,
  suggestComposerTitle,
  toggleNoteAt,
  hasChord,
  chordBeats,
  notesAtBeat,
  validateComposerConditions,
} from '../src/data/composer';
import { GROWABLE_JOB_IDS, JOB_BY_ID, JOBS, OPEN_JOB_IDS, SHOP_BUILD_COSTS, isOpenJob, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import {
  DEFAULT_ARTIST_LAYOUT,
  DEFAULT_COMPOSER_LAYOUT,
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
import { sound } from '../src/audio/sound';
import { composerMelodyPlan, playComposerMelody } from '../src/audio/composerMelody';
import type { ComposerWorkPayload, GameData, JobId, ResidentAppearance, SlotId, Work, WorkKind } from '../src/domain/types';

const ROOT = path.resolve(process.cwd());
const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 첫 주문(반짝이는 분위기 + 음표 4개 이상)을 채우는 멜로디 */
const COMPOSER_OK: ComposerWorkPayload = {
  kind: 'composer',
  instrument: 'piano',
  mood: 'sparkly',
  notes: [
    { beat: 0, pitch: 0 },
    { beat: 1, pitch: 2 },
    { beat: 2, pitch: 4 },
    { beat: 3, pitch: 7 },
  ],
  cover: 'record',
  sticker: 'heart',
  seal: 'star',
  sealColor: '#E8B84C',
};

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(name = '별빛 마을'): GameData {
  return createFreeVillage(1, name, '하늘이', defaultAppearanceForProtagonist(), 1000);
}

function addShop(data: GameData, plotId: string, jobId: JobId, crewName = `${jobId} 친구`): GameData {
  const res = buildShopOnPlot(rich(data), plotId, jobId, undefined, { name: crewName, appearance: OTHER_APP }, 2000);
  expect(res.ok, `${jobId} 가게 열기`).toBe(true);
  return res.data;
}

function makeComposerWork(data: GameData, id: string, title: string, payload: Partial<ComposerWorkPayload> = {}): Work {
  return {
    id,
    villageId: data.village.id,
    jobId: 'composer',
    type: 'composer',
    title,
    payload: { ...COMPOSER_OK, ...payload } as unknown as Record<string, unknown>,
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
describe('v3 8단계 ①: 직업·크루·가게 등록 (작곡가 / 별빛 음악실)', () => {
  it('지을 수 있는 직업이 10종(제빵사·플로리스트·수의사·패션디자이너·예술가·농부·작곡가·별지기·교사·호텔리어)이 됐다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(GROWABLE_JOB_IDS).toHaveLength(10);
    for (const jid of GROWABLE_JOB_IDS) {
      expect(JOB_BY_ID[jid].playable, jid).toBe(true);
      expect(isOpenJob(jid), jid).toBe(true);
    }
    expect(OPEN_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion']);
    const composer = JOB_BY_ID.composer;
    expect(composer.name).toBe('작곡가');
    expect(composer.buildingName).toBe('별빛 음악실');
    expect(composer.engine).toBe('D');
    expect(composer.unlockLabel).toBe('영업 중');
    expect(composer.futureNote).toBeUndefined();
    expect(composer.tagline).toContain('음표');
    // 비용 9단계 · 남은 직업 목록
    expect(SHOP_BUILD_COSTS).toEqual([0, 100, 150, 200, 250, 300, 350, 400, 450, 500]);
    expect(nextShopCost(5)).toBe(300);
    expect(nextShopCost(6)).toBe(350);
    expect(nextShopCost(7)).toBe(400);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer'])).toEqual(['composer', 'stargazer', 'teacher', 'hotelier']);
    expect(remainingShopJobs(['composer'])).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'stargazer', 'teacher', 'hotelier']);
    // 잠긴 직업 1종(소방관)만 남았다 — 호텔리어까지 열 직업이 모두 영업 중이다
    const locked = (JOBS as Array<{ id: string; playable: boolean }>).filter((j) => !GROWABLE_JOB_IDS.includes(j.id as JobId));
    expect(locked.map((j) => j.id)).toEqual(['firefighter']);
    expect(locked.every((j) => !j.playable)).toBe(true);
    // 열 직업이 모두 작품 종류 직업이고, 지을 수 있는 10개 가게는 10개의 서로 다른 부지를 쓴다
    expect(GROWABLE_JOB_IDS.every((j) => isWorkKindJob(j))).toBe(true);
    const growablePlots = GROWABLE_JOB_IDS.map((j) => JOB_BY_ID[j].plotId);
    expect(new Set(growablePlots).size).toBe(GROWABLE_JOB_IDS.length);
    expect(JOB_BY_ID.stargazer.plotId).toBe('p10');
    expect(JOB_BY_ID.teacher.plotId).toBe('p9');
    // 마지막 호텔리어 자리는 남은 마지막 빈터 p8 — 이제 영업 중이다
    expect(JOB_BY_ID.hotelier.plotId).toBe('p8');
    expect(JOB_BY_ID.hotelier.playable).toBe(true);
  });

  it('새 마을의 직업 성장 정보·주문 누적 표에 작곡가가 포함되고, 첫 주문은 작곡가 첫 주문 템플릿이다', () => {
    const g = freeVillage();
    expect(g.jobProgress.map((p) => p.jobId)).toEqual(GROWABLE_JOB_IDS);
    expect(g.village.orderCounts?.composer).toBe(0);
    const cp = g.jobProgress.find((p) => p.jobId === 'composer')!;
    expect(cp.unlockedRecipes).toEqual(['bright', 'cozy', 'sparkly', 'piano', 'xylophone', 'musicbox', 'guitar']);
    expect(cp.unlockedTools).toEqual(['note', 'listen', 'cover', 'seal']);
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'composer', 4000);
    expect(m.jobId).toBe('composer');
    expect(m.templateId).toBe('composer-first');
    expect(m.orderTitle).toBe(FIRST_COMPOSER_ORDER.title);
    expect(validateComposerConditions(m.concreteConditions)).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('작곡가 기본 복장은 하늘빛 니트+음표 머리핀·안경(곱슬머리 보라), 전담 크루 프리셋은 「도레미」이고 다른 직업과 겹치지 않는다', () => {
    const app = defaultAppearanceForJob('composer');
    expect(app.outfitStyle).toBe('sweater');
    expect(app.outfitColor).toBe('#9DBBD1');
    expect(app.accessory).toBe('hairpin');
    expect(app.accessories).toMatchObject({ head: 'hairpin', face: 'glasses' });
    const preset = crewPresetFor('composer');
    expect(preset.name).toBe('도레미');
    expect(preset.appearance.outfitStyle).toBe('sweater');
    expect(preset.appearance.outfitColor).toBe('#9DBBD1');
    expect(preset.appearance.accessory).toBe('hairpin');
    expect(preset.appearance.accessories).toMatchObject({ head: 'hairpin', face: 'glasses' });
    expect(preset.appearance.expression).toBe('eyeSmile');
    expect(preset.appearance.hairStyle).toBe('curly');
    // 다른 직업 추천 이름과 겹치지 않는다
    const names = GROWABLE_JOB_IDS.map((j) => crewPresetFor(j).name);
    expect(new Set(names).size).toBe(names.length);
    expect(crewPresetFor('composer', ['도레미']).name).not.toBe('도레미');
  });

  it('별빛 음악실 가구 4종·기본 배치·방 배경·테마·진열/설비 목록이 등록돼 있다', () => {
    const ids = ['piano', 'music_shelf', 'composing_desk', 'gramophone'];
    for (const id of ids) {
      expect(ITEM_BY_ID[id], id).toBeTruthy();
    }
    // 기본 배치에 놓인 설비 3종은 처음부터 열려 있고, 축음기 스탠드는 상점에서 여는 가구다
    for (const id of ['piano', 'music_shelf', 'composing_desk']) expect(STARTER_UNLOCK_ITEM_IDS, id).toContain(id);
    expect(ITEM_BY_ID.gramophone.unlockRule).toBe('shop');
    expect(ITEM_BY_ID.gramophone.cost).toBe(35);
    expect(ITEM_BY_ID.piano.size.w).toBe(2);
    expect(ITEM_BY_ID.piano.category).toBe('equipment');
    expect(ITEM_BY_ID.composing_desk.category).toBe('equipment');
    const layout = defaultLayoutFor('composer');
    expect(layout).toBe(DEFAULT_COMPOSER_LAYOUT);
    const items = layout.map((p) => p.itemId);
    for (const id of ['piano', 'music_shelf', 'composing_desk']) expect(items, id).toContain(id);
    expect(items.length).toBeGreaterThanOrEqual(10);
    // 배치 칸이 방 안에 있고 서로 겹치지 않는다
    const seen = new Set<string>();
    for (const p of layout) {
      const def = ITEM_BY_ID[p.itemId];
      expect(def, p.itemId).toBeTruthy();
      if (p.surfaceId === 'wall') continue;
      const w = p.rotation === 90 || p.rotation === 270 ? def.size.h : def.size.w;
      const h = p.rotation === 90 || p.rotation === 270 ? def.size.w : def.size.h;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const key = `${p.x + dx},${p.y + dy}`;
          expect(p.x + dx, key).toBeLessThan(ROOM_COLS);
          expect(p.y + dy, key).toBeLessThan(ROOM_ROWS);
          expect(seen.has(key), key).toBe(false);
          seen.add(key);
        }
      }
    }
    expect(DEFAULT_THEME_BY_JOB.composer).toEqual({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(ROOM_SHELL_BY_JOB.composer).toBe('room/room-composer.jpg');
    expect(roomShellPath('composer')).toBe('room/room-composer.jpg');
    expect(JOB_DISPLAY_ITEM.composer).toBe('composing_desk');
    expect(JOB_EQUIPMENT_IDS.composer).toEqual(['piano', 'music_shelf', 'composing_desk']);
  });

  it('음악실 방문 크루 칭찬 대사가 작곡가 직업·가게 이름과 어울리고, 방문 자리를 고를 수 있다', () => {
    const base = freeVillage();
    let g = addShop(base, 'p7', 'composer', '도레미');
    g.works.push(makeComposerWork(g, 'w-comp-0', '반짝이는 피아노 멜로디'));
    g.buildings[0].displayedWorkIds = ['w-comp-0'];
    const b = g.buildings[0];
    const visitor = g.residents.find((r) => r.isGuide)!;
    const lines = buildVisitorLines(g, b, visitor).join(' ');
    expect(lines).toContain('작곡가');
    expect(lines).toContain('별빛 음악실');
    expect(lines).toContain('반짝이는 피아노 멜로디');
    expect(lines).toContain('피아노');
    const blocked = blockedFloorCells(g.placements.filter((p) => p.buildingId === b.id));
    const slot = pickVisitorSlot(blocked, [4, 4]);
    expect(slot).not.toBeNull();
    expect(VISITOR_SPOT_SLOTS.length).toBeGreaterThan(0);
    // 다른 가게 기본 배치(예술가·농부)도 그대로 남아 있다
    expect(DEFAULT_ARTIST_LAYOUT.length).toBeGreaterThan(0);
    expect(DEFAULT_FARMER_LAYOUT.length).toBeGreaterThan(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 8단계 ②: 작곡가 3단계 미니게임 데이터 · 멜로디 · Web Audio', () => {
  it('악기 5종(바이올린 포함) · 분위기 3종 · 컬러 음계 8개(도~높은 도) · 표지 5종 · 도장 4종 · 스티커 8종', () => {
    expect(COMPOSER_INSTRUMENTS.map((i) => i.id)).toEqual(['piano', 'xylophone', 'musicbox', 'guitar', 'violin']);
    expect(COMPOSER_MOODS.map((m) => m.id)).toEqual(['bright', 'cozy', 'sparkly']);
    expect(COMPOSER_PITCHES).toHaveLength(8);
    expect(COMPOSER_PITCHES.map((p) => p.name)).toEqual(['도', '레', '미', '파', '솔', '라', '시', '도']);
    expect(COMPOSER_PITCHES[7].full).toBe('높은 도');
    expect(new Set(COMPOSER_PITCHES.map((p) => p.hex)).size).toBe(8);
    for (let i = 1; i < COMPOSER_PITCHES.length; i++) expect(COMPOSER_PITCHES[i].midi).toBeGreaterThan(COMPOSER_PITCHES[i - 1].midi);
    expect(COMPOSER_PITCHES[0].midi).toBe(60); // 도 = C4
    expect(COMPOSER_COVERS.map((c) => c.id)).toEqual(['record', 'sheet', 'starlight', 'garden', 'rainbow']);
    expect(COMPOSER_SEALS.map((s) => s.id)).toEqual(['star', 'heart', 'note', 'moon']);
    expect(COMPOSER_STICKERS.map((s) => s.id)).toEqual(['none', 'note', 'notes', 'star', 'heart', 'sparkle', 'moon', 'cloud', 'flower']);
    expect(COMPOSER_LIMITS).toEqual({ beats: 12, notes: 36, chordMax: 3 });
    // 분위기 BPM 이 빠르기 순서
    expect(MOOD_BY_ID.bright.bpm).toBeGreaterThan(MOOD_BY_ID.cozy.bpm);
    expect(MOOD_BY_ID.sparkly.bpm).toBeGreaterThan(MOOD_BY_ID.cozy.bpm);
    expect(composerBeatMs('cozy')).toBeCloseTo(60000 / MOOD_BY_ID.cozy.bpm, 5);
    // 악기 음역 — 실로폰·오르골은 한 옥타브 위
    expect(composerMidiOf('piano', 0)).toBe(60);
    expect(composerMidiOf('xylophone', 0)).toBe(72);
    expect(composerMidiOf('musicbox', 0)).toBe(72);
    expect(composerMidiOf('guitar', 0)).toBe(60);
    expect(composerMidiOf('piano', 7)).toBe(72);
    expect(composerFreqOf('piano', 0)).toBeCloseTo(261.63, 1);
    expect(composerFreqOf('musicbox', 0)).toBeCloseTo(523.25, 1);
    expect(INSTRUMENT_BY_ID.guitar.name).toBe('어쿠스틱 기타');
    // 라운드10-2차 — 바이올린은 피아노와 같은 음역(한 옥타브 이동 없음)
    expect(INSTRUMENT_BY_ID.violin.name).toBe('바이올린');
    expect(composerMidiOf('violin', 0)).toBe(60);
    expect(composerFreqOf('violin', 0)).toBeCloseTo(261.63, 1);
    expect(PITCH_BY_INDEX[4].name).toBe('솔');
    expect(SEAL_BY_ID.star.hex).toBe('#E8B84C');
  });

  it('sanitizeComposerPayload — 범위 밖 음표·중복 비트·이상한 악기/표지/도장을 안전하게 정리한다', () => {
    expect(sanitizeComposerPayload(null)).toMatchObject({ kind: 'composer', instrument: 'piano', mood: 'cozy', notes: [], cover: 'record', sticker: 'none', seal: null });
    const big = sanitizeComposerPayload({
      instrument: 'nope' as never,
      mood: 'nope' as never,
      cover: 'nope' as never,
      sticker: 'nope' as never,
      seal: 'nope' as never,
      notes: [
        { beat: 5, pitch: 3 },
        { beat: 5, pitch: 6 }, // 같은 비트 중복 — 먼저 값 유지
        { beat: 2, pitch: 9 }, // 음계 범위 밖
        { beat: 20, pitch: 1 }, // 비트 범위 밖
        { beat: -1, pitch: 2 },
        { beat: 1, pitch: 7 },
        ...Array.from({ length: 20 }, (_, i) => ({ beat: i % 12, pitch: 0 })),
      ],
    });
    expect(big.instrument).toBe('piano');
    expect(big.mood).toBe('cozy');
    expect(big.cover).toBe('record');
    expect(big.sticker).toBe('none');
    expect(big.seal).toBeNull();
    expect(big.notes.length).toBeLessThanOrEqual(COMPOSER_LIMITS.notes);
    expect(big.notes.every((n) => n.beat >= 0 && n.beat < 12 && n.pitch >= 0 && n.pitch < 8)).toBe(true);
    // 라운드10-2차: 같은 비트의 다른 음은 화음으로 보존하되, 한 비트에 chordMax 개를 넘지 않는다
    const perBeat: Record<number, number> = {};
    for (const n of big.notes) perBeat[n.beat] = (perBeat[n.beat] ?? 0) + 1;
    expect(Object.values(perBeat).every((c) => c <= COMPOSER_LIMITS.chordMax)).toBe(true);
    expect(new Set(big.notes.map((n) => `${n.beat}:${n.pitch}`)).size).toBe(big.notes.length);
    expect(big.notes.filter((n) => n.beat === 1).map((n) => n.pitch)).toEqual([0, 7]);
    expect(big.notes.filter((n) => n.beat === 5).map((n) => n.pitch)).toEqual([0, 3, 6]); // 같은 비트 다른 음 = 화음 (3음 가득)
    // 같은 (beat,pitch) 는 한 번만 — 중복은 먼저 값 유지
    const dup = sanitizeComposerPayload({ notes: [{ beat: 2, pitch: 3 }, { beat: 2, pitch: 3 }, { beat: 2, pitch: 5 }] });
    expect(dup.notes).toEqual([{ beat: 2, pitch: 3 }, { beat: 2, pitch: 5 }]);
    // 한 비트에 4개 이상은 chordMax 개까지만
    const crowded = sanitizeComposerPayload({ notes: [0, 1, 2, 3, 4].map((pitch) => ({ beat: 6, pitch })) });
    expect(crowded.notes.filter((n) => n.beat === 6).map((n) => n.pitch)).toEqual([0, 1, 2]);
    // stickerPos 는 0.08~0.92 로 조여지고, 없으면 키가 붙지 않는다
    expect(sanitizeComposerPayload({ sticker: 'cloud' }).stickerPos).toBeUndefined();
    expect(sanitizeComposerPayload({ sticker: 'cloud', stickerPos: { x: 2, y: -1 } }).stickerPos).toEqual({ x: 0.92, y: 0.08 });
    expect(big.notes.some((n) => n.beat === 2 && n.pitch === 9)).toBe(false);
    const sorted = big.notes.map((n) => n.beat);
    expect(sorted).toEqual([...sorted].sort((a, b) => a - b));
    const seal = sanitizeComposerPayload({ seal: 'heart', sealColor: 'nope' });
    expect(seal.seal).toBe('heart');
    expect(seal.sealColor).toBe(SEAL_BY_ID.heart.hex);
  });

  it('컬러 음표 블록 톡톡 — toggleNoteAt 은 놓기 · 화음 더하기(한 칸 3개) · 떼기를 하고 비트 순서를 유지한다', () => {
    let notes = toggleNoteAt([], 3, 4).notes;
    expect(notes).toEqual([{ beat: 3, pitch: 4 }]);
    let res = toggleNoteAt(notes, 1, 2);
    expect(res.placed).toBe(true);
    expect(res.notes).toEqual([{ beat: 1, pitch: 2 }, { beat: 3, pitch: 4 }]);
    notes = res.notes;
    res = toggleNoteAt(notes, 3, 6); // 같은 세로줄에 다른 음 — 화음으로 더해진다 (바꾸지 않는다)
    expect(res.placed).toBe(true);
    expect(res.replaced).toBe(false);
    expect(res.notes).toEqual([{ beat: 1, pitch: 2 }, { beat: 3, pitch: 4 }, { beat: 3, pitch: 6 }]);
    expect(hasChord(res.notes)).toBe(true);
    expect(chordBeats(res.notes)).toEqual([3]);
    expect(notesAtBeat(res.notes, 3).map((n) => n.pitch)).toEqual([4, 6]);
    notes = res.notes;
    res = toggleNoteAt(notes, 3, 0); // 세 번째 음 — 3음 화음
    expect(res.placed).toBe(true);
    expect(res.replaced).toBe(false);
    expect(notesAtBeat(res.notes, 3).map((n) => n.pitch)).toEqual([0, 4, 6]);
    notes = res.notes;
    res = toggleNoteAt(notes, 3, 7); // 한 칸에 3개까지 — 가득 차면 가장 낮은 음이 바뀐다
    expect(res.placed).toBe(true);
    expect(res.replaced).toBe(true);
    expect(res.full).toBe(true);
    expect(notesAtBeat(res.notes, 3).map((n) => n.pitch)).toEqual([4, 6, 7]);
    notes = res.notes;
    res = toggleNoteAt(notes, 1, 2); // 같은 칸 — 지워진다
    expect(res.placed).toBe(false);
    expect(res.notes).toEqual([{ beat: 3, pitch: 4 }, { beat: 3, pitch: 6 }, { beat: 3, pitch: 7 }]);
    expect(res.notes.map((n) => n.beat)).toEqual([...res.notes.map((n) => n.beat)].sort((a, b) => a - b));
    // 한 박자의 음을 모두 떼면 화음도 사라진다
    let solo = toggleNoteAt(toggleNoteAt([], 0, 1).notes, 0, 5).notes;
    expect(hasChord(solo)).toBe(true);
    solo = toggleNoteAt(toggleNoteAt(solo, 0, 1).notes, 0, 5).notes;
    expect(solo).toEqual([]);
  });

  it('주문 조건 판정 — 악기·분위기·음(pitch)·개수·표지·스티커·도장', () => {
    const payload = sanitizeComposerPayload(COMPOSER_OK);
    const met = (key: string, value: string | number | boolean) => evaluateComposerCondition({ key, label: '', icon: '', hint: '', value }, payload);
    expect(met('instrument', 'piano')).toBe(true);
    expect(met('instrument', 'guitar')).toBe(false);
    expect(met('mood', 'sparkly')).toBe(true);
    expect(met('mood', 'cozy')).toBe(false);
    expect(met('pitch', 7)).toBe(true);
    expect(met('pitch', 5)).toBe(false);
    expect(met('count', 4)).toBe(true);
    expect(met('count', 5)).toBe(false);
    expect(met('cover', 'record')).toBe(true);
    expect(met('cover', 'sheet')).toBe(false);
    expect(met('sticker', 'heart')).toBe(true);
    expect(met('seal', 'star')).toBe(true);
    expect(met('seal', 'moon')).toBe(false);
    expect(met('pitch:7', 7)).toBe(true);
    expect(met('instrument:guitar', 'guitar')).toBe(false);
    expect(composerHasPitch(payload, 4)).toBe(true);
    expect(composerNoteCount(payload)).toBe(4);
    expect(composerPitchesUsed(payload)).toEqual([0, 2, 4, 7]);
    // 첫 주문(반짝이는 분위기 + 음표 4개 이상) 통과
    expect(validateComposerConditions(FIRST_COMPOSER_ORDER.conditions)).toBe(true);
    expect(evaluateComposerOrder(FIRST_COMPOSER_ORDER.conditions, payload).every((c) => c.met)).toBe(true);
    // 잘못된 조건은 거절
    expect(validateComposerConditions([])).toBe(false);
    expect(validateComposerConditions([{ key: 'instrument', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateComposerConditions([{ key: 'pitch', label: '', icon: '', hint: '', value: 8 }])).toBe(false);
    expect(validateComposerConditions([{ key: 'count', label: '', icon: '', hint: '', value: COMPOSER_LIMITS.notes + 1 }])).toBe(false);
    // 라운드10-2차 — 바이올린 · 화음 · 새 표지/스티커 조건
    expect(met('instrument', 'violin')).toBe(false);
    expect(met('chord', true)).toBe(false);
    expect(met('cover', 'garden')).toBe(false);
    expect(validateComposerConditions([{ key: 'chord', label: '', icon: '', hint: '', value: true }])).toBe(true);
    const chordy = sanitizeComposerPayload({ ...COMPOSER_OK, notes: [...COMPOSER_OK.notes, { beat: COMPOSER_OK.notes[0].beat, pitch: (COMPOSER_OK.notes[0].pitch + 2) % 8 }] });
    expect(met('chord', true)).toBe(false);
    expect(evaluateComposerCondition({ key: 'chord', label: '', icon: '', hint: '', value: true }, chordy)).toBe(true);
    expect(evaluateComposerCondition({ key: 'chord', label: '', icon: '', hint: '', value: false }, chordy)).toBe(false);
    expect(evaluateComposerCondition({ key: 'instrument', label: '', icon: '', hint: '', value: 'violin' }, sanitizeComposerPayload({ instrument: 'violin' }))).toBe(true);
    expect(evaluateComposerCondition({ key: 'cover', label: '', icon: '', hint: '', value: 'rainbow' }, sanitizeComposerPayload({ cover: 'rainbow' }))).toBe(true);
    expect(evaluateComposerCondition({ key: 'sticker', label: '', icon: '', hint: '', value: 'flower' }, sanitizeComposerPayload({ sticker: 'flower' }))).toBe(true);
    expect(validateComposerConditions([{ key: 'count', label: '', icon: '', hint: '', value: 3 }, { key: 'count', label: '', icon: '', hint: '', value: 4 }, { key: 'mood', label: '', icon: '', hint: '', value: 'cozy' }])).toBe(false);
    // 풀의 모든 주문은 형식이 맞고, 빠른 완성으로 조건을 채울 수 있다
    for (const t of COMPOSER_ORDER_POOL) {
      expect(validateComposerConditions(t.conditions), t.templateId).toBe(true);
      const done = completeComposerConditions(emptyComposerPayload(), t.conditions);
      expect(evaluateComposerOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      expect(done.notes.length, t.templateId).toBeGreaterThanOrEqual(1);
      expect(done.notes.length, t.templateId).toBeLessThanOrEqual(COMPOSER_LIMITS.notes);
    }
    // 빠른 완성 — 높은 도 + 음표 6개 + 별빛 무대 표지 + 별 도장
    const done = completeComposerConditions(emptyComposerPayload(), [
      { key: 'pitch', label: '', icon: '', hint: '', value: 7 },
      { key: 'count', label: '', icon: '', hint: '', value: 6 },
    ]);
    expect(done.notes.length).toBeGreaterThanOrEqual(6);
    expect(done.notes.some((n) => n.pitch === 7)).toBe(true);
    // 이미 조건을 채운 멜로디는 그대로 둔다
    const keep = completeComposerConditions(payload, FIRST_COMPOSER_ORDER.conditions);
    expect(keep.notes).toEqual(payload.notes);
    expect(keep.mood).toBe('sparkly');
  });

  it('추천 이름·기억 토큰 — 분위기+악기 이름으로 짓고, 음표 색·악기를 토큰으로 남긴다', () => {
    expect(suggestComposerTitle(COMPOSER_OK)).toBe('반짝이는 피아노 멜로디');
    expect(suggestComposerTitle({ ...COMPOSER_OK, mood: 'bright', instrument: 'xylophone' })).toBe('신나는 실로폰 멜로디');
    expect(suggestComposerTitle({ ...COMPOSER_OK, mood: 'cozy', instrument: 'guitar' })).toBe('포근한 기타 멜로디');
    expect(suggestComposerTitle(emptyComposerPayload())).toBe('포근한 피아노 멜로디');
    expect(composerNoteColors(COMPOSER_OK)).toEqual([PITCH_BY_INDEX[0].hex, PITCH_BY_INDEX[2].hex, PITCH_BY_INDEX[4].hex]);
    expect(composerTopPitchIds(COMPOSER_OK)).toEqual(['0', '2', '4']);
    const token = workTokenOf({ jobId: 'composer' as WorkKind, title: '반짝이는 피아노 멜로디', payload: COMPOSER_OK as unknown as Record<string, unknown> });
    expect(token).toMatchObject({ jobId: 'composer', title: '반짝이는 피아노 멜로디', look: 'piano' });
    expect(token!.note).toContain('반짝이는');
    expect(token!.note).toContain('레코드판');
    expect(token!.note).toContain('음표 4개');
    const view = memoryWorkView(token!);
    expect(view.lookLabel).toBe('피아노');
    expect(view.swatches).toContain(PITCH_BY_INDEX[0].hex);
    expect(view.swatches).toContain(PITCH_BY_INDEX[2].hex);
    // 기본 멜로디 3종은 각각 10개 이상 음표를 가진다
    for (const m of COMPOSER_MOODS) {
      expect(presetMelodyFor(m.id).length).toBeGreaterThanOrEqual(10);
      expect(new Set(presetMelodyFor(m.id).map((n) => n.beat)).size).toBe(presetMelodyFor(m.id).length);
    }
  });

  it('멜로디 재생 계획 — 박자 간격·악기 음역·최대 음 수·전체 길이가 실제 소리 계획과 맞는다', () => {
    const plan = composerMelodyPlan(COMPOSER_OK);
    expect(plan.notes).toHaveLength(4);
    expect(plan.beatMs).toBeCloseTo(60000 / 112, 3);
    expect(plan.notes[0].midi).toBe(60);
    expect(plan.notes[3].midi).toBe(72);
    expect(plan.notes[1].timeMs).toBeCloseTo(plan.beatMs, 3);
    expect(plan.notes[3].when).toBeCloseTo((3 * plan.beatMs) / 1000, 3);
    expect(composerMelodyBeats(COMPOSER_OK)).toBe(4);
    expect(composerMelodyDurationMs(COMPOSER_OK)).toBe(Math.round(4 * composerBeatMs('sparkly') + 420));
    expect(plan.durationMs).toBe(composerMelodyDurationMs(COMPOSER_OK));
    // 광장 '살짝 울리기' — 앞 6개만
    const long = sanitizeComposerPayload({ ...COMPOSER_OK, notes: presetMelodyFor('sparkly') });
    const short = composerMelodyPlan(long, { maxNotes: 6 });
    expect(short.notes).toHaveLength(6);
    expect(short.durationMs).toBeLessThan(composerMelodyPlan(long).durationMs);
    // 빈 멜로디는 0개
    const emptyPlan = composerMelodyPlan(emptyComposerPayload());
    expect(emptyPlan.notes).toHaveLength(0);
    expect(emptyPlan.durationMs).toBe(0);
  });

  it('Web Audio — 음표 톡톡(playPitch)과 내 곡 들어보기(playMelody)가 실제 합성 엔진에 기록된다', () => {
    const before = sound.getState().melody;
    sound.playPitch('piano', 64);
    sound.playPitch('musicbox', 72);
    const afterTap = sound.getState().melody;
    expect(afterTap.tapCount).toBe(before.tapCount + 2);
    expect(afterTap.lastInstrument).toBe('musicbox');
    expect(afterTap.lastMidi).toBe(72);

    const res = playComposerMelody(COMPOSER_OK);
    const st = sound.getState().melody;
    expect(st.playCount).toBe(before.playCount + 1);
    expect(st.lastInstrument).toBe('piano');
    expect(st.lastNotes).toBe(4);
    expect(st.lastDurationMs).toBe(composerMelodyDurationMs(COMPOSER_OK));
    expect(st.playing).toBe(true);
    expect(res.notes).toBe(4);
    expect(res.durationMs).toBe(composerMelodyDurationMs(COMPOSER_OK));
    res.stop();
    expect(sound.getState().melody.playing).toBe(false);
    // 빈 멜로디는 아무것도 예약하지 않는다
    const empty = playComposerMelody(emptyComposerPayload());
    expect(empty.notes).toBe(0);
    expect(empty.durationMs).toBe(0);
    empty.stop();
  });

  it('주문 완성·자유 창작으로 작곡가 작품이 저장되고, 조건이 안 맞으면 저장되지 않는다', () => {
    let g = addShop(freeVillage(), 'p7', 'composer', '도레미');
    const mission = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'composer', 4000);
    g = { ...g, missions: [mission] };
    // 분위기가 다르고 음표가 2개뿐 → conditions_not_met
    const wrong = sanitizeComposerPayload({ ...COMPOSER_OK, mood: 'cozy', notes: [{ beat: 0, pitch: 0 }, { beat: 1, pitch: 2 }] });
    const bad = applyMissionCompletion(g, { missionId: mission.id, work: { title: '포근한 멜로디', payload: wrong }, now: 5000 });
    expect(bad.result.ok).toBe(false);
    expect(bad.result.reason).toBe('conditions_not_met');
    expect(bad.result.checks.map((c) => c.met)).toEqual([false, false]);
    expect(bad.data.works).toHaveLength(0);
    expect(evaluateConditionsForJob('composer', mission.concreteConditions, COMPOSER_OK).every((c) => c.met)).toBe(true);

    const ok = applyMissionCompletion(g, { missionId: mission.id, work: { title: '반짝이는 첫 멜로디', payload: COMPOSER_OK }, now: 6000 });
    expect(ok.result.ok).toBe(true);
    expect(ok.result.coinsGained).toBe(FIRST_COMPOSER_ORDER.reward.coins + 80);
    expect(ok.result.workId).toBeTruthy();
    const saved = ok.data.works.find((w) => w.id === ok.result.workId)!;
    expect(saved.jobId).toBe('composer');
    expect(saved.type).toBe('composer');
    const sp = saved.payload as unknown as ComposerWorkPayload;
    expect(sp.kind).toBe('composer');
    expect(sp.notes).toHaveLength(4);
    expect(sp.instrument).toBe('piano');
    expect(sp.cover).toBe('record');
    // v3 8단계: 첫 작품 추억 카드 「첫 작곡가 작품 「…」 완성!」
    const card = memoryBookOf(ok.data.village).find((e) => e.kind === 'first-work' && e.jobId === 'composer')!;
    expect(card).toBeTruthy();
    expect(card.title).toBe('첫 작곡가 작품 「반짝이는 첫 멜로디」 완성!');
    expect(card.work).toMatchObject({ jobId: 'composer', look: 'piano' });
    expect(card.summary).toContain('별빛 음악실');
    expect(checkInvariants(ok.data)).toEqual([]);

    // 자유 창작
    const free = applyFreeWork(ok.data, { ...COMPOSER_OK, instrument: 'musicbox', cover: 'starlight', seal: 'moon' }, '별빛 오르골', 7000);
    expect(free.result.ok).toBe(true);
    expect(free.data.works.filter((w) => w.jobId === 'composer')).toHaveLength(2);
    // sanitizeWorkPayload 가 composer 를 처리한다
    const san = sanitizeWorkPayload({ ...COMPOSER_OK, instrument: 'nope' as never, cover: 'nope' as never, notes: [{ beat: 99, pitch: 1 }] } as ComposerWorkPayload);
    expect(san.kind).toBe('composer');
    expect((san as ComposerWorkPayload).instrument).toBe('piano');
    expect((san as ComposerWorkPayload).cover).toBe('record');
    expect((san as ComposerWorkPayload).notes).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 8단계 ③: 앨범 · 광장 전시 · 삭제 보호 · 이벤트 · 추억첩 · 성장', () => {
  it('완성한 멜로디 앨범을 마을 광장에 전시하고, 앨범에서 지우면 광장·진열·이벤트 참조가 안전하게 정리된다', () => {
    let g = addShop(freeVillage(), 'p7', 'composer', '도레미');
    const work = makeComposerWork(g, 'w-comp-1', '반짝이는 피아노 멜로디');
    g = { ...g, works: [work] };
    const on = togglePlazaDisplay(g, work.id, 5000);
    expect(on.ok).toBe(true);
    expect(on.on).toBe(true);
    expect(plazaDisplayIdsOf(on.data.village)).toEqual([work.id]);
    expect(plazaDisplayWorksOf(on.data).map((w) => w.title)).toEqual(['반짝이는 피아노 멜로디']);
    // 광장은 최대 3개 — 4번째는 거절
    let full = on.data;
    for (let i = 2; i <= 4; i++) {
      full = { ...full, works: [...full.works, makeComposerWork(full, `w-comp-${i}`, `멜로디 ${i}`)] };
      const r = togglePlazaDisplay(full, `w-comp-${i}`, 5100 + i);
      if (i <= 3) expect(r.ok).toBe(true);
      else expect(r.reason).toBe('full');
      full = r.data;
    }
    // 작품이 스토어의 오늘 소식 단계에 연결돼 있어도 삭제가 참조를 지운다
    const linked = {
      ...on.data,
      buildings: on.data.buildings.map((b) => ({ ...b, displayedWorkIds: [work.id] })),
    };
    expect(checkInvariants(linked)).toEqual([]);
    const del = deleteWork(linked, work.id, 6000);
    expect(del.works.some((w) => w.id === work.id)).toBe(false);
    expect(plazaDisplayIdsOf(del.village)).toEqual([]);
    expect(del.buildings[0].displayedWorkIds ?? []).toEqual([]);
    expect(checkInvariants(del)).toEqual([]);
  });

  it('마을 소식 — 음악실 하나만 있어도 작곡가 소식이 열리고, 멜로디 앨범을 만들면 단계가 채워진다', () => {
    let g = addShop(freeVillage(), 'p7', 'composer', '도레미');
    g = ensureVillageEventsLegacy(g, 5000).data;
    const main = activeEventsOf(g).find((e) => e.scope === 'main')!;
    expect(main).toBeTruthy();
    expect(main.steps[0].jobId).toBe('composer');
    expect(main.steps[0].acceptKind).toBe('composer');
    expect(['solo-guest-composer', 'solo-visit-composer']).toContain(main.templateId);
    expect(main.steps[0].instruction).toMatch(/멜로디|음악/);
    g = acceptEventQuest(g, main.eventId, 5500).data;
    const saved = applyFreeWork(g, COMPOSER_OK, '소식용 멜로디', 6000);
    const adv = advanceEventsForWork(saved.data, { id: saved.result.workId!, title: '소식용 멜로디', jobId: 'composer' }, 6100);
    const after = adv.data;
    const doneMain = eventsStateOf(after.village).events.find((e) => e.eventId === main.eventId)!;
    expect(doneMain.status).toBe('ready_to_report');
    expect(doneMain.steps[0].done).toBe(true);
    const rep = reportEventQuest(after, main.eventId, 6200);
    expect(rep.ok).toBe(true);
    const doneData = rep.data;
    expect(eventsStateOf(doneData.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('done');
    expect(memoryBookOf(doneData.village).some((e) => e.kind === 'event')).toBe(true);
    expect(growthPointsOf(doneData)).toBeGreaterThanOrEqual(3);
    expect(growthInfoOf(doneData).points).toBe(growthPointsOf(doneData));
    expect(checkInvariants(doneData)).toEqual([]);
  });

  it('단골 손님 취향(composer) — 음악을 좋아하는 손님 2명이 소개로 풀리고, 음악 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const composerGuests = GUEST_POOL.filter((g) => g.likesKind === 'composer');
    expect(composerGuests.map((g) => g.id)).toEqual(['g_rideum', 'g_melody']);
    expect(guestDefOf('g_rideum')?.introduces).toBe('g_melody');
    expect(guestDefOf('g_yeolmae')?.introduces).toBe('g_rideum');
    expect(composerGuests.every((g) => !g.starter)).toBe(true);

    let g = gameWithShops(['baker', 'composer']);
    const state = { ...eventsStateOf(g.village), unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_rideum', 'g_melody'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_rideum' }, 6000)!;
    expect(ev.guestId).toBe('g_rideum');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('composer');
    expect(ev.steps[0].acceptKind).toBe('composer');
    expect(ev.title).toContain('별빛 음악실');
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_rideum', { workTitle: '반짝이는 피아노 멜로디', workKind: 'composer', workId: 'w-c1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('composer');
    expect(last!.stamp.lastWorkTitle).toBe('반짝이는 피아노 멜로디');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_melody');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('개업 가게 수 맞춤 소식 — 작곡가가 낀 두 가게 합동 소식이 여섯 쌍 모두 있고, 릴레이 소식에 작곡가 단계가 들어간다', () => {
    const others: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer'];
    const plots = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    for (const other of others) {
      const duo = addShop(addShop(freeVillage(), plots[0], 'composer', '도레미'), plots[1], other, `${other} 크루`);
      const main = buildMainEvent(duo, eventsStateOf(duo.village), 2, 5000)!;
      expect(main.kind, other).toBe('duo');
      expect(main.templateId, other).toMatch(/^duo-/);
      expect(main.templateId, other).toContain('composer');
      expect(main.steps.map((s) => s.jobId).sort(), other).toEqual(['composer', other].sort());
      const compStep = main.steps.find((s) => s.jobId === 'composer')!;
      expect(compStep.acceptKind).toBe('composer');
      expect(compStep.instruction).toMatch(/음악실/);
    }
    // 가게 6곳(작곡가 포함)이면 아직 별빛 축제 전 — 일반 릴레이(작품 종류 가게만 단계로)
    const six = gameWithShops(['baker', 'florist', 'fashion', 'farmer', 'artist', 'composer']);
    const relay = buildMainEvent(six, eventsStateOf(six.village), 1, 6000)!;
    expect(relay.kind).toBe('relay');
    expect(isStarFestivalEvent(relay)).toBe(false);
    expect(relay.steps.map((s) => s.jobId)).toEqual(['baker', 'florist', 'fashion', 'farmer', 'artist', null]);
    expect(relay.steps[4].acceptKind).toBe('artist');
    // 릴레이에서 작곡가 단계(예: 5곳에 작곡가만 딱 맞게 들어온 경우)를 진행할 수 있다
    const evActive = {
      ...relay,
      status: 'active' as const,
      acceptedAt: 7000,
      giverJobId: 'composer' as JobId,
      steps: [
        { jobId: 'composer' as JobId, instruction: '음악실에서 작품을 만들어요', acceptKind: 'composer' as WorkKind, done: false },
        { jobId: null, instruction: '광장 파티', acceptKind: null, done: false },
      ],
      step: 0,
    };
    const relayWork = makeComposerWork(six, 'w-relay-comp', '릴레이 멜로디');
    const withEvent = { ...six, works: [...six.works, relayWork], village: { ...six.village, villageEvents: { ...eventsStateOf(six.village), events: [evActive] } } };
    const adv = advanceEventsForWork(withEvent, { id: 'w-relay-comp', title: '릴레이 멜로디', jobId: 'composer' }, 7000);
    const cur = eventsStateOf(adv.data.village).events.find((e) => e.eventId === relay.eventId)!;
    expect(cur.step).toBe(1);
    expect(cur.steps[0].done).toBe(true);
    expect(checkInvariants(adv.data)).toEqual([]);
  });

  it('신규 직업 ③ 호텔리어 — 열 가게가 모두 모이면 「마을 별빛 축제」 대형 릴레이가 열리고, 열 단계 + 광장 별빛 무대 축하로 완료된다', () => {
    expect(STAR_FESTIVAL_MIN_SHOPS).toBe(10);
    const all: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
    let g = gameWithShops(all);
    expect(g.buildings).toHaveLength(10);
    expect(checkInvariants(g)).toEqual([]);

    // ensureVillageEventsLegacy 로 자연스럽게 생성
    g = ensureVillageEventsLegacy(g, 8000).data;
    const main = activeEventsOf(g).find((e) => e.scope === 'main')!;
    expect(main).toBeTruthy();
    expect(main.title).toBe('마을 별빛 축제');
    expect(main.templateId).toBe(STAR_FESTIVAL.templateId);
    expect(isStarFestivalEvent(main)).toBe(true);
    expect(main.kind).toBe('relay');
    expect(main.icon).toBe('stars');
    expect(main.steps).toHaveLength(11);
    expect(main.steps.slice(0, 10).map((s) => s.jobId)).toEqual(['baker', 'florist', 'fashion', 'farmer', 'artist', 'composer', 'vet', 'stargazer', 'teacher', 'hotelier']);
    expect(main.steps.slice(0, 10).map((s) => s.acceptKind)).toEqual(['baker', 'florist', 'fashion', 'farmer', 'artist', 'composer', 'vet', 'stargazer', 'teacher', 'hotelier']);
    expect(main.steps[5].instruction).toContain('피날레 멜로디');
    expect(main.steps[7].instruction).toContain('별자리');
    expect(main.steps[8].instruction).toContain('동화');
    expect(main.steps[9].instruction).toContain('호텔');
    expect(main.steps[10].jobId).toBeNull();
    expect(main.steps[10].instruction).toContain('별빛 무대');
    expect(main.reward).toEqual({ coins: 160, xp: 100 });
    expect(main.summary).toContain('열 가게');
    expect(main.guestId).toBeTruthy();

    // 열 가게를 하나씩 차례로 작품으로 채운다 — 마지막에 광장 별빛 무대(finale)가 기다린다
    const festOrder: JobId[] = ['baker', 'florist', 'fashion', 'farmer', 'artist', 'composer', 'vet', 'stargazer', 'teacher', 'hotelier'];
    const festWorks: Work[] = festOrder.map((j) => ({
      id: `w-fest-${j}`,
      villageId: g.village.id,
      jobId: j,
      type: j,
      title: `${JOB_BY_ID[j].name} 축제 작품`,
      payload: { kind: j },
      createdAt: 3000,
      updatedAt: 3000,
      version: 1,
    }));
    // 라운드9: 별빛 축제 부탁을 수락해야 진행된다
    g = acceptEventQuest(g, main.eventId, 8050).data;
    let d: GameData = { ...g, works: festWorks };
    for (const jobId of festOrder) {
      const res = advanceEventsForWork(d, { id: `w-fest-${jobId}`, title: `${jobId} 축제 작품`, jobId }, 8100);
      d = res.data;
      // 깜짝 손님 소식이 함께 완료될 수 있지만, 별빛 축제(메인)는 아직 끝나지 않는다
      expect(res.completions.filter((c) => c.eventId === main.eventId)).toHaveLength(0);
    }
    const cur = eventsStateOf(d.village).events.find((e) => e.eventId === main.eventId)!;
    // 모든 가게 단계를 해결하면 보고 대기(ready_to_report) — 광장 별빛 무대 축하로 마무리
    expect(cur.status).toBe('ready_to_report');
    expect(cur.step).toBe(10);
    expect(cur.steps.slice(0, 10).every((s) => s.done)).toBe(true);
    expect(currentStepOf(cur)?.jobId).toBeNull();
    const fin = finaleEventOf(d);
    expect(fin?.eventId).toBe(main.eventId);
    // 광장 별빛 무대 축하 → 완료·보상·추억첩·성장
    const beforeCoins = d.village.coins;
    const beforeXp = d.jobProgress.find((p) => p.jobId === 'baker')!.xp;
    const done = completeFinaleEvent(d, main.eventId, 9000);
    expect(done.ok).toBe(true);
    expect(done.completion?.title).toBe('마을 별빛 축제');
    expect(done.completion?.rewardCoins).toBe(160);
    expect(done.completion?.rewardXp).toBe(100);
    expect(done.completion?.doneLine).toContain('별빛 축제');
    const after = done.data;
    expect(after.village.coins).toBe(beforeCoins + 160);
    expect(after.jobProgress.find((p) => p.jobId === 'baker')!.xp).toBe(beforeXp + 100);
    const doneEv = eventsStateOf(after.village).events.find((e) => e.eventId === main.eventId)!;
    expect(doneEv.status).toBe('done');
    expect(finaleEventOf(after)).toBeNull();
    expect(activeEventsOf(after).some((e) => e.scope === 'main')).toBe(false);
    const memCard = memoryBookOf(after.village).find((e) => e.kind === 'event' && e.title === '마을 별빛 축제');
    expect(memCard).toBeTruthy();
    expect(memCard!.summary).toContain('별빛');
    expect(growthPointsOf(after)).toBeGreaterThanOrEqual(10 * 2 + 1); // 가게 10곳(20점) + 완료한 축제
    expect(growthInfoOf(after).level).toBeGreaterThanOrEqual(4); // 작은 무대·축제 배너가 열린 성장 단계
    expect(checkInvariants(after)).toEqual([]);
    // 진행 화면용 뱃지 — 별빛 축제는 광장 뱃지(jobId null)로 잡힌다
    expect(eventsStateOf(after.village).events.filter((e) => e.status === 'active' && e.scope === 'main').length).toBe(0);
  });

  it('아홉 가게가 모이면 이미 떠 있던 「아직 손대지 않은」 메인 소식은 별빛 축제로 바뀌고, 이미 시작한 메인 소식은 그대로 둔다', () => {
    const all: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
    // 예전: 6가게 시절의 솔로 메인 소식이 아직 시작 전(step 0)으로 떠 있던 상태에서 7·8·9번째 가게를 지은 경우
    let six = gameWithShops(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer']);
    six = ensureVillageEventsLegacy(six, 9000).data;
    const oldMain = activeEventsOf(six).find((e) => e.scope === 'main')!;
    expect(isStarFestivalEvent(oldMain)).toBe(false);
    expect(oldMain.step).toBe(0);
    const seven = addShop(six, 'p7', 'composer', '도레미');
    const eight = addShop(seven, 'p10', 'stargazer', '루나');
    const nine = addShop(eight, 'p9', 'teacher', '초롱');
    const ten = addShop(nine, 'p8', 'hotelier', '하늬');
    const upgraded = ensureVillageEventsLegacy(ten, 9100).data;
    const evs = eventsStateOf(upgraded.village).events;
    const newMain = evs.find((e) => (e.status === 'available' || e.status === 'active') && e.scope === 'main')!;
    expect(newMain.title).toBe('마을 별빛 축제');
    expect(isStarFestivalEvent(newMain)).toBe(true);
    expect(evs.find((e) => e.eventId === oldMain.eventId)?.status).toBe('skipped');
    expect(checkInvariants(upgraded)).toEqual([]);

    // 이미 한 단계 진행한 메인 소식은 건드리지 않는다
    const started = ensureVillageEventsLegacy(six, 9200).data;
    const mainStarted = eventsStateOf(started.village).events.map((e) => (e.scope === 'main' && (e.status === 'available' || e.status === 'active') ? { ...e, status: 'active' as const, acceptedAt: 9250, step: 1, steps: e.steps.map((st, i) => (i === 0 ? { ...st, done: true } : st)) } : e));
    const sixStarted: GameData = { ...started, village: { ...started.village, villageEvents: { ...eventsStateOf(started.village), events: mainStarted } } };
    const sevenStarted = addShop(sixStarted, 'p7', 'composer', '도레미');
    const eightStarted = addShop(sevenStarted, 'p10', 'stargazer', '루나');
    const nineStarted = addShop(eightStarted, 'p9', 'teacher', '초롱');
    const kept = ensureVillageEventsLegacy(nineStarted, 9300).data;
    const keptMain = activeEventsOf(kept).find((e) => e.scope === 'main')!;
    expect(isStarFestivalEvent(keptMain)).toBe(false);
    expect(keptMain.eventId).toBe(oldMain.eventId);
    expect(keptMain.step).toBe(1);
    expect(checkInvariants(kept)).toEqual([]);
    // 빈 배열 가드 — 열 직업이 모두 목록에 있다
    expect(all.length).toBe(10);
  });

  it('10종 직업이 서로 충돌 없이 동작한다 — 10개 가게를 지은 마을에서 모든 직업의 첫 주문 형식·작품 종류·이벤트 진행이 유효하다', () => {
    const all: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
    const g = gameWithShops(all);
    for (const jid of all) {
      expect(JOB_BY_ID[jid].playable, jid).toBe(true);
      const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, jid, 4000);
      expect(m.jobId, jid).toBe(jid);
      expect(validateConditionsForJob(jid, m.concreteConditions), jid).toBe(true);
      expect(greeterOfShop(g, jid), jid).toBeTruthy();
      expect(crewOfShop(g, jid)?.id, jid).toBe(greeterOfShop(g, jid)?.id);
    }
    expect(checkInvariants(g)).toEqual([]);
    // 열 가게가 모두 들어간 마을 소식이 10단계 + 광장 축제로 유지된다
    const main = buildMainEvent(g, eventsStateOf(g.village), 3, 5000)!;
    expect(main.steps.filter((s) => s.jobId).length).toBe(10);
    expect(new Set(main.steps.filter((s) => s.jobId).map((s) => s.jobId)).size).toBe(10);
    for (const s of main.steps) expect(s.instruction.length, String(s.jobId)).toBeGreaterThan(4);
  });

  it('백업 호환 — 작곡가 작품이 든 백업 내보내기·검증·복원이 되고, 가벼운 백업은 음표를 12개까지 담는다·이상한 작품은 걸러진다', () => {
    let g = addShop(freeVillage(), 'p7', 'composer', '도레미');
    const res = applyFreeWork(g, COMPOSER_OK, '반짝이는 피아노 멜로디', 7000);
    g = res.data;
    const backup = buildBackup(g, 7100);
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    const validated = validateBackupObject(backup, { targetSlotId: 2 as SlotId });
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const w = imp.works.find((x) => x.jobId === 'composer' && x.title === '반짝이는 피아노 멜로디')!;
    expect(w).toBeTruthy();
    expect((w.payload as unknown as ComposerWorkPayload).notes).toHaveLength(4);
    expect(checkInvariants(imp)).toEqual([]);
    // 가벼운 백업 — 음표가 12개를 넘어도 12개까지만
    const many: ComposerWorkPayload = { ...COMPOSER_OK, notes: Array.from({ length: 12 }, (_, i) => ({ beat: i, pitch: i % 8 })) };
    const big = { ...g, works: [makeComposerWork(g, 'w-big', '긴 멜로디', many)] };
    const compact = buildCompactBackup(big, 7300);
    const cw = compact.data.works.find((x) => x.id === 'w-big')!;
    expect((cw.payload as unknown as ComposerWorkPayload).notes).toHaveLength(12);
    // 잘못된 작곡가 페이로드는 백업 검증에서 걸러진다
    const broken = buildBackup(g, 7400);
    const bw = broken.data.works.find((x) => x.jobId === 'composer')!;
    delete (bw.payload as Record<string, unknown>).notes;
    const badValid = validateBackupObject(broken, { targetSlotId: 2 as SlotId });
    expect(badValid.ok).toBe(false);
    expect(badValid.errors.some((e) => e.includes('음악 작품'))).toBe(true);
  });

  it('기존 4·5·6종 세이브 호환 — 작곡가가 없던 저장도 마이그레이션·불러오기에서 깨지지 않는다', () => {
    // 예전 4가게 세이브
    const legacy4 = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    expect(legacy4.buildings).toHaveLength(4);
    expect(migrateGameData(legacy4, 2000).buildings).toHaveLength(4);
    expect(checkInvariants(migrateGameData(legacy4, 2000))).toEqual([]);
    // 6가게(작곡가 이전) 빈 마을 세이브 — 작곡가 진행 정보·주문 누적이 없던 저장
    let six = gameWithShops(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer']);
    const stripped: GameData = {
      ...six,
      jobProgress: six.jobProgress.filter((p) => p.jobId !== 'composer'),
      village: { ...six.village, orderCounts: Object.fromEntries(Object.entries(six.village.orderCounts ?? {}).filter(([k]) => k !== 'composer')) },
    };
    const migrated = migrateGameData(stripped, 3000);
    expect(migrated.buildings).toHaveLength(6);
    expect(migrated.jobProgress.some((p) => p.jobId === 'composer')).toBe(true);
    expect(migrated.village.orderCounts?.composer).toBe(0);
    expect(checkInvariants(migrated)).toEqual([]);
    const info = shopGrowthInfo(migrated);
    expect(info.canGrow).toBe(true);
    expect(info.remainingJobs).toEqual(['composer', 'stargazer', 'teacher', 'hotelier']);
    expect(info.cost).toBe(350);
    const res = buildShopOnPlot(rich(migrated, 350), 'p7', 'composer', '별빛 음악실', { name: '도레미', appearance: OTHER_APP }, 4000);
    expect(res.ok).toBe(true);
    expect(res.data.buildings).toHaveLength(7);
    expect(checkInvariants(res.data)).toEqual([]);
    // 신규 직업 ③ 호텔리어: 7개 가게 뒤에도 별지기(8번째, 400코인)·교사(9번째, 450코인)·호텔리어(10번째, 500코인)가 남아 있다
    expect(shopGrowthInfo(res.data).canGrow).toBe(true);
    expect(shopGrowthInfo(res.data).remainingJobs).toEqual(['stargazer', 'teacher', 'hotelier']);
    expect(shopGrowthInfo(res.data).cost).toBe(400);
    const res8 = buildShopOnPlot(rich(res.data, 400), 'p10', 'stargazer', '별빛 천문대', { name: '루나', appearance: OTHER_APP }, 4500);
    expect(res8.ok).toBe(true);
    expect(res8.data.buildings).toHaveLength(8);
    expect(checkInvariants(res8.data)).toEqual([]);
    expect(shopGrowthInfo(res8.data).canGrow).toBe(true);
    expect(shopGrowthInfo(res8.data).remainingJobs).toEqual(['teacher', 'hotelier']);
    expect(shopGrowthInfo(res8.data).cost).toBe(450);
    const res9 = buildShopOnPlot(rich(res8.data, 450), 'p9', 'teacher', '무지개 학교', { name: '초롱', appearance: OTHER_APP }, 4600);
    expect(res9.ok).toBe(true);
    expect(res9.data.buildings).toHaveLength(9);
    expect(checkInvariants(res9.data)).toEqual([]);
    expect(shopGrowthInfo(res9.data).canGrow).toBe(true);
    expect(shopGrowthInfo(res9.data).remainingJobs).toEqual(['hotelier']);
    expect(shopGrowthInfo(res9.data).cost).toBe(500);
    const res10 = buildShopOnPlot(rich(res9.data, 500), 'p8', 'hotelier', '구름 호텔', { name: '하늬', appearance: OTHER_APP }, 4700);
    expect(res10.ok).toBe(true);
    expect(res10.data.buildings).toHaveLength(10);
    expect(checkInvariants(res10.data)).toEqual([]);
    expect(shopGrowthInfo(res10.data).canGrow).toBe(false);
    six = res10.data;
    // 예전 4가게 세이브는 4개 그대로이고 작곡가를 몰래 지어 주지 않는다
    expect(buildShopOnPlot(legacy4, 'p7', 'composer', undefined, { name: '도레미', appearance: OTHER_APP }, 5000).ok).toBe(false);
    expect(checkInvariants(legacy4)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 8단계 ④: 스토어 흐름 — 가게 짓기 · 작곡가 미니게임 진입 · 주문 완료 · 화면 복귀', () => {
  it('[이대로 바로 열기] 로 작곡가 가게를 지으면 전담 크루(도레미)와 기본 배치가 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p7');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p7');
    const ok = await useGame.getState().buildShopWithPreset('composer', '별빛 음악실');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0].jobId).toBe('composer');
    expect(d.buildings[0].plotId).toBe('p7');
    expect(d.buildings[0].customName).toBe('별빛 음악실');
    const crew = crewOfShop(d, 'composer')!;
    expect(crew.name).toBe('도레미');
    expect(crew.appearance.outfitStyle).toBe('sweater');
    expect(crew.appearance.outfitColor).toBe('#9DBBD1');
    expect(crew.appearance.accessory).toBe('hairpin');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_COMPOSER_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'composer')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('작곡가 주문을 열면 첫 주문(반짝이는 첫 멜로디)이 생기고, 주문 완성·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p7', 'composer', '도레미');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'composer');
    let st = useGame.getState();
    expect(st.screen).toBe('composer');
    expect(st.activeJobId).toBe('composer');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('composer');
    expect(mission.templateId).toBe('composer-first');
    expect(mission.orderTitle).toBe('반짝이는 첫 멜로디');
    expect(useGame.getState().activityDrafts).toEqual({});

    const done = await useGame.getState().completeOrder('반짝이는 첫 멜로디', COMPOSER_OK);
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork.jobId).toBe('composer');
    expect(st.data!.jobProgress.find((p) => p.jobId === 'composer')!.xp).toBeGreaterThanOrEqual(FIRST_COMPOSER_ORDER.reward.xp);
    expect(checkInvariants(st.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(풀에서 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'composer');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(COMPOSER_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('composer');

    // 자유 창작 + 앨범 왕복(만들던 화면으로) + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'composer');
    expect(useGame.getState().screen).toBe('composer');
    const freeRes = await useGame.getState().saveFreeCreation('별빛 오르골', { ...COMPOSER_OK, instrument: 'musicbox', cover: 'starlight' });
    expect(freeRes.ok).toBe(true);
    useGame.getState().openAlbum();
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('composer');
    await useGame.getState().openBaker('free', freeRes.workId!, 'composer');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('composer');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 8단계 ⑤: 화면 · 에셋 연결 확인', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('작곡가 화면·라우팅·주문 풀·앨범 재생·광장 탭·오늘의 마을·자동 새로고침 보호에 작곡가가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/ComposerScreen'))");
    expect(app).toContain("effectiveScreen === 'composer'");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'composer'");
    expect(store).toContain('composer: { first: FIRST_COMPOSER_ORDER, pool: COMPOSER_ORDER_POOL }');
    expect(store).toContain("'composer'");
    expect(store).toContain("composer: 'composer'");
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('composer: { first: FIRST_COMPOSER_ORDER, pool: COMPOSER_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    expect(album).toContain('data-testid="work-listen-btn"');
    expect(album).toContain('playComposerMelody');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("composer: '작곡 주문 받기'");
    expect(interior).toContain("composer: ['별빛 음악실'");
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'composer'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'composer'");
    expect(works).toContain('renderComposerCanvas');
    const soundSrc = read('src/audio/sound.ts');
    expect(soundSrc).toContain('composer: {');
    expect(soundSrc).toContain('playPitch(');
    expect(soundSrc).toContain('playMelody(');
    const village = read('src/pixi/VillageScene.tsx');
    expect(village).toContain('onPlazaWorkTap');
    expect(village).toContain('spawnPlazaNote');
    const villageScreen = read('src/screens/VillageScreen.tsx');
    expect(villageScreen).toContain('playComposerMelody');
    const modal = read('src/components/WorkResultModal.tsx');
    expect(modal).toContain('data-testid="result-listen-btn"');
    const screen = read('src/screens/ComposerScreen.tsx');
    for (const tid of ['composer-canvas', 'composer-step-next', 'composer-step-next-2', 'composer-complete-btn', 'composer-quick-btn', 'composer-undo-btn', 'composer-clear-btn', 'composer-back-btn', 'composer-album-btn', 'composer-tools', 'composer-summary', 'composer-tool-badge', 'composer-play-btn']) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of ['composer-step-tab-', 'composer-instrument-', 'composer-mood-', 'composer-pitch-', 'composer-cover-', 'composer-sticker-', 'composer-seal-']) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain('jobId="composer"');
    expect(screen).toContain('stage-composer.jpg');
    expect(screen).toContain('data-testid={`cond-${c.key}`}');
    expect(screen).toContain('completeComposerConditions');
    expect(screen).toContain('toggleNoteAt');
    expect(screen).toContain('sound.playPitch(');
    expect(screen).toContain('내 곡 들어보기');
    const iconSrc = read('src/components/Icon.tsx');
    expect(iconSrc).toContain("key === 'instrument'");
    expect(iconSrc).toContain("key === 'mood'");
  });

  it('작곡가 에셋 파일이 모두 있고, 건물 스프라이트·방 배경·가구·무대가 등록돼 있다', () => {
    for (const p of [
      'public/assets/img/shop-composer.png',
      'public/assets/img/stage-composer.jpg',
      'public/assets/room/room-composer.jpg',
      'public/assets/furniture/piano.png',
      'public/assets/furniture/music_shelf.png',
      'public/assets/furniture/composing_desk.png',
      'public/assets/furniture/gramophone.png',
      'screenshots/v3-step8/cutout-check-222.png',
    ]) {
      expect(exists(p), p).toBe(true);
    }
    const assets = read('src/assets.ts');
    for (const s of [
      'img/shop-composer.png',
      'img/stage-composer.jpg',
      'room/room-composer.jpg',
      "'piano', 'music_shelf', 'composing_desk', 'gramophone'",
    ]) {
      expect(assets, s).toContain(s);
    }
    expect(SHOP_SPRITES.composer.img).toBe('img/shop-composer.png');
    expect(SHOP_SPRITES.composer.defaultName).toBe('별빛 음악실');
    expect(SHOP_SPRITES.composer.signQuad).toHaveLength(4);
    // 간판 quad 좌표가 554×560 논리 박스 안에 있고, 사각형(사다리꼴)을 이룬다
    const q = SHOP_SPRITES.composer.signQuad;
    for (const [x, y] of q) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(554);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(560);
    }
    expect(q[1][0]).toBeGreaterThan(q[0][0]);
    expect(q[2][0]).toBeGreaterThan(q[3][0]);
    expect(q[3][1]).toBeGreaterThan(q[0][1]);
    expect(q[2][1]).toBeGreaterThan(q[1][1]);
    // PNG 에셋은 투명 배경을 가진 RGBA 이고, 모서리는 완전히 투명하다 (누끼)
    for (const p of [
      'public/assets/img/shop-composer.png',
      'public/assets/furniture/piano.png',
      'public/assets/furniture/music_shelf.png',
      'public/assets/furniture/composing_desk.png',
      'public/assets/furniture/gramophone.png',
    ]) {
      const head = fs.readFileSync(path.resolve(ROOT, p)).subarray(0, 32);
      expect(String.fromCharCode(head[1], head[2], head[3]), p).toBe('PNG');
      expect(head[25], p).toBe(6);
    }
    // #222 누끼 검수 게이트 스크립트·수치 산출물
    expect(exists('scripts/gen_assets_step8.py')).toBe(true);
    expect(exists('scripts/process_assets_step8.py')).toBe(true);
    expect(exists('scripts/composer_cutout_check.py')).toBe(true);
    expect(exists('screenshots/v3-step8/cutout-metrics.json')).toBe(true);
    expect(exists('scripts/v3-step8_shots.mjs')).toBe(true);
  });
});
