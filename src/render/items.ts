import type { ItemDefinition } from '../domain/types';
import { assetSize, assetUrl, getImage, imageToCanvas } from '../assets';

/**
 * 가구·소품은 소프트 3D 미니어처 에셋(public/assets/furniture/*.png)을 그대로 쓴다.
 * 벽지·바닥 테마만 CSS 계열 패턴으로 방 위에 덧입힌다.
 */

const artCache = new Map<string, HTMLCanvasElement>();

export function itemArtPath(itemId: string): string {
  return `furniture/${itemId}.png`;
}

export function itemSpriteSize(def: ItemDefinition): { w: number; h: number } {
  const size = assetSize(itemArtPath(def.id));
  if (size.w > 1) return size;
  if (def.category === 'wallpaper' || def.category === 'floor') return { w: 64, h: 64 };
  return { w: 240, h: 240 };
}

export function getItemArtCanvas(itemId: string): HTMLCanvasElement | null {
  if (!itemId) return null;
  const hit = artCache.get(itemId);
  if (hit) return hit;
  if (assetSize(itemArtPath(itemId)).w <= 1) return null;
  const c = imageToCanvas(itemArtPath(itemId));
  artCache.set(itemId, c);
  return c;
}

export function getItemSprite(itemId: string): HTMLCanvasElement | null {
  return getItemArtCanvas(itemId);
}

export function itemThumbUrl(itemId: string): string {
  return assetUrl(itemArtPath(itemId));
}

// ── 벽지 · 바닥 패턴 (썸네일 및 방 테마 덧칠용) ─────────────
const C = {
  cream: '#FAF5EA',
  creamDeep: '#EFE6D2',
  sage: '#A8BCA1',
  sageSoft: '#DCE6D5',
  wood: '#D6B99B',
  woodLight: '#EBD9C2',
  rose: '#E8B6B5',
  roseSoft: '#F4DDDB',
  info: '#7598B2',
  infoSoft: '#DCE7EF',
  ink: '#554B45',
};

