/**
 * 시안 빠른 확인용(개발용) — 빵집 무대/약국 무대만 잘라 저장한다.
 * 실행: node scripts/mg2_look.mjs [baker|vet]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT ?? 4412);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WHAT = process.env.WHAT ?? 'baker';
const VW = process.env.VW === 'mobile' ? { width: 844, height: 390, dpr: 2, mobile: true } : process.env.VW && process.env.VW.includes('x') ? { width: Number(process.env.VW.split('x')[0]), height: Number(process.env.VW.split('x')[1]), dpr: 2, mobile: true } : { width: 1280, height: 800, dpr: 1, mobile: false };
const OUT = path.join(ROOT, 'tmp-qa', 'look', process.env.VW && process.env.VW.includes('x') ? process.env.VW : 'default');
fs.mkdirSync(OUT, { recursive: true });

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
const ctx = await browser.newContext({ viewport: { width: VW.width, height: VW.height }, deviceScaleFactor: VW.dpr, isMobile: VW.mobile, hasTouch: VW.mobile, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
const click = async (testid) => { await page.locator(`[data-testid=${testid}]`).click(); await sleep(110); };
const clipOf = async (sel) => {
  const box = await page.locator(sel).first().boundingBox();
  return box ? { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.floor(box.width), height: Math.floor(box.height) } : null;
};
const shotEl = async (name, sel) => {
  const clip = await clipOf(sel);
  if (!clip) { console.log('no clip', sel); return; }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), clip });
  console.log('shot', name);
};
const dismissPopups = async () => {
  for (let i = 0; i < 10; i++) {
    const done = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=growth-celebration-ok]');
      if (b) { b.click(); return true; }
      const l = document.querySelector('[data-testid=interior-event-later-btn]');
      if (l) { l.click(); return true; }
      const h = document.querySelector('[data-testid=interior-hint] .hint-close');
      if (h) { h.click(); return true; }
      const m = document.querySelector('[data-testid=modal-close]');
      if (m && document.querySelector('[data-testid=result-modal]')) { m.click(); return true; }
      return false;
    });
    if (!done) break;
    await sleep(140);
  }
};

await page.goto(URL, { waitUntil: 'load' });
await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
await sleep(250);
await click('title-start-btn');
await page.waitForSelector('[data-testid=slot-select-modal]');
await click('slot-1');
await page.waitForSelector('[data-testid=create-village-screen]');
await page.locator('[data-testid=village-name-input]').fill('몽글 마을');
await click('to-resident-btn');
await page.waitForSelector('[data-testid=create-resident-screen]');
await sleep(200);
await page.locator('[data-testid=resident-name-input]').fill('하늘이');
await click('enter-village-btn');
await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
await sleep(500);
await dismissPopups();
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
await dismissPopups();

if (WHAT === 'baker') {
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
  await page.waitForSelector('[data-testid=baker-screen]');
  await sleep(600);
  for (const n of [1, 2, 3]) { await click(`cake-layer-${n}`); await click('cream-strawberry'); }
  await click('sponge-choco');
  await click('cake-layer-1');
  await click('sponge-matcha');
  await sleep(250);
  await shotEl('b-build', '.cake-stage-area');
  await click('baker-next-btn');
  await page.waitForSelector('[data-testid=oven-tools]');
  await sleep(600);
  await click('oven-heat-mid');
  await click('oven-steam-btn');
  await sleep(500);
  await shotEl('b-oven', '.cake-stage-area');
  await page.evaluate(() => { const st = window.__MT_BAKER__.getState(); void st; });
  // 오븐 바로 꺼내기 (perfect 아니어도 다음 단계는 열린다)
  for (let i = 0; i < 140; i++) {
    const st = await page.evaluate(() => window.__MT_BAKER__.getState());
    if (st.inner >= 0.62 && st.outer >= 0.56 && st.outer <= 0.82) { await click('oven-stop-btn'); break; }
    if (st.outer > 0.9) { await click('oven-stop-btn'); break; }
    await sleep(90);
  }
  await sleep(300);
  await shotEl('b-baked', '.cake-stage-area');
  await click('baker-next-btn');
  await page.waitForSelector('[data-testid=cake-decorate-tools]');
  await sleep(400);
  await click('filling-strawberry');
  await click('icing-pink');
  await click('icing-style-drip');
  await click('topping-strawberry');
  await page.mouse.click((await page.locator('[data-testid=cake-stage-canvas]').boundingBox()).x + 430, (await page.locator('[data-testid=cake-stage-canvas]').boundingBox()).y + 188);
  await sleep(200);
  await click('topping-candle');
  const bb = await page.locator('[data-testid=cake-stage-canvas]').boundingBox();
  await page.mouse.click(bb.x + 520, bb.y + 205);
  await sleep(200);
  await click('dish-shape-lace');
  await click('dish-color-pink');
  await sleep(300);
  await shotEl('b-decor-drip', '.cake-stage-area');
  await click('icing-style-smooth');
  await click('icing-mint');
  await click('dish-shape-round');
  await sleep(300);
  await shotEl('b-decor-smooth', '.cake-stage-area');
  await click('icing-style-swirl');
  await click('icing-lavender');
  await click('dish-shape-wood');
  await sleep(300);
  await shotEl('b-decor-swirl', '.cake-stage-area');
  await click('icing-style-drip');
  await click('icing-pink');
  await click('dish-shape-lace');
  await click('dish-color-pink');
  await click('baker-next-btn');
  await page.waitForSelector('[data-testid=cake-cut-tools]');
  await sleep(1300);
  await shotEl('b-cut', '.cake-stage-area');
}

if (WHAT === 'vet') {
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await page.waitForSelector('[data-testid=vet-screen]');
  await page.waitForSelector('[data-testid=xray-zone-head]');
  await sleep(500);
  await shotEl('v-scan-before', '.vet-stage');
  for (const z of ['head', 'neck', 'chest', 'belly', 'back']) {
    await page.locator(`[data-testid=xray-zone-${z}]`).click();
    await sleep(470);
  }
  await shotEl('v-scan-found', '.vet-stage');
  // 자유 창작으로 고양이·토끼 스캔 모습도
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'vet'));
  await page.waitForSelector('[data-testid=vet-animal-cat]');
  await sleep(400);
  await click('vet-animal-cat');
  await sleep(300);
  await page.locator('[data-testid=xray-zone-head]').click(); await sleep(450);
  await page.locator('[data-testid=xray-zone-back]').click(); await sleep(450);
  await shotEl('v-scan-cat', '.vet-stage');
  await click('vet-animal-rabbit');
  await sleep(300);
  await shotEl('v-scan-rabbit', '.vet-stage');
  // 조제 — 빈 플라스크 → 시럽 → 가루약·알약·젤리
  await click('vet-animal-dog');
  await sleep(200);
  await click('vet-quick-btn'); // 스캔 건너뛰고 조제로 (재료 없음)
  await sleep(500);
  await shotEl('v-mix-empty', '.vet-stage');
  const setForm = async (ings, main, grind, heat) => {
    // 재료 초기화: 눌린 재료 모두 빼기
    for (const id of ['ginseng', 'honey', 'ginger', 'mint', 'bellflower', 'pear', 'blueberry', 'flax', 'chamomile', 'lavender']) {
      const loc = page.locator(`[data-testid=vet-ing-${id}]`);
      if ((await loc.count()) && (await loc.getAttribute('aria-pressed')) === 'true') await loc.click();
    }
    for (const id of ings) await click(`vet-ing-${id}`);
    await click(`vet-main-${main}`);
    // 절구 비우기 후 grind 만큼 빻기
    const clr = page.locator('[data-testid=vet-grind-clear-btn]');
    if ((await clr.count()) && (await clr.isEnabled())) await clr.click();
    for (let k = 0; k < grind; k++) await click('vet-grind-btn');
    await click(`vet-heat-${heat}`);
    await sleep(350);
  };
  await setForm(['ginseng', 'ginger', 'bellflower'], 'ginseng', 2, 'mid');
  await shotEl('v-mix-syrup', '.vet-stage');
  await setForm(['ginseng', 'honey'], 'ginseng', 0, 'none');
  await shotEl('v-mix-powder', '.vet-stage');
  await setForm(['blueberry', 'flax'], 'blueberry', 3, 'none');
  await shotEl('v-mix-pill', '.vet-stage');
  await setForm(['chamomile', 'lavender'], 'chamomile', 3, 'high');
  await shotEl('v-mix-jelly', '.vet-stage');
  // 결과 화면 (현재 조합 그대로 완성)
  await click('vet-next-btn');
  await sleep(600);
  await shotEl('v-result', '.vet-stage');
  await page.screenshot({ path: path.join(OUT, 'v-result-full.png') });
}

await ctx.close();
await browser.close();
server.kill();
