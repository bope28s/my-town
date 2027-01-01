import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  STARGAZER_S1_TABS,
  STARGAZER_S3_TABS,
  STARGAZER_TAB_LABEL,
  stargazerNextBlockReason,
  TEACHER_S1_TABS,
  TEACHER_S2_TABS,
  TEACHER_S3_TABS,
  TEACHER_TAB_LABEL,
  TEACHER_EVENT_ICON,
  teacherEventIcon,
  teacherNextBlockReason,
  HOTELIER_S1_TABS,
  HOTELIER_S2_TABS,
  HOTELIER_S3_TABS,
  HOTELIER_TAB_LABEL,
  hotelierNextBlockReason,
  shortConditionLabel,
  orderChipText,
  visibleTab,
} from '../src/domain/v2';
import { STARGAZER_VESSELS, STARGAZER_BEADS, STARGAZER_RIBBONS, STARGAZER_CHARMS, STARGAZER_CONSTELLATIONS } from '../src/data/stargazer';
import { TEACHER_HEROES, TEACHER_PLACES, TEACHER_EVENTS, TEACHER_COVERS, TEACHER_RIBBONS, TEACHER_STICKERS } from '../src/data/teacher';
import { HOTELIER_THEMES, HOTELIER_BEDDINGS, HOTELIER_LIGHTS, HOTELIER_SPOTS, HOTELIER_PROPS, HOTELIER_CARDS, HOTELIER_SEALS, HOTELIER_GIFTS } from '../src/data/hotelier';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const css = read('src/styles.css');
const stargazer = read('src/screens/StargazerScreen.tsx');
const teacher = read('src/screens/TeacherScreen.tsx');
const hotelier = read('src/screens/HotelierScreen.tsx');
const icon = read('src/components/Icon.tsx');
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

describe('v2.0 배치3 — 별지기·교사·호텔리어 단계별 도구 탭', () => {
  it('별지기 — 1단계 초점·밤하늘, 3단계 그릇·구슬·리본·참', () => {
    expect([...STARGAZER_S1_TABS]).toEqual(['focus', 'tone']);
    expect([...STARGAZER_S3_TABS]).toEqual(['vessel', 'bead', 'ribbon', 'charm']);
    expect(STARGAZER_TAB_LABEL).toEqual({ focus: '초점', tone: '밤하늘', vessel: '그릇', bead: '구슬', ribbon: '리본', charm: '참' });
    // 2단계(별 잇기)에는 탭이 없다 — 탭 목록에 넣지 않는다
    expect([...STARGAZER_S1_TABS, ...STARGAZER_S3_TABS]).not.toContain('connect');
    expect(visibleTab('focus' as never, [...STARGAZER_S3_TABS])).toBe('vessel');
  });

  it('교사 — 1단계 주인공·장소·사건 / 2단계 컷·스티커·말풍선 / 3단계 표지·제목·리본·표지 스티커', () => {
    expect([...TEACHER_S1_TABS]).toEqual(['hero', 'place', 'event']);
    expect([...TEACHER_S2_TABS]).toEqual(['cut', 'sticker', 'bubble']);
    expect([...TEACHER_S3_TABS]).toEqual(['cover', 'title', 'ribbon', 'coverSticker']);
    expect(TEACHER_TAB_LABEL).toEqual({
      hero: '주인공', place: '장소', event: '사건',
      cut: '컷', sticker: '스티커', bubble: '말풍선',
      cover: '표지', title: '제목', ribbon: '리본', coverSticker: '표지 스티커',
    });
    expect(visibleTab('bubble' as never, [...TEACHER_S3_TABS])).toBe('cover');
  });

  it('호텔리어 — 1단계 테마·침구·조명 / 2단계 자리·내 작품·소품 / 3단계 카드·리본·기프트', () => {
    expect([...HOTELIER_S1_TABS]).toEqual(['theme', 'bedding', 'light']);
    expect([...HOTELIER_S2_TABS]).toEqual(['spot', 'work', 'prop']);
    expect([...HOTELIER_S3_TABS]).toEqual(['card', 'seal', 'gift']);
    expect(HOTELIER_TAB_LABEL).toEqual({
      theme: '테마', bedding: '침구', light: '조명',
      spot: '자리', work: '내 작품', prop: '소품',
      card: '카드', seal: '리본', gift: '기프트',
    });
    for (const t of [...HOTELIER_S1_TABS, ...HOTELIER_S2_TABS, ...HOTELIER_S3_TABS]) {
      expect(HOTELIER_TAB_LABEL[t].length, t).toBeGreaterThan(0);
      expect(HOTELIER_TAB_LABEL[t].length, t).toBeLessThanOrEqual(5);
    }
  });
});

