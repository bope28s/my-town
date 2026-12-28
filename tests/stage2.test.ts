import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyFreeWork,
  applyMissionCompletion,
  buildBackup,
  checkInvariants,
  createInitialGame,
  displayWorkInCase,
  evaluateConditionsForJob,
  giftWorkToResident,
  importBackupToData,
  makeJobMissionFromTemplate,
  migrateGameData,
  parseBackupText,
  renameShop,
  resetLayout,
  sanitizeWorkPayload,
  validateConditionsForJob,
} from '../src/domain/logic';
import type {
  FashionWorkPayload,
  FloristWorkPayload,
  ResidentAppearance,
  VetWorkPayload,
} from '../src/domain/types';
import {
  FIRST_FLORIST_ORDER,
  FLORIST_ORDER_POOL,
  WATER_SWEET_MAX,
  WATER_SWEET_MIN,
  buildFloristPayload,
  evaluateFloristOrder,
  validateFloristConditions,
  waterLevelFromMeter,
} from '../src/data/florist';
import { FIRST_VET_ORDER, VET_ORDER_POOL, evaluateVetOrder, validateVetConditions } from '../src/data/vet';
import { FIRST_FASHION_ORDER, FASHION_ORDER_POOL, buildFashionPayload, evaluateFashionOrder, fashionMixedHex, mixDyeHex, sanitizeFashionPayload, validateFashionConditions } from '../src/data/fashion';
import { ITEM_CATALOG, DEFAULT_ITEM_IDS, defaultLayoutFor } from '../src/data/catalog';
import { jobGrowthGoal } from '../src/data/growth';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

// 3차 개편(v2) 꽃꽂이 — 첫 주문(높은 꽃병 · 버터빛 튤립 2송이)을 만족하는 조합
const FLORIST_OK: FloristWorkPayload = buildFloristPayload({
  vessel: 'vase',
  vesselColor: 'cream',
  stems: [
    { flower: 'tulip', tint: 'butter', slot: 1, bloom: 3 },
    { flower: 'rose', tint: 'pink', slot: 2, bloom: 3 },
    { flower: 'tulip', tint: 'butter', slot: 3, bloom: 3 },
  ],
  leaves: [{ kind: 'green', slot: 0 }],
  care: { water: 50, sun: 50, nutrient: 45 },
  trimmedLeaves: 2,
  ribbon: 'lavender',
  card: 'heart',
});

const VET_OK: VetWorkPayload = {
  kind: 'vet',
  animal: 'dog',
  clues: ['tired', 'tummy', 'throat'],
  formula: { ingredients: ['ginseng', 'ginger', 'bellflower'], main: 'ginseng', grind: 2, heat: 'mid' },
  remedyName: '활력 충전 인삼 시럽',
  form: 'syrup',
  formColor: '#E2B45F',
  matched: true,
  reactionId: 'great-syrup',
  reactionTitle: '한 모금 반짝!',
  reactionLine: '강아지 콩이가 시럽을 홀짝! 눈이 반짝반짝 별빛으로 빛나요!',
  card: 'heart',
};

// 3차 개편(v2) 부티크 — 첫 주문(분홍빛 면 원피스)을 만족하는 조합
const FASHION_OK: FashionWorkPayload = buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 55 }, 'solid', []);
// 예전 자유 드로잉 페이로드(옛 저장 호환 확인용)
const LEGACY_FASHION: FashionWorkPayload = {
  kind: 'fashion',
  base: 'tee',
  strokes: [{ color: 'blue', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] }],
  patterns: [],
  decos: [],
};

function baseGame() {
  return createInitialGame(1, '초록빛 마을', 'baker', '하늘이', APP, 1_700_000_000_000);
}

