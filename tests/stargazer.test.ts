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
  FIRST_STARGAZER_ORDER,
  STARGAZER_BEADS,
  STARGAZER_BEAD_BY_ID,
  STARGAZER_CHARMS,
  STARGAZER_CHARM_BY_ID,
  STARGAZER_CONSTELLATIONS,
  STARGAZER_CONSTELLATION_BY_ID,
  STARGAZER_FOCUS_STEP,
  STARGAZER_FOCUS_TOLERANCE,
  STARGAZER_ORDER_POOL,
  STARGAZER_RIBBONS,
  STARGAZER_RIBBON_BY_ID,
  STARGAZER_TONES,
  STARGAZER_TONE_BY_ID,
  STARGAZER_VESSELS,
  STARGAZER_VESSEL_BY_ID,
  blurPxFor,
  clarityFor,
  completeStargazerConditions,
  connectStargazerStars,
  edgeIndexOf,
  emptyStargazerPayload,
  evaluateStargazerCondition,
  evaluateStargazerOrder,
  focusTargetFor,
  isConstellationComplete,
  isStargazerEdgesComplete,
  remainingEdges,
  rollStargazerSky,
  sanitizeStargazerPayload,
  stargazerColors,
  stargazerEdgeCount,
  suggestStargazerTitle,
  validateStargazerConditions,
} from '../src/data/stargazer';
import { DEFAULT_LAYOUTS, DEFAULT_STARGAZER_LAYOUT, ITEM_BY_ID as CATALOG_BY_ID, JOB_DISPLAY_ITEM, JOB_EQUIPMENT_IDS, ROOM_SHELL_BY_JOB, DEFAULT_THEME_BY_JOB as ROOM_THEME_BY_JOB } from '../src/data/catalog';
import { GROWABLE_JOB_IDS, JOB_BY_ID, SHOP_BUILD_COSTS, isOpenJob, nextShopCost, remainingShopJobs } from '../src/data/jobs';
import { GUEST_POOL, STARTER_GUEST_IDS, guestDefOf } from '../src/data/guests';
import { DEFAULT_COMPOSER_LAYOUT } from '../src/data/catalog';
import { crewPresetFor } from '../src/domain/crewPreset';
import { CREW_LOOKS, defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { jobAssetPaths } from '../src/assets';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type { GameData, JobId, MissionCondition, ResidentAppearance, SlotId, StargazerWorkPayload, Work } from '../src/domain/types';
import { PLOT_LAYOUT, PLAYER_HOME } from '../src/data/npc';
import { BRIDGE_RECT, buildObstacles, isWalkablePoint, planWalk } from '../src/domain/villageTerrain';

const ROOT = path.resolve(process.cwd());
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 1~3단계를 끝까지 마친 '토끼 별자리 유리병' */
function rabbitJarPayload(over: Partial<StargazerWorkPayload> = {}): StargazerWorkPayload {
  const def = STARGAZER_CONSTELLATION_BY_ID.rabbit;
  return sanitizeStargazerPayload({
    kind: 'stargazer',
    tone: 'violet',
    constellation: 'rabbit',
    focus: focusTargetFor('rabbit'),
    clarity: 1,
    edges: def.edges.map((_, i) => i),
    vessel: 'jar',
    bead: 'gold',
    ribbon: 'pink',
    charm: 'moon',
    ...over,
  });
}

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
describe('신규 직업 ① 별지기 — 직업·크루·가게·가구 등록', () => {
  it('별지기 직업이 8번째로 등록되고 별빛 천문대·전담 크루 루나가 붙는다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    const job = JOB_BY_ID.stargazer;
    expect(job.name).toBe('별지기');
    expect(job.buildingName).toBe('별빛 천문대');
    expect(job.emoji).toBe('🌟');
    expect(job.playable).toBe(true);
    expect(isOpenJob('stargazer')).toBe(true);
    expect(job.plotId).toBe('p10');
    expect(job.unlockLabel).toBe('영업 중');
    // 잠긴 직업 1종(소방관)만 남고 호텔리어까지 10개 직업이 모두 영업 중이다
    expect(job.futureNote).toBeUndefined();
    const locked = ['firefighter'];
    for (const id of locked) expect(JOB_BY_ID[id as JobId].playable, id).toBe(false);
    expect(JOB_BY_ID.hotelier.playable).toBe(true);
    // 10개 가게는 10개의 서로 다른 부지
    const plots = GROWABLE_JOB_IDS.map((j) => JOB_BY_ID[j].plotId);
    expect(new Set(plots).size).toBe(10);
    // 비용 10단계
    expect(SHOP_BUILD_COSTS).toHaveLength(10);
    expect(nextShopCost(7)).toBe(400);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'teacher'])).toEqual(['stargazer', 'hotelier']);
    // 전담 크루 '루나' — 헤어·복장·소품 조합이 다른 크루와 다르다
    expect(crewPresetFor('stargazer').name).toBe('루나');
    expect(crewPresetFor('stargazer').tagline).toBe(CREW_LOOKS.stargazer.tagline);
    expect(CREW_LOOKS.stargazer).toMatchObject({ hairStyle: 'buzz', hairColor: '#7C6BB3', outfitStyle: 'vest', outfitColor: '#C2B1DA' });
    expect(CREW_LOOKS.stargazer.accessories).toEqual({ head: 'hairpin', bag: 'bag' });
    const app = defaultAppearanceForJob('stargazer');
    expect(app.hairStyle).toBe('buzz');
    expect(app.outfitStyle).toBe('vest');
    expect(app.outfitColor).toBe('#C2B1DA');
    expect(app.accessory).toBe('hairpin');
    // 이름이 다른 크루·추천 이름과 겹치지 않는다
    expect(crewPresetFor('stargazer').name).not.toBe(crewPresetFor('composer').name);
  });

  it('별지기 전용 가구 4종(망원경·별빛 진열대·별지도 책상·천구의)과 기본 방 배치·방 셸이 있다', () => {
    const telescope = CATALOG_BY_ID.telescope;
    expect(telescope).toMatchObject({ name: '망원경', category: 'equipment', size: { w: 2, h: 1 } });
    expect(CATALOG_BY_ID.star_shelf).toMatchObject({ name: '별빛 진열대', category: 'equipment', size: { w: 1, h: 1 } });
    expect(CATALOG_BY_ID.starchart_desk).toMatchObject({ name: '별지도 책상', category: 'equipment', size: { w: 2, h: 1 } });
    expect(CATALOG_BY_ID.celestial_globe).toMatchObject({ name: '천구의', category: 'decor', cost: 35, unlockRule: 'shop' });
    expect(JOB_DISPLAY_ITEM.stargazer).toBe('starchart_desk');
    expect(JOB_EQUIPMENT_IDS.stargazer).toEqual(['telescope', 'star_shelf', 'starchart_desk']);
    expect(ROOM_SHELL_BY_JOB.stargazer).toBe('room/room-stargazer.jpg');
    expect(ROOM_THEME_BY_JOB.stargazer).toEqual({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(DEFAULT_LAYOUTS.stargazer).toBe(DEFAULT_STARGAZER_LAYOUT);
    // 기본 배치 — 13점, 서로 겹치지 않고 모두 9×5 격자 안 · 별지기 설비 3종 + 천구의 포함
    expect(DEFAULT_STARGAZER_LAYOUT.length).toBeGreaterThanOrEqual(10);
    const used = new Set<string>();
    for (const p of DEFAULT_STARGAZER_LAYOUT) {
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
    for (const id of ['telescope', 'star_shelf', 'starchart_desk', 'celestial_globe']) expect(DEFAULT_STARGAZER_LAYOUT.some((p) => p.itemId === id), id).toBe(true);
    expect(DEFAULT_COMPOSER_LAYOUT.some((p) => p.itemId === 'piano')).toBe(true);
  });

  it('별빛 천문대 문 앞까지 주인공이 걸어갈 수 있다 (다리 → 북동 마당 p10)', () => {
    let g = freeVillage();
    g = addShop(g, 'p1', 'baker', '콩이');
    g = addShop(g, 'p2', 'florist', '루루');
    g = addShop(g, 'p5', 'farmer', '단비');
    g = addShop(g, 'p7', 'composer', '도레미');
    g = addShop(g, 'p10', 'stargazer', '루나');
    const obs = buildObstacles(g.buildings, 1);
    // 라운드13 2단계 최종 배치(공터 정중앙 보정) — p10 은 북동 마당(2826,130), 문 앞은 현관 디딤돌 위 (2826,172)
    const d = PLOT_LAYOUT.p10;
    expect(d).toMatchObject({ id: 'p10', x: 2826, y: 130 });
    const door = { x: d.x, y: d.y + 42 };
    expect(isWalkablePoint(door.x, door.y, obs)).toBe(true);
    const plan = planWalk(PLAYER_HOME, door, obs);
    expect(plan.path.length).toBeGreaterThan(1);
    const end = plan.path[plan.path.length - 1];
    expect(Math.hypot(end.x - door.x, end.y - door.y)).toBeLessThan(4);
    // 나무다리 동쪽(1985~2325 · 505~695)을 거쳐 간다
    expect(plan.path.some((p) => p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1)).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('별지기 데이터 — 밤하늘·별자리·그릇·장식', () => {
  it('밤하늘 색조 5종 · 별자리 6종 · 그릇 3종 · 구슬 6색 · 리본 4색 · 참 5종이 모두 유효하다', () => {
    expect(STARGAZER_TONES.map((t) => t.id)).toEqual(['indigo', 'violet', 'teal', 'rose', 'midnight']);
    expect(STARGAZER_CONSTELLATIONS.map((c) => c.id)).toEqual(['rabbit', 'bear', 'swan', 'crown', 'whale', 'fox']);
    expect(new Set(STARGAZER_CONSTELLATIONS.map((c) => c.name)).size).toBe(6);
    for (const c of STARGAZER_CONSTELLATIONS) {
      expect(c.stars.length, c.id).toBeGreaterThanOrEqual(5);
      expect(c.edges.length, c.id).toBeGreaterThanOrEqual(4);
      for (const [a, b] of c.edges) {
        expect(a, c.id).toBeGreaterThanOrEqual(0);
        expect(b, c.id).toBeLessThan(c.stars.length);
        expect(a, c.id).not.toBe(b);
      }
      // 같은 선이 두 번 들어가면 안 된다
      const keys = new Set(c.edges.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
      expect(keys.size, c.id).toBe(c.edges.length);
      for (const s of c.stars) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x).toBeLessThanOrEqual(1);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(1);
      }
    }
    expect(STARGAZER_VESSELS.map((v) => v.id)).toEqual(['jar', 'mobile', 'lantern']);
    expect(STARGAZER_VESSELS.every((v) => fs.existsSync(path.resolve(ROOT, 'public/assets', v.asset)))).toBe(true);
    expect(STARGAZER_BEADS.map((b) => b.id)).toEqual(['gold', 'rose', 'violet', 'sky', 'mint', 'peach']);
    expect(STARGAZER_RIBBONS.map((r) => r.id)).toEqual(['pink', 'butter', 'sage', 'sky']);
    expect(STARGAZER_CHARMS.map((c) => c.id)).toEqual(['none', 'moon', 'star', 'cloud', 'comet']);
    for (const c of STARGAZER_CHARMS) {
      if (c.asset) expect(fs.existsSync(path.resolve(ROOT, 'public/assets', c.asset)), c.asset).toBe(true);
      else expect(c.id).toBe('none');
    }
  });

  it('1단계 초점 — 목표 초점은 별자리마다 정해져 있고, 목표 범위 안에서만 선명도 100%', () => {
    for (const c of STARGAZER_CONSTELLATIONS) {
      const target = focusTargetFor(c.id);
      expect(target).toBeGreaterThanOrEqual(0.2);
      expect(target).toBeLessThanOrEqual(0.8);
      expect(focusTargetFor(c.id)).toBe(target); // 매번 같다
      expect(clarityFor(c.id, target)).toBe(1);
      expect(clarityFor(c.id, target + STARGAZER_FOCUS_TOLERANCE - 0.001)).toBe(1);
      expect(clarityFor(c.id, target + STARGAZER_FOCUS_TOLERANCE + 0.071)).toBeLessThan(1);
      expect(clarityFor(c.id, 0)).toBeLessThan(1);
      expect(clarityFor(c.id, 1)).toBeLessThan(1);
      expect(blurPxFor(1)).toBe(0);
      expect(blurPxFor(0.4)).toBeGreaterThan(2);
    }
    // 별자리마다 다른 목표
    const targets = new Set(STARGAZER_CONSTELLATIONS.map((c) => focusTargetFor(c.id)));
    expect(targets.size).toBeGreaterThanOrEqual(4);
    // 단계 크기 0.02 — 목표 근처에 걸릴 수 있다
    expect(STARGAZER_FOCUS_STEP).toBe(0.02);
    let hit = 0;
    for (let f = 0; f <= 1.0001; f += STARGAZER_FOCUS_STEP) if (clarityFor('rabbit', Math.round(f * 100) / 100) === 1) hit += 1;
    expect(hit).toBeGreaterThanOrEqual(2);
  });

  it('무작위 밤하늘은 색조·별자리가 매번 다르고 초점은 목표에서 벗어나 있다', () => {
    let seed = 1;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const tones = new Set<string>();
    const constellations = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const sky = rollStargazerSky(rand);
      expect(clarityFor(sky.constellation, sky.focus)).toBeLessThan(1);
      tones.add(sky.tone);
      constellations.add(sky.constellation);
    }
    expect(tones.size).toBe(5);
    expect(constellations.size).toBe(6);
  });

  it('2단계 선 잇기 — 순서와 상관없이 선을 완성하고, 잘못된 연결·이미 이은 선·같은 별을 구분한다', () => {
    const def = STARGAZER_CONSTELLATION_BY_ID.rabbit;
    // 잘못된 연결(별자리 선에 없는 쌍)
    const bad = connectStargazerStars(def, [], 0, 1);
    expect(bad.result).toBe('invalid');
    expect(bad.edges).toEqual([]);
    // 같은 별
    expect(connectStargazerStars(def, [], 2, 2).result).toBe('same');
    // 올바른 연결
    const [a, b] = def.edges[0];
    const first = connectStargazerStars(def, [], a, b);
    expect(first.result).toBe('added');
    expect(first.edges).toEqual([0]);
    expect(edgeIndexOf(def, b, a)).toBe(0); // 방향과 상관없다
    // 이미 이은 선
    const again = connectStargazerStars(def, [0], b, a);
    expect(again.result).toBe('already');
    expect(again.edges).toEqual([0]);
    // 남은 선을 임의의 순서(거꾸로)로 이으면 완성
    expect(remainingEdges(def, [0]).length).toBe(def.edges.length - 1);
    let edges: number[] = [0];
    for (let i = def.edges.length - 1; i >= 1; i--) {
      const [p, q] = def.edges[i];
      const r = connectStargazerStars(def, edges, q, p);
      expect(r.result).toBe('added');
      edges = r.edges;
    }
    expect(isConstellationComplete(def, edges)).toBe(true);
    expect(remainingEdges(def, edges)).toEqual([]);
    expect(isConstellationComplete(def, edges.slice(0, -1))).toBe(false);
    // 모든 별자리도 같은 규칙으로 완성된다
    for (const c of STARGAZER_CONSTELLATIONS) {
      let e: number[] = [];
      for (const [p, q] of c.edges) {
        const r = connectStargazerStars(c, e, p, q);
        expect(r.result, c.id).toBe('added');
        e = r.edges;
      }
      expect(isConstellationComplete(c, e), c.id).toBe(true);
    }
  });

  it('작품 페이로드 정리 — 이상한 값은 기본값으로, 선명도는 초점에서 다시 계산하고, 제목·색을 뽑는다', () => {
    const p = sanitizeStargazerPayload({ kind: 'stargazer', tone: 'violet', constellation: 'rabbit', focus: focusTargetFor('rabbit'), clarity: 0.1, edges: [0, 0, 99, 2, 1.7, -1], vessel: 'mobile', bead: 'rose', ribbon: 'sky', charm: 'comet' });
    expect(p.clarity).toBe(1); // 초점이 맞으면 저장된 clarity 와 상관없이 1
    expect(p.edges).toEqual([0, 2, 1]);
    const wrong = sanitizeStargazerPayload({ tone: 'nope', constellation: 'nope', focus: 7, edges: 'x' as unknown as number[], vessel: 'nope', bead: 'nope', ribbon: 'nope', charm: 'nope' } as unknown as Partial<StargazerWorkPayload>);
    expect(wrong).toMatchObject({ kind: 'stargazer', tone: 'indigo', constellation: 'rabbit', focus: 1, clarity: 0, edges: [], vessel: 'jar', bead: 'gold', ribbon: 'pink', charm: 'none' });
    expect(emptyStargazerPayload()).toMatchObject({ kind: 'stargazer', constellation: 'rabbit', vessel: 'jar', edges: [] });
    // 마법사 앨범·저장용 공통 정리
    const viaLogic = sanitizeWorkPayload(p as never) as StargazerWorkPayload;
    expect(viaLogic).toEqual(p);
    expect(stargazerEdgeCount(p)).toBe(3);
    expect(isStargazerEdgesComplete(p)).toBe(false);
    expect(suggestStargazerTitle(rabbitJarPayload())).toBe('토끼 별자리 유리병');
    expect(suggestStargazerTitle(rabbitJarPayload({ vessel: 'mobile' }))).toBe('토끼 별자리 모빌');
    expect(suggestStargazerTitle(rabbitJarPayload({ constellation: 'crown', vessel: 'lantern' }))).toBe('왕관 별자리 등불');
    expect(suggestStargazerTitle(rabbitJarPayload())).not.toBe(suggestStargazerTitle(rabbitJarPayload({ constellation: 'whale' })));
    expect(stargazerColors(rabbitJarPayload())).toEqual([STARGAZER_BEAD_BY_ID.gold.hex, STARGAZER_RIBBON_BY_ID.pink.hex, STARGAZER_TONE_BY_ID.violet.deep]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('별지기 주문 — 첫 주문 「토끼 별자리 유리병」과 주문 보관함 14건', () => {
  it('첫 주문은 토끼 별자리 + 별빛 유리병이고, 조건 1~2개·유효한 값만 쓴다', () => {
    expect(FIRST_STARGAZER_ORDER.templateId).toBe('stargazer-first');
    expect(FIRST_STARGAZER_ORDER.title).toBe('토끼 별자리 유리병');
    expect(FIRST_STARGAZER_ORDER.conditions.map((c) => `${c.key}=${c.value}`)).toEqual(['constellation=rabbit', 'vessel=jar']);
    expect(FIRST_STARGAZER_ORDER.reward).toEqual({ coins: 35, xp: 20 });
    expect(validateStargazerConditions(FIRST_STARGAZER_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('stargazer', FIRST_STARGAZER_ORDER.conditions)).toBe(true);

    expect(STARGAZER_ORDER_POOL).toHaveLength(14);
    expect(new Set(STARGAZER_ORDER_POOL.map((t) => t.templateId)).size).toBe(14);
    expect(new Set([FIRST_STARGAZER_ORDER, ...STARGAZER_ORDER_POOL].map((t) => t.title)).size).toBe(15);
    for (const t of STARGAZER_ORDER_POOL) {
      expect(validateStargazerConditions(t.conditions), t.templateId).toBe(true);
      expect(t.fromName.length, t.templateId).toBeGreaterThan(0);
      expect(t.reward.coins, t.templateId).toBeGreaterThan(0);
    }
    // 잘못된 조건은 거른다
    expect(validateStargazerConditions([])).toBe(false);
    expect(validateStargazerConditions([{ key: 'vessel', label: 'x', hint: '' }, { key: 'bead', label: 'x', hint: '' }, { key: 'charm', label: 'x', hint: '' }] as MissionCondition[])).toBe(false);
    expect(validateStargazerConditions([{ key: 'vessel', label: 'x', hint: '', value: 'teapot' }] as MissionCondition[])).toBe(false);
    expect(validateStargazerConditions([{ key: 'unknown', label: 'x', hint: '', value: 'a' }] as MissionCondition[])).toBe(false);
    expect(validateStargazerConditions([{ key: 'vessel:jar', label: 'x', hint: '' }] as MissionCondition[])).toBe(true);
  });

  it('조건 판정 — 만족·불만족을 맞게 가리고, 빠른 완성은 모든 주문 템플릿을 한 번에 통과한다', () => {
    const ok = rabbitJarPayload();
    const checks = evaluateStargazerOrder(FIRST_STARGAZER_ORDER.conditions, ok);
    expect(checks.every((c) => c.met)).toBe(true);
    expect(evaluateConditionsForJob('stargazer', FIRST_STARGAZER_ORDER.conditions, ok as never).every((c) => c.met)).toBe(true);
    // 별자리가 다르면 실패
    const whale = rabbitJarPayload({ constellation: 'whale' });
    expect(evaluateStargazerOrder(FIRST_STARGAZER_ORDER.conditions, whale).map((c) => c.met)).toEqual([false, true]);
    // 초점이 흐리면 clarity 조건 실패
    expect(evaluateStargazerCondition({ key: 'clarity', label: '', hint: '' } as MissionCondition, sanitizeStargazerPayload({ constellation: 'rabbit', focus: 0 }))).toBe(false);
    expect(evaluateStargazerCondition({ key: 'clarity', label: '', hint: '' } as MissionCondition, ok)).toBe(true);
    expect(evaluateStargazerCondition({ key: 'edges', label: '', hint: '' } as MissionCondition, ok)).toBe(true);
    expect(evaluateStargazerCondition({ key: 'edges', label: '', hint: '' } as MissionCondition, rabbitJarPayload({ edges: [0] }))).toBe(false);
    expect(evaluateStargazerCondition({ key: 'tone', label: '', hint: '', value: 'teal' } as MissionCondition, sanitizeStargazerPayload({ ...ok, tone: 'teal' }))).toBe(true);
    expect(evaluateStargazerCondition({ key: 'bead:rose', label: '', hint: '' } as MissionCondition, rabbitJarPayload({ bead: 'rose' }))).toBe(true);

    // 모든 주문 템플릿: 빠른 완성 → 별자리 선 완성·초점 100%·조건 전부 통과·페이로드 정리 유효
    for (const t of [FIRST_STARGAZER_ORDER, ...STARGAZER_ORDER_POOL]) {
      const start = emptyStargazerPayload();
      const done = completeStargazerConditions(start, t.conditions);
      expect(evaluateStargazerOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      expect(done.clarity, t.templateId).toBe(1);
      expect(isStargazerEdgesComplete(done), t.templateId).toBe(true);
      expect(done.edges).toHaveLength(STARGAZER_CONSTELLATION_BY_ID[done.constellation].edges.length);
      expect(sanitizeStargazerPayload(done)).toEqual(done);
    }
    // 빠른 완성은 이미 이어 둔 선을 살린다 (별자리가 그대로일 때)
    const partial = sanitizeStargazerPayload({ constellation: 'crown', edges: [0, 1] });
    const kept = completeStargazerConditions(partial, [{ key: 'constellation', label: '', hint: '', value: 'crown' }] as MissionCondition[]);
    expect(kept.edges.slice(0, 2)).toEqual([0, 1]);
    expect(kept.edges).toHaveLength(STARGAZER_CONSTELLATION_BY_ID.crown.edges.length);
  });
});

// ══════════════════════════════════════════════════════════════
describe('별지기 마을·퀘스트·앨범·추억첩·성장 통합', () => {
  it('새 마을 별지기 주문은 첫 주문 템플릿으로 만들어지고, 빈터 p10 에 가게를 지으면 크루 루나·기본 배치가 생긴다', () => {
    let g = freeVillage();
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'stargazer', 4000);
    expect(m.jobId).toBe('stargazer');
    expect(m.templateId).toBe('stargazer-first');
    expect(m.orderTitle).toBe('토끼 별자리 유리병');
    expect(validateConditionsForJob('stargazer', m.concreteConditions)).toBe(true);
    const jp = g.jobProgress.find((p) => p.jobId === 'stargazer')!;
    expect(jp.xp).toBe(0);
    expect(jp.level).toBe(1);
    expect(jp.unlockedRecipes).toContain('rabbit');
    expect(jp.unlockedTools).toEqual(['focus', 'connect', 'vessel', 'charm']);

    const res = buildShopOnPlot(g, 'p10', 'stargazer', '별빛 천문대', { name: '루나', appearance: defaultAppearanceForJob('stargazer') }, 5000);
    expect(res.ok).toBe(true);
    g = res.data;
    expect(g.buildings.some((b) => b.jobId === 'stargazer' && b.plotId === 'p10')).toBe(true);
    expect(crewOfShop(g, 'stargazer')?.name).toBe('루나');
    expect(crewOfShop(g, 'stargazer')?.appearance.outfitStyle).toBe('vest');
    expect(g.placements.filter((p) => p.buildingId === res.building!.id)).toHaveLength(DEFAULT_STARGAZER_LAYOUT.length);
    expect(checkInvariants(g)).toEqual([]);
    // 다른 직업 주문과 섞이지 않는다
    const m2 = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'composer', 4000);
    expect(m2.jobId).toBe('composer');
  });

  it('자유 창작으로 만든 별빛 작품은 저장·앨범·추억첩 토큰·백업 내보내기/불러오기까지 그대로 이어진다', () => {
    let g = addShop(freeVillage(), 'p10', 'stargazer', '루나');
    g = addShop(g, 'p1', 'baker', '콩이');
    const payload = rabbitJarPayload();
    const res = applyFreeWork(g, payload, '토끼 별자리 유리병', 6000);
    g = res.data;
    const w = g.works.find((x) => x.jobId === 'stargazer')!;
    expect(w.title).toBe('토끼 별자리 유리병');
    expect((w.payload as unknown as StargazerWorkPayload).constellation).toBe('rabbit');
    expect((w.payload as unknown as StargazerWorkPayload).edges).toHaveLength(5);
    expect(checkInvariants(g)).toEqual([]);

    // 추억첩 토큰 — 별자리·구슬 색으로 카드가 남는다
    const token = workTokenOf(w as Work)!;
    expect(token.jobId).toBe('stargazer');
    expect(token.look).toBe('rabbit');
    expect(token.colors).toEqual(stargazerColors(payload));
    expect(token.note).toContain('별빛 유리병');
    const view = memoryWorkView(token);
    expect(view.lookLabel).toBe('토끼 별자리');
    expect(view.swatches.length).toBeGreaterThan(0);
    expect(memoryBookOf(g.village).some((e) => e.jobId === 'stargazer')).toBe(true);

    // 백업 내보내기 → 검증 → 다른 슬롯으로 불러오기
    const backup = buildBackup(g, 7100);
    expect(parseBackupText(JSON.stringify(backup)).ok).toBe(true);
    const validated = validateBackupObject(backup, { targetSlotId: 2 as SlotId });
    expect(validated.ok, JSON.stringify(validated.errors)).toBe(true);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const iw = imp.works.find((x) => x.jobId === 'stargazer')!;
    expect((iw.payload as unknown as StargazerWorkPayload).edges).toHaveLength(5);
    expect(checkInvariants(imp)).toEqual([]);

    // 가벼운 백업 — 별자리 선은 상한(8개) 안에서 남는다
    const big: GameData = { ...g, works: g.works.map((x) => (x.id === w.id ? { ...x, payload: { ...(x.payload as object), edges: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] } as never } : x)) };
    const compact = buildCompactBackup(big, 7300);
    const cw = compact.data.works.find((x) => x.id === w.id)!;
    expect((cw.payload as unknown as StargazerWorkPayload).edges).toHaveLength(8);
    // 잘못된 별빛 작품 페이로드는 백업 검증에서 걸러진다
    const broken = buildBackup(g, 7400);
    const bw = broken.data.works.find((x) => x.jobId === 'stargazer')!;
    delete (bw.payload as Record<string, unknown>).constellation;
    const bad = validateBackupObject(broken, { targetSlotId: 2 as SlotId });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('별빛 작품'))).toBe(true);
  });

  it('옛 세이브 마이그레이션 — 별지기 진행 정보·주문 누적이 없던 저장도 깨지지 않고 8번째 가게로 이어진다', () => {
    const base = createFreeVillage(1, '별빛 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    const old: GameData = {
      ...base,
      jobProgress: base.jobProgress.filter((p) => p.jobId !== 'stargazer'),
      village: { ...base.village, orderCounts: Object.fromEntries(Object.entries(base.village.orderCounts ?? {}).filter(([k]) => k !== 'stargazer')) },
    };
    const migrated = migrateGameData(old, 3000);
    expect(migrated.jobProgress.some((p) => p.jobId === 'stargazer')).toBe(true);
    expect(migrated.village.orderCounts?.stargazer).toBe(0);
    expect(checkInvariants(migrated)).toEqual([]);
  });

  it('이벤트 — 별지기 혼자 소식·두 가게 합동 소식이 있고, 여덟 가게가 모이면 별빛 축제 8단계에 별지기 단계가 들어간다', () => {
    // 혼자 운영: 별지기 한 가게
    const solo = addShop(freeVillage(), 'p10', 'stargazer', '루나');
    const soloMain = buildMainEvent(solo, eventsStateOf(solo.village), 1, 5000)!;
    expect(isWorkKindJob('stargazer')).toBe(true);
    expect(soloMain.kind).toBe('solo');
    expect(soloMain.steps[0].jobId).toBe('stargazer');
    expect(soloMain.steps[0].acceptKind).toBe('stargazer');
    expect(soloMain.title.length).toBeGreaterThan(0);
    // 두 가게: 별지기 + 다른 가게들의 합동 소식 템플릿이 모두 있다 (7쌍)
    const pairings: Array<[JobId, string]> = [['baker', 'p1'], ['florist', 'p2'], ['vet', 'p3'], ['fashion', 'p4'], ['artist', 'p6'], ['farmer', 'p5'], ['composer', 'p7']];
    const seenTemplates = new Set<string>();
    for (const [other, plot] of pairings) {
      const g = addShop(addShop(freeVillage(), plot, other, `${other} 크루`), 'p10', 'stargazer', '루나');
      const ev = buildMainEvent(g, eventsStateOf(g.village), 2, 6000)!;
      expect(ev.kind, other).toBe('duo');
      const key = [other, 'stargazer'].sort().join('|');
      // 기본 합동 문구('두 가게 합동 선물')가 아니라 별지기 전용 템플릿이 붙는다
      expect(ev.title, key).not.toContain('두 가게 합동 선물');
      expect(ev.summary, key).not.toContain('특별한 선물을 만들어요');
      expect(ev.templateId, key).toContain('stargazer');
      expect(seenTemplates.has(ev.templateId), key).toBe(false);
      seenTemplates.add(ev.templateId);
      expect(ev.steps.map((s) => s.jobId).sort()).toEqual([other, 'stargazer'].sort());
    }
    expect(seenTemplates.size).toBe(7);

    // 열 가게 별빛 축제 (별지기 단계가 들어간다)
    expect(STAR_FESTIVAL_MIN_SHOPS).toBe(10);
    let g = freeVillage();
    const plots: Record<string, string> = { baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4', farmer: 'p5', artist: 'p6', composer: 'p7', stargazer: 'p10', teacher: 'p9', hotelier: 'p8' };
    for (const j of ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'] as JobId[]) g = addShop(g, plots[j], j, `${j} 크루`);
    g = ensureVillageEventsLegacy(g, 8000).data;
    const main = activeEventsOf(g).find((e) => e.scope === 'main')!;
    expect(isStarFestivalEvent(main)).toBe(true);
    expect(main.title).toBe(STAR_FESTIVAL.title);
    expect(main.steps).toHaveLength(11);
    const sgStep = main.steps.find((s) => s.jobId === 'stargazer')!;
    expect(sgStep.acceptKind).toBe('stargazer');
    expect(sgStep.instruction).toContain('천문대');
    expect(sgStep.instruction).toContain('별자리');
    expect(main.steps[10].jobId).toBeNull();
    expect(main.summary).toContain('열 가게');
  });

  it('취향 손님 — 별자리를 좋아하는 손님 2명(달빛이→별송이)이 소개로 풀리고 별지기 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const fans = GUEST_POOL.filter((g) => g.likesKind === 'stargazer');
    expect(fans.map((g) => g.id)).toEqual(['g_dalbit', 'g_byeolsong']);
    expect(fans.every((g) => !g.starter)).toBe(true);
    expect(guestDefOf('g_dalbit')?.introduces).toBe('g_byeolsong');
    // 앞 취향 손님(작곡가 멜로디)이 별지기 손님을 소개하고, 별송이가 다음 교사 손님을 소개한다 — 소개 사슬이 끊기지 않는다
    expect(guestDefOf('g_melody')?.introduces).toBe('g_dalbit');
    expect(guestDefOf('g_dalbit')?.likesLabel).toContain('별자리');

    let g = addShop(addShop(freeVillage(), 'p1', 'baker', '콩이'), 'p10', 'stargazer', '루나');
    const state = { ...eventsStateOf(g.village), unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_dalbit', 'g_byeolsong'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_dalbit' }, 6000)!;
    expect(ev.guestId).toBe('g_dalbit');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('stargazer');
    expect(ev.steps[0].acceptKind).toBe('stargazer');
    expect(ev.title).toContain('별빛 천문대');
    // 단골 도장 3개 — 별지기 작품 기억 + 세 번째에 별송이 소개 + 희귀 선물
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_dalbit', { workTitle: '토끼 별자리 유리병', workKind: 'stargazer', workId: 'w-sg1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('stargazer');
    expect(last!.stamp.lastWorkTitle).toBe('토끼 별자리 유리병');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_byeolsong');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('성장 보상 — 별지기 레벨 2~5 보상(레시피·가구·꾸미기)이 있고 가구는 실제 카탈로그에 있다', async () => {
    const { JOB_GROWTH_REWARDS } = await import('../src/data/growth');
    const { XP_THRESHOLDS } = await import('../src/domain/types');
    const rew = JOB_GROWTH_REWARDS.stargazer;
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
describe('별지기 스토어 흐름 — 가게 짓기 · 3단계 완주 주문 저장 · 자유 창작 · 재접속(다시 불러오기) · 앨범', () => {
  it('[이대로 바로 열기] 로 별지기 가게를 지으면 크루 루나와 기본 배치 13점이 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p10');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p10');
    const ok = await useGame.getState().buildShopWithPreset('stargazer', '별빛 천문대');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0]).toMatchObject({ jobId: 'stargazer', plotId: 'p10', customName: '별빛 천문대' });
    const crew = crewOfShop(d, 'stargazer')!;
    expect(crew.name).toBe('루나');
    expect(crew.appearance.outfitStyle).toBe('vest');
    expect(crew.appearance.outfitColor).toBe('#C2B1DA');
    expect(crew.appearance.accessory).toBe('hairpin');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_STARGAZER_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'stargazer')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('별지기 주문을 열면 첫 주문이 생기고, 3단계 완주 작품으로 주문 완성·다음 주문·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p10', 'stargazer', '루나');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'stargazer');
    let st = useGame.getState();
    expect(st.screen).toBe('stargazer');
    expect(st.activeJobId).toBe('stargazer');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('stargazer');
    expect(mission.templateId).toBe('stargazer-first');
    expect(mission.orderTitle).toBe('토끼 별자리 유리병');
    expect(useGame.getState().activityDrafts).toEqual({});

    // 1단계에서 발급된 주문 미션인지 — 첫 주문을 완성하지 않은 작품(별자리 다름)은 조건 불통과로 막힌다
    const wrongPayload = rabbitJarPayload({ constellation: 'whale' });
    const blocked = await useGame.getState().completeOrder('토끼 별자리 유리병', wrongPayload);
    expect(blocked.ok).toBe(false);
    expect(useGame.getState().data!.works.filter((w) => w.jobId === 'stargazer')).toHaveLength(0);

    // 3단계 완주 작품(토끼 별자리 + 유리병 + 초점 100% + 선 5개 + 달 참)
    const done = await useGame.getState().completeOrder('토끼 별자리 유리병', rabbitJarPayload());
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork).toMatchObject({ jobId: 'stargazer', type: 'stargazer', title: '토끼 별자리 유리병' });
    const sp = savedWork.payload as unknown as StargazerWorkPayload;
    expect(sp).toMatchObject({ kind: 'stargazer', constellation: 'rabbit', vessel: 'jar', clarity: 1, charm: 'moon' });
    expect(sp.edges).toHaveLength(5);
    expect(st.data!.jobProgress.find((p) => p.jobId === 'stargazer')!.xp).toBeGreaterThanOrEqual(FIRST_STARGAZER_ORDER.reward.xp);
    expect(st.data!.village.orderCounts?.stargazer).toBe(1);
    expect(st.data!.missions.find((m) => m.id === mission.id)!.status).toBe('completed');
    expect(checkInvariants(st.data!)).toEqual([]);

    // 재접속(저장본 다시 불러오기) — 저장된 별지기 작품과 진행이 그대로
    await useGame.getState()._saveNow(null);
    resetStoreState();
    const reloaded = await useGame.getState().continueGame(base.slot.slotId);
    expect(reloaded).toBe(true);
    const stR = useGame.getState();
    const w2 = stR.data!.works.find((w) => w.id === done.workId)!;
    expect(w2.title).toBe('토끼 별자리 유리병');
    expect((w2.payload as unknown as StargazerWorkPayload).edges).toHaveLength(5);
    expect(stR.data!.jobProgress.find((p) => p.jobId === 'stargazer')!.xp).toBeGreaterThanOrEqual(20);
    expect(checkInvariants(stR.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(보관함 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'stargazer');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(STARGAZER_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('stargazer');

    // 자유 창작 + 앨범 왕복 + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'stargazer');
    expect(useGame.getState().screen).toBe('stargazer');
    const freeRes = await useGame.getState().saveFreeCreation('별빛 등불', rabbitJarPayload({ vessel: 'lantern', ribbon: 'sky' }));
    expect(freeRes.ok).toBe(true);
    expect(freeRes.reason).toBeUndefined();
    useGame.getState().openAlbum({ returnToActivity: true });
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('stargazer');
    await useGame.getState().openBaker('free', freeRes.workId!, 'stargazer');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('stargazer');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('별지기 화면 · 에셋 · 지연 로딩 연결', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('화면·라우팅·주문 풀·오늘의 마을·앨범 필터·자동 새로고침 보호에 별지기가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/StargazerScreen'))");
    expect(app).toContain("effectiveScreen === 'stargazer'");
    expect(app).toContain("planKey={`stargazer|${lookKey}`}");
    expect(app).toContain("jobAssetPaths('stargazer')");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'stargazer'");
    expect(store).toContain('stargazer: { first: FIRST_STARGAZER_ORDER, pool: STARGAZER_ORDER_POOL }');
    expect(store).toContain("'stargazer'");
    expect(store).toContain("stargazer: 'stargazer'");
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('stargazer: { first: FIRST_STARGAZER_ORDER, pool: STARGAZER_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("stargazer: '별지기 주문 받기'");
    expect(interior).toContain("stargazer: ['별빛 천문대'");
    const createVillage = read('src/screens/CreateVillageScreen.tsx');
    expect(createVillage).toContain('stargazer:');
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'stargazer'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'stargazer'");
    expect(works).toContain('renderStargazerCanvas');
    const soundSrc = read('src/audio/sound.ts');
    expect(soundSrc).toContain("'stargazer'");
    expect(soundSrc).toContain('stargazer: {');
    const icon = read('src/components/Icon.tsx');
    expect(icon).toContain("case 'stargazer': return 'telescope'");
    expect(icon).toContain("if (key === 'constellation' || key.startsWith('constellation:')) return 'stars'");
    const village = read('src/render/village.ts');
    expect(village).toContain("img: 'img/shop-stargazer.png'");
    expect(village).toContain("defaultName: '별빛 천문대'");
    expect(village).toContain('stargazer:');
    const logicSrc = read('src/domain/logic.ts');
    expect(logicSrc).toContain('FIRST_STARGAZER_ORDER');
    expect(logicSrc).toContain("jobId === 'stargazer'");
    const screen = read('src/screens/StargazerScreen.tsx');
    for (const tid of [
      'stargazer-screen',
      'stargazer-canvas',
      'stargazer-step-next',
      'stargazer-step-next-2',
      'stargazer-complete-btn',
      'stargazer-quick-btn',
      'stargazer-undo-btn',
      'stargazer-clear-edges-btn',
      'stargazer-clear-btn',
      'stargazer-back-btn',
      'stargazer-album-btn',
      'stargazer-tools',
      'stargazer-summary',
      'stargazer-tool-badge',
      'stargazer-focus-slider',
      'stargazer-focus-minus',
      'stargazer-focus-plus',
      'stargazer-reroll',
    ]) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of ['stargazer-step-tab-', 'stargazer-tone-', 'stargazer-vessel-', 'stargazer-bead-', 'stargazer-ribbon-', 'stargazer-charm-']) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain('jobId="stargazer"');
    expect(screen).toContain('stage-stargazer.jpg');
    expect(screen).toContain('data-testid={`cond-${c.key}`}');
    expect(screen).toContain('completeStargazerConditions');
    expect(screen).toContain('connectStargazerStars');
    expect(screen).toContain('clarityFor');
    expect(screen).toContain('blurPxFor');
    // 화면 코드 스플리팅 — 라우트에서 React.lazy 로 불러온다
    expect(app).toMatch(/const StargazerScreen = lazy\(\(\) => import\('\.\/screens\/StargazerScreen'\)\)/);
  });

  it('별지기 에셋 — 건물·무대·방 배경과 그릇·참 3D 클레이 파일이 있고, 지연 로딩 목록과 정확히 맞는다', () => {
    for (const p of [
      'public/assets/img/shop-stargazer.png',
      'public/assets/img/stage-stargazer.jpg',
      'public/assets/room/room-stargazer.jpg',
      'public/assets/furniture/telescope.png',
      'public/assets/furniture/star_shelf.png',
      'public/assets/furniture/starchart_desk.png',
      'public/assets/furniture/celestial_globe.png',
      'public/assets/stargazer/vessel-jar.png',
      'public/assets/stargazer/vessel-jar-front.png',
      'public/assets/stargazer/vessel-mobile.png',
      'public/assets/stargazer/vessel-lantern.png',
      'public/assets/stargazer/charm-moon.png',
      'public/assets/stargazer/charm-star.png',
      'public/assets/stargazer/charm-cloud.png',
      'public/assets/stargazer/charm-comet.png',
    ]) {
      expect(exists(p), p).toBe(true);
      expect(fs.readFileSync(path.resolve(ROOT, p)).length, p).toBeGreaterThan(2000);
    }
    const paths = [...jobAssetPaths('stargazer')].sort();
    expect(paths).toEqual(
      [
        'stargazer/vessel-jar.png',
        'stargazer/vessel-jar-front.png',
        'stargazer/vessel-mobile.png',
        'stargazer/vessel-lantern.png',
        'stargazer/charm-moon.png',
        'stargazer/charm-star.png',
        'stargazer/charm-cloud.png',
        'stargazer/charm-comet.png',
        'img/stage-stargazer.jpg',
        'room/room-stargazer.jpg',
      ].sort(),
    );
    // 방·무대 배경은 배열·바인딩 목록과도 맞다
    expect(Object.values(STARGAZER_VESSEL_BY_ID).every((v) => paths.includes(v.asset))).toBe(true);
    expect(Object.values(STARGAZER_VESSEL_BY_ID).every((v) => !v.front || paths.includes(v.front))).toBe(true);
    expect(Object.values(STARGAZER_CHARM_BY_ID).every((c) => !c.asset || paths.includes(c.asset))).toBe(true);
  });
});
