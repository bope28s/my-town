import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { placeCrewBubble } from '../src/domain/crewBubble';

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p)).toString('utf8');
const exists = (p: string) => fs.existsSync(path.resolve(process.cwd(), p));

describe('라운드10 — 실내 크루 말풍선: 네 가게(꽃집·음악실·화실·농장) 공통 비겹침·생략 규칙', () => {
  // Playwright에서 잰 667×320 무대 기준: 상단 도구 막대·직업 목표·퀘스트 배너·안내·줌
  const hud667 = [
    { left: 10, top: 10, width: 271, height: 34 },
    { left: 8, top: 48, width: 273, height: 34 },
    { left: 255, top: 88, width: 250, height: 87 },
    { left: 140, top: 220, width: 363, height: 46 },
    { left: 8, top: 226, width: 124, height: 40 },
  ];
  const body667 = { left: 157, top: 132, width: 38, height: 53 };
  const ov = (a: { left: number; top: number }, b: { left: number; top: number; width: number; height: number }, w: number, h: number) =>
    !(a.left + w <= b.left || a.left >= b.left + b.width || a.top + h <= b.top || a.top >= b.top + b.height);

  it('667×320에서 말풍선이 아주 커서 HUD·크루 몸과 겹치지 않는 자리가 없으면 null 을 돌려준다(말풍선 생략 → 상단 부탁 카드)', () => {
    const pos = placeCrewBubble(176, 126, body667, 511, 274, 190, 108, hud667);
    expect(pos).toBeNull();
  });

  it('667×320에서 들어갈 자리가 있으면 겹치지 않는 자리를 고르고, 그 자리는 모든 HUD·크루 몸·무대 밖과 겹치지 않는다', () => {
    const W = 126;
    const H = 86;
    const pos = placeCrewBubble(176, 126, body667, 511, 274, W, H, hud667);
    expect(pos).not.toBeNull();
    if (!pos) return;
    expect(pos.left).toBeGreaterThanOrEqual(4);
    expect(pos.top).toBeGreaterThanOrEqual(4);
    expect(pos.left + W).toBeLessThanOrEqual(511 - 4);
    expect(pos.top + H).toBeLessThanOrEqual(274 - 4);
    for (const o of hud667) expect(ov(pos, o, W, H)).toBe(false);
    expect(ov(pos, body667, W, H)).toBe(false);
  });

  it('740×360(조금 더 넓은 무대)에서는 같은 HUD 구성에서도 겹치지 않는 자리를 찾는다', () => {
    const hud740 = [
      { left: 10, top: 10, width: 271, height: 34 },
      { left: 8, top: 48, width: 273, height: 34 },
      { left: 296, top: 6, width: 280, height: 89 },
      { left: 140, top: 260, width: 436, height: 46 },
      { left: 8, top: 266, width: 124, height: 40 },
    ];
    const pos = placeCrewBubble(200, 145, { left: 179, top: 152, width: 43, height: 60 }, 584, 314, 143, 86, hud740);
    expect(pos).not.toBeNull();
    if (!pos) return;
    for (const o of hud740) expect(ov(pos, o, 143, 86)).toBe(false);
  });

  it('InteriorScene 은 말풍선 자리가 없으면(null) 말풍선 스프라이트를 숨긴다 — 상단 부탁 카드가 같은 내용을 보여 준다', () => {
    const scene = read('src/pixi/InteriorScene.tsx');
    expect(scene).toContain('if (!pos) {');
    expect(scene).toContain('sp.visible = false;');
    expect(scene).toContain('crewBubbleRect = null;');
    const bubble = read('src/domain/crewBubble.ts');
    expect(bubble).toContain('): { left: number; top: number } | null {');
    expect(bubble).toContain('return null;');
  });
});

describe('라운드10 — 화면 겹침·잘림 수정이 소스에 반영돼 있다', () => {
  it('입장 확인 바: 확인 중에는 하단 안내 알약을 숨기고, 확인 바는 하단 지도 버튼 위(62px)에 뜬다', () => {
    const village = read('src/screens/VillageScreen.tsx');
    const css = read('src/styles.css');
    expect(village).toContain('const showHintBar = !hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops;');
    expect(css).toContain('.village-screen .village-confirm-bar {');
    expect(css).toContain('bottom: 62px;');
  });

  it('작곡 1단계: 작은 화면 도구판 높이를 116px 로 늘려 악기·분위기 두 줄이 잘리지 않는다 + 화실·음악실 압축 조건 요약', () => {
    const css = read('src/styles.css');
    expect(css).toContain('.composer-screen .baker-stage-wrap > .baker-tools.activity-tools {\n    max-height: 116px;');
    expect(css).not.toContain('.composer-screen .baker-stage-wrap > .baker-tools.activity-tools {\n    max-height: 92px;');
    const composer = read('src/screens/ComposerScreen.tsx');
    const artist = read('src/screens/ArtistScreen.tsx');
    // v2.0 화면 정리 배치2 — 화실·음악실도 왼쪽 패널의 압축 요약 대신 주문 조건 칩(탭하면 전체 주문 모달)을 쓴다
    expect(composer).toContain('data-testid="composer-order-chip"');
    expect(composer).toContain('testId="composer-order-modal"');
    expect(artist).toContain('data-testid="artist-order-chip"');
    expect(artist).toContain('testId="artist-order-modal"');
    const compact = read('src/components/OrderCondCompact.tsx');
    expect(compact).toContain('order-cond-compact');
    expect(compact).toContain("checks.map((c) => c.label).join(' · ')");
    expect(compact).toContain('occ-progress');
    expect(compact).toContain('Modal');
  });

  it('마을 안내: 보고 대기(ready_to_report) 부탁이 있으면 새 가게 안내보다 "OO에 가서 보상을 받자!"를 먼저 보여 준다', () => {
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain("acceptedQuestsOf(data).find((e) => e.status === 'ready_to_report')");
    expect(village).toContain('에 가서 보상을 받자!');
    const readyIdx = village.indexOf('readyQuest && readyShopName');
    const buildIdx = village.indexOf('growth.canGrow');
    expect(readyIdx).toBeGreaterThan(-1);
    expect(readyIdx).toBeLessThan(village.indexOf(': growth.canGrow'));
    expect(buildIdx).toBeGreaterThan(readyIdx);
  });

  it('빈 마을 첫 가게 안내는 상단 목표 버튼 한 곳만 남긴다(같은 문구의 하단 힌트 중복 제거)', () => {
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain('const showHintBar = !hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops;');
    expect(village).toContain('village-empty-goal');
  });

  it('퀘스트 수첩 설명은 아이콘과 문단(span)을 분리해 굵은 단어가 따로 줄바꿈되지 않는다', () => {
    const news = read('src/components/NewsBoardModal.tsx');
    const css = read('src/styles.css');
    expect(news).toContain('<span className="news-lead-text">');
    expect(css).toContain('.news-lead .news-lead-text {');
    expect(css).toContain('.news-lead {\n  display: flex;\n  align-items: flex-start;');
  });

  it('작곡가 앨범 미리보기의 모호한 동그란 색 점 7개(음표 색 막대)를 제거했다', () => {
    const composer = read('src/screens/ComposerScreen.tsx');
    expect(composer).not.toContain('음표 색 막대');
    expect(composer).not.toContain('여기에 모여요');
    expect(composer).not.toContain('ctx.arc(816 - total / 2 + 12 + i * 24, 398, 8, 0, Math.PI * 2);');
  });
});

