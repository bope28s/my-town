/**
 * 직업별 지연 로딩(Lazy Load) 실화면 스모크 검증
 *  - 빌드한 dist(preview)에서 서비스워커를 켠 채(serviceWorkers allow) 실행한다.
 *  - 확인: 프리캐시 항목 수/용량(핵심만) · 런타임 캐시 생성(CacheFirst) ·
 *          타이틀 → 마을 → 직업 3곳(농부·꽃집·화실) 미니게임 진입 · 이미지 로드(complete && naturalWidth>0) ·
 *          콘솔 오류 0 · 페이지 오류 0 · 실패한 에셋 요청(404) 0 · 오프라인 재진입.
 *
 * 실행:
 *   export PATH=/workspace/tools/node-v20.18.0-linux-x64/bin:$PATH
 *   LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/tmpx \
 *     node scripts/lazy-load-check.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'lazy-load');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4420);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
];

// dist/sw.js 프리캐시 목록 실측 — 기대값(항목 수·바이트)
function readPrecacheManifest() {
  const sw = fs.readFileSync(path.join(ROOT, 'dist/sw.js'), 'utf8');
  const start = sw.indexOf('precacheAndRoute([') + 'precacheAndRoute(['.length;
  const end = sw.indexOf(']', start);
  const re = /\{url:"([^"]+)",revision:(?:"([^"]+)"|null)\}/g;
  const urls = [];
  let m;
  while ((m = re.exec(sw.slice(start, end)))) urls.push(m[1]);
  let bytes = 0;
  for (const u of urls) {
    try {
      bytes += fs.statSync(path.join(ROOT, 'dist', u)).size;
    } catch {
      /* ignore */
    }
  }
  return { urls, bytes };
}

const manifest = readPrecacheManifest();
console.log(`dist/sw.js 프리캐시: ${manifest.urls.length}개 / ${(manifest.bytes / 1048576).toFixed(2)} MiB`);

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
const summary = {};
let failedTotal = 0;

async function cacheSummary(page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const out = {};
    for (const n of names) {
      const c = await caches.open(n);
      const keys = await c.keys();
      out[n] = { count: keys.length, urls: keys.map((k) => new URL(k.url).pathname) };
    }
    return out;
  });
}

async function allImagesLoaded(page) {
  return page.evaluate(() => {
    const list = [...document.querySelectorAll('img')].map((im) => ({
      src: im.getAttribute('src') ?? '',
      complete: im.complete,
      w: im.naturalWidth,
    }));
    const assets = list.filter((i) => i.src.startsWith('/assets/'));
    return { assets, broken: assets.filter((i) => !(i.complete && i.w > 0)) };
  });
}

async function waitAssetImages(page, timeoutMs = 12000) {
  const t0 = Date.now();
  let last = { assets: [], broken: [{ src: '(not ready)' }] };
  while (Date.now() - t0 < timeoutMs) {
    last = await allImagesLoaded(page);
    if (last.assets.length === 0) {
      // 이미지 태그가 없는 화면(캔버스 전용) — 잠깐 더 기다려 지연 삽입을 놓치지 않는다
      await sleep(400);
      last = await allImagesLoaded(page);
      if (last.assets.length === 0) return last;
    }
    if (last.broken.length === 0) return last;
    await sleep(250);
  }
  return last;
}

