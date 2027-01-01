import type { BakerDish, BakerToppingPlacement, BakerWorkPayload, CakeFillingId, CakeLayer, DishShapeId } from '../domain/types';
import {
  CAKE_CREAM_BY_ID,
  CAKE_FILLINGS,
  DISH_COLOR_BY_ID,
  FILLING_BY_ID,
  ICING_BY_ID,
  SPONGE_BY_ID,
  TOPPING_BY_ID,
  normalizeDish,
  normalizeFillings,
  normalizeIcing,
  normalizeIcingStyle,
  normalizeLayers,
} from '../data/baker';
import { imageToCanvas, assetSize } from '../assets';

/**
 * 빵집 2차 개편 — 소프트 3D 클레이 "단면 케이크" 렌더러.
 *  - 그릇(접시 4종 × 5색): 기존 3D PNG 를 파스텔로 틴트해 원근 타원(접시)으로 깐다
 *  - 케이크 통째 보기: 아이싱(매끈·흘러내림·소용돌이)과 윗면 토핑(기존 3D 클레이 PNG)
 *  - 단면 커팅 보기: 잘라 낸 한 조각의 단면에 시트·크림·속재료 조각이 켜켜이 보인다
 *
 *  2차 보정(2026-12-28): 2D 벡터 윤곽선·평면 원통을 없애고, 좌상단 광원 + 하단 앰비언트
 *  오클루전 + 둥근 모서리 + 빵결(기공) + 클레이 그레인 + 접지 그림자로 3D 클레이 질감을 입혔다.
 */

// ── 색 도우미 ─────────────────────────────────────────────────
interface ClayTone {
  base: string;
  light: string;
  dark: string;
}
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [200, 180, 150];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`;
}
/** 결정적 난수 — 같은 케이크는 늘 같은 모양 */
function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function payloadSeed(p: BakerWorkPayload): number {
  const s = `${(p.layers ?? []).map((l) => l.sponge + l.cream).join(',')}|${(p.fillings ?? []).join(',')}|${p.icing}|${p.icingStyle}|${(p.toppings ?? []).map((t) => t.id).join(',')}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// ── 클레이 그레인(미세 질감) — 캔버스별 패턴 캐시 ─────────────
const grainCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();
function getGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (grainCache.has(ctx)) return grainCache.get(ctx) ?? null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rnd = seeded(0xc1a7c0de);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 128;
    const y = rnd() * 128;
    const r = 0.5 + rnd() * 1.2;
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.045 + rnd() * 0.06})` : `rgba(70,45,25,${0.035 + rnd() * 0.05})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const pat = ctx.createPattern(c, 'repeat');
  grainCache.set(ctx, pat);
  return pat;
}
/** 현재 클립 안쪽에 클레이 그레인을 얇게 덮는다 */
function overlayGrain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 1): void {
  const pat = getGrainPattern(ctx);
  if (!pat) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// ── 그릇 (접시) — 기존 3D PNG 틴트 ───────────────────────────
const dishCache = new Map<string, HTMLCanvasElement>();
const dishTintCache = new Map<string, HTMLCanvasElement>();
const dishDarkCache = new Map<string, HTMLCanvasElement>();

function getDishTinted(shape: DishShapeId, colorId: string): HTMLCanvasElement | null {
  const key = `${shape}|${colorId}`;
  const hit = dishTintCache.get(key);
  if (hit) return hit;
  const path = `baker/dish-${shape}.png`;
  if (assetSize(path).w <= 1) return null;
  const base = imageToCanvas(path);
  const col = DISH_COLOR_BY_ID[colorId] ?? DISH_COLOR_BY_ID.cream;
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  // 기준 밝기: 접시 PNG 의 밝은 영역을 파스텔 색으로 옮긴다
  const [tr, tg, tb] = hexToRgb(col.base);
  const [lr, lg, lb] = hexToRgb(col.light);
  const [dr, dg, db] = hexToRgb(col.dark);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 6) continue;
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // 원본 밝기 0.45~0.98 구간을 어두운색→기본색→밝은색 으로 매핑
    let nr: number, ng: number, nb: number;
    if (lum < 0.72) {
      const t = clamp01((lum - 0.4) / 0.32);
      nr = dr + (tr - dr) * t;
      ng = dg + (tg - dg) * t;
      nb = db + (tb - db) * t;
    } else {
      const t = clamp01((lum - 0.72) / 0.28) * 0.55;
      nr = tr + (lr - tr) * t;
      ng = tg + (lg - tg) * t;
      nb = tb + (lb - tb) * t;
    }
    d[i] = nr;
    d[i + 1] = ng;
    d[i + 2] = nb;
  }
  ctx.putImageData(img, 0, 0);
  dishTintCache.set(key, out);
  return out;
}

/** 접시 스프라이트(원근 타원용, 그림자 없음) — dark=true 면 접시 두께용 어두운 사본 */
export function getDishSprite(shape: DishShapeId, colorId: string, dark = false): HTMLCanvasElement | null {
  const base = getDishTinted(shape, colorId);
  if (!base) return null;
  if (!dark) return base;
  const key = `${shape}|${colorId}`;
  const hit = dishDarkCache.get(key);
  if (hit) return hit;
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = d[i] * 0.66;
    d[i + 1] = d[i + 1] * 0.59;
    d[i + 2] = d[i + 2] * 0.56;
  }
  ctx.putImageData(img, 0, 0);
  dishDarkCache.set(key, out);
  return out;
}

/** 그릇 캔버스 (투명 배경) — 도구판·앨범·진열대 공용 (위에서 본 미니 아이콘) */
export function getDishCanvas(shape: DishShapeId, colorId: string, size = 512): HTMLCanvasElement {
  const key = `${shape}|${colorId}|${size}`;
  const hit = dishCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  // 접지 그림자
  const g = ctx.createRadialGradient(size / 2, size * 0.56, size * 0.1, size / 2, size * 0.56, size * 0.46);
  g.addColorStop(0, 'rgba(72,56,44,0.30)');
  g.addColorStop(0.7, 'rgba(72,56,44,0.14)');
  g.addColorStop(1, 'rgba(72,56,44,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(size / 2, size * 0.56, size * 0.45, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  const tinted = getDishTinted(shape, colorId);
  if (tinted) ctx.drawImage(tinted, 0, 0, size, size);
  dishCache.set(key, canvas);
  return canvas;
}

// ── 토핑 (기존 3D 클레이 PNG) ─────────────────────────────────
const toppingCache = new Map<string, HTMLCanvasElement>();
export function getCakeToppingCanvas(id: string): HTMLCanvasElement | null {
  const hit = toppingCache.get(id);
  if (hit) return hit;
  const path = `baker/topping-${id}.png`;
  if (assetSize(path).w <= 1) return null;
  const c = imageToCanvas(path);
  toppingCache.set(id, c);
  return c;
}

// v2.1-fix2 — 토핑 PNG 는 아래쪽에 투명 여백이 있어(딸기 ~14%, 사탕류 ~12%) 그만큼 접지 그림자가
// 실제 바닥보다 아래에 떠 보였다. 이미지의 실제 불투명 하단(알파 기준)을 재서 '발' 위치로 쓴다.
const toppingFootCache = new WeakMap<HTMLCanvasElement, number>();
/** 이미지 높이 대비 불투명 바닥의 아래 모서리 비율(0..1) */
function toppingFootFrac(img: HTMLCanvasElement): number {
  const hit = toppingFootCache.get(img);
  if (hit !== undefined) return hit;
  let frac = 1;
  try {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      // 행마다 불투명 알파 합(가로 폭 기준 픽셀 수)을 구해, 바닥에서부터 3% 이상 차 있는 첫 행을 찾는다.
      // → 안티에일리어스로 흩어진 한두 픽셀은 무시하고 실제 몸체가 닿는 하단을 얻는다.
      const minMass = Math.max(1.5, c.width * 0.03);
      for (let y = c.height - 1; y >= 0; y--) {
        let mass = 0;
        for (let x = 0; x < c.width; x++) mass += d[(y * c.width + x) * 4 + 3] / 255;
        if (mass >= minMass) {
          frac = (y + 1) / c.height;
          break;
        }
      }
    }
  } catch {
    // 캔버스를 읽을 수 없는 환경에서는 이미지 전체 높이를 바닥으로 본다
  }
  toppingFootCache.set(img, frac);
  return frac;
}

// ── 케이크 기하 ───────────────────────────────────────────────
export interface CakeGeom {
  cx: number;
  /** 윗면 타원 중심 */
  topCy: number;
  /** 윗면 가로·세로 반지름 */
  rx: number;
  ry: number;
  /** 옆면 높이 */
  bodyH: number;
  /** 아랫면 타원 중심 */
  bottomCy: number;
}

