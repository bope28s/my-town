import type {
  MissionCondition,
  MissionType,
  OrderCheck,
  TeacherBubbleId,
  TeacherCoverId,
  TeacherCutIndex,
  TeacherEventId,
  TeacherHeroId,
  TeacherPlaceId,
  TeacherRibbonId,
  TeacherStickerId,
  TeacherStickerPlacement,
  TeacherWorkPayload,
} from '../domain/types';
import { josa } from '../domain/josa';

/**
 * 신규 직업 ② 교사(무지개 학교) — 3단계 반짝 3컷 동화 만들기 데이터.
 *
 *  1단계: 동화 카드 고르기 — 주인공 인형(4종) + 장소(4종) + 반짝 사건(4종)을 골라 3컷 이야기 뼈대를 만든다.
 *         (조합마다 자동으로 따뜻한 3줄 동화 문장이 만들어지고, 매번 다른 조합을 유도한다)
 *  2단계: 3컷 장면 꾸미기 — 1컷(시작)·2컷(사건)·3컷(결말)을 오가며 소품 스티커(9종)와 말풍선 문구를 배치한다.
 *         (되돌리기·이 컷 지우기 지원)
 *  3단계: 그림책 표지 & 제본 — 표지 스타일(3종) × 제목 카드(4안) × 책등 리본(4종) × 표지 장식 스티커(9종)로
 *         나만의 3컷 동화책을 완성한다.
 *
 * 기존 8종과 손맛이 겹치지 않도록 '고르기(조합)' → '3컷 꾸미기' → '표지·제본' 으로 이어지는
 * '꾸미기·그리기(A)' 계열의 반복 피로도가 낮은 창의형 미니게임이다.
 */

// ──────────────────────────────────────────────────────────
// 1단계 — 주인공 인형 4종
// ──────────────────────────────────────────────────────────
export interface TeacherHeroDef {
  id: TeacherHeroId;
  /** 카드 이름 (예: 아기 용) */
  name: string;
  /** 동화 속 이름 (예: 꼬물이) */
  call: string;
  hint: string;
  /** 3줄 동화에 쓰는 특징 구 */
  trait: string;
  /** 3D 클레이 인형 에셋 (assets/teacher/ — 런타임 캐시) */
  asset: string;
  /** 기억 카드 대표 색 */
  color: string;
}

export const TEACHER_HEROES: TeacherHeroDef[] = [
  { id: 'dragon', name: '아기 용', call: '꼬물이', hint: '작은 날개를 파닥파닥', trait: '작은 날개를 파닥파닥', asset: 'teacher/hero-dragon.png', color: '#7FCBB8' },
  { id: 'rabbit', name: '달 토끼', call: '방울이', hint: '긴 귀를 쫑긋쫑긋', trait: '긴 귀를 쫑긋쫑긋', asset: 'teacher/hero-rabbit.png', color: '#F2E2BE' },
  { id: 'squirrel', name: '모험 다람쥐', call: '도토리', hint: '탐험 모자를 꾹 눌러쓰고', trait: '탐험 모자를 꾹 눌러쓰고', asset: 'teacher/hero-squirrel.png', color: '#D49A5E' },
  { id: 'cat', name: '별 고양이', call: '별냥이', hint: '별빛 꼬리를 살랑살랑', trait: '별빛 꼬리를 살랑살랑', asset: 'teacher/hero-cat.png', color: '#B7A9DC' },
];
export const TEACHER_HERO_BY_ID: Record<string, TeacherHeroDef> = Object.fromEntries(TEACHER_HEROES.map((h) => [h.id, h]));

// ──────────────────────────────────────────────────────────
// 1단계 — 장소 4종
// ──────────────────────────────────────────────────────────
export interface TeacherPlaceDef {
  id: TeacherPlaceId;
  name: string;
  hint: string;
  /** 3줄 동화 1컷 앞구 — "…에 사는" */
  lead: string;
  /** 3줄 동화 1컷 뒷구 */
  action: string;
  /** 3D 클레이 장면 배경 (정사각 360) */
  asset: string;
  /** 기억 카드 대표 색 */
  color: string;
}

export const TEACHER_PLACES: TeacherPlaceDef[] = [
  { id: 'cabin', name: '숲속 오두막', hint: '나무와 버섯이 둘러싼 아늑한 오두막', lead: '숲속 오두막에 사는', action: '아침마다 숲길을 산책해요.', asset: 'teacher/place-cabin.png', color: '#9FC08A' },
  { id: 'cloud', name: '구름 위 섬', hint: '몽글몽글 구름 위에 떠 있는 작은 섬', lead: '구름 위 섬에 사는', action: '구름 사이를 폴짝폴짝 뛰어놀아요.', asset: 'teacher/place-cloud.png', color: '#A9D3EE' },
  { id: 'train', name: '밤하늘 열차', hint: '별과 달 사이를 달리는 파스텔 기차', lead: '밤하늘 열차를 타고 다니는', action: '오늘도 별을 보러 출발했어요.', asset: 'teacher/place-train.png', color: '#5A5FA8' },
  { id: 'hill', name: '무지개 언덕', hint: '커다란 무지개가 걸린 초록 언덕', lead: '무지개 언덕에 사는', action: '무지개 끝을 찾아 나섰어요.', asset: 'teacher/place-hill.png', color: '#A8D08D' },
];
export const TEACHER_PLACE_BY_ID: Record<string, TeacherPlaceDef> = Object.fromEntries(TEACHER_PLACES.map((p) => [p.id, p]));

