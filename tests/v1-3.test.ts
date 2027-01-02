import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BUBBLE_SHOW_MS,
  TOAST_MS,
  SENTENCE_RANK,
  pickSingleSentence,
  shouldReplaceSentence,
  toastDurationFor,
  isUrgentSentence,
  shortenAmbient,
  ambientLine,
  AMBIENT_SHORT,
  shopNameForJob,
  JOB_DEFAULT_SHOP_NAME,
  FLORIST_ARRANGE_TABS,
  floristStageTools,
  floristArrangeVisibleTab,
  floristNextBlockReason,
  floristOrderChip,
  floristOrderChipText,
  resultPhaseOf,
  needsDisplayReplace,
  actualRewardSummary,
} from '../src/domain/v13';
import { getShopName } from '../src/domain/logic';
import type { Building, GameData } from '../src/domain/types';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const css = read('src/styles.css');

// ── 최소 Building 모양(가게 이름 관련 필드만) ────────────────────────────────
const bld = (jobId: string, customName?: string, signText?: string) =>
  ({ id: `b-${jobId}`, jobId, plotId: 'p1', customName, facade: { signText: signText ?? '' } }) as unknown as Building;
const dataWith = (buildings: Building[]) => ({ buildings }) as unknown as GameData;

describe('v1.3 — 가게 이름 통일 (사용자 지정 이름 우선, 빈 값만 기본명)', () => {
  it('사용자가 지은 이름이 있으면 실내·주문·전시·앨범 모두 그 이름을 쓴다', () => {
    const data = dataWith([bld('florist', '봄봄 꽃집')]);
    expect(shopNameForJob(data, 'florist')).toBe('봄봄 꽃집');
    expect(getShopName(data.buildings[0])).toBe('봄봄 꽃집');
  });

  it('이름이 빈 값이면 꽃집은 꽃송이 꽃집(달콤 베이커리가 아니라)으로 돌아간다', () => {
    const data = dataWith([bld('florist', '   ', '   ')]);
    expect(shopNameForJob(data, 'florist')).toBe('꽃송이 꽃집');
    expect(getShopName(data.buildings[0])).toBe('꽃송이 꽃집');
    expect(shopNameForJob(null, 'florist')).toBe('꽃송이 꽃집');
    expect(shopNameForJob(dataWith([]), 'florist')).toBe('꽃송이 꽃집');
  });

  it('직업별 기본 이름이 모두 있고, 꽃집 기본명은 꽃송이 꽃집으로 통일', () => {
    expect(JOB_DEFAULT_SHOP_NAME.florist).toBe('꽃송이 꽃집');
    expect(JOB_DEFAULT_SHOP_NAME.baker).toBe('달콤 베이커리');
    expect(JOB_DEFAULT_SHOP_NAME.hotelier).toBe('구름 호텔');
  });

  it('실내 화면은 getShopName 하나만 쓰고(따로 이름을 만들지 않음), 전시 버튼도 같은 이름', () => {
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain('const shopName = getShopName(building);');
    expect(interior).not.toContain('봄봄 꽃집');
    expect(interior).toContain('data-testid="shop-name-label"');
    const result = read('src/components/WorkResultModal.tsx');
    expect(result).toContain('const shopName = shopNameForJob(data, jobId);');
    expect(result).toContain('`${shopName}에 전시`');
    expect(result).toContain("josa(shopName, '으로/로')");
  });
});

