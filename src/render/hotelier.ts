import type { HotelierWorkPayload } from '../domain/types';
import {
  HOTELIER_BEDDING_BY_ID,
  HOTELIER_CARD_BY_ID,
  HOTELIER_GIFT_BY_ID,
  HOTELIER_LIGHT_BY_ID,
  HOTELIER_PROP_BY_ID,
  HOTELIER_SEAL_BY_ID,
  HOTELIER_SPOT_BY_ID,
  HOTELIER_THEMES,
  HOTELIER_THEME_BY_ID,
  HOTELIER_WORK_KIND_BY_ID,
  hotelierColors,
  hotelierWorkCount,
  sanitizeHotelierPayload,
  suggestHotelierTitle,
} from '../data/hotelier';
import { getImage } from '../assets';
import { rrPath, starPath, heartPath, mulberry32 } from './canvas';

/**
 * 신규 직업 ③ 호텔리어(구름 호텔) 작품 렌더링.
 *  - 앨범·결과·진열장·광장 전시·미니게임 미리보기가 모두 이 렌더러를 쓴다.
 *  - 객실 장면(테마 배경 + 침구 색으로 물든 이불 + 조명 분위기 + 진열 자리 6곳의 내 작품·기본 소품)과
 *    웰컴 카드 + 룸서비스 키 태그(웰컴 카드 문구 × 리본·실링 색 × 웰컴 기프트)를 그린다.
 *  - 투명 버전은 마을 광장·진열대에 놓이는 작은 '객실 열쇠 카드' 토큰이다.
 */

export const HOTELIER_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function hexA(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function imgDims(img: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  const w = (img as HTMLImageElement).naturalWidth || img.width || 1;
  const h = (img as HTMLImageElement).naturalHeight || img.height || 1;
  return { w, h };
}

function isDrawable(img: HTMLImageElement | HTMLCanvasElement | null | undefined): boolean {
  if (!img) return false;
  const d = imgDims(img);
  return d.w > 8 && d.h > 8;
}

/** 글자 단위 줄바꿈 — maxW 안에 들어가는 줄 목록 (최대 maxLines 줄, 넘치면 말줄임) */
export function wrapHotelierText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 3): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    const next = cur + ch;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur.trimEnd());
      cur = ch === ' ' ? '' : ch;
      if (lines.length === maxLines) break;
    } else {
      cur = next;
    }
  }
  if (lines.length < maxLines && cur.trim()) lines.push(cur.trimEnd());
  else if (lines.length === maxLines && cur.trim()) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.slice(0, maxLines);
}

/** 낱말(공백) 경계를 먼저 지키는 줄 나눔 — 웰컴 카드 문구·이름표용 */
export function wrapHotelierWords(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 2): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (ctx.measureText(clean).width <= maxW) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    if (ctx.measureText(w).width <= maxW) {
      cur = w;
      continue;
    }
    cur = '';
    for (const ch of Array.from(w)) {
      const n2 = cur + ch;
      if (cur && ctx.measureText(n2).width > maxW) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = n2;
      }
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  return wrapHotelierText(ctx, text, maxW, maxLines);
}

// ──────────────────────────────────────────────────────────
// 침구 색 — 객실 그림의 흰 이불(이어진 흰 천)만 곱셈으로 물들인다
// ──────────────────────────────────────────────────────────
const bedMaskCache = new Map<string, { w: number; h: number; mask: Uint8Array } | null>();
const tintedRoomCache = new Map<string, HTMLCanvasElement | null>();

function clothLike(r: number, g: number, b: number, a: number): boolean {
  if (a < 128) return false;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx <= 0 ? 1 : (mx - mn) / mx;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return sat <= 0.27 && lum >= 132 && mn >= 96;
}

/** 테마 그림에서 이불·베개 흰 천의 마스크를 만든다 (이불 가운데 씨앗에서 이어진 흰 천만 BFS) */
function bedMaskOf(themeId: string): { w: number; h: number; mask: Uint8Array } | null {
  if (bedMaskCache.has(themeId)) return bedMaskCache.get(themeId)!;
  const def = HOTELIER_THEME_BY_ID[themeId];
  const img = getImage(def?.asset ?? '');
  if (!def || !isDrawable(img)) {
    bedMaskCache.set(themeId, null);
    return null;
  }
  const w = imgDims(img).w;
  const h = imgDims(img).h;
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cx = c.getContext('2d', { willReadFrequently: true });
    if (!cx) throw new Error('no ctx');
    cx.drawImage(img, 0, 0, w, h);
    const data = cx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    const sx = Math.max(0, Math.min(w - 1, Math.round(def.bedSeed.x * w)));
    const sy = Math.max(0, Math.min(h - 1, Math.round(def.bedSeed.y * h)));
    const q: number[] = [];
    const push = (x: number, y: number) => {
      const i = y * w + x;
      if (mask[i]) return;
      const o = i * 4;
      if (!clothLike(data[o], data[o + 1], data[o + 2], data[o + 3])) return;
      mask[i] = 1;
      q.push(i);
    };
    push(sx, sy);
    for (let head = 0; head < q.length; head++) {
      const i = q[head];
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    }
    // 테두리 1px 팽창 — 흰 천 가장자리 안쪽 이음새까지 색이 배게
    const out = new Uint8Array(mask);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (mask[i]) continue;
        if (mask[i - 1] || mask[i + 1] || mask[i - w] || mask[i + w]) out[i] = 2;
      }
    }
    const res = { w, h, mask: out };
    bedMaskCache.set(themeId, res);
    return res;
  } catch {
    bedMaskCache.set(themeId, null);
    return null;
  }
}