// ──────────────────────────────────────────────────────────
// 1단계 — 반짝 사건 4종 (2·3컷 문장을 만든다)
// ──────────────────────────────────────────────────────────
export interface TeacherEventDef {
  id: TeacherEventId;
  name: string;
  /** 제목 카드에 쓰는 짧은 말 (예: 반짝 열쇠) */
  titleNoun: string;
  /** 카드 아이콘 (이모지) */
  icon: string;
  hint: string;
  /** 3줄 동화 2컷(사건) 문장 */
  cut2: (call: string) => string;
  /** 3줄 동화 3컷(결말) 문장 */
  cut3: (call: string) => string;
}

export const TEACHER_EVENTS: TeacherEventDef[] = [
  {
    id: 'lostkey',
    name: '잃어버린 열쇠',
    titleNoun: '반짝 열쇠',
    icon: '🔑',
    hint: '반짝반짝 빛나는 열쇠를 주웠어요',
    cut2: (call) => `그런데 오늘, ${call}${josa(call, '이/가')} 반짝반짝 빛나는 열쇠를 주웠어요. 열쇠에는 작은 하트가 그려져 있었지요.`,
    cut3: (call) => `${call}${josa(call, '을/를')} 따라가 보니 열쇠 주인은 작은 고양이였어요. 열쇠를 돌려주니 고양이가 반갑게 인사했어요.`,
  },
  {
    id: 'footprint',
    name: '수상한 발자국',
    titleNoun: '수수께끼 발자국',
    icon: '👣',
    hint: '동글동글 발자국이 어디론가 이어져요',
    cut2: (call) => `그런데 오늘, ${call}의 발밑에 수상한 발자국이 동글동글 이어져 있었어요! 대체 어디로 가는 걸까요?`,
    cut3: (call) => `발자국을 따라가 보니 작은 고양이가 간식을 먹고 있었어요. ${call}${josa(call, '을/를')} 보고 고맙다고 꼬리를 살랑 흔들었어요.`,
  },
  {
    id: 'singingflower',
    name: '노래하는 꽃',
    titleNoun: '노래하는 꽃',
    icon: '🌸',
    hint: '꽃밭에서 도레미~ 노래가 들려요',
    cut2: () => `그런데 오늘, 꽃밭에서 노래하는 꽃을 만났어요! 작은 꽃이 도레미~ 달콤한 노래를 불렀지요.`,
    cut3: (call) => `노래하는 꽃에게 물을 주자 꽃이 활짝 웃으며 더 신나는 노래를 불렀어요. ${call}에게 참 특별한 하루였어요.`,
  },
  {
    id: 'windletter',
    name: '바람에 날린 편지',
    titleNoun: '바람 편지',
    icon: '✉️',
    hint: '살랑살랑 날아온 편지 한 장',
    cut2: (call) => `그런데 오늘, 바람에 날린 편지 한 장이 ${call}에게 살랑 날아왔어요. 편지에는 반짝이는 별 스티커가 붙어 있었지요.`,
    cut3: (call) => `편지를 따라가 보니 친구가 답장을 기다리고 있었어요. ${call}${josa(call, '이/가')} 편지를 전해 주니 둘 다 환하게 웃었어요.`,
  },
];
export const TEACHER_EVENT_BY_ID: Record<string, TeacherEventDef> = Object.fromEntries(TEACHER_EVENTS.map((e) => [e.id, e]));

// ──────────────────────────────────────────────────────────
// 2단계 — 소품 스티커 9종 · 자리 6곳 · 말풍선 9종
// ──────────────────────────────────────────────────────────
export interface TeacherStickerDef {
  id: TeacherStickerId;
  name: string;
  hint: string;
  asset: string;
}

export const TEACHER_STICKERS: TeacherStickerDef[] = [
  { id: 'key', name: '열쇠', hint: '반짝반짝 황금 열쇠', asset: 'teacher/sticker-key.png' },
  { id: 'star', name: '별', hint: '몽글몽글 노란 별', asset: 'teacher/sticker-star.png' },
  { id: 'umbrella', name: '우산', hint: '주홍빛 장미 우산', asset: 'teacher/sticker-umbrella.png' },
  { id: 'heart', name: '하트', hint: '두근두근 분홍 하트', asset: 'teacher/sticker-heart.png' },
  { id: 'letter', name: '편지', hint: '하트 봉인이 찍힌 편지', asset: 'teacher/sticker-letter.png' },
  { id: 'note', name: '음표', hint: '도레미 민트 음표', asset: 'teacher/sticker-note.png' },
  { id: 'lantern', name: '랜턴', hint: '따뜻한 노란 랜턴', asset: 'teacher/sticker-lantern.png' },
  { id: 'flower', name: '꽃', hint: '웃는 분홍 꽃', asset: 'teacher/sticker-flower.png' },
  { id: 'rainbow', name: '무지개', hint: '구름 위 파스텔 무지개', asset: 'teacher/sticker-rainbow.png' },
];
export const TEACHER_STICKER_BY_ID: Record<string, TeacherStickerDef> = Object.fromEntries(TEACHER_STICKERS.map((s) => [s.id, s]));