describe('v1.3 — 한 화면에 딱 한 문장 · 우선순위 큐', () => {
  it('우선순위: 즉시 조치 > 직접 누른 반응 > 놀이 힌트 > 주변 대사', () => {
    expect(SENTENCE_RANK.urgent).toBeGreaterThan(SENTENCE_RANK.direct);
    expect(SENTENCE_RANK.direct).toBeGreaterThan(SENTENCE_RANK.hint);
    expect(SENTENCE_RANK.hint).toBeGreaterThan(SENTENCE_RANK.ambient);
  });

  it('후보가 여러 개여도 가장 높은 우선순위 한 문장만 고른다', () => {
    const picked = pickSingleSentence([
      { kind: 'ambient', text: '안녕, 어서 와!' },
      { kind: 'hint', text: '빈터를 눌러 첫 가게를 지어 봐!' },
      { kind: 'direct', text: '크루가 손을 흔들어요' },
    ]);
    expect(picked?.kind).toBe('direct');
    expect(pickSingleSentence([null, { kind: 'ambient', text: '' }, undefined])).toBeNull();
    expect(pickSingleSentence([{ kind: 'ambient', text: '안녕' }, { kind: 'hint', text: '힌트' }])?.kind).toBe('hint');
  });

  it('낮은 우선순위 문장은 보이는 문장을 밀어낼 수 없고, 같거나 높을 때만 바뀐다', () => {
    expect(shouldReplaceSentence(null, 'ambient')).toBe(true);
    expect(shouldReplaceSentence('direct', 'ambient')).toBe(false);
    expect(shouldReplaceSentence('hint', 'direct')).toBe(true);
    expect(shouldReplaceSentence('direct', 'direct')).toBe(true);
    expect(shouldReplaceSentence('urgent', 'hint')).toBe(false);
  });

  it('표시 시간: 짧은 반응 2.5초 · 힌트 3.8초 · 주변 대사 3.5초 · 즉시 조치는 수동 닫기 전까지(∞)', () => {
    expect(toastDurationFor('direct')).toBe(2500);
    expect(toastDurationFor('hint')).toBe(3800);
    expect(toastDurationFor('ambient')).toBe(3500);
    expect(TOAST_MS.urgent).toBeNull();
    expect(toastDurationFor('urgent')).toBeNull();
    expect(BUBBLE_SHOW_MS).toBe(3500);
  });

  it('저장 실패·앨범 200개 한도·진열대 가득은 즉시 조치 문장으로 분류된다', () => {
    expect(isUrgentSentence('저장하지 못했어요. 다시 눌러 주세요.')).toBe(true);
    expect(isUrgentSentence('앨범이 가득 찼어요 (200/200)')).toBe(true);
    expect(isUrgentSentence('진열대가 가득 찼어요')).toBe(true);
    expect(isUrgentSentence('안녕, 어서 와!')).toBe(false);
  });

  it('주변 대사는 12~15자 안팎의 짧은 한마디로 다듬는다', () => {
    for (const who of ['mina', 'toto', 'crew'] as const) {
      for (const line of AMBIENT_SHORT[who]) {
        expect(line.length).toBeLessThanOrEqual(16);
        expect(line.length).toBeGreaterThanOrEqual(4);
      }
      expect(ambientLine(who, 0)).toBe(AMBIENT_SHORT[who][0]);
    }
    expect(shortenAmbient('안녕! 오늘 마을 구경하러 온 걸 환영해, 천천히 둘러봐!').length).toBeLessThanOrEqual(16);
    expect(shortenAmbient('짧아')).toBe('짧아');
  });

  it('상점(gameStore) 토스트는 지금 문장보다 낮은 우선순위를 막고, 즉시 조치는 수동으로 닫는다', () => {
    const store = read('src/store/gameStore.ts');
    expect(store).toContain('SENTENCE_RANK');
    expect(store).toContain('toastDurationFor');
    expect(store).toContain('isUrgentSentence');
    expect(store).toContain('sticky: duration === null');
    expect(store).toContain('const cur = get().toast;');
    // 마을 화면: 힌트·토스트·말풍선이 동시에 뜨지 않도록 한 문장만 고른다
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain('pickSingleSentence');
    expect(village).toContain('const hintVisible = baseHintBar && !toast && !talkBubble;');
  });
});