/** 테마 + 침구 색이 적용된 객실 그림 캔버스 (그림이 준비되면 캐시) */
function getTintedRoom(themeId: string, beddingId: string): HTMLCanvasElement | HTMLImageElement | null {
  const def = HOTELIER_THEME_BY_ID[themeId];
  const img = getImage(def?.asset ?? '');
  if (!def || !isDrawable(img)) return null;
  if (beddingId === 'cream') return img as HTMLImageElement;
  const key = `${themeId}|${beddingId}`;
  if (tintedRoomCache.has(key)) return tintedRoomCache.get(key)!;
  const bed = HOTELIER_BEDDING_BY_ID[beddingId];
  const bm = bedMaskOf(themeId);
  if (!bed || !bm) {
    tintedRoomCache.set(key, null);
    return null;
  }
  try {
    const c = document.createElement('canvas');
    c.width = bm.w;
    c.height = bm.h;
    const cx = c.getContext('2d');
    if (!cx) throw new Error('no ctx');
    cx.drawImage(img, 0, 0, bm.w, bm.h);
    const id = cx.getImageData(0, 0, bm.w, bm.h);
    const d = id.data;
    const [tr, tg, tb] = hexToRgb(bed.hex);
    const K = 0.94; // 곱셈 세기 — 주름 그림자는 그대로 남고 천만 물든다
    for (let i = 0; i < bm.mask.length; i++) {
      if (!bm.mask[i]) continue;
      const o = i * 4;
      const a = bm.mask[i] === 2 ? 0.55 : 1;
      d[o] = Math.round(d[o] * (1 - K * a + (K * a * tr) / 255));
      d[o + 1] = Math.round(d[o + 1] * (1 - K * a + (K * a * tg) / 255));
      d[o + 2] = Math.round(d[o + 2] * (1 - K * a + (K * a * tb) / 255));
    }
    cx.putImageData(id, 0, 0);
    tintedRoomCache.set(key, c);
    return c;
  } catch {
    tintedRoomCache.set(key, null);
    return null;
  }
}

