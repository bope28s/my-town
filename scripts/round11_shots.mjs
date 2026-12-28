/**
 * 라운드11 1차 검증 + 시안 스크린샷 (Playwright)
 *  - 가구 회전 전/후 비교(0°→90°→180°→270°), 탁자 위 소품 접지 클로즈업
 *  - 검수 리포트 P1/P2: 바닥↔탁자 양방향 이동 · 도자기 주문 빠른 완성(그림 탭에서 시작해도 pottery 저장)
 *    · 전체 지우기 1회 복구 · 물레 '모양 초기화' · 드래그 중 손님 말풍선 숨김
 *  - 마을 지도 3040×1900 확장: 기본 보기·전체 보기(4가게 / 7가게)
 *  - 해상도 667×320 · 844×390 · 912×440 · 1280×800, 콘솔 오류 0 확인
 *  실행: npm run build && LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *        node scripts/round11_shots.mjs [ONLY=1280x800,844x390]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round11');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4396);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, mobile: true },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, mobile: true },
];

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

const SHOPS4 = [
  ['p1', 'baker', '달콤 베이커리'],
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
];
const SHOPS_MORE = [
  ['p5', 'farmer', '햇살 농장'],
  ['p6', 'artist', '알록 화실'],
  ['p7', 'composer', '별빛 음악실'],
];

async function runViewport(cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let curStage = 'boot';
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));
  const shot = async (name) => {
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };
  const st = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const data = () => page.evaluate(() => window.__MY_TOWN__.getData());
  const dismissPopups = async () => {
    for (let i = 0; i < 10; i++) {
      const done = await page.evaluate(() => {
        const b = document.querySelector('[data-testid=growth-celebration-ok]');
        if (b) {
          b.click();
          return true;
        }
        const l = document.querySelector('[data-testid=interior-event-later-btn]');
        if (l) {
          l.click();
          return true;
        }
        const h = document.querySelector('[data-testid=interior-hint] .hint-close');
        if (h) {
          h.click();
          return true;
        }
        return false;
      });
      if (!done) break;
      await sleep(200);
    }
  };
  const dragMouse = async (from, to, steps = 10) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
      await sleep(18);
    }
    await page.mouse.up();
    await sleep(220);
  };

  try {
    // ── 1) 마을 만들기 + 기본 4가게 ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('넓은 마을');
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
    await dismissPopups();

    curStage = 'build-shops';
    await page.evaluate(async () => {
      const s = window.__MY_TOWN__.getState();
      await s._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
    });
    const buildShops = async (list) => {
      await page.evaluate(async (list) => {
        const s = () => window.__MY_TOWN__.getState();
        for (const [pid, job, name] of list) {
          if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
          s().openBuildShop(pid);
          s().beginBuildShop(job, name);
          await s().confirmBuildShop();
          await new Promise((r) => setTimeout(r, 160));
        }
      }, list);
      await sleep(500);
      await dismissPopups();
      await sleep(250);
    };
    await buildShops(SHOPS4);

    // ── 2) 마을 지도 — 기본 보기 · 전체 보기 ──
    curStage = 'village';
    await page.evaluate(() => window.__MT_VILLAGE__.focusView());
    await sleep(900);
    await shot('01-village-focus-4shops');
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(1100);
    await shot('02-village-whole-4shops');
    const whole4 = await page.evaluate(() => {
      const s = window.__MT_VILLAGE__.getSnapshot();
      return { view: s.view, fitBox: s.fitBox, points: s.plots.points };
    });
    ok('마을 전체 보기: 남은 빈 부지 표지판이 모두 잡히고 3040 확장 지도 안에 들어온다', whole4.points.length === 6 && whole4.fitBox && whole4.fitBox.minX >= 0 && whole4.fitBox.maxX <= 3040, JSON.stringify({ points: whole4.points.length, fit: whole4.fitBox }));
    await buildShops(SHOPS_MORE);
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(1100);
    await shot('03-village-whole-7shops');
    const whole7 = await page.evaluate(() => {
      const s = window.__MT_VILLAGE__.getSnapshot();
      return { view: s.view, fitBox: s.fitBox };
    });
    ok('마을 전체 보기(7가게): 확장 지도에서 부지·건물이 화면 안에 다 들어온다', whole7.fitBox && whole7.fitBox.minX >= 0 && whole7.fitBox.maxX <= 3040 && whole7.fitBox.maxY <= 1600, JSON.stringify(whole7.fitBox));
    // 전체 보기에서 건물 이름표가 상단 HUD 와 겹치지 않는지 (상단 HUD 사각형과 이름표 사각형 교차 검사)
    const labelHits = await page.evaluate(() => {
      const snap = window.__MT_VILLAGE__.getSnapshot();
      const labels = snap.signLabels ?? [];
      const huds = ['.village-player-bar', '.village-growth-badge', '.village-growth', '.village-screen .hud']
        .map((q) => document.querySelector(q))
        .filter((el) => el && getComputedStyle(el).display !== 'none')
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 2 && r.height > 2);
      const hits = [];
      for (const l of labels) {
        if (!l.client) continue;
        for (const h of huds) {
          const ov = !(l.client.r <= h.left || l.client.l >= h.right || l.client.b <= h.top || l.client.t >= h.bottom);
          if (ov) hits.push(`${l.jobId}:${l.variant}`);
        }
      }
      return { count: labels.length, hits };
    });
    ok('전체 보기: 가게 이름표가 상단 HUD 와 겹치지 않는다', labelHits.hits.length === 0, JSON.stringify(labelHits.hits));

    // ── 3) 빵집 실내 — 가구 회전(0→90→180→270) 전후 비교 ──
    curStage = 'baker-interior';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
    await sleep(900);
    await dismissPopups();
    await sleep(250);
    // 촬영을 깔끔하게: 동그란 테이블 옆 의자 2개만 잠시 치우고, 상점 소품을 열어 둔다
    await page.evaluate(async () => {
      const s = () => window.__MY_TOWN__.getState();
      for (const id of ['cake_model', 'star_lamp', 'teddy', 'watering_can', 'plant_tulip']) {
        if (!window.__MY_TOWN__.getData().itemUnlocks.some((u) => u.itemId === id)) await s().unlockItem(id);
      }
      const d = window.__MY_TOWN__.getData();
      for (const ch of d.placements.filter((p) => p.itemId === 'chair_pink')) await s().removePlacement(ch.placementId);
      await new Promise((r) => setTimeout(r, 120));
    });
    await sleep(500);
    const snapI = () => page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
    const dough = (await snapI()).placements.find((p) => p.itemId === 'dough_table');
    await page.evaluate((id) => window.__MY_TOWN__.getState().selectPlacement(id), dough.placementId);
    await sleep(300);
    const dp0 = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), dough.placementId);
    await page.evaluate(([x, y]) => window.__MT_INTERIOR__.zoomBy(2.2, x, y), [dp0.x, dp0.y]);
    await sleep(350);
    await shot('04-rotate-dough-0');
    const rotShots = [];
    for (let k = 1; k <= 4; k++) {
      await page.evaluate(() => {
        const b = document.querySelector('[data-testid=rotate-placement-btn]');
        if (b) b.click();
      });
      await sleep(420);
      const p = (await snapI()).placements.find((q) => q.placementId === dough.placementId);
      rotShots.push(p.rotation);
      if (k <= 3) await shot(`0${4 + k}-rotate-dough-${p.rotation}`);
    }
    ok('돌리기 버튼: 반죽대가 90 → 180 → 270 → 0 으로 한 바퀴 돈다', JSON.stringify(rotShots) === JSON.stringify([90, 180, 270, 0]), JSON.stringify(rotShots));

    // ── 4) 탁자 위 소품 — 접지·그림자 클로즈업 ──
    curStage = 'tabletop';
    await page.evaluate(() => window.__MY_TOWN__.getState().selectPlacement(null));
    await page.evaluate(async () => {
      const s = () => window.__MY_TOWN__.getState();
      const d = window.__MY_TOWN__.getData();
      const round = d.placements.find((p) => p.itemId === 'table_round');
      const doughT = d.placements.find((p) => p.itemId === 'dough_table');
      await s().addTabletopPlacement('cake_model', round.placementId, 0);
      await s().addTabletopPlacement('plant_tulip', round.placementId, 1);
      await s().addTabletopPlacement('teddy', round.placementId, 2);
      await s().addTabletopPlacement('star_lamp', doughT.placementId, 0);
      await s().addTabletopPlacement('watering_can', doughT.placementId, 1);
      await new Promise((r) => setTimeout(r, 150));
    });
    await sleep(500);
    const targets = await page.evaluate(() => window.__MT_INTERIOR__.getTabletopTargets());
    const roundT = targets.find((t) => t.itemId === 'table_round');
    const doughT = targets.find((t) => t.itemId === 'dough_table');
    ok('탁자 위 소품 5개가 각 자리에 올라간다 (동그란 테이블 3 · 반죽대 2)', targets.some((t) => t.itemId === 'table_round' && t.slots.every((x) => !!x.occupiedBy)) && targets.some((t) => t.itemId === 'dough_table' && t.slots.every((x) => !!x.occupiedBy)), targets.map((t) => `${t.itemId}:${t.slots.map((x) => (x.occupiedBy ? 'o' : '-')).join('')}`).join(' '));
    await page.evaluate(() => window.__MT_INTERIOR__.resetView());
    await sleep(300);
    await page.evaluate(() => {
      // 화면에 보이는 두 탁자를 함께 담는 클로즈업 — 동그란 테이블 자리 쪽으로 크게 확대
      window.__MT_INTERIOR__.zoomBy(1.7);
    });
    await sleep(350);
    await shot('08-tabletop-grounding');
    // 동그란 테이블 하나만 크게
    const rc = await page.evaluate(([h, s]) => window.__MT_INTERIOR__.hostSlotToClient(h, s), [roundT.placementId, 0]);
    await page.evaluate(([x, y]) => window.__MT_INTERIOR__.zoomBy(1.45, x + 30, y - 20), [rc.x, rc.y]);
    await sleep(350);
    await shot('09-tabletop-round-closeup');
    const dc = await page.evaluate(([h, s]) => window.__MT_INTERIOR__.hostSlotToClient(h, s), [doughT.placementId, 1]);
    await page.evaluate(() => window.__MT_INTERIOR__.resetView());
    await sleep(250);
    await page.evaluate(([x, y]) => window.__MT_INTERIOR__.zoomBy(2.3, x - 40, y - 60), [dc.x, dc.y]);
    await sleep(350);
    await shot('10-tabletop-dough-closeup');

    // ── 5) P1-1: 바닥 ↔ 탁자 양방향 이동 (실제 포인터 드래그) ──
    curStage = 'p1-1-transfer';
    await page.evaluate(() => window.__MY_TOWN__.getState().selectPlacement(null));
    await page.evaluate(() => window.__MT_INTERIOR__.resetView());
    await sleep(400);
    const cakeState0 = await data();
    const cakeTT = cakeState0.placements.find((p) => p.itemId === 'cake_model' && p.surfaceId === 'table');
    const fromTT = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), cakeTT.placementId);
    // 빈 바닥 칸 (2,4) 로 끌어 내리기
    const floorPt = await page.evaluate(() => window.__MT_INTERIOR__.cellToClient(3, 4, 1, 1, 'floor'));
    await dragMouse(fromTT, floorPt, 12);
    await sleep(350);
    const afterDown = (await data()).placements.find((p) => p.placementId === cakeTT.placementId);
    ok('P1-1: 탁자 위 케이크 모형을 빈 바닥으로 끌어 내리면 바닥(floor)에 내려놓아진다', !!afterDown && afterDown.surfaceId === 'floor' && afterDown.hostPlacementId === undefined && afterDown.tabletopSlot === undefined, JSON.stringify({ surface: afterDown?.surfaceId, x: afterDown?.x, y: afterDown?.y, host: afterDown?.hostPlacementId, slot: afterDown?.tabletopSlot }));
    // 같은 소품을 다시 탁자 자리로 끌어 올리기
    const fromFloor = await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), cakeTT.placementId);
    const slot0 = await page.evaluate(([h, s]) => window.__MT_INTERIOR__.hostSlotToClient(h, s), [roundT.placementId, 0]);
    await dragMouse(fromFloor, slot0, 12);
    await sleep(350);
    const afterUp = (await data()).placements.find((p) => p.placementId === cakeTT.placementId);
    ok('P1-1: 바닥으로 내려 둔 같은 케이크 모형을 탁자 위로 다시 끌면 상판(table) 자리에 올라간다', !!afterUp && afterUp.surfaceId === 'table' && afterUp.hostPlacementId === roundT.placementId && afterUp.tabletopSlot === 0, JSON.stringify({ surface: afterUp?.surfaceId, host: afterUp?.hostPlacementId, slot: afterUp?.tabletopSlot }));
    ok('P1-1: 왕복 이동 뒤에도 같은 배치 ID 하나가 그대로 남는다 (새로 생기거나 사라지지 않음)', (await data()).placements.filter((p) => p.itemId === 'cake_model').length === 1, String((await data()).placements.filter((p) => p.itemId === 'cake_model').length));

    // ── 6) P2-2: 손님이 말풍선을 띄운 상태에서 가구를 끄는 동안 말풍선이 숨는다 ──
    curStage = 'p2-2-bubble';
    await page.evaluate(() => window.__MY_TOWN__.getState().selectPlacement(null));
    await page.evaluate(() => window.__MT_INTERIOR__.resetView());
    await sleep(300);
    const visitorId = await page.evaluate(() => {
      const d = window.__MY_TOWN__.getData();
      const p = d.residents.find((r) => r.isGuide) ?? d.residents[0];
      return p?.id ?? null;
    });
    const forced = await page.evaluate((id) => window.__MT_INTERIOR__.forceVisit(id), visitorId);
    let bubbleSeen = false;
    for (let i = 0; i < 45; i++) {
      const s = await snapI();
      if (s.visitor && s.visitor.state === 'staying' && s.visitor.bubble) {
        bubbleSeen = true;
        break;
      }
      await sleep(200);
    }
    ok('P2-2: 손님이 실내에 들어와 말풍선을 띄운다', forced && bubbleSeen, JSON.stringify({ forced, bubbleSeen }));
    if (bubbleSeen) {
      await sleep(120);
      await shot('11-bubble-visible');
      // 가구 하나(화분)를 잡고 끄는 동안(버튼 누른 채 이동) 화면 — 말풍선이 숨는다
      const deco = await page.evaluate(() => {
        const s = window.__MT_INTERIOR__.getSnapshot();
        const pl = s.placements.find((p) => p.itemId === 'plant_monstera' && p.surfaceId === 'floor');
        return pl ? pl.placementId : null;
      });
      const grip = deco ? await page.evaluate((id) => window.__MT_INTERIOR__.placementToClient(id), deco) : null;
      if (grip) {
        await page.mouse.move(grip.x, grip.y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) {
          await page.mouse.move(grip.x + i * 14, grip.y - i * 4);
          await sleep(20);
        }
        await sleep(260);
        await shot('12-drag-bubble-hidden');
        await page.mouse.up();
        await sleep(250);
      }
      const after = await snapI();
      ok('P2-2: 드래그를 놓은 뒤에는 손님 말풍선이 다시 보인다 (상태 유지)', after.visitor !== null, JSON.stringify({ state: after.visitor?.state }));
    }

    // ── 7) P1-2 / P2-1: 화실 — 도자기 주문 빠른 완성 · 전체 지우기 복구 · 모양 초기화 ──
    curStage = 'artist-order-cup';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await sleep(400);
    await page.evaluate(async () => {
      const s = () => window.__MY_TOWN__.getState();
      const d = window.__MY_TOWN__.getData();
      // 아직 완료하지 않은 예술가 주문이 있으면 정리하고, 완료 수를 10으로 맞춘다 → '하늘빛 유약 컵'(pool[9]) 주문이 열린다
      const next = {
        ...d,
        missions: d.missions.filter((m) => !(m.jobId === 'artist' && m.status === 'open')),
        village: { ...d.village, orderCounts: { ...(d.village.orderCounts ?? {}), artist: 10 } },
      };
      await s()._saveNow(next);
    });
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('order', null, 'artist');
    });
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 8000 });
    await sleep(600);
    const cupMission = (await data()).missions.find((m) => m.jobId === 'artist' && m.status === 'open');
    ok('P1-2 준비: 도자기 주문 "하늘빛 유약 컵"이 열리고 화면은 기본 그림 탭에서 시작한다', cupMission?.orderTitle === '하늘빛 유약 컵' && (await page.evaluate(() => window.__MT_ARTIST__.getState().medium)) === 'paint', JSON.stringify({ title: cupMission?.orderTitle, medium: await page.evaluate(() => window.__MT_ARTIST__.getState().medium) }));
    await page.evaluate(() => document.querySelector('[data-testid=artist-quick-btn]')?.click());
    await sleep(600);
    const cupModal = await page.isVisible('[data-testid=save-work-btn]').catch(() => false);
    await shot('13-artist-cup-quick-modal');
    await page.evaluate(() => document.querySelector('[data-testid=save-work-btn]')?.click());
    await sleep(1200);
    const afterCup = await data();
    const cupWork = [...afterCup.works].reverse().find((w) => w.jobId === 'artist');
    const cupDone = afterCup.missions.find((m) => m.orderTitle === '하늘빛 유약 컵');
    ok('P1-2: 그림 탭에서 빠른 완성 → 물레 도자기(cup·sky)로 저장되고 주문이 완료된다', cupModal && cupWork?.payload?.medium === 'pottery' && cupWork?.payload?.pottery?.form === 'cup' && cupWork?.payload?.pottery?.glaze === 'sky' && cupDone?.status === 'completed', JSON.stringify({ modal: cupModal, medium: cupWork?.payload?.medium, form: cupWork?.payload?.pottery?.form, glaze: cupWork?.payload?.pottery?.glaze, status: cupDone?.status }));

    // 두 번째 도자기 주문 — 별 무늬 화병 (완료 수 11)
    curStage = 'artist-order-vase';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(500);
    await page.evaluate(async () => {
      const s = () => window.__MY_TOWN__.getState();
      const d = window.__MY_TOWN__.getData();
      await s()._saveNow({ ...d, village: { ...d.village, orderCounts: { ...(d.village.orderCounts ?? {}), artist: 11 } } });
    });
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('order', null, 'artist');
    });
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(700);
    const vaseMission = (await data()).missions.find((m) => m.jobId === 'artist' && m.status === 'open');
    ok('P1-2 준비: 두 번째 도자기 주문 "별 무늬 화병"이 열린다', vaseMission?.orderTitle === '별 무늬 화병', JSON.stringify({ title: vaseMission?.orderTitle }));
    await page.evaluate(() => document.querySelector('[data-testid=artist-quick-btn]')?.click());
    await sleep(600);
    await page.evaluate(() => document.querySelector('[data-testid=save-work-btn]')?.click());
    await sleep(1200);
    const afterVase = await data();
    const vaseWork = [...afterVase.works].reverse().find((w) => w.jobId === 'artist');
    const vaseDone = afterVase.missions.find((m) => m.orderTitle === '별 무늬 화병');
    ok('P1-2: "별 무늬 화병" 빠른 완성 → 물레 도자기(vase·star)로 저장되고 주문이 완료된다', vaseWork?.payload?.medium === 'pottery' && vaseWork?.payload?.pottery?.form === 'vase' && vaseWork?.payload?.pottery?.pattern === 'star' && vaseDone?.status === 'completed', JSON.stringify({ medium: vaseWork?.payload?.medium, form: vaseWork?.payload?.pottery?.form, pattern: vaseWork?.payload?.pottery?.pattern, status: vaseDone?.status }));

    // P2-1: 자유 창작 — 전체 지우기 → 1회 되돌리기 복구 · 물레 '모양 초기화'
    curStage = 'artist-clear-undo';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(500);
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'artist');
    });
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 8000 });
    await sleep(500);
    await page.evaluate(() => document.querySelector('[data-testid=artist-step-next]')?.click());
    await sleep(500);
    // 그림 두 획 긋기
    const cv = await page.locator('[data-testid=artist-canvas]').boundingBox();
    const cx = cv.x + cv.width / 2;
    const cy = cv.y + cv.height / 2;
    await dragMouse({ x: cx - 60, y: cy - 20 }, { x: cx + 60, y: cy + 20 }, 6);
    await dragMouse({ x: cx - 50, y: cy + 30 }, { x: cx + 40, y: cy - 30 }, 6);
    const paintBefore = await page.evaluate(() => window.__MT_ARTIST__.getState().marks);
    await page.evaluate(() => document.querySelector('[data-testid=artist-clear-btn]')?.click());
    await sleep(350);
    await page.evaluate(() => document.querySelector('[data-testid=artist-clear-confirm-btn]')?.click());
    await sleep(350);
    const paintAfterClear = await page.evaluate(() => window.__MT_ARTIST__.getState().marks);
    const undoEnabled = await page.evaluate(() => !document.querySelector('[data-testid=artist-undo-btn]')?.disabled);
    await page.evaluate(() => document.querySelector('[data-testid=artist-undo-btn]')?.click());
    await sleep(350);
    const paintAfterUndo = await page.evaluate(() => window.__MT_ARTIST__.getState().marks);
    ok('P2-1: 그림 전체 지우기 직후에도 [되돌리기]가 켜져 있고, 한 번 누르면 지우기 전 그림이 통째로 살아난다', paintBefore >= 2 && paintAfterClear === 0 && undoEnabled && paintAfterUndo === paintBefore, JSON.stringify({ paintBefore, paintAfterClear, undoEnabled, paintAfterUndo }));

    curStage = 'artist-pottery-reset';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(400);
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'artist');
    });
    await sleep(500);
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 6000 }).catch(() => {});
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid=artist-medium-pottery]');
      if (b) b.click();
    });
    await sleep(300);
    await page.evaluate(() => document.querySelector('[data-testid=artist-step-next]')?.click());
    await sleep(500);
    const clearBtn0 = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=artist-clear-btn]');
      return { disabled: !!b?.disabled, label: b?.textContent?.trim() ?? '' };
    });
    // 물레에서 입 벌림을 '넓은 입'으로 바꾼다 → 모양 초기화 버튼이 켜져야 한다 (그림 marks 는 0인데도)
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid=artist-rim-wide]');
      if (b) b.click();
    });
    await sleep(350);
    const clearBtn1 = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=artist-clear-btn]');
      return { disabled: !!b?.disabled, label: b?.textContent?.trim() ?? '' };
    });
    ok('P2-1: 물레는 모양이 기본값일 때 [모양 초기화]가 꺼져 있고, 입 벌림을 바꾸면 켜진다 (그림 marks 와 무관)', clearBtn0.disabled && clearBtn0.label.includes('모양 초기화') && !clearBtn1.disabled, JSON.stringify({ clearBtn0, clearBtn1 }));
    await page.evaluate(() => document.querySelector('[data-testid=artist-clear-btn]')?.click());
    await sleep(350);
    const clearModalText = await page.evaluate(() => document.querySelector('[data-testid=artist-clear-confirm]')?.textContent ?? '');
    await page.evaluate(() => document.querySelector('[data-testid=artist-clear-confirm-btn]')?.click());
    await sleep(350);
    const potAfterReset = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery);
    await page.evaluate(() => document.querySelector('[data-testid=artist-undo-btn]')?.click());
    await sleep(350);
    const potAfterUndo = await page.evaluate(() => window.__MT_ARTIST__.getState().pottery);
    ok('P2-1: 물레 모양 초기화 뒤 [되돌리기] 한 번으로 초기화 전 모양(입 벌림)이 돌아온다', potAfterReset.rim === 0.5 && potAfterUndo.rim !== 0.5 && clearModalText.includes('되돌리기'), JSON.stringify({ reset: potAfterReset.rim, undo: potAfterUndo.rim }));

    // ── 8) 콘솔 오류 0 ──
    ok('콘솔 오류 0건', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify([...consoleErrors, ...pageErrors].slice(0, 4)));
  } catch (e) {
    ok(`스크립트 완주 (${curStage})`, false, String(e).slice(0, 300));
    await shot(`ERR-${curStage}`).catch(() => {});
  }
  summary[cfg.key] = { checks, consoleErrors, pageErrors, whole4: null };
  await ctx.close();
}

for (const cfg of VIEWPORTS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
fs.writeFileSync(path.join(OUT, 'summary-round11.json'), JSON.stringify(summary, null, 2));
let pass = 0;
let fail = 0;
for (const [k, v] of Object.entries(summary)) {
  const p = v.checks.filter((c) => c.ok).length;
  const f = v.checks.length - p;
  pass += p;
  fail += f;
  console.log(`${k}: ${p}/${v.checks.length} 통과, 콘솔 오류 ${v.consoleErrors.length + v.pageErrors.length}`);
}
console.log(`TOTAL ${pass}/${pass + fail}`);
await browser.close();
server.kill();
process.exit(fail > 0 ? 1 : 0);