describe('2단계: 처음부터 4개 직업 개방과 기본 방', () => {
  it('마을 생성 시 4개 건물·성장 정보·기본 배치가 모두 만들어진다', () => {
    const g = baseGame();
    expect(g.village.unlockedJobs).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(g.buildings.map((b) => b.jobId)).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(g.buildings.map((b) => b.plotId)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(g.jobProgress).toHaveLength(4);
    expect(checkInvariants(g)).toEqual([]);
    for (const b of g.buildings) {
      const pls = g.placements.filter((p) => p.buildingId === b.id);
      expect(pls.length, b.jobId).toBe(defaultLayoutFor(b.jobId).length);
      expect(pls.length).toBeGreaterThanOrEqual(11);
    }
    expect(g.buildings.find((b) => b.jobId === 'florist')?.interiorLayout).toMatchObject({ wallpaper: 'wp_mint', floor: 'fl_wood' });
    expect(g.buildings.find((b) => b.jobId === 'vet')?.interiorLayout).toMatchObject({ wallpaper: 'wp_sky', floor: 'fl_checker' });
    expect(g.buildings.find((b) => b.jobId === 'fashion')?.interiorLayout).toMatchObject({ wallpaper: 'wp_peach', floor: 'fl_pink' });
  });

  it('처음 고른 직업이 제빵사가 아니어도 4개 가게가 모두 열리고 선택한 가게 이름이 적용된다', () => {
    const g = createInitialGame(2, '꽃잎 마을', 'florist', '루루', APP, 1_700_000_000_000, '나의 꽃집');
    expect(g.residents.find((r) => !r.isGuide)?.jobId).toBe('florist');
    expect(g.buildings).toHaveLength(4);
    expect(g.buildings.find((b) => b.jobId === 'florist')?.customName).toBe('나의 꽃집');
    expect(g.buildings.find((b) => b.jobId === 'baker')?.customName).toBe('달콤 베이커리');
    expect(g.village.unlockedJobs).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('새 전용 가구 12종이 카탈로그와 기본 해금에 들어 있다', () => {
    const ids = ['florist_table', 'flower_display', 'watering_can', 'blossom_stand', 'exam_table', 'medicine_shelf', 'pet_bed', 'cat_tree', 'sewing_table', 'outfit_display', 'mannequin', 'wall_mirror'];
    for (const id of ids) {
      expect(ITEM_CATALOG.some((i) => i.id === id), id).toBe(true);
    }
    const g = baseGame();
    for (const id of ['florist_table', 'flower_display', 'exam_table', 'medicine_shelf', 'pet_bed', 'sewing_table', 'outfit_display', 'wall_mirror']) {
      expect(DEFAULT_ITEM_IDS).toContain(id);
      expect(g.itemUnlocks.some((u) => u.itemId === id), id).toBe(true);
    }
    // 기본 방 배치(각 가게 인테리어)에 미리 놓인 상점 가구 4종 — 카탈로그의 상점 가격은 그대로 두되
    // 라운드4부터 기본 제공으로 처음부터 열려 있다 (다른 상점 가구는 여전히 잠겨 있다)
    for (const id of ['watering_can', 'blossom_stand', 'cat_tree', 'mannequin']) {
      expect(DEFAULT_ITEM_IDS).not.toContain(id);
      expect(g.itemUnlocks.some((u) => u.itemId === id), id).toBe(true);
    }
    for (const id of ['balloon', 'teddy', 'sofa', 'stool', 'star_lamp', 'cake_model']) {
      expect(g.itemUnlocks.some((u) => u.itemId === id), id).toBe(false);
    }
  });
});

describe('2단계: 플로리스트(엔진 B) 주문·성장·작품', () => {
  it('꽃다발 주문을 완성하면 플로리스트 코인·XP와 작품이 기록된다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 2_000);
    const withM = { ...g, missions: [...g.missions, m] };
    const { data, result } = applyMissionCompletion(withM, { missionId: m.id, work: { title: '라벤더 장미', payload: FLORIST_OK }, now: 2_100 });
    expect(result.ok).toBe(true);
    expect(result.coinsGained).toBe(35);
    expect(result.xpGained).toBe(20);
    expect(data.village.coins).toBe(185);
    expect(data.jobProgress.find((p) => p.jobId === 'florist')?.xp).toBe(20);
    expect(data.jobProgress.find((p) => p.jobId === 'baker')?.xp).toBe(0);
    expect(data.works[0].jobId).toBe('florist');
    expect(data.works[0].type).toBe('florist');
    const fp = data.works[0].payload as unknown as FloristWorkPayload;
    expect(fp.rev).toBe(2);
    expect(fp.vessel).toBe('vase');
    expect(fp.flower).toBe('tulip');
    expect(fp.stems).toHaveLength(3);
    expect(fp.stems?.[0].bloom).toBe(3);
    expect(checkInvariants(data)).toEqual([]);
  });

  it('조건이 빠진 꽃다발은 완료되지 않는다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 2_000);
    const withM = { ...g, missions: [...g.missions, m] };
    const bad: FloristWorkPayload = buildFloristPayload({
      vessel: 'vase',
      vesselColor: 'cream',
      stems: [{ flower: 'rose', tint: 'pink', slot: 2, bloom: 3 }],
      leaves: [],
      care: { water: 50, sun: 50, nutrient: 70 },
      trimmedLeaves: 2,
      ribbon: 'pink',
      card: 'heart',
    });
    const { result } = applyMissionCompletion(withM, { missionId: m.id, work: { title: '장미', payload: bad } });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('conditions_not_met');
    expect(result.checks.find((c) => c.key === 'flower:tulip')?.met).toBe(false);
    expect(result.checks.find((c) => c.key === 'vessel')?.met).toBe(true);
  });

  it('물주기 게이지 구간과 주문 풀·조건 검증이 올바르다', () => {
    expect(waterLevelFromMeter(WATER_SWEET_MIN - 0.01)).toBe('thirsty');
    expect(waterLevelFromMeter((WATER_SWEET_MIN + WATER_SWEET_MAX) / 2)).toBe('perfect');
    expect(waterLevelFromMeter(WATER_SWEET_MAX + 0.01)).toBe('over');
    expect(FLORIST_ORDER_POOL).toHaveLength(8);
    expect(validateFloristConditions(FIRST_FLORIST_ORDER.conditions)).toBe(true);
    for (const o of FLORIST_ORDER_POOL) expect(validateFloristConditions(o.conditions), o.templateId).toBe(true);
    expect(validateFloristConditions([{ key: 'flower', label: 'x', icon: '', value: 'tulip2', hint: '' }])).toBe(false);
    expect(validateFloristConditions([{ key: 'tint', label: 'x', icon: '', value: 'pink', hint: '' }])).toBe(false);
    expect(validateFloristConditions([{ key: 'bogus', label: 'x', icon: '', value: 'a', hint: '' }])).toBe(false);
    const checks = evaluateFloristOrder(FIRST_FLORIST_ORDER.conditions, FLORIST_OK);
    expect(checks.every((c) => c.met)).toBe(true);
  });

  it('꽃집 진열대 전시와 주민 선물이 플로리스트 성장에 반영된다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 2_000);
    const done = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '장미', payload: FLORIST_OK }, now: 2_100 }).data;
    const wid = done.works[0].id;
    const floristB = done.buildings.find((b) => b.jobId === 'florist')!;
    const disp = displayWorkInCase(done, floristB.id, wid, 2_200);
    expect(disp.ok).toBe(true);
    expect(disp.data.buildings.find((b) => b.id === floristB.id)?.displayedWorkIds).toContain(wid);
    const mina = done.residents.find((r) => r.name === '미나')!;
    const gifted = giftWorkToResident(disp.data, wid, mina.id, 2_300);
    expect(gifted.result.ok).toBe(true);
    expect(gifted.result.xpGained).toBe(3);
    expect(gifted.data.jobProgress.find((p) => p.jobId === 'florist')?.xp).toBe(23);
    expect(gifted.data.jobProgress.find((p) => p.jobId === 'baker')?.xp).toBe(0);
    expect(gifted.data.residents.find((r) => r.id === mina.id)?.affinity).toBe(1);
    expect(checkInvariants(gifted.data)).toEqual([]);
  });

  it('기본 배치 복원은 꽃집 배치만 꽃집 기본 배치로 되돌린다', () => {
    const g = baseGame();
    const floristB = g.buildings.find((b) => b.jobId === 'florist')!;
    const removed = { ...g, placements: g.placements.filter((p) => p.buildingId !== floristB.id) };
    const restored = resetLayout(removed, floristB.id, 1, 3_000);
    const fp = restored.placements.filter((p) => p.buildingId === floristB.id);
    expect(fp).toHaveLength(defaultLayoutFor('florist').length);
    expect(fp.some((p) => p.itemId === 'florist_table')).toBe(true);
    expect(restored.placements.filter((p) => p.buildingId === g.buildings[0].id)).toHaveLength(defaultLayoutFor('baker').length);
    expect(checkInvariants(restored)).toEqual([]);
  });
});

