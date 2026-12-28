import type { BakerWorkPayload } from '../domain/types';
import {
  drawCake,
  getCakeToppingCanvas,
  getDishCanvas,
  renderCakeCanvas,
  renderCakeDataUrl,
  renderCakeTransparentCanvas,
  renderCakeWholeDataUrl,
  topNormOf,
  cakeGeom,
} from './cake';

/**
 * 빵집 2차 개편 — 예전 이름 호환용 진입점.
 * 실제 그리기는 `render/cake.ts`(단면 케이크 렌더러)가 맡는다.
 */
export { drawCake, getDishCanvas, getCakeToppingCanvas, renderCakeWholeDataUrl, topNormOf, cakeGeom };

export function isBakerPayload(p: unknown): p is BakerWorkPayload {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return o.kind === 'baker' && Array.isArray(o.layers) && Array.isArray(o.toppings);
}

/** 앨범·결과·선물 미리보기용 — 단면을 잘라 보여 주는 케이크 카드 */
export function renderBakerCanvas(payload: BakerWorkPayload, size: number): HTMLCanvasElement {
  return renderCakeCanvas(payload, size);
}

export function renderBakerDataUrl(payload: BakerWorkPayload, size: number): string {
  return renderCakeDataUrl(payload, size);
}

/** 진열대·광장·실내 진열용 — 투명 배경 단면 케이크 */
export function renderPastryTransparentCanvas(payload: BakerWorkPayload, size: number): HTMLCanvasElement {
  return renderCakeTransparentCanvas(payload, size);
}

// ── 예전 이름 호환 (쿠키 시절 크림 배치 상수 — 옛 테스트·도구가 참조) ──
export const CREAM_LAYOUT: Record<'cookie' | 'toast' | 'heart' | 'star', { w: number; dx: number; dy: number }> = {
  cookie: { w: 0.76, dx: 0, dy: -0.02 },
  toast: { w: 0.75, dx: 0, dy: -0.02 },
  heart: { w: 0.71, dx: 0, dy: 0 },
  star: { w: 0.62, dx: 0, dy: 0.0 },
};

export function creamPlacement(shape: string, cookieCx: number, cookieCy: number, cookieW: number): { cx: number; cy: number; w: number } {
  const L = CREAM_LAYOUT[shape as keyof typeof CREAM_LAYOUT] ?? CREAM_LAYOUT.cookie;
  return { cx: cookieCx + L.dx * cookieW, cy: cookieCy + L.dy * cookieW, w: cookieW * L.w };
}
