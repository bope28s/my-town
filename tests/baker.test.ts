import { describe, expect, it } from 'vitest';
import {
  BAKER_ORDER_POOL,
  CAKE_ICINGS,
  CAKE_SPONGES,
  FIRST_BAKER_ORDER,
  OVEN_BASE_RATE,
  OVEN_HEATS,
  OVEN_METER_MAX,
  OVEN_ZONES,
  allConditionsMet,
  bakeLevelFromMeters,
  cakeSurprise,
  evaluateBakerOrder,
  sanitizePayloadToppings,
  stepOven,
  suggestWorkTitle,
  validateMissionConditions,
} from '../src/data/baker';
import type { BakerWorkPayload, CakeLayer, MissionCondition } from '../src/domain/types';

const makePayload = (over: Partial<BakerWorkPayload> = {}): BakerWorkPayload => ({
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'milk' },
    { sponge: 'vanilla', cream: 'milk' },
    { sponge: 'vanilla', cream: 'milk' },
  ],
  fillings: [],
  bake: 'perfect',
  bakeMeter: 0.7,
  outerMeter: 0.75,
  icing: 'milk',
  icingStyle: 'smooth',
  toppings: [],
  ...over,
});

/** 조건 하나를 채우는 페이로드를 만든다 (주문 템플릿 달성 가능성 검증용) */
function payloadFor(conditions: MissionCondition[]): BakerWorkPayload {
  const p = makePayload({ layers: [], fillings: [], toppings: [] });
  const layers: CakeLayer[] = [];
  let wantLayers = 2;
  for (const c of conditions) {
    if (c.key === 'layers') wantLayers = Number(c.value);
    if (c.key === 'sponge') layers.push({ sponge: c.value as CakeLayer['sponge'], cream: 'milk' });
    if (c.key === 'cream') layers.push({ sponge: 'vanilla', cream: c.value as CakeLayer['cream'] });
    if (c.key === 'filling') p.fillings.push(c.value as BakerWorkPayload['fillings'][number]);
    if (c.key === 'bake') p.bake = c.value as BakerWorkPayload['bake'];
    if (c.key === 'steam') p.steamed = true;
    if (c.key === 'icing') p.icing = c.value as BakerWorkPayload['icing'];
    if (c.key === 'icingStyle') p.icingStyle = c.value as BakerWorkPayload['icingStyle'];
    if (c.key.startsWith('topping:')) p.toppings.push({ id: c.key.slice('topping:'.length), x: 0, y: 0, rot: 0 });
  }
  while (layers.length < wantLayers) layers.push({ sponge: 'vanilla', cream: 'milk' });
  p.layers = layers.slice(0, 4);
  return p;
}

describe('오븐 굽기 모델 — 속·겉 두 게이지와 불 세기', () => {
  it('두 게이지로 촉촉·노릇노릇·바삭·탄을 판정한다', () => {
    expect(bakeLevelFromMeters(0.3, 0.3)).toBe('soft'); // 아직 속이 몽글
    expect(bakeLevelFromMeters(0.8, 0.3)).toBe('soft'); // 속은 익었지만 겉이 하얗게 촉촉
    expect(bakeLevelFromMeters(0.8, 0.7)).toBe('perfect');
    expect(bakeLevelFromMeters(OVEN_ZONES.innerDone + 0.1, OVEN_ZONES.outerSweetMin + 0.05)).toBe('perfect');
    expect(bakeLevelFromMeters(0.8, OVEN_ZONES.outerToastyMin + 0.05)).toBe('toasty');
    expect(bakeLevelFromMeters(0.8, OVEN_ZONES.outerBurn)).toBe('burnt');
    expect(bakeLevelFromMeters(0.2, 1.1)).toBe('burnt');
  });

  it('강불은 겉이 먼저 타고, 약불은 속이 겉보다 먼저 익는다', () => {
    const heat = Object.fromEntries(OVEN_HEATS.map((h) => [h.id, h]));
    expect(heat.high.outer).toBeGreaterThan(heat.high.inner);
    expect(heat.low.outer).toBeLessThan(heat.low.inner);
    let s = { inner: 0, outer: 0 };
    for (let i = 0; i < 120; i++) s = stepOven(s, 0.1, 'high', 3, false); // 12초 강불
    expect(bakeLevelFromMeters(s.inner, s.outer)).toBe('burnt');
    let l = { inner: 0, outer: 0 };
    for (let i = 0; i < 120; i++) l = stepOven(l, 0.1, 'low', 3, false);
    expect(l.inner).toBeGreaterThan(l.outer);
    expect(bakeLevelFromMeters(l.inner, l.outer)).not.toBe('burnt');
  });

  it('4층은 2층보다 속이 늦게 익고, 스팀은 겉이 타는 속도를 줄인다', () => {
    const two = stepOven({ inner: 0, outer: 0 }, 5, 'mid', 2, false);
    const four = stepOven({ inner: 0, outer: 0 }, 5, 'mid', 4, false);
    expect(four.inner).toBeGreaterThan(two.inner);
    const noSteam = stepOven({ inner: 0, outer: 0 }, 5, 'mid', 3, false);
    const steam = stepOven({ inner: 0, outer: 0 }, 5, 'mid', 3, true);
    expect(steam.outer).toBeLessThan(noSteam.outer);
    expect(steam.inner).toBeCloseTo(noSteam.inner, 5);
  });

  it('게이지는 OVEN_METER_MAX 를 넘지 않고, 중불 12초면 겉이 거의 1.0 에 닿는다', () => {
    let s = { inner: 0, outer: 0 };
    for (let i = 0; i < 200; i++) s = stepOven(s, 0.1, 'mid', 3, false);
    expect(s.inner).toBeLessThanOrEqual(OVEN_METER_MAX);
    expect(s.outer).toBeLessThanOrEqual(OVEN_METER_MAX);
    const t12 = stepOven({ inner: 0, outer: 0 }, 12, 'mid', 3, false);
    expect(t12.outer).toBeCloseTo(12 * OVEN_BASE_RATE, 3);
  });
});

