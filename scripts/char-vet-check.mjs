/**
 * 의사 가운(vet_coat) · 청진기 목 뒤 마스킹 · 작은 가방 끈 · 리본 브로치 검수 시트 — 실제 앱 코드(src/render/resident.ts)로 렌더링.
 *   - vet-dye-7colors.png : 5헤어 × 의사 가운 옷 색 7종(하양·크림 화이트 포함, 염색 테스트)
 *   - vet-dye-dark.png    : 5헤어 × 의사 가운(분홍·민트) 다크 배경
 *   - vet-skin-hair.png   : 의사 가운 × 피부 2톤 × 머리색 6종
 *   - vet-acc-sheet.png   : 청진기·작은 가방·리본 브로치 × 헤어 5종 × 의상(의사 가운·원피스·제빵사 조리복)
 *   - vet-acc-full.png    : 청진기·작은 가방·리본 브로치 전체 모습 × 헤어 5종 (의사 가운)
 *   - vet-{912,844,desktop}-coat-{bob,short,ponytail,bun,long}.png : 캐릭터 생성 화면 실제 캡처 (5헤어 × 의사 가운)
 *   - vet-{912,844,desktop}-{stethoscope,bag,ribbon_brooch,dye}.png : 캐릭터 생성 화면 실제 캡처 (소품·염색)
 * 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/char-vet-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'char-v032');
const PORT = Number(process.env.PORT ?? 4403);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BG_DARK = '#222222';
const BG_LIGHT = '#FAF5EA';

async function waitForServer(url, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(250);
  }
  return false;
}

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: ROOT,
  stdio: 'ignore',
  env: process.env,
});

let browser;
try {
  if (!(await waitForServer(URL))) throw new Error('vite dev server did not start');
  fs.mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
  await page.waitForSelector('[data-testid=title-screen]', { timeout: 30000 }).catch(() => {});

  const results = await page.evaluate(async ({ BG_DARK, BG_LIGHT }) => {
    const assets = await import('/src/assets.ts');
    await assets.preloadAssets();
    const R = await import('/src/render/resident.ts');
    const HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long'];
    const SKINS = R.SKIN_OPTIONS.map((o) => o.id);
    const COLORS = R.OUTFIT_COLOR_OPTIONS.map((o) => o.id);
    const HAIRC = R.HAIR_COLOR_OPTIONS.map((o) => o.id);
    const base = { skin: SKINS[0], hairColor: '#8A5E45', outfitColor: COLORS[0] };
    const out = {};
    const sheet = (cols, rows, cw, ch, bg) => {
      const c = document.createElement('canvas');
      c.width = cols * cw;
      c.height = rows * ch;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, c.width, c.height);
      return { c, ctx };
    };
    const drawFull = (ctx, app, x, y, cw, ch) => {
      const spr = R.getResidentSprite(app);
      const k = Math.min(cw / 240, ch / 340);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(spr.canvas, x + (cw - 240 * k) / 2, y + (ch - 340 * k) / 2, 240 * k, 340 * k);
    };
    const drawCrop = (ctx, app, x, y, cw, ch, crop) => {
      const spr = R.getResidentSprite(app);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cw, ch);
      ctx.clip();
      const k = Math.max(cw / crop.sw, ch / crop.sh);
      const dx = x + (cw - crop.sw * k) / 2 - crop.sx * k;
      const dy = y + (ch - crop.sh * k) / 2 - crop.sy * k;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(spr.canvas, dx, dy, 240 * k, 340 * k);
      ctx.restore();
    };

    // 1) 5헤어 × 의사 가운 옷 색 7종 (염색 — 마지막 행이 하양/크림 화이트)
    {
      const cw = 190;
      const ch = 270;
      const { c, ctx } = sheet(HAIRS.length, COLORS.length, cw, ch, BG_LIGHT);
      COLORS.forEach((col, r) => {
        HAIRS.forEach((h, ci) => {
          drawFull(ctx, { ...base, outfitStyle: 'vet_coat', outfitColor: col, hairStyle: h }, ci * cw, r * ch, cw, ch);
        });
      });
      out['vet-dye-7colors'] = c.toDataURL('image/png');
    }
    // 2) 다크 배경 · 분홍/민트
    {
      const cw = 190;
      const ch = 270;
      const { c, ctx } = sheet(HAIRS.length, 2, cw, ch, BG_DARK);
      HAIRS.forEach((h, ci) => {
        drawFull(ctx, { ...base, outfitStyle: 'vet_coat', outfitColor: COLORS[0], hairStyle: h }, ci * cw, 0, cw, ch);
        drawFull(ctx, { ...base, outfitStyle: 'vet_coat', outfitColor: '#A8BCA1', hairStyle: h }, ci * cw, ch, cw, ch);
      });
      out['vet-dye-dark'] = c.toDataURL('image/png');
    }
    // 3) 피부 2톤 × 머리색 6종 (롱·쇼트)
    {
      const cw = 190;
      const ch = 270;
      const { c, ctx } = sheet(HAIRC.length, 2, cw, ch, BG_LIGHT);
      HAIRC.forEach((hcol, r) => {
        drawFull(ctx, { ...base, outfitStyle: 'vet_coat', outfitColor: '#9DBBD1', hairStyle: 'long', hairColor: hcol, skin: SKINS[1] }, r * cw, 0, cw, ch);
        drawFull(ctx, { ...base, outfitStyle: 'vet_coat', outfitColor: '#E3CB97', hairStyle: 'short', hairColor: hcol, skin: SKINS[1] }, r * cw, ch, cw, ch);
      });
      out['vet-skin-hair'] = c.toDataURL('image/png');
    }
    // 4) 소품 클로즈업: 청진기·작은 가방·리본 브로치 × 헤어 5종 × 의상 3종
    {
      const accs = ['stethoscope', 'bag', 'ribbon_brooch'];
      const outfits = ['vet_coat', 'dress', 'baker_chef'];
      const cw = 300;
      const ch = 360;
      const { c, ctx } = sheet(HAIRS.length, accs.length * outfits.length, cw, ch, BG_LIGHT);
      let row = 0;
      for (const acc of accs) {
        for (const outfit of outfits) {
          HAIRS.forEach((h, ci) => {
            drawCrop(
              ctx,
              { ...base, accessory: acc, hairStyle: h, outfitStyle: outfit, outfitColor: outfit === 'baker_chef' ? '#A8BCA1' : COLORS[0] },
              ci * cw,
              row * ch,
              cw,
              ch,
              // 가방은 허리·골반 옆선(로컬 y≈280)까지 내려오므로 그 행만 48px 아래까지 보이게 창을 내린다
              { sx: 40, sy: acc === 'bag' ? 94 : 70, sw: 160, sh: 192 },
            );
          });
          row++;
        }
      }
      out['vet-acc-sheet'] = c.toDataURL('image/png');
    }
    // 5) 소품 전체 모습 × 헤어 5종 (의사 가운)
    {
      const accs = ['stethoscope', 'bag', 'ribbon_brooch'];
      const cw = 220;
      const ch = 310;
      const { c, ctx } = sheet(HAIRS.length, accs.length, cw, ch, BG_LIGHT);
      accs.forEach((acc, r) => {
        HAIRS.forEach((h, ci) => {
          drawFull(ctx, { ...base, accessory: acc, hairStyle: h, outfitStyle: 'vet_coat', outfitColor: COLORS[0] }, ci * cw, r * ch, cw, ch);
        });
      });
      out['vet-acc-full'] = c.toDataURL('image/png');
    }
    return out;
  }, { BG_DARK, BG_LIGHT });

  for (const [name, dataUrl] of Object.entries(results)) {
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(b64, 'base64'));
    console.log('saved', name);
  }
  console.log('console errors:', errors.length, errors.slice(0, 5));

  // 6) 캐릭터 생성 화면 실제 캡처 — 912×440 · 844×390 · 1280×800
  const VPS = [
    { key: '912', viewport: { width: 912, height: 440 }, dpr: 2, mobile: true },
    { key: '844', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
    { key: 'desktop', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  ];
  const HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long'];
  for (const vp of VPS) {
    const ctx = await browser.newContext({
      viewport: vp.viewport,
      deviceScaleFactor: vp.dpr,
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
      serviceWorkers: 'block',
    });
    const p = await ctx.newPage();
    const tap = async (sel) => {
      await p.locator(sel).first().click({ force: true });
      await sleep(160);
    };
    await p.goto(URL, { waitUntil: 'load' });
    await p.waitForSelector('[data-testid=title-screen]', { timeout: 30000 });
    await sleep(600);
    await tap('[data-testid=title-start-btn]');
    await p.waitForSelector('[data-testid=slot-select-modal]');
    await tap('[data-testid=slot-1]');
    await p.waitForSelector('[data-testid=create-village-screen]');
    await p.locator('.name-panel .chip').first().click();
    await sleep(150);
    await tap('[data-testid=to-resident-btn]');
    await p.waitForSelector('[data-testid=create-resident-screen]');
    await sleep(350);
    await p.locator('[data-testid=resident-name-input]').fill('하늘이');
    await tap('[data-testid=dress-tab-outfit]');
    await sleep(200);
    const outfitCards = await p.locator('[data-testid=dress-body-outfit] .thumb-card').count();
    console.log(vp.key, 'outfit cards', outfitCards, 'vet_coat exists', (await p.locator('[data-testid=outfit-vet_coat]').count()) === 1);
    await tap('[data-testid=outfit-vet_coat]');
    await sleep(300);
    // 5헤어 × 의사 가운
    await tap('[data-testid=dress-tab-hair]');
    await sleep(250);
    for (const h of HAIRS) {
      await tap(`[data-testid=hair-${h}]`);
      await sleep(320);
      await p.screenshot({ path: path.join(OUT, `vet-${vp.key}-coat-${h}.png`) });
      console.log('captured', `vet-${vp.key}-coat-${h}`);
    }
    // 소품: 청진기·작은 가방·리본 브로치 (긴 웨이브 · 의사 가운)
    await tap('[data-testid=hair-long]');
    await sleep(200);
    await tap('[data-testid=dress-tab-accessory]');
    await sleep(250);
    for (const acc of ['stethoscope', 'bag', 'ribbon_brooch']) {
      await tap(`[data-testid=accessory-${acc}]`);
      await sleep(380);
      await p.screenshot({ path: path.join(OUT, `vet-${vp.key}-${acc}.png`) });
      console.log('captured', `vet-${vp.key}-${acc}`);
    }
    // 염색 테스트: 의사 가운 옷 색 하늘
    await tap('[data-testid=accessory-none]');
    await tap('[data-testid=dress-tab-outfit]');
    await sleep(200);
    await p.locator('.swatch[aria-label="옷 색 하늘"]').click();
    await sleep(350);
    await p.screenshot({ path: path.join(OUT, `vet-${vp.key}-dye-sky.png`) });
    console.log('captured', `vet-${vp.key}-dye-sky`);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
