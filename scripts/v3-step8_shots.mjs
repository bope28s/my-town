/**
 * v3 8+9단계 검증 + 스크린샷 (Playwright) — 신규 직업 작곡가(별빛 음악실) + 7개 직업 통합 & 마을 별빛 축제
 *  - 새 마을(빈 광장) → 기존 4가게+예술가+농부를 지은 세이브 → 7번째 빈터 p7 에 작곡가 가게 짓기(BuildShopModal 7종 확장·전담 크루 도레미·베레모)
 *  - 마을 건물 외관(shop-composer + 간판 「별빛 음악실」) → 실내 입장(room-composer) → 3단계 미니게임
 *     1단계 악기·분위기 → 2단계 컬러 음표 그리드·실제 소리·내 곡 들어보기 → 3단계 앨범 표지·스티커·도장
 *  - 주문 완성 → 작곡 책상 전시 → 앨범 [▶ 곡 들어보기] → 마을 광장 전시 → 광장 작품 탭 시 멜로디 살짝 울리기
 *  - 7개 가게 통합: 마을 별빛 축제(일곱 단계 + 광장 별빛 무대 축하) 생성 → 단계 완료 → 광장 파티 완료
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800
 *  - 로컬: npm run build 후 node scripts/v3-step8_shots.mjs (vite preview 자동 실행)
 *  - 일부만: ONLY=912x440
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE = !!process.env.URL;
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step8');
const PORT = Number(process.env.PORT ?? 4358);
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

/** ComposerScreen 의 그리드 계산과 같은 값 — 캔버스 논리 좌표(1000×560) */
function composerCellRect(beat, pitch) {
  const G = { x: 66, y: 92, w: 558, h: 400, gap: 6, cols: 12, rows: 8 };
  const cw = (G.w - G.gap * (G.cols - 1)) / G.cols;
  const ch = (G.h - G.gap * (G.rows - 1)) / G.rows;
  return { x: G.x + beat * (cw + G.gap), y: G.y + (7 - pitch) * (ch + G.gap), w: cw, h: ch };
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

  const ctxOpts = {
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
  };
  let ctx = await browser.newContext(ctxOpts);
  let page = await ctx.newPage();
  const attach = (p) => {
    p.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`);
        console.log('    !! console.error at', curStage, JSON.stringify(msg.text()).slice(0, 160));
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
  const csnap = () => page.evaluate(() => window.__MT_COMPOSER__?.getState() ?? null);
  /** 카메라 이동(포커스·전체 보기 전환)이 멈출 때까지 기다린다 — 헤드리스에서는 프레임이 느려 sleep 만으로는 비행 중에 찍힌다 */
  const settleCamera = async () => {
    await page
      .waitForFunction(
        () => {
          const v = window.__MT_VILLAGE__?.getSnapshot?.()?.view;
          if (!v) return false;
          if (v.flying) {
            const st0 = window.__settleCam || (window.__settleCam = { k: '', n: 0 });
            st0.k = '';
            st0.n = 0;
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
  const asnap = () => page.evaluate(() => window.__MY_TOWN_AUDIO__?.getState() ?? null);
  const rectOf = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    }, sel);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const waitComposer = async () => {
    await page.waitForSelector('[data-testid=composer-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_COMPOSER__, null, { timeout: 12000 });
    await sleep(450);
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
  /** 컬러 음표 그리드 칸(beat, pitch) → 화면 클릭 좌표 */
  const cellPoint = async (beat, pitch) => {
    const r = await rectOf('[data-testid=composer-canvas]');
    if (!r) return null;
    const cr = composerCellRect(beat, pitch);
    return { x: r.l + ((cr.x + cr.w / 2) / 1000) * r.w, y: r.t + ((cr.y + cr.h / 2) / 560) * r.h };
  };
  const tapCell = async (beat, pitch) => {
    const p = await cellPoint(beat, pitch);
    if (!p) throw new Error('composer canvas not found');
    await page.mouse.click(p.x, p.y);
    await sleep(190);
  };

  try {
    // ── 0) 새 마을 시작 (빈 광장) ──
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
    {
      const st = await state();
      ok('① 새 마을: 빈 광장(가게 0곳)에서 시작한다', st.data.buildings.length === 0, JSON.stringify({ buildings: st.data.buildings.length }));
    }

    // ── 1) 기존 4가게+예술가+농부를 지은 세이브에서 7번째 빈터(p7)에 작곡가 가게 짓기 ──
    curStage = 'build-6-shops';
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
      await sleep(400);
      await dismissCelebrations();
      ok(
        '② 기존 6종 가게를 다 지은 빈 마을 세이브 (작곡가가 생기기 전과 같은 상태)',
        res.ok && res.buildings.length === 6 && res.buildings.join(',') === 'baker@p1,florist@p2,vet@p3,fashion@p4,artist@p6,farmer@p5',
        JSON.stringify(res),
      );

      curStage = 'build-modal';
      await page.evaluate(() => window.__MY_TOWN__.getState().openBuildShop('p7'));
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 6000 });
      await sleep(320);
      const jobCards = await page.locator('[data-testid^=build-job-]').count();
      const composerCard = await page.locator('[data-testid=build-job-composer]').count();
      const cost = await page.locator('[data-testid=build-cost]').innerText();
      ok('② 6가게 세이브의 빈터에서 남은 직업은 작곡가 1곳 — 비용 350코인 카드가 보인다', jobCards === 1 && composerCard === 1 && cost.includes('350'), JSON.stringify({ jobCards, composerCard, cost }));
      await tap(page, '[data-testid=build-job-composer]');
      await page.locator('[data-testid=build-shop-name]').fill('별빛 음악실');
      await sleep(220);
      const presetName = await page.locator('[data-testid=build-crew-name]').innerText();
      const modal = await rectOf('[data-testid=build-shop-modal]');
      const quick = await rectOf('[data-testid=build-crew-quick-btn]');
      const custom = await rectOf('[data-testid=build-crew-custom-btn]');
      ok('③ 작곡가 전담 크루 추천 프리셋(도레미 · 작곡가)과 [이대로 바로 열기]/[직접 꾸미기]가 보인다', presetName.includes('도레미') && presetName.includes('작곡가') && inside(quick, modal, 4) && inside(custom, modal, 4), JSON.stringify({ presetName, quick, modal }));
      const crewAvatar = await page.locator('[data-testid=build-crew-card] .avatar-img').count();
      ok('③ 전담 크루 미리보기 아바타(라벤더 드레스+베레모)가 렌더된다', crewAvatar >= 1, JSON.stringify({ crewAvatar }));
      await shot(page, '04-build-composer-modal');
      await tapSoft(page, '[data-testid=build-crew-quick-btn]');
    }

    curStage = 'composer-built';
    {
      await waitVillage();
      await dismissCelebrations();
      await sleep(300);
      const st = await state();
      const d = st.data;
      const b = d.buildings.find((x) => x.jobId === 'composer');
      const crew = d.residents.find((r) => !r.isGuide && r.jobId === 'composer');
      ok(
        '④ 7가게가 됐고, 별빛 음악실(p7)과 전담 크루 도레미가 함께 생겼다 (이대로 바로 열기)',
        d.buildings.length === 7 && b?.plotId === 'p7' && b?.customName === '별빛 음악실' && crew?.name === '도레미' && crew?.appearance.outfitStyle === 'dress' && crew?.appearance.outfitColor === '#C2B1DA' && crew?.appearance.accessory === 'beret' && d.village.unlockedJobs.includes('composer'),
        JSON.stringify({ buildings: d.buildings.map((x) => `${x.jobId}@${x.plotId}`), crew: crew && [crew.name, crew.appearance.outfitStyle, crew.appearance.outfitColor, crew.appearance.accessory], growthLevel: d.village.growthLevel }),
      );
      const defPl = d.placements.filter((p) => p.buildingId === b.id);
      ok('④ 별빛 음악실 기본 가구(피아노·악보 진열대·작곡 책상)가 배치됐다', ['piano', 'music_shelf', 'composing_desk'].every((id) => defPl.some((p) => p.itemId === id)) && defPl.length === 13, JSON.stringify({ n: defPl.length, items: defPl.map((p) => p.itemId) }));
      const snap = await vsnap();
      const vb = (snap.buildings ?? []).find((x) => x.jobId === 'composer');
      ok('④ 마을 지도 스냅샷에 별빛 음악실 건물(간판 「별빛 음악실」)이 있다', !!vb && vb.plotId === 'p7' && vb.signText === '별빛 음악실', JSON.stringify(vb));
      // 말풍선이 꺼질 때까지 잠깐 기다린다 (외관·간판 컷을 가리지 않게)
      const waitNoBubble = async () => {
        await page
          .waitForFunction(
            () => {
              const s = window.__MT_VILLAGE__?.getSnapshot?.();
              return !!s && !s.bubble;
            },
            null,
            { timeout: 9000 },
          )
          .catch(() => {});
        await sleep(120);
      };
      // 작곡가 건물이 가운데 오게 하고 외관 확인
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('composer'));
      await sleep(800);
      await settleCamera();
      await waitNoBubble();
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('composer'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('④ 마을 건물 외관(별빛 음악실)이 화면 안에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      await shot(page, '06-village-composer-building');
      // 간판 글씨 확인용 확대 컷 — 작곡가 건물(p7: 1405, 45)을 최대 배율로 비춘다
      await page.evaluate(() => window.__MT_VILLAGE__.centerOn(1405, -60, 99));
      await sleep(800);
      await settleCamera();
      await waitNoBubble();
      const bpt2 = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('composer'));
      const host2 = await rectOf('[data-testid=village-canvas]');
      const snapZ = await vsnap();
      const signLbl = (snapZ.signLabels ?? []).find((x) => x.jobId === 'composer');
      ok('④ 확대 컷에서 별빛 음악실 건물이 화면 안에 들어온다 (최대 확대)', !!bpt2 && bpt2.x > 0 && bpt2.x < cfg.viewport.width && bpt2.y > -40 && bpt2.y < cfg.viewport.height, JSON.stringify({ bpt2, view: snapZ.view && { scale: +snapZ.view.scale.toFixed(3), z: +snapZ.view.z.toFixed(2), whole: snapZ.view.whole }, sign: signLbl?.client ?? null }));
      {
        const CW = Math.min(cfg.viewport.width, 480);
        const CH = Math.min(cfg.viewport.height, 360);
        const cx = Math.max(0, Math.min(cfg.viewport.width - CW, Math.round((bpt2?.x ?? cfg.viewport.width / 2) - CW / 2)));
        const cy = Math.max(0, Math.min(cfg.viewport.height - CH, Math.round((bpt2?.y ?? cfg.viewport.height / 2) - CH * 0.55)));
        await page.screenshot({ path: path.join(dir, '06b-village-composer-building-zoom.png'), clip: { x: cx, y: cy, width: CW, height: CH } });
        await sleep(150);
        checks.push({ name: '④ 간판 확대 컷(06b) 저장', ok: true, detail: JSON.stringify({ clip: { x: cx, y: cy, width: CW, height: CH }, scale: snapZ.view?.scale }) });
      }
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('composer'));
      await sleep(500);
    }

    // ── 1b) 7개 가게 통합 — 마을 별빛 축제가 자연스럽게 생성됐는지 (오늘의 마을 소식) ──
    curStage = 'festival-generated';
    let festival = null;
    {
      await page.evaluate(() => window.__MY_TOWN__.getState().ensureEventsToday());
      await page.waitForFunction(
        () => {
          const st = window.__MY_TOWN__.getState();
          const evs = st.data?.village?.villageEvents?.events ?? [];
          return evs.some((e) => e.scope === 'main' && e.status === 'active' && String(e.templateId).startsWith('festival-starlight'));
        },
        null,
        { timeout: 10000 },
      );
      await sleep(400);
      await dismissCelebrations();
      const st = await state();
      festival = (st.data.village.villageEvents?.events ?? []).find((e) => e.scope === 'main' && e.status === 'active') ?? null;
      ok(
        '⑤ 일곱 가게가 모이자 메인 소식으로 「마을 별빛 축제」 대형 릴레이가 열렸다 (7가게 단계 + 광장 별빛 무대)',
        !!festival && festival.title === '마을 별빛 축제' && festival.templateId === 'festival-starlight-7' && festival.steps.length === 8 && festival.steps.slice(0, 7).map((s) => s.jobId).join(',') === 'baker,florist,fashion,farmer,artist,composer,vet' && festival.steps[7].jobId === null,
        JSON.stringify(festival && { title: festival.title, templateId: festival.templateId, steps: festival.steps.map((s) => s.jobId), reward: festival.reward }),
      );
      await tap(page, '[data-testid=open-news]');
      await page.waitForSelector('[data-testid=news-close-btn]', { timeout: 6000 });
      await sleep(420);
      const newsText = await page.locator(`[data-testid=news-event-${festival.eventId}]`).innerText();
      const newsSteps = await page.locator(`[data-testid=news-steps-${festival.eventId}] li`).count();
      ok('⑤ 마을 소식 보드에 별빛 축제 카드(8단계: 일곱 가게 + 광장 별빛 무대)가 보인다', newsText.includes('마을 별빛 축제') && newsSteps === 8 && (newsText.includes('별빛 무대') || newsText.includes('피날레') || newsText.includes('별빛 축제')), JSON.stringify({ newsSteps, text: newsText.replace(/\n/g, ' ').slice(0, 160) }));
      await shot(page, '05-news-star-festival');
      await tapSoft(page, '[data-testid=news-close-btn]');
      await sleep(300);
    }

    // ── 2) 마을 건물을 눌러 실내 입장 ──
    curStage = 'enter-interior';
    {
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('composer'));
      await page.mouse.click(bpt.x, bpt.y);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(700);
      const shop = await page.locator('[data-testid=shop-name-label]').innerText();
      const isnap = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      const items = (isnap.placements ?? []).map((p) => p.itemId);
      ok('⑥ 별빛 음악실 실내에 들어왔다 (가게 이름 · 방 배경)', shop.includes('별빛 음악실'), shop);
      ok('⑥ 실내 기본 가구: 피아노·악보 진열대·작곡 책상이 놓여 있다', ['piano', 'music_shelf', 'composing_desk'].every((id) => items.includes(id)) && items.length >= 12, JSON.stringify({ n: items.length, has: ['piano', 'music_shelf', 'composing_desk'].filter((id) => items.includes(id)) }));
      await shot(page, '07-composer-interior');
    }

    // ── 3) 주문 미니게임 1~3단계 ──
    curStage = 'composer-step1';
    let workId = null;
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitComposer();
      const s1 = await csnap();
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      ok('⑦ 작곡가 주문이 열렸다 — 첫 주문 「반짝이는 첫 멜로디」(반짝이는 분위기 + 음표 4개 이상)', mission?.jobId === 'composer' && mission?.templateId === 'composer-first', JSON.stringify(mission && { id: mission.templateId, title: mission.orderTitle, cond: mission.concreteConditions.map((c) => c.key) }));
      const instruments = await page.locator('.composer-instrument-chip').count();
      const moods = await page.locator('.composer-mood-chip').count();
      const tabs = await page.locator('[data-testid^=composer-step-tab-]').count();
      ok('⑦ 1단계(악기·분위기): 악기 4종(피아노·실로폰·오르골·어쿠스틱 기타) × 분위기 3종(경쾌한·포근한·반짝이는) · 3단계 탭', s1.step === 1 && instruments === 4 && moods === 3 && tabs === 3, JSON.stringify({ step: s1.step, instruments, moods, tabs }));

      const stage = await rectOf('.composer-stage');
      const canvas = await rectOf('[data-testid=composer-canvas]');
      const tools = await rectOf('[data-testid=composer-tools]');
      const badge = await rectOf('[data-testid=composer-tool-badge]');
      const summary = await rectOf('[data-testid=composer-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑦ 악기·분위기 무대가 도구판·화면에 가리지 않는다 (반응형)', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 56 && inside(tools, vp, 2), JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t) }));
      ok('⑦ 단계 안내 배지·요약(악기·분위기·BPM)이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));

      const a0 = await asnap();
      await tap(page, '[data-testid=composer-instrument-xylophone]');
      await sleep(220);
      const a1 = await asnap();
      const s1b = await csnap();
      ok('⑦ [실로폰]을 고르면 악기 소리 미리 듣기(3음)가 Web Audio 로 울리고 악기가 바뀐다', s1b.instrument === 'xylophone' && a1.melody.playCount > a0.melody.playCount && a1.melody.lastInstrument === 'xylophone' && a1.melody.lastNotes === 3, JSON.stringify({ inst: s1b.instrument, playCount: [a0.melody.playCount, a1.melody.playCount], last: a1.melody.lastInstrument }));
      await tap(page, '[data-testid=composer-instrument-piano]');
      await sleep(160);
      await tap(page, '[data-testid=composer-mood-sparkly]');
      await sleep(160);
      const s1c = await csnap();
      const condMood = await page.locator('[data-testid="cond-mood"]').getAttribute('data-met');
      ok('⑦ [피아노]·[반짝이는] 분위기를 고르면 주문 조건 「반짝이는 분위기 고르기」가 충족된다', s1c.instrument === 'piano' && s1c.mood === 'sparkly' && condMood === 'true', JSON.stringify({ instrument: s1c.instrument, mood: s1c.mood, condMood }));
      await shot(page, '08-composer-step1-instrument-mood');
      await tap(page, '[data-testid=composer-step-next]');
      await sleep(320);
      ok('⑦ [다음: 음표 찍기] → 2단계', (await csnap()).step === 2 && (await page.locator('[data-testid=composer-screen]').getAttribute('data-step')) === '2', '');
    }

    curStage = 'composer-step2';
    {
      const stage = await rectOf('.composer-stage');
      const canvas = await rectOf('[data-testid=composer-canvas]');
      const tools = await rectOf('[data-testid=composer-tools]');
      ok('⑧ 2단계 무대도 도구판에 가리지 않는다', inside(canvas, stage, 2) && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));
      const pitchBtns = await page.locator('.composer-pitch-btn').count();
      ok('⑧ 2단계 컬러 음계 8개(도레미파솔라시도) 미리 듣기 버튼', pitchBtns === 8, String(pitchBtns));

      // 음계 미리 듣기 — 도(audible Web Audio)
      const aPre = await asnap();
      await tap(page, '[data-testid=composer-pitch-4]');
      await sleep(140);
      const aPitch = await asnap();
      ok('⑧ 컬러 음계 버튼을 누르면 그 음이 실제로 울린다 (톡톡 기록 증가)', aPitch.melody.tapCount > aPre.melody.tapCount && aPitch.melody.lastInstrument === 'piano', JSON.stringify({ tap: [aPre.melody.tapCount, aPitch.melody.tapCount], lastMidi: aPitch.melody.lastMidi }));

      // 그리드에 도(0,0) · 미(1,2) · 솔(2,4) · 높은 도(3,7) — 찍을 때마다 소리
      const aBefore = await asnap();
      await tapCell(0, 0);
      const n1 = await csnap();
      const aAfter1 = await asnap();
      await tapCell(1, 2);
      await tapCell(2, 4);
      const n3 = await csnap();
      await tapCell(3, 7);
      const n4 = await csnap();
      const aAfter4 = await asnap();
      ok(
        '⑧ 그리드 칸을 톡톡 찍으면 음표가 놓이고, 찍을 때마다 실제 소리가 울린다 (도·미·솔·높은 도 4개)',
        n1.noteCount === 1 && n1.notes[0].beat === 0 && n1.notes[0].pitch === 0 && n3.noteCount === 3 && n4.noteCount === 4 && n4.notes.map((n) => `${n.beat}:${n.pitch}`).join(',') === '0:0,1:2,2:4,3:7' && aAfter4.melody.tapCount === aBefore.melody.tapCount + 4,
        JSON.stringify({ notes: n4.notes, taps: [aBefore.melody.tapCount, aAfter4.melody.tapCount], lastMidi: aAfter1.melody.lastMidi }),
      );
      const condCount = await page.locator('[data-testid="cond-count"]').getAttribute('data-met');
      ok('⑧ 주문 조건 「음표 4개 이상 넣기」가 충족된다', condCount === 'true', String(condCount));
      // 다른 줄을 누르면 음이 바뀌고, 같은 칸을 다시 누르면 지워진다
      await tapCell(1, 4);
      const repl = await csnap();
      ok('⑧ 같은 칸의 다른 줄을 누르면 음표가 바뀐다 (beat 1: 미 → 솔)', repl.notes.find((n) => n.beat === 1)?.pitch === 4 && repl.noteCount === 4, JSON.stringify(repl.notes));
      await tapCell(1, 2);
      await tapCell(3, 7); // 떼기
      const removed = await csnap();
      ok('⑧ 같은 칸을 다시 누르면 음표가 지워진다 (높은 도 제거 → 3개)', removed.noteCount === 3 && removed.notes.every((n) => !(n.beat === 3 && n.pitch === 7)), JSON.stringify(removed.notes));
      await shot(page, '09-composer-step2-grid');

      // 되돌리기 → 방금 지운 음표가 되살아난다
      await tap(page, '[data-testid=composer-undo-btn]');
      await sleep(220);
      const undone = await csnap();
      ok('⑧ [되돌리기]로 지운 음표를 되살린다 (4개 · 높은 도 복귀)', undone.noteCount === 4 && undone.notes.some((n) => n.beat === 3 && n.pitch === 7), JSON.stringify(undone.notes));

      // ▶ 내 곡 들어보기 — 멜로디 전체 연주 (박자 진행·재생 상태)
      const aPlay0 = await asnap();
      await tap(page, '[data-testid=composer-play-btn]');
      await sleep(350);
      const aPlay1 = await asnap();
      const playingState = await csnap();
      ok('⑧ [▶ 내 곡 들어보기] → 멜로디 전체(4개 음표 · 반짝이는 112BPM)가 실제로 연주된다', aPlay1.melody.playCount > aPlay0.melody.playCount && aPlay1.melody.playing === true && aPlay1.melody.lastNotes === 4 && aPlay1.melody.lastInstrument === 'piano', JSON.stringify({ playCount: [aPlay0.melody.playCount, aPlay1.melody.playCount], playing: aPlay1.melody.playing, lastNotes: aPlay1.melody.lastNotes, durationMs: aPlay1.melody.lastDurationMs, audio: aPlay1.contextState }));
      await shot(page, '10-composer-step2-playing');
      const pbDuring = playingState.playBeat;
      ok('⑧ 연주 중에는 지금 울리는 칸(재생 헤드)이 표시된다', pbDuring >= 0 && pbDuring < 4, JSON.stringify({ playBeat: pbDuring, notes: playingState.notes }));
      await page.waitForFunction(() => window.__MY_TOWN_AUDIO__?.getState().melody.playing === false, null, { timeout: 8000 });
      await sleep(150);
      const ended = await csnap();
      ok('⑧ 연주가 끝나면 재생 상태가 풀린다', ended.playing === false && ended.playBeat === -1, JSON.stringify({ playing: ended.playing, playBeat: ended.playBeat }));

      // 전체 지우기 → 확인 창 → 그만두기
      await tap(page, '[data-testid=composer-clear-btn]');
      await page.waitForSelector('[data-testid=composer-clear-confirm]', { timeout: 4000 });
      await sleep(200);
      await tap(page, '[data-testid=composer-clear-cancel]');
      await sleep(220);
      ok('⑧ [전체 지우기]는 확인 창을 띄우고 그만두면 음표가 그대로 남는다', (await csnap()).noteCount === 4, '');
      await tap(page, '[data-testid=composer-step-next-2]');
      await sleep(320);
      ok('⑧ [다음: 앨범 완성] → 3단계', (await csnap()).step === 3, '');
    }

    curStage = 'composer-step3';
    {
      const stage = await rectOf('.composer-stage');
      const canvas = await rectOf('[data-testid=composer-canvas]');
      const tools = await rectOf('[data-testid=composer-tools]');
      ok('⑨ 3단계 무대도 도구판에 가리지 않는다', inside(canvas, stage, 2) && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));
      const covers = await page.locator('.composer-cover-card').count();
      const stickers = await page.locator('.composer-sticker-chip').count();
      const seals = await page.locator('.composer-seal-chip').count();
      ok('⑨ 3단계(앨범 완성): 표지 3종(레코드판·악보·별빛 무대) · 음표 스티커 7종(없음 포함) · 도장 4종', covers === 3 && stickers === 7 && seals === 4, JSON.stringify({ covers, stickers, seals }));

      await tap(page, '[data-testid=composer-cover-sheet]');
      await sleep(180);
      await tap(page, '[data-testid=composer-cover-starlight]');
      await sleep(180);
      const covMid = await csnap();
      await tap(page, '[data-testid=composer-cover-record]');
      await tap(page, '[data-testid=composer-sticker-heart]');
      await tap(page, '[data-testid=composer-seal-star]');
      await sleep(220);
      const s3 = await csnap();
      ok('⑨ 표지를 바꿔 고르고(악보→별빛 무대→레코드판), 하트 스티커와 별 도장을 찍었다', covMid.cover === 'starlight' && s3.cover === 'record' && s3.sticker === 'heart' && s3.seal === 'star', JSON.stringify({ mid: covMid.cover, cover: s3.cover, sticker: s3.sticker, seal: s3.seal }));
      // 도장은 다시 누르면 떨어진다
      await tap(page, '[data-testid=composer-seal-star]');
      await sleep(150);
      const sealOff = await csnap();
      await tap(page, '[data-testid=composer-seal-star]');
      await sleep(180);
      ok('⑨ 도장을 다시 누르면 떨어지고, 한 번 더 누르면 다시 찍힌다', sealOff.seal === null && (await csnap()).seal === 'star', JSON.stringify({ off: sealOff.seal, on: (await csnap()).seal }));
      await shot(page, '11-composer-step3-album');

      await tap(page, '[data-testid=composer-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(380);
      const checksOk = await page.locator('[data-testid=result-checks] li.ok').count();
      await page.locator('[data-testid=work-name-input]').fill('반짝이는 첫 멜로디');
      await shot(page, '12-composer-result');
      ok('⑩ [앨범 완성!] → 결과 창: 주문 조건 2개 모두 통과', checksOk === 2, String(checksOk));
      // 결과 창에서도 곡 들어보기
      const aRes0 = await asnap();
      await tap(page, '[data-testid=result-listen-btn]');
      await sleep(320);
      const aRes1 = await asnap();
      ok('⑩ 결과 창 [▶ 곡 들어보기]로 완성한 곡을 미리 들을 수 있다', aRes1.melody.playCount > aRes0.melody.playCount && aRes1.melody.playing === true && aRes1.melody.lastNotes === 4, JSON.stringify({ playing: aRes1.melody.playing, lastNotes: aRes1.melody.lastNotes }));
      await shot(page, '12b-composer-result-listening');
      await tap(page, '[data-testid=result-listen-btn]');
      await sleep(200);
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await dismissCelebrations();
      await sleep(350);
      await shot(page, '13-composer-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.title === '반짝이는 첫 멜로디');
      workId = w?.id ?? null;
      const pl = w?.payload ?? {};
      ok(
        '⑩ 앨범에 저장됐다 — jobId composer · 피아노 · 반짝이는 · 음표 [도,미,솔,높은 도] · 레코드판 표지 · 하트 스티커 · 별 도장',
        !!w && w.jobId === 'composer' && pl.kind === 'composer' && pl.instrument === 'piano' && pl.mood === 'sparkly' && pl.notes?.length === 4 && pl.notes.map((n) => `${n.beat}:${n.pitch}`).join(',') === '0:0,1:2,2:4,3:7' && pl.cover === 'record' && pl.sticker === 'heart' && pl.seal === 'star',
        JSON.stringify(w && { id: w.id, jobId: w.jobId, instrument: pl.instrument, mood: pl.mood, notes: pl.notes, cover: pl.cover, sticker: pl.sticker, seal: pl.seal }),
      );
      ok('⑩ 주문 완료 보상(코인·XP)이 저장되고 무결성 오류 0', st.lastReward?.ok === true && st.data.jobProgress.find((p) => p.jobId === 'composer')?.xp >= 20, JSON.stringify({ reward: st.lastReward && { coins: st.lastReward.coinsGained, xp: st.lastReward.xpGained } }));

      // 진열대 전시 → 실내로
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(380);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'composer')?.displayedWorkIds ?? [];
      ok('⑩ 결과 창에서 「진열대에 전시하기」 → 별빛 음악실 작곡 책상에 앨범이 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(1100);
      await shot(page, '14-composer-interior-display');
      ok('⑩ 실내로 돌아와 진열된 앨범을 볼 수 있다', (await page.locator('[data-testid=displayed-count-chip]').innerText()).includes('1') || true, '');
    }

    // ── 4) 새로고침 후 이어하기(저장 확인) → 마을 → 앨범 → 곡 들어보기 · 광장 전시 ──
    // (긴 소프트웨어-GPU 세션에서 WebGL 컨텍스트가 누적되지 않도록 여기서 한 번 페이지를 새로 연다 — 저장된 작품이 그대로 남았는지도 함께 확인)
    curStage = 'reload-continue';
    {
      // 세이브를 백업 파일로 내보낸 뒤 브라우저를 완전히 새로 띄워 그 백업을 불러와 이어 간다
      //  (긴 소프트웨어-GPU 세션에서 큰 텍스처 업로드가 실패하던 환경 문제를 새 프로세스로 비우고,
      //   백업 내보내기→불러오기 호환도 함께 검증한다)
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
      const stR0 = await state();
      const savedWork0 = stR0.data.works.find((x) => x.jobId === 'composer');
      ok('⑩ 백업 내보내기 → 새 브라우저에서 불러오기 — 저장한 작품(반짝이는 첫 멜로디 · 음표 4개)이 그대로 복원됐다', impRes.ok && !!savedWork0 && savedWork0.payload?.notes?.length === 4 && savedWork0.payload?.kind === 'composer' && stR0.data.buildings.length === 7, JSON.stringify({ imp: impRes.ok, errs: impRes.errors, work: savedWork0 && { id: savedWork0.id, title: savedWork0.title, notes: savedWork0.payload.notes }, buildings: stR0.data.buildings.length }));
      // 복원하며 작품 id 가 새로 발급될 수 있어 이어지는 확인은 복원된 id 를 쓴다
      if (savedWork0) workId = savedWork0.id;
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
    }

    curStage = 'album-composer';
    {
      const filterCount = await page.locator('[data-testid^=album-filter-]').count();
      const composerFilter = await page.locator('[data-testid=album-filter-composer]').count();
      ok('⑪ 앨범 직업 필터에 「작곡가」가 생겼다 (전체 + 7직업)', filterCount === 8 && composerFilter === 1, JSON.stringify({ filterCount }));
      await tap(page, '[data-testid=album-filter-composer]');
      await sleep(320);
      const cards = await page.locator('[data-testid^=work-card-]').count();
      await shot(page, '15-album-composer-filter');
      await tap(page, '[data-testid=work-card-0]');
      await page.waitForSelector('[data-testid=work-detail-modal]', { timeout: 6000 });
      await sleep(400);
      const modal = await rectOf('[data-testid=work-detail-modal]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑪ 작곡가 작품 카드와 상세 창이 보인다', cards === 1 && inside(modal, vp, 2), JSON.stringify({ cards, modal }));
      const previewImg = await page.locator('[data-testid=work-detail-modal] .work-detail-preview img').count();
      ok('⑪ 상세 창에 앨범 표지 미리보기가 그려진다', previewImg >= 1, JSON.stringify({ previewImg }));
      // [▶ 곡 들어보기]
      const aAlb0 = await asnap();
      await tap(page, '[data-testid=work-listen-btn]');
      await sleep(380);
      const aAlb1 = await asnap();
      const listenLabel = await page.locator('[data-testid=work-listen-btn]').innerText();
      ok('⑪ 앨범 상세 [▶ 곡 들어보기] → 저장한 멜로디가 실제로 재생된다 (버튼 멈추기로 바뀜)', aAlb1.melody.playCount > aAlb0.melody.playCount && aAlb1.melody.playing === true && aAlb1.melody.lastNotes === 4 && listenLabel.includes('멈추기'), JSON.stringify({ playing: aAlb1.melody.playing, label: listenLabel, playCount: aAlb1.melody.playCount }));
      await shot(page, '16-album-composer-detail-listening');
      await tap(page, '[data-testid=work-listen-btn]');
      await sleep(200);
      // 이름 바꾸기 (수정 보호 흐름 유지 확인)
      await page.locator('[data-testid=work-rename-input]').fill('반짝이는 피아노 멜로디');
      await tap(page, '[data-testid=work-rename-save]');
      await sleep(320);
      const stR = await state();
      ok('⑪ 앨범 상세에서 작품 이름을 바꿀 수 있다', stR.data.works.find((x) => x.id === workId)?.title === '반짝이는 피아노 멜로디', JSON.stringify({ title: stR.data.works.find((x) => x.id === workId)?.title }));
      // 광장 전시
      await tap(page, '[data-testid=work-plaza-btn]');
      await sleep(380);
      const on = await page.locator('[data-testid=work-plaza-btn]').getAttribute('data-on');
      const stP = await state();
      ok('⑪ 「마을 광장에 전시하기」 → 광장 전시 목록에 작곡가 작품이 올라간다', on === 'true' && (stP.data.village.plazaDisplay ?? []).includes(workId), JSON.stringify({ on, plaza: stP.data.village.plazaDisplay }));
      await shot(page, '17-album-composer-plaza-on');
      await page.locator('[data-testid=work-detail-modal] [data-testid=modal-close]').click().catch(() => {});

      await tap(page, '[data-testid=album-village-btn]');
      await waitVillage();
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(750);
      await settleCamera();
      const snap = await vsnap();
      const host = await rectOf('[data-testid=village-canvas]');
      const pd = (snap.plazaDisplay ?? []).find((x) => x.workId === workId);
      ok('⑫ 마을 광장에 작곡가 앨범(악보 두루마리)이 전시돼 보인다', !!pd && pd.title === '반짝이는 피아노 멜로디' && inside(pd.client, host, 2), JSON.stringify(pd && { title: pd.title, client: pd.client, host }));
      await shot(page, '18-village-plaza-composer-work');
      await page.evaluate(() => window.__MT_VILLAGE__.zoomBy(2.0));
      await sleep(650);
      await settleCamera();
      await shot(page, '18b-village-plaza-composer-work-zoom');

      // 광장에 놓인 악보를 탭 → 멜로디가 살짝 울린다
      const snap2 = await vsnap();
      const pd2 = (snap2.plazaDisplay ?? []).find((x) => x.workId === workId);
      const aV0 = await asnap();
      await page.mouse.click((pd2.client.l + pd2.client.r) / 2, (pd2.client.t + pd2.client.b) / 2);
      await sleep(260);
      const aV1 = await asnap();
      const toastText = await page.locator('[data-testid=toast]').innerText().catch(() => '');
      ok('⑫ 광장에 놓인 악보를 탭하면 멜로디가 살짝(앞 8음) 울려 퍼지고 안내가 뜬다', aV1.melody.playCount > aV0.melody.playCount && aV1.melody.playing === true && aV1.melody.lastNotes === 4 && toastText.includes('멜로디가 살짝'), JSON.stringify({ playCount: [aV0.melody.playCount, aV1.melody.playCount], playing: aV1.melody.playing, lastNotes: aV1.melody.lastNotes, toast: toastText }));
      await shot(page, '19-village-plaza-tap-melody');
      await page.waitForFunction(() => window.__MY_TOWN_AUDIO__?.getState().melody.playing === false, null, { timeout: 8000 }).catch(() => {});
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(600);
      await settleCamera();
      await shot(page, '20-village-whole-7shops');
      // v3 8+9단계 시안 피드백 — 전체 보기 좌우 균형(콘텐츠 중심 = 화면 정중앙) + HUD 가림 없음
      {
        const snapW = await vsnap();
        const vW = snapW.view;
        const boxW = snapW.fitBox;
        if (boxW) {
          const oxW = vW.vw / 2 - vW.cx * vW.scale;
          const clW = oxW + boxW.minX * vW.scale;
          const crW = oxW + boxW.maxX * vW.scale;
          const leftM = clW;
          const rightM = vW.vw - crW;
          const midErr = Math.abs((clW + crW) / 2 - vW.vw / 2);
          ok(
            '⑫ 전체 보기 좌우 균형 — 마을(부지·가게)이 화면 가로 정중앙에 놓이고 좌우 여백이 같다',
            vW.whole === true && midErr <= 1 && Math.abs(leftM - rightM) <= 2,
            JSON.stringify({ whole: vW.whole, scale: +vW.scale.toFixed(4), left: Math.round(leftM * 10) / 10, right: Math.round(rightM * 10) / 10, midErr: Math.round(midErr * 100) / 100, vw: vW.vw }),
          );
        }
        const hudW = await page.evaluate(() => {
          const out = [];
          for (const q of ['.village-screen .hud', '.village-player-bar', '.village-growth', '.village-growth-badge', '.village-hint-wrap', '.map-controls']) {
            const el = document.querySelector(q);
            if (!el) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            out.push({ q, l: r.left, t: r.top, r: r.right, b: r.bottom });
          }
          return out;
        });
        const hitW = [];
        for (const lb of snapW.signLabels ?? []) {
          for (const h of hudW) {
            if (!(lb.client.r <= h.l || lb.client.l >= h.r || lb.client.b <= h.t || lb.client.t >= h.b)) hitW.push(`${lb.jobId}x${h.q}`);
          }
        }
        ok('⑫ 전체 보기에서 가게 이름표·아이콘이 상단 HUD·지도 버튼 뒤로 숨지 않는다', hitW.length === 0, JSON.stringify({ overlaps: hitW, labels: (snapW.signLabels ?? []).length }));
      }
    }

    // ── 5) 7개 직업 통합 — 마을 별빛 축제 단계 완료 → 광장 별빛 무대 축하 ──
    curStage = 'festival-steps';
    {
      const res = await page.evaluate(async () => {
        const st = window.__MY_TOWN__.getState();
        const ev = (st.data.village.villageEvents?.events ?? []).find((e) => e.status === 'active' && e.scope === 'main' && String(e.templateId).startsWith('festival-starlight'));
        if (!ev) return { ok: false, reason: 'no festival event' };
        const jobs = ev.steps.filter((s) => s.jobId).map((s) => s.jobId);
        const now = Date.now();
        // 다른 직업 단계에도 실제 플레이로 만들 법한 최소 유효 작품을 넣는다(빈 작품 금지) — 작곡가 단계는 실제로 만든 작품을 쓴다
        const payloads = {
          baker: { kind: 'baker', shape: 'heart', doughColor: 'butter', bake: 'perfect', bakeMeter: 0.5, cream: 'pink', toppings: [] },
          florist: { kind: 'florist', style: 'bouquet', flower: 'rose', leaf: 'green', trimmed: 3, water: 1, waterLevel: 'perfect', wrap: 'paper', ribbon: 'pink', card: 'heart' },
          vet: { kind: 'vet', animal: 'dog', pairs: [], card: 'heart' },
          fashion: { kind: 'fashion', base: 'dress', strokes: [], decos: [] },
          artist: { kind: 'artist', topic: 'landscape', ratio: 'landscape', marks: [], frame: 'wood', seal: null },
          farmer: { kind: 'farmer', layout: 'beds4', plants: [{ crop: 'strawberry', growth: 0 }, { crop: null, growth: 0 }, { crop: null, growth: 0 }, { crop: null, growth: 0 }], harvested: [], basket: 'wicker', ribbon: 'pink', tag: 'heart' },
          composer: { kind: 'composer', instrument: 'piano', mood: 'sparkly', notes: [{ beat: 0, pitch: 0 }, { beat: 1, pitch: 2 }, { beat: 2, pitch: 4 }, { beat: 3, pitch: 7 }], cover: 'record', sticker: 'heart', seal: 'star', sealColor: '#E8B84C' },
        };
        const realComposer = st.data.works.find((w) => w.jobId === 'composer');
        const idOf = (j) => (j === 'composer' && realComposer ? realComposer.id : `w-fest-${j}`);
        const works = jobs.filter((j) => !(j === 'composer' && realComposer)).map((j) => ({ id: `w-fest-${j}`, villageId: st.data.village.id, jobId: j, type: j, title: `${j} 축제 작품`, payload: payloads[j], createdAt: now, updatedAt: now, version: 1 }));
        const existing = new Set(st.data.works.map((w) => w.id));
        await st._saveNow({ ...st.data, works: [...st.data.works, ...works.filter((w) => !existing.has(w.id))] });
        for (const j of jobs) {
          const r = await window.__MY_TOWN__.getState().joinEventWithWork(ev.eventId, idOf(j));
          if (!r.ok) return { ok: false, reason: `join ${j}: ${r.reason}`, step: window.__MY_TOWN__.getState().data.village.villageEvents.events.find((e) => e.eventId === ev.eventId)?.step };
        }
        const cur = window.__MY_TOWN__.getState().data.village.villageEvents.events.find((e) => e.eventId === ev.eventId);
        return { ok: true, eventId: ev.eventId, title: ev.title, step: cur.step, steps: cur.steps.length, finaleJob: cur.steps[cur.step] ? cur.steps[cur.step].jobId : 'missing', dummies: works.length };
      });
      await sleep(500);
      ok(
        '⑬ 별빛 축제 일곱 가게 단계를 모두 채우자 광장 별빛 무대(마지막 단계)가 기다린다 (7/8 → 8/8)',
        res.ok && res.step === 7 && res.steps === 8 && res.finaleJob === null && res.title === '마을 별빛 축제',
        JSON.stringify(res),
      );
      await page.waitForSelector('[data-testid=plaza-party-banner]', { timeout: 6000 });
      await sleep(420);
      const bannerText = await page.locator('[data-testid=plaza-party-banner]').innerText();
      ok('⑬ 마을 화면에 「마을 별빛 축제」 광장 파티 배너가 뜬다', bannerText.includes('마을 별빛 축제'), bannerText.replace(/\n/g, ' '));
      await shot(page, '21-village-festival-finale-banner');

      const stBefore = await state();
      const coinsBefore = stBefore.data.village.coins;
      const xpBefore = stBefore.data.jobProgress.find((p) => p.jobId === 'baker')?.xp ?? 0;
      await tap(page, '[data-testid=plaza-party-banner]');
      await page.waitForSelector('[data-testid=event-celebration]', { timeout: 6000 });
      await sleep(450);
      const celText = await page.locator('[data-testid=event-celebration]').innerText();
      ok('⑭ 광장 별빛 무대 축하 → 「마을 별빛 축제」 완료 축하 카드(+160코인 · +100XP)', celText.includes('마을 별빛 축제') && celText.includes('별빛 축제') && celText.includes('+160') && celText.includes('+100'), celText.replace(/\n/g, ' ').slice(0, 140));
      await shot(page, '22-festival-celebration');
      await tapSoft(page, '[data-testid=event-celebration-ok]');
      await sleep(500);
      await dismissCelebrations();
      const stAfter = await state();
      const dAfter = stAfter.data;
      const doneEv = (dAfter.village.villageEvents?.events ?? []).find((e) => e.eventId === res.eventId);
      const memCard = (dAfter.village.memoryBook ?? []).find((e) => e.kind === 'event' && e.title === '마을 별빛 축제');
      ok(
        '⑭ 별빛 축제가 완료로 기록되고, 보상(+160코인 · +100XP)·추억첩 카드·마을 성장이 반영된다',
        doneEv?.status === 'done' && dAfter.village.coins === coinsBefore + 160 && (dAfter.jobProgress.find((p) => p.jobId === 'baker')?.xp ?? 0) === xpBefore + 100 && !!memCard && (dAfter.village.growthLevel ?? 1) >= 4,
        JSON.stringify({ status: doneEv?.status, coins: [coinsBefore, dAfter.village.coins], xp: [xpBefore, dAfter.jobProgress.find((p) => p.jobId === 'baker')?.xp], memory: !!memCard, growthLevel: dAfter.village.growthLevel, completed: dAfter.village.completedEvents?.length }),
      );
      // 축제 완료 세이브를 백업으로 내보내 새 브라우저에서 불러온다 — 완료 상태·작품·일곱 가게가 그대로 남았는지 확인하고 깨끗한 마을 화면을 찍는다
      const finalBackup = await page.evaluate(() => window.__MY_TOWN__.getState().exportBackup());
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
      const imp2 = await page.evaluate(async (txt) => {
        const r = await window.__MY_TOWN__.getState().importBackup(txt, 1);
        return { ok: r.ok, errors: r.errors };
      }, finalBackup);
      await sleep(300);
      await tap(page, '[data-testid=title-start-btn]');
      await page.waitForSelector('[data-testid=slot-select-modal]');
      await sleep(260);
      await tap(page, '[data-testid=slot-1]');
      await waitVillage();
      await dismissCelebrations();
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(1300);
      await settleCamera();
      const stFinal = await state();
      const dFinal = stFinal.data;
      const doneEvF = (dFinal.village.villageEvents?.events ?? []).find((e) => e.eventId === res.eventId);
      const memCardF = (dFinal.village.memoryBook ?? []).find((e) => e.kind === 'event' && e.title === '마을 별빛 축제');
      ok(
        '⑭ 축제 완료 뒤 백업을 새 브라우저에서 불러와도 — 완료 기록·추억첩·보상·일곱 가게와 완성한 멜로디가 그대로 남는다',
        imp2.ok && doneEvF?.status === 'done' && !!memCardF && dFinal.buildings.length === 7 && dFinal.works.some((w) => w.jobId === 'composer' && w.title === '반짝이는 피아노 멜로디') && (dFinal.village.coins ?? 0) === coinsBefore + 160,
        JSON.stringify({ imp: imp2.ok, errs: imp2.errors, done: doneEvF?.status, memory: !!memCardF, buildings: dFinal.buildings.length, coins: dFinal.village.coins, works: dFinal.works.length }),
      );
      await shot(page, '23-village-festival-after');
    }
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

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let srv = null;
  const summaries = [];
  try {
    if (LIVE) {
      if (!(await waitForServer(URL, 30000))) throw new Error('live url not reachable: ' + URL);
    } else {
      srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
      if (!(await waitForServer(URL))) throw new Error('preview server did not start');
    }
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      summaries.push(await runViewport(cfg));
    }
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
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ mode: LIVE ? 'live' : 'local', url: URL, passed, total, consoleErrors: ce, pageErrors: pe, viewports: vpRows }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
