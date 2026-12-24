import type { BakerShapeId, BakerWorkPayload, BakeLevel, DishShapeId } from '../domain/types';
import { CREAM_BY_ID, DISH_COLOR_BY_ID as DISH_COL, DOUGH_BY_ID, TOPPING_BY_ID, normalizeDish } from '../data/baker';
import { imageToCanvas, assetSize } from '../assets';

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
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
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
      // 색상환을 돌 때 가장 가까운 방향으로 살짝 구운 갈색 쪽으로 기울인다
      // (분홍·연두 반죽이 파랑·보라를 거치지 않게)
      const dh = ((28 - hue + 540) % 360) - 180;
      hue = (hue + dh * 0.3 + 360) % 360;
      newL = clamp01(newL * 0.86);
      newS = clamp01(newS * 1.06 + 0.02);
    }
    const [nr, ng, nb] = hslToRgb(hue, newS, newL);
    d[i] = Math.round(nr * 255);
    d[i + 1] = Math.round(ng * 255);
    d[i + 2] = Math.round(nb * 255);
  }
  ctx.putImageData(img, 0, 0);
  // 질감 보강 — 평평한 클레이 느낌에 입체 음영과 구운 부스러기 점을 더한다
  addBakedTexture(ctx, out.width, out.height);
  doughCache.set(key, out);
  return out;
}

/** 결정적(seeded) 작은 점 — 같은 쿠키는 늘 같은 질감 */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 쿠키 표면 질감 — 위쪽 은은한 하이라이트·아래쪽 음영·구운 부스러기 결 */
function addBakedTexture(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createRadialGradient(w * 0.38, h * 0.3, w * 0.04, w * 0.52, h * 0.56, w * 0.62);
  g.addColorStop(0, 'rgba(255, 248, 228, 0.28)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(96, 60, 36, 0.24)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rnd = seededRandom(20261224);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (0.6 + rnd() * 1.9) * (w / 360);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.4, r), 0, Math.PI * 2);
    ctx.fillStyle = rnd() < 0.52 ? 'rgba(108, 72, 44, 0.10)' : 'rgba(255, 246, 226, 0.14)';
    ctx.fill();
  }
  ctx.restore();
}

/** 반투명 배경(앨범·진열장)에서 쿠키 밑에 깔아 주는 부드러운 접지 그림자 캔버스 */
const cookieShadowCache = new Map<number, HTMLCanvasElement>();
export function getCookieShadowCanvas(size = 320): HTMLCanvasElement {
  const hit = cookieShadowCache.get(size);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const cx = size / 2;
  const cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.48);
  g.addColorStop(0, 'rgba(72, 52, 38, 0.32)');
  g.addColorStop(0.65, 'rgba(72, 52, 38, 0.14)');
  g.addColorStop(1, 'rgba(72, 52, 38, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, size * 0.47, size * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  cookieShadowCache.set(size, c);
  return c;
}

// ── 쿠키 모양별 크림 배치 (쿠키 너비 대비) ─────────────────────
// 작업대(BakerStage)·완성/결과(renderBakerCanvas)·진열/앨범(투명 캔버스) 모두 같은 값을 쓴다.
// 하트·별처럼 각진 쿠키는 크림을 조금 작게·모양 중심에 맞춰 가장자리와 꼭짓점이 보이게 한다.
export const CREAM_LAYOUT: Record<BakerShapeId, { w: number; dx: number; dy: number }> = {
  // 크림 스월이 쿠키를 다 덮지 않도록 전 모양 15~20% 축소 — 하트는 특히 꼭짓점·위쪽 갈라진 홈이 보이게
  cookie: { w: 0.76, dx: 0, dy: -0.02 },
  toast: { w: 0.75, dx: 0, dy: -0.02 },
  // 하트는 크림을 살짝 오른쪽으로 옮기고 키워, 아래쪽 끝(뾰족한 꼭짓점)까지 자연스럽게 닿게 한다
  heart: { w: 0.72, dx: 0.032, dy: 0.028 },
  star: { w: 0.62, dx: 0, dy: 0.0 },
};

