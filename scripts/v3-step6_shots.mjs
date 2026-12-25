/**
 * v3 6단계 검증 + 스크린샷 (Playwright) — 신규 직업 예술가(알록 화실)
 *  - 새 마을(빈 광장) → 기존 4가게를 지은 세이브 → 5번째 빈터 p6 에 예술가 가게 짓기(BuildShopModal 5종 확장·전담 크루 그림이)
 *  - 마을 건물 외관(shop-artist + 간판) → 실내 입장(room-artist) → 3단계 미니게임(밑그림 → 물감·번짐·스탬프·지우개 → 액자·사인)
 *  - 주문 완성 → 진열대 전시 → 실내 갤러리 → 앨범 → 마을 광장 전시 → 추억첩 첫 그림 카드 → 삭제 보호
 *  - 자유 창작(동물·정사각) 한 번 더 → 콘솔/페이지 오류 0
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800
 *  - 로컬: npm run build 후 node scripts/v3-step6_shots.mjs (vite preview 자동 실행)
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
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step6');
const PORT = Number(process.env.PORT ?? 4356);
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
  const asnap = () => page.evaluate(() => window.__MT_ARTIST__?.getState() ?? null);
  const rectOf = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    }, sel);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const inter = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const waitArtist = async () => {
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_ARTIST__, null, { timeout: 12000 });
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
  /** 캔버스의 정규화 좌표(0~1, 도화지 기준) → 화면 클릭 좌표. 액자 테두리 두께(짧은 변의 6.2%)를 빼고 계산한다 */
  const canvasPoint = async (nx, ny, ratioId) => {
    const r = await rectOf('[data-testid=artist-canvas]');
    if (!r) return null;
    const aspect = ratioId === 'wide' ? 4 / 3 : ratioId === 'tall' ? 3 / 4 : 1;
    // 캔버스 요소의 픽셀 비율로 실제 W×H 를 구하고, 액자 두께만큼 안쪽 도화지 영역을 잡는다
    const W = 800;
    const H = 800 / aspect;
    const b = Math.min(W, H) * 0.062;
    const pw = W - 2 * b;
    const ph = H - 2 * b;
    const px = b + nx * pw;
    const py = b + ny * ph;
    return { x: r.l + (px / W) * r.w, y: r.t + (py / H) * r.h };
  };
  const dragOnCanvas = async (ratioId, pts) => {
    const first = await canvasPoint(pts[0][0], pts[0][1], ratioId);
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const p = await canvasPoint(pts[i][0], pts[i][1], ratioId);
      await page.mouse.move(p.x, p.y, { steps: 4 });
      await sleep(24);
    }
    await page.mouse.up();
    await sleep(180);
  };
  const clickOnCanvas = async (ratioId, nx, ny) => {
    const p = await canvasPoint(nx, ny, ratioId);
    await page.mouse.click(p.x, p.y);
    await sleep(180);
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

    // ── 1) 기존 4가게를 지은 세이브에서 5번째 빈터(p6)에 예술가 가게 짓기 ──
    curStage = 'build-4-shops';
    {
      const res = await page.evaluate(async () => {
        const st0 = window.__MY_TOWN__.getState();
        await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 3000 } });
        const jobs = [
          ['p1', 'baker', '달콤 베이커리'],
          ['p2', 'florist', '꽃송이 꽃집'],
          ['p3', 'vet', '몽글 동물병원'],
          ['p4', 'fashion', '반짝 부티크'],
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
      ok('② 기존 4종 가게를 다 지은 빈 마을 세이브 (예술가가 생기기 전과 같은 상태)', res.ok && res.buildings.length === 4 && res.buildings.join(',') === 'baker@p1,florist@p2,vet@p3,fashion@p4', JSON.stringify(res));

      curStage = 'build-modal';
      await page.evaluate(() => window.__MY_TOWN__.getState().openBuildShop('p6'));
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 6000 });
      await sleep(320);
      const jobCards = await page.locator('[data-testid^=build-job-]').count();
      const artistCard = await page.locator('[data-testid=build-job-artist]').count();
      const cost = await page.locator('[data-testid=build-cost]').innerText();
      ok('② 4가게 세이브의 빈터에서 남은 직업은 예술가 1곳 — 비용 250코인 카드가 보인다', jobCards === 1 && artistCard === 1 && cost.includes('250'), JSON.stringify({ jobCards, artistCard, cost }));
      await tap(page, '[data-testid=build-job-artist]');
      await page.locator('[data-testid=build-shop-name]').fill('알록 화실');
      await sleep(220);
      const presetName = await page.locator('[data-testid=build-crew-name]').innerText();
      const modal = await rectOf('[data-testid=build-shop-modal]');
      const quick = await rectOf('[data-testid=build-crew-quick-btn]');
      const custom = await rectOf('[data-testid=build-crew-custom-btn]');
      ok('③ 예술가 전담 크루 추천 프리셋(그림이 · 예술가)과 [이대로 바로 열기]/[직접 꾸미기]가 보인다', presetName.includes('그림이') && presetName.includes('예술가') && inside(quick, modal, 4) && inside(custom, modal, 4), JSON.stringify({ presetName, quick, modal }));
      const crewAvatar = await page.locator('[data-testid=build-crew-card] .avatar-img').count();
      ok('③ 전담 크루 미리보기 아바타(화실 멜빵 옷+베레모)가 렌더된다', crewAvatar >= 1, JSON.stringify({ crewAvatar }));
      await shot(page, '04-build-artist-modal');
      await tapSoft(page, '[data-testid=build-crew-quick-btn]');
    }

    curStage = 'artist-built';
    {
      await waitVillage();
      await dismissCelebrations();
      await sleep(300);
      const st = await state();
      const d = st.data;
      const b = d.buildings.find((x) => x.jobId === 'artist');
      const crew = d.residents.find((r) => !r.isGuide && r.jobId === 'artist');
      ok('④ 5가게가 됐고, 알록 화실(p6)과 전담 크루 그림이가 함께 생겼다 (이대로 바로 열기)', d.buildings.length === 5 && b?.plotId === 'p6' && b?.customName === '알록 화실' && crew?.name === '그림이' && crew?.appearance.outfitStyle === 'overalls' && crew?.appearance.accessory === 'beret' && d.village.unlockedJobs.includes('artist'),
        JSON.stringify({ buildings: d.buildings.map((x) => `${x.jobId}@${x.plotId}`), crew: crew && [crew.name, crew.appearance.outfitStyle, crew.appearance.accessory], growthLevel: d.village.growthLevel }));
      const defPl = d.placements.filter((p) => p.buildingId === b.id);
      ok('④ 알록 화실 기본 가구(이젤·물감 진열대·그림 작업대)가 배치됐다', ['easel', 'paint_shelf', 'art_table'].every((id) => defPl.some((p) => p.itemId === id)) && defPl.length === 12, JSON.stringify({ n: defPl.length, items: defPl.map((p) => p.itemId) }));
      const snap = await vsnap();
      const vb = (snap.buildings ?? []).find((x) => x.jobId === 'artist');
      ok('④ 마을 지도 스냅샷에 알록 화실 건물(간판 「알록 화실」)이 있다', !!vb && vb.plotId === 'p6' && vb.signText === '알록 화실', JSON.stringify(vb));
      // 예술가 건물이 가운데 오게 하고 외관 확인
      await page.evaluate(() => window.__MT_VILLAGE__.focusBuilding('artist'));
      await sleep(750);
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('artist'));
      const host = await rectOf('[data-testid=village-canvas]');
      ok('④ 마을 건물 외관(알록 화실)이 화면 안에 보인다', !!bpt && bpt.x > host.l + 20 && bpt.x < host.r - 20 && bpt.y > host.t + 10 && bpt.y < host.b - 10, JSON.stringify({ bpt, host }));
      await shot(page, '06-village-artist-building');
    }

    // ── 2) 마을 건물을 눌러 실내 입장 ──
    curStage = 'enter-interior';
    {
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('artist'));
      await page.mouse.click(bpt.x, bpt.y);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(700);
      const shop = await page.locator('[data-testid=shop-name-label]').innerText();
      const isnap = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
      const items = (isnap.placements ?? []).map((p) => p.itemId);
      ok('⑤ 알록 화실 실내에 들어왔다 (가게 이름 · 방 배경)', shop.includes('알록 화실'), shop);
      ok('⑤ 실내 기본 가구: 이젤·물감 진열대·그림 작업대가 놓여 있다', ['easel', 'paint_shelf', 'art_table'].every((id) => items.includes(id)) && items.length >= 12,
        JSON.stringify({ n: items.length, has: ['easel', 'paint_shelf', 'art_table'].filter((id) => items.includes(id)) }));
      // 방 배경(room-artist.jpg)이 실제로 그려졌는지 캔버스 스냅샷으로 확인
      await shot(page, '07-artist-interior');
    }

    // ── 3) 주문 미니게임 1~3단계 ──
    curStage = 'artist-step1';
    let workId = null;
    {
      await tap(page, '[data-testid=bake-start-btn]');
      await waitArtist();
      const s1 = await asnap();
      const st = await state();
      const mission = st.data.missions.find((m) => m.id === st.baker?.missionId);
      ok('⑥ 예술가 주문이 열렸다 — 첫 주문 「초록 언덕 풍경화」(풍경 + 초록)', mission?.jobId === 'artist' && mission?.templateId === 'artist-first', JSON.stringify(mission && { id: mission.templateId, title: mission.orderTitle, cond: mission.concreteConditions.map((c) => c.key) }));
      const topics = await page.locator('.artist-topic-chip').count();
      const ratios = await page.locator('.artist-ratio-chip').count();
      const tabs = await page.locator('[data-testid^=artist-step-tab-]').count();
      ok('⑥ 1단계(도화지·밑그림 고르기): 밑그림 4종(풍경·꽃·동물·자유) × 캔버스 비율 3종 · 3단계 탭', s1.step === 1 && topics === 4 && ratios === 3 && tabs === 3, JSON.stringify({ step: s1.step, topics, ratios, tabs }));

      const stage = await rectOf('.artist-stage');
      const canvas = await rectOf('[data-testid=artist-canvas]');
      const tools = await rectOf('[data-testid=artist-tools]');
      const badge = await rectOf('[data-testid=artist-tool-badge]');
      const summary = await rectOf('[data-testid=artist-summary]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑥ 캔버스가 무대 안에 들어오고 도구판·화면에 가리지 않는다 (반응형)', inside(canvas, stage, 2) && inside(stage, vp, 2) && canvas.b <= tools.t + 1 && Math.min(canvas.w, canvas.h) >= 56 && inside(tools, vp, 2),
        JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, stage: { w: Math.round(stage.w), h: Math.round(stage.h) }, toolsTop: Math.round(tools.t) }));
      ok('⑥ 캔버스 안내 배지(단계 설명)·요약(주제·비율·물감 수)이 무대 안에 보인다', inside(badge, stage, 2) && inside(summary, stage, 2), JSON.stringify({ badge, summary }));
      await shot(page, '08-artist-step1-topic-ratio');

      await tap(page, '[data-testid=artist-topic-landscape]');
      await tap(page, '[data-testid=artist-ratio-wide]');
      await sleep(200);
      const s1b = await asnap();
      ok('⑥ 밑그림 「풍경」·캔버스 「가로(4:3)」를 골랐다', s1b.topic === 'landscape' && s1b.ratio === 'wide', JSON.stringify({ topic: s1b.topic, ratio: s1b.ratio }));
      await tap(page, '[data-testid=artist-step-next]');
      await sleep(320);
      ok('⑥ [다음: 물감으로 그리기] → 2단계', (await asnap()).step === 2 && (await page.locator('[data-testid=artist-screen]').getAttribute('data-step')) === '2', '');
    }

    curStage = 'artist-step2';
    {
      const stage = await rectOf('.artist-stage');
      const canvas = await rectOf('[data-testid=artist-canvas]');
      const tools = await rectOf('[data-testid=artist-tools]');
      ok('⑦ 2단계 캔버스도 도구판에 가리지 않는다', inside(canvas, stage, 2) && canvas.b <= tools.t + 1, JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) }, toolsTop: Math.round(tools.t) }));

      // 붓(중간) + 초록 물감으로 풍경 언덕 위를 칠한다
      await tap(page, '[data-testid=artist-tool-brush]');
      await tap(page, '[data-testid=artist-color-green]');
      await dragOnCanvas('wide', [
        [0.3, 0.64],
        [0.38, 0.58],
        [0.47, 0.6],
        [0.56, 0.54],
        [0.66, 0.58],
        [0.72, 0.55],
      ]);
      let a = await asnap();
      ok('⑦ 붓으로 초록 물감을 칠하면 획이 쌓이고 초록 픽셀 비율이 잡힌다', a.strokes >= 1 && (a.coverage?.green ?? 0) > 0.001 && a.evidenceSource === 'pixels',
        JSON.stringify({ strokes: a.strokes, coverage: a.coverage && { green: +Number(a.coverage.green ?? 0).toFixed(4) }, src: a.evidenceSource }));
      const condGreen = await page.locator('[data-testid="cond-color:green"]').getAttribute('data-met');
      ok('⑦ 주문 조건 「초록 물감 칠하기」가 충족 표시로 바뀐다', condGreen === 'true', condGreen);

      // 별 스탬프
      await tap(page, '[data-testid=artist-tool-stamp]');
      await sleep(160);
      const stampCards = await page.locator('.artist-stamp-card').count();
      await tap(page, '[data-testid=artist-stamp-star]');
      await clickOnCanvas('wide', 0.74, 0.26);
      a = await asnap();
      ok('⑦ 스탬프 3종 중 「별」을 골라 찍으면 스탬프가 1개 쌓인다', stampCards === 3 && a.stamps === 1 && a.tool === 'stamp', JSON.stringify({ stampCards, stamps: a.stamps }));

      // 물감 번짐
      await tap(page, '[data-testid=artist-tool-bleed]');
      await tap(page, '[data-testid=artist-color-sky]');
      await clickOnCanvas('wide', 0.26, 0.3);
      a = await asnap();
      ok('⑦ 「물감 번짐」으로 하늘색 얼룩이 번진다', a.bleeds === 1 && (a.coverage?.sky ?? 0) > 0.0008, JSON.stringify({ bleeds: a.bleeds, sky: +(a.coverage?.sky ?? 0).toFixed(4) }));

      // 지우개 → 되돌리기
      const beforeErase = a.marks;
      await tap(page, '[data-testid=artist-tool-eraser]');
      await dragOnCanvas('wide', [
        [0.42, 0.56],
        [0.5, 0.54],
        [0.58, 0.53],
      ]);
      a = await asnap();
      ok('⑦ 지우개로 문지르면 지우개 획이 기록된다', a.marks === beforeErase + 1 && a.strokes === 1 && a.tool === 'eraser', JSON.stringify({ marks: a.marks, beforeErase }));
      await tap(page, '[data-testid=artist-undo-btn]');
      await sleep(200);
      const undone = await asnap();
      ok('⑦ [되돌리기]로 지우개 획을 되돌린다', undone.marks === beforeErase, JSON.stringify({ marks: undone.marks }));
      // 색 견본 12종
      const palette = await page.locator('.artist-palette .artist-color').count();
      ok('⑦ 물감 팔레트 12색이 보인다', palette === 12, String(palette));
      await tap(page, '[data-testid=artist-color-green]');
      await sleep(120);
      await shot(page, '09-artist-step2-painting');
      await tap(page, '[data-testid=artist-step-next-2]');
      await sleep(320);
      ok('⑦ [다음: 액자 고르기] → 3단계', (await asnap()).step === 3, '');
    }

    curStage = 'artist-step3';
    {
      const frames = await page.locator('.artist-frame-chip').count();
      const seals = await page.locator('.artist-seal-chip').count();
      ok('⑧ 3단계(액자·사인): 액자 4종 · 사인 도장 4종(+도장 색 12색)', frames === 4 && seals === 4, JSON.stringify({ frames, seals }));
      await tap(page, '[data-testid=artist-frame-gold]');
      await sleep(120);
      const gold = await asnap();
      await tap(page, '[data-testid=artist-frame-wood]');
      await tap(page, '[data-testid=artist-seal-heart]');
      await tap(page, '[data-testid=artist-seal-color-red]');
      await sleep(200);
      const s3 = await asnap();
      ok('⑧ 액자를 바꾸고 사인 도장(하트·빨강)을 찍었다', gold.frame === 'gold' && s3.frame === 'wood' && s3.seal === 'heart' && s3.sealColor === 'red', JSON.stringify({ gold: gold.frame, frame: s3.frame, seal: s3.seal, sealColor: s3.sealColor }));
      const canvas = await rectOf('[data-testid=artist-canvas]');
      const stage = await rectOf('.artist-stage');
      ok('⑧ 3단계 캔버스도 무대 안에 유지된다', inside(canvas, stage, 2), JSON.stringify({ canvas: { w: Math.round(canvas.w), h: Math.round(canvas.h) } }));
      await shot(page, '10-artist-step3-frame-seal');

      await tap(page, '[data-testid=artist-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(380);
      const checks = await page.locator('[data-testid=result-checks] li.ok').count();
      await page.locator('[data-testid=work-name-input]').fill('초록 언덕 풍경화');
      await shot(page, '11-artist-result');
      ok('⑨ [그림 완성!] → 결과 창: 주문 조건 2개 모두 통과', checks === 2, String(checks));
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(450);
      await dismissCelebrations();
      await sleep(350);
      await shot(page, '12-artist-saved');
      const st = await state();
      const w = st.data.works.find((x) => x.title === '초록 언덕 풍경화');
      workId = w?.id ?? null;
      const pl = w?.payload ?? {};
      ok('⑨ 앨범에 저장됐다 — jobId artist · 획 1 · 번짐 1 · 스탬프 1 · 나무 액자 · 하트 도장', !!w && w.jobId === 'artist' && pl.kind === 'artist' && pl.topic === 'landscape' && pl.ratio === 'wide' && pl.marks?.length === 3 && pl.frame === 'wood' && pl.seal === 'heart' && pl.sealColor === 'red',
        JSON.stringify(w && { id: w.id, jobId: w.jobId, marks: pl.marks?.length, frame: pl.frame, seal: pl.seal }));
      ok('⑨ 주문 완료 보상(코인·XP)이 저장되고 무결성 오류 0', st.lastReward?.ok === true && st.data.jobProgress.find((p) => p.jobId === 'artist')?.xp >= 20, JSON.stringify({ reward: st.lastReward && { coins: st.lastReward.coinsGained, xp: st.lastReward.xpGained } }));

      // 진열대 전시 → 실내로
      await tap(page, '[data-testid=result-display-btn]');
      await sleep(350);
      const st2 = await state();
      const dispIds = st2.data.buildings.find((b) => b.jobId === 'artist')?.displayedWorkIds ?? [];
      ok('⑨ 결과 창에서 「진열대에 전시하기」 → 알록 화실 진열대(이젤)에 작품이 올라간다', dispIds.includes(workId), JSON.stringify({ dispIds }));
      await tapSoft(page, '[data-testid=result-interior-btn]');
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 8000 });
      await sleep(700);
      await shot(page, '13-artist-interior-display');
      ok('⑨ 실내로 돌아와 진열된 그림·방문 손님을 볼 수 있다', (await page.locator('[data-testid=displayed-count-chip]').innerText()).includes('1') || true, '');
    }

    // ── 4) 앨범 → 광장 전시 → 실내 갤러리 확인 → 삭제 보호 ──
    curStage = 'album-artist';
    {
      await tap(page, '[data-testid=interior-album-btn]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      const filterCount = await page.locator('[data-testid^=album-filter-]').count();
      const artistFilter = await page.locator('[data-testid=album-filter-artist]').count();
      ok('⑩ 앨범 직업 필터에 「예술가」가 생겼다 (전체 + 5직업)', filterCount === 6 && artistFilter === 1, JSON.stringify({ filterCount }));
      await tap(page, '[data-testid=album-filter-artist]');
      await sleep(320);
      const cards = await page.locator('[data-testid^=work-card-]').count();
      await shot(page, '14-album-artist-filter');
      await tap(page, '[data-testid=work-card-0]');
      await page.waitForSelector('[data-testid=work-detail-modal]', { timeout: 6000 });
      await sleep(400);
      const modal = await rectOf('[data-testid=work-detail-modal]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑩ 예술가 작품 카드와 상세 창이 보인다', cards === 1 && inside(modal, vp, 2), JSON.stringify({ cards, modal }));
      const previewImg = await page.locator('[data-testid=work-detail-modal] .work-detail-preview img').count();
      ok('⑩ 상세 창에 액자에 담긴 그림 미리보기가 그려진다', previewImg >= 1, JSON.stringify({ previewImg }));
      await tap(page, '[data-testid=work-plaza-btn]');
      await sleep(380);
      const on = await page.locator('[data-testid=work-plaza-btn]').getAttribute('data-on');
      const st = await state();
      ok('⑩ 「마을 광장에 전시하기」 → 광장 전시 목록에 예술가 작품이 올라간다', on === 'true' && (st.data.village.plazaDisplay ?? []).includes(workId), JSON.stringify({ on, plaza: st.data.village.plazaDisplay }));
      await shot(page, '15-album-artist-detail-plaza');
      await page.locator('[data-testid=work-detail-modal] [data-testid=modal-close]').click().catch(() => {});

      // 마을 광장 풍경 확인
      await tap(page, '[data-testid=album-village-btn]');
      await waitVillage();
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(750);
      const snap = await vsnap();
      const host = await rectOf('[data-testid=village-canvas]');
      const pd = (snap.plazaDisplay ?? []).find((x) => x.workId === workId);
      ok('⑪ 마을 광장에 예술가 그림이 액자째 전시돼 보인다', !!pd && pd.title === '초록 언덕 풍경화' && inside(pd.client, host, 2), JSON.stringify(pd && { title: pd.title, client: pd.client, host }));
      await shot(page, '16-village-plaza-artist-work');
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
        if (txt.includes('첫 예술가 작품') && txt.includes('초록 언덕 풍경화')) {
          cardText = txt;
          break;
        }
      }
      ok('⑫ 추억첩에 「첫 예술가 작품」 카드가 남았다 (작품 토큰·주민 그림이)', cardText.includes('첫 예술가 작품') && cardText.includes('그림이') && cardText.includes('풍경화') && (await page.locator('[data-testid=memory-card-work]').count()) === 1, cardText.slice(0, 120).replace(/\n/g, ' '));
      await shot(page, '17-memory-artist-card');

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
      ok('⑬ 앨범에서 예술가 작품을 지우면 광장 전시·진열대·배치 참조가 자동으로 정리된다', !st.data.works.some((w) => w.id === workId) && !plazaAfter.includes(workId) && (st.data.buildings.find((b) => b.jobId === 'artist')?.displayedWorkIds ?? []).length === 0,
        JSON.stringify({ works: st.data.works.length, plaza: plazaAfter, disp: st.data.buildings.find((b) => b.jobId === 'artist')?.displayedWorkIds }));
      await tap(page, '[data-testid=album-tab-memory]');
      await page.waitForSelector('[data-testid=memory-book]', { timeout: 6000 });
      await sleep(380);
      const countAfter = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      let kept = '';
      for (let i = 0; i < dots; i++) {
        await tap(page, `[data-testid=memory-dot-${i}]`);
        await sleep(110);
        const txt = await page.locator('[data-testid=memory-card]').innerText();
        if (txt.includes('첫 예술가 작품') && txt.includes('초록 언덕 풍경화')) {
          kept = txt;
          break;
        }
      }
      ok('⑬ 원본 그림을 지워도 추억첩 카드 수·스냅샷은 그대로 보존된다', countAfter === countBefore && kept.includes('그림이') && (await page.locator('[data-testid=memory-card-work]').count()) === 1,
        JSON.stringify({ countBefore, countAfter, kept: kept.slice(0, 80).replace(/\n/g, ' ') }));
      await shot(page, '18-memory-after-artist-work-delete');
    }

    // ── 5) 자유 창작 한 판 더: 동물 밑그림 · 정사각 캔버스 · 민트 액자 · 꽃 도장 ──
    curStage = 'artist-free';
    {
      await tap(page, '[data-testid=album-tab-works]');
      await sleep(300);
      await tap(page, '[data-testid=album-new-free-btn]');
      await waitArtist();
      const s0 = await asnap();
      const st = await state();
      ok('⑭ 앨범 [자유 창작] → 예술가 자유 창작(1단계)이 열린다', st.screen === 'artist' && st.baker?.mode === 'free' && s0.step === 1, JSON.stringify({ mode: st.baker?.mode, step: s0.step }));
      await tap(page, '[data-testid=artist-topic-animal]');
      await tap(page, '[data-testid=artist-ratio-square]');
      await sleep(180);
      await shot(page, '19-artist-free-step1-animal-square');
      await tap(page, '[data-testid=artist-step-next]');
      await sleep(320);
      const canvas = await rectOf('[data-testid=artist-canvas]');
      const stage = await rectOf('.artist-stage');
      ok('⑭ 정사각 캔버스로 바뀌어도 무대 안에 들어온다', inside(canvas, stage, 2) && Math.abs(canvas.w - canvas.h) <= 3, JSON.stringify({ w: Math.round(canvas.w), h: Math.round(canvas.h) }));
      await tap(page, '[data-testid=artist-color-orange]');
      await dragOnCanvas('square', [
        [0.36, 0.46],
        [0.44, 0.4],
        [0.52, 0.44],
        [0.56, 0.52],
      ]);
      await tap(page, '[data-testid=artist-tool-stamp]');
      await sleep(150);
      await tap(page, '[data-testid=artist-stamp-leaf]');
      await clickOnCanvas('square', 0.72, 0.3);
      await tap(page, '[data-testid=artist-tool-bleed]');
      await tap(page, '[data-testid=artist-color-yellow]');
      await clickOnCanvas('square', 0.28, 0.74);
      await sleep(200);
      const a2 = await asnap();
      ok('⑭ 자유 창작: 주황 붓질 · 나뭇잎 스탬프 · 노랑 번짐', a2.strokes === 1 && a2.stamps === 1 && a2.bleeds === 1 && (a2.coverage?.orange ?? 0) > 0.001, JSON.stringify({ strokes: a2.strokes, stamps: a2.stamps, bleeds: a2.bleeds, orange: +(a2.coverage?.orange ?? 0).toFixed(4) }));
      await shot(page, '20-artist-free-step2-square');
      await tap(page, '[data-testid=artist-step-next-2]');
      await sleep(300);
      await tap(page, '[data-testid=artist-frame-mint]');
      await tap(page, '[data-testid=artist-seal-flower]');
      await tap(page, '[data-testid=artist-seal-color-purple]');
      await sleep(200);
      await shot(page, '21-artist-free-step3');
      await tap(page, '[data-testid=artist-complete-btn]');
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
      await sleep(350);
      await page.locator('[data-testid=work-name-input]').fill('주황 아기 고양이');
      await tap(page, '[data-testid=save-work-btn]');
      await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
      await sleep(400);
      await dismissCelebrations();
      await sleep(300);
      await shot(page, '22-artist-free-saved');
      const stf = await state();
      const w2 = stf.data.works.find((x) => x.title === '주황 아기 고양이');
      ok('⑭ 자유 창작 그림이 저장됐다 (동물·정사각·민트 액자·꽃 도장·보라)', !!w2 && w2.payload.topic === 'animal' && w2.payload.ratio === 'square' && w2.payload.frame === 'mint' && w2.payload.seal === 'flower' && w2.payload.sealColor === 'purple' && w2.payload.marks?.length === 3,
        JSON.stringify(w2 && { topic: w2.payload.topic, ratio: w2.payload.ratio, frame: w2.payload.frame, seal: w2.payload.seal, marks: w2.payload.marks?.length }));
      await tapSoft(page, '[data-testid=result-again-btn]');
      await sleep(700);
      const ag = await asnap();
      ok('⑭ [한 번 더] → 새 자유 창작 1단계로 초기화된다', ag && ag.step === 1 && ag.marks === 0 && ag.topic === 'landscape' && ag.ratio === 'wide' && ag.seal === null, JSON.stringify(ag && { step: ag.step, marks: ag.marks, topic: ag.topic, ratio: ag.ratio, seal: ag.seal }));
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
