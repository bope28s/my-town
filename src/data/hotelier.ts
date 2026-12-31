import type {
  HotelierBeddingId,
  HotelierCardId,
  HotelierGiftId,
  HotelierLightId,
  HotelierPlacement,
  HotelierPropId,
  HotelierSealId,
  HotelierSpotId,
  HotelierThemeId,
  HotelierWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
  WorkKind,
} from '../domain/types';

/**
 * 신규 직업 ③ 호텔리어(구름 호텔) — 3단계 구름 호텔 객실 꾸미기 데이터 (10번째·마지막 직업).
 *
 *  1단계: 객실 테마 & 침구·조명 고르기 — 테마 4종 × 침구 색 4종 × 조명 분위기 3종으로 객실 베이스를 만든다.
 *  2단계: 마을 작품 & 소품으로 객실 꾸미기 — 객실 진열 자리 6곳(협탁·벽 선반·창가·티 테이블·침대 발치·코너)에
 *         다른 9개 직업에서 실제로 만든 내 앨범 작품(빵·꽃다발·케어 카드·옷·그림·작물 바구니·멜로디 악보·별빛 유리병·동화책)
 *         또는 기본 호텔 소품(미니 케이크·웰컴 꽃병·찻잔 세트·쿠션·스탠드·웰컴 곰)을 골라 배치한다.
 *  3단계: 웰컴 카드 & 룸서비스 키 완성 — 웰컴 카드 문구 4안 × 리본·실링 스탬프 색 4종 × 웰컴 기프트 4종으로
 *         객실 열쇠 태그(룸서비스 키)와 함께 완성한다.
 *
 * 기존 9종 직업의 창작물이 모두 모이는 클라이맥스 — 작품별 조건(work 조건)은 그 직업의 앨범 작품을 진열해야 한다.
 */

// ──────────────────────────────────────────────────────────
// 1단계 — 객실 테마 4종 (3D 클레이 객실 장면 · assets/hotelier/ — 런타임 캐시)
// ──────────────────────────────────────────────────────────
export interface HotelierThemeDef {
  id: HotelierThemeId;
  name: string;
  hint: string;
  /** 3D 클레이 객실 장면 (정사각 400) */
  asset: string;
  /** 기억 카드 대표 색 */
  color: string;
  /** 이름표·칩 강조 색 */
  accent: string;
  /** 방 안 침구(흰 이불)를 물들이는 씨앗 좌표 (0~1 정규화) — 그 픽셀과 이어진 흰 천만 침구 색으로 물든다 */
  bedSeed: { x: number; y: number };
}

export const HOTELIER_THEMES: HotelierThemeDef[] = [
  { id: 'sunny', name: '포근 햇살 스위트', hint: '햇살 가득한 노란 방', asset: 'hotelier/theme-sunny.png', color: '#F2C75C', accent: '#E0A83C', bedSeed: { x: 0.45, y: 0.62 } },
  { id: 'cloud', name: '별빛 구름 룸', hint: '구름과 별이 걸린 하늘빛 방', asset: 'hotelier/theme-cloud.png', color: '#9CC4E4', accent: '#6E9FCB', bedSeed: { x: 0.45, y: 0.62 } },
  { id: 'forest', name: '숲속 티룸', hint: '자작나무와 이끼빛이 감도는 방', asset: 'hotelier/theme-forest.png', color: '#A8BCA1', accent: '#6F9461', bedSeed: { x: 0.44, y: 0.62 } },
  { id: 'sunset', name: '노을 바다 룸', hint: '노을빛 바다가 보이는 방', asset: 'hotelier/theme-sunset.png', color: '#F29B7A', accent: '#D97757', bedSeed: { x: 0.45, y: 0.62 } },
];
export const HOTELIER_THEME_BY_ID: Record<string, HotelierThemeDef> = Object.fromEntries(HOTELIER_THEMES.map((t) => [t.id, t]));

// ──────────────────────────────────────────────────────────
// 1단계 — 침구 색 4종 · 조명 분위기 3종
// ──────────────────────────────────────────────────────────
export interface HotelierBeddingDef {
  id: HotelierBeddingId;
  name: string;
  hint: string;
  /** 흰 이불에 곱해지는 색 (multiply) */
  hex: string;
  /** 칩 스와치 색 */
  swatch: string;
}

export const HOTELIER_BEDDINGS: HotelierBeddingDef[] = [
  { id: 'cream', name: '구름 크림', hint: '포근한 우유빛 이불', hex: '#F2E7D2', swatch: '#EFE2C6' },
  { id: 'rose', name: '장미 홍차', hint: '달콤한 복숭아빛 이불', hex: '#F6C2CE', swatch: '#F3B3C4' },
  { id: 'mint', name: '민트 새싹', hint: '산뜻한 민트빛 이불', hex: '#B7E3D4', swatch: '#9FD8C6' },
  { id: 'lavender', name: '라벤더 꿈', hint: '은은한 보랏빛 이불', hex: '#CFC3F0', swatch: '#BDB0E8' },
];
export const HOTELIER_BEDDING_BY_ID: Record<string, HotelierBeddingDef> = Object.fromEntries(HOTELIER_BEDDINGS.map((b) => [b.id, b]));

export interface HotelierLightDef {
  id: HotelierLightId;
  name: string;
  hint: string;
  /** 화면 위에 얹는 빛 색 (LIGHT_OVERLAY) */
  top: string;
  bottom: string;
  /** 별빛 램프처럼 방을 어둡게 해야 하는지 */
  dark: boolean;
  /** 반짝이는 별가루를 뿌리는지 */
  stars: boolean;
  /** 램프 불빛 색 (null 이면 없음) */
  glow: string | null;
}

