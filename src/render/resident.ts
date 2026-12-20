import type { ResidentAppearance } from '../domain/types';
import { getImage, imageToCanvas, assetSize } from '../assets';

/**
 * 주민 캐릭터 — 소프트 3D 미니어처 인형 에셋(20종: 머리 5 × 옷 4)을 바탕으로
 * 피부색·머리색·옷 색을 픽셀 단위로 부드럽게 다시 칠해 조합한다.
 */

export const RESIDENT_W = 220;
export const RESIDENT_H = 320;

/** 피부색 4종 (차분한 크림·우드 계열) */
export const SKIN_OPTIONS = [
  { id: '#FBE3CE', name: '크림' },
  { id: '#F1CCA9', name: '꿀빛' },
  { id: '#E2B48C', name: '살구' },
  { id: '#C3946E', name: '카라멜' },
];

/** 머리색 6종 */
export const HAIR_COLOR_OPTIONS = [
  { id: '#5A463C', name: '밤색' },
  { id: '#8A5E45', name: '고동색' },
  { id: '#D9B577', name: '금발' },
  { id: '#3F3A38', name: '흑발' },
  { id: '#D49AA8', name: '분홍' },
  { id: '#93AFC8', name: '파랑' },
];

/** 옷 색 6종 (세이지·로즈·우드 팔레트) */
export const OUTFIT_COLOR_OPTIONS = [
  { id: '#E8B6B5', name: '분홍' },
  { id: '#A8BCA1', name: '민트' },
  { id: '#9DBBD1', name: '하늘' },
  { id: '#E3CB97', name: '노랑' },
  { id: '#C2B1DA', name: '보라' },
  { id: '#E0B394', name: '살구' },
];

export const HAIR_STYLE_OPTIONS: Array<{ id: ResidentAppearance['hairStyle']; name: string }> = [
  { id: 'bob', name: '단발' },
  { id: 'short', name: '짧은 머리' },
  { id: 'ponytail', name: '양갈래' },
  { id: 'bun', name: '동그리' },
  { id: 'cap', name: '베레모' },
];

export const OUTFIT_STYLE_OPTIONS: Array<{ id: ResidentAppearance['outfitStyle']; name: string }> = [
  { id: 'dress', name: '원피스' },
  { id: 'overalls', name: '멜빵' },
  { id: 'tee', name: '티셔츠' },
  { id: 'hoodie', name: '후드' },
];

// ── 색 변환 도우미 ─────────────────────────────────────────────
interface HSL {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let n = m[1];
  if (n.length === 3) n = n.split('').map((c) => c + c).join('');
  return [parseInt(n.slice(0, 2), 16) / 255, parseInt(n.slice(2, 4), 16) / 255, parseInt(n.slice(4, 6), 16) / 255];
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = (((h % 360) + 360) % 360) / 360;
  return [hue2rgb(p, q, hk + 1 / 3), hue2rgb(p, q, hk), hue2rgb(p, q, hk - 1 / 3)];
}

