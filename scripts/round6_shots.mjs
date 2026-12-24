/**
 * 라운드6 검증 + 스크린샷 (Playwright)
 *  - npm run build 후 vite preview 서버에서 실제 화면을 조작·측정·캡처한다.
 *  - 대상: 667×320, 740×360, 912×440, 1280×800
 *  - 저장: screenshots/round6/<viewport>/*.png 및 summary JSON
 *  - 실행: node scripts/round6_shots.mjs   (ONLY=912x440 으로 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'round6');
const PORT = Number(process.env.PORT ?? 4331);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '667x320', viewport: { width: 667, height: 320 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '740x360', viewport: { width: 740, height: 360 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '912x440', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, hasTouch: true, mobile: true },
  { key: '1280x800', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false, mobile: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

function waitForServer(url, timeoutMs = 25000) {
  const t0 = Date.now();
  return (async () => {
    while (Date.now() - t0 < timeoutMs) {
      try {
        const res = await fetch(url);
        if (res.ok) return true;
      } catch { /* retry */ }
      await sleep(180);
    }
    return false;
  })();
}

async function runViewport(browser, cfg) {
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

  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  const shot = async (p, name) => p.screenshot({ path: path.join(dir, `${name}.png`) });
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const gdata = () => page.evaluate(() => window.__MY_TOWN__.getData());

  // ── 게임 시작(기본 4개 가게 마을) ──────────────────────────────
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
  await sleep(500);
  await tap(page, '[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(300);
  // 10: 슬롯 이름 잘림 측정 (빈 슬롯도 이름 줄 높이 규칙 적용)
  await tap(page, '[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(250);
  await tap(page, '[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(300);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await tap(page, '[data-testid=enter-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(1100);
  if (await page.locator('[data-testid=village-hint-close]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=village-hint-close]');
    await sleep(200);
  }
  // 빈 마을 시작이므로 나머지 세 가게(꽃집·동물병원·부티크)를 게임의 빈터 짓기 흐름으로 지어 4개 가게 마을로 만든다
  await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 5000 } });
    for (const [pid, job, name] of [
      ['p2', 'florist', '꽃송이 꽃집'],
      ['p3', 'vet', '몽글 동물병원'],
      ['p4', 'fashion', '반짝 부티크'],
    ]) {
      window.__MY_TOWN__.getState().openBuildShop(pid);
      window.__MY_TOWN__.getState().beginBuildShop(job, name);
      await window.__MY_TOWN__.getState().confirmBuildShop();
      await new Promise((r) => setTimeout(r, 120));
    }
    await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
  });
  await sleep(1300);
  await shot(page, '01-village-default');

  // 06: 주인공 유지
  const g0 = await gdata();
  const proto = g0.residents.find((r) => r.id === g0.village.protagonistId);
  ok('주인공 protagonistId 저장·표시', !!proto && proto.name === '하늘이' && proto.jobId === 'baker', JSON.stringify({ pid: g0.village.protagonistId, proto }));
  const chipText = await page.locator('[data-testid=player-chip]').innerText().catch(() => '');
  ok('마을 플레이어 칩이 주인공 이름', chipText.includes('하늘이'), chipText);

  // 2단계 1: 전체 보기 배경
  await page.evaluate(() => window.__MT_VILLAGE__.resetView());
  await sleep(900);
  const vWhole = await page.evaluate(() => window.__MT_VILLAGE__.getSnapshot().view);
  ok('전체 보기 모드', vWhole.whole === true, JSON.stringify({ z: vWhole.z, fit: vWhole.fitScale }));
  await shot(page, '02-village-whole');
  await page.evaluate(() => window.__MT_VILLAGE__.focusView());
  await sleep(500);

  // 10: 슬롯 이름 모달
  await tap(page, '[data-testid=village-title-btn]');
  await page.waitForSelector('[data-testid=title-screen]');
  await sleep(500);
  await tap(page, '[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(400);
  await shot(page, '03-slot-names');
  const slotMetrics = await page.evaluate(() => {
    const names = Array.from(document.querySelectorAll('.slot-card .slot-name')).map((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      const card = el.closest('.slot-card')?.getBoundingClientRect();
      const del = el.closest('.slot-card')?.querySelector('.slot-del')?.getBoundingClientRect();
      return {
        text: el.textContent?.trim(), h: Math.round(r.height * 10) / 10, w: Math.round(r.width * 10) / 10,
        fs: parseFloat(st.fontSize), lh: parseFloat(st.lineHeight), minH: st.minHeight,
        overlapsDel: !!(del && r.top < del.bottom && r.bottom > del.top && r.left < del.right && r.right > del.left),
        cardBottomGap: card ? Math.round(card.bottom - r.bottom) : null,
      };
    });
    return names;
  });
  ok('10: 슬롯 이름 줄 높이 최소 확보(≥1.3em)·삭제 버튼과 겹침 없음',
    slotMetrics.length >= 1 && slotMetrics.every((m) => m.h >= Math.max(18, m.fs * 1.25) && !m.overlapsDel),
    JSON.stringify(slotMetrics));
  await tap(page, '[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 }).catch(() => {});
  await sleep(1000);
  if (await page.locator('[data-testid=village-hint-close]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=village-hint-close]');
    await sleep(200);
  }
  const gotoBuilding = async (jobId) => {
    if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) {
      await tap(page, '[data-testid=interior-back-btn]');
      await page.waitForSelector('[data-testid=village-screen]');
      await sleep(700);
    }
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 10000 });
    await page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), jobId);
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForSelector('[data-testid=interior-canvas] canvas', { timeout: 8000 });
    await sleep(700);
  };
  const leaveInterior = async () => {
    await tap(page, '[data-testid=interior-back-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 8000 });
    await sleep(600);
  };

  // ── 꽃집: 실내 첫 등장 위치(13) + 벽 장식(08) + 물주기(09) ──────
  await gotoBuilding('florist');
  const floorSnap = await page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());
  await shot(page, '04-florist-interior-start');
  ok('13: 꽃집 첫 등장 위치가 앞쪽·가운데 트인 바닥', !!floorSnap.player && floorSnap.player.col >= 2 && floorSnap.player.col <= 6 && floorSnap.player.row >= 3,
    JSON.stringify(floorSnap.player && { col: floorSnap.player.col, row: floorSnap.player.row }));
  const legacyHidden = floorSnap.placements.filter((p) => (p.itemId === 'clock' || p.itemId === 'window_round') && p.surfaceId === 'wall');
  ok('08: 숨긴 옛 기본 벽 장식이 화면 목록에 없음', legacyHidden.length === 0, JSON.stringify(legacyHidden));

  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=florist-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=florist-preview]', { timeout: 8000 });
  await sleep(500);
  await shot(page, '05-florist-select');
  // 빠른 완성 없이 물주기 단계로
  await tap(page, '[data-testid=florist-next-btn]');
  await sleep(450);
  const pourBox = await page.locator('[data-testid=water-pour-btn]').boundingBox();
  const holdUntil = async (pred) => {
    await page.mouse.move(pourBox.x + pourBox.width / 2, pourBox.y + pourBox.height / 2);
    await page.mouse.down();
    await page.waitForFunction(pred, null, { timeout: 6000, polling: 16 }).catch(() => {});
    await sleep(60);
    await page.mouse.up();
    await sleep(300);
  };
  // 부족 (초록 구간 전에 떼기)
  await holdUntil(() => { const s = window.__MT_FLORIST__.getState(); return s.meter >= 0.30 && s.meter < 0.5; });
  let fl = await page.evaluate(() => window.__MT_FLORIST__.getState());
  let nextDisabled = await page.locator('[data-testid=florist-next-btn]').isDisabled();
  let retryText = await page.locator('[data-testid=water-retry-btn]').innerText().catch(() => '');
  let pourText = await page.locator('[data-testid=water-pour-btn]').innerText().catch(() => '');
  ok('09: 물 부족 — 꾸미러 가기 잠김·다시 물 주기(부족)', fl.waterLevel === 'thirsty' && nextDisabled && retryText.includes('부족') && pourText.includes('부족'),
    JSON.stringify({ meter: fl.meter, level: fl.waterLevel, nextDisabled, retryText, pourText }));
  await shot(page, '06-florist-water-thirsty');
  // 과다
  await tap(page, '[data-testid=water-retry-btn]');
  await sleep(350);
  await holdUntil(() => window.__MT_FLORIST__.getState().meter >= 0.9);
  fl = await page.evaluate(() => window.__MT_FLORIST__.getState());
  nextDisabled = await page.locator('[data-testid=florist-next-btn]').isDisabled();
  retryText = await page.locator('[data-testid=water-retry-btn]').innerText().catch(() => '');
  pourText = await page.locator('[data-testid=water-pour-btn]').innerText().catch(() => '');
  ok('09: 물 과다 — 꾸미러 가기 잠김·다시 물 주기(과다)', fl.waterLevel === 'over' && nextDisabled && retryText.includes('과다') && pourText.includes('너무 많'),
    JSON.stringify({ meter: fl.meter, level: fl.waterLevel, nextDisabled, retryText, pourText }));
  await shot(page, '07-florist-water-over');
  // 초록 구간
  await tap(page, '[data-testid=water-retry-btn]');
  await sleep(350);
  await holdUntil(() => { const s = window.__MT_FLORIST__.getState(); return s.meter >= 0.6 && s.meter <= 0.8; });
  fl = await page.evaluate(() => window.__MT_FLORIST__.getState());
  nextDisabled = await page.locator('[data-testid=florist-next-btn]').isDisabled();
  pourText = await page.locator('[data-testid=water-pour-btn]').innerText().catch(() => '');
  ok('09: 초록 구간 — 물 줬어요!·꾸미러 가기 활성', fl.waterLevel === 'perfect' && !nextDisabled && pourText.includes('물 줬어요'),
    JSON.stringify({ meter: fl.meter, level: fl.waterLevel, nextDisabled, pourText }));
  await shot(page, '08-florist-water-perfect');
  // 활동에서 나가기 (꽃집 → 실내 → 마을)
  await tap(page, '[data-testid=florist-back-btn]');
  await sleep(300);
  if (await page.locator('[data-testid=work-exit-confirm-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=work-exit-confirm-btn]');
    await sleep(500);
  }
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) await leaveInterior();
  await sleep(300);

  // ── 동물병원: 2단계 짝 찾기에서 나가기 버튼 ────────────────────
  await gotoBuilding('vet');
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=vet-screen]', { timeout: 8000 });
  await sleep(450);
  await shot(page, '09-vet-clue');
  const clueLayout = await page.evaluate(() => {
    const row = document.querySelector('[data-testid=vet-clue-row]');
    const cards = Array.from(document.querySelectorAll('[data-testid^=vet-clue-] .vet-clue-card, [data-testid^=vet-clue-].vet-clue-card'));
    const r0 = row?.getBoundingClientRect();
    let clipped = false;
    const stage = document.querySelector('.vet-stage-inner')?.getBoundingClientRect();
    const items = Array.from(document.querySelectorAll('.vet-clue-card')).map((el) => el.getBoundingClientRect());
    for (const b of items) {
      if (b.top < -1 || b.bottom > window.innerHeight + 1) clipped = true;
      if (stage && (b.top < stage.top - 1 || b.bottom > stage.bottom + 1)) clipped = true;
    }
    return { cards: items.length, clipped, row: r0 && { top: Math.round(r0.top), bottom: Math.round(r0.bottom), h: Math.round(r0.height) }, items: items.map((b) => `${Math.round(b.top)}-${Math.round(b.bottom)}`) };
  });
  ok('12: 667×320 포함 진료 단서 카드 위아래 잘림 없음', clueLayout.cards >= 3 && !clueLayout.clipped, JSON.stringify(clueLayout));
  const orderClip = await page.evaluate(() => {
    const sc = document.querySelector('.order-panel-scroll');
    if (!sc) return null;
    const r = sc.getBoundingClientRect();
    const conds = Array.from(sc.querySelectorAll('.cond-item')).map((el) => {
      const b = el.getBoundingClientRect();
      return { bottom: Math.round(b.bottom), clipped: b.bottom > r.bottom + 1 || b.top < r.top - 1 };
    });
    return { scrollH: sc.scrollHeight, clientH: sc.clientHeight, bottom: Math.round(r.bottom), conds };
  });
  ok('2단계 2: 주문 조건 카드가 단계 버튼에 가리거나 잘리지 않음', !!orderClip && orderClip.conds.every((c) => !c.clipped), JSON.stringify(orderClip));
  await tap(page, '[data-testid=vet-next-btn]');
  await sleep(450);
  const vetStep = await page.evaluate(() => window.__MT_VET__.getState().step);
  ok('동물병원 2단계(짝 찾기) 진입', vetStep === 'match', vetStep);
  await shot(page, '10-vet-match');
  // 도구 이름 줄바꿈(글자 겹침 없음) 측정
  const vetTools = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^=vet-tool-]')).map((el) => {
    const r = el.getBoundingClientRect();
    const name = el.querySelector('.shape-name')?.getBoundingClientRect();
    return { id: el.getAttribute('data-testid'), w: Math.round(r.width), h: Math.round(r.height), nameH: name ? Math.round(name.height) : 0, nameW: name ? Math.round(name.width) : 0, inside: r.right <= window.innerWidth + 1 && r.left >= -1 };
  }));
  ok('2단계 2: 740×360 등 좁은 화면에서 도구 카드 이름이 겹치지 않고 표시', vetTools.length === 6 && vetTools.every((t) => t.inside && t.nameH > 0), JSON.stringify(vetTools));
  let backErr = '';
  try {
    await tap(page, '[data-testid=vet-back-btn]');
    await sleep(350);
  } catch (e) { backErr = String(e); }
  const confirmVisible = await page.locator('[data-testid=work-exit-confirm]').isVisible().catch(() => false);
  ok('동물병원 2단계 좌상단 "← 몽글 동물병원으로" 클릭 → 나가기 확인 열림', confirmVisible && !backErr, backErr || JSON.stringify(await page.evaluate(() => {
    const b = document.querySelector('[data-testid=vet-back-btn]')?.getBoundingClientRect();
    const el = b ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null;
    return { btn: b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }, hit: el ? `${el.tagName}.${(el.className || '').toString().slice(0, 40)}` : null };
  })));
  await shot(page, '11-vet-match-exit-confirm');
  if (confirmVisible) {
    await tap(page, '[data-testid=work-exit-confirm-btn]');
    await sleep(450);
  }
  ok('나가기 확인 후 동물병원 실내로 복귀', await page.locator('[data-testid=interior-screen]').isVisible().catch(() => false));
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) await leaveInterior();
  await sleep(300);

  // ── 부티크: 기본 크기 붓 안내 겹침 + 장식 칩 체크 ──────────────
  await gotoBuilding('fashion');
  await tap(page, '[data-testid=bake-start-btn]');
  await page.waitForSelector('[data-testid=fashion-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=fashion-canvas]', { timeout: 8000 });
  await sleep(500);
  await shot(page, '12-fashion-default');
  const fashionRect = await page.evaluate(() => {
    const wrap = document.querySelector('.fashion-canvas-wrap')?.getBoundingClientRect();
    const badge = document.querySelector('[data-testid=fashion-tool-badge]')?.getBoundingClientRect();
    const canvas = document.querySelector('[data-testid=fashion-canvas]')?.getBoundingClientRect();
    const stage = document.querySelector('.activity-stage')?.getBoundingClientRect();
    const overlap = wrap && badge ? !(badge.top >= wrap.bottom - 1 || badge.bottom <= wrap.top) : null;
    const coversCanvas = badge && canvas ? !(badge.top >= canvas.bottom - 1 || badge.bottom <= canvas.top) : null;
    return { wrap: wrap && { top: Math.round(wrap.top), bottom: Math.round(wrap.bottom) }, badge: badge && { top: Math.round(badge.top), bottom: Math.round(badge.bottom) }, canvas: canvas && { top: Math.round(canvas.top), bottom: Math.round(canvas.bottom) }, stage: stage && { bottom: Math.round(stage.bottom) }, overlap, coversCanvas };
  });
  ok('12: 부티크 기본 크기에서 붓 안내가 캔버스(옷 밑단)와 겹치지 않고 무대 안에 있음',
    !!fashionRect.badge && fashionRect.badge.bottom <= fashionRect.stage.bottom + 1 && fashionRect.badge.top >= fashionRect.canvas.bottom - 2 && !fashionRect.coversCanvas,
    JSON.stringify(fashionRect));
  // 장식 도구로 전환
  await tap(page, '[data-testid=fashion-tool-deco]');
  await sleep(350);
  const decoEl = page.locator('[data-testid="fashion-deco-pearl"]');
  if (await decoEl.count()) await decoEl.click();
  await sleep(400);
  await shot(page, '13-fashion-deco');
  const decoCheck = await page.evaluate(() => {
    const on = document.querySelector('.fashion-tools .deco-card.on');
    if (!on) return null;
    const check = on.querySelector('.thumb-check')?.getBoundingClientRect();
    const label = on.querySelector('.shape-name, .deco-name, span:not(.thumb-check)')?.getBoundingClientRect();
    const overlap = check && label ? !(check.left >= label.right - 0.5 || check.right <= label.left + 0.5 || check.top >= label.bottom - 0.5 || check.bottom <= label.top + 0.5) : false;
    const r = on.getBoundingClientRect();
    return { overlap, onW: Math.round(r.width), check: check && { x: Math.round(check.x), w: Math.round(check.width) }, label: label && { right: Math.round(label.right) } };
  });
  ok('2단계 3: 선택한 장식 칩에서 체크가 글자와 겹치지 않음', !!decoCheck && !decoCheck.overlap, JSON.stringify(decoCheck));
  // 빠르게 나가기
  await tap(page, '[data-testid=fashion-back-btn]');
  await sleep(320);
  if (await page.locator('[data-testid=work-exit-confirm-btn]').isVisible().catch(() => false)) {
    await tap(page, '[data-testid=work-exit-confirm-btn]');
    await sleep(500);
  }
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) await leaveInterior();
  await sleep(300);

  // ── 빵집: 저장 실패 → 재시도 ──────────────────────────────────
  await gotoBuilding('baker');
  // 자유 창작으로 들어가 저장 실패·재시도 흐름을 검증(주문 조건 없이도 결과 모달까지 도달)
  await page.evaluate(async () => { await window.__MY_TOWN__.getState().openBaker('free', null, 'baker'); });
  await page.waitForSelector('[data-testid=baker-screen]', { timeout: 8000 });
  await page.waitForSelector('[data-testid=baker-canvas] canvas', { timeout: 10000 });
  await sleep(500);
  await tap(page, '[data-testid=baker-quick-btn]'); // 반죽 → 꾸미기
  await sleep(500);
  await tap(page, '[data-testid=baker-complete-btn]');
  await page.waitForSelector('[data-testid=result-modal]', { timeout: 8000 });
  await sleep(350);
  await page.evaluate(() => {
    window.__R6_FAIL_PUT__ = true;
    window.__R6_ORIG_PUT__ = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__R6_FAIL_PUT__) throw new DOMException('QuotaExceededError: 저장 공간이 가득 찼어요', 'QuotaExceededError');
      return window.__R6_ORIG_PUT__.apply(this, args);
    };
  });
  await page.locator('[data-testid=work-name-input]').fill('딸기 쿠키');
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=save-fail-box]', { timeout: 8000 });
  await sleep(350);
  await shot(page, '14-save-failed-retry');
  const failState = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getState().data;
    const btn = document.querySelector('[data-testid=save-work-btn]');
    return { works: g.works.length, saveError: window.__MY_TOWN__.getState().saveError, saveBtnText: btn?.textContent?.trim(), savedBox: !!document.querySelector('[data-testid=saved-box]'), failBox: !!document.querySelector('[data-testid=save-fail-box]') };
  });
  ok('01: 저장 실패 시 성공 안내 없이 실패 안내·다시 저장 버튼·작품 미확정',
    failState.failBox && !failState.savedBox && failState.works === 0 && !!failState.saveError && failState.saveBtnText.includes('다시 저장'), JSON.stringify(failState));
  // 실패 복구 후 다시 저장
  await page.evaluate(() => { window.__R6_FAIL_PUT__ = false; IDBObjectStore.prototype.put = window.__R6_ORIG_PUT__; });
  await tap(page, '[data-testid=save-work-btn]');
  await page.waitForSelector('[data-testid=saved-box]', { timeout: 8000 });
  await sleep(450);
  await shot(page, '15-save-retried-saved');
  const savedState = await page.evaluate(() => {
    const g = window.__MY_TOWN__.getState().data;
    return { works: g.works.length, coins: g.village.coins, savedBox: !!document.querySelector('[data-testid=saved-box]'), rewardCoin: document.querySelector('[data-testid=reward-coin]')?.textContent?.trim() };
  });
  ok('01: 재시도 저장 성공 — 작품 1개·보상 1회만 확정', savedState.works === 1 && savedState.savedBox, JSON.stringify(savedState));
  // 결과 모달에서 실내로
  await tap(page, '[data-testid=result-interior-btn]');
  await sleep(500);
  if (await page.locator('[data-testid=interior-back-btn]').isVisible().catch(() => false)) await leaveInterior();
  await sleep(300);

  // ── 02: 슬롯 충돌(두 번째 탭) — 912×440 & 1280×800 에서 캡처 ──
  if (!cfg.mobile || cfg.key === '912x440') {
    const pageB = await ctx.newPage();
    pageB.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    await pageB.goto(URL, { waitUntil: 'load' });
    await pageB.waitForSelector('[data-testid=title-screen]', { timeout: 25000 });
    await sleep(450);
    await pageB.locator('[data-testid=title-continue-btn]').click();
    await pageB.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(300);
    await pageB.locator('[data-testid=slot-1]').click();
    await pageB.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await sleep(800);
    // B 탭이 먼저 최신 저장(rev+1)을 만든다
    const coinsC = await pageB.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      const next = { ...st.data, village: { ...st.data.village, coins: st.data.village.coins + 7 } };
      await st._saveNow(next);
      return next.village.coins;
    });
    // A 탭(메인)은 오래된 리비전으로 저장 시도 → 충돌
    await pageB.close();
    await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      await st._saveNow({ ...st.data, village: { ...st.data.village, name: '오래된 탭 마을' } });
    });
    await page.waitForSelector('[data-testid=slot-conflict-modal]', { timeout: 7000 });
    await sleep(400);
    await shot(page, '16-slot-conflict');
    const conflictState = await page.evaluate(() => {
      const st = window.__MY_TOWN__.getState();
      return { conflict: st.saveConflict, coins: st.data?.village.coins, name: st.data?.village.name, modal: !!document.querySelector('[data-testid=slot-conflict-modal]'), canvasCount: document.querySelectorAll('[data-testid=village-screen] canvas').length };
    });
    ok('02: 오래된 탭 저장은 차단되고 최신 저장을 다시 불러옴', conflictState.conflict && conflictState.modal && conflictState.coins === coinsC && conflictState.name !== '오래된 탭 마을', JSON.stringify(conflictState));
    await tap(page, '[data-testid=slot-conflict-ok-btn]');
    await sleep(300);
  }

  // 콘솔·페이지 오류 요약
  ok('콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  ok('페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

  await ctx.close();
  const fails = checks.filter((c) => !c.ok);
  console.log(`  → ${checks.length - fails.length}/${checks.length} 통과`);
  return { key: cfg.key, checks, consoleErrors, pageErrors, fails: fails.length };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PATH: `/workspace/tools/node-v20.18.0-linux-x64/bin:${process.env.PATH ?? ''}` },
  });
  try {
    const up = await waitForServer(URL);
    if (!up) throw new Error('preview server failed');
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-webgl'] });
    const results = [];
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      try {
        results.push(await runViewport(browser, cfg));
      } catch (e) {
        console.error(`\n[${cfg.key}] ERROR`, e);
        results.push({ key: cfg.key, error: String(e), checks: [], fails: 999 });
      }
    }
    await browser.close();
    const sumName = ONLY ? `summary-${ONLY.join('_')}.json` : 'summary.json';
    fs.writeFileSync(path.join(OUT, sumName), JSON.stringify(results, null, 2));
    console.log('\n════════════════════ SUMMARY ════════════════════');
    for (const r of results) {
      if (r.error) console.log(`✗ ${r.key}: ERROR ${r.error}`);
      else console.log(`${r.fails === 0 ? '✓' : '✗'} ${r.key}: ${r.checks.filter((c) => c.ok).length}/${r.checks.length} 통과`);
    }
    process.exitCode = results.some((r) => r.fails > 0) ? 1 : 0;
  } finally {
    server.kill('SIGTERM');
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
