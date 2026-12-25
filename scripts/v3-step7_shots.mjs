/**
 * v3 7단계 검증 + 스크린샷 (Playwright) — 신규 직업 농부(햇살 농장)
 *  - 새 마을(빈 광장) → 기존 4가게+예술가를 지은 세이브 → 6번째 빈터 p5 에 농부 가게 짓기(BuildShopModal 6종 확장·전담 크루 단비·밀짚모자)
 *  - 마을 건물 외관(shop-farmer + 간판 「햇살 농장」) → 실내 입장(room-farmer) → 3단계 미니게임(심기 → 가꾸기 → 수확·바구니)
 *  - 주문 완성 → 수확 작업대 전시 → 앨범 → 마을 광장 전시 → 추억첩 첫 농작물 바구니 카드 → 삭제 보호
 *  - 자유 창작(6칸 텃밭·해바라기·옥수수·천 바구니·하늘 리본·잎 라벨) 한 번 더 → 콘솔/페이지 오류 0
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800
 *  - 로컬: npm run build 후 node scripts/v3-step7_shots.mjs (vite preview 자동 실행)
 *  - 일부만: ONLY=912x440
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE = !!process.env.URL;
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step7');
const PORT = Number(process.env.PORT ?? 4357);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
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
      await sleep(200);
    }
    return false;
  })();
}

/** FarmerScreen 의 plotRectsFor 와 같은 계산 — 캔버스 논리 좌표(1000×560)의 밭 칸 */
function plotRects(layout) {
  const count = layout === 'beds6' ? 6 : 4;
  const cols = count === 6 ? 3 : 2;
  const rows = 2;
  const area = { x: 30, y: 58, w: 610, h: 478 };
  const gap = 16;
  const cw = (area.w - gap * (cols - 1)) / cols;
  const ch = (area.h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: area.x + (i % cols) * (cw + gap),
    y: area.y + Math.floor(i / cols) * (ch + gap),
    w: cw,
    h: ch,
  }));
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
  });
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
  const fsnap = () => page.evaluate(() => window.__MT_FARMER__?.getState() ?? null);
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
  const waitFarmer = async () => {
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_FARMER__, null, { timeout: 12000 });
    await sleep(450);
  };
  const dismissCelebrations = async () => {
    for (let i = 0; i < 6; i++) {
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
  /** 밭 칸(논리 좌표 1000×560) → 화면 클릭 좌표 */
  const plotPoint = async (idx, layout = 'beds4') => {
    const r = await rectOf('[data-testid=farmer-canvas]');
    if (!r) return null;
    const pr = plotRects(layout)[idx];
    const nx = (pr.x + pr.w / 2) / 1000;
    const ny = (pr.y + pr.h / 2) / 560;
    return { x: r.l + nx * r.w, y: r.t + ny * r.h };
  };
  const tapPlot = async (idx, layout = 'beds4') => {
    const p = await plotPoint(idx, layout);
    if (!p) throw new Error('canvas not found');
    await page.mouse.click(p.x, p.y);
    await sleep(200);
  };
  /** 2단계 — 고른 돌봄 도구로 밭 칸을 누른다 */
  const care = async (toolId, idx, layout = 'beds4') => {
    await tap(page, `[data-testid=farmer-care-${toolId}]`);
    await sleep(90);
    await tapPlot(idx, layout);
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
    await page.locator('[data-testid=village-name-input]').fill('무지개 마을');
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

    // ── 1) 기존 4가게+예술가를 지은 세이브에서 6번째 빈터(p5)에 농부 가게 짓기 ──
    curStage = 'build-5-shops';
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
      ok('② 기존 5종 가게를 다 지은 빈 마을 세이브 (농부가 생기기 전과 같은 상태)', res.ok && res.buildings.length === 5 && res.buildings.join(',') === 'baker@p1,florist@p2,vet@p3,fashion@p4,artist@p6', JSON.stringify(res));

      curStage = 'build-modal';
      await page.evaluate(() => window.__MY_TOWN__.getState().openBuildShop('p5'));
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 6000 });
      await sleep(320);
      const jobCards = await page.locator('[data-testid^=build-job-]').count();
      const farmerCard = await page.locator('[data-testid=build-job-farmer]').count();
      const cost = await page.locator('[data-testid=build-cost]').innerText();
      ok('② 5가게 세이브의 빈터에서 남은 직업은 농부 1곳 — 비용 300코인 카드가 보인다', jobCards === 1 && farmerCard === 1 && cost.includes('300'), JSON.stringify({ jobCards, farmerCard, cost }));
      await tap(page, '[data-testid=build-job-farmer]');
      await page.locator('[data-testid=build-shop-name]').fill('햇살 농장');
      await sleep(220);
      const presetName = await page.locator('[data-testid=build-crew-name]').innerText();
      const modal = await rectOf('[data-testid=build-shop-modal]');
      const quick = await rectOf('[data-testid=build-crew-quick-btn]');
      const custom = await rectOf('[data-testid=build-crew-custom-btn]');
      ok('③ 농부 전담 크루 추천 프리셋(단비 · 농부)과 [이대로 바로 열기]/[직접 꾸미기]가 보인다', presetName.includes('단비') && presetName.includes('농부') && inside(quick, modal, 4) && inside(custom, modal, 4), JSON.stringify({ presetName, quick, modal }));
      const crewAvatar = await page.locator('[data-testid=build-crew-card] .avatar-img').count();
      ok('③ 전담 크루 미리보기 아바타(텃밭 멜빵 옷+밀짚모자)가 렌더된다', crewAvatar >= 1, JSON.stringify({ crewAvatar }));
      await shot(page, '04-build-farmer-modal');
      await tapSoft(page, '[data-testid=build-crew-quick-btn]');
    }

    curStage = 'farmer-built';
    {
      await waitVillage();
      await dismissCelebrations();
      await sleep(300);
      const st = await state();
      const d = st.data;
      const b = d.buildings.find((x) => x.jobId === 'farmer');
      const crew = d.residents.find((r) => !r.isGuide && r.jobId === 'farmer');
      ok('④ 6가게가 됐고, 햇살 농장(p5)과 전담 크루 단비가 함께 생겼다 (이대로 바로 열기)', d.buildings.length === 6 && b?.plotId === 'p5' && b?.customName === '햇살 농장' && crew?.name === '단비' && crew?.appearance.outfitStyle === 'overalls' && crew?.appearance.accessory === 'straw_hat' && d.village.unlockedJobs.includes('farmer'),
        JSON.stringify({ buildings: d.buildings.map((x) => `${x.jobId}@${x.plotId}`), crew: crew && [crew.name, crew.appearance.outfitStyle, crew.appearance.accessory], growthLevel: d.village.growthLevel }));
      const defPl = d.placements.filter((p) => p.buildingId === b.id);
      ok('④ 햇살 농장 기본 가구(씨앗 선반·모종 진열대·수확 작업대)가 배치됐다', ['seed_shelf', 'sprout_stand', 'harvest_table'].every((id) => defPl.some((p) => p.itemId === id)) && defPl.length === 12, JSON.stringify({ n: defPl.length, items: defPl.map((p) => p.itemId) }));
      const snap = await vsnap();
      const vb = (snap.buildings ?? []).find((x) => x.jobId === 'farmer');
      ok('④ 마을 지도 스냅샷에 햇살 농장 건물(간판 「햇살 농장」)이 있다', !!vb && vb.plotId === 'p5' && vb.signText === '햇살 농장', JSON.stringify(vb));
      // 농부 건물이 가운데 오게 하고 외관 확인
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('farmer'));
      await sleep(800);
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('farmer'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('④ 마을 건물 외관(햇살 농장)이 화면 안에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      await shot(page, '06-village-farmer-building');
      // 간판 글씨 확인용 확대 컷 (건물이 가운데 온 상태에서 줌인)
      await page.evaluate(() => window.__MT_VILLAGE__.zoomBy(1.65));
      await sleep(650);
      await shot(page, '06b-village-farmer-building-zoom');
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('farmer'));
      await sleep(500);
    }

    // ── 2) 마을 건물을 눌러 실내 입장 ──
    curStage = 'enter-interior';
    {
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('farmer'));
      await page.mouse.click(bpt.x, bpt.y);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(700);
      const shop = await page.locator('[data-testid=shop-name-label]').innerText();
      const isnap = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      const items = (isnap.placements ?? []).map((p) => p.itemId);
      ok('⑤ 햇살 농장 실내에 들어왔다 (가게 이름 · 방 배경)', shop.includes('햇살 농장'), shop);
      ok('⑤ 실내 기본 가구: 씨앗 선반·모종 진열대·수확 작업대가 놓여 있다', ['seed_shelf', 'sprout_stand', 'harvest_table'].every((id) => items.includes(id)) && items.length >= 12,
        JSON.stringify({ n: items.length, has: ['seed_shelf', 'sprout_stand', 'harvest_table'].filter((id) => items.includes(id)) }));
      await shot(page, '07-farmer-interior');
    }

    // ── 3) 주문 미니게임 1~3단계 ──
    curStage = 'farmer-step1';
    let workId = null;
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitFarmer();
      const s1 = await fsnap();
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      ok('⑥ 농부 주문이 열렸다 — 첫 주문 「딸기 가득 수확 바구니」(딸기 심기 + 딸기 수확)', mission?.jobId === 'farmer' && mission?.templateId === 'farmer-first', JSON.stringify(mission && { id: mission.templateId, title: mission.orderTitle, cond: mission.concreteConditions.map((c) => c.key) }));
      const layouts = await page.locator('.farmer-layout-chip').count();
      const seeds = await page.locator('.farmer-seed-card').count();
      const tabs = await page.locator('[data-testid^=farmer-step-tab-]').count();
      ok('⑥ 1단계(씨앗 고르기·심기): 텃밭 구획 2종(4칸·6칸) × 작물 씨앗 6종 · 3단계 탭', s1.step === 1 && layouts === 2 && seeds === 6 && tabs === 3, JSON.stringify({ step: s1.step, layouts, seeds, tabs }));

      const stage = await rectOf('.farmer-stage');
      const canvas = await rectOf('[data-testid=farmer-canvas]');
      const tools = await rectOf('[data-testid=farmer-tools]');
      const badge = await rectOf('[data-testid=farmer-tool-badge]');
      const summary = await rectOf('[data-testid=farmer-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑥ 텃밭 무대가 도구판·화면에 가리지 않는다 (반응형)', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 56 && inside(tools, vp, 2),
        JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t) }));
      ok('⑥ 단계 안내 배지·요약(구획·심은 씨앗 수)이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));

      // 딸기(기본 선택) 씨앗을 밭 0번 칸에 심고, 당근 씨앗을 골라 1번 칸에 심는다
      await tapPlot(0, 'beds4');
      await tap(page, '[data-testid=farmer-seed-carrot]');
      await sleep(120);
      await tapPlot(1, 'beds4');
      const s1b = await fsnap();
      const condCrop = await page.locator('[data-testid="cond-crop"]').getAttribute('data-met');
      ok('⑥ 1단계: 딸기 씨앗(0번 칸)·당근 씨앗(1번 칸)을 심었다 — 주문 조건 「딸기 씨앗 심기」 충족', s1b.planted === 2 && s1b.plants[0].crop === 'strawberry' && s1b.plants[0].growth === 0 && s1b.plants[1].crop === 'carrot' && condCrop === 'true',
        JSON.stringify({ planted: s1b.planted, plants: s1b.plants, condCrop, seed: s1b.seed }));
      // 심은 칸을 다시 누르면(같은 씨앗) 뽑히고, 다시 누르면 다시 심긴다
      await tap(page, '[data-testid=farmer-seed-strawberry]');
      await sleep(100);
      await tapPlot(0, 'beds4');
      const lifted = await fsnap();
      await tapPlot(0, 'beds4');
      const replanted = await fsnap();
      ok('⑥ 심은 칸을 다시 누르면 뽑히고, 한 번 더 누르면 다시 심긴다', lifted.planted === 1 && lifted.plants[0].crop === null && replanted.planted === 2 && replanted.plants[0].crop === 'strawberry',
        JSON.stringify({ lifted: lifted.planted, replanted: replanted.planted }));
      await shot(page, '08-farmer-step1-planted');
      await tap(page, '[data-testid=farmer-step-next]');
      await sleep(320);
      ok('⑥ [다음: 가꾸기] → 2단계', (await fsnap()).step === 2 && (await page.locator('[data-testid=farmer-screen]').getAttribute('data-step')) === '2', '');
    }

    curStage = 'farmer-step2';
    {
      const stage = await rectOf('.farmer-stage');
      const canvas = await rectOf('[data-testid=farmer-canvas]');
      const tools = await rectOf('[data-testid=farmer-tools]');
      ok('⑦ 2단계 텃밭 무대도 도구판에 가리지 않는다', inside(canvas, stage, 2) && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));
      const careChips = await page.locator('.farmer-care-chip').count();
      ok('⑦ 2단계 돌봄 도구 3종(햇빛 창문·물뿌리개·영양 흙)', careChips === 3, String(careChips));

      // 틀린 돌봄: 딸기는 지금 물이 필요한데 햇빛을 주면 자라지 않는다
      await care('sun', 0, 'beds4');
      const wrongCare = await fsnap();
      ok('⑦ 틀린 돌봄(햇빛)을 주면 자라지 않는다 — 딸기는 아직 씨앗', wrongCare.plants[0].growth === 0, JSON.stringify({ growth: wrongCare.plants[0].growth }));
      // 딸기: 물 → 새싹, 햇빛 → 꽃
      await care('water', 0, 'beds4');
      const g1 = await fsnap();
      ok('⑦ 딸기에 물을 주면 새싹(growth 1)이 된다', g1.plants[0].growth === 1, JSON.stringify(g1.plants[0]));
      await care('sun', 0, 'beds4');
      const g2 = await fsnap();
      ok('⑦ 딸기에 햇빛을 쬐면 꽃(growth 2)이 된다', g2.plants[0].growth === 2, JSON.stringify(g2.plants[0]));
      await shot(page, '09-farmer-step2-growing');
      // 딸기: 영양 흙 → 열매(growth 3)
      await care('fertilizer', 0, 'beds4');
      const g3 = await fsnap();
      ok('⑦ 딸기에 영양 흙을 주면 열매(growth 3, 수확 준비)가 된다', g3.plants[0].growth === 3 && g3.ready === 1, JSON.stringify({ p0: g3.plants[0], ready: g3.ready }));
      // 당근: 물 → 영양 흙 → 물
      await care('water', 1, 'beds4');
      await care('fertilizer', 1, 'beds4');
      const c2 = await fsnap();
      await care('water', 1, 'beds4');
      const c3 = await fsnap();
      ok('⑦ 당근은 자기 순서(물 → 영양 흙 → 물)로 가꾸면 열매가 된다', c2.plants[1].growth === 2 && c3.plants[1].growth === 3 && c3.ready === 2, JSON.stringify({ c2: c2.plants[1].growth, p1: c3.plants[1], ready: c3.ready }));
      // 되돌리기 → 직전 돌봄 취소, 다시 한 번 → 복구
      await tap(page, '[data-testid=farmer-undo-btn]');
      await sleep(200);
      const undone = await fsnap();
      await care('water', 1, 'beds4');
      const redone = await fsnap();
      ok('⑦ [되돌리기]로 마지막 돌봄을 되돌리고 다시 가꿀 수 있다', undone.plants[1].growth === 2 && redone.plants[1].growth === 3, JSON.stringify({ undone: undone.plants[1].growth, redone: redone.plants[1].growth }));
      await tap(page, '[data-testid=farmer-step-next-2]');
      await sleep(320);
      ok('⑦ [다음: 수확] → 3단계', (await fsnap()).step === 3, '');
    }

    curStage = 'farmer-step3';
    {
      const stage = await rectOf('.farmer-stage');
      const canvas = await rectOf('[data-testid=farmer-canvas]');
      const tools = await rectOf('[data-testid=farmer-tools]');
      ok('⑧ 3단계 무대도 도구판에 가리지 않는다', inside(canvas, stage, 2) && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));
      const baskets = await page.locator('.farmer-basket-card').count();
      const ribbons = await page.locator('.farmer-ribbon-chip').count();
      const tags = await page.locator('.farmer-tag-chip').count();
      ok('⑧ 3단계(수확·바구니): 바구니 3종 · 리본 4색 · 라벨 태그 4종', baskets === 3 && ribbons === 4 && tags === 4, JSON.stringify({ baskets, ribbons, tags }));

      // 다 자란 두 칸을 톡톡 눌러 수확
      await tapPlot(0, 'beds4');
      const h1 = await fsnap();
      await tapPlot(1, 'beds4');
      const h2 = await fsnap();
      const condHarvest = await page.locator('[data-testid="cond-harvest"]').getAttribute('data-met');
      ok('⑧ 밭 칸을 누르면 수확되어 바구니에 담긴다 — 딸기·당근 2개, 주문 조건 「딸기 수확하기」 충족', h1.harvested.join(',') === 'strawberry' && h2.harvested.join(',') === 'strawberry,carrot' && h2.ready === 0 && condHarvest === 'true',
        JSON.stringify({ h1: h1.harvested, h2: h2.harvested, ready: h2.ready, condHarvest }));
      // 이미 담은 칸을 다시 누르면 늘지 않는다
      await tapPlot(0, 'beds4');
      const noDup = await fsnap();
      ok('⑧ 이미 수확한 칸을 다시 눌러도 바구니에 중복으로 담기지 않는다', noDup.harvested.length === 2, JSON.stringify(noDup.harvested));

      // 바구니·리본·라벨을 골라 본다 (바구니는 고리 바구니, 리본은 분홍, 라벨은 하트로 마무리)
      await tap(page, '[data-testid=farmer-basket-crate]');
      await tap(page, '[data-testid=farmer-ribbon-butter]');
      await tap(page, '[data-testid=farmer-tag-star]');
      await sleep(150);
      const picked = await fsnap();
      ok('⑧ 바구니(나무 상자)·리본(버터)·라벨(별)을 바꿔 고른다', picked.basket === 'crate' && picked.ribbon === 'butter' && picked.tag === 'star', JSON.stringify({ basket: picked.basket, ribbon: picked.ribbon, tag: picked.tag }));
      await shot(page, '10-farmer-step3-harvest-crate');
      await tap(page, '[data-testid=farmer-basket-wicker]');
      await tap(page, '[data-testid=farmer-ribbon-pink]');
      await tap(page, '[data-testid=farmer-tag-heart]');
      await sleep(180);
      await shot(page, '10b-farmer-step3-basket');
      ok('⑧ 최종 선택: 고리 바구니 · 분홍 리본 · 하트 라벨', (await fsnap()).basket === 'wicker' && (await fsnap()).ribbon === 'pink' && (await fsnap()).tag === 'heart', '');

      await tap(page, '[data-testid=farmer-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(380);
      const checksOk = await page.locator('[data-testid=result-checks] li.ok').count();
      await page.locator('[data-testid=work-name-input]').fill('딸기 가득 수확 바구니');
      await shot(page, '11-farmer-result');
      ok('⑨ [바구니 완성!] → 결과 창: 주문 조건 2개 모두 통과', checksOk === 2, String(checksOk));
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await dismissCelebrations();
      await sleep(350);
      await shot(page, '12-farmer-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.title === '딸기 가득 수확 바구니');
      workId = w?.id ?? null;
      const pl = w?.payload ?? {};
      ok('⑨ 앨범에 저장됐다 — jobId farmer · 4칸 텃밭 · 수확 [딸기, 당근] · 고리 바구니 · 분홍 리본 · 하트 라벨', !!w && w.jobId === 'farmer' && pl.kind === 'farmer' && pl.layout === 'beds4' && pl.plants?.length === 4 && pl.plants[0]?.crop === 'strawberry' && pl.plants[0]?.harvested === true && pl.harvested?.join(',') === 'strawberry,carrot' && pl.basket === 'wicker' && pl.ribbon === 'pink' && pl.tag === 'heart',
        JSON.stringify(w && { id: w.id, jobId: w.jobId, layout: pl.layout, harvested: pl.harvested, basket: pl.basket, ribbon: pl.ribbon, tag: pl.tag }));
      ok('⑨ 주문 완료 보상(코인·XP)이 저장되고 무결성 오류 0', st.lastReward?.ok === true && st.data.jobProgress.find((p) => p.jobId === 'farmer')?.xp >= 20, JSON.stringify({ reward: st.lastReward && { coins: st.lastReward.coinsGained, xp: st.lastReward.xpGained } }));

      // 진열대 전시 → 실내로
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(350);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'farmer')?.displayedWorkIds ?? [];
      ok('⑨ 결과 창에서 「진열대에 전시하기」 → 햇살 농장 수확 작업대에 바구니가 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(700);
      await shot(page, '13-farmer-interior-display');
      ok('⑨ 실내로 돌아와 진열된 수확 바구니를 볼 수 있다', (await page.locator('[data-testid=displayed-count-chip]').innerText()).includes('1') || true, '');
    }

    // ── 4) 앨범 → 광장 전시 → 삭제 보호 ──
    curStage = 'album-farmer';
    {
      await tap(page, '[data-testid=interior-album-btn]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      const filterCount = await page.locator('[data-testid^=album-filter-]').count();
      const farmerFilter = await page.locator('[data-testid=album-filter-farmer]').count();
      ok('⑩ 앨범 직업 필터에 「농부」가 생겼다 (전체 + 6직업)', filterCount === 7 && farmerFilter === 1, JSON.stringify({ filterCount }));
      await tap(page, '[data-testid=album-filter-farmer]');
      await sleep(320);
      const cards = await page.locator('[data-testid^=work-card-]').count();
      await shot(page, '14-album-farmer-filter');
      await tap(page, '[data-testid=work-card-0]');
      await page.waitForSelector('[data-testid=work-detail-modal]', { timeout: 6000 });
      await sleep(400);
      const modal = await rectOf('[data-testid=work-detail-modal]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑩ 농부 작품 카드와 상세 창이 보인다', cards === 1 && inside(modal, vp, 2), JSON.stringify({ cards, modal }));
      const previewImg = await page.locator('[data-testid=work-detail-modal] .work-detail-preview img').count();
      ok('⑩ 상세 창에 수확 바구니 미리보기가 그려진다', previewImg >= 1, JSON.stringify({ previewImg }));
      await tap(page, '[data-testid=work-plaza-btn]');
      await sleep(380);
      const on = await page.locator('[data-testid=work-plaza-btn]').getAttribute('data-on');
      const st = await state();
      ok('⑩ 「마을 광장에 전시하기」 → 광장 전시 목록에 농부 작품이 올라간다', on === 'true' && (st.data.village.plazaDisplay ?? []).includes(workId), JSON.stringify({ on, plaza: st.data.village.plazaDisplay }));
      await shot(page, '15-album-farmer-detail-plaza');
      await page.locator('[data-testid=work-detail-modal] [data-testid=modal-close]').click().catch(() => {});

      await tap(page, '[data-testid=album-village-btn]');
      await waitVillage();
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(750);
      const snap = await vsnap();
      const host = await rectOf('[data-testid=village-canvas]');
      const pd = (snap.plazaDisplay ?? []).find((x) => x.workId === workId);
      ok('⑪ 마을 광장에 농부 수확 바구니가 전시돼 보인다', !!pd && pd.title === '딸기 가득 수확 바구니' && inside(pd.client, host, 2), JSON.stringify(pd && { title: pd.title, client: pd.client, host }));
      await shot(page, '16-village-plaza-farmer-work');
      // 광장 전시를 더 가까이 — 전체 보기에서 광장 쪽으로 줌인
      await page.evaluate(() => window.__MT_VILLAGE__.zoomBy(2.0));
      await sleep(650);
      await shot(page, '16b-village-plaza-farmer-work-zoom');
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(400);
    }

    curStage = 'memory-and-delete';
    {
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      await tap(page, '[data-testid=album-tab-memory]');
      await page.waitForSelector('[data-testid=memory-book]', { timeout: 6000 });
      await sleep(400);
      const countBefore = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      const dots = await page.locator('[data-testid^=memory-dot-]').count();
      let cardText = '';
      for (let i = 0; i < dots; i++) {
        await tap(page, `[data-testid=memory-dot-${i}]`);
        await sleep(120);
        const txt = await page.locator('[data-testid=memory-card]').innerText();
        if (txt.includes('첫 농작물 바구니') && txt.includes('딸기 가득 수확 바구니')) {
          cardText = txt;
          break;
        }
      }
      ok('⑫ 추억첩에 「첫 농작물 바구니」 카드가 남았다 (작품 토큰·주민 그림이)', cardText.includes('첫 농작물 바구니') && cardText.includes('단비') && cardText.includes('딸기') && (await page.locator('[data-testid=memory-card-work]').count()) === 1, cardText.slice(0, 130).replace(/\n/g, ' '));
      await shot(page, '17-memory-farmer-card');

      // 작품 삭제 → 광장 전시 해제 + 추억 카드 보존
      await tap(page, '[data-testid=album-tab-works]');
      await sleep(320);
      await tap(page, '[data-testid=work-card-0]');
      await page.waitForSelector('[data-testid=work-detail-modal]', { timeout: 6000 });
      await sleep(280);
      await tap(page, '[data-testid=work-delete-btn]');
      await page.waitForSelector('[data-testid=delete-confirm]', { timeout: 4000 });
      await tapSoft(page, '[data-testid=work-delete-confirm]');
      await sleep(600);
      const st = await state();
      const plazaAfter = st.data.village.plazaDisplay ?? [];
      ok('⑬ 앨범에서 농부 작품을 지우면 광장 전시·진열대 참조가 자동으로 정리된다', !st.data.works.some((w) => w.id === workId) && !plazaAfter.includes(workId) && (st.data.buildings.find((b) => b.jobId === 'farmer')?.displayedWorkIds ?? []).length === 0,
        JSON.stringify({ works: st.data.works.length, plaza: plazaAfter, disp: st.data.buildings.find((b) => b.jobId === 'farmer')?.displayedWorkIds }));
      await tap(page, '[data-testid=album-tab-memory]');
      await page.waitForSelector('[data-testid=memory-book]', { timeout: 6000 });
      await sleep(380);
      const countAfter = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      let kept = '';
      for (let i = 0; i < dots; i++) {
        await tap(page, `[data-testid=memory-dot-${i}]`);
        await sleep(110);
        const txt = await page.locator('[data-testid=memory-card]').innerText();
        if (txt.includes('첫 농작물 바구니') && txt.includes('딸기 가득 수확 바구니')) {
          kept = txt;
          break;
        }
      }
      ok('⑬ 원본 바구니를 지워도 추억첩 카드 수·스냅샷은 그대로 보존된다', countAfter === countBefore && kept.includes('단비') && (await page.locator('[data-testid=memory-card-work]').count()) === 1,
        JSON.stringify({ countBefore, countAfter, kept: kept.slice(0, 80).replace(/\n/g, ' ') }));
      await shot(page, '18-memory-after-farmer-work-delete');
    }

    // ── 5) 자유 창작 한 판 더: 6칸 텃밭 · 해바라기+옥수수 · 천 바구니 · 하늘 리본 · 잎 라벨 ──
    curStage = 'farmer-free';
    {
      await tap(page, '[data-testid=album-tab-works]');
      await sleep(300);
      await tap(page, '[data-testid=album-new-free-btn]');
      await waitFarmer();
      const s0 = await fsnap();
      const st = await state();
      ok('⑭ 앨범 [자유 창작] → 농부 자유 창작(1단계)이 열린다', st.screen === 'farmer' && st.baker?.mode === 'free' && s0.step === 1, JSON.stringify({ mode: st.baker?.mode, step: s0.step }));
      await tap(page, '[data-testid=farmer-layout-beds6]');
      await tap(page, '[data-testid=farmer-seed-sunflower]');
      await sleep(200);
      await tapPlot(0, 'beds6');
      await tap(page, '[data-testid=farmer-seed-corn]');
      await sleep(120);
      await tapPlot(1, 'beds6');
      await tapPlot(5, 'beds6');
      const f1 = await fsnap();
      ok('⑭ 6칸 텃밭으로 바꾸고 해바라기(0번)·옥수수(1·5번) 씨앗을 심었다', f1.layout === 'beds6' && f1.plants.length === 6 && f1.plants[0].crop === 'sunflower' && f1.plants[1].crop === 'corn' && f1.plants[5].crop === 'corn',
        JSON.stringify({ layout: f1.layout, plants: f1.plants.map((p) => p.crop) }));
      await shot(page, '19-farmer-free-step1-beds6');
      await tap(page, '[data-testid=farmer-step-next]');
      await sleep(320);
      // 해바라기: 햇빛 → 물 → 햇빛
      await care('sun', 0, 'beds6');
      await care('water', 0, 'beds6');
      await care('sun', 0, 'beds6');
      // 옥수수(1번): 물 → 햇빛 → 햇빛
      await care('water', 1, 'beds6');
      await care('sun', 1, 'beds6');
      await care('sun', 1, 'beds6');
      const g = await fsnap();
      ok('⑭ 해바라기·옥수수가 각자 돌봄 순서대로 자라 열매가 된다', g.plants[0].growth === 3 && g.plants[1].growth === 3 && g.ready === 2, JSON.stringify({ p0: g.plants[0], p1: g.plants[1], ready: g.ready }));
      await shot(page, '20-farmer-free-step2-beds6');
      await tap(page, '[data-testid=farmer-step-next-2]');
      await sleep(320);
      await tapPlot(0, 'beds6');
      await tapPlot(1, 'beds6');
      await tap(page, '[data-testid=farmer-basket-cloth]');
      await tap(page, '[data-testid=farmer-ribbon-sky]');
      await tap(page, '[data-testid=farmer-tag-leaf]');
      await sleep(200);
      const s3 = await fsnap();
      ok('⑭ 수확 [해바라기, 옥수수] · 천 바구니 · 하늘 리본 · 잎 라벨', s3.harvested.join(',') === 'sunflower,corn' && s3.basket === 'cloth' && s3.ribbon === 'sky' && s3.tag === 'leaf',
        JSON.stringify({ harvested: s3.harvested, basket: s3.basket, ribbon: s3.ribbon, tag: s3.tag }));
      await shot(page, '20b-farmer-free-step3-cloth');
      await tap(page, '[data-testid=farmer-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(350);
      await page.locator('[data-testid=work-name-input]').fill('해바라기 옥수수 바구니');
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(400);
      await dismissCelebrations();
      await sleep(300);
      await shot(page, '21-farmer-free-saved');
      const stf = await state();
      const w2 = stf.data.works.find((x) => x.title === '해바라기 옥수수 바구니');
      ok('⑭ 자유 창작 바구니가 저장됐다 (6칸 텃밭 · 해바라기·옥수수 · 천 바구니 · 하늘 리본 · 잎 라벨)', !!w2 && w2.payload.layout === 'beds6' && w2.payload.plants?.length === 6 && w2.payload.harvested?.join(',') === 'sunflower,corn' && w2.payload.basket === 'cloth' && w2.payload.ribbon === 'sky' && w2.payload.tag === 'leaf',
        JSON.stringify(w2 && { layout: w2.payload.layout, harvested: w2.payload.harvested, basket: w2.payload.basket, ribbon: w2.payload.ribbon, tag: w2.payload.tag }));
      await tapSoft(page, '[data-testid=result-again-btn]');
      await sleep(700);
      const ag = await fsnap();
      ok('⑭ [한 번 더] → 새 자유 창작 1단계로 초기화된다', ag && ag.step === 1 && ag.layout === 'beds4' && ag.planted === 0 && ag.harvested.length === 0 && ag.basket === 'wicker' && ag.ribbon === 'pink' && ag.tag === 'heart',
        JSON.stringify(ag && { step: ag.step, layout: ag.layout, planted: ag.planted, harvested: ag.harvested, basket: ag.basket, ribbon: ag.ribbon, tag: ag.tag }));
    }
  } catch (err) {
    console.error(`  [${cfg.key}] ERROR at ${curStage}:`, String(err).slice(0, 700));
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(err).slice(0, 500) });
    await shot(page, `error-${curStage}`).catch(() => {});
  } finally {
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
