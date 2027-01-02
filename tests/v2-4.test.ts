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
  importBackupToData,
  validateBackupObject,
} from '../src/domain/logic';
import { JOB_BY_ID } from '../src/data/jobs';
import { PLOT_LAYOUT, PLAZA, PLAZA_WALK, PLAYER_HOME, TOTO_PATH, focusRectForPlots } from '../src/data/npc';
import { GROWTH_SCENERY, growthLevelOf } from '../src/domain/villageGrowth';
import { buildObstacles, isWaterAt, isWalkablePoint, routeBetween, segmentClear } from '../src/domain/villageTerrain';
import { bumpDayPhase } from '../src/domain/dayPhase';
import {
  HOME_ANCHOR,
  HOME_BLOCK,
  HOME_DEFAULT_LAYOUT,
  HOME_DIARY_KEEP,
  HOME_DOOR,
  HOME_FLOORS,
  HOME_FOOTPRINT,
  HOME_LINE_MAX,
  HOME_MAX_LINES,
  HOME_MIN_LINES,
  HOME_WALLPAPERS,
  HOME_WORK_SLOTS,
  defaultHomePlacements,
  homeFrameWorksOf,
} from '../src/data/home';
import {
  applyHomeThemeItem,
  cleanHomeForDeletedWork,
  homeDiariesOf,
  homeSignatureOf,
  homeStateOf,
  remapHomeWorkIds,
  toggleHomePin,
  toggleHomeWork,
  validateHome,
} from '../src/domain/home';
import { buildNightDiary,
  dayBaselineOf,
  endDayInHomeDomain,
  nightDiaryFactsOf,
  pushNightDiary,
} from '../src/domain/nightDiary';
import { dailyTalkFor } from '../src/domain/crewMemory';
import { lightingOf, lightingSignatureOf, lightingSpecFor, LIGHTING_TINT, SHOP_LIGHT_SPOTS } from '../src/data/lighting';
import { curedBubbleStateOf, CURED_BUBBLE_PERIOD, CURED_BUBBLE_SHOW, traceAnchorsOf } from '../src/domain/villageTraces';
import { emptyArtistPayload } from '../src/data/artist';
import { emptyFashionPayload } from '../src/data/fashion';
import { loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import type { GameData, JobId, ResidentAppearance, SlotId, Work, WorkKind } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1' };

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

function src(rel: string): string {
  return String(fs.readFileSync(path.resolve(process.cwd(), rel)));
}

function gameWithShops(jobs: JobId[], day = 1): GameData {
  let d = createFreeVillage(1, '우리 마을', '하늘이', APP, 1000);
  for (const job of jobs) {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, PLOTS[job], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + d.buildings.length);
    expect(res.ok, `${job} 가게 개업`).toBe(true);
    d = res.data;
  }
  return { ...d, village: { ...d.village, day } };
}

const BAKER_OK = {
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

function makeWork(data: GameData, id: string, kind: WorkKind, title: string, createdAt = 5000, updatedAt = createdAt): Work {
  const payload =
    kind === 'artist'
      ? (emptyArtistPayload() as unknown as Record<string, unknown>)
      : kind === 'fashion'
        ? (emptyFashionPayload('dress') as unknown as Record<string, unknown>)
        : (BAKER_OK as unknown as Record<string, unknown>);
  return { id, villageId: data.village.id, jobId: kind, type: 'free', title, payload, createdAt, updatedAt, version: 1 };
}

const overlaps = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) =>
  !(a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1);

