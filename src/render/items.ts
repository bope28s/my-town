import type { ItemDefinition } from '../domain/types';
import { assetSize, assetUrl, furnitureAssetPath, getImage, imageToCanvas } from '../assets';

/**
 * 가구·소품은 소프트 3D 미니어처 에셋(public/assets/furniture/*.png)을 그대로 쓴다.
 * 벽지·바닥 테마만 CSS 계열 패턴으로 방 위에 덧입힌다.
 */

const artCache = new Map<string, HTMLCanvasElement>();

/** 뒷모습(반대 방향) PNG 가 있는 앉는 가구 — 180/270도 회전에 쓴다 */
export const ITEM_BACK_IDS = ['chair_pink', 'chair_mint', 'stool', 'sofa', 'bench'] as const;

export function itemHasBackArt(itemId: string): boolean {
  return (ITEM_BACK_IDS as readonly string[]).includes(itemId);
}

/**
 * 회전(0/90/180/270)에 따른 가구 그림 경로.
 *  - 앉는 가구: 0·90 = 앞모습, 180·270 = 뒷모습 PNG (90·270 은 좌우 반전 렌더)
 *  - 나머지 가구: 기존처럼 앞모습 하나 (90·270 좌우 반전)
 */
export function itemArtPath(itemId: string, rotation: number = 0): string {
  if (itemHasBackArt(itemId) && (rotation === 180 || rotation === 270)) {
    return `furniture/${itemId}_back.png`;
  }
  return furnitureAssetPath(itemId);
}

export function itemSpriteSize(def: ItemDefinition): { w: number; h: number } {
  const size = assetSize(itemArtPath(def.id));
  if (size.w > 1) return size;
  if (def.category === 'wallpaper' || def.category === 'floor') return { w: 64, h: 64 };
  return { w: 240, h: 240 };
}

export function getItemArtCanvas(itemId: string, rotation: number = 0): HTMLCanvasElement | null {
  if (!itemId) return null;
  const path = itemArtPath(itemId, rotation);
  const key = `${itemId}|${path}`;
  const hit = artCache.get(key);
  if (hit) return hit;
  if (itemId.startsWith('rug_')) {
    const c = getRugArtCanvas(itemId);
    artCache.set(key, c);
    return c;
  }
  if (assetSize(path).w <= 1) {
    // 뒷모습 에셋이 없으면 앞모습으로 대체
    const front = itemArtPath(itemId, 0);
    if (path !== front && assetSize(front).w > 1) {
      const c = imageToCanvas(front);
      artCache.set(key, c);
      return c;
    }
    return null;
  }
  const c = imageToCanvas(path);
  artCache.set(key, c);
  return c;
}

// ── 러그 (v0.3): 바닥 2×2 마름모에 딱 밀착하는 평평한 2:1 아이소메트릭 러그 ──
const rugArtCache = new Map<string, HTMLCanvasElement>();

/**
 * 정확한 2:1 마름모(512×256) 러그 캔버스 — 바닥 2×2 칸에 딱 밀착(뜨지 않음).
 * v0.3.1: 소프트 3D 니트/패브릭 질감 PNG(furniture/rug_*.png)를 그대로 사용하고,
 * 없을 때만 예전 도형 그리기로 대체한다.
 */
export function getRugArtCanvas(itemId: string): HTMLCanvasElement {
  const hit = rugArtCache.get(itemId);
  if (hit) return hit;
  const path = itemArtPath(itemId);
  if (assetSize(path).w > 1) {
    const c = imageToCanvas(path);
    rugArtCache.set(itemId, c);
    return c;
  }
  const c = buildProceduralRug(itemId);
  rugArtCache.set(itemId, c);
  return c;
}

function buildProceduralRug(itemId: string): HTMLCanvasElement {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const pad = 8;
  const diamond = (inset: number) => {
    const t = pad + inset * 2;
    const lx = inset * 2;
    ctx.beginPath();
    ctx.moveTo(W / 2, t);
    ctx.lineTo(W - lx, H / 2);
    ctx.lineTo(W / 2, H - t);
    ctx.lineTo(lx, H / 2);
    ctx.closePath();
  };

  const palettes: Record<string, { base: string; border: string; accent: string; accent2: string }> = {
    rug_flower: { base: '#FBF1DE', border: '#A8BCA1', accent: '#E8B6B5', accent2: '#E3CB97' },
    rug_star: { base: '#E9E2F6', border: '#C2B1DA', accent: '#F2D98A', accent2: '#FFF6D6' },
    rug_rainbow: { base: '#FAF3E4', border: '#D6B99B', accent: '#E8B6B5', accent2: '#A8BCA1' },
  };
  const p = palettes[itemId] ?? palettes.rug_flower;

  // 접지 섬세한 테두리 그림자 (바닥에 닿은 얇은 선만)
  ctx.save();
  diamond(0);
  ctx.fillStyle = 'rgba(85,65,50,0.18)';
  ctx.translate(0, 3);
  ctx.fill();
  ctx.restore();

  // 바닥면 (2:1 마름모 정확히)
  diamond(0);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.25, p.base);
  g.addColorStop(1, p.base);
  ctx.fillStyle = g;
  ctx.fill();

  // 테두리 밴드
  ctx.save();
  diamond(0);
  ctx.clip();
  diamond(0);
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 26;
  ctx.stroke();
  diamond(26);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  // 무늬 (마름모 좌표계로 눕혀서 그림 — 원근에 맞춰 납작하게)
  ctx.save();
  diamond(20);
  ctx.clip();
  ctx.translate(W / 2, H / 2);
  ctx.scale(1, 0.5);
  if (itemId === 'rug_flower') {
    // 꽃 5장
    ctx.fillStyle = p.accent;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 58, Math.sin(a) * 58, 42, 30, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'rug_star') {
    ctx.fillStyle = p.accent;
    for (const [sx, sy, r] of [[0, 0, 46], [-88, -42, 26], [88, -42, 26], [-88, 42, 26], [88, 42, 26], [0, -74, 20], [0, 74, 20]] as const) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r : r * 0.45;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = sx + Math.cos(a) * rr;
        const py = sy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.arc(-8, -8, 9, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 무지개 아치
    const bands = ['#E8B6B5', '#F2D98A', '#A8BCA1', '#9DBBD1', '#C2B1DA'];
    ctx.lineCap = 'round';
    bands.forEach((col, i) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.arc(0, 30, 128 - i * 25, Math.PI, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const ux of [-104, 104]) {
      ctx.beginPath();
      ctx.ellipse(ux, 34, 34, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 마름모 테두리 선명하게
  diamond(0);
  ctx.strokeStyle = hexA('#FFFFFF', 0.7);
  ctx.lineWidth = 3;
  ctx.stroke();
  return c;
}

export function getItemSprite(itemId: string): HTMLCanvasElement | null {
  return getItemArtCanvas(itemId);
}

export function itemThumbUrl(itemId: string): string {
  if (itemId.startsWith('rug_')) return getRugArtCanvas(itemId).toDataURL('image/png');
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
