import type { BakerShapeId, BakerWorkPayload, BakeLevel } from '../domain/types';
import { CREAM_BY_ID, DOUGH_BY_ID, TOPPING_BY_ID } from '../data/baker';
import { getImage, imageToCanvas, assetSize } from '../assets';

/**
 * 제빵 작품 렌더링 — 소프트 3D 에셋(쿠키 4모양 · 크림 · 토핑 6종)을 겹쳐 그린다.
 * 도우 색·굽기 정도·크림 색은 픽셀 단위로 부드럽게 다시 칠한다.
 */

// ── HSL 도우미 ────────────────────────────────────────────────
interface HSL {
  h: number;
  s: number;
  l: number;
}

function hexToHsl(hex: string, fallback = '#E8C27F'): HSL {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  let hx = fallback;
  if (m) {
    let n = m[1];
    if (n.length === 3) n = n.split('').map((c) => c + c).join('');
    hx = '#' + n;
  }
  const n = parseInt(hx.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = (((h % 360) + 360) % 360) / 360;
  return [hue2rgb(p, q, hk + 1 / 3), hue2rgb(p, q, hk), hue2rgb(p, q, hk - 1 / 3)];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── 쿠키 반죽 색 · 굽기 ───────────────────────────────────────
// 매트 클레이 토이 쿠키 베이스(baker2-*)의 평균 밝기·채도에 맞춘 기준값
const BASE_COOKIE = { l: 0.8, s: 0.49 };

const doughCache = new Map<string, HTMLCanvasElement>();

export function getCookieCanvas(shape: BakerShapeId, doughColor: string, bake: BakeLevel): HTMLCanvasElement {
  const key = `${shape}|${doughColor}|${bake}`;
  const hit = doughCache.get(key);
  if (hit) return hit;
  const base = imageToCanvas(`baker/${shape}.png`);
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(base, 0, 0);

  const dc = DOUGH_BY_ID[doughColor] ?? DOUGH_BY_ID.butter;
  const target = hexToHsl(dc.base, '#E8C27F');
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const c = rgbToHsl(r, g, b);
    let newL = clamp01(target.l * (c.l / BASE_COOKIE.l));
    let newS = clamp01(target.s * Math.pow(Math.max(0.02, c.s / BASE_COOKIE.s), 0.8));
    let hue = target.h;
    if (bake === 'soft') {
      newL = clamp01(newL + (0.96 - newL) * 0.16);
      newS *= 0.92;
    } else if (bake === 'toasty') {
      hue = hue + (28 - hue) * 0.3;
      newL = clamp01(newL * 0.86);
      newS = clamp01(newS * 1.06 + 0.02);
    }
    const [nr, ng, nb] = hslToRgb(hue, newS, newL);
    d[i] = Math.round(nr * 255);
    d[i + 1] = Math.round(ng * 255);
    d[i + 2] = Math.round(nb * 255);
  }
  ctx.putImageData(img, 0, 0);
  doughCache.set(key, out);
  return out;
}

// ── 크림 색 (파스텔 톤 — 채도를 한 톤 낮춘 부드러운 색) ────────
const CREAM_COLOR_HEX: Record<string, string> = {
  pink: '#F3CBD4',
  white: '#FFF9F0',
  choco: '#AC8770',
  mint: '#C4E3D7',
  lavender: '#D8CDEC',
};

const creamCache = new Map<string, HTMLCanvasElement>();

export function getCreamCanvas(creamId: string): HTMLCanvasElement {
  const hit = creamCache.get(creamId);
  if (hit) return hit;
  const base = imageToCanvas('baker/cream.png');
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(base, 0, 0);
  const cc = CREAM_BY_ID[creamId];
  const target = hexToHsl(CREAM_COLOR_HEX[creamId] ?? cc?.base ?? '#FFF8EE', '#FFF8EE');
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const c = rgbToHsl(r, g, b);
    // 클레이 크림 전체를 한 가지 색으로 통일해서 다시 칠한다 (밝낤 변화는 살림)
    const newL = clamp01(target.l * (0.72 + 0.28 * (c.l / 0.9)));
    const newS = clamp01(target.s * (0.48 + 0.2 * Math.min(1, c.s / 0.3)));
    const [nr, ng, nb] = hslToRgb(target.h, newS, newL);
    d[i] = Math.round(nr * 255);
    d[i + 1] = Math.round(ng * 255);
    d[i + 2] = Math.round(nb * 255);
  }
  ctx.putImageData(img, 0, 0);
  creamCache.set(creamId, out);
  return out;
}

// ── 토핑 ──────────────────────────────────────────────────────
const toppingCanvasCache = new Map<string, HTMLCanvasElement>();
export function getToppingCanvas(id: string): HTMLCanvasElement {
  const hit = toppingCanvasCache.get(id);
  if (hit) return hit;
  const c = imageToCanvas(`baker/topping-${id}.png`);
  toppingCanvasCache.set(id, c);
  return c;
}

export function toppingRatio(id: string): number {
  const s = assetSize(`baker/topping-${id}.png`);
  return s.h / Math.max(1, s.w);
}

export function isBakerPayload(p: unknown): p is BakerWorkPayload {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return o.kind === 'baker' && typeof o.shape === 'string' && Array.isArray(o.toppings);
}

/** 앨범·결과 화면용 작품 이미지 캔버스 */
export function renderBakerCanvas(payload: BakerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);

  // 부드러운 크림색 원형 카드
  const cx = size / 2;
  const cy = size / 2;
  const bg = ctx.createRadialGradient(cx, cy * 0.82, size * 0.05, cx, cy, size * 0.5);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#F1E8D8');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#DCE4D5';
  ctx.stroke();

  // 접시
  const plate = getImage('baker/plate.png');
  const pw = size * 0.86;
  const ph = pw * (assetSize('baker/plate.png').h / assetSize('baker/plate.png').w);
  ctx.drawImage(plate, cx - pw / 2, cy + size * 0.04 - ph / 2, pw, ph);

  const r = size * 0.27;
  // 쿠키
  const cookie = getCookieCanvas(payload.shape, payload.doughColor, payload.bake);
  const cw = r * 2.16;
  const ch = cw * (cookie.height / cookie.width);
  ctx.drawImage(cookie, cx - cw / 2, cy - size * 0.02 - ch / 2, cw, ch);

  // 크림
  if (payload.cream && CREAM_BY_ID[payload.cream]) {
    const cream = getCreamCanvas(payload.cream);
    const kr = r * 1.95;
    const kh = kr * (cream.height / cream.width);
    ctx.drawImage(cream, cx - kr / 2, cy - size * 0.04 - kh / 2, kr, kh);
  }

  // 토핑
  for (const t of payload.toppings) {
    if (!TOPPING_BY_ID[t.id] || !assetSize(`baker/topping-${t.id}.png`).w) continue;
    const tc = getToppingCanvas(t.id);
    const base = size * 0.185 * (TOPPING_BY_ID[t.id]?.size ?? 1);
    const ratio = tc.height / tc.width;
    const tw = Math.max(8, base);
    const th = tw * ratio;
    const tx = cx + t.x * r * 0.64;
    const ty = cy - size * 0.02 + t.y * r * 0.64;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(t.rot || 0);
    ctx.drawImage(tc, -tw / 2, -th / 2, tw, th);
    ctx.restore();
  }
  return canvas;
}

export function renderBakerDataUrl(payload: BakerWorkPayload, size: number): string {
  return renderBakerCanvas(payload, size).toDataURL('image/png');
}
