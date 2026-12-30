import type { AnyWorkPayload, JobId, Work } from '../domain/types';
import { renderBakerCanvas, renderBakerDataUrl, renderPastryTransparentCanvas } from './pastry';
import { renderFloristCanvas, renderFloristDataUrl, renderFloristTransparentCanvas } from './florist';
import { renderVetCanvas, renderVetDataUrl, renderVetTransparentCanvas } from './vet';
import { renderFashionCanvas, renderFashionDataUrl, renderFashionTransparentCanvas } from './fashion';
import { renderArtistCanvas, renderArtistDataUrl, renderArtistTransparentCanvas } from './artist';
import { renderFarmerCanvas, renderFarmerDataUrl, renderFarmerTransparentCanvas } from './farmer';
import { renderComposerCanvas, renderComposerDataUrl, renderComposerTransparentCanvas } from './composer';
import { renderStargazerCanvas, renderStargazerDataUrl, renderStargazerTransparentCanvas } from './stargazer';
import { renderTeacherCanvas, renderTeacherDataUrl, renderTeacherTransparentCanvas } from './teacher';
import { renderHotelierCanvas, renderHotelierDataUrl, renderHotelierTransparentCanvas } from './hotelier';

/** 모든 직업 작품을 한 곳에서 렌더링한다 (앨범·결과·진열장·선물 미리보기 공통) */
export function isWorkPayload(p: unknown): p is AnyWorkPayload {
  if (!p || typeof p !== 'object') return false;
  const k = (p as { kind?: unknown }).kind;
  return k === 'baker' || k === 'florist' || k === 'vet' || k === 'fashion' || k === 'artist' || k === 'farmer' || k === 'composer' || k === 'stargazer' || k === 'teacher' || k === 'hotelier';
}

/** 호텔리어 객실처럼 다른 작품을 안에 품는 작품의 미리보기용 작품 그림 지도 */
export type WorkImageMap = Record<string, HTMLImageElement | HTMLCanvasElement | undefined>;

/** 호텔리어 payload 가 진열한 내 작품들의 직업 id — 그 직업 에셋까지 준비해야 실제 작품이 그려진다 */
export function workPlacedJobIds(payload: AnyWorkPayload): JobId[] {
  if (payload.kind !== 'hotelier') return [];
  const raw = (payload as unknown as { placements?: unknown }).placements;
  if (!Array.isArray(raw)) return [];
  const ids = new Set<JobId>();
  for (const pl of raw) {
    if (!pl || typeof pl !== 'object') continue;
    const p = pl as { kind?: unknown; workJob?: unknown };
    if (p.kind === 'work' && typeof p.workJob === 'string') ids.add(p.workJob as JobId);
  }
  return [...ids].sort();
}

/**
 * 호텔리어 객실 작품이 진열한 내 작품(placements[].workId)을 실제 작품 그림으로 그려 넣기 위한 지도.
 * 작품을 찾지 못하거나 그릴 수 없으면 그리지 않고(호출부에서 직업 메달로 대체).
 */
export function workImagesForPayload(
  payload: AnyWorkPayload,
  works: readonly Work[] | null | undefined,
  size = 220,
): WorkImageMap | undefined {
  if (payload.kind !== 'hotelier' || !works || works.length === 0) return undefined;
  const raw = (payload as unknown as { placements?: unknown }).placements;
  if (!Array.isArray(raw)) return undefined;
  const byId = new Map(works.map((w) => [w.id, w]));
  const map: WorkImageMap = {};
  for (const pl of raw) {
    if (!pl || typeof pl !== 'object') continue;
    const p = pl as { kind?: unknown; workId?: unknown; workJob?: unknown };
    if (p.kind !== 'work' || typeof p.workId !== 'string') continue;
    if (map[p.workId]) continue;
    const w = byId.get(p.workId);
    if (!w) continue;
    const wp = workPayloadOf(w);
    if (!wp || wp.kind === 'hotelier') continue;
    try {
      map[p.workId] = renderWorkCanvas(wp, size);
    } catch {
      /* 그릴 수 없으면 비워 둔다 — 직업 메달로 대체 */
    }
  }
  return map;
}

export function renderWorkCanvas(payload: AnyWorkPayload, size: number, workImages?: WorkImageMap): HTMLCanvasElement {
  switch (payload.kind) {
    case 'baker':
      return renderBakerCanvas(payload, size);
    case 'florist':
      return renderFloristCanvas(payload, size);
    case 'vet':
      return renderVetCanvas(payload, size);
    case 'fashion':
      return renderFashionCanvas(payload, size);
    case 'artist':
      return renderArtistCanvas(payload, size);
    case 'farmer':
      return renderFarmerCanvas(payload, size);
    case 'composer':
      return renderComposerCanvas(payload, size);
    case 'stargazer':
      return renderStargazerCanvas(payload, size);
    case 'teacher':
      return renderTeacherCanvas(payload, size);
    case 'hotelier':
      return renderHotelierCanvas(payload, size, workImages);
  }
}

export function renderWorkTransparentCanvas(payload: AnyWorkPayload, size: number): HTMLCanvasElement {
  switch (payload.kind) {
    case 'baker':
      return renderPastryTransparentCanvas(payload, size);
    case 'florist':
      return renderFloristTransparentCanvas(payload, size);
    case 'vet':
      return renderVetTransparentCanvas(payload, size);
    case 'fashion':
      return renderFashionTransparentCanvas(payload, size);
    case 'artist':
      return renderArtistTransparentCanvas(payload, size);
    case 'farmer':
      return renderFarmerTransparentCanvas(payload, size);
    case 'composer':
      return renderComposerTransparentCanvas(payload, size);
    case 'stargazer':
      return renderStargazerTransparentCanvas(payload, size);
    case 'teacher':
      return renderTeacherTransparentCanvas(payload, size);
    case 'hotelier':
      return renderHotelierTransparentCanvas(payload, size);
  }
}

export function renderWorkDataUrl(payload: AnyWorkPayload, size: number, workImages?: WorkImageMap): string {
  switch (payload.kind) {
    case 'baker':
      return renderBakerDataUrl(payload, size);
    case 'florist':
      return renderFloristDataUrl(payload, size);
    case 'vet':
      return renderVetDataUrl(payload, size);
    case 'fashion':
      return renderFashionDataUrl(payload, size);
    case 'artist':
      return renderArtistDataUrl(payload, size);
    case 'farmer':
      return renderFarmerDataUrl(payload, size);
    case 'composer':
      return renderComposerDataUrl(payload, size);
    case 'stargazer':
      return renderStargazerDataUrl(payload, size);
    case 'teacher':
      return renderTeacherDataUrl(payload, size);
    case 'hotelier':
      return renderHotelierDataUrl(payload, size, workImages);
  }
}

export function workPayloadOf(w: Work): AnyWorkPayload | null {
  return isWorkPayload(w.payload) ? w.payload : null;
}