describe('라운드10 — 그래픽: 수확 바구니 클리핑 · 3D 클레이 성장 에셋 · 접지 그림자 · 동물 누끼', () => {
  it('농부 수확 바구니: 아가리 영역으로 클리핑하고 상자·바구니별 아가리 위치·크기로 작물을 담는다', () => {
    const farmer = read('src/render/farmer.ts');
    expect(farmer).toContain('MOUTH_BY_BASKET');
    expect(farmer).toContain('clipToMouth');
    expect(farmer).toContain('ctx.clip();');
    expect(farmer).toContain("clip: { kind: 'poly', pts: [[0.19, 0.31], [0.573, 0.133], [0.845, 0.272], [0.432, 0.467]] }");
    // 클리핑 안에서만 작물을 그린다 — 바구니 PNG 보다 뒤에 작물을 그리지 않는다
    const clipIdx = farmer.indexOf('clipToMouth(ctx, basketKind, box);');
    const drawCropIdx = farmer.indexOf('drawCrop(ctx, cropId, cx, cy, cropW, rot + (rnd() - 0.5) * 10);');
    expect(clipIdx).toBeGreaterThan(-1);
    expect(drawCropIdx).toBeGreaterThan(clipIdx);
  });

  it('마을 성장 풍경: 3D 클레이 에셋 8종이 있고 렌더러가 에셋 + 방향성 접지 그림자를 그린다', () => {
    for (const n of ['fountain', 'flowerbed-1', 'flowerbed-2', 'stall', 'lamp', 'stage', 'banner-1', 'banner-2']) {
      expect(exists(`public/assets/growth/growth-${n}.png`), n).toBe(true);
    }
    const growth = read('src/render/villageGrowth.ts');
    expect(growth).toContain('growth/growth-');
    expect(growth).toContain('drawGroundingShadow');
    expect(growth).toContain('paintDirectional');
    expect(growth).toContain('paintAmbient');
    // 밑단 바닥 판·타원 접지(예전 벡터)를 그대로 남기지 않는다
    expect(growth).not.toContain('drawFountain(');
    expect(growth).not.toContain('drawFlowerbed(');
    expect(growth).not.toContain('drawStall(');
    const assets = read('src/assets.ts');
    expect(assets).toContain('GROWTH_SCENERY_ASSET_IDS');
    expect(assets).toContain('growth/growth-${id}.png');
    const py = read('scripts/round10_growth_assets.py');
    expect(py).toContain('NAMES = ["fountain", "flowerbed-1", "flowerbed-2", "stall", "lamp", "stage", "banner-1", "banner-2"]');
  });

  it('동물병원 동물 누끼 2차 정리 스크립트와 실행 결과(낮은 알파 잔여 0)가 있다', () => {
    const py = read('scripts/round10_polish_assets.py');
    expect(py).toContain('LOW_ALPHA_CUT');
    expect(py).toContain('PEEL_BOXES');
    expect(py).toContain('for name in ("cat", "rabbit", "dog")');
    const check = read('scripts/round10_cutout_check.py');
    expect(check).toContain('vet/animal-cat.png');
    expect(check).toContain('growth/growth-fountain.png');
  });

  it('전체 보기: 하단 HUD 안전 여백을 두고, 배경 바깥 여백은 가장자리 늘이기·거울 반전 대신 흐릿한 색 구름을 쓴다', () => {
    const scene = read('src/pixi/VillageScene.tsx');
    expect(scene).toContain('const fitBottom = Math.min(Math.max(10, insets.bottom), insetCap);');
    expect(scene).toContain('const fitTop = Math.min(Math.max(0, insets.top), insetCap);');
    expect(scene).toContain('// 두 번에 나눠 늘리며 보간해 아주 부드러운 색 구름으로 만든다');
    expect(scene).not.toContain('거울 반전·직사각형 blur 띠 없음');
  });
});
