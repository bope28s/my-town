/**
 * v1.2 — 직업 미니게임의 작업 초안(activityDraft) 직렬화를 한 곳에 모은다.
 *
 *  - 화면의 일반 임시 저장(useEffect)과 앨범 정리 직전 저장(limitCleanup)이 **같은 직렬화 함수**를 쓴다.
 *    (예전에는 두 곳이 각자 객체 리터럴을 써서, 앨범 정리 직전 저장에 workName·stickerPos 가 빠졌다)
 *  - 10개 직업 모두 `workName`(입력해 둔 작품 제목)을 초안에 담는다 — 앨범에 다녀와도 제목이 남는다.
 *  - 새 작품을 시작할 때(resetForNew)에만 화면이 workName 을 빈 문자열로 되돌린다.
 */

export interface DraftWithWorkName {
  workName: string;
}

function serialize<T extends object>(fields: T, workName: string): T & { workName: string } {
  return { ...fields, workName: workName ?? '' };
}

// ── 빵집 ──────────────────────────────────────────────
export interface BakerDraftFields extends DraftWithWorkName {
  step: number;
  phase: string;
  layers: unknown;
  selectedLayer: number;
  fillings: unknown;
  bake: string;
  inner: number;
  outer: number;
  heat: string;
  steamed: boolean;
  icing: string;
  icingStyle: string;
  toppings: unknown;
  dishShape: string;
  dishColor: string;
}
export function serializeBakerDraft<T extends BakerDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      phase: s.phase,
      layers: s.layers,
      selectedLayer: s.selectedLayer,
      fillings: s.fillings,
      bake: s.bake,
      inner: s.inner,
      outer: s.outer,
      heat: s.heat,
      steamed: s.steamed,
      icing: s.icing,
      icingStyle: s.icingStyle,
      toppings: s.toppings,
      dishShape: s.dishShape,
      dishColor: s.dishColor,
    },
    s.workName,
  ) as unknown as T;
}

// ── 꽃집 ──────────────────────────────────────────────
export interface FloristDraftFields extends DraftWithWorkName {
  stage: string;
  vessel: string;
  vesselColor: string;
  stems: unknown;
  leaves: unknown;
  care: unknown;
  trimmedLeaves: number;
  ribbon: string;
  card: string;
  selectedFlower: string;
  selectedTint: string;
  selectedLeaf: string;
}
export function serializeFloristDraft<T extends FloristDraftFields>(s: T): T {
  return serialize(
    {
      stage: s.stage,
      vessel: s.vessel,
      vesselColor: s.vesselColor,
      stems: s.stems,
      leaves: s.leaves,
      care: s.care,
      trimmedLeaves: s.trimmedLeaves,
      ribbon: s.ribbon,
      card: s.card,
      selectedFlower: s.selectedFlower,
      selectedTint: s.selectedTint,
      selectedLeaf: s.selectedLeaf,
    },
    s.workName,
  ) as unknown as T;
}

// ── 동물병원 ──────────────────────────────────────────
export interface VetDraftFields extends DraftWithWorkName {
  stage: string;
  animal: string;
  scanned: unknown;
  foundClues: unknown;
  ingredients: unknown;
  main: string | null;
  grind: number;
  heat: string;
  card: string;
}
export function serializeVetDraft<T extends VetDraftFields>(s: T): T {
  return serialize(
    {
      stage: s.stage,
      animal: s.animal,
      scanned: s.scanned,
      foundClues: s.foundClues,
      ingredients: s.ingredients,
      main: s.main,
      grind: s.grind,
      heat: s.heat,
      card: s.card,
    },
    s.workName,
  ) as unknown as T;
}

// ── 부티크 ────────────────────────────────────────────
export interface FashionDraftFields extends DraftWithWorkName {
  stage: string;
  base: string;
  fabric: string;
  dyeA: string;
  dyeB: string;
  mix: number;
  dyeStyle: string;
  decos: unknown;
  selectedDeco: string;
}
export function serializeFashionDraft<T extends FashionDraftFields>(s: T): T {
  return serialize(
    {
      stage: s.stage,
      base: s.base,
      fabric: s.fabric,
      dyeA: s.dyeA,
      dyeB: s.dyeB,
      mix: s.mix,
      dyeStyle: s.dyeStyle,
      decos: s.decos,
      selectedDeco: s.selectedDeco,
    },
    s.workName,
  ) as unknown as T;
}

