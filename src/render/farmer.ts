import type { FarmerBasketId, FarmerCropId, FarmerPlant, FarmerTagId, FarmerWorkPayload } from '../domain/types';
import { BASKET_BY_ID, CROP_BY_ID, FARMER_CROPS, RIBBON_BY_ID, TAG_BY_ID } from '../data/farmer';
import { assetSize, getImage, hasImage } from '../assets';
import { heartPath, mulberry32, rrPath, starPath } from './canvas';

/**
 * v3 7단계 — 농부(햇살 농장) 작품 렌더링.
 *  - 크림 원형 배경 위에 3D 점토 바구니 PNG(고리 바구니 · 나무 상자 · 천 바구니)를 놓고,
 *    수확한 작물 PNG(딸기 · 당근 · 방울토마토 · 옥수수 · 허브 · 해바라기)를 바구니 아가리에 담는다.
 *  - 그 위에 리본 보우(4색)와 라벨 태그(하트 · 별 · 잎 · 해)를 벡터로 얹어 완성한다.
 *  - 앨범·결과·진열장·광장 전시·추억첩 미니 카드가 모두 이 렌더러 하나를 쓴다.
 */

/**
 * v3 8+9단계 시안 피드백 — 농부 텃밭 성장 0~2단계(씨앗 · 새싹 · 꽃) 3D 점토 PNG 에셋 경로.
 *  - 0단계 씨앗 · 1단계 새싹은 모든 작물이 같은 에셋(stage-seed · stage-sprout),
 *    2단계 꽃은 작물 색 변주(stage-flower-{crop})를 쓴다. 3단계(열매)는 기존 crop-{crop}.png 유지.
 */
export const FARMER_STAGE_ASSET = {
  seed: 'farmer/stage-seed.png',
  sprout: 'farmer/stage-sprout.png',
} as const;

export function farmerStageAsset(crop: FarmerCropId | null | undefined, growth: number): string | null {
  if (growth <= 0) return FARMER_STAGE_ASSET.seed;
  if (growth === 1) return FARMER_STAGE_ASSET.sprout;
  if (growth === 2) {
    const id = crop && CROP_BY_ID[crop] ? crop : 'strawberry';
    return `farmer/stage-flower-${id}.png`;
  }
  return null;
}

/** 성장 0~2단계 3D 점토 PNG 를 상자 안에 비율을 지켜 그린다 (열매 drawCropImage 와 같은 규칙) — 그렸으면 true */
export function drawFarmerStageImage(
  ctx: CanvasRenderingContext2D,
  crop: FarmerCropId | null | undefined,
  growth: FarmerPlant['growth'] | number,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  alpha = 1,
): boolean {
  const asset = farmerStageAsset(crop, growth);
  if (!asset || !hasImage(asset)) return false;
  const img = getImage(asset);
  const sz = assetSize(asset);
  const aspect = sz.w / Math.max(1, sz.h);
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
  return true;
}

export interface BasketBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function basketBoxOf(payload: FarmerWorkPayload, size: number): BasketBox {
  const def = BASKET_BY_ID[payload.basket] ?? BASKET_BY_ID.wicker;
  const asset = def.asset;
  const sz = hasImage(asset) ? assetSize(asset) : { w: 220, h: 220 };
  const aspect = sz.w / Math.max(1, sz.h);
  const maxW = size * 0.68;
  const maxH = size * 0.58;
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  const cx = size * 0.5;
  const bottom = size * 0.86;
  return { x: cx - w / 2, y: bottom - h, w, h };
}

/** 바구니 아가리(작물이 담기는 자리) 중심 — 바구니 그림마다 아가리 높이가 조금씩 달라 맞춘다 */
function mouthCenterOf(basket: FarmerBasketId, box: BasketBox): { cx: number; cy: number } {
  if (basket === 'crate') return { cx: box.x + box.w * 0.5, cy: box.y + box.h * 0.44 };
  if (basket === 'cloth') return { cx: box.x + box.w * 0.5, cy: box.y + box.h * 0.42 };
  return { cx: box.x + box.w * 0.5, cy: box.y + box.h * 0.5 };
}

/** 수확한 작물을 바구니 아가리에 쟁반처럼 쌓는 자리 — (dx, dy) 는 바구니 폭·높이 대비 비율 */
const SLOT_POS: Array<[number, number, number]> = [
  [-0.17, 0.02, -8],
  [0.17, 0.02, 8],
  [0.0, -0.06, 0],
  [-0.3, 0.05, -14],
  [0.3, 0.05, 14],
  [-0.1, 0.16, -4],
  [0.12, 0.16, 5],
  [-0.34, 0.2, -10],
  [0.34, 0.2, 10],
  [0.0, 0.24, 0],
  [-0.22, 0.26, -8],
  [0.22, 0.26, 8],
];

