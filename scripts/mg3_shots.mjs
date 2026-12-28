/**
 * 3차 미니게임 개편(꽃집 봉오리 개화 꽃꽂이 · 부티크 원단·염색·패치 + 런웨이) 실화면 검증 + 시안 스크린샷
 *  - 해상도 1280×800 · 844×390
 *  - 꽃집: 1단계 그릇·봉오리 꽂기 → 2단계 시든 잎 정리·물·햇빛·영양 맞추기 → 3단계 개화·리본·카드 → 결과 저장
 *  - 부티크: 1단계 원단·염색 배합 → 2단계 패치 배치 → 3단계 런웨이 → 결과 저장 → 주인공이 입고 마을 산책
 *  실행: node scripts/mg3_shots.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'mg3-revamp');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4403);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(URL);
    if (r.ok) break;
  } catch {
    /* retry */
  }
  await sleep(200);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const summary = {};

/** 알맞은 구간 안에 들어오는 10 단위 값 */
function nearestStep(center) {
  return Math.max(0, Math.min(100, Math.round(center / 10) * 10));
}

async function runViewport(cfg) {
  const dir = path.join(OUT, cfg.key);
  fs.mkdirSync(dir, { recursive: true });
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  console.log(`\n══════ [${cfg.key}] ${cfg.viewport.width}×${cfg.viewport.height} ══════`);
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let curStage = 'boot';
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));
  const shot = async (name) => {
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };
  const dismissPopups = async () => {
    for (let i = 0; i < 10; i++) {
      const done = await page.evaluate(() => {
        const b = document.querySelector('[data-testid=growth-celebration-ok]');
        if (b) {
          b.click();
          return true;
        }
        const l = document.querySelector('[data-testid=interior-event-later-btn]');
        if (l) {
          l.click();
          return true;
        }
        const h = document.querySelector('[data-testid=interior-hint] .hint-close');
        if (h) {
          h.click();
          return true;
        }
        const m = document.querySelector('[data-testid=modal-close]');
        if (m && document.querySelector('[data-testid=result-modal]')) {
          m.click();
          return true;
        }
        return false;
      });
      if (!done) break;
      await sleep(160);
    }
  };
  const click = async (testid) => {
    await page.locator(`[data-testid=${testid}]`).click();
    await sleep(120);
  };

  try {
    // ── 1) 마을 만들기 + 꽃집·부티크 짓기 ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await click('title-start-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await click('slot-1');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('꽃빛 마을');
    await click('to-resident-btn');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(200);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await click('enter-village-btn');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(500);
    await dismissPopups();
    await page.evaluate(async () => {
      const s = window.__MY_TOWN__.getState();
      await s._saveNow({ ...window.__MY_TOWN__.getData(), village: { ...window.__MY_TOWN__.getData().village, coins: 99999 } });
    });
    await page.evaluate(async () => {
      const s = () => window.__MY_TOWN__.getState();
      for (const [pid, job, name] of [['p2', 'florist', '꽃내음 화원'], ['p4', 'fashion', '별빛 부티크']]) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        s().openBuildShop(pid);
        s().beginBuildShop(job, name);
        await s().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 200));
      }
    });
    await sleep(500);
    await dismissPopups();
    await sleep(200);

    // ══════════════════════════════════════════════════════════
    // 꽃집 — 봉오리 개화 꽃꽂이
    // ══════════════════════════════════════════════════════════
    curStage = 'florist-arrange';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
    await page.waitForSelector('[data-testid=florist-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_FLORIST__, null, { timeout: 8000 });
    await sleep(600);
    await shot('01-florist-step1-empty');

    // 첫 주문(봄 햇살 튤립 꽃병): 높은 꽃병(기본) + 버터빛 튤립 2송이
    await click('flo-flower-tulip');
    await click('flo-tint-butter');
    await click('flo-slot-1');
    await click('flo-slot-3');
    await click('flo-leaf-slot-0');
    await sleep(300);
    const f1 = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('꽃집 1단계: 높은 꽃병 + 튤립 봉오리 2송이 꽂기 · 잎 1가지', f1.stage === 'arrange' && f1.vessel === 'vase' && f1.stems.length === 2 && f1.stems.every((s) => s.flower === 'tulip' && s.tint === 'butter') && f1.leaves === 1, JSON.stringify({ vessel: f1.vessel, stems: f1.stems, leaves: f1.leaves }));
    ok(
      '첫 주문 조건 3가지 충족 표시(그릇·튤립 2송이·버터빛 2송이)',
      (await page.locator('[data-testid=cond-vessel]').getAttribute('data-met')) === 'true' &&
        (await page.locator('[data-testid=cond-flower\\:tulip]').getAttribute('data-met')) === 'true' &&
        (await page.locator('[data-testid=cond-tint\\:butter]').getAttribute('data-met')) === 'true',
    );
    await shot('02-florist-step1-arrange');

    // ── 2단계: 가꾸기 ──
    curStage = 'florist-care';
    await click('flo-next-btn');
    await page.waitForSelector('[data-testid=flo-care-tools]', { timeout: 6000 });
    await sleep(450);
    await shot('03-florist-step2-care-start');
    // 시든 잎 2장 정리 (살랑거리는 애니메이션 때문에 force 클릭)
    await page.locator('[data-testid=flo-wilted-0]').click({ force: true });
    await sleep(220);
    await page.locator('[data-testid=flo-wilted-0]').click({ force: true });
    await sleep(280);
    const f2 = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('가꾸기: 시든 잎 2장 모두 정리', f2.trimmedLeaves === 2, `trimmed=${f2.trimmedLeaves}`);
    // 물 → 햇빛 → 영양제 순서로 초록 구간에 맞춘다 (물을 주면 영양제가 씻겨 내려가므로 물 먼저)
    const zone = f2.zone;
    const nWater = nearestStep(zone.water.center) / 10;
    const nSun = nearestStep(zone.sun.center) / 10;
    const nNut = nearestStep(zone.nutrient.center) / 10;
    for (let i = 0; i < nWater; i++) await click('flo-step-water-plus');
    for (let i = 0; i < nSun; i++) await click('flo-step-sun-plus');
    for (let i = 0; i < nNut; i++) await click('flo-step-nutrient-plus');
    await sleep(400);
    const f3 = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('가꾸기: 물·햇빛·영양제 모두 알맞은 구간', f3.careOk === true, JSON.stringify({ care: f3.care, zone: { w: zone.water, s: zone.sun, n: zone.nutrient } }));
    await shot('04-florist-step2-care-ok');

    // ── 3단계: 개화 + 리본·카드 ──
    curStage = 'florist-bloom';
    await click('flo-next-btn');
    await page.waitForSelector('[data-testid=flo-bloom-tools]', { timeout: 6000 });
    await sleep(1100);
    const f4 = await page.evaluate(() => window.__MT_FLORIST__.getState());
    ok('3단계: 봉오리가 모두 활짝 피었다(bloom=3)', f4.stage === 'bloom' && f4.stems.every((s) => s.bloom === 3), JSON.stringify(f4.stems));
    const surpriseTitle = await page.locator('[data-testid=flo-surprise-title]').innerText();
    ok('개화 서프라이즈 카드 표시', surpriseTitle.includes('튤립'), surpriseTitle);
    await shot('05-florist-step3-bloom');
    await click('flo-ribbon-lavender');
    await click('flo-card-heart');
    await sleep(300);
    await shot('06-florist-step3-finish');

    // ── 결과 모달 · 저장 ──
    curStage = 'florist-save';
    await click('flo-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(450);
    await shot('07-florist-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(350);
    await shot('08-florist-saved');
    const dataAfterFlorist = await page.evaluate(() => window.__MY_TOWN__.getData());
    const floristWork = dataAfterFlorist.works.find((w) => w.jobId === 'florist');
    ok(
      '꽃집 작품이 v2 페이로드(그릇·꽃 2송이·개화·리본·카드)로 저장됨',
      !!floristWork && floristWork.payload.rev === 2 && floristWork.payload.vessel === 'vase' && Array.isArray(floristWork.payload.stems) && floristWork.payload.stems.length === 2 && floristWork.payload.stems.every((s) => s.bloom === 3) && floristWork.payload.ribbon === 'lavender' && floristWork.payload.card === 'heart',
      JSON.stringify({ rev: floristWork?.payload.rev, vessel: floristWork?.payload.vessel, stems: floristWork?.payload.stems?.length, title: floristWork?.title }),
    );
    ok('꽃집 주문 완료 집계', dataAfterFlorist.village.orderCounts?.florist === 1, JSON.stringify(dataAfterFlorist.village.orderCounts));
    await click('result-interior-btn');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(450);
    await dismissPopups();

    // ══════════════════════════════════════════════════════════
    // 부티크 — 원단·염색·패치 + 런웨이
    // ══════════════════════════════════════════════════════════
    curStage = 'fashion-dye';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
    await page.waitForSelector('[data-testid=fashion-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_FASHION__, null, { timeout: 8000 });
    await sleep(600);
    const g0 = await page.evaluate(() => window.__MT_FASHION__.getState());
    ok('부티크 1단계: 기본값(분홍빛 면 원피스)이 첫 주문과 맞다', g0.stage === 'dye' && g0.base === 'dress' && g0.fabric === 'cotton' && g0.colorName === '분홍', JSON.stringify({ base: g0.base, fabric: g0.fabric, colorName: g0.colorName, hex: g0.mixedHex }));
    // 섞기 비율을 흔들었다가 되돌린다 — 실시간 색 이름·조건 반응 확인
    await click('fa-mix-minus');
    await click('fa-mix-minus');
    await sleep(250);
    const g1 = await page.evaluate(() => window.__MT_FASHION__.getState());
    const condColorAfterMix = await page.locator('[data-testid=cond-color]').getAttribute('data-met');
    ok('섞기 비율을 바꾸면 색이 달라지고 조건 표시도 반응한다', g1.mix === 35 && condColorAfterMix === 'false', JSON.stringify({ mix: g1.mix, name: g1.colorName, met: condColorAfterMix }));
    await shot('09-fashion-step1-mix-off');
    await click('fa-mix-plus');
    await click('fa-mix-plus');
    await click('fa-fabric-cotton');
    await sleep(300);
    const g2 = await page.evaluate(() => window.__MT_FASHION__.getState());
    ok(
      '주문 조건 3가지(원피스·면·분홍) 충족',
      g2.colorName === '분홍' &&
        (await page.locator('[data-testid=cond-base]').getAttribute('data-met')) === 'true' &&
        (await page.locator('[data-testid=cond-fabric]').getAttribute('data-met')) === 'true' &&
        (await page.locator('[data-testid=cond-color]').getAttribute('data-met')) === 'true',
      JSON.stringify({ mix: g2.mix, name: g2.colorName }),
    );
    await shot('10-fashion-step1-dye');

    // ── 2단계: 패치 배치 ──
    curStage = 'fashion-deco';
    await click('fa-next-btn');
    await page.waitForSelector('[data-testid=fa-deco-tools]', { timeout: 6000 });
    await sleep(450);
    const bb = await page.locator('[data-testid=fa-garment-area]').boundingBox();
    await click('fa-deco-ribbon');
    await page.locator('[data-testid=fa-garment-area]').click({ position: { x: bb.width * 0.5, y: bb.height * 0.3 } });
    await sleep(250);
    await click('fa-deco-star');
    await page.locator('[data-testid=fa-garment-area]').click({ position: { x: bb.width * 0.5, y: bb.height * 0.62 } });
    await sleep(250);
    // 옷 밖(왼쪽 위 구석)을 누르면 붙지 않는다
    await page.locator('[data-testid=fa-garment-area]').click({ position: { x: bb.width * 0.04, y: bb.height * 0.06 } });
    await sleep(300);
    const g3 = await page.evaluate(() => window.__MT_FASHION__.getState());
    ok('부티크 2단계: 옷 위에 리본·별 패치 2개 배치, 옷 밖 터치는 거부', g3.decos.length === 2 && g3.decos[0].id === 'ribbon' && g3.decos[1].id === 'star', JSON.stringify(g3.decos));
    const decoToast = await page.evaluate(() => {
      const t = document.querySelector('[data-testid=fa-stage-toast]');
      const s = document.querySelector('[data-testid=fa-speech]');
      if (!t || !s) return null;
      const a = t.getBoundingClientRect();
      const b = s.getBoundingClientRect();
      const overlap = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return { text: t.textContent, overlap, inStage: !!t.closest('[data-testid=fa-stage]'), top: Math.round(a.top), bottom: Math.round(a.bottom), speechBottom: Math.round(b.bottom), vh: window.innerHeight };
    });
    ok('부티크 2단계: 옷 밖 경고가 무대 하단 토스트로 뜨고 상단 안내 말풍선과 겹치지 않는다', !!decoToast && decoToast.text.includes('옷 위에 올려 주세요') && !decoToast.overlap && decoToast.inStage, JSON.stringify(decoToast));
    await shot('11-fashion-step2-deco');

    // ── 3단계: 런웨이 ──
    curStage = 'fashion-runway';
    await click('fa-next-btn');
    await page.waitForSelector('[data-testid=fa-runway]', { timeout: 6000 });
    await sleep(1700);
    const lingeredToast = await page.evaluate(() => ({
      global: document.querySelectorAll('[data-testid=toast]').length,
      stage: document.querySelectorAll('[data-testid=fa-stage-toast]').length,
    }));
    ok('부티크 3단계: 단계 전환 시 2단계 토스트가 즉시 사라진다', lingeredToast.global === 0 && lingeredToast.stage === 0, JSON.stringify(lingeredToast));
    await shot('12-fashion-step3-runway');
    const checkMet = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^=fa-check-]')).map((el) => el.getAttribute('data-met')));
    ok('런웨이: 주문 평가 3가지 모두 충족', checkMet.length === 3 && checkMet.every((v) => v === 'true'), JSON.stringify(checkMet));

    // ── 결과 모달 · 저장 ──
    curStage = 'fashion-save';
    await click('fa-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(450);
    await shot('13-fashion-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(400);
    await shot('14-fashion-saved');
    const dataAfterFashion = await page.evaluate(() => window.__MY_TOWN__.getData());
    const fashionWork = dataAfterFashion.works.find((w) => w.jobId === 'fashion');
    ok(
      '부티크 작품이 v2 페이로드(원단·염색·패치)로 저장됨',
      !!fashionWork && fashionWork.payload.rev === 2 && fashionWork.payload.base === 'dress' && fashionWork.payload.fabric === 'cotton' && fashionWork.payload.dye?.a === 'berry' && fashionWork.payload.dye?.b === 'cream' && fashionWork.payload.dye?.mix === 55 && fashionWork.payload.decos?.length === 2,
      JSON.stringify({ rev: fashionWork?.payload.rev, fabric: fashionWork?.payload.fabric, dye: fashionWork?.payload.dye, decos: fashionWork?.payload.decos?.length }),
    );
    const heroAfter = dataAfterFashion.residents.find((r) => r.id === dataAfterFashion.village.protagonistId);
    ok('저장 직후 주인공이 새 옷을 입는다(wornWorkId)', !!heroAfter && heroAfter.wornWorkId === fashionWork.id, JSON.stringify({ worn: heroAfter?.wornWorkId, work: fashionWork?.id }));

    // ── 마을에서 완성 의상 입고 다니기 ──
    curStage = 'village-wear';
    await click('result-interior-btn');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(350);
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 8000 });
    await sleep(1000);
    await dismissPopups();
    await sleep(600);
    await shot('15-village-protagonist-outfit');
    // 주인공에게 카메라를 당겨 완성 의상을 입은 모습을 가까이 확인
    await page.evaluate(() => {
      const s = window.__MT_VILLAGE__.getSnapshot();
      const zoom = Math.max(s.view.focusScale, s.view.fitScale) * 2.4;
      window.__MT_VILLAGE__.centerOn(s.guides.player.x, s.guides.player.y, zoom);
    });
    await sleep(1000);
    await shot('16-village-protagonist-closeup');

    ok('콘솔 오류 0 · 페이지 오류 0', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 6), pageErrors: pageErrors.slice(0, 4) }));
  } catch (e) {
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(e && e.stack ? e.stack : e) });
    console.log(`  ✗ EXCEPTION at ${curStage}: ${e}`);
    await shot(`99-fail-${curStage}`);
  }
  summary[cfg.key] = { checks, consoleErrors, pageErrors };
  await ctx.close();
}

for (const cfg of VIEWPORTS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
fs.writeFileSync(path.join(OUT, 'summary-mg3.json'), JSON.stringify(summary, null, 2));
let total = 0;
let failed = 0;
for (const k of Object.keys(summary)) {
  for (const c of summary[k].checks) {
    total += 1;
    if (!c.ok) failed += 1;
  }
}
console.log(`\n전체 ${total}검사 · 실패 ${failed}`);
await browser.close();
server.kill();
process.exit(failed > 0 ? 1 : 0);
