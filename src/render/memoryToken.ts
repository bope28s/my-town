/**
 * v3 5단계 — 추억첩의 작품 스타일 토큰을 보기 좋은 색·이름으로 푸는 도우미.
 * 원본 작품 페이로드 없이 저장된 작은 토큰(look·colors)만으로 미니 카드를 그린다.
 */
import type { MemoryWorkToken } from '../domain/types';
import { CREAM_BY_ID, DISH_COLOR_BY_ID, DOUGH_BY_ID, SHAPE_BY_ID } from '../data/baker';
import { FLOWER_BY_ID } from '../data/florist';
import { BASE_BY_ID, COLOR_BY_ID } from '../data/fashion';
import { ARTIST_COLOR_BY_ID, TOPIC_BY_ID as ARTIST_TOPIC_BY_ID } from '../data/artist';
import { CROP_BY_ID as FARMER_CROP_BY_ID } from '../data/farmer';
import { INSTRUMENT_BY_ID as COMPOSER_INSTRUMENT_BY_ID, PITCH_BY_INDEX as COMPOSER_PITCH_BY_INDEX } from '../data/composer';

const FLORIST_TOKEN_HEX: Record<string, string> = {
  // 포장지
  cream: '#F4EBDD',
  pink: '#F2C4CE',
  mint: '#BEDFD2',
  sky: '#BFE3F2',
  // 리본
  sage: '#A8BCA1',
  butter: '#F0D58C',
  lavender: '#C9B6EF',
  // 잎 · 화분
  green: '#8FB97D',
  silver: '#B8C4C0',
  heart: '#7FA96F',
  terracotta: '#D4957A',
};

const VET_CARD_HEX: Record<string, string> = {
  heart: '#F6A6B0',
  star: '#F4CE5A',
  paw: '#C9A876',
  rainbow: '#A8BCA1',
};

export interface MemoryWorkView {
  /** 미니 카드에 찍을 대표 색 견본 (최대 3개) */
  swatches: string[];
  /** 대표 모양 이름 (예: '별 쿠키', '장미', '고양이', '원피스') */
  lookLabel: string;
}

export function memoryWorkView(token: MemoryWorkToken): MemoryWorkView {
  const swatches = token.colors
    .map((c) => {
      if (token.jobId === 'baker') return DOUGH_BY_ID[c]?.base ?? CREAM_BY_ID[c]?.base ?? DISH_COLOR_BY_ID[c]?.base;
      if (token.jobId === 'florist') return FLORIST_TOKEN_HEX[c];
      if (token.jobId === 'vet') return VET_CARD_HEX[c];
      if (token.jobId === 'artist') return ARTIST_COLOR_BY_ID[c]?.hex;
      if (token.jobId === 'farmer') return FARMER_CROP_BY_ID[c]?.hex;
      if (token.jobId === 'composer') return COMPOSER_PITCH_BY_INDEX[Number(c)]?.hex ?? c;
      return COLOR_BY_ID[c]?.hex;
    })
    .filter((c): c is string => !!c)
    .slice(0, 3);

  let lookLabel: string = token.look;
  if (token.jobId === 'baker') lookLabel = SHAPE_BY_ID[token.look]?.name ?? '쿠키';
  else if (token.jobId === 'florist') lookLabel = FLOWER_BY_ID[token.look]?.name ?? '꽃';
  else if (token.jobId === 'vet') lookLabel = token.look === 'cat' ? '고양이' : token.look === 'rabbit' ? '토끼' : '강아지';
  else if (token.jobId === 'fashion') lookLabel = BASE_BY_ID[token.look]?.name ?? '의상';
  else if (token.jobId === 'artist') lookLabel = ARTIST_TOPIC_BY_ID[token.look]?.noun ?? '그림';
  else if (token.jobId === 'farmer') lookLabel = FARMER_CROP_BY_ID[token.look]?.lookLabel ?? '작물';
  else if (token.jobId === 'composer') lookLabel = COMPOSER_INSTRUMENT_BY_ID[token.look]?.name ?? '피아노';

  return { swatches, lookLabel };
}
