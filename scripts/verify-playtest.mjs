/**
 * P0~P2 실플레이 버그 수정 재현·검증 스크립트
 *  - 740×360 · 800×360 · 844×390 · 912×440 · 1280×800 5개 뷰포트
 *  - 빌드 후 vite preview + Playwright 로 실제 화면을 조작해 재현 테스트를 실행하고
 *    screenshots/playtest/ 에 스크린샷을 남긴다.
 *  - 실행: node scripts/verify-playtest.mjs   (ONLY=740,912,1280 처럼 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'playtest');
fs.mkdirSync(OUT, { recursive: true });
// /tmp 이 작은 환경(128MB)에서 Chromium 이 메모리 부족으로 크래시하지 않도록 작업공간 임시 폴더를 쓴다
const TMP_RUN = path.join(ROOT, 'tmp-qa', 'tmp-run');
fs.mkdirSync(TMP_RUN, { recursive: true });
if (!process.env.TMPDIR || process.env.TMPDIR === '/tmp') process.env.TMPDIR = TMP_RUN;
const PORT = Number(process.env.PORT ?? 4345);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// dpr 1: 검증·좌표 계산에 충분하고 스크린샷 용량이 작아 빠르다
const CONFIGS = [
  { key: '740', viewport: { width: 740, height: 360 }, dpr: 1, isMobile: true, hasTouch: true },
  { key: '800', viewport: { width: 800, height: 360 }, dpr: 1, isMobile: true, hasTouch: true },
  { key: '844', viewport: { width: 844, height: 390 }, dpr: 1, isMobile: true, hasTouch: true },
  { key: '912', viewport: { width: 912, height: 440 }, dpr: 1, isMobile: true, hasTouch: true },
  { key: '1280', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

async function waitForServer(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(150);
  }
  return false;
}

const rectsOverlap = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);

async function run(browser, cfg) {
  const { width: W, height: H, key } = { ...cfg.viewport, key: cfg.key };
  const results = [];
  const ok = (name, pass, info = '') => {
    results.push({ name, pass: !!pass, info });
    console.log(`${pass ? '✓' : '✗'} ${name}${info ? ' — ' + info : ''}`);
  };
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.isMobile,
    hasTouch: cfg.hasTouch,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const trace = (...a) => { if (process.env.TRACE) console.log('·', ...a); };
  const shot = async (name) => { trace('shot', name); await page.screenshot({ path: path.join(OUT, `pt-${key}-${name}.png`) }); };
  const tap = async (sel) => {
    trace('tap', sel);
    await page.locator(sel).first().click({ force: true });
    await sleep(130);
  };
  const rectOf = async (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
    }, sel);
  const inViewport = (r) => r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;
  const mutateData = async (body) =>
    page.evaluate(async (b) => {
      const st = window.__MY_TOWN__.getState();
      const f = new Function('data', 'st', b);
      const next = f(st.data, st);
      await st._saveNow(next);
    }, body);
  const stateData = async () => page.evaluate(() => window.__MY_TOWN__.getData());
  const checkThumbs = async (label) => {
    const bad = await page.evaluate(() => {
      const out = [];
      for (const th of document.querySelectorAll('.pick-thumb')) {
        const img = th.querySelector('img');
        if (!img) continue;
        const a = th.getBoundingClientRect();
        const b = img.getBoundingClientRect();
        if (b.width < 2 || b.height < 2) continue;
        if (b.top < a.top - 1 || b.bottom > a.bottom + 1 || b.left < a.left - 1 || b.right > a.right + 1) {
          out.push({ alt: img.getAttribute('src'), th: [Math.round(a.top), Math.round(a.bottom)], img: [Math.round(b.top), Math.round(b.bottom)] });
        }
      }
      return out;
    });
    ok(`${label}: 선택 썸네일(.pick-thumb) 이미지가 잘리지 않음`, bad.length === 0, bad.slice(0, 2).map((x) => JSON.stringify(x)).join(' | '));
  };
  const clickCenterOn = async (sel, nx, ny) => {
    const b = await page.locator(sel).first().boundingBox();
    await page.mouse.click(b.x + b.width * nx, b.y + b.height * ny);
    await sleep(180);
  };
  const dragOn = async (sel, x0, y0, x1, y1, steps = 8) => {
    const b = await page.locator(sel).first().boundingBox();
    await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(b.x + b.width * (x0 + ((x1 - x0) * i) / steps), b.y + b.height * (y0 + ((y1 - y0) * i) / steps));
      await sleep(12);
    }
    await page.mouse.up();
    await sleep(220);
  };

  console.log(`\n══════ [${key}] ${W}×${H} ══════`);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(550);

  // ── P2: 시작 화면 문구 ──
  const titleText = await page.evaluate(() => ({
    all: document.querySelector('[data-testid=title-screen]')?.textContent ?? '',
    ver: document.querySelector('.title-ver')?.textContent ?? '',
  }));
  ok(
    'P2 시작 화면: 1단계 프로토타입·빵집 중심 소개를 4개 직업 문구로 갱신',
    !titleText.all.includes('1단계 프로토타입') &&
      !titleText.all.includes('달콤 베이커리에서 시작') &&
      titleText.all.includes('꽃다발') &&
      titleText.all.includes('부티크') &&
      titleText.ver.includes('제빵사') &&
      titleText.ver.includes('패션디자이너'),
    titleText.ver,
  );
  await shot('01-title');

  // ── 마을 생성 (첫 직업: 플로리스트) ──
  await tap('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await page.locator('.name-panel .chip').first().click();
  // ── 빈 마을 시작: 빈터(plot) 선택 → 가게(직업) 선택 → 캐릭터 꾸미기 순서 ──
  await page.locator('[data-testid=plot-pick-p2]').click();
  await sleep(120);
  await tap('[data-testid=job-card-florist]');
  await page.locator('[data-testid=shop-name-create-input]').fill('테스트 꽃집');
  await sleep(150);
  // 같은 직업 카드를 다시 눌러도 입력해 둔 가게 이름·외모는 유지된다
  await tap('[data-testid=job-card-florist]');
  const sameJob = await page.evaluate(() => window.__MY_TOWN__.getState().draft);
  ok('P2 같은 직업 카드 재클릭 시 입력해 둔 가게 이름·고른 빈터 유지', sameJob.jobId === 'florist' && sameJob.shopName === '테스트 꽃집' && sameJob.plotId === 'p2', JSON.stringify({ job: sameJob.jobId, shop: sameJob.shopName, plot: sameJob.plotId }));
  // 직업을 바꾸면 가게 이름은 초기화되고, 그 가게의 기본 옷(빵집=제빵사 앞치마)으로 채워진다
  await tap('[data-testid=job-card-baker]');
  const otherJob = await page.evaluate(() => window.__MY_TOWN__.getState().draft);
  await tap('[data-testid=job-card-vet]');
  const vetJob = await page.evaluate(() => window.__MY_TOWN__.getState().draft);
  await tap('[data-testid=job-card-florist]');
  const backJob = await page.evaluate(() => window.__MY_TOWN__.getState().draft);
  ok(
    'P2 직업이 바뀔 때만 가게 이름을 초기화하고 그 가게 기본 옷으로 채운다 (빵집=앞치마 · 동물병원=하얀 가운 · 꽃집=분홍 원피스)',
    otherJob.jobId === 'baker' && otherJob.shopName === '' && otherJob.appearance.outfitStyle === 'baker_apron' &&
      vetJob.appearance.outfitStyle === 'vet_coat' && vetJob.appearance.outfitColor === '#F8F4EC' &&
      backJob.jobId === 'florist' && backJob.shopName === '' && backJob.appearance.outfitStyle === 'dress' && backJob.plotId === 'p2',
    JSON.stringify({ other: otherJob.appearance.outfitStyle, vet: vetJob.appearance, back: backJob.appearance.outfitStyle }),
  );
  await page.locator('[data-testid=shop-name-create-input]').fill('테스트 꽃집');
  await sleep(120);
  await tap('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(220);
  const fixedJob = await page.evaluate(() => ({ bar: document.querySelector('[data-testid=dress-jobbar]')?.getAttribute('data-job'), chips: document.querySelectorAll('[data-testid=dress-jobbar] .chip').length, text: document.querySelector('[data-testid=dress-job-fixed]')?.textContent ?? '' }));
  ok('P2 꾸미기 화면은 앞에서 고른 가게(꽃집)로 고정되고 직업 선택 칩과 충돌하지 않는다', fixedJob.bar === 'florist' && fixedJob.chips === 0 && fixedJob.text.includes('꽃송이 꽃집'), JSON.stringify(fixedJob));
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');

  // P2: 의사 가운 자동 하양 vs 사용자가 직접 고른 하양 구분
  await tap('[data-testid=dress-tab-outfit]');
  await tap('[data-testid=outfit-vet_coat]');
  const auto1 = await page.evaluate(() => window.__MY_TOWN__.getState().draft.appearance);
  await tap('[data-testid=outfit-dress]');
  const auto2 = await page.evaluate(() => window.__MY_TOWN__.getState().draft.appearance);
  ok('P2 의사 가운 자동 기본 하양 → 다른 의상으로 옮기면 기존처럼 분홍으로 돌아감', auto1.outfitColor === '#F8F4EC' && auto2.outfitColor === '#E8B6B5', `${auto1.outfitColor}→${auto2.outfitColor}`);
  await tap('[data-testid=outfit-vet_coat]');
  await page.locator('[aria-label="옷 색 하양"]').click({ force: true });
  await sleep(120);
  await tap('[data-testid=outfit-dress]');
  const manual = await page.evaluate(() => window.__MY_TOWN__.getState().draft.appearance);
  ok('P2 사용자가 직접 고른 하양은 다른 의상으로 옮겨도 유지', manual.outfitStyle === 'dress' && manual.outfitColor === '#F8F4EC', `${manual.outfitStyle}/${manual.outfitColor}`);
  const footNote = await page.locator('.foot-note').innerText();
  ok('P2 "나중에 바꿀 수 있어요" 문구가 실제 수정 경로와 일치하도록 수정', !footNote.includes('나중에 언제든 바꿀 수 있어요') && !footNote.includes('나중에 바꿀 수 있어요'), footNote);
  await page.locator('[aria-label="옷 색 분홍"]').click({ force: true });
  await sleep(120);
  await shot('02-create-resident');
  await tap('[data-testid=enter-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1300);

  // 이 스크립트의 기존 QA는 '4개 가게가 모두 있는 마을' 기준이다 — 빈 마을 시작 흐름은 verify-empty-village.mjs 에서 따로 검증한다.
  // 여기서는 실제 빌드 흐름(openBuildShop → beginBuildShop → confirmBuildShop)으로 나머지 3개 가게를 코인으로 지어 4개 가게 마을을 만든다.
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const plan = { baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4' };
    for (const [job, plot] of Object.entries(plan)) {
      const cur = window.__MY_TOWN__.getData();
      const existing = cur.buildings.find((b) => b.jobId === job);
      if (existing) {
        if (existing.plotId !== plot) await st.moveBuilding(job, plot);
        continue;
      }
      await st._saveNow({ ...cur, village: { ...cur.village, coins: Math.max(cur.village.coins, 500) } });
      st.openBuildShop(plot);
      st.beginBuildShop(job, '');
      await st.confirmBuildShop();
    }
    const cur = window.__MY_TOWN__.getData();
    await st._saveNow({ ...cur, village: { ...cur.village, coins: 40 } });
  });
  await sleep(500);
  await page.evaluate(() => window.__MT_VILLAGE__?.focusView?.());
  await sleep(500);

  // ── P1 #5 + #6: 마을 첫 안내(플로리스트 시작) ──
  await shot('03-village');
  const hintRect = await rectOf('.village-hint-wrap');
  const zoomRect = await rectOf('.map-controls');
  const hintText = await page.locator('[data-testid=village-hint]').innerText();
  ok('P1#5 마을 하단 안내 배너가 우측 지도 확대 버튼과 겹치지 않음', hintRect && zoomRect && !rectsOverlap(hintRect, zoomRect) && inViewport(hintRect), `hint=${JSON.stringify(hintRect)} zoom=${JSON.stringify(zoomRect)}`);
  if (W <= 899) {
    ok('P1#5 좁은 화면에서는 더 짧은 안내 문구로 줄임', hintText.includes('들어가 볼까?') && hintText.length <= 18, hintText);
  }
  const closeHint = await rectOf('[data-testid=village-hint-close]');
  ok('P1#5 안내 배너에 닫기 버튼이 보이고 화면 안에 있음', closeHint && closeHint.w >= 24 && inViewport(closeHint), JSON.stringify(closeHint));
  const snap0 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  ok(
    'P1#6 선택한 첫 직업(플로리스트)의 가게에 첫 안내 문구·강조 링이 맞춰짐',
    hintText.includes('테스트 꽃집') && !hintText.includes('달콤') && snap0.pulse?.jobId === 'florist' && snap0.pulse?.visible === true,
    `hint="${hintText}" pulse=${JSON.stringify(snap0.pulse)}`,
  );
  await tap('[data-testid=open-today]');
  await page.waitForSelector('[data-testid=today-modal]');
  await sleep(220);
  const today0 = await page.evaluate(() => ({
    title: document.querySelector('[data-testid=today-order-title]')?.textContent ?? '',
    label: document.querySelector('.today-order-label')?.textContent ?? '',
    completed: document.querySelector('[data-testid=today-completed-count]')?.textContent ?? '',
    floristRow: document.querySelector('[data-testid=today-job-florist]')?.textContent ?? '',
  }));
  ok(
    'P1#6 오늘의 대표 주문이 첫 직업(플로리스트)의 첫 주문으로 표시',
    today0.title.includes('라벤더 리본 장미 꽃다발') && today0.label.includes('플로리스트') && today0.floristRow.includes('라벤더 리본 장미 꽃다발') && today0.completed === '0',
    JSON.stringify(today0),
  );
  await shot('04-today');
  await tap('[data-testid=modal-close]');
  await sleep(200);

  // ── 건물 옮기기(마을 꾸미기) 모드: 빈터로 이동 · 다른 가게와 자리 바꾸기 · 원래대로 ──
  await tap('[data-testid=layout-mode-btn]');
  await sleep(260);
  const layoutOn = await page.evaluate(() => ({
    banner: !!document.querySelector('[data-testid=layout-banner]'),
    btnText: document.querySelector('[data-testid=layout-mode-btn]')?.textContent ?? '',
    snap: window.__MT_VILLAGE__.getSnapshot(),
  }));
  ok(
    '건물 옮기기 모드를 켜면 안내 배너·완료 버튼과 이동 가능한 빈터 6곳이 준비된다',
    layoutOn.banner && layoutOn.btnText.includes('배치 완료') && layoutOn.snap.layout?.active === true && (layoutOn.snap.layout?.movablePlotIds ?? []).length === 6,
    JSON.stringify({ banner: layoutOn.banner, btn: layoutOn.btnText, layout: layoutOn.snap.layout }),
  );
  const clickLogical = async (pt) => {
    await page.mouse.click(pt.x, pt.y);
    await sleep(280);
  };
  // 작은 화면(740×360 등)에서는 부지·가게가 화면 아래나 하단 버튼에 가려 있을 수 있다 →
  // 마을을 세로로 끌어 목표 지점이 안전한 영역에 들어오면 누른다(이미 있으면 바로 누름)
  const revealAndClick = async (method, args = []) => {
    for (let k = 0; k < 4; k++) {
      const info = await page.evaluate(({ m, a }) => {
        const pt = window.__MT_VILLAGE__[m](...a);
        const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
        const ctl = document.querySelector('.map-controls').getBoundingClientRect();
        return { pt, cvT: cv.top, cvB: cv.bottom, cvL: cv.left, cvR: cv.right, cvH: cv.height, ctlT: ctl.top, ctlL: ctl.left, ctlR: ctl.right };
      }, { m: method, a: args });
      if (!info.pt) return null;
      const safeTop = info.cvT + 56;
      const safeBottom = Math.min(info.ctlT - 10, info.cvB - 10);
      const inCtl = info.pt.x >= info.ctlL - 6 && info.pt.x <= info.ctlR + 6 && info.pt.y >= info.ctlT - 6;
      let dy = 0;
      if (info.pt.y > safeBottom || inCtl) dy = -(info.pt.y - (safeBottom - 14));
      else if (info.pt.y < safeTop) dy = safeTop + 14 - info.pt.y;
      if (Math.abs(dy) < 3) {
        await clickLogical(info.pt);
        return info.pt;
      }
      const maxDrag = info.cvH * 0.42;
      const d = Math.max(-maxDrag, Math.min(maxDrag, dy));
      const sx = (info.cvL + info.cvR) / 2;
      const sy = info.cvT + info.cvH * 0.5;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) {
        await page.mouse.move(sx, sy + (d * i) / 6);
        await sleep(14);
      }
      await page.mouse.up();
      await sleep(260);
    }
    return null;
  };
  // 1) 빵집 선택 → p5 빈터로 옮기기
  await revealAndClick('getBuildingClientPoint', ['baker']);
  const selBaker = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().layout);
  ok('옮길 가게(빵집)를 누르면 선택 표시된다', selBaker?.selectedJobId === 'baker', JSON.stringify(selBaker));
  await revealAndClick('getPlotClientPoint', ['p5']);
  await sleep(420);
  const moved1 = await page.evaluate(() => ({
    data: window.__MY_TOWN__.getData(),
    snap: window.__MT_VILLAGE__.getSnapshot(),
  }));
  const moved1BakerPos = moved1.snap.buildings.find((b) => b.jobId === 'baker');
  ok(
    '빈터(p5)를 누르면 빵집이 그 부지로 옮겨지고 plotAssignments·간판·건물 위치가 따라온다',
    moved1.data.buildings.find((b) => b.jobId === 'baker')?.plotId === 'p5' &&
      moved1.data.village.plotAssignments.p5 === 'baker' && moved1.data.village.plotAssignments.p1 === null &&
      moved1BakerPos?.plotId === 'p5' && moved1BakerPos.x === 600 && moved1BakerPos.y === 1090 &&
      moved1.snap.plots.count === 6 && moved1.snap.layout.selectedJobId === null &&
      moved1.snap.depthOrder?.includes('bakery'),
    JSON.stringify({ baker: moved1.data.buildings.find((b) => b.jobId === 'baker')?.plotId, pos: moved1BakerPos, plots: moved1.snap.plots.count }),
  );
  await shot('04b-layout-moved');
  // 2) 꽃집 선택 → 부티크를 누르면 서로 자리 바꾸기
  await revealAndClick('getBuildingClientPoint', ['florist']);
  await revealAndClick('getBuildingClientPoint', ['fashion']);
  await sleep(420);
  const swapped = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok(
    '다른 가게를 누르면 서로 자리를 바꾼다 (꽃집 ↔ 부티크)',
    swapped.buildings.find((b) => b.jobId === 'florist')?.plotId === 'p4' && swapped.buildings.find((b) => b.jobId === 'fashion')?.plotId === 'p2' &&
      swapped.village.plotAssignments.p4 === 'florist' && swapped.village.plotAssignments.p2 === 'fashion',
    JSON.stringify(swapped.buildings.map((b) => `${b.jobId}:${b.plotId}`)),
  );
  // 3) 원래 자리로 되돌리기 (부티크↔꽃집, 빵집 p5→p1)
  await revealAndClick('getBuildingClientPoint', ['florist']);
  await revealAndClick('getBuildingClientPoint', ['fashion']);
  await sleep(420);
  await revealAndClick('getBuildingClientPoint', ['baker']);
  await revealAndClick('getPlotClientPoint', ['p1']);
  await sleep(420);
  const restoredPlots = await page.evaluate(() => window.__MY_TOWN__.getData());
  ok(
    '되돌리면 처음 부지 배정(p1 baker·p2 florist·p3 vet·p4 fashion)으로 돌아온다',
    ['baker:p1', 'florist:p2', 'vet:p3', 'fashion:p4'].every((kv) => {
      const [j, p] = kv.split(':');
      return restoredPlots.buildings.find((b) => b.jobId === j)?.plotId === p && restoredPlots.village.plotAssignments[p] === j;
    }) && restoredPlots.village.plotAssignments.p5 === null,
    JSON.stringify(restoredPlots.buildings.map((b) => `${b.jobId}:${b.plotId}`)),
  );
  await tap('[data-testid=layout-done-btn]');
  await sleep(260);
  const layoutOff = await page.evaluate(() => ({
    banner: !!document.querySelector('[data-testid=layout-banner]'),
    active: window.__MT_VILLAGE__.getSnapshot().layout?.active,
  }));
  ok('배치 완료를 누르면 건물 옮기기 모드가 꺼진다', !layoutOff.banner && layoutOff.active === false, JSON.stringify(layoutOff));

  // 안내 배너를 누르면 선택한 직업 가게로 들어간다
  await tap('[data-testid=village-hint]');
  await page.waitForSelector('[data-testid=interior-screen]');
  await sleep(500);
  const hintEnter = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, job: window.__MY_TOWN__.getState().activeJobId }));
  const shopLabel = await page.locator('[data-testid=shop-name-label]').innerText();
  ok('P1#6 첫 안내 배너를 누르면 선택한 직업(플로리스트) 가게로 들어감', hintEnter.screen === 'interior' && hintEnter.job === 'florist' && shopLabel === '테스트 꽃집', `${JSON.stringify(hintEnter)} ${shopLabel}`);

  // ── 가게 안 캐릭터 직접 이동: 탭·드래그·저장·호흡 모션 ──
  await sleep(500);
  const pInit = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
  // 대기 호흡 모션(둥실) — bob 값이 미세하게 오르내린다
  let bobMin = 0;
  let bobMax = 0;
  for (let i = 0; i < 9; i++) {
    const b = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player?.bob ?? 0);
    bobMin = Math.min(bobMin, b);
    bobMax = Math.max(bobMax, b);
    await sleep(110);
  }
  ok('캐릭터 대기 호흡 모션(1~2px 둥실)', bobMax - bobMin > 0.4 && Math.abs(bobMin) <= 3.5 && Math.abs(bobMax) <= 3.5, `bob ${bobMin}~${bobMax}`);
  const pPt = await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
  await page.mouse.click(pPt.x, pPt.y);
  await sleep(300);
  const pSel = await page.evaluate(() => ({
    player: window.__MT_INTERIOR__.getSnapshot().player,
    guide: window.__MT_INTERIOR__.getGuideState(),
    banner: !!document.querySelector('[data-testid=player-move-banner]'),
    attr: document.querySelector('[data-testid=interior-screen]')?.getAttribute('data-player-selected'),
  }));
  ok(
    '캐릭터를 누르면 이동 대기 — 초록(가능)·빨강(가구) 바닥 칸 안내와 배너가 뜬다',
    !!pInit && pSel.player?.selected === true && pSel.guide.mode === 'player' && pSel.guide.active === true && pSel.guide.green > 0 && pSel.guide.red > 0 && pSel.banner && pSel.attr === 'true',
    JSON.stringify({ guide: pSel.guide, banner: pSel.banner }),
  );
  // 가구가 있는 칸을 누르면 이동하지 않고 그 가구가 선택된다
  const occCell = await page.evaluate(() => {
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) if (!window.__MT_INTERIOR__.isCellFree(c, r)) return { c, r };
    return null;
  });
  if (occCell) {
    const occPt = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [occCell.c, occCell.r]);
    await page.mouse.click(occPt.x, occPt.y);
    await sleep(320);
    const pAfterOcc = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
    ok('가구가 있는 칸으로는 캐릭터가 옮겨지지 않는다', pAfterOcc.col === pInit.col && pAfterOcc.row === pInit.row, `cell ${occCell.c},${occCell.r} → col,row ${pAfterOcc.col},${pAfterOcc.row}`);
  }
  // 다시 캐릭터를 누르고 빈 칸을 눌러 옮기기
  let target1 = null;
  await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
  const pPt2 = await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
  await page.mouse.click(pPt2.x, pPt2.y);
  await sleep(280);
  target1 = await page.evaluate(([col, row]) => {
    const api = window.__MT_INTERIOR__;
    const cur = api.getSnapshot().player;
    const cands = [[4, 2], [3, 2], [5, 2], [4, 3], [2, 2], [6, 2], [3, 3], [5, 3], [4, 1], [2, 3], [6, 3]];
    for (const [c, r] of cands) if (api.isCellFree(c, r) && !(c === cur.col && r === cur.row)) return { c, r };
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) if (api.isCellFree(c, r) && !(c === cur.col && r === cur.row)) return { c, r };
    return null;
  }, [pInit.col, pInit.row]);
  const t1pt = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [target1.c, target1.r]);
  await page.mouse.click(t1pt.x, t1pt.y);
  await sleep(160);
  const pMid = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
  await sleep(620);
  const pDone = await page.evaluate(() => ({
    player: window.__MT_INTERIOR__.getSnapshot().player,
    data: window.__MY_TOWN__.getData(),
  }));
  const florBuilding = pDone.data.buildings.find((b) => b.jobId === 'florist');
  ok(
    '빈 바닥 칸을 누르면 캐릭터가 통통 튀며 걸어가 도착하고 위치가 저장된다',
    pDone.player.col === target1.c && pDone.player.row === target1.r && pDone.player.moving === false &&
      florBuilding.playerPos?.col === target1.c && florBuilding.playerPos?.row === target1.r && pMid.moving === true,
    JSON.stringify({ target: target1, mid: pMid, done: pDone.player, saved: florBuilding.playerPos }),
  );
  await shot('04c-player-moved');
  // 도착 후 테이블·가구 옆에 서면 가벼운 반응 말풍선이 잠시 뜤다
  let reactSeen = pDone.player.reaction === true;
  for (let i = 0; i < 12 && !reactSeen; i++) {
    await sleep(120);
    reactSeen = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player?.reaction === true);
  }
  ok('가구 옆에 서면 작은 반응 말풍선(♥/♪/✦)이 잠시 뜨다', reactSeen, `reaction=${reactSeen}`);
  // 끌어서 옮기기: 캐릭터를 잡고 다른 빈 칸으로 드래그
  const target2 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const cur = api.getSnapshot().player;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) if (api.isCellFree(c, r) && !(c === cur.col && r === cur.row) && Math.abs(c - cur.col) + Math.abs(r - cur.row) >= 2) return { c, r };
    return null;
  });
  // 앞줄 가구와 겹치지 않는 머리 위쪽(논리 좌표 y-104)을 잡는다 — 화면 배율과 무관하게 같은 부위
  const dFrom = await page.evaluate(() => {
    const pl = window.__MT_INTERIOR__.getSnapshot().player;
    return window.__MT_INTERIOR__.logicalToClient(pl.x, pl.y - 104);
  });
  const dTo = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [target2.c, target2.r]);
  await page.mouse.move(dFrom.x, dFrom.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(dFrom.x + ((dTo.x - dFrom.x) * i) / 8, dFrom.y + ((dTo.y - dFrom.y) * i) / 8);
    await sleep(22);
  }
  await sleep(120);
  const dragGuide = await page.evaluate(() => window.__MT_INTERIOR__.getGuideState());
  await page.mouse.up();
  await sleep(760);
  const pDrag = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
  ok(
    '캐릭터를 끌어다 다른 빈 칸에 놓아도 이동한다 (드래그 중 초록 타깃 안내)',
    !!dragGuide && dragGuide.mode === 'player' && dragGuide.targetValid === true && dragGuide.targetGreen >= 1 && pDrag.col === target2.c && pDrag.row === target2.r && pDrag.moving === false,
    JSON.stringify({ guide: dragGuide, target: target2, done: pDrag }),
  );
  await tap('[data-testid=interior-back-btn]');
  await sleep(320);
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(520);

  // ── P0 #1: 꽃집 첫 주문(플로리스트) 완료 → 오늘의 마을 완료 수 합산 확인 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
  await sleep(700);
  const florBackText = await page.locator('[data-testid=florist-back-btn]').innerText();
  ok('P2 조사: 꽃집 뒤로 가기 버튼 "테스트 꽃집으로"', florBackText.trim() === '테스트 꽃집으로', florBackText);
  await checkThumbs('꽃집 꽃 고르기');
  await tap('[data-testid=florist-quick-btn]');
  await sleep(500);
  await tap('[data-testid=ribbon-lavender]');
  await sleep(200);
  const florCond = await page.evaluate(() => ({
    flower: document.querySelector('[data-testid="cond-flower"]')?.getAttribute('data-met'),
    ribbon: document.querySelector('[data-testid="cond-ribbon"]')?.getAttribute('data-met'),
  }));
  ok('플로리스트 첫 주문 조건(장미·라벤더 리본) 충족', florCond.flower === 'true' && florCond.ribbon === 'true', JSON.stringify(florCond));
  await checkThumbs('꽃집 꾸미기');
  const florCompleteRect = await rectOf('[data-testid=florist-complete-btn]');
  ok('P1#9 꽃집 꾸미기: 완성 버튼이 스크롤 없이 화면 안에 보임', (await page.locator('[data-testid=florist-complete-btn]').isVisible()) && inViewport(florCompleteRect), JSON.stringify(florCompleteRect));
  await tap('[data-testid=florist-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(250);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(300);
  const dFlor = await stateData();
  ok('플로리스트 첫 주문 저장 완료', dFlor.works.some((w) => w.jobId === 'florist') && dFlor.missions.some((m) => m.templateId === 'florist-first' && m.status === 'completed'));
  await shot('05-florist-saved');
  // P0 #2: 저장 완료 창 X → 가게 화면(interior)으로 정상 복귀
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(450);
  const afterX = await page.evaluate(() => window.__MY_TOWN__.getState().screen);
  ok('P0#2 저장 완료 창 X → 가게 화면으로 정상 복귀', afterX === 'interior', `screen=${afterX}`);

  // 오늘의 마을 완료 수: 플로리스트 1 · 제빵사 0 → 합산 1
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(900);
  // 안내 닫기 버튼 동작
  await tap('[data-testid=village-hint-close]');
  await sleep(200);
  ok('P1#5 안내 닫기 버튼을 누르면 안내 배너가 사라짐', (await page.locator('[data-testid=village-hint-wrap]').count()) === 0);
  await tap('[data-testid=open-today]');
  await page.waitForSelector('[data-testid=today-modal]');
  await sleep(200);
  const today1 = await page.evaluate(() => ({
    completed: document.querySelector('[data-testid=today-completed-count]')?.textContent ?? '',
    florist: document.querySelector('[data-testid=today-job-florist]')?.textContent ?? '',
    baker: document.querySelector('[data-testid=today-job-baker]')?.textContent ?? '',
  }));
  ok('P1#6 오늘의 마을 완료 주문 수가 4개 직업 전체 합산(플로리스트 1, 제빵사 0 → 1)', today1.completed === '1' && today1.florist.includes('완료 1') && today1.baker.includes('완료 0'), JSON.stringify(today1));
  await tap('[data-testid=modal-close]');
  await sleep(200);

  // ── P0 #1: 물주기 실패 후 꾸미기 → 완성 막힘 → 물 다시 주기로 복귀 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
  await sleep(700);
  await mutateData(`
    const mid = st.baker.missionId;
    return { ...data, missions: data.missions.map((m) => m.id === mid ? {
      ...m, templateId: 'florist-water-perfect', orderTitle: '촉촉 물주기 꽃다발', orderIcon: '💧', fromName: '토토',
      concreteConditions: [
        { key: 'style', label: '꽃다발', icon: '💐', value: 'bouquet', hint: '꽃 스타일에서 꽃다발을 골라요' },
        { key: 'water', label: '촉촉 싱그러움', icon: '💧', value: 'perfect', hint: '물주기 게이지를 초록 구간에서 멈춰요' },
      ],
    } : m) };
  `);
  await sleep(250);
  await tap('[data-testid=flower-tulip]');
  await tap('[data-testid=florist-next-btn]');
  await sleep(300);
  // 물주기 실패: 아주 짧게 누르고 떼기
  const pourBox = await page.locator('[data-testid=water-pour-btn]').boundingBox();
  await page.mouse.move(pourBox.x + pourBox.width / 2, pourBox.y + pourBox.height / 2);
  await page.mouse.down();
  await sleep(70);
  await page.mouse.up();
  await sleep(200);
  const failedWater = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('P0#1 물주기 실패(게이지 낮음) 상태 재현', failedWater.watered === true && failedWater.waterLevel === 'thirsty', JSON.stringify({ meter: Number(failedWater.meter.toFixed(2)), level: failedWater.waterLevel }));
  // 물주기 완료 전에는 단계 탭으로 꾸미기(3단계)를 건너뛸 수 없다 (우회 경로 차단)
  await tap('[data-testid=florist-step-decorate]');
  await sleep(250);
  const afterTab = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('돌보기: 물주기 완료 전에는 3 꾸미기 탭을 눌러도 건너뛰어지지 않는다(고른 꽃 유지)', afterTab.step === 'care' && afterTab.flower === 'tulip' && afterTab.watered === true && afterTab.waterLevel === 'thirsty', JSON.stringify({ step: afterTab.step, flower: afterTab.flower, level: afterTab.waterLevel }));
  await shot('06-florist-water-fail-blocked');
  await tap('[data-testid=water-retry-btn]');
  await sleep(220);
  const retried = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('"다시 물 주기"를 누르면 게이지가 0에서 다시 시작', retried.step === 'care' && retried.watered === false && retried.meter === 0, JSON.stringify({ step: retried.step, meter: retried.meter }));

  // P2: 물주기 게이지 deltaTime 기준 (60Hz vs 120Hz 같은 시간 → 같은 양)
  const simPour = async (hz, ms) =>
    page.evaluate(
      async ({ hz: hzArg, ms: msArg }) => {
        const realRaf = window.requestAnimationFrame.bind(window);
        const realCaf = window.cancelAnimationFrame.bind(window);
        let sim = 0;
        let alive = true;
        let nextId = 1;
        const timers = new Map();
        window.requestAnimationFrame = (cb) => {
          const id = nextId++;
          const t = sim;
          sim += 1000 / hzArg;
          const real = setTimeout(() => {
            if (!alive) return;
            timers.delete(id);
            cb(t);
          }, 2);
          timers.set(id, real);
          return id;
        };
        window.cancelAnimationFrame = (id) => {
          const r = timers.get(id);
          if (r) clearTimeout(r);
          timers.delete(id);
        };
        const btn = document.querySelector('[data-testid=water-pour-btn]');
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: 5, clientY: 5 }));
        const t0 = performance.now();
        while (sim < msArg && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 3));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch' }));
        alive = false;
        const st = window.__MT_FLORIST__.getState();
        window.requestAnimationFrame = realRaf;
        window.cancelAnimationFrame = realCaf;
        return { meter: st.meter, watered: st.watered, level: st.waterLevel };
      },
      { hz, ms },
    );
  const pour60 = await simPour(60, 220);
  await tap('[data-testid=water-retry-btn]');
  await sleep(200);
  const pour120 = await simPour(120, 220);
  ok(
    'P2 물주기 게이지가 프레임 수가 아니라 경과 시간(deltaTime) 기준 — 60Hz·120Hz 결과가 거의 같음',
    Math.abs(pour60.meter - pour120.meter) < 0.02 && pour60.meter > 0.06 && pour120.meter > 0.06,
    `60Hz=${pour60.meter.toFixed(3)} 120Hz=${pour120.meter.toFixed(3)}`,
  );
  await tap('[data-testid=water-retry-btn]');
  await sleep(220);
  // 진짜 물주기: 초록 구간까지 누르고 있기
  {
    const b = await page.locator('[data-testid=water-pour-btn]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    const t0 = Date.now();
    let m = 0;
    while (Date.now() - t0 < 2500) {
      m = await page.evaluate(() => window.__MT_FLORIST__.getState().meter);
      if (m >= 0.62) break;
      await sleep(15);
    }
    await page.mouse.up();
    await sleep(200);
  }
  const goodWater = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('P0#1 초록 구간에서 손을 떼면 "촉촉 싱그러움" 완료', goodWater.watered === true && goodWater.waterLevel === 'perfect', JSON.stringify({ meter: Number(goodWater.meter.toFixed(2)), level: goodWater.waterLevel }));
  await tap('[data-testid=florist-step-decorate]');
  await sleep(250);
  await tap('[data-testid=florist-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  const waterChecks = await page.locator('[data-testid=result-checks] li.ok').count();
  ok('P0#1 물주기 완료 후 꾸미기에서 완성 → 결과 조건 2개 모두 통과', waterChecks === 2, `ok=${waterChecks}`);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(250);
  const dWater = await stateData();
  const waterWork = dWater.works[dWater.works.length - 1];
  ok('P0#1 물주기 작품 저장(꽃 유지 + waterLevel perfect)', !!waterWork && waterWork.jobId === 'florist' && waterWork.payload.flower === 'tulip' && waterWork.payload.waterLevel === 'perfect', JSON.stringify(waterWork?.payload));
  await tap('[data-testid=result-interior-btn]');
  await sleep(400);

  // ── P1 #8: 화분(pot)은 포장지가 없으므로 포장지 조건을 통과하지 않는다 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
  await sleep(650);
  await mutateData(`
    const mid = st.baker.missionId;
    return { ...data, missions: data.missions.map((m) => m.id === mid ? {
      ...m, templateId: 'florist-daisy-sky', orderTitle: '하늘 포장지 데이지', orderIcon: '🌼', fromName: '토토',
      concreteConditions: [
        { key: 'flower', label: '데이지', icon: '🌼', value: 'daisy', hint: '꽃 고르기에서 데이지를 골라요' },
        { key: 'wrap', label: '하늘 포장지', icon: '💙', value: 'sky', hint: '꾸미기에서 하늘 포장지를 골라요' },
      ],
    } : m) };
  `);
  await sleep(250);
  await tap('[data-testid=style-pot]');
  await tap('[data-testid=flower-daisy]');
  await tap('[data-testid=florist-next-btn]');
  await sleep(250);
  await tap('[data-testid=florist-quick-btn]');
  await sleep(450);
  const potDeco = await page.evaluate(() => ({
    step: window.__MT_FLORIST__.getState().step,
    style: window.__MT_FLORIST__.getState().style,
    potGroup: !!document.querySelector('[data-testid=florist-pot-decorate]'),
    wrapBtns: document.querySelectorAll('[data-testid^=wrap-]').length,
    wrapMet: document.querySelector('[data-testid="cond-wrap"]')?.getAttribute('data-met'),
    preview: document.querySelector('[data-testid=florist-preview]')?.getAttribute('src')?.length,
  }));
  const previewBefore = await page.locator('[data-testid=florist-preview]').getAttribute('src');
  await tap('[data-testid=decor-pot-sage]');
  await sleep(300);
  const previewAfter = await page.locator('[data-testid=florist-preview]').getAttribute('src');
  ok(
    'P1#8 화분 선택 시 포장지 버튼이 사라지고 화분 꾸미기(화분 색)가 나타나며, 포장지 조건은 미충족',
    potDeco.step === 'decorate' && potDeco.style === 'pot' && potDeco.potGroup && potDeco.wrapBtns === 0 && potDeco.wrapMet === 'false',
    JSON.stringify({ ...potDeco, preview: undefined }),
  );
  ok('P1#8 화분 색을 바꾸면 미리보기 결과가 실제로 달라짐', !!previewBefore && !!previewAfter && previewBefore !== previewAfter, `len ${previewBefore?.length}→${previewAfter?.length}`);
  await shot('08-florist-pot-decorate');
  await tap('[data-testid=florist-complete-btn]');
  await sleep(250);
  const missWrap = await page.evaluate(() => ({
    text: document.querySelector('[data-testid=missing-card]')?.textContent ?? '',
    bouquetBtn: !!document.querySelector('[data-testid=missing-bouquet-btn]'),
  }));
  ok('P1#8 화분으로 포장지 주문 완성 시도 → 미충족 안내와 "꽃다발로 바꾸기" 버튼', missWrap.text.includes('포장지') && missWrap.bouquetBtn, missWrap.text.replace(/\s+/g, ' ').slice(0, 80));
  await tap('[data-testid=missing-bouquet-btn]');
  await sleep(250);
  const afterBouquet = await page.evaluate(() => ({ style: window.__MT_FLORIST__.getState().style, wraps: document.querySelectorAll('[data-testid^=wrap-]').length }));
  ok('P1#8 "꽃다발로 바꾸기" → 꽃다발 스타일과 포장지 선택지가 나타남', afterBouquet.style === 'bouquet' && afterBouquet.wraps >= 4, JSON.stringify(afterBouquet));
  await tap('[data-testid=wrap-sky]');
  await sleep(200);
  ok('P1#8 꽃다발+하늘 포장지 선택 시 포장지 조건 충족', (await page.locator('[data-testid="cond-wrap"]').getAttribute('data-met')) === 'true');
  await shot('09-florist-bouquet-wrap');
  await tap('[data-testid=florist-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(200);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(200);
  const dWrap = await stateData();
  const wrapWork = dWrap.works.find((w) => w.title && JSON.stringify(w.payload).includes('"wrap":"sky"'));
  ok('P1#8 저장된 꽃다발 작품에 하늘 포장지가 실제로 저장됨', !!wrapWork && wrapWork.payload.style === 'bouquet' && wrapWork.payload.wrap === 'sky');
  await tap('[data-testid=result-interior-btn]');
  await sleep(350);

  // ── P0 #2 + P1 #7 + P1 #9: 부티크 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await sleep(750);
  const fashionBackText = await page.locator('[data-testid=fashion-back-btn]').innerText();
  ok('P2 조사: 부티크 뒤로 가기 버튼 "반짝 부티크로"', fashionBackText.trim() === '반짝 부티크로', fashionBackText);
  await checkThumbs('부티크 도구');
  const fashCompleteRect = await rectOf('[data-testid=fashion-complete-btn]');
  ok('P1#9 부티크: 완성 버튼이 화면 안에 보임', (await page.locator('[data-testid=fashion-complete-btn]').isVisible()) && inViewport(fashCompleteRect), JSON.stringify(fashCompleteRect));
  const canvasBefore = await rectOf('[data-testid=fashion-canvas]');
  await tap('[data-testid=fashion-big-toggle]');
  await sleep(250);
  const canvasBig = await rectOf('[data-testid=fashion-canvas]');
  const toolsHidden = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=fashion-tools]')).display === 'none');
  ok(
    'P1#9 부티크: 도구 접기/크게 그리기 토글 → 캔버스가 충분히 넓어짐',
    canvasBig.w > canvasBefore.w * 1.15 && canvasBig.w >= Math.min(260, H - 80) && toolsHidden,
    `before=${canvasBefore.w} big=${canvasBig.w} toolsHidden=${toolsHidden}`,
  );
  await shot('10-fashion-big');
  await tap('[data-testid=fashion-big-toggle]');
  await sleep(220);
  const canvasBack = await rectOf('[data-testid=fashion-canvas]');
  ok('P1#9 부티크: 토글 다시 누르면 도구판이 돌아옴', !(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=fashion-tools]')).display === 'none')) && canvasBack.w === canvasBefore.w, `${canvasBack.w}`);

  // P1 #7: 의상 바깥 빈 곳 터치 → 기록만 남고 조건 미충족
  await tap('[data-testid=fashion-base-tee]');
  await tap('[data-testid=fashion-color-blue]');
  await clickCenterOn('[data-testid=fashion-canvas]', 0.06, 0.06);
  const outside = await page.evaluate(() => ({ st: window.__MT_FASHION__.getState(), met: document.querySelector('[data-testid="cond-color:blue"]')?.getAttribute('data-met') }));
  ok(
    'P1#7 옷 바깥 빈 곳만 터치하면 칠한 기록은 있어도 파란색 그리기 조건은 미충족',
    outside.st.strokes === 1 && outside.st.colors.includes('blue') && outside.met === 'false' && (outside.st.coverage?.blue ?? 0) < 0.0005,
    JSON.stringify({ strokes: outside.st.strokes, blueRatio: outside.st.coverage?.blue, met: outside.met }),
  );
  await tap('[data-testid=fashion-clear-btn]');
  await page.waitForSelector('[data-testid=fashion-clear-confirm]');
  const clearConfirmShown = await page.evaluate(() => !!document.querySelector('[data-testid=fashion-clear-confirm]'));
  ok('부티크 전체 지우기는 확인 창을 거친다', clearConfirmShown);
  await tap('[data-testid=fashion-clear-confirm-btn]');
  await sleep(200);
  await sleep(180);
  await dragOn('[data-testid=fashion-canvas]', 0.4, 0.52, 0.6, 0.52, 10);
  const inside = await page.evaluate(() => ({ st: window.__MT_FASHION__.getState(), met: document.querySelector('[data-testid="cond-color:blue"]')?.getAttribute('data-met') }));
  ok(
    'P1#7 옷 안쪽에 실제로 파란 픽셀이 남으면 조건 충족',
    inside.met === 'true' && (inside.st.coverage?.blue ?? 0) >= 0.0005,
    JSON.stringify({ blueRatio: inside.st.coverage?.blue, met: inside.met }),
  );
  // 지우개로 모두 지우기
  await tap('[data-testid=fashion-tool-eraser]');
  await tap('[data-testid=fashion-size-large]');
  await dragOn('[data-testid=fashion-canvas]', 0.3, 0.52, 0.7, 0.52, 12);
  const erased = await page.evaluate(() => ({ st: window.__MT_FASHION__.getState(), met: document.querySelector('[data-testid="cond-color:blue"]')?.getAttribute('data-met') }));
  ok(
    'P1#7 지우개로 다 지우면 조건이 다시 미충족(남은 픽셀 기준)',
    erased.met === 'false' && (erased.st.coverage?.blue ?? 0) < 0.0005,
    JSON.stringify({ blueRatio: erased.st.coverage?.blue, met: erased.met }),
  );
  // 다시 칠하고 장식 조건 테스트(의상 위/밖 배치)
  await tap('[data-testid=fashion-color-blue]');
  await dragOn('[data-testid=fashion-canvas]', 0.4, 0.52, 0.6, 0.52, 10);
  await mutateData(`
    const mid = st.baker.missionId;
    return { ...data, missions: data.missions.map((m) => m.id === mid ? {
      ...m, templateId: 'fashion-star-jacket', orderTitle: '별 와펜 티셔츠', orderIcon: '⭐', fromName: '토토',
      concreteConditions: [
        { key: 'base', label: '티셔츠', icon: '👕', value: 'tee', hint: '의상 본에서 티셔츠를 골라요' },
        { key: 'deco:star', label: '별 와펜 달기', icon: '⭐', value: true, hint: '장식에서 별 와펜을 골라 옷에 올려요' },
      ],
    } : m) };
  `);
  await sleep(220);
  await tap('[data-testid=fashion-tool-deco]');
  await tap('[data-testid=fashion-deco-star]');
  await clickCenterOn('[data-testid=fashion-canvas]', 0.06, 0.06);
  const decoOut = await page.evaluate(() => ({ flags: window.__MT_FASHION__.getState().decoOnCloth, met: document.querySelector('[data-testid="cond-deco:star"]')?.getAttribute('data-met') }));
  ok('P1#7 옷 바깥에 놓은 장식은 별 와펜 조건 미충족', decoOut.met === 'false' && Array.isArray(decoOut.flags) && decoOut.flags[0] === false, JSON.stringify(decoOut));
  await tap('[data-testid=fashion-undo-btn]');
  await sleep(180);
  await clickCenterOn('[data-testid=fashion-canvas]', 0.5, 0.45);
  const decoIn = await page.evaluate(() => ({ flags: window.__MT_FASHION__.getState().decoOnCloth, met: document.querySelector('[data-testid="cond-deco:star"]')?.getAttribute('data-met') }));
  ok('P1#7 옷 위에 놓은 장식은 별 와펜 조건 충족', decoIn.met === 'true' && decoIn.flags?.[0] === true, JSON.stringify(decoIn));
  await shot('11-fashion-drawn');
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(220);
  const dFash1 = await stateData();
  const fashWork1 = dFash1.works.find((w) => w.jobId === 'fashion' && w.templateId === undefined && JSON.stringify(w.payload).includes('"deco'));
  ok('부티크 주문 저장 완료(별 와펜 티셔츠)', !!fashWork1 && fashWork1.payload.base === 'tee' && fashWork1.payload.decos.some((d) => d.id === 'star'), `works=${dFash1.works.length}`);
  await shot('12-fashion-saved');
  // P0 #2: 저장 완료 창 X → 가게 화면으로 정상 복귀 (이어 그리기 유실 방지)
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(420);
  const fashX = await page.evaluate(() => window.__MY_TOWN__.getState().screen);
  ok('P0#2 부티크 저장 완료 창 X → 가게 화면으로 정상 복귀', fashX === 'interior', `screen=${fashX}`);

  // 부티크 다음 주문(원피스+분홍 그리기)은 '빠른 완성'으로도 픽셀 조건을 통과해야 한다
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await sleep(700);
  await tap('[data-testid=fashion-quick-btn]');
  await sleep(450);
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  const quickChecks = await page.evaluate(() => ({
    ok: document.querySelectorAll('[data-testid=result-checks] li.ok').length,
    all: document.querySelectorAll('[data-testid=result-checks] li').length,
    cov: window.__MT_FASHION__.getState().coverage,
  }));
  ok('부티크 빠른 완성: 실제 픽셀 측정으로 두 조건 모두 통과', quickChecks.all === 2 && quickChecks.ok === 2, JSON.stringify({ ok: quickChecks.ok, all: quickChecks.all, pink: quickChecks.cov?.pink }));
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(220);
  await tap('[data-testid=result-album-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(450);
  await tap('[data-testid=album-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]');
  await sleep(650);

  // P0 #2: '복사해서 다시 꾸미기' — 새 자유 창작으로 불러와 새 작품으로 저장
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'fashion'));
  await sleep(700);
  await tap('[data-testid=fashion-base-tee]');
  await tap('[data-testid=fashion-color-blue]');
  await dragOn('[data-testid=fashion-canvas]', 0.4, 0.5, 0.58, 0.5, 8);
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(250);
  const beforeCopy = await stateData();
  const copySrc = beforeCopy.works[beforeCopy.works.length - 1];
  const reworkBtn = await page.locator('[data-testid=result-rework-btn]').isVisible().catch(() => false);
  ok('P0#2 저장 완료 창에 "복사해서 다시 꾸미기" 버튼 제공', reworkBtn);
  await shot('13-fashion-saved-rework');
  await tap('[data-testid=result-rework-btn]');
  await page.waitForSelector('[data-testid=fashion-screen]');
  await sleep(750);
  const rework = await page.evaluate(() => ({ baker: window.__MY_TOWN__.getState().baker, f: window.__MT_FASHION__.getState() }));
  ok(
    'P0#2 복사해서 다시 꾸미기 → 방금 저장한 작품이 새 자유 창작으로 복원(새 작품으로 저장)',
    rework.baker?.mode === 'free' && rework.baker?.seedWorkId === copySrc.id && rework.f.base === 'tee' && rework.f.strokes >= 1,
    JSON.stringify({ mode: rework.baker?.mode, seed: rework.baker?.seedWorkId === copySrc.id, strokes: rework.f.strokes }),
  );
  await dragOn('[data-testid=fashion-canvas]', 0.42, 0.56, 0.56, 0.56, 6);
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(200);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(250);
  const afterCopy = await stateData();
  const newCopy = afterCopy.works[afterCopy.works.length - 1];
  const origStill = afterCopy.works.find((w) => w.id === copySrc.id);
  ok(
    'P0#2 다시 꾸민 작품이 새 작품으로 저장되고 원본은 그대로 보존',
    afterCopy.works.length === beforeCopy.works.length + 1 && newCopy.id !== copySrc.id && newCopy.payload.strokes.length >= copySrc.payload.strokes.length && newCopy.payload.strokes.length > origStill.payload.strokes.length,
    `works ${beforeCopy.works.length}→${afterCopy.works.length} strokes old=${origStill.payload.strokes.length} new=${newCopy.payload.strokes.length}`,
  );
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(400);

  // ── P0 #3: 앨범 200개 만석 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'fashion'));
  await sleep(700);
  await tap('[data-testid=fashion-color-blue]');
  await dragOn('[data-testid=fashion-canvas]', 0.42, 0.5, 0.56, 0.5, 6);
  await mutateData(`
    const baseWork = data.works.find((w) => w.jobId === 'fashion') || data.works[0];
    const need = Math.max(0, 200 - data.works.length);
    const fill = Array.from({ length: need }, (_, i) => ({ ...baseWork, id: 'w-fill-' + i, title: '채움 ' + i, displayedWorkIds: undefined, giftedTo: undefined }));
    return { ...data, works: [...data.works, ...fill].slice(0, 200) };
  `);
  await sleep(300);
  ok('P0#3 상단에 앨범 여유 부족 안내 표시(200/200)', (await page.locator('[data-testid=works-limit-pill]').count()) === 1 && (await page.locator('[data-testid=works-limit-pill]').innerText()).includes('200/200'));
  const works200 = (await stateData()).works.length;
  ok('P0#3 테스트 데이터: 앨범 200개 만석 준비', works200 === 200, `works=${works200}`);
  await shot('14-works-full-pill');
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(200);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=works-limit-modal]');
  await sleep(200);
  const limitBtns = await page.evaluate(() => ({
    close: !!document.querySelector('[data-testid=limit-close-btn]'),
    cont: !!document.querySelector('[data-testid=limit-continue-btn]'),
    cleanup: !!document.querySelector('[data-testid=limit-cleanup-btn]'),
    text: document.querySelector('[data-testid=works-limit-modal]')?.textContent ?? '',
  }));
  ok('P0#3 만석 저장 실패 창에 닫기·저장 없이 계속·앨범 정리하기 3개 버튼', limitBtns.close && limitBtns.cont && limitBtns.cleanup && limitBtns.text.includes('200개'), limitBtns.text.replace(/\s+/g, ' ').slice(0, 90));
  await shot('15-works-limit-modal');
  const draftStrokes = await page.evaluate(() => window.__MT_FASHION__.getState().strokes);
  // (1) 닫기 → 결과 창의 X 로 편집 화면 복귀 가능
  await tap('[data-testid=limit-close-btn]');
  await sleep(200);
  const closeState = await page.evaluate(() => ({ limit: !!document.querySelector('[data-testid=works-limit-modal]'), result: !!document.querySelector('[data-testid=result-modal]') }));
  ok('P0#3 "닫기" → 만석 창이 닫히고 결과 창(편집 복귀 X 가능)으로 돌아감', !closeState.limit && closeState.result, JSON.stringify(closeState));
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(250);
  const editBack = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, modal: !!document.querySelector('[data-testid=result-modal]'), strokes: window.__MT_FASHION__.getState().strokes }));
  ok('P0#3 결과 창 X → 편집 화면으로 복귀(작업 유지)', editBack.screen === 'fashion' && !editBack.modal && editBack.strokes === draftStrokes, JSON.stringify(editBack));
  // (2) 저장 없이 계속
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(180);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=works-limit-modal]');
  await sleep(180);
  await tap('[data-testid=limit-continue-btn]');
  await sleep(220);
  const contState = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, modal: !!document.querySelector('[data-testid=result-modal]'), limit: !!document.querySelector('[data-testid=works-limit-modal]'), strokes: window.__MT_FASHION__.getState().strokes, works: window.__MY_TOWN__.getData().works.length }));
  ok('P0#3 "저장 없이 계속" → 편집 화면으로 돌아가고 작업·앨범 수 그대로', contState.screen === 'fashion' && !contState.modal && !contState.limit && contState.strokes === draftStrokes && contState.works === 200, JSON.stringify(contState));
  // (3) 앨범 정리하기 → 정리 후 돌아와 바로 저장
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(180);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=works-limit-modal]');
  await sleep(180);
  await tap('[data-testid=limit-cleanup-btn]');
  await page.waitForSelector('[data-testid=album-screen]');
  await sleep(500);
  const albumInfo = await page.evaluate(() => ({
    note: !!document.querySelector('[data-testid=album-return-note]'),
    backLabel: document.querySelector('[data-testid=album-interior-btn]')?.textContent ?? '',
  }));
  await shot('16-album-cleanup');
  ok('P0#3 "앨범 정리하기" → 앨범으로 이동 + 돌아가기 안내 표시', albumInfo.note && albumInfo.backLabel.includes('만들던 화면으로'), JSON.stringify(albumInfo));
  await tap('[data-testid=work-card-0]');
  await page.waitForSelector('[data-testid=work-detail-modal]');
  await sleep(200);
  await tap('[data-testid=work-delete-btn]');
  await sleep(180);
  await tap('[data-testid=work-delete-confirm]');
  await sleep(350);
  const afterDel = await stateData();
  ok('P0#3 앨범에서 작품 1개 정리(200→199)', afterDel.works.length === 199, `${afterDel.works.length}`);
  await tap('[data-testid=album-interior-btn]');
  await sleep(550);
  const restored = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, strokes: window.__MT_FASHION__.getState().strokes, base: window.__MT_FASHION__.getState().base, colors: window.__MT_FASHION__.getState().colors }));
  ok(
    'P0#3 정리 후 "만들던 화면으로" 돌아오면 임시 초안이 그대로 복원',
    restored.screen === 'fashion' && restored.strokes === draftStrokes && restored.base === 'dress' && restored.colors.includes('blue'),
    JSON.stringify(restored),
  );
  await tap('[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(200);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(250);
  const finalFull = await stateData();
  ok('P0#3 정리 후 돌아와 바로 저장 성공(199→200)', finalFull.works.length === 200 && finalFull.works[finalFull.works.length - 1].jobId === 'fashion', `${finalFull.works.length}`);
  await shot('17-works-limit-saved');
  await tap('[data-testid=result-interior-btn]');
  await sleep(450);
  const fullChip = await page.locator('[data-testid=album-full-chip]').isVisible().catch(() => false);
  ok('P0#3 가게 화면 상단에도 앨범 가득 참 안내', fullChip);
  // 테스트용 채움 작품(w-fill-*)을 치워 실제 작품만 남긴다 (다음 직업 점검에서 저장 가능하도록)
  await mutateData(`return { ...data, works: data.works.filter((w) => !w.id.startsWith('w-fill-')) };`);
  await sleep(250);
  const trimmedWorks = (await stateData()).works.length;
  ok('P0#3 테스트 채움 작품 정리 후 실제 작품만 남음', trimmedWorks < 20, `works=${trimmedWorks}`);

  // ── P1 #6 + P1 #9 + P0 #2: 나머지 직업 화면 점검 (수의사 · 제빵사) ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await sleep(700);
  const vetBackText = await page.locator('[data-testid=vet-back-btn]').innerText();
  ok('P2 조사: 동물병원 뒤로 가기 버튼 "몽글 동물병원으로"', vetBackText.trim() === '몽글 동물병원으로', vetBackText);
  await tap('[data-testid=vet-next-btn]');
  await sleep(300);
  await checkThumbs('동물병원 돌봄 도구');
  await tap('[data-testid=vet-quick-btn]');
  await sleep(450);
  const vetCompleteRect = await rectOf('[data-testid=vet-complete-btn]');
  ok('P1#9 동물병원: 케어 카드 완성 버튼이 화면 안에 보임', (await page.locator('[data-testid=vet-complete-btn]').isVisible()) && inViewport(vetCompleteRect), JSON.stringify(vetCompleteRect));
  await tap('[data-testid=vet-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(220);
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(400);
  ok('P0#2 동물병원 저장 완료 창 X → 가게 화면으로 정상 복귀', (await page.evaluate(() => window.__MY_TOWN__.getState().screen)) === 'interior');

  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
  await sleep(650);
  await tap('[data-testid=baker-quick-btn]');
  await sleep(450);
  await tap('[data-testid=cream-pink]');
  await tap('[data-testid=topping-strawberry]');
  await clickCenterOn('[data-testid=baker-canvas] canvas', 0.5, 0.5);
  await sleep(220);
  const bakerCond = await page.evaluate(() => ({
    cream: document.querySelector('[data-testid="cond-cream"]')?.getAttribute('data-met'),
    topping: document.querySelector('[data-testid="cond-topping:strawberry"]')?.getAttribute('data-met'),
  }));
  ok('제빵사 첫 주문 조건(분홍 크림·딸기) 충족', bakerCond.cream === 'true' && bakerCond.topping === 'true', JSON.stringify(bakerCond));
  const bakerCompleteRect = await rectOf('[data-testid=baker-complete-btn]');
  ok('P1#9 제빵사: 쿠키 완성 버튼이 화면 안에 보임', (await page.locator('[data-testid=baker-complete-btn]').isVisible()) && inViewport(bakerCompleteRect), JSON.stringify(bakerCompleteRect));
  await tap('[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]');
  await sleep(220);
  await tap('[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]');
  await sleep(220);
  const reworkBaker = await page.locator('[data-testid=result-rework-btn]').isVisible().catch(() => false);
  ok('제빵사도 저장 완료 창에 "복사해서 다시 꾸미기" 버튼 제공', reworkBaker);
  await tap('[data-testid=result-modal] [aria-label=닫기]');
  await sleep(400);
  ok('P0#2 제빵사 저장 완료 창 X → 가게 화면으로 정상 복귀', (await page.evaluate(() => window.__MY_TOWN__.getState().screen)) === 'interior');

  // ── 1280: 첫 직업 수의사·패션디자이너로 시작하는 경우도 확인 ──
  if (key === '1280') {
    for (const [slot, job, expectHint, expectOrder, expectLabel] of [
      [2, 'vet', '몽글 동물병원', '열이 나는 강아지 콩이', '수의사'],
      [3, 'fashion', '반짝 부티크', '파랑 물결 티셔츠', '패션디자이너'],
    ]) {
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
      await sleep(450);
      await tap('[data-testid=title-continue-btn]');
      await page.waitForSelector('[data-testid=slot-select-modal]');
      await sleep(200);
      await tap(`[data-testid=slot-${slot}]`);
      await page.waitForSelector('[data-testid=create-village-screen]');
      await page.locator('.name-panel .chip').first().click();
      await tap(`[data-testid=job-card-${job}]`);
      await tap('[data-testid=to-resident-btn]');
      await page.waitForSelector('[data-testid=create-resident-screen]');
      await sleep(200);
      await page.locator('[data-testid=resident-name-input]').fill('별이');
      await tap('[data-testid=enter-village-btn]');
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
      await sleep(1100);
      const hText = await page.locator('[data-testid=village-hint]').innerText();
      const snap = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
      await tap('[data-testid=open-today]');
      await page.waitForSelector('[data-testid=today-modal]');
      await sleep(200);
      const t = await page.evaluate(() => ({
        title: document.querySelector('[data-testid=today-order-title]')?.textContent ?? '',
        label: document.querySelector('.today-order-label')?.textContent ?? '',
      }));
      ok(
        `P1#6 첫 직업 ${job}: 안내 문구·강조 링·오늘의 대표 주문이 선택 직업과 일치`,
        hText.includes(expectHint) && !hText.includes('달콤') && snap.pulse?.jobId === job && snap.pulse?.visible === true && t.title.includes(expectOrder) && t.label.includes(expectLabel),
        `hint="${hText}" pulse=${JSON.stringify(snap.pulse)} today="${t.title}" / ${t.label}`,
      );
      await tap('[data-testid=modal-close]');
      await sleep(200);
    }
  }

  ok('콘솔 페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  await context.close();
  return results;
}

const main = async () => {
  let server = null;
  if (!(await waitForServer(URL, 1200))) {
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
      cwd: ROOT,
      stdio: 'ignore',
    });
    if (!(await waitForServer(URL))) {
      console.error('preview server not reachable:', URL);
      process.exit(1);
    }
  }
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const all = [];
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    try {
      const res = await run(browser, cfg);
      all.push({ cfg: cfg.key, res });
    } catch (e) {
      console.error(`[${cfg.key}] 예외:`, e?.message ?? e);
      all.push({ cfg: cfg.key, res: [{ name: `[${cfg.key}] 실행 예외`, pass: false, info: String(e?.message ?? e) }] });
    }
  }
  await browser.close();
  if (server) server.kill('SIGTERM');
  let fail = 0;
  let total = 0;
  for (const { res } of all) {
    for (const r of res) {
      total += 1;
      if (!r.pass) fail += 1;
    }
  }
  console.log(`\n총 ${total}개 중 ${total - fail}개 통과 / ${fail}개 실패`);
  process.exit(fail ? 2 : 0);
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
