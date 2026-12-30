import type { AnyWorkPayload, Work } from '../domain/types';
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

export function renderWorkCanvas(payload: AnyWorkPayload, size: number): HTMLCanvasElement {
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
      return renderHotelierCanvas(payload, size);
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

export function renderWorkDataUrl(payload: AnyWorkPayload, size: number): string {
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
      return renderHotelierDataUrl(payload, size);
  }
}

export function workPayloadOf(w: Work): AnyWorkPayload | null {
  return isWorkPayload(w.payload) ? w.payload : null;
}
