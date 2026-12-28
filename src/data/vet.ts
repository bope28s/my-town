import type {
  MissionCondition,
  MissionType,
  OrderCheck,
  VetAnimalId,
  VetCardId,
  VetEffectTag,
  VetFormId,
  VetFormula,
  VetHeatId,
  VetIngredientId,
  VetSymptomId,
  VetWorkPayload,
  VetZoneId,
} from '../domain/types';

/**
 * 동물병원 2차 개편 — 「몽글 약국 · 맞춤 영양제 실험실」
 *  1단계 관찰: 마법 X-레이 스캐너로 동물 손님의 몸 5곳을 살펴 단서(증상) 3가지를 찾는다
 *  2단계 조제: 약초·열매·꿀을 2~3가지 골라 주 재료를 정하고 → 절구로 빻고 → 플라스크에서 불 세기를 골라 조제한다
 *  3단계 결과: 조합에 따라 색·형태·이름이 달라지는 영양제 + 코믹 반전 리액션 · 도감 기록 · 완치 동물 마을 방문
 */

// ── 증상(단서) 5종 ────────────────────────────────────────────
export interface VetSymptomDef {
  id: VetSymptomId;
  /** 길게 보여 주는 문장 */
  label: string;
  /** 짧은 이름 (조건 카드·도감) */
  short: string;
  emoji: string;
  /** 기존 3D 클레이 단서 타일 에셋 (없으면 emoji 타일로 그린다) */
  asset: string | null;
  /** 이 증상에 필요한 효과 태그 */
  tag: VetEffectTag;
  /** 스캐너로 살펴보는 몸 부위 */
  zone: VetZoneId;
  /** 스캔했을 때 나오는 X-레이 한 줄 */
  finding: string;
  hint: string;
}

export const VET_SYMPTOMS: VetSymptomDef[] = [
  {
    id: 'tired',
    label: '기운이 없어요',
    short: '기운 없음',
    emoji: '🪫',
    asset: 'clue-tired',
    tag: 'vitality',
    zone: 'chest',
    finding: '가슴 속 반짝이(에너지)가 반쯤 꺼져 있어요',
    hint: '가슴 부위를 스캔해요',
  },
  {
    id: 'tummy',
    label: '배에서 꾸르륵 소리가 나요',
    short: '배 꾸르륵',
    emoji: '🫧',
    asset: 'clue-tummy',
    tag: 'tummy',
    zone: 'belly',
    finding: '배 속에서 보글보글 거품이 소용돌이쳐요',
    hint: '배 부위를 스캔해요',
  },
  {
    id: 'throat',
    label: '목이 칼칼해요',
    short: '목 칼칼',
    emoji: '🗣️',
    asset: 'clue-thirsty',
    tag: 'throat',
    zone: 'neck',
    finding: '목 안쪽이 빨갛게 달아올라 있어요',
    hint: '목 부위를 스캔해요',
  },
  {
    id: 'fur',
    label: '털이 푸석푸석해요',
    short: '털 푸석',
    emoji: '🪶',
    asset: 'clue-fur',
    tag: 'coat',
    zone: 'back',
    finding: '등·털 부위에 윤기 물방울이 메말라 있어요',
    hint: '등·털 부위를 스캔해요',
  },
  {
    id: 'sleep',
    label: '밤에 잠을 못 잤어요',
    short: '잠 부족',
    emoji: '😴',
    asset: 'clue-sleep',
    tag: 'sleep',
    zone: 'head',
    finding: '머리 위에 별가루가 뱅뱅 돌며 졸려 해요',
    hint: '머리 부위를 스캔해요',
  },
];

export const SYMPTOM_BY_ID: Record<string, VetSymptomDef> = Object.fromEntries(VET_SYMPTOMS.map((s) => [s.id, s]));

// ── 스캔 부위 5곳 ────────────────────────────────────────────
/** 스캔 부위 5곳 */
export interface VetZoneDef {
  id: VetZoneId;
  label: string;
  emoji: string;
  /** 무대 장면 프레임에 대한 % 위치 (스캔 핀 버튼 중심) — 동물 몸 밖에 두어 얼굴·몸을 가리지 않는다 */
  x: number;
  y: number;
  /** 핀이 가리키는 몸의 부위 % 위치 (점선 끝·부위 점) */
  ax: number;
  ay: number;
}