/** 쿠키(중심 cookieCx, cookieCy · 너비 cookieW) 위에 크림을 놓을 위치·너비 */
export function creamPlacement(shape: BakerShapeId, cookieCx: number, cookieCy: number, cookieW: number): { cx: number; cy: number; w: number } {
  const L = CREAM_LAYOUT[shape] ?? CREAM_LAYOUT.cookie;
  return { cx: cookieCx + L.dx * cookieW, cy: cookieCy + L.dy * cookieW, w: cookieW * L.w };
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
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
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
    // 초코 크림은 밝낤 대비·채도를 살려 평평한 느낌을 없앤다
    const newL =
      creamId === 'choco'
        ? clamp01(target.l + (c.l - 0.78) * 0.62)
        : clamp01(target.l * (0.72 + 0.28 * (c.l / 0.9)));
    const newS =
      creamId === 'choco'
        ? clamp01(target.s * (0.72 + 0.25 * Math.min(1, c.s / 0.3)))
        : clamp01(target.s * (0.48 + 0.2 * Math.min(1, c.s / 0.3)));
    const [nr, ng, nb] = hslToRgb(target.h, newS, newL);
    d[i] = Math.round(nr * 255);
    d[i + 1] = Math.round(ng * 255);
    d[i + 2] = Math.round(nb * 255);
  }
  ctx.putImageData(img, 0, 0);
  // 크림 질감 — 입체 음영을 더하고, 초코 크림에는 코코아 가루결을 뿌린다
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  {
    const w = out.width;
    const h = out.height;
    const g = ctx.createRadialGradient(w * 0.38, h * 0.32, w * 0.04, w * 0.54, h * 0.58, w * 0.62);
    g.addColorStop(0, 'rgba(255, 248, 235, 0.20)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    g.addColorStop(1, 'rgba(70, 40, 25, 0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (creamId === 'choco') {
      const rnd = seededRandom(777);
      for (let i = 0; i < 180; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = (0.6 + rnd() * 1.8) * (w / 360);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.4, r), 0, Math.PI * 2);
        ctx.fillStyle = rnd() < 0.55 ? 'rgba(84, 52, 34, 0.16)' : 'rgba(255, 222, 192, 0.12)';
        ctx.fill();
      }
    }
  }
  ctx.restore();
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

// ── 그릇 (v0.3.1): 소프트 3D PNG 에셋 4종 × 파스텔 색상 5종 ──────────────
//  - public/assets/baker/dish-{round,lace,wood,tray}.png (512×512 투명 PNG)
//  - 도자기 접시·트레이: 픽셀을 부드럽게 파스텔 색으로 다시 칠해 음영·질감을 살린다
//  - 나무 도마: 나뭇결의 명암을 그대로 두고 파스텔 색조를 자연스럽게 입힌다
const dishCache = new Map<string, HTMLCanvasElement>();
const dishBaseCache = new Map<string, HTMLCanvasElement>();
const dishRefCache = new Map<string, HSL>();
const dishTintedCache = new Map<string, HTMLCanvasElement>();
const dishShadowCache = new Map<number, HTMLCanvasElement>();

function dishBaseCanvas(shape: DishShapeId): HTMLCanvasElement | null {
  const hit = dishBaseCache.get(shape);
  if (hit) return hit;
  const path = `baker/dish-${shape}.png`;
  if (assetSize(path).w <= 1) return null;
  const c = imageToCanvas(path);
  dishBaseCache.set(shape, c);
  return c;
}

