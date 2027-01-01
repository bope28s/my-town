/**
 * v2.0 화면 정리 배치2 — 실화면 검증 + 스크린샷 (Playwright)
 *  대상: 화실(.artist-v2) · 농부(.farmer-v2) · 작곡가(.composer-v2)
 *
 * 산출물: screenshots/v2-batch2/<해상도>/*.png
 *  01-interior-<job> · 03-artist-1 · 03b-artist-order · 04-artist-1-shape · 05-artist-2 · 05b-artist-2-texture ·
 *  06-artist-3 · 06b-artist-result · 07-artist-pottery-1 · 08-artist-pottery-2 · 09-artist-pottery-3 ·
 *  10-farmer-1 · 10b-farmer-order · 11-farmer-1-planted · 12-farmer-1-cross · 13-farmer-2 · 14-farmer-2-solved ·
 *  15-farmer-3 · 16-farmer-3-ribbon · 17-farmer-3-species · 18-farmer-missing ·
 *  20-composer-1 · 20b-composer-order · 21-composer-1-mood · 22-composer-2 · 23-composer-2-notes ·
 *  24-composer-3 · 25-composer-3-sticker · 26-composer-3-placed · 27-composer-3-seal · 28-composer-result ·
 *  30-<job>-free-result
 *
 * 실행(빌드 후):
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *     RES=844x390 node scripts/v2-0_batch2_verify.mjs
 *   RES 미지정 시 667x320 · 844x390 · 1280x800 전부
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-batch2');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4496);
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
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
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
const scanButtons = (page) => page.evaluate(() => {
  const root = document.querySelector('.artist-v2, .farmer-v2, .composer-v2');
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
    }
    if (!inScroller && (b.left < -1 || b.right > Wd + 1 || b.top < -1 || b.bottom > Hd + 1)) offscreen.push(`${label} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}]`);
  }
  // 칩 안의 이름 조각도 잘리지 않았는지
  for (const el of root.querySelectorAll('.v2-pick-name, .v2-pick-sub, .v2-tray-tab, .v2-block-hint, .v2-order-chip, .v2-tray-note, .v2-tray-readout, .v2-tray-label, .v2-tray-guide, .v2-stage-chip, .v2-speech, .v2-block-pill')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue;
    if (el.scrollWidth > el.clientWidth + 1) clipped.push(`text "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20)}" ${el.scrollWidth}>${el.clientWidth}`);
  }
  const txt = root.innerText || '';
  const emoji = (txt.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu) || []);
  const removed = ['나의 상상', '무엇이든', '자유 창작', '아직 텅 빈'].filter((w) => txt.includes(w));
  return { n: sels.length, small, clipped, offscreen, emoji: [...new Set(emoji)], removed };
});
const scanOk = (s) => !s.error && s.small.length === 0 && s.clipped.length === 0 && s.offscreen.length === 0 && s.emoji.length === 0 && s.removed.length === 0;
const scanDetail = (s) => JSON.stringify({ n: s.n, small: s.small, clipped: s.clipped, off: s.offscreen, emoji: s.emoji, removed: s.removed });

const ALL_SHOPS = [
  ['p1', 'baker', '단짝 빵집'], ['p2', 'florist', '봄봄 꽃집'], ['p3', 'vet', '토리 동물병원'], ['p4', 'fashion', '꿈꾸는 부티크'],
  ['p6', 'artist', '알록 화실'], ['p5', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실'], ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'], ['p8', 'hotelier', '구름 호텔'],
];
const SHOP_NAME = { artist: '알록 화실', farmer: '햇살 농장', composer: '별빛 음악실' };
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
  await sleep(900);
  await goVillage(page);
};

async function runRes(Wd, Hd) {
  W = Wd; H = Hd;
  OUT = path.join(OUT_ROOT, `${Wd}x${Hd}`);
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`\n══════ ${Wd}×${Hd} ══════`);
  const { ctx, page, setStage } = await openCtx(Wd, Hd);

  setStage('boot');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  const built = await buildShops(page, ALL_SHOPS);
  check(`${tag()} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);

  // 타이틀 버전 표기 v2.0 · <hash>
  await page.evaluate(() => window.__MY_TOWN__.getState().backToTitle?.());
  await sleep(900);
  const buildTxt = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${tag()} 타이틀 버전 두 자리 규칙 v2.0 · <shortHash>`, /^v2\.0 · [0-9a-f]{7}$/.test(buildTxt), buildTxt);
  await page.evaluate(() => window.__MY_TOWN__.getState().continueSlot?.() ?? null).catch(() => {});
  if (!(await page.locator('[data-testid=village-screen]').count())) {
    await page.locator('[data-testid=title-continue-btn]').click().catch(() => {});
    await sleep(400);
    await page.locator('[data-testid=slot-1]').click().catch(() => {});
    await sleep(1200);
  }
  if (!(await page.locator('[data-testid=village-screen]').count())) {
    await page.evaluate(() => window.__MY_TOWN__.getState().enterVillage?.());
    await sleep(900);
  }

  // ── 1) 실내 3곳 (사용자 가게 이름 확인) ──
  for (const job of ['artist', 'farmer', 'composer']) {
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
  // 2) 화실 (주문 모드 — 회화) → 단계 1·2·3 → 결과
  // ══════════════════════════════════════════════════════════
  setStage('artist');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'artist'));
  await page.waitForSelector('[data-testid=artist-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '03-artist-1.png');
  const ar1 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      cls: q('[data-testid=artist-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=artist-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.artist-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.artist-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: q('[data-testid=artist-undo-btn]')?.disabled,
      more: !!q('[data-testid=artist-more-btn]')?.offsetParent,
      orderChip: q('[data-testid=artist-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.artist-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      trackPanel: vis('[data-testid=artist-track-paint]') && vis('[data-testid=artist-track-pottery]'),
      speech: q('[data-testid=artist-speech]')?.innerText?.trim() ?? '',
      summary: q('[data-testid=artist-summary]')?.innerText?.trim() ?? '',
      tools: !!q('[data-testid=artist-tools]')?.offsetParent,
    };
  });
  const scanAr1 = await scanButtons(page);
  check(`${tag()} 화실 1단계 — 왼쪽 패널 없음 · [← 알록 화실]·단계 3개 한 줄·되돌리기(처음엔 꺼짐)·더보기`, ar1.cls.includes('artist-v2') && !ar1.orderPanel && ar1.back === '알록 화실' && ar1.steps.length === 3 && ar1.stepRow === 1 && ar1.undoDisabled === true && ar1.more && ar1.tools, JSON.stringify({ back: ar1.back, steps: ar1.steps, row: ar1.stepRow, undo: ar1.undoDisabled }));
  check(`${tag()} 화실 1단계 — 주문 칩 + 트레이에 '종류/모양 틀/크기' 탭 중 종류만 펼침 + 짧은 안내`, / \d\/\d$/.test(ar1.orderChip) && ar1.tabs.join('/') === '종류/모양 틀/크기' && ar1.trackPanel && ar1.speech.length > 0 && ar1.speech.length <= 18, JSON.stringify(ar1).slice(0, 260));
  check(`${tag()} 화실 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지/삭제 문구 없음`, scanOk(scanAr1), scanDetail(scanAr1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=artist-order-chip]').click();
  await sleep(400);
  await shot(page, '03b-artist-order.png');
  const arOrder = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=artist-order-modal]'), n: document.querySelectorAll('[data-testid=artist-order-modal] .cond-item').length }));
  check(`${tag()} 화실 주문 칩 → 전체 주문 보기 모달`, arOrder.open && arOrder.n >= 1, JSON.stringify(arOrder));
  await page.locator('[data-testid=artist-order-close]').click();
  await sleep(300);

  // 모양 틀 탭 → 구름 스텐실 놓기
  await page.locator('[data-testid=artist-tab-shape]').click();
  await sleep(300);
  await shot(page, '04-artist-1-shape.png');
  const scanShape = await scanButtons(page);
  check(`${tag()} 화실 모양 틀 탭 — 스텐실 6종 버튼 ≥44×44 · 잘림 0`, scanOk(scanShape), scanDetail(scanShape));
  await page.locator('[data-testid=art-shape-cloud]').click();
  await sleep(350);
  const arAfterShape = await page.evaluate(() => ({ stencils: window.__MT_ARTIST__.getState().stencils.length, undoDisabled: document.querySelector('[data-testid=artist-undo-btn]')?.disabled, block: document.querySelector('[data-testid=artist-block-hint]')?.textContent?.trim() ?? '' }));
  check(`${tag()} 화실 — 구름 스텐실을 놓으면 되돌리기가 켜지고 막힘 문장이 사라진다`, arAfterShape.stencils === 1 && arAfterShape.undoDisabled === false && arAfterShape.block === '', JSON.stringify(arAfterShape));

  // 다음 → 2단계 (색 섞기·채우기)
  await page.locator('[data-testid=artist-step-next]').click();
  await sleep(600);
  await shot(page, '05-artist-2.png');
  const ar2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      step: q('[data-testid=artist-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.artist-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      pigA: vis('[data-testid=art-pig-a-blue]'), pigB: vis('[data-testid=art-pig-b-white]'), fillAll: vis('[data-testid=art-fill-all-btn]'),
      block: q('[data-testid=artist-block-hint]')?.textContent?.trim() ?? '',
    };
  });
  const scanAr2 = await scanButtons(page);
  check(`${tag()} 화실 2단계 — '물감 A/물감 B/질감·파츠' 중 물감 A만 펼침 · 막힘 문장 '스텐실 하나 더 채워'`, ar2.step === '2' && ar2.tabs.join('/') === '물감 A/물감 B/질감·파츠' && ar2.pigA && !ar2.pigB && !ar2.fillAll && /스텐실 .*채워/.test(ar2.block), JSON.stringify(ar2));
  check(`${tag()} 화실 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanAr2), scanDetail(scanAr2));

  // 물감 B 탭 — 섞은 색 미리보기 + 되돌리기(섞기 비율까지 함께 되돌림)
  await page.locator('[data-testid=artist-tab-pigB]').click();
  await sleep(300);
  const mixBefore = await page.evaluate(() => ({ mix: window.__MT_ARTIST__.getState().mix, name: document.querySelector('[data-testid=art-mix-name]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  await page.locator('[data-testid=art-mix-plus]').click();
  await sleep(200);
  const mixAfter = await page.evaluate(() => window.__MT_ARTIST__.getState().mix);
  await page.locator('[data-testid=artist-undo-btn]').click();
  await sleep(250);
  const mixUndo = await page.evaluate(() => ({ mix: window.__MT_ARTIST__.getState().mix, stencils: window.__MT_ARTIST__.getState().stencils.length }));
  check(`${tag()} 화실 물감 B 탭 — 섞은 색 '하늘' · + 로 비율이 오르고 되돌리기로 섞기·스텐실이 함께 되돌아간다`, mixBefore.name.includes('하늘') && mixAfter === Math.min(100, mixBefore.mix + 10) && mixUndo.mix === mixBefore.mix && mixUndo.stencils === 1, JSON.stringify({ mixBefore, mixAfter, mixUndo }));

  // 질감·파츠 탭 → 모두 채우기 → 막힘 문장 사라짐
  await page.locator('[data-testid=artist-tab-texture]').click();
  await sleep(300);
  await page.locator('[data-testid=art-fill-all-btn]').click();
  await sleep(350);
  await shot(page, '05b-artist-2-texture.png');
  const scanTxt = await scanButtons(page);
  const arFilled = await page.evaluate(() => ({ filled: window.__MT_ARTIST__.getState().filledCount, block: document.querySelector('[data-testid=artist-block-hint]')?.textContent?.trim() ?? '' }));
  check(`${tag()} 화실 질감·파츠 탭 — 모두 채우면 스텐실이 하늘빛으로 차고 막힘 문장이 사라진다`, arFilled.filled === 1 && arFilled.block === '', JSON.stringify(arFilled));
  check(`${tag()} 화실 질감·파츠 탭 — 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanTxt), scanDetail(scanTxt));

  // 다음 → 3단계 (액자·사인)
  await page.locator('[data-testid=artist-step-next-2]').click();
  await sleep(800);
  await shot(page, '06-artist-3.png');
  const ar3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      step: q('[data-testid=artist-screen]')?.getAttribute('data-step'),
      surprise: q('[data-testid=art-surprise-title]')?.innerText?.trim() ?? '',
      tabs: [...document.querySelectorAll('.artist-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      frame: vis('[data-testid=art-frame-wood]'), seal: vis('[data-testid=art-seal-heart]'),
      block: q('[data-testid=artist-block-hint]')?.textContent?.trim() ?? '',
      complete: q('[data-testid=artist-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanAr3 = await scanButtons(page);
  check(`${tag()} 화실 3단계 — 서프라이즈 한 줄 띠 · 액자/사인 탭 중 액자만 · 조건 다 맞아 막힘 문장 없음`, ar3.step === '3' && ar3.surprise.length > 0 && ar3.tabs.join('/') === '액자/사인' && ar3.frame && !ar3.seal && ar3.block === '' && /작품 완성/.test(ar3.complete), JSON.stringify(ar3));
  check(`${tag()} 화실 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanAr3), scanDetail(scanAr3));

  await page.locator('[data-testid=artist-complete-btn]').click();
  await sleep(900);
  await shot(page, '06b-artist-result.png');
  const arRes = await page.evaluate(() => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]') }));
  check(`${tag()} 화실 주문 완성 — 조건을 다 채워 결과 창이 열린다`, arRes.result && arRes.save, JSON.stringify(arRes));
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 3) 화실 도자기(자유 창작) — 물레·유약·가마 반전·완성 흐름
  // ══════════════════════════════════════════════════════════
  setStage('artist-pottery');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'artist'));
  await page.waitForSelector('[data-testid=artist-screen]', { timeout: 20000 });
  await sleep(1900);
  await page.locator('[data-testid=artist-track-pottery]').click();
  await sleep(400);
  await page.locator('[data-testid=artist-tab-form]').click();
  await sleep(300);
  await page.locator('[data-testid=art-form-vase]').click();
  await sleep(200);
  await page.locator('[data-testid=artist-tab-shape]').click();
  await sleep(300);
  await page.locator('[data-testid=art-height-plus]').click();
  await sleep(250);
  await shot(page, '07-artist-pottery-1.png');
  const scanPo1 = await scanButtons(page);
  const po1 = await page.evaluate(() => ({ track: window.__MT_ARTIST__.getState().track, form: window.__MT_ARTIST__.getState().pottery.form, height: document.querySelector('[data-testid=art-height-value]')?.textContent?.trim(), silhouette: document.querySelector('[data-testid=art-silhouette]')?.innerText?.trim() ?? '' }));
  check(`${tag()} 화실 도자기 1단계 — 물레 모양(화병)·높이 비율 버튼이 동작한다`, po1.track === 'pottery' && po1.form === 'vase' && po1.height === '70' && po1.silhouette.length > 0, JSON.stringify(po1));
  check(`${tag()} 화실 도자기 1단계 — 버튼 ≥44×44(비율 −/+ 포함) · 잘림 0`, scanOk(scanPo1), scanDetail(scanPo1));

  await page.locator('[data-testid=artist-step-next]').click();
  await sleep(600);
  await page.locator('[data-testid=artist-tab-glazeB]').click();
  await sleep(300);
  await page.locator('[data-testid=art-glaze2-night]').click();
  await sleep(200);
  await page.locator('[data-testid=artist-tab-pattern]').click();
  await sleep(300);
  await page.locator('[data-testid=art-pattern-star]').click();
  await sleep(300);
  await shot(page, '08-artist-pottery-2.png');
  const scanPo2 = await scanButtons(page);
  const po2 = await page.evaluate(() => { const s = window.__MT_ARTIST__.getState(); return { step: s.step, glaze: s.pottery.glaze, glaze2: s.pottery.glaze2, pattern: s.pottery.pattern }; });
  check(`${tag()} 화실 도자기 2단계 — 유약 1/유약 2/문양 탭으로 밤빛 유약·별 문양을 고른다`, po2.step === 2 && po2.glaze2 === 'night' && po2.pattern === 'star', JSON.stringify(po2));
  check(`${tag()} 화실 도자기 2단계 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanPo2), scanDetail(scanPo2));

  await page.locator('[data-testid=artist-step-next-2]').click();
  await sleep(1400);
  await shot(page, '09-artist-pottery-3.png');
  const scanPo3 = await scanButtons(page);
  const po3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      step: q('[data-testid=artist-screen]')?.getAttribute('data-step'),
      kilnOpen: window.__MT_ARTIST__.getState().kilnOpen,
      firedCard: !!q('[data-testid=art-fired-card]')?.offsetParent,
      firedName: q('[data-testid=art-fired-name]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.artist-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      kilnImg: q('[data-testid=art-kiln] img')?.getAttribute('src') ?? '',
    };
  });
  check(`${tag()} 화실 도자기 3단계 — 가마 문이 열리고 반전 유약(은하수) 카드가 뜬다`, po3.step === '3' && po3.kilnOpen && po3.firedCard && po3.firedName.includes('가마 반전') && po3.tabs.join('/') === '가마 결과/사인' && /kiln-open/.test(po3.kilnImg), JSON.stringify(po3));
  check(`${tag()} 화실 도자기 3단계 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanPo3), scanDetail(scanPo3));

  await page.locator('[data-testid=artist-complete-btn]').click();
  await sleep(900);
  const poRes = await page.evaluate(() => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]') }));
  check(`${tag()} 화실 도자기 완성 — 자유 창작 결과 창이 열린다`, poRes.result && poRes.save, JSON.stringify(poRes));
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 4) 농부 (주문 모드) — 심기 → 물길 퍼즐 → 수확·바구니
  // ══════════════════════════════════════════════════════════
  setStage('farmer');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'farmer'));
  await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '10-farmer-1.png');
  const fm1 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    const stage = q('[data-testid=farmer-stage]')?.getBoundingClientRect();
    const board = q('[data-testid=farmer-board]')?.getBoundingClientRect();
    const topRow = [...document.querySelectorAll('.farmer-v2 .v2-stage-top > *, .farmer-v2 .v2-top-chips button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const cells = [...document.querySelectorAll('[data-testid^=farmer-cell-]')].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    const overlap = topRow.filter((r) => r.width > 0 && r.height > 0 && board && !(r.right <= board.left || r.left >= board.right || r.bottom <= board.top || r.top >= board.bottom));
    const topRowBottom = Math.max(0, ...topRow.map((r) => r.bottom));
    return {
      cls: q('[data-testid=farmer-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=farmer-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.farmer-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.farmer-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: q('[data-testid=farmer-undo-btn]')?.disabled,
      more: !!q('[data-testid=farmer-more-btn]')?.offsetParent,
      orderChip: q('[data-testid=farmer-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.farmer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      seedA: vis('[data-testid=farmer-parentA-strawberry]'), seedB: vis('[data-testid=farmer-parentB-tomato]'), grid: vis('[data-testid=farmer-grid-g43]'),
      speech: q('[data-testid=farmer-speech]')?.innerText?.trim() ?? '',
      boardW: Math.round(board?.width ?? 0), boardH: Math.round(board?.height ?? 0), boardTop: Math.round(board?.top ?? 0),
      stageTop: Math.round(stage?.top ?? 0), stageH: Math.round(stage?.height ?? 0), stageBottom: Math.round(stage?.bottom ?? 0),
      topRowBottom: Math.round(topRowBottom),
      topOverlap: overlap.length,
      minCell: Math.min(...cells.map((c) => Math.min(c.w, c.h))),
      toolBadge: q('[data-testid=farmer-tool-badge]')?.innerText?.trim() ?? '',
    };
  });
  const scanFm1 = await scanButtons(page);
  check(`${tag()} 농부 1단계 — 왼쪽 패널 없음 · [← 햇살 농장]·단계 3개 한 줄·되돌리기·더보기`, fm1.cls.includes('farmer-v2') && !fm1.orderPanel && fm1.back === '햇살 농장' && fm1.steps.length === 3 && fm1.stepRow === 1 && fm1.undoDisabled === true && fm1.more, JSON.stringify({ back: fm1.back, steps: fm1.steps }));
  check(`${tag()} 농부 1단계 — 주문 칩 + 트레이 '밭 크기/씨앗 ①/씨앗 ②/교배 카드' 중 씨앗 ①만 펼침`, / \d\/\d$/.test(fm1.orderChip) && fm1.tabs.join('/') === '밭 크기/씨앗 ①/씨앗 ②/교배 카드' && fm1.seedA && !fm1.seedB && !fm1.grid && fm1.speech.length > 0 && fm1.speech.length <= 18, JSON.stringify({ chip: fm1.orderChip, tabs: fm1.tabs, speech: fm1.speech }));
  check(`${tag()} 농부 1단계 — 4×3 밭 판이 무대 안에 있고 위 칩·안내와 겹치지 않는다`, fm1.topOverlap === 0 && fm1.boardTop >= fm1.stageTop && fm1.boardTop + fm1.boardH <= fm1.stageBottom + 1 && fm1.minCell >= 24, JSON.stringify({ boardTop: fm1.boardTop, topRowBottom: fm1.topRowBottom, topOverlap: fm1.topOverlap, boardH: fm1.boardH, stageTop: fm1.stageTop, stageBottom: fm1.stageBottom, minCell: fm1.minCell }));
  check(`${tag()} 농부 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지 없음`, scanOk(scanFm1), scanDetail(scanFm1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=farmer-order-chip]').click();
  await sleep(400);
  await shot(page, '10b-farmer-order.png');
  const fmOrder = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=farmer-order-modal]'), n: document.querySelectorAll('[data-testid=farmer-order-modal] .cond-item').length }));
  check(`${tag()} 농부 주문 칩 → 전체 주문 보기 모달`, fmOrder.open && fmOrder.n >= 1, JSON.stringify(fmOrder));
  await page.locator('[data-testid=farmer-order-close]').click();
  await sleep(300);

  // 밭 칸을 눌러 씨앗 심기 (모두 심으면 다음이 열림)
  const plotIdx = await page.evaluate(() => window.__MT_FARMER__.getState().tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0));
  for (const idx of plotIdx) {
    await page.locator(`[data-testid=farmer-cell-${idx}]`).click();
    await sleep(250);
  }
  await shot(page, '11-farmer-1-planted.png');
  const fmPlanted = await page.evaluate(() => ({ planted: window.__MT_FARMER__.getState().planted, plots: window.__MT_FARMER__.getState().plots, block: document.querySelector('[data-testid=farmer-block-hint]')?.textContent?.trim() ?? '' }));
  check(`${tag()} 농부 — 밭 칸을 눌러 모두 심으면 막힘 문장이 사라진다`, fmPlanted.planted === fmPlanted.plots && fmPlanted.plots >= 2 && fmPlanted.block === '', JSON.stringify(fmPlanted));

  // 교배 카드 탭
  await page.locator('[data-testid=farmer-tab-cross]').click();
  await sleep(350);
  await shot(page, '12-farmer-1-cross.png');
  const scanCross = await scanButtons(page);
  const fmCross = await page.evaluate(() => ({ memo: !!document.querySelector('[data-testid=farmer-memo-card]')?.offsetParent, name: document.querySelector('[data-testid=farmer-cross-name]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${tag()} 농부 교배 카드 탭 — ①+② → 결과 미리보기와 이름이 보인다`, fmCross.memo && fmCross.name.length > 0, JSON.stringify(fmCross));
  check(`${tag()} 농부 교배 카드 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanCross), scanDetail(scanCross));

  // 다음 → 2단계 물길 퍼즐
  await page.locator('[data-testid=farmer-step-next]').click();
  await sleep(700);
  await shot(page, '13-farmer-2.png');
  const fm2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const stage = q('[data-testid=farmer-stage]')?.getBoundingClientRect();
    const board = q('[data-testid=farmer-board]')?.getBoundingClientRect();
    const topRowRects = [...document.querySelectorAll('.farmer-v2 .v2-stage-top > *, .farmer-v2 .v2-top-chips button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const topRow = topRowRects.map((r) => r.bottom);
    const overlapN = topRowRects.filter((r) => r.width > 0 && r.height > 0 && board && !(r.right <= board.left || r.left >= board.right || r.bottom <= board.top || r.top >= board.bottom)).length;
    const cells = [...document.querySelectorAll('[data-testid^=farmer-cell-]')];
    let minHit = 99;
    for (const el of cells) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const top = document.elementFromPoint(cx, cy);
      if (!top || !(top === el || el.contains(top))) minHit = 0;
      minHit = Math.min(minHit, Math.round(Math.min(r.width, r.height)));
    }
    return {
      step: q('[data-testid=farmer-screen]')?.getAttribute('data-step'),
      staticLabel: q('.farmer-v2 .v2-tray-tabs.v2-tray-static')?.innerText?.trim() ?? '',
      water: q('[data-testid=farmer-water-status]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      pest: q('[data-testid=farmer-pest-status]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      shuffle: !!q('[data-testid=farmer-shuffle-btn]')?.offsetParent,
      block: q('[data-testid=farmer-block-hint]')?.textContent?.trim() ?? '',
      nextDisabled: q('[data-testid=farmer-step-next-2]')?.disabled,
      boardTop: Math.round(board?.top ?? 0), boardH: Math.round(board?.height ?? 0), stageTop: Math.round(stage?.top ?? 0),
      topRowBottom: Math.round(Math.max(...topRow)), topOverlap: overlapN, stageBottom: Math.round(stage?.bottom ?? 0), minHit,
      cells: cells.length,
    };
  });
  const scanFm2 = await scanButtons(page);
  check(`${tag()} 농부 2단계 물길 퍼즐 — 물길/해충 상태 칩·다시 섞기·막힘 문장, 다음은 잠김`, fm2.step === '2' && /물길 퍼즐/.test(fm2.staticLabel) && /물이 닿은 밭 \d\/\d/.test(fm2.water) && /남은 해충 \d/.test(fm2.pest) && fm2.shuffle && fm2.block.length > 0 && fm2.nextDisabled === true, JSON.stringify(fm2).slice(0, 300));
  check(`${tag()} 농부 2단계 — 밭 판이 무대 안에 있고 위 칩·안내와 겹치지 않으며 모든 칸을 누를 수 있다`, fm2.topOverlap === 0 && fm2.boardTop >= fm2.stageTop && fm2.boardTop + fm2.boardH <= fm2.stageBottom + 1 && fm2.minHit >= 24, JSON.stringify({ boardTop: fm2.boardTop, topRowBottom: fm2.topRowBottom, topOverlap: fm2.topOverlap, boardH: fm2.boardH, stageBottom: fm2.stageBottom, minHit: fm2.minHit }));
  check(`${tag()} 농부 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanFm2), scanDetail(scanFm2));

  // 해충 정리 → 관 회전 → 물길 완성
  const solve = await page.evaluate(() => {
    const s = window.__MT_FARMER__.getState();
    return { tiles: s.tiles.map((t, i) => ({ i, kind: t.kind, rot: t.rot ?? 0, pest: !!t.pest })), rots: s.solutionRots };
  });
  for (const t of solve.tiles) {
    if (t.kind === 'pipe' && t.pest) {
      await page.locator(`[data-testid=farmer-cell-${t.i}]`).click();
      await sleep(160);
    }
  }
  for (const t of solve.tiles) {
    if (t.kind !== 'pipe') continue;
    const need = Number(solve.rots[t.i] ?? 0);
    const clicks = (need - t.rot + 4) % 4;
    for (let k = 0; k < clicks; k++) {
      await page.locator(`[data-testid=farmer-cell-${t.i}]`).click();
      await sleep(150);
    }
  }
  await sleep(500);
  await shot(page, '14-farmer-2-solved.png');
  const scanSolved = await scanButtons(page);
  const fmSolved = await page.evaluate(() => ({ solved: window.__MT_FARMER__.getState().solved, block: document.querySelector('[data-testid=farmer-block-hint]')?.textContent?.trim() ?? '', nextDisabled: document.querySelector('[data-testid=farmer-step-next-2]')?.disabled, water: document.querySelector('[data-testid=farmer-water-status]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${tag()} 농부 물길 완성 — 해충을 정리하고 관을 돌리면 모든 밭에 물이 닿고 다음이 열린다`, fmSolved.solved === true && fmSolved.block === '' && fmSolved.nextDisabled === false, JSON.stringify(fmSolved));
  check(`${tag()} 농부 물길 완성 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSolved), scanDetail(scanSolved));

  // 다음 → 3단계 개화·수확
  await page.locator('[data-testid=farmer-step-next-2]').click();
  await sleep(2300);
  await shot(page, '15-farmer-3.png');
  const fm3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    const baskets = [...document.querySelectorAll('[data-testid^=farmer-basket-]')];
    return {
      step: q('[data-testid=farmer-screen]')?.getAttribute('data-step'),
      growthDone: window.__MT_FARMER__.getState().growthDone,
      tabs: [...document.querySelectorAll('.farmer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      basketVisible: baskets.filter((e) => e.offsetParent).length,
      basketMin: Math.min(...baskets.map((e) => Math.round(Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)))),
      basketClip: baskets.filter((e) => e.scrollWidth > e.clientWidth + 1).length,
      ribbon: vis('[data-testid=farmer-ribbon-pink]'), tag: vis('[data-testid=farmer-tag-heart]'), species: vis('[data-testid=farmer-species-card]'),
      surprise: q('[data-testid=farmer-surprise-title]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      block: q('[data-testid=farmer-block-hint]')?.textContent?.trim() ?? '',
      harvestAll: !!q('[data-testid=farmer-harvest-all-btn]')?.offsetParent,
    };
  });
  const scanFm3 = await scanButtons(page);
  check(`${tag()} 농부 3단계 — 새 품종 안내 띠·바구니/리본/태그/품종 카드 탭 중 바구니만 펼침`, fm3.step === '3' && fm3.growthDone && fm3.tabs.join('/') === '바구니/리본/태그/품종 카드' && fm3.basketVisible === 3 && !fm3.ribbon && !fm3.tag && !fm3.species && fm3.surprise.length > 0 && fm3.harvestAll, JSON.stringify(fm3));
  check(`${tag()} 농부 3단계 바구니 — 버튼 ≥44×44 · 이름 잘림 0`, fm3.basketMin >= 44 && fm3.basketClip === 0, JSON.stringify({ min: fm3.basketMin, clip: fm3.basketClip }));
  check(`${tag()} 농부 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanFm3), scanDetail(scanFm3));

  // 모두 수확 → 리본·태그·품종 카드 탭
  await page.locator('[data-testid=farmer-harvest-all-btn]').click();
  await sleep(500);
  await page.locator('[data-testid=farmer-tab-ribbon]').click();
  await sleep(300);
  await page.locator('[data-testid=farmer-ribbon-sage]').click();
  await sleep(250);
  await shot(page, '16-farmer-3-ribbon.png');
  const scanRib = await scanButtons(page);
  await page.locator('[data-testid=farmer-tab-tag]').click();
  await sleep(300);
  await page.locator('[data-testid=farmer-tag-star]').click();
  await sleep(250);
  await page.locator('[data-testid=farmer-tab-species]').click();
  await sleep(350);
  await shot(page, '17-farmer-3-species.png');
  const scanSp = await scanButtons(page);
  const fmDeco = await page.evaluate(() => { const s = window.__MT_FARMER__.getState(); return { harvested: s.harvested.length, ribbon: s.ribbon, tag: s.tag, species: !!document.querySelector('[data-testid=farmer-species-card]')?.offsetParent, block: document.querySelector('[data-testid=farmer-block-hint]')?.textContent?.trim() ?? '' }; });
  check(`${tag()} 농부 3단계 — 모두 수확 후 리본·태그 선택, 품종 카드 확인, 남은 조건 문장`, fmDeco.harvested === fmDeco.harvested && fmDeco.ribbon === 'sage' && fmDeco.tag === 'star' && fmDeco.species && /조건 \d가지 남았어/.test(fmDeco.block), JSON.stringify(fmDeco));
  check(`${tag()} 농부 리본 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanRib), scanDetail(scanRib));
  check(`${tag()} 농부 품종 카드 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSp), scanDetail(scanSp));

  await page.locator('[data-testid=farmer-complete-btn]').click();
  await sleep(700);
  await shot(page, '18-farmer-missing.png');
  const fmMiss = await page.evaluate(() => ({ missing: !!document.querySelector('[data-testid=missing-card]'), result: !!document.querySelector('[data-testid=result-modal]'), items: document.querySelectorAll('[data-testid=missing-card] .missing-list li').length }));
  check(`${tag()} 농부 완성 누름 — 조건이 남았으면 '거의 다 됐어요!' 모달`, fmMiss.missing && fmMiss.items >= 1, JSON.stringify(fmMiss));
  await page.locator('[data-testid=missing-ok-btn]').click().catch(() => {});
  await sleep(300);
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 4b) 농부 자유 창작 — 4×4 밭으로 바꿔 물길 퍼즐 보드 크기·조작성 확인
  // ══════════════════════════════════════════════════════════
  setStage('farmer-4x4');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'farmer'));
  await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 20000 });
  await sleep(1800);
  await page.locator('[data-testid=farmer-tab-grid]').click();
  await sleep(300);
  await page.locator('[data-testid=farmer-grid-g44]').click();
  await sleep(600);
  await shot(page, '12b-farmer-4x4.png');
  const fm4 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const boardEl = q('[data-testid=farmer-board]');
    const br = boardEl?.getBoundingClientRect();
    const stage = q('[data-testid=farmer-stage]')?.getBoundingClientRect();
    const cells = [...document.querySelectorAll('[data-testid^=farmer-cell-]')];
    let hitOk = 0, minW = 99, minH = 99;
    for (const el of cells) {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && (top === el || el.contains(top))) hitOk++;
      minW = Math.min(minW, Math.round(r.width)); minH = Math.min(minH, Math.round(r.height));
    }
    const topRects = [...document.querySelectorAll('.farmer-v2 .v2-stage-top > *, .farmer-v2 .v2-top-chips button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
    const overlap = topRects.filter((r) => r.width > 0 && r.height > 0 && br && !(r.right <= br.left || r.left >= br.right || r.bottom <= br.top || r.top >= br.bottom)).length;
    return {
      grid: window.__MT_FARMER__.getState().gridId, cells: cells.length, hitOk, minW, minH, overlap,
      w: Math.round(br?.width ?? 0), h: Math.round(br?.height ?? 0),
      inside: !!br && !!stage && br.top >= stage.top && br.bottom <= stage.bottom + 1 && br.left >= stage.left && br.right <= stage.right,
    };
  });
  const scanFm4 = await scanButtons(page);
  check(`${tag()} 농부 4×4 밭(667×320 포함) — 보드가 무대 안에 있고 16칸 모두 누를 수 있다`, fm4.grid === 'g44' && fm4.cells === 16 && fm4.hitOk === 16 && fm4.minW >= 24 && fm4.minH >= 24 && fm4.inside && fm4.overlap === 0, JSON.stringify(fm4));
  check(`${tag()} 농부 4×4 밭 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanFm4), scanDetail(scanFm4));
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 5) 작곡가 (주문 모드) — 악기·분위기 → 음표 → 앨범(스티커 대비)
  // ══════════════════════════════════════════════════════════
  setStage('composer');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'composer'));
  await page.waitForSelector('[data-testid=composer-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '20-composer-1.png');
  const cp1 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      cls: q('[data-testid=composer-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=composer-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.composer-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.composer-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: q('[data-testid=composer-undo-btn]')?.disabled,
      more: !!q('[data-testid=composer-more-btn]')?.offsetParent,
      orderChip: q('[data-testid=composer-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.composer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      inst: vis('[data-testid=composer-instrument-piano]'), mood: vis('[data-testid=composer-mood-cozy]'),
      speech: q('[data-testid=composer-speech]')?.innerText?.trim() ?? '',
      canvas: !!q('[data-testid=composer-canvas]')?.offsetParent,
      chipHitsGrid: (() => {
        const c = q('[data-testid=composer-order-chip]')?.getBoundingClientRect();
        const cv = q('[data-testid=composer-canvas]')?.getBoundingClientRect();
        const g = window.__MT_COMPOSER__.grid;
        const fw = window.__MT_COMPOSER__.fw, fh = window.__MT_COMPOSER__.fh;
        if (!c || !cv || !g) return false;
        const gr = { left: cv.left + ((g.x - 14) / fw) * cv.width, right: cv.left + ((g.x + g.w + 14) / fw) * cv.width, top: cv.top + ((g.y - 34) / fh) * cv.height, bottom: cv.top + ((g.y + g.h + 14) / fh) * cv.height };
        return !(c.right <= gr.left || c.left >= gr.right || c.bottom <= gr.top || c.top >= gr.bottom);
      })(),
    };
  });
  const scanCp1 = await scanButtons(page);
  check(`${tag()} 작곡가 1단계 — 왼쪽 패널 없음 · [← 별빛 음악실]·단계 3개 한 줄·되돌리기·더보기`, cp1.cls.includes('composer-v2') && !cp1.orderPanel && cp1.back === '별빛 음악실' && cp1.steps.length === 3 && cp1.stepRow === 1 && cp1.undoDisabled === true && cp1.more && cp1.canvas, JSON.stringify({ back: cp1.back, steps: cp1.steps }));
  check(`${tag()} 작곡가 1단계 — 주문 칩 + 트레이 '악기/분위기' 탭 중 악기만 펼침 + 짧은 안내`, / \d\/\d$/.test(cp1.orderChip) && cp1.tabs.join('/') === '악기/분위기' && cp1.inst && !cp1.mood && cp1.speech.length > 0 && cp1.speech.length <= 18 && cp1.chipHitsGrid === false, JSON.stringify({ chip: cp1.orderChip, tabs: cp1.tabs, speech: cp1.speech, chipHitsGrid: cp1.chipHitsGrid }));
  check(`${tag()} 작곡가 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지 없음`, scanOk(scanCp1), scanDetail(scanCp1));

  // 주문 칩 → 전체 주문 모달
  await page.locator('[data-testid=composer-order-chip]').click();
  await sleep(400);
  await shot(page, '20b-composer-order.png');
  const cpOrder = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=composer-order-modal]'), n: document.querySelectorAll('[data-testid=composer-order-modal] .cond-item').length }));
  check(`${tag()} 작곡가 주문 칩 → 전체 주문 보기 모달`, cpOrder.open && cpOrder.n >= 1, JSON.stringify(cpOrder));
  await page.locator('[data-testid=composer-order-close]').click();
  await sleep(300);

  // 분위기 탭 → 반짝이는
  await page.locator('[data-testid=composer-tab-mood]').click();
  await sleep(300);
  await page.locator('[data-testid=composer-mood-sparkly]').click();
  await sleep(350);
  await shot(page, '21-composer-1-mood.png');
  const scanCp1b = await scanButtons(page);
  const cpMood = await page.evaluate(() => ({ mood: window.__MT_COMPOSER__.getState().mood }));
  check(`${tag()} 작곡가 분위기 탭 — '반짝이는'을 고르면 분위기가 바뀐다`, cpMood.mood === 'sparkly', JSON.stringify(cpMood));
  check(`${tag()} 작곡가 분위기 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanCp1b), scanDetail(scanCp1b));

  // 다음 → 2단계 음표 찍기
  await page.locator('[data-testid=composer-step-next]').click();
  await sleep(700);
  await shot(page, '22-composer-2.png');
  const cp2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const pitches = [...document.querySelectorAll('[data-testid^=composer-pitch-]')];
    return {
      step: q('[data-testid=composer-screen]')?.getAttribute('data-step'),
      pitches: pitches.length,
      pitchMin: Math.min(...pitches.map((e) => Math.round(Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)))),
      play: q('[data-testid=composer-play-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      prev: !!q('[data-testid=composer-prev-btn]')?.offsetParent,
      next: !!q('[data-testid=composer-step-next-2]')?.offsetParent,
    };
  });
  const scanCp2 = await scanButtons(page);
  check(`${tag()} 작곡가 2단계 — 음계 8개(≥44×44)·내 곡 들어보기·이전/다음`, cp2.step === '2' && cp2.pitches === 8 && cp2.pitchMin >= 44 && /내 곡 들어보기/.test(cp2.play) && cp2.prev && cp2.next, JSON.stringify(cp2));
  check(`${tag()} 작곡가 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanCp2), scanDetail(scanCp2));

  // 캔버스 그리드에 음표 5개(화음 포함) 톡톡
  const tapNote = async (beat, pitch) => {
    const pt = await page.evaluate(([b, p]) => {
      const cv = document.querySelector('[data-testid=composer-canvas]').getBoundingClientRect();
      const cell = window.__MT_COMPOSER__.cellRect(b, p);
      const fw = window.__MT_COMPOSER__.fw, fh = window.__MT_COMPOSER__.fh;
      return { x: cv.left + ((cell.x + cell.w / 2) / fw) * cv.width, y: cv.top + ((cell.y + cell.h / 2) / fh) * cv.height };
    }, [beat, pitch]);
    await page.mouse.click(pt.x, pt.y);
    await sleep(180);
  };
  for (const [b, p] of [[0, 0], [2, 2], [4, 4], [6, 7], [4, 0]]) await tapNote(b, p);
  await sleep(400);
  await shot(page, '23-composer-2-notes.png');
  const cpNotes = await page.evaluate(() => { const s = window.__MT_COMPOSER__.getState(); return { noteCount: s.noteCount, chords: s.chords }; });
  check(`${tag()} 작곡가 음표 찍기 — 캔버스를 누르면 음표 5개·화음 1곳이 찍힌다`, cpNotes.noteCount === 5 && cpNotes.chords.includes(4), JSON.stringify(cpNotes));

  // 내 곡 들어보기 토글 (오류 없이 눌린다)
  await page.locator('[data-testid=composer-play-btn]').click();
  await sleep(500);
  const playOn = await page.evaluate(() => document.querySelector('[data-testid=composer-play-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '');
  await page.locator('[data-testid=composer-play-btn]').click().catch(() => {});
  await sleep(300);
  check(`${tag()} 작곡가 — 내 곡 들어보기 버튼이 재생/멈추기로 바뀐다`, /멈추기|내 곡 들어보기/.test(playOn), playOn);

  // 다음 → 3단계 앨범
  await page.locator('[data-testid=composer-step-next-2]').click();
  await sleep(800);
  await shot(page, '24-composer-3.png');
  const cp3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      step: q('[data-testid=composer-screen]')?.getAttribute('data-step'),
      tabs: [...document.querySelectorAll('.composer-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      covers: document.querySelectorAll('[data-testid^=composer-cover-]').length,
      coverVisible: vis('[data-testid=composer-cover-record]'),
      sticker: vis('[data-testid=composer-sticker-star]'), seal: vis('[data-testid=composer-seal-heart]'),
      block: q('[data-testid=composer-block-hint]')?.textContent?.trim() ?? '',
      complete: q('[data-testid=composer-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanCp3 = await scanButtons(page);
  check(`${tag()} 작곡가 3단계 — 표지/스티커/도장 탭 중 표지만 · 조건 다 맞아 막힘 문장 없음`, cp3.step === '3' && cp3.tabs.join('/') === '표지/스티커/도장' && cp3.covers === 5 && cp3.coverVisible && !cp3.sticker && !cp3.seal && cp3.block === '' && /앨범 완성/.test(cp3.complete), JSON.stringify(cp3));
  check(`${tag()} 작곡가 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOk(scanCp3), scanDetail(scanCp3));

  // 스티커 탭 — 글자 그림 대신 미니 SVG 아이콘 · 고른 스티커 대비
  await page.locator('[data-testid=composer-tab-sticker]').click();
  await sleep(350);
  const cpSt = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('[data-testid^=composer-sticker-]')];
    return { n: btns.length, allSvg: btns.every((b) => !!b.querySelector('svg.icon')), names: btns.map((b) => b.innerText.trim()) };
  });
  await page.locator('[data-testid=composer-sticker-star]').click();
  await sleep(300);
  await shot(page, '25-composer-3-sticker.png');
  const scanSt = await scanButtons(page);
  const cpStContrast = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=composer-sticker-star]');
    const parse = (s) => { const m = s.match(/\d+(\.\d+)?/g).map(Number); return m; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const cs = getComputedStyle(el);
    const l1 = lum(parse(cs.color).slice(0, 3)), l2 = lum(parse(cs.backgroundColor).slice(0, 3));
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return { ratio: Math.round(ratio * 100) / 100, color: cs.color, bg: cs.backgroundColor, pressed: el.getAttribute('aria-pressed'), sticker: window.__MT_COMPOSER__.getState().sticker };
  });
  check(`${tag()} 작곡가 스티커 탭 — 9종 모두 미니 SVG 아이콘(글자 그림 없음)`, cpSt.n === 9 && cpSt.allSvg, JSON.stringify(cpSt.names));
  check(`${tag()} 작곡가 스티커 — 고른 칩의 글자·바탕 대비가 4.5:1 이상`, cpStContrast.sticker === 'star' && cpStContrast.pressed === 'true' && cpStContrast.ratio >= 4.5, JSON.stringify(cpStContrast));
  check(`${tag()} 작곡가 스티커 탭 — 버튼 ≥44×44 · 잘림 0`, scanOk(scanSt), scanDetail(scanSt));

  // 표지를 눌러 스티커 자리 정하기
  const coverPt = await page.evaluate(() => {
    const cv = document.querySelector('[data-testid=composer-canvas]').getBoundingClientRect();
    return { x: cv.left + (816 / 1000) * cv.width, y: cv.top + (210 / 560) * cv.height };
  });
  await page.mouse.click(coverPt.x, coverPt.y);
  await sleep(350);
  await shot(page, '26-composer-3-placed.png');
  const cpPlaced = await page.evaluate(() => window.__MT_COMPOSER__.getState().stickerPos);
  check(`${tag()} 작곡가 표지 — 누르면 스티커가 그 자리에 붙는다`, !!cpPlaced && cpPlaced.x > 0 && cpPlaced.x < 1 && cpPlaced.y > 0 && cpPlaced.y < 1, JSON.stringify(cpPlaced));

  // 도장 탭
  await page.locator('[data-testid=composer-tab-seal]').click();
  await sleep(300);
  await page.locator('[data-testid=composer-seal-heart]').click();
  await sleep(300);
  await shot(page, '27-composer-3-seal.png');
  const scanSeal = await scanButtons(page);
  const cpSeal = await page.evaluate(() => ({ seal: window.__MT_COMPOSER__.getState().seal }));
  check(`${tag()} 작곡가 도장 탭 — 하트 도장을 고른다 · 버튼 ≥44×44 · 잘림 0`, cpSeal.seal === 'heart' && scanOk(scanSeal), JSON.stringify(cpSeal));
  if (!scanOk(scanSeal)) check(`${tag()} 작곡가 도장 탭 스캔 상세`, false, scanDetail(scanSeal));

  await page.locator('[data-testid=composer-complete-btn]').click();
  await sleep(900);
  await shot(page, '28-composer-result.png');
  const cpRes = await page.evaluate(() => ({ result: !!document.querySelector('[data-testid=result-modal]'), save: !!document.querySelector('[data-testid=save-work-btn]') }));
  check(`${tag()} 작곡가 앨범 완성 — 조건을 다 채워 결과 창이 열린다`, cpRes.result && cpRes.save, JSON.stringify(cpRes));
  await leave(page);

  // ══════════════════════════════════════════════════════════
  // 6) 자유 창작 — 더보기 [빠르게 완성]으로 3단계 → 바로 결과 창은 열리지 않는다 → 완성 → 결과 모달
  // ══════════════════════════════════════════════════════════
  for (const job of ['artist', 'farmer', 'composer']) {
    setStage(`free-${job}`);
    await page.evaluate((j) => window.__MY_TOWN__.getState().openBaker('free', null, j), job);
    await page.waitForSelector(`[data-testid=${job}-screen]`, { timeout: 20000 });
    await sleep(1900);
    await page.locator(`[data-testid=${job}-more-btn]`).click();
    await sleep(300);
    await shot(page, `29-${job}-more.png`);
    const morePanel = await page.evaluate((j) => {
      const p = document.querySelector(`[data-testid=${j}-more-panel]`);
      return { open: !!p, text: p?.innerText?.replace(/\s+/g, ' ').trim() ?? '' };
    }, job);
    await page.locator(`[data-testid=${job}-quick-btn]`).click();
    await sleep(900);
    const quickState = await page.evaluate((j) => ({
      step: document.querySelector(`[data-testid=${j}-screen]`)?.getAttribute('data-step'),
      result: !!document.querySelector('[data-testid=result-modal]'),
    }), job);
    check(`${tag()} ${job} 자유 창작 — 더보기 패널에 빠르게 완성·앨범·비우기 수납`, morePanel.open && /빠르게 완성/.test(morePanel.text) && /앨범/.test(morePanel.text), morePanel.text);
    check(`${tag()} ${job} 빠른 완성 — 결과 창이 아니라 3단계로 이어진다`, quickState.step === '3' && quickState.result === false, JSON.stringify(quickState));
    await page.locator(`[data-testid=${job}-complete-btn]`).click();
    await sleep(900);
    const res = await page.evaluate(() => {
      const m = document.querySelector('[data-testid=result-modal]');
      if (!m) return null;
      const body = m.querySelector('.modal-body');
      const prev = document.querySelector('[data-testid=result-preview-stage]');
      const pb = prev?.getBoundingClientRect(), mb = body?.getBoundingClientRect();
      return { ratio: pb && mb ? pb.width / mb.width : 0, save: !!document.querySelector('[data-testid=save-work-btn]') };
    });
    check(`${tag()} ${job} 자유 창작 완성 — 결과 모달(미리보기 ≥ 50%)`, !!res && res.ratio >= 0.5 && res.save, JSON.stringify(res));
    await shot(page, `30-${job}-free-result.png`);
    await leave(page);
  }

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
