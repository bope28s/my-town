/**
 * v3 8단계 재디자인 검증 + 대표 스크린샷 (Playwright)
 *  — 건물 접지·외관·실내 리디자인 (2026-12-25 사용자 피드백)
 *   1) 새 건물 3종(화실·음악실·농장) 외관·간판 확인 + 7개 가게 전체 보기(접지 그림자 7개·구분감)
 *   2) 7개 가게 발밑 접지 그림자 스프라이트(shop-ground-shadow-*)가 모두 있고 건물 발밑 좌표와 같다
 *   3) 새 실내 3종(room-artist/farmer/composer) + 직업별 기본 가구 배치(차별화) 확인
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800 (콘솔/페이지 오류 0)
 *  - 출력: screenshots/v3-step8-redesign/{vp}/*.png · summary.json
 *          912×440 대표 컷은 screenshots/v3-step8-redesign/ 루트에도 복사
 *  - 실행: npm run build 후 node scripts/v3-step8-redesign_shots.mjs [ONLY=912x440]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step8-redesign');
const PORT = Number(process.env.PORT ?? 4372);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'];
const launchBrowser = () => chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '740x360', viewport: { width: 740, height: 360 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 2, isMobile: false, hasTouch: false, mobile: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const JOBS = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer'];
const NEW_JOBS = ['artist', 'farmer', 'composer'];
/** 직업별 기본 배치(2026-12-25 차별화) — Placement 수와 핵심 가구 */
const EXPECT_LAYOUT = {
  artist: {
    count: 12,
    items: ['wall_shelf', 'clock', 'art_table', 'paint_shelf', 'easel', 'paint_cart', 'plant_sunflower', 'rug_star', 'chair_pink', 'table_round', 'lamp', 'plant_monstera'],
    walls: ['wall_shelf', 'clock'],
  },
  farmer: {
    count: 12,
    items: ['wall_shelf', 'bunting', 'sprout_stand', 'seed_shelf', 'harvest_table', 'plant_sunflower', 'watering_cart', 'plant_tulip', 'rug_flower', 'chair_mint', 'table_round', 'plant_monstera'],
    walls: ['wall_shelf', 'bunting'],
  },
  composer: {
    count: 13,
    items: ['clock', 'window_round', 'piano', 'music_shelf', 'composing_desk', 'gramophone', 'chair_pink', 'rug_star', 'chair_pink', 'table_round', 'lamp', 'plant_tulip', 'plant_cactus'],
    walls: ['clock', 'window_round'],
  },
};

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
  let curStage = 'boot';
  const consoleErrors = [];
  const pageErrors = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);

  const ctxOpts = {
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
  };
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`);
      console.log('    !! console.error at', curStage, JSON.stringify(msg.text()).slice(0, 160));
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
    await sleep(120);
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
    await sleep(80);
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const isnap = () => page.evaluate(() => window.__MT_INTERIOR__?.getSnapshot() ?? null);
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
          const st = window.__settleCam || (window.__settleCam = { k: '', n: 0 });
          if (st.k === k) st.n += 1;
          else {
            st.k = k;
            st.n = 1;
          }
          return st.n >= 4;
        },
        null,
        { timeout: 15000, polling: 130 },
      )
      .catch(() => {});
  };
  const rectOf = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    }, sel);
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 8; i++) {
      if ((await page.locator('[data-testid=event-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=event-celebration-ok]');
        await sleep(280);
        continue;
      }
      if ((await page.locator('[data-testid=growth-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=growth-celebration-ok]');
        await sleep(280);
        continue;
      }
      break;
    }
  };
  const waitNoBubble = async () => {
    await page
      .waitForFunction(() => {
        const s = window.__MT_VILLAGE__?.getSnapshot?.();
        return !!s && !s.bubble;
      }, null, { timeout: 9000 })
      .catch(() => {});
    await sleep(120);
  };

  try {
    // ── 0) 새 마을 시작 → 7개 가게를 지은 마을 만들기 ──
    curStage = 'create-village';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(450);
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(220);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(260);
    await page.locator('[data-testid=village-name-input]').fill('별빛 마을');
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(260);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tapSoft(page, '[data-testid=enter-village-btn]');
    await waitVillage();

    curStage = 'build-7-shops';
    {
      const res = await page.evaluate(async () => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 5000 } });
        const jobs = [
          ['p1', 'baker', '달콤 베이커리'],
          ['p2', 'florist', '꽃송이 꽃집'],
          ['p3', 'vet', '몽글 동물병원'],
          ['p4', 'fashion', '반짝 부티크'],
          ['p6', 'artist', '알록 화실'],
          ['p5', 'farmer', '햇살 농장'],
          ['p7', 'composer', '별빛 음악실'],
        ];
        for (const [plotId, jobId, shopName] of jobs) {
          const s = window.__MY_TOWN__.getState();
          s.dismissGrowthCelebration();
          s.openBuildShop(plotId);
          await new Promise((r) => setTimeout(r, 60));
          const okk = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
          if (!okk) return { ok: false, at: jobId };
          window.__MY_TOWN__.getState().dismissGrowthCelebration();
          await new Promise((r) => setTimeout(r, 60));
        }
        window.__MY_TOWN__.getState().dismissGrowthCelebration();
        const st = window.__MY_TOWN__.getState();
        return { ok: true, buildings: st.data.buildings.map((b) => `${b.jobId}@${b.plotId}`), coins: st.data.village.coins };
      });
      await sleep(500);
      await dismissCelebrations();
      ok(
        '① 7개 가게(빵집·꽃집·동물병원·부티크·화실·농장·음악실)를 지은 마을',
        res.ok && res.buildings.length === 7 && JOBS.every((j) => res.buildings.some((s) => s.startsWith(`${j}@`))),
        JSON.stringify(res),
      );
    }

    // ── 1) 접지 그림자 7개 · 전체 보기 ──
    curStage = 'whole-view';
    {
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(1200);
      await settleCamera();
      await waitNoBubble();
      const snapW = await vsnap();
      const shadows = snapW.groundShadows ?? [];
      const blds = snapW.buildings ?? [];
      const shadowOk =
        shadows.length === 7 &&
        JOBS.every((j) => shadows.some((s) => s.jobId === j)) &&
        JOBS.every((j) => {
          const s = shadows.find((x) => x.jobId === j);
          const b = blds.find((x) => x.jobId === j);
          return !!s && !!b && Math.abs(s.x - b.x) < 0.01 && Math.abs(s.y - b.y) < 0.01;
        });
      ok('② 7개 가게 모두 발밑 접지 그림자 스프라이트(shop-ground-shadow-*)가 있고 건물 좌표와 같다', shadowOk, JSON.stringify(shadows));
      const labels = snapW.signLabels ?? [];
      const inView = labels.filter((l) => l.client && l.client.l >= -2 && l.client.t >= -2 && l.client.r <= cfg.viewport.width + 2 && l.client.b <= cfg.viewport.height + 2);
      ok('③ 전체 보기에서 7개 가게 이름표·직업 아이콘이 화면 안에 보인다', labels.length === 7 && inView.length === 7 && snapW.view?.whole === true, JSON.stringify({ labels: labels.length, inView: inView.length, whole: snapW.view?.whole, scale: +(snapW.view?.scale ?? 0).toFixed(4) }));
      // 건물이 서로 심하게 겹치지 않는다(외형 구분감) — 이름표와 건물 발밑 좌표 간격
      await shot(page, 'village-whole-7shops');
      if (cfg.key === '912x440') fs.copyFileSync(path.join(dir, 'village-whole-7shops.png'), path.join(OUT, 'village-whole-7shops.png'));
    }

    // ── 2) 새 건물 3종 확대 컷 ──
    curStage = 'zoom-buildings';
    await tapSoft(page, '[data-testid=village-hint-close]');
    await sleep(250);
    for (const job of NEW_JOBS) {
      const snapB = await vsnap();
      const b = (snapB.buildings ?? []).find((x) => x.jobId === job);
      if (!b) {
        ok(`④ ${job} 건물 정보가 있다`, false);
        continue;
      }
      await page.evaluate(([x, y]) => window.__MT_VILLAGE__.centerOn(x, y - 60, 99), [b.x, b.y]);
      await sleep(900);
      await settleCamera();
      await waitNoBubble();
      const bpt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), job);
      const snapZ = await vsnap();
      const signLbl = (snapZ.signLabels ?? []).find((x) => x.jobId === job);
      const inShot = !!bpt && bpt.x > 0 && bpt.x < cfg.viewport.width && bpt.y > -40 && bpt.y < cfg.viewport.height;
      ok(`④ ${job} 건물 확대 컷 — 건물·간판 라벨이 화면 안에 들어온다(최대 확대)`, inShot && !!signLbl, JSON.stringify({ bpt, sign: signLbl?.client ?? null, z: +(snapZ.view?.z ?? 0).toFixed(2) }));
      const CW = Math.min(cfg.viewport.width, 400);
      const CH = Math.min(cfg.viewport.height, 340);
      const cx = Math.max(0, Math.min(cfg.viewport.width - CW, Math.round((bpt?.x ?? cfg.viewport.width / 2) - CW / 2)));
      const cy = Math.max(0, Math.min(cfg.viewport.height - CH, Math.round((bpt?.y ?? cfg.viewport.height / 2) - CH * 0.55)));
      const file = path.join(dir, `zoom-${job}-building.png`);
      await page.screenshot({ path: file, clip: { x: cx, y: cy, width: CW, height: CH } });
      await sleep(150);
      checks.push({ name: `④ zoom-${job}-building.png 저장`, ok: true, detail: JSON.stringify({ clip: { x: cx, y: cy, width: CW, height: CH }, scale: snapZ.view?.scale }) });
    }

    // ── 3) 새 실내 3종 입장 + 기본 가구 배치 확인 ──
    curStage = 'interiors';
    for (const job of NEW_JOBS) {
      await page.evaluate((j) => window.__MT_VILLAGE__.focusBuilding(j), job);
      await sleep(700);
      await settleCamera();
      await waitNoBubble();
      const bpt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), job);
      if (!bpt) {
        ok(`⑤ ${job} 건물을 눌러 실내에 들어간다`, false);
        continue;
      }
      await page.mouse.click(bpt.x, bpt.y);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      // 가구 아트 캔버스가 늦게 그려지는 항목이 있어 플레이어가 설 때까지 기다린 뒤 찍는다
      await page.waitForFunction(() => !!window.__MT_INTERIOR__.getSnapshot().player, null, { timeout: 8000 }).catch(() => {});
      await sleep(1500);
      const snapI = await isnap();
      const pls = snapI.placements ?? [];
      const items = pls.map((p) => p.itemId);
      const exp = EXPECT_LAYOUT[job];
      const sortedGot = [...items].sort().join(',');
      const sortedExp = [...exp.items].sort().join(',');
      ok(
        `⑤ ${job} 실내 — 새 방 껍데기 · 기본 가구 ${exp.count}개(직업별 차별 배치)`,
        pls.length === exp.count && sortedGot === sortedExp,
        JSON.stringify({ n: pls.length, match: sortedGot === sortedExp, diff: sortedGot === sortedExp ? '' : { got: items, exp: exp.items } }),
      );
      const walls = pls.filter((p) => p.surfaceId === 'wall').map((p) => p.itemId).sort().join(',');
      ok(`⑤ ${job} 벽 장식 배치가 다른 가게와 다르다`, walls === [...exp.walls].sort().join(','), walls);
      const slots = await page.evaluate(() => window.__MT_INTERIOR__.getVisitorSlots?.() ?? []);
      ok(`⑤ ${job} 방문 크루 자리가 (기본 배치와 겹치지 않게) 남아 있다`, Array.isArray(slots) && slots.length > 0, JSON.stringify({ slots: slots.length, player: snapI.player && [snapI.player.col, snapI.player.row] }));
      await shot(page, `interior-${job}-warm`);
      await sleep(400);
      await shot(page, `interior-${job}`);
      if (cfg.key === '912x440') fs.copyFileSync(path.join(dir, `interior-${job}.png`), path.join(OUT, `interior-${job}.png`));
      await tap(page, '[data-testid=interior-back-btn]');
      await waitVillage();
      await dismissCelebrations();
      await sleep(250);
    }

    // ── 4) 콘솔/페이지 오류 0 ──
    ok('⑥ 콘솔 오류 0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    ok('⑥ 페이지 오류 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } catch (err) {
    console.error(`  [${cfg.key}] ERROR at ${curStage}:`, String(err).slice(0, 700));
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(err).slice(0, 500) });
    await shot(page, `error-${curStage}`).catch(() => {});
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  const passed = checks.filter((c) => c.ok).length;
  const summary = { viewport: cfg.key, passed, total: checks.length, checks, consoleErrors, pageErrors };
  fs.writeFileSync(path.join(OUT, `summary-${cfg.key}.json`), JSON.stringify(summary, null, 2));
  console.log(`  → ${cfg.key}: ${passed}/${checks.length} · consoleErrors ${consoleErrors.length} · pageErrors ${pageErrors.length}`);
  if (consoleErrors.length) console.log('    console:', consoleErrors.slice(0, 5).join(' | '));
  if (pageErrors.length) console.log('    pageerr:', pageErrors.slice(0, 5).join(' | '));
  return summary;
}

/** 912×440 대표 확대컷 — 새 건물 3종을 각각 '그 가게 하나만 지은 깨끗한 마을'에서 최대 배율로 찍는다
 *  (7가게 마을 확대 컷은 이웃 가게 이름표·이름 태그가 가려서 대표 이미지로 쓰기 어렵다). */
async function soloZoomShots() {
  console.log('\n── 912×440 대표 확대컷(단독 마을: 이웃 이름표 없는 깨끗한 컷) ──');
  const browser = await launchBrowser();
  const solo = [
    ['artist', 'p6', '알록 화실'],
    ['farmer', 'p5', '햇살 농장'],
    ['composer', 'p7', '별빛 음악실'],
  ];
  for (const [job, plotId, shopName] of solo) {
    const ctx = await browser.newContext({ viewport: { width: 912, height: 440 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    try {
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
      await sleep(400);
      await page.locator('[data-testid=title-start-btn]').click();
      await page.waitForSelector('[data-testid=slot-select-modal]');
      await sleep(200);
      await page.locator('[data-testid=slot-1]').click();
      await page.waitForSelector('[data-testid=create-village-screen]');
      await sleep(220);
      await page.locator('[data-testid=village-name-input]').fill('별빛 마을');
      await page.locator('[data-testid=to-resident-btn]').click();
      await page.waitForSelector('[data-testid=create-resident-screen]');
      await sleep(220);
      await page.locator('[data-testid=resident-name-input]').fill('하늘이');
      await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]').click());
      await page.waitForSelector('[data-testid=village-screen]');
      await page.waitForFunction(() => !!window.__MT_VILLAGE__);
      await sleep(600);
      await page.evaluate(async ([plotId, jobId, shopName]) => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 5000 } });
        const s = window.__MY_TOWN__.getState();
        s.dismissGrowthCelebration();
        s.openBuildShop(plotId);
        await new Promise((r) => setTimeout(r, 60));
        await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
        window.__MY_TOWN__.getState().dismissGrowthCelebration();
      }, [plotId, job, shopName]);
      await sleep(700);
      for (let i = 0; i < 8; i++) {
        const ce = await page.locator('[data-testid=event-celebration]').count();
        const ge = await page.locator('[data-testid=growth-celebration]').count();
        if (ce) {
          await page.evaluate(() => document.querySelector('[data-testid=event-celebration-ok]')?.click());
          await sleep(260);
        } else if (ge) {
          await page.evaluate(() => document.querySelector('[data-testid=growth-celebration-ok]')?.click());
          await sleep(260);
        } else break;
      }
      await page.evaluate(() => document.querySelector('[data-testid=village-hint-close]')?.click());
      const snap = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
      const b = snap.buildings.find((x) => x.jobId === job);
      await page.evaluate(([x, y]) => window.__MT_VILLAGE__.centerOn(x, y - 60, 99), [b.x, b.y]);
      await sleep(1100);
      await page.waitForFunction(() => window.__MT_VILLAGE__?.getSnapshot?.()?.view?.flying === false, null, { timeout: 8000 }).catch(() => {});
      await page.waitForFunction(() => { const s = window.__MT_VILLAGE__?.getSnapshot?.(); return !!s && !s.bubble; }, null, { timeout: 6000 }).catch(() => {});
      await sleep(200);
      const bpt = await page.evaluate((j) => window.__MT_VILLAGE__.getBuildingClientPoint(j), job);
      const CW = 460;
      const CH = 400;
      const cx = Math.max(0, Math.min(912 - CW, Math.round(bpt.x - CW / 2)));
      const cy = Math.max(0, Math.min(440 - CH, Math.round(bpt.y - CH * 0.55)));
      const file = path.join(OUT, `zoom-${job}-building.png`);
      await page.screenshot({ path: file, clip: { x: cx, y: cy, width: CW, height: CH } });
      console.log('  saved', path.relative(ROOT, file), JSON.stringify({ bpt, clip: { x: cx, y: cy, width: CW, height: CH } }));
    } catch (err) {
      console.error('  solo zoom ERROR', job, String(err).slice(0, 300));
      process.exitCode = 1;
    } finally {
      await ctx.close().catch(() => {});
    }
  }
  await browser.close().catch(() => {});
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let srv = null;
  const summaries = [];
  try {
    if (!(await waitForServer(URL, 3000))) {
      srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
      if (!(await waitForServer(URL))) throw new Error('preview server did not start');
    }
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      summaries.push(await runViewport(cfg));
    }
    if (!ONLY || ONLY.includes('912x440')) await soloZoomShots();
  } catch (err) {
    console.error('FATAL', err);
    process.exitCode = 1;
  } finally {
    if (srv) srv.kill('SIGKILL');
  }
  const vpRows = CONFIGS.map((cfg) => {
    const fromRun = summaries.find((s) => s.viewport === cfg.key);
    if (fromRun) return { viewport: cfg.key, passed: fromRun.passed, total: fromRun.total, consoleErrors: fromRun.consoleErrors.length, pageErrors: fromRun.pageErrors.length };
    try {
      const prev = JSON.parse(fs.readFileSync(path.join(OUT, `summary-${cfg.key}.json`), 'utf8'));
      return { viewport: cfg.key, passed: prev.passed, total: prev.total, consoleErrors: (prev.consoleErrors ?? []).length, pageErrors: (prev.pageErrors ?? []).length };
    } catch {
      return null;
    }
  }).filter(Boolean);
  const total = vpRows.reduce((s, x) => s + x.total, 0);
  const passed = vpRows.reduce((s, x) => s + x.passed, 0);
  const ce = vpRows.reduce((s, x) => s + x.consoleErrors, 0);
  const pe = vpRows.reduce((s, x) => s + x.pageErrors, 0);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ mode: 'local', url: URL, passed, total, consoleErrors: ce, pageErrors: pe, viewports: vpRows }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
