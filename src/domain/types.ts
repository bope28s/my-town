/**
 * 『나만의 마을』 데이터 모델 — GDD v1.0 §9.2 기준
 * 모든 저장 레코드는 순수 JSON 직렬화 가능한 구조만 사용한다.
 */

export const SCHEMA_VERSION = 1;
export const CATALOG_VERSION = 'catalog-1';
export const START_COINS = 150;
export const XP_THRESHOLDS = [0, 60, 160, 300, 480] as const; // Lv.1~5 누적 XP
export const MAX_WORKS_PER_VILLAGE = 200;
export const MAX_PLACEMENTS_PER_BUILDING = 100;

export type SlotId = 1 | 2 | 3;
export type JobId =
  | 'baker'
  | 'florist'
  | 'vet'
  | 'fashion'
  | 'farmer'
  | 'artist'
  | 'composer'
  | 'firefighter'
  | 'teacher'
  | 'hotelier';

export type EngineId = 'A' | 'B' | 'C' | 'D';
export type SurfaceId = 'floor' | 'wall' | 'table';
export type ItemCategory = 'equipment' | 'furniture' | 'rug' | 'decor' | 'plant' | 'wallpaper' | 'floor';
export type LayerId = 'wall' | 'ground' | 'object';
export type Rotation = 0 | 90 | 180 | 270;

export interface SaveSlot {
  slotId: SlotId;
  schemaVersion: number;
  updatedAt: number;
  villageId: string;
  lastCheckpoint: { screen: string; savedAt: number };
}

export interface Village {
  id: string;
  slotId: SlotId;
  name: string;
  day: number;
  coins: number;
  tier: number;
  chapter: number;
  unlockedJobs: JobId[];
  plotAssignments: Record<string, JobId | null>;
  facilities: string[];
  completedEvents: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ResidentAppearance {
  skin: string;
  hairStyle: 'bob' | 'short' | 'ponytail' | 'bun' | 'cap';
  hairColor: string;
  outfitStyle: 'dress' | 'overalls' | 'tee' | 'hoodie';
  outfitColor: string;
}

export interface Resident {
  id: string;
  villageId: string;
  name: string;
  jobId: JobId | null;
  appearance: ResidentAppearance;
  outfitRefs: string[];
  personality: string;
  preferences: { color: string; food: string; hobby: string };
  fictionalBirthday: string;
  petRef: string | null;
  isGuide: boolean;
  guideColor?: string;
}

export interface JobProgress {
  id: string;
  villageId: string;
  jobId: JobId;
  level: number;
  xp: number;
  unlockedRecipes: string[];
  unlockedTools: string[];
  promotionStatus: 'idle' | 'available' | 'done';
}

export interface ItemDefinition {
  id: string;
  category: ItemCategory;
  spriteRef: string;
  name: string;
  variants: string[];
  allowedSurfaces: SurfaceId[];
  size: { w: number; h: number };
  unlockRule: 'default' | 'shop';
  cost: number;
  jobRestriction: JobId | null;
  /** 표시·배치 보조 속성 (GDD 9.2 필수 필드 위에 확장) */
  layer: LayerId;
  rotatable: boolean;
  blocks: boolean;
  description: string;
  catalogVersion: string;
}

export interface ItemUnlock {
  id: string;
  villageId: string;
  itemId: string;
  unlockedAt: number;
  source: 'default' | 'purchase' | 'reward';
}

export interface Building {
  id: string;
  villageId: string;
  jobId: JobId;
  plotId: string;
  expansionTier: number;
  facade: { wallColor: string; roofColor: string; signText: string; awningColor: string };
  interiorLayout: { wallpaper: string; floor: string; roomW: number; roomH: number };
  savedPresets: Array<{ name: string; placements: Placement[] }>;
}

export interface Placement {
  placementId: string;
  villageId: string;
  buildingId: string;
  itemId: string | null;
  workId: string | null;
  x: number;
  y: number;
  rotation: Rotation;
  variant: string;
  surfaceId: SurfaceId;
}

export interface BakerToppingPlacement {
  id: string;
  x: number; // -1..1 (작품 중심 기준 정규화 좌표)
  y: number;
  rot: number;
}

export interface BakerWorkPayload {
  kind: 'baker';
  shape: BakerShapeId;
  doughColor: string;
  bake: BakeLevel;
  bakeMeter: number;
  cream: string | null;
  toppings: BakerToppingPlacement[];
}

export type BakerShapeId = 'cookie' | 'star' | 'heart' | 'toast';
export type BakeLevel = 'soft' | 'perfect' | 'toasty';

export interface Work {
  id: string;
  villageId: string;
  jobId: JobId;
  type: string;
  title: string;
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export type MissionType = 'normal' | 'special' | 'request' | 'promotion';
export type MissionStatus = 'open' | 'completed' | 'expired';

export interface MissionCondition {
  key: string;
  label: string;
  icon: string;
  value: string | number | boolean;
  /** 조건을 채우는 방법을 아이 눈높이로 알려 주는 한 줄 */
  hint: string;
}

export interface Mission {
  id: string;
  villageId: string;
  type: MissionType;
  jobId: JobId;
  templateId: string;
  concreteConditions: MissionCondition[];
  progress: number;
  status: MissionStatus;
  reward: { coins: number; xp: number };
  day: number;
  completedAt?: number;
  orderTitle: string;
  orderIcon: string;
  fromName: string;
}

export interface Settings {
  id: string;
  slotId: SlotId;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  reducedMotion: boolean;
  tutorialState: string[];
}

export interface BackupFile {
  format: 'my-town-backup';
  schemaVersion: number;
  catalogVersion: string;
  exportedAt: string;
  slotId: SlotId;
  slot: SaveSlot;
  data: {
    village: Village;
    residents: Resident[];
    jobProgress: JobProgress[];
    itemUnlocks: ItemUnlock[];
    buildings: Building[];
    placements: Placement[];
    works: Work[];
    missions: Mission[];
  };
  settings: Settings;
}

export interface GameData {
  slot: SaveSlot;
  village: Village;
  residents: Resident[];
  jobProgress: JobProgress[];
  itemUnlocks: ItemUnlock[];
  buildings: Building[];
  placements: Placement[];
  works: Work[];
  missions: Mission[];
  settings: Settings;
}

export interface SlotSummary {
  slotId: SlotId;
  exists: boolean;
  villageName: string;
  residentName: string;
  day: number;
  coins: number;
  tier: number;
  workCount: number;
  updatedAt: number;
  jobId: JobId | null;
}

export interface OrderCheck {
  key: string;
  label: string;
  icon: string;
  met: boolean;
  hint: string;
}

export interface RewardResult {
  ok: boolean;
  reason?: 'already_completed' | 'conditions_not_met' | 'mission_not_found' | 'not_open' | 'works_limit';
  checks: OrderCheck[];
  coinsGained: number;
  xpGained: number;
  leveledUp: boolean;
  newLevel: number;
  workId?: string;
}
