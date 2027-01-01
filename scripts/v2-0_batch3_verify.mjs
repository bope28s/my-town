/**
 * v2.0 화면 정리 배치3 — 실화면 검증 + 스크린샷 (Playwright)
 *  대상: 별지기(.stargazer-v2) · 교사(.teacher-v2) · 호텔리어(.hotelier-v2) + 10개 직업 결과창 회귀 스모크
 *
 * 산출물: screenshots/v2-batch3/<해상도>/*.png
 *  01-interior-<job> · 03-hotelier-1 · 03b-hotelier-order · 04-hotelier-1-light · 05-hotelier-2 · 05b-hotelier-2-work ·
 *  06-hotelier-2-prop · 07-hotelier-3 · 07b-hotelier-result · 08-hotelier-36-work ·
 *  10-stargazer-1 · 10b-stargazer-order · 11-stargazer-1-tone · 12-stargazer-1-focused · 13-stargazer-2 · 14-stargazer-2-done ·
 *  15-stargazer-3 · 15b-stargazer-3-bead · 15c-stargazer-3-charm · 16-stargazer-result ·
 *  20-teacher-1 · 20b-teacher-order · 21-teacher-1-event · 22-teacher-2 · 22b-teacher-2-sticker · 23-teacher-2-bubble ·
 *  24-teacher-2-decorated · 25-teacher-3 · 25b-teacher-3-cover · 26-teacher-result ·
 *  40-more-<job> · 50-result-<10 jobs>
 *
 * 실행(빌드 후):
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *     RES=844x390 node scripts/v2-0_batch3_verify.mjs
 *   RES 미지정 시 667x320 · 844x390 · 1280x800 전부
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-batch3');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4497);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL_RES = [[667, 320], [844, 390], [1280, 800]];
const RES_FILTER = process.env.RES ? process.env.RES.split(',').map((s) => s.split('x').map(Number)) : null;
const RESLIST = RES_FILTER ?? ALL_RES;

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const buildInfo = { version: pkg.version };

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 120; i++) {
  try { const r = await fetch(URL); if (r.ok) break; } catch {}
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });

const results = [];
const errorsByStage = {};
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openCtx(width, height) {
  const isMobile = width <= 900;
  // 큰 데스크톱은 1배율(2560px 캡처는 인코딩이 느려 셸 제한에 걸린다) — 작은 화면은 2배율 그대로
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: isMobile ? 2 : 1, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let stage = 'boot';
  const setStage = (s) => { stage = s; };
  page.on('console', (m) => { if (m.type() === 'error') (errorsByStage[stage] ??= []).push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => (errorsByStage[stage] ??= []).push(`pageerror: ${String(e).slice(0, 240)}`));
  return { ctx, page, setStage };
}

let OUT = OUT_ROOT;
let W = 0, H = 0;
const shot = async (page, name) => { await page.evaluate(() => window.__MY_TOWN__?.getState?.().clearToast?.()); await sleep(140); await page.screenshot({ path: path.join(OUT, name) }); };
const tag = () => `${W}×${H}`;

/** 화면의 주요 버튼(상단 바 · 트레이 · 상단 칩)을 전부 재어 44×44 이상인지 */
const scanButtons = (page, rootSel) => page.evaluate((sel) => {
  const root = document.querySelector(sel);
  if (!root) return { error: 'no v2 root' };
  const sels = Array.from(root.querySelectorAll('header button, .v2-tray button, .v2-top-chips button'));
  const small = [];
  const clipped = [];
  const offscreen = [];
  const Wd = window.innerWidth, Hd = window.innerHeight;
  for (const el of sels) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) continue;
    const label = (el.getAttribute('data-testid') || el.className || el.tagName) + ` "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 16)}"`;
    if (b.width < 43.5 || b.height < 43.5) small.push(`${label} ${Math.round(b.width)}×${Math.round(b.height)}`);
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${label} scroll ${el.scrollWidth}×${el.scrollHeight} > client ${el.clientWidth}×${el.clientHeight}`);
    let inScroller = false;
    for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      if ((pcs.overflowX === 'auto' || pcs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) { inScroller = true; break; }
      if ((pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1) { inScroller = true; break; }
    }
    if (!inScroller && (b.left < -1 || b.right > Wd + 1 || b.top < -1 || b.bottom > Hd + 1)) offscreen.push(`${label} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}]`);
  }
  // 칩 안의 이름 조각도 잘리지 않았는지
  for (const el of root.querySelectorAll('.v2-pick-name, .v2-pick-sub, .v2-tray-tab, .v2-block-hint, .v2-order-chip, .v2-tray-note, .v2-tray-readout, .v2-tray-label, .v2-stage-chip, .v2-speech, .v2-block-pill')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue;
    if (el.scrollWidth > el.clientWidth + 1) clipped.push(`text "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20)}" ${el.scrollWidth}>${el.clientWidth}`);
  }
  const txt = root.innerText || '';
  const emoji = (txt.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu) || []);
  const removed = ['나의 상상', '무엇이든', '자유 창작', '아직 텅 빈'].filter((w) => txt.includes(w));
  return { n: sels.length, small, clipped, offscreen, emoji: [...new Set(emoji)], removed };
}, rootSel);
const scanOk = (s) => !s.error && s.small.length === 0 && s.clipped.length === 0 && s.offscreen.length === 0 && s.emoji.length === 0 && s.removed.length === 0;
const scanDetail = (s) => JSON.stringify({ n: s.n, small: s.small, clipped: s.clipped, off: s.offscreen, emoji: s.emoji, removed: s.removed });

const ALL_SHOPS = [
  ['p1', 'baker', '단짝 빵집'], ['p2', 'florist', '봄봄 꽃집'], ['p3', 'vet', '토리 동물병원'], ['p4', 'fashion', '꿈꾸는 부티크'],
  ['p6', 'artist', '알록 화실'], ['p5', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실'], ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'], ['p8', 'hotelier', '구름 호텔'],
];
const SHOP_NAME = { stargazer: '별빛 천문대', teacher: '무지개 학교', hotelier: '구름 호텔' };
async function createVillage(page) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(200);
  await page.locator('[data-testid=village-name-input]').fill('초록 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(200);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(900);
}
async function buildShops(page, jobs) {
  return page.evaluate(async (list) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 12000 } });
    for (const [plotId, jobId, shopName] of list) {
      const s = window.__MY_TOWN__.getState();
      s.dismissGrowthCelebration();
      s.openBuildShop(plotId);
      await new Promise((r) => setTimeout(r, 40));
      const okk = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
      if (!okk) return { ok: false, at: jobId };
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      await new Promise((r) => setTimeout(r, 40));
    }
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await window.__MY_TOWN__.getState()._saveNow(null);
    return { ok: true, buildings: window.__MY_TOWN__.getState().data.buildings.length };
  }, jobs);
}
const goVillage = async (page) => {
  await page.evaluate(() => { const s = window.__MY_TOWN__.getState(); s.clearToast?.(); s.goVillage(); });
  await sleep(900);
};
const leave = async (page) => {
  await page.evaluate(() => { const s = window.__MY_TOWN__.getState(); s.clearToast?.(); s.leaveBaker(); });
  await sleep(800);
  await goVillage(page);
};
const openJob = async (page, mode, job) => {
  await page.evaluate(([j, m]) => window.__MY_TOWN__.getState().openBaker(m, null, j), [job, mode]);
  await page.waitForSelector(`[data-testid=${job}-screen]`, { timeout: 20000 });
  await sleep(1700);
};
const q = (page, fn, arg) => page.evaluate(fn, arg);

async function runRes(Wd, Hd) {
  W = Wd; H = Hd;
  OUT = path.join(OUT_ROOT, `${Wd}x${Hd}`);
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`\n══════ ${Wd}×${Hd} ══════`);
  const T0 = Date.now();
  const mark = (t) => console.log(`  ⏱ ${((Date.now() - T0) / 1000).toFixed(1)}s ${t}`);
  const { ctx, page, setStage } = await openCtx(Wd, Hd);
  const compact = Wd <= 900 && Hd <= 480;

  setStage('boot');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  const built = await buildShops(page, ALL_SHOPS);
  check(`${tag()} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  mark('마을 준비');
  await goVillage(page);

  // 타이틀 버전 표기 v2.0 · <hash>
  await page.evaluate(() => window.__MY_TOWN__.getState().backToTitle?.());
  await sleep(900);
  const buildTxt = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${tag()} 타이틀 버전 두 자리 규칙 v2.0 · <shortHash>`, /^v2\.0 · [0-9a-f]{7}$/.test(buildTxt), buildTxt);
  await page.locator('[data-testid=title-continue-btn]').click().catch(() => {});
  await sleep(400);
  await page.locator('[data-testid=slot-1]').click().catch(() => {});
  await sleep(1200);
  if (!(await page.locator('[data-testid=village-screen]').count())) {
    await page.evaluate(() => window.__MY_TOWN__.getState().enterVillage?.());
    await sleep(900);
  }
  await goVillage(page);

  // ── 1) 실내 3곳 (사용자 가게 이름 확인) ──
  for (const job of ['stargazer', 'teacher', 'hotelier']) {
    setStage(`interior-${job}`);
    await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
    await sleep(1600);
    await shot(page, `01-interior-${job}.png`);
    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      return {
        mode: q('[data-testid=interior-screen]')?.getAttribute('data-mode'),
        name: q('[data-testid=shop-name-label]')?.textContent?.trim() ?? '',
        make: q('[data-testid=make-free-btn]')?.innerText?.trim() ?? '',
        order: q('[data-testid=bake-start-btn]')?.innerText?.trim() ?? '',
      };
    });
    check(`${tag()} ${job} 실내 — 사용자 가게 이름 '${SHOP_NAME[job]}'`, info.mode === 'play' && info.name === SHOP_NAME[job], JSON.stringify(info));
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await sleep(1000);
  }
  await goVillage(page);

  // ══════════════════════════════════════════════════════════
  // 2) 호텔리어 (주문 모드) — 앨범에 작품이 없을 때 → 1·2·3단계 → 결과 → 저장
  // ══════════════════════════════════════════════════════════
  setStage('hotelier');
  await openJob(page, 'order', 'hotelier');
  await shot(page, '03-hotelier-1.png');
  const ho1 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      cls: qq('[data-testid=hotelier-screen]')?.className ?? '',
      orderPanel: !!qq('[data-testid=order-panel]')?.offsetParent,
      back: qq('[data-testid=hotelier-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.hotelier-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.hotelier-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: qq('[data-testid=hotelier-undo-btn]')?.disabled,
      more: !!qq('[data-testid=hotelier-more-btn]')?.offsetParent,
      orderChip: qq('[data-testid=hotelier-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.hotelier-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      theme: vis('[data-testid=hotelier-theme-sunny]'), bedding: vis('[data-testid=hotelier-bedding-cream]'), light: vis('[data-testid=hotelier-light-morning]'),
      speech: qq('[data-testid=hotelier-speech]')?.innerText?.trim() ?? '',
      summary: qq('[data-testid=hotelier-summary]')?.innerText?.trim() ?? '',
      tools: !!qq('[data-testid=hotelier-tools]')?.offsetParent,
    };
  });
  const scanHo1 = await scanButtons(page, '.hotelier-v2');
  check(`${tag()} 호텔리어 1단계 — 왼쪽 패널 없음 · [← 구름 호텔]·단계 3개 한 줄·되돌리기(처음엔 꺼짐)·더보기`, ho1.cls.includes('hotelier-v2') && !ho1.orderPanel && ho1.back === '구름 호텔' && ho1.steps.length === 3 && ho1.stepRow === 1 && ho1.undoDisabled === true && ho1.more && ho1.tools, JSON.stringify({ back: ho1.back, steps: ho1.steps, row: ho1.stepRow, undo: ho1.undoDisabled }));
  check(`${tag()} 호텔리어 1단계 — 주문 칩 + 트레이 '테마/침구/조명' 중 테마만 펼침 + 짧은 안내`, / \d\/\d$/.test(ho1.orderChip) && ho1.tabs.join('/') === '테마/침구/조명' && ho1.theme && !ho1.bedding && !ho1.light && ho1.speech.length > 0 && ho1.speech.length <= 18, JSON.stringify({ chip: ho1.orderChip, tabs: ho1.tabs, speech: ho1.speech }));
  check(`${tag()} 호텔리어 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지/삭제 문구 없음`, scanOk(scanHo1), scanDetail(scanHo1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=hotelier-order-chip]').click();
  await sleep(400);
  await shot(page, '03b-hotelier-order.png');
  const hoOrder = await q(page, () => ({ open: !!document.querySelector('[data-testid=hotelier-order-modal]'), n: document.querySelectorAll('[data-testid=hotelier-order-modal] .cond-item').length }));
  check(`${tag()} 호텔리어 주문 칩 → 전체 주문 보기 모달`, hoOrder.open && hoOrder.n >= 1, JSON.stringify(hoOrder));
  await page.locator('[data-testid=hotelier-order-close]').click();
  await sleep(300);

  // 더보기 패널 — 빠르게 완성·앨범 수납
  await page.locator('[data-testid=hotelier-more-btn]').click();
  await sleep(300);
  await shot(page, '40-hotelier-more.png');
  const hoMore = await q(page, () => ({ open: !!document.querySelector('[data-testid=hotelier-more-panel]'), text: document.querySelector('[data-testid=hotelier-more-panel]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${tag()} 호텔리어 더보기 — 빠르게 완성·앨범 수납`, hoMore.open && /빠르게 완성/.test(hoMore.text) && /앨범/.test(hoMore.text), hoMore.text);
  await page.locator('[data-testid=hotelier-more-btn]').click();
  await sleep(250);

  // 테마 sunny (주문 조건) → 조명 탭 → morning (주문 조건)
  await page.locator('[data-testid=hotelier-tab-bedding]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-bedding-rose]').click();
  await sleep(200);
  await page.locator('[data-testid=hotelier-tab-light]').click();
  await sleep(250);
  await shot(page, '04-hotelier-1-light.png');
  const scanHoLight = await scanButtons(page, '.hotelier-v2');
  await page.locator('[data-testid=hotelier-light-morning]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-tab-theme]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-theme-sunny]').click();
  await sleep(350);
  const ho1b = await q(page, () => {
    const s = window.__MT_HOTELIER__.getState();
    return { theme: s.theme, bedding: s.bedding, light: s.light, chip: document.querySelector('[data-testid=hotelier-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' };
  });
  check(`${tag()} 호텔리어 — 테마·침구·조명을 고르면 주문 조건이 다 맞는다`, ho1b.theme === 'sunny' && ho1b.bedding === 'rose' && ho1b.light === 'morning' && /주문 조건 2\/2/.test(ho1b.chip), JSON.stringify(ho1b));
  check(`${tag()} 호텔리어 조명 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanHoLight), scanDetail(scanHoLight));

  // 다음 → 2단계 진열
  await page.locator('[data-testid=hotelier-step-next]').click();
  await sleep(600);
  await shot(page, '05-hotelier-2.png');
  const ho2 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      step: qq('[data-testid=hotelier-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.hotelier-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      spots: document.querySelectorAll('[data-testid^=hotelier-spot-]').length,
      block: qq('[data-testid=hotelier-block-hint]')?.textContent?.trim() ?? '',
      nextDisabled: qq('[data-testid=hotelier-step-next-2]')?.disabled,
      work: vis('[data-testid=hotelier-work-0]'), prop: vis('[data-testid=hotelier-prop-cake]'),
      speech: qq('[data-testid=hotelier-speech]')?.innerText?.trim() ?? '',
    };
  });
  const scanHo2 = await scanButtons(page, '.hotelier-v2');
  check(`${tag()} 호텔리어 2단계 — '자리/내 작품/소품' 탭 · 막힘 문장 '진열 자리에 하나 놓아' · 다음 잠김`, ho2.step === '2' && ho2.tabs.join('/') === '자리/내 작품/소품' && ho2.spots === 6 && ho2.block === '진열 자리에 하나 놓아' && ho2.nextDisabled === true && !ho2.work && !ho2.prop, JSON.stringify(ho2));
  check(`${tag()} 호텔리어 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanHo2), scanDetail(scanHo2));

  // 내 작품 탭 — 앨범이 비었을 때 안내
  await page.locator('[data-testid=hotelier-tab-work]').click();
  await sleep(350);
  await shot(page, '05b-hotelier-2-work.png');
  const hoEmpty = await q(page, () => ({ empty: !!document.querySelector('[data-testid=hotelier-work-empty]')?.offsetParent, text: document.querySelector('[data-testid=hotelier-work-empty]')?.innerText?.trim() ?? '' }));
  check(`${tag()} 호텔리어 내 작품 탭 — 앨범이 비었을 때 기본 소품 안내`, hoEmpty.empty && hoEmpty.text.length > 0, JSON.stringify(hoEmpty));

  // 소품 탭 → 미니 케이크 놓기 (자동으로 다음 빈 자리로)
  await page.locator('[data-testid=hotelier-tab-prop]').click();
  await sleep(350);
  await shot(page, '06-hotelier-2-prop.png');
  const scanHoProp = await scanButtons(page, '.hotelier-v2');
  await page.locator('[data-testid=hotelier-prop-cake]').click();
  await sleep(400);
  const hoPlaced = await q(page, () => {
    const s = window.__MT_HOTELIER__.getState();
    return { placements: s.placementCount, decorated: s.decorated, spot: s.spot, block: document.querySelector('[data-testid=hotelier-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=hotelier-step-next-2]')?.disabled };
  });
  check(`${tag()} 호텔리어 소품 놓기 — 진열하면 막힘 문장이 사라지고 다음이 열린다`, hoPlaced.placements === 1 && hoPlaced.decorated === true && hoPlaced.block === '' && hoPlaced.nextDisabled === false, JSON.stringify(hoPlaced));
  check(`${tag()} 호텔리어 소품 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanHoProp), scanDetail(scanHoProp));

  // 캔버스의 빈 자리(창가)를 눌러 자리 옮기기 → 꽃병 놓기 → 되돌리기 → 자리 비우기
  const hoTapSpot = async (id) => {
    const pt = await q(page, (sid) => {
      const h = window.__MT_HOTELIER__;
      const p = h.spotPoint(sid);
      const cv = document.querySelector('[data-testid=hotelier-canvas]').getBoundingClientRect();
      return { x: cv.left + (p.x / h.fw) * cv.width, y: cv.top + (p.y / h.fh) * cv.height };
    }, id);
    await page.mouse.click(pt.x, pt.y);
    await sleep(250);
  };
  await hoTapSpot('window');
  const hoSpotTap = await q(page, () => ({ spot: window.__MT_HOTELIER__.getState().spot }));
  await page.locator('[data-testid=hotelier-tab-prop]').click();
  await sleep(200);
  await page.locator('[data-testid=hotelier-prop-vase]').click();
  await sleep(350);
  const ho2b = await q(page, () => ({ placements: window.__MT_HOTELIER__.getState().placementCount, spot: window.__MT_HOTELIER__.getState().spot }));
  await page.locator('[data-testid=hotelier-undo-btn]').click();
  await sleep(300);
  const hoUndo = await q(page, () => ({ placements: window.__MT_HOTELIER__.getState().placementCount, undoDisabled: document.querySelector('[data-testid=hotelier-undo-btn]')?.disabled }));
  check(`${tag()} 호텔리어 — 캔버스 빈 자리 탭으로 자리 이동 · 꽃병 놓기 · 되돌리기로 한 단계 취소`, hoSpotTap.spot === 'window' && ho2b.placements === 2 && ho2b.spot !== 'window' && hoUndo.placements === 1 && hoUndo.undoDisabled === false, JSON.stringify({ hoSpotTap, ho2b, hoUndo }));

  // 자리 탭 → 케이크가 놓인 협탁 선택 → 자리 비우기 → 다시 꽃병 놓기
  await page.locator('[data-testid=hotelier-tab-spot]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-spot-nightstand]').click();
  await sleep(250);
  const hoClearBefore = await q(page, () => ({ disabled: document.querySelector('[data-testid=hotelier-clear-spot-btn]')?.disabled }));
  await page.locator('[data-testid=hotelier-clear-spot-btn]').click();
  await sleep(350);
  const hoCleared = await q(page, () => ({ placements: window.__MT_HOTELIER__.getState().placementCount, decorated: window.__MT_HOTELIER__.getState().decorated, block: document.querySelector('[data-testid=hotelier-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=hotelier-step-next-2]')?.disabled }));
  check(`${tag()} 호텔리어 자리 비우기 — 놓인 자리에서는 지우고, 모두 비면 막힘 문장과 잠김이 돌아온다`, hoClearBefore.disabled === false && hoCleared.placements === 0 && hoCleared.decorated === false && hoCleared.block === '진열 자리에 하나 놓아' && hoCleared.nextDisabled === true, JSON.stringify({ hoClearBefore, hoCleared }));
  await page.locator('[data-testid=hotelier-tab-prop]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-prop-vase]').click();
  await sleep(350);
  const hoRepl = await q(page, () => ({ placements: window.__MT_HOTELIER__.getState().placementCount, block: document.querySelector('[data-testid=hotelier-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=hotelier-step-next-2]')?.disabled }));
  check(`${tag()} 호텔리어 — 꽃병을 다시 놓으면 막힘 문장이 사라지고 다음이 열린다`, hoRepl.placements === 1 && hoRepl.block === '' && hoRepl.nextDisabled === false, JSON.stringify(hoRepl));

  // 다음 → 3단계 웰컴 카드
  await page.locator('[data-testid=hotelier-step-next-2]').click();
  await sleep(700);
  await shot(page, '07-hotelier-3.png');
  const ho3 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      step: qq('[data-testid=hotelier-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.hotelier-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      card: vis('[data-testid=hotelier-card-welcome]'), seal: vis('[data-testid=hotelier-seal-rose]'), gift: vis('[data-testid=hotelier-gift-macaron]'),
      block: qq('[data-testid=hotelier-block-hint]')?.textContent?.trim() ?? '',
      complete: qq('[data-testid=hotelier-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanHo3 = await scanButtons(page, '.hotelier-v2');
  check(`${tag()} 호텔리어 3단계 — 카드/리본/기프트 탭 중 카드만 · 조건 다 맞아 막힘 문장 없음`, ho3.step === '3' && ho3.tabs.join('/') === '카드/리본/기프트' && ho3.card && !ho3.seal && !ho3.gift && ho3.block === '' && /객실 완성/.test(ho3.complete), JSON.stringify(ho3));
  check(`${tag()} 호텔리어 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanHo3), scanDetail(scanHo3));

  await page.locator('[data-testid=hotelier-tab-seal]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-seal-mint]').click();
  await sleep(200);
  await page.locator('[data-testid=hotelier-tab-gift]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-gift-herbtea]').click();
  await sleep(200);
  await page.locator('[data-testid=hotelier-tab-card]').click();
  await sleep(250);
  await page.locator('[data-testid=hotelier-card-cozy]').click();
  await sleep(350);
  const ho3b = await q(page, () => { const s = window.__MT_HOTELIER__.getState(); return { card: s.card, seal: s.seal, gift: s.gift }; });
  check(`${tag()} 호텔리어 3단계 — 웰컴 카드 문구·리본·기프트를 고른다`, ho3b.card === 'cozy' && ho3b.seal === 'mint' && ho3b.gift === 'herbtea', JSON.stringify(ho3b));

  await page.locator('[data-testid=hotelier-complete-btn]').click();
  await sleep(900);
  await shot(page, '07b-hotelier-result.png');
  const hoRes = await q(page, () => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]'), checks: document.querySelectorAll('[data-testid=result-checks] li.ok').length }));
  check(`${tag()} 호텔리어 객실 완성 — 결과 창이 열리고 주문 조건이 모두 체크됐다`, hoRes.result && hoRes.save && hoRes.checks >= 2, JSON.stringify(hoRes));
  // 저장 → 앨범에 저장했어요!
  await page.locator('[data-testid=save-work-btn]').click();
  await sleep(1100);
  const hoSaved = await q(page, () => ({ saved: !!document.querySelector('[data-testid=saved-box]'), title: document.querySelector('[data-testid=saved-work-title]')?.innerText?.trim() ?? '' }));
  check(`${tag()} 호텔리어 — 앨범에 저장하면 저장 완료 창(전시/선물)으로 바뀐다`, hoSaved.saved && hoSaved.title.length > 0, JSON.stringify(hoSaved));
  await page.locator('[data-testid=result-interior-btn]').click().catch(async () => { await leave(page); });
  await sleep(1100);
  await goVillage(page);

  // ── 36작품 진열 스크롤 (다른 9개 직업 작품 36개를 앨범에 채운다) ──
  setStage('hotelier-36');
  const seed = await q(page, async () => {
    const kinds = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher'];
    let okN = 0;
    for (let i = 0; i < 36; i++) {
      const kind = kinds[i % kinds.length];
      const res = await window.__MY_TOWN__.getState().saveFreeCreation(`진열 작품 ${i + 1}`, { kind });
      if (res?.ok) okN++;
      await new Promise((r) => setTimeout(r, 8));
    }
    const st = window.__MY_TOWN__.getState();
    st.dismissGrowthCelebration?.();
    st.clearToast?.();
    return { okN, works: st.data.works.length };
  });
  await sleep(300);
  await page.evaluate(() => window.__MY_TOWN__.getState().dismissGrowthCelebration?.());
  await sleep(300);
  await openJob(page, 'free', 'hotelier');
  await page.locator('[data-testid=hotelier-step-next]').click();
  await sleep(600);
  await page.locator('[data-testid=hotelier-tab-work]').click();
  await sleep(500);
  await shot(page, '08-hotelier-36-work.png');
  const works36 = await q(page, () => {
    const items = [...document.querySelectorAll('[data-testid^=hotelier-work-]')];
    const row = document.querySelector('.hotelier-v2 .v2-tray-options');
    const jobs = [...new Set(items.map((e) => e.getAttribute('data-job')).filter(Boolean))];
    if (items.length) items[items.length - 1].scrollIntoView({ inline: 'end', block: 'nearest' });
    return {
      n: items.length, jobs: jobs.length, scrollable: row ? row.scrollWidth > row.clientWidth + 1 : false,
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
    };
  });
  await sleep(300);
  const lastWorkClick = await q(page, () => {
    const items = [...document.querySelectorAll('[data-testid^=hotelier-work-]')];
    const last = items[items.length - 1];
    if (!last) return null;
    const r = last.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return { tag: last.getAttribute('data-testid'), job: last.getAttribute('data-job'), hit: !!top && (top === last || last.contains(top)), inView: r.right <= window.innerWidth + 1 && r.left >= -1 };
  });
  const beforeCount = await q(page, () => window.__MT_HOTELIER__.getState().placementCount);
  await page.locator('[data-testid=hotelier-work-35]').click().catch(() => {});
  await sleep(400);
  const afterCount = await q(page, () => window.__MT_HOTELIER__.getState().placementCount);
  check(`${tag()} 호텔리어 36작품 진열 — 앨범 36개(9개 직업)가 가로 스크롤 줄에 들어가고 끝 작품까지 누를 수 있다`, works36.n === 36 && works36.jobs === 9 && works36.scrollable && lastWorkClick?.hit && lastWorkClick?.inView && afterCount === beforeCount + 1, JSON.stringify({ works36, lastWorkClick, beforeCount, afterCount }));
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 3) 별지기 (주문 모드) — 초점 → 별 잇기 → 그릇 → 결과 → 저장
  // ══════════════════════════════════════════════════════════
  mark('호텔리어·36작품');
  setStage('stargazer');
  await openJob(page, 'order', 'stargazer');
  await shot(page, '10-stargazer-1.png');
  const sg1 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    const stage = qq('[data-testid=stargazer-stage]')?.getBoundingClientRect();
    const cv = qq('[data-testid=stargazer-canvas]')?.getBoundingClientRect();
    const h = window.__MT_STARGAZER__;
    const st = h.getState();
    const d = h.disc();
    const rectOf = (cx, cy, r) => ({ left: cv.left + ((cx - r) / h.fw) * cv.width, right: cv.left + ((cx + r) / h.fw) * cv.width, top: cv.top + ((cy - r) / h.fh) * cv.height, bottom: cv.top + ((cy + r) / h.fh) * cv.height });
    const dr = cv ? rectOf(d.cx, d.cy, d.r) : null;
    const topRects = [...document.querySelectorAll('.stargazer-v2 .v2-stage-top > *, .stargazer-v2 .v2-top-chips button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const hits = dr ? topRects.filter((r) => !(r.right <= dr.left || r.left >= dr.right || r.bottom <= dr.top || r.top >= dr.bottom)).length : -1;
    return {
      cls: qq('[data-testid=stargazer-screen]')?.className ?? '',
      orderPanel: !!qq('[data-testid=order-panel]')?.offsetParent,
      back: qq('[data-testid=stargazer-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.stargazer-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.stargazer-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: qq('[data-testid=stargazer-undo-btn]')?.disabled,
      more: !!qq('[data-testid=stargazer-more-btn]')?.offsetParent,
      orderChip: qq('[data-testid=stargazer-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.stargazer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      slider: vis('[data-testid=stargazer-focus-slider]'), minus: vis('[data-testid=stargazer-focus-minus]'), plus: vis('[data-testid=stargazer-focus-plus]'), reroll: vis('[data-testid=stargazer-reroll]'), tone: vis('[data-testid=stargazer-tone-indigo]'),
      speech: qq('[data-testid=stargazer-speech]')?.innerText?.trim() ?? '',
      summary: qq('[data-testid=stargazer-summary]')?.innerText?.trim() ?? '',
      readout: qq('[data-testid=stargazer-clarity-readout]')?.innerText?.trim() ?? '',
      block: qq('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '',
      nextDisabled: qq('[data-testid=stargazer-step-next]')?.disabled,
      discClear: !!stage && !!dr && hits === 0,
      hits, discTop: dr ? Math.round(dr.top) : 0, discLeft: dr ? Math.round(dr.left) : 0, topBottom: Math.round(Math.max(...topRects.map((r) => r.bottom))),
      focused: st.focused, clarity: st.clarity, focus: st.focus, focusTarget: st.focusTarget, constellation: st.constellation,
    };
  });
  const scanSg1 = await scanButtons(page, '.stargazer-v2');
  check(`${tag()} 별지기 1단계 — 왼쪽 패널 없음 · [← 별빛 천문대]·단계 3개 한 줄·되돌리기(처음엔 꺼짐)·더보기`, sg1.cls.includes('stargazer-v2') && !sg1.orderPanel && sg1.back === '별빛 천문대' && sg1.steps.length === 3 && sg1.stepRow === 1 && sg1.undoDisabled === true && sg1.more, JSON.stringify({ back: sg1.back, steps: sg1.steps }));
  check(`${tag()} 별지기 1단계 — 주문 칩 + 트레이 '초점/밤하늘' 중 초점만 펼침 · 막힘 문장 '선명도를 100%로 맞춰' · 다음 잠김`, / \d\/\d$/.test(sg1.orderChip) && sg1.tabs.join('/') === '초점/밤하늘' && sg1.slider && sg1.minus && sg1.plus && !sg1.tone && !sg1.reroll && sg1.block === '선명도를 100%로 맞춰' && sg1.nextDisabled === true && /선명도 \d+%/.test(sg1.readout), JSON.stringify({ chip: sg1.orderChip, tabs: sg1.tabs, block: sg1.block, readout: sg1.readout }));
  check(`${tag()} 별지기 1단계 — 초점 망원경 원이 위 안내 줄을 가리지 않는다`, sg1.discClear, JSON.stringify({ hits: sg1.hits, discTop: sg1.discTop, discLeft: sg1.discLeft, topBottom: sg1.topBottom }));
  check(`${tag()} 별지기 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지/삭제 문구 없음`, scanOk(scanSg1), scanDetail(scanSg1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=stargazer-order-chip]').click();
  await sleep(400);
  await shot(page, '10b-stargazer-order.png');
  const sgOrder = await q(page, () => ({ open: !!document.querySelector('[data-testid=stargazer-order-modal]'), n: document.querySelectorAll('[data-testid=stargazer-order-modal] .cond-item').length }));
  check(`${tag()} 별지기 주문 칩 → 전체 주문 보기 모달`, sgOrder.open && sgOrder.n >= 1, JSON.stringify(sgOrder));
  await page.locator('[data-testid=stargazer-order-close]').click();
  await sleep(300);

  // 더보기 패널
  await page.locator('[data-testid=stargazer-more-btn]').click();
  await sleep(300);
  await shot(page, '40-stargazer-more.png');
  const sgMore = await q(page, () => ({ open: !!document.querySelector('[data-testid=stargazer-more-panel]'), text: document.querySelector('[data-testid=stargazer-more-panel]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${tag()} 별지기 더보기 — 빠르게 완성·앨범 수납`, sgMore.open && /빠르게 완성/.test(sgMore.text) && /앨범/.test(sgMore.text), sgMore.text);
  await page.locator('[data-testid=stargazer-more-btn]').click();
  await sleep(250);

  // 밤하늘 탭 — 색조 바꾸기 + 다른 밤하늘
  await page.locator('[data-testid=stargazer-tab-tone]').click();
  await sleep(300);
  await shot(page, '11-stargazer-1-tone.png');
  const scanSgTone = await scanButtons(page, '.stargazer-v2');
  const toneBefore = await q(page, () => window.__MT_STARGAZER__.getState().tone);
  const toneTarget = toneBefore === 'indigo' ? 'violet' : 'indigo';
  await page.locator(`[data-testid=stargazer-tone-${toneTarget}]`).click();
  await sleep(250);
  const toneAfter = await q(page, () => ({ tone: window.__MT_STARGAZER__.getState().tone }));
  check(`${tag()} 별지기 밤하늘 탭 — 색조를 바꾸면 밤하늘이 바뀐다 · 버튼 ≥44×44 · 잘림 0`, toneAfter.tone === toneTarget && toneAfter.tone !== toneBefore && scanOk(scanSgTone), JSON.stringify({ toneBefore, toneAfter, scanDetail: scanOk(scanSgTone) ? undefined : scanDetail(scanSgTone) }));
  // 다른 밤하늘 — 주문 별자리(토끼)는 유지된다
  await page.locator('[data-testid=stargazer-reroll]').click();
  await sleep(400);
  const rerolled = await q(page, () => { const s = window.__MT_STARGAZER__.getState(); return { constellation: s.constellation, focused: s.focused }; });
  check(`${tag()} 별지기 다른 밤하늘 — 주문 별자리는 그대로 두고 초점이 다시 흐려진다`, rerolled.constellation === sg1.constellation && rerolled.focused === false, JSON.stringify(rerolled));

  // 초점 탭 — +/− 로 초점이 움직이고, 슬라이더를 목표에 맞춰 선명도 100% → 막힘 문장이 사라진다
  await page.locator('[data-testid=stargazer-tab-focus]').click();
  await sleep(300);
  const f0 = await q(page, () => window.__MT_STARGAZER__.getState().focus);
  await page.locator('[data-testid=stargazer-focus-plus]').click();
  await sleep(250);
  const f1 = await q(page, () => window.__MT_STARGAZER__.getState().focus);
  await q(page, () => {
    const el = document.querySelector('[data-testid=stargazer-focus-slider]');
    const s = window.__MT_STARGAZER__.getState();
    const v = String(Math.round(s.focusTarget * 100));
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(450);
  await shot(page, '12-stargazer-1-focused.png');
  const sgFocused = await q(page, () => {
    const s = window.__MT_STARGAZER__.getState();
    return { focused: s.focused, clarity: s.clarity, block: document.querySelector('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=stargazer-step-next]')?.disabled, readout: document.querySelector('[data-testid=stargazer-clarity-readout]')?.innerText?.trim() ?? '', speech: document.querySelector('[data-testid=stargazer-speech]')?.innerText?.trim() ?? '' };
  });
  check(`${tag()} 별지기 초점 — 다이얼을 움직이면 초점이 바뀌고, 선명도 100%가 되면 막힘 문장이 사라지고 다음이 열린다`, f1 === Math.round(Math.min(1, f0 + 0.02) * 100) / 100 && sgFocused.focused === true && sgFocused.clarity === 1 && sgFocused.block === '' && sgFocused.nextDisabled === false && /선명도 100%/.test(sgFocused.readout), JSON.stringify({ f0, f1, sgFocused }));

  // 다음 → 2단계 별 잇기
  await page.locator('[data-testid=stargazer-step-next]').click();
  await sleep(700);
  await shot(page, '13-stargazer-2.png');
  const sg2 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    return {
      step: qq('[data-testid=stargazer-screen]')?.getAttribute('data-step'),
      staticLabel: qq('.stargazer-v2 .v2-tray-tabs.v2-tray-static')?.innerText?.trim() ?? '',
      notes: [...document.querySelectorAll('.stargazer-v2 .v2-tray-note')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      block: qq('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '',
      nextDisabled: qq('[data-testid=stargazer-step-next-2]')?.disabled,
      undoDisabled: qq('[data-testid=stargazer-undo-btn]')?.disabled,
      clearDisabled: qq('[data-testid=stargazer-clear-edges-btn]')?.disabled,
      prev: !!qq('[data-testid=stargazer-prev-btn]')?.offsetParent,
    };
  });
  const scanSg2 = await scanButtons(page, '.stargazer-v2');
  check(`${tag()} 별지기 2단계 — 남은 선·이은 선 안내 · 막힘 문장 '별을 이어 선을 완성해' · 다음 잠김 · 이전 버튼`, sg2.step === '2' && /별자리 선 잇기/.test(sg2.staticLabel) && sg2.notes.some((t) => /남은 선 \d+개/.test(t)) && sg2.block === '별을 이어 선을 완성해' && sg2.nextDisabled === true && sg2.undoDisabled === true && sg2.clearDisabled === true && sg2.prev, JSON.stringify(sg2));
  check(`${tag()} 별지기 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanSg2), scanDetail(scanSg2));

  // 별 잇기 — 캔버스의 별을 눌러 선을 잇는다 (첫 선 → 되돌리기 → 다시 → 모두 풀기 → 전부 잇기)
  const sgState = () => q(page, () => window.__MT_STARGAZER__.getState());
  const tapStar = async (idx) => {
    const pt = await q(page, (i) => {
      const h = window.__MT_STARGAZER__;
      const p = h.starPoint(i);
      const cv = document.querySelector('[data-testid=stargazer-canvas]').getBoundingClientRect();
      return { x: cv.left + (p.x / h.fw) * cv.width, y: cv.top + (p.y / h.fh) * cv.height };
    }, idx);
    await page.mouse.click(pt.x, pt.y);
    await sleep(170);
  };
  const connectPair = async (a, b) => { await tapStar(a); await tapStar(b); };
  const st2a = await sgState();
  const edges = st2a.edgeList;
  await connectPair(edges[0][0], edges[0][1]);
  const after1 = await sgState();
  await page.locator('[data-testid=stargazer-undo-btn]').click();
  await sleep(250);
  const afterUndo = await sgState();
  await connectPair(edges[0][0], edges[0][1]);
  await connectPair(edges[1][0], edges[1][1]);
  const after2 = await sgState();
  await page.locator('[data-testid=stargazer-clear-edges-btn]').click();
  await sleep(300);
  const afterClear = await sgState();
  check(`${tag()} 별지기 별 잇기 — 별을 차례로 눌러 선이 이어지고, 되돌리기·모두 풀기가 동작한다`, after1.edgeCount === 1 && afterUndo.edgeCount === 0 && after2.edgeCount === 2 && afterClear.edgeCount === 0 && afterClear.selected === null, JSON.stringify({ total: st2a.edgeTotal, after1: after1.edgeCount, afterUndo: afterUndo.edgeCount, after2: after2.edgeCount, afterClear: afterClear.edgeCount }));
  for (const [a, b] of edges) await connectPair(a, b);
  await sleep(500);
  await shot(page, '14-stargazer-2-done.png');
  const sgDone = await q(page, () => { const s = window.__MT_STARGAZER__.getState(); return { complete: s.complete, edgeCount: s.edgeCount, edgeTotal: s.edgeTotal, block: document.querySelector('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=stargazer-step-next-2]')?.disabled, speech: document.querySelector('[data-testid=stargazer-speech]')?.innerText?.trim() ?? '' }; });
  const scanSg2b = await scanButtons(page, '.stargazer-v2');
  check(`${tag()} 별지기 별 잇기 완성 — 모든 선을 이으면 막힘 문장이 사라지고 다음이 열린다`, sgDone.complete === true && sgDone.edgeCount === sgDone.edgeTotal && sgDone.block === '' && sgDone.nextDisabled === false, JSON.stringify(sgDone));
  check(`${tag()} 별지기 별 잇기 완성 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSg2b), scanDetail(scanSg2b));

  // 다음 → 3단계 그릇
  await page.locator('[data-testid=stargazer-step-next-2]').click();
  await sleep(700);
  await shot(page, '15-stargazer-3.png');
  const sg3 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      step: qq('[data-testid=stargazer-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.stargazer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      vessels: document.querySelectorAll('[data-testid^=stargazer-vessel-]').length,
      vesselJar: vis('[data-testid=stargazer-vessel-jar]'), bead: vis('[data-testid=stargazer-bead-gold]'), ribbon: vis('[data-testid=stargazer-ribbon-pink]'), charm: vis('[data-testid=stargazer-charm-none]'),
      block: qq('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '',
      complete: qq('[data-testid=stargazer-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      vessel: window.__MT_STARGAZER__.getState().vessel,
    };
  });
  const scanSg3 = await scanButtons(page, '.stargazer-v2');
  check(`${tag()} 별지기 3단계 — 그릇/구슬/리본/참 탭 중 그릇만 · 조건이 남으면 막힘 알약(조건 N가지 남았어)`, sg3.step === '3' && sg3.tabs.join('/') === '그릇/구슬/리본/참' && sg3.vessels === 3 && sg3.vesselJar && !sg3.bead && !sg3.ribbon && !sg3.charm && (sg3.vessel === 'jar' ? sg3.block === '' : sg3.block === '조건 1가지 남았어'), JSON.stringify(sg3));
  check(`${tag()} 별지기 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanSg3), scanDetail(scanSg3));

  // 그릇: 별빛 유리병 (주문 조건) → 막힘 알약이 사라진다
  await page.locator('[data-testid=stargazer-vessel-jar]').click();
  await sleep(350);
  const sgVessel = await q(page, () => ({ vessel: window.__MT_STARGAZER__.getState().vessel, block: document.querySelector('[data-testid=stargazer-block-hint]')?.textContent?.trim() ?? '', summary: document.querySelector('[data-testid=stargazer-summary]')?.innerText?.trim() ?? '' }));
  // 구슬 탭
  await page.locator('[data-testid=stargazer-tab-bead]').click();
  await sleep(300);
  await shot(page, '15b-stargazer-3-bead.png');
  const scanSgBead = await scanButtons(page, '.stargazer-v2');
  await page.locator('[data-testid=stargazer-bead-sky]').click();
  await sleep(200);
  await page.locator('[data-testid=stargazer-tab-ribbon]').click();
  await sleep(300);
  await page.locator('[data-testid=stargazer-ribbon-sage]').click();
  await sleep(200);
  await page.locator('[data-testid=stargazer-tab-charm]').click();
  await sleep(300);
  await shot(page, '15c-stargazer-3-charm.png');
  const scanSgCharm = await scanButtons(page, '.stargazer-v2');
  const sgCharmIcons = await q(page, () => ({ n: document.querySelectorAll('[data-testid^=stargazer-charm-]').length, noneSvg: !!document.querySelector('[data-testid=stargazer-charm-none] svg.icon'), imgs: document.querySelectorAll('[data-testid^=stargazer-charm-] img').length }));
  await page.locator('[data-testid=stargazer-charm-moon]').click();
  await sleep(300);
  const sg3b = await q(page, () => { const s = window.__MT_STARGAZER__.getState(); return { vessel: s.vessel, bead: s.bead, ribbon: s.ribbon, charm: s.charm }; });
  check(`${tag()} 별지기 3단계 — 유리병·구슬·리본·참을 고르면 조건이 채워지고 요약이 바뀐다`, sgVessel.vessel === 'jar' && sgVessel.block === '' && sg3b.vessel === 'jar' && sg3b.bead === 'sky' && sg3b.ribbon === 'sage' && sg3b.charm === 'moon', JSON.stringify({ sgVessel, sg3b }));
  check(`${tag()} 별지기 참 탭 — '없음'은 미니 SVG 아이콘(✕ 글자 없음), 참 4종은 클레이 썸네일`, sgCharmIcons.n === 5 && sgCharmIcons.noneSvg && sgCharmIcons.imgs === 4, JSON.stringify(sgCharmIcons));
  check(`${tag()} 별지기 구슬 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSgBead), scanDetail(scanSgBead));
  check(`${tag()} 별지기 참 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSgCharm), scanDetail(scanSgCharm));

  await page.locator('[data-testid=stargazer-complete-btn]').click();
  await sleep(900);
  await shot(page, '16-stargazer-result.png');
  const sgRes = await q(page, () => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]'), met: document.querySelectorAll('[data-testid=result-checks] li.ok').length, no: document.querySelectorAll('[data-testid=result-checks] li.no').length }));
  check(`${tag()} 별지기 별빛 작품 완성 — 결과 창이 열리고 주문 조건이 모두 맞았다`, sgRes.result && sgRes.save && sgRes.met >= 2 && sgRes.no === 0, JSON.stringify(sgRes));
  await page.locator('[data-testid=result-edit-close-btn]').click();
  await sleep(400);
  await leave(page);
  mark('별지기');

  // ══════════════════════════════════════════════════════════
  // 4) 교사 (주문 모드) — 카드 → 3컷 꾸미기 → 표지 → 결과
  // ══════════════════════════════════════════════════════════
  setStage('teacher');
  await openJob(page, 'order', 'teacher');
  await shot(page, '20-teacher-1.png');
  const tc1 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      cls: qq('[data-testid=teacher-screen]')?.className ?? '',
      orderPanel: !!qq('[data-testid=order-panel]')?.offsetParent,
      back: qq('[data-testid=teacher-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.teacher-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.teacher-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: qq('[data-testid=teacher-undo-btn]')?.disabled,
      more: !!qq('[data-testid=teacher-more-btn]')?.offsetParent,
      orderChip: qq('[data-testid=teacher-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.teacher-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      hero: vis('[data-testid=teacher-hero-dragon]'), place: vis('[data-testid=teacher-place-cabin]'), event: vis('[data-testid=teacher-event-lostkey]'),
      speech: qq('[data-testid=teacher-speech]')?.innerText?.trim() ?? '',
      summary: qq('[data-testid=teacher-summary]')?.innerText?.trim() ?? '',
      tools: !!qq('[data-testid=teacher-tools]')?.offsetParent,
    };
  });
  const scanTc1 = await scanButtons(page, '.teacher-v2');
  check(`${tag()} 교사 1단계 — 왼쪽 패널 없음 · [← 무지개 학교]·단계 3개 한 줄·되돌리기(처음엔 꺼짐)·더보기`, tc1.cls.includes('teacher-v2') && !tc1.orderPanel && tc1.back === '무지개 학교' && tc1.steps.length === 3 && tc1.stepRow === 1 && tc1.undoDisabled === true && tc1.more && tc1.tools, JSON.stringify({ back: tc1.back, steps: tc1.steps }));
  check(`${tag()} 교사 1단계 — 주문 칩 + 트레이 '주인공/장소/사건' 중 주인공만 펼침 + 짧은 안내`, / \d\/\d$/.test(tc1.orderChip) && tc1.tabs.join('/') === '주인공/장소/사건' && tc1.hero && !tc1.place && !tc1.event && tc1.speech.length > 0 && tc1.speech.length <= 18, JSON.stringify({ chip: tc1.orderChip, tabs: tc1.tabs, speech: tc1.speech }));
  check(`${tag()} 교사 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지/삭제 문구 없음`, scanOk(scanTc1), scanDetail(scanTc1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=teacher-order-chip]').click();
  await sleep(400);
  await shot(page, '20b-teacher-order.png');
  const tcOrder = await q(page, () => ({ open: !!document.querySelector('[data-testid=teacher-order-modal]'), n: document.querySelectorAll('[data-testid=teacher-order-modal] .cond-item').length }));
  check(`${tag()} 교사 주문 칩 → 전체 주문 보기 모달`, tcOrder.open && tcOrder.n >= 1, JSON.stringify(tcOrder));
  await page.locator('[data-testid=teacher-order-close]').click();
  await sleep(300);

  // 더보기 패널
  await page.locator('[data-testid=teacher-more-btn]').click();
  await sleep(300);
  await shot(page, '40-teacher-more.png');
  const tcMore = await q(page, () => ({ open: !!document.querySelector('[data-testid=teacher-more-panel]'), text: document.querySelector('[data-testid=teacher-more-panel]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${tag()} 교사 더보기 — 빠르게 완성·앨범 수납`, tcMore.open && /빠르게 완성/.test(tcMore.text) && /앨범/.test(tcMore.text), tcMore.text);
  await page.locator('[data-testid=teacher-more-btn]').click();
  await sleep(250);

  // 사건 탭 — 이모지 대신 미니 SVG 아이콘
  await page.locator('[data-testid=teacher-tab-event]').click();
  await sleep(300);
  await shot(page, '21-teacher-1-event.png');
  const tcEvents = await q(page, () => {
    const btns = [...document.querySelectorAll('[data-testid^=teacher-event-]')];
    return { n: btns.length, allSvg: btns.every((b) => !!b.querySelector('svg.icon')), imgs: btns.filter((b) => !!b.querySelector('img')).length };
  });
  const scanTcEvent = await scanButtons(page, '.teacher-v2');
  check(`${tag()} 교사 사건 탭 — 4종 모두 미니 SVG 아이콘(이모지 없음)`, tcEvents.n === 4 && tcEvents.allSvg && tcEvents.imgs === 0 && scanOk(scanTcEvent), JSON.stringify({ tcEvents, scan: scanOk(scanTcEvent) ? undefined : scanDetail(scanTcEvent) }));

  // 주문 조건: 아기 용 + 잃어버린 열쇠
  await page.locator('[data-testid=teacher-tab-hero]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-hero-dragon]').click();
  await sleep(300);
  await page.locator('[data-testid=teacher-tab-event]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-event-lostkey]').click();
  await sleep(350);
  const tc1b = await q(page, () => { const s = window.__MT_TEACHER__.getState(); return { hero: s.hero, event: s.event, chip: document.querySelector('[data-testid=teacher-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '', summary: document.querySelector('[data-testid=teacher-summary]')?.innerText?.trim() ?? '' }; });
  check(`${tag()} 교사 카드 — 주인공·사건을 고르면 주문 조건이 다 맞는다`, tc1b.hero === 'dragon' && tc1b.event === 'lostkey' && /주문 조건 2\/2/.test(tc1b.chip), JSON.stringify(tc1b));

  // 다음 → 2단계 3컷 꾸미기
  await page.locator('[data-testid=teacher-step-next]').click();
  await sleep(700);
  await shot(page, '22-teacher-2.png');
  const tc2 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    const cv = qq('[data-testid=teacher-canvas]')?.getBoundingClientRect();
    const stage = qq('[data-testid=teacher-stage]')?.getBoundingClientRect();
    const h = window.__MT_TEACHER__;
    const box = h.cutBox;
    const scene = { left: cv.left + (box.x / h.fw) * cv.width, right: cv.left + ((box.x + box.s) / h.fw) * cv.width, top: cv.top + (box.y / h.fh) * cv.height, bottom: cv.top + ((box.y + box.s) / h.fh) * cv.height };
    const topRects = [...document.querySelectorAll('.teacher-v2 .v2-stage-top > *, .teacher-v2 .v2-top-chips button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const line = qq('[data-testid=teacher-story-line]');
    const lr = line && line.offsetParent ? line.getBoundingClientRect() : null;
    return {
      step: qq('[data-testid=teacher-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.teacher-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      tabIds: [...document.querySelectorAll('.teacher-v2 .v2-tray-tab')].map((e) => e.getAttribute('data-testid')),
      cuts: document.querySelectorAll('[data-testid^=teacher-cut-]').length,
      block: qq('[data-testid=teacher-block-hint]')?.textContent?.trim() ?? '',
      nextDisabled: qq('[data-testid=teacher-step-next-2]')?.disabled,
      line: lr ? { text: line.innerText.trim(), left: Math.round(lr.left), right: Math.round(lr.right), top: Math.round(lr.top), bottom: Math.round(lr.bottom), clipW: line.scrollWidth > line.clientWidth + 1, clipH: line.scrollHeight > line.clientHeight + 1 } : null,
      scene: { ...Object.fromEntries(Object.entries(scene).map(([k, v]) => [k, Math.round(v)])), clipW: Math.round(scene.right) > Math.round(scene.left) },
      topBottom: Math.round(Math.max(...topRects.map((r) => r.bottom))),
      sceneTop: Math.round(scene.top), sceneRight: Math.round(scene.right),
      sceneHits: topRects.filter((r) => !(r.right <= scene.left || r.left >= scene.right || r.bottom <= scene.top || r.top >= scene.bottom)).length,
      sceneInCanvas: scene.top >= cv.top - 1 && scene.bottom <= cv.bottom + 1 && scene.left >= cv.left - 1 && scene.right <= cv.right + 1,
      stage: { top: Math.round(stage.top), left: Math.round(stage.left), right: Math.round(stage.right), bottom: Math.round(stage.bottom) },
    };
  });
  const scanTc2 = await scanButtons(page, '.teacher-v2');
  check(`${tag()} 교사 2단계 — '컷/스티커/말풍선' 탭 · 막힘 문장 '스티커와 말풍선을 넣어' · 다음 잠김`, tc2.step === '2' && tc2.tabs.join('/') === '컷/스티커/말풍선' && tc2.tabIds.includes('teacher-step2-tab-sticker') && tc2.tabIds.includes('teacher-step2-tab-bubble') && tc2.cuts === 3 && tc2.block === '스티커와 말풍선을 넣어' && tc2.nextDisabled === true, JSON.stringify(tc2).slice(0, 400));
  check(`${tag()} 교사 2단계 — 꾸밀 장면이 위 안내 줄을 가리지 않는다`, tc2.sceneHits === 0 && tc2.sceneTop >= tc2.stage.top && tc2.sceneInCanvas, JSON.stringify({ sceneTop: tc2.sceneTop, topBottom: tc2.topBottom, hits: tc2.sceneHits, inCanvas: tc2.sceneInCanvas }));
  if (compact) {
    check(`${tag()} 교사 2단계 — 동화 본문 한 줄이 장면 옆에 잘리지 않고 읽힌다`, !!tc2.line && tc2.line.text.length > 10 && !tc2.line.clipW && !tc2.line.clipH && tc2.line.left >= tc2.sceneRight - 1 && tc2.line.right <= tc2.stage.right && tc2.line.bottom <= tc2.stage.bottom, JSON.stringify(tc2.line));
  } else {
    check(`${tag()} 교사 2단계 — 넓은 화면에서는 캔버스 안 설명판을 쓴다 (본문 쪽지 없음)`, tc2.line === null, JSON.stringify(tc2.line));
  }
  check(`${tag()} 교사 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanTc2), scanDetail(scanTc2));

  // 스티커 탭 → 별 붙이기 / 말풍선 탭 → 인사말 / 컷 바꾸고 되돌리기(컷 번호 함께 되돌아옴)
  await page.locator('[data-testid=teacher-step2-tab-sticker]').click();
  await sleep(300);
  await page.locator('[data-testid=teacher-sticker-star]').click();
  await sleep(300);
  await page.locator('[data-testid=teacher-step2-tab-bubble]').click();
  await sleep(300);
  await shot(page, '23-teacher-2-bubble.png');
  const scanTcBubble = await scanButtons(page, '.teacher-v2');
  await page.locator('[data-testid=teacher-bubble-hello]').click();
  await sleep(350);
  const tcDecor = await q(page, () => {
    const s = window.__MT_TEACHER__.getState();
    return { stickers: s.stickerCount, bubbles: s.bubbleCount, decorated: s.decorated, block: document.querySelector('[data-testid=teacher-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=teacher-step-next-2]')?.disabled };
  });
  await page.locator('[data-testid=teacher-step2-tab-cut]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-cut-1]').click();
  await sleep(300);
  const cut1 = await q(page, () => ({ cut: window.__MT_TEACHER__.getState().cut }));
  await page.locator('[data-testid=teacher-undo-btn]').click();
  await sleep(350);
  const cutUndo = await q(page, () => { const s = window.__MT_TEACHER__.getState(); return { cut: s.cut, bubbles: s.bubbleCount, stickers: s.stickerCount, decorated: s.decorated }; });
  check(`${tag()} 교사 3컷 꾸미기 — 스티커와 말풍선을 넣으면 막힘 문장이 사라지고 다음이 열린다`, tcDecor.stickers === 1 && tcDecor.bubbles === 1 && tcDecor.decorated === true && tcDecor.block === '' && tcDecor.nextDisabled === false, JSON.stringify(tcDecor));
  check(`${tag()} 교사 컷 되돌리기 — 다른 컷에서 되돌리면 바뀐 컷(1컷)으로 돌아가 함께 되돌린다`, cut1.cut === 1 && cutUndo.cut === 0 && cutUndo.bubbles === 0 && cutUndo.stickers === 1 && cutUndo.decorated === false, JSON.stringify({ cut1, cutUndo }));
  check(`${tag()} 교사 말풍선 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanTcBubble), scanDetail(scanTcBubble));

  // 다시 말풍선 넣기 → 캔버스에서 스티커를 눌러 떼기 → 되돌리기로 되살리기
  await page.locator('[data-testid=teacher-step2-tab-bubble]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-bubble-hello]').click();
  await sleep(300);
  const tapSticker = async () => {
    const pt = await q(page, () => {
      const h = window.__MT_TEACHER__;
      const p = h.stickerPoint(0);
      const cv = document.querySelector('[data-testid=teacher-canvas]').getBoundingClientRect();
      return p ? { x: cv.left + (p.x / h.fw) * cv.width, y: cv.top + (p.y / h.fh) * cv.height } : null;
    });
    if (!pt) return false;
    await page.mouse.click(pt.x, pt.y);
    await sleep(350);
    return true;
  };
  const tapped = await tapSticker();
  const afterTap = await q(page, () => { const s = window.__MT_TEACHER__.getState(); return { stickers: s.stickerCount, decorated: s.decorated, block: document.querySelector('[data-testid=teacher-block-hint]')?.textContent?.trim() ?? '' }; });
  await page.locator('[data-testid=teacher-undo-btn]').click();
  await sleep(350);
  const afterUndo2 = await q(page, () => { const s = window.__MT_TEACHER__.getState(); return { stickers: s.stickerCount, bubbles: s.bubbleCount, decorated: s.decorated }; });
  check(`${tag()} 교사 장면 — 캔버스의 스티커를 누르면 떨어지고 되돌리기로 다시 붙는다`, tapped && afterTap.stickers === 0 && afterTap.decorated === false && afterTap.block === '스티커와 말풍선을 넣어' && afterUndo2.stickers === 1 && afterUndo2.bubbles === 1 && afterUndo2.decorated === true, JSON.stringify({ tapped, afterTap, afterUndo2 }));
  await shot(page, '24-teacher-2-decorated.png');
  const scanTc2b = await scanButtons(page, '.teacher-v2');
  check(`${tag()} 교사 2단계 꾸민 뒤 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanTc2b), scanDetail(scanTc2b));

  // 다음 → 3단계 표지
  await page.locator('[data-testid=teacher-step-next-2]').click();
  await sleep(800);
  await shot(page, '25-teacher-3.png');
  const tc3 = await q(page, () => {
    const qq = (s) => document.querySelector(s);
    const vis = (s) => { const el = qq(s); return !!el && !!el.offsetParent; };
    return {
      step: qq('[data-testid=teacher-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.teacher-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      covers: document.querySelectorAll('[data-testid^=teacher-cover-]').length,
      coverOn: vis('[data-testid=teacher-cover-linen]'), title: vis('[data-testid=teacher-title-1]'), ribbon: vis('[data-testid=teacher-ribbon-red]'), coverSticker: vis('[data-testid=teacher-cover-sticker-none]'),
      block: qq('[data-testid=teacher-block-hint]')?.textContent?.trim() ?? '',
      complete: qq('[data-testid=teacher-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanTc3 = await scanButtons(page, '.teacher-v2');
  check(`${tag()} 교사 3단계 — 표지/제목/리본/표지 스티커 탭 중 표지만 · 조건 다 맞아 막힘 문장 없음`, tc3.step === '3' && tc3.tabs.join('/') === '표지/제목/리본/표지 스티커' && tc3.covers === 3 && tc3.coverOn && !tc3.title && !tc3.ribbon && !tc3.coverSticker && tc3.block === '' && /반짝 동화 완성/.test(tc3.complete), JSON.stringify(tc3));
  check(`${tag()} 교사 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanTc3), scanDetail(scanTc3));

  await page.locator('[data-testid=teacher-tab-cover]').click();
  await sleep(200);
  await page.locator('[data-testid=teacher-cover-gold]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-tab-title]').click();
  await sleep(300);
  await shot(page, '25b-teacher-3-cover.png');
  const scanTcTitle = await scanButtons(page, '.teacher-v2');
  await page.locator('[data-testid=teacher-title-1]').click();
  await sleep(200);
  await page.locator('[data-testid=teacher-tab-ribbon]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-ribbon-mint]').click();
  await sleep(200);
  await page.locator('[data-testid=teacher-tab-coverSticker]').click();
  await sleep(250);
  await page.locator('[data-testid=teacher-cover-sticker-star]').click();
  await sleep(300);
  const tc3b = await q(page, () => { const s = window.__MT_TEACHER__.getState(); return { cover: s.cover, titleIdx: s.titleIdx, ribbon: s.ribbon, coverSticker: s.coverSticker, title: s.title }; });
  check(`${tag()} 교사 표지 — 표지 스타일·제목 카드·책등 리본·표지 스티커를 고른다`, tc3b.cover === 'gold' && tc3b.titleIdx === 1 && tc3b.ribbon === 'mint' && tc3b.coverSticker === 'star' && tc3b.title.length > 0, JSON.stringify(tc3b));
  check(`${tag()} 교사 제목 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanTcTitle), scanDetail(scanTcTitle));

  await page.locator('[data-testid=teacher-complete-btn]').click();
  await sleep(900);
  await shot(page, '26-teacher-result.png');
  const tcRes = await q(page, () => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]'), met: document.querySelectorAll('[data-testid=result-checks] li.ok').length, no: document.querySelectorAll('[data-testid=result-checks] li.no').length }));
  check(`${tag()} 교사 반짝 동화 완성 — 결과 창이 열리고 주문 조건이 모두 맞았다`, tcRes.result && tcRes.save && tcRes.met >= 2 && tcRes.no === 0, JSON.stringify(tcRes));
  await page.locator('[data-testid=result-edit-close-btn]').click();
  await sleep(400);
  await leave(page);
  mark('교사');

  // ══════════════════════════════════════════════════════════
  // 5) 10개 직업 전체 결과창(WorkResultModal) 회귀 스모크
  // ══════════════════════════════════════════════════════════
  const JOBS = [
    { id: 'baker', screen: 'baker-screen', more: 'baker-more-btn', quick: 'baker-quick-btn', complete: 'baker-complete-btn' },
    { id: 'florist', screen: 'florist-screen', more: 'flo-more-btn', quick: 'flo-quick-btn', complete: 'flo-complete-btn' },
    { id: 'vet', screen: 'vet-screen', more: 'vet-more-btn', quick: 'vet-quick-btn', complete: 'vet-complete-btn' },
    { id: 'fashion', screen: 'fashion-screen', more: 'fashion-more-btn', quick: 'fa-quick-btn', complete: 'fa-complete-btn' },
    { id: 'artist', screen: 'artist-screen', more: 'artist-more-btn', quick: 'artist-quick-btn', complete: 'artist-complete-btn' },
    { id: 'farmer', screen: 'farmer-screen', more: 'farmer-more-btn', quick: 'farmer-quick-btn', complete: 'farmer-complete-btn' },
    { id: 'composer', screen: 'composer-screen', more: 'composer-more-btn', quick: 'composer-quick-btn', complete: 'composer-complete-btn' },
    { id: 'stargazer', screen: 'stargazer-screen', more: 'stargazer-more-btn', quick: 'stargazer-quick-btn', complete: 'stargazer-complete-btn' },
    { id: 'teacher', screen: 'teacher-screen', more: 'teacher-more-btn', quick: 'teacher-quick-btn', complete: 'teacher-complete-btn' },
    { id: 'hotelier', screen: 'hotelier-screen', more: 'hotelier-more-btn', quick: 'hotelier-quick-btn', complete: 'hotelier-complete-btn' },
  ];
  for (const job of JOBS) {
    setStage(`smoke-${job.id}`);
    try {
      await page.evaluate((j) => window.__MY_TOWN__.getState().openBaker('free', null, j), job.id);
      await page.waitForSelector(`[data-testid=${job.screen}]`, { timeout: 20000 });
      await sleep(1500);
      let opened = false;
      for (let k = 0; k < 9 && !opened; k++) {
        opened = await q(page, () => !!document.querySelector('[data-testid=result-modal]'));
        if (opened) break;
        const moreLoc = page.locator(`[data-testid=${job.more}]`);
        if (await moreLoc.count()) {
          await moreLoc.first().click();
          await sleep(260);
          const quickLoc = page.locator(`[data-testid=${job.quick}]`);
          if (await quickLoc.count()) {
            await quickLoc.first().click();
            await sleep(780);
          } else {
            await moreLoc.first().click();
            await sleep(160);
          }
        }
        opened = await q(page, () => !!document.querySelector('[data-testid=result-modal]'));
        if (opened) break;
        const compLoc = page.locator(`[data-testid=${job.complete}]`);
        if (await compLoc.count()) {
          const enabled = await compLoc.first().isEnabled().catch(() => false);
          if (enabled) {
            await compLoc.first().click();
            await sleep(800);
          }
        }
      }
      const res = await q(page, () => {
        const m = document.querySelector('[data-testid=result-modal]');
        if (!m) return null;
        const body = m.querySelector('.modal-body');
        const prev = m.querySelector('[data-testid=result-preview-stage]');
        const pb = prev?.getBoundingClientRect(), mb = body?.getBoundingClientRect();
        return { ratio: pb && mb ? Math.round((pb.width / mb.width) * 100) / 100 : 0, save: !!m.querySelector('[data-testid=save-work-btn]'), title: m.querySelector('.modal-title')?.textContent?.trim() ?? '' };
      });
      check(`${tag()} 결과창 스모크 ${job.id} — 자유 창작 완성 → 결과 모달(미리보기 ≥ 50% · 저장 버튼)`, !!res && res.ratio >= 0.5 && res.save, JSON.stringify(res));
      await shot(page, `50-result-${job.id}.png`);
      const editClose = page.locator('[data-testid=result-edit-close-btn]');
      if (await editClose.count()) { await editClose.first().click(); await sleep(300); }
      await leave(page);
    } catch (e) {
      check(`${tag()} 결과창 스모크 ${job.id}`, false, `EXCEPTION: ${String(e).slice(0, 260)}`);
      await leave(page).catch(() => {});
    }
  }

  mark('스모크 끝');
  await ctx.close();
}

for (const [Wd, Hd] of RESLIST) {
  try {
    await runRes(Wd, Hd);
  } catch (e) {
    check(`${Wd}×${Hd} 실행`, false, `EXCEPTION: ${String(e).slice(0, 400)}`);
  }
}

await browser.close();
server.kill();

console.log('\n══════ 콘솔·페이지 오류 ══════');
let cleanErrors = 0;
for (const k of Object.keys(errorsByStage)) {
  const n = errorsByStage[k].length;
  cleanErrors += n;
  console.log(`  [${k}] ${n}건 ${errorsByStage[k].slice(0, 2).map((x) => x.slice(0, 110)).join(' | ')}`);
}
check('콘솔·페이지 오류 0', cleanErrors === 0, `errors=${cleanErrors}`);
const passed = results.filter((r) => r.ok).length;
console.log(`\n══════ 결과: ${passed}/${results.length} 통과 ══════`);
for (const r of results.filter((x) => !x.ok)) console.log(`  ✗ ${r.name} — ${r.detail}`);
const suffix = RES_FILTER ? `-${RES_FILTER.map((r) => `${r[0]}x${r[1]}`).join('_')}` : '-all';
fs.writeFileSync(path.join(OUT_ROOT, `verify${suffix}.json`), JSON.stringify({ at: new Date().toISOString(), build: buildInfo, results, errorsByStage }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
