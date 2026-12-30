/**
 * 신규 직업 ② 교사(무지개 학교) 실화면 검증 + 스크린샷 (Playwright)
 *  - 마을: 무지개 학교 외관(p9)·간판·접지 그림자, 주인공 문 앞 이동(다리 → 개울 건너)
 *  - 실내: room-teacher.jpg · 기본 가구 4종(칠판·동화 책꽂이·그림책 책상·인형극 무대) · 크루 초롱 · 주인공
 *  - 미니게임 3단계: ① 동화 카드(주인공·장소·사건) → ② 3컷 장면 꾸미기(스티커·말풍선·되돌리기) → ③ 그림책 표지 & 제본
 *  - 주문 완성 → 저장 → 앨범 → 새 브라우저에서 백업 복원(재접속) 확인
 *  - 해상도 1280×800 · 844×390 · 667×320 에서 버튼·글자 잘림 0 (getBoundingClientRect 실측)
 *  로컬: npm run build 후 TMPDIR=/workspace/tmp-browser/tmpx node scripts/teacher_shots.mjs
 *  일부만: ONLY=667x320
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'teacher', 'e2e');
const PORT = Number(process.env.PORT ?? 4362);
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
  const tcsnap = () => page.evaluate(() => window.__MT_TEACHER__?.getState() ?? null);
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
  const waitTeacher = async () => {
    await page.waitForSelector('[data-testid=teacher-screen]', { timeout: 20000 });
    await page.waitForFunction(() => !!window.__MT_TEACHER__, null, { timeout: 12000 });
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
    const r = await rectOf('[data-testid=teacher-canvas]');
    if (!r) return null;
    return { x: r.l + (lx / 1000) * r.w, y: r.t + (ly / 560) * r.h };
  };
  /** 교사 화면의 버튼·라벨 잘림 실측 — 화면 밖·내부 스크롤 잘림·조상 overflow 잘림을 모두 검사 */
  const clipProbe = () =>
    page.evaluate(() => {
      const vw = innerWidth;
      const vh = innerHeight;
      const scr = document.querySelector('[data-testid=teacher-screen]');
      if (!scr) return { ok: false, issues: [{ why: 'no-screen' }], checked: 0, buttons: 0 };
      const els = scr.querySelectorAll('button, input[type=range], .tool-label, .tool-chip, .teacher-pick-card, .teacher-pick-name, .teacher-sticker-thumb, .teacher-ribbon-swatch, .bstep, .tool-badge, .fashion-summary, .teacher-summary');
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
      const c = document.querySelector('[data-testid=teacher-canvas]');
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
    await page.locator('[data-testid=village-name-input]').fill('무지개 마을');
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(260);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tapSoft(page, '[data-testid=enter-village-btn]');
    await waitVillage();

    // ── 1) 빵집·꽃집·농장·천문대를 지은 마을에서 마지막 9번째 빈터 p9 에 교사 가게 짓기 ──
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
      ok('① 교사 가게를 빈터 p9 에 지었다 (무지개 학교 · 전담 크루 초롱)', res.ok && res.buildings.includes('teacher@p9'), JSON.stringify(res));
      const st = await state();
      const crew = st.data.residents.find((r) => r.jobId === 'teacher' && !r.isGuide);
      ok('① 전담 크루 이름은 「초롱」 · 노란 후드+안경+가방 외형', crew?.name === '초롱' && crew?.appearance.outfitStyle === 'hoodie' && crew?.appearance.outfitColor === '#E3CB97' && crew?.appearance.accessory === 'glasses', JSON.stringify(crew && { name: crew.name, app: crew.appearance }));
      const bld = st.data.buildings.find((b) => b.jobId === 'teacher');
      const places = st.data.placements.filter((p) => p.buildingId === bld?.id);
      ok('① 무지개 학교 기본 실내 배치 13개(칠판·동화 책꽂이·그림책 책상·인형극 무대 포함)', places.length === 13 && ['chalkboard', 'story_shelf', 'story_desk', 'puppet_stage'].every((id) => places.some((p) => p.itemId === id)), JSON.stringify({ n: places.length, items: [...new Set(places.map((p) => p.itemId))] }));
    }

    // ── 2) 마을 외관 · 간판 · 접지 그림자 ──
    curStage = 'village-exterior';
    {
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('teacher'));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const vb = ((await vsnap())?.buildings ?? []).find((x) => x.jobId === 'teacher');
      ok('② 마을 스냅샷에 무지개 학교 건물(간판 「무지개 학교」 · p9)', !!vb && vb.plotId === 'p9' && vb.signText === '무지개 학교', JSON.stringify(vb));
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('teacher'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('② 무지개 학교 건물이 화면 안 가운데에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      ok('② 건물 외관 이미지 shop-teacher.png 를 불러왔다', wasLoaded(/img\/shop-teacher\.png/), `loaded=${wasLoaded(/img\/shop-teacher\.png/)}`);
      await shot(page, '01-village-teacher-exterior');
      // 최대 확대 컷 — 간판·접지 그림자 확인용
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(2080, 780, 99));
      await sleep(800);
      await settleCamera();
      await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.bubble, null, { timeout: 9000 }).catch(() => {});
      const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('teacher'));
      const CW = Math.min(cfg.viewport.width, 520);
      const CH = Math.min(cfg.viewport.height, 420);
      const cx = Math.max(0, Math.min(cfg.viewport.width - CW, Math.round((bpt2?.x ?? cfg.viewport.width / 2) - CW / 2)));
      const cy = Math.max(0, Math.min(cfg.viewport.height - CH, Math.round((bpt2?.y ?? cfg.viewport.height / 2) - CH * 0.55)));
      // 전체 화면을 찍은 뒤 PIL 로 잘라 낸다 — Playwright clip 캡처는 headless WebGL(스위프트셰이더) 표면을 다시 잡아
      // 그 뒤 마을 건물 텍스처가 검게 나오는 일이 있어 clip 대신 사후 크롭을 쓴다
      const zoomRaw = path.join(dir, '_zoom-raw.png');
      await page.screenshot({ path: zoomRaw });
      try {
        execFileSync('python3', ['-c', 'from PIL import Image; import sys\nim = Image.open(sys.argv[1]); k = int(sys.argv[3]); x, y, w, h = map(int, sys.argv[4:8]); im.crop((x * k, y * k, (x + w) * k, (y + h) * k)).save(sys.argv[2])', zoomRaw, path.join(dir, '01b-village-teacher-zoom.png'), String(cfg.dpr), String(cx), String(cy), String(CW), String(CH)]);
        fs.rmSync(zoomRaw, { force: true });
      } catch (err) {
        console.log('    (zoom crop failed, keeping raw)', String(err).slice(0, 120));
      }
      await sleep(120);
      const zp = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('teacher'));
      ok('② 확대 컷에서 무지개 학교 건물이 화면 안에 들어온다', !!bpt2 && bpt2.x > 0 && bpt2.x < cfg.viewport.width && bpt2.y > -40 && bpt2.y < cfg.viewport.height, JSON.stringify({ bpt2, door: zp }));

      // 주인공 문 앞 이동 — 다리를 건너 문 앞(개울을 피한 오른쪽 땅)까지 걸어간다
      curStage = 'walk-to-door';
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('teacher'));
      await sleep(700);
      await settleCamera();
      const walked = await page.evaluate(() => window.__MT_VILLAGE__.walkToBuilding('teacher'));
      let arrived = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 75000) {
        if ((await page.locator('[data-testid=village-enter-confirm]').count()) > 0) {
          arrived = true;
          break;
        }
        await sleep(300);
      }
      const ppF = await page.evaluate(() => window.__MT_VILLAGE__.getPlayerClientPoint());
      const dpF = await page.evaluate(() => window.__MT_VILLAGE__.getDoorClientPoint('teacher'));
      const near = !!ppF && !!dpF && Math.hypot(ppF.x - dpF.x, ppF.y - dpF.y) < 32;
      ok('② 주인공이 길·다리를 따라 무지개 학교 문 앞까지 걸어간다 (걸어가기 → 도착 확인 바)', walked && arrived && near, JSON.stringify({ walked, arrived, near, dist: ppF && dpF ? Math.round(Math.hypot(ppF.x - dpF.x, ppF.y - dpF.y)) : null, sec: Math.round((Date.now() - t0) / 1000) }));
      await sleep(700);
      await shot(page, '02-village-teacher-door');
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
      ok('③ 무지개 학교 실내에 들어왔다 (가게 이름 · room-teacher 방 배경)', shop.includes('무지개 학교'), shop);
      ok('③ 실내 기본 가구 — 칠판·동화 책꽂이·그림책 책상·인형극 무대 외 9점', ['chalkboard', 'story_shelf', 'story_desk', 'puppet_stage'].every((id) => items.includes(id)) && items.length === 13, JSON.stringify({ n: items.length }));
      ok('③ 실내 배경 room-teacher.jpg 를 불러왔다', wasLoaded(/room\/room-teacher\.jpg/), `loaded=${wasLoaded(/room\/room-teacher\.jpg/)}`);
      const brokenI = await brokenImages();
      ok('③ 실내 이미지 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '03-interior-teacher');
    }

    // ── 4) 주문 시작 → 1단계 동화 카드 고르기 ──
    curStage = 'step1-cards';
    let orderInfo = null;
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitTeacher();
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      orderInfo = mission;
      ok('④ 교사 첫 주문 「꼬물이의 반짝 열쇠 동화」가 열렸다 (아기 용 + 잃어버린 열쇠)', mission?.jobId === 'teacher' && mission?.templateId === 'teacher-first' && mission?.orderTitle === '꼬물이의 반짝 열쇠 동화', JSON.stringify(mission && { id: mission.templateId, cond: mission.concreteConditions.map((c) => `${c.key}=${c.value ?? ''}`) }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('④ 1단계 캔버스에 이야기 뼈대 장면·3줄 동화 패널이 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const s1 = await tcsnap();
      ok('④ 1단계 시작: 주문 조건대로 주인공 아기 용·사건 잃어버린 열쇠가 골라져 있고, 3줄 이야기·제목 4안이 만들어진다', s1.step === 1 && s1.hero === 'dragon' && s1.event === 'lostkey' && s1.storyLines.length === 3 && new Set(s1.storyLines).size === 3 && s1.titleOptions.length === 4, JSON.stringify({ hero: s1.hero, place: s1.place, event: s1.event, lines: s1.storyLines.map((l) => l.slice(0, 18)), titles: s1.titleOptions }));
      const stage = await rectOf('.teacher-stage');
      const canvas = await rectOf('[data-testid=teacher-canvas]');
      const tools = await rectOf('[data-testid=teacher-tools]');
      const badge = await rectOf('[data-testid=teacher-tool-badge]');
      const summary = await rectOf('[data-testid=teacher-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('④ 1단계 무대 배치 — 캔버스가 무대 안, 도구판과 겹치지 않고 화면 안에 다 들어온다', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 50 && inside(tools, vp, 2), JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t), toolsH: Math.round(tools.h) }));
      ok('④ 단계 안내 배지·요약 줄이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));
      const heroes = await page.locator('.teacher-hero-card').count();
      const places = await page.locator('.teacher-place-card').count();
      const events = await page.locator('.teacher-event-chip').count();
      ok('④ 1단계 도구 — 주인공 인형 4종 · 장소 4종 · 반짝 사건 4종 · 다른 이야기 버튼', heroes === 4 && places === 4 && events === 4 && (await page.locator('[data-testid=teacher-reroll]').count()) === 1, JSON.stringify({ heroes, places, events }));
      const clip1 = await clipProbe();
      ok(`④ [${cfg.key}] 1단계 버튼·글자 잘림 0 (검사 ${clip1.checked}개 · 버튼 ${clip1.buttons}개)`, clip1.ok, clip1.ok ? '' : JSON.stringify(clip1.issues));
      const stageBg = await page.evaluate(() => getComputedStyle(document.querySelector('.teacher-stage')).backgroundImage);
      ok('④ 미니게임 무대 배경 stage-teacher.jpg 를 불러왔다', /stage-teacher/.test(stageBg) && wasLoaded(/img\/stage-teacher\.jpg/), `req=${wasLoaded(/img\/stage-teacher\.jpg/)}`);
      await shot(page, '04-step1-story');

      // 카드 바꾸기 — 주인공·장소·사건을 바꾸면 3줄 이야기와 제목이 따라 바뀐다
      await tap(page, '[data-testid=teacher-hero-rabbit]');
      await sleep(200);
      await tap(page, '[data-testid=teacher-place-hill]');
      await sleep(200);
      await tap(page, '[data-testid=teacher-event-singingflower]');
      await sleep(250);
      const s2 = await tcsnap();
      ok('④ 주인공(달 토끼)·장소(무지개 언덕)·사건(노래하는 꽃)을 바꾸면 이야기·제목이 새로 만들어진다', s2.hero === 'rabbit' && s2.place === 'hill' && s2.event === 'singingflower' && s2.storyLines.join('|') !== s1.storyLines.join('|') && s2.storyLines[0].includes('방울이') && s2.titleOptions.join('|') !== s1.titleOptions.join('|'), JSON.stringify({ hero: s2.hero, line0: s2.storyLines[0].slice(0, 30), title0: s2.titleOptions[0] }));
      await shot(page, '05-step1-changed');
      // 다른 이야기 — 새 조합
      let rerolled = null;
      for (let k = 0; k < 4 && !rerolled; k++) {
        await tap(page, '[data-testid=teacher-reroll]');
        await sleep(220);
        const sr = await tcsnap();
        if (sr.hero !== s2.hero || sr.place !== s2.place || sr.event !== s2.event) rerolled = sr;
      }
      ok('④ [다른 이야기] — 새 주인공·장소·사건 조합이 주어진다', !!rerolled, JSON.stringify(rerolled && { h: rerolled.hero, p: rerolled.place, e: rerolled.event }));
      // 주문 조건(아기 용 + 잃어버린 열쇠)으로 다시 맞추고 다음 단계로
      await tap(page, '[data-testid=teacher-hero-dragon]');
      await sleep(160);
      await tap(page, '[data-testid=teacher-event-lostkey]');
      await sleep(220);
      const s3 = await tcsnap();
      ok('④ 다시 주문 조건 카드(아기 용 + 잃어버린 열쇠)를 고르면 조건이 맞는다', s3.hero === 'dragon' && s3.event === 'lostkey', JSON.stringify({ hero: s3.hero, event: s3.event }));
    }

    // ── 5) 2단계 3컷 장면 꾸미기 ──
    curStage = 'step2-decorate';
    {
      await tap(page, '[data-testid=teacher-step-next]');
      await sleep(400);
      let s = await tcsnap();
      ok('⑤ 2단계 · 3컷 꾸미기 화면 — 컷 3개(시작·사건·결말)·소품 스티커 9종·말풍선 (없음+3문구)·자리 2종', s.step === 2 && s.cut === 0 && s.stickerCount === 0 && s.decorated === false && (await page.locator('.teacher-cut-chip').count()) === 3 && (await page.locator('.teacher-sticker-chip').count()) === 9 && (await page.locator('.teacher-bubble-chip').count()) === 4 && (await page.locator('.teacher-side-chip').count()) === 2, JSON.stringify({ cut: s.cut, sc: s.stickerCount }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('⑤ 2단계 캔버스에 현재 컷 장면이 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const next2Dis = await page.evaluate(() => document.querySelector('[data-testid=teacher-step-next-2]').disabled);
      ok('⑤ 꾸미기 전에는 [다음: 표지 꾸미기] 버튼이 잠겨 있다', next2Dis === true, `disabled=${next2Dis}`);
      await shot(page, '06-step2-start');

      // 스티커 붙이기 — 이 컷 6개 자리에 차례로
      await tap(page, '[data-testid=teacher-sticker-star]');
      await sleep(200);
      await tap(page, '[data-testid=teacher-sticker-key]');
      await sleep(200);
      s = await tcsnap();
      ok('⑤ 스티커를 누르면 이 컷에 톡 붙는다 (별 → 자리0, 열쇠 → 자리1)', s.stickerCount === 2 && s.stickers[0].id === 'star' && s.stickers[0].slot === 0 && s.stickers[1].id === 'key' && s.stickers[1].slot === 1 && s.stickers.every((x) => x.cut === 0), JSON.stringify(s.stickers));
      await shot(page, '06b-step2-sticker');

      // 장면 속 스티커를 누르면 떼어진다
      const p0 = await page.evaluate(() => window.__MT_TEACHER__.stickerPoint(0));
      const cp0 = await canvasPoint(p0.x, p0.y);
      await page.mouse.click(cp0.x, cp0.y);
      await sleep(250);
      s = await tcsnap();
      ok('⑤ 장면 속 스티커를 누르면 떼어진다 (별 제거 → 열쇠 1개)', s.stickerCount === 1 && s.stickers[0].id === 'key', JSON.stringify(s.stickers));

      // 되돌리기 — 방금 뗀 스티커가 되살아난다
      await tap(page, '[data-testid=teacher-undo-btn]');
      await sleep(220);
      s = await tcsnap();
      ok('⑤ [되돌리기]로 방금 뗀 스티커가 되살아난다', s.stickerCount === 2 && s.stickers.some((x) => x.id === 'star'), JSON.stringify(s.stickers));

      // 2컷으로 이동 → 말풍선 넣기
      await tap(page, '[data-testid=teacher-cut-1]');
      await sleep(250);
      await tap(page, '[data-testid=teacher-sticker-note]');
      await sleep(180);
      await tap(page, '[data-testid=teacher-bubble-wow]');
      await sleep(220);
      s = await tcsnap();
      ok('⑤ 2컷(사건)으로 이동해 음표 스티커와 「어? 이게 뭐지?」 말풍선을 넣으면 꾸미기 최소 조건 충족', s.cut === 1 && s.bubbles[1] === 'wow' && s.stickers.some((x) => x.cut === 1 && x.id === 'note') && s.decorated === true, JSON.stringify({ bubbles: s.bubbles, stickers: s.stickers }));
      const next2Dis2 = await page.evaluate(() => document.querySelector('[data-testid=teacher-step-next-2]').disabled);
      ok('⑤ 꾸미고 나면 [다음: 표지 꾸미기] 버튼이 열린다', next2Dis2 === false, `disabled=${next2Dis2}`);

      // 말풍선 자리 칩 → 오른쪽 위, 말풍선을 눌러 왼쪽 ↔ 오른쪽
      await tap(page, '[data-testid=teacher-bubble-side-right]');
      await sleep(200);
      s = await tcsnap();
      const sideRight = s.bubbleSide[1] === 'right';
      const bp = await page.evaluate(() => window.__MT_TEACHER__.bubblePoint());
      const cbp = await canvasPoint(bp.x, bp.y);
      await page.mouse.click(cbp.x, cbp.y);
      await sleep(220);
      s = await tcsnap();
      const sideToggled = s.bubbleSide[1] === 'left';
      ok('⑤ 말풍선 자리를 오른쪽 위로 바꾸고, 캔버스의 말풍선을 누르면 왼쪽↔오른쪽으로 옮겨진다', sideRight && sideToggled, JSON.stringify({ after: s.bubbleSide }));
      await shot(page, '07-step2-cut2');

      // 3컷 결말 — 하트 스티커 + 「정말 신났어!」 말풍선
      await tap(page, '[data-testid=teacher-cut-2]');
      await sleep(250);
      await tap(page, '[data-testid=teacher-sticker-heart]');
      await sleep(180);
      await tap(page, '[data-testid=teacher-bubble-happy]');
      await sleep(220);
      // 1컷으로 돌아와 인사 말풍선
      await tap(page, '[data-testid=teacher-cut-0]');
      await sleep(250);
      await tap(page, '[data-testid=teacher-bubble-hello]');
      await sleep(220);
      s = await tcsnap();
      ok('⑤ 3컷 모두에 스티커·말풍선이 들어간다 (1컷 인사 · 2컷 사건 · 3컷 결말)', s.stickers.length === 4 && s.bubbles.join(',') === 'hello,wow,happy' && s.decorated === true, JSON.stringify({ stickers: s.stickers, bubbles: s.bubbles }));
      await shot(page, '07b-step2-cut1-decorated');

      // 이 컷 지우기 → 되돌리기
      await tap(page, '[data-testid=teacher-clear-cut-btn]');
      await sleep(240);
      const sCleared = await tcsnap();
      await tap(page, '[data-testid=teacher-undo-btn]');
      await sleep(240);
      const sUndone = await tcsnap();
      ok('⑤ [이 컷 지우기]로 1컷을 비우고 [되돌리기]로 다시 살린다', sCleared.stickers.filter((x) => x.cut === 0).length === 0 && sCleared.bubbles[0] === null && sUndone.stickers.filter((x) => x.cut === 0).length === 2 && sUndone.bubbles[0] === 'hello', JSON.stringify({ cleared: sCleared.stickers.length, undone: sUndone.stickers.length }));
      const clip2 = await clipProbe();
      ok(`⑤ [${cfg.key}] 2단계 버튼·글자 잘림 0 (검사 ${clip2.checked}개 · 버튼 ${clip2.buttons}개)`, clip2.ok, clip2.ok ? '' : JSON.stringify(clip2.issues));
      const brokenI = await brokenImages();
      ok('⑤ 2단계 이미지(스티커·배경) 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
    }

    // ── 6) 3단계 그림책 표지 & 제본 ──
    curStage = 'step3-cover';
    let chosenTitle = '';
    {
      await tap(page, '[data-testid=teacher-step-next-2]');
      await sleep(450);
      let s = await tcsnap();
      ok('⑥ 3단계 · 표지 스타일 3종(린넨 양장·파스텔 노트·금박 동화책) · 제목 카드 4안 · 리본 4종 · 표지 스티커 10종', s.step === 3 && (await page.locator('.teacher-cover-card').count()) === 3 && (await page.locator('.teacher-title-chip').count()) === 4 && (await page.locator('.teacher-ribbon-chip').count()) === 4 && (await page.locator('.teacher-cover-sticker-chip').count()) === 10, JSON.stringify({ covers: await page.locator('.teacher-cover-card').count(), titles: await page.locator('.teacher-title-chip').count(), ribbons: await page.locator('.teacher-ribbon-chip').count(), cstickers: await page.locator('.teacher-cover-sticker-chip').count() }));
      {
        let ink = 0;
        for (let i = 0; i < 20 && ink === 0; i++) {
          ink = await canvasInk();
          if (ink === 0) await sleep(120);
        }
        ok('⑥ 3단계 캔버스에 그림책 표지가 실제로 그려졌다 (비투명 픽셀 표본)', ink > 50, `ink=${ink}`);
      }
      const clip3 = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계 버튼·글자 잘림 0 (검사 ${clip3.checked}개 · 버튼 ${clip3.buttons}개)`, clip3.ok, clip3.ok ? '' : JSON.stringify(clip3.issues));
      await shot(page, '08-step3-cover-default');

      await tap(page, '[data-testid=teacher-cover-pastel]');
      await sleep(250);
      await tap(page, '[data-testid=teacher-title-1]');
      await sleep(200);
      await tap(page, '[data-testid=teacher-ribbon-mint]');
      await sleep(200);
      await tap(page, '[data-testid=teacher-cover-sticker-star]');
      await sleep(250);
      s = await tcsnap();
      chosenTitle = s.title;
      ok('⑥ 파스텔 노트 표지 · 제목 카드 2번째 · 민트 리본 · 별 표지 스티커로 바꾸면 미리보기·요약이 따라 바뀐다', s.cover === 'pastel' && s.titleIdx === 1 && s.ribbon === 'mint' && s.coverSticker === 'star' && s.title === s.titleOptions[1], JSON.stringify({ cover: s.cover, title: s.title, ribbon: s.ribbon, cs: s.coverSticker }));
      const sumTxt = await page.locator('[data-testid=teacher-summary]').innerText();
      ok('⑥ 요약 줄에 표지 이름과 고른 제목이 보인다 (파스텔 노트)', /파스텔 노트/.test(sumTxt) && sumTxt.includes(s.title), sumTxt);
      await shot(page, '09-step3-cover-chosen');
      const clip3b = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계(선택 후) 버튼·글자 잘림 0`, clip3b.ok, clip3b.ok ? '' : JSON.stringify(clip3b.issues));
      const brokenI = await brokenImages();
      ok('⑥ 3단계 이미지(표지 카드·스티커) 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));

      // 금박 동화책 표지도 미리 본다
      await tap(page, '[data-testid=teacher-cover-gold]');
      await sleep(280);
      await shot(page, '09b-step3-cover-gold');
      const clip3c = await clipProbe();
      ok(`⑥ [${cfg.key}] 3단계(금박 표지) 버튼·글자 잘림 0`, clip3c.ok, clip3c.ok ? '' : JSON.stringify(clip3c.issues));
      // 주문은 표지에 조건이 없으니 파스텔로 되돌린다
      await tap(page, '[data-testid=teacher-cover-pastel]');
      await sleep(250);
    }

    // ── 7) 완성 → 결과 저장 → 앨범 ──
    curStage = 'complete-save';
    let workId = null;
    {
      const condMet = await page.locator('.cond-item[data-met=true]').count();
      const condAll = await page.locator('.cond-item').count();
      ok('⑦ 주문 조건 2가지(아기 용 꼬물이 · 잃어버린 열쇠 사건) 모두 했어요!', condAll === 2 && condMet === 2, JSON.stringify({ condMet, condAll }));
      await tap(page, '[data-testid=teacher-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(350);
      const checksOk = await page.locator('[data-testid=result-checks] li.ok').count();
      ok('⑦ 결과 카드 — 주문 조건 2개 통과', checksOk === 2, `ok=${checksOk}`);
      await page.locator('[data-testid=work-name-input]').fill('꼬물이의 반짝 열쇠 동화');
      await shot(page, '10-result-modal');
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await shot(page, '11-result-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.jobId === 'teacher');
      workId = w?.id ?? null;
      const pl = w?.payload;
      ok('⑦ 저장된 교사 작품 — kind teacher · 아기 용 · 잃어버린 열쇠 · 스티커 4개 · 말풍선 3개 · 파스텔 노트 · 민트 리본 · 별 표지 스티커', w?.type === 'teacher' && pl?.kind === 'teacher' && pl?.hero === 'dragon' && pl?.event === 'lostkey' && pl?.stickers?.length === 4 && pl?.cover === 'pastel' && pl?.ribbon === 'mint' && pl?.coverSticker === 'star' && pl?.titleIdx === 1 && w?.title === '꼬물이의 반짝 열쇠 동화', JSON.stringify(pl));
      const jp = st.data.jobProgress.find((p) => p.jobId === 'teacher');
      ok('⑦ 교사 직업 경험치·주문 누적이 쌓였다', (jp?.xp ?? 0) > 0 && (st.data.village.orderCounts?.teacher ?? 0) >= 1, JSON.stringify({ xp: jp?.xp, orders: st.data.village.orderCounts?.teacher }));
      const mem = (st.data.village.memoryBook ?? []).some((e) => e.kind === 'first-work' && e.jobId === 'teacher');
      ok('⑦ 추억첩에 교사 첫 작품 카드가 남았다', mem, JSON.stringify((st.data.village.memoryBook ?? []).filter((e) => e.jobId === 'teacher').map((e) => e.kind)));
    }

    // ── 8) 전시 → 실내 → 앨범 ──
    curStage = 'display-album';
    {
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(420);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'teacher')?.displayedWorkIds ?? [];
      ok('⑦ 결과 창에서 「진열대에 전시하기」 → 무지개 학교 그림책 책상에 동화책이 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 }).catch(() => {});
      await sleep(2600);
      const dispTxt = await page.locator('[data-testid=displayed-count-chip]').innerText();
      ok('⑦ 실내에 돌아와 그림책 책상 위에 전시된 작품 표시(전시 1)를 본다', dispTxt.includes('1'), dispTxt);
      await shot(page, '11b-interior-display');
      await tap(page, '[data-testid=interior-album-btn]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(450);
      const filters = await page.locator('[data-testid^=album-filter-]').count();
      const tcFilter = await page.locator('[data-testid=album-filter-teacher]').count();
      ok('⑧ 앨범 직업 필터에 「교사」가 생겼다 (전체 + 10직업)', filters === 11 && tcFilter === 1, JSON.stringify({ filters, tcFilter }));
      await tap(page, '[data-testid=album-filter-teacher]');
      await sleep(350);
      const cards = await page.locator('.work-card').count();
      const albumTxt = await page.locator('[data-testid=album-screen]').innerText();
      ok('⑧ 교사 필터에 저장한 동화책 카드가 보인다 (꼬물이의 반짝 열쇠 동화)', cards >= 1 && albumTxt.includes('꼬물이의 반짝 열쇠 동화'), JSON.stringify({ cards }));
      const brokenI = await brokenImages();
      ok('⑧ 앨범 이미지 깨짐 0', brokenI.length === 0, JSON.stringify(brokenI));
      await shot(page, '12-album-teacher');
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
      const w2 = stR.data.works.find((x) => x.jobId === 'teacher');
      if (w2) workId = w2.id;
      ok('⑨ 백업 내보내기 → 새 브라우저에서 불러오기 — 교사 작품·건물·크루가 그대로 복원됐다', impRes.ok && !!w2 && w2.payload?.hero === 'dragon' && w2.payload?.cover === 'pastel' && stR.data.buildings.some((b) => b.jobId === 'teacher') && stR.data.residents.some((r) => r.jobId === 'teacher' && r.name === '초롱'), JSON.stringify({ imp: impRes.ok, errs: impRes.errors, work: w2 && { title: w2.title, stickers: w2.payload?.stickers?.length } }));
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      await tap(page, '[data-testid=album-filter-teacher]');
      await sleep(350);
      const cards = await page.locator('.work-card').count();
      ok('⑨ 재접속 후 앨범에 교사 동화책이 남아 있다', cards >= 1, `cards=${cards}`);
      await shot(page, '13-reload-album-teacher');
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