export const HOTELIER_LIGHTS: HotelierLightDef[] = [
  { id: 'morning', name: '아침 햇살', hint: '왼쪽 위에서 쏟아지는 따뜻한 아침 빛', top: '#FFF1BC', bottom: '#FFE6A8', dark: false, stars: false, glow: null },
  { id: 'sunset', name: '노을 무드', hint: '주황빛 노을이 감도는 포근한 오후', top: '#FFB07A', bottom: '#FF9AA2', dark: false, stars: false, glow: '#FFC98A' },
  { id: 'starlamp', name: '별빛 램프', hint: '작은 램프와 별이 반짝이는 밤', top: '#3B4688', bottom: '#222A5C', dark: true, stars: true, glow: '#FFE08A' },
];
export const HOTELIER_LIGHT_BY_ID: Record<string, HotelierLightDef> = Object.fromEntries(HOTELIER_LIGHTS.map((l) => [l.id, l]));

// ──────────────────────────────────────────────────────────
// 2단계 — 진열 자리 6곳 · 기본 호텔 소품 6종
// ──────────────────────────────────────────────────────────
export interface HotelierSpotDef {
  id: HotelierSpotId;
  name: string;
  hint: string;
  /** 객실 장면(정사각) 안 자리 중심 — 정규화 0~1 */
  x: number;
  y: number;
  /** 그 자리에 놓는 물건의 크기 (장면 한 변 대비) */
  size: number;
}

export const HOTELIER_SPOTS: HotelierSpotDef[] = [
  { id: 'nightstand', name: '협탁', hint: '침대 옆 동그란 협탁 위', x: 0.14, y: 0.665, size: 0.2 },
  { id: 'wall', name: '벽 선반', hint: '침대 머리맡 벽 선반 위', x: 0.27, y: 0.335, size: 0.2 },
  { id: 'window', name: '창가', hint: '동그란 창 아래 창가', x: 0.715, y: 0.415, size: 0.2 },
  { id: 'table', name: '티 테이블', hint: '오른쪽 아래 동그란 티 테이블 위', x: 0.855, y: 0.675, size: 0.21 },
  { id: 'bedfoot', name: '침대 발치', hint: '침대 앞 바닥', x: 0.45, y: 0.86, size: 0.2 },
  { id: 'corner', name: '코너', hint: '오른쪽 앞 코너 바닥', x: 0.78, y: 0.87, size: 0.19 },
];
export const HOTELIER_SPOT_BY_ID: Record<string, HotelierSpotDef> = Object.fromEntries(HOTELIER_SPOTS.map((s) => [s.id, s]));
export const HOTELIER_SPOT_IDS: HotelierSpotId[] = HOTELIER_SPOTS.map((s) => s.id);

export interface HotelierPropDef {
  id: HotelierPropId;
  name: string;
  hint: string;
  asset: string;
}

export const HOTELIER_PROPS: HotelierPropDef[] = [
  { id: 'cake', name: '미니 케이크', hint: '딸기 한 알 올린 작은 케이크', asset: 'hotelier/prop-cake.png' },
  { id: 'vase', name: '웰컴 꽃병', hint: '손님을 반기는 꽃 한 다발', asset: 'hotelier/prop-vase.png' },
  { id: 'teacup', name: '찻잔 세트', hint: '따뜻한 차를 마시는 찻잔 세트', asset: 'hotelier/prop-teacup.png' },
  { id: 'cushion', name: '쿠션', hint: '폭신폭신 민트 쿠션', asset: 'hotelier/prop-cushion.png' },
  { id: 'lamp', name: '스탠드', hint: '은은한 불빛의 작은 스탠드', asset: 'hotelier/prop-lamp.png' },
  { id: 'teddy', name: '웰컴 곰', hint: '리본을 단 귀여운 곰 인형', asset: 'hotelier/prop-teddy.png' },
];
export const HOTELIER_PROP_BY_ID: Record<string, HotelierPropDef> = Object.fromEntries(HOTELIER_PROPS.map((p) => [p.id, p]));

// ──────────────────────────────────────────────────────────
// 2단계 — 다른 9개 직업의 내 작품 (앨범에 실제로 있는 작품을 진열한다)
// ──────────────────────────────────────────────────────────
export interface HotelierWorkKindDef {
  kind: WorkKind;
  /** 짧은 이름 (예: 빵) */
  noun: string;
  /** 직업 이름 (조건 라벨용) */
  jobName: string;
  hint: string;
  /** 대표 색 — 앨범 썸네일의 작은 메달·이름표에 쓴다 */
  color: string;
}