/** 2단계 컷 안 소품 스티커 자리 6곳 — 정사각 장면 상자 기준 정규화 좌표 (좌·우 열, 위·가운데·아래) */
export const TEACHER_STICKER_SLOTS: Array<{ x: number; y: number }> = [
  { x: 0.13, y: 0.3 },
  { x: 0.87, y: 0.3 },
  { x: 0.11, y: 0.56 },
  { x: 0.89, y: 0.56 },
  { x: 0.2, y: 0.83 },
  { x: 0.8, y: 0.83 },
];
export const TEACHER_SLOTS_PER_CUT = TEACHER_STICKER_SLOTS.length;

export interface TeacherBubbleDef {
  id: TeacherBubbleId;
  cut: TeacherCutIndex;
  text: string;
}

export const TEACHER_BUBBLES: TeacherBubbleDef[] = [
  { id: 'hello', cut: 0, text: '안녕! 오늘은 어떤 날일까?' },
  { id: 'excited', cut: 0, text: '두근두근, 신난다!' },
  { id: 'curious', cut: 0, text: '어디로 가 볼까?' },
  { id: 'wow', cut: 1, text: '어? 이게 뭐지?' },
  { id: 'aha', cut: 1, text: '찾았다, 반짝반짝!' },
  { id: 'wonder', cut: 1, text: '누가 남긴 걸까?' },
  { id: 'happy', cut: 2, text: '정말 신났어!' },
  { id: 'thanks', cut: 2, text: '고마워, 친구야!' },
  { id: 'bye', cut: 2, text: '또 만나자!' },
];
export const TEACHER_BUBBLE_BY_ID: Record<string, TeacherBubbleDef> = Object.fromEntries(TEACHER_BUBBLES.map((b) => [b.id, b]));

export function teacherBubblesForCut(cut: TeacherCutIndex): TeacherBubbleDef[] {
  return TEACHER_BUBBLES.filter((b) => b.cut === cut);
}

/** 3컷 이름 — 0: 시작 · 1: 사건 · 2: 결말 */
export const TEACHER_CUTS: Array<{ index: TeacherCutIndex; name: string; label: string }> = [
  { index: 0, name: '시작', label: '1컷 · 시작' },
  { index: 1, name: '사건', label: '2컷 · 사건' },
  { index: 2, name: '결말', label: '3컷 · 결말' },
];

// ──────────────────────────────────────────────────────────
// 3단계 — 표지 스타일 3종 · 책등 리본 4종
// ──────────────────────────────────────────────────────────
export interface TeacherCoverDef {
  id: TeacherCoverId;
  name: string;
  /** 완성 이름·기억 카드용 짧은 말 */
  noun: string;
  hint: string;
  /** 표지 바탕색 (위·아래 그라데이션) */
  base: string;
  light: string;
  dark: string;
  /** 테두리·박음질 선 색 */
  trim: string;
  /** 제목 글씨 색 */
  titleInk: string;
  /** 제목 판 색 */
  plate: string;
  plateEdge: string;
}

export const TEACHER_COVERS: TeacherCoverDef[] = [
  { id: 'linen', name: '린넨 양장', noun: '양장본', hint: '포근한 아마 린넨 질감의 양장 표지', base: '#E7DCC4', light: '#F4EDDC', dark: '#C3B08A', trim: '#8A6A44', titleInk: '#5B4326', plate: '#FBF3E1', plateEdge: '#B89B70' },
  { id: 'pastel', name: '파스텔 노트', noun: '파스텔 노트', hint: '알록달록 스프링 파스텔 노트 표지', base: '#FBE6EE', light: '#FFF4F8', dark: '#EFB9CE', trim: '#E38AA9', titleInk: '#A0486B', plate: '#FFFFFF', plateEdge: '#F0A9C3' },
  { id: 'gold', name: '금박 동화책', noun: '금박 동화책', hint: '짙은 숲빛에 금박 테두리를 두른 동화책', base: '#2F5B4E', light: '#3F7564', dark: '#1F4038', trim: '#E7C46A', titleInk: '#F7E3A6', plate: '#284C41', plateEdge: '#E7C46A' },
];
export const TEACHER_COVER_BY_ID: Record<string, TeacherCoverDef> = Object.fromEntries(TEACHER_COVERS.map((c) => [c.id, c]));

export interface TeacherRibbonDef {
  id: TeacherRibbonId;
  name: string;
  hex: string;
  dark: string;
  light: string;
}

export const TEACHER_RIBBONS: TeacherRibbonDef[] = [
  { id: 'red', name: '빨간 리본', hex: '#E07A6E', dark: '#B4574E', light: '#FFC4BC' },
  { id: 'gold', name: '금빛 리본', hex: '#E8C15E', dark: '#B8933C', light: '#FFF0BF' },
  { id: 'mint', name: '민트 리본', hex: '#93D2BE', dark: '#5FA893', light: '#D7F5EB' },
  { id: 'lavender', name: '라벤더 리본', hex: '#B3A5E6', dark: '#8375BE', light: '#E7E1FF' },
];
export const TEACHER_RIBBON_BY_ID: Record<string, TeacherRibbonDef> = Object.fromEntries(TEACHER_RIBBONS.map((r) => [r.id, r]));