// 몸통은 장면 프레임 가로 41~59% · 세로 36~75% 에 선다(동물 높이 40% · 작업대 위).
export const VET_ZONES: VetZoneDef[] = [
  { id: 'head', label: '머리', emoji: '😴', x: 50, y: 30, ax: 50, ay: 43 },
  { id: 'back', label: '등·털', emoji: '🪶', x: 73, y: 35, ax: 55, ay: 53.5 },
  { id: 'neck', label: '목', emoji: '🗣️', x: 27, y: 51, ax: 46.5, ay: 54 },
  { id: 'chest', label: '가슴', emoji: '🪫', x: 72, y: 52, ax: 52.5, ay: 60.5 },
  { id: 'belly', label: '배', emoji: '🫧', x: 27, y: 68, ax: 48.5, ay: 67.5 },
];

export const ZONE_BY_ID: Record<string, VetZoneDef> = Object.fromEntries(VET_ZONES.map((z) => [z.id, z]));

// ── 효과 태그 5종 ────────────────────────────────────────────
export interface VetEffectDef {
  id: VetEffectTag;
  label: string;
  emoji: string;
  color: string;
  /** 어떤 단서에 맞는 효과인지 */
  clue: VetSymptomId;
}

export const VET_EFFECTS: Record<VetEffectTag, VetEffectDef> = {
  vitality: { id: 'vitality', label: '활력 충전', emoji: '⚡', color: '#F0B43C', clue: 'tired' },
  tummy: { id: 'tummy', label: '배 편안', emoji: '🍃', color: '#8FC9A6', clue: 'tummy' },
  throat: { id: 'throat', label: '목 보호', emoji: '💧', color: '#9CC7E6', clue: 'throat' },
  coat: { id: 'coat', label: '윤기 코트', emoji: '✨', color: '#8E88DD', clue: 'fur' },
  sleep: { id: 'sleep', label: '꿀잠', emoji: '🌙', color: '#B39BE0', clue: 'sleep' },
};

export const EFFECT_LIST: VetEffectDef[] = Object.values(VET_EFFECTS);

// ── 재료 10종 ────────────────────────────────────────────────
export interface VetIngredientDef {
  id: VetIngredientId;
  name: string;
  emoji: string;
  tag: VetEffectTag;
  color: string;
  light: string;
  hint: string;
}

export const VET_INGREDIENTS: VetIngredientDef[] = [
  { id: 'ginseng', name: '인삼', emoji: '🌿', tag: 'vitality', color: '#E2B45F', light: '#F6DCA6', hint: '기운이 쑥쑥 — 활력 충전!' },
  { id: 'honey', name: '꿀', emoji: '🍯', tag: 'vitality', color: '#F3C544', light: '#FFE79A', hint: '달콤한 기운 보충 — 활력 충전!' },
  { id: 'ginger', name: '생강', emoji: '🫚', tag: 'tummy', color: '#E9B968', light: '#F8DBAA', hint: '배를 따뜻하게 — 배 편안!' },
  { id: 'mint', name: '페퍼민트', emoji: '🌱', tag: 'tummy', color: '#9CD4AE', light: '#CDEED7', hint: '배를 시원하게 — 배 편안!' },
  { id: 'bellflower', name: '도라지', emoji: '🌸', tag: 'throat', color: '#EDE1C4', light: '#FBF5E7', hint: '목을 보드랍게 — 목 보호!' },
  { id: 'pear', name: '배', emoji: '🍐', tag: 'throat', color: '#DCE9A5', light: '#F0F7CE', hint: '목을 촉촉하게 — 목 보호!' },
  { id: 'blueberry', name: '블루베리', emoji: '🫐', tag: 'coat', color: '#7671D4', light: '#ABA7ED', hint: '털에 윤기를 — 윤기 코트!' },
  { id: 'flax', name: '아마씨', emoji: '🌾', tag: 'coat', color: '#B88B5E', light: '#DCB995', hint: '털을 반짝반짝 — 윤기 코트!' },
  { id: 'chamomile', name: '캐모마일', emoji: '🌼', tag: 'sleep', color: '#F3DE8A', light: '#FCF2C4', hint: '스르르 졸려요 — 꿀잠!' },
  { id: 'lavender', name: '라벤더', emoji: '🪻', tag: 'sleep', color: '#B2A0DE', light: '#D8CCF2', hint: '꿈나라로 — 꿀잠!' },
];

