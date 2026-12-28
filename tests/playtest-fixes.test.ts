import { describe, expect, it } from 'vitest';
import { createInitialGame, applyMissionCompletion, evaluateConditionsForJob, sanitizeWorkPayload } from '../src/domain/logic';
import { playerJobIdOf, isFirstOrderDone, firstOrderTemplateId } from '../src/domain/firstJob';
import { josa, withJosa } from '../src/domain/josa';
import { buildFloristPayload, evaluateFloristOrder } from '../src/data/florist';
import {
  FASHION_COLOR_MIN_RATIO,
  evaluateFashionCondition,
  evaluateFashionOrder,
  fashionColorCoverageFallback,
} from '../src/data/fashion';
import type { FloristWorkPayload, FashionWorkPayload, ResidentAppearance } from '../src/domain/types';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

const POT: FloristWorkPayload = {
  kind: 'florist',
  style: 'pot',
  flower: 'daisy',
  leaf: 'green',
  trimmed: 3,
  water: 0.7,
  waterLevel: 'perfect',
  wrap: 'sky', // 예전에 저장된 값이라도 화분에는 포장지가 적용되지 않는다
  ribbon: 'pink',
  card: 'heart',
  pot: 'sage',
};

const BOUQUET: FloristWorkPayload = { ...POT, style: 'bouquet', wrap: 'sky' };

const WRAP_COND = [{ key: 'wrap', label: '하늘 포장지', icon: '💙', value: 'sky', hint: '꾸미기에서 하늘 포장지를 골라요' }];

describe('P2: 한국어 조사 (으로/로)', () => {
  it('받침에 따라 정확한 조사를 붙인다 — 반짝 부티크로', () => {
    expect(withJosa('반짝 부티크', '으로/로')).toBe('반짝 부티크로');
    expect(withJosa('꽃송이 꽃집', '으로/로')).toBe('꽃송이 꽃집으로');
    expect(withJosa('몽글 동물병원', '으로/로')).toBe('몽글 동물병원으로');
    expect(withJosa('달콤 베이커리', '으로/로')).toBe('달콤 베이커리로');
    expect(josa('반짝 부티크', '으로/로')).toBe('로');
  });
});

describe('P1 #8: 꽃집 화분은 포장지가 보이지 않으므로 포장지 주문을 통과하지 않는다', () => {
  it('화분(pot)에서는 포장지 조건이 미충족, 꽃다발에서는 충족', () => {
    expect(evaluateFloristOrder(WRAP_COND, POT)[0].met).toBe(false);
    expect(evaluateFloristOrder(WRAP_COND, BOUQUET)[0].met).toBe(true);
  });

  it('화분에서 포장지 조건 안내는 꽃다발로 바꾸라고 알려 준다', () => {
    const hint = evaluateFloristOrder(WRAP_COND, POT)[0].hint;
    expect(hint).toContain('꽃다발 스타일');
  });

  it('화분 작품을 저장·정리할 때는 wrap 을 none 으로 맞춘다', () => {
    const clean = sanitizeWorkPayload(POT) as FloristWorkPayload;
    expect(clean.style).toBe('pot');
    expect(clean.wrap).toBe('none');
    expect(clean.pot).toBe('sage');
    // 꽃다발은 포장지를 그대로 유지
    expect((sanitizeWorkPayload(BOUQUET) as FloristWorkPayload).wrap).toBe('sky');
  });
});