// ──────────────────────────────────────────────────────────
// 3줄 동화 문장 · 제목 카드 4안
// ──────────────────────────────────────────────────────────
/** 고른 주인공·장소·사건으로 3컷 동화 문장 3줄을 만든다 (조합마다 다른 문장) */
export function buildTeacherStoryLines(payload: Pick<TeacherWorkPayload, 'hero' | 'place' | 'event'>): [string, string, string] {
  const hero = TEACHER_HERO_BY_ID[payload.hero] ?? TEACHER_HEROES[0];
  const place = TEACHER_PLACE_BY_ID[payload.place] ?? TEACHER_PLACES[0];
  const event = TEACHER_EVENT_BY_ID[payload.event] ?? TEACHER_EVENTS[0];
  const call = hero.call;
  return [
    `${place.lead} ${call}${josa(call, '이/가')} ${hero.trait} ${place.action}`,
    event.cut2(call),
    event.cut3(call),
  ];
}

/** 제목 카드 4안 — 주인공·장소·사건 조합으로 자동으로 만든다 */
export function suggestTeacherTitles(payload: Pick<TeacherWorkPayload, 'hero' | 'place' | 'event'>): [string, string, string, string] {
  const hero = TEACHER_HERO_BY_ID[payload.hero] ?? TEACHER_HEROES[0];
  const place = TEACHER_PLACE_BY_ID[payload.place] ?? TEACHER_PLACES[0];
  const event = TEACHER_EVENT_BY_ID[payload.event] ?? TEACHER_EVENTS[0];
  const clip = (t: string) => (t.length > 18 ? `${t.slice(0, 17)}…` : t);
  const raw = [
    `${hero.call}의 ${event.titleNoun}`,
    `${place.name}의 비밀`,
    `${hero.name} ${hero.call}의 모험`,
    // titleNoun 이 이미 '반짝 열쇠'처럼 반짝을 품고 있으면 겹쳐 쓰지 않는다
    event.titleNoun.includes('반짝') ? `${event.titleNoun} 이야기` : `반짝반짝 ${event.titleNoun} 이야기`,
  ];
  const out: string[] = [];
  for (const t of raw) {
    const c = clip(t);
    if (out.includes(c)) {
      let k = 2;
      while (out.includes(clip(`${c} ${k}`))) k += 1;
      out.push(clip(`${c} ${k}`));
    } else out.push(c);
  }
  return out as [string, string, string, string];
}

export function suggestTeacherTitle(payload: Pick<TeacherWorkPayload, 'hero' | 'place' | 'event' | 'titleIdx'>): string {
  const titles = suggestTeacherTitles(payload);
  const idx = Math.max(0, Math.min(3, Math.floor(Number(payload.titleIdx) || 0)));
  return titles[idx];
}

// ──────────────────────────────────────────────────────────
// 페이로드 기본값 · 정리
// ──────────────────────────────────────────────────────────
export function emptyTeacherPayload(): TeacherWorkPayload {
  return {
    kind: 'teacher',
    hero: 'dragon',
    place: 'cabin',
    event: 'lostkey',
    stickers: [],
    bubbles: [null, null, null],
    bubbleSide: ['left', 'left', 'left'],
    cover: 'linen',
    ribbon: 'red',
    coverSticker: 'none',
    titleIdx: 0,
  };
}

