import { describe, expect, it } from 'vitest';
import {
  ARTIST_CLAY_PARTS,
  ARTIST_COLORS,
  ARTIST_FIRED,
  ARTIST_ORDER_POOL,
  ARTIST_PIGMENTS,
  ARTIST_STENCILS,
  ARTIST_TEXTURES,
  ARTIST_V2_LIMITS,
  FIRST_ARTIST_ORDER,
  POTTERY_SHAPES,
  artistSurpriseOf,
  completeArtistV2,
  emptyArtistPotteryData,
  evaluateArtistOrder,
  isArtistV2,
  mixChoicesForColor,
  mixPigmentHex,
  nearestArtistColor,
  potteryFiredOf,
  potterySilhouetteOf,
  sanitizeArtistPayload,
  stencilColorId,
  validateArtistConditions,
} from '../src/data/artist';
import {
  FARMER_BASE_CROP_IDS,
  FARMER_BASKETS,
  FARMER_CROPS,
  FARMER_GRIDS,
  FARMER_HYBRIDS,
  FARMER_ORDER_POOL,
  FARMER_RIBBONS,
  FARMER_TAGS,
  FIRST_FARMER_ORDER,
  applyFarmerSolution,
  buildFarmerPuzzle,
  completeFarmerV2,
  computeFarmerWater,
  crossSeeds,
  evaluateFarmerOrder,
  farmerSurpriseOf,
  isFarmerPuzzleSolved,
  isFarmerV2,
  pipePorts,
  recipesForHybrid,
  sanitizeFarmerPayload,
  validateFarmerConditions,
} from '../src/data/farmer';
import {
  applyFarmerOutcome,
  applyFreeWork,
  applyMissionCompletion,
  buildCompactBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  importBackupToData,
  makeFirstMissionForJob,
  parseBackupText,
  sanitizeWorkPayload,
  validateBackupObject,
} from '../src/domain/logic';
import { defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { workTokenOf } from '../src/domain/villageMemory';
import { memoryWorkView } from '../src/render/memoryToken';
import type {
  ArtistWorkPayload,
  FarmerBaseCropId,
  FarmerWorkPayload,
  GameData,
  ResidentAppearance,
} from '../src/domain/types';

const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

function freeVillage(): GameData {
  return createFreeVillage(1, '무지개 교배 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
}
function addShop(data: GameData, plotId: string, jobId: GameData['buildings'][number]['jobId']): GameData {
  const res = buildShopOnPlot({ ...data, village: { ...data.village, coins: 9999 } }, plotId, jobId, undefined, { name: `${jobId} 친구`, appearance: OTHER_APP }, 2000);
  expect(res.ok).toBe(true);
  return res.data;
}

// ══════════════════════════════════════════════════════════════
describe('4차 개편 ① 농부 — 씨앗 교배 레시피표 · 도감', () => {
  it('기본 씨앗 6종의 15가지 조합이 모두 결정론적이고, 교배 규칙(당근→무지개 · 옥수수→캔디 · 토마토→하트 · 딸기+해바라기→달빛딸기)과 맞는다', () => {
    expect(FARMER_CROPS.map((c) => c.id)).toEqual(['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower']);
    expect(FARMER_BASE_CROP_IDS.length).toBe(6);
    expect(FARMER_HYBRIDS.map((h) => h.id)).toEqual(['rainbowcarrot', 'hearttomato', 'candycorn', 'moonberry']);
    // 숨은 희귀 품종은 달빛딸기 하나
    expect(FARMER_HYBRIDS.filter((h) => h.rare).map((h) => h.id)).toEqual(['moonberry']);
    const expectMap: Record<string, { result: string; hybrid: boolean }> = {
      'carrot+strawberry': { result: 'rainbowcarrot', hybrid: true },
      'carrot+tomato': { result: 'rainbowcarrot', hybrid: true },
      'carrot+corn': { result: 'rainbowcarrot', hybrid: true },
      'carrot+herb': { result: 'rainbowcarrot', hybrid: true },
      'carrot+sunflower': { result: 'rainbowcarrot', hybrid: true },
      'corn+strawberry': { result: 'candycorn', hybrid: true },
      'corn+tomato': { result: 'candycorn', hybrid: true },
      'corn+herb': { result: 'candycorn', hybrid: true },
      'corn+sunflower': { result: 'candycorn', hybrid: true },
      'strawberry+tomato': { result: 'hearttomato', hybrid: true },
      'herb+tomato': { result: 'hearttomato', hybrid: true },
      'sunflower+tomato': { result: 'hearttomato', hybrid: true },
      'strawberry+sunflower': { result: 'moonberry', hybrid: true },
      'herb+strawberry': { result: 'strawberry', hybrid: false },
      'herb+sunflower': { result: 'sunflower', hybrid: false },
    };
    let pairs = 0;
    for (let i = 0; i < FARMER_BASE_CROP_IDS.length; i++) {
      for (let j = i + 1; j < FARMER_BASE_CROP_IDS.length; j++) {
        const a = FARMER_BASE_CROP_IDS[i] as FarmerBaseCropId;
        const b = FARMER_BASE_CROP_IDS[j] as FarmerBaseCropId;
        const ab = crossSeeds(a, b);
        const ba = crossSeeds(b, a);
        const key = [a, b].sort().join('+');
        pairs += 1;
        expect(ab.result, key).toBe(expectMap[key].result);
        expect(ab.hybrid, key).toBe(expectMap[key].hybrid);
        // 순서를 바꿔도 결과는 같다 (a·b 기록 순서만 다름)
        expect(ba.result, key).toBe(ab.result);
        expect(ba.hybrid, key).toBe(ab.hybrid);
      }
    }
    expect(pairs).toBe(15);
    // 같은 씨앗끼리는 새 품종이 아니다
    for (const id of FARMER_BASE_CROP_IDS) {
      const s = crossSeeds(id as FarmerBaseCropId, id as FarmerBaseCropId);
      expect(s.result).toBe(id);
      expect(s.hybrid).toBe(false);
    }
    // 교배 품종마다 레시피가 있고, 그 레시피로 정말 그 품종이 나온다
    for (const h of FARMER_HYBRIDS) {
      const rec = recipesForHybrid(h.id);
      expect(rec.length, h.id).toBeGreaterThan(0);
      for (const [a, b] of rec) {
        const c = crossSeeds(a, b);
        expect(c.result).toBe(h.id);
        expect(c.hybrid).toBe(true);
      }
    }
    expect(recipesForHybrid('moonberry').length).toBe(1);
    expect(recipesForHybrid('moonberry')[0].slice().sort()).toEqual(['strawberry', 'sunflower']);
  });

  it('applyFarmerOutcome — 교배한 새 품종만 마을 농장 도감에 기록되고, 같은 품종은 횟수가 늘어난다', () => {
    const good = completeFarmerV2(FIRST_FARMER_ORDER.conditions);
    expect(good.cross?.result).toBe('rainbowcarrot');
    const d1 = applyFarmerOutcome(freeVillage(), good, 5000);
    expect(d1.village.farmerCodex).toHaveLength(1);
    expect(d1.village.farmerCodex![0]).toMatchObject({ crop: 'rainbowcarrot', rare: false, count: 1, firstDay: 1 });
    expect(['carrot']).toContain([d1.village.farmerCodex![0].a, d1.village.farmerCodex![0].b].find((x) => x === 'carrot'));
    const d2 = applyFarmerOutcome(d1, good, 6000);
    expect(d2.village.farmerCodex).toHaveLength(1);
    expect(d2.village.farmerCodex![0].count).toBe(2);
    // 희귀 품종은 rare 로 기록된다
    const moon = completeFarmerV2([{ key: 'cross', label: '', icon: '', hint: '', value: 'moonberry' } as never]);
    const d3 = applyFarmerOutcome(d1, moon, 7000);
    expect(d3.village.farmerCodex!.find((e) => e.crop === 'moonberry')).toMatchObject({ rare: true, count: 1 });
    // 새 품종이 아닌 교배·레거시(v1) 바구니는 도감에 기록하지 않는다
    const plain = sanitizeFarmerPayload({
      ...good,
      cross: { a: 'strawberry', b: 'herb', result: 'strawberry', hybrid: false },
    });
    expect(applyFarmerOutcome(d1, plain, 8000).village.farmerCodex).toHaveLength(1);
    const legacy = sanitizeFarmerPayload({ kind: 'farmer', layout: 'beds4', plants: [], harvested: ['strawberry'], basket: 'wicker', ribbon: 'pink', tag: 'heart' });
    expect(applyFarmerOutcome(freeVillage(), legacy, 9000).village.farmerCodex).toBeUndefined();
  });
});

// ══════════════════════════════════════════════════════════════
describe('4차 개편 ② 농부 — 물길 회전 퍼즐', () => {
  it('관 3종의 회전 규칙 — 직선 [동,서] · ㄱ자 [북,동] · T자 [동,남,서], 시계방향 회전', () => {
    expect(pipePorts('straight', 0).sort()).toEqual([1, 3]);
    expect(pipePorts('straight', 1).sort()).toEqual([0, 2]);
    expect(pipePorts('elbow', 0).sort()).toEqual([0, 1]);
    expect(pipePorts('elbow', 1).sort()).toEqual([1, 2]);
    expect(pipePorts('elbow', 2).sort()).toEqual([2, 3]);
    expect(pipePorts('elbow', 3).sort()).toEqual([0, 3]);
    expect(pipePorts('tee', 0).sort()).toEqual([1, 2, 3]);
    expect(pipePorts('tee', 2).sort()).toEqual([0, 1, 3]);
    // 회전 4번은 제자리
    for (const k of ['straight', 'elbow', 'tee'] as const) {
      expect(pipePorts(k, 4).sort()).toEqual(pipePorts(k, 0).sort());
    }
  });

  it('밭 판 4종 모두 결정론적 퍼즐을 만들고 — 처음엔 안 풀리고, 해충이 물길을 막고, 정답 회전으로 모든 밭에 물이 든다', () => {
    expect(FARMER_GRIDS.map((g) => g.id)).toEqual(['g43', 'g44', 'g53', 'g54']);
    for (const g of FARMER_GRIDS) {
      for (const seed of [1, 424242, 987654321, -77]) {
        const p = buildFarmerPuzzle(g.id, seed);
        // 같은 씨앗 → 같은 판
        const p2 = buildFarmerPuzzle(g.id, seed);
        expect(JSON.stringify(p2.tiles)).toBe(JSON.stringify(p.tiles));
        expect(p2.seed).toBe(p.seed);
        expect(p.tiles).toHaveLength(g.cols * g.rows);
        expect(p.tiles.filter((t) => t.kind === 'source')).toHaveLength(1);
        expect(p.tiles.filter((t) => t.kind === 'plot')).toHaveLength(g.plots.length);
        expect(p.tiles.filter((t) => t.kind === 'rock')).toHaveLength(g.rocks.length);
        // 해충 수는 밭 판 정의와 같고, 해충은 물길을 막는 관 타일 위에만 있다
        expect(p.pests, `${g.id}/${seed}`).toBe(g.pests);
        expect(p.tiles.filter((t) => t.pest)).toHaveLength(g.pests);
        for (const t of p.tiles) if (t.pest) expect(t.kind).toBe('pipe');
        // 처음 상태는 절대 풀려 있지 않다 (해충이 있거나 회전이 섞여 있음)
        expect(isFarmerPuzzleSolved(p.tiles, g.cols, g.rows), `${g.id}/${seed} initial`).toBe(false);
        expect(computeFarmerWater(p.tiles, g.cols, g.rows).wateredPlots.length).toBeLessThan(g.plots.length);
        // 정답 회전(해충 정리 포함)을 적용하면 모든 밭에 물이 든다
        const solvedTiles = applyFarmerSolution(p.tiles, p.solutionRots);
        expect(isFarmerPuzzleSolved(solvedTiles, g.cols, g.rows), `${g.id}/${seed} solved`).toBe(true);
        expect(computeFarmerWater(solvedTiles, g.cols, g.rows).wateredPlots).toHaveLength(g.plots.length);
        expect(solvedTiles.some((t) => t.pest)).toBe(false);
        // 해충만 그대로 두고 정답 회전을 맞춰도 안 풀린다 (해충이 물길을 막는다)
        const rotOnly = p.tiles.map((t, i) => (t.kind === 'pipe' ? { ...t, rot: ((p.solutionRots[i] ?? t.rot) as 0 | 1 | 2 | 3) } : t));
        expect(isFarmerPuzzleSolved(rotOnly, g.cols, g.rows), `${g.id}/${seed} pest blocks`).toBe(false);
        // 정답 회전을 하나라도 어긋나게 하거나 해충 타일만 남겨도 물길이 끊긴다 — 해충을 먼저 정리한 판에서 확인
        const cleared = p.tiles.map((t) => {
          const c = { ...t };
          delete c.pest;
          delete c.pestKind;
          return c;
        });
        const kw = computeFarmerWater(cleared, g.cols, g.rows);
        expect(kw.wateredPlots.length, `${g.id}/${seed} cleared but scrambled`).toBeLessThan(g.plots.length);
      }
    }
  });

  it('물길은 수원에서 관 회전이 맞닿을 때만 퍼지고, 밭은 물길의 끝(통과 X)이다', () => {
    // 3×1: [수원][직선 rot0(동-서)][밭]
    const row = [{ kind: 'source' as const }, { kind: 'pipe' as const, pipe: 'straight' as const, rot: 0 as const }, { kind: 'plot' as const, crop: 'carrot' as const }];
    const w1 = computeFarmerWater(row, 3, 1);
    expect(w1.wet).toEqual([0, 1]);
    expect(w1.wateredPlots).toEqual([2]);
    expect(isFarmerPuzzleSolved(row, 3, 1)).toBe(true);
    // 직선을 세로(rot1)로 돌리면 물이 끊긴다
    const rot0 = [row[0], { ...row[1], rot: 1 as const }, row[2]];
    expect(computeFarmerWater(rot0, 3, 1).wateredPlots).toEqual([]);
    expect(isFarmerPuzzleSolved(rot0, 3, 1)).toBe(false);
    // 해충이 앉은 관은 막힌다
    const pest = [row[0], { ...row[1], pest: true, pestKind: 'caterpillar' as const }, row[2]];
    expect(computeFarmerWater(pest, 3, 1).wateredPlots).toEqual([]);
    expect(isFarmerPuzzleSolved(pest, 3, 1)).toBe(false);
  });

  it('sanitizeFarmerPayload(v2) — 잘못된 타일·회전·작물을 정리하고 교배는 표에서 다시 계산하며, 옛(v1) 바구니는 그대로 둔다', () => {
    const base = completeFarmerV2(FIRST_FARMER_ORDER.conditions);
    const dirty = sanitizeFarmerPayload({
      ...base,
      gridId: 'nope' as never,
      tiles: base.tiles!.map((t, i) => (i === 0 ? { kind: 'wat' as never } : t.kind === 'pipe' ? { ...t, pipe: 'nope' as never, rot: 9 as never } : t.kind === 'plot' ? { ...t, crop: 'nope' as never } : t)),
      harvested: ['nope' as never, 'rainbowcarrot', 'rainbowcarrot'],
      pestsCleared: 99,
      basket: 'nope' as never,
      ribbon: 'nope' as never,
      tag: 'nope' as never,
      cross: { a: 'carrot', b: 'carrot', result: 'nope', hybrid: false } as never,
    });
    expect(isFarmerV2(dirty)).toBe(true);
    expect(dirty.gridId).toBe('g43');
    expect(dirty.tiles).toHaveLength(12);
    expect(dirty.tiles![0]).toEqual({ kind: 'empty' });
    for (const t of dirty.tiles!) if (t.kind === 'pipe' && !t.pest) expect(t.rot! >= 0 && t.rot! <= 3).toBe(true);
    expect(dirty.pestsCleared).toBe(12);
    expect(dirty.basket).toBe('wicker');
    expect(dirty.ribbon).toBe('pink');
    expect(dirty.tag).toBe('heart');
    // a===b 부모는 다른 씨앗으로 바로잡아 다시 계산한다 (당근+딸기 → 무지개당근)
    expect(dirty.cross).toMatchObject({ a: 'carrot', result: 'rainbowcarrot', hybrid: true });
    expect(dirty.harvested).toEqual(['nope', 'rainbowcarrot', 'rainbowcarrot'].filter((x) => x === 'rainbowcarrot'));
    // 옛 v1 바구니 경로는 그대로 (rev 없음 · 옛 필드 규칙 유지)
    const legacy = sanitizeFarmerPayload({ kind: 'farmer', layout: 'beds6', plants: [{ crop: 'strawberry', growth: 3, harvested: true }], harvested: ['strawberry'], basket: 'crate', ribbon: 'sage', tag: 'star' });
    expect(legacy.rev).toBeUndefined();
    expect(legacy.layout).toBe('beds6');
    expect(legacy.harvested).toEqual(['strawberry']);
    expect(legacy.basket).toBe('crate');
    expect(legacy.tagColor).toBe('#E8B84C');
  });

  it('조건 판정(v2) — 교배·밭 판·해충·품종 수·씨앗·바구니·리본·라벨·수확·개수', () => {
    const p = completeFarmerV2([
      { key: 'grid', label: '', icon: '', hint: '', value: 'g44' },
      { key: 'cross', label: '', icon: '', hint: '', value: 'rainbowcarrot' },
      { key: 'basket', label: '', icon: '', hint: '', value: 'crate' },
    ] as never);
    const cond = (key: string, value: string | number | boolean) => evaluateFarmerOrder([{ key, label: '', icon: '', hint: '', value } as never], p)[0].met;
    expect(p.gridId).toBe('g44');
    expect(p.pestsCleared).toBe(2);
    expect(cond('grid', 'g44')).toBe(true);
    expect(cond('grid', 'g43')).toBe(false);
    expect(cond('cross', 'rainbowcarrot')).toBe(true);
    expect(cond('cross', 'moonberry')).toBe(false);
    expect(cond('cross:rainbowcarrot', true)).toBe(true);
    expect(cond('seed', 'carrot')).toBe(true);
    expect(cond('seed', 'corn')).toBe(false);
    expect(cond('seed:carrot', true)).toBe(true);
    expect(cond('pests', 2)).toBe(true);
    expect(cond('pests', 3)).toBe(false);
    expect(cond('harvest', 'rainbowcarrot')).toBe(true);
    expect(cond('harvest:moonberry', true)).toBe(false);
    expect(cond('crop', 'rainbowcarrot')).toBe(true);
    expect(cond('basket', 'crate')).toBe(true);
    expect(cond('basket:wicker', true)).toBe(false);
    expect(cond('ribbon', p.ribbon)).toBe(true);
    expect(cond('tag', p.tag)).toBe(true);
    expect(cond('count', 1)).toBe(true);
    expect(cond('count', 99)).toBe(false);
    // 조건 1~3개 허용, 4개는 거절
    expect(validateFarmerConditions([{ key: 'cross', label: '', icon: '', hint: '', value: 'moonberry' }, { key: 'grid', label: '', icon: '', hint: '', value: 'g54' }, { key: 'pests', label: '', icon: '', hint: '', value: 2 }])).toBe(true);
    expect(
      validateFarmerConditions([
        { key: 'cross', label: '', icon: '', hint: '', value: 'moonberry' },
        { key: 'grid', label: '', icon: '', hint: '', value: 'g54' },
        { key: 'pests', label: '', icon: '', hint: '', value: 2 },
        { key: 'basket', label: '', icon: '', hint: '', value: 'crate' },
      ]),
    ).toBe(false);
  });

  it('빠른 완성(v2) — 첫 주문과 풀의 모든 주문을 채우고, 밭 크기 조건에 맞는 판·해충·품종 수를 만든다', () => {
    for (const t of [FIRST_FARMER_ORDER, ...FARMER_ORDER_POOL]) {
      const done = completeFarmerV2(t.conditions);
      expect(done.rev, t.templateId).toBe(2);
      expect(evaluateFarmerOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      const gridCond = t.conditions.find((c) => c.key === 'grid');
      if (gridCond) expect(done.gridId).toBe(gridCond.value);
      const kindsCond = t.conditions.find((c) => c.key === 'kinds');
      if (kindsCond) expect(new Set(done.harvested).size).toBe(Number(kindsCond.value));
      // 해충 정리 조건이 있으면 그 수만큼 정리한 기록이 남는다
      const pestCond = t.conditions.find((c) => c.key === 'pests');
      if (pestCond) expect(done.pestsCleared).toBeGreaterThanOrEqual(Number(pestCond.value));
    }
    // 밭 판을 직접 지정하면 그 판으로 만든다
    const g54 = completeFarmerV2([{ key: 'harvest', label: '', icon: '', hint: '', value: 'candycorn' } as never], 'g54');
    expect(g54.gridId).toBe('g54');
    expect(g54.tiles).toHaveLength(20);
    expect(g54.cross?.result).toBe('candycorn');
    expect(farmerSurpriseOf(g54.cross!, true).title).toContain('캔디옥수수');
    // 서프라이즈 문구 — 숨은 희귀 품종은 전설 문구
    const moon = crossSeeds('strawberry', 'sunflower');
    expect(farmerSurpriseOf(moon, true).title).toContain('전설');
    expect(farmerSurpriseOf(crossSeeds('strawberry', 'herb'), false).title.length).toBeGreaterThan(0);
    // 주문 풀의 씨앗·바구니·리본·라벨 값은 실제 카탈로그에 있다
    for (const t of [FIRST_FARMER_ORDER, ...FARMER_ORDER_POOL]) {
      for (const c of t.conditions) {
        if (c.key === 'basket') expect(FARMER_BASKETS.some((b) => b.id === c.value)).toBe(true);
        if (c.key === 'ribbon') expect(FARMER_RIBBONS.some((r) => r.id === c.value)).toBe(true);
        if (c.key === 'tag') expect(FARMER_TAGS.some((r) => r.id === c.value)).toBe(true);
      }
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('4차 개편 ③ 화실 — 입체 물감·스텐실 아트', () => {
  it('두 원색을 섞으면 새 색 — 빨+노=주황 · 노+파=초록 · 빨+파=보라 · 빨+하=분홍 · 파+하=하늘', () => {
    const near = (a: Parameters<typeof mixPigmentHex>[0], b: Parameters<typeof mixPigmentHex>[1], mix: number) => nearestArtistColor(mixPigmentHex(a, b, mix)).id;
    expect(near('red', 'yellow', 50)).toBe('orange');
    expect(near('yellow', 'blue', 50)).toBe('green');
    expect(near('red', 'blue', 50)).toBe('purple');
    expect(near('red', 'white', 50)).toBe('pink');
    expect(near('blue', 'white', 50)).toBe('sky');
    expect(near('white', 'white', 50)).toBe('white');
    expect(near('blue', 'ink', 50)).toBe('ink');
    // 0%=A 그대로, 100%=B 그대로
    expect(mixPigmentHex('red', 'yellow', 0)).toBe(ARTIST_PIGMENTS.find((p) => p.id === 'red')!.hex);
    expect(mixPigmentHex('red', 'yellow', 100)).toBe(ARTIST_PIGMENTS.find((p) => p.id === 'yellow')!.hex);
    // 스텐실 배합 색 id 는 가장 가까운 물감 이름으로 정해진다
    expect(stencilColorId({ a: 'blue', b: 'white', mix: 50 })).toBe('sky');
    expect(stencilColorId({ a: 'red', b: 'yellow', mix: 50 })).toBe('orange');
    // 주문 색마다 도달하는 (원색 A, 원색 B, 비율) 조합이 하나 이상 있다
    for (const c of ARTIST_COLORS) {
      const choices = mixChoicesForColor(c.id);
      expect(choices.length, c.id).toBeGreaterThan(0);
      for (const ch of choices.slice(0, 3)) expect(stencilColorId(ch), `${c.id} ${JSON.stringify(ch)}`).toBe(c.id);
    }
    // 팔레트 색 2종×2종×11단계가 모두 결정론적
    for (const a of ARTIST_PIGMENTS) {
      for (const b of ARTIST_PIGMENTS) {
        const h = mixPigmentHex(a.id, b.id, 50);
        expect(h).toMatch(/^#[0-9a-f]{6}$/i);
        expect(mixPigmentHex(a.id, b.id, 50)).toBe(h);
      }
    }
  });

  it('스텐실·파츠·질감 데이터 — 모양 6종 · 파츠 6종 · 질감 2종과 자체 3D 에셋', () => {
    expect(ARTIST_STENCILS.map((s) => s.id)).toEqual(['cloud', 'mountain', 'flower', 'star', 'house', 'cat']);
    expect(ARTIST_CLAY_PARTS.map((p) => p.id)).toEqual(['button', 'star', 'heart', 'pearl', 'ribbon', 'leaf']);
    expect(ARTIST_TEXTURES.map((t) => t.id)).toEqual(['sponge', 'wave']);
    expect(ARTIST_V2_LIMITS).toMatchObject({ stencils: 3, parts: 6 });
    for (const s of ARTIST_STENCILS) expect(s.asset.startsWith('artist2/stencil-')).toBe(true);
  });

  it('sanitizeArtistPayload(v2) — 스텐실 크기·위치·개수, 파츠 수, 채움 상태를 정리하고 v1 그림은 그대로 둔다', () => {
    const p = sanitizeArtistPayload({
      kind: 'artist',
      rev: 2,
      medium: 'paint',
      topic: 'flower',
      ratio: 'wide',
      marks: [],
      frame: 'nope' as never,
      seal: 'heart',
      sealColor: 'purple',
      stencils: [
        { shape: 'cloud', x: -5, y: 9, size: 99, a: 'blue', b: 'white', mix: 50, texture: 'sponge', filled: true },
        { shape: 'nope' as never, x: 0.5, y: 0.5, size: 0.3, a: 'red', b: 'red', mix: 0, texture: 'wave', filled: true },
        { shape: 'star', x: 0.5, y: 0.5, size: 0.05, a: 'red', b: 'yellow', mix: 50, texture: 'nope' as never, filled: false },
        { shape: 'flower', x: 0.5, y: 0.5, size: 0.3, a: 'red', b: 'yellow', mix: 50, texture: 'wave', filled: true },
        { shape: 'cat', x: 0.5, y: 0.5, size: 0.3, a: 'red', b: 'yellow', mix: 50, texture: 'wave', filled: true },
      ] as never,
      parts: [
        { id: 'star', x: 0.1, y: 0.2 },
        { id: 'nope' as never, x: 0.5, y: 0.5 },
        ...Array.from({ length: 8 }, () => ({ id: 'heart' as const, x: 0.5, y: 0.5 })),
      ] as never,
    });
    expect(isArtistV2(p)).toBe(true);
    expect(p.frame).toBe('wood');
    expect(p.stencils!.length).toBeLessThanOrEqual(ARTIST_V2_LIMITS.stencils);
    expect(p.parts!.length).toBeLessThanOrEqual(ARTIST_V2_LIMITS.parts);
    for (const s of p.stencils!) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(1);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(1);
      expect(s.size).toBeGreaterThanOrEqual(0.18);
      expect(s.size).toBeLessThanOrEqual(0.66);
    }
    for (const pt of p.parts!) {
      expect(['button', 'star', 'heart', 'pearl', 'ribbon', 'leaf']).toContain(pt.id);
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(1);
    }
    // 레거시 v1 그림은 rev 없이 예전 그대로 (marks 정리 경로)
    const legacy = sanitizeArtistPayload({ kind: 'artist', topic: 'flower', ratio: 'wide', marks: [{ kind: 'stroke', color: 'pink', size: 0.07, pts: [[0.3, 0.5], [0.6, 0.5]] }], frame: 'gold', seal: 'star', sealColor: 'purple' });
    expect(legacy.rev).toBeUndefined();
    expect(legacy.marks).toHaveLength(1);
    expect(legacy.frame).toBe('gold');
    expect(legacy.sealColor).toBe('purple');
    // 레거시 도자기 sanitize 결과는 정확히 그 7개 키다 (스키마 호환)
    const legacyPot = sanitizeArtistPayload({ kind: 'artist', medium: 'pottery', topic: 'landscape', ratio: 'square', marks: [], frame: 'wood', seal: null, sealColor: 'red', pottery: { form: 'vase', clay: 'white', height: 0.7, belly: 0.6, rim: 0.4, glaze: 'night', pattern: 'star' } });
    expect(Object.keys(legacyPot.pottery!).sort()).toEqual(['belly', 'clay', 'form', 'glaze', 'height', 'pattern', 'rim']);
  });

  it('조건 판정(v2) — 스텐실·색·질감·파츠·액자·도장 + 도자기(형태·유약2·스타일·굽기 결과·모양)', () => {
    const paint = completeArtistV2(FIRST_ARTIST_ORDER.conditions);
    expect(paint.medium).toBe('paint');
    expect(paint.stencils).toHaveLength(1);
    expect(paint.stencils![0].shape).toBe('cloud');
    expect(stencilColorId(paint.stencils![0])).toBe('sky');
    const pc = (key: string, value: string | number | boolean) => evaluateArtistOrder([{ key, label: '', icon: '', hint: '', value } as never], paint)[0].met;
    expect(pc('stencil:cloud', 1)).toBe(true);
    expect(pc('stencil:cat', 1)).toBe(false);
    expect(pc('stencils', 1)).toBe(true);
    expect(pc('color:sky', true)).toBe(true);
    expect(pc('color:red', true)).toBe(false);
    expect(pc('frame', 'wood')).toBe(true);
    expect(pc('frame:gold', true)).toBe(false);
    // 파츠·질감·도장 조건
    const withExtras = sanitizeArtistPayload({
      ...paint,
      stencils: [{ ...paint.stencils![0], texture: 'wave' }],
      parts: [{ id: 'heart', x: 0.3, y: 0.4 }, { id: 'star', x: 0.6, y: 0.3 }],
      seal: 'heart',
    });
    const epc = (key: string, value: string | number | boolean) => evaluateArtistOrder([{ key, label: '', icon: '', hint: '', value } as never], withExtras)[0].met;
    expect(epc('texture', 'wave')).toBe(true);
    expect(epc('texture', 'sponge')).toBe(false);
    expect(epc('parts', 2)).toBe(true);
    expect(epc('parts', 3)).toBe(false);
    expect(epc('part:heart', true)).toBe(true);
    expect(epc('part:button', true)).toBe(false);
    expect(epc('seal', 'heart')).toBe(true);
    expect(epc('seal', true)).toBe(true);
    // 도자기 — 유약 배합·굽기 반전·모양
    const pot = completeArtistV2([{ key: 'medium', label: '', icon: '', hint: '', value: 'pottery' } as never, { key: 'fired', label: '', icon: '', hint: '', value: 'galaxy' } as never]);
    expect(pot.medium).toBe('pottery');
    expect(pot.firedId).toBe('galaxy');
    expect(pot.firedName).toBe('은하수 유약');
    expect(pot.pottery?.glazeStyle).toBe('gradient');
    const oc = (key: string, value: string | number | boolean) => evaluateArtistOrder([{ key, label: '', icon: '', hint: '', value } as never], pot)[0].met;
    expect(oc('medium', 'pottery')).toBe(true);
    expect(oc('medium', 'paint')).toBe(false);
    expect(oc('fired', 'galaxy')).toBe(true);
    expect(oc('fired', 'forest')).toBe(false);
    expect(oc('glaze', pot.pottery!.glaze)).toBe(true);
    expect(oc('glaze2', pot.pottery!.glaze2!)).toBe(true);
    expect(oc('glazeStyle', 'gradient')).toBe(true);
    expect(oc('glazeStyle', 'solid')).toBe(false);
    expect(oc('pottery_form', pot.pottery!.form)).toBe(true);
    expect(oc('shape', potterySilhouetteOf(pot.pottery!))).toBe(true);
    expect(oc('pottery_pattern', pot.pottery!.pattern)).toBe(true);
    // 조건 1~3개 허용 · 4개 거절
    expect(validateArtistConditions([{ key: 'stencil:cloud', label: '', icon: '', hint: '', value: 1 }, { key: 'color:sky', label: '', icon: '', hint: '', value: true }, { key: 'frame:wood', label: '', icon: '', hint: '', value: true }])).toBe(true);
    expect(
      validateArtistConditions([
        { key: 'stencil:cloud', label: '', icon: '', hint: '', value: 1 },
        { key: 'color:sky', label: '', icon: '', hint: '', value: true },
        { key: 'frame:wood', label: '', icon: '', hint: '', value: true },
        { key: 'seal', label: '', icon: '', hint: '', value: true },
      ]),
    ).toBe(false);
  });

  it('빠른 완성(v2) — 회화·도자기 주문 풀 모두 조건을 채우고, 회화 수 주문은 스텐실 개수·색 조건을 맞춘다', () => {
    for (const t of [FIRST_ARTIST_ORDER, ...ARTIST_ORDER_POOL]) {
      const done = completeArtistV2(t.conditions);
      expect(done.rev, t.templateId).toBe(2);
      expect(evaluateArtistOrder(t.conditions, done).every((c) => c.met), t.templateId).toBe(true);
      const medium = t.conditions.find((c) => c.key === 'medium')?.value;
      if (medium === 'pottery') {
        expect(done.medium).toBe('pottery');
        expect(done.firedId).toBeTruthy();
        expect(done.firedName).toBeTruthy();
      } else {
        expect(done.medium).toBe('paint');
        expect((done.stencils ?? []).length).toBeGreaterThanOrEqual(1);
        expect((done.stencils ?? []).every((s) => s.filled)).toBe(true);
      }
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('4차 개편 ④ 화실 도자기 — 물레 성형 · 유약 배합 · 가마 반전', () => {
  it('potteryFiredOf — 두 유약과 스타일에 따라 9가지 유약으로 반전 발색한다', () => {
    expect(ARTIST_FIRED.map((f) => f.id)).toEqual(['galaxy', 'midnight', 'lagoon', 'candy', 'peach', 'sorbet', 'forest', 'milk', 'prism']);
    const fired = (glaze: string, glaze2?: string, glazeStyle?: string) =>
      potteryFiredOf({ glaze: glaze as never, glaze2: glaze2 as never, glazeStyle: glazeStyle as never }).id;
    expect(fired('night', 'night', 'gradient')).toBe('galaxy');
    expect(fired('night', 'pink', 'gradient')).toBe('galaxy');
    expect(fired('night', 'night', 'solid')).toBe('midnight');
    expect(fired('night', 'sky', 'twotone')).toBe('midnight');
    expect(fired('cream', 'cream')).toBe('milk');
    expect(fired('sky', 'sky')).toBe('lagoon');
    expect(fired('mint', 'sky')).toBe('lagoon');
    expect(fired('mint', 'mint')).toBe('forest');
    expect(fired('pink', 'pink')).toBe('peach');
    expect(fired('mint', 'pink')).toBe('peach');
    expect(fired('pink', 'sky')).toBe('candy');
    expect(fired('cream', 'pink')).toBe('sorbet');
    expect(fired('mint', 'pink', 'twotone')).toBe('peach');
    for (const f of ARTIST_FIRED) {
      expect(f.name.length).toBeGreaterThan(0);
      expect(f.line.length).toBeGreaterThan(0);
      expect(f.mid).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('potterySilhouetteOf — 높이·배·입 조절로 5가지 모양이 된다', () => {
    expect(POTTERY_SHAPES.map((s) => s.id)).toEqual(['tall', 'round', 'wide', 'slim']);
    expect(potterySilhouetteOf({ height: 0.85, belly: 0.5, rim: 0.5 })).toBe('tall');
    expect(potterySilhouetteOf({ height: 0.65, belly: 0.75, rim: 0.5 })).toBe('round');
    expect(potterySilhouetteOf({ height: 0.7, belly: 0.5, rim: 0.8 })).toBe('wide');
    expect(potterySilhouetteOf({ height: 0.6, belly: 0.3, rim: 0.3 })).toBe('slim');
    expect(potterySilhouetteOf({ height: 0.65, belly: 0.5, rim: 0.5 })).toBe('classic');
  });

  it('sanitizeArtistPayload(v2 도자기) — 유약 1·2·스타일·문양·굽기 결과를 검증·보정한다', () => {
    const base = { ...emptyArtistPotteryData(), glazeStyle: 'gradient' as const, glaze2: 'pink' as const };
    const p = sanitizeArtistPayload({
      kind: 'artist', rev: 2, medium: 'pottery', topic: 'landscape', ratio: 'square', marks: [], frame: 'wood', seal: null, sealColor: 'red',
      pottery: { ...base, form: 'vase', clay: 'white', height: 0.7, belly: 0.7, rim: 0.4, glaze: 'night', pattern: 'star', glaze2: 'pink', glazeStyle: 'gradient' },
    });
    expect(isArtistV2(p)).toBe(true);
    expect(p.medium).toBe('pottery');
    expect(p.pottery).toMatchObject({ form: 'vase', clay: 'white', glaze: 'night', glaze2: 'pink', glazeStyle: 'gradient', pattern: 'star' });
    // 굽기 결과는 저장 시 유약 배합에서 다시 계산된다
    expect(p.firedId).toBe('galaxy');
    expect(p.firedName).toBe('은하수 유약');
    expect(p.firedLine).toBeTruthy();
    // 이상한 값은 기본값으로
    const bad = sanitizeArtistPayload({
      kind: 'artist', rev: 2, medium: 'pottery', topic: 'landscape', ratio: 'square', marks: [], frame: 'wood', seal: null, sealColor: 'red',
      pottery: { ...base, form: 'nope' as never, clay: 'nope' as never, height: 99, belly: -3, rim: 5, glaze: 'nope' as never, glaze2: 'nope' as never, glazeStyle: 'nope' as never, pattern: 'nope' as never },
    });
    expect(bad.pottery!.height).toBeLessThanOrEqual(1);
    expect(bad.pottery!.belly).toBeGreaterThanOrEqual(0);
    expect(bad.pottery!.glazeStyle).toBe('solid');
    expect(bad.firedId).toBeTruthy();
  });

  it('artistSurpriseOf — 스텐실 그림의 반전 문구가 놓은 모양·색·파츠에 따라 달라진다', () => {
    const cloud = completeArtistV2(FIRST_ARTIST_ORDER.conditions);
    const s1 = artistSurpriseOf(cloud.stencils ?? [], cloud.parts ?? []);
    expect(s1.title.length).toBeGreaterThan(0);
    expect(s1.line.length).toBeGreaterThan(0);
    const withStar = artistSurpriseOf(
      [{ shape: 'star', x: 0.5, y: 0.5, size: 0.4, a: 'yellow', b: 'yellow', mix: 0, texture: 'sponge', filled: true }],
      [{ id: 'pearl', x: 0.5, y: 0.5 }],
    );
    expect(withStar.title.length).toBeGreaterThan(0);
    const twoShapes = artistSurpriseOf(
      [
        { shape: 'cat', x: 0.3, y: 0.5, size: 0.4, a: 'red', b: 'white', mix: 50, texture: 'sponge', filled: true },
        { shape: 'house', x: 0.7, y: 0.5, size: 0.4, a: 'blue', b: 'white', mix: 50, texture: 'wave', filled: true },
      ],
      [],
    );
    expect(twoShapes.title.length).toBeGreaterThan(0);
    expect(twoShapes.id).not.toBe(withStar.id);
    expect([s1.id, withStar.id, twoShapes.id].every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════
describe('4차 개편 ⑤ 마을 연동 — 추억첩 토큰 · 저장 · 백업 왕복', () => {
  it('workTokenOf — 농부 v2(교배 품종·수확)와 화실 v2(스텐실 아트 · 가마 반전 도자기)가 그림 토큰을 만든다', () => {
    const farmer = completeFarmerV2(FIRST_FARMER_ORDER.conditions);
    const ft = workTokenOf({ jobId: 'farmer', title: '무지개당근 수확 바구니', payload: farmer as unknown as Record<string, unknown> })!;
    expect(ft.look).toBe('rainbowcarrot');
    expect(ft.colors).toContain('rainbowcarrot');
    expect(ft.note).toContain('무지개당근');
    expect(ft.note).toContain('수확');
    expect(memoryWorkView(ft).lookLabel).toContain('무지개당근');
    expect(memoryWorkView(ft).swatches.length).toBeGreaterThan(0);

    const paint = completeArtistV2(FIRST_ARTIST_ORDER.conditions);
    const pt = workTokenOf({ jobId: 'artist', title: '하늘 구름 아트', payload: { ...paint, parts: [{ id: 'star', x: 0.5, y: 0.5 }], frame: 'wood' } as unknown as Record<string, unknown> })!;
    expect(pt.look).toBe('stencil:cloud');
    expect(pt.colors).toContain('sky');
    expect(pt.note).toContain('스텐실 1개');
    expect(pt.note).toContain('파츠 1개');
    expect(memoryWorkView(pt).lookLabel).toContain('구름');
    expect(memoryWorkView(pt).swatches.length).toBeGreaterThan(0);

    const pot = completeArtistV2([{ key: 'medium', label: '', icon: '', hint: '', value: 'pottery' } as never, { key: 'fired', label: '', icon: '', hint: '', value: 'galaxy' } as never, { key: 'pottery_form', label: '', icon: '', hint: '', value: 'jar' } as never]);
    const qt = workTokenOf({ jobId: 'artist', title: '은하수 항아리', payload: pot as unknown as Record<string, unknown> })!;
    expect(qt.look).toBe('pottery:jar');
    expect(qt.colors).toEqual(['galaxy']);
    expect(qt.note).toContain('은하수 유약');
    expect(memoryWorkView(qt).lookLabel).toContain('도자기');
    expect(memoryWorkView(qt).swatches.length).toBeGreaterThan(0);

    // 레거시(v1) 그림 토큰도 그대로 동작한다
    const legacy = workTokenOf({ jobId: 'artist', title: '초록 언덕 풍경화', payload: { kind: 'artist', topic: 'landscape', ratio: 'wide', marks: [{ kind: 'stroke', color: 'green', size: 0.06, pts: [[0.2, 0.5], [0.8, 0.5]] }], frame: 'wood', seal: 'heart' } });
    expect(legacy!.look).toBe('landscape');
    expect(legacy!.colors).toContain('green');
  });

  it('주문 완료·자유 창작 저장 시 v2 페이로드와 도감·추억첩이 함께 남고, 불변식이 유지된다', () => {
    let g = addShop(freeVillage(), 'p5', 'farmer');
    g = addShop(g, 'p6', 'artist');
    const mF = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'farmer', 4000);
    const mA = makeFirstMissionForJob(g.village.id, g.slot.slotId, 'artist', 4000);
    g = { ...g, missions: [mF, mA] };
    const goodF = completeFarmerV2(mF.concreteConditions);
    const goodA = completeArtistV2(mA.concreteConditions);
    const r1 = applyMissionCompletion(g, { missionId: mF.id, work: { title: '무지개당근 수확 바구니', payload: goodF }, now: 5000 });
    expect(r1.result.ok).toBe(true);
    expect(checkInvariants(r1.data)).toEqual([]);
    expect(r1.data.village.farmerCodex?.some((e) => e.crop === 'rainbowcarrot')).toBe(true);
    const r2 = applyMissionCompletion(r1.data, { missionId: mA.id, work: { title: '구름 위 하늘빛 풍경', payload: goodA }, now: 6000 });
    expect(r2.result.ok).toBe(true);
    expect(checkInvariants(r2.data)).toEqual([]);
    // 자유 창작 — 도자기 가마 반전 페이로드
    const pot = completeArtistV2([{ key: 'medium', label: '', icon: '', hint: '', value: 'pottery' } as never, { key: 'fired', label: '', icon: '', hint: '', value: 'galaxy' } as never, { key: 'seal', label: '', icon: '', hint: '', value: 'heart' } as never]);
    const free = applyFreeWork(r2.data, pot, '은하수 항아리', 7000);
    expect(free.result.ok).toBe(true);
    expect(checkInvariants(free.data)).toEqual([]);
    const savedPot = free.data.works.find((w) => w.title === '은하수 항아리')!;
    expect((savedPot.payload as unknown as ArtistWorkPayload).firedId).toBe('galaxy');
    expect((savedPot.payload as unknown as ArtistWorkPayload).pottery?.glazeStyle).toBe('gradient');
    // sanitizeWorkPayload 가 v2 페이로드를 다시 정리해도 같다
    const again = sanitizeWorkPayload(savedPot.payload as unknown as ArtistWorkPayload);
    expect((again as unknown as ArtistWorkPayload).firedId).toBe('galaxy');
    expect((again as unknown as ArtistWorkPayload).rev).toBe(2);

    // 백업 압축 → 검증 → 가져오기 왕복에서 v2 작품과 농장 도감이 유지된다
    const backup = buildCompactBackup(free.data, 8000);
    const parsed = parseBackupText(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    const valid = validateBackupObject(backup, { targetSlotId: 2 });
    expect(valid.ok, JSON.stringify(valid.errors ?? [])).toBe(true);
    const imported = importBackupToData(backup, 2, 9000);
    expect(imported.village.farmerCodex?.some((e) => e.crop === 'rainbowcarrot')).toBe(true);
    const impFarmer = imported.works.find((w) => w.jobId === 'farmer')!;
    const fp = impFarmer.payload as unknown as FarmerWorkPayload;
    expect(fp.rev).toBe(2);
    expect(fp.cross?.result).toBe('rainbowcarrot');
    expect(fp.tiles).toHaveLength(12);
    expect(fp.surpriseTitle).toBeTruthy();
    const impArtist = imported.works.find((w) => (w.payload as unknown as ArtistWorkPayload).rev === 2 && (w.payload as unknown as ArtistWorkPayload).medium === 'paint')!;
    expect((impArtist.payload as unknown as ArtistWorkPayload).stencils).toHaveLength(1);
    expect((impArtist.payload as unknown as ArtistWorkPayload).stencils![0].shape).toBe('cloud');
    expect(checkInvariants(imported)).toEqual([]);
  });
});
