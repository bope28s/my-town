import type { VetWorkPayload } from '../domain/types';
import { getImage, assetSize } from '../assets';

/**
 * 수의사 작품(기념 케어 카드) 렌더링 — 3D 케어 카드 + 회복한 동물 친구 + 돌봄 도구 3종.
 */
function drawAsset(ctx: CanvasRenderingContext2D, path: string, cx: number, cy: number, h: number, rot = 0): void {
  const size = assetSize(path);
  if (size.w <= 1) return;
  const w = h * (size.w / size.h);
  const img = getImage(path) as CanvasImageSource;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function drawVetWork(ctx: CanvasRenderingContext2D, payload: VetWorkPayload, scaleTo = 512): void {
  ctx.save();
  ctx.scale(scaleTo / 512, scaleTo / 512);
  // 케어 카드 (세로 카드 비율)
  drawAsset(ctx, `vet/card-${payload.card}.png`, 256, 258, 410);
  // 회복한 동물 친구
  drawAsset(ctx, `vet/animal-${payload.animal}.png`, 256, 224, 196);
  // 맞춰 준 돌봄 도구 3가지를 카드 아래쪽에 나란히
  const tools = payload.pairs.slice(0, 3).map((p) => p.tool);
  const xs = [166, 256, 346];
  tools.forEach((t, i) => {
    if (!t) return;
    drawAsset(ctx, `vet/tool-${t}.png`, xs[i] ?? 256, 386, 78);
  });
  ctx.restore();
}

export function renderVetCanvas(payload: VetWorkPayload, size: number): HTMLCanvasElement {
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
  bg.addColorStop(1, '#EAF1F4');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#D5E2E8';
  ctx.stroke();

  drawVetWork(ctx, payload, size * 0.94);
  return canvas;
}

export function renderVetTransparentCanvas(payload: VetWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  drawVetWork(ctx, payload, size);
  return canvas;
}

export function renderVetDataUrl(payload: VetWorkPayload, size: number): string {
  return renderVetCanvas(payload, size).toDataURL('image/png');
}