// ──────────────────────────────────────────────────────────
// 작품 메달(앨범 썸네일용) — 다른 직업 작품을 작은 프레임 안에 대표 색과 그림으로 나타낸다
// ──────────────────────────────────────────────────────────
function drawWorkGlyph(ctx: CanvasRenderingContext2D, kind: string, cx: number, cy: number, r: number, ink: string): void {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.2, r * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'baker') {
    rrPath(ctx, cx - r * 0.78, cy - r * 0.4, r * 1.56, r * 0.98, r * 0.48);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,30,0.5)';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.32, cy - r * 0.18);
    ctx.lineTo(cx - r * 0.18, cy + r * 0.12);
    ctx.moveTo(cx + r * 0.2, cy - r * 0.2);
    ctx.lineTo(cx + r * 0.34, cy + r * 0.12);
    ctx.stroke();
  } else if (kind === 'florist') {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.46, cy + Math.sin(a) * r * 0.46, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,240,170,0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'vet') {
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.28, r * 0.54, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [dx, dy] of [[-0.55, -0.18], [-0.2, -0.56], [0.2, -0.56], [0.55, -0.18]]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx * r, cy + dy * r, r * 0.22, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'fashion') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.78, cy + r * 0.55);
    ctx.lineTo(cx - r * 0.78, cy + r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.62, r * 0.2, Math.PI, 0);
    ctx.stroke();
  } else if (kind === 'artist') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [dx, dy] of [[-0.3, -0.24], [0.02, -0.42], [0.32, -0.1]]) {
      ctx.beginPath();
      ctx.arc(cx + dx * r, cy + dy * r, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(90,60,30,0.55)';
    ctx.beginPath();
    ctx.arc(cx + r * 0.18, cy + r * 0.28, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'farmer') {
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.7);
    ctx.lineTo(cx, cy - r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.34, cy - r * 0.32, r * 0.4, r * 0.22, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.34, cy - r * 0.44, r * 0.4, r * 0.22, 0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'composer') {
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.18, cy + r * 0.42, r * 0.3, r * 0.24, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.06, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.06, cy - r * 0.62);
    ctx.lineTo(cx + r * 0.6, cy - r * 0.46);
    ctx.stroke();
  } else if (kind === 'stargazer') {
    starPath(ctx, cx, cy, 5, r * 0.82, r * 0.36, -Math.PI / 2);
    ctx.fill();
  } else if (kind === 'teacher') {
    rrPath(ctx, cx - r * 0.76, cy - r * 0.52, r * 0.72, r * 1.04, r * 0.14);
    ctx.fill();
    rrPath(ctx, cx + r * 0.04, cy - r * 0.52, r * 0.72, r * 1.04, r * 0.14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy + r * 0.55);
    ctx.stroke();
  } else {
    starPath(ctx, cx, cy, 4, r * 0.7, r * 0.28, -Math.PI / 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 작품 하나를 작은 프레임(플레이트) 안에 그린다 — workImg 가 있으면 실제 내 작품 그림을, 없으면 직업 메달을 그린다 */
export function drawHotelierWorkPlate(
  ctx: CanvasRenderingContext2D,
  kind: string | undefined,
  cx: number,
  cy: number,
  size: number,
  workImg?: HTMLImageElement | HTMLCanvasElement | null,
  opts: { shadow?: boolean; rotate?: number } = {},
): void {
  const kdef = kind ? HOTELIER_WORK_KIND_BY_ID[kind] : undefined;
  const accent = kdef?.color ?? '#E0B665';
  ctx.save();
  if (opts.rotate) {
    ctx.translate(cx, cy);
    ctx.rotate(opts.rotate);
    ctx.translate(-cx, -cy);
  }
  // 접지 그림자
  if (opts.shadow !== false) {
    const sh = ctx.createRadialGradient(cx, cy + size * 0.46, 0, cx, cy + size * 0.46, size * 0.5);
    sh.addColorStop(0, 'rgba(60, 40, 24, 0.3)');
    sh.addColorStop(1, 'rgba(60, 40, 24, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.46, size * 0.46, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 프레임 판
  const r = size * 0.2;
  rrPath(ctx, cx - size / 2, cy - size / 2, size, size, r);
  ctx.fillStyle = '#FFFBF2';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.6, size * 0.075);
  ctx.stroke();
  // 안쪽 창
  const pad = size * 0.11;
  const ix = cx - size / 2 + pad;
  const iy = cy - size / 2 + pad;
  const iw = size - pad * 2;
  ctx.save();
  rrPath(ctx, ix, iy, iw, iw, r * 0.62);
  ctx.clip();
  if (isDrawable(workImg)) {
    ctx.drawImage(workImg as CanvasImageSource, ix, iy, iw, iw);
  } else {
    const g = ctx.createLinearGradient(ix, iy, ix + iw, iy + iw);
    g.addColorStop(0, hexA(accent, 0.95));
    g.addColorStop(1, hexA(accent, 0.62));
    ctx.fillStyle = g;
    ctx.fillRect(ix, iy, iw, iw);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(ix + iw * 0.25, iy + iw * 0.18, iw * 0.4, 0, Math.PI * 2);
    ctx.fill();
    drawWorkGlyph(ctx, kind ?? '', cx, cy, iw * 0.3, 'rgba(255,252,244,0.96)');
  }
  // 유리 광택
  const gl = ctx.createLinearGradient(ix, iy, ix + iw * 0.9, iy + iw);
  gl.addColorStop(0, 'rgba(255,255,255,0.22)');
  gl.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(ix, iy, iw, iw);
  ctx.restore();
  ctx.restore();
}

/**
 * 진열 자리별 받침 표면 높이 (객실 그림 400×400 기준 0~1 세로 비율) — 라운드13 2단계 실측.
 *   협탁 상판 0.632 · 벽 선반 윗면 0.345 · 창가 선반(창턱) 0.505 · 티 테이블 상판 0.668 · 침대 발치/코너 바닥 0.86/0.87
 * 테마 4종(햇살·구름·숲·노을)은 같은 방 구조다.
 */
export const HOTELIER_SPOT_GROUND: Record<string, number> = {
  nightstand: 0.632,
  wall: 0.345,
  window: 0.505,
  table: 0.668,
  bedfoot: 0.86,
  corner: 0.87,
};

/**
 * 소품별 접지 보정 (라운드13 2단계) — 스프라이트 160×160 안에서 그림이 차지하는 실제 세로 범위가 달라
 * 기본 그리기(상자 중앙 정렬)로는 찻잔 세트·쿠션이 받침 표면 위로 떠 보였다.
 *   bottom: 그림 알파의 실제 밑변 비율(0~1) — 이 밑변을 지정한 받침 표면(groundY)에 맞춘다
 *   scale : 쿠션은 다른 소품보다 커 보여 살짝 줄인다
 */
const HOTELIER_PROP_FIT: Partial<Record<string, { scale: number; bottom: number }>> = {
  teacup: { scale: 1.0, bottom: 127 / 160 },
  cushion: { scale: 0.86, bottom: 129 / 160 },
};

/**
 * 기본 호텔 소품 하나를 그 자리에 그린다 (알파 스프라이트 + 접지 그림자).
 *  groundY 를 주면(찻잔 세트·쿠션) 그림의 시각적 밑변을 그 받침 표면에 정확히 닿게 하고,
 *  없으면 예전처럼 상자 기준 접지선(cy + 0.44·size)을 쓴다.
 */
export function drawHotelierProp(ctx: CanvasRenderingContext2D, propId: string | undefined, cx: number, cy: number, size: number, groundY?: number): void {
  const def = propId ? HOTELIER_PROP_BY_ID[propId] : undefined;
  if (!def) return;
  const img = getImage(def.asset);
  const fit = HOTELIER_PROP_FIT[def.id];
  const s = size * (fit?.scale ?? 1);
  const baseY = fit && groundY !== undefined ? groundY : cy + size * 0.44; // 접지 기준선 — 그림의 시각적 밑변이 여기에 닿는다
  // 접지 그림자
  const shY = baseY - size * 0.04;
  const shR = size * 0.42 * (fit?.scale ?? 1);
  const sh = ctx.createRadialGradient(cx, shY, 0, cx, shY, shR);
  sh.addColorStop(0, 'rgba(60, 40, 24, 0.32)');
  sh.addColorStop(1, 'rgba(60, 40, 24, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, shY, shR, size * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  if (isDrawable(img)) {
    if (fit) ctx.drawImage(img, cx - s / 2, baseY - s * fit.bottom, s, s);
    else ctx.drawImage(img, cx - s / 2, cy - s / 2, s, s);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = '#EADFC9';
    ctx.fill();
  }
}

// ──────────────────────────────────────────────────────────
// 조명 분위기 — 객실 위에 얹는 빛
// ──────────────────────────────────────────────────────────
export function drawHotelierLight(
  ctx: CanvasRenderingContext2D,
  lightId: string,
  x: number,
  y: number,
  S: number,
  now = 0,
): void {
  const def = HOTELIER_LIGHT_BY_ID[lightId];
  if (!def) return;
  ctx.save();
  rrPath(ctx, x, y, S, S, S * 0.085);
  ctx.clip();
  if (!def.dark) {
    const g = ctx.createLinearGradient(x, y, x + S * 0.35, y + S);
    g.addColorStop(0, hexA(def.top, 0.34));
    g.addColorStop(0.55, hexA(def.bottom, 0.14));
    g.addColorStop(1, hexA(def.bottom, 0.05));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, S, S);
    if (lightId === 'morning') {
      // 왼쪽 위 창가에서 비스듬히 드는 햇살 기둥
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const [off, w, a] of [[0.08, 0.16, 0.3], [0.32, 0.1, 0.2], [0.5, 0.22, 0.14]] as Array<[number, number, number]>) {
        ctx.beginPath();
        ctx.moveTo(x + S * (off - 0.1), y);
        ctx.lineTo(x + S * (off + w), y);
        ctx.lineTo(x + S * (off + w + 0.42), y + S);
        ctx.lineTo(x + S * (off + 0.12), y + S);
        ctx.closePath();
        const bg = ctx.createLinearGradient(x, y, x + S * 0.6, y + S);
        bg.addColorStop(0, `rgba(255, 246, 200, ${a})`);
        bg.addColorStop(1, 'rgba(255, 246, 200, 0)');
        ctx.fillStyle = bg;
        ctx.fill();
      }
      ctx.restore();
    } else if (lightId === 'sunset') {
      // 창가 쪽 노을 빛무리
      const rg = ctx.createRadialGradient(x + S * 0.74, y + S * 0.36, 0, x + S * 0.74, y + S * 0.36, S * 0.62);
      rg.addColorStop(0, 'rgba(255, 204, 138, 0.5)');
      rg.addColorStop(0.55, 'rgba(255, 150, 110, 0.2)');
      rg.addColorStop(1, 'rgba(255, 150, 110, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x, y, S, S);
      // 아래쪽 은은한 보랏빛 그늘
      const bg = ctx.createLinearGradient(x, y + S * 0.55, x, y + S);
      bg.addColorStop(0, 'rgba(120, 80, 140, 0)');
      bg.addColorStop(1, 'rgba(120, 80, 140, 0.22)');
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, S, S);
    }
    ctx.restore();
    return;
  }
  // 별빛 램프 — 방을 밤빛으로 덮고 램프 불빛 + 별가루
  const g = ctx.createLinearGradient(x, y, x, y + S);
  g.addColorStop(0, hexA(def.top, 0.62));
  g.addColorStop(1, hexA(def.bottom, 0.74));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = g;
  ctx.fillRect(x, y, S, S);
  ctx.restore();
  // 램프 빛무리 (협탁 쪽)
  const lampX = x + S * 0.3;
  const lampY = y + S * 0.58;
  const rg = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, S * 0.5);
  rg.addColorStop(0, hexA(def.glow ?? '#FFE08A', 0.66));
  rg.addColorStop(0.45, hexA(def.glow ?? '#FFE08A', 0.24));
  rg.addColorStop(1, hexA(def.glow ?? '#FFE08A', 0));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = rg;
  ctx.fillRect(x, y, S, S);
  ctx.restore();
  // 별가루
  const rnd = mulberry32(31);
  for (let i = 0; i < 16; i++) {
    const sx = x + S * (0.08 + rnd() * 0.84);
    const sy = y + S * (0.06 + rnd() * 0.6);
    const tw = 0.55 + 0.45 * Math.sin(now / 520 + i * 1.7);
    const r = S * (0.008 + rnd() * 0.01);
    starPath(ctx, sx, sy, 4, r * (1 + tw * 0.7), r * 0.36, -Math.PI / 2);
    ctx.fillStyle = `rgba(255, 240, 170, ${0.45 + tw * 0.5})`;
    ctx.fill();
  }
  ctx.restore();
}

export interface HotelierRoomDrawOpts {
  /** 반짝임 애니메이션 시간 */
  now?: number;
  /** 빈 진열 자리에 점선 표시를 그릴지 (2단계) */
  showEmptySpots?: boolean;
  /** 지금 고른 자리 — 테두리 강조 */
  activeSpot?: string | null;
  /** 앨범 작품 id → 미리 그려 둔 작품 그림 (없으면 직업 메달) */
  workImages?: Record<string, HTMLImageElement | HTMLCanvasElement | undefined>;
  /** 자리 이름 알약을 보여 줄지 (2단계) */
  labels?: boolean;
  /** 바깥 테두리 색 (null 이면 기본) */
  frame?: string | null;
  /** 진열 자리 표시를 건너뛸지 (앨범 썸네일) */
  hideMarkers?: boolean;
}

/** 객실 장면 하나를 정사각 상자 (x, y, S) 안에 그린다 — 테마 · 침구 · 조명 · 진열 자리 6곳 */
export function drawHotelierRoom(
  ctx: CanvasRenderingContext2D,
  raw: HotelierWorkPayload,
  x: number,
  y: number,
  S: number,
  opts: HotelierRoomDrawOpts = {},
): void {
  const payload = sanitizeHotelierPayload(raw);
  const theme = HOTELIER_THEME_BY_ID[payload.theme] ?? HOTELIER_THEMES[0];
  const radius = S * 0.085;
  const now = opts.now ?? 0;
  ctx.save();
  rrPath(ctx, x, y, S, S, radius);
  ctx.clip();
  // 1) 테마 객실 그림 (침구 색을 물들인 버전) — 디오라마 뒤로 테마 빛깔의 부드러운 방 창문 배경
  {
    const [r, g, b] = hexToRgb(theme.color);
    const light = `rgb(${Math.round(r + (255 - r) * 0.66)},${Math.round(g + (255 - g) * 0.66)},${Math.round(b + (255 - b) * 0.66)})`;
    const bgGrad = ctx.createLinearGradient(x, y, x, y + S);
    bgGrad.addColorStop(0, light);
    bgGrad.addColorStop(0.6, '#FFF7E8');
    bgGrad.addColorStop(1, '#F4E6D0');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, S, S);
  }
  const room = getTintedRoom(payload.theme, payload.bedding);
  if (room) {
    ctx.drawImage(room as CanvasImageSource, x, y, S, S);
  }
  // 2) 진열 자리 6곳 — 내 작품과 기본 소품
  for (const spotId of Object.keys(HOTELIER_SPOT_BY_ID)) {
    const spot = HOTELIER_SPOT_BY_ID[spotId];
    const cx = x + spot.x * S;
    const cy = y + spot.y * S;
    const size = spot.size * S;
    const placed = payload.placements.find((p) => p.spot === spot.id);
    if (placed) {
      if (placed.kind === 'work') {
        const img = placed.workId ? opts.workImages?.[placed.workId] : undefined;
        drawHotelierWorkPlate(ctx, placed.workJob, cx, cy, size, img ?? null, { shadow: true });
      } else {
        drawHotelierProp(ctx, placed.prop, cx, cy, size, y + (HOTELIER_SPOT_GROUND[spot.id] ?? spot.y) * S);
      }
    } else if (opts.showEmptySpots && !opts.hideMarkers) {
      ensureHotelierMarker(ctx);
      const active = opts.activeSpot === spot.id;
      ctx.save();
      ctx.setLineDash([size * 0.16, size * 0.14]);
      ctx.lineWidth = active ? Math.max(2.4, S * 0.011) : Math.max(1.6, S * 0.006);
      ctx.strokeStyle = active ? 'rgba(255, 250, 235, 0.98)' : 'rgba(255, 252, 240, 0.8)';
      ctx.fillStyle = active ? 'rgba(255, 246, 214, 0.32)' : 'rgba(255, 252, 240, 0.16)';
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      // 가운데 + 표시
      ctx.strokeStyle = active ? '#FFF3C4' : 'rgba(255, 252, 240, 0.92)';
      ctx.lineWidth = Math.max(2.2, S * 0.011);
      ctx.lineCap = 'round';
      const pdot = size * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx - pdot, cy);
      ctx.lineTo(cx + pdot, cy);
      ctx.moveTo(cx, cy - pdot);
      ctx.lineTo(cx, cy + pdot);
      ctx.stroke();
      ctx.restore();
      if (opts.labels) {
        ctx.save();
        ctx.font = `700 ${Math.max(11, S * 0.036)}px ${HOTELIER_FONT}`;
        const label = spot.name;
        const tw = ctx.measureText(label).width;
        const fs = Math.max(11, S * 0.036);
        const px = Math.max(x + S * 0.03, Math.min(x + S * 0.97 - tw - fs, cx - tw / 2 - fs * 0.5));
        const py = Math.min(y + S * 0.93 - fs * 1.5, cy + size * 0.44);
        rrPath(ctx, px, py, tw + fs, fs * 1.55, fs * 0.78);
        ctx.fillStyle = active ? 'rgba(255, 241, 201, 0.96)' : 'rgba(255, 251, 240, 0.86)';
        ctx.fill();
        ctx.fillStyle = active ? '#7A4E12' : '#6B5233';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + (tw + fs) / 2, py + fs * 0.8);
        ctx.restore();
      }
    }
  }
  // 3) 조명 분위기
  drawHotelierLight(ctx, payload.light, x, y, S, now);
  ctx.restore();

  // 바깥 테두리
  ctx.save();
  rrPath(ctx, x, y, S, S, radius);
  ctx.strokeStyle = opts.frame ?? 'rgba(255, 253, 248, 0.94)';
  ctx.lineWidth = opts.frame ? Math.max(3, S * 0.018) : Math.max(2, S * 0.013);
  ctx.stroke();
  ctx.restore();
}