function hexA(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function wallpaperColors(id: string): { base: string; alt: string; accent: string } {
  switch (id) {
    case 'wp_mint':
      return { base: '#E7EFE0', alt: '#D5E2CC', accent: '#A8BCA1' };
    case 'wp_peach':
      return { base: '#F6E7DA', alt: '#EED6C5', accent: '#D6B99B' };
    case 'wp_sky':
      return { base: '#E7EFF5', alt: '#D5E3EE', accent: '#7598B2' };
    default:
      return { base: '#FAF5EA', alt: '#F1E9DA', accent: '#D6B99B' };
  }
}

export function floorColors(id: string): { base: string; alt: string; accent: string } {
  switch (id) {
    case 'fl_checker':
      return { base: '#F3EBDD', alt: '#D9C7AE', accent: '#C4AC8E' };
    case 'fl_pink':
      return { base: '#F4E0DD', alt: '#EBCBC8', accent: '#E8B6B5' };
    case 'fl_mint':
      return { base: '#E4EDE1', alt: '#C9D9C4', accent: '#A8BCA1' };
    default:
      return { base: '#E7C9A0', alt: '#D8B384', accent: '#C29A6B' };
  }
}

export function paintWallpaper(
  ctx: CanvasRenderingContext2D,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const col = wallpaperColors(id);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = col.base;
  ctx.fillRect(x, y, w, h);
  if (id === 'wp_mint') {
    ctx.fillStyle = hexA(col.accent, 0.45);
    const step = Math.max(14, Math.min(w, h) / 5);
    for (let i = 0; i * step < w + step; i++) {
      for (let j = 0; j * step < h + step; j++) {
        ctx.beginPath();
        ctx.arc(x + i * step + (j % 2) * (step / 2), y + j * step + step * 0.3, step * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'wp_peach') {
    ctx.fillStyle = hexA(col.accent, 0.22);
    const sw = Math.max(10, w / 12);
    for (let i = 0; i * sw * 2 < w + sw * 2; i++) ctx.fillRect(x + i * sw * 2, y, sw, h);
  } else if (id === 'wp_sky') {
    ctx.fillStyle = hexA('#FFFFFF', 0.8);
    const step = Math.max(40, Math.min(w, h) * 0.7);
    for (let i = 0; i < 4; i++) {
      const cx = x + ((i * 0.29 + 0.12) % 1) * w;
      const cy = y + ((i * 0.37 + 0.18) % 1) * h;
      ctx.beginPath();
      ctx.ellipse(cx, cy, step * 0.22, step * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = hexA(col.accent, 0.35);
    const step = Math.max(16, Math.min(w, h) / 4.5);
    for (let i = 0; i * step < w + step; i++) {
      for (let j = 0; j * step < h + step; j++) {
        ctx.beginPath();
        ctx.arc(x + i * step + (j % 2) * (step / 2), y + j * step + step * 0.3, step * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // 아랫부분 웨인스코팅
  const wainsH = Math.min(Math.max(8, h * 0.16), 60);
  ctx.fillStyle = hexA(col.accent, 0.28);
  ctx.fillRect(x, y + h - wainsH, w, wainsH);
  ctx.fillStyle = hexA('#FFFFFF', 0.5);
  ctx.fillRect(x, y + h - wainsH, w, Math.max(1.5, h * 0.012));
  ctx.restore();
}

export function paintFloorCell(
  ctx: CanvasRenderingContext2D,
  floorId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  col: number,
  row: number,
): void {
  const fc = floorColors(floorId);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w + 0.5, h + 0.5);
  ctx.clip();
  if (floorId === 'fl_checker') {
    ctx.fillStyle = (col + row) % 2 === 0 ? fc.base : fc.alt;
    ctx.fillRect(x, y, w, h);
  } else if (floorId === 'fl_mint') {
    ctx.fillStyle = (col + row) % 2 === 0 ? fc.base : fc.alt;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = hexA('#FFFFFF', 0.55);
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.45, Math.max(1, Math.min(w, h) * 0.07), 0, Math.PI * 2);
    ctx.fill();
  } else if (floorId === 'fl_pink') {
    ctx.fillStyle = fc.base;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = hexA(fc.accent, 0.35);
    ctx.beginPath();
    ctx.ellipse(x + w * 0.3, y + h * 0.55, w * 0.09, h * 0.12, 0.4, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.72, y + h * 0.35, w * 0.07, h * 0.1, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // fl_wood: 헤링본 느낌의 나무 결
    ctx.fillStyle = (col + row) % 2 === 0 ? fc.base : fc.alt;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = hexA(fc.accent, 0.5);
    ctx.lineWidth = Math.max(0.8, Math.min(w, h) * 0.025);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w * 0.55, y);
    ctx.moveTo(x + w * 0.45, y + h);
    ctx.lineTo(x + w, y);
    ctx.stroke();
  }
  ctx.restore();
}

const swatchCache = new Map<string, string>();
export function themeSwatchUrl(itemId: string): string {
  const hit = swatchCache.get(itemId);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(2, 2);
  if (itemId.startsWith('wp_')) {
    paintWallpaper(ctx, itemId, 0, 0, 96, 64);
  } else {
    const cols = 4;
    const cw = 24;
    const ch = 16;
    for (let r = 0; r < 4; r++) for (let col = 0; col < cols; col++) paintFloorCell(ctx, itemId, col * cw, r * ch, cw, ch, col, r);
  }
  // 둥근 모서리 마스크
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  const rad = 12;
  ctx.moveTo(rad, 0);
  ctx.arcTo(96, 0, 96, 64, rad);
  ctx.arcTo(96, 64, 0, 64, rad);
  ctx.arcTo(0, 64, 0, 0, rad);
  ctx.arcTo(0, 0, 96, 0, rad);
  ctx.closePath();
  ctx.fillStyle = '#000';
  ctx.fill();
  const url = c.toDataURL('image/png');
  swatchCache.set(itemId, url);
  return url;
}

export { C as PALETTE, hexA, getImage };