export const INGREDIENT_BY_ID: Record<string, VetIngredientDef> = Object.fromEntries(VET_INGREDIENTS.map((i) => [i.id, i]));

export const VET_MIN_INGREDIENTS = 2;
export const VET_MAX_INGREDIENTS = 3;

// ── 절구 빻기 4단계 (0~3회) ──────────────────────────────────
export const VET_GRIND_LEVELS: Array<{ level: number; name: string; desc: string }> = [
  { level: 0, name: '안 빻음', desc: '재료가 통째로 들어가요' },
  { level: 1, name: '굵게', desc: '큼직큼직 갈렸어요' },
  { level: 2, name: '중간', desc: '고슬고슬 잘 섞여요' },
  { level: 3, name: '곱게', desc: '보송보송 가루가 돼요' },
];

/** 절구 빻기 최대 횟수 */
export const VET_GRIND_MAX = 3;

// ── 플라스크 불 세기 4종 ─────────────────────────────────────
export interface VetHeatDef {
  id: VetHeatId;
  name: string;
  emoji: string;
  temp: string;
  hint: string;
}

export const VET_HEATS: VetHeatDef[] = [
  { id: 'none', name: '가열 안 함', emoji: '🧊', temp: '찬 느낌', hint: '차갑게 그대로 섞어요' },
  { id: 'low', name: '약불', emoji: '🕯️', temp: '따끈따끈', hint: '약불로 살살 녹여요' },
  { id: 'mid', name: '중불', emoji: '🔥', temp: '따뜻하게', hint: '중불로 보글보글 끓여요' },
  { id: 'high', name: '강불', emoji: '🌋', temp: '부글부글', hint: '강불로 세게 졸여요' },
];

export const VET_HEAT_BY_ID: Record<string, VetHeatDef> = Object.fromEntries(VET_HEATS.map((h) => [h.id, h]));

// ── 영양제 형태 4종 ──────────────────────────────────────────
export interface VetFormDef {
  id: VetFormId;
  name: string;
  emoji: string;
  hint: string;
}

export const VET_FORMS: Record<VetFormId, VetFormDef> = {
  powder: { id: 'powder', name: '가루약', emoji: '🥄', hint: '안 빻거나 굵게 + 가열 안 함' },
  pill: { id: 'pill', name: '동글 알약', emoji: '⚪', hint: '곱게 빻기 + 가열 안 함' },
  syrup: { id: 'syrup', name: '시럽', emoji: '🍶', hint: '약불·중불로 따뜻하게' },
  jelly: { id: 'jelly', name: '말랑 젤리', emoji: '🍮', hint: '강불로 부글부글' },
};

// ── 동물 친구 3종 + 기본 단서 세트 (자유 창작·주문 공용) ──────
export interface VetAnimalDef {
  id: VetAnimalId;
  name: string;
  kind: string;
  emoji: string;
  /** 자유 창작에서 쓰는 기본 단서 3가지 */
  defaultClues: VetSymptomId[];
}

export const VET_ANIMALS: VetAnimalDef[] = [
  { id: 'dog', name: '콩이', kind: '강아지', emoji: '🐶', defaultClues: ['tired', 'tummy', 'throat'] },
  { id: 'cat', name: '보리', kind: '고양이', emoji: '🐱', defaultClues: ['sleep', 'fur', 'tummy'] },
  { id: 'rabbit', name: '루루', kind: '토끼', emoji: '🐰', defaultClues: ['tummy', 'fur', 'throat'] },
];

export const ANIMAL_BY_ID: Record<string, VetAnimalDef> = Object.fromEntries(VET_ANIMALS.map((a) => [a.id, a]));

export function animalDisplayName(animal: VetAnimalId): string {
  const def = ANIMAL_BY_ID[animal];
  return def ? `${def.kind} ${def.name}` : '동물 친구';
}

