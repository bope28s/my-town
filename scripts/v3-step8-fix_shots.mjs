/**
 * v3 8+9단계 시안 피드백 수정 검증 + 대표 스크린샷 (Playwright)
 *  1) 마을 지도 좌우 쏠림 보정 — 전체 보기(resetView)에서 마을 콘텐츠가 화면 가로 정중앙에 놓이고
 *     좌우 여백이 같은지, 상단 HUD·지도 버튼이 이름표·건물을 가리지 않는지 4개 해상도에서 수치로 확인한다.
 *     기본 포커스(computeFocus)·건물 포커스(focusBuilding)는 지도 경계(MAP_BOUNDS) 밖으로 한쪽이
 *     과도하게 비지 않는지(clampMapX/clampMapY) 4곳 가게로 확인한다.
 *  2) 농부 텃밭 성장 0~2단계 3D 점토 에셋(씨앗·새싹·작물 색 꽃) — 2단계 무대에서 네 칸을
 *     씨앗(0) / 새싹(1) / 꽃(2) / 열매(3)로 키워 한 화면에 담고, 사용한 스테이지 에셋 경로를 확인한다.
 *
 *  대상 해상도: 667×320, 740×360, 912×440, 1280×800
 *  출력: screenshots/v3-step8-fix/{vp}/*.png · summary.json (+ 대표 3종은 screenshots/v3-step8-fix/ 루트에 복사)
 *  실행: npm run build 후 LD_LIBRARY_PATH=... TMPDIR=... node scripts/v3-step8-fix_shots.mjs [ONLY=912x440]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE = !!process.env.URL;
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step8-fix');
const PORT = Number(process.env.PORT ?? 4365);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'];
const launchBrowser = () => chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '740x360', viewport: { width: 740, height: 360 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 2, isMobile: false, hasTouch: false, mobile: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

function waitForServer(url, timeoutMs = 25000) {
  const t0 = Date.now();
  return (async () => {
    while (Date.now() - t0 < timeoutMs) {
      try {
        const res = await fetch(url);
        if (res.ok) return true;
      } catch {
        /* retry */
      }
      await sleep(200);
    }
    return false;
  })();
}

/** FarmerScreen plotRectsFor('beds4') 와 같은 값 — 밭 칸(논리 좌표 1000×560) */
function plotRects(layout = 'beds4') {
  const count = layout === 'beds6' ? 6 : 4;
  const cols = count === 6 ? 3 : 2;
  const rows = 2;
  const area = { x: 30, y: 58, w: 610, h: 478 };
  const gap = 16;
  const cw = (area.w - gap * (cols - 1)) / cols;
  const ch = (area.h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return { x: area.x + c * (cw + gap), y: area.y + r * (ch + gap), w: cw, h: ch };
  });
}

const r1 = (n) => Math.round(n * 10) / 10;