// ── 농장 ──────────────────────────────────────────────
export interface FarmerDraftFields extends DraftWithWorkName {
  step: number;
  gridId: string;
  baseSeed: number;
  tiles: unknown;
  a: string;
  b: string;
  harvested: unknown;
  harvestedPlots: unknown;
  growth: unknown;
  pestsCleared: number;
  basket: string;
  ribbon: string;
  tag: string;
  growthDone: boolean;
}
export function serializeFarmerDraft<T extends FarmerDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      gridId: s.gridId,
      baseSeed: s.baseSeed,
      tiles: s.tiles,
      a: s.a,
      b: s.b,
      harvested: s.harvested,
      harvestedPlots: s.harvestedPlots,
      growth: s.growth,
      pestsCleared: s.pestsCleared,
      basket: s.basket,
      ribbon: s.ribbon,
      tag: s.tag,
      growthDone: s.growthDone,
    },
    s.workName,
  ) as unknown as T;
}

// ── 화실 ──────────────────────────────────────────────
export interface ArtistDraftFields extends DraftWithWorkName {
  step: number;
  track: string;
  stencils: unknown;
  parts: unknown;
  selectedIdx: number;
  pigA: string;
  pigB: string;
  mix: number;
  texture: string;
  armedPart: string | null;
  frame: string;
  seal: string | null;
  sealColor: string;
  pottery: unknown;
  kilnOpen: boolean;
}
export function serializeArtistDraft<T extends ArtistDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      track: s.track,
      stencils: s.stencils,
      parts: s.parts,
      selectedIdx: s.selectedIdx,
      pigA: s.pigA,
      pigB: s.pigB,
      mix: s.mix,
      texture: s.texture,
      armedPart: s.armedPart,
      frame: s.frame,
      seal: s.seal,
      sealColor: s.sealColor,
      pottery: s.pottery,
      kilnOpen: s.kilnOpen,
    },
    s.workName,
  ) as unknown as T;
}

// ── 음악실 (작곡가) — stickerPos(스티커 위치)까지 보존 ──────
export interface ComposerDraftFields extends DraftWithWorkName {
  step: number;
  instrument: string;
  mood: string;
  notes: unknown;
  cover: string;
  sticker: string;
  stickerPos?: { x: number; y: number };
  seal: string | null;
  sealColor?: string;
  history: unknown;
}
export function serializeComposerDraft<T extends ComposerDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      instrument: s.instrument,
      mood: s.mood,
      notes: s.notes,
      cover: s.cover,
      sticker: s.sticker,
      stickerPos: s.stickerPos,
      seal: s.seal,
      sealColor: s.sealColor,
      history: s.history,
    },
    s.workName,
  ) as unknown as T;
}

// ── 별빛 천문대 (별지기) ─────────────────────────────────
export interface StargazerDraftFields extends DraftWithWorkName {
  step: number;
  tone: string;
  constellation: string;
  focus: number;
  edges: unknown;
  vessel: string;
  bead: string;
  ribbon: string;
  charm: string;
  history: unknown;
}
export function serializeStargazerDraft<T extends StargazerDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      tone: s.tone,
      constellation: s.constellation,
      focus: s.focus,
      edges: s.edges,
      vessel: s.vessel,
      bead: s.bead,
      ribbon: s.ribbon,
      charm: s.charm,
      history: s.history,
    },
    s.workName,
  ) as unknown as T;
}

// ── 무지개 학교 (교사) ──────────────────────────────────
export interface TeacherDraftFields extends DraftWithWorkName {
  step: number;
  hero: string;
  place: string;
  event: string;
  stickers: unknown;
  bubbles: unknown;
  bubbleSide: unknown;
  cover: string;
  ribbon: string;
  coverSticker: string;
  titleIdx: number;
  cut: number;
  history: unknown;
}
export function serializeTeacherDraft<T extends TeacherDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      hero: s.hero,
      place: s.place,
      event: s.event,
      stickers: s.stickers,
      bubbles: s.bubbles,
      bubbleSide: s.bubbleSide,
      cover: s.cover,
      ribbon: s.ribbon,
      coverSticker: s.coverSticker,
      titleIdx: s.titleIdx,
      cut: s.cut,
      history: s.history,
    },
    s.workName,
  ) as unknown as T;
}

// ── 구름 호텔 (호텔리어) ─────────────────────────────────
export interface HotelierDraftFields extends DraftWithWorkName {
  step: number;
  theme: string;
  bedding: string;
  light: string;
  placements: unknown;
  card: string;
  seal: string;
  gift: string;
  spot: string;
  history: unknown;
}
export function serializeHotelierDraft<T extends HotelierDraftFields>(s: T): T {
  return serialize(
    {
      step: s.step,
      theme: s.theme,
      bedding: s.bedding,
      light: s.light,
      placements: s.placements,
      card: s.card,
      seal: s.seal,
      gift: s.gift,
      spot: s.spot,
      history: s.history,
    },
    s.workName,
  ) as unknown as T;
}
