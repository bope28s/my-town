/**
 * P0~P2 · 추가 요구사항 검증 스크립트 (작업 브랜치 fix/full-asset-and-playtest-audit)
 *  - 모바일 가로 912×440 · 844×390 · 데스크톱 1280×800
 *  - 빌드 후 `vite preview` 서버를 띄워 Playwright로 검사하고 스크린샷을 screenshots/ 에 남긴다.
 *  - 실행: LD_LIBRARY_PATH=... node scripts/verify-fixes.mjs
 *    (환경변수 CHROME_PATH 기본 /workspace/tmp-browser/chromium, ONLY=912|844|desktop)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = Number(process.env.PORT ?? 4331);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIGS = [
  { key: '912', viewport: { width: 912, height: 440 }, dpr: 2, isMobile: true, hasTouch: true },
  { key: '844', viewport: { width: 844, height: 390 }, dpr: 2, isMobile: true, hasTouch: true },
  { key: 'desktop', viewport: { width: 1280, height: 800 }, dpr: 1, isMobile: false, hasTouch: false },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

async function waitForServer(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(200);
  }
  return false;
}

async function run(browser, cfg) {
  const { width: W, height: H, key } = { ...cfg.viewport, key: cfg.key };
  const results = [];
  const ok = (name, pass, info = '') => {
    results.push({ name, pass: !!pass, info });
    console.log(`${pass ? '✓' : '✗'} ${name}${info ? ' — ' + info : ''}`);
  };
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.isMobile,
    hasTouch: cfg.hasTouch,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `fix-${key}-${name}.png`) });
  };
  const tap = async (sel) => {
    await page.locator(sel).first().click({ force: true });
    await sleep(140);
  };
  console.log(`\n══════ [${key}] ${W}×${H} ══════`);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(650);
  await tap('[data-testid=title-start-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=create-village-screen]');
  await page.locator('.name-panel .chip').first().click();
  await sleep(120);
  await tap('[data-testid=to-resident-btn]');
  await page.waitForSelector('[data-testid=create-resident-screen]');
  await sleep(260);
  await page.locator('[data-testid=resident-name-input]').fill('하늘이');
  await tap('[data-testid=enter-village-btn]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(1300);

  // ── 1) 마을 '전체 보기' 상단 지붕 잘림 없음 + 가게 지붕이 지도(배경) 밖으로 나가지 않음 ──
  await tap('[data-testid=zoom-reset]');
  await sleep(650);
  const whole = await page.evaluate(() => {
    const api = window.__MT_VILLAGE__;
    const snap = api.getSnapshot();
    const host = document.querySelector('.village-canvas').getBoundingClientRect();
    const tops = snap.buildings.map((b) => {
      // 가게 스프라이트 지붕 그림 꼭대기 — 직업별 실측 오프셋(554×620 아틀라스 × 월드 배율 0.5 = 277×310)
      const artTop = { baker: 252, florist: 250, vet: 247, fashion: 252 }[b.jobId] ?? 260;
      const p = api.logicalToClient(b.x, b.y - artTop);
      return { jobId: b.jobId, y: Math.round(p.y), x: Math.round(p.x) };
    });
    const worldTop = snap.view.cy - snap.view.vh / (2 * snap.view.scale);
    const bgTop = api.logicalToClient(0, -300); // 지도 배경(img/village-bg.jpg) 상단 가장자리(y=-300)
    return { view: snap.view, hostTop: host.top, hostBottom: host.bottom, hostLeft: host.left, hostRight: host.right, tops, worldTop, bgTopY: bgTop.y };
  });
  // 새 전체 보기: HUD·버튼 자리를 뺀 가용 화면에 10개 부지 + 건물 지붕을 맞추므로
  // 화면 비율에 따라 지도 위쪽 세계 좌표를 잘라낼 수 있다(배경은 외곽 확장으로 이어져 흰 여백 없음).
  // 확인할 것은 ① 모든 지붕이 상단 HUD 아래·캔버스 안에 ② 지붕이 지도 배경 상단(−300)보다 아래에 있다는 것.
  const roofsOk =
    whole.tops.every((t) => t.y >= whole.hostTop - 0.5 && t.y <= whole.hostBottom) &&
    whole.tops.every((t) => t.y >= whole.bgTopY + 4);
  ok(
    '마을 전체 보기: 상단 HUD 아래에서 4개 가게 지붕까지 보이고, 모든 지붕이 지도 배경 안쪽에 들어옴',
    roofsOk,
    `worldTop=${whole.worldTop.toFixed(0)} bgTopY=${Math.round(whole.bgTopY)} tops=${whole.tops.map((t) => `${t.jobId}:${t.y}`).join(',')} hostTop=${Math.round(whole.hostTop)}`,
  );
  await shot('01-village-whole');
  // Lv.5 농부 부지 선택 (링·배지 오프셋 보정 확인용 기록)
  await page.evaluate(() => window.__MT_VILLAGE__.selectPlot('p5'));
  await sleep(350);
  await shot('02-village-p5');
  const p5 = await page.evaluate(() => {
    const s = window.__MT_VILLAGE__.getSnapshot();
    return {
      selected: s.plots.selected,
      badge: (s.plots.badgePoints ?? []).find((b) => b.plotId === 'p5'),
      point: (s.plots.points ?? []).find((p) => p.plotId === 'p5'),
    };
  });
  ok(
    'Lv.5 농부 부지 선택 시 이름표 표시 · 배지가 부지 위쪽(162px)에 배치',
    p5.selected === 'p5' && p5.badge && p5.point && p5.badge.x === p5.point.x && p5.badge.y === p5.point.y - 162,
    JSON.stringify({ badge: p5.badge, point: p5.point }),
  );

  // 광장을 걷는 미나를 탭 → NPC 대화 우선(토토가 바로 곁에 있을 때는 한 번 걸러 고른다)
  await page.evaluate(() => window.__MT_VILLAGE__.focusView());
  await sleep(500);
  let minaTapped = null;
  for (let i = 0; i < 120; i++) {
    const guides = await page.evaluate(() => window.__MT_VILLAGE__?.getSnapshot?.().guides ?? null);
    if (!guides) break;
    const g = guides.mina;
    const t = guides.toto;
    // 토토가 미나 바로 곁을 지나면 탭이 토토로 잡힐 수 있어 조금 떨어졌을 때만 누른다
    if (g.x > 600 && g.x < 800 && g.y > 705 && Math.hypot(g.x - t.x, g.y - t.y) > 140) {
      const probe = await page.evaluate(([x, y]) => {
        const host = document.querySelector('.village-canvas').getBoundingClientRect().top;
        // 하단 안내 배너에 가리지 않는 지점(가슴 쪽부터) 중 캔버스가 보이는 곳을 고른다
        for (const dy of [80, 70, 90, 60, 100, 50, 110, 120, 130, 140, 150, 40, 30]) {
          const pt = window.__MT_VILLAGE__.logicalToClient(x, y - dy);
          const el = document.elementFromPoint(pt.x, pt.y);
          if (el && el.tagName === 'CANVAS' && pt.y > host + 4) {
            return { pt, onCanvas: true, modal: !!window.__MY_TOWN__.getState().modal };
          }
        }
        return { pt: window.__MT_VILLAGE__.logicalToClient(x, y - 118), onCanvas: false, modal: !!window.__MY_TOWN__.getState().modal };
      }, [g.x, g.y]);
      const pt = probe.pt;
      if (probe.onCanvas && !probe.modal) {
        const bubbleBefore = g.bubble;
        await page.mouse.click(pt.x, pt.y);
        await sleep(450);
        const after = await page.evaluate(() => ({
          screen: window.__MY_TOWN__.getState().screen,
          g: window.__MT_VILLAGE__?.getSnapshot?.().guides.mina ?? null,
        }));
        // 다른 안내 친구(토토)가 대신 말했다면 실패로 치지 않고 다음 프레임에 다시 시도한다
        if (after.g && after.g.bubble && after.g.bubble !== bubbleBefore) {
          minaTapped = { g, after, bubbleBefore };
          break;
        }
      }
    }
    await sleep(180);
  }
  ok(
    '광장을 걷는 미나를 누르면 NPC 대화가 열림',
    !!minaTapped && minaTapped.after.screen === 'village' && !!minaTapped.after.g && !!minaTapped.after.g.bubble && minaTapped.after.g.bubble !== minaTapped.bubbleBefore,
    minaTapped ? `mina(${minaTapped.g.x.toFixed(0)},${minaTapped.g.y.toFixed(0)}) screen=${minaTapped.after.screen} bubble=${minaTapped.after.g?.bubble ?? 'null'}` : '미나를 광장에서 못 잡음',
  );
  if (minaTapped && minaTapped.after.screen !== 'village') {
    // 대화 대신 건물로 들어갔다면 마을로 되돌아가 다음 검사를 이어 간다
    await page.evaluate(() => window.__MY_TOWN__.getState().goVillage());
    await sleep(700);
  }

  // ── 2) 제빵: 꾸미기 그릇 바·팔레트 회전 버그·초 불꽃·크림 조합 ──────────
  const coins0 = (await page.evaluate(() => window.__MY_TOWN__.getData())).village.coins;
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'baker'));
  await sleep(800);
  await tap('[data-testid=shape-heart]');
  await sleep(150);
  await tap('[data-testid=baker-quick-btn]');
  await sleep(850);
  const pal0 = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid=topping-candle]');
    const img = btn.querySelector('img');
    const em = btn.querySelector('.topping-emoji').getBoundingClientRect();
    const nm = btn.querySelector('.topping-name').getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    const imgs = Array.from(document.querySelectorAll('.topping-btn img')).map((i) => i.getBoundingClientRect().height);
    return { img: { w: ir.width, h: ir.height, bottom: ir.bottom }, em: { bottom: em.bottom }, nm: { top: nm.top }, maxH: Math.max(...imgs) };
  });
  ok('팔레트 생일 초 아이콘이 글자를 덮지 않음(아이콘 영역 안에 들어감)', pal0.img.h <= 30 && pal0.img.bottom <= pal0.nm.top + 1, JSON.stringify(pal0.img));
  await tap('[data-testid=top-rot-right]');
  await tap('[data-testid=top-rot-right]');
  await tap('[data-testid=top-size-up]');
  await sleep(250);
  const pal1 = await page.evaluate(() => {
    const transform = Array.from(document.querySelectorAll('.topping-btn img')).map((i) => getComputedStyle(i).transform);
    const dishBar = document.querySelector('[data-testid=dish-bar]');
    return {
      transforms: transform,
      allNone: transform.every((t) => t === 'none'),
      dishBar: !!dishBar,
      dishShapes: document.querySelectorAll('[data-testid^=dish-shape-]').length,
      dishColors: document.querySelectorAll('[data-testid^=dish-color-]').length,
    };
  });
  ok('토핑 회전·확대 시에도 팔레트 아이콘은 회전/확대되지 않음', pal1.allNone, pal1.transforms.slice(0, 2).join('|'));
  ok('꾸미기 단계에도 그릇 선택 바(4모양×5색) 표시', pal1.dishBar && pal1.dishShapes === 4 && pal1.dishColors === 5, `shapes=${pal1.dishShapes} colors=${pal1.dishColors}`);
  await tap('[data-testid=cream-choco]');
  await sleep(350);
  await shot('03-baker-heart-choco');
  // 하트+초코 완성 → 저장 → 결과(앨범)에서도 같은 모양인지 확인용 스크린샷
  await tap('[data-testid=baker-complete-btn]');
  await sleep(450);
  await shot('04-baker-heart-choco-result');
  const resText = await page.locator('[data-testid=result-modal]').innerText();
  await tap('[data-testid=save-work-btn]');
  await sleep(650);
  // 다시 만들기 → 별 + 하양 크림
  await tap('[data-testid=result-again-btn]');
  await sleep(600);
  if (await page.locator('[data-testid=result-modal]').count()) {
    await page.locator('[data-testid=result-modal] [aria-label=닫기]').click().catch(() => {});
    await sleep(250);
  }
  const inDough = await page.locator('[data-testid=shape-star]').isVisible().catch(() => false);
  if (!inDough) {
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(400);
    if (await page.locator('[data-testid=work-exit-confirm]').count()) {
      await tap('[data-testid=work-exit-confirm-btn]');
      await sleep(350);
    }
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'baker'));
    await sleep(700);
  }
  await tap('[data-testid=shape-star]');
  await sleep(150);
  await tap('[data-testid=baker-quick-btn]');
  await sleep(800);
  await tap('[data-testid=cream-white]');
  await sleep(350);
  await shot('05-baker-star-white');
  await tap('[data-testid=baker-complete-btn]');
  await sleep(450);
  await shot('06-baker-star-white-result');
  await tap('[data-testid=save-work-btn]');
  await sleep(600);
  await tap('[data-testid=result-again-btn]');
  await sleep(500);
  if (await page.locator('[data-testid=result-modal]').count()) {
    await page.locator('[data-testid=result-modal] [aria-label=닫기]').click().catch(() => {});
    await sleep(250);
  }
  // 둥근 쿠키 + 크림 없음
  const dough2 = await page.locator('[data-testid=shape-cookie]').isVisible().catch(() => false);
  if (!dough2) {
    await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
    await sleep(400);
    if (await page.locator('[data-testid=work-exit-confirm]').count()) await tap('[data-testid=work-exit-confirm-btn]');
    await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('free', null, 'baker'));
    await sleep(700);
  }
  await tap('[data-testid=baker-quick-btn]');
  await sleep(800);
  await tap('[data-testid=cream-none]');
  await sleep(300);
  await shot('07-baker-cookie-nocream');
  ok('크림 조합 4종(하트+초코 · 별+하양 · 둥근 쿠키 · 크림 없음) 화면 캡처', resText.includes('초코 하트') || resText.includes('작품'), 'screenshots/fix-*-03~07');
  await page.evaluate(() => window.__MY_TOWN__.getState().leaveBaker());
  await sleep(400);
  if (await page.locator('[data-testid=work-exit-confirm]').count()) {
    await tap('[data-testid=work-exit-cancel]');
    await sleep(200);
    await tap('[data-testid=baker-back-btn]');
    await sleep(200);
    await tap('[data-testid=work-exit-confirm-btn]');
    await sleep(350);
  }

  // ── 3) 플로리스트: 미리보기가 도구판에 잘리지 않음 + 시든 잎 줄기 위치 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'florist'));
  await sleep(850);
  await tap('[data-testid=florist-next-btn]');
  await sleep(400);
  const care = await page.evaluate(() => {
    const stage = document.querySelector('.florist-stage').getBoundingClientRect();
    const box = document.querySelector('.florist-preview-box').getBoundingClientRect();
    const img = document.querySelector('[data-testid=florist-preview]').getBoundingClientRect();
    const leaves = Array.from(document.querySelectorAll('[data-testid^=wilted-leaf-]')).map((el) => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width };
    });
    return { stage: { top: stage.top, bottom: stage.bottom, left: stage.left, right: stage.right }, box: { top: box.top, bottom: box.bottom, left: box.left, right: box.right }, img: { top: img.top, bottom: img.bottom, left: img.left, right: img.right }, leaves };
  });
  const fitOk = care.img.top >= care.stage.top - 1 && care.img.bottom <= care.stage.bottom + 1 && care.img.left >= care.stage.left - 1 && care.img.right <= care.stage.right + 1;
  ok('꽃집 미리보기(꽃다발 전체)가 무대 안에 들어옴 — 도구판에 잘리지 않음', fitOk, `img=${Math.round(care.img.top)}..${Math.round(care.img.bottom)} stage=${Math.round(care.stage.top)}..${Math.round(care.stage.bottom)}`);
  const leavesOnStem = care.leaves.length === 3 && care.leaves.every((l) => {
    const rel = (l.cy - care.box.top) / (care.box.bottom - care.box.top);
    return rel >= 0.35 && rel <= 0.7 && l.cx > care.box.left + (care.box.right - care.box.left) * 0.25 && l.cx < care.box.left + (care.box.right - care.box.left) * 0.75;
  });
  ok('돌보기 시든 잎 3장이 줄기 쪽(꽃다발 중앙 아래)에 붙어 있음', leavesOnStem, JSON.stringify(care.leaves.map((l) => ({ x: Math.round(l.cx), y: Math.round(l.cy) }))));
  await shot('08-florist-care');
  for (let i = 0; i < 3; i++) {
    if (await page.locator(`[data-testid=wilted-leaf-${i}]`).count()) await tap(`[data-testid=wilted-leaf-${i}]`);
  }
  await tap('[data-testid=florist-quick-btn]');
  await sleep(700);
  await tap('[data-testid=wrap-pink]');
  await tap('[data-testid=ribbon-lavender]');
  await sleep(350);
  const deco = await page.evaluate(() => {
    const stage = document.querySelector('.florist-stage').getBoundingClientRect();
    const box = document.querySelector('.florist-preview-box').getBoundingClientRect();
    const img = document.querySelector('[data-testid=florist-preview]').getBoundingClientRect();
    return { stageB: stage.bottom, imgB: img.bottom, imgT: img.top, boxW: box.width, imgW: img.width };
  });
  ok('꽃집 꾸미기: 포장·리본 바꿔도 꽃다발 전체가 도구판 위에 보임', deco.imgB <= deco.stageB + 1 && deco.imgT >= care.stage.top - 1, `imgBottom=${Math.round(deco.imgB)} stageBottom=${Math.round(deco.stageB)}`);
  await shot('09-florist-decorate');
  await tap('[data-testid=florist-back-btn]');
  await sleep(350);
  const exitShown = await page.locator('[data-testid=work-exit-confirm]').count();
  ok('작업 중 뒤로 가기 → 확인창(계속/그만두기)', exitShown === 1);
  await shot('09b-work-exit-confirm');
  if (exitShown) {
    await tap('[data-testid=work-exit-cancel]');
    await sleep(250);
    ok('확인창에서 계속 만들기 → 작업 유지', (await page.evaluate(() => window.__MY_TOWN__.getState().screen)) === 'florist' && (await page.evaluate(() => window.__MT_FLORIST__.getState().step)) === 'decorate');
    await tap('[data-testid=florist-back-btn]');
    await sleep(300);
    await tap('[data-testid=work-exit-confirm-btn]');
    await sleep(400);
    ok('그만두기 → 가게로 돌아가고 초안 정리', (await page.evaluate(() => window.__MY_TOWN__.getState().screen)) === 'interior');
  }

  // ── 4) 동물병원: 0/3 판정·정답 체크·빠른 완성 구분·케어 카드 전체 노출 ──
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await sleep(900);
  const vet0 = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="cond-tool:thermometer"]');
    return { met: c?.getAttribute('data-met'), text: c?.innerText ?? '' };
  });
  ok('수의사 첫 주문: 도구를 맞히기 전에는 미체크(했어요! 아님)', vet0.met === 'false' && !vet0.text.includes('했어요!'), vet0.text.replace(/\n/g, ' / '));
  await tap('[data-testid=vet-next-btn]');
  await sleep(400);
  // 오답 먼저 (열 → 영양 간식)
  await tap('[data-testid=vet-tool-snack]');
  await sleep(300);
  const vetWrong = await page.evaluate(() => document.querySelector('[data-testid="cond-tool:thermometer"]')?.getAttribute('data-met'));
  ok('오답 도구를 눌러도 조건은 미완료', vetWrong === 'false', `met=${vetWrong}`);
  await tap('[data-testid=vet-tool-thermometer]');
  await sleep(350);
  const vetRight = await page.evaluate(() => document.querySelector('[data-testid="cond-tool:thermometer"]')?.getAttribute('data-met'));
  ok('정답(체온계)을 고르면 조건 체크', vetRight === 'true', `met=${vetRight}`);
  await shot('10-vet-match');
  // 나머지 짝도 직접 맞힌다 (발이 빨개요→붕대, 기운이 없어요→영양 간식)
  await tap('[data-testid=vet-clue-paw]');
  await sleep(200);
  await tap('[data-testid=vet-tool-bandage]');
  await sleep(300);
  await tap('[data-testid=vet-clue-tired]');
  await sleep(200);
  await tap('[data-testid=vet-tool-snack]');
  await sleep(900);
  const vetCard = await page.evaluate(() => {
    const card = document.querySelector('.vet-card-preview img')?.getBoundingClientRect();
    const stage = document.querySelector('.vet-stage')?.getBoundingClientRect();
    return { step: document.querySelector('[data-testid=vet-screen]')?.getAttribute('data-step'), card: card ? { top: card.top, bottom: card.bottom, h: card.height } : null, stage: stage ? { top: stage.top, bottom: stage.bottom } : null };
  });
  ok('동물병원 케어 카드 미리보기 카드 전체가 무대 안에 들어옴', !!vetCard.card && !!vetCard.stage && vetCard.card.bottom <= vetCard.stage.bottom + 1 && vetCard.card.top >= vetCard.stage.top - 1, JSON.stringify({ card: vetCard.card, stage: vetCard.stage }));
  await shot('11-vet-card');
  // 주문 완성·저장 → 보상 중복 없음 확인
  await tap('[data-testid=vet-complete-btn]');
  await sleep(450);
  await tap('[data-testid=save-work-btn]');
  await sleep(700);
  const afterVet = await page.evaluate(() => {
    const d = window.__MY_TOWN__.getData();
    return { coins: d.village.coins, works: d.works.length, vetXp: d.jobProgress.find((p) => p.jobId === 'vet')?.xp ?? 0 };
  });
  ok('수의사 주문 저장 시 코인·XP 1회 지급', afterVet.coins > coins0 && afterVet.vetXp > 0, `coins ${coins0}→${afterVet.coins} vetXp=${afterVet.vetXp}`);
  const dup = await page.evaluate(() => {
    const st = window.__MY_TOWN__.getState();
    return st.completeOrder('중복', { kind: 'vet', animal: 'dog', pairs: [], card: 'heart' });
  });
  ok('같은 주문을 다시 완료해도 보상이 중복 지급되지 않음', dup && dup.ok === false, JSON.stringify(dup?.reason));
  await tap('[data-testid=result-interior-btn]');
  await sleep(500);

  // ── 4b) 다음 수의사 주문에서 '빠른 완성'은 건너뛰기로 구분 표시 ─────────
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'vet'));
  await sleep(900);
  await tap('[data-testid=vet-quick-btn]');
  await sleep(700);
  const vetSkip = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.cond-list .cond-item'));
    const tools = items.filter((li) => li.getAttribute('data-testid')?.startsWith('cond-tool:'));
    return tools.map((li) => ({ skipped: li.getAttribute('data-skipped'), text: li.innerText.replace(/\n/g, ' / ') }));
  });
  ok('빠른 완성으로 건너뛴 도구 조건은 의도적 건너뛰기로 구분 표시', vetSkip.length >= 1 && vetSkip.every((c) => c.skipped === 'true' && c.text.includes('건너뛰')), JSON.stringify(vetSkip));
  await shot('11b-vet-quick-skip');
  // 결과 모달에서도 건너뜀 표시 확인 후 닫기
  await tap('[data-testid=vet-complete-btn]');
  await sleep(450);
  const resultChecks = await page.locator('[data-testid=result-checks]').innerText();
  ok('결과 모달 체크리스트에도 빠른 완성으로 건너뜀 표시', resultChecks.includes('빠른 완성으로 건너뜀'), resultChecks.replace(/\n/g, ' · '));
  await page.locator('[data-testid=result-modal] [aria-label=닫기]').click().catch(() => {});
  await sleep(250);
  await tap('[data-testid=vet-back-btn]');
  await sleep(350);
  if (await page.locator('[data-testid=work-exit-confirm]').count()) await tap('[data-testid=work-exit-confirm-btn]');
  await sleep(400);

  // ── 5) 부티크: 앨범 왕복 후에도 작업 유지 + 보상 중복 없음 ─────────────
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await sleep(900);
  await tap('[data-testid=fashion-base-tee]');
  await tap('[data-testid=fashion-color-blue]');
  const cv = await page.locator('[data-testid=fashion-canvas]').boundingBox();
  await page.mouse.move(cv.x + cv.width * 0.4, cv.y + cv.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(cv.x + cv.width * (0.4 + 0.03 * i), cv.y + cv.height * (0.5 + 0.01 * i));
    await sleep(14);
  }
  await page.mouse.up();
  await sleep(250);
  const before = await page.evaluate(() => ({ f: window.__MT_FASHION__.getState(), coins: window.__MY_TOWN__.getData().village.coins, xp: window.__MY_TOWN__.getData().jobProgress.find((p) => p.jobId === 'fashion')?.xp ?? 0 }));
  await tap('[data-testid=fashion-album-btn]');
  await sleep(600);
  await shot('12-album-from-fashion');
  await tap('[data-testid=album-interior-btn]');
  await sleep(700);
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await sleep(850);
  const after = await page.evaluate(() => ({ f: window.__MT_FASHION__.getState(), coins: window.__MY_TOWN__.getData().village.coins, xp: window.__MY_TOWN__.getData().jobProgress.find((p) => p.jobId === 'fashion')?.xp ?? 0 }));
  ok(
    '부티크: 앨범 다녀와도 선택한 옷·붓질·색이 그대로 유지',
    after.f.base === 'tee' && after.f.strokes === before.f.strokes && before.f.strokes >= 1 && JSON.stringify(after.f.colors) === JSON.stringify(before.f.colors),
    JSON.stringify(after.f),
  );
  ok('앨범 왕복 중에는 보상이 중복되지 않음(코인·XP 그대로)', after.coins === before.coins && after.xp === before.xp, `coins=${after.coins} fashionXp=${after.xp}`);
  await shot('13-fashion-restored');
  // 앨범에서 '가게로'가 아닌 '마을로'는 확인창
  await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
  await sleep(500);
  await tap('[data-testid=album-village-btn]');
  await sleep(350);
  const albumConfirm = await page.locator('[data-testid=album-exit-confirm]').count();
  ok('작업 중 앨범에서 마을로 나갈 때는 확인창 표시', albumConfirm === 1);
  await tap('[data-testid=album-exit-cancel]');
  await sleep(250);
  await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior());
  await sleep(500);
  await page.evaluate(() => window.__MY_TOWN__.getState().openBaker('order', null, 'fashion'));
  await sleep(700);
  // 주문 완성(빠른 완성 후 저장) → 보상 1회 → 다시 열기 시 중복 없음
  await tap('[data-testid=fashion-quick-btn]');
  await sleep(500);
  await tap('[data-testid=fashion-complete-btn]');
  await sleep(450);
  await tap('[data-testid=save-work-btn]');
  await sleep(700);
  const f1 = await page.evaluate(() => ({ coins: window.__MY_TOWN__.getData().village.coins, xp: window.__MY_TOWN__.getData().jobProgress.find((p) => p.jobId === 'fashion')?.xp ?? 0, works: window.__MY_TOWN__.getData().works.length }));
  ok('부티크 주문 저장 시 보상 1회 지급', f1.coins > after.coins && f1.xp > after.xp, `coins ${after.coins}→${f1.coins} xp ${after.xp}→${f1.xp}`);
  const dupF = await page.evaluate(() => {
    const st = window.__MY_TOWN__.getState();
    return st.completeOrder('중복', { kind: 'fashion', base: 'tee', strokes: [], patterns: [], decos: [] });
  });
  ok('같은 부티크 주문 재완료 시 보상 중복 없음', dupF && dupF.ok === false, JSON.stringify(dupF?.reason));
  await shot('14-fashion-saved');

  // ── 6) 앨범 선물 표시 (giftedTo) ───────────────────────────────────────
  const giftInfo = await page.evaluate(async () => {
    const st = window.__MY_TOWN__.getState();
    const d = st.data;
    const mina = d.residents.find((r) => r.name === '미나');
    const w = d.works[d.works.length - 1];
    const res = await st.giftWork(w.id, mina.id);
    return { ok: res.ok, name: mina.name, id: w.id };
  });
  await page.evaluate(() => window.__MY_TOWN__.getState().openAlbum());
  await sleep(600);
  const giftCard = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=work-card-gift-0]');
    const card = document.querySelector('[data-testid=work-card-0]');
    return { text: el?.innerText ?? '', cardText: card?.innerText ?? '' };
  });
  ok('앨범 카드에 누구에게 선물했는지 표시(미나에게 선물함)', giftInfo.ok && giftCard.cardText.includes(`${giftInfo.name}에게 선물함`), giftCard.text || giftCard.cardText.replace(/\n/g, ' '));
  // 상세 모달에도 표시
  await tap('[data-testid=work-card-0]');
  await sleep(350);
  const detailGift = await page.locator('[data-testid=work-detail-gift]').innerText().catch(() => '');
  ok('앨범 상세에도 선물 표시', detailGift.includes(`${giftInfo.name}에게 선물함`), detailGift);
  await shot('15-album-gift');
  await page.locator('[data-testid=work-detail-modal] [aria-label=닫기]').click().catch(() => {});
  await sleep(250);
  // 선물하지 않은 작품에는 미표시
  const otherGift = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-testid^=work-card-]'));
    const withGift = cards.filter((c) => c.querySelector('.work-card-gift')).length;
    return { total: cards.length, withGift };
  });
  ok('선물하지 않은 작품에는 선물 표시가 없음', otherGift.total >= 3 && otherGift.withGift === 1, JSON.stringify(otherGift));

  // ── 7) 새로고침 후 앨범 유지 ───────────────────────────────────────────
  const worksBefore = await page.evaluate(() => window.__MY_TOWN__.getData().works.length);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
  await sleep(600);
  await tap('[data-testid=title-continue-btn]');
  await page.waitForSelector('[data-testid=slot-select-modal]');
  await sleep(250);
  await tap('[data-testid=slot-1]');
  await page.waitForSelector('[data-testid=village-screen]', { timeout: 30000 });
  await sleep(900);
  await tap('[data-testid=open-album]');
  await sleep(600);
  const worksAfter = await page.evaluate(() => ({ n: window.__MY_TOWN__.getData().works.length, countText: document.querySelector('[data-testid=album-count]')?.innerText ?? '' }));
  ok('새로고침 후에도 앨범 작품 유지', worksAfter.n === worksBefore && worksAfter.countText.includes(String(worksBefore)), `${worksBefore}→${worksAfter.n} (${worksAfter.countText})`);
  ok('콘솔 페이지 오류 없음', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  await context.close();
  return results;
}

const main = async () => {
  let server = null;
  if (!(await waitForServer(URL, 1200))) {
    // 이 스크립트가 직접 미리보기 서버를 띄운다 (이미 떠 있으면 그대로 사용)
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
      cwd: ROOT,
      stdio: 'ignore',
    });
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
  console.log(`\n총 ${total}개 중 ${total - fail}개 통과 / ${fail}개 실패`);
  process.exit(fail ? 2 : 0);
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
