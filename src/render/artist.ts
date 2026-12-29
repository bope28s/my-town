import type {
  ArtistFrameId,
  ArtistMark,
  ArtistPotteryData,
  ArtistSealId,
  ArtistStampMark,
  ArtistStrokeMark,
  ArtistTopicId,
  ArtistWoodData,
  ArtistWoodShapeId,
  ArtistWorkPayload,
} from '../domain/types';
import {
  ARTIST_CLAY_PARTS,
  ARTIST_COLORS,
  ARTIST_LIMITS,
  ARTIST_WOOD_TONES,
  CLAY_BY_ID,
  CLAY_PART_BY_ID,
  GLAZE_BY_ID,
  RATIO_BY_ID,
  STAMP_BY_ID,
  STENCIL_BY_ID,
  WOOD_TONE_BY_ID,
  artistColorHex,
  artistMediumOf,
  isArtistV2,
  mixPigmentHex,
  potteryFiredOf,
  potteryHalfWidth,
  unfiredGlazePalette,
} from '../data/artist';
import type { ArtistStencil } from '../domain/types';
import { assetSize, getImage, hasImage } from '../assets';
import { heartPath, mulberry32, rrPath, starPath } from './canvas';

/**
 * v3 6단계 — 예술가(화실) 작품 렌더링.
 *  - 도화지(크림 캔버스) → 옅은 밑그림 가이드 → 물감·번짐·스탬프(지우개 포함, 투명 레이어) → 사인 도장 → 액자
 *  - 붓질·번짐·밑그림·액자·도장은 모두 벡터 데이터로 그려 크기와 비율이 달라도 또렷하다.
 *  - 스탬프 3종은 3D 점토 PNG 에셋(artist/stamp-*.png)을 고른 물감 색으로 살짝 물들여 찍는다.
 */

export const ARTIST_BASE_W = 800;
/** 액자 테두리 두께 — 캔버스(액자 포함) 짧은 변 대비 비율. 포인터 좌표→도화지 좌표 변환과 같은 값을 쓴다 */
export const ARTIST_FRAME_RATIO = 0.062;

export function artistCanvasSize(ratio: string): { w: number; h: number } {
  const aspect = RATIO_BY_ID[ratio]?.aspect ?? 1;
  return { w: ARTIST_BASE_W, h: Math.round(ARTIST_BASE_W / aspect) };
}

// ── 도화지 ────────────────────────────────────────────────────────────
const paperCache = new Map<string, HTMLCanvasElement>();

function buildPaper(W: number, H: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#FFFDF8';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, 'rgba(255, 252, 242, 0.95)');
  g.addColorStop(0.55, 'rgba(252, 246, 233, 0.55)');
  g.addColorStop(1, 'rgba(243, 232, 214, 0.65)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 캔버스 천 결 — 아주 옅은 세로·가로 무늬와 점박이 (아이 그림을 방해하지 않는 정도)
  const rnd = mulberry32(20261225 + W * 7 + H);
  ctx.save();
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 0.6 + rnd() * 1.3;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.32)' : 'rgba(190,170,140,0.11)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(160,135,100,0.13)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  return c;
}

export function getArtistPaper(W: number, H: number): HTMLCanvasElement {
  const key = `${W}x${H}`;
  let c = paperCache.get(key);
  if (!c) {
    c = buildPaper(W, H);
    paperCache.set(key, c);
  }
  return c;
}

// ── 밑그림 가이드 (풍경 · 꽃 · 동물) ──────────────────────────────────
function guideLine(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = 'rgba(150, 128, 104, 0.62)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function drawGuideLandscape(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  guideLine(ctx);
  const lw = W * 0.0052;
  ctx.lineWidth = lw;
  // 해
  const sx = W * 0.78;
  const sy = H * 0.2;
  const sr = W * 0.072;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * sr * 1.24, sy + Math.sin(a) * sr * 1.24);
    ctx.lineTo(sx + Math.cos(a) * sr * 1.58, sy + Math.sin(a) * sr * 1.58);
    ctx.stroke();
  }
  // 구름
  const cx = W * 0.27;
  const cy = H * 0.19;
  const cr = W * 0.055;
  ctx.beginPath();
  ctx.arc(cx - cr * 0.95, cy + cr * 0.22, cr * 0.7, Math.PI * 0.5, Math.PI * 1.6);
  ctx.arc(cx - cr * 0.1, cy - cr * 0.18, cr * 0.86, Math.PI * 1.02, Math.PI * 1.95);
  ctx.arc(cx + cr * 0.95, cy + cr * 0.12, cr * 0.74, Math.PI * 1.42, Math.PI * 0.5);
  ctx.closePath();
  ctx.stroke();
  // 먼 산
  ctx.beginPath();
  ctx.moveTo(W * 0.02, H * 0.68);
  ctx.quadraticCurveTo(W * 0.3, H * 0.46, W * 0.56, H * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W * 0.48, H * 0.74);
  ctx.quadraticCurveTo(W * 0.74, H * 0.5, W * 0.99, H * 0.74);
  ctx.stroke();
  // 앞 언덕
  ctx.beginPath();
  ctx.moveTo(W * 0.02, H * 0.8);
  ctx.quadraticCurveTo(W * 0.33, H * 0.66, W * 0.62, H * 0.86);
  ctx.quadraticCurveTo(W * 0.8, H * 0.95, W * 0.99, H * 0.85);
  ctx.stroke();
  // 나무
  ctx.beginPath();
  ctx.moveTo(W * 0.17, H * 0.82);
  ctx.lineTo(W * 0.17, H * 0.62);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W * 0.17, H * 0.53, W * 0.085, 0, Math.PI * 2);
  ctx.stroke();
  // 오솔길
  ctx.beginPath();
  ctx.moveTo(W * 0.4, H * 0.99);
  ctx.quadraticCurveTo(W * 0.45, H * 0.9, W * 0.47, H * 0.84);
  ctx.moveTo(W * 0.56, H * 0.99);
  ctx.quadraticCurveTo(W * 0.51, H * 0.9, W * 0.5, H * 0.84);
  ctx.stroke();
  // 풀숲
  for (let i = 0; i < 9; i++) {
    const gx = W * (0.12 + i * 0.095);
    const gy = H * 0.9;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - W * 0.012, gy - W * 0.028);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + W * 0.004, gy - W * 0.036);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + W * 0.016, gy - W * 0.024);
    ctx.stroke();
  }
  // 날아가는 새
  for (const [bx, by] of [
    [0.58, 0.26],
    [0.66, 0.33],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(W * (bx - 0.03), H * by - W * 0.012);
    ctx.quadraticCurveTo(W * (bx - 0.012), H * by - W * 0.032, W * bx, H * by);
    ctx.quadraticCurveTo(W * (bx + 0.012), H * by - W * 0.032, W * (bx + 0.03), H * by - W * 0.012);
    ctx.stroke();
  }
}

function flowerHead(ctx: CanvasRenderingContext2D, cx: number, cy: number, rr: number, petals: number): void {
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(a) * rr * 1.02;
    const py = cy + Math.sin(a) * rr * 1.02;
    ctx.beginPath();
    ctx.ellipse(px, py, rr * 0.56, rr * 0.38, a, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rr * 0.4, 0, Math.PI * 2);
  ctx.stroke();
}

function drawGuideFlower(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  guideLine(ctx);
  ctx.lineWidth = W * 0.0052;
  // 줄기
  const stems: Array<[number, number, number, number]> = [
    [0.5, 0.9, 0.5, 0.5],
    [0.25, 0.9, 0.29, 0.62],
    [0.75, 0.9, 0.71, 0.62],
  ];
  for (const [x0, y0, x1, y1] of stems) {
    ctx.beginPath();
    ctx.moveTo(W * x0, H * y0);
    ctx.quadraticCurveTo(W * ((x0 + x1) / 2 + 0.015), H * ((y0 + y1) / 2), W * x1, H * y1);
    ctx.stroke();
  }
  // 잎
  ctx.beginPath();
  ctx.ellipse(W * 0.43, H * 0.73, W * 0.055, W * 0.024, -0.6, 0, Math.PI * 2);
  ctx.moveTo(W * 0.58, H * 0.77);
  ctx.ellipse(W * 0.575, H * 0.77, W * 0.05, W * 0.022, 0.6, 0, Math.PI * 2);
  ctx.stroke();
  // 꽃송이
  flowerHead(ctx, W * 0.5, H * 0.42, W * 0.082, 6);
  flowerHead(ctx, W * 0.27, H * 0.55, W * 0.062, 5);
  flowerHead(ctx, W * 0.73, H * 0.55, W * 0.062, 5);
  // 꽃밭 아래 풀
  for (let i = 0; i < 12; i++) {
    const gx = W * (0.08 + i * 0.077);
    const gy = H * 0.92;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - W * 0.013, gy - W * 0.03);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + W * 0.002, gy - W * 0.04);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + W * 0.016, gy - W * 0.026);
    ctx.stroke();
  }
  // 해님과 나비
  ctx.beginPath();
  ctx.arc(W * 0.86, H * 0.16, W * 0.05, 0, Math.PI * 2);
  ctx.stroke();
  const bx = W * 0.68;
  const by = H * 0.26;
  ctx.beginPath();
  ctx.ellipse(bx - W * 0.026, by - W * 0.014, W * 0.026, W * 0.02, -0.5, 0, Math.PI * 2);
  ctx.moveTo(bx + W * 0.03, by - W * 0.014);
  ctx.ellipse(bx + W * 0.026, by - W * 0.014, W * 0.026, W * 0.02, 0.5, 0, Math.PI * 2);
  ctx.moveTo(bx, by - W * 0.02);
  ctx.lineTo(bx, by + W * 0.016);
  ctx.stroke();
}

