/**
 * P1 캐릭터 RGB 마스크 보정 · 소품 착용감 검수 시트 — 실제 앱 코드(src/render/resident.ts)로 렌더링.
 *   - p1-contact-dark.png / p1-contact-light.png : 35종 × 파랑 머리색 + 피부 2톤 + 의상 색 6종 (다크 #222 / 라이트 #FAF5EA)
 *   - p1-skins.png : 35종 얼굴 확대 × 피부 2톤(크림·꿀빛) + 파랑 머리색
 *   - p1-acc-dark.png / p1-acc-light.png : 소품 9종(acc-bag 포함) × 헤어 5종
 *   - p1-bag.png : 작은 가방 × 헤어 5종 × 의상 4종
 *   - p1-create-{912,844,desktop}-{flower_crown,stethoscope,ribbon_brooch,bag}.png : 캐릭터 생성 화면 실제 캡처
 * 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/char-p1-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'char-v032');
const PORT = Number(process.env.PORT ?? 4401);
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
    const META = (await import('/src/render/charMeta.ts')).CHAR_FACE_META;
    const HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long'];
    const OUTFITS = ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat'];
    const SKINS = R.SKIN_OPTIONS.map((o) => o.id);
    const OUTFIT_COLORS = R.OUTFIT_COLOR_OPTIONS.map((o) => o.id);
    const BLUE = '#93AFC8';
    const base = { skin: SKINS[0], hairColor: '#8A5E45', outfitColor: '#A8BCA1' };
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
    const drawFace = (ctx, app, x, y, cw, ch) => {
      const spr = R.getResidentSprite(app);
      const m = META[`${app.hairStyle}|${app.outfitStyle}`];
      const crop = { sx: m.eyeMid[0] - 56, sy: m.eyeMid[1] - 46, sw: 112, sh: 116 };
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

    // 1) 35종 × 파랑 머리 + 피부 톤 + 의상 색 (다크 / 라이트)
    for (const [key, bg, skin] of [
      ['p1-contact-dark', BG_DARK, SKINS[1]],
      ['p1-contact-light', BG_LIGHT, SKINS[0]],
    ]) {
      const cw = 200;
      const ch = 283;
      const { c, ctx } = sheet(HAIRS.length, OUTFITS.length, cw, ch, bg);
      for (let r = 0; r < OUTFITS.length; r++) {
        for (let ci = 0; ci < HAIRS.length; ci++) {
          const app = {
            ...base,
            skin,
            hairColor: BLUE,
            hairStyle: HAIRS[ci],
            outfitStyle: OUTFITS[r],
            outfitColor: OUTFIT_COLORS[r],
            expression: 'smile',
            accessory: 'none',
          };
          drawFull(ctx, app, ci * cw, r * ch, cw, ch);
        }
      }
      out[key] = c.toDataURL('image/png');
    }

    // 2) 35종 얼굴 × 피부 2톤 + 파랑 머리
    {
      const cw = 200;
      const ch = 208;
      const { c, ctx } = sheet(HAIRS.length, OUTFITS.length * SKINS.length, cw, ch, BG_LIGHT);
      let row = 0;
      for (const skin of SKINS) {
        for (let r = 0; r < OUTFITS.length; r++) {
          for (let ci = 0; ci < HAIRS.length; ci++) {
            const app = {
              ...base,
              skin,
              hairColor: BLUE,
              hairStyle: HAIRS[ci],
              outfitStyle: OUTFITS[r],
              outfitColor: OUTFIT_COLORS[r],
              expression: 'smile',
              accessory: 'none',
            };
            drawFace(ctx, app, ci * cw, row * ch, cw, ch);
          }
          row++;
        }
      }
      out['p1-skins'] = c.toDataURL('image/png');
    }

    // 3) 소품 9종 × 헤어 5종 (다크 / 라이트)
    for (const [key, bg] of [
      ['p1-acc-dark', BG_DARK],
      ['p1-acc-light', BG_LIGHT],
    ]) {
      const accs = ['none', 'baker_hat', 'beret', 'hairpin', 'glasses', 'bag', 'flower_crown', 'stethoscope', 'ribbon_brooch'];
      const cw = 200;
      const ch = 283;
      const { c, ctx } = sheet(HAIRS.length, accs.length, cw, ch, bg);
      for (let r = 0; r < accs.length; r++) {
        for (let ci = 0; ci < HAIRS.length; ci++) {
          const app = {
            ...base,
            skin: SKINS[1],
            hairColor: BLUE,
            hairStyle: HAIRS[ci],
            outfitStyle: accs[r] === 'baker_hat' ? 'baker_apron' : 'dress',
            outfitColor: OUTFIT_COLORS[0],
            expression: 'smile',
            accessory: accs[r],
          };
          drawFull(ctx, app, ci * cw, r * ch, cw, ch);
        }
      }
      out[key] = c.toDataURL('image/png');
    }

    // 4) 작은 가방 × 헤어 5종 × 의상 4종
    {
      const outfits = ['dress', 'overalls', 'tee', 'baker_apron'];
      const cw = 200;
      const ch = 283;
      const { c, ctx } = sheet(HAIRS.length, outfits.length, cw, ch, BG_LIGHT);
      for (let r = 0; r < outfits.length; r++) {
        for (let ci = 0; ci < HAIRS.length; ci++) {
          const app = {
            ...base,
            skin: SKINS[0],
            hairColor: '#8A5E45',
            hairStyle: HAIRS[ci],
            outfitStyle: outfits[r],
            outfitColor: '#A8BCA1',
            expression: 'smile',
            accessory: 'bag',
          };
          drawFull(ctx, app, ci * cw, r * ch, cw, ch);
        }
      }
      out['p1-bag'] = c.toDataURL('image/png');
    }
    return out;
  }, { BG_DARK, BG_LIGHT });

  for (const [name, dataUrl] of Object.entries(results)) {
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(b64, 'base64'));
    console.log('saved', name);
  }
  console.log('console errors:', errors.length, errors.slice(0, 5));

  // 5) 캐릭터 생성 화면 실제 캡처 (소품 착용감) — 912×440 · 844×390 · 1280×800
  const VPS = [
    { key: '912', viewport: { width: 912, height: 440 }, dpr: 2, mobile: true },
    { key: '844', viewport: { width: 844, height: 390 }, dpr: 2, mobile: true },
    { key: 'desktop', viewport: { width: 1280, height: 800 }, dpr: 1, mobile: false },
  ];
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
    // 헤어: 긴 웨이브 + 의상: 원피스 (기본) → 소품 탭
    await tap('[data-testid=dress-tab-hair]');
    await sleep(150);
    await tap('[data-testid=hair-long]');
    await tap('[data-testid=dress-tab-accessory]');
    await sleep(250);
    for (const acc of ['flower_crown', 'stethoscope', 'ribbon_brooch', 'bag']) {
      await tap(`[data-testid=accessory-${acc}]`);
      await sleep(380);
      await p.screenshot({ path: path.join(OUT, `p1-create-${vp.key}-${acc}.png`) });
      console.log('captured', `p1-create-${vp.key}-${acc}`);
    }
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
