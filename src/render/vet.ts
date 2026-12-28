import type { VetFormId, VetWorkPayload } from '../domain/types';
import { getImage, assetSize, imageToCanvas } from '../assets';
import { VET_FORMS } from '../data/vet';

/**
 * 동물병원 2차 개편 — 맞춤 영양제 렌더링.
 *  형태(가루약 · 동글 알약 · 시럽 · 말랑 젤리)와 조합 색으로 영양제를 그리고,
 *  회복한 동물 친구 · 기념 카드와 함께 한 장의 작품으로 그린다.
 *
 *  2차 보정(2026-12-28): 2D 벡터 도형으로 그리던 영양제를 3D 소프트 클레이 에셋
 *  (vet2/potion-*.png, vet2/potion-empty.png)으로 교체하고, 흰 클레이 원본을
 *  영양제 색으로 파스텔 틴트해 3D 질감과 색 변화를 함께 살린다.
 */

// ── 색 도우미 ─────────────────────────────────────────────────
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

// ── 3D 클레이 에셋 ────────────────────────────────────────────
const POTION_ASSET: Record<VetFormId, string> = {
  syrup: 'vet2/potion-syrup.png',
  pill: 'vet2/potion-pill.png',
  powder: 'vet2/potion-powder.png',
  jelly: 'vet2/potion-jelly.png',
};
const EMPTY_ASSET = 'vet2/potion-empty.png';

/** 밝기 → [깊은 그늘 · 그늘 · 기본색 · 밝은 면 · 하이라이트 · 반짝] 매핑 */
const TINT_STOPS: Array<[number, number]> = [
  [0.0, -0.5],
  [0.28, -0.3],
  [0.56, 0.0],
  [0.79, 0.32],
  [0.92, 0.6],
  [1.0, 0.84],
];

const tintCache = new Map<string, HTMLCanvasElement>();
const rawSpriteCache = new Map<string, HTMLCanvasElement>();

/** 투명 배경 클레이 원본을 그대로 캔버스로 (빈 플라스크 등) */
function getRawSprite(path: string): HTMLCanvasElement | null {
  const hit = rawSpriteCache.get(path);
  if (hit) return hit;
  if (assetSize(path).w <= 1) return null;
  const c = imageToCanvas(path);
  rawSpriteCache.set(path, c);
  return c;
}