export function cakeGeom(size: number, layers: number, opts?: { noPlate?: boolean }): CakeGeom {
  const cx = size * 0.5;
  const rx = size * 0.275;
  const ry = rx * 0.36;
  const bodyH = rx * (0.36 + 0.155 * Math.max(2, Math.min(4, layers)));
  const bottomCy = size * (opts?.noPlate ? 0.78 : 0.745);
  const topCy = bottomCy - bodyH;
  return { cx, topCy, rx, ry, bodyH, bottomCy };
}

/** 케이크 윗면 타원 위의 정규화 좌표(-1..1) → 캔버스 좌표 */
export function topPointOf(geom: CakeGeom, nx: number, ny: number): { x: number; y: number; depth: number } {
  return {
    x: geom.cx + nx * geom.rx * 0.78,
    y: geom.topCy + ny * geom.ry * 0.74,
    depth: ny,
  };
}
/** 캔버스 좌표 → 윗면 정규화 좌표 (안쪽이면 inside) */
export function topNormOf(geom: CakeGeom, px: number, py: number): { x: number; y: number; inside: boolean } {
  const x = (px - geom.cx) / (geom.rx * 0.78);
  const y = (py - geom.topCy) / (geom.ry * 0.74);
  return { x, y, inside: x * x + y * y <= 1.02 };
}

/** 케이크 실루엣 (옆면 + 윗면 앞쪽 테두리) */
function cylinderPath(ctx: CanvasRenderingContext2D, g: CakeGeom): void {
  ctx.beginPath();
  ctx.moveTo(g.cx - g.rx, g.topCy);
  ctx.lineTo(g.cx - g.rx, g.bottomCy);
  ctx.ellipse(g.cx, g.bottomCy, g.rx, g.ry, 0, Math.PI, 0, true);
  ctx.lineTo(g.cx + g.rx, g.topCy);
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI, false);
  ctx.closePath();
}

/** 원기둥 옆면을 감싸는 가로 그라데이션 — 왼쪽 앞 광원, 오른쪽 뒤 그늘 */
function cylinderGrad(ctx: CanvasRenderingContext2D, g: CakeGeom, tone: ClayTone): CanvasGradient {
  const grad = ctx.createLinearGradient(g.cx - g.rx, 0, g.cx + g.rx, 0);
  grad.addColorStop(0.0, mixHex(tone.dark, tone.base, 0.42));
  grad.addColorStop(0.07, mixHex(tone.dark, tone.base, 0.78));
  grad.addColorStop(0.24, mixHex(tone.base, tone.light, 0.9));
  grad.addColorStop(0.44, tone.base);
  grad.addColorStop(0.7, mixHex(tone.base, tone.dark, 0.3));
  grad.addColorStop(0.9, mixHex(tone.base, tone.dark, 0.62));
  grad.addColorStop(1.0, tone.dark);
  return grad;
}

