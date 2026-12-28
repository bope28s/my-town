import type { FashionDecoPlacement, FashionDyeMix, FashionDyeStyleId, FashionPatternPlacement, FashionStroke, FashionWorkPayload } from '../domain/types';
import {
  COLOR_BY_ID,
  DYE_BY_ID,
  FASHION_LIMITS,
  fashionBaseBox,
  isFashionV2,
  mixDyeHex,
} from '../data/fashion';
import { getImage, assetSize } from '../assets';
import { heartPath, starPath } from './canvas';

/**
 * 패션디자이너 작품 렌더링 — 3D 의상 본 + (의상 실루엣으로 마스킹한) 실시간 드로잉 레이어 + 3D 장식 PNG.
 *  3차 개편(v2): 의상 본(흰 클레이 에셋)을 고른 염색 배합 색으로 틴트하고, 원단 질감(면·데님·벨벳·니트·체크·줄무늬)을
 *  픽셀 단위로 입힌 뒤 3D 클레이 장식(패치·단추·리본)을 얹는다. 예전 저장(rev 없음)은 기존 자유 드로잉 합성 그대로.
 */

export const FASHION_CANVAS = 512;

/** 정사각 캔버스(S) 안에서 의상 본이 차지하는 영역 — data/fashion 의 fashionBaseBox 와 같은 계산 */
export function fashionBaseRect(base: string, S: number): { x: number; y: number; w: number; h: number } {
  const b = fashionBaseBox(base as never, S);
  return b;
}

export function drawFashionBase(ctx: CanvasRenderingContext2D, base: string, S: number): void {
  const path = `fashion/base-${base}.png`;
  if (assetSize(path).w <= 1) return;
  const r = fashionBaseRect(base, S);
  ctx.drawImage(getImage(path) as CanvasImageSource, r.x, r.y, r.w, r.h);
}

function colorHex(id: string): string {
  return COLOR_BY_ID[id]?.hex ?? '#F28FA8';
}