describe('P1 #7: 부티크는 의상 안쪽에 실제로 남은 색상 픽셀로 판정한다', () => {
  const colorCond = [{ key: 'color:blue', label: '파란색 그리기', icon: '🖌️', value: true, hint: '' }];
  const base: FashionWorkPayload = { kind: 'fashion', base: 'tee', strokes: [], patterns: [], decos: [] };

  it('측정된 픽셀 비율이 기준 이상일 때만 색 조건이 충족된다 (기록만 남아도 바깥 터치는 0)', () => {
    expect(FASHION_COLOR_MIN_RATIO).toBeGreaterThan(0);
    expect(evaluateFashionOrder(colorCond, { ...base, strokes: [{ color: 'blue', size: 0.05, pts: [[0.05, 0.05]] }] })[0].met).toBe(false);
    expect(evaluateFashionCondition(colorCond[0], base, { source: 'pixels', colorRatio: { blue: 0 } })).toBe(false);
    expect(evaluateFashionCondition(colorCond[0], base, { source: 'pixels', colorRatio: { blue: FASHION_COLOR_MIN_RATIO / 2 } })).toBe(false);
    expect(
      evaluateFashionCondition(colorCond[0], base, { source: 'pixels', colorRatio: { blue: FASHION_COLOR_MIN_RATIO * 2 } }),
    ).toBe(true);
  });

  it('지우개로 색칠을 모두 지우면 조건이 다시 미충족이 된다', () => {
    const painted: FashionWorkPayload = {
      ...base,
      strokes: [
        { color: 'blue', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] },
        { color: 'blue', size: 0.1, erase: true, pts: [[0.35, 0.5], [0.65, 0.5]] },
      ],
    };
    expect(fashionColorCoverageFallback(painted).blue ?? 0).toBe(0);
    expect(evaluateFashionOrder(colorCond, painted)[0].met).toBe(false);
    // 지우개 획이 없으면 같은 파란 획이 충분히 남아 통과한다
    const kept: FashionWorkPayload = { ...base, strokes: [{ color: 'blue', size: 0.05, pts: [[0.4, 0.5], [0.6, 0.5]] }] };
    expect(evaluateFashionOrder(colorCond, kept)[0].met).toBe(true);
  });

  it('장식(와펜)은 의상 영역 위에 놓였을 때만 조건을 충족한다', () => {
    const decoCond = [{ key: 'deco:star', label: '별 와펜 달기', icon: '⭐', value: true, hint: '' }];
    const inside: FashionWorkPayload = { ...base, decos: [{ id: 'star', x: 0.5, y: 0.52 }] };
    const outside: FashionWorkPayload = { ...base, decos: [{ id: 'star', x: 0.04, y: 0.04 }] };
    expect(evaluateFashionOrder(decoCond, inside)[0].met).toBe(true);
    expect(evaluateFashionOrder(decoCond, outside)[0].met).toBe(false);
    // 픽셀 측정 증거가 있으면 그 값을 따른다
    expect(
      evaluateFashionCondition(decoCond[0], inside, { source: 'pixels', decoOnCloth: [false] }),
    ).toBe(false);
    expect(
      evaluateFashionCondition(decoCond[0], outside, { source: 'pixels', decoOnCloth: [true] }),
    ).toBe(true);
  });
});

describe('P1 #6: 첫 직업에 맞는 첫 주문이 만들어진다', () => {
  it.each([
    ['florist', 'florist-first'],
    ['vet', 'vet-first'],
    ['fashion', 'fashion-first'],
    ['baker', 'baker-first'],
  ] as const)('%s 로 시작하면 첫 주문 템플릿이 %s', (jobId, tpl) => {
    const g = createInitialGame(1, '초록빛 마을', jobId, '하늘이', APP, 1_700_000_000_000);
    expect(playerJobIdOf(g)).toBe(jobId);
    expect(g.missions).toHaveLength(1);
    expect(g.missions[0].jobId).toBe(jobId);
    expect(g.missions[0].templateId).toBe(tpl);
    expect(firstOrderTemplateId(jobId)).toBe(tpl);
    expect(isFirstOrderDone(g)).toBe(false);
  });

  it('플로리스트로 시작해 첫 주문을 완료하면 그 직업의 첫 주문 완료로 집계된다', () => {
    const g = createInitialGame(1, '꽃잎 마을', 'florist', '루루', APP, 1_700_000_000_000);
    // 3차 개편 첫 주문은 꽃병 + 버터빛 튤립 2송이 — 새 꽃꽂이 페이로드로 완성한다
    const payload: FloristWorkPayload = buildFloristPayload({
      vessel: 'vase',
      vesselColor: 'cream',
      stems: [
        { flower: 'tulip', tint: 'butter', slot: 1, bloom: 3 },
        { flower: 'tulip', tint: 'butter', slot: 3, bloom: 3 },
      ],
      leaves: [],
      care: { water: 50, sun: 50, nutrient: 45 },
      trimmedLeaves: 2,
      ribbon: 'pink',
      card: 'heart',
    });
    const { data, result } = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '첫 꽃다발', payload } });
    expect(result.ok).toBe(true);
    expect(isFirstOrderDone(data)).toBe(true);
    expect(data.jobProgress.find((p) => p.jobId === 'florist')?.xp).toBe(20);
    // 다른 직업(baker-first)은 아직 완료되지 않았다
    expect(data.missions.some((m) => m.templateId === 'baker-first' && m.status === 'completed')).toBe(false);
  });

  it('완료 판정도 화분 포장지 오류를 따른다 (화분으로 포장지 주문 불가)', () => {
    const checks = evaluateConditionsForJob('florist', WRAP_COND, POT);
    expect(checks[0].met).toBe(false);
  });
});
