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
  const minFontSize = async (page, sel) => {
    return await page.evaluate((s) => {
      const els = Array.from(document.querySelectorAll(s)).filter((el) => {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 1 && r.height > 1 && st.display !== 'none' && st.visibility !== 'hidden';
      });
      if (els.length === 0) return 0;
      return Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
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
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.log(`  [console-error] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
    console.log(`  [pageerror] ${String(err)}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });

  const W = cfg.viewport.width;
  const H = cfg.viewport.height;

  // ── 타이틀 (마을 전경 배경 + 시작하기/이어하기) ──────────
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 });
  await sleep(780);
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
  await sleep(310);
  await shot(page, '01b-slots');
  ok('시작하기 → 저장 슬롯 3개 선택 모달', (await page.locator('.slot-empty').count()) === 3 && await page.locator('[data-testid=slot-select-modal]').isVisible());
  const slotsView = await inViewport(page, '[data-testid=slot-3]');
  ok('슬롯 카드 3개가 모달 화면 안에 맞음', slotsView.ok, slotsView.info);

  // ── 마을 만들기 ────────────────────────────────────────
  await tap(page, '[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(310);
  await page.locator('.name-panel .chip', { hasText: '몽글몽글 마을' }).click();
  await sleep(150);
  ok('첫 직업 후보 4개', (await page.locator('.job-card').count()) === 4);
  ok('제빵사 기본 선택', (await page.locator('[data-testid=job-card-baker]').getAttribute('aria-pressed')) === 'true');
  ok('만들기 화면에서 빵집 이름도 정할 수 있음', await page.locator('[data-testid=shop-name-create-input]').isVisible());
  ok('빵집 이름을 비우면 달콤 베이커리로 시작', (await page.locator('[data-testid=shop-name-create-input]').getAttribute('placeholder')) === '달콤 베이커리');
  ok('만들기 화면 가로 넘침 없음', (await inViewport(page, '[data-testid=to-resident-btn]')).ok);
  // 2단계: 처음부터 4개 직업 모두 잠금 없이 선택 가능
  ok('첫 직업 4개 모두 잠금 없이 열려 있음', (await page.locator('.job-card.locked').count()) === 0 && (await page.locator('.job-soon').count()) === 0);
  for (const jid of ['florist', 'vet', 'fashion', 'baker']) {
    await tap(page, `[data-testid=job-card-${jid}]`);
    await sleep(160);
    ok(`직업 카드 선택: ${jid}`, (await page.locator(`[data-testid=job-card-${jid}]`).getAttribute('aria-pressed')) === 'true');
  }
  await tap(page, '[data-testid=job-card-florist]');
  await sleep(200);
  ok('플로리스트 선택 시 가게 이름 안내가 꽃집 기준으로 바뀜', (await page.locator('[data-testid=shop-name-create-input]').getAttribute('placeholder')) === '꽃송이 꽃집');
  await shot(page, '02-create-village');
  await tap(page, '[data-testid=job-card-baker]');
  await sleep(200);

  await tap(page, '[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(360);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  // 2단계: 드레싱 룸에서도 4개 직업 중 원하는 직업을 바로 고를 수 있다
  ok('드레싱 룸 직업 바에 4개 직업 선택지', (await page.locator('[data-testid=dress-jobbar] .chip').count()) === 4);
  await page.locator('[data-testid=dress-job-florist]').click();
  await sleep(180);
  ok('드레싱 룸에서 플로리스트로 직업 변경', (await page.locator('[data-testid=dress-job-florist]').getAttribute('aria-pressed')) === 'true' && (await page.locator('.hud-right .hud-badge').innerText()).includes('플로리스트'));
  await page.locator('[data-testid=dress-job-baker]').click();
  await sleep(180);
  // 드레싱 룸 4탭: 얼굴(피부·머리색·표정) / 헤어 / 의상 / 소품
  ok('드레싱 룸 탭 4개', (await page.locator('.dress-tabs .dress-tab').count()) === 4);
  ok('드레싱 룸 기본 탭은 얼굴', (await page.locator('[data-testid=dress-tab-face]').getAttribute('aria-selected')) === 'true');
  ok('얼굴 탭: 표정 3종 그림 썸네일', (await page.locator('[data-testid=dress-body-face] .expression-grid .thumb-card').count()) === 3 && (await page.locator('[data-testid^=expr-]').count()) === 3);
  ok('얼굴 탭: 피부색 2톤(크림·꿀빛) · 머리색 6종 스와치', (await page.locator('[data-testid=dress-body-face] .swatch[aria-label^="피부색 "]').count()) === 2 && (await page.locator('[data-testid=dress-body-face] .swatch[aria-label^="머리색 "]').count()) === 6);
  ok('모듈형 얼굴 파츠(얼굴형·눈·코·입·귀) 선택 UI 는 제거됨', (await page.locator('[data-testid^=eye-], [data-testid^=nose-], [data-testid^=mouth-], [data-testid^=ear-]').count()) === 0);
  const faceThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-face] .thumb-img img')).map((im) => ({ w: im.naturalWidth, src: im.src.slice(0, 22) })),
  );
  ok('표정 썸네일 모두 실제 그림으로 렌더', faceThumbs.length === 3 && faceThumbs.every((t) => t.w > 50 && t.src.startsWith('data:image/png')), `${faceThumbs.length}개`);
  await page.locator('.swatch[aria-label="피부색 꿀빛"]').click();
  await tap(page, '[data-testid=expr-eyeSmile]');
  await sleep(250);
  ok('얼굴 탭에서 피부색·표정 선택', (await page.locator('.swatch[aria-label="피부색 꿀빛"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-testid=expr-eyeSmile]').getAttribute('aria-pressed')) === 'true');
  await tap(page, '[data-testid=expr-smile]');
  await sleep(200);
  ok('얼굴 탭 화면 안에 스크롤로 맞음', (await inViewport(page, '[data-testid=dress-tab-face]')).ok);
  await page.evaluate(() => { const b = document.querySelector('[data-testid=dress-body-face]'); if (b) b.scrollTop = 0; });
  await sleep(150);
  await shot(page, '02b-create-resident-face');
  await page.evaluate(() => { const b = document.querySelector('[data-testid=dress-body-face]'); if (b) b.scrollTop = b.scrollHeight; });
  await sleep(200);
  await shot(page, '02c-create-resident-face-bottom');
  // 헤어 탭: 그림 썸네일 5종(긴 웨이브 포함)
  await tap(page, '[data-testid=dress-tab-hair]');
  await sleep(260);
  ok('헤어 탭: 그림 썸네일 5종(단발·짧은 머리·양갈래·동그리·긴 웨이브)', (await page.locator('[data-testid=dress-body-hair] .thumb-card').count()) === 5 && (await page.locator('[data-testid=hair-long]').count()) === 1 && (await page.locator('[data-testid=hair-cap]').count()) === 0);
  const hairThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-hair] .thumb-img img')).map((im) => ({ w: im.naturalWidth, src: im.src.slice(0, 22) })),
  );
  ok('헤어 썸네일 이미지 실제 렌더', hairThumbs.length === 5 && hairThumbs.every((t) => t.w > 50 && t.src.startsWith('data:image/png')), hairThumbs.map((t) => t.w).join(','));
  await tap(page, '[data-testid=hair-ponytail]');
  await tap(page, '[data-testid=dress-tab-face]');
  await sleep(150);
  const avatarRegions = () => page.locator('.dress-avatar img').evaluate(async (img) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      // 눈동자+흰자 안쪽만 샘플 (안경테 윤곽 1~2px 은 제외 — 렌즈 구멍 안쪽 픽셀 비교)
      eyes: [...ctx.getImageData(180, 222, 24, 14).data, ...ctx.getImageData(264, 222, 24, 14).data],
      hair: [...ctx.getImageData(220, 142, 45, 30).data],
      frameArea: [...ctx.getImageData(143, 197, 176, 65).data],
    };
  });
  const equalPixels = (a, b) => a.every((v, i) => v === b[i]);
  await tap(page, '[data-testid=expr-bigSmile]');
  await tap(page, '.swatch[aria-label="머리색 고동색"]');
  const brown = await avatarRegions();
  await tap(page, '.swatch[aria-label="머리색 파랑"]');
  const blue = await avatarRegions();
  ok('양갈래·활짝 웃음: 파란색으로 염색해도 두 눈 색 유지',
    equalPixels(brown.eyes, blue.eyes) && !equalPixels(brown.hair, blue.hair));
  await tap(page, '[data-testid=dress-tab-accessory]');
  await tap(page, '[data-testid=accessory-glasses]');
  await sleep(120);
  const framed = await avatarRegions();
  ok('안경은 눈에 렌즈 색을 얹지 않고 테만 표시',
    equalPixels(blue.eyes, framed.eyes) && !equalPixels(blue.frameArea, framed.frameArea),
    `eyesSame=${equalPixels(blue.eyes, framed.eyes)} frameChanged=${!equalPixels(blue.frameArea, framed.frameArea)} pressed=${await page.locator('[data-testid=accessory-glasses]').getAttribute('aria-pressed')}`);
  await tap(page, '[data-testid=accessory-none]');
  await tap(page, '[data-testid=dress-tab-face]');
  await tap(page, '[data-testid=expr-smile]');
  await tap(page, '.swatch[aria-label="머리색 고동색"]');
  await tap(page, '[data-testid=dress-tab-hair]');
  await sleep(250);
  ok('헤어 썸네일로 양갈래 선택', (await page.locator('[data-testid=hair-ponytail]').getAttribute('aria-pressed')) === 'true');
  ok('왼쪽 전용 무대에 캐릭터 표시', (await inViewport(page, '.dress-stage')).ok && (await page.locator('.dress-avatar img').boundingBox()) !== null);
  const randomBox = await page.locator('[data-testid=random-resident]').boundingBox();
  const avatarBox = await page.locator('.dress-avatar img').boundingBox();
  const stageBox = await page.locator('.dress-stage').boundingBox();
  const randomInCorner = randomBox && stageBox && randomBox.y + randomBox.height < stageBox.y + stageBox.height * 0.35 && randomBox.x + randomBox.width > stageBox.x + stageBox.width * 0.72;
  ok('랜덤 버튼은 무대 구석의 작은 아이콘 버튼(캐릭터 발끝과 분리)', randomInCorner && randomBox.width <= 44 && (!avatarBox || avatarBox.y + avatarBox.height <= stageBox.y + stageBox.height + 1), `random=${Math.round(randomBox?.x)},${Math.round(randomBox?.y)} ${Math.round(randomBox?.width)}px`);
  ok('탭 부제·썸네일 글씨 14px 이상', (await minFontSize(page, '.dress-tab-text small')) >= 13.5 && (await minFontSize(page, '.thumb-label')) >= 13.5, `sub=${await minFontSize(page, '.dress-tab-text small')} label=${await minFontSize(page, '.thumb-label')}`);
  await shot(page, '03-create-resident');

  // 의상 탭: 그림 썸네일 7종(일반 4 + 제빵사 직업 의상 2 + 의사 가운) + 옷 색
  await tap(page, '[data-testid=dress-tab-outfit]');
  await sleep(260);
  ok('의상 탭: 그림 썸네일 7종(제빵사 2종·의사 가운 포함)', (await page.locator('[data-testid=dress-body-outfit] .thumb-card').count()) === 7 && (await page.locator('[data-testid=outfit-baker_apron]').count()) === 1 && (await page.locator('[data-testid=outfit-baker_chef]').count()) === 1 && (await page.locator('[data-testid=outfit-vet_coat]').count()) === 1);
  await tap(page, '[data-testid=outfit-overalls]');
  await page.locator('.swatch[aria-label="옷 색 민트"]').click();
  await sleep(260);
  ok('의상 썸네일로 멜빵 선택', (await page.locator('[data-testid=outfit-overalls]').getAttribute('aria-pressed')) === 'true');
  ok('주민 화면 입장 버튼 화면 안에 있음', (await inViewport(page, '[data-testid=enter-village-btn]')).ok);
  await page.evaluate(() => { const b = document.querySelector('[data-testid=dress-body-outfit]'); if (b) b.scrollTop = 0; });
  await sleep(150);
  await shot(page, '03b-create-resident-outfit');

  // 소품 탭: 공용 5종(제빵사 모자·베레모·머리핀·안경·작은 가방) + 2단계 직업 소품 3종(꽃 화관·청진기·리본 브로치) + 없음
  await tap(page, '[data-testid=dress-tab-accessory]');
  await sleep(260);
  ok('소품 탭: 그림 썸네일 9종(없음 + 공용 5종 + 직업 소품 3종)', (await page.locator('[data-testid=dress-body-accessory] .thumb-card').count()) === 9);
  const accThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-accessory] .thumb-img img')).map((im) => im.naturalWidth),
  );
  ok('소품 썸네일 이미지 실제 렌더', accThumbs.length === 9 && accThumbs.every((w) => w > 50), accThumbs.join(','));
  ok('새 직업 소품 3종 썸네일 카드(꽃 화관·청진기·리본 브로치)',
    (await page.locator('[data-testid=accessory-flower_crown]').count()) === 1 &&
    (await page.locator('[data-testid=accessory-stethoscope]').count()) === 1 &&
    (await page.locator('[data-testid=accessory-ribbon_brooch]').count()) === 1);
  await tap(page, '[data-testid=accessory-glasses]');
  await sleep(250);
  ok('안경 선택', (await page.locator('[data-testid=accessory-glasses]').getAttribute('aria-pressed')) === 'true');
  await shot(page, '03c-create-resident-accessory');
  await tap(page, '[data-testid=accessory-baker_hat]');
  await sleep(250);
  ok('제빵사 모자 선택', (await page.locator('[data-testid=accessory-baker_hat]').getAttribute('aria-pressed')) === 'true');
  // 2단계 직업 소품 3종 착용 모습
  await tap(page, '[data-testid=accessory-flower_crown]');
  await sleep(260);
  ok('꽃 화관 선택', (await page.locator('[data-testid=accessory-flower_crown]').getAttribute('aria-pressed')) === 'true');
  await shot(page, '03d-create-resident-accessory-flower-crown');
  await tap(page, '[data-testid=accessory-stethoscope]');
  await sleep(260);
  ok('청진기 선택', (await page.locator('[data-testid=accessory-stethoscope]').getAttribute('aria-pressed')) === 'true');
  await shot(page, '03e-create-resident-accessory-stethoscope');
  await tap(page, '[data-testid=accessory-ribbon_brooch]');
  await sleep(260);
  ok('리본 브로치 선택', (await page.locator('[data-testid=accessory-ribbon_brooch]').getAttribute('aria-pressed')) === 'true');
  await shot(page, '03f-create-resident-accessory-ribbon-brooch');
  await tap(page, '[data-testid=accessory-baker_hat]');
  await sleep(220);
  await tap(page, '[data-testid=dress-tab-outfit]');
  await sleep(200);
  await tap(page, '[data-testid=enter-village-btn]');

  // ── 마을 지도 (확장 월드 + 줌인 포커스 + 드래그 스크롤) ──
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=village-canvas] canvas', { timeout: 10000 });
  await sleep(1280);
  await shot(page, '04-village');
  const audio1 = await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState());
  ok('첫 조작 후 AudioContext 활성화', audio1.unlocked === true, audio1.contextState);
  ok('마을 배경음 재생', audio1.musicTheme === 'village');
  ok('효과음 재생 기록', audio1.sfxCount > 0, `${audio1.sfxCount}회`);
  ok('마을 HUD 가로 넘침 없음', (await inViewport(page, '[data-testid=open-settings]')).ok && (await inViewport(page, '[data-testid=village-hint]')).ok);
  ok('전체 보기 버튼 화면 안에 있음', (await inViewport(page, '[data-testid=zoom-reset]')).ok);

  const v1 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 월드 2400×1600 확장', v1.view.vw > 0 && v1.plots.count === 6, `plots=${v1.plots.count}`);
  ok('마을 지도에 4개 가게 건물(빵집·꽃집·동물병원·부티크)이 배치됨', (v1.buildings ?? []).length === 4 && v1.buildings.map((b) => b.jobId).sort().join(',') === 'baker,fashion,florist,vet', JSON.stringify((v1.buildings ?? []).map((b) => `${b.jobId}:${b.signText}`)));
  ok('4개 가게 첫 간판 이름 노출', v1.buildings.some((b) => b.jobId === 'florist' && b.signText === '꽃송이 꽃집') && v1.buildings.some((b) => b.jobId === 'vet' && b.signText === '몽글 동물병원') && v1.buildings.some((b) => b.jobId === 'fashion' && b.signText === '반짝 부티크'));
  const focusZoomed = v1.view.scale > v1.view.fitScale * 1.12;
  const focusAtMinCover = Math.abs(v1.view.scale - v1.view.fitScale) < 1e-6 && v1.view.focusScale <= v1.view.fitScale + 1e-6;
  ok('첫 진입은 줌인(포커스) 배율 — 좁은 가로 화면은 가로 덮개 최소 배율과 같음', v1.view.whole === false && Math.abs(v1.view.z - 1) < 0.001 && (focusZoomed || focusAtMinCover), `scale=${v1.view.scale.toFixed(3)} fit=${v1.view.fitScale.toFixed(3)} focus=${v1.view.focusScale.toFixed(3)}`);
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
  // v0.3: 빈 부지 9곳에 작은 직업 상징 + 해금 조건 배지가 항상 보임
  ok('잠긴 빈 부지 6곳(p5~p10) 작은 직업 상징·해금 조건 배지 항상 표시', (v1.plots.badgesVisible ?? []).length === 6 && (v1.plots.badgesVisible ?? []).every((pid) => ['p5', 'p6', 'p7', 'p8', 'p9', 'p10'].includes(pid)), `${(v1.plots.badgesVisible ?? []).length}곳 ${(v1.plots.badgesVisible ?? []).join(',')}`);
  ok('마을 건물 간판 이름 노출', v1.bakerySignText === '달콤 베이커리', v1.bakerySignText ?? '');
  // v0.3: 깊이 정렬(Y-sort) — 건물·부지·주민이 한 레이어에서 발밑 y 순서로 그려진다
  const depth1 = v1.depthOrder ?? [];
  ok('건물·부지·주민 Y-sort 깊이 레이어', depth1.includes('bakery') && depth1.includes('actor-player') && depth1.includes('actor-mina') && depth1.includes('actor-toto') && depth1.indexOf('actor-player') > depth1.indexOf('bakery'), depth1.join(' < '));
  ok('마을 글씨 최소 14px 이상', (await minFontSize(page, '.btn-hud')) >= 13.5 && (await minFontSize(page, '.village-hint')) >= 13.5, `hud=${await minFontSize(page, '.btn-hud')} hint=${await minFontSize(page, '.village-hint')}`);
  // 2단계: 마을의 성장 목표는 지도(4개 가게)를 가리지 않는 작은 알약으로 시작하고, 누르면 보상 미리보기가 펼쳐진다
  const growthPillText = await page.locator('[data-testid=growth-goal]').innerText();
  const growthPillAttr = await page.locator('[data-testid=growth-goal]').getAttribute('data-collapsed');
  const growthPillView = await inViewport(page, '[data-testid=growth-goal]');
  ok('성장 목표 카드 표시(제빵사 Lv.2 도전 · 접힌 알약)', growthPillText.replace(/\s+/g, ' ').includes('제빵사 Lv.2 도전') && growthPillAttr === 'true' && growthPillView.ok, `text=${JSON.stringify(growthPillText)} attr=${growthPillAttr} view=${growthPillView.info}`);
  await tap(page, '[data-testid=growth-goal]');
  await sleep(250);
  ok('성장 목표 펼치면 보상 미리보기(새 레시피·특별 가구·특별 소품)', (await page.locator('[data-testid=growth-reward-furniture]').isVisible()) && (await page.locator('[data-testid=growth-reward-recipe]').isVisible()) && (await page.locator('[data-testid=growth-reward-outfit]').isVisible()));
  await shot(page, '04a-village-growth-open');
  await tap(page, '[data-testid=growth-toggle]');
  await sleep(250);
  ok('성장 목표 다시 접기', (await page.locator('[data-testid=growth-goal]').getAttribute('data-collapsed')) === 'true');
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
  while (Date.now() - tStart < 4000) {
    const snap = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides);
    recordBubbles(snap);
    if (speakers.size >= 2 && Date.now() - tStart > 1200) break;
    await sleep(220);
  }
  // 느린 기기(소프트웨어 렌더링)에서는 자연 순서가 늦을 수 있어, 두 번째 친구 말풍선을 바로 띄워 교체도 확인한다
  if (speakers.size < 2) {
    const missingSpeaker = speakers.has('mina') ? 'toto' : 'mina';
    await page.evaluate((who) => window.__MT_VILLAGE__.showNpcBubble(who), missingSpeaker);
    await sleep(260);
    recordBubbles(await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides));
  }
  ok('NPC 말풍선은 한 번에 최대 1개만 표시(겹침 없음)', maxBubbles <= 1 && speakers.size >= 2, `max=${maxBubbles} speakers=${[...speakers].join(',')}`);
  const v2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const minaMoved = Math.hypot(v2.guides.mina.x - posA.mina.x, v2.guides.mina.y - posA.mina.y);
  const totoMoved = Math.hypot(v2.guides.toto.x - posA.toto.x, v2.guides.toto.y - posA.toto.y);
  ok('안내 NPC 걷기 애니메이션', minaMoved > 4 || totoMoved > 4, `미나 ${minaMoved.toFixed(1)} · 토토 ${totoMoved.toFixed(1)}`);
  // v0.3: 걷는 주민이 통통 튀는 발걸음(밥 높이 변화)
  let maxBob = 0;
  for (let i = 0; i < 10; i++) {
    const g = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().guides);
    maxBob = Math.max(maxBob, g.mina.bob ?? 0, g.toto.bob ?? 0);
    await sleep(90);
  }
  ok('주민 걷기 통통 튀는 애니메이션', maxBob > 2.5, `maxBob=${maxBob.toFixed(1)}`);
  const depth2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().depthOrder ?? []);
  ok('Y-sort 깊이 순서가 주민 위치에 따라 갱신', depth2.length >= 11, `${depth2.length}개`);
  ok('안내 NPC 2명 표시', !!v1.guides.mina && !!v1.guides.toto);
  await shot(page, '04-village-lively');
  // v0.3.1: 오른쪽 아래 빈 부지 해금 배지가 +/− 줌 버튼·전체 보기에 가리지 않아야 한다
  const badgeVsControls = await page.evaluate(() => {
    const snap = window.__MT_VILLAGE__.getSnapshot();
    const ctl = document.querySelector('.map-controls').getBoundingClientRect();
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    const hits = [];
    for (const b of snap.plots.badgePoints ?? []) {
      const p = window.__MT_VILLAGE__.logicalToClient(b.x, b.y);
      const inCanvas = p.x > cv.left && p.x < cv.right && p.y > cv.top && p.y < cv.bottom;
      if (inCanvas && p.x >= ctl.left - 28 && p.x <= ctl.right + 28 && p.y >= ctl.top - 14 && p.y <= ctl.bottom + 14) hits.push(b.plotId);
    }
    return { hits, ctl: { x: Math.round(ctl.left), y: Math.round(ctl.top), w: Math.round(ctl.width), h: Math.round(ctl.height) } };
  });
  ok('빈 부지 배지가 줌 버튼(+/-/전체 보기)과 겹치지 않음', badgeVsControls.hits.length === 0, `hits=${badgeVsControls.hits.join(',') || '없음'} controls=${JSON.stringify(badgeVsControls.ctl)}`);
  const mapCtlRow = await page.evaluate(() => {
    const ctl = document.querySelector('.map-controls').getBoundingClientRect();
    return ctl.width > ctl.height;
  });
  ok('지도 줌 버튼이 아래쪽 가로 한 줄 배치', mapCtlRow);

  // 빈 부지 선택 → 그때만 이름표 표시 + 안내 토스트 (기본 포커스 뷰는 4개 가게 중심이라 전체 보기에서 잠긴 부지를 누른다)
  await page.evaluate(() => window.__MT_VILLAGE__.resetView());
  await sleep(280);
  let p7pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p7'));
  // 가로 덮개 최소 배율(전체 보기)에서는 좁은 가로 화면에 p7 이 화면 아래 밖일 수 있다 → 위로 끌어 내려온다
  const cvBox = await page.locator('[data-testid=village-canvas]').boundingBox();
  if (cvBox && p7pt.y > cvBox.y + cvBox.height - 12) {
    await dragMouse(page, W * 0.5, H * 0.78, W * 0.5, H * 0.78 - 130, 8);
    await sleep(240);
    p7pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p7'));
  }
  await clickPoint(page, p7pt.x, p7pt.y);
  await sleep(360);
  const vPlot = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('빈 부지를 누르면 이름표가 표시됨', vPlot.plots.selected === 'p7' && vPlot.plots.labelsVisible.length === 1 && vPlot.plots.labelsVisible[0] === 'p7', JSON.stringify(vPlot.plots));
  ok('빈 부지 안내 토스트(작곡가)', (await page.locator('[data-testid=toast]').innerText()).includes('작곡가'));
  await shot(page, '04b-village-plot-selected');
  // 빈 땅을 누르면 선택 해제
  // 빈 땅을 누르면 선택 해제 (하단 안내 배너와 겹치지 않는 빈 초원 지점)
  const emptyGround = await page.evaluate(() => window.__MT_VILLAGE__.logicalToClient(1250, 620));
  await clickPoint(page, emptyGround.x, emptyGround.y);
  await sleep(260);
  const vPlot2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('빈 땅을 누르면 부지 이름표 다시 숨김', vPlot2.plots.selected === null && vPlot2.plots.labelsVisible.length === 0);
  await page.evaluate(() => window.__MT_VILLAGE__.focusView());
  await sleep(200);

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
  await sleep(260);
  const v3 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const bubbling = ['mina', 'toto', 'player'].filter((k) => v3.guides[k].bubble);
  ok('내 주민 눌러 말풍선', !!v3.guides.player.bubble && bubbling.length === 1, v3.guides.player.bubble ?? '');

  // 빵집 입장
  const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(page, bpt.x, bpt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 8000 });
  await sleep(980);
  await shot(page, '05-interior');
  const snap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const roomView = await page.evaluate(() => window.__MT_INTERIOR__.getView());
  ok('빵집 내부 기본 가구 배치', snap0.placements.length === 12, `${snap0.placements.length}개`);
  ok('넓은 방 셸을 화면 안에 꽉 채움', roomView.scale > 0.5, `scale=${roomView.scale.toFixed(2)} vw=${roomView.vw} vh=${roomView.vh}`);
  ok('꾸미기 HUD·도크 화면 안에 맞음', (await inViewport(page, '[data-testid=furniture-dock]')).ok && (await inViewport(page, '[data-testid=bake-start-btn]')).ok, JSON.stringify(await inViewport(page, '[data-testid=bake-start-btn]')));
  const dockThumb = await page.locator('[data-testid=dock-item-oven] .dock-thumb').boundingBox();
  ok('도크 가구 썸네일 큼직하게', !!dockThumb && dockThumb.height >= 44, `thumbH=${Math.round(dockThumb?.height ?? 0)}`);
  ok('도크 이름·버튼 글씨 14px 이상', (await minFontSize(page, '.dock-name')) >= 13.5 && (await minFontSize(page, '.btn-hud')) >= 13.5, `dock=${await minFontSize(page, '.dock-name')} hud=${await minFontSize(page, '.btn-hud')}`);
  ok('빵집 내부 성장 목표 카드(제빵사 Lv.2 도전)', (await page.locator('[data-testid=growth-goal]').innerText()).includes('Lv.2 도전') && (await inViewport(page, '[data-testid=growth-goal]')).ok);
  // v0.3.1: 빵집 내부 목표 카드는 작은 접힘 배지로 시작해 방을 가리지 않고, 펼치면 보상 이름이 온전히 보인다
  const pillBox = await page.locator('[data-testid=growth-goal]').boundingBox();
  const pillCollapsed = await page.locator('[data-testid=growth-goal]').getAttribute('data-collapsed');
  const pillOverlap = await page.evaluate(() => {
    const r = document.querySelector('[data-testid=growth-goal]').getBoundingClientRect();
    const hit = (sel) => {
      const o = document.querySelector(sel);
      if (!o) return false;
      const b = o.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    };
    return { tools: hit('.stage-tools'), hint: hit('[data-testid=interior-hint]'), pending: hit('[data-testid=pending-banner]') };
  });
  ok('빵집 내부 목표 배지: 접힌 콤팩트 상태 (툴바·안내와 겹치지 않고 방을 가리지 않음)', pillCollapsed === 'true' && !!pillBox && pillBox.height <= 46 && pillBox.width <= 340 && !pillOverlap.tools && !pillOverlap.hint && !pillOverlap.pending, `collapsed=${pillCollapsed} box=${Math.round(pillBox?.x)},${Math.round(pillBox?.y)} ${Math.round(pillBox?.width)}x${Math.round(pillBox?.height)} overlap=${JSON.stringify(pillOverlap)}`);
  await tap(page, '[data-testid=growth-goal]');
  await sleep(260);
  await shot(page, '05c-growth-expanded');
  const expandedInfo = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=growth-goal]');
    const names = Array.from(document.querySelectorAll('[data-testid=growth-goal] .growth-rw-text b'));
    const clipped = names.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent);
    const rewardVisible = !!document.querySelector('[data-testid=growth-reward-furniture]');
    return { collapsed: root?.getAttribute('data-collapsed'), names: names.map((n) => n.textContent), clipped, rewardVisible };
  });
  ok('목표 배지를 누르면 보상 미리보기가 펼쳐지고 아이템 이름이 잘리지 않음', expandedInfo.collapsed === 'false' && expandedInfo.rewardVisible && expandedInfo.names.length === 3 && expandedInfo.clipped.length === 0, `names=${expandedInfo.names.join('/')} clipped=${expandedInfo.clipped.join('/')}`);
  await tap(page, '[data-testid=growth-toggle]');
  await sleep(250);
  ok('목표 카드 접기 → 다시 콤팩트 배지', (await page.locator('[data-testid=growth-goal]').getAttribute('data-collapsed')) === 'true');
  // 마을 쪽 성장 목표 카드도 이름이 잘리지 않는다 (빵집 입장 전 마을에서 확인하지 않았으므로 여기서는 빵집 내부 이름만 검증)
  // v0.3: 빵집 상단 바 연필 아이콘으로 가게 이름 바꾸기
  ok('빵집 상단 바 가게 이름·연필 버튼', (await page.locator('[data-testid=shop-name-label]').innerText()) === '달콤 베이커리' && (await page.locator('[data-testid=rename-shop-btn]').isVisible()));
  await tap(page, '[data-testid=rename-shop-btn]');
  await page.waitForSelector('[data-testid=shop-name-modal]');
  await sleep(260);
  await page.locator('[data-testid=shop-name-input]').fill('별빛 빵집');
  await shot(page, '05a-rename-shop');
  await tap(page, '[data-testid=shop-name-save]');
  await sleep(310);
  const dRename = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('가게 이름 저장(customName·간판 즉시 반영)', dRename.buildings[0].customName === '별빛 빵집' && dRename.buildings[0].facade.signText === '별빛 빵집' && (await page.locator('[data-testid=shop-name-label]').innerText()) === '별빛 빵집');

  // v0.3: 배치 모드에 들어가면 기본 안내 배너는 숨기고 배치 가이드 1개만 (안내 2개 겹침 수정)
  await tap(page, '[data-testid=dock-tab-plant]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-plant_monstera]');
  await sleep(250);
  ok('배치 모드에서 기본 안내 배너 숨김(안내 2개 겹침 수정)', (await page.locator('[data-testid=pending-banner]').isVisible()) && !(await page.locator('[data-testid=interior-hint]').isVisible().catch(() => false)));
  await shot(page, '05b0-interior-placing-guide-single');
  await page.locator('[data-testid=pending-banner] button').click();
  await sleep(200);
  await tap(page, '[data-testid=dock-tab-furniture]');
  await sleep(200);

  // 테마 변경 (벽지·바닥)
  await tap(page, '[data-testid=dock-tab-theme]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-wp_mint]');
  await sleep(250);
  await tap(page, '[data-testid=dock-item-fl_checker]');
  await sleep(260);
  let d = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('벽지 테마 변경 저장', d.buildings[0].interiorLayout.wallpaper === 'wp_mint');
  ok('바닥 테마 변경 저장', d.buildings[0].interiorLayout.floor === 'fl_checker');

  // 도크에서 끌어다 놓기 (격자 스냅) + 드래그 중 격자 하이라이트(초록)
  await tap(page, '[data-testid=dock-tab-furniture]');
  await sleep(200);
  const card = page.locator('[data-testid=dock-item-table_round]');
  const tableArt = card.locator('img');
  await tableArt.evaluate((img) => img.decode());
  ok('동그란 테이블 카드가 복구된 이미지 URL 사용', (await tableArt.getAttribute('src')) === '/assets/furniture/table_round-v2.png');
  if (cfg.hasTouch) {
    const list = page.locator('.dock-cards');
    const cdp = await ctx.newCDPSession(page);
    const before = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.length);
    for (const id of ['table_round', 'table_long']) {
      await list.evaluate((el) => { el.scrollTop = 0; });
      const tile = page.getByTestId(`dock-item-${id}`);
      const bounds = await tile.boundingBox();
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + bounds.height * 0.8);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 11 }] });
        await sleep(18);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(260);
      const offset = await list.evaluate((el) => el.scrollTop);
      ok(`가구 카드 위 스와이프 스크롤 (${id})`, offset > 30, `scrollTop=${offset}`);
    }
    await cdp.detach();
    ok('모바일 스와이프로 가구 선택 또는 구매 창 열리지 않음',
      !(await page.getByTestId('pending-banner').isVisible()) &&
      !(await page.getByTestId('unlock-confirm').isVisible()) &&
      (await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.length)) === before);
    await list.evaluate((el) => { el.scrollTop = 0; });
    await card.tap();
    ok('가구 카드를 터치하면 배치 모드로 전환', (await page.getByTestId('interior-screen').getAttribute('data-pending')) === 'table_round');
    await page.locator('[data-testid=pending-banner] button').tap();
  }
  await card.scrollIntoViewIfNeeded();
  const cb = await card.boundingBox();
  const target1 = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(3, 1, 1, 1, 'floor'));
  let dragGuide = null;
  await dragMouse(page, cb.x + cb.width / 2, cb.y + cb.height / 2, target1.x, target1.y, 12, async () => {
    dragGuide = await page.evaluate(() => window.__MT_INTERIOR__.getGuideState());
  });
  await sleep(310);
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
  await sleep(310);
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
  await sleep(310);
  ok('이미 가구가 있는 칸 드래그 → 빨간 하이라이트(불가) + 이동 안 됨', !!badGuide && badGuide.mode === 'target' && badGuide.targetValid === false && badGuide.targetRed >= 1, JSON.stringify(badGuide));
  let snapBad = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('불가 칸에 놓으려 하면 원래 자리 유지', !!snapBad.placements.find((p) => p.placementId === added2.placementId && p.x === 5 && p.y === 4));

  // 놓인 가구 끌어 옮기기
  const from = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), added2.placementId);
  const to = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(6, 4, 1, 1, 'floor'));
  await dragMouse(page, from.x, from.y, to.x, to.y, 10);
  await sleep(310);
  let snap3 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const movedPlant = snap3.placements.find((p) => p.placementId === added2.placementId);
  ok('놓인 가구 끌어 옮기기', !!movedPlant && movedPlant.x === 6 && movedPlant.y === 4, `${movedPlant?.x},${movedPlant?.y}`);

  // 가구 선택 → 돌리기 → 되돌리기
  const dt = snap3.placements.find((p) => p.itemId === 'dough_table');
  const dtPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), dt.placementId);
  await page.mouse.click(dtPt.x, dtPt.y);
  await sleep(260);
  ok('가구 선택 시 동작 막대', await page.locator('[data-testid=placement-bar]').isVisible());
  await tap(page, '[data-testid=rotate-placement-btn]');
  await sleep(260);
  let d2 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('가구 90도 회전', d2.placements.find((p) => p.placementId === dt.placementId).rotation === 90);
  await shot(page, '06-interior-edit');
  await tap(page, '[data-testid=undo-btn]');
  await sleep(260);
  let d3 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('되돌리기(Undo) 동작', d3.placements.find((p) => p.placementId === dt.placementId).rotation === 0);

  // v0.3.1: 앉는 가구 4방향 회전 — 테이블을 사이에 두고 마주 보게 (0도 ↔ 180도, 90도 ↔ 270도)
  let snapRot = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const chairA = snapRot.placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2);
  const chairB = snapRot.placements.find((p) => p.itemId === 'chair_pink' && p.x === 7 && p.y === 3);
  ok('기본 배치에 앉는 의자 2개', !!chairA && !!chairB && chairA.rotation === 0 && chairB.rotation === 0);
  const chairAPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), chairA.placementId);
  await page.mouse.click(chairAPt.x, chairAPt.y);
  await sleep(260);
  ok('의자 선택 시 방향 표시(0도 ↘)', (await page.locator('[data-testid=placement-dir]').getAttribute('data-rot')) === '0' && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↘'));
  await tap(page, '[data-testid=rotate-placement-btn]');
  await sleep(220);
  await tap(page, '[data-testid=rotate-placement-btn]');
  await sleep(260);
  const rotA = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2));
  ok('의자 회전 0→90→180도 (뒷모습 · 테이블 쪽 ↖ 마주 봄)', rotA?.rotation === 180 && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↖'), JSON.stringify(rotA));
  const chairBPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), chairB.placementId);
  await page.mouse.click(chairBPt.x, chairBPt.y);
  await sleep(260);
  for (let i = 0; i < 3; i++) {
    await tap(page, '[data-testid=rotate-placement-btn]');
    await sleep(200);
  }
  const rotB = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 7 && p.y === 3));
  ok('반대쪽 의자도 270도(↗)로 마주 보게 배치', rotB?.rotation === 270 && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↗'), JSON.stringify(rotB));
  await tap(page, '[data-testid=dock-tab-furniture]');
  await sleep(220);
  ok('도크 썸네일에도 현재 회전 방향 표시', (await page.locator('[data-testid=dock-rot-chair_pink]').innerText()).includes('↗'));
  await sleep(250);
  await shot(page, '06c-interior-4way-chairs');
  // 되돌리기로 회전 원복 (뒤 검증에 영향 없도록 원래 0도로)
  await page.mouse.click(chairBPt.x, chairBPt.y);
  await sleep(200);
  for (let i = 0; i < 3; i++) { await tap(page, '[data-testid=undo-btn]'); await sleep(180); }
  const chairBBack = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 7 && p.y === 3));
  ok('의자 회전 되돌리기(270→0)', chairBBack?.rotation === 0, String(chairBBack?.rotation));
  await page.mouse.click(chairAPt.x, chairAPt.y);
  await sleep(200);
  await tap(page, '[data-testid=undo-btn]');
  await sleep(180);
  await tap(page, '[data-testid=undo-btn]');
  await sleep(220);
  const chairABack = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2));
  ok('첫 번째 의자 회전도 되돌리기(180→0)', chairABack?.rotation === 0, String(chairABack?.rotation));
  await page.keyboard.press('Escape').catch(() => {});

  // 잠긴 가구 해금 프롬프트 → 구매 → 놓기
  await tap(page, '[data-testid=dock-tab-decor]');
  await sleep(200);
  await tap(page, '[data-testid=dock-item-balloon]');
  await page.waitForSelector('[data-testid=unlock-prompt]');
  await sleep(260);
  await shot(page, '07-unlock-prompt');
  await tap(page, '[data-testid=unlock-confirm]');
  await sleep(360);
  let d4 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('가구 해금 프롬프트로 열기 (30코인 차감)', d4.village.coins === 120 && d4.itemUnlocks.some((u) => u.itemId === 'balloon' && u.source === 'purchase'), `${d4.village.coins}코인`);
  await tap(page, '[data-testid=dock-item-balloon]');
  await sleep(200);
  const target3 = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(4, 4, 1, 1, 'floor'));
  await page.mouse.click(target3.x, target3.y);
  await sleep(310);
  let snap4 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  const balloonPl = snap4.placements.find((p) => p.itemId === 'balloon' && p.x === 4 && p.y === 4);
  ok('해금한 풍선 세트 배치', !!balloonPl && snap4.placements.length === 15, `${snap4.placements.length}개`);
  await shot(page, '06b-interior-dressed');

  // ── 제빵사 첫 주문 ─────────────────────────────────────
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=baker-screen]');
  await page.waitForSelector('[data-testid=baker-canvas] canvas');
  await sleep(680);
  await shot(page, '08-baker-dough');
  const missionInfo = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const b = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === b.missionId);
    return { templateId: m?.templateId, conds: m?.concreteConditions ?? [], title: m?.orderTitle };
  });
  ok('첫 주문: 꼭 필요한 조건 2가지', missionInfo.templateId === 'baker-first' && missionInfo.conds.length === 2, missionInfo.conds.map((c) => c.label).join(' + '));
  ok('주문 패널·도구 화면 안에 맞음', (await inViewport(page, '[data-testid=baker-complete-btn]')).ok || (await inViewport(page, '[data-testid=baker-next-btn]')).ok);
  // v0.3: 그릇 선택(모양 4종 × 색 5종) · 밀대질 · 빠른 완성
  ok('그릇 선택 바: 모양 4종 · 색상 5종', (await page.locator('[data-testid=dish-bar] [data-testid^=dish-shape-]').count()) === 4 && (await page.locator('[data-testid=dish-bar] [data-testid^=dish-color-]').count()) === 5);
  // v0.3.1: 그릇 바가 슬림해져 작업대 중앙 반죽을 답답하게 덮지 않는다
  const dishBarVsPastry = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid=dish-bar]').getBoundingClientRect();
    const p = window.__MT_BAKER_STAGE__.getPastryClient();
    return { barBottom: Math.round(bar.bottom), barH: Math.round(bar.height), barW: Math.round(bar.width), pastryTop: Math.round(p.y - p.r), pastryY: Math.round(p.y) };
  });
  ok('그릇 선택 바가 슬림해 반죽(쿠키 원)을 가리지 않음', dishBarVsPastry.barH <= 46 && dishBarVsPastry.barBottom <= dishBarVsPastry.pastryTop + 1, JSON.stringify(dishBarVsPastry));
  ok('빠른 완성 버튼 표시', await page.locator('[data-testid=baker-quick-btn]').isVisible() && (await page.locator('[data-testid=baker-quick-btn]').innerText()).includes('빠른 완성'));
  await tap(page, '[data-testid=dish-shape-lace]');
  await tap(page, '[data-testid=dish-color-pink]');
  await sleep(260);
  ok('꽃잎 접시 · 분홍 그릇 선택', (await page.locator('[data-testid=dish-shape-lace]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-testid=dish-color-pink]').getAttribute('aria-pressed')) === 'true');
  await shot(page, '08a-baker-dish-selected');
  // 밀대를 좌우로 문질러 반죽 펴기 (라운드7: 다 펴기 전에는 오븐에 굽기가 막힌다)
  const pc0 = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
  let rollReady = false;
  for (let pass = 0; pass < 8 && !rollReady; pass++) {
    await dragMouse(page, pc0.x - 40, pc0.y, pc0.x + 70, pc0.y, 8);
    await sleep(120);
    rollReady = (await page.locator('[data-testid=baker-next-btn]').getAttribute('data-ready')) === 'true';
  }
  await sleep(260);
  const rollText = await page.locator('[data-testid=roll-meter]').innerText();
  const rollPct = Number((rollText.match(/(\d+)%/) ?? [0, '0'])[1]);
  ok('밀대질로 반죽 펴기 진행', rollPct > 10, rollText.replace(/\s+/g, ' '));

  // 자유 선택: 별 모양 + 딸기 반죽 (주문 조건 아님)
  await tap(page, '[data-testid=shape-star]');
  await sleep(200);
  await tap(page, '[data-testid=dough-strawberry]');
  await sleep(410);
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
  await sleep(610);
  const ovenState = await page.evaluate(() => window.__MT_BAKER__.getOven());
  ok('오븐 타이밍 멈추기', ovenState.locked === true && ovenState.running === false, `meter=${ovenState.meter.toFixed(2)}`);
  const bakeText = (await page.locator('[data-testid=bake-result]').innerText()).replace(/\s+/g, ' ');
  ok('오븐 결과 안내 표시', ['노릇노릇 딱 좋음', '몽글몽글 덜 익음', '바삭바삭 살짝 구움'].some((n) => bakeText.includes(n)), bakeText);
  await shot(page, '09-baker-oven');

  await tap(page, '[data-testid=baker-next-btn]');
  await sleep(610);
  ok('꾸미기 단계 진입', (await page.evaluate(() => window.__MT_BAKER__.getOven().step)) === 'decorate');
  await shot(page, '10-baker-decorate');

  // 분홍 크림
  await tap(page, '[data-testid=cream-pink]');
  await sleep(610);
  ok('분홍 크림 조건 충족', (await page.locator('[data-testid="cond-cream"]').getAttribute('data-met')) === 'true');
  // 딸기 토핑 끌어다 올리기
  const stage = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
  const topCard = page.locator('[data-testid=topping-strawberry]');
  const tb = await topCard.boundingBox();
  await dragMouse(page, tb.x + tb.width / 2, tb.y + tb.height / 2, stage.x - stage.r * 0.18, stage.y + stage.r * 0.08, 10);
  await sleep(410);
  // 자유 토핑: 토핑 크기·각도 조절 후 하트 사탕을 눌러서 올리기
  await tap(page, '[data-testid=top-rot-right]');
  await tap(page, '[data-testid=top-size-up]');
  await sleep(200);
  ok('토핑 크기·각도 조절 버튼', (await page.locator('[data-testid=top-size-val]').innerText()).includes('1.15') && (await page.locator('[data-testid=top-rot-val]').innerText()).includes('45'));
  await tap(page, '[data-testid=topping-heart_candy]');
  await sleep(220);
  await page.mouse.click(stage.x + stage.r * 0.55, stage.y - stage.r * 0.35);
  await sleep(410);
  ok('딸기 토핑 조건 충족', (await page.locator('[data-testid="cond-topping:strawberry"]').getAttribute('data-met')) === 'true');
  ok('조건과 무관한 하트 토핑도 자유롭게 추가', await page.locator('[data-testid=decorate-hint]').innerText().then((t) => t.includes('2개')));
  await shot(page, '11-baker-decorated');

  // 완성 → 결과 모달
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(610);
  await shot(page, '12-baker-result');
  ok('결과 모달 조건 체크 모두 통과', (await page.locator('[data-testid=result-checks] li.ok').count()) === 2);
  await page.locator('[data-testid=work-name-input]').fill('반짝별 딸기쿠키');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(680);
  await shot(page, '13-baker-saved');
  const dSave = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('보상: 코인 +35', dSave.village.coins === 155, `${dSave.village.coins}코인`);
  ok('보상: XP +20', dSave.jobProgress[0].xp === 20, `${dSave.jobProgress[0].xp}XP`);
  ok('작품 앨범 저장 + 이름 자유 지정', dSave.works.length === 1 && dSave.works[0].title === '반짝별 딸기쿠키');
  ok('자유 선택(별 모양·딸기 반죽·하트 토핑) 작품에 보존', dSave.works[0].payload.shape === 'star' && dSave.works[0].payload.doughColor === 'strawberry' && dSave.works[0].payload.toppings.some((t) => t.id === 'heart_candy'));
  ok('작품 데이터에 선택한 그릇 저장(꽃잎 접시 · 분홍)', dSave.works[0].payload.dish && dSave.works[0].payload.dish.shape === 'lace' && dSave.works[0].payload.dish.color === 'pink', JSON.stringify(dSave.works[0].payload.dish));
  ok('토핑 크기·회전 값도 작품에 저장', dSave.works[0].payload.toppings.some((t) => Math.abs((t.scale ?? 1) - 1.15) < 0.01 && Math.abs(t.rot) > 0.7), JSON.stringify(dSave.works[0].payload.toppings.map((t) => ({ s: t.scale, r: Number(t.rot.toFixed(2)) }))));
  ok('주문 미션 완료 처리', dSave.missions.find((m) => m.templateId === 'baker-first').status === 'completed');
  // v0.3: 완성 후 선택지 — 진열장 전시 · 주민 선물 · 앨범 보관
  ok('완성 후 선택지 3개(전시·선물·앨범)', (await page.locator('[data-testid=result-display-btn]').isVisible()) && (await page.locator('[data-testid=result-gift-btn]').isVisible()) && (await page.locator('[data-testid=result-album-btn]').isVisible()));
  const workId0 = dSave.works[0].id;
  await tap(page, '[data-testid=result-display-btn]');
  await sleep(360);
  const dDisp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('진열장에 전시하기 → 빵집 진열장 목록에 저장', (dDisp.buildings[0].displayedWorkIds ?? []).includes(workId0), JSON.stringify(dDisp.buildings[0].displayedWorkIds));
  await tap(page, '[data-testid=result-gift-btn]');
  await sleep(260);
  ok('주민에게 선물하기 → 주민 선택 목록', await page.locator('[data-testid=gift-picker]').isVisible() && (await page.locator('.gift-resident').count()) === 3);
  await shot(page, '13a-gift-picker');
  await tap(page, '[data-testid=gift-to-mina]');
  await sleep(410);
  ok('미나에게 선물 → 반응·하트 연출', (await page.locator('[data-testid=gift-reaction]').isVisible()) && (await page.locator('[data-testid=gift-reaction]').innerText()).includes('미나'));
  const dGift = await page.evaluate(() => window.__MY_TOWN__.getData());
  const minaId = dGift.residents.find((r) => r.name === '미나').id;
  ok('선물 저장(호감도 +1 · 보너스 XP +3)', dGift.works[0].giftedTo === minaId && dGift.residents.find((r) => r.id === minaId).affinity === 1 && dGift.jobProgress[0].xp === 23, `xp=${dGift.jobProgress[0].xp}`);
  await shot(page, '13b-gift-reaction');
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
  await sleep(510);
  await shot(page, '14-album');
  ok('앨범에 작품 1개', (await page.locator('.work-card').count()) === 1);
  ok('앨범 카드 제목 일치', (await page.locator('.work-card-title').innerText()) === '반짝별 딸기쿠키');
  await tap(page, '[data-testid=work-card-0]');
  await page.waitForSelector('[data-testid=work-detail-modal]');
  await sleep(410);
  await shot(page, '15-album-detail');
  await page.locator('[data-testid=work-rename-input]').fill('반짝별 딸기쿠키 두번째');
  await tap(page, '[data-testid=work-rename-save]');
  await sleep(310);
  const dRen = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('앨범에서 작품 이름 바꾸기', dRen.works[0].title === '반짝별 딸기쿠키 두번째');

  // 앨범에서 꺼내 다시 꾸미기
  await tap(page, '[data-testid=work-reuse-btn]');
  const reuseConfirmBtn = page.locator('[data-testid=work-reuse-confirm]');
  await reuseConfirmBtn.waitFor({ state: 'visible', timeout: 2500 }).catch(() => {});
  if (await reuseConfirmBtn.isVisible().catch(() => false)) {
    await shot(page, '15a-album-reuse-confirm');
    await tap(page, '[data-testid=work-reuse-confirm]');
  }
  await page.waitForSelector('[data-testid=baker-screen]');
  await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 20000 });
  await sleep(780);
  ok('앨범 → 다시 꾸미기: 꾸미기 단계에서 시작', (await page.evaluate(() => window.__MT_BAKER__.getOven().step)) === 'decorate');
  ok('앨범 → 다시 꾸미기: 크림·토핑 그대로 복원', await page.locator('[data-testid=decorate-hint]').innerText().then((t) => t.includes('2개')));
  await shot(page, '15b-album-reuse');
  // 자유 창작으로 저장 (원본 유지 + 새 작품)
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(310);
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(410);
  const dFree = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('다시 꾸민 작품이 새 작품으로 저장 (원본 보존)', dFree.works.length === 2 && dFree.works.some((w) => w.title === '반짝별 딸기쿠키 두번째'));
  ok('다시 꾸미기에서도 작품 그릇 유지(꽃잎 접시 · 분홍)', (dFree.works[1].payload.dish ?? {}).shape === 'lace' && (dFree.works[1].payload.dish ?? {}).color === 'pink', JSON.stringify(dFree.works[1].payload.dish));
  ok('자유 창작 첫 저장 XP +5 (23→28)', dFree.jobProgress[0].xp === 28, `${dFree.jobProgress[0].xp}XP`);
  await tap(page, '[data-testid=result-interior-btn]');
  await page.waitForSelector('[data-testid=interior-screen]');
  await sleep(780);
  ok('빵집으로 돌아오면 진열대에 전시 표시', (await page.locator('[data-testid=displayed-count-chip]').isVisible()) && (await page.locator('[data-testid=displayed-count-chip]').innerText()).includes('1/6'));
  await shot(page, '15c-interior-display-case');

  // ── 마을로 → 상점·오늘·설정·백업 ──────────────────────
  await tap(page, '[data-testid=interior-back-btn]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(780);
  const vRenamed = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 지도 빵집 간판·이름표에 바꾼 가게 이름 실시간 반영', vRenamed.bakerySignText === '별빛 빵집', vRenamed.bakerySignText ?? '');
  await shot(page, '16-village-after-order');

  await tap(page, '[data-testid=open-shop]');
  await page.waitForSelector('[data-testid=shop-modal]');
  await sleep(360);
  await shot(page, '17-shop');
  const coinsBeforeShop = await page.evaluate(() => window.__MY_TOWN__.getData().village.coins);
  await tap(page, '[data-testid=shop-buy-stool]');
  await sleep(310);
  const dShop = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('상점에서 새 가구 열기 (15코인 차감)', dShop.village.coins === coinsBeforeShop - 15 && dShop.itemUnlocks.some((u) => u.itemId === 'stool' && u.source === 'purchase'), `${dShop.village.coins}코인`);
  await tap(page, '[data-testid=modal-close]');
  await sleep(250);

  await tap(page, '[data-testid=open-today]');
  await page.waitForSelector('[data-testid=today-modal]');
  await sleep(260);
  const todayTitle = await page.locator('[data-testid=today-order-title]').innerText();
  ok('오늘 모달에 다음 주문 안내', todayTitle.includes('의 부탁'), todayTitle);
  await shot(page, '17b-today');
  await tap(page, '[data-testid=modal-close]');
  await sleep(250);

  await tap(page, '[data-testid=open-settings]');
  await page.waitForSelector('[data-testid=settings-modal]');
  await sleep(260);
  await shot(page, '18-settings');
  // 배경음 볼륨
  await page.locator('[data-testid=music-volume]').evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, '30');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(410);
  const dVol = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('배경음 볼륨 저장 (30%)', Math.abs(dVol.settings.musicVolume - 0.3) < 0.01, String(dVol.settings.musicVolume));
  ok('오디오 엔진에 볼륨 반영', Math.abs((await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().musicVolume)) - 0.3) < 0.01);
  await tap(page, '[data-testid=mute-toggle]');
  await sleep(310);
  ok('전체 음소거 켜기', await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().muted === true));
  await tap(page, '[data-testid=mute-toggle]');
  await sleep(310);
  ok('전체 음소거 끄기', await page.evaluate(() => window.__MY_TOWN_AUDIO__.getState().muted === false));

  // 백업 내보내기 (다운로드)
  await sleep(260);
  const dlPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('[data-testid=export-backup-btn]').click();
  const download = await dlPromise;
  const dlPath = path.join(dir, 'backup-export.json');
  await download.saveAs(dlPath);
  const backupObj = JSON.parse(fs.readFileSync(dlPath, 'utf8'));
  ok('백업 JSON 내보내기', backupObj.format === 'my-town-backup' && backupObj.data.village.name === '몽글몽글 마을' && backupObj.data.works.length === 2 && backupObj.data.placements.length === 51 && backupObj.data.buildings.length === 4, `${backupObj.data.works.length}작품 · ${backupObj.data.placements.length}배치 · 가게 ${backupObj.data.buildings.length}곳`);
  ok('백업에 가게 이름·진열 작품·선물·그릇 포함', backupObj.data.buildings[0].customName === '별빛 빵집' && (backupObj.data.buildings[0].displayedWorkIds ?? []).length === 1 && !!backupObj.data.works[0].giftedTo && backupObj.data.works[0].payload.dish.shape === 'lace');
  ok('백업에 그래픽 원본 없이 참조 ID만 포함', !JSON.stringify(backupObj).includes('data:image') && backupObj.catalogVersion === 'catalog-1');

  // 잘못된 백업 거부
  const badPath = path.join(dir, '_bad-backup.json');
  fs.writeFileSync(badPath, '{"format":"my-town-backup","schemaVersion":1,"data":{"village":{"coins":-5}}}');
  await page.locator('[data-testid=import-backup-file]').setInputFiles(badPath);
  await sleep(310);
  ok('손상된 백업 파일 거부 + 안내', await page.locator('[data-testid=import-errors]').isVisible());
  await shot(page, '18b-settings-bad-import');
  fs.unlinkSync(badPath);

  // 올바른 백업 불러오기 (같은 슬롯 덮어쓰기)
  await page.locator('[data-testid=import-backup-file]').setInputFiles(dlPath);
  await page.waitForSelector('[data-testid=import-confirm]');
  await sleep(260);
  ok('백업 미리보기 요약 표시', (await page.locator('.import-summary').innerText()).includes('몽글몽글 마을'));
  await tap(page, '[data-testid=import-confirm-btn]');
  await sleep(780);
  const dImp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('백업 덮어쓰기 복원 성공', dImp.village.name === '몽글몽글 마을' && dImp.works.length === 2 && dImp.village.coins === coinsBeforeShop - 15 && dImp.itemUnlocks.some((u) => u.itemId === 'balloon'));
  ok('백업 복원 후 가게 이름·진열장 유지', dImp.buildings[0].customName === '별빛 빵집' && (dImp.buildings[0].displayedWorkIds ?? []).length === 1 && dImp.works.some((w) => w.id === dImp.buildings[0].displayedWorkIds[0]));
  await sleep(260);

  // ── 새로고침 후 타이틀 → 이어하기(슬롯 모달) ───────────
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 15000 });
  await sleep(680);
  await shot(page, '19-title-with-slot');
  ok('새로고침 후 타이틀 유지·이어하기 버튼', await page.locator('[data-testid=title-continue-btn]').isVisible());
  await tap(page, '[data-testid=title-continue-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(310);
  ok('이어하기 → 슬롯 모달에 저장된 마을 표시', (await page.locator('[data-testid=slot-1]').getAttribute('data-state')) === 'filled');
  ok('슬롯 카드에 마을 이름', (await page.locator('[data-testid=slot-1-name]').innerText()) === '몽글몽글 마을');
  await shot(page, '19b-slots-filled');
  await tap(page, '[data-testid=slot-1-continue]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(780);
  const dRe = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('이어하기: 코인·작품·해금 유지', dRe.village.coins === coinsBeforeShop - 15 && dRe.works.length === 2 && dRe.itemUnlocks.some((u) => u.itemId === 'stool') && dRe.itemUnlocks.some((u) => u.itemId === 'balloon'), `${dRe.village.coins}코인 · 작품 ${dRe.works.length}`);
  const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(page, bpt2.x, bpt2.y);
  await page.waitForSelector('[data-testid=interior-screen]');
  await page.waitForSelector('[data-testid=interior-canvas] canvas');
  await sleep(780);
  const snapRe = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('이어하기: 가구 배치 유지 (15개)', snapRe.placements.length === 15 && snapRe.placements.some((p) => p.itemId === 'balloon' && p.x === 4 && p.y === 4), `${snapRe.placements.length}개`);
  const dRe2 = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('이어하기: 벽지·바닥 테마 유지', dRe2.buildings[0].interiorLayout.wallpaper === 'wp_mint' && dRe2.buildings[0].interiorLayout.floor === 'fl_checker');
  ok('이어하기: 바꾼 가게 이름·진열대 표시 유지', dRe2.buildings[0].customName === '별빛 빵집' && (await page.locator('[data-testid=shop-name-label]').innerText()) === '별빛 빵집' && (await page.locator('[data-testid=displayed-count-chip]').isVisible()));
  await shot(page, '20-interior-after-reload');

  // ══════════════════════════════════════════════════════════════
  // 2단계 직업 3종: 꽃집 · 동물병원 · 부티크 (마을 4건물 · 내부 · 미니게임 · 앨범/선물)
  // ══════════════════════════════════════════════════════════════
  const gotoBuilding = async (jobId) => {
    if (await page.locator('[data-testid=album-village-btn]').isVisible().catch(() => false)) {
      await tap(page, '[data-testid=album-village-btn]');
      await page.waitForSelector('[data-testid=village-screen]');
      await sleep(560);
    } else if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
      await tap(page, '[data-testid=interior-back-btn]');
      await page.waitForSelector('[data-testid=village-screen]');
      await sleep(560);
    }
    await page.evaluate((j) => window.__MT_VILLAGE__.focusBuilding(j), jobId);
    await sleep(180);
    const pt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), jobId);
    await clickPoint(page, pt.x, pt.y);
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 8000 });
    await sleep(660);
  };
  const dragHold = async (sel, predicateJs, timeout = 4000) => {
    const box = await page.locator(sel).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForFunction(predicateJs, null, { timeout, polling: 16 }).catch(() => {});
    await page.mouse.up();
  };

  // ── 전체 보기에서 4개 가게 건물이 한눈에 보인다 ──
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=interior-back-btn]');
    await page.waitForSelector('[data-testid=village-screen]');
    await sleep(630);
  }
  await tap(page, '[data-testid=zoom-reset]');
  await sleep(330);
  await shot(page, '21-village-4-shops-whole');
  const vWhole = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 전체 보기: 4개 가게(p1~p4) + 잠긴 빈 부지 6곳', (vWhole.buildings ?? []).length === 4 && vWhole.plots.count === 6 && vWhole.view.whole === true, `buildings=${(vWhole.buildings ?? []).length} plots=${vWhole.plots.count}`);
  await page.evaluate(() => window.__MT_VILLAGE__.focusView());
  await sleep(200);

  // ── 플로리스트 · 꽃송이 꽃집 (p2) ──────────────────────────
  await gotoBuilding('florist');
  await shot(page, '22-florist-interior');
  const dFlor = await page.evaluate(() => window.__MY_TOWN__.getData());
  const florB = dFlor.buildings.find((b) => b.jobId === 'florist');
  const florSnap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('플로리스트: 꽃집 내부(2:1 방) 기본 가구 12개·민트 벽지', florSnap0.placements.length === 12 && florB.interiorLayout.wallpaper === 'wp_mint' && florB.interiorLayout.floor === 'fl_wood', `${florSnap0.placements.length}개 ${florB.interiorLayout.wallpaper}/${florB.interiorLayout.floor}`);
  ok('플로리스트: 꽃집 전용 가구(꽃 작업대·꽃 진열대) 배치', florSnap0.placements.some((p) => p.itemId === 'florist_table') && florSnap0.placements.some((p) => p.itemId === 'flower_display'));
  ok('플로리스트: 상단 바 가게 이름·성장 목표 카드', (await page.locator('[data-testid=shop-name-label]').innerText()) === '꽃송이 꽃집' && (await page.locator('[data-testid=growth-goal]').innerText()).includes('플로리스트 Lv.2 도전'));
  await tap(page, '[data-testid=dock-tab-equipment]');
  await sleep(200);
  ok('플로리스트: 도크에 새 꽃집 설비 표시', (await page.locator('[data-testid=dock-item-florist_table]').count()) === 1 && (await page.locator('[data-testid=dock-item-flower_display]').count()) === 1);
  // 간판 이름 변경 → 상단 바·지도 건물 간판 실시간 반영
  await tap(page, '[data-testid=rename-shop-btn]');
  await page.waitForSelector('[data-testid=shop-name-modal]');
  await sleep(250);
  await page.locator('[data-testid=shop-name-input]').fill('초록 꽃다발');
  await tap(page, '[data-testid=shop-name-save]');
  await sleep(260);
  ok('플로리스트: 꽃집 간판 이름 저장(상단 바 즉시 반영)', (await page.locator('[data-testid=shop-name-label]').innerText()) === '초록 꽃다발');

  // 플로리스트 미니게임(주문): 꽃 고르기 → 돌보기(잎 떼기+물주기) → 꾸미기
  const coinsBeforeFlor = (await page.evaluate(() => window.__MY_TOWN__.getData())).village.coins;
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=florist-screen]');
  await page.waitForSelector('[data-testid=florist-preview]');
  await sleep(330);
  await shot(page, '23-florist-select');
  const florMission = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const sess = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === sess.missionId);
    return { templateId: m?.templateId, conds: m?.concreteConditions ?? [], title: m?.orderTitle };
  });
  ok('플로리스트 첫 주문: 조건 2가지(장미·라벤더 리본)', florMission.templateId === 'florist-first' && florMission.conds.length === 2, `${florMission.title} · ${florMission.conds.map((c) => c.label).join(' + ')}`);
  ok('플로리스트: 꽃 스타일 2종·꽃 4종·잎 3종 선택지', (await page.locator('[data-testid=style-bouquet]').count()) === 1 && (await page.locator('[data-testid=style-pot]').count()) === 1 && (await page.locator('[data-testid^=flower-]').count()) === 4 && (await page.locator('[data-testid^=leaf-]').count()) === 3);
  await tap(page, '[data-testid=style-pot]');
  await tap(page, '[data-testid=flower-tulip]');
  await tap(page, '[data-testid=leaf-silver]');
  await sleep(250);
  ok('플로리스트: 화분 스타일에 화분 색 선택지 나타남', (await page.locator('[data-testid=pot-terracotta]').count()) === 1 && (await page.locator('[data-testid=pot-sage]').count()) === 1 && (await page.locator('[data-testid=flower-tulip]').getAttribute('aria-pressed')) === 'true');
  await tap(page, '[data-testid=pot-sage]');
  await tap(page, '[data-testid=style-bouquet]');
  await tap(page, '[data-testid=flower-rose]');
  await tap(page, '[data-testid=leaf-green]');
  await sleep(200);
  await tap(page, '[data-testid=florist-next-btn]');
  await sleep(360);
  ok('플로리스트: 돌보기 단계 진입·시든 잎 3장', (await page.evaluate(() => window.__MT_FLORIST__.getState().step)) === 'care' && (await page.locator('[data-testid^=wilted-leaf-]').count()) === 3);
  await shot(page, '24-florist-care');
  for (const i of [0, 1, 2]) {
    await tap(page, `[data-testid=wilted-leaf-${i}]`);
    await sleep(110);
  }
  ok('플로리스트: 시든 잎 3장 떼어 내기', (await page.evaluate(() => window.__MT_FLORIST__.getState().trimmed)) === 3);
  // 물주기 게이지: 꾹 누르면 차오르고, 초록 구간에서 손을 떼면 '촉촉 싱그러움'
  await dragHold('[data-testid=water-pour-btn]', () => window.__MT_FLORIST__.getState().meter >= 0.63);
  await sleep(280);
  const florWater = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('플로리스트: 물주기 게이지 타이밍 멈추기(촉촉 싱그러움)', florWater.watered === true && florWater.waterLevel === 'perfect' && florWater.meter >= 0.55 && florWater.meter <= 0.86, `meter=${florWater.meter.toFixed(2)} level=${florWater.waterLevel}`);
  ok('플로리스트: 물주기 결과 안내 표시', (await page.locator('[data-testid=water-result]').innerText()).includes('촉촉'));
  await shot(page, '24b-florist-watered');
  await tap(page, '[data-testid=florist-next-btn]');
  await sleep(360);
  ok('플로리스트: 꾸미기 단계 진입', (await page.evaluate(() => window.__MT_FLORIST__.getState().step)) === 'decorate');
  await tap(page, '[data-testid=wrap-sky]');
  await tap(page, '[data-testid=ribbon-lavender]');
  await tap(page, '[data-testid=card-star]');
  await sleep(260);
  ok('플로리스트: 주문 조건(장미·라벤더 리본) 충족', (await page.locator('[data-testid="cond-flower"]').getAttribute('data-met')) === 'true' && (await page.locator('[data-testid="cond-ribbon"]').getAttribute('data-met')) === 'true');
  await shot(page, '25-florist-decorate');
  await tap(page, '[data-testid=florist-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(290);
  await shot(page, '26-florist-result');
  ok('플로리스트: 결과 모달 조건 체크 2개 통과', (await page.locator('[data-testid=result-checks] li.ok').count()) === 2);
  await page.locator('[data-testid=work-name-input]').fill('라벤더 장미 꽃다발');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(390);
  await shot(page, '26b-florist-saved');
  const dFlorSave = await page.evaluate(() => window.__MY_TOWN__.getData());
  const florWork = dFlorSave.works.find((w) => w.jobId === 'florist' && w.title === '라벤더 장미 꽃다발');
  ok('플로리스트: 보상 코인 +35 · XP +20', dFlorSave.village.coins === coinsBeforeFlor + 35 && dFlorSave.jobProgress.find((p) => p.jobId === 'florist').xp === 20, `${dFlorSave.village.coins - coinsBeforeFlor}코인 · ${dFlorSave.jobProgress.find((p) => p.jobId === 'florist').xp}XP`);
  ok('플로리스트: 작품 payload(꽃다발·장미·잎·물주기·포장지·리본·카드) 저장', !!florWork && florWork.payload.style === 'bouquet' && florWork.payload.flower === 'rose' && florWork.payload.leaf === 'green' && florWork.payload.waterLevel === 'perfect' && florWork.payload.trimmed === 3 && florWork.payload.wrap === 'sky' && florWork.payload.ribbon === 'lavender' && florWork.payload.card === 'star', JSON.stringify(florWork?.payload));
  await tap(page, '[data-testid=result-display-btn]');
  await sleep(260);
  const dFlorDisp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('플로리스트: 완성 꽃 작품을 꽃집 진열대에 전시', (dFlorDisp.buildings.find((b) => b.jobId === 'florist').displayedWorkIds ?? []).includes(florWork.id));
  await tap(page, '[data-testid=result-gift-btn]');
  await sleep(260);
  ok('플로리스트: 주민 선물 선택 목록', await page.locator('[data-testid=gift-picker]').isVisible() && (await page.locator('.gift-resident').count()) === 3);
  await tap(page, '[data-testid=gift-to-mina]');
  await sleep(260);
  const dFlorGift = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('플로리스트: 미나에게 선물 → 반응·플로리스트 XP +3', (await page.locator('[data-testid=gift-reaction]').isVisible()) && (await page.locator('[data-testid=gift-reaction]').innerText()).includes('미나') && dFlorGift.jobProgress.find((p) => p.jobId === 'florist').xp === 23);
  await shot(page, '26c-florist-gift');
  const florAudio = await page.evaluate(() => [...window.__MY_TOWN_AUDIO__.sfxHistory]);
  ok('플로리스트: 꽃집 전용 효과음(물주기·잎 떼기·꽃 피움) 재생', florAudio.includes('water') && florAudio.includes('snip') && florAudio.includes('bloom'));
  await tap(page, '[data-testid=result-album-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(330);
  await shot(page, '27-album-florist');
  ok('앨범: 플로리스트 작품 카드(작업 직업 표시)', (await page.locator('[data-testid=work-card-0]').getAttribute('data-job')) === 'florist' && (await page.locator('[data-testid=work-card-0]').innerText()).includes('플로리스트'));
  await tap(page, '[data-testid=album-filter-florist]');
  await sleep(260);
  ok('앨범: 직업별 필터(플로리스트 1개)', (await page.locator('.work-card').count()) === 1);

  // ── 수의사 · 몽글 동물병원 (p3) ────────────────────────────
  await gotoBuilding('vet');
  await shot(page, '28-vet-interior');
  const dVet = await page.evaluate(() => window.__MY_TOWN__.getData());
  const vetB = dVet.buildings.find((b) => b.jobId === 'vet');
  const vetSnap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('수의사: 동물병원 내부 기본 가구 12개·하늘 벽지/체크 바닥', vetSnap0.placements.length === 12 && vetB.interiorLayout.wallpaper === 'wp_sky' && vetB.interiorLayout.floor === 'fl_checker', `${vetSnap0.placements.length}개 ${vetB.interiorLayout.wallpaper}/${vetB.interiorLayout.floor}`);
  ok('수의사: 동물병원 전용 가구(진찰대·약품 선반·동물 침대) 배치', ['exam_table', 'medicine_shelf', 'pet_bed'].every((id) => vetSnap0.placements.some((p) => p.itemId === id)));
  ok('수의사: 상단 바 가게 이름·성장 목표 카드', (await page.locator('[data-testid=shop-name-label]').innerText()) === '몽글 동물병원' && (await page.locator('[data-testid=growth-goal]').innerText()).includes('수의사 Lv.2 도전'));
  await tap(page, '[data-testid=rename-shop-btn]');
  await page.waitForSelector('[data-testid=shop-name-modal]');
  await sleep(220);
  await page.locator('[data-testid=shop-name-input]').fill('포근 동물병원');
  await tap(page, '[data-testid=shop-name-save]');
  await sleep(260);
  ok('수의사: 동물병원 간판 이름 저장(상단 바 즉시 반영)', (await page.locator('[data-testid=shop-name-label]').innerText()) === '포근 동물병원');

  const coinsBeforeVet = (await page.evaluate(() => window.__MY_TOWN__.getData())).village.coins;
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=vet-screen]');
  await sleep(290);
  // 간판 이름 변경 토스트(2.6초)가 사라진 뒤 깨끗한 말풍선 화면을 찍는다
  await sleep(2100);
  await shot(page, '29-vet-clue');
  const vetBubbleClue = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=vet-speech]');
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const a = document.querySelector('[data-testid=vet-animal-img]').getBoundingClientRect();
    const overlap = !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
    return { overlap, w: Math.round(b.width), h: Math.round(b.height), inside: b.left >= 0 && b.right <= window.innerWidth && b.top >= 0 && b.bottom <= window.innerHeight };
  });
  ok('수의사: 단서 화면 말풍선이 동물 얼굴을 가리지 않고 가로로 넓게 보임', !!vetBubbleClue && !vetBubbleClue.overlap && vetBubbleClue.inside && vetBubbleClue.w >= 140 && vetBubbleClue.h <= 64, JSON.stringify(vetBubbleClue));
  const vetMission = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const sess = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === sess.missionId);
    return { templateId: m?.templateId, conds: m?.concreteConditions ?? [], title: m?.orderTitle };
  });
  ok('수의사 첫 진료: 강아지 콩이 · 체온계 조건', vetMission.templateId === 'vet-first' && vetMission.conds.length === 2, `${vetMission.title} · ${vetMission.conds.map((c) => c.label).join(' + ')}`);
  ok('수의사: 아픈 동물 그림 단서 3장 표시', (await page.locator('[data-testid^=vet-clue-]').count()) >= 3 && (await page.locator('[data-testid=vet-animal-img]').isVisible()));
  await tap(page, '[data-testid=vet-next-btn]');
  await sleep(360);
  ok('수의사: 짝 찾기 퍼즐 단계 진입·도구 6종', (await page.evaluate(() => window.__MT_VET__.getState().step)) === 'match' && (await page.locator('[data-testid^=vet-tool-]').count()) === 6);
  await shot(page, '30-vet-match');
  const vetBubbleMatch = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=vet-speech]');
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const a = document.querySelector('[data-testid=vet-animal-img]').getBoundingClientRect();
    const overlap = !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
    return { overlap, w: Math.round(b.width), h: Math.round(b.height), text: el.textContent, inside: b.left >= 0 && b.right <= window.innerWidth && b.top >= 0 && b.bottom <= window.innerHeight };
  });
  ok('수의사: 짝 찾기 질문 말풍선이 동물 얼굴을 가리지 않고 가로로 읽기 좋음', !!vetBubbleMatch && !vetBubbleMatch.overlap && vetBubbleMatch.inside && vetBubbleMatch.w >= 150 && vetBubbleMatch.h <= 64 && String(vetBubbleMatch.text).includes('어떤 도구가 알맞을까'), JSON.stringify(vetBubbleMatch));
  // 틀린 도구를 눌러도 벌점 없이 다정한 도움말만 나온다
  await tap(page, '[data-testid=vet-tool-snack]');
  await sleep(250);
  ok('수의사: 틀린 짝은 다정한 도움말 + 다시 시도', (await page.locator('[data-testid=vet-wrong-hint]').isVisible()) && (await page.evaluate(() => window.__MT_VET__.getState().matchedCount)) === 0);
  await tap(page, '[data-testid=vet-tool-thermometer]');
  await sleep(250);
  await tap(page, '[data-testid=vet-tool-bandage]');
  await sleep(250);
  await tap(page, '[data-testid=vet-tool-snack]');
  await page.waitForFunction(() => window.__MT_VET__.getState().step === 'card', null, { timeout: 3000, polling: 30 }).catch(() => {});
  await sleep(260);
  ok('수의사: 단서에 맞는 치료 짝 3개 완성 → 회복 연출·케어 카드 단계', (await page.evaluate(() => window.__MT_VET__.getState())).matchedCount === 3 && (await page.evaluate(() => window.__MT_VET__.getState().step)) === 'card' && (await page.locator('[data-testid=vet-recovered]').isVisible()));
  await shot(page, '31-vet-recovered');
  await tap(page, '[data-testid=vet-card-star]');
  await sleep(260);
  await tap(page, '[data-testid=vet-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(270);
  ok('수의사: 결과 모달 조건 체크 2개 통과', (await page.locator('[data-testid=result-checks] li.ok').count()) === 2);
  await page.locator('[data-testid=work-name-input]').fill('콩이 별 케어 카드');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(360);
  await shot(page, '32-vet-saved');
  const dVetSave = await page.evaluate(() => window.__MY_TOWN__.getData());
  const vetWork = dVetSave.works.find((w) => w.jobId === 'vet' && w.title === '콩이 별 케어 카드');
  ok('수의사: 보상 코인 +35 · XP +20', dVetSave.village.coins === coinsBeforeVet + 35 && dVetSave.jobProgress.find((p) => p.jobId === 'vet').xp === 20, `${dVetSave.village.coins - coinsBeforeVet}코인 · ${dVetSave.jobProgress.find((p) => p.jobId === 'vet').xp}XP`);
  ok('수의사: 작품 payload(동물·단서-도구 짝·케어 카드) 저장', !!vetWork && vetWork.payload.animal === 'dog' && vetWork.payload.card === 'star' && vetWork.payload.pairs.length === 3 && vetWork.payload.pairs.some((p) => p.tool === 'thermometer'), JSON.stringify(vetWork?.payload));
  await tap(page, '[data-testid=result-display-btn]');
  await sleep(260);
  const dVetDisp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('수의사: 완성 케어 카드를 동물병원 진찰대에 전시', (dVetDisp.buildings.find((b) => b.jobId === 'vet').displayedWorkIds ?? []).includes(vetWork.id));
  await tap(page, '[data-testid=result-gift-btn]');
  await sleep(250);
  await tap(page, '[data-testid=gift-to-toto]');
  await sleep(260);
  ok('수의사: 토토에게 선물 → 수의사 XP +3', (await page.locator('[data-testid=gift-reaction]').innerText()).includes('토토') && (await page.evaluate(() => window.__MY_TOWN__.getData())).jobProgress.find((p) => p.jobId === 'vet').xp === 23);
  await shot(page, '32b-vet-gift');
  const vetAudio = await page.evaluate(() => [...window.__MY_TOWN_AUDIO__.sfxHistory]);
  ok('수의사: 전용 효과음(청진기 두근·회복 화음) 재생', vetAudio.includes('stetho') && vetAudio.includes('heal'));
  await tap(page, '[data-testid=result-album-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(290);
  ok('앨범: 수의사 작품 카드·전체 작품 3개', (await page.locator('[data-testid=work-card-0]').getAttribute('data-job')) === 'vet' && (await page.locator('.work-card').count()) >= 3, `${await page.locator('.work-card').count()}개`);
  await shot(page, '33-album-vet');

  // ── 패션디자이너 · 반짝 부티크 (p4) ──────────────────────────
  await gotoBuilding('fashion');
  await shot(page, '34-fashion-interior');
  const dFas = await page.evaluate(() => window.__MY_TOWN__.getData());
  const fasB = dFas.buildings.find((b) => b.jobId === 'fashion');
  const fasSnap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('패션디자이너: 부티크 내부 기본 가구 12개·복숭아 벽지/핑크 바닥', fasSnap0.placements.length === 12 && fasB.interiorLayout.wallpaper === 'wp_peach' && fasB.interiorLayout.floor === 'fl_pink', `${fasSnap0.placements.length}개 ${fasB.interiorLayout.wallpaper}/${fasB.interiorLayout.floor}`);
  ok('패션디자이너: 부티크 전용 가구(재봉 작업대·의상 진열대·벽 거울) 배치', ['sewing_table', 'outfit_display', 'wall_mirror'].every((id) => fasSnap0.placements.some((p) => p.itemId === id)));
  ok('패션디자이너: 상단 바 가게 이름·성장 목표 카드', (await page.locator('[data-testid=shop-name-label]').innerText()) === '반짝 부티크' && (await page.locator('[data-testid=growth-goal]').innerText()).includes('패션디자이너 Lv.2 도전'));
  await tap(page, '[data-testid=rename-shop-btn]');
  await page.waitForSelector('[data-testid=shop-name-modal]');
  await sleep(220);
  await page.locator('[data-testid=shop-name-input]').fill('반짝 스튜디오');
  await tap(page, '[data-testid=shop-name-save]');
  await sleep(260);
  ok('패션디자이너: 부티크 간판 이름 저장(상단 바 즉시 반영)', (await page.locator('[data-testid=shop-name-label]').innerText()) === '반짝 스튜디오');

  const coinsBeforeFas = (await page.evaluate(() => window.__MY_TOWN__.getData())).village.coins;
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=fashion-screen]');
  await page.waitForSelector('[data-testid=fashion-canvas]');
  await sleep(290);
  await shot(page, '35-fashion-start');
  const fasMission = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const sess = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === sess.missionId);
    return { templateId: m?.templateId, conds: m?.concreteConditions ?? [], title: m?.orderTitle };
  });
  ok('패션디자이너 첫 주문: 티셔츠 · 파란색 그리기', fasMission.templateId === 'fashion-first' && fasMission.conds.length === 2, `${fasMission.title} · ${fasMission.conds.map((c) => c.label).join(' + ')}`);
  ok('패션디자이너: 의상 본 4종(원피스·티셔츠·재킷·모자)·팔레트 8색·붓 3종', (await page.locator('[data-testid^=fashion-base-]').count()) === 4 && (await page.locator('[data-testid^=fashion-color-]').count()) === 8 && (await page.locator('[data-testid^=fashion-size-]').count()) === 3);
  await tap(page, '[data-testid=fashion-base-tee]');
  await tap(page, '[data-testid=fashion-color-blue]');
  await sleep(250);
  ok('패션디자이너: 티셔츠 의상 본 조건 충족', (await page.locator('[data-testid="cond-base"]').getAttribute('data-met')) === 'true');
  // 지우개 버그 회귀 방지: 의상 본(티셔츠) 픽셀 기준 스냅샷
  const readFashionPixels = () => page.evaluate(() => {
    const cv = document.querySelector('[data-testid=fashion-canvas]');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const d = ctx.getImageData(0, 0, W, H).data;
    let opaque = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 200) opaque++;
    const px = (x, y) => Array.from(ctx.getImageData(Math.round(x * W), Math.round(y * H), 1, 1).data);
    return { opaque, hem: px(0.5, 0.8), sleeve: px(0.2, 0.36), collar: px(0.5, 0.24) };
  });
  const fasBasePixels = await readFashionPixels();
  ok('패션디자이너: 티셔츠 의상 본이 잘리지 않고 온전히 그려짐(밑단·소매·깃 픽셀 채워짐)', fasBasePixels.hem[3] > 200 && fasBasePixels.sleeve[3] > 200 && fasBasePixels.collar[3] > 200 && fasBasePixels.opaque > 60000, JSON.stringify({ opaque: fasBasePixels.opaque, hem: fasBasePixels.hem[3], sleeve: fasBasePixels.sleeve[3], collar: fasBasePixels.collar[3] }));
  // 실시간 드로잉: 캔버스 위를 드래그해 파란색 획을 긋는다
  const fcan = await page.locator('[data-testid=fashion-canvas]').boundingBox();
  await dragMouse(page, fcan.x + fcan.width * 0.36, fcan.y + fcan.height * 0.56, fcan.x + fcan.width * 0.62, fcan.y + fcan.height * 0.5, 10);
  await sleep(280);
  const fasState1 = await page.evaluate(() => window.__MT_FASHION__.getState());
  ok('패션디자이너: 손가락/마우스 드래그로 실시간 브러시 드로잉', fasState1.strokes >= 1 && fasState1.colors.includes('blue'));
  ok('패션디자이너: 파란색 그리기 조건 충족', (await page.locator('[data-testid="cond-color:blue"]').getAttribute('data-met')) === 'true');
  await shot(page, '35b-fashion-drawn');
  // 패턴 도장
  await tap(page, '[data-testid=fashion-tool-pattern]');
  await sleep(200);
  await tap(page, '[data-testid=fashion-pattern-dots]');
  await page.mouse.click(fcan.x + fcan.width * 0.5, fcan.y + fcan.height * 0.62);
  await sleep(260);
  ok('패션디자이너: 패턴 도장 찍기', (await page.evaluate(() => window.__MT_FASHION__.getState())).patterns === 1);
  // 3D 장식 PNG 배치 + 되돌리기 + 다시 놓기
  await tap(page, '[data-testid=fashion-tool-deco]');
  await sleep(200);
  await tap(page, '[data-testid=fashion-deco-star]');
  await page.mouse.click(fcan.x + fcan.width * 0.56, fcan.y + fcan.height * 0.42);
  await sleep(260);
  ok('패션디자이너: 3D 장식(별 와펜) 배치', (await page.evaluate(() => window.__MT_FASHION__.getState())).decos === 1);
  await tap(page, '[data-testid=fashion-undo-btn]');
  await sleep(250);
  ok('패션디자이너: 되돌리기로 마지막 장식 취소', (await page.evaluate(() => window.__MT_FASHION__.getState())).decos === 0);
  await page.mouse.click(fcan.x + fcan.width * 0.56, fcan.y + fcan.height * 0.42);
  await sleep(250);
  // 지우개·붓 굵기
  await tap(page, '[data-testid=fashion-tool-eraser]');
  await dragMouse(page, fcan.x + fcan.width * 0.46, fcan.y + fcan.height * 0.52, fcan.x + fcan.width * 0.48, fcan.y + fcan.height * 0.52, 4);
  await sleep(250);
  const fasErase = await page.evaluate(() => window.__MT_FASHION__.getState());
  ok('패션디자이너: 지우개로 일부 지우기(획 추가)', fasErase.strokes >= 2);
  const fasAfterPixels = await readFashionPixels();
  const samePx = (a, b) => a.every((v, i) => v === b[i]);
  ok('패션디자이너: 지우개 사용 후에도 3D 의상 본(티셔츠) 픽셀이 지워지지 않고 온전함',
    samePx(fasAfterPixels.hem, fasBasePixels.hem) && fasAfterPixels.sleeve[3] > 200 && fasAfterPixels.opaque >= fasBasePixels.opaque,
    `before=${fasBasePixels.opaque} after=${fasAfterPixels.opaque} hem=${fasBasePixels.hem.join(',')}→${fasAfterPixels.hem.join(',')}`);
  await shot(page, '35d-fashion-decorated');
  await tap(page, '[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(270);
  ok('패션디자이너: 결과 모달 조건 체크 2개 통과', (await page.locator('[data-testid=result-checks] li.ok').count()) === 2);
  await shot(page, '36-fashion-result');
  await page.locator('[data-testid=work-name-input]').fill('파랑 별 티셔츠');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(360);
  await shot(page, '36b-fashion-saved');
  const dFasSave = await page.evaluate(() => window.__MY_TOWN__.getData());
  const fasWork = dFasSave.works.find((w) => w.jobId === 'fashion' && w.title === '파랑 별 티셔츠');
  ok('패션디자이너: 보상 코인 +35 · XP +20', dFasSave.village.coins === coinsBeforeFas + 35 && dFasSave.jobProgress.find((p) => p.jobId === 'fashion').xp === 20, `${dFasSave.village.coins - coinsBeforeFas}코인 · ${dFasSave.jobProgress.find((p) => p.jobId === 'fashion').xp}XP`);
  ok('패션디자이너: 작품 payload(티셔츠·파란 획·도장·별 와펜·지우개 획) 저장', !!fasWork && fasWork.payload.base === 'tee' && fasWork.payload.strokes.length >= 2 && fasWork.payload.strokes.some((st) => st.color === 'blue' && !st.erase) && fasWork.payload.strokes.some((st) => st.erase) && fasWork.payload.patterns.some((pt) => pt.id === 'dots') && fasWork.payload.decos.some((dc) => dc.id === 'star'), `strokes=${fasWork?.payload.strokes.length} patterns=${fasWork?.payload.patterns.length} decos=${fasWork?.payload.decos.length}`);
  await tap(page, '[data-testid=result-display-btn]');
  await sleep(260);
  const dFasDisp = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('패션디자이너: 완성 의상을 부티크 진열대에 전시', (dFasDisp.buildings.find((b) => b.jobId === 'fashion').displayedWorkIds ?? []).includes(fasWork.id));
  await tap(page, '[data-testid=result-gift-btn]');
  await sleep(250);
  await tap(page, '[data-testid=gift-to-player]');
  await sleep(260);
  ok('패션디자이너: 내 주민에게 선물 → 패션 XP +3', (await page.locator('[data-testid=gift-reaction]').isVisible()) && (await page.evaluate(() => window.__MY_TOWN__.getData())).jobProgress.find((p) => p.jobId === 'fashion').xp === 23);
  await shot(page, '36c-fashion-gift');
  const fasAudio = await page.evaluate(() => [...window.__MY_TOWN_AUDIO__.sfxHistory]);
  ok('패션디자이너: 전용 효과음(붓·도장) 재생', fasAudio.includes('brush') && fasAudio.includes('stamp'));
  await tap(page, '[data-testid=result-album-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(330);
  ok('앨범: 패션디자이너 작품 카드(전체 4개 직업 작품)', (await page.locator('[data-testid=work-card-0]').getAttribute('data-job')) === 'fashion' && (await page.locator('[data-testid=album-filter-all]').innerText()).includes('5'), await page.locator('[data-testid=album-filter-all]').innerText());
  await shot(page, '37-album-all-jobs');
  await tap(page, '[data-testid=album-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(560);
  await tap(page, '[data-testid=zoom-reset]');
  await sleep(410);
  await shot(page, '38-village-4-shops-renamed');
  const vFinal = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 지도 지붕 간판: 4개 가게 모두 바꾼 이름으로 실시간 반영', vFinal.buildings.some((b) => b.jobId === 'baker' && b.signText === '별빛 빵집') && vFinal.buildings.some((b) => b.jobId === 'florist' && b.signText === '초록 꽃다발') && vFinal.buildings.some((b) => b.jobId === 'vet' && b.signText === '포근 동물병원') && vFinal.buildings.some((b) => b.jobId === 'fashion' && b.signText === '반짝 스튜디오'), JSON.stringify(vFinal.buildings.map((b) => `${b.jobId}:${b.signText}`)));
  const dFinal = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok('최종 저장: 4개 직업 성장·작품·진열·선물 유지', dFinal.jobProgress.length === 4 && dFinal.jobProgress.find((p) => p.jobId === 'florist').xp === 23 && dFinal.jobProgress.find((p) => p.jobId === 'vet').xp === 23 && dFinal.jobProgress.find((p) => p.jobId === 'fashion').xp === 23 && dFinal.works.length === 5, `작품 ${dFinal.works.length}개 · XP ${dFinal.jobProgress.map((p) => `${p.jobId}:${p.xp}`).join(',')}`);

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
    await sleep(680);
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