export const HOTELIER_WORK_KINDS: HotelierWorkKindDef[] = [
  { kind: 'baker', noun: '빵·쿠키', jobName: '제빵사', hint: '달콤 베이커리에서 만든 빵과 쿠키', color: '#F0A875' },
  { kind: 'florist', noun: '꽃다발', jobName: '플로리스트', hint: '꽃집에서 만든 꽃다발·화분', color: '#F29BB8' },
  { kind: 'vet', noun: '케어 카드', jobName: '수의사', hint: '동물병원에서 만든 건강 케어 카드', color: '#6EC6F5' },
  { kind: 'fashion', noun: '옷', jobName: '패션디자이너', hint: '부티크에서 디자인한 옷', color: '#B79CF5' },
  { kind: 'artist', noun: '그림·도자기', jobName: '예술가', hint: '화실에서 그린 그림·구운 도자기', color: '#FFB347' },
  { kind: 'farmer', noun: '작물 바구니', jobName: '농부', hint: '햇살 농장에서 수확한 바구니', color: '#7FC96B' },
  { kind: 'composer', noun: '멜로디 악보', jobName: '작곡가', hint: '별빛 음악실에서 만든 멜로디 앨범', color: '#8F8FF5' },
  { kind: 'stargazer', noun: '별빛 유리병', jobName: '별지기', hint: '별빛 천문대에서 만든 별자리 그릇', color: '#7E78C8' },
  { kind: 'teacher', noun: '3컷 동화책', jobName: '교사', hint: '무지개 학교에서 만든 반짝 3컷 동화책', color: '#E0B665' },
];
export const HOTELIER_WORK_KIND_BY_ID: Record<string, HotelierWorkKindDef> = Object.fromEntries(HOTELIER_WORK_KINDS.map((k) => [k.kind, k]));
export const HOTELIER_WORK_KIND_IDS: WorkKind[] = HOTELIER_WORK_KINDS.map((k) => k.kind);

export function isHotelierWorkKind(kind: unknown): kind is WorkKind {
  return typeof kind === 'string' && kind in HOTELIER_WORK_KIND_BY_ID;
}

// ──────────────────────────────────────────────────────────
// 3단계 — 웰컴 카드 문구 4안 · 리본·실링 스탬프 색 4종 · 웰컴 기프트 4종
// ──────────────────────────────────────────────────────────
export interface HotelierCardDef {
  id: HotelierCardId;
  /** 칩에 보이는 짧은 이름 */
  name: string;
  /** 카드에 크게 쓰는 한 줄 */
  text: string;
  /** 작은 둘째 줄 */
  sub: string;
}

export const HOTELIER_CARDS: HotelierCardDef[] = [
  { id: 'welcome', name: '환영 인사', text: '구름 호텔에 온 걸 환영해요!', sub: '편안히 쉬다 가세요' },
  { id: 'cozy', name: '포근한 꿈', text: '포근한 꿈을 꾸세요!', sub: '오늘 밤은 푹 자요' },
  { id: 'dream', name: '별빛 밤', text: '오늘 밤 별빛이 함께해요', sub: '반짝이는 밤 보내요' },
  { id: 'thanks', name: '감사 인사', text: '와 주셔서 고마워요!', sub: '또 놀러 와 주세요' },
];
export const HOTELIER_CARD_BY_ID: Record<string, HotelierCardDef> = Object.fromEntries(HOTELIER_CARDS.map((c) => [c.id, c]));

export interface HotelierSealDef {
  id: HotelierSealId;
  name: string;
  hex: string;
  dark: string;
  light: string;
}

export const HOTELIER_SEALS: HotelierSealDef[] = [
  { id: 'rose', name: '장미 리본', hex: '#E07A8E', dark: '#B4576A', light: '#FFC4CF' },
  { id: 'gold', name: '금빛 리본', hex: '#E8C15E', dark: '#B8933C', light: '#FFF0BF' },
  { id: 'mint', name: '민트 리본', hex: '#93D2BE', dark: '#5FA893', light: '#D7F5EB' },
  { id: 'lavender', name: '라벤더 리본', hex: '#B3A5E6', dark: '#8375BE', light: '#E7E1FF' },
];
export const HOTELIER_SEAL_BY_ID: Record<string, HotelierSealDef> = Object.fromEntries(HOTELIER_SEALS.map((s) => [s.id, s]));

export interface HotelierGiftDef {
  id: HotelierGiftId;
  name: string;
  hint: string;
  asset: string;
}

export const HOTELIER_GIFTS: HotelierGiftDef[] = [
  { id: 'macaron', name: '마카롱', hint: '알록달록 마카롱 한 접시', asset: 'hotelier/gift-macaron.png' },
  { id: 'herbtea', name: '허브티', hint: '향긋한 허브티 한 잔', asset: 'hotelier/gift-herbtea.png' },
  { id: 'starcookie', name: '별쿠키', hint: '반짝이는 별 모양 버터쿠키', asset: 'hotelier/gift-starcookie.png' },
  { id: 'flowerletter', name: '꽃잎 엽서', hint: '꽃잎과 하트 봉인이 찍힌 엽서', asset: 'hotelier/gift-flowerletter.png' },
];
export const HOTELIER_GIFT_BY_ID: Record<string, HotelierGiftDef> = Object.fromEntries(HOTELIER_GIFTS.map((g) => [g.id, g]));

// ──────────────────────────────────────────────────────────
// 페이로드 기본값 · 정리
// ──────────────────────────────────────────────────────────
export function emptyHotelierPayload(): HotelierWorkPayload {
  return {
    kind: 'hotelier',
    theme: 'sunny',
    bedding: 'cream',
    light: 'morning',
    placements: [],
    card: 'welcome',
    seal: 'rose',
    gift: 'macaron',
  };
}

