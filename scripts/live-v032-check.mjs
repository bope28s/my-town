/**
 * 나만의 마을 v0.3.2 — 라이브(Vercel) 배포 검증
 *  실제 배포 URL에서 타이틀 → 드레싱룸(통짜 3D 인형·표정 3종·안경) → 마을(입체 간판) →
 *  빵집 내부(의자 4방향) → 제빵(3D 그릇)까지 실행하고, 콘솔/페이지/네트워크 오류 0건을 확인한다.
 *
 *  실행 예:
 *   LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *   node scripts/live-v032-check.mjs [URL]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const URL = process.argv[2] ?? process.env.LIVE_URL ?? 'https://my-town-roan.vercel.app/';
const OUT = path.join(ROOT, 'screenshots', 'live');
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 로컬 빌드(dist/index.html)와 라이브 번들 해시 비교용
const localIndex = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
const localJs = (localIndex.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? '';
const localCss = (localIndex.match(/assets\/(index-[A-Za-z0-9_-]+\.css)/) ?? [])[1] ?? '';

const CONFIGS = [
  { key: 'mobile', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, hasTouch: true },
  { key: 'desktop', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false },
];

async function runFlow(browser, cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  const requestFailures = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };

  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} · ${URL} ══════`);
  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.isMobile,
    hasTouch: cfg.hasTouch,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });
  page.on('requestfailed', (req) => {
    requestFailures.push(`${req.failure()?.errorText ?? 'failed'} ${req.url()}`);
  });

  const shot = async (name) => page.screenshot({ path: path.join(dir, `${name}.png`) });
  const tap = async (sel) => {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const clickPoint = async (x, y) => {
    if (cfg.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };

  // 1) 타이틀
  const resp = await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  ok('라이브 응답 200', resp?.status() === 200, `status=${resp?.status()}`);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(1200);
  await shot('01-title');
  ok('타이틀 로고 표시', (await page.locator('[data-testid=game-logo]').innerText()) === '나만의 마을');
  ok('시작하기·이어하기 버튼 표시', (await page.locator('[data-testid=title-start-btn]').isVisible()) && (await page.locator('[data-testid=title-continue-btn]').isVisible()));
  const liveJs = await page.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src') ?? '');
  const liveCss = await page.evaluate(() => document.querySelector('link[rel=stylesheet]')?.getAttribute('href') ?? '');
  ok('라이브 번들 해시 = 로컬 빌드', liveJs.includes(localJs) && liveCss.includes(localCss), `js=${liveJs} (local ${localJs}) css=${liveCss}`);

  // 2) 슬롯 모달 → 마을 만들기 → 드레싱룸
  await tap('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
  await sleep(400);
  await shot('01b-slots');
  ok('시작하기 → 저장 슬롯 3개 모달', (await page.locator('.slot-empty').count()) === 3);
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]', { timeout: 10000 });
  await sleep(400);
  await page.locator('.name-panel .chip', { hasText: '몽글몽글 마을' }).click();
  await sleep(150);
  await tap('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 10000 });
  await sleep(500);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await sleep(200);

  // 드레싱룸: 4탭 · 통짜 3D 인형 · 표정 3종 · 안경
  ok('드레싱 룸 탭 4개(얼굴·헤어·의상·소품)', (await page.locator('.dress-tabs .dress-tab').count()) === 4);
  ok('기본 탭은 얼굴', (await page.locator('[data-testid=dress-tab-face]').getAttribute('aria-selected')) === 'true');
  ok('표정 3종 버튼', (await page.locator('[data-testid^=expr-]').count()) === 3);
  const faceThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-face] .thumb-img img')).map((im) => ({ w: im.naturalWidth, src: im.src.slice(0, 22) })),
  );
  ok('표정 썸네일 3종 실제 그림 렌더', faceThumbs.length === 3 && faceThumbs.every((t) => t.w > 50 && t.src.startsWith('data:image/png')), `${faceThumbs.length}개`);
  const avatar0 = await page.evaluate(() => {
    const im = document.querySelector('.dress-avatar img');
    return im ? { w: im.naturalWidth, h: im.naturalHeight, src: im.src.slice(0, 30) } : null;
  });
  ok('무대의 통짜 3D 인형 표시', !!avatar0 && avatar0.w >= 200 && avatar0.h >= 200, JSON.stringify(avatar0));
  await page.locator('.swatch[aria-label="피부색 꿀빛"]').click();
  await tap('[data-testid=expr-eyeSmile]');
  await sleep(250);
  ok('눈웃음 표정 선택', (await page.locator('[data-testid=expr-eyeSmile]').getAttribute('aria-pressed')) === 'true');
  await tap('[data-testid=expr-bigSmile]');
  await sleep(200);
  ok('활짝 웃음 표정 선택', (await page.locator('[data-testid=expr-bigSmile]').getAttribute('aria-pressed')) === 'true');
  await tap('[data-testid=expr-eyeSmile]');
  await sleep(200);
  await shot('02-dress-face-eyesmile');

  await tap('[data-testid=dress-tab-hair]');
  await sleep(300);
  ok('헤어 5종(긴 웨이브 포함, cap 없음)', (await page.locator('[data-testid=dress-body-hair] .thumb-card').count()) === 5 && (await page.locator('[data-testid=hair-long]').count()) === 1 && (await page.locator('[data-testid=hair-cap]').count()) === 0);
  await tap('[data-testid=hair-ponytail]');
  await sleep(250);
  ok('양갈래 헤어 선택', (await page.locator('[data-testid=hair-ponytail]').getAttribute('aria-pressed')) === 'true');

  await tap('[data-testid=dress-tab-outfit]');
  await sleep(300);
  ok('의상 7종(제빵사 앞치마·조리복·의사 가운 포함)', (await page.locator('[data-testid=dress-body-outfit] .thumb-card').count()) === 7 && (await page.locator('[data-testid=outfit-baker_apron]').count()) === 1 && (await page.locator('[data-testid=outfit-baker_chef]').count()) === 1 && (await page.locator('[data-testid=outfit-vet_coat]').count()) === 1);
  await tap('[data-testid=outfit-overalls]');
  await sleep(200);

  await tap('[data-testid=dress-tab-accessory]');
  await sleep(300);
  ok('소품 탭 9종(없음 포함)', (await page.locator('[data-testid=dress-body-accessory] .thumb-card').count()) === 9);
  await tap('[data-testid=accessory-glasses]');
  await sleep(300);
  ok('안경 선택', (await page.locator('[data-testid=accessory-glasses]').getAttribute('aria-pressed')) === 'true');
  const avatar1 = await page.evaluate(() => {
    const im = document.querySelector('.dress-avatar img');
    return im ? { w: im.naturalWidth, h: im.naturalHeight, src: im.src.slice(0, 30) } : null;
  });
  ok('표정·헤어·안경 적용 후 통짜 인형 갱신', !!avatar1 && avatar1.w >= 200 && avatar1.h >= 200, JSON.stringify(avatar1));
  await shot('03-dress-accessory-glasses');
  await tap('[data-testid=enter-village-btn]');

  // 3) 마을 — 원근 간판
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
  await page.waitForSelector('[data-testid=village-canvas] canvas', { timeout: 12000 });
  await sleep(1800);
  await shot('04-village-lively');
  const v1 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 월드 · 빈 부지 9곳 · 배지 9곳', v1.view.vw > 0 && v1.plots.count === 9 && (v1.plots.badgesVisible ?? []).length === 9, `plots=${v1.plots.count} badges=${(v1.plots.badgesVisible ?? []).length}`);
  ok('마을 간판 이름 노출(달콤 베이커리)', v1.bakerySignText === '달콤 베이커리', v1.bakerySignText ?? '');
  ok('건물·부지·주민 Y-sort 깊이 레이어', (v1.depthOrder ?? []).includes('bakery') && (v1.depthOrder ?? []).includes('actor-player'));

  // 4) 빵집 내부 — 의자 4방향
  const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(bpt.x, bpt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 10000 });
  await sleep(1400);
  await shot('05-interior');
  const snap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('빵집 내부 로드 · 기본 가구 12개', snap0.placements.length === 12, `${snap0.placements.length}개`);
  const chairA = snap0.placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2);
  const chairB = snap0.placements.find((p) => p.itemId === 'chair_pink' && p.x === 7 && p.y === 3);
  ok('기본 배치에 앉는 의자 2개(0도)', !!chairA && !!chairB && chairA.rotation === 0 && chairB.rotation === 0);
  const chairAPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), chairA.placementId);
  await clickPoint(chairAPt.x, chairAPt.y);
  await sleep(350);
  ok('의자 선택 시 방향 표시(0도 ↘)', (await page.locator('[data-testid=placement-dir]').getAttribute('data-rot')) === '0' && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↘'));
  await tap('[data-testid=rotate-placement-btn]');
  await sleep(240);
  await tap('[data-testid=rotate-placement-btn]');
  await sleep(300);
  const rotA = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2));
  ok('의자 A 0→90→180도(뒷모습 ↖)', rotA?.rotation === 180 && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↖'), JSON.stringify(rotA));
  const chairBPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), chairB.placementId);
  await clickPoint(chairBPt.x, chairBPt.y);
  await sleep(350);
  for (let i = 0; i < 3; i++) {
    await tap('[data-testid=rotate-placement-btn]');
    await sleep(220);
  }
  const rotB = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().placements.find((p) => p.itemId === 'chair_pink' && p.x === 7 && p.y === 3));
  ok('의자 B 270도(뒷모습 ↗ · 테이블 쪽 마주 봄)', rotB?.rotation === 270 && (await page.locator('[data-testid=placement-dir]').innerText()).includes('↗'), JSON.stringify(rotB));
  await tap('[data-testid=dock-tab-furniture]');
  await sleep(250);
  ok('도크 썸네일에 방향 배지', (await page.locator('[data-testid=dock-rot-chair_pink]').innerText()).includes('↗'));
  await sleep(300);
  await shot('06-interior-4way-chairs');

  // 5) 제빵 — 3D 그릇
  await tap('[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
  await sleep(1000);
  await shot('07-baker-dough');
  ok('그릇 선택 바: 모양 4종 · 색상 5종', (await page.locator('[data-testid=dish-bar] [data-testid^=dish-shape-]').count()) === 4 && (await page.locator('[data-testid=dish-bar] [data-testid^=dish-color-]').count()) === 5);
  const dishBar = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid=dish-bar]').getBoundingClientRect();
    const p = window.__MT_BAKER_STAGE__.getPastryClient();
    return { barBottom: Math.round(bar.bottom), barH: Math.round(bar.height), pastryTop: Math.round(p.y - p.r) };
  });
  ok('그릇 바 슬림(≤46px) · 반죽 가리지 않음', dishBar.barH <= 46 && dishBar.barBottom <= dishBar.pastryTop + 1, JSON.stringify(dishBar));
  ok('주문 패널 표시', await page.locator('[data-testid=order-panel]').isVisible());
  await tap('[data-testid=dish-shape-lace]');
  await tap('[data-testid=dish-color-pink]');
  await sleep(400);
  ok('꽃잎 접시 · 분홍 그릇 선택', (await page.locator('[data-testid=dish-shape-lace]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-testid=dish-color-pink]').getAttribute('aria-pressed')) === 'true');
  await shot('07b-baker-dish-lace-pink');

  // 6) 오류 검증
  const failed = failedResponses.filter((x) => !x.includes('favicon.ico'));
  ok('콘솔 에러 0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('페이지 에러 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  ok('네트워크 실패 응답 0', failed.length === 0, failed.slice(0, 3).join(' | '));
  ok('요청 실패 0', requestFailures.length === 0, requestFailures.slice(0, 3).join(' | '));

  await ctx.close();
  return {
    key: cfg.key,
    viewport: cfg.viewport,
    url: URL,
    passed: checks.filter((c) => c.ok).length,
    failed: checks.filter((c) => !c.ok).length,
    checks,
    consoleErrors,
    pageErrors,
    failedResponses,
    requestFailures,
  };
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
let exitCode = 0;
const reports = [];
try {
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    try {
      const rep = await runFlow(browser, cfg);
      reports.push(rep);
      if (rep.failed > 0) exitCode = 1;
    } catch (err) {
      console.error(`✗ [${cfg.key}] 실행 오류:`, err);
      reports.push({ key: cfg.key, error: String(err), failed: 1, passed: 0 });
      exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, 'report-v032.json'), JSON.stringify({ ranAt: new Date().toISOString(), url: URL, localJs, localCss, reports }, null, 2));
for (const r of reports) {
  console.log(`\n── [${r.key}] ${r.passed ?? 0}/${(r.passed ?? 0) + (r.failed ?? 0)} 통과 · console=${(r.consoleErrors ?? []).length} page=${(r.pageErrors ?? []).length} netFail=${(r.failedResponses ?? []).length}/${(r.requestFailures ?? []).length}`);
}
process.exit(exitCode);
