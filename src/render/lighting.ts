/**
 * v2.4 (Phase 3 · 축 5) — 조명 렌더(Canvas2D) : 불빛 번짐(glow) · 오후 긴 그림자.
 *
 *  · glow 는 흰색 방사형 그라디언트 텍스처 한 장(`glowTileCanvas`)을 모든 불빛이 공유하고,
 *    스프라이트의 tint(색)·alpha·크기로 불빛마다 다르게 그린다(일반 알파 블렌딩 — 소프트웨어 GL 안전).
 *  · 긴 그림자는 지면(groundLayer) 바로 위, 깊이 레이어 아래에 까는 옅은 타원 그라디언트.
 */
import type { LongShadowSpec } from '../data/lighting';
import { makeSurface } from './canvas';

const hex = (color: number): string => `#${(color >>> 0).toString(16).padStart(6, '0')}`;

export interface GlowSprite {
  canvas: HTMLCanvasElement;
  /** 월드 좌표 기준 캔버스 왼쪽 위 */
  left: number;
  top: number;
  /** 월드 좌표 크기 */
  w: number;
  h: number;
}

/**
 * 불빛 공용 텍스처 — 흰색 방사형 그라디언트 한 장(128×128)을 모든 glow 가 공유하고
 * 스프라이트의 tint(색)·alpha·크기로 불빛마다 다르게 그린다.
 *  · 불빛 15개마다 큰 캔버스 텍스처를 새로 올리지 않아 가볍고, 소프트웨어 GL 에서도 안전하다.
 *  · [0]=밝은 중심 → 0.42에서 55% → 가장자리 0(투명).
 */
export function glowTileCanvas(): HTMLCanvasElement {
  if (sharedGlowTile) return sharedGlowTile;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.42, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 128, 128);
  sharedGlowTile = c;
  return c;
}
let sharedGlowTile: HTMLCanvasElement | null = null;

const shadowCache = new Map<string, GlowSprite>();

/** 오후의 긴 그림자 하나 — 오른쪽 아래로 비스듬히 늘어진 옅은 타원 */
export function renderLongShadowSprite(s: LongShadowSpec): GlowSprite {
  const key = `${Math.round(s.x)}:${Math.round(s.y)}:${Math.round(s.rx)}:${Math.round(s.ry)}`;
  const hit = shadowCache.get(key);
  if (hit) return hit;
  const pad = 12;
  const left = s.x - s.rx - pad;
  const top = s.y - s.ry - pad;
  const w = s.rx * 2 + pad * 2;
  const h = s.ry * 2 + pad * 2;
  const { canvas, ctx } = makeSurface(w, h, 2);
  const cx = s.x - left;
  const cy = s.y - top;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.28); // 왼쪽 위 햇살 → 오른쪽 아래로 살짝 기울인 그림자
  ctx.scale(s.rx, s.ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.05);
  g.addColorStop(0, 'rgba(96,58,22,0.22)');
  g.addColorStop(0.55, 'rgba(96,58,22,0.11)');
  g.addColorStop(1, 'rgba(96,58,22,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const out: GlowSprite = { canvas, left, top, w, h };
  if (shadowCache.size > 120) shadowCache.clear();
  shadowCache.set(key, out);
  return out;
}

/** 테스트·검증용 캐시 비우기 */
export function clearLightingCache(): void {
  shadowCache.clear();
}

export { hex as lightingHex };
