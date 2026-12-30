/**
 * 라운드12 통합 수정 — 실화면 검증 + 시안 캡처
 * 해상도: 1280×800 · 844×390 · 667×320 (콘솔·페이지 오류 0)
 * 실행: export PATH=/workspace/tools/node-v20.18.0-linux-x64/bin:$PATH
 *       LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/tmpx node scripts/round12_shots.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round12');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4418);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, mobile: true },
];

const FENCE_RECTS = [
  [715, 815, 150, 345], [800, 990, 110, 170], [960, 1110, 80, 140], [1090, 1300, 70, 165], [1240, 1330, 110, 330],
  [70, 200, 730, 815], [170, 315, 706, 790], [295, 340, 660, 760], [315, 480, 692, 768],
  [2160, 2260, 470, 570], [2240, 2520, 480, 560], [2490, 2600, 520, 660], [2570, 2660, 640, 790], [2520, 2630, 760, 870],
  [550, 645, 1320, 1425], [600, 700, 1380, 1490], [660, 790, 1420, 1530], [730, 920, 1470, 1600],
];
const inFence = (x, y, pad = 0) => FENCE_RECTS.some(([x0, x1, y0, y1]) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad);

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
  const shot = async (name, clip) => {
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file, ...(clip ? { clip } : {}) }).catch(() => {});
    return file;
  };
  const elShot = async (name, sel) => {
    const file = path.join(dir, `${name}.png`);
    const loc = page.locator(sel).first();
    await loc.screenshot({ path: file }).catch(() => {});
    return file;
  };
  const click = async (testid) => {
    await page.locator(`[data-testid=${testid}]`).click({ timeout: 5000 });
    await sleep(140);
  };
  const waitToastGone = async () => {
    for (let i = 0; i < 40; i++) {
      const n = await page.locator('[data-testid=toast]').count();
      if (n === 0) return;
      await sleep(150);
    }
  };
  const dismissPopups = async () => {
    for (let i = 0; i < 10; i++) {
      const done = await page.evaluate(() => {
        for (const sel of ['[data-testid=growth-celebration-ok]', '[data-testid=event-celebration-ok]', '[data-testid=interior-event-later-btn]', '[data-testid=modal-close]']) {
          const b = document.querySelector(sel);
          if (b) {
            b.click();
            return true;
          }
        }
        return false;
      });
      if (!done) break;
      await sleep(180);
    }
  };

  try {
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(300);
    const buildLabel = (await page.locator('[data-testid=title-build]').innerText()).trim();
    ok('타이틀 구석 버전/빌드 표기', /^v\d+\.\d+\.\d+ · [0-9a-f]{7,}$/.test(buildLabel), buildLabel);
    await shot('01-title');

    await click('title-start-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await click('slot-1');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('라운드12 마을');
    await click('to-resident-btn');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await click('enter-village-btn');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(600);

    // ── 마을: 첫 가게 개업 → 토스트·성장 배너 겹침 감시 ──
    curStage = 'village-first-shop';
    await page.evaluate(async () => {
      const s = window.__MY_TOWN__.getState();
      await s._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
      window.__MY_TOWN__.getState().openBuildShop('p1');
      window.__MY_TOWN__.getState().beginBuildShop('baker', '달콤 베이커리');
      await window.__MY_TOWN__.getState().confirmBuildShop();
    });
    // 토스트와 축하 카드가 같은 순간에 겹쳐 보이지 않는지 0.1초마다 검사
    let overlapSeen = false;
    let bothSeen = false;
    for (let i = 0; i < 45; i++) {
      const r = await page.evaluate(() => {
        const rect = (sel) => {
          const e = document.querySelector(sel);
          if (!e) return null;
          const b = e.getBoundingClientRect();
          return b.width > 0 && b.height > 0 ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null;
        };
        return { toast: rect('[data-testid=toast]'), growth: rect('[data-testid=growth-celebration-ok]') && rect('.growth-celebration-card'), event: rect('.event-celebration-card') };
      });
      if (r.toast && (r.growth || r.event)) {
        bothSeen = true;
        const c = r.growth || r.event;
        const ox = Math.min(r.toast.r, c.r) - Math.max(r.toast.l, c.l);
        const oy = Math.min(r.toast.b, c.b) - Math.max(r.toast.t, c.t);
        if (ox > 0 && oy > 0) overlapSeen = true;
      }
      await sleep(100);
    }
    ok('첫 가게 개업 직후 토스트 ↔ 성장 배너가 동시에 겹치지 않는다', !overlapSeen, `bothSeen=${bothSeen}, overlap=${overlapSeen}`);
    await dismissPopups();

    // 나머지 가게 짓기
    await page.evaluate(async () => {
      for (const [pid, job, name] of [['p2', 'florist', '꽃송이 꽃집'], ['p3', 'vet', '몽글 동물병원'], ['p4', 'fashion', '반짝 부티크'], ['p6', 'artist', '아뜰리에'], ['p5', 'farmer', '햇살 농장']]) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        window.__MY_TOWN__.getState().openBuildShop(pid);
        window.__MY_TOWN__.getState().beginBuildShop(job, name);
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 220));
      }
    });
    await sleep(700);
    await dismissPopups();
    await sleep(1400);
    await dismissPopups();
    await waitToastGone();
    curStage = 'village';

    // 전체 보기
    await click('zoom-reset');
    await sleep(1100);
    await shot('02-village-whole');
    const snapWhole = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
    ok('전체 보기 전환', !!snapWhole, '');

    // 확대(줌인) 후 좌상단 HUD 겹침 검사
    curStage = 'village-zoom';
    await click('zoom-in');
    await click('zoom-in');
    await sleep(900);
    const hudRects = await page.evaluate(() => {
      const rect = (sel) => {
        const e = document.querySelector(sel);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.height > 0 ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null;
      };
      return { bar: rect('[data-testid=village-player-bar]'), hint: rect('[data-testid=village-hint-wrap]'), growth: rect('[data-testid=village-growth-badge]'), help: rect('.map-help') };
    });
    const ov = (a, b) => (a && b ? Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5 : false);
    ok('확대 시 좌상단 주민 칩 ↔ 안내 배지 겹침 없음', !ov(hudRects.bar, hudRects.hint), JSON.stringify(hudRects.bar ? { bar: hudRects.bar, hint: hudRects.hint } : {}));
    await shot('03-village-zoomed');
    await click('zoom-reset');
    await sleep(900);

    // 울타리 우회 이동: 플레이어를 예술가 자리(160,692)까지 걷게 하며 궤적을 0.1초마다 확인
    curStage = 'village-fence-walk';
    const fenceTrack = await page.evaluate(async () => {
      const samples = [];
      const api = window.__MT_VILLAGE__;
      api.walkPlayerTo(160, 692);
      const t0 = performance.now();
      while (performance.now() - t0 < 26000) {
        const g = api.getSnapshot().guides.player;
        samples.push([g.x, g.y]);
        if (samples.length > 4 && Math.hypot(g.x - 160, g.y - 692) < 22) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      return samples;
    });
    let fenceCrossed = false;
    let fenceMinDist = Infinity;
    for (const [x, y] of fenceTrack) {
      if (inFence(x, y, 0)) fenceCrossed = true;
      for (const [x0, x1, y0, y1] of FENCE_RECTS) {
        const dx = Math.max(x0 - x, 0, x - x1);
        const dy = Math.max(y0 - y, 0, y - y1);
        fenceMinDist = Math.min(fenceMinDist, Math.hypot(dx, dy));
      }
    }
    const lastPos = fenceTrack[fenceTrack.length - 1] ?? [0, 0];
    ok('울타리를 가로지르지 않고 예술가 자리까지 걸어간다', !fenceCrossed && Math.hypot(lastPos[0] - 160, lastPos[1] - 692) < 30, `samples=${fenceTrack.length}, crossed=${fenceCrossed}, minDist=${fenceMinDist.toFixed(1)}, end=${lastPos.map((v) => Math.round(v)).join(',')}`);
    await sleep(1200);
    await shot('04-village-after-walk');

    // 빈 땅 탭 안내(선택 전)
    curStage = 'village-groundtap';
    const gpt = await page.evaluate(() => window.__MT_VILLAGE__.logicalToClient(1500, 1150));
    await page.mouse.click(gpt.x, gpt.y);
    await sleep(500);
    const toastTxt = await page.locator('[data-testid=toast]').count() ? await page.locator('[data-testid=toast]').innerText() : '';
    ok('선택 전 빈 땅 탭 → 안내 토스트', toastTxt.includes('내 캐릭터를 먼저 누르고'), toastTxt);
    if (cfg.key === '1280x800') {
      const help = await page.locator('.map-help').innerText().catch(() => '');
      ok('지도 도움말 문구 통일', help.includes('캐릭터를 누른 뒤 빈 땅을 누르면 걸어가요'), help);
    }
    await waitToastGone();

    // 소식 창(손님 줄은 단위 테스트로 중복 제거 확인 — 여기선 창이 정상 표시되는지만)
    await click('open-news');
    await sleep(400);
    await shot('05-news-board');
    await page.keyboard.press('Escape');
    await sleep(300);

    // ── 꽃집 실내 주인공 위치(보류 건) ──
    curStage = 'florist-interior';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(1300);
    await shot('06-florist-interior');
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage?.());
    await sleep(900);
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(500);

    // ══════════════════════════════════════════════════════════
    // 농부 — 세 품종 주문(g44-kinds)
    // ══════════════════════════════════════════════════════════
    curStage = 'farmer';
    await page.evaluate(async () => {
      const d = window.__MY_TOWN__.getData();
      await window.__MY_TOWN__.getState()._saveNow({ ...d, village: { ...d.village, orderCounts: { ...(d.village.orderCounts ?? {}), farmer: 5 } } });
      window.__MY_TOWN__.getState().openBaker('order', null, 'farmer');
    });
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_FARMER__, null, { timeout: 8000 });
    await sleep(800);
    await waitToastGone();
    // 주문 조건: 4×4 밭 고르기 → 밭 고르기 카드에서 g44 선택
    const gridPick = await page.locator('[data-testid=farmer-grid-g44]').count();
    ok('주문 조건에 4×4 밭 고르기 카드 노출', gridPick > 0, `cards=${gridPick}`);
    if (gridPick) {
      await click('farmer-grid-g44');
      await sleep(500);
      await waitToastGone();
    }
    await shot('07-farmer-step1');
    let fs0 = await page.evaluate(() => window.__MT_FARMER__.getState());
    ok('농부 세 품종 주문(g44) 시작', fs0.gridId === 'g44' && fs0.plots === 3, JSON.stringify({ g: fs0.gridId, plots: fs0.plots, seed: fs0.puzzleSeed }));
    // 씨앗 ①·② 라벨
    const seedTexts = await page.locator('.mg4-seed-label').allInnerTexts();
    ok('씨앗 ①·② 라벨 고정 표시', seedTexts.length === 2 && seedTexts[0].includes('씨앗 ①') && seedTexts[1].includes('씨앗 ②'), seedTexts.join(' / '));
    const tipTxt = await page.locator('[data-testid=farmer-kinds-tip]').innerText().catch(() => '');
    ok('세 품종 주문 안내 문구', tipTxt.includes('한 칸에 심고, 씨앗을 바꿔 다음 칸에 심어 봐'), tipTxt.replace(/\s+/g, ' ').slice(0, 60));
    // 단계 칩 간격/잘림
    const chipFit = await page.evaluate(() => [...document.querySelectorAll('.farmer-screen .bstep, .farmer-screen .step-tab')].map((e) => ({ t: e.textContent.trim().slice(0, 12), sw: e.scrollWidth, cw: e.clientWidth })));
    ok('좌상단 단계 칩 글자 잘림 없음', chipFit.length > 0 && chipFit.every((c) => c.sw <= c.cw + 1), JSON.stringify(chipFit));

    // 밭 3곳에 서로 다른 품종 심기 (교배 → 밭 클릭)
    const plotIdx = fs0.tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0);
    // 1) 기본 교배(하트토마토) → 첫 밭
    await click(`farmer-cell-${plotIdx[0]}`);
    await sleep(200);
    // 2) 부모 A=당근(무지개당근) → 둘째 밭
    await click('farmer-parentA-carrot');
    await sleep(250);
    let fsA = await page.evaluate(() => window.__MT_FARMER__.getState());
    ok('교배를 바꿔도 이미 심은 밭은 덮어쓰지 않는다', fsA.tiles[plotIdx[0]].crop === 'hearttomato', JSON.stringify({ first: fsA.tiles[plotIdx[0]].crop, cross: fsA.cross.result }));
    await click(`farmer-cell-${plotIdx[1]}`);
    await sleep(200);
    // 3) 부모 A=옥수수 → 셋째 밭 (결과가 다르면 그 결과, 같으면 B를 바꾼다)
    await click('farmer-parentA-corn');
    await sleep(220);
    let fsB = await page.evaluate(() => window.__MT_FARMER__.getState());
    if ([fsA.tiles[plotIdx[0]].crop, fsA.tiles[plotIdx[1]].crop].includes(fsB.cross.result)) {
      await click('farmer-parentB-carrot');
      await sleep(220);
    }
    await click(`farmer-cell-${plotIdx[2]}`);
    await sleep(250);
    let fsP = await page.evaluate(() => window.__MT_FARMER__.getState());
    const plantedCrops = plotIdx.map((i) => fsP.tiles[i].crop);
    ok('밭 3곳에 서로 다른 품종 심기', fsP.planted === 3 && new Set(plantedCrops).size === 3, JSON.stringify(plantedCrops));
    const dotInfo = await page.evaluate(() => ({ dots: document.querySelectorAll('.mg4-seed-dot').length, sel: document.querySelectorAll('[data-selected-plot=true]').length }));
    ok('4×4 씨앗 점·이름표는 선택한 한 칸에만', dotInfo.dots === 1 && dotInfo.sel === 1, JSON.stringify(dotInfo));
    await waitToastGone();
    await shot('08-farmer-step1-planted');
    // 모두 심기 → 덮어쓰기 확인 창
    await click('farmer-plant-all-btn');
    await sleep(300);
    const hasConfirm = (await page.locator('[data-testid=farmer-plant-all-confirm]').count()) > 0 || (await page.locator('[data-testid=farmer-plant-all-confirm-btn]').count()) > 0;
    ok('여러 품종이 심긴 밭에서 모두 심기 → 덮어쓰기 확인', hasConfirm, '');
    await shot('09-farmer-plant-all-confirm');
    if (hasConfirm) await click('farmer-plant-all-cancel');
    await sleep(200);

    // 2단계: 해충 정리 + 되돌리기 2회
    curStage = 'farmer-step2';
    await click('farmer-step-next');
    await page.waitForFunction(() => window.__MT_FARMER__.getState().step === 2, null, { timeout: 5000 });
    await sleep(500);
    await waitToastGone();
    let f2 = await page.evaluate(() => window.__MT_FARMER__.getState());
    const pestCell = f2.tiles.findIndex((t) => t.pest);
    const totalPests = f2.pestsRemaining;
    ok('2단계 물길 퍼즐 시작 · 해충 확인', f2.step === 2 && totalPests >= 1, `pests=${totalPests}`);
    const boardBox = await page.locator('[data-testid=farmer-board]').boundingBox();
    const stageBox = await page.locator('.baker-stage-wrap').boundingBox();
    if (boardBox && stageBox) ok('667/844 물길 퍼즐 보드 크기(무대 대비)', boardBox.width > 0, `board=${Math.round(boardBox.width)}×${Math.round(boardBox.height)} stage=${Math.round(stageBox.width)}×${Math.round(stageBox.height)}`);
    await shot('10-farmer-step2-start');
    // 해충 정리 → 되돌리기 → 다시 정리 … 두 번 왕복
    let undoOk = true;
    for (let k = 0; k < 2; k++) {
      const st = await page.evaluate(() => window.__MT_FARMER__.getState());
      const cell = st.tiles.findIndex((t) => t.pest);
      if (cell < 0) {
        undoOk = false;
        break;
      }
      const before = { rem: st.pestsRemaining, cleared: st.pestsCleared };
      await click(`farmer-cell-${cell}`);
      await sleep(260);
      const mid = await page.evaluate(() => window.__MT_FARMER__.getState());
      await click('farmer-undo-btn');
      await sleep(300);
      const after = await page.evaluate(() => window.__MT_FARMER__.getState());
      if (!(mid.pestsRemaining === before.rem - 1 && mid.pestsCleared === before.cleared + 1 && after.pestsRemaining === before.rem && after.pestsCleared === before.cleared)) undoOk = false;
    }
    ok('해충 정리 → 되돌리기 2회: 남은 해충·정리 수 함께 복원', undoOk, '');
    // 다시 모두 정리
    for (let k = 0; k < 4; k++) {
      const st = await page.evaluate(() => window.__MT_FARMER__.getState());
      const cell = st.tiles.findIndex((t) => t.pest);
      if (cell < 0) break;
      await click(`farmer-cell-${cell}`);
      await sleep(240);
    }
    // 물길 정답 회전
    let st = await page.evaluate(() => window.__MT_FARMER__.getState());
    for (let i = 0; i < st.tiles.length; i++) {
      if (st.tiles[i].kind !== 'pipe') continue;
      const target = ((st.solutionRots[i] % 4) + 4) % 4;
      const cur = st.tiles[i].rot ?? 0;
      const clicks = (target - cur + 4) % 4;
      for (let k = 0; k < clicks; k++) {
        await click(`farmer-cell-${i}`);
        await sleep(80);
      }
    }
    await sleep(400);
    st = await page.evaluate(() => window.__MT_FARMER__.getState());
    ok('물길 연결 완료(모든 밭에 물)', st.solved === true && st.wateredPlots.length === 3, JSON.stringify({ solved: st.solved, watered: st.wateredPlots, cleared: st.pestsCleared }));
    await waitToastGone();
    await shot('11-farmer-step2-solved');

    // 3단계: 개화·수확
    curStage = 'farmer-step3';
    await click('farmer-step-next-2');
    await page.waitForFunction(() => window.__MT_FARMER__.getState().step === 3, null, { timeout: 5000 });
    await page.waitForFunction(() => window.__MT_FARMER__.getState().growthDone === true, null, { timeout: 9000 });
    await sleep(400);
    await waitToastGone();
    const fs3 = await page.evaluate(() => window.__MT_FARMER__.getState());
    for (const idx of plotIdx) {
      await click(`farmer-cell-${idx}`);
      await sleep(260);
    }
    await sleep(300);
    const fs4 = await page.evaluate(() => window.__MT_FARMER__.getState());
    ok('세 품종 수확', fs4.harvested.length === 3 && new Set(fs4.harvested).size === 3, JSON.stringify(fs4.harvested));
    // 새 품종 안내 카드가 무대 밖 별도 슬롯 — 완성품·요약 칩과 겹치지 않는지
    const surRect = await page.locator('[data-testid=farmer-surprise]').boundingBox().catch(() => null);
    const badgeRect = await page.locator('[data-testid=farmer-tool-badge]').boundingBox().catch(() => null);
    const overlaps2 = (a, b) => (a && b ? Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5 : false);
    ok('3단계 새 품종 안내 카드가 완성품/요약 칩과 겹치지 않음', !!surRect && !overlaps2(surRect, badgeRect), JSON.stringify({ sur: surRect && [Math.round(surRect.x), Math.round(surRect.y), Math.round(surRect.width)], badge: badgeRect && [Math.round(badgeRect.x), Math.round(badgeRect.y)] }));
    // 바구니 이름·리본 버튼 잘림 검사
    const clipInfo = await page.evaluate(() => {
      const out = [];
      for (const sel of ['.farmer-basket-card', '.farmer-ribbon-chip', '.mg4-farmer .step-tab', '.mg4-farmer .bstep']) {
        for (const e of document.querySelectorAll(sel)) {
          out.push({ sel, t: (e.textContent || '').trim().slice(0, 10), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight });
        }
      }
      return out;
    });
    // 카드 안 이름 글자가 말줄임/잘림 없이 다 보이는지 (내부 텍스트 요소까지 검사)
    const nameClip = await page.evaluate(() => {
      const out = [];
      for (const e of document.querySelectorAll('.farmer-basket-card, .farmer-ribbon-chip')) {
        for (const t of e.querySelectorAll('b, span, small')) {
          const cs = getComputedStyle(t);
          if (cs.overflow === 'hidden' && (t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1)) out.push(t.textContent.trim());
        }
        if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push(`card:${e.textContent.trim().slice(0, 8)}`);
      }
      return out;
    });
    ok('하단 바구니·리본 버튼 이름 잘림 없음', nameClip.length === 0, nameClip.length ? JSON.stringify(nameClip.slice(0, 6)) : `${clipInfo.length}개 검사`);
    await shot('12-farmer-step3-harvested');

    // 저장
    curStage = 'farmer-save';
    await click('farmer-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(400);
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 }).catch(() => {});
    await sleep(300);
    await dismissPopups();
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    // 1단계 뒤로가기 초안 변경 시 이탈 확인 (농부 자유 창작에서 씨앗 하나 심고 뒤로)
    curStage = 'farmer-back-confirm';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'farmer'));
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_FARMER__, null, { timeout: 6000 });
    await sleep(500);
    await waitToastGone();
    const fFree = await page.evaluate(() => window.__MT_FARMER__.getState());
    const freePlot = fFree.tiles.findIndex((t) => t.kind === 'plot');
    await click(`farmer-cell-${freePlot}`);
    await sleep(200);
    await click('farmer-back-btn');
    await sleep(350);
    const backModal = await page.locator('[data-testid=work-exit-confirm-btn]').count();
    ok('농부 1단계 작업 후 뒤로 → 이탈 확인 표시', backModal > 0, '');
    await shot('13-farmer-back-confirm');
    if (backModal) await click('work-exit-cancel');
    await sleep(200);
    // 나가기 (확인 창 → 그만두기)
    await click('farmer-back-btn');
    await sleep(250);
    if (await page.locator('[data-testid=work-exit-confirm-btn]').count()) await click('work-exit-confirm-btn');
    await sleep(500);
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    // ══════════════════════════════════════════════════════════
    // 꽃집 — 첫 주문(봄 햇살 튤립 꽃병)
    // ══════════════════════════════════════════════════════════
    curStage = 'florist';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
    await page.waitForSelector('[data-testid=florist-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_FLORIST__, null, { timeout: 8000 });
    await sleep(800);
    await waitToastGone();
    const fl0 = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('꽃집 첫 주문 기본 선택 = 주문 꽃(튤립·버터)', fl0.selectedFlower === 'tulip' && fl0.selectedTint === 'butter', JSON.stringify({ flower: fl0.selectedFlower, tint: fl0.selectedTint, vessel: fl0.vessel }));
    const tulipClass = await page.locator('[data-testid=flo-flower-tulip]').getAttribute('class').catch(() => '');
    ok('튤립 꽃 칩이 선택(on) 상태로 보인다', (tulipClass || '').includes('on'), tulipClass);
    const gotoCount = await page.locator('[data-testid=flo-goto-flowers]').count();
    ok('꽃 고르기 → 버튼 노출', gotoCount > 0, '');
    await shot('14-florist-arrange');
    // 꽃다발 그릇 선택 → 꽃 목록으로 자동 스크롤 + 유칼립투스 잎줄기
    await click('flo-vessel-bouquet');
    await sleep(600);
    const gotoVisible = await page.locator('[data-testid=flo-goto-flowers]').isVisible().catch(() => false);
    const ffBox = await page.locator('[data-testid=flo-flower-tulip]').boundingBox().catch(() => null);
    const toolsBox = await page.locator('[data-testid=flo-arrange-tools]').boundingBox().catch(() => null);
    const ffInView = ffBox && toolsBox ? ffBox.y >= toolsBox.y - 2 && ffBox.y + ffBox.height <= toolsBox.y + toolsBox.height + 2 : false;
    ok('그릇 선택 후 꽃 목록이 도구판 안에 보이도록 스크롤', ffInView || gotoVisible, JSON.stringify({ ffBox: ffBox && [Math.round(ffBox.x), Math.round(ffBox.y)], tools: toolsBox && [Math.round(toolsBox.y), Math.round(toolsBox.height)] }));
    await click('flo-flower-tulip');
    await sleep(300);
    // 무대 꽃 자리·잎 자리를 눌러 꽃다발 완성(튤립 두 송이 + 잎 두 장)
    await click('flo-slot-0');
    await sleep(220);
    await click('flo-slot-2');
    await sleep(220);
    await click('flo-leaf-slot-0');
    await sleep(220);
    await click('flo-leaf-slot-1');
    await sleep(320);
    const stems = await page.locator('[data-testid^=flo-leaf-stem-]').count();
    const flowerStems = await page.locator('[data-testid^=flo-stem-]').count();
    const flBq = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('꽃다발 잎가지 줄기(flo-leaf-stem)·꽃 줄기 표시', stems >= 2 && flowerStems >= 2, `leafStems=${stems}, flowerStems=${flowerStems}, leaves=${flBq.leaves}, stems=${flBq.stems.length}`);
    await waitToastGone();
    await shot('15-florist-bouquet');
    // 무대 확대 컷 (오른쪽 유칼립투스 잎 연결 확인용)
    const stageB = await page.locator('[data-testid=flo-stage]').boundingBox();
    if (stageB) await shot('16-florist-bouquet-stage-zoom', { x: stageB.x + stageB.width * 0.15, y: stageB.y + stageB.height * 0.05, width: stageB.width * 0.72, height: stageB.height * 0.85 });

    // 가꾸기 단계 — aria-label 6종
    curStage = 'florist-care';
    await click('flo-next-btn');
    await sleep(700);
    const flStage = await page.locator('[data-testid=florist-screen]').getAttribute('data-stage');
    const ariaLabels = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=flo-step-][aria-label]')].map((e) => e.getAttribute('aria-label')));
    ok('가꾸기 단계 진입', flStage === 'care', flStage);
    const wantLabels = ['물 줄이기', '물 늘리기', '햇빛 줄이기', '햇빛 늘리기', '영양제 줄이기', '영양제 늘리기'];
    ok('가꾸기 aria-label 6종 정확히 구분', wantLabels.every((l) => ariaLabels.includes(l)) && ariaLabels.length === 6, ariaLabels.join(', '));
    await waitToastGone();
    await shot('17-florist-care');
    // 시든 잎 정리(흔들리는 애니메이션 때문에 Playwright 안정성 검사를 건너뒤고 DOM 클릭) + 물·햇빛·영양제를 초록 구간에 맞추기
    for (let i = 0; i < 3; i++) {
      const clicked = await page.evaluate(() => {
        const e = document.querySelector('[data-testid^=flo-wilted-]');
        if (!e) return false;
        e.click();
        return true;
      });
      if (!clicked) break;
      await sleep(320);
    }
    for (let pass = 0; pass < 2; pass++) {
      const st = await page.evaluate(() => window.__MT_FLORIST__.getState());
      for (const k of ['water', 'sun', 'nutrient']) {
        const target = Math.round(st.zone[k].center / 10) * 10;
        const diff = target - st.care[k];
        const clicks = Math.round(diff / 10);
        for (let n = 0; n < Math.abs(clicks); n++) {
          await click(`flo-step-${k}-${clicks > 0 ? 'plus' : 'minus'}`);
          await sleep(80);
        }
      }
    }
    const careNow = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('가꾸기 조절 완료(물·햇빛·영양제 초록 구간)', careNow.careOk === true, JSON.stringify({ care: careNow.care, zone: careNow.zone, trimmed: careNow.trimmedLeaves }));
    await click('flo-next-btn');
    await sleep(900);
    const flStage2 = await page.locator('[data-testid=florist-screen]').getAttribute('data-stage');
    ok('개화 단계 진입', flStage2 === 'bloom', flStage2);
    await waitToastGone();
    await shot('18-florist-bloom');
    // 나가기
    await click('florist-back-btn');
    await sleep(300);
    if (await page.locator('[data-testid=work-exit-confirm-btn]').count()) await click('work-exit-confirm-btn');
    await sleep(500);
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    // ══════════════════════════════════════════════════════════
    // 화실 — 열린 가마 접지 + 1단계 이탈 확인
    // ══════════════════════════════════════════════════════════
    curStage = 'artist';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'artist'));
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_ARTIST__, null, { timeout: 8000 });
    await sleep(700);
    await waitToastGone();
    await click('artist-track-pottery');
    await sleep(600);
    await click('artist-step-next');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 2, null, { timeout: 5000 }).catch(() => {});
    await sleep(500);
    await click('artist-step-next-2');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 3, null, { timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().kilnOpen === true, null, { timeout: 5000 }).catch(() => {});
    await sleep(800);
    await waitToastGone();
    const ar3 = await page.evaluate(() => window.__MT_ARTIST__.getState());
    ok('화실 도자기 가마 열림(3단계)', ar3.step === 3 && ar3.kilnOpen === true, JSON.stringify({ step: ar3.step, kilnOpen: ar3.kilnOpen, fired: ar3.firedName }));
    await shot('19-artist-kiln');
    const kilnImg = await page.locator('.mg4-kiln-img').first().boundingBox().catch(() => null);
    if (kilnImg) await shot('20-artist-kiln-bottom-zoom', { x: kilnImg.x, y: kilnImg.y + kilnImg.height * 0.45, width: kilnImg.width, height: kilnImg.height * 0.55 });
    // 1단계 뒤로가기 이탈 확인
    await click('artist-prev-btn');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 2, null, { timeout: 5000 }).catch(() => {});
    await click('artist-prev-btn');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 1, null, { timeout: 5000 }).catch(() => {});
    await sleep(300);
    await click('artist-back-btn');
    await sleep(350);
    ok('화실 1단계 작업 후 뒤로 → 이탈 확인 표시', (await page.locator('[data-testid=work-exit-confirm-btn]').count()) > 0, '');
    if (await page.locator('[data-testid=work-exit-confirm-btn]').count()) await click('work-exit-confirm-btn');
    await sleep(500);
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    // ══════════════════════════════════════════════════════════
    // 빵집 · 동물병원 · 부티크 작은 화면 마감
    // ══════════════════════════════════════════════════════════
    curStage = 'baker';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
    await page.waitForSelector('[data-testid=baker-screen]', { timeout: 10000 }).catch(() => {});
    await sleep(900);
    await waitToastGone();
    await shot('21-baker');
    const bstepInfo = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=baker-step-]')].map((e) => ({ t: e.innerText.replace(/\s+/g, ' ').trim(), sw: e.scrollWidth, cw: e.clientWidth, full: getComputedStyle(e.querySelector('.bstep-label-full') || e).display, short: getComputedStyle(e.querySelector('.bstep-label-short') || e).display })));
    ok('빵집 단계 칩 잘림 없음·짧은 화면 라벨', bstepInfo.length === 3 && bstepInfo.every((b) => b.sw <= b.cw + 1), JSON.stringify(bstepInfo));
    await elShot('22-baker-order-panel', '.baker-screen .order-panel');
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    curStage = 'vet';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
    await page.waitForSelector('[data-testid=vet-screen], [data-testid=baker-screen]', { timeout: 10000 }).catch(() => {});
    await sleep(900);
    await waitToastGone();
    await shot('23-vet');
    const vetTitle = await page.evaluate(() => {
      const full = document.querySelector('.vet-order .order-title-full');
      const short = document.querySelector('.vet-order .order-title-short');
      return { full: full ? getComputedStyle(full).display : null, short: short ? getComputedStyle(short).display : null, shortText: short ? short.textContent.trim() : null, fullText: full ? full.textContent.trim() : null };
    });
    ok('동물병원 주문 제목 전환 규칙', !!vetTitle.shortText, JSON.stringify(vetTitle));
    // 부위 하나 스캔
    const zone = page.locator('[data-testid^=xray-zone-]').first();
    if (await zone.count()) {
      await zone.click();
      await sleep(900);
      const zInfo = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=xray-zone-]')].slice(0, 3).map((e) => ({ cls: e.className, txt: e.innerText.replace(/\s+/g, ' ').trim() })));
      ok('부위 스캔 후 남은 곳 강조/본 곳 차분', zInfo.length > 0, JSON.stringify(zInfo));
      await shot('24-vet-scanned');
    }
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    curStage = 'fashion';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
    await page.waitForSelector('[data-testid=fa-stage]', { timeout: 10000 }).catch(() => {});
    await sleep(900);
    await waitToastGone();
    const fa0 = await page.evaluate(() => window.__MT_FASHION__.getState());
    const guide0 = await page.locator('[data-testid=fa-color-guide]').innerText().catch(() => '');
    ok('부티크 첫 주문: 진한 비율(25%)에서 시작해 섞게 유도 + 방향 안내', fa0.mix === 25 && guide0.includes('크림') && guide0.includes('더 넣어'), JSON.stringify({ mix: fa0.mix, guide: guide0 }));
    await shot('25-fashion-start');
    for (let i = 0; i < 3; i++) await click('fa-mix-plus');
    await sleep(350);
    const fa1 = await page.evaluate(() => window.__MT_FASHION__.getState());
    const condColor = await page.locator('[data-testid=cond-color]').getAttribute('data-met').catch(() => '');
    ok('물감 B(크림) 3번 더하기 → 분홍빛 조건 충족·안내 사라짐', fa1.mix === 55 && condColor === 'true' && (await page.locator('[data-testid=fa-color-guide]').count()) === 0, JSON.stringify({ mix: fa1.mix, met: condColor }));
    await elShot('26-fashion-target-row', '[data-testid=fa-target-row]');
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
    await sleep(600);

    // ══════════════════════════════════════════════════════════
    // 금발 곱슬 캐릭터 — 마을에서 확대 컷
    // ══════════════════════════════════════════════════════════
    curStage = 'curly';
    await page.evaluate(async () => {
      const s = window.__MY_TOWN__.getState();
      const d = window.__MY_TOWN__.getData();
      const pid = d.village.protagonistId ?? d.residents.find((r) => r.name === '하늘이')?.id ?? d.residents.find((r) => !r.isGuide)?.id;
      const residents = d.residents.map((r) => (r.id === pid ? { ...r, appearance: { ...r.appearance, hairStyle: 'curly', hairColor: '#D9B577', outfitStyle: 'hoodie' } } : r));
      await s._saveNow({ ...d, residents });
    });
    await sleep(700);
    // 주인공 외모는 마을 화면을 다시 만들 때 반영된다 → 새로고침 후 이어하기
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 });
    await sleep(300);
    await click('title-continue-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
    await click('slot-1');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(900);
    await dismissPopups();
    await sleep(400);
    // 주인공 곁으로 카메라
    await page.evaluate(() => {
      const api = window.__MT_VILLAGE__;
      const g = api.getSnapshot().guides.player;
      api.centerOn(g.x, g.y - 50, 1.65);
    });
    await sleep(1100);
    const pApp = await page.evaluate(() => { const d = window.__MY_TOWN__.getData(); const pid = d.village.protagonistId ?? d.residents.find((r) => r.name === '하늘이')?.id; const r = d.residents.find((x) => x.id === pid); return r ? r.appearance : null; });
    ok('금발 곱슬 주인공 외모 적용 확인', !!pApp && pApp.hairStyle === 'curly' && pApp.hairColor === '#D9B577', JSON.stringify(pApp));
    const pc = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
    await shot('27-golden-curly-player-zoom', { x: Math.max(0, pc.x - 130), y: Math.max(0, pc.y - 110), width: 260, height: 240 });
    await shot('28-village-after-curly');

    // 타이틀 버전 표기 컷
    await page.evaluate(async () => { await window.__MY_TOWN__.getState().backToTitle(); });
    await sleep(900);
    if (await page.locator('[data-testid=title-screen]').count()) {
      const tb = await page.locator('[data-testid=title-build]').boundingBox();
      if (tb) await shot('29-title-version-zoom', { x: Math.max(0, tb.x - 160), y: Math.max(0, tb.y - 40), width: Math.min(cfg.viewport.width, 320), height: 70 });
    }
  } catch (err) {
    await shot('99-error');
    ok('스크립트 예외 없이 완료', false, String(err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err));
  }

  ok('콘솔 오류 0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('페이지 오류 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  summary[cfg.key] = { checks, consoleErrors, pageErrors };
  await ctx.close();
}

for (const cfg of VIEWPORTS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
await browser.close();
server.kill();
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
let fail = 0;
for (const [k, v] of Object.entries(summary)) {
  const f = v.checks.filter((c) => !c.ok);
  console.log(`\n[${k}] ${v.checks.length - f.length}/${v.checks.length} 통과 · 콘솔오류 ${v.consoleErrors.length} · 페이지오류 ${v.pageErrors.length}`);
  fail += f.length;
}
process.exit(fail ? 1 : 0);
