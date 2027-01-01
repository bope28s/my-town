/**
 * v2.0 화면 정리 배치1 — 실화면 검증 + 스크린샷 (Playwright)
 *  대상: 꽃집 보정(꽃 칩 썸네일 · 색상 토글) + 빵집(.baker-v2) · 동물병원(.vet-v2) · 부티크(.boutique-v2)
 *
 * 산출물: screenshots/v2-batch1/<해상도>/*.png
 *  01-interior-<job> · 02-florist-flowers · 02b-florist-tint · 03-baker-1 · 04-baker-1-oven ·
 *  05-baker-1-baked · 06-baker-2 · 07-baker-2-dish · 08-baker-3 · 09-baker-missing ·
 *  10-vet-1 · 11-vet-1-found · 12-vet-2 · 13-vet-2-heat · 14-vet-2-ing · 15-vet-3 · 16-vet-missing ·
 *  20-boutique-1 · 21-boutique-1-mix · 22-boutique-2 · 23-boutique-2-placed · 24-boutique-3 · 25-boutique-missing
 *
 * 실행(빌드 후):
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *     RES=844x390 node scripts/v2-0_batch1_verify.mjs
 *   RES 미지정 시 667x320 · 844x390 · 1280x800 전부
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-batch1');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4495);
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
const shot = async (page, name) => page.screenshot({ path: path.join(OUT, name) });
const rectOf = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
  const b = el.getBoundingClientRect();
  if (b.width < 2 || b.height < 2) return null;
  return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
}, sel);
const buttonBoxes = (page, sels) => page.evaluate((list) => list.map((s) => {
  const el = document.querySelector(s);
  if (!el) return { sel: s, missing: true };
  const cs = getComputedStyle(el);
  const hidden = cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || !el.offsetParent;
  const b = el.getBoundingClientRect();
  return { sel: s, hidden, w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
}), sels);

/** 화면의 주요 버튼(상단 바 · 트레이 · 상단 칩)을 전부 재어 44×44 이상인지 */
const scanButtons = (page) => page.evaluate(() => {
  const root = document.querySelector('.baker-v2, .vet-v2, .boutique-v2, .florist-v13');
  if (!root) return { error: 'no v2 root' };
  const sels = Array.from(root.querySelectorAll('header button, .v2-tray button, .v2-top-chips button, .flo-tray button, .flo-top-chips button'));
  const small = [];
  const clipped = [];
  const offscreen = [];
  const W = window.innerWidth, H = window.innerHeight;
  for (const el of sels) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) continue;
    const label = (el.getAttribute('data-testid') || el.className || el.tagName) + ` "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 16)}"`;
    if (b.width < 43.5 || b.height < 43.5) small.push(`${label} ${Math.round(b.width)}×${Math.round(b.height)}`);
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${label} scroll ${el.scrollWidth}×${el.scrollHeight} > client ${el.clientWidth}×${el.clientHeight}`);
    // 가로 스크롤 줄 안의 칩은 화면 밖으로 넘어가는 게 정상 — 스크롤 없는 요소만 화면 밖이면 문제
    let inScroller = false;
    for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      if ((pcs.overflowX === 'auto' || pcs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) { inScroller = true; break; }
    }
    if (!inScroller && (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1)) offscreen.push(`${label} [${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)}]`);
  }
  // 칩 안의 이름 조각도 잘리지 않았는지
  for (const el of root.querySelectorAll('.v2-pick-name, .v2-pick-sub, .bstep-label-full, .bstep-label-short, .v2-tray-tab, .v2-block-hint, .v2-order-chip')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue;
    if (el.scrollWidth > el.clientWidth + 1) clipped.push(`text "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20)}" ${el.scrollWidth}>${el.clientWidth}`);
  }
  const txt = root.innerText || '';
  const emoji = (txt.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu) || []);
  const removed = ['나의 상상', '무엇이든', '자유 창작', '아직 텅 빈'].filter((w) => txt.includes(w));
  return { n: sels.length, small, clipped, offscreen, emoji: [...new Set(emoji)], removed };
});

const ALL_SHOPS = [
  ['p1', 'baker', '단짝 빵집'], ['p2', 'florist', '봄봄 꽃집'], ['p3', 'vet', '토리 동물병원'], ['p4', 'fashion', '꿈꾸는 부티크'],
  ['p6', 'artist', '알록 화실'], ['p5', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실'], ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'], ['p8', 'hotelier', '구름 호텔'],
];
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

async function runRes(W, H) {
  const FULL = W === 844 && H === 390;
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);

  setStage('boot');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  const built = await buildShops(page, ALL_SHOPS);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);

  // 타이틀 버전 표기 v2.0 · <hash>
  await page.evaluate(() => window.__MY_TOWN__.getState().backToTitle?.());
  await sleep(900);
  const buildTxt = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 버전 두 자리 규칙 v2.0 · <shortHash>`, /^v2\.0 · [0-9a-f]{7}$/.test(buildTxt), buildTxt);
  await page.evaluate(() => window.__MY_TOWN__.getState().continueSlot?.() ?? null).catch(() => {});
  // 이어서 하기로 마을 복귀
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

  // ── 1) 실내 3곳 (가게 이름 통일 확인) ──
  for (const job of ['baker', 'vet', 'fashion']) {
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
    const want = { baker: '단짝 빵집', vet: '토리 동물병원', fashion: '꿈꾸는 부티크' }[job];
    check(`${W}×${H} ${job} 실내 — 사용자 가게 이름 '${want}'`, info.mode === 'play' && info.name === want, JSON.stringify(info));
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await sleep(1000);
  }
  await goVillage(page);

  // ── 2) 꽃집 보정 — 꽃 칩 4종 실제 썸네일 + '색 · 분홍 ▾' 토글 ──
  setStage('florist');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'florist'));
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 20000 });
  await sleep(1900);
  await page.locator('[data-testid=flo-goto-flowers]').click();
  await sleep(400);
  await shot(page, '02-florist-flowers.png');
  const fl = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-testid^=flo-flower-]')];
    const imgs = chips.map((c) => {
      const img = c.querySelector('img.flo-flower-thumb');
      return img ? { w: img.naturalWidth, h: img.naturalHeight, sw: img.getBoundingClientRect().width, src: (img.getAttribute('src') || '').length, head: (img.getAttribute('src') || '').slice(0, 60) } : null;
    });
    const dots = document.querySelectorAll('.flo-flower-dot').length;
    const tg = document.querySelector('[data-testid=flo-tint-toggle]');
    const cs = tg ? getComputedStyle(tg) : null;
    const b = tg?.getBoundingClientRect();
    return {
      n: chips.length,
      names: chips.map((c) => c.innerText.trim()),
      imgs,
      distinct: new Set(chips.map((c) => c.querySelector('img')?.getAttribute('src') || '')).size,
      dots,
      tintText: tg?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tintBox: b ? { w: Math.round(b.width), h: Math.round(b.height) } : null,
      tintCaret: !!tg?.querySelector('.flo-tint-caret'),
      tintKicker: tg?.querySelector('.flo-tint-kicker')?.textContent?.trim() ?? '',
      clipped: chips.some((c) => c.scrollWidth > c.clientWidth + 1),
    };
  });
  check(`${W}×${H} 꽃집 꽃 칩 4종 — 모두 실제 꽃 썸네일(서로 다른 그림 4장)`, fl.n === 4 && fl.imgs.every((i) => i && i.w > 10 && i.sw >= 18) && fl.distinct === 4 && fl.dots === 0, JSON.stringify(fl.imgs.map((i) => i && `${i.w}x${i.h}/${Math.round(i.sw)}px`)));
  check(`${W}×${H} 꽃집 색 토글 — '색 · 분홍 ▾' 색상 선택 버튼(44px 이상, 화살표 포함)`, /^색 ·\s*분홍$/.test(fl.tintText.replace(/\s+/g, ' ').trim()) && fl.tintCaret && fl.tintKicker === '색 ·' && !!fl.tintBox && fl.tintBox.h >= 44 && fl.tintBox.w >= 44, JSON.stringify({ text: fl.tintText, box: fl.tintBox, caret: fl.tintCaret }));
  await page.locator('[data-testid=flo-tint-toggle]').click();
  await sleep(400);
  await shot(page, '02b-florist-tint.png');
  const fl2 = await page.evaluate(() => {
    const pal = document.querySelector('[data-testid=flo-tint-palette]');
    const r = pal?.getBoundingClientRect();
    const first = [...document.querySelectorAll('[data-testid^=flo-flower-]')][0];
    return {
      open: !!pal && !!pal.offsetParent,
      palH: r ? Math.round(r.height) : 0,
      palW: r ? Math.round(r.width) : 0,
      hasScroll: !!pal && pal.scrollWidth > pal.clientWidth + 1,
      sameRow: pal ? pal.scrollHeight <= 56 : false,
      stageH: Math.round(document.querySelector('[data-testid=flo-stage]')?.getBoundingClientRect().height ?? 0),
      chipImgChanged: !!first?.querySelector('img')?.getAttribute('src'),
    };
  });
  check(`${W}×${H} 꽃집 색상표 펼침 — 한 줄(가로 스크롤)로 열리고 무대가 남아 있음`, fl2.open && fl2.sameRow && fl2.palH <= 56 && fl2.stageH >= 90, JSON.stringify(fl2));
  // 색을 고르면 꽃 칩 썸네일 색도 함께 바뀌는지
  const beforeSrc = await page.evaluate(() => document.querySelector('[data-testid=flo-flower-rose] img')?.getAttribute('src')?.length);
  await page.locator('[data-testid=flo-tint-butter]').click();
  await sleep(350);
  const afterSrc = await page.evaluate(() => document.querySelector('[data-testid=flo-flower-rose] img')?.getAttribute('src')?.length);
  const tintNow = await page.evaluate(() => window.__MT_FLORIST__.getState().selectedTint);
  check(`${W}×${H} 꽃집 색 선택 — 고른 색이 꽃 썸네일에 입혀진다`, tintNow === 'butter' && beforeSrc > 100 && afterSrc > 100 && beforeSrc !== afterSrc, JSON.stringify({ tintNow, beforeSrc, afterSrc }));
  await leave(page);

  // ── 3) 빵집 (주문 모드) ──
  setStage('baker');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '03-baker-1.png');
  const bk = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      cls: q('[data-testid=baker-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=baker-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.baker-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      stepRow: new Set([...document.querySelectorAll('.baker-v2 .v2-step')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
      undoDisabled: q('[data-testid=baker-undo-btn]')?.disabled,
      more: !!q('[data-testid=baker-more-btn]')?.offsetParent,
      orderChip: q('[data-testid=baker-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tier: vis('[data-testid=baker-tray-tier]'), sponge: vis('[data-testid=baker-tray-sponge]'), cream: vis('[data-testid=baker-tray-cream]'),
      tabs: [...document.querySelectorAll('.baker-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      pill: q('[data-testid=cake-stage-pill]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanBk = await scanButtons(page);
  check(`${W}×${H} 빵집 1단계 — 왼쪽 패널 없음 · 상단 [← 단짝 빵집]·단계 3개 한 줄·되돌리기(더보기는 아직 담을 게 없어 숨김)`, bk.cls.includes('baker-v2') && !bk.orderPanel && bk.back === '단짝 빵집' && bk.steps.length === 3 && bk.stepRow === 1 && bk.undoDisabled === true && bk.more === false, JSON.stringify({ back: bk.back, steps: bk.steps, row: bk.stepRow, more: bk.more }));
  check(`${W}×${H} 빵집 1단계 — 주문 조건 칩 + 트레이에 '층' 탭만 펼침(시트·크림은 접힘)`, /^.+ \d\/\d$/.test(bk.orderChip) && bk.tier && !bk.sponge && !bk.cream && bk.tabs.join('/') === '층/시트/크림', JSON.stringify({ chip: bk.orderChip, tabs: bk.tabs }));
  check(`${W}×${H} 빵집 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지/삭제 문구 없음`, scanBk.small.length === 0 && scanBk.clipped.length === 0 && scanBk.offscreen.length === 0 && scanBk.emoji.length === 0 && scanBk.removed.length === 0, JSON.stringify({ n: scanBk.n, small: scanBk.small, clipped: scanBk.clipped, off: scanBk.offscreen, emoji: scanBk.emoji, removed: scanBk.removed }));
  // 주문 조건 칩 → 전체 주문 모달
  await page.locator('[data-testid=baker-order-chip]').click();
  await sleep(400);
  await shot(page, '03b-baker-order.png');
  const bkOrder = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=baker-order-modal]'), n: document.querySelectorAll('[data-testid=baker-order-modal] .cond-item').length, chipText: document.querySelector('[data-testid=baker-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${W}×${H} 빵집 주문 칩 → 전체 주문 보기 모달`, bkOrder.open && bkOrder.n >= 1, JSON.stringify(bkOrder));
  await page.locator('[data-testid=baker-order-close]').click();
  await sleep(300);
  // 탭 전환 · 되돌리기
  await page.locator('[data-testid=baker-tab-cream]').click();
  await sleep(250);
  await page.locator('[data-testid=cream-choco]').click();
  await sleep(200);
  const bkUndo = await page.evaluate(() => ({ undoDisabled: document.querySelector('[data-testid=baker-undo-btn]')?.disabled, tray: document.querySelector('.baker-v2 .v2-tray-row')?.getAttribute('data-tab') }));
  check(`${W}×${H} 빵집 — 크림 탭을 열면 크림만 보이고, 고르면 되돌리기가 켜진다`, bkUndo.undoDisabled === false && bkUndo.tray === 'cream', JSON.stringify(bkUndo));
  await page.locator('[data-testid=baker-undo-btn]').click();
  await sleep(250);
  await page.locator('[data-testid=baker-next-btn]').click();
  await sleep(700);
  await shot(page, '04-baker-1-oven.png');
  const bkOven = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      phase: q('[data-testid=baker-screen]')?.getAttribute('data-phase'),
      steam: !!q('[data-testid=oven-steam-btn]')?.offsetParent,
      stop: q('[data-testid=oven-stop-btn]')?.innerText?.trim() ?? '',
      heats: [...document.querySelectorAll('[data-testid^=oven-heat-]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      inner: !!q('[data-testid=oven-meter-inner]')?.offsetParent, outer: !!q('[data-testid=oven-meter-outer]')?.offsetParent,
      pill: q('[data-testid=cake-stage-pill]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanOven = await scanButtons(page);
  check(`${W}×${H} 빵집 오븐 — 불 세기 3칩·스팀·[지금! 꺼내기], 속·겉 계기 두 줄`, bkOven.phase === 'oven' && bkOven.heats.length === 3 && bkOven.steam && bkOven.stop === '지금! 꺼내기' && bkOven.inner && bkOven.outer, JSON.stringify(bkOven));
  check(`${W}×${H} 빵집 오븐 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanOven.small.length === 0 && scanOven.clipped.length === 0 && scanOven.offscreen.length === 0, JSON.stringify({ small: scanOven.small, clipped: scanOven.clipped, off: scanOven.offscreen }));
  await page.locator('[data-testid=oven-steam-btn]').click();
  await page.locator('[data-testid=oven-heat-low]').click();
  await sleep(700);
  await page.locator('[data-testid=oven-stop-btn]').click();
  await sleep(700);
  await shot(page, '05-baker-1-baked.png');
  const bkBaked = await page.evaluate(() => ({ phase: document.querySelector('[data-testid=baker-screen]')?.getAttribute('data-phase'), lvl: document.querySelector('[data-testid=bake-level-name]')?.textContent?.trim() ?? '', retry: !!document.querySelector('[data-testid=oven-retry-btn]')?.offsetParent }));
  check(`${W}×${H} 빵집 구운 결과 — 굽기 등급·다시 굽기·꾸미러 가기`, bkBaked.phase === 'baked' && bkBaked.lvl.length > 0 && bkBaked.retry, JSON.stringify(bkBaked));
  await page.locator('[data-testid=baker-next-btn]').click();
  await sleep(600);
  await shot(page, '06-baker-2.png');
  const bk2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return { step: q('[data-testid=baker-screen]')?.getAttribute('data-step'), tabs: [...document.querySelectorAll('.baker-v2 .v2-tray-tab')].map((e) => e.innerText.trim()), filling: vis('[data-testid=baker-tray-filling]'), icing: vis('[data-testid=baker-tray-icing]'), topping: vis('[data-testid=baker-tray-topping]'), dish: vis('[data-testid=dish-bar]') };
  });
  const scanBk2 = await scanButtons(page);
  check(`${W}×${H} 빵집 2단계 — 속재료/아이싱/토핑/접시 네 탭 중 하나만 펼침`, bk2.step === '2' && bk2.tabs.join('/') === '속재료/아이싱/토핑/접시' && bk2.filling && !bk2.icing && !bk2.topping && !bk2.dish, JSON.stringify(bk2));
  check(`${W}×${H} 빵집 2단계 — 주요 버튼 ≥44×44 · 잘림 0`, scanBk2.small.length === 0 && scanBk2.clipped.length === 0 && scanBk2.offscreen.length === 0, JSON.stringify({ small: scanBk2.small, clipped: scanBk2.clipped, off: scanBk2.offscreen }));
  await page.locator('[data-testid=baker-tab-icing]').click();
  await sleep(250);
  await page.locator('[data-testid=icing-pink]').click();
  await page.locator('[data-testid=baker-tab-topping]').click();
  await sleep(250);
  await page.locator('[data-testid=topping-strawberry]').click();
  await page.locator('[data-testid=baker-tab-dish]').click();
  await sleep(250);
  await page.locator('[data-testid=dish-shape-lace]').click();
  await page.locator('[data-testid=dish-color-mint]').click();
  await sleep(300);
  await shot(page, '07-baker-2-dish.png');
  const scanDish = await scanButtons(page);
  check(`${W}×${H} 빵집 접시 탭 — 모양 4·색 5칩 ≥44×44 · 잘림 0`, scanDish.small.length === 0 && scanDish.clipped.length === 0 && scanDish.offscreen.length === 0, JSON.stringify({ small: scanDish.small, clipped: scanDish.clipped }));
  await page.locator('[data-testid=baker-next-btn]').click();
  await sleep(800);
  await shot(page, '08-baker-3.png');
  const bk3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      step: q('[data-testid=baker-screen]')?.getAttribute('data-step'),
      surprise: q('[data-testid=cake-surprise]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      checks: document.querySelectorAll('[data-testid^=cut-check-]').length,
      block: q('[data-testid=baker-block-hint]')?.textContent?.trim() ?? '',
      complete: q('[data-testid=baker-complete-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const scanBk3 = await scanButtons(page);
  check(`${W}×${H} 빵집 3단계 — 단면 서프라이즈·주문 평가·완성 버튼(막힘은 문장 안내)`, bk3.step === '3' && bk3.surprise.includes('단면 서프라이즈') && bk3.checks >= 1 && bk3.complete.length > 0, JSON.stringify(bk3));
  check(`${W}×${H} 빵집 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanBk3.small.length === 0 && scanBk3.clipped.length === 0 && scanBk3.offscreen.length === 0, JSON.stringify({ small: scanBk3.small, clipped: scanBk3.clipped, off: scanBk3.offscreen }));
  if (bk3.block) check(`${W}×${H} 빵집 3단계 — 막혔을 때 한 가지 행동 문장`, /조건 \d가지 남았어/.test(bk3.block), bk3.block);
  await page.locator('[data-testid=baker-complete-btn]').click();
  await sleep(600);
  await shot(page, '09-baker-missing.png');
  const bkMiss = await page.evaluate(() => ({ missing: !!document.querySelector('[data-testid=missing-card]'), result: !!document.querySelector('[data-testid=result-modal]'), items: document.querySelectorAll('[data-testid=missing-card] .missing-list li').length }));
  check(`${W}×${H} 빵집 완성 누름 — 조건이 남았으면 '거의 다 됐어요!' 모달(또는 결과창)`, bkMiss.missing || bkMiss.result, JSON.stringify(bkMiss));
  await page.locator('[data-testid=missing-ok-btn]').click().catch(() => {});
  await sleep(300);
  await leave(page);

  // ── 4) 동물병원 (주문 모드) ──
  setStage('vet');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await page.waitForSelector('[data-testid=vet-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '10-vet-1.png');
  const vt = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      cls: q('[data-testid=vet-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=vet-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.vet-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      orderChip: q('[data-testid=vet-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      block: q('[data-testid=vet-block-hint]')?.textContent?.trim() ?? '',
      clues: [...document.querySelectorAll('[data-testid^=clue-chip-]')].map((e) => e.innerText.trim()),
      animalPick: document.querySelectorAll('[data-testid^=vet-animal-]').length,
      speech: q('[data-testid=vet-speech]')?.innerText?.trim() ?? '',
      codexBtnInHud: !!q('header [data-testid=vet-codex-btn]')?.offsetParent,
    };
  });
  const scanVt = await scanButtons(page);
  check(`${W}×${H} 동물병원 1단계 — 왼쪽 패널 없음 · [← 토리 동물병원]·단계 3개·되돌리기·더보기(도감은 더보기 안)`, vt.cls.includes('vet-v2') && !vt.orderPanel && vt.back === '토리 동물병원' && vt.steps.length === 3 && !vt.codexBtnInHud, JSON.stringify({ back: vt.back, steps: vt.steps }));
  check(`${W}×${H} 동물병원 1단계 — 주문 칩·단서 칩·막힘 문장·짧은 무대 안내`, /^.+ \d\/\d$/.test(vt.orderChip) && vt.clues.length >= 2 && /^단서 /.test(vt.block) && vt.speech.length > 0 && vt.speech.length <= 20, JSON.stringify(vt));
  check(`${W}×${H} 동물병원 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지 없음`, scanVt.small.length === 0 && scanVt.clipped.length === 0 && scanVt.offscreen.length === 0 && scanVt.emoji.length === 0 && scanVt.removed.length === 0, JSON.stringify({ small: scanVt.small, clipped: scanVt.clipped, off: scanVt.offscreen, emoji: scanVt.emoji }));
  // 더보기 패널(도감) 확인
  await page.locator('[data-testid=vet-more-btn]').click();
  await sleep(300);
  const vtMore = await page.evaluate(() => ({ panel: !!document.querySelector('[data-testid=vet-more-panel]'), text: document.querySelector('[data-testid=vet-more-panel]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '' }));
  check(`${W}×${H} 동물병원 더보기 — 도감 항목이 패널 안에`, vtMore.panel && /도감/.test(vtMore.text), JSON.stringify(vtMore));
  await page.locator('[data-testid=vet-more-btn]').click();
  await sleep(250);
  // 5곳 스캔
  const zones = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=xray-zone-]')].map((e) => e.getAttribute('data-testid')));
  const zoneVis = [];
  for (const z of zones) {
    const dis = await page.evaluate((s) => document.querySelector(`[data-testid=${s}]`)?.disabled, z);
    const pt = await page.evaluate((s) => {
      const el = document.querySelector(`[data-testid=${s}]`);
      const r = el.getBoundingClientRect();
      const stage = el.closest('.activity-stage').getBoundingClientRect();
      const l = Math.max(r.left, stage.left), t = Math.max(r.top, stage.top), rr = Math.min(r.right, stage.right), b = Math.min(r.bottom, stage.bottom);
      const x = (l + rr) / 2, y = (t + b) / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, vis: Math.max(0, rr - l) * Math.max(0, b - t), full: r.width * r.height, hitSelf: !!top && (top === el || el.contains(top)) };
    }, z);
    zoneVis.push({ z, ratio: +(pt.vis / Math.max(1, pt.full)).toFixed(2), hitSelf: pt.hitSelf });
    if (!dis && pt.hitSelf && pt.vis > 16) { await page.mouse.click(pt.x, pt.y); await sleep(520); }
  }
  check(`${W}×${H} 동물병원 관찰 — 스캔 지점 5곳이 온전히 보이고 눌린다`, zones.length === 5 && zoneVis.every((v) => v.hitSelf && v.ratio >= 0.9), JSON.stringify(zoneVis));
  await shot(page, '11-vet-1-found.png');
  const vtFound = await page.evaluate(() => ({ found: window.__MT_VET__.getState().foundClues.length, block: document.querySelector('[data-testid=vet-block-hint]')?.textContent?.trim() ?? '', speech: document.querySelector('[data-testid=vet-speech]')?.innerText?.trim() ?? '' }));
  check(`${W}×${H} 동물병원 관찰 — 5곳을 스캔하면 단서를 모두 찾고 막힘 문장이 사라진다`, vtFound.found >= 2 && vtFound.block === '', JSON.stringify(vtFound));
  await page.locator('[data-testid=vet-next-btn]').click();
  await sleep(700);
  await shot(page, '12-vet-2.png');
  const vt2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      stage: q('[data-testid=vet-screen]')?.getAttribute('data-stage'),
      tabs: [...document.querySelectorAll('.vet-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      ing: vis('[data-testid=vet-mix-tools]'), main: vis('[data-testid=vet-main-group]'), grind: vis('[data-testid=vet-grind-group]'), heat: vis('[data-testid=vet-heat-group]'),
      block: q('[data-testid=vet-block-hint]')?.textContent?.trim() ?? '',
      emptyBadge: /아직 텅 빈/.test(q('[data-testid=vet-screen]')?.innerText ?? ''),
      remedyLabel: !!q('[data-testid=vet-remedy-name]'),
    };
  });
  const scanVt2 = await scanButtons(page);
  check(`${W}×${H} 동물병원 2단계 조제 — 재료 탭만 펼침 · 막힘 문장 · 빈 상태 배지 없음`, vt2.stage === 'mix' && vt2.ing && !vt2.main && !vt2.grind && !vt2.heat && /^재료 /.test(vt2.block) && !vt2.emptyBadge && !vt2.remedyLabel, JSON.stringify({ tabs: vt2.tabs, block: vt2.block, empty: vt2.emptyBadge }));
  check(`${W}×${H} 동물병원 2단계 조제 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지 없음`, scanVt2.small.length === 0 && scanVt2.clipped.length === 0 && scanVt2.offscreen.length === 0 && scanVt2.emoji.length === 0 && scanVt2.removed.length === 0, JSON.stringify({ small: scanVt2.small, clipped: scanVt2.clipped, off: scanVt2.offscreen, emoji: scanVt2.emoji }));
  // ★ 불 탭 — '중불' 클릭 가능 여부 (667×320 · 844×390 핵심)
  await page.locator('[data-testid=vet-tab-heat]').click();
  await sleep(350);
  await shot(page, '13-vet-2-heat.png');
  const heatInfo = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=vet-heat-mid]');
    if (!el) return { missing: true };
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const topEl = document.elementFromPoint(cx, cy);
    return { box: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }, inView: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, hitSelf: !!topEl && (topEl === el || el.contains(topEl)), topEl: topEl ? (topEl.getAttribute?.('data-testid') || topEl.className || topEl.tagName) : null, texts: [...document.querySelectorAll('[data-testid^=vet-heat-]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()) };
  });
  check(`${W}×${H} 동물병원 조제 '중불' 버튼 — 화면 안 · 다른 것에 가리지 않음 · ≥44×44`, !heatInfo.missing && heatInfo.inView && heatInfo.hitSelf && heatInfo.box.h >= 44 && heatInfo.box.w >= 44, JSON.stringify(heatInfo));
  await page.locator('[data-testid=vet-heat-mid]').click();
  await sleep(300);
  const heatAfter = await page.evaluate(() => ({ heat: window.__MT_VET__.getState().heat, pressed: document.querySelector('[data-testid=vet-heat-mid]')?.getAttribute('aria-pressed') }));
  check(`${W}×${H} 동물병원 조제 — '중불'을 누르면 불 세기가 중불로 바뀐다`, heatAfter.heat === 'mid' && heatAfter.pressed === 'true', JSON.stringify(heatAfter));
  const scanHeat = await scanButtons(page);
  check(`${W}×${H} 동물병원 불 탭 — 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanHeat.small.length === 0 && scanHeat.clipped.length === 0 && scanHeat.offscreen.length === 0, JSON.stringify({ small: scanHeat.small, clipped: scanHeat.clipped, off: scanHeat.offscreen }));
  // 빻기 탭 · 재료 탭
  await page.locator('[data-testid=vet-tab-grind]').click();
  await sleep(300);
  await page.locator('[data-testid=vet-grind-btn]').click();
  await sleep(300);
  const grindNow = await page.evaluate(() => ({ g: window.__MT_VET__.getState().grind, undo: document.querySelector('[data-testid=vet-undo-btn]')?.disabled }));
  check(`${W}×${H} 동물병원 빻기 — 재료 없이 빻으면 절구가 그대로(grind 0 유지)`, grindNow.g === 0, JSON.stringify(grindNow));
  await page.locator('[data-testid=vet-tab-ingredient]').click();
  await sleep(300);
  await page.locator('[data-testid=vet-ing-ginseng]').click();
  await page.locator('[data-testid=vet-ing-honey]').click();
  await sleep(400);
  await shot(page, '14-vet-2-ing.png');
  const vtIng = await page.evaluate(() => ({ ing: window.__MT_VET__.getState().ingredients.length, tabs: [...document.querySelectorAll('.vet-v2 .v2-tray-tab')].map((e) => e.innerText.trim()), block: document.querySelector('[data-testid=vet-block-hint]')?.textContent?.trim() ?? '', remedy: document.querySelector('[data-testid=vet-remedy-name]')?.textContent?.trim() ?? '', undo: document.querySelector('[data-testid=vet-undo-btn]')?.disabled }));
  check(`${W}×${H} 동물병원 재료 두 가지 — '주 재료' 탭이 생기고 막힘 문장이 사라진다`, vtIng.ing === 2 && vtIng.tabs.includes('주 재료') && vtIng.block === '' && vtIng.remedy.length > 0 && vtIng.undo === false, JSON.stringify(vtIng));
  await page.locator('[data-testid=vet-tab-main]').click();
  await sleep(300);
  const scanMain = await scanButtons(page);
  check(`${W}×${H} 동물병원 주 재료 탭 — 버튼 ≥44×44 · 잘림 0`, scanMain.small.length === 0 && scanMain.clipped.length === 0 && scanMain.offscreen.length === 0, JSON.stringify({ small: scanMain.small, clipped: scanMain.clipped }));
  await page.locator('[data-testid=vet-next-btn]').click();
  await sleep(900);
  await shot(page, '15-vet-3.png');
  const vt3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      stage: q('[data-testid=vet-screen]')?.getAttribute('data-stage'),
      reaction: q('[data-testid=vet-reaction]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      covers: document.querySelectorAll('[data-testid^=vet-cover-]').length,
      cards: document.querySelectorAll('[data-testid^=vet-card-]').length,
      block: q('[data-testid=vet-block-hint]')?.textContent?.trim() ?? '',
      emojiInTray: (document.querySelector('[data-testid=vet-tray]')?.innerText.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu) || []),
    };
  });
  const scanVt3 = await scanButtons(page);
  check(`${W}×${H} 동물병원 3단계 — 반전 리액션·단서 맞춤 칩·기념 카드 4종, 트레이 이모지 없음`, vt3.stage === 'result' && vt3.reaction.length > 0 && vt3.covers >= 2 && vt3.cards === 4 && vt3.emojiInTray.length === 0, JSON.stringify({ reaction: vt3.reaction.slice(0, 40), covers: vt3.covers, cards: vt3.cards, emoji: vt3.emojiInTray }));
  check(`${W}×${H} 동물병원 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanVt3.small.length === 0 && scanVt3.clipped.length === 0 && scanVt3.offscreen.length === 0, JSON.stringify({ small: scanVt3.small, clipped: scanVt3.clipped, off: scanVt3.offscreen }));
  await page.locator('[data-testid=vet-complete-btn]').click();
  await sleep(700);
  await shot(page, '16-vet-missing.png');
  const vtMiss = await page.evaluate(() => ({ missing: !!document.querySelector('[data-testid=missing-card]'), result: !!document.querySelector('[data-testid=result-modal]'), items: document.querySelectorAll('[data-testid=missing-card] .missing-list li').length }));
  check(`${W}×${H} 동물병원 완성 누름 — 조건이 남았으면 '거의 다 됐어요!' 모달(또는 결과창)`, vtMiss.missing || vtMiss.result, JSON.stringify(vtMiss));
  await page.locator('[data-testid=missing-ok-btn]').click().catch(() => {});
  await sleep(300);
  await leave(page);

  // ── 5) 부티크 (주문 모드) ──
  setStage('fashion');
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await page.waitForSelector('[data-testid=fashion-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '20-boutique-1.png');
  const fs1 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      cls: q('[data-testid=fashion-screen]')?.className ?? '',
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      back: q('[data-testid=fashion-back-btn]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      steps: [...document.querySelectorAll('.boutique-v2 .v2-step')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      orderChip: q('[data-testid=fa-order-chip]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      tabs: [...document.querySelectorAll('.boutique-v2 .v2-tray-tab')].map((e) => e.innerText.trim()),
      base: vis('[data-testid=fa-dye-tools]'), fabric: vis('[data-testid=fa-fabric-group]'), mix: vis('[data-testid=fa-mix-group]'),
      speech: q('[data-testid=fa-speech]')?.innerText?.trim() ?? '',
    };
  });
  const scanFs1 = await scanButtons(page);
  check(`${W}×${H} 부티크 1단계 — 왼쪽 패널 없음 · [← 꿈꾸는 부티크]·단계 3개·주문 칩`, fs1.cls.includes('boutique-v2') && !fs1.orderPanel && fs1.back === '꿈꾸는 부티크' && fs1.steps.length === 3 && /^.+ \d\/\d$/.test(fs1.orderChip), JSON.stringify({ back: fs1.back, steps: fs1.steps, chip: fs1.orderChip }));
  check(`${W}×${H} 부티크 1단계 — 모양/원단/물감 A/물감 B/섞기 탭 중 '모양'만 펼침`, fs1.tabs.join('/') === '모양/원단/물감 A/물감 B/섞기' && fs1.base && !fs1.fabric && !fs1.mix, JSON.stringify(fs1.tabs));
  check(`${W}×${H} 부티크 1단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안 · 이모지 없음`, scanFs1.small.length === 0 && scanFs1.clipped.length === 0 && scanFs1.offscreen.length === 0 && scanFs1.emoji.length === 0 && scanFs1.removed.length === 0, JSON.stringify({ small: scanFs1.small, clipped: scanFs1.clipped, off: scanFs1.offscreen, emoji: scanFs1.emoji }));
  await page.locator('[data-testid=fa-tab-fabric]').click();
  await sleep(300);
  await page.locator('[data-testid=fa-fabric-velvet]').click();
  await page.locator('[data-testid=fa-tab-dyeA]').click();
  await sleep(300);
  const scanDyeA = await scanButtons(page);
  await page.locator('[data-testid=fa-dye-a-mint]').click();
  await page.locator('[data-testid=fa-tab-dyeB]').click();
  await sleep(300);
  await page.locator('[data-testid=fa-dye-b-cream]').click();
  await page.locator('[data-testid=fa-tab-mix]').click();
  await sleep(400);
  await shot(page, '21-boutique-1-mix.png');
  const fsMix = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return { mix: !!q('[data-testid=fa-mix-group]')?.offsetParent, guide: q('[data-testid=fa-color-guide]')?.innerText?.trim() ?? '', target: !!q('[data-testid=fa-target-row]')?.offsetParent, swatch: window.__MT_FASHION__?.getState?.().colorName ?? '', minus: !!q('[data-testid=fa-mix-minus]')?.offsetParent, plus: !!q('[data-testid=fa-mix-plus]')?.offsetParent };
  });
  const scanMix = await scanButtons(page);
  check(`${W}×${H} 부티크 섞기 탭 — -/+ 와 주문 색 안내, 방향 문장(색이 진해요/연해요)이 보인다`, fsMix.mix && fsMix.target && fsMix.minus && fsMix.plus && (fsMix.guide.length > 0 || /딱 맞아요/.test(await page.evaluate(() => document.querySelector('[data-testid=fa-target-row]')?.innerText ?? ''))), JSON.stringify(fsMix).slice(0, 220));
  check(`${W}×${H} 부티크 섞기 탭 — 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanMix.small.length === 0 && scanMix.clipped.length === 0 && scanMix.offscreen.length === 0, JSON.stringify({ small: scanMix.small, clipped: scanMix.clipped, off: scanMix.offscreen }));
  check(`${W}×${H} 부티크 물감 A 탭 — 칩 8종 ≥44×44 · 잘림 0`, scanDyeA.small.length === 0 && scanDyeA.clipped.length === 0 && scanDyeA.offscreen.length === 0, JSON.stringify({ small: scanDyeA.small, clipped: scanDyeA.clipped }));
  const mixBefore = await page.evaluate(() => window.__MT_FASHION__.getState().mix);
  await page.locator('[data-testid=fa-mix-plus]').click();
  await sleep(250);
  const mixAfter = await page.evaluate(() => window.__MT_FASHION__.getState().mix);
  check(`${W}×${H} 부티크 섞기 — + 를 누르면 B 물감 비율이 오른다(되돌리기로 취소 가능)`, mixAfter === Math.min(100, mixBefore + 10), JSON.stringify({ mixBefore, mixAfter }));
  await page.locator('[data-testid=fa-next-btn]').click();
  await sleep(800);
  await shot(page, '22-boutique-2.png');
  const fs2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return { stage: q('[data-testid=fashion-screen]')?.getAttribute('data-stage'), decos: document.querySelectorAll('.boutique-v2 .v2-tray button[aria-pressed][data-testid^=fa-deco-]').length, clear: !!q('[data-testid=fa-deco-clear]')?.offsetParent, block: q('[data-testid=fa-block-hint]')?.textContent?.trim() ?? '' };
  });
  const scanFs2 = await scanButtons(page);
  check(`${W}×${H} 부티크 2단계 패치 — 패치 6종 + 하나 빼기·모두 빼기`, fs2.stage === 'deco' && fs2.decos === 6 && fs2.clear, JSON.stringify(fs2));
  check(`${W}×${H} 부티크 2단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanFs2.small.length === 0 && scanFs2.clipped.length === 0 && scanFs2.offscreen.length === 0, JSON.stringify({ small: scanFs2.small, clipped: scanFs2.clipped, off: scanFs2.offscreen }));
  await page.locator('[data-testid=fa-deco-flower]').click();
  await sleep(200);
  const ga = await rectOf(page, '[data-testid=fa-garment-area]');
  if (ga) {
    await page.mouse.click(ga.l + ga.w * 0.5, ga.t + ga.h * 0.55);
    await sleep(500);
  }
  await shot(page, '23-boutique-2-placed.png');
  const fsPlaced = await page.evaluate(() => ({ decos: window.__MT_FASHION__.getState().decos.length, toast: document.querySelector('[data-testid=fa-stage-toast]')?.innerText?.trim() ?? '' }));
  check(`${W}×${H} 부티크 패치 — 옷 위를 누르면 패치가 붙는다`, fsPlaced.decos >= 1, JSON.stringify(fsPlaced));
  await page.locator('[data-testid=fa-next-btn]').click();
  await sleep(900);
  await shot(page, '24-boutique-3.png');
  const fs3 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return { stage: q('[data-testid=fashion-screen]')?.getAttribute('data-stage'), runway: !!q('[data-testid=fa-runway]')?.offsetParent, caption: q('[data-testid=fa-runway-caption]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '', checks: document.querySelectorAll('[data-testid^=fa-check-]').length, block: q('[data-testid=fa-block-hint]')?.textContent?.trim() ?? '' };
  });
  const scanFs3 = await scanButtons(page);
  check(`${W}×${H} 부티크 3단계 런웨이 — 무대 캡션·주문 평가 칩·완성 버튼`, fs3.stage === 'runway' && fs3.runway && fs3.caption.length > 0 && fs3.checks >= 1, JSON.stringify(fs3));
  check(`${W}×${H} 부티크 3단계 — 주요 버튼 ≥44×44 · 잘림 0 · 화면 안`, scanFs3.small.length === 0 && scanFs3.clipped.length === 0 && scanFs3.offscreen.length === 0, JSON.stringify({ small: scanFs3.small, clipped: scanFs3.clipped, off: scanFs3.offscreen }));
  await page.locator('[data-testid=fa-complete-btn]').click();
  await sleep(700);
  await shot(page, '25-boutique-missing.png');
  const fsMiss = await page.evaluate(() => ({ missing: !!document.querySelector('[data-testid=missing-card]'), result: !!document.querySelector('[data-testid=result-modal]'), items: document.querySelectorAll('[data-testid=missing-card] .missing-list li').length }));
  check(`${W}×${H} 부티크 완성 누름 — 조건이 남았으면 '거의 다 됐어요!' 모달(또는 결과창)`, fsMiss.missing || fsMiss.result, JSON.stringify(fsMiss));
  await page.locator('[data-testid=missing-ok-btn]').click().catch(() => {});
  await sleep(300);
  await leave(page);

  // ── 6) 자유 창작 — 더보기 [빠르게]로 끝까지 가서 결과 모달까지 (세 직업) ──
  if (FULL) {
    for (const job of ['baker', 'vet', 'fashion']) {
      setStage(`free-${job}`);
      await page.evaluate((j) => window.__MY_TOWN__.getState().openBaker('free', null, j), job);
      await page.waitForSelector(`[data-testid=${job}-screen]`, { timeout: 20000 });
      await sleep(1900);
      let opened = false;
      for (let i = 0; i < 10 && !opened; i++) {
        const moreBtn = await page.locator(`[data-testid=${job}-more-btn]`).count();
        if (moreBtn) { await page.locator(`[data-testid=${job}-more-btn]`).click(); await sleep(220); }
        const quickSel = job === 'baker' ? '[data-testid=baker-quick-btn]' : job === 'vet' ? '[data-testid=vet-quick-btn]' : '[data-testid=fa-quick-btn]';
        const completeSel = job === 'baker' ? '[data-testid=baker-complete-btn]' : job === 'vet' ? '[data-testid=vet-complete-btn]' : '[data-testid=fa-complete-btn]';
        const clicked = await page.evaluate(([q, c]) => {
          const el = document.querySelector(q);
          if (el && el.offsetParent && !el.disabled) { el.click(); return 'q'; }
          const el2 = document.querySelector(c);
          if (el2 && el2.offsetParent && !el2.disabled) { el2.click(); return 'c'; }
          return '';
        }, [quickSel, completeSel]);
        await sleep(650);
        opened = (await page.locator('[data-testid=result-modal]').count()) > 0;
        if (!clicked) break;
      }
      await sleep(400);
      const res = await page.evaluate(() => {
        const m = document.querySelector('[data-testid=result-modal]');
        if (!m) return null;
        const body = m.querySelector('.modal-body');
        const prev = document.querySelector('[data-testid=result-preview-stage]');
        const pb = prev?.getBoundingClientRect(), mb = body?.getBoundingClientRect();
        return { ratio: pb && mb ? pb.width / mb.width : 0, save: !!document.querySelector('[data-testid=save-work-btn]') };
      });
      check(`${W}×${H} ${job} 자유 창작 — 더보기 [빠르게]로 끝까지 → 결과 모달(미리보기 ≥ 50%)`, !!res && res.ratio >= 0.5 && res.save, JSON.stringify(res));
      await shot(page, `30-${job}-free-result.png`);
      await leave(page);
    }
  }

  await ctx.close();
}

for (const [W, H] of RESLIST) {
  try {
    await runRes(W, H);
  } catch (e) {
    check(`${W}×${H} 실행`, false, `EXCEPTION: ${String(e).slice(0, 400)}`);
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