/** 접시(원근 타원) — 바닥 그림자 + 두께 + 윗면 */
function drawPlate(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, size: number): void {
  const dish: BakerDish = normalizeDish(p.dish);
  const rxP = g.rx * 1.66;
  const ryP = rxP * 0.36;
  const cyP = g.bottomCy + g.ry * 0.16;
  const squash = 0.36;
  // 1) 작업대 바닥에 드리우는 부드러운 그림자
  ctx.save();
  const sh = ctx.createRadialGradient(g.cx + rxP * 0.06, cyP + ryP * 0.62, rxP * 0.15, g.cx + rxP * 0.06, cyP + ryP * 0.62, rxP * 1.18);
  sh.addColorStop(0, 'rgba(58,40,26,0.4)');
  sh.addColorStop(0.55, 'rgba(58,40,26,0.22)');
  sh.addColorStop(1, 'rgba(58,40,26,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(g.cx + rxP * 0.06, cyP + ryP * 0.66, rxP * 1.2, ryP * 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const sprite = getDishSprite(dish.shape, dish.color, false);
  const rim = getDishSprite(dish.shape, dish.color, true);
  if (!sprite || !rim) {
    // 에셋이 없을 때의 단순 원근 접시
    const col = DISH_COLOR_BY_ID[dish.color] ?? DISH_COLOR_BY_ID.cream;
    ctx.save();
    ctx.fillStyle = col.dark;
    ctx.beginPath();
    ctx.ellipse(g.cx, cyP + ryP * 0.2, rxP, ryP, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.base;
    ctx.beginPath();
    ctx.ellipse(g.cx, cyP, rxP, ryP, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const d = (rxP * 2) / 0.715; // 접시 PNG 내용이 이미지 폭의 약 71.5%
  // 2) 접시 두께(아래로 살짝 내린 어두운 사본)
  ctx.save();
  ctx.translate(g.cx, cyP + ryP * 0.2);
  ctx.scale(1, squash);
  ctx.drawImage(rim, -d / 2, -d / 2, d, d);
  ctx.restore();
  // 3) 접시 윗면
  ctx.save();
  ctx.translate(g.cx, cyP);
  ctx.scale(1, squash);
  ctx.drawImage(sprite, -d / 2, -d / 2, d, d);
  ctx.restore();
  // 4) 접시 앞쪽 림 하이라이트 (부드러운 광택)
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, size * 0.006);
  ctx.beginPath();
  ctx.ellipse(g.cx, cyP, rxP * 0.97, ryP * 0.97, 0, Math.PI * 0.12, Math.PI * 0.88, false);
  ctx.stroke();
  ctx.restore();
}

/** 접시 위에 케이크가 닿는 진한 접지 그림자 (+ 오른쪽 아래로 드리우는 그림자) */
function drawCakeContactShadow(ctx: CanvasRenderingContext2D, g: CakeGeom): void {
  ctx.save();
  // 접시 위 접지 그림자
  const cy = g.bottomCy + g.ry * 0.22;
  ctx.save();
  ctx.translate(g.cx, cy);
  ctx.scale(1, (g.ry * 1.42) / (g.rx * 1.2));
  const grad = ctx.createRadialGradient(0, 0, g.rx * 0.5, 0, 0, g.rx * 1.2);
  grad.addColorStop(0, 'rgba(62,42,28,0.46)');
  grad.addColorStop(0.62, 'rgba(62,42,28,0.26)');
  grad.addColorStop(1, 'rgba(62,42,28,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, g.rx * 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 오른쪽 아래로 비스듬히 드리우는 그림자
  ctx.save();
  ctx.translate(g.cx + g.rx * 0.42, g.bottomCy + g.ry * 0.5);
  ctx.scale(1, 0.46);
  const cast = ctx.createRadialGradient(0, 0, g.rx * 0.2, 0, 0, g.rx);
  cast.addColorStop(0, 'rgba(62,42,28,0.24)');
  cast.addColorStop(1, 'rgba(62,42,28,0)');
  ctx.fillStyle = cast;
  ctx.beginPath();
  ctx.arc(0, 0, g.rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawShadow(ctx: CanvasRenderingContext2D, g: CakeGeom, size: number): void {
  const grad = ctx.createRadialGradient(g.cx, g.bottomCy + g.ry * 0.32, g.rx * 0.1, g.cx, g.bottomCy + g.ry * 0.32, g.rx * 1.25);
  grad.addColorStop(0, 'rgba(70,50,36,0.34)');
  grad.addColorStop(0.7, 'rgba(70,50,36,0.14)');
  grad.addColorStop(1, 'rgba(70,50,36,0)');
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(g.cx, g.bottomCy + g.ry * 0.32, g.rx * 1.22, g.ry * 1.0 + size * 0.015, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 원기둥 옆면의 한 띠(시트/크림) — 원통 가로 음영 + 위아래 부드러운 경계 그늘 + 빵결/크림 질감.
 * cylinderPath 클립 안에서만 칠한다.
 */
function paintBand(
  ctx: CanvasRenderingContext2D,
  g: CakeGeom,
  topY: number,
  bottomY: number,
  tone: ClayTone,
  kind: 'sponge' | 'cream',
  rnd: () => number,
): void {
  const h = bottomY - topY;
  if (h <= 0.4) return;
  ctx.save();
  // 이 띠 구간만 보이게 (위아래로 살짝 오버랩해 틈이 생기지 않게)
  ctx.beginPath();
  ctx.rect(g.cx - g.rx - 2, topY - 0.5, g.rx * 2 + 4, h + 1);
  ctx.clip();
  cylinderPath(ctx, g);
  ctx.clip();

  ctx.fillStyle = cylinderGrad(ctx, g, tone);
  ctx.fillRect(g.cx - g.rx - 2, topY - 1, g.rx * 2 + 4, h + 2);

  // 위쪽 밝은 면 / 아래쪽 접힘 그늘 (둥근 클레이 경계)
  const vt = ctx.createLinearGradient(0, topY, 0, bottomY);
  vt.addColorStop(0, rgba(tone.light, 0.3));
  vt.addColorStop(Math.min(0.5, (g.rx * 0.05) / h), rgba(tone.light, 0));
  vt.addColorStop(Math.max(0.5, 1 - (g.rx * 0.085) / h), rgba(tone.dark, 0));
  vt.addColorStop(1, rgba(tone.dark, 0.3));
  ctx.fillStyle = vt;
  ctx.fillRect(g.cx - g.rx - 2, topY - 1, g.rx * 2 + 4, h + 2);

  if (kind === 'sponge') {
    // 빵결 기공 — 작고 부드러운 점들
    const n = Math.round((h * g.rx * 2) / 260);
    for (let k = 0; k < n; k++) {
      const px = g.cx - g.rx + rnd() * g.rx * 2;
      const py = topY + rnd() * h;
      const rr = Math.max(0.7, g.rx * (0.006 + rnd() * 0.011));
      ctx.fillStyle = rnd() < 0.55 ? rgba(tone.dark, 0.2) : rgba(tone.light, 0.38);
      ctx.beginPath();
      ctx.ellipse(px, py, rr * 1.25, rr, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 크림 — 부드러운 짜기 물결 두 줄
    ctx.strokeStyle = rgba(tone.light, 0.55);
    ctx.lineWidth = Math.max(1, h * 0.26);
    ctx.lineCap = 'round';
    for (let row = 0; row < 1; row++) {
      ctx.beginPath();
      const steps = 14;
      for (let s = 0; s <= steps; s++) {
        const px = g.cx - g.rx + (g.rx * 2 * s) / steps;
        const py = topY + h * (0.45 + row * 0.3) + Math.sin(s * 1.9 + row) * h * 0.1;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  overlayGrain(ctx, g.cx - g.rx - 2, topY, g.rx * 2 + 4, h, 0.8);
  ctx.restore();
}

/** 원기둥 옆면 공통 마무리 — 아래쪽 앰비언트 오클루전 + 윗 테두리 림 라이트 */
function finishCylinder(ctx: CanvasRenderingContext2D, g: CakeGeom, tone: ClayTone): void {
  ctx.save();
  cylinderPath(ctx, g);
  ctx.clip();
  // 아래쪽 앰비언트 오클루전
  const ao = ctx.createLinearGradient(0, g.bottomCy - g.bodyH * 0.35, 0, g.bottomCy + g.ry);
  ao.addColorStop(0, 'rgba(48,28,16,0)');
  ao.addColorStop(0.65, 'rgba(48,28,16,0.16)');
  ao.addColorStop(1, 'rgba(48,28,16,0.38)');
  ctx.fillStyle = ao;
  ctx.fillRect(g.cx - g.rx - 2, g.bottomCy - g.bodyH * 0.35, g.rx * 2 + 4, g.bodyH * 0.35 + g.ry + 2);
  // 윗 테두리(앞쪽 둘레) 부드러운 림 라이트
  ctx.strokeStyle = rgba(tone.light, 0.55);
  ctx.lineWidth = Math.max(1.2, g.rx * 0.035);
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.97, g.ry * 0.97, 0, Math.PI * 0.16, Math.PI * 0.84, false);
  ctx.stroke();
  ctx.restore();
}

function normalized(p: BakerWorkPayload): BakerWorkPayload {
  return {
    ...p,
    layers: normalizeLayers(p.layers),
    fillings: normalizeFillings(p.fillings),
    icing: normalizeIcing(p.icing),
    icingStyle: normalizeIcingStyle(p.icingStyle),
    dish: normalizeDish(p.dish),
  };
}

function layerSlots(layers: CakeLayer[]): Array<{ spongePct: number; creamPct: number }> {
  // 층마다 시트 70% + 크림 30%
  return layers.map(() => ({ spongePct: 0.7, creamPct: 0.3 }));
}

/** 통째(또는 잘린) 케이크 옆면 — 드립 스타일은 아래쪽에 시트·크림 층이 그대로 보인다 */
function drawCakeBody(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, seed: number): void {
  const icing: ClayTone = ICING_BY_ID[p.icing];
  const layers = p.layers;
  const layerH = g.bodyH / layers.length;
  const topY = g.topCy;
  const rnd = seeded(seed);

  // 1) 기본 껍질(아이싱 색) — 원통 음영으로 통째 칠한다
  ctx.save();
  cylinderPath(ctx, g);
  ctx.fillStyle = cylinderGrad(ctx, g, icing);
  ctx.fill();
  ctx.restore();

  if (p.icingStyle === 'drip') {
    // 아래쪽은 '누드 케이크'처럼 시트·크림 층이 보인다
    const icingDepth = g.bodyH * 0.42;
    const nakedTop = topY + icingDepth;
    ctx.save();
    cylinderPath(ctx, g);
    ctx.clip();
    for (let i = 0; i < layers.length; i++) {
      // i=0 이 맨 아래층 — 위에서부터 그리지 않게 y 를 아래에서 위로 잡는다
      const layerTop = g.bottomCy - (i + 1) * layerH;
      // 맨 아래층은 밑면 타원의 앞쪽 호(bottomCy~bottomCy+ry)까지 이어서 채운다
      const layerBottom = i === 0 ? g.bottomCy + g.ry : g.bottomCy - i * layerH;
      const visibleTop = Math.max(nakedTop, layerTop);
      if (layerBottom > visibleTop) {
        const sp = SPONGE_BY_ID[layers[i].sponge] ?? SPONGE_BY_ID.vanilla;
        const creamTop = layerTop;
        const creamBottom = Math.min(layerTop + layerH * 0.3, layerBottom);
        const vCreamBottom = Math.max(nakedTop, creamBottom);
        // 크림 띠(층 맨 위 30%)
        if (vCreamBottom > visibleTop) {
          const cr = CAKE_CREAM_BY_ID[layers[i].cream] ?? CAKE_CREAM_BY_ID.milk;
          paintBand(ctx, g, visibleTop, vCreamBottom, cr, 'cream', rnd);
        }
        // 시트 띠
        const spongeTop = Math.max(visibleTop, creamBottom);
        if (layerBottom > spongeTop) paintBand(ctx, g, spongeTop, layerBottom, sp, 'sponge', rnd);
        void creamTop;
      }
    }
    // 아이싱 윗부분을 다시 덮는다 (흘러내림이 시작되는 윗동)
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.cx - g.rx - 4, topY - 2, g.rx * 2 + 8, icingDepth + 2);
    ctx.clip();
    cylinderPath(ctx, g);
    ctx.fillStyle = cylinderGrad(ctx, g, icing);
    ctx.fill();
    // 아이싱 끝단 아래로 드리우는 부드러운 그늘
    const edgeShade = ctx.createLinearGradient(0, nakedTop - 0.5, 0, nakedTop + g.rx * 0.1);
    edgeShade.addColorStop(0, rgba(icing.dark, 0.5));
    edgeShade.addColorStop(1, rgba(icing.dark, 0));
    ctx.fillStyle = edgeShade;
    ctx.fillRect(g.cx - g.rx - 2, nakedTop, g.rx * 2 + 4, g.rx * 0.1);
    ctx.restore();

    // 흘러내리는 아이싱 방울 — 앞쪽 둘레를 따라 길이가 제각각, 둥글고 도톰하게
    const drips = 10;
    for (let i = 0; i <= drips; i++) {
      const theta = Math.PI * (0.06 + (0.88 * i) / drips);
      const px = g.cx + Math.cos(theta) * g.rx * 0.985;
      const py = topY + Math.sin(theta) * g.ry * 0.985;
      const len = icingDepth * (0.34 + rnd() * 0.8) * (0.72 + 0.28 * Math.sin(theta));
      const w = g.rx * (0.115 + rnd() * 0.045);
      // 방울 아래 접지 그늘
      ctx.save();
      const shd = ctx.createRadialGradient(px + w * 0.12, py + len + w * 0.18, w * 0.1, px + w * 0.12, py + len + w * 0.18, w * 1.7);
      shd.addColorStop(0, 'rgba(60,36,20,0.3)');
      shd.addColorStop(1, 'rgba(60,36,20,0)');
      ctx.fillStyle = shd;
      ctx.beginPath();
      ctx.ellipse(px + w * 0.12, py + len + w * 0.18, w * 1.7, w * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // 방울 몸통 — 둥근 아래 끝
      const grad = ctx.createLinearGradient(px - w, 0, px + w, 0);
      grad.addColorStop(0, mixHex(icing.base, icing.light, 0.55));
      grad.addColorStop(0.4, icing.light);
      grad.addColorStop(0.75, icing.base);
      grad.addColorStop(1, icing.dark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px - w, py - 1);
      ctx.lineTo(px - w, py + len * 0.72);
      ctx.quadraticCurveTo(px - w * 0.98, py + len + w * 0.55, px, py + len + w * 0.62);
      ctx.quadraticCurveTo(px + w * 0.98, py + len + w * 0.55, px + w, py + len * 0.72);
      ctx.lineTo(px + w, py - 1);
      ctx.closePath();
      ctx.fill();
      // 윤기 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(px - w * 0.34, py + len * 0.55, w * 0.2, len * 0.24, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (p.icingStyle === 'swirl') {
    // 소용돌이 짜기 — 옆면에 도톰한 짜기 줄(로프)들을 입체로!
    ctx.save();
    cylinderPath(ctx, g);
    ctx.clip();
    const cols = 12;
    for (let i = 0; i < cols; i++) {
      const t = (i + 0.5) / cols;
      const theta = Math.PI * t; // 왼쪽(π) → 오른쪽(0)
      const px = g.cx + Math.cos(theta) * g.rx * 0.985;
      const depth = Math.sin(theta);
      const y0 = topY + depth * g.ry;
      const y1 = g.bottomCy + depth * g.ry;
      const w = g.rx * (0.05 + 0.14 * depth);
      const build = (ox: number, oy: number) => {
        ctx.beginPath();
        const steps = 10;
        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          const wave = Math.sin(u * Math.PI * 2.3 + i * 0.9) * g.rx * 0.045;
          const yy = y0 + (y1 - y0) * u;
          const xx = px + wave + ox;
          if (k === 0) ctx.moveTo(xx, yy + oy);
          else ctx.lineTo(xx, yy + oy);
        }
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // 1) 그림자
      ctx.strokeStyle = rgba(icing.dark, 0.55);
      ctx.lineWidth = w * 1.02;
      build(w * 0.24, w * 0.12);
      ctx.stroke();
      // 2) 몸통
      ctx.strokeStyle = mixHex(icing.base, icing.light, 0.25);
      ctx.lineWidth = w * 0.9;
      build(0, 0);
      ctx.stroke();
      // 3) 하이라이트
      ctx.strokeStyle = rgba(icing.light, 0.9);
      ctx.lineWidth = w * 0.34;
      build(-w * 0.16, -w * 0.1);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // 매끈 — 부드러운 세로 윤기와 아래쪽 결
    ctx.save();
    cylinderPath(ctx, g);
    ctx.clip();
    const hl = ctx.createLinearGradient(g.cx - g.rx * 0.55, topY, g.cx - g.rx * 0.05, g.bottomCy);
    hl.addColorStop(0, 'rgba(255,255,255,0.5)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.ellipse(g.cx - g.rx * 0.36, topY + g.bodyH * 0.46, g.rx * 0.14, g.bodyH * 0.58, 0.06, 0, Math.PI * 2);
    ctx.fill();
    // 오른쪽 가장자리 반사광(림 라이트)
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = g.rx * 0.05;
    ctx.beginPath();
    ctx.ellipse(g.cx, (topY + g.bottomCy) / 2, g.rx * 0.94, g.bodyH * 0.5 + g.ry * 0.8, 0, -0.42, 0.42);
    ctx.stroke();
    ctx.restore();
  }

  // 공통 질감 + 아래 AO + 윗 림
  ctx.save();
  cylinderPath(ctx, g);
  ctx.clip();
  overlayGrain(ctx, g.cx - g.rx - 2, topY, g.rx * 2 + 4, g.bodyH + g.ry + 2, 0.9);
  ctx.restore();
  finishCylinder(ctx, g, icing);
}

/** 윗면 가장자리 안쪽 그늘 + 광택 (아이싱·시트 공통) */
function topRimShade(ctx: CanvasRenderingContext2D, g: CakeGeom, tone: ClayTone): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI * 2);
  ctx.clip();
  // 가장자리 안쪽 부드러운 그늘
  ctx.strokeStyle = rgba(tone.dark, 0.34);
  ctx.lineWidth = g.rx * 0.09;
  ctx.filter = 'blur(3px)';
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.99, g.ry * 0.99, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.filter = 'none';
  // 왼쪽 위 광택
  const sheen = ctx.createRadialGradient(g.cx - g.rx * 0.32, g.topCy - g.ry * 0.32, 1, g.cx - g.rx * 0.3, g.topCy - g.ry * 0.3, g.rx * 0.52);
  sheen.addColorStop(0, 'rgba(255,255,255,0.4)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.ellipse(g.cx - g.rx * 0.3, g.topCy - g.ry * 0.3, g.rx * 0.5, g.ry * 0.5, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 앞쪽 테두리 림 라이트
  ctx.save();
  ctx.strokeStyle = rgba(tone.light, 0.7);
  ctx.lineWidth = Math.max(1, g.rx * 0.028);
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.985, g.ry * 0.985, 0, Math.PI * 0.12, Math.PI * 0.88, false);
  ctx.stroke();
  ctx.restore();
}

/** 케이크 윗면 아이싱 */
function drawCakeTop(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, seed: number): void {
  const icing: ClayTone = ICING_BY_ID[p.icing];
  const rnd = seeded(seed ^ 0x9e3779b9);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(g.cx - g.rx * 0.28, g.topCy - g.ry * 0.42, g.rx * 0.04, g.cx, g.topCy, g.rx * 1.08);
  grad.addColorStop(0, icing.light);
  grad.addColorStop(0.58, icing.base);
  grad.addColorStop(1, mixHex(icing.base, icing.dark, 0.62));
  ctx.fillStyle = grad;
  ctx.fill();

  // 클레이 결 점 (아주 옅게)
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 46; i++) {
    const th = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * 0.88;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(90,60,40,0.08)';
    ctx.beginPath();
    ctx.arc(g.cx + Math.cos(th) * g.rx * rr, g.topCy + Math.sin(th) * g.ry * rr, Math.max(0.5, g.rx * 0.016), 0, Math.PI * 2);
    ctx.fill();
  }
  overlayGrain(ctx, g.cx - g.rx, g.topCy - g.ry, g.rx * 2, g.ry * 2, 0.7);
  ctx.restore();

  if (p.icingStyle === 'swirl') {
    // 소용돌이 짜기 — 윗면에 동심 소라 껍질 짜기 줄 (도톰한 클레이 구슬 이어 붙이기)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(g.cx, g.topCy, g.rx * 0.97, g.ry * 0.97, 0, 0, Math.PI * 2);
    ctx.clip();
    const beads = 96;
    const turns = 2.35;
    const pts: Array<{ x: number; y: number; r: number }> = [];
    for (let k = 0; k <= beads; k++) {
      const u = k / beads;
      const ang = -Math.PI * 0.55 + u * turns * Math.PI * 2;
      const rad = 1 - 0.9 * Math.pow(u, 0.82);
      const x = g.cx + Math.cos(ang) * g.rx * 0.84 * rad;
      const y = g.topCy + Math.sin(ang) * g.ry * 0.84 * rad;
      const r = g.rx * (0.105 - 0.045 * u) * 1.25;
      pts.push({ x, y, r });
    }
    // 그림자 (아래 오른쪽)
    for (const pt of pts) {
      ctx.fillStyle = rgba(icing.dark, 0.3);
      ctx.beginPath();
      ctx.arc(pt.x + pt.r * 0.28, pt.y + pt.r * 0.34, pt.r * 0.94, 0, Math.PI * 2);
      ctx.fill();
    }
    // 몸통
    for (const pt of pts) {
      const bg = ctx.createRadialGradient(pt.x - pt.r * 0.35, pt.y - pt.r * 0.4, pt.r * 0.08, pt.x, pt.y, pt.r * 1.05);
      bg.addColorStop(0, icing.light);
      bg.addColorStop(0.55, icing.base);
      bg.addColorStop(1, mixHex(icing.base, icing.dark, 0.5));
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 작은 윤기 점들
    for (let k = 0; k < pts.length; k += 2) {
      const pt = pts[k];
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.ellipse(pt.x - pt.r * 0.3, pt.y - pt.r * 0.34, pt.r * 0.26, pt.r * 0.16, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (p.icingStyle === 'smooth') {
    // 가장자리 진주 짜기 — 작은 클레이 방울들 (그림자 → 몸통)
    const dots = 20;
    const pearls: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < dots; i++) {
      const th = (i / dots) * Math.PI * 2;
      pearls.push({ x: g.cx + Math.cos(th) * g.rx * 0.88, y: g.topCy + Math.sin(th) * g.ry * 0.86, r: g.rx * 0.07 });
    }
    for (const d of pearls) {
      ctx.fillStyle = rgba(icing.dark, 0.36);
      ctx.beginPath();
      ctx.ellipse(d.x + d.r * 0.28, d.y + d.r * 0.4, d.r * 0.95, d.r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const d of pearls) {
      const dg = ctx.createRadialGradient(d.x - d.r * 0.32, d.y - d.r * 0.36, d.r * 0.08, d.x, d.y, d.r * 1.05);
      dg.addColorStop(0, '#ffffff');
      dg.addColorStop(0.5, icing.light);
      dg.addColorStop(1, mixHex(icing.base, icing.dark, 0.35));
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 매끈/드립 공통 윤기 하이라이트
  if (p.icingStyle !== 'swirl') {
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(g.cx - g.rx * 0.34, g.topCy - g.ry * 0.3, g.rx * 0.26, g.ry * 0.22, -0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  topRimShade(ctx, g, icing);
}

/** 토핑 하나 그리기 — (x,y) 는 윗면의 캔버스 좌표, size 는 기준 크기(px) */
export function drawToppingAt(
  ctx: CanvasRenderingContext2D,
  t: BakerToppingPlacement,
  x: number,
  y: number,
  baseSize: number,
): void {
  const def = TOPPING_BY_ID[t.id];
  const img = def ? getCakeToppingCanvas(t.id) : null;
  if (!def || !img) return;
  const w = baseSize * def.size * (t.scale ?? 1);
  const h = w * (img.height / Math.max(1, img.width));
  // v2.1 — 토핑이 케이크 위에 떠 보이지 않게 바닥을 아이싱에 살짝 묻히고, 접지 그림자를 바닥 바로 밑에 붙인다
  // v2.1-fix2 — 그림자 자리를 고정 오프셋(h*0.17)이 아니라 PNG 의 실제 불투명 바닥(발)에 맞춘다.
  //   회전이 있으면 발도 같이 돌므로, 토핑과 같은 회전 틀 안에서 그림자를 그린다.
  const rot = t.rot || 0;
  const drawTop = -h * 0.84;
  const footY = drawTop + h * toppingFootFrac(img);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  // 토핑 접지 그림자 — 부드러운 타원 (닿는 곳은 진하고 바깥은 옅게)
  const sh = ctx.createRadialGradient(w * 0.03, footY, w * 0.04, w * 0.03, footY, w * 0.46);
  sh.addColorStop(0, 'rgba(60,38,22,0.4)');
  sh.addColorStop(0.6, 'rgba(60,38,22,0.17)');
  sh.addColorStop(1, 'rgba(60,38,22,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(w * 0.03, footY, w * 0.44, w * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  // 닿는 자리의 진한 접지 점
  ctx.fillStyle = 'rgba(56,34,20,0.26)';
  ctx.beginPath();
  ctx.ellipse(0, footY - w * 0.01, w * 0.26, w * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(img, -w / 2, drawTop, w, h);
  ctx.restore();
}

function isInSliceZone(t: BakerToppingPlacement): boolean {
  return t.x >= 0.05 && t.y >= -0.3;
}

function drawToppingsOnTop(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, cut: boolean): void {
  const base = g.rx * 0.62;
  const sorted = [...(p.toppings ?? [])].sort((a, b) => a.y - b.y);
  for (const t of sorted) {
    if (cut && isInSliceZone(t)) continue;
    const pt = topPointOf(g, t.x, t.y);
    const depthScale = 0.9 + (pt.depth + 1) * 0.06;
    drawToppingAt(ctx, t, pt.x, pt.y + g.ry * 0.08, base * depthScale);
  }
}

// ── 단면 조각 ─────────────────────────────────────────────────
/** 채운 조각(딸기·블루베리 등) 하나 */
function drawFillingPiece(ctx: CanvasRenderingContext2D, id: CakeFillingId, x: number, y: number, r: number, rot = 0): void {
  const f = FILLING_BY_ID[id] ?? CAKE_FILLINGS[0];
  ctx.save();
  ctx.translate(x, y);
  // 부드러운 접지 그림자
  ctx.fillStyle = 'rgba(70,45,30,0.2)';
  ctx.beginPath();
  ctx.ellipse(r * 0.12, r * 0.52, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(rot);
  if (f.piece === 'slice') {
    // 딸기 조각 — 둥근 삼각형 + 씨앗 점
    const grad = ctx.createLinearGradient(-r, -r, r, r);
    grad.addColorStop(0, f.light);
    grad.addColorStop(0.55, f.color);
    grad.addColorStop(1, f.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.1);
    ctx.quadraticCurveTo(r * 1.05, -r * 0.1, 0, r * 0.95);
    ctx.quadraticCurveTo(-r * 1.05, -r * 0.1, 0, -r * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.85)';
    for (const [dx, dy] of [[-0.28, -0.2], [0.25, 0.05], [-0.05, 0.4], [0.1, -0.45]]) {
      ctx.beginPath();
      ctx.ellipse(dx * r, dy * r, r * 0.08, r * 0.14, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (f.piece === 'berry') {
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
    grad.addColorStop(0, f.light);
    grad.addColorStop(0.5, f.color);
    grad.addColorStop(1, f.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.3, r * 0.22, r * 0.14, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (f.piece === 'cherry') {
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    grad.addColorStop(0, f.light);
    grad.addColorStop(0.5, f.color);
    grad.addColorStop(1, f.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, r * 0.1, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5C8A4A';
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.65);
    ctx.quadraticCurveTo(r * 0.3, -r * 1.25, r * 0.75, -r * 1.2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.2, r * 0.18, r * 0.12, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (f.piece === 'coin') {
    const grad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
    grad.addColorStop(0, f.light);
    grad.addColorStop(0.6, f.color);
    grad.addColorStop(1, f.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.05, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(f.dark, 0.35);
    ctx.lineWidth = Math.max(0.6, r * 0.1);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.62, r * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // chunk · cube — 네모난 조각
    const grad = ctx.createLinearGradient(-r, -r, r, r);
    grad.addColorStop(0, f.light);
    grad.addColorStop(0.5, f.color);
    grad.addColorStop(1, f.dark);
    ctx.fillStyle = grad;
    roundRect(ctx, -r * 0.85, -r * 0.78, r * 1.7, r * 1.56, r * 0.38);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    roundRect(ctx, -r * 0.6, -r * 0.55, r * 0.9, r * 0.36, r * 0.16);
    ctx.fill();
  }
  ctx.restore();
}

/** 잘라 낸 조각의 단면 얼굴 — 층별 시트·크림·속재료가 켜켜이 보인다 */
function drawSliceFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: BakerWorkPayload,
  seed: number,
): void {
  const layers = p.layers;
  const icing: ClayTone = ICING_BY_ID[p.icing];
  const rnd = seeded(seed ^ 0x51ed270b);
  const rx = w * 0.13;
  ctx.save();
  roundRect(ctx, x, y, w, h, rx);
  ctx.fillStyle = SPONGE_BY_ID[layers[layers.length - 1]?.sponge ?? 'vanilla']?.base ?? '#F5DE9F';
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, rx);
  ctx.clip();

  const icingH = h * 0.135;
  const innerH = h - icingH;
  const slots = layerSlots(layers);
  let cur = y + icingH;
  // 위층 → 아래층 순서로 그린다
  for (let idx = layers.length - 1; idx >= 0; idx--) {
    const layer = layers[idx];
    const slotH = innerH / layers.length;
    const spongeH = slotH * slots[idx].spongePct;
    const creamH = slotH * slots[idx].creamPct;
    const sp = SPONGE_BY_ID[layer.sponge] ?? SPONGE_BY_ID.vanilla;
    const cr = CAKE_CREAM_BY_ID[layer.cream] ?? CAKE_CREAM_BY_ID.milk;
    // 시트 — 가로로도 살짝 둥글게(왼쪽 밝고 오른쪽 그늘)
    const sg = ctx.createLinearGradient(x, 0, x + w, 0);
    sg.addColorStop(0, mixHex(sp.base, sp.light, 0.55));
    sg.addColorStop(0.22, sp.light);
    sg.addColorStop(0.62, sp.base);
    sg.addColorStop(1, mixHex(sp.base, sp.dark, 0.78));
    ctx.fillStyle = sg;
    ctx.fillRect(x - 1, cur, w + 2, spongeH + 0.5);
    // 시트 아래쪽 접힘 그늘
    const svg = ctx.createLinearGradient(0, cur, 0, cur + spongeH);
    svg.addColorStop(0, rgba(sp.light, 0.25));
    svg.addColorStop(0.7, rgba(sp.dark, 0));
    svg.addColorStop(1, rgba(sp.dark, 0.28));
    ctx.fillStyle = svg;
    ctx.fillRect(x - 1, cur, w + 2, spongeH + 0.5);
    // 시트 부스러기 기공
    for (let k = 0; k < 30; k++) {
      ctx.fillStyle = rnd() < 0.5 ? rgba(sp.dark, 0.26) : rgba(sp.light, 0.45);
      ctx.beginPath();
      ctx.ellipse(x + rnd() * w, cur + rnd() * spongeH, w * (0.008 + rnd() * 0.011), w * (0.006 + rnd() * 0.008), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    cur += spongeH;
    // 크림 — 위에서 밝고 아래로 그늘
    const cg = ctx.createLinearGradient(x, 0, x + w, 0);
    cg.addColorStop(0, mixHex(cr.base, cr.light, 0.6));
    cg.addColorStop(0.24, cr.light);
    cg.addColorStop(0.66, cr.base);
    cg.addColorStop(1, mixHex(cr.base, cr.dark, 0.7));
    ctx.fillStyle = cg;
    ctx.fillRect(x - 1, cur, w + 2, creamH + 0.5);
    // 크림 위·아래 경계 그늘/하이라이트
    const cvg = ctx.createLinearGradient(0, cur, 0, cur + creamH);
    cvg.addColorStop(0, rgba(cr.light, 0.45));
    cvg.addColorStop(0.45, rgba(cr.light, 0));
    cvg.addColorStop(1, rgba(cr.dark, 0.3));
    ctx.fillStyle = cvg;
    ctx.fillRect(x - 1, cur, w + 2, creamH + 0.5);
    // 크림 짜기 물결 — 도톰한 클레이 방울 이어 붙이기
    const waves = 7;
    for (let k = 0; k < waves; k++) {
      const wx = x + (w * (k + 0.5)) / waves;
      const wy = cur + creamH * 0.5 + Math.sin(k * 1.55 + idx) * creamH * 0.14;
      const wr = creamH * 0.3;
      ctx.fillStyle = rgba(cr.light, 0.55);
      ctx.beginPath();
      ctx.ellipse(wx - wr * 0.2, wy - wr * 0.28, wr * 0.8, wr * 0.42, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // 속재료 조각 — 크림·시트 경계에 콕콕
    p.fillings.forEach((fid, fi) => {
      const count = 2 + (fi % 2);
      for (let k = 0; k < count; k++) {
        const fx = x + w * ((k + 0.5 + (fi * 0.37 + idx * 0.13)) / count) + (rnd() - 0.5) * w * 0.05;
        const fy = cur + creamH * 0.5 + (rnd() - 0.5) * creamH * 0.3 + (k % 2 === 0 ? -1 : 1) * spongeH * 0.22;
        const fr = w * (0.055 + rnd() * 0.02) * (1 - fi * 0.08);
        drawFillingPiece(ctx, fid, fx, fy, fr, (rnd() - 0.5) * 0.9);
      }
    });
    cur += creamH;
  }
  // 맨 위 아이싱 띠 — 작은 처마(림)처럼 살짝 도톰하게
  const ig = ctx.createLinearGradient(0, y, 0, y + icingH);
  ig.addColorStop(0, icing.light);
  ig.addColorStop(0.55, icing.base);
  ig.addColorStop(1, mixHex(icing.base, icing.dark, 0.5));
  ctx.fillStyle = ig;
  ctx.fillRect(x - 1, y - 1, w + 2, icingH + 1);
  // 아이싱 아래 드리우는 그늘
  const lipShade = ctx.createLinearGradient(0, y + icingH, 0, y + icingH + h * 0.06);
  lipShade.addColorStop(0, rgba(icing.dark, 0.5));
  lipShade.addColorStop(1, rgba(icing.dark, 0));
  ctx.fillStyle = lipShade;
  ctx.fillRect(x - 1, y + icingH, w + 2, h * 0.06);
  // 아이싱 윗면 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.3, y + icingH * 0.4, w * 0.24, icingH * 0.26, -0.08, 0, Math.PI * 2);
  ctx.fill();
  if (p.icingStyle === 'drip') {
    // 단면 왼쪽 모서리에 흘러내리는 방울 하나
    const dw = w * 0.13;
    const grad = ctx.createLinearGradient(x, 0, x + dw, 0);
    grad.addColorStop(0, icing.light);
    grad.addColorStop(0.6, icing.base);
    grad.addColorStop(1, icing.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y + icingH);
    ctx.lineTo(x, y + icingH + h * 0.16);
    ctx.quadraticCurveTo(x + dw * 0.5, y + icingH + h * 0.26, x + dw, y + icingH + h * 0.16);
    ctx.lineTo(x + dw, y + icingH);
    ctx.closePath();
    ctx.fill();
  }
  // 왼쪽 하이라이트 · 오른쪽 그늘 (클레이 입체감)
  const gloss = ctx.createLinearGradient(x, 0, x + w, 0);
  gloss.addColorStop(0, 'rgba(255,255,255,0.26)');
  gloss.addColorStop(0.1, 'rgba(255,255,255,0)');
  gloss.addColorStop(0.82, 'rgba(60,35,20,0)');
  gloss.addColorStop(1, 'rgba(60,35,20,0.26)');
  ctx.fillStyle = gloss;
  ctx.fillRect(x, y, w, h);
  // 아래쪽 접지 그늘
  const bottomAo = ctx.createLinearGradient(0, y + h * 0.86, 0, y + h);
  bottomAo.addColorStop(0, 'rgba(50,30,18,0)');
  bottomAo.addColorStop(1, 'rgba(50,30,18,0.3)');
  ctx.fillStyle = bottomAo;
  ctx.fillRect(x, y + h * 0.86, w, h * 0.14);
  // 클레이 그레인
  overlayGrain(ctx, x, y, w, h, 0.85);
  ctx.restore();

  // 바깥 테두리 — 얇은 선 대신 아주 부드러운 안쪽 그림자
  ctx.save();
  roundRect(ctx, x, y, w, h, rx);
  ctx.clip();
  ctx.strokeStyle = 'rgba(60,38,22,0.26)';
  ctx.lineWidth = Math.max(1.2, w * 0.02);
  ctx.filter = 'blur(1.5px)';
  roundRect(ctx, x, y, w, h, rx);
  ctx.stroke();
  ctx.filter = 'none';
  ctx.restore();
  ctx.restore();
}

/** 잘라 낸 조각(단면 얼굴 + 윗면 아이싱 + 토핑)을 앞쪽에 그린다 */
function drawSlice(
  ctx: CanvasRenderingContext2D,
  g: CakeGeom,
  p: BakerWorkPayload,
  seed: number,
  opts?: { scale?: number; ox?: number; oy?: number },
): { x: number; y: number; w: number; h: number } {
  const scale = opts?.scale ?? 1;
  // v2.1 — 케이크에서 빠져나온 한 조각답게 폭을 줄이고, 접시 앞-오른쪽에 바닥을 딛게 놓는다
  const w = g.rx * 0.78 * scale;
  const h = g.bodyH * 0.98 * scale;
  const x = g.cx + g.rx * 0.3 + (opts?.ox ?? 0);
  const y = g.bottomCy - h * 0.99 + g.ry * 1.14 + (opts?.oy ?? 0);
  const icing: ClayTone = ICING_BY_ID[p.icing];
  const layers = p.layers;
  const layerH = h / layers.length;
  const topDepth = g.ry * 0.72;

  // 조각이 접시에 드리우는 부드러운 그림자
  ctx.save();
  const sh = ctx.createRadialGradient(x + w * 0.56, y + h + g.ry * 0.2, w * 0.08, x + w * 0.56, y + h + g.ry * 0.2, w * 0.72);
  sh.addColorStop(0, 'rgba(58,38,24,0.4)');
  sh.addColorStop(0.6, 'rgba(58,38,24,0.2)');
  sh.addColorStop(1, 'rgba(58,38,24,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(x + w * 0.56, y + h + g.ry * 0.2, w * 0.72, g.ry * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 조각 왼쪽 옆면 — 단면 층이 그대로 보이는 얇은 3D 띠 (그늘진 면)
  ctx.save();
  const lx = x - w * 0.08;
  ctx.beginPath();
  ctx.moveTo(x + 0.5, y + w * 0.02);
  ctx.lineTo(lx, y - topDepth * 0.5 + w * 0.02);
  ctx.lineTo(lx, y + h - topDepth * 0.5 - w * 0.02);
  ctx.lineTo(x + 0.5, y + h - w * 0.02);
  ctx.closePath();
  ctx.fillStyle = mixHex(icing.dark, '#3a2718', 0.22);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // 옆면에도 아이싱·시트·크림 띠를 살짝 어둡게 그려 넣는다
  const sideH = h - w * 0.04;
  const y0 = y - topDepth * 0.5 + w * 0.03;
  ctx.fillStyle = mixHex(icing.base, icing.dark, 0.42);
  ctx.fillRect(lx - 1, y0, w * 0.14, sideH * 0.135);
  for (let i = 0; i < layers.length; i++) {
    const li = layers.length - 1 - i; // 위층부터
    const sp = SPONGE_BY_ID[layers[li].sponge] ?? SPONGE_BY_ID.vanilla;
    const cr = CAKE_CREAM_BY_ID[layers[li].cream] ?? CAKE_CREAM_BY_ID.milk;
    const top = y0 + sideH * 0.135 + (sideH * 0.865 * i) / layers.length;
    const lh = (sideH * 0.865) / layers.length;
    ctx.fillStyle = mixHex(sp.base, sp.dark, 0.5);
    ctx.fillRect(lx - 1, top, w * 0.14, lh * 0.7 + 0.5);
    ctx.fillStyle = mixHex(cr.base, cr.dark, 0.5);
    ctx.fillRect(lx - 1, top + lh * 0.7, w * 0.14, lh * 0.3 + 0.5);
  }
  ctx.fillStyle = 'rgba(40,24,12,0.16)';
  ctx.fillRect(lx - 1, y0, w * 0.14, sideH);
  ctx.restore();
  ctx.restore();

  // 윗면(아이싱) — 앞면 위로 뒤쪽이 오른쪽으로 살짝 밀린 둥근 사각형(부채꼴 조각의 윗면)
  ctx.save();
  const sk = w * 0.22;
  const topPath = () => {
    ctx.beginPath();
    const r = Math.min(w, topDepth) * 0.16;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w + sk * 0.5, y - topDepth * 0.5);
    ctx.quadraticCurveTo(x + w + sk, y - topDepth, x + w + sk - r, y - topDepth);
    ctx.lineTo(x + sk + r, y - topDepth);
    ctx.quadraticCurveTo(x + sk, y - topDepth, x + sk - r * 0.6, y - topDepth * 0.55);
    ctx.quadraticCurveTo(x + sk * 0.4, y - topDepth * 0.2, x, y - r * 0.5);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };
  topPath();
  const tg = ctx.createLinearGradient(x, y - topDepth, x + w, y);
  tg.addColorStop(0, icing.light);
  tg.addColorStop(0.55, icing.base);
  tg.addColorStop(1, mixHex(icing.base, icing.dark, 0.45));
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // 윗면 윤기
  ctx.fillStyle = 'rgba(255,255,255,0.36)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.34, y - topDepth * 0.55, w * 0.26, topDepth * 0.26, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // 단면과 만나는 앞 모서리 그늘
  const frontShade = ctx.createLinearGradient(0, y - topDepth * 0.16, 0, y + topDepth * 0.06);
  frontShade.addColorStop(0, rgba(icing.dark, 0));
  frontShade.addColorStop(1, rgba(icing.dark, 0.4));
  ctx.fillStyle = frontShade;
  ctx.fillRect(x - 2, y - topDepth * 0.16, w + sk + 6, topDepth * 0.2);
  overlayGrain(ctx, x - 2, y - topDepth, w + sk + 8, topDepth + 2, 0.8);
  ctx.restore();
  // 조각 윗면 토핑 — 조각 구역에 든 첫 토핑 하나 (조각 크기에 맞춰 놓는다)
  const onSlice = [...(p.toppings ?? [])].sort((a, b) => a.y - b.y).find(isInSliceZone);
  if (onSlice) drawToppingAt(ctx, onSlice, x + sk + w * 0.5, y - topDepth * 0.48, g.rx * 0.4 * scale);
  ctx.restore();

  // 단면 얼굴
  drawSliceFace(ctx, x, y, w, h, p, seed);
  void layers;
  void layerH;
  return { x, y, w, h };
}

// ── 통합 그리기 ───────────────────────────────────────────────
export interface DrawCakeOptions {
  /** 단면 커팅 보기(잘라 낸 조각 공개) */
  cut?: boolean;
  /** 케이크 뒤 배경 원형 카드(앨범·결과용) */
  cardBackground?: boolean;
  /** 그릇(접시) 포함 */
  plate?: boolean;
  /** 반짝 별 장식(단면 공개 순간) */
  sparkle?: boolean;
  /** 조각을 앞으로 꺼내는 정도 0~1 (커팅 애니메이션) */
  cutProgress?: number;
  /** 1단계 층 쌓기 — 아이싱 없이 시트·크림 층이 그대로 보이는 날것 케이크 */
  naked?: boolean;
  /** 1단계에서 편집 중인 층 (아래→위 0부터) — 그 층을 반짝 테두리로 강조 */
  highlightLayer?: number;
  /** 2단계 토핑 올리기 안내 — 케이크 윗면에 점선 고리 */
  placeHint?: boolean;
  /** 오븐 단계 — 스팀(하얀 김) 효과 */
  steam?: boolean;
}

/** 1단계 층 쌓기 — 아이싱 없이 시트·크림 층을 그대로 보여 준다 */
function drawNakedCake(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, seed: number, highlight = -1): void {
  const layers = p.layers;
  const layerH = g.bodyH / layers.length;
  const rnd = seeded(seed);
  // 1) 옆면 — 아래층부터 차례대로
  ctx.save();
  cylinderPath(ctx, g);
  ctx.clip();
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const layerTop = g.bottomCy - (i + 1) * layerH; // i=0 이 맨 아래층
    const spongeBottom = layerTop + layerH * 0.72;
    const sp = SPONGE_BY_ID[layer.sponge] ?? SPONGE_BY_ID.vanilla;
    const cr = CAKE_CREAM_BY_ID[layer.cream] ?? CAKE_CREAM_BY_ID.milk;
    paintBand(ctx, g, layerTop, spongeBottom + 0.5, sp, 'sponge', rnd);
    // 맨 아래층 크림은 밑면 타원 앞쪽 호까지 이어서 채운다
    paintBand(ctx, g, spongeBottom, (i === 0 ? g.bottomCy + g.ry : layerTop + layerH) + 0.5, cr, 'cream', rnd);
  }
  overlayGrain(ctx, g.cx - g.rx - 2, g.topCy - g.ry, g.rx * 2 + 4, g.bodyH + g.ry * 2, 0.85);
  ctx.restore();

  // 2) 맨 윗면 — 맨 위층 시트 색 + 빵결
  const topLayer = layers[layers.length - 1];
  const topSp = SPONGE_BY_ID[topLayer.sponge] ?? SPONGE_BY_ID.vanilla;
  const topCr = CAKE_CREAM_BY_ID[topLayer.cream] ?? CAKE_CREAM_BY_ID.milk;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI * 2);
  const tg = ctx.createRadialGradient(g.cx - g.rx * 0.28, g.topCy - g.ry * 0.42, g.rx * 0.04, g.cx, g.topCy, g.rx * 1.08);
  tg.addColorStop(0, topSp.light);
  tg.addColorStop(0.62, topSp.base);
  tg.addColorStop(1, mixHex(topSp.base, topSp.dark, 0.62));
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // 빵결 기공 — 윗면에도 송송
  for (let k = 0; k < 60; k++) {
    const th = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * 0.9;
    const px = g.cx + Math.cos(th) * g.rx * rr;
    const py = g.topCy + Math.sin(th) * g.ry * rr;
    ctx.fillStyle = rnd() < 0.55 ? rgba(topSp.dark, 0.22) : rgba(topSp.light, 0.42);
    ctx.beginPath();
    ctx.ellipse(px, py, Math.max(0.6, g.rx * (0.012 + rnd() * 0.016)), Math.max(0.5, g.rx * (0.008 + rnd() * 0.009)), rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  overlayGrain(ctx, g.cx - g.rx, g.topCy - g.ry, g.rx * 2, g.ry * 2, 0.7);
  ctx.restore();
  ctx.restore();

  // 3) 맨 위층 크림 고리 — 도톰한 짜기 링 (그림자 → 몸통 → 하이라이트)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.97, g.ry * 0.97, 0, 0, Math.PI * 2);
  ctx.clip();
  const ringRx = g.rx * 0.84;
  const ringRy = g.ry * 0.82;
  // 그림자
  ctx.strokeStyle = rgba(topCr.dark, 0.42);
  ctx.lineWidth = g.rx * 0.12;
  ctx.beginPath();
  ctx.ellipse(g.cx + g.rx * 0.015, g.topCy + g.ry * 0.07, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 몸통
  ctx.strokeStyle = topCr.base;
  ctx.lineWidth = g.rx * 0.105;
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 위쪽 하이라이트
  ctx.strokeStyle = rgba(topCr.light, 0.9);
  ctx.lineWidth = g.rx * 0.032;
  ctx.beginPath();
  ctx.ellipse(g.cx - g.rx * 0.012, g.topCy - g.ry * 0.045, ringRx, ringRy, 0, Math.PI * 0.1, Math.PI * 0.9, false);
  ctx.stroke();
  ctx.restore();

  topRimShade(ctx, g, { base: topSp.base, light: topSp.light, dark: topSp.dark });

  // 4) 편집 중인 층 강조 — 반짝 금색 점선 띠 (UI 표시)
  if (highlight >= 0 && highlight < layers.length) {
    const layerTop = g.bottomCy - (highlight + 1) * layerH;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(4, g.rx * 0.075);
    ctx.beginPath();
    ctx.moveTo(g.cx - g.rx * 0.99, layerTop);
    ctx.ellipse(g.cx, layerTop, g.rx * 0.99, g.ry * 0.99, 0, Math.PI, 0, true);
    ctx.lineTo(g.cx + g.rx * 0.99, layerTop + layerH);
    ctx.ellipse(g.cx, layerTop + layerH, g.rx * 0.99, g.ry * 0.99, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#F0B43C';
    ctx.lineWidth = Math.max(2, g.rx * 0.034);
    ctx.setLineDash([g.rx * 0.12, g.rx * 0.09]);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  void seed;
  void layerH;
}

/** 스팀 — 위로 몽글몽글 피어오르는 부드러운 김 */
function drawSteam(ctx: CanvasRenderingContext2D, g: CakeGeom, size: number): void {
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const baseX = g.cx + (i - 2) * g.rx * 0.4;
    for (let k = 0; k < 4; k++) {
      const rise = k * size * 0.05;
      const sway = Math.sin(i * 1.7 + k * 1.2) * g.rx * 0.09;
      const px = baseX + sway;
      const py = g.topCy - g.ry * 0.5 - rise - size * 0.02;
      const rad = size * (0.035 + k * 0.012);
      const sg = ctx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
      sg.addColorStop(0, `rgba(255,255,255,${0.42 - k * 0.07})`);
      sg.addColorStop(0.6, `rgba(255,255,255,${0.16 - k * 0.03})`);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCardBackground(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2;
  const cy = size / 2;
  ctx.save();
  // 부드러운 외곽 그림자
  const sh = ctx.createRadialGradient(cx, cy + size * 0.03, size * 0.3, cx, cy + size * 0.03, size * 0.52);
  sh.addColorStop(0, 'rgba(120,100,70,0.16)');
  sh.addColorStop(1, 'rgba(120,100,70,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.52, 0, Math.PI * 2);
  ctx.fill();
  // 크림 원판 — 왼쪽 위가 밝은 부드러운 입체
  const bg = ctx.createRadialGradient(cx - size * 0.14, cy * 0.78, size * 0.05, cx, cy, size * 0.5);
  bg.addColorStop(0, '#FFFEFA');
  bg.addColorStop(0.6, '#FBF4E6');
  bg.addColorStop(1, '#E9DCC6');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.485, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  // 안쪽 아래 그늘
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.485, 0, Math.PI * 2);
  ctx.clip();
  const inShade = ctx.createLinearGradient(0, cy, 0, cy + size * 0.5);
  inShade.addColorStop(0, 'rgba(120,95,60,0)');
  inShade.addColorStop(1, 'rgba(120,95,60,0.2)');
  ctx.fillStyle = inShade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

/** 캔버스(논리 크기 size × size)에 케이크를 그린다 */
export function drawCake(ctx: CanvasRenderingContext2D, raw: BakerWorkPayload, size: number, options: DrawCakeOptions = {}): void {
  const p = normalized(raw);
  const seed = payloadSeed(p);
  const cut = !!options.cut;
  const g = cakeGeom(size, p.layers.length, { noPlate: !options.plate });

  if (options.cardBackground) drawCardBackground(ctx, size);

  if (options.plate) {
    drawPlate(ctx, g, p, size);
    drawCakeContactShadow(ctx, g);
  } else {
    drawShadow(ctx, g, size);
  }

  if (options.naked) {
    drawNakedCake(ctx, g, p, seed, options.highlightLayer ?? -1);
  } else {
    drawCakeBody(ctx, g, p, seed);
    drawCakeTop(ctx, g, p, seed);
  }

  if (options.naked) {
    if (options.steam) drawSteam(ctx, g, size);
    return;
  }

  if (options.placeHint && !cut) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2.2, size * 0.009);
    ctx.setLineDash([size * 0.03, size * 0.024]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(g.cx, g.topCy, g.rx * 0.72, g.ry * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (!cut) {
    drawToppingsOnTop(ctx, g, p, false);
    return;
  }

  // 커팅 안내 — 잘라 낸 부채꼴 자리에 살짝 그늘을 들이고 밝은 점선으로 표시
  ctx.save();
  const a1 = -0.25;
  const a2 = 1.05;
  const wedgePath = () => {
    ctx.beginPath();
    ctx.moveTo(g.cx, g.topCy);
    ctx.lineTo(g.cx + Math.cos(a2) * g.rx * 0.96, g.topCy + Math.sin(a2) * g.ry * 0.96);
    ctx.ellipse(g.cx, g.topCy, g.rx * 0.96, g.ry * 0.96, 0, a2, a1, true);
    ctx.closePath();
  };
  wedgePath();
  ctx.fillStyle = rgba(ICING_BY_ID[p.icing]?.dark ?? '#8a5a4a', 0.22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(2, size * 0.009);
  ctx.setLineDash([size * 0.022, size * 0.02]);
  ctx.lineCap = 'round';
  wedgePath();
  ctx.stroke();
  ctx.restore();

  drawToppingsOnTop(ctx, g, p, true);

  // 꺼내는 정도에 따라 조각이 앞으로 슬라이드
  const prog = options.cutProgress === undefined ? 1 : Math.max(0, Math.min(1, options.cutProgress));
  const slide = size * 0.085 * prog;
  const slice = drawSlice(ctx, g, p, seed, { scale: 0.9 + 0.1 * prog, ox: slide * 1.15, oy: slide * 0.5 });
  // 조각 위 왼쪽 사선으로 비치는 부드러운 하이라이트
  ctx.save();
  roundRect(ctx, slice.x, slice.y, slice.w, slice.h, slice.w * 0.13);
  ctx.clip();
  const gl = ctx.createLinearGradient(slice.x, slice.y, slice.x + slice.w, slice.y + slice.h);
  gl.addColorStop(0, 'rgba(255,255,255,0.22)');
  gl.addColorStop(0.45, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(slice.x, slice.y, slice.w, slice.h);
  ctx.restore();

  if (options.sparkle) {
    // 반짝 별 — 부드러운 빛무리 + 둥근 네 갈래 별
    const rnd = seeded(seed ^ 0x1234);
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const sx = slice.x + slice.w * (0.1 + rnd() * 0.95);
      const sy = slice.y - size * 0.04 - rnd() * size * 0.15;
      const r = size * (0.011 + rnd() * 0.013);
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 3.4);
      glow.addColorStop(0, i % 2 === 0 ? 'rgba(255,226,130,0.75)' : 'rgba(255,255,255,0.75)');
      glow.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
      // 둥근 네 갈래 별 (곡선으로 부풀린 십자)
      ctx.fillStyle = i % 2 === 0 ? '#FFE07A' : '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 2.3);
      ctx.quadraticCurveTo(sx + r * 0.32, sy - r * 0.32, sx + r * 2.3, sy);
      ctx.quadraticCurveTo(sx + r * 0.32, sy + r * 0.32, sx, sy + r * 2.3);
      ctx.quadraticCurveTo(sx - r * 0.32, sy + r * 0.32, sx - r * 2.3, sy);
      ctx.quadraticCurveTo(sx - r * 0.32, sy - r * 0.32, sx, sy - r * 2.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

// ── 공개 렌더 함수 (앨범·결과·진열대·무대 공용) ────────────────
export function renderCakeCanvas(payload: BakerWorkPayload, size: number, opts: DrawCakeOptions = {}): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  drawCake(ctx, payload, size, { cardBackground: true, plate: true, cut: true, ...opts });
  return canvas;
}

export function renderCakeTransparentCanvas(payload: BakerWorkPayload, size: number, opts: DrawCakeOptions = {}): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  drawCake(ctx, payload, size, { cardBackground: false, plate: false, cut: true, ...opts });
  return canvas;
}

export function renderCakeDataUrl(payload: BakerWorkPayload, size: number): string {
  return renderCakeCanvas(payload, size).toDataURL('image/png');
}

/** 번호표·목록용 작은 썸네일 — 통째 케이크 */
export function renderCakeWholeDataUrl(payload: BakerWorkPayload, size: number): string {
  return renderCakeCanvas(payload, size, { cut: false }).toDataURL('image/png');
}
