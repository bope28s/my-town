/**
 * 라운드10(1차) 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 740×360, 844×390, 912×440, 1280×800 (+ 860×400 작곡 1단계 집중 검사)
 *  - 저장: screenshots/round10-step1/<viewport>/*.png · summary-round10.json
 *  - 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/round10_shots.mjs [ONLY=667x320]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round10-step1');
const PORT = Number(process.env.PORT ?? 4391);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, mobile: true },
  { key: '740x360', viewport: { width: 740, height: 360 }, dpr: 2, isMobile: true, mobile: true },
  { key: '844x390', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, mobile: true },
  { key: '860x400', viewport: { width: 860, height: 400 }, dpr: 2, isMobile: true, mobile: true, composerOnly: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, mobile: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

async function waitForServer(url, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(180);
  }
  return false;
}

const server = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
if (!(await waitForServer(URL))) {
  console.error('preview server did not start');
  process.exit(1);
}
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const summary = {};
// ONLY 로 일부만 다시 돌릴 때 이전 결과(다른 해상도)는 유지해 하나의 요약을 만든다
try {
  const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'summary-round10.json'), 'utf8'));
  Object.assign(summary, prev);
} catch {
  /* 이전 요약 없음 */
}

function overlaps(a, b, gap = 0) {
  return !(a.right <= b.left - gap || a.left >= b.right + gap || a.bottom <= b.top - gap || a.top >= b.bottom + gap);
}

