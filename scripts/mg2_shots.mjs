/**
 * 2차 미니게임 개편(빵집 단면 케이크 실험실 · 동물병원 맞춤 영양제 실험실) 실화면 검증 + 시안 스크린샷
 *  - 해상도 1280×800 · 844×390
 *  - 빵집: 1단계 층 쌓기 → 오븐(불 세기·스팀·꺼내기) → 2단계 속재료·아이싱·토핑 → 3단계 단면 커팅 → 결과 저장
 *  - 동물병원: X-레이 스캔(5곳) → 조제(재료·주재료·절굴·불) → 결과·코믹 반전 리액션 → 저장 → 도감 → 마을 완치 동물 방문
 *  - 예전 스키마 슬롯 자동 초기화(1280×800)
 *  실행: node scripts/mg2_shots.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'mg2-revamp');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4402);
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

/** 논리 좌표(캔버스 dataset 의 logicalW×405) → 클라이언트 좌표 — 무대 비율에 맞춰 캔버스 논리 폭이 바뀐다 */
async function logicalToClient(page, lx, ly) {
  return page.evaluate(
    ([lx, ly]) => {
      const c = document.querySelector('[data-testid=cake-stage-canvas]');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      const W = Number(c.dataset.logicalW || 720);
      const H = Number(c.dataset.logicalH || 405);
      const scale = Math.min(r.width / W, r.height / H);
      const left = r.left + (r.width - W * scale) / 2;
      const top = r.top + (r.height - H * scale) / 2;
      return { x: left + lx * scale, y: top + ly * scale };
    },
    [lx, ly],
  );
}
/** 케이크 중심 기준 오프셋 → 캔버스 논리 가로 좌표 */
async function cakeCenterX(page) {
  return page.evaluate(() => Number(document.querySelector('[data-testid=cake-stage-canvas]')?.dataset.logicalW || 720) / 2);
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
    // ── 1) 마을 만들기 + 빵집·동물병원 짓기 ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await click('title-start-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await click('slot-1');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('몽글 마을');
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
      for (const [pid, job, name] of [['p1', 'baker', '달콤 베이커리'], ['p3', 'vet', '몽글 약국']]) {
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

    // ── 2) 빵집 1단계: 층 쌓기 ──
    curStage = 'baker-build';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'baker'));
    await page.waitForSelector('[data-testid=baker-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_BAKER__?.getState().layers, null, { timeout: 8000 });
    await sleep(500);
    // 3층 기본값 — 세 층 모두 딸기 크림으로 (첫 주문 조건)
    for (const n of [1, 2, 3]) {
      await click(`cake-layer-${n}`);
      await click('cream-strawberry');
    }
    await click('sponge-choco');
    await click('cake-layer-1');
    await click('sponge-matcha');
    await sleep(300);
    const s1 = await page.evaluate(() => window.__MT_BAKER__.getState());
    ok('빵집 1단계: 3층 · 각 층 다른 시트 · 세 층 딸기 크림', s1.step === 1 && s1.phase === 'build' && s1.layers.length === 3 && s1.layers.every((l) => l.cream === 'strawberry') && s1.layers[0].sponge === 'matcha' && s1.layers[2].sponge === 'choco', JSON.stringify(s1.layers));
    ok('첫 주문 조건: 3층·딸기 크림 충족, 딸기 속재료는 아직 아님', (await page.locator('[data-testid=cond-layers]').getAttribute('data-met')) === 'true' && (await page.locator('[data-testid=cond-cream]').getAttribute('data-met')) === 'true' && (await page.locator('[data-testid=cond-filling]').getAttribute('data-met')) === 'false');
    await shot('01-baker-step1-build');

    // ── 3) 빵집 1단계: 오븐(불 세기·스팀·꺼내기) ──
    curStage = 'baker-oven';
    await click('baker-next-btn');
    await page.waitForSelector('[data-testid=oven-tools]', { timeout: 6000 });
    await sleep(600);
    await click('oven-heat-mid');
    const o1 = await page.evaluate(() => window.__MT_BAKER__.getState());
    await shot('02-baker-step1-oven');
    ok('오븐 게이지가 실제로 움직인다 (속·겉 0보다 큼)', o1.phase === 'oven' && o1.inner > 0 && o1.outer > 0, `inner=${o1.inner} outer=${o1.outer}`);
    // 스팀 버튼 1회
    await click('oven-steam-btn');
    // 속·겉 모두 노릇노릇 구간에 들면 꺼내기
    let stopped = null;
    for (let i = 0; i < 140; i++) {
      const st = await page.evaluate(() => window.__MT_BAKER__.getState());
      if (st.inner >= 0.62 && st.outer >= 0.56 && st.outer <= 0.82) {
        await click('oven-stop-btn');
        stopped = st;
        break;
      }
      if (st.outer > 0.9) break;
      await sleep(90);
    }
    await sleep(250);
    const s2 = await page.evaluate(() => window.__MT_BAKER__.getState());
    ok('오븐에서 적정 구간에 꺼내면 노릇노릇(perfect) · 스팀 기록', s2.phase === 'baked' && s2.bake === 'perfect' && s2.steamed === true, `bake=${s2.bake} inner=${s2.inner} outer=${s2.outer} stopped=${!!stopped}`);
    await shot('03-baker-step1-baked');

    // ── 4) 빵집 2단계: 속재료 · 아이싱 · 토핑 · 접시 ──
    curStage = 'baker-decorate';
    await click('baker-next-btn');
    await page.waitForSelector('[data-testid=cake-decorate-tools]', { timeout: 6000 });
    await sleep(350);
    await click('filling-strawberry');
    await click('icing-pink');
    await click('icing-style-drip');
    await click('topping-strawberry');
    // 토핑을 케이크 윗면(케이크 중심 기준 왼쪽 위, y 188)에 놓는다
    const ccx = await cakeCenterX(page);
    const pt = await logicalToClient(page, ccx - 10, 188);
    await page.mouse.click(pt.x, pt.y);
    await sleep(200);
    await click('topping-candle');
    const pt2 = await logicalToClient(page, ccx + 40, 200);
    await page.mouse.click(pt2.x, pt2.y);
    await sleep(250);
    await click('dish-shape-lace');
    await click('dish-color-pink');
    const s3 = await page.evaluate(() => window.__MT_BAKER__.getState());
    ok('빵집 2단계: 속재료 딸기 · 분홍 흘러내림 아이싱 · 토핑 2개 배치', s3.step === 2 && s3.fillings.includes('strawberry') && s3.icing === 'pink' && s3.icingStyle === 'drip' && s3.toppings === 2, JSON.stringify({ f: s3.fillings, i: s3.icing, st: s3.icingStyle, t: s3.toppings }));
    ok('첫 주문 3조건 모두 충족 표시', (await page.locator('[data-testid=cond-filling]').getAttribute('data-met')) === 'true');
    await shot('04-baker-step2-decorate');

    // ── 5) 빵집 3단계: 단면 커팅 · 서프라이즈 · 주문 평가 ──
    curStage = 'baker-cut';
    await click('baker-next-btn');
    await page.waitForSelector('[data-testid=cake-cut-tools]', { timeout: 6000 });
    await sleep(1100);
    const cutText = await page.locator('[data-testid=cake-surprise]').innerText();
    ok('단면 서프라이즈 카드가 조합에 맞게 나온다', cutText.includes('단면 서프라이즈'), cutText.replace(/\n/g, ' / '));
    const cutMet = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid=cut-checks] li')).map((li) => li.getAttribute('data-met')));
    ok('단면 평가: 주문 조건 3가지 모두 met', cutMet.length === 3 && cutMet.every((v) => v === 'true'), JSON.stringify(cutMet));
    await shot('05-baker-step3-cut');

    // ── 6) 빵집 결과 모달 → 저장 ──
    curStage = 'baker-save';
    await click('baker-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(350);
    await shot('06-baker-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(300);
    await shot('07-baker-saved');
    const bakerState = await page.evaluate(() => window.__MY_TOWN__.getData());
    const bakerWork = bakerState.works.find((w) => w.jobId === 'baker');
    ok('빵집 작품이 새 페이로드(층·속재료·굽기·아이싱)로 저장됨', !!bakerWork && Array.isArray(bakerWork.payload.layers) && bakerWork.payload.layers.length === 3 && bakerWork.payload.fillings.includes('strawberry') && bakerWork.payload.bake === 'perfect' && bakerWork.payload.icingStyle === 'drip', JSON.stringify({ layers: bakerWork?.payload.layers?.length, f: bakerWork?.payload.fillings, bake: bakerWork?.payload.bake }));
    ok('빵집 주문 완료 보상 코인 지급', bakerWork && bakerState.village.orderCounts?.baker === 1, `orderCounts=${JSON.stringify(bakerState.village.orderCounts)}`);
    await click('result-interior-btn');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(500);
    await dismissPopups();

    // ── 7) 동물병원: X-레이 관찰 ──
    curStage = 'vet-scan';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
    await page.waitForSelector('[data-testid=vet-screen]', { timeout: 10000 });
    await page.waitForSelector('[data-testid=xray-zone-head]', { timeout: 6000 });
    await sleep(450);
    await shot('08-vet-scan-before');
    for (const z of ['head', 'neck', 'chest', 'belly', 'back']) {
      await page.locator(`[data-testid=xray-zone-${z}]`).click();
      await sleep(520);
    }
    const v1 = await page.evaluate(() => window.__MT_VET__.getState());
    ok('X-레이 스캐너: 몸 5곳 스캔 · 단서 3가지 발견', v1.stage === 'scan' && v1.scanned.length === 5 && v1.foundClues.length === 3, JSON.stringify(v1.foundClues));
    const findings = await page.locator('[data-testid=xray-findings] .xray-finding').count();
    ok('발견한 단서 카드 3장 표시', findings === 3, `count=${findings}`);
    await shot('09-vet-scan-found');

    // ── 8) 동물병원: 조제(재료·주재료·절굴·불) ──
    curStage = 'vet-mix';
    await click('vet-next-btn');
    await page.waitForSelector('[data-testid=vet-mix-tools]', { timeout: 6000 });
    await sleep(350);
    await shot('10-vet-mix-empty');
    for (const id of ['ginseng', 'ginger', 'bellflower']) await click(`vet-ing-${id}`);
    await click('vet-main-ginseng');
    await click('vet-grind-btn');
    await click('vet-grind-btn');
    await click('vet-heat-mid');
    await sleep(300);
    const v2 = await page.evaluate(() => window.__MT_VET__.getState());
    ok('조제: 재료 3가지 · 주 재료 인삼 · 절구 2번 · 중불', v2.stage === 'mix' && v2.ingredients.length === 3 && v2.main === 'ginseng' && v2.grind === 2 && v2.heat === 'mid', JSON.stringify({ ing: v2.ingredients, main: v2.main, g: v2.grind, h: v2.heat }));
    const remedyName = (await page.locator('[data-testid=vet-remedy-name]').innerText()).trim();
    ok('조합에서 영양제 이름이 나온다 (시럽)', remedyName.includes('인삼') && remedyName.includes('시럽'), remedyName);
    ok('첫 주문 조건(단서·인삼·중불) 충족 표시', (await page.locator('[data-testid=cond-clue\\:tired]').getAttribute('data-met')) === 'true' && (await page.locator('[data-testid=cond-ingredient]').getAttribute('data-met')) === 'true' && (await page.locator('[data-testid=cond-heat]').getAttribute('data-met')) === 'true');
    await shot('11-vet-mix-recipe');

    // ── 9) 동물병원: 결과 · 코믹 반전 리액션 ──
    curStage = 'vet-result';
    await click('vet-next-btn');
    await page.waitForSelector('[data-testid=vet-result-tools]', { timeout: 6000 });
    await sleep(400);
    const mood = await page.locator('[data-testid=vet-reaction]').getAttribute('data-mood');
    const reactionLine = await page.locator('[data-testid=vet-reaction-line]').innerText();
    ok('결과: 모든 단서에 맞아 great 리액션 + 코믹 한 줄', mood === 'great' && reactionLine.length > 8, reactionLine);
    await click('vet-card-heart');
    await shot('12-vet-result');

    // ── 10) 동물병원: 저장 → 도감 → 마을 방문 ──
    curStage = 'vet-save';
    await click('vet-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(350);
    await shot('13-vet-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(300);
    const dataAfterVet = await page.evaluate(() => window.__MY_TOWN__.getData());
    const vetWork = dataAfterVet.works.find((w) => w.jobId === 'vet');
    ok('동물병원 작품이 처방·형태·색·리액션과 함께 저장됨', !!vetWork && vetWork.payload.form === 'syrup' && /^#/.test(vetWork.payload.formColor) && vetWork.payload.matched === true && !!vetWork.payload.reactionTitle, JSON.stringify({ form: vetWork?.payload.form, name: vetWork?.payload.remedyName }));
    ok('약국 도감에 1종 기록', (dataAfterVet.village.vetCodex ?? []).length === 1 && dataAfterVet.village.vetCodex[0].matched === true, JSON.stringify(dataAfterVet.village.vetCodex?.map((e) => e.name)));
    ok('완치된 동물이 마을 방문 목록에 추가', (dataAfterVet.village.curedVisitors ?? []).some((v) => v.animal === 'dog'), JSON.stringify(dataAfterVet.village.curedVisitors?.map((v) => v.animal)));
    await shot('14-vet-saved');

    // 결과 모달 닫고(가게로) → 빈 화면에서 도감 열기: 자유 창작 세션으로 다시 열어 도감 확인
    await click('result-interior-btn');
    await sleep(400);
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'vet'));
    await page.waitForSelector('[data-testid=vet-codex-btn]', { timeout: 6000 });
    await sleep(400);
    await page.evaluate(() => window.__MY_TOWN__.getState().clearActivityDraft(''));
    await click('vet-codex-btn');
    await page.waitForSelector('[data-testid=vet-codex-modal]', { timeout: 6000 });
    await sleep(350);
    const codexEntries = await page.locator('[data-testid=vet-codex-grid] .codex-item').count();
    ok('약국 도감 모달: 발견한 영양제 1종 카드 표시', codexEntries === 1, `entries=${codexEntries}`);
    await shot('15-vet-codex');
    await click('modal-close');
    await sleep(200);

    // ── 11) 마을: 완치 동물이 놀러 온 풍경 ──
    curStage = 'village-visit';
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 8000 });
    await sleep(900);
    await dismissPopups();
    await page.evaluate(() => window.__MT_VILLAGE__.resetView());
    await sleep(1100);
    const snap = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
    ok('마을 광장에 완치 동물 친구가 놀러 와 있다', (snap.curedVisitors ?? []).length === 1 && snap.curedVisitors[0].animal === 'dog', JSON.stringify(snap.curedVisitors));
    await shot('16-village-cured-visitor');
    // 가까이 보기
    await page.evaluate(() => window.__MT_VILLAGE__.focusView());
    await sleep(900);
    await shot('17-village-focus');
    // 완치 동물 친구 가까이 잘라 보기 — 약국 앞마당에 제대로 앉았는지·말풍선 가림 확인
    const snap2 = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());
    const cv = (snap2.curedVisitors ?? [])[0];
    if (cv && cv.client) {
      const cx = (cv.client.l + cv.client.r) / 2;
      const cy = (cv.client.t + cv.client.b) / 2;
      const clip = { x: Math.max(0, Math.round(cx - 150)), y: Math.max(0, Math.round(cy - 140)), width: 300, height: 240 };
      await page.screenshot({ path: path.join(dir, '18-village-cured-visitor-closeup.png'), clip }).catch(() => {});
    }

    // ── 12) 예전 스키마 슬롯 자동 초기화 (첫 해상도만) ──
    if (cfg.key === '1280x800') {
      curStage = 'schema-reset';
      await page.evaluate(async () => {
        await new Promise((resolve, reject) => {
          const req = indexedDB.open('my-town-db');
          req.onerror = () => reject(new Error('idb open fail'));
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('slots', 'readwrite');
            const store = tx.objectStore('slots');
            const getAll = store.getAll();
            getAll.onsuccess = () => {
              for (const s of getAll.result) store.put({ ...s, schemaVersion: 1 });
            };
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        });
      });
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-testid=title-screen]', { timeout: 20000 });
      await sleep(600);
      const slots = await page.evaluate(() => window.__MY_TOWN__.getState().slots);
      ok('예전 스키마(v1) 슬롯은 새 버전 첫 실행 때 자동으로 비워진다', slots.every((s) => !s.exists), JSON.stringify(slots.map((s) => ({ id: s.slotId, exists: s.exists }))));
    }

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
fs.writeFileSync(path.join(OUT, 'summary-mg2.json'), JSON.stringify(summary, null, 2));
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
