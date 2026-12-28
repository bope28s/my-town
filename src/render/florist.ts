import type { FloristBloomStage, FloristFlowerId, FloristTintId, FloristVesselId, FloristWorkPayload } from '../domain/types';
import { getImage, assetSize, imageToCanvas } from '../assets';
import { FLORIST_FLOWER_SLOTS, FLORIST_LEAF_SLOTS, FLORIST_TINTS, TINT_BY_ID, isFloristV2, sortedStems } from '../data/florist';

/**
 * 플로리스트 작품 렌더링 — 소프트 3D 에셋을 겹쳐 그린다.
 *  3차 개편(v2): 흰 클레이 봉오리·반개화·활짝 꽃 에셋(florist2/*)을 고른 꽃 색으로 파스텔 틴트하고,
 *  꽂은 자리(5곳)·그릇·잎·리본·카드를 조합해 그린다. 예전 저장(rev 없음)은 기존 합성 그대로.
 * Canvas 2D는 에셋 합성과 틴트에만 사용한다 (코드 도형으로 꽃·화분을 그리지 않는다).
 */
const S = 512;

function drawAsset(
  ctx: CanvasRenderingContext2D,
  path: string,
  cx: number,
  cy: number,
  opts: { h?: number; w?: number; rot?: number; alpha?: number; img?: CanvasImageSource } = {},
): void {
  const size = assetSize(path);
  let aspect = size.w / size.h;
  const src: CanvasImageSource = opts.img ?? (getImage(path) as CanvasImageSource);
  if (opts.img && opts.img instanceof HTMLCanvasElement) {
    aspect = opts.img.width / Math.max(1, opts.img.height);
  } else if (size.w <= 1) {
    return;
  }
  let h = opts.h ?? 0;
  let w = opts.w ?? 0;
  if (h && !w) w = h * aspect;
  else if (w && !h) h = w / aspect;
  else if (!h && !w) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((opts.rot ?? 0) * Math.PI) / 180);
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  ctx.restore();
}

// ── 3D 클레이 틴트 (동물병원 영양제 틴트와 같은 방식) ─────────────
type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [200, 190, 220];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toneRgb(c: RGB, k: number): RGB {
  const f = (v: number) => Math.max(0, Math.min(255, k >= 0 ? v + (255 - v) * k : v * (1 + k)));
  return [f(c[0]), f(c[1]), f(c[2])];
}
const TINT_STOPS: Array<[number, number]> = [
  [0.0, -0.42],
  [0.26, -0.24],
  [0.55, 0.0],
  [0.78, 0.26],
  [0.92, 0.52],
  [1.0, 0.78],
];

const tintCache = new Map<string, HTMLCanvasElement | null>();

/** 흰 클레이 에셋을 색으로 파스텔 틴트 (밝기 분포를 [그늘…반짝] 팔레트로 옮긴다) */
export function tintClaySprite(path: string, col: string): HTMLCanvasElement | null {
  const key = `${path}|${col}`;
  if (tintCache.has(key)) return tintCache.get(key) ?? null;
  if (assetSize(path).w <= 1) {
    tintCache.set(key, null);
    return null;
  }
  const base = imageToCanvas(path);
  const ctx = base.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const img = ctx.getImageData(0, 0, base.width, base.height);
  const d = img.data;
  const lums: number[] = [];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 230) continue;
    lums.push((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255);
  }
  lums.sort((a, b) => a - b);
  const lo = lums.length > 0 ? lums[Math.floor(lums.length * 0.03)] : 0.6;
  const hi = lums.length > 0 ? lums[Math.floor(lums.length * 0.995)] : 0.98;
  const span = Math.max(0.02, hi - lo);
  const baseRgb = hexToRgb(col);
  const cols = TINT_STOPS.map(([, k]) => toneRgb(baseRgb, k));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    let t = (lum - lo) / span;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    let s = 0;
    while (s < TINT_STOPS.length - 2 && t > TINT_STOPS[s + 1][0]) s++;
    const u = (t - TINT_STOPS[s][0]) / Math.max(0.001, TINT_STOPS[s + 1][0] - TINT_STOPS[s][0]);
    const a = cols[s];
    const b = cols[s + 1];
    d[i] = a[0] + (b[0] - a[0]) * u;
    d[i + 1] = a[1] + (b[1] - a[1]) * u;
    d[i + 2] = a[2] + (b[2] - a[2]) * u;
  }
  ctx.putImageData(img, 0, 0);
  tintCache.set(key, base);
  return base;
}

/** 꽃 색 틴트 hex */
export function floristTintHex(tint: FloristTintId | string): string {
  return TINT_BY_ID[tint]?.hex ?? TINT_BY_ID.pink.hex;
}

export type FloristSpriteKind = 'bud' | 'half' | 'bloom';

export function floristFlowerAsset(kind: FloristSpriteKind, flower: FloristFlowerId): string {
  return `florist2/${kind}-${flower}.png`;
}

