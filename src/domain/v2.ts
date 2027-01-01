/**
 * v2.0 화면 정리 (배치 1) — 빵집 · 동물병원 · 부티크 작업대가 함께 쓰는 순수 규칙.
 *
 *  · 주문 조건을 짧은 칩 문장으로 (탭하면 전체 주문 보기)
 *  · 단계별로 지금 펼쳐 보이는 도구 탭
 *  · 다음 단계가 막혔을 때 '한 가지 행동' 문장 (색으로만 막지 않는다)
 *  · 동물병원 OS 이모지 → 깔끔한 미니 SVG 아이콘 이름
 */

// ── 주문 조건 칩 ─────────────────────────────────────────────────────────────

export interface OrderCheckLike {
  label: string;
  met: boolean;
}

/** 조건 이름에서 꼬리 설명을 떼어 짧은 말로 — '3층으로 쌓기' → '3층', '단서: 기운 없음' → '기운 없음' */
export function shortConditionLabel(label: string): string {
  const s = String(label ?? '')
    .trim()
    .replace(/^단서:\s*/, '')
    .replace(/\s*(으로|로)\s*(쌓기|만들기|염색)$/, '')
    .replace(/\s*(넣기|달기|올리기|놓기|고르기|교배하기|수확하기)$/, '')
    .trim();
  return s || '주문';
}

/** 주문 조건을 「딸기 크림 1/3」 같은 짧은 칩 문장으로 — 다 맞으면 완료 문장 */
export function orderChipText(checks: OrderCheckLike[]): string {
  const total = checks.length;
  if (total === 0) return '';
  const met = checks.filter((c) => c.met).length;
  if (met === total) return `주문 조건 ${total}/${total} · 다 맞았어`;
  const first = checks.find((c) => !c.met) ?? checks[total - 1];
  return `${shortConditionLabel(first?.label ?? '주문')} ${met}/${total}`;
}

// ── 단계별 도구 탭 ───────────────────────────────────────────────────────────

export const BAKER_BUILD_TABS = ['tier', 'sponge', 'cream'] as const;
export type BakerBuildTab = (typeof BAKER_BUILD_TABS)[number];
export const BAKER_DECO_TABS = ['filling', 'icing', 'topping', 'dish'] as const;
export type BakerDecoTab = (typeof BAKER_DECO_TABS)[number];
export const VET_MIX_TABS = ['ingredient', 'main', 'grind', 'heat'] as const;
export type VetMixTab = (typeof VET_MIX_TABS)[number];
export const BOUTIQUE_DYE_TABS = ['base', 'fabric', 'dyeA', 'dyeB', 'mix'] as const;
export type BoutiqueDyeTab = (typeof BOUTIQUE_DYE_TABS)[number];

/** 지금 탭이 그 단계에 없으면(예: 주 재료가 사라짐) 첫 탭으로 돌아간다 */
export function visibleTab<T extends string>(active: T, tabs: readonly T[], fallback?: T): T {
  if (tabs.includes(active)) return active;
  return fallback && tabs.includes(fallback) ? fallback : tabs[0];
}

/** 동물병원 조제 탭 — 재료를 하나도 안 골랐으면 '주 재료' 탭은 숨긴다 */
export function vetMixTabs(ingredientCount: number): VetMixTab[] {
  return ingredientCount > 0 ? [...VET_MIX_TABS] : ['ingredient', 'grind', 'heat'];
}

// ── 막혔을 때 한 가지 행동 문장 ──────────────────────────────────────────────

