import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARTIST_PAINT_TABS,
  ARTIST_POTTERY_TABS,
  ARTIST_TAB_LABEL,
  artistTabsFor,
  artistNextBlockReason,
  FARMER_PLANT_TABS,
  FARMER_PLANT_TAB_LABEL,
  FARMER_HARVEST_TABS,
  FARMER_HARVEST_TAB_LABEL,
  farmerNextBlockReason,
  COMPOSER_S1_TABS,
  COMPOSER_S3_TABS,
  COMPOSER_S1_TAB_LABEL,
  COMPOSER_S3_TAB_LABEL,
  composerNextBlockReason,
  COMPOSER_STICKER_ICON,
  COMPOSER_SEAL_ICON,
  composerStickerIcon,
  composerSealIcon,
  shortConditionLabel,
  orderChipText,
  visibleTab,
} from '../src/domain/v2';
import { COMPOSER_STICKERS, COMPOSER_SEALS } from '../src/data/composer';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const css = read('src/styles.css');
const artist = read('src/screens/ArtistScreen.tsx');
const farmer = read('src/screens/FarmerScreen.tsx');
const composer = read('src/screens/ComposerScreen.tsx');
const icon = read('src/components/Icon.tsx');
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

describe('v2.0 배치2 — 화실·농부·작곡가 단계별 도구 탭', () => {
  it('화실 — 회화/도자기 트랙과 단계마다 지금 쓸 도구 탭만 연다', () => {
    expect(artistTabsFor('paint', 1)).toEqual([...ARTIST_PAINT_TABS[1]]);
    expect(artistTabsFor('paint', 2)).toEqual(['pigA', 'pigB', 'texture']);
    expect(artistTabsFor('paint', 3)).toEqual(['frame', 'seal']);
    expect(artistTabsFor('pottery', 1)).toEqual(['track', 'form', 'shape']);
    expect(artistTabsFor('pottery', 2)).toEqual(['glazeA', 'glazeB', 'pattern']);
    expect(artistTabsFor('pottery', 3)).toEqual(['fired', 'seal']);
    // 모든 탭에 짧은 이름표가 있다
    for (const t of new Set([...ARTIST_PAINT_TABS[1], ...ARTIST_PAINT_TABS[2], ...ARTIST_PAINT_TABS[3], ...ARTIST_POTTERY_TABS[1], ...ARTIST_POTTERY_TABS[2]])) {
      expect(ARTIST_TAB_LABEL[t].length, t).toBeGreaterThan(0);
      expect(ARTIST_TAB_LABEL[t].length, t).toBeLessThanOrEqual(6);
    }
    // 단계가 바뀌어 없는 탭이면 첫 탭으로 돌아간다
    expect(visibleTab('shape' as never, artistTabsFor('pottery', 2))).toBe('glazeA');
  });

  it('농부 — 1단계는 밭 크기·씨앗 ①·씨앗 ②·교배 카드, 3단계는 바구니·리본·태그·품종 카드', () => {
    expect([...FARMER_PLANT_TABS]).toEqual(['grid', 'seedA', 'seedB', 'cross']);
    expect([...FARMER_HARVEST_TABS]).toEqual(['basket', 'ribbon', 'tag', 'species']);
    expect(FARMER_PLANT_TAB_LABEL.seedA).toBe('씨앗 ①');
    expect(FARMER_PLANT_TAB_LABEL.seedB).toBe('씨앗 ②');
    expect(FARMER_HARVEST_TAB_LABEL.species).toBe('품종 카드');
    // 2단계에는 탭이 없다 — 탭 목록에 넣지 않는다
    expect([...FARMER_PLANT_TABS, ...FARMER_HARVEST_TABS]).not.toContain('puzzle');
  });

  it('작곡가 — 1단계 악기·분위기, 3단계 표지·스티커·도장', () => {
    expect([...COMPOSER_S1_TABS]).toEqual(['instrument', 'mood']);
    expect([...COMPOSER_S3_TABS]).toEqual(['cover', 'sticker', 'seal']);
    expect(COMPOSER_S1_TAB_LABEL).toEqual({ instrument: '악기', mood: '분위기' });
    expect(COMPOSER_S3_TAB_LABEL).toEqual({ cover: '표지', sticker: '스티커', seal: '도장' });
    expect(visibleTab('seal' as never, [...COMPOSER_S1_TABS])).toBe('instrument');
  });
});