/** 저장·가져오기·불러오기 공통 — 이상한 값은 기본값으로 정리한다 */
export function sanitizeHotelierPayload(p: Partial<HotelierWorkPayload> | null | undefined): HotelierWorkPayload {
  const theme: HotelierThemeId =
    p && typeof p.theme === 'string' && p.theme in HOTELIER_THEME_BY_ID ? (p.theme as HotelierThemeId) : 'sunny';
  const bedding: HotelierBeddingId =
    p && typeof p.bedding === 'string' && p.bedding in HOTELIER_BEDDING_BY_ID ? (p.bedding as HotelierBeddingId) : 'cream';
  const light: HotelierLightId =
    p && typeof p.light === 'string' && p.light in HOTELIER_LIGHT_BY_ID ? (p.light as HotelierLightId) : 'morning';
  const card: HotelierCardId =
    p && typeof p.card === 'string' && p.card in HOTELIER_CARD_BY_ID ? (p.card as HotelierCardId) : 'welcome';
  const seal: HotelierSealId =
    p && typeof p.seal === 'string' && p.seal in HOTELIER_SEAL_BY_ID ? (p.seal as HotelierSealId) : 'rose';
  const gift: HotelierGiftId =
    p && typeof p.gift === 'string' && p.gift in HOTELIER_GIFT_BY_ID ? (p.gift as HotelierGiftId) : 'macaron';
  const raw = Array.isArray(p?.placements) ? (p!.placements as unknown[]) : [];
  const seen = new Set<string>();
  const placements: HotelierPlacement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as { spot?: unknown; kind?: unknown; prop?: unknown; workId?: unknown; workJob?: unknown; workTitle?: unknown };
    const spot = typeof o.spot === 'string' && o.spot in HOTELIER_SPOT_BY_ID ? (o.spot as HotelierSpotId) : null;
    if (!spot || seen.has(spot)) continue;
    const workId = typeof o.workId === 'string' && o.workId.trim() ? o.workId.trim().slice(0, 64) : null;
    const workJob = isHotelierWorkKind(o.workJob) ? (o.workJob as WorkKind) : null;
    const prop = typeof o.prop === 'string' && o.prop in HOTELIER_PROP_BY_ID ? (o.prop as HotelierPropId) : null;
    const wantWork = o.kind === 'work' || (o.kind !== 'prop' && !!workId);
    if (wantWork) {
      if (!workId || !workJob) continue;
      const title = typeof o.workTitle === 'string' ? o.workTitle.replace(/\s+/g, ' ').trim().slice(0, 24) : undefined;
      seen.add(spot);
      placements.push({ spot, kind: 'work', workId, workJob, ...(title ? { workTitle: title } : {}) });
    } else {
      if (!prop) continue;
      seen.add(spot);
      placements.push({ spot, kind: 'prop', prop });
    }
  }
  placements.sort((a, b) => HOTELIER_SPOT_IDS.indexOf(a.spot) - HOTELIER_SPOT_IDS.indexOf(b.spot));
  return { kind: 'hotelier', theme, bedding, light, placements, card, seal, gift };
}

/** 2단계 꾸미기 최소 조건 — 진열 자리 한 곳 이상에 작품이나 소품을 놓았다 */
export function isHotelierDecorated(payload: Pick<HotelierWorkPayload, 'placements'>): boolean {
  return Array.isArray(payload.placements) && payload.placements.length > 0;
}

export function hotelierPlacementAt(payload: Pick<HotelierWorkPayload, 'placements'>, spot: HotelierSpotId): HotelierPlacement | null {
  return payload.placements.find((p) => p.spot === spot) ?? null;
}

export function hotelierWorkCount(payload: Pick<HotelierWorkPayload, 'placements'>): number {
  return payload.placements.filter((p) => p.kind === 'work').length;
}

export function hotelierPropCount(payload: Pick<HotelierWorkPayload, 'placements'>): number {
  return payload.placements.filter((p) => p.kind === 'prop').length;
}

/** 내 작품을 1개 이상 진열하면 주는 반짝 배지 단계 (0~3) — 작품 수에 따른 보너스 표시 */
export function hotelierSparkleLevel(payload: Pick<HotelierWorkPayload, 'placements'>): 0 | 1 | 2 | 3 {
  const n = hotelierWorkCount(payload);
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n === 2) return 2;
  return 3;
}

/** 작품에 쓴 대표 색 (기억 카드·토큰용) — 테마 색 · 리본 색 · 침구 색 */
export function hotelierColors(payload: HotelierWorkPayload, max = 3): string[] {
  const out = [
    HOTELIER_THEME_BY_ID[payload.theme]?.color,
    HOTELIER_SEAL_BY_ID[payload.seal]?.hex,
    HOTELIER_BEDDING_BY_ID[payload.bedding]?.swatch,
  ].filter((c): c is string => !!c);
  return out.slice(0, max);
}

/** 작품 제목 기본값 — 테마 + 웰컴 기프트 (예: 「별빛 구름 룸 · 별쿠키」) */
export function suggestHotelierTitle(payload: Pick<HotelierWorkPayload, 'theme' | 'gift'>): string {
  const t = HOTELIER_THEME_BY_ID[payload.theme]?.name ?? '구름 호텔 객실';
  const g = HOTELIER_GIFT_BY_ID[payload.gift]?.name ?? '웰컴 기프트';
  return `${t} · ${g}`;
}

/** 객실 한 줄 설명 (요약 줄·기억 카드) */
export function hotelierRoomLabel(payload: HotelierWorkPayload): string {
  const t = HOTELIER_THEME_BY_ID[payload.theme]?.name ?? '객실';
  const b = HOTELIER_BEDDING_BY_ID[payload.bedding]?.name ?? '침구';
  const l = HOTELIER_LIGHT_BY_ID[payload.light]?.name ?? '조명';
  return `${t} · ${b} · ${l}`;
}

/** 진열한 작품·소품 이름 목록 (요약·기억 카드용) */
export function hotelierPlacementNames(payload: HotelierWorkPayload): string[] {
  return payload.placements.map((p) => {
    if (p.kind === 'work') {
      const k = HOTELIER_WORK_KIND_BY_ID[p.workJob ?? ''] ?? null;
      return p.workTitle || k?.noun || '내 작품';
    }
    return HOTELIER_PROP_BY_ID[p.prop ?? '']?.name ?? '소품';
  });
}

