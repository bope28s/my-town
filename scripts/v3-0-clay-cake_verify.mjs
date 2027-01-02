/**
 * 작은 마을 v3.0 후속(clay cake) — 생일 파티 촛불·빵 토큰 → 3D 클레이 PNG 교체 검증 (Playwright)
 *   · 03-plaza-stage-birthday R2 토토 생일 파티 광장 — 파티 테이블 위 2D 초 2개 대신 3D 클레이 케이크(birthdayCake) Sprite 인지
 *   · 04-tableau-multi          R1 한 컷 — 작곡가 대체 토큰이 ♪ 글자 대신 3D 클레이 음표(token-composer) 로 그려지는지
 *   · 05-tableau-single         R2 한 컷 — 빵집 대체 토큰이 ‘빵’ 글자 대신 3D 클레이 케이크(token-baker) 로 그려지는지
 *   · /assets/stage/*.png 9종(기존 6 + birthday-cake·token-baker·token-composer) 모두 HTTP 200 · 로드 완료 확인
 *   · 그 밖의 회귀 항목(수첩 여백·토큰 위치·한 컷·조명·집 실내 등)은 v3.0-clay-stage 와 동일
 *
 * 산출물: screenshots/v3-0-clay-cake/<해상도>/*.png + report-<해상도>.json
 *         screenshots/v3-0-clay-cake/02-plaza-stage-concert-<해상도>.png · 03-plaza-stage-birthday-<해상도>.png
 *         screenshots/v3-0-clay-cake/04-tableau-multi-<해상도>.png · 05-tableau-single-<해상도>.png · 06-notebook-series-<해상도>.png
 *   01-title                     타이틀 (v3.0 · <short-sha>)
 *   02-plaza-stage-concert       실제 광장 무대 — R1 루나의 작은 별빛 음악회 (저녁 · 여러 가게 참여)
 *   03-plaza-stage-birthday      실제 광장 무대 — R2 토토의 생일 파티 (저녁 · 빵집 1곳 참여)
 *   04-tableau-multi             여러 가게 참여 한 컷 (R1 · 별지기+작곡가+빵집)
 *   05-tableau-single            1가게 참여 한 컷 (R2 · 빵집 1곳 — 빈 슬롯/점선 0)
 *   06-notebook-series           수첩 ‘이야기’ 연작 진행 카드
 *   07-memory-tableau            추억첩에서 한 컷 재열람
 *   08-tableau-after-reload      새로고침 뒤 추억첩에서 다시 연 한 컷
 *   09-village-next-day          다음 날 아침 — 광장 연출 해제(한 컷은 보존)
 *   10-village-morning           회귀: 아침 조명 · 집 외관
 *   11-village-afternoon         회귀: 오후 3단 조명(틴트·긴 그림자 11)
 *   12-home-interior             회귀: 우리 집 3D 클레이 실내
 *   13-traces-smoke              회귀: 10직업 흔적(시드 3종 보임)
 *   14-interior-card             회귀: 실내 이야기 카드 비겹침
 *   15-afternoon-next-morning    회귀: 아침 조명 복귀
 *
 * 실행(빌드 후):
 *   PATH=/workspace/tools/node-v20.18.0-linux-x64/bin:$PATH \
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *   node scripts/v3-0_verify.mjs            (기본 844×390 · 1280×800 · 667×320)
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'screenshots', 'v3-0-clay-cake');
fs.mkdirSync(OUT_ROOT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4628);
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

// R1(별지기+작곡가)이 먼저 시작되도록 별지기 → 작곡가 순으로 짓고, 나머지 8개 가게를 이어 짓는다
const R1_SHOPS = [
  ['p10', 'stargazer', '별빛 천문대'],
  ['p7', 'composer', '별빛 음악실'],
  ['p1', 'baker', '달콤 베이커리'],
  ['p2', 'florist', '꽃송이 꽃집'],
  ['p3', 'vet', '몽글 동물병원'],
  ['p4', 'fashion', '반짝 부티크'],
  ['p6', 'artist', '알록 화실'],
  ['p5', 'farmer', '햇살 농장'],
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
/** /assets/stage/*.png 응답 기록 — 해상도마다 초기화, 6종 모두 HTTP 200 인지 확인한다 */
let stageAssetResponses = {};
const STAGE_ASSET_IDS = ['balloons', 'garland', 'party-table', 'gift-box', 'stage-banner', 'lantern', 'birthday-cake', 'token-baker', 'token-composer'];
const STAGE_KIND_ASSET = { balloon: 'balloons.png', pennant: 'garland.png', cakeTable: 'party-table.png', giftBox: 'gift-box.png', banner: 'stage-banner.png', lantern: 'lantern.png', birthdayCake: 'birthday-cake.png' };
const STAGE_CLAY_KINDS = Object.keys(STAGE_KIND_ASSET);
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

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
  page.on('response', (res) => {
    const u = res.url();
    const m = /\/assets\/stage\/([a-z-]+\.png)(?:\?.*)?$/.exec(u);
    if (m) (stageAssetResponses[m[1]] ??= []).push(res.status());
  });
  return { ctx, page, setStage };
}

const rafWait = (page) =>
  page.evaluate(
    () =>
      new Promise((r) => {
        if (typeof requestAnimationFrame !== 'function') return r(null);
        requestAnimationFrame(() => requestAnimationFrame(() => r(null)));
      }),
  );