describe('v2.0 배치2 — 막혔을 때 한 가지 행동 문장', () => {
  it('화실 — 스텐실 놓기·물감 채우기·주문 조건', () => {
    expect(artistNextBlockReason('paint', 1, { stencils: 0, unfilled: 0, unmet: 2 })).toBe('스텐실을 하나 놓아 줘');
    expect(artistNextBlockReason('paint', 1, { stencils: 1, unfilled: 1, unmet: 2 })).toBeNull();
    expect(artistNextBlockReason('paint', 2, { stencils: 2, unfilled: 1, unmet: 2 })).toBe('스텐실 하나 더 채워 줘');
    expect(artistNextBlockReason('paint', 2, { stencils: 2, unfilled: 2, unmet: 2 })).toBe('스텐실 2개 더 채워 줘');
    expect(artistNextBlockReason('paint', 2, { stencils: 2, unfilled: 0, unmet: 2 })).toBeNull();
    expect(artistNextBlockReason('paint', 3, { stencils: 1, unfilled: 0, unmet: 2 })).toBe('조건 2가지 남았어');
    expect(artistNextBlockReason('paint', 3, { stencils: 1, unfilled: 0, unmet: 0 })).toBeNull();
    expect(artistNextBlockReason('pottery', 1, { stencils: 0, unfilled: 0, unmet: 1 })).toBeNull();
    expect(artistNextBlockReason('pottery', 2, { stencils: 0, unfilled: 0, unmet: 1 })).toBeNull();
    expect(artistNextBlockReason('pottery', 3, { stencils: 0, unfilled: 0, unmet: 1 })).toBe('조건 1가지 남았어');
    expect(artistNextBlockReason('pottery', 3, { stencils: 0, unfilled: 0, unmet: 0 })).toBeNull();
  });

  it('농부 — 심기·물길 퍼즐·수확·주문 조건', () => {
    const base = { unplanted: 0, solved: false, pestsLeft: 0, growthDone: true, leftHarvest: 0, unmet: 0 };
    expect(farmerNextBlockReason(1, { ...base, unplanted: 2 })).toBe('밭 2곳에 심어');
    expect(farmerNextBlockReason(1, { ...base, unplanted: 0 })).toBeNull();
    expect(farmerNextBlockReason(2, { ...base, solved: false, pestsLeft: 1 })).toBe('해충부터 눌러 정리해');
    expect(farmerNextBlockReason(2, { ...base, solved: false, pestsLeft: 0 })).toBe('관을 돌려 물길을 이어');
    expect(farmerNextBlockReason(2, { ...base, solved: true })).toBeNull();
    expect(farmerNextBlockReason(3, { ...base, growthDone: false })).toBe('다 자라면 톡톡 수확해');
    expect(farmerNextBlockReason(3, { ...base, growthDone: true, leftHarvest: 1 })).toBe('한 칸 더 수확해');
    expect(farmerNextBlockReason(3, { ...base, growthDone: true, leftHarvest: 3 })).toBe('3칸 더 수확해');
    expect(farmerNextBlockReason(3, { ...base, growthDone: true, leftHarvest: 0, unmet: 2 })).toBe('조건 2가지 남았어');
    expect(farmerNextBlockReason(3, { ...base, growthDone: true, leftHarvest: 0, unmet: 0 })).toBeNull();
  });

  it('작곡가 — 음표·주문 조건', () => {
    expect(composerNextBlockReason(1, { notes: 0, unmet: 2 })).toBeNull();
    expect(composerNextBlockReason(2, { notes: 0, unmet: 2 })).toBeNull();
    expect(composerNextBlockReason(3, { notes: 0, unmet: 2 })).toBe('음표를 먼저 찍어');
    expect(composerNextBlockReason(3, { notes: 4, unmet: 1 })).toBe('조건 1가지 남았어');
    expect(composerNextBlockReason(3, { notes: 4, unmet: 0 })).toBeNull();
  });
});

describe('v2.0 배치2 — 주문 조건 칩 문장 (화실·농부·작곡가 라벨)', () => {
  it('동사 꼬리를 떼어 짧은 말로 — 구름 스텐실 · 무지개당근 · 반짝이는 분위기', () => {
    expect(shortConditionLabel('구름 스텐실 놓기')).toBe('구름 스텐실');
    expect(shortConditionLabel('무지개당근 교배하기')).toBe('무지개당근');
    expect(shortConditionLabel('반짝이는 분위기 고르기')).toBe('반짝이는 분위기');
    expect(shortConditionLabel('무지개당근 수확하기')).toBe('무지개당근');
    const chip = orderChipText([
      { label: '구름 스텐실 놓기', met: true },
      { label: '하늘빛으로 채우기', met: false },
      { label: '나무 액자 고르기', met: false },
    ]);
    expect(chip).toBe('하늘빛으로 채우기 1/3');
  });
});

