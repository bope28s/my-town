import {
  SCHEMA_VERSION,
  CATALOG_VERSION,
  START_COINS,
  XP_THRESHOLDS,
  MAX_WORKS_PER_VILLAGE,
  MAX_PLACEMENTS_PER_BUILDING,
  type BackupFile,
  type AnyWorkPayload,
  type BakerWorkPayload,
  type FloristWorkPayload,
  type VetWorkPayload,
  type VetCodexEntry,
  type CuredVisitor,
  type VetAnimalId,
  type VetSymptomId,
  type VetFormula,
  type VetIngredientId,
  MAX_VET_CODEX,
  type FashionWorkPayload,
  type ArtistWorkPayload,
  type FarmerWorkPayload,
  type FarmerCodexEntry,
  type FarmerHybridCropId,
  type ComposerWorkPayload,
  type StargazerWorkPayload,
  type TeacherWorkPayload,
  type HotelierWorkPayload,
  type Building,
  type GameData,
  type GuestStamp,
  type ItemDefinition,
  type ItemUnlock,
  type JobId,
  type JobProgress,
  type Mission,
  type MissionCondition,
  type Placement,
  type Resident,
  type ResidentAppearance,
  type RewardResult,
  type Rotation,
  type SaveSlot,
  type Settings,
  type SlotId,
  type SurfaceId,
  type Village,
  type Work,
} from './types';
import { ITEM_BY_ID, ITEM_CATALOG, STARTER_UNLOCK_ITEM_IDS, defaultLayoutFor, DEFAULT_THEME_BY_JOB } from '../data/catalog';
import { JOB_BY_ID, JOBS, VILLAGE_PLOT_IDS, OPEN_JOB_IDS, GROWABLE_JOB_IDS, EMPTY_START_COINS, GROWTH_ORDER_BONUS, nextShopCost, remainingShopJobs } from '../data/jobs';
import { ROOM_COLS, ROOM_ROWS, validateMissionConditions, evaluateBakerOrder, allConditionsMet, normalizeDish, normalizeLayers, normalizeFillings, normalizeIcing, normalizeIcingStyle, sanitizePayloadToppings, BAKE_LEVELS } from '../data/baker';
import { canBeTabletop, isTabletopHost, normalizeTabletopPlacements } from './tabletop';
import { FIRST_FLORIST_ORDER, validateFloristConditions, evaluateFloristOrder, sanitizeFloristPayload } from '../data/florist';
import { FIRST_VET_ORDER, validateVetConditions, evaluateVetOrder, INGREDIENT_BY_ID, VET_HEAT_BY_ID, SYMPTOM_BY_ID, VET_GRIND_MAX, summarizeFormula, reactionFor, recipeKeyOf, animalDisplayName } from '../data/vet';
import { FIRST_FASHION_ORDER, validateFashionConditions, evaluateFashionOrder, sanitizeFashionPayload } from '../data/fashion';
import { FIRST_ARTIST_ORDER, validateArtistConditions, evaluateArtistOrder, sanitizeArtistPayload } from '../data/artist';
import { FIRST_FARMER_ORDER, validateFarmerConditions, evaluateFarmerOrder, sanitizeFarmerPayload, isFarmerV2, HYBRID_BY_ID } from '../data/farmer';
import { FIRST_COMPOSER_ORDER, validateComposerConditions, evaluateComposerOrder, sanitizeComposerPayload } from '../data/composer';
import { FIRST_STARGAZER_ORDER, validateStargazerConditions, evaluateStargazerOrder, sanitizeStargazerPayload } from '../data/stargazer';
import { FIRST_TEACHER_ORDER, validateTeacherConditions, evaluateTeacherOrder, sanitizeTeacherPayload } from '../data/teacher';
import { FIRST_HOTELIER_ORDER, validateHotelierConditions, evaluateHotelierOrder, sanitizeHotelierPayload, HOTELIER_SPOT_BY_ID } from '../data/hotelier';
import { canMeasureFashionPixels, measureFashionEvidence } from '../render/fashionCoverage';
import { canMeasureArtistPixels, measureArtistEvidence } from '../render/artistCoverage';
import { makeGuideResidents } from '../data/npc';
import { DEFAULT_RESIDENT_NAME, findLegacyPlayerResident, protagonistOf } from './firstJob';
import {
  normalizeMemoryBookForImport,
  recordFirstWorkMemory,
  recordShopMemory,
  recordStartMemory,
  syncVillageGrowth,
  validateMemoryBook,
} from './villageMemory';
import { clampGrowthLevel, MAX_GROWTH_LEVEL } from './villageGrowth';
import { crewProfileOf } from '../data/crewProfiles';
import { TRACE_KINDS, tracesOf, validateTraces } from './villageTraces';
import { cleanHomeForDeletedWork, remapHomeWorkIds, validateHome } from './home';
import { MAX_TABLEAUX, sanitizePlazaStage, sanitizeTableau, validatePlazaStage, validateTableaux } from './tableaux';
import { HOME_DIARY_KEEP, HOME_ID, HOME_MAX_PLACEMENTS, HOME_PIN_SLOTS, HOME_WORK_SLOTS } from '../data/home';

/** 주문 기록 보관 상한 — 넘으면 오래된 완료 주문부터 정리하고 누적 수는 village.orderCounts 에 남긴다 */
export const MAX_STORED_MISSIONS = 150;
/** 백업 파일 검증에서 허용하는 주문 기록 상한(기존 401건 이상 백업 복원용) */
export const BACKUP_MAX_MISSIONS = 5000;

/** 직업별 주문 완료 누적 수 — 있으면 할당값, 없으면 저장된 완료 주문에서 센다 */
export function completedOrderCount(data: GameData, jobId: JobId): number {
  const stored = data.village.orderCounts?.[jobId];
  if (typeof stored === 'number' && Number.isFinite(stored)) return Math.max(0, Math.floor(stored));
  return data.missions.filter((m) => m.jobId === jobId && m.status === 'completed').length;
}

/** 열려 있는 직업 전체의 누적 완료 주문 수 — missions 가 정리(150건 상한)돼도 orderCounts 로 정확히 센다 */
export function totalCompletedOrders(data: GameData): number {
  return GROWABLE_JOB_IDS.reduce((sum, jid) => sum + completedOrderCount(data, jid), 0);
}

/** 새 마을 인스턴스의 고유 ID — 슬롯을 지우고 새로 만들어도 이전 마을과 겹치지 않는 난수 */
export function newVillageInstanceId(now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `vi-${now.toString(36)}-${rand}`;
}

/** villageInstanceId 가 없던 예전 슬롯에서 마을 인스턴스 ID를 안정적으로 파생한다(같은 저장 레코드 → 같은 값) */
export function legacyVillageInstanceIdOf(slot: { slotId: SlotId; villageId: string; updatedAt: number }): string {
  return `legacy-${slot.slotId}-${slot.villageId}-${slot.updatedAt}`;
}

/** 직업별 누적 주문 수 표를 빠진 직업 없이 만든다 */
export function normalizedOrderCounts(data: GameData): Record<JobId, number> {
  const out = {} as Record<JobId, number>;
  for (const jid of GROWABLE_JOB_IDS) out[jid] = completedOrderCount(data, jid);
  return out;
}

/** 오래된 완료 주문 기록을 정리한다 — 진행 중인 주문과 최근 완료 주문은 남기고 누적 수는 orderCounts 로 보존 */
export function compactMissions(data: GameData): GameData {
  if (data.missions.length <= MAX_STORED_MISSIONS) return data;
  const open = data.missions.filter((m) => m.status !== 'completed');
  const completed = data.missions.filter((m) => m.status === 'completed');
  const keepCompleted = Math.max(20, MAX_STORED_MISSIONS - open.length);
  const sorted = [...completed].sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const keepIds = new Set(sorted.slice(Math.max(0, sorted.length - keepCompleted)).map((m) => m.id));
  const missions = data.missions.filter((m) => m.status !== 'completed' || keepIds.has(m.id));
  return { ...data, missions };
}

/** 이 마을에 해당 직업의 가게가 실제로 지어져 있는지 */
export function hasShopForJob(data: GameData, jobId: JobId): boolean {
  return data.buildings.some((b) => b.jobId === jobId);
}

export function buildingForJob(data: GameData, jobId: JobId): Building | undefined {
  return data.buildings.find((b) => b.jobId === jobId);
}

/** 현재 열린 가게 — 원하는 가게가 아직 없으면 실제로 지어진 첫 가게로 바꾼다 */
export function primaryShopJobId(data: GameData, preferred: JobId): JobId {
  if (hasShopForJob(data, preferred)) return preferred;
  return data.buildings[0]?.jobId ?? preferred;
}

/** 꽃집(온실)에서 예전 기본 배치로 남아 있던 둥근 창문·벽시계 — 사용자가 직접 놓거나 옮긴 것은 숨기지 않는다 */
const LEGACY_FLORIST_HIDDEN_SEEDS: Record<number, { itemId: string; x: number; y: number }> = {
  0: { itemId: 'clock', x: 0, y: 0 },
  1: { itemId: 'window_round', x: 2, y: 0 },
  2: { itemId: 'window_round', x: 5, y: 0 },
};

export function isLegacyFloristHiddenPlacement(p: Placement): boolean {
  if (p.surfaceId !== 'wall') return false;
  if (p.itemId !== 'clock' && p.itemId !== 'window_round') return false;
  const m = /^pl-s(\d+)-florist-(\d+)$/.exec(p.placementId);
  if (!m) return false;
  const seed = LEGACY_FLORIST_HIDDEN_SEEDS[Number(m[2])];
  if (!seed) return false;
  return p.itemId === seed.itemId && p.x === seed.x && p.y === seed.y && p.rotation === 0 && p.variant === 'default';
}

/** 화면 표시와 충돌 판단이 함께 쓰는 유효 배치 목록 — 숨긴 옛 기본 장식만 빼고 사용자 수동 장식은 남긴다 */
export function visiblePlacements(data: GameData): Placement[] {
  const floristIds = new Set(data.buildings.filter((b) => b.jobId === 'florist').map((b) => b.id));
  return data.placements.filter((p) => !(floristIds.has(p.buildingId) && isLegacyFloristHiddenPlacement(p)));
}

export function visiblePlacementsForBuilding(data: GameData, buildingId: string): Placement[] {
  const building = data.buildings.find((b) => b.id === buildingId);
  return data.placements.filter((p) => {
    if (p.buildingId !== buildingId) return false;
    if (building?.jobId === 'florist' && isLegacyFloristHiddenPlacement(p)) return false;
    return true;
  });
}

export const DEFAULT_TUTORIAL_STATE = ['welcome'];

export function levelFromXp(xp: number): number {
  let level = 1;
  for (let i = 0; i < XP_THRESHOLDS.length; i++) {
    if (xp >= XP_THRESHOLDS[i]) level = i + 1;
  }
  return Math.min(level, 5);
}

export function xpInfo(xp: number): { level: number; intoLevel: number; need: number; ratio: number; nextAt: number | null } {
  const level = levelFromXp(xp);
  const currentFloor = XP_THRESHOLDS[level - 1];
  const nextAt = level < 5 ? XP_THRESHOLDS[level] : null;
  if (nextAt === null) {
    return { level, intoLevel: xp - currentFloor, need: 0, ratio: 1, nextAt: null };
  }
  const need = nextAt - currentFloor;
  return { level, intoLevel: xp - currentFloor, need, ratio: Math.max(0, Math.min(1, (xp - currentFloor) / need)), nextAt };
}

export function cleanName(raw: string, fallback: string, max = 14): string {
  const t = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return fallback;
  return t.slice(0, max);
}

export function defaultJobProgress(slotId: SlotId, villageId: string, jobId: JobId): JobProgress {
  const base = { id: `jp-s${slotId}-${jobId}`, villageId, jobId, level: 1, xp: 0, promotionStatus: 'idle' as const };
  if (jobId === 'baker') return { ...base, unlockedRecipes: ['cookie', 'star', 'heart', 'toast'], unlockedTools: ['dough', 'oven', 'cream', 'topping'] };
  if (jobId === 'florist') return { ...base, unlockedRecipes: ['rose', 'tulip', 'sunflower', 'daisy'], unlockedTools: ['trim', 'water', 'wrap'] };
  if (jobId === 'vet') return { ...base, unlockedRecipes: ['exam', 'clue-match'], unlockedTools: ['thermometer', 'bandage', 'warm_pack', 'ointment', 'water_bowl', 'snack'] };
  if (jobId === 'fashion') return { ...base, unlockedRecipes: ['dress', 'tee', 'jacket', 'hat'], unlockedTools: ['brush', 'eraser', 'pattern', 'deco'] };
  if (jobId === 'artist') return { ...base, unlockedRecipes: ['landscape', 'flower', 'animal', 'free'], unlockedTools: ['brush', 'eraser', 'bleed', 'stamp'] };
  if (jobId === 'farmer') return { ...base, unlockedRecipes: ['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower'], unlockedTools: ['sun', 'water', 'fertilizer', 'harvest'] };
  if (jobId === 'composer') return { ...base, unlockedRecipes: ['bright', 'cozy', 'sparkly', 'piano', 'xylophone', 'musicbox', 'guitar'], unlockedTools: ['note', 'listen', 'cover', 'seal'] };
  if (jobId === 'stargazer') return { ...base, unlockedRecipes: ['indigo', 'violet', 'teal', 'rose', 'midnight', 'rabbit', 'bear', 'swan', 'crown', 'whale', 'fox'], unlockedTools: ['focus', 'connect', 'vessel', 'charm'] };
  if (jobId === 'teacher') return { ...base, unlockedRecipes: ['dragon', 'rabbit', 'squirrel', 'cat', 'cabin', 'cloud', 'train', 'hill', 'lostkey', 'footprint', 'singingflower', 'windletter'], unlockedTools: ['hero', 'place', 'event', 'book'] };
  if (jobId === 'hotelier') return { ...base, unlockedRecipes: ['sunny', 'cloud', 'forest', 'sunset', 'macaron', 'herbtea', 'starcookie', 'flowerletter'], unlockedTools: ['theme', 'bedding', 'light', 'spot', 'card'] };
  return { ...base, unlockedRecipes: [], unlockedTools: [] };
}

function makeBuildingFor(slotId: SlotId, villageId: string, jobId: JobId, shopNameRaw: string | undefined, _now: number): Building {
  const jobDef = JOB_BY_ID[jobId];
  const shopName = cleanName(shopNameRaw ?? '', jobDef.buildingName, 16);
  const theme = DEFAULT_THEME_BY_JOB[jobId] ?? { wallpaper: 'wp_cream', floor: 'fl_wood' };
  const roofColor = jobId === 'baker' ? '#ff9a76' : jobId === 'florist' ? '#9fbf95' : jobId === 'vet' ? '#8fb8d8' : jobId === 'artist' ? '#e0a36b' : jobId === 'farmer' ? '#c77b52' : jobId === 'composer' ? '#9d8fd6' : jobId === 'stargazer' ? '#5a5fb0' : jobId === 'teacher' ? '#f2a07a' : jobId === 'hotelier' ? '#5fbfb3' : '#d8a7c4';
  const awning = jobId === 'baker' ? '#ffb4a2' : jobId === 'florist' ? '#f2b8c6' : jobId === 'vet' ? '#c2dcf0' : jobId === 'artist' ? '#f3d9a4' : jobId === 'farmer' ? '#b9d3a8' : jobId === 'composer' ? '#d6c8f0' : jobId === 'stargazer' ? '#b9bef0' : jobId === 'teacher' ? '#f7dd9a' : jobId === 'hotelier' ? '#bfe9e2' : '#efc0cf';
  return {
    id: `b-s${slotId}-${jobId}`,
    villageId,
    jobId,
    plotId: jobDef.plotId,
    expansionTier: 1,
    facade: { wallColor: '#fff1dd', roofColor, signText: shopName, awningColor: awning },
    customName: shopName,
    displayedWorkIds: [],
    interiorLayout: { wallpaper: theme.wallpaper, floor: theme.floor, roomW: ROOM_COLS, roomH: ROOM_ROWS },
    savedPresets: [],
  };
}

function makeDefaultPlacementsFor(slotId: SlotId, villageId: string, building: Building, _now: number): Placement[] {
  return defaultLayoutFor(building.jobId).map((p, i) => ({
    placementId: `pl-s${slotId}-${building.jobId}-${i}`,
    villageId,
    buildingId: building.id,
    itemId: p.itemId,
    workId: null,
    x: p.x,
    y: p.y,
    rotation: p.rotation,
    variant: 'default',
    surfaceId: p.surfaceId,
  }));
}

