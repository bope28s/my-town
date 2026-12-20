import { describe, expect, it } from 'vitest';
import {
  BAKER_ORDER_POOL,
  FIRST_BAKER_ORDER,
  OVEN_SWEET_MAX,
  OVEN_SWEET_MIN,
  allConditionsMet,
  bakeLevelFromMeter,
  evaluateBakerOrder,
  isSweetZone,
  sanitizePayloadToppings,
  suggestWorkTitle,
} from '../src/data/baker';
import type { BakerWorkPayload } from '../src/domain/types';

const makePayload = (over: Partial<BakerWorkPayload> = {}): BakerWorkPayload => ({
  kind: 'baker',
  shape: 'cookie',
  doughColor: 'butter',
  bake: 'perfect',
  bakeMeter: 0.5,
  cream: 'pink',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
  ...over,
});

describe('오븐 타이밍', () => {
  it('딱 좋은 구간(0.28~0.72)은 노릇노릇, 밖은 덜 익음/살짝 구움', () => {
    expect(bakeLevelFromMeter(0.0)).toBe('soft');
    expect(bakeLevelFromMeter(0.27)).toBe('soft');
    expect(bakeLevelFromMeter(OVEN_SWEET_MIN)).toBe('perfect');
    expect(bakeLevelFromMeter(0.5)).toBe('perfect');
    expect(bakeLevelFromMeter(OVEN_SWEET_MAX)).toBe('perfect');
    expect(bakeLevelFromMeter(0.8)).toBe('toasty');
    expect(bakeLevelFromMeter(1)).toBe('toasty');
    expect(isSweetZone(0.5)).toBe(true);
    expect(isSweetZone(0.1)).toBe(false);
    expect(isSweetZone(0.95)).toBe(false);
  });
});

describe('제빵 주문 평가 — 꼭 필요한 조건만, 나머지는 자유', () => {
  it('첫 주문: 분홍 크림 + 딸기만 맞추면 모양·반죽색·굽기·다른 토핑은 무엇이든 통과', () => {
    const conds = FIRST_BAKER_ORDER.conditions;
    // 요구 조건 충족 + 자유 선택은 제각각
    const freeA = makePayload({ shape: 'toast', doughColor: 'matcha', bake: 'soft', toppings: [{ id: 'strawberry', x: 0.1, y: 0.1, rot: 0 }, { id: 'candle', x: -0.3, y: 0, rot: 0.2 }] });
    expect(allConditionsMet(evaluateBakerOrder(conds, freeA))).toBe(true);
    const freeB = makePayload({ shape: 'heart', doughColor: 'cocoa', bake: 'toasty', cream: 'pink', toppings: [{ id: 'blueberry', x: 0, y: 0, rot: 0 }, { id: 'strawberry', x: 0.4, y: -0.2, rot: 0 }] });
    expect(allConditionsMet(evaluateBakerOrder(conds, freeB))).toBe(true);
  });

  it('딸기가 없거나 분홍 크림이 아니면 어느 조건이 빠졌는지 알려 준다', () => {
    const conds = FIRST_BAKER_ORDER.conditions;
    const noBerry = evaluateBakerOrder(conds, makePayload({ toppings: [{ id: 'candle', x: 0, y: 0, rot: 0 }] }));
    expect(noBerry.find((c) => c.key === 'topping:strawberry')?.met).toBe(false);
    expect(noBerry.find((c) => c.key === 'cream')?.met).toBe(true);
    expect(allConditionsMet(noBerry)).toBe(false);

    const wrongCream = evaluateBakerOrder(conds, makePayload({ cream: 'choco' }));
    expect(wrongCream.find((c) => c.key === 'cream')?.met).toBe(false);
    expect(wrongCream.find((c) => c.key === 'cream')?.hint).toContain('분홍');
    expect(allConditionsMet(wrongCream)).toBe(false);

    const none = evaluateBakerOrder(conds, makePayload({ cream: null, toppings: [] }));
    expect(none.every((c) => !c.met)).toBe(true);
  });

  it('모양·반죽색·굽기·크림·토핑 조건 키가 모두 동작한다', () => {
    const conds = [
      { key: 'shape', label: '하트 모양', icon: '💗', value: 'heart', hint: '하트' },
      { key: 'cream', label: '초코 크림', icon: '🍫', value: 'choco', hint: '초코' },
    ];
    expect(allConditionsMet(evaluateBakerOrder(conds, makePayload({ shape: 'heart', cream: 'choco' })))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder(conds, makePayload({ shape: 'star', cream: 'choco' })))).toBe(false);

    const bakeCond = [{ key: 'bake', label: '노릇노릇', icon: '✨', value: 'perfect', hint: '오븐' }];
    expect(allConditionsMet(evaluateBakerOrder(bakeCond, makePayload({ bake: 'perfect' })))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder(bakeCond, makePayload({ bake: 'soft' })))).toBe(false);

    const doughCond = [{ key: 'dough', label: '말차 반죽', icon: '🍵', value: 'matcha', hint: '반죽색' }];
    expect(allConditionsMet(evaluateBakerOrder(doughCond, makePayload({ doughColor: 'matcha' })))).toBe(true);
    expect(allConditionsMet(evaluateBakerOrder(doughCond, makePayload({ doughColor: 'butter' })))).toBe(false);
  });

  it('모든 다음 주문 템플릿이 실제로 달성 가능하다 (조건을 채운 예시 페이로드로 통과)', () => {
    for (const tpl of BAKER_ORDER_POOL) {
      const p = makePayload({
        shape: 'cookie',
        doughColor: 'butter',
        bake: 'perfect',
        cream: null,
        toppings: [],
      });
      for (const c of tpl.conditions) {
        if (c.key === 'shape') p.shape = c.value as BakerWorkPayload['shape'];
        else if (c.key === 'dough') p.doughColor = String(c.value);
        else if (c.key === 'bake') p.bake = c.value as BakerWorkPayload['bake'];
        else if (c.key === 'cream') p.cream = String(c.value);
        else if (c.key.startsWith('topping:')) p.toppings.push({ id: c.key.slice(8), x: 0, y: 0, rot: 0 });
      }
      expect(allConditionsMet(evaluateBakerOrder(tpl.conditions, p))).toBe(true);
    }
  });
});

describe('작품 이름 추천 · 토핑 정리', () => {
  it('이름 추천은 비어 있지 않고 16자 이하다', () => {
    expect(suggestWorkTitle(makePayload()).length).toBeGreaterThan(0);
    expect(suggestWorkTitle(makePayload()).length).toBeLessThanOrEqual(16);
    expect(suggestWorkTitle(makePayload({ cream: null, toppings: [], shape: 'star' }))).toContain('별');
    expect(suggestWorkTitle(makePayload({ cream: 'mint', toppings: [{ id: 'blueberry', x: 0, y: 0, rot: 0 }], shape: 'heart' }))).toContain('민트');
  });

  it('토핑 배열은 최대 16개로 자르고 좌표를 -1~1로 안전하게 맞춘다', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: 'strawberry', x: 9 + i, y: -9, rot: 100 }));
    const cleaned = sanitizePayloadToppings(many);
    expect(cleaned).toHaveLength(16);
    expect(cleaned[0].x).toBe(1);
    expect(cleaned[0].y).toBe(-1);
    expect(cleaned[0].rot).toBe(100);
  });
});
