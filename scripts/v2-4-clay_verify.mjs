/**
 * 작은 마을 v2.4 클레이 에셋 교체 + 보정 — 실화면 재검증 (Playwright)
 *
 * v2-4_verify.mjs 와 같은 흐름으로 달리며, 산출물을 screenshots/v2-4-clay/ 에 해상도 접미사 파일명으로 모은다:
 *   01-title-<res>.png / 02-village-morning-<res>.png / 04-village-evening-<res>.png /
 *   06-home-interior-<res>.png / 08-night-diary-<res>.png (+ 나머지 단계도 같은 규칙)
 * 추가 검증: 3D 클레이 PNG 3종 요청 200 · 집 실내 침대/화분·의자/책상 비겹침 · 밤 일기 반짝이 비겹침 · KoText.
 *
 * 실행(빌드 후): TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *   node scripts/v2-4-clay_verify.mjs       (기본 844×390 · 1280×800 · 667×320)
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v2-4-clay');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4525);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL_RES = [[844, 390], [1280, 800], [667, 320]];
const RES_FILTER = process.env.RES ? process.env.RES.split(',').map((s) => s.split('x').map(Number)) : null;
const RESLIST = RES_FILTER ?? ALL_RES;
const HEAD = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    return '';
  }
})();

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

const ARTIST_OK = {
  kind: 'artist',
  topic: 'flower',
  ratio: 'square',
  frame: 'wood',
  seal: 'heart',
  marks: [
    { kind: 'bleed', color: '#A9C7E8', x: 0.35, y: 0.4, size: 0.42 },
    { kind: 'bleed', color: '#F4B5C3', x: 0.6, y: 0.52, size: 0.34 },
    { kind: 'stroke', color: '#4F7A45', size: 0.03, pts: [[0.45, 0.72], [0.5, 0.55], [0.52, 0.4]] },
    { kind: 'stroke', color: '#E8B84C', size: 0.05, pts: [[0.3, 0.32], [0.4, 0.22], [0.52, 0.3]] },
  ],
};

const STARGAZER_OK = { kind: 'stargazer', tone: 'indigo', constellation: 'rabbit', focus: 0.5, clarity: 1, edges: [0, 1, 2, 3, 4], vessel: 'jar', bead: 'gold', ribbon: 'pink', charm: 'star' };

const OTHER_SHOPS = [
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

const ASSET_STATUS = {};
async function openCtx(width, height) {
  const isMobile = width <= 900;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width >= 1000 ? 1 : 2, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let stage = 'boot';
  const setStage = (s) => {
    stage = s;
  };
  page.on('console', (m) => {
    if (m.type() === 'error') (errorsByStage[stage] ??= []).push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => (errorsByStage[stage] ??= []).push(`pageerror: ${String(e).slice(0, 240)}`));
  page.on('response', (r) => {
    const u = r.url();
    if (/\/home-(exterior|bed|desk)\.png/.test(u)) ASSET_STATUS[path.basename(u.split('?')[0])] = r.status();
  });
  return { ctx, page, setStage };
}

// 소프트웨어 GPU(SwiftShader)에서 WebGL 프레임이 반쯤 지워진 채로 잡히는 경우가 있어,
// 캡처 전에 두 프레임을 기다리고(raf ×2) 한 번 더 찍어 최종 파일을 최신 프레임으로 덮는다.
const rafWait = (page) =>
  page.evaluate(
    () =>
      new Promise((r) => {
        if (typeof requestAnimationFrame !== 'function') return r(null);
        requestAnimationFrame(() => requestAnimationFrame(() => r(null)));
      }),
  );
let SHOT_SUFFIX = '';
const shot = async (page, name, double = false) => {
  const file = name.replace(/\.png$/, `${SHOT_SUFFIX}.png`);
  for (let i = 0; i < 4; i++) {
    try {
      await rafWait(page);
      await sleep(140);
      await page.screenshot({ path: path.join(OUT, file) });
      if (double) {
        await sleep(800);
        await rafWait(page);
        await sleep(120);
        await page.screenshot({ path: path.join(OUT, file) });
      }
      return;
    } catch (e) {
      if (i === 3) throw e;
      await sleep(700 * (i + 1));
    }
  }
};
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
const overlaps = (a, b) => !!a && !!b && !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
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
  await page.locator('[data-testid=village-name-input]').fill('우리 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(250);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1600);
  const okBtn = page.locator('[data-testid=village-opening-ok]');
  if (await okBtn.count()) {
    await okBtn.click();
    await sleep(400);
  }
}
const dismissConfirm = async (page) => {
  const btn = page.locator('[data-testid=village-enter-no]');
  if ((await btn.count()) > 0) {
    await btn.click().catch(() => {});
    await sleep(250);
  }
};
const dismissStoryScene = async (page) => {
  for (let i = 0; i < 4; i++) {
    const ok = page.locator('[data-testid=story-scene-ok]');
    if ((await ok.count()) === 0) return;
    await ok.first().click().catch(() => {});
    await sleep(320);
  }
};
const goVillage = async (page) => {
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(1100);
  await dismissStoryScene(page);
  await dismissConfirm(page);
};
const snap = (page) => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.() ?? null);
const settle = async (page) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 5000) {
    const s = await page.evaluate(() => {
      const sn = window.__MT_VILLAGE__?.getSnapshot?.();
      return sn ? { flying: !!sn.view?.flying, animating: !!sn.lighting?.animating } : null;
    });
    if (!s) break;
    if (!s.flying && !s.animating) break;
    await sleep(110);
  }
  await sleep(260);
};
const centerOn = async (page, x, y, z) => {
  await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x, y, z });
  await settle(page);
};
const closeHint = async (page) => {
  for (let i = 0; i < 8; i++) {
    const r = await rectOf(page, '[data-testid=village-hint-wrap]');
    if (!r) return;
    await page.evaluate(() => document.querySelector('[data-testid=village-hint-close]')?.click?.());
    await sleep(320);
  }
};

async function buildAll(page, list) {
  return page.evaluate(async (shops) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 12000 } });
    for (const [plotId, jobId, shopName] of shops) {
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
  }, list);
}

async function seedWorks(page) {
  return page.evaluate(async (p) => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const now = Date.now();
    const mk = (id, jobId, title, payload, t) => ({ id, villageId: d.village.id, jobId, type: 'free', title, payload, createdAt: t, updatedAt: t, version: 1 });
    const works = [
      mk('w-tr-baker', 'baker', '딸기 케이크', p.baker, now - 9000),
      mk('w-tr-artist', 'artist', '봄꽃 정원', p.artist, now - 5000),
      mk('w-tr-stargazer', 'stargazer', '토끼 별자리 그릇', p.stargazer, now - 2000),
    ];
    const curedVisitors = [
      { id: 'cured-dog', animal: 'dog', animalName: '강아지', remedyName: '활력 충전 시럽', workTitle: '활력 충전!', form: 'syrup', color: '#E8B84C', curedAt: now - 1000, day: 1 },
      { id: 'cured-cat', animal: 'cat', animalName: '고양이', remedyName: '포근 시럽', workTitle: '포근 충전!', form: 'syrup', color: '#E8B6B5', curedAt: now - 900, day: 1 },
    ];
    const existingIds = new Set(d.works.map((w) => w.id));
    const add = works.filter((w) => !existingIds.has(w.id));
    await st._saveNow({ ...d, works: [...d.works, ...add], village: { ...d.village, day: 1, curedVisitors, dayActions: 0, dayPhase: 'morning' } });
    return { works: window.__MY_TOWN__.getState().data.works.length };
  }, { baker: BAKER_OK, artist: ARTIST_OK, stargazer: STARGAZER_OK });
}

async function runFlow(W, H) {
  OUT = OUT_ROOT;
  SHOT_SUFFIX = `-${W}x${H}`;
  for (const k of Object.keys(ASSET_STATUS)) delete ASSET_STATUS[k];
  fs.mkdirSync(OUT, { recursive: true });
  results = [];
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  const t0 = Date.now();
  const Z = W <= 700 ? 1.35 : 0.95;

  // 1) 타이틀 · 버전 v2.4
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await shot(page, '01-title.png');
  const build = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 — 버전 표기 v2.4 · <short-sha>`, /^v2\.4 · [0-9a-f]{7}$/.test(build) && build.endsWith(HEAD), `${build} (HEAD ${HEAD})`);

  // 2) 새 마을 → 첫 가게(빵집) → 나머지 9개 가게 → 대표 작품·완치 동물 시드
  setStage('opening');
  await createVillage(page);
  await page.evaluate(async () => {
    window.__MY_TOWN__.getState().openBuildShop('p1');
    await new Promise((r) => setTimeout(r, 80));
    await window.__MY_TOWN__.getState().buildShopWithPreset('baker', '달콤 베이커리');
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await new Promise((r) => setTimeout(r, 120));
    await window.__MY_TOWN__.getState()._saveNow(null);
  });
  await sleep(1200);
  await dismissStoryScene(page);
  await dismissConfirm(page);
  setStage('build-all');
  const built = await buildAll(page, OTHER_SHOPS);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);
  setStage('seed-works');
  const seeded = await seedWorks(page);
  check(`${W}×${H} 대표 작품 3개(빵·화가·별지기) + 완치 동물 2마리 시드`, seeded.works === 3, JSON.stringify(seeded));
  await goVillage(page);
  await sleep(900);
  await closeHint(page);

  // 3) 아침 — 맑고 상쾌한 기본 톤
  setStage('morning');
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await settle(page);
  await sleep(900);
  const sMorning = await snap(page);
  await shot(page, '02-village-morning.png', true);
  check(`${W}×${H} 아침 조명 — phase morning · 옅은 틴트(≤0.06) · 불빛 0 · 긴 그림자 0`, sMorning?.lighting?.phase === 'morning' && sMorning.lighting.tintAlpha > 0 && sMorning.lighting.tintAlpha <= 0.06 && sMorning.lighting.glowCount === 0 && sMorning.lighting.longShadowCount === 0, JSON.stringify(sMorning?.lighting));
  check(`${W}×${H} 아침 — 별자리 없음(constellationBlend plain)`, sMorning?.lighting?.constellationBlend === 'plain' && sMorning?.tracesSky?.visible === false, JSON.stringify(sMorning?.tracesSky));
  check(`${W}×${H} 집 외관이 마을에 서 있다(아침 · 불빛 꺼짐)`, !!sMorning?.home && sMorning.home.lit === false && sMorning.home.x === 1520 && sMorning.home.y === 1150, JSON.stringify(sMorning?.home));

  // 4) 오후 — 황금빛 틴트 + 긴 그림자 · 완치 동물 말풍선 한 마리씩
  setStage('afternoon');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'afternoon', dayActions: 2 } });
  });
  await goVillage(page);
  await sleep(500);
  await closeHint(page);
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await settle(page);
  await sleep(900);
  const sAfter = await snap(page);
  await shot(page, '03-village-afternoon.png', true);
  check(`${W}×${H} 오후 조명 — phase afternoon · 황금빛 틴트(0.16) · 불빛 0 · 긴 그림자 11(가게 10 + 집 1)`, sAfter?.lighting?.phase === 'afternoon' && Math.abs(sAfter.lighting.tintAlpha - 0.16) < 0.012 && sAfter.lighting.glowCount === 0 && sAfter.lighting.longShadowCount === 11, JSON.stringify(sAfter?.lighting));
  check(`${W}×${H} 오후 — 별자리 없음`, sAfter?.lighting?.constellationBlend === 'plain' && sAfter?.tracesSky?.visible === false, String(sAfter?.lighting?.constellationBlend));

  // 4b) 완치 동물 말풍선 — 한 번에 한 마리만(비겹침)
  setStage('cured-bubble');
  await centerOn(page, 1545, 250, Z);
  let bubbleSeen = new Set();
  let maxVisible = 0;
  let bubbleShot = false;
  const tb = Date.now();
  while (Date.now() - tb < 60000) {
    const s = await snap(page);
    const list = s?.curedBubbles ?? [];
    const vis = list.filter((b) => b.visible);
    maxVisible = Math.max(maxVisible, vis.length);
    for (const b of vis) bubbleSeen.add(b.animal);
    if (vis.length >= 1 && !bubbleShot) {
      await shot(page, '11-cured-bubble.png');
      bubbleShot = true;
    }
    if (bubbleShot && bubbleSeen.size >= 2) break;
    await sleep(360);
  }
  check(`${W}×${H} 완치 동물 2마리 — “다 나았어요!” 말풍선은 한 번에 최대 1마리(겹침 0)`, maxVisible <= 1 && bubbleShot, `maxVisible=${maxVisible} seen=${[...bubbleSeen].join(',')}`);
  check(`${W}×${H} 완치 동물 2마리 — 차례로 둘 다 말풍선 차례가 온다`, bubbleSeen.size >= 2, [...bubbleSeen].join(','));

  // 5) 저녁 — 남보라 틴트 + 가로등·가게 창문·집 창문·무대 불빛 + 별자리 soft 블렌딩
  setStage('evening');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'evening', dayActions: 4 } });
  });
  await goVillage(page);
  await sleep(500);
  await closeHint(page);
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await settle(page);
  await sleep(900);
  const sEve = await snap(page);
  await shot(page, '04-village-evening.png', true);
  const kinds = sEve?.lighting?.glowKinds ?? [];
  check(`${W}×${H} 저녁 조명 — phase evening · 남보라 틴트(0.30) · 긴 그림자 0`, sEve?.lighting?.phase === 'evening' && Math.abs(sEve.lighting.tintAlpha - 0.3) < 0.02 && sEve.lighting.longShadowCount === 0, JSON.stringify(sEve?.lighting));
  check(`${W}×${H} 저녁 불빛 — 가로등·가게 창문·집 창문·무대 모두 켜짐`, sEve?.lighting?.glowCount === 15 && ['lamp', 'window', 'home', 'stage'].every((k) => kinds.includes(k)), `count=${sEve?.lighting?.glowCount} kinds=${kinds.join(',')}`);
  check(`${W}×${H} 저녁 집 — 창문 불빛 켜짐(lit)`, sEve?.home?.lit === true, JSON.stringify(sEve?.home));
  check(`${W}×${H} 저녁 별자리 — 별지기 별자리가 하늘에 뜨고 저녁 배경에 soft 블렌딩`, sEve?.tracesSky?.visible === true && sEve?.lighting?.constellationBlend === 'soft' && (sEve?.traces ?? []).find((x) => x.kind === 'stargazer')?.visible === true, JSON.stringify({ sky: sEve?.tracesSky?.constellation, blend: sEve?.lighting?.constellationBlend }));

  // 5b) 저녁 별자리 스포트라이트
  await centerOn(page, 1520, -150, Z);
  await page.evaluate(() => window.__MT_VILLAGE__?.zoomBy?.(1.334));
  await settle(page);
  await sleep(400);
  await shot(page, '12-evening-constellation.png', true);

  // 5c) 저녁 집 스포트라이트 (창문 불빛)
  setStage('evening-home');
  await centerOn(page, 1520, 1060, Z);
  const sHomeEve = await snap(page);
  check(`${W}×${H} 저녁 집 외관이 화면 안`, !!sHomeEve?.home?.client && sHomeEve.home.client.r > 0 && sHomeEve.home.client.l < W && sHomeEve.home.client.b > 0 && sHomeEve.home.client.t < H, JSON.stringify(sHomeEve?.home?.client ?? null));
  await shot(page, '05-village-evening-home.png', true);

  // 6) 집 누르기 → 집 실내(벽 액자에 화가 대표 그림)
  setStage('home-click');
  const homePt = await page.evaluate(() => window.__MT_VILLAGE__?.getHomeClientPoint?.() ?? null);
  if (homePt) {
    await page.mouse.click(homePt.x, homePt.y);
    await sleep(1300);
  }
  const homeScreen = await rectOf(page, '[data-testid=home-screen]');
  check(`${W}×${H} 집 외관 클릭 → 집 실내 화면(home-screen) 진입`, !!homeScreen, JSON.stringify(homePt));
  const homeDom = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=home-screen]');
    if (!root) return null;
    const frame0 = root.querySelector('[data-testid=home-frame-0]');
    const floorItems = Array.from(root.querySelectorAll('.home-floor-item')).map((e) => e.getAttribute('data-item'));
    const wallItems = Array.from(root.querySelectorAll('.home-wall-item')).map((e) => e.getAttribute('src'));
    return {
      frames: Array.from(root.querySelectorAll('.home-frame')).length,
      frame0Work: frame0?.getAttribute('data-work-id') ?? '',
      frame0Tag: frame0?.querySelector('.home-frame-tag')?.textContent?.trim() ?? '',
      frame0Auto: frame0?.classList.contains('is-auto') ?? false,
      floorItems,
      wallItems,
      bed: !!root.querySelector('[data-testid=home-bed-btn]'),
      desk: !!root.querySelector('[data-testid=home-desk]'),
      phase: root.getAttribute('data-phase'),
      dayChip: root.querySelector('[data-testid=home-day-chip]')?.textContent ?? '',
      caption: root.querySelector('[data-testid=home-frame-auto-caption]')?.textContent ?? '',
    };
  });
  check(`${W}×${H} 집 실내 — 벽 액자 4칸 · 첫 칸에 화가 대표 그림(예술가 최신작 「봄꽃 정원」) 자동`, homeDom?.frames === 4 && homeDom.frame0Work === 'w-tr-artist' && homeDom.frame0Auto === true && homeDom.frame0Tag.includes('화가 그림') && homeDom.caption.includes('화가 대표 그림'), JSON.stringify(homeDom));
  check(`${W}×${H} 집 실내 — 침대·책상·화분·창문·러그·의자 배치`, !!homeDom?.bed && !!homeDom?.desk && (homeDom?.floorItems ?? []).includes('plant_monstera') && (homeDom?.floorItems ?? []).includes('rug_flower') && (homeDom?.floorItems ?? []).includes('chair_pink') && (homeDom?.wallItems ?? []).some((s) => String(s).includes('window_round')), JSON.stringify({ floor: homeDom?.floorItems, wall: homeDom?.wallItems }));
  check(`${W}×${H} 집 실내 — 저녁 시간대(1일차 · 저녁)`, homeDom?.phase === 'evening' && /1일차 · 저녁/.test(homeDom?.dayChip ?? ''), `${homeDom?.phase} / ${homeDom?.dayChip}`);
  const endBtn = await rectOf(page, '[data-testid=home-end-day-btn]');
  const bedBtn = await rectOf(page, '[data-testid=home-bed-btn]');
  check(`${W}×${H} 집 — [하루 마무리하기] 버튼과 침대가 화면 안`, inViewport(endBtn, W, H) && inViewport(bedBtn, W, H), `end=${JSON.stringify(endBtn)} bed=${JSON.stringify(bedBtn)}`);
  check(`${W}×${H} 집 — [하루 마무리하기] 버튼 높이 ≥ 44px`, (endBtn?.h ?? 0) >= 44, String(endBtn?.h));
  await shot(page, '06-home-interior.png');

  // 6a-2) v2.4 클레이 교체 — 침대·책상 3D 클레이 PNG · 가구 비겹침
  setStage('home-clay');
  const clayDom = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=home-screen]');
    if (!root) return null;
    const box = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
    };
    const bedImg = root.querySelector('[data-testid=home-bed-btn] img');
    const deskImg = root.querySelector('[data-testid=home-desk]');
    const item = (id) => root.querySelector(`.home-floor-item[data-item="${id}"]`);
    return {
      room: box(root.querySelector('[data-testid=home-room]')),
      bed: { ...box(bedImg), src: bedImg?.getAttribute('src') ?? '', nat: bedImg ? `${bedImg.naturalWidth}x${bedImg.naturalHeight}` : '' },
      desk: { ...box(deskImg), src: deskImg?.getAttribute('src') ?? '', nat: deskImg ? `${deskImg.naturalWidth}x${deskImg.naturalHeight}` : '' },
      plant: box(item('plant_monstera')),
      chair: box(item('chair_pink')),
      rug: box(item('rug_flower')),
      shelf: box(item('shelf')),
      caption: box(root.querySelector('[data-testid=home-frame-auto-caption]')),
    };
  });
  check(`${W}×${H} 집 실내 — 침대·책상이 3D 클레이 PNG(자연 크기 로드)`, /furniture\/home-bed\.png$/.test(clayDom?.bed?.src ?? '') && /furniture\/home-desk\.png$/.test(clayDom?.desk?.src ?? '') && clayDom?.bed?.nat === '300x264' && clayDom?.desk?.nat === '300x260', JSON.stringify({ bed: clayDom?.bed?.src, desk: clayDom?.desk?.src, nat: [clayDom?.bed?.nat, clayDom?.desk?.nat] }));
  const interArea = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) : 0);
  const plantOnBed = interArea(clayDom?.bed, clayDom?.plant) / Math.max(1, (clayDom?.plant?.w ?? 1) * (clayDom?.plant?.h ?? 1));
  const chairOnDesk = interArea(clayDom?.desk, clayDom?.chair) / Math.max(1, (clayDom?.chair?.w ?? 1) * (clayDom?.chair?.h ?? 1));
  const plantCx = clayDom ? (clayDom.plant.l + clayDom.plant.r) / 2 : 0;
  const chairCx = clayDom ? (clayDom.chair.l + clayDom.chair.r) / 2 : 0;
  check(`${W}×${H} 집 실내 — 몬스테라 화분이 침대를 가리지 않는다(화분 중심이 침대 오른쪽 밖 · 겹침 ≤ 35%)`, !!clayDom && plantCx > clayDom.bed.r && plantOnBed <= 0.35, `plantCx=${Math.round(plantCx)} bedR=${Math.round(clayDom?.bed?.r ?? 0)} overlap=${(plantOnBed * 100).toFixed(1)}%`);
  check(`${W}×${H} 집 실내 — 분홍 의자가 책상을 어색하게 덮지 않는다(의자 중심이 책상 왼쪽 밖 · 겹침 ≤ 35%)`, !!clayDom && chairCx < clayDom.desk.l && chairOnDesk <= 0.35, `chairCx=${Math.round(chairCx)} deskL=${Math.round(clayDom?.desk?.l ?? 0)} overlap=${(chairOnDesk * 100).toFixed(1)}%`);
  const roomIn = (b) => !!b && !!clayDom?.room && b.l >= clayDom.room.l - 1 && b.r <= clayDom.room.r + 1 && b.t >= clayDom.room.t - 1 && b.b <= clayDom.room.b + 1;
  check(`${W}×${H} 집 실내 — 침대·책상·화분·의자·선반 모두 방 안에 들어온다`, ['bed', 'desk', 'plant', 'chair', 'shelf'].every((k) => roomIn(clayDom?.[k])), JSON.stringify({ bed: clayDom?.bed, desk: clayDom?.desk, plant: clayDom?.plant, chair: clayDom?.chair, shelf: clayDom?.shelf, room: clayDom?.room }));
  check(`${W}×${H} 집 실내 — 안내 캡션이 책상에 가리지 않는다`, !!clayDom?.caption && interArea(clayDom.caption, clayDom.desk) === 0 && roomIn(clayDom.caption), JSON.stringify({ caption: clayDom?.caption, desk: clayDom?.desk }));

  // 6b) 벽 액자 고르기 — 내 작품 걸기
  setStage('home-wall');
  await page.locator('[data-testid=home-wall-btn]').click();
  await sleep(500);
  const wallModal = await rectOf(page, '[data-testid=home-wall-modal]');
  check(`${W}×${H} [벽 액자] 모달 열림`, !!wallModal && inViewport(wallModal, W, H), JSON.stringify(wallModal));
  const pick = page.locator('[data-testid=home-wall-pick-w-tr-baker]');
  if (await pick.count()) {
    await pick.click();
    await sleep(450);
  }
  await shot(page, '14-home-wall-modal.png');
  const pickedIds = await page.evaluate(() => window.__MY_TOWN__.getState().data?.village.home?.displayWorkIds ?? []);
  check(`${W}×${H} 벽 액자 — 내 작품(딸기 케이크) 걸기 → displayWorkIds 에 담김`, pickedIds.includes('w-tr-baker'), JSON.stringify(pickedIds));
  const closeWall = page.locator('[data-testid=home-wall-close]');
  if (await closeWall.count()) {
    await closeWall.click();
    await sleep(400);
  }
  const frameAfter = await page.evaluate(() => document.querySelector('[data-testid=home-frame-0]')?.getAttribute('data-work-id') ?? '');
  check(`${W}×${H} 벽 액자 — 고른 작품이 첫 칸에 걸린다`, frameAfter === 'w-tr-baker', frameAfter);

  // 7) 하루 마무리하기 → 밤 연출 → 밤 일기 → 다음 날 아침
  setStage('end-day');
  // 오늘 만든 작품 하나를 기준선(집에 들어온 시각) 이후로 넣는다 — 일기가 사실을 담는지 확인
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const now = Date.now();
    const w = { id: 'w-today', villageId: d.village.id, jobId: 'baker', type: 'free', title: '오늘의 딸기 케이크', payload: { kind: 'baker', layers: [{ sponge: 'vanilla', cream: 'strawberry' }, { sponge: 'vanilla', cream: 'strawberry' }], fillings: ['strawberry'], bake: 'perfect', bakeMeter: 0.5, icing: 'pink', icingStyle: 'smooth', toppings: [] }, createdAt: now, updatedAt: now, version: 1 };
    await st._saveNow({ ...d, works: [...d.works, w] });
  });
  await sleep(350);
  await page.locator('[data-testid=home-end-day-btn]').click();
  await sleep(220);
  const fade = await page.evaluate(() => !!document.querySelector('[data-testid=home-night-fade]'));
  if (fade) await shot(page, '07-home-night-fade.png');
  check(`${W}×${H} 하루 마무리하기 → 밤 연출(home-night-fade)`, fade);
  await page.waitForSelector('[data-testid=night-diary-modal]', { timeout: 6000 }).catch(() => {});
  await sleep(400);
  const diary = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=night-diary-modal]');
    if (!root) return null;
    const lines = Array.from(root.querySelectorAll('.night-diary-line')).map((e) => (e.textContent ?? '').trim());
    const rect = root.getBoundingClientRect();
    return { title: root.querySelector('.modal-title')?.textContent ?? '', day: root.querySelector('[data-testid=night-diary-card]')?.getAttribute('data-day') ?? '', lines, token: root.querySelector('[data-testid=night-diary-token]')?.textContent?.trim() ?? '', inView: rect.left >= -1 && rect.top >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1 };
  });
  check(`${W}×${H} 밤 일기 카드가 뜬다(1일차 밤)`, !!diary && diary.day === '1' && diary.title.includes('1일차 밤'), JSON.stringify(diary?.title));
  check(`${W}×${H} 밤 일기 — 사실 기반 2~3줄 · 각 48자 이내 · 오늘 작품 제목`, !!diary && diary.lines.length >= 2 && diary.lines.length <= 3 && diary.lines.every((l) => l.length > 0 && l.length <= 48) && diary.lines[0].includes('오늘의 딸기 케이크'), JSON.stringify(diary?.lines));
  check(`${W}×${H} 밤 일기 — 오늘 작품 미니 토큰`, !!diary && diary.token.includes('오늘의 딸기 케이크'), diary?.token);
  check(`${W}×${H} 밤 일기 — 모달이 화면 안(잘림 0)`, !!diary && diary.inView === true);
  const sleepBtn = await rectOf(page, '[data-testid=night-diary-sleep]');
  check(`${W}×${H} 밤 일기 — [잘 자요, 내일 만나요] 버튼이 화면 안`, inViewport(sleepBtn, W, H), JSON.stringify(sleepBtn));
  await shot(page, '08-night-diary.png');
  const diaryDecor = await page.evaluate(() => {
    const card = document.querySelector('[data-testid=night-diary-card]');
    if (!card) return null;
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    const stars = Array.from(card.querySelectorAll('.night-diary-star')).map(r);
    const lines = Array.from(card.querySelectorAll('.night-diary-line')).map(r);
    const hit = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
    return {
      stars: stars.length,
      overlaps: stars.filter((s) => lines.some((l) => hit(s, l))).length,
      koClose: card.querySelectorAll('.night-diary-line .ko-br-close').length,
      koText: card.querySelectorAll('.night-diary-line .ko-text').length,
      firstLine: card.querySelector('.night-diary-line')?.textContent ?? '',
    };
  });
  check(`${W}×${H} 밤 일기 — 반짝이가 본문 글자와 겹치지 않는다`, !!diaryDecor && diaryDecor.stars >= 2 && diaryDecor.overlaps === 0, JSON.stringify({ stars: diaryDecor?.stars, overlaps: diaryDecor?.overlaps }));
  check(`${W}×${H} 밤 일기 — 본문 <KoText> 적용(닫는 괄호 여백 보정)`, !!diaryDecor && diaryDecor.koText >= 2 && diaryDecor.koClose >= 1 && diaryDecor.firstLine.includes('「오늘의 딸기 케이크」'), JSON.stringify({ koText: diaryDecor?.koText, koClose: diaryDecor?.koClose, firstLine: diaryDecor?.firstLine?.slice(0, 40) }));
  await page.locator('[data-testid=night-diary-sleep]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 }).catch(() => {});
  await sleep(1600);
  const after = await page.evaluate(() => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    return { screen: st.screen, day: d.village.day, dayActions: d.village.dayActions, dayPhase: d.village.dayPhase, diaries: (d.village.home?.diaries ?? []).map((x) => ({ day: x.day, lines: x.lines })), lastNightDay: d.village.home?.lastNightDay, lastNightAt: d.village.home?.lastNightAt, toast: st.toast?.text ?? '' };
  });
  await dismissStoryScene(page);
  await closeHint(page);
  const sNext = await snap(page);
  await shot(page, '09-next-morning.png');
  check(`${W}×${H} [잘 자요, 내일 만나요] → 다음 날 아침 — 2일차 · dayActions 0 · dayPhase morning · 마을 화면`, after.screen === 'village' && after.day === 2 && after.dayActions === 0 && after.dayPhase === 'morning', JSON.stringify({ screen: after.screen, day: after.day, actions: after.dayActions, phase: after.dayPhase }));
  check(`${W}×${H} 다음 날 아침 — 일기가 집에 저장(1일차 밤) · lastNightDay 1 · lastNightAt 기록`, after.diaries.length === 1 && after.diaries[0].day === 1 && after.lastNightDay === 1 && typeof after.lastNightAt === 'number', JSON.stringify(after.diaries.map((x) => x.day)));
  check(`${W}×${H} 다음 날 아침 — 아침 조명으로 돌아옴(morning · 불빛 0 · 별자리 없음)`, sNext?.lighting?.phase === 'morning' && sNext?.lighting?.glowCount === 0 && sNext?.tracesSky?.visible === false && sNext?.home?.lit === false, JSON.stringify(sNext?.lighting));
  check(`${W}×${H} 다음 날 아침 토스트 — “2일차 아침이 밝았어요!”`, /2일차 아침이 밝았어요/.test(after.toast), after.toast.slice(0, 60));

  // 8) 수첩 ‘이야기’ 탭 — 지난 밤 일기 다시 보기
  setStage('notebook-diary');
  await page.evaluate(() => window.__MY_TOWN__.getState().openModal('notebook'));
  await sleep(600);
  const storyTab = page.locator('[data-testid=notebook-tab-story]');
  if (await storyTab.count()) {
    await storyTab.click();
    await sleep(450);
  }
  const nbDiary = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=notebook-diary-section]');
    if (!root) return null;
    return {
      cards: root.querySelectorAll('.diary-archive-card').length,
      day: root.querySelector('.diary-archive-day')?.textContent?.trim() ?? '',
      text: root.textContent ?? '',
      rect: (() => {
        const r = root.getBoundingClientRect();
        return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      })(),
    };
  });
  check(`${W}×${H} 수첩 이야기 탭 — 지난 밤 일기(1일차 밤) 다시 보기`, !!nbDiary && nbDiary.cards === 1 && nbDiary.day.includes('1일차 밤') && nbDiary.text.includes('오늘의 딸기 케이크'), JSON.stringify({ cards: nbDiary?.cards, day: nbDiary?.day }));
  await shot(page, '13-notebook-diary.png');
  const nbClose = page.locator('[data-testid=notebook-modal] [data-testid=modal-close]');
  if (await nbClose.count()) {
    await nbClose.first().click();
    await sleep(400);
  }

  // 9) 일상 대화 카드 — KoText 「…」 괄호 여백 보정
  setStage('daily-talk');
  let talkRes = null;
  for (let attempt = 0; attempt < 12 && !talkRes; attempt++) {
    const s = await snap(page);
    const cands = (s?.residents ?? []).filter((r) => r.alpha > 0.9);
    if (cands.length === 0) break;
    const cand = cands[attempt % cands.length];
    await centerOn(page, cand.x, cand.y - 20, Z);
    const now = await snap(page);
    const cur = (now?.residents ?? []).find((r) => r.id === cand.id) ?? cand;
    const pt = await page.evaluate((o) => window.__MT_VILLAGE__?.logicalToClient?.(o.x, o.y - 50), { x: cur.x, y: cur.y });
    if (pt && pt.x > 24 && pt.x < W - 24 && pt.y > 96 && pt.y < H - 60) {
      await page.mouse.click(pt.x, pt.y);
      await sleep(750);
      const card = await rectOf(page, '[data-testid=daily-talk-card]');
      if (card) talkRes = { card, cand: cur };
      else {
        const st = await rectOf(page, '[data-testid=story-talk-card]');
        if (st) {
          const closeBtn = page.locator('[data-testid=story-talk-close], [data-testid=story-talk-later]').first();
          if (await closeBtn.count()) await closeBtn.click().catch(() => {});
          await sleep(300);
        }
        await dismissConfirm(page);
      }
    }
  }
  check(`${W}×${H} 크루 클릭 → 일상 대화 카드 열림`, !!talkRes && inViewport(talkRes.card, W, H), JSON.stringify(talkRes?.card ?? null));
  if (talkRes) {
    const info = await page.evaluate(() => {
      const card = document.querySelector('[data-testid=daily-talk-card]');
      return {
        memory: card?.querySelector('[data-testid=daily-talk-memory]')?.textContent ?? '',
        lines: Array.from(card?.querySelectorAll('.daily-talk-line') ?? []).map((e) => e.textContent ?? ''),
        koClose: card?.querySelectorAll('.ko-br-close').length ?? 0,
        koText: card?.querySelectorAll('.ko-text').length ?? 0,
        box: (() => {
          const r = card.getBoundingClientRect();
          return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
        })(),
      };
    });
    const hasBracket = info.memory.includes('」') || info.lines.some((l) => l.includes('」'));
    check(`${W}×${H} 일상 대화 카드 — 「…」 문장에 KoText 적용(닫는 괄호 .ko-br-close 로 좁힘)`, hasBracket && info.koClose >= 1 && info.koText >= 2, JSON.stringify({ hasBracket, koClose: info.koClose, koText: info.koText, memory: info.memory.slice(0, 50) }));
    check(`${W}×${H} 일상 대화 카드 — 화면 안(잘림 0)`, inViewport(info.box, W, H), JSON.stringify(info.box));
    await shot(page, '10-daily-talk-kotext.png');
    const closeCard = page.locator('[data-testid=daily-talk-close]');
    if (await closeCard.count()) {
      await closeCard.click();
      await sleep(350);
    }
  }

  // 10) 가로 넘침 없음 + 콘솔·페이지 오류 0
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${W}×${H} 가로 넘침 없음`, !overflow);
  check(`${W}×${H} 3D 클레이 PNG 3종 요청 200 (외관·침대·책상)`, ['home-exterior.png', 'home-bed.png', 'home-desk.png'].every((f) => ASSET_STATUS[f] === 200), JSON.stringify(ASSET_STATUS));
  const errs = Object.entries(errorsByStage).filter(([, v]) => v.length > 0);
  check(`${W}×${H} 콘솔·페이지 오류 0`, errs.length === 0, JSON.stringify(errs).slice(0, 400));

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
    console.log(`  ✗ FAIL ${W}×${H} 흐름 예외: ${String(e && e.stack ? e.stack : e).slice(0, 600)}`);
  }
}
fs.writeFileSync(path.join(OUT_ROOT, 'report.json'), JSON.stringify({ head: HEAD, passed: totalPass, failed: totalFail, resolutions: RESLIST.map(([w, h]) => `${w}x${h}`) }, null, 2));
await browser.close();
server.kill();
console.log(`\n═══ v2.4 실화면 검증: 통과 ${totalPass} · 실패 ${totalFail} ═══`);
process.exit(totalFail > 0 ? 1 : 0);
