import type { FarmerBasketId, FarmerCropId, FarmerPestId, FarmerPipeKind, FarmerPlant, FarmerTagId, FarmerWorkPayload } from '../domain/types';
import { BASKET_BY_ID, CROP_BY_ID, FARMER_CROPS, RIBBON_BY_ID, TAG_BY_ID, isFarmerV2 } from '../data/farmer';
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

/** 4차 개편 — 물길 타일·수원·해충 3D 클레이 에셋 */
export const FARMER2_ASSET = {
  source: 'farmer2/source.png',
  straight: 'farmer2/pipe-straight.png',
  elbow: 'farmer2/pipe-elbow.png',
  tee: 'farmer2/pipe-tee.png',
} as const;

export function farmerPipeAsset(kind: FarmerPipeKind | undefined): string {
  if (kind === 'elbow') return FARMER2_ASSET.elbow;
  if (kind === 'tee') return FARMER2_ASSET.tee;
  return FARMER2_ASSET.straight;
}

export function farmerPestAsset(kind: FarmerPestId | undefined): string {
  if (kind === 'snail') return 'farmer2/pest-snail.png';
  if (kind === 'weed') return 'farmer2/pest-weed.png';
  if (kind === 'pebble') return 'farmer2/pest-pebble.png';
  return 'farmer2/pest-caterpillar.png';
}

/** 작물 에셋 경로 — 기본 6종은 farmer/crop-*, 교배 4종은 farmer2/hybrid-* */
export function farmerCropAsset(crop: FarmerCropId | null | undefined): string | null {
  if (!crop) return null;
  return CROP_BY_ID[crop]?.asset ?? null;
}

