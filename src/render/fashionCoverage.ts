import type { FashionWorkPayload } from '../domain/types';
import { COLOR_BY_ID, FASHION_COLORS, type FashionEvidence } from '../data/fashion';
import { hasImage } from '../assets';
import { drawFashionBase, renderFashionLayer } from './fashion';

/** 픽셀 측정 해상도 — 512 캔버스를 절반으로 줄여도 붓 점·지우개 자국 판정에 충분하다 */
const MEASURE_SIZE = 256;

/** 이 브라우저에서 의상 실루엣 픽셀을 잴 수 있는지 (개발용 node 테스트에서는 false) */
export function canMeasureFashionPixels(base: string): boolean {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return false;
  return hasImage(`fashion/base-${base}.png`);
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const PALETTE_RGB = FASHION_COLORS.map((c) => ({ id: c.id, rgb: hexToRgb(COLOR_BY_ID[c.id]?.hex ?? c.hex) }));

function nearestColorId(r: number, g: number, b: number): string {
  let best = PALETTE_RGB[0]?.id ?? 'pink';
  let bestD = Infinity;
  for (const c of PALETTE_RGB) {
    const dr = r - c.rgb[0];
    const dg = g - c.rgb[1];
    const db = b - c.rgb[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < bestD) {
      bestD = d;
      best = c.id;
    }
  }
  return best;
}

/**
 * 의상 실루엣(마스크) 안쪽에 실제로 남아 있는 색상 픽셀 비율과
 * 장식이 의상 위에 놓였는지를 캔버스 픽셀로 잰다.
 *  - renderFashionLayer 가 붓질·패턴을 그린 뒤 의상 알파로 destination-in 마스킹하므로
 *    남아 있는 알파 픽셀 = 지우개까지 반영된 실제 색칠 픽셀이다.
 *  - 지우개로 모두 지우면 해당 색 비율이 0 이 되어 조건이 풀린다.
 */
export function measureFashionEvidence(payload: FashionWorkPayload): FashionEvidence {
  const S = MEASURE_SIZE;
  const layer = renderFashionLayer(payload.base, payload.strokes, payload.patterns, S);
  const lctx = layer.getContext('2d');
  const mask = document.createElement('canvas');
  mask.width = S;
  mask.height = S;
  const mctx = mask.getContext('2d');
  if (!lctx || !mctx) return { source: 'fallback' };
  drawFashionBase(mctx, payload.base, S);
  const layerData = lctx.getImageData(0, 0, S, S).data;
  const maskData = mctx.getImageData(0, 0, S, S).data;

  let clothPixels = 0;
  for (let i = 3; i < maskData.length; i += 4) if (maskData[i] > 128) clothPixels += 1;
  if (clothPixels < 50) return { source: 'fallback' };

  const counts: Record<string, number> = {};
  for (let i = 0; i < layerData.length; i += 4) {
    if (layerData[i + 3] < 128) continue;
    const id = nearestColorId(layerData[i], layerData[i + 1], layerData[i + 2]);
    counts[id] = (counts[id] ?? 0) + 1;
  }
  const colorRatio: Record<string, number> = {};
  for (const c of FASHION_COLORS) colorRatio[c.id] = (counts[c.id] ?? 0) / clothPixels;

  const alphaAt = (x: number, y: number): number => {
    const ix = Math.max(0, Math.min(S - 1, Math.round(x * S)));
    const iy = Math.max(0, Math.min(S - 1, Math.round(y * S)));
    return maskData[(iy * S + ix) * 4 + 3];
  };
  const decoOnCloth = payload.decos.map((d) => alphaAt(d.x, d.y) > 32);

  return { source: 'pixels', clothPixels, colorRatio, decoOnCloth };
}