function hexToHsl(hex: string, fallback: string): HSL {
  const rgb = hexToRgb(hex) ?? hexToRgb(fallback)!;
  return rgbToHsl(rgb[0], rgb[1], rgb[2]);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// 생성된 기본 캐릭터의 기준 색 (짙은 밤색 머리 · 크림 피부 · 세이지 옷)
const BASE = {
  hair: { l: 0.42, s: 0.35 },
  skin: { l: 0.72, s: 0.55 },
  outfit: { l: 0.60, s: 0.13 },
};

function isBase(charPath: string, appearance: ResidentAppearance): boolean {
  // 기본 에셋 그대로일 때는 픽셀 변환을 건너뛴다
  const hair= appearance.hairColor.toUpperCase() === '#8A5E45';
  const skin = appearance.skin.toUpperCase() === '#FBE3CE' || appearance.skin.toUpperCase() === '#FFE1C4';
  const outfit = appearance.outfitColor.toUpperCase() === '#A8BCA1';
  void charPath;
  return hair && skin && outfit;
}

/** 기본 캐릭터 캔버스에 피부·머리·옷 색을 입힌다 */
function paintResident(baseCanvas: HTMLCanvasElement, appearance: ResidentAppearance): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = baseCanvas.width;
  out.height = baseCanvas.height;
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(baseCanvas, 0, 0);
  if (isBase('', appearance)) return out;

  const skinT = hexToHsl(appearance.skin, '#FBE3CE');
  const hairT = hexToHsl(appearance.hairColor, '#8A5E45');
  const outfitT = hexToHsl(appearance.outfitColor, '#A8BCA1');

  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  const H = out.height;
  for (let y = 0; y < H; y++) {
    const yn = y / H;
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4;
      const a = d[i + 3];
      if (a < 24) continue;
      const r = d[i] / 255;
      const g = d[i + 1] / 255;
      const b = d[i + 2] / 255;
      const c = rgbToHsl(r, g, b);
      const h = c.h;
      const l = c.l;
      const s = c.s;

      let target: HSL['h'] | null = null;
      let mode: 'hair' | 'skin' | 'outfit' | null = null;

      // 1) 옷 (세이지 그린 계열, 초록빛 hue)
      if (yn > 0.26 && h >= 46 && h <= 150 && s > 0.045 && l > 0.16) {
        mode = 'outfit';
        target = outfitT.h;
      } else if (yn < 0.52 && h >= 4 && h <= 50 && l < 0.62 && s > 0.14 && s < 0.5) {
        // 2) 머리·베레모 (위쪽 절반, 짙은 밤색)
        mode = 'hair';
        target = hairT.h;
      } else if (yn > 0.14 && yn < 0.9 && h >= 8 && h <= 48 && l > 0.52 && s > 0.28) {
        // 3) 피부 (얼굴·손·다리)
        mode = 'skin';
        target = skinT.h;
      }
      if (!mode || target === null) continue;

      let newL: number;
      let newS: number;
      if (mode === 'hair') {
        newL = clamp01(hairT.l * (l / BASE.hair.l));
        newS = clamp01(hairT.s * Math.pow(Math.max(0.01, s / BASE.hair.s), 0.8));
      } else if (mode === 'skin') {
        newL = clamp01(skinT.l * (l / BASE.skin.l));
        newS = clamp01(skinT.s * Math.pow(Math.max(0.01, s / BASE.skin.s), 0.85));
      } else {
        newL = clamp01(outfitT.l * (l / BASE.outfit.l));
        newS = clamp01(outfitT.s * Math.pow(Math.max(0.01, s / BASE.outfit.s), 0.8));
      }
      const [nr, ng, nb] = hslToRgb(target, newS, newL);
      d[i] = Math.round(nr * 255);
      d[i + 1] = Math.round(ng * 255);
      d[i + 2] = Math.round(nb * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export interface ResidentSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const residentCache = new Map<string, ResidentSprite>();
const baseCanvasCache = new Map<string, HTMLCanvasElement>();

function baseCharCanvas(app: ResidentAppearance): HTMLCanvasElement {
  const path = `char/char-${app.hairStyle}-${app.outfitStyle}.png`;
  let c = baseCanvasCache.get(path);
  if (!c) {
    if (assetSize(path).w > 1) c = imageToCanvas(path);
    else {
      // 에셋 로드 전(테스트 환경 등)에는 빈 캔버스
      c = document.createElement('canvas');
      c.width = 200;
      c.height = 320;
    }
    baseCanvasCache.set(path, c);
  }
  return c;
}

export function getResidentSprite(app: ResidentAppearance, happy = false): ResidentSprite {
  const key = `${app.skin}|${app.hairStyle}|${app.hairColor}|${app.outfitStyle}|${app.outfitColor}`;
  const hit = residentCache.get(key);
  if (hit) return hit;
  const base = baseCharCanvas(app);
  const canvas = paintResident(base, app);
  if (happy) {
    // 웃는 표정: 같은 스프라이트에 따뜻한 빛을 살짝 더한다
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255, 240, 214, 0.10)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  const sprite: ResidentSprite = { canvas, w: canvas.width, h: canvas.height };
  residentCache.set(key, sprite);
  return sprite;
}

export function residentSpriteUrl(app: ResidentAppearance, happy = false): string {
  return getResidentSprite(app, happy).canvas.toDataURL('image/png');
}

// ── 드레싱 룸용 썸네일 (실제 헤어·의상 미리보기 이미지) ──────
const thumbCache = new Map<string, string>();

export type ResidentThumbPart = 'hair' | 'outfit';

/**
 * 현재 색 조합을 유지한 채 헤어(머리 부분 크롭) · 의상(몸통 부분 크롭) 썸네일을 만든다.
 *  - 원형 크림 배경 위에 실제 인형 스프라이트에서 잘라 넣는다.
 */
export function residentThumbUrl(app: ResidentAppearance, part: ResidentThumbPart, size = 120): string {
  const key = `${part}|${app.skin}|${app.hairStyle}|${app.hairColor}|${app.outfitStyle}|${app.outfitColor}|${size}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;
  const sprite = getResidentSprite(app, false);
  const src = sprite.canvas;
  const dpr = 2;
  const c = document.createElement('canvas');
  c.width = size * dpr;
  c.height = size * dpr;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);

  // 크림 원형 배경
  const bg = ctx.createRadialGradient(size * 0.5, size * 0.4, size * 0.05, size * 0.5, size * 0.5, size * 0.55);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#E9EFE3');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  // 클리핑해서 넘치는 부분을 정리
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.clip();

  let sx: number, sy: number, sw: number, sh: number;
  if (part === 'hair') {
    sw = src.width * 0.94;
    sh = src.height * 0.5;
    sx = (src.width - sw) / 2;
    sy = 0;
  } else {
    sw = src.width * 0.94;
    sh = src.height * 0.62;
    sx = (src.width - sw) / 2;
    sy = src.height * 0.38;
  }
  const fit = Math.min((size * 0.94) / sw, (size * 0.94) / sh);
  const dw = sw * fit;
  const dh = sh * fit;
  const dx = (size - dw) / 2;
  const dy = part === 'hair' ? size * 0.06 : size * 0.02;
  ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
  ctx.restore();

  const url = c.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}

/** 캐릭터 미리보기 캔버스 (이미지 로딩 여부와 무관하게 동작) */
export function residentImagePath(app: ResidentAppearance): string {
  return `char/char-${app.hairStyle}-${app.outfitStyle}.png`;
}

export { getImage };