const shot = async (page, name, double = false) => {
  for (let i = 0; i < 4; i++) {
    try {
      await rafWait(page);
      await sleep(140);
      await page.screenshot({ path: path.join(OUT, name) });
      if (double) {
        await sleep(700);
        await rafWait(page);
        await sleep(120);
        await page.screenshot({ path: path.join(OUT, name) });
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
const inViewport = (r, W, H) => !!r && r.l >= -2 && r.t >= -2 && r.r <= W + 2 && r.b <= H + 2;

async function createVillage(page, slot = 1) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await page.locator(`[data-testid=slot-${slot}]`).click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(250);
  await page.locator('[data-testid=village-name-input]').fill(slot === 1 ? '별빛 마을' : '생일 마을');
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
  for (let i = 0; i < 5; i++) {
    const ok = page.locator('[data-testid=story-scene-ok]');
    if ((await ok.count()) === 0) return;
    await ok.first().click().catch(() => {});
    await sleep(300);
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
  while (Date.now() - t0 < 6000) {
    const s = await page.evaluate(() => {
      const sn = window.__MT_VILLAGE__?.getSnapshot?.();
      return sn ? { flying: !!sn.view?.flying, animating: !!sn.lighting?.animating } : null;
    });
    if (!s) break;
    if (!s.flying && !s.animating) break;
    await sleep(120);
  }
  await sleep(320);
};
const centerOn = async (page, x, y, z) => {
  await page.evaluate((o) => window.__MT_VILLAGE__?.centerOn?.(o.x, o.y, o.z), { x, y, z });
  await settle(page);
};
/** 광장 무대를 목표 절대 배율로 프레이밍 — 가게 수(전체 보기 경계)에 따라 centerOn 상한이 달라서 zoomBy 로 맞춘다 */
const frameStage = async (page, target) => {
  await centerOn(page, 1077, 800, 9);
  const cur = (await snap(page))?.view?.scale ?? target;
  if (Math.abs(cur - target) > 0.02) {
    await page.evaluate((f) => window.__MT_VILLAGE__?.zoomBy?.(f), target / cur);
    await sleep(400);
  }
  await settle(page);
};
const closeHint = async (page) => {
  for (let i = 0; i < 8; i++) {
    const r = await rectOf(page, '[data-testid=village-hint-wrap]');
    if (!r) return;
    await page.evaluate(() => document.querySelector('[data-testid=village-hint-close]')?.click?.());
    await sleep(300);
  }
};

async function buildShops(page, list) {
  return page.evaluate(async (shops) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 20000 } });
    for (const [plotId, jobId, shopName] of shops) {
      const s = window.__MY_TOWN__.getState();
      s.dismissGrowthCelebration();
      s.openBuildShop(plotId);
      await new Promise((r) => setTimeout(r, 70));
      const ok = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
      if (!ok) return { ok: false, at: jobId };
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      await new Promise((r) => setTimeout(r, 70));
    }
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await window.__MY_TOWN__.getState()._saveNow(null);
    const d = window.__MY_TOWN__.getState().data;
    const series = (d.village.lifeStories?.series ?? []).find((s) => s.status === 'running' || s.status === 'finale') ?? null;
    return { ok: true, buildings: d.buildings.length, series: series ? { templateId: series.templateId, title: series.title, episode: series.episode, finaleDay: series.finaleDay, hosts: series.contributedJobIds ?? [] } : null };
  }, list);
}

async function seedWorks(page) {
  return page.evaluate(async (p) => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const now = Date.now();
    const mk = (id, jobId, title, payload, t) => ({ id, villageId: d.village.id, jobId, type: 'free', title, payload, createdAt: t, updatedAt: t, version: 1 });
    const works = [
      mk('w-tr-baker', 'baker', '봄 딸기 케이크', { ...p.baker, kind: 'baker' }, now - 9000),
      mk('w-tr-artist', 'artist', '봄꽃 정원', { ...p.artist, kind: 'artist' }, now - 5000),
      mk('w-tr-stargazer', 'stargazer', '토끼 별자리 그릇', { ...p.stargazer, kind: 'stargazer' }, now - 2000),
    ];
    await st._saveNow({ ...d, works: [...d.works, ...works] });
    return { works: window.__MY_TOWN__.getState().data.works.length };
  }, { baker: BAKER_OK, artist: ARTIST_OK, stargazer: STARGAZER_OK });
}

const readTableauModal = (page) =>
  page.evaluate(() => {
    const modal = document.querySelector('[data-testid=tableau-modal]');
    if (!modal) return null;
    const b = modal.getBoundingClientRect();
    const stage = modal.querySelector('[data-testid=tableau-stage]');
    const sb = stage?.getBoundingClientRect();
    const img = modal.querySelector('[data-testid=tableau-canvas]');
    const ib = img?.getBoundingClientRect();
    const chips = Array.from(modal.querySelectorAll('[data-testid=tableau-caption]'));
    const closeBtn = modal.querySelector('[data-testid=tableau-close]');
    const cb = closeBtn?.getBoundingClientRect();
    let dashed = 0;
    for (const e of modal.querySelectorAll('*')) {
      const cs = getComputedStyle(e);
      if (cs.borderStyle.includes('dashed') || cs.borderStyle.includes('dotted') || cs.outlineStyle === 'dashed') dashed += 1;
    }
    return {
      box: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) },
      title: modal.querySelector('.modal-head')?.textContent?.trim() ?? '',
      stage: sb ? { w: Math.round(sb.width), h: Math.round(sb.height), ratio: sb.width / Math.max(1, sb.height), l: Math.round(sb.left), t: Math.round(sb.top), r: Math.round(sb.right), b: Math.round(sb.bottom) } : null,
      template: stage?.getAttribute('data-template') ?? '',
      host: stage?.getAttribute('data-host') ?? '',
      participants: Number(stage?.getAttribute('data-participants') ?? '0'),
      emptySlots: stage?.getAttribute('data-empty-slots') ?? '',
      tokenCount: Number(stage?.getAttribute('data-token-count') ?? '-1'),
      clayTokenCount: Number(stage?.getAttribute('data-clay-token-count') ?? '-1'),
      chipCount: chips.length,
      chips: chips.map((c) => c.textContent.trim()),
      chipJobs: chips.map((c) => c.getAttribute('data-job')),
      dashed,
      img: ib ? { w: Math.round(ib.width), h: Math.round(ib.height) } : null,
      closeBtn: cb ? { l: Math.round(cb.left), t: Math.round(cb.top), r: Math.round(cb.right), b: Math.round(cb.bottom) } : null,
      modalOverflow: modal.scrollHeight - modal.clientHeight,
      docOverflow: document.documentElement.scrollHeight > window.innerHeight + 1,
      text: modal.textContent ?? '',
    };
  });

function modalChecks(tag, W, H, m, expectTokens = null, expectClay = null) {
  check(`${tag} 한 컷 모달이 화면 안`, !!m && inViewport(m.box, W, H), JSON.stringify(m?.box ?? null));
  check(`${tag} 한 컷 장면 16:9 · 화면 안`, !!m?.stage && Math.abs(m.stage.ratio - 16 / 9) < 0.08 && inViewport(m.stage, W, H), JSON.stringify(m?.stage ?? null));
  check(`${tag} 장면 그림 실제 렌더(canvas img)`, !!m?.img && m.img.w > 40 && m.img.h > 20, JSON.stringify(m?.img ?? null));
  check(`${tag} 자막 칩 수 = 참여 가게 수 · data-empty-slots=0`, !!m && m.chipCount === m.participants && m.emptySlots === '0' && m.chipJobs.length === m.participants, `chips=${m?.chipCount} participants=${m?.participants}`);
  check(`${tag} ‘비어 있어’ 문구 0 · 점선 테두리 0`, !!m && !/비어|점선|아직 비어/.test(m.text) && m.dashed === 0, `dashed=${m?.dashed}`);
  if (expectTokens !== null) {
    check(`${tag} 대체 토큰 스티커 ${expectTokens}개(data-token-count) — 나머지는 실제 작품`, m?.tokenCount === expectTokens, `tokenCount=${m?.tokenCount}`);
  }
  if (expectClay !== null) {
    check(`${tag} 3D 클레이 대체 토큰 ${expectClay}개(data-clay-token-count) — 빵·음표 글자 대신 클레이 그림`, m?.clayTokenCount === expectClay, `clayTokenCount=${m?.clayTokenCount}`);
  }
  check(`${tag} 모달·문서 세로 스크롤 없음(667×320 포함)`, !!m && m.modalOverflow <= 1 && m.docOverflow === false, `modalOverflow=${m?.modalOverflow} docOverflow=${m?.docOverflow}`);
  check(`${tag} 닫기 버튼이 화면 안`, !!m?.closeBtn && inViewport(m.closeBtn, W, H), JSON.stringify(m?.closeBtn ?? null));
}

