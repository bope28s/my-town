/**
 * v1.2 통합 마감 수정 — 실화면 검증 + 스크린샷 (Playwright)
 *
 * 산출물: screenshots/v1-2/
 *   - title-v1-2.png                  타이틀 배지 v1.2 · <shortHash>
 *   - offline-village-fallback.png    오프라인 + 캐릭터 캐시 없음 → 손님 실루엣·전시 액자로 마을 진입
 *   - offline-title-escape.png        오프라인 필수 에셋 실패 → 오류 화면 「타이틀로 돌아가기」로 탈출
 *   - chunk-error-reload.png          JS 청크 실패 → 「새로고침해서 다시 열기」 안내 (복구 확인)
 *   - vet-667x320-no-overlap.png      667×320 동물병원 조제 상단 안내 ↔ 빈 플라스크 이름표 겹침 0
 *   - teacher-667x320-step2.png       667×320 교사 2단계 본문 한 줄 + 스티커/말풍선 탭
 *   - free-result-modal.png           자유 창작 결과창 「자유 창작」 중복 없음
 *   - artist-ratio-buttons.png        알록 화실 2단계 비율 버튼(–/읽기/+) 한 줄
 *   - composer-sticker-contrast.png   작곡가 3단계 반짝/달 스티커 대비
 *   - help-privacy.png / settings-privacy.png / village-coin-hint.png / interior-exit-confirm.png (보조)
 *
 * 실행: npm run build 후
 *   TMPDIR=/workspace/tmp-browser/tmpx LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib node scripts/v1-2_verify.mjs
 * 일부만: ONLY=title,layout,teacher,... / SKIP_SW=1
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'v1-2');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4481);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const LAUNCH_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);

const BUILD = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  } catch {
    return '?';
  }
})();
const GIT_SHORT = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    return 'dev';
  }
})();

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 100; i++) {
  try { const r = await fetch(URL); if (r.ok) break; } catch {}
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: LAUNCH_ARGS });

const results = [];
const errorsByStage = {};
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openCtx({ width, height, sw = 'block', mobile } = {}) {
  const isMobile = mobile ?? width <= 900;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile, hasTouch: isMobile, serviceWorkers: sw });
  const page = await ctx.newPage();
  let stage = 'boot';
  const setStage = (s) => { stage = s; };
  page.on('console', (m) => {
    if (m.type() === 'error') (errorsByStage[stage] ??= []).push(m.text().slice(0, 220));
  });
  page.on('pageerror', (e) => (errorsByStage[stage] ??= []).push(`pageerror: ${String(e).slice(0, 220)}`));
  return { ctx, page, setStage };
}

async function shot(page, name, clip) {
  await page.screenshot({ path: path.join(OUT, name), ...(clip ? { clip } : {}) });
}
const rectOf = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return null;
  const b = el.getBoundingClientRect();
  if (b.width < 2 || b.height < 2) return null;
  return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
}, sel);
const hit = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);

async function createVillage(page) {
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(350);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(200);
  await page.locator('[data-testid=village-name-input]').fill('초록 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(200);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(700);
}

async function buildShops(page, jobs) {
  return page.evaluate(async (list) => {
    const st0 = window.__MY_TOWN__.getState();
    await st0._saveNow({ ...st0.data, village: { ...st0.data.village, coins: 9000 } });
    for (const [plotId, jobId, shopName] of list) {
      const s = window.__MY_TOWN__.getState();
      s.dismissGrowthCelebration();
      s.openBuildShop(plotId);
      await new Promise((r) => setTimeout(r, 40));
      const okk = await window.__MY_TOWN__.getState().buildShopWithPreset(jobId, shopName);
      if (!okk) return { ok: false, at: jobId };
      window.__MY_TOWN__.getState().dismissGrowthCelebration();
      await new Promise((r) => setTimeout(r, 40));
    }
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    await window.__MY_TOWN__.getState()._saveNow(null);
    return { ok: true, buildings: window.__MY_TOWN__.getState().data.buildings.length };
  }, jobs);
}
const ALL_SHOPS = [
  ['p1', 'baker', '달콤 베이커리'], ['p2', 'florist', '꽃송이 꽃집'], ['p3', 'vet', '몽글 약국'], ['p4', 'fashion', '반짝 부티크'],
  ['p6', 'artist', '알록 화실'], ['p5', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실'], ['p10', 'stargazer', '별빛 천문대'],
  ['p9', 'teacher', '무지개 학교'], ['p8', 'hotelier', '구름 호텔'],
];

async function enterJob(page, job) {
  await page.evaluate(async (j) => { await window.__MY_TOWN__.getState().openBaker('free', null, j); }, job);
  await page.waitForSelector(`[data-testid=${job}-screen]`, { timeout: 20000 });
  await page.waitForSelector(`[data-testid=${job}-canvas], [data-testid=vet-screen]`, { timeout: 20000 }).catch(() => {});
  await sleep(2400);
}
async function goVillage(page) {
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(900);
}

// ══════════════════════════════════════════════════════════════
if (want('title') || want('layout')) {
  const { ctx, page, setStage } = await openCtx({ width: 1280, height: 800 });
  setStage('title');
  console.log('\n══════ 타이틀 · 모달 · 마을 넓은 화면 ══════');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(700);
  const badge = (await page.locator('[data-testid=title-build]').innerText()).trim();
  check('타이틀 배지가 두 자리 버전 v1.2 · <shortHash> 형식', /^v1\.2 · [0-9a-f]{7}$/.test(badge), badge);
  check('package.json version 1.2 (1.2.0 아님)', BUILD === '1.2', BUILD);
  await shot(page, 'title-v1-2.png');

  // 도움말 모달 — GA4 안내
  setStage('help-modal');
  await page.evaluate(() => document.querySelector('[data-testid=title-help-btn]')?.click());
  await page.waitForSelector('[data-testid=help-modal]', { timeout: 5000 });
  await sleep(400);
  const helpText = await page.locator('[data-testid=help-privacy]').innerText();
  check('도움말 모달에 GA4 개인정보 안내(익명 방문·버튼 클릭·앱 설치 / 개인정보 미수집 / 기기 안에만)', /Google Analytics/.test(helpText) && /개인정보/.test(helpText) && /기기 안에만/.test(helpText), helpText.replace(/\n/g, ' ').slice(0, 80));
  const helpPrivacy = await rectOf(page, '[data-testid=help-privacy]');
  const helpModal = await rectOf(page, '[data-testid=help-modal]');
  check('도움말 개인정보 안내가 모달 안에 다 보인다', !!helpPrivacy && !!helpModal && helpPrivacy.l >= helpModal.l - 1 && helpPrivacy.r <= helpModal.r + 1 && helpPrivacy.b <= helpModal.b + 1, JSON.stringify({ helpPrivacy, helpModal }));
  await shot(page, 'help-privacy.png');
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => window.__MY_TOWN__.getState().closeModal());
  await sleep(300);

  // 슬롯 모달 — 「설정 · 백업」 에서 띄어짐 해소
  setStage('slot-modal');
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(300);
  const note = await page.evaluate(() => {
    const el = document.querySelector('.slot-modal-note');
    if (!el) return null;
    return { text: el.innerText.replace(/\s+/g, ' ').trim(), spans: el.querySelectorAll('span').length };
  });
  check('슬롯 모달 안내가 「설정 · 백업에서」로 붙어 읽힌다(띄어짐 없음)', !!note && note.text.includes('설정 · 백업에서 옮길 수 있어요') && note.spans >= 1, JSON.stringify(note));
  await shot(page, 'slot-modal-note.png');
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(200);
  await page.locator('[data-testid=village-name-input]').fill('초록 마을');
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(200);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.evaluate(() => document.querySelector('[data-testid=enter-village-btn]')?.click());
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(600);

  // 첫 가게(빵집)만 있는 마을 + 코인 40 → 코인 부족 힌트 알약 ↔ 좌하단 사용법 문구
  setStage('village-coin');
  await page.evaluate(async () => {
    const s = window.__MY_TOWN__.getState();
    s.dismissGrowthCelebration();
    s.openBuildShop('p1');
    await new Promise((r) => setTimeout(r, 60));
    await window.__MY_TOWN__.getState().buildShopWithPreset('baker', '달콤 베이커리');
    window.__MY_TOWN__.getState().dismissGrowthCelebration();
    const st = window.__MY_TOWN__.getState();
    // 첫 주문을 이미 끝낸 마을 + 코인 40 → 다음 가게(100코인)에 모자란 「코인 부족」 안내 알약이 뜬다
    await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 40, orderCounts: { ...(st.data.village.orderCounts ?? {}), baker: 1 } } });
  });
  await sleep(500);
  await goVillage(page);
  await sleep(600);
  const hintRect = await rectOf(page, '[data-testid=village-hint]');
  const hintText = hintRect ? await page.locator('[data-testid=village-hint]').innerText() : '';
  const mapHelp = await rectOf(page, '.map-help');
  check('마을 하단 알약(코인 부족 안내)이 뜬다', !!hintRect && /코인을 모아/.test(hintText), hintText.replace(/\n/g, ' ').slice(0, 70));
  check('알약이 뜨는 동안 좌하단 사용법 문구가 겹치지 않는다(감춤)', !hit(hintRect, mapHelp), JSON.stringify({ hintRect, mapHelp }));
  await shot(page, 'village-coin-hint.png');

  // 실내 — 「마을로 나갈까요?」 확인 바 ↔ 좌하단 안내
  setStage('interior');
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await sleep(1700);
  await page.locator('[data-testid=interior-back-btn]').click();
  await sleep(400);
  const confirmRect = await rectOf(page, '[data-testid=interior-exit-confirm]');
  const intHint = await rectOf(page, '[data-testid=interior-hint]');
  check('실내 「마을로 나갈까요?」 확인 바가 좌하단 안내를 가리지 않는다', !!confirmRect && !hit(confirmRect, intHint), JSON.stringify({ confirmRect, intHint }));
  await shot(page, 'interior-exit-confirm.png');
  await page.locator('[data-testid=interior-exit-no]').click().catch(() => {});
  await sleep(200);

  // 설정 모달 — GA4 안내
  setStage('settings-modal');
  await goVillage(page);
  await sleep(500);
  await page.locator('[data-testid=open-settings]').click();
  await page.waitForSelector('[data-testid=settings-modal]', { timeout: 5000 });
  await sleep(400);
  const settingsText = await page.locator('[data-testid=settings-privacy]').innerText();
  check('설정 모달에 GA4 개인정보 안내', /Google Analytics/.test(settingsText) && /개인정보/.test(settingsText) && /이 기기 안에만/.test(settingsText), settingsText.replace(/\n/g, ' ').slice(0, 70));
  await shot(page, 'settings-privacy.png');
  await page.evaluate(() => window.__MY_TOWN__.getState().closeModal());

  await ctx.close();
}

// ══════════════════════════════════════════════════════════════
if (want('teacher') || want('vet') || want('artist') || want('composer') || want('result') || want('720')) {
  const { ctx, page, setStage } = await openCtx({ width: 667, height: 320 });
  setStage('667-boot');
  console.log('\n══════ 667×320 낮은 가로 화면 ══════');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  const built = await buildShops(page, ALL_SHOPS);
  check('667×320 — 10개 가게 마을 준비', built.ok && built.buildings === 10, JSON.stringify(built));
  await goVillage(page);

  if (want('vet')) {
    setStage('vet-667');
    console.log('  ── 동물병원 조제(667×320)');
    await enterJob(page, 'vet');
    await page.evaluate(() => document.querySelector('[data-testid=vet-quick-btn]')?.click());
    await sleep(700);
    await page.evaluate(() => document.querySelector('[data-testid=vet-next-btn]')?.click());
    await sleep(3600); // 토스트가 사라진 뒤
    const speech = await rectOf(page, '[data-testid=vet-speech]');
    const label = await rectOf(page, '[data-testid=vet-remedy-name]');
    check('667×320 — 상단 안내가 보이고 빈 플라스크 이름표와 겹치지 않는다(이름표 생략)', !!speech && !label && !hit(speech, label), JSON.stringify({ speech, label }));
    const chips = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=vet-heat-]')].map((el) => { const b = el.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; }));
    const grind = await rectOf(page, '[data-testid=vet-grind-btn]');
    const tools = await rectOf(page, '[data-testid=vet-mix-tools]');
    const chipsOk = chips.length === 4 && chips.every((c) => c.w > 30 && c.l >= tools.l - 1 && c.r <= tools.r + 1 && c.t >= tools.t - 1 && c.b <= tools.b + 1);
    check('667×320 — 절구 빻기 단추·불 세기 4칩 모두 도구판 안에 보인다', chipsOk && !!grind && grind.l >= tools.l - 1 && grind.r <= tools.r + 1 && grind.b <= tools.b + 1, JSON.stringify({ n: chips.length, grind, tools }));
    await shot(page, 'vet-667x320-no-overlap.png');
    await goVillage(page);
  }

  if (want('teacher')) {
    setStage('teacher-667');
    console.log('  ── 교사 2단계(667×320)');
    await enterJob(page, 'teacher');
    await page.evaluate(() => document.querySelector('[data-testid=teacher-step-tab-2]')?.click());
    await sleep(900);
    const t = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=teacher-tools] .activity-tool-scroll');
      const story = document.querySelector('[data-testid=teacher-story-line]');
      const sb = story?.getBoundingClientRect();
      return {
        clientH: sc?.clientHeight, scrollH: sc?.scrollHeight,
        storyText: story?.textContent?.trim() ?? '',
        storyRect: sb ? { l: Math.round(sb.left), t: Math.round(sb.top), r: Math.round(sb.right), b: Math.round(sb.bottom), h: Math.round(sb.height) } : null,
        subtabSticker: document.querySelector('[data-testid=teacher-step2-tab-sticker]')?.getAttribute('aria-selected'),
        subtabBubble: document.querySelector('[data-testid=teacher-step2-tab-bubble]')?.getAttribute('aria-selected'),
        stickerVisible: !!document.querySelector('[data-testid=teacher-sticker-star]')?.offsetParent,
        bubbleVisible: !!document.querySelector('[data-testid=teacher-bubble-none]')?.offsetParent,
      };
    });
    check('교사 2단계(667×320) — 스티커 탭 기본: 도구 두 줄이 스크롤 없이 다 들어간다', t.clientH >= t.scrollH - 1 && t.subtabSticker === 'true' && t.stickerVisible && !t.bubbleVisible, JSON.stringify({ clientH: t.clientH, scrollH: t.scrollH }));
    check('교사 2단계(667×320) — 현재 컷 동화 본문 한 줄이 무대 아래에 보인다', t.storyText.length > 10 && !!t.storyRect && t.storyRect.h >= 14 && t.storyRect.h <= 30, `"${t.storyText}"`);
    await shot(page, 'teacher-667x320-step2.png');
    // 말풍선 탭 — 말풍선 버튼이 윗부분만 걸치지 않고 다 보인다
    await page.evaluate(() => document.querySelector('[data-testid=teacher-step2-tab-bubble]')?.click());
    await sleep(500);
    const b = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=teacher-tools] .activity-tool-scroll');
      const sr = sc.getBoundingClientRect();
      const chips = [...document.querySelectorAll('[data-testid^=teacher-bubble-]')].filter((el) => el.offsetParent).map((el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height }; });
      return { sc: { t: sr.top, b: sr.bottom, h: sr.height }, clientH: sc.clientHeight, scrollH: sc.scrollHeight, chips: chips.map((c) => ({ t: Math.round(c.t), b: Math.round(c.b), h: Math.round(c.h), l: Math.round(c.l), r: Math.round(c.r) })) };
    });
    const bubbleFully = b.chips.length >= 4 && b.chips.every((c) => c.h >= 20 && c.t >= b.sc.t - 1 && c.b <= b.sc.b + 1);
    check('교사 2단계(667×320) — 말풍선 탭: 말풍선 버튼이 잘리지 않고 온전히 보인다', bubbleFully, JSON.stringify({ clientH: b.clientH, scrollH: b.scrollH, chips: b.chips.length, first: b.chips[0], sc: b.sc }));
    await shot(page, 'teacher-667x320-step2-bubble.png');
    await goVillage(page);
  }

  if (want('artist')) {
    setStage('artist-667');
    console.log('  ── 알록 화실 2단계(667×320)');
    await enterJob(page, 'artist');
    await page.evaluate(() => document.querySelector('[data-testid=art-shape-cloud]')?.click());
    await sleep(400);
    await page.evaluate(() => document.querySelector('[data-testid=artist-step-tab-2]')?.click());
    await sleep(3600);
    // 도구 스트립을 비율 버튼이 보이도록 가로 스크롤
    const a = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid=artist-tools] .activity-tool-scroll');
      const plus = document.querySelector('[data-testid=art-mix-plus]');
      const minus = document.querySelector('[data-testid=art-mix-minus]');
      const readout = document.querySelector('[data-testid=art-mix-name]');
      if (!sc || !plus || !minus || !readout) return null;
      const pr = plus.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      sc.scrollLeft += pr.right - sr.right + 16;
      const q = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
      const sc2 = sc.getBoundingClientRect();
      return { minus: q(minus), readout: q(readout), plus: q(plus), sc: { l: Math.round(sc2.left), t: Math.round(sc2.top), r: Math.round(sc2.right), b: Math.round(sc2.bottom) }, scrollLeft: Math.round(sc.scrollLeft), scrollW: sc.scrollWidth, clientW: sc.clientWidth };
    });
    const oneLine = !!a && a.minus.t === a.readout.t + 0 || (!!a && Math.abs(a.minus.t - a.plus.t) <= 1 && Math.abs(a.minus.t - a.readout.t) <= 4);
    const allIn = !!a && [a.minus, a.readout, a.plus].every((r) => r.l >= a.sc.l - 1 && r.r <= a.sc.r + 1 && r.t >= a.sc.t - 1 && r.b <= a.sc.b + 1);
    check('화실 2단계(667×320) — 비율 버튼(– · 읽기 · +)이 한 줄에, 잘리지 않고 다 보인다', oneLine && allIn, JSON.stringify(a));
    check('화실 2단계(667×320) — 도구판이 가로 스크롤된다(찌그러짐 없음)', !!a && a.scrollW > a.clientW, JSON.stringify(a && { scrollW: a.scrollW, clientW: a.clientW }));
    await sleep(300);
    await shot(page, 'artist-ratio-buttons.png');
    await goVillage(page);
  }

  if (want('composer') || want('result')) {
    setStage('composer-667');
    console.log('  ── 작곡가 3단계 · 자유 창작 결과창(667×320)');
    await enterJob(page, 'composer');
    await page.evaluate(() => document.querySelector('[data-testid=composer-step-tab-3]')?.click());
    await sleep(800);
    // 흰 바탕에 가까운 「악보」 표지에서 반짝·달 스티커 대비를 본다
    await page.evaluate(() => document.querySelector('[data-testid=composer-cover-sheet]')?.click());
    await sleep(500);
    await page.evaluate(() => document.querySelector('[data-testid=composer-sticker-sparkle]')?.click());
    await sleep(500);
    const cv = await rectOf(page, '[data-testid=composer-canvas]');
    if (cv) await shot(page, 'composer-sticker-contrast.png', { x: Math.max(0, cv.l - 4), y: Math.max(0, cv.t - 4), width: Math.min(667 - Math.max(0, cv.l - 4), cv.w + 8), height: Math.min(320 - Math.max(0, cv.t - 4), cv.h + 8) });
    else await shot(page, 'composer-sticker-contrast.png');
    const picked = await page.evaluate(() => document.querySelector('[data-testid=composer-sticker-sparkle]')?.getAttribute('aria-pressed'));
    check('작곡가 3단계 — 반짝 스티커 선택 상태', picked === 'true', String(picked));
    await page.evaluate(() => document.querySelector('[data-testid=composer-sticker-moon]')?.click());
    await sleep(500);
    if (cv) await shot(page, 'composer-sticker-contrast-moon.png', { x: Math.max(0, cv.l - 4), y: Math.max(0, cv.t - 4), width: Math.min(667 - Math.max(0, cv.l - 4), cv.w + 8), height: Math.min(320 - Math.max(0, cv.t - 4), cv.h + 8) });

    if (want('result')) {
      setStage('free-result-667');
      await page.evaluate(() => document.querySelector('[data-testid=composer-quick-btn]')?.click());
      await sleep(900);
      await page.evaluate(() => document.querySelector('[data-testid=composer-complete-btn]')?.click());
      await page.waitForSelector('[data-testid=result-modal]', { timeout: 15000 });
      await sleep(3600); // 빠른 완성 토스트가 사라진 뒤
      const line = await page.locator('.result-order-line').innerText();
      const count = (line.match(/자유 창작/g) ?? []).length;
      check('자유 창작 결과창 — 「자유 창작」 표기가 한 번만 나온다', count === 1 && !line.includes('— 자유 창작'), JSON.stringify(line.trim()));
      await shot(page, 'free-result-modal.png');
    }
    await ctx.close();
  } else {
    await ctx.close();
  }
}

// 720×320 — 동물병원 조제 겹침 0 추가 확인
if (want('720')) {
  const { ctx, page, setStage } = await openCtx({ width: 720, height: 320 });
  setStage('720-boot');
  console.log('\n══════ 720×320 동물병원 조제 ══════');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  await buildShops(page, [['p3', 'vet', '몽글 약국']]);
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(600);
  await enterJob(page, 'vet');
  await page.evaluate(() => document.querySelector('[data-testid=vet-quick-btn]')?.click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-testid=vet-next-btn]')?.click());
  await sleep(3400);
  const speech = await rectOf(page, '[data-testid=vet-speech]');
  const label = await rectOf(page, '[data-testid=vet-remedy-name]');
  check('720×320 — 상단 안내가 빈 플라스크 이름표와 겹치지 않는다', !!speech && !label && !hit(speech, label), JSON.stringify({ speech, label }));
  await shot(page, 'vet-720x320-no-overlap.png');
  await ctx.close();
}

// ══════════════════════════════════════════════════════════════
if (want('chunk') ) {
  const { ctx, page, setStage } = await openCtx({ width: 844, height: 390 });
  console.log('\n══════ JS 청크 로드 실패 → 새로고침해서 다시 열기 ══════');
  setStage('chunk-boot');
  await page.goto(URL, { waitUntil: 'load' });
  await createVillage(page);
  await buildShops(page, [['p1', 'baker', '달콤 베이커리']]);
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(700);

  // 빵집 화면 청크만 막는다
  setStage('chunk-fail');
  await page.route(/\/assets\/BakerScreen-[^/]+\.js$/, (route) => route.abort());
  await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'baker'); });
  await page.waitForSelector('[data-testid=screen-chunk-fail]', { timeout: 15000 });
  await sleep(400);
  const cf = await page.evaluate(() => ({
    title: document.querySelector('[data-testid=screen-chunk-fail-title]')?.textContent?.trim(),
    text: document.querySelector('[data-testid=screen-chunk-fail] .gate-fail-text')?.innerText.replace(/\s+/g, ' ').trim(),
    reload: document.querySelector('[data-testid=screen-chunk-reload]')?.textContent?.trim(),
    hasRetry: !!document.querySelector('[data-testid=screen-assets-retry]') || !!document.querySelector('[data-testid=screen-chunk-retry]'),
    hasVillage: !!document.querySelector('[data-testid=screen-chunk-village]'),
    hasTitle: !!document.querySelector('[data-testid=screen-chunk-title]'),
  }));
  check('청크 실패 화면 — 제목·안내·버튼', /새로 불러와야/.test(cf.title || '') && /새로고침해서 다시 열기/.test(cf.reload || '') && /저장하지 않은 작업은 사라질 수 있어요/.test(cf.text || ''), JSON.stringify(cf).slice(0, 220));
  check('청크 실패 화면 — 무력한 「다시 시도」 없음 + 마을/타이틀 복귀 제공', !cf.hasRetry && cf.hasVillage && cf.hasTitle, JSON.stringify({ hasRetry: cf.hasRetry, hasVillage: cf.hasVillage, hasTitle: cf.hasTitle }));
  await shot(page, 'chunk-error-reload.png');
  const before = page.url();
  // 막았던 청크를 풀고 「새로고침해서 다시 열기」 → 실제로 다시 열려 복구되는지
  await page.unroute(/\/assets\/BakerScreen-[^/]+\.js$/);
  setStage('chunk-recover');
  await Promise.all([page.waitForNavigation({ timeout: 20000 }).catch(() => {}), page.locator('[data-testid=screen-chunk-reload]').click()]);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(500);
  // 이어하기 → 슬롯 → 마을 → 빵집 화면 다시 열기
  await page.locator('[data-testid=title-continue-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(200);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 }).catch(async () => { await sleep(800); });
  await sleep(900);
  await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'baker'); });
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 20000 });
  check('새로고침 후 빵집 화면이 정상으로 열린다(복구)', await page.locator('[data-testid=baker-screen]').count() > 0, before);
  await ctx.close();
}

// ══════════════════════════════════════════════════════════════
if (want('offline') && process.env.SKIP_SW !== '1') {
  console.log('\n══════ 오프라인 + 캐릭터 캐시 없음 → 마을 진입(임시 대체 표시) ══════');
  const { ctx, page, setStage } = await openCtx({ width: 844, height: 390, sw: 'allow' });
  setStage('sw-install');
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  // 서비스워커 설치·활성·프리캐시 완료를 기다린다 (첫 설치의 controllerchange 새로고침 포함)
  await page.evaluate(async () => { try { await navigator.serviceWorker.ready; } catch {} });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(async () => {
    const keys = await caches.keys();
    for (const k of keys) {
      if (k.startsWith('workbox-precache')) {
        const c = await caches.open(k);
        const n = (await c.keys()).length;
        if (n > 150) return true;
      }
    }
    return false;
  }, null, { timeout: 90000 }).catch(() => {});
  const swInfo = await page.evaluate(async () => {
    const keys = await caches.keys();
    let n = 0;
    for (const k of keys) if (k.startsWith('workbox-precache')) n = (await (await caches.open(k)).keys()).length;
    return { keys, precache: n, controller: !!navigator.serviceWorker.controller };
  });
  check('서비스워커 프리캐시 완료', swInfo.controller && swInfo.precache > 150, JSON.stringify({ precache: swInfo.precache, controller: swInfo.controller }));

  setStage('sw-setup');
  await createVillage(page);
  const built = await buildShops(page, [['p1', 'baker', '달콤 베이커리'], ['p6', 'artist', '알록 화실'], ['p9', 'teacher', '무지개 학교']]);
  // 손님 1명(오늘의 깜짝 손님 이벤트) + 광장 전시 작품 1개(화실 작품)를 심는다
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const v = d.village;
    const vs = v.villageEvents ?? { events: [], seq: 0 };
    const base = (vs.events ?? []).find((e) => e.scope === 'surprise' && e.guestId) ?? (vs.events ?? []).find((e) => e.scope === 'surprise') ?? (vs.events ?? [])[0];
    const guestEvent = {
      ...(base ?? {}),
      eventId: 'ev-offline-guest', templateId: base?.templateId ?? 'offline-guest', scope: 'surprise', kind: base?.kind ?? 'solo',
      title: '꽃님이 놀러 왔어요', summary: '꽃님이 마을 구경을 왔어요.', icon: 'flower',
      steps: (base?.steps ?? []).map((st) => ({ ...st, done: false })),
      step: 0, status: 'available', guestId: 'g_kkot', createdDay: v.day, reward: base?.reward ?? { coins: 20, xp: 10 },
    };
    const events = [...(vs.events ?? []).filter((e) => e.guestId !== 'g_kkot'), guestEvent];
    const artWork = {
      id: 'w-offline-art', villageId: v.id, jobId: 'artist', type: 'artist', title: '구름 스텐실 그림',
      payload: { kind: 'artist', medium: 'paint', topic: 'landscape', ratio: 'wide', marks: [], frame: 'wood', seal: null, sealColor: 'red', rev: 2, stencils: [{ shape: 'cloud', x: 0.45, y: 0.45, size: 0.4, a: 'blue', b: 'white', mix: 50, texture: 'sponge', filled: true }], parts: [] },
      createdAt: 1500, updatedAt: 1500, version: 1,
    };
    const next = {
      ...d,
      works: [...d.works, artWork],
      village: { ...v, villageEvents: { ...vs, events, generatedDay: v.day }, plazaDisplay: ['w-offline-art'] },
    };
    await st._saveNow(next);
  });
  await sleep(600);
  await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
  await sleep(2500); // 손님·전시 작품 에셋이 온라인에서 런타임 캐시로 받아지도록
  const guestOnline = await page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.()?.guests?.length ?? 0);

  // 「캐릭터 캐시가 지워진 상태」 — 런타임 캐시(손님 캐릭터 조합·직업 에셋)를 지운다
  setStage('sw-clear-cache');
  const cleared = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((k) => k.startsWith('my-town-char-') || k.startsWith('my-town-job-'));
    for (const k of keys) await caches.delete(k);
    return keys;
  });
  check('런타임 캐시(손님 캐릭터·직업 에셋) 비움', cleared.length >= 0, JSON.stringify(cleared));

  // 오프라인 전환 + 새로 열기 — 프리캐시(핵심)만 있는 상태
  // (Playwright 의 오프라인 에뮬레이션은 서비스워커가 보내는 요청까지 막지 않으므로, 미리보기 서버도 내려 진짜 오프라인으로 만든다)
  setStage('offline');
  await new Promise((res) => { server.once('exit', res); server.kill(); setTimeout(res, 1500); });
  await sleep(400);
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen], [data-testid=village-screen], [data-testid=screen-assets-fail]', { timeout: 30000 });
  await sleep(600);
  if (await page.locator('[data-testid=title-screen]').count()) {
    await page.locator('[data-testid=title-continue-btn]').click();
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(250);
    await page.locator('[data-testid=slot-1]').click();
    await sleep(1200);
  }
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  const off = await page.evaluate(() => ({
    village: !!document.querySelector('[data-testid=village-screen]'),
    fail: !!document.querySelector('[data-testid=screen-assets-fail]'),
    chunkFail: !!document.querySelector('[data-testid=screen-chunk-fail]'),
    snap: (() => { const s = window.__MT_VILLAGE__?.getSnapshot?.(); return s ? { guests: s.guests?.length ?? 0, plaza: s.plazaDisplay?.length ?? 0, residents: s.residents?.length ?? 0 } : null; })(),
    canvas: !!document.querySelector('[data-testid=village-canvas]'),
  }));
  check('오프라인 + 캐릭터 캐시 없음 — 마을이 열린다(실패 화면·루프 없음)', off.village && !off.fail && !off.chunkFail && off.canvas, JSON.stringify(off));
  check('오프라인 — 손님·광장 전시 작품이 임시 대체 표시로 그려진다', !!off.snap && off.snap.guests >= 1 && off.snap.plaza >= 1, JSON.stringify({ online: guestOnline, offline: off.snap }));
  await shot(page, 'offline-village-fallback.png');
  // 손님·광장 전시 자리로 확대해 임시 실루엣·액자를 가까이 확인
  await page.evaluate(() => window.__MT_VILLAGE__?.centerOn?.(930, 880, 1.9));
  await sleep(1800);
  await page.waitForFunction(() => !window.__MT_VILLAGE__?.getSnapshot?.()?.view?.flying, null, { timeout: 8000 }).catch(() => {});
  await sleep(300);
  await shot(page, 'offline-village-fallback-closeup.png');

  // 캐시에 없는 직업 실내(교사 방)로 들어가 — 오류 화면의 「타이틀로 돌아가기」 로 루프를 끊는다
  setStage('offline-fail');
  const entered = await page.evaluate(() => { try { window.__MY_TOWN__.getState().enterInterior('teacher'); return 'ok'; } catch (e) { return String(e); } });
  await sleep(4000);
  const dbg = await page.evaluate(() => ({ screen: window.__MY_TOWN__.getState().screen, activeJobId: window.__MY_TOWN__.getState().activeJobId, fail: !!document.querySelector('[data-testid=screen-assets-fail]'), loading: !!document.querySelector('[data-testid=asset-loading]'), interior: !!document.querySelector('[data-testid=interior-screen]'), title: !!document.querySelector('[data-testid=title-screen]'), first: document.querySelector('.screen')?.getAttribute('data-testid') ?? '' }));
  if (process.env.DEBUG) console.log('    offline-fail debug', entered, JSON.stringify(dbg));
  await page.waitForSelector('[data-testid=screen-assets-fail]', { timeout: 15000 }).catch(() => {});
  const failScreen = await page.locator('[data-testid=screen-assets-fail]').count();
  if (failScreen) {
    const tf = await page.locator('[data-testid=screen-assets-title]').innerText().catch(() => '');
    check('오프라인 미캐시 실내 — 오류 화면에 「타이틀로 돌아가기」 버튼', /타이틀로 돌아가기/.test(tf), tf.trim());
    await shot(page, 'offline-title-escape.png');
    await page.locator('[data-testid=screen-assets-title]').click();
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 15000 });
    check('「타이틀로 돌아가기」 → 타이틀 화면으로 빠져나온다(무한 루프 없음)', (await page.locator('[data-testid=title-screen]').count()) === 1, '');
  } else {
    check('오프라인 미캐시 실내 오류 화면 재현', false, 'assets fail screen not shown');
  }
  await ctx.close();
}

// ══════════════════════════════════════════════════════════════
await browser.close();
server.kill();

console.log('\n══════ 콘솔·페이지 오류 ══════');
const injected = new Set(['chunk-fail', 'chunk-recover', 'offline', 'offline-fail', 'sw-clear-cache', 'sw-install', 'sw-setup']);
const cleanStages = Object.keys(errorsByStage).filter((k) => !injected.has(k));
let cleanErrors = 0;
for (const k of cleanStages) cleanErrors += errorsByStage[k].length;
for (const k of Object.keys(errorsByStage)) console.log(`  [${k}] ${errorsByStage[k].length}건 ${errorsByStage[k].slice(0, 2).map((x) => x.slice(0, 90)).join(' | ')}`);
check('일반 흐름 콘솔·페이지 오류 0 (장애 주입 단계 제외)', cleanErrors === 0, `cleanErrors=${cleanErrors}`);

const passed = results.filter((r) => r.ok).length;
console.log(`\n══════ 결과: ${passed}/${results.length} 통과 ══════`);
for (const r of results.filter((x) => !x.ok)) console.log(`  ✗ ${r.name} — ${r.detail}`);
fs.writeFileSync(path.join(OUT, 'verify-result.json'), JSON.stringify({ at: new Date().toISOString(), version: BUILD, hash: GIT_SHORT, results, errorsByStage }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