describe('2단계: 수의사(엔진 C) 진료 주문·작품', () => {
  it('단서에 맞는 돌봄을 마치면 수의사 XP·코인과 케어 카드 작품이 저장된다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'vet', FIRST_VET_ORDER, 1, 4_000);
    const withM = { ...g, missions: [...g.missions, m] };
    const { data, result } = applyMissionCompletion(withM, { missionId: m.id, work: { title: '콩이 하트 카드', payload: VET_OK }, now: 4_100 });
    expect(result.ok).toBe(true);
    expect(data.jobProgress.find((p) => p.jobId === 'vet')?.xp).toBe(20);
    expect(data.works[0].jobId).toBe('vet');
    expect((data.works[0].payload as unknown as VetWorkPayload).animal).toBe('dog');
    expect(checkInvariants(data)).toEqual([]);
  });

  it('다른 동물의 진료 카드로는 동물 주문을 채울 수 없다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'vet', FIRST_VET_ORDER, 1, 4_000);
    const cat: VetWorkPayload = {
      kind: 'vet',
      animal: 'cat',
      clues: ['sleep', 'fur', 'tummy'],
      formula: { ingredients: ['chamomile', 'blueberry'], main: 'chamomile', grind: 1, heat: 'low' },
      remedyName: '꿀잠 캐모마일 시럽',
      form: 'syrup',
      formColor: '#D9C58A',
      matched: true,
      reactionId: 'great-syrup',
      reactionTitle: '한 모금 반짝!',
      reactionLine: '고양이 보리가 시럽을 홀짝!',
      card: 'paw',
    };
    const { result } = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '보리', payload: cat } });
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.key === 'clue:tired')?.met).toBe(false);
    expect(result.checks.find((c) => c.key === 'ingredient')?.met).toBe(false);
    expect(result.checks.find((c) => c.key === 'heat')?.met).toBe(false);
  });

  it('주문 풀 조건은 모두 유효하고, 잘못된 재료·불 세기·개수 조건은 거부된다', () => {
    expect(VET_ORDER_POOL).toHaveLength(8);
    expect(validateVetConditions(FIRST_VET_ORDER.conditions)).toBe(true);
    for (const o of VET_ORDER_POOL) expect(validateVetConditions(o.conditions), o.templateId).toBe(true);
    // 없는 재료·불 세기 → 거부
    expect(validateVetConditions([{ key: 'ingredient', label: '달나라 돌', icon: '', value: 'moonrock', hint: '' }])).toBe(false);
    expect(validateVetConditions([{ key: 'heat', label: '플라스마', icon: '', value: 'plasma', hint: '' }])).toBe(false);
    expect(validateVetConditions([{ key: 'clue:tired', label: '기운 없음', icon: '', value: 'tired', hint: '' }])).toBe(true);
    // 조건은 1~3개만
    expect(validateVetConditions([])).toBe(false);
    expect(
      validateVetConditions([
        { key: 'clue:tired', label: 'a', icon: '', value: 'tired', hint: '' },
        { key: 'ingredient', label: 'b', icon: '', value: 'ginseng', hint: '' },
        { key: 'heat', label: 'c', icon: '', value: 'mid', hint: '' },
        { key: 'card', label: 'd', icon: '', value: 'heart', hint: '' },
      ]),
    ).toBe(false);
    const checks = evaluateVetOrder(FIRST_VET_ORDER.conditions, VET_OK);
    expect(checks.every((c) => c.met)).toBe(true);
  });
});