/** 빵집 — 3단계에서 주문 조건이 남아 있으면 그 수를 알려 준다 */
export function bakerNextBlockReason(step: 1 | 2 | 3, opts: { unmet: number }): string | null {
  if (step === 3 && opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  return null;
}

/** 동물병원 — 관찰(단서) · 조제(재료 2가지) · 완성(주문 조건) */
export function vetNextBlockReason(
  stage: 'scan' | 'mix' | 'result',
  opts: { cluesLeft: number; ingredients: number; unmet: number },
): string | null {
  if (stage === 'scan') {
    if (opts.cluesLeft <= 0) return null;
    return opts.cluesLeft === 1 ? '단서 한 곳 더 스캔' : `단서 ${opts.cluesLeft}곳 더 스캔`;
  }
  if (stage === 'mix') {
    if (opts.ingredients >= 2) return null;
    return opts.ingredients === 0 ? '재료 두 가지 넣어' : '재료 하나 더 넣어';
  }
  return opts.unmet > 0 ? `조건 ${opts.unmet}가지 남았어` : null;
}

/** 부티크 — 패치 한도 · 완성(주문 조건) */
export function boutiqueNextBlockReason(
  stage: 'dye' | 'deco' | 'runway',
  opts: { decos: number; maxDecos: number; unmet: number },
): string | null {
  if (stage === 'deco' && opts.decos >= opts.maxDecos) return `장식 ${opts.maxDecos}개까지`;
  if (stage === 'runway' && opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  return null;
}

// ── 동물병원: OS 이모지 → 미니 SVG 아이콘 이름 ───────────────────────────────

/** Icon.tsx 의 IconName 중 v2.0 배치1에서 쓰는 것들만 */
export type V2IconName =
  | 'sprout' | 'jar' | 'pot' | 'leaf' | 'flower' | 'drop' | 'blueberry' | 'stars' | 'sun' | 'moon'
  | 'sparkle' | 'heart' | 'coin' | 'flame' | 'snowflake' | 'star';

/** 약초·열매 재료 10종 */
export const VET_INGREDIENT_ICON: Record<string, V2IconName> = {
  ginseng: 'sprout',
  honey: 'jar',
  ginger: 'pot',
  mint: 'leaf',
  bellflower: 'flower',
  pear: 'drop',
  blueberry: 'blueberry',
  flax: 'stars',
  chamomile: 'sun',
  lavender: 'moon',
};

/** 효과 태그 5종 */
export const VET_TAG_ICON: Record<string, V2IconName> = {
  vitality: 'sun',
  tummy: 'leaf',
  throat: 'drop',
  coat: 'sparkle',
  sleep: 'moon',
};

/** 영양제 형태 4종 */
export const VET_FORM_ICON: Record<string, V2IconName> = {
  powder: 'jar',
  pill: 'coin',
  syrup: 'drop',
  jelly: 'heart',
};

/** 불 세기 4종 — 가열 안 함은 눈송이, 불은 개수(1·2·3)로 강도를 보여 준다 */
export const VET_HEAT_ICON: Record<string, V2IconName> = {
  none: 'snowflake',
  low: 'flame',
  mid: 'flame',
  high: 'flame',
};

export const VET_HEAT_FLAMES: Record<string, number> = { none: 0, low: 1, mid: 2, high: 3 };

/** 증상(단서) 5종 — 클레이 단서 타일 에셋이 없을 때 쓰는 대체 아이콘 */
export const VET_SYMPTOM_ICON: Record<string, V2IconName> = {
  tired: 'coin',
  tummy: 'stars',
  throat: 'drop',
  fur: 'sparkle',
  sleep: 'moon',
};

export function vetIconName(kind: 'ingredient' | 'tag' | 'form' | 'heat' | 'symptom', id: string): V2IconName {
  if (kind === 'ingredient') return VET_INGREDIENT_ICON[id] ?? 'leaf';
  if (kind === 'tag') return VET_TAG_ICON[id] ?? 'sparkle';
  if (kind === 'form') return VET_FORM_ICON[id] ?? 'jar';
  if (kind === 'heat') return VET_HEAT_ICON[id] ?? 'flame';
  return VET_SYMPTOM_ICON[id] ?? 'sparkle';
}

// ══════════════════════════════════════════════════════════════
// v2.0 화면 정리 (배치 2) — 화실 · 농부 · 작곡가 작업대가 함께 쓰는 순수 규칙
// ══════════════════════════════════════════════════════════════

// ── 화실(ArtistScreen) 단계별 도구 탭 ─────────────────────────────────────────
export type ArtistTab =
  | 'track' | 'shape' | 'size' | 'form'
  | 'pigA' | 'pigB' | 'texture'
  | 'glazeA' | 'glazeB' | 'pattern'
  | 'frame' | 'fired' | 'seal';

export const ARTIST_PAINT_TABS: Record<1 | 2 | 3, ArtistTab[]> = {
  1: ['track', 'shape', 'size'],
  2: ['pigA', 'pigB', 'texture'],
  3: ['frame', 'seal'],
};
export const ARTIST_POTTERY_TABS: Record<1 | 2 | 3, ArtistTab[]> = {
  1: ['track', 'form', 'shape'],
  2: ['glazeA', 'glazeB', 'pattern'],
  3: ['fired', 'seal'],
};
/** 화실 — 지금 트랙·단계에서 펼칠 도구 탭 목록 */
export function artistTabsFor(track: 'paint' | 'pottery', step: 1 | 2 | 3): ArtistTab[] {
  return (track === 'pottery' ? ARTIST_POTTERY_TABS : ARTIST_PAINT_TABS)[step];
}
export const ARTIST_TAB_LABEL: Record<ArtistTab, string> = {
  track: '종류',
  shape: '모양 틀',
  size: '크기',
  form: '모양·흙',
  pigA: '물감 A',
  pigB: '물감 B',
  texture: '질감·파츠',
  glazeA: '유약 1',
  glazeB: '유약 2',
  pattern: '문양',
  frame: '액자',
  fired: '가마 결과',
  seal: '사인',
};

/** 화실 — 막혔을 때 한 가지 행동 문장 (스텐실 놓기 · 물감 채우기 · 주문 조건) */
export function artistNextBlockReason(
  track: 'paint' | 'pottery',
  step: 1 | 2 | 3,
  opts: { stencils: number; unfilled: number; unmet: number },
): string | null {
  if (track === 'paint') {
    if (step === 1 && opts.stencils === 0) return '스텐실을 하나 놓아 줘';
    if (step === 2 && opts.unfilled > 0) {
      return opts.unfilled === 1 ? '스텐실 하나 더 채워 줘' : `스텐실 ${opts.unfilled}개 더 채워 줘`;
    }
  }
  if (step === 3 && opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  return null;
}

// ── 농부(FarmerScreen) 단계별 도구 탭 ─────────────────────────────────────────
export const FARMER_PLANT_TABS = ['grid', 'seedA', 'seedB', 'cross'] as const;
export type FarmerPlantTab = (typeof FARMER_PLANT_TABS)[number];
export const FARMER_HARVEST_TABS = ['basket', 'ribbon', 'tag', 'species'] as const;
export type FarmerHarvestTab = (typeof FARMER_HARVEST_TABS)[number];
export const FARMER_PLANT_TAB_LABEL: Record<FarmerPlantTab, string> = {
  grid: '밭 크기',
  seedA: '씨앗 ①',
  seedB: '씨앗 ②',
  cross: '교배 카드',
};
export const FARMER_HARVEST_TAB_LABEL: Record<FarmerHarvestTab, string> = {
  basket: '바구니',
  ribbon: '리본',
  tag: '태그',
  species: '품종 카드',
};

/** 농부 — 막혔을 때 한 가지 행동 문장 (심기 · 물길 퍼즐 · 수확 · 주문 조건) */
export function farmerNextBlockReason(
  step: 1 | 2 | 3,
  opts: { unplanted: number; solved: boolean; pestsLeft: number; growthDone: boolean; leftHarvest: number; unmet: number },
): string | null {
  if (step === 1 && opts.unplanted > 0) return `밭 ${opts.unplanted}곳에 심어`;
  if (step === 2 && !opts.solved) {
    return opts.pestsLeft > 0 ? '해충부터 눌러 정리해' : '관을 돌려 물길을 이어';
  }
  if (step === 3) {
    if (!opts.growthDone) return '다 자라면 톡톡 수확해';
    if (opts.leftHarvest > 0) {
      return opts.leftHarvest === 1 ? '한 칸 더 수확해' : `${opts.leftHarvest}칸 더 수확해`;
    }
    if (opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  }
  return null;
}

// ── 작곡가(ComposerScreen) 단계별 도구 탭 ─────────────────────────────────────
export const COMPOSER_S1_TABS = ['instrument', 'mood'] as const;
export type ComposerS1Tab = (typeof COMPOSER_S1_TABS)[number];
export const COMPOSER_S3_TABS = ['cover', 'sticker', 'seal'] as const;
export type ComposerS3Tab = (typeof COMPOSER_S3_TABS)[number];
export const COMPOSER_S1_TAB_LABEL: Record<ComposerS1Tab, string> = { instrument: '악기', mood: '분위기' };
export const COMPOSER_S3_TAB_LABEL: Record<ComposerS3Tab, string> = { cover: '표지', sticker: '스티커', seal: '도장' };

/** 작곡가 — 막혔을 때 한 가지 행동 문장 (음표 · 주문 조건) */
export function composerNextBlockReason(step: 1 | 2 | 3, opts: { notes: number; unmet: number }): string | null {
  if (step === 3) {
    if (opts.notes === 0) return '음표를 먼저 찍어';
    if (opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  }
  return null;
}

// ── 작곡가: 스티커·도장 글자 그림 → 미니 SVG 아이콘 이름 ───────────────────────
/** Icon.tsx 의 IconName 중 배치2에서 쓰는 것들만 */
export type V2bIconName =
  | 'music' | 'star' | 'heart' | 'sparkle' | 'moon' | 'flower' | 'cloud' | 'sun' | 'close' | 'pencil';

/** 음표 스티커 9종(없음 포함) */
export const COMPOSER_STICKER_ICON: Record<string, V2bIconName> = {
  none: 'close',
  note: 'music',
  notes: 'music',
  star: 'star',
  heart: 'heart',
  sparkle: 'sparkle',
  moon: 'moon',
  cloud: 'cloud',
  flower: 'flower',
};

/** 사인 도장 4종 */
export const COMPOSER_SEAL_ICON: Record<string, V2bIconName> = {
  star: 'star',
  heart: 'heart',
  note: 'music',
  moon: 'moon',
};

export function composerStickerIcon(id: string): V2bIconName {
  return COMPOSER_STICKER_ICON[id] ?? 'music';
}
export function composerSealIcon(id: string): V2bIconName {
  return COMPOSER_SEAL_ICON[id] ?? 'star';
}

// ══════════════════════════════════════════════════════════════
// v2.0 화면 정리 (배치 3) — 별지기 · 교사 · 호텔리어 작업대가 함께 쓰는 순수 규칙
// ══════════════════════════════════════════════════════════════

// ── 별지기(StargazerScreen) 단계별 도구 탭 ─────────────────────
export const STARGAZER_S1_TABS = ['focus', 'tone'] as const;
export type StargazerS1Tab = (typeof STARGAZER_S1_TABS)[number];
export const STARGAZER_S3_TABS = ['vessel', 'bead', 'ribbon', 'charm'] as const;
export type StargazerS3Tab = (typeof STARGAZER_S3_TABS)[number];
export type StargazerTab = StargazerS1Tab | StargazerS3Tab;
export const STARGAZER_TAB_LABEL: Record<StargazerTab, string> = {
  focus: '초점',
  tone: '밤하늘',
  vessel: '그릇',
  bead: '구슬',
  ribbon: '리본',
  charm: '참',
};
/** 별지기 — 막혔을 때 한 가지 행동 문장 (초점 · 별 잇기 · 주문 조건) */
export function stargazerNextBlockReason(
  step: 1 | 2 | 3,
  opts: { focused: boolean; edgesLeft: number; unmet: number },
): string | null {
  if (step === 1) return opts.focused ? null : '초점 다이얼을 맞춰 선명하게 해 줘';
  if (step === 2) return opts.edgesLeft > 0 ? '별을 이어 선을 완성해' : null;
  return opts.unmet > 0 ? `조건 ${opts.unmet}가지 남았어` : null;
}

// ── 교사(TeacherScreen) 단계별 도구 탭 ─────────────────────────
export const TEACHER_S1_TABS = ['hero', 'place', 'event'] as const;
export type TeacherS1Tab = (typeof TEACHER_S1_TABS)[number];
export const TEACHER_S2_TABS = ['cut', 'sticker', 'bubble'] as const;
export type TeacherS2Tab = (typeof TEACHER_S2_TABS)[number];
export const TEACHER_S3_TABS = ['cover', 'title', 'ribbon', 'coverSticker'] as const;
export type TeacherS3Tab = (typeof TEACHER_S3_TABS)[number];
export type TeacherTab = TeacherS1Tab | TeacherS2Tab | TeacherS3Tab;
export const TEACHER_TAB_LABEL: Record<TeacherTab, string> = {
  hero: '주인공',
  place: '장소',
  event: '사건',
  cut: '컷',
  sticker: '스티커',
  bubble: '말풍선',
  cover: '표지',
  title: '제목',
  ribbon: '리본',
  coverSticker: '표지 스티커',
};
/** 교사 — 막혔을 때 한 가지 행동 문장 (스티커·말풍선 · 주문 조건) */
export function teacherNextBlockReason(
  step: 1 | 2 | 3,
  opts: { decorated: boolean; unmet: number },
): string | null {
  if (step === 2 && !opts.decorated) return '스티커와 말풍선을 넣어';
  if (step === 3) {
    if (!opts.decorated) return '스티커와 말풍선을 넣어';
    if (opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  }
  return null;
}

// ── 호텔리어(HotelierScreen) 단계별 도구 탭 ────────────────────
export const HOTELIER_S1_TABS = ['theme', 'bedding', 'light'] as const;
export type HotelierS1Tab = (typeof HOTELIER_S1_TABS)[number];
export const HOTELIER_S2_TABS = ['spot', 'work', 'prop'] as const;
export type HotelierS2Tab = (typeof HOTELIER_S2_TABS)[number];
export const HOTELIER_S3_TABS = ['card', 'seal', 'gift'] as const;
export type HotelierS3Tab = (typeof HOTELIER_S3_TABS)[number];
export type HotelierTab = HotelierS1Tab | HotelierS2Tab | HotelierS3Tab;
export const HOTELIER_TAB_LABEL: Record<HotelierTab, string> = {
  theme: '테마',
  bedding: '침구',
  light: '조명',
  spot: '자리',
  work: '내 작품',
  prop: '소품',
  card: '카드',
  seal: '리본',
  gift: '기프트',
};
/** 호텔리어 — 막혔을 때 한 가지 행동 문장 (진열 · 주문 조건) */
export function hotelierNextBlockReason(
  step: 1 | 2 | 3,
  opts: { decorated: boolean; unmet: number },
): string | null {
  if (step === 2 && !opts.decorated) return '진열 자리에 하나 놓아';
  if (step === 3) {
    if (!opts.decorated) return '진열 자리에 하나 놓아';
    if (opts.unmet > 0) return `조건 ${opts.unmet}가지 남았어`;
  }
  return null;
}

// ── 교사: 반짝 사건 그림 → 미니 SVG 아이콘 이름 ─────────────────
/** Icon.tsx 의 IconName 중 배치3에서 쓰는 것들만 */
export type V2cIconName = 'key' | 'footprint' | 'flower' | 'mail' | 'close' | 'sparkle';

/** 반짝 사건 4종 (데이터의 이모지 아이콘을 대신한다) */
export const TEACHER_EVENT_ICON: Record<string, V2cIconName> = {
  lostkey: 'key',
  footprint: 'footprint',
  singingflower: 'flower',
  windletter: 'mail',
};

export function teacherEventIcon(id: string): V2cIconName {
  return TEACHER_EVENT_ICON[id] ?? 'sparkle';
}