describe('v2.0 배치3 — 막혔을 때 한 가지 행동 문장', () => {
  it('별지기 — 초점 100% · 별 잇기 · 주문 조건', () => {
    expect(stargazerNextBlockReason(1, { focused: false, edgesLeft: 5, unmet: 2 })).toBe('초점 다이얼을 맞춰 선명하게 해 줘');
    expect(stargazerNextBlockReason(1, { focused: true, edgesLeft: 5, unmet: 2 })).toBeNull();
    expect(stargazerNextBlockReason(2, { focused: true, edgesLeft: 3, unmet: 2 })).toBe('별을 이어 선을 완성해');
    expect(stargazerNextBlockReason(2, { focused: true, edgesLeft: 0, unmet: 2 })).toBeNull();
    expect(stargazerNextBlockReason(3, { focused: true, edgesLeft: 0, unmet: 1 })).toBe('조건 1가지 남았어');
    expect(stargazerNextBlockReason(3, { focused: true, edgesLeft: 0, unmet: 0 })).toBeNull();
  });

  it('교사 — 스티커·말풍선 · 주문 조건', () => {
    expect(teacherNextBlockReason(1, { decorated: false, unmet: 2 })).toBeNull();
    expect(teacherNextBlockReason(2, { decorated: false, unmet: 2 })).toBe('스티커와 말풍선을 넣어');
    expect(teacherNextBlockReason(2, { decorated: true, unmet: 2 })).toBeNull();
    expect(teacherNextBlockReason(3, { decorated: true, unmet: 2 })).toBe('조건 2가지 남았어');
    expect(teacherNextBlockReason(3, { decorated: true, unmet: 0 })).toBeNull();
    expect(teacherNextBlockReason(3, { decorated: false, unmet: 0 })).toBe('스티커와 말풍선을 넣어');
  });

  it('호텔리어 — 진열 자리 · 주문 조건', () => {
    expect(hotelierNextBlockReason(1, { decorated: false, unmet: 2 })).toBeNull();
    expect(hotelierNextBlockReason(2, { decorated: false, unmet: 2 })).toBe('진열 자리에 하나 놓아');
    expect(hotelierNextBlockReason(2, { decorated: true, unmet: 2 })).toBeNull();
    expect(hotelierNextBlockReason(3, { decorated: true, unmet: 1 })).toBe('조건 1가지 남았어');
    expect(hotelierNextBlockReason(3, { decorated: true, unmet: 0 })).toBeNull();
  });

  it('주문 조건 라벨을 짧은 칩 문장으로 — 별지기·교사·호텔리어 라벨', () => {
    expect(shortConditionLabel('토끼 별자리 찾기')).toBe('토끼 별자리 찾기');
    expect(shortConditionLabel('별빛 유리병에 담기')).toBe('별빛 유리병에 담기');
    expect(shortConditionLabel('아기 용 꼬물이 고르기')).toBe('아기 용 꼬물이');
    expect(shortConditionLabel('잃어버린 열쇠 사건 고르기')).toBe('잃어버린 열쇠 사건');
    expect(shortConditionLabel('포근 햇살 스위트 테마 고르기')).toBe('포근 햇살 스위트 테마');
    expect(shortConditionLabel('아침 햇살 조명 고르기')).toBe('아침 햇살 조명');
    expect(orderChipText([{ label: '별빛 유리병에 담기', met: true }, { label: '달 참 달기', met: true }])).toBe('주문 조건 2/2 · 다 맞았어');
  });
});

