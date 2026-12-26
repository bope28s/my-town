/**
 * 라운드10-2차 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 844×390, 912×440, 1280×800
 *  - 저장: screenshots/round10-step2/<viewport>/*.png · summary-round10-step2.json
 *  - 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/round10_step2_shots.mjs [ONLY=667x320]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round10-step2');
const PORT = Number(process.env.PORT ?? 4393);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, mobile: true },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const JOBS = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer'];
const SHOP_NAMES = {
  baker: '달빛 빵집',
  florist: '꽃송이 꽃집',
  vet: '다정 동물병원',
  fashion: '별빛 부티크',
  artist: '알록 화실',
  farmer: '햇살 농장',
  composer: '별빛 음악실',
};
const SHOP_PLOTS = { baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4', artist: 'p6', farmer: 'a5', composer: 'p7' };

async function waitForServer(url, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(180);
  }
  return false;
}

const server = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
if (!(await waitForServer(URL))) {
  console.error('preview server did not start');
  process.exit(1);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const summary = {};
try {
  const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'summary-round10-step2.json'), 'utf8'));
  Object.assign(summary, prev);
} catch {
  /* 이전 요약 없음 */
}

function overlaps(a, b, gap = 0) {
  return !(a.right <= b.left - gap || a.left >= b.right + gap || a.bottom <= b.top - gap || a.top >= b.bottom + gap);
}

