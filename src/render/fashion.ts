import type { FashionDecoPlacement, FashionPatternPlacement, FashionStroke, FashionWorkPayload } from '../domain/types';
import { COLOR_BY_ID, FASHION_LIMITS } from '../data/fashion';
import { getImage, assetSize } from '../assets';
import { heartPath, starPath } from './canvas';

/**
 * 패션디자이너 작품 렌더링 — 3D 의상 본 + (의상 실루엣으로 마스킹한) 실시간 드로잉 레이어 + 3D 장식 PNG.
 * 드로잉 레이어(붓질·패턴 도장)는 아이가 직접 그린 벡터 데이터라 Canvas 2D로 재생한다.
 * 의상 본·장식은 모두 소프트 3D PNG 에셋을 그대로 쓴다.
 */

export const FASHION_CANVAS = 512;

/** 정사각 캔버스(S) 안에서 의상 본이 차지하는 영역 */
export function fashionBaseRect(base: string, S: number): { x: number; y: number; w: number; h: number } {
  const size = assetSize(`fashion/base-${base}.png`);
  const bw = size.w > 1 ? size.w : 420;
  const bh = size.h > 1 ? size.h : 420;
  const scale = Math.min((S * 0.82) / bw, (S * 0.82) / bh);
  const w = bw * scale;
  const h = bh * scale;
  return { x: (S - w) / 2, y: S * 0.52 - h / 2, w, h };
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

export function drawFashionWork(ctx: CanvasRenderingContext2D, payload: FashionWorkPayload, scaleTo = FASHION_CANVAS): void {
  ctx.save();
  ctx.scale(scaleTo / FASHION_CANVAS, scaleTo / FASHION_CANVAS);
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