// ── 기념 카드 4종 ────────────────────────────────────────────
export interface VetCardDef {
  id: VetCardId;
  name: string;
  hint: string;
}

export const VET_CARDS: VetCardDef[] = [
  { id: 'heart', name: '하트 카드', hint: '따뜻한 마음이 담긴 카드' },
  { id: 'star', name: '별 카드', hint: '반짝반짝 회복을 축하해요' },
  { id: 'paw', name: '발바닥 카드', hint: '발바닥 도장이 찍힌 카드' },
  { id: 'rainbow', name: '무지개 카드', hint: '무지개처럼 환해진 카드' },
];

export const CARD_BY_ID: Record<string, VetCardDef> = Object.fromEntries(VET_CARDS.map((c) => [c.id, c]));

// ── 조합 → 영양제 (형태 · 색 · 이름 · 효과) ───────────────────
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [200, 200, 200];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** 여러 재료 색을 섞어 영양제 색을 만든다 — 주 재료가 가장 진하게 */
export function blendIngredientColors(ingredients: VetIngredientId[], main: VetIngredientId): string {
  const ids = ingredients.length > 0 ? ingredients : [main];
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const id of ids) {
    const def = INGREDIENT_BY_ID[id];
    if (!def) continue;
    const w = id === main ? 3 : 1;
    const [cr, cg, cb] = hexToRgb(def.color);
    r += cr * w;
    g += cg * w;
    b += cb * w;
    total += w;
  }
  if (total === 0) return '#C8B8A0';
  return rgbToHex(r / total, g / total, b / total);
}

/** 절구 빻기·불 세기로 영양제 형태가 정해진다 */
export function deriveForm(grind: number, heat: VetHeatId): VetFormId {
  if (heat === 'high') return 'jelly';
  if (heat === 'mid' || heat === 'low') return 'syrup';
  return grind >= 2 ? 'pill' : 'powder';
}

export function formulaTags(formula: VetFormula): VetEffectTag[] {
  const tags: VetEffectTag[] = [];
  for (const id of formula.ingredients) {
    const def = INGREDIENT_BY_ID[id];
    if (def && !tags.includes(def.tag)) tags.push(def.tag);
  }
  return tags;
}

export interface RemedySummary {
  name: string;
  form: VetFormId;
  color: string;
  mainTag: VetEffectTag;
  tags: VetEffectTag[];
  /** 이 처방이 모든 단서(증상)에 맞는지 */
  matched: boolean;
  missingTags: VetEffectTag[];
}

/** 처방 하나를 요약한다 — 이름·형태·색·효과·단서 충족 여부 */
export function summarizeFormula(formula: VetFormula, clues: VetSymptomId[]): RemedySummary {
  const safe: VetFormula = {
    ingredients: Array.isArray(formula.ingredients) ? formula.ingredients.filter((id) => id in INGREDIENT_BY_ID) : [],
    main: formula.main in INGREDIENT_BY_ID ? formula.main : 'ginseng',
    grind: Math.max(0, Math.min(VET_GRIND_MAX, Math.floor(Number(formula.grind) || 0))),
    heat: formula.heat in VET_HEAT_BY_ID ? formula.heat : 'none',
  };
  const mainDef = INGREDIENT_BY_ID[safe.main];
  const tags = formulaTags(safe);
  const form = deriveForm(safe.grind, safe.heat);
  const color = blendIngredientColors(safe.ingredients, safe.main);
  const mainTag = mainDef?.tag ?? 'vitality';
  const name = `${VET_EFFECTS[mainTag].label} ${mainDef?.name ?? ''} ${VET_FORMS[form].name}`.replace(/\s+/g, ' ').trim();
  const neededTags = Array.from(new Set(clues.map((c) => SYMPTOM_BY_ID[c]?.tag).filter(Boolean))) as VetEffectTag[];
  const missingTags = neededTags.filter((t) => !tags.includes(t));
  return {
    name: name.length > 18 ? name.slice(0, 18) : name,
    form,
    color,
    mainTag,
    tags,
    matched: missingTags.length === 0,
    missingTags,
  };
}

