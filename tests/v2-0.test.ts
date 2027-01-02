import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  shortConditionLabel,
  orderChipText,
  BAKER_BUILD_TABS,
  BAKER_DECO_TABS,
  VET_MIX_TABS,
  BOUTIQUE_DYE_TABS,
  visibleTab,
  vetMixTabs,
  bakerNextBlockReason,
  vetNextBlockReason,
  boutiqueNextBlockReason,
  vetIconName,
  VET_INGREDIENT_ICON,
  VET_TAG_ICON,
  VET_FORM_ICON,
  VET_HEAT_ICON,
  VET_HEAT_FLAMES,
} from '../src/domain/v2';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const css = read('src/styles.css');
const baker = read('src/screens/BakerScreen.tsx');
const vet = read('src/screens/VetScreen.tsx');
const fashion = read('src/screens/FashionScreen.tsx');
const florist = read('src/screens/FloristScreen.tsx');

describe('v2.0 — 주문 조건 칩 문장', () => {
  it('조건 이름을 짧은 말로 줄인다', () => {
    expect(shortConditionLabel('3층으로 쌓기')).toBe('3층');
    expect(shortConditionLabel('분홍빛으로 염색')).toBe('분홍빛');
    expect(shortConditionLabel('말랑 젤리로 만들기')).toBe('말랑 젤리');
    expect(shortConditionLabel('단서: 기운 없음')).toBe('기운 없음');
    expect(shortConditionLabel('인삼 넣기')).toBe('인삼');
    expect(shortConditionLabel('리본 달기')).toBe('리본');
    expect(shortConditionLabel('위쪽에 별 와펜')).toBe('위쪽에 별 와펜');
    expect(shortConditionLabel('   ')).toBe('주문');
  });

  it('첫 미완 조건과 진행 수를 「딸기 크림 1/3」처럼 보여 준다', () => {
    const checks = [
      { label: '3층으로 쌓기', met: true },
      { label: '딸기 크림', met: false },
      { label: '딸기 속재료', met: false },
    ];
    expect(orderChipText(checks)).toBe('딸기 크림 1/3');
    expect(orderChipText([])).toBe('');
    expect(orderChipText([{ label: '인삼 넣기', met: true }, { label: '중불로 따뜻하게', met: true }])).toBe('주문 조건 2/2 · 다 맞았어');
  });
});

describe('v2.0 — 단계별 도구 탭 (지금 단계 도구만 펼침)', () => {
  it('직업별 탭 구성', () => {
    expect([...BAKER_BUILD_TABS]).toEqual(['tier', 'sponge', 'cream']);
    expect([...BAKER_DECO_TABS]).toEqual(['filling', 'icing', 'topping', 'dish']);
    expect([...VET_MIX_TABS]).toEqual(['ingredient', 'main', 'grind', 'heat']);
    expect([...BOUTIQUE_DYE_TABS]).toEqual(['base', 'fabric', 'dyeA', 'dyeB', 'mix']);
  });

  it('없는 탭이면 첫 탭으로 돌아가고, 동물병원은 재료가 없으면 주 재료 탭을 숨긴다', () => {
    expect(visibleTab('cream', BAKER_BUILD_TABS)).toBe('cream');
    expect(visibleTab('nope' as never, BAKER_BUILD_TABS)).toBe('tier');
    expect(visibleTab('main', vetMixTabs(0), 'ingredient')).toBe('ingredient');
    expect(vetMixTabs(0)).toEqual(['ingredient', 'grind', 'heat']);
    expect(vetMixTabs(2)).toEqual(['ingredient', 'main', 'grind', 'heat']);
  });
});