export function createInitialGame(
  slotId: SlotId,
  villageNameRaw: string,
  jobId: JobId,
  residentNameRaw: string,
  appearance: ResidentAppearance,
  now = Date.now(),
  shopNameRaw?: string,
  opts?: { plotId?: string; startMode?: 'empty' | 'full' },
): GameData {
  const villageId = `v-s${slotId}`;
  const name = cleanName(villageNameRaw, '초록빛 마을', 16);
  // 빈 마을 시작(성장 해금): 고른 빈터 한 곳에 첫 가게만 짓고, 나머지 빈터는 코인을 모아 채운다.
  // plotId·startMode 가 없으면 예전처럼 4개 직업·4개 건물이 모두 열린 마을로 시작한다(기존 저장·테스트 호환).
  const emptyStart = opts?.startMode === 'empty' || !!opts?.plotId;
  const firstPlotIdOk = !!opts?.plotId && (VILLAGE_PLOT_IDS as readonly string[]).includes(opts.plotId);
  const firstPlotId = firstPlotIdOk ? opts!.plotId! : JOB_BY_ID[jobId].plotId;
  const unlockedJobs: JobId[] = emptyStart ? [jobId] : [...OPEN_JOB_IDS];

  const plotAssignments: Record<string, JobId | null> = {};
  for (const pid of VILLAGE_PLOT_IDS) plotAssignments[pid] = null;
  if (emptyStart) plotAssignments[firstPlotId] = jobId;
  else for (const jid of OPEN_JOB_IDS) plotAssignments[JOB_BY_ID[jid].plotId] = jid;

  const player: Resident = {
    id: `r-s${slotId}-player`,
    villageId,
    name: cleanName(residentNameRaw, DEFAULT_RESIDENT_NAME, 10),
    jobId,
    appearance,
    outfitRefs: [],
    personality: '상상력이 풍부한 새내기',
    preferences: { color: '분홍색', food: '딸기 쿠키', hobby: '만들기' },
    fictionalBirthday: '봄 5일',
    petRef: null,
    isGuide: false,
  };

  const village: Village = {
    id: villageId,
    slotId,
    name,
    day: 1,
    coins: emptyStart ? EMPTY_START_COINS : START_COINS,
    tier: 1,
    chapter: 1,
    unlockedJobs,
    plotAssignments,
    facilities: ['plaza', 'fountain'],
    completedEvents: [],
    protagonistId: player.id,
    orderCounts: Object.fromEntries(OPEN_JOB_IDS.map((jid) => [jid, 0])) as Record<JobId, number>,
    ...(emptyStart ? { startMode: 'empty' as const } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const residents = [player, ...makeGuideResidents(villageId)];
  const jobProgress: JobProgress[] = OPEN_JOB_IDS.map((jid) => defaultJobProgress(slotId, villageId, jid));

  // 기본 해금 + 각 가게 기본 방 배치에 미리 놓인 가구(상점 해금 가구 포함)까지 처음부터 열어 둔다
  const itemUnlocks: ItemUnlock[] = STARTER_UNLOCK_ITEM_IDS.map((itemId) => ({
    id: `u-s${slotId}-${itemId}`,
    villageId,
    itemId,
    unlockedAt: now,
    source: 'default',
  }));

  const buildings: Building[] = emptyStart
    ? [{ ...makeBuildingFor(slotId, villageId, jobId, shopNameRaw, now), plotId: firstPlotId }]
    : OPEN_JOB_IDS.map((jid) => makeBuildingFor(slotId, villageId, jid, jid === jobId ? shopNameRaw : undefined, now));
  const placements: Placement[] = buildings.flatMap((b) => makeDefaultPlacementsFor(slotId, villageId, b, now));

  const missions: Mission[] = [makeFirstMissionForJob(villageId, slotId, jobId, now)];

  const settings: Settings = {
    id: `settings-s${slotId}`,
    slotId,
    musicVolume: 0.55,
    sfxVolume: 0.8,
    muted: false,
    reducedMotion: false,
    tutorialState: [...DEFAULT_TUTORIAL_STATE],
  };

  const slot: SaveSlot = {
    slotId,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    villageId,
    lastCheckpoint: { screen: 'village', savedAt: now },
    revision: 0,
    villageInstanceId: newVillageInstanceId(now),
  };

  return { slot, village, residents, jobProgress, itemUnlocks, buildings, placements, works: [], missions, settings };
}

/**
 * v3 5단계 — 무직 '마을 주인공'으로 시작하는 새 마을 (빈 광장).
 *  - 마을 이름과 내 대표 주인공(protagonistId, 특정 직업에 묶이지 않은 '마을 주인공')만 정해 빈 광장에 등장한다.
 *  - 가게는 하나도 없다(빈터 10곳). 첫 가게는 빈터를 눌러 무료로 짓고, 건물을 세울 때마다 그 가게의 전담 크루가 함께 만들어진다.
 *  - 기존 세이브(빈 마을 1가게 시작·4가게 시작)는 createInitialGame 그대로라 100% 호환된다.
 */
export function createFreeVillage(
  slotId: SlotId,
  villageNameRaw: string,
  protagonistNameRaw: string,
  appearance: ResidentAppearance,
  now = Date.now(),
): GameData {
  const villageId = `v-s${slotId}`;
  const name = cleanName(villageNameRaw, '초록빛 마을', 16);

  const protagonist: Resident = {
    id: `r-s${slotId}-player`,
    villageId,
    name: cleanName(protagonistNameRaw, DEFAULT_RESIDENT_NAME, 10),
    jobId: null,
    appearance,
    outfitRefs: [],
    personality: '상상력이 풍부한 마을 주인공',
    preferences: { color: '분홍색', food: '딸기 쿠키', hobby: '만들기' },
    fictionalBirthday: '봄 5일',
    petRef: null,
    isGuide: false,
  };

  const plotAssignments: Record<string, JobId | null> = {};
  for (const pid of VILLAGE_PLOT_IDS) plotAssignments[pid] = null;

  const village: Village = {
    id: villageId,
    slotId,
    name,
    day: 1,
    coins: EMPTY_START_COINS,
    tier: 1,
    chapter: 1,
    unlockedJobs: [],
    plotAssignments,
    facilities: ['plaza'],
    completedEvents: [],
    startMode: 'empty',
    protagonistId: protagonist.id,
    orderCounts: Object.fromEntries(GROWABLE_JOB_IDS.map((jid) => [jid, 0])) as Record<JobId, number>,
    growthLevel: 1,
    memoryBook: [],
    createdAt: now,
    updatedAt: now,
  };

  const residents = [protagonist, ...makeGuideResidents(villageId)];
  const jobProgress: JobProgress[] = GROWABLE_JOB_IDS.map((jid) => defaultJobProgress(slotId, villageId, jid));
  const itemUnlocks: ItemUnlock[] = STARTER_UNLOCK_ITEM_IDS.map((itemId) => ({
    id: `u-s${slotId}-${itemId}`,
    villageId,
    itemId,
    unlockedAt: now,
    source: 'default',
  }));

  const settings: Settings = {
    id: `settings-s${slotId}`,
    slotId,
    musicVolume: 0.55,
    sfxVolume: 0.8,
    muted: false,
    reducedMotion: false,
    tutorialState: [...DEFAULT_TUTORIAL_STATE],
  };

  const slot: SaveSlot = {
    slotId,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    villageId,
    lastCheckpoint: { screen: 'village', savedAt: now },
    revision: 0,
    villageInstanceId: newVillageInstanceId(now),
  };

  const base: GameData = { slot, village, residents, jobProgress, itemUnlocks, buildings: [], placements: [], works: [], missions: [], settings };
  // 추억첩 첫 장 — 「○○ 마을」 첫걸음
  return recordStartMemory(base, now);
}

/** 건물 목록에서 10개 부지 배정표를 다시 만든다 — 건물이 실제로 서 있는 부지가 항상 기준이다 */
export function syncPlotAssignments(buildings: Building[]): Record<string, JobId | null> {
  const out: Record<string, JobId | null> = {};
  for (const pid of VILLAGE_PLOT_IDS) out[pid] = null;
  const used = new Set<string>();
  for (const b of buildings) {
    const valid = VILLAGE_PLOT_IDS.includes(b.plotId as never);
    if (valid && !used.has(b.plotId)) {
      used.add(b.plotId);
      out[b.plotId] = b.jobId;
    }
  }
  return out;
}

function samePlotAssignments(a: Record<string, JobId | null>, b: Record<string, JobId | null>): boolean {
  return VILLAGE_PLOT_IDS.every((pid) => (a[pid] ?? null) === (b[pid] ?? null));
}

/** 빈 마을(성장 해금)에서 아직 지을 가게가 남았는지 / 다음 가게 비용·남은 직업 */
export function isGrowingVillage(data: GameData): boolean {
  return data.village.startMode === 'empty';
}

export function growthBonusFor(data: GameData): number {
  if (!isGrowingVillage(data)) return 0;
  return nextShopCost(data.buildings.length) === null ? 0 : GROWTH_ORDER_BONUS;
}

export interface ShopGrowthInfo {
  /** 다음 가게를 지을 수 있는지(빈 마을이고 아직 남은 직업이 있음) */
  canGrow: boolean;
  /** 다음 가게 비용 (다 못 지었으면 null) */
  cost: number | null;
  /** 지금 모은 코인으로 지을 수 있는지 */
  affordable: boolean;
  /** 아직 짓지 않은 열린 직업들 */
  remainingJobs: JobId[];
  /** 지금까지 지은 가게 수 */
  builtCount: number;
}

export function shopGrowthInfo(data: GameData): ShopGrowthInfo {
  const built = data.buildings.map((b) => b.jobId);
  const remainingJobs = remainingShopJobs(built);
  const cost = nextShopCost(data.buildings.length);
  const canGrow = isGrowingVillage(data) && remainingJobs.length > 0 && cost !== null;
  return {
    canGrow,
    cost: canGrow ? cost : null,
    affordable: canGrow && cost !== null && data.village.coins >= cost,
    remainingJobs: canGrow ? remainingJobs : [],
    builtCount: data.buildings.length,
  };
}

export type BuildShopReason = 'bad_plot' | 'not_empty' | 'already_built' | 'not_open_job' | 'no_more_shops' | 'not_enough_coins';

export interface BuildShopResidentInput {
  name: string;
  appearance: ResidentAppearance;
}

/**
 * 빈 마을 성장 해금 — 빈터(plotId)에 남은 직업 중 하나(jobId)로 새 가게를 짓고,
 * 그 가게의 새 주민 캐릭터를 함께 만든다. 코인이 모자라면 실패한다.
 * 첫 가게(무료)는 createInitialGame 이 만들고, 이 함수는 2~4번째 가게에 쓴다.
 */
export function buildShopOnPlot(
  data: GameData,
  plotId: string,
  jobId: JobId,
  shopNameRaw: string | undefined,
  residentInput: BuildShopResidentInput,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: BuildShopReason; cost?: number; building?: Building; resident?: Resident } {
  if (!(VILLAGE_PLOT_IDS as readonly string[]).includes(plotId)) return { data, ok: false, reason: 'bad_plot' };
  if ((GROWABLE_JOB_IDS as string[]).includes(jobId) === false) return { data, ok: false, reason: 'not_open_job' };
  if (data.buildings.some((b) => b.plotId === plotId)) return { data, ok: false, reason: 'not_empty' };
  if (data.buildings.some((b) => b.jobId === jobId)) return { data, ok: false, reason: 'already_built' };
  const cost = nextShopCost(data.buildings.length);
  if (cost === null) return { data, ok: false, reason: 'no_more_shops' };
  if (!isGrowingVillage(data)) return { data, ok: false, reason: 'no_more_shops' };
  if (data.village.coins < cost) return { data, ok: false, reason: 'not_enough_coins', cost };

  const villageId = data.village.id;
  const slotId = data.village.slotId;
  const building: Building = { ...makeBuildingFor(slotId, villageId, jobId, shopNameRaw, now), plotId };
  const newPlacements = makeDefaultPlacementsFor(slotId, villageId, building, now);
  // v2.2 (축 4) — 크루마다 성격·취향·가상 생일을 프로필에서 넣는다(더미값 대신)
  const crewProfile = crewProfileOf(jobId);
  const resident: Resident = {
    id: `r-s${slotId}-${jobId}`,
    villageId,
    name: cleanName(residentInput.name, DEFAULT_RESIDENT_NAME, 10),
    jobId,
    appearance: residentInput.appearance,
    outfitRefs: [],
    personality: crewProfile?.personality ?? '우리 마을 새 친구',
    preferences: crewProfile ? { ...crewProfile.likes } : { color: '초록색', food: '딸기 우유', hobby: '마을 산책' },
    fictionalBirthday: crewProfile?.birthday ?? '가을 3일',
    petRef: null,
    isGuide: false,
  };
  const buildings = [...data.buildings, building];
  const plotAssignments = syncPlotAssignments(buildings);
  // 주인공은 새 가게 주민이 아니라 처음 만든 플레이어 주민 그대로다
  const existingProtagonist =
    data.residents.find((r) => r.id === data.village.protagonistId) ??
    findLegacyPlayerResident(data.residents, slotId) ??
    data.residents.find((r) => !r.isGuide);
  const protagonistId = existingProtagonist?.id ?? resident.id;
  const unlockedJobs: JobId[] = data.village.unlockedJobs.includes(jobId) ? data.village.unlockedJobs : [...data.village.unlockedJobs, jobId];
  const jobProgress = data.jobProgress.some((p) => p.jobId === jobId)
    ? data.jobProgress
    : [...data.jobProgress, defaultJobProgress(slotId, villageId, jobId)];
  const built = touch(
    {
      ...data,
      village: {
        ...data.village,
        coins: data.village.coins - cost,
        unlockedJobs,
        plotAssignments,
        protagonistId,
        orderCounts: normalizedOrderCounts(data),
        tier: Math.max(data.village.tier, Math.min(5, buildings.length)),
      },
      buildings,
      placements: [...data.placements, ...newPlacements],
      residents: [...data.residents, resident],
      jobProgress,
    },
    now,
  );
  // v3 5단계: 가게 개업 기념 카드(전담 크루) → 마을 성장 단계가 오르면 성장 추억까지 기록한다
  const withShop = recordShopMemory(built, { jobId, shopName: getShopName(building), crew: resident }, now);
  const grown = syncVillageGrowth(withShop, now).data;
  return { data: grown, ok: true, cost, building, resident };
}

/** 예전 저장(제빵사 1개만 열린 마을)에 4개 직업 건물·성장 정보·기본 가구를 조용히 채운다 */
export function migrateGameData(data: GameData, now = Date.now()): GameData {
  let changed = false;
  const villageId = data.village.id;
  const slotId = data.village.slotId;
  const growing = data.village.startMode === 'empty';
  const unlockedJobs = [...data.village.unlockedJobs];
  if (growing) {
    // 빈 마을 저장: 실제로 지은 가게의 직업만 열려 있으면 된다 (예전 저장처럼 나머지 직업을 채우지 않는다)
    for (const b of data.buildings) {
      if (!unlockedJobs.includes(b.jobId)) {
        unlockedJobs.push(b.jobId);
        changed = true;
      }
    }
  } else {
    for (const jid of OPEN_JOB_IDS) {
      if (!unlockedJobs.includes(jid)) {
        unlockedJobs.push(jid);
        changed = true;
      }
    }
  }
  let jobProgress = data.jobProgress;
  // 빈 마을(성장 해금)은 5종(기본 4종 + 예술가)의 직업 성장 정보를, 예전 4개 가게 시작 세이브는 기본 4종만 채운다
  const missingJobPool = growing ? GROWABLE_JOB_IDS : OPEN_JOB_IDS;
  const missingJobs = missingJobPool.filter((jid) => !jobProgress.some((p) => p.jobId === jid));
  if (missingJobs.length > 0) {
    jobProgress = [...jobProgress, ...missingJobs.map((jid) => defaultJobProgress(slotId, villageId, jid))];
    changed = true;
  }
  let buildings = data.buildings;
  let placements = data.placements;
  const addedBuildings: Building[] = [];
  if (!growing) {
    for (const jid of OPEN_JOB_IDS) {
      if (!buildings.some((b) => b.jobId === jid)) {
        // 기본 부지가 이미 다른 건물에 차 있으면(옮긴 저장) 비어 있는 첫 부지에 앉힌다
        const taken = new Set([...buildings.map((b) => b.plotId), ...addedBuildings.map((b) => b.plotId)]);
        const preferred = JOB_BY_ID[jid].plotId;
        const plotId = !taken.has(preferred) ? preferred : VILLAGE_PLOT_IDS.find((p) => !taken.has(p)) ?? preferred;
        addedBuildings.push({ ...makeBuildingFor(slotId, villageId, jid, undefined, now), plotId });
      }
    }
  }
  if (addedBuildings.length > 0) {
    buildings = [...buildings, ...addedBuildings];
    placements = [...placements, ...addedBuildings.flatMap((b) => makeDefaultPlacementsFor(slotId, villageId, b, now))];
    changed = true;
  }
  // 부지 배정표는 항상 건물 위치 기준으로 맞춘다 — 옮긴 부지가 예전 기본값으로 되돌아가지 않는다
  const plotAssignments = syncPlotAssignments(buildings);
  if (!samePlotAssignments(plotAssignments, data.village.plotAssignments)) changed = true;
  // 주인공 ID — 예전 저장(없음)은 첫 플레이어 ID(r-s{n}-player)를 먼저 찾고, 없으면 첫 비안내 주민으로 정한다
  let protagonistId = data.village.protagonistId;
  const protagonistValid = !!protagonistId && data.residents.some((r) => r.id === protagonistId);
  if (!protagonistValid) {
    // 구버전에서 다른 슬롯으로 옮긴 저장(r-s{m}-player)까지 찾아 주인공을 유지한다
    const picked =
      findLegacyPlayerResident(data.residents, slotId) ??
      data.residents.find((r) => !r.isGuide) ??
      data.residents[0];
    if (picked) {
      protagonistId = picked.id;
      changed = true;
    }
  }
  // 누적 주문 수 표 — 예전 저장은 남아 있는 완료 주문에서 채운다
  let orderCounts = data.village.orderCounts;
  if (!orderCounts) {
    orderCounts = Object.fromEntries(GROWABLE_JOB_IDS.map((jid) => [jid, data.missions.filter((m) => m.jobId === jid && m.status === 'completed').length])) as Record<JobId, number>;
    changed = true;
  } else {
    const filled: Partial<Record<JobId, number>> = { ...orderCounts };
    let filledAny = false;
    for (const jid of GROWABLE_JOB_IDS) {
      if (typeof filled[jid] !== 'number') {
        filled[jid] = data.missions.filter((m) => m.jobId === jid && m.status === 'completed').length;
        filledAny = true;
      }
    }
    if (filledAny) {
      orderCounts = filled;
      changed = true;
    }
  }
  let itemUnlocks = data.itemUnlocks;
  const missingItems = STARTER_UNLOCK_ITEM_IDS.filter((id) => !itemUnlocks.some((u) => u.itemId === id));
  if (missingItems.length > 0) {
    itemUnlocks = [
      ...itemUnlocks,
      ...missingItems.map((itemId) => ({ id: `u-s${slotId}-${itemId}`, villageId, itemId, unlockedAt: now, source: 'default' as const })),
    ];
    changed = true;
  }
  // 탁자 위 소품 연결 점검 — 받침 가구가 없어진 유령 배치를 정리하고, 옛 저장(상판 배치 없음)은 건드리지 않는다
  const norm = normalizeTabletopPlacements(placements);
  if (norm.changed) {
    placements = norm.placements;
    changed = true;
  }
  if (!changed) return data;
  return compactMissions({
    ...data,
    village: { ...data.village, unlockedJobs, plotAssignments, protagonistId, orderCounts },
    jobProgress,
    buildings,
    placements,
    itemUnlocks,
  });
}

/** 선택한 첫 직업에 맞는 첫 주문(오늘의 대표 주문)을 만든다 — 제빵사는 기존 첫 주문을 그대로 쓴다 */
export function makeFirstMissionForJob(villageId: string, slotId: SlotId, jobId: JobId, now = Date.now()): Mission {
  if (jobId === 'florist') return makeJobMissionFromTemplate(villageId, slotId, 'florist', FIRST_FLORIST_ORDER, 1, now);
  if (jobId === 'vet') return makeJobMissionFromTemplate(villageId, slotId, 'vet', FIRST_VET_ORDER, 1, now);
  if (jobId === 'fashion') return makeJobMissionFromTemplate(villageId, slotId, 'fashion', FIRST_FASHION_ORDER, 1, now);
  if (jobId === 'artist') return makeJobMissionFromTemplate(villageId, slotId, 'artist', FIRST_ARTIST_ORDER, 1, now);
  if (jobId === 'farmer') return makeJobMissionFromTemplate(villageId, slotId, 'farmer', FIRST_FARMER_ORDER, 1, now);
  if (jobId === 'composer') return makeJobMissionFromTemplate(villageId, slotId, 'composer', FIRST_COMPOSER_ORDER, 1, now);
  if (jobId === 'stargazer') return makeJobMissionFromTemplate(villageId, slotId, 'stargazer', FIRST_STARGAZER_ORDER, 1, now);
  if (jobId === 'teacher') return makeJobMissionFromTemplate(villageId, slotId, 'teacher', FIRST_TEACHER_ORDER, 1, now);
  if (jobId === 'hotelier') return makeJobMissionFromTemplate(villageId, slotId, 'hotelier', FIRST_HOTELIER_ORDER, 1, now);
  return makeFirstBakerMission(villageId, slotId);
}

export function makeFirstBakerMission(villageId: string, slotId: SlotId): Mission {
  return {
    id: `m-s${slotId}-first`,
    villageId,
    type: 'normal',
    jobId: 'baker',
    templateId: 'baker-first',
    concreteConditions: [
      { key: 'layers', label: '3층으로 쌓기', icon: 'cake', value: 3, hint: '1단계에서 층 수를 3층으로 고르고 시트·크림을 채워요' },
      { key: 'cream', label: '딸기 크림', icon: '🌸', value: 'strawberry', hint: '층 사이에 딸기 크림을 넣어요' },
      { key: 'filling', label: '딸기 속재료', icon: '🍓', value: 'strawberry', hint: '2단계에서 속재료 딸기 조각을 넣어요' },
    ],
    progress: 0,
    status: 'open',
    reward: { coins: 35, xp: 20 },
    day: 1,
    orderTitle: '분홍 딸기 3층 케이크',
    orderIcon: '🍓',
    fromName: '미나',
  };
}

let missionCounter = 0;
export function makeJobMissionFromTemplate(
  villageId: string,
  slotId: SlotId,
  jobId: JobId,
  template: {
    templateId: string;
    title: string;
    icon: string;
    fromName: string;
    type: Mission['type'];
    conditions: MissionCondition[];
    reward: { coins: number; xp: number };
  },
  day: number,
  now = Date.now(),
): Mission {
  missionCounter += 1;
  return {
    id: `m-s${slotId}-${jobId}-${now.toString(36)}-${missionCounter}`,
    villageId,
    type: template.type,
    jobId,
    templateId: template.templateId,
    concreteConditions: template.conditions.map((c) => ({ ...c })),
    progress: 0,
    status: 'open',
    reward: { ...template.reward },
    day,
    orderTitle: template.title,
    orderIcon: template.icon,
    fromName: template.fromName,
  };
}

export function makeBakerMissionFromTemplate(
  villageId: string,
  slotId: SlotId,
  template: {
    templateId: string;
    title: string;
    icon: string;
    fromName: string;
    type: Mission['type'];
    conditions: MissionCondition[];
    reward: { coins: number; xp: number };
  },
  day: number,
  now = Date.now(),
): Mission {
  const m = makeJobMissionFromTemplate(villageId, slotId, 'baker', template, day, now);
  m.id = `m-s${slotId}-${now.toString(36)}-${missionCounter}`;
  return m;
}

/** 직업별 주문 조건 검증 · 평가 */
export function validateConditionsForJob(jobId: JobId, conditions: MissionCondition[]): boolean {
  switch (jobId) {
    case 'baker':
      return validateMissionConditions(conditions);
    case 'florist':
      return validateFloristConditions(conditions);
    case 'vet':
      return validateVetConditions(conditions);
    case 'fashion':
      return validateFashionConditions(conditions);
    case 'artist':
      return validateArtistConditions(conditions);
    case 'farmer':
      return validateFarmerConditions(conditions);
    case 'composer':
      return validateComposerConditions(conditions);
    case 'stargazer':
      return validateStargazerConditions(conditions);
    case 'teacher':
      return validateTeacherConditions(conditions);
    case 'hotelier':
      return validateHotelierConditions(conditions);
    default:
      return false;
  }
}

export function evaluateConditionsForJob(jobId: JobId, conditions: MissionCondition[], payload: AnyWorkPayload) {
  if (payload.kind !== jobId) {
    return conditions.map((c) => ({ key: c.key, label: c.label, icon: c.icon, hint: c.hint, met: false }));
  }
  switch (jobId) {
    case 'baker':
      return evaluateBakerOrder(conditions, payload as BakerWorkPayload);
    case 'florist':
      return evaluateFloristOrder(conditions, payload as FloristWorkPayload);
    case 'vet':
      return evaluateVetOrder(conditions, payload as VetWorkPayload);
    case 'fashion': {
      const fp = payload as FashionWorkPayload;
      // 브라우저에서는 의상 마스크 안에 실제로 남은 색상 픽셀로 판정한다
      const evidence = canMeasureFashionPixels(fp.base) ? measureFashionEvidence(fp) : undefined;
      return evaluateFashionOrder(conditions, fp, evidence);
    }
    case 'artist': {
      const ap = payload as ArtistWorkPayload;
      // 브라우저에서는 물감 레이어에 실제로 남은 색 픽셀 비율로 판정한다 (지우개로 지운 곳은 0)
      const evidence = canMeasureArtistPixels() ? measureArtistEvidence(ap) : undefined;
      return evaluateArtistOrder(conditions, ap, evidence);
    }
    case 'farmer':
      return evaluateFarmerOrder(conditions, payload as FarmerWorkPayload);
    case 'composer':
      return evaluateComposerOrder(conditions, payload as ComposerWorkPayload);
    case 'stargazer':
      return evaluateStargazerOrder(conditions, payload as StargazerWorkPayload);
    case 'teacher':
      return evaluateTeacherOrder(conditions, payload as TeacherWorkPayload);
    case 'hotelier':
      return evaluateHotelierOrder(conditions, payload as HotelierWorkPayload);
    default:
      return conditions.map((c) => ({ key: c.key, label: c.label, icon: c.icon, hint: c.hint, met: false }));
  }
}

export function sanitizeWorkPayload(p: AnyWorkPayload): AnyWorkPayload {
  if (p.kind === 'baker') return sanitizeBakerPayload(p);
  if (p.kind === 'florist') return sanitizeFloristPayload(p);
  if (p.kind === 'vet') return sanitizeVetPayload(p);
  if (p.kind === 'artist') return sanitizeArtistPayload(p);
  if (p.kind === 'farmer') return sanitizeFarmerPayload(p);
  if (p.kind === 'composer') return sanitizeComposerPayload(p);
  if (p.kind === 'stargazer') return sanitizeStargazerPayload(p);
  if (p.kind === 'teacher') return sanitizeTeacherPayload(p);
  if (p.kind === 'hotelier') return sanitizeHotelierPayload(p);
  return sanitizeFashionPayload(p);
}

function touch(data: GameData, now: number): GameData {
  return {
    ...data,
    village: { ...data.village, updatedAt: now },
    slot: { ...data.slot, updatedAt: now, lastCheckpoint: { screen: data.slot.lastCheckpoint.screen, savedAt: now } },
  };
}

export function setCheckpoint(data: GameData, screen: string, now = Date.now()): GameData {
  return {
    ...data,
    slot: { ...data.slot, updatedAt: now, lastCheckpoint: { screen, savedAt: now } },
  };
}

// ── 보상 무결성 ─────────────────────────────────────────────

export interface CompleteMissionOptions {
  missionId: string;
  work: {
    title: string;
    payload: AnyWorkPayload;
    createdAt?: number;
  };
  /** 같은 저장 시도(충돌 후 재시도 포함)가 쓰는 고정 작품 ID — 실제로 커밋됐는지 대조할 수 있게 한다 */
  workId?: string;
  now?: number;
}

export function applyMissionCompletion(
  data: GameData,
  opts: CompleteMissionOptions,
): { data: GameData; result: RewardResult } {
  const now = opts.now ?? Date.now();
  const mission = data.missions.find((m) => m.id === opts.missionId);
  if (!mission) {
    return {
      data,
      result: { ok: false, reason: 'mission_not_found', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: levelFromXp(getJobXp(data, 'baker')), workId: undefined },
    };
  }
  const jobId = mission.jobId;
  const progress = data.jobProgress.find((p) => p.jobId === jobId);
  const currentXp = progress?.xp ?? 0;
  const currentLevel = levelFromXp(currentXp);

  if (mission.status !== 'open') {
    return {
      data,
      result: {
        ok: false,
        reason: mission.status === 'completed' ? 'already_completed' : 'not_open',
        checks: evaluateConditionsForJob(jobId, mission.concreteConditions, opts.work.payload),
        coinsGained: 0,
        xpGained: 0,
        leveledUp: false,
        newLevel: currentLevel,
      },
    };
  }

  if (!validateConditionsForJob(jobId, mission.concreteConditions)) {
    return {
      data,
      result: { ok: false, reason: 'conditions_not_met', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: currentLevel },
    };
  }

  const checks = evaluateConditionsForJob(jobId, mission.concreteConditions, opts.work.payload);
  if (!allConditionsMet(checks)) {
    return {
      data,
      result: { ok: false, reason: 'conditions_not_met', checks, coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: currentLevel },
    };
  }

  if (data.works.length >= MAX_WORKS_PER_VILLAGE) {
    return {
      data,
      result: { ok: false, reason: 'works_limit', checks, coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: currentLevel },
    };
  }

  const workId = opts.workId ?? makeWorkId(data.village.slotId, now);
  const title = cleanName(opts.work.title, '이름 없는 작품', 24);
  const work: Work = {
    id: workId,
    villageId: data.village.id,
    jobId,
    type: opts.work.payload.kind,
    title,
    payload: sanitizeWorkPayload(opts.work.payload) as unknown as Record<string, unknown>,
    createdAt: opts.work.createdAt ?? now,
    updatedAt: now,
    version: 1,
  };

  const newXp = Math.max(0, progress?.xp ?? 0) + mission.reward.xp;
  const newLevel = levelFromXp(newXp);
  // 빈 마을 성장 해금: 아직 지을 가게가 남아 있으면 주문마다 ‘성장 응원 보너스’ 코인을 함께 준다
  const growthBonus = growthBonusFor(data);
  const newCoins = Math.max(0, data.village.coins) + mission.reward.coins + growthBonus;

  const nextOrderCounts = normalizedOrderCounts(data);
  nextOrderCounts[jobId] = completedOrderCount(data, jobId) + 1;
  const next: GameData = compactMissions({
    ...data,
    village: { ...data.village, coins: newCoins, orderCounts: nextOrderCounts },
    jobProgress: data.jobProgress.map((p) =>
      p.jobId === jobId
        ? {
            ...p,
            xp: newXp,
            level: newLevel,
            promotionStatus: newLevel > currentLevel ? 'available' : p.promotionStatus,
          }
        : p,
    ),
    missions: data.missions.map((m) =>
      m.id === mission.id ? { ...m, status: 'completed', progress: 1, completedAt: now } : m,
    ),
    works: [...data.works, work],
  });
  // v3 5단계: 그 가게 직업의 첫 작품이면 추억첩에 남긴다
  const withMemory = data.works.some((w) => w.jobId === jobId) ? next : recordFirstWorkMemory(next, work, now);
  // 2차 개편: 동물병원 영양제는 도감에 기록하고, 완치되면 동물 친구가 마을에 놀러 온다
  const withVet = jobId === 'vet' && opts.work.payload.kind === 'vet'
    ? applyVetOutcome(withMemory, opts.work.payload as VetWorkPayload, title, now)
    : withMemory;
  // 4차 개편(농부): 교배로 태어난 새 품종을 농장 도감에 기록한다
  const withVetFarmer = jobId === 'farmer' && opts.work.payload.kind === 'farmer' && isFarmerV2(opts.work.payload as FarmerWorkPayload)
    ? applyFarmerOutcome(withVet, opts.work.payload as FarmerWorkPayload, now)
    : withVet;
  // 3차 개편(부티크): 새로 만든 옷(v2)은 주인공이 바로 입고 마을을 걸어 다닌다
  const withWardrobe = jobId === 'fashion' && isNewFashionPayload(opts.work.payload) ? applyFashionWear(withVetFarmer, workId) : withVetFarmer;

  return {
    data: touch(withWardrobe, now),
    result: {
      ok: true,
      checks,
      coinsGained: mission.reward.coins + growthBonus,
      baseCoins: mission.reward.coins,
      bonusCoins: growthBonus,
      xpGained: mission.reward.xp,
      leveledUp: newLevel > currentLevel,
      newLevel,
      workId,
    },
  };
}

/** 자유 창작 저장 — 처음 한 번만 소량 XP (반복 저장 악용 방지). kind 로 직업을 판별한다. */
export function applyFreeWork(
  data: GameData,
  payload: AnyWorkPayload,
  titleRaw: string,
  now = Date.now(),
): { data: GameData; result: RewardResult; workId?: string } {
  const jobId: JobId = payload.kind;
  const progress = data.jobProgress.find((p) => p.jobId === jobId);
  const currentXp = progress?.xp ?? 0;
  const currentLevel = levelFromXp(currentXp);
  if (data.works.length >= MAX_WORKS_PER_VILLAGE) {
    return {
      data,
      result: { ok: false, reason: 'works_limit', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: currentLevel },
    };
  }
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const xpGain = firstFree ? 5 : 0;
  const newXp = currentXp + xpGain;
  const newLevel = levelFromXp(newXp);
  const workId = makeWorkId(data.village.slotId, now + 1);
  const work: Work = {
    id: workId,
    villageId: data.village.id,
    jobId,
    type: payload.kind,
    title: cleanName(titleRaw, '자유 작품', 24),
    payload: sanitizeWorkPayload(payload) as unknown as Record<string, unknown>,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
  const next: GameData = {
    ...data,
    jobProgress: data.jobProgress.map((p) =>
      p.jobId === jobId ? { ...p, xp: newXp, level: newLevel, promotionStatus: newLevel > currentLevel ? 'available' : p.promotionStatus } : p,
    ),
    works: [...data.works, work],
    settings: firstFree ? { ...data.settings, tutorialState: [...data.settings.tutorialState, 'free-created'] } : data.settings,
  };
  // v3 5단계: 그 가게 직업의 첫 작품이면 추억첩에 남긴다
  const withMemory = data.works.some((w) => w.jobId === jobId) ? next : recordFirstWorkMemory(next, work, now);
  // 2차 개편: 자유 창작으로 만든 영양제도 도감에 기록하고, 모든 단서에 맞으면 완치 동물이 놀러 온다
  const withVet = jobId === 'vet' && payload.kind === 'vet' ? applyVetOutcome(withMemory, payload as VetWorkPayload, work.title, now) : withMemory;
  // 4차 개편(농부): 자유 창작으로 만든 교배 품종도 농장 도감에 기록한다
  const withVetFarmer = jobId === 'farmer' && payload.kind === 'farmer' && isFarmerV2(payload as FarmerWorkPayload)
    ? applyFarmerOutcome(withVet, payload as FarmerWorkPayload, now)
    : withVet;
  // 3차 개편(부티크): 자유 창작으로 만든 옷(v2)도 주인공이 바로 입는다
  const withWardrobe = jobId === 'fashion' && isNewFashionPayload(payload) ? applyFashionWear(withVetFarmer, workId) : withVetFarmer;
  return {
    data: touch(withWardrobe, now),
    result: {
      ok: true,
      checks: [],
      coinsGained: 0,
      baseCoins: 0,
      bonusCoins: 0,
      xpGained: xpGain,
      leveledUp: newLevel > currentLevel,
      newLevel,
      workId,
    },
    workId,
  };
}

function makeWorkId(slotId: SlotId, now: number): string {
  const rnd = Math.floor(Math.random() * 0xfffff).toString(36);
  return `w-s${slotId}-${now.toString(36)}-${rnd}`;
}

/** 같은 주문 저장 시도(충돌 뒤 재시도 포함)에 고정으로 쓸 작품 ID를 새로 만든다 */
export function newAttemptWorkId(slotId: SlotId, now = Date.now()): string {
  return makeWorkId(slotId, now);
}

export function sanitizeBakerPayload(p: BakerWorkPayload): BakerWorkPayload {
  const layers = normalizeLayers(p.layers);
  const bake = String(p.bake) in BAKE_LEVELS ? p.bake : 'perfect';
  const out: BakerWorkPayload = {
    kind: 'baker',
    layers,
    fillings: normalizeFillings(p.fillings),
    bake,
    bakeMeter: Math.max(0, Math.min(1.2, Number(p.bakeMeter) || 0)),
    outerMeter: Math.max(0, Math.min(1.2, Number(p.outerMeter ?? p.bakeMeter) || 0)),
    heat: p.heat && p.heat in { low: 1, mid: 1, high: 1 } ? p.heat : 'mid',
    steamed: Boolean(p.steamed),
    icing: normalizeIcing(p.icing),
    icingStyle: normalizeIcingStyle(p.icingStyle),
    toppings: sanitizePayloadToppings(p.toppings ?? []),
  };
  out.dish = normalizeDish(p.dish);
  if (typeof p.surpriseId === 'string' && p.surpriseId) out.surpriseId = p.surpriseId.slice(0, 32);
  return out;
}

export function sanitizeVetPayload(p: VetWorkPayload): VetWorkPayload {
  const animal: VetAnimalId = ['dog', 'cat', 'rabbit'].includes(p.animal) ? p.animal : 'dog';
  const clues = (Array.isArray(p.clues) ? p.clues : []).filter((c) => String(c) in SYMPTOM_BY_ID).slice(0, 5) as VetSymptomId[];
  const rawF = (p.formula ?? {}) as Partial<VetFormula>;
  const ing = (Array.isArray(rawF.ingredients) ? rawF.ingredients : []).filter((id) => String(id) in INGREDIENT_BY_ID).slice(0, 3) as VetIngredientId[];
  const main = rawF.main && String(rawF.main) in INGREDIENT_BY_ID ? rawF.main : ing[0] ?? 'ginseng';
  const formula: VetFormula = {
    ingredients: ing.length > 0 ? ing : [main],
    main,
    grind: Math.max(0, Math.min(VET_GRIND_MAX, Math.floor(Number(rawF.grind) || 0))),
    heat: rawF.heat && String(rawF.heat) in VET_HEAT_BY_ID ? rawF.heat : 'none',
  };
  const summary = summarizeFormula(formula, clues);
  const reaction = reactionFor(animalDisplayName(animal), clues, formula, summary);
  const card = ['heart', 'star', 'paw', 'rainbow'].includes(p.card) ? p.card : 'heart';
  // 형태·색·이름·리액션은 처방(재료·빻기·가열)과 단서에서 항상 다시 계산해 저장본과 일치시킨다
  return {
    kind: 'vet',
    animal,
    clues,
    formula,
    remedyName: summary.name.slice(0, 24),
    form: summary.form,
    formColor: summary.color,
    matched: summary.matched,
    reactionId: reaction.id,
    reactionTitle: reaction.title,
    reactionLine: reaction.line,
    card,
  };
}

/**
 * 2차 개편(동물병원): 영양제 결과를 마을에 반영한다.
 *  - 약국 도감(village.vetCodex): 레시피 서명이 같은 항목은 횟수만 늘고, 새 조합은 새 항목으로 기록
 *  - 완치 동물(village.curedVisitors): 모든 단서에 맞는 영양제(matched)면 그 동물이 마을에 놀러 온다 (동물별 최신 1건 · 최대 4마리)
 */
/**
 * 4차 개편(농부): 씨앗 교배로 태어난 새 품종을 마을 농장 도감(village.farmerCodex)에 기록한다.
 *  - 같은 품종은 횟수만 늘고, 처음 발견한 품종은 새 칸으로 쌓인다 (최대 12칸)
 */
export function applyFarmerOutcome(data: GameData, payload: FarmerWorkPayload, now = Date.now()): GameData {
  if (!isFarmerV2(payload) || !payload.cross || !payload.cross.hybrid) return data;
  const crop = payload.cross.result as FarmerHybridCropId;
  if (!HYBRID_BY_ID[crop]) return data;
  const codex: FarmerCodexEntry[] = [...(data.village.farmerCodex ?? [])];
  const idx = codex.findIndex((e) => e.crop === crop);
  if (idx >= 0) {
    codex[idx] = { ...codex[idx], count: codex[idx].count + 1 };
  } else {
    codex.unshift({
      crop,
      a: payload.cross.a,
      b: payload.cross.b,
      rare: !!HYBRID_BY_ID[crop].rare,
      firstDay: data.village.day,
      count: 1,
    });
  }
  void now;
  return { ...data, village: { ...data.village, farmerCodex: codex.slice(0, 12) } };
}

export function applyVetOutcome(data: GameData, payload: VetWorkPayload, workTitle: string, now = Date.now()): GameData {
  const safe = sanitizeVetPayload(payload);
  const key = recipeKeyOf(safe.formula);
  const codex: VetCodexEntry[] = [...(data.village.vetCodex ?? [])];
  const idx = codex.findIndex((e) => e.key === key);
  if (idx >= 0) {
    codex[idx] = {
      ...codex[idx],
      count: codex[idx].count + 1,
      matched: codex[idx].matched || safe.matched,
      name: safe.remedyName,
      form: safe.form,
      color: safe.formColor,
      reactionTitle: safe.reactionTitle,
    };
  } else {
    const entry: VetCodexEntry = {
      key,
      name: safe.remedyName,
      form: safe.form,
      color: safe.formColor,
      main: safe.formula.main,
      ingredients: [...safe.formula.ingredients],
      grind: safe.formula.grind,
      heat: safe.formula.heat,
      matched: safe.matched,
      reactionTitle: safe.reactionTitle,
      firstDay: data.village.day,
      count: 1,
    };
    codex.unshift(entry);
  }
  const trimmedCodex = codex.slice(0, MAX_VET_CODEX);
  let curedVisitors: CuredVisitor[] = [...(data.village.curedVisitors ?? [])];
  if (safe.matched) {
    const visitor: CuredVisitor = {
      id: `cured-${safe.animal}`,
      animal: safe.animal,
      animalName: animalDisplayName(safe.animal),
      remedyName: safe.remedyName,
      workTitle: cleanName(workTitle, safe.remedyName, 24),
      form: safe.form,
      color: safe.formColor,
      curedAt: now,
      day: data.village.day,
    };
    curedVisitors = [visitor, ...curedVisitors.filter((v) => v.animal !== safe.animal)].slice(0, 4);
  }
  return {
    ...data,
    village: { ...data.village, vetCodex: trimmedCodex, curedVisitors },
  };
}

/** 3차 개편(부티크) 새 페이로드인지 — 개편 전 자유 드로잉 옷은 자동 착용하지 않는다 */export function isNewFashionPayload(payload: AnyWorkPayload | null | undefined): boolean {
  return !!payload && payload.kind === 'fashion' && (payload as FashionWorkPayload).rev === 2 && !!(payload as FashionWorkPayload).fabric;
}

/** 새로 만든 옷을 주인공에게 입힌다 (마을에서 걸어 다니는 모습으로 바로 보인다) */
export function applyFashionWear(data: GameData, workId: string): GameData {
  const protagonist = protagonistOf(data);
  if (!protagonist) return data;
  return {
    ...data,
    residents: data.residents.map((r) => (r.id === protagonist.id ? { ...r, wornWorkId: workId } : r)),
  };
}

export function getJobXp(data: GameData, jobId: JobId): number {
  return data.jobProgress.find((p) => p.jobId === jobId)?.xp ?? 0;
}

// ── 가게 이름 · 진열장 · 선물 (v0.3) ─────────────────────────

export const DEFAULT_SHOP_NAME = '달콤 베이커리';
export const MAX_DISPLAYED_WORKS = 6;

/**
 * 가게 이름 — 사용자가 지은 이름(customName·간판 문구)을 쓰고, 빈 값일 때만 그 직업의 기본 이름을 쓴다.
 * v1.3: 예전에는 빈 이름이면 직업과 상관없이 '달콤 베이커리'로 떨어져 꽃집이 '꽃송이 꽃집' 대신
 * 다른 이름으로 보이는 불일치가 있었다 — 직업별 기본 이름(jobs.ts buildingName)으로 맞춘다.
 */
export function getShopName(building: Building | undefined | null): string {
  if (!building) return DEFAULT_SHOP_NAME;
  const fallback = JOB_BY_ID[building.jobId]?.buildingName ?? DEFAULT_SHOP_NAME;
  return cleanName(building.customName || building.facade.signText || '', fallback, 16);
}

export function renameShop(
  data: GameData,
  buildingId: string,
  nameRaw: string,
  now = Date.now(),
): { data: GameData; ok: boolean; name: string } {
  const building = data.buildings.find((b) => b.id === buildingId);
  if (!building) return { data, ok: false, name: DEFAULT_SHOP_NAME };
  const name = cleanName(nameRaw, getShopName(building), 16);
  const next: GameData = {
    ...data,
    buildings: data.buildings.map((b) =>
      b.id === buildingId ? { ...b, customName: name, facade: { ...b.facade, signText: name } } : b,
    ),
  };
  return { data: touch(next, now), ok: true, name };
}

/**
 * 주인공 상시 꾸미기(v3 2단계) — 주인공의 이름과 외형만 바꾼다.
 * 직업(jobId)·다른 주민·진행도·건물은 그대로 두어 기존 4종 세이브와 첫 가게 정체성이 깨지지 않게 한다.
 * protagonistId 가 없는 예전 저장이면 이번에 주인공 ID를 명시해 둔다(이후 주민 순서가 바뀌어도 주인공이 유지된다).
 */
export function updateProtagonistProfile(
  data: GameData,
  patch: { name?: string; appearance?: ResidentAppearance },
  now = Date.now(),
): { data: GameData; ok: boolean; residentId?: string; name: string } {
  const protagonist = protagonistOf(data);
  if (!protagonist) return { data, ok: false, name: '' };
  const name = cleanName(patch.name ?? protagonist.name, protagonist.name || DEFAULT_RESIDENT_NAME, 10);
  const appearance = patch.appearance ? { ...patch.appearance } : protagonist.appearance;
  const updated = { ...protagonist, name, appearance };
  const next: GameData = {
    ...data,
    village: { ...data.village, protagonistId: protagonist.id },
    residents: data.residents.map((r) => (r.id === protagonist.id ? updated : r)),
  };
  return { data: touch(next, now), ok: true, residentId: protagonist.id, name };
}

export function displayedWorkIdsOf(building: Building | undefined | null): string[] {
  return (building?.displayedWorkIds ?? []).filter((id) => typeof id === 'string');
}

export function displayWorkInCase(
  data: GameData,
  buildingId: string,
  workId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: 'no_building' | 'no_work' | 'full' | 'already_displayed'; count: number } {
  const building = data.buildings.find((b) => b.id === buildingId);
  if (!building) return { data, ok: false, reason: 'no_building', count: 0 };
  if (!data.works.some((w) => w.id === workId)) return { data, ok: false, reason: 'no_work', count: 0 };
  const list = displayedWorkIdsOf(building);
  if (list.includes(workId)) return { data, ok: false, reason: 'already_displayed', count: list.length };
  if (list.length >= MAX_DISPLAYED_WORKS) return { data, ok: false, reason: 'full', count: list.length };
  const nextList = [...list, workId];
  const next: GameData = {
    ...data,
    buildings: data.buildings.map((b) => (b.id === buildingId ? { ...b, displayedWorkIds: nextList } : b)),
  };
  return { data: touch(next, now), ok: true, count: nextList.length };
}

export function removeDisplayedWork(
  data: GameData,
  buildingId: string,
  workId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; count: number } {
  const building = data.buildings.find((b) => b.id === buildingId);
  if (!building) return { data, ok: false, count: 0 };
  const list = displayedWorkIdsOf(building);
  if (!list.includes(workId)) return { data, ok: false, count: list.length };
  const nextList = list.filter((id) => id !== workId);
  const next: GameData = {
    ...data,
    buildings: data.buildings.map((b) => (b.id === buildingId ? { ...b, displayedWorkIds: nextList } : b)),
  };
  return { data: touch(next, now), ok: true, count: nextList.length };
}

export const GIFT_BONUS_XP = 3;

export interface GiftResult {
  ok: boolean;
  reason?: 'no_work' | 'no_resident' | 'already_gifted';
  xpGained: number;
  affinity: number;
  residentName: string;
  line: string;
}

const GIFT_LINES: Record<string, string[]> = {
  mina: ['우와, 정말 맛있겠다! 고마워 ♥', '냠냠! 마음까지 달콤해져~'],
  toto: ['최고야! 이 쿠키 내가 다 먹을래!', '와아, 냄새부터 좋아! 고마워!'],
  player: ['내가 만든 걸 선물이라니, 뿌듯해!', '스스로에게 주는 상! 맛있겠다!'],
};

const GIFT_LINES_BY_KIND: Record<string, Record<string, string[]>> = {
  baker: GIFT_LINES,
  florist: {
    mina: ['우와, 꽃 냄새가 솔솔~ 정말 예쁘다! 고마워 ♥', '꽃다발을 받다니 마음까지 환해졌어!'],
    toto: ['최고야! 내 방에 꽂아 둘래!', '와아, 해님처럼 환하게 피었어! 고마워!'],
    player: ['내가 만든 꽃으로 마음을 채웠어!', '뿌듯해서 기분이 좋아!'],
  },
  vet: {
    mina: ['아픈 친구를 잘 돌봐 줘서 고마워 ♥', '동물 친구들이 건강해졌어!'],
    toto: ['최고야! 나도 아프면 진료받을래!', '따뜻한 마음이 느껴져! 고마워!'],
    player: ['동물 친구를 지켜 줬어! 뿌듯해!', '오늘의 힐링 카드!'],
  },
  fashion: {
    mina: ['우와, 직접 디자인한 옷이야? 멋지다!', '나도 입어 보고 싶어! 고마워 ♥'],
    toto: ['최고야! 어디서 샀어? 나도 입을래!', '와아, 반짝반짝 멋진 옷! 고마워!'],
    player: ['내가 디자인한 옷! 자랑스러워!', '다음엔 어떤 옷을 만들까?'],
  },
  artist: {
    mina: ['우와, 직접 그린 그림이야? 정말 멋지다!', '우리 집 벽에 걸고 싶어! 고마워 ♥'],
    toto: ['최고야! 물감 색깔이 알록달록해!', '와아, 액자에 담으니 전시회 같아! 고마워!'],
    player: ['내가 그린 그림! 뿌듯해!', '다음엔 어떤 그림을 그릴까?'],
  },
  farmer: {
    mina: ['우와, 방금 수확한 채소 바구니야? 정말 싱싱하다!', '우리 집 식탁에 올리고 싶어! 고마워 ♥'],
    toto: ['최고야! 알록달록 채소가 가득해!', '와아, 냄새부터 싱그러워! 고마워!'],
    player: ['내가 키운 작물 바구니! 뿌듯해!', '다음엔 어떤 씨앗을 심을까?'],
  },
  composer: {
    mina: ['우와, 직접 만든 멜로디야? 정말 신나!', '머릿속에 계속 맴돌아! 고마워 ♥'],
    toto: ['최고야! 리듬이 통통 튀어!', '와아, 이 노래 들으니 기분이 좋아져! 고마워!'],
    player: ['내가 만든 멜로디! 뿌듯해!', '다음엔 어떤 노래를 만들까?'],
  },
  stargazer: {
    mina: ['우와, 별자리 별빛 그릇이야? 정말 신비로워!', '밤하늘을 선물 받은 기분이야! 고마워 ♥'],
    toto: ['최고야! 별이 반짝반짝해!', '와아, 이 그릇 꼭 간직할래! 고마워!'],
    player: ['내가 찾은 별자리 작품! 뿌듯해!', '다음엔 어떤 별자리를 찾을까?'],
  },
  teacher: {
    mina: ['우와, 3컷 동화책이야? 정말 재미있어!', '주인공이 우리 반 친구 같아! 고마워 ♥'],
    toto: ['최고야! 다음 컷이 궁금해!', '와아, 이 그림책 꼭 간직할래! 고마워!'],
    player: ['내가 만든 3컷 동화책! 뿌듯해!', '다음엔 어떤 이야기를 만들까?'],
  },
  hotelier: {
    mina: ['우와, 구름 호텔 객실이야? 정말 포근해 보여!', '나도 이 객실에서 자고 싶어! 고마워 ♥'],
    toto: ['최고야! 웰컴 카드도 반짝반짝해!', '와아, 이 객실과 열쇠 꼭 간직할래! 고마워!'],
    player: ['내가 꾸민 구름 호텔 객실! 뿌듯해!', '다음엔 어떤 손님을 모셔 볼까?'],
  },
};

export function giftWorkToResident(
  data: GameData,
  workId: string,
  residentId: string,
  now = Date.now(),
): { data: GameData; result: GiftResult } {
  const work = data.works.find((w) => w.id === workId);
  if (!work) return { data, result: { ok: false, reason: 'no_work', xpGained: 0, affinity: 0, residentName: '', line: '' } };
  const resident = data.residents.find((r) => r.id === residentId);
  if (!resident) return { data, result: { ok: false, reason: 'no_resident', xpGained: 0, affinity: 0, residentName: '', line: '' } };
  if (work.giftedTo) {
    return { data, result: { ok: false, reason: 'already_gifted', xpGained: 0, affinity: resident.affinity ?? 0, residentName: resident.name, line: '' } };
  }
  const key = resident.isGuide ? (resident.name === '미나' ? 'mina' : 'toto') : 'player';
  const kindLines = GIFT_LINES_BY_KIND[work.jobId] ?? GIFT_LINES;
  const pool = kindLines[key] ?? kindLines.player;
  const line = pool[Math.floor(Math.random() * pool.length)];
  const jobId = work.jobId;
  const progress = data.jobProgress.find((p) => p.jobId === jobId);
  const currentXp = progress?.xp ?? 0;
  const currentLevel = levelFromXp(currentXp);
  const newXp = currentXp + GIFT_BONUS_XP;
  const newLevel = levelFromXp(newXp);
  const next: GameData = {
    ...data,
    jobProgress: data.jobProgress.map((p) =>
      p.jobId === jobId ? { ...p, xp: newXp, level: newLevel, promotionStatus: newLevel > currentLevel ? 'available' : p.promotionStatus } : p,
    ),
    residents: data.residents.map((r) => (r.id === residentId ? { ...r, affinity: (r.affinity ?? 0) + 1 } : r)),
    works: data.works.map((w) => (w.id === workId ? { ...w, giftedTo: residentId, updatedAt: now, version: w.version + 1 } : w)),
  };
  return {
    data: touch(next, now),
    result: { ok: true, xpGained: GIFT_BONUS_XP, affinity: (resident.affinity ?? 0) + 1, residentName: resident.name, line },
  };
}

// ── 상점 · 해금 ─────────────────────────────────────────────

export type UnlockFail = 'item_not_found' | 'already_unlocked' | 'insufficient_coins' | 'not_for_sale';

export function unlockItem(
  data: GameData,
  itemId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: UnlockFail } {
  const def = ITEM_BY_ID[itemId];
  if (!def) return { data, ok: false, reason: 'item_not_found' };
  if (def.unlockRule !== 'shop') return { data, ok: false, reason: 'not_for_sale' };
  if (data.itemUnlocks.some((u) => u.itemId === itemId)) return { data, ok: false, reason: 'already_unlocked' };
  const cost = Math.max(0, def.cost);
  if (data.village.coins < cost) return { data, ok: false, reason: 'insufficient_coins' };
  const nextCoins = data.village.coins - cost;
  if (nextCoins < 0) return { data, ok: false, reason: 'insufficient_coins' };
  const unlock: ItemUnlock = {
    id: `u-s${data.village.slotId}-${itemId}`,
    villageId: data.village.id,
    itemId,
    unlockedAt: now,
    source: 'purchase',
  };
  const next: GameData = {
    ...data,
    village: { ...data.village, coins: nextCoins },
    itemUnlocks: [...data.itemUnlocks, unlock],
  };
  return { data: touch(next, now), ok: true };
}

// ── 배치(꾸미기) ─────────────────────────────────────────────

export interface Footprint {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function footprintOf(item: ItemDefinition, x: number, y: number, rotation: Rotation): Footprint {
  const swap = rotation === 90 || rotation === 270;
  const w = swap ? item.size.h : item.size.w;
  const h = swap ? item.size.w : item.size.h;
  // 회전 시 기준 칸(x,y)을 왼쪽 위 모서리로 유지
  return { x, y, w, h };
}

export function surfaceForItem(item: ItemDefinition, requested: SurfaceId): SurfaceId | null {
  if (item.allowedSurfaces.includes(requested)) return requested;
  return item.allowedSurfaces[0] ?? null;
}

export function isWithinRoom(item: ItemDefinition, x: number, y: number, rotation: Rotation, surface: SurfaceId): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  const fp = footprintOf(item, x, y, rotation);
  if (surface === 'wall') {
    return x >= 0 && y === 0 && fp.x + fp.w <= ROOM_COLS;
  }
  return fp.x >= 0 && fp.y >= 0 && fp.x + fp.w <= ROOM_COLS && fp.y + fp.h <= ROOM_ROWS;
}

export function rectsOverlap(a: Footprint, b: Footprint): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function placementCollides(
  placements: Placement[],
  buildingId: string,
  item: ItemDefinition,
  x: number,
  y: number,
  rotation: Rotation,
  surface: SurfaceId,
  ignorePlacementId?: string,
): boolean {
  if (!item.blocks) return false;
  const fp = footprintOf(item, x, y, rotation);
  for (const pl of placements) {
    if (pl.buildingId !== buildingId || pl.placementId === ignorePlacementId) continue;
    if (!pl.itemId) continue;
    const other = ITEM_BY_ID[pl.itemId];
    if (!other || !other.blocks) continue;
    // 같은 면끼리만 부딪힌다: 벽은 벽끼리, 바닥은 바닥끼리 (상판 위 소품 surfaceId='table' 은 바닥을 막지 않는다)
    if (surface === 'wall' ? pl.surfaceId !== 'wall' : pl.surfaceId !== 'floor') continue;
    const ofp = footprintOf(other, pl.x, pl.y, pl.rotation);
    if (rectsOverlap(fp, ofp)) return true;
  }
  return false;
}

export function canPlace(
  data: GameData,
  buildingId: string,
  itemId: string,
  x: number,
  y: number,
  rotation: Rotation,
  requestedSurface: SurfaceId,
  ignorePlacementId?: string,
): { ok: boolean; surface: SurfaceId | null; reason?: 'no_item' | 'no_surface' | 'out_of_bounds' | 'occupied' | 'limit' | 'not_unlocked' | 'wrong_surface' } {
  const item = ITEM_BY_ID[itemId];
  if (!item) return { ok: false, surface: null, reason: 'no_item' };
  if (!data.itemUnlocks.some((u) => u.itemId === itemId)) return { ok: false, surface: null, reason: 'not_unlocked' };
  if (!item.allowedSurfaces.includes(requestedSurface)) return { ok: false, surface: null, reason: 'wrong_surface' };
  const surface = requestedSurface;
  if (!isWithinRoom(item, x, y, rotation, surface)) return { ok: false, surface, reason: 'out_of_bounds' };
  const effective = visiblePlacements(data);
  const count = effective.filter((p) => p.buildingId === buildingId).length;
  if (!ignorePlacementId && count >= MAX_PLACEMENTS_PER_BUILDING) return { ok: false, surface, reason: 'limit' };
  if (placementCollides(effective, buildingId, item, x, y, rotation, surface, ignorePlacementId)) {
    return { ok: false, surface, reason: 'occupied' };
  }
  return { ok: true, surface };
}

export type MoveBuildingReason = 'no_building' | 'bad_plot' | 'same_plot';

/**
 * 열린 가게를 빈 부지로 옮기거나, 다른 가게가 있는 부지를 고르면 두 가게가 자리를 서로 바꾼다.
 * buildings[].plotId 와 village.plotAssignments 를 함께 갱신해 저장소에 그대로 영속된다.
 */
export function moveBuildingToPlot(
  data: GameData,
  jobId: JobId,
  targetPlotId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: MoveBuildingReason; swappedWith?: JobId } {
  const moving = data.buildings.find((b) => b.jobId === jobId);
  if (!moving) return { data, ok: false, reason: 'no_building' };
  if (!VILLAGE_PLOT_IDS.includes(targetPlotId as never)) return { data, ok: false, reason: 'bad_plot' };
  if (moving.plotId === targetPlotId) return { data, ok: false, reason: 'same_plot' };
  const other = data.buildings.find((b) => b.plotId === targetPlotId) ?? null;
  const buildings = data.buildings.map((b) => {
    if (b.jobId === moving.jobId) return { ...b, plotId: targetPlotId };
    if (other && b.jobId === other.jobId) return { ...b, plotId: moving.plotId };
    return b;
  });
  const plotAssignments = syncPlotAssignments(buildings);
  const next = touch({ ...data, buildings, village: { ...data.village, plotAssignments } }, now);
  return { data: next, ok: true, swappedWith: other?.jobId };
}

/** 플레이어 캐릭터가 가게 안 바닥 (col,row) 칸에 설 수 있는지 — 방 안이고 가구가 막고 있지 않은 칸 */
export function canPlayerStandAt(data: GameData, buildingId: string, col: number, row: number): boolean {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= ROOM_COLS || row >= ROOM_ROWS) return false;
  for (const p of visiblePlacements(data)) {
    if (p.buildingId !== buildingId || p.surfaceId !== 'floor' || !p.itemId) continue;
    const item = ITEM_BY_ID[p.itemId];
    if (!item || !item.blocks) continue;
    const fp = footprintOf(item, p.x, p.y, p.rotation);
    if (col >= fp.x && col < fp.x + fp.w && row >= fp.y && row < fp.y + fp.h) return false;
  }
  return true;
}

export function addPlacement(
  data: GameData,
  buildingId: string,
  itemId: string,
  x: number,
  y: number,
  rotation: Rotation,
  requestedSurface: SurfaceId,
  now = Date.now(),
): { data: GameData; ok: boolean; placement?: Placement; reason?: string } {
  const check = canPlace(data, buildingId, itemId, x, y, rotation, requestedSurface);
  if (!check.ok || !check.surface) return { data, ok: false, reason: check.reason };
  const placement: Placement = {
    placementId: `pl-${data.village.slotId}-${now.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    villageId: data.village.id,
    buildingId,
    itemId,
    workId: null,
    x,
    y,
    rotation,
    variant: 'default',
    surfaceId: check.surface,
  };
  return { data: touch({ ...data, placements: [...data.placements, placement] }, now), ok: true, placement };
}

export function movePlacement(
  data: GameData,
  placementId: string,
  x: number,
  y: number,
  rotation: Rotation | undefined,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: string } {
  const pl = data.placements.find((p) => p.placementId === placementId);
  if (!pl || !pl.itemId) return { data, ok: false, reason: 'no_placement' };
  const item = ITEM_BY_ID[pl.itemId];
  if (!item) return { data, ok: false, reason: 'no_item' };
  const rot = rotation ?? pl.rotation;
  // 상판으로 올리는 이동은 moveTabletopPlacement 가 처리한다. 여기서는 탁자 위 소품을 바닥으로 내려놓는다.
  const surface: SurfaceId = pl.surfaceId === 'table' ? 'floor' : pl.surfaceId;
  const check = canPlace(data, pl.buildingId, pl.itemId, x, y, rot, surface, placementId);
  if (!check.ok) return { data, ok: false, reason: check.reason };
  // 상판을 받쳐 주는 가구를 옮기면 위에 올린 소품도 함께 따라간다 (같은 x,y 를 적어 두고 화면 위치는 받침 가구 기준으로 그린다)
  return {
    data: touch(
      {
        ...data,
        placements: data.placements.map((p) => {
          if (p.placementId === placementId) {
            const moved: Placement = { ...p, x, y, rotation: rot, surfaceId: surface };
            if (p.surfaceId === 'table') {
              delete moved.hostPlacementId;
              delete moved.tabletopSlot;
            }
            return moved;
          }
          if (p.surfaceId === 'table' && p.hostPlacementId === placementId) return { ...p, x, y };
          return p;
        }),
      },
      now,
    ),
    ok: true,
  };
}

export function rotatePlacement(
  data: GameData,
  placementId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: string } {
  const pl = data.placements.find((p) => p.placementId === placementId);
  if (!pl || !pl.itemId) return { data, ok: false, reason: 'no_placement' };
  const item = ITEM_BY_ID[pl.itemId];
  if (!item || !item.rotatable) return { data, ok: false, reason: 'not_rotatable' };
  const nextRot = (((pl.rotation + 90) % 360) as Rotation);
  const check = canPlace(data, pl.buildingId, pl.itemId, pl.x, pl.y, nextRot, pl.surfaceId, placementId);
  if (!check.ok) return { data, ok: false, reason: check.reason };
  return {
    data: touch(
      {
        ...data,
        placements: data.placements.map((p) => (p.placementId === placementId ? { ...p, rotation: nextRot } : p)),
      },
      now,
    ),
    ok: true,
  };
}

export function removePlacement(data: GameData, placementId: string, now = Date.now()): GameData {
  // 상판을 받쳐 주는 가구를 치우면 그 위에 올린 소품도 함께 치운다(인벤토리·도크에는 그대로 남아 다시 놓을 수 있고, 되돌리기로
  // 치우기 전 상태(가구+소품)를 통째로 되살릴 수 있다)
  return touch(
    {
      ...data,
      placements: data.placements.filter(
        (p) => p.placementId !== placementId && !(p.surfaceId === 'table' && p.hostPlacementId === placementId),
      ),
    },
    now,
  );
}

export function applyTheme(
  data: GameData,
  buildingId: string,
  itemId: string,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: string } {
  const item = ITEM_BY_ID[itemId];
  if (!item) return { data, ok: false, reason: 'no_item' };
  if (!data.itemUnlocks.some((u) => u.itemId === itemId)) return { data, ok: false, reason: 'not_unlocked' };
  if (item.category !== 'wallpaper' && item.category !== 'floor') return { data, ok: false, reason: 'not_theme' };
  return {
    data: touch(
      {
        ...data,
        buildings: data.buildings.map((b) =>
          b.id === buildingId
            ? {
                ...b,
                interiorLayout: {
                  ...b.interiorLayout,
                  wallpaper: item.category === 'wallpaper' ? itemId : b.interiorLayout.wallpaper,
                  floor: item.category === 'floor' ? itemId : b.interiorLayout.floor,
                },
              }
            : b,
        ),
      },
      now,
    ),
    ok: true,
  };
}

export function resetLayout(data: GameData, buildingId: string, slotId: SlotId, now = Date.now()): GameData {
  const others = data.placements.filter((p) => p.buildingId !== buildingId);
  const building = data.buildings.find((b) => b.id === buildingId);
  const layout = defaultLayoutFor(building?.jobId ?? 'baker');
  const reset: Placement[] = layout.map((p, i) => ({
    placementId: `pl-s${slotId}-r${now.toString(36)}-${i}`,
    villageId: data.village.id,
    buildingId,
    itemId: p.itemId,
    workId: null,
    x: p.x,
    y: p.y,
    rotation: p.rotation,
    variant: 'default',
    surfaceId: p.surfaceId,
  }));
  return touch({ ...data, placements: [...others, ...reset] }, now);
}

// ── 작품 앨범 ───────────────────────────────────────────────

export function renameWork(data: GameData, workId: string, titleRaw: string, now = Date.now()): GameData {
  const title = cleanName(titleRaw, '이름 없는 작품', 24);
  return touch(
    {
      ...data,
      works: data.works.map((w) => (w.id === workId ? { ...w, title, updatedAt: now, version: w.version + 1 } : w)),
    },
    now,
  );
}

export function deleteWork(data: GameData, workId: string, now = Date.now()): GameData {
  const remainingWorks = data.works.filter((w) => w.id !== workId);
  // 호텔리어 객실 작품에 진열해 둔 작품을 지우면 그 진열 자리를 함께 비운다 (유령 참조 방지)
  const cleanedWorks = remainingWorks.map((w) => {
    if (w.jobId !== 'hotelier' || !w.payload) return w;
    const hp = w.payload as unknown as Partial<HotelierWorkPayload>;
    if (!Array.isArray(hp.placements) || !hp.placements.some((p) => p.workId === workId)) return w;
    return {
      ...w,
      payload: { ...hp, placements: hp.placements.filter((p) => p.workId !== workId) } as unknown as Record<string, unknown>,
    };
  });
  // 작품을 참조하던 배치는 안전하게 함께 정리 (유령 참조 방지)
  const remainingPlacements = data.placements.filter((p) => p.workId !== workId);
  const buildings = (data.buildings ?? []).map((b) =>
    b.displayedWorkIds?.includes(workId)
      ? { ...b, displayedWorkIds: b.displayedWorkIds.filter((id) => id !== workId) }
      : b,
  );
  // v3 3단계 — 연결 데이터 보호: 착용하던 주민은 기본 의상으로 자동 복귀하고,
  // 마을 광장 전시에서는 자동으로 내리며, 이벤트 기록의 작품 참조도 안전하게 비운다(진행 상태는 유지).
  const residents = (data.residents ?? []).map((r) =>
    r.wornWorkId === workId ? { ...r, wornWorkId: null } : r,
  );
  const village: Village = data.village
    ? (() => {
        const v = data.village;
        const plaza = Array.isArray(v.plazaDisplay) ? v.plazaDisplay.filter((id) => id !== workId) : v.plazaDisplay;
        const stamps = v.guestStamps
          ? Object.fromEntries(
              Object.entries(v.guestStamps).map(([gid, st]) => [gid, st?.lastWorkId === workId ? { ...st, lastWorkId: null } : st]),
            )
          : v.guestStamps;
        const ev = v.villageEvents;
        const villageEvents = ev
          ? {
              ...ev,
              events: (ev.events ?? []).map((e) => ({
                ...e,
                steps: (e.steps ?? []).map((s) => (s.workId === workId ? { ...s, workId: null } : s)),
              })),
            }
          : ev;
        const ls = v.lifeStories;
        // v2.2 — 생활 이야기의 작품 참조도 안전하게 비운다(진행 상태는 유지 — 추억 카드·기억 대사는 토큰으로 남는다)
        const lifeStories = ls
          ? {
              ...ls,
              stories: (ls.stories ?? []).map((s) => ({
                ...s,
                fromWorkId: s.fromWorkId === workId ? null : s.fromWorkId,
                steps: (s.steps ?? []).map((st) => (st.workId === workId ? { ...st, workId: null } : st)),
              })),
            }
          : ls;
        // v2.3 — 마을 흔적 고정(traces.picks)이 이 작품을 가리키면 그 고정을 지운다. 흔적은 자동으로 다음 최신 작품이 된다
        const tr = v.traces;
        let traces = tr;
        if (tr?.picks) {
          const picks = { ...tr.picks };
          let changed = false;
          for (const k of Object.keys(picks)) {
            if ((picks as Record<string, string | undefined>)[k] === workId) {
              delete (picks as Record<string, string | undefined>)[k];
              changed = true;
            }
          }
          if (changed) {
            traces = { ...(Object.keys(picks).length > 0 ? { picks } : {}), updatedAt: now };
          }
        }
        // v3.0 — 한 컷의 참여 작품 참조만 비운다(토큰·제목으로 그림이 그대로 남는다)
        const tb = v.tableaux;
        const tableaux = Array.isArray(tb)
          ? tb.map((t) => ({
              ...t,
              participants: (t.participants ?? []).map((p) => (p.workId === workId ? { ...p, workId: null } : p)),
            }))
          : tb;
        return {
          ...v,
          ...(plaza !== undefined ? { plazaDisplay: plaza } : {}),
          ...(stamps !== undefined ? { guestStamps: stamps } : {}),
          ...(villageEvents !== undefined ? { villageEvents } : {}),
          ...(lifeStories !== undefined ? { lifeStories } : {}),
          ...(traces !== undefined ? { traces } : {}),
          ...(tableaux !== undefined ? { tableaux } : {}),
          // v2.4 — 집 벽 액자·배치가 이 작품을 가리키면 비운다(액자 칸은 자동으로 화가 대표 그림으로 돌아간다)
          ...(v.home !== undefined ? { home: cleanHomeForDeletedWork(v.home, workId) } : {}),
        };
      })()
    : data.village;
  return touch({ ...data, works: cleanedWorks, placements: remainingPlacements, buildings, residents, village }, now);
}

export function displayWorkPreviewTitle(work: Work): string {
  return cleanName(work.title, '이름 없는 작품', 24);
}

// ── 백업 내보내기 / 가져오기 ────────────────────────────────

export function buildBackup(data: GameData, now = Date.now()): BackupFile {
  const village: Village = { ...data.village, plotAssignments: { ...data.village.plotAssignments } };
  // v3 5단계: 추억첩 스냅샷은 토큰 복사이라 가볍게 함께 내보낸다
  if (Array.isArray(data.village.memoryBook)) {
    village.memoryBook = data.village.memoryBook.map((e) => ({
      ...e,
      residents: (e.residents ?? []).map((r) => ({ ...r, appearance: { ...r.appearance } })),
      ...(e.work ? { work: { ...e.work, colors: [...(e.work.colors ?? [])] } } : {}),
    }));
  }
  // v2.2 — 생활 이야기·연작은 작은 배열이라 통째로 깊은 복사해 내보낸다
  if (data.village.lifeStories) {
    village.lifeStories = JSON.parse(JSON.stringify(data.village.lifeStories));
  }
  // v2.3 — 마을 흔적 고정(picks)도 얕은 복사본이 원본을 공유하지 않게 함께 복사한다
  if (data.village.traces) {
    village.traces = {
      ...data.village.traces,
      ...(data.village.traces.picks ? { picks: { ...data.village.traces.picks } } : {}),
    };
  }
  // v2.4 — 주인공의 집(배치·일기 배열)은 깊은 복사해 원본과 분리한다
  if (data.village.home) {
    village.home = JSON.parse(JSON.stringify(data.village.home));
  }
  // v3.0 — 한 컷 추억첩·광장 연출도 깊은 복사해 원본과 분리한다(토큰·문자열뿐이라 가볍다)
  if (Array.isArray(data.village.tableaux)) {
    village.tableaux = JSON.parse(JSON.stringify(data.village.tableaux));
  }
  if (data.village.plazaStage) {
    village.plazaStage = JSON.parse(JSON.stringify(data.village.plazaStage));
  }
  return {
    format: 'my-town-backup',
    schemaVersion: SCHEMA_VERSION,
    catalogVersion: CATALOG_VERSION,
    exportedAt: new Date(now).toISOString(),
    slotId: data.slot.slotId,
    slot: { ...data.slot, lastCheckpoint: { ...data.slot.lastCheckpoint } },
    data: {
      village,
      residents: data.residents.map((r) => ({ ...r, appearance: { ...r.appearance }, preferences: { ...r.preferences } })),
      jobProgress: data.jobProgress.map((j) => ({ ...j })),
      itemUnlocks: data.itemUnlocks.map((u) => ({ ...u })),
      buildings: data.buildings.map((b) => ({ ...b, facade: { ...b.facade }, interiorLayout: { ...b.interiorLayout }, savedPresets: [] })),
      placements: data.placements.map((p) => ({ ...p })),
      works: data.works.map((w) => ({ ...w })),
      missions: data.missions.map((m) => ({ ...m, concreteConditions: m.concreteConditions.map((c) => ({ ...c })), reward: { ...m.reward } })),
    },
    settings: { ...data.settings, tutorialState: [...data.settings.tutorialState] },
  };
}

/** 백업 파일 공통 크기 기준 — 내보내기와 가져오기·파일 선택 검사가 모두 같은 값을 쓴다 */
/** 가벼운 백업(그림 축소)에서 남기는 의상 작업 상한 */
export const COMPACT_BACKUP_FASHION = { strokes: 24, pointsPerStroke: 48, patterns: 16, decos: 8 } as const;
/** 가벼운 백업(그림 축소)에서 남기는 예술가 작업 상한 */
export const COMPACT_BACKUP_ARTIST = { marks: 60, pointsPerStroke: 48 } as const;
/** 가벼운 백업(작물 축소)에서 남기는 농부 작업 상한 */
export const COMPACT_BACKUP_FARMER = { harvested: 12 } as const;
/** 가벼운 백업(음표 축소)에서 남기는 작곡가 작업 상한 */
export const COMPACT_BACKUP_COMPOSER = { notes: 12 } as const;
/** 가벼운 백업(별자리 선 축소)에서 남기는 별지기 작업 상한 */
export const COMPACT_BACKUP_STARGAZER = { edges: 8 } as const;
/** 가벼운 백업(소품 스티커 축소)에서 남기는 교사 작업 상한 */
export const COMPACT_BACKUP_TEACHER = { stickers: 6 } as const;
/** 가벼운 백업(진열 자리 축소)에서 남기는 호텔리어 작업 상한 */
export const COMPACT_BACKUP_HOTELIER = { placements: 6 } as const;

export function buildCompactBackup(data: GameData, now = Date.now()): BackupFile {
  const works = data.works.map((w) => {
    if (w.jobId === 'stargazer' && w.payload) {
      const sp = w.payload as unknown as Partial<StargazerWorkPayload>;
      const edges = (Array.isArray(sp.edges) ? sp.edges : []).slice(0, COMPACT_BACKUP_STARGAZER.edges);
      return { ...w, payload: { ...sp, edges } as unknown as Record<string, unknown> };
    }
    if (w.jobId === 'teacher' && w.payload) {
      const tp = w.payload as unknown as Partial<TeacherWorkPayload>;
      const stickers = (Array.isArray(tp.stickers) ? tp.stickers : []).slice(0, COMPACT_BACKUP_TEACHER.stickers);
      return { ...w, payload: { ...tp, stickers } as unknown as Record<string, unknown> };
    }
    if (w.jobId === 'hotelier' && w.payload) {
      const hp = w.payload as unknown as Partial<HotelierWorkPayload>;
      const placements = (Array.isArray(hp.placements) ? hp.placements : []).slice(0, COMPACT_BACKUP_HOTELIER.placements);
      return { ...w, payload: { ...hp, placements } as unknown as Record<string, unknown> };
    }
    if (w.jobId === 'composer' && w.payload) {
      const cp = w.payload as unknown as Partial<ComposerWorkPayload>;
      const notes = (Array.isArray(cp.notes) ? cp.notes : []).slice(0, COMPACT_BACKUP_COMPOSER.notes);
      return { ...w, payload: { ...cp, notes } as unknown as Record<string, unknown> };
    }
    if (w.jobId === 'farmer' && w.payload) {
      const fp = w.payload as unknown as Partial<FarmerWorkPayload>;
      const harvested = (Array.isArray(fp.harvested) ? fp.harvested : []).slice(0, COMPACT_BACKUP_FARMER.harvested);
      return { ...w, payload: { ...fp, harvested } as unknown as Record<string, unknown> };
    }
    if (w.jobId === 'artist' && w.payload) {
      const ap = w.payload as unknown as Partial<ArtistWorkPayload>;
      const rawMarks = Array.isArray(ap.marks) ? ap.marks : [];
      const marks = rawMarks.slice(0, COMPACT_BACKUP_ARTIST.marks).map((m) => {
        if (!m || m.kind !== 'stroke') return m;
        const pts = Array.isArray(m.pts) ? m.pts : [];
        if (pts.length <= COMPACT_BACKUP_ARTIST.pointsPerStroke) return m;
        const sampled: Array<[number, number]> = [];
        const max = COMPACT_BACKUP_ARTIST.pointsPerStroke;
        for (let i = 0; i < max; i++) {
          const src = pts[Math.min(pts.length - 1, Math.round((i * (pts.length - 1)) / (max - 1)))];
          sampled.push([src[0], src[1]]);
        }
        return { ...m, pts: sampled };
      });
      return { ...w, payload: { ...ap, marks } as unknown as Record<string, unknown> };
    }
    if (w.jobId !== 'fashion' || !w.payload) return w;
    const p = w.payload as unknown as Partial<FashionWorkPayload>;
    const rawStrokes = Array.isArray(p.strokes) ? p.strokes : [];
    const strokes = rawStrokes.slice(0, COMPACT_BACKUP_FASHION.strokes).map((s) => {
      const pts = Array.isArray(s.pts) ? s.pts : [];
      if (pts.length <= COMPACT_BACKUP_FASHION.pointsPerStroke) return { ...s, pts: pts.map((pt) => [pt[0], pt[1]] as [number, number]) };
      const sampled: Array<[number, number]> = [];
      const max = COMPACT_BACKUP_FASHION.pointsPerStroke;
      for (let i = 0; i < max; i++) {
        const src = pts[Math.min(pts.length - 1, Math.round((i * (pts.length - 1)) / (max - 1)))];
        sampled.push([src[0], src[1]]);
      }
      return { ...s, pts: sampled };
    });
    const compactPayload = {
      ...p,
      strokes,
      patterns: (Array.isArray(p.patterns) ? p.patterns : []).slice(0, COMPACT_BACKUP_FASHION.patterns),
      decos: (Array.isArray(p.decos) ? p.decos : []).slice(0, COMPACT_BACKUP_FASHION.decos),
    };
    return { ...w, payload: compactPayload as unknown as Record<string, unknown> };
  });
  return buildBackup({ ...data, works }, now);
}

export function buildCompactBackupForExport(data: GameData, now = Date.now()): string {
  return JSON.stringify(buildCompactBackup(data, now), null, 2);
}

export const BACKUP_MAX_CHARS = 12_000_000;
export const BACKUP_MAX_BYTES = 12_000_000;
/** 오래된 버전에서 만든 큰 백업을 복구할 때만 허용하는 상한 */
export const BACKUP_LEGACY_MAX_CHARS = 64_000_000;
export const BACKUP_LEGACY_MAX_BYTES = 64_000_000;

function utf8ByteLength(text: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  } catch {
    /* fall through */
  }
  // TextEncoder 가 없는 환경 대비 근사치 (한글 3바이트, 나머지 1바이트)
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
  }
  return n;
}

export interface BackupSizeCheck {
  ok: boolean;
  chars: number;
  bytes: number;
  maxChars: number;
  maxBytes: number;
}

/** 내보낸 텍스트와 가져올 텍스트를 같은 기준(문자 수·UTF-8 바이트 수)으로 검사한다 */
export function checkBackupTextSize(text: string, opts?: { legacy?: boolean }): BackupSizeCheck {
  const maxChars = opts?.legacy ? BACKUP_LEGACY_MAX_CHARS : BACKUP_MAX_CHARS;
  const maxBytes = opts?.legacy ? BACKUP_LEGACY_MAX_BYTES : BACKUP_MAX_BYTES;
  const bytes = utf8ByteLength(text);
  return { ok: text.length <= maxChars && bytes <= maxBytes, chars: text.length, bytes, maxChars, maxBytes };
}

const VALID_JOB_IDS = new Set<string>(JOBS.map((j) => j.id));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_STATUS = new Set(['open', 'completed', 'expired']);
const VALID_MISSION_TYPES = new Set(['normal', 'special', 'request', 'promotion']);

export interface BackupValidationResult {
  ok: boolean;
  errors: string[];
  backup?: BackupFile;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkDepthAndKeys(value: unknown, depth: number, errors: string[], path = 'root'): void {
  if (depth > 9) {
    errors.push(`${path}: 너무 깊은 구조`);
    return;
  }
  if (Array.isArray(value)) {
    // 주문 기록(data.missions)은 장기 플레이에서 길어질 수 있어 별도 상한을 쓴다
    const isMissionList = path === 'root.data.missions';
    const limit = isMissionList ? BACKUP_MAX_MISSIONS : 500;
    if (value.length > limit) {
      errors.push(`${path}: 목록이 너무 길어요`);
      return;
    }
    value.forEach((v, i) => checkDepthAndKeys(v, depth + 1, errors, `${path}[${i}]`));
    return;
  }
  if (isObj(value)) {
    for (const k of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(k)) {
        errors.push(`${path}: 허용되지 않는 키`);
        continue;
      }
      checkDepthAndKeys(value[k], depth + 1, errors, `${path}.${k}`);
    }
  }
}

export function validateBackupObject(raw: unknown, opts?: { targetSlotId?: SlotId }): BackupValidationResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['백업 파일 형식이 아니에요.'] };
  checkDepthAndKeys(raw, 0, errors);
  if (raw.format !== 'my-town-backup') errors.push('작은 마을 백업 파일이 아니에요.');
  const ver = raw.schemaVersion;
  if (typeof ver !== 'number' || !Number.isInteger(ver) || ver > SCHEMA_VERSION) {
    errors.push('지원하지 않는 백업 버전이에요.');
  } else if (ver < SCHEMA_VERSION) {
    errors.push('이전 버전의 백업 파일이에요. 새 버전에서는 새로 시작해 주세요.');
  }
  if (typeof raw.exportedAt !== 'string') errors.push('만든 날짜가 없어요.');
  if (typeof raw.catalogVersion !== 'string') errors.push('카탈로그 버전이 없어요.');

  const slot = raw.slot;
  const data = raw.data;
  const settings = raw.settings;
  if (!isObj(slot) || !isObj(data) || !isObj(settings)) {
    errors.push('백업 내용이 비어 있어요.');
    return { ok: false, errors: errors.slice(0, 12) };
  }

  // slot
  const slotId = slot.slotId;
  if (![1, 2, 3].includes(slotId as number)) errors.push('저장 슬롯 번호가 잘못됐어요.');
  if (typeof slot.villageId !== 'string' || !slot.villageId) errors.push('마을 연결 정보가 없어요.');
  if (typeof slot.updatedAt !== 'number') errors.push('저장 시각이 잘못됐어요.');
  if (!isObj(slot.lastCheckpoint) || typeof slot.lastCheckpoint.screen !== 'string') errors.push('마지막 위치 정보가 잘못됐어요.');

  // village
  const village = data.village;
  if (!isObj(village)) {
    errors.push('마을 정보가 없어요.');
  } else {
    if (typeof village.id !== 'string' || !village.id) errors.push('마을 ID가 없어요.');
    if (typeof village.name !== 'string' || village.name.length < 1 || village.name.length > 24) errors.push('마을 이름이 잘못됐어요.');
    if (typeof village.coins !== 'number' || !Number.isFinite(village.coins) || village.coins < 0 || !Number.isInteger(village.coins)) errors.push('코인 값이 잘못됐어요.');
    if (typeof village.day !== 'number' || !Number.isInteger(village.day) || village.day < 1 || village.day > 99999) errors.push('날짜 값이 잘못됐어요.');
    if (typeof village.tier !== 'number' || village.tier < 1 || village.tier > 5) errors.push('마을 등급이 잘못됐어요.');
    if (!Array.isArray(village.unlockedJobs) || village.unlockedJobs.some((j) => typeof j !== 'string' || !VALID_JOB_IDS.has(j))) errors.push('개방 직업 정보가 잘못됐어요.');
    if (!isObj(village.plotAssignments)) errors.push('부지 배정 정보가 잘못됐어요.');
    if (!Array.isArray(village.facilities) || !Array.isArray(village.completedEvents)) errors.push('시설 정보가 잘못됐어요.');
  }

  const villageId = isObj(village) ? village.id : null;

  // residents
  const residents = data.residents;
  if (!Array.isArray(residents) || residents.length < 1 || residents.length > 20) {
    errors.push('주민 정보가 잘못됐어요.');
  } else {
    for (const r of residents) {
      if (!isObj(r) || typeof r.id !== 'string' || typeof r.name !== 'string' || r.name.length < 1 || r.name.length > 20) {
        errors.push('주민 이름이 잘못됐어요.');
        break;
      }
      if (r.villageId !== villageId) {
        errors.push('주민이 다른 마을을 가리켜요.');
        break;
      }
      if (!isObj(r.appearance)) {
        errors.push('주민 외모 정보가 없어요.');
        break;
      }
    }
  }

  // jobProgress
  const jobProgress = data.jobProgress;
  if (!Array.isArray(jobProgress) || jobProgress.length < 1 || jobProgress.length > 12) {
    errors.push('직업 성장 정보가 잘못됐어요.');
  } else {
    for (const jp of jobProgress) {
      if (!isObj(jp) || typeof jp.jobId !== 'string' || !VALID_JOB_IDS.has(jp.jobId) || typeof jp.xp !== 'number' || jp.xp < 0 || jp.xp > 100000 || typeof jp.level !== 'number' || jp.level < 1 || jp.level > 5) {
        errors.push('직업 성장 값이 잘못됐어요.');
        break;
      }
    }
  }

  // unlocks
  const itemUnlocks = data.itemUnlocks;
  if (!Array.isArray(itemUnlocks) || itemUnlocks.length > ITEM_CATALOG.length + 5) {
    errors.push('해금 목록이 잘못됐어요.');
  } else {
    for (const u of itemUnlocks) {
      if (!isObj(u) || typeof u.itemId !== 'string' || !ITEM_BY_ID[u.itemId]) {
        errors.push('알 수 없는 아이템이 해금 목록에 있어요.');
        break;
      }
      if (u.villageId !== villageId) {
        errors.push('해금 정보가 다른 마을을 가리켜요.');
        break;
      }
    }
  }

  // works (배치 검증보다 먼저)
  const works = data.works;
  const workIds = new Set<string>();
  if (!Array.isArray(works) || works.length > MAX_WORKS_PER_VILLAGE) {
    errors.push('작품 목록이 너무 많거나 잘못됐어요.');
  } else {
    for (const w of works) {
      if (!isObj(w) || typeof w.id !== 'string' || !w.id || typeof w.title !== 'string' || w.title.length > 40 || typeof w.jobId !== 'string' || !VALID_JOB_IDS.has(w.jobId) || !isObj(w.payload)) {
        errors.push('작품 정보가 잘못됐어요.');
        break;
      }
      if (workIds.has(w.id)) {
        errors.push('작품 ID가 겹쳐요.');
        break;
      }
      workIds.add(w.id);
      if (w.jobId === 'baker') {
        const p = w.payload as Record<string, unknown>;
        if (!Array.isArray(p.layers) || p.layers.length < 2 || typeof p.bake !== 'string' || !Array.isArray(p.toppings) || typeof p.icing !== 'string') {
          errors.push('제빵 작품 내용이 잘못됐어요.');
          break;
        }
        if (p.dish !== undefined && !isObj(p.dish)) {
          errors.push('작품 그릇 정보가 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'florist') {
        const p = w.payload as Record<string, unknown>;
        if (typeof p.style !== 'string' || typeof p.flower !== 'string' || typeof p.leaf !== 'string' || typeof p.waterLevel !== 'string') {
          errors.push('꽃 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'vet') {
        const p = w.payload as Record<string, unknown>;
        if (typeof p.animal !== 'string' || !Array.isArray(p.clues) || !isObj(p.formula) || typeof p.form !== 'string' || typeof p.card !== 'string') {
          errors.push('동물 돌봄 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'fashion') {
        const p = w.payload as Record<string, unknown>;
        if (typeof p.base !== 'string' || !Array.isArray(p.strokes) || !Array.isArray(p.decos)) {
          errors.push('의상 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'artist') {
        const p = w.payload as Record<string, unknown>;
        if (
          typeof p.topic !== 'string' ||
          typeof p.ratio !== 'string' ||
          !Array.isArray(p.marks) ||
          typeof p.frame !== 'string' ||
          (p.seal !== null && p.seal !== undefined && typeof p.seal !== 'string')
        ) {
          errors.push('그림 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'farmer') {
        const p = w.payload as Record<string, unknown>;
        if (
          typeof p.layout !== 'string' ||
          !Array.isArray(p.plants) ||
          !Array.isArray(p.harvested) ||
          typeof p.basket !== 'string' ||
          typeof p.ribbon !== 'string' ||
          typeof p.tag !== 'string'
        ) {
          errors.push('농장 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'stargazer') {
        const p = w.payload as Record<string, unknown>;
        if (
          typeof p.tone !== 'string' ||
          typeof p.constellation !== 'string' ||
          typeof p.focus !== 'number' ||
          typeof p.clarity !== 'number' ||
          !Array.isArray(p.edges) ||
          typeof p.vessel !== 'string' ||
          typeof p.bead !== 'string' ||
          typeof p.ribbon !== 'string' ||
          typeof p.charm !== 'string'
        ) {
          errors.push('별빛 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'teacher') {
        const p = w.payload as Record<string, unknown>;
        if (
          typeof p.hero !== 'string' ||
          typeof p.place !== 'string' ||
          typeof p.event !== 'string' ||
          !Array.isArray(p.stickers) ||
          !Array.isArray(p.bubbles) ||
          !Array.isArray(p.bubbleSide) ||
          typeof p.cover !== 'string' ||
          typeof p.ribbon !== 'string' ||
          typeof p.coverSticker !== 'string' ||
          typeof p.titleIdx !== 'number'
        ) {
          errors.push('동화책 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'hotelier') {
        const p = w.payload as Record<string, unknown>;
        const placementsOk =
          Array.isArray(p.placements) &&
          p.placements.every((it) => {
            if (!it || typeof it !== 'object') return false;
            const o = it as Record<string, unknown>;
            if (typeof o.spot !== 'string' || !(o.spot in HOTELIER_SPOT_BY_ID)) return false;
            if (o.kind === 'work') return typeof o.workId === 'string' && typeof o.workJob === 'string';
            if (o.kind === 'prop') return typeof o.prop === 'string';
            return false;
          });
        if (
          typeof p.theme !== 'string' ||
          typeof p.bedding !== 'string' ||
          typeof p.light !== 'string' ||
          !placementsOk ||
          typeof p.card !== 'string' ||
          typeof p.seal !== 'string' ||
          typeof p.gift !== 'string'
        ) {
          errors.push('호텔 객실 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.jobId === 'composer') {
        const p = w.payload as Record<string, unknown>;
        if (
          typeof p.instrument !== 'string' ||
          typeof p.mood !== 'string' ||
          !Array.isArray(p.notes) ||
          typeof p.cover !== 'string' ||
          typeof p.sticker !== 'string' ||
          (p.seal !== null && p.seal !== undefined && typeof p.seal !== 'string')
        ) {
          errors.push('음악 작품 내용이 잘못됐어요.');
          break;
        }
      }
      if (w.giftedTo !== undefined && w.giftedTo !== null && typeof w.giftedTo !== 'string') {
        errors.push('작품 선물 정보가 잘못됐어요.');
        break;
      }
    }
  }

  // buildings
  const buildings = data.buildings;
  const buildingIds = new Set<string>();
  // v3 3+4단계 선택 필드 — 있으면 형태만 확인한다 (기존 세이브·옛 백업에는 없다)
  for (const r of (Array.isArray(residents) ? residents : []) as Array<Record<string, unknown>>) {
    if (r && r.wornWorkId !== undefined && r.wornWorkId !== null && typeof r.wornWorkId !== 'string') {
      errors.push('주민 착용 옷 정보가 잘못됐어요.');
      break;
    }
  }
  if (isObj(village)) {
    if (village.plazaDisplay !== undefined) {
      if (!Array.isArray(village.plazaDisplay) || village.plazaDisplay.length > 5 || village.plazaDisplay.some((id) => typeof id !== 'string')) {
        errors.push('광장 전시 정보가 잘못됐어요.');
      }
    }
    if (village.guestStamps !== undefined && !isObj(village.guestStamps)) errors.push('단골 도장 정보가 잘못됐어요.');
    if (village.villageEvents !== undefined) {
      const ev = village.villageEvents as unknown;
      if (!isObj(ev) || !Array.isArray(ev.events)) errors.push('마을 소식 정보가 잘못됐어요.');
    }
    // v3 5단계: 추억첩·마을 성장 단계 — 있으면 모양을 확인한다 (기존 세이브·옛 백업에는 없다)
    const memErr = validateMemoryBook((village as Record<string, unknown>).memoryBook);
    if (memErr) errors.push(memErr);
    if (village.growthLevel !== undefined) {
      const gl = village.growthLevel;
      if (typeof gl !== 'number' || !Number.isInteger(gl) || gl < 1 || gl > MAX_GROWTH_LEVEL) errors.push('마을 성장 단계가 잘못됐어요.');
    }
    // v2.2: 하루 시간대·생활 이야기 — 있으면 모양만 확인한다(기존 백업에는 없다)
    if (village.dayPhase !== undefined && village.dayPhase !== 'morning' && village.dayPhase !== 'afternoon' && village.dayPhase !== 'evening') {
      errors.push('하루 시간대 정보가 잘못됐어요.');
    }
    if (village.dayActions !== undefined && (typeof village.dayActions !== 'number' || !Number.isFinite(village.dayActions) || village.dayActions < 0)) {
      errors.push('오늘의 활동 정보가 잘못됐어요.');
    }
    if (village.lifeStories !== undefined) {
      const ls = village.lifeStories as unknown;
      if (!isObj(ls) || !Array.isArray((ls as Record<string, unknown>).stories)) errors.push('생활 이야기 정보가 잘못됐어요.');
      else {
        const stories = (ls as { stories: unknown[] }).stories;
        if (stories.length > 60) errors.push('생활 이야기 정보가 잘못됐어요.');
        else if (stories.some((s) => !isObj(s) || typeof (s as Record<string, unknown>).id !== 'string' || typeof (s as Record<string, unknown>).stage !== 'string')) {
          errors.push('생활 이야기 정보가 잘못됐어요.');
        }
      }
      const series = (ls as Record<string, unknown>).series;
      if (series !== undefined && !Array.isArray(series)) errors.push('연작 정보가 잘못됐어요.');
    }
    // v2.3: 마을 흔적 — 있으면 모양과 작품 참조를 확인한다(기존 백업에는 없다)
    const traceErr = validateTraces((village as Record<string, unknown>).traces);
    if (traceErr) errors.push(traceErr);
    else {
      const picks = ((village as Record<string, unknown>).traces as { picks?: Record<string, string> } | undefined)?.picks;
      if (picks) {
        for (const [k, wid] of Object.entries(picks)) {
          if (!workIds.has(wid)) {
            errors.push('마을 흔적이 없는 작품을 가리켜요.');
            break;
          }
          const w = (Array.isArray(works) ? works : []).find((x) => isObj(x) && (x as { id?: unknown }).id === wid) as { jobId?: string } | undefined;
          if (w && w.jobId !== k) {
            errors.push('마을 흔적 직업이 작품과 달라요.');
            break;
          }
        }
      }
    }
    // v2.4: 주인공의 집 — 있으면 모양과 참조를 확인한다(기존 백업에는 없다)
    const homeRaw = (village as Record<string, unknown>).home;
    const homeErr = validateHome(homeRaw);
    if (homeErr) errors.push(homeErr);
    else if (homeRaw !== undefined) {
      const h = homeRaw as { displayWorkIds?: string[]; pinMemoryIds?: string[] };
      for (const wid of h.displayWorkIds ?? []) {
        if (!workIds.has(wid)) {
          errors.push('집 벽 액자가 없는 작품을 가리켜요.');
          break;
        }
      }
      if (Array.isArray(h.pinMemoryIds) && h.pinMemoryIds.length > 0) {
        const memIds = new Set(((village.memoryBook as Array<{ id?: string }> | undefined) ?? []).map((e) => e?.id));
        if (h.pinMemoryIds.some((id) => !memIds.has(id))) errors.push('집 게시판이 없는 추억 카드를 가리켜요.');
      }
    }
    // v3.0: 한 컷 추억첩·광장 무대 — 있으면 모양과 상한을 확인한다(기존 백업에는 없다)
    const tabErr = validateTableaux((village as Record<string, unknown>).tableaux);
    if (tabErr) errors.push(tabErr);
    const stageErr = validatePlazaStage((village as Record<string, unknown>).plazaStage);
    if (stageErr) errors.push(stageErr);
  }
  // 빈 마을(무직 주인공 시작)은 아직 가게가 하나도 없을 수 있다
  const emptyStartVillage = isObj(village) && village.startMode === 'empty';
  if (!Array.isArray(buildings) || buildings.length > 12 || (!emptyStartVillage && buildings.length < 1)) {
    errors.push('건물 정보가 잘못됐어요.');
  } else {
    for (const b of buildings) {
      if (!isObj(b) || typeof b.id !== 'string' || typeof b.jobId !== 'string' || !VALID_JOB_IDS.has(b.jobId) || typeof b.plotId !== 'string' || !VILLAGE_PLOT_IDS.includes(b.plotId as never)) {
        errors.push('건물 정보가 잘못됐어요.');
        break;
      }
      if (!isObj(b.interiorLayout) || typeof b.interiorLayout.wallpaper !== 'string' || typeof b.interiorLayout.floor !== 'string') {
        errors.push('건물 내부 정보가 잘못됐어요.');
        break;
      }
      if (!ITEM_BY_ID[b.interiorLayout.wallpaper] || !ITEM_BY_ID[b.interiorLayout.floor]) {
        errors.push('건물 벽지·바닥이 알 수 없는 아이템이에요.');
        break;
      }
      if (b.villageId !== villageId) {
        errors.push('건물이 다른 마을을 가리켜요.');
        break;
      }
      if (b.customName !== undefined && (typeof b.customName !== 'string' || b.customName.length < 1 || b.customName.length > 24)) {
        errors.push('가게 이름이 잘못됐어요.');
        break;
      }
      if (b.displayedWorkIds !== undefined) {
        if (!Array.isArray(b.displayedWorkIds) || b.displayedWorkIds.length > MAX_DISPLAYED_WORKS + 2 || b.displayedWorkIds.some((id) => typeof id !== 'string')) {
          errors.push('진열장 정보가 잘못됐어요.');
          break;
        }
        if (b.displayedWorkIds.some((id) => !workIds.has(id as string))) {
          errors.push('진열장이 없는 작품을 가리켜요.');
          break;
        }
      }
      buildingIds.add(b.id);
    }
  }

  // placements — 실제 한도와 같게: 가게별 MAX_PLACEMENTS_PER_BUILDING 개까지,
  // 전체는 건물 수 × 가게별 한도까지 허용한다(4개 가게 50·50·50·51 = 201개 배치 복원 가능)
  const placements = data.placements;
  const placementCountByBuilding = new Map<string, number>();
  const maxTotalPlacements = Math.max(1, buildingIds.size) * MAX_PLACEMENTS_PER_BUILDING;
  if (!Array.isArray(placements) || placements.length > maxTotalPlacements) {
    errors.push('배치 목록이 너무 많거나 잘못됐어요.');
  } else {
    const placementById = new Map<string, Placement>();
    for (const p of placements) {
      if (!isObj(p) || typeof p.placementId !== 'string' || typeof p.buildingId !== 'string' || !buildingIds.has(p.buildingId)) {
        errors.push('배치가 알 수 없는 건물을 가리켜요.');
        break;
      }
      if (placementById.has(p.placementId)) {
        errors.push('배치 ID가 겹쳐요.');
        break;
      }
      placementById.set(p.placementId, p as unknown as Placement);
      const cnt = (placementCountByBuilding.get(p.buildingId) ?? 0) + 1;
      if (cnt > MAX_PLACEMENTS_PER_BUILDING) {
        errors.push('가게별 배치가 너무 많아요.');
        break;
      }
      placementCountByBuilding.set(p.buildingId, cnt);
      if (p.itemId !== null && (typeof p.itemId !== 'string' || !ITEM_BY_ID[p.itemId])) {
        errors.push('배치에 알 수 없는 아이템이 있어요.');
        break;
      }
      if (p.workId !== null && (typeof p.workId !== 'string' || !workIds.has(p.workId))) {
        errors.push('배치가 없는 작품을 가리켜요.');
        break;
      }
      if (p.itemId === null && p.workId === null) {
        errors.push('빈 배치가 있어요.');
        break;
      }
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < -1 || p.y < -1 || p.x > 20 || p.y > 20) {
        errors.push('배치 위치가 잘못됐어요.');
        break;
      }
      if (![0, 90, 180, 270].includes(p.rotation as number)) {
        errors.push('배치 회전 값이 잘못됐어요.');
        break;
      }
      if (p.surfaceId !== 'floor' && p.surfaceId !== 'wall' && p.surfaceId !== 'table') {
        errors.push('배치 표면 값이 잘못됐어요.');
        break;
      }
    }
    // 탁자 위 소품(surfaceId 'table') — 받침 가구와 자리 번호가 실제로 맞는지 확인한다
    if (errors.length === 0) {
      for (const p of placements) {
        if (p.surfaceId !== 'table') continue;
        const host = typeof p.hostPlacementId === 'string' ? placementById.get(p.hostPlacementId) : undefined;
        const hostItem = host?.itemId ? ITEM_BY_ID[host.itemId] : null;
        if (!host || host.buildingId !== p.buildingId || host.surfaceId !== 'floor' || !isTabletopHost(hostItem)) {
          errors.push('탁자 위 소품이 받침 가구와 맞지 않아요.');
          break;
        }
        const slotCount = hostItem!.surfaceTop!.slots.length;
        if (typeof p.tabletopSlot !== 'number' || !Number.isInteger(p.tabletopSlot) || p.tabletopSlot < 0 || p.tabletopSlot >= slotCount) {
          errors.push('탁자 위 소품 자리가 잘못됐어요.');
          break;
        }
        if (p.itemId && !canBeTabletop(ITEM_BY_ID[p.itemId])) {
          errors.push('탁자 위에 올릴 수 없는 소품이에요.');
          break;
        }
      }
    }
  }

  // missions — 장기 플레이(401건 이상) 백업도 복원할 수 있게 상한을 넓혔다 (가져온 뒤 최근 기록만 남기고 누적 수 보존)
  const missions = data.missions;
  if (!Array.isArray(missions) || missions.length > BACKUP_MAX_MISSIONS) {
    errors.push('주문 목록이 잘못됐어요.');
  } else {
    const missionIds = new Set<string>();
    for (const m of missions) {
      if (
        !isObj(m) ||
        typeof m.id !== 'string' ||
        !m.id ||
        typeof m.jobId !== 'string' ||
        !VALID_JOB_IDS.has(m.jobId) ||
        typeof m.templateId !== 'string' ||
        !VALID_MISSION_TYPES.has(String(m.type)) ||
        !VALID_STATUS.has(String(m.status)) ||
        !Array.isArray(m.concreteConditions) ||
        !isObj(m.reward) ||
        typeof m.reward.coins !== 'number' ||
        m.reward.coins < 0 ||
        m.reward.coins > 1000 ||
        typeof m.reward.xp !== 'number' ||
        m.reward.xp < 0 ||
        m.reward.xp > 1000 ||
        typeof m.day !== 'number'
      ) {
        errors.push('주문 정보가 잘못됐어요.');
        break;
      }
      if (missionIds.has(m.id)) {
        errors.push('주문 ID가 겹쳐요.');
        break;
      }
      missionIds.add(m.id);
      if (m.concreteConditions.length < 1 || m.concreteConditions.length > 3) {
        errors.push('주문 조건 개수가 잘못됐어요.');
        break;
      }
      for (const c of m.concreteConditions) {
        if (!isObj(c) || typeof c.key !== 'string' || typeof c.label !== 'string' || c.label.length > 40) {
          errors.push('주문 조건이 잘못됐어요.');
          break;
        }
      }
      if (['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'].includes(m.jobId) && !validateConditionsForJob(m.jobId as JobId, m.concreteConditions as MissionCondition[])) {
        errors.push('주문 조건이 레시피와 맞지 않아요.');
        break;
      }
      if (m.status === 'completed' && typeof m.completedAt !== 'number') {
        errors.push('완료된 주문에 완료 시각이 없어요.');
        break;
      }
      if (m.villageId !== villageId) {
        errors.push('주문이 다른 마을을 가리켜요.');
        break;
      }
    }
  }

  // settings
  if (
    !isObj(settings) ||
    typeof settings.musicVolume !== 'number' ||
    settings.musicVolume < 0 ||
    settings.musicVolume > 1 ||
    typeof settings.sfxVolume !== 'number' ||
    settings.sfxVolume < 0 ||
    settings.sfxVolume > 1 ||
    (settings.muted !== undefined && typeof settings.muted !== 'boolean') ||
    typeof settings.reducedMotion !== 'boolean' ||
    !Array.isArray(settings.tutorialState)
  ) {
    errors.push('설정 값이 잘못됐어요.');
  }

  if (opts?.targetSlotId && ![1, 2, 3].includes(opts.targetSlotId)) {
    errors.push('저장할 슬롯이 잘못됐어요.');
  }

  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 12) };
  return { ok: true, errors: [], backup: raw as unknown as BackupFile };
}

export function parseBackupText(text: string, opts?: { targetSlotId?: SlotId; legacySize?: boolean }): BackupValidationResult {
  if (typeof text !== 'string') return { ok: false, errors: ['백업 내용이 비어 있어요.'] };
  if (text.length === 0) return { ok: false, errors: ['백업 내용이 비어 있어요.'] };
  const size = checkBackupTextSize(text, { legacy: opts?.legacySize });
  if (!size.ok) {
    const mb = (n: number) => (n / 1_000_000).toFixed(1);
    return {
      ok: false,
      errors: [`백업 파일이 너무 커요. (${mb(size.bytes)}MB · 최대 ${mb(size.maxBytes)}MB${opts?.legacySize ? '' : ' — 이전 백업은 복구 모드로 불러올 수 있어요'})`],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['백업 파일을 읽을 수 없어요. (JSON 형식이 아니에요)'] };
  }
  return validateBackupObject(parsed, opts);
}

/** 가져온 백업의 모든 ID를 대상 슬롯 전용 ID로 다시 만들어 충돌을 막는다 */
export function importBackupToData(backup: BackupFile, targetSlotId: SlotId, now = Date.now()): GameData {
  const b = backup;
  const newVillageId = `v-s${targetSlotId}`;
  const prefix = `s${targetSlotId}-`;

  // 백업의 옛 주인공 ID를 먼저 정한다 — 없으면 첫 플레이어 ID(r-s{n}-player) 또는 첫 비안내 주민
  const sourceSlotId = b.data.village.slotId ?? b.slotId;
  const oldProtagonistId =
    b.data.village.protagonistId ??
    findLegacyPlayerResident(b.data.residents, sourceSlotId)?.id ??
    b.data.residents.find((r) => !r.isGuide)?.id ??
    b.data.residents[0]?.id;

  const residentMap = new Map<string, string>();
  const residents: Resident[] = b.data.residents.map((r) => {
    const nid = `r-${prefix}${r.id}`;
    residentMap.set(r.id, nid);
    return {
      ...r,
      id: nid,
      villageId: newVillageId,
      appearance: { ...r.appearance },
      preferences: { ...r.preferences },
      outfitRefs: [...r.outfitRefs],
    };
  });

  // 주문 누적 수 — 백업에 orderCounts 가 없으면(옛 백업) 원본 주문 기록 전체에서 센다(정리 전에 계산)
  const orderCounts: Partial<Record<JobId, number>> = {};
  for (const jid of GROWABLE_JOB_IDS) {
    const stored = b.data.village.orderCounts?.[jid];
    orderCounts[jid] =
      typeof stored === 'number' && Number.isFinite(stored)
        ? Math.max(0, Math.floor(stored))
        : b.data.missions.filter((m) => m.jobId === jid && m.status === 'completed').length;
  }

  const village: Village = {
    ...b.data.village,
    id: newVillageId,
    slotId: targetSlotId,
    plotAssignments: { ...b.data.village.plotAssignments },
    unlockedJobs: [...b.data.village.unlockedJobs],
    facilities: [...b.data.village.facilities],
    completedEvents: [...b.data.village.completedEvents],
    protagonistId: oldProtagonistId ? residentMap.get(oldProtagonistId) ?? residents.find((r) => !r.isGuide)?.id : residents.find((r) => !r.isGuide)?.id,
    orderCounts,
    updatedAt: now,
  };
  // v3 5단계: 추억첩은 토큰 스냅샷을 그대로 옮기고(상한·문자열 정리), 성장 단계도 범위 안으로 맞춘다
  if (village.memoryBook !== undefined) {
    const normalizedMem = normalizeMemoryBookForImport(village.memoryBook);
    if (normalizedMem && normalizedMem.length > 0) village.memoryBook = normalizedMem;
    else delete village.memoryBook;
  }
  if (village.growthLevel !== undefined) {
    if (typeof village.growthLevel === 'number' && Number.isFinite(village.growthLevel)) village.growthLevel = clampGrowthLevel(village.growthLevel);
    else delete village.growthLevel;
  }

  const buildingMap = new Map<string, string>();
  const buildings: Building[] = b.data.buildings.map((bd, i) => {
    const nid = `b-${prefix}${bd.jobId}-${i}`;
    buildingMap.set(bd.id, nid);
    return {
      ...bd,
      id: nid,
      villageId: newVillageId,
      facade: { ...bd.facade },
      interiorLayout: { ...bd.interiorLayout },
      savedPresets: [],
    };
  });

  const workMap = new Map<string, string>();
  const works: Work[] = b.data.works.map((w, i) => {
    const nid = `w-${prefix}${i}-${w.id.replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`;
    workMap.set(w.id, nid);
    return {
      ...w,
      id: nid,
      villageId: newVillageId,
      payload: JSON.parse(JSON.stringify(w.payload)),
      giftedTo: w.giftedTo ? residentMap.get(w.giftedTo) ?? null : null,
    };
  });

  // 라운드13 — 호텔리어 객실 작품 안에 진열한 내 작품(placements[].workId·workJob)도
  // 전체 작품 새 ID 매칭(workMap)이 끝난 뒤 새 작품·직업으로 다시 이어 준다 (끊긴 진열 → 메달 아이콘 방지)
  const workById = new Map(works.map((w) => [w.id, w]));
  for (const w of works) {
    const hp = w.payload as unknown as { kind?: string; placements?: unknown };
    if (!hp || hp.kind !== 'hotelier' || !Array.isArray(hp.placements)) continue;
    const remapped: Array<Record<string, unknown>> = [];
    for (const raw of hp.placements as unknown[]) {
      if (!raw || typeof raw !== 'object') continue;
      const pl = raw as Record<string, unknown>;
      if (pl.kind !== 'work') {
        remapped.push(pl);
        continue;
      }
      const oldId = typeof pl.workId === 'string' ? pl.workId : null;
      const newId = oldId ? workMap.get(oldId) : null;
      const target = newId ? workById.get(newId) : undefined;
      // v1.1 — 백업에 없는(이미 지워진) 작품을 가리키는 진열은 옮기지 않는다 (유령 참조 방지)
      if (!newId || !target) continue;
      remapped.push({ ...pl, workId: newId, workJob: target.jobId });
    }
    (hp as Record<string, unknown>).placements = remapped;
  }

  // 진열장 목록의 작품 ID도 새 ID로 바꿔 준다
  for (const bd of buildings) {
    if (Array.isArray(bd.displayedWorkIds)) {
      bd.displayedWorkIds = bd.displayedWorkIds.map((id) => workMap.get(id)).filter((id): id is string => !!id).slice(0, MAX_DISPLAYED_WORKS);
    }
  }
  // v3 3+4단계 연결 데이터도 새 ID로 옮긴다 — 착용 옷·광장 전시·이벤트 기록·손님 작품 기억
  for (const r of residents) {
    if (r.wornWorkId) r.wornWorkId = workMap.get(r.wornWorkId) ?? null;
  }
  if (Array.isArray(village.plazaDisplay)) {
    village.plazaDisplay = village.plazaDisplay.map((id) => workMap.get(id)).filter((id): id is string => !!id).slice(0, 3);
  }
  // v2.3 — 마을 흔적 고정(traces.picks)도 새 작품 ID로 옮긴다. 없는 작품·직업이 다른 작품은 조용히 버린다
  if (village.traces) {
    const rawPicks = tracesOf(village).picks ?? {};
    const remappedPicks: Record<string, string> = {};
    for (const [k, oldId] of Object.entries(rawPicks)) {
      if (!oldId) continue;
      const nid = workMap.get(oldId);
      if (!nid) continue;
      const target = works.find((w) => w.id === nid);
      if (target && target.jobId === k) remappedPicks[k] = nid;
    }
    if (Object.keys(remappedPicks).length > 0) {
      village.traces = {
        ...(typeof village.traces.updatedAt === 'number' ? { updatedAt: village.traces.updatedAt } : {}),
        picks: remappedPicks as Record<string, string>,
      } as typeof village.traces;
    } else {
      delete village.traces;
    }
  }
  // v2.4 — 주인공의 집: 벽 액자 displayWorkIds 를 새 작품 ID로 옮기고, 게시판 핀은 남아 있는 추억 카드만 남긴다
  if (village.home) {
    const remappedHome = remapHomeWorkIds(JSON.parse(JSON.stringify(village.home)), workMap, newVillageId);
    if (remappedHome) {
      if (Array.isArray(remappedHome.pinMemoryIds)) {
        const memIds = new Set((village.memoryBook ?? []).map((e) => e.id));
        remappedHome.pinMemoryIds = remappedHome.pinMemoryIds.filter((id) => memIds.has(id)).slice(0, HOME_PIN_SLOTS);
      }
      village.home = remappedHome;
    } else {
      delete village.home;
    }
  }
  // v3.0 — 한 컷 추억첩: 토큰은 그대로, 참여 작품 참조(workId)만 새 작품 ID로 옮긴다(없는 작품 → null, 토큰으로 그린다)
  if (village.tableaux !== undefined) {
    const rawTabs = Array.isArray(village.tableaux) ? village.tableaux : [];
    const cleaned = rawTabs
      .map((t) => {
        const s = sanitizeTableau(t);
        if (!s) return null;
        return {
          ...s,
          participants: s.participants.map((p) => (p.workId ? { ...p, workId: workMap.get(p.workId) ?? null } : p)),
        };
      })
      .filter((t): t is NonNullable<typeof t> => !!t)
      .slice(-MAX_TABLEAUX);
    if (cleaned.length > 0) village.tableaux = cleaned;
    else delete village.tableaux;
  }
  // 광장 무대는 그날 하루만 유효 — 가져온 백업의 연출은 그대로 두되 모양·한 컷 참조만 정리한다
  if (village.plazaStage !== undefined) {
    const st = sanitizePlazaStage(village.plazaStage);
    const tabIds = new Set((village.tableaux ?? []).map((t) => t.id));
    if (st && tabIds.has(st.tableauId)) village.plazaStage = st;
    else delete village.plazaStage;
  }
  if (village.guestStamps) {
    const remappedStamps: Record<string, GuestStamp> = {};
    for (const [gid, st] of Object.entries(village.guestStamps)) {
      if (!st || typeof st !== 'object') continue;
      remappedStamps[gid] = {
        ...st,
        stamps: Math.max(0, Math.min(3, Math.floor(Number(st.stamps) || 0))),
        visits: Math.max(0, Math.floor(Number(st.visits) || 0)),
        lastWorkId: st.lastWorkId ? workMap.get(st.lastWorkId) ?? null : null,
        introducedGuestId: st.introducedGuestId ?? null,
      };
    }
    village.guestStamps = remappedStamps;
  }
  if (village.villageEvents) {
    const ev = village.villageEvents;
    village.villageEvents = {
      ...ev,
      events: (ev.events ?? []).map((e) => ({
        ...e,
        steps: (e.steps ?? []).map((s) => (s.workId ? { ...s, workId: workMap.get(s.workId) ?? null } : s)),
      })),
    };
  }
  // v2.2 — 생활 이야기의 작품 참조도 새 ID로 옮긴다(작품을 지워도 이야기는 토큰으로 남는다)
  if (village.lifeStories) {
    const ls = village.lifeStories;
    village.lifeStories = {
      ...ls,
      stories: (Array.isArray(ls.stories) ? ls.stories : []).map((s) => ({
        ...s,
        fromWorkId: s.fromWorkId ? workMap.get(s.fromWorkId) ?? null : s.fromWorkId ?? null,
        steps: (s.steps ?? []).map((st) => (st.workId ? { ...st, workId: workMap.get(st.workId) ?? null } : st)),
      })),
      series: Array.isArray(ls.series) ? ls.series : undefined,
    };
    if (village.lifeStories.series === undefined) delete village.lifeStories.series;
  }
  if (village.dayActions !== undefined && (typeof village.dayActions !== 'number' || !Number.isFinite(village.dayActions))) delete village.dayActions;
  if (village.dayPhase !== undefined && village.dayPhase !== 'morning' && village.dayPhase !== 'afternoon' && village.dayPhase !== 'evening') delete village.dayPhase;

  // 배치 ID를 새로 만들면서 옛 ID → 새 ID 대응표를 만든다 — 탁자 위 소품의 hostPlacementId 도 새 받침 가구 ID로 바꾼다
  const placementIdMap = new Map<string, string>();
  b.data.placements.forEach((p, i) => {
    placementIdMap.set(p.placementId, `pl-${prefix}${i}-${p.placementId.replace(/[^a-zA-Z0-9]/g, '').slice(-8)}`);
  });
  const placements: Placement[] = b.data.placements.map((p, i) => {
    const next: Placement = {
      ...p,
      placementId: placementIdMap.get(p.placementId) ?? `pl-${prefix}${i}`,
      villageId: newVillageId,
      buildingId: buildingMap.get(p.buildingId) ?? buildings[0]?.id ?? '',
      workId: p.workId ? workMap.get(p.workId) ?? null : null,
      itemId: p.itemId && ITEM_BY_ID[p.itemId] ? p.itemId : null,
    };
    if (p.hostPlacementId !== undefined) {
      const mapped = placementIdMap.get(p.hostPlacementId);
      if (mapped) next.hostPlacementId = mapped;
      else delete next.hostPlacementId;
    }
    if (next.surfaceId !== 'table') {
      delete next.hostPlacementId;
      delete next.tabletopSlot;
    }
    return next;
  });

  const jobProgress: JobProgress[] = b.data.jobProgress.map((jp) => ({
    ...jp,
    id: `jp-${prefix}${jp.jobId}`,
    villageId: newVillageId,
    unlockedRecipes: [...jp.unlockedRecipes],
    unlockedTools: [...jp.unlockedTools],
  }));

  const itemUnlocks: ItemUnlock[] = b.data.itemUnlocks
    .filter((u) => ITEM_BY_ID[u.itemId])
    .map((u) => ({ ...u, id: `u-${prefix}${u.itemId}`, villageId: newVillageId }));

  // 기본 해금(및 기본 방 배치 가구)은 항상 보장
  for (const id of STARTER_UNLOCK_ITEM_IDS) {
    if (!itemUnlocks.some((u) => u.itemId === id)) {
      itemUnlocks.push({ id: `u-${prefix}${id}`, villageId: newVillageId, itemId: id, unlockedAt: now, source: 'default' });
    }
  }

  const missions: Mission[] = b.data.missions.map((m, i) => ({
    ...m,
    id: `m-${prefix}${i}-${m.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8)}`,
    villageId: newVillageId,
    concreteConditions: m.concreteConditions.map((c) => ({ ...c })),
    reward: { ...m.reward },
  }));

  const settings: Settings = {
    ...b.settings,
    id: `settings-s${targetSlotId}`,
    slotId: targetSlotId,
    tutorialState: [...b.settings.tutorialState],
  };

  const slot: SaveSlot = {
    slotId: targetSlotId,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    villageId: newVillageId,
    lastCheckpoint: { screen: b.slot.lastCheckpoint.screen || 'village', savedAt: now },
    // 다른 마을을 덮어써 가져온 것이므로 새 마을 인스턴스로 취급한다(이전 탭은 충돌로 차단)
    villageInstanceId: newVillageInstanceId(now),
  };

  const imported: GameData = { slot, village, residents, jobProgress, itemUnlocks, buildings, placements, works, missions, settings };
  // 긴 주문 기록은 최근 것만 남기되 누적 수·개별 완료 수는 orderCounts 로 보존된다
  return compactMissions(migrateGameData(imported, now));
}

// ── 무결성 자가 점검 (테스트·디버그용) ─────────────────────

export function checkInvariants(data: GameData): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(data.village.coins) || data.village.coins < 0) issues.push('코인이 음수이거나 정수가 아니에요');
  for (const jp of data.jobProgress) {
    if (jp.xp < 0) issues.push('XP가 음수예요');
    if (jp.level !== levelFromXp(jp.xp)) issues.push(`레벨과 XP가 맞지 않아요 (${jp.jobId})`);
  }
  const ids = new Set<string>();
  for (const m of data.missions) {
    if (ids.has('m:' + m.id)) issues.push('미션 ID 중복');
    ids.add('m:' + m.id);
    if (m.status === 'completed' && typeof m.completedAt !== 'number') issues.push('완료 미션 시각 누락');
  }
  const workIds = new Set(data.works.map((w) => w.id));
  if (workIds.size !== data.works.length) issues.push('작품 ID 중복');
  for (const p of data.placements) {
    if (p.itemId && !data.itemUnlocks.some((u) => u.itemId === p.itemId)) issues.push('해금 안 된 아이템이 배치돼 있어요');
    if (p.itemId && !ITEM_BY_ID[p.itemId]) issues.push('없는 아이템이 배치돼 있어요');
    if (p.workId && !workIds.has(p.workId)) issues.push('없는 작품을 가리키는 배치가 있어요');
  }
  if (data.works.length > MAX_WORKS_PER_VILLAGE) issues.push('작품 한도 초과');
  for (const b of data.buildings) {
    const disp = b.displayedWorkIds ?? [];
    if (disp.length > MAX_DISPLAYED_WORKS) issues.push('진열장 작품 한도 초과');
    if (new Set(disp).size !== disp.length) issues.push('진열장 작품 중복');
    for (const wid of disp) {
      if (!workIds.has(wid)) issues.push('진열장이 없는 작품을 가리켜요');
    }
    if (b.customName !== undefined && (typeof b.customName !== 'string' || b.customName.length < 1 || b.customName.length > 24)) issues.push('가게 이름이 잘못됐어요');
    if (b.playerPos && (!Number.isInteger(b.playerPos.col) || !Number.isInteger(b.playerPos.row))) issues.push('캐릭터 위치가 잘못됐어요');
  }
  // 부지: 건물이 서 있는 부지가 겹치면 안 되고, plotAssignments 는 건물 위치와 같아야 한다
  const seenPlots = new Set<string>();
  for (const b of data.buildings) {
    if (seenPlots.has(b.plotId)) issues.push(`부지가 겹쳐요 (${b.plotId})`);
    seenPlots.add(b.plotId);
  }
  if (!samePlotAssignments(syncPlotAssignments(data.buildings), data.village.plotAssignments)) {
    issues.push('부지 배정표가 건물 위치와 달라요');
  }
  if (new Set(data.buildings.map((b) => b.jobId)).size !== data.buildings.length) {
    issues.push('같은 직업의 가게가 두 개 있어요');
  }
  if (data.village.startMode === 'empty' && data.buildings.length > GROWABLE_JOB_IDS.length) {
    issues.push('가게가 너무 많아요');
  }
  if (data.village.startMode === 'empty') {
    const builtJobs = new Set(data.buildings.map((b) => b.jobId));
    for (const r of data.residents) {
      if (!r.isGuide && r.jobId && !builtJobs.has(r.jobId)) issues.push('가게 없는 주민이 있어요');
    }
  }
  for (const w of data.works) {
    if (w.giftedTo && !data.residents.some((r) => r.id === w.giftedTo)) issues.push('선물한 주민이 없어요');
    const kind = (w.payload as { kind?: string }).kind;
    if (['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'].includes(w.jobId) && kind !== w.jobId) issues.push('작품 종류가 직업과 맞지 않아요');
  }
  // v3 3+4단계 선택 필드 — 있을 때만 검사해 기존 세이브를 막지 않는다
  const plaza = data.village.plazaDisplay;
  if (plaza !== undefined) {
    if (!Array.isArray(plaza)) issues.push('광장 전시 목록이 잘못됐어요');
    else {
      if (plaza.length > 3) issues.push('광장 전시 한도 초과');
      if (new Set(plaza).size !== plaza.length) issues.push('광장 전시 작품 중복');
      for (const wid of plaza) if (!workIds.has(wid)) issues.push('광장 전시가 없는 작품을 가리켜요');
    }
  }
  for (const r of data.residents) {
    if (r.wornWorkId) {
      const w = data.works.find((x) => x.id === r.wornWorkId);
      if (!w) issues.push('착용 옷이 없는 작품을 가리켜요');
      else if (w.jobId !== 'fashion') issues.push('착용 옷이 부티크 옷이 아니에요');
    }
  }
  // v2.3 — 마을 흔적은 있을 때만 검사한다 (고정한 작품이 살아 있는 같은 직업 작품인지)
  if (data.village.traces !== undefined) {
    const traceErr = validateTraces(data.village.traces);
    if (traceErr) issues.push('마을 흔적 정보가 잘못됐어요');
    else {
      const picks = data.village.traces?.picks ?? {};
      if (Object.keys(picks).length > TRACE_KINDS.length) issues.push('마을 흔적 고정이 너무 많아요');
      for (const [k, wid] of Object.entries(picks)) {
        if (typeof wid !== 'string' || !workIds.has(wid)) issues.push('마을 흔적이 없는 작품을 가리켜요');
        else {
          const w = data.works.find((x) => x.id === wid);
          if (w && w.jobId !== k) issues.push('마을 흔적 직업이 작품과 달라요');
        }
      }
    }
  }
  for (const [gid, st] of Object.entries(data.village.guestStamps ?? {})) {
    if (!st || typeof st.stamps !== 'number' || st.stamps < 0 || st.stamps > 3) issues.push(`단골 도장값이 잘못됐어요 (${gid})`);
  }
  // v3 5단계: 추억첩·마을 성장 단계 — 있을 때만 검사해 기존 세이브를 막지 않는다
  if (data.village.memoryBook !== undefined) {
    if (!Array.isArray(data.village.memoryBook)) issues.push('마을 추억첩이 잘못됐어요');
    else {
      if (data.village.memoryBook.length > 60) issues.push('마을 추억첩 카드가 너무 많아요');
      const memIds = new Set<string>();
      for (const e of data.village.memoryBook) {
        if (!e || typeof e.id !== 'string' || !e.id) {
          issues.push('마을 추억첩 카드 ID가 잘못됐어요');
          continue;
        }
        if (memIds.has(e.id)) issues.push('마을 추억첩 카드 ID 중복');
        memIds.add(e.id);
        if (typeof e.title !== 'string' || typeof e.summary !== 'string') issues.push('마을 추억첩 카드 내용이 잘못됐어요');
      }
    }
  }
  if (data.village.growthLevel !== undefined) {
    const gl = data.village.growthLevel;
    if (typeof gl !== 'number' || !Number.isInteger(gl) || gl < 1 || gl > MAX_GROWTH_LEVEL) issues.push('마을 성장 단계가 잘못됐어요');
  }
  const vev = data.village.villageEvents;
  if (vev !== undefined) {
    if (!Array.isArray(vev.events)) issues.push('마을 소식 목록이 잘못됐어요');
    else {
      const seenEv = new Set<string>();
      for (const e of vev.events) {
        if (!e || typeof e.eventId !== 'string') {
          issues.push('마을 소식 ID가 잘못됐어요');
          continue;
        }
        if (seenEv.has(e.eventId)) issues.push('마을 소식 ID 중복');
        seenEv.add(e.eventId);
        if (!Array.isArray(e.steps) || e.steps.length === 0) issues.push('마을 소식 단계가 비었어요');
        else if (e.step < 0 || e.step > e.steps.length) issues.push('마을 소식 진행 단계가 잘못됐어요');
        if (e.status === 'active' && e.step >= e.steps.length) issues.push('활성 소식이 이미 끝나 있어요');
        if (e.status === 'done' && e.step < e.steps.length) issues.push('완료 소식의 단계가 남아 있어요');
        for (const s of e.steps ?? []) {
          if (s.workId && !workIds.has(s.workId)) issues.push('마을 소식이 없는 작품을 가리켜요');
        }
      }
      const activeMain = vev.events.filter((e) => e.status === 'active' && e.scope === 'main').length;
      if (activeMain > 1) issues.push('활성 메인 소식이 너무 많아요');
      const activeSurprise = vev.events.filter((e) => e.status === 'active' && e.scope === 'surprise').length;
      if (activeSurprise > 2) issues.push('활성 깜짝 손님이 너무 많아요');
    }
  }
  // v2.2 — 하루 시간대·생활 이야기 선택 필드(있을 때만 검사해 기존 세이브를 막지 않는다)
  if (data.village.dayActions !== undefined && (!Number.isInteger(data.village.dayActions) || data.village.dayActions < 0)) issues.push('오늘의 활동 횟수가 잘못됐어요');
  if (data.village.dayPhase !== undefined && data.village.dayPhase !== 'morning' && data.village.dayPhase !== 'afternoon' && data.village.dayPhase !== 'evening') issues.push('하루 시간대가 잘못됐어요');
  const ls = data.village.lifeStories;
  if (ls !== undefined) {
    if (!Array.isArray(ls.stories)) issues.push('생활 이야기 목록이 잘못됐어요');
    else {
      if (ls.stories.length > 24) issues.push('생활 이야기가 너무 많아요');
      const seen = new Set<string>();
      const validStages = new Set(['prologue', 'offer', 'active', 'done', 'dropped']);
      for (const s of ls.stories) {
        if (!s || typeof s.id !== 'string' || !s.id) {
          issues.push('생활 이야기 ID가 잘못됐어요');
          continue;
        }
        if (seen.has(s.id)) issues.push('생활 이야기 ID 중복');
        seen.add(s.id);
        if (!validStages.has(s.stage)) issues.push('생활 이야기 단계가 잘못됐어요');
        if (!s.afterglow || typeof s.afterglow.memoryLine !== 'string') issues.push('생활 이야기 여운이 잘못됐어요');
        for (const st of s.steps ?? []) {
          if (st.workId && !workIds.has(st.workId)) issues.push('생활 이야기가 없는 작품을 가리켜요');
        }
        if (s.fromWorkId && !workIds.has(s.fromWorkId)) issues.push('생활 이야기가 없는 작품에서 시작됐어요');
      }
      const activeStories = ls.stories.filter((s) => s.stage === 'active').length;
      if (activeStories > 1) issues.push('진행 중인 생활 부탁이 너무 많아요');
    }
    if (ls.series !== undefined && !Array.isArray(ls.series)) issues.push('연작 목록이 잘못됐어요');
  }
  // v3.0 — 한 컷 추억첩·광장 무대(있을 때만 검사해 기존 세이브를 막지 않는다)
  const tabList = data.village.tableaux;
  if (tabList !== undefined) {
    const tabErr = validateTableaux(tabList);
    if (tabErr) issues.push('한 컷 추억첩 정보가 잘못됐어요');
    else {
      if (tabList.length > MAX_TABLEAUX) issues.push('한 컷 추억첩이 너무 많아요');
      const tids = new Set<string>();
      for (const t of tabList) {
        if (tids.has(t.id)) issues.push('한 컷 ID 중복');
        tids.add(t.id);
        if (!Array.isArray(t.participants) || t.participants.length === 0) issues.push('한 컷에 참여한 가게가 없어요');
        for (const p of t.participants ?? []) {
          if (p.workId && !workIds.has(p.workId)) issues.push('한 컷이 없는 작품을 가리켜요');
        }
      }
      for (const e of data.village.memoryBook ?? []) {
        if (e.tableauId && !tids.has(e.tableauId)) issues.push('추억 카드가 없는 한 컷을 가리켜요');
      }
    }
  }
  // 광장 무대는 한 컷 추억첩이 있을 때만 가리킬 수 있다(있을 때만 검사)
  const stageNow = data.village.plazaStage;
  if (stageNow !== undefined && stageNow !== null) {
    const stageErr = validatePlazaStage(stageNow);
    if (stageErr) issues.push('광장 무대 정보가 잘못됐어요');
    else if (!new Set((tabList ?? []).map((t) => t.id)).has(stageNow.tableauId)) issues.push('광장 무대가 없는 한 컷을 가리켜요');
  }
  // v2.4 — 주인공의 집(있을 때만 검사해 기존 세이브를 막지 않는다)
  const hm = data.village.home;
  if (hm !== undefined) {
    const homeErr = validateHome(hm);
    if (homeErr) issues.push('주인공의 집 정보가 잘못됐어요');
    else {
      if (hm.placements.length > HOME_MAX_PLACEMENTS) issues.push('집 가구 배치가 너무 많아요');
      const homePids = new Set<string>();
      for (const p of hm.placements) {
        if (homePids.has(p.placementId)) issues.push('집 가구 배치 ID 중복');
        homePids.add(p.placementId);
        if (p.buildingId !== HOME_ID) issues.push('집 가구 배치의 집 ID가 잘못됐어요');
        if (p.itemId && !ITEM_BY_ID[p.itemId]) issues.push('없는 아이템이 집에 배치돼 있어요');
        if (p.workId && !workIds.has(p.workId)) issues.push('없는 작품을 가리키는 집 배치가 있어요');
      }
      if ((hm.displayWorkIds ?? []).length > HOME_WORK_SLOTS) issues.push('집 벽 액자 한도 초과');
      if (new Set(hm.displayWorkIds ?? []).size !== (hm.displayWorkIds ?? []).length) issues.push('집 벽 액자 작품 중복');
      for (const wid of hm.displayWorkIds ?? []) if (!workIds.has(wid)) issues.push('집 벽 액자가 없는 작품을 가리켜요');
      if ((hm.pinMemoryIds ?? []).length > HOME_PIN_SLOTS) issues.push('집 게시판 한도 초과');
      const memIds = new Set((data.village.memoryBook ?? []).map((e) => e.id));
      for (const id of hm.pinMemoryIds ?? []) if (!memIds.has(id)) issues.push('집 게시판이 없는 추억 카드를 가리켜요');
      if ((hm.diaries ?? []).length > HOME_DIARY_KEEP) issues.push('밤 일기가 너무 많아요');
      const diaryIds = new Set<string>();
      for (const d of hm.diaries ?? []) {
        if (diaryIds.has(d.id)) issues.push('밤 일기 ID 중복');
        diaryIds.add(d.id);
      }
    }
  }
  return issues;
}
