/**
 * 탁자 위 소품 올려놓기(tabletop) 검증 + 시안 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 1280×800 (데스크탑), 844×390 (모바일 가로), 667×320 (모바일 소형)
 *  - 저장: screenshots/tabletop/<viewport>/*.png · summary-tabletop.json
 *  - 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *          node scripts/tabletop_shots.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'tabletop');
const PORT = Number(process.env.PORT ?? 4397);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, mobile: true },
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
fs.mkdirSync(OUT, { recursive: true });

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
  const shot = async (name) => {
    // 작은 화면에서 이벤트 배너가 다시 떠 화면을 가리면 '나중에'로 접고 찍는다 — 한 번 찍어 레이어를 갱신한 뒤
    // 잠시 기다렸다가 다시 찍는다(헤드리스 스위프트셰이더에서 닫힌 배너 레이어가 한 번 남는 경우가 있다)
    const file = path.join(dir, `${name}.png`);
    for (let i = 0; i < 2; i++) {
      const later = page.locator('[data-testid=interior-event-later-btn]');
      if (await later.isVisible().catch(() => false)) {
        await later.click({ timeout: 2000 }).catch(() => {});
        await sleep(220);
      } else break;
    }
    await page.screenshot({ path: file }).catch(() => {});
    await page.evaluate(() => void document.body.getBoundingClientRect()).catch(() => {});
    await sleep(520);
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };
  /** 손가락 탭(모바일) 또는 마우스 클릭(데스크탑) */
  const tapAt = async (x, y) => {
    if (cfg.mobile) {
      await page.touchscreen.tap(x, y);
    } else {
      await page.mouse.click(x, y);
    }
    await sleep(120);
  };
  const tapSel = async (sel) => {
    const loc = page.locator(sel).first();
    if (cfg.mobile) {
      await loc.tap();
    } else {
      await loc.click();
    }
    await sleep(100);
  };
  const drag = async (from, to, steps = 8) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
      await sleep(16);
    }
    await page.mouse.up();
    await sleep(160);
  };
  const interior = (fn, arg) => page.evaluate(fn, arg);
  /** 실내에 들어온 뒤 — 작은 화면에서 탁자·상판을 가리는 이벤트 배너·첫 방문 안내·토스트를 정리한다(검증 대상 아님) */
  const prepareStage = async () => {
    // 토스트가 먼저 사라지길 기다린다(토스트가 상단 배너 버튼을 가릴 수 있다)
    await page.waitForFunction(() => !document.querySelector('[data-testid=toast]'), null, { timeout: 9000 }).catch(() => {});
    await sleep(250);
    for (let i = 0; i < 4; i++) {
      const later = page.locator('[data-testid=interior-event-later-btn]');
      const vis = await later.isVisible().catch(() => false);
      if (!vis) {
        await sleep(300);
        if (!(await page.locator('[data-testid=interior-event-later-btn]').isVisible().catch(() => false))) break;
        continue;
      }
      await later.click({ timeout: 3000 }).catch(() => {});
      await sleep(320);
    }
    const hintClose = page.locator('[data-testid=interior-hint] .hint-close');
    if (await hintClose.isVisible().catch(() => false)) await hintClose.click().catch(() => {});
    await sleep(220);
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState().data);
  const snapshot = () => page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());

  try {
    // ── 1) 마을 만들기 + 가게 3개(빵집·꽃집·동물병원) ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('탁자 위 마을');
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(600);
    for (let i = 0; i < 3; i++) if (await page.isVisible('[data-testid=growth-celebration-ok]').catch(() => false)) { await page.click('[data-testid=growth-celebration-ok]'); await sleep(180); }

    curStage = 'setup-shops';
    await page.evaluate(async () => {
      const g = window.__MY_TOWN__.getState();
      await g._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
    });
    await page.evaluate(async () => {
      const st = () => window.__MY_TOWN__.getState();
      for (const [pid, job, name] of [['p1', 'baker', '달콤 베이커리'], ['p2', 'florist', '꽃송이 꽃집'], ['p3', 'vet', '몽글 동물병원']]) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        st().openBuildShop(pid);
        st().beginBuildShop(job, name);
        await st().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 160));
      }
      for (let i = 0; i < 6; i++) {
        const b = document.querySelector('[data-testid=growth-celebration-ok]');
        if (b) {
          b.click();
          await new Promise((r) => setTimeout(r, 160));
        } else break;
      }
      // 상점 소품 3종 미리 열어 둔다
      for (const id of ['cake_model', 'star_lamp', 'teddy']) {
        if (!window.__MY_TOWN__.getData().itemUnlocks.some((u) => u.itemId === id)) await st().unlockItem(id);
      }
    });
    await sleep(500);

    // ── 2) 빵집 실내 — 상판 있는 가구 3곳(반죽대·카운터·동그란 테이블) ──
    curStage = 'baker-interior';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
    await sleep(900);
    await prepareStage();

    const targets = await interior(() => window.__MT_INTERIOR__.getTabletopTargets());
    ok(
      '빵집 실내: 상판 있는 가구 3곳(반죽대·카운터·동그란 테이블)과 소품 자리가 잡힌다',
      targets.length === 3 && targets.some((t) => t.itemId === 'table_round' && t.slots.length === 3) && targets.some((t) => t.itemId === 'counter' && t.slots.length === 2) && targets.some((t) => t.itemId === 'dough_table' && t.slots.length === 2),
      targets.map((t) => `${t.itemId}:${t.slots.length}칸`).join(', '),
    );
    const hostId = (itemId) => targets.find((t) => t.itemId === itemId).placementId;
    const roundId = hostId('table_round');
    const counterId = hostId('counter');
    const doughId = hostId('dough_table');
    await shot('01-baker-tables-empty');

    /** 도크에서 소품을 골라(누르기) → 상판 자리를 누르기 */
    const placeOnSlot = async (tab, itemId, hostPlacementId, slot) => {
      await tapSel(`[data-testid=dock-tab-${tab}]`);
      await sleep(90);
      await tapSel(`[data-testid=dock-item-${itemId}]`);
      await sleep(120);
      const p = await page.evaluate((a) => window.__MT_INTERIOR__.hostSlotToClient(a.h, a.s), { h: hostPlacementId, s: slot });
      await tapAt(p.x, p.y);
      await sleep(260);
      const d = await state();
      return d.placements.find((pl) => pl.itemId === itemId && pl.surfaceId === 'table' && pl.hostPlacementId === hostPlacementId && pl.tabletopSlot === slot) ?? null;
    };

    curStage = 'place-baker';
    // 동그란 테이블 3자리: 케이크 모형 · 튤립 화분 · 선인장
    const cake = await placeOnSlot('decor', 'cake_model', roundId, 0);
    ok('동그란 테이블 0번 자리: 소품을 고르고 상판을 누르면 탁자 위에 올라간다', !!cake && cake.surfaceId === 'table' && cake.hostPlacementId === roundId && cake.tabletopSlot === 0, cake?.placementId);
    const tulip = await placeOnSlot('plant', 'plant_tulip', roundId, 1);
    const cactus = await placeOnSlot('plant', 'plant_cactus', roundId, 2);
    ok('동그란 테이블에 소품 3개가 각 자리에 나란히 올라간다', !!tulip && !!cactus && tulip.tabletopSlot === 1 && cactus.tabletopSlot === 2, `${tulip?.tabletopSlot},${cactus?.tabletopSlot}`);
    // 카운터 2자리: 스탠드 조명 · 별 조명
    const lamp = await placeOnSlot('decor', 'lamp', counterId, 0);
    const starLamp = await placeOnSlot('decor', 'star_lamp', counterId, 1);
    ok('주문 카운터 위 2자리(스탠드 조명·별 조명)에 올라간다', !!lamp && !!starLamp && lamp.hostPlacementId === counterId && starLamp.hostPlacementId === counterId, `${lamp?.tabletopSlot},${starLamp?.tabletopSlot}`);
    // 반죽대: 곰인형 · 물뿌리개
    const teddy = await placeOnSlot('decor', 'teddy', doughId, 0);
    const can = await placeOnSlot('decor', 'watering_can', doughId, 1);
    ok('반죽대 위 2자리(곰인형·물뿌리개)에 올라간다', !!teddy && !!can, `${teddy?.tabletopSlot},${can?.tabletopSlot}`);
    await sleep(350);
    await shot('02-baker-tabletop-props');

    // ── 3) 이미 찬 탁자를 다시 누르면 다음 빈 자리로 가고, 다 차면 안 놓인다 ──
    curStage = 'full-table';
    const fullSnap = await snapshot();
    ok('그래픽 스냅샷: 탁자 위 소품이 surfaceId=table·host·slot 과 함께 7개', fullSnap.placements.filter((p) => p.surfaceId === 'table').length === 7, String(fullSnap.placements.filter((p) => p.surfaceId === 'table').length));
    // 마지막 한 자리(동그란 테이블)가 다 찼으니, 케이크를 골라 그 탁자를 다시 누르면 거부 안내가 뜨고 개수는 그대로다
    await tapSel('[data-testid=dock-tab-decor]');
    await tapSel('[data-testid=dock-item-cake_model]');
    await sleep(120);
    const roundCenter = await page.evaluate((h) => window.__MT_INTERIOR__.hostSlotToClient(h, 0), roundId);
    await tapAt(roundCenter.x, roundCenter.y);
    await sleep(300);
    const afterFull = await state();
    const ttCount = afterFull.placements.filter((p) => p.surfaceId === 'table').length;
    ok('자리가 다 찬 탁자에 더 놓으려 하면 늘지 않는다 (거부 안내)', ttCount === 7, `count=${ttCount}`);
    await shot('03-full-table-rejected');
    // 놓기 대기 취소
    await page.keyboard.press('Escape').catch(() => {});
    const cancelPending = page.locator('[data-testid=pending-banner] button');
    if (await cancelPending.isVisible().catch(() => false)) await cancelPending.click().catch(() => {});
    await sleep(150);

    // ── 4) 끌어 옮기기: 소품을 다른 탁자 자리로 / 탁자를 옮기면 소품도 따라온다 ──
    curStage = 'drag-move';
    if (!cfg.mobile) {
      // (a) 이미 찬 자리 위에 끌어 놓으면 막힌다: 튤립(동그란 테이블 1번) → 반죽대 1번(물뿌리개 자리)
      const tulipPos = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), tulip.placementId);
      const doughSlot1 = await page.evaluate((a) => window.__MT_INTERIOR__.hostSlotToClient(a.h, a.s), { h: doughId, s: 1 });
      await drag(tulipPos, doughSlot1);
      const blockedMove = await state();
      const tulipStill = blockedMove.placements.find((p) => p.placementId === tulip.placementId);
      ok('끌어서 이미 찬 자리 위에 놓으면 원래 자리에 그대로 남는다', tulipStill?.hostPlacementId === roundId && tulipStill?.tabletopSlot === 1, `${tulipStill?.hostPlacementId}/${tulipStill?.tabletopSlot}`);

      // (b) 반죽대(2x1)를 빈 바닥 칸(4,4)으로 끌어 옮긴다 → 위 소품(곰인형·물뿌리개)이 같은 자리 그대로 따라간다
      const grabDough = await page.evaluate(() => window.__MT_INTERIOR__.playerCellToClient(1, 0));
      const cell44 = await page.evaluate(() => window.__MT_INTERIOR__.playerCellToClient(4, 4));
      await drag(grabDough, cell44, 12);
      await sleep(450);
      const afterTableDrag = await state();
      const movedTable = afterTableDrag.placements.find((p) => p.placementId === doughId);
      const doughKids = afterTableDrag.placements.filter((p) => p.surfaceId === 'table' && p.hostPlacementId === doughId);
      ok(
        '탁자(반죽대)를 빈 칸(4,4)으로 끌어 옮기면 위 소품 2개가 같은 자리 그대로 따라 움직인다',
        movedTable?.x === 4 && movedTable?.y === 4 && doughKids.length === 2 && doughKids.every((k) => k.x === 4 && k.y === 4),
        `table=${movedTable?.x},${movedTable?.y} kids=${doughKids.map((k) => `${k.itemId}:${k.tabletopSlot}@${k.x},${k.y}`).join(' ')}`,
      );
      await shot('04-table-dragged-with-props');

      // (c) 옮긴 탁자 위 물뿌리개만 골라 치운다 → 자리가 비면 튤립을 그 자리로 끌어 옮긴다
      const canPos = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), can.placementId);
      await page.mouse.click(canPos.x, canPos.y);
      await sleep(300);
      const selCan = await page.evaluate(() => window.__MY_TOWN__.getState().selectedPlacementId);
      ok('탁자 위 소품을 누르면 그 소품만 선택된다', selCan === can.placementId, String(selCan));
      await tapSel('[data-testid=remove-placement-btn]');
      await sleep(350);
      const afterCanRemove = await state();
      ok(
        '탁자 위 소품만 치우면 탁자·다른 소품은 그대로다',
        afterCanRemove.placements.some((p) => p.placementId === doughId) &&
          afterCanRemove.placements.some((p) => p.placementId === teddy.placementId) &&
          !afterCanRemove.placements.some((p) => p.placementId === can.placementId),
        `dough=${!!afterCanRemove.placements.find((p) => p.placementId === doughId)} teddy=${!!afterCanRemove.placements.find((p) => p.placementId === teddy.placementId)}`,
      );
      const tulipPos2 = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), tulip.placementId);
      const doughSlot1Free = await page.evaluate((a) => window.__MT_INTERIOR__.hostSlotToClient(a.h, a.s), { h: doughId, s: 1 });
      await drag(tulipPos2, doughSlot1Free, 10);
      await sleep(450);
      const afterTulipMove = await state();
      const tulipMoved = afterTulipMove.placements.find((p) => p.placementId === tulip.placementId);
      ok(
        '소품(튤립)을 다른 탁자(옮긴 반죽대)의 빈 자리로 끌어 옮긴다',
        tulipMoved?.hostPlacementId === doughId && tulipMoved?.tabletopSlot === 1 && tulipMoved?.x === 4 && tulipMoved?.y === 4,
        `${tulipMoved?.hostPlacementId}/${tulipMoved?.tabletopSlot}@${tulipMoved?.x},${tulipMoved?.y}`,
      );
      await sleep(300);
      await shot('05-after-prop-drag');
    }

    // ── 5) 탁자 치우기 → 위 소품도 함께 / 되돌리기로 통째로 복구 ──
    curStage = 'remove-undo';
    const doughKidsBefore = (await state()).placements.filter((p) => p.surfaceId === 'table' && p.hostPlacementId === doughId).length;
    const tablePos2 = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), doughId);
    await tapAt(tablePos2.x, tablePos2.y);
    await sleep(300);
    const selected = await page.evaluate(() => window.__MY_TOWN__.getState().selectedPlacementId);
    ok('탁자(반죽대)를 누르면 선택되고(위에 소품 올리기 안내 칩)', selected === doughId && (await page.isVisible('[data-testid=tabletop-host-chip]').catch(() => false)), String(selected));
    await shot('06-table-selected');
    await tapSel('[data-testid=remove-placement-btn]');
    await sleep(400);
    const afterRemove = await state();
    ok(
      `탁자를 치우면 위 소품 ${doughKidsBefore}개도 함께 치워진다`,
      !afterRemove.placements.some((p) => p.placementId === doughId) && !afterRemove.placements.some((p) => p.surfaceId === 'table' && p.hostPlacementId === doughId),
      `doughKidsBefore=${doughKidsBefore} total tt=${afterRemove.placements.filter((p) => p.surfaceId === 'table').length}`,
    );
    await shot('07-table-removed-with-props');
    await tapSel('[data-testid=undo-btn]');
    await sleep(450);
    const afterUndo = await state();
    ok(
      `되돌리기로 탁자와 위 소품 ${doughKidsBefore}개가 한 번에 되살아난다`,
      afterUndo.placements.some((p) => p.placementId === doughId) && afterUndo.placements.filter((p) => p.surfaceId === 'table' && p.hostPlacementId === doughId).length === doughKidsBefore,
      `kids=${afterUndo.placements.filter((p) => p.surfaceId === 'table' && p.hostPlacementId === doughId).length}`,
    );
    await sleep(250);
    await shot('08-table-restored');

    // ── 6) 확대해서 탁자 위 소품 클로즈업 (데스크탑만 — 모바일은 방 전체가 이미 작은 화면에 다 보인다) ──
    if (!cfg.mobile) {
      // ── 6) 확대해서 탁자 위 소품 클로즈업 ──
      curStage = 'zoom';
      const zoomOn = async (clientPt, times = 4) => {
        for (let i = 0; i < times; i++) {
          await page.evaluate((a) => window.__MT_INTERIOR__.zoomBy(1.22, a.x, a.y), clientPt);
          await sleep(110);
        }
        await page.evaluate(() => window.__MT_INTERIOR__.endVisit());
        await sleep(320);
      };
      const roundPt = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), roundId);
      await zoomOn(roundPt);
      await shot('09-baker-round-table-closeup');
      await page.evaluate(() => window.__MT_INTERIOR__.resetView());
      await sleep(250);
      const doughPt = await page.evaluate((a) => window.__MT_INTERIOR__.hostSlotToClient(a.h, a.s), { h: doughId, s: 0 });
      await zoomOn(doughPt);
      await shot('10-baker-dough-table-closeup');
      await page.evaluate(() => window.__MT_INTERIOR__.resetView());
      await sleep(250);
    }

    // ── 7) 꽃집 긴 나무 테이블 · 동물병원 약품 선반/카운터 ──
    curStage = 'florist';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(400);
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
    await sleep(900);
    await prepareStage();
    const fTargets = await interior(() => window.__MT_INTERIOR__.getTabletopTargets());
    const longTable = fTargets.find((t) => t.itemId === 'table_long');
    ok('꽃집: 긴 나무 테이블 상판에 소품 자리 3곳(가운데 꽃병 자리는 비워 둠)', !!longTable && longTable.slots.length === 3, fTargets.map((t) => `${t.itemId}:${t.slots.length}`).join(','));
    if (longTable) {
      await placeOnSlot('decor', 'cake_model', longTable.placementId, 1);
      await placeOnSlot('plant', 'plant_tulip', longTable.placementId, 0);
      await placeOnSlot('plant', 'plant_cactus', longTable.placementId, 2);
      await sleep(350);
      await shot('11-florist-table-long');
    }

    curStage = 'vet';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(400);
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('vet'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
    await sleep(900);
    await prepareStage();
    const vTargets = await interior(() => window.__MT_INTERIOR__.getTabletopTargets());
    const medShelf = vTargets.find((t) => t.itemId === 'medicine_shelf');
    const vetCounter = vTargets.find((t) => t.itemId === 'counter');
    ok('동물병원: 약품 선반(2칸)·주문 카운터(2칸) 상판 자리가 잡힌다', !!medShelf && medShelf.slots.length === 2 && !!vetCounter && vetCounter.slots.length === 2, vTargets.map((t) => `${t.itemId}:${t.slots.length}`).join(','));
    if (medShelf) {
      await placeOnSlot('decor', 'star_lamp', medShelf.placementId, 0);
      await placeOnSlot('plant', 'plant_cactus', medShelf.placementId, 1);
      await sleep(300);
    }
    if (vetCounter) {
      await placeOnSlot('decor', 'lamp', vetCounter.placementId, 0);
      await placeOnSlot('decor', 'teddy', vetCounter.placementId, 1);
      await sleep(350);
    }
    await shot('12-vet-medicine-shelf-and-counter');

    // ── 8) 하위 호환: 저장 후 새로고침 → 이어하기 → 탁자 위 소품 그대로 ──
    if (!cfg.mobile) {
      curStage = 'persist';
      await sleep(500);
      const before = await state();
      const beforeTT = before.placements.filter((p) => p.surfaceId === 'table').map((p) => `${p.itemId}@${p.hostPlacementId}#${p.tabletopSlot}`).sort();
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
      await sleep(400);
      await page.click('[data-testid=title-start-btn]');
      await page.waitForSelector('[data-testid=slot-select-modal]');
      await sleep(300);
      await page.click('[data-testid=slot-1]');
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
      await sleep(500);
      await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(800);
      const after = await state();
      const afterTT = after.placements.filter((p) => p.surfaceId === 'table').map((p) => `${p.itemId}@${p.hostPlacementId}#${p.tabletopSlot}`).sort();
      ok('저장 → 새로고침 → 이어하기: 탁자 위 소품 연결(hostPlacementId·slot)이 그대로 남는다', JSON.stringify(beforeTT) === JSON.stringify(afterTT) && afterTT.length >= 10, `${afterTT.length}개`);
      await shot('13-baker-after-reload');
    }

    ok('콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    ok('페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    ok('스크립트 예외', false, String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' ') : e));
  }
  await ctx.close();
  summary[cfg.key] = { checks, consoleErrors, pageErrors };
  return checks.every((c) => c.ok);
}

let allOk = true;
for (const cfg of CONFIGS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  const res = await runViewport(cfg);
  allOk = allOk && res;
}
fs.writeFileSync(path.join(OUT, 'summary-tabletop.json'), JSON.stringify(summary, null, 2));
await browser.close();
server.kill();
console.log(`\n${allOk ? 'ALL PASS' : 'SOME FAILED'} — ${path.join(OUT, 'summary-tabletop.json')}`);
process.exit(allOk ? 0 : 1);