// ──────────────────────────────────────────────────────────
// 1단계 무작위 객실 — 매번 다른 테마·침구·조명
// ──────────────────────────────────────────────────────────
export interface HotelierRoomRoll {
  theme: HotelierThemeId;
  bedding: HotelierBeddingId;
  light: HotelierLightId;
}

export function rollHotelierRoom(
  rand: () => number = Math.random,
  opts: { theme?: HotelierThemeId; bedding?: HotelierBeddingId; light?: HotelierLightId } = {},
): HotelierRoomRoll {
  const pick = <T,>(arr: T[], forced?: T): T => {
    if (forced !== undefined) return forced;
    const i = Math.min(arr.length - 1, Math.floor(rand() * arr.length));
    return arr[i];
  };
  const theme = pick(HOTELIER_THEMES.map((t) => t.id), opts.theme);
  const bedding = pick(HOTELIER_BEDDINGS.map((b) => b.id), opts.bedding);
  const light = pick(HOTELIER_LIGHTS.map((l) => l.id), opts.light);
  return { theme, bedding, light };
}

/**
 * v1.1 — 주문 조건(테마·침구·조명)과 겹치지 않는 첫 객실.
 * 주문 조건을 처음부터 채워 두면 아이가 아무것도 고르지 않았는데 체크리스트에 '했어요!'가 떠서
 * 이미 다 한 것처럼 보인다. 그래서 첫 객실은 조건과 다른 값으로 시작하고, 아이가 직접 고르게 한다.
 */
export function rollHotelierRoomAvoidingOrder(
  rand: () => number = Math.random,
  opts: { theme?: HotelierThemeId; bedding?: HotelierBeddingId; light?: HotelierLightId } = {},
): HotelierRoomRoll {
  const roll = rollHotelierRoom(rand);
  const shift = <T,>(list: readonly T[], cur: T, avoid?: T): T => {
    if (avoid === undefined || cur !== avoid) return cur;
    const i = list.indexOf(cur);
    return list[(i + 1) % list.length] ?? cur;
  };
  return {
    theme: shift(HOTELIER_THEMES.map((t) => t.id), roll.theme, opts.theme),
    bedding: shift(HOTELIER_BEDDINGS.map((b) => b.id), roll.bedding, opts.bedding),
    light: shift(HOTELIER_LIGHTS.map((l) => l.id), roll.light, opts.light),
  };
}

/** 주문의 웰컴 카드·리본·기프트 조건과 겹치지 않는 3단계 기본값 (첫 진입 '했어요!' 예방) */
export function defaultHotelierFinish(ordered: { card?: HotelierCardId; seal?: HotelierSealId; gift?: HotelierGiftId }): {
  card: HotelierCardId;
  seal: HotelierSealId;
  gift: HotelierGiftId;
} {
  const pickAvoid = <T,>(list: readonly T[], preferred: T, avoid?: T): T => {
    if (avoid === undefined || preferred !== avoid) return preferred;
    return list.find((x) => x !== avoid) ?? preferred;
  };
  return {
    card: pickAvoid(HOTELIER_CARDS.map((c) => c.id), 'welcome', ordered.card),
    seal: pickAvoid(HOTELIER_SEALS.map((s) => s.id), 'rose', ordered.seal),
    gift: pickAvoid(HOTELIER_GIFTS.map((g) => g.id), 'macaron', ordered.gift),
  };
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────
export function isHotelierConditionKeyValid(key: string): boolean {
  if (
    key === 'theme' || key === 'bedding' || key === 'light' || key === 'prop' || key === 'work' ||
    key === 'card' || key === 'seal' || key === 'gift'
  ) {
    return true;
  }
  if (key.startsWith('theme:')) return key.slice(6) in HOTELIER_THEME_BY_ID;
  if (key.startsWith('bedding:')) return key.slice(8) in HOTELIER_BEDDING_BY_ID;
  if (key.startsWith('light:')) return key.slice(6) in HOTELIER_LIGHT_BY_ID;
  if (key.startsWith('prop:')) return key.slice(5) in HOTELIER_PROP_BY_ID;
  if (key.startsWith('work:')) return key.slice(5) in HOTELIER_WORK_KIND_BY_ID;
  if (key.startsWith('card:')) return key.slice(5) in HOTELIER_CARD_BY_ID;
  if (key.startsWith('seal:')) return key.slice(5) in HOTELIER_SEAL_BY_ID;
  if (key.startsWith('gift:')) return key.slice(5) in HOTELIER_GIFT_BY_ID;
  return false;
}

export function validateHotelierConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isHotelierConditionKeyValid(c.key)) return false;
    const val = String(c.value ?? '');
    if (c.key === 'theme' && !(val in HOTELIER_THEME_BY_ID)) return false;
    if (c.key === 'bedding' && !(val in HOTELIER_BEDDING_BY_ID)) return false;
    if (c.key === 'light' && !(val in HOTELIER_LIGHT_BY_ID)) return false;
    if (c.key === 'prop' && val !== 'true' && val !== 'false' && val !== '' && !(val in HOTELIER_PROP_BY_ID)) return false;
    if (c.key === 'work' && val !== 'true' && val !== 'false' && val !== '' && !(val in HOTELIER_WORK_KIND_BY_ID)) return false;
    if (c.key === 'card' && !(val in HOTELIER_CARD_BY_ID)) return false;
    if (c.key === 'seal' && !(val in HOTELIER_SEAL_BY_ID)) return false;
    if (c.key === 'gift' && !(val in HOTELIER_GIFT_BY_ID)) return false;
  }
  return true;
}

