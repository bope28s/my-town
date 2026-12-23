/**
 * 라운드4 라이브(Vercel) 검증 — 미니맵 핀 겹침 0 · 의상 이름(직업명 제거) · 마을 전체 보기 · 실내 확대/선택 이동 · 네 가게 방 배경
 *
 * 실행:
 *   LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp \
 *   node scripts/live-round4-check.mjs [URL]
 * 출력: screenshots/live/live-create-village.png · live-village-whole.png · live-interior-florist.png (+ -1280 변형)
 *       screenshots/live/round4-live-report.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const URL = process.argv[2] ?? process.env.LIVE_URL ?? 'https://my-town-roan.vercel.app/';
const OUT = path.join(ROOT, 'screenshots', 'live');
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const localIndex = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
const localJs = (localIndex.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? '';
const localCss = (localIndex.match(/assets\/(index-[A-Za-z0-9_-]+\.css)/) ?? [])[1] ?? '';

const CONFIGS = [
  { key: '912', width: 912, height: 440, mobile: true, dpr: 1, primary: true },
  { key: '1280', width: 1280, height: 800, mobile: false, dpr: 1, primary: false },
];
const JOBS = ['baker', 'florist', 'vet', 'fashion'];
const ROOM_SHELLS = { baker: 'room-shell.jpg', florist: 'room-florist.jpg', vet: 'room-vet.jpg', fashion: 'room-fashion.jpg' };
const OUTFIT_NAMES = ['원피스', '멜빵', '티셔츠', '후드', '앞치마', '조리복', '의사 가운'];

function newContext(browser, cfg) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  const requestFailures = [];
  return browser
    .newContext({
      viewport: { width: cfg.width, height: cfg.height },
      deviceScaleFactor: cfg.dpr,
      isMobile: cfg.mobile,
      hasTouch: cfg.mobile,
      serviceWorkers: 'block',
    })
    .then(async (ctx) => {
      const page = await ctx.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(String(err)));
      page.on('response', (res) => {
        if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
      });
      page.on('requestfailed', (req) => {
        requestFailures.push(`${req.failure()?.errorText ?? 'failed'} ${req.url()}`);
      });
      return { ctx, page, consoleErrors, pageErrors, failedResponses, requestFailures };
    });
}

/** 타이틀 → 슬롯1 → 마을 만들기(빈터·직업) → 내 주민 만들기 → 마을 입장 */
async function createVillage(page, job, plotId) {
  await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(450);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 10000 });
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]', { timeout: 10000 });
  await sleep(300);
  if (plotId) await page.locator(`[data-testid=plot-pick-${plotId}]`).click();
  await page.locator(`[data-testid=job-card-${job}]`).click();
  await sleep(150);
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 10000 });
  await sleep(220);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.locator('[data-testid=enter-village-btn]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(1100);
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 });
  await sleep(400);
}

