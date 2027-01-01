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
    .replace(/\s*(넣기|달기|올리기)$/, '')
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