/** 봉오리·반개화·활짝 꽃 스프라이트(투명, 고른 색으로 틴트) */
export function getFloristFlowerSprite(kind: FloristSpriteKind, flower: FloristFlowerId, tint: FloristTintId | string): HTMLCanvasElement | null {
  return tintClaySprite(floristFlowerAsset(kind, flower), floristTintHex(tint));
}

export function floristFlowerSpriteUrl(kind: FloristSpriteKind, flower: FloristFlowerId, tint: FloristTintId | string): string {
  const sp = getFloristFlowerSprite(kind, flower, tint);
  return sp ? sp.toDataURL('image/png') : '';
}

const VASE_TINT_HEX: Record<string, string> = {
  cream: '#F6ECDC',
  pink: '#F2B4C6',
  sky: '#A9CDEE',
  lavender: '#C9B8EC',
  mint: '#A8DCC4',
};

export function floristVesselAsset(vessel: FloristVesselId, color: string): { path: string; tint: string | null } {
  if (vessel === 'vase') return { path: 'florist2/vase-tall.png', tint: VASE_TINT_HEX[color] ?? VASE_TINT_HEX.cream };
  if (vessel === 'bowl') return { path: 'florist2/vase-round.png', tint: VASE_TINT_HEX[color] ?? VASE_TINT_HEX.sky };
  if (vessel === 'pot') return { path: `florist/pot-${color === 'sage' ? 'sage' : 'terracotta'}.png`, tint: null };
  return { path: `florist/wrap-${['cream', 'pink', 'mint', 'sky'].includes(color) ? color : 'cream'}.png`, tint: null };
}

const vesselSpriteCache = new Map<string, HTMLCanvasElement | null>();

/** 그릇 스프라이트(투명) — 꽃병은 고른 색으로 틴트, 화분·포장지는 기존 3D 에셋 그대로 */
export function getFloristVesselSprite(vessel: FloristVesselId, color: string): HTMLCanvasElement | null {
  const { path, tint } = floristVesselAsset(vessel, color);
  const key = `${path}|${tint ?? ''}`;
  if (vesselSpriteCache.has(key)) return vesselSpriteCache.get(key) ?? null;
  if (assetSize(path).w <= 1) {
    vesselSpriteCache.set(key, null);
    return null;
  }
  const c = tint ? tintClaySprite(path, tint) : imageToCanvas(path);
  vesselSpriteCache.set(key, c);
  return c;
}

export function floristVesselSpriteUrl(vessel: FloristVesselId, color: string): string {
  const sp = getFloristVesselSprite(vessel, color);
  return sp ? sp.toDataURL('image/png') : '';
}

export function floristLeafSpriteUrl(kind: string): string {
  return assetUrlSafe(`florist/leaf-${['green', 'silver', 'heart'].includes(kind) ? kind : 'green'}.png`);
}
function assetUrlSafe(path: string): string {
  return `/assets/${path}`;
}

// ── v2 작품 합성 (512 캔버스) ─────────────────────────────────────
const V2_FLOWER_X = [-78, -42, 0, 42, 78];
const V2_FLOWER_Y = [262, 242, 216, 242, 262];
const V2_BOUQUET_X = [-70, -38, 0, 38, 70];
const V2_BOUQUET_Y = [246, 214, 186, 214, 246];

function drawV2Flower(
  ctx: CanvasRenderingContext2D,
  flower: FloristFlowerId,
  tint: FloristTintId | string,
  bloom: FloristBloomStage,
  cx: number,
  cy: number,
  h: number,
  rot: number,
): void {
  const kind: FloristSpriteKind = bloom >= 3 ? 'bloom' : bloom === 2 ? 'half' : 'bud';
  const sp = getFloristFlowerSprite(kind, flower, tint);
  if (!sp) return;
  drawAsset(ctx, floristFlowerAsset(kind, flower), cx, cy, { h, rot, img: sp });
}

