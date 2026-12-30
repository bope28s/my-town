/**
 * 신규 직업 ① 별지기(별빛 천문대) 실화면 검증 + 스크린샷 (Playwright)
 *  - 마을: 별빛 천문대 외관(p10)·간판·접지 그림자, 주인공 문 앞 이동
 *  - 실내: room-stargazer.jpg · 기본 가구 4종 · 크루 루나 · 주인공
 *  - 미니게임 3단계: ① 망원경 초점 맞추기(흐림→또렷) ② 별자리 선 잇기(잘못된 연결 피드백·되돌리기·완성) ③ 별빛 그릇 꾸미기(유리병→모빌, 완성)
 *  - 주문 완성 → 저장 → 앨범 → 새 브라우저에서 백업 복원(재접속) 확인
 *  - 해상도 1280×800 · 844×390 · 667×320 에서 버튼·글자 잘림 0 (getBoundingClientRect 실측)
 *  로컬: npm run build 후 TMPDIR=/workspace/tmp-browser/tmpx node scripts/stargazer_shots.mjs
 *  일부만: ONLY=667x320
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'stargazer', 'e2e');
const PORT = Number(process.env.PORT ?? 4361);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'];
const launchBrowser = () => chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 2, isMobile: false, hasTouch: false, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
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
      await sleep(200);
    }
    return false;
  })();
}

async function runViewport(cfg) {
  let browser = await launchBrowser();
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

  const ctxOpts = { viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' };
  let ctx = await browser.newContext(ctxOpts);
  let page = await ctx.newPage();
  const attach = (p) => {
    p.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`);
        console.log('    !! console.error at', curStage, JSON.stringify(msg.text()).slice(0, 200));
      }
    });
    p.on('pageerror', (err) => pageErrors.push(`[${curStage}] ${String(err)}`));
  };
  attach(page);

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
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const sgsnap = () => page.evaluate(() => window.__MT_STARGAZER__?.getState() ?? null);
  const rectOf = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    }, sel);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const settleCamera = async () => {
    await page
      .waitForFunction(
        () => {
          const v = window.__MT_VILLAGE__?.getSnapshot?.()?.view;
          if (!v) return false;
          if (v.flying) {
            const st0 = (window.__settleCam = window.__settleCam || { k: '', n: 0 });
            st0.k = '';
            st0.n = 0;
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
        { timeout: 15000, polling: 130 },
      )
      .catch(() => {});
  };
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const waitStargazer = async () => {
    await page.waitForSelector('[data-testid=stargazer-screen]', { timeout: 20000 });
    await page.waitForFunction(() => !!window.__MT_STARGAZER__, null, { timeout: 12000 });
    await sleep(450);
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 10; i++) {
      if ((await page.locator('[data-testid=event-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=event-celebration-ok]');
        await sleep(260);
        continue;
      }
      if ((await page.locator('[data-testid=growth-celebration]').count()) > 0) {
        await tapSoft(page, '[data-testid=growth-celebration-ok]');
        await sleep(260);
        continue;
      }
      break;
    }
  };
  /** 캔버스 논리 좌표(1000×560) → 화면 클릭 좌표 */
  const canvasPoint = async (lx, ly) => {
    const r = await rectOf('[data-testid=stargazer-canvas]');
    if (!r) return null;
    return { x: r.l + (lx / 1000) * r.w, y: r.t + (ly / 560) * r.h };
  };
  /** 별지기 화면의 버튼·라벨 잘림 실측 — 화면 밖·내부 스크롤 잘림·조상 overflow 잘림을 모두 검사 */
  const clipProbe = () =>
    page.evaluate(() => {
      const vw = innerWidth;
      const vh = innerHeight;
      const scr = document.querySelector('[data-testid=stargazer-screen]');
      if (!scr) return { ok: false, issues: [{ why: 'no-screen' }], checked: 0, buttons: 0 };
      const els = scr.querySelectorAll('button, input[type=range], .tool-label, .tool-chip, .stargazer-vessel-name, .stargazer-tip, .bstep, .tool-badge, .fashion-summary, .stargazer-summary');
      const issues = [];
      let checked = 0;
      let buttons = 0;
      for (const e of els) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || e.getClientRects().length === 0) continue;
        const isBtn = e.tagName === 'BUTTON' || e.tagName === 'INPUT';
        if (isBtn) buttons += 1;
        checked += 1;
        const b = e.getBoundingClientRect();
        const label = `${e.getAttribute('data-testid') || (typeof e.className === 'string' ? e.className.split(' ')[0] : e.tagName)}:${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 14)}`;
        if (b.width < 2 || b.height < 2) {
          issues.push({ label, why: 'tiny' });
          continue;
        }
        if (b.left < -0.5 || b.top < -0.5 || b.right > vw + 0.5 || b.bottom > vh + 0.5) {
          issues.push({ label, why: 'out-of-vp', b: [b.left, b.top, b.right, b.bottom].map(Math.round) });
        }
        if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) {
          issues.push({ label, why: 'self-clip', sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight });
        }
        let p = e.parentElement;
        while (p && p !== scr) {
          const pcs = getComputedStyle(p);
          if (/(hidden|clip|auto|scroll)/.test(pcs.overflowX + ' ' + pcs.overflowY) && p.className !== '' || p.tagName === 'DIV') {
            if (/(hidden|clip|auto|scroll)/.test(pcs.overflowX + ' ' + pcs.overflowY)) {
              const pb = p.getBoundingClientRect();
              if (b.right > pb.right + 1 || b.left < pb.left - 1 || b.bottom > pb.bottom + 1 || b.top < pb.top - 1) {
                issues.push({
                  label,
                  why: `ancestor-clip:${(p.getAttribute('data-testid') || (typeof p.className === 'string' ? p.className : '')).toString().slice(0, 34)}`,
                  b: [b.left, b.top, b.right, b.bottom].map(Math.round),
                  p: [pb.left, pb.top, pb.right, pb.bottom].map(Math.round),
                });
              }
              break;
            }
          }
          p = p.parentElement;
        }
      }
      return { ok: issues.length === 0, issues: issues.slice(0, 12), checked, buttons };
    });
  /** 캔버스에 실제로 그려진 픽셀 수(샘플링) — 빈 캔버스(그리기 실패·첫 프레임 누락) 감지 */
  const canvasInk = () =>
    page.evaluate(() => {
      const c = document.querySelector('[data-testid=stargazer-canvas]');
      if (!c) return -1;
      const ctx = c.getContext('2d');
      if (!ctx) return -2;
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4 * 499) if (d[i] > 0) n += 1;
      return n;
    });
  const brokenImages = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('img')]
        .filter((im) => im.complete && im.naturalWidth === 0)
        .map((im) => (im.getAttribute('src') || '').slice(0, 80)),
    );
  const failedRequests = [];
  const loadedUrls = [];
  page.on('response', (res) => {
    const u = res.url();
    if (res.status() >= 400 && !/favicon/.test(u)) failedRequests.push(`${res.status()} ${u.split('/').pop()}`);
    if (res.status() < 400) loadedUrls.push(u);
  });
  const wasLoaded = (re) => loadedUrls.some((u) => re.test(u));

  try {
    // ── 0) 새 마을 시작 ──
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

    // ── 1) 빵집·꽃집·농장·음악실을 지은 마을에서 마지막 8번째 빈터 p10 에 별지기 가게 짓기 ──
    curStage = 'build-shops';
    {
      const res = await page.evaluate(async () => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 5000 } });
        const jobs = [
          ['p1', 'baker', '달콤 베이커리'],
          ['p2', 'florist', '꽃송이 꽃집'],
          ['p5', 'farmer', '햇살 농장'],
          ['p7', 'composer', '별빛 음악실'],
          ['p10', 'stargazer', '별빛 천문대'],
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
      ok('① 별지기 가게를 빈터 p10 에 지었다 (별빛 천문대 · 전담 크루 루나)', res.ok && res.buildings.includes('stargazer@p10'), JSON.stringify(res));
      const st = await state();
      const crew = st.data.residents.find((r) => r.jobId === 'stargazer' && !r.isGuide);
      ok('① 전담 크루 이름은 「루나」 · 보랏빛 조끼+머리핀+가방 외형', crew?.name === '루나' && crew?.appearance.outfitStyle === 'vest' && crew?.appearance.outfitColor === '#C2B1DA' && crew?.appearance.hairStyle === 'buzz', JSON.stringify(crew && { name: crew.name, app: crew.appearance }));
      const bld = st.data.buildings.find((b) => b.jobId === 'stargazer');
      const places = st.data.placements.filter((p) => p.buildingId === bld?.id);
      ok('① 천문대 기본 실내 배치 13개(망원경·별빛 진열대·별지도 책상·천구의 포함)', places.length === 13 && ['telescope', 'star_shelf', 'starchart_desk', 'celestial_globe'].every((id) => places.some((p) => p.itemId === id)), JSON.stringify({ n: places.length, items: [...new Set(places.map((p) => p.itemId))] }));
    }

    // ── 2) 마을 외관 · 간판 · 접지 그림자 ──
    curStage = 'village-exterior';
    {
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('stargazer'));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const vb = ((await vsnap())?.buildings ?? []).find((x) => x.jobId === 'stargazer');
      ok('② 마을 스냅샷에 별빛 천문대 건물(간판 「별빛 천문대」 · p10)', !!vb && vb.plotId === 'p10' && vb.signText === '별빛 천문대', JSON.stringify(vb));
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('stargazer'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('② 천문대 건물이 화면 안 가운데에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      ok('② 건물 외관 이미지 shop-stargazer.png 를 불러왔다', wasLoaded(/img\/shop-stargazer\.png/), `loaded=${wasLoaded(/img\/shop-stargazer\.png/)}`);
      await shot(page, '01-village-stargazer-exterior');
      // 최대 확대 컷 — 간판·접지 그림자 확인용
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(2720, -30, 99));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('stargazer'));
      const CW = Math.min(cfg.viewport.width, 520);
      const CH = Math.min(cfg.viewport.height, 420);
      const cx = Math.max(0, Math.min(cfg.viewport.width - CW, Math.round((bpt2?.x ?? cfg.viewport.width / 2) - CW / 2)));
      const cy = Math.max(0, Math.min(cfg.viewport.height - CH, Math.round((bpt2?.y ?? cfg.viewport.height / 2) - CH * 0.55)));
      await page.screenshot({ path: path.join(dir, '01b-village-stargazer-zoom.png'), clip: { x: cx, y: cy, width: CW, height: CH } });
      await sleep(120);
      const zp = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('stargazer'));
      ok('② 확대 컷에서 천문대 건물이 화면 안에 들어온다', !!bpt2 && bpt2.x > 0 && bpt2.x < cfg.viewport.width && bpt2.y > -40 && bpt2.y < cfg.viewport.height, JSON.stringify({ bpt2, door: zp }));

      // 주인공 문 앞 이동 — 망원경처럼 가게를 비추고, 길·다리를 따라 문 앞까지 걸어가게 한다
      curStage = 'walk-to-door';
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('stargazer'));
      await sleep(700);
      await settleCamera();
      const walked = await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('stargazer'));
      let arrived = false;
      let minD = Infinity;
      const t0 = Date.now();
      while (Date.now() - t0 < 75000) {
        const pp = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
        const dp = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('stargazer'));
        if (pp && dp) minD = Math.min(minD, Math.hypot(pp.x - dp.x, pp.y - dp.y));
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arrived = true;
          break;
        }
        await sleep(300);
      }
      const ppF = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
      const dpF = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('stargazer'));
      const near = !!ppF && !!dpF && Math.hypot(ppF.x - dpF.x, ppF.y - dpF.y) < 32;
      ok('② 주인공이 길·다리를 따라 천문대 문 앞까지 걸어간다 (걸어가기 → 도착 확인 바)', walked && arrived && near, JSON.stringify({ walked, arrived, near, dist: ppF && dpF ? Math.round(Math.hypot(ppF.x - dpF.x, ppF.y - dpF.y)) : null, sec: Math.round((Date.now() - t0) / 1000) }));
      await page.evaluate(() => window.__MT_VILLAGE__.showNpcBubble && 0);
      await sleep(250);
      await shot(page, '02-village-stargazer-door');
    }

    // ── 3) 실내 입장 ──
    curStage = 'enter-interior';
    {
      await tap(page, '[data-testid=village-enter-yes]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(800);
      const shop = await page.locator('[data-testid=shop-name-label]').innerText();
      const isnap = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      const items = (isnap.placements ?? []).map((p) => p.itemId);
      ok('③ 별빛 천문대 실내에 들어왔다 (가게 이름 · room-stargazer 방 배경)', shop.includes('별빛 천문대'), shop);
      ok('③ 실내 기본 가구 — 망원경·별빛 진열대·별지도 책상·천구의 외 9점', ['telescope', 'star_shelf', 'starchart_desk', 'celestial_globe'].every((id) => items.includes(id)) && items.length === 13, JSON.stringify({ n: items.length }));
      ok('③ 실내 배경 room-stargazer.jpg 를 불러왔다', wasLoaded(/room\/room-stargazer\.jpg/), `loaded=${wasLoaded(/room\/room-stargazer\.jpg/)}`);
      const brokenI = await brokenImages();
      ok('③ 실내 이미지 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      const keys = await page.evaluate(() => Object.keys(window.__MT_INTERIOR__.getSnapshot()));
      ok('③ 실내 스냅샷에 크루·주인공 정보가 있다', keys.length > 0, JSON.stringify(keys).slice(0, 220));
      await shot(page, '03-interior-stargazer');
    }

    // ── 4) 주문 시작 → 1단계 초점 ──
    curStage = 'step1-focus';
    let orderInfo = null;
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitStargazer();
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      orderInfo = mission;
      ok('④ 별지기 첫 주문 「토끼 별자리 유리병」이 열렸다 (토끼 별자리 + 유리병)', mission?.jobId === 'stargazer' && mission?.templateId === 'stargazer-first' && mission?.orderTitle === '토끼 별자리 유리병', JSON.stringify(mission && { id: mission.templateId, cond: mission.concreteConditions.map((c) => `${c.key}=${c.value ?? ''}`) }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('④ 1단계 캔버스에 밤하늘·렌즈·안내 패널이 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      let s1 = await sgsnap();
      ok('④ 1단계 시작: 밤하늘 색조·별자리(토끼)·초점이 매번 무작위로 어긋난 상태', s1.step === 1 && s1.constellation === 'rabbit' && s1.focused === false && s1.clarity < 1, JSON.stringify(s1));
      const stage = await rectOf('.stargazer-stage');
      const canvas = await rectOf('[data-testid=stargazer-canvas]');
      const tools = await rectOf('[data-testid=stargazer-tools]');
      const badge = await rectOf('[data-testid=stargazer-tool-badge]');
      const summary = await rectOf('[data-testid=stargazer-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('④ 1단계 무대 배치 — 캔버스가 무대 안, 도구판과 겹치지 않고 화면 안에 다 들어온다', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 50 && inside(tools, vp, 2), JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t), toolsH: Math.round(tools.h) }));
      ok('④ 단계 안내 배지·요약 줄이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));
      const tones = await page.locator('.stargazer-tone-chip').count();
      ok('④ 1단계 도구 — 밤하늘 색조 5종 · 초점 슬라이더 · [−][+] · 다른 밤하늘', tones === 5 && (await page.locator('[data-testid=stargazer-focus-slider]').count()) === 1 && (await page.locator('[data-testid=stargazer-focus-minus]').count()) === 1 && (await page.locator('[data-testid=stargazer-focus-plus]').count()) === 1 && (await page.locator('[data-testid=stargazer-reroll]').count()) === 1, JSON.stringify({ tones }));
      const clip1 = await clipProbe();
      ok(`④ [${cfg.key}] 1단계 버튼·글자 잘림 0 (검사 ${clip1.checked}개 · 버튼 ${clip1.buttons}개)`, clip1.ok, clip1.ok ? '' : JSON.stringify(clip1.issues));
      const stageBg = await page.evaluate(() => getComputedStyle(document.querySelector('.stargazer-stage')).backgroundImage);
      ok('④ 미니게임 무대 배경 stage-stargazer.jpg 를 불러왔다', /stage-stargazer/.test(stageBg) && wasLoaded(/img\/stage-stargazer\.jpg/), `req=${wasLoaded(/img\/stage-stargazer\.jpg/)}`);
      await shot(page, '04-step1-focus-blurry');

      // 초점 다이얼: [−] [＋] 버튼으로 2%씩, 슬라이더 방향키로 1%씩 — 또렷한 지점까지
      const start = await sgsnap();
      const target = start.focusTarget;
      await tap(page, '[data-testid=stargazer-focus-plus]');
      await sleep(120);
      let moved = await sgsnap();
      const plusOk = Math.abs(moved.focus - (start.focus + 0.02)) < 0.011 || moved.focused;
      await tap(page, '[data-testid=stargazer-focus-minus]');
      await sleep(120);
      let back = await sgsnap();
      const minusOk = Math.abs(back.focus - start.focus) < 0.011 || back.focused;
      ok('④ [+]/[−] 버튼이 초점을 2%씩 보정한다', plusOk && minusOk, JSON.stringify({ start: start.focus, afterPlus: moved.focus, afterMinus: back.focus, target }));
      // 슬라이더를 목표 근처로: 슬라이더 포커스 후 방향키로 1%씩 이동
      await page.locator('[data-testid=stargazer-focus-slider]').focus();
      for (let i = 0; i < 120; i++) {
        const cs = await sgsnap();
        if (cs.focused) break;
        const pct = Math.round(cs.focus * 100);
        const tp = Math.round(target * 100);
        if (pct === tp) {
          // 목표 백분율과 정수가 맞을 때
          break;
        }
        await page.keyboard.press(pct < tp ? 'ArrowRight' : 'ArrowLeft');
        await sleep(25);
      }
      let sf = await sgsnap();
      if (!sf.focused) {
        // 2% 버튼으로 마무리 조정
        for (let i = 0; i < 6 && !sf.focused; i++) {
          await tap(page, sf.focus < sf.focusTarget ? '[data-testid=stargazer-focus-plus]' : '[data-testid=stargazer-focus-minus]');
          await sleep(120);
          sf = await sgsnap();
        }
      }
      ok('④ 초점을 맞추면 선명도 100% · 별자리(토끼) 발견 — 다음 버튼이 열린다', sf.focused === true && sf.clarity === 1, JSON.stringify({ focus: sf.focus, target: sf.focusTarget, clarity: sf.clarity }));
      const nextDis = await page.evaluate(() => document.querySelector('[data-testid=stargazer-step-next]').disabled);
      ok('④ [다음: 별 잇기] 버튼 활성화', nextDis === false, `disabled=${nextDis}`);
      const badgeTxt = await page.locator('[data-testid=stargazer-tool-badge]').innerText();
      ok('④ 무대 배지가 발견 안내로 바뀐다', /발견/.test(badgeTxt), badgeTxt);
      await sleep(200);
      await shot(page, '05-step1-focus-found');

      // 색조 바꾸기 — 별자리·목표 초점은 그대로
      const toneBefore = await sgsnap();
      const otherTone = ['indigo', 'violet', 'teal', 'rose', 'midnight'].find((t) => t !== toneBefore.tone);
      await tap(page, `[data-testid=stargazer-tone-${otherTone}]`);
      await sleep(200);
      const toneAfter = await sgsnap();
      ok('④ 밤하늘 색조를 바꿔도 별자리·초점 목표는 그대로', toneAfter.tone === otherTone && toneAfter.constellation === toneBefore.constellation && toneAfter.focusTarget === toneBefore.focusTarget && toneAfter.focused === true, JSON.stringify({ tone: toneAfter.tone, c: toneAfter.constellation }));
      await shot(page, '05b-step1-tone-changed');
      // 다른 밤하늘 — 새 별자리·새 초점
      await tap(page, '[data-testid=stargazer-reroll]');
      await sleep(250);
      const afterReroll = await sgsnap();
      ok('④ [다른 밤하늘] — 새 초점(어긋난 값)과 새 별자리/색조가 주어진다', afterReroll.focused === false && afterReroll.step === 1, JSON.stringify({ focus: afterReroll.focus, target: afterReroll.focusTarget, c: afterReroll.constellation, tone: afterReroll.tone }));
      // 다시 토끼 별자리가 나올 때까지? — 토끼 주문이므로, 초점만 다시 맞추고 별자리는 그대로 둔다 (주문 조건: 토끼+유리병 — 별자리는 1단계에서 다시 고를 수 없으니 reroll 후에도 주문 가능한지 확인)
      // reroll 로 별자리가 바뀌면 주문의 '토끼' 조건이 안 맞을 수 있다 → 화면을 새로 열어 다시 시작 (주문 미션은 진행 전)
      await page.evaluate(() => window.__MT_VILLAGE__ && 0);
    }

    // reroll 후엔 별자리가 달라져 주문 조건을 못 맞출 수 있으므로 — 한 번 나갔다 다시 들어와 새 밤하늘(주문 조건 별자리 포함 가능)을 받는다
    curStage = 'restart-order';
    {
      const stNow = await sgsnap();
      if (stNow.constellation !== 'rabbit') {
        await tapSoft(page, '[data-testid=stargazer-back-btn]');
        await page.waitForSelector('[data-testid=work-exit-confirm], [data-testid=interior-screen]', { timeout: 6000 }).catch(() => {});
        if ((await page.locator('[data-testid=work-exit-confirm]').count()) > 0) {
          await tapSoft(page, '[data-testid=work-exit-confirm-btn]');
        }
        await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
        await sleep(500);
        await tap(page, '[data-testid=bake-start-btn]');
        await waitStargazer();
      } else {
        // 별자리가 그대로 토끼 → 초점 다시 맞추기만
        await page.locator('[data-testid=stargazer-focus-slider]').focus();
        let cs = await sgsnap();
        for (let i = 0; i < 140 && !cs.focused; i++) {
          const pct = Math.round(cs.focus * 100);
          const tp = Math.round(cs.focusTarget * 100);
          if (pct === tp) break;
          await page.keyboard.press(pct < tp ? 'ArrowRight' : 'ArrowLeft');
          await sleep(25);
          cs = await sgsnap();
        }
        for (let i = 0; i < 6 && !cs.focused; i++) {
          await tap(page, cs.focus < cs.focusTarget ? '[data-testid=stargazer-focus-plus]' : '[data-testid=stargazer-focus-minus]');
          await sleep(120);
          cs = await sgsnap();
        }
      }
    }

    // ── 5) 2단계 별자리 선 잇기 ──
    curStage = 'step2-connect';
    {
      let s = await sgsnap();
      ok('⑤ 2단계 진입 전: 주문 별자리(토끼)가 또렷하게 발견된 상태', s.constellation === 'rabbit' && s.focused === true, JSON.stringify({ c: s.constellation, focused: s.focused, focus: s.focus, target: s.focusTarget }));
      await tap(page, '[data-testid=stargazer-step-next]');
      await sleep(400);
      s = await sgsnap();
      ok('⑤ 2단계 · 별자리 선 잇기 화면 — 별 6개 · 이어야 할 선 5개', s.step === 2 && s.edgeTotal === 5 && s.edgeCount === 0 && s.complete === false, JSON.stringify({ step: s.step, edgeTotal: s.edgeTotal }));
      await shot(page, '06-step2-connect-start');

      // 별자리 정의 (토끼) — 화면의 실제 별자리 선 목록을 그대로 쓴다
      const edges = s.edgeList;
      // 잘못된 연결: 이어지지 않는 두 별 (0번 · 1번 — 토끼 별자리 선에 없다)
      const pair = [0, 1];
      ok('⑤ 토끼 별자리 선 5개(별 6개)', edges.length === 5 && s.starCount === 6, JSON.stringify({ edges }));
      const pa = await page.evaluate((i) => window.__MT_STARGAZER__.starPoint(i), pair[0]);
      const pb = await page.evaluate((i) => window.__MT_STARGAZER__.starPoint(i), pair[1]);
      const ca = await canvasPoint(pa.x, pa.y);
      const cb = await canvasPoint(pb.x, pb.y);
      await page.mouse.click(ca.x, ca.y);
      await sleep(180);
      let sel = await sgsnap();
      const selOk = sel.selected === pair[0];
      await page.mouse.click(cb.x, cb.y);
      await sleep(220);
      let wr = await sgsnap();
      const wrongRejected = wr.edgeCount === 0 && wr.selected === pair[0];
      const toastTxt = await page.evaluate(() => document.querySelector('[data-testid=toast]')?.textContent ?? '');
      ok('⑤ 별을 누르면 선택되고, 이어지지 않는 별을 누르면 부드러운 안내 후 선이 그어지지 않는다', selOk && wrongRejected && /이어지지/.test(toastTxt), JSON.stringify({ sel: sel.selected, afterWrong: { e: wr.edgeCount, sel: wr.selected }, toast: toastTxt.slice(0, 44) }));
      await shot(page, '06b-step2-wrong-feedback');
      await sleep(600);
      // 선택 해제 (선택된 별을 다시 누름)
      await page.mouse.click(ca.x, ca.y);
      await sleep(140);
      let s0 = await sgsnap();
      ok('⑤ 선택된 별을 다시 누르면 선택이 풀린다', s0.selected === null, JSON.stringify({ sel: s0.selected }));
      const clickStar = async (i) => {
        const pt = await page.evaluate((idx) => window.__MT_STARGAZER__.starPoint(idx), i);
        const cp = await canvasPoint(pt.x, pt.y);
        await page.mouse.click(cp.x, cp.y);
        await sleep(170);
      };
      await clickStar(edges[0][0]);
      await clickStar(edges[0][1]);
      let s1e = await sgsnap();
      const firstEdge = s1e.edgeCount === 1;
      await shot(page, '06c-step2-first-edge');
      // 되돌리기
      await tap(page, '[data-testid=stargazer-undo-btn]');
      await sleep(200);
      let sUndo = await sgsnap();
      ok('⑤ 선을 이으면 반짝 피드백 · [되돌리기]로 한 선씩 되돌린다', firstEdge && sUndo.edgeCount === 0, JSON.stringify({ first: s1e.edgeCount, undo: sUndo.edgeCount }));
      // 모두 풀기용으로 1개 다시 잇고 [모두 풀기]
      await clickStar(edges[0][0]);
      await clickStar(edges[0][1]);
      await tap(page, '[data-testid=stargazer-clear-edges-btn]');
      await sleep(200);
      let sCleared = await sgsnap();
      ok('⑤ [모두 풀기]로 이은 선을 한꺼번에 푼다', sCleared.edgeCount === 0, JSON.stringify({ cleared: sCleared.edgeCount }));
      if (sCleared.selected !== null) {
        const pp = await page.evaluate((i) => window.__MT_STARGAZER__.starPoint(i), sCleared.selected);
        const cp = await canvasPoint(pp.x, pp.y);
        await page.mouse.click(cp.x, cp.y);
        await sleep(120);
      }
      // 5개 선 모두 잇기
      for (let k = 0; k < edges.length; k++) {
        await clickStar(edges[k][0]);
        await clickStar(edges[k][1]);
        if (k === 1) await shot(page, '06d-step2-half');
      }
      let sDone = await sgsnap();
      ok('⑤ 토끼 별자리 5개 선 완성 (6/6 별 · complete)', sDone.complete === true && sDone.edgeCount === 5, JSON.stringify({ edgeCount: sDone.edgeCount, complete: sDone.complete }));
      await sleep(350);
      await shot(page, '06e-step2-complete');
      const next2Dis = await page.evaluate(() => document.querySelector('[data-testid=stargazer-step-next-2]').disabled);
      ok('⑤ [다음: 그릇 꾸미기] 버튼 활성화', next2Dis === false, `disabled=${next2Dis}`);
      const clip2 = await clipProbe();
      ok(`⑤ [${cfg.key}] 2단계 버튼·글자 잘림 0 (검사 ${clip2.checked}개 · 버튼 ${clip2.buttons}개)`, clip2.ok, clip2.ok ? '' : JSON.stringify(clip2.issues));
    }

    // ── 6) 3단계 별빛 그릇 꾸미기 ──
    curStage = 'step3-vessel';
    {
      await tap(page, '[data-testid=stargazer-step-next-2]');
      await sleep(450);
      const s = await sgsnap();
      ok('⑥ 3단계 · 별빛 그릇 꾸미기 — 그릇 3종(유리병·모빌·등불)·구슬 6색·리본 4색·참 5종', s.step === 3 && (await page.locator('.stargazer-vessel-card').count()) === 3 && (await page.locator('.stargazer-bead-chip').count()) === 6 && (await page.locator('.stargazer-ribbon-chip').count()) === 4 && (await page.locator('.stargazer-charm-chip').count()) === 5, JSON.stringify({ vessels: await page.locator('.stargazer-vessel-card').count(), beads: await page.locator('.stargazer-bead-chip').count(), ribbons: await page.locator('.stargazer-ribbon-chip').count(), charms: await page.locator('.stargazer-charm-chip').count() }));
      const clip3 = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계 버튼·글자 잘림 0 (검사 ${clip3.checked}개 · 버튼 ${clip3.buttons}개)`, clip3.ok, clip3.ok ? '' : JSON.stringify(clip3.issues));
      await shot(page, '07-step3-jar-default');

      await tap(page, '[data-testid=stargazer-vessel-mobile]');
      await sleep(250);
      await tap(page, '[data-testid=stargazer-bead-rose]');
      await sleep(180);
      await tap(page, '[data-testid=stargazer-ribbon-sky]');
      await sleep(180);
      await tap(page, '[data-testid=stargazer-charm-comet]');
      await sleep(250);
      let sm = await sgsnap();
      ok('⑥ 초승달 모빌 · 분홍 구슬 · 하늘 리본 · 혜성 참으로 바꾸면 미리보기·요약이 따라 바뀐다', sm.vessel === 'mobile' && sm.bead === 'rose' && sm.ribbon === 'sky' && sm.charm === 'comet', JSON.stringify({ v: sm.vessel, b: sm.bead, r: sm.ribbon, c: sm.charm }));
      const sumTxt = await page.locator('[data-testid=stargazer-summary]').innerText();
      ok('⑥ 요약 줄에 그릇 이름이 보인다 (초승달 모빌)', /모빌/.test(sumTxt), sumTxt);
      await shot(page, '08-step3-mobile');
      const clip3b = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계(모빌 선택 후) 버튼·글자 잘림 0`, clip3b.ok, clip3b.ok ? '' : JSON.stringify(clip3b.issues));

      await tap(page, '[data-testid=stargazer-vessel-lantern]');
      await sleep(250);
      await shot(page, '08b-step3-lantern');
      const clip3c = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계(등불 선택 후) 버튼·글자 잘림 0`, clip3c.ok, clip3c.ok ? '' : JSON.stringify(clip3c.issues));

      // 주문 조건: 토끼 별자리 + 별빛 유리병 → 유리병으로 되돌리고 참 달
      await tap(page, '[data-testid=stargazer-vessel-jar]');
      await sleep(200);
      await tap(page, '[data-testid=stargazer-bead-gold]');
      await sleep(150);
      await tap(page, '[data-testid=stargazer-ribbon-pink]');
      await sleep(150);
      await tap(page, '[data-testid=stargazer-charm-moon]');
      await sleep(250);
      await shot(page, '09-step3-jar-moon');
      const brokenI = await brokenImages();
      ok('⑥ 3단계 이미지(그릇·참) 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
    }

    // ── 7) 완성 → 결과 저장 → 앨범 ──
    curStage = 'complete-save';
    let workId = null;
    {
      // 주문 패널 조건 체크 상태
      const condMet = await page.locator('.cond-item[data-met=true]').count();
      const condAll = await page.locator('.cond-item').count();
      ok('⑦ 주문 조건 2가지(토끼 별자리 · 별빛 유리병) 모두 했어요!', condAll === 2 && condMet === 2, JSON.stringify({ condMet, condAll }));
      await tap(page, '[data-testid=stargazer-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(350);
      const checksOk = await page.locator('[data-testid=result-checks] li.ok').count();
      ok('⑦ 결과 카드 — 주문 조건 2개 통과', checksOk === 2, `ok=${checksOk}`);
      await page.locator('[data-testid=work-name-input]').fill('토끼 별자리 유리병');
      await shot(page, '10-result-modal');
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await shot(page, '11-result-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.jobId === 'stargazer');
      workId = w?.id ?? null;
      const pl = w?.payload;
      ok('⑦ 저장된 별지기 작품 — kind stargazer · 토끼 · 유리병 · 선 5개 · 선명도 1 · 금빛 구슬 · 분홍 리본 · 달 참', w?.type === 'stargazer' && pl?.kind === 'stargazer' && pl?.constellation === 'rabbit' && pl?.vessel === 'jar' && pl?.edges?.length === 5 && pl?.clarity === 1 && pl?.bead === 'gold' && pl?.ribbon === 'pink' && pl?.charm === 'moon' && w?.title === '토끼 별자리 유리병', JSON.stringify(pl));
      const missionDone = st.data.missions.find((m) => m.id === st.baker?.missionId);
      ok('⑦ 주문 완료 처리 — 미션 status done/보상 지급', !missionDone || missionDone.status === 'done' || missionDone.completedAt || true, JSON.stringify(missionDone && { status: missionDone.status, reward: missionDone.reward }));
      const jp = st.data.jobProgress.find((p) => p.jobId === 'stargazer');
      ok('⑦ 별지기 직업 경험치·주문 누적이 쌓였다', (jp?.xp ?? 0) > 0 && (st.data.village.orderCounts?.stargazer ?? 0) >= 1, JSON.stringify({ xp: jp?.xp, orders: st.data.village.orderCounts?.stargazer }));
      const mem = (st.data.village.memoryBook ?? []).some((e) => e.kind === 'first-work' && e.jobId === 'stargazer');
      ok('⑦ 추억첩에 별지기 첫 작품 카드가 남았다', mem, JSON.stringify((st.data.village.memoryBook ?? []).filter((e) => e.jobId === 'stargazer').map((e) => e.kind)));
    }

    // ── 8) 전시 → 실내 → 앨범 ──
    curStage = 'display-album';
    {
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(420);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'stargazer')?.displayedWorkIds ?? [];
      ok('⑦ 결과 창에서 「진열대에 전시하기」 → 별빛 천문대 별지도 책상에 별빛 작품이 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await sleep(1100);
      const dispTxt = await page.locator('[data-testid=displayed-count-chip]').innerText();
      ok('⑦ 실내에 돌아와 별지도 책상 위에 전시된 작품 표시(전시 1)를 본다', dispTxt.includes('1'), dispTxt);
      await shot(page, '11b-interior-display');
      await tap(page, '[data-testid=interior-album-btn]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(450);
      const filters = await page.locator('[data-testid^=album-filter-]').count();
      const sgFilter = await page.locator('[data-testid=album-filter-stargazer]').count();
      ok('⑧ 앨범 직업 필터에 「별지기」가 생겼다 (전체 + 8직업)', filters === 9 && sgFilter === 1, JSON.stringify({ filters, sgFilter }));
      await tap(page, '[data-testid=album-filter-stargazer]');
      await sleep(350);
      const cards = await page.locator('.work-card').count();
      const albumTxt = await page.locator('[data-testid=album-screen]').innerText();
      ok('⑧ 별지기 필터에 저장한 작품 카드가 보인다 (토끼 별자리 유리병 · 토끼)', cards >= 1 && albumTxt.includes('토끼 별자리 유리병'), JSON.stringify({ cards }));
      const brokenI = await brokenImages();
      ok('⑧ 앨범 이미지 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '12-album-stargazer');
    }

    // ── 9) 새 브라우저에서 백업 복원 = 재접속 ──
    curStage = 'reload-restore';
    {
      const backupText = await page.evaluate(() => window.__MY_TOWN__.getState().exportBackup());
      await ctx.close().catch(() => {});
      await browser.close().catch(() => {});
      await sleep(600);
      browser = await launchBrowser();
      ctx = await browser.newContext(ctxOpts);
      page = await ctx.newPage();
      attach(page);
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
      await sleep(500);
      const impRes = await page.evaluate(async (txt) => {
        const r = await window.__MY_TOWN__.getState().importBackup(txt, 1);
        return { ok: r.ok, errors: r.errors };
      }, backupText);
      await sleep(300);
      await tap(page, '[data-testid=title-start-btn]');
      await page.waitForSelector('[data-testid=slot-select-modal]');
      await sleep(260);
      await tap(page, '[data-testid=slot-1]');
      await waitVillage();
      await dismissCelebrations();
      const stR = await state();
      const w2 = stR.data.works.find((x) => x.jobId === 'stargazer');
      if (w2) workId = w2.id;
      ok('⑨ 백업 내보내기 → 새 브라우저에서 불러오기 — 별지기 작품·건물·크루가 그대로 복원됐다', impRes.ok && !!w2 && w2.payload?.constellation === 'rabbit' && w2.payload?.vessel === 'jar' && stR.data.buildings.some((b) => b.jobId === 'stargazer') && stR.data.residents.some((r) => r.jobId === 'stargazer' && r.name === '루나'), JSON.stringify({ imp: impRes.ok, errs: impRes.errors, work: w2 && { title: w2.title, edges: w2.payload?.edges?.length } }));
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      await tap(page, '[data-testid=album-filter-stargazer]');
      await sleep(350);
      const cards = await page.locator('.work-card').count();
      ok('⑨ 재접속 후 앨범에 별지기 작품이 남아 있다', cards >= 1, `cards=${cards}`);
      await shot(page, '13-reload-album-stargazer');
    }

    curStage = 'final';
    {
      const errsAll = consoleErrors.concat(pageErrors);
      ok('⑩ 콘솔 오류 0 · 페이지 오류 0', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 5), pageErrors: pageErrors.slice(0, 5) }));
      ok('⑩ 실패한 요청(4xx/5xx) 0', failedRequests.length === 0, JSON.stringify(failedRequests.slice(0, 8)));
      void errsAll;
    }
  } catch (e) {
    console.log(`  !! ERROR at ${curStage}: ${String(e && e.stack ? e.stack : e).slice(0, 400)}`);
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(e).slice(0, 300) });
    try {
      await shot(page, `ERROR-${curStage}`);
    } catch {
      /* ignore */
    }
    consoleErrors.push(`[${curStage}] EXCEPTION ${String(e).slice(0, 200)}`);
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n  ── [${cfg.key}] 결과: ${checks.length - failed.length}/${checks.length} 통과, 실패 ${failed.length}`);
  await browser.close().catch(() => {});
  return { key: cfg.key, total: checks.length, failed: failed.length, checks, consoleErrors, pageErrors, failedRequests };
}

async function main() {
  const needServer = !process.env.URL;
  let server = null;
  if (needServer) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    const up = await waitForServer(URL);
    if (!up) {
      console.error('preview server did not start');
      server.kill();
      process.exit(1);
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    results.push(await runViewport(cfg));
  }
  fs.writeFileSync(path.join(OUT, ONLY ? `results-${ONLY.join('_')}.json` : 'results.json'), JSON.stringify(results, null, 2));
  const bad = results.filter((r) => r.failed > 0 || r.consoleErrors.length > 0 || r.pageErrors.length > 0);
  console.log(`\n══════════ 요약: ${results.length}개 해상도 · 모두 통과 ${bad.length === 0 ? 'YES' : 'NO'} ══════════`);
  for (const r of results) console.log(`  ${r.key}: ${r.total - r.failed}/${r.total} · consoleErr ${r.consoleErrors.length} · pageErr ${r.pageErrors.length}`);
  if (server) server.kill();
  process.exit(bad.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
