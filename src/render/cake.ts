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
 *  - 그릇(접시 4종 × 5색): 기존 3D PNG 를 파스텔로 틴트해 그대로 쓴다
 *  - 케이크 통째 보기: 아이싱(매끈·흘러내림·소용돌이)과 윗면 토핑(기존 3D 클레이 PNG)
 *  - 단면 커팅 보기: 잘라 낸 한 조각의 단면에 시트·크림·속재료 조각이 켜켜이 보인다
 */

// ── 색 도우미 ─────────────────────────────────────────────────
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

// ── 그릇 (접시) — 기존 3D PNG 틴트 ───────────────────────────
const dishCache = new Map<string, HTMLCanvasElement>();
const dishTintCache = new Map<string, HTMLCanvasElement>();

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

/** 그릇 캔버스 (투명 배경) — 무대·앨범·진열대 공용 */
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

function drawShadow(ctx: CanvasRenderingContext2D, g: CakeGeom, size: number): void {
  const grad = ctx.createRadialGradient(g.cx, g.bottomCy + g.ry * 0.32, g.rx * 0.1, g.cx, g.bottomCy + g.ry * 0.32, g.rx * 1.25);
  grad.addColorStop(0, 'rgba(70,50,36,0.32)');
  grad.addColorStop(0.7, 'rgba(70,50,36,0.12)');
  grad.addColorStop(1, 'rgba(70,50,36,0)');
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(g.cx, g.bottomCy + g.ry * 0.32, g.rx * 1.22, g.ry * 1.0 + size * 0.015, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 옆면(원기둥) 경로 */
function bodyPath(ctx: CanvasRenderingContext2D, g: CakeGeom, topY: number): void {
  ctx.beginPath();
  ctx.moveTo(g.cx - g.rx, topY);
  ctx.lineTo(g.cx - g.rx, g.bottomCy);
  ctx.ellipse(g.cx, g.bottomCy, g.rx, g.ry, 0, Math.PI, 0, true);
  ctx.lineTo(g.cx + g.rx, topY);
  ctx.closePath();
}

/** 색 원기둥(시트·크림 밴드) — 옆면을 가로 띠로 채운다 */
function paintBand(
  ctx: CanvasRenderingContext2D,
  g: CakeGeom,
  topY: number,
  bottomY: number,
  color: { base: string; light: string; dark: string },
  yMax: number,
): void {
  if (bottomY <= topY + 0.2) return;
  ctx.save();
  // 이 띠만 보이게 위아래를 자른다 (옆면 곡선을 따라)
  ctx.beginPath();
  ctx.rect(g.cx - g.rx - 4, topY, g.rx * 2 + 8, bottomY - topY);
  ctx.clip();
  bodyPath(ctx, g, g.topCy);
  void yMax;
  const grad = ctx.createLinearGradient(g.cx - g.rx, 0, g.cx + g.rx, 0);
  grad.addColorStop(0, color.dark);
  grad.addColorStop(0.22, mixHex(color.dark, color.base, 0.55));
  grad.addColorStop(0.4, color.light);
  grad.addColorStop(0.62, color.base);
  grad.addColorStop(1, color.dark);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

// ── 아이싱 옆면 ───────────────────────────────────────────────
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
  const icing = ICING_BY_ID[p.icing];
  const layers = p.layers;
  const layerH = g.bodyH / layers.length;
  const topY = g.topCy;
  const rnd = seeded(seed);

  // 기본 껍질(아이싱 색)로 통째 칠하고
  ctx.save();
  bodyPath(ctx, g, topY);
  const shell = ctx.createLinearGradient(g.cx - g.rx, 0, g.cx + g.rx, 0);
  shell.addColorStop(0, icing.dark);
  shell.addColorStop(0.22, mixHex(icing.dark, icing.base, 0.6));
  shell.addColorStop(0.42, icing.light);
  shell.addColorStop(0.66, icing.base);
  shell.addColorStop(1, icing.dark);
  ctx.fillStyle = shell;
  ctx.fill();
  ctx.restore();

  if (p.icingStyle === 'drip') {
    // 아래쪽은 '누드 케이크'처럼 시트·크림 층이 보인다
    const icingDepth = g.bodyH * 0.4;
    const nakedTop = topY + icingDepth;
    for (let i = 0; i < layers.length; i++) {
      // i=0 이 맨 아래층 — 위에서부터 그리지 않게 y 를 아래에서 위로 잡는다
      const layerTop = g.bottomCy - (i + 1) * layerH;
      const layerBottom = g.bottomCy - i * layerH;
      const visibleTop = Math.max(nakedTop, layerTop);
      if (layerBottom > visibleTop) {
        const sp = SPONGE_BY_ID[layers[i].sponge] ?? SPONGE_BY_ID.vanilla;
        paintBand(ctx, g, visibleTop, layerBottom, sp, g.bottomCy);
        // 시트 부스러기 점
        ctx.save();
        ctx.beginPath();
        ctx.rect(g.cx - g.rx - 2, visibleTop, g.rx * 2 + 4, layerBottom - visibleTop);
        ctx.clip();
        for (let k = 0; k < 26; k++) {
          const px = g.cx - g.rx + rnd() * g.rx * 2;
          const py = visibleTop + rnd() * (layerBottom - visibleTop);
          ctx.fillStyle = rnd() < 0.5 ? rgba(sp.dark, 0.28) : rgba(sp.light, 0.4);
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.6, g.rx * 0.012), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      // 크림 띠 (층 맨 위 30%)
      const creamTop = layerTop;
      const creamBottom = layerTop + layerH * 0.3;
      const vTop = Math.max(nakedTop, creamTop);
      if (creamBottom > vTop) {
        const cr = CAKE_CREAM_BY_ID[layers[i].cream] ?? CAKE_CREAM_BY_ID.milk;
        paintBand(ctx, g, vTop, creamBottom, cr, g.bottomCy);
        // 크림 띠 아래 물결 하이라이트
        ctx.save();
        ctx.beginPath();
        ctx.rect(g.cx - g.rx - 2, creamBottom - 2, g.rx * 2 + 4, 2.5);
        ctx.clip();
        ctx.strokeStyle = rgba(cr.dark, 0.5);
        ctx.lineWidth = Math.max(1, g.rx * 0.012);
        ctx.beginPath();
        ctx.ellipse(g.cx, creamBottom + g.ry * 0.15, g.rx, g.ry, 0, Math.PI, 0, true);
        ctx.stroke();
        ctx.restore();
      }
    }
    // 아이싱 윗부분 + 흘러내림 방울
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.cx - g.rx - 4, topY, g.rx * 2 + 8, icingDepth);
    ctx.clip();
    bodyPath(ctx, g, topY);
    ctx.fillStyle = shell;
    ctx.fill();
    ctx.restore();
    // 흘러내리는 아이싱 방울 — 앞쪽 둘레를 따라 길이가 제각각
    const drips = 11;
    for (let i = 0; i <= drips; i++) {
      const theta = Math.PI * (0.06 + (0.88 * i) / drips);
      const px = g.cx + Math.cos(theta) * g.rx;
      const py = topY + Math.sin(theta) * g.ry;
      const len = icingDepth * (0.35 + rnd() * 0.85) * (0.7 + 0.3 * Math.sin(theta));
      const w = g.rx * (0.13 + rnd() * 0.05);
      const grad = ctx.createLinearGradient(px - w, 0, px + w, 0);
      grad.addColorStop(0, icing.dark);
      grad.addColorStop(0.45, icing.light);
      grad.addColorStop(1, icing.base);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px - w, py);
      ctx.lineTo(px - w, py + len * 0.72);
      ctx.quadraticCurveTo(px - w, py + len, px, py + len + w * 0.5);
      ctx.quadraticCurveTo(px + w, py + len, px + w, py + len * 0.72);
      ctx.lineTo(px + w, py);
      ctx.closePath();
      ctx.fill();
      // 방울 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(px - w * 0.3, py + len * 0.6, w * 0.22, len * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (p.icingStyle === 'swirl') {
    // 소용돌이 짜기 — 옆면에 세로 물결 줄무늬
    const cols = 15;
    for (let i = 0; i < cols; i++) {
      const t = (i + 0.5) / cols;
      const theta = Math.PI * (1 - t); // 왼쪽 → 오른쪽
      const px = g.cx + Math.cos(theta) * g.rx;
      const curve = Math.sin(theta) * g.ry;
      ctx.save();
      ctx.strokeStyle = i % 2 === 0 ? rgba(icing.light, 0.75) : rgba(icing.dark, 0.42);
      ctx.lineWidth = g.rx * 0.055;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const steps = 8;
      for (let k = 0; k <= steps; k++) {
        const ty = topY + curve + (g.bodyH * k) / steps;
        const wave = Math.sin((k / steps) * Math.PI * 2.2 + i * 0.7) * g.rx * 0.035;
        if (k === 0) ctx.moveTo(px + wave, ty);
        else ctx.lineTo(px + wave, ty);
      }
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // 매끈 — 부드러운 세로 하이라이트와 아래쪽 결
    ctx.save();
    bodyPath(ctx, g, topY);
    ctx.clip();
    const hl = ctx.createLinearGradient(g.cx - g.rx * 0.45, topY, g.cx - g.rx * 0.1, g.bottomCy);
    hl.addColorStop(0, 'rgba(255,255,255,0.4)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.ellipse(g.cx - g.rx * 0.34, topY + g.bodyH * 0.5, g.rx * 0.13, g.bodyH * 0.62, 0.08, 0, Math.PI * 2);
    ctx.fill();
    // 아래쪽 살짝 그늘
    const sh = ctx.createLinearGradient(0, g.bottomCy - g.bodyH * 0.35, 0, g.bottomCy + g.ry);
    sh.addColorStop(0, 'rgba(60,40,25,0)');
    sh.addColorStop(1, 'rgba(60,40,25,0.22)');
    ctx.fillStyle = sh;
    ctx.fillRect(g.cx - g.rx, g.bottomCy - g.bodyH * 0.35, g.rx * 2, g.bodyH * 0.35 + g.ry);
    ctx.restore();
  }

  // 아랫단 둥근 테두리(클레이 질감)
  ctx.save();
  ctx.strokeStyle = 'rgba(70,50,35,0.18)';
  ctx.lineWidth = Math.max(1, g.rx * 0.02);
  ctx.beginPath();
  ctx.ellipse(g.cx, g.bottomCy, g.rx, g.ry, 0, Math.PI * 0.04, Math.PI * 0.96);
  ctx.stroke();
  ctx.restore();
}

/** 케이크 윗면 아이싱 */
function drawCakeTop(ctx: CanvasRenderingContext2D, g: CakeGeom, p: BakerWorkPayload, seed: number): void {
  const icing = ICING_BY_ID[p.icing];
  const rnd = seeded(seed ^ 0x9e3779b9);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(g.cx - g.rx * 0.25, g.topCy - g.ry * 0.4, g.rx * 0.05, g.cx, g.topCy, g.rx * 1.05);
  grad.addColorStop(0, icing.light);
  grad.addColorStop(0.62, icing.base);
  grad.addColorStop(1, mixHex(icing.base, icing.dark, 0.6));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(1, g.rx * 0.03);
  ctx.strokeStyle = rgba(icing.dark, 0.5);
  ctx.stroke();

  if (p.icingStyle === 'swirl') {
    // 소용돌이 짜기 — 윗면에 동심 소라 껍질 무늬
    ctx.lineCap = 'round';
    for (let ring = 4; ring >= 1; ring--) {
      const k = ring / 4.4;
      ctx.strokeStyle = ring % 2 === 0 ? rgba(icing.light, 0.9) : rgba(icing.dark, 0.38);
      ctx.lineWidth = g.rx * 0.085;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.topCy, g.rx * k, g.ry * k, 0, 0.3, Math.PI * 1.75);
      ctx.stroke();
    }
    ctx.fillStyle = icing.light;
    ctx.beginPath();
    ctx.ellipse(g.cx, g.topCy, g.rx * 0.1, g.ry * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.icingStyle === 'smooth') {
    // 가장자리 진주 짜기 — 작은 클레이 방울들
    const dots = 18;
    for (let i = 0; i < dots; i++) {
      const th = (i / dots) * Math.PI * 2;
      const dx = g.cx + Math.cos(th) * g.rx * 0.9;
      const dy = g.topCy + Math.sin(th) * g.ry * 0.9;
      const r = g.rx * 0.062;
      const dg = ctx.createRadialGradient(dx - r * 0.3, dy - r * 0.3, r * 0.1, dx, dy, r);
      dg.addColorStop(0, '#ffffff');
      dg.addColorStop(0.55, icing.light);
      dg.addColorStop(1, icing.base);
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(icing.dark, 0.35);
      ctx.lineWidth = Math.max(0.6, g.rx * 0.012);
      ctx.stroke();
    }
  }
  // 매끈/드립 공통 윤기 하이라이트
  if (p.icingStyle !== 'swirl') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(g.cx - g.rx * 0.34, g.topCy - g.ry * 0.34, g.rx * 0.28, g.ry * 0.26, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  // 클레이 결 점 (아주 옅게)
  for (let i = 0; i < 40; i++) {
    const th = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * 0.86;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(90,60,40,0.07)';
    ctx.beginPath();
    ctx.arc(g.cx + Math.cos(th) * g.rx * rr, g.topCy + Math.sin(th) * g.ry * rr, Math.max(0.5, g.rx * 0.014), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
  ctx.save();
  // 살짝 떠 있는 토핑의 접지 그림자
  ctx.fillStyle = 'rgba(70,45,30,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + h * 0.28, w * 0.34, w * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(x, y);
  ctx.rotate(t.rot || 0);
  ctx.drawImage(img, -w / 2, -h * 0.78, w, h);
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
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(70,45,30,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.55, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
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
    ctx.strokeStyle = rgba(f.dark, 0.6);
    ctx.lineWidth = Math.max(0.6, r * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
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
    ctx.strokeStyle = rgba(f.dark, 0.55);
    ctx.lineWidth = Math.max(0.6, r * 0.12);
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
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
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
  const icing = ICING_BY_ID[p.icing];
  const rnd = seeded(seed ^ 0x51ed270b);
  const rx = w * 0.09;
  ctx.save();
  // 얼굴 바탕(둥근 사각형) — 클레이 블록 느낌
  roundRect(ctx, x, y, w, h, rx);
  ctx.fillStyle = SPONGE_BY_ID[layers[layers.length - 1]?.sponge ?? 'vanilla']?.base ?? '#F5DE9F';
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, rx);
  ctx.clip();

  const icingH = h * 0.13;
  const innerH = h - icingH;
  const slots = layerSlots(layers);
  const contentH = innerH * layers.length; // 각 층 높이 합(=innerH)
  let cur = y + icingH;
  // 위층 → 아래층 순서로 그린다
  for (let idx = layers.length - 1; idx >= 0; idx--) {
    const layer = layers[idx];
    const slotH = innerH / layers.length;
    const spongeH = slotH * slots[idx].spongePct;
    const creamH = slotH * slots[idx].creamPct;
    const sp = SPONGE_BY_ID[layer.sponge] ?? SPONGE_BY_ID.vanilla;
    const cr = CAKE_CREAM_BY_ID[layer.cream] ?? CAKE_CREAM_BY_ID.milk;
    // 시트
    const sg = ctx.createLinearGradient(0, cur, 0, cur + spongeH);
    sg.addColorStop(0, sp.light);
    sg.addColorStop(0.45, sp.base);
    sg.addColorStop(1, mixHex(sp.base, sp.dark, 0.7));
    ctx.fillStyle = sg;
    ctx.fillRect(x - 1, cur, w + 2, spongeH + 0.5);
    // 시트 부스러기 기공
    for (let k = 0; k < 34; k++) {
      ctx.fillStyle = rnd() < 0.5 ? rgba(sp.dark, 0.3) : rgba(sp.light, 0.55);
      ctx.beginPath();
      ctx.ellipse(x + rnd() * w, cur + rnd() * spongeH, w * (0.008 + rnd() * 0.012), w * (0.006 + rnd() * 0.009), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    cur += spongeH;
    // 크림
    const cg = ctx.createLinearGradient(0, cur, 0, cur + creamH);
    cg.addColorStop(0, cr.light);
    cg.addColorStop(0.5, cr.base);
    cg.addColorStop(1, cr.dark);
    ctx.fillStyle = cg;
    ctx.fillRect(x - 1, cur, w + 2, creamH + 0.5);
    // 크림 물결 짜기 무늬
    ctx.strokeStyle = rgba(cr.light, 0.9);
    ctx.lineWidth = Math.max(1, creamH * 0.22);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const waves = 6;
    for (let k = 0; k <= waves; k++) {
      const wx = x + (w * k) / waves;
      const wy = cur + creamH * 0.5 + Math.sin(k * 1.7 + idx) * creamH * 0.16;
      if (k === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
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
  void contentH;
  // 맨 위 아이싱 띠
  const ig = ctx.createLinearGradient(0, y, 0, y + icingH);
  ig.addColorStop(0, icing.light);
  ig.addColorStop(0.6, icing.base);
  ig.addColorStop(1, mixHex(icing.base, icing.dark, 0.5));
  ctx.fillStyle = ig;
  ctx.fillRect(x - 1, y - 1, w + 2, icingH + 1);
  if (p.icingStyle === 'drip') {
    // 단면 왼쪽 모서리에 흘러내리는 방울 하나
    const dw = w * 0.12;
    ctx.fillStyle = icing.base;
    ctx.beginPath();
    ctx.moveTo(x, y + icingH);
    ctx.lineTo(x, y + icingH + h * 0.16);
    ctx.quadraticCurveTo(x + dw * 0.5, y + icingH + h * 0.24, x + dw, y + icingH + h * 0.16);
    ctx.lineTo(x + dw, y + icingH);
    ctx.closePath();
    ctx.fill();
  }
  // 왼쪽 하이라이트 · 오른쪽 그늘 (클레이 입체감)
  const gloss = ctx.createLinearGradient(x, 0, x + w, 0);
  gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
  gloss.addColorStop(0.08, 'rgba(255,255,255,0)');
  gloss.addColorStop(0.86, 'rgba(60,35,20,0)');
  gloss.addColorStop(1, 'rgba(60,35,20,0.28)');
  ctx.fillStyle = gloss;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // 테두리
  ctx.strokeStyle = 'rgba(70,45,30,0.3)';
  ctx.lineWidth = Math.max(1, w * 0.016);
  roundRect(ctx, x, y, w, h, rx);
  ctx.stroke();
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
  const w = g.rx * 1.02 * scale;
  const h = g.bodyH * 0.98 * scale;
  const x = g.cx + g.rx * 0.3 + (opts?.ox ?? 0);
  const y = g.bottomCy - h + g.ry * 0.62 + (opts?.oy ?? 0);
  const icing = ICING_BY_ID[p.icing];
  const layers = p.layers;

  // 조각 아래 그림자
  ctx.save();
  ctx.fillStyle = 'rgba(70,45,30,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, y + h + g.ry * 0.16, w * 0.55, g.ry * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 윗면(아이싱 얇은 삼각 프리즘) — 단면 위쪽에 살짝 보이는 윗면
  ctx.save();
  const topDepth = g.ry * 0.62;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w + w * 0.1, y - topDepth);
  ctx.lineTo(x + w * 0.1, y - topDepth);
  ctx.closePath();
  const tg = ctx.createLinearGradient(x, y - topDepth, x + w, y);
  tg.addColorStop(0, icing.light);
  tg.addColorStop(1, icing.base);
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = rgba(icing.dark, 0.45);
  ctx.lineWidth = Math.max(1, w * 0.014);
  ctx.stroke();
  // 조각 윗면 토핑 — 조각 구역에 든 첫 토핑 하나
  const onSlice = [...(p.toppings ?? [])].sort((a, b) => a.y - b.y).find(isInSliceZone);
  if (onSlice) drawToppingAt(ctx, onSlice, x + w * 0.56, y - topDepth * 0.45, g.rx * 0.52 * scale);
  ctx.restore();

  // 단면 얼굴
  drawSliceFace(ctx, x, y, w, h, p, seed);
  void layers;
  // 조각의 왼쪽 옆면(아이싱·시트 두께) — 아주 얇은 3D 띠
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - w * 0.08, y - topDepth * 0.5);
  ctx.lineTo(x - w * 0.08, y + h - topDepth * 0.5);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const sideCol = mixHex(ICING_BY_ID[p.icing].base, ICING_BY_ID[p.icing].dark, 0.35);
  ctx.fillStyle = sideCol;
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,45,30,0.25)';
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.stroke();
  ctx.restore();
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
  // 아래층부터 차례대로
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const layerTop = g.bottomCy - (i + 1) * layerH; // i=0 이 맨 아래층 — 위에서부터 그리지 않게 아래에서 위로
    const spongeBottom = layerTop + layerH * 0.72;
    const sp = SPONGE_BY_ID[layer.sponge] ?? SPONGE_BY_ID.vanilla;
    const cr = CAKE_CREAM_BY_ID[layer.cream] ?? CAKE_CREAM_BY_ID.milk;
    paintBand(ctx, g, layerTop, spongeBottom + 1, sp, g.bottomCy);
    // 시트 부스러기
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.cx - g.rx - 2, layerTop, g.rx * 2 + 4, spongeBottom - layerTop);
    ctx.clip();
    for (let k = 0; k < 30; k++) {
      const px = g.cx - g.rx + rnd() * g.rx * 2;
      const py = layerTop + rnd() * (spongeBottom - layerTop);
      ctx.fillStyle = rnd() < 0.5 ? rgba(sp.dark, 0.26) : rgba(sp.light, 0.45);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.6, g.rx * 0.012), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 크림 띠 (층 위 28%)
    paintBand(ctx, g, spongeBottom, layerTop + layerH + 1, cr, g.bottomCy);
    // 크림 윗선 하이라이트
    ctx.save();
    ctx.strokeStyle = rgba(cr.light, 0.9);
    ctx.lineWidth = Math.max(1, g.rx * 0.018);
    ctx.beginPath();
    ctx.ellipse(g.cx, layerTop + layerH, g.rx, g.ry, 0, Math.PI, 0, true);
    ctx.stroke();
    ctx.restore();
  }
  // 맨 윗면 — 맨 위층 시트 색 + 크림 고리
  const topLayer = layers[layers.length - 1];
  const topSp = SPONGE_BY_ID[topLayer.sponge] ?? SPONGE_BY_ID.vanilla;
  const topCr = CAKE_CREAM_BY_ID[topLayer.cream] ?? CAKE_CREAM_BY_ID.milk;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx, g.ry, 0, 0, Math.PI * 2);
  const tg = ctx.createRadialGradient(g.cx - g.rx * 0.25, g.topCy - g.ry * 0.4, g.rx * 0.05, g.cx, g.topCy, g.rx * 1.05);
  tg.addColorStop(0, topSp.light);
  tg.addColorStop(0.65, topSp.base);
  tg.addColorStop(1, mixHex(topSp.base, topSp.dark, 0.6));
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = rgba(topCr.base, 0.95);
  ctx.lineWidth = Math.max(1.5, g.rx * 0.055);
  ctx.beginPath();
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.9, g.ry * 0.9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.ellipse(g.cx - g.rx * 0.3, g.topCy - g.ry * 0.3, g.rx * 0.25, g.ry * 0.24, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 편집 중인 층 강조 — 반짝 금색 테두리 띠
  if (highlight >= 0 && highlight < layers.length) {
    const layerTop = g.bottomCy - (highlight + 1) * layerH;
    ctx.save();
    ctx.strokeStyle = '#F0B43C';
    ctx.lineWidth = Math.max(2, g.rx * 0.032);
    ctx.setLineDash([g.rx * 0.12, g.rx * 0.09]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.cx - g.rx, layerTop);
    ctx.ellipse(g.cx, layerTop, g.rx, g.ry, 0, Math.PI, 0, true);
    ctx.lineTo(g.cx + g.rx, layerTop + layerH);
    ctx.ellipse(g.cx, layerTop + layerH, g.rx, g.ry, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  void seed;
}

/** 캔버스(논리 크기 size × size)에 케이크를 그린다 */
export function drawCake(ctx: CanvasRenderingContext2D, raw: BakerWorkPayload, size: number, options: DrawCakeOptions = {}): void {
  const p = normalized(raw);
  const seed = payloadSeed(p);
  const cut = !!options.cut;
  const g = cakeGeom(size, p.layers.length, { noPlate: !options.plate });

  if (options.cardBackground) {
    const cx = size / 2;
    const cy = size / 2;
    const bg = ctx.createRadialGradient(cx, cy * 0.82, size * 0.05, cx, cy, size * 0.5);
    bg.addColorStop(0, '#FFFDF8');
    bg.addColorStop(1, '#F1E8DA');
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.485, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, size * 0.012);
    ctx.strokeStyle = '#DEE4D6';
    ctx.stroke();
  }

  if (options.plate) {
    const dish: BakerDish = normalizeDish(p.dish);
    const dishCanvas = getDishCanvas(dish.shape, dish.color, 512);
    const dw = size * (cut ? 0.92 : 0.88);
    ctx.drawImage(dishCanvas, size / 2 - dw / 2, size * 0.53 - dw / 2, dw, dw);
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
    if (options.steam) {
      // 스팀 — 위로 몽글몽글 피어오르는 하얀 김
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const px = g.cx + (i - 2.5) * g.rx * 0.42;
        const py = g.topCy - g.ry * 0.6 - (i % 3) * size * 0.045;
        const rad = size * (0.045 + (i % 3) * 0.012);
        const sg = ctx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
        sg.addColorStop(0, 'rgba(255,255,255,0.75)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    return;
  }

  if (options.placeHint && !cut) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(2, size * 0.008);
    ctx.setLineDash([size * 0.028, size * 0.022]);
    ctx.beginPath();
    ctx.ellipse(g.cx, g.topCy, g.rx * 0.74, g.ry * 0.74, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (!cut) {
    drawToppingsOnTop(ctx, g, p, false);
    return;
  }

  // 커팅 안내 — 잘라 낼 자리에 밝은 점선 표시
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.2, size * 0.008);
  ctx.setLineDash([size * 0.02, size * 0.018]);
  ctx.beginPath();
  ctx.moveTo(g.cx, g.topCy);
  const a1 = -0.25;
  const a2 = 1.05;
  ctx.lineTo(g.cx + Math.cos(a2) * g.rx * 0.98, g.topCy + Math.sin(a2) * g.ry * 0.98);
  ctx.ellipse(g.cx, g.topCy, g.rx * 0.98, g.ry * 0.98, 0, a2, a1, true);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  drawToppingsOnTop(ctx, g, p, true);

  // 꺼내는 정도에 따라 조각이 앞으로 슬라이드
  const prog = options.cutProgress === undefined ? 1 : Math.max(0, Math.min(1, options.cutProgress));
  const slide = size * 0.085 * prog;
  const slice = drawSlice(ctx, g, p, seed, { scale: 0.9 + 0.1 * prog, ox: slide * 1.15, oy: slide * 0.5 });
  // 조각 위 왼쪽 사선으로 비치는 부드러운 하이라이트
  ctx.save();
  roundRect(ctx, slice.x, slice.y, slice.w, slice.h, slice.w * 0.09);
  ctx.clip();
  const gl = ctx.createLinearGradient(slice.x, slice.y, slice.x + slice.w, slice.y + slice.h);
  gl.addColorStop(0, 'rgba(255,255,255,0.18)');
  gl.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(slice.x, slice.y, slice.w, slice.h);
  ctx.restore();

  if (options.sparkle) {
    const rnd = seeded(seed ^ 0x1234);
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const sx = slice.x + slice.w * (0.15 + rnd() * 0.9);
      const sy = slice.y - size * 0.05 - rnd() * size * 0.16;
      const r = size * (0.012 + rnd() * 0.016);
      ctx.fillStyle = i % 2 === 0 ? '#FFE07A' : '#FFFFFF';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const rr = k % 2 === 0 ? r * 2.1 : r * 0.7;
        const px = sx + Math.cos(ang) * rr;
        const py = sy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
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
