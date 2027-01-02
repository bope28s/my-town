/**
 * 작은 마을 v2.2 (Phase 1) — 실화면 검증 + 스크린샷 (Playwright)
 *
 * 산출물: screenshots/v2-2/<해상도>/*.png + report-<해상도>.json
 *  01-title / 02-opening / 03-after-build-no-quest / 04-story-offer / 04b-story-active /
 *  05-story-afterglow / 06-afternoon-start / 07-afternoon-scenes / 08-daily-talk / 09-evening-start /
 *  09b-evening-home / 10-notebook-story / 11-enter-confirm
 *
 * 실행(빌드 후): TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *   node scripts/v2-2_verify.mjs            (기본 844×390 · 1280×800 · 667×320)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-2');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4522);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL_RES = [[844, 390], [1280, 800], [667, 320]];
const RES_FILTER = process.env.RES ? process.env.RES.split(',').map((s) => s.split('x').map(Number)) : null;
const RESLIST = RES_FILTER ?? ALL_RES;

const BAKER_OK = {
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
  ],
  fillings: ['strawberry'],
  bake: 'perfect',
  bakeMeter: 0.5,
  icing: 'pink',
  icingStyle: 'smooth',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
};

const ALL_SHOPS = [
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
  ['p6', 'artist', '알록 화실'],
  ['p5', 'farmer', '햇살 농장'],
  ['p7', 'composer', '별빛 음악실'],
  ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'],
  ['p8', 'hotelier', '구름 호텔'],
];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 120; i++) {
  try {
    const r = await fetch(URL);
    if (r.ok) break;
  } catch {
    /* retry */
  }
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });

let results = [];
let OUT = OUT_ROOT;
const errorsByStage = {};
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openCtx(width, height) {
  const isMobile = width <= 900;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let stage = 'boot';
  const setStage = (s) => {
    stage = s;
  };
  page.on('console', (m) => {
    if (m.type() === 'error') (errorsByStage[stage] ??= []).push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => (errorsByStage[stage] ??= []).push(`pageerror: ${String(e).slice(0, 240)}`));
  return { ctx, page, setStage };
}

const shot = async (page, name) => page.screenshot({ path: path.join(OUT, name) });
const rectOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) return null;
    return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
  }, sel);
const inViewport = (r, W, H) => !!r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;

async function createVillage(page) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(250);
  await page.locator('[data-testid=village-name-input]').fill('꿈결 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(250);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1600);
}
const dismissConfirm = async (page) => {
  const btn = page.locator('[data-testid=village-enter-no]');
  if ((await btn.count()) > 0) {
    await btn.click().catch(() => {});
    await sleep(250);
  }
};
const goVillage = async (page) => {
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(1100);
};
const snap = (page) => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.() ?? null);
const stateInfo = (page) =>
  page.evaluate(() => {
    const d = window.__MY_TOWN__.getState().data;
    const openEv = (d.village.villageEvents?.events ?? []).filter((e) => e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report');
    const ls = d.village.lifeStories ?? { stories: [], series: [] };
    return {
      day: d.village.day,
      coins: d.village.coins,
      dayPhase: d.village.dayPhase ?? null,
      dayActions: d.village.dayActions ?? 0,
      openingSeen: !!d.village.openingSeen,
      openEvents: openEv.length,
      stories: (ls.stories ?? []).map((s) => ({ id: s.id, templateId: s.templateId, stage: s.stage, title: s.title, done: !!s.afterglow?.done, doneDay: s.afterglow?.doneDay ?? null, memoryLine: s.afterglow?.memoryLine ?? '', reactLine: s.afterglow?.reactLine ?? '' })),
      buildings: d.buildings.map((b) => b.jobId),
      works: d.works.length,
      memoryBook: (d.village.memoryBook ?? []).filter((e) => e.kind === 'event').map((e) => ({ templateId: e.eventTemplateId, title: e.title, summary: e.summary })),
      storyQueue: window.__MY_TOWN__.getState().storyQueue.map((q) => ({ kind: q.kind, id: q.story.id })),
      screen: window.__MY_TOWN__.getState().screen,
      eventCelebration: !!window.__MY_TOWN__.getState().eventCelebration,
      growthCelebration: !!window.__MY_TOWN__.getState().growthCelebration,
    };
  });

async function buildAll(page) {
  return page.evaluate(async (list) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 12000 } });
    for (const [plotId, jobId, shopName] of list) {
      const s = window.__MY_TOWN__.getState();
      s.dismissGrowthCelebration();
      s.openBuildShop(plotId);
      await new Promise((r) => setTimeout(r, 60));
      const ok = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
      if (!ok) return { ok: false, at: jobId };
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      await new Promise((r) => setTimeout(r, 60));
    }
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await window.__MY_TOWN__.getState()._saveNow(null);
    return { ok: true, buildings: window.__MY_TOWN__.getState().data.buildings.length };
  }, ALL_SHOPS);
}