async function runViewport(cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  const requestFailures = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    if (!cond) failedTotal++;
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  let curStage = 'boot';
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });
  page.on('requestfailed', (req) => {
    requestFailures.push(`${req.failure()?.errorText ?? 'failed'} ${req.url()}`);
  });
  const shot = async (name) => page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
  const click = async (testid) => {
    await page.locator(`[data-testid=${testid}]`).click({ timeout: 8000 });
    await sleep(160);
  };
  const dismissPopups = async () => {
    for (let i = 0; i < 10; i++) {
      const done = await page.evaluate(() => {
        for (const sel of ['[data-testid=growth-celebration-ok]', '[data-testid=event-celebration-ok]', '[data-testid=interior-event-later-btn]', '[data-testid=modal-close]']) {
          const b = document.querySelector(sel);
          if (b) {
            b.click();
            return true;
          }
        }
        return false;
      });
      if (!done) break;
      await sleep(200);
    }
  };

  try {
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 40000 });
    await sleep(400);
    ok('타이틀 표시', true);

    // 서비스워커 설치·프리캐시 완료 대기
    curStage = 'sw-install';
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 }).catch(() => {});
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // 프리캐시가 다 채워질 때까지 잠깐
    let caches = await cacheSummary(page);
    const precacheName = Object.keys(caches).find((n) => n.includes('precache'));
    for (let i = 0; i < 60 && precacheName && caches[precacheName].count < manifest.urls.length; i++) {
      await sleep(500);
      caches = await cacheSummary(page);
    }
    const pre = precacheName ? caches[precacheName] : { count: 0, urls: [] };
    ok('서비스워커가 페이지를 제어', await page.evaluate(() => !!navigator.serviceWorker.controller));
    ok('프리캐시 항목 수 = 빌드 매니페스트와 같음', pre.count === manifest.urls.length, `cache=${pre.count}, manifest=${manifest.urls.length}`);
    ok('프리캐시에 핵심 에셋(마을 배경·건물 외관·기본 크루) 포함', ['/assets/img/village-bg.jpg', '/assets/img/shop-farmer.png', '/assets/char-v032/char-bun-baker_chef.png', '/assets/furniture/oven.png'].every((u) => pre.urls.includes(u)));
    ok('프리캐시에 직업 미니게임 에셋(농부·꽃집·화실·무대·방) 없음', !pre.urls.some((u) => /\/assets\/(farmer2?|florist2?|artist2?|baker|vet|fashion)\/(?!animal-)|\/assets\/img\/stage-|\/assets\/room\/room-(?!shell)/.test(u)));

    // 타이틀 마스코트(핵심 조합)가 바로 그려졌는지
    curStage = 'title';
    const titleAvatar = await page.evaluate(() => {
      const im = document.querySelector('[data-testid=title-screen] img.avatar-img');
      return im ? { w: im.naturalWidth, complete: im.complete } : null;
    });
    ok('타이틀 마스코트 이미지 로드', !!titleAvatar && titleAvatar.complete && titleAvatar.w > 0, JSON.stringify(titleAvatar));
    await shot('01-title');

    // 마을 만들기
    curStage = 'create';
    await click('title-start-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await click('slot-1');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('지연로딩 마을');
    await click('to-resident-btn');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(300);
    // 주인공 만들기 화면: 기본 미리보기는 핵심 조합이라 바로 그려져야 한다
    const createAvatar = await page.evaluate(() => {
      const im = document.querySelector('[data-testid=create-resident-screen] .dress-avatar img.avatar-img');
      return im ? { w: im.naturalWidth, complete: im.complete } : null;
    });
    ok('주인공 만들기 기본 미리보기 로드(핵심 조합)', !!createAvatar && createAvatar.complete && createAvatar.w > 0, JSON.stringify(createAvatar));
    // 헤어 탭을 열면 다른 헤어 조합 8종을 지연 로딩해 썸네일이 채워진다
    await click('dress-tab-hair');
    const hairThumbStart = Date.now();
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll('[data-testid=dress-body-hair] .thumb-img img')];
      return imgs.length >= 8 && imgs.every((im) => im.complete && im.naturalWidth > 0);
    }, null, { timeout: 20000 }).catch(() => {});
    const hairThumbs = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('[data-testid=dress-body-hair] .thumb-img img')];
      return { n: imgs.length, ok: imgs.filter((im) => im.complete && im.naturalWidth > 0).length };
    });
    ok('헤어 탭: 다른 헤어 조합 썸네일 8종 지연 로딩 후 표시', hairThumbs.n >= 8 && hairThumbs.ok === hairThumbs.n, `${JSON.stringify(hairThumbs)}, ${Date.now() - hairThumbStart}ms`);
    caches = await cacheSummary(page);
    const charCacheName = Object.keys(caches).find((n) => n.startsWith('my-town-char-'));
    ok('꾸미기에서 쓴 인형 조합이 캐릭터 런타임 캐시에 저장', !!charCacheName && caches[charCacheName].count > 0, charCacheName ? `${charCacheName}: ${caches[charCacheName].count}` : 'no char cache');
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await click('enter-village-btn');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 20000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 15000 });
    await sleep(800);
    ok('마을 진입', true);
    await shot('02-village-empty');

    // 빈 광장에서 가게 3곳 세우기 (농부·꽃집·화실)
    curStage = 'build-shops';
    await page.evaluate(async () => {
      const s = window.__MY_TOWN__.getState();
      await s._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
      for (const [pid, job, name] of [['p5', 'farmer', '햇살 농장'], ['p2', 'florist', '꽃송이 꽃집'], ['p6', 'artist', '알록 화실']]) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        window.__MY_TOWN__.getState().openBuildShop(pid);
        window.__MY_TOWN__.getState().beginBuildShop(job, name);
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 260));
      }
    });
    await sleep(900);
    await dismissPopups();
    await sleep(900);
    await dismissPopups();
    await sleep(600);
    const villageBuildings = await page.evaluate(() => window.__MY_TOWN__.getData().buildings.map((b) => b.jobId));
    ok('가게 3곳(농부·꽃집·화실) 세움', ['farmer', 'florist', 'artist'].every((j) => villageBuildings.includes(j)), villageBuildings.join(','));
    await shot('03-village-shops');

    // 대표 가게(activeJobId) 프리페치로 생긴 런타임 캐시 — 마을에 들어오면 뒤에서 받아 둔다
    await sleep(1200);
    caches = await cacheSummary(page);
    const jobCacheName = Object.keys(caches).find((n) => n.startsWith('my-town-job-'));
    ok('직업 런타임 캐시(my-town-job-<빌드>) 생성', !!jobCacheName, jobCacheName ? `${jobCacheName}: ${caches[jobCacheName].count}` : 'no job cache');

    const jobs = [
      { id: 'farmer', testid: 'farmer-screen', marker: 'farmer2/source.png' },
      { id: 'florist', testid: 'florist-screen', marker: 'florist2/vase-tall.png' },
      { id: 'artist', testid: 'artist-screen', marker: 'artist2/kiln-closed.png' },
    ];
    for (const job of jobs) {
      curStage = `job-${job.id}`;
      const t0 = Date.now();
      await page.evaluate((j) => window.__MY_TOWN__.getState().openBaker('free', null, j), job.id);
      await page.waitForSelector(`[data-testid=${job.testid}]`, { timeout: 30000 });
      const openMs = Date.now() - t0;
      await sleep(700);
      await dismissPopups();
      await sleep(300);
      const imgs = await waitAssetImages(page);
      ok(`${job.id}: 미니게임 화면 진입(${openMs}ms) · 에셋 이미지 ${imgs.assets.length}개 모두 로드`, imgs.broken.length === 0, `assets=${imgs.assets.length}, broken=${imgs.broken.length}${imgs.broken.length ? ' ' + imgs.broken.slice(0, 3).map((b) => b.src).join(', ') : ''}`);
      // 무대 영역(캔버스 또는 DOM 무대)이 실제로 그려졌는지 — 화면이 비어 있지 않은지 확인
      const stageInfo = await page.evaluate((tid) => {
        const root = document.querySelector(`[data-testid=${tid}]`);
        if (!root) return { n: 0, w: 0, h: 0 };
        const els = [...root.querySelectorAll('.activity-stage, .baker-stage-wrap, canvas')];
        const box = els.find((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 40 && b.height > 30;
        });
        if (!box) return { n: els.length, w: 0, h: 0 };
        const b = box.getBoundingClientRect();
        return { n: els.length, w: Math.round(b.width), h: Math.round(b.height) };
      }, job.testid);
      ok(`${job.id}: 무대 영역 표시`, stageInfo.w > 40 && stageInfo.h > 30, JSON.stringify(stageInfo));
      await shot(`04-${job.id}`);
      caches = await cacheSummary(page);
      const jobCache = Object.keys(caches).find((n) => n.startsWith('my-town-job-')) ?? '';
      const hasMarker = jobCache ? caches[jobCache].urls.includes(`/assets/${job.marker}`) : false;
      ok(`${job.id}: 직업 에셋이 런타임 캐시에 저장(${job.marker})`, hasMarker, jobCache ? `${jobCache}: ${caches[jobCache].count}` : '');
      // 마을로 돌아가기
      await page.evaluate(() => {
        const s = window.__MY_TOWN__.getState();
        s.leaveBaker();
      });
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 }).catch(() => {});
      await sleep(400);
      await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
      await sleep(500);
      await dismissPopups();
    }

    // 가게 실내(방 배경 room-*.jpg 런타임) 한 곳 확인
    curStage = 'interior';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 20000 });
    await sleep(900);
    const interiorCanvas = await page.evaluate(() => [...document.querySelectorAll('canvas')].filter((c) => c.width > 100 && c.height > 60).length);
    ok('꽃집 실내 진입 · 방 배경 캔버스 존재', interiorCanvas > 0, `canvases=${interiorCanvas}`);
    await shot('05-florist-interior');
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });

    // 성장 목표 카드를 펼치면 레시피 미리보기(직업 폴더 런타임 에셋)가 로드되는지
    curStage = 'growth-goal';
    const goalBtn = page.locator('[data-testid=growth-goal]').first();
    if ((await goalBtn.count()) > 0 && (await goalBtn.getAttribute('data-collapsed')) === 'true') {
      await goalBtn.click({ timeout: 5000 }).catch(() => {});
      await sleep(600);
    }
    const recipeThumb = await page.evaluate(() => {
      const im = document.querySelector('[data-testid=growth-reward-recipe] img');
      return im ? { complete: im.complete, w: im.naturalWidth } : null;
    });
    ok('성장 목표 레시피 미리보기 이미지 로드', !!recipeThumb && recipeThumb.complete && recipeThumb.w > 0, JSON.stringify(recipeThumb));

    // 앨범 화면(작품 그림은 WorkImg 지연 로딩) — 오류 없이 열리는지
    curStage = 'album';
    await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
    await page.waitForSelector('[data-testid=album-screen]', { timeout: 15000 });
    await sleep(500);
    await shot('06-album');
    ok('앨범 화면 열림', true);
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await sleep(400);

    curStage = 'errors';
    ok('콘솔 오류 0', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
    ok('페이지 오류 0', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));
    ok('실패한 요청(404 등) 0', failedResponses.length === 0, failedResponses.slice(0, 5).join(' | '));

    // ── 오프라인 재진입 (1280×800 에서만) ─────────────────────────
    if (cfg.key === '1280x800') {
      curStage = 'offline';
      const offConsole = [];
      const offPageErrors = [];
      const offFailed = [];
      page.on('console', (m) => {
        if (m.type() === 'error') offConsole.push(m.text());
      });
      page.on('pageerror', (e) => offPageErrors.push(String(e)));
      page.on('response', (res) => {
        if (res.status() >= 400) offFailed.push(`${res.status()} ${res.url()}`);
      });
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'load', timeout: 30000 }).catch((e) => offFailed.push(`reload: ${e}`));
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 }).catch(() => {});
      const offlineTitle = (await page.locator('[data-testid=title-screen]').count()) > 0;
      ok('오프라인 새로고침: 타이틀 표시', offlineTitle);
      await page.waitForFunction(() => !!window.__MY_TOWN__, null, { timeout: 15000 }).catch(() => {});
      await page.evaluate(async () => {
        await window.__MY_TOWN__.getState().continueGame(1);
      });
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 20000 }).catch(() => {});
      const offlineVillage = (await page.locator('[data-testid=village-screen]').count()) > 0;
      ok('오프라인: 이어하기로 마을 진입', offlineVillage);
      await sleep(700);
      await dismissPopups();
      // 런타임 캐시에 있던 농부 미니게임을 오프라인에서 다시 연다
      await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'farmer'));
      await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 25000 }).catch(() => {});
      const offlineFarmer = (await page.locator('[data-testid=farmer-screen]').count()) > 0;
      ok('오프라인: 농부 미니게임 재진입', offlineFarmer);
      await sleep(600);
      const offImgs = await waitAssetImages(page);
      ok('오프라인: 미니게임 이미지 깨짐 0', offImgs.broken.length === 0, `assets=${offImgs.assets.length}, broken=${offImgs.broken.length}`);
      await shot('07-offline-farmer');
      ok('오프라인 콘솔 오류 0', offConsole.length === 0, offConsole.slice(0, 5).join(' | '));
      ok('오프라인 페이지 오류 0', offPageErrors.length === 0, offPageErrors.slice(0, 5).join(' | '));
      ok('오프라인 실패 요청 0', offFailed.length === 0, offFailed.slice(0, 5).join(' | '));
      await ctx.setOffline(false);
    }
  } catch (err) {
    ok(`스크립트 예외 [${curStage}]`, false, String(err));
  } finally {
    await ctx.close();
  }
  summary[cfg.key] = { checks, consoleErrors, pageErrors, failedResponses, requestFailures };
}

try {
  for (const cfg of VIEWPORTS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    await runViewport(cfg);
  }
} finally {
  await browser.close();
  server.kill();
}

fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ manifest: { entries: manifest.urls.length, bytes: manifest.bytes }, summary }, null, 2));
console.log(`\n실패한 검사: ${failedTotal}`);
process.exit(failedTotal > 0 ? 1 : 0);
