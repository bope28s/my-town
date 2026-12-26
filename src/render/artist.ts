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
  ARTIST_COLORS,
  ARTIST_LIMITS,
  ARTIST_WOOD_TONES,
  CLAY_BY_ID,
  GLAZE_BY_ID,
  RATIO_BY_ID,
  STAMP_BY_ID,
  WOOD_TONE_BY_ID,
  artistColorHex,
  artistMediumOf,
  potteryHalfWidth,
} from '../data/artist';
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

/**
 * 나무 조각 한 장을 (x,y,size) 정사각 박스에 그린다.
 *  · 나무판(결) 위에 모양 가이드 윤곽 → 조각칼로 끍은 자리(밝은 속살 + 그늘 홈)
 *  · 사인 도장은 오른쪽 아래 모서리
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
  ctx.save();
  // 나무판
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
  // 나무결 — 잔잔한 물결 선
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
  ctx.globalAlpha = 1;
  // 모양 가이드 (파인 윤곽)
  traceWoodShapePath(ctx, data.shape, x, y, size);
  ctx.fillStyle = hexMix(tone.light, tone.mid, 0.5);
  ctx.globalAlpha = 0.35;
  ctx.fill('nonzero');
  ctx.globalAlpha = 1;
  // 조각칼로 끍은 자리 — 모양 안쪽에만
  ctx.save();
  traceWoodShapePath(ctx, data.shape, x, y, size);
  ctx.clip('nonzero');
  const pale = hexMix(tone.light, '#FFF6E0', 0.72);
  for (const m of data.carve) {
    if (!m.pts || m.pts.length === 0) continue;
    const wpx = Math.max(2, m.size * size);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 홈 가장자리 그늘
    ctx.strokeStyle = hexMix(tone.dark, '#3A2414', 0.4);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = wpx + Math.max(1.5, size * 0.012);
    ctx.beginPath();
    m.pts.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(x + u * size, y + v * size) : ctx.lineTo(x + u * size, y + v * size)));
    if (m.pts.length === 1) ctx.lineTo(x + m.pts[0][0] * size + 0.01, y + m.pts[0][1] * size);
    ctx.stroke();
    // 파내어 드러난 밝은 속살
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pale;
    ctx.lineWidth = wpx * 0.82;
    ctx.stroke();
  }
  ctx.restore();
  // 모양 윤곽 선
  traceWoodShapePath(ctx, data.shape, x, y, size);
  ctx.strokeStyle = hexMix(tone.dark, '#3A2414', 0.45);
  ctx.globalAlpha = opts.showGuide === false ? 0.28 : 0.55;
  ctx.lineWidth = Math.max(1.4, size * 0.012);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // 나무판 테두리 하이라이트
  rrPath(ctx, x + size * 0.012, y + size * 0.012, size * 0.976, size * 0.976, size * 0.055);
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.35)';
  ctx.lineWidth = Math.max(1.2, size * 0.012);
  ctx.stroke();
  ctx.restore();
  // 사인 도장 (오른쪽 아래)
  if (seal) {
    const r = Math.max(8, size * 0.068);
    drawArtistSealShape(ctx, seal, x + size - r * 1.5, y + size - r * 1.5, r, artistColorHex(sealColor));
  }
  ctx.restore();
}

/**
 * 물레 도자기 한 점을 (x,y,size) 정사각 박스에 그린다.
 *  · 흙색 몸통 → 유약 색 겉칠(아래 굽은 흙색으로 남김) → 도자기 물레 결 → 문양 → 사인 도장
 */