/** 흰 클레이 에셋을 영양제 색으로 파스텔 틴트 — 밝기 분포를 [그늘…반짝] 팔레트로 옮긴다 */
function getTintedSprite(path: string, col: string): HTMLCanvasElement | null {
  const key = `${path}|${col}`;
  const hit = tintCache.get(key);
  if (hit) return hit;
  if (assetSize(path).w <= 1) return null;
  const base = imageToCanvas(path);
  const ctx = base.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const img = ctx.getImageData(0, 0, base.width, base.height);
  const d = img.data;
  // 불투명 픽셀의 밝기 분포(3% ~ 99.5%)로 원본 클레이의 밝기 범위를 잡는다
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

function safeFormColor(payload: VetWorkPayload): string {
  return /^#[0-9a-fA-F]{6}$/.test(payload.formColor || '') ? payload.formColor : '#B8A8E0';
}

/** 영양제 형태의 3D 클레이 스프라이트 (투명 배경, 영양제 색 틴트) */
export function getPotionSprite(payload: VetWorkPayload): HTMLCanvasElement | null {
  const path = POTION_ASSET[payload.form];
  if (!path) return null;
  return getTintedSprite(path, safeFormColor(payload));
}

/** 아직 재료를 넣지 않은 빈 플라스크 스프라이트 */
export function getEmptyFlaskSprite(): HTMLCanvasElement | null {
  return getRawSprite(EMPTY_ASSET);
}

/** 조제실 무대용 — 투명 배경 영양제 스프라이트의 data URL */
export function potionSpriteUrl(payload: VetWorkPayload, empty = false): string {
  const sp = empty ? getEmptyFlaskSprite() : getPotionSprite(payload);
  return sp ? sp.toDataURL('image/png') : '';
}

/** 영양제 하나를 (cx, cy) 중심, 높이 h 기준으로 그린다 (접지 그림자 포함) */
export function drawPotion(ctx: CanvasRenderingContext2D, payload: VetWorkPayload, cx: number, cy: number, h: number): void {
  const sp = getPotionSprite(payload);
  ctx.save();
  // 접지 그림자
  const sh = ctx.createRadialGradient(cx, cy + h * 0.46, h * 0.02, cx, cy + h * 0.46, h * 0.44);
  sh.addColorStop(0, 'rgba(70,55,45,0.34)');
  sh.addColorStop(0.6, 'rgba(70,55,45,0.14)');
  sh.addColorStop(1, 'rgba(70,55,45,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, cy + h * 0.46, h * 0.42, h * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  if (sp) {
    const w = h * (sp.width / sp.height);
    ctx.drawImage(sp, cx - w / 2, cy - h * 0.5, w, h);
  }
  ctx.restore();
}

export function drawVetWork(ctx: CanvasRenderingContext2D, payload: VetWorkPayload, scaleTo = 512): void {
  ctx.save();
  ctx.scale(scaleTo / 512, scaleTo / 512);
  // 기념 카드 뒤에 살짝 비치는 배경 카드
  drawAsset(ctx, `vet/card-${payload.card}.png`, 256, 258, 420);
  // 회복한 동물 친구 (왼쪽 위)
  drawAsset(ctx, `vet/animal-${payload.animal}.png`, 186, 208, 196);
  // 맞춤 영양제 (오른쪽 앞) — 3D 클레이 스프라이트
  drawPotion(ctx, payload, 350, 322, 232);
  // 반짝 별 (회복 분위기) — 부드러운 빛무리
  for (const [sx, sy, r] of [[110, 130, 10], [400, 130, 13], [120, 360, 8], [416, 396, 9]] as Array<[number, number, number]>) {
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 2.6);
    glow.addColorStop(0, 'rgba(255, 224, 122, 0.55)');
    glow.addColorStop(1, 'rgba(255, 224, 122, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFE07A';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const rr = k % 2 === 0 ? r : r * 0.38;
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

function drawAsset(ctx: CanvasRenderingContext2D, path: string, cx: number, cy: number, h: number, rot = 0): boolean {
  const size = assetSize(path);
  if (size.w <= 1) return false;
  const w = h * (size.w / size.h);
  const img = getImage(path) as CanvasImageSource;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return true;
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

/**
 * 도감·미리보기용 영양제 하나만 그린 캔버스 — 부드러운 크림 원 안에 3D 클레이 영양제를
 * 원에 꽉 차게 담는다. payload 가 없으면 빈 플라스크(아직 조제 전)를 보여 준다.
 */
export function renderPotionCanvas(payload: VetWorkPayload | null, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.48;
  // 크림 원 — 위쪽 밝고 아래쪽 살짝 그늘진 클레이 접시 느낌
  const bg = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R * 1.05);
  bg.addColorStop(0, '#FFFEFA');
  bg.addColorStop(0.62, '#FBF3E4');
  bg.addColorStop(1, '#E9DCC6');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  // 아래쪽 접지 그늘 (원 안쪽)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  const shade = ctx.createRadialGradient(cx, cy + R * 0.62, R * 0.1, cx, cy + R * 0.62, R * 0.85);
  shade.addColorStop(0, 'rgba(95,72,48,0.22)');
  shade.addColorStop(1, 'rgba(95,72,48,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  // 영양제(또는 빈 플라스크)를 원 안에 꽉 차게
  const sp = payload ? getPotionSprite(payload) : getEmptyFlaskSprite();
  if (sp) {
    const boxW = R * 1.42;
    const boxH = R * 1.46;
    const k = Math.min(boxW / sp.width, boxH / sp.height);
    const w = sp.width * k;
    const h = sp.height * k;
    const footY = cy + R * 0.6; // 바닥을 원의 아래쪽 안에 맞춘다
    const topY = footY - h;
    // 접지 그림자
    const sh = ctx.createRadialGradient(cx, footY, 2, cx, footY, w * 0.44);
    sh.addColorStop(0, 'rgba(70,52,36,0.34)');
    sh.addColorStop(1, 'rgba(70,52,36,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(cx, footY - h * 0.01, w * 0.42, h * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sp, cx - w / 2, topY, w, h);
  }
  return canvas;
}

export { VET_FORMS };