async function runViewport(cfg) {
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
  const ctx = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, isMobile: cfg.mobile, hasTouch: cfg.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${curStage}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${curStage}] ${String(e)}`));
  const shot = async (p, name) => {
    await p.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
  };
  // 소프트웨어 WebGL 검증 환경에서 실내를 오간 직후 가게 텍스처가 검게 보이는 일시 현상(라운드9에서도 발생)을
  // 화면에 보이는 밝기로 감지해, 확대↔복귀를 살짝 흔들어 텍스처를 다시 올리게 한다
  const villageDarkRatio = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid=village-canvas] canvas');
    if (!c) return 1;
    const t = document.createElement('canvas');
    t.width = 160;
    t.height = Math.max(1, Math.round((160 * c.height) / c.width));
    const x = t.getContext('2d');
    x.drawImage(c, 0, 0, t.width, t.height);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 24) dark++;
    return dark / (d.length / 4);
  });
  const healVillage = async () => {
    let nudged = false;
    for (let i = 0; i < 8; i++) {
      const r = await villageDarkRatio();
      if (r < 0.006) return { ratio: r, nudged };
      nudged = true;
      await page.evaluate(() => window.__MT_VILLAGE__.zoomBy(1.03));
      await sleep(280);
      await page.evaluate(() => window.__MT_VILLAGE__.zoomBy(1 / 1.03));
      await sleep(420);
    }
    return { ratio: await villageDarkRatio(), nudged };
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const vsnap = () => page.evaluate(() => window.__MT_VILLAGE__.getSnapshot());

  const composerStep1Check = async (p) => {
    curStage = 'composer-step1';
    const moodInfo = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('[data-testid^=composer-mood-]')].filter((el) => el.tagName === 'BUTTON').map((el) => el.getAttribute('data-testid'));
      const out = [];
      for (const id of ids) {
        const el = document.querySelector(`[data-testid=${id}]`);
        const b = el.getBoundingClientRect();
        const cx = b.left + b.width / 2;
        const cy = b.top + b.height / 2;
        const top = document.elementFromPoint(cx, cy);
        out.push({ id, cx, cy, hit: !!top && (top === el || el.contains(top) || top.closest(`[data-testid=${id}]`) === el), top: top ? (top.getAttribute('data-testid') || top.className) : null, topInView: b.top >= 0 && b.bottom <= innerHeight });
      }
      return out;
    });
    const allHit = moodInfo.length >= 3 && moodInfo.every((m) => m.hit && m.topInView);
    ok('작곡 1단계: 분위기 버튼(반짝이는 등) 모두 중앙을 그대로 누를 수 있고 화면 안에 있다', allHit, JSON.stringify(moodInfo.map((m) => ({ id: m.id, hit: m.hit, top: m.topInView }))));
    // 실제 선택 변경 — '반짝이는' 버튼 중앙 클릭
    const sp = moodInfo.find((m) => m.id === 'composer-mood-sparkly') ?? moodInfo[0];
    if (sp) {
      await p.mouse.click(sp.cx, sp.cy);
      await sleep(250);
    }
    const after = await p.evaluate(() => ({ mood: document.querySelector('[data-testid=composer-screen]')?.getAttribute('data-mood'), step: document.querySelector('[data-testid=composer-screen]')?.getAttribute('data-step') }));
    ok('작곡 1단계: 분위기 버튼 중앙 클릭으로 실제 분위기가 바뀐다(반짝이는)', after.mood === 'sparkly' && after.step === '1', JSON.stringify(after));
    // 필수 조건: 목록이 보이거나 압축 요약이 보인다
    const cond = await p.evaluate(() => {
      const list = document.querySelector('.composer-screen .order-panel .cond-list');
      const listVisible = !!list && getComputedStyle(list).display !== 'none' && list.getBoundingClientRect().height > 8;
      const compact = document.querySelector('[data-testid=composer-cond-compact]');
      const cvis = !!compact && getComputedStyle(compact).display !== 'none' && compact.getBoundingClientRect().height > 8;
      return { listVisible, compactVisible: cvis, compactText: compact?.textContent ?? '', compactRect: compact ? compact.getBoundingClientRect().toJSON() : null };
    });
    ok('화실·음악실 필수 조건이 사라지지 않는다(조건 목록 또는 한 줄 요약+진행도)', cond.listVisible || cond.compactVisible, JSON.stringify({ list: cond.listVisible, compact: cond.compactVisible, text: cond.compactText.trim() }));
    if (cond.compactVisible) {
      const hasSummary = /·/.test(cond.compactText) && /\d\/\d/.test(cond.compactText);
      ok('작은 주문 카드 요약: "반짝이는 분위기 · 음표 4개" 식 한 줄 요약 + 진행도(했어요/전체)', hasSummary, cond.compactText.trim());
      await p.click('[data-testid=composer-cond-compact]');
      await sleep(300);
      const modal = await p.evaluate(() => {
        const m = document.querySelector('[data-testid=composer-cond-detail]');
        return m ? { visible: true, items: m.querySelectorAll('[data-testid^=composer-cond-detail-]').length, text: m.textContent.slice(0, 80) } : { visible: false, items: 0, text: '' };
      });
      ok('요약을 탭하면 조건 상세 목록이 열린다(항목 2개 이상)', modal.visible && modal.items >= 2, JSON.stringify(modal));
      await shot(p, '04-composer-cond-detail');
      await p.click('[data-testid=composer-cond-detail-close]').catch(() => {});
      await sleep(250);
    }
    await shot(p, '03-composer-step1');
  };

  try {
    // ── 1) 타이틀 → 빈 마을 시작 ──
    curStage = 'boot';
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(300);
    await page.click('[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(150);
    await page.click('[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(150);
    await page.locator('[data-testid=village-name-input]').fill('라운드10 마을').catch(() => {});
    await page.click('[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(150);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await page.click('[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(800);
    for (let i = 0; i < 3; i++) if (await page.isVisible('[data-testid=growth-celebration-ok]').catch(() => false)) { await page.click('[data-testid=growth-celebration-ok]'); await sleep(200); }

    curStage = 'empty-village';
    const emptyInfo = await page.evaluate(() => ({
      goalText: document.querySelector('[data-testid=growth-goal]')?.textContent ?? '',
      goalEmpty: document.querySelector('[data-testid=growth-goal]')?.getAttribute('data-empty'),
      hintVisible: !!document.querySelector('[data-testid=village-hint-wrap]'),
    }));
    ok('빈 마을 첫 가게 안내는 한 곳(상단 행동 버튼)만 — 같은 문구의 하단 힌트 없음', emptyInfo.goalEmpty === 'true' && emptyInfo.goalText.includes('빈터를 눌러 첫 가게를 지어 봐') && !emptyInfo.hintVisible, JSON.stringify(emptyInfo));
    await shot(page, '01-empty-village');

    if (cfg.composerOnly) {
      // 860×400: 작곡 1단계 집중 검사만
      await page.evaluate(async () => {
        const g = window.__MY_TOWN__.getState();
        await g._saveNow({ ...g.data, village: { ...g.data.village, coins: 5000 } });
        window.__MY_TOWN__.getState().openBuildShop('p7');
        window.__MY_TOWN__.getState().beginBuildShop('composer', '별빛 음악실');
        await window.__MY_TOWN__.getState().confirmBuildShop();
        await new Promise((r) => setTimeout(r, 300));
        for (let i = 0; i < 3; i++) {
          const okb = document.querySelector('[data-testid=growth-celebration-ok]');
          if (okb) { okb.click(); await new Promise((r) => setTimeout(r, 120)); }
        }
        await window.__MY_TOWN__.getState().openBaker('order', null, 'composer');
      });
      await page.waitForSelector('[data-testid=composer-screen]', { timeout: 8000 });
      await sleep(700);
      await composerStep1Check(page);
    } else {
      // ── 2) 가게 4곳 짓고(코인은 검증용으로 채움) 성장 Lv.4 풍경까지 확인 ──
      curStage = 'build-shops';
      await page.evaluate(async () => {
        const g = window.__MY_TOWN__.getState();
        await g._saveNow({ ...g.data, village: { ...g.data.village, coins: 5000 } });
        for (const [pid, job, name] of [['p2', 'florist', '꽃송이 꽃집'], ['p6', 'artist', '알록 화실'], ['p8', 'farmer', '햇살 농장'], ['p7', 'composer', '별빛 음악실']]) {
          if (window.__MY_TOWN__.getData().buildings.some((b) => b.jobId === job)) continue;
          window.__MY_TOWN__.getState().openBuildShop(pid);
          window.__MY_TOWN__.getState().beginBuildShop(job, name);
          await window.__MY_TOWN__.getState().confirmBuildShop();
          await new Promise((r) => setTimeout(r, 160));
        }
        // 성장 Lv.4(11점 이상)를 위해 완료한 소식 기록을 채워 풍경 6종을 모두 연다
        const d = window.__MY_TOWN__.getData();
        await window.__MY_TOWN__.getState()._saveNow({ ...d, village: { ...d.village, completedEvents: Array.from({ length: 12 }, (_, i) => ({ id: 'r10-e' + i, title: '검증 소식', doneDay: 1 })) } });
        for (let i = 0; i < 4; i++) {
          const okb = document.querySelector('[data-testid=growth-celebration-ok]');
          if (okb) { okb.click(); await new Promise((r) => setTimeout(r, 120)); }
        }
      });
      await sleep(1200);
      await page.waitForSelector('[data-testid=village-screen]');
      await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
      await sleep(600);
      const growth = await page.evaluate(() => {
        const sn = window.__MT_VILLAGE__.getSnapshot();
        const labels = (sn.depthOrder ?? []).filter((l) => l.startsWith('growth-'));
        return { labels, points: window.__MY_TOWN__.getData().village ? null : null };
      });
      ok('마을 성장 3D 클레이 풍경 6종이 모두 배치된다(분수·꽃화단2·노점·가로등3·무대·배너2)', growth.labels.length >= 10 && growth.labels.some((l) => l.includes('fountain')) && growth.labels.some((l) => l.includes('flowerbed')) && growth.labels.some((l) => l.includes('stall')) && growth.labels.some((l) => l.includes('stage')) && growth.labels.some((l) => l.includes('banner')), JSON.stringify(growth.labels));

      // ── 3) 가게 클릭 → 문 앞 걷기 → 입장 확인 바(겹침 검사) ──
      curStage = 'enter-confirm';
      // HUD 아래 보이는 영역 한가운데에 꽃집(p2: 690,345)이 오도록 카메라를 맞춘다(작은 화면은 기본 보기가 전체 보기라 확대 필요)
      await page.evaluate(() => {
        const v = window.__MT_VILLAGE__.getSnapshot().view;
        const ins = v.insets || { top: 0, bottom: 0 };
        const S = Math.min(0.9, Math.max(0.3, v.fitScale * 1.9));
        const targetY = ins.top + (v.vh - ins.top - ins.bottom) / 2;
        const ly = 255 - (targetY - v.vh / 2) / S;
        window.__MT_VILLAGE__.centerOn(690, ly, S);
      });
      // 카메라 비행이 끝날 때까지 기다린다
      for (let i = 0; i < 60; i++) {
        const s = await vsnap();
        if (!s.view.flying) break;
        await sleep(60);
      }
      await sleep(300);
      const bpt = await page.evaluate(() => window.__MT_VILLAGE__.getBuildingClientPoint('florist'));
      await page.mouse.click(bpt.x, bpt.y);
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        const s = await vsnap();
        if (!s.playerWalk.moving && (await page.isVisible('[data-testid=village-enter-confirm]').catch(() => false))) break;
        await sleep(60);
      }
      const confVisible = await page.isVisible('[data-testid=village-enter-confirm]').catch(() => false);
      if (confVisible) {
        const geo = await page.evaluate(() => {
          const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
          return { confirm: r('[data-testid=village-enter-confirm]'), hint: r('[data-testid=village-hint-wrap]'), controls: r('.map-controls'), help: r('.map-help'), vw: innerWidth, vh: innerHeight };
        });
        const noOverlapControls = !geo.confirm || !geo.controls || !overlaps(geo.confirm, geo.controls, 2);
        ok('입장 확인 바가 하단 힌트 알약·줌/전체보기/건물옮기기 버튼과 겹치지 않는다', !!geo.confirm && noOverlapControls && !geo.hint, JSON.stringify({ confirm: geo.confirm && { t: Math.round(geo.confirm.top), b: Math.round(geo.confirm.bottom) }, controlsTop: geo.controls && Math.round(geo.controls.top), hint: !!geo.hint }));
        await shot(page, '02-village-enter-confirm');
        await page.click('[data-testid=village-enter-no]').catch(() => {});
        await sleep(250);
      } else {
        ok('입장 확인 바가 하단 힌트 알약·줌 버튼과 겹치지 않는다', false, '확인 바가 뜨지 않음');
      }

      // ── 4) 작곡 1단계: 분위기 버튼 클릭 + 조건 요약 ──
      await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('order', null, 'composer'); });
      await page.waitForSelector('[data-testid=composer-screen]', { timeout: 8000 });
      await sleep(700);
      await composerStep1Check(page);
      await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
      await sleep(300);

      // ── 5) 실내 크루 말풍선: 꽃집·화실·농장·음악실 공통 비겹침(또는 생략 + 상단 부탁 카드) ──
      curStage = 'crew-bubble';
      for (const job of ['florist', 'artist', 'farmer', 'composer']) {
        await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
        await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
        await sleep(1100);
        const info = await page.evaluate(() => {
          const sn = window.__MT_INTERIOR__?.getSnapshot?.() ?? {};
          const crew = sn.crew ?? null;
          const bub = crew?.bubbleClient ?? null;
          const els = [...document.querySelectorAll('.interior-stage .stage-tools, .interior-stage [data-testid=growth-goal], .interior-stage [data-testid=interior-event-banner], .interior-stage .interior-hint, .interior-stage .interior-zoom')].filter((el) => { const cs = getComputedStyle(el); const b = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 2 && b.height > 2; }).map((el) => { const b = el.getBoundingClientRect(); return { cls: (el.className || '').toString().slice(0, 24), left: b.left, top: b.top, right: b.right, bottom: b.bottom }; });
          const banner = document.querySelector('[data-testid=interior-event-banner]');
          return { hasCrew: !!crew, bubble: bub ? { left: bub.left, top: bub.top, right: bub.left + bub.width, bottom: bub.top + bub.height } : null, els, bannerText: banner?.textContent ?? '' };
        });
        let pass = false;
        let detail = '';
        if (!info.hasCrew) { pass = true; detail = 'no crew'; }
        else if (!info.bubble) { pass = info.bannerText.length > 0; detail = `bubble omitted · banner ${info.bannerText.length}ch`; }
        else {
          const hits = info.els.filter((o) => overlaps(info.bubble, o, 1));
          pass = hits.length === 0;
          detail = `bubble ${Math.round(info.bubble.left)},${Math.round(info.bubble.top)} ${Math.round(info.bubble.right - info.bubble.left)}x${Math.round(info.bubble.bottom - info.bubble.top)} · overlaps=${JSON.stringify(hits.map((h) => h.cls))}`;
        }
        ok(`${job} 실내 크루 말풍선이 도구 막대·직업 목표·부탁 카드·안내·줌과 겹치지 않는다(자리 없으면 생략)`, pass, detail);
        if (job === 'composer' || (cfg.key === '667x320' && job === 'farmer')) await shot(page, `05-interior-${job}`);
        await page.evaluate(() => window.__MY_TOWN__.getState().leaveInterior());
        await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
        await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
        await sleep(500);
      }

      // ── 6) 보고 대기 부탁이 있으면 마을 안내가 "OO에 가서 보상을 받자!" 우선 ──
      curStage = 'ready-hint';
      const readyInfo = await page.evaluate(async () => {
        const g = window.__MY_TOWN__.getState();
        const d = window.__MY_TOWN__.getData();
        const events = d.village.villageEvents?.events ?? [];
        const main = events.find((e) => e.scope === 'main' && (e.status === 'available' || e.status === 'active'));
        if (!main) return { ok: false, why: 'no main event' };
        let data = d;
        let evId = main.eventId;
        if (main.status === 'available') {
          await g.acceptQuest(evId);
          await new Promise((r) => setTimeout(r, 200));
        }
        // 단계마다 그 가게 종류의 작품을 하나씩 넣어 전달 → 보고 대기까지
        for (let i = 0; i < 4; i++) {
          data = window.__MY_TOWN__.getData();
          const ev = (data.village.villageEvents?.events ?? []).find((e) => e.eventId === evId);
          if (!ev || ev.status === 'ready_to_report' || ev.status === 'done') break;
          const step = ev.steps?.[ev.step ?? 0];
          if (!step) break;
          const kind = step.acceptKind ?? step.jobId;
          const work = { id: `w-r10-${i}-${Date.now()}`, villageId: data.village.id, jobId: kind, type: kind, title: '라운드10 검증 작품', payload: { kind }, createdAt: Date.now(), updatedAt: Date.now(), version: 1 };
          const cur = window.__MY_TOWN__.getState();
          await cur._saveNow({ ...data, works: [...data.works, work] });
          await new Promise((r) => setTimeout(r, 150));
          await window.__MY_TOWN__.getState().joinEventWithWork(evId, work.id);
          await new Promise((r) => setTimeout(r, 200));
        }
        return { ok: true, evId };
      });
      await sleep(700);
      await healVillage();
      // 작은 화면은 기본 보기가 곧 전체 보기라 안내 배너가 숨는다 — 한 번 확대해 안내를 띄운다
      for (let i = 0; i < 3; i++) {
        if (await page.isVisible('[data-testid=village-hint]').catch(() => false)) break;
        await page.click('[data-testid=zoom-in]').catch(() => {});
        await sleep(350);
      }
      await sleep(400);
      const hint = await page.evaluate(() => ({ text: document.querySelector('[data-testid=village-hint]')?.textContent ?? '', kind: document.querySelector('[data-testid=village-hint]')?.getAttribute('data-hint-kind') }));
      ok('보고 대기 부탁이 있으면 마을 안내가 "OO에 가서 보상을 받자!"를 먼저 보여 준다', readyInfo.ok && hint.text.includes('보상을 받자') && hint.kind === 'ready_report', JSON.stringify({ ready: readyInfo, hint }));
      await shot(page, '06-village-ready-hint');

      // ── 7) 퀘스트 수첩 설명 줄바꿈(아이콘·문단 분리) ──
      curStage = 'notebook';
      await page.click('[data-testid=open-news]');
      await page.waitForSelector('[data-testid=news-board]');
      await sleep(300);
      const nb = await page.evaluate(() => {
        const lead = document.querySelector('.news-lead');
        const txt = document.querySelector('.news-lead-text');
        if (!lead || !txt) return { ok: false };
        const lr = lead.getBoundingClientRect();
        const tr = txt.getBoundingClientRect();
        return { ok: true, hasTextSpan: true, singleColumn: tr.left > lr.left && tr.right <= lr.right + 1 && tr.height > 10, display: getComputedStyle(txt).display, lines: Math.round(tr.height / parseFloat(getComputedStyle(txt).lineHeight || '18')) };
      });
      ok('수첩 설명: 아이콘과 문단(span)을 분리해 굵은 단어가 따로 줄바꿈되지 않는다', nb.ok && nb.singleColumn, JSON.stringify(nb));
      await shot(page, '07-quest-notebook');
      await page.click('[data-testid=news-close-btn]').catch(() => {});
      await sleep(250);

      // ── 8) 전체 보기: 하단 챕터/부지가 잘리지 않음 + 한 단계 더 줌아웃 불가(최소 줌 고정) ──
      curStage = 'whole-view';
      await page.click('[data-testid=zoom-reset]');
      await sleep(1200);
      const whole = await page.evaluate(() => {
        const api = window.__MT_VILLAGE__;
        const sn = api.getSnapshot();
        const v = sn.view;
        const hr = document.querySelector('[data-testid=village-canvas]')?.getBoundingClientRect() ?? { top: 0, left: 0, width: innerWidth, height: innerHeight };
        const ctrl = document.querySelector('.map-controls')?.getBoundingClientRect() ?? null;
        const plotClient = (pid) => { const p = sn.plots.points.find((x) => x.plotId === pid) ?? sn.buildings?.find((b) => b.plotId === pid); if (!p) return null; return { cx: hr.left + v.ox + p.x * v.scale, cy: hr.top + v.oy + p.y * v.scale }; };
        const bottoms = ['p8', 'p9', 'p10'].map((pid) => ({ pid, ...plotClient(pid) }));
        const plotBottomExtent = 40 * v.scale;
        return { scale: v.scale, fitScale: v.fitScale, whole: v.whole, vh: v.vh, vw: v.vw, hostTop: hr.top, hostH: hr.height, ctrlTop: ctrl ? ctrl.top : null, ctrlLeft: ctrl ? ctrl.left : null, fitBox: sn.fitBox, bottoms, plotBottomExtent };
      });
      const bottomInside = whole.bottoms.every((b) => {
        if (!b) return false;
        const bottom = b.cy + whole.plotBottomExtent;
        const underControls = whole.ctrlTop !== null && whole.ctrlLeft !== null && b.cx >= whole.ctrlLeft - 6;
        return bottom <= whole.hostTop + whole.hostH - 2 && (!underControls || bottom <= whole.ctrlTop - 2);
      });
      ok('전체 보기: 하단 챕터(p8·p9·p10) 부지가 화면 밖/하단 버튼 뒤로 잘리지 않는다', Math.abs(whole.scale - whole.fitScale) < 1e-6 && bottomInside, JSON.stringify({ scale: +whole.scale.toFixed(4), ctrlTop: whole.ctrlTop && Math.round(whole.ctrlTop), hostBottom: Math.round(whole.hostTop + whole.hostH), bottoms: whole.bottoms.map((b) => ({ pid: b.pid, y: Math.round(b.cy), x: Math.round(b.cx) })) }));
      const beforeZoom = whole.scale;
      for (let i = 0; i < 3; i++) { await page.click('[data-testid=zoom-out]').catch(() => {}); await sleep(180); }
      await sleep(600);
      const afterZoom = await page.evaluate(() => { const v = window.__MT_VILLAGE__.getSnapshot().view; return { scale: v.scale, fitScale: v.fitScale, whole: v.whole }; });
      ok('한 단계 더 줌아웃해도 최소 줌(전체 보기) 아래로 내려가지 않는다 — 지도 밖 배경 띠가 더 드러나지 않음', afterZoom.scale >= afterZoom.fitScale - 1e-6 && Math.abs(afterZoom.scale - beforeZoom) < 1e-6, JSON.stringify(afterZoom));
      await page.click('[data-testid=zoom-reset]');
      await sleep(1000);
      const heal08 = await healVillage();
      if (heal08.nudged) {
        await page.click('[data-testid=zoom-reset]');
        await sleep(1000);
        await healVillage();
        await page.click('[data-testid=zoom-reset]');
        await sleep(900);
      }
      await shot(page, '08-village-whole');

      // ── 9) 건물 옮기기 전용 표시(배치 모드) ──
      curStage = 'layout-mode';
      await page.click('[data-testid=layout-mode-btn]');
      await sleep(600);
      const layout = await page.evaluate(() => { const sn = window.__MT_VILLAGE__.getSnapshot(); return { active: sn.layout?.active, movable: sn.layout?.movablePlotIds?.length ?? 0, banner: !!document.querySelector('[data-testid=layout-banner]') }; });
      ok('건물 옮기기 모드에서만 배치 표시(초록 링·안내 배너·옮길 부지 목록)가 나타난다', layout.active && layout.banner && layout.movable >= 4, JSON.stringify(layout));
      await shot(page, '09-layout-mode');
      await page.click('[data-testid=layout-done-btn]');
      await sleep(400);
      const layoutOff = await page.evaluate(() => ({ active: window.__MT_VILLAGE__.getSnapshot().layout?.active, banner: !!document.querySelector('[data-testid=layout-banner]') }));
      ok('배치 완료를 누르면 배치 표시가 사라진다', !layoutOff.active && !layoutOff.banner, JSON.stringify(layoutOff));
    }

    ok('콘솔·페이지 오류 없음', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ consoleErrors: consoleErrors.slice(0, 3), pageErrors: pageErrors.slice(0, 3) }));
  } catch (err) {
    ok(`스크립트 실행 오류(${curStage})`, false, String(err && err.message ? err.message : err).slice(0, 300));
    await shot(page, `error-${curStage}`).catch(() => {});
  }
  summary[cfg.key] = checks;
  await ctx.close();
  return checks;
}

for (const cfg of CONFIGS) {
  if (ONLY && !ONLY.includes(cfg.key)) continue;
  await runViewport(cfg);
}
await browser.close();
try { server.kill(); } catch { /* noop */ }

let total = 0;
let failed = 0;
for (const [k, list] of Object.entries(summary)) {
  total += list.length;
  failed += list.filter((c) => !c.ok).length;
  console.log(`${k}: ${list.filter((c) => c.ok).length}/${list.length}`);
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'summary-round10.json'), JSON.stringify(summary, null, 1));
console.log(`\nTOTAL ${total - failed}/${total} passed`);
process.exit(failed > 0 ? 2 : 0);