describe('단면 케이크 주문 평가 — 꼭 필요한 조건만, 나머지는 자유', () => {
  it('첫 주문: 3층 + 딸기 크림 + 딸기 속재료만 맞추면 시트·굽기·아이싱·토핑은 무엇이든 통과', () => {
    const conds = FIRST_BAKER_ORDER.conditions;
    const freeA = makePayload({
      layers: [
        { sponge: 'choco', cream: 'strawberry' },
        { sponge: 'matcha', cream: 'strawberry' },
        { sponge: 'carrot', cream: 'strawberry' },
      ],
      fillings: ['strawberry'],
      bake: 'soft',
      icing: 'lavender',
      icingStyle: 'swirl',
      toppings: [{ id: 'candle', x: 0.1, y: 0.1, rot: 0 }],
    });
    expect(allConditionsMet(evaluateBakerOrder(conds, freeA))).toBe(true);
    const freeB = makePayload({
      layers: [
        { sponge: 'vanilla', cream: 'strawberry' },
        { sponge: 'vanilla', cream: 'strawberry' },
        { sponge: 'vanilla', cream: 'strawberry' },
      ],
      fillings: ['strawberry', 'mango'],
      bake: 'toasty',
    });
    expect(allConditionsMet(evaluateBakerOrder(conds, freeB))).toBe(true);
  });

  it('층 수·크림·속재료가 빠지면 어느 조건이 빠졌는지 알려 준다', () => {
    const conds = FIRST_BAKER_ORDER.conditions;
    const twoLayer = evaluateBakerOrder(conds, makePayload({ layers: makePayload().layers.slice(0, 2), fillings: ['strawberry'] }));
    expect(twoLayer.find((c) => c.key === 'layers')?.met).toBe(false);
    expect(twoLayer.find((c) => c.key === 'cream')?.met).toBe(false);
    expect(twoLayer.find((c) => c.key === 'filling')?.met).toBe(true);
    expect(allConditionsMet(twoLayer)).toBe(false);

    const wrongCream = evaluateBakerOrder(conds, makePayload({ layers: [{ sponge: 'vanilla', cream: 'choco' }, { sponge: 'vanilla', cream: 'matcha' }, { sponge: 'vanilla', cream: 'blueberry' }], fillings: ['strawberry'] }));
    expect(wrongCream.find((c) => c.key === 'cream')?.met).toBe(false);
    expect(wrongCream.find((c) => c.key === 'cream')?.hint).toContain('딸기');
  });

  it('새 조건 키(layers·sponge·cream·filling·bake·steam·icing·icingStyle·topping)이 모두 동작한다', () => {
    const conds: MissionCondition[] = [
      { key: 'layers', label: '4층', icon: 'cake', value: 4, hint: 'h' },
      { key: 'sponge', label: '말차 시트', icon: '🍵', value: 'matcha', hint: 'h' },
      { key: 'filling', label: '블루베리', icon: '🫐', value: 'blueberry', hint: 'h' },
    ];
    const base = makePayload({
      layers: [
        { sponge: 'matcha', cream: 'milk' },
        { sponge: 'vanilla', cream: 'milk' },
        { sponge: 'vanilla', cream: 'milk' },
        { sponge: 'vanilla', cream: 'milk' },
      ],
      fillings: ['blueberry'],
    });
    expect(allConditionsMet(evaluateBakerOrder(conds, base))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder(conds, { ...base, layers: base.layers.slice(0, 3) }))).toBe(false);

    expect(allConditionsMet(evaluateBakerOrder([{ key: 'bake', label: '노릇', icon: '✨', value: 'perfect', hint: 'h' }], base))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'bake', label: '바삭', icon: '🍯', value: 'toasty', hint: 'h' }], base))).toBe(false);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'steam', label: '스팀', icon: '💨', value: true, hint: 'h' }], { ...base, steamed: true }))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'steam', label: '스팀', icon: '💨', value: true, hint: 'h' }], base))).toBe(false);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'icing', label: '민트', icon: '🌿', value: 'mint', hint: 'h' }], { ...base, icing: 'mint' }))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'icingStyle', label: '드립', icon: '💧', value: 'drip', hint: 'h' }], { ...base, icingStyle: 'drip' }))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder([{ key: 'topping:candle', label: '초', icon: '🕯️', value: true, hint: 'h' }], { ...base, toppings: [{ id: 'candle', x: 0, y: 0, rot: 0 }] }))).toBe(true);
  });

  it('모든 다음 주문 템플릿이 실제로 달성 가능하다 (조건을 채운 예시 페이로드로 통과)', () => {
    expect(BAKER_ORDER_POOL.length).toBeGreaterThanOrEqual(6);
    for (const tpl of BAKER_ORDER_POOL) {
      expect(validateMissionConditions(tpl.conditions), tpl.templateId).toBe(true);
      const p = payloadFor(tpl.conditions);
      expect(allConditionsMet(evaluateBakerOrder(tpl.conditions, p)), tpl.templateId).toBe(true);
    }
  });

  it('조건은 1~3개만 허용하고 잘못된 값은 거절한다', () => {
    expect(validateMissionConditions([])).toBe(false);
    expect(
      validateMissionConditions([
        { key: 'layers', label: '1층', icon: 'cake', value: 1, hint: 'h' },
      ]),
    ).toBe(false);
    expect(validateMissionConditions([{ key: 'icing', label: '없는 아이싱', icon: 'x', value: 'neon', hint: 'h' }])).toBe(false);
    expect(validateMissionConditions([{ key: 'bake', label: '탐', icon: '🔥', value: 'burnt', hint: 'h' }])).toBe(false);
    expect(
      validateMissionConditions([
        { key: 'layers', label: '2층', icon: 'cake', value: 2, hint: 'h' },
        { key: 'sponge', label: '초코', icon: '🍫', value: 'choco', hint: 'h' },
        { key: 'bake', label: '바삭', icon: '🍯', value: 'toasty', hint: 'h' },
        { key: 'cream', label: '우유', icon: '🥛', value: 'milk', hint: 'h' },
      ]),
    ).toBe(false);
    expect(FIRST_BAKER_ORDER.conditions.every((c) => validateMissionConditions([c]))).toBe(true);
  });
});

