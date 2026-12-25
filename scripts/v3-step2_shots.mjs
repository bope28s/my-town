/**
 * v3 2단계 검증 + 스크린샷 (Playwright)
 *  - 주인공 상시 꾸미기: 상단 칩(이동·걷기 선택) vs 분리된 꾸미기(거울) 버튼, 기존 주민 꾸미기 화면 재사용,
 *    저장(saveGame) 후 마을·실내·앨범·상단 칩 즉시 반영
 *  - 동료 크루 자율 방문: 실내 자동 방문(첫 가게 1개 → 안내 친구 미나·토토), 다른 가게 개업 후 → 그 가게 동료 크루,
 *    방문 자리 분리·주인공과 겹침 0, 칭찬 말풍선이 상단 바/미니게임 버튼/도크/작업 도구를 가리지 않음
 *  - 대상 해상도: 667×320, 740×360, 912×440, 1280×800
 *  - 로컬: npm run build 후 vite preview / 라이브: URL=https://my-town-roan.vercel.app/ OUT=screenshots/v3-step2-live
 *  - 실행: node scripts/v3-step2_shots.mjs   (ONLY=912x440 로 일부만)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE = !!process.env.URL;
const OUT = process.env.OUT ? path.resolve(ROOT, process.env.OUT) : path.join(ROOT, 'screenshots', 'v3-step2');
const PORT = Number(process.env.PORT ?? 4342);
const URL = process.env.URL ?? `http://127.0.0.1:${PORT}/`;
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
      } catch {
        /* retry */
      }
      await sleep(200);
    }
    return false;
  })();
}

