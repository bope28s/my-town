import type { FloristWorkPayload } from '../domain/types';
import { getImage, assetSize } from '../assets';

/**
 * 플로리스트 작품 렌더링 — 소프트 3D 에셋(꽃·잎·화분·포장지·리본·카드)을 겹쳐 그린다.
 * Canvas 2D는 에셋 합성에만 사용한다 (코드 도형으로 꽃·화분을 그리지 않는다).
 */
const S = 512;

function drawAsset(
  ctx: CanvasRenderingContext2D,
  path: string,
  cx: number,
  cy: number,
  opts: { h?: number; w?: number; rot?: number; alpha?: number } = {},
): void {
  const size = assetSize(path);
  if (size.w <= 1) return;
  const img = getImage(path);
  const aspect = size.w / size.h;
  let h = opts.h ?? 0;
  let w = opts.w ?? 0;
  if (h && !w) w = h * aspect;
  else if (w && !h) h = w / aspect;
  else if (!h && !w) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((opts.rot ?? 0) * Math.PI) / 180);
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.drawImage(img as CanvasImageSource, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function drawFloristWork(ctx: CanvasRenderingContext2D, payload: FloristWorkPayload, scaleTo = S): void {
  ctx.save();
  ctx.scale(scaleTo / S, scaleTo / S);

  const flowerPath = `florist/flower-${payload.flower}.png`;
  const leafPath = `florist/leaf-${payload.leaf}.png`;
  const wrapId = payload.wrap && payload.wrap !== 'none' ? payload.wrap : 'cream';
  const ribbonId = payload.ribbon && payload.ribbon !== 'none' ? payload.ribbon : '';
  const cardId = payload.card && payload.card !== 'none' ? payload.card : '';

  if (payload.style === 'pot') {
    const potId = payload.pot === 'sage' ? 'sage' : 'terracotta';
    // 화분 뒤로 잎과 꽃이 풍성하게 올라온다
    drawAsset(ctx, leafPath, 158, 250, { h: 190, rot: -28 });
    drawAsset(ctx, leafPath, 354, 250, { h: 190, rot: 28 });
    drawAsset(ctx, flowerPath, 175, 220, { h: 190, rot: -18 });
    drawAsset(ctx, flowerPath, 337, 220, { h: 190, rot: 18 });
    drawAsset(ctx, `florist/pot-${potId}.png`, 256, 352, { h: 168 });
    drawAsset(ctx, flowerPath, 256, 200, { h: 235 });
    if (ribbonId) drawAsset(ctx, `florist/ribbon-${ribbonId}.png`, 256, 336, { w: 150 });
    // 카드 고리가 리본 매듭 아래에 자연스럽게 걸리도록 위치를 맞춘다
    if (cardId) drawAsset(ctx, `florist/card-${cardId}.png`, 312, 400, { h: 88, rot: 10 });
  } else {
    // 꽃다발: 포장지 콘 위로 잎→꽃→리본→카드
    drawAsset(ctx, `florist/wrap-${wrapId}.png`, 256, 318, { h: 330 });
    drawAsset(ctx, leafPath, 160, 215, { h: 185, rot: -32 });
    drawAsset(ctx, leafPath, 352, 215, { h: 185, rot: 32 });
    drawAsset(ctx, flowerPath, 172, 228, { h: 188, rot: -14 });
    drawAsset(ctx, flowerPath, 340, 228, { h: 188, rot: 14 });
    drawAsset(ctx, flowerPath, 256, 190, { h: 232 });
    if (ribbonId) drawAsset(ctx, `florist/ribbon-${ribbonId}.png`, 256, 330, { w: 158 });
    // 카드의 고리(맨 위 고리)가 리본 아래쪽에 맞닿게 달아 준다
    if (cardId) drawAsset(ctx, `florist/card-${cardId}.png`, 306, 424, { h: 90, rot: 10 });
  }
  ctx.restore();
}

/** 앨범·결과·진열장용 꽃 작품 캔버스 (부드러운 원형 카드 배경) */
export function renderFloristCanvas(payload: FloristWorkPayload, size: number): HTMLCanvasElement {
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
  bg.addColorStop(1, '#F1E8D8');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#DCE4D5';
  ctx.stroke();

  drawFloristWork(ctx, payload, size * 0.9);
  return canvas;
}

export function renderFloristTransparentCanvas(payload: FloristWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  drawFloristWork(ctx, payload, size);
  return canvas;
}

export function renderFloristDataUrl(payload: FloristWorkPayload, size: number): string {
  return renderFloristCanvas(payload, size).toDataURL('image/png');
}
