import type { VetWorkPayload } from '../domain/types';
import { getImage, assetSize } from '../assets';
import { VET_FORMS } from '../data/vet';

/**
 * 동물병원 2차 개편 — 맞춤 영양제 렌더링.
 *  형태(가루약 · 동글 알약 · 시럽 · 말랑 젤리)와 조합 색으로 영양제를 그리고,
 *  회복한 동물 친구 · 기념 카드와 함께 한 장의 작품으로 그린다.
 */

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

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [150, 140, 200];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function tone(hex: string, k: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)))).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}
function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** 영양제 하나를 (cx, cy) 중심, 높이 h 기준으로 그린다 */
export function drawPotion(ctx: CanvasRenderingContext2D, payload: VetWorkPayload, cx: number, cy: number, h: number): void {
  const col = /^#[0-9a-fA-F]{6}$/.test(payload.formColor || '') ? payload.formColor : '#B8A8E0';
  const light = tone(col, 0.42);
  const dark = tone(col, -0.3);
  const form = payload.form;
  ctx.save();
  ctx.translate(cx, cy);
  // 접지 그림자
  ctx.fillStyle = 'rgba(70,55,45,0.2)';
  ctx.beginPath();
  ctx.ellipse(0, h * 0.46, h * 0.34, h * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();

  if (form === 'pill') {
    // 작은 접시 위 동글 알약 3개
    ctx.fillStyle = '#F4EBDD';
    ctx.beginPath();
    ctx.ellipse(0, h * 0.34, h * 0.36, h * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D9C9B0';
    ctx.lineWidth = h * 0.018;
    ctx.stroke();
    const pills: Array<[number, number, number]> = [[-h * 0.14, h * 0.24, 0.15], [h * 0.13, h * 0.22, 0.145], [0, h * 0.08, 0.16]];
    for (const [px, py, pr] of pills) {
      const r = h * pr;
      const g = ctx.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.1, px, py, r * 1.05);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, light);
      g.addColorStop(0.8, col);
      g.addColorStop(1, dark);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(dark, 0.5);
      ctx.lineWidth = h * 0.012;
      ctx.stroke();
      // 반짝 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.ellipse(px - r * 0.3, py - r * 0.35, r * 0.26, r * 0.16, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (form === 'syrup') {
    // 둥근 플라스크 시럽병 — 코르크 마개, 색 액체, 방울
    const bw = h * 0.42;
    const bh = h * 0.62;
    const bx = -bw / 2;
    const by = -h * 0.1;
    // 목
    ctx.fillStyle = 'rgba(220,240,245,0.85)';
    roundRect(ctx, -h * 0.11, -h * 0.4, h * 0.22, h * 0.26, h * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,150,160,0.55)';
    ctx.lineWidth = h * 0.016;
    ctx.stroke();
    // 코르크
    ctx.fillStyle = '#C99A6A';
    roundRect(ctx, -h * 0.13, -h * 0.48, h * 0.26, h * 0.11, h * 0.035);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, -h * 0.09, -h * 0.46, h * 0.06, h * 0.07, h * 0.02);
    ctx.fill();
    // 병 몸통
    const bodyPath = () => {
      ctx.beginPath();
      ctx.moveTo(-h * 0.1, -h * 0.16);
      ctx.quadraticCurveTo(bx, -h * 0.12, bx, by + bh * 0.35);
      ctx.quadraticCurveTo(bx, by + bh, 0, by + bh);
      ctx.quadraticCurveTo(-bx, by + bh, -bx, by + bh * 0.35);
      ctx.quadraticCurveTo(-bx, -h * 0.12, h * 0.1, -h * 0.16);
      ctx.closePath();
    };
    // 유리
    bodyPath();
    const glass = ctx.createLinearGradient(bx, 0, -bx, 0);
    glass.addColorStop(0, 'rgba(235,248,250,0.95)');
    glass.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    glass.addColorStop(1, 'rgba(200,225,232,0.95)');
    ctx.fillStyle = glass;
    ctx.fill();
    // 액체 (아래 72%)
    ctx.save();
    bodyPath();
    ctx.clip();
    const liqTop = -h * 0.03;
    const lg = ctx.createLinearGradient(0, liqTop, 0, by + bh);
    lg.addColorStop(0, light);
    lg.addColorStop(0.35, col);
    lg.addColorStop(1, dark);
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(bx - 2, liqTop);
    ctx.quadraticCurveTo(0, liqTop - h * 0.045, -bx + 2, liqTop);
    ctx.lineTo(-bx + 2, by + bh + 2);
    ctx.lineTo(bx - 2, by + bh + 2);
    ctx.closePath();
    ctx.fill();
    // 수면 윤기
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, liqTop, h * 0.15, h * 0.028, 0, 0, Math.PI * 2);
    ctx.fill();
    // 기포
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const [dx, dy, rr] of [[-h * 0.08, h * 0.12, 0.03], [h * 0.06, h * 0.2, 0.022], [0.01, h * 0.05, 0.018]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, h * rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 유리 하이라이트
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-h * 0.14, h * 0.06, h * 0.035, h * 0.16, 0.18, 0, Math.PI * 2);
    ctx.fill();
    // 병 테두리
    bodyPath();
    ctx.strokeStyle = 'rgba(110,140,150,0.55)';
    ctx.lineWidth = h * 0.018;
    ctx.stroke();
    // 색 액체 방울이 뚝
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(h * 0.28, -h * 0.26, h * 0.035, h * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(h * 0.27, -h * 0.28, h * 0.012, h * 0.018, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (form === 'jelly') {
    // 말랑 젤리 — 작은 컵 위 흔들흔들 돔
    const cupW = h * 0.56;
    const cupH = h * 0.28;
    const cupY = h * 0.14;
    // 젤리 돔
    const dome = ctx.createRadialGradient(-h * 0.1, -h * 0.2, h * 0.03, 0, -h * 0.05, h * 0.42);
    dome.addColorStop(0, light);
    dome.addColorStop(0.45, col);
    dome.addColorStop(1, dark);
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.moveTo(-cupW / 2, cupY);
    ctx.bezierCurveTo(-cupW * 0.56, -h * 0.28, -cupW * 0.22, -h * 0.42, 0, -h * 0.42);
    ctx.bezierCurveTo(cupW * 0.22, -h * 0.42, cupW * 0.56, -h * 0.28, cupW / 2, cupY);
    ctx.closePath();
    ctx.fill();
    // 젤리 윤기
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-h * 0.11, -h * 0.27, h * 0.075, h * 0.035, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 컵
    ctx.beginPath();
    ctx.moveTo(-cupW / 2, cupY);
    ctx.lineTo(-cupW * 0.38, cupY + cupH);
    ctx.quadraticCurveTo(0, cupY + cupH + h * 0.05, cupW * 0.38, cupY + cupH);
    ctx.lineTo(cupW / 2, cupY);
    ctx.closePath();
    const cg = ctx.createLinearGradient(-cupW / 2, 0, cupW / 2, 0);
    cg.addColorStop(0, '#FFFDF6');
    cg.addColorStop(0.5, '#F6EEE0');
    cg.addColorStop(1, '#DCCDB6');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,125,100,0.4)';
    ctx.lineWidth = h * 0.016;
    ctx.stroke();
    // 초록 잎 장식
    ctx.fillStyle = '#8FBF87';
    ctx.beginPath();
    ctx.ellipse(h * 0.08, -h * 0.43, h * 0.06, h * 0.028, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 가루약 — 종이 봉투에 보송 가루 더미 + 작은 숟가락
    const pw = h * 0.5;
    const ph = h * 0.44;
    const py = h * 0.02;
    ctx.fillStyle = '#FBF3E3';
    ctx.beginPath();
    ctx.moveTo(-pw / 2, py - ph * 0.35);
    ctx.lineTo(-pw * 0.46, py + ph * 0.9);
    ctx.lineTo(pw * 0.46, py + ph * 0.9);
    ctx.lineTo(pw / 2, py - ph * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,135,105,0.5)';
    ctx.lineWidth = h * 0.016;
    ctx.stroke();
    // 봉투 접힌 윗부분
    ctx.fillStyle = '#EFE2CB';
    ctx.beginPath();
    ctx.moveTo(-pw / 2, py - ph * 0.35);
    ctx.lineTo(pw / 2, py - ph * 0.35);
    ctx.lineTo(pw * 0.36, py - ph * 0.62);
    ctx.lineTo(-pw * 0.36, py - ph * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 가루 더미 (봉투 위로 수북)
    const mg = ctx.createRadialGradient(-h * 0.06, -h * 0.16, h * 0.02, 0, -h * 0.08, h * 0.24);
    mg.addColorStop(0, light);
    mg.addColorStop(0.6, col);
    mg.addColorStop(1, dark);
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.moveTo(-pw * 0.44, py - ph * 0.34);
    ctx.quadraticCurveTo(-pw * 0.2, -h * 0.26, 0, -h * 0.26);
    ctx.quadraticCurveTo(pw * 0.22, -h * 0.26, pw * 0.44, py - ph * 0.34);
    ctx.closePath();
    ctx.fill();
    // 가루 반짝 점
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [dx, dy] of [[-0.1, -0.2], [0.02, -0.23], [0.1, -0.17], [-0.02, -0.15]]) {
      ctx.beginPath();
      ctx.arc(h * dx, h * dy, h * 0.014, 0, Math.PI * 2);
      ctx.fill();
    }
    // 숟가락
    ctx.strokeStyle = '#C9A06A';
    ctx.lineWidth = h * 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(h * 0.2, -h * 0.14);
    ctx.lineTo(h * 0.36, -h * 0.38);
    ctx.stroke();
    ctx.fillStyle = '#E4C08E';
    ctx.beginPath();
    ctx.ellipse(h * 0.16, -h * 0.08, h * 0.07, h * 0.055, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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

export function drawVetWork(ctx: CanvasRenderingContext2D, payload: VetWorkPayload, scaleTo = 512): void {
  ctx.save();
  ctx.scale(scaleTo / 512, scaleTo / 512);
  // 기념 카드 뒤에 살짝 비치는 배경 카드
  drawAsset(ctx, `vet/card-${payload.card}.png`, 256, 258, 420);
  // 회복한 동물 친구 (왼쪽 위)
  drawAsset(ctx, `vet/animal-${payload.animal}.png`, 186, 208, 196);
  // 맞춤 영양제 (오른쪽 앞)
  drawPotion(ctx, payload, 340, 300, 230);
  // 반짝 별 (회복 분위기)
  ctx.fillStyle = '#FFE07A';
  for (const [sx, sy, r] of [[110, 130, 10], [400, 130, 13], [120, 360, 8], [416, 396, 9]]) {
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

/** 도감·미리보기용 영양제 하나만 그린 캔버스 */
export function renderPotionCanvas(payload: VetWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = 'rgba(250,245,234,0.9)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.47, 0, Math.PI * 2);
  ctx.fill();
  drawPotion(ctx, payload, size / 2, size * 0.54, size * 0.78);
  return canvas;
}

export { VET_FORMS };
