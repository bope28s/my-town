/**
 * 캐릭터 렌더링 검수 시트 — 실제 앱 코드(src/render/resident.ts)로 조합별 캐릭터를 그려 PNG 시트로 저장한다.
 *   - 35종(5헤어×7의상) × 피부 2톤 × 표정 3종 얼굴 확대 시트
 *   - 안경 착용 확대 컷 (단발·양갈래·긴 웨이브 × 기본 미소/눈웃음/활짝 웃음)
 *   - 소품 8종 착용 컷 (공용 5종 + 직업 소품 3종)
 * 실행: LD_LIBRARY_PATH=/workspace/tmp-browser/libs/lib TMPDIR=/workspace/tmp-browser/run-tmp node scripts/char-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'char-v032');
const PORT = Number(process.env.PORT ?? 4399);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH ?? '/workspace/tmp-browser/chromium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  const results = await page.evaluate(async () => {
    const assets = await import('/src/assets.ts');
    await assets.preloadAssets();
    const R = await import('/src/render/resident.ts');
    const META = (await import('/src/render/charMeta.ts')).CHAR_FACE_META;
    const HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long'];
    const OUTFITS = ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat'];
    const SKINS = R.SKIN_OPTIONS.map((o) => o.id);
    const base = { skin: SKINS[0], hairColor: '#8A5E45', outfitColor: '#A8BCA1' };
    const out = {};

    const faceCropFor = (hair, outfit) => {
      const m = META[`${hair}|${outfit}`];
      const cx = m.eyeMid[0];
      const cy = m.eyeMid[1];
      return { sx: cx - 56, sy: cy - 46, sw: 112, sh: 116 };
    };
    const drawCell = (ctx, app, x, y, cw, ch, crop) => {
      const spr = R.getResidentSprite(app);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cw, ch);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (crop) {
        // logical crop(240×340) → px×2
        const k = Math.max(cw / crop.sw, ch / crop.sh);
        const dx = x + (cw - crop.sw * k) / 2 - crop.sx * k;
        const dy = y + (ch - crop.sh * k) / 2 - crop.sy * k;
        ctx.drawImage(spr.canvas, dx, dy, 240 * k, 340 * k);
      } else {
        const k = Math.min(cw / 240, ch / 340);
        ctx.drawImage(spr.canvas, x + (cw - 240 * k) / 2, y + (ch - 340 * k) / 2, 240 * k, 340 * k);
      }
      ctx.restore();
    };
    const makeSheet = (cols, rows, cw, ch) => {
      const c = document.createElement('canvas');
      c.width = cols * cw;
      c.height = rows * ch;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fbf7ee';
      ctx.fillRect(0, 0, c.width, c.height);
      return { c, ctx };
    };

    // 1) 35종 × 피부 2톤 × 표정 3종 얼굴 확대 시트
    for (const skin of SKINS) {
      for (const expr of ['smile', 'eyeSmile', 'bigSmile']) {
        const cw = 200;
        const ch = 208;
        const { c, ctx } = makeSheet(HAIRS.length, OUTFITS.length, cw, ch);
        for (let r = 0; r < OUTFITS.length; r++) {
          for (let cI = 0; cI < HAIRS.length; cI++) {
            const hair = HAIRS[cI];
            const outfit = OUTFITS[r];
            const app = { ...base, skin, hairStyle: hair, outfitStyle: outfit, expression: expr, accessory: 'none' };
            drawCell(ctx, app, cI * cw, r * ch, cw, ch, faceCropFor(hair, outfit));
          }
        }
        out[`sheet-${skin.slice(1)}-${expr}`] = c.toDataURL('image/png');
      }
    }

    // 2) 안경 착용 확대 컷: 단발·양갈래·긴 웨이브 × 표정 3종 × 피부 2톤
    {
      const hairs = ['bob', 'ponytail', 'long'];
      const exprs = ['smile', 'eyeSmile', 'bigSmile'];
      const cw = 220;
      const ch = 228;
      const { c, ctx } = makeSheet(hairs.length * 1, exprs.length * SKINS.length, cw, ch);
      let row = 0;
      for (const skin of SKINS) {
        for (const expr of exprs) {
          for (let i = 0; i < hairs.length; i++) {
            const hair = hairs[i];
            const outfit = 'baker_apron';
            const app = { ...base, skin, hairStyle: hair, outfitStyle: outfit, expression: expr, accessory: 'glasses' };
            drawCell(ctx, app, i * cw, row * ch, cw, ch, faceCropFor(hair, outfit));
          }
          row++;
        }
      }
      out['closeup-glasses'] = c.toDataURL('image/png');
    }

    // 3) 소품 8종 착용 컷 (긴 웨이브 + 제빵사 앞치마, 피부 2톤)
    {
      const accs = ['none', 'baker_hat', 'beret', 'hairpin', 'glasses', 'bag', 'flower_crown', 'stethoscope', 'ribbon_brooch'];
      const cw = 240;
      const ch = 340;
      const { c, ctx } = makeSheet(accs.length, SKINS.length, cw, ch);
      for (let r = 0; r < SKINS.length; r++) {
        for (let i = 0; i < accs.length; i++) {
          const app = { ...base, skin: SKINS[r], hairStyle: 'long', outfitStyle: 'baker_apron', expression: 'smile', accessory: accs[i] };
          drawCell(ctx, app, i * cw, r * ch, cw, ch, null);
        }
      }
      out['accessories'] = c.toDataURL('image/png');
    }

    // 3b) 새 직업 소품 3종: 헤어 5종 × 소품 3종 착용 클로즈업 (머리 위 화관·목 청진기/리본 브로치 정렬 확인)
    {
      const hairList = ['bob', 'short', 'ponytail', 'bun', 'long'];
      const accs = ['flower_crown', 'stethoscope', 'ribbon_brooch'];
      const cw = 240;
      const ch = 340;
      const { c, ctx } = makeSheet(hairList.length, accs.length, cw, ch);
      for (let r = 0; r < accs.length; r++) {
        for (let i = 0; i < hairList.length; i++) {
          const outfit = r === 0 ? 'dress' : r === 1 ? 'baker_apron' : 'tee';
          const app = { ...base, skin: SKINS[0], hairStyle: hairList[i], outfitStyle: outfit, expression: 'smile', accessory: accs[r] };
          drawCell(ctx, app, i * cw, r * ch, cw, ch, null);
        }
      }
      out['accessories-new'] = c.toDataURL('image/png');
    }

    // 4) 전체 전신 샘플: 단발+원피스 / 긴 웨이브+앞치마, 피부 2톤 × 표정 3종
    {
      const cw = 220;
      const ch = 300;
      const combos = [
        { hairStyle: 'bob', outfitStyle: 'dress', outfitColor: '#E8B6B5' },
        { hairStyle: 'long', outfitStyle: 'baker_apron', outfitColor: '#A8BCA1' },
        { hairStyle: 'ponytail', outfitStyle: 'tee', outfitColor: '#9DBBD1' },
      ];
      const { c, ctx } = makeSheet(combos.length * 3, SKINS.length, cw, ch);
      for (let r = 0; r < SKINS.length; r++) {
        let col = 0;
        for (const combo of combos) {
          for (const expr of ['smile', 'eyeSmile', 'bigSmile']) {
            const app = { ...base, ...combo, skin: SKINS[r], expression: expr, accessory: 'none' };
            drawCell(ctx, app, col * cw, r * ch, cw, ch, null);
            col++;
          }
        }
      }
      out['fullbody'] = c.toDataURL('image/png');
    }
    return out;
  });

  for (const [name, dataUrl] of Object.entries(results)) {
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(b64, 'base64'));
    console.log('saved', name);
  }
  console.log('console errors:', errors.length, errors.slice(0, 5));
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