describe('2단계: 패션디자이너(엔진 A) 원단·염색·패치 주문·작품', () => {
  it('분홍빛 면 원피스 주문을 완성하면 패션 XP·의상 작품이 저장되고 주인공이 바로 입는다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'fashion', FIRST_FASHION_ORDER, 1, 5_000);
    const { data, result } = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '분홍 원피스', payload: FASHION_OK }, now: 5_100 });
    expect(result.ok).toBe(true);
    expect(data.jobProgress.find((p) => p.jobId === 'fashion')?.xp).toBe(20);
    expect(data.works[0].jobId).toBe('fashion');
    const p = data.works[0].payload as unknown as FashionWorkPayload;
    expect(p.rev).toBe(2);
    expect(p.base).toBe('dress');
    expect(p.fabric).toBe('cotton');
    expect(p.dye).toEqual({ a: 'berry', b: 'cream', mix: 55 });
    expect(fashionMixedHex(p)).toBe(mixDyeHex('berry', 'cream', 55));
    expect(p.strokes).toHaveLength(0);
    // 3차 개편 보상: 새로 만든 옷(v2)은 주인공이 바로 입고 마을을 걸어 다닌다
    const hero = data.residents.find((r) => r.id === data.village.protagonistId)!;
    expect(hero.wornWorkId).toBe(data.works[0].id);
    expect(checkInvariants(data)).toEqual([]);
  });

  it('색이 빠지면 조건 미달, 장식(와펜) 조건은 decos 로 판정한다(옛 드로잉 페이로드 호환 포함)', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'fashion', FIRST_FASHION_ORDER, 1, 5_000);
    const noPink = buildFashionPayload('dress', 'cotton', { a: 'sky', b: 'cream', mix: 40 }, 'solid', []);
    const res = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '하늘', payload: noPink } });
    expect(res.result.ok).toBe(false);
    expect(res.result.checks.find((c) => c.key === 'color')?.met).toBe(false);

    const decoCond = [{ key: 'deco:star', label: '별 와펜', icon: '', value: true, hint: '' }];
    expect(validateFashionConditions([{ key: 'base', label: '재킷', icon: '', value: 'jacket', hint: '' }, ...decoCond])).toBe(true);
    const withDeco: FashionWorkPayload = { ...FASHION_OK, decos: [{ id: 'star', x: 0.5, y: 0.5 }] };
    expect(evaluateFashionOrder(decoCond, withDeco)[0].met).toBe(true);
    expect(evaluateFashionOrder(decoCond, FASHION_OK)[0].met).toBe(false);
    // 구역 조건(위쪽/아래쪽) — v2 장식은 의상 본 기준 구역으로 판정한다
    const topCond = [{ key: 'deco:star', label: '위쪽에 별', icon: '', value: 'top', hint: '' }];
    expect(evaluateFashionOrder(topCond, withDeco)[0].met).toBe(false);
    const topDeco: FashionWorkPayload = { ...FASHION_OK, decos: [{ id: 'star', x: 0.5, y: 0.22 }] };
    expect(evaluateFashionOrder(topCond, topDeco)[0].met).toBe(true);
    // 옛 자유 드로잉 페이로드도 그대로 판정된다 (옛 저장 호환)
    expect(evaluateFashionOrder(decoCond, { ...LEGACY_FASHION, decos: [{ id: 'star', x: 0.5, y: 0.5 }] })[0].met).toBe(true);
  });

  it('주문 풀 조건이 모두 유효하고 패션 페이로드가 안전하게 정리된다', () => {
    expect(FASHION_ORDER_POOL).toHaveLength(8);
    for (const o of FASHION_ORDER_POOL) expect(validateFashionConditions(o.conditions), o.templateId).toBe(true);
    expect(validateFashionConditions([{ key: 'color:rainbow', label: 'x', icon: '', value: true, hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'deco:dragon', label: 'x', icon: '', value: true, hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'fabric', label: 'x', icon: '', value: 'silk', hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'color', label: 'x', icon: '', value: 'rainbow', hint: '' }])).toBe(false);
    const dirty = {
      kind: 'fashion',
      base: 'dress',
      strokes: Array.from({ length: 120 }, () => ({ color: 'unknown', size: 99, pts: Array.from({ length: 300 }, () => [5, -3]) })),
      patterns: [{ id: 'giant', x: 9, y: -9, color: 'neon', size: 99 }],
      decos: Array.from({ length: 40 }, () => ({ id: 'laser', x: 2, y: 2, scale: 99 })),
    } as unknown as FashionWorkPayload;
    const clean = sanitizeFashionPayload(dirty);
    expect(clean.strokes.length).toBe(80);
    expect(clean.strokes[0].pts.length).toBe(140);
    expect(clean.strokes[0].pts[0]).toEqual([1, 0]);
    expect(clean.strokes[0].color).toBe('pink');
    expect(clean.strokes[0].size).toBeLessThanOrEqual(0.14);
    expect(clean.patterns.length).toBe(1);
    expect(clean.patterns[0].id).toBe('dots');
    expect(clean.patterns[0].x).toBe(1);
    expect(clean.decos.length).toBe(16);
    expect(clean.decos[0].id).toBe('star');
    expect(clean.decos[0].scale).toBe(2);
    const viaLogic = sanitizeWorkPayload(FASHION_OK) as FashionWorkPayload;
    expect(viaLogic.kind).toBe('fashion');
    expect(viaLogic.rev).toBe(2);
    // v2 페이로드 정리 — 알 수 없는 원단·물감 값은 안전한 기본값으로
    const dirtyV2 = sanitizeFashionPayload({ kind: 'fashion', base: 'hat', rev: 2, fabric: 'silk' as never, dye: { a: 'neon' as never, b: 'lemon', mix: 999 }, dyeStyle: 'polka' as never, decos: [{ id: 'ribbon', x: 0.4, y: 0.3 }] });
    expect(dirtyV2.rev).toBeUndefined();
    expect(dirtyV2.base).toBe('hat');
    const cleanV2 = sanitizeFashionPayload({ kind: 'fashion', base: 'hat', rev: 2, fabric: 'denim', dye: { a: 'neon' as never, b: 'lemon', mix: 999 }, dyeStyle: 'polka' as never, decos: [{ id: 'ribbon', x: 0.4, y: 0.3 }] });
    expect(cleanV2.rev).toBe(2);
    expect(cleanV2.fabric).toBe('denim');
    expect(cleanV2.dye).toEqual({ a: 'berry', b: 'lemon', mix: 100 });
    expect(cleanV2.dyeStyle).toBe('solid');
  });
});