describe('v2.0 배치3 — 교사 반짝 사건 이모지 → 미니 SVG 아이콘', () => {
  it('사건 4종 모두 아이콘 이름이 있고 Icon.tsx 에 실제로 있다', () => {
    expect(Object.keys(TEACHER_EVENT_ICON).sort()).toEqual(TEACHER_EVENTS.map((e) => e.id).sort());
    expect(teacherEventIcon('lostkey')).toBe('key');
    expect(teacherEventIcon('footprint')).toBe('footprint');
    expect(teacherEventIcon('singingflower')).toBe('flower');
    expect(teacherEventIcon('windletter')).toBe('mail');
    expect(teacherEventIcon('없는사건')).toBe('sparkle');
    for (const n of new Set(Object.values(TEACHER_EVENT_ICON))) expect(icon, n).toContain(`'${n}'`);
    expect(icon).toContain('key: <><circle');
    expect(icon).toContain('footprint: <><ellipse');
    expect(icon).toContain('mail: <><rect');
  });

  it('교사 화면은 사건에 이모지(e.icon)를 쓰지 않고 아이콘을 쓴다', () => {
    expect(teacher).toContain('teacherEventIcon(');
    expect(teacher).not.toContain('e.icon');
    expect(teacher).not.toContain('eventDef.icon');
    expect(teacher).not.toContain('teacher-event-emoji');
    expect(teacher).not.toContain('TEACHER_EVENT_BY_ID[next.event].icon');
  });
});