describe('v2.0 배치2 — 작곡가 스티커·도장 글자 그림 → 미니 SVG 아이콘', () => {
  it('스티커 9종·도장 4종 모두 아이콘 이름이 있고 Icon.tsx 에 실제로 있다', () => {
    expect(Object.keys(COMPOSER_STICKER_ICON).sort()).toEqual(COMPOSER_STICKERS.map((s) => s.id).sort());
    expect(Object.keys(COMPOSER_SEAL_ICON).sort()).toEqual(COMPOSER_SEALS.map((s) => s.id).sort());
    expect(composerStickerIcon('none')).toBe('close');
    expect(composerStickerIcon('cloud')).toBe('cloud');
    expect(composerStickerIcon('없는것')).toBe('music');
    expect(composerSealIcon('heart')).toBe('heart');
    expect(composerSealIcon('moon')).toBe('moon');
    expect(composerSealIcon('없는것')).toBe('star');
    const names = new Set<string>([...Object.values(COMPOSER_STICKER_ICON), ...Object.values(COMPOSER_SEAL_ICON)]);
    for (const n of names) expect(icon, n).toContain(`'${n}'`);
    expect(icon).toContain("cloud: <path");
  });

  it('작곡가 화면은 스티커·도장에 글자 그림(glyph) 대신 아이콘을 쓴다', () => {
    expect(composer).toContain('composerStickerIcon(');
    expect(composer).toContain('composerSealIcon(');
    expect(composer).not.toContain('st.glyph');
    expect(composer).not.toContain('sd.glyph');
    expect(composer).not.toContain('composer-sticker-glyph');
    expect(composer).not.toContain('composer-seal-chip');
  });
});

