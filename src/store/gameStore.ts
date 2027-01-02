import { create } from 'zustand';
import { SENTENCE_RANK, isUrgentSentence, toastDurationFor, type SentencePriority } from '../domain/v13';
import type {
  AnyWorkPayload,
  GameData,
  JobId,
  Mission,
  Placement,
  ResidentAppearance,
  RewardResult,
  Rotation,
  SlotId,
  SlotSummary,
  SurfaceId,
} from '../domain/types';
import {
  addPlacement as domAddPlacement,
  applyFreeWork,
  applyMissionCompletion,
  applyTheme,
  createFreeVillage,
  deleteWork as domDeleteWork,
  makeJobMissionFromTemplate,
  movePlacement as domMovePlacement,
  removePlacement as domRemovePlacement,
  renameWork as domRenameWork,
  resetLayout as domResetLayout,
  rotatePlacement as domRotatePlacement,
  unlockItem as domUnlockItem,
  renameShop as domRenameShop,
  updateProtagonistProfile as domUpdateProtagonistProfile,
  displayWorkInCase as domDisplayWork,
  removeDisplayedWork as domRemoveDisplayedWork,
  giftWorkToResident as domGiftWork,
  moveBuildingToPlot,
  buildShopOnPlot,
  shopGrowthInfo,
  getShopName,
  canPlayerStandAt,
  setCheckpoint,
  checkInvariants,
  hasShopForJob,
  primaryShopJobId,
  completedOrderCount,
  newAttemptWorkId,
  type GiftResult,
} from '../domain/logic';
import {
  deleteSlot as repoDeleteSlot,
  exportBackupText,
  importBackupText,
  isSlotConflictError,
  listSlotSummaries,
  loadGame,
  saveGame,
  type DeleteSlotResult,
  type SlotExpectation,
} from '../db/repository';
import { buildBackup, buildCompactBackupForExport } from '../domain/logic';
import { homeJobIdOf, protagonistOf } from '../domain/firstJob';
import { addTabletopPlacement as domAddTabletopPlacement, moveTabletopPlacement as domMoveTabletopPlacement } from '../domain/tabletop';
import { getDb } from '../db/db';
import { BAKER_ORDER_POOL, FIRST_BAKER_ORDER } from '../data/baker';
import { FLORIST_ORDER_POOL, FIRST_FLORIST_ORDER } from '../data/florist';
import { VET_ORDER_POOL, FIRST_VET_ORDER } from '../data/vet';
import { FASHION_ORDER_POOL, FIRST_FASHION_ORDER } from '../data/fashion';
import { ARTIST_ORDER_POOL, FIRST_ARTIST_ORDER, isArtistOrderFulfillable } from '../data/artist';
import { FARMER_ORDER_POOL, FIRST_FARMER_ORDER } from '../data/farmer';
import { COMPOSER_ORDER_POOL, FIRST_COMPOSER_ORDER } from '../data/composer';
import { STARGAZER_ORDER_POOL, FIRST_STARGAZER_ORDER } from '../data/stargazer';
import { TEACHER_ORDER_POOL, FIRST_TEACHER_ORDER } from '../data/teacher';
import { HOTELIER_ORDER_POOL, FIRST_HOTELIER_ORDER, isHotelierOrderFulfillable } from '../data/hotelier';
import { isOpenJob } from '../data/jobs';
import { josa } from '../domain/josa';
import { defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../domain/jobOutfit';
import { crewPresetFor } from '../domain/crewPreset';
import { GROWTH_LEVELS, growthLevelOf } from '../domain/villageGrowth';
import { updateMemoryEntry as domUpdateMemoryEntry } from '../domain/villageMemory';
import { sound, type MusicTheme } from '../audio/sound';
import {
  acceptEventQuest,
  advanceEventsForWork,
  completeFinaleEvent,
  ensureVillageEvents,
  inviteGuestToday,
  reportEventQuest,
  joinEventWithWork as domJoinEventWithWork,
  restartTodayEvents,
  skipTodayEvents,
  togglePlazaDisplay,
  wearWork as domWearWork,
  type EventCompletion,
} from '../domain/villageEvents';
import { bumpDayPhase, forceEvening, resetDayPhase } from '../domain/dayPhase';
import { applyHomeThemeItem as domApplyHomeTheme, homeStateOf, toggleHomePin as domToggleHomePin, toggleHomeWork as domToggleHomeWork, withHome } from '../domain/home';
import { buildNightDiary, endDayInHomeDomain } from '../domain/nightDiary';
import {
  acceptLifeStory,
  advanceLifeStoryForWork,
  advanceSeries,
  contributeSeriesForWork,
  declineLifeStory,
  giftLifeStory,
  maybeOpenSeriesFinale,
  morningAfterNight,
  offerLifeStory,
  triggerAfterShopVisit,
  triggerAfterWork,
} from '../domain/lifeStories';
import { clearPlazaStageForNewDay } from '../domain/tableaux';
import { dailyTalkFor, type DailyTalk } from '../domain/crewMemory';
import type { LifeStory, NightDiaryEntry } from '../domain/types';

export type Screen = 'title' | 'create-village' | 'create-resident' | 'village' | 'home' | 'interior' | 'baker' | 'florist' | 'vet' | 'fashion' | 'artist' | 'farmer' | 'composer' | 'stargazer' | 'teacher' | 'hotelier' | 'album';

/** v2.2 — 생활 이야기 장면 카드(발단·여운) 한 장 */
export interface StoryScene {
  kind: 'prologue' | 'afterglow';
  story: LifeStory;
}
export type ModalId = 'settings' | 'shop' | 'today' | 'help' | 'build' | 'news' | 'notebook' | null;

export interface ToastMsg {
  id: number;
  text: string;
  icon?: string;
  tone?: 'good' | 'info' | 'soft';
  /** v1.3 단일 문장 우선순위 — urgent(수동 닫기까지) > direct(2.5초) > hint(3.8초) > ambient(3.5초) */
  kind?: SentencePriority;
  /** 자동으로 사라지지 않고 사용자가 닫을 때까지 유지 */
  sticky?: boolean;
}

export interface CreationDraft {
  slotId: SlotId;
  villageName: string;
  jobId: JobId;
  residentName: string;
  appearance: ResidentAppearance;
  /** 빵집(가게) 이름 — 비우면 기본값 '달콤 베이커리' */
  shopName?: string;
  /** 새 마을 시작 시 첫 가게를 지을 빈터(p1~p10) */
  plotId?: string;
  /** 'new-village' = 새 마을의 첫 가게·내 주민 만들기 / 'new-shop' = 빈터에 지는 새 가게·새 주민 만들기
   *  / 'edit-protagonist' = 주인공 상시 꾸미기(이름·외형만 바꾸고 직업은 그대로) */
  mode?: 'new-village' | 'new-shop' | 'edit-protagonist';
  /** 주인공 꾸미기를 마치고 돌아갈 화면 */
  returnScreen?: 'village' | 'interior';
  /** 직업 없는 '마을 주인공'을 꾸미는 중인지 (v3 5단계 — 이름표를 직업 대신 '마을 주인공'으로 보여 준다) */
  freeHero?: boolean;
}

export interface GrowthCelebration {
  level: number;
  title: string;
  description: string;
}

export interface BakerSession {
  mode: 'order' | 'free';
  missionId: string | null;
  seedWorkId: string | null;
  /** 같은 주문 저장 시도(충돌 뒤 재시도 포함)에 고정으로 쓰는 작품 ID — 실제로 커밋됐는지 대조할 때 쓴다 */
  attemptWorkId?: string | null;
  /** 이 작업 세션이 시작된 마을 인스턴스 — 다른 탭에서 슬롯을 지우고 새 마을을 만들어도 옛 작품·보상이 새 마을에 섞이지 않게 대조한다(P0) */
  villageInstanceId?: string | null;
}

/** 화면을 잠깐 벗어나도(앨범·설정 왕복) 만들던 작품이 사라지지 않도록 메모리에만 보관하는 작업 초안 */
export interface ActivityDraft {
  key: string;
  jobId: JobId;
  data: Record<string, unknown>;
  updatedAt: number;
}

/** 같은 주문(세션)의 작업 초안을 찾는 키 — 직업·모드·주문·다시꾸미기 원본으로 결정된다 */
export function activityDraftKey(jobId: JobId, session: BakerSession | null): string | null {
  if (!session) return null;
  return `${jobId}|${session.mode}|${session.missionId ?? 'free'}|${session.seedWorkId ?? ''}`;
}

export interface GameStore {
  booted: boolean;
  dbError: string | null;
  screen: Screen;
  modal: ModalId;
  slots: SlotSummary[];
  data: GameData | null;
  draft: CreationDraft | null;
  toast: ToastMsg | null;
  selectedPlacementId: string | null;
  activeJobId: JobId;
  baker: BakerSession | null;
  activityDrafts: Record<string, ActivityDraft>;
  setActivityDraft: (key: string, jobId: JobId, data: Record<string, unknown>) => void;
  clearActivityDraft: (key: string | null) => void;
  clearActivityDrafts: () => void;
  lastReward: RewardResult | null;
  /** v3 4단계: 방금 완료한 마을 소식 이벤트 축하 카드 (확인하면 닫힌다) */
  eventCelebration: EventCompletion | null;
  dismissEventCelebration: () => void;
  /** v3.0: 지금 열어 본 ‘그날의 한 컷’ id — TableauScene 모달이 읽는다 */
  tableauViewId: string | null;
  openTableau: (id: string) => void;
  closeTableau: () => void;
  /** v2.2(축 6): 서사형 생활 사건 장면 카드 큐 — 발단(prologue)·여운(afterglow). 확인하면 앞에서부터 닫힌다 */
  storyQueue: StoryScene[];
  dismissStoryScene: () => void;
  /** v2.2: 이야기 [응, 해 볼게] — offer → active (부탁 없는 사건 'join'은 바로 여운) */
  acceptStory: (storyId: string) => Promise<boolean>;
  /** v2.2: 이야기 [다음에] — offer → dropped */
  declineStory: (storyId: string) => Promise<void>;
  /** v2.2: [이미 만든 작품 선물하기] — offer('gift') → 기존 작품 선물 + 바로 여운 */
  giftStory: (storyId: string, workId: string) => Promise<{ ok: boolean; reason?: string }>;
  /** v2.2: 발단만 본 이야기를 동기(offer)로 연다 — 말을 걸었을 때 */
  openStoryOffer: (storyId: string) => Promise<void>;
  /** v2.2: 주민에게 말 걸기 — 일상 대화(무제한 · 저장 없음 · 자동 사건 카운트 밖) */
  talkToCrew: (jobId: JobId | null, turn?: number) => DailyTalk | null;
  /** v2.2: 새 마을 오프닝 2줄 인사를 봤다고 표시 */
  dismissOpening: () => Promise<void>;
  /** v3 5단계: 마을 성장 단계가 오른 축하 알림 (확인하면 닫힌다) */
  growthCelebration: GrowthCelebration | null;
  dismissGrowthCelebration: () => void;
  /** v3 5단계: 추억첩 카드 제목 바꾸기 · 스티커 붙이기 */
  editMemory: (entryId: string, patch: { title?: string; sticker?: string | null }) => Promise<void>;
  /** 마을 화면에 들어오면 오늘의 소식 이벤트를 보장한다 (멱등) */
  ensureEventsToday: () => void;
  skipEventsToday: () => Promise<void>;
  restartEventsToday: () => Promise<void>;
  joinEventWithWork: (eventId: string, workId: string) => Promise<{ ok: boolean; reason?: string }>;
  /** 라운드9: 건물 위 느낌표(!) 부탁을 수락해 '소식' 수첩에 등록 */
  acceptQuest: (eventId: string) => Promise<boolean>;
  /** 라운드9: 다 해결한 부탁을 의뢰한 가게의 크루에게 보고(완료)하고 보상 받기 */
  reportQuest: (eventId: string) => Promise<boolean>;
  openFinaleParty: (eventId: string) => Promise<{ ok: boolean; reason?: string }>;
  /** 라운드9: 실내에서 나온 가게 — 마을로 돌아오면 주인공이 그 가게 문 앞에 선다 */
  lastExitJobId: JobId | null;
  inviteGuest: (guestId?: string, jobId?: JobId) => Promise<{ ok: boolean; reason?: string }>;
  togglePlazaWork: (workId: string) => Promise<{ ok: boolean; on: boolean; count: number; reason?: string }>;
  wearWorkOn: (residentId: string, workId: string | null) => Promise<{ ok: boolean; reason?: string }>;
  history: { past: Placement[][]; future: Placement[][] };
  saving: boolean;
  saveError: string | null;
  /** 저장 실패 원인 — 'work' = 작품 저장 실패(작품 화면의 다시 저장으로 재시도) / 'general' = 그 밖의 자동 저장 실패 */
  saveErrorKind: 'work' | 'general' | null;
  /** 다른 탭이 같은 슬롯을 먼저 저장해 최신 저장을 다시 불러온 상태 */
  saveConflict: boolean;
  /** 충돌 원인이 슬롯 삭제(다른 탭에서 지움) — 확인하면 오래된 데이터를 덮어쓰지 않고 타이틀로 돌아간다 */
  saveConflictMissing: boolean;
  busy: boolean;
  tutorialSeen: string[];
  /** 만석 안내의 '앨범 정리하기'로 들어온 경우 — 앨범에서 만들던 작업 화면으로 곧바로 돌아갈 수 있다 */
  albumReturnToActivity: boolean;
  /** 빈터에 새 가게를 지으려고 고른 부지(빌드 모달이 열려 있는 동안) */
  buildPlotId: string | null;
  /** 설정의 '새 마을 시작'으로 타이틀에 돌아와 슬롯 고르기를 바로 열지 */
  titleSlotPick: boolean;
  /** 화면 안 편집 입력(가게 이름 바꾸기 등)이 열려 있어 자동 새로고침을 미뤄야 하는지 */
  editing: boolean;
  setEditing: (v: boolean) => void;
  openBuildShop: (plotId: string) => void;
  closeBuildShop: () => void;
  /** 빌드 모달에서 직업·가게 이름을 고르고 새 주민 만들기(CreateResidentScreen)로 */
  beginBuildShop: (jobId: JobId, shopName: string) => void;
  /** v3 5단계: 추천 프리셋 이름·외형으로 전담 크루를 바로 만들어 가게를 연다 ([이대로 바로 열기]) */
  buildShopWithPreset: (jobId: JobId, shopName: string) => Promise<boolean>;
  /** 새 주민 생성 확인 → 빈터에 새 가게·새 주민을 실제로 만들고 마을로 */
  confirmBuildShop: () => Promise<boolean>;
  /** 주인공 상시 꾸미기 열기 — 기존 주민 꾸미기 화면(CreateResidentScreen)을 주인공 편집 모드로 연다 */
  beginProtagonistEdit: (returnScreen?: 'village' | 'interior') => void;
  /** 주인공 꾸미기 취소 — 바꾸지 않고 원래 화면으로 돌아간다 */
  cancelProtagonistEdit: () => void;
  /** 주인공 꾸미기 저장 — 이름·외형을 주인공 주민에 반영하고 saveGame(revision 검사)으로 저장 */
  confirmProtagonistEdit: () => Promise<boolean>;
  requestNewVillage: () => Promise<void>;
  consumeTitleSlotPick: () => void;

  boot: () => Promise<void>;
  refreshSlots: () => Promise<void>;
  beginNewGame: (slotId: SlotId) => void;
  updateDraft: (partial: Partial<CreationDraft>) => void;
  confirmVillage: () => void;
  backToVillageStep: () => void;
  clearDraft: () => void;
  createGame: () => Promise<boolean>;
  continueGame: (slotId: SlotId) => Promise<boolean>;
  backToTitle: () => Promise<void>;
  deleteSaveSlot: (slotId: SlotId, expected?: SlotExpectation) => Promise<DeleteSlotResult>;
  /** v2.4: 하루 마무리 밤 일기 — null 이 아니면 집 화면에 밤 일기 카드가 떠 있다 */
  homeNight: NightDiaryEntry | null;
  /** v2.4: 집 안(우리 집)으로 들어간다 — 집을 처음 쓰는 순간 기본값을 세이브에 남긴다 */
  enterHome: () => void;
  /** v2.4: 집에서 마을로 나오기 */
  leaveHome: () => void;
  /** v2.4: 하루 마무리 시작 — 저녁으로 전환하고 오늘 밤 일기 초안을 띄운다 */
  startHomeNight: () => void;
  /** v2.4: 밤 일기 닫기(하루를 미루고 집에 그대로 머문다) */
  cancelHomeNight: () => void;
  /** v2.4: [잘 자요, 내일 만나요] — 일기를 집에 넣고 다음 날 아침으로 */
  endDayInHome: () => Promise<void>;
  /** v2.4: 집 벽 액자에 내 작품 걸기/내리기 (최대 4장) */
  toggleHomeWork: (workId: string) => Promise<{ ok: boolean; on: boolean; reason?: string }>;
  /** v2.4: 집 추억 게시판에 추억 카드 핀하기/빼기 (최대 4장) */
  toggleHomePin: (entryId: string) => Promise<{ ok: boolean; on: boolean; reason?: string }>;
  /** v2.4: 집 벽지·바닥 바꾸기 */
  applyHomeTheme: (itemId: string) => Promise<boolean>;
  goVillage: () => void;
  enterInterior: (jobId?: JobId) => void;
  leaveInterior: () => void;
  openBaker: (mode: 'order' | 'free', seedWorkId?: string | null, jobId?: JobId) => Promise<void>;
  leaveBaker: () => void;
  openAlbum: (opts?: { returnToActivity?: boolean }) => void;
  returnToActivityFromAlbum: () => void;
  openModal: (m: ModalId) => void;
  closeModal: () => void;
  setToast: (text: string, icon?: string, tone?: ToastMsg['tone'], opts?: { kind?: SentencePriority; durationMs?: number }) => void;
  clearToast: () => void;
  markTutorial: (key: string) => void;

  ensureBakerMission: () => Promise<Mission | null>;
  ensureJobMission: (jobId: JobId) => Promise<Mission | null>;
  completeOrder: (title: string, payload: AnyWorkPayload) => Promise<RewardResult>;
  saveFreeCreation: (title: string, payload: AnyWorkPayload) => Promise<RewardResult>;
  unlockItem: (itemId: string) => Promise<{ ok: boolean; reason?: string }>;
  nextDay: () => Promise<void>;

  selectPlacement: (id: string | null) => void;
  addPlacement: (itemId: string, x: number, y: number, rotation: Rotation, surface: SurfaceId) => Promise<boolean>;
  /** 탁자(상판) 위에 소품을 올린다 — hostPlacementId = 받침 가구, slot = surfaceTop.slots 자리 번호 */
  addTabletopPlacement: (itemId: string, hostPlacementId: string, slot: number) => Promise<boolean>;
  movePlacement: (placementId: string, x: number, y: number, rotation?: Rotation, recordHistory?: boolean) => Promise<boolean>;
  /** 탁자 위 소품을 다른 자리(또는 다른 탁자 위)로 옮긴다 */
  movePlacementToTabletop: (placementId: string, hostPlacementId: string, slot: number) => Promise<boolean>;
  rotatePlacement: (placementId: string) => Promise<boolean>;
  removePlacement: (placementId: string) => Promise<void>;
  undoPlacement: () => Promise<void>;
  redoPlacement: () => Promise<void>;
  resetLayout: () => Promise<void>;
  applyThemeItem: (itemId: string) => Promise<boolean>;

  renameWork: (workId: string, title: string) => Promise<void>;
  deleteWork: (workId: string) => Promise<void>;
  renameShop: (name: string) => Promise<string>;
  /** 열린 가게를 빈 부지로 옮기거나(다른 가게가 있는 부지면 자리 바꾸기) — plotAssignments·buildings 모두 갱신해 저장 */
  moveBuilding: (jobId: JobId, plotId: string) => Promise<{ ok: boolean; reason?: string; swappedWith?: JobId }>;
  /** 가게 안 플레이어 캐릭터를 바닥 칸 (col,row) 로 옮겨 저장 */
  setPlayerPos: (col: number, row: number) => Promise<boolean>;
  displayWork: (workId: string) => Promise<{ ok: boolean; reason?: string; count: number }>;
  removeDisplayedWork: (workId: string) => Promise<void>;
  giftWork: (workId: string, residentId: string) => Promise<GiftResult>;

  updateSettings: (partial: Partial<GameData['settings']>) => Promise<void>;

  exportBackup: (opts?: { compact?: boolean }) => Promise<string | null>;
  importBackup: (text: string, slotId: SlotId, opts?: { legacySize?: boolean; expected?: SlotExpectation }) => Promise<{ ok: boolean; errors: string[]; conflict?: boolean }>;
  /** 저장 실패 뒤 현재 데이터를 다시 저장해 본다 */
  retrySave: () => Promise<boolean>;
  /** 충돌 뒤 저장소의 최신 저장을 다시 불러온다 */
  reloadLatestSave: () => Promise<void>;
  dismissSaveConflict: () => void;
  clearSaveError: () => void;
  _saveNow: (next: GameData | null) => Promise<void>;
}


const MUSIC_FOR: Record<Screen, MusicTheme> = {
  title: 'title',
  'create-village': 'title',
  'create-resident': 'title',
  village: 'village',
  home: 'interior',
  interior: 'interior',
  baker: 'baker',
  florist: 'florist',
  vet: 'vet',
  fashion: 'fashion',
  artist: 'artist',
  farmer: 'farmer',
  composer: 'composer',
  stargazer: 'stargazer',
  teacher: 'teacher',
  hotelier: 'hotelier',
  album: 'interior',
};

const ORDER_POOLS: Record<string, { first: typeof FIRST_BAKER_ORDER; pool: typeof BAKER_ORDER_POOL }> = {
  baker: { first: FIRST_BAKER_ORDER, pool: BAKER_ORDER_POOL },
  florist: { first: FIRST_FLORIST_ORDER, pool: FLORIST_ORDER_POOL },
  vet: { first: FIRST_VET_ORDER, pool: VET_ORDER_POOL },
  fashion: { first: FIRST_FASHION_ORDER, pool: FASHION_ORDER_POOL },
  artist: { first: FIRST_ARTIST_ORDER, pool: ARTIST_ORDER_POOL },
  farmer: { first: FIRST_FARMER_ORDER, pool: FARMER_ORDER_POOL },
  composer: { first: FIRST_COMPOSER_ORDER, pool: COMPOSER_ORDER_POOL },
  stargazer: { first: FIRST_STARGAZER_ORDER, pool: STARGAZER_ORDER_POOL },
  teacher: { first: FIRST_TEACHER_ORDER, pool: TEACHER_ORDER_POOL },
  hotelier: { first: FIRST_HOTELIER_ORDER, pool: HOTELIER_ORDER_POOL },
};

let toastTimer: ReturnType<typeof setTimeout> | null = null;

function activeBuildingIdOf(data: GameData, activeJobId: JobId): string | undefined {
  return data.buildings.find((b) => b.jobId === activeJobId)?.id ?? data.buildings[0]?.id;
}

/** 가구를 옮기다 거부된 이유를 아이 눈높이 한 줄로 안내한다 */
function moveFailText(reason?: string): string {
  if (reason === 'occupied') return '여기는 다른 가구가 있어요! 다른 자리로 옮겨 봐요.';
  if (reason === 'out_of_bounds') return '방 안에 놓아 주세요!';
  if (reason === 'wrong_surface') return '바닥 가구는 바닥에, 탁자 위 소품은 빈 상판 자리에 놓아요!';
  if (reason === 'limit') return '가구가 너무 많아요! 하나를 치우고 옮겨 봐요.';
  if (reason === 'not_unlocked') return '아직 열리지 않은 소품이에요. 상점에서 열어 봐요!';
  if (reason === 'host_invalid' || reason === 'no_host') return '탁자 위에 올릴 수 없는 자리예요!';
  return '여기로는 옮길 수 없어요. 다른 곳을 눌러 봐요.';
}

export const useGame = create<GameStore>()((set, get) => {
  const applyAudioSettings = (data: GameData | null) => {
    if (!data) return;
    sound.setVolumes({
      musicVolume: data.settings.musicVolume,
      sfxVolume: data.settings.sfxVolume,
      muted: data.settings.muted,
    });
  };

  const playScreenMusic = (screen: Screen) => {
    sound.startMusic(MUSIC_FOR[screen]);
  };

  // 저장은 UI를 막지 않도록 백그라운드에서 합쳐 저장한다(마지막 상태가 항상 이김).
  // 슬롯 버전(slotRevision)을 저장마다 올려, 오래된 탭의 저장은 저장소가 거절한다.
  interface SaveOutcome {
    ok: boolean;
    error?: string;
    conflict?: boolean;
  }
  let pendingSave: GameData | null = null;
  let saveLoop: Promise<void> | null = null;
  let slotRevision = 0;
  let activeSlotId: SlotId | null = null;
  let slotInstanceId: string | null = null;
  /** 저장 실패 상태로 타이틀로 돌아갈 때 버리지 않은 최신 메모리 상태 — 다시 저장하거나 이어하기 할 때 쓴다.
   *  baseRevision·instanceId 는 이 메모리 상태가 기반으로 삼은 저장본이다 — 그 사이 다른 탭이 더 새로 저장했으면(버전 변화)
   *  이 옛 메모리로 되돌리지 않도록 대조한다. (라운드9 P0) */
  let unsavedTitleCache: { slotId: SlotId; data: GameData; baseRevision: number; villageId: string; instanceId?: string } | null = null;
  /** 이번 시도의 작품이 실제로 커밋됐을 때 보여 줄 보상(재시도 성공 확인용) */
  const committedOrderResults = new Map<string, RewardResult>();

  const setRevisionFromData = (data: GameData | null) => {
    if (!data) return;
    activeSlotId = data.slot.slotId;
    slotRevision = data.slot.revision ?? 0;
    slotInstanceId = data.slot.villageInstanceId ?? null;
  };

  /** 현재 메모리 데이터의 마을 인스턴스 ID — 세션에 기록할 때와 대조할 때 같은 기준을 쓴다 */
  const currentInstanceIdOf = (cur: GameData): string | null => cur.slot.villageInstanceId ?? slotInstanceId ?? null;

  /**
   * 작업 세션이 지금 메모리의 마을에 속하는지 — 세션에 기록된 인스턴스가 있는데 현재 마을과 다르면
   * 다른 탭에서 슬롯을 지우고 새 마을을 만든 뒤 옛 세션이 새 마을에 섞이려는 것이다(P0).
   * 인스턴스 기록이 없는 예전 세션은 기존처럼 허용한다.
   */
  const sessionMatchesVillage = (sess: BakerSession | null, cur: GameData): boolean => {
    if (!sess || !sess.villageInstanceId) return true;
    const curInst = currentInstanceIdOf(cur);
    return !curInst || sess.villageInstanceId === curInst;
  };

  /** 충돌을 만나면 저장소의 최신 저장을 메모리로 다시 불러온다 — 슬롯이 삭제됐으면 'missing' 으로 충돌 안내만 띄운다 */
  const reloadLatestInternal = async (slotId: SlotId | null): Promise<'loaded' | 'missing' | 'error'> => {
    const sid = slotId ?? activeSlotId;
    if (!sid) return 'error';
    try {
      const latest = await loadGame(getDb(), sid);
      if (!latest) {
        // 다른 탭에서 슬롯을 지웠다 — 메모리 데이터·화면은 유지하고 저장만 막아 충돌 안내를 띄운다
        pendingSave = null;
        set({ saveConflict: true, saveConflictMissing: true, saveError: null, saveErrorKind: null });
        return 'missing';
      }
      const previousInstanceId = slotInstanceId;
      const latestInstanceId = latest.slot.villageInstanceId ?? null;
      // 같은 슬롯을 다른 탭이 저장만 한 것(revision 충돌)이 아니라, 슬롯을 지우고 새 마을을 만든 것(인스턴스 교체)이면
      // 이전 마을의 작업 세션·주문은 새 마을에 섞이면 안 된다(P0)
      const villageReplaced = previousInstanceId !== null && latestInstanceId !== previousInstanceId;
      // 슬롯 인스턴스가 그대로여도, 세션에 기록된 마을 인스턴스가 최신 마을과 다르면 옛 세션은 버린다
      const staleSession = (b: BakerSession | null): boolean => !!b && !!b.villageInstanceId && b.villageInstanceId !== (latestInstanceId ?? '');
      activeSlotId = sid;
      slotRevision = latest.slot.revision ?? 0;
      slotInstanceId = latestInstanceId;
      pendingSave = null;
      // 저장소의 최신 상태를 불러왔으니 실패 보관본은 더 이상 쓰지 않는다
      if (unsavedTitleCache && unsavedTitleCache.slotId === sid) unsavedTitleCache = null;
      set((st) => {
        const dropSession = villageReplaced || staleSession(st.baker);
        return {
          data: latest,
          saveConflict: true,
          saveConflictMissing: false,
          saveError: null,
          saveErrorKind: null,
          selectedPlacementId: null,
          history: { past: [], future: [] },
          // 같은 마을이면 작품 제작 화면( baker · florist · vet · fashion )의 세션은 그대로 유지한다 —
          // 세션을 비우면 화면이 빈 채로 남아 조작 버튼이 사라진다
          // 다른 마을로 바뀌었으면 옛 마을의 세션·주문·초안을 버리고 마을 화면부터 새 마을로 이어 간다
          baker: dropSession ? null : st.baker,
          ...(dropSession
            ? {
                activityDrafts: {},
                lastReward: null,
                eventCelebration: null,
                growthCelebration: null,
                modal: null,
                screen: st.screen === 'title' || st.screen === 'create-village' || st.screen === 'create-resident' ? st.screen : 'village',
              }
            : {}),
        };
      });
      return 'loaded';
    } catch {
      return 'error';
    }
  };

  /** 저장 오류는 기술 메시지(영문 DOMException 등) 대신 아이·학부모가 바로 이해할 문장으로 보여 준다 */
  const friendlySaveError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (/quota|storage|disk|space|공간|용량/i.test(raw)) return '기기에 저장 공간이 부족해요. 조금 정리한 뒤 다시 눌러 주세요.';
    if (/abort|transaction|inactive|readonly|constraint|version/i.test(raw)) return '저장을 마치지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    return '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  };

  const attemptSave = async (next: GameData, expectedRevision: number, expectedSlotState?: SlotExpectation): Promise<SaveOutcome> => {
    const instanceId = next.slot.villageInstanceId ?? slotInstanceId ?? undefined;
    const villageId = next.slot.villageId ?? next.village.id;
    const stamped: GameData = {
      ...next,
      slot: { ...next.slot, revision: expectedRevision, ...(instanceId ? { villageInstanceId: instanceId } : {}) },
    };
    try {
      const newRev = await saveGame(getDb(), stamped, { expectedRevision, expectedVillageInstanceId: instanceId, expectedVillageId: villageId, ...(expectedSlotState ? { expectedSlotState } : {}) });
      slotRevision = newRev;
      if (unsavedTitleCache && unsavedTitleCache.slotId === stamped.slot.slotId) unsavedTitleCache = null;
      activeSlotId = stamped.slot.slotId;
      if (instanceId) slotInstanceId = instanceId;
      set((st) => {
        const patch: Partial<GameStore> = { saveError: null, saveErrorKind: null };
        if (st.saveConflict) {
          patch.saveConflict = false;
          patch.saveConflictMissing = false;
        }
        if (st.data && st.data.slot.slotId === stamped.slot.slotId) {
          patch.data = {
            ...st.data,
            slot: {
              ...st.data.slot,
              revision: newRev,
              ...(instanceId ? { villageInstanceId: instanceId } : {}),
            },
          };
        }
        return patch;
      });
      return { ok: true };
    } catch (err) {
      if (isSlotConflictError(err)) {
        await reloadLatestInternal(stamped.slot.slotId);
        return { ok: false, error: err.message, conflict: true };
      }
      const message = friendlySaveError(err);
      set({ saveError: message, saveErrorKind: 'general' });
      return { ok: false, error: message, conflict: false };
    }
  };

  const runSaveLoop = (): Promise<void> => {
    if (saveLoop) return saveLoop;
    saveLoop = (async () => {
      set({ saving: true });
      while (pendingSave) {
        const next = pendingSave;
        pendingSave = null;
        const outcome = await attemptSave(next, slotRevision);
        // 실패한 저장은 멈추고 사용자에게 알린다(다음 저장이 덮어버리지 않게). 충돌이면 이미 최신을 불러왔다.
        if (!outcome.ok) {
          pendingSave = null;
          break;
        }
      }
      set({ saving: false });
      saveLoop = null;
    })();
    return saveLoop;
  };
  /** 저장 예약(즉시 시작, 기다리지 않음) */
  const queuePersist = (next: GameData | null): void => {
    if (!next) return;
    if (activeSlotId === null) setRevisionFromData(next);
    pendingSave = next;
    void runSaveLoop();
  };
  /** 예약된 저장이 모두 끝날 때까지 기다림 (백업 내보내기·타이틀 이동 등) */
  const flushPersist = async (): Promise<void> => {
    while (pendingSave || saveLoop) {
      await runSaveLoop();
    }
  };
  /** 보상 확정처럼 결과를 꼭 기다려야 하는 저장 — 예약분을 비운 뒤 이 버전 위에서 저장하고 결과를 돌려준다 */
  const commitWithOutcome = async (next: GameData, baseRevision: number): Promise<SaveOutcome> => {
    await flushPersist();
    if (slotRevision !== baseRevision) {
      // 기다리는 사이 다른 저장·충돌로 버전이 바뀌었다 — 오래된 데이터로 덮지 않고 최신을 불러온다
      await reloadLatestInternal(next.slot.slotId);
      return { ok: false, error: 'slot_conflict', conflict: true };
    }
    set({ saving: true });
    const outcome = await attemptSave(next, baseRevision);
    set({ saving: false });
    return outcome;
  };

  /** 마을 성장 단계가 올랐으면 축하 알림을 만든다(가게 개업·소식 완료 뒤 공통으로 쓴다) */
  const growthCelebrationFrom = (before: GameData, after: GameData): GrowthCelebration | null => {
    const b = growthLevelOf(before);
    const a = growthLevelOf(after);
    if (a <= b) return null;
    const def = GROWTH_LEVELS[a - 1];
    if (!def) return null;
    return { level: a, title: def.title, description: def.description };
  };

  /** 빈터에 새 가게 짓기 공통 처리 — 건물·전담 크루 생성, 소식 맞춤, 저장 예약, 축하 알림 */
  const commitBuildShop = async (
    cur: GameData,
    plotId: string,
    jobId: JobId,
    shopName: string | undefined,
    residentInput: { name: string; appearance: ResidentAppearance },
  ): Promise<boolean> => {
    if (get().busy) return false;
    set({ busy: true });
    const res = buildShopOnPlot(cur, plotId, jobId, shopName, residentInput, Date.now());
    if (!res.ok || !res.building || !res.resident) {
      set({ busy: false });
      sound.play('softError');
      get().setToast(res.reason === 'not_enough_coins' ? `코인이 모자라요! (${res.cost ?? 0}코인 필요)` : '가게를 짓지 못했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
      return false;
    }
    // v2.2 (축 6, D3-A) — 건물을 지어도 자동 ! 부탁은 만들지 않는다. 새 이야기는 첫 방문·대화에서만 열린다
    // v3.0 — 가게가 새로 열려 연작의 시작 조건이 갖춰지면 그 자리에서 다음 연작을 시작한다(날짜가 바뀌면 다음 편)
    const shaped = advanceSeries(res.data, Date.now()).data;
    const issues = checkInvariants(shaped);
    if (issues.length > 0) set({ dbError: issues.join(', ') });
    const growth = growthCelebrationFrom(cur, shaped);
    set({
      data: shaped,
      screen: 'village',
      draft: null,
      modal: null,
      buildPlotId: null,
      activeJobId: jobId,
      busy: false,
      baker: null,
      activityDrafts: {},
      lastReward: null,
      eventCelebration: null,
      growthCelebration: growth,
      history: { past: [], future: [] },
      selectedPlacementId: null,
    });
    queuePersist(shaped);
    sound.play('fanfare');
    playScreenMusic('village');
    const name = getShopName(res.building);
    get().setToast(`「${name}」 문을 열었어요! 전담 크루 ${res.resident.name}${josa(res.resident.name, '이/가')} 함께해요!`, 'home', 'good');
    return true;
  };

  const refreshSlotsInternal = async () => {
    try {
      let slots = await listSlotSummaries(getDb());
      // 저장에 실패해 타이틀로 돌아온 경우, 디스크의 옛 요약 대신 보관한 최신 메모리 상태를 보여 준다
      const cached = unsavedTitleCache;
      if (cached) {
        const cData = cached.data;
        const cPlayer = protagonistOf(cData);
        slots = slots.map((s) =>
          s.slotId === cached.slotId &&
          s.exists &&
          (!cached.instanceId || s.villageInstanceId === cached.instanceId) &&
          cData.village.id === cached.villageId &&
          // 그 사이 다른 탭이 더 새로 저장했으면(버전 변화) 옛 메모리로 되돌리지 않고 DB 최신을 보여 준다
          (s.revision ?? 0) === cached.baseRevision
            ? {
                ...s,
                villageName: cData.village.name,
                residentName: cPlayer?.name ?? s.residentName,
                day: cData.village.day,
                coins: cData.village.coins,
                tier: cData.village.tier,
                workCount: cData.works.length,
                updatedAt: cData.village.updatedAt ?? s.updatedAt,
                jobId: cPlayer?.jobId ?? s.jobId,
              }
            : s,
        );
      }
      set({ slots });
    } catch (err) {
      set({ dbError: err instanceof Error ? err.message : '저장소를 읽지 못했어요' });
    }
  };

  return {
    booted: false,
    dbError: null,
    screen: 'title',
    modal: null,
    slots: [],
    data: null,
    draft: null,
    toast: null,
    selectedPlacementId: null,
    activeJobId: 'baker',
    baker: null,
    activityDrafts: {},
    lastReward: null,
    eventCelebration: null,
    growthCelebration: null,
    tableauViewId: null,
    storyQueue: [],
    homeNight: null,
    lastExitJobId: null,
    history: { past: [], future: [] },
    saving: false,
    saveError: null,
    saveErrorKind: null,
    saveConflict: false,
    saveConflictMissing: false,
    busy: false,
    tutorialSeen: [],
    albumReturnToActivity: false,
    buildPlotId: null,
    titleSlotPick: false,
    editing: false,

    setEditing(v) {
      if (get().editing !== v) set({ editing: v });
    },

    async boot() {
      await get().refreshSlots();
      set({ booted: true, screen: 'title' });
      sound.startMusic('title');
    },

    async refreshSlots() {
      await refreshSlotsInternal();
    },

    beginNewGame(slotId) {
      sound.play('tap');
      set({
        screen: 'create-village',
        modal: null,
        draft: {
          slotId,
          villageName: '',
          // v3 5단계: 마을 이름 → 내 대표 주인공(직업에 묶이지 않은 '마을 주인공') → 빈 광장에 입장.
          // 첫 가게는 빈 광장에서 빈터를 눌러 짓고, 건물을 세울 때 그 가게의 전담 크루가 함께 온다.
          jobId: 'baker',
          residentName: '',
          appearance: defaultAppearanceForProtagonist(),
          shopName: '',
          plotId: 'p1',
          mode: 'new-village',
        },
      });
    },

    updateDraft(partial) {
      const d = get().draft;
      if (!d) return;
      set({ draft: { ...d, ...partial } });
    },

    confirmVillage() {
      const d = get().draft;
      if (!d) return;
      sound.play('select');
      set({ screen: 'create-resident' });
    },

    backToVillageStep() {
      const d = get().draft;
      if (d?.mode === 'edit-protagonist') {
        // 주인공 꾸미기에서 뒤로 — 바꾸지 않고 원래 화면으로 돌아간다
        get().cancelProtagonistEdit();
        return;
      }
      if (d?.mode === 'new-shop') {
        // 새 가게 짓기를 그만두고 마을로 돌아간다
        set({ screen: 'village', draft: null, modal: null });
        return;
      }
      set({ screen: 'create-village' });
    },

    clearDraft() {
      set({ draft: null });
    },

    beginProtagonistEdit(returnScreen) {
      const cur = get().data;
      if (!cur) return;
      const protagonist = protagonistOf(cur);
      if (!protagonist) return;
      sound.play('select');
      set({
        screen: 'create-resident',
        modal: null,
        draft: {
          slotId: cur.slot.slotId,
          villageName: cur.village.name,
          jobId: protagonist.jobId ?? 'baker',
          residentName: protagonist.name,
          appearance: { ...protagonist.appearance },
          shopName: cur.buildings.find((b) => b.jobId === protagonist.jobId)?.customName ?? '',
          mode: 'edit-protagonist',
          returnScreen: returnScreen ?? (get().screen === 'interior' ? 'interior' : 'village'),
          freeHero: protagonist.jobId === null || protagonist.jobId === undefined,
        },
      });
    },

    cancelProtagonistEdit() {
      const d = get().draft;
      const cur = get().data;
      const back: Screen = d?.returnScreen === 'interior' && cur ? 'interior' : 'village';
      sound.play('tap');
      set({ draft: null, screen: cur ? back : 'title', modal: null });
      if (cur) playScreenMusic(back);
    },

    async confirmProtagonistEdit() {
      const cur = get().data;
      const d = get().draft;
      if (!cur || !d || d.mode !== 'edit-protagonist') return false;
      if (get().busy) return false;
      set({ busy: true });
      const res = domUpdateProtagonistProfile(cur, { name: d.residentName, appearance: d.appearance });
      if (!res.ok) {
        set({ busy: false });
        sound.play('softError');
        get().setToast('주인공을 찾지 못했어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
        return false;
      }
      const issues = checkInvariants(res.data);
      if (issues.length > 0) set({ dbError: issues.join(', ') });
      // 저장(IndexedDB)이 실제로 끝난 뒤에만 화면을 넘긴다 — revision 이 다르면 saveGame 이 SlotConflictError 로 막고 최신을 다시 불러온다
      // (실내에 들어가며 예약된 자동 저장이 아직 남아 있을 수 있어, 먼저 비운 뒤의 revision 을 기준으로 삼는다)
      await flushPersist();
      const baseRevision = slotRevision;
      const outcome = await commitWithOutcome(res.data, baseRevision);
      set({ busy: false });
      if (outcome.ok) {
        const committed: GameData = { ...res.data, slot: { ...res.data.slot, revision: slotRevision } };
        const back: Screen = d.returnScreen === 'interior' ? 'interior' : 'village';
        set({
          data: committed,
          screen: back,
          draft: null,
          modal: null,
          saveError: null,
          saveErrorKind: null,
          saveConflict: false,
          saveConflictMissing: false,
        });
        sound.play('fanfare');
        playScreenMusic(back);
        get().setToast(`주인공을 「${res.name}」 새 모습으로 바꿨어요!`, 'sparkle', 'good');
        return true;
      }
      if (outcome.conflict) {
        sound.play('softError');
        get().setToast('다른 창에서 먼저 저장했어요. 최신 모습을 불러왔으니 다시 한 번 저장해 주세요.', 'info', 'soft');
        return false;
      }
      sound.play('softError');
      get().setToast(outcome.error ?? '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'info', 'soft');
      return false;
    },

    async createGame() {
      const d = get().draft;
      if (!d) return false;
      set({ busy: true });
      try {
        // v3 5단계: 마을 이름과 내 대표 주인공(무직 '마을 주인공')만 정해 빈 광장에 입장한다
        const data = createFreeVillage(d.slotId, d.villageName, d.residentName, d.appearance, Date.now());
        const issues = checkInvariants(data);
        if (issues.length > 0) {
          set({ dbError: issues.join(', ') });
        }
        activeSlotId = d.slotId;
        slotRevision = 0;
        slotInstanceId = data.slot.villageInstanceId ?? null;
        if (unsavedTitleCache && unsavedTitleCache.slotId === d.slotId) unsavedTitleCache = null;
        const newRev = await saveGame(getDb(), data, { expectedRevision: 0 });
        slotRevision = newRev;
        const savedData: GameData = { ...data, slot: { ...data.slot, revision: newRev } };
        slotInstanceId = savedData.slot.villageInstanceId ?? null;
        applyAudioSettings(savedData);
        set({
          data: savedData,
          screen: 'village',
          draft: null,
          activeJobId: 'baker',
          history: { past: [], future: [] },
          selectedPlacementId: null,
          baker: null,
          activityDrafts: {},
          lastReward: null,
          eventCelebration: null,
          growthCelebration: null,
          lastExitJobId: null,
          busy: false,
          saveError: null,
          saveErrorKind: null,
          saveConflict: false,
          saveConflictMissing: false,
        });
        await refreshSlotsInternal();
        sound.play('fanfare');
        playScreenMusic('village');
        return true;
      } catch (err) {
        set({ busy: false, dbError: err instanceof Error ? err.message : '마을을 만들지 못했어요.' });
        return false;
      }
    },

    async continueGame(slotId) {
      set({ busy: true });
      try {
        const loaded = await loadGame(getDb(), slotId);
        if (!loaded) {
          set({ busy: false, dbError: '저장된 마을을 찾지 못했어요.' });
          await refreshSlotsInternal();
          return false;
        }
        // 저장에 실패한 채 타이틀로 돌아왔던 같은 마을이면, 디스크의 옛 상태 대신 보관해 둔 최신 메모리 상태로 이어 간다.
        // 단, 보관본이 기반으로 삼은 저장본(버전·인스턴스·마을 ID)이 그대로일 때만 — 그 사이 다른 탭이 저장했으면 DB 최신을 쓴다.
        let data = loaded;
        let restoredUnsaved = false;
        const cached = unsavedTitleCache;
        if (cached) {
          const loadedRev = loaded.slot.revision ?? 0;
          const sameSave =
            cached.slotId === slotId &&
            cached.villageId === loaded.village.id &&
            loaded.slot.villageId === loaded.village.id &&
            (cached.instanceId ?? undefined) === (loaded.slot.villageInstanceId ?? undefined) &&
            cached.baseRevision === loadedRev;
          if (sameSave) {
            data = { ...cached.data, slot: { ...loaded.slot } };
            restoredUnsaved = true;
          } else {
            // 다른 탭에서 더 새로 저장했거나 슬롯을 지우고 새 마을을 만들었다 — 옛 메모리 보관본은 버린다
            unsavedTitleCache = null;
          }
        }
        applyAudioSettings(data);
        setRevisionFromData(loaded);
        const playerJob = homeJobIdOf(data);
        set({
          data,
          screen: 'village',
          modal: null,
          activeJobId: isOpenJob(playerJob) ? playerJob : 'baker',
          baker: null,
          activityDrafts: {},
          lastReward: null,
          eventCelebration: null,
          growthCelebration: null,
          lastExitJobId: null,
          history: { past: [], future: [] },
          selectedPlacementId: null,
          busy: false,
          saveError: restoredUnsaved ? get().saveError : null,
          saveErrorKind: restoredUnsaved ? get().saveErrorKind : null,
          saveConflict: false,
          saveConflictMissing: false,
        });
        sound.play('whoosh');
        playScreenMusic('village');
        return true;
      } catch (err) {
        set({ busy: false, dbError: err instanceof Error ? err.message : '불러오지 못했어요.' });
        return false;
      }
    },

    async backToTitle() {
      const data = get().data;
      if (data) {
        queuePersist(data);
        await flushPersist();
        const st = get();
        // 저장이 실패한 채로 나가면 최신 메모리 상태(예: 2일차)를 버리지 않고 보관한다 —
        // 타이틀의 [다시 저장]이나 다시 이어하기로 이어 쓸 수 있다(예전엔 1일차 저장만 남아 진행이 되돌아갔다)
        if (st.saveError && !st.saveConflict && st.saveErrorKind !== 'work' && st.data) {
          const villageId = st.data.village.id;
          unsavedTitleCache = {
            slotId: data.slot.slotId,
            data: st.data,
            baseRevision: slotRevision,
            villageId,
            instanceId: st.data.slot.villageInstanceId ?? slotInstanceId ?? undefined,
          };
        }
      }
      await refreshSlotsInternal();
      set({ screen: 'title', modal: null, data: null, baker: null, activityDrafts: {}, lastReward: null, eventCelebration: null, growthCelebration: null, selectedPlacementId: null, saveConflict: false, saveConflictMissing: false });
      sound.play('whoosh');
      playScreenMusic('title');
    },

    async deleteSaveSlot(slotId, expected) {
      try {
        await flushPersist();
        pendingSave = null;
        // 설정에서 지금 슬롯을 지우는 경우: flush 뒤의 현재 데이터를 기준으로 대조한다
        const activeData = get().data;
        const exp: SlotExpectation | undefined =
          expected ??
          (activeData?.slot.slotId === slotId
            ? {
                slotId,
                exists: true,
                villageId: activeData.slot.villageId ?? activeData.village.id,
                revision: activeData.slot.revision ?? 0,
                villageInstanceId: activeData.slot.villageInstanceId,
              }
            : undefined);
        const res = await repoDeleteSlot(getDb(), slotId, exp);
        if (!res.ok) {
          // 확인창을 연 뒤 다른 탭에서 그 슬롯이 바뀌거나 지워졌다 — 지우지 않고 최신 상태를 반영한다
          await refreshSlotsInternal();
          if (get().data?.slot.slotId === slotId) {
            await reloadLatestInternal(slotId);
          }
          return res;
        }
        if (unsavedTitleCache && unsavedTitleCache.slotId === slotId) unsavedTitleCache = null;
        if (get().data?.slot.slotId === slotId || activeSlotId === slotId) {
          activeSlotId = null;
          slotRevision = 0;
          slotInstanceId = null;
          set({ data: null, screen: 'title', saveConflict: false, saveConflictMissing: false, saveError: null, saveErrorKind: null });
        }
        await refreshSlotsInternal();
        return res;
      } catch (err) {
        set({ dbError: err instanceof Error ? err.message : '삭제하지 못했어요.' });
        return { ok: false as const, reason: 'changed' as const };
      }
    },

    goVillage() {
      const cur = get().data;
      if (!cur) return;
      const next = setCheckpoint(cur, 'village');
      set({ data: next, screen: 'village', modal: null, selectedPlacementId: null, baker: null, activityDrafts: {} });
      sound.play('whoosh');
      playScreenMusic('village');
      queuePersist(next);
    },

    enterInterior(jobId) {
      const cur = get().data;
      if (!cur) return;
      const requested: JobId = jobId && isOpenJob(jobId) ? jobId : get().activeJobId;
      // 실제로 지어진 가게만 들어갈 수 있다 — 아직 짓지 않은 가게면 지어진 가게로 안내
      let target: JobId | undefined = hasShopForJob(cur, requested) ? requested : undefined;
      if (!target) {
        const fallback = cur.buildings[0]?.jobId;
        if (!fallback) return;
        target = primaryShopJobId(cur, get().activeJobId);
        if (requested !== target) get().setToast('아직 문을 열지 않은 가게예요. 지어진 가게에서 놀아 봐요!', 'lock', 'soft');
      }
      const next = setCheckpoint(cur, 'interior');
      // v2.2 (축 6): 가게 첫 방문·대화 — 그 가게의 ‘첫 이야기’ 동기를 딱 1개 연다(상한에 걸리면 열지 않음)
      const visited = triggerAfterShopVisit(next, target, Date.now());
      const entered = visited.data;
      set({ data: entered, activeJobId: target, screen: 'interior', modal: null, selectedPlacementId: null, history: { past: [], future: [] }, albumReturnToActivity: false });
      sound.play('page');
      playScreenMusic('interior');
      queuePersist(entered);
    },

    leaveInterior() {
      // 라운드9: 나온 가게 문 앞에 주인공이 서 있도록 — 방금 나온 가게를 기억해 마을 장면이 그 문 앞에 세운다
      set({ lastExitJobId: get().activeJobId });
      get().goVillage();
    },

    // ── v2.4 (Phase 3 · 축 1) — 주인공의 집 · 하루 마무리 ────────────────────────────
    enterHome() {
      const cur = get().data;
      if (!cur) return;
      const now = Date.now();
      // 집에 처음 들어오는 순간 기본값(벽지·바닥·기본 배치)을 세이브에 남긴다 — 이후로는 저장된 집을 그대로 쓴다
      const next = cur.village.home ? setCheckpoint(cur, 'home', now) : setCheckpoint(withHome(cur, homeStateOf(cur.village), now), 'home', now);
      set({ data: next, screen: 'home', modal: null, baker: null, activityDrafts: {}, selectedPlacementId: null, homeNight: null });
      sound.play('page');
      playScreenMusic('home');
      queuePersist(next);
    },

    leaveHome() {
      set({ homeNight: null });
      get().goVillage();
    },

    startHomeNight() {
      const cur = get().data;
      if (!cur) return;
      const now = Date.now();
      // 활동 4회 미만이어도 하루 마무리를 시작하면 저녁으로 친다(축 5 통일 기준)
      const evening = forceEvening(cur, now);
      // v3.0 — 피날레 날 저녁이면 실제 광장 무대 연출 + 한 컷을 연다(하루 마무리 직전)
      const withFinale = maybeOpenSeriesFinale(evening, now).data;
      const next = setCheckpoint(withHome(withFinale, homeStateOf(withFinale.village), now), 'home', now);
      const diary = buildNightDiary(next, now);
      set({ data: next, homeNight: diary });
      queuePersist(next);
      sound.play('page');
    },

    cancelHomeNight() {
      if (!get().homeNight) return;
      set({ homeNight: null });
      sound.play('tap');
    },

    async endDayInHome() {
      const cur = get().data;
      if (!cur) return;
      const now = Date.now();
      const res = endDayInHomeDomain(cur, now);
      const next = res.data;
      set((st) => ({
        data: next,
        homeNight: null,
        screen: 'village',
        modal: null,
        lastExitJobId: null,
        ...(res.morningStory ? { storyQueue: [...st.storyQueue, { kind: 'prologue' as const, story: res.morningStory }] } : {}),
      }));
      queuePersist(next);
      sound.play('select');
      playScreenMusic('village');
      const openedSeries = res.openedSeries;
      if (openedSeries) {
        const ep = openedSeries.episodes.find((e) => e.ep === openedSeries.episode);
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 「${openedSeries.title}」 ${openedSeries.episode}일차 — ${ep?.line ?? ''}`, 'sun', 'good');
      } else if (res.startedSeries) {
        const s0 = res.startedSeries;
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 새 연작 「${s0.title}」가 시작됐어요 — ${s0.episodes[0]?.line ?? ''}`, 'sun', 'good');
      } else {
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 오늘도 즐겁게 만들어 봐요.`, 'sun', 'good');
      }
    },

    async toggleHomeWork(workId) {
      const cur = get().data;
      if (!cur) return { ok: false, on: false, reason: 'no_data' };
      const res = domToggleHomeWork(cur, workId, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return { ok: false, on: false, reason: res.reason };
      }
      const next = setCheckpoint(res.data, 'home');
      set({ data: next });
      queuePersist(next);
      sound.play(res.on ? 'select' : 'pop');
      return { ok: true, on: res.on };
    },

    async toggleHomePin(entryId) {
      const cur = get().data;
      if (!cur) return { ok: false, on: false, reason: 'no_data' };
      const res = domToggleHomePin(cur, entryId, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return { ok: false, on: false, reason: res.reason };
      }
      const next = setCheckpoint(res.data, 'home');
      set({ data: next });
      queuePersist(next);
      sound.play(res.on ? 'select' : 'pop');
      return { ok: true, on: res.on };
    },

    async applyHomeTheme(itemId) {
      const cur = get().data;
      if (!cur) return false;
      const res = domApplyHomeTheme(cur, itemId, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return false;
      }
      const next = setCheckpoint(res.data, 'home');
      set({ data: next });
      queuePersist(next);
      sound.play('select');
      return true;
    },

    async openBaker(mode, seedWorkId = null, jobId) {
      const cur = get().data;
      if (!cur) return;
      const target: JobId = jobId && isOpenJob(jobId) ? jobId : get().activeJobId;
      if (!hasShopForJob(cur, target)) {
        sound.play('softError');
        get().setToast('아직 문을 열지 않은 가게예요. 빈터에 가게를 지으면 주문을 받을 수 있어요!', 'lock', 'soft');
        return;
      }
      sound.play('tap');
      const sessionInstance = currentInstanceIdOf(cur);
      if (mode === 'free') {
        const next = setCheckpoint(cur, 'interior');
        set({ data: next, activeJobId: target, baker: { mode: 'free', missionId: null, seedWorkId, villageInstanceId: sessionInstance }, lastReward: null, screen: target as Screen, modal: null });
        playScreenMusic(target as Screen);
        queuePersist(next);
        return;
      }
      const mission = await get().ensureJobMission(target);
      if (!mission) return;
      set({ activeJobId: target, baker: { mode: 'order', missionId: mission.id, seedWorkId: null, villageInstanceId: sessionInstance }, lastReward: null, screen: target as Screen, modal: null });
      playScreenMusic(target as Screen);
    },

    leaveBaker() {
      const cur = get().data;
      if (!cur) return;
      const sess = get().baker;
      const drafts = { ...get().activityDrafts };
      if (sess) {
        for (const job of ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'] as JobId[]) {
          const k = activityDraftKey(job, sess);
          if (k) delete drafts[k];
        }
      }
      set({ baker: null, activityDrafts: drafts });
      set({ screen: 'interior', modal: null });
      sound.play('whoosh');
      playScreenMusic('interior');
    },

    openAlbum(opts) {
      sound.play('page');
      set({ screen: 'album', modal: null, albumReturnToActivity: !!opts?.returnToActivity });
      playScreenMusic('album');
    },

    returnToActivityFromAlbum() {
      const cur = get().data;
      const sess = get().baker;
      const job = get().activeJobId;
      if (!cur || !sess || !['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'].includes(job)) {
        get().enterInterior();
        return;
      }
      sound.play('page');
      set({ screen: job as Screen, modal: null, albumReturnToActivity: false });
      playScreenMusic(job as Screen);
    },

    setActivityDraft(key, jobId, data) {
      set((st) => ({ activityDrafts: { ...st.activityDrafts, [key]: { key, jobId, data, updatedAt: Date.now() } } }));
    },

    clearActivityDraft(key) {
      if (!key) return;
      set((st) => {
        if (!(key in st.activityDrafts)) return st;
        const next = { ...st.activityDrafts };
        delete next[key];
        return { activityDrafts: next };
      });
    },

    clearActivityDrafts() {
      set({ activityDrafts: {} });
    },

    openModal(m) {
      sound.play('tap');
      set({ modal: m });
    },

    closeModal() {
      sound.play('tap');
      set({ modal: null });
    },

    setToast(text, icon, tone = 'info', opts) {
      const kind: SentencePriority = opts?.kind ?? (isUrgentSentence(text) ? 'urgent' : 'direct');
      const cur = get().toast;
      if (cur) {
        const curKind: SentencePriority = cur.kind ?? 'direct';
        // 즉시 조치 안내는 사용자가 닫을 때까지 유지하고, 더 높은 우선순위만 그 자리를 차지한다
        if (cur.sticky && kind !== 'urgent') return;
        if (SENTENCE_RANK[curKind] > SENTENCE_RANK[kind]) return;
      }
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = null;
      const duration = opts?.durationMs ?? toastDurationFor(kind);
      const toast: ToastMsg = { id: Date.now(), text, icon, tone, kind, sticky: duration === null };
      set({ toast });
      if (duration !== null) {
        toastTimer = setTimeout(() => {
          if (get().toast?.id === toast.id) set({ toast: null });
        }, duration);
      }
    },

    clearToast() {
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = null;
      set({ toast: null });
    },

    markTutorial(key) {
      const cur = get().data;
      if (!cur) return;
      if (cur.settings.tutorialState.includes(key)) return;
      const next: GameData = {
        ...cur,
        settings: { ...cur.settings, tutorialState: [...cur.settings.tutorialState, key] },
      };
      set({ data: next, tutorialSeen: next.settings.tutorialState });
      queuePersist(next);
    },

    async ensureBakerMission() {
      return get().ensureJobMission('baker');
    },

    async ensureJobMission(jobId) {
      const cur = get().data;
      if (!cur) return null;
      // 다른 마을 인스턴스에서 시작한 옛 작업 세션이 남아 있으면 이 마을의 주문에 재연결하지 않는다(P0)
      const sessNow = get().baker;
      if (sessNow?.mode === 'order' && !sessionMatchesVillage(sessNow, cur)) return null;
      if (!hasShopForJob(cur, jobId)) return null;
      const existing = cur.missions.find((m) => m.jobId === jobId && m.status === 'open');
      if (existing) {
        // 개편 전에 받은 화실 주문이 현행 도구로 이행할 수 없으면(예: 사라진 밑그림·나무 조각·스탬프 조건)
        // ID(templateId)가 같아도 조건 자체를 현행 빠른 완성으로 판정해 교체한다. 기존 작품·보상·완료 수는 그대로 보존한다.
        if (jobId === 'artist' && !isArtistOrderFulfillable(existing.concreteConditions)) {
          const poolSet = ORDER_POOLS.artist;
          const doneCount = completedOrderCount(cur, jobId);
          const nextTpl = doneCount === 0 ? poolSet.first : poolSet.pool[(doneCount - 1) % poolSet.pool.length];
          const replacement = makeJobMissionFromTemplate(
            cur.village.id,
            cur.slot.slotId,
            jobId,
            {
              templateId: nextTpl.templateId,
              title: nextTpl.title,
              icon: nextTpl.icon,
              fromName: nextTpl.fromName,
              type: nextTpl.type,
              conditions: nextTpl.conditions,
              reward: nextTpl.reward,
            },
            cur.village.day,
          );
          const next: GameData = {
            ...cur,
            missions: [
              ...cur.missions.map((m) => (m.id === existing.id ? { ...m, status: 'expired' as const } : m)),
              replacement,
            ],
          };
          set({ data: next, baker: { mode: 'order', missionId: replacement.id, seedWorkId: null, villageInstanceId: currentInstanceIdOf(next) } });
          queuePersist(next);
          get().setToast('예전에 받은 화실 주문을 지금 도구에 맞는 새 주문으로 바꿨어요!', 'palette', 'info');
          return replacement;
        }
        // 호텔리어 주문이 요구하는 ‘작품 진열’ 조건의 작품이 앨범에 없으면(예: 그 작품을 지웠거나 아직 안 만듦) 풀 수 있는 다음 주문으로 바꾼다
        if (jobId === 'hotelier' && !isHotelierOrderFulfillable(existing.concreteConditions, cur.works)) {
          const poolSet = ORDER_POOLS.hotelier;
          const doneCount = completedOrderCount(cur, jobId);
          let cand = existing;
          for (let k = 0; k < poolSet.pool.length; k++) {
            const tpl = poolSet.pool[(doneCount - 1 + k + poolSet.pool.length) % poolSet.pool.length];
            if (!isHotelierOrderFulfillable(tpl.conditions, cur.works)) continue;
            cand = makeJobMissionFromTemplate(
              cur.village.id,
              cur.slot.slotId,
              jobId,
              { templateId: tpl.templateId, title: tpl.title, icon: tpl.icon, fromName: tpl.fromName, type: tpl.type, conditions: tpl.conditions, reward: tpl.reward },
              cur.village.day,
            );
            break;
          }
          if (cand.id !== existing.id) {
            const next: GameData = {
              ...cur,
              missions: [...cur.missions.map((m) => (m.id === existing.id ? { ...m, status: 'expired' as const } : m)), cand],
            };
            set({ data: next, baker: { mode: 'order', missionId: cand.id, seedWorkId: null, villageInstanceId: currentInstanceIdOf(next) } });
            queuePersist(next);
            get().setToast('지금 앨범에 있는 작품으로 할 수 있는 호텔리어 주문으로 바꿨어요!', 'hotel', 'info');
            return cand;
          }
        }
        set({ baker: { mode: 'order', missionId: existing.id, seedWorkId: null, villageInstanceId: currentInstanceIdOf(cur) } });
        return existing;
      }
      const poolSet = ORDER_POOLS[jobId] ?? ORDER_POOLS.baker;
      const completedCount = completedOrderCount(cur, jobId);
      let tpl = completedCount === 0 ? poolSet.first : poolSet.pool[(completedCount - 1) % poolSet.pool.length];
      // 호텔리어 — 작품 진열 조건의 작품이 아직 앨범에 없으면 그 주문을 건너뛰고 지금 풀 수 있는 주문을 고른다
      if (jobId === 'hotelier' && completedCount > 0 && !isHotelierOrderFulfillable(tpl.conditions, cur.works)) {
        for (let k = 1; k < poolSet.pool.length; k++) {
          const cand = poolSet.pool[(completedCount - 1 + k) % poolSet.pool.length];
          if (isHotelierOrderFulfillable(cand.conditions, cur.works)) {
            tpl = cand;
            break;
          }
        }
      }
      const mission = makeJobMissionFromTemplate(cur.village.id, cur.slot.slotId, jobId, {
        templateId: tpl.templateId,
        title: tpl.title,
        icon: tpl.icon,
        fromName: tpl.fromName,
        type: tpl.type,
        conditions: tpl.conditions,
        reward: tpl.reward,
      }, cur.village.day);
      const next: GameData = setCheckpoint({ ...cur, missions: [...cur.missions, mission] }, jobId as Screen);
      set({ data: next });
      queuePersist(next);
      return mission;
    },

    async completeOrder(title, payload) {
      const cur0 = get().data;
      const sess0 = get().baker;
      if (!cur0 || !sess0 || sess0.mode !== 'order' || !sess0.missionId) {
        return { ok: false, reason: 'mission_not_found', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      // 중복 클릭 방지: busy 중이면 거절
      if (get().busy) {
        return { ok: false, reason: 'already_completed', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      const jobHasShop = hasShopForJob(cur0, sess0.missionId ? cur0.missions.find((m) => m.id === sess0.missionId)?.jobId ?? 'baker' : 'baker');
      if (!jobHasShop) {
        return { ok: false, reason: 'no_shop', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      set({ busy: true });
      // 마을 진입 직후 ensureEventsToday 가 예약해 둔 저장이 남아 있을 수 있어, 먼저 비운 뒤의 revision 을 기준으로 삼는다
      await flushPersist();
      // flush 중 다른 탭과 충돌해 최신 저장을 다시 불러왔을 수 있다 — 기준을 새로 읽는다
      const liveCur = get().data;
      const sess = get().baker;
      if (!liveCur || !sess || sess.mode !== 'order' || !sess.missionId) {
        set({ busy: false });
        return { ok: false, reason: get().saveConflict ? 'slot_conflict' : 'mission_not_found', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      // 이 주문 세션이 지금 마을에서 시작된 것인지 대조한다 — 다른 탭에서 슬롯을 지우고 새 마을을 만든 뒤
      // 옛 세션으로 저장하면 옛 작품·보상이 새 마을에 섞인다(P0)
      if (!sessionMatchesVillage(sess, liveCur)) {
        await reloadLatestInternal(liveCur.slot.slotId);
        set({ busy: false });
        return { ok: false, reason: 'slot_conflict', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      const cur = liveCur;
      const baseRevision = slotRevision;
      // 같은 저장 시도(충돌 뒤 재시도 포함)에는 작품 ID를 고정해 실제로 커밋됐는지 대조할 수 있게 한다
      const attemptWorkId = sess.attemptWorkId ?? newAttemptWorkId(cur.slot.slotId);
      if (sess.attemptWorkId !== attemptWorkId) set({ baker: { ...sess, attemptWorkId } });
      const { data: applied, result } = applyMissionCompletion(cur, { missionId: sess.missionId, work: { title, payload }, workId: attemptWorkId });
      if (!result.ok) {
        if (result.reason === 'already_completed') {
          // '이미 완료된 주문' — 같은 시도의 작품이 실제 저장소에 커밋된 경우에만 성공으로 본다.
          // 다른 창이 같은 주문을 먼저 끝냈다면 이 작품은 저장되지 않은 것이므로 성공을 안내하지 않는다.
          let dbData: GameData | null = null;
          try {
            dbData = await loadGame(getDb(), cur.slot.slotId);
          } catch {
            dbData = null;
          }
          const savedWork = dbData?.works.find((w) => w.id === attemptWorkId) ?? cur.works.find((w) => w.id === attemptWorkId);
          if (savedWork && dbData) {
            const prev = committedOrderResults.get(attemptWorkId);
            const okResult: RewardResult = prev
              ? { ...prev, workId: savedWork.id }
              : { ok: true, checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: result.newLevel, workId: savedWork.id };
            set({ busy: false, data: dbData, lastReward: okResult, saveError: null, saveErrorKind: null, baker: get().baker ? { ...get().baker!, attemptWorkId: null } : get().baker });
            return okResult;
          }
          set({ busy: false });
          return { ok: false, reason: 'order_taken', checks: result.checks ?? [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: result.newLevel, workId: undefined };
        }
        set({ busy: false });
        return result;
      }
      // 실제 저장(IndexedDB)이 끝난 뒤에만 보상·작품을 확정한다. 실패하면 곡사 원래 상태(편집 가능)로 남는다.
      // v3 4단계: 이 가게에서 진행 중인 마을 소식 이벤트 단계도 방금 만든 작품으로 함께 해결한다.
      const missionJobId = cur.missions.find((m) => m.id === sess.missionId)?.jobId ?? (payload.kind as JobId);
      const workRef = { id: attemptWorkId, title, jobId: missionJobId };
      const workNow = Date.now();
      const advanced = advanceEventsForWork(applied, workRef, workNow);
      // v2.2 (축 6): 진행 중인 생활 이야기를 자동 인식(보고 버튼 없음) → 활동 +1(2회 오후·4회 저녁) → 새 발단 후보
      const storyAdv = advanceLifeStoryForWork(advanced.data, workRef, workNow);
      // v3.0: 연작 선택 참여(보탠 가게) → 활동·저녁이 되면 피날레 광장 무대·한 컷 자동 열기
      const seriesJoined = contributeSeriesForWork(storyAdv.data, workRef, workNow);
      const bumped = bumpDayPhase(seriesJoined, workNow);
      const finaleOpened = maybeOpenSeriesFinale(bumped, workNow);
      const triggered = triggerAfterWork(finaleOpened.data, workRef, workNow);
      const next = triggered.data;
      const newScenes: StoryScene[] = [
        ...storyAdv.resolved.map((s) => ({ kind: 'afterglow' as const, story: s })),
        ...(triggered.started ? [{ kind: 'prologue' as const, story: triggered.started }] : []),
      ];
      const outcome = await commitWithOutcome(next, baseRevision);
      set({ busy: false });
      if (outcome.ok) {
        committedOrderResults.set(attemptWorkId, { ...result, workId: attemptWorkId });
        const committed: GameData = { ...next, slot: { ...next.slot, revision: slotRevision } };
        const growth = growthCelebrationFrom(cur, next);
        set((st) => ({
          data: committed,
          lastReward: result,
          saveError: null,
          saveErrorKind: null,
          baker: get().baker ? { ...get().baker!, attemptWorkId: null } : get().baker,
          ...(advanced.completions.length > 0 ? { eventCelebration: advanced.completions[0] } : {}),
          ...(growth ? { growthCelebration: growth } : {}),
          ...(newScenes.length > 0 ? { storyQueue: [...st.storyQueue, ...newScenes] } : {}),
        }));
        if (advanced.readyEventId) get().setToast('부탁의 작품을 모두 만들었어요! 가게 크루에게 보고해 보세요!', 'check', 'good');
        else if (finaleOpened.opened && finaleOpened.title) get().setToast(`광장에 「${finaleOpened.title}」 무대가 열렸어요! 한 컷을 추억첩에 남겼어요.`, 'celebrate', 'good');
        return result;
      }
      const failBase = { ok: false, checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: result.newLevel, workId: undefined };
      if (outcome.conflict) return { ...failBase, reason: 'slot_conflict' };
      // 작품 저장 실패 — 상단 자동 저장 배너가 빈 데이터를 대신 저장해 거짓 성공을 내지 않도록 원인을 분리한다
      set({ saveErrorKind: 'work' });
      return { ...failBase, reason: 'save_failed' };
    },

    async saveFreeCreation(title, payload) {
      const cur0 = get().data;
      if (!cur0) {
        return { ok: false, reason: 'mission_not_found', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      if (get().busy) {
        return { ok: false, reason: 'already_completed', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      const targetJob: JobId = payload.kind;
      if (!hasShopForJob(cur0, targetJob)) {
        return { ok: false, reason: 'no_shop', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      set({ busy: true });
      await flushPersist();
      // flush 중 다른 탭과 충돌해 최신 저장(새 마을)을 다시 불러왔을 수 있다 — 옛 세션으로 저장하지 않게 대조한다(P0)
      const liveCur = get().data;
      const sess = get().baker;
      if (!liveCur) {
        set({ busy: false });
        return { ok: false, reason: get().saveConflict ? 'slot_conflict' : 'mission_not_found', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      if (sess && !sessionMatchesVillage(sess, liveCur)) {
        await reloadLatestInternal(liveCur.slot.slotId);
        set({ busy: false });
        return { ok: false, reason: 'slot_conflict', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      if (!hasShopForJob(liveCur, targetJob)) {
        set({ busy: false });
        return { ok: false, reason: 'no_shop', checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: 1 };
      }
      const baseRevision = slotRevision;
      const { data: applied, result } = applyFreeWork(liveCur, payload, title);
      if (!result.ok) {
        set({ busy: false });
        return result;
      }
      const cur = liveCur;
      // v3 4단계: 자유 창작으로 만든 작품도 이 가게의 마을 소식 이벤트 단계에 도움이 된다
      const workRef = { id: result.workId ?? newAttemptWorkId(cur.slot.slotId), title, jobId: targetJob };
      const workNow = Date.now();
      const advanced = advanceEventsForWork(applied, workRef, workNow);
      // v2.2: 진행 중인 생활 이야기 자동 인식 → 활동 +1 → 새 발단 후보
      const storyAdv = advanceLifeStoryForWork(advanced.data, workRef, workNow);
      // v3.0: 연작 선택 참여 → 활동·저녁이 되면 피날레 광장 무대·한 컷 자동 열기
      const seriesJoined = contributeSeriesForWork(storyAdv.data, workRef, workNow);
      const bumped = bumpDayPhase(seriesJoined, workNow);
      const finaleOpened = maybeOpenSeriesFinale(bumped, workNow);
      const triggered = triggerAfterWork(finaleOpened.data, workRef, workNow);
      const newScenes: StoryScene[] = [
        ...storyAdv.resolved.map((s) => ({ kind: 'afterglow' as const, story: s })),
        ...(triggered.started ? [{ kind: 'prologue' as const, story: triggered.started }] : []),
      ];
      const outcome = await commitWithOutcome(triggered.data, baseRevision);
      set({ busy: false });
      if (outcome.ok) {
        const committed: GameData = { ...triggered.data, slot: { ...triggered.data.slot, revision: slotRevision } };
        const growth = growthCelebrationFrom(cur, triggered.data);
        set((st) => ({
          data: committed,
          lastReward: result,
          saveError: null,
          saveErrorKind: null,
          ...(advanced.completions.length > 0 ? { eventCelebration: advanced.completions[0] } : {}),
          ...(growth ? { growthCelebration: growth } : {}),
          ...(newScenes.length > 0 ? { storyQueue: [...st.storyQueue, ...newScenes] } : {}),
        }));
        if (advanced.readyEventId) get().setToast('부탁의 작품을 모두 만들었어요! 가게 크루에게 보고해 보세요!', 'check', 'good');
        else if (finaleOpened.opened && finaleOpened.title) get().setToast(`광장에 「${finaleOpened.title}」 무대가 열렸어요! 한 컷을 추억첩에 남겼어요.`, 'celebrate', 'good');
        return result;
      }
      const failBase = { ok: false, checks: [], coinsGained: 0, xpGained: 0, leveledUp: false, newLevel: result.newLevel, workId: undefined };
      if (outcome.conflict) return { ...failBase, reason: 'slot_conflict' };
      set({ saveErrorKind: 'work' });
      return { ...failBase, reason: 'save_failed' };
    },

    async unlockItem(itemId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const { data: next, ok, reason } = domUnlockItem(cur, itemId);
      if (ok) {
        set({ data: next });
        queuePersist(next);
      }
      return { ok, reason };
    },

    async nextDay() {
      const cur = get().data;
      if (!cur) return;
      const now = Date.now();
      const bumped: GameData = {
        ...cur,
        village: { ...cur.village, day: cur.village.day + 1, updatedAt: now },
      };
      // v2.2 (축 6, D3-A): 새 날에는 구 자동 이벤트를 정리만 하고,
      // 새 이야기는 아침 손님(발단) 0~1명과 연작 다음 편 공개뿐이다 — 자동 ! 부탁 없음
      let next = resetDayPhase(bumped, now);
      // v3.0 — 다음 날 아침 광장 연출은 해제하고 한 컷·추억 카드만 남긴다
      next = clearPlazaStageForNewDay(next);
      next = ensureVillageEvents(next, now).data;
      const morning = morningAfterNight(next, now);
      next = morning.data;
      const seriesAdv = advanceSeries(next, now);
      next = seriesAdv.data;
      // v2.4: 집을 쓰는 마을이면 새 날 시작 시각을 기록한다(밤 일기의 ‘오늘’ 기준선)
      if (next.village.home) next = { ...next, village: { ...next.village, home: { ...homeStateOf(next.village), dayStartedAt: now } } };
      set((st) => ({
        data: next,
        ...(morning.story ? { storyQueue: [...st.storyQueue, { kind: 'prologue' as const, story: morning.story }] } : {}),
      }));
      queuePersist(next);
      sound.play('select');
      const openedSeries = seriesAdv.opened;
      if (openedSeries) {
        const ep = openedSeries.episodes.find((e) => e.ep === openedSeries.episode);
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 「${openedSeries.title}」 ${openedSeries.episode}일차 — ${ep?.line ?? ''}`, 'sun', 'good');
      } else if (seriesAdv.started) {
        const s0 = seriesAdv.started;
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 새 연작 「${s0.title}」가 시작됐어요 — ${s0.episodes[0]?.line ?? ''}`, 'sun', 'good');
      } else {
        get().setToast(`${next.village.day}일차 아침이 밝았어요! 오늘도 즐겁게 만들어 봐요.`, 'sun', 'good');
      }
    },

    dismissEventCelebration() {
      set({ eventCelebration: null });
    },

    openTableau(id) {
      set({ tableauViewId: id, modal: null });
    },

    closeTableau() {
      set({ tableauViewId: null });
    },

    dismissStoryScene() {
      set((st) => ({ storyQueue: st.storyQueue.slice(1) }));
    },

    async acceptStory(storyId) {
      const cur = get().data;
      if (!cur) return false;
      const res = acceptLifeStory(cur, storyId, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return false;
      }
      let next = res.data;
      if (res.resolved) {
        let resolvedData = bumpDayPhase(next, Date.now());
        const finale = maybeOpenSeriesFinale(resolvedData, Date.now());
        resolvedData = finale.data;
        set((st) => ({ data: resolvedData, storyQueue: [...st.storyQueue, { kind: 'afterglow' as const, story: res.resolved! }] }));
        queuePersist(resolvedData);
        if (finale.opened && finale.title) get().setToast(`광장에 「${finale.title}」 무대가 열렸어요! 한 컷을 추억첩에 남겼어요.`, 'celebrate', 'good');
        sound.play('fanfare');
        return true;
      }
      set({ data: next });
      queuePersist(next);
      sound.play('select');
      get().setToast('이야기를 마음에 담았어요! 수첩 ‘이야기’에 담았어요.', 'check', 'good');
      return true;
    },

    async declineStory(storyId) {
      const cur = get().data;
      if (!cur) return;
      const next = declineLifeStory(cur, storyId, Date.now());
      if (next === cur) return;
      set({ data: next });
      queuePersist(next);
      sound.play('tap');
      get().setToast('다음에 다시 들을게요!', 'heart', 'info');
    },

    async giftStory(storyId, workId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const now = Date.now();
      const res = giftLifeStory(cur, storyId, workId, now);
      if (!res.ok) {
        sound.play('softError');
        return { ok: false, reason: res.reason };
      }
      const bumped = bumpDayPhase(res.data, now);
      const finale = maybeOpenSeriesFinale(bumped, now);
      const next = finale.data;
      set((st) => ({
        data: next,
        ...(res.resolved ? { storyQueue: [...st.storyQueue, { kind: 'afterglow' as const, story: res.resolved }] } : {}),
      }));
      queuePersist(next);
      if (finale.opened && finale.title) get().setToast(`광장에 「${finale.title}」 무대가 열렸어요! 한 컷을 추억첩에 남겼어요.`, 'celebrate', 'good');
      sound.play('fanfare');
      return { ok: true };
    },

    async openStoryOffer(storyId) {
      const cur = get().data;
      if (!cur) return;
      const next = offerLifeStory(cur, storyId, Date.now());
      if (next === cur) return;
      set({ data: next });
      queuePersist(next);
    },

    talkToCrew(jobId, turn = 0) {
      const cur = get().data;
      if (!cur) return null;
      // 일상 대화는 저장·상한·날짜 카운트 어디에도 들어가지 않는다(무제한)
      return dailyTalkFor(cur, jobId, turn);
    },

    async dismissOpening() {
      const cur = get().data;
      if (!cur || cur.village.openingSeen) return;
      const next: GameData = { ...cur, village: { ...cur.village, openingSeen: true, updatedAt: Date.now() } };
      set({ data: next });
      queuePersist(next);
    },

    dismissGrowthCelebration() {
      set({ growthCelebration: null });
    },

    async editMemory(entryId, patch) {
      const cur = get().data;
      if (!cur) return;
      const next = domUpdateMemoryEntry(cur, entryId, patch, Date.now());
      if (next === cur) return;
      set({ data: next });
      queuePersist(next);
    },

    /** 마을 화면에 들어올 때 오늘의 소식 이벤트를 보장한다 — 새 이벤트가 생겼을 때만 저장한다 */
    ensureEventsToday() {
      const cur = get().data;
      if (!cur) return;
      if (cur.slot.slotId !== activeSlotId && activeSlotId !== null) return;
      const res = ensureVillageEvents(cur, Date.now());
      if (res.changed) {
        set({ data: res.data });
        queuePersist(res.data);
      }
    },

    async skipEventsToday() {
      const cur = get().data;
      if (!cur) return;
      const res = skipTodayEvents(cur, Date.now());
      if (res.skipped === 0) return;
      set({ data: res.data });
      queuePersist(res.data);
      sound.play('softError');
      get().setToast('오늘의 소식은 잠시 쉬어 갈게요. 내일 다시 새 소식이 와요!', 'sun', 'info');
    },

    async restartEventsToday() {
      const cur = get().data;
      if (!cur) return;
      const res = restartTodayEvents(cur, Date.now());
      if (res.changed) {
        set({ data: res.data });
        queuePersist(res.data);
        sound.play('select');
        get().setToast('오늘의 새 소식을 받았어요!', 'bell', 'good');
      }
    },

    async joinEventWithWork(eventId, workId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const res = domJoinEventWithWork(cur, eventId, workId, Date.now());
      if (!res.ok) return { ok: false, reason: res.reason };
      const growth = growthCelebrationFrom(cur, res.data);
      set({ data: res.data, ...(res.completion ? { eventCelebration: res.completion } : {}), ...(growth ? { growthCelebration: growth } : {}) });
      queuePersist(res.data);
      if (res.completion) sound.play('fanfare');
      else if (res.readyToReport) {
        sound.play('fanfare');
        get().setToast('부탁을 모두 해결했어요! 크루에게 보고하러 가요!', 'check', 'good');
      } else {
        sound.play('select');
        get().setToast('작품을 전했어요! 다음 단계가 기다리고 있어요!', 'check', 'good');
      }
      return { ok: true };
    },

    async acceptQuest(eventId) {
      const cur = get().data;
      if (!cur) return false;
      const res = acceptEventQuest(cur, eventId, Date.now());
      if (!res.ok) return false;
      set({ data: res.data });
      queuePersist(res.data);
      sound.play('select');
      get().setToast('부탁을 수락했어요! 「소식」 수첩에 담았어요.', 'check', 'good');
      return true;
    },

    async reportQuest(eventId) {
      const cur = get().data;
      if (!cur) return false;
      const res = reportEventQuest(cur, eventId, Date.now());
      if (!res.ok || !res.completion) {
        sound.play('softError');
        return false;
      }
      const growth = growthCelebrationFrom(cur, res.data);
      set({
        data: res.data,
        eventCelebration: res.completion,
        ...(growth ? { growthCelebration: growth } : {}),
        saveError: null,
        saveErrorKind: null,
      });
      queuePersist(res.data);
      sound.play('fanfare');
      return true;
    },

    async openFinaleParty(eventId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const res = completeFinaleEvent(cur, eventId, Date.now());
      if (!res.ok) return { ok: false, reason: res.reason };
      const growth = growthCelebrationFrom(cur, res.data);
      set({ data: res.data, ...(res.completion ? { eventCelebration: res.completion } : {}), ...(growth ? { growthCelebration: growth } : {}) });
      queuePersist(res.data);
      sound.play('fanfare');
      return { ok: true };
    },

    async inviteGuest(guestId, jobId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const res = inviteGuestToday(cur, { guestId, jobId }, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return { ok: false, reason: res.reason };
      }
      set({ data: res.data });
      queuePersist(res.data);
      sound.play('select');
      return { ok: true };
    },

    async togglePlazaWork(workId) {
      const cur = get().data;
      if (!cur) return { ok: false, on: false, count: 0, reason: 'no_data' };
      const res = togglePlazaDisplay(cur, workId, Date.now());
      if (res.ok) {
        set({ data: res.data });
        queuePersist(res.data);
        sound.play(res.on ? 'place' : 'remove');
      }
      return { ok: res.ok, on: res.on, count: res.count, reason: res.reason };
    },

    async wearWorkOn(residentId, workId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const res = domWearWork(cur, residentId, workId, Date.now());
      if (!res.ok) {
        sound.play('softError');
        return { ok: false, reason: res.reason };
      }
      set({ data: res.data });
      queuePersist(res.data);
      sound.play(workId ? 'fanfare' : 'pop');
      return { ok: true };
    },

    selectPlacement(id) {
      set({ selectedPlacementId: id });
    },

    async addPlacement(itemId, x, y, rotation, surface) {
      const cur = get().data;
      if (!cur) return false;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      if (!buildingId) return false;
      const { data: next, ok, reason } = domAddPlacement(cur, buildingId, itemId, x, y, rotation, surface);
      if (!ok) {
        if (reason === 'not_unlocked') get().setToast('아직 열리지 않은 가구예요. 상점에서 열어 봐요!', 'lock', 'soft');
        return false;
      }
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const history = { past: [...get().history.past.slice(-29), prevBuilding], future: [] };
      set({ data: next, history });
      queuePersist(next);
      return true;
    },

    async addTabletopPlacement(itemId, hostPlacementId, slot) {
      const cur = get().data;
      if (!cur) return false;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      if (!buildingId) return false;
      const { data: next, ok, reason } = domAddTabletopPlacement(cur, buildingId, itemId, hostPlacementId, slot);
      if (!ok) {
        if (reason === 'not_unlocked') get().setToast('아직 열리지 않은 소품이에요. 상점에서 열어 봐요!', 'lock', 'soft');
        return false;
      }
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const history = { past: [...get().history.past.slice(-29), prevBuilding], future: [] };
      set({ data: next, history });
      queuePersist(next);
      return true;
    },

    async movePlacement(placementId, x, y, rotation, recordHistory = true) {
      const cur = get().data;
      if (!cur) return false;
      const { data: next, ok, reason } = domMovePlacement(cur, placementId, x, y, rotation);
      if (!ok) {
        get().setToast(moveFailText(reason), 'info', 'soft');
        return false;
      }
      const pl = cur.placements.find((p) => p.placementId === placementId);
      const buildingId = pl?.buildingId ?? activeBuildingIdOf(cur, get().activeJobId);
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const history = recordHistory
        ? { past: [...get().history.past.slice(-29), prevBuilding], future: [] }
        : get().history;
      set({ data: next, history });
      queuePersist(next);
      return true;
    },

    async movePlacementToTabletop(placementId, hostPlacementId, slot) {
      const cur = get().data;
      if (!cur) return false;
      const { data: next, ok, reason } = domMoveTabletopPlacement(cur, placementId, hostPlacementId, slot);
      if (!ok) {
        get().setToast(moveFailText(reason), 'info', 'soft');
        return false;
      }
      const pl = cur.placements.find((p) => p.placementId === placementId);
      const buildingId = pl?.buildingId ?? activeBuildingIdOf(cur, get().activeJobId);
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const history = { past: [...get().history.past.slice(-29), prevBuilding], future: [] };
      set({ data: next, history });
      queuePersist(next);
      return true;
    },

    async rotatePlacement(placementId) {
      const cur = get().data;
      if (!cur) return false;
      const { data: next, ok, reason } = domRotatePlacement(cur, placementId);
      if (!ok) {
        if (reason === 'occupied' || reason === 'out_of_bounds') get().setToast('여기서는 돌리면 자리가 좁아요!', 'info', 'soft');
        return false;
      }
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      set({ data: next, history: { past: [...get().history.past.slice(-29), prevBuilding], future: [] } });
      queuePersist(next);
      return true;
    },

    async removePlacement(placementId) {
      const cur = get().data;
      if (!cur) return;
      const pl = cur.placements.find((p) => p.placementId === placementId);
      const buildingId = pl?.buildingId ?? activeBuildingIdOf(cur, get().activeJobId);
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const next = domRemovePlacement(cur, placementId);
      const selected = get().selectedPlacementId;
      // 상판 받침 가구를 치우면 그 위 소품도 함께 사라진다 — 없어진 배치를 선택한 채로 두지 않는다
      const selectedGone = selected === placementId || !next.placements.some((p) => p.placementId === selected);
      set({
        data: next,
        selectedPlacementId: selectedGone ? null : selected,
        history: { past: [...get().history.past.slice(-29), prevBuilding], future: [] },
      });
      queuePersist(next);
    },

    async undoPlacement() {
      const cur = get().data;
      const { past, future } = get().history;
      if (!cur || past.length === 0) return;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      const prev = past[past.length - 1];
      const curBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const next: GameData = {
        ...cur,
        placements: [...cur.placements.filter((p) => p.buildingId !== buildingId), ...prev],
      };
      set({
        data: next,
        history: { past: past.slice(0, -1), future: [curBuilding, ...future].slice(0, 30) },
        selectedPlacementId: null,
      });
      queuePersist(next);
    },

    async redoPlacement() {
      const cur = get().data;
      const { past, future } = get().history;
      if (!cur || future.length === 0) return;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      const nextState = future[0];
      const curBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const next: GameData = {
        ...cur,
        placements: [...cur.placements.filter((p) => p.buildingId !== buildingId), ...nextState],
      };
      set({
        data: next,
        history: { past: [...past, curBuilding], future: future.slice(1) },
        selectedPlacementId: null,
      });
      queuePersist(next);
    },

    async resetLayout() {
      const cur = get().data;
      if (!cur) return;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      if (!buildingId) return;
      const prevBuilding = cur.placements.filter((p) => p.buildingId === buildingId);
      const next = domResetLayout(cur, buildingId, cur.slot.slotId);
      set({
        data: next,
        selectedPlacementId: null,
        history: { past: [...get().history.past.slice(-29), prevBuilding], future: [] },
      });
      queuePersist(next);
    },

    async applyThemeItem(itemId) {
      const cur = get().data;
      if (!cur) return false;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      if (!buildingId) return false;
      const { data: next, ok } = applyTheme(cur, buildingId, itemId);
      if (ok) {
        set({ data: next });
        queuePersist(next);
      }
      return ok;
    },

    async renameWork(workId, title) {
      const cur = get().data;
      if (!cur) return;
      const next = domRenameWork(cur, workId, title);
      set({ data: next });
      queuePersist(next);
    },

    async deleteWork(workId) {
      const cur = get().data;
      if (!cur) return;
      const next = domDeleteWork(cur, workId);
      // v1.1 — 편집 중인 호텔 객실 임시 저장본(activityDrafts)에 남은 삭제 작품 참조도 함께 정리한다
      const drafts = get().activityDrafts;
      let draftsChanged = false;
      const nextDrafts: typeof drafts = {};
      type Pl = { kind?: string; workId?: string };
      const cleanList = (list: Pl[]) => list.filter((p) => !(p.kind === 'work' && p.workId === workId));
      for (const [k, d] of Object.entries(drafts)) {
        const dd = d.data as { placements?: Pl[]; history?: Pl[][] } | undefined;
        if (d.jobId === 'hotelier' && dd && Array.isArray(dd.placements) && dd.placements.some((p) => p.kind === 'work' && p.workId === workId)) {
          nextDrafts[k] = {
            ...d,
            data: {
              ...dd,
              placements: cleanList(dd.placements),
              ...(Array.isArray(dd.history) ? { history: dd.history.map((snap) => (Array.isArray(snap) ? cleanList(snap) : snap)) } : {}),
            },
          };
          draftsChanged = true;
        } else {
          nextDrafts[k] = d;
        }
      }
      set(draftsChanged ? { data: next, activityDrafts: nextDrafts } : { data: next });
      queuePersist(next);
    },

    async renameShop(name) {
      const cur = get().data;
      const buildingId = cur ? activeBuildingIdOf(cur, get().activeJobId) : undefined;
      if (!cur || !buildingId) return '';
      const { data: next, name: saved } = domRenameShop(cur, buildingId, name);
      set({ data: next });
      queuePersist(next);
      return saved;
    },

    async moveBuilding(jobId, plotId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_data' };
      const res = moveBuildingToPlot(cur, jobId, plotId);
      if (res.ok) {
        set({ data: res.data });
        queuePersist(res.data);
      }
      return { ok: res.ok, reason: res.reason, swappedWith: res.swappedWith };
    },

    openBuildShop(plotId) {
      const cur = get().data;
      if (!cur) return;
      const info = shopGrowthInfo(cur);
      if (!info.canGrow || !info.remainingJobs.length) return;
      sound.play('tap');
      set({ modal: 'build', buildPlotId: plotId });
    },

    closeBuildShop() {
      sound.play('tap');
      set({ modal: null, buildPlotId: null });
    },

    beginBuildShop(jobId, shopName) {
      const cur = get().data;
      const plotId = get().buildPlotId;
      if (!cur || !plotId) return;
      const info = shopGrowthInfo(cur);
      if (!info.affordable || !info.remainingJobs.includes(jobId)) {
        sound.play('softError');
        get().setToast(info.affordable ? '지금은 이 직업을 고를 수 없어요.' : `코인이 ${info.cost ?? 0}개 필요해요! 미니게임으로 모아 봐요.`, 'info', 'soft');
        return;
      }
      sound.play('select');
      set({
        modal: null,
        buildPlotId: null,
        screen: 'create-resident',
        draft: {
          slotId: cur.slot.slotId,
          villageName: cur.village.name,
          jobId,
          shopName,
          plotId,
          mode: 'new-shop',
          residentName: crewPresetFor(jobId, cur.residents.filter((r) => !r.isGuide).map((r) => r.name)).name,
          appearance: defaultAppearanceForJob(jobId),
        },
      });
    },

    async confirmBuildShop() {
      const cur = get().data;
      const d = get().draft;
      if (!cur || !d || d.mode !== 'new-shop' || !d.plotId) return false;
      return commitBuildShop(cur, d.plotId, d.jobId, d.shopName, { name: d.residentName, appearance: d.appearance });
    },

    async buildShopWithPreset(jobId, shopName) {
      const cur = get().data;
      const plotId = get().buildPlotId;
      if (!cur || !plotId) return false;
      const info = shopGrowthInfo(cur);
      if (!info.affordable || !info.remainingJobs.includes(jobId)) {
        sound.play('softError');
        get().setToast(info.affordable ? '지금은 이 직업을 고를 수 없어요.' : `코인이 ${info.cost ?? 0}개 필요해요! 미니게임으로 모아 봐요.`, 'info', 'soft');
        return false;
      }
      const preset = crewPresetFor(jobId, cur.residents.filter((r) => !r.isGuide).map((r) => r.name));
      sound.play('select');
      return commitBuildShop(cur, plotId, jobId, shopName, { name: preset.name, appearance: preset.appearance });
    },

    async requestNewVillage() {
      await get().backToTitle();
      set({ titleSlotPick: true });
    },

    consumeTitleSlotPick() {
      set({ titleSlotPick: false });
    },

    async setPlayerPos(col, row) {
      const cur = get().data;
      if (!cur) return false;
      const buildingId = activeBuildingIdOf(cur, get().activeJobId);
      if (!buildingId) return false;
      if (!canPlayerStandAt(cur, buildingId, col, row)) return false;
      const next: GameData = {
        ...cur,
        buildings: cur.buildings.map((b) => (b.id === buildingId ? { ...b, playerPos: { col, row } } : b)),
      };
      set({ data: next });
      queuePersist(next);
      return true;
    },

    async displayWork(workId) {
      const cur = get().data;
      const work = cur?.works.find((w) => w.id === workId);
      const buildingId = cur?.buildings.find((b) => b.jobId === (work?.jobId ?? get().activeJobId))?.id ?? cur?.buildings[0]?.id;
      if (!cur || !buildingId) return { ok: false, reason: 'no_building', count: 0 };
      const res = domDisplayWork(cur, buildingId, workId);
      if (res.ok) {
        set({ data: res.data });
        queuePersist(res.data);
      }
      return { ok: res.ok, reason: res.reason, count: res.count };
    },

    async removeDisplayedWork(workId) {
      const cur = get().data;
      const work = cur?.works.find((w) => w.id === workId);
      const buildingId = cur?.buildings.find((b) => b.jobId === (work?.jobId ?? get().activeJobId))?.id ?? cur?.buildings[0]?.id;
      if (!cur || !buildingId) return;
      const res = domRemoveDisplayedWork(cur, buildingId, workId);
      if (res.ok) {
        set({ data: res.data });
        queuePersist(res.data);
      }
    },

    async giftWork(workId, residentId) {
      const cur = get().data;
      if (!cur) return { ok: false, reason: 'no_work', xpGained: 0, affinity: 0, residentName: '', line: '' };
      const { data: next, result } = domGiftWork(cur, workId, residentId);
      if (result.ok) {
        set({ data: next });
        queuePersist(next);
      }
      return result;
    },

    async updateSettings(partial) {
      const cur = get().data;
      if (!cur) return;
      const next: GameData = { ...cur, settings: { ...cur.settings, ...partial } };
      set({ data: next });
      applyAudioSettings(next);
      queuePersist(next);
    },

    async exportBackup(opts) {
      const cur = get().data;
      if (!cur) return null;
      // 작품 저장 실패 상태의 데이터는 저장소가 아니라 화면(메모리)이 최신이다 — 빈 자동 저장을 다시 시도하지 않는다
      if (get().saveErrorKind !== 'work') queuePersist(cur);
      await flushPersist();
      const state = get();
      const latestMemory = state.data ?? cur;
      const unsaved = !!state.saveError || state.saveConflict || !!pendingSave;
      try {
        if (opts?.compact) {
          // 저장이 밀려도 화면의 최신 코인·진행 상태를 기준으로 내보낸다
          const source = unsaved ? latestMemory : (await loadGame(getDb(), cur.slot.slotId)) ?? latestMemory;
          return buildCompactBackupForExport(source);
        }
        if (unsaved) return JSON.stringify(buildBackup(latestMemory), null, 2);
        return await exportBackupText(getDb(), cur.slot.slotId);
      } catch {
        return null;
      }
    },

    async importBackup(text, slotId, opts) {
      await flushPersist();
      const res = await importBackupText(getDb(), text, slotId, { legacySize: opts?.legacySize, expectedSlotState: opts?.expected });
      if (res.ok) {
        if (unsavedTitleCache && unsavedTitleCache.slotId === slotId) unsavedTitleCache = null;
        await refreshSlotsInternal();
        const active = get().data;
        if (active && active.slot.slotId === slotId && res.data) {
          applyAudioSettings(res.data);
          setRevisionFromData(res.data);
          const playerJob = homeJobIdOf(res.data);
          set({ data: res.data, screen: 'village', activeJobId: isOpenJob(playerJob) ? playerJob : 'baker', baker: null, modal: null, selectedPlacementId: null, history: { past: [], future: [] }, saveConflict: false, saveConflictMissing: false, saveError: null, saveErrorKind: null, eventCelebration: null, growthCelebration: null });
          playScreenMusic('village');
        }
      } else if (res.conflict) {
        // 그사이 다른 탭이 슬롯을 바꿨거나 새 마을을 만들었다 — 목록을 새로 읽고, 열려 있는 슬롯이면 최신을 다시 불러온다
        await refreshSlotsInternal();
        const active = get().data;
        if (active && active.slot.slotId === slotId) {
          await reloadLatestInternal(slotId);
        }
      }
      return { ok: res.ok, errors: res.errors, ...(res.conflict ? { conflict: true } : {}) };
    },

    async retrySave() {
      // 타이틀로 돌아온 뒤에도 저장 실패로 보관한 최신 메모리 상태가 있으면 그것을 다시 저장한다
      const cachedEntry = unsavedTitleCache && unsavedTitleCache.slotId === activeSlotId ? unsavedTitleCache : null;
      const cached = cachedEntry?.data ?? null;
      const cur = get().data ?? cached;
      if (!cur) return false;
      // 작품 저장 실패를 상단 배너의 일반 저장으로 대신 처리하면 빈 데이터 저장이 성공으로 보인다 — 작품 화면에서 다시 저장하게 안내만 한다
      if (get().saveErrorKind === 'work') {
        get().setToast('작품 화면의 [다시 저장]을 눌러 주세요.', 'info', 'info');
        return false;
      }
      if (get().saveConflict) return false;
      await flushPersist();
      set({ saving: true });
      // 보관본은 '그 저장본 위에서 만든 메모리 상태'일 때만 저장한다 — 그 사이 다른 탭이 슬롯을 지우거나 새 마을을 만들었으면
      // 옛 작품·보상이 새 마을에 섞이지 않도록 저장소가 막는다(기대 상태 = 보관본이 기반으로 삼은 슬롯)
      const expectedState: SlotExpectation | undefined = cachedEntry && !get().data
        ? {
            slotId: cachedEntry.slotId,
            exists: true,
            villageId: cachedEntry.villageId,
            revision: cachedEntry.baseRevision,
            ...(cachedEntry.instanceId ? { villageInstanceId: cachedEntry.instanceId } : {}),
          }
        : undefined;
      const outcome = await attemptSave(cur, cachedEntry && !get().data ? cachedEntry.baseRevision : slotRevision, expectedState);
      set({ saving: false });
      if (outcome.ok) {
        if (get().screen === 'title') await refreshSlotsInternal();
        get().setToast('저장했어요!', 'check', 'good');
      } else if (outcome.conflict) {
        // 다른 탭에서 이 슬롯을 바꿨다 — 옛 보관본을 버리고 타이틀 목록을 최신으로 보여 준다
        if (get().screen === 'title') {
          set({ data: null, saveConflict: false, saveConflictMissing: false, saveError: null, saveErrorKind: null });
          await refreshSlotsInternal();
        }
        get().setToast('다른 곳에서 이 마을이 바뀌었어요. 최신 저장을 불러왔어요.', 'info', 'soft');
      }
      return outcome.ok;
    },

    async reloadLatestSave() {
      const sid = get().data?.slot.slotId ?? activeSlotId;
      const res = await reloadLatestInternal(sid);
      // 최신 저장이 있으면 불러오고 안내를 닫는다 · 슬롯이 삭제됐으면 안내를 유지한다(확인 → 타이틀)
      if (res === 'loaded') set({ saveConflict: false, saveConflictMissing: false });
    },

    dismissSaveConflict() {
      if (get().saveConflictMissing) {
        // 다른 탭에서 슬롯을 지웠다 — 오래된 메모리로 다시 덮어쓰지 않고 타이틀로 돌아가 슬롯 목록을 새로 읽는다
        activeSlotId = null;
        slotRevision = 0;
        slotInstanceId = null;
        pendingSave = null;
        set({
          saveConflict: false,
          saveConflictMissing: false,
          data: null,
          screen: 'title',
          baker: null,
          activityDrafts: {},
          lastReward: null,
          eventCelebration: null,
          growthCelebration: null,
          selectedPlacementId: null,
          modal: null,
          history: { past: [], future: [] },
        });
        void refreshSlotsInternal();
        sound.play('whoosh');
        playScreenMusic('title');
        return;
      }
      set({ saveConflict: false });
    },

    clearSaveError() {
      set({ saveError: null, saveErrorKind: null });
    },

    async _saveNow(next) {
      if (next) set({ data: next });
      queuePersist(next ?? get().data);
      await flushPersist();
    },
  };
});

/** 디버그·검증용 전역 핸들 */
export function installDebugHandle(): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __MY_TOWN__?: unknown }).__MY_TOWN__ = {
    getState: () => useGame.getState(),
    getData: () => useGame.getState().data,
  };
}
