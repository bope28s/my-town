import { describe, expect, it } from 'vitest';
import { josa, withJosa } from '../src/domain/josa';
import { CREAM_LAYOUT, creamPlacement } from '../src/render/pastry';
import { activityDraftKey } from '../src/store/gameStore';

describe('조사 자동 선택 (을/를 · 으로/로)', () => {
  it('받침 유무에 따라 을/를을 고른다', () => {
    expect(withJosa('케이크 진열대')).toBe('케이크 진열대를');
    expect(withJosa('별')).toBe('별을');
    expect(withJosa('꽃무늬 러그')).toBe('꽃무늬 러그를'); // ㄱ 받침
    expect(withJosa('소파')).toBe('소파를');
    expect(withJosa('장미 화분')).toBe('장미 화분을');
  });

  it('숫자·영문·닫는 따옴표 뒤에서도 자연스럽다', () => {
    expect(josa('슬롯 1', '을/를')).toBe('을'); // 일
    expect(josa('슬롯 2', '을/를')).toBe('를'); // 이
    expect(josa('슬롯 3', '을/를')).toBe('을'); // 삼
    expect(josa('slot A', '을/를')).toBe('를');
    expect(josa('「달콤 베이커리」', '을/를')).toBe('를');
  });

  it('으로/로는 ㄹ 받침과 받침 없음에서 로', () => {
    expect(josa('달콤 베이커리', '으로/로')).toBe('로');
    expect(josa('서울', '으로/로')).toBe('로');
    expect(josa('초코 크림', '으로/로')).toBe('으로');
    expect(josa('하얀 빵', '으로/로')).toBe('으로');
  });
});

describe('쿠키 모양별 크림 배치', () => {
  it('모든 모양이 정의되어 있고 하트·별은 원형보다 작게 들어간다', () => {
    for (const s of ['cookie', 'toast', 'heart', 'star'] as const) {
      expect(CREAM_LAYOUT[s].w).toBeGreaterThan(0.6);
      expect(CREAM_LAYOUT[s].w).toBeLessThanOrEqual(1);
    }
    expect(CREAM_LAYOUT.heart.w).toBeLessThan(CREAM_LAYOUT.cookie.w);
    expect(CREAM_LAYOUT.star.w).toBeLessThan(CREAM_LAYOUT.heart.w);
  });

  it('creamPlacement 는 쿠키 중심 기준으로 같은 값을 돌려준다 (작업대·완성·앨범 공용)', () => {
    const cp = creamPlacement('heart', 100, 100, 200);
    expect(cp.cx).toBeCloseTo(100 + CREAM_LAYOUT.heart.dx * 200);
    expect(cp.cy).toBeCloseTo(100 + CREAM_LAYOUT.heart.dy * 200);
    expect(cp.w).toBeCloseTo(200 * CREAM_LAYOUT.heart.w);
  });
});

describe('작업 초안 키', () => {
  it('직업·모드·주문·원본으로 키가 결정된다', () => {
    expect(activityDraftKey('fashion', { mode: 'order', missionId: 'm1', seedWorkId: null })).toBe('fashion|order|m1|');
    expect(activityDraftKey('baker', { mode: 'free', missionId: null, seedWorkId: 'w9' })).toBe('baker|free|free|w9');
    expect(activityDraftKey('vet', null)).toBeNull();
  });
});