export function drawFashionStroke(ctx: CanvasRenderingContext2D, stroke: FashionStroke, S: number): void {
  const pts = stroke.pts;
  if (!pts || pts.length === 0) return;
  ctx.save();
  if (stroke.erase) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
  } else {
    ctx.strokeStyle = colorHex(stroke.color);
    ctx.fillStyle = colorHex(stroke.color);
  }
  ctx.lineWidth = Math.max(1, stroke.size * S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 1) {
    const [x, y] = pts[0];
    ctx.beginPath();
    ctx.arc(x * S, y * S, Math.max(1, (stroke.size * S) / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * S, pts[0][1] * S);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * S, pts[i][1] * S);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFashionPattern(ctx: CanvasRenderingContext2D, pt: FashionPatternPlacement, S: number): void {
  const s = (pt.size ?? 0.08) * S;
  const x = pt.x * S;
  const y = pt.y * S;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colorHex(pt.color);
  ctx.strokeStyle = colorHex(pt.color);
  if (pt.id === 'stripes') {
    ctx.rotate(-Math.PI / 4);
    ctx.lineWidth = Math.max(1.5, s * 0.12);
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      const yy = (i * s) / 3.2;
      ctx.beginPath();
      ctx.moveTo(-s * 0.56, yy);
      ctx.lineTo(s * 0.56, yy);
      ctx.stroke();
    }
  } else if (pt.id === 'stars') {
    starPath(ctx, 0, 0, 5, s * 0.42, s * 0.19);
    ctx.fill();
    starPath(ctx, -s * 0.34, s * 0.28, 5, s * 0.18, s * 0.08);
    ctx.fill();
    starPath(ctx, s * 0.34, -s * 0.28, 5, s * 0.16, s * 0.07);
    ctx.fill();
  } else if (pt.id === 'hearts') {
    heartPath(ctx, 0, 0, s * 0.32);
    ctx.fill();
    heartPath(ctx, -s * 0.32, s * 0.3, s * 0.15);
    ctx.fill();
    heartPath(ctx, s * 0.32, -s * 0.3, s * 0.14);
    ctx.fill();
  } else {
    // dots (기본)
    for (let gy = -1; gy <= 1; gy++) {
      for (let gx = -1; gx <= 1; gx++) {
        ctx.beginPath();
        ctx.arc(gx * s * 0.32, gy * s * 0.32, s * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** 투명 레이어 캔버스(S×S)에 붓질·패턴을 그린 뒤 의상 실루엣(알파)으로 잘라낸다 */
export function renderFashionLayer(base: string, strokes: FashionStroke[], patterns: FashionPatternPlacement[], S: number): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = S;
  layer.height = S;
  const lctx = layer.getContext('2d') as CanvasRenderingContext2D;
  for (const st of strokes.slice(0, FASHION_LIMITS.strokes)) drawFashionStroke(lctx, st, S);
  for (const pt of patterns.slice(0, FASHION_LIMITS.patterns)) drawFashionPattern(lctx, pt, S);
  // 의상 실루엣 마스크
  const mask = document.createElement('canvas');
  mask.width = S;
  mask.height = S;
  const mctx = mask.getContext('2d') as CanvasRenderingContext2D;
  drawFashionBase(mctx, base, S);
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(mask, 0, 0);
  return layer;
}

export function drawFashionDecos(ctx: CanvasRenderingContext2D, decos: FashionDecoPlacement[], S: number): void {
  for (const d of decos.slice(0, FASHION_LIMITS.decos)) {
    const path = `fashion/deco-${d.id}.png`;
    const size = assetSize(path);
    if (size.w <= 1) continue;
    const h = S * 0.17 * (d.scale ?? 1);
    const w = h * (size.w / size.h);
    ctx.save();
    ctx.translate(d.x * S, d.y * S);
    ctx.rotate(((d.rot ?? 0) * Math.PI) / 180);
    ctx.drawImage(getImage(path) as CanvasImageSource, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

// ════════════════════════════════════════════════════════════════════
// 3차 개편(v2) — 염색·원단 질감을 입힌 3D 의상 본
// ════════════════════════════════════════════════════════════════════

type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [240, 180, 190];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toneRgb(c: RGB, k: number): RGB {
  const f = (v: number) => Math.max(0, Math.min(255, k >= 0 ? v + (255 - v) * k : v * (1 + k)));
  return [f(c[0]), f(c[1]), f(c[2])];
}
function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** 밝기 → [그늘 … 반짝] 팔레트 (동물병원 영양제·꽃집 클레이 틴트와 같은 결) */
const TINT_STOPS: Array<[number, number]> = [
  [0.0, -0.42],
  [0.26, -0.24],
  [0.55, 0.0],
  [0.78, 0.26],
  [0.92, 0.52],
  [1.0, 0.78],
];

const baseStatsCache = new Map<string, { lo: number; hi: number } | null>();
const garmentCache = new Map<string, HTMLCanvasElement | null>();

function baseStats(base: string): { lo: number; hi: number } | null {
  if (baseStatsCache.has(base)) return baseStatsCache.get(base) ?? null;
  const path = `fashion/base-${base}.png`;
  if (assetSize(path).w <= 1) {
    baseStatsCache.set(base, null);
    return null;
  }
  const c = document.createElement('canvas');
  const imgEl = getImage(path) as HTMLImageElement;
  c.width = Math.max(1, imgEl.naturalWidth || imgEl.width);
  c.height = Math.max(1, imgEl.naturalHeight || imgEl.height);
  const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(imgEl, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const lums: number[] = [];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 230) continue;
    lums.push((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255);
  }
  lums.sort((a, b) => a - b);
  const stats = {
    lo: lums.length > 0 ? lums[Math.floor(lums.length * 0.03)] : 0.55,
    hi: lums.length > 0 ? lums[Math.floor(lums.length * 0.995)] : 0.98,
  };
  baseStatsCache.set(base, stats);
  return stats;
}

function garmentKey(p: FashionWorkPayload): string {
  const d = p.dye as FashionDyeMix;
  return `${p.base}|${p.fabric}|${d.a}|${d.b}|${d.mix}|${p.dyeStyle ?? 'solid'}`;
}

/** 원단 질감 배율 (의상 본 안 정규화 좌표 gx·gy, 픽셀 x·y) */
function fabricFactor(fabric: string | undefined, gx: number, gy: number, x: number, y: number): number {
  switch (fabric) {
    case 'denim': {
      // 사선 트윌 결 + 살짝 거친 느낌
      const tw = ((x + y) % 6 + 6) % 6;
      const base = tw < 3 ? 0.93 : 1.04;
      return base * (1 + 0.018 * Math.sin(y * 1.9));
    }
    case 'velvet': {
      // 가운데 왼쪽에 은은한 광택 기둥 + 아래로 갈수록 살짝 짙게
      const sheen = Math.exp(-((gx - 0.4) * (gx - 0.4)) / 0.045);
      return 0.88 + 0.24 * sheen + 0.03 * (1 - gy);
    }
    case 'knit': {
      // 가로 골(리브) + 세로 코
      const rib = Math.sin((y * Math.PI * 2) / 7) * 0.06;
      const stitch = Math.sin((x * Math.PI * 2) / 5) * 0.025;
      return 1 + rib + stitch;
    }
    case 'check': {
      const bx = Math.floor(gx * 6) % 2;
      const by = Math.floor(gy * 6) % 2;
      return bx && by ? 0.84 : bx || by ? 0.95 : 1.04;
    }
    case 'stripe': {
      const s = Math.floor(gx * 8) % 2;
      return s ? 0.86 : 1.05;
    }
    default: {
      // cotton — 매끈하되 아주 옅은 결
      return 1 + 0.012 * Math.sin(x * 0.7 + y * 0.4);
    }
  }
}

/**
 * 염색·원단 질감을 입힌 의상 본 캔버스 (의상 본 원본 크기, 투명 배경).
 * 같은 조합이면 캐시에서 바로 돌려준다.
 */
export function getFashionGarmentCanvas(payload: FashionWorkPayload): HTMLCanvasElement | null {
  if (!isFashionV2(payload) || !payload.dye) return null;
  const key = garmentKey(payload);
  if (garmentCache.has(key)) return garmentCache.get(key) ?? null;
  const stats = baseStats(payload.base);
  if (!stats) {
    garmentCache.set(key, null);
    return null;
  }
  const path = `fashion/base-${payload.base}.png`;
  const imgEl = getImage(path) as HTMLImageElement;
  const W = Math.max(1, imgEl.naturalWidth || imgEl.width);
  const H = Math.max(1, imgEl.naturalHeight || imgEl.height);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(imgEl, 0, 0);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;

  const { a, b, mix } = payload.dye;
  const hexB = DYE_BY_ID[b]?.hex ?? '#FFF3DD';
  const hexMix = mixDyeHex(a, b, mix);
  const rgbB = hexToRgb(hexB);
  const rgbMix = hexToRgb(hexMix);
  const rgbMixPale = lerpRgb(rgbMix, [255, 252, 245], 0.55);
  const style: FashionDyeStyleId = payload.dyeStyle ?? 'solid';
  const span = Math.max(0.02, stats.hi - stats.lo);

  for (let y = 0; y < H; y++) {
    const gy = y / Math.max(1, H - 1);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] === 0) continue;
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      let t = (lum - stats.lo) / span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;

      // 이 픽셀에 칠할 염색 색
      let dye: RGB;
      if (style === 'twotone') {
        // 위쪽은 섞은 색, 아래 38% 는 물감 B 색 (경계는 살짝 부드럽게)
        const seam = 0.62;
        const k = Math.max(0, Math.min(1, (gy - (seam - 0.025)) / 0.05));
        dye = lerpRgb(rgbMix, rgbB, k);
      } else if (style === 'gradient') {
        // 위 30% 는 진하게, 아래로 갈수록 옅게 물들임
        const k = Math.max(0, Math.min(1, (gy - 0.3) / 0.65));
        const e = k * k * (3 - 2 * k);
        dye = lerpRgb(rgbMix, rgbMixPale, e);
      } else {
        dye = rgbMix;
      }

      // 밝기 분포를 [그늘…반짝] 팔레트로
      let s = 0;
      while (s < TINT_STOPS.length - 2 && t > TINT_STOPS[s + 1][0]) s++;
      const u = (t - TINT_STOPS[s][0]) / Math.max(0.001, TINT_STOPS[s + 1][0] - TINT_STOPS[s][0]);
      const k2 = TINT_STOPS[s][1] + (TINT_STOPS[s + 1][1] - TINT_STOPS[s][1]) * u;
      const col = toneRgb(dye, k2);
      const f = fabricFactor(payload.fabric, x / Math.max(1, W - 1), gy, x, y);
      d[i] = Math.max(0, Math.min(255, col[0] * f));
      d[i + 1] = Math.max(0, Math.min(255, col[1] * f));
      d[i + 2] = Math.max(0, Math.min(255, col[2] * f));
    }
  }
  ctx.putImageData(img, 0, 0);
  garmentCache.set(key, c);
  return c;
}

// ── 장식이 옷 실루엣 위에 있는지 (화면 배치용 정밀 판정) ──────────
const alphaCache = new Map<string, { w: number; h: number; alpha: Uint8ClampedArray } | null>();

function baseAlphaMap(base: string): { w: number; h: number; alpha: Uint8ClampedArray } | null {
  if (alphaCache.has(base)) return alphaCache.get(base) ?? null;
  const path = `fashion/base-${base}.png`;
  if (assetSize(path).w <= 1 || typeof document === 'undefined') {
    alphaCache.set(base, null);
    return null;
  }
  const imgEl = getImage(path) as HTMLImageElement;
  const w = Math.max(1, imgEl.naturalWidth || imgEl.width);
  const h = Math.max(1, imgEl.naturalHeight || imgEl.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(imgEl, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];
  const map = { w, h, alpha };
  alphaCache.set(base, map);
  return map;
}

/** 정규화(0~1, 512 캔버스 기준) 좌표가 의상 실루엣 위인지 — 알파 맵이 없으면 본 사각형으로 대신한다 */
export function fashionPointOnGarment(base: string, nx: number, ny: number): boolean {
  const map = baseAlphaMap(base);
  const S = FASHION_CANVAS;
  const box = fashionBaseBox(base as never, S);
  const gx = (nx * S - box.x) / box.w;
  const gy = (ny * S - box.y) / box.h;
  if (gx < 0 || gx > 1 || gy < 0 || gy > 1) return false;
  if (!map) return true;
  const px = Math.min(map.w - 1, Math.max(0, Math.floor(gx * map.w)));
  const py = Math.min(map.h - 1, Math.max(0, Math.floor(gy * map.h)));
  // 테두리 안쪽 아주 좁은 여유는 허용한다 (손가락 터치 오차)
  const a = map.alpha[py * map.w + px];
  if (a > 60) return true;
  // 주변 3px 안에 불투명 픽셀이 있으면 허용
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const xx = px + dx;
      const yy = py + dy;
      if (xx < 0 || yy < 0 || xx >= map.w || yy >= map.h) continue;
      if (map.alpha[yy * map.w + xx] > 120) return true;
    }
  }
  return false;
}

function drawDecosWithShadow(ctx: CanvasRenderingContext2D, decos: FashionDecoPlacement[], S: number): void {
  for (const d of decos.slice(0, FASHION_LIMITS.decos)) {
    const path = `fashion/deco-${d.id}.png`;
    const size = assetSize(path);
    if (size.w <= 1) continue;
    const h = S * 0.17 * (d.scale ?? 1);
    const w = h * (size.w / size.h);
    // 옷에 살짝 눌리듯 붙는 접지 그림자
    ctx.save();
    ctx.translate(d.x * S, d.y * S);
    ctx.rotate(((d.rot ?? 0) * Math.PI) / 180);
    const sh = ctx.createRadialGradient(0, h * 0.12, 1, 0, h * 0.12, w * 0.62);
    sh.addColorStop(0, 'rgba(60,40,30,0.30)');
    sh.addColorStop(0.65, 'rgba(60,40,30,0.12)');
    sh.addColorStop(1, 'rgba(60,40,30,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(0, h * 0.12, w * 0.6, h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(getImage(path) as CanvasImageSource, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

export function drawFashionWork(ctx: CanvasRenderingContext2D, payload: FashionWorkPayload, scaleTo = FASHION_CANVAS): void {
  ctx.save();
  ctx.scale(scaleTo / FASHION_CANVAS, scaleTo / FASHION_CANVAS);
  if (isFashionV2(payload)) {
    const g = getFashionGarmentCanvas(payload);
    if (g) {
      const box = fashionBaseBox(payload.base, FASHION_CANVAS);
      ctx.drawImage(g, box.x, box.y, box.w, box.h);
    }
    drawDecosWithShadow(ctx, payload.decos, FASHION_CANVAS);
    ctx.restore();
    return;
  }
  drawFashionBase(ctx, payload.base, FASHION_CANVAS);
  if (payload.strokes.length > 0 || payload.patterns.length > 0) {
    const layer = renderFashionLayer(payload.base, payload.strokes, payload.patterns, FASHION_CANVAS);
    ctx.drawImage(layer, 0, 0);
  }
  drawFashionDecos(ctx, payload.decos, FASHION_CANVAS);
  ctx.restore();
}

export function renderFashionCanvas(payload: FashionWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);

  const cx = size / 2;
  const cy = size / 2;
  const bg = ctx.createRadialGradient(cx, cy * 0.82, size * 0.05, cx, cy, size * 0.5);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#F4E6EF');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#E7D6E3';
  ctx.stroke();

  drawFashionWork(ctx, payload, size * 0.9);
  return canvas;
}

export function renderFashionTransparentCanvas(payload: FashionWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  drawFashionWork(ctx, payload, size);
  return canvas;
}

export function renderFashionDataUrl(payload: FashionWorkPayload, size: number): string {
  return renderFashionCanvas(payload, size).toDataURL('image/png');
}
