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
  canPlayerStandAt,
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
} from '../src/domain/logic';
import {
  acceptEventQuest,
  activeEventsOf,
  reportEventQuest,
  advanceEventsForWork,
  applyGuestStamp,
  buildMainEvent,
  buildSurpriseEvent,
  currentStepOf,
  ensureVillageEventsLegacy,
  eventsStateOf,
  plazaDisplayIdsOf,
  plazaDisplayWorksOf,
  togglePlazaDisplay,
} from '../src/domain/villageEvents';
import { memoryBookOf, workTokenOf } from '../src/domain/villageMemory';
import { memoryWorkView } from '../src/render/memoryToken';
import {
  ARTIST_BRUSHES,
  ARTIST_COLORS,
  ARTIST_COLOR_BY_ID,
  ARTIST_FRAMES,
  ARTIST_LIMITS,
  ARTIST_ORDER_POOL,
  ARTIST_RATIOS,
  ARTIST_SEALS,
  ARTIST_STAMPS,
  ARTIST_TOPICS,
  ARTIST_COLOR_MIN_RATIO,
  FIRST_ARTIST_ORDER,
  artistColorCoverageFallback,
  completeArtistV2,
  dominantArtistColor,
  emptyArtistPayload,
  evaluateArtistCondition,
  evaluateArtistOrder,
  sanitizeArtistPayload,
  suggestArtistTitle,
  usedArtistColors,
  validateArtistConditions,
} from '../src/data/artist';
import {
  GROWABLE_JOB_IDS,
  JOB_BY_ID,
  JOBS,
  OPEN_JOB_IDS,
  SHOP_BUILD_COSTS,
  isOpenJob,
  nextShopCost,
  remainingShopJobs,
} from '../src/data/jobs';
import {
  DEFAULT_ARTIST_LAYOUT,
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
import { GROWABLE_JOBS } from '../src/data/jobs';
import { crewPresetFor } from '../src/domain/crewPreset';
import { defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { crewOfShop, greeterOfShop } from '../src/domain/firstJob';
import { VISITOR_SPOT_SLOTS, blockedFloorCells, buildVisitorLines, pickVisitorSlot } from '../src/domain/interiorVisit';
import { SHOP_SPRITES } from '../src/render/village';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import type {
  ArtistMark,
  ArtistWorkPayload,
  GameData,
  JobId,
  ResidentAppearance,
  SlotId,
  Work,
  WorkKind,
} from '../src/domain/types';

const ROOT = path.resolve(process.cwd());
const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

/** 첫 주문(풍경 + 초록 물감)을 채우는 그림 */
const ARTIST_OK: ArtistWorkPayload = {
  kind: 'artist',
  topic: 'landscape',
  ratio: 'wide',
  marks: [
    { kind: 'stroke', color: 'green', size: 0.06, pts: [[0.3, 0.62], [0.45, 0.55], [0.6, 0.6], [0.72, 0.54]] },
    { kind: 'bleed', color: 'sky', x: 0.76, y: 0.24, size: 0.12 },
    { kind: 'stamp', id: 'star', x: 0.5, y: 0.3, color: 'yellow', size: 0.14, rot: 0 },
  ],
  frame: 'wood',
  seal: 'heart',
  sealColor: 'red',
};

function rich(data: GameData, coins = 999): GameData {
  return { ...data, village: { ...data.village, coins } };
}

function freeVillage(): GameData {
  return createFreeVillage(1, '새싹 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
}

function addShop(data: GameData, plotId: string, jobId: JobId, crewName = `${jobId} 친구`): GameData {
  const res = buildShopOnPlot(rich(data), plotId, jobId, undefined, { name: crewName, appearance: OTHER_APP }, 2000);
  expect(res.ok, `${jobId} 가게 열기`).toBe(true);
  return res.data;
}

function makeArtistWork(data: GameData, id: string, title: string, payload: Partial<ArtistWorkPayload> = {}): Work {
  return {
    id,
    villageId: data.village.id,
    jobId: 'artist',
    type: 'artist',
    title,
    payload: { ...ARTIST_OK, ...payload } as unknown as Record<string, unknown>,
    createdAt: 3000,
    updatedAt: 3000,
    version: 1,
  };
}

function gameWithShops(jobIds: JobId[]): GameData {
  let g = freeVillage();
  const plots = ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8', 'p9', 'p10'];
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
describe('v3 6단계 ①: 직업·크루·가게 등록 (예술가 / 화실)', () => {
  it('지을 수 있는 직업이 10종(제빵사·플로리스트·수의사·패션디자이너·예술가·농부·작곡가·별지기·교사·호텔리어)이 됐다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(GROWABLE_JOBS).toHaveLength(10);
    for (const jid of GROWABLE_JOB_IDS) {
      expect(JOB_BY_ID[jid].playable, jid).toBe(true);
      expect(isOpenJob(jid), jid).toBe(true);
    }
    // 예전 4개 가게 시작 세이브의 기본 목록은 그대로 4종
    expect(OPEN_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion']);
    // 예술가 직업 정보
    const artist = JOB_BY_ID.artist;
    expect(artist.name).toBe('예술가');
    expect(artist.buildingName).toBe('알록 화실');
    expect(artist.engine).toBe('A');
    expect(artist.unlockLabel).toBe('영업 중');
    expect(artist.futureNote).toBeUndefined();
    // 비용 9단계 · 남은 직업 목록
    expect(SHOP_BUILD_COSTS).toEqual([0, 100, 150, 200, 250, 300, 350, 400, 450, 500]);
    expect(nextShopCost(4)).toBe(250);
    expect(nextShopCost(5)).toBe(300);
    expect(nextShopCost(6)).toBe(350);
    expect(nextShopCost(7)).toBe(400);
    expect(nextShopCost(8)).toBe(450);
    expect(nextShopCost(9)).toBe(500);
    expect(nextShopCost(10)).toBeNull();
    expect(remainingShopJobs(['baker', 'florist', 'vet', 'fashion'])).toEqual(['artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(remainingShopJobs(['artist'])).toEqual(['baker', 'florist', 'vet', 'fashion', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    // 잠긴 직업은 여전히 지을 수 없다
    expect((JOBS as Array<{ id: string; playable: boolean }>).filter((j) => !GROWABLE_JOB_IDS.includes(j.id as JobId)).every((j) => !j.playable)).toBe(true);
  });

  it('새 마을의 직업 성장 정보·주문 누적 표에 예술가가 포함되고, 첫 주문은 예술가 첫 주문 템플릿이다', () => {
    const g = freeVillage();
    expect(g.jobProgress.map((p) => p.jobId)).toEqual(GROWABLE_JOB_IDS);
    expect(g.village.orderCounts?.artist).toBe(0);
    const artistJp = g.jobProgress.find((p) => p.jobId === 'artist')!;
    expect(artistJp.unlockedRecipes).toEqual(['landscape', 'flower', 'animal', 'free']);
    expect(artistJp.unlockedTools).toEqual(['brush', 'eraser', 'bleed', 'stamp']);
    const m = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'artist', 4000);
    expect(m.jobId).toBe('artist');
    expect(m.templateId).toBe('artist-first');
    expect(m.orderTitle).toBe(FIRST_ARTIST_ORDER.title);
    expect(validateArtistConditions(m.concreteConditions)).toBe(true);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('예술가 기본 복장은 화실 멜빵 옷+살구빛+베레모, 전담 크루 프리셋은 「그림이」이고 이름이 겹치지 않는다', () => {
    const app = defaultAppearanceForJob('artist');
    expect(app.outfitStyle).toBe('overalls');
    expect(app.outfitColor).toBe('#E3CB97');
    expect(app.accessory).toBe('beret');
    const preset = crewPresetFor('artist', ['하늘이']);
    expect(preset.name).toBe('그림이');
    expect(preset.appearance.outfitStyle).toBe('overalls');
    expect(preset.appearance.accessory).toBe('beret');
    expect(preset.appearance.expression).toBe('eyeSmile');
    // 이름이 이미 쓰이면 다른 추천 이름으로 피한다
    const alt = crewPresetFor('artist', ['그림이']);
    expect(alt.name).not.toBe('그림이');
    expect(alt.name.length).toBeGreaterThan(0);
  });

  it('아뜰리에 실내 기본 가구 배치 — 이젤·물감 진열대·그림 작업대 등이 있고, 걸어 다닐 칸·방문 자리가 넉넉하다', () => {
    const ids = DEFAULT_ARTIST_LAYOUT.map((p) => p.itemId);
    expect(ids).toContain('easel');
    expect(ids).toContain('paint_shelf');
    expect(ids).toContain('art_table');
    expect(defaultLayoutFor('artist')).toBe(DEFAULT_ARTIST_LAYOUT);
    for (const p of DEFAULT_ARTIST_LAYOUT) expect(ITEM_BY_ID[p.itemId], p.itemId).toBeTruthy();
    // 새 화실 가구 4종이 카탈로그·에셋 목록에 있고, 기본 배치 가구는 처음부터 해금된다
    for (const id of ['easel', 'paint_shelf', 'art_table', 'paint_cart']) expect(ITEM_BY_ID[id], id).toBeTruthy();
    for (const id of ['easel', 'paint_shelf', 'art_table']) expect(STARTER_UNLOCK_ITEM_IDS, id).toContain(id);
    expect(ITEM_BY_ID.easel.size.w).toBe(1);
    expect(ITEM_BY_ID.paint_shelf.size.w).toBe(2);
    expect(ITEM_BY_ID.art_table.size.w).toBe(2);
    // 방 배경·테마·진열 가구·설비 탭
    expect(roomShellPath('artist')).toBe('room/room-artist.jpg');
    expect(ROOM_SHELL_BY_JOB.artist).toBe('room/room-artist.jpg');
    expect(DEFAULT_THEME_BY_JOB.artist).toEqual({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(JOB_DISPLAY_ITEM.artist).toBe('easel');
    expect(JOB_EQUIPMENT_IDS.artist).toEqual(['easel', 'paint_shelf', 'art_table']);

    // 실제로 가게를 지어 기본 배치·무결성을 확인
    const g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    const b = g.buildings[0];
    expect(b.jobId).toBe('artist');
    expect(b.plotId).toBe('p6');
    expect(b.interiorLayout).toMatchObject({ wallpaper: 'wp_cream', floor: 'fl_wood' });
    expect(b.facade.roofColor).toBe('#e0a36b');
    expect(b.facade.awningColor).toBe('#f3d9a4');
    expect(g.placements.filter((p) => p.buildingId === b.id)).toHaveLength(DEFAULT_ARTIST_LAYOUT.length);
    expect(checkInvariants(g)).toEqual([]);

    // 걸어 다닐 수 있는 바닥 칸이 24개 이상이고 한 덩어리로 이어져 있다
    const free = new Set<string>();
    for (let r = 0; r < ROOM_ROWS; r++) for (let c = 0; c < ROOM_COLS; c++) if (canPlayerStandAt(g, b.id, c, r)) free.add(`${c},${r}`);
    expect(free.size).toBeGreaterThanOrEqual(24);
    expect(free.has('4,4')).toBe(true); // 주인공 첫 등장 자리
    const seen = new Set<string>();
    let best = 0;
    for (const start of free) {
      if (seen.has(start)) continue;
      const q = [start];
      seen.add(start);
      let n = 0;
      while (q.length) {
        const cur = q.shift()!;
        n += 1;
        const [c, r] = cur.split(',').map(Number);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const k = `${c + dc},${r + dr}`;
          if (free.has(k) && !seen.has(k)) {
            seen.add(k);
            q.push(k);
          }
        }
      }
      best = Math.max(best, n);
    }
    expect(best / free.size).toBeGreaterThanOrEqual(0.8);
    // 방문 크루 자리(VISITOR_SPOT_SLOTS) 일부는 열려 있다
    const pls = g.placements.filter((p) => p.buildingId === b.id);
    expect(VISITOR_SPOT_SLOTS.some(([c, r]) => !blockedFloorCells(pls).has(`${c},${r}`))).toBe(true);
    expect(pickVisitorSlot(blockedFloorCells(pls), [4, 4])).not.toBeNull();
  });

  it('기존 4가게 빈 마을 세이브에서도 빈터에 예술가 가게를 지을 수 있고, 예전 4가게(가득 찬) 세이브는 그대로다', () => {
    // 기존 4종 가게를 다 지은 빈 마을 세이브 (예술가가 생기기 전 저장 모양)
    let g = gameWithShops(['baker', 'florist', 'fashion', 'vet']);
    expect(g.buildings).toHaveLength(4);
    // 예전 저장처럼 orderCounts·jobProgress 에 artist 가 없던 상태로 되돌려 migrate 를 거친다
    const legacyOrderCounts = { ...(g.village.orderCounts ?? {}) };
    delete (legacyOrderCounts as Record<string, number>).artist;
    const stripped: GameData = {
      ...g,
      jobProgress: g.jobProgress.filter((p) => p.jobId !== 'artist'),
      village: { ...g.village, orderCounts: legacyOrderCounts },
    };
    const migrated = migrateGameData(stripped, 3000);
    expect(migrated.jobProgress.some((p) => p.jobId === 'artist')).toBe(true);
    expect(migrated.buildings).toHaveLength(4);
    expect(migrated.village.unlockedJobs).not.toContain('artist');
    expect(checkInvariants(migrated)).toEqual([]);

    const info = shopGrowthInfo(migrated);
    expect(info.canGrow).toBe(true);
    expect(info.remainingJobs).toEqual(['artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(info.cost).toBe(250);
    const res = buildShopOnPlot(rich(migrated, 250), 'p6', 'artist', '알록 화실', { name: '그림이', appearance: OTHER_APP }, 4000);
    expect(res.ok).toBe(true);
    expect(res.data.buildings).toHaveLength(5);
    expect(res.data.village.unlockedJobs).toContain('artist');
    expect(res.data.village.coins).toBe(0);
    expect(crewOfShop(res.data, 'artist')?.name).toBe('그림이');
    expect(greeterOfShop(res.data, 'artist')?.id).toBe(crewOfShop(res.data, 'artist')?.id);
    expect(checkInvariants(res.data)).toEqual([]);
    // 신규 직업 ① 별지기: 예술가를 지은 뒤에도 농부(6번째, 300코인)·작곡가(7번째, 350코인)·별지기(8번째, 400코인)가 남아 있다
    expect(shopGrowthInfo(res.data).canGrow).toBe(true);
    expect(shopGrowthInfo(res.data).remainingJobs).toEqual(['farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    expect(shopGrowthInfo(res.data).cost).toBe(300);

    // 예전 방식(처음부터 4개 가게) 세이브는 4개 그대로이고 예술가를 몰래 지어 주지 않는다
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    expect(legacy.buildings.map((b) => b.jobId)).toEqual(OPEN_JOB_IDS);
    expect(legacy.jobProgress.map((p) => p.jobId)).toEqual(OPEN_JOB_IDS);
    expect(shopGrowthInfo(legacy).canGrow).toBe(false);
    expect(buildShopOnPlot(legacy, 'p6', 'artist', undefined, { name: '그림이', appearance: OTHER_APP }, 5000).ok).toBe(false);
    expect(checkInvariants(legacy)).toEqual([]);
  });

  it('화실 방문 크루 칭찬 대사가 예술가 직업·가게 이름과 어울린다', () => {
    const g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    g.works.push(makeArtistWork(g, 'w-art-0', '초록 언덕 풍경화'));
    g.buildings[0].displayedWorkIds = ['w-art-0'];
    const b = g.buildings[0];
    const visitor = g.residents.find((r) => r.isGuide)!;
    const lines = buildVisitorLines(g, b, visitor).join(' ');
    expect(lines).toContain('예술가');
    expect(lines).toContain('알록 화실');
    expect(lines).toContain('초록 언덕 풍경화');
    expect(lines).toContain('더 아늑해'); // 가구 칭찬 한 줄
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 6단계 ②: 예술가 3단계 미니게임 데이터 · 작품 저장', () => {
  it('밑그림 4종(풍경·꽃·동물·자유) × 캔버스 비율 3종, 물감 12색 · 붓 3종 · 스탬프 3종 · 액자 4종 · 도장 4종', () => {
    expect(ARTIST_TOPICS.map((t) => t.id)).toEqual(['landscape', 'flower', 'animal', 'free']);
    expect(ARTIST_RATIOS.map((r) => r.id)).toEqual(['square', 'wide', 'tall']);
    expect(ARTIST_RATIOS.map((r) => r.aspect)).toEqual([1, 4 / 3, 3 / 4]);
    expect(ARTIST_COLORS.length).toBe(12);
    expect(ARTIST_BRUSHES.map((b) => b.id)).toEqual(['small', 'medium', 'large']);
    expect(ARTIST_STAMPS.map((s) => s.id)).toEqual(['star', 'leaf', 'sparkle']);
    expect(ARTIST_FRAMES.map((f) => f.id)).toEqual(['wood', 'gold', 'mint', 'cream']);
    expect(ARTIST_SEALS.map((s) => s.id)).toEqual(['heart', 'star', 'flower', 'paw']);
    // 스탬프 에셋이 실제 파일로 있다
    for (const s of ARTIST_STAMPS) expect(fs.existsSync(path.join(ROOT, 'public', 'assets', s.asset)), s.asset).toBe(true);
    expect(ARTIST_COLOR_MIN_RATIO).toBeGreaterThan(0);
    expect(ARTIST_LIMITS.marks).toBe(160);
  });

  it('sanitizeArtistPayload — 잘못된 값은 기본값으로, 개수·좌표·굵기는 상한 안으로 정리한다', () => {
    const d = sanitizeArtistPayload({ topic: 'nope' as never, ratio: 'nope' as never, marks: 'x' as never, frame: 'nope' as never, seal: 'nope' as never });
    expect(d).toEqual({ kind: 'artist', topic: 'landscape', ratio: 'square', marks: [], frame: 'wood', seal: null });
    const bigPts: Array<[number, number]> = Array.from({ length: 400 }, (_, i) => [i / 400, 1.7]);
    const manyMarks: ArtistMark[] = [
      ...Array.from({ length: 200 }, () => ({ kind: 'bleed' as const, color: 'red', x: -2, y: 0.5, size: 9 })),
      { kind: 'stroke', color: 'blue', size: 10, pts: bigPts },
    ];
    const s = sanitizeArtistPayload({ kind: 'artist', topic: 'flower', ratio: 'tall', marks: manyMarks, frame: 'gold', seal: 'star', sealColor: 'nope' });
    expect(s.topic).toBe('flower');
    expect(s.ratio).toBe('tall');
    expect(s.frame).toBe('gold');
    expect(s.seal).toBe('star');
    expect(s.sealColor).toBe('red');
    expect(s.marks.length).toBe(ARTIST_LIMITS.marks);
    expect(s.marks[0]).toMatchObject({ kind: 'bleed', x: 0, y: 0.5, size: 0.4 });
    // 획이 잘려서 들어가도 점 개수 상한을 지킨다
    const strokeOnly = sanitizeArtistPayload({ marks: [{ kind: 'stroke', color: 'pink', size: 0.05, erase: true, pts: bigPts }] });
    const st = strokeOnly.marks[0] as { kind: string; pts: Array<[number, number]>; erase?: boolean; color: string };
    expect(st.kind).toBe('stroke');
    expect(st.erase).toBe(true);
    expect(st.pts.length).toBe(ARTIST_LIMITS.pointsPerStroke);
    expect(st.pts.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1)).toBe(true);
    // 이상한 마크·스탬프 id 는 건너뛰거나 기본값으로
    const mixed = sanitizeArtistPayload({
      marks: [
        { kind: 'wat' } as never,
        { kind: 'stamp', id: 'wat' as never, x: 0.5, y: 0.5, color: 'wat' },
        { kind: 'stroke', pts: [] } as never,
      ],
    });
    expect(mixed.marks).toHaveLength(1);
    expect(mixed.marks[0]).toMatchObject({ kind: 'stamp', id: 'star', color: 'yellow', size: 0.13, rot: 0 });
    // seal 이 없으면 sealColor 는 저장하지 않는다
    expect('sealColor' in sanitizeArtistPayload({ seal: null, sealColor: 'red' })).toBe(false);
    // 어떤 그림도 통과해야 한다 (직렬화 가능)
    expect(() => JSON.parse(JSON.stringify(s))).not.toThrow();
  });

  it('주문 조건 판정 — 주제·비율·물감 색(면적)·스탬프·액자·도장, 지우개로 지우면 색 조건은 풀린다', () => {
    const payload: ArtistWorkPayload = {
      kind: 'artist',
      topic: 'flower',
      ratio: 'wide',
      marks: [{ kind: 'stroke', color: 'pink', size: 0.07, pts: [[0.3, 0.5], [0.6, 0.5]] }],
      frame: 'gold',
      seal: 'star',
      sealColor: 'purple',
    };
    const met = (key: string, value: string | boolean) => evaluateArtistCondition({ key, label: '', icon: '', hint: '', value }, payload);
    expect(met('topic', 'flower')).toBe(true);
    expect(met('topic', 'landscape')).toBe(false);
    expect(met('ratio', 'wide')).toBe(true);
    expect(met('ratio', 'tall')).toBe(false);
    expect(met('frame', 'gold')).toBe(true);
    expect(met('frame:gold', true)).toBe(true);
    expect(met('frame:wood', true)).toBe(false);
    expect(met('seal', true)).toBe(true);
    expect(met('seal', 'star')).toBe(true);
    expect(met('seal', 'heart')).toBe(false);
    expect(met('color:pink', true)).toBe(true);
    expect(met('color:green', true)).toBe(false);
    // 주문 조건 배열 평가 + 힌트·라벨 그대로
    const checks = evaluateArtistOrder(
      [
        { key: 'topic', label: '꽃 밑그림', icon: '🌸', hint: '꽃을 골라요', value: 'flower' },
        { key: 'color:green', label: '초록 칠하기', icon: '🖌️', hint: '초록 물감', value: true },
      ],
      payload,
    );
    expect(checks.map((c) => c.met)).toEqual([true, false]);
    expect(checks[0].label).toBe('꽃 밑그림');

    // 번짐·스탬프 — 스탬프는 색 면적이 아니라 존재로 판정
    const stamped = sanitizeArtistPayload({ ...payload, marks: [...payload.marks, { kind: 'stamp', id: 'leaf', x: 0.5, y: 0.4, color: 'yellow' }] });
    expect(evaluateArtistCondition({ key: 'stamp:leaf', label: '', icon: '', hint: '', value: true }, stamped)).toBe(true);
    expect(evaluateArtistCondition({ key: 'stamp:star', label: '', icon: '', hint: '', value: true }, stamped)).toBe(false);
    const bled = sanitizeArtistPayload({ ...payload, marks: [{ kind: 'bleed', color: 'sky', x: 0.5, y: 0.5, size: 0.2 }] });
    expect(evaluateArtistCondition({ key: 'color:sky', label: '', icon: '', hint: '', value: true }, bled)).toBe(true);
    expect(artistColorCoverageFallback(bled).sky).toBeGreaterThan(ARTIST_COLOR_MIN_RATIO);

    // 지우개가 그린 색을 모두 덮으면 색 조건이 풀린다 (지우개는 나중 획만 지운다)
    const erased = sanitizeArtistPayload({
      ...payload,
      marks: [
        { kind: 'stroke', color: 'pink', size: 0.07, pts: [[0.5, 0.5]] },
        { kind: 'stroke', color: 'pink', size: 0.1, erase: true, pts: [[0.5, 0.5]] },
      ],
    });
    expect(evaluateArtistCondition({ key: 'color:pink', label: '', icon: '', hint: '', value: true }, erased)).toBe(false);
    // 반대로 앞에서 지우고 나중에 칠하면 남는다
    const erasedThenPainted = sanitizeArtistPayload({
      ...payload,
      marks: [
        { kind: 'stroke', color: 'pink', size: 0.07, pts: [[0.5, 0.5]] },
        { kind: 'stroke', color: 'pink', size: 0.1, erase: true, pts: [[0.5, 0.5]] },
        { kind: 'stroke', color: 'pink', size: 0.07, pts: [[0.5, 0.5]] },
      ],
    });
    expect(evaluateArtistCondition({ key: 'color:pink', label: '', icon: '', hint: '', value: true }, erasedThenPainted)).toBe(true);
  });

  it('주문 템플릿 — 첫 주문과 풀 7종 모두 조건 1~2개·유효한 키·값이고, 예시 그림이 통과한다', () => {
    expect(validateArtistConditions(FIRST_ARTIST_ORDER.conditions)).toBe(true);
    expect(ARTIST_ORDER_POOL.length).toBeGreaterThanOrEqual(5);
    for (const t of [FIRST_ARTIST_ORDER, ...ARTIST_ORDER_POOL]) {
      expect(validateArtistConditions(t.conditions), t.templateId).toBe(true);
      expect(t.conditions.length).toBeGreaterThanOrEqual(1);
      expect(t.conditions.length).toBeLessThanOrEqual(3);
      expect(t.reward.coins).toBeGreaterThan(0);
      expect(t.reward.xp).toBeGreaterThan(0);
    }
    // 잘못된 조건은 거절
    expect(validateArtistConditions([])).toBe(false);
    expect(validateArtistConditions([{ key: 'wat', label: '', icon: '', hint: '', value: 1 }])).toBe(false);
    expect(validateArtistConditions([{ key: 'topic', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateArtistConditions([{ key: 'ratio', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateArtistConditions([{ key: 'color:nope', label: '', icon: '', hint: '', value: true }])).toBe(false);
    expect(validateArtistConditions([{ key: 'stamp:nope', label: '', icon: '', hint: '', value: true }])).toBe(false);
    expect(validateArtistConditions([{ key: 'frame:nope', label: '', icon: '', hint: '', value: true }])).toBe(false);
    // 4차 개편 — 주문 조건은 1~3개까지. 4개는 거절한다
    expect(
      validateArtistConditions([
        { key: 'topic', label: '', icon: '', hint: '', value: 'landscape' },
        { key: 'color:green', label: '', icon: '', hint: '', value: true },
        { key: 'seal', label: '', icon: '', hint: '', value: true },
      ]),
    ).toBe(true);
    expect(
      validateArtistConditions([
        { key: 'stencil:cloud', label: '', icon: '', hint: '', value: 1 },
        { key: 'color:sky', label: '', icon: '', hint: '', value: true },
        { key: 'frame:wood', label: '', icon: '', hint: '', value: true },
        { key: 'seal', label: '', icon: '', hint: '', value: true },
      ]),
    ).toBe(false);
    // 첫 주문과 풀의 모든 주문은 4차 개편 v2 빠른 완성(completeArtistV2)으로 통과한다
    for (const t of [FIRST_ARTIST_ORDER, ...ARTIST_ORDER_POOL]) {
      const built = completeArtistV2(t.conditions);
      expect(built.rev, t.templateId).toBe(2);
      expect(evaluateArtistOrder(t.conditions, built).every((c) => c.met), t.templateId).toBe(true);
    }
    // v2 조건 키 유효성 검사 — 새 키(스텐실·파츠·질감·유약2·스타일·굽기 결과)도 값까지 검사한다
    expect(validateArtistConditions([{ key: 'stencil:cloud', label: '', icon: '', hint: '', value: 1 }])).toBe(true);
    expect(validateArtistConditions([{ key: 'stencil:nope', label: '', icon: '', hint: '', value: 1 }])).toBe(false);
    expect(validateArtistConditions([{ key: 'part:star', label: '', icon: '', hint: '', value: true }])).toBe(true);
    expect(validateArtistConditions([{ key: 'part:nope', label: '', icon: '', hint: '', value: true }])).toBe(false);
    expect(validateArtistConditions([{ key: 'texture', label: '', icon: '', hint: '', value: 'wave' }])).toBe(true);
    expect(validateArtistConditions([{ key: 'texture', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateArtistConditions([{ key: 'glazeStyle', label: '', icon: '', hint: '', value: 'gradient' }])).toBe(true);
    expect(validateArtistConditions([{ key: 'glazeStyle', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    expect(validateArtistConditions([{ key: 'fired', label: '', icon: '', hint: '', value: 'galaxy' }])).toBe(true);
    expect(validateArtistConditions([{ key: 'fired', label: '', icon: '', hint: '', value: 'nope' }])).toBe(false);
    // 추천 이름은 레거시(v1) 그림에서도 그대로 동작한다
    const suggested = suggestArtistTitle(ARTIST_OK);
    expect(suggested).toContain('풍경화');
    expect(suggested).toMatch(/초록|하늘/);
    expect(usedArtistColors(ARTIST_OK)).toEqual(['green', 'sky', 'yellow']); // 획·번짐·스탬프에 쓴 색 (그린 순서)
    // 번짐(면적)이 가장 큰 색이 대표 색 — ARTIST_OK 는 하늘 번짐이 초록 선보다 넓다
    expect(dominantArtistColor(ARTIST_OK)).toBe('sky');
    expect(suggestArtistTitle(emptyArtistPayload('free', 'square'))).toBe('그림');
  });

  it('주문 완성·자유 창작으로 예술가 작품이 저장되고, 조건이 안 맞으면 저장되지 않는다 (지우개로 지운 그림도 불통과)', () => {
    let g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    const mission = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'artist', 4000);
    g = { ...g, missions: [mission] };
    // 4차 개편 첫 주문: 구름 스텐실 + 하늘빛 물감 + 나무 액자
    const goodV2 = completeArtistV2(mission.concreteConditions);
    expect(goodV2.medium).toBe('paint');
    expect(evaluateConditionsForJob('artist', mission.concreteConditions, goodV2).every((c) => c.met)).toBe(true);
    // 구름이 아닌 별 스텐실 + 붉은 물감 → conditions_not_met (스텐실·색 두 조건 미충족)
    const wrong = sanitizeArtistPayload({
      ...goodV2,
      stencils: (goodV2.stencils ?? []).map((st) => ({ ...st, shape: 'star' as const, a: 'red' as const, b: 'red' as const, mix: 0, filled: true })),
      surpriseId: undefined,
      surpriseTitle: undefined,
      surpriseLine: undefined,
    });
    const bad = applyMissionCompletion(g, { missionId: mission.id, work: { title: '별 그림', payload: wrong }, now: 5000 });
    expect(bad.result.ok).toBe(false);
    expect(bad.result.reason).toBe('conditions_not_met');
    expect(bad.result.checks.map((c) => c.met)).toEqual([false, false, true]);
    expect(bad.data.works).toHaveLength(0);
    // 물감을 채우지 않은 스텐실은 색 조건을 채우지 못한다
    const unfilled = sanitizeArtistPayload({ ...goodV2, stencils: (goodV2.stencils ?? []).map((st) => ({ ...st, filled: false })) });
    expect(evaluateConditionsForJob('artist', mission.concreteConditions, unfilled).some((c) => c.key === 'color:sky' && c.met)).toBe(false);
    // 레거시 v1 그림(marks)은 새 주문의 스텐실·색 조건을 충족하지 못한다
    expect(evaluateConditionsForJob('artist', mission.concreteConditions, ARTIST_OK).every((c) => c.met)).toBe(false);

    const ok = applyMissionCompletion(g, { missionId: mission.id, work: { title: '구름 위 하늘빛 풍경', payload: goodV2 }, now: 6000 });
    expect(ok.result.ok).toBe(true);
    expect(ok.result.coinsGained).toBe(FIRST_ARTIST_ORDER.reward.coins + 80); // 빈 마을 성장 응원 보너스
    expect(ok.result.workId).toBeTruthy();
    const saved = ok.data.works.find((w) => w.id === ok.result.workId)!;
    expect(saved.jobId).toBe('artist');
    expect(saved.type).toBe('artist');
    expect((saved.payload as unknown as ArtistWorkPayload).kind).toBe('artist');
    expect((saved.payload as unknown as ArtistWorkPayload).rev).toBe(2);
    expect((saved.payload as unknown as ArtistWorkPayload).stencils).toHaveLength(1);
    expect((saved.payload as unknown as ArtistWorkPayload).stencils![0]).toMatchObject({ shape: 'cloud', filled: true });
    expect((saved.payload as unknown as ArtistWorkPayload).frame).toBe('wood');
    expect(evaluateArtistOrder(mission.concreteConditions, saved.payload as unknown as ArtistWorkPayload).every((c) => c.met)).toBe(true);
    // 레거시 v1 그림도 자유 창작·저장·sanitize 는 그대로 동작한다
    // 첫 작품 추억 카드 + 첫 주문(풍경+초록) 이벤트까지
    expect(memoryBookOf(ok.data.village).some((e) => e.kind === 'first-work' && e.jobId === 'artist')).toBe(true);
    expect(checkInvariants(ok.data)).toEqual([]);

    // 자유 창작 — 작업대 회전·번짐·스탬프 모두 저장
    const free = applyFreeWork(ok.data, { ...ARTIST_OK, marks: [...ARTIST_OK.marks, { kind: 'bleed', color: 'pink', x: 0.2, y: 0.8, size: 0.15 }] }, '자유 그림', 7000);
    expect(free.result.ok).toBe(true);
    expect(free.data.works.filter((w) => w.jobId === 'artist')).toHaveLength(2);
    // sanitizeWorkPayload 가 artist 를 처리한다
    const san = sanitizeWorkPayload({ ...ARTIST_OK, marks: [{ kind: 'stroke', color: 'wat' as never, size: 99, pts: [[2, -1]] }] } as ArtistWorkPayload);
    expect(san.kind).toBe('artist');
    expect((san as ArtistWorkPayload).marks[0]).toMatchObject({ kind: 'stroke', color: 'pink', size: 0.13, pts: [[1, 0]] });
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 6단계 ③: 앨범 · 광장 전시 · 삭제 보호 · 이벤트 · 추억첩', () => {
  it('완성한 그림을 마을 광장에 전시하고, 앨범에서 지우면 광장·진열·이벤트 참조가 안전하게 정리된다', () => {
    let g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    const work = makeArtistWork(g, 'w-art-1', '초록 언덕 풍경화');
    g = { ...g, works: [work] };
    const on = togglePlazaDisplay(g, work.id, 5000);
    expect(on.ok).toBe(true);
    expect(on.on).toBe(true);
    expect(plazaDisplayIdsOf(on.data.village)).toEqual([work.id]);
    expect(plazaDisplayWorksOf(on.data).map((w) => w.title)).toEqual(['초록 언덕 풍경화']);
    // 광장은 최대 3개 — 4번째는 거절
    let full = on.data;
    for (let i = 2; i <= 4; i++) {
      full = { ...full, works: [...full.works, makeArtistWork(full, `w-art-${i}`, `그림 ${i}`)] };
      const r = togglePlazaDisplay(full, `w-art-${i}`, 5100 + i);
      if (i <= 3) expect(r.ok).toBe(true);
      else expect(r.reason).toBe('full');
      full = r.data;
    }
    // 가게 진열대에도 올린다
    const disp = { ...on.data, buildings: on.data.buildings.map((b) => ({ ...b, displayedWorkIds: [work.id] })) };
    expect(checkInvariants(disp)).toEqual([]);
    // 삭제 — 광장 전시에서 자동으로 내려가고 작품이 사라진다
    const del = deleteWork(disp, work.id, 6000);
    expect(del.works.some((w) => w.id === work.id)).toBe(false);
    expect(plazaDisplayIdsOf(del.village)).toEqual([]);
    expect(del.buildings[0].displayedWorkIds ?? []).toEqual([]);
    expect(checkInvariants(del)).toEqual([]);
  });

  it('추억첩 — 첫 그림 완성 카드는 작품 스타일 토큰(주제·물감 색·액자)을 담고, 원본을 지워도 남는다', () => {
    let g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    const res = applyFreeWork(g, ARTIST_OK, '초록 언덕 풍경화', 7000);
    expect(res.result.ok).toBe(true);
    g = res.data;
    const card = memoryBookOf(g.village).find((e) => e.kind === 'first-work' && e.jobId === 'artist')!;
    expect(card).toBeTruthy();
    expect(card.title).toContain('첫 예술가 작품');
    expect(card.title).toContain('초록 언덕 풍경화');
    expect(card.work).toMatchObject({ jobId: 'artist', look: 'landscape' });
    expect(card.work!.colors).toContain('green');
    expect(card.work!.colors).toContain('sky');
    expect(card.work!.note).toContain('나무 액자');
    expect(card.residents.map((r) => r.name)).toContain('그림이');
    // 토큰을 보기 좋은 색·이름으로 푼다
    const view = memoryWorkView(card.work!);
    expect(view.lookLabel).toBe('풍경화');
    expect(view.swatches).toContain(ARTIST_COLOR_BY_ID.green.hex);
    expect(workTokenOf({ jobId: 'artist' as WorkKind, title: '꽃 그림', payload: { kind: 'artist', topic: 'flower', ratio: 'square', marks: [], frame: 'gold', seal: null } })).toMatchObject({
      jobId: 'artist',
      look: 'flower',
      note: '금빛 액자',
    });
    // 원본을 지워도 카드는 그대로
    const before = memoryBookOf(g.village).length;
    const del = deleteWork(g, res.result.workId!, 8000);
    expect(del.works).toHaveLength(0);
    expect(memoryBookOf(del.village).length).toBe(before);
    expect(memoryBookOf(del.village).some((e) => e.kind === 'first-work' && e.work?.look === 'landscape')).toBe(true);
    expect(checkInvariants(del)).toEqual([]);
  });

  it('마을 소식 — 예술가 가게 하나만 있어도 그림 소식이 열리고, 그림을 그리면 단계가 채워진다', () => {
    let g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    g = ensureVillageEventsLegacy(g, 5000).data;
    const active = activeEventsOf(g);
    const main = active.find((e) => e.scope === 'main')!;
    expect(main).toBeTruthy();
    expect(main.steps[0].jobId).toBe('artist');
    expect(main.steps[0].acceptKind).toBe('artist');
    expect(['solo-guest-artist', 'solo-visit-artist']).toContain(main.templateId);
    expect(main.steps[0].instruction).toMatch(/그림/);
    // 라운드9: 부탁을 수락하면 진행되고, 그림을 그리면 '보고 대기' → 크루에게 보고해야 완료·기억
    g = acceptEventQuest(g, main.eventId, 5500).data;
    const saved = applyFreeWork(g, ARTIST_OK, '소식용 그림', 6000);
    const adv = advanceEventsForWork(saved.data, { id: saved.result.workId!, title: '소식용 그림', jobId: 'artist' }, 6100);
    const after = adv.data;
    const doneMain = eventsStateOf(after.village).events.find((e) => e.eventId === main.eventId)!;
    expect(doneMain.status).toBe('ready_to_report');
    expect(adv.readyEventId).toBe(main.eventId);
    expect(doneMain.steps[0].done).toBe(true);
    expect(doneMain.steps[0].workTitle).toBe('소식용 그림');
    const rep = reportEventQuest(after, main.eventId, 6200);
    expect(rep.ok).toBe(true);
    const doneData = rep.data;
    expect(eventsStateOf(doneData.village).events.find((e) => e.eventId === main.eventId)!.status).toBe('done');
    expect(memoryBookOf(doneData.village).some((e) => e.kind === 'event' && e.jobId === 'artist')).toBe(true);
    expect(checkInvariants(doneData)).toEqual([]);
  });

  it('단골 손님 취향(artist) — 그림을 좋아하는 손님 2명이 소개로 풀리고, 그림 소식·단골 도장·작품 기억이 이어진다', () => {
    expect(GUEST_POOL).toHaveLength(22);
    expect(STARTER_GUEST_IDS).toHaveLength(4);
    const artistGuests = GUEST_POOL.filter((g) => g.likesKind === 'artist');
    expect(artistGuests.map((g) => g.id)).toEqual(['g_allok', 'g_saekdong']);
    expect(guestDefOf('g_allok')?.introduces).toBe('g_saekdong');
    expect(artistGuests.every((g) => !g.starter)).toBe(true);

    let g = gameWithShops(['baker', 'artist']);
    // 깜짝 손님으로 알록이를 불러오면 취향대로 화실(artist) 소식이 된다
    const st = eventsStateOf(g.village);
    const state = { ...st, unlockedGuestIds: [...STARTER_GUEST_IDS, 'g_allok', 'g_saekdong'] };
    const ev = buildSurpriseEvent(g, state, 1, { guestId: 'g_allok' }, 6000)!;
    expect(ev.guestId).toBe('g_allok');
    expect(ev.scope).toBe('surprise');
    expect(ev.steps[0].jobId).toBe('artist');
    expect(ev.steps[0].acceptKind).toBe('artist');
    expect(ev.title).toContain('알록 화실');
    // 단골 도장 3회 → 작품 기억 + 희귀 가구 + 새 친구 소개
    let d = g;
    let last: ReturnType<typeof applyGuestStamp> | null = null;
    for (let i = 0; i < 3; i++) {
      last = applyGuestStamp(d, 'g_allok', { workTitle: '초록 언덕 풍경화', workKind: 'artist', workId: 'w-art-1' }, 6100 + i);
      d = last.data;
    }
    expect(last!.stamp.stamps).toBe(3);
    expect(last!.stamp.lastWorkKind).toBe('artist');
    expect(last!.stamp.lastWorkTitle).toBe('초록 언덕 풍경화');
    expect(last!.regularReached).toBe(true);
    expect(last!.rareItemId).toBeTruthy();
    expect(last!.newFriendId).toBe('g_saekdong');
    expect(checkInvariants(d)).toEqual([]);
  });

  it('개업 가게 수 맞춤 소식 — 빵집+화실 두 가게 합동 소식과 릴레이 소식에 예술가 단계가 포함된다', () => {
    const duo = addShop(addShop(freeVillage(), 'p1', 'baker', '콩이'), 'p6', 'artist', '그림이');
    const duoMain = buildMainEvent(duo, eventsStateOf(duo.village), 2, 5000)!;
    expect(duoMain.kind).toBe('duo');
    expect(duoMain.templateId).toBe('duo-baker-artist');
    expect(duoMain.steps.map((s) => s.jobId)).toEqual(['baker', 'artist']);
    expect(duoMain.steps[1].instruction).toContain('그림');

    // 가게 5곳이면 릴레이 4단계(빵집 → 꽃집 → 부티크 → 화실) + 광장 파티
    const all = gameWithShops(['baker', 'florist', 'fashion', 'artist', 'vet']);
    const relay = buildMainEvent(all, eventsStateOf(all.village), 1, 6000)!;
    expect(relay.kind).toBe('relay');
    expect(relay.steps.map((s) => s.jobId)).toEqual(['baker', 'florist', 'fashion', 'artist', null]);
    expect(relay.steps[3].instruction).toContain('그림');
    expect(relay.steps[3].acceptKind).toBe('artist');
    // 소식 이벤트에서 화실 단계를 진행할 수 있다
    const evActive = { ...relay, status: 'active' as const, step: 3 };
    const withEvent = { ...all, village: { ...all.village, villageEvents: { ...eventsStateOf(all.village), events: [evActive] } } };
    const work = makeArtistWork(withEvent, 'w-relay-art', '전시회 그림');
    const adv = advanceEventsForWork({ ...withEvent, works: [work] }, { id: work.id, title: work.title, jobId: 'artist' }, 7000);
    const cur = eventsStateOf(adv.data.village).events.find((e) => e.eventId === relay.eventId)!;
    expect(cur.step).toBe(4);
    expect(cur.steps[3].done).toBe(true);
    expect(currentStepOf(cur)?.jobId).toBeNull(); // 광장 파티가 기다린다
    expect(checkInvariants(adv.data)).toEqual([]);
  });

  it('백업 호환 — 예술가 작품이 든 백업 내보내기·검증·복원이 되고, 가벼운 백업은 그림을 줄여 담는다', () => {
    let g = addShop(freeVillage(), 'p6', 'artist', '그림이');
    const res = applyFreeWork(g, ARTIST_OK, '초록 언덕 풍경화', 7000);
    g = res.data;
    const backup = buildBackup(g, 8000);
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    expect(JSON.stringify(parsed.backup)).toContain('"kind":"artist"');
    // 백업 검증: artist 페이로드 모양 검사
    const broken = JSON.parse(JSON.stringify(backup));
    broken.data.works[0].payload.marks = 'nope';
    const badRes = validateBackupObject(broken);
    expect(badRes.ok).toBe(false);
    expect(badRes.errors.join(' ')).toContain('그림 작품 내용');
    // 다른 슬롯으로 복원 → ID 재발급·무결성 통과·작품 내용 보존
    const imported = importBackupToData(parsed.backup!, 2, 9000);
    expect(imported.works).toHaveLength(1);
    const w = imported.works[0];
    expect(w.jobId).toBe('artist');
    expect((w.payload as unknown as ArtistWorkPayload).topic).toBe('landscape');
    expect(checkInvariants(imported)).toEqual([]);
    // 가벼운 백업: 획 점 개수·마크 수를 줄인다
    const hugeMarks: ArtistMark[] = Array.from({ length: 90 }, (_, i) => ({
      kind: 'stroke' as const,
      color: 'green',
      size: 0.04,
      pts: Array.from({ length: 140 }, (_, k) => [k / 140, (i % 10) / 10] as [number, number]),
    }));
    const huge = { ...g, works: [{ ...g.works[0], payload: { ...ARTIST_OK, marks: hugeMarks } as unknown as Record<string, unknown> }] };
    const compact = buildCompactBackup(huge, 9500);
    const cp = compact.data.works[0].payload as unknown as ArtistWorkPayload;
    expect(cp.marks).toHaveLength(60);
    expect((cp.marks[0] as { pts: unknown[] }).pts).toHaveLength(48);
    expect(validateBackupObject(compact).ok).toBe(true);
    // 기존 4가게 세이브 백업도 그대로 복원
    const legacy = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1000);
    const legacyParsed = parseBackupText(JSON.stringify(buildBackup(legacy, 9600)));
    expect(legacyParsed.ok).toBe(true);
    const legacyImported = importBackupToData(legacyParsed.backup!, 3, 9700);
    expect(legacyImported.buildings).toHaveLength(4);
    expect(checkInvariants(legacyImported)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 6단계 ④: 스토어 흐름 — 가게 짓기 · 예술가 미니게임 진입 · 주문 완료 · 화면 복귀', () => {
  it('[이대로 바로 열기] 로 예술가 가게를 지으면 전담 크루(그림이)와 기본 배치가 함께 생긴다', async () => {
    const base = freeVillage();
    await storeWithSavedGame(base);
    useGame.getState().openBuildShop('p6');
    expect(useGame.getState().modal).toBe('build');
    expect(useGame.getState().buildPlotId).toBe('p6');
    const ok = await useGame.getState().buildShopWithPreset('artist', '알록 화실');
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    const d = st.data!;
    expect(d.buildings).toHaveLength(1);
    expect(d.buildings[0].jobId).toBe('artist');
    expect(d.buildings[0].plotId).toBe('p6');
    expect(d.buildings[0].customName).toBe('알록 화실');
    const crew = crewOfShop(d, 'artist')!;
    expect(crew.name).toBe('그림이');
    expect(crew.appearance.outfitStyle).toBe('overalls');
    expect(d.placements.filter((p) => p.buildingId === d.buildings[0].id)).toHaveLength(DEFAULT_ARTIST_LAYOUT.length);
    expect(memoryBookOf(d.village).some((e) => e.kind === 'shop' && e.jobId === 'artist')).toBe(true);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('예술가 주문을 열면 첫 주문(초록 언덕 풍경화)이 생기고, 주문 완성·자유 창작·다시 꾸미기·앨범 복귀가 동작한다', async () => {
    const base = addShop(freeVillage(), 'p6', 'artist', '그림이');
    await storeWithSavedGame(base);

    await useGame.getState().openBaker('order', null, 'artist');
    let st = useGame.getState();
    expect(st.screen).toBe('artist');
    expect(st.activeJobId).toBe('artist');
    expect(st.baker?.mode).toBe('order');
    const mission = st.data!.missions.find((m) => m.id === st.baker?.missionId)!;
    expect(mission.jobId).toBe('artist');
    expect(mission.templateId).toBe('artist-first');
    expect(mission.orderTitle).toBe('구름 위 하늘빛 풍경');

    const done = await useGame.getState().completeOrder('구름 위 하늘빛 풍경', completeArtistV2(mission.concreteConditions));
    expect(done.ok).toBe(true);
    expect(done.workId).toBeTruthy();
    st = useGame.getState();
    const savedWork = st.data!.works.find((w) => w.id === done.workId)!;
    expect(savedWork.jobId).toBe('artist');
    expect((savedWork.payload as unknown as ArtistWorkPayload).rev).toBe(2);
    expect(st.data!.jobProgress.find((p) => p.jobId === 'artist')!.xp).toBeGreaterThanOrEqual(FIRST_ARTIST_ORDER.reward.xp);
    expect(checkInvariants(st.data!)).toEqual([]);

    // 한 번 더 → 다음 주문(풀에서 순환)이 열린다
    await useGame.getState().openBaker('order', null, 'artist');
    const mission2 = useGame.getState().data!.missions.find((m) => m.id === useGame.getState().baker?.missionId)!;
    expect(mission2.templateId).toBe(ARTIST_ORDER_POOL[0].templateId);
    expect(mission2.jobId).toBe('artist');

    // 자유 창작 + 앨범 왕복(만들던 화면으로) + 복사해서 다시 꾸미기
    await useGame.getState().openBaker('free', null, 'artist');
    expect(useGame.getState().screen).toBe('artist');
    const freeRes = await useGame.getState().saveFreeCreation('자유 그림', { ...ARTIST_OK, topic: 'animal' });
    expect(freeRes.ok).toBe(true);
    useGame.getState().openAlbum();
    expect(useGame.getState().screen).toBe('album');
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe('artist');
    await useGame.getState().openBaker('free', freeRes.workId!, 'artist');
    expect(useGame.getState().baker).toMatchObject({ mode: 'free', seedWorkId: freeRes.workId });
    useGame.getState().leaveBaker();
    expect(useGame.getState().screen).toBe('interior');
    expect(useGame.getState().activeJobId).toBe('artist');
    expect(checkInvariants(useGame.getState().data!)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 6단계 ⑤: 화면 · 에셋 연결 확인', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
  const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

  it('예술가 화면·라우팅·주문 풀·앨범 필터·오늘의 마을·자동 새로고침 보호에 예술가가 연결돼 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("lazy(() => import('./screens/ArtistScreen'))");
    expect(app).toContain("effectiveScreen === 'artist'");
    const store = read('src/store/gameStore.ts');
    expect(store).toContain("| 'artist'");
    expect(store).toContain('artist: { first: FIRST_ARTIST_ORDER, pool: ARTIST_ORDER_POOL }');
    expect(store).toContain("['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']");
    const modals = read('src/components/Modals.tsx');
    expect(modals).toContain('GROWABLE_JOB_IDS.map');
    expect(modals).toContain('artist: { first: FIRST_ARTIST_ORDER, pool: ARTIST_ORDER_POOL }');
    const album = read('src/screens/AlbumScreen.tsx');
    expect(album).toContain('GROWABLE_JOB_IDS.map');
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain("artist: '그림 주문 받기'");
    expect(interior).toContain("artist: ['알록 화실'");
    const auto = read('src/pwa/autoUpdate.ts');
    expect(auto).toContain("'artist'");
    const works = read('src/render/works.ts');
    expect(works).toContain("k === 'artist'");
    expect(works).toContain('renderArtistCanvas');
    const screen = read('src/screens/ArtistScreen.tsx');
    // 4차 개편 — 스텐실 아트 & 물레·가마 반전 화면의 testid
    for (const tid of ['artist-canvas', 'artist-step-next', 'artist-step-next-2', 'artist-complete-btn', 'artist-quick-btn', 'artist-undo-btn', 'artist-back-btn', 'artist-album-btn', 'artist-tools', 'artist-summary', 'artist-tool-badge', 'artist-track-paint', 'artist-track-pottery', 'art-fill-all-btn', 'art-mode-fill', 'art-size-minus', 'art-size-plus', 'art-mix-minus', 'art-mix-plus', 'art-mix-name', 'art-fired-name', 'art-surprise-title', 'artist-pottery-canvas']) {
      expect(screen, tid).toContain(`data-testid="${tid}"`);
    }
    for (const prefix of ['artist-step-tab-', 'art-shape-', 'art-part-', 'art-texture-', 'art-pig-a-', 'art-pig-b-', 'art-frame-', 'art-seal-', 'art-form-', 'art-clay-', 'art-glaze-', 'art-glaze2-', 'art-glazestyle-', 'art-pattern-', 'art-fired-']) {
      expect(screen, prefix).toContain('data-testid={`' + prefix);
    }
    expect(screen).toContain("jobId=\"artist\"");
    expect(screen).toContain('stage-artist.jpg');
  });

  it('예술가 에셋 파일이 모두 있고, 건물 스프라이트·방 배경·가구·스탬프가 등록돼 있다', () => {
    for (const p of [
      'public/assets/img/shop-artist.png',
      'public/assets/img/stage-artist.jpg',
      'public/assets/room/room-artist.jpg',
      'public/assets/furniture/easel.png',
      'public/assets/furniture/paint_shelf.png',
      'public/assets/furniture/art_table.png',
      'public/assets/furniture/paint_cart.png',
      'public/assets/artist/stamp-star.png',
      'public/assets/artist/stamp-leaf.png',
      'public/assets/artist/stamp-sparkle.png',
    ]) {
      expect(exists(p), p).toBe(true);
    }
    const assets = read('src/assets.ts');
    for (const s of ['img/shop-artist.png', 'img/stage-artist.jpg', 'room/room-artist.jpg', "'easel', 'paint_shelf', 'art_table', 'paint_cart'", 'artist/stamp-']) {
      expect(assets, s).toContain(s);
    }
    expect(SHOP_SPRITES.artist.img).toBe('img/shop-artist.png');
    expect(SHOP_SPRITES.artist.defaultName).toBe('알록 화실');
    expect(SHOP_SPRITES.artist.signQuad).toHaveLength(4);
    // PNG 에셋은 투명 배경을 가진 RGBA 이고, 모서리는 완전히 투명하다 (누끼)
    for (const p of ['public/assets/img/shop-artist.png', 'public/assets/furniture/easel.png', 'public/assets/artist/stamp-star.png']) {
      const head = fs.readFileSync(path.resolve(ROOT, p)).subarray(0, 32);
      expect(String.fromCharCode(head[1], head[2], head[3]), p).toBe('PNG');
      // IHDR color type 6 = RGBA (바이트 25)
      expect(head[25], p).toBe(6);
    }
  });
});