/** 저장·가져오기·불러오기 공통 — 이상한 값은 기본값으로 정리한다 */
export function sanitizeTeacherPayload(p: Partial<TeacherWorkPayload> | null | undefined): TeacherWorkPayload {
  const hero: TeacherHeroId = p && typeof p.hero === 'string' && p.hero in TEACHER_HERO_BY_ID ? (p.hero as TeacherHeroId) : 'dragon';
  const place: TeacherPlaceId = p && typeof p.place === 'string' && p.place in TEACHER_PLACE_BY_ID ? (p.place as TeacherPlaceId) : 'cabin';
  const event: TeacherEventId = p && typeof p.event === 'string' && p.event in TEACHER_EVENT_BY_ID ? (p.event as TeacherEventId) : 'lostkey';
  const rawStickers = Array.isArray(p?.stickers) ? p!.stickers : [];
  const seen = new Set<string>();
  const stickers: TeacherStickerPlacement[] = [];
  for (const s of rawStickers as unknown[]) {
    if (!s || typeof s !== 'object') continue;
    const o = s as { cut?: unknown; slot?: unknown; id?: unknown };
    const cut = Math.floor(Number(o.cut));
    const slot = Math.floor(Number(o.slot));
    const id = typeof o.id === 'string' && o.id in TEACHER_STICKER_BY_ID ? (o.id as TeacherStickerId) : null;
    if (!id) continue;
    if (cut < 0 || cut > 2) continue;
    if (slot < 0 || slot >= TEACHER_SLOTS_PER_CUT) continue;
    const key = `${cut}:${slot}`;
    if (seen.has(key)) continue;
    seen.add(key);
    stickers.push({ cut: cut as TeacherCutIndex, slot, id });
  }
  stickers.sort((a, b) => a.cut - b.cut || a.slot - b.slot);
  const rawBubbles = Array.isArray(p?.bubbles) ? p!.bubbles : [];
  const bubbles: TeacherWorkPayload['bubbles'] = [null, null, null];
  for (let i = 0; i < 3; i++) {
    const b = rawBubbles[i];
    if (typeof b === 'string' && b in TEACHER_BUBBLE_BY_ID && TEACHER_BUBBLE_BY_ID[b].cut === i) {
      bubbles[i] = b as TeacherBubbleId;
    }
  }
  const rawSide = Array.isArray(p?.bubbleSide) ? p!.bubbleSide : [];
  const bubbleSide: TeacherWorkPayload['bubbleSide'] = [
    rawSide[0] === 'right' ? 'right' : 'left',
    rawSide[1] === 'right' ? 'right' : 'left',
    rawSide[2] === 'right' ? 'right' : 'left',
  ];
  const cover: TeacherCoverId = p && typeof p.cover === 'string' && p.cover in TEACHER_COVER_BY_ID ? (p.cover as TeacherCoverId) : 'linen';
  const ribbon: TeacherRibbonId = p && typeof p.ribbon === 'string' && p.ribbon in TEACHER_RIBBON_BY_ID ? (p.ribbon as TeacherRibbonId) : 'red';
  const coverSticker: TeacherStickerId | 'none' =
    p && typeof p.coverSticker === 'string' && (p.coverSticker === 'none' || p.coverSticker in TEACHER_STICKER_BY_ID)
      ? (p.coverSticker as TeacherStickerId | 'none')
      : 'none';
  const rawIdx = Number(p?.titleIdx);
  const titleIdx = Number.isFinite(rawIdx) ? Math.max(0, Math.min(3, Math.floor(rawIdx))) : 0;
  return { kind: 'teacher', hero, place, event, stickers, bubbles, bubbleSide, cover, ribbon, coverSticker, titleIdx };
}

/** 2단계 꾸미기 최소 조건 — 소품 스티커 1개 이상 + 말풍선 1개 이상 */
export function isTeacherDecorated(payload: Pick<TeacherWorkPayload, 'stickers' | 'bubbles'>): boolean {
  return payload.stickers.length > 0 && payload.bubbles.some((b) => !!b);
}

export function teacherStickerCount(payload: TeacherWorkPayload): number {
  return payload.stickers.length;
}

export function teacherBubbleCount(payload: TeacherWorkPayload): number {
  return payload.bubbles.filter((b) => !!b).length;
}

/** 작품에 쓴 대표 색 (기억 카드·토큰용) — 표지 색 · 리본 색 · 주인공 색 */
export function teacherColors(payload: TeacherWorkPayload, max = 3): string[] {
  const out = [
    TEACHER_COVER_BY_ID[payload.cover]?.base,
    TEACHER_RIBBON_BY_ID[payload.ribbon]?.hex,
    TEACHER_HERO_BY_ID[payload.hero]?.color,
  ].filter((c): c is string => !!c);
  return out.slice(0, max);
}

// ──────────────────────────────────────────────────────────
// 1단계 무작위 이야기 — 매번 다른 주인공·장소·사건 조합
// ──────────────────────────────────────────────────────────
export interface TeacherStoryRoll {
  hero: TeacherHeroId;
  place: TeacherPlaceId;
  event: TeacherEventId;
}

export function rollTeacherStory(
  rand: () => number = Math.random,
  opts: { hero?: TeacherHeroId; place?: TeacherPlaceId; event?: TeacherEventId } = {},
): TeacherStoryRoll {
  const pick = <T,>(arr: T[], forced?: T): T => {
    if (forced !== undefined) return forced;
    const i = Math.min(arr.length - 1, Math.floor(rand() * arr.length));
    return arr[i];
  };
  const hero = pick(TEACHER_HEROES.map((h) => h.id), opts.hero);
  const place = pick(TEACHER_PLACES.map((p) => p.id), opts.place);
  const event = pick(TEACHER_EVENTS.map((e) => e.id), opts.event);
  return { hero, place, event };
}

/**
 * v1.1 — 주문 조건(주인공·장소·사건)과 겹치지 않는 새 이야기.
 * 주문 조건을 처음부터 채워 두면 아이가 아무것도 고르지 않았는데 체크리스트에 '했어요!'가 떠서
 * 이미 다 한 것처럼 보인다. 그래서 첫 이야기는 조건과 다른 카드로 시작하고, 아이가 직접 골라야 한다.
 */
export function rollTeacherStoryAvoidingOrder(
  rand: () => number = Math.random,
  opts: { hero?: TeacherHeroId; place?: TeacherPlaceId; event?: TeacherEventId } = {},
): TeacherStoryRoll {
  const roll = rollTeacherStory(rand);
  const shift = <T,>(list: readonly T[], cur: T, avoid?: T): T => {
    if (avoid === undefined || cur !== avoid) return cur;
    const i = list.indexOf(cur);
    return list[(i + 1) % list.length] ?? cur;
  };
  return {
    hero: shift(TEACHER_HEROES.map((h) => h.id), roll.hero, opts.hero),
    place: shift(TEACHER_PLACES.map((p) => p.id), roll.place, opts.place),
    event: shift(TEACHER_EVENTS.map((e) => e.id), roll.event, opts.event),
  };
}