/** 레시피 서명 — 도감 열쇠 */
export function recipeKeyOf(formula: VetFormula): string {
  const main = formula.main;
  const others = formula.ingredients.filter((id) => id !== main).sort();
  return `${main}:${others.join('+')}:g${formula.grind}:h${formula.heat}`;
}

// ── 코믹 반전 리액션 ─────────────────────────────────────────
export interface VetReaction {
  id: string;
  title: string;
  line: string;
  mood: 'great' | 'funny' | 'oops';
}

const FORM_GREAT: Record<VetFormId, { id: string; title: string; line: (a: string) => string }> = {
  syrup: { id: 'great-syrup', title: '한 모금 반짝!', line: (a) => `${a}가 시럽을 홀짝! 눈이 반짝반짝 별빛으로 빛나요!` },
  jelly: { id: 'great-jelly', title: '말랑 젤리 냠냠!', line: (a) => `${a}가 말랑 젤리를 냠냠! 볼주머니까지 젤리처럼 말랑해졌어요!` },
  pill: { id: 'great-pill', title: '꿀꺽 알약!', line: (a) => `${a}가 알약을 꿀꺽 삼키고, 트림에서 반짝 별이 퐁! 하고 나왔어요!` },
  powder: { id: 'great-powder', title: '보송 가루약!', line: (a) => `${a}가 가루약을 냠! 콧등에 하얗게 묻었는데… 꾸륵, 재채기와 함께 기운이 솟았어요!` },
};

const MISSING_LINES: Record<VetEffectTag, { id: string; title: string; line: (a: string) => string }> = {
  vitality: { id: 'oops-vitality', title: '하품 대소동', line: (a) => `${a}가 영양제를 먹고 하품을 크게! 폭신한 쿠션처럼 슬쩍 잠들어 버렸어요. 기운이 아직 부족한가 봐요.` },
  tummy: { id: 'oops-tummy', title: '꾸르륵 개구리 소동', line: (a) => `${a}의 배에서 개구리 부르는 소리 "꾸르륵~ 꾸룩~" 이 울려 퍼졌어요!` },
  throat: { id: 'oops-throat', title: '로봇 목소리 소동', line: (a) => `${a}가 말을 하려다 "삐- 로봇 소리"만 나왔어요! 목이 아직 칼칼한가 봐요.` },
  coat: { id: 'oops-coat', title: '고슴도치 털 소동', line: (a) => `${a}의 털이 고슴도치처럼 빳빳하게 서 버렸어요! 윤기가 아직 부족해요.` },
  sleep: { id: 'oops-sleep', title: '하품 대소동', line: (a) => `${a}가 밤샘 한숨을 "하아암~" 나왔어요! 아직 잠이 부족한가 봐요.` },
};

/**
 * 조합·단서에 따른 코믹 반전 리액션.
 *  - 단서를 모두 충족하면 형태별 성공 리액션 (+ 꿀을 3가지 이상 넣으면 달콤 보너스)
 *  - 빠진 단서가 있으면 그 단서에 맞는 황당 반전 리액션
 */
export function reactionFor(animalName: string, clues: VetSymptomId[], formula: VetFormula, summary: RemedySummary): VetReaction {
  void clues;
  if (summary.missingTags.length === 0) {
    const hasHoney = formula.ingredients.includes('honey');
    if (hasHoney && formula.ingredients.length >= VET_MAX_INGREDIENTS) {
      return {
        id: 'great-honey-bonus',
        title: '달콤 보너스!',
        line: `${animalName}가 "꿀맛~!" 하며 엉덩이를 헬리콥터처럼 돌려요! 달콤함이 기운을 두 배로 올렸어요!`,
        mood: 'great',
      };
    }
    const g = FORM_GREAT[summary.form];
    return { id: g.id, title: g.title, line: g.line(animalName), mood: 'great' };
  }
  const miss = MISSING_LINES[summary.missingTags[0]];
  return { id: miss.id, title: miss.title, line: miss.line(animalName), mood: 'oops' };
}