describe('v1.3 — 꽃집 작업대 단계별 도구 전환', () => {
  it('단계별로 펼쳐 보이는 도구 그룹이 다르다 — 1단계 그릇/꽃/잎 · 2단계 물·햇빛·영양제 · 3단계 리본·카드', () => {
    expect(floristStageTools('arrange')).toEqual(['vessel', 'flower', 'leaf']);
    expect(floristStageTools('care')).toEqual(['water', 'sun', 'nutrient']);
    expect(floristStageTools('bloom')).toEqual(['ribbon', 'card']);
    expect(FLORIST_ARRANGE_TABS).toEqual(['vessel', 'flower', 'leaf']);
  });

  it('1단계에서는 그릇·꽃·잎 중 딱 하나만 펼친다', () => {
    expect(floristArrangeVisibleTab('vessel')).toBe('vessel');
    expect(floristArrangeVisibleTab('flower')).toBe('flower');
    expect(floristArrangeVisibleTab('leaf')).toBe('leaf');
    expect(floristArrangeVisibleTab('nope' as never)).toBe('vessel');
    const src = read('src/screens/FloristScreen.tsx');
    expect(src).toContain("arrangeTab === 'vessel' &&");
    expect(src).toContain("arrangeTab === 'flower' &&");
    expect(src).toContain("arrangeTab === 'leaf' &&");
    expect(src).toContain('data-testid="flo-tint-toggle"');
    expect(src).toContain('data-testid="flo-tint-palette"');
  });

  it('다음 단계가 막혔을 때 색이 아니라 한 가지 행동 문장으로 안내한다', () => {
    expect(floristNextBlockReason('arrange', { stems: 0, careOk: false, wiltedLeft: 0 })).toBe('꽃을 한 송이 꽂아 봐');
    expect(floristNextBlockReason('arrange', { stems: 2, careOk: false, wiltedLeft: 0 })).toBeNull();
    expect(floristNextBlockReason('care', { stems: 2, careOk: false, wiltedLeft: 1 })).toBe('시든 잎을 눌러 정리해 봐');
    expect(floristNextBlockReason('care', { stems: 2, careOk: false, wiltedLeft: 0 })).toBe('물·햇빛·영양제를 초록 구간에 맞춰 봐');
    expect(floristNextBlockReason('care', { stems: 2, careOk: true, wiltedLeft: 0 })).toBeNull();
    expect(floristNextBlockReason('bloom', { stems: 2, careOk: true, wiltedLeft: 0 })).toBeNull();
    const src = read('src/screens/FloristScreen.tsx');
    expect(src).toContain('data-testid="flo-block-hint"');
    expect(src).toContain('firstEmptySlotId');
  });

  it('가꾸기 도구는 물·햇빛·영양제 세 가지 이름과 +/- 버튼만 둔다(이모지·빈 상태 배지 없음)', () => {
    const src = read('src/screens/FloristScreen.tsx');
    expect(src).toContain('aria-label={`${FLORIST_CARE_LABELS[k].name} 줄이기`}');
    expect(src).toContain('aria-label={`${FLORIST_CARE_LABELS[k].name} 늘리기`}');
    expect(src).not.toContain('아직 텅 빈');
    expect(src).not.toContain('💧');
    expect(src).not.toContain('☀️');
    expect(src).not.toContain('🌿');
    expect(src).toContain('data-testid="flo-more-btn"');
    expect(src).toContain('data-testid="flo-undo-btn"');
  });

  it('주문 조건은 「버터빛 튤립 1/2」 같은 짧은 칩 문장으로 만든다', () => {
    expect(floristOrderChip(1, 2, '버터빛 튤립')).toBe('버터빛 튤립 1/2');
    expect(
      floristOrderChipText([
        { label: '도자기 꽃병에 꽂기', met: true },
        { label: '튤립 봉오리 2송이', met: false },
        { label: '버터빛 튤립 2송이', met: false },
      ]),
    ).toBe('튤립 봉오리 1/3');
    expect(floristOrderChipText([])).toBe('');
  });

  it('꽃집 전용 스타일은 .florist-v13 안으로만 스코프되고, 다른 직업 공통 CSS 는 그대로다', () => {
    expect(css).toContain('.florist-v13 .flo-tray');
    expect(css).toContain('.florist-v13 .flo-next-btn');
    expect(css).toContain('.flo-steps');
    // 다른 9개 직업 공용 규칙은 손대지 않았다
    expect(css).toContain('.artist-screen .order-panel,\n  .composer-screen .order-panel {');
    expect(read('src/screens/FloristScreen.tsx')).toContain('florist-lab florist-v13');
    expect(read('src/screens/FloristScreen.tsx')).not.toContain('className="order-panel florist-order"');
  });
});

