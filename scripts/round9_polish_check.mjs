/**
 * 라운드9 마무리 검증 + 스크린샷 (Playwright)
 *  - 대상 4가지: ① 동물병원 누끼(보리 실화면) ② 꽃집 시든 잎 위치 ③ 실내 크루 말풍선 ↔ 목표 배지
 *                ④ 마을 상단 [꾸미기] 버튼 ↔ 안내 배너
 *  - 해상도: 667×320, 740×360, 912×440, 1280×800
 *  - 저장: screenshots/round9-polish/<viewport>/*.png + summary-round9-polish.json
 *  - 실행: npm run build 후
 *      LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/round9_polish_check.mjs (ONLY=667x320)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round9-polish');
const PORT = Number(process.env.PORT ?? 4341);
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
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));

  const shot = async (name) => {
    await page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 5; i++) {
      let clicked = false;
      for (const sel of ['[data-testid=growth-celebration-ok]', '[data-testid=event-celebration-ok]']) {
        if (await page.isVisible(sel).catch(() => false)) {
          await page.click(sel).catch(() => {});
          await sleep(220);
          clicked = true;
        }
      }
      if (!clicked) break;
    }
  };
  // 마을 상단 안내 배너가 칩·꾸미기 버튼·목표 배지·마을 성장 배지와 겹치지 않는지
  const measureVillageHud = () =>
    page.evaluate(() => {
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) return null;
        return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
      };
      const ov = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
      const hint = rect('[data-testid=village-hint-wrap]');
      const chip = rect('[data-testid=village-player-bar]');
      const edit = rect('[data-testid=edit-protagonist-btn]');
      const goal = rect('[data-testid=growth-goal]');
      const badge = rect('[data-testid=village-growth-badge]');
      return {
        hint, chip, edit, goal, badge,
        hintChip: ov(hint, chip), hintEdit: ov(hint, edit), hintGoal: ov(hint, goal), hintBadge: ov(hint, badge),
        editGoal: ov(edit, goal),
        text: (document.querySelector('[data-testid=village-hint]')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 46),
      };
    });
  const measureInteriorCrew = () =>
    page.evaluate(() => {
      const sn = window.__MT_INTERIOR__?.getSnapshot?.() ?? null;
      const crew = sn?.crew ?? null;
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return null;
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) return null;
        return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
      };
      const ov = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
      const bub = crew?.bubbleClient
        ? { l: Math.round(crew.bubbleClient.left), t: Math.round(crew.bubbleClient.top), r: Math.round(crew.bubbleClient.left + crew.bubbleClient.width), b: Math.round(crew.bubbleClient.top + crew.bubbleClient.height) }
        : null;
      const body = crew?.bodyClient
        ? { l: Math.round(crew.bodyClient.left), t: Math.round(crew.bodyClient.top), r: Math.round(crew.bodyClient.left + crew.bodyClient.width), b: Math.round(crew.bodyClient.top + crew.bodyClient.height) }
        : null;
      const stage = document.querySelector('.interior-stage')?.getBoundingClientRect();
      const stageRect = stage ? { l: Math.round(stage.left), t: Math.round(stage.top), r: Math.round(stage.right), b: Math.round(stage.bottom) } : null;
      const goal = rect('[data-testid=growth-goal]');
      const tools = rect('.stage-tools');
      const banner = rect('[data-testid=interior-event-banner]');
      const hint = rect('.interior-hint');
      const zoom = rect('.interior-zoom');
      return {
        crewName: crew?.name ?? null, bubbleText: crew?.bubbleText ?? null,
        bubble: bub, body, stage: stageRect, goal, tools, banner, hint, zoom,
        overlapGoal: ov(bub, goal), overlapTools: ov(bub, tools), overlapBanner: ov(bub, banner),
        overlapHint: ov(bub, hint), overlapZoom: ov(bub, zoom), overlapBody: ov(bub, body),
        insideStage: !!bub && !!stageRect && bub.l >= stageRect.l - 1 && bub.t >= stageRect.t - 1 && bub.r <= stageRect.r + 1 && bub.b <= stageRect.b + 1,
      };
    });
  const newSaveAndEnter = async (villageName, residentName) => {
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(180);
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(180);
    await page.locator('[data-testid=village-name-input]').fill(villageName).catch(() => {});
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(180);
    await page.locator('[data-testid=resident-name-input]').fill(residentName);
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(800);
    await dismissCelebrations();
  };

  try {
    // ── 0) 마을 시작 (빈 마을) ──
    curStage = 'village-empty';
    await newSaveAndEnter('라운드9 마무리', '하늘이');
    const hud0 = await measureVillageHud();
    ok('빈 마을: 안내 배너가 주인공 칩·[꾸미기]·목표 배지·성장 배지와 겹치지 않는다', !!hud0.hint && !hud0.hintChip && !hud0.hintEdit && !hud0.hintGoal && !hud0.hintBadge && !hud0.editGoal, JSON.stringify({ hint: hud0.hint, edit: hud0.edit, badge: hud0.badge, text: hud0.text }));
    await shot('01-village-hint-empty');

    // ── 1) 첫 가게(꽃집) 짓기 ──
    curStage = 'build-florist';
    await page.evaluate(async () => {
      const g = window.__MY_TOWN__.getState();
      g.openBuildShop('p1');
      g.beginBuildShop('florist', '꽃송이 꽃집');
      await g.confirmBuildShop();
    });
    await sleep(1500);
    await dismissCelebrations();
    await sleep(400);
    await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      if (!st.data.village.villageEvents) {
        st.ensureEventsToday();
        await new Promise((r) => setTimeout(r, 500));
      }
    });
    await sleep(600);
    await dismissCelebrations();
    const hud1 = await measureVillageHud();
    ok('첫 가게 후: 안내 배너 ↔ 상단 [꾸미기] 버튼·칩·목표·성장 배지 겹침 없음', !!hud1.hint && !hud1.hintChip && !hud1.hintEdit && !hud1.hintGoal && !hud1.hintBadge && !hud1.editGoal, JSON.stringify({ hint: hud1.hint, chip: hud1.chip, edit: hud1.edit, goal: hud1.goal, badge: hud1.badge, text: hud1.text }));
    await shot('02-village-hint-first-shop');

    // ── 2) 실내: 담당 크루 말풍선 ↔ 목표 배지 비겹침 ──
    curStage = 'interior-crew';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(1500);
    const cr = await measureInteriorCrew();
    ok('실내: 담당 크루 말풍선이 목표 배지·도구 막대·퀘스트 배너·안내·줌·크루 몸과 겹치지 않고 무대 안에 보인다', !!cr.bubble && !!cr.bubbleText && cr.insideStage && !cr.overlapGoal && !cr.overlapTools && !cr.overlapBanner && !cr.overlapHint && !cr.overlapZoom && !cr.overlapBody, JSON.stringify({ crew: cr.crewName, bubble: cr.bubble, goal: cr.goal, tools: cr.tools, banner: cr.banner, body: cr.body, text: (cr.bubbleText ?? '').slice(0, 26) }));
    await shot('03-interior-crew-bubble');

    // ── 3) 꽃집 돌보기: 시든 잎 3번째 위치(탁자 위로 뜨지 않음) + 탭 동작 ──
    curStage = 'florist-care';
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('order', null, 'florist');
    });
    await page.waitForSelector('[data-testid=florist-screen]', { timeout: 9000 });
    await sleep(700);
    await page.click('[data-testid=florist-next-btn]').catch(() => {});
    await sleep(500);
    if (await page.isVisible('[data-testid=missing-ok-btn]').catch(() => false)) {
      await page.click('[data-testid=missing-ok-btn]');
      await sleep(250);
    }
    await page.waitForSelector('[data-testid=florist-care-tools]', { timeout: 8000 });
    await sleep(350);
    const leaves = await page.evaluate(() => {
      const box = document.querySelector('.florist-preview-box').getBoundingClientRect();
      const stage = document.querySelector('.activity-stage').getBoundingClientRect();
      const bg = getComputedStyle(document.querySelector('.activity-stage')).backgroundImage;
      return {
        box: { l: Math.round(box.left), t: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) },
        stage: { l: Math.round(stage.left), t: Math.round(stage.top), w: Math.round(stage.width), h: Math.round(stage.height) },
        bg,
        leaves: [0, 1, 2].map((i) => {
          const el = document.querySelector(`[data-testid=wilted-leaf-${i}]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const cx = (r.left + r.width / 2 - box.left) / box.width;
          const cy = (r.top + r.height / 2 - box.top) / box.height;
          return { i, cx: Math.round(cx * 1000) / 10, cy: Math.round(cy * 1000) / 10, w: Math.round(r.width), r: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } };
        }),
      };
    });
    const L = leaves.leaves.filter(Boolean);
    const l2 = L[2];
    // 무대 배경(16:9 cover)에서 나무 탁자 윗선이 상자 안에서 차지하는 높이 비율
    const isTableLine = (() => {
      const imgAspect = 1344 / 756;
      const stAspect = leaves.stage.w / leaves.stage.h;
      const tableY = 505 / 756; // stage-florist.jpg 의 탁자 뒷선
      if (stAspect >= imgAspect) {
        // 가로가 꽉 참 → 이미지 전체 높이가 무대 높이의 (imgAspect/stAspect) 로 들어와 위아래가 잘린다
        const shown = imgAspect / stAspect;
        const off = (1 - shown) / 2;
        return (tableY - off) / shown;
      }
      const shown = stAspect / imgAspect;
      const off = (1 - shown) / 2;
      return (tableY - off) / shown;
    })();
    const l2InsideBox = l2 && l2.cx >= 28 && l2.cx <= 72 && l2.cy <= 66;
    const l2NotTable = l2 && l2.cy <= Math.max(66, isTableLine * 100 - 6);
    const l2FromL0 = l2 && L[0] && Math.hypot((l2.cx - L[0].cx) / 100 * leaves.box.w, (l2.cy - L[0].cy) / 100 * leaves.box.h) > (l2.w / 2 + 1);
    ok('꽃집 돌보기: 시든 잎 3장이 있고 3번째 잎이 리본 왼쪽 고리(약 44%, 64%)에 붙어 탁자 위로 뜨지 않는다', L.length === 3 && !!l2 && Math.abs(l2.cx - 44) <= 1.5 && Math.abs(l2.cy - 64) <= 1.5 && l2InsideBox && l2NotTable, JSON.stringify({ l2, isTableLinePct: Math.round(isTableLine * 100), box: leaves.box }));
    ok('꽃집 돌보기: 작은 화면에서도 3번째 잎이 0번 잎 탭 중심을 덮지 않는다', !!l2FromL0, JSON.stringify({ l0: L[0]?.r, l2: l2?.r }));
    await shot('04-florist-care-wilted-leaves');
    // 시든 잎을 3장 차례로 눌러 실제로 떼어지는지 (3 → 2 → 1 → 0)
    const counts = [];
    for (const i of [2, 0, 1]) {
      const el = page.locator(`[data-testid=wilted-leaf-${i}]`);
      if (await el.count()) {
        await el.click({ timeout: 3000 }).catch(async () => {
          const bb = await el.boundingBox();
          if (bb) await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
        });
        await sleep(300);
      }
      counts.push(await page.locator('[data-testid^=wilted-leaf-]').count());
    }
    ok('꽃집 돌보기: 시든 잎 3장을 차례로 눌러 모두 떼어 낼 수 있다(2→1→0)', counts[0] === 2 && counts[1] === 1 && counts[2] === 0, JSON.stringify(counts));

    // ── 4) 결과 모달: 저장 버튼 노출·터치(667×320 회귀) ──
    curStage = 'result-modal';
    await page.click('[data-testid=florist-quick-btn]').catch(() => {});
    await sleep(700);
    if (await page.isVisible('[data-testid=missing-ok-btn]').catch(() => false)) {
      await page.click('[data-testid=missing-ok-btn]');
      await sleep(250);
    }
    if (await page.isVisible('[data-testid=ribbon-lavender]').catch(() => false)) {
      await page.click('[data-testid=ribbon-lavender]');
      await sleep(300);
    }
    await page.click('[data-testid=florist-complete-btn]').catch(() => {});
    await page.waitForSelector('[data-testid=save-work-btn]', { timeout: 8000 });
    await sleep(450);
    const btnM = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=save-work-btn]');
      const r = b.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      return { h: Math.round(r.height), inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, centerHit: !!topEl && (topEl === b || b.contains(topEl)) };
    });
    ok('결과 모달: 스크롤 없이 저장 버튼 전체가 보이고 가운데를 누를 수 있다', btnM.inViewport && btnM.centerHit && btnM.h >= 30, JSON.stringify(btnM));
    await shot('05-florist-result-modal');
    await page.locator('[data-testid=work-name-input]').fill('라운드9 마무리 꽃다발').catch(() => {});
    await sleep(200);
    const bbox = await page.locator('[data-testid=save-work-btn]').boundingBox();
    await page.mouse.click(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
    await sleep(1300);
    const savedOk = await page.evaluate(() => !!document.querySelector('[data-testid=saved-box]'));
    ok('결과 모달: 저장 버튼을 누르면 저장 완료', savedOk);

    // ── 5) 마을 복귀(첫 작품 저장 후): 꾸미기 ↔ 안내 배너 재확인 ──
    curStage = 'village-after-work';
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(500);
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await sleep(900);
    await dismissCelebrations();
    await sleep(300);
    const hud2 = await measureVillageHud();
    ok('작품 저장 뒤 마을: 안내 배너(코인 안내 등)가 [꾸미기]·칩·목표·성장 배지와 겹치지 않는다', !!hud2.hint && !hud2.hintChip && !hud2.hintEdit && !hud2.hintGoal && !hud2.hintBadge && !hud2.editGoal, JSON.stringify({ hint: hud2.hint, edit: hud2.edit, goal: hud2.goal, badge: hud2.badge, text: hud2.text }));
    await shot('06-village-hint-after-work');

    // ── 6) 667×320 모바일 회귀: 화실 캔버스·음악실 음표 칸 크기 ──
    if (cfg.mobile) {
      curStage = 'artist-composer';
      await page.evaluate(async () => {
        const g = window.__MY_TOWN__.getState();
        await g._saveNow({ ...g.data, village: { ...g.data.village, coins: 5000 } });
        for (const [pid, job, name] of [['p6', 'artist', '알록 화실'], ['p7', 'composer', '별빛 음악실']]) {
          if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
          const st = window.__MY_TOWN__.getState();
          st.openBuildShop(pid);
          st.beginBuildShop(job, name);
          await st.confirmBuildShop();
          await new Promise((r) => setTimeout(r, 180));
        }
        await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
      });
      await sleep(600);
      await dismissCelebrations();
      for (const job of ['artist', 'composer']) {
        curStage = `${job}-workarea`;
        await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
        await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
        await sleep(700);
        await page.evaluate(async (j) => {
          await window.__MY_TOWN__.getState().openBaker('order', null, j);
        }, job);
        await sleep(1300);
        if (job === 'composer') {
          await page.click('[data-testid=composer-step-next]').catch(() => {});
          await sleep(500);
        }
        const m = await page.evaluate(() => {
          const cv = document.querySelector('[data-testid=artist-canvas], [data-testid=composer-canvas]');
          const r = cv.getBoundingClientRect();
          const api = window.__MT_COMPOSER__;
          let cell = null;
          if (api?.cellRect) {
            const c = api.cellRect(0, 0);
            const k = r.width / api.fw;
            cell = { w: Math.round(c.w * k * 10) / 10, h: Math.round(c.h * k * 10) / 10 };
          }
          const badge = document.querySelector('.fashion-tool-badge');
          const br = badge.getBoundingClientRect();
          const over = !(br.right <= r.left || br.left >= r.right || br.bottom <= r.top || br.top >= r.bottom);
          return { cv: { w: Math.round(r.width), h: Math.round(r.height) }, cell, badgeOver: over };
        });
        const smallLand = cfg.viewport.width <= 860;
        if (job === 'artist') {
          ok(`모바일 회귀(${cfg.key}) — 화실: 캔버스 확대 크기 유지(≥220×165)` + (smallLand ? ' · 안내 배지가 캔버스를 가리지 않음' : ''), m.cv.w >= 220 && m.cv.h >= 165 && (!smallLand || !m.badgeOver), JSON.stringify(m));
          await shot('07-artist-workarea');
        } else {
          ok(`모바일 회귀(${cfg.key}) — 음악실: 음표 칸 크기 유지(칸 폭 ≥20px·높이 ≥14px)` + (smallLand ? ' · 안내 배지가 캔버스를 가리지 않음' : ''), m.cell && m.cell.w >= 20 && m.cell.h >= 14 && (!smallLand || !m.badgeOver), JSON.stringify(m));
          await shot('08-composer-workarea');
        }
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
        await sleep(400);
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
        await sleep(500);
        await dismissCelebrations();
      }
    }

    // ── 7) 동물병원 보리(고양이) 실화면: 누끼 확인 ──
    curStage = 'vet-bori';
    await page.evaluate(async () => {
      const g = window.__MY_TOWN__.getState();
      await g._saveNow({ ...g.data, village: { ...g.data.village, coins: 5000 } });
      const st = window.__MY_TOWN__.getState();
      if (!window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === 'vet')) {
        st.openBuildShop('p2');
        st.beginBuildShop('vet', '몽글 동물병원');
        await st.confirmBuildShop();
        await new Promise((r) => setTimeout(r, 250));
        await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
      }
    });
    await sleep(700);
    await dismissCelebrations();
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('vet'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(700);
    await page.evaluate(async () => {
      await window.__MY_TOWN__.getState().openBaker('free', null, 'vet');
    });
    await page.waitForSelector('[data-testid=vet-screen]', { timeout: 9000 });
    await sleep(700);
    const catBtn = page.locator('[data-testid=vet-animal-cat]');
    await catBtn.scrollIntoViewIfNeeded().catch(() => {});
    await catBtn.click().catch(() => {});
    await sleep(600);
    const vetClue = await page.evaluate(() => ({
      step: document.querySelector('[data-testid=vet-screen]')?.getAttribute('data-step'),
      src: document.querySelector('[data-testid=vet-animal-img]')?.getAttribute('src') ?? '',
      alt: document.querySelector('[data-testid=vet-animal-img]')?.getAttribute('alt') ?? '',
    }));
    ok('동물병원: 고양이 보리 선택 → 진료 화면에 보리(animal-cat.png)가 보인다', vetClue.src.includes('vet/animal-cat.png') && vetClue.alt.includes('보리'), JSON.stringify(vetClue));
    await shot('09-vet-bori-clue');
    await page.click('[data-testid=vet-quick-btn]').catch(() => {});
    await sleep(500);
    if (await page.isVisible('[data-testid=missing-ok-btn]').catch(() => false)) {
      await page.click('[data-testid=missing-ok-btn]');
      await sleep(250);
    }
    // 2단계(도구 짝짓기) → 3단계(회복·케어 카드)
    for (let i = 0; i < 6; i++) {
      const step = await page.getAttribute('[data-testid=vet-screen]', 'data-step').catch(() => null);
      if (step === 'card') break;
      const nextBtn = page.locator('[data-testid=vet-next-btn]:visible');
      if (await nextBtn.count()) {
        await nextBtn.first().click().catch(() => {});
        await sleep(450);
      } else {
        await page.click('[data-testid=vet-quick-btn]').catch(() => {});
        await sleep(450);
      }
      if (await page.isVisible('[data-testid=missing-ok-btn]').catch(() => false)) {
        await page.click('[data-testid=missing-ok-btn]');
        await sleep(250);
      }
    }
    await sleep(500);
    const vetCard = await page.evaluate(() => ({
      step: document.querySelector('[data-testid=vet-screen]')?.getAttribute('data-step'),
      happySrc: document.querySelector('[data-testid=vet-recovered] img')?.getAttribute('src') ?? '',
      preview: !!document.querySelector('[data-testid=vet-preview]'),
    }));
    ok('동물병원: 회복(행복) 화면과 케어 카드 미리보기에도 보리(animal-cat.png)가 나온다', vetCard.happySrc.includes('vet/animal-cat.png') && vetCard.preview, JSON.stringify(vetCard));
    await shot('10-vet-bori-card');

    ok('콘솔·페이지 오류 0건', console0(), JSON.stringify({ consoleErrors: consoleErrors.slice(0, 3), pageErrors: pageErrors.slice(0, 3) }));
  } catch (e) {
    ok(`스크립트 진행(${curStage})`, false, String(e).slice(0, 400));
    await shot(`error-${curStage}`).catch(() => {});
  }
  const passed = checks.filter((c) => c.ok).length;
  summary[cfg.key] = { passed, total: checks.length, checks, consoleErrors, pageErrors };
  await ctx.close();
}

for (const cfg of CONFIGS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'summary-round9-polish.json'), JSON.stringify(summary, null, 2));
console.log('\n══════ 요약 ══════');
for (const [k, v] of Object.entries(summary)) console.log(`${k}: ${v.passed}/${v.total} (console ${v.consoleErrors.length}, page ${v.pageErrors.length})`);
await browser.close();
server.kill();