/** 완성된 페이로드로부터 결과를 만들 때 쓰는 한 번에 계산 */
export function buildVetOutcome(animal: VetAnimalId, clues: VetSymptomId[], formula: VetFormula): Omit<VetWorkPayload, 'card'> {
  const summary = summarizeFormula(formula, clues);
  const reaction = reactionFor(animalDisplayName(animal), clues, formula, summary);
  return {
    kind: 'vet',
    animal,
    clues: clues.slice(0, 5),
    formula: {
      ingredients: formula.ingredients.slice(0, VET_MAX_INGREDIENTS),
      main: formula.main,
      grind: Math.max(0, Math.min(VET_GRIND_MAX, Math.floor(Number(formula.grind) || 0))),
      heat: formula.heat,
    },
    remedyName: summary.name,
    form: summary.form,
    formColor: summary.color,
    matched: summary.matched,
    reactionId: reaction.id,
    reactionTitle: reaction.title,
    reactionLine: reaction.line,
  };
}

// ── 주문 템플릿 ──────────────────────────────────────────────
export interface VetOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  /** 이 환자의 X-레이 단서 3가지 (첫 번째가 주증상) */
  animal: VetAnimalId;
  clues: VetSymptomId[];
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_VET_ORDER: VetOrderTemplate = {
  templateId: 'vet-first',
  title: '기운 없는 강아지 콩이',
  icon: '🐶',
  fromName: '미나',
  type: 'normal',
  animal: 'dog',
  clues: ['tired', 'tummy', 'throat'],
  conditions: [
    { key: 'clue:tired', label: '단서: 기운 없음', icon: 'search', value: 'tired', hint: 'X-레이 스캐너로 가슴 부위에서 기운 없음 단서를 찾아요' },
    { key: 'ingredient', label: '인삼 넣기', icon: '🌿', value: 'ginseng', hint: '활력에 좋은 인삼을 재료로 넣어요' },
    { key: 'heat', label: '중불로 따뜻하게', icon: '🔥', value: 'mid', hint: '플라스크 불을 중불로 맞춰요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const VET_ORDER_POOL: VetOrderTemplate[] = [
  {
    templateId: 'vet-cat-sleep',
    title: '밤샘한 고양이 보리',
    icon: '🐱',
    fromName: '토토',
    type: 'normal',
    animal: 'cat',
    clues: ['sleep', 'fur', 'tummy'],
    conditions: [
      { key: 'clue:sleep', label: '단서: 잠 부족', icon: 'search', value: 'sleep', hint: '머리 부위에서 잠 부족 단서를 찾아요' },
      { key: 'ingredient', label: '캐모마일 넣기', icon: '🌼', value: 'chamomile', hint: '꿀잠에 좋은 캐모마일을 넣어요' },
      { key: 'heat', label: '약불로 살살', icon: '🕯️', value: 'low', hint: '플라스크 불을 약불로 맞춰요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
  {
    templateId: 'vet-rabbit-tummy',
    title: '배가 꾸르륵 토끼 루루',
    icon: '🐰',
    fromName: '미나',
    type: 'normal',
    animal: 'rabbit',
    clues: ['tummy', 'fur', 'throat'],
    conditions: [
      { key: 'clue:tummy', label: '단서: 배 꾸르륵', icon: 'search', value: 'tummy', hint: '배 부위에서 꾸르륵 단서를 찾아요' },
      { key: 'ingredient', label: '생강 넣기', icon: '🫚', value: 'ginger', hint: '배를 따뜻하게 하는 생강을 넣어요' },
      { key: 'grind', label: '곱게 빻기 3번', icon: '🥣', value: 3, hint: '절구를 세 번 빻아 보송보송하게 만들어요' },
    ],
    reward: { coins: 38, xp: 18 },
  },
  {
    templateId: 'vet-dog-throat',
    title: '노래 연습한 강아지 콩이',
    icon: '🐶',
    fromName: '토토',
    type: 'normal',
    animal: 'dog',
    clues: ['throat', 'tired', 'sleep'],
    conditions: [
      { key: 'clue:throat', label: '단서: 목 칼칼', icon: 'search', value: 'throat', hint: '목 부위에서 목 칼칼 단서를 찾아요' },
      { key: 'ingredient', label: '배 넣기', icon: '🍐', value: 'pear', hint: '목을 촉촉하게 하는 배를 넣어요' },
      { key: 'form', label: '시럽으로 만들기', icon: '🍶', value: 'syrup', hint: '약불이나 중불로 따뜻하게 끓이면 시럽이 돼요' },
    ],
    reward: { coins: 40, xp: 20 },
  },
  {
    templateId: 'vet-cat-fur',
    title: '털이 푸석 고양이 보리',
    icon: '🐱',
    fromName: '미나',
    type: 'normal',
    animal: 'cat',
    clues: ['fur', 'sleep', 'tummy'],
    conditions: [
      { key: 'clue:fur', label: '단서: 털 푸석', icon: 'search', value: 'fur', hint: '등·털 부위에서 푸석함 단서를 찾아요' },
      { key: 'ingredient', label: '블루베리 넣기', icon: '🫐', value: 'blueberry', hint: '윤기에 좋은 블루베리를 넣어요' },
      { key: 'main', label: '주 재료는 블루베리', icon: '⭐', value: 'blueberry', hint: '재료를 고른 뒤 블루베리를 주 재료로 콕 짚어요' },
    ],
    reward: { coins: 38, xp: 18 },
  },
  {
    templateId: 'vet-rabbit-tired',
    title: '기운 없는 토끼 루루',
    icon: '🐰',
    fromName: '토토',
    type: 'normal',
    animal: 'rabbit',
    clues: ['tired', 'tummy', 'fur'],
    conditions: [
      { key: 'clue:tired', label: '단서: 기운 없음', icon: 'search', value: 'tired', hint: '가슴 부위에서 기운 없음 단서를 찾아요' },
      { key: 'ingredient', label: '인삼 넣기', icon: '🌿', value: 'ginseng', hint: '활력에 좋은 인삼을 넣어요' },
      { key: 'ingredient', label: '꿀도 넣기', icon: '🍯', value: 'honey', hint: '달콤한 꿀도 함께 넣어요' },
    ],
    reward: { coins: 42, xp: 20 },
  },
  {
    templateId: 'vet-dog-sleep-jelly',
    title: '잠이 부족한 강아지 콩이',
    icon: '🐶',
    fromName: '미나',
    type: 'normal',
    animal: 'dog',
    clues: ['sleep', 'throat', 'tired'],
    conditions: [
      { key: 'clue:sleep', label: '단서: 잠 부족', icon: 'search', value: 'sleep', hint: '머리 부위에서 잠 부족 단서를 찾아요' },
      { key: 'ingredient', label: '라벤더 넣기', icon: '🪻', value: 'lavender', hint: '꿀잠에 좋은 라벤더를 넣어요' },
      { key: 'form', label: '말랑 젤리로 만들기', icon: '🍮', value: 'jelly', hint: '강불로 부글부글 끓이면 젤리가 돼요' },
    ],
    reward: { coins: 42, xp: 22 },
  },
  {
    templateId: 'vet-cat-tummy-pill',
    title: '배가 꾸르륵 고양이 보리',
    icon: '🐱',
    fromName: '토토',
    type: 'normal',
    animal: 'cat',
    clues: ['tummy', 'fur', 'sleep'],
    conditions: [
      { key: 'clue:tummy', label: '단서: 배 꾸르륵', icon: 'search', value: 'tummy', hint: '배 부위에서 꾸르륵 단서를 찾아요' },
      { key: 'ingredient', label: '페퍼민트 넣기', icon: '🌱', value: 'mint', hint: '배를 편안하게 하는 페퍼민트를 넣어요' },
      { key: 'form', label: '동글 알약 만들기', icon: '⚪', value: 'pill', hint: '곱게 빻고(3번) 가열하지 않으면 알약이 돼요' },
    ],
    reward: { coins: 38, xp: 18 },
  },
  {
    templateId: 'vet-rabbit-coat',
    title: '겨울 털 토끼 루루',
    icon: '🐰',
    fromName: '미나',
    type: 'normal',
    animal: 'rabbit',
    clues: ['fur', 'throat', 'tired'],
    conditions: [
      { key: 'clue:fur', label: '단서: 털 푸석', icon: 'search', value: 'fur', hint: '등·털 부위에서 푸석함 단서를 찾아요' },
      { key: 'ingredient', label: '아마씨 넣기', icon: '🌾', value: 'flax', hint: '윤기에 좋은 아마씨를 넣어요' },
      { key: 'heat', label: '가열 안 함', icon: '🧊', value: 'none', hint: '플라스크 불을 켜지 않고 차갑게 섞어요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
];

const ALL_VET_TEMPLATES: VetOrderTemplate[] = [FIRST_VET_ORDER, ...VET_ORDER_POOL];

/** 주문(templateId)으로 환자의 동물·단서 3가지를 찾는다 — 예전·알 수 없는 주문은 동물 기본 단서로 대신한다 */
export function vetPatientOf(templateId: string | undefined, animalFallback: VetAnimalId = 'dog'): { animal: VetAnimalId; clues: VetSymptomId[] } {
  const t = ALL_VET_TEMPLATES.find((x) => x.templateId === templateId);
  if (t) return { animal: t.animal, clues: [...t.clues] };
  const def = ANIMAL_BY_ID[animalFallback] ?? VET_ANIMALS[0];
  return { animal: def.id, clues: [...def.defaultClues] };
}

// ── 주문 조건 검증 · 평가 ────────────────────────────────────
export function isVetConditionKeyValid(key: string): boolean {
  if (key === 'animal' || key === 'card' || key === 'ingredient' || key === 'main' || key === 'grind' || key === 'heat' || key === 'form') return true;
  if (key.startsWith('clue:')) return key.slice('clue:'.length) in SYMPTOM_BY_ID;
  return false;
}

export function validateVetConditions(conditions: MissionCondition[]): boolean {
  if (!Array.isArray(conditions) || conditions.length < 1 || conditions.length > 3) return false;
  for (const c of conditions) {
    if (!c || typeof c.key !== 'string' || !isVetConditionKeyValid(c.key)) return false;
    if (c.key === 'animal' && !(String(c.value) in ANIMAL_BY_ID)) return false;
    if (c.key === 'card' && !(String(c.value) in CARD_BY_ID)) return false;
    if (c.key === 'ingredient' || c.key === 'main') {
      if (!(String(c.value) in INGREDIENT_BY_ID)) return false;
    }
    if (c.key === 'grind' && !(Number(c.value) >= 1 && Number(c.value) <= VET_GRIND_MAX)) return false;
    if (c.key === 'heat' && !(String(c.value) in VET_HEAT_BY_ID)) return false;
    if (c.key === 'form' && !(String(c.value) in VET_FORMS)) return false;
  }
  return true;
}

export function evaluateVetCondition(condition: MissionCondition, payload: VetWorkPayload): boolean {
  const f = payload.formula;
  switch (condition.key) {
    case 'animal':
      return payload.animal === condition.value;
    case 'card':
      return payload.card === condition.value;
    case 'ingredient':
      return (f?.ingredients ?? []).includes(condition.value as VetIngredientId);
    case 'main':
      return f?.main === condition.value;
    case 'grind':
      return Number(f?.grind ?? 0) === Number(condition.value);
    case 'heat':
      return f?.heat === condition.value;
    case 'form':
      return payload.form === condition.value;
    default:
      if (condition.key.startsWith('clue:')) {
        const id = condition.key.slice('clue:'.length);
        return (payload.clues ?? []).includes(id as VetSymptomId);
      }
      return false;
  }
}

export function evaluateVetOrder(conditions: MissionCondition[], payload: VetWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateVetCondition(c, payload),
  }));
}

export function suggestVetTitle(payload: VetWorkPayload): string {
  const name = payload.remedyName || `${animalDisplayName(payload.animal)} 영양제`;
  return name.length > 16 ? name.slice(0, 16) : name;
}

/** 도감에 아직 못 찾은 조합을 위해 남겨 두는 힌트 */
export const VET_CODEX_HINTS: string[] = [
  '곱게 빻고(3번) 가열하지 않으면 동글 알약이 돼요',
  '약불·중불로 따뜻하게 끓이면 시럽, 강불로 부글부글 끓이면 말랑 젤리!',
  '꿀을 넣고 3가지 재료를 모두 쓰면 "달콤 보너스" 리액션이 나와요',
  '주 재료를 바꾸면 같은 재료라도 영양제 이름과 색이 달라져요',
];