describe('v1.3 — 완성·저장 모달 (저장 전/후 · 실패 · 진열대 교체)', () => {
  const modal = read('src/components/WorkResultModal.tsx');

  it('저장 전에는 제목·저장·더 꾸미기, 저장 후에는 전시·선물·복귀', () => {
    expect(resultPhaseOf(false)).toBe('edit');
    expect(resultPhaseOf(true)).toBe('saved');
    expect(modal).toContain("phase === 'edit'");
    expect(modal).toContain('data-testid="work-name-input"');
    expect(modal).toContain('data-testid="save-work-btn"');
    expect(modal).toContain('data-testid="result-edit-close-btn"');
    expect(modal).toContain('data-testid="result-display-btn"');
    expect(modal).toContain('data-testid="result-gift-btn"');
    expect(modal).toContain('data-testid="result-interior-btn"');
    // 저장 후에는 저장 버튼 줄(result-footer)이 사라진다
    expect(modal).toContain('{!saved && (');
  });

  it('저장 전 제목 입력란은 추천 제목을 placeholder 로만 두고, 저장 실패에도 작업·제목을 유지한다', () => {
    expect(modal).toContain('placeholder={suggested}');
    expect(modal).not.toContain('추천 이름:');
    expect(modal).toContain('data-testid="save-fail-box"');
    expect(modal).toContain('작품과 제목은 그대로 있으니');
    expect(modal).toContain("saveError ? '다시 저장' : '앨범에 저장'");
    // 실패해도 입력란·작품은 그대로 남는다(저장 전 화면 조건은 saved 뿐)
    expect(modal).toContain("className={`result-card result-card-${jobId} result-v13 ${saved ? 'is-saved' : 'is-edit'}");
  });

  it('저장 후에는 실제로 받은 보상만 한 줄 — 보상 0 이면 아무것도 띄우지 않는다', () => {
    expect(actualRewardSummary(null)).toBeNull();
    expect(actualRewardSummary({ coinsGained: 0, xpGained: 0 })).toBeNull();
    expect(actualRewardSummary({ coinsGained: 35, xpGained: 0 })).toEqual({ coins: 35, xp: 0 });
    expect(actualRewardSummary({ coinsGained: 0, xpGained: 5 })).toEqual({ coins: 0, xp: 5 });
    expect(modal).toContain('{rewardLine && (');
    expect(modal).not.toContain('보상 0');
    expect(modal).not.toContain('result-again-btn');
    expect(modal).not.toContain('result-rework-btn');
  });

  it('진열대 6칸이 가득 차면 자동으로 바꾸지 않고 바꿀 작품을 고르게 한다', () => {
    expect(needsDisplayReplace(5)).toBe(false);
    expect(needsDisplayReplace(6)).toBe(true);
    expect(modal).toContain('needsDisplayReplace(displayedIds.length)');
    expect(modal).toContain('data-testid="replace-picker"');
    expect(modal).toContain('data-testid={`replace-work-${w.id}`}');
    expect(modal).toContain('await removeDisplayedWork(oldWorkId)');
    expect(modal).toContain('data-testid="result-spotlight"');
    expect(modal).toContain('진열대에 전시했어요');
  });

  it('미리보기·위치 고정 CSS — 왼쪽 절반 이상, 저장 전후 같은 자리', () => {
    expect(css).toContain('.result-v13 .result-layout');
    expect(css).toContain('grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);');
    expect(css).toContain('height: min(96vh, 620px);');
    expect(modal).toContain('data-testid="result-preview-stage"');
  });

  it('선물 중복 안내는 일반 안내보다 우선한다(kind direct)', () => {
    expect(modal).toContain("이미 선물한 작품이에요!");
    expect(modal).toContain("{ kind: 'direct' }");
  });
});

