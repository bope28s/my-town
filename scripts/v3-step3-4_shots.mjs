/**
 * v3 3+4단계 검증 + 스크린샷 (Playwright)
 *  - 작품의 마을 반영: 광장 전시 · 주민 옷 착용(마을 스프라이트 반영) · 앨범에서 전시/입히기 · 삭제 보호는 단위 테스트
 *  - 손님·단골(작품 기억) + 개업 가게 수 맞춤 이벤트: '오늘의 마을 소식' 보드 · 가게 지붕 뱃지 · 실내 동료 크루 안내 ·
 *    이미 만든 작품 전달 · 건너뛰기/다시 받기 · 손님 초대 · 3가게 릴레이 → 광장 파티 → 축하 카드
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800   (콘솔/페이지 오류 0)
 *  - 로컬: npm run build 후 vite preview / 라이브: URL=https://my-town-roan.vercel.app/ OUT=screenshots/v3-step3-4-live
 *  - 실행: node scripts/v3-step3-4_shots.mjs   (ONLY=912x440 로 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE = !!process.env.URL;
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step3-4');
const PORT = Number(process.env.PORT ?? 4344);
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

const WORKS = [
  {
    id: 'w-e2e-cookie',
    jobId: 'baker',
    type: 'free',
    title: '소식 쿠키',
    payload: { kind: 'baker', shape: 'cookie', doughColor: 'butter', bake: 'perfect', bakeMeter: 0.5, cream: 'pink', toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }] },
  },
  {
    id: 'w-e2e-bouquet',
    jobId: 'florist',
    type: 'free',
    title: '광장 꽃다발',
    payload: { kind: 'florist', style: 'bouquet', flower: 'rose', leaf: 'green', trimmed: 3, water: 0.7, waterLevel: 'perfect', wrap: 'cream', ribbon: 'lavender', card: 'heart' },
  },
  {
    id: 'w-e2e-tulip',
    jobId: 'florist',
    type: 'free',
    title: '봄 튤립 화분',
    payload: { kind: 'florist', style: 'pot', flower: 'tulip', leaf: 'green', trimmed: 3, water: 0.7, waterLevel: 'perfect', wrap: 'none', ribbon: 'none', card: 'none', pot: 'terracotta' },
  },
  {
    id: 'w-e2e-dress',
    jobId: 'fashion',
    type: 'free',
    title: '별무늬 드레스',
    payload: {
      kind: 'fashion',
      base: 'dress',
      strokes: [{ color: 'pink', size: 0.06, pts: [[0.35, 0.45], [0.65, 0.45], [0.5, 0.62], [0.35, 0.45]] }],
      patterns: [{ id: 'stars', x: 0.42, y: 0.55, color: 'yellow', size: 0.09 }],
      decos: [{ id: 'ribbon', x: 0.5, y: 0.36, scale: 1, rot: 0 }],
    },
  },
];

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
    await sleep(140);
  };
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot() ?? null);
  const activeEvents = async () => {
    const st = await state();
    const events = st.data?.village?.villageEvents?.events ?? [];
    return events.filter((e) => e.status === 'active');
  };
  const rectOf = (sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return b.width < 2 || b.height < 2 ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, sel);
  const inter = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  const inside = (r, host, pad = 1) => !!r && !!host && r.l >= host.l - pad && r.t >= host.t - pad && r.r <= host.r + pad && r.b <= host.b + pad;
  const waitVillage = async () => {
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__ && !!window.__MY_TOWN__.getData()?.village?.villageEvents?.events?.some((e) => e.status === 'active'), null, { timeout: 12000 });
    await sleep(650);
  };

  try {
    // ── 0) 새 마을 시작: p1 · 빵집 · 소식이 ──
    curStage = 'create';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(450);
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(220);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(260);
    await tap(page, '[data-testid=plot-pick-p1]');
    await tap(page, '[data-testid=job-card-baker]');
    await sleep(200);
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(240);
    await page.locator('[data-testid=resident-name-input]').fill('소식이');
    await tap(page, '[data-testid=enter-village-btn]');
    await waitVillage();

    // ── 1) 마을 진입: 오늘의 소식(메인 1 + 깜짝 1~2) · 지붕 뱃지 · 외부 손님(최대 3) ──
    curStage = 'village-events';
    {
      const st = await state();
      const evs = st.data.village.villageEvents.events;
      const active = evs.filter((e) => e.status === 'active');
      const main = active.filter((e) => e.scope === 'main');
      const sur = active.filter((e) => e.scope === 'surprise');
      ok('① 가게 1개(빵집) 마을: 메인 소식 1건(단독 의뢰) + 깜짝 손님 1~2건만 활성화된다', main.length === 1 && main[0].kind === 'solo' && sur.length >= 1 && sur.length <= 2 && active.length <= 3,
        JSON.stringify({ main: main.map((e) => [e.title, e.steps.map((s) => s.jobId)]), surprises: sur.map((e) => e.guestId) }));
      const snap = await vsnap();
      const badges = snap.eventBadges ?? [];
      const guests = snap.guests ?? [];
      const host = await rectOf('[data-testid=village-canvas]');
      ok('① 가게 지붕 위 반짝이는 이벤트 뱃지가 그려지고 화면 안에 보인다', badges.length >= 1 && badges[0].jobId === 'baker' && inside(badges[0].client, host),
        JSON.stringify({ count: badges.length, client: badges[0]?.client, host }));
      ok('① 외부 방문 손님이 마을 광장에 보이고 동시 노출은 3명 이하다', guests.length >= 1 && guests.length <= 3 && guests.every((g) => inside(g.client, host)),
        JSON.stringify({ guests: guests.map((g) => [g.name, Math.round(g.x), Math.round(g.y)]), host }));
      const newsBtn = await rectOf('[data-testid=open-news]');
      const badgeEl = await rectOf('[data-testid=news-count-badge]');
      ok('① 상단 HUD 에 오늘의 마을 소식(소식) 버튼과 새 소식 개수 배지가 보인다', !!newsBtn && !!badgeEl,
        JSON.stringify({ newsBtn, badgeEl, count: await page.locator('[data-testid=news-count-badge]').innerText().catch(() => '') }));
      await shot(page, '01-village-events-badge-guests');
    }

    // ── 2) 뱃지 탭 → 그 가게로 바로 입장 (간섭 방지: 산책·이동과 분리) ──
    curStage = 'badge-tap';
    const badgeTap = await vsnap();
    if (badgeTap.eventBadges?.length) {
      const b0 = badgeTap.eventBadges[0];
      const bx = (b0.client.l + b0.client.r) / 2;
      const by = (b0.client.t + b0.client.b) / 2;
      await page.mouse.click(bx, by);
      await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
      await sleep(450);
      const st = await state();
      ok('② 가게 지붕 이벤트 뱃지를 누르면 그 가게(빵집) 실내로 바로 들어간다', st.screen === 'interior' && st.activeJobId === 'baker', JSON.stringify({ screen: st.screen, activeJobId: st.activeJobId }));
    } else {
      ok('② 가게 지붕 이벤트 뱃지를 누르면 그 가게 실내로 바로 들어간다', false, 'no badge');
    }

    // ── 3) 가게 실내: 동료 크루가 사정을 설명하는 소식 배너 + 미니게임/작품 전달 ──
    curStage = 'interior-banner';
    {
      await page.waitForSelector('[data-testid=interior-event-banner]', { timeout: 8000 });
      const banner = await rectOf('[data-testid=interior-event-banner]');
      const host = await rectOf('[data-testid=interior-canvas]');
      const overlays = {
        tools: await rectOf('.stage-tools'),
        growth: await rectOf('[data-testid=growth-goal]'),
        zoom: await rectOf('.interior-zoom'),
        dock: await rectOf('[data-testid=furniture-dock]'),
      };
      const covered = Object.entries(overlays).filter(([, r]) => inter(banner, r)).map(([k]) => k);
      ok('③ 가게 실내: 동료 크루가 사정을 설명하는 소식 배너가 무대 안에 있고 도구·성장 배지·확대·가구 도크를 가리지 않는다', inside(banner, host) && covered.length === 0,
        JSON.stringify({ banner, covered }));
      const txt = await page.locator('[data-testid=interior-event-banner]').innerText();
      ok('③ 배너에 가게 주인 크루 이름과 안내 문장이 있다', txt.includes('소식이') && (txt.includes('쿠키') || txt.includes('작품') || txt.includes('만들')), JSON.stringify(txt.slice(0, 120)));
      await shot(page, '02-interior-event-banner');
    }

    // ── 4) 작품(빵 쿠키)을 하나 넣고 '이미 만든 작품 전달'로 소식 해결 → 축하 카드 ──
    curStage = 'interior-join';
    {
      const st = await state();
      const d = st.data;
      const now = Date.now();
      const works = WORKS.map((w, i) => ({ ...w, villageId: d.village.id, createdAt: now - 10000 + i, updatedAt: now - 10000 + i, version: 1 }));
      await page.evaluate(async (list) => {
        const s = window.__MY_TOWN__.getState();
        await s._saveNow({ ...s.data, works: [...s.data.works, ...list] });
      }, works);
      await sleep(350);
      // 배너의 '이미 만든 작품 전달' 버튼
      const joinBtn = page.locator('[data-testid=interior-event-join-btn]').first();
      await joinBtn.click({ timeout: 6000 }).catch(() => {});
      await page.waitForSelector('[data-testid=interior-event-picker]', { timeout: 6000 });
      await sleep(200);
      await shot(page, '03-interior-work-picker');
      const actives = await activeEvents();
      const mainEv = actives.find((e) => e.scope === 'main');
      const coinsBefore = (await state()).data.village.coins;
      await tap(page, '[data-testid=interior-work-w-e2e-cookie]');
      await sleep(500);
      const st2 = await state();
      const mainAfter = (st2.data.village.villageEvents?.events ?? []).find((e) => e.eventId === mainEv.eventId);
      ok('④ 이미 만든 작품(소식 쿠키)을 전달하면 메인 소식 단계가 해결되고 이벤트가 완료된다', !!mainAfter && (mainAfter.status === 'done' || mainAfter.step >= 1),
        JSON.stringify({ status: mainAfter?.status, step: mainAfter?.step, workId: mainAfter?.steps?.[0]?.workId }));
      ok('④ 이벤트 완료 보상 코인·단골 도장이 반영된다', st2.data.village.coins > coinsBefore && !!mainEv.guestId && (st2.data.village.guestStamps?.[mainEv.guestId]?.stamps ?? 0) >= 1,
        JSON.stringify({ coinsBefore, coinsAfter: st2.data.village.coins, guest: mainEv.guestId, stamp: st2.data.village.guestStamps?.[mainEv.guestId] }));
      await sleep(250);
      const cel = await rectOf('[data-testid=event-celebration]');
      const celText = await page.locator('[data-testid=event-celebration]').innerText().catch(() => '');
      const celHost = await rectOf('[data-testid=interior-screen]');
      ok('④ 완료 직후 실내에 다 함께 축하하는 축하 카드가 뜨고(화면 안), 단골 도장·보상이 보인다', !!cel && inside(cel, celHost) && celText.includes('완료') && celText.includes('단골 도장'),
        JSON.stringify({ cel, text: celText.slice(0, 140) }));
      await shot(page, '04-event-celebration');
      await tap(page, '[data-testid=event-celebration-ok]').catch(() => {});
      await sleep(300);
      ok('④ 축하 카드를 닫으면 사라진다', (await rectOf('[data-testid=event-celebration]')) === null, '');
    }

    // ── 5) 가게 실내 '미니게임으로 돕기' 버튼은 주문 화면을 연다 ──
    curStage = 'interior-help';
    {
      const hasBanner = await page.locator('[data-testid=interior-event-banner]').count();
      if (hasBanner > 0) {
        await tap(page, '[data-testid=interior-event-help-btn]');
        await sleep(500);
        const st = await state();
        ok('⑤ 배너의 「미니게임으로 돕기」를 누르면 그 가게 주문(미니게임) 화면이 열린다', st.screen === 'baker' && st.baker?.mode === 'order', JSON.stringify({ screen: st.screen, mode: st.baker?.mode }));
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
        await sleep(300);
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
        await waitVillage();
      } else {
        ok('⑤ 배너의 「미니게임으로 돕기」를 누르면 그 가게 주문(미니게임) 화면이 열린다', false, '배너 없음');
      }
    }

    // ── 6) 두 번째·세 번째 가게 개업(꽃집·부티크) → 앨범에서 광장 전시·옷 입히기 ──
    curStage = 'build-shops';
    {
      await page.evaluate(async () => {
        const st = window.__MY_TOWN__.getState();
        await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 5000 } });
        const s = window.__MY_TOWN__.getState();
        s.openBuildShop('p2');
        s.beginBuildShop('florist', '꽃송이 꽃집');
        s.updateDraft({ residentName: '꽃친구' });
        await s.confirmBuildShop();
        await new Promise((r) => setTimeout(r, 250));
        const s2 = window.__MY_TOWN__.getState();
        s2.openBuildShop('p4');
        s2.beginBuildShop('fashion', '반짝 부티크');
        s2.updateDraft({ residentName: '옷친구' });
        await s2.confirmBuildShop();
        await new Promise((r) => setTimeout(r, 250));
        const s3 = window.__MY_TOWN__.getState();
        await s3._saveNow(s3.data);
      });
      await waitVillage();
      const st = await state();
      ok('⑥ 꽃집·부티크가 열려 3개 가게가 됐고, 깜짝 손님은 2건 이하로 유지된다', st.data.buildings.length === 3 && (await activeEvents()).filter((e) => e.scope === 'surprise').length <= 2,
        JSON.stringify({ buildings: st.data.buildings.map((b) => b.jobId), active: (await activeEvents()).map((e) => [e.scope, e.kind]) }));
    }

    curStage = 'album-display-wear';
    {
      await tap(page, '[data-testid=open-album]');
      await page.waitForSelector('[data-testid=album-screen]');
      await sleep(400);
      // 최신순 정렬: 별무늬 드레스(가장 최근)가 첫 카드
      const cards = await page.locator('[data-testid^=work-card-]').count();
      let wearCardIdx = -1;
      let plazaCardIdx = -1;
      for (let i = 0; i < cards; i++) {
        const title = await page.locator(`[data-testid=work-card-${i}] .work-card-title`).innerText();
        if (title.includes('별무늬 드레스')) wearCardIdx = i;
        if (title.includes('광장 꽃다발')) plazaCardIdx = i;
      }
      ok('⑥ 앨범에 옷·꽃·빵 작품 카드가 있고 옷·꽃 카드를 찾았다', cards >= 4 && wearCardIdx >= 0 && plazaCardIdx >= 0, JSON.stringify({ cards, wearCardIdx, plazaCardIdx }));

      // 옷 카드 → 상세 → 주인공에게 입히기
      await tap(page, `[data-testid=work-card-${wearCardIdx}]`);
      await page.waitForSelector('[data-testid=work-detail-modal]');
      await sleep(250);
      const sec = await rectOf('[data-testid=work-town-section]');
      const wearSec = await rectOf('[data-testid=work-wear-section]');
      ok('⑥ 작품 상세에 「마을에 보여 주기」와 옷 「누가 이 옷을 입어 볼까요?」 영역이 보인다', !!sec && !!wearSec, JSON.stringify({ sec, wearSec }));
      const pid = await page.evaluate(() => window.__MY_TOWN__.getData().village.protagonistId);
      await shot(page, '05-album-fashion-wear');
      await tap(page, `[data-testid=wear-resident-${pid}]`);
      await sleep(450);
      const st = await state();
      const p = st.data.residents.find((r) => r.id === pid);
      ok('⑥ 주인공에게 옷을 입히면 착용 상태가 저장되고 「입는 중」으로 바뀐다', p?.wornWorkId === 'w-e2e-dress' && (await page.locator(`[data-testid=wear-resident-${pid}]`).getAttribute('data-wearing')) === 'true',
        JSON.stringify({ wornWorkId: p?.wornWorkId, note: await page.locator('[data-testid=work-wear-note]').innerText().catch(() => '') }));
      await page.locator('[data-testid=modal-close]').click();
      await sleep(250);

      // 꽃 카드 → 상세 → 광장 전시
      await tap(page, `[data-testid=work-card-${plazaCardIdx}]`);
      await page.waitForSelector('[data-testid=work-detail-modal]');
      await sleep(250);
      await tap(page, '[data-testid=work-plaza-btn]');
      await sleep(450);
      const st2 = await state();
      ok('⑥ 앨범에서 「마을 광장에 전시하기」를 누르면 광장 전시 목록에 들어간다', (st2.data.village.plazaDisplay ?? []).includes('w-e2e-bouquet') && (await page.locator('[data-testid=work-plaza-btn]').getAttribute('data-on')) === 'true',
        JSON.stringify({ plaza: st2.data.village.plazaDisplay }));
      await shot(page, '06-album-plaza-toggle');
      await page.locator('[data-testid=modal-close]').click();
      await sleep(200);
    }

    // ── 7) 마을로: 광장 전시가 풍경에 보이고, 주인공이 만든 옷을 입고 산책한다 ──
    curStage = 'village-display-wear';
    {
      await tap(page, '[data-testid=album-village-btn]');
      await waitVillage();
      // 가까이 보기(기본 포커스): 옷을 입은 주인공·광장 전시를 눈으로 확인
      await page.evaluate(() => window.__MT_VILLAGE__.focusView());
      await sleep(800);
      await shot(page, '07-village-display-wear-focus');
      await page.evaluate(() => window.__MT_VILLAGE__.resetView());
      await sleep(800);
      const snap = await vsnap();
      const host = await rectOf('[data-testid=village-canvas]');
      const plaza = snap.plazaDisplay ?? [];
      ok('⑦ 마을 광장에 전시한 작품이 실제 풍경에 놓여 보인다', plaza.length === 1 && plaza[0].workId === 'w-e2e-bouquet' && plaza[0].title === '광장 꽃다발' && inside(plaza[0].client, host),
        JSON.stringify({ plaza, host }));
      const st = await state();
      const p = st.data.residents.find((r) => r.id === st.data.village.protagonistId);
      ok('⑦ 주인공이 만든 옷을 입은 상태로 저장돼 있다', p?.wornWorkId === 'w-e2e-dress', JSON.stringify({ worn: p?.wornWorkId }));
      await shot(page, '08-village-whole-plaza-display');
    }

    // ── 8) 손님 직접 초대 + 오늘 건너뛰기 → 다시 받기 ──
    curStage = 'news-board-actions';
    {
      await tap(page, '[data-testid=open-news]');
      await page.waitForSelector('[data-testid=news-board]');
      await sleep(300);
      const boardRect = await rectOf('[data-testid=news-board]');
      const vhost = { l: 0, t: 0, r: cfg.viewport.width, b: cfg.viewport.height };
      ok('⑧ 「오늘의 마을 소식」 보드가 화면 안에 열린다', inside(boardRect, vhost, 2), JSON.stringify({ boardRect }));
      await shot(page, '09-news-board');
      // 손님 초대 패널 → 첫 손님 초대
      await tap(page, '[data-testid=news-invite-btn]');
      await sleep(250);
      await page.waitForSelector('[data-testid=news-invite-panel]');
      const gid = await page.locator('[data-testid^=invite-guest-]').first().getAttribute('data-testid');
      await shot(page, '10-news-invite-panel');
      await tap(page, `[data-testid=${gid}]`);
      await sleep(400);
      const guestId = gid.replace('invite-guest-', '');
      const actives = await activeEvents();
      ok('⑧ 손님 직접 초대하기로 고른 손님이 깜짝 손님으로 놀러 온다', actives.some((e) => e.scope === 'surprise' && e.guestId === guestId), JSON.stringify({ guestId, surprises: actives.filter((e) => e.scope === 'surprise').map((e) => e.guestId) }));
      // 건너뛰기 → 활성 0 + 쉬어가기 안내 → 다시 받기
      await tap(page, '[data-testid=news-skip-btn]');
      await sleep(400);
      const afterSkip = await activeEvents();
      const skippedShown = (await page.locator('[data-testid=news-skipped]').count()) > 0;
      ok('⑧ 오늘은 건너뛰기를 누르면 활성 소식이 0건이 되고 보드에 쉬어가기 안내와 「다시 받기」가 뜬다', afterSkip.length === 0 && skippedShown, JSON.stringify({ activeAfterSkip: afterSkip.length, skippedShown }));
      await shot(page, '11-news-skipped');
      await tap(page, '[data-testid=news-restart-btn]');
      await sleep(450);
      const restarted = await activeEvents();
      ok('⑧ 「그래도 오늘 소식 받아 보기」를 누르면 오늘의 소식이 다시 생긴다', restarted.length >= 1 && restarted.filter((e) => e.scope === 'main').length === 1, JSON.stringify({ active: restarted.map((e) => [e.scope, e.kind]) }));
      await page.locator('[data-testid=news-board] [data-testid=modal-close]').click().catch(() => {});
      await sleep(250);
    }

    // ── 9) 다음 날 + 3개 가게 → 릴레이 이벤트(1/3 빵집 → 2/3 꽃집 → 3/3 광장 파티) ──
    curStage = 'relay';
    {
      await page.evaluate(async () => {
        const s = window.__MY_TOWN__.getState();
        await s.nextDay();
        await new Promise((r) => setTimeout(r, 250));
        const s2 = window.__MY_TOWN__.getState();
        await s2._saveNow(s2.data);
      });
      await waitVillage();
      await sleep(300);
      await tap(page, '[data-testid=open-news]');
      await page.waitForSelector('[data-testid=news-board]');
      await sleep(300);
      const actives = await activeEvents();
      const main = actives.find((e) => e.scope === 'main');
      const stepLabels = await page.locator(`[data-testid=news-steps-${main.eventId}] .news-step-label`).allInnerTexts();
      ok('⑨ 가게 3개가 열린 다음 날: 메인 소식이 릴레이(빵집 → 꽃집 → 광장 파티) 3단계로 자동 구성된다', main.kind === 'relay' && main.steps.length === 3 && main.steps[0].jobId === 'baker' && main.steps[1].jobId === 'florist' && main.steps[2].jobId === null && stepLabels.join(' ').includes('1/3 빵집') && stepLabels.join(' ').includes('2/3 꽃집') && stepLabels.join(' ').includes('3/3 광장 파티'),
        JSON.stringify({ kind: main.kind, steps: main.steps.map((s) => s.jobId), stepLabels }));
      await shot(page, '12-news-relay-board');
      // 1/3 빵집: 이미 만든 작품(쿠키)으로 참여
      await tap(page, `[data-testid=event-join-btn-${main.eventId}]`);
      await sleep(250);
      await page.waitForSelector('[data-testid=news-work-picker]');
      await shot(page, '13-news-work-picker');
      await tap(page, '[data-testid=news-work-w-e2e-cookie]');
      await sleep(450);
      let mid = (await activeEvents()).find((e) => e.eventId === main.eventId);
      ok('⑨ 1/3 빵집 단계를 이미 만든 작품으로 마치면 2/3 꽃집 단계로 넘어간다', !!mid && mid.step === 1 && mid.steps[0].done === true && mid.steps[0].workId === 'w-e2e-cookie', JSON.stringify({ step: mid?.step }));
      // 2/3 꽃집: 보드에서 다시 작품 선택(튤립 화분)
      await tap(page, `[data-testid=event-join-btn-${main.eventId}]`);
      await sleep(250);
      await page.waitForSelector('[data-testid=news-work-picker]');
      await tap(page, '[data-testid=news-work-w-e2e-tulip]');
      await sleep(450);
      mid = (await activeEvents()).find((e) => e.eventId === main.eventId);
      const finaleShown = (await page.locator(`[data-testid=event-finale-btn-${main.eventId}]`).count()) > 0;
      ok('⑨ 2/3 꽃집 단계를 마치면 3/3 광장 파티가 기다리고 「광장 파티 열기」 버튼이 뜬다', !!mid && mid.step === 2 && mid.steps[1].done === true && finaleShown, JSON.stringify({ step: mid?.step, finaleShown }));
      await shot(page, '14-news-finale-ready');
      await page.locator('[data-testid=news-board] [data-testid=modal-close]').click().catch(() => {});
      await sleep(300);
      // 마을에 광장 파티 배너 → 파티 열기 → 축하
      await page.waitForSelector('[data-testid=plaza-party-banner]', { timeout: 6000 });
      const pb = await rectOf('[data-testid=plaza-party-banner]');
      const vh = await rectOf('[data-testid=village-canvas]');
      ok('⑨ 마을 화면에 광장 파티 배너가 무대 안에 보인다', inside(pb, vh), JSON.stringify({ pb }));
      await shot(page, '15-village-plaza-party-banner');
      const coinsBefore = (await state()).data.village.coins;
      await tap(page, '[data-testid=plaza-party-banner]');
      await sleep(500);
      const done = (await state()).data.village.villageEvents.events.find((e) => e.eventId === main.eventId);
      const stAfter = await state();
      const cel = await page.locator('[data-testid=event-celebration]').innerText().catch(() => '');
      ok('⑨ 광장 파티를 열면 릴레이가 완료되고 보상 코인·축하 카드가 반영된다', done?.status === 'done' && done?.step === 3 && stAfter.data.village.coins === coinsBefore + 75 && cel.includes(main.title),
        JSON.stringify({ mainId: main.eventId, status: done?.status, step: done?.step, events: stAfter.data.village.villageEvents.events.map((e) => [e.eventId, e.scope, e.status, e.step]), coins: [coinsBefore, stAfter.data.village.coins], cel: cel.slice(0, 80) }));
      await shot(page, '16-relay-party-celebration');
      await tap(page, '[data-testid=event-celebration-ok]').catch(() => {});
      await sleep(250);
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
  let srv = null;
  let summaries = [];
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
  const total = summaries.reduce((s, x) => s + x.total, 0);
  const passed = summaries.reduce((s, x) => s + x.passed, 0);
  const ce = summaries.reduce((s, x) => s + x.consoleErrors.length, 0);
  const pe = summaries.reduce((s, x) => s + x.pageErrors.length, 0);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ mode: LIVE ? 'live' : 'local', url: URL, passed, total, consoleErrors: ce, pageErrors: pe, viewports: summaries.map((s) => ({ viewport: s.viewport, passed: s.passed, total: s.total, consoleErrors: s.consoleErrors.length, pageErrors: s.pageErrors.length })) }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
