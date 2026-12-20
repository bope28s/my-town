/**
 * 나만의 마을 — 라이브(Vercel) 배포 검증
 *  타이틀 → 슬롯 선택 모달 → 마을 만들기 → 주민 만들기 → 마을 → 빵집 내부 → 제빵 화면
 *  까지 실제 배포 URL에서 실행하고, 콘솔 오류·페이지 오류·네트워크 실패 0건인지 확인한다.
 *
 *  실행 예:
 *   LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *   node scripts/live-check.mjs [URL]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const URL = process.argv[2] ?? process.env.LIVE_URL ?? 'https://my-town-bope28s-projects.vercel.app/';
const OUT = path.join(ROOT, 'screenshots', 'live');
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    serviceWorkers: 'allow',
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

  // 1) 타이틀 화면
  const resp = await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  ok('라이브 응답 200', resp?.status() === 200, `status=${resp?.status()}`);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(1200);
  await shot('01-title');
  ok('타이틀 로고 표시', (await page.locator('[data-testid=game-logo]').innerText()) === '나만의 마을');
  ok('시작하기·이어하기 버튼 표시', (await page.locator('[data-testid=title-start-btn]').isVisible()) && (await page.locator('[data-testid=title-continue-btn]').isVisible()));
  const titleBg = await page.evaluate(() => {
    const el = document.querySelector('.title-bg-img');
    return el ? getComputedStyle(el).backgroundImage : '';
  });
  ok('타이틀 마을 전경 배경 적용', titleBg.includes('title-bg.jpg'), titleBg.slice(0, 80));
  ok('타이틀에 슬롯 카드 바로 노출 안 됨', (await page.locator('.slot-card').count()) === 0);

  // 2) 슬롯 선택 모달
  await tap('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
  await sleep(450);
  await shot('01b-slots');
  ok('시작하기 → 저장 슬롯 3개 모달', (await page.locator('.slot-empty').count()) === 3 && (await page.locator('[data-testid=slot-select-modal]').isVisible()));

  // 3) 마을 만들기 → 주민 만들기
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]', { timeout: 10000 });
  await sleep(400);
  await page.locator('.name-panel .chip', { hasText: '몽글몽글 마을' }).click();
  await sleep(150);
  await tap('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 10000 });
  await sleep(450);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await sleep(200);
  await tap('[data-testid=enter-village-btn]');

  // 4) 마을
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
  await page.waitForSelector('[data-testid=village-canvas] canvas', { timeout: 12000 });
  await sleep(1600);
  await shot('04-village');
  const v1 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 월드 2400×1600 · 빈 부지 9곳', v1.view.vw > 0 && v1.plots.count === 9, `plots=${v1.plots.count} vw=${v1.view.vw}`);
  ok('첫 진입 줌인 포커스 뷰', v1.view.whole === false && v1.view.scale > v1.view.fitScale * 1.25, `scale=${v1.view.scale.toFixed(3)} fit=${v1.view.fitScale.toFixed(3)}`);
  ok('안내 NPC 2명(미나·토토) 표시', !!v1.guides.mina && !!v1.guides.toto);

  // 5) 빵집 내부
  const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBakeryClientPoint());
  await clickPoint(bpt.x, bpt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 10000 });
  await sleep(1300);
  await shot('05-interior');
  const snap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('빵집 내부 로드 · 기본 가구 12개', snap0.placements.length === 12, `${snap0.placements.length}개`);

  // 6) 제빵 화면
  await tap('[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
  await sleep(900);
  await shot('08-baker-dough');
  const baker = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getData();
    const b = window.__MY_TOWN__.getState().baker;
    const m = g.missions.find((x) => x.id === b.missionId);
    return { missionId: b.missionId, templateId: m?.templateId, conds: m?.concreteConditions?.length ?? 0, step: window.__MT_BAKER__.getOven().step };
  });
  ok('제빵 화면 로드 · 첫 주문 표시', !!baker.missionId && baker.templateId === 'baker-first' && baker.conds === 2, JSON.stringify(baker));
  ok('주문 패널 표시', await page.locator('[data-testid=order-panel]').isVisible());

  // 다음 단계(오븐)까지 동작 확인
  await tap('[data-testid=baker-next-btn]');
  await sleep(500);
  const step2 = await page.evaluate(() => window.__MT_BAKER__.getOven().step);
  ok('제빵 다음 단계(오븐) 진입', step2 === 'bake', `step=${step2}`);
  await shot('09-baker-oven');

  // 네트워크·오류 검증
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
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ ranAt: new Date().toISOString(), url: URL, reports }, null, 2));
for (const r of reports) {
  console.log(`\n── [${r.key}] ${r.passed ?? 0}/${(r.passed ?? 0) + (r.failed ?? 0)} 통과 · console=${(r.consoleErrors ?? []).length} page=${(r.pageErrors ?? []).length} netFail=${(r.failedResponses ?? []).length}/${(r.requestFailures ?? []).length}`);
}
process.exit(exitCode);