describe('2단계: 자유 창작 · 백업 · 예전 저장 이전 · 성장 목표', () => {
  it('자유 창작은 작품 종류별 직업에만 XP 를 주고 첫 자유 창작에만 +5XP 한다', () => {
    const g = baseGame();
    const f1 = applyFreeWork(g, FLORIST_OK, '내 꽃다발', 6_000);
    expect(f1.result.ok).toBe(true);
    expect(f1.result.xpGained).toBe(5);
    expect(f1.data.jobProgress.find((p) => p.jobId === 'florist')?.xp).toBe(5);
    expect(f1.data.works[0].jobId).toBe('florist');
    const f2 = applyFreeWork(f1.data, VET_OK, '내 케어 카드', 6_100);
    expect(f2.result.xpGained).toBe(0);
    expect(f2.data.jobProgress.find((p) => p.jobId === 'vet')?.xp).toBe(0);
    const f3 = applyFreeWork(f2.data, FASHION_OK, '내 티셔츠', 6_200);
    expect(f3.data.works.map((w) => w.jobId)).toEqual(['florist', 'vet', 'fashion']);
    // 자유 창작 v2 옷도 주인공이 입는다
    expect(f3.data.residents.find((r) => r.id === f3.data.village.protagonistId)?.wornWorkId).toBe(f3.data.works[2].id);
    expect(checkInvariants(f3.data)).toEqual([]);
  });

  it('새 직업 작품과 주문이 백업으로 내보내고 불러와진다', () => {
    const g = baseGame();
    const fm = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 7_000);
    const vm = makeJobMissionFromTemplate(g.village.id, 1, 'vet', FIRST_VET_ORDER, 1, 7_050);
    let d = { ...g, missions: [...g.missions, fm, vm] };
    d = applyMissionCompletion(d, { missionId: fm.id, work: { title: '꽃다발', payload: FLORIST_OK }, now: 7_100 }).data;
    d = applyMissionCompletion(d, { missionId: vm.id, work: { title: '케어 카드', payload: VET_OK }, now: 7_200 }).data;
    d = applyFreeWork(d, FASHION_OK, '자유 티셔츠', 7_300).data;
    const backup = buildBackup(d, 7_400);
    const text = JSON.stringify(backup);
    const parsed = parseBackupText(text, { targetSlotId: 3 });
    expect(parsed.ok, parsed.errors.join(',')).toBe(true);
    const imported = importBackupToData(parsed.backup!, 3, 7_500);
    expect(imported.works.map((w) => w.jobId).sort()).toEqual(['fashion', 'florist', 'vet']);
    expect(imported.buildings.map((b) => b.jobId).sort()).toEqual(['baker', 'fashion', 'florist', 'vet']);
    expect(imported.missions.some((m) => m.jobId === 'florist' && m.status === 'completed')).toBe(true);
    expect(checkInvariants(imported)).toEqual([]);
  });

  it('형식이 잘못된 새 직업 주문 조건은 백업 검증에서 거부된다', () => {
    const g = baseGame();
    const backup = buildBackup(g, 8_000);
    const bad = JSON.parse(JSON.stringify(backup));
    bad.data.missions.push({
      id: 'm-bad-1',
      villageId: g.village.id,
      type: 'normal',
      jobId: 'florist',
      templateId: 'bad',
      concreteConditions: [{ key: 'flower', label: '꽃', icon: '', value: 'cactus', hint: '' }],
      progress: 0,
      status: 'open',
      reward: { coins: 1, xp: 1 },
      day: 1,
      orderTitle: 'bad',
      orderIcon: 'x',
      fromName: 'x',
    });
    const res = parseBackupText(JSON.stringify(bad), { targetSlotId: 1 });
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('주문 조건');
  });

  it('예전 저장(제빵사 1개만 열린 마을)을 불러오면 4개 가게가 조용히 채워진다', () => {
    const g = baseGame();
    const legacy = {
      ...g,
      village: { ...g.village, unlockedJobs: ['baker' as const], plotAssignments: { ...g.village.plotAssignments, p2: null, p3: null, p4: null } },
      jobProgress: g.jobProgress.filter((p) => p.jobId === 'baker'),
      buildings: g.buildings.filter((b) => b.jobId === 'baker'),
      placements: g.placements.filter((p) => p.buildingId === g.buildings[0].id),
      itemUnlocks: g.itemUnlocks.filter((u) => !['florist_table', 'flower_display', 'exam_table', 'medicine_shelf', 'pet_bed', 'sewing_table', 'outfit_display', 'wall_mirror'].includes(u.itemId)),
    };
    const migrated = migrateGameData(legacy, 9_000);
    expect(migrated.village.unlockedJobs).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(migrated.buildings.map((b) => b.jobId)).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(migrated.jobProgress).toHaveLength(4);
    expect(migrated.placements.filter((p) => p.buildingId === migrated.buildings[1].id).length).toBeGreaterThan(8);
    expect(checkInvariants(migrated)).toEqual([]);
    // 두 번 실행해도 중복 추가 없이 그대로다
    expect(migrateGameData(migrated, 9_100)).toBe(migrated);
  });

  it('직업별 조건 검증기와 가게 이름 변경이 새 직업에서도 동작한다', () => {
    expect(validateConditionsForJob('florist', FIRST_FLORIST_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('vet', FIRST_VET_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('fashion', FIRST_FASHION_ORDER.conditions)).toBe(true);
    expect(validateConditionsForJob('florist', [{ key: 'shape', label: 'x', icon: '', value: 'star', hint: '' }])).toBe(false);
    expect(evaluateConditionsForJob('vet', FIRST_VET_ORDER.conditions, VET_OK).every((c) => c.met)).toBe(true);
    const g = baseGame();
    const vetB = g.buildings.find((b) => b.jobId === 'vet')!;
    const ren = renameShop(g, vetB.id, '포근 동물병원', 10_000);
    expect(ren.ok).toBe(true);
    expect(ren.data.buildings.find((b) => b.id === vetB.id)?.customName).toBe('포근 동물병원');
    expect(ren.data.buildings.find((b) => b.id === vetB.id)?.facade.signText).toBe('포근 동물병원');
    expect(ren.data.buildings.find((b) => b.jobId === 'baker')?.customName).toBe('달콤 베이커리');
  });

  it('성장 목표는 직업별로 다른 레시피·가구·소품을 보여 준다', () => {
    const fl = jobGrowthGoal('florist', 20);
    expect(fl.currentLevel).toBe(1);
    expect(fl.next?.level).toBe(2);
    expect(fl.next?.recipe.thumb).toBe('florist/ribbon-lavender.png');
    expect(fl.next?.furniture.itemId).toBe('flower_display');
    const vt = jobGrowthGoal('vet', 60);
    expect(vt.currentLevel).toBe(2);
    expect(vt.next?.furniture.itemId).toBe('medicine_shelf');
    const fsG = jobGrowthGoal('fashion', 480);
    expect(fsG.currentLevel).toBe(5);
    expect(fsG.next).toBeNull();
    expect(jobGrowthGoal('baker', 0).next?.furniture.name).toBe('무지개 진열장');
    // 2단계 직업 Lv.5 보상은 그 직업의 전용 소품(꽃 화관·청진기·리본 브로치)이다
    expect(jobGrowthGoal('florist', 300).next?.level).toBe(5);
    expect(jobGrowthGoal('florist', 300).next?.outfit).toEqual({ name: '꽃 화관', accessory: 'flower_crown' });
    expect(jobGrowthGoal('vet', 300).next?.outfit).toEqual({ name: '청진기', accessory: 'stethoscope' });
    expect(jobGrowthGoal('fashion', 300).next?.outfit).toEqual({ name: '리본 브로치', accessory: 'ribbon_brooch' });
  });
});

describe('2단계 직업 소품 3종 에셋', () => {
  const dir = path.resolve(process.cwd(), 'public', 'assets', 'char-v032');
  const readPngSize = (file: string) => {
    const buf = fs.readFileSync(file);
    // PNG 시그니처 8바이트 + IHDR 길이/타입 8바이트 뒤에 width/height (big-endian)
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
  };
  it('꽃 화관·청진기·리본 브로치 스프라이트가 투명 PNG 로 존재하고 충분한 해상도다', () => {
    for (const id of ['flower_crown', 'stethoscope', 'ribbon_brooch']) {
      const f = path.join(dir, `acc-${id}.png`);
      expect(fs.existsSync(f), f).toBe(true);
      const { w, h, bytes } = readPngSize(f);
      expect(w, id).toBeGreaterThanOrEqual(400);
      expect(h, id).toBeGreaterThanOrEqual(300);
      expect(bytes, id).toBeGreaterThan(50_000);
    }
    // 꽃 화관·리본 브로치는 가로로 넓고, 청진기는 세로로 긴(목걸이형) 비율이다
    const crown = readPngSize(path.join(dir, 'acc-flower_crown.png'));
    const stetho = readPngSize(path.join(dir, 'acc-stethoscope.png'));
    const ribbon = readPngSize(path.join(dir, 'acc-ribbon_brooch.png'));
    expect(crown.w / crown.h).toBeGreaterThan(1.4);
    expect(stetho.h / stetho.w).toBeGreaterThan(1.3);
    expect(ribbon.w / ribbon.h).toBeGreaterThan(1.1);
    // 줄자 소품은 리본 브로치로 교체됐다
    expect(fs.existsSync(path.join(dir, 'acc-tape_measure.png'))).toBe(false);
  });
});