async function runViewport(cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  let curStage = 'boot';
  const consoleErrors = [];
  const pageErrors = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));
  const shot = async (p, name) => {
    await p.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
  };
  const canvasClientRect = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { left: b.left, top: b.top, width: b.width, height: b.height, right: b.right, bottom: b.bottom };
    }, sel);
  /** 논리 좌표(FW×FH) → 화면 좌표 */
  const logicalToClient = (sel, fw, fh, lx, ly) =>
    page.evaluate(
      (a) => {
        const el = document.querySelector(a.sel);
        const b = el.getBoundingClientRect();
        return { x: b.left + (a.lx / a.fw) * b.width, y: b.top + (a.ly / a.fh) * b.height };
      },
      { sel, fw, fh, lx, ly },
    );
  const overflowCheck = () =>
    page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: innerWidth,
      sh: document.documentElement.scrollHeight,
      ih: innerHeight,
    }));
  const drag = async (pts, steps = 6) => {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      await page.mouse.move(pts[i].x, pts[i].y, { steps });
    }
    await page.mouse.up();
    await sleep(60);
  };

  try {
    // ── 1) 타이틀 → 빈 마을 → 꾸미기 화면(남자아이 헤어·복장 + 부위별 소품) ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(300);
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(150);
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(150);
    await page.locator('[data-testid=village-name-input]').fill('라운드10-2 마을').catch(() => {});
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);

    curStage = 'dress-room';
    await page.click('[data-testid=dress-tab-hair]');
    await sleep(200);
    const hairCount = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=hair-]')].filter((e) => e.tagName === 'BUTTON').length);
    await page.click('[data-testid=hair-buzz]');
    await sleep(120);
    await shot(page, '01a-dress-hair-8');
    await page.click('[data-testid=dress-tab-outfit]');
    await sleep(200);
    const outfitCount = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=outfit-]')].filter((e) => e.tagName === 'BUTTON').length);
    await page.click('[data-testid=outfit-shirt]');
    await sleep(120);
    await shot(page, '01b-dress-outfit-10');
    ok('헤어 8종 · 복장 10종이 꾸미기 화면에 모두 나온다 (남자아이 헤어·복장 선택)', hairCount === 8 && outfitCount === 10, `hair=${hairCount} outfit=${outfitCount}`);

    await page.click('[data-testid=dress-tab-accessory]');
    await sleep(220);
    const slotIds = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=accessory-slot-]')].map((e) => e.getAttribute('data-testid')));
    ok('소품 탭: 부위별 4칸(머리·얼굴·목·가방) 섹션이 있다', slotIds.length === 4 && slotIds.includes('accessory-slot-head') && slotIds.includes('accessory-slot-face') && slotIds.includes('accessory-slot-neck') && slotIds.includes('accessory-slot-bag'), JSON.stringify(slotIds));
    await page.click('[data-testid=accessory-head-beret]');
    await page.click('[data-testid=accessory-face-glasses]');
    await page.click('[data-testid=accessory-neck-stethoscope]');
    await page.click('[data-testid=accessory-bag-bag]');
    await sleep(250);
    const worn = await page.evaluate(() => {
      const o = {};
      for (const id of ['head', 'face', 'neck', 'bag']) o[id] = document.querySelector(`[data-testid=accessory-slot-${id}]`)?.getAttribute('data-worn');
      return o;
    });
    ok('부위마다 1개씩 동시에 4개까지 입는다 (베레모+안경+청진기+가방)', worn.head === 'beret' && worn.face === 'glasses' && worn.neck === 'stethoscope' && worn.bag === 'bag', JSON.stringify(worn));
    await shot(page, '01c-dress-accessory-4slots');
    // 같은 부위에서 다른 소품으로 바꾸면 기존 것은 벗겨지고, 다시 누르면 벗는다
    await page.click('[data-testid=accessory-head-straw_hat]');
    await sleep(150);
    const worn2 = await page.evaluate(() => ({
      head: document.querySelector('[data-testid=accessory-slot-head]')?.getAttribute('data-worn'),
      face: document.querySelector('[data-testid=accessory-slot-face]')?.getAttribute('data-worn'),
    }));
    await page.click('[data-testid=accessory-head-straw_hat]');
    await sleep(120);
    const worn3 = await page.evaluate(() => document.querySelector('[data-testid=accessory-slot-head]')?.getAttribute('data-worn'));
    ok('같은 부위에서 다른 소품을 누르면 바꿔 입고(머리=밀짚모자), 다시 누르면 벗는다 — 다른 부위(안경)는 그대로', worn2.head === 'straw_hat' && worn2.face === 'glasses' && worn3 === 'none', JSON.stringify({ worn2, worn3 }));
    await page.click('[data-testid=accessory-head-beret]');
    await sleep(150);
    const ovDress = await overflowCheck();
    const enterBtn = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=enter-village-btn]')?.getBoundingClientRect();
      return b ? { top: b.top, bottom: b.bottom, left: b.left, right: b.right, vw: innerWidth, vh: innerHeight } : null;
    });
    ok('꾸미기 화면: 가로 넘침·버튼 잘림 없음 (입력 완료 버튼이 화면 안에 보인다)', ovDress.sw <= ovDress.iw + 1 && !!enterBtn && enterBtn.bottom <= enterBtn.vh + 1 && enterBtn.top >= -1 && enterBtn.right <= enterBtn.vw + 1, JSON.stringify({ sw: ovDress.sw, iw: ovDress.iw, enterBtn: enterBtn && { t: Math.round(enterBtn.top), b: Math.round(enterBtn.bottom) } }));

    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
    for (let i = 0; i < 3; i++) if (await page.isVisible('[data-testid=growth-celebration-ok]').catch(() => false)) { await page.click('[data-testid=growth-celebration-ok]'); await sleep(200); }

    // ── 2) 7개 가게 짓기 + 전담 크루 외형 확인 ──
    curStage = 'build-shops';
    await page.evaluate(async (args) => {
      const g = window.__MY_TOWN__.getState();
      await g._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
      for (const [pid, job, name] of args.list) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        window.__MY_TOWN__.getState().openBuildShop(pid);
        window.__MY_TOWN__.getState().beginBuildShop(job, name);
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 120));
      }
      for (let i = 0; i < 5; i++) {
        const okb = document.querySelector('[data-testid=growth-celebration-ok]');
        if (okb) { okb.click(); await new Promise((r) => setTimeout(r, 120)); } else break;
      }
    }, { list: JOBS.map((j) => [j === 'farmer' ? 'p5' : SHOP_PLOTS[j], j, SHOP_NAMES[j]]) });
    await sleep(900);
    const crew = await page.evaluate((jobs) => {
      const d = window.__MY_TOWN__.getData();
      return jobs.map((j) => {
        const c = d.residents.find((r) => r.jobId === j && !r.isGuide);
        if (!c) return { job: j, missing: true };
        return { job: j, name: c.name, hair: c.appearance.hairStyle, hairColor: c.appearance.hairColor, outfit: c.appearance.outfitStyle, outfitColor: c.appearance.outfitColor, accessories: c.appearance.accessories ?? null, accessory: c.appearance.accessory };
      });
    }, JOBS);
    const crewOk =
      crew.length === 7 &&
      crew.every((c) => !c.missing) &&
      new Set(crew.map((c) => c.hair)).size === 7 &&
      new Set(crew.map((c) => c.outfit)).size === 7 &&
      new Set(crew.map((c) => c.outfitColor)).size === 7 &&
      new Set(crew.map((c) => JSON.stringify(c.accessories))).size === 7;
    ok('7개 가게 전담 크루의 헤어·복장·색감·소품 조합이 모두 다르다', crewOk, JSON.stringify(crew.map((c) => `${c.job}:${c.name}/${c.hair}/${c.outfit}/${c.outfitColor}/${JSON.stringify(c.accessories)}`)));
    curStage = 'crew-interiors';
    for (const job of JOBS) {
      await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await sleep(1150);
      await shot(page, `02-crew-${job}`);
      const ov = await overflowCheck();
      ok(`${job} 실내(전담 크루 외형) 가로 넘침 없음`, ov.sw <= ov.iw + 1, JSON.stringify({ sw: ov.sw, iw: ov.iw }));
      await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
      await sleep(420);
    }

    // ── 3) 화실 — 나무 조각 ──
    curStage = 'artist-wood';
    await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'artist'); });
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 8000 });
    await sleep(700);
    const mediumChips = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=artist-medium-]')].map((e) => e.getAttribute('data-testid')));
    ok('화실 1단계: 매체 3종(그림·나무 조각·물레 도자기) 버튼이 있다', mediumChips.length === 3 && mediumChips.includes('artist-medium-wood') && mediumChips.includes('artist-medium-pottery'), JSON.stringify(mediumChips));
    await page.click('[data-testid=artist-medium-wood]');
    await sleep(250);
    await page.click('[data-testid=artist-wood-shape-fish]');
    await page.click('[data-testid=artist-wood-tone-walnut]');
    await sleep(250);
    await shot(page, '03-artist-wood-step1');
    await page.click('[data-testid=artist-step-next]');
    await sleep(350);
    const wStart = await page.evaluate(() => window.__MT_ARTIST__.getState());
    ok('나무 조각 2단계: 정사각 나무판 무대·조각칼 2종, 시작 진행도 0%', wStart.step === 2 && wStart.medium === 'wood' && wStart.wood.shape === 'fish' && wStart.wood.wood === 'walnut' && wStart.wood.progress === 0, JSON.stringify({ step: wStart.step, medium: wStart.medium, wood: wStart.wood }));
    await shot(page, '04-artist-wood-step2-start');
    // 실제 포인터로 물고기 모양 안을 가로줄로 끍는다
    const wRect = await canvasClientRect('[data-testid=artist-canvas]');
    for (let row = 0; row < 14; row++) {
      const y = wRect.top + wRect.height * (0.22 + row * 0.045);
      await drag([
        { x: wRect.left + wRect.width * 0.16, y },
        { x: wRect.left + wRect.width * 0.84, y },
      ], 5);
    }
    await sleep(450);
    const wAfter = await page.evaluate(() => window.__MT_ARTIST__.getState());
    ok('나무 조각: 조각칼로 나무판을 끌면 진행도가 오르고 55% 를 넘으면 모양이 드러난다', wAfter.wood.carveMarks > 0 && wAfter.wood.progress >= 0.55, JSON.stringify({ marks: wAfter.wood.carveMarks, progress: +wAfter.wood.progress.toFixed(3), summary: await page.evaluate(() => document.querySelector('[data-testid=artist-summary]')?.textContent) }));
    await shot(page, '05-artist-wood-carving');
    await page.click('[data-testid=artist-step-next-2]');
    await sleep(350);
    await page.click('[data-testid=artist-frame-gold]');
    await page.click('[data-testid=artist-seal-star]');
    await sleep(250);
    await shot(page, '06-artist-wood-step3');
    await page.click('[data-testid=artist-complete-btn]');
    await page.waitForSelector('[data-testid=save-work-btn]', { timeout: 6000 });
    await sleep(500);
    await shot(page, '07-artist-wood-save-modal');
    const worksBefore = await page.evaluate(() => window.__MY_TOWN__.getData().works.length);
    await page.click('[data-testid=save-work-btn]');
    await sleep(1100);
    await shot(page, '08-artist-wood-result');
    const woodWork = await page.evaluate(() => {
      const d = window.__MY_TOWN__.getData();
      const w = [...d.works].reverse().find((x) => x.jobId === 'artist');
      return w ? { title: w.title, medium: w.payload?.medium, shape: w.payload?.wood?.shape, wood: w.payload?.wood?.wood, carve: w.payload?.wood?.carve?.length ?? 0, frame: w.payload?.frame, seal: w.payload?.seal } : null;
    });
    ok('나무 조각 저장: 새 작품이 wood 매체·물고기 모양·끍은 자국·액자·도장과 함께 앨범에 저장된다', !!woodWork && woodWork.medium === 'wood' && woodWork.shape === 'fish' && woodWork.carve > 0 && woodWork.frame === 'gold' && woodWork.seal === 'star', JSON.stringify({ worksBefore, woodWork }));
    await page.click('[data-testid=result-again-btn]').catch(() => {});
    await sleep(500);
    if (!(await page.isVisible('[data-testid=artist-screen]').catch(() => false))) {
      await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'artist'); });
      await sleep(600);
    }

    // ── 4) 화실 — 물레 도자기 ──
    curStage = 'artist-pottery';
    await page.click('[data-testid=artist-medium-pottery]');
    await sleep(250);
    await page.click('[data-testid=artist-pottery-form-vase]');
    await page.click('[data-testid=artist-clay-rosy]');
    await sleep(250);
    await shot(page, '09-artist-pottery-step1');
    await page.click('[data-testid=artist-step-next]');
    await sleep(350);
    await shot(page, '10a-artist-pottery-step2-start');
    const pRect = await canvasClientRect('[data-testid=artist-canvas]');
    const pStart = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery);
    // 무대 가운데를 잡고 위·오른쪽으로 끌어 높이와 배를 키운다
    await drag([
      { x: pRect.left + pRect.width * 0.5, y: pRect.top + pRect.height * 0.55 },
      { x: pRect.left + pRect.width * 0.68, y: pRect.top + pRect.height * 0.3 },
    ], 8);
    await sleep(350);
    const pAfter = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery);
    ok('물레 도자기: 무대를 위로 끌면 높이, 오른쪽으로 끌면 배가 커진다', pAfter.height > pStart.height + 0.1 && pAfter.belly > pStart.belly + 0.1 && pAfter.form === 'vase' && pAfter.clay === 'rosy', JSON.stringify({ before: pStart, after: pAfter }));
    await page.click('[data-testid=artist-rim-wide]');
    await sleep(200);
    const pRim = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery.rim);
    ok('물레 도자기: 입 벌리기 버튼(넓은 입)으로 아가리가 넓어진다', pRim > 0.8, String(pRim));
    await shot(page, '10b-artist-pottery-step2-shaped');
    await page.click('[data-testid=artist-step-next-2]');
    await sleep(350);
    await page.click('[data-testid=artist-glaze-sky]');
    await page.click('[data-testid=artist-pottery-pattern-star]');
    await page.click('[data-testid=artist-seal-heart]');
    await sleep(250);
    await shot(page, '11-artist-pottery-step3');
    await page.click('[data-testid=artist-complete-btn]');
    await page.waitForSelector('[data-testid=save-work-btn]', { timeout: 6000 });
    await sleep(400);
    await page.click('[data-testid=save-work-btn]');
    await sleep(1100);
    await shot(page, '12-artist-pottery-result');
    const potWork = await page.evaluate(() => {
      const d = window.__MY_TOWN__.getData();
      const w = [...d.works].reverse().find((x) => x.jobId === 'artist');
      return w ? { title: w.title, medium: w.payload?.medium, pot: w.payload?.pottery } : null;
    });
    ok('물레 도자기 저장: vase 모양·높이/배/입·하늘 유약·별 문양·하트 도장이 앨범에 저장된다', !!potWork && potWork.medium === 'pottery' && potWork.pot?.form === 'vase' && potWork.pot?.glaze === 'sky' && potWork.pot?.pattern === 'star' && potWork.pot?.rim > 0.8, JSON.stringify(potWork));
    await page.click('[data-testid=result-again-btn]').catch(() => {});
    await sleep(400);
    await page.evaluate(() => { if (window.__MY_TOWN__.getState().screen !== 'village') window.__MY_TOWN__.getState().leaveBaker(); }).catch(() => {});
    await sleep(500);

    // ── 5) 작곡가 — 바이올린 · 화음 · 앨범 표지 ──
    curStage = 'composer';
    await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'composer'); });
    await page.waitForSelector('[data-testid=composer-screen]', { timeout: 8000 });
    await sleep(700);
    const instIds = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=composer-instrument-]')].filter((e) => e.tagName === 'BUTTON' && !(e.getAttribute('data-testid') ?? '').includes('-row')).map((e) => e.getAttribute('data-testid')));
    ok('작곡 1단계: 악기 5종(바이올린 포함) 버튼이 있다', instIds.length === 5 && instIds.includes('composer-instrument-violin'), JSON.stringify(instIds));
    await page.click('[data-testid=composer-instrument-violin]');
    await page.click('[data-testid=composer-mood-sparkly]');
    await sleep(300);
    await shot(page, '13-composer-violin-step1');
    await page.click('[data-testid=composer-step-next]');
    await sleep(400);
    // 셀 좌표로 톡톡 — 2번 박자에 두 음(4, 7)을 겹쳐 화음!
    const tapCell = async (beat, pitch) => {
      const c = await page.evaluate(([b, p]) => window.__MT_COMPOSER__.cellRect(b, p), [beat, pitch]);
      const pt = await logicalToClient('[data-testid=composer-canvas]', 1000, 560, c.x + c.w / 2, c.y + c.h / 2);
      await page.mouse.click(pt.x, pt.y);
      await sleep(160);
    };
    await tapCell(0, 0);
    await tapCell(1, 2);
    await tapCell(2, 4);
    await tapCell(2, 7);
    await tapCell(3, 4);
    await tapCell(4, 2);
    await sleep(400);
    const cState = await page.evaluate(() => window.__MT_COMPOSER__.getState());
    const chordNotes = cState.notes.filter((n) => n.beat === 2).map((n) => n.pitch);
    ok('작곡 2단계: 같은 세로줄(2번 박자)에 음표를 2개 이상 골라 화음을 만든다', cState.noteCount === 6 && chordNotes.includes(4) && chordNotes.includes(7) && cState.chords.length === 1 && cState.chords[0] === 2, JSON.stringify({ count: cState.noteCount, chordNotes, chords: cState.chords, instrument: cState.instrument }));
    await shot(page, '14-composer-chords-step2');
    // 내 곡 들어보기 — 바이올린으로 화음까지 재생
    await page.click('[data-testid=composer-play-btn]');
    await sleep(500);
    const playState = await page.evaluate(() => window.__MT_COMPOSER__.getState());
    ok('연주하기: 바이올린 음색으로 6개 음(화음 포함)이 한 번에 재생된다', playState.playing === true && playState.melody.lastInstrument === 'violin' && playState.melody.lastNotes === 6, JSON.stringify({ playing: playState.playing, melody: playState.melody }));
    await sleep(1200);
    await page.click('[data-testid=composer-step-next-2]');
    await sleep(450);
    const covers = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=composer-cover-]')].filter((e) => e.tagName === 'BUTTON' && !(e.getAttribute('data-testid') ?? '').includes('-row')).map((e) => e.getAttribute('data-testid')));
    ok('작곡 3단계: 표지 5종(해님 정원·무지개 포함) 버튼이 있다', covers.length === 5 && covers.includes('composer-cover-garden') && covers.includes('composer-cover-rainbow'), JSON.stringify(covers));
    await page.click('[data-testid=composer-cover-garden]');
    await page.click('[data-testid=composer-sticker-cloud]');
    await sleep(250);
    // 미리보기 표지를 눌러 스티커 자리 옮기기 (표지 박스: 논리 694,74 크기 244)
    const sp = await logicalToClient('[data-testid=composer-canvas]', 1000, 560, 694 + 244 * 0.34, 74 + 244 * 0.44);
    await page.mouse.click(sp.x, sp.y);
    await sleep(350);
    await page.click('[data-testid=composer-seal-star]');
    await sleep(250);
    const cState3 = await page.evaluate(() => window.__MT_COMPOSER__.getState());
    ok('앨범 표지 꾸미기: 해님 정원 표지 + 구름 스티커를 표지 위 원하는 자리에 붙인다 (stickerPos)', cState3.cover === 'garden' && cState3.sticker === 'cloud' && !!cState3.stickerPos && Math.abs(cState3.stickerPos.x - 0.34) < 0.04 && Math.abs(cState3.stickerPos.y - 0.44) < 0.04 && cState3.seal === 'star', JSON.stringify({ cover: cState3.cover, sticker: cState3.sticker, stickerPos: cState3.stickerPos, seal: cState3.seal }));
    await shot(page, '15-composer-cover-step3');
    await page.click('[data-testid=composer-complete-btn]');
    await page.waitForSelector('[data-testid=save-work-btn]', { timeout: 6000 });
    await sleep(400);
    await page.click('[data-testid=save-work-btn]');
    await sleep(1100);
    await shot(page, '16-composer-result');
    const compWork = await page.evaluate(() => {
      const d = window.__MY_TOWN__.getData();
      const w = [...d.works].reverse().find((x) => x.jobId === 'composer');
      return w ? { title: w.title, instrument: w.payload?.instrument, notes: w.payload?.notes?.length, chord: w.payload?.notes?.filter((n) => n.beat === 2).map((n) => n.pitch), cover: w.payload?.cover, sticker: w.payload?.sticker, stickerPos: w.payload?.stickerPos, seal: w.payload?.seal } : null;
    });
    ok('작곡 저장: 바이올린·화음(2번 박자 2음)·해님 정원 표지·구름 스티커 자리·도장이 앨범에 저장된다', !!compWork && compWork.instrument === 'violin' && compWork.notes === 6 && compWork.chord?.length === 2 && compWork.cover === 'garden' && compWork.sticker === 'cloud' && !!compWork.stickerPos && compWork.seal === 'star', JSON.stringify(compWork));
    await page.click('[data-testid=result-again-btn]').catch(() => {});
    await sleep(400);
    await page.evaluate(() => { if (window.__MY_TOWN__.getState().screen !== 'village') window.__MY_TOWN__.getState().leaveBaker(); }).catch(() => {});
    await sleep(500);

    // ── 6) 농부 — 수확·바구니 실게임 화면 (작물이 바구니 아가리 안으로 클리핑) ──
    curStage = 'farmer-harvest';
    await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'farmer'); });
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 8000 });
    await sleep(700);
    await page.click('[data-testid=farmer-quick-btn]');
    await sleep(450);
    // 빠른 완성 뒤 모달이 열리면 닫고(자유 창작 → 확인 모달) 3단계 탭으로 이동
    const modalOpen = await page.isVisible('[data-testid=save-work-btn]').catch(() => false);
    if (modalOpen) {
      await page.click('[data-testid=result-edit-close-btn]').catch(() => {});
      await sleep(300);
    }
    await page.click('[data-testid=farmer-step-tab-3]').catch(() => {});
    await sleep(600);
    const fState = await page.evaluate(() => window.__MT_FARMER__?.getState?.() ?? null);
    ok('농부 3단계(수확·바구니)에서 수확한 작물이 바구니에 담긴 실제 게임 화면이 열린다', !!fState && fState.step === 3 && (fState.harvested?.length ?? 0) > 0, JSON.stringify(fState && { step: fState.step, harvested: fState.harvested, basket: fState.basket, plants: fState.plants?.filter((p) => p.crop) }));
    await shot(page, '17-farmer-harvest-basket');
    const fRect = await canvasClientRect('[data-testid=farmer-canvas]');
    if (fRect) {
      // 바구니 아가리 클리핑을 가까이서 확인할 수 있는 확대 컷 (캔버스 오른쪽 바구니 미리보기 영역)
      const clip = {
        x: Math.max(0, fRect.left + fRect.width * 0.66),
        y: Math.max(0, fRect.top + fRect.height * 0.12),
        width: Math.min(fRect.width * 0.34, cfg.viewport.width - Math.max(0, fRect.left + fRect.width * 0.66)),
        height: Math.min(fRect.height * 0.7, cfg.viewport.height - Math.max(0, fRect.top + fRect.height * 0.12)),
      };
      if (clip.width > 20 && clip.height > 20) await page.screenshot({ path: path.join(dir, '17b-farmer-basket-closeup.png'), clip }).catch(() => {});
    }
    ok('농부 무대 캔버스가 화면 안에 잘리지 않고 보인다', !!fRect && fRect.left >= -1 && fRect.top >= -1 && fRect.right <= cfg.viewport.width + 1 && fRect.bottom <= cfg.viewport.height + 1, JSON.stringify(fRect && { l: Math.round(fRect.left), t: Math.round(fRect.top), r: Math.round(fRect.right), b: Math.round(fRect.bottom) }));
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(400);

    // ── 7) 최종: 콘솔·페이지 오류 없음 ──
    ok('콘솔·페이지 오류 없음', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 3), pageErrors: pageErrors.slice(0, 3) }));
  } catch (err) {
    ok(`스크립트 실행 오류(${curStage})`, false, String(err && err.message ? err.message : err).slice(0, 300));
    await shot(page, `error-${curStage}`).catch(() => {});
  }
  summary[cfg.key] = checks;
  await ctx.close();
  return checks;
}

for (const cfg of CONFIGS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
await browser.close();
try { server.kill(); } catch { /* noop */ }

let total = 0;
let failed = 0;
for (const [k, list] of Object.entries(summary)) {
  total += list.length;
  failed += list.filter((c) => !c.ok).length;
  console.log(`${k}: ${list.filter((c) => c.ok).length}/${list.length}`);
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'summary-round10-step2.json'), JSON.stringify(summary, null, 1));
console.log(`\nTOTAL ${total - failed}/${total} passed`);
process.exit(failed > 0 ? 2 : 0);
