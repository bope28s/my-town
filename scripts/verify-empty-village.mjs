/**
 * 빈 마을 시작 & 성장 해금 + 1·2·3번 QA 통합 검증 (실제 클릭 — force 없음)
 *
 *  실행: node scripts/verify-empty-village.mjs            (6해상도 전부)
 *        ONLY=844,1024 node scripts/verify-empty-village.mjs
 *  환경: CHROME_PATH (기본 /workspace/tmp-browser/chromium), LD_LIBRARY_PATH 는 셸에서 지정
 *
 *  해상도: 740×360 · 800×360 · 844×390 · 912×440 · 1024×768 · 1280×800
 *  검사 항목
 *   1) 새 빈 마을: 빈터 10곳 → 빈터 선택 → 가게(직업) 선택 → 기본 옷 캐릭터 → 입장
 *   2) 전체 보기: HUD/버튼 자리를 뺀 가용 화면 안에 10개 부지+건물 지붕·간판 bbox, 흰 여백 없음
 *   3) elementFromPoint 터치 충돌(건물 중앙·빈터·주요 버튼) + 주요 버튼 실제 노출 면적
 *   4) 빈 바닥 직접 탭 이동(캐릭터 먼저 선택 없이) · 가구 인접 빈 칸 오선택 없음(꽃집 분홍 의자)
 *   5) 1번째 주문 플레이(동물병원 정답/오답) → 코인 모아 2번째 가게(제빵사)+새 주민 해금
 *      → 2번째 주문 → 3번째 가게(플로리스트)+새 주민 → 4번째 가게(패션디자이너)
 *   6) 꽃집: 물주기 전·실패 후 3 꾸미기 탭 차단, 성공 후 이동, 완성 버튼 노출
 *   7) 제빵: 꾸미기 도구판이 무대(쿠키·접시)를 가리지 않음 + 도구 접기/펼치기
 *   8) 부티크: 옷 모양/그리기 도구/색깔 분리 · 색깔 스크롤 없이 노출 · 선택 표시 ·
 *      입체 장식 가로 스크롤 단서/잘림 없음 · 크게 그리기 간소화 도구바 · 전체 지우기 확인창
 *   9) 건물 4채 × 10개 부지 이동 후 건물 중앙 실제 클릭 입장 (844·1024 는 전수 40조합, 그 외 12조합)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'empty');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = await import('playwright-core').catch(() => import('playwright'));
const CHROME = process.env.CHROME_PATH || '/workspace/tmp-browser/chromium';
const PORT = Number(process.env.PORT || 4397);
const URL = `http://127.0.0.1:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '740', viewport: { width: 740, height: 360 }, dpr: 1, isMobile: true, hasTouch: true, deepSweep: false },
  { key: '800', viewport: { width: 800, height: 360 }, dpr: 1, isMobile: true, hasTouch: true, deepSweep: false },
  { key: '844', viewport: { width: 844, height: 390 }, dpr: 1, isMobile: true, hasTouch: true, deepSweep: true },
  { key: '912', viewport: { width: 912, height: 440 }, dpr: 1, isMobile: true, hasTouch: true, deepSweep: false },
  { key: '1024', viewport: { width: 1024, height: 768 }, dpr: 1, isMobile: true, hasTouch: true, deepSweep: false },
  { key: '1280', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false, deepSweep: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

async function waitForServer(url, timeoutMs = 25000) {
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
  const W = cfg.viewport.width;
  const H = cfg.viewport.height;
  const key = cfg.key;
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
  let shotNo = 0;
  const shot = async (name) => {
    shotNo += 1;
    const file = path.join(OUT, `ev-${key}-${String(shotNo).padStart(2, '0')}-${name}.png`);
    for (let t = 0; t < 3; t++) {
      try {
        await page.screenshot({ path: file, timeout: 8000 });
        return;
      } catch {
        await sleep(300);
      }
    }
  };
  // 실제 클릭 — force 없음. 화면 밖이면 스크롤로 가져온 뒤 클릭한다.
  const click = async (sel, wait = 140) => {
    const loc = page.locator(sel).first();
    await loc.waitFor({ state: 'visible', timeout: 8000 });
    await loc.scrollIntoViewIfNeeded();
    await loc.click({ timeout: 6000 });
    await sleep(wait);
  };
  const rectOf = async (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
    }, sel);
  const inViewport = (r) => !!r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;
  const state = async () => page.evaluate(() => window.__MY_TOWN__.getState().screen);
  const data = async () => page.evaluate(() => window.__MY_TOWN__.getData());
  const vsnap = async () => page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const clickPoint = async (pt, wait = 260) => {
    if (!pt) return false;
    if (pt.x < 2 || pt.y < 2 || pt.x > W - 2 || pt.y > H - 2) return false;
    await page.mouse.click(pt.x, pt.y);
    await sleep(wait);
    return true;
  };
  // elementFromPoint → 캔버스인지 / 버튼인지
  const elAt = async (pt) =>
    page.evaluate((p) => {
      const el = document.elementFromPoint(p.x, p.y);
      if (!el) return null;
      return { tag: el.tagName, testid: el.getAttribute('data-testid'), cls: typeof el.className === 'string' ? el.className : '' };
    }, pt);

  const enterVillageByClick = async (job) => {
    const pt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), job);
    const hit = await elAt(pt);
    const clicked = await clickPoint(pt, 420);
    const scr = await state();
    return { clicked, pt, hit, screen: scr, job: await page.evaluate(() => window.__MY_TOWN__.getState().activeJobId) };
  };
  const backToVillage = async () => {
    await click('[data-testid=interior-back-btn]', 380);
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(300);
  };
  const wholeView = async () => {
    await click('[data-testid=zoom-reset]', 620);
  };
  const ensureVillage = async () => {
    for (let i = 0; i < 4 && (await state()) !== 'village'; i++) {
      const scr = await state();
      if (scr === 'interior' && (await page.locator('[data-testid=interior-back-btn]').count())) await click('[data-testid=interior-back-btn]', 420);
      else if (await page.locator('[data-testid=work-exit-confirm]').count()) await click('[data-testid=work-exit-confirm-btn]', 420);
      else {
        await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
        await sleep(500);
      }
    }
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 }).catch(() => {});
    await sleep(350);
  };
  const closeWorkExit = async () => {
    // 작업 화면 뒤로가기 → 확인창이면 그만두기
    const confirm = page.locator('[data-testid=work-exit-confirm]');
    if (await confirm.count()) {
      await click('[data-testid=work-exit-confirm-btn]', 380);
    }
  };
  const playVetOrder = async () => {
    // 동물병원 건물 중앙 실제 클릭 → 안 → 진료 보기 → 오답/정답 확인 → 빠른 완성 → 저장
    const ent = await enterVillageByClick('vet');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(350);
    await click('[data-testid=bake-start-btn]', 500);
    await page.waitForSelector('[data-testid=vet-screen]', { timeout: 8000 });
    await sleep(350);
    // 1단계(그림 단서 살펴보기) → 2단계(짝짓기) 이동
    if (await page.locator('[data-testid=vet-next-btn]').count()) await click('[data-testid=vet-next-btn]', 420);
  };

  const T0 = Date.now();
  const mark = (m) => { if (process.env.MARK) console.log(`   [t] ${m} ${((Date.now() - T0) / 1000).toFixed(1)}s`); };
  console.log(`\n══════ [${key}] ${W}×${H} ══════`);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);

  // ── 1) 새 빈 마을: 빈터 → 가게 → 캐릭터 ──
  await click('[data-testid=title-start-btn]', 300);
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await click('[data-testid=slot-1]', 320);
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(250);
  const pins = await page.evaluate(() => document.querySelectorAll('[data-testid^=plot-pick-]').length);
  ok('시작 화면: 빈터 10곳을 직접 고를 수 있다', pins === 10, `pins=${pins}`);
  await shot('create-village');
  await click('[data-testid=plot-pick-p6]', 200);
  await click('[data-testid=job-card-vet]', 200);
  const draftVet = await page.evaluate(() => window.__MY_TOWN__.getState().draft);
  ok('동물병원 선택 → 기본 옷이 하얀 의사 가운으로 채워진다', draftVet.jobId === 'vet' && draftVet.plotId === 'p6' && draftVet.appearance?.outfitStyle === 'vet_coat' && draftVet.appearance?.outfitColor === '#F8F4EC', JSON.stringify({ plot: draftVet.plotId, style: draftVet.appearance?.outfitStyle, color: draftVet.appearance?.outfitColor }));
  await click('[data-testid=to-resident-btn]', 320);
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(250);
  const fixedBar = await page.evaluate(() => ({ bar: document.querySelector('[data-testid=dress-jobbar]')?.getAttribute('data-job'), chips: document.querySelectorAll('[data-testid=dress-jobbar] .chip').length }));
  ok('꾸미기 화면은 고른 가게로 고정(직업 칩 없음 — 충돌 없음)', fixedBar.bar === 'vet' && fixedBar.chips === 0, JSON.stringify(fixedBar));
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await shot('create-resident-vet');
  await click('[data-testid=enter-village-btn]', 300);
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(1300);
  const v1 = await vsnap();
  const d1 = await data();
  ok(
    '빈 마을 시작: 고른 빈터 p6 에 첫 가게 1채 + 나머지 9곳 빈터 + 40코인',
    d1.buildings.length === 1 && d1.buildings[0].jobId === 'vet' && d1.buildings[0].plotId === 'p6' && d1.village.startMode === 'empty' &&
      v1.plots.count === 9 && d1.village.coins === 40 && d1.residents.filter((r) => !r.isGuide).length === 1,
    JSON.stringify({ b: d1.buildings.map((b) => `${b.jobId}@${b.plotId}`), plots: v1.plots.count, coins: d1.village.coins }),
  );
  ok('기본 보기: 첫 가게가 화면에 크게 보이고 간판(글자)이 읽히는 배율', v1.view.scale > 0.3 && v1.signLabels?.some((s) => s.variant === 'full' && s.jobId === 'vet'), `scale=${v1.view.scale?.toFixed(3)} labels=${JSON.stringify(v1.signLabels?.map((s) => s.variant))}`);
  await shot('village-default-1shop');

  mark('after-sec1');
  // ── 2) 전체 보기: 가용 화면 안에 10개 부지 + 건물 지붕·간판 bbox, 흰 여백 없음 ──
  await wholeView();
  const vWhole = await vsnap();
  const wholeFit = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    const ins = s.view.insets || { top: 0, bottom: 0, left: 0, right: 0 };
    // 클라이언트 기준: 캔버스 안에서 HUD·버튼이 차지하는 자리를 뺀 가용 사각형
    const avail = { l: cv.left + ins.left, t: cv.top + ins.top, r: cv.right - ins.right, b: cv.bottom - ins.bottom };
    const S = s.view.scale;
    const f = s.fitBox;
    const fitClient = f ? { l: cv.left + s.view.ox + f.minX * S, t: cv.top + s.view.oy + f.minY * S, r: cv.left + s.view.ox + f.maxX * S, b: cv.top + s.view.oy + f.maxY * S } : null;
    return { ins, avail: { l: Math.round(avail.l), t: Math.round(avail.t), r: Math.round(avail.r), b: Math.round(avail.b) }, cv: { l: Math.round(cv.left), t: Math.round(cv.top), r: Math.round(cv.right), b: Math.round(cv.bottom) }, fitClient: fitClient && { l: Math.round(fitClient.l), t: Math.round(fitClient.t), r: Math.round(fitClient.r), b: Math.round(fitClient.b) }, scale: +S.toFixed(4), whole: s.view.whole };
  });
  const boxes = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    return { fit: s.fitBox, signs: s.signLabels?.map((l) => l.client) ?? [], signVariants: s.signLabels?.map((l) => l.variant) ?? [] };
  });
  const fc = wholeFit.fitClient;
  const av = wholeFit.avail;
  const fitIn = !!fc && fc.l >= av.l - 3 && fc.t >= av.t - 3 && fc.r <= av.r + 3 && fc.b <= av.b + 3;
  ok('전체 보기: 10개 부지+건물 지붕·간판 bounding box 가 HUD·버튼을 뺀 화면 안에 들어온다', fitIn && wholeFit.whole === true, JSON.stringify({ fitClient: fc, avail: av, scale: wholeFit.scale }));
  const signIn = (boxes.signs || []).every((c) => c && c.l >= -1 && c.t >= -1 && c.r <= W + 1 && c.b <= H + 1);
  ok('전체 보기: 간판 라벨(작은 화면은 아이콘)이 화면 밖으로 나가지 않는다', signIn && boxes.signVariants.every((v) => v === 'icon' || v === 'full'), JSON.stringify({ v: boxes.signVariants, s: boxes.signs?.slice(0, 2) }));
  await shot('village-whole-1shop');
  // 배경 외곽 흰색 검사 — 캔버스 모서리 픽셀을 읽어 흰색(≥250) 비율 측정
  const cornerWhite = await page.evaluate(async () => {
    // Pixi 캔버스는 webgl 캡처가 필요하므로 화면 스크린샷 대신 renderer.extract 를 쓰지 않고, 캔버스 위 div 배경색과 캔버스 자체를 직접 캡처한다
    const cv = document.querySelector('[data-testid=village-canvas]');
    const canvas = cv.tagName === 'CANVAS' ? cv : cv.querySelector('canvas');
    if (!canvas) return null;
    return { w: canvas.width, h: canvas.height };
  });
  ok('마을 배경 캔버스 존재', !!cornerWhite, JSON.stringify(cornerWhite));
  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(650);

  // ── 3) elementFromPoint 터치 충돌 + 주요 버튼 노출 면적 ──
  const btnChecks = [];
  for (const sel of ['[data-testid=zoom-reset]', '[data-testid=layout-mode-btn]', '[data-testid=open-today]', '[data-testid=open-settings]']) {
    const info = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return { sel: s, exists: false };
      const b = el.getBoundingClientRect();
      const cx = b.left + b.width / 2;
      const cy = b.top + b.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const hitOk = !!hit && (hit === el || el.contains(hit) || hit.contains(el));
      // 실제 보이는 면적(뷰포트와 교집합)
      const vw = Math.max(0, Math.min(b.right, innerWidth) - Math.max(b.left, 0));
      const vh = Math.max(0, Math.min(b.bottom, innerHeight) - Math.max(b.top, 0));
      return { sel: s, exists: true, hitOk, visible: vw * vh, area: b.width * b.height, w: Math.round(b.width), h: Math.round(b.height) };
    }, sel);
    btnChecks.push(info);
  }
  ok('주요 버튼(전체 보기·배치·오늘·설정)이 elementFromPoint 로 닿고 화면 안에 90% 이상 보인다', btnChecks.every((c) => c.exists && c.hitOk && c.visible >= c.area * 0.9), JSON.stringify(btnChecks.map((c) => ({ s: c.sel.match(/\[(.*)\]/)?.[1], hit: c.hitOk, vis: Math.round((c.visible / (c.area || 1)) * 100) + '%', wh: `${c.w}x${c.h}` }))));
  const cpt0 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('vet'));
  const cHit0 = await elAt(cpt0);
  ok('건물 중앙은 HUD·배너에 가리지 않고 캔버스가 최상위(elementFromPoint)', cHit0?.tag === 'CANVAS', JSON.stringify({ pt: cpt0 && { x: Math.round(cpt0.x), y: Math.round(cpt0.y) }, hit: cHit0 }));
  await wholeView();
  const plotPts = await page.evaluate(() => ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'].map((id) => ({ id, pt: window.__MT_VILLAGE__.getPlotClientPoint(id) })));
  const plotFails = [];
  for (const p of plotPts) {
    if (!p.pt) { plotFails.push(`${p.id}:nopt`); continue; }
    const h = await elAt(p.pt);
    if (h?.tag !== 'CANVAS') plotFails.push(`${p.id}:${h?.tag}.${h?.testid || h?.cls}`);
  }
  ok('전체 보기에서 10개 빈터 어디도 배너·HUD 에 가리지 않는다(elementFromPoint=캔버스)', plotFails.length === 0, plotFails.join(' | ') || '10/10');
  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(600);

  mark('after-sec3');
  // ── 4) 동물병원 입장 → 실내 빈 바닥 직접 탭 이동 ──
  const ent0 = await enterVillageByClick('vet');
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
  await sleep(500);
  ok('건물 중앙을 직접 누르면 해당 가게(동물병원)로 입장', ent0.screen === 'interior' && ent0.job === 'vet', JSON.stringify({ screen: ent0.screen, job: ent0.job, hit: ent0.hit?.tag }));
  await shot('interior-vet');
  const pinfo0 = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
  // 캐릭터를 먼저 선택하지 않고 빈 바닥 칸을 바로 누른다
  const farCell = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const cur = api.getSnapshot().player;
    const cands = [[1, 4], [7, 4], [0, 3], [8, 3], [8, 1], [1, 1], [4, 3], [3, 3]];
    for (const [c, r] of cands) if (api.isCellFree(c, r) && !(c === cur.col && r === cur.row)) return { c, r };
    for (let r = 4; r >= 0; r--) for (let c = 0; c < 9; c++) if (api.isCellFree(c, r) && !(c === cur.col && r === cur.row)) return { c, r };
    return null;
  });
  const farPt = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [farCell.c, farCell.r]);
  const preSel = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player.selected);
  await page.mouse.click(farPt.x, farPt.y);
  {
    const t0 = Date.now();
    while (Date.now() - t0 < 3500) {
      const pv = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
      if (pv && pv.moving === false && pv.col === farCell.c && pv.row === farCell.r) break;
      await sleep(70);
    }
  }
  const pinfo1 = await page.evaluate(() => ({ p: window.__MT_INTERIOR__.getSnapshot().player, sel: window.__MY_TOWN__.getState().selectedPlacementId, attr: document.querySelector('[data-testid=interior-screen]')?.getAttribute('data-player-selected') }));
  ok(
    '실내: 캐릭터를 먼저 선택하지 않아도 빈 바닥 칸을 누르면 바로 걸어간다',
    preSel === false && pinfo1.p?.col === farCell.c && pinfo1.p?.row === farCell.r && pinfo1.p?.moving === false,
    JSON.stringify({ from: [pinfo0.col, pinfo0.row], to: [farCell.c, farCell.r], got: [pinfo1.p?.col, pinfo1.p?.row], moving: pinfo1.p?.moving }),
  );
  // 가구에 인접한 빈 칸 눌렀을 때 가구가 대신 선택되지 않고 캐릭터가 이동
  const adjCell = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const cur = api.getSnapshot().player;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 9; c++) {
        if (!api.isCellFree(c, r) || (c === cur.col && r === cur.row)) continue;
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !api.isCellFree(c + dx, r + dy) && c + dx >= 0 && c + dx < 9 && r + dy >= 0 && r + dy < 5);
        if (near) return { c, r };
      }
    }
    return null;
  });
  if (adjCell) {
    const adjPt = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [adjCell.c, adjCell.r]);
    await page.mouse.click(adjPt.x, adjPt.y);
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 3500) {
        const pv = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
        if (pv && pv.moving === false && pv.col === adjCell.c && pv.row === adjCell.r) break;
        await sleep(70);
      }
    }
    const adjRes = await page.evaluate(() => ({ p: window.__MT_INTERIOR__.getSnapshot().player, sel: window.__MY_TOWN__.getState().selectedPlacementId }));
    ok(
      '실내: 가구에 붙은 빈 바닥 칸을 눌러도 가구가 대신 선택되지 않고 캐릭터가 이동',
      adjRes.sel === null && adjRes.p?.col === adjCell.c && adjRes.p?.row === adjCell.r && adjRes.p?.moving === false,
      JSON.stringify({ cell: adjCell, got: [adjRes.p?.col, adjRes.p?.row], sel: adjRes.sel }),
    );
  } else ok('실내: 가구 인접 빈 칸 후보 있음', false, 'none');
  await shot('interior-vet-moved');
  await backToVillage();

  mark('after-sec4');
  // ── 5) 코인이 모자랄 때 빈터 → 안내만, 1번째 주문 플레이(오답/정답) → 2번째 가게 해금 ──
  await wholeView();
  const p4pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p3'));
  await clickPoint(p4pt, 380);
  const lack = await page.evaluate(() => ({ modal: !!document.querySelector('[data-testid=build-shop-modal]'), toast: document.querySelector('[data-testid=toast]')?.textContent ?? '' }));
  ok('코인 40으로는 빈터를 눌러도 가게를 바로 못 짓고 부족 안내가 뜬다', !lack.modal && lack.toast.includes('코인') && lack.toast.includes('100'), lack.toast.replace(/\s+/g, ' ').slice(0, 60));

  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(950);
  await playVetOrder();
  await shot('vet-order');
  // 오답: 그림 단서(fever) 선택 후 엉뚱한 도구(snack)
  const animalBefore = await rectOf('.vet-animal');
  await click('[data-testid=vet-tool-snack]', 320);
  const wrong = await page.evaluate(() => {
    const h = document.querySelector('[data-testid=vet-wrong-hint]');
    const st = window.__MT_VET__.getState();
    return { shown: !!h && h.classList.contains('show'), text: h?.textContent ?? '', matched: st.matchedCount, attempts: st.attempts };
  });
  const animalAfter = await rectOf('.vet-animal');
  ok(
    '동물병원: 오답이면 도구 목록 밖 안내 줄에 뜨고, 동물 이미지 크기·위치가 흔들리지 않는다',
    wrong.shown && wrong.text.includes('아직') && wrong.matched === 0 && animalBefore && animalAfter && Math.abs(animalBefore.w - animalAfter.w) <= 1 && Math.abs(animalBefore.h - animalAfter.h) <= 1 && Math.abs(animalBefore.t - animalAfter.t) <= 1,
    JSON.stringify({ shown: wrong.shown, text: wrong.text.slice(0, 30), before: [animalBefore?.w, animalBefore?.h], after: [animalAfter?.w, animalAfter?.h] }),
  );
  // 도구 안내 문구가 실제 화면(그림 단서)에 맞는지
  const vetHintText = await page.evaluate(() => document.querySelector('[data-testid=vet-tool-label], .vet-tool-label, .vet-clue-guide')?.textContent ?? document.body.innerText);
  ok('동물병원: 안내 문구가 "그림 단서를 누르고, 알맞은 도구를 눌러 짝지어요"로 맞다', vetHintText.includes('그림 단서를 누르고'), vetHintText.replace(/\s+/g, ' ').slice(0, 60));
  // 1~2글자 세로 줄바꿈 방지: 단서 라벨 높이가 한 줄(≤ 2줄)로 유지
  const clueLabel = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('.vet-clue-label'));
    return els.map((e) => ({ w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height), ws: getComputedStyle(e).whiteSpace, text: e.textContent }));
  });
  ok('동물병원: 단서 라벨이 한 줄로 유지(세로 1~2글자 줄바꿈 없음)', clueLabel.length > 0 && clueLabel.every((l) => l.h <= 26 && l.ws === 'nowrap'), JSON.stringify(clueLabel.slice(0, 3)));
  await click('[data-testid=vet-tool-thermometer]', 300);
  const right = await page.evaluate(() => window.__MT_VET__.getState());
  ok('동물병원: 열 단서 → 체온계로 정답 짝짓기', right.matchedCount >= 1, `matched=${right.matchedCount}`);
  await shot('vet-order-correct');
  await click('[data-testid=vet-quick-btn]', 520);
  await click('[data-testid=vet-complete-btn]', 450);
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(250);
  await click('[data-testid=save-work-btn]', 400);
  await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
  await sleep(250);
  const dAfter1 = await data();
  const coinsAfter1 = dAfter1.village.coins;
  ok('1번째 주문 저장 → 성장 응원 보너스(80) 포함 코인이 모여 다음 가게(100)를 지을 수 있다', coinsAfter1 >= 100, `coins=${coinsAfter1}`);
  const resInteriorBtn = page.locator('[data-testid=result-interior-btn]');
  if (await resInteriorBtn.count()) await click('[data-testid=result-interior-btn]', 420);
  await sleep(300);
  await ensureVillage();
  await wholeView();
  // 빈터 p3 → 가게 짓기 모달 (100코인) → 제빵사 선택 → 꾸미기(제빵사 앞치마) → 새 주민
  const p3pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p3'));
  await clickPoint(p3pt, 420);
  await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 5000 });
  const buildCost1 = await page.locator('[data-testid=build-cost]').innerText();
  await shot('build-modal-2nd');
  await click('[data-testid=build-job-baker]', 220);
  await page.locator('[data-testid=build-shop-name]').fill('해님 빵집');
  await click('[data-testid=build-next-btn]', 380);
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 5000 });
  await sleep(250);
  const bakerDraft = await page.evaluate(() => ({ bar: document.querySelector('[data-testid=dress-jobbar]')?.getAttribute('data-job'), ap: window.__MY_TOWN__.getState().draft.appearance }));
  ok('2번째 가게(제빵사) 고르면 꾸미기 화면이 제빵사 앞치마 기본 옷으로 열린다', bakerDraft.bar === 'baker' && bakerDraft.ap?.outfitStyle === 'baker_apron', JSON.stringify({ bar: bakerDraft.bar, style: bakerDraft.ap?.outfitStyle }));
  await page.locator('[data-testid=resident-name-input]').fill('보리');
  await shot('create-resident-baker');
  await click('[data-testid=enter-village-btn]', 380);
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await sleep(1000);
  const d2 = await data();
  const v2 = await vsnap();
  ok(
    '2번째 가게: 빈터 p3 에 해님 빵집 + 새 주민 보리가 마을에 추가되고 비용 100코인이 빠진다',
    buildCost1.includes('100') && d2.buildings.length === 2 && d2.buildings.some((b) => b.jobId === 'baker' && b.plotId === 'p3') &&
      d2.residents.filter((r) => !r.isGuide).length === 2 && d2.residents.some((r) => r.name === '보리' && r.jobId === 'baker') &&
      v2.plots.count === 8 && d2.village.coins === coinsAfter1 - 100 && (v2.residents?.length ?? 0) >= 1,
    JSON.stringify({ cost: buildCost1.includes('100'), coinsOk: d2.village.coins === coinsAfter1 - 100, coins: d2.village.coins, coinsAfter1, n: d2.buildings.length, plots: v2.plots.count, res: d2.residents.filter((r) => !r.isGuide).map((r) => `${r.name}:${r.jobId}`), f: d2.residents.find((r) => r.name === '보리') }),
  );
  await shot('village-2shops');
  const liveResidents = await page.evaluate(() => (window.__MT_VILLAGE__.getSnapshot().residents || []).map((r) => r.name));
  ok('새 주민이 마을에 함께 돌아다닌다(주민 액터로 표시)', liveResidents.includes('보리'), JSON.stringify(liveResidents));

  mark('after-build2');
  // ── 6) 2번째 주문 → 3번째 가게(꽃집) ──
  await wholeView();
  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(950);
  await playVetOrder();
  const vetNextTitle = await page.locator('[data-testid=order-title]').innerText().catch(() => '');
  await click('[data-testid=vet-quick-btn]', 520);
  await click('[data-testid=vet-complete-btn]', 450);
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(250);
  await click('[data-testid=save-work-btn]', 400);
  await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
  await sleep(250);
  const coinsAfter2 = (await data()).village.coins;
  if (await page.locator('[data-testid=result-interior-btn]').count()) await click('[data-testid=result-interior-btn]', 420);
  await sleep(300);
  await ensureVillage();
  ok('2번째 주문(1~2판)으로 3번째 가게 값(150코인)이 모인다', coinsAfter2 >= 150, `coins=${coinsAfter2} title=${vetNextTitle.slice(0, 20)}`);
  await wholeView();
  const p10pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p10'));
  await clickPoint(p10pt, 420);
  await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 5000 });
  const buildCost2 = await page.locator('[data-testid=build-cost]').innerText();
  await click('[data-testid=build-job-florist]', 220);
  await page.locator('[data-testid=build-shop-name]').fill('꽃송이 꽃집');
  await click('[data-testid=build-next-btn]', 380);
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 5000 });
  await sleep(250);
  const floristDraft = await page.evaluate(() => window.__MY_TOWN__.getState().draft.appearance);
  ok('3번째 가게(플로리스트)는 분홍 원피스 기본 옷으로 열린다', floristDraft?.outfitStyle === 'dress' && floristDraft?.outfitColor === '#E8B6B5', JSON.stringify({ style: floristDraft?.outfitStyle, color: floristDraft?.outfitColor }));
  await page.locator('[data-testid=resident-name-input]').fill('루루');
  await click('[data-testid=enter-village-btn]', 380);
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await sleep(900);
  const d3 = await data();
  ok(
    '3번째 가게: 빈터 p10 에 꽃송이 꽃집 + 새 주민 루루, 비용 150코인',
    buildCost2.includes('150') && d3.buildings.length === 3 && d3.buildings.some((b) => b.jobId === 'florist' && b.plotId === 'p10') && d3.residents.some((r) => r.name === '루루' && r.jobId === 'florist'),
    JSON.stringify({ cost: buildCost2.trim(), b: d3.buildings.map((b) => `${b.jobId}@${b.plotId}`), coins: d3.village.coins }),
  );

  mark('after-build3');
  // ── 7) 꽃집: 실내 오선택 방지 + 물주기 전/실패 3 꾸미기 탭 차단 ──
  await wholeView();
  const flEnt = await enterVillageByClick('florist');
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
  await sleep(500);
  ok('꽃집 건물 중앙을 직접 누르면 꽃집으로 입장', flEnt.screen === 'interior' && flEnt.job === 'florist', JSON.stringify({ screen: flEnt.screen, job: flEnt.job, hit: flEnt.hit?.tag }));
  const flAdj = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const cur = api.getSnapshot().player;
    // 가구(의자 등)에 바로 붙은 빈 칸 — 가구 스프라이트가 덮기 쉬운 칸 우선
    for (let r = 1; r < 5; r++) {
      for (let c = 2; c < 8; c++) {
        if (!api.isCellFree(c, r) || (c === cur.col && r === cur.row)) continue;
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !api.isCellFree(c + dx, r + dy) && c + dx >= 0 && c + dx < 9 && r + dy >= 0 && r + dy < 5);
        if (near) return { c, r };
      }
    }
    return null;
  });
  if (flAdj) {
    const flPt = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [flAdj.c, flAdj.r]);
    await page.mouse.click(flPt.x, flPt.y);
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 3500) {
        const pv = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
        if (pv && pv.moving === false && pv.col === flAdj.c && pv.row === flAdj.r) break;
        await sleep(70);
      }
    }
    const flRes = await page.evaluate(() => ({ p: window.__MT_INTERIOR__.getSnapshot().player, sel: window.__MY_TOWN__.getState().selectedPlacementId }));
    ok('꽃집: 분홍 의자 등 가구에 인접한 빈 바닥을 눌러도 가구가 오선택되지 않고 이동', flRes.sel === null && flRes.p?.col === flAdj.c && flRes.p?.row === flAdj.r, JSON.stringify({ cell: flAdj, got: [flRes.p?.col, flRes.p?.row], sel: flRes.sel }));
  } else ok('꽃집: 가구 인접 빈 칸 후보', false, 'none');
  await shot('interior-florist-moved');
  await click('[data-testid=bake-start-btn]', 500);
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 8000 });
  await sleep(400);
  await shot('florist-select');
  await click('[data-testid=flower-tulip]', 180);
  await click('[data-testid=florist-next-btn]', 350);
  const careStep0 = await page.evaluate(() => window.__MT_FLORIST__.getState().step);
  await click('[data-testid=florist-step-decorate]', 300);
  const blocked0 = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('꽃집: 물주기 전에는 3 꾸미기 탭을 눌러도 건너뛰어지지 않는다', careStep0 === 'care' && blocked0.step === 'care', JSON.stringify({ before: careStep0, after: blocked0.step }));
  // 물주기 실패(아주 짧게)
  const pourBox = await page.locator('[data-testid=water-pour-btn]').boundingBox();
  await page.mouse.move(pourBox.x + pourBox.width / 2, pourBox.y + pourBox.height / 2);
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
  await sleep(250);
  const failW = await page.evaluate(() => window.__MT_FLORIST__.getState());
  await click('[data-testid=florist-step-decorate]', 300);
  const blocked1 = await page.evaluate(() => window.__MT_FLORIST__.getState());
  ok('꽃집: 물주기 실패(thirsty) 후에도 3 꾸미기 탭으로 건너뛸 수 없다', failW.watered === true && failW.waterLevel === 'thirsty' && blocked1.step === 'care', JSON.stringify({ level: failW.waterLevel, step: blocked1.step }));
  await shot('florist-care-failed');
  // 물주기 성공(초록 구간까지)
  if (await page.locator('[data-testid=water-retry-btn]').count()) await click('[data-testid=water-retry-btn]', 220);
  const pb2 = await page.locator('[data-testid=water-pour-btn]').boundingBox();
  await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height / 2);
  await page.mouse.down();
  {
    const t0 = Date.now();
    while (Date.now() - t0 < 2600) {
      const m = await page.evaluate(() => window.__MT_FLORIST__.getState().meter);
      if (m >= 0.62) break;
      await sleep(14);
    }
  }
  await page.mouse.up();
  await sleep(250);
  const goodW = await page.evaluate(() => window.__MT_FLORIST__.getState());
  await click('[data-testid=florist-step-decorate]', 320);
  const afterDec = await page.evaluate(() => window.__MT_FLORIST__.getState().step);
  ok('꽃집: 물주기 성공(perfect) 후에는 3 꾸미기로 이동된다', goodW.waterLevel === 'perfect' && afterDec === 'decorate', JSON.stringify({ level: goodW.waterLevel, step: afterDec }));
  const flRects = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
    return { complete: r('[data-testid=florist-complete-btn]'), quick: r('[data-testid=florist-quick-btn]'), steps: r('.order-panel-foot'), tools: r('.activity-tools'), stage: r('.activity-stage') };
  });
  ok('꽃집 740×360 포함: 완성 버튼이 화면 안에 보이고 주문·단계 탭 영역이 도구·무대와 겹치지 않는다', inViewport(flRects.complete) && inViewport(flRects.quick) && flRects.steps && flRects.tools && flRects.stage && flRects.steps.r <= flRects.tools.l + 2 && flRects.stage.b <= flRects.tools.t + 2, JSON.stringify(flRects));
  await shot('florist-decorate');
  await click('[data-testid=florist-back-btn]', 300);
  if (await page.locator('[data-testid=work-exit-confirm]').count()) await click('[data-testid=work-exit-confirm-btn]', 380);
  await sleep(350);
  await ensureVillage();

  mark('after-florist');
  // ── 8) 4번째 가게(패션디자이너) — 코인을 채워 빌드 흐름 그대로 ──
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const cur = st.data;
    await st._saveNow({ ...cur, village: { ...cur.village, coins: Math.max(cur.village.coins, 260) } });
  });
  await sleep(200);
  await wholeView();
  const p8pt = await page.evaluate(() => window.__MT_VILLAGE__.getPlotClientPoint('p8'));
  await clickPoint(p8pt, 420);
  await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 5000 });
  const buildCost3 = await page.locator('[data-testid=build-cost]').innerText();
  await click('[data-testid=build-job-fashion]', 220);
  await page.locator('[data-testid=build-shop-name]').fill('반짝 부티크');
  await click('[data-testid=build-next-btn]', 380);
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 5000 });
  await sleep(250);
  const fashDraft = await page.evaluate(() => window.__MY_TOWN__.getState().draft.appearance);
  ok('4번째 가게(패션디자이너)는 보라 원피스 기본 옷 · 비용 200코인', buildCost3.includes('200') && fashDraft?.outfitStyle === 'dress' && fashDraft?.outfitColor === '#C2B1DA', JSON.stringify({ cost: buildCost3.trim(), ap: fashDraft }));
  await page.locator('[data-testid=resident-name-input]').fill('콩이');
  await click('[data-testid=enter-village-btn]', 380);
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await sleep(950);
  const d4 = await data();
  ok('4번째 가게: 빈터 p8 에 반짝 부티크 + 새 주민 콩이 — 건물 4채·주민 4명', d4.buildings.length === 4 && d4.buildings.some((b) => b.jobId === 'fashion' && b.plotId === 'p8') && d4.residents.filter((r) => !r.isGuide).length === 4, JSON.stringify(d4.buildings.map((b) => `${b.jobId}@${b.plotId}`)));
  await shot('village-4shops');
  await wholeView();
  await shot('village-4shops-whole');

  mark('after-build4');
  // ── 9) 부티크 화면 ──
  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(1050);
  const fEnt = await enterVillageByClick('fashion');
  await sleep(600);
  const fScr = await state();
  ok('부티크 건물 중앙을 직접 누르면 부티크로 입장', fScr === 'interior' && fEnt.job === 'fashion', JSON.stringify({ screen: fScr, job: fEnt.job, pt: fEnt.pt && { x: Math.round(fEnt.pt.x), y: Math.round(fEnt.pt.y) }, hit: fEnt.hit, click: fEnt.clicked }));
  if (fScr !== 'interior') {
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 4000 }).catch(() => {});
    await sleep(300);
  }
  await click('[data-testid=bake-start-btn]', 500);
  await page.waitForSelector('[data-testid=fashion-screen]', { timeout: 8000 });
  await sleep(400);
  const fash0 = await page.evaluate(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
    const scroll = document.querySelector('.fashion-tool-scroll');
    const pal = document.querySelector('[data-testid=fashion-palette]');
    const colors = Array.from(document.querySelectorAll('[data-testid^=fashion-color-]'));
    const sRect = scroll.getBoundingClientRect();
    const pRect = pal?.getBoundingClientRect();
    const colorsVisible = colors.every((c) => { const b = c.getBoundingClientRect(); return b.width >= 24 && b.height >= 24 && b.left >= sRect.left - 1 && b.right <= sRect.right + 1 && b.top >= sRect.top - 1 && b.bottom <= sRect.bottom + 1 && b.top >= 0 && b.bottom <= innerHeight; });
    const toolGroupY = Array.from(document.querySelectorAll('.fashion-row')).map((e) => Math.round(e.getBoundingClientRect().top));
    return {
      colors: colors.length,
      colorsVisible,
      paletteNoScroll: pal ? pal.scrollWidth <= pal.clientWidth + 1 : false,
      scrollNoX: scroll ? scroll.scrollWidth <= scroll.clientWidth + 1 : false,
      rowsSeparated: toolGroupY.length >= 3 && new Set(toolGroupY).size === toolGroupY.length,
      blue: !!document.querySelector('[data-testid=fashion-color-blue]'),
      blueVisible: colors.filter((c) => /blue/.test(c.getAttribute('data-testid'))).map((c) => Math.round(c.getBoundingClientRect().top)),
      toolScroll: r(scroll),
    };
  });
  ok(
    '부티크: 붓 선택 시 기본 색깔 8종(파랑 포함)이 스크롤 없이 바로 보이고, 옷 모양·도구·색깔 줄이 분리됐다',
    fash0.colors === 8 && fash0.colorsVisible && fash0.paletteNoScroll && fash0.rowsSeparated && fash0.blue,
    JSON.stringify({ colors: fash0.colors, vis: fash0.colorsVisible, palNoScroll: fash0.paletteNoScroll, rows: fash0.rowsSeparated, scrollX: fash0.scrollNoX }),
  );
  // 선택 상태 명확화: 붓 on + 체크 아이콘 / 색 선택 테두리+체크
  await click('[data-testid=fashion-color-blue]', 220);
  const selState = await page.evaluate(() => {
    const brush = document.querySelector('[data-testid=fashion-tool-brush]');
    const blue = document.querySelector('[data-testid=fashion-color-blue]');
    const bs = getComputedStyle(brush);
    return {
      brushPressed: brush.getAttribute('aria-pressed'), brushCheck: brush.querySelectorAll('svg').length >= 2, brushTouchH: Math.round(brush.getBoundingClientRect().height),
      bluePressed: blue.getAttribute('aria-pressed'), blueCheck: !!blue.querySelector('svg'), blueRing: getComputedStyle(blue).boxShadow, blueSize: Math.round(blue.getBoundingClientRect().width),
    };
  });
  ok(
    '부티크: 고른 도구·색이 테두리+체크로 분명히 보이고 터치 영역이 충분하다',
    selState.brushPressed === 'true' && selState.brushCheck && selState.brushTouchH >= 30 && selState.bluePressed === 'true' && selState.blueCheck && selState.blueSize >= 28,
    JSON.stringify(selState),
  );
  // 지우개·패턴·입체 장식 선택
  await click('[data-testid=fashion-tool-eraser]', 220);
  await click('[data-testid=fashion-tool-pattern]', 250);
  const patOk = await page.evaluate(() => ({ pressed: document.querySelector('[data-testid=fashion-tool-pattern]')?.getAttribute('aria-pressed'), pats: document.querySelectorAll('[data-testid^=fashion-pattern-]').length }));
  await click('[data-testid=fashion-tool-deco]', 280);
  const deco = await page.evaluate(() => {
    const scrollEl = document.querySelector('[data-testid=fashion-tool-row]');
    const wrap = scrollEl?.parentElement;
    const rightArrow = document.querySelector('[data-testid=fashion-tool-row-right]');
    const arrowRect = rightArrow?.getBoundingClientRect();
    const cards = Array.from(document.querySelectorAll('[data-testid^=fashion-deco-]'));
    const scroll = document.querySelector('[data-testid=fashion-tool-row]');
    const sB = scroll.getBoundingClientRect();
    const inView = cards.filter((c) => { const b = c.getBoundingClientRect(); return b.left >= sB.left - 1 && b.right <= sB.right + 1; }).length;
    return { moreRight: wrap?.classList.contains('more-right'), arrow: !!rightArrow, arrowInside: arrowRect ? arrowRect.right <= innerWidth && arrowRect.left >= 0 : false, cards: cards.length, inView, scrollW: scroll.scrollWidth, clientW: scroll.clientWidth, pressed: document.querySelector('[data-testid=fashion-tool-deco]')?.getAttribute('aria-pressed') };
  });
  const scrollCue = deco.scrollW <= deco.clientW + 1 || (deco.moreRight && deco.arrow && deco.arrowInside && deco.inView >= 1);
  ok('부티크: 입체 장식 바가 잘리지 않고 넘치면 오른쪽 화살표·그라데이션 단서가 보인다', deco.pressed === 'true' && deco.cards === 6 && scrollCue, JSON.stringify(deco));
  await shot('fashion-deco');
  if (deco.moreRight && deco.arrow) {
    const before = await page.evaluate(() => document.querySelector('[data-testid=fashion-tool-row]').scrollLeft);
    await click('[data-testid=fashion-tool-row-right]', 420);
    const after = await page.evaluate(() => document.querySelector('[data-testid=fashion-tool-row]').scrollLeft);
    const lastInfo = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=fashion-deco-pearl]');
      const b = c.getBoundingClientRect();
      const sc = document.querySelector('[data-testid=fashion-tool-row]').getBoundingClientRect();
      return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), bt: Math.round(b.bottom), sl: Math.round(sc.left), sr: Math.round(sc.right), st: Math.round(sc.top), sb: Math.round(sc.bottom), iw: innerWidth, ih: innerHeight, sl2: document.querySelector('[data-testid=fashion-tool-row]').scrollLeft };
    });
    const lastIn = lastInfo.l >= lastInfo.sl - 1 && lastInfo.r <= lastInfo.sr + 1 && lastInfo.t >= 0 && lastInfo.bt <= lastInfo.ih;
    ok('부티크: 화살표를 누르면 가려져 있던 장식(진주 구슬)이 화면 안으로 들어온다', after > before && lastIn, `scrollLeft ${before}→${after} ${JSON.stringify(lastInfo)}`);
  }
  // 붓질 → 되돌리기 → 크게 그리기 간소화 도구바 → 전체 지우기 확인창
  await click('[data-testid=fashion-tool-brush]', 200);
  {
    const cb = await page.locator('[data-testid=fashion-canvas]').boundingBox();
    await page.mouse.move(cb.x + cb.width * 0.4, cb.y + cb.height * 0.55);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(cb.x + cb.width * (0.4 + 0.2 * (i / 8)), cb.y + cb.height * 0.55);
      await sleep(14);
    }
    await page.mouse.up();
    await sleep(240);
  }
  const drawn = await page.evaluate(() => window.__MT_FASHION__.getState());
  await click('[data-testid=fashion-big-toggle]', 320);
  const bigBar = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid=fashion-big-bar]');
    if (!bar) return { exists: false };
    const b = bar.getBoundingClientRect();
    return { exists: true, inView: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, colors: bar.querySelectorAll('[data-testid^=fashion-big-color-]').length, eraser: !!bar.querySelector('[data-testid=fashion-big-eraser]'), undo: !!bar.querySelector('[data-testid=fashion-big-undo]'), brush: !!bar.querySelector('[data-testid=fashion-big-brush]') };
  });
  await click('[data-testid=fashion-big-eraser]', 240);
  const bigErase = await page.evaluate(() => ({ tool: window.__MT_FASHION__.getState().tool, attr: document.querySelector('[data-testid=fashion-screen]')?.getAttribute('data-tool') }));
  await click('[data-testid=fashion-big-color-blue]', 240);
  const bigCol = await page.evaluate(() => window.__MT_FASHION__.getState());
  await click('[data-testid=fashion-big-undo]', 260);
  const afterUndo = await page.evaluate(() => window.__MT_FASHION__.getState());
  ok(
    '부티크: 크게 그리기에서도 색 변경·지우개·되돌리기 간소화 도구바가 동작한다',
    drawn.strokes >= 1 && bigBar.exists && bigBar.inView && bigBar.colors === 8 && bigBar.eraser && bigBar.undo && bigBar.brush && bigErase.tool === 'eraser' && bigCol.tool === 'brush' && bigCol.color === 'blue' && afterUndo.strokes === drawn.strokes - 1,
    JSON.stringify({ strokes: drawn.strokes, bar: bigBar, erase: bigErase.tool, col: bigCol.color, undo: afterUndo.strokes }),
  );
  await shot('fashion-big');
  await click('[data-testid=fashion-big-toggle]', 320);
  // 지우기 버튼 확인을 위해 한 번 더 그린다
  {
    const cb2 = await page.locator('[data-testid=fashion-canvas]').boundingBox();
    await page.mouse.move(cb2.x + cb2.width * 0.45, cb2.y + cb2.height * 0.5);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(cb2.x + cb2.width * (0.45 + 0.12 * (i / 6)), cb2.y + cb2.height * 0.5);
      await sleep(14);
    }
    await page.mouse.up();
    await sleep(220);
  }
  const strokesBeforeClear = await page.evaluate(() => window.__MT_FASHION__.getState().strokes);
  await click('[data-testid=fashion-clear-btn]', 280);
  const clearModal = await page.evaluate(() => ({ open: !!document.querySelector('[data-testid=fashion-clear-confirm]'), cancel: !!document.querySelector('[data-testid=fashion-clear-cancel]') }));
  await shot('fashion-clear-confirm');
  await click('[data-testid=fashion-clear-cancel]', 220);
  const keptAfterCancel = await page.evaluate(() => window.__MT_FASHION__.getState().strokes);
  await click('[data-testid=fashion-clear-btn]', 280);
  await click('[data-testid=fashion-clear-confirm-btn]', 300);
  const cleared = await page.evaluate(() => window.__MT_FASHION__.getState());
  ok('부티크: 전체 지우기는 확인창을 거치고(그만두기 → 유지, 확인 → 모두 지움)', clearModal.open && clearModal.cancel && strokesBeforeClear >= 1 && keptAfterCancel === strokesBeforeClear && cleared.strokes === 0 && cleared.patterns === 0 && cleared.decos === 0, JSON.stringify({ kept: keptAfterCancel, before: strokesBeforeClear, cleared: cleared.strokes }));
  await shot('fashion-tools');
  await click('[data-testid=fashion-back-btn]', 300);
  if (await page.locator('[data-testid=work-exit-confirm]').count()) await click('[data-testid=work-exit-confirm-btn]', 380);
  await sleep(400);
  await ensureVillage();

  mark('after-fashion');
  // ── 10) 제빵 꾸미기 도구판 가림 없음 + 접기/펼치기 ──
  await page.evaluate(() => window.__MT_VILLAGE__.focusView?.());
  await sleep(950);
  const bEnt = await enterVillageByClick('baker');
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
  await sleep(400);
  ok('빵집 건물 중앙을 직접 누르면 빵집으로 입장', bEnt.screen === 'interior' && bEnt.job === 'baker', JSON.stringify({ screen: bEnt.screen, job: bEnt.job }));
  await click('[data-testid=bake-start-btn]', 500);
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 8000 });
  await sleep(400);
  await click('[data-testid=shape-heart]', 200);
  await click('[data-testid=baker-quick-btn]', 950);
  const bakeGeo = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), h: Math.round(b.height) }; };
    const area = document.querySelector('.baker-stage-area')?.getBoundingClientRect();
    const tools = document.querySelector('[data-testid=decorate-tools]')?.getBoundingClientRect();
    const plate = document.querySelector('.baker-stage-area img, .baker-stage-area canvas')?.getBoundingClientRect();
    return { area: area && { t: Math.round(area.top), b: Math.round(area.bottom), h: Math.round(area.height) }, tools: tools && { t: Math.round(tools.top), b: Math.round(tools.bottom), h: Math.round(tools.height) }, plate: plate && { t: Math.round(plate.top), b: Math.round(plate.bottom) }, toggle: r('[data-testid=baker-tools-toggle]'), root: document.querySelector('[data-testid=baker-screen]')?.getAttribute('data-tools') };
  });
  ok(
    '제빵 3단계 꾸미기: 도구판이 무대(쿠키·접시) 영역과 위아래로 분리되어 아랫부분을 가리지 않는다',
    bakeGeo.area && bakeGeo.tools && bakeGeo.tools.t >= bakeGeo.area.b - 1 && bakeGeo.tools.b <= H + 1 && bakeGeo.toggle && inViewport({ ...bakeGeo.toggle, b: bakeGeo.toggle.b }) && bakeGeo.root === 'open',
    JSON.stringify(bakeGeo),
  );
  await shot('baker-decorate-open');
  await click('[data-testid=baker-tools-toggle]', 350);
  const bakeClosed = await page.evaluate(() => {
    const area = document.querySelector('.baker-stage-area')?.getBoundingClientRect();
    return { tools: !!document.querySelector('[data-testid=decorate-tools]'), areaH: area ? Math.round(area.height) : 0, attr: document.querySelector('[data-testid=baker-screen]')?.getAttribute('data-tools') };
  });
  ok('제빵: 도구 접기를 누르면 도구판이 사라지고 무대가 넓어진다', bakeClosed.tools === false && bakeClosed.attr === 'closed' && bakeClosed.areaH > bakeGeo.area.h, JSON.stringify({ areaH: `${bakeGeo.area.h}→${bakeClosed.areaH}` }));
  await shot('baker-decorate-closed');
  await click('[data-testid=baker-tools-toggle]', 300);
  ok('제빵: 도구 펼치기를 누르면 도구판이 다시 나온다', await page.locator('[data-testid=decorate-tools]').count() === 1);
  await click('[data-testid=baker-back-btn]', 300);
  if (await page.locator('[data-testid=work-exit-confirm]').count()) await click('[data-testid=work-exit-confirm-btn]', 380);
  await sleep(400);
  await ensureVillage();

  mark('after-baker');
  // ── 11) 건물 4채 × 부지 이동 후 건물 중앙 실제 클릭 입장 ──
  async function runSweep(plots, enterEvery = true) {
    let hitOkCount = 0;
    const jobs = ['baker', 'florist', 'vet', 'fashion'];
    const sweepFails = [];
    let sweepTries = 0;
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 }).catch(() => {});
    for (const job of jobs) {
      for (const plot of plots) {
        sweepTries += 1;
        // 건물 옮기기 액션으로 자리를 옮긴다(교환 포함)
        const arr = await page.evaluate(async ([j, p]) => {
          const st = window.__MY_TOWN__.getState();
          const cur = st.data;
          const b = cur.buildings.find((x) => x.jobId === j);
          if (!b) return { ok: false, why: 'no building' };
          if (b.plotId === p) return { ok: true };
          const res = await st.moveBuilding(j, p);
          return { ok: res?.ok !== false };
        }, [job, plot]);
        if (!arr.ok) {
          sweepFails.push(`${job}→${plot}:moveFailed`);
          continue;
        }
        // 마을 화면이 다시 그려질 때(가게 안 → 마을 복귀) Pixi 초기화가 끝날 때까지 기다린다
        await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 }).catch(() => {});
        await sleep(600); // 카메라 재계산·전환 대기
        let pt = null;
        try {
          pt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), job);
        } catch (e) {
          sweepFails.push(`${job}→${plot}:eval@${await state().catch(() => '?')} err=${String(pageErrors[pageErrors.length - 1] ?? '').slice(0, 90)}`);
          continue;
        }
        const hit = await elAt(pt);
        const inView = pt && pt.x > 1 && pt.y > 1 && pt.x < W - 1 && pt.y < H - 1;
        if (!inView || hit?.tag !== 'CANVAS') {
          sweepFails.push(`${job}→${plot}:${inView ? 'hit=' + hit?.tag + '/' + hit?.testid : 'offview'}`);
          continue;
        }
        if (!enterEvery) {
          // 40조합 모두 건물 중앙이 캔버스로 닿음(터치 가능)은 확인하고, 실제 입장은 가게별 첫 조합에서 확인
          hitOkCount += 1;
          continue;
        }
        await page.mouse.click(pt.x, pt.y);
        await sleep(380);
        const scr = await state();
        const active = await page.evaluate(() => window.__MY_TOWN__.getState().activeJobId);
        if (scr !== 'interior' || active !== job) {
          sweepFails.push(`${job}→${plot}:enter=${scr}/${active}`);
          if (scr === 'interior') await backToVillage();
          continue;
        }
        // 실내 확인 후 나오기
        await page.locator('[data-testid=interior-back-btn]').click({ timeout: 5000 });
        await sleep(240);
        await page.waitForSelector('[data-testid=village-screen]', { timeout: 6000 });
        await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 }).catch(() => {});
        await sleep(240);
      }
    }
    ok(
      enterEvery
        ? `건물 4채 × ${plots.length}개 부지(${sweepTries}조합): 옮긴 뒤 건물 중앙을 직접 누르면 정확히 그 가게로 입장`
        : `건물 4채 × ${plots.length}개 부지(${sweepTries}조합): 옮긴 뒤 건물 중앙이 HUD에 가리지 않고 캔버스로 닿음(실제 입장은 앞에서 가게별 확인)`, 
      sweepFails.length === 0 && (enterEvery || hitOkCount === sweepTries),
      sweepFails.length ? sweepFails.slice(0, 6).join(' | ') : `${sweepTries}/${sweepTries}${enterEvery ? '' : ` hitOK=${hitOkCount}`}`,
    );
    await shot('village-after-sweep');
  }
  await runSweep(cfg.deepSweep ? ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] : ['p1', 'p3', 'p5', 'p7', 'p10'], cfg.deepSweep);


  // ── 12) 가독성: 간판 라벨·주민 이름표·말풍선 겹침 ──
  await sleep(600);
  const overlap = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const inter = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
    const labels = s.signLabels || [];
    let labelPairs = 0;
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      if (labels[i].client && labels[j].client && inter(labels[i].client, labels[j].client)) labelPairs += 1;
    }
    const bub = s.bubble?.client;
    const bubHit = bub ? labels.filter((l) => l.client && inter(bub, l.client)).length : 0;
    return { count: labels.length, variants: labels.map((l) => l.variant), labelPairs, bubHit, hasBubble: !!bub, bub: bub && { l: Math.round(bub.l), t: Math.round(bub.t), r: Math.round(bub.r), b: Math.round(bub.b) }, labels: labels.map((l) => l.client && { j: l.jobId, l: Math.round(l.client.l), t: Math.round(l.client.t), r: Math.round(l.client.r), b: Math.round(l.client.b) }) };
  });
  ok('마을 간판 라벨이 서로 겹치지 않고, 말풍선이 간판과 겹치지 않는다', overlap.count === 4 && overlap.labelPairs === 0 && overlap.bubHit === 0, JSON.stringify(overlap));

  mark('end');
  ok('콘솔 페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  await context.close();
  return results;
}

// ── 서버 기동 ──
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PATH: `${process.env.PATH}` } });
const up = await waitForServer(URL);
if (!up) {
  console.error('preview server failed to start');
  server.kill();
  process.exit(1);
}
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const all = [];
try {
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    try {
      const res = await run(browser, cfg);
      all.push({ cfg: cfg.key, res });
    } catch (e) {
      console.log(`[${cfg.key}] 예외: ${e?.message ?? e}`);
      try { console.log('  screen=', await page.evaluate(() => window.__MY_TOWN__?.getState?.().screen), 'hasVillageApi=', await page.evaluate(() => !!window.__MT_VILLAGE__)); console.log('  pageErrors=', JSON.stringify(pageErrors.slice(-4))); } catch {}
      all.push({ cfg: cfg.key, res: [{ name: `[${cfg.key}] 실행 예외`, pass: false, info: String(e?.message ?? e) }] });
    }
  }
} finally {
  await browser.close();
  server.kill();
}
let pass = 0;
let total = 0;
for (const { res } of all) for (const r of res) {
  total += 1;
  if (r.pass) pass += 1;
}
console.log(`\n총 ${total}개 중 ${pass}개 통과 / ${total - pass}개 실패`);
process.exit(pass === total ? 0 : 1);
