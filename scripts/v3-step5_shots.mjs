/**
 * v3 5단계 검증 + 스크린샷 (Playwright)
 *  - 무직 주인공 시작 → 빈 광장 → 첫 가게 배치 + 전담 크루(추천 프리셋 [이대로 바로 열기] / [직접 꾸미기])
 *  - 이벤트/첫 작품 → 마을 추억첩 카드 자동 기록 → 카드 넘겨보기 · 제목/스티커 편집
 *  - 원본 작품 삭제 후에도 추억첩 스냅샷(작품 미니 토큰·문구) 보존
 *  - 마을 성장: Lv.2 분수·꽃 화단 → Lv.3 노점·가로등 → Lv.4 무대·축하 배너 (축하 카드 · 추억첩 기록)
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800 (콘솔/페이지 오류 0)
 *  - 로컬: npm run build 후 node scripts/v3-step5_shots.mjs (vite preview 자동 실행)
 *  - 라이브: URL=https://my-town-roan.vercel.app/ OUT=screenshots/v3-step5-live node scripts/v3-step5_shots.mjs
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
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step5');
const PORT = Number(process.env.PORT ?? 4355);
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

const BAKER_OK = { kind: 'baker', shape: 'cookie', doughColor: 'butter', bake: 'perfect', bakeMeter: 0.5, cream: 'pink', toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }] };
const FLORIST_OK = { kind: 'florist', style: 'bouquet', flower: 'rose', leaf: 'green', trimmed: 3, water: 0.7, waterLevel: 'perfect', wrap: 'cream', ribbon: 'lavender', card: 'heart' };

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
      // CSS 로 둥실거리는 안내 배지처럼 '안정' 대기에서 막히면 강제 클릭
      await loc.click({ timeout: 5000, force: true });
    }
  };
  const tapSoft = async (p, sel) => {
    // 화면을 바로 넘기거나 모달을 닫는 버튼은 클릭 순간 DOM 이 사라져 Playwright 가 클릭 재시도를 타임아웃까지 반복한다 → DOM click 으로 한 번 누른다
    await p.evaluate((s) => { const el = document.querySelector(s); if (el) el.click(); }, sel);
    await sleep(80);
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const rectOf = (sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, sel);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const inter = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);
  };
  const kindsOf = async () => {
    const st = await state();
    return (st.data?.village?.memoryBook ?? []).map((e) => e.kind);
  };
  /** 떠 있는 축하 카드(이벤트 → 성장 순서)를 모두 닫는다 — 다음 화면 조작을 가리지 않게 */
  const dismissCelebrations = async () => {
    for (let i = 0; i < 5; i++) {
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

  try {
    // ── 0) 새 마을 시작: 마을 이름 → 무직 주인공 → 빈 광장 ──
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
    {
      const noteVisible = (await page.locator('[data-testid=create-free-hero-note]').count()) > 0;
      const jobCards = await page.locator('[data-testid^=job-card-]').count();
      ok('① 새 마을 시작 1단계: 마을 이름만 정한다(첫 직업·첫 가게를 먼저 고르지 않음)', noteVisible && jobCards === 0 && (await page.locator('[data-testid=village-name-input]').count()) === 1,
        JSON.stringify({ noteVisible, jobCards }));
      await page.locator('[data-testid=village-name-input]').fill('소담 마을');
      await shot(page, '01-create-village-name');
      await tap(page, '[data-testid=to-resident-btn]');
    }

    curStage = 'create-protagonist';
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(260);
    {
      const mode = await page.locator('[data-testid=create-resident-screen]').getAttribute('data-mode');
      const hud = await page.locator('.hud-right .hud-badge').innerText();
      const fixed = await page.locator('[data-testid=dress-job-fixed]').innerText();
      ok('① 내 대표 주인공 만들기: 직업에 묶이지 않은 「마을 주인공」으로 만든다', mode === 'new-village' && hud.includes('마을 주인공') && fixed.includes('어떤 가게든'),
        JSON.stringify({ mode, hud, fixed }));
      await page.locator('[data-testid=resident-name-input]').fill('하늘이');
      await shot(page, '02-create-protagonist');
      await tapSoft(page, '[data-testid=enter-village-btn]');
    }

    curStage = 'empty-plaza';
    await waitVillage();
    {
      const st = await state();
      const d = st.data;
      const hero = d.residents.find((r) => r.id === d.village.protagonistId);
      ok('② 빈 광장 입장: 가게 0곳 · 주인공 jobId 없음 · 빈터 10곳', d.buildings.length === 0 && hero && hero.jobId === null && Object.values(d.village.plotAssignments).every((v) => v === null),
        JSON.stringify({ buildings: d.buildings.length, heroJob: hero?.jobId, name: hero?.name }));
      const chip = await page.locator('[data-testid=player-chip]').innerText();
      ok('② 상단 주인공 칩: 이름 + 「마을 주인공」, 꾸미기 버튼 분리', chip.includes('하늘이') && chip.includes('마을 주인공') && (await page.locator('[data-testid=edit-protagonist-btn]').count()) === 1, chip);
      const hint = await page.locator('[data-testid=village-hint]').innerText();
      ok('② 빈 광장 안내: 빈터를 눌러 첫 가게를 지어 보라는 안내가 뜬다', hint.includes('빈터') && hint.includes('첫 가게'), hint);
      const badge = await page.locator('[data-testid=village-growth-badge]').innerText();
      ok('② 마을 성장 배지: Lv.1 초기 광장', badge.includes('Lv.1') && badge.includes('초기 광장'), badge);
      const kinds = await kindsOf();
      ok('② 첫걸음 추억 카드가 추억첩에 기록되어 있다', kinds.length === 1 && kinds[0] === 'start', JSON.stringify(kinds));
      const snap = await vsnap();
      ok('② 성장 Lv.1: 아직 광장 풍경(분수·노점·무대)이 없다', snap.growth?.level === 1 && (snap.growth?.items?.length ?? 0) === 0, JSON.stringify(snap.growth));
      await shot(page, '03-empty-plaza');
    }

    // ── 1) 첫 가게 짓기: 빈터 → 가게 고르기 → 전담 크루 추천 프리셋 → [이대로 바로 열기] ──
    curStage = 'build-first-shop';
    {
      await tap(page, '[data-testid=village-hint]'); // 빈터를 눌러 첫 가게 짓기
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 8000 });
      await sleep(300);
      const cost = await page.locator('[data-testid=build-cost]').innerText();
      ok('③ 첫 가게 짓기 모달: 비용이 무료(첫 가게)', cost.includes('무료'), cost);
      await tap(page, '[data-testid=build-job-baker]');
      await page.locator('[data-testid=build-shop-name]').fill('달콤 베이커리');
      await sleep(200);
      const crewName = await page.locator('[data-testid=build-crew-name]').innerText();
      const quick = await rectOf('[data-testid=build-crew-quick-btn]');
      const custom = await rectOf('[data-testid=build-crew-custom-btn]');
      const modal = await rectOf('.modal-card, [data-testid=build-shop-modal]');
      ok('③ 건물을 세울 때 전담 크루 추천 이름·외형 프리셋을 먼저 보여 준다', crewName.includes('콩이') && crewName.includes('제빵사') && (await page.locator('[data-testid=build-crew-card] .avatar-img').count()) >= 1, crewName);
      ok('③ [이대로 바로 열기]·[직접 꾸미기] 두 선택 버튼이 모달 안에 보인다', !!quick && !!custom && inside(quick, modal, 4) && inside(custom, modal, 4), JSON.stringify({ quick, custom, modal }));
      await shot(page, '04-build-crew-preset');
      await tapSoft(page, '[data-testid=build-crew-quick-btn]');
    }

    curStage = 'quick-crew-growth';
    {
      await page.waitForSelector('[data-testid=growth-celebration]', { timeout: 8000 });
      await sleep(450);
      const st = await state();
      const d = st.data;
      const crew = d.residents.find((r) => !r.isGuide && r.jobId === 'baker' && r.id !== d.village.protagonistId);
      ok('④ [이대로 바로 열기]: 첫 가게와 함께 전담 크루(콩이)가 생긴다', d.buildings.length === 1 && d.buildings[0].jobId === 'baker' && crew && crew.name === '콩이', JSON.stringify({ buildings: d.buildings.map((b) => b.jobId), crew: crew?.name }));
      ok('④ 주인공은 여전히 무직 「마을 주인공」으로 남는다', d.residents.find((r) => r.id === d.village.protagonistId)?.jobId === null, '');
      const celText = await page.locator('[data-testid=growth-celebration]').innerText();
      ok('④ 첫 가게를 열면 마을 성장 Lv.2(중앙 분수·꽃 화단) 축하 카드가 뜬다', celText.includes('Lv.2') && celText.includes('중앙 분수'), celText.slice(0, 120));
      const ce = await rectOf('[data-testid=growth-celebration]');
      const vp = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('④ 성장 축하 카드가 화면 안에 들어온다', inside(ce, vp, 2), JSON.stringify({ ce }));
      await shot(page, '05-growth-celebration-lv2');
      await tapSoft(page, '[data-testid=growth-celebration-ok]');
      await sleep(350);
      ok('④ 축하를 닫으면 카드가 사라진다', (await rectOf('[data-testid=growth-celebration]')) === null, '');
      const kinds = await kindsOf();
      ok('④ 개업·성장 추억 카드가 추억첩에 남는다', kinds.includes('shop') && kinds.includes('growth'), JSON.stringify(kinds));
      // 전체 보기로 광장 풍경 확인
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(650);
      const snap = await vsnap();
      const host = await rectOf('[data-testid=village-canvas]');
      const items = snap.growth?.items ?? [];
      const kinds2 = items.map((it) => it.kind).sort();
      ok('⑤ 성장 Lv.2 광장 풍경: 중앙 분수 1 + 꽃 화단 2가 마을에 그려진다', snap.growth?.level === 2 && items.length === 3 && kinds2.join(',') === 'flowerbed,flowerbed,fountain',
        JSON.stringify({ level: snap.growth?.level, items: items.map((it) => [it.id, it.kind, Math.round(it.x), Math.round(it.y)]) }));
      ok('⑤ 성장 풍경이 화면(전체 보기) 안에 보이고, 광장 전시·가게와 겹치지 않는다', items.every((it) => inside(it.client, host, 2)) && items.every((it) => !inter(it.client, snap.plazaDisplay?.[0]?.client)),
        JSON.stringify({ host, first: items[0]?.client }));
      const badge = await page.locator('[data-testid=village-growth-badge]').innerText();
      ok('⑤ 마을 성장 배지: Lv.2 · 중앙 분수', badge.includes('Lv.2') && badge.includes('분수'), badge);
      await shot(page, '06-village-growth-lv2');
    }

    // ── 2) 첫 작품 + 이벤트 완료 → 추억첩 기록 ──
    curStage = 'first-work-event';
    {
      const res = await page.evaluate(async (payload) => {
        const r = await window.__MY_TOWN__.getState().saveFreeCreation('첫 꿀 쿠키', payload);
        await new Promise((x) => setTimeout(x, 400));
        return { ok: r.ok, workId: r.workId };
      }, BAKER_OK);
      await sleep(450);
      const st = await state();
      const doneMain = (st.data.village.villageEvents?.events ?? []).find((e) => e.status === 'done' && e.scope === 'main');
      ok('⑥ 자유 창작으로 첫 작품을 완성하면 첫 작품 추억 카드가 남는다', res.ok && (await kindsOf()).includes('first-work'), JSON.stringify(res));
      ok('⑥ 첫 작품이 그 가게의 소식 이벤트 단계를 채워 메인 소식이 완료된다', !!doneMain && doneMain.steps.every((s) => s.done), JSON.stringify(doneMain && { id: doneMain.eventId, title: doneMain.title, status: doneMain.status }));
      await page.waitForSelector('[data-testid=event-celebration]', { timeout: 6000 });
      const celText = await page.locator('[data-testid=event-celebration]').innerText();
      ok('⑥ 이벤트 완료 축하 카드가 뜨고 코인·단골 도장이 보인다', celText.includes('완료') && celText.includes('단골 도장'), celText.slice(0, 120));
      await shot(page, '07-event-celebration');
      await dismissCelebrations();
      const kinds = await kindsOf();
      ok('⑥ 이벤트 완료 추억 카드가 추억첩에 기록된다', kinds.includes('event'), JSON.stringify(kinds));
      await tap(page, '[data-testid=open-news]');
      await page.waitForSelector('[data-testid=news-board]', { timeout: 6000 });
      await sleep(300);
      await shot(page, '08-news-board-after-done');
      await page.locator('[data-testid=news-board] [data-testid=modal-close]').click().catch(() => {});
      await sleep(300);
    }

    // ── 3) 두 번째 가게: [직접 꾸미기] 로 전담 크루 이름·외형 커스터마이징 ──
    curStage = 'second-shop-custom';
    {
      await page.evaluate(async () => {
        const st = window.__MY_TOWN__.getState();
        // 두 번째 가게에서도 성장 단계가 2로 유지되도록 완료 소식 수를 비워 둔다(성장 단계는 내려가지 않음)
        await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 500, completedEvents: [] } });
        window.__MY_TOWN__.getState().openBuildShop('p2');
      });
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 6000 });
      await sleep(300);
      await tap(page, '[data-testid=build-job-florist]');
      await page.locator('[data-testid=build-shop-name]').fill('꽃송이 꽃집');
      await sleep(200);
      const presetName = await page.locator('[data-testid=build-crew-name]').innerText();
      ok('⑦ 두 번째 가게(꽃집)도 전담 크루 추천 프리셋(루루)을 먼저 보여 준다', presetName.includes('루루') && presetName.includes('플로리스트'), presetName);
      await tapSoft(page, '[data-testid=build-crew-custom-btn]');
      await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 8000 });
      await sleep(300);
      const mode = await page.locator('[data-testid=create-resident-screen]').getAttribute('data-mode');
      const prefill = await page.locator('[data-testid=resident-name-input]').inputValue();
      ok('⑦ [직접 꾸미기]: 기존 캐릭터 꾸미기 화면이 추천 이름이 채워진 채 열린다', mode === 'new-shop' && prefill === '루루', JSON.stringify({ mode, prefill }));
      await page.locator('[data-testid=resident-name-input]').fill('꽃친구');
      await tap(page, '[data-testid=dress-tab-hair]');
      await sleep(150);
      await tap(page, '[data-testid=hair-ponytail]');
      await sleep(150);
      await shot(page, '09-crew-customize');
      await tapSoft(page, '[data-testid=enter-village-btn]');
      await waitVillage();
      const st = await state();
      const d = st.data;
      const crew = d.residents.find((r) => !r.isGuide && r.jobId === 'florist' && r.id !== d.village.protagonistId);
      ok('⑦ [직접 꾸미기]로 바꾼 이름·머리로 꽃집 전담 크루가 생긴다', d.buildings.length === 2 && crew?.name === '꽃친구' && crew?.appearance.hairStyle === 'ponytail', JSON.stringify({ buildings: d.buildings.map((b) => b.jobId), crew: crew && [crew.name, crew.appearance.hairStyle] }));
      ok('⑦ 주인공은 그대로이고, 두 가게 모두 전담 크루가 1:1로 있다', d.residents.filter((r) => !r.isGuide && r.id !== d.village.protagonistId && (r.jobId === 'baker' || r.jobId === 'florist')).length === 2, '');
      await dismissCelebrations();
      const lvNow = (await state()).data.village.growthLevel;
      ok('⑦ 두 가게가 된 시점: 마을 성장은 아직 Lv.2(다음 단계를 기다린다)', lvNow === 2, JSON.stringify({ growthLevel: lvNow }));
    }

    // ── 4) 마을 추억첩 UI: 열기 → 넘겨보기 → 제목·스티커 편집 → 원본 작품 삭제 후 보존 ──
    curStage = 'memory-book';
    let memoryCountBefore = 0;
    let deletedWorkTitle = '';
    let snapshotCardText = '';
    {
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(400);
      ok('⑧ 앨범에 「내 작품 앨범 / 마을 추억첩」 탭이 있다', (await page.locator('[data-testid=album-tab-works]').count()) === 1 && (await page.locator('[data-testid=album-tab-memory]').count()) === 1, '');
      await tap(page, '[data-testid=album-tab-memory]');
      await page.waitForSelector('[data-testid=memory-book]', { timeout: 6000 });
      await sleep(350);
      const count = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      memoryCountBefore = count;
      const countText = await page.locator('[data-testid=memory-count]').innerText();
      const card = await rectOf('[data-testid=memory-card]');
      const body = await rectOf('.album-body');
      ok('⑧ 마을 추억첩: 카드가 시간순으로 기록되어 있고 넘겨보기(N / 전체)가 보인다', count >= 5 && countText.trim().startsWith(String(count)) && countText.includes(String(count)), JSON.stringify({ count, countText }));
      ok('⑧ 추억 카드가 앨범 본문 안에 들어오고 화면을 넘치지 않는다', inside(card, body, 2), JSON.stringify({ card, body }));
      await shot(page, '10-memory-book');
      // 이전 카드로 넘겨보기
      await tap(page, '[data-testid=memory-prev]');
      await sleep(250);
      const idx1 = await page.locator('[data-testid=memory-card]').getAttribute('data-index');
      ok('⑧ [이전] 버튼으로 앞 추억 카드를 넘겨 볼 수 있다', Number(idx1) === count - 2, JSON.stringify({ idx1 }));
      // 제목 바꾸기 + 스티커
      await tap(page, '[data-testid=memory-title-edit]');
      await page.locator('[data-testid=memory-title-input]').fill('우리 마을의 멋진 하루');
      await tap(page, '[data-testid=memory-title-save]');
      await sleep(300);
      const editedTitle = await page.locator('[data-testid=memory-card-title]').innerText();
      await tap(page, '[data-testid=memory-sticker-0]');
      await sleep(300);
      const sticker = (await page.locator('[data-testid=memory-card-sticker]').count()) > 0;
      ok('⑧ 추억 카드의 제목을 바꾸고 스티커를 붙일 수 있다', editedTitle === '우리 마을의 멋진 하루' && sticker, JSON.stringify({ editedTitle, sticker }));
      await shot(page, '11-memory-card-edited');
      // 첫 작품 추억 카드 찾기(시간순: 오래된 카드부터)
      const dots = await page.locator('[data-testid^=memory-dot-]').count();
      let firstWorkIdx = -1;
      for (let i = 0; i < dots; i++) {
        await tap(page, `[data-testid=memory-dot-${i}]`);
        await sleep(120);
        const t = await page.locator('[data-testid=memory-card-title]').innerText();
        const txt = await page.locator('[data-testid=memory-card]').innerText();
        if (txt.includes('첫 제빵사 작품') && txt.includes('첫 꿀 쿠키')) {
          firstWorkIdx = i;
          snapshotCardText = txt;
          deletedWorkTitle = '첫 꿀 쿠키';
          break;
        }
      }
      ok('⑧ 첫 작품 추억 카드에 작품 미니 스토리 토큰과 관련 주민(하늘이·콩이)이 보인다', firstWorkIdx >= 0 && snapshotCardText.includes('하늘이') && snapshotCardText.includes('콩이') && (await page.locator('[data-testid=memory-card-work]').count()) === 1,
        JSON.stringify({ firstWorkIdx, text: snapshotCardText.slice(0, 120) }));
      await shot(page, '12-memory-first-work-card');

      // 원본 작품 삭제 → 추억첩 보존 확인
      await tap(page, '[data-testid=album-tab-works]');
      await sleep(300);
      await tap(page, '[data-testid=work-card-0]');
      await page.waitForSelector('[data-testid=work-detail-modal]', { timeout: 6000 });
      await sleep(250);
      const detailTitle = await page.locator('#work-rename-input').inputValue();
      await tap(page, '[data-testid=work-delete-btn]');
      await page.waitForSelector('[data-testid=delete-confirm]', { timeout: 4000 });
      await tapSoft(page, '[data-testid=work-delete-confirm]');
      await sleep(600);
      const stDel = await state();
      ok('⑨ 앨범에서 원본 첫 작품을 지웠다', detailTitle === '첫 꿀 쿠키' && !stDel.data.works.some((w) => w.title === '첫 꿀 쿠키'), JSON.stringify({ works: stDel.data.works.map((w) => w.title) }));
      await tap(page, '[data-testid=album-tab-memory]');
      await sleep(350);
      const countAfter = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      let keptText = '';
      for (let i = 0; i < dots; i++) {
        await tap(page, `[data-testid=memory-dot-${i}]`);
        await sleep(110);
        const txt = await page.locator('[data-testid=memory-card]').innerText();
        if (txt.includes('첫 제빵사 작품') && txt.includes('첫 꿀 쿠키')) {
          keptText = txt;
          break;
        }
      }
      ok('⑨ 원본 작품을 지워도 추억첩 카드 수·스냅샷(제목·토큰·주민)은 그대로 보존된다', countAfter === memoryCountBefore && keptText.includes('첫 꿀 쿠키') && keptText.includes('하늘이') && (await page.locator('[data-testid=memory-card-work]').count()) === 1,
        JSON.stringify({ memoryCountBefore, countAfter, kept: keptText.slice(0, 100) }));
      await shot(page, '13-memory-after-work-delete');
      // 마을로 복귀
      await tap(page, '[data-testid=album-village-btn]');
      await waitVillage();
    }

    // ── 5) 세 번째 가게 → 성장 Lv.3 (거리 노점 · 가로등) ──
    curStage = 'growth-lv3';
    {
      await page.evaluate(async () => {
        const st = window.__MY_TOWN__.getState();
        // 2개 가게(4점) + 완료 소식 1건(1점) = 5점(Lv.2) → 세 번째 가게를 열면 6+1=7점 → Lv.3
        await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 600, completedEvents: ['ev-a'] } });
        window.__MY_TOWN__.getState().openBuildShop('p3');
      });
      await page.waitForSelector('[data-testid=build-shop-modal]', { timeout: 6000 });
      await sleep(300);
      await tap(page, '[data-testid=build-job-fashion]');
      await page.locator('[data-testid=build-shop-name]').fill('반짝 부티크');
      await sleep(200);
      await tapSoft(page, '[data-testid=build-crew-quick-btn]');
      await page.waitForSelector('[data-testid=growth-celebration]', { timeout: 8000 });
      await sleep(450);
      const celText = await page.locator('[data-testid=growth-celebration]').innerText();
      ok('⑩ 세 번째 가게를 열면 마을 성장 Lv.3(거리 노점·가로등) 축하 카드가 뜬다', celText.includes('Lv.3') && celText.includes('거리 노점'), celText.slice(0, 120));
      await shot(page, '14-growth-celebration-lv3');
      await tapSoft(page, '[data-testid=growth-celebration-ok]');
      await sleep(300);
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(700);
      const snap = await vsnap();
      const items = snap.growth?.items ?? [];
      const kinds = items.map((it) => it.kind);
      ok('⑩ 성장 Lv.3 풍경: 분수·꽃 화단에 더해 거리 노점 1 + 가로등 3이 그려진다', snap.growth?.level === 3 && items.length === 7 && kinds.filter((k) => k === 'stall').length === 1 && kinds.filter((k) => k === 'lamp').length === 3,
        JSON.stringify({ level: snap.growth?.level, kinds }));
      await shot(page, '15-village-growth-lv3');
    }

    // ── 6) 다음 날 릴레이 이벤트 완료 + 단골 달성 → 성장 Lv.4 (작은 무대 · 축제 배너) ──
    curStage = 'growth-lv4';
    {
      const next = await page.evaluate(async () => {
        await window.__MY_TOWN__.getState().nextDay();
        await new Promise((r) => setTimeout(r, 350));
        const st = window.__MY_TOWN__.getState();
        const evs = (st.data.village.villageEvents?.events ?? []).filter((e) => e.status === 'active');
        const main = evs.find((e) => e.scope === 'main');
        return { day: st.data.village.day, main: main && { id: main.eventId, kind: main.kind, steps: main.steps.map((s) => s.jobId), guestId: main.guestId } };
      });
      ok('⑪ 다음 날: 가게 3개에 맞는 릴레이 소식(빵집 → 꽃집 → 광장 파티)이 만들어진다', next.main && next.main.steps[0] === 'baker' && next.main.steps[1] === 'florist' && next.main.steps[2] === null,
        JSON.stringify(next));
      // 단골 2회 상태로 맞추고, 자유 창작 2개로 릴레이 1·2단계 → 광장 파티로 완료
      if (next.main?.guestId) {
        await page.evaluate(async (gid) => {
          const st = window.__MY_TOWN__.getState();
          await st._saveNow({ ...st.data, village: { ...st.data.village, completedEvents: ['ev-a', 'ev-b', 'ev-c'], guestStamps: { ...(st.data.village.guestStamps ?? {}), [gid]: { stamps: 2, visits: 2 } } } });
        }, next.main.guestId);
      }
      const r1 = await page.evaluate(async (payload) => {
        const r = await window.__MY_TOWN__.getState().saveFreeCreation('릴레이 쿠키', payload);
        await new Promise((x) => setTimeout(x, 250));
        return { ok: r.ok };
      }, BAKER_OK);
      const r2 = await page.evaluate(async (payload) => {
        const r = await window.__MY_TOWN__.getState().saveFreeCreation('릴레이 꽃다발', payload);
        await new Promise((x) => setTimeout(x, 250));
        return { ok: r.ok };
      }, FLORIST_OK);
      const beforeParty = await state();
      const stillActive = (beforeParty.data.village.villageEvents.events ?? []).find((e) => e.eventId === next.main?.id);
      ok('⑪ 자유 창작 2개로 릴레이 1·2단계가 해결되고 광장 파티가 기다린다', r1.ok && r2.ok && stillActive?.status === 'active' && stillActive?.step === 2,
        JSON.stringify({ step: stillActive?.step, status: stillActive?.status }));
      await page.evaluate(async (eid) => {
        await window.__MY_TOWN__.getState().openFinaleParty(eid);
        await new Promise((r) => setTimeout(r, 350));
      }, next.main.id);
      await sleep(400);
      const stAfter = await state();
      const doneEv = (stAfter.data.village.villageEvents.events ?? []).find((e) => e.eventId === next.main?.id);
      const kinds = await kindsOf();
      ok('⑪ 광장 파티로 릴레이가 완료되고, 단골 달성 카드가 추억첩에 기록된다', doneEv?.status === 'done' && kinds.includes('regular') && kinds.includes('event'), JSON.stringify({ status: doneEv?.status, kinds }));
      // 이벤트 축하 → 성장 축하 Lv.4 순서로 뜬다
      await page.waitForSelector('[data-testid=event-celebration]', { timeout: 5000 });
      await tapSoft(page, '[data-testid=event-celebration-ok]');
      await sleep(350);
      await page.waitForSelector('[data-testid=growth-celebration]', { timeout: 5000 });
      const celText = await page.locator('[data-testid=growth-celebration]').innerText();
      ok('⑪ 이벤트 축하 다음에 마을 성장 Lv.4(작은 무대·축제 배너) 축하 카드가 뜬다', celText.includes('Lv.4') && celText.includes('작은 무대'), celText.slice(0, 120));
      await shot(page, '16-growth-celebration-lv4');
      await tapSoft(page, '[data-testid=growth-celebration-ok]');
      await sleep(300);
      await tap(page, '[data-testid=zoom-reset]');
      await sleep(750);
      const snap = await vsnap();
      const items = snap.growth?.items ?? [];
      const k2 = items.map((it) => it.kind);
      const host = await rectOf('[data-testid=village-canvas]');
      ok('⑪ 성장 Lv.4 풍경: 작은 무대 1 + 축제 배너 2가 더해져 모두 10개가 마을에 그려진다', snap.growth?.level === 4 && items.length === 10 && k2.filter((k) => k === 'stage').length === 1 && k2.filter((k) => k === 'banner').length === 2,
        JSON.stringify({ level: snap.growth?.level, kinds: k2 }));
      ok('⑪ 성장 풍경이 화면 안에 보인다', items.every((it) => inside(it.client, host, 2)), JSON.stringify({ first: items[0]?.client, host }));
      const badge = await page.locator('[data-testid=village-growth-badge]').innerText();
      ok('⑪ 마을 성장 배지: Lv.4 · 작은 무대', badge.includes('Lv.4') && badge.includes('작은 무대'), badge);
      await shot(page, '17-village-growth-lv4');
      const growthCards = (stAfter.data.village.memoryBook ?? []).filter((e) => e.kind === 'growth');
      ok('⑪ 성장 추억 카드가 단계마다(Lv.2·3·4) 추억첩에 기록된다', growthCards.length === 3, JSON.stringify(growthCards.map((e) => e.title)));
      const kindsFinal = await kindsOf();
      ok('⑪ 추억첩에 첫걸음·개업·성장·첫 작품·이벤트·단골 카드가 모두 모였다', ['start', 'shop', 'growth', 'first-work', 'event', 'regular'].every((k) => kindsFinal.includes(k)), JSON.stringify(kindsFinal));
      // 마지막으로 추억첩 전체 모습
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
      await sleep(350);
      await tap(page, '[data-testid=album-tab-memory]');
      await page.waitForSelector('[data-testid=memory-book]', { timeout: 6000 });
      await sleep(350);
      const finalCount = Number(await page.locator('[data-testid=memory-book]').getAttribute('data-count'));
      const finalCard = await rectOf('[data-testid=memory-card]');
      const body = await rectOf('.album-body');
      ok('⑪ 추억첩 최종: 카드 수가 이벤트·성장과 함께 늘고, 최신 카드가 화면 안에 들어온다', finalCount > memoryCountBefore && inside(finalCard, body, 2), JSON.stringify({ before: memoryCountBefore, finalCount }));
      await shot(page, '18-memory-book-final');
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
  // ONLY 로 일부 해상도만 다시 돌렸을 때도 summary.json 이 4개 해상도 결과를 모두 담도록, 돌리지 않은 해상도는 이전 summary-<key>.json 을 합친다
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