// 빈 자리 점선 원은 장면 위에 흰색이 잘 보이도록 옅은 어두운 테두리를 한 번 더 두른다
function ensureHotelierMarker(_ctx: CanvasRenderingContext2D): void {
  /* 자리 표시 스타일은 drawHotelierRoom 안에서 직접 그린다 */
}

// ──────────────────────────────────────────────────────────
// 3단계 — 웰컴 카드 · 룸서비스 키 태그
// ──────────────────────────────────────────────────────────
/** 룸서비스 키 태그(객실 열쇠 카드) — 리본·실링 색과 테마 색으로 꾸민다 */
export function drawHotelierKeyTag(
  ctx: CanvasRenderingContext2D,
  raw: HotelierWorkPayload,
  cx: number,
  cy: number,
  W: number,
  H: number,
  rotate = -0.16,
): void {
  const payload = sanitizeHotelierPayload(raw);
  const theme = HOTELIER_THEME_BY_ID[payload.theme] ?? HOTELIER_THEMES[0];
  const seal = HOTELIER_SEAL_BY_ID[payload.seal] ?? HOTELIER_SEAL_BY_ID.rose;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotate);
  // 그림자
  const sh = ctx.createRadialGradient(0, H * 0.52, 0, 0, H * 0.52, W * 0.9);
  sh.addColorStop(0, 'rgba(50, 36, 22, 0.34)');
  sh.addColorStop(1, 'rgba(50, 36, 22, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(0, H * 0.5, W * 0.62, H * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  // 카드 본체
  const r = W * 0.16;
  rrPath(ctx, -W / 2, -H / 2, W, H, r);
  const g = ctx.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
  g.addColorStop(0, '#FFFBF2');
  g.addColorStop(0.5, '#FFF3DC');
  g.addColorStop(1, hexA(theme.color, 0.75));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = theme.accent ?? '#8A6A44';
  ctx.lineWidth = Math.max(1.8, W * 0.035);
  ctx.stroke();
  // 안쪽 테두리
  rrPath(ctx, -W / 2 + W * 0.07, -H / 2 + H * 0.045, W * 0.86, H * 0.91, r * 0.8);
  ctx.strokeStyle = hexA(seal.dark, 0.42);
  ctx.lineWidth = Math.max(1, W * 0.016);
  ctx.setLineDash([W * 0.06, W * 0.05]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 위쪽 구멍 + 리본 끈
  const holeY = -H / 2 + H * 0.11;
  ctx.beginPath();
  ctx.arc(0, holeY, W * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = '#F3E8D2';
  ctx.fill();
  ctx.strokeStyle = hexA(seal.dark, 0.7);
  ctx.lineWidth = Math.max(1.4, W * 0.025);
  ctx.stroke();
  // 리본 줄 + 나비 매듭
  ctx.strokeStyle = seal.hex;
  ctx.lineWidth = Math.max(2.2, W * 0.055);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, holeY + W * 0.06);
  ctx.quadraticCurveTo(0, holeY - W * 0.05, 0, holeY - W * 0.14);
  ctx.stroke();
  for (const dir of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(dir * W * 0.16, holeY - W * 0.2, W * 0.17, W * 0.095, dir * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = hexA(seal.light, 0.95);
    ctx.fill();
    ctx.strokeStyle = seal.dark;
    ctx.lineWidth = Math.max(1.2, W * 0.02);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, holeY - W * 0.17, W * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = seal.hex;
  ctx.fill();
  // 열쇠 그림
  const ky = -H * 0.05;
  ctx.save();
  ctx.strokeStyle = '#C99A3E';
  ctx.fillStyle = '#E8C15E';
  ctx.lineWidth = Math.max(2, W * 0.055);
  ctx.beginPath();
  ctx.arc(-W * 0.09, ky - H * 0.085, W * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-W * 0.015, ky - H * 0.02);
  ctx.lineTo(W * 0.215, ky + H * 0.13);
  ctx.stroke();
  ctx.lineWidth = Math.max(2, W * 0.045);
  ctx.beginPath();
  ctx.moveTo(W * 0.12, ky + H * 0.068);
  ctx.lineTo(W * 0.05, ky + H * 0.125);
  ctx.moveTo(W * 0.175, ky + H * 0.102);
  ctx.lineTo(W * 0.105, ky + H * 0.158);
  ctx.stroke();
  ctx.restore();
  // 글씨 — 구름 호텔 · 객실 번호 (카드 폭을 넘지 않게 자동으로 줄인다)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#6B5233';
  {
    const name = '구름 호텔';
    let fs = Math.max(10, W * 0.17);
    ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
    while (fs > 8 && ctx.measureText(name).width > W * 0.8) {
      fs *= 0.92;
      ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
    }
    ctx.fillText(name, 0, H * 0.24);
  }
  ctx.fillStyle = hexA(theme.accent ?? '#8A6A44', 0.95);
  {
    const room = 'ROOM 101';
    let fs = Math.max(11, W * 0.22);
    ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
    while (fs > 8 && ctx.measureText(room).width > W * 0.8) {
      fs *= 0.92;
      ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
    }
    ctx.fillText(room, 0, H * 0.365);
  }
  ctx.restore();
}

/**
 * 웰컴 카드 + 룸서비스 키 태그를 사각형 (x, y, W, H) 안에 그린다.
 *  - 왼쪽: 웰컴 카드(리본 띠 · 문구 · 실링 스탬프)와 그 앞에 놓인 웰컴 기프트
 *  - 오른쪽: 구름 호텔 룸서비스 키 태그
 */
export function drawHotelierWelcome(
  ctx: CanvasRenderingContext2D,
  raw: HotelierWorkPayload,
  x: number,
  y: number,
  W: number,
  H: number,
  opts: { shadow?: boolean } = {},
): void {
  const payload = sanitizeHotelierPayload(raw);
  const card = HOTELIER_CARD_BY_ID[payload.card] ?? HOTELIER_CARD_BY_ID.welcome;
  const seal = HOTELIER_SEAL_BY_ID[payload.seal] ?? HOTELIER_SEAL_BY_ID.rose;
  const gift = HOTELIER_GIFT_BY_ID[payload.gift] ?? HOTELIER_GIFT_BY_ID.macaron;
  const theme = HOTELIER_THEME_BY_ID[payload.theme] ?? HOTELIER_THEMES[0];

  ctx.save();
  // 카드 그림자
  if (opts.shadow !== false) {
    const sh = ctx.createRadialGradient(x + W * 0.42, y + H * 0.95, 0, x + W * 0.42, y + H * 0.95, W * 0.72);
    sh.addColorStop(0, 'rgba(70, 50, 30, 0.3)');
    sh.addColorStop(1, 'rgba(70, 50, 30, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(x + W * 0.42, y + H * 0.94, W * 0.66, H * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // ── 웰컴 카드 본체 ──
  const cx0 = x + W * 0.02;
  const cy0 = y + H * 0.04;
  const cw = W * 0.66;
  const ch = H * 0.9;
  const cr = cw * 0.07;
  // 뒤 시트(살짝 비뚤어진 종이 한 장)
  ctx.save();
  ctx.translate(cx0 + cw * 0.52, cy0 + ch * 0.5);
  ctx.rotate(0.035);
  rrPath(ctx, -cw * 0.52, -ch * 0.5, cw * 1.02, ch * 1.0, cr);
  ctx.fillStyle = '#F3E4C8';
  ctx.fill();
  ctx.restore();
  rrPath(ctx, cx0, cy0, cw, ch, cr);
  const cg = ctx.createLinearGradient(cx0, cy0, cx0 + cw * 0.4, cy0 + ch);
  cg.addColorStop(0, '#FFFCF4');
  cg.addColorStop(0.6, '#FFF8EA');
  cg.addColorStop(1, '#F9EED8');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160, 128, 84, 0.45)';
  ctx.lineWidth = Math.max(1.2, W * 0.006);
  ctx.stroke();
  // 카드 안쪽 점선 테두리
  rrPath(ctx, cx0 + cw * 0.05, cy0 + ch * 0.03, cw * 0.9, ch * 0.94, cr * 0.7);
  ctx.strokeStyle = hexA(seal.dark, 0.35);
  ctx.lineWidth = Math.max(1, W * 0.0045);
  ctx.setLineDash([W * 0.02, W * 0.016]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 위쪽 리본 띠 (실링 색)
  ctx.save();
  rrPath(ctx, cx0, cy0, cw, ch, cr);
  ctx.clip();
  const bandH = ch * 0.12;
  const bg = ctx.createLinearGradient(cx0, 0, cx0 + cw, 0);
  bg.addColorStop(0, seal.light);
  bg.addColorStop(0.5, seal.hex);
  bg.addColorStop(1, seal.dark);
  ctx.fillStyle = bg;
  ctx.fillRect(cx0, cy0, cw, bandH);
  // 띠 아래 물결 물결
  ctx.fillStyle = hexA(seal.light, 0.9);
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.arc(cx0 + cw * (0.06 + i * 0.11), cy0 + bandH, cw * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 띠 글씨
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(11, cw * 0.085)}px ${HOTELIER_FONT}`;
  ctx.fillStyle = 'rgba(255, 252, 244, 0.96)';
  ctx.fillText('WELCOME CARD', cx0 + cw * 0.5, cy0 + bandH * 0.5);
  ctx.restore();
  // 문구 — 카드 가운데
  const textTop = cy0 + ch * 0.2;
  const textBottom = cy0 + ch * 0.58;
  const maxTW = cw * 0.82;
  let fs = cw * 0.135;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let lines: string[] = [card.text];
  for (let k = 0; k < 16; k++) {
    ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
    const lh = fs * 1.2;
    const wrapped = wrapHotelierWords(ctx, card.text, maxTW, 2);
    const fits = wrapped.every((l) => ctx.measureText(l).width <= maxTW) && wrapped.length * lh <= textBottom - textTop;
    if (fits) {
      lines = wrapped;
      break;
    }
    fs *= 0.92;
    lines = wrapped;
  }
  ctx.font = `700 ${fs}px ${HOTELIER_FONT}`;
  ctx.fillStyle = '#5B4326';
  const lh = fs * 1.2;
  const startY = textTop + (textBottom - textTop) / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx0 + cw * 0.5, startY + i * lh));
  // 작은 둘째 줄
  ctx.font = `600 ${Math.max(11, cw * 0.075)}px ${HOTELIER_FONT}`;
  ctx.fillStyle = '#9A845F';
  ctx.fillText(card.sub, cx0 + cw * 0.5, cy0 + ch * 0.635);
  // 구분 점선
  ctx.strokeStyle = 'rgba(180, 150, 110, 0.5)';
  ctx.lineWidth = Math.max(1, W * 0.004);
  ctx.setLineDash([W * 0.012, W * 0.014]);
  ctx.beginPath();
  ctx.moveTo(cx0 + cw * 0.12, cy0 + ch * 0.69);
  ctx.lineTo(cx0 + cw * 0.88, cy0 + ch * 0.69);
  ctx.stroke();
  ctx.setLineDash([]);
  // 실링 스탬프 (오른쪽 아래 모서리)
  const sx = cx0 + cw * 0.82;
  const sy = cy0 + ch * 0.86;
  const sr = cw * 0.115;
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fillStyle = seal.dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = seal.hex;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 0.58, 0, Math.PI * 2);
  ctx.strokeStyle = hexA('#FFF8EA', 0.85);
  ctx.lineWidth = Math.max(1, sr * 0.12);
  ctx.stroke();
  starPath(ctx, sx, sy, 5, sr * 0.42, sr * 0.19, -Math.PI / 2);
  ctx.fillStyle = hexA('#FFF8EA', 0.95);
  ctx.fill();
  ctx.restore();
  // 작은 콘페티 점
  const rnd = mulberry32(71);
  for (let i = 0; i < 10; i++) {
    const px = cx0 + cw * (0.08 + rnd() * 0.84);
    const py = cy0 + ch * (0.16 + rnd() * 0.74);
    ctx.beginPath();
    ctx.arc(px, py, cw * (0.006 + rnd() * 0.008), 0, Math.PI * 2);
    ctx.fillStyle = hexA(i % 2 ? theme.color : seal.hex, 0.3);
    ctx.fill();
  }

  // ── 웰컴 기프트 (카드 앞쪽 아래) ──
  const gSize = W * 0.36;
  const gx = x + W * 0.14;
  const gy = y + H * 0.83;
  const gsh = ctx.createRadialGradient(gx, gy + gSize * 0.34, 0, gx, gy + gSize * 0.34, gSize * 0.5);
  gsh.addColorStop(0, 'rgba(60, 40, 24, 0.34)');
  gsh.addColorStop(1, 'rgba(60, 40, 24, 0)');
  ctx.fillStyle = gsh;
  ctx.beginPath();
  ctx.ellipse(gx, gy + gSize * 0.34, gSize * 0.46, gSize * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  const gimg = getImage(gift.asset);
  if (isDrawable(gimg)) {
    ctx.drawImage(gimg, gx - gSize / 2, gy - gSize / 2, gSize, gSize);
  } else {
    ctx.beginPath();
    ctx.arc(gx, gy, gSize * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#EADFC9';
    ctx.fill();
  }
  // 기프트 이름표
  ctx.save();
  ctx.font = `700 ${Math.max(11, W * 0.036)}px ${HOTELIER_FONT}`;
  const glabel = `웰컴 기프트 · ${gift.name}`;
  const gw = ctx.measureText(glabel).width + W * 0.05;
  const gpx = gx - gw / 2;
  const gpy = gy + gSize * 0.4;
  rrPath(ctx, gpx, gpy, gw, W * 0.075, W * 0.038);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
  ctx.fill();
  ctx.strokeStyle = hexA(seal.dark, 0.4);
  ctx.lineWidth = Math.max(1, W * 0.004);
  ctx.stroke();
  ctx.fillStyle = '#6B5233';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glabel, gx, gpy + W * 0.0375 + 0.5);
  ctx.restore();

  // ── 룸서비스 키 태그 (오른쪽) ──
  drawHotelierKeyTag(ctx, payload, x + W * 0.845, y + H * 0.47, W * 0.27, H * 0.56, -0.15);
  ctx.restore();
}

// ──────────────────────────────────────────────────────────
// 앨범·결과·선물 미리보기 — 정사각 작품 카드 (객실 장면 + 작은 웰컴 카드 띠)
// ──────────────────────────────────────────────────────────
export function renderHotelierCanvas(
  payload: HotelierWorkPayload,
  size: number,
  workImages?: Record<string, HTMLImageElement | HTMLCanvasElement | undefined>,
): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const p = sanitizeHotelierPayload(payload);
  // 따뜻한 종이 카드 바탕
  rrPath(ctx, 0, 0, size, size, size * 0.09);
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#FFF8EA');
  bg.addColorStop(0.6, '#FBEED8');
  bg.addColorStop(1, '#F0E2CC');
  ctx.fillStyle = bg;
  ctx.fill();
  const rnd = mulberry32(53);
  for (let i = 0; i < 20; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * size, rnd() * size, size * (0.006 + rnd() * 0.01), 0, Math.PI * 2);
    ctx.fillStyle = hexA(i % 2 ? '#5FBFB3' : '#F2B84B', 0.16);
    ctx.fill();
  }
  // 객실 장면 크게
  const S = size * 0.8;
  const rx = (size - S) / 2;
  const ry = size * 0.055;
  ctx.save();
  const sh = ctx.createRadialGradient(size / 2, ry + S + size * 0.02, 0, size / 2, ry + S + size * 0.02, S * 0.6);
  sh.addColorStop(0, 'rgba(70, 50, 30, 0.3)');
  sh.addColorStop(1, 'rgba(70, 50, 30, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(size / 2, ry + S + size * 0.02, S * 0.55, size * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawHotelierRoom(ctx, p, rx, ry, S, { hideMarkers: true, now: 0, workImages });
  // 아래 띠 — 웰컴 기프트 · 실링 색 · 내 작품 수
  const by = size * 0.885;
  const seal = HOTELIER_SEAL_BY_ID[p.seal] ?? HOTELIER_SEAL_BY_ID.rose;
  const gift = HOTELIER_GIFT_BY_ID[p.gift] ?? HOTELIER_GIFT_BY_ID.macaron;
  const giftImg = getImage(gift.asset);
  const gsz = size * 0.13;
  if (isDrawable(giftImg)) ctx.drawImage(giftImg, size * 0.3 - gsz / 2, by - gsz / 2, gsz, gsz);
  // 실링 스탬프
  ctx.beginPath();
  ctx.arc(size * 0.44, by, size * 0.038, 0, Math.PI * 2);
  ctx.fillStyle = seal.dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.44, by, size * 0.027, 0, Math.PI * 2);
  ctx.fillStyle = seal.hex;
  ctx.fill();
  // 웰컴 카드 미니 띠 (오른쪽)
  const cardDef = HOTELIER_CARD_BY_ID[p.card] ?? HOTELIER_CARD_BY_ID.welcome;
  ctx.save();
  rrPath(ctx, size * 0.5, by - size * 0.048, size * 0.4, size * 0.096, size * 0.045);
  ctx.fillStyle = '#FFFBF2';
  ctx.fill();
  ctx.strokeStyle = hexA(seal.dark, 0.55);
  ctx.lineWidth = Math.max(1, size * 0.008);
  ctx.stroke();
  ctx.font = `700 ${Math.max(9, size * 0.05)}px ${HOTELIER_FONT}`;
  ctx.fillStyle = '#5B4326';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(wrapHotelierText(ctx, cardDef.text, size * 0.36, 1)[0] ?? cardDef.text, size * 0.7, by + 0.5);
  ctx.restore();
  // 모서리 반짝이
  starPath(ctx, size * 0.9, size * 0.08, 4, size * 0.045, size * 0.015, -Math.PI / 2);
  ctx.fillStyle = '#F2C75C';
  ctx.fill();
  if (hotelierWorkCount(p) > 0) {
    starPath(ctx, size * 0.08, size * 0.9, 4, size * 0.032, size * 0.011, -Math.PI / 2);
    ctx.fillStyle = '#5FBFB3';
    ctx.fill();
  }
  return canvas;
}

/** 투명 버전 — 광장·진열대·선물 미리보기용 '객실 열쇠 카드' 토큰 */
export function renderHotelierTransparentCanvas(raw: HotelierWorkPayload, size: number): HTMLCanvasElement {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const payload = sanitizeHotelierPayload(raw);
  const S = size;
  // 뒤에 은은한 따뜻한 빛무리
  const g = ctx.createRadialGradient(S * 0.5, S * 0.52, 0, S * 0.5, S * 0.52, S * 0.5);
  g.addColorStop(0, 'rgba(255, 244, 220, 0.92)');
  g.addColorStop(0.6, 'rgba(255, 236, 200, 0.45)');
  g.addColorStop(1, 'rgba(255, 236, 200, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  drawHotelierKeyTag(ctx, payload, S * 0.5, S * 0.5, S * 0.56, S * 0.78, -0.12);
  return canvas;
}

export function renderHotelierDataUrl(
  payload: HotelierWorkPayload,
  size: number,
  workImages?: Record<string, HTMLImageElement | HTMLCanvasElement | undefined>,
): string {
  return renderHotelierCanvas(payload, size, workImages).toDataURL('image/png');
}

/** 작품 한 줄 요약 (미리보기 캡션·테스트용) */
export function hotelierArtLabel(payload: HotelierWorkPayload): string {
  const p = sanitizeHotelierPayload(payload);
  const t = HOTELIER_THEME_BY_ID[p.theme]?.name ?? '객실';
  const b = HOTELIER_BEDDING_BY_ID[p.bedding]?.name ?? '침구';
  const l = HOTELIER_LIGHT_BY_ID[p.light]?.name ?? '조명';
  const c = HOTELIER_CARD_BY_ID[p.card]?.name ?? '웰컴 카드';
  const g = HOTELIER_GIFT_BY_ID[p.gift]?.name ?? '웰컴 기프트';
  return `${t} · ${b} · ${l} · ${c} · ${g} · 진열 ${p.placements.length}곳`;
}

/** 기본 제목 (화면·테스트 공용) */
export function hotelierTitle(payload: Pick<HotelierWorkPayload, 'theme' | 'gift'>): string {
  return suggestHotelierTitle(payload);
}

/** 작품 대표 색 (화면 띠 장식용 — 테스트에서도 쓴다) */
export function hotelierSwatches(payload: HotelierWorkPayload): string[] {
  return hotelierColors(sanitizeHotelierPayload(payload));
}

// 좋아요(heart) 아이콘 모양 하나를 내보내 두면 다른 화면에서도 재사용한다
export function drawHotelierHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  heartPath(ctx, cx, cy, size);
  ctx.fill();
}
