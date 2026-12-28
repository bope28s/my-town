/**
 * 레이아웃 실측 프로브(개발용) — 빵집·약국 무대/도구판/패널의 실제 픽셀 크기를 찍는다.
 * 실행: node scripts/mg2_probe.mjs
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT ?? 4410);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(URL);
    if (r.ok) break;
  } catch {
    /* retry */
  }
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
];

const rectOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);

for (const cfg of VIEWPORTS) {
  console.log(`\n══════ ${cfg.key} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
  await sleep(250);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await page.locator('[data-testid=village-name-input]').fill('몽글 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(200);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.locator('[data-testid=enter-village-btn]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
  await sleep(500);
  for (let i = 0; i < 10; i++) {
    const done = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=growth-celebration-ok]');
      if (b) { b.click(); return true; }
      const l = document.querySelector('[data-testid=interior-event-later-btn]');
      if (l) { l.click(); return true; }
      const h = document.querySelector('[data-testid=interior-hint] .hint-close');
      if (h) { h.click(); return true; }
      return false;
    });
    if (!done) break;
    await sleep(150);
  }
  await page.evaluate(async () => {
    const s = window.__MY_TOWN__.getState();
    await s._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
  });
  await page.evaluate(async () => {
    const s = () => window.__MY_TOWN__.getState();
    for (const [pid, job, name] of [['p1', 'baker', '달콤 베이커리'], ['p3', 'vet', '몽글 약국']]) {
      if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
      s().openBuildShop(pid);
      s().beginBuildShop(job, name);
      await s().confirmBuildShop();
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  await sleep(400);
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
  await page.waitForSelector('[data-testid=baker-screen]');
  await sleep(500);
  console.log('baker step1:', JSON.stringify({
    topbar: await rectOf(page, '.topbar'),
    body: await rectOf(page, '.baker-body'),
    panel: await rectOf(page, '[data-testid=order-panel]'),
    wrap: await rectOf(page, '.baker-stage-wrap'),
    stage: await rectOf(page, '.cake-stage-area'),
    canvas: await rectOf(page, '[data-testid=cake-stage-canvas]'),
    tools: await rectOf(page, '[data-testid=cake-build-tools]'),
  }));
  await page.locator('[data-testid=baker-next-btn]').click();
  await sleep(400);
  console.log('baker oven:', JSON.stringify({ stage: await rectOf(page, '.cake-stage-area'), tools: await rectOf(page, '[data-testid=oven-tools]') }));
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(400);
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await page.waitForSelector('[data-testid=vet-screen]');
  await page.waitForSelector('[data-testid=xray-zone-head]');
  await sleep(400);
  console.log('vet scan:', JSON.stringify({
    stage: await rectOf(page, '.xray-stage'),
    inner: await rectOf(page, '.xray-inner'),
    box: await rectOf(page, '.xray-animal-box'),
    speech: await rectOf(page, '.vet-speech'),
    findings: await rectOf(page, '.xray-findings'),
    tools: await rectOf(page, '[data-testid=vet-scan-tools]'),
  }));
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'vet'));
  await page.waitForSelector('[data-testid=vet-quick-btn]');
  await page.locator('[data-testid=vet-quick-btn]').click();
  await sleep(400);
  console.log('vet mix:', JSON.stringify({
    stage: await rectOf(page, '.potion-stage'),
    body: await rectOf(page, '.potion-stage-body'),
    tools: await rectOf(page, '[data-testid=vet-mix-tools]'),
  }));
  await page.locator('[data-testid=vet-quick-btn]').click();
  await sleep(400);
  console.log('vet result:', JSON.stringify({
    stage: await rectOf(page, '.result-stage'),
    inner: await rectOf(page, '.vet-result-inner'),
    tools: await rectOf(page, '[data-testid=vet-result-tools]'),
  }));
  await ctx.close();
}
await browser.close();
server.kill();
