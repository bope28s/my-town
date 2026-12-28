import { describe, expect, it } from 'vitest';
import {
  applyFreeWork,
  applyMissionCompletion,
  buildBackup,
  checkInvariants,
  createInitialGame,
  displayWorkInCase,
  makeJobMissionFromTemplate,
  parseBackupText,
  sanitizeWorkPayload,
  validateConditionsForJob,
} from '../src/domain/logic';
import type { FashionWorkPayload, FloristWorkPayload, ResidentAppearance } from '../src/domain/types';
import {
  FIRST_FLORIST_ORDER,
  FLORIST_FLOWER_SLOTS,
  FLORIST_ORDER_POOL,
  FLORIST_TINTS,
  FLORIST_VESSELS,
  buildFloristPayload,
  dominantFlower,
  evaluateFloristOrder,
  floristCareInZone,
  floristCareOk,
  floristCareZone,
  floristSurpriseOf,
  isFloristV2,
  sanitizeFloristPayload,
  suggestFloristTitle,
  validateFloristConditions,
} from '../src/data/florist';
function colorDist(a: string, b: string): number {
  const h = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const A = h(a);
  const B = h(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}

import {
  FABRIC_BY_ID,
  FASHION_DYES,
  FASHION_DYE_STYLES,
  FASHION_FABRICS,
  FASHION_ORDER_POOL,
  FASHION_TARGET_COLORS,
  FASHION_V2_MAX_DECOS,
  FIRST_FASHION_ORDER,
  TARGET_COLOR_BY_ID,
  buildFashionPayload,
  decoZoneOf,
  evaluateFashionOrder,
  fashionMixedHex,
  isFashionV2,
  mixDyeHex,
  nearestTargetColor,
  sanitizeFashionPayload,
  suggestFashionTitle,
  validateFashionConditions,
} from '../src/data/fashion';
import { workTokenOf } from '../src/domain/villageMemory';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

function baseGame() {
  return createInitialGame(1, '개편 마을', 'baker', '하늘이', APP, 1_700_000_000_000);
}

const firstFloristPayload = (): FloristWorkPayload =>
  buildFloristPayload({
    vessel: 'vase',
    vesselColor: 'cream',
    stems: [
      { flower: 'tulip', tint: 'butter', slot: 1, bloom: 3 },
      { flower: 'tulip', tint: 'butter', slot: 3, bloom: 3 },
    ],
    leaves: [{ kind: 'green', slot: 0 }],
    care: { water: 50, sun: 50, nutrient: 45 },
    trimmedLeaves: 2,
    ribbon: 'lavender',
    card: 'heart',
  });

describe('3차 개편 — 꽃집: 봉오리 개화 꽃꽂이 데이터', () => {
  it('그릇 4종·꽃 색 8종·꽂는 자리 5곳이 준비돼 있다', () => {
    expect(FLORIST_VESSELS.map((v) => v.id)).toEqual(['vase', 'bowl', 'pot', 'bouquet']);
    expect(FLORIST_TINTS).toHaveLength(8);
    expect(FLORIST_FLOWER_SLOTS).toHaveLength(5);
    // 5곳은 좌우 대칭 부채꼴 — 가운데 위가 가장 높다
    const ys = FLORIST_FLOWER_SLOTS.map((s) => s.y);
    expect(Math.min(...ys)).toBe(ys[2]);
    expect(FLORIST_FLOWER_SLOTS[0].x).toBeLessThan(50);
    expect(FLORIST_FLOWER_SLOTS[4].x).toBeGreaterThan(50);
    for (const v of FLORIST_VESSELS) expect(v.colors.length).toBeGreaterThanOrEqual(2);
  });

  it('가꾸기 목표 구간은 꽃 조합에 따라 달라진다 — 섞으면 허용 폭이 좁아진다', () => {
    const rose = floristCareZone([{ flower: 'rose' }, { flower: 'rose' }]);
    const sunflower = floristCareZone([{ flower: 'sunflower' }, { flower: 'sunflower' }]);
    const mixed = floristCareZone([{ flower: 'rose' }, { flower: 'sunflower' }]);
    expect(sunflower.sun.center).toBeGreaterThan(rose.sun.center); // 해바라기는 햇빛을 더 좋아한다
    expect(rose.nutrient.center).toBeGreaterThan(sunflower.nutrient.center); // 장미는 영양제를 더 좋아한다
    expect(mixed.mixed).toBe(true);
    expect(rose.mixed).toBe(false);
    expect(mixed.sun.tol).toBeLessThan(rose.sun.tol);
    // 가운데 값이면 구간 안, 크게 벗어나면 밖
    expect(floristCareInZone(rose.water.center, rose.water)).toBe(true);
    expect(floristCareInZone(rose.water.center + 40, rose.water)).toBe(false);
  });

  it('care 세 값이 모두 구간 안이어야 개화 조건이 맞는다', () => {
    const zone = floristCareZone([{ flower: 'tulip' }]);
    const ok = { water: zone.water.center, sun: zone.sun.center, nutrient: zone.nutrient.center };
    expect(floristCareOk(ok, zone)).toBe(true);
    expect(floristCareOk({ ...ok, sun: ok.sun + 50 }, zone)).toBe(false);
  });

  it('buildFloristPayload 는 v2 페이로드를 만들고 옛 필드도 함께 채운다', () => {
    const p = firstFloristPayload();
    expect(isFloristV2(p)).toBe(true);
    expect(p.style).toBe('bouquet'); // 꽃병은 옛 style 로는 bouquet 로 표기
    expect(p.flower).toBe('tulip');
    expect(p.wrap).toBe('none');
    expect(p.stems).toHaveLength(2);
    expect(p.stems!.map((s) => s.slot)).toEqual([1, 3]); // 자리 순서대로 정리
    expect(p.waterLevel).toBe('perfect');
    expect(p.surpriseTitle).toContain('튤립');
    expect(p.surpriseLine).toContain('버터빛');
    expect(suggestFloristTitle(p)).toBe('버터 튤립 꽃병');
  });

  it('첫 주문 템플릿과 주문 풀 8종이 모두 유효하다', () => {
    expect(FLORIST_ORDER_POOL).toHaveLength(8);
    expect(validateFloristConditions(FIRST_FLORIST_ORDER.conditions)).toBe(true);
    for (const o of FLORIST_ORDER_POOL) expect(validateFloristConditions(o.conditions), o.templateId).toBe(true);
    expect(validateFloristConditions([{ key: 'riddle', label: 'x', icon: '', value: 'a', hint: '' }])).toBe(false);
    expect(validateFloristConditions([{ key: 'vessel', label: 'x', icon: '', value: 'bath', hint: '' }])).toBe(false);
    expect(validateFloristConditions([{ key: 'tint:rainbow', label: 'x', icon: '', value: 1, hint: '' }])).toBe(false);
  });

  it('주문 조건을 꽃 조합으로 판정한다 (그릇·꽃 개수·색 개수·가운데·잎·섞기)', () => {
    const base = firstFloristPayload();
    expect(evaluateFloristOrder(FIRST_FLORIST_ORDER.conditions, base).every((c) => c.met)).toBe(true);

    const noVase = buildFloristPayload({
      vessel: 'pot', vesselColor: 'sage',
      stems: [{ flower: 'tulip', tint: 'butter', slot: 2, bloom: 3 }],
      leaves: [], ribbon: 'pink', card: 'heart',
    });
    const checks = evaluateFloristOrder(FIRST_FLORIST_ORDER.conditions, noVase);
    expect(checks.find((c) => c.key === 'vessel')?.met).toBe(false);
    expect(checks.find((c) => c.key === 'flower:tulip')?.met).toBe(false); // 1송이뿐
    expect(checks.find((c) => c.key === 'tint:butter')?.met).toBe(false);

    const centerCond = [{ key: 'center', label: '가운데 해바라기', icon: '', value: 'sunflower', hint: '' }];
    const centerSun = buildFloristPayload({
      vessel: 'bouquet', vesselColor: 'pink',
      stems: [{ flower: 'sunflower', tint: 'butter', slot: 2, bloom: 3 }, { flower: 'rose', tint: 'pink', slot: 0, bloom: 3 }],
      leaves: [], ribbon: 'pink', card: 'heart',
    });
    expect(evaluateFloristOrder(centerCond, centerSun)[0].met).toBe(true);
    const centerOther = buildFloristPayload({
      vessel: 'bouquet', vesselColor: 'pink',
      stems: [{ flower: 'sunflower', tint: 'butter', slot: 0, bloom: 3 }],
      leaves: [], ribbon: 'pink', card: 'heart',
    });
    expect(evaluateFloristOrder(centerCond, centerOther)[0].met).toBe(false);

    const mixCond = [{ key: 'mix', label: '꽃 3가지', icon: '', value: 3, hint: '' }];
    const threeKinds = buildFloristPayload({
      vessel: 'bouquet', vesselColor: 'cream',
      stems: [
        { flower: 'rose', tint: 'pink', slot: 0, bloom: 3 },
        { flower: 'tulip', tint: 'butter', slot: 2, bloom: 3 },
        { flower: 'daisy', tint: 'sky', slot: 4, bloom: 3 },
      ],
      leaves: [], ribbon: 'pink', card: 'heart',
    });
    expect(evaluateFloristOrder(mixCond, threeKinds)[0].met).toBe(true);
    expect(evaluateFloristOrder(mixCond, centerSun)[0].met).toBe(false);

    const leafCond = [{ key: 'leaves', label: '잎 2개', icon: '', value: 2, hint: '' }];
    expect(evaluateFloristOrder(leafCond, base)[0].met).toBe(false); // 잎 1개
    const leaf2 = { ...base, leaves: [{ kind: 'green' as const, slot: 0 }, { kind: 'silver' as const, slot: 1 }] };
    expect(evaluateFloristOrder(leafCond, leaf2)[0].met).toBe(true);
  });

  it('꽃다발 포장지 조건은 꽃다발 그릇에서만, 그 포장지 색과 같아야 충족된다', () => {
    const cond = [{ key: 'wrap', label: '분홍 포장지', icon: '', value: 'pink', hint: '' }];
    const bouquetPink = buildFloristPayload({ vessel: 'bouquet', vesselColor: 'pink', stems: [{ flower: 'rose', tint: 'pink', slot: 2, bloom: 3 }], leaves: [], ribbon: 'pink', card: 'heart' });
    const bouquetSky = buildFloristPayload({ vessel: 'bouquet', vesselColor: 'sky', stems: [{ flower: 'rose', tint: 'pink', slot: 2, bloom: 3 }], leaves: [], ribbon: 'pink', card: 'heart' });
    const vasePink = buildFloristPayload({ vessel: 'vase', vesselColor: 'pink', stems: [{ flower: 'rose', tint: 'pink', slot: 2, bloom: 3 }], leaves: [], ribbon: 'pink', card: 'heart' });
    expect(evaluateFloristOrder(cond, bouquetPink)[0].met).toBe(true);
    expect(evaluateFloristOrder(cond, bouquetSky)[0].met).toBe(false);
    expect(evaluateFloristOrder(cond, vasePink)[0].met).toBe(false);
  });

  it('옛(v1) 꽃집 페이로드·주문도 그대로 판정된다', () => {
    const legacy: FloristWorkPayload = {
      kind: 'florist', style: 'pot', flower: 'daisy', leaf: 'green', trimmed: 3, water: 0.7, waterLevel: 'perfect',
      wrap: 'none', ribbon: 'pink', card: 'heart', pot: 'sage',
    };
    expect(isFloristV2(legacy)).toBe(false);
    const flowerCond = [{ key: 'flower', label: '데이지', icon: '', value: 'daisy', hint: '' }];
    expect(evaluateFloristOrder(flowerCond, legacy)[0].met).toBe(true);
    // v1 페이로드는 v1 조건으로 그대로 판정
    expect(evaluateFloristOrder([{ key: 'water', label: '촉촉', icon: '', value: 'perfect', hint: '' }], legacy)[0].met).toBe(true);
    // v2 페이로드도 옛 조건 키를 따라간다 (옛 주문이 열려 있어도 완성 가능)
    const v2 = firstFloristPayload();
    expect(evaluateFloristOrder([{ key: 'flower', label: '튤립', icon: '', value: 'tulip', hint: '' }], v2)[0].met).toBe(true);
  });

  it('sanitizeFloristPayload 는 v2 페이로드를 안전하게 정리한다', () => {
    const dirty = {
      kind: 'florist', rev: 2, vessel: 'bowl', vesselColor: 'neon',
      stems: [
        { flower: 'rose', tint: 'pink', slot: 0, bloom: 9 },
        { flower: 'rose', tint: 'pink', slot: 0, bloom: 1 }, // 같은 자리 중복 → 버림
        { flower: 'cactus', tint: 'pink', slot: 1, bloom: 1 }, // 알 수 없는 꽃 → 버림
        { flower: 'tulip', tint: 'sky', slot: 7, bloom: 1 }, // 범위 밖 자리 → 버림
      ],
      leaves: [{ kind: 'green', slot: 0 }, { kind: 'green', slot: 9 }],
      care: { water: 333, sun: -5, nutrient: 47 },
      trimmedLeaves: 99,
      ribbon: 'unknown', card: 'heart',
    } as unknown as FloristWorkPayload;
    const clean = sanitizeFloristPayload(dirty);
    expect(clean.vessel).toBe('bowl');
    expect(clean.vesselColor).toBe('cream'); // 잘못된 색 → 그릇 기본 색
    expect(clean.stems).toHaveLength(1);
    expect(clean.stems![0].bloom).toBe(3);
    expect(clean.leaves).toHaveLength(1);
    expect(clean.care).toEqual({ water: 100, sun: 0, nutrient: 45 });
    expect(clean.trimmedLeaves).toBe(2);
    expect(clean.ribbon).toBe('none');
    const viaLogic = sanitizeWorkPayload({ ...dirty }) as FloristWorkPayload;
    expect(viaLogic.rev).toBe(2);
    // 옛 페이로드는 예전 정리 그대로
    const legacyClean = sanitizeFloristPayload({ kind: 'florist', style: 'pot', flower: 'oops' as never, leaf: 'green', trimmed: 9, water: 3, waterLevel: 'weird' as never, wrap: 'sky', ribbon: 'pink', card: 'heart', pot: 'sage' });
    expect(legacyClean.rev).toBeUndefined();
    expect(legacyClean.flower).toBe('rose');
    expect(legacyClean.waterLevel).toBe('thirsty');
    expect(legacyClean.wrap).toBe('none');
  });

  it('개화 서프라이즈는 꽃 종류 수·그릇·대표 색에 따라 달라진다', () => {
    const one = floristSurpriseOf([{ flower: 'rose', tint: 'pink', slot: 2, bloom: 3 }], 'vase');
    const two = floristSurpriseOf(
      [{ flower: 'rose', tint: 'pink', slot: 1, bloom: 3 }, { flower: 'tulip', tint: 'sky', slot: 3, bloom: 3 }],
      'bouquet',
    );
    expect(one.title).toContain('장미');
    expect(one.title).toContain('꽃꽂이');
    expect(two.title).toContain('하모니');
    expect(two.title).toContain('꽃다발');
    expect(one.id).not.toBe(two.id);
    expect(dominantFlower([{ flower: 'rose', tint: 'pink', slot: 0, bloom: 3 }, { flower: 'tulip', tint: 'sky', slot: 1, bloom: 3 }, { flower: 'tulip', tint: 'sky', slot: 2, bloom: 3 }])).toBe('tulip');
  });

  it('꽃집 주문을 완성하면 v2 작품이 저장되고 추억 토큰·진열장도 그대로 동작한다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 2_000);
    const res = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '봄 햇살 튤립', payload: firstFloristPayload() }, now: 2_100 });
    expect(res.result.ok).toBe(true);
    const work = res.data.works[0];
    expect((work.payload as unknown as FloristWorkPayload).rev).toBe(2);
    const token = workTokenOf(work)!;
    expect(token.jobId).toBe('florist');
    expect(token.look).toBe('tulip');
    expect(token.colors).toContain('butter');
    expect(token.note).toContain('꽃병');
    const floristB = res.data.buildings.find((b) => b.jobId === 'florist')!;
    expect(displayWorkInCase(res.data, floristB.id, work.id, 2_200).ok).toBe(true);
    expect(checkInvariants(res.data)).toEqual([]);
  });
});

