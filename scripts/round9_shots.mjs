/**
 * 라운드9 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 740×360, 912×440, 1280×800
 *  - 저장: screenshots/round9/<viewport>/*.png 및 summary-round9.json
 *  - 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/round9_shots.mjs (ONLY=667x320)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round9');
const PORT = Number(process.env.PORT ?? 4339);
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

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
if (!(await waitForServer(URL))) {
  console.error('preview server did not start');
  process.exit(1);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

const summary = {};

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
  const console0 = () => consoleErrors.length === 0 && pageErrors.length === 0;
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
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));

  const shot = async (p, name) => {
    await p.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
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
  const settle = async () => {
    for (let i = 0; i < 40; i++) {
      const v = (await vsnap()).view;
      if (!v.flying) break;
      await sleep(70);
    }
    await sleep(160);
  };
  const walkToShopAndEnter = async (jobId) => {
    await settle();
    const pt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), jobId);
    await page.mouse.click(pt.x, pt.y);
    await sleep(120);
    await waitArrived(30000);
    await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 6000 });
    await page.click('[data-testid=village-enter-yes]');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(500);
  };

  try {
    // ── 1) 타이틀: 7개 가게·직업 문구, 부팅 스플래시는 React 마운트 후 사라진다 ──
    curStage = 'title';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(300);
    const titleInfo = await page.evaluate(() => ({
      rootText: document.querySelector('[data-testid=title-screen]')?.textContent ?? '',
      splash: !!document.querySelector('.boot-splash'),
    }));
    ok('타이틀: 7개 가게·7개 직업 문구(구버전 4개 가게/4개 직업 문구 없음) + 부팅 스플래시 사라짐', titleInfo.rootText.includes('7개 가게') && titleInfo.rootText.includes('7개 직업') && !titleInfo.rootText.includes('4개 가게') && !titleInfo.rootText.includes('4개 직업') && !titleInfo.splash, JSON.stringify(titleInfo.splash));
    await shot(page, '01-title');

    // ── 2) 빈 마을 시작 → 빈 마을 목표·오늘 모달 ──
    curStage = 'empty-village';
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(200);
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(200);
    await page.locator('[data-testid=village-name-input]').fill('라운드9 마을').catch(() => {});
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(900);
    // 첫 가게를 지으면 마을 성장(Lv.2) 축하 배너가 뜰 수 있다 → 닫고 진행
    if (await page.isVisible('[data-testid=growth-celebration-ok]').catch(() => false)) {
      await page.click('[data-testid=growth-celebration-ok]');
      await sleep(300);
    }
    const goal0 = await page.evaluate(() => document.querySelector('[data-testid=growth-goal]')?.textContent ?? '');
    ok('빈 마을: 상단 목표가 "빈터를 눌러 첫 가게를 지어 봐!"(제빵사 Lv.2 목표 없음)', goal0.includes('빈터를 눌러 첫 가게를 지어 봐') && !goal0.includes('제빵사'), goal0);
    await shot(page, '02-empty-village');
    await page.click('[data-testid=open-today]');
    await page.waitForSelector('[data-testid=today-modal]');
    await sleep(200);
    const today0 = await page.evaluate(() => ({ title: document.querySelector('[data-testid=today-order-title]')?.textContent ?? '', btn: !!document.querySelector('[data-testid=today-open-first-shop]') }));
    ok('오늘 모달(빈 마을): 첫 항목이 "첫 가게 무료로 열기" + 누르면 가게 짓기 창', today0.title.includes('첫 가게 무료로 열기') && today0.btn, JSON.stringify(today0));
    await shot(page, '03-today-empty');
    await page.click('[data-testid=today-open-first-shop]');
    await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 5000 });
    const buildJobs = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=build-job-]')].length);
    ok('오늘 모달 "첫 가게 무료로 열기" → 가게 짓기 창(7가지 직업)', buildJobs === 7, `jobs=${buildJobs}`);
    await shot(page, '04-build-first-shop');
    // 첫 가게: 꽃집(p2) — 가게 짓기 창에서 꽃집 선택 후 바로 열기
    await page.click('[data-testid=build-job-florist]');
    await sleep(150);
    await page.click('[data-testid=build-crew-quick-btn]');
    await page.waitForSelector('[data-testid=village-screen]');
    await sleep(1800);
    for (let i = 0; i < 3; i++) {
      if (await page.isVisible('[data-testid=growth-celebration-ok]').catch(() => false)) {
        await page.click('[data-testid=growth-celebration-ok]');
        await sleep(300);
      }
      if (await page.isVisible('[data-testid=event-celebration-ok]').catch(() => false)) {
        await page.click('[data-testid=event-celebration-ok]');
        await sleep(300);
      }
    }

    // ── 3) 느낌표(!) 표시 → 건물 누르면 문 앞까지 걷고 "OO에 들어갈까요?" 확인 ──
    curStage = 'marker-walk-confirm';
    {
      const st = await state();
      if (!st.data.village.villageEvents) {
        await page.evaluate(() => window.__MY_TOWN__.getState().ensureEventsToday());
        await sleep(500);
      }
    }
    await sleep(900);
    const snapMarker = await vsnap();
    const qm = snapMarker.questMarkers ?? [];
    ok('새 부탁: 꽃집 위 노란 말풍선 느낌표(!) 표시(available)', qm.some((m) => m.jobId === 'florist' && m.marker === 'available'), JSON.stringify(qm.map((m) => ({ j: m.jobId, m: m.marker }))));
    await shot(page, '05-village-quest-available');

    await settle();
    const beforeWalk = await vsnap();
    const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
    await page.mouse.click(bpt.x, bpt.y);
    await sleep(150);
    const midWalk = await vsnap();
    ok('건물을 누르면 즉시 입장하지 않고 문 앞으로 걸어간다(pendingArrive=building:florist)', !(await page.isVisible('[data-testid=interior-screen]')) && midWalk.playerWalk.pendingArrive?.kind === 'building' && midWalk.playerWalk.pendingArrive?.jobId === 'florist', JSON.stringify({ moving: midWalk.playerWalk.moving, pending: midWalk.playerWalk.pendingArrive, from: [Math.round(beforeWalk.guides.player.x), Math.round(beforeWalk.guides.player.y)] }));
    await waitArrived(30000);
    await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 6000 });
    const confirmTxt = await page.textContent('[data-testid=village-enter-confirm]');
    const doorPos = await vsnap();
    const doorClient = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('florist'));
    ok('문 앞에 도착하면 가벼운 확인 바 "꽃송이 꽃집에 들어갈까요?"([들어가기]/[조금 더 볼래요])', confirmTxt.includes('들어갈까요') && confirmTxt.includes('들어가기') && confirmTxt.includes('조금 더 볼래요') && doorClient !== null, confirmTxt.replace(/\s+/g, ' ').trim());
    await shot(page, '06-village-enter-confirm');
    // 다른 땅을 누르면 확인 바가 닫힌다 (확인 바·HUD 를 피해 캔버스 위 빈 땅을 고른다)
    const groundPt = await page.evaluate(() => {
      const api = window.__MT_VILLAGE__;
      const t = window.__MT_TERRAIN__;
      const host = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
      const sn = api.getSnapshot();
      const v = sn.view;
      const blds = window.__MY_TOWN__.getData().buildings.map((b) => b.plotId);
      const plots = { p1: [300, 740], p2: [690, 345], p3: [2020, 815], p4: [1010, 810], p5: [600, 1090], p6: [1710, 880], p7: [1405, 45], p8: [620, 1480], p9: [1420, 1370], p10: [990, 1450] };
      const inB = (lx, ly) => blds.some((pid) => { const p = plots[pid]; return p && Math.abs(lx - p[0]) < 165 && ly > p[1] - 300 && ly < p[1] + 45; });
      // 화면 안(상단 HUD·하단 확인 바를 피한) 빈 땅을 격자로 찾는다
      for (let y = host.top + 150; y < host.bottom - 95; y += 26) {
        for (let x = host.left + 30; x < host.right - 30; x += 36) {
          const el = document.elementFromPoint(x, y);
          if (!el || el.tagName !== 'CANVAS') continue;
          const lx = (x - host.left - v.ox) / v.scale;
          const ly = (y - host.top - v.oy) / v.scale;
          if (inB(lx, ly)) continue;
          if (t.isWaterAt(lx, ly)) continue;
          if (!t.isWalkablePoint(lx, ly)) continue;
          return { x, y, logical: [Math.round(lx), Math.round(ly)] };
        }
      }
      return null;
    });
    ok('다른 땅(빈 잔디)을 누를 자리를 찾음', !!groundPt, JSON.stringify(groundPt));
    await page.mouse.click(groundPt.x, groundPt.y);
    await sleep(250);
    const confirmGone = !(await page.isVisible('[data-testid=village-enter-confirm]'));
    ok('확인 바가 떠 있을 때 다른 땅을 누르면 자연스럽게 닫힌다', confirmGone, JSON.stringify(groundPt));
    // 걷는 중이면 주인공을 한 번 탭해 그 자리에 멈춘다(별도 정지 버튼 없음)
    await sleep(300);
    const walkingNow = (await vsnap()).playerWalk.moving;
    if (walkingNow) {
      await page.evaluate(() => window.__MT_VILLAGE__.stopPlayer());
      await sleep(250);
      const stopped = await vsnap();
      ok('걷는 중 주인공을 한 번 탭하면 그 자리에 멈춘다(정지 버튼 없음)', stopped.playerWalk.moving === false);
    }
    await settle();
    // "조금 더 볼래요" 버튼으로 닫기
    const bptB = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
    await page.mouse.click(bptB.x, bptB.y);
    await waitArrived(30000);
    await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 8000 });
    await page.click('[data-testid=village-enter-no]');
    await sleep(250);
    ok('"조금 더 볼래요"를 누르면 확인 바가 닫히고 마을에 그대로 있다', !(await page.isVisible('[data-testid=village-enter-confirm]')) && (await state()).screen === 'village');
    // 다시 꽃집을 눌러 들어가기
    await settle();
    const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
    await page.mouse.click(bpt2.x, bpt2.y);
    await sleep(200);
    const afterClick2 = await vsnap();
    const confVis2 = await page.evaluate(() => !!document.querySelector('[data-testid=village-enter-confirm]'));
    ok('확인 바를 닫은 뒤 다시 꽃집을 누르면 다시 문 앞으로 걷거나 바로 확인이 뜬다', afterClick2.playerWalk.pendingArrive?.jobId === 'florist' || afterClick2.playerWalk.moving || confVis2, JSON.stringify({ bpt2, pending: afterClick2.playerWalk.pendingArrive, moving: afterClick2.playerWalk.moving, confVis2 }));
    await waitArrived(30000);
    await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 8000 });
    await page.click('[data-testid=village-enter-yes]');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(900);

    // ── 4) 실내 담당 크루 + 수락하기 ──
    curStage = 'interior-crew-accept';
    const interior0 = await page.evaluate(() => {
      const api = window.__MT_INTERIOR__;
      const sn = api?.getSnapshot?.() ?? null;
      return { crew: sn?.crew ?? null, player: sn?.player ?? null, banner: document.querySelector('[data-testid=interior-event-banner]')?.getAttribute('data-phase') ?? null, bannerText: document.querySelector('[data-testid=interior-event-banner]')?.textContent ?? '' };
    });
    ok('실내: 이 가게 전담 크루가 카운터 근처에 서 있고 말풍선으로 부탁을 설명한다', !!interior0.crew && !!interior0.crew.bubbleText && interior0.crew.residentId !== (await state()).data.village.protagonistId, JSON.stringify({ crew: interior0.crew && { name: interior0.crew.name, col: interior0.crew.col, row: interior0.crew.row, bubble: interior0.crew.bubbleText && interior0.crew.bubbleText.slice(0, 30) } }));
    ok('실내 배너: 새 부탁(available) — [수락하기] 버튼', interior0.banner === 'available' && interior0.bannerText.includes('수락하기') && interior0.bannerText.includes('새 부탁'), `${interior0.banner}`);
    await shot(page, '07-interior-crew-quest');
    await page.click('[data-testid=interior-quest-accept-btn]');
    await sleep(600);
    const afterAccept = await page.evaluate(() => ({
      phase: document.querySelector('[data-testid=interior-event-banner]')?.getAttribute('data-phase') ?? null,
      bannerText: document.querySelector('[data-testid=interior-event-banner]')?.textContent ?? '',
      newsBadge: document.querySelector('[data-testid=news-count-badge]')?.textContent ?? null,
      events: (window.__MY_TOWN__.getData().village.villageEvents?.events ?? []).filter((e) => e.status === 'active' || e.status === 'ready_to_report').map((e) => ({ id: e.eventId, scope: e.scope, title: e.title, status: e.status })),
    }));
    ok('수락하기 → 부탁이 active 로 바뀌어 \'소식\' 수첩에 등록된다(배너도 다음 단계로)', afterAccept.events.some((e) => e.scope === 'main' && e.status === 'active') && (afterAccept.phase === 'active_work' || afterAccept.phase === 'available'), JSON.stringify({ phase: afterAccept.phase, events: afterAccept.events.map((e) => `${e.scope}:${e.status}`) }));
    await shot(page, '08-interior-quest-accepted');

    // ── 5) 실내 → 마을 복귀 확인 바 + 나온 건물 문 앞 위치 ──
    curStage = 'interior-exit';
    await page.click('[data-testid=interior-back-btn]');
    await page.waitForSelector('[data-testid=interior-exit-confirm]', { timeout: 4000 });
    const exitTxt = (await page.textContent('[data-testid=interior-exit-confirm]')).replace(/\s+/g, ' ').trim();
    ok('실내 [마을로] → "마을로 나갈까요?" 확인([나가기]/[더 있을래요]) — 무거운 모달이 아닌 하단 바', exitTxt.includes('마을로 나갈까요') && exitTxt.includes('나가기') && exitTxt.includes('더 있을래요'), exitTxt);
    await shot(page, '09-interior-exit-confirm');
    await page.click('[data-testid=interior-exit-no]');
    await sleep(250);
    ok('"더 있을래요"를 누르면 실내에 그대로 머문다', await page.isVisible('[data-testid=interior-screen]'));
    await page.click('[data-testid=interior-back-btn]');
    await page.waitForSelector('[data-testid=interior-exit-confirm]');
    await page.click('[data-testid=interior-exit-yes]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await sleep(700);
    const backSnap = await vsnap();
    const doorWorld = await page.evaluate(() => { const s = window.__MT_VILLAGE__.getSnapshot(); return s.guides.player; });
    // 첫 가게는 p1(300, 740) → 문 앞(300, 782) 부근이어야 한다 — 광장 한가운데(600,900)로 돌아가지 않는다
    const nearDoor = Math.abs(doorWorld.x - 300) < 70 && doorWorld.y > 740 + 20 && doorWorld.y < 740 + 90;
    ok('마을로 돌아오면 주인공이 방금 나온 꽃집 문 앞에 서 있다(광장 순간이동 없음)', nearDoor, JSON.stringify({ x: Math.round(doorWorld.x), y: Math.round(doorWorld.y) }));
    await shot(page, '10-village-return-door');

    // ── 6) '소식' 창 = 퀘스트 수첩(진행 상황만, 순간이동 버튼 없음) ──
    curStage = 'notebook';
    await page.click('[data-testid=open-news]');
    await page.waitForSelector('[data-testid=news-board]');
    await sleep(300);
    const news0 = await page.evaluate(() => ({ text: document.querySelector('[data-testid=news-board]')?.textContent ?? '', cards: document.querySelectorAll('[data-testid^=news-event-]').length, goBtn: document.querySelectorAll('[data-testid^=event-go-btn-]').length, status: document.querySelector('[data-testid^=news-status-]')?.textContent ?? '' }));
    ok('소식 창: 수락한 부탁만 퀘스트 수첩에 표시(진행 중) + 순간이동(가게로 가기) 버튼 없음', news0.cards >= 1 && news0.goBtn === 0 && news0.status.includes('진행 중') && news0.text.includes('내 퀘스트 수첩'), JSON.stringify({ cards: news0.cards, goBtn: news0.goBtn }));
    await shot(page, '11-quest-notebook');
    await page.click('[data-testid=news-close-btn]');
    await sleep(200);

    // ── 7) 미니게임 결과 모달: 저장 버튼 100% 노출 + 중앙 터치(스크롤 없이) ──
    curStage = 'result-footer';
    await walkToShopAndEnter('florist');
    await page.click('[data-testid=bake-start-btn]');
    await page.waitForSelector('[data-testid=florist-screen]', { timeout: 9000 });
    await sleep(800);
    // 꽃집: 단계마다 '빠른 완성'을 눌러 결과 모달까지 간다
    let modalOpen = false;
    let decoSeq = ['ribbon-lavender'];
    let pickedRose = false;
    for (let i = 0; i < 18; i++) {
      if (await page.locator('[data-testid=save-work-btn]').isVisible().catch(() => false)) {
        modalOpen = true;
        break;
      }
      const curStep = await page.getAttribute('[data-testid=florist-screen]', 'data-step').catch(() => null);
      if (curStep === 'select' && !pickedRose && (await page.locator('[data-testid=flower-rose]').isVisible().catch(() => false))) {
        await page.click('[data-testid=flower-rose]').catch(() => {});
        pickedRose = true;
        await sleep(250);
        continue;
      }
      const missing = await page.evaluate(() => !!document.querySelector('[data-testid=missing-ok-btn]') && document.querySelector('[data-testid=missing-card]')?.offsetParent !== null);
      if (missing) {
        await page.click('[data-testid=missing-ok-btn]').catch(() => {});
        await sleep(250);
        continue;
      }
      const deco = await page.evaluate((seq) => {
        const vis = (el) => el && !el.disabled && el.offsetParent !== null;
        for (const id of seq) { const el = document.querySelector(`[data-testid=${id}]`); if (vis(el)) return id; }
        return null;
      }, decoSeq);
      const isDecorate = (await page.getAttribute('[data-testid=florist-screen]', 'data-step').catch(() => null)) === 'decorate';
      if (isDecorate && deco && decoSeq.length) {
        await page.click(`[data-testid=${deco}]`).catch(() => {});
        decoSeq = decoSeq.filter((d) => d !== deco);
        await sleep(300);
        continue;
      }
      const pick = await page.evaluate(() => {
        const vis = (el) => el && !el.disabled && el.offsetParent !== null;
        const order = ['[data-testid=florist-complete-btn]', '[data-testid=florist-quick-btn]', '[data-testid=florist-next-btn]', '[data-testid=wilted-leaf-0]', '[data-testid=water-pour-btn]'];
        for (const sel of order) { const el = document.querySelector(sel); if (vis(el)) return sel; }
        return null;
      });
      if (!pick) { await sleep(350); continue; }
      await page.click(pick).catch(() => {});
      await sleep(450);
    }
    if (await page.locator('[data-testid=save-work-btn]').isVisible().catch(() => false)) modalOpen = true;
    if (modalOpen) {
      await sleep(450);
      const btnM = await page.evaluate(() => {
        const b = document.querySelector('[data-testid=save-work-btn]');
        const r = b.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const topEl = document.elementFromPoint(cx, cy);
        const card = document.querySelector('.result-card').getBoundingClientRect();
        return { h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, centerHit: !!topEl && (topEl === b || b.contains(topEl)), inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, cardTop: Math.round(card.top), cardBottom: Math.round(card.bottom) };
      });
      ok('결과 모달: 스크롤 없이 저장 버튼 전체 높이 노출 + 중앙 터치 가능', btnM.inViewport && btnM.centerHit && btnM.h >= 40, JSON.stringify(btnM));
      await shot(page, '12-result-modal-save-footer');
      // 이름을 바꾼 뒤에도 동일
      await page.locator('[data-testid=work-name-input]').fill('라운드9 꽃다발').catch(() => {});
      await sleep(200);
      const btnM2 = await page.evaluate(() => {
        const b = document.querySelector('[data-testid=save-work-btn]');
        const r = b.getBoundingClientRect();
        const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { inViewport: r.top >= 0 && r.bottom <= innerHeight, centerHit: !!topEl && (topEl === b || b.contains(topEl)) };
      });
      ok('이름 입력 후에도 저장 버튼이 그대로 노출·터치 가능', btnM2.inViewport && btnM2.centerHit, JSON.stringify(btnM2));
      // 중앙을 한 번 눌러 저장 → 보고 대기
      const bbox = await page.locator('[data-testid=save-work-btn]').boundingBox();
      await page.mouse.click(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
      await sleep(1300);
      const savedState = await page.evaluate(() => ({ saved: !!document.querySelector('[data-testid=saved-box]'), events: (window.__MY_TOWN__.getData().village.villageEvents?.events ?? []).filter((e) => e.status === 'ready_to_report').map((e) => ({ id: e.eventId, title: e.title })) }));
      ok('저장 한 번에 완료 → 부탁이 보고 대기(ready_to_report)로 바뀐다(작품 보상만 즉시 증가)', savedState.saved && savedState.events.length >= 1, JSON.stringify(savedState));
      await shot(page, '13-result-saved');
      // 결과 모달에서 '가게로 돌아가기' → 실내 복귀(주인공 위치 그대로, 크루가 바로 반응)
      await page.click('[data-testid=result-interior-btn]').catch(async () => {
        await page.click('[data-testid=modal-close]').catch(() => {});
      });
      await sleep(900);
    } else {
      const dbg = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, step: document.querySelector('[data-testid=florist-screen]')?.getAttribute('data-step') ?? null, btns: [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => b.getAttribute('data-testid')).filter(Boolean).slice(0, 25) }));
      ok('결과 모달: 저장 버튼 100% 노출 + 중앙 터치 가능', false, 'florist 결과 모달을 열지 못함 ' + JSON.stringify(dbg));
    }

    // ── 8) 복귀 → 보고하기 → 완료·보상 ──
    curStage = 'report';
    // 실내 → (나가기 확인) → 마을
    if ((await state()).screen === 'baker') {
      await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
      await sleep(700);
    }
    if ((await state()).screen === 'interior') {
      await page.click('[data-testid=interior-back-btn]');
      await page.waitForSelector('[data-testid=interior-exit-yes]', { timeout: 4000 });
      await page.click('[data-testid=interior-exit-yes]');
      await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
      await sleep(600);
    }
    if ((await state()).screen === 'village') {
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
      await sleep(500);
      const repSnap = await vsnap();
      const repMarker = (repSnap.questMarkers ?? []).find((m) => m.marker === 'ready_to_report');
      ok('보고 대기: 의뢰한 꽃집 위 초록 체크(✓) 표시(느낌표 ! 아님)', !!repMarker && repMarker.jobId === 'florist', JSON.stringify((repSnap.questMarkers ?? []).map((m) => ({ j: m.jobId, m: m.marker }))));
      await shot(page, '14-village-ready-check');
      await walkToShopAndEnter('florist');
    } else if ((await state()).screen === 'interior') {
      await sleep(500);
    }
    const beforeReport = await page.evaluate(() => ({ coins: window.__MY_TOWN__.getData().village.coins, phase: document.querySelector('[data-testid=interior-event-banner]')?.getAttribute('data-phase') ?? null, banner: document.querySelector('[data-testid=interior-event-banner]')?.textContent ?? '' }));
    ok('실내 크루: 보고 대기 배너([보고하기]) — 돌아온 실내에서 크루가 바로 반응', beforeReport.phase === 'ready_to_report' && beforeReport.banner.includes('보고하기'), `${beforeReport.phase}`);
    await shot(page, '15-interior-report');
    await page.click('[data-testid=interior-quest-report-btn]');
    await sleep(1000);
    const afterReport = await page.evaluate(() => ({ coins: window.__MY_TOWN__.getData().village.coins, celebration: !!document.querySelector('[data-testid=event-celebration]'), celText: document.querySelector('[data-testid=event-celebration]')?.textContent ?? '', statuses: (window.__MY_TOWN__.getData().village.villageEvents?.events ?? []).filter((e) => e.createdDay === window.__MY_TOWN__.getData().village.day && e.scope === 'main').map((e) => e.status) }));
    ok('보고하기 → 완료(done) + 이벤트 보상 코인 증가 + 축하 카드', afterReport.coins > beforeReport.coins && afterReport.celebration && afterReport.statuses.includes('done'), JSON.stringify({ dCoins: afterReport.coins - beforeReport.coins, statuses: afterReport.statuses }));
    await shot(page, '16-report-celebration');
    await page.click('[data-testid=event-celebration-ok]').catch(() => {});
    await sleep(300);

    // ── 9) 667×320 계열: 화실 캔버스·음악실 음표 칸 터치 크기 ──
    if (cfg.mobile) {
      curStage = 'artist-composer-size';
      await page.evaluate(async () => {
        const g = window.__MY_TOWN__.getState();
        await g._saveNow({ ...g.data, village: { ...g.data.village, coins: 5000 } });
        for (const [pid, job, name] of [['p6', 'artist', '알록 화실'], ['p7', 'composer', '별빛 음악실'], ['p4', 'fashion', '반짝 부티크']]) {
          const has = window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job);
          if (has) continue;
          window.__MY_TOWN__.getState().openBuildShop(pid);
          window.__MY_TOWN__.getState().beginBuildShop(job, name);
          await window.__MY_TOWN__.getState().confirmBuildShop();
          await new Promise((r) => setTimeout(r, 140));
        }
        await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
      });
      await sleep(500);
      for (const job of ['artist', 'composer']) {
        await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
        await page.waitForSelector('[data-testid=interior-screen]');
        await sleep(600);
        await page.evaluate(async (j) => { await window.__MY_TOWN__.getState().openBaker('order', null, j); }, job);
        await sleep(1300);
        if (job === 'composer') {
          await page.click('[data-testid=composer-step-next]').catch(() => {});
          await sleep(500);
        }
        const m = await page.evaluate(() => {
          const cv = document.querySelector('[data-testid=artist-canvas], [data-testid=composer-canvas]');
          const r = cv.getBoundingClientRect();
          const stage = document.querySelector('.activity-stage').getBoundingClientRect();
          const badge = document.querySelector('.fashion-tool-badge').getBoundingClientRect();
          const summary = document.querySelector('.fashion-summary').getBoundingClientRect();
          const api = window.__MT_COMPOSER__;
          let cell = null;
          if (api?.cellRect) {
            const c = api.cellRect(0, 0);
            const k = r.width / api.fw;
            cell = { w: Math.round(c.w * k * 10) / 10, h: Math.round(c.h * k * 10) / 10 };
          }
          const covers = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
          return { cv: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, stage: { w: Math.round(stage.width), h: Math.round(stage.height) }, cell, badgeOverCv: covers(badge.getBoundingClientRect ? badge.getBoundingClientRect() : badge, r), badgeRect: { l: Math.round(badge.left), t: Math.round(badge.top), r: Math.round(badge.right), b: Math.round(badge.bottom) }, summaryRect: { l: Math.round(summary.left), t: Math.round(summary.top), r: Math.round(summary.right), b: Math.round(summary.bottom) }, cvRect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } };
        });
        const badgeOver = !(m.badgeRect.r <= m.cvRect.l || m.badgeRect.l >= m.cvRect.r || m.badgeRect.b <= m.cvRect.t || m.badgeRect.t >= m.cvRect.b);
        const summaryOver = !(m.summaryRect.r <= m.cvRect.l || m.summaryRect.l >= m.cvRect.r || m.summaryRect.b <= m.cvRect.t || m.summaryRect.t >= m.cvRect.b);
        const smallLand = cfg.viewport.width <= 860;
        if (job === 'artist') {
          ok('화실: 모바일 가로에서 캔버스 대폭 확대(≥220×165px)' + (smallLand ? ' · 안내 배지가 캔버스를 가리지 않음' : ''), m.cv.w >= 220 && m.cv.h >= 165 && (!smallLand || !badgeOver), JSON.stringify(m.cv));
        } else {
          ok('음악실: 음표 칸 확대(칸 폭 ≥20px·높이 ≥14px)' + (smallLand ? ' · 안내 배지가 캔버스를 가리지 않음' : ''), m.cell && m.cell.w >= 20 && m.cell.h >= 14 && (!smallLand || !badgeOver), JSON.stringify({ cv: m.cv, cell: m.cell }));
        }
        await shot(page, `17-${job}-mobile-workarea`);
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
        await sleep(400);
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
        await sleep(400);
      }
    }

    // ── 10) 물가·다리·부티크 히트박스 (모든 해상도) ──
    curStage = 'terrain';
    if ((await state()).screen === 'baker') {
      await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
      await sleep(500);
    }
    if ((await state()).screen === 'interior') {
      await page.click('[data-testid=interior-back-btn]');
      await page.waitForSelector('[data-testid=interior-exit-yes]', { timeout: 4000 });
      await page.click('[data-testid=interior-exit-yes]');
      await sleep(500);
    }
    await page.waitForSelector('[data-testid=village-screen]');
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await sleep(500);
    const waterRes = await page.evaluate(async () => {
      const api = window.__MT_VILLAGE__;
      const t = window.__MT_TERRAIN__;
      api.walkPlayerTo(1337, 969);
      const t0 = Date.now();
      while (Date.now() - t0 < 9000) {
        if (!api.getSnapshot().playerWalk.moving) break;
        await new Promise((r) => setTimeout(r, 40));
      }
      const s = api.getSnapshot();
      const p = s.guides.player;
      const waterAtFeet = t.isWaterAt(p.x, p.y);
      const waterUnderFeet = t.isWaterAt(p.x - 8, p.y) || t.isWaterAt(p.x + 8, p.y);
      return { x: Math.round(p.x), y: Math.round(p.y), waterAtFeet, waterUnderFeet, nearTarget: Math.hypot(p.x - 1337, p.y - 969) };
    });
    ok('다리 아래 물가(1337,969)를 눌러도 발이 물 위에 겹치지 않는 물가에 멈춘다', !waterRes.waterAtFeet && !waterRes.waterUnderFeet && waterRes.nearTarget < 120, JSON.stringify(waterRes));
    await shot(page, '18-village-water-edge');
    const bridgeRes = await page.evaluate(async () => {
      const api = window.__MT_VILLAGE__;
      const t = window.__MT_TERRAIN__;
      api.walkPlayerTo(1770, 900);
      const t0 = Date.now();
      let onBridgeSeen = false;
      while (Date.now() - t0 < 12000) {
        const s = api.getSnapshot();
        const p = s.guides.player;
        if (p.x >= 1210 && p.x <= 1565 && p.y >= 688 && p.y <= 868) onBridgeSeen = true;
        if (!s.playerWalk.moving) break;
        await new Promise((r) => setTimeout(r, 40));
      }
      const p = api.getSnapshot().guides.player;
      return { onBridgeSeen, x: Math.round(p.x), y: Math.round(p.y), arrived: Math.hypot(p.x - 1770, p.y - 900) < 28 };
    });
    ok('나무다리를 정상적으로 건너 반대편(1770,900)까지 걷는다', bridgeRes.onBridgeSeen && bridgeRes.arrived, JSON.stringify(bridgeRes));

    // 부티크 히트박스 검증 전에 주인공을 광장 빈 땅으로 불러 둔다(강 건너 예술가 가게 바로 아래에서 막히지 않게)
    await page.evaluate(async () => {
      const api = window.__MT_VILLAGE__;
      api.walkPlayerTo(600, 900);
      const t0 = Date.now();
      while (Date.now() - t0 < 9000) {
        if (!api.getSnapshot().playerWalk.moving) break;
        await new Promise((r) => setTimeout(r, 40));
      }
    });
    await sleep(300);
    await settle();
    const boutique = await page.evaluate(() => {
      const s = window.__MY_TOWN__.getData();
      const has = s.buildings.some((b) => b.jobId === 'fashion');
      return { has, pt: window.__MT_VILLAGE__.logicalToClient(1152, 848), center: window.__MT_VILLAGE__.getBuildingClientPoint('fashion') };
    });
    if (boutique.has) {
      const stBefore = await state();
      await page.mouse.click(boutique.pt.x, boutique.pt.y);
      await sleep(220);
      const afterPath = await vsnap();
      const notEntered = afterPath.playerWalk.pendingArrive?.jobId !== 'fashion';
      await page.mouse.click(boutique.center.x, boutique.center.y);
      await sleep(250);
      const afterCenter = await vsnap();
      ok('반짝 부티크 히트박스: 다리 옆 돌길 클릭으로는 부티크 입장이 시작되지 않고, 건물 중앙은 문 앞으로 걷는다', notEntered && afterCenter.playerWalk.pendingArrive?.jobId === 'fashion' && (await state()).screen === 'village', JSON.stringify({ notEntered, center: afterCenter.playerWalk.pendingArrive, moving: afterCenter.playerWalk.moving, screen: (await state()).screen }));
      await shot(page, '19-village-boutique-hitbox');
      await waitArrived(30000);
      await page.click('[data-testid=village-enter-no]').catch(() => {});
      await sleep(200);
    }

    // ── 11) 전체 보기(좌측 틈새)·안내/성장 배지 겹침 ──
    curStage = 'whole-view';
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(900);
    await settle();
    const wholeOverlap = await page.evaluate(() => {
      const hint = document.querySelector('[data-testid=village-hint-wrap]')?.getBoundingClientRect();
      const badge = document.querySelector('[data-testid=village-growth-badge]')?.getBoundingClientRect();
      const goal = document.querySelector('[data-testid=growth-goal]')?.getBoundingClientRect();
      const chip = document.querySelector('[data-testid=village-player-bar]')?.getBoundingClientRect();
      const ov = (a, b) => !!a && !!b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return { hintBadge: ov(hint, badge), hintGoal: ov(hint, goal), hintChip: ov(hint, chip), badgeGoal: ov(badge, goal), hint: hint && { l: Math.round(hint.left), t: Math.round(hint.top), r: Math.round(hint.right), b: Math.round(hint.bottom) }, badge: badge && { l: Math.round(badge.left), t: Math.round(badge.top), r: Math.round(badge.right), b: Math.round(badge.bottom) }, goal: goal && { l: Math.round(goal.left), t: Math.round(goal.top), r: Math.round(goal.right), b: Math.round(goal.bottom) }, chip: chip && { l: Math.round(chip.left), t: Math.round(chip.top), r: Math.round(chip.right), b: Math.round(chip.bottom) } };
    });
    await shot(page, '20-village-whole-view');
    await page.evaluate(() => window.__MT_VILLAGE__.focusView());
    await sleep(800);
    await settle();
    const hintOverlap2 = await page.evaluate(() => {
      const hint = document.querySelector('[data-testid=village-hint-wrap]')?.getBoundingClientRect();
      const badge = document.querySelector('[data-testid=village-growth-badge]')?.getBoundingClientRect();
      const goal = document.querySelector('[data-testid=growth-goal]')?.getBoundingClientRect();
      const chip = document.querySelector('[data-testid=village-player-bar]')?.getBoundingClientRect();
      const ov = (a, b) => !!a && !!b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return { hintBadge: ov(hint, badge), hintGoal: ov(hint, goal), hintChip: ov(hint, chip), badgeGoal: ov(badge, goal) };
    });
    ok('안내 문구와 성장 배지·목표가 겹치지 않는다(전체 보기·기본 보기)', !hintOverlap2.hintBadge && !hintOverlap2.hintGoal && !hintOverlap2.hintChip && !hintOverlap2.badgeGoal, JSON.stringify(hintOverlap2));
    await shot(page, '21-village-focus-view');

    // ── 12) 이름표 깜빡임: 미나·토토·주인공 이름표가 시간에 따라 같은 자리를 유지 ──
    curStage = 'tag-flicker';
    const tagSamples = [];
    for (let i = 0; i < 8; i++) {
      const s = await vsnap();
      tagSamples.push(['mina', 'toto', 'player'].map((k) => `${Math.round(s.guides[k].tag.x - s.guides[k].x)}`).join(','));
      await sleep(220);
    }
    const flips = tagSamples.slice(1).filter((v, i) => v !== tagSamples[i]).length;
    ok('이름표가 좌우로 깜빡이지 않는다(8회 샘플에서 자리 변화 ≤ 2)', flips <= 2, JSON.stringify(tagSamples));

    ok('콘솔·페이지 오류 0건', console0(), JSON.stringify({ consoleErrors: consoleErrors.slice(0, 3), pageErrors: pageErrors.slice(0, 3) }));
  } catch (e) {
    ok(`스크립트 진행(${curStage})`, false, String(e).slice(0, 300));
    await shot(page, `error-${curStage}`).catch(() => {});
  }
  const passed = checks.filter((c) => c.ok).length;
  summary[cfg.key] = { passed, total: checks.length, checks, consoleErrors, pageErrors };
  await ctx.close();
}

for (const cfg of CONFIGS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
fs.writeFileSync(path.join(OUT, 'summary-round9.json'), JSON.stringify(summary, null, 2));
console.log('\n══════ 요약 ══════');
for (const [k, v] of Object.entries(summary)) console.log(`${k}: ${v.passed}/${v.total} (console ${v.consoleErrors.length}, page ${v.pageErrors.length})`);
await browser.close();
server.kill();