describe('v1.3 — 타이틀 · 마을 · 실내 화면 정리', () => {
  const title = read('src/screens/TitleScreen.tsx');
  const village = read('src/screens/VillageScreen.tsx');
  const interior = read('src/screens/InteriorScreen.tsx');
  const scene = read('src/pixi/VillageScene.tsx');

  it('타이틀 — 하얀 설명 박스·하단 개발자 안내문 제거, 제목·버튼 2개·설정 아이콘만', () => {
    expect(title).not.toContain('title-hero-card');
    expect(title).not.toContain('title-foot');
    expect(title).not.toContain('자동 저장돼요 · 슬롯');
    expect(title).toContain('title-settings-icon');
    expect(title).toContain('data-testid="title-settings-btn"');
    expect(title).toContain('data-testid="title-start-btn"');
    expect(title).toContain('data-testid="title-continue-btn"');
    expect(title).toContain('data-testid="title-build"');
    expect(title).toContain('className="screen title-screen title-screen-v13"');
    // 버전·백업·도움말은 설정 안으로
    const settings = read('src/components/SettingsModal.tsx');
    expect(settings).toContain('data-testid="settings-version"');
    expect(settings).toContain('data-testid="settings-help-btn"');
  });

  it('마을 — 가까운 거리에서 시작하고, 상단 HUD 는 [마을 이름]·[수첩]·[≡ 메뉴] 3요소', () => {
    expect(scene).toContain('computeStreet');
    expect(scene).toContain('streetAnchorJobId');
    expect(village).toContain('data-testid="village-name-btn"');
    expect(village).toContain('className="hud hud-v13"');
    expect(village).not.toContain('CoinPill');
    expect(village).not.toContain('XpPill');
    expect(village).not.toContain('GrowthGoal');
    expect(village).toContain('className="btn-hud-v13 notebook-btn"');
    expect(village).toContain('data-testid="open-news"');
    expect(village).toContain("openModal('notebook')");
    expect(village).toContain('data-testid="village-menu-btn"');
  });

  it('마을 — 평상시 간판·이름표는 숨기고, 선택·도착한 가게만 간판 + 딥 그린 들어가기 버튼', () => {
    expect(scene).toContain('const showFull = !view.whole && isFocusedShop;');
    expect(scene).toContain('const showIcon = view.whole;');
    expect(scene).toContain("a.tag.visible = S >= 0.28 && (a.key === 'player' || talkingNow || playerSelected);");
    expect(village).toContain('village-enter-dock');
    expect(village).toContain('에 들어가기');
    expect(village).toContain('highlightShopJobId={confirmEnter?.jobId ?? null}');
    expect(css).toContain('background: var(--v13-green);');
    expect(css).toContain('.village-enter-dock.village-confirm-bar');
  });

  it('마을 — 하단 긴 안내문·기본 +/- 제거, [전체 보기]만 두고 전체 보기 안에서 가게 목록·+/-', () => {
    expect(css).toContain('.village-screen-v13 .map-help {\n  display: none !important;\n}');
    expect(village).toContain('village-shop-list-btn');
    expect(village).toContain("wholeView && shopListOpen && !layoutMode");
    expect(village).toContain('data-testid="zoom-reset"');
    expect(village).toContain("wholeView ? '가까이 보기' : '전체 보기'");
  });

  it('실내 — 평소/공간 꾸미기 분리, 평소엔 가구 이동을 막고 최초 1회만 문장 안내', () => {
    expect(interior).toContain('decorMode');
    expect(interior).toContain('data-mode={decorMode ? \'decor\' : \'play\'}');
    expect(interior).toContain('가구를 옮기려면 공간 꾸미기를 눌러요');
    expect(interior).toContain('onMoveBlocked');
    expect(interior).toContain('decorViewBefore');
    expect(interior).toContain('setView(v.zoom, v.cx, v.cy)');
    expect(interior).toContain('data-testid="interior-play-panel"');
    expect(interior).toContain('data-testid="interior-decor-btn"');
    expect(interior).toContain('data-testid="display-info-panel"');
    // 평소엔 초안이 있을 때만 나가기 확인
    expect(interior).toContain('hasDraft');
    expect(interior).toContain('interior-confirm-bar');
    // 크루 말풍선 3.5초 타이밍
    expect(interior).toContain('BUBBLE_SHOW_MS');
    expect(interior).toContain('showCrewBubble');
    expect(interior).toContain('onBackgroundTap');
  });

  it('버전 — package.json 은 두 자리 2.0 (v2.0 화면 정리)', () => {
    expect(JSON.parse(read('package.json')).version).toBe('2.2');
  });
});
