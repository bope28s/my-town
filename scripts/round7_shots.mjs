/**
 * 라운드7 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 740×360, 912×440, 1280×800
 *  - 저장: screenshots/round7/<viewport>/*.png 및 summary JSON
 *  - 실행: node scripts/round7_shots.mjs   (ONLY=912x440 으로 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round7');
const PORT = Number(process.env.PORT ?? 4337);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '740x360', viewport: { width: 740, height: 360 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false, mobile: false },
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
      await sleep(180);
    }
    return false;
  })();
}

async function runViewport(browser, cfg) {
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

  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[A:${curStage}] ${msg.text()} @${msg.location()?.lineNumber ?? ''}`);
  });
  page.on('pageerror', (err) => pageErrors.push(`[A:${curStage}] ${String(err)}`));
  const SHOT_FILTER = process.env.SHOT_ONLY ? process.env.SHOT_ONLY.split(',') : null;
  const shot = async (p, name) => {
    if (process.env.NO_SHOT === '1') return;
    if (SHOT_FILTER && !SHOT_FILTER.some((k) => name.includes(k))) return;
    const file = path.join(dir, `${name}.png`);
    // 스크린샷 리드백 중에는 Pixi 렌더를 잠시 멈춰 소프트웨어 GPU 컨텍스트가 흔들리지 않게 한다
    await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(true)).catch(() => {});
    await sleep(80);
    try {
      await p.screenshot({ path: file });
    } catch {
      await sleep(400);
      try {
        await p.screenshot({ path: file });
      } catch {
        const sess = await ctx.newCDPSession(p);
        const { data } = await sess.send('Page.captureScreenshot', { format: 'png', fromSurface: false });
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
      }
    } finally {
      await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(false)).catch(() => {});
    }
    await sleep(200);
  };
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const reloadToVillage = async () => {
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(450);
    await tap(page, '[data-testid=title-continue-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(250);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await sleep(900);
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const gdata = () => page.evaluate(() => window.__MY_TOWN__.getData());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const villageWalkFlow = async () => {
    if (process.env.SKIP_WALK === '1') return;
  // ── 2) 마을 내 주인공 이동: 칩 선택 → 링·배너 → 빈 땅 탭 → 걷기 → 도착 정지 ──
  const p0 = (await vsnap()).guides.player;
  await tap(page, '[data-testid=player-chip]');
  await sleep(350);
  const selSnap = await vsnap();
  const selDom = await page.evaluate(() => {
    const chip = document.querySelector('[data-testid=player-chip]');
    const banner = document.querySelector('[data-testid=village-player-move-banner]');
    return {
      chipPressed: chip?.getAttribute('aria-pressed'),
      chipSelectedClass: chip?.classList.contains('is-selected'),
      bannerVisible: !!banner && banner.getBoundingClientRect().width > 0,
      hintVisible: !!document.querySelector('[data-testid=village-hint-wrap]'),
    };
  });
  ok(
    'P4: 좌상단 이름·직업 칩 탭 → 주인공 선택(링 표시·칩 눌림·이동 안내 배너)',
    selSnap.playerWalk.selected === true &&
      selSnap.playerWalk.ringVisible === true &&
      selDom.chipPressed === 'true' &&
      selDom.chipSelectedClass === true &&
      selDom.bannerVisible === true,
    JSON.stringify({ walk: selSnap.playerWalk, selDom }),
  );
  await shot(page, '02-village-player-selected');

  // 길/빈 땅 탭 — 화면 안에서 건물·부지·NPC·배너·지도 버튼을 피한 안전한 목표를 고른다
  const picked = await page.evaluate(() => {
    const api = window.__MT_VILLAGE__;
    const snap = api.getSnapshot();
    const host = document.querySelector('[data-testid=village-canvas]');
    const hr = host.getBoundingClientRect();
    const S = snap.view.scale;
    const ox = snap.view.ox;
    const oy = snap.view.oy;
    const toLogical = (cx, cy) => ({ x: (cx - hr.left - ox) / S, y: (cy - hr.top - oy) / S });
    const actors = [
      { x: snap.guides.mina.x, y: snap.guides.mina.y },
      { x: snap.guides.toto.x, y: snap.guides.toto.y },
      { x: snap.guides.player.x, y: snap.guides.player.y },
      ...snap.residents.map((r) => ({ x: r.x, y: r.y })),
    ];
    const buildings = snap.buildings || [];
    const plots = snap.plots.points || [];
    const okLogical = (lx, ly) => {
      if (lx < 80 || lx > 2320 || ly < 110 || ly > 1540) return false;
      for (const b of buildings) if (Math.abs(lx - b.x) < 170 && ly > b.y - 300 && ly < b.y + 70) return false;
      for (const p of plots) if (Math.abs(lx - p.x) < 110 && ly > p.y - 150 && ly < p.y + 60) return false;
      for (const a of actors) if (Math.abs(lx - a.x) < 70 && ly > a.y - 170 && ly < a.y + 40) return false;
      return true;
    };
    for (const fy of [0.42, 0.52, 0.34, 0.62, 0.26, 0.7]) {
      for (const fx of [0.42, 0.5, 0.34, 0.58, 0.26, 0.66]) {
        const cx = hr.left + hr.width * fx;
        const cy = hr.top + hr.height * fy;
        if (cy < hr.top + 100 || cy > hr.bottom - 66) continue;
        const el = document.elementFromPoint(cx, cy);
        if (!(el && (el.tagName === 'CANVAS' || el.getAttribute('data-testid') === 'village-canvas'))) continue;
        const lg = toLogical(cx, cy);
        if (!okLogical(lg.x, lg.y)) continue;
        const dist = Math.hypot(lg.x - snap.guides.player.x, lg.y - snap.guides.player.y);
        if (dist < 90) continue;
        window.__R7_TARGET__ = { x: lg.x, y: lg.y };
        return { client: { x: cx, y: cy }, logical: lg, dist };
      }
    }
    return null;
  });
  const target = picked ? picked.logical : { x: p0.x - 120, y: p0.y + 60 };
  const targetClient = picked ? picked.client : await page.evaluate(([x, y]) => window.__MT_VILLAGE__.logicalToClient(x, y), [target.x, target.y]);
  const dist0 = Math.hypot(target.x - p0.x, target.y - p0.y);
  await page.mouse.click(targetClient.x, targetClient.y);
  // 걷는 중 상태를 잠깐 관찰
  let sawMoving = false;
  const tStart = Date.now();
  while (Date.now() - tStart < 2000) {
    const s = await vsnap();
    if (s.playerWalk.moving) {
      sawMoving = true;
      break;
    }
    await sleep(30);
  }
  // 도착할 때까지 대기
  let arrived = false;
  const tArr = Date.now();
  while (Date.now() - tArr < 20000) {
    const s = await vsnap();
    if (!s.playerWalk.moving && !s.playerWalk.selected) {
      arrived = true;
      break;
    }
    await sleep(40);
  }
  const afterWalk = await vsnap();
  const movedDist = Math.hypot(afterWalk.guides.player.x - p0.x, afterWalk.guides.player.y - p0.y);
  const reachErr = Math.hypot(afterWalk.guides.player.x - target.x, afterWalk.guides.player.y - target.y);
  ok(
    'P4: 선택 뒤 길/빈 땅 탭 → 주인공이 걸어서 이동하고 도착하면 멈춤(링 해제)',
    dist0 > 40 && sawMoving && arrived && movedDist > 40 && reachErr < 4 && afterWalk.playerWalk.ringVisible === false,
    JSON.stringify({ target, dist0: Math.round(dist0), sawMoving, arrived, movedDist: Math.round(movedDist), reachErr: Math.round(reachErr * 10) / 10, player: afterWalk.guides.player }),
  );
  await shot(page, '03-village-walked');

  // 내 캐릭터 직접 탭 → 선택 + 인사 말풍선
  const pc = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
  await page.mouse.click(pc.x, pc.y);
  await sleep(350);
  const tapPlayerSnap = await vsnap();
  ok(
    'P4: 내 캐릭터를 직접 탭해도 선택(링)되고 인사 말풍선이 뜬다',
    tapPlayerSnap.playerWalk.selected === true && tapPlayerSnap.playerWalk.ringVisible === true && !!tapPlayerSnap.guides.player.bubble,
    JSON.stringify({ walk: tapPlayerSnap.playerWalk, bubble: tapPlayerSnap.guides.player.bubble }),
  );

  // 선택한 상태에서 건물 탭 → 기존대로 가게 실내 입장(터치 충돌 없음)
  const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
  await page.mouse.click(bpt.x, bpt.y);
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await sleep(500);
  const interiorAfterSel = await page.locator('[data-testid=interior-screen]').isVisible().catch(() => false);
  ok('P4: 주인공을 선택한 상태에서도 가게 건물을 누르면 기존처럼 실내로 입장', interiorAfterSel);
  await tap(page, '[data-testid=interior-back-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
  await sleep(800);

  // 선택한 상태에서 빈 부지 탭 → 기존 빈터 동작 유지(걸어가지 않음)
  const prePlot = await vsnap();
  await tap(page, '[data-testid=player-chip]');
  await sleep(300);
  const visiblePlot = await page.evaluate(() => {
    const api = window.__MT_VILLAGE__;
    const snap = api.getSnapshot();
    const host = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    for (const p of snap.plots.points || []) {
      const c = api.logicalToClient(p.x, p.y - 40);
      if (!c) continue;
      if (c.x > host.left + 40 && c.x < host.right - 40 && c.y > host.top + 100 && c.y < host.bottom - 66) {
        const el = document.elementFromPoint(c.x, c.y);
        if (el && (el.tagName === 'CANVAS' || el.getAttribute('data-testid') === 'village-canvas')) return { plotId: p.plotId, client: c };
      }
    }
    return null;
  });
  if (!visiblePlot) throw new Error('화면 안 빈 부지를 찾지 못했어요');
  await page.mouse.click(visiblePlot.client.x, visiblePlot.client.y);
  await sleep(400);
  const postPlot = await vsnap();
  const plotModal = await state();
  const plotUnchanged = Math.hypot(postPlot.guides.player.x - prePlot.guides.player.x, postPlot.guides.player.y - prePlot.guides.player.y) < 1;
  ok(
    'P4: 주인공 선택 중 빈 부지를 누르면 걷지 않고 기존 빈터 동작(안내/짓기)을 유지',
    plotUnchanged && postPlot.playerWalk.selected === false && (plotModal.modal === 'build' || !!plotModal.toast),
    JSON.stringify({ plotId: visiblePlot.plotId, plotUnchanged, selected: postPlot.playerWalk.selected, modal: plotModal.modal, toast: plotModal.toast?.text }),
  );
  await page.evaluate(() => {
    const st = window.__MY_TOWN__.getState();
    if (st.modal === 'build') st.closeBuildShop();
  });
  await sleep(200);
  };

  // ── 1) 플로리스트로 첫 마을 시작 → 첫 안내와 우상단 성장 배지(플로리스트 Lv.2) 겹침 측정 ──
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
  await sleep(450);
  await tap(page, '[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await tap(page, '[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(300);
  await tap(page, '[data-testid=plot-pick-p1]');
  await tap(page, '[data-testid=job-card-florist]');
  await sleep(250);
  await tap(page, '[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(300);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await tap(page, '[data-testid=enter-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
  await sleep(1200);

  const floristOverlap = await page.evaluate(() => {
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: Math.round(b.left * 10) / 10, t: Math.round(b.top * 10) / 10, r: Math.round(b.right * 10) / 10, b: Math.round(b.bottom * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 };
    };
    const overlap = (a, b) => !!a && !!b && !(a.r <= b.l + 0.5 || a.l >= b.r - 0.5 || a.b <= b.t + 0.5 || a.t >= b.b - 0.5);
    const hintWrap = document.querySelector('[data-testid=village-hint-wrap]');
    const hint = document.querySelector('[data-testid=village-hint]');
    const growth = document.querySelector('[data-testid=growth-goal]');
    const chip = document.querySelector('[data-testid=player-chip]');
    const hr = r(hintWrap);
    const gr = r(growth);
    const cr = r(chip);
    return {
      hintText: hint?.innerText?.trim() ?? '',
      growthText: growth?.innerText?.trim() ?? '',
      hint: hr,
      growth: gr,
      chip: cr,
      hintVisible: !!hr && hr.w > 0 && hr.h > 0 && getComputedStyle(hintWrap).display !== 'none',
      overlapGrowth: overlap(hr, gr),
      overlapChip: overlap(hr, cr),
      inViewport: !!hr && hr.l >= -0.5 && hr.r <= window.innerWidth + 0.5 && hr.t >= -0.5 && hr.b <= window.innerHeight + 0.5,
    };
  });
  ok(
    'P2: 플로리스트 첫 안내와 우상단 레벨(성장) 배지가 겹치지 않고 화면 안에 있음',
    floristOverlap.hintVisible &&
      floristOverlap.growthText.includes('플로리스트') &&
      floristOverlap.hintText.length > 0 &&
      !floristOverlap.overlapGrowth &&
      !floristOverlap.overlapChip &&
      floristOverlap.inViewport,
    JSON.stringify(floristOverlap),
  );
  curStage = 'village';
  await shot(page, '01-village-florist-first');

  // ── 3) 나머지 세 가게 짓기(꽃집은 p1에 이미 있음) ──
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 5000 } });
    for (const [pid, job, name] of [
      ['p2', 'vet', '몽글 동물병원'],
      ['p3', 'fashion', '반짝 부티크'],
      ['p4', 'baker', '달콤 베이커리'],
    ]) {
      window.__MY_TOWN__.getState().openBuildShop(pid);
      window.__MY_TOWN__.getState().beginBuildShop(job, name);
      await window.__MY_TOWN__.getState().confirmBuildShop();
      await new Promise((r) => setTimeout(r, 120));
    }
    await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
  });
  await sleep(1400);

  curStage = 'baker1';
  // ── 4) 제빵: 1단계 밀대질 없이 오븐 직행 방지 / 3단계 놓인 토핑 선택·조절·빼기 / 완성 모달 저장 전 닫기 / 저장 실패 원인 분리 ──
  await page.evaluate(async () => {
    await window.__MY_TOWN__.getState().openBaker('free', null, 'baker');
  });
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
  await sleep(600);

  await tap(page, '[data-testid=baker-next-btn]');
  await sleep(300);
  const rollBlocked = await page.evaluate(() => ({
    step: window.__MT_BAKER__.getStep(),
    ready: document.querySelector('[data-testid=baker-next-btn]')?.getAttribute('data-ready'),
    toast: document.querySelector('[data-testid=toast]')?.textContent?.trim() ?? '',
  }));
  ok(
    'P2: 제빵 1단계 밀대질 전에는 오븐에 굽기 → 가 막히고 안내가 뜬다',
    rollBlocked.step === 'dough' && rollBlocked.ready === 'false' && rollBlocked.toast.includes('밀대'),
    JSON.stringify(rollBlocked),
  );
  await shot(page, '04-baker-roll-locked');

  // 밀대질 드래그(좌우 왕복)로 rollProgress ≥ 1 달성
  const pastry = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
  const span = Math.max(18, Math.min(pastry.r * 1.05, 70));
  let readyNow = false;
  for (let pass = 0; pass < 8 && !readyNow; pass++) {
    const y = pastry.y + (pass % 2 === 0 ? 0 : 6);
    await page.mouse.move(pastry.x - span, y);
    await page.mouse.down();
    await page.mouse.move(pastry.x + span, y, { steps: 10 });
    await page.mouse.move(pastry.x - span, y, { steps: 10 });
    await page.mouse.up();
    readyNow = await page.evaluate(() => document.querySelector('[data-testid=baker-next-btn]')?.getAttribute('data-ready') === 'true');
    await sleep(30);
  }
  ok('제빵 1단계: 밀대로 반죽을 펴면 오븐에 굽기가 열린다', readyNow, JSON.stringify({ pastry, span }));
  await tap(page, '[data-testid=baker-next-btn]');
  await page.waitForFunction(() => window.__MT_BAKER__.getStep() === 'bake', null, { timeout: 5000 });
  await sleep(250);
  await tap(page, '[data-testid=baker-quick-btn]'); // 굽기 빠른 완성(노릇노릇)
  await sleep(350);
  await tap(page, '[data-testid=baker-next-btn]'); // 꾸미러 가기
  await page.waitForFunction(() => window.__MT_BAKER__.getStep() === 'decorate', null, { timeout: 5000 });
  await sleep(450);

  curStage = 'baker-decorate';
  // 토핑 올리기 → 누르면 삭제가 아니라 선택
  const pastry2 = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
  await tap(page, '[data-testid=topping-strawberry]');
  await sleep(200);
  await page.mouse.click(pastry2.x, pastry2.y);
  await page.waitForFunction(() => window.__MT_BAKER__.getToppings().length === 1, null, { timeout: 5000 });
  const tAdded = await page.evaluate(() => window.__MT_BAKER__.getToppings());
  await page.mouse.click(pastry2.x, pastry2.y);
  await sleep(300);
  const tSel = await page.evaluate(() => ({
    toppings: window.__MT_BAKER__.getToppings(),
    selected: window.__MT_BAKER__.getSelectedTopping(),
    attr: document.querySelector('[data-testid=baker-screen]')?.getAttribute('data-selected-topping'),
  }));
  ok(
    'P2: 제빵 3단계 이미 놓인 토핑을 누르면 바로 삭제되지 않고 선택된다',
    tAdded.length === 1 && tSel.toppings.length === 1 && tSel.selected === 0 && tSel.attr === '0',
    JSON.stringify({ tAdded, tSel }),
  );
  await shot(page, '05-baker-topping-selected');

  await tap(page, '[data-testid=top-size-up]');
  await tap(page, '[data-testid=top-rot-right]');
  await sleep(250);
  const tTuned = await page.evaluate(() => ({
    toppings: window.__MT_BAKER__.getToppings(),
    sizeText: document.querySelector('[data-testid=top-size-val]')?.textContent?.trim(),
    rotText: document.querySelector('[data-testid=top-rot-val]')?.textContent?.trim(),
  }));
  const baseRot = tSel.toppings[0].rot;
  ok(
    'P2: 선택한 토핑에 크기(×1.15)·회전(45°) 조절이 적용된다',
    Math.abs(tTuned.toppings[0].scale - 1.15) < 0.001 &&
      Math.abs(tTuned.toppings[0].rot - baseRot) > 0.2 &&
      tTuned.sizeText === '×1.15',
    JSON.stringify({ tTuned, baseRot }),
  );
  await tap(page, '[data-testid=top-remove-btn]');
  await sleep(250);
  const tRemoved = await page.evaluate(() => ({ n: window.__MT_BAKER__.getToppings().length, selected: window.__MT_BAKER__.getSelectedTopping() }));
  ok('P2: 선택한 토핑은 [빼기] 버튼으로 뺀다', tRemoved.n === 0 && tRemoved.selected === null, JSON.stringify(tRemoved));

  curStage = 'baker-result';
  // 완성 모달: 저장 전 X·편집으로 돌아가기
  curStage = 'baker-result-open';
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(300);
  await shot(page, '06-baker-result-close');
  const bakerCloseBtn = await page.locator('[data-testid=result-modal] [data-testid=modal-close]').isVisible().catch(() => false);
  const bakerEditBtn = await page.locator('[data-testid=result-edit-close-btn]').isVisible().catch(() => false);
  curStage = 'baker-result-close';
  await tap(page, '[data-testid=result-modal] [data-testid=modal-close]');
  await sleep(300);
  const backToEdit1 = await page.evaluate(() => ({
    modal: !!document.querySelector('[data-testid=result-modal]'),
    screen: !!document.querySelector('[data-testid=baker-screen]'),
    completeVisible: !!document.querySelector('[data-testid=baker-complete-btn]')?.getBoundingClientRect().width,
  }));
  curStage = 'baker-result-reopen';
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(250);
  curStage = 'baker-result-editclose';
  await tap(page, '[data-testid=result-edit-close-btn]');
  await sleep(300);
  const backToEdit2 = await page.evaluate(() => ({
    modal: !!document.querySelector('[data-testid=result-modal]'),
    screen: !!document.querySelector('[data-testid=baker-screen]'),
    completeVisible: !!document.querySelector('[data-testid=baker-complete-btn]')?.getBoundingClientRect().width,
  }));
  ok(
    'P2: 제빵 완성 모달은 저장 전에도 X·편집으로 돌아가기로 편집 화면에 돌아간다',
    bakerCloseBtn && bakerEditBtn && !backToEdit1.modal && backToEdit1.screen && backToEdit1.completeVisible && !backToEdit2.modal && backToEdit2.screen && backToEdit2.completeVisible,
    JSON.stringify({ bakerCloseBtn, bakerEditBtn, backToEdit1, backToEdit2 }),
  );

  // 저장 실패 → 상단 배너는 작품 저장 실패 원인을 분리해 거짓 성공 버튼을 숨긴다
  curStage = 'baker-savefail-setup';
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(250);
  await page.evaluate(() => {
    window.__R7_FAIL_PUT__ = true;
    window.__R7_ORIG_PUT__ = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__R7_FAIL_PUT__) throw new DOMException('QuotaExceededError: 저장 공간이 가득 찼어요', 'QuotaExceededError');
      return window.__R7_ORIG_PUT__.apply(this, args);
    };
  });
  curStage = 'baker-savefail';
  await page.locator('[data-testid=work-name-input]').fill('딸기 쿠키');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=save-fail-box]', { timeout: 8000 });
  await sleep(300);
  const workFail = await page.evaluate(() => {
    const banner = document.querySelector('[data-testid=save-error-banner]');
    const st = window.__MY_TOWN__.getState();
    return {
      kind: st.saveErrorKind,
      works: st.data.works.length,
      bannerKind: banner?.getAttribute('data-error-kind'),
      bannerText: banner?.textContent?.trim() ?? '',
      retryBtn: !!document.querySelector('[data-testid=save-error-retry-btn]'),
      savedBox: !!document.querySelector('[data-testid=saved-box]'),
    };
  });
  ok(
    'P1: 작품 저장 실패 시 상단 배너는 work 원인으로 분리되고 거짓 성공용 [다시 저장] 버튼이 없다',
    workFail.kind === 'work' && workFail.works === 0 && workFail.bannerKind === 'work' && !workFail.retryBtn && !workFail.savedBox && workFail.bannerText.includes('작품 화면의 [다시 저장]'),
    JSON.stringify(workFail),
  );
  await shot(page, '07-baker-save-failed-work');
  // 실패 상태에서 상단 다시 저장을 강제로 불러도 거짓 성공이 없다
  curStage = 'baker-forced-retry';
  const forcedRetry = await page.evaluate(async () => {
    const before = window.__MY_TOWN__.getState().data.works.length;
    const res = await window.__MY_TOWN__.getState().retrySave();
    return { res, before, after: window.__MY_TOWN__.getState().data.works.length, toast: window.__MY_TOWN__.getState().toast?.text ?? '' };
  });
  ok(
    'P1: 작품 저장 실패 상태의 retrySave 는 성공을 알리지 않는다',
    forcedRetry.res === false && forcedRetry.after === 0 && !forcedRetry.toast.includes('저장했어요'),
    JSON.stringify(forcedRetry),
  );
  // 복구 후 작품 화면의 다시 저장으로 정상 저장
  curStage = 'baker-resave';
  await page.evaluate(() => {
    window.__R7_FAIL_PUT__ = false;
    IDBObjectStore.prototype.put = window.__R7_ORIG_PUT__;
  });
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
  await sleep(400);
  const savedOk = await page.evaluate(() => ({
    works: window.__MY_TOWN__.getState().data.works.length,
    saveError: window.__MY_TOWN__.getState().saveError,
    banner: !!document.querySelector('[data-testid=save-error-banner]'),
  }));
  ok('P1: 작품 화면의 다시 저장으로 실제 저장·보상이 끝나고 상단 오류 배너도 사라진다', savedOk.works === 1 && !savedOk.saveError && !savedOk.banner, JSON.stringify(savedOk));
  curStage = 'baker-leave-interior';
  await tap(page, '[data-testid=result-interior-btn]');
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await sleep(450);
  await tap(page, '[data-testid=interior-back-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
  await sleep(800);

  curStage = 'fashion';
  // ── 5) 부티크: 장식 도구 상태로 크게 그리기 진입 → 붓으로 전환 / 큰 바와 드래그 동작 일치 / 완성 모달 닫기 ──
  await page.evaluate(async () => {
    await window.__MY_TOWN__.getState().openBaker('free', null, 'fashion');
  });
  curStage = 'fashion-on';
  await page.waitForSelector('[data-testid=fashion-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=fashion-canvas]', { timeout: 8000 });
  await sleep(500);
  await tap(page, '[data-testid=fashion-tool-deco]');
  await sleep(300);
  await tap(page, '[data-testid=fashion-deco-pearl]');
  await sleep(300);
  const beforeBig = await page.locator('[data-testid=fashion-screen]').getAttribute('data-tool');
  await tap(page, '[data-testid=fashion-big-toggle]');
  await sleep(450);
  const bigState = await page.evaluate(() => ({
    screenTool: document.querySelector('[data-testid=fashion-screen]')?.getAttribute('data-tool'),
    canvasTool: document.querySelector('[data-testid=fashion-canvas]')?.getAttribute('data-tool'),
    big: document.querySelector('[data-testid=fashion-screen]')?.getAttribute('data-big'),
    brushPressed: document.querySelector('[data-testid=fashion-big-brush]')?.getAttribute('aria-pressed'),
    eraserPressed: document.querySelector('[data-testid=fashion-big-eraser]')?.getAttribute('aria-pressed'),
    badge: document.querySelector('[data-testid=fashion-tool-badge]')?.textContent?.trim() ?? '',
    summary: document.querySelector('[data-testid=fashion-summary]')?.textContent?.trim() ?? '',
  }));
  ok(
    'P0: 부티크 장식 상태에서 크게 그리기 진입 → 도구가 붓으로 바뀌어 바·배지·캔버스 상태가 일치',
    beforeBig === 'deco' && bigState.big === 'true' && bigState.screenTool === 'brush' && bigState.canvasTool === 'brush' && bigState.brushPressed === 'true' && bigState.eraserPressed === 'false' && bigState.badge.startsWith('붓'),
    JSON.stringify({ beforeBig, bigState }),
  );
  await shot(page, '08-fashion-big-brush');

  // 드래그 → 붓질만 늘고 장식은 찍히지 않는다
  const fbox = await page.locator('[data-testid=fashion-canvas]').boundingBox();
  const fx = fbox.x + fbox.width * 0.5;
  const fy = fbox.y + fbox.height * 0.5;
  await page.mouse.move(fx - 20, fy);
  await page.mouse.down();
  await page.mouse.move(fx + 20, fy + 14, { steps: 6 });
  await page.mouse.up();
  await sleep(400);
  const dragSummary = await page.evaluate(() => document.querySelector('[data-testid=fashion-summary]')?.textContent?.trim() ?? '');
  const strokeCount = Number(/붓질 (\d+)/.exec(dragSummary)?.[1] ?? 0);
  const decoCount = Number(/장식 (\d+)/.exec(dragSummary)?.[1] ?? -1);
  ok('P0: 크게 그리기에서 드래그하면 장식이 찍히지 않고 붓질이 그려진다', strokeCount >= 1 && decoCount === 0, dragSummary);

  curStage = 'fashion-result';
  await tap(page, '[data-testid=fashion-big-toggle]');
  await sleep(300);
  await tap(page, '[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(300);
  await shot(page, '09-fashion-result-close');
  const fashionClose = await page.locator('[data-testid=result-modal] [data-testid=modal-close]').isVisible().catch(() => false);
  const fashionEdit = await page.locator('[data-testid=result-edit-close-btn]').isVisible().catch(() => false);
  await tap(page, '[data-testid=result-modal] [data-testid=modal-close]');
  await sleep(300);
  const fBack1 = await page.evaluate(() => ({
    modal: !!document.querySelector('[data-testid=result-modal]'),
    screen: !!document.querySelector('[data-testid=fashion-screen]'),
    completeVisible: !!document.querySelector('[data-testid=fashion-complete-btn]')?.getBoundingClientRect().width,
  }));
  await tap(page, '[data-testid=fashion-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(250);
  await tap(page, '[data-testid=result-edit-close-btn]');
  await sleep(300);
  const fBack2 = await page.evaluate(() => ({
    modal: !!document.querySelector('[data-testid=result-modal]'),
    screen: !!document.querySelector('[data-testid=fashion-screen]'),
    completeVisible: !!document.querySelector('[data-testid=fashion-complete-btn]')?.getBoundingClientRect().width,
  }));
  ok(
    'P2: 부티크 완성 모달도 저장 전 X·편집으로 돌아가기로 편집 화면에 돌아간다',
    fashionClose && fashionEdit && !fBack1.modal && fBack1.screen && fBack1.completeVisible && !fBack2.modal && fBack2.screen && fBack2.completeVisible,
    JSON.stringify({ fashionClose, fashionEdit, fBack1, fBack2 }),
  );
  curStage = 'fashion-leave';
  await tap(page, '[data-testid=fashion-back-btn]');
  await sleep(350);
  if (await page.locator('[data-testid=work-exit-confirm-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=work-exit-confirm-btn]');
    await sleep(450);
  }
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
    curStage = 'fashion-interior-back';
    await tap(page, '[data-testid=interior-back-btn]');
    await sleep(500);
  }
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
  await sleep(700);

  curStage = 'vet';
  // ── 6) 동물병원: '따뜻한 찜질팩' 포함 모든 도구 이름이 카드 테두리 안에 들어온다 ──
  curStage = 'vet-interior';
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('vet'));
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await sleep(600);
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=vet-screen]', { timeout: 8000 });
  await sleep(400);
  await tap(page, '[data-testid=vet-next-btn]');
  await page.waitForSelector('[data-testid=vet-match-tools]', { timeout: 8000 });
  await sleep(450);
  const vetTools = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.vet-tool-card')).map((card) => {
      const c = card.getBoundingClientRect();
      const n = card.querySelector('.shape-name')?.getBoundingClientRect();
      const name = card.querySelector('.shape-name')?.textContent?.trim() ?? '';
      const inside = !!n && n.left >= c.left - 0.8 && n.right <= c.right + 0.8 && n.top >= c.top - 0.8 && n.bottom <= c.bottom + 0.8;
      return { id: card.getAttribute('data-testid'), name, inside, card: { w: Math.round(c.width), h: Math.round(c.height) }, text: n ? { w: Math.round(n.width), h: Math.round(n.height) } : null };
    });
  });
  const warm = vetTools.find((t) => t.id === 'vet-tool-warm_pack');
  ok(
    'P2: 동물병원 따뜻한 찜질팩 등 도구 이름이 카드 테두리 밖으로 넘치지 않는다',
    vetTools.length === 6 && vetTools.every((t) => t.inside) && !!warm && warm.inside,
    JSON.stringify(vetTools),
  );
  await shot(page, '10-vet-tools');
  curStage = 'vet-leave';
  await tap(page, '[data-testid=vet-back-btn]');
  await sleep(350);
  if (await page.locator('[data-testid=work-exit-confirm-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=work-exit-confirm-btn]');
    await sleep(450);
  }
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=interior-back-btn]');
    await sleep(500);
  }
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
  await sleep(700);

  let walkRan = false;
  curStage = 'conflict';
  // ── 7) 슬롯 충돌 E2E: 작품 저장 충돌 → 확인/최신 불러오기 뒤에도 제작 화면 조작 가능 / 삭제된 슬롯 충돌 ──
  if ((!cfg.mobile || cfg.key === '912x440' || cfg.key === '1280x800') && process.env.SKIP_CONFLICT !== '1') {
    // 두 번째 탭은 타이틀(캔버스 없음)에서 IndexedDB 에만 새 버전을 쓴다 —
    // 같은 기기에서 다른 탭이 먼저 저장한 상황을 만들면서 WebGL 컨텍스트 경쟁을 피한다
    const bumpSlotFromOtherTab = async (coinsDelta) => {
      const p2 = await ctx.newPage();
      p2.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(`[B] ${msg.text()} @${msg.location()?.url ?? ''}`);
      });
      p2.on('pageerror', (err) => pageErrors.push(`[B] ${String(err)}`));
      await p2.goto(URL, { waitUntil: 'load' });
      await p2.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
      await sleep(350);
      const res = await p2.evaluate(
        (delta) =>
          new Promise((resolve, reject) => {
            const openReq = indexedDB.open('my-town-db');
            openReq.onerror = () => reject(openReq.error);
            openReq.onsuccess = () => {
              const db = openReq.result;
              const tx = db.transaction(['slots', 'villages'], 'readwrite');
              const slots = tx.objectStore('slots');
              const villages = tx.objectStore('villages');
              let out = null;
              tx.oncomplete = () => resolve(out);
              tx.onerror = () => reject(tx.error);
              tx.onabort = () => reject(tx.error);
              const g = slots.get(1);
              g.onsuccess = () => {
                const slot = g.result;
                if (!slot) {
                  reject(new Error('slot missing'));
                  return;
                }
                const gv = villages.get(slot.villageId);
                gv.onsuccess = () => {
                  const vlg = gv.result;
                  slot.revision = (slot.revision ?? 0) + 1;
                  slot.updatedAt = Date.now();
                  vlg.coins += delta;
                  vlg.updatedAt = Date.now();
                  slots.put(slot);
                  villages.put(vlg);
                  out = { coins: vlg.coins, revision: slot.revision };
                };
              };
            };
          }),
        coinsDelta,
      );
      await p2.close();
      return res;
    };

    // A 탭: 빵집 자유 창작으로 들어가 꾸미기 단계까지
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'baker');
    });
    await page.waitForSelector('[data-testid=baker-screen]', { timeout: 8000 });
    await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
    await sleep(500);
    await tap(page, '[data-testid=baker-quick-btn]');
    await sleep(500);

    // B 탭이 먼저 새 버전을 저장
    const bumpB = await bumpSlotFromOtherTab(13);
    const coinsB = bumpB.coins;

    // A 탭 저장 → 충돌 → 확인 → 화면·세션 유지 확인
    await tap(page, '[data-testid=baker-complete-btn]');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
    await sleep(250);
    await tap(page, '[data-testid=save-work-btn]');
    await page.waitForSelector('[data-testid=slot-conflict-modal]', { timeout: 8000 });
    await sleep(400);
    const conflictKind = await page.locator('[data-testid=slot-conflict-modal]').getAttribute('data-conflict-kind');
    await shot(page, '11-slot-conflict-activity');
    await tap(page, '[data-testid=slot-conflict-ok-btn]');
    await sleep(400);
    const afterOk = await page.evaluate(() => ({
      modal: !!document.querySelector('[data-testid=slot-conflict-modal]'),
      conflict: window.__MY_TOWN__.getState().saveConflict,
      screen: window.__MY_TOWN__.getState().screen,
      bakerScreen: !!document.querySelector('[data-testid=baker-screen]'),
      backBtn: !!document.querySelector('[data-testid=baker-back-btn]')?.getBoundingClientRect().width,
      completeBtn: !!document.querySelector('[data-testid=baker-complete-btn]')?.getBoundingClientRect().width,
      canvas: document.querySelectorAll('[data-testid=baker-canvas] canvas').length,
      coins: window.__MY_TOWN__.getState().data?.village.coins,
      baker: !!window.__MY_TOWN__.getState().baker,
    }));
    ok(
      'P1: 작품 저장 충돌 안내에서 확인을 눌러도 제작 화면·조작 버튼이 그대로 남고 최신 저장을 불러왔다',
      conflictKind === 'changed' && !afterOk.modal && afterOk.conflict === false && afterOk.screen === 'baker' && afterOk.bakerScreen && afterOk.backBtn && afterOk.completeBtn && afterOk.canvas >= 1 && afterOk.coins === coinsB && afterOk.baker,
      JSON.stringify({ conflictKind, afterOk }),
    );
    await shot(page, '12-conflict-after-ok');

    // 최신 저장 다시 불러오기 경로
    const bumpB2 = await bumpSlotFromOtherTab(5);
    const coinsB2 = bumpB2.coins;
    await tap(page, '[data-testid=baker-complete-btn]');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
    await sleep(250);
    await tap(page, '[data-testid=save-work-btn]');
    await page.waitForSelector('[data-testid=slot-conflict-modal]', { timeout: 8000 });
    await sleep(350);
    await tap(page, '[data-testid=slot-conflict-reload-btn]');
    await sleep(450);
    const afterReload = await page.evaluate(() => ({
      modal: !!document.querySelector('[data-testid=slot-conflict-modal]'),
      conflict: window.__MY_TOWN__.getState().saveConflict,
      screen: window.__MY_TOWN__.getState().screen,
      bakerScreen: !!document.querySelector('[data-testid=baker-screen]'),
      backBtn: !!document.querySelector('[data-testid=baker-back-btn]')?.getBoundingClientRect().width,
      completeBtn: !!document.querySelector('[data-testid=baker-complete-btn]')?.getBoundingClientRect().width,
      coins: window.__MY_TOWN__.getState().data?.village.coins,
      baker: !!window.__MY_TOWN__.getState().baker,
    }));
    ok(
      'P1: 충돌 안내에서 최신 저장 다시 불러오기를 눌러도 화면·세션이 유지되고 조작 버튼이 있다',
      !afterReload.modal && afterReload.conflict === false && afterReload.screen === 'baker' && afterReload.bakerScreen && afterReload.backBtn && afterReload.completeBtn && afterReload.coins === coinsB2 && afterReload.baker,
      JSON.stringify({ coinsB2, afterReload }),
    );
    await shot(page, '13-conflict-after-reload');

    // 빵집 화면 나가기 → 마을
    await tap(page, '[data-testid=baker-back-btn]');
    await sleep(350);
    if (await page.locator('[data-testid=work-exit-confirm-btn]').isVisible().catch(() => false)) {
      await tap(page, '[data-testid=work-exit-confirm-btn]');
      await sleep(500);
    }
    if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
      await tap(page, '[data-testid=interior-back-btn]');
      await sleep(500);
    }
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(700);

    curStage = 'deleted-conflict';
    if (process.env.SKIP_DELETED !== '1') {
    // 마을 주인공 이동 검증은 무거운 화면 전환 뒤(여기)에서 수행해 GPU 컨텍스트를 아껴 쓴다
    curStage = 'village-walk';
    await villageWalkFlow();
    walkRan = true;
    curStage = 'deleted-conflict';
    // 삭제된 슬롯 충돌: 다른 탭이 슬롯 1 을 지운 것과 같은 IndexedDB 외부 변경 → 이 탭 저장 시도 → missing 충돌 안내 → 확인 시 타이틀
    // (같은 출처의 추가 탭은 소프트 GPU 환경에서 렌더러 메모리가 모자라 깨지므로, 공유 저장소에 대한 외부 삭제를 직접 반영한다)
    curStage = 'deleted-conflict';
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const openReq = indexedDB.open('my-town-db');
          openReq.onerror = () => reject(openReq.error);
          openReq.onsuccess = () => {
            const db = openReq.result;
            const names = ['slots', 'villages', 'residents', 'jobProgress', 'itemUnlocks', 'buildings', 'placements', 'works', 'missions', 'settings'];
            const tx = db.transaction(names, 'readwrite');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
            const slots = tx.objectStore('slots');
            const g = slots.get(1);
            g.onsuccess = () => {
              const slot = g.result;
              const villageId = slot?.villageId;
              slots.delete(1);
              if (villageId) {
                tx.objectStore('villages').delete(villageId);
                for (const sname of ['residents', 'jobProgress', 'itemUnlocks', 'buildings', 'placements', 'works', 'missions']) {
                  const store = tx.objectStore(sname);
                  if (store.indexNames.contains('villageId')) {
                    const req = store.index('villageId').openCursor(IDBKeyRange.only(villageId));
                    req.onsuccess = (ev) => {
                      const c = ev.target.result;
                      if (c) {
                        c.delete();
                        c.continue();
                      }
                    };
                  }
                }
              }
              tx.objectStore('settings').delete(1);
            };
          };
        }),
    );
    await sleep(200);

    await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      await st._saveNow({ ...st.data, village: { ...st.data.village, coins: st.data.village.coins + 1 } });
    });
    await page.waitForSelector('[data-testid=slot-conflict-modal]', { timeout: 8000 });
    await sleep(400);
    const delConflict = await page.evaluate(async () => {
      const kind = document.querySelector('[data-testid=slot-conflict-modal]')?.getAttribute('data-conflict-kind');
      const title = document.querySelector('.save-conflict-title')?.textContent?.trim() ?? '';
      const hasReloadBtn = !!document.querySelector('[data-testid=slot-conflict-reload-btn]');
      // IndexedDB 에 오래된 마을이 다시 쓰이지 않았는지 직접 확인
      const slot = await new Promise((resolve) => {
        const req = indexedDB.open('my-town-db');
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction('slots', 'readonly');
            const g = tx.objectStore('slots').get(1);
            g.onsuccess = () => resolve(g.result ?? null);
            g.onerror = () => resolve('err');
          } catch {
            resolve('err');
          }
        };
        req.onerror = () => resolve('err');
      });
      return { kind, title, hasReloadBtn, slot, modal: !!document.querySelector('[data-testid=slot-conflict-modal]'), screen: window.__MY_TOWN__.getState().screen };
    });
    ok(
      'P1: 다른 탭에서 슬롯을 삭제한 뒤 저장하면 조용히 넘어가지 않고 삭제 충돌 모달이 뜨며 DB 를 되살리지 않는다',
      delConflict.modal && delConflict.kind === 'missing' && delConflict.title.includes('지웠어요') && !delConflict.hasReloadBtn && delConflict.slot === null,
      JSON.stringify(delConflict),
    );
    await shot(page, '14-slot-conflict-deleted');
    await tap(page, '[data-testid=slot-conflict-ok-btn]');
    await sleep(500);
    const afterDelOk = await page.evaluate(() => ({
      titleScreen: !!document.querySelector('[data-testid=title-screen]'),
      screen: window.__MY_TOWN__.getState().screen,
      data: !!window.__MY_TOWN__.getState().data,
      conflict: window.__MY_TOWN__.getState().saveConflict,
    }));
    ok(
      'P1: 삭제된 슬롯 충돌 안내에서 확인하면 오래된 데이터를 버리고 타이틀로 돌아간다',
      afterDelOk.titleScreen && afterDelOk.screen === 'title' && !afterDelOk.data && !afterDelOk.conflict,
      JSON.stringify(afterDelOk),
    );
    await shot(page, '15-title-after-deleted');
    }
  }

  if (!walkRan && !cfg.mobile) {
    /* mobile non-conflict already handled below */
  }
  if (!walkRan) {
    curStage = 'village-walk';
    await villageWalkFlow();
    walkRan = true;
  }
  // 콘솔·페이지 오류 요약
  ok('콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

  await ctx.close();
  const fails = checks.filter((c) => !c.ok);
  console.log(`  → ${checks.length - fails.length}/${checks.length} 통과`);
  return { key: cfg.key, checks, consoleErrors, pageErrors, fails: fails.length };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PATH: `/workspace/tools/node-v20.18.0-linux-x64/bin:${process.env.PATH ?? ''}` },
  });
  try {
    const up = await waitForServer(URL);
    if (!up) throw new Error('preview server failed');
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'] });
    const results = [];
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      try {
        results.push(await runViewport(browser, cfg));
      } catch (e) {
        console.error(`\n[${cfg.key}] ERROR`, e);
        results.push({ key: cfg.key, error: String(e), checks: [], fails: 999 });
      }
    }
    await browser.close();
    const sumName = ONLY ? `summary-${ONLY.join('_')}.json` : 'summary.json';
    fs.writeFileSync(path.join(OUT, sumName), JSON.stringify(results, null, 2));
    console.log('\n════════════════════ SUMMARY ════════════════');
    for (const r of results) {
      if (r.error) console.log(`✗ ${r.key}: ERROR ${r.error}`);
      else console.log(`${r.fails === 0 ? '✓' : '✗'} ${r.key}: ${r.checks.filter((c) => c.ok).length}/${r.checks.length} 통과`);
    }
    process.exitCode = results.some((r) => r.fails > 0) ? 1 : 0;
  } finally {
    server.kill('SIGTERM');
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