describe('v2.0 — 막혔을 때 한 가지 행동 문장', () => {
  it('빵집 — 3단계에서 주문 조건이 남았을 때만', () => {
    expect(bakerNextBlockReason(1, { unmet: 2 })).toBeNull();
    expect(bakerNextBlockReason(2, { unmet: 2 })).toBeNull();
    expect(bakerNextBlockReason(3, { unmet: 0 })).toBeNull();
    expect(bakerNextBlockReason(3, { unmet: 2 })).toBe('조건 2가지 남았어');
  });

  it('동물병원 — 관찰(단서)·조제(재료 2가지)·완성(주문 조건)', () => {
    expect(vetNextBlockReason('scan', { cluesLeft: 3, ingredients: 0, unmet: 3 })).toBe('단서 3곳 더 스캔');
    expect(vetNextBlockReason('scan', { cluesLeft: 1, ingredients: 0, unmet: 3 })).toBe('단서 한 곳 더 스캔');
    expect(vetNextBlockReason('scan', { cluesLeft: 0, ingredients: 0, unmet: 3 })).toBeNull();
    expect(vetNextBlockReason('mix', { cluesLeft: 0, ingredients: 0, unmet: 3 })).toBe('재료 두 가지 넣어');
    expect(vetNextBlockReason('mix', { cluesLeft: 0, ingredients: 1, unmet: 3 })).toBe('재료 하나 더 넣어');
    expect(vetNextBlockReason('mix', { cluesLeft: 0, ingredients: 2, unmet: 3 })).toBeNull();
    expect(vetNextBlockReason('result', { cluesLeft: 0, ingredients: 2, unmet: 1 })).toBe('조건 1가지 남았어');
    expect(vetNextBlockReason('result', { cluesLeft: 0, ingredients: 2, unmet: 0 })).toBeNull();
  });

  it('부티크 — 패치 한도·완성(주문 조건)', () => {
    expect(boutiqueNextBlockReason('dye', { decos: 0, maxDecos: 8, unmet: 2 })).toBeNull();
    expect(boutiqueNextBlockReason('deco', { decos: 7, maxDecos: 8, unmet: 2 })).toBeNull();
    expect(boutiqueNextBlockReason('deco', { decos: 8, maxDecos: 8, unmet: 2 })).toBe('장식 8개까지');
    expect(boutiqueNextBlockReason('runway', { decos: 1, maxDecos: 8, unmet: 2 })).toBe('조건 2가지 남았어');
    expect(boutiqueNextBlockReason('runway', { decos: 1, maxDecos: 8, unmet: 0 })).toBeNull();
  });
});

describe('v2.0 — 동물병원 OS 이모지 → 미니 SVG 아이콘', () => {
  it('재료 10종·효과 태그 5종·형태 4종·불 세기 4종 모두 아이콘 이름이 있다', () => {
    expect(Object.keys(VET_INGREDIENT_ICON)).toHaveLength(10);
    expect(Object.keys(VET_TAG_ICON)).toHaveLength(5);
    expect(Object.keys(VET_FORM_ICON)).toHaveLength(4);
    expect(Object.keys(VET_HEAT_ICON)).toEqual(['none', 'low', 'mid', 'high']);
    expect(VET_HEAT_FLAMES).toEqual({ none: 0, low: 1, mid: 2, high: 3 });
    expect(vetIconName('ingredient', 'ginseng')).toBe('sprout');
    expect(vetIconName('ingredient', '없는재료')).toBe('leaf');
    expect(vetIconName('tag', 'sleep')).toBe('moon');
    expect(vetIconName('form', 'jelly')).toBe('heart');
    expect(vetIconName('heat', 'none')).toBe('snowflake');
    expect(vetIconName('heat', 'mid')).toBe('flame');
    expect(vetIconName('symptom', 'tired')).toBe('coin');
  });

  it('쓰는 아이콘 이름은 모두 Icon.tsx 에 실제로 있다', () => {
    const icon = read('src/components/Icon.tsx');
    const names = new Set<string>([
      ...Object.values(VET_INGREDIENT_ICON),
      ...Object.values(VET_TAG_ICON),
      ...Object.values(VET_FORM_ICON),
      ...Object.values(VET_HEAT_ICON),
      'caretDown',
      'snowflake',
    ]);
    for (const n of names) expect(icon).toContain(`'${n}'`);
  });

  it('동물병원 화면은 재료·불·효과에서 이모지를 쓰지 않고 아이콘을 쓴다', () => {
    expect(vet).toContain('vetIconName(');
    expect(vet).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    expect(vet).not.toContain('ing.emoji');
    expect(vet).not.toContain('h.emoji');
    expect(vet).not.toContain('sym.emoji');
    expect(vet).not.toContain('🔍');
  });
});