function drawCrop(ctx: CanvasRenderingContext2D, cropId: FarmerCropId, cx: number, cy: number, w: number, rotDeg: number, alpha = 1): void {
  const def = CROP_BY_ID[cropId];
  if (!def) return;
  const img = getImage(def.asset);
  const sz = hasImage(def.asset) ? assetSize(def.asset) : { w: 1, h: 1 };
  const aspect = sz.w / Math.max(1, sz.h);
  const h = w / aspect;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  // 접지 그림자
  ctx.save();
  ctx.globalAlpha = alpha * 0.16;
  ctx.beginPath();
  ctx.ellipse(0, h * 0.36, w * 0.34, h * 0.12, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4A3B36';
  ctx.fill();
  ctx.restore();
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawBow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, dark: string, light: string): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // 리본 꼬리 두 가닥
  ctx.fillStyle = dark;
  for (const dir of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + dir * r * 0.12, cy + r * 0.1);
    ctx.quadraticCurveTo(cx + dir * r * 0.55, cy + r * 0.85, cx + dir * r * 0.8, cy + r * 1.25);
    ctx.lineTo(cx + dir * r * 0.42, cy + r * 1.05);
    ctx.quadraticCurveTo(cx + dir * r * 0.3, cy + r * 0.6, cx + dir * r * 0.02, cy + r * 0.2);
    ctx.closePath();
    ctx.fill();
  }
  // 양쪽 고리
  for (const dir of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.bezierCurveTo(cx + dir * r * 0.55, cy - r * 0.95, cx + dir * r * 1.45, cy - r * 0.72, cx + dir * r * 1.36, cy - r * 0.08);
    ctx.bezierCurveTo(cx + dir * r * 1.28, cy + r * 0.48, cx + dir * r * 0.62, cy + r * 0.44, cx, cy + r * 0.1);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.stroke();
    // 고리 안쪽 접힘
    ctx.beginPath();
    ctx.moveTo(cx + dir * r * 0.22, cy - r * 0.04);
    ctx.quadraticCurveTo(cx + dir * r * 0.72, cy - r * 0.4, cx + dir * r * 0.98, cy - r * 0.18);
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.stroke();
  }
  // 가운데 매듭
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.04, r * 0.3, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = light;
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = Math.max(1, r * 0.09);
  ctx.stroke();
  ctx.restore();
}

