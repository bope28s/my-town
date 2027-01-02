/**
 * 작은 마을 v2.2-fix3 — 미세 보정 3곳 검증 + 스크린샷 (Playwright)
 *
 * 산출물: screenshots/v2-2-fix3/
 *   01-title-1280x800.png
 *   04-story-offer-844x390.png · 04-story-offer-667x320.png · 04-story-offer-1280x800.png
 *   05-story-afterglow-844x390.png
 *   08-daily-talk-844x390.png
 *   report-fix3.json
 *
 * 실행(빌드 후): TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib \
 *   node scripts/v2-2-fix3_verify.mjs
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'v2-2-fix3');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4523);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  await page.locator('[data-testid=village-name-input]').fill('꿈결 마을');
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
const goVillage = async (page) => {
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(1100);
};
const snap = (page) => page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.() ?? null);

async function setupBakerInterior(page) {
  await page.evaluate(async () => {
    window.__MY_TOWN__.getState().openBuildShop('p1');
    await new Promise((r) => setTimeout(r, 80));
    await window.__MY_TOWN__.getState().buildShopWithPreset('baker', '달콤 베이커리');
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await new Promise((r) => setTimeout(r, 120));
    await window.__MY_TOWN__.getState()._saveNow(null);
  });
  await sleep(1400);
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await sleep(1800);
}

async function runRes(W, H, opts) {
  console.log(`\n══════ ${W}×${H} ══════`);
  const { ctx, page, setStage } = await openCtx(W, H);
  const t0 = Date.now();

  // 1) 타이틀 — 버전 v2.2 · <커밋 해시>
  setStage('title');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  if (opts.titleShot) await shot(page, `01-title-${W}x${H}.png`);
  const build = await page.evaluate(() => document.querySelector('[data-testid=title-build]')?.textContent?.trim() ?? '');
  check(`${W}×${H} 타이틀 버전 표기`, /^v2\.2 · [0-9a-f]{7}$/.test(build) && build.endsWith(HEAD), `${build} (HEAD ${HEAD})`);

  // 2) 첫 가게 → 첫 방문 → 이야기 동기 카드(offer) — 실내 [만들기]/[주문 받기] 패널과 겹치지 않는다
  setStage('offer');
  await createVillage(page);
  await setupBakerInterior(page);
  const offerRect = await rectOf(page, '[data-testid=story-talk-card][data-phase=offer]');
  const panelRect = await rectOf(page, '[data-testid=interior-play-panel]');
  const makeRect = await rectOf(page, '[data-testid=make-free-btn]');
  const orderRect = await rectOf(page, '[data-testid=bake-start-btn]');
  const shopRect = await rectOf(page, '[data-testid=shop-name-label]');
  const stageCls = await page.evaluate(() => document.querySelector('.interior-stage')?.className ?? '');
  check(`${W}×${H} 이야기 카드 표시·화면 안`, !!offerRect && inViewport(offerRect, W, H), JSON.stringify(offerRect));
  check(`${W}×${H} 카드 ↔ [만들기] 버튼 겹침 없음`, !overlaps(offerRect, makeRect), `card=${JSON.stringify(offerRect)} make=${JSON.stringify(makeRect)}`);
  check(`${W}×${H} 카드 ↔ [주문 받기] 버튼 겹침 없음`, !overlaps(offerRect, orderRect), `order=${JSON.stringify(orderRect)}`);
  check(`${W}×${H} 카드 ↔ 가게 제목 패널 겹침 없음`, !overlaps(offerRect, panelRect) && !overlaps(offerRect, shopRect), `panel=${JSON.stringify(panelRect)}`);
  check(`${W}×${H} [만들기]·[주문 받기] 버튼 화면 안(가려짐 없음)`, inViewport(makeRect, W, H) && inViewport(orderRect, W, H), `${JSON.stringify(makeRect)} / ${JSON.stringify(orderRect)}`);
  const hitMake = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=make-free-btn]');
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !!top && (top === el || el.contains(top) || top.contains(el));
  });
  check(`${W}×${H} [만들기] 버튼이 실제로 눌리는 자리(위에 카드 없음)`, hitMake === true, `class=${stageCls}`);
  await shot(page, `04-story-offer-${W}x${H}.png`);
  await page.locator('[data-testid=story-talk-accept]').click();
  await sleep(700);

  if (!opts.full) {
    await ctx.close();
    return;
  }

  // 3) 작품 완성 → 여운 카드(05) — 화자 접두사 중복 없음 · 괄호-조사 붙임
  setStage('afterglow');
  await page.evaluate(async () => {
    const s = window.__MY_TOWN__.getState();
    await s.openBaker('free', null, 'baker');
  });
  await page.waitForFunction(() => window.__MY_TOWN__.getState().screen === 'baker', { timeout: 15000 });
  await sleep(900);
  await page.evaluate(async (payload) => {
    await window.__MY_TOWN__.getState().saveFreeCreation('첫 딸기 케이크', payload);
    await window.__MY_TOWN__.getState()._saveNow(null);
  }, BAKER_OK);
  await sleep(600);
  await goVillage(page);
  await sleep(700);
  const afterRect = await rectOf(page, '[data-testid=story-scene][data-kind=afterglow]');
  const after = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=story-scene][data-kind=afterglow]');
    if (!root) return null;
    const q = (s) => root.querySelector(s)?.textContent ?? '';
    return {
      react: q('[data-testid=story-scene-react]'),
      world: q('[data-testid=story-scene-world]'),
      memory: q('[data-testid=story-scene-memory]'),
      closes: root.querySelectorAll('.ko-br-close').length,
      reactHtml: root.querySelector('[data-testid=story-scene-react]')?.innerHTML ?? '',
    };
  });
  check(`${W}×${H} 여운 카드 표시·화면 안`, !!afterRect && inViewport(afterRect, W, H), JSON.stringify(afterRect));
  // ‘콩이: 콩이가 …’ — 화자 접두사와 3인칭 서술이 겹치지 않는다
  const dup = after && /^([^:\s]+):\s*\1/.test(after.react.trim());
  check(`${W}×${H} 여운 반응 문장 —화자 접두사 중복 없음`, !!after && !dup && !after.react.includes(':'), after?.react.slice(0, 60));
  // ‘」 에’ 처럼 조사 앞이 벌어지지 않는다 — 닫는 괄호마다 좁힘 span
  const closeCount = (after?.world.match(/」/g) ?? []).length + (after?.memory.match(/」/g) ?? []).length;
  check(`${W}×${H} 여운 문장 닫는 괄호 좁힘 적용(‘」 에’ 아님)`, !!after && closeCount > 0 && after.closes >= closeCount, `closes=${after?.closes} need=${closeCount}`);
  check(`${W}×${H} 여운 문장에 ‘」 에/를/은’ 공백 없음`, !!after && !/」\s+[에를은이가의도과와만로서로]/.test(`${after.react} ${after.world} ${after.memory}`), `${after?.world.trim()}`);
  await shot(page, `05-story-afterglow-${W}x${H}.png`);
  // 디테일 컷(검수용)
  const cardBox = afterRect;
  if (cardBox) {
    await page.screenshot({
      path: path.join(ROOT, 'tmp-v22-fix3', `crop-afterglow-${W}x${H}.png`),
      clip: { x: cardBox.l, y: cardBox.t, width: cardBox.w, height: Math.min(cardBox.h, 260) },
    });
  }
  await page.locator('[data-testid=story-scene-ok]').click();
  await sleep(500);
  await dismissConfirm(page);

  // 4) 두 번째 활동 → 오후 · 10개 가게 마을 → 크루 클릭 → 일상 대화 카드(08)
  setStage('daily');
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
  const built = await page.evaluate(async (list) => {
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
  check(`${W}×${H} 10개 가게 마을 준비`, built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);
  await sleep(2000);
  await dismissConfirm(page);
  let talkRes = null;
  const Z = W <= 700 ? 1.5 : 0.85;
  for (let attempt = 0; attempt < 8 && !talkRes; attempt++) {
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
      await sleep(800);
      const card = await rectOf(page, '[data-testid=daily-talk-card]');
      if (card) talkRes = { card, cand: cur };
      else await dismissConfirm(page);
    }
  }
  check(`${W}×${H} 크루 클릭 → 일상 대화 카드 열림`, !!talkRes && inViewport(talkRes.card, W, H), JSON.stringify(talkRes?.card ?? null));
  if (talkRes) {
    const info = await page.evaluate(() => {
      const card = document.querySelector('[data-testid=daily-talk-card]');
      const lines = Array.from(card?.querySelectorAll('.daily-talk-line') ?? []).map((e) => e.textContent ?? '');
      const memory = card?.querySelector('[data-testid=daily-talk-memory]')?.textContent ?? '';
      return { name: card?.querySelector('[data-testid=daily-talk-name]')?.textContent ?? '', lines, memory };
    });
    const polite = /(?:요|습니다|니다|니까|세요|어요|아요|해요|예요|이에요|까요|지요|네요|군요|나요)(?=[\s.,!?…~]|$)/;
    const bare = info.lines.map((l) => l.replace(/“[^”]*”|「[^」]*」|‘[^’]*’/g, ' '));
    check(`${W}×${H} 일상 대화 줄 수 ≥ 2`, info.lines.length >= 2, info.lines.join(' / ').slice(0, 90));
    check(`${W}×${H} 일상 대화 한 카드 안 말투 통일(존댓말·해요체 없음)`, bare.every((l) => !polite.test(l)), info.lines.join(' / ').slice(0, 120));
    check(`${W}×${H} 일상 대화 첫 줄이 반말 인사(‘안녕하세요!’ 아님)`, !/안녕하세요/.test(info.lines[0] ?? ''), info.lines[0] ?? '');
    await shot(page, `08-daily-talk-${W}x${H}.png`);
    if (talkRes.card) {
      await page.screenshot({
        path: path.join(ROOT, 'tmp-v22-fix3', `crop-daily-${W}x${H}.png`),
        clip: { x: talkRes.card.l, y: talkRes.card.t, width: talkRes.card.w, height: talkRes.card.h },
      });
    }
    await page.locator('[data-testid=daily-talk-close]').click();
    await sleep(350);
  }

  const errs = Object.entries(errorsByStage).filter(([, v]) => v.length > 0);
  check(`${W}×${H} 콘솔·페이지 오류 0`, errs.length === 0, JSON.stringify(errs).slice(0, 300));
  const failed = results.filter((r) => !r.ok);
  console.log(`  (${W}×${H}) 통과 ${results.length - failed.length} · 실패 ${failed.length} · ${Math.round((Date.now() - t0) / 1000)}초`);
  await ctx.close();
}

await runRes(844, 390, { full: true });
await runRes(667, 320, { full: false });
await runRes(1280, 800, { full: false, titleShot: true });

const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(OUT, 'report-fix3.json'), JSON.stringify({ head: HEAD, passed: results.length - failed.length, failed: failed.length, results, errorsByStage }, null, 2));
await browser.close();
server.kill();
console.log(`\n═══ v2.2-fix3 검증: 통과 ${results.length - failed.length} · 실패 ${failed.length} ═══`);
process.exit(failed.length > 0 ? 1 : 0);
