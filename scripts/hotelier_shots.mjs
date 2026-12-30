/**
 * 신규 직업 ③ 호텔리어(구름 호텔) 실화면 검증 + 스크린샷 (Playwright)
 *  - 마을: 구름 호텔 외관(p8)·간판·접지 그림자, 주인공 문 앞 이동
 *  - 실내: room-hotelier.jpg · 기본 가구 4종(리셉션 데스크·수화물 카트·로비 소파·객실 열쇠 진열대) · 크루 하늬 · 주인공
 *  - 미니게임 3단계: ① 객실 테마·침구·조명 → ② 진열 자리 6곳에 기본 소품(앨범 작품 없을 때 안내) → ③ 웰컴 카드·실링·기프트
 *  - 주문 완성 → 저장 → 전시 → 앨범 → 새 브라우저에서 백업 복원(재접속) 확인
 *  - 해상도 1280×800 · 844×390 · 667×320 에서 버튼·글자 잘림 0 (getBoundingClientRect 실측)
 *  로컬: npm run build 후 TMPDIR=/workspace/tmp-browser/tmpx node scripts/hotelier_shots.mjs
 *  일부만: ONLY=667x320
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'hotelier', 'e2e');
const PORT = Number(process.env.PORT ?? 4362);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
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
  const hsnap = () => page.evaluate(() => window.__MT_HOTELIER__?.getState() ?? null);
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
  const waitHotelier = async () => {
    await page.waitForSelector('[data-testid=hotelier-screen]', { timeout: 20000 });
    await page.waitForFunction(() => !!window.__MT_HOTELIER__, null, { timeout: 12000 });
    await sleep(500);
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
    const r = await rectOf('[data-testid=hotelier-canvas]');
    if (!r) return null;
    return { x: r.l + (lx / 1000) * r.w, y: r.t + (ly / 560) * r.h };
  };
  /** 호텔리어 화면의 버튼·라벨 잘림 실측 — 화면 밖·내부 스크롤 잘림·조상 overflow 잘림을 모두 검사 */
  const clipProbe = () =>
    page.evaluate(() => {
      const vw = innerWidth;
      const vh = innerHeight;
      const scr = document.querySelector('[data-testid=hotelier-screen]');
      if (!scr) return { ok: false, issues: [{ why: 'no-screen' }], checked: 0, buttons: 0 };
      const els = scr.querySelectorAll(
        'button, input[type=range], .tool-label, .tool-chip, .hotelier-pick-card, .hotelier-pick-name, .hotelier-pick-thumb, .hotelier-swatch, .hotelier-light-dot, .hotelier-prop-thumb, .bstep, .hotelier-tool-badge, .hotelier-summary',
      );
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
          p = p.parentElement;
        }
      }
      return { ok: issues.length === 0, issues: issues.slice(0, 12), checked, buttons };
    });
  /** 캔버스에 실제로 그려진 픽셀 수(샘플링) — 빈 캔버스(그리기 실패·첫 프레임 누락) 감지 */
  const canvasInk = () =>
    page.evaluate(() => {
      const c = document.querySelector('[data-testid=hotelier-canvas]');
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
    await page.locator('[data-testid=village-name-input]').fill('구름 마을');
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(260);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tapSoft(page, '[data-testid=enter-village-btn]');
    await waitVillage();

    // ── 1) 다섯 가게를 지은 마을에서 마지막 10번째 빈터 p8 에 호텔리어 가게 짓기 ──
    curStage = 'build-shops';
    {
      const res = await page.evaluate(async () => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 5000 } });
        const jobs = [
          ['p1', 'baker', '달콤 베이커리'],
          ['p2', 'florist', '꽃송이 꽃집'],
          ['p5', 'farmer', '햇살 농장'],
          ['p10', 'stargazer', '별빛 천문대'],
          ['p9', 'teacher', '무지개 학교'],
          ['p8', 'hotelier', '구름 호텔'],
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
      ok('① 호텔리어 가게를 마지막 빈터 p8 에 지었다 (구름 호텔 · 전담 크루 하늬)', res.ok && res.buildings.includes('hotelier@p8'), JSON.stringify(res));
      const st = await state();
      const crew = st.data.residents.find((r) => r.jobId === 'hotelier' && !r.isGuide);
      ok('① 전담 크루 이름은 「하늬」 · 하늘빛 앞치마+리본 브로치+가방 외형', crew?.name === '하늬' && crew?.appearance.outfitStyle === 'baker_apron' && crew?.appearance.outfitColor === '#9DBBD1' && crew?.appearance.accessory === 'ribbon_brooch', JSON.stringify(crew && { name: crew.name, app: crew.appearance }));
      const bld = st.data.buildings.find((b) => b.jobId === 'hotelier');
      const places = st.data.placements.filter((p) => p.buildingId === bld?.id);
      ok('① 구름 호텔 기본 실내 배치 13개(리셉션 데스크·수화물 카트·로비 소파·객실 열쇠 진열대 포함)', places.length === 13 && ['reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack'].every((id) => places.some((p) => p.itemId === id)), JSON.stringify({ n: places.length, items: [...new Set(places.map((p) => p.itemId))] }));
    }

    // ── 2) 마을 외관 · 간판 · 접지 그림자 ──
    curStage = 'village-exterior';
    {
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('hotelier'));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const vb = ((await vsnap())?.buildings ?? []).find((x) => x.jobId === 'hotelier');
      ok('② 마을 스냅샷에 구름 호텔 건물(간판 「구름 호텔」 · p8)', !!vb && vb.plotId === 'p8' && vb.signText === '구름 호텔', JSON.stringify(vb));
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('hotelier'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('② 구름 호텔 건물이 화면 안 가운데에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      ok('② 건물 외관 이미지 shop-hotelier.png 를 불러왔다', wasLoaded(/img\/shop-hotelier\.png/), `loaded=${wasLoaded(/img\/shop-hotelier\.png/)}`);
      await shot(page, '01-village-hotelier-exterior');
      // 최대 확대 컷 — 간판·접지 그림자 확인용
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(2720, 1230, 99));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('hotelier'));
      const CW = Math.min(cfg.viewport.width, 520);
      const CH = Math.min(cfg.viewport.height, 420);
      const cx = Math.max(0, Math.min(cfg.viewport.width - CW, Math.round((bpt2?.x ?? cfg.viewport.width / 2) - CW / 2)));
      const cy = Math.max(0, Math.min(cfg.viewport.height - CH, Math.round((bpt2?.y ?? cfg.viewport.height / 2) - CH * 0.55)));
      // 전체 화면을 찍은 뒤 PIL 로 잘라 낸다 — Playwright clip 캡처는 headless WebGL(스위프트셰이더) 표면을 다시 잡아
      // 그 뒤 마을 건물 텍스처가 검게 나오는 일이 있어 clip 대신 사후 크롭을 쓴다
      const zoomRaw = path.join(dir, '_zoom-raw.png');
      await page.screenshot({ path: zoomRaw });
      try {
        execFileSync('python3', ['-c', 'from PIL import Image; import sys\nim = Image.open(sys.argv[1]); k = int(sys.argv[3]); x, y, w, h = map(int, sys.argv[4:8]); im.crop((x * k, y * k, (x + w) * k, (y + h) * k)).save(sys.argv[2])', zoomRaw, path.join(dir, '01b-village-hotelier-zoom.png'), String(cfg.dpr), String(cx), String(cy), String(CW), String(CH)]);
        fs.rmSync(zoomRaw, { force: true });
      } catch (err) {
        console.log('    (zoom crop failed, keeping raw)', String(err).slice(0, 120));
      }
      await sleep(120);
      const zp = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('hotelier'));
      ok('② 확대 컷에서 구름 호텔 건물이 화면 안에 들어온다', !!bpt2 && bpt2.x > 0 && bpt2.x < cfg.viewport.width && bpt2.y > -40 && bpt2.y < cfg.viewport.height, JSON.stringify({ bpt2, door: zp }));

      // 주인공 문 앞 이동 — 지도 남쪽 끝 호텔 정문 앞(문 바로 아래 땅)까지 걸어간다
      curStage = 'walk-to-door';
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('hotelier'));
      await sleep(700);
      await settleCamera();
      const walked = await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('hotelier'));
      let arrived = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 75000) {
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arrived = true;
          break;
        }
        await sleep(300);
      }
      const vs = await vsnap();
      const pl = vs?.guides?.player;
      const near = !!pl && Math.hypot(pl.x - 2720, pl.y - 1576) < 16;
      ok('② 주인공이 마을 길을 따라 구름 호텔 문 앞까지 걸어간다 (걸어가기 → 도착 확인 바)', walked && arrived && near, JSON.stringify({ walked, arrived, near, player: pl && { x: Math.round(pl.x), y: Math.round(pl.y) }, sec: Math.round((Date.now() - t0) / 1000) }));
      await sleep(700);
      await shot(page, '02-village-hotelier-door');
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
      ok('③ 구름 호텔 실내에 들어왔다 (가게 이름 · room-hotelier 방 배경)', shop.includes('구름 호텔'), shop);
      ok('③ 실내 기본 가구 — 리셉션 데스크·수화물 카트·로비 소파·객실 열쇠 진열대 외 9점', ['reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack'].every((id) => items.includes(id)) && items.length === 13, JSON.stringify({ n: items.length }));
      ok('③ 실내 배경 room-hotelier.jpg 를 불러왔다', wasLoaded(/room\/room-hotelier\.jpg/), `loaded=${wasLoaded(/room\/room-hotelier\.jpg/)}`);
      const brokenI = await brokenImages();
      ok('③ 실내 이미지 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '03-interior-hotelier');
      // 크루·주인공 가림 없음 — 크루 몸 영역(bodyClient) 픽셀에 하늘빛 앞치마(#9DBBD1)·살구빛 피부(#FBE3CE)가 보인다
      {
        const crewPos = isnap.crew?.bodyClient;
        let counts = null;
        if (crewPos) {
          try {
            const script =
              'from PIL import Image\nimport sys, json\nim = Image.open(sys.argv[1]).convert("RGB")\nk = int(sys.argv[2]); x, y, w, h = [int(float(v) * k) for v in sys.argv[3:7]]\npx = list(im.crop((x, y, x + w, y + h)).getdata())\ndef near(c, t, tol): return abs(c[0]-t[0]) <= tol and abs(c[1]-t[1]) <= tol and abs(c[2]-t[2]) <= tol\napron = sum(1 for c in px if near(c, (0x9D, 0xBB, 0xD1), 28))\nskin = sum(1 for c in px if near(c, (0xFB, 0xE3, 0xCE), 16))\nprint(json.dumps({"apron": apron, "skin": skin, "n": len(px)}))';
            const out = execFileSync('python3', ['-c', script, path.join(dir, '03-interior-hotelier.png'), String(cfg.dpr), String(crewPos.left), String(crewPos.top), String(crewPos.width), String(crewPos.height)], { encoding: 'utf8' });
            counts = JSON.parse(out.trim());
          } catch (err) {
            console.log('    (crew pixel probe failed)', String(err).slice(0, 120));
          }
        }
        ok('③ 담당 크루 「하늬」와 주인공이 실내에 가구에 가리지 않고 서 있다 (크루 자리 픽셀에 하늘빛 앞치마·피부 확인)', !!isnap.crew && isnap.crew.name === '하늬' && !!isnap.player && !!counts && counts.apron > 20 && counts.skin > 20, JSON.stringify({ crew: isnap.crew?.name, col: isnap.crew?.col, row: isnap.crew?.row, player: isnap.player && { col: isnap.player.col, row: isnap.player.row }, counts }));
      }
    }

    // ── 4) 주문 시작 → 1단계 객실 테마·침구·조명 ──
    curStage = 'step1-room';
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitHotelier();
      await sleep(350);
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      ok('④ 호텔리어 첫 주문 「포근 햇살 객실에 첫 손님 맞기」가 열렸다 (테마 해+아침 햇살 조명)', mission?.jobId === 'hotelier' && mission?.templateId === 'hotelier-first' && mission?.orderTitle === '포근 햇살 객실에 첫 손님 맞기', JSON.stringify(mission && { id: mission.templateId, cond: mission.concreteConditions.map((c) => `${c.key}=${c.value ?? ''}`) }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('④ 1단계 캔버스에 객실 미리보기(테마 방·침구·조명)가 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const s1 = await hsnap();
      ok('④ 1단계 시작: 주문 조건대로 테마 「sunny」 · 조명 「morning」이 맞춰져 있고, 침구·테마 값이 유효하다', s1.step === 1 && s1.theme === 'sunny' && s1.light === 'morning' && ['cream', 'rose', 'mint', 'lavender'].includes(s1.bedding), JSON.stringify({ theme: s1.theme, bedding: s1.bedding, light: s1.light, themeName: s1.themeName }));
      const stage = await rectOf('.hotelier-stage');
      const canvas = await rectOf('[data-testid=hotelier-canvas]');
      const tools = await rectOf('[data-testid=hotelier-tools]');
      const badge = await rectOf('[data-testid=hotelier-tool-badge]');
      const summary = await rectOf('[data-testid=hotelier-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('④ 1단계 무대 배치 — 캔버스가 무대 안, 도구판과 겹치지 않고 화면 안에 다 들어온다', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 50 && inside(tools, vp, 2), JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t), toolsH: Math.round(tools.h) }));
      ok('④ 단계 안내 배지·요약 줄이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));
      const themes = await page.locator('.hotelier-theme-card').count();
      const beddings = await page.locator('.hotelier-bedding-chip').count();
      const lights = await page.locator('.hotelier-light-chip').count();
      ok('④ 1단계 도구 — 객실 테마 4종 · 침구 색 4종 · 조명 분위기 3종 · 다른 객실 버튼', themes === 4 && beddings === 4 && lights === 3 && (await page.locator('[data-testid=hotelier-reroll]').count()) === 1, JSON.stringify({ themes, beddings, lights }));
      const clip1 = await clipProbe();
      ok(`④ [${cfg.key}] 1단계 버튼·글자 잘림 0 (검사 ${clip1.checked}개 · 버튼 ${clip1.buttons}개)`, clip1.ok, clip1.ok ? '' : JSON.stringify(clip1.issues));
      const stageBg = await page.evaluate(() => getComputedStyle(document.querySelector('.hotelier-stage')).backgroundImage);
      ok('④ 미니게임 무대 배경 stage-hotelier.jpg 를 불러왔다', /stage-hotelier/.test(stageBg) && wasLoaded(/img\/stage-hotelier\.jpg/), `req=${wasLoaded(/img\/stage-hotelier\.jpg/)}`);
      ok('④ 객실 테마 그림 4종(theme-sunny/cloud/forest/sunset)을 불러왔다', wasLoaded(/hotelier\/theme-sunny\.png/) && (await brokenImages()).length === 0, JSON.stringify(await brokenImages()));
      await shot(page, '04-step1-room');

      // 테마·침구·조명 바꾸기
      await tap(page, '[data-testid=hotelier-theme-cloud]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-bedding-rose]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-light-starlamp]');
      await sleep(320);
      const s2 = await hsnap();
      ok('④ 테마(별빛 구름 룸)·침구(장미 홍차)·조명(별빛 램프)을 바꾸면 객실 미리보기·요약이 따라 바뀐다', s2.theme === 'cloud' && s2.bedding === 'rose' && s2.light === 'starlamp' && s2.themeName === '별빛 구름 룸' && s2.beddingName === '장미 홍차' && s2.lightName === '별빛 램프', JSON.stringify({ theme: s2.theme, bedding: s2.bedding, light: s2.light }));
      const sumTxt = await page.locator('[data-testid=hotelier-summary]').innerText();
      ok('④ 요약 줄에 바뀐 테마·침구·조명이 보인다', /별빛 구름 룸/.test(sumTxt) && /장미 홍차/.test(sumTxt) && /별빛 램프/.test(sumTxt), sumTxt);
      await shot(page, '05-step1-changed');
      // 다른 객실 — 새 조합
      let rerolled = null;
      for (let k = 0; k < 4 && !rerolled; k++) {
        await tap(page, '[data-testid=hotelier-reroll]');
        await sleep(240);
        const sr = await hsnap();
        if (sr.theme !== s2.theme || sr.bedding !== s2.bedding || sr.light !== s2.light) rerolled = sr;
      }
      ok('④ [다른 객실] — 새 테마·침구·조명 조합이 주어진다', !!rerolled, JSON.stringify(rerolled && { t: rerolled.theme, b: rerolled.bedding, l: rerolled.light }));
      // 주문 조건(테마 sunny + 조명 morning)으로 다시 맞추고 로즈 침구로 — 다음 단계로
      await tap(page, '[data-testid=hotelier-theme-sunny]');
      await sleep(200);
      await tap(page, '[data-testid=hotelier-light-morning]');
      await sleep(200);
      await tap(page, '[data-testid=hotelier-bedding-rose]');
      await sleep(260);
      const s3 = await hsnap();
      ok('④ 다시 주문 조건 카드(포근 햇살 스위트 + 아침 햇살)를 고르면 조건이 맞는다', s3.theme === 'sunny' && s3.light === 'morning' && s3.bedding === 'rose', JSON.stringify({ theme: s3.theme, bedding: s3.bedding, light: s3.light }));
    }

    // ── 5) 2단계 진열 자리 6곳 꾸미기 ──
    curStage = 'step2-decorate';
    {
      await tap(page, '[data-testid=hotelier-step-next]');
      await sleep(450);
      let s = await hsnap();
      ok('⑤ 2단계 · 진열 자리 6곳·기본 호텔 소품 6종·내 작품(앨범) — 아직 작품이 없으면 안내 문구', s.step === 2 && s.spot === 'nightstand' && s.placementCount === 0 && s.decorated === false && (await page.locator('.hotelier-spot-chip').count()) === 6 && (await page.locator('.hotelier-prop-chip').count()) === 6 && (await page.locator('[data-testid=hotelier-work-empty]').count()) === 1, JSON.stringify({ spot: s.spot, n: s.placementCount }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('⑤ 2단계 캔버스에 객실 + 빈 진열 자리 표시가 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const next2Dis = await page.evaluate(() => document.querySelector('[data-testid=hotelier-step-next-2]').disabled);
      ok('⑤ 꾸미기 전에는 [다음: 웰컴 카드] 버튼이 잠겨 있다', next2Dis === true, `disabled=${next2Dis}`);
      await shot(page, '06-step2-start');

      // 협탁에 미니 케이크 놓기 → 다음 빈 자리(벽 선반)로 자동 이동
      await tap(page, '[data-testid=hotelier-prop-cake]');
      await sleep(280);
      s = await hsnap();
      ok('⑤ [미니 케이크]를 누르면 협탁 자리에 톡 놓이고 다음 빈 자리(벽 선반)로 자동으로 넘어간다', s.placementCount === 1 && s.placements[0].spot === 'nightstand' && s.placements[0].kind === 'prop' && s.placements[0].prop === 'cake' && s.spot === 'wall', JSON.stringify({ p: s.placements, spot: s.spot }));
      await shot(page, '06b-step2-first-prop');

      // 캔버스에서 창가 자리를 직접 눌러 고르기
      const ptWin = await page.evaluate(() => window.__MT_HOTELIER__.spotPoint('window'));
      const cpWin = await canvasPoint(ptWin.x, ptWin.y);
      await page.mouse.click(cpWin.x, cpWin.y);
      await sleep(280);
      s = await hsnap();
      ok('⑤ 캔버스에서 「창가」 자리를 누르면 그 자리가 골라진다', s.spot === 'window' && s.spotName === '창가', JSON.stringify({ spot: s.spot }));

      // 창가에 웰컴 꽃병 → 벽 선반 칩으로 이동해 스탠드 → 티 테이블에 찻잔 세트
      await tap(page, '[data-testid=hotelier-prop-vase]');
      await sleep(240);
      s = await hsnap();
      ok('⑤ 창가에 [웰컴 꽃병]을 놓으면 자리 순서대로 다음 빈 자리(벽 선반)로 이동한다', s.placements.some((p) => p.spot === 'window' && p.prop === 'vase') && s.spot === 'wall' && s.placementCount === 2, JSON.stringify({ spot: s.spot, n: s.placementCount }));
      await tap(page, '[data-testid=hotelier-spot-wall]');
      await sleep(200);
      await tap(page, '[data-testid=hotelier-prop-lamp]');
      await sleep(240);
      await tap(page, '[data-testid=hotelier-spot-table]');
      await sleep(200);
      await tap(page, '[data-testid=hotelier-prop-teacup]');
      await sleep(240);
      s = await hsnap();
      ok('⑤ 벽 선반(스탠드)·티 테이블(찻잔 세트)에 각각 소품이 놓인다', s.placements.some((p) => p.spot === 'wall' && p.prop === 'lamp') && s.placements.some((p) => p.spot === 'table' && p.prop === 'teacup') && s.placementCount === 4 && s.spot === 'bedfoot', JSON.stringify({ spot: s.spot, n: s.placementCount }));
      await shot(page, '07-step2-four-spots');

      // 티 테이블 자리를 다시 골라 [이 자리 비우기] → [되돌리기]
      await tap(page, '[data-testid=hotelier-spot-table]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-clear-spot-btn]');
      await sleep(260);
      const sCleared = await hsnap();
      await tap(page, '[data-testid=hotelier-undo-btn]');
      await sleep(260);
      const sUndone = await hsnap();
      ok('⑤ [이 자리 비우기]로 티 테이블 자리를 비우고 [되돌리기]로 다시 살린다', sCleared.placementCount === 3 && sCleared.placements.every((p) => p.spot !== 'table') && sUndone.placementCount === 4 && sUndone.placements.some((p) => p.spot === 'table' && p.prop === 'teacup'), JSON.stringify({ cleared: sCleared.placementCount, undone: sUndone.placementCount }));

      // 침대 발치 자리를 골라 쿠션 → 자동으로 코너로 이동 → 캔버스에서 「코너」를 눌러 확인 → 웰컴 곰
      await tap(page, '[data-testid=hotelier-spot-bedfoot]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-prop-cushion]');
      await sleep(280);
      const sCushion = await hsnap();
      ok('⑤ 침대 발치에 쿠션을 놓으면 자동으로 코너 자리로 넘어간다', sCushion.placements.some((p) => p.spot === 'bedfoot' && p.prop === 'cushion') && sCushion.spot === 'corner' && sCushion.placementCount === 5, JSON.stringify({ spot: sCushion.spot, n: sCushion.placementCount }));
      const ptCorner = await page.evaluate(() => window.__MT_HOTELIER__.spotPoint('corner'));
      const cpCorner = await canvasPoint(ptCorner.x, ptCorner.y);
      await page.mouse.click(cpCorner.x, cpCorner.y);
      await sleep(280);
      const sCorner = await hsnap();
      ok('⑤ 캔버스에서 「코너」 자리를 누르면 그 자리가 골라진다', sCorner.spot === 'corner' && sCorner.spotName === '코너', JSON.stringify({ spot: sCorner.spot }));
      await tap(page, '[data-testid=hotelier-prop-teddy]');
      await sleep(300);
      s = await hsnap();
      ok('⑤ 코너에 웰컴 곰까지 — 진열 자리 6곳이 가득 차고 최소 꾸미기(1곳 이상)를 넘어 [다음: 웰컴 카드]가 열린다', s.placementCount === 6 && s.propCount === 6 && s.workCount === 0 && s.decorated === true && s.sparkle === 0, JSON.stringify({ n: s.placementCount, props: s.propCount, work: s.workCount, sparkle: s.sparkle }));
      const next2Dis2 = await page.evaluate(() => document.querySelector('[data-testid=hotelier-step-next-2]').disabled);
      ok('⑤ 꾸미고 나면 [다음: 웰컴 카드] 버튼이 열린다', next2Dis2 === false, `disabled=${next2Dis2}`);
      const clip2 = await clipProbe();
      ok(`⑤ [${cfg.key}] 2단계 버튼·글자 잘림 0 (검사 ${clip2.checked}개 · 버튼 ${clip2.buttons}개)`, clip2.ok, clip2.ok ? '' : JSON.stringify(clip2.issues));
      const brokenI = await brokenImages();
      ok('⑤ 2단계 이미지(소품·배경) 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '07b-step2-decorated');
    }

    // ── 6) 3단계 웰컴 카드 & 룸서비스 키 ──
    curStage = 'step3-welcome';
    {
      await tap(page, '[data-testid=hotelier-step-next-2]');
      await sleep(500);
      let s = await hsnap();
      ok('⑥ 3단계 · 웰컴 카드 문구 4안 · 리본·실링 색 4종 · 웰컴 기프트 4종', s.step === 3 && (await page.locator('.hotelier-card-chip').count()) === 4 && (await page.locator('.hotelier-seal-chip').count()) === 4 && (await page.locator('.hotelier-gift-card').count()) === 4, JSON.stringify({ cards: await page.locator('.hotelier-card-chip').count(), seals: await page.locator('.hotelier-seal-chip').count(), gifts: await page.locator('.hotelier-gift-card').count() }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('⑥ 3단계 캔버스에 웰컴 카드·기프트·룸서비스 키 태그가 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const clip3 = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계 버튼·글자 잘림 0 (검사 ${clip3.checked}개 · 버튼 ${clip3.buttons}개)`, clip3.ok, clip3.ok ? '' : JSON.stringify(clip3.issues));
      const brokenI3 = await brokenImages();
      ok('⑥ 3단계 이미지(기프트 카드) 깨짐 0', brokenI3.length === 0, JSON.stringify(brokenI3));
      await shot(page, '08-step3-default');

      await tap(page, '[data-testid=hotelier-card-cozy]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-seal-lavender]');
      await sleep(220);
      await tap(page, '[data-testid=hotelier-gift-herbtea]');
      await sleep(300);
      s = await hsnap();
      ok('⑥ 카드 「포근한 꿈」 · 라벤더 리본·실링 · 허브티 기프트로 바꾸면 미리보기·요약이 따라 바뀐다', s.card === 'cozy' && s.seal === 'lavender' && s.gift === 'herbtea' && s.cardText === '포근한 꿈을 꾸세요!' && s.sealName === '라벤더 리본' && s.giftName === '허브티', JSON.stringify({ card: s.card, seal: s.seal, gift: s.gift }));
      const sumTxt = await page.locator('[data-testid=hotelier-summary]').innerText();
      ok('⑥ 요약 줄에 고른 카드 문구·리본·기프트가 보인다', /포근한 꿈을 꾸세요/.test(sumTxt) && /라벤더/.test(sumTxt) && /허브티/.test(sumTxt), sumTxt);
      await shot(page, '09-step3-chosen');
      const clip3b = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계(선택 후) 버튼·글자 잘림 0`, clip3b.ok, clip3b.ok ? '' : JSON.stringify(clip3b.issues));

      // 전체 되돌리기 확인 창 — 그만두기
      await tap(page, '[data-testid=hotelier-clear-btn]');
      await page.waitForSelector('[data-testid=hotelier-clear-confirm]', { timeout: 4000 });
      await sleep(200);
      await tap(page, '[data-testid=hotelier-clear-cancel]');
      await sleep(250);
      const sAfterCancel = await hsnap();
      ok('⑥ [전체 되돌리기] 확인 창에서 그만두면 꾸민 객실이 그대로 남는다', sAfterCancel.placementCount === 6 && sAfterCancel.card === 'cozy' && sAfterCancel.seal === 'lavender', JSON.stringify({ n: sAfterCancel.placementCount }));
    }

    // ── 7) 완성 → 결과 저장 → 앨범 ──
    curStage = 'complete-save';
    let workId = null;
    {
      const condMet = await page.locator('.cond-item[data-met=true]').count();
      const condAll = await page.locator('.cond-item').count();
      ok('⑦ 주문 조건 2가지(포근 햇살 스위트 테마 · 아침 햇살 조명) 모두 했어요!', condAll === 2 && condMet === 2, JSON.stringify({ condMet, condAll }));
      await tap(page, '[data-testid=hotelier-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(350);
      const checksOk = await page.locator('[data-testid=result-checks] li.ok').count();
      ok('⑦ 결과 카드 — 주문 조건 2개 통과', checksOk === 2, `ok=${checksOk}`);
      await page.locator('[data-testid=work-name-input]').fill('포근 햇살 스위트 · 허브티');
      await shot(page, '10-result-modal');
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await shot(page, '11-result-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.jobId === 'hotelier');
      workId = w?.id ?? null;
      const pl = w?.payload;
      ok(
        '⑦ 저장된 호텔리어 작품 — kind hotelier · sunny/rose/morning · 진열 6곳(기본 소품 6) · cozy/lavender/herbtea',
        w?.type === 'hotelier' && pl?.kind === 'hotelier' && pl?.theme === 'sunny' && pl?.bedding === 'rose' && pl?.light === 'morning' && pl?.placements?.length === 6 && pl?.card === 'cozy' && pl?.seal === 'lavender' && pl?.gift === 'herbtea' && w?.title === '포근 햇살 스위트 · 허브티',
        JSON.stringify(pl),
      );
      const jp = st.data.jobProgress.find((p) => p.jobId === 'hotelier');
      ok('⑦ 호텔리어 직업 경험치·주문 누적·추억첩 첫 작품 카드가 쌓였다', (jp?.xp ?? 0) > 0 && (st.data.village.orderCounts?.hotelier ?? 0) >= 1 && (st.data.village.memoryBook ?? []).some((e) => e.kind === 'first-work' && e.jobId === 'hotelier'), JSON.stringify({ xp: jp?.xp, orders: st.data.village.orderCounts?.hotelier, mem: (st.data.village.memoryBook ?? []).filter((e) => e.jobId === 'hotelier').map((e) => e.kind) }));
    }

    // ── 8) 전시 → 실내 → 앨범 ──
    curStage = 'display-album';
    {
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(420);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'hotelier')?.displayedWorkIds ?? [];
      ok('⑦ 결과 창에서 「진열대에 전시하기」 → 구름 호텔 리셉션 데스크에 객실 열쇠 카드가 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 }).catch(() => {});
      await sleep(2600);
      const dispTxt = await page.locator('[data-testid=displayed-count-chip]').innerText();
      ok('⑦ 실내에 돌아와 리셉션 데스크 위에 전시된 작품 표시(전시 1)를 본다', dispTxt.includes('1'), dispTxt);
      await shot(page, '11b-interior-display');
      await tap(page, '[data-testid=interior-album-btn]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(500);
      const filters = await page.locator('[data-testid^=album-filter-]').count();
      const htFilter = await page.locator('[data-testid=album-filter-hotelier]').count();
      ok('⑧ 앨범 직업 필터에 「호텔리어」가 생겼다 (전체 + 10직업 = 11개)', filters === 11 && htFilter === 1, JSON.stringify({ filters, htFilter }));
      await tap(page, '[data-testid=album-filter-hotelier]');
      await sleep(400);
      const cards = await page.locator('.work-card').count();
      const albumTxt = await page.locator('[data-testid=album-screen]').innerText();
      ok('⑧ 호텔리어 필터에 저장한 객실 카드가 보인다 (포근 햇살 스위트 · 허브티)', cards >= 1 && albumTxt.includes('포근 햇살 스위트 · 허브티'), JSON.stringify({ cards }));
      const brokenI = await brokenImages();
      ok('⑧ 앨범 이미지(객실 카드 그림) 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '12-album-hotelier');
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
      const w2 = stR.data.works.find((x) => x.jobId === 'hotelier');
      if (w2) workId = w2.id;
      ok('⑨ 백업 내보내기 → 새 브라우저에서 불러오기 — 호텔리어 작품·건물·크루가 그대로 복원됐다', impRes.ok && !!w2 && w2.payload?.theme === 'sunny' && w2.payload?.placements?.length === 6 && w2.payload?.gift === 'herbtea' && stR.data.buildings.some((b) => b.jobId === 'hotelier' && b.plotId === 'p8') && stR.data.residents.some((r) => r.jobId === 'hotelier' && r.name === '하늬'), JSON.stringify({ imp: impRes.ok, errs: impRes.errors, work: w2 && { title: w2.title, n: w2.payload?.placements?.length } }));
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      await tap(page, '[data-testid=album-filter-hotelier]');
      await sleep(350);
      const cards = await page.locator('.work-card').count();
      ok('⑨ 재접속 후 앨범에 호텔리어 객실이 남아 있다', cards >= 1, `cards=${cards}`);
      await shot(page, '13-reload-album-hotelier');
    }

    curStage = 'final';
    {
      ok('⑩ 콘솔 오류 0 · 페이지 오류 0', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 5), pageErrors: pageErrors.slice(0, 5) }));
      ok('⑩ 실패한 요청(4xx/5xx) 0', failedRequests.length === 0, JSON.stringify(failedRequests.slice(0, 8)));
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