async function runViewport(browser, cfg) {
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

  const ctx = await browser.newContext({
    viewport: cfg.viewport,
    deviceScaleFactor: cfg.dpr,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${curStage}] ${msg.text()} @${(msg.location()?.url ?? '').split('/').pop()}:${msg.location()?.lineNumber ?? ''}`);
      console.log('    !! console.error at', curStage, JSON.stringify(msg.text()).slice(0, 160));
    }
  });
  page.on('pageerror', (err) => pageErrors.push(`[${curStage}] ${String(err)}`));

  const shot = async (p, name) => {
    if (process.env.NO_SHOT === '1') return;
    const file = path.join(dir, `${name}.png`);
    // 소프트웨어 GL(swiftshader)에서는 Pixi 렌더를 일시정지했다가 다시 켜는 것이 다음 화면의 셰이더를 흔들 수 있어
    // (1280×800 에서 빈 화면·깨진 텍스처가 보였다) 이 검증에서는 일시정지 없이 그대로 캡처한다.
    if (process.env.PAUSE === '1') {
      await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(true)).catch(() => {});
      await sleep(80);
    }
    try {
      await p.screenshot({ path: file });
    } catch {
      await sleep(300);
      await p.screenshot({ path: file });
    } finally {
      if (process.env.PAUSE === '1') await p.evaluate(() => window.__MT_PIXI_PAUSE__?.(false)).catch(() => {});
    }
    await sleep(140);
  };
  const tap = async (p, sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ timeout: 8000 });
  };
  const state = () => page.evaluate(() => window.__MY_TOWN__.getState());
  const isnap = () => page.evaluate(() => window.__MT_INTERIOR__.getSnapshot());

  try {
    // ── 0) 새 마을 시작: p1 · 꽃집 · 하늘이 ──
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(450);
    await tap(page, '[data-testid=title-start-btn]');
    await page.waitForSelector('[data-testid=slot-select-modal]');
    await sleep(220);
    await tap(page, '[data-testid=slot-1]');
    await page.waitForSelector('[data-testid=create-village-screen]');
    await sleep(260);
    await tap(page, '[data-testid=plot-pick-p1]');
    await tap(page, '[data-testid=job-card-florist]');
    await sleep(200);
    await tap(page, '[data-testid=to-resident-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(240);
    await page.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tap(page, '[data-testid=enter-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 15000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(900);

    // ── 1) 상단 칩 vs 분리된 꾸미기 버튼 ──
    curStage = 'chip-split';
    const bar = await page.evaluate(() => {
      const R = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
      };
      const chip = document.querySelector('[data-testid=player-chip]');
      const edit = document.querySelector('[data-testid=edit-protagonist-btn]');
      const barEl = document.querySelector('[data-testid=village-player-bar]');
      const stage = document.querySelector('[data-testid=village-canvas]')?.getBoundingClientRect() ?? null;
      return {
        chip: R(chip),
        edit: R(edit),
        bar: R(barEl),
        stage: stage && { l: stage.left, t: stage.top, r: stage.right, b: stage.bottom },
        chipText: chip?.textContent?.trim() ?? null,
        editAria: edit?.getAttribute('aria-label') ?? null,
        editTitle: edit?.getAttribute('title') ?? null,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    });
    const vis = (r) => !!r && r.w > 10 && r.h > 10;
    const gap = bar.chip && bar.edit ? bar.edit.l - bar.chip.r : -999;
    const chipsInside = bar.chip && bar.stage && bar.chip.l >= bar.stage.l - 1 && bar.chip.t >= bar.stage.t - 6 && bar.edit.r <= bar.stage.r + 1 && bar.edit.b <= bar.stage.b + 1;
    ok(
      '① 상단 칩 바로 옆에 분리된 꾸미기(거울) 버튼이 나란히 있고, 둘 다 화면 안에 보인다',
      vis(bar.chip) && vis(bar.edit) && gap >= 0 && gap <= 14 && Math.abs(bar.edit.cy - bar.chip.cy) <= 6 && bar.edit.w <= 140 && bar.edit.h >= 26 && chipsInside,
      JSON.stringify({ gap: Math.round(gap * 10) / 10, chip: bar.chip, edit: bar.edit, inside: chipsInside }),
    );
    ok(
      '① 칩에는 주인공 이름·직업이, 거울 버튼에는 꾸미기 안내(aria-label)가 있다',
      (bar.chipText ?? '').includes('하늘이') && (bar.chipText ?? '').includes('플로리스트') && (bar.editAria ?? '').includes('꾸미기'),
      JSON.stringify({ chipText: bar.chipText, editAria: bar.editAria }),
    );
    await shot(page, '01-village-chip-and-edit-btn');

    // ── 2) 칩 탭 = 카메라 이동·걷기 선택 (꾸미기 아님) ──
    curStage = 'chip-select';
    await tap(page, '[data-testid=player-chip]');
    await sleep(450);
    const sel = await page.evaluate(() => {
      const chip = document.querySelector('[data-testid=player-chip]');
      const st = window.__MY_TOWN__.getState();
      return {
        selected: chip.classList.contains('is-selected'),
        selectedAttr: chip.getAttribute('data-selected'),
        banner: !!document.querySelector('[data-testid=village-player-move-banner]'),
        screen: st.screen,
        createResident: !!document.querySelector('[data-testid=create-resident-screen]'),
        editDraft: st.draft?.mode ?? null,
        walk: window.__MT_VILLAGE__.getSnapshot().playerWalk.selected,
      };
    });
    ok(
      '② 칩을 누르면 (꾸미기 화면 없이) 주인공 선택·이동 안내가 뜬다 — 카메라 이동·걷기 선택 담당',
      sel.selected && sel.selectedAttr === 'true' && sel.banner && sel.screen === 'village' && !sel.createResident && sel.editDraft === null && sel.walk === true,
      JSON.stringify(sel),
    );
    await shot(page, '02-village-chip-selected');
    // 선택 해제
    await tap(page, '[data-testid=village-player-move-cancel]').catch(() => {});
    await sleep(250);

    // ── 3) 거울 버튼 = 주인공 꾸미기 화면(기존 주민 꾸미기 화면 재사용) ──
    curStage = 'open-edit';
    await tap(page, '[data-testid=edit-protagonist-btn]');
    await page.waitForSelector('[data-testid=create-resident-screen]', { timeout: 8000 });
    await sleep(350);
    const edit0 = await page.evaluate(() => {
      const root = document.querySelector('[data-testid=create-resident-screen]');
      const badge = document.querySelector('[data-testid=protagonist-edit-badge]');
      const save = document.querySelector('[data-testid=save-protagonist-btn]');
      const input = document.querySelector('[data-testid=resident-name-input]');
      const fixed = document.querySelector('[data-testid=dress-job-fixed]');
      const st = window.__MY_TOWN__.getState();
      const R = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { w: Math.round(b.width), h: Math.round(b.height) };
      };
      return {
        mode: root?.getAttribute('data-mode'),
        badgeText: badge?.textContent?.trim() ?? null,
        badge: R(badge),
        saveText: save?.textContent?.trim() ?? null,
        save: R(save),
        inputValue: input?.value ?? null,
        jobText: fixed?.textContent?.trim() ?? null,
        draftMode: st.draft?.mode ?? null,
        draftReturn: st.draft?.returnScreen ?? null,
        screen: st.screen,
        hasTabs: !!document.querySelector('[data-testid=dress-tab-hair]') && !!document.querySelector('[data-testid=dress-tab-outfit]') && !!document.querySelector('[data-testid=dress-tab-accessory]'),
        editBtnVisible: !!document.querySelector('[data-testid=edit-protagonist-btn]'),
      };
    });
    ok(
      '③ 거울 버튼을 누르면 기존 주민 꾸미기 화면이 주인공 편집 모드로 열린다 (이름·머리·옷·소품 탭 재사용)',
      edit0.mode === 'edit-protagonist' && edit0.draftMode === 'edit-protagonist' && edit0.screen === 'create-resident' && edit0.inputValue === '하늘이' && edit0.hasTabs && !!edit0.save && (edit0.saveText ?? '').includes('저장') && (edit0.jobText ?? '').includes('직업은 그대로'),
      JSON.stringify(edit0),
    );
    await shot(page, '03-edit-protagonist-screen');

    // ── 4) 외형·이름 바꾸기 ──
    curStage = 'edit-change';
    await tap(page, '[data-testid=dress-tab-hair]');
    await sleep(150);
    await tap(page, '[data-testid=hair-bun]');
    await sleep(120);
    await tap(page, '[data-testid=dress-tab-outfit]');
    await sleep(150);
    await tap(page, '[data-testid=outfit-overalls]');
    await sleep(120);
    await tap(page, '[data-testid=dress-tab-accessory]');
    await sleep(150);
    await tap(page, '[data-testid=accessory-glasses]');
    await sleep(150);
    await page.locator('[data-testid=resident-name-input]').fill('별이');
    await sleep(250);
    const draftInfo = await page.evaluate(() => {
      const st = window.__MY_TOWN__.getState();
      const plate = document.querySelector('.dress-nameplate .resident-name')?.textContent?.trim() ?? null;
      return { name: st.draft?.residentName, app: st.draft?.appearance, plate };
    });
    ok(
      '④ 이름·머리·옷·소품을 바꾸면 미리보기와 초안이 바로 따라온다',
      draftInfo.name === '별이' && draftInfo.plate === '별이' && draftInfo.app?.hairStyle === 'bun' && draftInfo.app?.outfitStyle === 'overalls' && draftInfo.app?.accessory === 'glasses',
      JSON.stringify({ name: draftInfo.name, plate: draftInfo.plate, hair: draftInfo.app?.hairStyle, outfit: draftInfo.app?.outfitStyle, acc: draftInfo.app?.accessory }),
    );
    await shot(page, '04-edit-protagonist-changed');

    // ── 5) 저장 → 마을 반영 + IndexedDB 반영 ──
    curStage = 'save-edit';
    await tap(page, '[data-testid=save-protagonist-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 12000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(900);
    const afterSave = await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      const p = st.data.residents.find((r) => r.id === st.data.village.protagonistId) ?? st.data.residents.find((r) => !r.isGuide);
      const chip = document.querySelector('[data-testid=player-chip]');
      const v = window.__MT_VILLAGE__.getSnapshot();
      const dbResident = await new Promise((resolve) => {
        const req = indexedDB.open('my-town-db');
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['residents', 'slots'], 'readonly');
          const g = tx.objectStore('residents').get(p.id);
          g.onsuccess = () => {
            const s = tx.objectStore('slots').get(1);
            s.onsuccess = () => resolve({ resident: g.result ? { name: g.result.name, appearance: g.result.appearance, jobId: g.result.jobId } : null, revision: s.result?.revision ?? null });
          };
        };
      });
      return {
        screen: st.screen,
        draft: st.draft,
        toast: st.toast?.text ?? null,
        data: { name: p.name, jobId: p.jobId, appearance: p.appearance, protagonistId: st.data.village.protagonistId, revision: st.data.slot.revision },
        chipText: chip?.textContent?.trim() ?? null,
        villageGuides: v.guides && { player: v.guides.player ? { x: Math.round(v.guides.player.x), y: Math.round(v.guides.player.y), tag: v.guides.player.tag ?? null, bubble: v.guides.player.bubble ?? null } : null },
        playerPoint: window.__MT_VILLAGE__.getPlayerClientPoint(),
        dbResident,
        saveConflict: st.saveConflict,
      };
    });
    ok(
      '⑤ 저장하면 마을로 돌아오고 상단 칩·마을 속 주인공·저장 데이터가 새 이름(별이)과 새 외형(번머리·멜빵·안경)으로 즉시 바뀐다',
      afterSave.screen === 'village' && afterSave.draft === null && afterSave.data.name === '별이' && afterSave.data.jobId === 'florist' && afterSave.data.appearance.hairStyle === 'bun' && afterSave.data.appearance.outfitStyle === 'overalls' && afterSave.data.appearance.accessory === 'glasses' && (afterSave.chipText ?? '').includes('별이') && !!afterSave.playerPoint && !!afterSave.villageGuides?.player && afterSave.saveConflict === false,
      JSON.stringify({ screen: afterSave.screen, data: afterSave.data, chipText: afterSave.chipText, villageGuides: afterSave.villageGuides, playerPoint: afterSave.playerPoint, toast: afterSave.toast }),
    );
    ok(
      '⑤ saveGame 으로 IndexedDB 에도 새 이름·외형·(revision 증가)이 저장됐다',
      afterSave.dbResident?.resident?.name === '별이' && afterSave.dbResident?.resident?.appearance?.hairStyle === 'bun' && afterSave.dbResident?.resident?.appearance?.accessory === 'glasses' && afterSave.dbResident?.resident?.jobId === 'florist' && afterSave.dbResident?.revision >= 2,
      JSON.stringify(afterSave.dbResident),
    );
    await shot(page, '05-village-after-edit');

    // ── 6) 앨범 열기 → 새 이름의 주인공 데이터 그대로, 오류 없이 화면 전환 ──
    curStage = 'album';
    await tap(page, '[data-testid=open-album]');
    await page.waitForSelector('[data-testid=album-screen]', { timeout: 8000 });
    await sleep(500);
    const album = await page.evaluate(() => {
      const st = window.__MY_TOWN__.getState();
      const p = st.data.residents.find((r) => r.id === st.data.village.protagonistId);
      return { screen: st.screen, name: p?.name, hair: p?.appearance?.hairStyle, albumVisible: !!document.querySelector('[data-testid=album-screen]') };
    });
    ok('⑥ 앨범 화면에서도 주인공 데이터가 새 이름·외형으로 유지된다', album.albumVisible && album.name === '별이' && album.hair === 'bun', JSON.stringify(album));
    await shot(page, '06-album-after-edit');
    await tap(page, '[data-testid=album-village-btn]');
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(700);

    // ── 7) 실내: 첫 가게 1개 → 안내 친구 자율 방문 + 칭찬 말풍선 ──
    curStage = 'interior-guide';
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 12000 });
    await sleep(500);

    // 실내에서도 주인공 이름이 새 이름(별이)인지: 주인공을 눌러 이동 안내 배너의 이름을 본다
    const pp0 = await page.evaluate(() => window.__MT_INTERIOR__.getPlayerClientPoint());
    let interiorPlayerName = null;
    if (pp0) {
      await page.mouse.click(pp0.x, pp0.y);
      await sleep(350);
      interiorPlayerName = await page.evaluate(() => document.querySelector('[data-testid=player-move-banner] .pending-name')?.textContent?.trim() ?? null);
      await tap(page, '[data-testid=player-move-cancel]').catch(() => {});
      await sleep(250);
    }
    ok('⑦ 실내에서 주인공을 누르면 이동 안내에 새 이름(별이)이 나온다', interiorPlayerName === '별이', JSON.stringify({ interiorPlayerName, pp0 }));

    // 자동 방문을 기다린다 (거울/꾸미기 조작 없이 가만히 있어도 놀러 옴)
    let auto = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      const s = await isnap();
      if (s.visitor && s.visitor.state === 'staying' && s.visitor.bubble && s.visitor.bubble.life < s.visitor.bubble.dur * 0.8 && s.visitor.bubble.life > 0) {
        auto = { snap: s, waitMs: Date.now() - t0 };
        break;
      }
      await sleep(120);
    }
    curStage = 'interior-guide-shot';
    if (auto) await shot(page, '07-interior-guide-visit');
    const guide = auto?.snap ?? null;
    ok('⑦ 실내에 가만히 있어도 방문 안내가 자동으로 와서 머물며 칭찬 말풍선을 띄운다 (첫 가게 1개 → 안내 친구)',
      !!guide && guide.visitor?.kind === 'guide' && ['미나', '토토'].includes(guide.visitor?.name) && guide.visitor?.bubble?.text?.length > 4,
      JSON.stringify({ waitMs: auto?.waitMs ?? null, visitor: guide?.visitor && { name: guide.visitor.name, kind: guide.visitor.kind, jobId: guide.visitor.jobId, col: guide.visitor.col, row: guide.visitor.row, state: guide.visitor.state, bubble: guide.visitor.bubble?.text } }),
    );

    if (guide) {
      const liveCheck = await page.evaluate(() => {
        const api = window.__MT_INTERIOR__;
        const s = api.getSnapshot();
        const host = document.querySelector('[data-testid=interior-canvas]').getBoundingClientRect();
        const rect = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          if (b.width < 2 || b.height < 2) return null;
          return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
        };
        const view = api.getView();
        const p = s.player;
        const pw = 90 * view.scale;
        const ph = 128 * view.scale;
        const playerRect = p
          ? { l: host.left + view.ox + p.x * view.scale - pw / 2, t: host.top + view.oy + (p.y - 128) * view.scale, r: host.left + view.ox + p.x * view.scale + pw / 2, b: host.top + view.oy + p.y * view.scale, w: pw, h: ph }
          : null;
        const v = s.visitor;
        const overlays = {
          hud: rect('.interior-screen .hud'),
          bakeBtn: rect('[data-testid=bake-start-btn]'),
          dock: rect('[data-testid=furniture-dock]'),
          stageTools: rect('.stage-tools'),
          zoom: rect('.interior-zoom'),
          growth: rect('[data-testid=growth-goal]'),
        };
        const bubble = v?.bubble?.client ?? null;
        // 방문 크루 몸 위에 DOM 이 덮고 있지 않은지(터치를 가로채지 않음) — 점 중앙·아래쪽에서 히트 테스트
        const vc = v ? { x: v.bodyClient.left + v.bodyClient.width / 2, y: v.bodyClient.top + v.bodyClient.height * 0.6 } : null;
        const hit = vc ? document.elementFromPoint(vc.x, vc.y) : null;
        const bakeRect = rect('[data-testid=bake-start-btn]');
        const bakeHit = bakeRect ? document.elementFromPoint((bakeRect.l + bakeRect.r) / 2, (bakeRect.t + bakeRect.b) / 2) : null;
        const bakeBtn = document.querySelector('[data-testid=bake-start-btn]');
        return {
          host: { l: host.left, t: host.top, r: host.right, b: host.bottom },
          view: { scale: view.scale, ox: view.ox, oy: view.oy, vw: view.vw, vh: view.vh },
          visitor: v,
          player: p && { col: p.col, row: p.row, x: p.x, y: p.y },
          playerRect,
          slots: api.getVisitorSlots(),
          overlays,
          bubble,
          hitTag: hit?.tagName ?? null,
          hitTestId: hit?.getAttribute?.('data-testid') ?? hit?.closest?.('[data-testid]')?.getAttribute('data-testid') ?? null,
          bakeHitInside: !!bakeHit && !!bakeBtn && (bakeHit === bakeBtn || bakeBtn.contains(bakeHit)),
        };
      });
      const inter = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
      const lift = (r) => r && { l: r.l ?? r.left, t: r.t ?? r.top, r: r.r ?? (r.left + r.width), b: r.b ?? (r.top + r.height) };
      const vb = lift(liveCheck.visitor.bodyClient);
      const bb = lift(liveCheck.bubble);
      const slotOk = liveCheck.slots.some(([c, r]) => c === liveCheck.visitor.col && r === liveCheck.visitor.row) && liveCheck.visitor.col === liveCheck.visitor.slot[0] && liveCheck.visitor.row === liveCheck.visitor.slot[1];
      const cellDiff = liveCheck.player && (liveCheck.player.col !== liveCheck.visitor.col || liveCheck.player.row !== liveCheck.visitor.row);
      const bodyOverlap = inter(vb, liveCheck.playerRect) ? 1 : 0;
      ok(
        '⑦ 방문 크루는 주인공과 다른 「방문 자리(VISITOR_SPOT_SLOTS)」에 서고, 주인공 스프라이트와 겹치지 않는다 (겹침 0)',
        slotOk && !!cellDiff && bodyOverlap === 0,
        JSON.stringify({ slot: liveCheck.visitor.slot, col: liveCheck.visitor.col, row: liveCheck.visitor.row, player: liveCheck.player, bodyOverlap, slots: liveCheck.slots }),
      );
      const bubbleInHost = bb && bb.l >= liveCheck.host.l - 1 && bb.t >= liveCheck.host.t - 1 && bb.r <= liveCheck.host.r + 1 && bb.b <= liveCheck.host.b + 1;
      const covered = Object.entries(liveCheck.overlays).filter(([, r]) => inter(bb, r)).map(([k]) => k);
      ok(
        '⑦ 칭찬 말풍선은 실내 무대 안에 있고, 상단 바·주문 버튼·가구 도크·작업 도구·확대 버튼·성장 배지를 가리지 않는다',
        bubbleInHost && covered.length === 0,
        JSON.stringify({ bubble: bb, host: liveCheck.host, covered, text: liveCheck.visitor.bubble?.text }),
      );
      ok(
        '⑦ 방문 크루 위를 눌러도 DOM 이 가로채지 않고(캔버스로 전달), 주문 버튼은 그대로 누를 수 있다',
        liveCheck.hitTag === 'CANVAS' && liveCheck.bakeHitInside === true,
        JSON.stringify({ hitTag: liveCheck.hitTag, hitTestId: liveCheck.hitTestId, bakeHitInside: liveCheck.bakeHitInside }),
      );
    }

    // ── 8) 두 번째 가게(동물병원) 개업 → 실내 방문 크루가 그 가게 동료(콩이)로 바뀐다 ──
    curStage = 'build-second';
    await page.evaluate(async () => {
      const st = window.__MY_TOWN__.getState();
      await st._saveNow({ ...st.data, village: { ...st.data.village, coins: 5000 } });
      window.__MY_TOWN__.getState().openBuildShop('p3');
      window.__MY_TOWN__.getState().beginBuildShop('vet', '몽글 동물병원');
      window.__MY_TOWN__.getState().updateDraft({ residentName: '콩이' });
      await window.__MY_TOWN__.getState().confirmBuildShop();
      await new Promise((r) => setTimeout(r, 200));
      await window.__MY_TOWN__.getState()._saveNow(window.__MY_TOWN__.getData());
    });
    await page.waitForSelector('[data-testid=village-screen]', { timeout: 10000 });
    await page.waitForFunction(() => !!window.__MT_VILLAGE__, null, { timeout: 12000 });
    await sleep(800);
    await page.evaluate(() => window.__MY_TOWN__.getState().enterInterior('florist'));
    await page.waitForSelector('[data-testid=interior-screen]', { timeout: 8000 });
    await page.waitForFunction(() => !!window.__MT_INTERIOR__, null, { timeout: 12000 });
    await sleep(450);

    curStage = 'interior-crew';
    // 자동 방문(또는 즉시 방문) — 종류를 가리지 않고 동료 크루가 오는지 확인
    const forced = await page.evaluate(() => window.__MT_INTERIOR__.forceVisit());
    let crew = null;
    const t1 = Date.now();
    while (Date.now() - t1 < 20000) {
      const s = await isnap();
      if (s.visitor && s.visitor.state === 'staying' && s.visitor.bubble && s.visitor.bubble.life < s.visitor.bubble.dur * 0.8 && s.visitor.bubble.life > 0) {
        crew = s;
        break;
      }
      await sleep(120);
    }
    await shot(page, '08-interior-crew-visit');
    ok(
      '⑧ 다른 가게가 열리면 그 가게의 동료 크루(동물병원 · 콩이)가 놀러 와 칭찬 말풍선을 띄운다',
      forced === true && !!crew && crew.visitor?.kind === 'crew' && crew.visitor?.name === '콩이' && crew.visitor?.jobId === 'vet' && (crew.visitor?.bubble?.text ?? '').length > 4,
      JSON.stringify({ forced, visitor: crew?.visitor && { name: crew.visitor.name, kind: crew.visitor.kind, jobId: crew.visitor.jobId, slot: crew.visitor.slot, bubble: crew.visitor.bubble?.text } }),
    );
    if (crew) {
      const crewDom = await page.evaluate(() => {
        const api = window.__MT_INTERIOR__;
        const s = api.getSnapshot();
        const host = document.querySelector('[data-testid=interior-canvas]').getBoundingClientRect();
        const v = s.visitor;
        const b = v.bubble.client;
        const r = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const x = el.getBoundingClientRect();
          return x.width < 2 ? null : { l: x.left, t: x.top, r: x.right, b: x.bottom };
        };
        return {
          bubble: { l: b.left, t: b.top, r: b.left + b.width, b: b.top + b.height },
          host: { l: host.left, t: host.top, r: host.right, b: host.bottom },
          overlays: { hud: r('.interior-screen .hud'), bake: r('[data-testid=bake-start-btn]'), dock: r('[data-testid=furniture-dock]'), tools: r('.stage-tools'), zoom: r('.interior-zoom'), growth: r('[data-testid=growth-goal]') },
          slotOk: api.getVisitorSlots().some(([c, rr]) => c === v.col && rr === v.row),
          playerCell: s.player && { col: s.player.col, row: s.player.row },
        };
      });
      const inter = (a, b) => !!a && !!b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
      const covered = Object.entries(crewDom.overlays).filter(([, r]) => inter(crewDom.bubble, r)).map(([k]) => k);
      const inHost = crewDom.bubble.l >= crewDom.host.l - 1 && crewDom.bubble.t >= crewDom.host.t - 1 && crewDom.bubble.r <= crewDom.host.r + 1 && crewDom.bubble.b <= crewDom.host.b + 1;
      ok(
        '⑧ 동료 크루 말풍선도 무대 안에서 미니게임 버튼·도크·도구를 가리지 않고, 방문 자리는 분리돼 있다',
        inHost && covered.length === 0 && crewDom.slotOk && (crewDom.playerCell.col !== crew.visitor.col || crewDom.playerCell.row !== crew.visitor.row),
        JSON.stringify({ inHost, covered, slotOk: crewDom.slotOk, bubble: crewDom.bubble }),
      );
    }
    // 방문 내보내기 후 사라지는지
    await page.evaluate(() => window.__MT_INTERIOR__.endVisit());
    await sleep(300);
    const gone = await isnap();
    ok('⑧ 방문이 끝나면 방문 크루가 정리된다', gone.visitor === null, JSON.stringify({ visitor: gone.visitor }));
  } catch (err) {
    console.error(`  [${cfg.key}] ERROR at ${curStage}:`, String(err).slice(0, 700));
    checks.push({ name: `EXCEPTION at ${curStage}`, ok: false, detail: String(err).slice(0, 500) });
    await shot(page, `error-${curStage}`).catch(() => {});
  } finally {
    await ctx.close().catch(() => {});
  }

  const passed = checks.filter((c) => c.ok).length;
  const summary = { viewport: cfg.key, passed, total: checks.length, checks, consoleErrors, pageErrors };
  fs.writeFileSync(path.join(OUT, `summary-${cfg.key}.json`), JSON.stringify(summary, null, 2));
  console.log(`  → ${cfg.key}: ${passed}/${checks.length} · consoleErrors ${consoleErrors.length} · pageErrors ${pageErrors.length}`);
  if (consoleErrors.length) console.log('    console:', consoleErrors.slice(0, 5).join(' | '));
  if (pageErrors.length) console.log('    pageerr:', pageErrors.slice(0, 5).join(' | '));
  return summary;
}

(async () => {
  let srv = null;
  let summaries = [];
  try {
    if (LIVE) {
      if (!(await waitForServer(URL, 30000))) throw new Error('live url not reachable: ' + URL);
    } else {
      srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
      if (!(await waitForServer(URL))) throw new Error('preview server did not start');
    }
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'] });
    for (const cfg of CONFIGS) {
      if (ONLY && !ONLY.includes(cfg.key)) continue;
      summaries.push(await runViewport(browser, cfg));
    }
    await browser.close();
  } catch (err) {
    console.error('FATAL', err);
    process.exitCode = 1;
  } finally {
    if (srv) srv.kill('SIGKILL');
  }
  const total = summaries.reduce((s, x) => s + x.total, 0);
  const passed = summaries.reduce((s, x) => s + x.passed, 0);
  const ce = summaries.reduce((s, x) => s + x.consoleErrors.length, 0);
  const pe = summaries.reduce((s, x) => s + x.pageErrors.length, 0);
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ mode: LIVE ? 'live' : 'local', url: URL, passed, total, consoleErrors: ce, pageErrors: pe, viewports: summaries.map((s) => ({ viewport: s.viewport, passed: s.passed, total: s.total, consoleErrors: s.consoleErrors.length, pageErrors: s.pageErrors.length })) }, null, 2));
  console.log(`\n═══ TOTAL ${passed}/${total} · consoleErrors ${ce} · pageErrors ${pe} ═══`);
  if (passed !== total || ce || pe) process.exitCode = 1;
})();