/** 주문의 표지·책등 리본 조건과 겹치지 않는 3단계 기본값 (첫 진입 '했어요!' 예방) */
export function defaultTeacherFinish(ordered: { cover?: TeacherCoverId; ribbon?: TeacherRibbonId }): {
  cover: TeacherCoverId;
  ribbon: TeacherRibbonId;
} {
  const covers = TEACHER_COVERS.map((c) => c.id);
  const ribbons = TEACHER_RIBBONS.map((r) => r.id);
  const pickAvoid = <T,>(list: readonly T[], preferred: T, avoid?: T): T => {
    if (avoid === undefined || preferred !== avoid) return preferred;
    return list.find((x) => x !== avoid) ?? preferred;
  };
  return {
    cover: pickAvoid(covers, 'linen', ordered.cover),
    ribbon: pickAvoid(ribbons, 'red', ordered.ribbon),
  };
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────
export function isTeacherConditionKeyValid(key: string): boolean {
  if (key === 'hero' || key === 'place' || key === 'event' || key === 'cover' || key === 'ribbon' || key === 'sticker' || key === 'coverSticker' || key === 'bubble') {
    return true;
  }
  if (key.startsWith('hero:')) return key.slice(5) in TEACHER_HERO_BY_ID;
  if (key.startsWith('place:')) return key.slice(6) in TEACHER_PLACE_BY_ID;
  if (key.startsWith('event:')) return key.slice(6) in TEACHER_EVENT_BY_ID;
  if (key.startsWith('cover:')) return key.slice(6) in TEACHER_COVER_BY_ID;
  if (key.startsWith('ribbon:')) return key.slice(7) in TEACHER_RIBBON_BY_ID;
  if (key.startsWith('sticker:')) return key.slice(8) in TEACHER_STICKER_BY_ID;
  if (key.startsWith('coverSticker:')) {
    const v = key.slice('coverSticker:'.length);
    return v === 'none' || v in TEACHER_STICKER_BY_ID;
  }
  return false;
}

export function validateTeacherConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isTeacherConditionKeyValid(c.key)) return false;
    const val = String(c.value ?? '');
    if (c.key === 'hero' && !(val in TEACHER_HERO_BY_ID)) return false;
    if (c.key === 'place' && !(val in TEACHER_PLACE_BY_ID)) return false;
    if (c.key === 'event' && !(val in TEACHER_EVENT_BY_ID)) return false;
    if (c.key === 'cover' && !(val in TEACHER_COVER_BY_ID)) return false;
    if (c.key === 'ribbon' && !(val in TEACHER_RIBBON_BY_ID)) return false;
    if (c.key === 'sticker' && val !== 'true' && val !== 'false' && val !== '' && !(val in TEACHER_STICKER_BY_ID)) return false;
    if (c.key === 'coverSticker' && val !== 'none' && !(val in TEACHER_STICKER_BY_ID)) return false;
  }
  return true;
}

export function evaluateTeacherCondition(condition: MissionCondition, payload: TeacherWorkPayload): boolean {
  const key = condition.key;
  const val = String(condition.value ?? '');
  if (key === 'hero') return payload.hero === val;
  if (key.startsWith('hero:')) return payload.hero === key.slice(5);
  if (key === 'place') return payload.place === val;
  if (key.startsWith('place:')) return payload.place === key.slice(6);
  if (key === 'event') return payload.event === val;
  if (key.startsWith('event:')) return payload.event === key.slice(6);
  if (key === 'cover') return payload.cover === val;
  if (key.startsWith('cover:')) return payload.cover === key.slice(6);
  if (key === 'ribbon') return payload.ribbon === val;
  if (key.startsWith('ribbon:')) return payload.ribbon === key.slice(7);
  if (key === 'sticker') {
    if (val === 'false') return payload.stickers.length === 0;
    if (val && val !== 'true' && val in TEACHER_STICKER_BY_ID) return payload.stickers.some((s) => s.id === val);
    return payload.stickers.length > 0;
  }
  if (key.startsWith('sticker:')) {
    const id = key.slice(8);
    return payload.stickers.some((s) => s.id === id);
  }
  if (key === 'coverSticker') return payload.coverSticker === val;
  if (key.startsWith('coverSticker:')) return payload.coverSticker === key.slice('coverSticker:'.length);
  if (key === 'bubble') {
    const has = payload.bubbles.some((b) => !!b);
    return val === 'false' ? !has : has;
  }
  return false;
}

export function evaluateTeacherOrder(conditions: MissionCondition[], payload: TeacherWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateTeacherCondition(c, payload),
  }));
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  조건에 맞는 주인공·장소·사건·표지·리본·표지 스티커를 고르고,
 *  필요하면 소품 스티커(조건 스티커 또는 별)와 말풍선을 첫 컷에 하나 놓아 2단계 최소 조건도 채운다.
 */
