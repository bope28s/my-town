/**
 * 라운드13 2단계(안 B) — v1.0 최종 마을 실화면 검증 (Playwright)
 *  · 타이틀 버전 표기 v1.0 · <짧은 커밋>
 *  · 10개 가게를 지은 마을에서 [전체 보기] 한 번 → 10개 가게 간판·건물·크루가 화면 안, 간판 겹침 0
 *  · 광장(PLAYER_HOME) ↔ 10개 가게 문 앞 왕복 A* 경로 — 개울·건물·울타리 가로지름 0 (__MT_TERRAIN__)
 *  · 1280×800: 실제 걷기(호텔리어·교사 문 앞 도착) + 실내(무지개 학교 칠판 / 구름 호텔 2단계 쿠션·찻잔 / 별빛 천문대 크루)
 *  해상도 1280×800 · 844×390 · 667×320, 콘솔 오류 0
 *  로컬: npm run build 후 TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib node scripts/v1_final_shots.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v1-final');
const PORT = Number(process.env.PORT ?? 4391);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const launchBrowser = () => chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const SHOPS = [
  ['p1', 'baker', '달콤 베이커리'],
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
  ['p5', 'farmer', '햇살 농장'],
  ['p6', 'artist', '알록 화실'],
  ['p7', 'composer', '별빛 음악실'],
  ['p8', 'hotelier', '구름 호텔'],
  ['p9', 'teacher', '무지개 학교'],
  ['p10', 'stargazer', '별빛 천문대'],
];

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

async function runViewport(cfg) {
  const browser = await launchBrowser();
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  let curStage = 'boot';
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const line = `[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`;
      consoleErrors.push(line);
      console.log('    !! console.error', line.slice(0, 220));
    }
  });
  page.on('pageerror', (err) => pageErrors.push(`[${curStage}] ${String(err)}`));
  const shot = async (p, name) => {
    if (process.env.NO_SHOT === '1') return;
    const file = path.join(dir, `${name}.png`);
    try {
      await p.screenshot({ path: file });
    } catch {
      await sleep(300);
      await p.screenshot({ path: file });
    }
    await sleep(100);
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
    await sleep(90);
  };
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const settleCamera = async () => {
    await page
      .waitForFunction(
        () => {
          const v = window.__MT_VILLAGE__?.getSnapshot?.()?.view;
          if (!v) return false;
          if (v.flying) {
            window.__settleCam = { k: '', n: 0 };
            return false;
          }
          const k = `${v.scale.toFixed(5)}|${v.cx.toFixed(2)}|${v.cy.toFixed(2)}|${v.z.toFixed(4)}`;
          const st = (window.__settleCam = window.__settleCam || { k: '', n: 0 });
          if (st.k === k) st.n += 1;
          else {
            st.k = k;
            st.n = 1;
          }
          return st.n >= 4;
        },
        null,
        { timeout: 15000, polling: 120 },
      )
      .catch(() => {});
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 14; i++) {
      if ((await page.locator('[data-testid=event-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=event-celebration-ok]');
        await sleep(220);
        continue;
      }
      if ((await page.locator('[data-testid=growth-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=growth-celebration-ok]');
        await sleep(220);
        continue;
      }
      break;
    }
  };
  const report = { viewport: cfg.key, checks, title: null, whole: null, routes: null, consoleErrors, pageErrors };

  try {
    // ── 0) 타이틀 · 버전 표기 ──
    curStage = 'title';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(600);
    const verText = (await page.locator('[data-testid=title-build]').innerText()).trim();
    report.title = verText;
    ok('타이틀 버전 표기 v1.0 · <짧은 커밋 해시>', /^v1\.0 · [0-9a-f]{7}$/.test(verText), verText);
    const titleTxt = await page.locator('[data-testid=title-screen]').textContent();
    ok('타이틀 문구에 10개 가게 / 10개 직업 체험 (7개 가게 아님)', titleTxt.includes('10개 가게') && titleTxt.includes('10개 직업') && !titleTxt.includes('7개 가게'), '');
    await shot(page, '01-title');

    // ── 1) 새 마을 · 10개 가게 모두 짓기 ──
    curStage = 'create-village';
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(250);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(300);
    await page.locator('[data-testid=village-name-input]').fill('별빛 마을');
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(300);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tapSoft(page, '[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 15000 });
    await sleep(600);

    curStage = 'build-10-shops';
    {
      const res = await page.evaluate(async (shops) => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 9000 } });
        for (const [plotId, jobId, shopName] of shops) {
          const s = window.__MY_TOWN__.getState();
          s.dismissGrowthCelebration();
          s.openBuildShop(plotId);
          await new Promise((r) => setTimeout(r, 60));
          const okk = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
          if (!okk) return { ok: false, at: jobId };
          window.__MY_TOWN__.getState().dismissGrowthCelebration();
          await new Promise((r) => setTimeout(r, 70));
        }
        window.__MY_TOWN__.getState().dismissGrowthCelebration();
        const st = window.__MY_TOWN__.getState();
        return { ok: true, buildings: st.data.buildings.map((b) => `${b.jobId}@${b.plotId}`), residents: st.data.residents.filter((r) => !r.isGuide).length };
      }, SHOPS);
      await sleep(600);
      await dismissCelebrations();
      ok('10개 가게를 10개 부지에 모두 지었다', res.ok && res.buildings.length === 10, JSON.stringify(res.buildings));
    }
    await sleep(600);
    await dismissCelebrations();

    // ── 2) 전체 보기 한 번 → 10개 가게 한눈에 ──
    curStage = 'whole-view';
    await tap(page, '[data-testid=zoom-reset]');
    await sleep(700);
    await settleCamera();
    await sleep(250);
    const snap = await vsnap();
    const view = snap?.view;
    ok('[전체 보기] 버튼 한 번으로 전체 보기(whole) 전환 · 자동 맞춤 배율', !!view && view.whole === true && Math.abs(view.scale - view.fitScale) < 1e-4, JSON.stringify({ scale: view?.scale?.toFixed(4), fit: view?.fitScale?.toFixed(4), z: view?.z?.toFixed(4), cx: Math.round(view?.cx ?? 0), cy: Math.round(view?.cy ?? 0) }));
    const hostRect = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=village-canvas]');
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    });
    const vw = view?.vw ?? cfg.viewport.width;
    const vh = view?.vh ?? cfg.viewport.height;
    const labels = snap?.signLabels ?? [];
    const buildings = snap?.buildings ?? [];
    const residents = snap?.residents ?? [];
    const S = view?.scale ?? 0;
    const ox = view?.ox ?? 0;
    const oy = view?.oy ?? 0;
    const insideVp = (r, pad = 1) => r && r.t >= -pad && r.l >= -pad && r.b <= vh + pad && r.r <= vw + pad;
    const badLabels = labels.filter((l) => !insideVp(l.client, 2));
    ok('전체 보기에서 10개 가게 이름표가 모두 화면 안 (한눈에)', labels.length === 10 && badLabels.length === 0, JSON.stringify(labels.map((l) => `${l.jobId}:${l.variant}:${Math.round(l.client.l)},${Math.round(l.client.t)}~${Math.round(l.client.r)},${Math.round(l.client.b)}`)));
    const hostL = hostRect.l;
    const hostT = hostRect.t;
    const bRects = buildings.map((b) => ({ jobId: b.jobId, l: hostL + ox + (b.x - 144) * S, r: hostL + ox + (b.x + 144) * S, t: hostT + oy + (b.y - 282) * S, b: hostT + oy + (b.y + 14) * S }));
    const badB = bRects.filter((r) => !insideVp({ l: r.l, t: r.t, r: r.r, b: r.b }, 2));
    ok('전체 보기에서 10개 가게 건물 그림이 모두 화면 안', badB.length === 0, JSON.stringify(badB.map((x) => x.jobId)));
    const resClient = residents.map((r) => ({ name: r.name, x: hostL + ox + r.x * S, y: hostT + oy + r.y * S }));
    const badRes = resClient.filter((r) => r.x < 0 || r.x > vw || r.y < hostT + 6 || r.y > vh);
    ok('전체 보기에서 크루(가게 주민)도 모두 화면 안', resClient.length >= 9 && badRes.length === 0, JSON.stringify(resClient.map((r) => `${r.name}:${Math.round(r.x)},${Math.round(r.y)}`)));
    const inter = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
    const labelOverlaps = [];
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const a = inter(labels[i].client, labels[j].client);
        if (a > 1) labelOverlaps.push(`${labels[i].jobId}~${labels[j].jobId}:${Math.round(a)}`);
      }
    ok('전체 보기에서 간판·이름표 겹침 0', labelOverlaps.length === 0, JSON.stringify(labelOverlaps));
    const labelOnOther = [];
    // 라운드13 2단계 후속: 건물 '그림 실루엣' 상자 — getShopSprite 알파에서 잰 실제 그림 반폭(±)과 위·아래
    //  (SHOP_FOOTPRINT ±144 는 발밑 장애물 기준이라 지붕 높이의 좁은 천문대 건물에는 너무 넓다)
    const SIL_HALF = { baker: 146, florist: 146, vet: 146, fashion: 137, farmer: 149, artist: 126, composer: 105, hotelier: 108, teacher: 143, stargazer: 103 };
    const silRects = buildings.map((b) => ({ jobId: b.jobId, l: hostL + ox + (b.x - (SIL_HALF[b.jobId] ?? 144)) * S, r: hostL + ox + (b.x + (SIL_HALF[b.jobId] ?? 144)) * S, t: hostT + oy + (b.y - 285) * S, b: hostT + oy + (b.y + 16) * S }));
    for (const l of labels)
      for (const b of silRects) {
        if (b.jobId === l.jobId) continue;
        const a = inter(l.client, b);
        if (a > 1) labelOnOther.push(`${l.jobId}→${b.jobId}:${Math.round(a)}`);
      }
    ok('간판·이름표가 다른 가게 건물 그림 위에 겹침 0', labelOnOther.length === 0, JSON.stringify(labelOnOther));
    const bOverlaps = [];
    for (let i = 0; i < bRects.length; i++)
      for (let j = i + 1; j < bRects.length; j++) {
        const a = inter(bRects[i], bRects[j]);
        if (a > 1) bOverlaps.push(`${bRects[i].jobId}~${bRects[j].jobId}:${Math.round(a)}`);
      }
    ok('전체 보기에서 건물 그림끼리 겹침 0', bOverlaps.length === 0, JSON.stringify(bOverlaps));
    report.whole = { view: { scale: S, fit: view?.fitScale, cx: view?.cx, cy: view?.cy, vw, vh, ox, oy }, labels: labels.map((l) => ({ jobId: l.jobId, variant: l.variant, client: l.client })), buildings: bRects, residents: resClient, hostRect };
    await shot(page, '02-village-whole');

    // 전체 보기에서 10개 가게 컷(서로 떨어진 곳 확인용 줌 컷은 1280×800 에서 따로)
    if (cfg.key === '1280x800') {
      // 확대 컷: 서쪽 위(p1·p2·p3·p6) / 남쪽(p5·p7·p9) / 다리 건너 동쪽(p4·p8·p10)
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(950, 420, 0.42));
      await sleep(600);
      await settleCamera();
      await shot(page, '02b-village-zoom-west-top');
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(1450, 1050, 0.5));
      await sleep(600);
      await settleCamera();
      await shot(page, '02c-village-zoom-south');
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(2620, 650, 0.42));
      await sleep(600);
      await settleCamera();
      await shot(page, '02d-village-zoom-east');
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(1077, 822, 0.62));
      await sleep(600);
      await settleCamera();
      await shot(page, '02e-village-zoom-plaza');
    }

    // ── 3) A* 동선 전수 검증 (광장 ↔ 10개 가게 문 앞 왕복) ──
    curStage = 'routes';
    const routeRes = await page.evaluate(() => {
      const T = window.__MT_TERRAIN__;
      const V = window.__MT_VILLAGE__.getSnapshot();
      const blds = V.buildings || [];
      const out = [];
      const start = { x: 1005, y: 905 }; // PLAYER_HOME (광장 돌판)
      const candsOf = (d) => [
        [d.x, d.y + 42],
        [d.x - 26, d.y + 46],
        [d.x + 26, d.y + 46],
        [d.x, d.y + 60],
        [d.x - 56, d.y + 46],
        [d.x + 56, d.y + 46],
      ];
      const sampleClear = (from, path) => {
        let prev = from;
        let bad = 0;
        let firstBad = null;
        for (const pt of path) {
          const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
          const steps = Math.max(1, Math.ceil(dist / 6));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const x = prev.x + (pt.x - prev.x) * t;
            const y = prev.y + (pt.y - prev.y) * t;
            if (!T.isWalkablePoint(x, y)) {
              bad += 1;
              if (!firstBad) firstBad = [Math.round(x), Math.round(y)];
            }
          }
          prev = pt;
        }
        return { bad, firstBad };
      };
      const onBridge = (p) => p.x >= 1985 && p.x <= 2325 && p.y >= 505 && p.y <= 695;
      for (const b of blds) {
        const door = candsOf(b).find(([x, y]) => T.isWalkablePoint(x, y)) ?? [b.x, b.y + 42];
        const go = T.planWalk(start.x, start.y, door[0], door[1]);
        const back = T.planWalk(door[0], door[1], start.x, start.y);
        const endGo = go.path[go.path.length - 1];
        const endBack = back.path[back.path.length - 1];
        const cGo = sampleClear(start, go.path);
        const cBack = sampleClear({ x: door[0], y: door[1] }, back.path);
        out.push({
          jobId: b.jobId,
          plotId: b.plotId,
          door: [Math.round(door[0]), Math.round(door[1])],
          goN: go.path.length,
          backN: back.path.length,
          goArrive: endGo ? Math.round(Math.hypot(endGo.x - door[0], endGo.y - door[1])) : -1,
          backArrive: endBack ? Math.round(Math.hypot(endBack.x - start.x, endBack.y - start.y)) : -1,
          goAdjusted: Math.round(go.adjusted),
          goBad: cGo.bad,
          goFirstBad: cGo.firstBad,
          backBad: cBack.bad,
          backFirstBad: cBack.firstBad,
          crossesBridge: go.path.some(onBridge),
          goPath: go.path.map((p) => [Math.round(p.x), Math.round(p.y)]),
        });
      }
      return out;
    });
    report.routes = routeRes;
    const rBad = routeRes.filter((r) => !(r.goN > 0 && r.backN > 0 && r.goArrive <= 3 && r.backArrive <= 3 && r.goAdjusted === 0 && r.goBad === 0 && r.backBad === 0));
    ok('광장 ↔ 10개 가게 문 앞 왕복 A* 경로 10/10 통과 · 개울·건물·장식 가로지름 0', routeRes.length === 10 && rBad.length === 0, JSON.stringify(routeRes.map((r) => `${r.jobId}:${r.door}:go${r.goN}/back${r.backN}/arr${r.goArrive},${r.backArrive}/bad${r.goBad},${r.backBad}${r.crossesBridge ? '/bridge' : ''}`)));
    const eastOk = ['fashion', 'hotelier', 'stargazer'].every((j) => routeRes.find((r) => r.jobId === j)?.crossesBridge);
    ok('강 건너 동쪽 3곳(부티크·호텔·천문대) 경로는 나무다리를 지난다', eastOk, JSON.stringify(routeRes.filter((r) => r.crossesBridge).map((r) => r.jobId)));

    // ── 4) 1280×800: 실제 걷기 + 실내 검수 ──
    if (cfg.key === '1280x800') {
      curStage = 'walk-hotel';
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('hotelier'));
      await sleep(600);
      await settleCamera();
      let walked = await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('hotelier'));
      let arrived = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 60000) {
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arrived = true;
          break;
        }
        await sleep(250);
      }
      const vs1 = await vsnap();
      const pl1 = vs1?.guides?.player;
      const hotelDoor = routeRes.find((r) => r.jobId === 'hotelier')?.door ?? [2600, 1182];
      const near1 = !!pl1 && Math.hypot(pl1.x - hotelDoor[0], pl1.y - hotelDoor[1]) < 10;
      ok('실제 걷기: 광장 → 구름 호텔 문 앞(다리 건너) 도착 · 확인 바 표시', walked && arrived && near1, JSON.stringify({ walked, arrived, near1, player: pl1 && { x: Math.round(pl1.x), y: Math.round(pl1.y) }, door: hotelDoor, sec: Math.round((Date.now() - t0) / 1000) }));
      await sleep(500);
      await shot(page, '03-village-walk-hoteliter-door');

      // 호텔 실내 → 주문 → 2단계 꾸미기(기본 소품 전부) → 쿠션·찻잔 접지 확인
      curStage = 'interior-hotelier';
      await tap(page, '[data-testid=village-enter-yes]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 12000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(800);
      await shot(page, '05-interior-hotelier');
      await tap(page, '[data-testid=bake-start-btn]');
      await page.waitForSelector('[data-testid=hotelier-screen]', { timeout: 20000 });
      await page.waitForFunction(() => !!window.__MT_HOTELIER__, null, { timeout: 12000 });
      await sleep(500);
      await tap(page, '[data-testid=hotelier-step-next]');
      await sleep(500);
      // 6자리 모두 기본 소품: 협탁-케이크, 벽 선반-스탠드, 창가-꽃병, 티 테이블-찻잔 세트, 침대 발치-쿠션, 코너-곰
      await tap(page, '[data-testid=hotelier-spot-nightstand]');
      await tap(page, '[data-testid=hotelier-prop-cake]');
      await sleep(250);
      await tap(page, '[data-testid=hotelier-spot-wall]');
      await tap(page, '[data-testid=hotelier-prop-lamp]');
      await sleep(250);
      await tap(page, '[data-testid=hotelier-spot-window]');
      await tap(page, '[data-testid=hotelier-prop-vase]');
      await sleep(250);
      await tap(page, '[data-testid=hotelier-spot-table]');
      await tap(page, '[data-testid=hotelier-prop-teacup]');
      await sleep(250);
      await tap(page, '[data-testid=hotelier-spot-bedfoot]');
      await tap(page, '[data-testid=hotelier-prop-cushion]');
      await sleep(250);
      await tap(page, '[data-testid=hotelier-spot-corner]');
      await tap(page, '[data-testid=hotelier-prop-teddy]');
      await sleep(700);
      const hsnap = await page.evaluate(() => window.__MT_HOTELIER__?.getState?.() ?? null);
      ok('구름 호텔 2단계: 6곳 모두 기본 소품 배치 완료 (찻잔 세트·쿠션 포함)', (hsnap?.placementCount ?? 0) === 6 && (hsnap?.placements ?? []).some((p) => p.prop === 'teacup') && (hsnap?.placements ?? []).some((p) => p.prop === 'cushion'), JSON.stringify((hsnap?.placements ?? []).map((p) => `${p.spot}:${p.prop}`)));
      await shot(page, '06-hoteliter-step2-all-props');
      // 실패해도 이어서 진행 — 뒤로가기(마을로)
      curStage = 'back-to-village';
      await tapSoft(page, '[data-testid=interior-top-back], [data-testid=village-title-btn]').catch(() => {});
      await page.goto(URL, { waitUntil: 'load' }).catch(() => {});
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 }).catch(() => {});
      await sleep(500);
      await tap(page, '[data-testid=title-start-btn]').catch(() => {});
      await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 }).catch(() => {});
      await sleep(250);
      await tap(page, '[data-testid=slot-1]').catch(() => {});
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 }).catch(() => {});
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 }).catch(() => {});
      await sleep(900);
      await dismissCelebrations();

      // 교사 실내 — 입식 칠판이 벽 칠판과 겹치지 않는지
      curStage = 'interior-teacher';
      await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('teacher'));
      let arr2 = false;
      const t1 = Date.now();
      while (Date.now() - t1 < 60000) {
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arr2 = true;
          break;
        }
        await sleep(250);
      }
      const vs2 = await vsnap();
      const pl2 = vs2?.guides?.player;
      const teacherDoor = routeRes.find((r) => r.jobId === 'teacher')?.door ?? [2620, 1212];
      const near2 = !!pl2 && Math.hypot(pl2.x - teacherDoor[0], pl2.y - teacherDoor[1]) < 10;
      ok('실제 걷기: 광장 → 무지개 학교 문 앞(다리 건너) 도착 · 확인 바 표시', arr2 && near2, JSON.stringify({ arr2, near2, player: pl2 && { x: Math.round(pl2.x), y: Math.round(pl2.y) }, door: teacherDoor }));
      await tap(page, '[data-testid=village-enter-yes]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 12000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(800);
      const isnapT = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      const chalk = (isnapT.placements ?? []).find((p) => p.itemId === 'chalkboard');
      ok('무지개 학교 실내: 입식 칠판이 (7,4) 앞쪽 빈 바닥으로 옮겨졌고 왼쪽 벽 화분은 (1,4)', chalk && chalk.x === 7 && chalk.y === 4 && (isnapT.placements ?? []).some((p) => p.itemId === 'plant_monstera' && p.x === 1 && p.y === 4), JSON.stringify({ chalk: chalk && { x: chalk.x, y: chalk.y }, monstera: (isnapT.placements ?? []).find((p) => p.itemId === 'plant_monstera') }));
      await shot(page, '07-interior-teacher');
      // 크루가 가구에 가리지 않고 보이는지 (스냅샷에 크루 위치·몸 상자)
      ok('무지개 학교 실내에 담당 크루가 서 있다', !!isnapT.crew && !!isnapT.crew.bodyClient, JSON.stringify(isnapT.crew && { name: isnapT.crew.name, col: isnapT.crew.col, row: isnapT.crew.row }));

      // 별빛 천문대 실내 — 크루 발 그림자·몸 가림 확인
      curStage = 'interior-stargazer';
      await page.evaluate(() => window.__MT_VILLAGE__?.stopPlayer?.());
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 });
      await sleep(400);
      await tap(page, '[data-testid=title-start-btn]');
      await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 8000 });
      await sleep(220);
      await tap(page, '[data-testid=slot-1]');
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
      await sleep(800);
      await dismissCelebrations();
      await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('stargazer'));
      let arr3 = false;
      const t2 = Date.now();
      while (Date.now() - t2 < 60000) {
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arr3 = true;
          break;
        }
        await sleep(250);
      }
      ok('실제 걷기: 광장 → 별빛 천문대 문 앞(다리 건너 북동) 도착 · 확인 바 표시', arr3, JSON.stringify({ arr3 }));
      await tap(page, '[data-testid=village-enter-yes]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 12000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(800);
      const isnapS = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      ok('별빛 천문대 실내: 담당 크루 스냅샷(이름·자리·몸 상자) 확인', !!isnapS.crew && !!isnapS.crew.bodyClient, JSON.stringify({ crew: isnapS.crew && { name: isnapS.crew.name, col: isnapS.crew.col, row: isnapS.crew.row } }));
      report.crewStargazer = isnapS.crew && { name: isnapS.crew.name, col: isnapS.crew.col, row: isnapS.crew.row, bodyClient: isnapS.crew.bodyClient };
      await shot(page, '08-interior-stargazer');
    }
  } catch (err) {
    console.log('  !! ERROR at', curStage, String(err).slice(0, 300));
    report.error = `[${curStage}] ${String(err).slice(0, 400)}`;
    try {
      await shot(page, '99-error');
    } catch {
      /* noop */
    }
  }

  ok('콘솔 오류 0', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)));
  ok('페이지 오류 0', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)));
  report.okAll = checks.every((c) => c.ok);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  return report;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let server = null;
  if (!process.env.URL) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    const up = await waitForServer(URL);
    if (!up) {
      console.error('preview server did not start');
      process.exit(1);
    }
  }
  const results = [];
  try {
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      results.push(await runViewport(cfg));
    }
  } finally {
    if (server) server.kill();
  }
  const failed = results.filter((r) => !r.okAll);
  console.log(`\n══════ 요약: ${results.length - failed.length}/${results.length} 해상도 전체 통과 ══════`);
  for (const r of results) {
    const bad = r.checks.filter((c) => !c.ok);
    console.log(`  ${r.viewport}: ${bad.length === 0 ? 'PASS' : 'FAIL ' + JSON.stringify(bad.map((b) => b.name))}`);
  }
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(results.map((r) => ({ viewport: r.viewport, okAll: r.okAll, title: r.title, checks: r.checks, consoleErrors: r.consoleErrors, pageErrors: r.pageErrors, error: r.error })), null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}
main();