function drawV2Arrangement(ctx: CanvasRenderingContext2D, payload: FloristWorkPayload): void {
  const vessel: FloristVesselId = payload.vessel ?? 'vase';
  const vesselColor = payload.vesselColor ?? 'cream';
  const stems = sortedStems(payload.stems ?? []);
  const leaves = payload.leaves ?? [];
  const isBouquet = vessel === 'bouquet';

  // 접지 그림자
  const sh = ctx.createRadialGradient(256, 474, 8, 256, 474, 150);
  sh.addColorStop(0, 'rgba(60,44,30,0.34)');
  sh.addColorStop(0.6, 'rgba(60,44,30,0.14)');
  sh.addColorStop(1, 'rgba(60,44,30,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(256, 474, 148, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // 1) 잎 (꽃 뒤)
  for (const l of leaves) {
    const slot = FLORIST_LEAF_SLOTS.find((s) => s.id === l.slot) ?? FLORIST_LEAF_SLOTS[0];
    const lx = 256 + (slot.x - 50) * 5.1;
    const ly = slot.y * 5.1 + 10;
    drawAsset(ctx, `florist/leaf-${l.kind}.png`, lx, ly, { h: 132, rot: slot.rot });
  }

  // 2) 꽃 (자리 순서대로 — 양 끝 → 가운데)
  const drawOrder = [0, 4, 1, 3, 2];
  for (const slotId of drawOrder) {
    const st = stems.find((s) => s.slot === slotId);
    if (!st) continue;
    const meta = FLORIST_FLOWER_SLOTS[slotId];
    const cx = 256 + (isBouquet ? V2_BOUQUET_X[slotId] : V2_FLOWER_X[slotId]);
    const cy = isBouquet ? V2_BOUQUET_Y[slotId] : V2_FLOWER_Y[slotId];
    const h = (st.bloom >= 3 ? 122 : st.bloom === 2 ? 108 : 88) * meta.scale;
    drawV2Flower(ctx, st.flower, st.tint, st.bloom, cx, cy, h, meta.rot);
  }

  // 3) 그릇 (앞 — 꽃 줄기를 가려 준다)
  const vs = getFloristVesselSprite(vessel, vesselColor);
  if (vs) {
    const frac = FLORIST_VESSEL_DRAW[vessel];
    drawAsset(ctx, floristVesselAsset(vessel, vesselColor).path, 256, 476 - frac.h / 2, { h: frac.h, img: vs });
  }

  // 4) 리본 · 카드
  const ribbon = payload.ribbon && payload.ribbon !== 'none' ? payload.ribbon : '';
  const card = payload.card && payload.card !== 'none' ? payload.card : '';
  const vfrac = FLORIST_VESSEL_DRAW[vessel];
  if (ribbon) drawAsset(ctx, `florist/ribbon-${ribbon}.png`, 256, 476 - vfrac.ribbonFromBottom, { w: vfrac.ribbonW });
  if (card) drawAsset(ctx, `florist/card-${card}.png`, 256 + vfrac.cardDx, 476 - vfrac.cardFromBottom, { h: 82, rot: 9 });
}

const FLORIST_VESSEL_DRAW: Record<FloristVesselId, { h: number; ribbonFromBottom: number; ribbonW: number; cardDx: number; cardFromBottom: number }> = {
  vase: { h: 196, ribbonFromBottom: 74, ribbonW: 128, cardDx: 64, cardFromBottom: 24 },
  bowl: { h: 164, ribbonFromBottom: 66, ribbonW: 132, cardDx: 66, cardFromBottom: 22 },
  pot: { h: 164, ribbonFromBottom: 62, ribbonW: 124, cardDx: 62, cardFromBottom: 20 },
  bouquet: { h: 336, ribbonFromBottom: 132, ribbonW: 150, cardDx: 58, cardFromBottom: 26 },
};

export function drawFloristWork(ctx: CanvasRenderingContext2D, payload: FloristWorkPayload, scaleTo = S): void {
  ctx.save();
  ctx.scale(scaleTo / S, scaleTo / S);

  if (isFloristV2(payload)) {
    drawV2Arrangement(ctx, payload);
    ctx.restore();
    return;
  }

  // ── 예전 꽃집 저장 호환 (2단계 이전 페이로드) ──
  const flowerPath = `florist/flower-${payload.flower}.png`;
  const leafPath = `florist/leaf-${payload.leaf}.png`;
  const wrapId = payload.wrap && payload.wrap !== 'none' ? payload.wrap : 'cream';
  const ribbonId = payload.ribbon && payload.ribbon !== 'none' ? payload.ribbon : '';
  const cardId = payload.card && payload.card !== 'none' ? payload.card : '';

  if (payload.style === 'pot') {
    const potId = payload.pot === 'sage' ? 'sage' : 'terracotta';
    drawAsset(ctx, leafPath, 158, 250, { h: 190, rot: -28 });
    drawAsset(ctx, leafPath, 354, 250, { h: 190, rot: 28 });
    drawAsset(ctx, flowerPath, 175, 220, { h: 190, rot: -18 });
    drawAsset(ctx, flowerPath, 337, 220, { h: 190, rot: 18 });
    drawAsset(ctx, `florist/pot-${potId}.png`, 256, 352, { h: 168 });
    drawAsset(ctx, flowerPath, 256, 200, { h: 235 });
    if (ribbonId) drawAsset(ctx, `florist/ribbon-${ribbonId}.png`, 256, 336, { w: 150 });
    if (cardId) drawAsset(ctx, `florist/card-${cardId}.png`, 312, 400, { h: 88, rot: 10 });
  } else {
    drawAsset(ctx, `florist/wrap-${wrapId}.png`, 256, 318, { h: 330 });
    drawAsset(ctx, leafPath, 160, 215, { h: 185, rot: -32 });
    drawAsset(ctx, leafPath, 352, 215, { h: 185, rot: 32 });
    drawAsset(ctx, flowerPath, 172, 228, { h: 188, rot: -14 });
    drawAsset(ctx, flowerPath, 340, 228, { h: 188, rot: 14 });
    drawAsset(ctx, flowerPath, 256, 190, { h: 232 });
    if (ribbonId) drawAsset(ctx, `florist/ribbon-${ribbonId}.png`, 256, 330, { w: 158 });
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

// 사용하지 않는 import 경고 방지용 (FLORIST_TINTS 는 화면에서 직접 쓴다)
export { FLORIST_TINTS };
