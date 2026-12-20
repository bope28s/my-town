/**
 * 나만의 마을 v2 검증 + 스크린샷
 *  - `npm run build` 후 `vite preview` 서버를 띄워 Playwright로 실제 플레이 루프를 끝까지 실행한다.
 *  - 새 타이틀(시작하기/이어하기 → 슬롯 선택 모달), 드레싱 룸 탭·썸네일, 확장 마을(줌인 포커스·드래그 스크롤·전체 보기),
 *    넓은 2:1 아이소메트릭 빵집 내부(격자 하이라이트), 매트 클레이 제빵을 검증한다.
 *  - 모바일 가로(844×390), 태블릿(1024×768), 데스크톱(1280×800) + 세로 회전 안내
 *  - 실행: LD_LIBRARY_PATH=... TMPDIR=... node scripts/screenshots.mjs
 *  - 환경변수: CHROME_PATH(기본 /workspace/tmp-browser/chromium), ONLY=mobile|tablet|desktop
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = Number(process.env.PORT ?? 4327);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: 'mobile', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, hasTouch: true, wheel: false },
  { key: 'tablet', viewport: { width: 1024, height: 768 }, dpr: 2, isMobile: true, hasTouch: true, wheel: false },
  { key: 'desktop', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false, wheel: true },
];

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

async function waitForServer(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(200);
  }
  return false;
}

async function dragMouse(page, x1, y1, x2, y2, steps = 10, onBeforeUp) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
    await sleep(14);
  }
  await sleep(80);
  if (onBeforeUp) await onBeforeUp();
  await page.mouse.up();
}

async function runFlow(browser, cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  let failCount = 0;
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    if (!cond) failCount += 1;
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  const shot = async (page, name) => {
    await page.screenshot({ path: path.join(dir, `${name}.png`) });
  };
  const tap = async (page, sel) => {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const clickPoint = async (page, x, y) => {
    if (cfg.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const inViewport = async (page, sel) => {
    return await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return { ok: false, info: 'missing' };
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const inside = r.width > 4 && r.height > 4 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
      const noHScroll = document.documentElement.scrollWidth <= vw + 1;
      return { ok: inside && noHScroll, info: `rect=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)} vp=${vw}x${vh} scrollW=${document.documentElement.scrollWidth}` };
    }, sel);
  };

  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.isMobile,
    hasTouch: cfg.hasTouch,
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });

  const W = cfg.viewport.width;
  const H = cfg.viewport.height;

  // ── 타이틀 (마을 전경 배경 + 시작하기/이어하기) ──────────
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 });
  await sleep(900);
  await shot(page, '01-title');
  ok('타이틀 로고 표시', (await page.locator('[data-testid=game-logo]').innerText()) === '나만의 마을');
  ok('타이틀 시작하기·이어하기 버튼 표시', await page.locator('[data-testid=title-start-btn]').isVisible() && await page.locator('[data-testid=title-continue-btn]').isVisible());
  ok('타이틀에 슬롯 카드가 바로 노출되지 않음', (await page.locator('.slot-card').count()) === 0 && !(await page.locator('[data-testid=slot-select-modal]').isVisible().catch(() => false)));
  const titleView = await inViewport(page, '.title-hero-card');
  ok('타이틀 레이아웃 화면 안에 맞음', titleView.ok, titleView.info);
  const titleBg = await page.evaluate(() => {
    const el = document.querySelector('.title-bg-img');
    if (!el) return '';
    return getComputedStyle(el).backgroundImage;
  });
  ok('타이틀 마을 전경 배경 적용', titleBg.includes('title-bg.jpg'), titleBg);

  // ── 슬롯 선택 모달 ──────────────────────────────────────
  await tap(page, '[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(400);
  await shot(page, '01b-slots');
  ok('시작하기 → 저장 슬롯 3개 선택 모달', (await page.locator('.slot-empty').count()) === 3 && await page.locator('[data-testid=slot-select-modal]').isVisible());
  const slotsView = await inViewport(page, '[data-testid=slot-3]');
  ok('슬롯 카드 3개가 모달 화면 안에 맞음', slotsView.ok, slotsView.info);

  // ── 마을 만들기 ────────────────────────────────────────
  await tap(page, '[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(400);
  await page.locator('.name-panel .chip', { hasText: '몽글몽글 마을' }).click();
  await sleep(150);
  ok('첫 직업 후보 4개', (await page.locator('.job-card').count()) === 4);
  ok('제빵사 기본 선택', (await page.locator('[data-testid=job-card-baker]').getAttribute('aria-pressed')) === 'true');
  ok('만들기 화면 가로 넘침 없음', (await inViewport(page, '[data-testid=to-resident-btn]')).ok);
  await tap(page, '[data-testid=job-card-florist]');
  await sleep(250);
  ok('준비 중 직업은 다정한 안내', (await page.locator('[data-testid=toast]').innerText()).includes('플로리스트'));
  await sleep(2600); // 안내 토스트가 사라진 뒤 깔끔한 스크린샷
  await shot(page, '02-create-village');

  await tap(page, '[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(450);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  // 얼굴 탭: 피부색·머리색 스와치
  ok('드레싱 룸 기본 탭은 얼굴', (await page.locator('[data-testid=dress-tab-face]').getAttribute('aria-selected')) === 'true');
  await page.locator('.swatch[aria-label="피부색 살구"]').click();
  await page.locator('.swatch[aria-label="머리색 고동색"]').click();
  await sleep(200);
  ok('얼굴 탭에서 피부색 선택', (await page.locator('.swatch[aria-label="피부색 살구"]').getAttribute('aria-pressed')) === 'true');
  // 헤어 탭: 그림 썸네일 5종
  await tap(page, '[data-testid=dress-tab-hair]');
  await sleep(300);
  ok('헤어 탭: 그림 썸네일 5종', (await page.locator('[data-testid=dress-body-hair] .thumb-card').count()) === 5);
  const hairThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-hair] .thumb-img img')).map((im) => ({ w: im.naturalWidth, src: im.src.slice(0, 22) })),
  );
  ok('헤어 썸네일 이미지 실제 렌더', hairThumbs.length === 5 && hairThumbs.every((t) => t.w > 50 && t.src.startsWith('data:image/png')), hairThumbs.map((t) => t.w).join(','));
  await tap(page, '[data-testid=hair-ponytail]');
  await sleep(250);
  ok('헤어 썸네일로 양갈래 선택', (await page.locator('[data-testid=hair-ponytail]').getAttribute('aria-pressed')) === 'true');
  ok('왼쪽 전용 무대에 캐릭터 표시', (await inViewport(page, '.dress-stage')).ok && (await page.locator('.dress-avatar img').boundingBox()) !== null);
  const randomBox = await page.locator('[data-testid=random-resident]').boundingBox();
  const avatarBox = await page.locator('.dress-avatar img').boundingBox();
  const stageBox = await page.locator('.dress-stage').boundingBox();
  const randomInCorner = randomBox && stageBox && randomBox.y + randomBox.height < stageBox.y + stageBox.height * 0.35 && randomBox.x + randomBox.width > stageBox.x + stageBox.width * 0.72;
  ok('랜덤 버튼은 무대 구석의 작은 아이콘 버튼(캐릭터 발끝과 분리)', randomInCorner && randomBox.width <= 44 && (!avatarBox || avatarBox.y + avatarBox.height <= stageBox.y + stageBox.height + 1), `random=${Math.round(randomBox?.x)},${Math.round(randomBox?.y)} ${Math.round(randomBox?.width)}px`);
  await shot(page, '03-create-resident');

  // 의상 탭: 그림 썸네일 4종 + 옷 색
  await tap(page, '[data-testid=dress-tab-outfit]');
  await sleep(300);
  ok('의상 탭: 그림 썸네일 4종', (await page.locator('[data-testid=dress-body-outfit] .thumb-card').count()) === 4);
  await tap(page, '[data-testid=outfit-overalls]');
  await page.locator('.swatch[aria-label="옷 색 민트"]').click();
  await sleep(300);
  ok('의상 썸네일로 멜빵 선택', (await page.locator('[data-testid=outfit-overalls]').getAttribute('aria-pressed')) === 'true');
  ok('주민 화면 입장 버튼 화면 안에 있음', (await inViewport(page, '[data-testid=enter-village-btn]')).ok);
  await shot(page, '03b-create-resident-outfit');
  await tap(page, '[data-testid=enter-village-btn]');

  // ── 마을 지도 (확장 월드 + 줌인 포커스 + 드래그 스크롤) ──
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=village-canvas] canvas', { timeout: 10000 });
  await sleep(1400);
  await shot(page, '04-village');
  const audio1 = await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState());
  ok('첫 조작 후 AudioContext 활성화', audio1.unlocked === true, audio1.contextState);
  ok('마을 배경음 재생', audio1.musicTheme === 'village');
  ok('효과음 재생 기록', audio1.sfxCount > 0, `${audio1.sfxCount}회`);
  ok('마을 HUD 가로 넘침 없음', (await inViewport(page, '[data-testid=open-settings]')).ok && (await inViewport(page, '[data-testid=village-hint]')).ok);
  ok('전체 보기 버튼 화면 안에 있음', (await inViewport(page, '[data-testid=zoom-reset]')).ok);

  const v1 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 월드 2400×1600 확장', v1.view.vw > 0 && v1.plots.count === 9, `plots=${v1.plots.count}`);
  ok('첫 진입은 줌인(포커스) 배율', v1.view.whole === false && Math.abs(v1.view.z - 1) < 0.001 && v1.view.scale > v1.view.fitScale * 1.25, `scale=${v1.view.scale.toFixed(3)} fit=${v1.view.fitScale.toFixed(3)} focus=${v1.view.focusScale.toFixed(3)}`);
  // 빵집 지붕이 화면 위쪽(상단 바 아래)까지 온전히 들어오는지
  const roofPx = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const b = s.bakery;
    const roof = window.__MT_VILLAGE__.logicalToClient(b.x, b.y - 262);
    const sign = window.__MT_VILLAGE__.logicalToClient(b.x, b.y + 46);
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    return { roofY: roof.y, signY: sign.y, cvTop: cv.top, cvBottom: cv.bottom, roofX: roof.x, cvLeft: cv.left, cvRight: cv.right };
  });
  ok('달콤 베이커리 지붕이 잘리지 않고 화면 안에 들어옴', roofPx.roofY >= roofPx.cvTop + 2 && roofPx.signY <= roofPx.cvBottom && roofPx.roofX > roofPx.cvLeft + 40 && roofPx.roofX < roofPx.cvRight - 40, `roofY=${Math.round(roofPx.roofY)} canvas=${Math.round(roofPx.cvTop)}..${Math.round(roofPx.cvBottom)}`);
  // 빈 부지 이름표는 기본 숨김
  ok('빈 부지 직업 이름표 기본 숨김', v1.plots.labelsVisible.length === 0 && v1.plots.selected === null);
  ok('내 주민 광장 배치', !!v1.guides.player && Math.abs(v1.guides.player.x - 600) < 2);
  // 왼쪽을 바라볼 때 발밑 이름표까지 좌우 반전되던 버그 수정 확인
  ok('왼쪽을 보는 주민의 이름표가 좌우 반전되지 않음', Math.abs(v1.guides.player.tagFlip ?? 1) === 1, `tagFlip=${v1.guides.player.tagFlip}`);

  // 말풍선: 한 번에 최대 1개만 (겹침 없음) + NPC 걷기
  let maxBubbles = 0;
  const speakers = new Set();
  const recordBubbles = (g) => {
    const active = ['mina', 'toto', 'player'].filter((k) => g[k].bubble);
    maxBubbles = Math.max(maxBubbles, active.length);
    for (const k of active) speakers.add(k);
  };
  const posA = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides);
  const tStart = Date.now();
  while (Date.now() - tStart < 6000) {
    const snap = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides);
    recordBubbles(snap);
    if (speakers.size >= 2 && Date.now() - tStart > 1200) break;
    await sleep(220);
  }
  // 느린 기기(소프트웨어 렌더링)에서는 자연 순서가 늦을 수 있어, 두 번째 친구 말풍선을 바로 띄워 교체도 확인한다
  if (speakers.size < 2) {
    await page.evaluate(() => window.__MT_VILLAGE__.showNpcBubble('toto'));
    await sleep(260);
    recordBubbles(await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides));
  }
  ok('NPC 말풍선은 한 번에 최대 1개만 표시(겹침 없음)', maxBubbles <= 1 && speakers.size >= 2, `max=${maxBubbles} speakers=${[...speakers].join(',')}`);
  const v2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const minaMoved = Math.hypot(v2.guides.mina.x - posA.mina.x, v2.guides.mina.y - posA.mina.y);
  const totoMoved = Math.hypot(v2.guides.toto.x - posA.toto.x, v2.guides.toto.y - posA.toto.y);
  ok('안내 NPC 걷기 애니메이션', minaMoved > 4 || totoMoved > 4, `미나 ${minaMoved.toFixed(1)} · 토토 ${totoMoved.toFixed(1)}`);
  ok('안내 NPC 2명 표시', !!v1.guides.mina && !!v1.guides.toto);

  // 빈 부지 선택 → 그때만 이름표 표시 + 안내 토스트
  const p7pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p7'));
  await clickPoint(page, p7pt.x, p7pt.y);
  await sleep(450);
  const vPlot = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('빈 부지를 누르면 이름표가 표시됨', vPlot.plots.selected === 'p7' && vPlot.plots.labelsVisible.length === 1 && vPlot.plots.labelsVisible[0] === 'p7', JSON.stringify(vPlot.plots));
  ok('빈 부지 안내 토스트(작곡가)', (await page.locator('[data-testid=toast]').innerText()).includes('작곡가'));
  await shot(page, '04b-village-plot-selected');
  // 빈 땅을 누르면 선택 해제
  const emptyGround = await page.evaluate(() => window.__MT_VILLAGE__.logicalToClient(1150, 900));
  await clickPoint(page, emptyGround.x, emptyGround.y);
  await sleep(300);
  const vPlot2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('빈 땅을 누르면 부지 이름표 다시 숨김', vPlot2.plots.selected === null && vPlot2.plots.labelsVisible.length === 0);

  // 확대 버튼 · 끌어서 스크롤(팬) · 전체 보기
  await tap(page, '[data-testid=zoom-in]');
  await sleep(120);
  await tap(page, '[data-testid=zoom-in]');
  await sleep(150);
  const zIn = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view.z);
  ok('확대 버튼', zIn > 1.3, `z=${zIn.toFixed(2)}`);
  const ox0 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view.ox);
  await dragMouse(page, W * 0.5, H * 0.42, W * 0.5 - 80, H * 0.42 - 20, 6);
  await sleep(180);
  const viewPan = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view);
  ok('마을 끌어서 둘러보기(스크롤 팬)', Math.abs(viewPan.ox - ox0) > 20, `Δox=${(viewPan.ox - ox0).toFixed(1)}`);
  await tap(page, '[data-testid=zoom-reset]');
  await sleep(220);
  const viewWhole = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view);
  ok('전체 보기 버튼 → 마을 전체 줌아웃', viewWhole.whole === true && Math.abs(viewWhole.scale - viewWhole.fitScale) < 0.01, `scale=${viewWhole.scale.toFixed(3)} fit=${viewWhole.fitScale.toFixed(3)}`);
  await shot(page, '04c-village-whole');
  await page.evaluate(() => window.__MT_VILLAGE__.focusView());
  await sleep(200);
  const viewFocus = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view);
  ok('포커스 보기 복귀', viewFocus.whole === false && Math.abs(viewFocus.scale - viewFocus.focusScale) < 0.01);

  if (cfg.wheel) {
    const zBeforeWheel = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view.z);
    await page.mouse.move(W * 0.5, H * 0.55);
    await page.mouse.wheel(0, -260);
    await sleep(200);
    const zWheel = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view.z);
    ok('마우스 휠 확대', zWheel > zBeforeWheel * 1.04, `z=${zWheel.toFixed(2)}`);
    await page.evaluate(() => window.__MT_VILLAGE__.focusView());
    await sleep(120);
  }

  // 내 주민 클릭 → 말풍선 (한 번에 1개)
  const nt = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    return window.__MT_VILLAGE__.logicalToClient(s.guides.player.x, s.guides.player.y - 56);
  });
  await clickPoint(page, nt.x, nt.y);
  await sleep(350);
  const v3 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const bubbling = ['mina', 'toto', 'player'].filter((k) => v3.guides[k].bubble);
  ok('내 주민 눌러 말풍선', !!v3.guides.player.bubble && bubbling.length === 1, v3.guides.player.bubble ?? '');

  // 빵집 입장
  const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(page, bpt.x, bpt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 8000 });
  await sleep(1100);
  await shot(page, '05-interior');
  const snap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const roomView = await page.evaluate(() => window.__MT_INTERIOR__.getView());
  ok('빵집 내부 기본 가구 배치', snap0.placements.length === 12, `${snap0.placements.length}개`);
  ok('넓은 방 셸을 화면 안에 꽉 채움', roomView.scale > 0.5, `scale=${roomView.scale.toFixed(2)} vw=${roomView.vw} vh=${roomView.vh}`);
  ok('꾸미기 HUD·도크 화면 안에 맞음', (await inViewport(page, '[data-testid=furniture-dock]')).ok && (await inViewport(page, '[data-testid=bake-start-btn]')).ok, JSON.stringify(await inViewport(page, '[data-testid=bake-start-btn]')));
  const dockThumb = await page.locator('[data-testid=dock-item-oven] .dock-thumb').boundingBox();
  ok('도크 가구 썸네일 큼직하게', !!dockThumb && dockThumb.height >= 44, `thumbH=${Math.round(dockThumb?.height ?? 0)}`);

  // 테마 변경 (벽지·바닥)
  await tap(page, '[data-testid=dock-tab-theme]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-wp_mint]');
  await sleep(250);
  await tap(page, '[data-testid=dock-item-fl_checker]');
  await sleep(300);
  let d = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('벽지 테마 변경 저장', d.buildings[0].interiorLayout.wallpaper === 'wp_mint');
  ok('바닥 테마 변경 저장', d.buildings[0].interiorLayout.floor === 'fl_checker');

  // 도크에서 끌어다 놓기 (격자 스냅) + 드래그 중 격자 하이라이트(초록)
  await tap(page, '[data-testid=dock-tab-furniture]');
  await sleep(200);
  const card = page.locator('[data-testid=dock-item-table_round]');
  await card.scrollIntoViewIfNeeded();
  const cb = await card.boundingBox();
  const target1 = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(3, 1, 1, 1, 'floor'));
  let dragGuide = null;
  await dragMouse(page, cb.x + cb.width / 2, cb.y + cb.height / 2, target1.x, target1.y, 12, async () => {
    dragGuide = await page.evaluate(() => window.__MT_INTERIOR__.getGuideState());
  });
  await sleep(400);
  ok('드래그 중 바닥 격자 하이라이트(초록=배치 가능)', !!dragGuide && dragGuide.active && dragGuide.mode === 'target' && dragGuide.targetValid === true && dragGuide.targetGreen >= 1 && dragGuide.targetRed === 0, JSON.stringify(dragGuide));
  let snap1 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const added1 = snap1.placements.find((p) => p.itemId === 'table_round' && p.x === 3 && p.y === 1);
  ok('가구 끌어다 놓기 + 격자 스냅', !!added1 && snap1.placements.length === 13, `${snap1.placements.length}개`);

  // 탭해서 놓기 (누른 뒤 방을 누름) + 배치 모드 격자 하이라이트(초록/빨강)
  await tap(page, '[data-testid=dock-tab-plant]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-plant_monstera]');
  await sleep(250);
  ok('누르면 놓기 안내 배너', await page.locator('[data-testid=pending-banner]').isVisible());
  const gridGuide = await page.evaluate(() => window.__MT_INTERIOR__.getGuideState());
  ok('배치 선택 시 초록(가능)·빨강(가구 있음) 격자 하이라이트', gridGuide.active && gridGuide.mode === 'grid' && gridGuide.green > 0 && gridGuide.red > 0, JSON.stringify(gridGuide));
  await shot(page, '05b-interior-placing-guide');
  const target2 = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(5, 4, 1, 1, 'floor'));
  await page.mouse.click(target2.x, target2.y);
  await sleep(400);
  let snap2 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const added2 = snap2.placements.find((p) => p.itemId === 'plant_monstera' && p.x === 5 && p.y === 4);
  ok('가구 누르고 방 칸 눌러 놓기', !!added2 && snap2.placements.length === 14, `${snap2.placements.length}개`);

  // 놓인 가구를 이미 가구가 있는 칸으로 끌면 빨간 타깃 하이라이트 + 이동 거부
  const fromBad = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), added2.placementId);
  const occupied = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(0, 1, 1, 1, 'floor'));
  let badGuide = null;
  await dragMouse(page, fromBad.x, fromBad.y, occupied.x, occupied.y, 10, async () => {
    badGuide = await page.evaluate(() => window.__MT_INTERIOR__.getGuideState());
  });
  await sleep(400);
  ok('이미 가구가 있는 칸 드래그 → 빨간 하이라이트(불가) + 이동 안 됨', !!badGuide && badGuide.mode === 'target' && badGuide.targetValid === false && badGuide.targetRed >= 1, JSON.stringify(badGuide));
  let snapBad = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('불가 칸에 놓으려 하면 원래 자리 유지', !!snapBad.placements.find((p) => p.placementId === added2.placementId && p.x === 5 && p.y === 4));

  // 놓인 가구 끌어 옮기기
  const from = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), added2.placementId);
  const to = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(6, 4, 1, 1, 'floor'));
  await dragMouse(page, from.x, from.y, to.x, to.y, 10);
  await sleep(400);
  let snap3 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const movedPlant = snap3.placements.find((p) => p.placementId === added2.placementId);
  ok('놓인 가구 끌어 옮기기', !!movedPlant && movedPlant.x === 6 && movedPlant.y === 4, `${movedPlant?.x},${movedPlant?.y}`);

  // 가구 선택 → 돌리기 → 되돌리기
  const dt = snap3.placements.find((p) => p.itemId === 'dough_table');
  const dtPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), dt.placementId);
  await page.mouse.click(dtPt.x, dtPt.y);
  await sleep(300);
  ok('가구 선택 시 동작 막대', await page.locator('[data-testid=placement-bar]').isVisible());
  await tap(page, '[data-testid=rotate-placement-btn]');
  await sleep(350);
  let d2 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('가구 90도 회전', d2.placements.find((p) => p.placementId === dt.placementId).rotation === 90);
  await shot(page, '06-interior-edit');
  await tap(page, '[data-testid=undo-btn]');
  await sleep(350);
  let d3 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('되돌리기(Undo) 동작', d3.placements.find((p) => p.placementId === dt.placementId).rotation === 0);

  // 잠긴 가구 해금 프롬프트 → 구매 → 놓기
  await tap(page, '[data-testid=dock-tab-decor]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-balloon]');
  await page.waitForSelector('[data-testid=unlock-prompt]');
  await sleep(350);
  await shot(page, '07-unlock-prompt');
  await tap(page, '[data-testid=unlock-confirm]');
  await sleep(450);
  let d4 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('가구 해금 프롬프트로 열기 (30코인 차감)', d4.village.coins === 120 && d4.itemUnlocks.some((u) => u.itemId === 'balloon' && u.source === 'purchase'), `${d4.village.coins}코인`);
  await tap(page, '[data-testid=dock-item-balloon]');
  await sleep(200);
  const target3 = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(4, 4, 1, 1, 'floor'));
  await page.mouse.click(target3.x, target3.y);
  await sleep(400);
  let snap4 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const balloonPl = snap4.placements.find((p) => p.itemId === 'balloon' && p.x === 4 && p.y === 4);
  ok('해금한 풍선 세트 배치', !!balloonPl && snap4.placements.length === 15, `${snap4.placements.length}개`);
  await shot(page, '06b-interior-dressed');

  // ── 제빵사 첫 주문 ─────────────────────────────────────
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=baker-screen]');
  await page.waitForSelector('[data-testid=baker-canvas] canvas');
  await sleep(800);
  await shot(page, '08-baker-dough');
  const missionInfo = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const b = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === b.missionId);
    return { templateId: m?.templateId, conds: m?.concreteConditions ?? [], title: m?.orderTitle };
  });
  ok('첫 주문: 꼭 필요한 조건 2가지', missionInfo.templateId === 'baker-first' && missionInfo.conds.length === 2, missionInfo.conds.map((c) => c.label).join(' + '));
  ok('주문 패널·도구 화면 안에 맞음', (await inViewport(page, '[data-testid=baker-complete-btn]')).ok || (await inViewport(page, '[data-testid=baker-next-btn]')).ok);

  // 자유 선택: 별 모양 + 딸기 반죽 (주문 조건 아님)
  await tap(page, '[data-testid=shape-star]');
  await sleep(200);
  await tap(page, '[data-testid=dough-strawberry]');
  await sleep(500);
  await shot(page, '08b-baker-dough-chosen');
  await tap(page, '[data-testid=baker-next-btn]');
  await sleep(250);
  ok('오븐 단계 진입', (await page.evaluate(() => window.__MT_BAKER__.getOven().step)) === 'bake');
  await page.waitForFunction(() => {
    const o = window.__MT_BAKER__.getOven();
    return o.running && o.sweet;
  }, null, { timeout: 5000, polling: 10 });
  // 타이밍이 중요한 멈춤 버튼은 즉시 클릭한다 (실사용은 화면의 큰 버튼을 누름)
  await page.evaluate(() => document.querySelector('[data-testid=oven-stop-btn]').click());
  await sleep(700);
  const ovenState = await page.evaluate(() => window.__MT_BAKER__.getOven());
  ok('오븐 타이밍 멈추기', ovenState.locked === true && ovenState.running === false, `meter=${ovenState.meter.toFixed(2)}`);
  const bakeText = (await page.locator('[data-testid=bake-result]').innerText()).replace(/\s+/g, ' ');
  ok('오븐 결과 안내 표시', ['노릇노릇 딱 좋음', '몽글몽글 덜 익음', '바삭바삭 살짝 구움'].some((n) => bakeText.includes(n)), bakeText);
  await shot(page, '09-baker-oven');

  await tap(page, '[data-testid=baker-next-btn]');
  await sleep(700);
  ok('꾸미기 단계 진입', (await page.evaluate(() => window.__MT_BAKER__.getOven().step)) === 'decorate');
  await shot(page, '10-baker-decorate');

  // 분홍 크림
  await tap(page, '[data-testid=cream-pink]');
  await sleep(700);
  ok('분홍 크림 조건 충족', (await page.locator('[data-testid="cond-cream"]').getAttribute('data-met')) === 'true');
  // 딸기 토핑 끌어다 올리기
  const stage = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
  const topCard = page.locator('[data-testid=topping-strawberry]');
  const tb = await topCard.boundingBox();
  await dragMouse(page, tb.x + tb.width / 2, tb.y + tb.height / 2, stage.x - stage.r * 0.18, stage.y + stage.r * 0.08, 10);
  await sleep(500);
  // 자유 토핑: 하트 사탕을 눌러서 올리기
  await tap(page, '[data-testid=topping-heart_candy]');
  await sleep(220);
  await page.mouse.click(stage.x + stage.r * 0.55, stage.y - stage.r * 0.35);
  await sleep(500);
  ok('딸기 토핑 조건 충족', (await page.locator('[data-testid="cond-topping:strawberry"]').getAttribute('data-met')) === 'true');
  ok('조건과 무관한 하트 토핑도 자유롭게 추가', await page.locator('[data-testid=decorate-hint]').innerText().then((t) => t.includes('2개')));
  await shot(page, '11-baker-decorated');

  // 완성 → 결과 모달
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(700);
  await shot(page, '12-baker-result');
  ok('결과 모달 조건 체크 모두 통과', (await page.locator('[data-testid=result-checks] li.ok').count()) === 2);
  await page.locator('[data-testid=work-name-input]').fill('반짝별 딸기쿠키');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(800);
  await shot(page, '13-baker-saved');
  const dSave = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('보상: 코인 +35', dSave.village.coins === 155, `${dSave.village.coins}코인`);
  ok('보상: XP +20', dSave.jobProgress[0].xp === 20, `${dSave.jobProgress[0].xp}XP`);
  ok('작품 앨범 저장 + 이름 자유 지정', dSave.works.length === 1 && dSave.works[0].title === '반짝별 딸기쿠키');
  ok('자유 선택(별 모양·딸기 반죽·하트 토핑) 작품에 보존', dSave.works[0].payload.shape === 'star' && dSave.works[0].payload.doughColor === 'strawberry' && dSave.works[0].payload.toppings.some((t) => t.id === 'heart_candy'));
  ok('주문 미션 완료 처리', dSave.missions.find((m) => m.templateId === 'baker-first').status === 'completed');
  const dup = await page.evaluate(async () => {
    const s = window.__MY_TOWN__.getState();
    const w = s.data.works[0];
    return await s.completeOrder('중복', w.payload);
  });
  ok('중복 보상 차단(이미 완료된 주문)', dup.ok === false && dup.reason === 'already_completed');
  const dAfterDup = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('중복 시도 후 코인·작품 수 그대로', dAfterDup.village.coins === 155 && dAfterDup.works.length === 1);
  const audio2 = await page.evaluate(() => ({ ...window.__MY_TOWN_AUDIO__.getState(), history: [...window.__MY_TOWN_AUDIO__.sfxHistory] }));
  ok('사운드: 오븐 완료·코인·작품 완성 팡파레 재생', audio2.history.includes('ovenDone') && audio2.history.includes('coin') && audio2.history.includes('fanfare'), audio2.history.slice(-8).join(','));

  // ── 작품 앨범 ──────────────────────────────────────────
  await tap(page, '[data-testid=result-album-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(600);
  await shot(page, '14-album');
  ok('앨범에 작품 1개', (await page.locator('.work-card').count()) === 1);
  ok('앨범 카드 제목 일치', (await page.locator('.work-card-title').innerText()) === '반짝별 딸기쿠키');
  await tap(page, '[data-testid=work-card-0]');
  await page.waitForSelector('[data-testid=work-detail-modal]');
  await sleep(500);
  await shot(page, '15-album-detail');
  await page.locator('[data-testid=work-rename-input]').fill('반짝별 딸기쿠키 두번째');
  await tap(page, '[data-testid=work-rename-save]');
  await sleep(400);
  const dRen = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('앨범에서 작품 이름 바꾸기', dRen.works[0].title === '반짝별 딸기쿠키 두번째');

  // 앨범에서 꺼내 다시 꾸미기
  await tap(page, '[data-testid=work-reuse-btn]');
  await sleep(300);
  if (await page.locator('[data-testid=work-reuse-confirm]').isVisible().catch(() => false)) {
    await shot(page, '15a-album-reuse-confirm');
    await tap(page, '[data-testid=work-reuse-confirm]');
  }
  await page.waitForSelector('[data-testid=baker-screen]');
  await page.waitForSelector('[data-testid=baker-canvas] canvas');
  await sleep(900);
  ok('앨범 → 다시 꾸미기: 꾸미기 단계에서 시작', (await page.evaluate(() => window.__MT_BAKER__.getOven().step)) === 'decorate');
  ok('앨범 → 다시 꾸미기: 크림·토핑 그대로 복원', await page.locator('[data-testid=decorate-hint]').innerText().then((t) => t.includes('2개')));
  await shot(page, '15b-album-reuse');
  // 자유 창작으로 저장 (원본 유지 + 새 작품)
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(400);
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(500);
  const dFree = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('다시 꾸민 작품이 새 작품으로 저장 (원본 보존)', dFree.works.length === 2 && dFree.works.some((w) => w.title === '반짝별 딸기쿠키 두번째'));
  ok('자유 창작 첫 저장 XP +5 (20→25)', dFree.jobProgress[0].xp === 25);
  await tap(page, '[data-testid=result-interior-btn]');
  await page.waitForSelector('[data-testid=interior-screen]');
  await sleep(500);

  // ── 마을로 → 상점·오늘·설정·백업 ──────────────────────
  await tap(page, '[data-testid=interior-back-btn]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(900);
  await shot(page, '16-village-after-order');

  await tap(page, '[data-testid=open-shop]');
  await page.waitForSelector('[data-testid=shop-modal]');
  await sleep(450);
  await shot(page, '17-shop');
  const coinsBeforeShop = await page.evaluate(() => window.__MY_TOWN__.getData().village.coins);
  await tap(page, '[data-testid=shop-buy-stool]');
  await sleep(400);
  const dShop = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('상점에서 새 가구 열기 (15코인 차감)', dShop.village.coins === coinsBeforeShop - 15 && dShop.itemUnlocks.some((u) => u.itemId === 'stool' && u.source === 'purchase'), `${dShop.village.coins}코인`);
  await tap(page, '[data-testid=modal-close]');
  await sleep(250);

  await tap(page, '[data-testid=open-today]');
  await page.waitForSelector('[data-testid=today-modal]');
  await sleep(300);
  const todayTitle = await page.locator('[data-testid=today-order-title]').innerText();
  ok('오늘 모달에 다음 주문 안내', todayTitle.includes('의 부탁'), todayTitle);
  await shot(page, '17b-today');
  await tap(page, '[data-testid=modal-close]');
  await sleep(250);

  await tap(page, '[data-testid=open-settings]');
  await page.waitForSelector('[data-testid=settings-modal]');
  await sleep(350);
  await shot(page, '18-settings');
  // 배경음 볼륨
  await page.locator('[data-testid=music-volume]').evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, '30');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(500);
  const dVol = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('배경음 볼륨 저장 (30%)', Math.abs(dVol.settings.musicVolume - 0.3) < 0.01, String(dVol.settings.musicVolume));
  ok('오디오 엔진에 볼륨 반영', Math.abs((await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().musicVolume)) - 0.3) < 0.01);
  await tap(page, '[data-testid=mute-toggle]');
  await sleep(400);
  ok('전체 음소거 켜기', await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().muted === true));
  await tap(page, '[data-testid=mute-toggle]');
  await sleep(400);
  ok('전체 음소거 끄기', await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().muted === false));

  // 백업 내보내기 (다운로드)
  await sleep(300);
  const dlPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('[data-testid=export-backup-btn]').click();
  const download = await dlPromise;
  const dlPath = path.join(dir, 'backup-export.json');
  await download.saveAs(dlPath);
  const backupObj = JSON.parse(fs.readFileSync(dlPath, 'utf8'));
  ok('백업 JSON 내보내기', backupObj.format === 'my-town-backup' && backupObj.data.village.name === '몽글몽글 마을' && backupObj.data.works.length === 2 && backupObj.data.placements.length === 15, `${backupObj.data.works.length}작품 · ${backupObj.data.placements.length}배치`);
  ok('백업에 그래픽 원본 없이 참조 ID만 포함', !JSON.stringify(backupObj).includes('data:image') && backupObj.catalogVersion === 'catalog-1');

  // 잘못된 백업 거부
  const badPath = path.join(dir, '_bad-backup.json');
  fs.writeFileSync(badPath, '{"format":"my-town-backup","schemaVersion":1,"data":{"village":{"coins":-5}}}');
  await page.locator('[data-testid=import-backup-file]').setInputFiles(badPath);
  await sleep(400);
  ok('손상된 백업 파일 거부 + 안내', await page.locator('[data-testid=import-errors]').isVisible());
  await shot(page, '18b-settings-bad-import');
  fs.unlinkSync(badPath);

  // 올바른 백업 불러오기 (같은 슬롯 덮어쓰기)
  await page.locator('[data-testid=import-backup-file]').setInputFiles(dlPath);
  await page.waitForSelector('[data-testid=import-confirm]');
  await sleep(300);
  ok('백업 미리보기 요약 표시', (await page.locator('.import-summary').innerText()).includes('몽글몽글 마을'));
  await tap(page, '[data-testid=import-confirm-btn]');
  await sleep(900);
  const dImp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('백업 덮어쓰기 복원 성공', dImp.village.name === '몽글몽글 마을' && dImp.works.length === 2 && dImp.village.coins === coinsBeforeShop - 15 && dImp.itemUnlocks.some((u) => u.itemId === 'balloon'));
  await sleep(300);

  // ── 새로고침 후 타이틀 → 이어하기(슬롯 모달) ───────────
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 15000 });
  await sleep(800);
  await shot(page, '19-title-with-slot');
  ok('새로고침 후 타이틀 유지·이어하기 버튼', await page.locator('[data-testid=title-continue-btn]').isVisible());
  await tap(page, '[data-testid=title-continue-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(400);
  ok('이어하기 → 슬롯 모달에 저장된 마을 표시', (await page.locator('[data-testid=slot-1]').getAttribute('data-state')) === 'filled');
  ok('슬롯 카드에 마을 이름', (await page.locator('[data-testid=slot-1-name]').innerText()) === '몽글몽글 마을');
  await shot(page, '19b-slots-filled');
  await tap(page, '[data-testid=slot-1-continue]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(900);
  const dRe = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('이어하기: 코인·작품·해금 유지', dRe.village.coins === coinsBeforeShop - 15 && dRe.works.length === 2 && dRe.itemUnlocks.some((u) => u.itemId === 'stool') && dRe.itemUnlocks.some((u) => u.itemId === 'balloon'), `${dRe.village.coins}코인 · 작품 ${dRe.works.length}`);
  const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(page, bpt2.x, bpt2.y);
  await page.waitForSelector('[data-testid=interior-screen]');
  await page.waitForSelector('[data-testid=interior-canvas] canvas');
  await sleep(900);
  const snapRe = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('이어하기: 가구 배치 유지 (15개)', snapRe.placements.length === 15 && snapRe.placements.some((p) => p.itemId === 'balloon' && p.x === 4 && p.y === 4), `${snapRe.placements.length}개`);
  const dRe2 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('이어하기: 벽지·바닥 테마 유지', dRe2.buildings[0].interiorLayout.wallpaper === 'wp_mint' && dRe2.buildings[0].interiorLayout.floor === 'fl_checker');
  await shot(page, '20-interior-after-reload');

  // 콘솔 오류
  ok('console error 0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('page error 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  ok('실패한 네트워크 요청 0', failedResponses.length === 0, failedResponses.slice(0, 3).join(' | '));

  await ctx.close();

  // ── 세로 화면 안내 (모바일만) ──────────────────────────
  if (cfg.key === 'mobile') {
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const pp = await pctx.newPage();
    await pp.goto(URL, { waitUntil: 'load' });
    await pp.waitForSelector('[data-testid=rotate-overlay]', { timeout: 15000 });
    await sleep(800);
    const vis = await pp.locator('[data-testid=rotate-overlay]').isVisible();
    ok('세로 화면: 가로 회전 안내 오버레이', vis);
    await pp.screenshot({ path: path.join(OUT, 'portrait-rotate.png') });
    await pctx.close();
  }

  return { key: cfg.key, viewport: cfg.viewport, total: checks.length, failed: failCount, checks, consoleErrors, pageErrors, failedResponses };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  // vite preview 서버
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
  });
  server.stderr.on('data', (d) => {
    const s = String(d);
    if (s.toLowerCase().includes('error')) console.error('[preview]', s.trim());
  });
  const up = await waitForServer(URL);
  if (!up) {
    console.error('preview 서버가 뜨지 않았어요.');
    server.kill();
    process.exit(1);
  }
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const reports = [];
  let exitCode = 0;
  try {
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      const rep = await runFlow(browser, cfg);
      reports.push(rep);
      if (rep.failed > 0) exitCode = 1;
    }
  } catch (err) {
    console.error('검증 중 예외:', err);
    exitCode = 1;
  } finally {
    await browser.close();
    server.kill();
  }
  const reportPath = path.join(OUT, 'report.json');
  // ONLY로 일부 기기만 다시 돌렸을 때는 이전 결과와 합쳐서 세 기기 결과를 모두 남긴다
  let prevReports = [];
  try {
    const prev = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    prevReports = Array.isArray(prev.reports) ? prev.reports : [];
  } catch {
    prevReports = [];
  }
  const byKey = new Map(prevReports.map((r) => [r.key, r]));
  for (const r of reports) byKey.set(r.key, r);
  const ordered = ['mobile', 'tablet', 'desktop'].map((k) => byKey.get(k)).filter(Boolean);
  fs.writeFileSync(reportPath, JSON.stringify({ ranAt: new Date().toISOString(), reports: ordered }, null, 2));
  console.log('\n══════ 요약 ══════');
  for (const r of reports) {
    console.log(`[${r.key}] ${r.total - r.failed}/${r.total} 통과 · consoleErrors=${r.consoleErrors.length} pageErrors=${r.pageErrors.length}`);
    for (const c of r.checks.filter((x) => !x.ok)) console.log(`   ✗ ${c.name} — ${c.detail}`);
  }
  console.log(`스크린샷: ${OUT}`);
  process.exit(exitCode);
}

main();