export function farmerStageAsset(crop: FarmerCropId | null | undefined, growth: number): string | null {
  if (growth <= 0) return FARMER_STAGE_ASSET.seed;
  if (growth === 1) return FARMER_STAGE_ASSET.sprout;
  if (growth === 2) {
    const id = crop && CROP_BY_ID[crop] ? crop : 'strawberry';
    const path = `farmer/stage-flower-${id}.png`;
    // 교배 작물의 꽃 에셋이 없으면 기본 작물 꽃으로 대신한다
    if (!hasImage(path) && id in { rainbowcarrot: 1, hearttomato: 1, candycorn: 1, moonberry: 1 }) {
      const fb = id === 'rainbowcarrot' ? 'carrot' : id === 'hearttomato' ? 'tomato' : id === 'candycorn' ? 'corn' : 'strawberry';
      return `farmer/stage-flower-${fb}.png`;
    }
    return path;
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

/**
 * 바구니 아가리(작물이 담기는 자리) — 바구니 그림마다 아가리 위치·크기·열린 영역 모양이 달라 따로 잡는다.
 * 라운드10: 작물을 아가리 영역(clip) 안에만 그려 방울토마토·잎·줄기가 바구니 테두리나 나무 상자 앞판 밖으로
 * 튀어나오지 않게 했다. (box.w·box.h 를 1로 본 비율)
 */
type MouthClip =
  | { kind: 'poly'; pts: Array<[number, number]> }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number };
interface BasketMouth {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  clip: MouthClip;
}
const MOUTH_BY_BASKET: Record<FarmerBasketId, BasketMouth> = {
  // 고리 바구니(201×220): 둥근 아가리 안쪽 입체 타원 (자산 px 101,102 / rx 84 / ry 30)
  wicker: { cx: 0.5, cy: 0.46, rx: 0.4, ry: 0.14, clip: { kind: 'ellipse', cx: 0.502, cy: 0.464, rx: 0.418, ry: 0.136 } },
  // 나무 상자(220×180): 위쪽 마름모 꿙 열린 면 안쪽 사각형 (왼·위·오·앞 모서리)
  crate: {
    cx: 0.5,
    cy: 0.31,
    rx: 0.34,
    ry: 0.17,
    clip: { kind: 'poly', pts: [[0.19, 0.31], [0.573, 0.133], [0.845, 0.272], [0.432, 0.467]] },
  },
  // 천 바구니(220×175): 접힌 천 사나운 안쪽 타원
  cloth: { cx: 0.51, cy: 0.32, rx: 0.385, ry: 0.19, clip: { kind: 'ellipse', cx: 0.51, cy: 0.32, rx: 0.39, ry: 0.194 } },
};

function mouthOf(basket: FarmerBasketId): BasketMouth {
  return MOUTH_BY_BASKET[basket] ?? MOUTH_BY_BASKET.wicker;
}

/** 바구니 아가리(작물이 담기는 자리) 중심 — 바구니 그림마다 아가리 높이가 조금씩 달라 맞췄다 */
function mouthCenterOf(basket: FarmerBasketId, box: BasketBox): { cx: number; cy: number } {
  const m = mouthOf(basket);
  return { cx: box.x + box.w * m.cx, cy: box.y + box.h * m.cy };
}

/** 아가리 영역으로 클리핑 경로를 만든다 — 이 안에만 작물을 그려 테두리 밖으로 튀어나오지 않게 한다 */
function clipToMouth(ctx: CanvasRenderingContext2D, basket: FarmerBasketId, box: BasketBox): void {
  const { clip } = mouthOf(basket);
  ctx.beginPath();
  if (clip.kind === 'poly') {
    clip.pts.forEach(([px, py], i) => {
      const x = box.x + px * box.w;
      const y = box.y + py * box.h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  } else {
    ctx.ellipse(box.x + clip.cx * box.w, box.y + clip.cy * box.h, clip.rx * box.w, clip.ry * box.h, 0, 0, Math.PI * 2);
  }
  ctx.clip();
}

/** 수확한 작물을 바구니 아가리에 쟁반처럼 쌓는 자리 — (dx, dy) 는 아가리 반지릅(rx·ry) 대비 비율, dy 작을수록 뒤쪽 */
const SLOT_POS: Array<[number, number, number]> = [
  [-0.42, -0.3, -8],
  [0.42, -0.3, 8],
  [0.0, -0.52, 0],
  [-0.72, -0.05, -14],
  [0.72, -0.05, 14],
  [-0.22, 0.08, -4],
  [0.24, 0.08, 5],
  [-0.8, 0.35, -10],
  [0.8, 0.35, 10],
  [0.02, 0.42, 0],
  [-0.45, 0.45, -8],
  [0.46, 0.45, 8],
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
  const basketKind: FarmerBasketId = payload.basket in MOUTH_BY_BASKET ? payload.basket : 'wicker';
  const mouthFig = mouthOf(basketKind);
  const mouth = mouthCenterOf(basketKind, box);
  const harvested = payload.harvested.length > 0 ? payload.harvested : payload.plants.filter((p) => p.crop && p.growth >= 3).map((p) => p.crop as FarmerCropId);

  // 2) 바구니 PNG (작물보다 먼저 그려, 작물이 아가리 영역 안에서만 보이도록 한다)
  ctx.drawImage(basketImg, box.x, box.y, box.w, box.h);

  // 3) 수확한 작물 — 바구니 아가리 영역 안에만 그린다(라운드10: 상자 앞판·테두리 밖으로 튀어나오지 않게 클리핑)
  ctx.save();
  clipToMouth(ctx, basketKind, box);
  // 작물 뒤쪽 그림자 — 바구니 아가리 안쪽에 살짝
  ctx.beginPath();
  ctx.ellipse(mouth.cx, mouth.cy + mouthFig.ry * box.h * 0.25, mouthFig.rx * box.w * 0.96, mouthFig.ry * box.h * 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(74, 59, 54, 0.16)';
  ctx.fill();
  const n = Math.min(harvested.length, 12);
  // 작물 한 알 크기 — 아가리 너비의 약 44% (7개 이상이면 조금 작게), 아가리 높이를 넘지 않게 상한을 둔다
  const cropWByMouth = mouthFig.rx * 2 * box.w * 0.44 * (n > 6 ? 0.92 : 1);
  const cropW = cropWByMouth;
  const rnd = mulberry32(7000 + n * 31);
  // 뒤쪽(위) 칸부터 그려 앞쪽 작물이 겹쳐 보이게 — SLOT_POS 를 dy 오름차순으로
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => SLOT_POS[a % SLOT_POS.length][1] - SLOT_POS[b % SLOT_POS.length][1]);
  for (const i of order) {
    const cropId = harvested[i];
    const [dx, dy, rot] = SLOT_POS[i % SLOT_POS.length];
    const jitter = (rnd() - 0.5) * box.w * 0.03;
    const cx = mouth.cx + dx * mouthFig.rx * box.w + jitter;
    const cy = mouth.cy + dy * mouthFig.ry * box.h + (rnd() - 0.5) * box.h * 0.02;
    drawCrop(ctx, cropId, cx, cy, cropW, rot + (rnd() - 0.5) * 10);
  }
  if (n === 0) {
    // 수확한 작물이 없으면 바구니에 새싹 한 포기 (빈 바구니가 허전하지 않게)
    drawCrop(ctx, 'herb', mouth.cx, mouth.cy, cropW * 1.05, 0, 0.95);
  }
  ctx.restore();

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

/** 4차 개편 — 밭 판(물길 타일·심긴 작물·해충)을 상자 안에 그린다 (배경 없음) */
export function drawFarmerV2ArtInBox(ctx: CanvasRenderingContext2D, payload: FarmerWorkPayload, box: BasketBox): void {
  const tiles = payload.tiles ?? [];
  const cols = payload.cols ?? 4;
  const rows = payload.rows ?? 3;
  if (tiles.length === 0) return;
  const gap = box.w * 0.014;
  const tile = Math.min((box.w - gap * (cols - 1)) / cols, (box.h * 0.78 - gap * (rows - 1)) / rows);
  const boardW = tile * cols + gap * (cols - 1);
  const boardH = tile * rows + gap * (rows - 1);
  const ox = box.x + (box.w - boardW) / 2;
  const oy = box.y + box.h * 0.045;

  // 판 깔개 (따뜻한 나무 쟁반 느낌의 접지 그늘포함)
  ctx.save();
  rrPath(ctx, ox - tile * 0.1, oy - tile * 0.08, boardW + tile * 0.2, boardH + tile * 0.16, tile * 0.14);
  ctx.fillStyle = 'rgba(80, 55, 34, 0.16)';
  ctx.fill();
  const trayG = ctx.createLinearGradient(0, oy, 0, oy + boardH);
  trayG.addColorStop(0, 'rgba(255, 250, 238, 0.78)');
  trayG.addColorStop(1, 'rgba(236, 220, 194, 0.78)');
  rrPath(ctx, ox - tile * 0.1, oy - tile * 0.1, boardW + tile * 0.2, boardH + tile * 0.18, tile * 0.14);
  ctx.fillStyle = trayG;
  ctx.fill();
  ctx.restore();

  const fit = (asset: string, cx: number, cy: number, maxW: number, maxH: number, rotDeg = 0) => {
    if (!hasImage(asset)) return;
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
    ctx.translate(cx, cy);
    if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  };

  tiles.forEach((t, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const tx = ox + c * (tile + gap);
    const ty = oy + r * (tile + gap);
    const cx = tx + tile / 2;
    const cy = ty + tile / 2;
    // 타일 접지 그늘
    ctx.save();
    ctx.fillStyle = 'rgba(72, 52, 34, 0.2)';
    rrPath(ctx, tx + tile * 0.06, ty + tile * 0.1, tile * 0.96, tile * 0.96, tile * 0.16);
    ctx.fill();
    ctx.restore();
    if (t.kind === 'source') {
      fit(FARMER2_ASSET.source, cx, cy, tile * 1.02, tile * 1.02);
    } else if (t.kind === 'pipe') {
      fit(farmerPipeAsset(t.pipe), cx, cy, tile * 0.94, tile * 0.94, (t.rot ?? 0) * 90);
    } else if (t.kind === 'rock') {
      fit('farmer2/pest-pebble.png', cx, cy + tile * 0.04, tile * 0.82, tile * 0.7);
    } else if (t.kind === 'plot') {
      // 클레이 흙 두둑 — 입체 그라데이션 + 하이라이트
      const soil = ctx.createLinearGradient(0, ty, 0, ty + tile);
      soil.addColorStop(0, '#D3A97D');
      soil.addColorStop(0.45, '#B98860');
      soil.addColorStop(1, '#8F6345');
      rrPath(ctx, tx, ty, tile, tile, tile * 0.2);
      ctx.fillStyle = soil;
      ctx.fill();
      ctx.save();
      rrPath(ctx, tx, ty, tile, tile, tile * 0.2);
      ctx.clip();
      const hl = ctx.createRadialGradient(tx + tile * 0.32, ty + tile * 0.22, tile * 0.02, tx + tile * 0.32, ty + tile * 0.22, tile * 0.8);
      hl.addColorStop(0, 'rgba(255, 240, 214, 0.5)');
      hl.addColorStop(1, 'rgba(255, 240, 214, 0)');
      ctx.fillStyle = hl;
      ctx.fillRect(tx, ty, tile, tile);
      // 흙 결 점박이
      for (let k = 0; k < 9; k++) {
        const px = tx + tile * (0.14 + ((k * 37) % 72) / 100);
        const py = ty + tile * (0.62 + ((k * 23) % 28) / 100);
        ctx.beginPath();
        ctx.ellipse(px, py, tile * 0.045, tile * 0.022, 0, 0, Math.PI * 2);
        ctx.fillStyle = k % 2 === 0 ? 'rgba(108, 72, 44, 0.4)' : 'rgba(240, 208, 166, 0.35)';
        ctx.fill();
      }
      ctx.restore();
      if (t.crop) {
        const asset = farmerCropAsset(t.crop);
        if (asset) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(cx, ty + tile * 0.84, tile * 0.26, tile * 0.08, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(55, 36, 20, 0.32)';
          ctx.fill();
          ctx.restore();
          fit(asset, cx, ty + tile * 0.52, tile * 0.82, tile * 0.95);
        }
      }
    } else {
      // 빈 흙 칸 — 아주 옅은 크림 타일
      rrPath(ctx, tx, ty, tile, tile, tile * 0.18);
      ctx.fillStyle = 'rgba(255, 250, 238, 0.42)';
      ctx.fill();
    }
    if (t.pest) {
      fit(farmerPestAsset(t.pestKind), cx, cy + tile * 0.02, tile * 0.82, tile * 0.72);
    }
  });

  // 리본 보우 — 쟁반 오른쪽 위 모서리 · 라벨 태그 — 왼쪽 아래
  const ribbon = RIBBON_BY_ID[payload.ribbon] ?? RIBBON_BY_ID.pink;
  drawBow(ctx, ox + boardW + tile * 0.06, oy - tile * 0.02, tile * 0.13, ribbon.hex, shadeHex(ribbon.hex, -0.22), lightenHex(ribbon.hex, 0.3));
  const tag = TAG_BY_ID[payload.tag] ?? TAG_BY_ID.heart;
  drawTagShape(ctx, payload.tag, ox - tile * 0.08, oy + boardH * 0.72, tile * 0.17, payload.tagColor ?? tag.hex);
}

export function farmerV2Box(size: number): BasketBox {
  return { x: size * 0.06, y: size * 0.07, w: size * 0.88, h: size * 0.86 };
}

function drawFarmerArt(ctx: CanvasRenderingContext2D, payload: FarmerWorkPayload, size: number): void {
  if (isFarmerV2(payload)) {
    drawFarmerV2ArtInBox(ctx, payload, farmerV2Box(size));
    return;
  }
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
