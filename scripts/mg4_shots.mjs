/**
 * 4차 미니게임 개편(농부 물길 퍼즐·씨앗 교배 · 화실 스텐실 아트·물레 가마 반전) 실화면 검증 + 시안 스크린샷
 *  - 해상도 1280×800 · 844×390
 *  - 농부: 1단계 교배(무지개당근)·밭 심기 → 2단계 물길 회전 퍼즐(실제 클릭으로 회전·해충 정리) → 3단계 개화·수확 → 저장 → 도감·앨범
 *  - 화실 회화: 1단계 스텐실 배치(구름) → 2단계 원색 섞기(파랑+하양=하늘)·질감(스폰지/물결)·입체 파츠 → 3단계 액자·서프라이즈 → 저장
 *  - 화실 도자기: 1단계 물레 성형(화병·높이/배/입) → 2단계 유약 배합(밤빛+분홍 물들임)·문양 → 3단계 가마 반전(은하수 유약)·받침대 → 저장
 *  실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/tmpx node scripts/mg4_shots.mjs [ONLY=1280x800]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'mg4-revamp');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4415);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const VIEWPORTS = [
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
];

const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
function pipePorts(kind, rot) {
  const base = kind === 'straight' ? [1, 3] : kind === 'elbow' ? [0, 1] : kind === 'tee' ? [1, 2, 3] : [];
  const r = ((Number(rot) || 0) % 4 + 4) % 4;
  return base.map((d) => (d + r) % 4);
}
function computeWater(tiles, cols, rows) {
  const src = tiles.findIndex((t) => t.kind === 'source');
  const wet = new Set([src]);
  const wetPorts = { [src]: [0, 1, 2, 3] };
  const plots = new Set();
  const q = [src];
  while (q.length) {
    const i = q.shift();
    const r = Math.floor(i / cols);
    const c = i % cols;
    for (const d of wetPorts[i]) {
      const nc = c + DIRS[d][0];
      const nr = r + DIRS[d][1];
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const j = nr * cols + nc;
      const t = tiles[j];
      if (t.kind === 'plot') {
        plots.add(j);
        continue;
      }
      if (t.kind !== 'pipe' || t.pest) continue;
      if (wet.has(j)) continue;
      const jp = pipePorts(t.pipe, t.rot);
      if (!jp.includes((d + 2) % 4)) continue;
      wet.add(j);
      wetPorts[j] = jp;
      q.push(j);
    }
  }
  return { wet: [...wet], plots: [...plots] };
}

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
        for (const sel of [
          '[data-testid=growth-celebration-ok]',
          '[data-testid=interior-event-later-btn]',
          '[data-testid=interior-hint] .hint-close',
        ]) {
          const b = document.querySelector(sel);
          if (b) {
            b.click();
            return true;
          }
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
    await sleep(130);
  };
  const farmerState = () => page.evaluate(() => window.__MT_FARMER__.getState());
  const artistState = () => page.evaluate(() => window.__MT_ARTIST__.getState());
  const waitToastGone = async () => {
    for (let i = 0; i < 30; i++) {
      const n = await page.locator('[data-testid=toast]').count();
      if (n === 0) return;
      await sleep(150);
    }
  };

  try {
    // ── 1) 마을 만들기 + 농부·화실 짓기 ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(250);
    await click('title-start-btn');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await click('slot-1');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await page.locator('[data-testid=village-name-input]').fill('무지개 교배 마을');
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
      for (const [pid, job, name] of [['p2', 'farmer', '햇살 농장'], ['p4', 'artist', '알록 화실']]) {
        if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
        window.__MY_TOWN__.getState().openBuildShop(pid);
        window.__MY_TOWN__.getState().beginBuildShop(job, name);
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 200));
      }
    });
    await sleep(500);
    await dismissPopups();
    await sleep(1800);

    // ══════════════════════════════════════════════════════════
    // 농부 — 물길 퍼즐 & 씨앗 교배 실험실
    // ══════════════════════════════════════════════════════════
    curStage = 'farmer-step1';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'farmer'));
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_FARMER__, null, { timeout: 8000 });
    await sleep(700);
    await waitToastGone();
    await shot('01-farmer-step1-empty');
    const f0 = await farmerState();
    ok('농부 1단계 시작: 4×3 밭 · 밭 2곳 · 해충 1마리 · 기본 교배(딸기×방울토마토=하트토마토)', f0.step === 1 && f0.gridId === 'g43' && f0.plots === 2 && f0.pestsRemaining === 1 && f0.a === 'strawberry' && f0.b === 'tomato' && f0.cross.result === 'hearttomato' && f0.cross.hybrid === true, JSON.stringify({ grid: f0.gridId, plots: f0.plots, cross: f0.cross }));
    ok('첫 주문: 무지개당근 교배 전 — cross 조건 미충족', (await page.locator('[data-testid=cond-cross]').getAttribute('data-met')) === 'false');

    // 부모 A를 당근으로 → 무지개당근 교배 성공!
    await click('farmer-parentA-carrot');
    await sleep(400);
    const f1 = await farmerState();
    ok('부모 A=당근 → 무지개당근 교배 성공(새 품종)', f1.cross.result === 'rainbowcarrot' && f1.cross.hybrid === true && (await page.locator('[data-testid=cond-cross]').getAttribute('data-met')) === 'true', JSON.stringify(f1.cross));
    ok('교배 결과 이름 표시', (await page.locator('[data-testid=farmer-cross-name]').innerText()).includes('무지개당근'));
    await waitToastGone();
    await shot('02-farmer-step1-cross');

    // 밭에 모두 심기 → 2곳에 무지개당근 씨앗
    await click('farmer-plant-all-btn');
    await sleep(350);
    const f2 = await farmerState();
    ok('밭 2곳 모두에 무지개당근 씨앗 심기', f2.planted === 2 && f2.tiles.filter((t) => t.kind === 'plot').every((t) => t.crop === 'rainbowcarrot'), JSON.stringify(f2.tiles.filter((t) => t.kind === 'plot')));
    await waitToastGone();
    await shot('03-farmer-step1-planted');

    // ── 2단계: 물길 회전 퍼즐 & 해충 정리 ──
    curStage = 'farmer-step2';
    await click('farmer-step-next');
    await page.waitForFunction(() => window.__MT_FARMER__.getState().step === 2, null, { timeout: 5000 });
    await sleep(450);
    await waitToastGone();
    const f3 = await farmerState();
    ok('2단계 진입: 물길 판 시작 상태(아직 풀리지 않음 · 해충 1)', f3.step === 2 && f3.solved === false && f3.pestsRemaining === 1, JSON.stringify({ solved: f3.solved, pests: f3.pestsRemaining, watered: f3.wateredPlots }));
    ok('처음엔 모든 밭에 물이 닿지 않았다', f3.wateredPlots.length < f3.plots, `watered=${f3.wateredPlots.length}/${f3.plots}`);
    await shot('04-farmer-step2-start');

    // 다시 섞기 → 새 판(여전히 안 풀림) → 실제 클릭으로 정답까지 회전
    await click('farmer-shuffle-btn');
    await sleep(350);
    const fShuffled = await farmerState();
    ok('다시 섞기: 새 물길 판으로 섞이고 아직 안 풀림', fShuffled.solved === false && fShuffled.tiles.filter((t) => t.kind === 'plot').every((t) => t.crop === 'rainbowcarrot'), JSON.stringify({ seed: fShuffled.puzzleSeed }));
    let st = await farmerState();
    // 해충 먼저 정리 (눌러서 쫓아내기)
    for (let i = 0; i < st.tiles.length; i++) {
      if (st.tiles[i].pest) {
        await click(`farmer-cell-${i}`);
        await sleep(170);
      }
    }
    st = await farmerState();
    ok('해충을 눌러 정리하면 남은 해충 0 · 해충 정리 수 1', st.pestsRemaining === 0 && st.pestsCleared === 1, JSON.stringify({ remaining: st.pestsRemaining, cleared: st.pestsCleared }));
    // 정답 회전까지 관을 눌러 90°씩 회전
    const sol = st.solutionRots;
    let rotated = 0;
    for (let i = 0; i < st.tiles.length; i++) {
      if (st.tiles[i].kind !== 'pipe') continue;
      const target = ((sol[i] % 4) + 4) % 4;
      const cur = st.tiles[i].rot ?? 0;
      const clicks = (target - cur + 4) % 4;
      for (let k = 0; k < clicks; k++) {
        await click(`farmer-cell-${i}`);
        await sleep(90);
        rotated += 1;
      }
    }
    await sleep(350);
    const f4 = await farmerState();
    ok('물길 관을 눌러 회전시켜 모든 밭에 물 연결(물이 닿은 밭 2/2 · solved)', f4.solved === true && f4.wateredPlots.length === 2 && rotated >= 1, JSON.stringify({ solved: f4.solved, watered: f4.wateredPlots, rotated }));
    ok('물길 상태 표시 칩', (await page.locator('[data-testid=farmer-water-status]').innerText()).includes('2/2'));
    await waitToastGone();
    await shot('05-farmer-step2-solved');

    // ── 3단계: 개화·수확 & 3D 작물 카드 ──
    curStage = 'farmer-step3';
    await click('farmer-step-next-2');
    await page.waitForFunction(() => window.__MT_FARMER__.getState().step === 3, null, { timeout: 5000 });
    // 작물이 0→1→2→3 자라는 애니메이션 대기
    await page.waitForFunction(() => window.__MT_FARMER__.getState().growthDone === true, null, { timeout: 8000 });
    await sleep(400);
    const f5 = await farmerState();
    ok('3단계: 밭 2곳 작물이 0→1→2→3 자라 열매가 됐다', Object.values(f5.growth).length === 2 && Object.values(f5.growth).every((g) => g === 3) && f5.growthDone === true, JSON.stringify(f5.growth));
    await shot('06-farmer-step3-grown');
    // 밭을 눌러 톡톡 수확
    const plotIdxs = f5.tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0);
    for (const idx of plotIdxs) {
      await click(`farmer-cell-${idx}`);
      await sleep(240);
    }
    const f6 = await farmerState();
    ok('밭 2곳을 눌러 무지개당근 2개 수확', f6.harvested.length === 2 && f6.harvested.every((c) => c === 'rainbowcarrot') && f6.harvestedPlots.length === 2, JSON.stringify(f6.harvested));
    const surpriseTitle = await page.locator('[data-testid=farmer-surprise-title]').innerText();
    ok('개화·수확 서프라이즈 카드(새 품종 발견)', surpriseTitle.includes('무지개당근'), surpriseTitle);
    // 바구니·리본·라벨 고르기
    await click('farmer-basket-crate');
    await click('farmer-ribbon-butter');
    await click('farmer-tag-star');
    await sleep(250);
    await waitToastGone();
    await shot('07-farmer-step3-harvested');

    // ── 결과 모달 · 저장 ──
    curStage = 'farmer-save';
    await click('farmer-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(450);
    await shot('08-farmer-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(400);
    await shot('09-farmer-saved');
    const dataAfterFarmer = await page.evaluate(() => window.__MY_TOWN__.getData());
    const farmerWork = dataAfterFarmer.works.find((w) => w.jobId === 'farmer');
    ok(
      '농부 작품이 v2 페이로드(밭 판·교배·물길·수확)로 저장됨',
      !!farmerWork && farmerWork.payload.rev === 2 && farmerWork.payload.gridId === 'g43' && farmerWork.payload.cross?.result === 'rainbowcarrot' && farmerWork.payload.cross?.hybrid === true && farmerWork.payload.harvested?.length === 2 && farmerWork.payload.tiles?.length === 12 && farmerWork.payload.pestsCleared === 1 && farmerWork.payload.basket === 'crate' && farmerWork.payload.ribbon === 'butter' && farmerWork.payload.tag === 'star',
      JSON.stringify({ rev: farmerWork?.payload.rev, cross: farmerWork?.payload.cross, harvested: farmerWork?.payload.harvested, title: farmerWork?.title }),
    );
    ok('농부 주문 완료 집계 · XP 반영', dataAfterFarmer.village.orderCounts?.farmer === 1 && dataAfterFarmer.jobProgress.find((p) => p.jobId === 'farmer').xp >= 20, JSON.stringify(dataAfterFarmer.village.orderCounts));
    const codexEntry = (dataAfterFarmer.village.farmerCodex ?? []).find((e) => e.crop === 'rainbowcarrot');
    ok('농장 도감에 무지개당근 발견 기록', !!codexEntry && codexEntry.count === 1 && codexEntry.a && codexEntry.b, JSON.stringify(dataAfterFarmer.village.farmerCodex));
    const memoryCard = (dataAfterFarmer.village.memoryBook ?? []).find((e) => e.kind === 'first-work' && e.jobId === 'farmer');
    ok('마을 추억첩 첫 농작물 카드에 새 품종 토큰(look=rainbowcarrot)', !!memoryCard && memoryCard.work?.look === 'rainbowcarrot', JSON.stringify(memoryCard?.work));

    // ── 앨범·도감 연동 ──
    curStage = 'farmer-album';
    await click('result-interior-btn');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(350);
    await dismissPopups();
    await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
    await page.waitForSelector('[data-testid=album-screen]', { timeout: 6000 });
    await sleep(500);
    await shot('10-album-farmer-work');
    const albumText = await page.locator('[data-testid=work-grid]').innerText();
    ok('앨범에 농부 작품 카드 표시', albumText.includes('무지개당근'), albumText.slice(0, 60).replace(/\n/g, ' / '));
    // 앨범 → 작업으로 복귀 → 농부 화면에서 도감 열기
    await page.evaluate(() => {
      const s = window.__MY_TOWN__.getState();
      if (s.returnToActivityFromAlbum) s.returnToActivityFromAlbum();
    });
    await sleep(450);
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'farmer'));
    await page.waitForSelector('[data-testid=farmer-screen]', { timeout: 8000 });
    await sleep(600);
    await click('farmer-codex-btn');
    await page.waitForSelector('[data-testid=farmer-codex-modal]', { timeout: 5000 });
    await sleep(450);
    await shot('11-farmer-codex-modal');
    const foundEntry = await page.locator('[data-testid=farmer-codex-entry-rainbowcarrot]').getAttribute('data-found');
    const lockedEntry = await page.locator('[data-testid=farmer-codex-entry-moonberry]').getAttribute('data-found');
    ok('교배 도감: 발견한 무지개당근은 공개 · 숨은 달빛딸기는 ??? 잠금', foundEntry === 'true' && lockedEntry === 'false', JSON.stringify({ foundEntry, lockedEntry }));
    await page.locator('[data-testid=farmer-codex-modal] [data-testid=modal-close]').click();
    await sleep(300);
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(400);

    // ══════════════════════════════════════════════════════════
    // 화실 회화 — 입체 물감·스텐실 아트
    // ══════════════════════════════════════════════════════════
    curStage = 'artist-paint-step1';
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'artist'));
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_ARTIST__, null, { timeout: 8000 });
    await sleep(700);
    await waitToastGone();
    await shot('12-artist-paint-step1-empty');
    const a0 = await artistState();
    ok('화실 1단계: 기본 트랙 회화 · 빈 캔버스(스텐실 0개)', a0.step === 1 && a0.track === 'paint' && a0.stencils.length === 0, JSON.stringify({ track: a0.track, stencils: a0.stencils.length }));
    ok('첫 주문(구름 위 하늘빛 풍경) 조건 3가지 — 아직 미충족', (await page.locator('[data-testid=cond-stencil\\:cloud]').getAttribute('data-met')) === 'false' && (await page.locator('[data-testid=cond-color\\:sky]').getAttribute('data-met')) === 'false');

    // 구름 스텐실 놓기 → 크게 → 캔버스에서 자리 옮기기
    await click('art-shape-cloud');
    await sleep(350);
    await click('art-size-plus');
    await click('art-size-plus');
    await sleep(250);
    const canvasTap = async (nx, ny) => {
      const b = await page.locator('[data-testid=artist-canvas]').boundingBox();
      await page.mouse.click(b.x + b.width * nx, b.y + b.height * ny);
      await sleep(320);
    };
    // 빈 곳(구름 오른쪽 아래)을 누르면 선택된 스텐실이 그 자리로 이동
    await canvasTap(0.68, 0.52);
    await sleep(150);
    const a1 = await artistState();
    ok('1단계: 구름 스텐실 1개 배치 · 크기 확대 · 캔버스 클릭으로 자리 이동', a1.stencils.length === 1 && a1.stencils[0].shape === 'cloud' && a1.stencils[0].size > 0.36 && Math.abs(a1.stencils[0].x - 0.68) < 0.05 && Math.abs(a1.stencils[0].y - 0.52) < 0.06, JSON.stringify(a1.stencils[0]));
    ok('구름 스텐실 조건 충족', (await page.locator('[data-testid=cond-stencil\\:cloud]').getAttribute('data-met')) === 'true');
    await waitToastGone();
    await shot('13-artist-paint-step1-placed');

    // ── 2단계: 색 섞기 & 입체 질감 채우기 ──
    curStage = 'artist-paint-step2';
    await click('artist-step-next');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 2, null, { timeout: 5000 });
    await sleep(450);
    let a2 = await artistState();
    ok('2단계: 기본 팔레트 파랑+하양 50% = 하늘빛', a2.pigA === 'blue' && a2.pigB === 'white' && a2.mix === 50 && a2.mixColorId === 'sky', JSON.stringify({ a: a2.pigA, b: a2.pigB, mix: a2.mix, id: a2.mixColorId, hex: a2.mixHex }));
    // 다른 색도 섞어 본다: 빨강+노랑 → 주황
    await click('art-pig-a-red');
    await click('art-pig-b-yellow');
    await sleep(250);
    const aMixOrange = await artistState();
    ok('색 섞기: 빨강+노랑 50% = 주황빛', aMixOrange.mixColorId === 'orange', JSON.stringify({ id: aMixOrange.mixColorId, hex: aMixOrange.mixHex }));
    // 다시 하늘빛(파랑+하양)으로 → 스텐실 눌러 채우기
    await click('art-pig-a-blue');
    await click('art-pig-b-white');
    await sleep(250);
    await click('art-fill-all-btn');
    await sleep(350);
    a2 = await artistState();
    ok('스텐실을 하늘빛·스폰지 질감으로 채움 → 색 조건 충족', a2.filledCount === 1 && a2.stencils[0].colorId === 'sky' && a2.stencils[0].texture === 'sponge' && (await page.locator('[data-testid=cond-color\\:sky]').getAttribute('data-met')) === 'true', JSON.stringify(a2.stencils[0]));
    await waitToastGone();
    await shot('14-artist-paint-step2-filled');
    // 질감 바꿔 칠하기: 물결 붓질 + 스텐실 직접 눌러 다시 채우기
    await click('art-texture-wave');
    await canvasTap(0.68, 0.52);
    const a2b = await artistState();
    ok('캔버스의 스텐실을 직접 눌러 물결 붓질로 다시 채움', a2b.stencils[0].texture === 'wave' && a2b.stencils[0].colorId === 'sky', JSON.stringify(a2b.stencils[0]));
    // 입체 클레이 파츠 올리기 (별 + 하트)
    await click('art-part-star');
    await canvasTap(0.86, 0.24);
    await click('art-part-heart');
    await canvasTap(0.2, 0.72);
    const a3 = await artistState();
    ok('입체 클레이 파츠 2개(별·하트) 캔버스에 올리기', a3.parts.length === 2 && a3.parts[0].id === 'star' && a3.parts[1].id === 'heart', JSON.stringify(a3.parts));
    ok('파츠 배치 후에도 물감 조건 유지', (await page.locator('[data-testid=cond-color\\:sky]').getAttribute('data-met')) === 'true');
    await waitToastGone();
    await shot('15-artist-paint-step2-parts');

    // ── 3단계: 액자 마감 & 서프라이즈 전시 ──
    curStage = 'artist-paint-step3';
    await click('artist-step-next-2');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 3, null, { timeout: 5000 });
    await sleep(800);
    const a4 = await artistState();
    ok('3단계: 스텐실 틀을 떼어 내고 그림 공개 · 서프라이즈 제목', a4.step === 3 && a4.filledCount === 1 && a4.surpriseTitle.length > 0, a4.surpriseTitle);
    ok('액자 나무 기본값 · 주문 조건 3가지 모두 충족', a4.frame === 'wood' && (await page.locator('[data-testid=cond-frame\\:wood]').getAttribute('data-met')) === 'true', a4.frame);
    await click('art-seal-heart');
    await sleep(300);
    await waitToastGone();
    await shot('16-artist-paint-step3-reveal');
    await click('artist-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(450);
    await shot('17-artist-paint-result-modal');
    const checksMet = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid=result-checks] li')).map((el) => el.className));
    ok('결과 모달: 주문 조건 3가지 모두 ok', checksMet.length === 3 && checksMet.every((c) => c.includes('ok')), JSON.stringify(checksMet));
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(400);
    await shot('18-artist-paint-saved');
    const dataAfterPaint = await page.evaluate(() => window.__MY_TOWN__.getData());
    const paintWork = dataAfterPaint.works.filter((w) => w.jobId === 'artist').slice(-1)[0];
    ok(
      '회화 작품이 v2 페이로드(스텐실·파츠·서프라이즈)로 저장됨',
      !!paintWork && paintWork.payload.rev === 2 && paintWork.payload.medium === 'paint' && paintWork.payload.stencils?.length === 1 && paintWork.payload.stencils[0].shape === 'cloud' && paintWork.payload.stencils[0].filled === true && paintWork.payload.stencils[0].a === 'blue' && paintWork.payload.stencils[0].b === 'white' && paintWork.payload.stencils[0].mix === 50 && paintWork.payload.stencils[0].texture === 'wave' && paintWork.payload.parts?.length === 2 && paintWork.payload.frame === 'wood' && paintWork.payload.seal === 'heart' && paintWork.payload.marks?.length === 0,
      JSON.stringify({ rev: paintWork?.payload.rev, medium: paintWork?.payload.medium, stencils: paintWork?.payload.stencils, parts: paintWork?.payload.parts?.length, title: paintWork?.title }),
    );
    ok('화실 주문 완료 집계 · 첫 주문 조건 3가지(구름·하늘빛·나무 액자)', dataAfterPaint.village.orderCounts?.artist === 1, JSON.stringify(dataAfterPaint.village.orderCounts));
    const artistMemory = (dataAfterPaint.village.memoryBook ?? []).find((e) => e.kind === 'first-work' && e.jobId === 'artist');
    ok('추억첩 화실 첫 작품 카드(스텐실 토큰)', !!artistMemory && artistMemory.work?.look === 'stencil:cloud' && (artistMemory.work?.colors ?? []).includes('sky'), JSON.stringify(artistMemory?.work));

    // ── 화실 도자기 (자유 창작) ──
    curStage = 'artist-pottery-step1';
    await click('result-interior-btn');
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 6000 });
    await sleep(350);
    await dismissPopups();
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'artist'));
    await page.waitForSelector('[data-testid=artist-screen]', { timeout: 10000 });
    await sleep(600);
    await click('artist-track-pottery');
    await sleep(600);
    const p0 = await artistState();
    ok('화실 도자기 트랙: 물레 기본 컵(높이 65 · 배 50 · 입 50)', p0.track === 'pottery' && p0.pottery.form === 'cup' && p0.step === 1 && p0.pottery.height === 0.65, JSON.stringify(p0.pottery));
    await waitToastGone();
    await shot('19-artist-pottery-step1-wheel');

    // 1단계 성형: 화병 · 높이/배/입 조절 버튼
    await click('art-form-vase');
    for (let i = 0; i < 2; i++) await click('art-belly-plus');
    for (let i = 0; i < 1; i++) await click('art-rim-minus');
    await sleep(350);
    const p1 = await artistState();
    ok('1단계 성형: 화병 · 배 불룩함 70(동그란 모양) · 입 40', p1.pottery.form === 'vase' && p1.pottery.belly === 0.7 && p1.pottery.rim === 0.4 && p1.silhouette === 'round', JSON.stringify({ form: p1.pottery.form, belly: p1.pottery.belly, rim: p1.pottery.rim, silhouette: p1.silhouette }));
    await shot('20-artist-pottery-step1-shaped');

    // 2단계: 유약 배합 & 문양
    curStage = 'artist-pottery-step2';
    await click('artist-step-next');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 2, null, { timeout: 5000 });
    await sleep(350);
    await click('art-glaze-night');
    await click('art-glaze2-pink');
    await click('art-glazestyle-gradient');
    await click('art-pattern-star');
    await sleep(450);
    const p2 = await artistState();
    ok('2단계 유약: 밤빛+분홍 물들임 · 별 문양 · 굽기 전 은하수 예고', p2.pottery.glaze === 'night' && p2.pottery.glaze2 === 'pink' && p2.pottery.glazeStyle === 'gradient' && p2.pottery.pattern === 'star' && p2.firedId === 'galaxy', JSON.stringify({ glaze: p2.pottery.glaze, glaze2: p2.pottery.glaze2, style: p2.pottery.glazeStyle, fired: p2.firedId }));
    await waitToastGone();
    await shot('21-artist-pottery-step2-glaze');

    // 3단계: 가마 굽기 반전
    curStage = 'artist-pottery-step3';
    await click('artist-step-next-2');
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().step === 3, null, { timeout: 5000 });
    await page.waitForFunction(() => window.__MT_ARTIST__.getState().kilnOpen === true, null, { timeout: 5000 });
    await sleep(650);
    const p3 = await artistState();
    ok('3단계: 가마 문이 열리며 은하수 유약으로 반전 발색', p3.step === 3 && p3.kilnOpen === true && p3.firedId === 'galaxy' && p3.firedName === '은하수 유약', JSON.stringify({ firedId: p3.firedId, firedName: p3.firedName }));
    const firedName = await page.locator('[data-testid=art-fired-name]').innerText();
    ok('가마 반전 카드 표시', firedName.includes('은하수'), firedName);
    await waitToastGone();
    await shot('22-artist-pottery-step3-kiln');
    const firedChipOn = await page.locator('[data-testid=art-fired-galaxy]').getAttribute('class');
    ok('가마 결과 칩에 은하수 유약 활성', firedChipOn.includes('on'), firedChipOn);

    await click('artist-complete-btn');
    await page.waitForSelector('[data-testid=result-modal]', { timeout: 6000 });
    await sleep(450);
    await shot('23-artist-pottery-result-modal');
    await click('save-work-btn');
    await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
    await sleep(400);
    await shot('24-artist-pottery-saved');
    const dataAfterPottery = await page.evaluate(() => window.__MY_TOWN__.getData());
    const potteryWork = dataAfterPottery.works.filter((w) => w.jobId === 'artist').slice(-1)[0];
    ok(
      '도자기 작품이 v2 페이로드(성형·유약 배합·가마 반전)로 저장됨',
      !!potteryWork && potteryWork.payload.rev === 2 && potteryWork.payload.medium === 'pottery' && potteryWork.payload.pottery?.form === 'vase' && potteryWork.payload.pottery?.glaze === 'night' && potteryWork.payload.pottery?.glaze2 === 'pink' && potteryWork.payload.pottery?.glazeStyle === 'gradient' && potteryWork.payload.pottery?.pattern === 'star' && potteryWork.payload.firedId === 'galaxy' && potteryWork.payload.firedName === '은하수 유약',
      JSON.stringify({ pottery: potteryWork?.payload.pottery, fired: potteryWork?.payload.firedName }),
    );
    const memAfter = (dataAfterPottery.village.memoryBook ?? []).filter((e) => e.jobId === 'artist').length;
    ok('추억첩·앨범에 화실 작품 누적', memAfter >= 1 && dataAfterPottery.works.filter((w) => w.jobId === 'artist').length === 2, `memory=${memAfter}`);

    // ── 앨범 → 마을 연동 확인 ──
    curStage = 'album-artist';
    await click('result-album-btn');
    await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
    await sleep(600);
    await shot('25-album-artist-works');
    const albumAll = await page.locator('[data-testid=work-grid]').innerText();
    ok('앨범: 화실 작품 2점 + 농부 작품 1점 표시', (albumAll.match(/작품/g)?.length ?? 0) >= 0 && (await page.locator('[data-testid^=work-card-]').count()) === 3, String(await page.locator('[data-testid^=work-card-]').count()));
    await click('album-tab-memory');
    await sleep(500);
    await shot('26-album-memory-book');
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage?.());
    await sleep(600);
    if (await page.locator('[data-testid=album-village-btn]').count()) {
      await click('album-village-btn');
    }
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(1200);
    await dismissPopups();
    await sleep(500);
    await shot('27-village-after');

    ok('콘솔 오류 0 · 페이지 오류 0', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 6), pageErrors: pageErrors.slice(0, 4) }));
  } catch (e) {
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(e && e.stack ? e.stack : e) });
    console.log(`  ✗ EXCEPTION at ${curStage}: ${e}`);
    await shot(`99-fail-${curStage}`);
    console.log('  console:', JSON.stringify(consoleErrors.slice(0, 6)));
    console.log('  pageErrors:', JSON.stringify(pageErrors.slice(0, 4)));
  }
  summary[cfg.key] = { checks, consoleErrors, pageErrors };
  await ctx.close();
}

for (const cfg of VIEWPORTS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
fs.writeFileSync(path.join(OUT, 'summary-mg4.json'), JSON.stringify(summary, null, 2));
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