async function runViewport(cfg) {
  const browser = await launchBrowser();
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
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`);
      console.log('    !! console.error at', curStage, JSON.stringify(msg.text()).slice(0, 160));
    }
  });
  page.on('pageerror', (err) => pageErrors.push(`[${curStage}] ${String(err)}`));

  const shot = async (p, name) => {
    // '@이름' 은 screenshots/v3-step8-fix/ 루트(대표 스크린샷), 그 외에는 해상도 폴더
    const file = name.startsWith('@') ? path.join(OUT, `${name.slice(1)}.png`) : path.join(dir, `${name}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      await p.screenshot({ path: file });
    } catch {
      await sleep(300);
      await p.screenshot({ path: file });
    }
    await sleep(120);
    return file;
  };
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    try {
      await loc.click({ timeout: 5000 });
    } catch {
      await loc.click({ timeout: 5000, force: true });
    }
  };
  const tapSoft = async (p, sel) => {
    await p.evaluate((s) => {
      const el = document.querySelector(s);
      if (el) el.click();
    }, sel);
    await sleep(80);
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const fsnap = () => page.evaluate(() => window.__MT_FARMER__?.getState() ?? null);
  const rectOf = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    }, sel);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const waitFarmer = async () => {
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_FARMER__, null, { timeout: 12000 });
    await sleep(450);
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 8; i++) {
      if ((await page.locator('[data-testid=event-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=event-celebration-ok]');
        await sleep(280);
        continue;
      }
      if ((await page.locator('[data-testid=growth-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=growth-celebration-ok]');
        await sleep(280);
        continue;
      }
      break;
    }
  };
  /** 헤드리스에서는 프레임이 느려 카메라 비행이 길다 — 카메라가 멈출 때까지 기다린다 */
  const settleCamera = async () => {
    await page
      .waitForFunction(
        () => {
          const v = window.__MT_VILLAGE__?.getSnapshot?.()?.view;
          if (!v) return false;
          if (v.flying) {
            const st0 = window.__settleCam || (window.__settleCam = { k: '', n: 0 });
            st0.k = '';
            st0.n = 0;
            return false;
          }
          const k = `${v.scale.toFixed(5)}|${v.cx.toFixed(2)}|${v.cy.toFixed(2)}|${v.z.toFixed(4)}`;
          const st = window.__settleCam || (window.__settleCam = { k: '', n: 0 });
          if (st.k === k) st.n += 1;
          else {
            st.k = k;
            st.n = 1;
          }
          return st.n >= 4;
        },
        null,
        { timeout: 15000, polling: 130 },
      )
      .catch(() => {});
  };
  const buildShops = async (list) => {
    await page.evaluate(async (jobs) => {
      for (const [plotId, jobId, shopName] of jobs) {
        const s = window.__MY_TOWN__.getState();
        s.dismissGrowthCelebration();
        s.openBuildShop(plotId);
        await new Promise((r) => setTimeout(r, 50));
        const okk = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
        window.__MY_TOWN__.getState().dismissGrowthCelebration();
        await new Promise((r) => setTimeout(r, 50));
        if (!okk) return false;
      }
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      return true;
    }, list);
    await sleep(400);
    await dismissCelebrations();
    await sleep(250);
  };
  /** HUD(상단 바·칩·성장 배지·힌트·지도 버튼)의 페이지 좌표 사각형 */
  const hudRects = async () =>
    page.evaluate(() => {
      const out = [];
      for (const q of ['.village-screen .hud', '.village-player-bar', '.village-growth', '.village-growth-badge', '.village-hint-wrap', '.map-controls', '.village-finale-banner']) {
        const el = document.querySelector(q);
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        out.push({ q, l: r.left, t: r.top, r: r.right, b: r.bottom });
      }
      return out;
    });
  const overlaps = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  /** 현재 카메라 상태 측정 — 콘텐츠(부지·가게) 화면 범위, 지도 배경 화면 범위, HUD 겹침 */
  const measureView = async () => {
    const snap = await vsnap();
    const v = snap.view;
    const S = v.scale;
    const ox = v.vw / 2 - v.cx * S;
    const oy = v.vh / 2 - v.cy * S;
    const box = snap.fitBox;
    const content = box ? { l: ox + box.minX * S, r: ox + box.maxX * S, t: oy + box.minY * S, b: oy + box.maxY * S } : null;
    const map = { l: ox, r: ox + 2400 * S, t: oy - 300 * S, b: oy + 1600 * S };
    const host = await rectOf('[data-testid=village-canvas]');
    const hud = await hudRects();
    const labelHits = [];
    for (const lb of snap.signLabels ?? []) {
      for (const h of hud) if (overlaps(lb.client, h)) labelHits.push(`${lb.jobId}(${lb.variant})x${h.q}`);
    }
    return { snap, v, S, ox, oy, content, map, host, hud, labelHits };
  };
  /** 건물 포커스 — 지도가 화면을 덮거나(배경 밖 빈 곳 없음) 좌우 여백이 같아야 하고, 그 가게 건물이 HUD 에 가리지 않는다.
   *  포커스 배율이 전체 보기와 비슷해 전체 보기로 대체된 경우에는 콘텐츠(부지·가게) 기준 좌우 균형을 본다. */
  const focusCheck = async (jobId, label) => {
    await page.evaluate((j) => window.__MT_VILLAGE__.focusBuilding(j), jobId);
    await sleep(500);
    await settleCamera();
    const m = await measureView();
    const v = m.v;
    const vw = v.vw;
    const vh = v.vh;
    const mapW = m.map.r - m.map.l;
    const mapH = m.map.b - m.map.t;
    const mapFillsX = mapW >= vw - 1;
    const mapFillsY = mapH >= vh - 1;
    const mL = m.map.l;
    const mR = vw - m.map.r;
    const mT = m.map.t;
    const mB = vh - m.map.b;
    const c = m.content;
    const cL = c.l;
    const cR = vw - c.r;
    const cMidErr = Math.abs((c.l + c.r) / 2 - vw / 2);
    const mapBalOk = mapFillsX ? mL <= 1 && mR <= 1 : Math.abs(mL - mR) <= 2;
    const contentBalOk = cMidErr <= 1 && Math.abs(cL - cR) <= 2;
    const xOk = v.whole ? contentBalOk : mapBalOk;
    // 세로는 지도 밖 빈 배경이 상·하단 HUD 가 덮는 띠(insets.top/bottom) 밖으로 보이지 않아야 한다
    const insT = v.insets ? v.insets.top : 0;
    const insB = v.insets ? v.insets.bottom : 0;
    const yOk = v.whole ? c.t >= 40 && vh - c.b >= 8 : mapFillsY ? mT <= insT + 2 && mB <= insB + 2 : Math.abs(mT - mB) <= 4;
    const bp = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), jobId);
    const host = m.host;
    const bpIn = !!bp && bp.x > host.l + 10 && bp.x < host.r - 10 && bp.y > host.t + 8 && bp.y < host.b - 8;
    const bpHit = !!bp && m.hud.some((h) => bp.x >= h.l && bp.x <= h.r && bp.y >= h.t && bp.y <= h.b);
    // 그 가게의 간판 라벨(이름표/아이콘)이 HUD 에 가리지 않는지 (다른 가게 아이콘은 화면 구석에 있어 HUD 와 겹칠 수 있다)
    const ownLabel = (m.snap.signLabels ?? []).find((x) => x.jobId === jobId);
    const ownHit = ownLabel ? m.hud.some((h) => overlaps(ownLabel.client, h)) : false;
    const detail = {
      whole: v.whole,
      scale: +m.S.toFixed(4),
      mapMargins: { l: r1(mL), r: r1(mR), t: r1(mT), b: r1(mB) },
      hudBand: { top: r1(insT), bottom: r1(insB) },
      contentMargins: { l: r1(cL), r: r1(cR), midErr: Math.round(cMidErr * 100) / 100 },
      mapFillsX,
      mapFillsY,
      building: bp ? { x: Math.round(bp.x), y: Math.round(bp.y) } : null,
    };
    ok(`${label}: 좌우 균형 — ${v.whole ? '전체 보기로 대체돼 콘텐츠가 화면 정중앙' : mapFillsX ? '지도가 화면을 덮어 빈 띠 없음' : '지도 좌우 여백 대칭'}`, xOk && yOk, JSON.stringify(detail));
    ok(`${label}: 가게 건물·간판 라벨이 화면 안에 있고 HUD 에 가리지 않는다`, bpIn && !bpHit && !ownHit, JSON.stringify({ bpIn, bpHit, ownHit, otherLabelHits: m.labelHits }));
    return m;
  };

  try {
    // ── 0) 새 마을 시작 ──
    curStage = 'create-village';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(450);
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(220);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(260);
    await page.locator('[data-testid=village-name-input]').fill('별빛 마을');
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(260);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tapSoft(page, '[data-testid=enter-village-btn]');
    await waitVillage();

    // ── 1) 첫 4가게(빵집·꽃집·동물병원·부티크) — 포커스 보기(clampMapX/Y) 검증 ──
    curStage = 'build-4-shops';
    {
      await page.evaluate(async () => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 5000 } });
      });
      await buildShops([
        ['p1', 'baker', '달콤 베이커리'],
        ['p2', 'florist', '꽃송이 꽃집'],
        ['p3', 'vet', '몽글 동물병원'],
        ['p4', 'fashion', '반짝 부티크'],
      ]);
      ok('① 첫 4가게를 지은 마을', (await state()).data.buildings.length === 4, '');
      await settleCamera();
      const dB = await measureView();
      const vB = dB.v;
      // 기본 포커스(computeFocus): 좌우로 한쪽만 과도하게 비지 않는다.
      //  - 포커스 배율이면 지도가 화면을 덮거나(빈 띠 없음) 좌우 대칭, 전체 보기로 대체되면 콘텐츠가 화면 정중앙
      const mapW0 = dB.map.r - dB.map.l;
      const fills0 = mapW0 >= vB.vw - 1;
      const mL0 = dB.map.l;
      const mR0 = vB.vw - dB.map.r;
      const c0 = dB.content;
      const cMidErr0 = Math.abs((c0.l + c0.r) / 2 - vB.vw / 2);
      const ok0 = vB.whole ? cMidErr0 <= 1 && Math.abs(c0.l - (vB.vw - c0.r)) <= 2 : fills0 ? mL0 <= 1 && mR0 <= 1 : Math.abs(mL0 - mR0) <= 2;
      ok(
        '① 기본 포커스(computeFocus) — 지도가 경계 밖으로 과하게 비지 않는다 (clampMapX/Y)',
        ok0 && dB.labelHits.length === 0,
        JSON.stringify({ whole: vB.whole, scale: +dB.S.toFixed(4), mapL: r1(mL0), mapR: r1(mR0), mapFillsX: fills0, contentMidErr: Math.round(cMidErr0 * 100) / 100, labelHits: dB.labelHits }),
      );
      await shot(page, 'village-default-4shops');
    }
    curStage = 'focus-baker';
    await focusCheck('baker', '② 빵집 포커스');
    await shot(page, 'village-focus-baker');
    curStage = 'focus-vet';
    await focusCheck('vet', '② 동물병원 포커스(오른쪽 끝 부지)');
    await shot(page, 'village-focus-vet');
    curStage = 'focus-florist';
    await focusCheck('florist', '② 꽃집 포커스(위쪽 부지)');
    await shot(page, 'village-focus-florist');

    // ── 2) 나머지 3가게(예술가·농부·작곡가)까지 7가게 → 전체 보기 좌우 균형 ──
    curStage = 'build-7-shops';
    await buildShops([
      ['p6', 'artist', '알록 화실'],
      ['p5', 'farmer', '햇살 농장'],
      ['p7', 'composer', '별빛 음악실'],
    ]);
    ok('③ 7가게를 모두 지은 마을', (await state()).data.buildings.length === 7, '');

    curStage = 'whole-view';
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(600);
    await settleCamera();
    {
      const m = await measureView();
      const v = m.v;
      const c = m.content;
      const left = c.l;
      const right = v.vw - c.r;
      const midErr = Math.abs((c.l + c.r) / 2 - v.vw / 2);
      const mapL = m.map.l;
      const mapR = v.vw - m.map.r;
      const topPad = c.t;
      const bottomPad = v.vh - c.b;
      ok(
        '④ 전체 보기 — 마을(부지·가게)이 화면 가로 정중앙에 놓이고 좌우 여백이 같다',
        v.whole === true && midErr <= 1 && Math.abs(left - right) <= 2,
        JSON.stringify({ whole: v.whole, scale: +m.S.toFixed(4), contentLeft: r1(left), contentRight: r1(right), contentMid: r1((c.l + c.r) / 2), vwHalf: v.vw / 2, midErr: Math.round(midErr * 100) / 100 }),
      );
      ok(
        '④ 전체 보기 — 콘텐츠가 상단 HUD 아래·화면 안에 들어오고 좌우로 잘리지 않는다',
        topPad >= 40 && bottomPad >= 8 && left >= 0 && right >= 0,
        JSON.stringify({ topPad: r1(topPad), bottomPad: r1(bottomPad), contentW: r1(c.r - c.l), vw: v.vw }),
      );
      // 마을(부지·가게) 중심 1160 과 지도 아트(2400) 중심 1200 이 40월드px 달라, 콘텐츠를 정중앙에 두면
      // 지도 배경 사각형은 40*scale px(화면폭의 1.5~2.5%) 오른쪽에 놓인다 — 그 한계 안인지만 본다
      ok('④ 전체 보기의 지도 배경 좌우 여백 차는 지도 아트 중심 차이(화면폭 3% 이내) 안이다', Math.abs(mapL - mapR) <= v.vw * 0.03, JSON.stringify({ mapLeft: r1(mapL), mapRight: r1(mapR), diff: r1(mapL - mapR), diffPct: +(((mapL - mapR) / v.vw) * 100).toFixed(2) }));
      ok('④ 전체 보기에서 가게 이름표·아이콘이 상단 HUD·지도 버튼 뒤로 숨지 않는다', m.labelHits.length === 0, JSON.stringify({ overlaps: m.labelHits, labels: (m.snap.signLabels ?? []).length }));
      await shot(page, 'village-whole-centered');
      if (cfg.key === '912x440') await shot(page, '@village-whole-centered');
    }

    curStage = 'focus-composer';
    await focusCheck('composer', '⑤ 작곡가(위쪽 끝 부지) 포커스');
    await shot(page, 'village-focus-composer');
    curStage = 'focus-farmer';
    await focusCheck('farmer', '⑤ 농부 포커스');
    await shot(page, 'village-focus-farmer');

    // ── 3) 농부 텃밭 2단계 — 3D 점토 씨앗·새싹·꽃 ──
    curStage = 'enter-farmer';
    {
      await page.evaluate(() => window.__MT_VILLAGE__.resetView());
      await sleep(500);
      await settleCamera();
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('farmer'));
      await page.mouse.click(bpt.x, bpt.y);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await sleep(600);
      await tap(page, '[data-testid=bake-start-btn]');
      await waitFarmer();
    }
    curStage = 'farmer-step1';
    {
      const s1 = await fsnap();
      ok('⑥ 농부 미니게임 1단계 — 4칸 텃밭 · 씨앗 6종', s1.step === 1 && s1.layout === 'beds4' && (await page.locator('.farmer-seed-card').count()) === 6, JSON.stringify({ step: s1.step, layout: s1.layout }));
      const rect = await rectOf('[data-testid=farmer-canvas]');
      const tapPlot = async (idx) => {
        const pr = plotRects('beds4')[idx];
        const x = rect.l + ((pr.x + pr.w / 2) / 1000) * rect.w;
        const y = rect.t + ((pr.y + pr.h / 2) / 560) * rect.h;
        await page.mouse.click(x, y);
        await sleep(180);
      };
      // 0번 딸기(기본 선택) → 1번 당근 → 2번 방울토마토 → 3번 해바라기
      await tapPlot(0);
      await tapSoft(page, '[data-testid=farmer-seed-carrot]');
      await sleep(100);
      await tapPlot(1);
      await tapSoft(page, '[data-testid=farmer-seed-tomato]');
      await sleep(100);
      await tapPlot(2);
      await tapSoft(page, '[data-testid=farmer-seed-sunflower]');
      await sleep(100);
      await tapPlot(3);
      const s1b = await fsnap();
      ok('⑥ 네 칸에 딸기·당근·방울토마토·해바라기 씨앗을 심었다', s1b.planted === 4 && s1b.plants.map((p) => p.crop).join(',') === 'strawberry,carrot,tomato,sunflower', JSON.stringify(s1b.plants));
      await tap(page, '[data-testid=farmer-step-next]');
      await sleep(320);
      ok('⑥ [다음: 가꾸기] → 2단계', (await fsnap()).step === 2, '');
    }
    curStage = 'farmer-step2';
    {
      const care = async (toolId, idx) => {
        await tapSoft(page, `[data-testid=farmer-care-${toolId}]`);
        await sleep(90);
        const rect = await rectOf('[data-testid=farmer-canvas]');
        const pr = plotRects('beds4')[idx];
        const x = rect.l + ((pr.x + pr.w / 2) / 1000) * rect.w;
        const y = rect.t + ((pr.y + pr.h / 2) / 560) * rect.h;
        await page.mouse.click(x, y);
        await sleep(200);
      };
      // 0번 딸기: 씨앗(0) 그대로 — 돌보지 않는다
      // 1번 당근(물→영양 흙→물): 물 1번 → 새싹(1)
      await care('water', 1);
      // 2번 방울토마토(햇빛→물→영양 흙): 햇빛·물 → 꽃(2)
      await care('sun', 2);
      await care('water', 2);
      // 3번 해바라기(햇빛→물→햇빛): 햇빛·물·햇빛 → 열매(3)
      await care('sun', 3);
      await care('water', 3);
      await care('sun', 3);
      await sleep(260);
      const s2 = await fsnap();
      const stages = s2.stages ?? [];
      ok(
        '⑦ 2단계 무대에 성장 0~3단계가 한 화면에 있다 — 씨앗(0) · 새싹(1) · 꽃(2) · 열매(3)',
        s2.step === 2 && s2.plants.map((p) => p.growth).join(',') === '0,1,2,3',
        JSON.stringify(s2.plants),
      );
      ok(
        '⑦ 성장 0~2단계는 2D 벡터 대신 3D 점토 PNG 에셋을 쓴다 — stage-seed / stage-sprout / stage-flower-{crop}',
        stages[0] === 'farmer/stage-seed.png' && stages[1] === 'farmer/stage-sprout.png' && stages[2] === 'farmer/stage-flower-tomato.png' && !stages[3] && s2.stageAssetsReady === true,
        JSON.stringify({ stages, stageAssetsReady: s2.stageAssetsReady }),
      );
      const canvas = await rectOf('[data-testid=farmer-canvas]');
      const tools = await rectOf('[data-testid=farmer-tools]');
      ok('⑦ 2단계 무대가 도구판에 가리지 않는다', !!canvas && !!tools && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));
      await shot(page, 'farmer-step2-3d-stages');
      if (cfg.key === '912x440') await shot(page, '@farmer-step2-3d-stages');
    }
  } catch (err) {
    console.error(`  [${cfg.key}] ERROR at ${curStage}:`, String(err).slice(0, 700));
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(err).slice(0, 500) });
    await shot(page, `error-${curStage}`).catch(() => {});
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  const passed = checks.filter((c) => c.ok).length;
  const summary = { viewport: cfg.key, passed, total: checks.length, checks, consoleErrors, pageErrors };
  fs.writeFileSync(path.join(dir, `summary-${cfg.key}.json`), JSON.stringify(summary, null, 2));
  console.log(`  → ${cfg.key}: ${passed}/${checks.length} · consoleErrors ${consoleErrors.length} · pageErrors ${pageErrors.length}`);
  if (consoleErrors.length) console.log('    console:', consoleErrors.slice(0, 5).join(' | '));
  if (pageErrors.length) console.log('    pageerr:', pageErrors.slice(0, 5).join(' | '));
  return summary;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let srv = null;
  const summaries = [];
  try {
    if (LIVE) {
      if (!(await waitForServer(URL, 30000))) throw new Error('live url not reachable: ' + URL);
    } else {
      srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
      if (!(await waitForServer(URL))) throw new Error('preview server did not start');
    }
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      summaries.push(await runViewport(cfg));
    }
  } catch (err) {
    console.error('FATAL', err);
    process.exitCode = 1;
  } finally {
    if (srv) srv.kill('SIGKILL');
  }
  const vpRows = CONFIGS.map((cfg) => {
    const fromRun = summaries.find((s) => s.viewport === cfg.key);
    if (fromRun) return { viewport: cfg.key, passed: fromRun.passed, total: fromRun.total, consoleErrors: fromRun.consoleErrors.length, pageErrors: fromRun.pageErrors.length };
    try {
      const prev = JSON.parse(fs.readFileSync(path.join(OUT, cfg.key, `summary-${cfg.key}.json`), 'utf8'));
      return { viewport: cfg.key, passed: prev.passed, total: prev.total, consoleErrors: (prev.consoleErrors ?? []).length, pageErrors: (prev.pageErrors ?? []).length };
    } catch {
      return null;
    }
  }).filter(Boolean);
  const total = vpRows.reduce((s, x) => s + x.total, 0);
  const passed = vpRows.reduce((s, x) => s + x.passed, 0);
  const ce = vpRows.reduce((s, x) => s + x.consoleErrors, 0);
  const pe = vpRows.reduce((s, x) => s + x.pageErrors, 0);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ mode: LIVE ? 'live' : 'local', url: URL, passed, total, consoleErrors: ce, pageErrors: pe, viewports: vpRows }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
