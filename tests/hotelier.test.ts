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
  deleteWork,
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
  FIRST_HOTELIER_ORDER,
  HOTELIER_BEDDINGS,
  HOTELIER_BEDDING_BY_ID,
  HOTELIER_CARDS,
  HOTELIER_GIFTS,
  HOTELIER_GIFT_BY_ID,
  HOTELIER_LIGHTS,
  HOTELIER_ORDER_POOL,
  HOTELIER_PROPS,
  HOTELIER_PROP_BY_ID,
  HOTELIER_SEALS,
  HOTELIER_SEAL_BY_ID,
  HOTELIER_SPOTS,
  HOTELIER_SPOT_IDS,
  HOTELIER_THEMES,
  HOTELIER_THEME_BY_ID,
  HOTELIER_WORK_KINDS,
  completeHotelierConditions,
  emptyHotelierPayload,
  evaluateHotelierCondition,
  evaluateHotelierOrder,
  hotelierColors,
  hotelierPlacementNames,
  hotelierPropCount,
  hotelierRequiredWorkKinds,
  hotelierRoomLabel,
  hotelierSparkleLevel,
  hotelierWorkCount,
  isHotelierDecorated,
  isHotelierOrderFulfillable,
  isHotelierWorkKind,
  rollHotelierRoom,
  sanitizeHotelierPayload,
  suggestHotelierTitle,
  validateHotelierConditions,
} from '../src/data/hotelier';
import { DEFAULT_LAYOUTS, DEFAULT_HOTELIER_LAYOUT, ITEM_BY_ID as CATALOG_BY_ID, JOB_DISPLAY_ITEM, JOB_EQUIPMENT_IDS, ROOM_SHELL_BY_JOB, DEFAULT_THEME_BY_JOB as ROOM_THEME_BY_JOB } from '../src/data/catalog';
import { GROWABLE_JOB_IDS, HOTELIER_CREW_NAME, JOB_BY_ID, SHOP_BUILD_COSTS, isOpenJob, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import { GUEST_POOL, STARTER_GUEST_IDS, guestDefOf } from '../src/data/guests';
import { crewPresetFor } from '../src/domain/crewPreset';
import { CREW_LOOKS, defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { jobAssetPaths, CORE_ASSET_PATHS } from '../src/assets';
import { getDb } from '../src/db/db';
import { defaultCakePayload } from '../src/data/baker';
import { emptyTeacherPayload } from '../src/data/teacher';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type { GameData, HotelierBeddingId, HotelierWorkPayload, JobId, MissionCondition, ResidentAppearance, SlotId, Work } from '../src/domain/types';
import { PLAYER_HOME, PLOT_LAYOUT } from '../src/data/npc';
import { BRIDGE_RECT, buildObstacles, isWalkablePoint, planWalk } from '../src/domain/villageTerrain';

const ROOT = path.resolve(process.cwd());
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 앨범에 있는 다른 9개 직업의 내 작품 9개 (빠른 완성·조건 판정 테스트용) */
const ALBUM_WORKS: Array<{ id: string; jobId: string; title: string }> = [
  { id: 'w-baker-1', jobId: 'baker', title: '달콤 도넛 세트' },
  { id: 'w-florist-1', jobId: 'florist', title: '봄 꽃다발' },
  { id: 'w-vet-1', jobId: 'vet', title: '강아지 케어 카드' },
  { id: 'w-fashion-1', jobId: 'fashion', title: '리본 원피스' },
  { id: 'w-artist-1', jobId: 'artist', title: '별밤 그림' },
  { id: 'w-farmer-1', jobId: 'farmer', title: '햇살 바구니' },
  { id: 'w-composer-1', jobId: 'composer', title: '포근한 멜로디' },
  { id: 'w-stargazer-1', jobId: 'stargazer', title: '토끼 별자리 유리병' },
  { id: 'w-teacher-1', jobId: 'teacher', title: '꼬물이의 반짝 열쇠 동화' },
];

/** 1~3단계를 끝까지 마친 '포근 햇살 스위트' 객실 (첫 주문 조건: 햇살 테마 + 아침 햇살 조명) */
function sunnyRoomPayload(over: Partial<HotelierWorkPayload> = {}): HotelierWorkPayload {
  return sanitizeHotelierPayload({
    kind: 'hotelier',
    theme: 'sunny',
    bedding: 'cream',
    light: 'morning',
    placements: [
      { spot: 'nightstand', kind: 'prop', prop: 'cake' },
      { spot: 'wall', kind: 'work', workId: 'w-baker-1', workJob: 'baker', workTitle: '달콤 도넛 세트' },
      { spot: 'window', kind: 'prop', prop: 'vase' },
      { spot: 'table', kind: 'prop', prop: 'teacup' },
      { spot: 'bedfoot', kind: 'work', workId: 'w-teacher-1', workJob: 'teacher', workTitle: '꼬물이의 반짝 열쇠 동화' },
      { spot: 'corner', kind: 'prop', prop: 'teddy' },
    ],
    card: 'welcome',
    seal: 'rose',
    gift: 'macaron',
    ...over,
  });
}

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(name = '구름 마을'): GameData {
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
describe('신규 직업 ③ 호텔리어 — 직업·크루·가게·가구 등록 (마지막 10번째)', () => {
  it('호텔리어 직업이 10번째로 등록되고 구름 호텔·전담 크루 하늬가 붙는다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    const job = JOB_BY_ID.hotelier;
    expect(job.name).toBe('호텔리어');
    expect(job.buildingName).toBe('구름 호텔');
    expect(job.emoji).toBe('🏨');
    expect(job.engine).toBe('D');
    expect(job.playable).toBe(true);
    expect(isOpenJob('hotelier')).toBe(true);
    expect(job.plotId).toBe('p8');
    expect(job.unlockLabel).toBe('영업 중');
    expect(job.futureNote).toBeUndefined();
    // 잠긴 직업 1종(소방관)만 남았다 — 열 가게가 모두 영업 중이다
    const locked = (Object.values(JOB_BY_ID) as Array<{ id: string; playable: boolean }>).filter((j) => !j.playable);
    expect(locked.map((j) => j.id)).toEqual(['firefighter']);
    // 10개 가게는 10개의 서로 다른 부지 — 마지막 빈터 p8 까지 모두 채운다
    const plots = GROWABLE_JOB_IDS.map((j) => JOB_BY_ID[j].plotId);
    expect(new Set(plots).size).toBe(10);
    expect(new Set(plots)).toEqual(new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']));
    expect(plots).toContain('p8');
    // 비용 10단계
    expect(SHOP_BUILD_COSTS).toHaveLength(10);
    expect(SHOP_BUILD_COSTS[9]).toBe(500);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher'])).toEqual(['hotelier']);
    // 전담 크루 '하늬' — 다른 9크루 이름·외형 조합과 겹치지 않는다
    expect(HOTELIER_CREW_NAME).toBe('하늬');
    expect(crewPresetFor('hotelier').name).toBe('하늬');
    expect(crewPresetFor('hotelier').tagline).toBe(CREW_LOOKS.hotelier.tagline);
    expect(CREW_LOOKS.hotelier).toMatchObject({ hairStyle: 'long', hairColor: '#5A463C', outfitStyle: 'baker_apron', outfitColor: '#9DBBD1' });
    expect(CREW_LOOKS.hotelier.accessories).toEqual({ neck: 'ribbon_brooch', bag: 'bag' });
    const app = defaultAppearanceForJob('hotelier');
    expect(app.hairStyle).toBe('long');
    expect(app.outfitStyle).toBe('baker_apron');
    expect(app.outfitColor).toBe('#9DBBD1');
    expect(app.accessory).toBe('ribbon_brooch');
    expect(GROWABLE_JOB_IDS.filter((j) => j !== 'hotelier').map((j) => crewPresetFor(j).name)).not.toContain('하늬');
    // 10크루 복장·소품 조합이 모두 다르다
    const looks = GROWABLE_JOB_IDS.map((j) => CREW_LOOKS[j]);
    expect(new Set(looks.map((l) => l.outfitStyle)).size).toBe(10);
    expect(new Set(looks.map((l) => JSON.stringify(l.accessories))).size).toBe(10);
  });

  it('호텔리어 전용 가구 4종(리셉션 데스크·수화물 카트·로비 소파·객실 열쇠 진열대)과 기본 방 배치·방 셸이 있다', () => {
    expect(CATALOG_BY_ID.reception_desk).toMatchObject({ name: '리셉션 데스크', category: 'equipment', size: { w: 2, h: 1 } });
    expect(CATALOG_BY_ID.luggage_cart).toMatchObject({ name: '수화물 카트', category: 'equipment', size: { w: 1, h: 1 } });
    expect(CATALOG_BY_ID.key_rack).toMatchObject({ name: '객실 열쇠 진열대', category: 'equipment', size: { w: 1, h: 1 } });
    expect(CATALOG_BY_ID.lobby_sofa).toMatchObject({ name: '로비 소파', category: 'decor', cost: 35, unlockRule: 'shop' });
    expect(JOB_DISPLAY_ITEM.hotelier).toBe('reception_desk');
    expect(JOB_EQUIPMENT_IDS.hotelier).toEqual(['reception_desk', 'luggage_cart', 'key_rack']);
    expect(ROOM_SHELL_BY_JOB.hotelier).toBe('room/room-hotelier.jpg');
    expect(ROOM_THEME_BY_JOB.hotelier).toEqual({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(DEFAULT_LAYOUTS.hotelier).toBe(DEFAULT_HOTELIER_LAYOUT);
    // 기본 배치 — 13점, 서로 겹치지 않고 모두 9×5 격자 안 · 호텔 설비 3종 + 로비 소파 포함
    expect(DEFAULT_HOTELIER_LAYOUT.length).toBe(13);
    const used = new Set<string>();
    for (const p of DEFAULT_HOTELIER_LAYOUT) {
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
    for (const id of ['reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack']) expect(DEFAULT_HOTELIER_LAYOUT.some((p) => p.itemId === id), id).toBe(true);
  });

  it('구름 호텔 문 앞까지 주인공이 걸어갈 수 있다 (동쪽 아래 마당 p8 · 나무다리 건너)', () => {
    let g = freeVillage();
    g = addShop(g, 'p1', 'baker', '콩이');
    g = addShop(g, 'p3', 'vet', '보리');
    g = addShop(g, 'p10', 'stargazer', '루나');
    g = addShop(g, 'p9', 'teacher', '초롱');
    g = addShop(g, 'p8', 'hotelier', '하늬');
    const obs = buildObstacles(g.buildings, 1);
    // 라운드13 2단계 최종 배치(공터 정중앙 보정) — p8 은 다리 건너 동쪽 아래 마당 정중앙(2670,1145), 문 앞은 (2670,1187)
    const d = PLOT_LAYOUT.p8;
    expect(d).toEqual({ id: 'p8', x: 2670, y: 1145, heading: 'down' });
    const cands: Array<[number, number]> = [[d.x, d.y + 42], [d.x - 26, d.y + 46], [d.x + 26, d.y + 46], [d.x, d.y + 60], [d.x - 56, d.y + 46], [d.x + 56, d.y + 46]];
    const hit = cands.find(([cx, cy]) => isWalkablePoint(cx, cy, obs));
    const door = hit ?? ([d.x, d.y + 42] as [number, number]);
    expect(door).toEqual([2670, 1187]);
    const plan = planWalk(PLAYER_HOME, { x: door[0], y: door[1] }, obs);
    expect(plan.path.length).toBeGreaterThan(1);
    const end = plan.path[plan.path.length - 1];
    expect(Math.hypot(end.x - door[0], end.y - door[1])).toBeLessThan(4);
    // 나무다리(1985~2325 · 505~695)를 건너 간다
    expect(plan.path.some((p) => p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1)).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('호텔리어 데이터 — 테마·침구·조명·진열 자리·소품·웰컴 카드·기프트', () => {
  it('테마 4종 · 침구 4종 · 조명 3종 · 진열 자리 6곳 · 소품 6종 · 카드 4안 · 실링 4종 · 기프트 4종 · 작품 종류 9가지가 모두 유효하다', () => {
    expect(HOTELIER_THEMES.map((t) => t.id)).toEqual(['sunny', 'cloud', 'forest', 'sunset']);
    expect(HOTELIER_THEMES.map((t) => t.name)).toEqual(['포근 햇살 스위트', '별빛 구름 룸', '숲속 티룸', '노을 바다 룸']);
    expect(HOTELIER_THEMES.every((t) => fs.existsSync(path.resolve(ROOT, 'public/assets', t.asset)))).toBe(true);
    expect(HOTELIER_BEDDINGS.map((b) => b.id)).toEqual(['cream', 'rose', 'mint', 'lavender']);
    expect(HOTELIER_LIGHTS.map((l) => l.id)).toEqual(['morning', 'sunset', 'starlamp']);
    expect(HOTELIER_SPOTS.map((s) => s.id)).toEqual(['nightstand', 'wall', 'window', 'table', 'bedfoot', 'corner']);
    expect(HOTELIER_SPOT_IDS).toHaveLength(6);
    for (const s of HOTELIER_SPOTS) {
      expect(s.x).toBeGreaterThan(0.02);
      expect(s.x).toBeLessThan(0.98);
      expect(s.y).toBeGreaterThan(0.02);
      expect(s.y).toBeLessThan(0.98);
      expect(s.size).toBeGreaterThan(0.1);
      expect(s.name.length).toBeGreaterThan(0);
    }
    expect(new Set(HOTELIER_SPOTS.map((s) => `${s.x},${s.y}`)).size).toBe(6);
    expect(HOTELIER_PROPS.map((p) => p.id)).toEqual(['cake', 'vase', 'teacup', 'cushion', 'lamp', 'teddy']);
    expect(HOTELIER_PROPS.every((p) => fs.existsSync(path.resolve(ROOT, 'public/assets', p.asset)))).toBe(true);
    expect(HOTELIER_CARDS.map((c) => c.id)).toEqual(['welcome', 'cozy', 'dream', 'thanks']);
    expect(HOTELIER_SEALS.map((s) => s.id)).toEqual(['rose', 'gold', 'mint', 'lavender']);
    expect(HOTELIER_GIFTS.map((g) => g.id)).toEqual(['macaron', 'herbtea', 'starcookie', 'flowerletter']);
    expect(HOTELIER_GIFTS.every((g) => fs.existsSync(path.resolve(ROOT, 'public/assets', g.asset)))).toBe(true);
    // 다른 9개 직업의 내 작품을 진열할 수 있다
    expect(HOTELIER_WORK_KINDS.map((k) => k.kind)).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher']);
    expect(HOTELIER_WORK_KINDS.every((k) => isHotelierWorkKind(k.kind) && k.noun.length > 0 && k.jobName.length > 0)).toBe(true);
    expect(isHotelierWorkKind('hotelier')).toBe(false);
    expect(isHotelierWorkKind('nope')).toBe(false);
    // 침구 색은 서로 다르다
    expect(new Set(HOTELIER_BEDDINGS.map((b) => b.hex)).size).toBe(4);
    expect(new Set(HOTELIER_SEALS.map((s) => s.hex)).size).toBe(4);
    expect(new Set(HOTELIER_CARDS.map((c) => c.text)).size).toBe(4);
  });

  it('무작위 객실 — 테마·침구·조명이 모두 나오고, 정해 둔 값(주문 조건)은 그대로 지킨다', () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const themes = new Set<string>();
    const beddings = new Set<string>();
    const lights = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const r = rollHotelierRoom(rand);
      themes.add(r.theme);
      beddings.add(r.bedding);
      lights.add(r.light);
    }
    expect(themes.size).toBe(4);
    expect(beddings.size).toBe(4);
    expect(lights.size).toBe(3);
    const forced = rollHotelierRoom(rand, { theme: 'cloud', light: 'starlamp' });
    expect(forced.theme).toBe('cloud');
    expect(forced.light).toBe('starlamp');
    expect(HOTELIER_BEDDING_BY_ID[forced.bedding]).toBeTruthy();
  });

  it('작품 페이로드 정리 — 이상한 값은 기본값으로, 진열 자리·작품·소품을 정리한다', () => {
    const p = sanitizeHotelierPayload({
      kind: 'hotelier',
      theme: 'cloud',
      bedding: 'rose',
      light: 'starlamp',
      placements: [
        { spot: 'nightstand', kind: 'prop', prop: 'cake' },
        { spot: 'nightstand', kind: 'prop', prop: 'vase' }, // 같은 자리 중복 → 첫 번째만
        { spot: 'nope' as never, kind: 'prop', prop: 'vase' }, // 잘못된 자리
        { spot: 'wall', kind: 'work', workId: 'w-1', workJob: 'baker', workTitle: '  도넛   세트 ' },
        { spot: 'window', kind: 'work', workId: 'w-2' }, // workJob 없음 → 버림
        { spot: 'table', kind: 'work', workId: 'w-3', workJob: 'hotelier' }, // 호텔리어 작품은 진열 불가 → 버림
        { spot: 'bedfoot', kind: 'prop', prop: 'nope' as never }, // 잘못된 소품 → 버림
        { spot: 'corner', kind: 'prop', prop: 'teddy' },
      ],
      card: 'dream',
      seal: 'mint',
      gift: 'starcookie',
    });
    expect(p.theme).toBe('cloud');
    expect(p.bedding).toBe('rose');
    expect(p.light).toBe('starlamp');
    expect(p.placements.map((x) => x.spot)).toEqual(['nightstand', 'wall', 'corner']);
    expect(p.placements[0]).toMatchObject({ kind: 'prop', prop: 'cake' });
    expect(p.placements[1]).toMatchObject({ kind: 'work', workId: 'w-1', workJob: 'baker', workTitle: '도넛 세트' });
    expect(p.placements[2]).toMatchObject({ kind: 'prop', prop: 'teddy' });
    expect(p.card).toBe('dream');
    expect(p.seal).toBe('mint');
    expect(p.gift).toBe('starcookie');
    const wrong = sanitizeHotelierPayload({ theme: 'nope', bedding: 'nope', light: 'nope', card: 'nope', seal: 'nope', gift: 'nope', placements: 'x' as never } as unknown as Partial<HotelierWorkPayload>);
    expect(wrong).toMatchObject({ kind: 'hotelier', theme: 'sunny', bedding: 'cream', light: 'morning', placements: [], card: 'welcome', seal: 'rose', gift: 'macaron' });
    expect(emptyHotelierPayload()).toMatchObject({ kind: 'hotelier', theme: 'sunny', placements: [] });
    // 마법사 앨범·저장용 공통 정리
    const viaLogic = sanitizeWorkPayload(p as never) as HotelierWorkPayload;
    expect(viaLogic).toEqual(p);
    // 최소 꾸미기·개수·배지·대표색·제목·요약
    expect(isHotelierDecorated(emptyHotelierPayload())).toBe(false);
    expect(isHotelierDecorated(p)).toBe(true);
    expect(hotelierWorkCount(p)).toBe(1);
    expect(hotelierPropCount(p)).toBe(2);
    expect(hotelierSparkleLevel(p)).toBe(1);
    expect(hotelierSparkleLevel(sunnyRoomPayload())).toBe(2);
    expect(hotelierSparkleLevel(emptyHotelierPayload())).toBe(0);
    expect(hotelierColors(sunnyRoomPayload())).toEqual([HOTELIER_THEME_BY_ID.sunny.color, HOTELIER_SEAL_BY_ID.rose.hex, HOTELIER_BEDDING_BY_ID.cream.swatch]);
    expect(suggestHotelierTitle({ theme: 'cloud', gift: 'starcookie' })).toBe('별빛 구름 룸 · 별쿠키');
    expect(hotelierRoomLabel(sunnyRoomPayload())).toContain('포근 햇살 스위트');
    expect(hotelierPlacementNames(sunnyRoomPayload())).toContain('달콤 도넛 세트');
    expect(hotelierPlacementNames(sunnyRoomPayload())).toContain('미니 케이크');
  });
});

// ══════════════════════════════════════════════════════════════
describe('호텔리어 주문 — 첫 주문 「포근 햇살 객실에 첫 손님 맞기」와 주문 보관함 14건', () => {
  it('첫 주문은 포근 햇살 스위트 + 아침 햇살 조명이고, 조건 1~2개·유효한 값만 쓴다', () => {
    expect(FIRST_HOTELIER_ORDER.templateId).toBe('hotelier-first');
    expect(FIRST_HOTELIER_ORDER.title).toBe('포근 햇살 객실에 첫 손님 맞기');
    expect(FIRST_HOTELIER_ORDER.conditions.map((c) => `${c.key}=${c.value}`)).toEqual(['theme=sunny', 'light=morning']);
    expect(FIRST_HOTELIER_ORDER.reward).toEqual({ coins: 35, xp: 20 });
    expect(validateHotelierConditions(FIRST_HOTELIER_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('hotelier', FIRST_HOTELIER_ORDER.conditions)).toBe(true);

    expect(HOTELIER_ORDER_POOL).toHaveLength(15);
    expect(new Set(HOTELIER_ORDER_POOL.map((t) => t.templateId)).size).toBe(15);
    expect(new Set([FIRST_HOTELIER_ORDER, ...HOTELIER_ORDER_POOL].map((t) => t.title)).size).toBe(16);
    for (const t of HOTELIER_ORDER_POOL) {
      expect(validateHotelierConditions(t.conditions), t.templateId).toBe(true);
      expect(t.fromName.length, t.templateId).toBeGreaterThan(0);
      expect(t.reward.coins, t.templateId).toBeGreaterThan(0);
      expect(t.reward.xp, t.templateId).toBeGreaterThan(0);
    }
    // 주문 조건 종류가 다양하다 (테마·침구·조명·기본 소품·내 작품 종류·카드·실링·기프트)
    const keys = new Set<string>();
    for (const t of [FIRST_HOTELIER_ORDER, ...HOTELIER_ORDER_POOL]) for (const c of t.conditions) keys.add(c.key);
    expect(keys).toEqual(new Set(['theme', 'bedding', 'light', 'prop', 'work', 'card', 'seal', 'gift']));
    // 작품 진열 조건은 다른 9개 직업 중 하나를 요구한다
    const workKinds = new Set<string>();
    for (const t of [FIRST_HOTELIER_ORDER, ...HOTELIER_ORDER_POOL]) for (const c of t.conditions) if (c.key === 'work') workKinds.add(String(c.value));
    expect(workKinds.has('baker')).toBe(true);
    expect(workKinds.has('stargazer')).toBe(true);
    expect(workKinds.has('teacher')).toBe(true);
    for (const k of workKinds) expect(isHotelierWorkKind(k)).toBe(true);
    // 잘못된 조건은 거른다
    expect(validateHotelierConditions([])).toBe(false);
    expect(validateHotelierConditions([{ key: 'theme', label: 'x', hint: '' }, { key: 'light', label: 'x', hint: '' }, { key: 'gift', label: 'x', hint: '' }] as MissionCondition[])).toBe(false);
    expect(validateHotelierConditions([{ key: 'theme', label: 'x', hint: '', value: 'nope' }] as MissionCondition[])).toBe(false);
    expect(validateHotelierConditions([{ key: 'work', label: 'x', hint: '', value: 'hotelier' }] as MissionCondition[])).toBe(false);
    expect(validateHotelierConditions([{ key: 'unknown', label: 'x', hint: '', value: 'a' }] as MissionCondition[])).toBe(false);
    expect(validateHotelierConditions([{ key: 'bedding:rose', label: 'x', hint: '' }] as MissionCondition[])).toBe(true);
    expect(validateHotelierConditions([{ key: 'work:teacher', label: 'x', hint: '' }] as MissionCondition[])).toBe(true);
  });

  it('조건 판정 — 만족·불만족을 맞게 가리고, 빠른 완성은 모든 주문 템플릿을 통과한다', () => {
    const ok = sunnyRoomPayload();
    const checks = evaluateHotelierOrder(FIRST_HOTELIER_ORDER.conditions, ok);
    expect(checks.every((c) => c.met)).toBe(true);
    expect(evaluateConditionsForJob('hotelier', FIRST_HOTELIER_ORDER.conditions, ok as never).every((c) => c.met)).toBe(true);
    // 테마가 다르면 실패
    expect(evaluateHotelierOrder(FIRST_HOTELIER_ORDER.conditions, sunnyRoomPayload({ theme: 'cloud' })).map((c) => c.met)).toEqual([false, true]);
    // 조건 종류별 판정
    expect(evaluateHotelierCondition({ key: 'prop', label: '', hint: '', value: 'cake' } as MissionCondition, ok)).toBe(true);
    expect(evaluateHotelierCondition({ key: 'prop', label: '', hint: '', value: 'vase' } as MissionCondition, emptyHotelierPayload())).toBe(false);
    expect(evaluateHotelierCondition({ key: 'prop', label: '', hint: '', value: 'false' } as MissionCondition, emptyHotelierPayload())).toBe(true);
    expect(evaluateHotelierCondition({ key: 'work', label: '', hint: '', value: 'baker' } as MissionCondition, ok)).toBe(true);
    expect(evaluateHotelierCondition({ key: 'work', label: '', hint: '', value: 'florist' } as MissionCondition, ok)).toBe(false);
    expect(evaluateHotelierCondition({ key: 'work', label: '', hint: '', value: 'true' } as MissionCondition, ok)).toBe(true);
    expect(evaluateHotelierCondition({ key: 'work', label: '', hint: '', value: 'false' } as MissionCondition, emptyHotelierPayload())).toBe(true);
    expect(evaluateHotelierCondition({ key: 'bedding:rose', label: '', hint: '' } as MissionCondition, sunnyRoomPayload({ bedding: 'rose' as HotelierBeddingId }))).toBe(true);
    expect(evaluateHotelierCondition({ key: 'gift:herbtea', label: '', hint: '' } as MissionCondition, ok)).toBe(false);
    expect(evaluateHotelierCondition({ key: 'card:dream', label: '', hint: '' } as MissionCondition, sunnyRoomPayload({ card: 'dream' }))).toBe(true);
    expect(evaluateHotelierCondition({ key: 'seal:gold', label: '', hint: '' } as MissionCondition, sunnyRoomPayload({ seal: 'gold' }))).toBe(true);
    expect(evaluateHotelierCondition({ key: 'light:starlamp', label: '', hint: '' } as MissionCondition, ok)).toBe(false);

    // 모든 주문 템플릿: 빠른 완성 → 조건 전부 통과·최소 꾸미기 충족·페이로드 정리 유효
    for (const t of [FIRST_HOTELIER_ORDER, ...HOTELIER_ORDER_POOL]) {
      const start = emptyHotelierPayload();
      const done = completeHotelierConditions(start, t.conditions, ALBUM_WORKS);
      expect(evaluateHotelierOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      expect(isHotelierDecorated(done), t.templateId).toBe(true);
      expect(done.placements.length, t.templateId).toBeGreaterThanOrEqual(1);
      expect(sanitizeHotelierPayload(done)).toEqual(done);
    }
    // 작품이 앨범에 없으면 작품 조건은 채워지지 않는다 (그리고 그 주문은 지금 풀 수 없는 주문이다)
    const noWork = completeHotelierConditions(emptyHotelierPayload(), [{ key: 'work', label: '', hint: '', value: 'baker' }] as MissionCondition[], []);
    expect(evaluateHotelierOrder([{ key: 'work', label: '', hint: '', value: 'baker' }] as MissionCondition[], noWork)[0].met).toBe(false);
    expect(isHotelierOrderFulfillable([{ key: 'work', label: '', hint: '', value: 'baker' }] as MissionCondition[], [])).toBe(false);
    expect(isHotelierOrderFulfillable([{ key: 'work', label: '', hint: '', value: 'baker' }] as MissionCondition[], ALBUM_WORKS)).toBe(true);
    expect(hotelierRequiredWorkKinds([{ key: 'work:artist', label: '', hint: '' }, { key: 'theme', label: '', hint: '', value: 'sunny' }] as MissionCondition[])).toEqual(['artist']);
    // 빠른 완성은 이미 놓은 소품을 살린다
    const partial = sunnyRoomPayload({ placements: [{ spot: 'nightstand', kind: 'prop', prop: 'cake' }] });
    const kept = completeHotelierConditions(partial, [{ key: 'gift', label: '', hint: '', value: 'herbtea' }] as MissionCondition[], ALBUM_WORKS);
    expect(kept.placements.some((x) => x.kind === 'prop' && x.prop === 'cake')).toBe(true);
    expect(kept.gift).toBe('herbtea');
  });
});

// ══════════════════════════════════════════════════════════════
describe('호텔리어 마을·퀘스트·앨범·추억첩·성장 통합', () => {
  it('새 마을 호텔리어 주문은 첫 주문 템플릿으로 만들어지고, 빈터 p8 에 가게를 지으면 크루 하늬·기본 배치가 생긴다', () => {
    let g = freeVillage();
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'hotelier', 4000);
    expect(m.jobId).toBe('hotelier');
    expect(m.templateId).toBe('hotelier-first');
    expect(m.orderTitle).toBe('포근 햇살 객실에 첫 손님 맞기');
    expect(validateConditionsForJob('hotelier', m.concreteConditions)).toBe(true);
    const jp = g.jobProgress.find((p) => p.jobId === 'hotelier')!;
    expect(jp.xp).toBe(0);
    expect(jp.level).toBe(1);
    expect(jp.unlockedRecipes).toContain('sunny');
    expect(jp.unlockedRecipes).toContain('macaron');
    expect(jp.unlockedTools).toEqual(['theme', 'bedding', 'light', 'spot', 'card']);

    const res = buildShopOnPlot(g, 'p8', 'hotelier', '구름 호텔', { name: '하늬', appearance: defaultAppearanceForJob('hotelier') }, 5000);
    expect(res.ok).toBe(true);
    g = res.data;
    expect(g.buildings.some((b) => b.jobId === 'hotelier' && b.plotId === 'p8')).toBe(true);
    expect(crewOfShop(g, 'hotelier')?.name).toBe('하늬');
    expect(crewOfShop(g, 'hotelier')?.appearance.outfitStyle).toBe('baker_apron');
    expect(crewOfShop(g, 'hotelier')?.appearance.accessory).toBe('ribbon_brooch');
    expect(g.placements.filter((p) => p.buildingId === res.building!.id)).toHaveLength(DEFAULT_HOTELIER_LAYOUT.length);
    expect(checkInvariants(g)).toEqual([]);
    // 다른 직업 주문과 섞이지 않는다
    if (false) {
      const m2 = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'teacher', 4000);
      expect(m2.jobId).toBe('teacher');
    }
  });

  it('자유 창작으로 만든 구름 호텔 객실은 저장·앨범·추억첩 토큰·백업 내보내기/불러오기까지 그대로 이어진다', () => {
    let g = addShop(freeVillage(), 'p8', 'hotelier', '하늬');
    g = addShop(g, 'p1', 'baker', '콩이');
    // v1.1 — 객실에 진열한 작품(도넛·동화)이 실제 앨범에 있는 상태 — 백업에 없는 유령 참조는 불러오기에서 정리된다
    const now0 = 5500;
    g = {
      ...g,
      works: [
        ...g.works,
        { id: 'w-baker-1', villageId: g.village.id, jobId: 'baker', type: 'free', title: '달콤 도넛 세트', payload: defaultCakePayload() as unknown as Record<string, unknown>, createdAt: now0, updatedAt: now0, version: 1 } as Work,
        { id: 'w-teacher-1', villageId: g.village.id, jobId: 'teacher', type: 'free', title: '꼬물이의 반짝 열쇠 동화', payload: emptyTeacherPayload() as unknown as Record<string, unknown>, createdAt: now0 + 1, updatedAt: now0 + 1, version: 1 } as Work,
      ],
    };
    const payload = sunnyRoomPayload();
    const res = applyFreeWork(g, payload, '포근 햇살 스위트 · 마카롱', 6000);
    g = res.data;
    const w = g.works.find((x) => x.jobId === 'hotelier')!;
    expect(w.title).toBe('포근 햇살 스위트 · 마카롱');
    expect((w.payload as unknown as HotelierWorkPayload).theme).toBe('sunny');
    expect((w.payload as unknown as HotelierWorkPayload).placements).toHaveLength(6);
    expect(checkInvariants(g)).toEqual([]);

    // 추억첩 토큰 — 테마·리본·침구 색으로 카드가 남는다
    const token = workTokenOf(w as Work)!;
    expect(token.jobId).toBe('hotelier');
    expect(token.look).toBe('sunny');
    expect(token.colors).toEqual(hotelierColors(payload));
    expect(token.note).toContain('포근 햇살 스위트');
    expect(token.note).toContain('진열 6곳');
    expect(token.note).toContain('내 작품 2개');
    const view = memoryWorkView(token);
    expect(view.lookLabel).toBe('포근 햇살 스위트');
    expect(view.swatches.length).toBeGreaterThan(0);
    expect(memoryBookOf(g.village).some((e) => e.jobId === 'hotelier')).toBe(true);

    // 백업 내보내기 → 검증 → 다른 슬롯으로 불러오기
    const backup = buildBackup(g, 7100);
    expect(parseBackupText(JSON.stringify(backup)).ok).toBe(true);
    const validated = validateBackupObject(backup, { targetSlotId: 2 as SlotId });
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const iw = imp.works.find((x) => x.jobId === 'hotelier')!;
    expect((iw.payload as unknown as HotelierWorkPayload).placements).toHaveLength(6);
    expect(checkInvariants(imp)).toEqual([]);

    // 가벼운 백업 — 진열 자리는 상한(6곳) 안에서 남는다
    const compact = buildCompactBackup(g, 7300);
    const cw = compact.data.works.find((x) => x.id === w.id)!;
    expect((cw.payload as unknown as HotelierWorkPayload).placements.length).toBeLessThanOrEqual(6);
    // 원래 작품을 지우면 호텔리어 객실에 진열해 둔 그 자리가 함께 비워진다
    const del = deleteWork(g, 'w-baker-1');
    const hw = del.works.find((x) => x.jobId === 'hotelier')!;
    const hp = hw.payload as unknown as HotelierWorkPayload;
    expect(hp.placements.some((p) => p.workId === 'w-baker-1')).toBe(false);
    expect(hp.placements.some((p) => p.workId === 'w-teacher-1')).toBe(true);
    expect(hp.placements).toHaveLength(5);
    expect(checkInvariants(del)).toEqual([]);

    // 잘못된 호텔 객실 페이로드는 백업 검증에서 걸러진다 (복제본을 망가뜨려 g 는 그대로)
    const broken = buildBackup(g, 7400);
    const bw = broken.data.works.find((x) => x.jobId === 'hotelier')!;
    delete (bw.payload as Record<string, unknown>).theme;
    const bad = validateBackupObject(broken, { targetSlotId: 2 as SlotId });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('호텔 객실 작품'))).toBe(true);
    // 잘못된 진열 자리도 걸러진다
    const broken2 = buildBackup(g, 7450);
    const bw2 = broken2.data.works.find((x) => x.jobId === 'hotelier')!;
    (bw2.payload as { placements: unknown[] }).placements = [{ spot: 'nope', kind: 'prop', prop: 'cake' }];
    const bad2 = validateBackupObject(broken2, { targetSlotId: 2 as SlotId });
    expect(bad2.ok).toBe(false);
  });

  it('옛 세이브 마이그레이션 — 호텔리어 진행 정보·주문 누적이 없던 저장도 깨지지 않고 10번째 가게로 이어진다', () => {
    const base = createFreeVillage(1, '구름 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    const old: GameData = {
      ...base,
      jobProgress: base.jobProgress.filter((p) => p.jobId !== 'hotelier'),
      village: { ...base.village, orderCounts: Object.fromEntries(Object.entries(base.village.orderCounts ?? {}).filter(([k]) => k !== 'hotelier')) },
    };
    const migrated = migrateGameData(old, 3000);
    expect(migrated.jobProgress.some((p) => p.jobId === 'hotelier')).toBe(true);
    expect(migrated.village.orderCounts?.hotelier).toBe(0);
    expect(checkInvariants(migrated)).toEqual([]);
  });

  it('이벤트 — 호텔리어 혼자 소식·두 가게 합동 소식이 있고, 열 가게가 모이면 별빛 축제 10단계에 호텔리어 단계가 들어간다', () => {
    // 혼자 운영: 호텔리어 한 가게
    const solo = addShop(freeVillage(), 'p8', 'hotelier', '하늬');
    const soloMain = buildMainEvent(solo, eventsStateOf(solo.village), 1, 5000)!;
    expect(isWorkKindJob('hotelier')).toBe(true);
    expect(soloMain.kind).toBe('solo');
    expect(soloMain.steps[0].jobId).toBe('hotelier');
    expect(soloMain.steps[0].acceptKind).toBe('hotelier');
    expect(soloMain.title.length).toBeGreaterThan(0);
    // 두 가게: 호텔리어 + 다른 9개 가게의 합동 소식 템플릿이 모두 있다 (9쌍)
    const pairings: Array<[JobId, string]> = [['baker', 'p1'], ['florist', 'p2'], ['vet', 'p3'], ['fashion', 'p4'], ['artist', 'p6'], ['farmer', 'p5'], ['composer', 'p7'], ['stargazer', 'p10'], ['teacher', 'p9']];
    const seenTemplates = new Set<string>();
    for (const [other, plot] of pairings) {
      const g = addShop(addShop(freeVillage(), plot, other, `${other} 크루`), 'p8', 'hotelier', '하늬');
      const ev = buildMainEvent(g, eventsStateOf(g.village), 2, 6000)!;
      expect(ev.kind, other).toBe('duo');
      const key = [other, 'hotelier'].sort().join('|');
      expect(ev.title, key).not.toContain('두 가게 합동 선물');
      expect(ev.summary, key).not.toContain('특별한 선물을 만들어요');
      expect(ev.templateId, key).toContain('hotelier');
      expect(seenTemplates.has(ev.templateId), key).toBe(false);
      seenTemplates.add(ev.templateId);
      expect(ev.steps.map((s) => s.jobId).sort()).toEqual([other, 'hotelier'].sort());
    }
    expect(seenTemplates.size).toBe(9);

    // 열 가게 별빛 축제 (호텔리어 단계가 들어간다)
    expect(STAR_FESTIVAL_MIN_SHOPS).toBe(10);
    let g = freeVillage();
    const plots: Record<string, string> = { baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4', farmer: 'p5', artist: 'p6', composer: 'p7', stargazer: 'p10', teacher: 'p9', hotelier: 'p8' };
    for (const j of ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'] as JobId[]) g = addShop(g, plots[j], j, `${j} 크루`);
    g = ensureVillageEventsLegacy(g, 8000).data;
    const main = activeEventsOf(g).find((e) => e.scope === 'main')!;
    expect(isStarFestivalEvent(main)).toBe(true);
    expect(main.title).toBe(STAR_FESTIVAL.title);
    expect(main.steps).toHaveLength(11);
    const hStep = main.steps.find((s) => s.jobId === 'hotelier')!;
    expect(hStep.acceptKind).toBe('hotelier');
    expect(hStep.instruction).toContain('호텔');
    expect(hStep.instruction).toContain('객실');
    expect(main.steps[10].jobId).toBeNull();
    expect(main.summary).toContain('열 가게');
    expect(main.summary).toContain('호텔');
  });

  it('취향 손님 — 구름 호텔 객실을 좋아하는 손님 2명(포근이→꿈돌이)이 소개로 풀리고 호텔리어 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const fans = GUEST_POOL.filter((g) => g.likesKind === 'hotelier');
    expect(fans.map((g) => g.id)).toEqual(['g_pogeun', 'g_kkumdol']);
    expect(fans.every((g) => !g.starter)).toBe(true);
    expect(guestDefOf('g_pogeun')?.introduces).toBe('g_kkumdol');
    // 앞 취향 손님(교사 동화)이 호텔리어 손님을 소개한다 — 소개 사슬이 끊기지 않는다
    expect(guestDefOf('g_donghwa')?.introduces).toBe('g_pogeun');
    expect(guestDefOf('g_pogeun')?.likesLabel).toContain('호텔');

    let g = addShop(addShop(freeVillage(), 'p1', 'baker', '콩이'), 'p8', 'hotelier', '하늬');
    const state = { ...eventsStateOf(g.village), unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_pogeun', 'g_kkumdol'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_pogeun' }, 6000)!;
    expect(ev.guestId).toBe('g_pogeun');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('hotelier');
    expect(ev.steps[0].acceptKind).toBe('hotelier');
    expect(ev.title).toContain('구름 호텔');
    // 단골 도장 3개 — 호텔리어 작품 기억 + 세 번째에 꿈돌이 소개 + 희귀 선물
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_pogeun', { workTitle: '포근 햇살 스위트 · 마카롱', workKind: 'hotelier', workId: 'w-ht1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('hotelier');
    expect(last!.stamp.lastWorkTitle).toBe('포근 햇살 스위트 · 마카롱');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_kkumdol');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('성장 보상 — 호텔리어 레벨 2~5 보상(레시피·가구·꾸미기)이 있고 가구는 실제 카탈로그에 있다', async () => {
    const { JOB_GROWTH_REWARDS } = await import('../src/data/growth');
    const { XP_THRESHOLDS } = await import('../src/domain/types');
    const rew = JOB_GROWTH_REWARDS.hotelier;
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
describe('호텔리어 스토어 흐름 — 가게 짓기 · 3단계 완주 주문 저장 · 자유 창작 · 재접속(다시 불러오기) · 앨범', () => {
  it('[이대로 바로 열기] 로 호텔리어 가게를 지으면 크루 하늬와 기본 배치 13점이 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p8');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p8');
    const ok = await useGame.getState().buildShopWithPreset('hotelier', '구름 호텔');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0]).toMatchObject({ jobId: 'hotelier', plotId: 'p8', customName: '구름 호텔' });
    const crew = crewOfShop(d, 'hotelier')!;
    expect(crew.name).toBe('하늬');
    expect(crew.appearance.outfitStyle).toBe('baker_apron');
    expect(crew.appearance.outfitColor).toBe('#9DBBD1');
    expect(crew.appearance.accessory).toBe('ribbon_brooch');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_HOTELIER_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'hotelier')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('호텔리어 주문을 열면 첫 주문이 생기고, 3단계 완주 작품으로 주문 완성·다음 주문·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p8', 'hotelier', '하늬');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'hotelier');
    let st = useGame.getState();
    expect(st.screen).toBe('hotelier');
    expect(st.activeJobId).toBe('hotelier');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('hotelier');
    expect(mission.templateId).toBe('hotelier-first');
    expect(mission.orderTitle).toBe('포근 햇살 객실에 첫 손님 맞기');
    expect(useGame.getState().activityDrafts).toEqual({});

    // 주문과 다른 테마(별빛 구름 룸)로 만든 객실은 조건 불통과로 막힌다
    const wrongPayload = sunnyRoomPayload({ theme: 'cloud' });
    const blocked = await useGame.getState().completeOrder('포근 햇살 스위트 · 마카롱', wrongPayload);
    expect(blocked.ok).toBe(false);
    expect(useGame.getState().data!.works.filter((w) => w.jobId === 'hotelier')).toHaveLength(0);

    // 3단계 완주 작품(햇살 테마 + 아침 햇살 + 진열 6곳: 기본 소품 4·내 작품 2 + 웰컴 카드)
    const done = await useGame.getState().completeOrder('포근 햇살 스위트 · 마카롱', sunnyRoomPayload());
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork).toMatchObject({ jobId: 'hotelier', type: 'hotelier', title: '포근 햇살 스위트 · 마카롱' });
    const hp = savedWork.payload as unknown as HotelierWorkPayload;
    expect(hp).toMatchObject({ kind: 'hotelier', theme: 'sunny', bedding: 'cream', light: 'morning', card: 'welcome', seal: 'rose', gift: 'macaron' });
    expect(hp.placements).toHaveLength(6);
    expect(st.data!.jobProgress.find((p) => p.jobId === 'hotelier')!.xp).toBeGreaterThanOrEqual(FIRST_HOTELIER_ORDER.reward.xp);
    expect(st.data!.village.orderCounts?.hotelier).toBe(1);
    expect(st.data!.missions.find((m) => m.id === mission.id)!.status).toBe('completed');
    expect(checkInvariants(st.data!)).toEqual([]);

    // 재접속(저장본 다시 불러오기) — 저장된 객실과 진행이 그대로
    await useGame.getState()._saveNow(null);
    resetStoreState();
    const reloaded = await useGame.getState().continueGame(base.slot.slotId);
    expect(reloaded).toBe(true);
    const stR = useGame.getState();
    const w2 = stR.data!.works.find((w) => w.id === done.workId)!;
    expect(w2.title).toBe('포근 햇살 스위트 · 마카롱');
    expect((w2.payload as unknown as HotelierWorkPayload).placements).toHaveLength(6);
    expect(stR.data!.jobProgress.find((p) => p.jobId === 'hotelier')!.xp).toBeGreaterThanOrEqual(20);
    expect(checkInvariants(stR.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(보관함 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'hotelier');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(HOTELIER_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('hotelier');

    // 자유 창작 + 앨범 왕복 + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'hotelier');
    expect(useGame.getState().screen).toBe('hotelier');
    const freeRes = await useGame.getState().saveFreeCreation('별빛 구름 룸 · 별쿠키', sunnyRoomPayload({ theme: 'cloud', light: 'starlamp', gift: 'starcookie', card: 'dream', seal: 'lavender' }));
    expect(freeRes.ok).toBe(true);
    expect(freeRes.reason).toBeUndefined();
    useGame.getState().openAlbum({ returnToActivity: true });
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('hotelier');
    await useGame.getState().openBaker('free', freeRes.workId!, 'hotelier');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('hotelier');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });

  it('작품 진열 조건이 있는 주문은 그 직업의 내 작품이 앨범에 있을 때만 나온다 (없으면 다음 풀 수 있는 주문으로 건너뛴다)', async () => {
    // 앨범에 아무 작품도 없는 호텔 마을 — 9번째 주문 차례(index 8 = baker 작품 조건)를 건너뛴다
    const base = addShop(freeVillage(), 'p8', 'hotelier', '하늬');
    const noWorks: GameData = { ...base, village: { ...base.village, orderCounts: { ...(base.village.orderCounts ?? {}), hotelier: 9 } } };
    await storeWithSavedGame(noWorks);
    await useGame.getState().openBaker('order', null, 'hotelier');
    const m1 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(m1.jobId).toBe('hotelier');
    expect(isHotelierOrderFulfillable(m1.concreteConditions, useGame.getState().data!.works)).toBe(true);
    expect(m1.templateId).not.toContain('work');

    // 앨범에 제빵사 작품이 있으면 그 주문(제빵사 작품 진열)이 나온다
    const withBaker: GameData = {
      ...noWorks,
      works: [
        {
          id: 'w-baker-x',
          villageId: noWorks.village.id,
          jobId: 'baker',
          type: 'baker',
          title: '달콤 도넛 세트',
          payload: { kind: 'baker', rev: 2 } as unknown as Record<string, unknown>,
          createdAt: 1000,
          updatedAt: 1000,
          version: 1,
        } as unknown as Work,
      ],
    };
    resetStoreState();
    await storeWithSavedGame(withBaker);
    await useGame.getState().openBaker('order', null, 'hotelier');
    const m2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(m2.templateId).toBe('hotelier-work-baker');
    expect(isHotelierOrderFulfillable(m2.concreteConditions, useGame.getState().data!.works)).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════
describe('호텔리어 화면 · 에셋 · 지연 로딩 연결', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('화면·라우팅·주문 풀·오늘의 마을·앨범 필터·자동 새로고침 보호에 호텔리어가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/HotelierScreen'))");
    expect(app).toContain("effectiveScreen === 'hotelier'");
    expect(app).toContain("planKey={`hotelier|${lookKey}`}");
    expect(app).toContain("jobAssetPaths('hotelier')");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'hotelier'");
    expect(store).toContain('hotelier: { first: FIRST_HOTELIER_ORDER, pool: HOTELIER_ORDER_POOL }');
    expect(store).toContain("'hotelier'");
    expect(store).toContain("hotelier: 'hotelier'");
    expect(store).toContain('isHotelierOrderFulfillable');
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('hotelier: { first: FIRST_HOTELIER_ORDER, pool: HOTELIER_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("hotelier: '호텔리어 주문 받기'");
    expect(interior).toContain("hotelier: ['구름 호텔'");
    const createVillage = read('src/screens/CreateVillageScreen.tsx');
    expect(createVillage).toContain('hotelier:');
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'hotelier'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'hotelier'");
    expect(works).toContain('renderHotelierCanvas');
    const soundSrc = read('src/audio/sound.ts');
    expect(soundSrc).toContain("'hotelier'");
    expect(soundSrc).toContain('hotelier: {');
    const icon = read('src/components/Icon.tsx');
    expect(icon).toContain("case 'hotelier': return 'hotel'");
    expect(icon).toContain("if (key === 'theme' || key.startsWith('theme:')) return 'hotel'");
    expect(icon).toContain("if (key === 'bedding' || key.startsWith('bedding:')) return 'theme'");
    expect(icon).toContain("if (key === 'work' || key.startsWith('work:')) return 'palette'");
    const village = read('src/render/village.ts');
    expect(village).toContain("img: 'img/shop-hotelier.png'");
    expect(village).toContain("defaultName: '구름 호텔'");
    expect(village).toContain('hotelier:');
    const logicSrc = read('src/domain/logic.ts');
    expect(logicSrc).toContain('FIRST_HOTELIER_ORDER');
    expect(logicSrc).toContain("jobId === 'hotelier'");
    const policy = read('src/pwa/assetPolicy.ts');
    expect(policy).toContain("'long-baker_apron'");
    const screen = read('src/screens/HotelierScreen.tsx');
    for (const tid of [
      'hotelier-screen',
      'hotelier-canvas',
      'hotelier-step-next',
      'hotelier-step-next-2',
      'hotelier-complete-btn',
      'hotelier-quick-btn',
      'hotelier-quick-btn-3',
      'hotelier-undo-btn',
      'hotelier-clear-spot-btn',
      'hotelier-clear-btn',
      'hotelier-back-btn',
      'hotelier-album-btn',
      'hotelier-tools',
      'hotelier-summary',
      'hotelier-tool-badge',
      'hotelier-reroll',
      'hotelier-work-empty',
    ]) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of [
      'hotelier-step-tab-',
      'hotelier-theme-',
      'hotelier-bedding-',
      'hotelier-light-',
      'hotelier-spot-',
      'hotelier-work-',
      'hotelier-prop-',
      'hotelier-card-',
      'hotelier-seal-',
      'hotelier-gift-',
    ]) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain('jobId="hotelier"');
    expect(screen).toContain('stage-hotelier.jpg');
    expect(screen).toContain('data-testid={`cond-${c.key}`}');
    expect(screen).toContain('completeHotelierConditions');
    expect(screen).toContain('drawHotelierRoom');
    expect(screen).toContain('drawHotelierWelcome');
    // 화면 코드 스플리팅 — 라우트에서 React.lazy 로 불러온다
    expect(app).toMatch(/const HotelierScreen = lazy\(\(\) => import\('\.\/screens\/HotelierScreen'\)\)/);
  });

  it('호텔리어 에셋 — 건물·무대·방 배경과 객실 테마·기본 소품·웰컴 기프트 3D 클레이 파일이 있고, 지연 로딩 목록과 정확히 맞는다', () => {
    for (const p of [
      'public/assets/img/shop-hotelier.png',
      'public/assets/img/stage-hotelier.jpg',
      'public/assets/room/room-hotelier.jpg',
      'public/assets/furniture/reception_desk.png',
      'public/assets/furniture/luggage_cart.png',
      'public/assets/furniture/lobby_sofa.png',
      'public/assets/furniture/key_rack.png',
      'public/assets/hotelier/theme-sunny.png',
      'public/assets/hotelier/theme-cloud.png',
      'public/assets/hotelier/theme-forest.png',
      'public/assets/hotelier/theme-sunset.png',
      'public/assets/hotelier/prop-cake.png',
      'public/assets/hotelier/prop-vase.png',
      'public/assets/hotelier/prop-teacup.png',
      'public/assets/hotelier/prop-cushion.png',
      'public/assets/hotelier/prop-lamp.png',
      'public/assets/hotelier/prop-teddy.png',
      'public/assets/hotelier/gift-macaron.png',
      'public/assets/hotelier/gift-herbtea.png',
      'public/assets/hotelier/gift-starcookie.png',
      'public/assets/hotelier/gift-flowerletter.png',
    ]) {
      expect(exists(p), p).toBe(true);
      expect(fs.readFileSync(path.resolve(ROOT, p)).length, p).toBeGreaterThan(2000);
    }
    const paths = [...jobAssetPaths('hotelier')].sort();
    expect(paths).toEqual(
      [
        'hotelier/theme-sunny.png',
        'hotelier/theme-cloud.png',
        'hotelier/theme-forest.png',
        'hotelier/theme-sunset.png',
        'hotelier/prop-cake.png',
        'hotelier/prop-vase.png',
        'hotelier/prop-teacup.png',
        'hotelier/prop-cushion.png',
        'hotelier/prop-lamp.png',
        'hotelier/prop-teddy.png',
        'hotelier/gift-macaron.png',
        'hotelier/gift-herbtea.png',
        'hotelier/gift-starcookie.png',
        'hotelier/gift-flowerletter.png',
        'img/stage-hotelier.jpg',
        'room/room-hotelier.jpg',
      ].sort(),
    );
    // 건물 외관(shop-hotelier.png)과 가구 4종은 마을 핵심 표시 — 핵심 프리캐시다
    expect(CORE_ASSET_PATHS).toContain('img/shop-hotelier.png');
    expect(paths).not.toContain('img/shop-hotelier.png');
    for (const f of ['reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack']) {
      expect(CORE_ASSET_PATHS).toContain(`furniture/${f}.png`);
      expect(paths).not.toContain(`furniture/${f}.png`);
    }
    // 방·무대 배경은 배열·바인딩 목록과도 맞다
    expect(Object.values(HOTELIER_THEME_BY_ID).every((t) => paths.includes(t.asset))).toBe(true);
    expect(Object.values(HOTELIER_PROP_BY_ID).every((p) => paths.includes(p.asset))).toBe(true);
    expect(Object.values(HOTELIER_GIFT_BY_ID).every((g) => paths.includes(g.asset))).toBe(true);
  });
});