export function evaluateHotelierCondition(condition: MissionCondition, payload: HotelierWorkPayload): boolean {
  const key = condition.key;
  const val = String(condition.value ?? '');
  if (key === 'theme') return payload.theme === val;
  if (key.startsWith('theme:')) return payload.theme === key.slice(6);
  if (key === 'bedding') return payload.bedding === val;
  if (key.startsWith('bedding:')) return payload.bedding === key.slice(8);
  if (key === 'light') return payload.light === val;
  if (key.startsWith('light:')) return payload.light === key.slice(6);
  if (key === 'card') return payload.card === val;
  if (key.startsWith('card:')) return payload.card === key.slice(5);
  if (key === 'seal') return payload.seal === val;
  if (key.startsWith('seal:')) return payload.seal === key.slice(5);
  if (key === 'gift') return payload.gift === val;
  if (key.startsWith('gift:')) return payload.gift === key.slice(5);
  if (key === 'prop') {
    if (val === 'false') return hotelierPropCount(payload) === 0;
    if (val && val !== 'true' && val in HOTELIER_PROP_BY_ID) {
      return payload.placements.some((p) => p.kind === 'prop' && p.prop === val);
    }
    return hotelierPropCount(payload) > 0;
  }
  if (key.startsWith('prop:')) {
    const id = key.slice(5);
    return payload.placements.some((p) => p.kind === 'prop' && p.prop === id);
  }
  if (key === 'work') {
    if (val === 'false') return hotelierWorkCount(payload) === 0;
    if (val && val !== 'true' && val in HOTELIER_WORK_KIND_BY_ID) {
      return payload.placements.some((p) => p.kind === 'work' && p.workJob === val);
    }
    return hotelierWorkCount(payload) > 0;
  }
  if (key.startsWith('work:')) {
    const kind = key.slice(5);
    return payload.placements.some((p) => p.kind === 'work' && p.workJob === kind);
  }
  return false;
}

export function evaluateHotelierOrder(conditions: MissionCondition[], payload: HotelierWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateHotelierCondition(c, payload),
  }));
}

/** 작품 진열(work) 조건이 요구하는 직업 목록 — 앨범에 그 작품이 있어야 풀 수 있는 주문인지 판정 */
export function hotelierRequiredWorkKinds(conditions: MissionCondition[]): WorkKind[] {
  const out: WorkKind[] = [];
  for (const c of conditions) {
    const val = String(c.value ?? '');
    if (c.key === 'work' && val in HOTELIER_WORK_KIND_BY_ID) out.push(val as WorkKind);
    else if (c.key.startsWith('work:') && c.key.slice(5) in HOTELIER_WORK_KIND_BY_ID) out.push(c.key.slice(5) as WorkKind);
  }
  return out;
}

/** 이 주문을 지금 앨범의 내 작품으로 풀 수 있는지 (작품 진열 조건이 있는데 그 직업 작품이 없으면 false) */
export function isHotelierOrderFulfillable(
  conditions: MissionCondition[],
  works: ReadonlyArray<{ jobId: string }> | null | undefined,
): boolean {
  const need = hotelierRequiredWorkKinds(conditions);
  if (need.length === 0) return true;
  const have = new Set((works ?? []).map((w) => w.jobId));
  return need.every((k) => have.has(k));
}