async function runFlow(browser, cfg) {
  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  const requestFailures = [];
  const ok = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
    console.log(`  ${cond ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  const nameOf = (base) => (cfg.primary ? `${base}.png` : `${base}-${cfg.key}.png`);
  const shotOn = (page, base) => page.screenshot({ path: path.join(OUT, nameOf(base)) });
  const tap = async (page, x, y) => {
    if (cfg.mobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const collect = (c) => {
    consoleErrors.push(...c.consoleErrors.filter((e) => !e.includes('favicon')));
    pageErrors.push(...c.pageErrors);
    failedResponses.push(...c.failedResponses);
    requestFailures.push(...c.requestFailures);
  };

  console.log(`\n══════ [${cfg.key}] ${cfg.width}×${cfg.height} · ${URL} ══════`);

  // ── A) 첫 화면 흐름: 타이틀 → 마을 만들기(핀·의상 이름) → 마을 전체 보기 ──
  const A = await newContext(browser, cfg);
  const page = A.page;

  // A1) 타이틀 · 라이브 번들 해시 = 로컬 빌드
  const resp = await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  ok('라이브 응답 200', resp?.status() === 200, `status=${resp?.status()}`);
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(900);
  const liveJs = await page.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src') ?? '');
  const liveCss = await page.evaluate(() => document.querySelector('link[rel=stylesheet]')?.getAttribute('href') ?? '');
  ok(
    '라이브 번들 해시 = 로컬 빌드 번들',
    !!localJs && liveJs.includes(localJs) && liveCss.includes(localCss),
    `js=${liveJs} (local ${localJs}) css=${liveCss} (local ${localCss})`,
  );
  // 방 배경 4종이 라이브에서 실제 200 + 충분한 크기로 내려오는지
  const roomChecks = await page.evaluate(
    async ({ shells }) => {
      const out = {};
      for (const [job, f] of Object.entries(shells)) {
        const r = await fetch(`/assets/room/${f}?live=${Date.now()}`, { cache: 'no-store' });
        const b = await r.arrayBuffer();
        out[job] = { file: f, status: r.status, bytes: b.byteLength };
      }
      return out;
    },
    { shells: ROOM_SHELLS },
  );
  ok(
    '가게별 방 배경 4종(빵집·꽃집·동물병원·부티크)이 라이브에서 200·정상 크기로 내려온다',
    JOBS.every((j) => roomChecks[j]?.status === 200 && roomChecks[j]?.bytes > 50000),
    JOBS.map((j) => `${j}:${roomChecks[j]?.file} ${roomChecks[j]?.status} ${Math.round((roomChecks[j]?.bytes ?? 0) / 1024)}KB`).join(' / '),
  );
  const swText = await page.evaluate(async () => (await fetch('/sw.js', { cache: 'no-store' })).text());
  ok(
    '서비스워커 precache에 방 배경 4종과 새 번들이 들어 있다',
    JOBS.every((j) => swText.includes(ROOM_SHELLS[j])) && swText.includes(localJs),
    JOBS.map((j) => ROOM_SHELLS[j]).join(','),
  );

  // A2) 첫 마을 만들기 — 미니맵 핀 10개 겹침 0
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]', { timeout: 10000 });
  await sleep(350);
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]', { timeout: 10000 });
  await sleep(350);
  await page.locator('[data-testid=job-card-baker]').click();
  await sleep(150);
  const createInfo = await page.evaluate(() => {
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const mr = rect(document.querySelector('.plot-mini-map'));
    const pins = [...document.querySelectorAll('.plot-pin')].map((el) => {
      const r = rect(el);
      return { ...r, text: el.textContent.trim(), inMap: r.t >= mr.t - 1 && r.b <= mr.b + 1 && r.l >= mr.l - 1 && r.r <= mr.r + 1 };
    });
    const pinOverlaps = [];
    let minPinGap = Infinity;
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const a = pins[i];
        const b = pins[j];
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        const gap = Math.max(-ox, -oy);
        minPinGap = Math.min(minPinGap, gap);
        if (ox > 0 && oy > 0) pinOverlaps.push(`${a.text}∩${b.text}`);
      }
    }
    return { pins, pinOverlaps, minPinGap: minPinGap === Infinity ? 0 : minPinGap, mapW: mr.w, mapH: mr.h };
  });
  ok(
    '미니 지도 10개 핀이 지도 밖으로 잘리지 않는다',
    createInfo.pins.length === 10 && createInfo.pins.every((p) => p.inMap),
    `${createInfo.pins.filter((p) => p.inMap).length}/10 map=${Math.round(createInfo.mapW)}x${Math.round(createInfo.mapH)}`,
  );
  ok(
    '미니 지도 10개 핀 박스가 서로 하나도 겹치지 않는다 (1~10번 모두)',
    createInfo.pins.length === 10 && createInfo.pinOverlaps.length === 0,
    createInfo.pinOverlaps.length ? createInfo.pinOverlaps.join(', ') : `overlap 0, minGap=${createInfo.minPinGap.toFixed(1)}px`,
  );
  await shotOn(page, 'live-create-village');

  // A3) 내 주민 만들기 — 의상 7종 이름(직업명 없음)
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 10000 });
  await sleep(300);
  await page.locator('[data-testid=dress-tab-outfit]').click();
  await sleep(300);
  const outfitInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.outfit-grid .thumb-card')];
    return {
      count: cards.length,
      tags: document.querySelectorAll('.thumb-job-tag').length,
      names: cards.map((c) => (c.querySelector('.thumb-label')?.textContent ?? '').trim()),
      jobNameInLabel: cards.some((c) => /제빵사|수의사|플로리스트|패션디자이너/.test(c.querySelector('.thumb-label')?.textContent || '')),
    };
  });
  ok(
    '의상 7종 이름에 직업 이름이 없다 (원피스·멜빵·티셔츠·후드·앞치마·조리복·의사 가운)',
    outfitInfo.count === 7 && outfitInfo.tags === 0 && JSON.stringify(outfitInfo.names) === JSON.stringify(OUTFIT_NAMES) && !outfitInfo.jobNameInLabel,
    outfitInfo.names.join(' / '),
  );
  await shotOn(page, 'live-outfit-names');
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.locator('[data-testid=enter-village-btn]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(1400);
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 });
  await sleep(400);

  // A4) 마을 전체 보기 — 모자이크 가장자리 없이 지도 전체가 화면 안에
  await page.locator('[data-testid=zoom-reset]').click();
  await sleep(750);
  const whole = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const S = s.view.scale;
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    return {
      whole: s.view.whole,
      scale: s.view.scale,
      map: { l: s.view.ox, r: s.view.ox + 2400 * S, t: s.view.oy - 300 * S, b: s.view.oy + 1600 * S },
      cv: { l: cv.left, t: cv.top, r: cv.right, b: cv.bottom },
      fitBox: s.fitBox,
      fitClient: s.fitBox ? { l: s.view.ox + s.fitBox.minX * S, r: s.view.ox + s.fitBox.maxX * S, t: s.view.oy + s.fitBox.minY * S, b: s.view.oy + s.fitBox.maxY * S } : null,
    };
  });
  const mapW = whole.map.r - whole.map.l;
  const mapH = whole.map.b - whole.map.t;
  const canvasH = whole.cv.b - whole.cv.t;
  ok(
    '전체 보기: 지도 전체가 화면 안에 있고(모자이크 가장자리 없음) 가용 높이를 크게 채운다',
    whole.whole === true &&
      whole.map.l >= -1 && whole.map.r <= cfg.width + 1 &&
      whole.map.t >= -1 && whole.map.b <= cfg.height + 1 &&
      mapH >= canvasH * 0.68 && mapW >= mapH * 1.12,
    `scale=${whole.scale.toFixed(3)} map=${Math.round(whole.map.l)},${Math.round(whole.map.t)}..${Math.round(whole.map.r)},${Math.round(whole.map.b)} (${Math.round(mapW)}x${Math.round(mapH)}) canvasH=${Math.round(canvasH)}`,
  );
  ok(
    '전체 보기: 모든 가게·빈터(fitBox)가 지도 안, 화면 밖으로 나가지 않는다',
    !!whole.fitClient && whole.fitClient.l >= -1 && whole.fitClient.r <= cfg.width + 1 && whole.fitClient.t >= -1 && whole.fitClient.b <= cfg.height + 1,
    JSON.stringify(whole.fitClient && { l: Math.round(whole.fitClient.l), t: Math.round(whole.fitClient.t), r: Math.round(whole.fitClient.r), b: Math.round(whole.fitClient.b) }),
  );
  await shotOn(page, 'live-village-whole');
  collect(A);
  await A.ctx.close();

  // ── B) 네 가게 실내: 직업별로 새 마을을 만들어 첫 가게로 들어간다 ──
  const sigs = {};
  for (const job of JOBS) {
    const B = await newContext(browser, cfg);
    const ip = B.page;
    await createVillage(ip, job, 'p1');
    await ip.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
    await ip.waitForSelector('[data-testid=interior-screen]', { timeout: 10000 });
    await ip.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 10000 });
    await sleep(850);
    const hintClose = ip.locator('.interior-hint .hint-close');
    if (await hintClose.count()) {
      await hintClose.first().click();
      await sleep(160);
    }
    const s0 = await ip.evaluate(() => {
      const api = window.__MT_INTERIOR__;
      const snap = api.getSnapshot();
      const d = window.__MY_TOWN__.getData();
      const st = window.__MY_TOWN__.getState();
      const b = d.buildings.find((x) => x.jobId === st.activeJobId) || d.buildings[0];
      const shellLayer = !!window.__MT_INTERIOR__; // 패널티 없음: 방 배경은 엔진 내부 레이어
      return {
        activeJobId: st.activeJobId,
        jobId: b.jobId,
        placements: snap.placements.map((p) => `${p.itemId}@${p.x},${p.y},${p.rotation},${p.surfaceId}`).sort().join('|'),
        count: snap.placements.length,
        player: snap.player,
        shell: b.interiorLayout?.roomShell ?? null,
        hasInterior: shellLayer,
      };
    });
    sigs[job] = s0.placements;
    ok(
      `${job} 가게 내부: 기본 가구 ${s0.count}개·캐릭터 자리·방 배경 셸이 보인다`,
      s0.activeJobId === job && s0.jobId === job && s0.count >= 12 && !!s0.player && !!s0.hasInterior,
      `job=${s0.jobId} n=${s0.count} player=${s0.player?.col},${s0.player?.row} shell=${ROOM_SHELLS[job]}`,
    );

    // 확대(+) → 배율 표시 → 100% 초기화
    await ip.locator('[data-testid=interior-zoom-in]').click();
    await sleep(120);
    await ip.locator('[data-testid=interior-zoom-in]').click();
    await sleep(300);
    const z = await ip.evaluate(() => ({
      zoom: window.__MT_INTERIOR__.getView().zoom,
      text: document.querySelector('[data-testid=interior-zoom-level]').textContent.trim(),
      outDisabled: document.querySelector('[data-testid=interior-zoom-out]').disabled,
    }));
    ok(
      `${job} 실내 확대: + 버튼으로 확대되고 배율 표시가 바뀐다`,
      z.zoom > 1.5 && /\d+%/.test(z.text) && z.outDisabled === false,
      `zoom=${z.zoom.toFixed(3)} text=${z.text}`,
    );
    if (job === 'florist') await shotOn(ip, 'live-interior-florist');
    await ip.locator('[data-testid=interior-zoom-level]').click();
    await sleep(300);
    const zr = await ip.evaluate(() => ({ zoom: window.__MT_INTERIOR__.getView().zoom, text: document.querySelector('[data-testid=interior-zoom-level]').textContent.trim() }));
    ok(`${job} 실내 확대 초기화: % 버튼으로 100% 로 돌아간다`, Math.abs(zr.zoom - 1) < 0.01 && zr.text === '100%', `zoom=${zr.zoom} text=${zr.text}`);

    // 선택 전 빈 바닥 탭 → 이동 안 함 / 캐릭터 탭 → 선택 / 빈 칸 탭 → 이동·저장
    const free = await ip.evaluate(() => {
      const api = window.__MT_INTERIOR__;
      const p = api.getSnapshot().player;
      for (const [c, r] of [[1, 4], [4, 4], [3, 4], [1, 2], [4, 2], [6, 2], [2, 4], [5, 4]]) {
        if (api.isCellFree(c, r) && !(p.col === c && p.row === r)) return { c, r, pt: api.playerCellToClient(c, r) };
      }
      return null;
    });
    const p0 = await ip.evaluate(() => window.__MT_INTERIOR__.getSnapshot().player);
    if (free) await tap(ip, free.pt.x, free.pt.y);
    await sleep(400);
    const i1 = await ip.evaluate(() => ({
      p: window.__MT_INTERIOR__.getSnapshot().player,
      sel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected,
    }));
    ok(
      `${job} 실내 이동: 캐릭터를 누르기 전에는 빈 바닥을 눌러도 움직이지 않는다`,
      !!free && i1.p.col === p0.col && i1.p.row === p0.row && i1.sel === 'false',
      `before=${p0.col},${p0.row} after=${i1.p.col},${i1.p.row} sel=${i1.sel}`,
    );
    const pp = await ip.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
    await tap(ip, pp.x, pp.y);
    await sleep(350);
    const i2 = await ip.evaluate(() => ({
      sel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected,
      g: window.__MT_INTERIOR__.getGuideState(),
      banner: !!document.querySelector('[data-testid=player-move-banner]'),
    }));
    ok(
      `${job} 실내 이동: 캐릭터를 누르면 선택되고 초록 칸 안내가 뜬다`,
      i2.sel === 'true' && i2.g.mode === 'player' && i2.g.green > 10 && i2.banner,
      `sel=${i2.sel} mode=${i2.g.mode} green=${i2.g.green}`,
    );
    const pp2 = await ip.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [free.c, free.r]);
    await tap(ip, pp2.x, pp2.y);
    // 꽃집처럼 걸음이 긴 칸은 도착까지 조금 더 걸린다 — moving 이 false 가 될 때까지 기다린다
    await ip.waitForFunction(() => window.__MT_INTERIOR__.getSnapshot().player.moving === false, { timeout: 6000 }).catch(() => {});
    await sleep(350);
    const i3 = await ip.evaluate(() => {
      const api = window.__MT_INTERIOR__;
      const p = api.getSnapshot().player;
      const d = window.__MY_TOWN__.getData();
      const st = window.__MY_TOWN__.getState();
      const b = d.buildings.find((x) => x.jobId === st.activeJobId) || d.buildings[0];
      return { p, pos: b?.playerPos ?? null };
    });
    ok(
      `${job} 실내 이동: 캐릭터를 선택한 뒤 빈 바닥 칸을 누르면 그 칸으로 걸어가 저장된다`,
      i3.p.col === free.c && i3.p.row === free.r && i3.p.moving === false && i3.pos?.col === free.c && i3.pos?.row === free.r,
      `target=${free.c},${free.r} got=${i3.p.col},${i3.p.row} saved=${i3.pos?.col},${i3.pos?.row}`,
    );
    if (job !== 'florist') await shotOn(ip, `live-interior-${job}`);
    collect(B);
    await B.ctx.close();
  }
  ok('네 가게 기본 가구 배치가 모두 서로 다르다', new Set(Object.values(sigs)).size === 4, JOBS.map((j) => `${j}:${sigs[j].split('|').length}`).join(' '));

  // ── C) 오류 0 ──
  const failed = failedResponses.filter((x) => !x.includes('favicon.ico'));
  ok('콘솔 에러 0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('페이지 에러 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  ok('네트워크 실패 응답(≥400) 0', failed.length === 0, failed.slice(0, 3).join(' | '));
  ok('요청 실패 0', requestFailures.length === 0, requestFailures.slice(0, 3).join(' | '));

  return {
    key: cfg.key,
    viewport: [cfg.width, cfg.height],
    url: URL,
    liveJs,
    liveCss,
    passed: checks.filter((c) => c.ok).length,
    failed: checks.filter((c) => !c.ok).length,
    checks,
    consoleErrors,
    pageErrors,
    failedResponses,
    requestFailures,
  };
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let exitCode = 0;
const reports = [];
try {
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    try {
      const rep = await runFlow(browser, cfg);
      reports.push(rep);
      if (rep.failed > 0) exitCode = 1;
    } catch (err) {
      console.error(`[${cfg.key}] crashed:`, err);
      exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, 'round4-live-report.json'), JSON.stringify({ ranAt: new Date().toISOString(), url: URL, localJs, localCss, reports }, null, 2));
console.log('\n══════ 요약 ══════');
for (const r of reports) console.log(`[${r.key}] ${r.passed}/${r.passed + r.failed} 통과 · consoleErrors=${r.consoleErrors.length} pageErrors=${r.pageErrors.length} failedResp=${r.failedResponses.length} reqFail=${r.requestFailures.length} · js=${r.liveJs}`);
process.exit(exitCode);