export function drawPottery(
  ctx: CanvasRenderingContext2D,
  data: ArtistPotteryData,
  seal: ArtistSealId | null,
  sealColor: string,
  x: number,
  y: number,
  size: number,
  opts: { bg?: boolean } = {},
): void {
  const cx = x + size / 2;
  const baseY = y + size * 0.8;
  const potH = size * (0.33 + 0.34 * data.height);
  const topY = baseY - potH;
  const maxR = size * 0.3;
  const clay = CLAY_BY_ID[data.clay] ?? Object.values(CLAY_BY_ID)[0];
  const glaze = GLAZE_BY_ID[data.glaze] ?? Object.values(GLAZE_BY_ID)[0];
  const N = 48;
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = potteryHalfWidth(data.form, data.belly, data.rim, t);
    profile.push([cx + maxR * w, topY + potH * (1 - t)]);
  }
  const tracePot = () => {
    ctx.beginPath();
    ctx.moveTo(cx - maxR * potteryHalfWidth(data.form, data.belly, data.rim, 0), baseY);
    for (let i = 0; i <= N; i++) ctx.lineTo(cx - (profile[i][0] - cx), profile[i][1]);
    ctx.ellipse(cx, topY, profile[N][0] - cx, size * 0.035, 0, Math.PI, 0, true);
    for (let i = N; i >= 0; i--) ctx.lineTo(profile[i][0], profile[i][1]);
    ctx.closePath();
  };
  ctx.save();
  if (opts.bg !== false) {
    // 크림 원형 배경
    const bgGrad = ctx.createRadialGradient(cx, y + size * 0.4, size * 0.05, cx, y + size * 0.5, size * 0.5);
    bgGrad.addColorStop(0, '#FFFDF8');
    bgGrad.addColorStop(1, '#EFE6D6');
    ctx.beginPath();
    ctx.arc(cx, y + size / 2, size * 0.47, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    // 물레판
    ctx.beginPath();
    ctx.ellipse(cx, baseY + size * 0.02, size * 0.36, size * 0.075, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#D9C8B4';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, baseY + size * 0.02, size * 0.28, size * 0.05, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#EFE2D0';
    ctx.fill();
  }
  // 그림자
  ctx.beginPath();
  ctx.ellipse(cx, baseY + size * 0.01, size * 0.2, size * 0.035, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(70, 50, 30, 0.18)';
  ctx.fill();
  // 흙 몸통
  tracePot();
  const bodyGrad = ctx.createLinearGradient(cx - maxR, topY, cx + maxR, baseY);
  bodyGrad.addColorStop(0, clay.dark);
  bodyGrad.addColorStop(0.35, clay.light);
  bodyGrad.addColorStop(0.75, clay.mid);
  bodyGrad.addColorStop(1, clay.dark);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  // 유약 겉칠 — 물레 결 띠들을 남기고 굽(아래 8%)은 흙색
  ctx.save();
  tracePot();
  ctx.clip();
  const glazeTop = topY - size * 0.05;
  const gl = ctx.createLinearGradient(cx - maxR, topY, cx + maxR, baseY);
  gl.addColorStop(0, glaze.light);
  gl.addColorStop(0.45, glaze.mid);
  gl.addColorStop(1, glaze.dark);
  ctx.fillStyle = gl;
  ctx.globalAlpha = 0.94;
  ctx.fillRect(cx - maxR * 1.4, glazeTop, maxR * 2.8, potH * 0.9 + size * 0.05);
  ctx.globalAlpha = 1;
  // 물레 결 — 높이마다 잔잔한 가로 띠
  ctx.strokeStyle = 'rgba(255, 253, 248, 0.22)';
  ctx.lineWidth = Math.max(1, size * 0.008);
  for (let k = 1; k < 9; k++) {
    const gy = glazeTop + (potH * 0.9) * (k / 9) + size * 0.02;
    ctx.beginPath();
    ctx.moveTo(cx - maxR * 1.3, gy);
    ctx.quadraticCurveTo(cx, gy + size * 0.02, cx + maxR * 1.3, gy);
    ctx.stroke();
  }
  // 문양
  if (data.pattern !== 'none') {
    const patCol2 = hexMix(glaze.light, '#FFFFFF', 0.5);
    const midY = topY + potH * 0.5;
    if (data.pattern === 'line') {
      ctx.strokeStyle = patCol2;
      ctx.lineWidth = Math.max(1.6, size * 0.018);
      ctx.lineCap = 'round';
      for (const tt of [0.36, 0.52, 0.68]) {
        ctx.beginPath();
        const yy = topY + potH * (1 - tt);
        ctx.moveTo(cx - maxR, yy + size * 0.008);
        ctx.quadraticCurveTo(cx, yy - size * 0.03, cx + maxR, yy + size * 0.008);
        ctx.stroke();
      }
    } else if (data.pattern === 'dots') {
      ctx.fillStyle = patCol2;
      for (let r = 0; r < 2; r++) {
        const tt = 0.4 + r * 0.24;
        const yy = topY + potH * (1 - tt);
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(cx + i * size * 0.085, yy, size * 0.018, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (data.pattern === 'star') {
      for (const [dx, dy, rr] of [[-0.1, -0.03, 0.045], [0.09, 0.04, 0.036], [0.0, 0.11, 0.03]] as const) {
        starPath(ctx, cx + dx * size, midY + dy * size, 5, rr * size, rr * size * 0.45);
        ctx.fillStyle = patCol2;
        ctx.fill();
      }
    } else if (data.pattern === 'heart') {
      for (const [dx, dy, rr] of [[-0.08, -0.01, 0.05], [0.09, 0.07, 0.038]] as const) {
        heartPath(ctx, cx + dx * size, midY + dy * size, rr * size);
        ctx.fillStyle = patCol2;
        ctx.fill();
      }
    }
  }
  ctx.restore();
  // 입 안쪽 (어두운 흙 그림자) + 입 테두리 하이라이트
  ctx.beginPath();
  ctx.ellipse(cx, topY, profile[N][0] - cx, size * 0.035, 0, 0, Math.PI * 2);
  ctx.fillStyle = clay.dark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, topY, (profile[N][0] - cx) * 0.74, size * 0.023, 0, 0, Math.PI * 2);
  ctx.fillStyle = hexMix(glaze.dark, '#000000', 0.25);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, topY, profile[N][0] - cx, size * 0.035, 0, Math.PI, 0, true);
  ctx.strokeStyle = 'rgba(255, 253, 248, 0.6)';
  ctx.lineWidth = Math.max(1.4, size * 0.012);
  ctx.stroke();
  // 윤곽선
  tracePot();
  ctx.strokeStyle = 'rgba(80, 58, 40, 0.35)';
  ctx.lineWidth = Math.max(1.3, size * 0.01);
  ctx.stroke();
  // 하이라이트
  ctx.beginPath();
  ctx.ellipse(cx - maxR * 0.42, topY + potH * 0.35, maxR * 0.08, potH * 0.16, 0.18, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.fill();
  if (seal) {
    const r = Math.max(8, size * 0.068);
    drawArtistSealShape(ctx, seal, x + size * 0.88, y + size * 0.88, r, artistColorHex(sealColor));
  }
  ctx.restore();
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