export function completeTeacherConditions(payload: TeacherWorkPayload, conditions: MissionCondition[]): TeacherWorkPayload {
  let hero = payload.hero;
  let place = payload.place;
  let event = payload.event;
  let cover = payload.cover;
  let ribbon = payload.ribbon;
  let coverSticker = payload.coverSticker;
  let stickers = [...payload.stickers];
  let bubbles: TeacherWorkPayload['bubbles'] = [...payload.bubbles] as TeacherWorkPayload['bubbles'];
  const addSticker = (id: TeacherStickerId) => {
    if (stickers.some((s) => s.id === id)) return;
    for (let cut = 0 as TeacherCutIndex; cut <= 2; cut++) {
      for (let slot = 0; slot < TEACHER_SLOTS_PER_CUT; slot++) {
        if (!stickers.some((s) => s.cut === cut && s.slot === slot)) {
          stickers.push({ cut, slot, id });
          return;
        }
      }
    }
  };
  for (const c of conditions) {
    const key = c.key;
    const val = String(c.value ?? '');
    if (key === 'hero' && val in TEACHER_HERO_BY_ID) hero = val as TeacherHeroId;
    else if (key.startsWith('hero:') && key.slice(5) in TEACHER_HERO_BY_ID) hero = key.slice(5) as TeacherHeroId;
    else if (key === 'place' && val in TEACHER_PLACE_BY_ID) place = val as TeacherPlaceId;
    else if (key.startsWith('place:') && key.slice(6) in TEACHER_PLACE_BY_ID) place = key.slice(6) as TeacherPlaceId;
    else if (key === 'event' && val in TEACHER_EVENT_BY_ID) event = val as TeacherEventId;
    else if (key.startsWith('event:') && key.slice(6) in TEACHER_EVENT_BY_ID) event = key.slice(6) as TeacherEventId;
    else if (key === 'cover' && val in TEACHER_COVER_BY_ID) cover = val as TeacherCoverId;
    else if (key.startsWith('cover:') && key.slice(6) in TEACHER_COVER_BY_ID) cover = key.slice(6) as TeacherCoverId;
    else if (key === 'ribbon' && val in TEACHER_RIBBON_BY_ID) ribbon = val as TeacherRibbonId;
    else if (key.startsWith('ribbon:') && key.slice(7) in TEACHER_RIBBON_BY_ID) ribbon = key.slice(7) as TeacherRibbonId;
    else if (key === 'coverSticker' && (val === 'none' || val in TEACHER_STICKER_BY_ID)) coverSticker = val as TeacherStickerId | 'none';
    else if (key.startsWith('coverSticker:') && key.slice('coverSticker:'.length) in TEACHER_STICKER_BY_ID) {
      coverSticker = key.slice('coverSticker:'.length) as TeacherStickerId;
    } else if (key === 'sticker' && val !== 'false' && val.length > 2 && val in TEACHER_STICKER_BY_ID) addSticker(val as TeacherStickerId);
    else if (key.startsWith('sticker:') && key.slice(8) in TEACHER_STICKER_BY_ID) addSticker(key.slice(8) as TeacherStickerId);
  }
  // 2단계 최소 조건(스티커 1개 + 말풍선 1개)도 함께 채운다
  if (stickers.length === 0) addSticker('star');
  if (!bubbles.some((b) => !!b)) {
    bubbles = ['hello', bubbles[1], bubbles[2]];
  }
  return sanitizeTeacherPayload({ kind: 'teacher', hero, place, event, stickers, bubbles, bubbleSide: payload.bubbleSide, cover, ribbon, coverSticker, titleIdx: payload.titleIdx });
}