describe('v2.0 배치3 — 별지기·교사·호텔리어 작업대 정리', () => {
  it('왼쪽 사이드 패널·반복 설명·OS 이모지를 걷어내고 전용 스코프를 쓴다', () => {
    for (const [src, cls] of [
      [stargazer, 'stargazer-v2'],
      [teacher, 'teacher-v2'],
      [hotelier, 'hotelier-v2'],
    ] as const) {
      expect(src).toContain(cls);
      expect(src).not.toContain('className="order-panel');
      expect(src).not.toContain('free-ribbon');
      expect(src).not.toContain('나의 상상');
      expect(src).not.toContain('무엇이든');
      expect(src).not.toContain("'자유 창작'");
      expect(src).not.toContain('OrderCondCompact');
      expect(src).not.toContain('TopBar');
      expect(src).not.toContain('✕');
      expect(src).not.toMatch(EMOJI_RE);
    }
    expect(stargazer).not.toContain('아직 텅 빈');
    expect(teacher).not.toContain('아직 텅 빈');
    expect(hotelier).not.toContain('아직 텅 빈');
  });

  it('상단 바 — [← 사용자 가게 이름]·단계 표시·되돌리기·더보기 + 주문 조건 칩', () => {
    for (const [src, job, undo, more] of [
      [stargazer, 'stargazer', 'stargazer-undo-btn', 'stargazer-more-btn'],
      [teacher, 'teacher', 'teacher-undo-btn', 'teacher-more-btn'],
      [hotelier, 'hotelier', 'hotelier-undo-btn', 'hotelier-more-btn'],
    ] as const) {
      expect(src).toContain(`data-testid="${job}-back-btn"`);
      expect(src).toContain('const shopName = getShopName(');
      expect(src).toContain('<span>{shopName}</span>');
      expect(src).toContain('<ol className="v2-steps"');
      expect(src).toContain(`data-testid="${undo}"`);
      expect(src).toContain(`data-testid="${more}"`);
      expect(src).toContain('jobLabel={shopName}');
      // 주문 조건 칩 + 탭하면 전체 주문 모달
      expect(src).toContain(`data-testid="${job}-order-chip"`);
      expect(src).toContain(`testId="${job}-order-modal"`);
      expect(src).toContain('orderChipText(');
      // 하단 크림 트레이 1장 + 막힘 문장
      expect(src).toContain(`data-testid="${job}-tools"`);
      expect(src).toContain(`data-testid="${job}-block-hint"`);
      expect(src).toContain(`data-testid="${job}-speech"`);
      expect(src).toContain(`data-testid="${job}-summary"`);
      expect(src).toContain(`data-testid="${job}-tool-badge"`);
      expect(src).toContain('data-testid="works-limit-pill"');
      // 더보기 — 빠르게 완성·앨범·비우기
      expect(src).toContain(`data-testid="${job}-quick-btn"`);
      if (job !== 'stargazer') expect(src).toContain(`data-testid="${job}-quick-btn-3"`);
      expect(src).toContain(`data-testid="${job}-album-btn"`);
      expect(src).toContain(`data-testid="${job}-clear-btn"`);
      expect(src).toContain(`data-testid="${job}-more-panel"`);
      expect(src).toContain('v2-order-modal');
      expect(src).toContain('v2-missing-modal');
    }
    expect(stargazer).toContain('stargazerNextBlockReason(');
    expect(teacher).toContain('teacherNextBlockReason(');
    expect(hotelier).toContain('hotelierNextBlockReason(');
  });

  it('하단 트레이 — 단계별 도구 탭과 짧은 안내(18자 안쪽)', () => {
    expect(stargazer).toContain('STARGAZER_S1_TABS');
    expect(stargazer).toContain('STARGAZER_S3_TABS');
    expect(stargazer).toContain('STARGAZER_TAB_LABEL[t]');
    expect(teacher).toContain('TEACHER_S1_TABS');
    expect(teacher).toContain('TEACHER_S3_TABS');
    expect(teacher).toContain('TEACHER_TAB_LABEL[t]');
    expect(hotelier).toContain('HOTELIER_S1_TABS');
    expect(hotelier).toContain('HOTELIER_S2_TABS');
    expect(hotelier).toContain('HOTELIER_S3_TABS');
    expect(hotelier).toContain('HOTELIER_TAB_LABEL[t]');
    for (const [src, re] of [
      [stargazer, /const speech =[\s\S]*?;\n/],
      [teacher, /const speech =[\s\S]*?;\n/],
      [hotelier, /const speech =[\s\S]*?;\n/],
    ] as const) {
      const m = src.match(re);
      expect(m, 'speech').toBeTruthy();
      const lines = (m![0].match(/'[^']+'/g) ?? []);
      expect(lines.length).toBeGreaterThan(0);
      for (const s of lines) expect(s.length - 2, s).toBeLessThanOrEqual(18);
    }
  });

  it('별지기 고유 디테일 — 초점 다이얼·별 잇기·유리병/페더 별하늘은 그대로 둔다', () => {
    expect(stargazer).toContain('stargazerNextBlockReason(');
    expect(stargazer).toContain('data-testid="stargazer-focus-minus"');
    expect(stargazer).toContain('data-testid="stargazer-focus-plus"');
    expect(stargazer).toContain('aria-valuetext={`선명도 ${Math.round(clarity * 100)}%`}');
    expect(stargazer).toContain('stargazer-focus-slider');
    expect(stargazer).toContain('stargazer-reroll');
    expect(stargazer).toContain("'목표는 선명도 100%");
    expect(stargazer).toContain('별자리 선 잇기');
    expect(stargazer).toContain('drawStargazerArt(');
    expect(stargazer).toContain('drawStargazerConstellation(');
    expect(stargazer).toContain('STARGAZER_STAR_HIT');
    expect(stargazer).toContain('connectStargazerStars');
    expect(stargazer).toContain('completeStargazerConditions');
    expect(stargazer).toContain('stargazer-clear-edges-btn');
    // 컴팩트 하늘 원·작품 상자가 캔버스(1000×560) 밖으로 나가지 않는다
    expect(stargazer).toContain('STARGAZER_COMPACT_S1 = { cx: 500, cy: 280, r: 265 }');
    expect(stargazer).toContain('STARGAZER_COMPACT_S2 = { cx: 500, cy: 280, r: 262 }');
    expect(stargazer).toContain('STARGAZER_COMPACT_ART_BOX = { x: 250, y: 20, s: 520 }');
    expect(280 + 265 + 14).toBeLessThanOrEqual(560);
    expect(280 + 262).toBeLessThanOrEqual(560);
    expect(20 + 520).toBeLessThanOrEqual(560);
    // 참 '없음'은 글자 대신 미니 SVG 닫기 아이콘
    expect(stargazer).toContain('data-testid={`stargazer-charm-${c.id}`}');
    expect(stargazer).toContain('<Icon name="close" size={14} />');
    // 스텝 탭·시드 목록은 그대로
    for (const p of ['stargazer-tone-', 'stargazer-vessel-', 'stargazer-bead-', 'stargazer-ribbon-', 'stargazer-charm-', 'stargazer-step-tab-']) {
      expect(stargazer).toContain('data-testid={`' + p);
    }
    expect(STARGAZER_VESSELS.length).toBe(3);
    expect(STARGAZER_BEADS.length).toBe(6);
    expect(STARGAZER_RIBBONS.length).toBe(4);
    expect(STARGAZER_CHARMS.length).toBe(5);
    expect(STARGAZER_CONSTELLATIONS.length).toBeGreaterThanOrEqual(6);
  });

  it('교사 고유 디테일 — 3컷 동화 본문 쪽지·컷 되돌리기·표지 선택 흐름 유지', () => {
    expect(teacher).toContain('data-testid="teacher-story-line"');
    expect(teacher).toContain('buildTeacherStoryLines(payload)[cut]');
    expect(teacher).toContain('{ cut, stickers: stickers.map((x) => ({ ...x }))');
    expect(teacher).toContain('const targetCut = last.cut ?? cut;');
    expect(teacher).toContain('data-testid="teacher-step2-tab-sticker"');
    expect(teacher).toContain('data-testid="teacher-step2-tab-bubble"');
    expect(teacher).toContain('data-testid="teacher-step2-tab-cut"');
    expect(teacher).toContain('data-testid="teacher-clear-cut-btn"');
    expect(teacher).toContain('drawTeacherCut(');
    expect(teacher).toContain('drawTeacherCover(');
    expect(teacher).toContain('completeTeacherConditions');
    expect(teacher).toContain('teacherStickerCount(payload)');
    // 컴팩트 장면 상자가 캔버스(1000×560) 안에 들어온다
    expect(teacher).toContain('TEACHER_COMPACT_BOX = { x: 226, y: 6, s: 548 }');
    expect(6 + 548).toBeLessThanOrEqual(560);
    expect(226 + 548).toBeLessThanOrEqual(1000);
    for (const p of ['teacher-hero-', 'teacher-place-', 'teacher-event-', 'teacher-cut-', 'teacher-sticker-', 'teacher-bubble-', 'teacher-bubble-side-', 'teacher-cover-', 'teacher-title-', 'teacher-ribbon-', 'teacher-cover-sticker-', 'teacher-step-tab-']) {
      expect(teacher).toContain('data-testid={`' + p);
    }
    expect(TEACHER_HEROES.length).toBe(4);
    expect(TEACHER_PLACES.length).toBe(4);
    expect(TEACHER_EVENTS.length).toBe(4);
    expect(TEACHER_COVERS.length).toBe(3);
    expect(TEACHER_RIBBONS.length).toBe(4);
    expect(TEACHER_STICKERS.length).toBe(9);
  });

  it('호텔리어 고유 디테일 — 다른 9개 직업 작품 진열·빈 자리 안내·웰컴 카드/리본/기프트 유지', () => {
    expect(hotelier).toContain('isHotelierWorkKind(w.jobId)');
    expect(hotelier).toContain('aliveWorkIds.has(p.workId)');
    expect(hotelier).toContain('initialDraft?.workName');
    expect(hotelier).toContain('step, theme, bedding, light, placements, card, seal, gift, spot, history, workName,');
    expect(hotelier).toContain('data-testid="hotelier-work-empty"');
    expect(hotelier).toContain('data-testid={`hotelier-work-${i}`}');
    expect(hotelier).toContain('data-testid={`hotelier-prop-${pr.id}`}');
    expect(hotelier).toContain('hotelier-spot-dot');
    expect(hotelier).toContain('hotelier-elsewhere-dot');
    expect(hotelier).toContain('drawHotelierRoom(');
    expect(hotelier).toContain('drawHotelierWelcome(');
    expect(hotelier).toContain('completeHotelierConditions');
    // 컴팩트 객실 상자가 캔버스(1000×560) 안에 들어온다
    expect(hotelier).toContain('HOTELIER_COMPACT_BOX = { x: 226, y: 6, s: 548 }');
    expect(6 + 548).toBeLessThanOrEqual(560);
    expect(226 + 548).toBeLessThanOrEqual(1000);
    for (const p of ['hotelier-theme-', 'hotelier-bedding-', 'hotelier-light-', 'hotelier-spot-', 'hotelier-card-', 'hotelier-seal-', 'hotelier-gift-', 'hotelier-step-tab-']) {
      expect(hotelier).toContain('data-testid={`' + p);
    }
    expect(HOTELIER_THEMES.length).toBe(4);
    expect(HOTELIER_BEDDINGS.length).toBe(4);
    expect(HOTELIER_LIGHTS.length).toBe(3);
    expect(HOTELIER_SPOTS.length).toBe(6);
    expect(HOTELIER_PROPS.length).toBe(6);
    expect(HOTELIER_CARDS.length).toBe(4);
    expect(HOTELIER_SEALS.length).toBe(4);
    expect(HOTELIER_GIFTS.length).toBe(4);
  });

  it('v2 배치3 스타일은 세 화면의 전용 스코프 안에서만 적용되고, 배치1·2 스타일은 그대로다', () => {
    expect(css).toContain('.stargazer-v2,\n.teacher-v2,\n.hotelier-v2 {\n  background: var(--v13-bg);');
    expect(css).toContain('.stargazer-v2 .baker-stage-wrap,\n.teacher-v2 .baker-stage-wrap,\n.hotelier-v2 .baker-stage-wrap {');
    expect(css).toContain('.stargazer-v2 .v2-stage-top .mg4-tool-badge,');
    expect(css).toContain('.teacher-v2 .teacher-story-line {');
    expect(css).toContain('.stargazer-v2 .stargazer-focus-slider {');
    expect(css).toContain('.hotelier-v2 .hotelier-empty-note {');
    // 배치2 스타일은 그대로 남아 있다
    expect(css).toContain('.artist-v2,\n.farmer-v2,\n.composer-v2 {\n  background: var(--v13-bg);');
    expect(css).toContain('.artist-v2 .baker-stage-wrap,\n.farmer-v2 .baker-stage-wrap,\n.composer-v2 .baker-stage-wrap {');
    expect(css).toContain('.baker-v2 .baker-stage-wrap,\n.vet-v2 .baker-stage-wrap,\n.boutique-v2 .baker-stage-wrap {');
    // 주요 버튼 44px 규칙 (트레이 탭·칩·다음 버튼은 공용 v2 규칙 그대로)
    const tab = css.indexOf('.v2-tray-tab {\n  min-height: 44px;\n  min-width: 44px;');
    expect(tab).toBeGreaterThan(0);
    expect(css).toContain('.v2-next-btn,\n.v2-complete-btn {\n  display: inline-flex;');
    expect(css).toContain('.stargazer-v2 .stargazer-focus-slider {\n  flex: 1 1 110px;\n  min-width: 80px;\n  height: 44px;');
  });
});