describe('3차 개편 — 부티크: 원단·염색·패치 실험실 데이터', () => {
  it('원단 6종·물감 8종·염색 스타일 3종이 준비돼 있다', () => {
    expect(FASHION_FABRICS.map((f) => f.id)).toEqual(['cotton', 'denim', 'velvet', 'knit', 'check', 'stripe']);
    expect(FASHION_DYES).toHaveLength(8);
    expect(FASHION_DYE_STYLES.map((s) => s.id)).toEqual(['solid', 'twotone', 'gradient']);
    expect(FASHION_TARGET_COLORS.length).toBeGreaterThanOrEqual(8);
    for (const t of FASHION_TARGET_COLORS) expect(TARGET_COLOR_BY_ID[t.id]).toBe(t);
    expect(FASHION_V2_MAX_DECOS).toBe(8);
  });

  it('물감 섞기: 0% 는 A, 100% 는 B, 가운데는 두 물감 사이 색', () => {
    expect(mixDyeHex('berry', 'cream', 0)).toBe('#E0536E');
    expect(mixDyeHex('berry', 'cream', 100)).toBe('#FFF3DD');
    const mid = mixDyeHex('berry', 'cream', 50);
    expect(mid).toBe('#F0A3A6');
    // A·B 순서를 바꾸고 비율을 뒤집으면 같은 색
    expect(mixDyeHex('cream', 'berry', 50)).toBe(mid);
  });

  it('목표 색 팔레트는 모두 두 물감을 섞어 허용 오차 안에서 도달할 수 있다', () => {
    for (const t of FASHION_TARGET_COLORS) {
      let reachable = false;
      void t;
      for (const a of FASHION_DYES) {
        for (const b of FASHION_DYES) {
          for (let m = 0; m <= 100; m += 10) {
            const hex = mixDyeHex(a.id, b.id, m);
            const near = nearestTargetColor(hex);
            if (near.target.id === t.id && near.distance <= 25) reachable = true;
          }
        }
      }
      expect(reachable, t.id).toBe(true);
    }
    // 허용 오차(25) 안에서 목표 색끼리 서로 겹치지 않는다 (산호·살구·버터 등 구분 가능)
    for (const a of FASHION_DYES) {
      for (const b of FASHION_DYES) {
        for (let m = 0; m <= 100; m += 10) {
          const hex = mixDyeHex(a.id, b.id, m);
          const near = FASHION_TARGET_COLORS.filter((t) => colorDist(hex, t.hex) <= 25);
          expect(near.length).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('염색 조건은 섞은 색과 목표 색의 거리로 판정한다', () => {
    const pink = buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 55 }, 'solid', []);
    const cond = (v: string) => [{ key: 'color', label: v, icon: '', value: v, hint: '' }];
    expect(evaluateFashionOrder(cond('pink'), pink)[0].met).toBe(true);
    expect(evaluateFashionOrder(cond('sky'), pink)[0].met).toBe(false);
    // 비슷하지만 살짝 다른 비율도 허용 오차 안이면 통과
    const pink2 = buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 50 }, 'solid', []);
    expect(evaluateFashionOrder(cond('pink'), pink2)[0].met).toBe(true);
    // 전혀 다른 색
    const sky = buildFashionPayload('dress', 'cotton', { a: 'sky', b: 'cream', mix: 40 }, 'solid', []);
    expect(evaluateFashionOrder(cond('sky'), sky)[0].met).toBe(true);
    expect(evaluateFashionOrder(cond('pink'), sky)[0].met).toBe(false);
  });

  it('원단·실루엣·염색 스타일·장식 조건을 판정한다', () => {
    const jacket = buildFashionPayload('jacket', 'denim', { a: 'sky', b: 'cream', mix: 40 }, 'twotone', [
      { id: 'star', x: 0.5, y: 0.25, scale: 1, rot: 0 },
      { id: 'button', x: 0.5, y: 0.72, scale: 1, rot: 0 },
    ]);
    const checks = evaluateFashionOrder(
      [
        { key: 'base', label: '', icon: '', value: 'jacket', hint: '' },
        { key: 'fabric', label: '', icon: '', value: 'denim', hint: '' },
        { key: 'dyeStyle', label: '', icon: '', value: 'twotone', hint: '' },
        { key: 'color', label: '', icon: '', value: 'sky', hint: '' },
        { key: 'decoCount', label: '', icon: '', value: 2, hint: '' },
      ],
      jacket,
    );
    expect(checks.every((c) => c.met)).toBe(true);
    // 구역별 장식 조건
    expect(evaluateFashionOrder([{ key: 'deco:star', label: '', icon: '', value: 'top', hint: '' }], jacket)[0].met).toBe(true);
    expect(evaluateFashionOrder([{ key: 'deco:star', label: '', icon: '', value: 'bottom', hint: '' }], jacket)[0].met).toBe(false);
    expect(evaluateFashionOrder([{ key: 'deco:button', label: '', icon: '', value: 'bottom', hint: '' }], jacket)[0].met).toBe(true);
    expect(evaluateFashionOrder([{ key: 'deco:ribbon', label: '', icon: '', value: true, hint: '' }], jacket)[0].met).toBe(false);
    // 옷 밖(캔버스 구석)에 단 장식은 조건을 채우지 않는다
    const outside = buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 55 }, 'solid', [{ id: 'star', x: 0.02, y: 0.02, scale: 1, rot: 0 }]);
    expect(evaluateFashionOrder([{ key: 'deco:star', label: '', icon: '', value: true, hint: '' }], outside)[0].met).toBe(false);
    expect(decoZoneOf('dress', 0.02, 0.02)).toBe('outside');
  });

  it('첫 주문과 주문 풀 8종이 모두 유효하다', () => {
    expect(FASHION_ORDER_POOL).toHaveLength(8);
    expect(validateFashionConditions(FIRST_FASHION_ORDER.conditions)).toBe(true);
    for (const o of FASHION_ORDER_POOL) expect(validateFashionConditions(o.conditions), o.templateId).toBe(true);
    expect(validateFashionConditions([{ key: 'fabric', label: '', icon: '', value: 'silk', hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'dyeStyle', label: '', icon: '', value: 'zigzag', hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'deco:star', label: '', icon: '', value: 'corner', hint: '' }])).toBe(false);
    expect(validateFashionConditions([{ key: 'decoCount', label: '', icon: '', value: 99, hint: '' }])).toBe(false);
    expect(validateConditionsForJob('fashion', FIRST_FASHION_ORDER.conditions)).toBe(true);
  });

  it('buildFashionPayload 는 v2 페이로드를 만들고 비율·원단을 검증한다', () => {
    const p = buildFashionPayload('tee', 'knit', { a: 'lemon', b: 'cream', mix: 45 }, 'gradient', [{ id: 'ribbon', x: 0.5, y: 0.3 }]);
    expect(isFashionV2(p)).toBe(true);
    expect(p.base).toBe('tee');
    expect(p.fabric).toBe('knit');
    expect(p.dyeStyle).toBe('gradient');
    expect(p.strokes).toEqual([]);
    expect(p.decos).toHaveLength(1);
    expect(fashionMixedHex(p)).toBe(mixDyeHex('lemon', 'cream', 45));
    expect(nearestTargetColor(fashionMixedHex(p)!).target.id).toBe('butter');
    expect(FABRIC_BY_ID[p.fabric!].name).toBe('니트');
    expect(suggestFashionTitle(p)).toBe('버터 니트 티셔츠');
    // 5% 단위로 반올림
    const rounded = sanitizeFashionPayload({ ...p, dye: { a: 'lemon', b: 'cream', mix: 47 } });
    expect(rounded.dye!.mix).toBe(45);
    // v1 페이로드는 v2 표시가 붙지 않는다
    const v1 = sanitizeFashionPayload({ kind: 'fashion', base: 'dress', strokes: [], patterns: [], decos: [] });
    expect(isFashionV2(v1)).toBe(false);
    expect(v1.rev).toBeUndefined();
  });

  it('부티크 주문을 완성하면 주인공이 새 옷을 바로 입고 마을을 걸어 다닌다', () => {
    const g = baseGame();
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'fashion', FIRST_FASHION_ORDER, 1, 5_000);
    const payload = buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 55 }, 'solid', []);
    const res = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '분홍빛 면 원피스', payload }, now: 5_100 });
    expect(res.result.ok).toBe(true);
    const hero = res.data.residents.find((r) => r.id === res.data.village.protagonistId)!;
    expect(hero.wornWorkId).toBe(res.data.works[0].id);
    expect(res.data.works[0].payload).toMatchObject({ rev: 2, base: 'dress', fabric: 'cotton', dye: { a: 'berry', b: 'cream', mix: 55 }, dyeStyle: 'solid' });
    const token = workTokenOf(res.data.works[0])!;
    expect(token.jobId).toBe('fashion');
    expect(token.look).toBe('dress');
    expect(token.colors).toEqual(['berry', 'cream']);
    expect(token.note).toContain('면 원단');
    expect(checkInvariants(res.data)).toEqual([]);
  });

  it('자유 창작 v2 옷도 주인공이 입고, 옛 자유 드로잉 옷은 자동으로 입지 않는다', () => {
    const g = baseGame();
    const v2 = buildFashionPayload('hat', 'check', { a: 'berry', b: 'peach', mix: 50 }, 'solid', []);
    const f1 = applyFreeWork(g, v2, '체크 모자', 6_000);
    expect(f1.result.ok).toBe(true);
    expect(f1.data.residents.find((r) => r.id === f1.data.village.protagonistId)!.wornWorkId).toBe(f1.workId);
    const legacy: FashionWorkPayload = { kind: 'fashion', base: 'tee', strokes: [{ color: 'blue', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] }], patterns: [], decos: [] };
    const f2 = applyFreeWork(f1.data, legacy, '옛 파랑 티셔츠', 6_100);
    expect(f2.result.ok).toBe(true);
    // 옛 옷은 자동 착용하지 않으므로 주인공은 (없으면 null, 있으면 이전 옷 그대로) — 방금 저장한 옛 옷 id 가 아니다
    expect(f2.data.residents.find((r) => r.id === f2.data.village.protagonistId)!.wornWorkId).not.toBe(f2.workId);
  });

  it('v2 작품·주문이 백업으로 내보내고 불러와진다', () => {
    const g = baseGame();
    const fm = makeJobMissionFromTemplate(g.village.id, 1, 'florist', FIRST_FLORIST_ORDER, 1, 7_000);
    const fa = makeJobMissionFromTemplate(g.village.id, 1, 'fashion', FIRST_FASHION_ORDER, 1, 7_050);
    let d = { ...g, missions: [...g.missions, fm, fa] };
    d = applyMissionCompletion(d, { missionId: fm.id, work: { title: '꽃꽂이', payload: firstFloristPayload() }, now: 7_100 }).data;
    d = applyMissionCompletion(d, {
      missionId: fa.id,
      work: { title: '원피스', payload: buildFashionPayload('dress', 'cotton', { a: 'berry', b: 'cream', mix: 55 }, 'solid', [{ id: 'ribbon', x: 0.5, y: 0.3 }]) },
      now: 7_200,
    }).data;
    const backup = buildBackup(d, 7_400);
    const parsed = parseBackupText(JSON.stringify(backup), { targetSlotId: 3 });
    expect(parsed.ok, parsed.errors.join(',')).toBe(true);
    expect(parsed.backup!.data.works).toHaveLength(2);
    expect(checkInvariants(d)).toEqual([]);
  });
});