describe('v2.0 — 꽃집 파일럿 보정', () => {
  it('꽃 칩 4종은 같은 분홍 점이 아니라 고른 색이 입혀진 실제 꽃 썸네일을 보여 준다', () => {
    expect(florist).toContain("floristFlowerSpriteUrl('bloom', f.id, selectedTint)");
    expect(florist).toContain('className="flo-flower-thumb"');
    expect(florist).not.toContain('flo-flower-dot');
    expect(css).toContain('.flo-pick img {');
  });

  it("색 토글은 '색 · 분홍 ▾' 색상 선택 버튼 — 다섯 번째 꽃처럼 보이지 않는다", () => {
    expect(florist).toContain('className="flo-tint-kicker">색 ·</span>');
    expect(florist).toContain('<Icon name="caretDown"');
    expect(florist).toContain('flo-tint-name');
    expect(css).toContain('.flo-current-tint .flo-tint-kicker {');
    expect(css).toContain('.flo-tint-caret.up {');
  });

  it('색상표는 한 줄(가로 스크롤)로 열려 무대를 많이 가리지 않는다', () => {
    const i = css.indexOf('.flo-tint-palette {');
    const block = css.slice(i, css.indexOf('}', i));
    expect(block).toContain('flex-wrap: nowrap;');
    expect(block).toContain('overflow-x: auto;');
  });
});

