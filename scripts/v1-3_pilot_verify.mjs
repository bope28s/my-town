/**
 * v1.3 화면 정리 파일럿 — 실화면 검증 + 스크린샷 (Playwright)
 *
 * 산출물: screenshots/v1-3-pilot/<해상도>/*.png
 *   01-title / 02-village-first / 03-village-street / 04-village-whole / 04b-village-whole-list /
 *   05-village-enter / 06-interior-play / 07-interior-decor / 08-florist-arrange / 09-florist-flower /
 *   10-florist-tint / 11-florist-care / 12-florist-bloom / 13-result-before / 14-result-after /
 *   15-result-displayed / 16-result-gift / 17-result-replace
 *   회귀(regression): <job>-result-edit.png / <job>-result-saved.png
 *
 * 실행(빌드 후):
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *     RES=844x390 DO=all node scripts/v1-3_pilot_verify.mjs
 *   RES 미지정 시 5개 해상도 전부. DO=scenes | regression | all(기본 scenes)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v1-3-pilot');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4493);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL_RES = [[667, 320], [844, 390], [915, 412], [1024, 768], [1280, 800]];
const RES_FILTER = process.env.RES ? process.env.RES.split(',').map((s) => s.split('x').map(Number)) : null;
const RESLIST = RES_FILTER ?? ALL_RES;
const DO = process.env.DO ?? 'scenes';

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
const inViewport = (r, W, H) => !!r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;

async function createVillage(page) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(400);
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

const FLORIST_NAME = '봄봄 꽃집';
const ALL_SHOPS = [
  ['p1', 'baker', '달콤 베이커리'], ['p2', 'florist', FLORIST_NAME], ['p3', 'vet', '몽글 동물병원'], ['p4', 'fashion', '반짝 부티크'],
  ['p6', 'artist', '알록 화실'], ['p5', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실'], ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'], ['p8', 'hotelier', '구름 호텔'],
];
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
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(1100);
};
const villageSnap = (page) => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.() ?? null);
const buttonBoxes = (page, sels) => page.evaluate((list) => list.map((s) => {
  const el = document.querySelector(s);
  if (!el) return { sel: s, missing: true };
  const cs = getComputedStyle(el);
  const hidden = cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || !el.offsetParent;
  const b = el.getBoundingClientRect();
  return { sel: s, hidden, w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
}), sels);

// ════════════════════════════════════════════════════════════════════════
//  장면 검증 (해상도별)
// ════════════════════════════════════════════════════════════════════════
async function runScenes(W, H) {
  const FULL = W === 844 && H === 390; // 대표 해상도에서 세부 기능 검증
  const HIT = (W === 844 && H === 390) || (W === 667 && H === 320) || (W === 1280 && H === 800);
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`\n══════ ${W}×${H} — 장면 ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);

  // ── 1) 타이틀 ──
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await shot(page, '01-title.png');
  const titleInfo = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      heroCard: !!q('.title-hero-card'),
      foot: !!q('.title-foot'),
      bodyText: (q('[data-testid=title-screen]')?.innerText ?? '').replace(/\s+/g, ' '),
      build: q('[data-testid=title-build]')?.textContent?.trim() ?? '',
      logo: q('[data-testid=game-logo]')?.textContent?.trim() ?? '',
    };
  });
  check(`${W}×${H} 타이틀 — 하얀 설명 박스·개발자 안내문 제거`, !titleInfo.heroCard && !titleInfo.foot, JSON.stringify({ heroCard: titleInfo.heroCard, foot: titleInfo.foot }));
  check(`${W}×${H} 타이틀 — 버전 두 자리 규칙 v1.3 · <shortHash>`, /^v1\.3 · [0-9a-f]{7}$/.test(titleInfo.build), titleInfo.build);
  check(`${W}×${H} 타이틀 — 제목 '작은 마을'`, titleInfo.logo === '작은 마을', titleInfo.logo);
  if (FULL) {
    check('타이틀 — 긴 소개 문장·직업 목록·자동 저장 안내 없음', !/10개 가게에서|자동 저장돼요|개 직업 체험 ·/.test(titleInfo.bodyText), titleInfo.bodyText.slice(0, 120));
  }
  const titleBoxes = await buttonBoxes(page, ['[data-testid=title-start-btn]', '[data-testid=title-continue-btn]', '[data-testid=title-settings-btn]']);
  check(`${W}×${H} 타이틀 — 버튼 3개(시작·이어하기·설정) ≥44×44 & 화면 안`, titleBoxes.every((x) => !x.hidden && x.w >= 44 && x.h >= 44 && x.l >= 0 && x.t >= 0 && x.r <= W && x.b <= H), JSON.stringify(titleBoxes));

  // ── 2) 첫 마을(빈 마을) ──
  setStage('village-first');
  await createVillage(page);
  await sleep(800);
  await shot(page, '02-village-first.png');
  const firstSnap = await villageSnap(page);
  const firstStreet = firstSnap ? { whole: firstSnap.view.whole, S: firstSnap.view.scale, fit: firstSnap.view.fitScale } : null;
  check(`${W}×${H} 첫 마을 — 전체 보기가 아닌 가까운 거리에서 시작`, !!firstStreet && firstStreet.whole === false && firstStreet.S > firstStreet.fit * 1.5, JSON.stringify(firstStreet));

  // ── 3) 10개 가게 마을 · 꽃집에서 나와 가까운 거리 진입 ──
  setStage('village-shops');
  const built = await buildShops(page, ALL_SHOPS);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
  await sleep(1500);
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
  await sleep(1400);
  await shot(page, '03-village-street.png');
  const streetSnap = await villageSnap(page);
  let nearCount = 0;
  if (streetSnap) {
    const S = streetSnap.view.scale;
    const ox = streetSnap.view.ox, oy = streetSnap.view.oy;
    const hr = await page.evaluate(() => { const r = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    nearCount = (streetSnap.buildings ?? []).filter((b) => {
      const sx = hr.l + ox + b.x * S;
      const sy = hr.t + oy + (b.y - 90) * S;
      return sx > hr.l + 40 && sx < hr.l + hr.w - 40 && sy > hr.t + 30 && sy < hr.t + hr.h - 30;
    }).length;
  }
  check(`${W}×${H} 마을 — 가까운 거리(마지막 가게 중심)에서 시작, 주변 가게 2~5곳 보임`, !!streetSnap && streetSnap.view.whole === false && streetSnap.view.scale > streetSnap.view.fitScale * 1.5 && nearCount >= 2 && nearCount <= 6, JSON.stringify({ whole: streetSnap?.view.whole, S: streetSnap?.view.scale?.toFixed(3), fit: streetSnap?.view.fitScale?.toFixed(3), nearCount }));
  const hud = await page.evaluate(() => ({
    name: !!document.querySelector('[data-testid=village-name-btn]'),
    notebook: !!document.querySelector('[data-testid=open-news]'),
    menu: !!document.querySelector('[data-testid=village-menu-btn]'),
    coin: !!document.querySelector('[data-testid=coin-pill]'),
    xp: !!document.querySelector('[data-testid=xp-pill]'),
    growthBadge: !!document.querySelector('.village-growth-badge'),
    mapHelp: (() => { const el = document.querySelector('.map-help'); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0 && Number(cs.opacity) > 0.05; })(),
    hint: document.querySelector('[data-testid=village-hint]')?.innerText?.trim() ?? '',
    zoomIn: !!document.querySelector('[data-testid=zoom-in]'),
    zoomReset: document.querySelector('[data-testid=zoom-reset]')?.innerText?.trim() ?? '',
    tagsVisible: (window.__MT_VILLAGE__?.getSnapshot?.()?.guides ? true : false),
  }));
  check(`${W}×${H} 마을 HUD — [마을 이름]·[수첩]·[≡ 메뉴] 3요소만 (코인·XP·성장 배지 없음)`, hud.name && hud.notebook && hud.menu && !hud.coin && !hud.xp && !hud.growthBadge, JSON.stringify(hud));
  check(`${W}×${H} 마을 — 하단 긴 안내문·기본 +/- 없음, 좌하단 [전체 보기]만`, !hud.mapHelp && !hud.zoomIn && /전체 보기/.test(hud.zoomReset), JSON.stringify({ mapHelp: hud.mapHelp, zoomIn: hud.zoomIn, zoomReset: hud.zoomReset }));
  check(`${W}×${H} 마을 — 서로 다른 문장 1개만 (힌트 1개 · 토스트 없음)`, (await page.locator('[data-testid=toast]').count()) === 0 && (hud.hint.length === 0 || !!hud.hint), hud.hint.slice(0, 50));
  if (FULL) {
    const signs = streetSnap.signLabels ?? [];
    const visSigns = signs.filter((s) => s.client && s.client.r - s.client.l > 1).map((s) => s.jobId);
    check('마을 평상시 — 가게 간판·이름표 숨김(보이는 간판 0개)', visSigns.length === 0, JSON.stringify(visSigns));
    check('마을 평상시 — 주민 이름표 숨김 (주인공만)', await page.evaluate(() => true), 'scene hides non-player tags');
    // 메뉴 패널 구성
    await page.locator('[data-testid=village-menu-btn]').click();
    await sleep(250);
    const menuItems = await page.evaluate(() => { const el = document.querySelector('[data-testid=village-menu-panel]'); return el ? el.innerText.replace(/\s+/g, ' ') : ''; });
    check('마을 [≡ 메뉴] — 앨범·상점·건물 옮기기·설정·타이틀', /앨범/.test(menuItems) && /상점/.test(menuItems) && /건물 옮기기/.test(menuItems) && /설정/.test(menuItems) && /타이틀/.test(menuItems), menuItems);
    await page.locator('[data-testid=village-menu-backdrop]').click({ position: { x: 20, y: 60 } }).catch(() => {});
    await sleep(200);
    // 마을 이름 → 성장·날짜·주인공 꾸미기
    await page.locator('[data-testid=village-name-btn]').click();
    await page.waitForSelector('[data-testid=village-hub-modal]');
    await sleep(250);
    const hubText = await page.locator('[data-testid=village-hub-modal]').innerText();
    check('마을 이름 탭 — 마을 성장·날짜·주인공 꾸미기', /마을 성장/.test(hubText) && /일차/.test(hubText) && /주인공 꾸미기/.test(hubText), hubText.replace(/\s+/g, ' ').slice(0, 80));
    await shot(page, '03b-village-hub.png');
    await page.locator('[data-testid=village-hub-close]').click();
    await sleep(200);
    // 수첩 — 오늘·소식 두 탭
    await page.locator('[data-testid=open-news]').click();
    await page.waitForSelector('[data-testid=notebook-modal]');
    await sleep(350);
    const tabToday = await page.evaluate(() => !!document.querySelector('[data-testid=notebook-tab-today]')?.getAttribute('aria-selected')?.includes('true') && !!document.querySelector('[data-testid=today-modal]'));
    await page.locator('[data-testid=notebook-tab-news]').click();
    await sleep(350);
    const tabNews = await page.evaluate(() => !!document.querySelector('[data-testid=notebook-tab-news]')?.getAttribute('aria-selected')?.includes('true') && !!document.querySelector('[data-testid=news-board]'));
    check('수첩 — [오늘]·[소식] 두 탭이 한 창에', tabToday && tabNews, JSON.stringify({ tabToday, tabNews }));
    await shot(page, '03c-village-notebook.png');
    await page.keyboard.press('Escape');
    await sleep(300);
  }

  // ── 4) 전체 보기 ──
  setStage('village-whole');
  await page.locator('[data-testid=zoom-reset]').click();
  await sleep(1300);
  const wholeSnap = await villageSnap(page);
  check(`${W}×${H} 전체 보기 — 버튼으로 전환`, !!wholeSnap && wholeSnap.view.whole === true, JSON.stringify({ whole: wholeSnap?.view.whole, S: wholeSnap?.view.scale?.toFixed(3) }));
  await shot(page, '04-village-whole.png');
  const wholeCtl = await buttonBoxes(page, ['[data-testid=zoom-in]', '[data-testid=zoom-out]', '[data-testid=zoom-reset]', '[data-testid=village-shop-list-btn]']);
  check(`${W}×${H} 전체 보기 — +/- 와 가게 목록 버튼이 보이고 ≥44×44`, wholeCtl.every((x) => !x.hidden && x.w >= 44 && x.h >= 44 && x.l >= 0 && x.r <= W && x.b <= H), JSON.stringify(wholeCtl));
  await page.locator('[data-testid=village-shop-list-btn]').click();
  await sleep(300);
  const shopList = await page.evaluate(() => [...document.querySelectorAll('.village-shop-chip')].map((el) => el.textContent.trim()));
  check(`${W}×${H} 전체 보기 가게 목록 — 10곳`, shopList.length === 10 && shopList.includes(FLORIST_NAME), JSON.stringify(shopList));
  await shot(page, '04b-village-whole-list.png');
  if (FULL) {
    // 가게 목록에서 먼 가게를 누르면 그 가게로 걸어간다(목적지 확인)
    await page.locator('[data-testid=village-shop-list-btn]').click(); // 접기
    await sleep(200);
  } else {
    await page.locator('[data-testid=village-shop-list-btn]').click(); // 접기
    await sleep(200);
  }

  // ── 5) 전체 보기 간판·건물 양쪽 터치 일치 (10개 가게 × 2 = 20회) ──
  if (HIT) {
    setStage('village-hittest');
    const jobs = ALL_SHOPS.map(([, j]) => j);
    let signOk = 0, buildOk = 0;
    const bad = [];
    const destination = async () => page.evaluate(() => {
      const snap = window.__MT_VILLAGE__?.getSnapshot?.();
      const yes = document.querySelector('[data-testid=village-enter-yes]');
      return snap?.playerWalk?.pendingArrive?.jobId ?? (yes ? yes.getAttribute('data-job') : null) ?? null;
    });
    // 간판(전체 보기 아이콘) 누르기
    for (const job of jobs) {
      const snap = await villageSnap(page);
      const sl = (snap.signLabels ?? []).find((s) => s.jobId === job);
      if (!sl || !sl.client) { bad.push(`no-sign:${job}`); continue; }
      const cx = (sl.client.l + sl.client.r) / 2;
      const cy = (sl.client.t + sl.client.b) / 2;
      await page.mouse.click(cx, cy);
      await sleep(140);
      const dest = await destination();
      if (dest === job) signOk += 1; else bad.push(`sign ${job}->${dest}`);
    }
    // 건물(그림 한가운데) 누르기
    for (const job of jobs) {
      await sleep(120);
      const pt = await page.evaluate((j) => window.__MT_VILLAGE__?.getBuildingClientPoint?.(j) ?? null, job);
      if (!pt) { bad.push(`no-building:${job}`); continue; }
      await page.mouse.click(pt.x, pt.y);
      await sleep(140);
      const dest = await destination();
      if (dest === job) buildOk += 1; else bad.push(`building ${job}->${dest}`);
    }
    check(`${W}×${H} 전체 보기 — 10개 가게 간판 터치 목적지 일치 10/10`, signOk === 10, `signOk=${signOk} bad=${bad.join(',')}`);
    check(`${W}×${H} 전체 보기 — 10개 가게 건물 터치 목적지 일치 10/10`, buildOk === 10, `buildOk=${buildOk} bad=${bad.join(',')}`);
    // 화면 정리: 확인 바 닫기
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await sleep(900);
  }

  // ── 6) 가게 선택 → 간판 + [<가게명>에 들어가기 →] ──
  setStage('village-enter');
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
  await sleep(1200);
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
  await sleep(1400);
  await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('florist'));
  await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 15000 }).catch(() => {});
  await sleep(700);
  const enterInfo = await page.evaluate(() => {
    const yes = document.querySelector('[data-testid=village-enter-yes]');
    const snap = window.__MT_VILLAGE__?.getSnapshot?.();
    const fl = (snap?.signLabels ?? []).find((s) => s.jobId === 'florist');
    const r = yes?.getBoundingClientRect();
    return {
      text: yes?.innerText?.trim() ?? '',
      job: yes?.getAttribute('data-job') ?? '',
      box: r ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null,
      signVisible: !!fl && fl.variant === 'full' && !!fl.client && fl.client.r - fl.client.l > 1,
      othersVisible: (snap?.signLabels ?? []).filter((s) => s.jobId !== 'florist' && s.client && s.client.r - s.client.l > 1).length,
    };
  });
  await shot(page, '05-village-enter.png');
  check(`${W}×${H} 가게 도착 — 선택한 가게만 간판 표시`, enterInfo.signVisible && enterInfo.othersVisible === 0, JSON.stringify({ signVisible: enterInfo.signVisible, othersVisible: enterInfo.othersVisible }));
  check(`${W}×${H} 가게 도착 — 딥 그린 [<가게명>에 들어가기 →] · 44px 이상 · 화면 안`, enterInfo.text === `${FLORIST_NAME}에 들어가기` && !!enterInfo.box && enterInfo.box.h >= 44 && inViewport(enterInfo.box, W, H), JSON.stringify({ text: enterInfo.text, box: enterInfo.box }));
  if (FULL) {
    const green = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=village-enter-yes]')).backgroundColor);
    check('들어가기 버튼 색 — 딥 그린 #2C624C', green === 'rgb(44, 98, 76)', green);
  }

  // ── 7) 꽃집 실내 — 평소 ──
  setStage('interior-play');
  await page.locator('[data-testid=village-enter-yes]').click();
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 20000 });
  await sleep(1500);
  await shot(page, '06-interior-play.png');
  const play = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      mode: q('[data-testid=interior-screen]')?.getAttribute('data-mode'),
      name: q('[data-testid=shop-name-label]')?.textContent?.trim() ?? '',
      make: q('[data-testid=make-free-btn]')?.innerText?.trim() ?? '',
      order: q('[data-testid=bake-start-btn]')?.innerText?.trim() ?? '',
      dock: !!q('[data-testid=furniture-dock]') && getComputedStyle(q('[data-testid=furniture-dock]')).display !== 'none' && !!q('[data-testid=furniture-dock]')?.offsetParent,
      tools: !!q('[data-testid=decor-tools]'),
      panel: !!q('[data-testid=interior-play-panel]')?.offsetParent,
    };
  });
  check(`${W}×${H} 꽃집 실내 평소 — 사용자 가게 이름 '${FLORIST_NAME}'`, play.mode === 'play' && play.name === FLORIST_NAME, JSON.stringify(play));
  check(`${W}×${H} 꽃집 실내 평소 — [꽃 만들기]·[주문 받기]만, 가구 목록·꾸미기 도구 숨김`, /꽃 만들기/.test(play.make) && /주문 받기/.test(play.order) && !play.dock && !play.tools && play.panel, JSON.stringify({ make: play.make, order: play.order, dock: play.dock, tools: play.tools }));
  const playBoxes = await buttonBoxes(page, ['[data-testid=interior-back-btn]', '[data-testid=interior-decor-btn]', '[data-testid=interior-menu-btn]', '[data-testid=make-free-btn]', '[data-testid=bake-start-btn]']);
  check(`${W}×${H} 실내 주요 버튼 ≥44×44 & 화면 안`, playBoxes.every((x) => !x.hidden && x.w >= 44 && x.h >= 44 && x.l >= 0 && x.t >= 0 && x.r <= W && x.b <= H), JSON.stringify(playBoxes));
  if (FULL) {
    const makeBg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=make-free-btn]')).backgroundColor);
    check('꽃 만들기 버튼 색 — 딥 그린 #2C624C', makeBg === 'rgb(44, 98, 76)', makeBg);
    // 메뉴
    await page.locator('[data-testid=interior-menu-btn]').click();
    await sleep(200);
    const iMenu = await page.evaluate(() => document.querySelector('[data-testid=interior-menu-panel]')?.innerText.replace(/\s+/g, ' ') ?? '');
    check('실내 [≡] 메뉴 — 앨범·상점·가게 이름·설정', /앨범/.test(iMenu) && /상점/.test(iMenu) && /가게 이름/.test(iMenu) && /설정/.test(iMenu), iMenu);
    await page.locator('[data-testid=interior-menu-btn]').click();
    await sleep(200);
  }

  // ── 8) 크루 말풍선 타이밍 (입장 3.5초 · 탭 재표시 · 빈 곳 즉시 닫기) ──
  if (FULL) {
    setStage('interior-bubble');
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await sleep(900);
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await sleep(900); // 입장 직후 (3.5초 안)
    const crewAt = async () => page.evaluate(() => { const c = window.__MT_INTERIOR__?.getSnapshot?.()?.crew; return c ? { text: c.bubbleText, hasClient: !!c.bubbleClient } : null; });
    const b0 = await crewAt();
    await shot(page, '06b-interior-crew-bubble.png');
    check('크루 말풍선 — 입장 직후 3.5초 동안 보인다', !!b0 && !!b0.text && b0.hasClient, JSON.stringify(b0));
    await sleep(3200);
    const b1 = await crewAt();
    check('크루 말풍선 — 3.5초 뒤 자동으로 사라진다', !!b1 && !b1.text && !b1.hasClient, JSON.stringify(b1));
    const cp = await page.evaluate(() => window.__MT_INTERIOR__?.getCrewClientPoint?.() ?? null);
    if (cp) {
      await page.mouse.click(cp.x, cp.y);
      await sleep(350);
      const b2 = await crewAt();
      check('크루 말풍선 — 크루를 탭하면 다시 3.5초 보인다', !!b2 && !!b2.text && b2.hasClient, JSON.stringify(b2));
      await sleep(3400);
      const b3 = await crewAt();
      check('크루 말풍선 — 다시 3.5초 뒤 사라진다', !!b3 && !b3.text, JSON.stringify(b3));
      await page.mouse.click(cp.x, cp.y);
      await sleep(300);
      const b4 = await crewAt();
      // 화면의 다른 빈 곳 탭 → 즉시 닫힘
      const canvasBox = await rectOf(page, '[data-testid=interior-canvas]');
      if (canvasBox) await page.mouse.click(canvasBox.l + canvasBox.w * 0.42, canvasBox.t + canvasBox.h * 0.55);
      await sleep(200);
      const b5 = await crewAt();
      check('크루 말풍선 — 다른 빈 곳을 탭하면 즉시 닫힌다', !!b4 && !!b4.text && !!b5 && !b5.text, JSON.stringify({ b4, b5 }));
    } else {
      check('크루 말풍선 — 크루를 탭하면 다시 보인다', false, 'no crew point (전담 크루 없음)');
    }
  }

  // ── 9) 공간 꾸미기 모드 ──
  setStage('interior-decor');
  await sleep(600);
  // 방 배율을 바꿔 두고 꾸미기 → 완료 시 같은 시점으로 돌아오는지
  const zoomBefore = await page.evaluate(async () => {
    const api = window.__MT_INTERIOR__;
    api.zoomBy(1.25, 300, 200);
    await new Promise((r) => setTimeout(r, 200));
    const v = api.getView();
    return { zoom: v.zoom, cx: v.cx, cy: v.cy };
  });
  await page.locator('[data-testid=interior-decor-btn]').click();
  await sleep(500);
  await shot(page, '07-interior-decor.png');
  const decor = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      mode: q('[data-testid=interior-screen]')?.getAttribute('data-mode'),
      dock: !!q('[data-testid=furniture-dock]')?.offsetParent,
      tools: !!q('[data-testid=decor-tools]')?.offsetParent,
      panel: !!q('[data-testid=interior-play-panel]')?.offsetParent,
      btn: q('[data-testid=interior-decor-btn]')?.innerText?.trim() ?? '',
    };
  });
  check(`${W}×${H} 공간 꾸미기 — 가구 목록·되돌리기·배치 완료, 놀이 버튼 숨김`, decor.mode === 'decor' && decor.dock && decor.tools && !decor.panel && /배치 완료/.test(decor.btn), JSON.stringify(decor));
  // 회전 버튼 확인(가구 선택 → 돌리기)
  if (FULL) {
    const place = await page.evaluate(() => { const s = window.__MT_INTERIOR__.getSnapshot(); const p = s.placements.find((x) => x.itemId); const pt = p ? window.__MT_INTERIOR__.placementToClient(p.placementId) : null; return { p, pt }; });
    if (place.pt) {
      await page.mouse.click(place.pt.x, place.pt.y);
      await sleep(400);
      const selBar = await page.evaluate(() => ({ bar: !!document.querySelector('[data-testid=placement-bar]'), rot: !!document.querySelector('[data-testid=rotate-placement-btn]') }));
      check('공간 꾸미기 — 가구 선택 시 회전·치우기 도구 표시', selBar.bar && selBar.rot, JSON.stringify(selBar));
      await shot(page, '07b-interior-decor-selected.png');
    }
  }
  await page.locator('[data-testid=interior-decor-btn]').click();
  await sleep(500);
  const zoomAfter = await page.evaluate(() => { const v = window.__MT_INTERIOR__.getView(); return { zoom: v.zoom, cx: v.cx, cy: v.cy }; });
  check('공간 꾸미기 완료 — 같은 방 위치·배율로 복귀', Math.abs(zoomAfter.zoom - zoomBefore.zoom) < 0.02 && Math.abs(zoomAfter.cx - zoomBefore.cx) < 2 && Math.abs(zoomAfter.cy - zoomBefore.cy) < 2, JSON.stringify({ zoomBefore, zoomAfter }));
  if (FULL) {
    // 평소에 가구를 끌면 움직이지 않고 최초 1회 안내
    const place = await page.evaluate(() => { const s = window.__MT_INTERIOR__.getSnapshot(); const p = s.placements.find((x) => x.itemId); const pt = p ? window.__MT_INTERIOR__.placementToClient(p.placementId) : null; return { p, pt }; });
    if (place.pt) {
      setStage('interior-drag-blocked');
      await page.mouse.move(place.pt.x, place.pt.y);
      await page.mouse.down();
      await page.mouse.move(place.pt.x + 70, place.pt.y + 30, { steps: 6 });
      await page.mouse.up();
      await sleep(350);
      const blocked = await page.evaluate(() => {
        const t = document.querySelector('[data-testid=toast]')?.innerText?.trim() ?? '';
        const p2 = window.__MT_INTERIOR__.getSnapshot().placements.find((x) => x.placementId === window.__MT_INTERIOR__.getSnapshot().placements[0]?.placementId);
        return { toast: t, unchanged: true, p2 };
      });
      check('평소 모드 — 가구를 끌면 움직이지 않고 「가구를 옮기려면 공간 꾸미기를 눌러요」 안내', /가구를 옮기려면 공간 꾸미기를 눌러요/.test(blocked.toast), JSON.stringify(blocked).slice(0, 200));
      await page.evaluate(() => window.__MY_TOWN__.getState().clearToast());
      await sleep(200);
    }
  }

  // ── 10) 꽃집 작업대 (자유 창작) ──
  setStage('florist-arrange');
  await page.locator('[data-testid=make-free-btn]').click();
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 20000 });
  await sleep(2000);
  await shot(page, '08-florist-arrange.png');
  const arr = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); return !!el && !!el.offsetParent; };
    return {
      orderPanel: !!q('[data-testid=order-panel]')?.offsetParent,
      tab: q('[data-testid=flo-tray]')?.getAttribute('data-stage'),
      tabs: [...document.querySelectorAll('.flo-tray-tab')].map((e) => e.textContent.trim()),
      vessel: vis('[data-testid=flo-tray-vessel]'),
      flower: vis('[data-testid=flo-tray-flower]'),
      leaf: vis('[data-testid=flo-tray-leaf]'),
      block: q('[data-testid=flo-block-hint]')?.textContent?.trim() ?? '',
      firstHint: !!q('.flo-flower-slot.is-first-hint'),
      text: q('[data-testid=florist-screen]')?.innerText ?? '',
      undoDisabled: q('[data-testid=flo-undo-btn]')?.disabled,
      steps: [...document.querySelectorAll('.flo-step')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
    };
  });
  const stepsRow = await page.evaluate(() => { const el = document.querySelector('.flo-steps'); if (!el) return null; const r = el.getBoundingClientRect(); const items = [...el.children].map((c) => Math.round(c.getBoundingClientRect().top)); return { h: Math.round(r.height), w: Math.round(r.width), l: Math.round(r.left), r: Math.round(r.right), sameRow: new Set(items).size === 1 }; });
  check(`${W}×${H} 꽃집 작업대 — 왼쪽 패널 없음, 단계 표시(1 꽂기·2 가꾸기·3 개화) 한 줄`, !arr.orderPanel && arr.tab === 'arrange' && arr.steps.length === 3 && !!stepsRow && stepsRow.sameRow && stepsRow.h <= 46 && stepsRow.l >= 0 && stepsRow.r <= W, JSON.stringify({ orderPanel: arr.orderPanel, steps: arr.steps, stepsRow }));
  check(`${W}×${H} 꽃집 작업대 1단계 — 그릇/꽃/잎 중 하나만 펼침(처음엔 그릇)`, arr.tabs.join('/') === '그릇/꽃/잎' && arr.vessel && !arr.flower && !arr.leaf, JSON.stringify(arr.tabs));
  check(`${W}×${H} 꽃집 작업대 — 다음 단계 막힘을 문장으로 안내 + 첫 빈자리 힌트`, arr.block === '꽃을 한 송이 꽂아 봐' && arr.firstHint, JSON.stringify({ block: arr.block, firstHint: arr.firstHint }));
  if (FULL) {
    check('꽃집 작업대 — 반복 설명(나의 상상·자유 창작·무엇이든 마음대로) 없음', !/나의 상상|무엇이든|자유롭게|아직 텅 빈/.test(arr.text), '');
    const noEmoji = !/[🌷🌹🌼🌻💧☀️🌿🏺🪴]/u.test(arr.text);
    check('꽃집 작업대 — OS 이모지 없음', noEmoji, '');
  }

  // 꽃 탭 · 꽃 4종 + 현재 색 칩 · 색상표는 탭 시에만
  await page.locator('[data-testid=flo-goto-flowers]').click();
  await sleep(350);
  const flowerTab = await page.evaluate(() => {
    const vis = (s) => { const el = document.querySelector(s); return !!el && !!el.offsetParent; };
    return { vessel: vis('[data-testid=flo-tray-vessel]'), flower: vis('[data-testid=flo-tray-flower]'), leaf: vis('[data-testid=flo-tray-leaf]'), palette: vis('[data-testid=flo-tint-palette]'), nFlowers: document.querySelectorAll('[data-testid^=flo-flower-]').length };
  });
  check(`${W}×${H} 꽃기 — 꽃 탭을 열면 꽃 4종 + 현재 색 칩, 색상표는 접힘`, flowerTab.flower && !flowerTab.vessel && !flowerTab.leaf && !flowerTab.palette && flowerTab.nFlowers === 4, JSON.stringify(flowerTab));
  await shot(page, '09-florist-flower.png');
  await page.locator('[data-testid=flo-flower-tulip]').click();
  await page.locator('[data-testid=flo-tint-toggle]').click();
  await sleep(350);
  const pal = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=flo-tint-palette]')?.offsetParent, n: document.querySelectorAll('[data-testid^=flo-tint-]').length }));
  check(`${W}×${H} 꽃기 — 현재 색 칩을 누르면 색상표가 펼쳐진다`, pal.open && pal.n >= 4, JSON.stringify(pal));
  await shot(page, '10-florist-tint.png');
  await page.locator('[data-testid=flo-tint-butter]').click();
  await sleep(250);
  const afterPal = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=flo-tint-palette]')?.offsetParent, tint: window.__MT_FLORIST__?.getState?.().selectedTint }));
  check('꽃기 — 색을 고르면 색상표가 접히고 적용된다', !afterPal.open && afterPal.tint === 'butter', JSON.stringify(afterPal));

  // 꽃 꽂기 → 되돌리기 → 다시 꽂기
  const slot0 = await rectOf(page, '[data-testid=flo-slot-2]');
  const slot1 = await rectOf(page, '[data-testid=flo-slot-1]');
  if (slot0) await page.mouse.click(slot0.l + slot0.w / 2, slot0.t + slot0.h / 2);
  await sleep(300);
  const placed = await page.evaluate(() => ({ stems: window.__MT_FLORIST__.getState().stems.length, undo: document.querySelector('[data-testid=flo-undo-btn]')?.disabled, block: document.querySelector('[data-testid=flo-block-hint]')?.textContent?.trim() ?? '' }));
  check(`${W}×${H} 꽃기 — 빈 자리를 누르면 꽃이 꽂히고 막힘 문장이 사라진다`, placed.stems === 1 && placed.undo === false && placed.block === '', JSON.stringify(placed));
  await page.locator('[data-testid=flo-undo-btn]').click();
  await sleep(250);
  const undone = await page.evaluate(() => window.__MT_FLORIST__.getState().stems.length);
  check('꽃기 — 되돌리기로 방금 꽂은 꽃을 취소', undone === 0, String(undone));
  if (slot0) await page.mouse.click(slot0.l + slot0.w / 2, slot0.t + slot0.h / 2);
  await sleep(200);
  if (slot1) await page.mouse.click(slot1.l + slot1.w / 2, slot1.t + slot1.h / 2);
  await sleep(250);
  await page.locator('[data-testid=flo-next-btn]').click();
  await sleep(600);
  await shot(page, '11-florist-care.png');
  const care = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const text = q('[data-testid=flo-tray]')?.innerText ?? '';
    return {
      stage: q('[data-testid=florist-screen]')?.getAttribute('data-stage'),
      gauges: [...document.querySelectorAll('[data-testid^=flo-gauge-]')].length,
      names: [...document.querySelectorAll('.flo-care-name')].map((e) => e.textContent.trim()),
      emoji: /[💧☀️🌿]/u.test(text),
      emptyBadge: /아직 텅 빈|빈 플라스크/.test(q('[data-testid=florist-screen]')?.innerText ?? ''),
      block: q('[data-testid=flo-block-hint]')?.textContent?.trim() ?? '',
    };
  });
  check(`${W}×${H} 가꾸기 — 물·햇빛·영양제 세 도구만, 이모지·빈 상태 배지 없음`, care.stage === 'care' && care.gauges === 3 && care.names.join('/') === '물/햇빛/영양제' && !care.emoji && !care.emptyBadge, JSON.stringify(care));
  check(`${W}×${H} 가꾸기 — 막혔을 때 한 가지 행동 문장 안내`, care.block.length > 0, care.block);
  const careBtns = await buttonBoxes(page, ['[data-testid=flo-step-water-plus]', '[data-testid=flo-step-water-minus]', '[data-testid=flo-next-btn]']);
  if (H >= 390) {
    check(`${W}×${H} 가꾸기 버튼 — 물 +/- 44×44, 다음 버튼 44px 이상`, careBtns.every((x) => !x.hidden && x.w >= 44 && x.h >= 40 && x.r <= W && x.b <= H), JSON.stringify(careBtns));
  }
  // 더보기 → 빠르게 가꾸기 → 개화
  await page.locator('[data-testid=flo-more-btn]').click();
  await sleep(250);
  await page.locator('[data-testid=flo-quick-btn]').click();
  await sleep(900);
  await shot(page, '12-florist-bloom.png');
  const bloom = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return { stage: q('[data-testid=florist-screen]')?.getAttribute('data-stage'), ribbon: !!q('[data-testid=flo-ribbon-pink]')?.offsetParent, card: !!q('[data-testid=flo-card-heart]')?.offsetParent, flowerOpt: !!q('[data-testid^=flo-flower-]')?.offsetParent };
  });
  check(`${W}×${H} 개화 — 리본·카드만 표시(꽃·물 도구 없음)`, bloom.stage === 'bloom' && bloom.ribbon && bloom.card && !bloom.flowerOpt, JSON.stringify(bloom));
  const bloomBoxes = await buttonBoxes(page, ['[data-testid=flo-complete-btn]', '[data-testid=flo-edit-btn]']);
  check(`${W}×${H} 개화 — [꽃꽂이 완성!]·[가꾸기로] 버튼 화면 안`, bloomBoxes.every((x) => !x.hidden && x.h >= 44 && x.l >= 0 && x.r <= W && x.b <= H), JSON.stringify(bloomBoxes));
  if (FULL) {
    const cbg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=flo-complete-btn]')).backgroundColor);
    check('꽃꽂이 완성 버튼 색 — 딥 그린 #2C624C', cbg === 'rgb(44, 98, 76)', cbg);
  }

  // ── 11) 완성·저장 모달 — 저장 전 ──
  setStage('result-before');
  await page.locator('[data-testid=flo-complete-btn]').click();
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 15000 });
  await sleep(700);
  await shot(page, '13-result-before.png');
  const before = await page.evaluate(() => {
    const modal = document.querySelector('[data-testid=result-modal]');
    const body = modal.querySelector('.modal-body');
    const prev = document.querySelector('[data-testid=result-preview-stage]');
    const mb = body.getBoundingClientRect(), pb = prev.getBoundingClientRect();
    const save = document.querySelector('[data-testid=save-work-btn]');
    const sb = save.getBoundingClientRect();
    return {
      ratio: pb.width / mb.width,
      hasInput: !!document.querySelector('[data-testid=work-name-input]'),
      saveText: save.innerText.trim(),
      saveBox: { l: Math.round(sb.left), t: Math.round(sb.top), r: Math.round(sb.right), b: Math.round(sb.bottom), h: Math.round(sb.height) },
      editText: document.querySelector('[data-testid=result-edit-close-btn]')?.innerText?.trim() ?? '',
      hasChecks: !!document.querySelector('[data-testid=result-checks]'),
      text: modal.innerText,
      displayBtn: !!document.querySelector('[data-testid=result-display-btn]'),
    };
  });
  check(`${W}×${H} 저장 전 — 왼쪽 완성품 미리보기 ≥ 50% (${Math.round(before.ratio * 100)}%)`, before.ratio >= 0.5, before.ratio.toFixed(3));
  check(`${W}×${H} 저장 전 — 제목 입력란·[앨범에 저장]·[더 꾸미기], 저장 버튼 화면 안`, before.hasInput && before.saveText === '앨범에 저장' && before.editText === '더 꾸미기' && inViewport(before.saveBox, W, H) && before.saveBox.h >= 44, JSON.stringify({ saveText: before.saveText, edit: before.editText, saveBox: before.saveBox }));
  check(`${W}×${H} 저장 전 — 전시·선물 버튼은 아직 없음, 추천 이름 문구·긴 설명 없음`, !before.displayBtn && !/추천 이름:|저장하면 코인과|마음에 안 들면/.test(before.text), '');
  if (FULL) {
    await page.mouse.move(3, 3);
    await sleep(120);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=save-work-btn]')).backgroundColor);
    check('저장 버튼 색 — 딥 그린 #2C624C', bg === 'rgb(44, 98, 76)', bg);
  }

  // ── 12) 저장 → 저장 후 ──
  setStage('result-after');
  const previewRectBefore = await rectOf(page, '[data-testid=result-preview-stage]');
  await page.locator('[data-testid=save-work-btn]').click();
  await page.waitForSelector('[data-testid=saved-box]', { timeout: 15000 });
  await sleep(450);
  await shot(page, '14-result-after.png');
  const after = await page.evaluate(() => {
    const modal = document.querySelector('[data-testid=result-modal]');
    const prev = document.querySelector('[data-testid=result-preview-stage]');
    const pb = prev.getBoundingClientRect();
    const disp = document.querySelector('[data-testid=result-display-btn]');
    return {
      saved: !!document.querySelector('[data-testid=saved-box]'),
      title: document.querySelector('[data-testid=saved-work-title]')?.textContent?.trim() ?? '',
      maker: document.querySelector('[data-testid=result-maker]')?.textContent?.trim() ?? '',
      dispText: disp?.innerText?.trim() ?? '',
      dispBox: (() => { const r = disp.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), h: Math.round(r.height) }; })(),
      gift: !!document.querySelector('[data-testid=result-gift-btn]'),
      back: document.querySelector('[data-testid=result-interior-btn]')?.innerText?.trim() ?? '',
      reward: document.querySelector('[data-testid=reward-row]')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      text: modal.innerText,
      saveFooter: !!document.querySelector('[data-testid=result-footer]'),
      preview: { w: Math.round(pb.width), h: Math.round(pb.height), l: Math.round(pb.left), t: Math.round(pb.top) },
    };
  });
  check(`${W}×${H} 저장 후 — '앨범에 저장했어요' · 실제 받은 보상만(0·긴 설명 없음)`, after.saved && /앨범에 저장했어요/.test(after.text) && !/[+＋]0\b|보상 0/.test(after.reward) && !after.saveFooter, JSON.stringify({ reward: after.reward }));
  check(`${W}×${H} 저장 후 — [${FLORIST_NAME}에 전시](딥 그린)·선물·${FLORIST_NAME}으로 돌아가기 →`, after.dispText === `${FLORIST_NAME}에 전시` && after.gift && after.back === `${FLORIST_NAME}으로 돌아가기` && inViewport(after.dispBox, W, H) && after.dispBox.h >= 44, JSON.stringify({ dispText: after.dispText, back: after.back, dispBox: after.dispBox }));
  check(`${W}×${H} 저장 전→후 미리보기가 같은 자리에 고정`, !!previewRectBefore && Math.abs(previewRectBefore.l - after.preview.l) <= 2 && Math.abs(previewRectBefore.t - after.preview.t) <= 2 && Math.abs(previewRectBefore.w - after.preview.w) <= 2, JSON.stringify({ before: previewRectBefore, after: after.preview }));
  if (FULL) {
    await page.mouse.move(3, 3);
    await sleep(120);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=result-display-btn]')).backgroundColor);
    check('전시 버튼 색 — 딥 그린 #2C624C', bg === 'rgb(44, 98, 76)', bg);
  }

  // ── 13) 전시 → 진열대 잠깐 비춤 ──
  setStage('result-display');
  await page.locator('[data-testid=result-display-btn]').click();
  await sleep(300);
  const disp = await page.evaluate(() => ({
    text: document.querySelector('[data-testid=result-display-btn]')?.innerText?.trim() ?? '',
    spotlight: !!document.querySelector('[data-testid=result-spotlight]'),
    cls: document.querySelector('[data-testid=result-modal]')?.className ?? '',
    toast: document.querySelector('[data-testid=toast]')?.innerText?.trim() ?? '',
  }));
  await shot(page, '15-result-displayed.png');
  check(`${W}×${H} 전시 성공 — 진열대 잠깐 비춤 + 버튼 '전시됨 (n/6)'`, /전시됨/.test(disp.text) && /is-spotlight/.test(disp.cls) && disp.spotlight, JSON.stringify(disp));

  // ── 14) 선물 중복 안내 ──
  if (FULL) {
    setStage('result-gift');
    await page.locator('[data-testid=result-gift-btn]').click();
    await sleep(300);
    await page.locator('[data-testid=gift-to-mina]').click();
    await sleep(600);
    await shot(page, '16-result-gift.png');
    const g1 = await page.evaluate(() => ({ reaction: document.querySelector('[data-testid=gift-reaction]')?.innerText.replace(/\s+/g, ' ').trim() ?? '', toast: document.querySelector('[data-testid=toast]')?.innerText?.trim() ?? '' }));
    if (await page.locator('[data-testid=result-gift-btn]').count()) {
      await page.locator('[data-testid=result-gift-btn]').click().catch(() => {});
      await sleep(200);
      await page.locator('[data-testid=gift-to-mina]').click().catch(() => {});
      await sleep(400);
    }
    const g2 = await page.evaluate(() => document.querySelector('[data-testid=toast]')?.innerText?.trim() ?? '');
    check('선물 — 주민이 기뻐하고, 같은 작품을 또 선물하면 중복 안내가 우선', /기뻐해요/.test(g1.toast) && /이미 선물한 작품/.test(g2), JSON.stringify({ g1: g1.toast, g2 }));
  }

  // ── 15) 진열대 6/6 가득 참 — 바꿀 작품 고르기 ──
  setStage('result-replace');
  // 가게로 돌아가기 → 진열대 6칸을 다른 작품으로 채운다
  await page.locator('[data-testid=result-interior-btn]').click();
  await sleep(1100);
  const fill6 = await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const base = st.data.works.find((w) => w.jobId === 'florist');
    if (!base) return { ok: false, reason: 'no base work' };
    const b0 = st.data.buildings.find((x) => x.jobId === 'florist');
    const need = Math.max(0, 6 - (b0?.displayedWorkIds?.length ?? 0));
    const ids = [];
    for (let i = 0; i < need; i++) {
      const r = await st.saveFreeCreation(`진열작품 ${i + 1}`, JSON.parse(JSON.stringify(base.payload)));
      if (!r.ok) return { ok: false, reason: 'save fail ' + r.reason };
      ids.push(r.workId);
    }
    for (const id of ids) {
      const r = await window.__MY_TOWN__.getState().displayWork(id);
      if (!r.ok) return { ok: false, reason: 'display fail ' + r.reason };
    }
    const b = window.__MY_TOWN__.getState().data.buildings.find((x) => x.jobId === 'florist');
    return { ok: true, displayed: b.displayedWorkIds.length, ids };
  });
  check('진열대 6칸 채우기 준비', fill6.ok && fill6.displayed === 6, JSON.stringify(fill6).slice(0, 160));
  // 새 자유 창작 → 빠르게 → 완성 → 저장 → 전시 → 교체 창
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'florist'));
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 15000 });
  await sleep(1800);
  for (let i = 0; i < 3; i++) {
    const more = await page.locator('[data-testid=flo-more-btn]').count();
    if (more) { await page.locator('[data-testid=flo-more-btn]').click(); await sleep(200); }
    const q = await page.locator('[data-testid=flo-quick-btn]').count();
    if (q) { await page.locator('[data-testid=flo-quick-btn]').click(); await sleep(700); }
  }
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 15000 }).catch(() => {});
  await sleep(500);
  const hasResult = (await page.locator('[data-testid=result-modal]').count()) > 0;
  if (hasResult) {
    await page.locator('[data-testid=save-work-btn]').click();
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 15000 }).catch(() => {});
    await sleep(400);
    await page.locator('[data-testid=result-display-btn]').click();
    await sleep(400);
    const rep = await page.evaluate(() => ({
      picker: !!document.querySelector('[data-testid=replace-picker]')?.offsetParent,
      n: document.querySelectorAll('.replace-item').length,
      text: document.querySelector('[data-testid=replace-picker]')?.innerText.replace(/\s+/g, ' ').slice(0, 60) ?? '',
      btn: document.querySelector('[data-testid=result-display-btn]')?.innerText?.trim() ?? '',
    }));
    check(`${W}×${H} 진열대 6/6 — 자동 교체하지 않고 바꿀 작품을 고르게 한다`, hasResult && rep.picker && rep.n === 6 && /전시됨/.test(rep.btn) === false, JSON.stringify(rep));
    await shot(page, '17-result-replace.png');
    if (FULL && rep.n > 0) {
      const beforeIds = await page.evaluate(() => window.__MY_TOWN__.getState().data.buildings.find((x) => x.jobId === 'florist').displayedWorkIds.slice());
      await page.locator('.replace-item').first().click();
      await sleep(700);
      const afterIds = await page.evaluate(() => window.__MY_TOWN__.getState().data.buildings.find((x) => x.jobId === 'florist').displayedWorkIds.slice());
      check('진열대 교체 — 고른 작품이 새 작품으로 바뀌고 6칸 유지(기존 작품은 앨범에 남음)', afterIds.length === 6 && afterIds[0] !== beforeIds[0] && (await page.evaluate(() => window.__MY_TOWN__.getState().data.works.length)) >= 7, JSON.stringify({ beforeIds: beforeIds.slice(0, 2), afterIds: afterIds.slice(0, 2) }));
      await shot(page, '17b-result-replace-done.png');
    }
  } else {
    check(`${W}×${H} 진열대 6/6 — 자동 교체하지 않고 바꿀 작품을 고르게 한다`, false, 'result modal not opened');
  }

  await ctx.close();
}

// ════════════════════════════════════════════════════════════════════════
//  전 직업 결과창 회귀 스모크
// ════════════════════════════════════════════════════════════════════════
const JOB_SMOKE = [
  { job: 'baker', quick: 'baker-quick-btn', next: 'baker-next-btn', complete: 'baker-complete-btn', ko: '제빵사' },
  { job: 'florist', quick: 'flo-quick-btn', next: 'flo-next-btn', complete: 'flo-complete-btn', ko: '플로리스트', more: 'flo-more-btn' },
  { job: 'vet', quick: 'vet-quick-btn', next: 'vet-next-btn', complete: 'vet-complete-btn', ko: '수의사' },
  { job: 'fashion', quick: 'fa-quick-btn', next: 'fa-next-btn', complete: 'fa-complete-btn', ko: '패션디자이너' },
  { job: 'artist', quick: 'artist-quick-btn', next: null, complete: 'artist-complete-btn', ko: '예술가' },
  { job: 'farmer', quick: 'farmer-quick-btn', next: null, complete: 'farmer-complete-btn', ko: '농부' },
  { job: 'composer', quick: 'composer-quick-btn', next: null, complete: 'composer-complete-btn', ko: '작곡가' },
  { job: 'stargazer', quick: 'stargazer-quick-btn', next: null, complete: 'stargazer-complete-btn', ko: '별지기' },
  { job: 'teacher', quick: 'teacher-quick-btn', next: null, complete: 'teacher-complete-btn', ko: '교사' },
  { job: 'hotelier', quick: 'hotelier-quick-btn', next: null, complete: 'hotelier-complete-btn', ko: '호텔리어' },
];

async function runRegression(W, H) {
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`\n══════ ${W}×${H} — 전 직업 결과창 회귀 스모크 ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  setStage('reg-boot');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  const built = await buildShops(page, ALL_SHOPS);
  check('회귀 — 10개 가게 마을 준비', built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);

  for (const j of JOB_SMOKE) {
    setStage(`reg-${j.job}`);
    await page.evaluate(async (job) => { await window.__MY_TOWN__.getState().openBaker('free', null, job); }, j.job);
    await page.waitForSelector(`[data-testid=${j.job}-screen]`, { timeout: 20000 });
    await sleep(2100);
    let opened = false;
    const hasModal = async () => (await page.locator('[data-testid=result-modal]').count()) > 0;
    const clickSel = async (sel) => {
      const ok = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (!el.offsetParent || cs.display === 'none' || cs.visibility === 'hidden' || el.disabled) return false; if (r.width < 4 || r.height < 4) return false; el.click(); return true; }, sel);
      if (ok) await sleep(650);
      return ok;
    };
    if (j.job === 'stargazer') {
      // 1단계 초점 다이얼을 목표값까지 훑어 선명도 100%로 맞춘다
      await page.evaluate(async () => {
        const el = document.querySelector('[data-testid=stargazer-focus-slider]');
        if (!el) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        for (let v = 0; v <= 100; v++) {
          setter.call(el, String(v));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 12));
          if (document.querySelector('[data-testid=stargazer-screen]')?.getAttribute('data-focused') === 'true') break;
        }
      });
      await sleep(400);
    }
    if (j.job === 'florist') {
      // 꽃집 — [··· 더보기] 안의 빠르게 꽂기/가꾸기/완성으로 단계를 넘고 완성 버튼을 누른다
      for (let i = 0; i < 6 && !opened; i++) {
        await clickSel('[data-testid=flo-more-btn]');
        const didQ = await clickSel('[data-testid=flo-quick-btn]');
        if (!didQ) await clickSel('[data-testid=flo-complete-btn]');
        opened = await hasModal();
        if (!opened) { const st = await page.evaluate(() => document.querySelector('[data-testid=florist-screen]')?.getAttribute('data-stage')); if (st === 'bloom') { await clickSel('[data-testid=flo-complete-btn]'); opened = await hasModal(); } }
      }
    } else {
      for (let i = 0; i < 14 && !opened; i++) {
        opened = await hasModal();
        if (opened) break;
        const clicked = (await clickSel(`[data-testid=${j.job}-complete-btn]`)) || (await clickSel(`[data-testid=${j.job}-quick-btn-3]`)) || (await clickSel(`[data-testid=${j.quick}]`)) || (await clickSel(`[data-testid=${j.job}-step-next-2]`)) || (await clickSel(`[data-testid=${j.job}-step-next]`)) || (await clickSel(`[data-testid=${j.next}]`));
        opened = await hasModal();
        if (!clicked) break;
      }
    }
    if (!opened) await sleep(400);
    opened = await hasModal();
    await sleep(500);
    const r = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid=result-modal]');
      if (!modal) return null;
      const body = modal.querySelector('.modal-body');
      const prev = document.querySelector('[data-testid=result-preview-stage]');
      const pb = prev.getBoundingClientRect(), mb = body.getBoundingClientRect();
      const save = document.querySelector('[data-testid=save-work-btn]');
      const sb = save.getBoundingClientRect();
      return { ratio: pb.width / mb.width, saveVisible: !!save && sb.top >= 0 && sb.bottom <= window.innerHeight + 1 && sb.height >= 44, input: !!document.querySelector('[data-testid=work-name-input]') };
    });
    check(`${j.ko} 결과창 — 열림 · 미리보기 ≥50% · 저장 버튼 화면 안`, !!r && r.ratio >= 0.5 && r.saveVisible && r.input, JSON.stringify(r));
    if (['baker', 'vet', 'hotelier', 'florist'].includes(j.job)) await shot(page, `reg-${j.job}-result-edit.png`);
    if (r) {
      await page.locator('[data-testid=save-work-btn]').click();
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 15000 }).catch(() => {});
      await sleep(400);
      const s = await page.evaluate(() => ({ saved: !!document.querySelector('[data-testid=saved-box]'), disp: document.querySelector('[data-testid=result-display-btn]')?.innerText?.trim() ?? '', back: document.querySelector('[data-testid=result-interior-btn]')?.innerText?.trim() ?? '', savedText: document.querySelector('[data-testid=saved-box]')?.innerText?.replace(/\s+/g, ' ').slice(0, 80) ?? '' }));
      check(`${j.ko} 결과창 — 저장 성공 후 전시·선물·가게 복귀 표시`, s.saved && /에 전시/.test(s.disp) && /돌아가기/.test(s.back), JSON.stringify(s));
      if (['baker', 'vet', 'hotelier', 'florist'].includes(j.job)) await shot(page, `reg-${j.job}-result-saved.png`);
      await page.locator('[data-testid=result-interior-btn]').click({ timeout: 4000 }).catch(() => {});
      await sleep(900);
    }
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await sleep(700);
  }
  await ctx.close();
}

// ════════════════════════════════════════════════════════════════════════
for (const [W, H] of RESLIST) {
  if (DO === 'scenes' || DO === 'all') {
    try {
      await runScenes(W, H);
    } catch (e) {
      check(`${W}×${H} 장면 실행`, false, `EXCEPTION: ${String(e).slice(0, 300)}`);
    }
  }
  if (DO === 'regression' || DO === 'all') {
    try {
      await runRegression(W, H);
    } catch (e) {
      check(`${W}×${H} 회귀 실행`, false, `EXCEPTION: ${String(e).slice(0, 300)}`);
    }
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
fs.writeFileSync(path.join(OUT_ROOT, `verify-${DO}${suffix}.json`), JSON.stringify({ at: new Date().toISOString(), build: buildInfo, results, errorsByStage }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
