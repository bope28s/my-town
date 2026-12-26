/**
 * 라운드10 보정(최종) 검증 + 스크린샷 (Playwright)
 *  - 화실 나무 조각 3D 음각 · 물레 도자기 3D 법선 셰이딩 · 새 부지 배치(Lv.4 광장 전체/확대)
 *  - npm run build 산출물(dist)을 vite preview 로 띄워 실제 화면을 조작·측정·캡처한다.
 *  - 저장: screenshots/round10-final/*.png · summary-round10-final.json
 *  - 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/round10_final_shots.mjs [ONLY=1280x800,844x390]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round10-final');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4397);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const SHOPS = [
  ['p1', 'baker', '달콤 베이커리'],
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
];
const LATER_SHOPS = [
  ['p5', 'farmer', '햇살 농장'],
  ['p6', 'artist', '알록 화실'],
  ['p7', 'composer', '별빛 음악실'],
];
const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
];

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
const checks = [];
const ok = (name, cond, detail = '') => {
  checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function bootVillage(page, villageName) {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
  await sleep(300);
  await page.click('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await page.click('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await page.locator('[data-testid=village-name-input]').fill(villageName).catch(() => {});
  await page.click('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(220);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.click('[data-testid=enter-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
  await sleep(700);
  for (let i = 0; i < 4; i++) {
    const b = await page.$('[data-testid=growth-celebration-ok]');
    if (b) {
      await b.click();
      await sleep(160);
    } else break;
  }
}
async function buildShops(page, list) {
  await page.evaluate(async (rows) => {
    const g = window.__MY_TOWN__.getState();
    await g._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
    for (const [pid, job, name] of rows) {
      if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
      window.__MY_TOWN__.getState().openBuildShop(pid);
      window.__MY_TOWN__.getState().beginBuildShop(job, name);
      await window.__MY_TOWN__.getState().confirmBuildShop();
      await new Promise((r) => setTimeout(r, 140));
    }
    for (let i = 0; i < 8; i++) {
      const okb = document.querySelector('[data-testid=growth-celebration-ok]');
      if (okb) {
        okb.click();
        await new Promise((r) => setTimeout(r, 150));
      } else break;
    }
  }, list);
  await sleep(1000);
}

// ── 1) 마을: 첫 화면(기본 4개 가게) · Lv.4 전체/광장 확대 ──────────────
for (const vp of VIEWPORTS) {
  if (ONLY && !ONLY.includes(vp.key)) continue;
  const ctx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: vp.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await bootVillage(page, '라운드10 최종');
  await buildShops(page, SHOPS);
  // 첫 화면(기본 4개 가게만) — 기본 카메라 포커스
  await page.click('[data-testid=zoom-reset]').catch(() => {});
  await sleep(1200);
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid=village-hint-close]');
    if (b) b.click();
  });
  await sleep(700);
  await page.screenshot({ path: path.join(OUT, `first-4shops-${vp.key}.png`) });
  const focusInfo = await page.evaluate(() => {
    const sn = window.__MT_VILLAGE__.getSnapshot();
    return { view: sn.view, buildings: window.__MY_TOWN__.getData().buildings.map((b) => b.jobId + '@' + b.plotId) };
  });
  ok(`[${vp.key}] 기본 4개 가게가 각자 부지에 지어졌다`, focusInfo.buildings.length === 4, JSON.stringify(focusInfo.buildings));

  await buildShops(page, LATER_SHOPS);
  const lv = await page.evaluate(() => ({ level: window.__MY_TOWN__.getData().village.growthLevel, buildings: window.__MY_TOWN__.getData().buildings.map((b) => b.jobId + '@' + b.plotId) }));
  ok(`[${vp.key}] 7개 가게 → 마을 성장 Lv.4`, lv.level === 4 && lv.buildings.length === 7, JSON.stringify(lv));

  // 전체 보기
  await page.click('[data-testid=zoom-reset]').catch(() => {});
  await sleep(600);
  for (let i = 0; i < 5; i++) {
    await page.click('[data-testid=zoom-out]').catch(() => {});
    await sleep(320);
  }
  await sleep(1200);
  let wholeState = await page.evaluate(() => {
    const v = window.__MT_VILLAGE__.getSnapshot().view;
    return { whole: v.whole, scale: v.scale, fit: v.fitScale, ox: v.ox, oy: v.oy };
  });
  if (wholeState.scale > wholeState.fit + 0.002) {
    for (let i = 0; i < 5 && wholeState.scale > wholeState.fit + 0.002; i++) {
      await page.click('[data-testid=zoom-out]').catch(() => {});
      await sleep(360);
      wholeState = await page.evaluate(() => {
        const v = window.__MT_VILLAGE__.getSnapshot().view;
        return { whole: v.whole, scale: v.scale, fit: v.fitScale, ox: v.ox, oy: v.oy };
      });
    }
  }
  await sleep(900);
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid=village-hint-close]');
    if (b) b.click();
  });
  await sleep(600);
  ok(`[${vp.key}] 전체 보기(최소 배율)까지 축소된다`, wholeState.scale <= wholeState.fit + 0.002, JSON.stringify(wholeState));
  await page.screenshot({ path: path.join(OUT, `lv4-plaza-whole-${vp.key}.png`) });

  // 광장 확대 — 줌인 후 광장(770, 700)이 화면 가운데 오게 드래그 팬
  for (let i = 0; i < 3; i++) {
    await page.click('[data-testid=zoom-in]').catch(() => {});
    await sleep(360);
  }
  await sleep(500);
  for (let k = 0; k < 3; k++) {
    const cur = await page.evaluate(() => {
      const v = window.__MT_VILLAGE__.getSnapshot().view;
      const hr = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
      return { sx: hr.left + v.ox + 770 * v.scale, sy: hr.top + v.oy + 700 * v.scale, cx: hr.left + hr.width / 2, cy: hr.top + hr.height / 2, left: hr.left, top: hr.top, w: hr.width, h: hr.height };
    });
    const dx = cur.cx - cur.sx;
    const dy = cur.cy - cur.sy;
    if (Math.hypot(dx, dy) < 12) break;
    const sx = Math.max(cur.left + 30, Math.min(cur.left + cur.w - 30, cur.sx));
    const sy = Math.max(cur.top + 30, Math.min(cur.top + cur.h - 30, cur.sy));
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(Math.max(cur.left + 10, Math.min(cur.left + cur.w - 10, sx + dx)), Math.max(cur.top + 10, Math.min(cur.top + cur.h - 10, sy + dy)), { steps: 10 });
    await page.mouse.up();
    await sleep(450);
  }
  await sleep(900);
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid=village-hint-close]');
    if (b) b.click();
  });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, `lv4-plaza-close-${vp.key}.png`) });
  // 광장 중심 확대 컷 (무대·배너·분수대 확인용)
  const clipW = Math.min(vp.viewport.width - 40, 760);
  const clipH = Math.min(vp.viewport.height - 40, 460);
  await page.screenshot({
    path: path.join(OUT, `lv4-plaza-center-${vp.key}.png`),
    clip: { x: Math.max(0, (vp.viewport.width - clipW) / 2), y: Math.max(0, vp.viewport.height * 0.5 - clipH / 2), width: clipW, height: clipH },
  });
  ok(`[${vp.key}] 콘솔·페이지 오류 없음(마을)`, errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}

// ── 2) 화실: 나무 조각 · 물레 도자기 (1280×800) ───────────────────────
if (!ONLY || ONLY.includes('artist')) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await bootVillage(page, '화실 검수');
  await buildShops(page, SHOPS.concat(LATER_SHOPS));
  const drag = async (pts, steps = 5) => {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) await page.mouse.move(pts[i].x, pts[i].y, { steps });
    await page.mouse.up();
    await sleep(45);
  };
  const cv = page.locator('[data-testid=artist-canvas]');

  // 나무 조각 — 물고기 · 월넛 · 끌 홈(자연스럽게 조금씩 기울인 왕복 끍기)
  await page.evaluate(async () => {
    await window.__MY_TOWN__.getState().openBaker('free', null, 'artist');
  });
  await page.waitForSelector('[data-testid=artist-screen]', { timeout: 8000 });
  await sleep(650);
  await page.click('[data-testid=artist-medium-wood]');
  await sleep(180);
  await page.click('[data-testid=artist-wood-shape-fish]');
  await page.click('[data-testid=artist-wood-tone-walnut]');
  await sleep(200);
  await page.click('[data-testid=artist-step-next]');
  await sleep(300);
  let r = await cv.boundingBox();
  for (let row = 0; row < 15; row++) {
    const y = r.y + r.height * (0.2 + row * 0.045);
    const skew = (row % 2 === 0 ? 1 : -1) * r.height * 0.012;
    const x0 = r.x + r.width * (0.15 + (row % 3) * 0.02);
    const x1 = r.x + r.width * (0.86 - (row % 2) * 0.02);
    await drag([
      { x: x0, y: y - skew },
      { x: x1, y: y + skew * 0.3 },
    ]);
  }
  await sleep(500);
  const woodState = await page.evaluate(() => window.__MT_ARTIST__.getState().wood);
  ok('나무 조각(물고기·월넛): 끌로 긁으면 진행도가 오르고 모양이 드러난다', woodState.carveMarks >= 12 && woodState.progress >= 0.55, JSON.stringify(woodState));
  await cv.screenshot({ path: path.join(OUT, 'wood-fish-walnut.png') });
  await page.screenshot({ path: path.join(OUT, 'wood-screen.png') });
  await page.click('[data-testid=artist-step-next-2]');
  await sleep(300);
  await page.click('[data-testid=artist-seal-star]');
  await sleep(250);
  await cv.screenshot({ path: path.join(OUT, 'wood-fish-walnut-step3.png') });

  // 물레 도자기 — 화병 · 분홍흙 · 하늘 유약 · 별 문양 · 하트 도장
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker()).catch(() => {});
  await sleep(450);
  if (!(await page.isVisible('[data-testid=artist-screen]').catch(() => false))) {
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'artist');
    });
    await sleep(600);
  }
  await page.click('[data-testid=artist-medium-pottery]');
  await sleep(200);
  await page.click('[data-testid=artist-pottery-form-vase]');
  await page.click('[data-testid=artist-clay-rosy]');
  await sleep(200);
  await page.click('[data-testid=artist-step-next]');
  await sleep(320);
  r = await cv.boundingBox();
  await drag(
    [
      { x: r.x + r.width * 0.5, y: r.y + r.height * 0.55 },
      { x: r.x + r.width * 0.65, y: r.y + r.height * 0.32 },
    ],
    8,
  );
  await sleep(300);
  await page.click('[data-testid=artist-rim-wide]');
  await sleep(300);
  const potState = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery);
  ok('물레 도자기: 드래그로 높이·배를 키우고 입을 넓힌다', potState.height > 0.9 && potState.belly > 0.6 && potState.rim > 0.8, JSON.stringify(potState));
  await cv.screenshot({ path: path.join(OUT, 'pottery-vase-shaped.png') });
  await page.click('[data-testid=artist-step-next-2]');
  await sleep(320);
  await page.click('[data-testid=artist-glaze-sky]');
  await page.click('[data-testid=artist-pottery-pattern-star]');
  await page.click('[data-testid=artist-seal-heart]');
  await sleep(300);
  await cv.screenshot({ path: path.join(OUT, 'pottery-vase-sky.png') });
  await page.screenshot({ path: path.join(OUT, 'pottery-screen.png') });

  // 밥그릇 · 크림 유약 (기본)
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker()).catch(() => {});
  await sleep(350);
  await page.evaluate(async () => {
    await window.__MY_TOWN__.getState().openBaker('free', null, 'artist');
  });
  await sleep(550);
  await page.click('[data-testid=artist-medium-pottery]');
  await sleep(180);
  await page.click('[data-testid=artist-pottery-form-bowl]');
  await page.click('[data-testid=artist-clay-terra]');
  await sleep(180);
  await page.click('[data-testid=artist-step-next]');
  await sleep(320);
  await page.click('[data-testid=artist-rim-wide]');
  await sleep(320);
  await cv.screenshot({ path: path.join(OUT, 'pottery-bowl-cream.png') });
  ok('화실 콘솔·페이지 오류 없음', errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}

await browser.close();
try {
  server.kill();
} catch {
  /* noop */
}
const passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(OUT, 'summary-round10-final.json'), JSON.stringify({ checks, passed, total: checks.length }, null, 1));
console.log(`\nTOTAL ${passed}/${checks.length} passed`);
process.exit(passed === checks.length ? 0 : 2);
