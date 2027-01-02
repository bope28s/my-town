/**
 * v3.0 (Phase 4 · 축 2) — ‘그날의 한 컷’ 템플릿 5종 + 실제 광장 무대 자리.
 *
 * · 각 템플릿은 `anchors: Partial<Record<WorkKind, TableauSlot>>` (그 직업이 참여했을 때만 쓰는 자리),
 *   `baseProps` (참여 0명이어도 장면을 완성하는 고정 소품), `minParticipants: 1` 을 가진다.
 * · 빈 슬롯·점선 실루엣·“아직 비어 있어요” 필드/문구는 **없다**(금지).
 * · composeTableau(domain/tableaus.ts)가 참여자만으로 장면을 배치한다:
 *     1명 → 그 작품을 장면 중심에 크게 + baseProps 로 완성
 *     2명 이상 → 각자 anchors 자리로 퍼지고, 참여 수에 맞춰 간격·크기를 재배치.
 */
import type { TableauHostKind, TableauSlot, WorkKind } from '../domain/types';

export type TableauPropKind =
  | 'stage'
  | 'mat'
  | 'arch'
  | 'banner'
  | 'lantern'
  | 'balloon'
  | 'cakeTable'
  | 'candle'
  | 'easel'
  | 'note'
  | 'starlight'
  | 'pennant'
  | 'basket'
  | 'flowerPot'
  | 'giftBox';

export interface TableauBaseProp {
  kind: TableauPropKind;
  /** 장면(16:9) 안 중심 좌표 0~1 */
  x: number;
  y: number;
  scale: number;
}

export interface TableauTemplate {
  templateId: string;
  title: string;
  hostKind: TableauHostKind;
  /** 주최 크루·손님 이름 (없으면 마을 친구들) */
  hostName: string;
  /** 광장·한 컷 위에 뜨는 축하 한 줄 */
  extraLine: string;
  /** 한 컷 배경 그라디언트(위 → 아래)와 은은한 빛 */
  bg: { top: string; bottom: string; glow: string };
  /** 참여한 직업만 쓰는 자리 — 빈 슬롯 없음 */
  anchors: Partial<Record<WorkKind, TableauSlot>>;
  /** 참여 0명이어도 장면을 완성하는 고정 소품 */
  baseProps: TableauBaseProp[];
  minParticipants: number;
}

/** 직업별 기본 자막 — 템플릿 anchors.caption 이 없을 때 */
export const JOB_TABLEAU_CAPTION: Record<WorkKind, string> = {
  baker: '빵집의 구운 간식',
  florist: '꽃집의 꽃다발',
  vet: '동물병원의 케어 카드',
  fashion: '부티크의 옷',
  farmer: '농장의 수확 바구니',
  artist: '화실의 그림',
  composer: '음악실의 노래',
  stargazer: '천문대의 별자리',
  teacher: '학교의 3컷 동화책',
  hotelier: '호텔의 객실 카드',
};

function slot(jobId: WorkKind, x: number, y: number, scale: number, caption: string): TableauSlot {
  return { jobId, x, y, scale, caption };
}