describe('v2.0 — 빵집 · 동물병원 · 부티크 작업대 정리', () => {
  it('왼쪽 사이드 패널·반복 설명을 걷어내고 전용 스코프를 쓴다', () => {
    for (const [src, cls] of [
      [baker, 'baker-v2'],
      [vet, 'vet-v2'],
      [fashion, 'boutique-v2'],
    ] as const) {
      expect(src).toContain(cls);
      expect(src).not.toContain('className="order-panel');
      expect(src).not.toContain('free-ribbon');
      expect(src).not.toContain('나의 상상');
      expect(src).not.toContain('무엇이든');
      expect(src).not.toContain("'자유 창작'");
    }
    expect(baker).not.toContain('아직 텅 빈');
    expect(vet).not.toContain('아직 텅 빈');
  });

  it('상단 바 — [← 사용자 가게 이름]·단계 표시·되돌리기·더보기', () => {
    for (const [src, job, undo, more] of [
      [baker, 'baker', 'baker-undo-btn', 'baker-more-btn'],
      [vet, 'vet', 'vet-undo-btn', 'vet-more-btn'],
      [fashion, 'fashion', 'fashion-undo-btn', 'fashion-more-btn'],
    ] as const) {
      expect(src).toContain(`data-testid="${job}-back-btn"`);
      expect(src).toContain('const shopName = getShopName(');
      expect(src).toContain('<span>{shopName}</span>');
      expect(src).toContain('<ol className="v2-steps"');
      expect(src).toContain(`data-testid="${undo}"`);
      expect(src).toContain(`data-testid="${more}"`);
      expect(src).toContain('jobLabel={shopName}');
    }
  });

  it('주문 중에는 콤팩트 조건 칩이 있고, 탭하면 전체 주문을 본다', () => {
    expect(baker).toContain('data-testid="baker-order-chip"');
    expect(baker).toContain('testId="baker-order-modal"');
    expect(vet).toContain('data-testid="vet-order-chip"');
    expect(vet).toContain('testId="vet-order-modal"');
    expect(fashion).toContain('data-testid="fa-order-chip"');
    expect(fashion).toContain('testId="fa-order-modal"');
    for (const src of [baker, vet, fashion]) expect(src).toContain('orderChipText(');
  });

  it('하단 크림 트레이 1장 — 단계별 도구 탭과 막힘 문장', () => {
    expect(baker).toContain('data-testid="baker-tray"');
    expect(vet).toContain('data-testid="vet-tray"');
    expect(fashion).toContain('data-testid="fa-tray"');
    expect(baker).toContain('data-testid="baker-block-hint"');
    expect(vet).toContain('data-testid="vet-block-hint"');
    expect(fashion).toContain('data-testid="fa-block-hint"');
    expect(baker).toContain('bakerNextBlockReason(');
    expect(vet).toContain('vetNextBlockReason(');
    expect(fashion).toContain('boutiqueNextBlockReason(');
  });

  it('v2 스타일은 세 화면의 전용 스코프 안에서만 적용된다', () => {
    expect(css).toContain('.baker-v2 .baker-stage-wrap,\n.vet-v2 .baker-stage-wrap,\n.boutique-v2 .baker-stage-wrap {');
    expect(css).toContain('.vet-v2 .baker-stage-wrap,');
    expect(css).toContain('.boutique-v2 .baker-body {');
    expect(css).toContain('.baker-v2 .btn-primary,');
    // 다른 직업 공용 규칙은 손대지 않았다
    expect(css).toContain('.artist-screen .order-panel,\n  .composer-screen .order-panel {');
    expect(css).toContain('.bstep-label-full { display: none; }');
  });

  it('주요 버튼은 44×44 이상 — 탭·칩·다음 버튼·되돌리기', () => {
    for (const sel of ['.v2-tray-tab {', '.v2-pick {', '.v2-ghost-btn {', '.v2-round-btn {', '.v2-order-chip {']) {
      const i = css.indexOf(sel);
      expect(i).toBeGreaterThan(0);
      expect(css.slice(i, css.indexOf('}', i))).toContain('min-height: 44px;');
    }
    const next = css.indexOf('.v2-next-btn,\n.v2-complete-btn {');
    expect(next).toBeGreaterThan(0);
    expect(css.slice(next, css.indexOf('}', next))).toContain('min-height: 46px;');
    expect(css).toContain('.v2-tray-tab {\n  min-height: 44px;\n  min-width: 44px;');
    expect(css).toContain('.v2-pick {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  min-height: 44px;\n  min-width: 44px;');
    // v1.3 꽃집 트레이 버튼도 낮은 화면에서 44px 유지
    expect(css).toContain('.florist-v13 .flo-current-tint {\n    min-height: 44px;\n  }');
  });

  it('되돌리기 — 편집을 되돌리고 더보기로 비우기를 수납한다', () => {
    expect(baker).toContain('const undoLast = () => {');
    expect(baker).toContain('data-testid="baker-clear-btn"');
    expect(baker).toContain('data-testid="baker-quick-btn"');
    expect(vet).toContain('data-testid="vet-clear-btn"');
    expect(vet).toContain('data-testid="vet-quick-btn"');
    expect(vet).toContain('data-testid="vet-codex-btn"');
    expect(fashion).toContain('data-testid="fa-clear-btn"');
    expect(fashion).toContain('data-testid="fa-quick-btn"');
  });

  it('동물병원 도감 제목도 사용자 가게 이름을 쓴다', () => {
    expect(vet).toContain('<CodexModal open={codexOpen} codex={codex} onClose={() => setCodexOpen(false)} shopName={shopName} />');
    const codex = read('src/components/CodexModal.tsx');
    expect(codex).toContain('title={`${shopName || "몽글 동물병원"} 도감`}');
  });

  it('버전 — package.json 은 두 자리 2.0, README 머리글도 v2.0', () => {
    expect(JSON.parse(read('package.json')).version).toBe('2.2');
    expect(read('README.md').split('\n')[0]).toContain('v2.2');
  });
});