// ══════════════════════════════════════════════════════════════
describe('v2.4 ①: 주인공의 집 — D1 A안 좌표 · 겹침 0 · 지형', () => {
  it('집 발자국(±128 · 위 213 · 아래 28)은 10개 부지 · 성장 풍경 4단계 · 시냇물 · 흔적 자리와 겹치지 않는다', () => {
    const homeBox = {
      x0: HOME_ANCHOR.x - HOME_FOOTPRINT.HALF_W,
      x1: HOME_ANCHOR.x + HOME_FOOTPRINT.HALF_W,
      y0: HOME_ANCHOR.y - HOME_FOOTPRINT.ROOF_TOP,
      y1: HOME_ANCHOR.y + HOME_FOOTPRINT.FOOT,
    };
    // 10개 부지의 가게 발자국(장애물 상자와 같은 여유 · 가게 그림 ±144/지붕 −282)
    for (const [pid, def] of Object.entries(PLOT_LAYOUT)) {
      const shopBox = { x0: def.x - 144, x1: def.x + 144, y0: def.y - 282, y1: def.y + 14 };
      expect(overlaps(homeBox, shopBox), `집 ↔ 부지 ${pid}`).toBe(false);
    }
    // 성장 풍경 4단계(분수·화단·노점·가로등·무대·배너) 밑판
    for (const g of GROWTH_SCENERY) {
      const gb = { x0: g.x - g.rx, x1: g.x + g.rx, y0: g.y - g.ry, y1: g.y + g.ry };
      expect(overlaps(homeBox, gb), `집 ↔ 성장 풍경 ${g.id}`).toBe(false);
    }
    // 시냇물·나무다리 위가 아니다 (집 모서리·발밑 9점)
    for (const fx of [0, -1, 1]) {
      for (const fy of [0, -1, 1]) {
        const wx = HOME_ANCHOR.x + fx * HOME_FOOTPRINT.HALF_W;
        const wy = HOME_ANCHOR.y + (fy < 0 ? -HOME_FOOTPRINT.ROOF_TOP : fy > 0 ? HOME_FOOTPRINT.FOOT : 0);
        expect(isWaterAt(wx, wy), `집 물 위 ${wx},${wy}`).toBe(false);
      }
    }
    // 광장 타원 밖 — 발밑 밑판(집이 실제로 서는 자리)이 광장 타원과 겹치지 않는다
    const basePts: Array<[number, number]> = [
      [HOME_ANCHOR.x, HOME_ANCHOR.y],
      [HOME_ANCHOR.x - HOME_FOOTPRINT.HALF_W, HOME_ANCHOR.y],
      [HOME_ANCHOR.x + HOME_FOOTPRINT.HALF_W, HOME_ANCHOR.y],
      [HOME_ANCHOR.x, HOME_ANCHOR.y - 20],
      [HOME_ANCHOR.x - HOME_FOOTPRINT.HALF_W, HOME_ANCHOR.y - 28],
      [HOME_ANCHOR.x + HOME_FOOTPRINT.HALF_W, HOME_ANCHOR.y - 28],
    ];
    for (const [px, py] of basePts) {
      const e = ((px - PLAZA.cx) / PLAZA.rx) ** 2 + ((py - PLAZA.cy) / PLAZA.ry) ** 2;
      expect(e, `집 ↔ 광장 타원 (${px},${py})`).toBeGreaterThan(1);
    }
    // 토토 돌길·미나 산책·주인공 시작점·광장 전시 자리와 떨어져 있다
    const distSeg = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    };
    let totoClear = Infinity;
    for (let i = 0; i < TOTO_PATH.length - 1; i++) {
      totoClear = Math.min(totoClear, distSeg(HOME_ANCHOR.x, HOME_ANCHOR.y - 100, TOTO_PATH[i][0], TOTO_PATH[i][1], TOTO_PATH[i + 1][0], TOTO_PATH[i + 1][1]));
    }
    expect(totoClear).toBeGreaterThan(200);
    expect(Math.hypot(HOME_ANCHOR.x - PLAZA_WALK.cx, HOME_ANCHOR.y - PLAZA_WALK.cy)).toBeGreaterThan(400);
    expect(Math.hypot(HOME_ANCHOR.x - PLAYER_HOME.x, HOME_ANCHOR.y - PLAYER_HOME.y)).toBeGreaterThan(400);
    for (const [sx, sy] of [[1022, 910], [1078, 900], [966, 912]] as Array<[number, number]>) {
      expect(Math.hypot(HOME_ANCHOR.x - sx, HOME_ANCHOR.y - sy)).toBeGreaterThan(400);
    }
    // 10개 직업 흔적 자리와도 겹치지 않는다 (패션=입고 다님·별지기=하늘 제외)
    const d = gameWithShops(ALL_JOBS);
    const rich: GameData = { ...d, village: { ...d.village, growthLevel: 4 } };
    for (const kind of ['baker', 'florist', 'vet', 'farmer', 'artist', 'composer', 'teacher', 'hotelier'] as WorkKind[]) {
      for (const a of traceAnchorsOf(rich, kind)) {
        const ab = { x0: a.x - a.rx, x1: a.x + a.rx, y0: a.y - a.ry, y1: a.y + a.ry };
        expect(overlaps(homeBox, ab), `집 ↔ 흔적 ${kind}`).toBe(false);
      }
    }
  });

  it('집 장애물이 걷기 지형에 들어가고, 문 앞(HOME_DOOR)은 걸을 수 있는 잔디이며 광장·음악실로 길이 있다', () => {
    const d = gameWithShops(ALL_JOBS);
    const rich: GameData = { ...d, village: { ...d.village, growthLevel: 4 } };
    const obstacles = buildObstacles(rich.buildings, growthLevelOf(rich));
    const homeObs = obstacles.filter((o) => o.kind === 'home');
    expect(homeObs).toHaveLength(1);
    expect(homeObs[0]).toMatchObject({
      x0: HOME_ANCHOR.x - HOME_BLOCK.halfW,
      x1: HOME_ANCHOR.x + HOME_BLOCK.halfW,
      y0: HOME_ANCHOR.y - HOME_BLOCK.top,
      y1: HOME_ANCHOR.y + HOME_BLOCK.foot,
    });
    // 문 앞은 집 상자 밖 · 물 밖 · 걸을 수 있는 땅
    expect(HOME_DOOR.y).toBeGreaterThan(HOME_ANCHOR.y + HOME_BLOCK.foot);
    expect(isWalkablePoint(HOME_DOOR.x, HOME_DOOR.y, obstacles)).toBe(true);
    expect(isWalkablePoint(HOME_DOOR.x - 30, HOME_DOOR.y + 12, obstacles)).toBe(true);
    expect(isWalkablePoint(HOME_DOOR.x + 30, HOME_DOOR.y + 12, obstacles)).toBe(true);
    // 집 한가운데는 장애물이라 걸을 수 없다
    expect(isWalkablePoint(HOME_ANCHOR.x, HOME_ANCHOR.y - 60, obstacles)).toBe(false);
    // 문 앞 → 광장(주인공 시작점) 길 · 문 앞 → 음악실(p7) 문 앞 길 · 다른 부지와도 이어진다
    const p7 = PLOT_LAYOUT[d.buildings.find((b) => b.jobId === 'composer')!.plotId];
    const p7Door = { x: p7.x, y: p7.y + 42 };
    const toPlaza = routeBetween(HOME_DOOR, PLAYER_HOME, obstacles);
    const toP7 = routeBetween(HOME_DOOR, p7Door, obstacles);
    expect(toPlaza).not.toBeNull();
    expect(toP7).not.toBeNull();
    expect(segmentClear(HOME_DOOR, { x: HOME_DOOR.x, y: HOME_DOOR.y + 24 }, obstacles)).toBe(true);
    // 기본 줌인(focusRectForPlots)에 집이 들어온다
    const rect = focusRectForPlots(['p1', 'p2', 'p3', 'p4']);
    expect(HOME_ANCHOR.x).toBeGreaterThanOrEqual(rect.cx - rect.w / 2);
    expect(HOME_ANCHOR.x).toBeLessThanOrEqual(rect.cx + rect.w / 2);
    expect(HOME_ANCHOR.y).toBeLessThanOrEqual(rect.cy + rect.h / 2);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.4 ②: HomeState — 기본값(구 세이브 호환) · 벽 액자 · 테마 · 작품 삭제 정리', () => {
  it('저장된 집이 없어도 기본값(크림 벽지·나무 바닥·기본 배치 9개)으로 읽히고, 읽기만으로는 원본을 바꾸지 않는다', () => {
    const base = gameWithShops(['artist']);
    expect(base.village.home).toBeUndefined();
    const home = homeStateOf(base.village);
    expect(home.wallpaper).toBe('wp_cream');
    expect(home.floor).toBe('fl_wood');
    expect(home.placements).toHaveLength(HOME_DEFAULT_LAYOUT.length);
    expect(home.placements.every((p) => p.buildingId === 'home' && p.villageId === base.village.id)).toBe(true);
    expect(home.placements.some((p) => p.surfaceId === 'wall')).toBe(true);
    expect(home.placements.some((p) => p.itemId === 'rug_flower')).toBe(true);
    expect(home.placements.some((p) => p.itemId === 'plant_monstera')).toBe(true); // 화분
    expect(home.placements.some((p) => p.itemId === 'window_round')).toBe(true); // 창문
    expect(home.placements.some((p) => p.itemId === 'chair_pink')).toBe(true); // 책상 앞 의자
    // 침대·책상은 가구 목록에 없어 집 그림이 직접 그린다(render/home.ts)
    const homeRender = src('src/render/home.ts');
    expect(homeRender).toContain('export function renderHomeBedCanvas');
    expect(homeRender).toContain('export function renderHomeDeskCanvas');
    expect(homeRender).toContain('export function renderHomeExteriorCanvas');
    expect(src('src/screens/HomeScreen.tsx')).toContain('data-testid="home-desk"');
    expect(home.diaries).toEqual([]);
    expect((base.village as { home?: unknown }).home).toBeUndefined(); // 읽기만으로는 만들지 않는다
    expect(checkInvariants(base)).toEqual([]);
    // 기본 배치 아이템은 모두 카탈로그에 있고 해금돼 있다 (상점 해금 아이템은 기본 배치에 넣지 않는다)
    for (const seed of HOME_DEFAULT_LAYOUT) {
      expect(base.itemUnlocks.some((u) => u.itemId === seed.itemId), seed.itemId).toBe(true);
    }
    expect(defaultHomePlacements('v-x').every((p) => p.buildingId === 'home')).toBe(true);
  });

  it('벽 액자(최대 4장): 작품을 걸고 내리고, 5장째는 거절한다 · 고른 것이 없으면 화가 대표 그림이 자동으로 걸린다', () => {
    let d = gameWithShops(['artist', 'baker']);
    const works = [
      makeWork(d, 'w-art-1', 'artist', '봄꽃 정원', 1000),
      makeWork(d, 'w-art-2', 'artist', '노을 언덕', 2000, 9000),
      makeWork(d, 'w-b-1', 'baker', '딸기 케이크', 3000),
      makeWork(d, 'w-b-2', 'baker', '초코 케이크', 4000),
      makeWork(d, 'w-b-3', 'baker', '바나나 케이크', 5000),
    ];
    d = { ...d, works };
    // 고른 작품이 없으면 → 예술가 최신 작품(updatedAt 최신 = 노을 언덕)이 화가 대표 그림으로 자동
    const auto = homeFrameWorksOf(d);
    expect(auto).toHaveLength(1);
    expect(auto[0]).toMatchObject({ workId: 'w-art-2', title: '노을 언덕', jobId: 'artist', auto: true });
    // 작품이 하나도 없으면 액자는 비어 있다
    const empty = { ...d, works: [] };
    expect(homeFrameWorksOf(empty)).toEqual([]);
    // 4장까지 걸 수 있고 5장째는 거절
    for (const [i, wid] of ['w-art-2', 'w-b-1', 'w-b-2', 'w-b-3'].entries()) {
      const r = toggleHomeWork(d, wid, 10_000 + i);
      expect(r.ok, wid).toBe(true);
      expect(r.on).toBe(true);
      d = r.data;
    }
    expect(d.village.home?.displayWorkIds).toEqual(['w-art-2', 'w-b-1', 'w-b-2', 'w-b-3']);
    const fifth = toggleHomeWork(d, 'w-art-1', 11_000);
    expect(fifth.ok).toBe(false);
    expect(fifth.reason).toBe('full');
    expect(fifth.data).toBe(d);
    // 이미 고른 작품을 다시 누르면 내려간다
    const off = toggleHomeWork(d, 'w-b-1', 12_000);
    expect(off.on).toBe(false);
    expect(off.data.village.home?.displayWorkIds).toEqual(['w-art-2', 'w-b-2', 'w-b-3']);
    // 없는 작품은 거절
    expect(toggleHomeWork(d, 'w-nope').ok).toBe(false);
    expect(checkInvariants(off.data)).toEqual([]);
    // 모두 내리면 자동(화가 대표 그림)으로 돌아간다
    let cleared = off.data;
    for (const wid of ['w-art-2', 'w-b-2', 'w-b-3']) cleared = toggleHomeWork(cleared, wid).data;
    expect(cleared.village.home?.displayWorkIds).toEqual([]);
    expect(homeFrameWorksOf(cleared)[0]).toMatchObject({ workId: 'w-art-2', auto: true });
    // 고른 작품이 4장이면 자동 그림은 끼어들지 않는다
    expect(homeFrameWorksOf(d).every((f) => f.auto === false)).toBe(true);
    expect(homeFrameWorksOf(d).length).toBe(HOME_WORK_SLOTS);
  });

  it('벽지·바닥은 열린 wp_*/fl_* 만 바꿀 수 있고, 잠긴 테마·다른 아이템은 거절한다', () => {
    const base = gameWithShops(['baker']);
    const ok = applyHomeThemeItem(base, 'wp_mint', 5000);
    expect(ok.ok).toBe(true);
    expect(homeStateOf(ok.data.village).wallpaper).toBe('wp_mint');
    const okFloor = applyHomeThemeItem(ok.data, 'fl_checker', 5100);
    expect(okFloor.ok).toBe(true);
    expect(homeStateOf(okFloor.data.village).floor).toBe('fl_checker');
    // 상점 해금 테마(wp_sky·fl_pink)는 아직 잠겨 있다
    expect(applyHomeThemeItem(okFloor.data, 'wp_sky').reason).toBe('locked');
    expect(applyHomeThemeItem(okFloor.data, 'fl_pink').reason).toBe('locked');
    // 집에서 쓰지 않는 아이템(가구·설비)은 거절
    expect(applyHomeThemeItem(okFloor.data, 'table_long').ok).toBe(false);
    expect(Object.keys(LIGHTING_TINT)).toHaveLength(3);
    expect(HOME_WALLPAPERS).toEqual(['wp_cream', 'wp_mint', 'wp_peach', 'wp_sky']);
    expect(HOME_FLOORS).toEqual(['fl_wood', 'fl_checker', 'fl_pink', 'fl_mint']);
  });

  it('추억 게시판 핀(최대 4장): 추억 카드를 핀하고 빼고, 없는 카드는 거절한다', () => {
    let d = gameWithShops(['baker']);
    const mem = (i: number) => ({ id: `mem-${i}`, kind: 'event' as const, title: `추억 ${i}`, createdAt: 1000 + i, day: 1, jobId: 'baker' as JobId, summary: '한 줄', residents: [] });
    d = { ...d, village: { ...d.village, memoryBook: [mem(1), mem(2), mem(3), mem(4), mem(5)] } };
    for (let i = 1; i <= 4; i++) {
      const r = toggleHomePin(d, `mem-${i}`, 5000 + i);
      expect(r.ok).toBe(true);
      expect(r.on).toBe(true);
      d = r.data;
    }
    expect(d.village.home?.pinMemoryIds).toEqual(['mem-1', 'mem-2', 'mem-3', 'mem-4']);
    const full = toggleHomePin(d, 'mem-5');
    expect(full.ok).toBe(false);
    expect(full.reason).toBe('full');
    const off = toggleHomePin(d, 'mem-2');
    expect(off.on).toBe(false);
    expect(off.data.village.home?.pinMemoryIds).toEqual(['mem-1', 'mem-3', 'mem-4']);
    expect(toggleHomePin(d, 'mem-ghost').ok).toBe(false);
    expect(checkInvariants(off.data)).toEqual([]);
  });

  it('작품을 지우면 집 벽 액자·배치의 참조가 비고, 홈 서명이 바뀐다', () => {
    let d = gameWithShops(['artist', 'baker']);
    d = { ...d, works: [makeWork(d, 'w-art-1', 'artist', '봄꽃 정원', 1000), makeWork(d, 'w-b-1', 'baker', '딸기 케이크', 2000)] };
    d = toggleHomeWork(d, 'w-art-1', 3000).data;
    d = toggleHomeWork(d, 'w-b-1', 3100).data;
    const sig1 = homeSignatureOf(d);
    const after = deleteWork(d, 'w-art-1', 4000);
    expect(after.village.home?.displayWorkIds).toEqual(['w-b-1']);
    expect(checkInvariants(after)).toEqual([]);
    expect(homeSignatureOf(after)).not.toBe(sig1);
    // cleanHomeForDeletedWork 는 참조가 없으면 같은 객체를 돌려준다
    const h = homeStateOf(after.village);
    expect(cleanHomeForDeletedWork(h, 'w-none')).toBe(h);
  });

  it('예전 백업(home 없음) 내보내기·가져오기 왕복이 그대로 되고, 새 백업은 집 정보를 보존·재매핑한다', () => {
    // ① 옛 백업(집 없음) → 검증 통과 · 가져오기 → 읽을 때 기본 집
    const base = gameWithShops(['artist', 'baker']);
    const oldBackup = buildBackup(base, 6000);
    expect(oldBackup.data.village.home).toBeUndefined();
    expect(validateBackupObject(oldBackup, { targetSlotId: 2 }).errors).toEqual([]);    const importedOld = importBackupToData(oldBackup, 2, 6100);
    expect(importedOld.village.home).toBeUndefined();
    expect(homeStateOf(importedOld.village).placements.length).toBeGreaterThan(0);
    expect(checkInvariants(importedOld)).toEqual([]);

    // ② 집 정보가 있는 백업 → 검증 · 왕복 후 벽 액자는 새 작품 ID로, 일기·테마·배치는 그대로
    let d = { ...base, works: [makeWork(base, 'w-art-1', 'artist', '봄꽃 정원', 1000), makeWork(base, 'w-b-1', 'baker', '딸기 케이크', 2000)] };
    d = applyHomeThemeItem(d, 'wp_mint', 3000).data;
    d = toggleHomeWork(d, 'w-art-1', 3100).data;
    d = toggleHomeWork(d, 'w-b-1', 3200).data;
    const diary = buildNightDiary({ ...d, village: { ...d.village, home: { ...homeStateOf(d.village), dayStartedAt: 900 } } }, 5000);
    d = { ...d, village: { ...d.village, home: pushNightDiary(homeStateOf(d.village), diary) } };
    expect(d.village.home?.diaries?.length).toBe(1);
    const backup = buildBackup(d, 7000);
    expect(backup.data.village.home?.displayWorkIds).toEqual(['w-art-1', 'w-b-1']);
    // 백업은 깊은 복사 — 원본을 바꿔도 백업이 변하지 않는다
    (backup.data.village.home?.diaries as Array<{ lines: string[] }>)[0].lines.push('x');
    expect(d.village.home?.diaries?.[0].lines ?? []).not.toContain('x');
    expect(validateBackupObject(backup, { targetSlotId: 3 }).errors).toEqual([]);    const imported = importBackupToData(backup, 3, 7100);
    expect(imported.village.home).toBeDefined();
    expect(imported.village.home?.wallpaper).toBe('wp_mint');
    expect(imported.village.home?.diaries?.length).toBe(1);
    expect(imported.village.home?.placements.length).toBe(HOME_DEFAULT_LAYOUT.length);
    // 벽 액자는 새 작품 ID로 재매핑되고, 그 IDs 는 실제 작품을 가리킨다
    const ids = imported.village.home?.displayWorkIds ?? [];
    expect(ids).toHaveLength(2);
    const newWorkIds = imported.works.map((w) => w.id);
    for (const id of ids) expect(newWorkIds).toContain(id);
    expect(imported.village.home?.displayWorkIds).not.toEqual(['w-art-1', 'w-b-1']);
    expect(checkInvariants(imported)).toEqual([]);
    // 타깃 슬롯의 집 배치는 buildingId 'home' · villageId 새 마을 id
    expect(imported.village.home?.placements.every((p) => p.buildingId === 'home' && p.villageId === imported.village.id)).toBe(true);
    // remapHomeWorkIds: 없는 작품은 조용히 버린다
    const remapped = remapHomeWorkIds({ ...homeStateOf(d.village), displayWorkIds: ['gone', 'w-art-1'] }, new Map([['w-art-1', 'new-1']]), 'v-new');
    expect(remapped?.displayWorkIds).toEqual(['new-1']);
  });

  it('검증(validateHome): 잘못된 집 정보는 오류 문구로 막는다', () => {
    expect(validateHome(undefined)).toBeNull();
    expect(validateHome(null)).toContain('집');
    expect(validateHome({ wallpaper: 'wp_pink' })).toContain('벽지');
    expect(validateHome({ floor: 'fl_lava' })).toContain('바닥');
    expect(validateHome({ placements: 'nope' })).toContain('배치');
    expect(validateHome({ placements: [{ placementId: '', x: 0, y: 0 }] })).toContain('배치');
    expect(validateHome({ placements: [{ placementId: 'p1', itemId: 'nope', x: 0, y: 0 }] })).toContain('배치');
    expect(validateHome({ placements: [{ placementId: 'p1', itemId: 'table_long', x: 1.5, y: 0 }] })).toContain('배치');
    expect(validateHome({ displayWorkIds: Array.from({ length: 9 }, (_, i) => `w${i}`) })).toContain('액자');
    expect(validateHome({ pinMemoryIds: Array.from({ length: 9 }, (_, i) => `m${i}`) })).toContain('게시판');
    expect(validateHome({ diaries: [{ id: 'd1', day: 1, lines: 'nope', createdAt: 1 }] })).toContain('일기');
    expect(validateHome({ diaries: [{ id: 'd1', day: 1, lines: ['a'], createdAt: 'x' }] })).toContain('일기');
    expect(validateHome({ lastNightDay: 'yesterday' })).toContain('기록');
    expect(validateHome(homeStateOf(gameWithShops(['baker']).village))).toBeNull();
    // 백업 검증: 없는 추억 카드·작품을 가리키는 집 정보는 오류
    const base = gameWithShops(['artist']);
    const badWork = { ...base, village: { ...base.village, home: { ...homeStateOf(base.village), displayWorkIds: ['w-ghost'] } } };
    expect(validateBackupObject(buildBackup(badWork, 100), { targetSlotId: 2 }).errors.join(' ')).toContain('벽 액자');
    const badPin = { ...base, village: { ...base.village, home: { ...homeStateOf(base.village), pinMemoryIds: ['mem-ghost'] } } };
    expect(validateBackupObject(buildBackup(badPin, 100), { targetSlotId: 2 }).errors.join(' ')).toContain('추억');
    // 불변식: 하루 일기 최신 14장까지만 남긴다
    const many = { ...base, village: { ...base.village, home: { ...homeStateOf(base.village), diaries: Array.from({ length: 18 }, (_, i) => ({ id: `diary-d${i + 1}`, day: i + 1, lines: ['오늘의 마을', '내일도 천천히'], createdAt: 1000 + i })) } } };
    expect(homeDiariesOf(many.village)).toHaveLength(HOME_DIARY_KEEP);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.4 ③: 하루 마무리하기 · 밤 일기 — 사실 기반 2~3줄 · 저장 · 다음 날 아침', () => {
  function dayData(jobs: JobId[] = ['artist', 'baker']): GameData {
    const base = gameWithShops(jobs);
    const home = { ...homeStateOf(base.village), dayStartedAt: 10_000 };
    return { ...base, village: { ...base.village, home } };
  }

  it('오늘 만든 작품이 있으면 그 제목으로 1줄이 쓰이고, 2~3줄 · 각 48자 이내다', () => {
    let d = dayData();
    d = { ...d, works: [makeWork(d, 'w-art-1', 'artist', '봄꽃 정원', 11_000), makeWork(d, 'w-b-1', 'baker', '딸기 케이크', 12_000)] };
    const e = buildNightDiary(d, 20_000);
    expect(e.id).toBe('diary-d1');
    expect(e.day).toBe(1);
    expect(e.lines.length).toBeGreaterThanOrEqual(HOME_MIN_LINES);
    expect(e.lines.length).toBeLessThanOrEqual(HOME_MAX_LINES);
    for (const l of e.lines) expect(l.length).toBeLessThanOrEqual(HOME_LINE_MAX);
    expect(e.lines[0]).toContain('딸기 케이크'); // 가장 최근 작품
    expect(e.lines[0]).toContain('작품 2개');
    expect(e.workToken?.title).toBe('딸기 케이크');
    expect(e.workToken?.jobId).toBe('baker');
    // 작품이 1개면 “오늘 「…」을 만들었어요.”
    d = { ...d, works: [makeWork(d, 'w-b-1', 'baker', '딸기 케이크', 12_000)] };
    const one = buildNightDiary(d, 20_000);
    expect(one.lines[0]).toMatch(/^오늘 「딸기 케이크」를 (만들었어요|정성껏 만들었어요|완성했어요)\.$/);
    expect(one.workToken?.title).toBe('딸기 케이크');
  });

  it('오늘 아무것도 만들지 않았으면 지어내지 않고 “둘러보았어요” 계열 문장을 쓴다', () => {
    const d = dayData();
    const e = buildNightDiary(d, 20_000);
    expect(e.lines).toHaveLength(3);
    expect(e.workToken).toBeNull();
    expect(['오늘은 마을을 천천히 둘러보았어요.', '오늘은 마음 편히 마을을 산책했어요.', '오늘은 좋아하는 길을 천천히 걸었어요.']).toContain(e.lines[0]);
    expect(e.lines.join(' ')).not.toContain('만들었어요');
    // 어제(기준선 이전) 작품은 오늘로 세지 않는다
    const yesterdayWork = { ...d, works: [makeWork(d, 'w-old', 'baker', '어제 케이크', 9_000)] };
    const e2 = buildNightDiary(yesterdayWork, 20_000);
    expect(e2.workToken).toBeNull();
    expect(e2.lines[0]).not.toContain('어제 케이크');
    // 기준선이 없는 옛 세이브(집 기록 없음 · 2일차)는 작품을 오늘로 세지 않는다
    const legacy = { ...gameWithShops(['baker'], 2), works: [makeWork(gameWithShops(['baker'], 2), 'w-x', 'baker', '옛날 케이크', 5_000)] };
    expect(dayBaselineOf(legacy)).toBeNull();
    expect(buildNightDiary(legacy, 20_000).workToken).toBeNull();
    // 1일차 새 마을은 village.createdAt 이 기준선
    const fresh = gameWithShops(['baker'], 1);
    expect(dayBaselineOf(fresh)).toBe(fresh.village.createdAt);
  });

  it('오늘 마무리한 이야기·새 추억·이어 가는 이야기·연작이 각 줄의 사실이 된다', () => {
    let d = dayData(['baker', 'florist']);
    const story = {
      id: 'ls-s1-1',
      templateId: 'story-cake-flower',
      title: '케이크 옆의 꽃 한 다발',
      stage: 'done' as const,
      prologue: { kind: 'work-made' as const, speakerJobId: 'florist' as JobId, line: '꽃집 친구가 이야기를 꺼냈어요.', day: 1, seen: true },
      motive: null,
      steps: [],
      step: 0,
      afterglow: { reactLine: '꽃집 친구가 웃었어요.', worldLine: '광장이 환해졌어요.', memoryLine: '케이크와 꽃이 나란히 놓인 작은 잔치였어요.', done: true, doneDay: 1 },
      reward: { coins: 0, xp: 0 },
      createdAt: 11_500,
      updatedAt: 12_500,
      day: 1,
    };
    d = {
      ...d,
      village: {
        ...d.village,
        lifeStories: { stories: [story], series: [] },
        memoryBook: [
          { id: 'mem-1', kind: 'event', title: '작은 잔치', createdAt: 12_600, day: 1, jobId: 'florist', summary: '케이크와 꽃이 나란히 놓였어요', residents: [] },
        ],
      },
    };
    const e = buildNightDiary(d, 20_000);
    expect(e.lines[0]).toContain('케이크 옆의 꽃 한 다발');
    expect(e.lines[0]).toContain('마무리했어요');
    expect(e.lines[1]).toContain('작은 잔치'); // 오늘 새 추억 카드
    // 이어 가는 이야기(active)가 있으면 3줄이 그 이야기를 기다린다
    const active = { ...story, stage: 'active' as const, afterglow: { ...story.afterglow, done: false, doneDay: undefined } };
    const d2 = { ...d, village: { ...d.village, lifeStories: { stories: [active], series: [] } } };
    const e2 = buildNightDiary(d2, 20_000);
    expect(e2.lines[2]).toContain('케이크 옆의 꽃 한 다발');
    expect(e2.lines[2]).toContain('이어질 거예요');
    // 연작이 진행 중이면 다음 편 일차를 기다린다
    const series = {
      id: 'ser-1',
      templateId: 'series-min',
      title: '별빛 음악회',
      totalEpisodes: 4,
      startedDay: 1,
      episodeDays: [1, 2, 3, 4],
      episodes: [{ ep: 1, day: 1, line: '첫 편', seen: true, playerJoined: false }],
      episode: 1,
      finaleDay: 4,
      status: 'running' as const,
    };
    const d3 = { ...d, village: { ...d.village, lifeStories: { stories: [], series: [series] } } };
    const e3 = buildNightDiary(d3, 20_000);
    expect(e3.lines[2]).toContain('별빛 음악회');
    expect(e3.lines[2]).toContain('2일차');
    // 오늘 날짜가 아닌 옛 추억 카드는 오늘 일로 세지 않는다
    const oldMem = { ...d, village: { ...d.village, memoryBook: [{ ...d.village.memoryBook![0], day: 3 }], lifeStories: { stories: [], series: [] } } };
    expect(buildNightDiary(oldMem, 20_000).lines[1]).not.toContain('작은 잔치');
  });

  it('날(day) 시드로 문장이 달라지고, 같은 날에는 결정적으로 같다', () => {
    const base = dayData();
    const lines = new Set<string>();
    for (let day = 1; day <= 9; day++) {
      const d = { ...base, village: { ...base.village, day } };
      const a = buildNightDiary(d, 20_000);
      const b = buildNightDiary(d, 20_000);
      expect(a.lines).toEqual(b.lines);
      lines.add(a.lines[0]);
    }
    expect(lines.size).toBeGreaterThan(1);
  });

  it('endDayInHomeDomain: 일기를 집에 넣고 다음 날 아침으로 — day+1 · dayActions 0 · dayPhase morning · 최신 14장', () => {
    let d = dayData();
    d = { ...d, works: [makeWork(d, 'w-b-1', 'baker', '딸기 케이크', 12_000)], village: { ...d.village, day: 2, dayActions: 4, dayPhase: 'evening', home: { ...homeStateOf(d.village), dayStartedAt: 11_000, lastNightDay: 1, lastNightAt: 11_000 } } };
    const res = endDayInHomeDomain(d, 30_000);
    expect(res.diary.day).toBe(2);
    expect(res.diary.lines[0]).toContain('딸기 케이크');
    expect(res.data.village.day).toBe(3);
    expect(res.data.village.dayActions).toBe(0);
    expect(res.data.village.dayPhase).toBe('morning');
    const home = res.data.village.home!;
    expect(home.lastNightDay).toBe(2);
    expect(home.lastNightAt).toBe(30_000);
    expect(home.dayStartedAt).toBe(30_000);
    expect(home.diaries?.map((x) => x.day)).toContain(2);
    expect(home.diaries?.[home.diaries.length - 1].id).toBe('diary-d2');
    expect(checkInvariants(res.data)).toEqual([]);
    // 새 날의 기준선은 30_000 — 어제 만든 작품은 내일 일기로 넘어가지 않는다
    expect(dayBaselineOf(res.data)).toBe(30_000);
    const nextNight = buildNightDiary(res.data, 40_000);
    expect(nextNight.workToken).toBeNull();
    expect(nextNight.lines[0]).not.toContain('딸기 케이크');
    // 같은 날 일기를 두 번 넣어도 한 장(새것으로 교체)
    const twice = pushNightDiary(home, { ...res.diary, lines: ['새 문장'], createdAt: 31_000 });
    expect(twice.diaries?.filter((x) => x.day === 2)).toHaveLength(1);
    // 14장을 넘으면 오래된 일기부터 흘러나간다
    let many = homeStateOf(d.village);
    for (let i = 1; i <= 20; i++) many = pushNightDiary(many, { id: `diary-d${i}`, day: i, lines: ['가나다', '라마바'], createdAt: 1000 + i });
    expect(many.diaries).toHaveLength(HOME_DIARY_KEEP);
    expect(many.diaries![0].day).toBe(20 - HOME_DIARY_KEEP + 1);
    // 다음 날 아침 손님·연작 자동 진행 훅이 그대로 불린다 (v2.2 골격 유지: 오류 없이 결과를 돌려준다)
    expect(res).toHaveProperty('morningStory');
    expect(res).toHaveProperty('openedSeries');
    // facts: 오늘 만든 주문(completedAt 기준선 이후)도 1줄 사실이다
    const withMission = {
      ...d,
      missions: [
        {
          id: 'm-1',
          villageId: d.village.id,
          type: 'normal' as const,
          jobId: 'baker' as JobId,
          templateId: 'tpl',
          concreteConditions: [],
          progress: 1,
          status: 'completed' as const,
          reward: { coins: 10, xp: 5 },
          day: 2,
          completedAt: 12_500,
          orderTitle: '딸기 케이크 주문',
          orderIcon: 'cake',
          fromName: '꽃님이',
        },
      ],
    };
    const mf = nightDiaryFactsOf(withMission, 30_000);
    expect(mf.missionsDoneToday).toHaveLength(1);
    expect(buildNightDiary({ ...withMission, works: [] }, 30_000).lines[1]).toContain('꽃님이');
  });

  it('하루 마무리를 시작하면 활동 4회 미만이어도 저녁으로 친다(forceEvening) — store 흐름', async () => {
    // 소스 확인: TodayModal 의 버튼은 ‘집으로 가서 하루 마무리하기’이고 nextDay 를 직접 부르지 않는다
    const modals = src('src/components/Modals.tsx');
    expect(modals).toContain('집으로 가서 하루 마무리하기');
    expect(modals).toContain('enterHome()');
    expect(modals).toContain('data-testid="next-day-btn"');
    expect(modals).not.toContain('await nextDay()');
    // VillageScreen 메뉴에 내 집
    expect(src('src/screens/VillageScreen.tsx')).toContain('data-testid="village-menu-home"');
    expect(src('src/screens/VillageScreen.tsx')).toContain('onEnterHome');
    // App: home 화면
    expect(src('src/App.tsx')).toContain("import HomeScreen from './screens/HomeScreen'");
    expect(src('src/App.tsx')).toContain("effectiveScreen === 'home'");
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.4 ④: 3단 조명 파라미터 — 아침(기본) · 오후(황금빛+긴 그림자) · 저녁(남보라+불빛+별자리)', () => {
  const shops10 = ALL_JOBS.map((jobId, i) => ({ jobId, plotId: Object.values(PLOTS)[i] }));

  it('아침: 맑고 상쾌한 옅은 틴트만, 불빛·긴 그림자·별자리 없음', () => {
    const spec = lightingSpecFor('morning', { growthLevel: 4, shops: shops10 });
    expect(spec.tint).toEqual(LIGHTING_TINT.morning);
    expect(spec.tint!.alpha).toBeLessThanOrEqual(0.06);
    expect(spec.longShadows).toEqual([]);
    expect(spec.glows).toEqual([]);
    expect(spec.constellation).toBe(false);
    expect(spec.constellationBlend).toBe('plain');
    expect(spec.transitionMs).toBeGreaterThan(0);
    expect(spec.still).toBe(false);
  });

  it('오후: 따뜻한 황금빛 틴트 + 가게·집마다 긴 그림자(오른쪽 아래) · 불빛은 없음', () => {
    const spec = lightingSpecFor('afternoon', { growthLevel: 4, shops: shops10 });
    expect(spec.tint).toEqual(LIGHTING_TINT.afternoon);
    expect(spec.tint!.alpha).toBeGreaterThan(LIGHTING_TINT.morning!.alpha);
    expect(spec.tint!.color).toBe(0xffc272);
    expect(spec.longShadows.length).toBe(shops10.length + 1); // 가게 10 + 집 1
    for (const s of spec.longShadows) {
      // 그림자는 빛(왼쪽 위)의 반대쪽 — 발밑에서 오른쪽으로 치우쳐 있다
      expect(s.ry).toBeLessThan(s.rx);
    }
    expect(spec.glows).toEqual([]);
    expect(spec.constellation).toBe(false);
  });

  it('저녁: 남보라 틴트 + 가로등 3 · 가게 창문 10 · 집 창문 1 · 무대 1 불빛 + 별자리(soft 블렌딩)', () => {
    const base = gameWithShops(ALL_JOBS);
    const rich: GameData = { ...base, village: { ...base.village, dayActions: 4, dayPhase: 'evening', growthLevel: 4 } };
    const spec = lightingOf(rich);
    expect(spec.phase).toBe('evening');
    expect(spec.tint).toEqual(LIGHTING_TINT.evening);
    expect(spec.tint!.color).toBe(0x2a2f6b);
    expect(spec.tint!.alpha).toBeGreaterThanOrEqual(0.25);
    expect(spec.constellation).toBe(true);
    expect(spec.constellationBlend).toBe('soft');
    const kinds = spec.glows.map((g) => g.kind);
    expect(kinds.filter((k) => k === 'lamp')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'window')).toHaveLength(10);
    expect(kinds.filter((k) => k === 'home')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'stage')).toHaveLength(1);
    expect(spec.glows.length).toBeLessThanOrEqual(16); // 성능 예산(불빛 ≤ ~15)
    // 가로등은 성장 3단계 이상에서만, 불빛은 가로등 기둥 위 + 바닥 빛무리
    for (const g of spec.glows.filter((x) => x.kind === 'lamp')) {
      expect(g.groundY).toBeGreaterThan(g.y);
      expect(g.groundRx).toBeGreaterThan(40);
    }
    // 집 창문 불빛은 성장 단계와 무관하게 저녁이면 켜진다
    const low = lightingSpecFor('evening', { growthLevel: 1, shops: [] });
    expect(low.glows.filter((g) => g.kind === 'home')).toHaveLength(1);
    expect(low.glows.some((g) => g.kind === 'lamp')).toBe(false);
    expect(low.glows.some((g) => g.kind === 'window')).toBe(false);
    expect(low.glows.some((g) => g.kind === 'stage')).toBe(false);
    // 가게 창문 불빛 자리 — 모든 가게 직업에 상대 좌표가 있다
    for (const job of ALL_JOBS) expect(SHOP_LIGHT_SPOTS[job], job).toBeTruthy();
    // 집 불빛은 HOME_ANCHOR 기준 집 그림 안(지붕 아래·발밑 위)
    const homeGlow = spec.glows.find((g) => g.kind === 'home')!;
    expect(homeGlow.x).toBeGreaterThan(HOME_ANCHOR.x - HOME_FOOTPRINT.HALF_W);
    expect(homeGlow.x).toBeLessThan(HOME_ANCHOR.x + HOME_FOOTPRINT.HALF_W);
    expect(homeGlow.y).toBeLessThan(HOME_ANCHOR.y);
    expect(homeGlow.y).toBeGreaterThan(HOME_ANCHOR.y - HOME_FOOTPRINT.ROOF_TOP);
    // 저녁에는 긴 그림자가 없다
    expect(spec.longShadows).toEqual([]);
  });

  it('dayPhase 상태(활동 2회 오후·4회 저녁)를 그대로 읽고, reducedMotion 이면 트윈 없이 정적이다', () => {
    let d = gameWithShops(ALL_JOBS);
    expect(lightingOf(d).phase).toBe('morning');
    d = bumpDayPhase(d, 1000);
    d = bumpDayPhase(d, 1100);
    expect(lightingOf(d).phase).toBe('afternoon');
    expect(lightingOf(d).longShadows.length).toBeGreaterThan(0);
    d = bumpDayPhase(d, 1200);
    d = bumpDayPhase(d, 1300);
    expect(lightingOf(d).phase).toBe('evening');
    expect(lightingOf(d).glows.length).toBeGreaterThan(0);
    expect(lightingOf(d).constellationBlend).toBe('soft');
    // 서명: 시간대가 바뀌면 달라진다
    expect(lightingSignatureOf(gameWithShops(ALL_JOBS))).not.toBe(lightingSignatureOf(d));
    // reducedMotion — 트윈 0 · 정적
    const still = { ...d, settings: { ...d.settings, reducedMotion: true } };
    const spec = lightingOf(still);
    expect(spec.still).toBe(true);
    expect(spec.transitionMs).toBe(0);
    // 저녁이 아니면 별자리는 뜨지 않는다
    expect(still.village.dayPhase).toBe('evening');
    const morningStill = { ...rimDay(), settings: { ...still.settings } };
    expect(lightingOf(morningStill).constellation).toBe(false);
    function rimDay(): GameData {
      return gameWithShops(ALL_JOBS);
    }
  });

  it('VillageScene 이 3단 조명 레이어(틴트·발광·긴 그림자)를 그리고, 별자리를 저녁 soft 로 렌더한다', () => {
    const scene = src('src/pixi/VillageScene.tsx');
    expect(scene).toContain("makeLayer('light-tint')");
    expect(scene).toContain("makeLayer('light-glow')");
    expect(scene).toContain("makeLayer('light-shadows')");
    expect(scene).toContain('glowTileCanvas()');// 공용 불빛 텍스처 + tint
    expect(scene).toContain('renderLongShadowSprite');
    expect(scene).toContain('halo.tint = gl.color');
    expect(scene).toContain('halo.width = gl.r * 2.6');
    expect(scene).toContain('rebuildLighting');
    expect(scene).toContain('lightingSyncRef');
    // HUD·간판·이름표·말풍선 레이어가 조명 레이어보다 위에 올라간다
    const addIdx = scene.indexOf('world.addChild(plotLabelLayer, signLayer, signLabelLayer, eventBadgeLayer, actorTagLayer, bubbleLayer);');
    const lightIdx = scene.indexOf("world.addChild(tintLayer, glowLayer);");
    expect(lightIdx).toBeGreaterThan(0);
    expect(addIdx).toBeGreaterThan(lightIdx);
    // 별자리 — 저녁에는 테두리·유리판 없는 soft 로 그린다
    expect(scene).toContain('renderConstellationSkyTrace(sg.payload, sg.edges, { soft: softSky })');
    const traces = src('src/render/villageTraces.ts');
    expect(traces).toContain('opts?: { soft?: boolean }');
    expect(traces).toContain('if (soft) {');
    // 집 외관 스프라이트도 깊이 레이어에 그려진다
    expect(scene).toContain('renderHomeExteriorCanvas()');
    expect(scene).toContain("hSp.label = 'home'");
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.4 ⑤: v2.3 소소한 다듬기 — DailyTalkCard 괄호 여백 보정 · 완치 동물 말풍선 비겹침', () => {
  it('DailyTalkCard 가 기억 대사와 본문에 KoText 를 써서 「…」 뒤 여백을 좁힌다', () => {
    const card = src('src/components/DailyTalkCard.tsx');
    expect(card).toContain("import { AvatarImg, KoText } from './common'");
    expect(card).toContain('<KoText text={talk.memory} />');
    expect(card).toContain('<KoText text={l} />');
    // 실제 일상 대화 문장에 「…」 뒤 조사가 붙는 경우가 있다 — KoText 가 닫는 괄호에만 여백을 준다
    const d = gameWithShops(['baker']);
    const talk = dailyTalkFor(d, 'baker', 0);
    expect(talk.lines.length).toBeGreaterThan(0);
  });

  it('curedBubbleStateOf: 완치 동물이 2마리 이상이어도 한 번에 한 마리만 “다 나았어요!”를 띄운다', () => {
    // 두 마리 — 어떤 시각에도 보이는 말풍선은 최대 1개
    let visualMax = 0;
    const seen = new Set<number>();
    for (let t = 0; t < CURED_BUBBLE_PERIOD * 4; t += 0.25) {
      const st = curedBubbleStateOf(2, t, false);
      if (st.visible) {
        seen.add(st.active);
        visualMax = Math.max(visualMax, 1);
      }
      expect(st.active === 0 || st.active === 1).toBe(true);
    }
    expect(visualMax).toBe(1);
    expect([...seen].sort()).toEqual([0, 1]); // 두 마리 모두 자기 차례가 있다
    // 한 주기 안에서 보이는 시간과 쉬는 시간이 나뉜다
    expect(CURED_BUBBLE_SHOW).toBeLessThan(CURED_BUBBLE_PERIOD);
    expect(curedBubbleStateOf(2, 0, false).visible).toBe(true);
    expect(curedBubbleStateOf(2, CURED_BUBBLE_SHOW + 0.5, false).visible).toBe(false);
    expect(curedBubbleStateOf(2, CURED_BUBBLE_PERIOD + 0.1, false).active).toBe(1);
    // 네 마리도 한 번에 하나
    for (let t = 0; t < CURED_BUBBLE_PERIOD * 6; t += 0.5) {
      const st = curedBubbleStateOf(4, t, false);
      expect(st.active).toBeGreaterThanOrEqual(0);
      expect(st.active).toBeLessThan(4);
    }
    // reducedMotion(still) — 깜빡이지 않고 첫 동물만 계속 보인다
    expect(curedBubbleStateOf(2, 123, true)).toEqual({ active: 0, visible: true });
    expect(curedBubbleStateOf(1, 50, false)).toEqual({ active: 0, visible: true });
    expect(curedBubbleStateOf(0, 0, false)).toEqual({ active: -1, visible: false });
    // VillageScene 이 이 규칙으로 말풍선을 한 마리씩 보여 준다
    const scene = src('src/pixi/VillageScene.tsx');
    expect(scene).toContain('curedBubbleStateOf(curedBubbles.length, t, calm)');
    expect(scene).toContain('b.sp.visible = i === cb.active && cb.visible;');
    expect(scene).toContain('curedBubbles?: Array<{ animal: string; visible: boolean;');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v2.4 ⑥: 화면 산출물 — 집 화면 · 밤 일기 · 수첩', () => {
  it('HomeScreen 에 침대·하루 마무리 버튼·벽 액자(화가 대표 그림)·일기 보관함이 있다', () => {
    const home = src('src/screens/HomeScreen.tsx');
    expect(home).toContain('data-testid="home-screen"');
    expect(home).toContain('data-testid="home-bed-btn"');
    expect(home).toContain('data-testid="home-end-day-btn"');
    expect(home).toContain('data-testid="home-frames"');
    expect(home).toContain('화가 대표 그림');
    expect(home).toContain('homeFrameWorksOf');
    expect(home).toContain('NightDiaryModal');
    expect(home).toContain('DiaryArchive');
    expect(home).toContain('data-testid="home-night-fade"');
    expect(home).toContain('homeBedDataUrl');
    // 침대·버튼 모두 하루 마무리(startHomeNight)로 이어진다
    expect(home).toContain('const onEndDay = () => {');
    expect(home).toContain('startHomeNight();');
  });

  it('NightDiaryModal — N일차 밤 일기 · 잘 자요 버튼 · 일기 보관함(DiaryArchive)', () => {
    const modal = src('src/components/NightDiaryModal.tsx');
    expect(modal).toContain('testId="night-diary-modal"');
    expect(modal).toContain('data-testid="night-diary-card"');
    expect(modal).toContain('data-testid={`night-diary-line-${i}`}');
    expect(modal).toContain('data-testid="night-diary-sleep"');
    expect(modal).toContain('잘 자요, 내일 만나요');
    expect(modal).toContain('endDayInHome()');
    expect(modal).toContain('data-testid="diary-archive"');
    expect(modal).toContain('{d.day}일차 밤');
    expect(modal).toContain('<KoText text={line} />');
  });

  it('수첩 ‘이야기’ 탭에 지난 밤 일기 섹션이 있다', () => {
    const nb = src('src/components/NotebookModal.tsx');
    expect(nb).toContain("import { DiaryArchive } from './NightDiaryModal'");
    expect(nb).toContain('homeDiariesOf(data.village)');
    expect(nb).toContain('data-testid="notebook-diary-section"');
    expect(nb).toContain('지난 밤 일기');
  });

  it('집 화면 스타일(크림·갈색·딥 그린)과 밤 일기 카드 스타일이 있다', () => {
    const css = src('src/styles.css');
    expect(css).toContain('.home-screen');
    expect(css).toContain('.home-room');
    expect(css).toContain('.home-bed');
    expect(css).toContain('.night-diary-card');
    expect(css).toContain('.diary-archive-card');
    expect(css).toContain('.home-night-fade');
    expect(css).toContain('@keyframes homeNightIn');
    expect(css).toContain('.home-room[data-phase=\'evening\'] .home-lamp-glow');
    expect(css).toContain('.home-room[data-phase=\'evening\']::after');
  });

  it('package.json version 3.0 (v3.0에서 두 자리 버전만 올라간다)', () => {
    const pkg = JSON.parse(src('package.json')) as { version: string };
    expect(pkg.version).toBe('3.0');
  });
});

// ══════════════════════════════════════════════════════════════
// store 흐름 — 집으로 들어가 → 하루 마무리 시작 → 일기 → 다음 날 아침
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
    homeNight: null,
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
  for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
  await saveGame(db, data, { expectedRevision: 0 });
  resetStoreState();
  const ok = await useGame.getState().continueGame(data.slot.slotId);
  expect(ok).toBe(true);
}

afterEach(() => {
  resetStoreState();
});

describe('v2.4 ⑦: store 하루 마무리 흐름', () => {
  it('enterHome → startHomeNight(저녁으로) → homeNight 일기 → endDayInHome → 다음 날 아침 마을', async () => {
    const base0 = gameWithShops(['baker', 'artist']);
    await storeWithSavedGame(base0);
    const st = useGame.getState();
    st.enterHome();
    expect(useGame.getState().screen).toBe('home');
    expect(useGame.getState().data?.village.home).toBeDefined(); // 집에 처음 들어오면 기본 집을 세이브에 남긴다
    expect(useGame.getState().data?.village.home?.placements.length).toBe(HOME_DEFAULT_LAYOUT.length);

    // 오늘 만든 작품 하나(기준선 이후)를 넣고 하루 마무리 시작 — 활동 0회(아침)여도 저녁으로 친다
    const cur = useGame.getState().data!;
    const startedAt = cur.village.home!.dayStartedAt ?? cur.village.updatedAt;
    const withWork: GameData = {
      ...cur,
      works: [...cur.works, makeWork(cur, 'w-today', 'baker', '딸기 케이크', startedAt + 10)],
      village: { ...cur.village, home: { ...cur.village.home!, dayStartedAt: startedAt } },
    };
    await useGame.getState()._saveNow(withWork);
    await useGame.getState().startHomeNight();
    const s1 = useGame.getState();
    expect(s1.data?.village.dayPhase).toBe('evening');
    expect(s1.homeNight).not.toBeNull();
    expect(s1.homeNight?.day).toBe(useGame.getState().data!.village.day);
    expect(s1.homeNight!.lines.length).toBeGreaterThanOrEqual(2);
    expect(s1.homeNight!.lines.length).toBeLessThanOrEqual(3);

    const dayBefore = s1.data!.village.day;
    await useGame.getState().endDayInHome();
    const s2 = useGame.getState();
    expect(s2.screen).toBe('village');
    expect(s2.homeNight).toBeNull();
    expect(s2.data?.village.day).toBe(dayBefore + 1);
    expect(s2.data?.village.dayActions).toBe(0);
    expect(s2.data?.village.dayPhase).toBe('morning');
    const home = s2.data!.village.home!;
    expect(home.lastNightDay).toBe(dayBefore);
    expect(home.diaries?.some((d) => d.day === dayBefore)).toBe(true);
    expect(home.diaries![home.diaries!.length - 1].lines.join(' ')).toContain('딸기 케이크');
    expect(checkInvariants(s2.data!)).toEqual([]);
    // 저장소에도 다음 날 아침이 남는다
    const saved = await loadGame(getDb(), s2.data!.slot.slotId);
    expect(saved?.village.day).toBe(dayBefore + 1);
    expect(saved?.village.home?.diaries?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('cancelHomeNight — 일기를 남기지 않고 집에 머문다(저녁 조명 유지) · 집 벽 액자·테마 store 동작', async () => {
    const base = gameWithShops(['baker', 'artist']);
    await storeWithSavedGame(base);
    useGame.getState().enterHome();
    useGame.getState().startHomeNight();
    expect(useGame.getState().homeNight).not.toBeNull();
    useGame.getState().cancelHomeNight();
    expect(useGame.getState().homeNight).toBeNull();
    expect(useGame.getState().screen).toBe('home');
    expect(useGame.getState().data?.village.dayPhase).toBe('evening');
    expect(useGame.getState().data?.village.home?.diaries ?? []).toEqual([]);
    expect(useGame.getState().data?.village.day).toBe(1);

    const cur = useGame.getState().data!;
    await useGame.getState()._saveNow({ ...cur, works: [...cur.works, makeWork(cur, 'w-art-1', 'artist', '봄꽃 정원', Date.now())] });
    const r = await useGame.getState().toggleHomeWork('w-art-1');
    expect(r.ok).toBe(true);
    expect(r.on).toBe(true);
    expect(useGame.getState().data?.village.home?.displayWorkIds).toEqual(['w-art-1']);
    const th = await useGame.getState().applyHomeTheme('wp_mint');
    expect(th).toBe(true);
    expect(homeStateOf(useGame.getState().data!.village).wallpaper).toBe('wp_mint');
    // 잠긴 테마는 거절
    expect(await useGame.getState().applyHomeTheme('wp_sky')).toBe(false);
    // 집에서 나오기
    useGame.getState().leaveHome();
    expect(useGame.getState().screen).toBe('village');
  });

  it('nextDay() 단독 호출 호환 — 하루가 넘어가고 집이 있으면 새 날 시작 시각이 기록된다', async () => {
    const base = gameWithShops(['baker']);
    await storeWithSavedGame(base);
    useGame.getState().enterHome();
    useGame.getState().leaveHome();
    expect(useGame.getState().data?.village.home).toBeDefined();
    const before = useGame.getState().data!.village.day;
    const t0 = Date.now();
    await useGame.getState().nextDay();
    const after = useGame.getState().data!;
    expect(after.village.day).toBe(before + 1);
    expect(after.village.dayPhase).toBe('morning');
    expect(after.village.dayActions).toBe(0);
    expect(after.village.home?.dayStartedAt ?? 0).toBeGreaterThanOrEqual(t0);
    expect(checkInvariants(after)).toEqual([]);
  });
});
