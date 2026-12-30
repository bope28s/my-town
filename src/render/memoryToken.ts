/**
 * v3 5단계 — 추억첩의 작품 스타일 토큰을 보기 좋은 색·이름으로 푸는 도우미.
 * 원본 작품 페이로드 없이 저장된 작은 토큰(look·colors)만으로 미니 카드를 그린다.
 */
import type { MemoryWorkToken } from '../domain/types';
import { CAKE_CREAM_BY_ID, CAKE_SPONGES, DISH_COLOR_BY_ID, ICING_BY_ID, SPONGE_BY_ID } from '../data/baker';
import { FLOWER_BY_ID } from '../data/florist';
import { BASE_BY_ID, COLOR_BY_ID, DYE_BY_ID } from '../data/fashion';
import { ARTIST_COLOR_BY_ID, FIRED_BY_ID as ARTIST_FIRED_BY_ID, POTTERY_FORM_BY_ID as ARTIST_POTTERY_FORM_BY_ID, STENCIL_BY_ID as ARTIST_STENCIL_BY_ID, TOPIC_BY_ID as ARTIST_TOPIC_BY_ID } from '../data/artist';
import { CROP_BY_ID as FARMER_CROP_BY_ID } from '../data/farmer';
import { INSTRUMENT_BY_ID as COMPOSER_INSTRUMENT_BY_ID, PITCH_BY_INDEX as COMPOSER_PITCH_BY_INDEX } from '../data/composer';
import { STARGAZER_CONSTELLATION_BY_ID as STARGAZER_CONSTELLATION_MAP } from '../data/stargazer';
import { TEACHER_HERO_BY_ID as TEACHER_HERO_MAP } from '../data/teacher';
import { HOTELIER_THEME_BY_ID as HOTELIER_THEME_MAP } from '../data/hotelier';

const FLORIST_TOKEN_HEX: Record<string, string> = {
  cream: '#F4EBDD',
  pink: '#F2C4CE',
  mint: '#BEDFD2',
  sky: '#BFE3F2',
  sage: '#A8BCA1',
  butter: '#F0D58C',
  lavender: '#C9B6EF',
  green: '#8FB97D',
  silver: '#B8C4C0',
  heart: '#7FA96F',
  terracotta: '#D4957A',
  peach: '#FFB585',
  berry: '#D3729E',
};

const VET_CARD_HEX: Record<string, string> = {
  heart: '#F6A6B0',
  star: '#F4CE5A',
  paw: '#C9A876',
  rainbow: '#A8BCA1',
};

export interface MemoryWorkView {
  swatches: string[];
  lookLabel: string;
}

export function memoryWorkView(token: MemoryWorkToken): MemoryWorkView {
  const swatches = token.colors
    .map((c) => {
      if (token.jobId === 'baker') {
        if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
        return SPONGE_BY_ID[c]?.base ?? CAKE_CREAM_BY_ID[c]?.base ?? ICING_BY_ID[c]?.base ?? DISH_COLOR_BY_ID[c]?.base;
      }
      if (token.jobId === 'florist') return FLORIST_TOKEN_HEX[c];
      if (token.jobId === 'vet') return /^#[0-9a-fA-F]{6}$/.test(c) ? c : VET_CARD_HEX[c];
      if (token.jobId === 'artist') return ARTIST_COLOR_BY_ID[c]?.hex ?? ARTIST_FIRED_BY_ID[c]?.mid;
      if (token.jobId === 'farmer') return FARMER_CROP_BY_ID[c]?.hex;
      if (token.jobId === 'composer') return COMPOSER_PITCH_BY_INDEX[Number(c)]?.hex ?? c;
      if (token.jobId === 'stargazer') return c;
      if (token.jobId === 'teacher') return c;
      if (token.jobId === 'hotelier') return c;
      return COLOR_BY_ID[c]?.hex ?? DYE_BY_ID[c]?.hex;
    })
    .filter((c): c is string => !!c)
    .slice(0, 3);

  let lookLabel: string = token.look;
  if (token.jobId === 'baker') lookLabel = SPONGE_BY_ID[token.look]?.short ? `${SPONGE_BY_ID[token.look].short} 케이크` : '단면 케이크';
  else if (token.jobId === 'florist') lookLabel = FLOWER_BY_ID[token.look]?.name ?? '꽃';
  else if (token.jobId === 'vet') lookLabel = token.look === 'cat' ? '고양이' : token.look === 'rabbit' ? '토끼' : '강아지';
  else if (token.jobId === 'fashion') lookLabel = BASE_BY_ID[token.look]?.name ?? '의상';
  else if (token.jobId === 'artist') {
    if (token.look.startsWith('pottery:')) lookLabel = `도자기 ${ARTIST_POTTERY_FORM_BY_ID[token.look.slice('pottery:'.length)]?.noun ?? '그릇'}`;
    else if (token.look.startsWith('stencil:')) lookLabel = `${ARTIST_STENCIL_BY_ID[token.look.slice('stencil:'.length)]?.name ?? '그림'} 스텐실`;
    else lookLabel = ARTIST_TOPIC_BY_ID[token.look]?.noun ?? '그림';
  }
  else if (token.jobId === 'farmer') lookLabel = FARMER_CROP_BY_ID[token.look]?.lookLabel ?? '작물';
  else if (token.jobId === 'composer') lookLabel = COMPOSER_INSTRUMENT_BY_ID[token.look]?.name ?? '피아노';
  else if (token.jobId === 'stargazer') lookLabel = STARGAZER_CONSTELLATION_MAP[token.look]?.noun ?? '별자리';
  else if (token.jobId === 'teacher') lookLabel = TEACHER_HERO_MAP[token.look]?.name ?? '주인공';
  else if (token.jobId === 'hotelier') lookLabel = HOTELIER_THEME_MAP[token.look]?.name ?? '호텔 객실';

  return { swatches, lookLabel };
}

/** 추억첩 토큰이 옛 모양이어도 깨지지 않게 쓰는 기본 스폰지 목록 (다른 곳에서 쓰지 않으면 tree-shake) */
export const MEMORY_SPONGE_IDS = CAKE_SPONGES.map((s) => s.id);