async function runFlow(W, H) {
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  results = [];
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  const t0 = Date.now();

  // 1) 타이틀 · 버전 v2.2
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await shot(page, '01-title.png');
  const build = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 — 버전 표기 v2.2 · <short-sha>`, /^v2\.2 · [0-9a-f]{7}$/.test(build), build);

  // 2) 새 마을 오프닝 2줄
  setStage('opening');
  await createVillage(page);
  const openRect = await rectOf(page, '[data-testid=village-opening]');
  const openText = await page.evaluate(() => document.querySelector('[data-testid=village-opening]')?.innerText ?? '');
  check(`${W}×${H} 새 마을 오프닝 카드 표시`, !!openRect && inViewport(openRect, W, H), JSON.stringify(openRect));
  check(`${W}×${H} 오프닝 2줄 — 정체성·공동 창작자 문구`, /친구들의 재능과 당신의 상상이 모여/.test(openText) && /세상에 하나뿐인 마을/.test(openText) && /새로 이사 온 당신/.test(openText), openText.replace(/\s+/g, ' ').slice(0, 120));
  await shot(page, '02-opening.png');
  await page.locator('[data-testid=village-opening-ok]').click();
  await sleep(400);
  check(`${W}×${H} 오프닝 [좋아, 시작해 볼게요] → 닫힘`, (await rectOf(page, '[data-testid=village-opening]')) === null);
  const stOpen = await stateInfo(page);
  check(`${W}×${H} 오프닝 닫힘 저장(openingSeen)`, stOpen.openingSeen === true, String(stOpen.openingSeen));

  // 3) 첫 가게 건설 직후 자동 ! 0건
  setStage('build');
  await page.evaluate(async () => {
    window.__MY_TOWN__.getState().openBuildShop('p1');
    await new Promise((r) => setTimeout(r, 80));
    await window.__MY_TOWN__.getState().buildShopWithPreset('baker', '달콤 베이커리');
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await new Promise((r) => setTimeout(r, 120));
    await window.__MY_TOWN__.getState()._saveNow(null);
  });
  await sleep(1600);
  const st1 = await stateInfo(page);
  const snap1 = await snap(page);
  check(`${W}×${H} 건물 건설 직후 자동 ! 부탁 0건`, st1.openEvents === 0 && (snap1?.eventBadges?.length ?? 0) === 0, JSON.stringify({ openEvents: st1.openEvents, badges: snap1?.eventBadges?.length }));
  check(`${W}×${H} 건물 건설 직후 생활 이야기 0건 (첫 방문 전)`, st1.stories.length === 0, JSON.stringify(st1.stories.map((s) => s.stage)));
  await shot(page, '03-after-build-no-quest.png');

  // 4) 첫 방문 → 이야기 동기(offer) 카드
  setStage('offer');
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await sleep(1800);
  const st2 = await stateInfo(page);
  const offerRect = await rectOf(page, '[data-testid=story-talk-card][data-phase=offer]');
  const offerText = await page.evaluate(() => document.querySelector('[data-testid=story-talk-card]')?.innerText ?? '');
  check(`${W}×${H} 첫 방문 → 이야기 offer 1건`, st2.stories.length === 1 && st2.stories[0].stage === 'offer' && st2.openEvents === 0, JSON.stringify(st2.stories.map((s) => s.stage)));
  check(`${W}×${H} 이야기 대화 카드 표시·화면 안(발단→동기)`, !!offerRect && inViewport(offerRect, W, H), JSON.stringify(offerRect));
  check(`${W}×${H} 동기 문장에 인물·감정이 담김`, /첫 손님을 반갑게 맞이하고 싶어/.test(offerText) && /\[응, 해 볼게\]|응, 해 볼게/.test(offerText), offerText.replace(/\s+/g, ' ').slice(0, 100));
  await shot(page, '04-story-offer.png');
  await page.locator('[data-testid=story-talk-accept]').click();
  await sleep(700);
  const st3 = await stateInfo(page);
  check(`${W}×${H} [응, 해 볼게] → 이야기 active`, st3.stories[0].stage === 'active', JSON.stringify(st3.stories.map((s) => s.stage)));
  await shot(page, '04b-story-active.png');

  // 5) 작품 완성 → 자동 인식 여운 + 추억첩 + 기억 대사 + dayPhase 활동 1
  setStage('afterglow');
  await page.evaluate(async (payload) => {
    const s = window.__MY_TOWN__.getState();
    await s.openBaker('free', null, 'baker');
  }, BAKER_OK);
  await page.waitForFunction(() => window.__MY_TOWN__.getState().screen === 'baker', { timeout: 15000 });
  await sleep(900);
  const freeRes = await page.evaluate(async (payload) => {
    const r = await window.__MY_TOWN__.getState().saveFreeCreation('첫 딸기 케이크', payload);
    await window.__MY_TOWN__.getState()._saveNow(null);
    return { ok: r.ok, reason: r.reason ?? null };
  }, BAKER_OK);
  await sleep(600);
  await goVillage(page);
  await sleep(700);
  const st4 = await stateInfo(page);
  const afterRect = await rectOf(page, '[data-testid=story-scene][data-kind=afterglow]');
  const afterText = await page.evaluate(() => document.querySelector('[data-testid=story-scene]')?.innerText ?? '');
  check(`${W}×${H} 자유 창작 완성 → 자동 인식 여운(done·doneDay)`, freeRes.ok && st4.stories[0].stage === 'done' && st4.stories[0].done === true && st4.stories[0].doneDay === st4.day, JSON.stringify({ freeRes, story: st4.stories[0] }).slice(0, 260));
  check(`${W}×${H} 여운 장면 카드 표시·화면 안`, !!afterRect && inViewport(afterRect, W, H), JSON.stringify(afterRect));
  check(`${W}×${H} 여운 카드 — 반응·마을 변화·추억 한 줄`, afterText.includes(st4.stories[0].memoryLine.slice(0, 12)), afterText.replace(/\s+/g, ' ').slice(0, 110));
  check(`${W}×${H} 추억첩에 이야기 카드 저장(summary=memoryLine)`, st4.memoryBook.some((e) => e.templateId?.startsWith('story-first-greeting') && e.summary.includes(st4.stories[0].memoryLine.slice(0, 10))), JSON.stringify(st4.memoryBook).slice(0, 160));
  check(`${W}×${H} 활동 1회 → dayActions 1·아침`, st4.dayActions === 1 && (st4.dayPhase ?? 'morning') === 'morning', JSON.stringify({ a: st4.dayActions, p: st4.dayPhase }));
  await shot(page, '05-story-afterglow.png');
  await page.locator('[data-testid=story-scene-ok]').click();
  await sleep(500);
  check(`${W}×${H} 여운 카드 [좋아!] → 닫힘`, (await rectOf(page, '[data-testid=story-scene]')) === null);
  await dismissConfirm(page);

  // 6) 두 번째 활동 → 오후 전환
  setStage('afternoon');
  await page.evaluate(async () => {
    await window.__MY_TOWN__.getState().openBaker('free', null, 'baker');
  });
  await page.waitForFunction(() => window.__MY_TOWN__.getState().screen === 'baker', { timeout: 15000 });
  await sleep(700);
  await page.evaluate(async (payload) => {
    await window.__MY_TOWN__.getState().saveFreeCreation('두 번째 케이크', payload);
    await window.__MY_TOWN__.getState()._saveNow(null);
  }, BAKER_OK);
  await sleep(400);
  await goVillage(page);
  await sleep(600);
  await dismissConfirm(page);
  const st5 = await stateInfo(page);
  const snapA = await snap(page);
  check(`${W}×${H} 활동 2회 → 오후(dayPhase=afternoon)`, st5.dayActions === 2 && st5.dayPhase === 'afternoon' && snapA?.schedulePhase === 'afternoon', JSON.stringify({ a: st5.dayActions, p: st5.dayPhase, s: snapA?.schedulePhase }));
  await shot(page, '06-afternoon-start.png');

  // 7) 10개 가게 마을 → 오후 일상 장면(이동·대화)
  setStage('scenes');
  const built = await buildAll(page);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);
  await sleep(400);
  await dismissConfirm(page);
  // 가게를 지으면 새 가게 첫 방문 전이므로 이야기 0건이어야 한다
  const st6 = await stateInfo(page);
  check(`${W}×${H} 새 가게 9곳 건설 뒤에도 자동 ! 0건`, st6.openEvents === 0, String(st6.openEvents));
  // 카메라를 오후 장면 근처로 당겨 S≥0.25(말풍선이 보이는 거리)로 만든 뒤 경과 관찰
  const s0 = await snap(page);
  const mover0 = (s0?.residents ?? []).find((r) => r.zone !== 'shop') ?? (s0?.residents ?? [])[0];
  let sawOut = new Set();
  let sawBubble = '';
  let shotBubble = false;
  let bestSnap = null;
  if (mover0) {
    await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x: mover0.anchor?.x ?? mover0.x, y: mover0.anchor?.y ?? mover0.y, z: W <= 700 ? 1.5 : 0.85 });
    await sleep(700);
    await shot(page, '07a-afternoon-walk.png');
  }
  const tStart = Date.now();
  let dbgInfo = '';
  while (Date.now() - tStart < 50000) {
    const s = await snap(page);
    if (s) {
      dbgInfo = JSON.stringify({ S: Math.round((s.view?.scale ?? 0) * 1000) / 1000, whole: s.view?.whole, td: s.talkDebug });
      for (const r of s.residents ?? []) {
        if (r.zone && r.zone !== 'shop') sawOut.add(`${r.jobId}:${r.zone}:${r.scene ?? '-'}`);
        if (r.bubble) sawBubble = `${r.jobId}:${r.bubble}`;
      }
      if (!bestSnap) bestSnap = s;
      if (sawBubble && !shotBubble) {
        // 가능하면 빵집(입장 확인 바가 뜨는 자리)에서 먼 장면 — 음악실 앞 감상(D-3)을 먼저 잡는다
        const talkers = (s.residents ?? []).filter((r) => r.bubble);
        const pick = talkers.find((r) => r.zone === 'music') ?? (Date.now() - tStart > 26000 ? talkers[0] : null);
        if (pick) {
          await dismissConfirm(page);
          await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x: pick.anchor?.x ?? pick.x, y: pick.anchor?.y ?? pick.y, z: W <= 700 ? 1.5 : 0.85 });
          await sleep(280);
          await shot(page, '07-afternoon-scenes.png');
          shotBubble = true;
        }
      }
    }
    if (shotBubble && sawOut.size >= 3) break;
    await sleep(450);
  }
  const scenesSeen = new Set(Array.from(sawOut).map((x) => x.split(':')[2]));
  check(`${W}×${H} 오후 — 주민이 가게 밖으로 이동(놀러가기·감상 등)`, Array.from(sawOut).some((x) => /:(visit|music|plaza|walk):/.test(x)), Array.from(sawOut).slice(0, 6).join(' | '));
  check(`${W}×${H} 오후 — 일상 장면 D-1(농부→빵집) · D-3(음악실 앞 감상) 발생`, scenesSeen.has('D-1') && scenesSeen.has('D-3'), Array.from(scenesSeen).join(','));
  check(`${W}×${H} 오후 — 주민끼리 말풍선 대화`, !!sawBubble, sawBubble ? sawBubble.slice(0, 60) : dbgInfo.slice(0, 260));
  const outCount = (bestSnap?.residents ?? []).filter((r) => r.zone !== 'shop').length;
  check(`${W}×${H} 오후 — 걷는/나온 크루는 최대 4명`, outCount <= 4, String(outCount));

  // 8) 크루 클릭 → 일상 대화 카드(무제한: 더 듣기로 대사가 바뀐다)
  setStage('daily-talk');
  await sleep(2500);
  let talkRes = null;
  const Z = W <= 700 ? 1.5 : 0.85;
  for (let attempt = 0; attempt < 6 && !talkRes; attempt++) {
    const s = await snap(page);
    const cands = (s?.residents ?? []).filter((r) => r.alpha > 0.9);
    if (cands.length === 0) break;
    const cand = cands[attempt % cands.length];
    await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y - 20, o.z), { x: cand.x, y: cand.y, z: Z });
    await sleep(700);
    const now = await snap(page);
    const cur = (now?.residents ?? []).find((r) => r.id === cand.id) ?? cand;
    const pt = await page.evaluate((o) => window.__MT_VILLAGE__?.logicalToClient?.(o.x, o.y - 56), { x: cur.x, y: cur.y });
    if (pt && pt.x > 24 && pt.x < W - 24 && pt.y > 96 && pt.y < H - 60) {
      await page.mouse.click(pt.x, pt.y);
      await sleep(750);
      const card = await rectOf(page, '[data-testid=daily-talk-card]');
      if (card) talkRes = { card, cand: cur };
      else await dismissConfirm(page);
    }
  }
  check(`${W}×${H} 크루 클릭 → 일상 대화 카드 열림`, !!talkRes && inViewport(talkRes.card, W, H), JSON.stringify(talkRes?.card ?? null));
  if (talkRes) {
    const linesOf = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid=daily-talk-card] .daily-talk-line')).map((e) => e.textContent ?? '').join(' / '));
    const before = await linesOf();
    await shot(page, '08-daily-talk.png');
    await page.locator('[data-testid=daily-talk-more]').click();
    await sleep(350);
    const after = await linesOf();
    await page.locator('[data-testid=daily-talk-more]').click();
    await sleep(300);
    const after2 = await linesOf();
    await page.locator('[data-testid=daily-talk-more]').click();
    await sleep(300);
    const after3 = await linesOf();
    const distinct = new Set([before, after, after2, after3]).size;
    check(`${W}×${H} 일상 대화 [더 듣기] → 4번 연속 대사가 바뀌고 계속 열린다(무제한)`, distinct >= 3 && after3 !== before && (await rectOf(page, '[data-testid=daily-talk-card]')) !== null, `${before.slice(0, 40)} → ${after.slice(0, 40)} → ${after2.slice(0, 40)}`);
    await page.locator('[data-testid=daily-talk-close]').click();
    await sleep(350);
    check(`${W}×${H} 일상 대화 [그만 듣기] → 닫힘`, (await rectOf(page, '[data-testid=daily-talk-card]')) === null);
  }

  // 9) 저녁 — 모두 가게로 돌아가 문 안으로 사라진다(D-5)
  setStage('evening');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'evening', dayActions: 4 } });
  });
  await goVillage(page);
  await sleep(1200);
  const evSnap0 = await snap(page);
  check(`${W}×${H} 저녁 전환 — 동선 phase evening`, evSnap0?.schedulePhase === 'evening', String(evSnap0?.schedulePhase));
  // 귀가하는 크루의 가게 쪽으로 카메라를 옮겨 — 걸어 돌아와 문 안으로 사라지는 모습을 담는다
  const evTarget = (evSnap0?.residents ?? []).find((r) => r.state === 'walking') ?? (evSnap0?.residents ?? []).find((r) => r.alpha > 0.9) ?? (evSnap0?.residents ?? [])[0];
  const evZ = W <= 700 ? 1.5 : 0.85;
  const evCenter = async () => {
    if (evTarget) {
      await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x: evTarget.anchor?.x ?? evTarget.x, y: evTarget.anchor?.y ?? evTarget.y, z: evZ });
      await sleep(650);
    }
  };
  await evCenter();
  await shot(page, '09-evening-start.png');
  let homed = 0;
  let evSnap1 = evSnap0;
  const evT0 = Date.now();
  while (Date.now() - evT0 < 24000) {
    evSnap1 = await snap(page);
    homed = (evSnap1?.residents ?? []).filter((r) => r.state === 'home' || r.alpha < 0.6).length;
    if (homed >= 7) break;
    await sleep(1500);
  }
  await evCenter();
  await shot(page, '09b-evening-home.png');
  check(`${W}×${H} 저녁 귀가(D-5) — 크루가 문 앞에서 사라짐`, homed >= 3, JSON.stringify((evSnap1?.residents ?? []).map((r) => `${r.jobId}:${r.state}:${r.alpha}`)));

  // 10) 수첩 ‘이야기’ 탭
  setStage('notebook');
  await page.locator('[data-testid=open-news]').click();
  await page.waitForSelector('[data-testid=notebook-modal]', { timeout: 8000 });
  await sleep(300);
  await page.locator('[data-testid=notebook-tab-story]').click();
  await sleep(400);
  const nbRect = await rectOf(page, '[data-testid=story-list]');
  const nbText = await page.evaluate(() => document.querySelector('[data-testid=story-list]')?.innerText ?? '');
  check(`${W}×${H} 수첩 ‘이야기’ 탭 — 최근 마무리된 이야기 카드`, !!nbRect && /최근 마무리된 이야기/.test(nbText) && /첫 이야기/.test(nbText), nbText.replace(/\s+/g, ' ').slice(0, 90));
  await shot(page, '10-notebook-story.png');
  await page.locator('[data-testid=modal-close]').click();
  await sleep(400);

  // 11) v2.1 회귀: 가게 입장 확인 버튼(대비·크기)
  setStage('regression');
  const walkOk = await page.evaluate(() => window.__MT_VILLAGE__?.walkToBuilding?.('baker') ?? null);
  await page.waitForSelector('[data-testid=village-enter-confirm]', { timeout: 30000 }).catch(() => {});
  await sleep(500);
  if (!(await page.locator('[data-testid=village-enter-yes]').count())) console.log('    (walkToBuilding →', walkOk, ')');
  const enterBtn = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=village-enter-yes]');
    if (!el) return null;
    const cs = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return { color: cs.color, bg: cs.backgroundColor, w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
  });
  // village-enter-yes: 44px 이상 · 화면 안 · 크림 글씨(#fff...) + 딥 그린 계열 배경
  check(`${W}×${H} v2.1 회귀 — 입장 버튼 ≥44px·화면 안·크림 글씨/짙은 배경`, !!enterBtn && enterBtn.h >= 44 && enterBtn.l >= 0 && enterBtn.r <= W && enterBtn.b <= H && /rgb\(2[45][0-9], 2[45][0-9], 2[0-9]{2}\)|rgb\(255/.test(enterBtn.color), JSON.stringify(enterBtn));
  await shot(page, '11-enter-confirm.png');
  await page.locator('[data-testid=village-enter-no]').click().catch(() => {});

  // 12) 한 화면 한 문장·가로 넘침 없음
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${W}×${H} 가로 넘침 없음`, !overflow);

  const errs = Object.entries(errorsByStage).filter(([, v]) => v.length > 0);
  check(`${W}×${H} 콘솔·페이지 오류 0`, errs.length === 0, JSON.stringify(errs).slice(0, 300));

  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, `report-${W}x${H}.json`), JSON.stringify({ size: `${W}x${H}`, passed: results.length - failed.length, failed: failed.length, results, errorsByStage, seconds: Math.round((Date.now() - t0) / 1000) }, null, 2));
  await ctx.close();
  return { passed: results.length - failed.length, failed: failed.length };
}

let totalPass = 0;
let totalFail = 0;
for (const [W, H] of RESLIST) {
  try {
    const r = await runFlow(W, H);
    totalPass += r.passed;
    totalFail += r.failed;
  } catch (e) {
    totalFail += 1;
    console.log(`  ✗ FAIL ${W}×${H} 흐름 예외: ${String(e).slice(0, 300)}`);
  }
}
await browser.close();
server.kill();
console.log(`\n═══ v2.2 실화면 검증: 통과 ${totalPass} · 실패 ${totalFail} ═══`);
process.exit(totalFail > 0 ? 1 : 0);