export interface HotelierWorkRef {
  id: string;
  jobId: string;
  title?: string;
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  테마·침구·조명·카드·실링·기프트를 조건에 맞추고, 소품 조건이면 빈 자리에 그 소품을,
 *  작품 조건이면 `works`(앨범의 내 작품)에서 그 직업의 작품을 찾아 진열한다 (작품이 없으면 그대로 비워 둔다).
 */
export function completeHotelierConditions(
  payload: HotelierWorkPayload,
  conditions: MissionCondition[],
  works: ReadonlyArray<HotelierWorkRef> = [],
): HotelierWorkPayload {
  let theme = payload.theme;
  let bedding = payload.bedding;
  let light = payload.light;
  let card = payload.card;
  let seal = payload.seal;
  let gift = payload.gift;
  const placements: HotelierPlacement[] = payload.placements.map((p) => ({ ...p }));
  const freeSpot = (): HotelierSpotId | null => {
    for (const s of HOTELIER_SPOT_IDS) if (!placements.some((p) => p.spot === s)) return s;
    return null;
  };
  const addProp = (prop: HotelierPropId) => {
    if (placements.some((p) => p.kind === 'prop' && p.prop === prop)) return;
    const spot = freeSpot();
    if (spot) placements.push({ spot, kind: 'prop', prop });
  };
  const addWork = (kind: WorkKind) => {
    if (placements.some((p) => p.kind === 'work' && p.workJob === kind)) return;
    const w = works.find((x) => x.jobId === kind && x.id);
    const spot = freeSpot();
    if (w && spot) {
      placements.push({ spot, kind: 'work', workId: w.id, workJob: kind, ...(w.title ? { workTitle: String(w.title).slice(0, 24) } : {}) });
    }
  };
  for (const c of conditions) {
    const key = c.key;
    const val = String(c.value ?? '');
    if (key === 'theme' && val in HOTELIER_THEME_BY_ID) theme = val as HotelierThemeId;
    else if (key.startsWith('theme:') && key.slice(6) in HOTELIER_THEME_BY_ID) theme = key.slice(6) as HotelierThemeId;
    else if (key === 'bedding' && val in HOTELIER_BEDDING_BY_ID) bedding = val as HotelierBeddingId;
    else if (key.startsWith('bedding:') && key.slice(8) in HOTELIER_BEDDING_BY_ID) bedding = key.slice(8) as HotelierBeddingId;
    else if (key === 'light' && val in HOTELIER_LIGHT_BY_ID) light = val as HotelierLightId;
    else if (key.startsWith('light:') && key.slice(6) in HOTELIER_LIGHT_BY_ID) light = key.slice(6) as HotelierLightId;
    else if (key === 'card' && val in HOTELIER_CARD_BY_ID) card = val as HotelierCardId;
    else if (key.startsWith('card:') && key.slice(5) in HOTELIER_CARD_BY_ID) card = key.slice(5) as HotelierCardId;
    else if (key === 'seal' && val in HOTELIER_SEAL_BY_ID) seal = val as HotelierSealId;
    else if (key.startsWith('seal:') && key.slice(5) in HOTELIER_SEAL_BY_ID) seal = key.slice(5) as HotelierSealId;
    else if (key === 'gift' && val in HOTELIER_GIFT_BY_ID) gift = val as HotelierGiftId;
    else if (key.startsWith('gift:') && key.slice(5) in HOTELIER_GIFT_BY_ID) gift = key.slice(5) as HotelierGiftId;
    else if (key === 'prop' && val && val !== 'true' && val !== 'false' && val in HOTELIER_PROP_BY_ID) addProp(val as HotelierPropId);
    else if (key.startsWith('prop:') && key.slice(5) in HOTELIER_PROP_BY_ID) addProp(key.slice(5) as HotelierPropId);
    else if (key === 'work' && val && val !== 'true' && val !== 'false' && val in HOTELIER_WORK_KIND_BY_ID) addWork(val as WorkKind);
    else if (key.startsWith('work:') && key.slice(5) in HOTELIER_WORK_KIND_BY_ID) addWork(key.slice(5) as WorkKind);
  }
  // 2단계 최소 조건(진열 한 곳 이상)도 함께 채운다 — 조건이 전부 1·3단계여도 빈 객실로 끝나지 않게
  if (placements.length === 0) {
    for (const c of conditions) {
      const key = c.key;
      const val = String(c.value ?? '');
      if (key === 'prop' && val === 'false') continue;
      if (key === 'work' && val === 'false') continue;
    }
    addProp('cake');
  }
  return sanitizeHotelierPayload({ kind: 'hotelier', theme, bedding, light, placements, card, seal, gift });
}

// ──────────────────────────────────────────────────────────
// 주문 템플릿 — 첫 주문 1건 + 보관함 14건 (총 15건)
// ──────────────────────────────────────────────────────────
export interface HotelierOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_HOTELIER_ORDER: HotelierOrderTemplate = {
  templateId: 'hotelier-first',
  title: '포근 햇살 객실에 첫 손님 맞기',
  icon: '🏨',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'theme', label: '포근 햇살 스위트 테마 고르기', icon: '☀️', value: 'sunny', hint: '1단계에서 객실 테마 「포근 햇살 스위트」를 골라요' },
    { key: 'light', label: '아침 햇살 조명 고르기', icon: '🌅', value: 'morning', hint: '1단계에서 조명 분위기 「아침 햇살」을 골라요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const HOTELIER_ORDER_POOL: HotelierOrderTemplate[] = [
  {
    templateId: 'hotelier-cloud-starlamp',
    title: '별빛 구름 룸의 밤 손님',
    icon: '🌙',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'theme', label: '별빛 구름 룸 테마 고르기', icon: '☁️', value: 'cloud', hint: '1단계에서 객실 테마 「별빛 구름 룸」을 골라요' },
      { key: 'light', label: '별빛 램프 조명 고르기', icon: '🌙', value: 'starlamp', hint: '1단계에서 조명 분위기 「별빛 램프」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'hotelier-forest-tea',
    title: '숲속 티룸의 향긋한 티타임',
    icon: '🍵',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'theme', label: '숲속 티룸 테마 고르기', icon: '🌳', value: 'forest', hint: '1단계에서 객실 테마 「숲속 티룸」을 골라요' },
      { key: 'gift', label: '허브티 웰컴 기프트 고르기', icon: '🍵', value: 'herbtea', hint: '3단계에서 웰컴 기프트 「허브티」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'hotelier-sunset-rose',
    title: '노을 바다 객실의 장미 침구',
    icon: '🌇',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'theme', label: '노을 바다 룸 테마 고르기', icon: '🌇', value: 'sunset', hint: '1단계에서 객실 테마 「노을 바다 룸」을 골라요' },
      { key: 'bedding', label: '장미 홍차 침구 고르기', icon: '🛏️', value: 'rose', hint: '1단계에서 침구 색 「장미 홍차」를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'hotelier-mint-morning',
    title: '민트 새싹 침구의 상쾌한 아침',
    icon: '🌿',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'bedding', label: '민트 새싹 침구 고르기', icon: '🌿', value: 'mint', hint: '1단계에서 침구 색 「민트 새싹」을 골라요' },
      { key: 'light', label: '아침 햇살 조명 고르기', icon: '🌅', value: 'morning', hint: '1단계에서 조명 분위기 「아침 햇살」을 골라요' },
    ],
    reward: { coins: 32, xp: 17 },
  },
  {
    templateId: 'hotelier-lavender-sunset',
    title: '라벤더 꿈 침구와 노을 무드',
    icon: '💜',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'bedding', label: '라벤더 꿈 침구 고르기', icon: '💜', value: 'lavender', hint: '1단계에서 침구 색 「라벤더 꿈」을 골라요' },
      { key: 'light', label: '노을 무드 조명 고르기', icon: '🌆', value: 'sunset', hint: '1단계에서 조명 분위기 「노을 무드」를 골라요' },
    ],
    reward: { coins: 32, xp: 17 },
  },
  {
    templateId: 'hotelier-cake-gold',
    title: '미니 케이크와 금빛 리본',
    icon: '🍰',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'prop', label: '미니 케이크 소품 놓기', icon: '🍰', value: 'cake', hint: '2단계에서 기본 소품 「미니 케이크」를 빈 자리에 놓아요' },
      { key: 'seal', label: '금빛 리본 고르기', icon: '🎀', value: 'gold', hint: '3단계에서 리본 색 「금빛 리본」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'hotelier-vase-forest',
    title: '웰컴 꽃병이 있는 숲속 객실',
    icon: '💐',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'prop', label: '웰컴 꽃병 소품 놓기', icon: '💐', value: 'vase', hint: '2단계에서 기본 소품 「웰컴 꽃병」을 빈 자리에 놓아요' },
      { key: 'theme', label: '숲속 티룸 테마 고르기', icon: '🌳', value: 'forest', hint: '1단계에서 객실 테마 「숲속 티룸」을 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'hotelier-teacup-cozy',
    title: '찻잔 세트와 포근한 웰컴 카드',
    icon: '☕',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'prop', label: '찻잔 세트 소품 놓기', icon: '☕', value: 'teacup', hint: '2단계에서 기본 소품 「찻잔 세트」를 빈 자리에 놓아요' },
      { key: 'card', label: '「포근한 꿈」 웰컴 카드 고르기', icon: '💌', value: 'cozy', hint: '3단계에서 웰컴 카드 문구 「포근한 꿈」을 골라요' },
    ],
    reward: { coins: 32, xp: 17 },
  },
  {
    templateId: 'hotelier-work-baker',
    title: '제빵사 빵 작품을 진열한 객실',
    icon: '🥐',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'work', label: '제빵사 빵·쿠키 작품 진열하기', icon: '🥐', value: 'baker', hint: '2단계에서 앨범에 있는 제빵사 작품을 빈 자리에 진열해요' },
    ],
    reward: { coins: 36, xp: 20 },
  },
  {
    templateId: 'hotelier-work-florist',
    title: '꽃집 꽃다발을 진열한 객실',
    icon: '💐',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'work', label: '플로리스트 꽃다발 작품 진열하기', icon: '💐', value: 'florist', hint: '2단계에서 앨범에 있는 플로리스트 작품을 빈 자리에 진열해요' },
    ],
    reward: { coins: 36, xp: 20 },
  },
  {
    templateId: 'hotelier-work-artist',
    title: '화실 그림을 진열한 햇살 객실',
    icon: '🖼️',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'work', label: '예술가 그림·도자기 작품 진열하기', icon: '🖼️', value: 'artist', hint: '2단계에서 앨범에 있는 예술가 작품을 빈 자리에 진열해요' },
      { key: 'theme', label: '포근 햇살 스위트 테마 고르기', icon: '☀️', value: 'sunny', hint: '1단계에서 객실 테마 「포근 햇살 스위트」를 골라요' },
    ],
    reward: { coins: 38, xp: 21 },
  },
  {
    templateId: 'hotelier-work-stargazer',
    title: '천문대 별빛 유리병이 빛나는 객실',
    icon: '🌟',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'work', label: '별지기 별빛 유리병 작품 진열하기', icon: '🌟', value: 'stargazer', hint: '2단계에서 앨범에 있는 별지기 작품을 빈 자리에 진열해요' },
      { key: 'light', label: '별빛 램프 조명 고르기', icon: '🌙', value: 'starlamp', hint: '1단계에서 조명 분위기 「별빛 램프」를 골라요' },
    ],
    reward: { coins: 38, xp: 21 },
  },
  {
    templateId: 'hotelier-work-teacher',
    title: '학교 동화책과 웰컴 곰이 있는 객실',
    icon: '📖',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'work', label: '교사 3컷 동화책 작품 진열하기', icon: '📖', value: 'teacher', hint: '2단계에서 앨범에 있는 교사 작품을 빈 자리에 진열해요' },
      { key: 'prop', label: '웰컴 곰 소품 놓기', icon: '🧸', value: 'teddy', hint: '2단계에서 기본 소품 「웰컴 곰」을 빈 자리에 놓아요' },
    ],
    reward: { coins: 38, xp: 21 },
  },
  {
    templateId: 'hotelier-gift-starcookie',
    title: '별쿠키 웰컴 기프트',
    icon: '🍪',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'gift', label: '별쿠키 웰컴 기프트 고르기', icon: '🍪', value: 'starcookie', hint: '3단계에서 웰컴 기프트 「별쿠키」를 골라요' },
      { key: 'card', label: '「감사 인사」 웰컴 카드 고르기', icon: '💌', value: 'thanks', hint: '3단계에서 웰컴 카드 문구 「감사 인사」를 골라요' },
    ],
    reward: { coins: 32, xp: 17 },
  },
  {
    templateId: 'hotelier-dream-lavender',
    title: '꿈꾸는 웰컴 카드와 라벤더 리본',
    icon: '🌠',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'card', label: '「별빛 밤」 웰컴 카드 고르기', icon: '🌠', value: 'dream', hint: '3단계에서 웰컴 카드 문구 「별빛 밤」을 골라요' },
      { key: 'seal', label: '라벤더 리본 고르기', icon: '🎀', value: 'lavender', hint: '3단계에서 리본 색 「라벤더 리본」을 골라요' },
    ],
    reward: { coins: 32, xp: 17 },
  },
];
