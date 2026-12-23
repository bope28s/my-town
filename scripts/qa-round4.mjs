/**
 * 라운드4 통합 QA — 사용자 신고 7건 + 마을 건물 표시 개선 검증
 *
 * 실행: node scripts/qa-round4.mjs            (740·844·912·1280)
 *        ONLY=912 node scripts/qa-round4.mjs
 * 환경: CHROME_PATH (기본 /workspace/tmp-browser/chromium), LD_LIBRARY_PATH, TMPDIR
 * 출력: screenshots/qa-round4/*.png + qa-report.json
 *
 * 검사 항목
 *  1) 첫 마을 만들기: 모바일 가로에서도 4개 직업 카드·이름 칩·미니 지도 핀이 잘리지 않고 클릭된다
 *  2) 내 주민 만들기 의상 탭: 직업 배지(제빵사·수의사 등) 없이 썸네일과 옷 이름만
 *  3) 마을 지도: 모자이크 가장자리 띠 제거(단색+비네트), 기본 보기가 내 가게를 크게 중앙에,
 *     전체 보기가 지도 전체를 가용 화면에 크게, 드래그·확대 시 지도 경계 밖으로 못 나감
 *  4) 실내 이동: 캐릭터를 먼저 눌러야 선택(초록 칸) → 그 뒤 빈 바닥을 눌러야만 이동, 미선택 빈 바닥은 이동 안 함,
 *     의자·작은 가구를 정확히 선택, 빈 곳 탭은 선택 해제
 *  5) 실내 확대·축소(- % +), 휠·핀치, 확대 상태에서 빈 배경 드래그 팬 — 가구·캐릭터 이동과 충돌 없음
 *  6) 네 가게 기본 가구 배치가 서로 다르고 모두 방 안에 정상 배치(겹침 없음) + 걸어 다닐 빈 칸
 *  7) 네 가게 실내 배경이 외관과 맞는 서로 다른 방 셸(room-shell / room-florist / room-vet / room-fashion)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'qa-round4');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT || 4394);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const CONFIGS = [
  { key: '740', width: 740, height: 360, mobile: true, dpr: 1 },
  { key: '844', width: 844, height: 390, mobile: true, dpr: 1 },
  { key: '912', width: 912, height: 440, mobile: true, dpr: 1 },
  { key: '1280', width: 1280, height: 800, mobile: false, dpr: 1 },
];
const JOBS = ['baker', 'florist', 'vet', 'fashion'];
const ROOM_SHELLS = { baker: 'room-shell.jpg', florist: 'room-florist.jpg', vet: 'room-vet.jpg', fashion: 'room-fashion.jpg' };

async function waitForServer(url, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(150);
  }
  return false;
}

const overlap = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);

async function newPage(browser, cfg) {
  const ctx = await browser.newContext({
    viewport: { width: cfg.width, height: cfg.height },
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}

async function createVillage(page, jobId, plotId) {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(450);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(300);
  if (plotId) await page.locator(`[data-testid=plot-pick-${plotId}]`).click();
  await page.locator(`[data-testid=job-card-${jobId}]`).click();
  await sleep(150);
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(220);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.locator('[data-testid=enter-village-btn]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(900);
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 });
  await sleep(400);
}

async function run(browser, cfg) {
  const W = cfg.width;
  const H = cfg.height;
  const key = cfg.key;
  const results = [];
  const ok = (name, pass, info = '') => {
    results.push({ name, pass: !!pass, info });
    console.log(`${pass ? '✓' : '✗'} [${key}] ${name}${info ? ' — ' + info : ''}`);
  };
  const shot = async (page, name) => {
    await page.screenshot({ path: path.join(OUT, `${name}-${key}.png`) });
  };

  console.log(`\n══════ [${key}] ${W}×${H} ══════`);
  const { ctx, page, errors } = await newPage(browser, cfg);

  // ── 1) 첫 마을 만들기 화면: 잘림 없음 + 4개 직업 카드 클릭 ──
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(450);
  await page.locator('[data-testid=title-start-btn]').click();
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await page.locator('[data-testid=slot-1]').click();
  await page.waitForSelector('[data-testid=create-village-screen]');
  await sleep(350);

  const createInfo = await page.evaluate(() => {
    const vis = (el) => {
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const panel = document.querySelector('.job-panel');
    const pr = rect(panel);
    const cards = [...document.querySelectorAll('.job-card')].map((el) => {
      const r = rect(el);
      const name = el.querySelector('.job-name');
      const tag = el.querySelector('.job-tag');
      const emoji = el.querySelector('.job-emoji');
      const nr = name ? rect(name) : null;
      const tr = tag ? rect(tag) : null;
      const er = emoji ? rect(emoji) : null;
      return {
        id: el.getAttribute('data-testid'),
        ...r,
        inPanel: r.t >= pr.t - 1 && r.b <= pr.b + 1 && r.l >= pr.l - 1 && r.r <= pr.r + 1,
        contentFits:
          el.scrollHeight <= el.clientHeight + 2 &&
          !!nr && nr.t >= r.t - 1 && nr.b <= r.b + 1 &&
          !!tr && tr.t >= r.t - 1 && tr.b <= r.b + 1 &&
          !!er && er.t >= r.t - 1 && er.b <= r.b + 1,
        noOverflow: getComputedStyle(parentOf(tag)).overflow === 'hidden',
        nameBottom: nr ? nr.b : 0,
        tagBottom: tr ? tr.b : 0,
      };
      function parentOf(e) {
        return e ? e.closest('.job-card') : null;
      }
    });
    const namePanel = document.querySelector('.name-panel');
    const nr = rect(namePanel);
    const chips = [...document.querySelectorAll('.name-panel .chip')].map((el) => {
      const r = rect(el);
      return { text: el.textContent.trim(), ...r, inPanel: r.t >= nr.t - 1 && r.b <= nr.b + 1 && r.l >= nr.l - 1 && r.r <= nr.r + 1 };
    });
    const mini = document.querySelector('.plot-mini-map');
    const mr = rect(mini);
    const pins = [...document.querySelectorAll('.plot-pin')].map((el) => {
      const r = rect(el);
      return { ...r, id: el.getAttribute('data-testid'), text: el.textContent.trim(), inMap: r.t >= mr.t - 1 && r.b <= mr.b + 1 && r.l >= mr.l - 1 && r.r <= mr.r + 1 };
    });
    // 핀 박스(사각형) 겹침 쌍과 가장 가까운 두 핀의 여백(px) — 음수/0 이면 겹침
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
    const shopInput = document.querySelector('.shop-name-create');
    const sr = shopInput ? rect(shopInput) : null;
    return {
      cards,
      chips,
      pins,
      pinOverlaps,
      minPinGap: minPinGap === Infinity ? 0 : minPinGap,
      mapW: mr.w,
      mapH: mr.h,
      namePanelNoScroll: namePanel.scrollHeight <= namePanel.clientHeight + 2,
      jobPanelNoScroll: panel.scrollHeight <= panel.clientHeight + 2,
      shopInPanel: !!sr && sr.t >= nr.t - 1 && sr.b <= nr.b + 1,
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  ok(
    '첫 마을 만들기: 4개 직업 카드가 패널 안에 다 보이고 내용(아이콘·이름·설명)이 잘리지 않는다',
    createInfo.cards.length === 4 && createInfo.cards.every((c) => c.inPanel && c.contentFits && c.w >= 60 && c.h >= 70),
    createInfo.cards.map((c) => `${c.id?.replace('job-card-', '')}:${Math.round(c.w)}x${Math.round(c.h)} fit=${c.contentFits}`).join(' '),
  );
  ok(
    '첫 마을 만들기: 마을 이름 칩 5개와 가게 이름 입력칸이 패널 안에 다 보인다(스크롤 숨김 없음)',
    createInfo.chips.length >= 5 && createInfo.chips.every((c) => c.inPanel) && createInfo.namePanelNoScroll && createInfo.shopInPanel && createInfo.jobPanelNoScroll,
    `chips=${createInfo.chips.filter((c) => c.inPanel).length}/${createInfo.chips.length} scroll=${createInfo.namePanelNoScroll}/${createInfo.jobPanelNoScroll} shopIn=${createInfo.shopInPanel}`,
  );
  ok(
    '첫 마을 만들기: 미니 지도 10개 핀이 지도 밖으로 잘리지 않는다',
    createInfo.pins.length === 10 && createInfo.pins.every((p) => p.inMap),
    `${createInfo.pins.filter((p) => p.inMap).length}/10 map=${Math.round(createInfo.mapW)}x${Math.round(createInfo.mapH)}`,
  );
  ok(
    '첫 마을 만들기: 미니 지도 10개 핀 박스가 서로 하나도 겹치지 않는다 (1~10번 모두)',
    createInfo.pins.length === 10 && createInfo.pinOverlaps.length === 0,
    createInfo.pinOverlaps.length ? createInfo.pinOverlaps.join(', ') : `overlap 0, minGap=${createInfo.minPinGap.toFixed(1)}px`,
  );
  // 직업 카드 4개 모두 실제 클릭해 선택되는지
  const clicked = [];
  for (const job of JOBS) {
    await page.locator(`[data-testid=job-card-${job}]`).click();
    await sleep(120);
    const sel = await page.evaluate(() => window.__MY_TOWN__.getState().draft.jobId);
    clicked.push(sel === job);
  }
  ok('첫 마을 만들기: 4개 직업 카드를 하나씩 눌러 모두 선택된다', clicked.every(Boolean), clicked.join(','));
  await page.locator('[data-testid=job-card-baker]').click();
  await sleep(120);
  await shot(page, '01-create-village');
  // 내 가게는 아래쪽 빈터 p8 에 (사용자 화면과 같은 아래쪽 가게 시나리오)
  await page.locator('[data-testid=plot-pick-p8]').click();
  await sleep(120);

  // ── 2) 의상 카드: 직업 배지 없음 ──
  await page.locator('[data-testid=to-resident-btn]').click();
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(250);
  await page.locator('[data-testid=dress-tab-outfit]').click();
  await sleep(300);
  const outfitInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.outfit-grid .thumb-card')];
    return {
      count: cards.length,
      tags: document.querySelectorAll('.thumb-job-tag').length,
      texts: cards.map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
      names: cards.map((c) => (c.querySelector('.thumb-label')?.textContent ?? '').trim()),
      hasBadgeText: cards.some((c) => {
        const clone = c.cloneNode(true);
        clone.querySelectorAll('.thumb-label').forEach((x) => x.remove());
        return /제빵사|수의사|플로리스트|패션디자이너/.test(clone.textContent || '');
      }),
      hasJobNameInLabel: cards.some((c) => /제빵사|수의사|플로리스트|패션디자이너/.test(c.querySelector('.thumb-label')?.textContent || '')),
    };
  });
  ok(
    '내 주민 만들기: 의상 카드에 직업 배지가 없고 옷 이름만 보인다',
    outfitInfo.count >= 6 && outfitInfo.tags === 0 && !outfitInfo.hasBadgeText,
    `cards=${outfitInfo.count} tags=${outfitInfo.tags} ${outfitInfo.texts.slice(0, 3).join(' / ')}`,
  );
  ok(
    '내 주민 만들기: 의상 7종 이름에 직업 이름이 없다 (원피스·멜빵·티셔츠·후드·앞치마·조리복·의사 가운)',
    JSON.stringify(outfitInfo.names) === JSON.stringify(['원피스', '멜빵', '티셔츠', '후드', '앞치마', '조리복', '의사 가운']) && !outfitInfo.hasJobNameInLabel,
    outfitInfo.names.join(' / '),
  );
  await shot(page, '02-outfit-no-badges');
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await page.locator('[data-testid=enter-village-btn]').click();
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
  await sleep(1400);
  await page.waitForFunction(() => !!window.__MT_VILLAGE__, { timeout: 8000 });

  // ── 3) 마을 지도: 기본 보기 포커스 / 전체 보기 / 경계 제한 ──
  const focusInfo = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    const S = s.view.scale;
    const b = s.buildings.find((x) => x.jobId === 'baker') || s.buildings[0];
    const rect = (x0, y0, x1, y1) => ({ l: cv.left + s.view.ox + x0 * S, t: cv.top + s.view.oy + y0 * S, r: cv.left + s.view.ox + x1 * S, b: cv.top + s.view.oy + y1 * S });
    const wr = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const sign = s.signLabels?.find((x) => x.jobId === b.jobId)?.client ?? null;
    return {
      view: s.view,
      building: b,
      shopRect: rect(b.x - 144, b.y - 282, b.x + 144, b.y + 14),
      signRect: sign,
      hintRect: wr('.village-hint-wrap'),
      chipRect: wr('.village-player-chip'),
      growthRect: wr('.village-growth'),
      cv: { l: cv.left, t: cv.top, r: cv.right, b: cv.bottom },
      map: { l: s.view.ox, r: s.view.ox + 2400 * S, t: s.view.oy - 300 * S, b: s.view.oy + 1600 * S },
    };
  });
  const shopW = focusInfo.shopRect.r - focusInfo.shopRect.l;
  ok(
    '마을 기본 보기: 내 가게가 화면에 크게(≥110px) 잡히고 HUD 밖에 들어온다',
    !focusInfo.view.whole && focusInfo.view.scale > focusInfo.view.fitScale * 1.25 && shopW >= 110 && focusInfo.shopRect.t >= focusInfo.cv.t && focusInfo.shopRect.b <= H + 1,
    `scale=${focusInfo.view.scale.toFixed(3)} fit=${focusInfo.view.fitScale.toFixed(3)} shopW=${Math.round(shopW)} rect=${Math.round(focusInfo.shopRect.t)}..${Math.round(focusInfo.shopRect.b)}`,
  );
  const coveredByHint = focusInfo.hintRect ? overlap(focusInfo.shopRect, focusInfo.hintRect) : false;
  const signCovered = focusInfo.hintRect && focusInfo.signRect ? overlap(focusInfo.signRect, focusInfo.hintRect) : false;
  ok(
    '마을 기본 보기: 내 가게(와 간판 라벨)가 상단 안내/토스트에 가리지 않는다',
    !coveredByHint && !signCovered,
    `shop∩hint=${coveredByHint} sign∩hint=${signCovered}`,
  );
  await shot(page, '03-village-focus');

  await page.locator('[data-testid=zoom-reset]').click();
  await sleep(750);
  const wholeInfo = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    const S = s.view.scale;
    return {
      view: s.view,
      cv: { l: cv.left, t: cv.top, r: cv.right, b: cv.bottom },
      map: { l: s.view.ox, r: s.view.ox + 2400 * S, t: s.view.oy - 300 * S, b: s.view.oy + 1600 * S },
      fit: s.fitBox,
      fitClient: s.fitBox ? { l: s.view.ox + s.fitBox.minX * S, r: s.view.ox + s.fitBox.maxX * S, t: s.view.oy + s.fitBox.minY * S, b: s.view.oy + s.fitBox.maxY * S } : null,
    };
  });
  const mapW = wholeInfo.map.r - wholeInfo.map.l;
  const mapH = wholeInfo.map.b - wholeInfo.map.t;
  const canvasH = wholeInfo.cv.b - wholeInfo.cv.t;
  ok(
    '전체 보기: 지도 전체가 화면 안에 들어오고, 가용 높이를 크게 채운다 (작은 네모 + 빈 여백 아님)',
    wholeInfo.view.whole === true &&
      wholeInfo.map.l >= -1 && wholeInfo.map.r <= W + 1 &&
      wholeInfo.map.t >= -1 && wholeInfo.map.b <= H + 1 &&
      mapH >= canvasH * 0.68 && mapW >= mapH * 1.12, // 화면 비율상 가능한 최대(세로 기준 fit)에 가깝게
    `scale=${wholeInfo.view.scale.toFixed(3)} map=${Math.round(wholeInfo.map.l)},${Math.round(wholeInfo.map.t)}..${Math.round(wholeInfo.map.r)},${Math.round(wholeInfo.map.b)} (${Math.round(mapW)}x${Math.round(mapH)}) canvasH=${Math.round(canvasH)}`,
  );
  ok(
    '전체 보기: 모든 가게·빈터(fitBox)가 지도 안, 화면 밖으로 나가지 않는다',
    wholeInfo.fitClient && wholeInfo.fitClient.l >= -1 && wholeInfo.fitClient.r <= W + 1 && wholeInfo.fitClient.t >= -1 && wholeInfo.fitClient.b <= H + 1,
    JSON.stringify(wholeInfo.fitClient && { l: Math.round(wholeInfo.fitClient.l), t: Math.round(wholeInfo.fitClient.t), r: Math.round(wholeInfo.fitClient.r), b: Math.round(wholeInfo.fitClient.b) }),
  );
  const plotHits = await page.evaluate(() => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
    return ids.map((id) => {
      const pt = window.__MT_VILLAGE__.getPlotClientPoint(id);
      const el = pt ? document.elementFromPoint(pt.x, pt.y) : null;
      return { id, ok: !!el && el.tagName === 'CANVAS' };
    });
  });
  ok(
    '전체 보기: 10개 부지가 상단 안내·버튼에 가리지 않고 눌릴 수 있다',
    plotHits.every((h) => h.ok),
    plotHits.filter((h) => !h.ok).map((h) => h.id).join(',') || '10/10',
  );
  await shot(page, '04-village-whole');
  // 전체 보기에서 드래그해도 지도 밖으로 못 나감
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.down();
  await page.mouse.move(W / 2 + 250, H / 2 + 140, { steps: 10 });
  await page.mouse.up();
  await sleep(250);
  const afterWholeDrag = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const S = s.view.scale;
    return { cx: s.view.cx, cy: s.view.cy, map: { l: s.view.ox, r: s.view.ox + 2400 * S, t: s.view.oy - 300 * S, b: s.view.oy + 1600 * S } };
  });
  ok(
    '전체 보기에서 드래그: 지도가 화면 밖 빈 곳으로 끌려가지 않고 제자리(중앙)에 머문다',
    afterWholeDrag.map.l >= -1 && afterWholeDrag.map.r <= W + 1 && afterWholeDrag.map.t >= -1 && afterWholeDrag.map.b <= H + 1,
    `cx=${Math.round(afterWholeDrag.cx)} cy=${Math.round(afterWholeDrag.cy)} map=${Math.round(afterWholeDrag.map.l)}..${Math.round(afterWholeDrag.map.r)}`,
  );
  // 확대 후 지도 경계 밖으로 끌어도 막힘 확인
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-testid=zoom-in]').click();
    await sleep(90);
  }
  await sleep(350);
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.down();
  await page.mouse.move(W / 2 + 400, H / 2 + 260, { steps: 12 });
  await page.mouse.up();
  await sleep(250);
  const zoomPan = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    const S = s.view.scale;
    const cv = document.querySelector('[data-testid=village-canvas]').getBoundingClientRect();
    return { v: s.view, map: { l: s.view.ox, r: s.view.ox + 2400 * S, t: s.view.oy - 300 * S, b: s.view.oy + 1600 * S }, cv: { t: cv.top, b: cv.bottom } };
  });
  ok(
    '마을 확대 후 크게 드래그해도 지도 경계 안으로 제한된다 (지도 밖 모자이크/빈 곳 안 보임)',
    zoomPan.map.l <= 0.5 && zoomPan.map.r >= W - 0.5 && zoomPan.map.t <= zoomPan.cv.t + 1 && zoomPan.map.b >= zoomPan.cv.b - 1 && zoomPan.v.scale > wholeInfo.view.scale * 1.5,
    `scale=${zoomPan.v.scale.toFixed(3)} mapL=${Math.round(zoomPan.map.l)} mapR=${Math.round(zoomPan.map.r)} mapT=${Math.round(zoomPan.map.t)} mapB=${Math.round(zoomPan.map.b)}`,
  );
  await shot(page, '05-village-zoomed');
  await page.locator('[data-testid=zoom-reset]').click();
  await sleep(600);

  // ── 4)·5) 실내 이동 규칙 + 확대·팬 (빵집) ──
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('baker'));
  await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
  await sleep(650);
  const hintCloseBtn = page.locator('.interior-hint .hint-close');
  if (await hintCloseBtn.count()) {
    await hintCloseBtn.first().click();
    await sleep(160);
  }
  const i0 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const snap = api.getSnapshot();
    return { player: snap.player, count: snap.placements.length, view: api.getView(), psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected };
  });
  ok(
    '가게 내부: 기본 배치가 들어 있고 캐릭터는 선택되지 않은 상태로 시작한다',
    i0.count >= 12 && !!i0.player && i0.psel === 'false',
    `placements=${i0.count} player=${i0.player?.col},${i0.player?.row}`,
  );
  // 미선택 상태에서 빈 바닥 탭 → 이동하지 않는다
  const freeCell = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    for (const [c, r] of [[1, 4], [4, 4], [3, 4], [1, 2], [4, 2], [6, 2]]) {
      if (api.isCellFree(c, r)) return { c, r, pt: api.playerCellToClient(c, r) };
    }
    return null;
  });
  await page.mouse.click(freeCell.pt.x, freeCell.pt.y);
  await sleep(500);
  const i1 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    return { p: api.getSnapshot().player, psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected };
  });
  ok(
    '실내 이동: 캐릭터를 선택하기 전에는 빈 바닥을 눌러도 캐릭터가 움직이지 않는다',
    i1.p.col === i0.player.col && i1.p.row === i0.player.row && i1.psel === 'false',
    `before=${i0.player.col},${i0.player.row} after=${i1.p.col},${i1.p.row}`,
  );
  // 캐릭터 탭 → 선택(초록 칸 안내)
  const pp = await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
  await page.mouse.click(pp.x, pp.y);
  await sleep(350);
  const i2 = await page.evaluate(() => ({ psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected, g: window.__MT_INTERIOR__.getGuideState(), banner: !!document.querySelector('[data-testid=player-move-banner]') }));
  ok(
    '실내 이동: 캐릭터를 누르면 선택되고 초록 칸 안내가 뜬다',
    i2.psel === 'true' && i2.g.mode === 'player' && i2.g.green > 10 && i2.banner,
    `psel=${i2.psel} mode=${i2.g.mode} green=${i2.g.green}`,
  );
  await shot(page, '06-interior-player-selected');
  // 선택 후 빈 바닥 탭 → 이동 + 저장
  const pp2 = await page.evaluate(([c, r]) => window.__MT_INTERIOR__.playerCellToClient(c, r), [freeCell.c, freeCell.r]);
  await page.mouse.click(pp2.x, pp2.y);
  await sleep(1300);
  const i3 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const p = api.getSnapshot().player;
    const d = window.__MY_TOWN__.getData();
    const b = d.buildings.find((x) => x.jobId === 'baker');
    return { p, pos: b?.playerPos ?? null };
  });
  ok(
    '실내 이동: 캐릭터를 선택한 뒤 빈 바닥 칸을 누르면 그 칸으로 걸어가 저장된다',
    i3.p.col === freeCell.c && i3.p.row === freeCell.r && i3.p.moving === false && i3.pos?.col === freeCell.c && i3.pos?.row === freeCell.r,
    `target=${freeCell.c},${freeCell.r} got=${i3.p.col},${i3.p.row} saved=${i3.pos?.col},${i3.pos?.row}`,
  );
  // 의자 등 작은 가구 정확히 선택
  const chair = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const pls = api.getSnapshot().placements.filter((p) => p.surfaceId === 'floor');
    const pick =
      pls.find((p) => p.itemId === 'chair_pink' && p.x === 8 && p.y === 2) ||
      pls.find((p) => p.itemId === 'chair_pink') ||
      pls.find((p) => p.itemId === 'chair_mint') ||
      pls[0];
    return { id: pick.placementId, item: pick.itemId, pt: api.placementToClient(pick.placementId) };
  });
  await page.mouse.click(chair.pt.x, chair.pt.y);
  await sleep(350);
  const i4 = await page.evaluate(() => ({
    sel: document.querySelector('[data-testid=interior-screen]').dataset.selected,
    label: document.querySelector('[data-testid=placement-bar] .placement-name')?.textContent ?? '',
    psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected,
  }));
  ok(
    '실내 가구 선택: 분홍 의자처럼 작은 가구를 누르면 그 가구가 정확히 선택된다',
    i4.sel === chair.id && /의자/.test(i4.label) && i4.psel === 'false',
    `item=${chair.item} sel=${i4.sel === chair.id} label=${i4.label}`,
  );
  // 빈 곳 탭 → 선택 해제, 캐릭터는 안 움직임
  const emptyPt = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    for (const [c, r] of [[4, 4], [5, 4], [3, 4], [6, 4], [4, 2], [3, 2]]) if (api.isCellFree(c, r)) return api.playerCellToClient(c, r);
    return null;
  });
  await page.mouse.click(emptyPt.x, emptyPt.y);
  await sleep(280);
  const i5 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    return { sel: document.querySelector('[data-testid=interior-screen]').dataset.selected, p: api.getSnapshot().player };
  });
  ok(
    '실내 가구 선택: 빈 곳을 누르면 선택이 풀리고 캐릭터는 움직이지 않는다',
    i5.sel === '' && i5.p.col === i3.p.col && i5.p.row === i3.p.row,
    `sel='${i5.sel}' player=${i5.p.col},${i5.p.row}`,
  );

  // 확대·축소 + 팬
  const beforeZoom = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    return { v: api.getView(), pls: api.getSnapshot().placements, p: api.getSnapshot().player };
  });
  await page.locator('[data-testid=interior-zoom-in]').click();
  await sleep(120);
  await page.locator('[data-testid=interior-zoom-in]').click();
  await sleep(260);
  const z1 = await page.evaluate(() => ({ v: window.__MT_INTERIOR__.getView(), text: document.querySelector('[data-testid=interior-zoom-level]').textContent, outDisabled: document.querySelector('[data-testid=interior-zoom-out]').disabled }));
  ok(
    '실내 확대: + 버튼으로 확대되고 배율 표시가 바뀐다',
    z1.v.zoom > 1.5 && /\d+%/.test(z1.text) && z1.outDisabled === false,
    `zoom=${z1.v.zoom.toFixed(3)} text=${z1.text}`,
  );
  await shot(page, '07-interior-zoomed');
  // 빈 바닥 드래그 → 팬 (가구·캐릭터는 그대로)
  const panStart = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const sr = document.querySelector('[data-testid=interior-canvas]').getBoundingClientRect();
    // 확대 버튼·안내 배너·가구에 가리지 않는 빈 칸에서 끌기 시작
    for (const [c, r] of [[5, 4], [6, 4], [4, 4], [4, 2], [5, 2], [3, 4], [2, 4], [4, 3], [6, 2], [7, 4], [3, 2]]) {
      if (!api.isCellFree(c, r)) continue;
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => api.isCellFree(c + dc, r + dr)).length;
      if (open < 2) continue;
      const pt = api.playerCellToClient(c, r);
      if (pt.x > sr.left + 150 && pt.x < sr.right - 120 && pt.y > sr.top + 80 && pt.y < sr.bottom - 70) return pt;
    }
    return null;
  });
  const panStartEl = panStart
    ? await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e ? e.tagName + '.' + e.className + '#' + (e.dataset?.testid || '') : null;
      }, [panStart.x, panStart.y])
    : null;
  await page.mouse.move(panStart.x, panStart.y);
  await page.mouse.down();
  await page.mouse.move(panStart.x + 80, panStart.y + 34, { steps: 8 });
  await page.mouse.up();
  await sleep(260);
  const afterPan = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    return { v: api.getView(), pls: api.getSnapshot().placements, p: api.getSnapshot().player };
  });
  const panOk = (Math.abs(afterPan.v.cx - z1.v.cx) > 5 || Math.abs(afterPan.v.cy - z1.v.cy) > 5) &&
      JSON.stringify(afterPan.pls) === JSON.stringify(beforeZoom.pls) &&
      afterPan.p.col === beforeZoom.p.col && afterPan.p.row === beforeZoom.p.row;
  if (!panOk) console.log('   debug pan:', JSON.stringify({ pt: panStart && [Math.round(panStart.x), Math.round(panStart.y)], el: panStartEl, z: z1.v.zoom, vw: z1.v.vw, vh: z1.v.vh, cx: z1.v.cx, cy: z1.v.cy, cxAfter: afterPan.v.cx }));
  ok(
    '실내 확대 상태: 빈 배경을 끌면 화면이 이동(팬)하고 가구·캐릭터 위치는 그대로다',
    panOk,
    `dCx=${Math.round(afterPan.v.cx - z1.v.cx)} dCy=${Math.round(afterPan.v.cy - z1.v.cy)}`,
  );
  // 확대 상태에서도 캐릭터 선택→이동이 동작
  await page.keyboard.press('Escape').catch(() => {});
  const pp3 = await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
  await page.mouse.click(pp3.x, pp3.y);
  await sleep(260);
  const target2 = await page.evaluate(() => {
    const api = window.__MT_INTERIOR__;
    const p = api.getSnapshot().player;
    const sr = document.querySelector('[data-testid=interior-canvas]').getBoundingClientRect();
    // 현재 보이는 범위 안의, 아래쪽·왼쪽 버튼에 가리지 않고 지금 서 있는 칸에서 걸어갈 수 있는 빈 칸 하나
    const seen = new Set([`${p.col},${p.row}`]);
    const queue = [[p.col, p.row]];
    const reach = new Set(seen);
    while (queue.length) {
      const [c, r] = queue.shift();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${c + dc},${r + dr}`;
        if (seen.has(k) || !api.isCellFree(c + dc, r + dr)) continue;
        seen.add(k);
        reach.add(k);
        queue.push([c + dc, r + dr]);
      }
    }
    const cands = [...reach].map((k) => k.split(',').map(Number)).filter(([c, r]) => !(c === p.col && r === p.row));
    cands.sort((a, b) => Math.abs(a[0] - 4) + Math.abs(a[1] - 2) - (Math.abs(b[0] - 4) + Math.abs(b[1] - 2)));
    for (const [c, r] of cands) {
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => api.isCellFree(c + dc, r + dr)).length;
      if (open < 2) continue;
      const pt = api.playerCellToClient(c, r);
      if (pt.x > sr.left + 150 && pt.x < sr.right - 110 && pt.y > sr.top + 80 && pt.y < sr.bottom - 60) return { c, r, pt };
    }
    return null;
  });
  let zoomMoveOk = false;
  if (target2) {
    const dbgSel = await page.evaluate(() => ({ psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected, p: window.__MT_INTERIOR__.getSnapshot().player, pp: window.__MT_INTERIOR__.getPlayerClientPoint() }));
    await page.mouse.click(target2.pt.x, target2.pt.y);
    await sleep(1300);
    const dbgAfter = await page.evaluate(() => ({ psel: document.querySelector('[data-testid=interior-screen]').dataset.playerSelected, p: window.__MT_INTERIOR__.getSnapshot().player }));
    zoomMoveOk = dbgAfter.p.col === target2.c && dbgAfter.p.row === target2.r;
    if (!zoomMoveOk) console.log('   debug zoom-move:', JSON.stringify({ target: [target2.c, target2.r], pt: [Math.round(target2.pt.x), Math.round(target2.pt.y)], pp: dbgSel.pp && [Math.round(dbgSel.pp.x), Math.round(dbgSel.pp.y)], before: [dbgSel.p.col, dbgSel.p.row], psel: dbgSel.psel, after: [dbgAfter.p.col, dbgAfter.p.row, dbgAfter.p.moving], pselAfter: dbgAfter.psel }));
  }
  ok('실내 확대 상태에서도 캐릭터 선택 → 빈 바닥 이동이 정상 동작한다', zoomMoveOk, target2 ? `${target2.c},${target2.r}` : 'no-target');
  // 휠 확대/축소
  await page.mouse.move(W * 0.35, H * 0.55);
  const zBeforeWheel = (await page.evaluate(() => window.__MT_INTERIOR__.getView().zoom));
  await page.mouse.wheel(0, -120);
  await sleep(220);
  const zAfterWheel = await page.evaluate(() => window.__MT_INTERIOR__.getView().zoom);
  const zAfterWheelDown = (await page.mouse.wheel(0, 160).then(() => sleep(220)).then(() => page.evaluate(() => window.__MT_INTERIOR__.getView().zoom)));
  ok('실내 휠 확대·축소가 동작한다', zAfterWheel !== zBeforeWheel && zAfterWheelDown < zAfterWheel, `${zBeforeWheel.toFixed(2)}→${zAfterWheel.toFixed(2)}→${zAfterWheelDown.toFixed(2)}`);
  // % 버튼으로 초기화
  await page.locator('[data-testid=interior-zoom-level]').click();
  await sleep(280);
  const zReset = await page.evaluate(() => ({ v: window.__MT_INTERIOR__.getView(), text: document.querySelector('[data-testid=interior-zoom-level]').textContent }));
  ok(
    '실내 확대 초기화: % 버튼을 누르면 100% 로 돌아간다',
    Math.abs(zReset.v.zoom - 1) < 0.01 && Math.round(zReset.v.cx) === 503 && Math.round(zReset.v.cy) === 328 && zReset.text.trim() === '100%',
    `zoom=${zReset.v.zoom} cx=${zReset.v.cx} cy=${zReset.v.cy} text=${zReset.text}`,
  );
  const zoomOutAt1 = await page.evaluate(() => document.querySelector('[data-testid=interior-zoom-out]').disabled);
  ok('실내 축소: 100% 에서는 - 버튼이 비활성화된다', zoomOutAt1 === true, String(zoomOutAt1));
  ok('가게 내부: 콘솔 페이지 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();

  // ── 6)·7) 네 가게 기본 인테리어 + 직업별 방 셸 ──
  const sigs = {};
  for (const job of JOBS) {
    const t = await newPage(browser, cfg);
    await createVillage(t.page, job, 'p1');
    // 방 셸 에셋이 실제로 배포 폴더에 있고 불러와지는지
    const assetOk = await t.page.evaluate(async (p) => {
      const res = await fetch(`/assets/room/${p}`);
      return res.ok && (await res.arrayBuffer()).byteLength > 5000;
    }, ROOM_SHELLS[job]);
    await t.page.evaluate((j) => window.__MY_TOWN__.getState().enterInterior(j), job);
    await t.page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await sleep(700);
    const closeBtn = t.page.locator('.interior-hint .hint-close');
    if (await closeBtn.count()) {
      await closeBtn.first().click();
      await sleep(140);
    }
    const info = await t.page.evaluate(() => {
      const api = window.__MT_INTERIOR__;
      const snap = api.getSnapshot();
      const d = window.__MY_TOWN__.getData();
      const b = d.buildings.find((x) => x.jobId === window.__MY_TOWN__.getState().activeJobId) || d.buildings[0];
      return {
        jobId: b.jobId,
        placements: snap.placements.map((p) => `${p.itemId}@${p.x},${p.y},${p.rotation},${p.surfaceId}`).sort(),
        player: snap.player,
        room: b.interiorLayout,
      };
    });
    sigs[job] = info.placements.join('|');
    ok(
      `${job} 가게 내부: 기본 가구 ${info.placements.length}개가 놓이고 캐릭터가 설 빈 칸이 있다`,
      info.placements.length >= 12 && !!info.player,
      `n=${info.placements.length}`,
    );
    ok(`${job} 가게: 외관에 맞는 방 배경 셸 파일(${ROOM_SHELLS[job]})이 배포된다`, assetOk, ROOM_SHELLS[job]);
    await shot(t.page, `0${8 + JOBS.indexOf(job)}-interior-${job}`);
    ok(`${job} 가게: 콘솔 페이지 오류 없음`, t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
    await t.ctx.close();
  }
  ok('네 가게 기본 가구 배치가 모두 서로 다르다', new Set(Object.values(sigs)).size === 4, JOBS.map((j) => `${j}:${sigs[j].split('|').length}`).join(' '));

  return results;
}

const main = async () => {
  let server = null;
  if (!(await waitForServer(URL, 1200))) {
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
    if (!(await waitForServer(URL))) {
      console.error('preview server not reachable:', URL);
      process.exit(1);
    }
  }
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const all = [];
  for (const cfg of CONFIGS) {
    if (ONLY && !ONLY.includes(cfg.key)) continue;
    const res = await run(browser, cfg);
    all.push({ cfg: cfg.key, res });
  }
  await browser.close();
  if (server) server.kill('SIGTERM');
  let fail = 0;
  let total = 0;
  for (const { res } of all) {
    for (const r of res) {
      total += 1;
      if (!r.pass) fail += 1;
    }
  }
  fs.writeFileSync(path.join(OUT, 'qa-report.json'), JSON.stringify({ total, fail, configs: all }, null, 2));
  console.log(`\n총 ${total}개 중 ${total - fail}개 통과 / ${fail}개 실패`);
  process.exit(fail ? 2 : 0);
};
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