describe('단면 서프라이즈 · 이름 추천 · 토핑 정리', () => {
  it('조합에 따라 서프라이즈 한 줄이 달라진다', () => {
    const ids = new Set<string>();
    ids.add(cakeSurprise(makePayload({ fillings: ['strawberry', 'choco_chip'] })).id);
    ids.add(cakeSurprise(makePayload({ fillings: ['blueberry'], layers: [{ sponge: 'matcha', cream: 'milk' }, { sponge: 'matcha', cream: 'milk' }] })).id);
    ids.add(cakeSurprise(makePayload({ fillings: ['banana'], layers: [{ sponge: 'choco', cream: 'milk' }, { sponge: 'choco', cream: 'milk' }] })).id);
    ids.add(cakeSurprise(makePayload({ steamed: true, bake: 'soft' })).id);
    ids.add(cakeSurprise(makePayload({ bake: 'toasty' })).id);
    ids.add(cakeSurprise(makePayload({ icingStyle: 'swirl' })).id);
    ids.add(cakeSurprise(makePayload({ layers: [1, 2, 3, 4].map(() => ({ sponge: 'vanilla' as const, cream: 'milk' as const })) })).id);
    expect(ids.size).toBeGreaterThanOrEqual(5);
    expect(cakeSurprise(makePayload({ fillings: ['strawberry', 'choco_chip'] })).line).toContain('딸기');
  });

  it('이름 추천은 비어 있지 않고 16자 이하이며 속재료·층 수를 반영한다', () => {
    const t = suggestWorkTitle(makePayload({ fillings: ['strawberry'], layers: makePayload().layers }));
    expect(t.length).toBeGreaterThan(0);
    expect(t.length).toBeLessThanOrEqual(16);
    expect(t).toContain('딸기');
    expect(t).toContain('3층');
  });

  it('토핑 배열은 최대 16개로 자르고 좌표를 -1~1로 안전하게 맞춘다', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: 'strawberry', x: 9 + i, y: -9, rot: 100 }));
    const cleaned = sanitizePayloadToppings(many);
    expect(cleaned).toHaveLength(16);
    expect(cleaned[0].x).toBe(1);
    expect(cleaned[0].y).toBe(-1);
    expect(cleaned[0].rot).toBe(100);
  });

  it('시트 5종 · 아이싱 5종이 모두 정의돼 있다', () => {
    expect(CAKE_SPONGES).toHaveLength(5);
    expect(CAKE_ICINGS).toHaveLength(5);
  });
});