export const TABLETAU_TEMPLATES: Record<string, TableauTemplate> = {
  // R1 — 루나의 작은 별빛 음악회 (별지기 + 작곡가)
  'tableau-luna-concert': {
    templateId: 'tableau-luna-concert',
    title: '루나의 작은 별빛 음악회',
    hostKind: 'concert',
    hostName: '루나',
    extraLine: '별빛 아래, 마을의 작은 음악회가 시작됐어요!',
    bg: { top: '#2B2A5E', bottom: '#6A5AA6', glow: '#FFE9A8' },
    anchors: {
      stargazer: slot('stargazer', 0.24, 0.6, 0.92, '별지기의 별자리 그릇'),
      composer: slot('composer', 0.5, 0.54, 1.0, '작곡가의 별빛 노래'),
      baker: slot('baker', 0.74, 0.63, 0.86, '빵집의 음악회 간식'),
      florist: slot('florist', 0.86, 0.72, 0.8, '꽃집의 무대 꽃다발'),
      artist: slot('artist', 0.1, 0.72, 0.76, '화실의 음악회 그림'),
      teacher: slot('teacher', 0.66, 0.33, 0.72, '학교의 별빛 동화책'),
      fashion: slot('fashion', 0.34, 0.32, 0.72, '부티크의 무대 의상'),
      farmer: slot('farmer', 0.14, 0.42, 0.72, '농장의 수확 바구니'),
      hotelier: slot('hotelier', 0.9, 0.42, 0.7, '호텔의 별빛 객실 카드'),
      vet: slot('vet', 0.8, 0.32, 0.7, '동물병원의 케어 카드'),
    },
    baseProps: [
      { kind: 'starlight', x: 0.5, y: 0.2, scale: 1 },
      { kind: 'stage', x: 0.5, y: 0.8, scale: 1 },
      { kind: 'lantern', x: 0.1, y: 0.5, scale: 0.8 },
      { kind: 'lantern', x: 0.9, y: 0.5, scale: 0.8 },
      { kind: 'note', x: 0.62, y: 0.3, scale: 0.8 },
      { kind: 'note', x: 0.38, y: 0.24, scale: 0.65 },
    ],
    minParticipants: 1,
  },

  // R2 — 토토의 생일 파티 (미나·토토 + 빵집)
  'tableau-toto-birthday': {
    templateId: 'tableau-toto-birthday',
    title: '토토의 생일 파티',
    hostKind: 'birthday',
    hostName: '토토',
    extraLine: '토토가 환하게 웃었어요! 다 함께 생일을 축하해요!',
    bg: { top: '#FDEBCB', bottom: '#F5B79E', glow: '#FFF2C9' },
    anchors: {
      baker: slot('baker', 0.5, 0.64, 1.05, '빵집의 생일 케이크'),
      florist: slot('florist', 0.22, 0.68, 0.86, '꽃집의 축하 꽃다발'),
      fashion: slot('fashion', 0.78, 0.68, 0.86, '부티크의 파티 의상'),
      artist: slot('artist', 0.14, 0.44, 0.78, '화실의 파티 초대 그림'),
      composer: slot('composer', 0.86, 0.44, 0.78, '작곡가의 생일 축하 노래'),
      stargazer: slot('stargazer', 0.5, 0.3, 0.78, '별지기의 생일 별자리'),
      teacher: slot('teacher', 0.32, 0.34, 0.74, '학교의 생일 축하 동화책'),
      farmer: slot('farmer', 0.68, 0.34, 0.74, '농장의 싱싱한 과일 바구니'),
      vet: slot('vet', 0.9, 0.72, 0.72, '동물병원의 아기 동물 친구'),
      hotelier: slot('hotelier', 0.1, 0.72, 0.72, '호텔의 생일 객실 카드'),
    },
    baseProps: [
      { kind: 'pennant', x: 0.5, y: 0.12, scale: 1 },
      { kind: 'balloon', x: 0.08, y: 0.36, scale: 0.9 },
      { kind: 'balloon', x: 0.92, y: 0.36, scale: 0.9 },
      { kind: 'cakeTable', x: 0.5, y: 0.84, scale: 1 },
      { kind: 'candle', x: 0.4, y: 0.76, scale: 0.8 },
      { kind: 'candle', x: 0.6, y: 0.76, scale: 0.8 },
      { kind: 'giftBox', x: 0.3, y: 0.82, scale: 0.8 },
      { kind: 'giftBox', x: 0.7, y: 0.82, scale: 0.8 },
    ],
    minParticipants: 1,
  },

  // R3 — 첫 수확 감사 피크닉 (농부)
  'tableau-harvest-picnic': {
    templateId: 'tableau-harvest-picnic',
    title: '첫 수확 감사 피크닉',
    hostKind: 'picnic',
    hostName: '단비',
    extraLine: '첫 수확을 함께 나눠 먹는 포근한 피크닉이 열렸어요!',
    bg: { top: '#E8F3D6', bottom: '#F6E3B8', glow: '#FFF6D8' },
    anchors: {
      farmer: slot('farmer', 0.5, 0.6, 1.05, '농장의 첫 수확 바구니'),
      baker: slot('baker', 0.24, 0.66, 0.86, '빵집의 피크닉 빵'),
      florist: slot('florist', 0.76, 0.66, 0.86, '꽃집의 들꽃 다발'),
      artist: slot('artist', 0.12, 0.44, 0.76, '화실의 들판 그림'),
      composer: slot('composer', 0.88, 0.44, 0.76, '음악실의 피크닉 노래'),
      teacher: slot('teacher', 0.36, 0.34, 0.72, '학교의 수확 동화책'),
      stargazer: slot('stargazer', 0.64, 0.34, 0.72, '천문대의 가을 별자리'),
      hotelier: slot('hotelier', 0.9, 0.72, 0.7, '호텔의 들꽃 객실 카드'),
      vet: slot('vet', 0.1, 0.72, 0.7, '동물병원의 아기 토끼 카드'),
      fashion: slot('fashion', 0.5, 0.3, 0.68, '부티크의 나들이 옷'),
    },
    baseProps: [
      { kind: 'starlight', x: 0.8, y: 0.14, scale: 0.55 },
      { kind: 'mat', x: 0.5, y: 0.8, scale: 1 },
      { kind: 'basket', x: 0.26, y: 0.82, scale: 0.85 },
      { kind: 'flowerPot', x: 0.74, y: 0.82, scale: 0.85 },
      { kind: 'pennant', x: 0.5, y: 0.14, scale: 0.7 },
    ],
    minParticipants: 1,
  },

  // R4 — 꽃 피는 날의 작은 전시회 (예술가 + 꽃집)
  'tableau-flower-exhibit': {
    templateId: 'tableau-flower-exhibit',
    title: '꽃 피는 날의 작은 전시회',
    hostKind: 'exhibit',
    hostName: '루루',
    extraLine: '꽃과 그림, 도자기와 동화가 광장에 나란히 피었어요!',
    bg: { top: '#FCE8F1', bottom: '#E4F1E3', glow: '#FFF7E2' },
    anchors: {
      artist: slot('artist', 0.5, 0.58, 1.05, '화실의 꽃 그림과 도자기'),
      florist: slot('florist', 0.26, 0.66, 0.88, '꽃집의 봄 꽃다발'),
      teacher: slot('teacher', 0.74, 0.66, 0.88, '학교의 꽃 3컷 동화책'),
      baker: slot('baker', 0.14, 0.44, 0.76, '빵집의 꽃 모양 쿠키'),
      composer: slot('composer', 0.86, 0.44, 0.76, '음악실의 봄 노래'),
      stargazer: slot('stargazer', 0.36, 0.34, 0.72, '천문대의 꽃 별자리'),
      fashion: slot('fashion', 0.64, 0.34, 0.72, '부티크의 꽃잎 옷'),
      farmer: slot('farmer', 0.88, 0.72, 0.7, '농장의 봄꽃 화분'),
      hotelier: slot('hotelier', 0.12, 0.72, 0.7, '호텔의 꽃 객실 카드'),
      vet: slot('vet', 0.5, 0.3, 0.68, '동물병원의 꽃밭 산책 카드'),
    },
    baseProps: [
      { kind: 'arch', x: 0.5, y: 0.36, scale: 1 },
      { kind: 'mat', x: 0.5, y: 0.82, scale: 1 },
      { kind: 'flowerPot', x: 0.18, y: 0.82, scale: 0.85 },
      { kind: 'flowerPot', x: 0.82, y: 0.82, scale: 0.85 },
      { kind: 'easel', x: 0.88, y: 0.58, scale: 0.7 },
    ],
    minParticipants: 1,
  },

  // R5 — 마을 별빛 축제 (온 마을 10곳)
  'tableau-starlight-festival': {
    templateId: 'tableau-starlight-festival',
    title: '마을 별빛 축제',
    hostKind: 'festival',
    hostName: '마을 친구들',
    extraLine: '열 가게의 재능이 모여 마을 별빛 축제가 환하게 빛났어요!',
    bg: { top: '#1E2856', bottom: '#4A4C97', glow: '#FFE9A8' },
    anchors: {
      baker: slot('baker', 0.2, 0.64, 0.86, '빵집의 축제 간식'),
      florist: slot('florist', 0.32, 0.68, 0.84, '꽃집의 축제 꽃 장식'),
      artist: slot('artist', 0.43, 0.58, 0.86, '화실의 축제 배너 그림'),
      farmer: slot('farmer', 0.57, 0.68, 0.84, '농장의 수확 바구니'),
      composer: slot('composer', 0.7, 0.6, 0.9, '음악실의 축제 피날레 노래'),
      stargazer: slot('stargazer', 0.86, 0.46, 0.86, '천문대의 별빛 별자리'),
      teacher: slot('teacher', 0.14, 0.42, 0.8, '학교의 축제 3컷 동화책'),
      fashion: slot('fashion', 0.68, 0.32, 0.78, '부티크의 무대 의상'),
      vet: slot('vet', 0.33, 0.38, 0.76, '동물병원의 아기 동물 친구'),
      hotelier: slot('hotelier', 0.86, 0.74, 0.76, '호텔의 별빛 객실 카드'),
    },
    baseProps: [
      { kind: 'starlight', x: 0.5, y: 0.16, scale: 1 },
      { kind: 'stage', x: 0.5, y: 0.84, scale: 1.08 },
      { kind: 'banner', x: 0.5, y: 0.28, scale: 1 },
      { kind: 'lantern', x: 0.06, y: 0.55, scale: 0.85 },
      { kind: 'lantern', x: 0.94, y: 0.55, scale: 0.85 },
      { kind: 'note', x: 0.6, y: 0.22, scale: 0.8 },
      { kind: 'pennant', x: 0.5, y: 0.06, scale: 0.9 },
    ],
    minParticipants: 1,
  },
};

