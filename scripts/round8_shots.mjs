/**
 * 라운드8 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 740×360, 912×440, 1280×800
 *  - 저장: screenshots/round8/<viewport>/*.png 및 summary JSON
 *  - 실행: node scripts/round8_shots.mjs   (ONLY=912x440 으로 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round8');
const PORT = Number(process.env.PORT ?? 4338);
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
    if (process.env.VERBOSE) console.log('    (check at', Date.now() % 100000, ')');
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
    if (msg.type() === 'error') { consoleErrors.push(`[A:${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`); console.log('    !! console.error at', curStage, Date.now() % 100000, JSON.stringify(msg.text()).slice(0, 120)); }
  });
  page.on('pageerror', (err) => pageErrors.push(`[A:${curStage}] ${String(err)}`));
  let p2 = null;

  const SKIP_SHOTS = process.env.SKIP_SHOTS ? process.env.SKIP_SHOTS.split(',') : [];
  const shot = async (p, name, opts = {}) => {
    if (process.env.NO_SHOT === '1') return;
    if (SKIP_SHOTS.some((k) => name.includes(k))) return;
    const file = path.join(dir, `${name}.png`);
    // 모달 위 스크린샷은 DOM 오버레이만 보이므로 Pixi 렌더를 멈추지 않는다(일시정지 상태에서 스크린샷 리드백을 하면
    // 소프트웨어 GL 컨텍스트가 흔들려 다음 Pixi 화면에서 셰이더 오류가 날 수 있음)
    const pause = opts.noPause ? false : true;
    if (pause) {
      await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(true)).catch(() => {});
      await sleep(80);
    }
    try {
      if (opts.cdp) {
        const sess = await ctx.newCDPSession(p);
        const { data } = await sess.send('Page.captureScreenshot', { format: 'png', fromSurface: false }).catch(() => ({ data: null }));
        await sess.detach().catch(() => {});
        if (data) fs.writeFileSync(file, Buffer.from(data, 'base64'));
        else await p.screenshot({ path: file });
      } else {
        await p.screenshot({ path: file });
      }
    } catch {
      await sleep(400);
      await p.screenshot({ path: file });
    } finally {
      if (pause) await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(false)).catch(() => {});
    }
    await sleep(150);
  };
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
  const waitArrived = async (timeoutMs = 25000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await vsnap();
      if (!s.playerWalk.moving) return true;
      await sleep(40);
    }
    return false;
  };

  try {
    // ── 0) 새 마을 시작: p1 · 꽃집 · 하늘이 ──
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(400);
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(220);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(250);
    await tap(page, '[data-testid=plot-pick-p1]');
    await tap(page, '[data-testid=job-card-florist]');
    await sleep(200);
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(220);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tap(page, '[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await sleep(1100);

    // ── 1) 초기 이름표(P2-9): 세 이름표가 각자 발밑 근처에 있고 서로 겹치지 않는다 ──
    curStage = 'tags';
    const tagSnap = await vsnap();
    const tagS = tagSnap.view.scale;
    const tagInfo = ['mina', 'toto', 'player'].map((k) => {
      const g = tagSnap.guides[k];
      return { k, ax: Math.round(g.x), ay: Math.round(g.y), tx: Math.round(g.tag.x), ty: Math.round(g.tag.y), w: Math.round(g.tag.w), h: Math.round(g.tag.h), dy: Math.round(g.tag.y - g.y), dx: Math.round(g.tag.x - g.x), dxPx: Math.round((g.tag.x - g.x) * tagS), dyPx: Math.round((g.tag.y - g.y) * tagS) };
    });
    const tagRects = tagInfo.map((t) => ({ l: t.tx - t.w / 2, r: t.tx + t.w / 2, t: t.ty, b: t.ty + t.h }));
    const tagOverlap = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
    let overlaps = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (tagOverlap(tagRects[i], tagRects[j])) overlaps++;
    // 화면 픽셀 기준: 발밑에서 옆으로 110px 이내, 위로는 머리 위(최대 100px)·아래로는 40px 이내
    const nearFeet = tagInfo.every((t) => t.dyPx >= -100 && t.dyPx <= 40 && Math.abs(t.dxPx) <= 110);
    ok(
      'P2-9: 초기 이름표 3개가 각자 캐릭터 발밑 근처(화면 픽셀 기준 옆 110px·위 100px 이내)에 붙고 서로 겹치지 않는다',
      overlaps === 0 && nearFeet,
      JSON.stringify({ overlaps, tags: tagInfo }),
    );
    await shot(page, '01-village-initial-tags');

    // ── 2) 넓게 지은 가게(p3·p4·p7)로 포커스 뷰가 멀어지게 한 뒤, 주인공을 선택하면 카메라가 주인공을 따라간다(P2-8a) ──
    curStage = 'far-shops';
    await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 5000 } });
      for (const [pid, job, name] of [
        ['p3', 'vet', '몽글 동물병원'],
        ['p4', 'fashion', '반짝 부티크'],
        ['p7', 'baker', '달콤 베이커리'],
      ]) {
        window.__MY_TOWN__.getState().openBuildShop(pid);
        window.__MY_TOWN__.getState().beginBuildShop(job, name);
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 120));
      }
      await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
      window.__MT_VILLAGE__?.focusView();
    });
    await sleep(1200);
    const canvasRect = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    });
    const inCanvas = (pt) => !!pt && pt.x > canvasRect.l + 6 && pt.x < canvasRect.r - 6 && pt.y > canvasRect.t + 16 && pt.y < canvasRect.b - 64;
    // 먼저 전체 보기로 되돌린 뒤 충분히 확대해, 지도를 끌어 주인공을 화면 밖으로 보낸다(실제 플레이에서 확대한 화면과 같은 상태)
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(700);
    await page.evaluate(() => {
      const api = window.__MT_VILLAGE__;
      for (let i = 0; i < 9; i++) api.zoomBy(1.18);
    });
    await sleep(400);
    let pcBefore = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
    for (let i = 0; i < 8 && inCanvas(pcBefore); i++) {
      const cx = (canvasRect.l + canvasRect.r) / 2;
      const cy = (canvasRect.t + canvasRect.b) / 2;
      // 주인공이 중심보다 왼쪽이면 지도를 왼쪽으로 끌어 카메라를 오른쪽으로 옮긴다(반대도 대칭)
      const dirX = pcBefore.x < cx ? -1 : 1;
      const dirY = pcBefore.y < cy ? -1 : 1;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + dirX * 260, cy + dirY * 130, { steps: 8 });
      await page.mouse.up();
      await sleep(220);
      pcBefore = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
    }
    const offBefore = !inCanvas(pcBefore);
    await tap(page, '[data-testid=player-chip]');
    await sleep(500);
    let pcAfter = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
    for (let i = 0; i < 20 && !inCanvas(pcAfter); i++) {
      await sleep(200);
      pcAfter = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
    }
    const selDom = await page.evaluate(() => {
      const chip = document.querySelector('[data-testid=player-chip]');
      const af = getComputedStyle(chip, '::after').content || '';
      return { selected: chip.classList.contains('is-selected'), walking: chip.classList.contains('is-walking'), after: af, banner: !!document.querySelector('[data-testid=village-player-move-banner]') };
    });
    const selSnap = await vsnap();
    ok(
      'P2-8a: 화면 밖 주인공을 좌상단 칩으로 선택하면 카메라가 부드럽게 주인공 쪽으로 이동해 화면 안에 보인다',
      offBefore && inCanvas(pcAfter) && selSnap.playerWalk.selected === true && selSnap.playerWalk.ringVisible === true,
      JSON.stringify({ pcBefore: pcBefore && { x: Math.round(pcBefore.x), y: Math.round(pcBefore.y) }, pcAfter: pcAfter && { x: Math.round(pcAfter.x), y: Math.round(pcAfter.y) }, canvasRect, offBefore, inCanvas: inCanvas(pcAfter) }),
    );
    ok(
      "P2-8b: 목적지를 고르기 전(단순 선택)에는 '걷는 중' 배지·표시가 뜨지 않는다",
      selDom.selected && !selDom.walking && !selDom.after.includes('걷는 중') && selSnap.playerWalk.moving === false && selDom.banner,
      JSON.stringify(selDom),
    );
    await shot(page, '02-village-player-selected');

    // ── 3) 선택 중 빈 땅을 누르면 걸어간다 — 걷는 동안에만 '걷는 중', 도착해도 선택 유지(P2-8b·c) ──
    curStage = 'walk';
    const walkPick = await page.evaluate(() => {
      const api = window.__MT_VILLAGE__;
      const t = window.__MT_TERRAIN__;
      const snap = api.getSnapshot();
      const host = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
      const fx = snap.guides.player.x;
      const fy = snap.guides.player.y;
      for (const [dx, dy] of [[150, 30], [130, 70], [-140, 50], [170, -30], [90, 110], [-120, 110], [200, 0], [60, -120]]) {
        const tx = fx + dx;
        const ty = fy + dy;
        if (!t.isWalkablePoint(tx, ty)) continue;
        const c = api.logicalToClient(tx, ty);
        if (!c || c.x < host.left + 16 || c.x > host.right - 16 || c.y < host.top + 70 || c.y > host.bottom - 76) continue;
        const el = document.elementFromPoint(c.x, c.y);
        if (!(el && (el.tagName === 'CANVAS' || el.getAttribute('data-testid') === 'village-canvas'))) continue;
        const plan = t.planWalk(fx, fy, tx, ty);
        if (!plan.path.length) continue;
        const end = plan.path[plan.path.length - 1];
        if (Math.hypot(end.x - fx, end.y - fy) < 50) continue;
        return { client: c, tx, ty, end, pathLen: plan.path.length };
      }
      return null;
    });
    ok('P2-8c: 주인공 선택 중 빈 땅(초원)을 누를 곳을 찾음', !!walkPick, JSON.stringify(walkPick));
    let sawWalking = false;
    let walkDom = null;
    let arrived = false;
    if (walkPick) {
      await page.mouse.click(walkPick.client.x, walkPick.client.y);
      const t0 = Date.now();
      while (Date.now() - t0 < 1800) {
        const s = await vsnap();
        if (s.playerWalk.moving) {
          sawWalking = true;
          walkDom = await page.evaluate(() => {
            const chip = document.querySelector('[data-testid=player-chip]');
            return { walking: chip.classList.contains('is-walking'), after: getComputedStyle(chip, '::after').content || '', target: window.__MT_VILLAGE__.getSnapshot().playerWalk.target };
          });
          await shot(page, '03-village-walking');
          break;
        }
        await sleep(25);
      }
      arrived = await waitArrived(15000);
    }
    await sleep(120);
    const afterWalk = await vsnap();
    const afterDom = await page.evaluate(() => {
      const chip = document.querySelector('[data-testid=player-chip]');
      return { selected: chip.classList.contains('is-selected'), walking: chip.classList.contains('is-walking'), after: getComputedStyle(chip, '::after').content || '' };
    });
    const moved = walkPick ? Math.hypot(afterWalk.guides.player.x - walkPick.end.x, afterWalk.guides.player.y - walkPick.end.y) : 999;
    ok(
      "P2-8b/c: 빈 땅을 누르면 걸어가고, 걷는 동안에만 '걷는 중'(칩 is-walking·::after·snapshot.moving)이며 도착하면 선택(이동 모드)이 유지된다",
      !!walkPick && sawWalking && !!walkDom && walkDom.walking && walkDom.after.includes('걷는 중') && walkDom.target !== null && arrived && moved < 6 && afterWalk.playerWalk.moving === false && afterDom.selected === true && !afterDom.walking && !afterDom.after.includes('걷는 중'),
      JSON.stringify({ sawWalking, walkDom, arrived, moved: Math.round(moved * 10) / 10, afterWalk: afterWalk.playerWalk, afterDom }),
    );

    // ── 4) 개울 위를 누르면 물속에 들어가지 않고 물가에서 멈춘다(P2-7) ──
    curStage = 'water';
    await page.evaluate(() => window.__MT_VILLAGE__.walkPlayerTo(1400, 920));
    const arrivedWater = await waitArrived(20000);
    await sleep(100);
    const waterRes = await page.evaluate(() => {
      const p = window.__MT_VILLAGE__.getSnapshot().guides.player;
      return { x: p.x, y: p.y, water: window.__MT_TERRAIN__.isWaterAt(p.x, p.y), walkable: window.__MT_TERRAIN__.isWalkablePoint(p.x, p.y) };
    });
    ok(
      'P2-7: 개울(물)을 눌러도 물속으로 걸어가지 않고 같은 쪽 걸을 수 있는 물가에서 멈춘다',
      arrivedWater && waterRes.water === false && waterRes.walkable === true && waterRes.x < 1345,
      JSON.stringify(waterRes),
    );
    await shot(page, '04-village-water-stopped');

    // ── 5) 강 건너편을 누르면 나무다리를 경유해 건너간다(P2-7) ──
    curStage = 'bridge';
    const bridgeTarget = { x: 1770, y: 900 };
    await page.evaluate(([x, y]) => window.__MT_VILLAGE__.walkPlayerTo(x, y), [bridgeTarget.x, bridgeTarget.y]);
    let sawBridgeTarget = false;
    let sawBridgePlayer = false;
    let shotBridge = false;
    const tb = Date.now();
    while (Date.now() - tb < 30000) {
      const s = await vsnap();
      const tgt = s.playerWalk.target;
      const pl = s.guides.player;
      const inBridge = (x, y) => x >= 1210 && x <= 1565 && y >= 688 && y <= 868;
      if (tgt && inBridge(tgt.x, tgt.y)) sawBridgeTarget = true;
      if (inBridge(pl.x, pl.y)) {
        sawBridgePlayer = true;
        if (!shotBridge) {
          shotBridge = true;
          await shot(page, '05-village-bridge-crossing');
        }
      }
      if (!s.playerWalk.moving) break;
      await sleep(45);
    }
    await sleep(120);
    const bridgeRes = await page.evaluate(() => {
      const p = window.__MT_VILLAGE__.getSnapshot().guides.player;
      return { x: Math.round(p.x), y: Math.round(p.y), water: window.__MT_TERRAIN__.isWaterAt(p.x, p.y), walkable: window.__MT_TERRAIN__.isWalkablePoint(p.x, p.y) };
    });
    ok(
      'P2-7: 강 건너편을 누르면 나무다리 위를 지나 동쪽 땅까지 걸어간다',
      sawBridgeTarget && sawBridgePlayer && bridgeRes.water === false && bridgeRes.walkable === true && Math.hypot(bridgeRes.x - bridgeTarget.x, bridgeRes.y - bridgeTarget.y) < 8,
      JSON.stringify({ sawBridgeTarget, sawBridgePlayer, bridgeRes }),
    );
    await shot(page, '06-village-east-arrived');

    // ── 6) 건물 안을 누르면 건물 밖 걸을 수 있는 땅까지만(P2-7) ──
    curStage = 'building-block';
    await page.evaluate(() => window.__MT_VILLAGE__.walkPlayerTo(300, 690));
    await waitArrived(40000);
    await sleep(120);
    const bRes = await page.evaluate(() => {
      const snap = window.__MT_VILLAGE__.getSnapshot();
      const p = snap.guides.player;
      const b = snap.buildings.find((x) => x.jobId === 'florist');
      const inShop = Math.abs(p.x - b.x) < 138 && p.y > b.y - 268 && p.y < b.y + 22;
      return { x: Math.round(p.x), y: Math.round(p.y), shop: { x: b.x, y: b.y }, inShop, water: window.__MT_TERRAIN__.isWaterAt(p.x, p.y), walkable: window.__MT_TERRAIN__.isWalkablePoint(p.x, p.y) };
    });
    ok('P2-7: 꽃집 건물을 눌러도 건물 안이 아니라 밖 걸을 수 있는 땅에서 멈춘다', bRes.walkable && !bRes.inShop && !bRes.water, JSON.stringify(bRes));
    await shot(page, '07-village-building-stop');

    // ── 7) 제빵사 꾸미기 — 낮은 화면 안내 가림·글자 잘림(P2-10) ──
    curStage = 'baker';
    if (!sawBridgePlayer) console.log('  (참고) 다리 위 주인공 캡처는 생략됨');
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'baker');
    });
    await page.waitForSelector('[data-testid=baker-screen]', { timeout: 8000 });
    await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
    await sleep(500);
    await tap(page, '[data-testid=baker-quick-btn]');
    await page.waitForFunction(() => window.__MT_BAKER__.getStep() === 'decorate', null, { timeout: 6000 });
    await sleep(350);
    await tap(page, '[data-testid=topping-strawberry]');
    await sleep(150);
    const pastry = await page.evaluate(() => window.__MT_BAKER_STAGE__.getPastryClient());
    await page.mouse.click(pastry.x, pastry.y);
    await page.waitForFunction(() => window.__MT_BAKER__.getToppings().length === 1, null, { timeout: 5000 });
    await sleep(350);
    const bakerInfo = await page.evaluate(() => {
      const R = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const visible = (el) => !!el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none';
      const hint = document.querySelector('[data-testid=decorate-hint]');
      const compact = document.querySelector('[data-testid=decorate-hint-compact]');
      const tools = document.querySelector('[data-testid=decorate-tools]');
      const scroll = tools?.querySelector('.baker-tool-scroll');
      const labels = Array.from(tools?.querySelectorAll('.tool-label') ?? []).map((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest('.baker-tool-scroll')?.getBoundingClientRect() ?? tools.getBoundingClientRect();
        const clippedX = r.left < c.left - 0.6 || r.right > c.right + 0.6;
        const clippedY = r.top < c.top - 0.6 || r.bottom > c.bottom + 0.6;
        return { text: el.textContent?.trim().slice(0, 24), clippedX, clippedY, h: Math.round(r.height) };
      });
      const sr = R(scroll);
      const tr = R(tools);
      return {
        viewport: { w: window.innerWidth, h: window.innerHeight },
        hintVisible: visible(hint),
        compactVisible: visible(compact),
        hint: R(hint),
        compact: R(compact),
        tools: tr,
        scroll: sr,
        scrollOverflowY: scroll ? scroll.scrollHeight - scroll.clientHeight : null,
        labels,
      };
    });
    const pastryBox = { l: pastry.x - pastry.r, r: pastry.x + pastry.r, t: pastry.y - pastry.r, b: pastry.y + pastry.r };
    const shortScreen = cfg.viewport.height <= 480;
    const rectOverlap = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
    const hintOverPastry = rectOverlap(bakerInfo.compact, pastryBox) || (bakerInfo.hintVisible && rectOverlap(bakerInfo.hint, pastryBox));
    ok(
      shortScreen
        ? `P2-10: ${cfg.key} 꾸미기 — 긴 안내 대신 짧은 안내가 쿠키(딸기)를 가리지 않는 곳에 뜨고, 크림·토핑 라벨이 잘리지 않는다`
        : `P2-10: ${cfg.key} 꾸미기 — 안내와 라벨이 잘리거나 쿠키를 가리지 않는다`,
      shortScreen
        ? bakerInfo.compactVisible && !bakerInfo.hintVisible && !hintOverPastry && bakerInfo.labels.every((l) => !l.clippedY) && bakerInfo.scrollOverflowY <= 2
        : bakerInfo.labels.every((l) => !l.clippedY) && bakerInfo.scrollOverflowY <= 2 && !hintOverPastry,
      JSON.stringify({ hintOverPastry, bakerInfo, pastryBox }),
    );
    await shot(page, '08-baker-decorate');
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(350);

    // ── 8) 꽃집 시든 잎 3번째 위치(P2-11) ──
    curStage = 'florist';
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('order', null, 'florist');
    });
    await page.waitForSelector('[data-testid=florist-screen]', { timeout: 8000 });
    await sleep(450);
    await tap(page, '[data-testid=florist-next-btn]');
    await page.waitForSelector('[data-testid=florist-care-tools]', { timeout: 8000 });
    await sleep(400);
    const leafInfo = await page.evaluate(() => {
      const box = document.querySelector('.florist-preview-box').getBoundingClientRect();
      return [0, 1, 2].map((i) => {
        const el = document.querySelector(`[data-testid=wilted-leaf-${i}]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cx = (r.left + r.width / 2 - box.left) / box.width;
        const cy = (r.top + r.height / 2 - box.top) / box.height;
        return { i, leftPct: Math.round(cx * 1000) / 10, topPct: Math.round(cy * 1000) / 10, w: Math.round(r.width) };
      });
    });
    // 라운드9 마무리: (34%, 70%)는 탁자 위로 떠 보여 리본 왼쪽 고리(약 44%, 64%)로 옮겼다
    const leafOk = leafInfo.every(Boolean) && leafInfo[2].leftPct >= 42 && leafInfo[2].leftPct <= 46 && leafInfo[2].topPct >= 62 && leafInfo[2].topPct <= 66;
    ok('P2-11: 시든 잎 3번째가 흰 포장지(중앙 50%, 77%) 위나 탁자 위(34%, 70%)가 아니라 리본 왼쪽 고리(약 44%, 64%)에 붙어 있다', leafOk, JSON.stringify(leafInfo));
    await shot(page, '09-florist-wilted-leaves');
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(350);

    // ── 9) 동물병원 3단계(케어 카드) 뒤로가기(P1-6) + 카드 아이콘/보리 누끼 촬영(P2-12) ──
    curStage = 'vet';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('vet'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(500);
    await tap(page, '[data-testid=bake-start-btn]');
    await page.waitForSelector('[data-testid=vet-screen]', { timeout: 8000 });
    await sleep(350);
    await tap(page, '[data-testid=vet-next-btn]');
    await page.waitForSelector('[data-testid=vet-match-tools]', { timeout: 8000 });
    await sleep(350);
    await shot(page, '10-vet-tools');
    await tap(page, '[data-testid=vet-quick-btn]');
    await page.waitForSelector('[data-testid=vet-card-tools]', { timeout: 8000 });
    await sleep(450);
    const vetStep = await page.getAttribute('[data-testid=vet-screen]', 'data-step');
    await shot(page, '11-vet-card-step');
    // 카드 단계에서 좌상단 뒤로가기 클릭 → 확인 모달
    await tap(page, '[data-testid=vet-back-btn]');
    await sleep(400);
    const confirm1 = await page.evaluate(() => {
      const m = document.querySelector('[data-testid=work-exit-confirm]');
      if (!m) return { visible: false };
      const r = m.getBoundingClientRect();
      return { visible: r.width > 0 && r.height > 0 && getComputedStyle(m).display !== 'none', rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } };
    });
    ok('P1-6: 동물병원 3단계(step=card)에서 좌상단 뒤로가기를 누르면 나가기 확인 모달이 뜬다', vetStep === 'card' && confirm1.visible, JSON.stringify({ vetStep, confirm1 }));
    await shot(page, '12-vet-card-exit-confirm', { noPause: true, cdp: true });
    if (confirm1.visible) {
      await tap(page, '[data-testid=work-exit-cancel]');
      await sleep(300);
    }
    // 완성 → 결과 모달 → 저장 전에 편집으로 닫기(allowClose) → 다시 뒤로가기 → 확인 모달 → 나가기
    await tap(page, '[data-testid=vet-complete-btn]');
    await sleep(600);
    const resultOpen = await page.locator('[data-testid=result-edit-close-btn]').isVisible().catch(() => false);
    ok('P1-6: 동물병원 결과 모달도 저장 전에 편집으로 돌아가기(닫기) 버튼이 있다', resultOpen || (await page.locator('[data-testid=result-edit-close-btn]').count()) > 0, JSON.stringify({ resultOpen }));
    if (resultOpen) {
      await tap(page, '[data-testid=result-edit-close-btn]');
      await sleep(350);
    }
    await tap(page, '[data-testid=vet-back-btn]');
    await sleep(400);
    const confirm2 = await page.locator('[data-testid=work-exit-confirm]').isVisible().catch(() => false);
    if (confirm2) {
      await tap(page, '[data-testid=work-exit-confirm-btn]');
      await sleep(500);
    }
    const backToInterior = await page.locator('[data-testid=interior-screen]').isVisible().catch(() => false);
    ok('P1-6: 결과 모달을 닫고 뒤로가기를 다시 누르면 확인 모달이 뜨고, 그만두기를 누르면 가게 안으로 나간다', confirm2 && backToInterior, JSON.stringify({ confirm2, backToInterior }));
    // 가게 앨범으로 이동해 카드 작품 이미지 캡처용? (이미 카드 단계/도구 스크린샷으로 확인)

    // ── 10) 마을로 돌아가 백업 텍스트 확보 후 타이틀 이동 ──
    curStage = 'title';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('vet'));
    await sleep(200);
    await tap(page, '[data-testid=interior-back-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 30000 });
    await sleep(600);
    const backupText = await page.evaluate(async () => await window.__MY_TOWN__.getState().exportBackup());
    ok('백업 텍스트를 내보내 복원 충돌 검사에 사용', !!backupText && backupText.length > 100, `${backupText ? backupText.length : 0} chars`);
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().backToTitle();
    });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 10000 });
    await sleep(500);

    // ── 11) 타이틀 슬롯 삭제 레이스(P0-1): 확인창 연 뒤 다른 탭이 슬롯을 바꾸면 삭제가 중단된다 ──
    curStage = 'delete-race';
    p2 = await ctx.newPage();
    p2.on('pageerror', (err) => pageErrors.push(`[B] ${String(err)}`));
    await p2.goto(URL, { waitUntil: 'load' });
    await p2.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(350);
    await tap(page, '[data-testid=title-continue-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
    await sleep(250);
    const slotNameBefore = await page.locator('[data-testid=slot-1-name]').textContent();
    await tap(page, '[data-testid=slot-1-delete]');
    await page.waitForSelector('[data-testid=confirm-delete-slot]', { timeout: 5000 });
    await sleep(200);
    // 다른 탭: 같은 슬롯을 먼저 저장해 revision 을 올린다(확인창을 연 뒤 슬롯이 바뀐 상황)
    const bumped = await p2.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('my-town-db');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(['slots', 'villages'], 'readwrite');
            const slots = tx.objectStore('slots');
            const villages = tx.objectStore('villages');
            const g = slots.get(1);
            g.onsuccess = () => {
              const slot = g.result;
              slot.revision = (slot.revision ?? 0) + 1;
              slot.updatedAt = Date.now();
              const gv = villages.get(slot.villageId);
              gv.onsuccess = () => {
                const v = gv.result;
                v.name = '여름마을';
                v.updatedAt = Date.now();
                villages.put(v);
              };
              slots.put(slot);
            };
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await sleep(200);
    await tap(page, '[data-testid=confirm-delete-slot]');
    await sleep(700);
    const delRes = await page.evaluate(() => {
      const st = window.__MY_TOWN__.getState();
      const notice = document.querySelector('[data-testid=delete-slot-changed-notice]');
      const s1 = st.slots.find((s) => s.slotId === 1);
      return { notice: notice ? notice.textContent.trim().slice(0, 80) : null, exists: s1?.exists, name: s1?.villageName, modalOpen: !!document.querySelector('[data-testid=confirm-delete-slot]') };
    });
    ok(
      'P0-1: 삭제 확인창을 연 뒤 다른 탭에서 슬롯이 바뀌면 삭제를 멈추고, 최신 마을(여름마을)이 남아 있으며 안내가 뜬다',
      bumped === true && !!delRes.notice && delRes.notice.includes('바뀌었어요') && delRes.exists === true && delRes.name === '여름마을' && delRes.modalOpen === true,
      JSON.stringify({ slotNameBefore, delRes }),
    );
    await shot(page, '13-title-delete-race-blocked');
    await tap(page, '[data-testid=cancel-delete-slot]');
    await sleep(250);
    // 모달 닫고 타이틀 목록 확인
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(200);
    const slotModalOpen = await page.locator('[data-testid=slot-select-modal]').isVisible().catch(() => false);
    if (!slotModalOpen) await page.locator('.modal-close, [aria-label="닫기"]').first().click().catch(() => {});
    await sleep(350);

    // ── 12) 백업 복원 충돌(P0-2): 빈 슬롯 2 선택 → 다른 탭이 슬롯 2에 새 마을 생성 → 복원이 막힌다 ──
    curStage = 'import-conflict';
    const titleVisibleNow = await page.locator('[data-testid=title-screen]').isVisible().catch(() => false);
    if (!titleVisibleNow) await page.evaluate(async () => window.__MY_TOWN__.getState().backToTitle());
    await sleep(350);
    await tap(page, '[data-testid=title-settings-btn]');
    await page.waitForSelector('[data-testid=settings-modal]', { timeout: 6000 });
    await sleep(300);
    await page.setInputFiles('[data-testid=import-backup-file]', { name: 'my-town-backup.json', mimeType: 'application/json', buffer: Buffer.from(backupText, 'utf8') });
    await page.waitForSelector('[data-testid=import-confirm]', { timeout: 6000 });
    await sleep(250);
    const slot2Line = await page.locator('[data-testid=import-slot-2]').textContent();
    await tap(page, '[data-testid=import-slot-2]');
    await sleep(200);
    // 다른 탭: 슬롯 2에 여름 친구 마을을 새로 만든다
    const created2 = await p2.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      st.beginNewGame(2);
      window.__MY_TOWN__.getState().updateDraft({ villageName: '여름마을', jobId: 'vet', residentName: '여름이', plotId: 'p3' });
      window.__MY_TOWN__.getState().confirmVillage();
      return await window.__MY_TOWN__.getState().createGame();
    });
    await sleep(250);
    await tap(page, '[data-testid=import-confirm-btn]');
    await sleep(800);
    const impRes = await page.evaluate(() => {
      const st = window.__MY_TOWN__.getState();
      const err = document.querySelector('[data-testid=import-errors]');
      const s2 = st.slots.find((s) => s.slotId === 2);
      return { errors: err ? err.textContent.trim().slice(0, 120) : null, slot2: s2 && { exists: s2.exists, name: s2.villageName }, confirmStillOpen: !!document.querySelector('[data-testid=import-confirm-btn]'), chip2: document.querySelector('[data-testid=import-slot-2]')?.textContent?.trim() };
    });
    ok(
      'P0-2: 빈 슬롯을 선택한 뒤 다른 탭에서 새 마을이 생기면, 백업 복원이 덮어쓰지 않고 중단되며 최신 목록(여름마을)을 보여 준다',
      created2 === true && impRes.slot2?.exists === true && impRes.slot2?.name === '여름마을' && !!impRes.errors && impRes.errors.includes('바뀌었어요') && impRes.confirmStillOpen === true && (impRes.chip2 ?? '').includes('여름마을'),
      JSON.stringify({ created2, slot2Line: (slot2Line ?? '').trim(), impRes }),
    );
    await shot(page, '14-import-conflict-blocked');
    await page.locator('[data-testid=import-cancel]').click().catch(() => {});
    await sleep(200);
    await page.locator('[data-testid=settings-close]').click().catch(() => {});
    await sleep(250);
  } catch (err) {
    console.error(`  [${cfg.key}] ERROR at ${curStage}:`, String(err).slice(0, 600));
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(err).slice(0, 400) });
    await shot(page, `error-${curStage}`).catch(() => {});
  } finally {
    if (p2) await p2.close().catch(() => {});
    await ctx.close().catch(() => {});
  }

  const passed = checks.filter((c) => c.ok).length;
  const summary = { viewport: cfg.key, passed, total: checks.length, checks, consoleErrors, pageErrors };
  fs.writeFileSync(path.join(OUT, `summary-${cfg.key}.json`), JSON.stringify(summary, null, 2));
  console.log(`  → ${cfg.key}: ${passed}/${checks.length} · consoleErrors ${consoleErrors.length} · pageErrors ${pageErrors.length}`);
  if (consoleErrors.length) console.log('    console:', consoleErrors.slice(0, 5).join(' | '));
  if (pageErrors.length) console.log('    pageerr:', pageErrors.slice(0, 5).join(' | '));
  return summary;
}

const srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
(async () => {
  let summaries = [];
  try {
    if (!(await waitForServer(URL))) throw new Error('preview server did not start');
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'] });
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      summaries.push(await runViewport(browser, cfg));
    }
    await browser.close();
  } catch (err) {
    console.error('FATAL', err);
    process.exitCode = 1;
  } finally {
    srv.kill('SIGKILL');
  }
  const total = summaries.reduce((s, x) => s + x.total, 0);
  const passed = summaries.reduce((s, x) => s + x.passed, 0);
  const ce = summaries.reduce((s, x) => s + x.consoleErrors.length, 0);
  const pe = summaries.reduce((s, x) => s + x.pageErrors.length, 0);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ passed, total, consoleErrors: ce, pageErrors: pe, viewports: summaries.map((s) => ({ viewport: s.viewport, passed: s.passed, total: s.total, consoleErrors: s.consoleErrors.length, pageErrors: s.pageErrors.length })) }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
