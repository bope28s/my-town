/**
 * 나만의 마을 2단계 — 라이브(Vercel) 배포 검증
 *  실제 배포 URL에서 타이틀 → 드레싱룸(소품 9종 + 새 직업 소품 3종 착용) → 마을(4개 가게) →
 *  꽃집 내부 → 플로리스트 주문 화면(포장지·카드 썸네일)까지 실행하고,
 *  콘솔·페이지·네트워크 오류 0건과 새 에셋·서비스워커 반영을 확인한다.
 *
 *  실행 예:
 *   LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *   node scripts/live-stage2-check.mjs [URL]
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

  // 1) 타이틀 · 번들 해시
  const resp = await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  ok('라이브 응답 200', resp?.status() === 200, `status=${resp?.status()}`);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(1000);
  const liveJs = await page.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src') ?? '');
  const liveCss = await page.evaluate(() => document.querySelector('link[rel=stylesheet]')?.getAttribute('href') ?? '');
  ok('라이브 번들 해시 = 로컬 빌드', liveJs.includes(localJs) && liveCss.includes(localCss), `js=${liveJs} (local ${localJs}) css=${liveCss}`);

  // 2) 새 에셋 · 서비스워커
  const assetChecks = await page.evaluate(async () => {
    const paths = [
      'assets/char-v032/acc-flower_crown.png',
      'assets/char-v032/acc-stethoscope.png',
      'assets/char-v032/acc-ribbon_brooch.png',
      'assets/fashion/base-tee.png',
      'assets/fashion/base-hat.png',
      'assets/florist/wrap-cream.png',
      'assets/florist/card-heart.png',
    ];
    return Promise.all(
      paths.map(
        (p) =>
          new Promise((res) => {
            const i = new Image();
            i.onload = () => res({ p, w: i.naturalWidth, h: i.naturalHeight });
            i.onerror = () => res({ p, w: 0, h: 0 });
            i.src = `/${p}?live=${Date.now()}`;
          }),
      ),
    );
  });
  ok('새 직업 소품·복구 에셋이 라이브에서 모두 로드됨', assetChecks.every((a) => a.w > 100 && a.h > 100), assetChecks.map((a) => `${a.p.split('/').pop()}:${a.w}×${a.h}`).join(' '));
  const swText = await page.evaluate(async () => (await fetch('/sw.js', { cache: 'no-store' })).text());
  ok('서비스워커 precache에 새 소품 3종과 내용 해시 포함', ['acc-flower_crown.png', 'acc-stethoscope.png', 'acc-ribbon_brooch.png'].every((n) => swText.includes(n)) && /acc-flower_crown\.png",revision:"[a-f0-9]{8}/.test(swText));

  // 3) 마을 만들기 → 드레싱룸
  await tap('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
  await sleep(350);
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]', { timeout: 10000 });
  await sleep(350);
  await tap('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 10000 });
  await sleep(450);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await tap('[data-testid=dress-tab-accessory]');
  await sleep(300);
  ok('드레싱룸 소품 탭 9종(없음 + 공용 5 + 직업 소품 3)', (await page.locator('[data-testid=dress-body-accessory] .thumb-card').count()) === 9);
  const accThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid=dress-body-accessory] .thumb-img img')).map((im) => im.naturalWidth),
  );
  ok('소품 썸네일 9종 실제 렌더', accThumbs.length === 9 && accThumbs.every((w) => w > 50), accThumbs.join(','));
  const avatarUrl = () => page.locator('.dress-avatar img').getAttribute('src');
  await tap('[data-testid=accessory-flower_crown]');
  await sleep(280);
  const uCrown = await avatarUrl();
  await shot('s2-01-accessory-flower-crown');
  await tap('[data-testid=accessory-stethoscope]');
  await sleep(280);
  const uStetho = await avatarUrl();
  await shot('s2-02-accessory-stethoscope');
  await tap('[data-testid=accessory-ribbon_brooch]');
  await sleep(280);
  const uRibbon = await avatarUrl();
  await shot('s2-03-accessory-ribbon-brooch');
  ok('새 소품 3종 선택 시 착용 모습이 각각 바뀜', uCrown.length > 1000 && uStetho.length > 1000 && uRibbon.length > 1000 && uCrown !== uStetho && uStetho !== uRibbon && uCrown !== uRibbon);
  ok('꽃 화관·청진기·리본 브로치 선택 상태', (await page.locator('[data-testid=accessory-ribbon_brooch]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-testid=accessory-flower_crown]').count()) === 1 && (await page.locator('[data-testid=accessory-stethoscope]').count()) === 1);
  await tap('[data-testid=accessory-baker_hat]');
  await sleep(200);
  await tap('[data-testid=enter-village-btn]');

  // 4) 마을 — 4개 가게
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
  await page.waitForSelector('[data-testid=village-canvas] canvas', { timeout: 12000 });
  await sleep(1600);
  await shot('s2-04-village-4-shops');
  const v1 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok('마을 지도에 4개 가게(빵집·꽃집·동물병원·부티크)', (v1.buildings ?? []).length === 4 && v1.buildings.map((b) => b.jobId).sort().join(',') === 'baker,fashion,florist,vet', JSON.stringify((v1.buildings ?? []).map((b) => `${b.jobId}:${b.signText}`)));
  ok('4개 가게 첫 간판 이름 노출', v1.buildings.some((b) => b.jobId === 'florist' && b.signText === '꽃송이 꽃집') && v1.buildings.some((b) => b.jobId === 'vet' && b.signText === '몽글 동물병원') && v1.buildings.some((b) => b.jobId === 'fashion' && b.signText === '반짝 부티크'));

  // 5) 꽃집 내부 → 플로리스트 주문 화면(복구된 포장지·카드 썸네일)
  await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('florist'));
  await sleep(200);
  const pt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
  await clickPoint(pt.x, pt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 10000 });
  await sleep(900);
  const snap0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  ok('꽃집 내부 기본 가구 12개·전용 가구 배치', snap0.placements.length === 12 && snap0.placements.some((p) => p.itemId === 'florist_table') && snap0.placements.some((p) => p.itemId === 'flower_display'), `${snap0.placements.length}개`);
  await shot('s2-05-florist-interior');
  await tap('[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 10000 });
  await page.waitForSelector('[data-testid=florist-preview]', { timeout: 10000 });
  await sleep(360);
  ok('플로리스트 주문 화면: 꽃 4종·잎 3종 선택지', (await page.locator('[data-testid^=flower-]').count()) === 4 && (await page.locator('[data-testid^=leaf-]').count()) === 3);
  await tap('[data-testid=florist-next-btn]');
  await sleep(360);
  const careStep = await page.evaluate(() => window.__MT_FLORIST__.getState().step);
  ok('플로리스트: 돌보기 단계 진입·시든 잎 3장', careStep === 'care' && (await page.locator('[data-testid^=wilted-leaf-]').count()) === 3);
  await tap('[data-testid=florist-quick-btn]');
  await sleep(420);
  const stepDecor = await page.evaluate(() => window.__MT_FLORIST__.getState().step);
  ok('플로리스트: 꾸미기 단계 진입', stepDecor === 'decorate', `step=${stepDecor}`);
  const wrapThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^=wrap-] img')).map((im) => im.naturalWidth),
  );
  const cardThumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^=card-] img')).map((im) => im.naturalWidth),
  );
  ok('포장지 4종·카드 3종 썸네일이 온전히 렌더', wrapThumbs.length === 4 && wrapThumbs.every((w) => w > 50) && cardThumbs.length === 3 && cardThumbs.every((w) => w > 30), `wrap=${wrapThumbs.join(',')} card=${cardThumbs.join(',')}`);
  await shot('s2-06-florist-decorate');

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
      console.error(`[${cfg.key}] crashed:`, err);
      exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 's2-report.json'), JSON.stringify({ ranAt: new Date().toISOString(), url: URL, localJs, localCss, reports }, null, 2));
console.log('\n══════ 요약 ══════');
for (const r of reports) console.log(`[${r.key}] ${r.passed}/${r.passed + r.failed} 통과 · consoleErrors=${r.consoleErrors.length} pageErrors=${r.pageErrors.length}`);
process.exit(exitCode);