/** 알 수 없는 템플릿이 와도 장면이 비지 않게 — 별빛 축제 템플릿으로 대체 */
export const DEFAULT_TABLEAU_TEMPLATE_ID = 'tableau-starlight-festival';

export function tableauTemplateOf(templateId: string | null | undefined): TableauTemplate {
  if (templateId && TABLETAU_TEMPLATES[templateId]) return TABLETAU_TEMPLATES[templateId];
  return TABLETAU_TEMPLATES[DEFAULT_TABLEAU_TEMPLATE_ID];
}

/** 한 컷 id → 연작 id 매핑(호환: 연작 없이 한 컷만 있을 때도 템플릿을 찾는다) */
export function tableauTemplateIdForSeries(seriesTemplateId: string | null | undefined): string | null {
  if (!seriesTemplateId) return null;
  const map: Record<string, string> = {
    'series-luna-concert': 'tableau-luna-concert',
    'series-toto-birthday': 'tableau-toto-birthday',
    'series-harvest-picnic': 'tableau-harvest-picnic',
    'series-flower-exhibit': 'tableau-flower-exhibit',
    'series-starlight-festival': 'tableau-starlight-festival',
  };
  return map[seriesTemplateId] ?? null;
}

/**
 * 실제 마을 광장에 놓는 참여 가게 작품 자리(월드 좌표).
 * 광장(중심 1077,822 · rx378·ry212) 안에서 분수(1040,787)·성장 무대(1040,640)·꽃 화단·광장 전시 3칸
 * (966·1022·1078, 900~912)·손님 자리·미나 산책 타원을 비켜선 빈 돌판이다.
 * 참여한 가게 수만큼만 앞에서부터 쓴다 — 쓰지 않는 자리는 아무것도 그리지 않는다(빈 슬롯 없음).
 */
export const PLAZA_STAGE_SPOTS: Array<{ x: number; y: number }> = [
  { x: 980, y: 752 },
  { x: 1108, y: 738 },
  { x: 1178, y: 800 },
  { x: 1150, y: 868 },
  { x: 902, y: 752 },
  { x: 1216, y: 916 },
  { x: 840, y: 792 },
  { x: 1060, y: 700 },
  { x: 936, y: 946 },
  { x: 1226, y: 742 },
];

/** 광장 무대에 모여든 크루·주최 친구들의 자리(월드 좌표) — 참여 크루 수만큼만 쓴다 */
export const PLAZA_STAGE_CROWD_SPOTS: Array<{ x: number; y: number }> = [
  { x: 1012, y: 808 },
  { x: 1096, y: 824 },
  { x: 958, y: 836 },
  { x: 1130, y: 780 },
  { x: 1030, y: 742 },
  { x: 900, y: 836 },
  { x: 1186, y: 850 },
  { x: 870, y: 760 },
  { x: 1110, y: 900 },
  { x: 1012, y: 944 },
];

/** 무대 중앙 좌표 — 저녁 불빛·음표·별빛 하늘이 모이는 곳 */
export const PLAZA_STAGE_CENTER = { x: 1077, y: 800 };