function drawGuideAnimal(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  guideLine(ctx);
  ctx.lineWidth = W * 0.0052;
  // 아기 고양이 앉은 모습
  const hx = W * 0.42;
  const hy = H * 0.42;
  const hr = W * 0.14;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  // 귀
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.86, hy - hr * 0.5);
  ctx.lineTo(hx - hr * 0.74, hy - hr * 1.46);
  ctx.lineTo(hx - hr * 0.14, hy - hr * 0.94);
  ctx.moveTo(hx + hr * 0.86, hy - hr * 0.5);
  ctx.lineTo(hx + hr * 0.74, hy - hr * 1.46);
  ctx.lineTo(hx + hr * 0.14, hy - hr * 0.94);
  ctx.stroke();
  // 눈·코·입
  ctx.beginPath();
  ctx.arc(hx - hr * 0.42, hy - hr * 0.04, hr * 0.13, 0, Math.PI * 2);
  ctx.moveTo(hx + hr * 0.55, hy - hr * 0.04);
  ctx.arc(hx + hr * 0.42, hy - hr * 0.04, hr * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.1, hy + hr * 0.24);
  ctx.lineTo(hx + hr * 0.1, hy + hr * 0.24);
  ctx.lineTo(hx, hy + hr * 0.4);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx, hy + hr * 0.4);
  ctx.quadraticCurveTo(hx - hr * 0.18, hy + hr * 0.62, hx - hr * 0.34, hy + hr * 0.46);
  ctx.moveTo(hx, hy + hr * 0.4);
  ctx.quadraticCurveTo(hx + hr * 0.18, hy + hr * 0.62, hx + hr * 0.34, hy + hr * 0.46);
  ctx.stroke();
  // 수염
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(hx + sgn * hr * 0.5, hy + hr * (0.38 + i * 0.14));
      ctx.lineTo(hx + sgn * hr * 1.34, hy + hr * (0.28 + i * 0.26));
      ctx.stroke();
    }
  }
  // 몸통 + 꼬리
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.62, hy + hr * 0.86);
  ctx.quadraticCurveTo(hx - hr * 1.05, H * 0.72, hx - hr * 0.8, H * 0.87);
  ctx.lineTo(hx + hr * 0.86, H * 0.87);
  ctx.quadraticCurveTo(hx + hr * 0.98, H * 0.7, hx + hr * 0.6, hy + hr * 0.86);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx + hr * 0.82, H * 0.86);
  ctx.bezierCurveTo(W * 0.68, H * 0.88, W * 0.72, H * 0.66, W * 0.64, H * 0.72);
  ctx.stroke();
  // 바닥 풀
  for (let i = 0; i < 8; i++) {
    const gx = W * (0.08 + i * 0.12);
    ctx.beginPath();
    ctx.moveTo(gx, H * 0.9);
    ctx.lineTo(gx - W * 0.012, H * 0.9 - W * 0.026);
    ctx.moveTo(gx, H * 0.9);
    ctx.lineTo(gx + W * 0.014, H * 0.9 - W * 0.03);
    ctx.stroke();
  }
  // 가지 위의 작은 새
  const bx = W * 0.77;
  const by = H * 0.28;
  const br = W * 0.062;
  ctx.beginPath();
  ctx.ellipse(bx, by, br, br * 0.8, -0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bx + br * 0.82, by - br * 0.5, br * 0.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bx + br * 1.26, by - br * 0.52);
  ctx.lineTo(bx + br * 1.74, by - br * 0.38);
  ctx.lineTo(bx + br * 1.22, by - br * 0.26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bx - br * 0.9, by - br * 0.1);
  ctx.lineTo(bx - br * 1.7, by - br * 0.42);
  ctx.moveTo(bx - br * 0.86, by + br * 0.14);
  ctx.lineTo(bx - br * 1.66, by + br * 0.24);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W * 0.62, H * 0.36);
  ctx.quadraticCurveTo(W * 0.8, H * 0.35, W * 0.95, H * 0.3);
  ctx.stroke();
}

const guideCache = new Map<string, HTMLCanvasElement>();

export function getArtistGuideLayer(topic: ArtistTopicId, W: number, H: number): HTMLCanvasElement | null {
  if (topic === 'free') return null;
  const key = `${topic}|${W}x${H}`;
  let c = guideCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  if (topic === 'landscape') drawGuideLandscape(ctx, W, H);
  else if (topic === 'flower') drawGuideFlower(ctx, W, H);
  else if (topic === 'animal') drawGuideAnimal(ctx, W, H);
  guideCache.set(key, c);
  return c;
}