// ──────────────────────────────────────────────────────────
// 주문 템플릿 — 첫 주문 1건 + 보관함 14건 (총 15건)
// ──────────────────────────────────────────────────────────
export interface TeacherOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_TEACHER_ORDER: TeacherOrderTemplate = {
  templateId: 'teacher-first',
  title: '꼬물이의 반짝 열쇠 동화',
  icon: '📖',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'hero', label: '아기 용 꼬물이 고르기', icon: '🐲', value: 'dragon', hint: '1단계에서 주인공 인형 「아기 용」을 골라요' },
    { key: 'event', label: '잃어버린 열쇠 사건 고르기', icon: '🔑', value: 'lostkey', hint: '1단계에서 반짝 사건 「잃어버린 열쇠」를 골라요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const TEACHER_ORDER_POOL: TeacherOrderTemplate[] = [
  {
    templateId: 'teacher-rabbit-cabin',
    title: '숲속 오두막의 달 토끼',
    icon: '🐰',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '달 토끼 방울이 고르기', icon: '🐰', value: 'rabbit', hint: '1단계에서 주인공 인형 「달 토끼」를 골라요' },
      { key: 'place', label: '숲속 오두막 고르기', icon: '🏡', value: 'cabin', hint: '1단계에서 장소 「숲속 오두막」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-squirrel-cloud',
    title: '구름 위 섬의 모험 다람쥐',
    icon: '🐿️',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '모험 다람쥐 도토리 고르기', icon: '🐿️', value: 'squirrel', hint: '1단계에서 주인공 인형 「모험 다람쥐」를 골라요' },
      { key: 'place', label: '구름 위 섬 고르기', icon: '☁️', value: 'cloud', hint: '1단계에서 장소 「구름 위 섬」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-cat-train',
    title: '밤하늘 열차의 별 고양이',
    icon: '🐱',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '별 고양이 별냥이 고르기', icon: '🐱', value: 'cat', hint: '1단계에서 주인공 인형 「별 고양이」를 골라요' },
      { key: 'place', label: '밤하늘 열차 고르기', icon: '🚂', value: 'train', hint: '1단계에서 장소 「밤하늘 열차」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-flower-hill',
    title: '무지개 언덕의 노래하는 꽃',
    icon: '🌈',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'event', label: '노래하는 꽃 사건 고르기', icon: '🌸', value: 'singingflower', hint: '1단계에서 반짝 사건 「노래하는 꽃」을 골라요' },
      { key: 'place', label: '무지개 언덕 고르기', icon: '🌈', value: 'hill', hint: '1단계에서 장소 「무지개 언덕」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-rabbit-letter',
    title: '방울이와 바람에 날린 편지',
    icon: '✉️',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '달 토끼 방울이 고르기', icon: '🐰', value: 'rabbit', hint: '1단계에서 주인공 인형 「달 토끼」를 골라요' },
      { key: 'event', label: '바람에 날린 편지 사건 고르기', icon: '✉️', value: 'windletter', hint: '1단계에서 반짝 사건 「바람에 날린 편지」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-squirrel-footprint',
    title: '도토리와 수상한 발자국',
    icon: '👣',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '모험 다람쥐 도토리 고르기', icon: '🐿️', value: 'squirrel', hint: '1단계에서 주인공 인형 「모험 다람쥐」를 골라요' },
      { key: 'event', label: '수상한 발자국 사건 고르기', icon: '👣', value: 'footprint', hint: '1단계에서 반짝 사건 「수상한 발자국」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-linen-ribbon',
    title: '린넨 양장 빨간 리본 동화책',
    icon: '📕',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '린넨 양장 표지 고르기', icon: '📕', value: 'linen', hint: '3단계에서 「린넨 양장」 표지를 골라요' },
      { key: 'ribbon', label: '빨간 책등 리본 고르기', icon: '🎀', value: 'red', hint: '3단계에서 빨간 리본을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'teacher-pastel-lavender',
    title: '파스텔 노트 라벤더 리본',
    icon: '📒',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '파스텔 노트 표지 고르기', icon: '📒', value: 'pastel', hint: '3단계에서 「파스텔 노트」 표지를 골라요' },
      { key: 'ribbon', label: '라벤더 책등 리본 고르기', icon: '🎀', value: 'lavender', hint: '3단계에서 라벤더 리본을 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'teacher-gold-ribbon',
    title: '금박 동화책 금빛 리본',
    icon: '📗',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '금박 동화책 표지 고르기', icon: '📗', value: 'gold', hint: '3단계에서 「금박 동화책」 표지를 골라요' },
      { key: 'ribbon', label: '금빛 책등 리본 고르기', icon: '🎀', value: 'gold', hint: '3단계에서 금빛 리본을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-star-sticker',
    title: '반짝 별 스티커 동화',
    icon: '⭐',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'sticker', label: '별 스티커 붙이기', icon: '⭐', value: 'star', hint: '2단계에서 「별」 스티커를 장면에 붙여요' },
      { key: 'coverSticker', label: '표지에 별 스티커 붙이기', icon: '✨', value: 'star', hint: '3단계에서 표지 장식 스티커로 「별」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-key-sticker',
    title: '열쇠 스티커로 꾸민 열쇠 이야기',
    icon: '🔑',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'event', label: '잃어버린 열쇠 사건 고르기', icon: '🔑', value: 'lostkey', hint: '1단계에서 반짝 사건 「잃어버린 열쇠」를 골라요' },
      { key: 'sticker', label: '열쇠 스티커 붙이기', icon: '🗝️', value: 'key', hint: '2단계에서 「열쇠」 스티커를 장면에 붙여요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-letter-heart',
    title: '편지와 하트 스티커 동화',
    icon: '💌',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'sticker', label: '편지 스티커 붙이기', icon: '💌', value: 'letter', hint: '2단계에서 「편지」 스티커를 장면에 붙여요' },
      { key: 'coverSticker', label: '표지에 하트 스티커 붙이기', icon: '💖', value: 'heart', hint: '3단계에서 표지 장식 스티커로 「하트」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-cat-bubble',
    title: '별냥이의 말풍선 동화',
    icon: '💬',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'hero', label: '별 고양이 별냥이 고르기', icon: '🐱', value: 'cat', hint: '1단계에서 주인공 인형 「별 고양이」를 골라요' },
      { key: 'bubble', label: '말풍선 넣기', icon: '💬', value: 'true', hint: '2단계에서 말풍선 문구를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'teacher-rainbow-pastel',
    title: '무지개 스티커 파스텔 동화',
    icon: '📗',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '파스텔 노트 표지 고르기', icon: '📒', value: 'pastel', hint: '3단계에서 「파스텔 노트」 표지를 골라요' },
      { key: 'coverSticker', label: '표지에 무지개 스티커 붙이기', icon: '🌈', value: 'rainbow', hint: '3단계에서 표지 장식 스티커로 「무지개」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
];