async function runFlow(W, H) {
  OUT = path.join(OUT_ROOT, `${W}x${H}`);
  fs.mkdirSync(OUT, { recursive: true });
  results = [];
  stageAssetResponses = {};
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  const t0 = Date.now();
  // 광장 무대를 같은 절대 배율로 프레이밍(가게 수가 달라도 광장이 같은 크기로 보인다)
  const Z = W <= 700 ? 0.44 : W >= 1200 ? 0.92 : 0.64;

  // 1) 타이틀 · 버전 v3.0
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await shot(page, '01-title.png');
  const build = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 — 버전 표기 v3.0 · <short-sha>`, /^v3\.0 · [0-9a-f]{7}$/.test(build) && build.endsWith(HEAD), `${build} (HEAD ${HEAD})`);

  // 2) 새 마을(slot 1) → 별지기·작곡가 먼저 → R1 자동 시작 → 나머지 가게
  setStage('opening');
  await createVillage(page, 1);
  setStage('build-all');
  const built = await buildShops(page, R1_SHOPS);
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify({ ok: built.ok, buildings: built.buildings }));
  check(`${W}×${H} 별지기+작곡가 개업 → R1 「루나의 작은 별빛 음악회」 자동 시작`, !!built.series && built.series.templateId === 'series-luna-concert' && built.series.episode === 1 && built.series.finaleDay === 4, JSON.stringify(built.series));
  await goVillage(page);
  setStage('seed-works');
  const seeded = await seedWorks(page);
  check(`${W}×${H} 회귀 시드 — 대표 작품 3개(빵·화가·별지기)`, seeded.works === 3, JSON.stringify(seeded));
  await goVillage(page);
  await sleep(800);
  await closeHint(page);

  // 3) 회귀: 아침 조명 · 집 외관 · 10직업 흔적(시드 3종) · 3D 클레이 집 실내 · 실내 카드 비겹침
  setStage('morning');
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await settle(page);
  await sleep(700);
  const sMorning = await snap(page);
  await shot(page, '10-village-morning.png', true);
  check(`${W}×${H} 회귀 아침 조명 — phase morning · 불빛 0 · 긴 그림자 0`, sMorning?.lighting?.phase === 'morning' && sMorning.lighting.glowCount === 0 && sMorning.lighting.longShadowCount === 0, JSON.stringify(sMorning?.lighting));
  check(`${W}×${H} 회귀 집 외관 — 마을에 서 있음(1520,1150 · 아침 불빛 꺼짐)`, !!sMorning?.home && sMorning.home.x === 1520 && sMorning.home.y === 1150 && sMorning.home.lit === false, JSON.stringify(sMorning?.home));
  const visibleTraces = (sMorning?.traces ?? []).filter((t) => t.visible).map((t) => t.kind);
  check(`${W}×${H} 회귀 10직업 흔적 — 아침에 빵집·화가 흔적이 마을에 보인다(별지기는 저녁)`, ['baker', 'artist'].every((k) => visibleTraces.includes(k)), visibleTraces.join(','));
  await centerOn(page, 1077, 820, Z);
  await shot(page, '13-traces-smoke.png');

  setStage('afternoon');
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'afternoon', dayActions: 2 } });
  });
  await sleep(400);
  await page.evaluate(() => window.__MT_VILLAGE__?.resetView?.());
  await settle(page);
  await sleep(800);
  const sAfter = await snap(page);
  await shot(page, '11-village-afternoon.png', true);
  check(`${W}×${H} 회귀 오후 조명 — phase afternoon · 황금빛 틴트(0.16) · 불빛 0 · 긴 그림자 11`, sAfter?.lighting?.phase === 'afternoon' && Math.abs(sAfter.lighting.tintAlpha - 0.16) < 0.012 && sAfter.lighting.glowCount === 0 && sAfter.lighting.longShadowCount === 11, JSON.stringify(sAfter?.lighting));
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    await st._saveNow({ ...d, village: { ...d.village, dayPhase: 'morning', dayActions: 0 } });
  });
  await sleep(500);

  setStage('home-interior');
  await page.evaluate(() => window.__MY_TOWN__.getState().enterHome());
  await page.waitForSelector('[data-testid=home-screen]', { timeout: 15000 });
  await sleep(1200);
  const homeDom = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=home-screen]');
    if (!root) return null;
    return {
      bed: !!root.querySelector('[data-testid=home-bed-btn]'),
      desk: !!root.querySelector('[data-testid=home-desk]'),
      floorItems: Array.from(root.querySelectorAll('.home-floor-item')).map((e) => e.getAttribute('data-item')),
      wallItems: Array.from(root.querySelectorAll('.home-wall-item')).map((e) => e.getAttribute('src')),
    };
  });
  await shot(page, '12-home-interior.png');
  check(`${W}×${H} 회귀 우리 집 3D 클레이 — 침대·책상·화분·러그·의자·둥근 창`, !!homeDom?.bed && !!homeDom?.desk && ['plant_monstera', 'rug_flower', 'chair_pink'].every((x) => (homeDom?.floorItems ?? []).includes(x)) && (homeDom?.wallItems ?? []).some((s) => String(s).includes('window_round')), JSON.stringify(homeDom));
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveHome());
  await sleep(900);
  await dismissStoryScene(page);

  setStage('interior-card');
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await sleep(1500);
  const cardRect = await rectOf(page, '[data-testid=story-talk-card]');
  const panelRect = await rectOf(page, '[data-testid=interior-play-panel]');
  const makeRect = await rectOf(page, '[data-testid=make-free-btn]');
  const orderRect = await rectOf(page, '[data-testid=bake-start-btn]');
  check(`${W}×${H} 회귀 실내 이야기 카드 — 화면 안 · [만들기]·[주문 받기]·패널과 겹침 0`, !!cardRect && inViewport(cardRect, W, H) && !overlaps(cardRect, makeRect) && !overlaps(cardRect, orderRect) && !overlaps(cardRect, panelRect), `card=${JSON.stringify(cardRect)} make=${JSON.stringify(makeRect)} order=${JSON.stringify(orderRect)}`);
  await shot(page, '14-interior-card.png');
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
  await sleep(1000);
  await dismissStoryScene(page);
  await dismissConfirm(page);
  await goVillage(page);
  await closeHint(page);

  // 4) R1 진행 — 날짜만 넘겨도 다음 편 공개, 3일차에 빵집이 작품을 보탬
  setStage('r1-days');
  await page.evaluate(() => window.__MY_TOWN__.getState().nextDay());
  await sleep(900);
  let dNow = await page.evaluate(() => window.__MY_TOWN__.getState().data);
  const sDay2 = (dNow.village.lifeStories.series ?? [])[0];
  check(`${W}×${H} R1 2일차 — 날짜를 넘기면 다음 편 공개(2일차)`, dNow.village.day === 2 && sDay2.episode === 2 && sDay2.status === 'running', JSON.stringify({ day: dNow.village.day, ep: sDay2.episode, status: sDay2.status }));
  await page.evaluate(() => window.__MY_TOWN__.getState().nextDay());
  await sleep(900);
  dNow = await page.evaluate(() => window.__MY_TOWN__.getState().data);
  const sDay3 = (dNow.village.lifeStories.series ?? [])[0];
  check(`${W}×${H} R1 3일차 — 빵집·꽃집 도움 편 공개(3일차)`, dNow.village.day === 3 && sDay3.episode === 3, JSON.stringify({ day: dNow.village.day, ep: sDay3.episode }));
  const contribute = await page.evaluate(async (p) => {
    const st = window.__MY_TOWN__.getState();
    const res = await st.saveFreeCreation('별 모양 쿠키', p);
    const d = window.__MY_TOWN__.getState().data;
    const s = (d.village.lifeStories.series ?? [])[0];
    return { ok: res.ok, contributed: s.contributedJobIds ?? [], works: d.works.length };
  }, BAKER_OK);
  check(`${W}×${H} R1 3일차 — 빵집 작품으로 선택 참여(contributedJobIds 에 baker)`, contribute.ok === true && contribute.contributed.includes('baker'), JSON.stringify(contribute));
  await dismissStoryScene(page);
  await page.evaluate(() => window.__MY_TOWN__.getState().nextDay());
  await sleep(1000);
  dNow = await page.evaluate(() => window.__MY_TOWN__.getState().data);
  const sDay4 = (dNow.village.lifeStories.series ?? [])[0];
  check(`${W}×${H} R1 4일차 — 피날레 날(4일차 편 · status finale)`, dNow.village.day === 4 && sDay4.episode === 4 && sDay4.status === 'finale', JSON.stringify({ day: dNow.village.day, ep: sDay4.episode, status: sDay4.status }));

  // 4b) 피날레 저녁 — 하루 마무리 시작(강제 저녁)으로 실제 광장 무대가 열린다
  setStage('r1-finale');
  const opened = await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    st.startHomeNight();
    st.cancelHomeNight();
    await st._saveNow(null);
    const d = window.__MY_TOWN__.getState().data;
    return {
      phase: d.village.dayPhase,
      stage: d.village.plazaStage ? { hostKind: d.village.plazaStage.hostKind, jobs: d.village.plazaStage.participantJobIds, tableauId: d.village.plazaStage.tableauId, day: d.village.plazaStage.day } : null,
      tableaux: (d.village.tableaux ?? []).map((t) => ({ id: t.id, title: t.title, templateId: t.templateId, jobs: t.participants.map((p) => p.jobId), participants: t.participants.length })),
      memory: (d.village.memoryBook ?? []).filter((m) => m.tableauId).map((m) => ({ id: m.id, tableauId: m.tableauId, seriesId: m.seriesId, title: m.title })),
      seriesTableau: (d.village.lifeStories.series ?? [])[0]?.tableauId,
    };
  });
  check(`${W}×${H} 피날레 저녁 — 실제 광장 무대(plazaStage) 열림 · 참여 3곳`, opened.phase === 'evening' && !!opened.stage && opened.stage.hostKind === 'concert' && opened.stage.day === 4 && opened.stage.jobs.join(',') === 'stargazer,composer,baker', JSON.stringify(opened.stage));
  check(`${W}×${H} 피날레 저녁 — 한 컷 저장(participants 3) · 추억 카드(tableauId·seriesId) · 연작 tableauId`, opened.tableaux.length === 1 && opened.tableaux[0].templateId === 'tableau-luna-concert' && opened.tableaux[0].participants === 3 && opened.memory.length === 1 && opened.memory[0].tableauId === opened.tableaux[0].id && !!opened.memory[0].seriesId && opened.seriesTableau === opened.tableaux[0].id, JSON.stringify({ tableaux: opened.tableaux, memory: opened.memory }));

  await goVillage(page);
  await dismissStoryScene(page);
  await closeHint(page);
  await frameStage(page, Z);
  await sleep(700);
  const sStage = await snap(page);
  await shot(page, '02-plaza-stage-concert.png', true);
  const ps = sStage?.plazaStage;
  check(`${W}×${H} 광장 무대 연출 — active · hostKind concert · 참여 작품 3 · 모인 크루 ≥3 · 빈 슬롯 0`, !!ps && ps.active === true && ps.hostKind === 'concert' && ps.workCount === 3 && ps.crowdCount >= 3 && ps.emptySlots === 0 && ps.participantJobIds.join(',') === 'stargazer,composer,baker', JSON.stringify({ active: ps?.active, hostKind: ps?.hostKind, workCount: ps?.workCount, crowdCount: ps?.crowdCount, emptySlots: ps?.emptySlots, jobs: ps?.participantJobIds }));
  check(`${W}×${H} 광장 무대 — 작품·크루가 화면 안에 그려짐`, (ps?.works ?? []).every((w) => w.client && w.client.r > 0 && w.client.l < W && w.client.b > 0 && w.client.t < H) && (ps?.crowd ?? []).every((c) => c.client && c.client.r > 0 && c.client.l < W && c.client.b > 0 && c.client.t < H), JSON.stringify({ works: ps?.works?.map((w) => w.client), crowd: ps?.crowd?.map((c) => c.client) }));
  check(`${W}×${H} 저녁 조명 유지 — phase evening · 불빛 켜짐`, sStage?.lighting?.phase === 'evening' && sStage.lighting.glowCount > 0, JSON.stringify(sStage?.lighting));
  const eveningTraces = (sStage?.traces ?? []).filter((t) => t.visible).map((t) => t.kind);
  check(`${W}×${H} 회귀 10직업 흔적 — 저녁에 별지기 별자리(별빛 천문대)가 하늘에 보인다`, eveningTraces.includes('stargazer') && sStage?.tracesSky?.visible === true, `${eveningTraces.join(',')} sky=${sStage?.tracesSky?.visible}`);
  const banner = await rectOf(page, '[data-testid=plaza-stage-banner]');
  check(`${W}×${H} 광장 배너 「…」가 광장에서 열렸어요! 한 컷 보기 — 화면 안`, !!banner && inViewport(banner, W, H) && (await page.evaluate(() => document.querySelector('[data-testid=plaza-stage-banner]')?.textContent ?? '')).includes('한 컷 보기'), JSON.stringify(banner));
  const playerBarStage = await rectOf(page, '[data-testid=village-player-bar]');
  const totalBtnStage = await rectOf(page, '[data-testid=zoom-reset]');
  check(`${W}×${H} 광장 배너 — 주인공 칩·지도 버튼과 겹침 0`, !overlaps(banner, playerBarStage) && !overlaps(banner, totalBtnStage), `banner=${JSON.stringify(banner)} player=${JSON.stringify(playerBarStage)} map=${JSON.stringify(totalBtnStage)}`);
  // v3.0 후속: 별빛 음악회 광장 — 배너·가랜드·랜턴·풍선이 2D 도형이 아니라 3D 클레이 PNG Sprite 로 그려진다
  const concertClay = (ps?.props ?? []).filter((p) => STAGE_CLAY_KINDS.includes(p.kind));
  const concertClayKinds = Array.from(new Set(concertClay.filter((p) => p.source === 'clay').map((p) => p.kind))).sort();
  const concert2d = concertClay.filter((p) => p.source !== 'clay').map((p) => p.kind);
  check(`${W}×${H} 별빛 음악회 광장 — 배너·가랜드·랜턴·풍선 모두 3D 클레이 Sprite(폴백 0)`, ['banner', 'pennant', 'lantern', 'balloon'].every((k) => concertClayKinds.includes(k)) && concertClayKinds.join(',') === 'balloon,banner,lantern,pennant' && concert2d.length === 0, JSON.stringify({ clayKinds: concertClayKinds, clayCount: concertClay.filter((p) => p.source === 'clay').length, fallback: concert2d }));
  check(`${W}×${H} 별빛 음악회 광장 — 풍선 묶음 2개·랜턴 2개·배너 1개·가랜드 1개`, ['balloon', 'lantern', 'banner', 'pennant'].every((k) => (concertClay.filter((p) => p.kind === k).length === ({ balloon: 2, lantern: 2, banner: 1, pennant: 1 })[k])), JSON.stringify(concertClay.map((p) => p.kind)));
  check(`${W}×${H} 별빛 음악회 광장 — 클레이 소품 6개 모두 화면 안에 그려짐(잘림 0)`, concertClay.every((p) => p.client && p.client.l >= -2 && p.client.t >= -2 && p.client.r <= W + 2 && p.client.b <= H + 2), JSON.stringify(concertClay.map((p) => ({ k: p.kind, client: p.client, z: p.z }))));

  // 5) 여러 가게 참여 한 컷 (R1 — 별지기·작곡가·빵집 3곳)
  setStage('tableau-multi');
  await page.locator('[data-testid=plaza-stage-banner]').click();
  await page.waitForSelector('[data-testid=tableau-modal]', { timeout: 8000 });
  await sleep(700);
  const mMulti = await readTableauModal(page);
  await shot(page, '04-tableau-multi.png');
  check(`${W}×${H} 여러 가게 한 컷 — R1 템플릿 · 참여 3곳 · 자막 3칩`, mMulti?.template === 'tableau-luna-concert' && mMulti.participants === 3 && mMulti.chipCount === 3 && mMulti.chips.some((c) => c.includes('별 모양 쿠키')) && mMulti.chipJobs.includes('baker'), JSON.stringify({ template: mMulti?.template, participants: mMulti?.participants, chips: mMulti?.chips }));
  modalChecks(`${W}×${H} 여러 가게 한 컷`, W, H, mMulti, 1, 1);
  await page.locator('[data-testid=tableau-close]').click();
  await sleep(400);

  // 6) 수첩 ‘이야기’ — 연작 진행 카드 · 한 컷 다시 보기
  setStage('notebook');
  await page.evaluate(() => window.__MY_TOWN__.getState().openModal('notebook'));
  await page.waitForSelector('[data-testid=notebook-modal]', { timeout: 8000 });
  await page.locator('[data-testid=notebook-tab-story]').click();
  await sleep(600);
  const nb = await page.evaluate(() => {
    const card = document.querySelector('[data-testid=story-series-card]');
    const eps = Array.from(document.querySelectorAll('[data-testid=story-series-episodes] li'));
    const btn = document.querySelector('[data-testid=story-series-tableau]');
    const joined = document.querySelector('[data-testid=story-series-joined]');
    const actions = document.querySelector('[data-testid=story-series-actions]');
    const b = card?.getBoundingClientRect();
    const r = (el) => {
      if (!el) return null;
      const q = el.getBoundingClientRect();
      return { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), w: Math.round(q.width), h: Math.round(q.height) };
    };
    const br = r(btn);
    const jr = r(joined);
    const ar = r(actions);
    const ep0 = eps[0] ? r(eps[0]) : null;
    const epsR = eps.length ? r(eps[0].parentElement) : null;
    const gap = br && jr ? { x: br.l - jr.r, y: br.t - jr.b } : null;
    return {
      exists: !!card,
      title: card?.querySelector('.story-series-head b')?.textContent?.trim() ?? '',
      status: card?.getAttribute('data-status') ?? '',
      tableau: card?.getAttribute('data-tableau') ?? '',
      epCount: eps.length,
      epNow: card?.getAttribute('data-episode') ?? '',
      btn: !!btn,
      box: b ? { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) } : null,
      joined: jr,
      btnBox: br,
      actionsBox: ar,
      epsBox: epsR,
      ep0,
      gap,
      btnText: btn?.textContent?.trim() ?? '',
      btnClipped: btn ? btn.scrollWidth > btn.clientWidth + 1 || btn.scrollHeight > btn.clientHeight + 1 : true,
      joinedClipped: joined ? joined.scrollWidth > joined.clientWidth + 1 : true,
    };
  });
  await shot(page, '06-notebook-series.png');
  check(`${W}×${H} 수첩 이야기 탭 — 연작 카드(루나의 작은 별빛 음악회 · 4/4일차) · 편 목록 · 한 컷 다시 보기 버튼`, nb.exists && nb.title === '루나의 작은 별빛 음악회' && nb.epCount === 4 && nb.epNow === '4' && nb.btn === true, JSON.stringify(nb));
  // v3.0-fix2 ① — ‘내가 보탠 가게’ 문구와 [그날의 한 컷 다시 보기] 버튼 사이 여백
  const nbGapH = nb.gap ? nb.gap.x : -1;
  const nbGapV = nb.gap ? nb.gap.y : -1;
  const nbRowGap = Math.max(nbGapH, nbGapV); // 나란히 있으면 가로 간격, 줄이 바뀌면 세로 간격
  const nbOverlap = overlaps(nb.joined, nb.btnBox);
  check(`${W}×${H} 수첩 연작 카드 — 문구·버튼 겹침 0 · 사이 간격 ≥ 10px`, !!nb.joined && !!nb.btnBox && !!nb.actionsBox && !nbOverlap && nbRowGap >= 10, `joined=${JSON.stringify(nb.joined)} btn=${JSON.stringify(nb.btnBox)} gap=${JSON.stringify(nb.gap)}`);
  check(`${W}×${H} 수첩 연작 카드 — 버튼 높이·패딩 균형(높이 28~36px) · 글자 잘림 0`, !!nb.btnBox && nb.btnBox.h >= 28 && nb.btnBox.h <= 36 && nb.btnClipped === false && nb.joinedClipped === false, `btnH=${nb.btnBox?.h} btnClipped=${nb.btnClipped} joinedClipped=${nb.joinedClipped}`);
  check(`${W}×${H} 수첩 연작 카드 — 액션 줄이 편 목록·카드 밖으로 넘치지 않음`, !!nb.actionsBox && !!nb.epsBox && !!nb.box && nb.actionsBox.b <= nb.epsBox.t + 1 && nb.actionsBox.r <= nb.box.r && nb.actionsBox.l >= nb.box.l && !overlaps(nb.actionsBox, nb.epsBox), `actions=${JSON.stringify(nb.actionsBox)} eps=${JSON.stringify(nb.epsBox)}`);
  await page.locator('[data-testid=story-series-tableau]').click();
  await page.waitForSelector('[data-testid=tableau-modal]', { timeout: 8000 });
  await sleep(500);
  const nbTabOpen = await page.evaluate(() => !!document.querySelector('[data-testid=tableau-modal] [data-testid=tableau-canvas]'));
  check(`${W}×${H} 수첩 한 컷 다시 보기 — 같은 한 컷 모달이 열린다`, nbTabOpen === true);
  await page.locator('[data-testid=tableau-close]').click();
  await sleep(300);
  await page.evaluate(() => window.__MY_TOWN__.getState().closeModal());
  await sleep(300);

  // 7) 앨범 추억첩 — 한 컷 카드 재열람
  setStage('memory-book');
  await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
  await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
  await page.locator('[data-testid=album-tab-memory]').click();
  await sleep(700);
  const memInfo = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid=memory-tableau-open]');
    const card = document.querySelector('[data-testid=memory-card]');
    return {
      btn: !!btn,
      tableauId: btn?.getAttribute('data-tableau-id') ?? '',
      kind: card?.getAttribute('data-kind') ?? '',
      title: card?.querySelector('[data-testid=memory-card-title]')?.textContent?.trim() ?? '',
      count: document.querySelector('[data-testid=memory-book]')?.getAttribute('data-count') ?? '',
    };
  });
  await shot(page, '07-memory-tableau.png');
  check(`${W}×${H} 추억첩 — 광장 잔치 카드(kind event · 루나의 작은 별빛 음악회)에 한 컷 다시 보기 버튼`, memInfo.btn && memInfo.kind === 'event' && memInfo.title === '루나의 작은 별빛 음악회' && memInfo.tableauId.startsWith('tab-'), JSON.stringify(memInfo));
  await page.locator('[data-testid=memory-tableau-open]').click();
  await page.waitForSelector('[data-testid=tableau-modal]', { timeout: 8000 });
  await sleep(500);
  const memModal = await readTableauModal(page);
  check(`${W}×${H} 추억첩 한 컷 재열람 — 같은 R1 한 컷(참여 3곳)`, memModal?.template === 'tableau-luna-concert' && memModal.participants === 3 && memModal.chipCount === 3);
  await page.locator('[data-testid=tableau-close]').click();
  await sleep(300);
  await goVillage(page);

  // 8) 새로고침 뒤에도 추억첩에서 한 컷이 다시 열린다
  setStage('reload');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(800);
  const cont = await page.evaluate(() => window.__MY_TOWN__.getState().continueGame(1));
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1300);
  await dismissStoryScene(page);
  await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
  await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
  await page.locator('[data-testid=album-tab-memory]').click();
  await sleep(600);
  const afterReload = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid=memory-tableau-open]');
    return { cont: true, btn: !!btn, tableauId: btn?.getAttribute('data-tableau-id') ?? '' };
  });
  check(`${W}×${H} 새로고침 후 이어하기 — 저장된 한 컷·추억 카드가 그대로`, cont === true && afterReload.btn === true, JSON.stringify(afterReload));
  await page.locator('[data-testid=memory-tableau-open]').click();
  await page.waitForSelector('[data-testid=tableau-modal]', { timeout: 8000 });
  await sleep(600);
  const mReload = await readTableauModal(page);
  await shot(page, '08-tableau-after-reload.png');
  check(`${W}×${H} 새로고침 후 재열람 — R1 한 컷(참여 3곳) 그대로`, mReload?.template === 'tableau-luna-concert' && mReload.participants === 3 && mReload.chipCount === 3);
  modalChecks(`${W}×${H} 새로고침 후 한 컷`, W, H, mReload, 1, 1);
  await page.locator('[data-testid=tableau-close]').click();
  await sleep(300);
  await goVillage(page);

  // 9) 다음 날 아침 — 광장 연출 해제 · 한 컷/추억 카드는 남는다
  setStage('next-day');
  await page.evaluate(() => window.__MY_TOWN__.getState().nextDay());
  await sleep(1000);
  await dismissStoryScene(page);
  const afterNext = await page.evaluate(() => {
    const d = window.__MY_TOWN__.getState().data;
    return { day: d.village.day, stage: d.village.plazaStage ?? null, tableaux: (d.village.tableaux ?? []).length, memoryWithTableau: (d.village.memoryBook ?? []).filter((m) => m.tableauId).length, seriesStatus: (d.village.lifeStories.series ?? [])[0]?.status ?? '' };
  });
  check(`${W}×${H} 다음 날 아침 — 광장 연출 해제 · 한 컷 1장·추억 카드 보존 · 연작 done`, afterNext.day === 5 && afterNext.stage == null && afterNext.tableaux === 1 && afterNext.memoryWithTableau === 1 && afterNext.seriesStatus === 'done', JSON.stringify(afterNext));
  await goVillage(page);
  await closeHint(page);
  await frameStage(page, Z);
  await sleep(600);
  const sNext = await snap(page);
  await shot(page, '09-village-next-day.png');
  check(`${W}×${H} 다음 날 아침 마을 — 광장 무대 사라짐(plazaStage.active false) · 아침 조명`, sNext?.plazaStage?.active === false && sNext?.lighting?.phase === 'morning', JSON.stringify({ stage: sNext?.plazaStage?.active, phase: sNext?.lighting?.phase }));
  const bannerGone = await rectOf(page, '[data-testid=plaza-stage-banner]');
  check(`${W}×${H} 다음 날 아침 — 광장 배너도 사라짐`, bannerGone === null, JSON.stringify(bannerGone));

  // 10) 두 번째 마을(slot 2) — 빵집 1곳만: R2 토토의 생일 파티 → 1가게 참여 한 컷
  //    (같은 페이지에서 화면만 되돌리면 소프트웨어 GPU 의 WebGL 컨텍스트 교체 중 셰이더 오류가 날 수 있어
  //     문서를 새로 열어 깨끗한 컨텍스트에서 시작한다 — IndexedDB 의 슬롯 1 기록은 그대로 남는다)
  setStage('r2-birthday');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  await createVillage(page, 2);
  const built2 = await buildShops(page, [['p1', 'baker', '달콤 베이커리']]);
  check(`${W}×${H} 두 번째 마을 — 빵집 1곳 개업 → R2 「토토의 생일 파티」 자동 시작`, built2.ok && built2.buildings === 1 && built2.series?.templateId === 'series-toto-birthday' && built2.series.finaleDay === 4, JSON.stringify(built2.series));
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) {
      window.__MY_TOWN__.getState().nextDay();
      await new Promise((r) => setTimeout(r, 550));
    }
  });
  await sleep(900);
  await dismissStoryScene(page);
  const r2Open = await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    st.startHomeNight();
    st.cancelHomeNight();
    await st._saveNow(null);
    const d = window.__MY_TOWN__.getState().data;
    return {
      day: d.village.day,
      stage: d.village.plazaStage ? { hostKind: d.village.plazaStage.hostKind, jobs: d.village.plazaStage.participantJobIds, tableauId: d.village.plazaStage.tableauId } : null,
      tab: (d.village.tableaux ?? [])[0] ? { templateId: d.village.tableaux[0].templateId, participants: d.village.tableaux[0].participants.length, jobs: d.village.tableaux[0].participants.map((p) => p.jobId) } : null,
    };
  });
  check(`${W}×${H} R2 피날레 저녁 — 광장 생일 파티 무대 · 참여 빵집 1곳`, r2Open.day === 4 && r2Open.stage?.hostKind === 'birthday' && r2Open.stage.jobs.join(',') === 'baker' && r2Open.tab?.templateId === 'tableau-toto-birthday' && r2Open.tab.participants === 1, JSON.stringify(r2Open));
  await goVillage(page);
  await dismissStoryScene(page);
  await closeHint(page);
  await frameStage(page, Z);
  await sleep(700);
  const sBday = await snap(page);
  await shot(page, '03-plaza-stage-birthday.png', true);
  const ps2 = sBday?.plazaStage;
  check(`${W}×${H} 광장 생일 파티 무대 — active · hostKind birthday · 작품 1곳 · 빈 슬롯 0 · 모인 크루(빵집+토토)`, !!ps2 && ps2.active === true && ps2.hostKind === 'birthday' && ps2.workCount === 1 && ps2.emptySlots === 0 && ps2.crowdCount >= 2 && ps2.crowd.some((c) => c.name === '토토'), JSON.stringify({ active: ps2?.active, hostKind: ps2?.hostKind, workCount: ps2?.workCount, crowd: ps2?.crowd?.map((c) => c.name), emptySlots: ps2?.emptySlots, scale: sBday?.view?.scale, fit: sBday?.view?.fitScale, focus: sBday?.view?.focusScale, crowdBox: ps2?.crowd?.map((c) => c.client) }));
  const banner2 = await rectOf(page, '[data-testid=plaza-stage-banner]');
  check(`${W}×${H} 생일 파티 광장 배너 화면 안`, !!banner2 && inViewport(banner2, W, H), JSON.stringify(banner2));
  const playerBar2 = await rectOf(page, '[data-testid=village-player-bar]');
  const totalBtn2 = await rectOf(page, '[data-testid=zoom-reset]');
  check(`${W}×${H} 생일 파티 광장 배너 — 주인공 칩·지도 버튼과 겹침 0`, !overlaps(banner2, playerBar2) && !overlaps(banner2, totalBtn2), `banner=${JSON.stringify(banner2)} player=${JSON.stringify(playerBar2)} map=${JSON.stringify(totalBtn2)}`);
  // v3.0 후속(clay cake): 생일 파티 광장 — 풍선·가랜드·파티 테이블·선물 상자 + 케이크(촛불 2개)가 3D 클레이 PNG Sprite
  const bdayClay = (ps2?.props ?? []).filter((p) => STAGE_CLAY_KINDS.includes(p.kind));
  const bdayClayKinds = Array.from(new Set(bdayClay.filter((p) => p.source === 'clay').map((p) => p.kind))).sort();
  const bday2d = bdayClay.filter((p) => p.source !== 'clay').map((p) => p.kind);
  check(`${W}×${H} 생일 파티 광장 — 풍선·가랜드·파티 테이블·선물 상자·케이크 모두 3D 클레이 Sprite(폴백 0)`, ['balloon', 'pennant', 'cakeTable', 'giftBox', 'birthdayCake'].every((k) => bdayClayKinds.includes(k)) && bdayClayKinds.join(',') === 'balloon,birthdayCake,cakeTable,giftBox,pennant' && bday2d.length === 0, JSON.stringify({ clayKinds: bdayClayKinds, clayCount: bdayClay.filter((p) => p.source === 'clay').length, fallback: bday2d }));
  check(`${W}×${H} 생일 파티 광장 — 풍선 2·선물 상자 2·파티 테이블 1·가랜드 1·케이크 1`, ['balloon', 'giftBox', 'cakeTable', 'pennant', 'birthdayCake'].every((k) => (bdayClay.filter((p) => p.kind === k).length === ({ balloon: 2, giftBox: 2, cakeTable: 1, pennant: 1, birthdayCake: 1 })[k])), JSON.stringify(bdayClay.map((p) => p.kind)));
  check(`${W}×${H} 생일 파티 광장 — 2D 초(candle) 소품 0개(예전 2D 초 2개 제거)`, (ps2?.props ?? []).filter((p) => p.kind === 'candle').length === 0, JSON.stringify((ps2?.props ?? []).map((p) => p.kind)));
  check(`${W}×${H} 생일 파티 광장 — 클레이 소품 7개 모두 화면 안에 그려짐(잘림 0)`, bdayClay.every((p) => p.client && p.client.l >= -2 && p.client.t >= -2 && p.client.r <= W + 2 && p.client.b <= H + 2), JSON.stringify(bdayClay.map((p) => ({ k: p.kind, client: p.client, z: p.z }))));
  const tableProp = bdayClay.find((p) => p.kind === 'cakeTable');
  const cakeProp = bdayClay.find((p) => p.kind === 'birthdayCake');
  const crowdZ = (ps2?.crowd ?? []).length;
  check(`${W}×${H} 생일 파티 광장 — 파티 테이블이 크루·선물보다 앞(발밑 깊이 정렬)에 그려진다`, !!tableProp && typeof tableProp.z === 'number' && tableProp.z > (bdayClay.find((p) => p.kind === 'giftBox')?.z ?? 0) && crowdZ >= 2, JSON.stringify({ tableZ: tableProp?.z, giftZ: bdayClay.filter((p) => p.kind === 'giftBox').map((p) => p.z) }));
  check(`${W}×${H} 생일 파티 광장 — 케이크가 파티 테이블 발밑 z 보다 위(식탁보 위)에 그려지고 크기·비율이 자연스럽다`, !!cakeProp && typeof cakeProp.z === 'number' && !!tableProp && cakeProp.z > tableProp.z && cakeProp.w >= 90 && cakeProp.w <= 120 && cakeProp.client && cakeProp.client.l >= -2 && cakeProp.client.r <= W + 2, JSON.stringify({ cakeZ: cakeProp?.z, tableZ: tableProp?.z, w: cakeProp?.w, h: cakeProp?.h, anchorY: cakeProp?.anchorY, client: cakeProp?.client }));
  await page.locator('[data-testid=plaza-stage-banner]').click();
  await page.waitForSelector('[data-testid=tableau-modal]', { timeout: 8000 });
  await sleep(700);
  const mSingle = await readTableauModal(page);
  await shot(page, '05-tableau-single.png');
  check(`${W}×${H} 1가게 참여 한 컷 — R2 템플릿 · 참여 1곳 · 자막 1칩(빵집의 생일 케이크)`, mSingle?.template === 'tableau-toto-birthday' && mSingle.participants === 1 && mSingle.chipCount === 1 && mSingle.chipJobs.join(',') === 'baker' && mSingle.chips[0].includes('빵집의 생일 케이크'), JSON.stringify({ template: mSingle?.template, participants: mSingle?.participants, chips: mSingle?.chips }));
  modalChecks(`${W}×${H} 1가게 참여 한 컷`, W, H, mSingle, 1, 1);
  await page.locator('[data-testid=tableau-close]').click();
  await sleep(300);

  // 10b) v3.0 후속: 광장 무대 3D 클레이 소품 6종 PNG — 모두 HTTP 200 · 실제 로드 완료(Sprite 로 그려짐)
  const stageStatuses = STAGE_ASSET_IDS.map((id) => ({ id, statuses: stageAssetResponses[`${id}.png`] ?? [] }));
  check(`${W}×${H} 광장 무대 3D 클레이 PNG 6종 — 모두 HTTP 200 응답`, stageStatuses.every((s) => s.statuses.length > 0 && s.statuses.some((c) => c === 200) && s.statuses.every((c) => c === 200 || c === 304)), JSON.stringify(stageStatuses));
  const stageLoaded = await page.evaluate(async (ids) => {
    const out = {};
    for (const id of ids) {
      try {
        const r = await fetch(`/assets/stage/${id}.png`, { cache: 'force-cache' });
        const blob = await r.blob();
        const bmp = await createImageBitmap(blob);
        out[id] = { status: r.status, w: bmp.width, h: bmp.height };
        bmp.close?.();
      } catch (e) {
        out[id] = { status: -1, err: String(e).slice(0, 80) };
      }
    }
    return out;
  }, STAGE_ASSET_IDS);
  check(`${W}×${H} 광장 무대 3D 클레이 PNG 6종 — 디코드 완료(가로·세로 > 0)`, STAGE_ASSET_IDS.every((id) => stageLoaded[id]?.status === 200 && stageLoaded[id]?.w > 0 && stageLoaded[id]?.h > 0), JSON.stringify(stageLoaded));

  // 11) 가로 넘침 없음 + 콘솔·페이지 오류 0
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${W}×${H} 가로 넘침 없음`, !overflow);
  const errs = Object.entries(errorsByStage).filter(([, v]) => v.length > 0);
  check(`${W}×${H} 콘솔·페이지 오류 0`, errs.length === 0, JSON.stringify(errs).slice(0, 500));

  // 핵심 스크린샷을 OUT_ROOT 바로 아래에 해상도 이름으로도 남긴다
  for (const key of ['02-plaza-stage-concert', '03-plaza-stage-birthday', '06-notebook-series', '04-tableau-multi', '05-tableau-single']) {
    const from = path.join(OUT, `${key}.png`);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(OUT_ROOT, `${key}-${W}x${H}.png`));
  }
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
    console.log(`  ✗ FAIL ${W}×${H} 흐름 예외: ${String(e && e.stack ? e.stack : e).slice(0, 700)}`);
  }
}
fs.writeFileSync(path.join(OUT_ROOT, 'report.json'), JSON.stringify({ head: HEAD, suite: 'v3.0-clay-cake', passed: totalPass, failed: totalFail, resolutions: RESLIST.map(([w, h]) => `${w}x${h}`) }, null, 2));
await browser.close();
server.kill();
console.log(`\n═══ v3.0-clay-cake 실화면 검증: 통과 ${totalPass} · 실패 ${totalFail} ═══`);
process.exit(totalFail > 0 ? 1 : 0);