// ── 물감 마크 (획 · 번짐 · 스탬프) ───────────────────────────────────
function drawStrokeMark(ctx: CanvasRenderingContext2D, mark: ArtistStrokeMark, W: number, H: number): void {
  const pts = mark.pts;
  if (!pts || pts.length === 0) return;
  ctx.save();
  if (mark.erase) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
  } else {
    const hex = artistColorHex(mark.color);
    ctx.strokeStyle = hex;
    ctx.fillStyle = hex;
  }
  const width = Math.max(1.5, mark.size * W);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * W, pts[0][1] * H, width / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * W, pts[i][1] * H);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBleedMark(ctx: CanvasRenderingContext2D, mark: { color: string; x: number; y: number; size: number }, W: number, H: number): void {
  const hex = artistColorHex(mark.color);
  const cx = mark.x * W;
  const cy = mark.y * H;
  const r = Math.max(2, (mark.size * W) / 2);
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
  g.addColorStop(0, hexToRgba(hex, 0.72));
  g.addColorStop(0.55, hexToRgba(hex, 0.5));
  g.addColorStop(0.82, hexToRgba(hex, 0.24));
  g.addColorStop(1, hexToRgba(hex, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  // 살짝 일그러진 번짐 윤곽 (물이 번진 느낌)
  ctx.ellipse(cx, cy, r, r * 0.94, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const stampTintCache = new Map<string, HTMLCanvasElement>();

/** 스탬프 PNG 를 고른 물감 색으로 살짝 물들인 캔버스 (3D 질감 유지) */
function getTintedStamp(id: ArtistStampMark['id'], color: string): HTMLCanvasElement | null {
  const def = STAMP_BY_ID[id];
  if (!def || !hasImage(def.asset)) return null;
  const key = `${id}|${color}`;
  const hit = stampTintCache.get(key);
  if (hit) return hit;
  const img = getImage(def.asset) as HTMLImageElement;
  const size = assetSize(def.asset);
  const c = document.createElement('canvas');
  c.width = Math.max(1, size.w);
  c.height = Math.max(1, size.h);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = artistColorHex(color);
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  stampTintCache.set(key, c);
  return c;
}

function drawStampMark(ctx: CanvasRenderingContext2D, mark: ArtistStampMark, W: number, H: number): void {
  const s = (mark.size ?? 0.13) * W;
  const tinted = getTintedStamp(mark.id, mark.color);
  ctx.save();
  ctx.translate(mark.x * W, mark.y * H);
  ctx.rotate(((mark.rot ?? 0) * Math.PI) / 180);
  if (tinted) {
    ctx.drawImage(tinted, -s / 2, -s / 2, s, s);
  } else {
    // 에셋이 아직 없을 때(테스트 등)의 벡터 대체 도장
    drawStampShape(ctx, mark, s);
  }
  ctx.restore();
}

function drawStampShape(ctx: CanvasRenderingContext2D, mark: ArtistStampMark, s: number): void {
  ctx.fillStyle = artistColorHex(mark.color);
  if (mark.id === 'leaf') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, s * 0.4);
    ctx.quadraticCurveTo(-s * 0.5, -s * 0.3, s * 0.3, -s * 0.46);
    ctx.quadraticCurveTo(s * 0.46, s * 0.2, -s * 0.42, s * 0.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(-s * 0.38, s * 0.34);
    ctx.quadraticCurveTo(-s * 0.02, -s * 0.05, s * 0.24, -s * 0.36);
    ctx.stroke();
  } else if (mark.id === 'sparkle') {
    starPath(ctx, 0, 0, 4, s * 0.56, s * 0.2);
    ctx.fill();
    starPath(ctx, s * 0.42, -s * 0.4, 4, s * 0.2, s * 0.07);
    ctx.fill();
    starPath(ctx, -s * 0.38, s * 0.4, 4, s * 0.16, s * 0.06);
    ctx.fill();
  } else {
    starPath(ctx, 0, 0, 5, s * 0.56, s * 0.27);
    ctx.fill();
  }
}

export function drawArtistMark(ctx: CanvasRenderingContext2D, mark: ArtistMark, W: number, H: number): void {
  if (mark.kind === 'stroke') drawStrokeMark(ctx, mark, W, H);
  else if (mark.kind === 'bleed') drawBleedMark(ctx, mark, W, H);
  else drawStampMark(ctx, mark, W, H);
}

/** 투명 레이어에 마크를 그린다 — 지우개(destination-out)는 이 레이어 안에서만 지운다 */
export function renderArtistPaintLayer(marks: ArtistMark[], W: number, H: number, live?: ArtistMark | null): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = H;
  const ctx = layer.getContext('2d') as CanvasRenderingContext2D;
  const list = live ? [...marks, live] : marks;
  for (const m of list.slice(0, ARTIST_LIMITS.marks + 1)) drawArtistMark(ctx, m, W, H);
  return layer;
}

// ── 액자 · 사인 도장 ─────────────────────────────────────────────────
interface FramePalette {
  base: string;
  light: string;
  dark: string;
  line: string;
}

export const ARTIST_FRAME_PALETTES: Record<ArtistFrameId, FramePalette> = {
  wood: { base: '#C99A6B', light: '#E6C39A', dark: '#946A43', line: 'rgba(90, 58, 30, 0.55)' },
  gold: { base: '#E5BC5E', light: '#F8E29E', dark: '#B4862D', line: 'rgba(120, 84, 24, 0.5)' },
  mint: { base: '#A8BCA1', light: '#CDDCC7', dark: '#7C947E', line: 'rgba(70, 88, 68, 0.45)' },
  cream: { base: '#EFE6D6', light: '#FFFDF8', dark: '#C6B8A2', line: 'rgba(120, 104, 82, 0.4)' },
};

/** 둥근 바깥 사각형 − 안쪽 사각형 = 액자 테두리 링 경로 (evenodd) */
function traceFrameRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rOuter: number,
  ix: number,
  iy: number,
  iw: number,
  ih: number,
): void {
  ctx.beginPath();
  const rad = Math.max(0, Math.min(rOuter, w / 2, h / 2));
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
  // 안쪽(도화지) 영역은 지운다 — evenodd 라 반대 방향일 필요는 없지만 일관되게 시계 반대로 그린다
  ctx.moveTo(ix, iy);
  ctx.lineTo(ix, iy + ih);
  ctx.lineTo(ix + iw, iy + ih);
  ctx.lineTo(ix + iw, iy);
  ctx.closePath();
}

export function drawArtistFrameRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  border: number,
  frame: ArtistFrameId,
): void {
  const pal = ARTIST_FRAME_PALETTES[frame] ?? ARTIST_FRAME_PALETTES.wood;
  const rOuter = Math.max(2, border * 0.55);
  const ix = x + border;
  const iy = y + border;
  const iw = w - border * 2;
  const ih = h - border * 2;
  ctx.save();
  // 바깥 그림자 — 링 모양 그대로(가운데 도화지는 건드리지 않는다)
  ctx.save();
  ctx.shadowColor = 'rgba(70, 50, 30, 0.35)';
  ctx.shadowBlur = border * 0.9;
  ctx.shadowOffsetY = border * 0.35;
  traceFrameRing(ctx, x, y, w, h, rOuter, ix, iy, iw, ih);
  ctx.fillStyle = pal.base;
  ctx.fill('evenodd');
  ctx.restore();
  // 액자 테두리 링 (evenodd: 바깥 둥근 사각형 − 안쪽 도화지 영역)
  traceFrameRing(ctx, x, y, w, h, rOuter, ix, iy, iw, ih);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(0.45, pal.base);
  grad.addColorStop(1, pal.dark);
  ctx.fillStyle = grad;
  ctx.fill('evenodd');
  // 안쪽 베벨 음영
  ctx.lineWidth = Math.max(1.5, border * 0.22);
  ctx.strokeStyle = pal.dark;
  ctx.strokeRect(ix + ctx.lineWidth / 2, iy + ctx.lineWidth / 2, iw - ctx.lineWidth, ih - ctx.lineWidth);
  ctx.lineWidth = Math.max(1, border * 0.14);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.strokeRect(x + border * 0.28, y + border * 0.28, w - border * 0.56, h - border * 0.56);
  // 바깥 테두리 선
  ctx.lineWidth = Math.max(1.2, border * 0.16);
  ctx.strokeStyle = pal.line;
  rrPath(ctx, x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth, rOuter);
  ctx.stroke();
  // 네 귀 장식 (작은 점)
  ctx.fillStyle = pal.light;
  for (const [cx, cy] of [
    [x + border * 0.5, y + border * 0.5],
    [x + w - border * 0.5, y + border * 0.5],
    [x + border * 0.5, y + h - border * 0.5],
    [x + w - border * 0.5, y + h - border * 0.5],
  ] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.2, border * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawArtistSealShape(ctx: CanvasRenderingContext2D, seal: ArtistSealId, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  // 도장 배경 원
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(1.2, r * 0.13);
  ctx.strokeStyle = 'rgba(255, 253, 248, 0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#FFFDF8';
  ctx.strokeStyle = '#FFFDF8';
  ctx.lineWidth = Math.max(1.2, r * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (seal === 'heart') {
    heartPath(ctx, cx, cy + r * 0.04, r * 0.52);
    ctx.fill();
  } else if (seal === 'star') {
    starPath(ctx, cx, cy, 5, r * 0.56, r * 0.26);
    ctx.fill();
  } else if (seal === 'flower') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r * 0.34, cy + Math.sin(a) * r * 0.34, r * 0.2, r * 0.14, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    // paw
    ctx.beginPath();
    ctx.arc(cx - r * 0.34, cy - r * 0.2, r * 0.16, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.34, cy - r * 0.2, r * 0.16, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.14, cy - r * 0.42, r * 0.15, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.14, cy - r * 0.42, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.18, r * 0.36, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawArtistSealInPaper(ctx: CanvasRenderingContext2D, W: number, H: number, seal: ArtistSealId | null, sealColor: string): void {
  if (!seal) return;
  const r = Math.max(8, W * 0.052);
  drawArtistSealShape(ctx, seal, W - r * 1.55, H - r * 1.55, r, artistColorHex(sealColor));
}

// ── 라운드10-2차: 나무 조각 · 물레 도자기 그리기 ───────────────────────
function hexMix(a: string, b: string, t: number): string {
  const pa = a.replace('#', '');
  const pb = b.replace('#', '');
  const ca = [parseInt(pa.slice(0, 2), 16), parseInt(pa.slice(2, 4), 16), parseInt(pa.slice(4, 6), 16)];
  const cb = [parseInt(pb.slice(0, 2), 16), parseInt(pb.slice(2, 4), 16), parseInt(pb.slice(4, 6), 16)];
  const m = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

/** 나무 조각 모양 실루엣 경로 (정규화 정사각 → (ox,oy,size) 박스) */
export function traceWoodShapePath(ctx: CanvasRenderingContext2D, shape: ArtistWoodShapeId, ox: number, oy: number, size: number): void {
  const X = (u: number) => ox + u * size;
  const Y = (v: number) => oy + v * size;
  ctx.beginPath();
  if (shape === 'star') {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 === 0 ? 0.4 : 0.17;
      pts.push([0.5 + Math.sin(ang) * rr, 0.5 - Math.cos(ang) * rr]);
    }
    pts.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(X(u), Y(v)) : ctx.lineTo(X(u), Y(v))));
    ctx.closePath();
    return;
  }
  if (shape === 'cat') {
    ctx.arc(X(0.5), Y(0.5), 0.215 * size, 0, Math.PI * 2);
    // 왼쪽 귀
    ctx.moveTo(X(0.29), Y(0.4));
    ctx.lineTo(X(0.27), Y(0.12));
    ctx.lineTo(X(0.47), Y(0.34));
    ctx.closePath();
    // 오른쪽 귀
    ctx.moveTo(X(0.71), Y(0.4));
    ctx.lineTo(X(0.73), Y(0.12));
    ctx.lineTo(X(0.53), Y(0.34));
    ctx.closePath();
    // 몸통
    ctx.moveTo(X(0.65), Y(0.8));
    ctx.ellipse(X(0.5), Y(0.8), 0.15 * size, 0.115 * size, 0, 0, Math.PI * 2);
    return;
  }
  if (shape === 'fish') {
    ctx.ellipse(X(0.45), Y(0.5), 0.31 * size, 0.2 * size, 0, 0, Math.PI * 2);
    ctx.moveTo(X(0.71), Y(0.5));
    ctx.lineTo(X(0.94), Y(0.28));
    ctx.lineTo(X(0.94), Y(0.72));
    ctx.closePath();
    return;
  }
  // leaf — 42도 기운 잎사귀 + 자루
  ctx.save();
  ctx.translate(X(0.5), Y(0.5));
  ctx.rotate(-0.73);
  const L = 0.37 * size;
  const Wd = 0.2 * size;
  ctx.moveTo(-L, 0);
  ctx.quadraticCurveTo(0, -Wd * 2.05, L, 0);
  ctx.quadraticCurveTo(0, Wd * 2.05, -L, 0);
  ctx.closePath();
  rrPath(ctx, -0.49 * size, -0.025 * size, 0.14 * size, 0.05 * size, 0.02 * size);
  ctx.restore();
}

// ── 라운드10 보정: 나무 조각 · 물레 도자기 3D 클레이 에셋 ───────────────
/** 3D 클레이 나무판(나뭇결·두께·접지 그림자 베이크) — 나무 톤 3종 */
const WOOD_BOARD_ASSET: Record<string, string> = {
  light: 'artist/wood-board-light.png',
  walnut: 'artist/wood-board-walnut.png',
  cherry: 'artist/wood-board-cherry.png',
};
/** 조각칼로 깎았을 때 드러나는 밝은 속살 3D 나무 질감 타일 (512 정사각) */
const WOOD_CARVE_TEX_ASSET = 'artist/wood-carve-tex.jpg';
/** 3D 물레 회전판(접지 그림자 포함) */
const POTTERY_WHEEL_ASSET = 'artist/pottery-wheel.png';
/**
 * 나무판 에셋 안에서 '조각이 새겨지는 윗면'의 위치 — 이미지 너비 기준 비율.
 * (scripts/round10_artist3d_assets.py 의 meta.json 에서 산출: 베벨 두께 안쪽)
 */
const WOOD_FACE = { cx: 0.442, cy: 0.43, w: 0.826 };
/** 물레 에셋 안에서 도자기가 앉는 윗면 원의 중심 — 이미지 비율 */
const WHEEL_FACE = { cx: 0.4557, cy: 0.3066, rx: 0.396, ry: 0.277 };

/** 끌 자국 한 획을 (ox,oy)만큼 옮겨 그린다 — 3D 끌 홈의 어두운 벽·밝은 벽·홈 바닥 */
function strokeCarveGroove(
  c: CanvasRenderingContext2D,
  m: { pts: Array<[number, number]>; size: number },
  S: number,
  ox: number,
  oy: number,
  color: string,
  widthScale: number,
  extra = 0,
): void {
  if (!m.pts || m.pts.length === 0) return;
  c.strokeStyle = color;
  c.lineWidth = Math.max(1.4, m.size * S * widthScale + extra);
  c.beginPath();
  m.pts.forEach(([u, v], i) => (i === 0 ? c.moveTo(u * S + ox, v * S + oy) : c.lineTo(u * S + ox, v * S + oy)));
  if (m.pts.length === 1) c.lineTo(m.pts[0][0] * S + ox + 0.01, m.pts[0][1] * S + oy);
  c.stroke();
}

// ── 나무 조각 3D 음각 베벨 (모양·크기별 캐시) ──────────────────────────
interface WoodBevelSet {
  shape: HTMLCanvasElement;
  shadowFarTL: HTMLCanvasElement;
  shadowSoftTL: HTMLCanvasElement;
  wallTL: HTMLCanvasElement;
  contactTL: HTMLCanvasElement;
  highlightBR: HTMLCanvasElement;
  highlightEdgeBR: HTMLCanvasElement;
  rimBR: HTMLCanvasElement;
  rimTL: HTMLCanvasElement;
  wall: number;
}
const woodBevelCache = new Map<string, WoodBevelSet>();

function makeOffscreen(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * 모양 실루엣에서 한쪽 안쪽 띠(outside=false) 또는 판 표면 쪽 림(outside=true)을 오려 색을 채운다.
 *  - 안쪽 윗·왼쪽 띠: shape(p) ∩ ¬shape(p−(d,d))  → 파인 면의 윗·왼쪽 안쪽 벽
 *  - 안쪽 아랫·오른쪽 띠: shape(p) ∩ ¬shape(p+(d,d)) → 빛을 받는 깎인 경사면
 *  - 바깥 림: shift(shape) ∩ ¬shape → 판 표면에 닿는 단차 림
 */
function bvBand(shape: HTMLCanvasElement, S: number, dx: number, dy: number, outside: boolean, fill: string): HTMLCanvasElement {
  const c = makeOffscreen(S, S);
  const x = c.getContext('2d') as CanvasRenderingContext2D | null;
  if (!x) return c;
  if (outside) {
    x.drawImage(shape, dx, dy);
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(shape, 0, 0);
  } else {
    x.drawImage(shape, 0, 0);
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(shape, dx, dy);
  }
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = fill;
  x.fillRect(0, 0, S, S);
  return c;
}

function getWoodBevel(shape: ArtistWoodShapeId, S: number): WoodBevelSet {
  const key = `${shape}|${S}`;
  const hit = woodBevelCache.get(key);
  if (hit) return hit;
  const shapeC = makeOffscreen(S, S);
  const sctx = shapeC.getContext('2d') as CanvasRenderingContext2D | null;
  if (sctx) {
    traceWoodShapePath(sctx, shape, 0, 0, S);
    sctx.fillStyle = '#FFFFFF';
    sctx.fill('nonzero');
  }
  // 음각 안쪽 벽 두께 8~14px (S≈640 → 12px)
  const wall = Math.max(8, Math.min(16, S * 0.021));
  const set: WoodBevelSet = {
    shape: shapeC,
    shadowFarTL: bvBand(shapeC, S, wall * 3.4, wall * 3.4, false, 'rgba(40,21,7,0.15)'),
    shadowSoftTL: bvBand(shapeC, S, wall * 2.2, wall * 2.2, false, 'rgba(42,22,8,0.31)'),
    wallTL: bvBand(shapeC, S, wall, wall, false, 'rgba(48,25,9,0.86)'),
    contactTL: bvBand(shapeC, S, wall * 0.36, wall * 0.36, false, 'rgba(18,8,2,0.88)'),
    highlightBR: bvBand(shapeC, S, -wall, -wall, false, 'rgba(255,243,212,0.66)'),
    highlightEdgeBR: bvBand(shapeC, S, -wall * 0.36, -wall * 0.36, false, 'rgba(255,252,238,0.95)'),
    rimBR: bvBand(shapeC, S, wall * 0.3, wall * 0.3, true, 'rgba(255,248,228,0.44)'),
    rimTL: bvBand(shapeC, S, -wall * 0.3, -wall * 0.3, true, 'rgba(20,10,4,0.36)'),
    wall,
  };
  if (woodBevelCache.size > 24) woodBevelCache.clear();
  woodBevelCache.set(key, set);
  return set;
}

/**
 * 나무 조각 한 장을 (x,y,size) 정사각 박스에 그린다.
 *  · AI 3D 클레이 나무판 에셋(나뭇결·두께·테이블 접지 그림자)을 깔고
 *  · 모양 가이드 윤곽 → 조각칼로 깎어 낸 부분만 마스크로 AI 속살 나무 질감을 드러낸다
 *  · 파낸 모양 마스크로 윗·왼쪽 안쪽 벽(어두운 절단면·그림자 8~14px) 과 아랫·오른쪽 깎인 경사면
 *    하이라이트를 그려 판 안으로 쑥 파여 들어간 3D 단차를 만든다
 *  · 끌 자국은 밝은 벽·어두운 벽·홈 바닥이 교차하는 3D 홈으로 그린다
 *  · 사인 도장은 오른쪽 아래
 */
export function drawWoodCarving(
  ctx: CanvasRenderingContext2D,
  data: ArtistWoodData,
  seal: ArtistSealId | null,
  sealColor: string,
  x: number,
  y: number,
  size: number,
  opts: { showGuide?: boolean } = {},
): void {
  const tone = WOOD_TONE_BY_ID[data.wood] ?? ARTIST_WOOD_TONES[0];
  const asset = WOOD_BOARD_ASSET[tone.id] ?? WOOD_BOARD_ASSET.light;
  const boardOk = hasImage(asset);
  ctx.save();

  // 1) 나무판 — 에셋(그림자 포함)이 없으면(테스트·미리로드 전) 벡터 대체 판
  let fx = x;
  let fy = y;
  let fs = size;
  if (boardOk) {
    const img = getImage(asset) as HTMLImageElement;
    const ar = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : 1.011;
    const iw = size * 0.97;
    const ih = iw * ar;
    const ix = x + (size - iw) / 2;
    const iy = y + (size - ih) / 2;
    ctx.drawImage(img, ix, iy, iw, ih);
    fs = WOOD_FACE.w * iw;
    fx = ix + WOOD_FACE.cx * iw - fs / 2;
    fy = iy + WOOD_FACE.cy * ih - fs / 2;
  } else {
    rrPath(ctx, x, y, size, size, size * 0.06);
    const board = ctx.createLinearGradient(x, y, x + size, y + size);
    board.addColorStop(0, tone.light);
    board.addColorStop(0.55, tone.mid);
    board.addColorStop(1, tone.dark);
    ctx.fillStyle = board;
    ctx.fill();
    ctx.save();
    rrPath(ctx, x, y, size, size, size * 0.06);
    ctx.clip();
    const rnd = mulberry32(77 + size);
    ctx.strokeStyle = hexMix(tone.dark, '#000000', 0.05);
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = Math.max(1, size * 0.008);
    for (let i = 0; i < 9; i++) {
      const gy = y + size * (0.08 + i * 0.105 + rnd() * 0.02);
      ctx.beginPath();
      ctx.moveTo(x + size * 0.02, gy);
      ctx.bezierCurveTo(x + size * 0.3, gy + size * (0.03 + rnd() * 0.03), x + size * 0.65, gy - size * (0.02 + rnd() * 0.03), x + size * 0.98, gy + size * 0.01);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2) 모양 가이드 — 판에 옅게 새겨진 윤곽 (안쪽은 살짝 밝게)
  traceWoodShapePath(ctx, data.shape, fx, fy, fs);
  ctx.fillStyle = tone.light;
  ctx.globalAlpha = 0.12;
  ctx.fill('nonzero');
  ctx.globalAlpha = 1;
  traceWoodShapePath(ctx, data.shape, fx, fy, fs);
  ctx.strokeStyle = hexMix(tone.dark, '#3A2414', 0.45);
  ctx.globalAlpha = opts.showGuide === false ? 0.3 : 0.46;
  ctx.lineWidth = Math.max(1.4, fs * 0.009);
  ctx.stroke();
  // 가이드 홈 아래쪽 밝은 면 (새긴 선 느낌)
  ctx.save();
  ctx.translate(0, Math.max(1, fs * 0.004));
  traceWoodShapePath(ctx, data.shape, fx, fy, fs);
  ctx.strokeStyle = 'rgba(255, 248, 230, 0.32)';
  ctx.lineWidth = Math.max(1, fs * 0.005);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;

  // 3) 조각칼로 깎어 낸 자리 — 모양 ∩ 칼자국 마스크 안쪽에만 3D 음각을 그린다
  if (data.carve.length > 0) {
    const S = Math.max(120, Math.round(fs));
    const bv = getWoodBevel(data.shape, S);
    const hasCtx = typeof document !== 'undefined';
    const grooves = makeOffscreen(S, S);
    const gctx = hasCtx ? (grooves.getContext('2d') as CanvasRenderingContext2D | null) : null;
    const carve = makeOffscreen(S, S);
    const cctx = hasCtx ? (carve.getContext('2d') as CanvasRenderingContext2D | null) : null;
    const R = makeOffscreen(S, S);
    const rctx = hasCtx ? (R.getContext('2d') as CanvasRenderingContext2D | null) : null;
    if (gctx && cctx && rctx) {
      // 끌 자국 마스크
      gctx.lineCap = 'round';
      gctx.lineJoin = 'round';
      gctx.strokeStyle = '#FFFFFF';
      for (const m of data.carve) {
        if (!m.pts || m.pts.length === 0) continue;
        gctx.lineWidth = Math.max(2, m.size * S);
        gctx.beginPath();
        m.pts.forEach(([u, v], i) => (i === 0 ? gctx.moveTo(u * S, v * S) : gctx.lineTo(u * S, v * S)));
        if (m.pts.length === 1) gctx.lineTo(m.pts[0][0] * S + 0.01, m.pts[0][1] * S);
        gctx.stroke();
      }
      // carve = 모양 ∩ 끌 자국
      cctx.drawImage(bv.shape, 0, 0);
      cctx.globalCompositeOperation = 'destination-in';
      cctx.drawImage(grooves, 0, 0);

      // 3-1) 드러난 속살 나무 바닥
      const tex = hasImage(WOOD_CARVE_TEX_ASSET) ? getImage(WOOD_CARVE_TEX_ASSET) : null;
      if (tex) {
        rctx.drawImage(tex as CanvasImageSource, 0, 0, S, S);
      } else {
        rctx.fillStyle = hexMix(tone.light, '#FFF6E0', 0.72);
        rctx.fillRect(0, 0, S, S);
      }
      rctx.globalCompositeOperation = 'destination-in';
      rctx.drawImage(carve, 0, 0);
      rctx.globalCompositeOperation = 'source-atop';
      // 파인 면 전체의 깊이 톤 — 윗·왼쪽은 그늘, 아랫·오른쪽은 빛
      const depth = rctx.createLinearGradient(S * 0.08, S * 0.08, S * 0.9, S * 0.94);
      depth.addColorStop(0, 'rgba(72,42,18,0.22)');
      depth.addColorStop(0.42, 'rgba(72,42,18,0.03)');
      depth.addColorStop(0.72, 'rgba(255,250,234,0.05)');
      depth.addColorStop(1, 'rgba(255,250,234,0.14)');
      rctx.fillStyle = depth;
      rctx.fillRect(0, 0, S, S);

      // 3-2) 3D 음각 단차 — 윗·왼쪽 안쪽 벽(어둡게) 부터 → 단차 림 → 아랫·오른쪽 경사면(밝게)
      rctx.drawImage(bv.shadowFarTL, 0, 0);
      rctx.drawImage(bv.shadowSoftTL, 0, 0);
      rctx.drawImage(bv.wallTL, 0, 0);
      rctx.drawImage(bv.contactTL, 0, 0);
      rctx.drawImage(bv.highlightBR, 0, 0);
      rctx.drawImage(bv.highlightEdgeBR, 0, 0);

      // 3-3) 끌로 긁어낸 자국 — 번갈아 밝고 어두운 '깎인 면(facet)' 띠 위에
      //      어두운 벽(위·왼쪽)·밝은 벽(아래·오른쪽)·깊은 홈 중심선이 교차하는 가는 3D 끌 홈을 새긴다
      rctx.lineCap = 'round';
      rctx.lineJoin = 'round';
      let fi = 0;
      for (const m of data.carve) {
        if (!m.pts || m.pts.length === 0) continue;
        const dark = fi % 2 === 1;
        strokeCarveGroove(rctx, m, S, 0, 0, dark ? 'rgba(68,40,16,0.08)' : 'rgba(255,251,238,0.11)', 1.0, 0);
        fi++;
      }
      const lineW = Math.max(3.2, Math.min(9, S * 0.012));
      const bevel = Math.max(1.4, lineW * 0.34);
      for (const m of data.carve) {
        if (!m.pts || m.pts.length === 0) continue;
        strokeCarveGroove(rctx, m, S, -bevel, -bevel, 'rgba(36,19,6,0.34)', 0, lineW);
        strokeCarveGroove(rctx, m, S, bevel, bevel, 'rgba(255,248,230,0.46)', 0, lineW * 0.6);
        strokeCarveGroove(rctx, m, S, 0, 0, 'rgba(30,14,4,0.22)', 0, lineW * 0.3);
      }
      rctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(R, fx, fy, fs, fs);

      // 3-4) 판 표면 쪽 단차 림 — 파인 부분 근처에만 (carve 를 살짝 넓힌 영역 ∩ 바깥 림)
      const dil = makeOffscreen(S, S);
      const dctx = dil.getContext('2d') as CanvasRenderingContext2D | null;
      if (dctx) {
        const dw = Math.max(2, bv.wall * 0.42);
        for (const [ox, oy] of [
          [0, 0],
          [dw, 0],
          [-dw, 0],
          [0, dw],
          [0, -dw],
          [dw, dw],
          [dw, -dw],
          [-dw, dw],
          [-dw, -dw],
        ] as Array<[number, number]>) {
          dctx.drawImage(carve, ox, oy);
        }
        for (const rim of [bv.rimTL, bv.rimBR]) {
          const layer = makeOffscreen(S, S);
          const lctx = layer.getContext('2d') as CanvasRenderingContext2D | null;
          if (!lctx) continue;
          lctx.drawImage(rim, 0, 0);
          lctx.globalCompositeOperation = 'destination-in';
          lctx.drawImage(dil, 0, 0);
          ctx.drawImage(layer, fx, fy, fs, fs);
        }
      }
    }
  }

  // 4) 사인 도장 (윗면 오른쪽 아래)
  if (seal) {
    const r = Math.max(8, fs * 0.068);
    drawArtistSealShape(ctx, seal, fx + fs - r * 1.6, fy + fs - r * 1.6, r, artistColorHex(sealColor));
  }
  ctx.restore();
}

// ── 물레 도자기: 픽셀 단위 3D 법선(Normal) 셰이딩 ─────────────────────────
interface PotteryGeom {
  cx: number;
  baseY: number;
  potH: number;
  topY: number;
  maxR: number;
  rimRy: number;
  baseRy: number;
  r0: number;
  rTop: number;
  rMax: number;
}

function potteryGeom(data: ArtistPotteryData, size: number, wheelOk: boolean): PotteryGeom {
  const cx = size / 2;
  const baseY = size * (wheelOk ? 0.735 : 0.8);
  const potH = size * (0.33 + 0.32 * data.height);
  const topY = baseY - potH;
  const maxR = size * 0.27;
  const rimRy = size * 0.038;
  const baseRy = size * 0.032;
  const r0 = maxR * potteryHalfWidth(data.form, data.belly, data.rim, 0);
  const rTop = maxR * potteryHalfWidth(data.form, data.belly, data.rim, 1);
  let rMax = Math.max(r0, rTop);
  for (let i = 1; i < 48; i++) rMax = Math.max(rMax, maxR * potteryHalfWidth(data.form, data.belly, data.rim, i / 48));
  return { cx, baseY, potH, topY, maxR, rimRy, baseRy, r0, rTop, rMax };
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** '#rrggbb' 또는 'rgb(r,g,b)' 문자열 → [r,g,b] */
function cssColorRgb(s: string): [number, number, number] {
  if (s.trim().startsWith('#')) return hexRgb(s.trim());
  const m = s.match(/\d+(?:\.\d+)?/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : [255, 255, 255];
}

interface PotteryBitmap {
  canvas: HTMLCanvasElement;
  bx0: number;
  by0: number;
}
const potteryBitmapCache = new Map<string, PotteryBitmap>();

/**
 * 도자기 몸통을 오프스크린 ImageData 로 직접 렌더링한다.
 *  · 각 y 의 반지름 r(y) 와 기울기 r'(y) 로 회전체 표면 법선 (nx, ny, nz) 를 픽셀마다 계산
 *  · 왼쪽 위 따뜻한 주광(diffuse + soft specular + subsurface clay warmth) · 오른쪽 림 라이트
 *  · 미세한 점토·유약 노이즈(법선 흔들림 + 알베도 반점) · 입 안쪽 깊은 3D 음영 · 굽 아래 AO
 *  · 2D 외곽선(stroke)·딱딱한 수평선 없이 부드러운 실루엣 알파로 끝난다
 */
function buildPotteryBitmap(data: ArtistPotteryData, size: number, wheelOk: boolean, firedOn: boolean): PotteryBitmap {
  const g = potteryGeom(data, size, wheelOk);
  const { cx, baseY, potH, topY, maxR, rimRy, baseRy, r0, rTop, rMax } = g;
  const clay = CLAY_BY_ID[data.clay] ?? Object.values(CLAY_BY_ID)[0];
  const glaze = GLAZE_BY_ID[data.glaze] ?? Object.values(GLAZE_BY_ID)[0];
  const clayD = hexRgb(clay.dark);
  const clayM = hexRgb(clay.mid);
  const clayL = hexRgb(clay.light);
  // 4차 개편(v2): 유약 배합(투톤·물들임)·가마 굽기 반전 팔레트
  const glaze2Def = GLAZE_BY_ID[data.glaze2 ?? data.glaze] ?? glaze;
  const glazeStyle = data.glazeStyle ?? 'solid';
  const v2Pot = data.glazeStyle !== undefined || data.glaze2 !== undefined;
  const firedDef = v2Pot && firedOn ? potteryFiredOf(data) : null;
  const ep = (p: { light: string; mid: string; dark: string }) => ({ light: hexRgb(p.light), mid: hexRgb(p.mid), dark: hexRgb(p.dark) });
  let palA = ep(glaze);
  let palB = ep(glaze2Def);
  if (firedDef) {
    palA = { light: hexRgb(firedDef.light), mid: hexRgb(firedDef.mid), dark: hexRgb(firedDef.dark) };
    palB = palA;
  } else if (v2Pot) {
    // 굽기 전 — 차분한 흙빛/파스텔 유약
    palA = ep(unfiredGlazePalette(glaze.light, glaze.mid, glaze.dark));
    palB = ep(unfiredGlazePalette(glaze2Def.light, glaze2Def.mid, glaze2Def.dark));
  }
  const lerpTri = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
  const palAt = (t: number): { light: [number, number, number]; mid: [number, number, number]; dark: [number, number, number] } => {
    if (!v2Pot || glazeStyle === 'solid') return palA;
    const k = Math.max(0, Math.min(1, t));
    if (glazeStyle === 'twotone') return k >= 0.5 ? palB : palA;
    return { light: lerpTri(palA.light, palB.light, k), mid: lerpTri(palA.mid, palB.mid, k), dark: lerpTri(palA.dark, palB.dark, k) };
  };
  const topPal = palAt(1);
  const glaD = topPal.dark;
  const glaM = topPal.mid;
  const glaL = topPal.light;

  const ringPeriod = size * 0.06;
  const ringK = (2 * Math.PI) / ringPeriod;
  const radiusAt = (y: number): number => {
    let r: number;
    if (y <= baseY) {
      const t = (y - topY) / potH;
      r = maxR * potteryHalfWidth(data.form, data.belly, data.rim, t);
    } else {
      const u = (y - baseY) / baseRy;
      if (u >= 1) return 0;
      r = r0 * Math.sqrt(Math.max(0, 1 - u * u));
    }
    if (r <= 0) return 0;
    // 손으로 물레를 올린 잔잔한 결(부드러운 원형 띠)
    return r * (1 + 0.0013 * Math.sin(y * ringK + 0.7));
  };

  const pad = 2;
  const bx0 = Math.floor(cx - rMax * 1.03) - pad;
  const bx1 = Math.ceil(cx + rMax * 1.03) + pad;
  const by0 = Math.floor(topY - rimRy) - pad;
  const by1 = Math.ceil(baseY + baseRy) + pad;
  const bw = Math.max(1, bx1 - bx0);
  const bh = Math.max(1, by1 - by0);

  const canvas = makeOffscreen(bw, bh);
  const octx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!octx) return { canvas, bx0, by0 };
  const img = octx.createImageData(bw, bh);
  const dat = img.data;

  // 행별 반지름을 미리 계산해 살짝 다듬는다 — 입 벌림/배 한계값의 꺾이는 지점도 매끈한 곡선으로
  let rRows = new Float32Array(bh);
  for (let py = 0; py < bh; py++) rRows[py] = radiusAt(by0 + py + 0.5);
  for (let pass = 0; pass < 4; pass++) {
    const next = new Float32Array(bh);
    for (let py = 0; py < bh; py++) {
      let sum = 0;
      let wsum = 0;
      for (let k = -10; k <= 10; k++) {
        const j = py + k;
        if (j < 0 || j >= bh) continue;
        const wk = 11 - Math.abs(k); // 삼각 가중(약한 가우시안)
        sum += rRows[j] * wk;
        wsum += wk;
      }
      next[py] = sum / Math.max(1, wsum);
    }
    rRows = next;
  }

  // 미세 노이즈 두 겹 — 점토 알갱이(고주파) · 유약/손결 얼룩(저주파). 시드 고정이라 매 프레임 동일.
  const seed = 4201 + Math.round(size) + data.form.length * 37 + data.clay.length * 11 + data.glaze.length * 5;
  const rnd = mulberry32(seed);
  const cell = Math.max(2.5, size * 0.012);
  const gw = Math.ceil(bw / cell) + 4;
  const gh = Math.ceil(bh / cell) + 4;
  const n1 = new Float32Array(gw * gh);
  const n2 = new Float32Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    n1[i] = rnd() * 2 - 1;
    n2[i] = rnd() * 2 - 1;
  }
  const cell2 = Math.max(6, size * 0.05);
  const gw2 = Math.ceil(bw / cell2) + 4;
  const gh2 = Math.ceil(bh / cell2) + 4;
  const n3 = new Float32Array(gw2 * gh2);
  for (let i = 0; i < gw2 * gh2; i++) n3[i] = rnd() * 2 - 1;

  // 빛 — 왼쪽 위 따뜻한 주광 · 오른쪽 림 라이트
  const KX = -0.50;
  const KY = -0.60;
  const KZ = 0.62;
  const HX = -0.278;
  const HY = -0.334;
  const HZ = 0.901;
  // 오른쪽 뒤에서 비스듬히 드는 림 라이트(뒷광) — 실루엣 오른쪽 가장자리만 밝게 훑는다
  const RX = 0.854;
  const RY = -0.241;
  const RZ = -0.46;

  // 밝기 L(≈0.15 어두운 그늘 ~ 0.95 밝은 면)을 팔레트 dark → mid → light 로 매핑
  const mixPal = (out: Float32Array, d: [number, number, number], m: [number, number, number], l: [number, number, number], L: number): void => {
    const t = Math.max(0, Math.min(1, (L - 0.1) / 0.86));
    let a: [number, number, number];
    let b: [number, number, number];
    let k: number;
    if (t < 0.5) {
      a = d;
      b = m;
      k = t / 0.5;
    } else {
      a = m;
      b = l;
      k = (t - 0.5) / 0.5;
    }
    out[0] = a[0] + (b[0] - a[0]) * k;
    out[1] = a[1] + (b[1] - a[1]) * k;
    out[2] = a[2] + (b[2] - a[2]) * k;
  };
  const col = new Float32Array(3);

  // 문양 — 별·하트·점은 '펼친 곡면(호 길이)' 좌표계에 미리 그려 마스크로 둔다.
  //  렌더링 때 픽셀의 원통 경위(φ)를 호 길이로 바꿔 샘플 → 문양이 곡면을 감아 돌며 가장자리로 갈수록 둥글게 압축된다.
  //  줄무늬(가로 띠 3줄)는 픽셀마다 띠 높이를 직접 계산한다.
  const patOn = data.pattern !== 'none';
  const patMidY = topY + potH * 0.5;
  let patMask: Float32Array | null = null;
  if (data.pattern === 'star' || data.pattern === 'heart' || data.pattern === 'dots') {
    const mc = makeOffscreen(bw, bh);
    const mctx = mc.getContext('2d') as CanvasRenderingContext2D | null;
    if (mctx) {
      mctx.fillStyle = '#FFFFFF';
      const ox = cx - bx0;
      const oy = patMidY - by0;
      if (data.pattern === 'dots') {
        for (let rI = 0; rI < 2; rI++) {
          const tt = 0.4 + rI * 0.24;
          const yy = topY + potH * (1 - tt);
          const rr = maxR * potteryHalfWidth(data.form, data.belly, data.rim, tt);
          for (let i = -2; i <= 2; i++) {
            const ang = Math.PI / 2 - i * 0.36;
            mctx.beginPath();
            mctx.arc(ox + rr * Math.cos(ang), yy - by0 + rr * 0.16 * Math.sin(ang), size * 0.019, 0, Math.PI * 2);
            mctx.fill();
          }
        }
      } else if (data.pattern === 'star') {
        for (const [dx2, dy2, rr2] of [
          [-0.1, -0.03, 0.047],
          [0.09, 0.04, 0.038],
          [0.0, 0.11, 0.032],
        ] as const) {
          starPath(mctx, ox + dx2 * size, oy + dy2 * size, 5, rr2 * size, rr2 * size * 0.45);
          mctx.fill();
        }
      } else {
        for (const [dx2, dy2, rr2] of [
          [-0.08, -0.01, 0.052],
          [0.09, 0.07, 0.04],
        ] as const) {
          heartPath(mctx, ox + dx2 * size, oy + dy2 * size, rr2 * size);
          mctx.fill();
        }
      }
      const md = mctx.getImageData(0, 0, bw, bh).data;
      patMask = new Float32Array(bw * bh);
      for (let i = 0; i < bw * bh; i++) patMask[i] = md[i * 4 + 3] / 255;
    }
  }
  // 문양 색 — 유약 표면 아래 들어간 안료 (가마 반전 색의 accent / 굽기 전 유약 밝은 톤)
  let patR = 255;
  let patG = 255;
  let patB = 255;
  if (patOn) {
    const baseCol = firedDef
      ? cssColorRgb(firedDef.accent)
      : v2Pot
        ? cssColorRgb(unfiredGlazePalette(glaze.light, glaze.mid, glaze.dark).light)
        : cssColorRgb(glaze.light);
    const wMix = firedDef ? 0.3 : v2Pot ? 0.72 : 0.55;
    patR = baseCol[0] + (255 - baseCol[0]) * wMix;
    patG = baseCol[1] + (255 - baseCol[1]) * wMix;
    patB = baseCol[2] + (255 - baseCol[2]) * wMix;
  }
  const PAT_LINE_T = [0.36, 0.52, 0.68] as const;

  // 1) 몸통 — y 행마다 반지름·기울기 계산 후 픽셀별 법선 셰이딩
  for (let py = 0; py < bh; py++) {
    const y = by0 + py + 0.5;
    if (y < topY) continue;
    const r = rRows[py];
    if (r <= 0.01) continue;
    const rp = ((rRows[Math.min(bh - 1, py + 1)] ?? 0) - (rRows[Math.max(0, py - 1)] ?? 0)) * 0.5; // dr/dy (화면 y 아래 양수)
    const rowOff = py * bw * 4;
    // 4차 개편 — 높이에 따른 유약 색 (투톤·물들임)
    const rowPal = v2Pot ? palAt((y - topY) / potH) : null;
    const glaDr = rowPal ? rowPal.dark : glaD;
    const glaMr = rowPal ? rowPal.mid : glaM;
    const glaLr = rowPal ? rowPal.light : glaL;
    for (let px = 0; px < bw; px++) {
      const xo = bx0 + px + 0.5 - cx;
      const ax = Math.abs(xo);
      if (ax >= r + 0.75) continue;
      const cov = Math.max(0, Math.min(1, r - ax + 0.5));
      if (cov <= 0.003) continue;
      const q = Math.max(-1, Math.min(1, xo / r));
      const sinP = q;
      const cosP = Math.sqrt(Math.max(0, 1 - q * q));

      // 노이즈 보간 + 기울기 (법선 흔들림)
      const fx1 = px / cell + 1;
      const fy1 = py / cell + 1;
      const ix = fx1 | 0;
      const iy = fy1 | 0;
      const tx = fx1 - ix;
      const ty = fy1 - iy;
      const i00 = iy * gw + ix;
      const a00 = n1[i00];
      const a10 = n1[i00 + 1];
      const a01 = n1[i00 + gw];
      const a11 = n1[i00 + gw + 1];
      const v1 = a00 + (a10 - a00) * tx + (a01 - a00) * ty + (a00 - a10 - a01 + a11) * tx * ty;
      const d1x = (a10 - a00) * (1 - ty) + (a11 - a01) * ty;
      const d1y = (a01 - a00) * (1 - tx) + (a11 - a10) * tx;

      const b00 = n2[i00];
      const b10 = n2[i00 + 1];
      const b01 = n2[i00 + gw];
      const b11 = n2[i00 + gw + 1];
      const v2 = b00 + (b10 - b00) * tx + (b01 - b00) * ty + (b00 - b10 - b01 + b11) * tx * ty;
      const d2x = (b10 - b00) * (1 - ty) + (b11 - b01) * ty;
      const d2y = (b01 - b00) * (1 - tx) + (b11 - b10) * tx;

      const fx3 = px / cell2 + 1;
      const fy3 = py / cell2 + 1;
      const ix3 = fx3 | 0;
      const iy3 = fy3 | 0;
      const tx3 = fx3 - ix3;
      const ty3 = fy3 - iy3;
      const i3 = iy3 * gw2 + ix3;
      const c00 = n3[i3];
      const c10 = n3[i3 + 1];
      const c01 = n3[i3 + gw2];
      const c11 = n3[i3 + gw2 + 1];
      const v3 = c00 + (c10 - c00) * tx3 + (c01 - c00) * ty3 + (c00 - c10 - c01 + c11) * tx3 * ty3;

      // 유약/흙 경계 — 굽(아래 8.5%)은 유약 없이 흙색, 경계는 손으로 만든 듯 부드럽게 물결
      const yB = baseY - potH * 0.085 + potH * 0.012 * Math.sin(q * 2.1 + 0.9) + potH * 0.004 * Math.sin(q * 4.9 + 0.4);
      let gMix = Math.max(0, Math.min(1, (yB + 2 - y) / 4));
      if (y > baseY) gMix = 0;
      const clayK = 1 - gMix;

      // 법선 — 회전체 표면 (sinφ, −r′, cosφ) + 미세 굴곡
      const bump = 0.035 + clayK * 0.13; // 점토(굽)는 거칠게, 유약은 매끈하게
      let nx = sinP + d1x * bump + d2x * bump * 0.45;
      let ny = -rp + d1y * bump + d2y * bump * 0.45;
      let nz = cosP;
      const nl = 1 / Math.max(0.0001, Math.sqrt(nx * nx + ny * ny + nz * nz));
      nx *= nl;
      ny *= nl;
      nz *= nl;

      const ndl = nx * KX + ny * KY + nz * KZ;
      // 유약은 또렷한 명암 경계, 흙(굽)은 부드럽게 감싸는 wrap 확산
      const wrapK = 0.14 + clayK * 0.24;
      const wrap = Math.max(0, (ndl + wrapK) / (1 + wrapK));
      const diff = Math.pow(wrap, 1.22 + clayK * 0.2);
      const ndh = Math.max(0, nx * HX + ny * HY + nz * HZ);
      // 유약 광택 — 좁고 또렷한 하이라이트 + 넓게 퍼지는 사틴 광 (점토 굽은 은은하게)
      const spec = (Math.pow(ndh, 46) * 0.52 + Math.pow(ndh, 9) * 0.11) * gMix + (Math.pow(ndh, 7) * 0.05 + Math.pow(ndh, 24) * 0.03) * clayK;
      const ndr = Math.max(0, nx * RX + ny * RY + nz * RZ);
      const rimL = Math.pow(ndr, 3.0) * (0.4 * gMix + 0.18 * clayK);

      // 주변광(위쪽 하늘빛) + 왼쪽 위 따뜻한 주광 — 그늘 0.12 ~ 주광 0.94 (밝은 팔레트도 하이라이트가 날아가지 않게 여유를 둔다)
      const amb = 0.125 + 0.05 * -ny + 0.03 * nz;
      let L = amb + diff * 0.78;
      // 물레 결(잔잔한 가로 띠) — 손으로 올린 도자기 표면의 미세한 굴곡
      const ringW = Math.sin(y * ringK + 0.7) * 0.6 + Math.sin(y * ringK * 2.3 + 1.9) * 0.4;
      L += ringW * (0.022 * gMix + 0.036 * clayK);
      // 유약·점토 얼룩과 미세 알갱이
      L += v3 * 0.055 * gMix + v3 * 0.08 * clayK;
      L += v1 * 0.028 + v2 * 0.018;
      // 굽(점토)의 고운 모래 알갱이 반점
      if (clayK > 0.45) L += clayK * (v1 > 0.62 ? -(v1 - 0.62) * 0.22 : v1 < -0.66 ? (-v1 - 0.66) * 0.18 : 0);
      L = Math.min(L, 1.02);
      // 실루엣에 가까운 가장자리(grazing) — 곡면이 급격히 꺾여 그늘진다
      const graze = 1 - nz;
      L -= graze * graze * 0.16;
      // 유약 끝단 두께 그늘 + 유약이 고인 밝은 띠
      if (gMix > 0.01) {
        const db = Math.exp(-Math.pow((y - yB - potH * 0.02) / (potH * 0.024), 2)) * 0.16;
        const pool = Math.exp(-Math.pow((y - yB + potH * 0.035) / (potH * 0.03), 2)) * 0.05;
        L = L - db * gMix + pool * gMix;
      }
      // 입술 바로 아래 그늘 · 굽 접지 AO
      const underLip = Math.exp(-Math.max(0, y - topY) / (potH * 0.055)) * 0.15;
      const ft = Math.max(0, Math.min(1, (y - (baseY - potH * 0.075)) / (potH * 0.075 + baseRy)));
      const ao = (1 - 0.42 * Math.pow(ft, 1.5)) * (1 - underLip) * (0.8 + 0.2 * Math.pow(Math.max(0, nz), 0.45));

      mixPal(col, [clayD[0], clayD[1], clayD[2]], [clayM[0], clayM[1], clayM[2]], [clayL[0], clayL[1], clayL[2]], L);
      let cr = col[0];
      let cg = col[1];
      let cb = col[2];
      if (gMix > 0.001) {
        mixPal(col, [glaDr[0], glaDr[1], glaDr[2]], [glaMr[0], glaMr[1], glaMr[2]], [glaLr[0], glaLr[1], glaLr[2]], L);
        cr = cr + (col[0] - cr) * gMix;
        cg = cg + (col[1] - cg) * gMix;
        cb = cb + (col[2] - cb) * gMix;
      }
      // 문양 — 유약 아래 들어간 안료. 곡면 호 길이로 마스크를 샘플해 둥글게 휘고, 같은 빛(L)을 받아 음영·광택이 어우러진다
      if (patOn && gMix > 0.25) {
        let pv = 0;
        if (data.pattern === 'line') {
          const hw = Math.max(1.0, size * 0.011);
          for (let k = 0; k < PAT_LINE_T.length; k++) {
            const tt = PAT_LINE_T[k];
            const yy = topY + potH * (1 - tt);
            const rr = maxR * potteryHalfWidth(data.form, data.belly, data.rim, tt);
            const yc = yy + rr * 0.16 * cosP;
            const cov = Math.max(0, Math.min(1, hw + 0.5 - Math.abs(y - yc)));
            if (cov > pv) pv = cov;
          }
        } else if (patMask) {
          const phi = Math.asin(q);
          const mx = cx - bx0 + phi * r;
          if (mx >= 0 && mx < bw - 1) {
            const mi = mx | 0;
            const mf = mx - mi;
            const mi0 = py * bw + mi;
            pv = patMask[mi0] * (1 - mf) + patMask[mi0 + 1] * mf;
          }
        }
        if (pv > 0.004) {
          const pk = Math.min(1, pv) * gMix;
          // 안료 고유 밝기 × 표면 조명 — 그늘진 곳의 별은 어둡고, 빛 받는 곳은 밝다
          const sh = 0.58 + 0.5 * Math.min(1, L * 1.06);
          cr += (patR * sh - cr) * pk;
          cg += (patG * sh - cg) * pk;
          cb += (patB * sh - cb) * pk;
        }
      }
      // 그늘의 깊이 — 밝은 팔레트(백토·크림 유약)도 입체가 살도록 깊은 그늘을 한 겹 더 눌러 준다
      const depth = 0.72 + 0.28 * Math.min(1, Math.max(0, L) / 0.72);
      cr *= depth;
      cg *= depth;
      cb *= depth;
      // 가마 반전 — 반짝이는 별가루 글리터 (은하수·무지개 유약)
      if (firedDef?.glitter && gMix > 0.3 && v2 > 0.58) {
        const gl = (v2 - 0.58) * 1.6 * gMix;
        cr += (255 - cr) * gl;
        cg += (246 - cg) * gl;
        cb += (255 - cb) * gl;
      }
      // subsurface clay warmth — 명암 경계(터미네이터) 언저리에서 흙이 붉게 달아오른다
      const sss = Math.pow(1 - Math.max(0, Math.min(1, ndl)), 2.2) * (0.3 + 0.7 * nz) * (0.16 * gMix + 0.34 * clayK);
      cr += 52 * sss;
      cg += 20 * sss;
      cb += 6 * sss;
      // 유약 반사광(스페큘러) — 남은 밝기 여유에 비례해 더해 하얗게 날아가지 않는다 · 오른쪽 림 라이트 · 아래 접지 반사광
      const sk = Math.min(1, spec * 1.8);
      cr += (255 - cr) * sk;
      cg += (251 - cg) * sk;
      cb += (240 - cb) * sk;
      const rl = rimL * 255;
      cr += rl * 0.94;
      cg += rl * 0.88;
      cb += rl * 0.78;
      const bn = Math.max(0, ny) * 30;
      cr += bn * 1.0;
      cg += bn * 0.62;
      cb += bn * 0.3;
      cr *= ao;
      cg *= ao;
      cb *= ao;

      const idx = rowOff + px * 4;
      dat[idx] = Math.max(0, Math.min(255, cr));
      dat[idx + 1] = Math.max(0, Math.min(255, cg));
      dat[idx + 2] = Math.max(0, Math.min(255, cb));
      dat[idx + 3] = cov * 255;
    }
  }

  // 2) 입 — 입술(립) 링과 입 안쪽 깊은 3D 음영 (뒤쪽 호는 topY 위로 올라온다)
  const ey0 = Math.max(0, Math.floor(topY - rimRy - 2) - by0);
  const ey1 = Math.min(bh - 1, Math.ceil(topY + rimRy + 2) - by0);
  const ex0 = Math.max(0, Math.floor(cx - rTop - 2) - bx0);
  const ex1 = Math.min(bw - 1, Math.ceil(cx + rTop + 2) - bx0);
  for (let py = ey0; py <= ey1; py++) {
    const y = by0 + py + 0.5;
    const vy = (y - topY) / rimRy;
    for (let px = ex0; px <= ex1; px++) {
      const xo = bx0 + px + 0.5 - cx;
      const ux = xo / rTop;
      const d = Math.sqrt(ux * ux + vy * vy);
      if (d > 1.06) continue;
      // 입술·안쪽 미세 결 (몸통 노이즈와 같은 격자)
      const nfx = px / cell + 1;
      const nfy = py / cell + 1;
      const nix = nfx | 0;
      const niy = nfy | 0;
      const ntx = nfx - nix;
      const nty = nfy - niy;
      const ni = niy * gw + nix;
      const v1 = n1[ni] + (n1[ni + 1] - n1[ni]) * ntx + (n1[ni + gw] - n1[ni]) * nty + (n1[ni] - n1[ni + 1] - n1[ni + gw] + n1[ni + gw + 1]) * ntx * nty;
      const gx = ux / rTop;
      const gy = vy / rimRy;
      const gl = Math.sqrt(gx * gx + gy * gy) || 1e-6;
      const sd = (1 - d) / gl; // 타원 테두리까지 부호 있는 거리(px)
      const a = Math.max(0, Math.min(1, sd + 0.5));
      if (a <= 0.003) continue;
      const dv = Math.max(1e-4, d);
      const rux = ux / dv;
      const rvy = vy / dv;
      let cr: number;
      let cg: number;
      let cb: number;
      if (d >= 0.84) {
        // 입술 링 — 둘레를 따라 갈수록 밝고, 왼쪽 위 주광·오른쪽 림 라이트
        const ringT = (d - 0.84) / 0.16; // 0 안쪽 끝 ~ 1 바깥 끝
        const tilt = (ringT - 0.48) * 2;
        let nx = rux * 0.52 * tilt;
        let ny = rvy * 0.3 * tilt - 0.55;
        let nz = 0.8;
        const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= nl;
        ny *= nl;
        nz *= nl;
        const ndl = nx * KX + ny * KY + nz * KZ;
        const diff = Math.pow(Math.max(0, (ndl + 0.3) / 1.3), 1.2);
        const ndh = Math.max(0, nx * HX + ny * HY + nz * HZ);
        const spec = Math.pow(ndh, 46) * 0.5 + Math.pow(ndh, 10) * 0.12;
        const ndr = Math.max(0, nx * RX + ny * RY + nz * RZ);
        const rimL2 = Math.pow(ndr, 3.0) * 0.28;
        let L = 0.30 + diff * 0.64;
        // 입술 안쪽·바깥쪽 끝의 둥근 단면 그늘
        if (ringT < 0.16) L *= 0.48 + (ringT / 0.16) * 0.52;
        if (ringT > 0.84) L *= 1.0 - ((ringT - 0.84) / 0.16) * 0.34;
        L += v1 * 0.025;
        mixPal(col, [glaD[0], glaD[1], glaD[2]], [glaM[0], glaM[1], glaM[2]], [glaL[0], glaL[1], glaL[2]], L);
        const sk2 = Math.min(1, spec * 1.8 + rimL2 * 0.5);
        cr = col[0] + (255 - col[0]) * sk2;
        cg = col[1] + (251 - col[1]) * sk2;
        cb = col[2] + (238 - col[2]) * sk2;
      } else {
        // 입 안쪽 — 뒤(위)는 깊은 그늘, 앞(아래) 안벽은 주광을 받아 밝고 따뜻하다
        const tIn = Math.max(0, Math.min(1, (vy + 0.84) / 1.68));
        const k = Math.pow(tIn, 1.5);
        const deepR = glaD[0] * 0.24;
        const deepG = glaD[1] * 0.21;
        const deepB = glaD[2] * 0.2;
        const frontR = glaM[0] + (glaL[0] - glaM[0]) * 0.42;
        const frontG = glaM[1] + (glaL[1] - glaM[1]) * 0.42;
        const frontB = glaM[2] + (glaL[2] - glaM[2]) * 0.42;
        let m = k;
        // 왼쪽 위 주광이 닿는 왼쪽 안벽은 조금 밝고, 오른쪽 안벽에는 반사광이 스민다
        m = Math.min(1, m + (0.06 - ux * 0.05) * (1 - tIn * 0.4) + Math.max(0, ux) * 0.07 * (1 - tIn * 0.5));
        cr = deepR + (frontR - deepR) * m;
        cg = deepG + (frontG - deepG) * m;
        cb = deepB + (frontB - deepB) * m;
        // 입술 안쪽 끝 바로 아래의 접촉 그늘
        const ringSh = Math.max(0, (0.89 - d) / 0.05);
        if (ringSh > 0 && ringSh < 1) {
          const kk = 1 - 0.45 * ringSh;
          cr *= kk;
          cg *= kk;
          cb *= kk;
        }
        // 바닥(아래쪽) 안벽에 고인 빛
        const bounce2 = Math.pow(tIn, 4) * 0.1;
        cr += bounce2 * 60;
        cg += bounce2 * 40;
        cb += bounce2 * 20;
        cr += v1 * 4;
        cg += v1 * 4;
        cb += v1 * 4;
      }
      const idx = (py * bw + px) * 4;
      const da = dat[idx + 3] / 255;
      const oa = a + da * (1 - a);
      if (oa > 0.001) {
        dat[idx] = (cr * a + dat[idx] * da * (1 - a)) / oa;
        dat[idx + 1] = (cg * a + dat[idx + 1] * da * (1 - a)) / oa;
        dat[idx + 2] = (cb * a + dat[idx + 2] * da * (1 - a)) / oa;
        dat[idx + 3] = oa * 255;
      }
    }
  }

  octx.putImageData(img, 0, 0);
  return { canvas, bx0, by0 };
}

function getPotteryBitmap(data: ArtistPotteryData, size: number, wheelOk: boolean, firedOn: boolean): PotteryBitmap {
  const key = `${data.form}|${data.clay}|${data.glaze}|${data.glaze2 ?? ''}|${data.glazeStyle ?? ''}|${data.pattern}|${firedOn ? 1 : 0}|${data.height.toFixed(3)}|${data.belly.toFixed(3)}|${data.rim.toFixed(3)}|${Math.round(size)}|${wheelOk ? 1 : 0}`;
  const hit = potteryBitmapCache.get(key);
  if (hit) return hit;
  const bmp = buildPotteryBitmap(data, size, wheelOk, firedOn);
  if (potteryBitmapCache.size > 12) {
    const first = potteryBitmapCache.keys().next().value;
    if (first !== undefined) potteryBitmapCache.delete(first);
  }
  potteryBitmapCache.set(key, bmp);
  return bmp;
}

/**
 * 물레 도자기 한 점을 (x,y,size) 정사각 박스에 그린다.
 *  · 3D 클레이 물레 회전판 에셋(접지 그림자 포함) 위에
 *  · 픽셀 단위 법선 셰이딩으로 직접 렌더링한 3D 점토·유약 몸통(2D 외곽선·수평선 없음)을 올린다
 *  · 문양은 몸통 비트맵 안에서 곡면을 감는 좌표·같은 조명으로 함께 그려 진짜 유약 아래 안료처럼 보인다
 *  · 사인 도장
 */
export function drawPottery(
  ctx: CanvasRenderingContext2D,
  data: ArtistPotteryData,
  seal: ArtistSealId | null,
  sealColor: string,
  x: number,
  y: number,
  size: number,
  opts: { bg?: boolean; firedOn?: boolean; wheel?: boolean } = {},
): void {
  const v2Pot = data.glazeStyle !== undefined || data.glaze2 !== undefined;
  const firedOn = opts.firedOn ?? v2Pot;
  const drawWheel = opts.wheel !== false;
  const wheelOk = drawWheel && hasImage(POTTERY_WHEEL_ASSET);
  const { cx, baseY, baseRy, r0 } = potteryGeom(data, size, wheelOk);

  ctx.save();

  // 1) 배경 — 넓은 크림 원판 대신 부드럽게 퍼지는 따뜻한 빛망울 (사각 박스 배경 없음)
  if (opts.bg !== false) {
    const cyg = y + size * 0.5;
    const glow = ctx.createRadialGradient(cx, cyg, size * 0.02, cx, cyg, size * 0.5);
    glow.addColorStop(0, 'rgba(255, 252, 244, 0.92)');
    glow.addColorStop(0.5, 'rgba(255, 250, 240, 0.68)');
    glow.addColorStop(0.78, 'rgba(255, 247, 235, 0.2)');
    glow.addColorStop(1, 'rgba(255, 247, 235, 0)');
    ctx.beginPath();
    ctx.arc(cx, cyg, size * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
  }

  // 2) 3D 물레 회전판 (접지 그림자 포함 에셋) — 가로세로를 눌러 도자기 입 호와 같은 시점으로
  const wheelFaceY = baseY + size * 0.012;
  if (drawWheel) {
    if (wheelOk) {
      const img = getImage(POTTERY_WHEEL_ASSET) as HTMLImageElement;
      const ar = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : 0.7626;
      const ww = size * 0.88;
      const wh = ww * ar * 0.56;
      const wx = cx - WHEEL_FACE.cx * ww;
      const wy = wheelFaceY - WHEEL_FACE.cy * wh;
      ctx.drawImage(img, wx, wy, ww, wh);
    } else {
      // 에셋이 없을 때의 벡터 대체 물레판
      ctx.beginPath();
      ctx.ellipse(cx, wheelFaceY, size * 0.36, size * 0.075, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#D9C8B4';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, wheelFaceY, size * 0.28, size * 0.05, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#EFE2D0';
      ctx.fill();
    }
  }

  // 3) 접지 그림자 — 도자기 굽과 물레/받침대 윗면 사이의 진한 접촉 그늘 + 바닥으로 퍼지는 부드러운 그림자
  //  주광이 왼쪽 위라 그림자는 오른쪽 아래로 살짝 쏠린다.
  //  (a) 넓게 퍼지는 그림자
  ctx.save();
  ctx.translate(cx + r0 * 0.12, baseY + baseRy * 0.55);
  ctx.scale(1, 0.3);
  const shR = r0 * 1.78;
  const sh = ctx.createRadialGradient(0, 0, r0 * 0.45, 0, 0, shR);
  sh.addColorStop(0, 'rgba(44, 27, 12, 0.46)');
  sh.addColorStop(0.55, 'rgba(44, 27, 12, 0.2)');
  sh.addColorStop(1, 'rgba(44, 27, 12, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.arc(0, 0, shR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  //  (b) 굽 바로 아래 진하고 좁은 접촉 그늘 (도자기가 바닥에 딱 닿아 있다는 느낌)
  ctx.save();
  ctx.translate(cx, baseY + baseRy * 0.42);
  ctx.scale(1, 0.26);
  const csR0 = r0 * 0.7;
  const csR1 = r0 * 1.46;
  const cs = ctx.createRadialGradient(0, 0, csR0, 0, 0, csR1);
  cs.addColorStop(0, 'rgba(30, 17, 7, 0.82)');
  cs.addColorStop(0.58, 'rgba(34, 20, 8, 0.44)');
  cs.addColorStop(1, 'rgba(40, 24, 10, 0)');
  ctx.fillStyle = cs;
  ctx.beginPath();
  ctx.arc(0, 0, csR1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4) 3D 법선 셰이딩 몸통 + 문양 (오프스크린 ImageData → 캐시)
  const bmp = getPotteryBitmap(data, size, wheelOk, firedOn);
  ctx.drawImage(bmp.canvas, x + bmp.bx0, y + bmp.by0);

  // 5) 사인 도장
  if (seal) {
    const r = Math.max(8, size * 0.068);
    drawArtistSealShape(ctx, seal, x + size * 0.88, y + size * 0.88, r, artistColorHex(sealColor));
  }
  ctx.restore();
}

// ══════════════════════════════════════════════════════════════
// 4차 개편 — 회화 v2: 3D 클레이 스텐실 마스크에 섞은 물감·질감을 입히고, 입체 파츠를 올린다
// ══════════════════════════════════════════════════════════════
const stencilTintCache = new Map<string, HTMLCanvasElement>();

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 스텐실 모양 하나를 섞은 물감 색·질감으로 물들인 캔버스 (3D 클레이 음영 유지) */
export function getStencilTintedCanvas(st: Pick<ArtistStencil, 'shape' | 'a' | 'b' | 'mix' | 'texture'>): HTMLCanvasElement | null {
  const def = STENCIL_BY_ID[st.shape];
  if (!def || !hasImage(def.asset)) return null;
  const key = `${st.shape}|${st.a}|${st.b}|${st.mix}|${st.texture}`;
  const hit = stencilTintCache.get(key);
  if (hit) return hit;
  const img = getImage(def.asset) as HTMLImageElement;
  const w = img.naturalWidth || img.width || 300;
  const h = img.naturalHeight || img.height || 300;
  const c = makeOffscreen(w, h);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const base = mixPigmentHex(st.a, st.b, st.mix);
  // 1) 모양 실루엣 그대로 물감 색 채우기
  ctx.drawImage(img, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // 2) 질감 — 스폰지 톡톡 / 물결 붓질 (실루엣 안에만)
  ctx.globalCompositeOperation = 'source-atop';
  const rnd = mulberry32(hashStr(key) % 100000);
  const mn = Math.min(w, h);
  if (st.texture === 'sponge') {
    const n = Math.round((w * h) / (mn * mn) * 95);
    for (let i = 0; i < n; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = mn * (0.035 + rnd() * 0.075);
      const light = rnd() > 0.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, light ? 'rgba(255, 252, 240, 0.34)' : 'rgba(40, 24, 12, 0.16)');
      g.addColorStop(1, light ? 'rgba(255, 252, 240, 0)' : 'rgba(40, 24, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 물결 붓질 — 살살 흐르는 곡선 띠 + 옅은 하이라이트
    const bands = 7;
    for (let b = 0; b < bands; b++) {
      const y0 = h * (0.12 + (b / (bands - 1)) * 0.76);
      const amp = h * 0.035;
      const ph = rnd() * Math.PI * 2;
      const light = b % 2 === 0;
      ctx.beginPath();
      for (let x = -10; x <= w + 10; x += 8) {
        const y = y0 + Math.sin((x / w) * Math.PI * 4 + ph) * amp;
        if (x === -10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = light ? 'rgba(255, 250, 236, 0.42)' : 'rgba(38, 22, 12, 0.16)';
      ctx.lineWidth = h * (light ? 0.05 : 0.035);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    // 붓 끝 톡톡 — 표면에 남는 결
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = mn * (0.015 + rnd() * 0.03);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 2.2, r * 0.8, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255, 250, 236, 0.3)' : 'rgba(40, 24, 12, 0.12)';
      ctx.fill();
    }
  }
  // 3) 원래 3D 클레이 음영을 곱해 입체감 유지
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.5;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.globalAlpha = 1;
  // 4) 위쪽 하이라이트 — 스텐실 표면의 말랑한 광택
  ctx.globalCompositeOperation = 'source-atop';
  const hl = ctx.createLinearGradient(0, 0, 0, h);
  hl.addColorStop(0, 'rgba(255, 255, 250, 0.22)');
  hl.addColorStop(0.45, 'rgba(255, 255, 250, 0)');
  hl.addColorStop(1, 'rgba(30, 16, 8, 0.12)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  if (stencilTintCache.size > 40) {
    const first = stencilTintCache.keys().next().value;
    if (first !== undefined) stencilTintCache.delete(first);
  }
  stencilTintCache.set(key, c);
  return c;
}

/**
 * 회화 v2 도화지 위 내용 — 스텐실(물감·질감) → 입체 클레이 파츠 → 사인 도장.
 *  불투명 캔버스(W×H)에 그려 돌려준다 (화면 미리보기·앨범 렌더 공용).
 */
export function renderArtistV2Canvas(
  payload: ArtistWorkPayload,
  W: number,
  H: number,
  opts: { paper?: boolean } = {},
): HTMLCanvasElement {
  const c = makeOffscreen(W, H);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (opts.paper !== false) ctx.drawImage(getArtistPaper(W, H), 0, 0, W, H);
  const stencils = payload.stencils ?? [];
  // 스텐실 — 놓은 순서대로. 겹치면 물감이 살짝 비쳐 섞여 보인다
  for (const st of stencils) {
    const tinted = getStencilTintedCanvas(st);
    const aspect = tinted ? tinted.width / Math.max(1, tinted.height) : 1.2;
    const h = st.size * H;
    const w = h * aspect;
    const cx = st.x * W;
    const cy = st.y * H;
    ctx.save();
    // 접지 느낌의 부드러운 그림자
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#3b2a1c';
    ctx.beginPath();
    ctx.ellipse(cx + w * 0.02, cy + h * 0.44, w * 0.42, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = st.filled ? 0.95 : 1;
    const clayDef = STENCIL_BY_ID[st.shape];
    if (!st.filled && clayDef && hasImage(clayDef.asset)) {
      // 아직 물감을 채우지 않은 스텐실 — 흰 3D 클레이 틀 그대로
      ctx.drawImage(getImage(clayDef.asset) as HTMLImageElement, cx - w / 2, cy - h / 2, w, h);
    } else if (tinted) {
      ctx.drawImage(tinted, cx - w / 2, cy - h / 2, w, h);
    } else {
      // 에셋이 없을 때의 단순 실루엣 대체
      ctx.fillStyle = st.filled ? mixPigmentHex(st.a, st.b, st.mix) : 'rgba(255,250,240,0.6)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.42, h * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // 입체 클레이 파츠
  const parts = payload.parts ?? [];
  for (const p of parts) {
    const def = CLAY_PART_BY_ID[p.id] ?? ARTIST_CLAY_PARTS[0];
    if (!hasImage(def.asset)) continue;
    const img = getImage(def.asset) as HTMLImageElement;
    const aspect = (img.naturalWidth || img.width || 1) / Math.max(1, img.naturalHeight || img.height || 1);
    const h = def.size * H;
    const w = h * aspect;
    const cx = p.x * W;
    const cy = p.y * H;
    ctx.save();
    ctx.shadowColor = 'rgba(45, 30, 18, 0.4)';
    ctx.shadowBlur = H * 0.02;
    ctx.shadowOffsetY = H * 0.012;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }
  // 사인 도장
  drawArtistSealInPaper(ctx, W, H, payload.seal, payload.sealColor ?? 'red');
  return c;
}

// ── 통합: 액자에 담긴 완성 그림을 (x,y,w,h) 박스에 그린다 ─────────────
export function renderArtistFramed(ctx: CanvasRenderingContext2D, payload: ArtistWorkPayload, x: number, y: number, w: number, h: number): void {
  const medium = artistMediumOf(payload);
  if (medium === 'wood' && payload.wood) {
    // 나무 조각 — 액자 안에 나무판을 끼워 완성
    const border = Math.min(w, h) * ARTIST_FRAME_RATIO;
    const ix = x + border;
    const iy = y + border;
    const iw = w - border * 2;
    const ih = h - border * 2;
    ctx.save();
    ctx.fillStyle = '#F4E8D3';
    ctx.fillRect(ix, iy, iw, ih);
    const size = Math.min(iw, ih) * 0.94;
    drawWoodCarving(ctx, payload.wood, payload.seal, payload.sealColor ?? 'red', ix + (iw - size) / 2, iy + (ih - size) / 2, size);
    ctx.restore();
    drawArtistFrameRing(ctx, x, y, w, h, border, payload.frame);
    return;
  }
  if (medium === 'pottery' && payload.pottery) {
    // 물레 도자기 — 동그란 크림 무대 위에 도자기 한 점 (액자 없음)
    const size = Math.min(w, h);
    drawPottery(ctx, payload.pottery, payload.seal, payload.sealColor ?? 'red', x + (w - size) / 2, y + (h - size) / 2, size, { bg: true });
    return;
  }
  const { w: W, h: H } = artistCanvasSize(payload.ratio);
  const border = Math.min(w, h) * ARTIST_FRAME_RATIO;
  const px = x + border;
  const py = y + border;
  const pw = w - border * 2;
  const ph = h - border * 2;
  if (isArtistV2(payload)) {
    // 4차 개편 — 스텐실 아트: 도화지 + 스텐실 물감 + 입체 파츠 + 사인 도장 + 액자
    const art = renderArtistV2Canvas(payload, W, H);
    ctx.drawImage(art, px, py, pw, ph);
    drawArtistFrameRing(ctx, x, y, w, h, border, payload.frame);
    return;
  }
  // 1) 도화지 + 밑그림 + 물감 레이어
  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  ctx.translate(px, py);
  ctx.scale(pw / W, ph / H);
  ctx.drawImage(getArtistPaper(W, H), 0, 0);
  const guide = getArtistGuideLayer(payload.topic, W, H);
  if (guide) ctx.drawImage(guide, 0, 0);
  if (payload.marks.length > 0) {
    ctx.drawImage(renderArtistPaintLayer(payload.marks, W, H), 0, 0);
  }
  drawArtistSealInPaper(ctx, W, H, payload.seal, payload.sealColor ?? 'red');
  ctx.restore();
  // 2) 액자 테두리
  drawArtistFrameRing(ctx, x, y, w, h, border, payload.frame);
}

/** 박스 안에 비율을 지켜 중앙 배치할 때의 프레임 사각형 */
export function artistFrameBox(ratio: string, x: number, y: number, w: number, h: number, padRatio = 0): { x: number; y: number; w: number; h: number } {
  const aspect = RATIO_BY_ID[ratio]?.aspect ?? 1;
  const bw = w * (1 - padRatio * 2);
  const bh = h * (1 - padRatio * 2);
  let fw: number;
  let fh: number;
  if (bw / bh > aspect) {
    fh = bh;
    fw = bh * aspect;
  } else {
    fw = bw;
    fh = bw / aspect;
  }
  return { x: x + (w - fw) / 2, y: y + (h - fh) / 2, w: fw, h: fh };
}

/** 앨범·결과·진열장 미리보기 — 부드러운 크림 원형 배경 위에 액자에 담긴 그림 */
export function renderArtistCanvas(payload: ArtistWorkPayload, size: number): HTMLCanvasElement {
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
  bg.addColorStop(1, '#F4EAD9');
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = '#E7D8C2';
  ctx.stroke();

  const box = artistFrameBox(payload.ratio, 0, 0, size, size, 0.085);
  renderArtistFramed(ctx, payload, box.x, box.y, box.w, box.h);
  return canvas;
}

export function renderArtistTransparentCanvas(payload: ArtistWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const box = artistFrameBox(payload.ratio, 0, 0, size, size, 0.03);
  renderArtistFramed(ctx, payload, box.x, box.y, box.w, box.h);
  return canvas;
}

export function renderArtistDataUrl(payload: ArtistWorkPayload, size: number): string {
  return renderArtistCanvas(payload, size).toDataURL('image/png');
}

/** 팔레트 색 견본 — 메모리 토큰·UI 공용 */
export const ARTIST_MEMORY_SWATCHES = ARTIST_COLORS.map((c) => c.hex);