describe('v2.0 배치2 — 화실·농부·작곡가 작업대 정리', () => {
  it('왼쪽 사이드 패널·반복 설명을 걷어내고 전용 스코프를 쓴다', () => {
    for (const [src, cls] of [
      [artist, 'artist-v2'],
      [farmer, 'farmer-v2'],
      [composer, 'composer-v2'],
    ] as const) {
      expect(src).toContain(cls);
      expect(src).not.toContain('className="order-panel');
      expect(src).not.toContain('free-ribbon');
      expect(src).not.toContain('나의 상상');
      expect(src).not.toContain('무엇이든');
      expect(src).not.toContain("'자유 창작'");
      expect(src).not.toContain('OrderCondCompact');
      expect(src).not.toContain('TopBar');
      // OS 이모지를 쓰지 않는다
      expect(src).not.toMatch(EMOJI_RE);
    }
    expect(artist).not.toContain('아직 텅 빈');
    expect(farmer).not.toContain('아직 텅 빈');
    expect(composer).not.toContain('아직 텅 빈');
  });

  it('상단 바 — [← 사용자 가게 이름]·단계 표시·되돌리기·더보기 + 주문 조건 칩', () => {
    for (const [src, job, undo, more] of [
      [artist, 'artist', 'artist-undo-btn', 'artist-more-btn'],
      [farmer, 'farmer', 'farmer-undo-btn', 'farmer-more-btn'],
      [composer, 'composer', 'composer-undo-btn', 'composer-more-btn'],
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
      // 목록으로 돌아가는 상단 배지는 사용자 가게 이름을 쓴다
      expect(src).toContain(`data-testid="works-limit-pill"`);
    }
    expect(artist).toContain('artistNextBlockReason(');
    expect(farmer).toContain('farmerNextBlockReason(');
    expect(composer).toContain('composerNextBlockReason(');
  });

  it('하단 트레이 — 단계별 도구 탭과 짧은 안내(12~15자 안쪽)', () => {
    expect(artist).toContain('artistTabsFor(');
    expect(artist).toContain('ARTIST_TAB_LABEL[t]');
    expect(farmer).toContain('FARMER_PLANT_TAB_LABEL[t]');
    expect(farmer).toContain('FARMER_HARVEST_TAB_LABEL[t]');
    expect(composer).toContain('COMPOSER_S1_TAB_LABEL[t]');
    expect(composer).toContain('COMPOSER_S3_TAB_LABEL[t]');
    // 무대 위 안내 문장은 짧게 — 18자 넘는 문장을 두지 않는다
    for (const [src, re] of [
      [artist, /const speech =[\s\S]*?;\n/],
      [farmer, /const speech =[\s\S]*?;\n/],
      [composer, /const speech =[\s\S]*?;\n/],
    ] as const) {
      const m = src.match(re);
      expect(m, 'speech').toBeTruthy();
      const lines = (m![0].match(/'[^']+'/g) ?? []);
      expect(lines.length).toBeGreaterThan(0);
      for (const s of lines) expect(s.length - 2, s).toBeLessThanOrEqual(18);
    }
  });

  it('각 직업 고유 디테일 유지 — 화실(열린 가마·비율·도자기 완성) / 농부(4×4 물길·씨앗 ①·②·바구니) / 작곡가(빠른 완성 3단계)', () => {
    // 화실
    expect(artist).toContain("'artist2/kiln-open.png'");
    expect(artist).toContain('data-testid={`art-${sl.key}-value`}');
    expect(artist).toContain('data-testid={`art-${sl.key}-minus`}');
    expect(artist).toContain('data-testid={`art-glazestyle-${st.id}`}');
    expect(artist).toContain('completeArtistV2(conditions)');
    expect(artist).toContain('nudgePottery(sl.key');
    expect(artist).toContain("key: 'height' as const");
    expect(artist).toContain('history.slice(0, -1)');
    // 농부
    expect(farmer).toContain('farmerStageAsset(crop, entry)');
    expect(farmer).toContain('farmerCropAsset(crop)');
    expect(farmer).toContain('computeFarmerWater');
    expect(farmer).toContain('isFarmerPuzzleSolved');
    expect(farmer).toContain('한 칸에 심고, 씨앗을 바꿔 다음 칸에 심어 봐!');
    expect(farmer).toContain('data-testid="farmer-kinds-tip"');
    expect(farmer).toContain('selectedPlot === idx');
    expect(farmer).toContain('farmer-plant-all-confirm');
    expect(farmer).toContain('mg4-surprise-bar');
    expect(farmer).toContain('if (!saved && (hasWork || draftChanged))');
    expect(farmer).not.toContain('★');
    expect(farmer).toContain('farmerStageAsset(p.crop, g)');
    // 작곡가 — 2단계 빠른 완성은 3단계로 이어지고 결과 창을 바로 열지 않는다
    expect(composer).toContain('completeComposerConditions');
    expect(composer).toContain('toggleNoteAt(notes, beat, pitch)');
    expect(composer).toContain('const chordSet = new Set(chordBeats(s.notes));');
    expect(composer).toContain('s.notes.some((n) => n.beat === b && n.pitch === p)');
    expect(composer).toContain('chords: chordBeats(s.notes)');
    expect(composer).toContain('setStickerPos');
    expect(composer).toContain('stickerPos');
    const qStart = composer.indexOf('const quickComplete = () => {');
    const qEnd = composer.indexOf('const doSave = async () => {', qStart);
    const quickBody = composer.slice(qStart, qEnd);
    expect(quickBody).toContain('setStep(3)');
    expect(quickBody).not.toContain('setCheckOpen(true)');
    expect(quickBody).toContain('빠른 완성! 주문 조건을 한 번에 채웠어요.');
  });

  it('v2 배치2 스타일은 세 화면의 전용 스코프 안에서만 적용되고, 배치1 스타일은 그대로다', () => {
    expect(css).toContain('.artist-v2,\n.farmer-v2,\n.composer-v2 {\n  background: var(--v13-bg);');
    expect(css).toContain('.artist-v2 .baker-stage-wrap,\n.farmer-v2 .baker-stage-wrap,\n.composer-v2 .baker-stage-wrap {');
    expect(css).toContain('.artist-v2 .v2-stage-top .mg4-tool-badge,');
    expect(css).toContain('.v2-stage-top {');
    expect(css).toContain('.v2-block-pill {');
    expect(css).toContain('.farmer-v2 .mg4-board-wrap {');
    expect(css).toContain('.composer-v2 .composer-pitch-btn {');
    // 배치1 스타일은 그대로 남아 있다
    expect(css).toContain('.baker-v2 .baker-stage-wrap,\n.vet-v2 .baker-stage-wrap,\n.boutique-v2 .baker-stage-wrap {');
    expect(css).toContain('.artist-screen .order-panel,\n  .composer-screen .order-panel {');
    // 주요 버튼 44px 규칙
    expect(css).toContain('.composer-v2 .composer-pitch-btn {\n  width: 44px;\n  height: 44px;\n  min-width: 44px;\n  min-height: 44px;');
    expect(css).toContain('.composer-v2 .composer-cover-card {\n  flex-direction: row;\n  width: auto;\n  min-width: 58px;\n  min-height: 48px;');
    const tab = css.indexOf('.v2-tray-tab {\n  min-height: 44px;\n  min-width: 44px;');
    expect(tab).toBeGreaterThan(0);
  });
});