function dishBaseRef(shape: DishShapeId, base: HTMLCanvasElement): HSL {
  const hit = dishRefCache.get(shape);
  if (hit) return hit;
  const ctx = base.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const img = ctx.getImageData(0, 0, base.width, base.height);
  const d = img.data;
  let n = 0;
  let sh = 0;
  let ss = 0;
  let sl = 0;
  for (let i = 0; i < d.length; i += 4 * 17) {
    if (d[i + 3] < 128) continue;
    const c = rgbToHsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    // 색상환 평균은 대부분 한 계열이라 단순 평균 사용
    sh += c.h;
    ss += c.s;
    sl += c.l;
    n += 1;
  }
  const ref: HSL = n > 0 ? { h: sh / n, s: ss / n, l: sl / n } : { h: 35, s: 0.25, l: 0.86 };
  dishRefCache.set(shape, ref);
  return ref;
}

function getDishTinted(shape: DishShapeId, colorId: string): HTMLCanvasElement | null {
  const key = `${shape}|${colorId}`;
  const hit = dishTintedCache.get(key);
  if (hit) return hit;
  const base = dishBaseCanvas(shape);
  if (!base) return null;
  const ref = dishBaseRef(shape, base);
  const col = DISH_COL[colorId] ?? DISH_COL.cream;
  const tgt = hexToHsl(col.base, '#F4EBDD');
  const isWood = shape === 'wood';
  // 도자기는 음영 대비를 부드럽게 눌러 파스텔 색이 탁해지지 않게, 나무는 나뭇결 대비를 살린다
  const kBase = Math.max(0.5, Math.min(1.0, tgt.l / Math.max(1e-3, ref.l)));
  const k = isWood ? kBase : kBase * 0.55;
  const mixW = isWood ? 0.82 : 1;
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 6) continue;
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const c = rgbToHsl(r, g, b);
    const h2 = tgt.h;
    const s2 = clamp01(tgt.s * (0.72 + 0.28 * (c.s / Math.max(1e-3, ref.s))));
    let l2 = clamp01(tgt.l + (c.l - ref.l) * k);
    if (l2 > 0.9) l2 = 0.9 + (l2 - 0.9) * 0.5;
    const [nr, ng, nb] = hslToRgb(h2, s2, l2);
    if (mixW >= 1) {
      d[i] = Math.round(nr * 255);
      d[i + 1] = Math.round(ng * 255);
      d[i + 2] = Math.round(nb * 255);
    } else {
      d[i] = Math.round((nr * mixW + r * (1 - mixW)) * 255);
      d[i + 1] = Math.round((ng * mixW + g * (1 - mixW)) * 255);
      d[i + 2] = Math.round((nb * mixW + b * (1 - mixW)) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  dishTintedCache.set(key, out);
  return out;
}

/** 그릇 캔버스 (투명 배경) — 제빵 무대·앨범·진열장·썸네일에 공통 사용 */
export function getDishCanvas(shape: DishShapeId, colorId: string, size = 512): HTMLCanvasElement {
  const key = `${shape}|${colorId}|${size}`;
  const hit = dishCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;

  // 부드러운 접지 그림자 (그릇 아래로 살짝 번지는 그림자)
  let shadow = dishShadowCache.get(size);
  if (!shadow) {
    shadow = document.createElement('canvas');
    shadow.width = size;
    shadow.height = size;
    const sc = shadow.getContext('2d') as CanvasRenderingContext2D;
    const cx = size / 2;
    const cy = size / 2;
    const g = sc.createRadialGradient(cx, cy + size * 0.04, size * 0.1, cx, cy + size * 0.04, size * 0.46);
    g.addColorStop(0, 'rgba(72,56,44,0.30)');
    g.addColorStop(0.7, 'rgba(72,56,44,0.16)');
    g.addColorStop(1, 'rgba(72,56,44,0)');
    sc.fillStyle = g;
    sc.beginPath();
    sc.ellipse(cx, cy + size * 0.035, size * 0.455, size * 0.42, 0, 0, Math.PI * 2);
    sc.fill();
    dishShadowCache.set(size, shadow);
  }
  ctx.drawImage(shadow, 0, 0);

  const tinted = getDishTinted(shape, colorId);
  if (tinted) ctx.drawImage(tinted, 0, 0, size, size);
  dishCache.set(key, canvas);
  return canvas;
}

/** 진열장·결과 화면용: 접시 없이 투명 배경에 쿠키만 그린 캔버스 */
export function renderPastryTransparentCanvas(payload: BakerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.36;
  const cookie = getCookieCanvas(payload.shape, payload.doughColor, payload.bake);
  const cw = r * 2.16;
  const ch = cw * (cookie.height / cookie.width);
  // 쿠키 밑 부드러운 접지 그림자
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.drawImage(getCookieShadowCanvas(), cx - cw * 0.54, cy - ch * 0.5 + r * 0.2, cw * 1.08, ch * 1.0);
  ctx.restore();
  ctx.drawImage(cookie, cx - cw / 2, cy - ch / 2 + r * 0.06, cw, ch);
  if (payload.cream && CREAM_BY_ID[payload.cream]) {
    const cream = getCreamCanvas(payload.cream);
    const cp = creamPlacement(payload.shape, cx, cy + r * 0.06, cw);
    const kh = cp.w * (cream.height / cream.width);
    ctx.drawImage(cream, cp.cx - cp.w / 2, cp.cy - kh / 2, cp.w, kh);
  }
  for (const t of payload.toppings) {
    if (!TOPPING_BY_ID[t.id] || !assetSize(`baker/topping-${t.id}.png`).w) continue;
    const tc = getToppingCanvas(t.id);
    const base = size * 0.185 * (TOPPING_BY_ID[t.id]?.size ?? 1) * (t.scale ?? 1);
    const ratio = tc.height / tc.width;
    const tw = Math.max(6, base);
    const th = tw * ratio;
    const tx = cx + t.x * r * 0.64;
    const ty = cy + t.y * r * 0.64 + r * 0.06;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(t.rot || 0);
    ctx.drawImage(tc, -tw / 2, -th / 2, tw, th);
    ctx.restore();
  }
  return canvas;
}

/** 앨범·결과 화면용 작품 이미지 캔버스 */
export function renderBakerCanvas(payload: BakerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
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

  // 선택한 그릇 (없으면 기본 둥근 접시 · 크림색)
  const dish = normalizeDish(payload.dish);
  const dishCanvas = getDishCanvas(dish.shape, dish.color, 512);
  const dw = size * 0.86;
  const dh = dw;
  ctx.drawImage(dishCanvas, cx - dw / 2, cy + size * 0.04 - dh / 2, dw, dh);

  const r = size * 0.27;
  // 쿠키 (그릇 위에 살짝 떠 보이지 않게 접지 그림자 먼저)
  const cookie = getCookieCanvas(payload.shape, payload.doughColor, payload.bake);
  const cw = r * 2.16;
  const ch = cw * (cookie.height / cookie.width);
  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.drawImage(getCookieShadowCanvas(), cx - cw * 0.54, cy - size * 0.02 - ch * 0.5 + r * 0.16, cw * 1.08, ch * 1.0);
  ctx.restore();
  ctx.drawImage(cookie, cx - cw / 2, cy - size * 0.02 - ch / 2, cw, ch);

  // 크림 (모양별 배치 — 작업대·투명 캔버스와 같은 기준)
  if (payload.cream && CREAM_BY_ID[payload.cream]) {
    const cream = getCreamCanvas(payload.cream);
    const cp = creamPlacement(payload.shape, cx, cy - size * 0.02, cw);
    const kh = cp.w * (cream.height / cream.width);
    ctx.drawImage(cream, cp.cx - cp.w / 2, cp.cy - kh / 2, cp.w, kh);
  }

  // 토핑
  for (const t of payload.toppings) {
    if (!TOPPING_BY_ID[t.id] || !assetSize(`baker/topping-${t.id}.png`).w) continue;
    const tc = getToppingCanvas(t.id);
    const base = size * 0.185 * (TOPPING_BY_ID[t.id]?.size ?? 1) * (t.scale ?? 1);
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
