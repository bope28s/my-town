import type { ArtistWorkPayload } from '../domain/types';
import { ARTIST_COLORS, RATIO_BY_ID, type ArtistEvidence } from '../data/artist';
import { renderArtistPaintLayer } from './artist';

/**
 * v3 6단계 — 예술가 색 조건 판정 증거.
 * 브라우저에서는 물감 레이어(획·번짐, 지우개 반영)를 작게 그려 실제로 캔버스에 남은 색 픽셀 비율을 잰다.
 * (스탬프 PNG 는 물감 색으로 물들여 찍는 장식이라 색 면적 판정에서는 제외한다 — 획·번짐만 센다.)
 */

const MEASURE_W = 160;
const COLOR_TOLERANCE = 46;

export function canMeasureArtistPixels(): boolean {
  return typeof document !== 'undefined';
}

export function measureArtistEvidence(payload: ArtistWorkPayload): ArtistEvidence {
  if (typeof document === 'undefined') return { source: 'fallback' };
  try {
    const aspect = RATIO_BY_ID[payload.ratio]?.aspect ?? 1;
    const W = MEASURE_W;
    const H = Math.max(40, Math.round(W / aspect));
    const paintMarks = payload.marks.filter((m) => m.kind !== 'stamp');
    const layer = renderArtistPaintLayer(paintMarks, W, H);
    const ctx = layer.getContext('2d');
    if (!ctx) return { source: 'fallback' };
    const data = ctx.getImageData(0, 0, W, H).data;
    const palette = ARTIST_COLORS.map((c) => {
      const h = c.hex.replace('#', '');
      return { id: c.id, r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    });
    const counts: Record<string, number> = {};
    const total = W * H;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 36) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      let bestId: string | null = null;
      let bestD = COLOR_TOLERANCE;
      for (const p of palette) {
        const d = Math.abs(r - p.r) + Math.abs(g - p.g) + Math.abs(b - p.b);
        if (d < bestD) {
          bestD = d;
          bestId = p.id;
        }
      }
      if (bestId) counts[bestId] = (counts[bestId] ?? 0) + 1;
    }
    const ratio: Record<string, number> = {};
    for (const [id, n] of Object.entries(counts)) ratio[id] = n / total;
    return { source: 'pixels', colorRatio: ratio };
  } catch {
    return { source: 'fallback' };
  }
}