function drawTagShape(ctx: CanvasRenderingContext2D, tag: FarmerTagId, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  // 라벨 판(둥근 사각형) + 구멍 + 끈
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - r * 0.72, cy + r * 0.55);
  ctx.strokeStyle = '#C9A77F';
  ctx.lineWidth = Math.max(1.2, r * 0.11);
  ctx.lineCap = 'round';
  ctx.stroke();
  rrPath(ctx, cx - r * 0.9, cy + r * 0.5, r * 1.8, r * 1.9, r * 0.42);
  ctx.fillStyle = '#FFFDF8';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.4, r * 0.16);
  ctx.stroke();
  // 구멍
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.82, r * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = '#EADCC6';
  ctx.fill();
  // 그림
  const ix = cx;
  const iy = cy + r * 1.62;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (tag === 'heart') {
    heartPath(ctx, ix, iy, r * 0.6);
    ctx.fill();
  } else if (tag === 'star') {
    starPath(ctx, ix, iy, 5, r * 0.62, r * 0.28);
    ctx.fill();
  } else if (tag === 'leaf') {
    ctx.beginPath();
    ctx.ellipse(ix - r * 0.12, iy, r * 0.46, r * 0.26, -0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.42, iy + r * 0.36);
    ctx.lineTo(ix + r * 0.28, iy - r * 0.34);
    ctx.strokeStyle = '#FFFDF8';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.stroke();
  } else {
    // 해
    ctx.beginPath();
    ctx.arc(ix, iy, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, r * 0.12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ix + Math.cos(a) * r * 0.44, iy + Math.sin(a) * r * 0.44);
      ctx.lineTo(ix + Math.cos(a) * r * 0.62, iy + Math.sin(a) * r * 0.62);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 바구니 + 작물 + 리본 + 라벨을 지정한 상자에 그린다 (배경 없음) — 화면 캔버스도 이 함수를 쓴다 */
export function drawFarmerArtInBox(ctx: CanvasRenderingContext2D, payload: FarmerWorkPayload, box: BasketBox): void {
  const basketDef = BASKET_BY_ID[payload.basket] ?? BASKET_BY_ID.wicker;
  const basketImg = getImage(basketDef.asset);
  const mouth = mouthCenterOf(payload.basket, box);
  const harvested = payload.harvested.length > 0 ? payload.harvested : payload.plants.filter((p) => p.crop && p.growth >= 3).map((p) => p.crop as FarmerCropId);

  // 1) 작물 뒤쪽 그림자 — 바구니 아가리 안쪽에 살짝
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(mouth.cx, mouth.cy + box.h * 0.02, box.w * 0.34, box.h * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(74, 59, 54, 0.16)';
  ctx.fill();
  ctx.restore();

  // 2) 바구니 PNG
  ctx.drawImage(basketImg, box.x, box.y, box.w, box.h);

  // 3) 수확한 작물 — 바구니 아가리에 담긴 순서대로 쟁반처럼 쌓는다
  const n = Math.min(harvested.length, 12);
  const cropW = box.w * (n > 6 ? 0.3 : 0.36);
  const rnd = mulberry32(7000 + n * 31);
  // 뒤쪽(위) 칸부터 그려 앞쪽 작물이 겹쳐 보이게 — SLOT_POS 를 dy 오름차순으로
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => SLOT_POS[a % SLOT_POS.length][1] - SLOT_POS[b % SLOT_POS.length][1]);
  for (const i of order) {
    const cropId = harvested[i];
    const [dx, dy, rot] = SLOT_POS[i % SLOT_POS.length];
    const jitter = (rnd() - 0.5) * box.w * 0.03;
    const cx = mouth.cx + dx * box.w + jitter;
    const cy = mouth.cy + dy * box.h + (rnd() - 0.5) * box.h * 0.03 - box.h * 0.04;
    drawCrop(ctx, cropId, cx, cy, cropW, rot + (rnd() - 0.5) * 10);
  }
  if (n === 0) {
    // 수확한 작물이 없으면 바구니에 새싹 한 포기 (빈 바구니가 허전하지 않게)
    drawCrop(ctx, 'herb', mouth.cx, mouth.cy - box.h * 0.02, box.w * 0.3, 0, 0.95);
  }

  // 4) 리본 보우 — 바구니 윗부분(손잡이 가운데 또는 앞면 위)에 묶는다
  const ribbon = RIBBON_BY_ID[payload.ribbon] ?? RIBBON_BY_ID.pink;
  const bowR = box.w * 0.085;
  const bowY = payload.basket === 'wicker' ? box.y + box.h * 0.05 : box.y + box.h * 0.16;
  drawBow(ctx, mouth.cx, bowY, bowR, ribbon.hex, shadeHex(ribbon.hex, -0.22), lightenHex(ribbon.hex, 0.3));

  // 5) 라벨 태그 — 바구니 오른쪽 아래에 끈으로 달아 준다
  const tag = TAG_BY_ID[payload.tag] ?? TAG_BY_ID.heart;
  const tagColor = payload.tagColor ?? tag.hex;
  const tagR = box.w * 0.13;
  const tagCx = box.x + box.w * 0.9;
  const tagCy = box.y + box.h * 0.6;
  drawTagShape(ctx, payload.tag, tagCx, tagCy, tagR, tagColor);
}

function drawFarmerArt(ctx: CanvasRenderingContext2D, payload: FarmerWorkPayload, size: number): void {
  drawFarmerArtInBox(ctx, payload, basketBoxOf(payload, size));
}

export function farmerBasketBox(payload: FarmerWorkPayload, size: number): BasketBox {
  return basketBoxOf(payload, size);
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + amount))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function lightenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (255 - v) * amount)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** 앨범·결과·진열장 미리보기 — 부드러운 크림 원형 배경 위에 수확 바구니 */
export function renderFarmerCanvas(payload: FarmerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const cx = size / 2;
  const cy = size / 2;
  const bg = ctx.createRadialGradient(cx, cy * 0.82, size * 0.05, cx, cy, size * 0.5);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#F1EAD8');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#E3D9C3';
  ctx.stroke();

  // 잔디 점박이 — 아주 옅게
  const rnd = mulberry32(4242);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * size * 0.42;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, size * (0.012 + rnd() * 0.02), 0, Math.PI * 2);
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(168,188,161,0.22)' : 'rgba(240,213,140,0.22)';
    ctx.fill();
  }
  ctx.restore();

  drawFarmerArt(ctx, payload, size);
  return canvas;
}

export function renderFarmerTransparentCanvas(payload: FarmerWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawFarmerArt(ctx, payload, size);
  return canvas;
}

export function renderFarmerDataUrl(payload: FarmerWorkPayload, size: number): string {
  return renderFarmerCanvas(payload, size).toDataURL('image/png');
}

/** 작물 색 견본 — 메모리 토큰·UI 공용 */
export const FARMER_MEMORY_SWATCHES = FARMER_CROPS.map((c) => c.hex);
