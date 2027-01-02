/**
 * 『작은 마을』 데이터 모델 — GDD v1.0 §9.2 기준
 * 모든 저장 레코드는 순수 JSON 직렬화 가능한 구조만 사용한다.
 */

// v2 (2026-12-28): 빵집 단면 케이크 실험실 · 동물병원 맞춤 영양제 실험실 개편 — 이전 버전 저장은 첫 실행 시 자동 초기화한다
export const SCHEMA_VERSION = 2;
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
  | 'stargazer'
  | 'firefighter'
  | 'teacher'
  | 'hotelier';

export type EngineId = 'A' | 'B' | 'C' | 'D';
export type SurfaceId = 'floor' | 'wall' | 'table';
/** 소품을 어디에 놓을 수 있는지 — 'tabletop' 이면 평평한 상판(테이블·책상·카운터 등) 위에 올릴 수 있다 */
export type ItemPlacement = 'floor' | 'tabletop';

/**
 * 평평한 상판이 있는 가구의 윗면 정의 — 가구 그림(스프라이트 상자) 기준 0~1 정규화 좌표.
 * 상판 위 소품은 (u,v) ∈ [-1,1]² 정규화 좌표로 자리를 잡는다 (u=가로 반지름, v=세로 반지름).
 */
export interface SurfaceTop {
  /** 상판 윗면 중심 (그림 폭·높이 대비 0~1) */
  cx: number;
  cy: number;
  /** 상판 윗면의 가로·세로 반지름 (그림 폭·높이 대비) */
  halfW: number;
  halfH: number;
  /** 상판 모양 — 'round' = 동그란 상판(타원), 'rect' = 네모 상판(아이소메트릭 마름모) */
  shape: 'round' | 'rect';
  /** 상판 위 소품의 기준 높이 — 받침 가구 그림 높이 대비 배율 */
  itemScale: number;
  /** 상판 위 소품 자리 — 정규화 (u,v). u=가로, v=세로(양수=앞쪽) */
  slots: Array<{ u: number; v: number }>;
}
export type ItemCategory = 'equipment' | 'furniture' | 'rug' | 'decor' | 'plant' | 'wallpaper' | 'floor';
export type LayerId = 'wall' | 'ground' | 'object';
export type Rotation = 0 | 90 | 180 | 270;

export interface SaveSlot {
  slotId: SlotId;
  schemaVersion: number;
  updatedAt: number;
  villageId: string;
  lastCheckpoint: { screen: string; savedAt: number };
  /** 저장 버전(낙관적 동시성 검사) — 저장할 때마다 1씩 오른다. 오래된 탭의 저장은 거절된다. */
  revision?: number;
  /** 이 슬롯에 담긴 마을 인스턴스의 고유 ID — 슬롯을 지우고 새 마을을 만들면 새 값이 되어,
   *  revision 이 1부터 다시 시작해도 이전 탭의 저장을 SlotConflictError 로 막는다. */
  villageInstanceId?: string;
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
  /** 'empty' = 빈 마을(빈터 10곳)에서 첫 가게 하나로 시작해 코인을 모아 가게를 늘리는 성장 마을.
   *  없거나 'full' 이면 예전 저장(처음부터 4개 가게)과 같은 방식이다. */
  startMode?: 'empty' | 'full';
  /** 플레이어가 조종하는 주인공 주민 ID — 주민 저장 순서가 바뀌어도 주인공이 바뀌지 않게 명시한다 */
  protagonistId?: string;
  /** 직업별 누적 완료 주문 수 — 주문 기록을 요약(정리)해도 다음 주문 순서를 유지한다 */
  orderCounts?: Partial<Record<JobId, number>>;
  /** v3 3+4단계: 마을 광장에 전시 중인 작품 ID 목록 (최대 MAX_PLAZA_DISPLAY 개). 없으면 전시 없음 */
  plazaDisplay?: string[];
  /** v3 4단계: 취향 손님 단골 도장·작품 기억 (guestId → 기록). 없으면 빈 기록 */
  guestStamps?: Record<string, GuestStamp>;
  /** v3 4단계: '오늘의 마을 소식' 이벤트 진행 상태 — 캐릭터 이동·산책과 분리해 저장한다 */
  villageEvents?: VillageEventsState;
  /** v3 5단계: 마을 추억첩 — 이벤트 완료·마을 성장·첫 작품·단골 달성 같은 순간의 경량 스냅샷 (최신 MAX_MEMORY_ENTRIES 개) */
  memoryBook?: MemoryEntry[];
  /** v3 5단계: 마지막으로 기록한 마을 성장 단계(1~4) — 광장 분수·노점·작은 무대 같은 풍경을 정한다 */
  growthLevel?: number;
  /** 2차 개편(동물병원 영양제 실험실): 발견한 영양제·레시피 도감 기록 (최신 MAX_VET_CODEX 개) */
  vetCodex?: VetCodexEntry[];
  /** 4차 개편(농부 교배 실험실): 발견한 교배 작물 도감 기록 */
  farmerCodex?: FarmerCodexEntry[];
  /** 2차 개편(동물병원): 완치돼 마을에 놀러 오는 동물 친구 목록 (동물별 최신 1건, 최대 4마리) */
  curedVisitors?: CuredVisitor[];
  /** v2.2(Phase 1): 하루 시간대 상태 — 아침 → 활동 2회 오후 → 활동 4회 저녁. 없으면 활동 수로 계산 */
  dayPhase?: DayPhase;
  /** v2.2(Phase 1): 오늘의 활동 횟수 (작품 완성·이야기 완료·손님 맞이). 하루가 바뀌면 0 */
  dayActions?: number;
  /** v2.2(Phase 1): 서사형 생활 사건 엔진 — 발단→동기→여운 이야기와 연작 골격. 없으면 빈 상태 */
  lifeStories?: LifeStoriesState;
  /** v2.2(Phase 1): 새 마을 첫 오프닝 인사를 봤는지 */
  openingSeen?: boolean;
  /** v2.3(Phase 2 · 축 3): 10개 직업 창작품의 ‘마을 흔적’ 설정 — 없으면 전부 최신 작품 파생 */
  traces?: VillageTraces;
  /** v2.4(Phase 3 · 축 1): 주인공의 집 — 없으면 읽을 때 기본값(HOME_DEFAULTS)으로 채운다 */
  home?: HomeState;
  /** v3.0(Phase 4 · 축 2): ‘그날의 한 컷’ 추억첩 — 참여한 가게만으로 완성된 장면 스냅샷 (최신 MAX_TABLEAUX 장) */
  tableaux?: SavedTableau[];
  /** v3.0(Phase 4 · 축 2): 지금 실제 광장에 걸려 있는 무대 연출 — 그날 하루만 유지, 다음 날이면 해제 */
  plazaStage?: PlazaStage | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * v2.3 (Phase 2 · 축 3) — 10개 직업 창작품의 ‘마을 흔적’.
 *  규칙: “가게에서 작품을 만들면, 그 작품은 마을의 한 곳에 반드시 흔적을 남긴다.”
 *  흔적은 대부분 파생(그 직업의 가장 최근 작품)이라 저장하지 않는다 — 저장은 선택 필드 `picks` 뿐.
 *  `picks[kind]` 가 살아 있는 작품이면 그 작품을, 없으면 그 직업의 가장 최근 작품을 흔적으로 보여 준다.
 *  작품이 지워지면 자동으로 다음 최신으로 넘어가고, 없으면 흔적도 사라진다(오류 없음).
 */
export interface VillageTraces {
  /** 직업별로 ‘이 작품을 흔적으로’ 고정(선택). 없으면 그 직업의 가장 최근 작품을 쓴다 */
  picks?: Partial<Record<WorkKind, string>>;
  updatedAt?: number;
}

/** v2.2 — 하루 시간대 (조명 연출은 v2.4 Phase 3, 상태 기준은 Phase 1부터) */
export type DayPhase = 'morning' | 'afternoon' | 'evening';

/** v2.4(Phase 3 · 축 1) — 밤 일기 한 장. 오늘 저장된 사실에서만 만든다(지어낸 문장 없음) */
export interface NightDiaryEntry {
  /** 'diary-d{day}' — 한 날에 일기 한 장 */
  id: string;
  day: number;
  /** 정확히 2~3줄 (각 48자 이내) */
  lines: string[];
  createdAt: number;
  /** 그날의 대표 작품 미니 토큰(없으면 null) — 원본을 지워도 일기 카드가 그대로 보인다 */
  workToken?: MemoryWorkToken | null;
}

/**
 * v2.4(Phase 3 · 축 1) — 주인공의 집.
 *  · 가게(`data.buildings`·`data.placements`)와 분리해 `village.home` 에 저장한다(가짜 건물을 만들지 않는다).
 *  · 없으면 읽을 때 기본값으로 채우고, 첫 사용 때 저장한다 — 옛 세이브·옛 백업 100% 호환.
 */
export interface HomeState {
  /** 벽지·바닥 ItemDefinition id (기존 wp_* / fl_* 만) */
  wallpaper: string;
  floor: string;
  /** 집 안 가구 배치 — 기존 Placement 모양 그대로, buildingId 는 상수 'home' */
  placements: Placement[];
  /** 벽 액자 4칸에 걸어 둔 내 작품 ID (삭제된 작품은 읽을 때 자동 제외) */
  displayWorkIds?: string[];
  /** 추억 게시판 4칸에 핀한 memoryBook 카드 id */
  pinMemoryIds?: string[];
  /** 지난 밤 일기 보관함 (최신 HOME_DIARY_KEEP = 14장) */
  diaries?: NightDiaryEntry[];
  /** 마지막으로 하루 마무리를 한 날(day) */
  lastNightDay?: number;
  /** 마지막 하루 마무리 시각(ms) — “오늘 만든 작품” 판정의 기준선 */
  lastNightAt?: number;
  /** 이번 날이 시작된 시각(ms) — 하루 마무리로 새 날이 시작될 때 기록한다 */
  dayStartedAt?: number;
}

/** 생활 이야기 단계 — 발단(prologue) → 동기·참여(offer) → 진행(active) → 여운 완료(done) / 접기(dropped) */
export type LifeStoryStage = 'prologue' | 'offer' | 'active' | 'done' | 'dropped';
/** 발단의 종류 */
export type LifeStoryPrologueKind = 'shop-open' | 'work-made' | 'guest-visit' | 'evening' | 'talk' | 'morning' | 'series';
/** 참여 방식 — 'make' 작품 만들기 · 'gift' 이미 만든 작품 선물 · 'join' 대화로 참여만 */
export type LifeStoryAcceptKind = 'make' | 'gift' | 'join';

export interface LifeStoryPrologue {
  kind: LifeStoryPrologueKind;
  /** 이야기를 꺼낸 가게(크루) — 손님이 꺼낸 이야기면 null */
  speakerJobId: JobId | null;
  guestId?: string | null;
  /** 1~2문장. 먼저 일어난 작은 사건만 말한다(부탁 금지) */
  line: string;
  day: number;
  /** 플레이어가 이 발단 장면을 봤는지 */
  seen?: boolean;
}

export interface LifeStoryMotive {
  /** 부탁하는 가게(크루) */
  fromJobId: JobId;
  /** 부탁을 위해 찾아갈 가게 */
  aboutJobId?: JobId | null;
  /** 그 인물(크루) — 여운 반응의 주인공 */
  aboutResidentId?: string | null;
  /** 왜 이 부탁을 하는지(인물·상황·감정)가 담긴 한 줄 */
  line: string;
  acceptKind?: LifeStoryAcceptKind;
}

export interface LifeStoryAfterglow {
  /** 해결 순간 반응하는 인물의 한 줄 */
  reactLine: string;
  /** 마을 변화 한 줄 */
  worldLine: string;
  /** 추억첩에 남는 ‘이야기 한 줄’ */
  memoryLine: string;
  /** 다음 날 다시 만나면 그 인물이 건네는 기억 대사 */
  tomorrowLine?: string;
  /** 흔적이 바뀌는 직업 (v2.3 Phase 2에서 사용) */
  trace?: WorkKind | null;
  /** 한 컷이 만들어지면 (v3.0 Phase 4에서 사용) */
  tableauId?: string | null;
  done?: boolean;
  doneDay?: number;
}

/** 생활 이야기 한 편 — 발단→동기→여운 3단 미니 서사. steps 가 비면 부탁 없는 사건 */
export interface LifeStory {
  id: string;
  templateId: string;
  title: string;
  stage: LifeStoryStage;
  prologue: LifeStoryPrologue;
  motive: LifeStoryMotive | null;
  /** 부탁 단계 — 기존 EventStep 구조 재사용 */
  steps: EventStep[];
  step: number;
  afterglow: LifeStoryAfterglow;
  /** 어떤 작품에서 이어졌는지(여운·중복 방지) */
  fromWorkId?: string | null;
  fromWorkKind?: WorkKind | null;
  /** 연작에서 파생된 편이면 그 id */
  seriesId?: string | null;
  reward: { coins: number; xp: number };
  createdAt: number;
  updatedAt: number;
  day: number;
}

/** 며칠 이어지는 짧은 연작의 한 편 */
export interface StorySeriesEpisode {
  ep: number;
  day: number;
  line: string;
  seen: boolean;
  playerJoined: boolean;
  jobId?: JobId | null;
}

/**
 * v3.0 (Phase 4 · 축 2) — 광장 무대 · 한 컷(Tableau) 기록.
 *  · 실제 마을 광장이 그 사건의 무대가 되고, ‘한 컷’은 그 순간을 남기는 기록 수단이다.
 *  · 참여하지 않은 직업의 자리는 빈 슬롯·점선·안내 문구로 절대 표시하지 않는다(참여한 만큼만 장면을 채운다).
 *  · 저장은 이미지가 아니라 작은 토큰·문자열뿐이라 원본 작품을 지워도 한 컷이 그대로 남는다.
 */
export type TableauHostKind = 'birthday' | 'concert' | 'picnic' | 'exhibit' | 'festival';

/** 한 컷 템플릿의 자리 — 참여한 직업의 작품이 놓일 위치(정규화 0~1)와 자막. 빈 슬롯·점선·emptyHint 없음 */
export interface TableauSlot {
  jobId: WorkKind;
  /** 장면(16:9) 안 중심 좌표 0~1 */
  x: number;
  y: number;
  /** 기준 크기 대비 배율 */
  scale: number;
  /** 예: '빵집의 생일 케이크' */
  caption: string;
}

export interface SavedTableauParticipant {
  jobId: WorkKind;
  /** 그 가게 크루 이름 */
  crewName?: string | null;
  /** 원본 작품 ID — 작품을 지우면 null 이 되어 토큰으로만 그린다 */
  workId?: string | null;
  /** 작품 제목 */
  workTitle?: string | null;
  /** 원본 작품을 지워도 남는 미니 토큰(문자열만) */
  workToken?: MemoryWorkToken | null;
  caption: string;
}

/** 완성된 ‘그날의 한 컷’ 스냅샷 — participants 에는 참여한 가게만 들어간다(최소 1명) */
export interface SavedTableau {
  /** 'tab-s{slot}-d{day}-{seq}' */
  id: string;
  /** 'tableau-toto-birthday' | 'tableau-luna-concert' | 'tableau-harvest-picnic' | 'tableau-flower-exhibit' | 'tableau-starlight-festival' */
  templateId: string;
  title: string;
  day: number;
  createdAt: number;
  /** 참여한 가게만. 빈 자리 항목은 만들지 않는다 */
  participants: SavedTableauParticipant[];
  /** 주최 크루/손님(토토·미나 등) */
  hostName?: string | null;
  /** 축하 한 줄 */
  extraLine?: string | null;
  eventTemplateId?: string | null;
  /** 연작(§6-6-2)에서 왔으면 그 id */
  seriesId?: string | null;
  /** 실제 광장 연출을 유지한 날 — 다음 날 아침 해제 */
  stagedDay?: number | null;
}

/** 지금 광장에 걸려 있는 실제 연출 — 하루만 유지. 다음 날이면 읽을 때 무시(해제) */
export interface PlazaStage {
  tableauId: string;
  templateId: string;
  /** 연출하는 날(그 날이 아니면 해제) */
  day: number;
  /** 무대에 놓인 작품(참여한 가게만) */
  participantJobIds: WorkKind[];
  hostKind: TableauHostKind;
  /** 이 시간대부터 연출 */
  phaseFrom: DayPhase;
}

/** 며칠 이어지는 짧은 연작 — 게임 속 날짜(village.day)만 쓴다 */
export interface StorySeries {
  id: string;
  templateId: string;
  title: string;
  totalEpisodes: number;
  startedDay: number;
  /** 편별 공개 일차: startedDay + offsets */
  episodeDays: number[];
  episodes: StorySeriesEpisode[];
  /** 현재 공개된 마지막 편 */
  episode: number;
  /** 광장 사건이 열리는 날 */
  finaleDay: number;
  status: 'running' | 'finale' | 'done';
  contributedJobIds?: WorkKind[];
  tableauId?: string | null;
}

export interface LifeStoriesState {
  /** 최신 LIFE_STORY_KEEP 편 (완료·접힘 포함) */
  stories: LifeStory[];
  seq?: number;
  /** 오늘 새 기본 자동 사건을 시작한 날 (일상 대화·연작 자동 진행은 세지 않는다) */
  lastSpawnDay?: number;
  /** 오늘의 아침 손님 1명(어제 만든 작품을 보고 찾아옴) */
  morningGuest?: { day: number; guestId: string; eventId?: string | null } | null;
  /** 이미 소비한 트리거 표시(같은 작품으로 두 번 이야기하지 않게) — 최신 40개 */
  usedTriggers?: string[];
  /** 며칠 이어지는 연작 — 진행 중 1편 + 지난 기록 (최신 SERIES_KEEP = 5편) */
  series?: StorySeries[];
}

/** 마을 추억첩 한 장의 종류 */
export type MemoryKind = 'start' | 'shop' | 'event' | 'growth' | 'first-work' | 'regular';

/** 추억첩에 남기는 작품 미니 스타일 토큰 — 원본 작품을 지워도 남는 요약(전체 그림을 복제하지 않는다) */
export interface MemoryWorkToken {
  jobId: WorkKind;
  title: string;
  /** 대표 모양 토큰 (제빵: 모양 · 꽃: 꽃 종류 · 수의사: 동물 · 패션: 옷 종류) */
  look: string;
  /** 대표 색 토큰 (id 문자열, 최대 3개) */
  colors: string[];
  /** 한 줄 설명 토큰 (예: '2개 토핑 · 딱 알맞게 구움') */
  note?: string;
}

/** 추억첩에 남기는 관련 주민 이름·외형 토큰 — 주민이 바뀌어도 카드가 그대로 보인다 */
export interface MemoryResidentToken {
  id: string;
  name: string;
  jobId: JobId | null;
  appearance: ResidentAppearance;
}

/** 마을 추억첩 카드 한 장 — 제목·날짜·가게/직업·요약 문구·작품 미니 정보·관련 주민 토큰만 담는다 */
export interface MemoryEntry {
  id: string;
  kind: MemoryKind;
  /** 아이가 바꿀 수 있는 추억 제목 */
  title: string;
  createdAt: number;
  day: number;
  /** 관련 가게 직업 (없으면 null) */
  jobId: JobId | null;
  shopName?: string | null;
  summary: string;
  work?: MemoryWorkToken | null;
  residents: MemoryResidentToken[];
  eventTemplateId?: string | null;
  guestId?: string | null;
  /** v3.0: 이 추억이 ‘한 컷’과 이어지면 그 한 컷 ID — 추억첩에서 [한 컷 다시 보기] */
  tableauId?: string | null;
  /** v3.0: 연작에서 남은 추억이면 그 연작 id */
  seriesId?: string | null;
  /** 아이가 붙인 스티커 (짧은 이모지) */
  sticker?: string | null;
}

/** 취향 손님 한 명의 단골 도장 기록 — 재방문 때 이전 작품을 기억해 대사가 달라진다 */
export interface GuestStamp {
  /** 단골 도장 수 (0~3) */
  stamps: number;
  /** 방문 횟수 */
  visits: number;
  /** 지난번에 만들어 준 작품 제목 (작품 기억) */
  lastWorkTitle?: string | null;
  /** 지난번 작품 종류 */
  lastWorkKind?: WorkKind | null;
  /** 지난번 작품 ID (삭제돼도 기억 대사는 제목으로 남긴다) */
  lastWorkId?: string | null;
  /** 3회 단골 달성 여부 */
  regular?: boolean;
  /** 단골 3회로 소개한 새 친구 guestId */
  introducedGuestId?: string | null;
}

/** 이벤트의 한 단계 — 가게 미니게임(주문) 또는 이미 만든 작품 전달로 해결한다 */
export interface EventStep {
  /** 이 단계를 맡은 가게의 직업 — 광장 파티(finale)는 null */
  jobId: JobId | null;
  /** 아이 눈높이 안내 문장 */
  instruction: string;
  /** 이미 만든 작품으로 참여할 때 인정하는 작품 종류 (finale 면 null) */
  acceptKind: WorkKind | null;
  done: boolean;
  /** 이 단계에 쓴 작품 ID */
  workId?: string | null;
  /** 이 단계에 쓴 작품 제목 (작품 기억용) */
  workTitle?: string | null;
  doneAt?: number;
}

export type VillageEventScope = 'main' | 'surprise';
export type VillageEventKind = 'solo' | 'duo' | 'relay';
export type VillageEventStatus = 'available' | 'active' | 'ready_to_report' | 'done' | 'skipped';

/** '오늘의 마을 소식' 이벤트 1건 — 시간 제한·실패 없음 */
export interface ActiveVillageEvent {
  eventId: string;
  templateId: string;
  scope: VillageEventScope;
  kind: VillageEventKind;
  title: string;
  /** 한 줄 소개 */
  summary: string;
  icon: string;
  steps: EventStep[];
  /** 현재 진행 단계 (0-based) — steps.length 이면 모두 완료 */
  step: number;
  status: VillageEventStatus;
  /** 취향 손님 — 완료하면 단골 도장이 쌓이고 이전 작품을 기억한다 */
  guestId?: string | null;
  createdDay: number;
  reward: { coins: number; xp: number };
  /** 완료 축하 한 줄 */
  doneLine?: string;
  doneAt?: number;
  /** 완료(또는 건너뜀)한 날 — 오늘 완료한 이벤트 이력은 오늘까지 보관한다 */
  doneDay?: number;
  /** 이벤트가 만들어진 순번 (같은 날 중복 방지·변형) */
  seq?: number;
  /** 라운드9: 이 부탁을 전하는 담당 크루의 건물(직업) — 수락·보고는 이 가게 실내에서 한다 */
  giverJobId?: JobId | null;
  /** 라운드9: 부탁을 수락한 때 */
  acceptedAt?: number;
  /** 라운드9: 모든 작업을 해결해 크루에게 보고를 기다리는 상태가 된 때 */
  readyAt?: number;
}

export interface VillageEventsState {
  /** 메인 1건 + 깜짝 손님 1~2건만 활성 유지 (완료·건너뜀 이력 포함) */
  events: ActiveVillageEvent[];
  /** 이벤트를 마지막으로 자동 구성한 날 */
  generatedDay?: number;
  /** 자동 구성 당시 열린 가게 서명 (새 가게가 열리면 바뀐다) */
  shopSig?: string;
  /** 오늘 메인 이벤트를 완료해 내일까지 새 메인을 만들지 않는 날 */
  mainDoneDay?: number;
  /** 오늘의 이벤트를 건너뛴 날 */
  skippedDay?: number;
  /** 이벤트 순번 카운터 */
  seq?: number;
  /** 방문할 수 있는 손님 ID 목록 (기본 손님 + 단골 3회로 소개받은 새 친구) */
  unlockedGuestIds?: string[];
  /** 단골 3회 선물로 이미 준 희귀 가구 아이템 ID */
  rareItemsGiven?: string[];
}

export type FaceShapeId = 'round' | 'oval' | 'soft';
export type EyeStyleId = 'round' | 'happy' | 'sparkle' | 'sleepy';
export type NoseStyleId = 'dot' | 'button' | 'tiny';
export type MouthStyleId = 'smile' | 'open' | 'cat' | 'grin';
export type EarStyleId = 'round' | 'small' | 'pointed';
export type AccessoryId =
  | 'none'
  | 'baker_hat'
  | 'beret'
  | 'hairpin'
  | 'glasses'
  | 'bag'
  // 2단계 직업 소품 3종 — 플로리스트 꽃 화관 · 수의사 청진기 · 패션디자이너 리본 브로치
  | 'flower_crown'
  | 'stethoscope'
  | 'ribbon_brooch'
  // v3 7단계 농부 밀짚모자
  | 'straw_hat';
/** 라운드10-2차 — 소품 착용 부위(슬롯). 부위마다 1개씩 동시에 착용한다 */
export type AccessorySlot = 'head' | 'face' | 'neck' | 'bag';
export type ExpressionId = 'smile' | 'eyeSmile' | 'bigSmile';
// 라운드10-2차 — 남자아이 헤어 3종(buzz·side·curly) · 복장 3종(shirt·vest·sweater) 추가
export type HairStyleId = 'bob' | 'short' | 'ponytail' | 'bun' | 'long' | 'buzz' | 'side' | 'curly';
export type OutfitStyleId =
  | 'dress'
  | 'overalls'
  | 'tee'
  | 'hoodie'
  | 'baker_apron'
  | 'baker_chef'
  | 'vet_coat'
  | 'shirt'
  | 'vest'
  | 'sweater';

export interface ResidentAppearance {
  skin: string;
  /** 'cap'은 예전 저장 호환용(짧은머리 + 베레모로 그려진다) */
  hairStyle: HairStyleId | 'cap';
  hairColor: string;
  outfitStyle: OutfitStyleId;
  outfitColor: string;
  /** v0.3 모듈형 레이어 파츠 (v0.3.2 통짜 인형에서도 예전 저장 호환용으로 남겨 둔다) */
  faceShape?: FaceShapeId;
  eyeStyle?: EyeStyleId;
  noseStyle?: NoseStyleId;
  mouthStyle?: MouthStyleId;
  earStyle?: EarStyleId;
  /** 예전 단일 소품 값 — 옛 저장은 이 값 하나만 있어도 부위별 소품으로 이어진다 */
  accessory?: AccessoryId;
  /** 라운드10-2차: 부위별 소품 착용 맵 (부위마다 1개) — 있으면 이 값이 우선한다 */
  accessories?: Partial<Record<AccessorySlot, AccessoryId>>;
  /** v0.3.2 표정 3종 (없으면 기본 미소) */
  expression?: ExpressionId;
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
  /** 선물 호감도 (v0.3) */
  affinity?: number;
  /** v3 3단계: 주민이 입고 있는 부티크 옷 작품 ID — 없거나 삭제되면 기본 의상으로 보인다 */
  wornWorkId?: string | null;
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
  /** 평평한 상판이 있어 위에 소품을 올릴 수 있는 가구면 true (+ surfaceTop) */
  supportsTabletop?: boolean;
  /** 상판 윗면 위치·크기·소품 자리 — supportsTabletop 인 가구에만 있다 */
  surfaceTop?: SurfaceTop;
  /** 놓을 수 있는 곳 — 없으면 allowedSurfaces(바닥/벽) 기준. 'tabletop' 이면 상판 위에 올릴 수 있다 */
  placement?: ItemPlacement[];
  /** 상판 위에 올렸을 때의 크기 배율 (1 = 받침 가구의 surfaceTop.itemScale) */
  tabletopScale?: number;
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
  /** 사용자가 지은 가게 이름 (v0.3, 기본값 '달콤 베이커리') */
  customName?: string;
  /** 진열장에 전시 중인 작품 ID 목록 (v0.3, 최대 6개) */
  displayedWorkIds?: string[];
  interiorLayout: { wallpaper: string; floor: string; roomW: number; roomH: number };
  savedPresets: Array<{ name: string; placements: Placement[] }>;
  /** 가게 안에서 아이가 직접 옮긴 플레이어 캐릭터의 바닥 칸 (없으면 기본 빈 칸 사용) */
  playerPos?: { col: number; row: number };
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
  /** surfaceId==='table' 일 때 — 상판을 받쳐 주는 가구(테이블·책상·카운터 등)의 placementId */
  hostPlacementId?: string;
  /** surfaceId==='table' 일 때 — 받침 가구 surfaceTop.slots 의 자리 번호 */
  tabletopSlot?: number;
}

export interface BakerToppingPlacement {
  id: string;
  x: number; // -1..1 (작품 중심 기준 정규화 좌표)
  y: number;
  rot: number;
  /** 토핑 크기 배율 (0.6~1.6, 없으면 1) */
  scale?: number;
}

export type DishShapeId = 'round' | 'lace' | 'wood' | 'tray';

export interface BakerDish {
  shape: DishShapeId;
  color: string;
}

// ── 2차 개편: 빵집 「단면 케이크 실험실」 ──────────────────────────
/** 1층 시트(빵) 맛 5종 */
export type CakeSpongeId = 'vanilla' | 'choco' | 'strawberry' | 'matcha' | 'carrot';
/** 층 사이 크림 맛 5종 */
export type CakeCreamId = 'milk' | 'choco' | 'strawberry' | 'matcha' | 'blueberry';
/** 케이크 속재료(단면에 보이는 조각) 6종 */
export type CakeFillingId = 'strawberry' | 'blueberry' | 'choco_chip' | 'banana' | 'cherry' | 'mango';
/** 겉 아이싱 맛 5종 */
export type CakeIcingId = 'milk' | 'pink' | 'choco' | 'mint' | 'lavender';
/** 아이싱 모양 3종 — 매끈 · 흘러내림 · 소용돌이 */
export type CakeIcingStyleId = 'smooth' | 'drip' | 'swirl';
/** 오븐 불 세기 3종 — 약불 · 중불 · 강불 */
export type OvenHeatId = 'low' | 'mid' | 'high';

/** 케이크 한 층 — 시트(빵) + 크림 맛. 아래층 → 위층 순서 */
export interface CakeLayer {
  sponge: CakeSpongeId;
  cream: CakeCreamId;
}

export interface BakerWorkPayload {
  kind: 'baker';
  /** 케이크 층 목록 (아래 → 위, 2~4층) */
  layers: CakeLayer[];
  /** 케이크 속에 넣은 속재료 (최대 2가지, 단면에 보인다) */
  fillings: CakeFillingId[];
  /** 굽기 결과 — 촉촉(soft) · 노릇노릇(perfect) · 바삭(toasty) · 탄(burnt) */
  bake: BakeLevel;
  /** 속 익힘 게이지 0~1.2 (예전 이름 bakeMeter 를 그대로 쓴다) */
  bakeMeter: number;
  /** 겉 굽기 게이지 0~1.2 */
  outerMeter?: number;
  /** 마지막으로 쓴 오븐 불 세기 */
  heat?: OvenHeatId;
  /** 오븐에 스팀(물뿌리기)을 뿌렸는지 */
  steamed?: boolean;
  /** 겉 아이싱 맛 */
  icing: CakeIcingId;
  /** 아이싱 모양 */
  icingStyle: CakeIcingStyleId;
  /** 윗면 토핑 (기존 3D 클레이 토핑 PNG 6종 재사용) */
  toppings: BakerToppingPlacement[];
  /** 작품을 담은 그릇 (없으면 둥근 접시 · 크림색) */
  dish?: BakerDish;
  /** 단면을 잘랐을 때 나오는 서프라이즈 한 줄 id */
  surpriseId?: string;
}

export type BakeLevel = 'soft' | 'perfect' | 'toasty' | 'burnt';

// ── 2단계 직업 3종 작품 데이터 (플로리스트·수의사·패션디자이너) ──────
export type WorkKind = 'baker' | 'florist' | 'vet' | 'fashion' | 'artist' | 'farmer' | 'composer' | 'stargazer' | 'teacher' | 'hotelier';

export type FloristStyleId = 'bouquet' | 'pot';
export type FloristFlowerId = 'rose' | 'tulip' | 'sunflower' | 'daisy';
export type FloristLeafId = 'green' | 'silver' | 'heart';
export type WaterLevel = 'thirsty' | 'perfect' | 'over';

// ── 3차 개편: 꽃집 「꽃내음 화원 · 봉오리 개화 꽃꽂이」 ──────────────
/** 꽃을 꽂는 그릇 4종 — 높은 꽃병 · 동그란 꽃병 · 화분 · 꽃다발 포장 */
export type FloristVesselId = 'vase' | 'bowl' | 'pot' | 'bouquet';
/** 꽃 색(파스텔 틴트) 8종 */
export type FloristTintId = 'pink' | 'peach' | 'butter' | 'sky' | 'mint' | 'lavender' | 'berry' | 'cream';
/** 개화 단계 — 1 봉오리 · 2 반쯤 핌 · 3 활짝 */
export type FloristBloomStage = 1 | 2 | 3;

/** 꽃꽂이 한 송이 — 종류·색·꽂은 자리(0~4)·개화 단계 */
export interface FloristStem {
  flower: FloristFlowerId;
  tint: FloristTintId;
  /** 꽂은 자리 번호 (FLORIST_FLOWER_SLOTS 의 id) */
  slot: number;
  bloom: FloristBloomStage;
}

/** 잎 가지 하나 — 종류·자리(0 왼쪽 뒤 · 1 오른쪽 뒤) */
export interface FloristLeafPlacement {
  kind: FloristLeafId;
  slot: number;
}

/** 2단계 가꾸기 게이지 3종 (0~100) */
export interface FloristCare {
  water: number;
  sun: number;
  nutrient: number;
}

export interface FloristWorkPayload {
  kind: 'florist';
  style: FloristStyleId;
  flower: FloristFlowerId;
  leaf: FloristLeafId;
  /** 시든 잎 정리한 개수 (0~3) */
  trimmed: number;
  /** 물주기 게이지 0~1 */
  water: number;
  waterLevel: WaterLevel;
  /** 포장지 id ('cream'|'pink'|'mint'|'sky'|'none') */
  wrap: string;
  /** 리본 id ('pink'|'sage'|'butter'|'lavender'|'none') */
  ribbon: string;
  /** 카드 id ('heart'|'star'|'flower'|'none') */
  card: string;
  /** 화분 색 ('terracotta'|'sage') — 화분 스타일에서만 쓴다 */
  pot?: string;
  // ── 3차 개편(v2) — 예전 저장(rev 없음)은 위의 옛 필드만으로 그려진다 ──
  /** 3차 개편 페이로드 표시 */
  rev?: 2;
  /** 꽂은 그릇 */
  vessel?: FloristVesselId;
  /** 그릇·포장지 색 (꽃병: 'cream'|'pink'|'sky'|'lavender' · 화분: 'terracotta'|'sage' · 꽃다발: wrap id) */
  vesselColor?: string;
  /** 꽂은 꽃 목록 (자리 번호 순서 아님 — 꽂은 순서) */
  stems?: FloristStem[];
  /** 잎 가지 */
  leaves?: FloristLeafPlacement[];
  /** 2단계 가꾸기 결과 */
  care?: FloristCare;
  /** 시든 잎 정리 개수 (0~2) */
  trimmedLeaves?: number;
  /** 개화 서프라이즈 한 줄 */
  surpriseId?: string;
  surpriseTitle?: string;
  surpriseLine?: string;
}

export type VetAnimalId = 'dog' | 'cat' | 'rabbit';
export type VetCardId = 'heart' | 'star' | 'paw' | 'rainbow';

// ── 2차 개편: 동물병원 「몽글 약국 · 맞춤 영양제 실험실」 ──────────────
/** X-레이 스캐너로 찾는 증상 단서 5종 — 기운 없음 · 배 꾸르륵 · 목 칼칼 · 털 푸석 · 잠 부족 */
export type VetSymptomId = 'tired' | 'tummy' | 'throat' | 'fur' | 'sleep';
/** 동물 몸의 스캔 부위 5곳 — 머리 · 목 · 가슴 · 배 · 등 · 털 */
export type VetZoneId = 'head' | 'neck' | 'chest' | 'belly' | 'back';
/** 약국 재료 10종 — 약초 · 열매 · 꿀 · 미네랄 */
export type VetIngredientId =
  | 'ginseng'
  | 'honey'
  | 'ginger'
  | 'mint'
  | 'bellflower'
  | 'pear'
  | 'blueberry'
  | 'flax'
  | 'chamomile'
  | 'lavender';
/** 영양제 형태 4종 — 가루약 · 동글 알약 · 시럽 · 말랑 젤리 */
export type VetFormId = 'powder' | 'pill' | 'syrup' | 'jelly';
/** 플라스크 불 세기 4종 — 가열 안 함 · 약불 · 중불 · 강불 */
export type VetHeatId = 'none' | 'low' | 'mid' | 'high';
/** 영양제 효과 태그 5종 — 단서(증상)와 짝을 이룬다 */
export type VetEffectTag = 'vitality' | 'tummy' | 'throat' | 'coat' | 'sleep';

/** 조제한 영양제 처방 — 재료·주 재료·빻기·가열 */
export interface VetFormula {
  /** 넣은 재료 (2~3가지, 고른 순서) */
  ingredients: VetIngredientId[];
  /** 주 재료 — 색·이름·대표 효과를 정한다 */
  main: VetIngredientId;
  /** 절구로 빻은 횟수 (0~3: 0 안 빻음 · 1 굵게 · 2 중간 · 3 곱게) */
  grind: number;
  /** 플라스크 불 세기 */
  heat: VetHeatId;
}

export interface VetWorkPayload {
  kind: 'vet';
  animal: VetAnimalId;
  /** X-레이 스캐너로 찾아낸 단서(증상) — 환자마다 3가지 */
  clues: VetSymptomId[];
  /** 조제한 영양제 처방 */
  formula: VetFormula;
  /** 조합에서 나온 영양제 이름 (예: '활력 충전 인삼 시럽') */
  remedyName: string;
  /** 영양제 형태 */
  form: VetFormId;
  /** 영양제 색 (계산된 hex) */
  formColor: string;
  /** 모든 단서에 맞는 효과인지 (완치 여부) */
  matched: boolean;
  /** 결과 리액션 (코믹 반전) */
  reactionId: string;
  reactionTitle: string;
  reactionLine: string;
  card: VetCardId;
}

/** 약국 도감 한 칸 — 발견한 영양제/레시피 기록 */
export interface VetCodexEntry {
  /** 레시피 서명 (재료·주 재료·빻기·가열) */
  key: string;
  name: string;
  form: VetFormId;
  color: string;
  main: VetIngredientId;
  ingredients: VetIngredientId[];
  grind: number;
  heat: VetHeatId;
  matched: boolean;
  reactionTitle: string;
  firstDay: number;
  count: number;
}

/** 완치돼 마을에 놀러 오는 동물 친구 */
export interface CuredVisitor {
  id: string;
  animal: VetAnimalId;
  animalName: string;
  remedyName: string;
  workTitle: string;
  form: VetFormId;
  color: string;
  curedAt: number;
  day: number;
}

export const MAX_VET_CODEX = 60;

export type FashionBaseId = 'dress' | 'tee' | 'jacket' | 'hat';

export interface FashionStroke {
  /** 팔레트 색 id (pink·blue·yellow·green·purple·orange·white·ink) */
  color: string;
  /** 선 굵기 (0~1 정규화 좌표 기준) */
  size: number;
  erase?: boolean;
  /** 정규화 좌표 [x, y] (0~1) */
  pts: Array<[number, number]>;
}

export interface FashionPatternPlacement {
  /** 도장 패턴 id (dots·stripes·stars·hearts) */
  id: string;
  x: number;
  y: number;
  color: string;
  size?: number;
}

export interface FashionDecoPlacement {
  /** 장식 id (ribbon·button·star·flower·heart·pearl) */
  id: string;
  x: number;
  y: number;
  scale?: number;
  rot?: number;
}

// ── 3차 개편: 부티크 「별빛 부티크 · 원단·염색·패치 실험실」 ──────────
/** 원단 질감 6종 — 면 · 데님 · 벨벳 · 니트 · 체크 · 줄무늬 */
export type FashionFabricId = 'cotton' | 'denim' | 'velvet' | 'knit' | 'check' | 'stripe';
/** 염색 물감 8종 */
export type FashionDyeId = 'berry' | 'peach' | 'lemon' | 'mint' | 'sky' | 'grape' | 'cocoa' | 'cream';
/** 염색 스타일 3종 — 한 가지 색으로 섞기 · 위아래 투톤 · 물들임 그라데이션 */
export type FashionDyeStyleId = 'solid' | 'twotone' | 'gradient';

/** 염색 배합 — 물감 A·B와 B의 비율(%) */
export interface FashionDyeMix {
  a: FashionDyeId;
  b: FashionDyeId;
  /** 0~100 — B 물감의 비율 (0 이면 A 그대로, 100 이면 B 그대로) */
  mix: number;
}

export interface FashionWorkPayload {
  kind: 'fashion';
  base: FashionBaseId;
  /** 예전 자유 드로잉 흔적 — 3차 개편(v2) 작품에서는 비어 있다 */
  strokes: FashionStroke[];
  patterns: FashionPatternPlacement[];
  decos: FashionDecoPlacement[];
  // ── 3차 개편(v2) — 예전 저장(rev 없음)은 위의 옛 필드만으로 그려진다 ──
  rev?: 2;
  fabric?: FashionFabricId;
  dye?: FashionDyeMix;
  dyeStyle?: FashionDyeStyleId;
}

// ── v3 6단계: 예술가(화실) 작품 데이터 ──────────────────────────
/** 밑그림 주제 — 풍경 · 꽃 · 동물 · 자유 캔버스 */
export type ArtistTopicId = 'landscape' | 'flower' | 'animal' | 'free';
/** 캔버스 비율 — 정사각(1:1) · 가로(4:3) · 세로(3:4) */
export type ArtistRatioId = 'square' | 'wide' | 'tall';
/** 3단계 액자 테두리 */
export type ArtistFrameId = 'wood' | 'gold' | 'mint' | 'cream';
/** 화가 사인 도장 */
export type ArtistSealId = 'heart' | 'star' | 'flower' | 'paw';

/** 붓·지우개 획 — 정규화 좌표(0~1) 기준 */
export interface ArtistStrokeMark {
  kind: 'stroke';
  color: string;
  size: number;
  erase?: boolean;
  pts: Array<[number, number]>;
}

/** 물감 번짐 — 동그랗게 번지는 반투명 물감 얼룩 (size = 지름, 캔버스 폭 기준) */
export interface ArtistBleedMark {
  kind: 'bleed';
  color: string;
  x: number;
  y: number;
  size: number;
}

/** 스탬프 도장 — 별 · 나뭇잎 · 반짝이 (3D 점토 스탬프 PNG) */
export interface ArtistStampMark {
  kind: 'stamp';
  id: 'star' | 'leaf' | 'sparkle';
  x: number;
  y: number;
  color: string;
  size?: number;
  rot?: number;
}

export type ArtistMark = ArtistStrokeMark | ArtistBleedMark | ArtistStampMark;

// ── 라운드10-2차: 화실 창작 확대 — 나무 조각(wood) · 물레 도자기(pottery) ──
/** 창작 매체 — 없으면 그림(paint) (옛 저장 호환) */
export type ArtistMedium = 'paint' | 'wood' | 'pottery';
/** 나무 조각 모양 4종 — 고양이 · 물고기 · 별 · 나무잎 */
export type ArtistWoodShapeId = 'cat' | 'fish' | 'star' | 'leaf';
/** 나무 종류 3종 — 밝은 원목 · 월넛 · 벚나무 */
export type ArtistWoodToneId = 'light' | 'walnut' | 'cherry';
/** 물레 도자기 모양 4종 — 컵 · 밥그릇 · 화병 · 단지 */
export type ArtistPotteryFormId = 'cup' | 'bowl' | 'vase' | 'jar';
/** 도자기 흙 4종 — 백토 · 황토 · 분홍흙 · 먹흙 */
export type ArtistClayId = 'white' | 'terra' | 'rosy' | 'charcoal';
/** 유약 5종 — 크림 · 하늘 · 분홍 · 민트 · 밤빛 */
export type ArtistGlazeId = 'cream' | 'sky' | 'pink' | 'mint' | 'night';
/** 도자기 문양 5종 — 없음 · 줄무늬 · 점 · 별 · 하트 */
export type ArtistPotteryPatternId = 'none' | 'line' | 'dots' | 'star' | 'heart';

/** 나무 조각 깎 획 — 정규화 좌표(0~1) 기준 */
export interface ArtistCarveMark {
  pts: Array<[number, number]>;
  /** 깎 굵기 (정규화 — 1 기준) */
  size: number;
}

export interface ArtistWoodData {
  shape: ArtistWoodShapeId;
  wood: ArtistWoodToneId;
  carve: ArtistCarveMark[];
}

// ── 4차 개편: 화실 「입체 물감·스텐실 아트 & 물레 가마 반전」 ──────────
/** 회화 트랙 스텐실 모양 틀 6종 — 구름 · 산 · 꽃 · 별 · 집 · 고양이 */
export type ArtistStencilShapeId = 'cloud' | 'mountain' | 'flower' | 'star' | 'house' | 'cat';
/** 팔레트 원색 물감 5종 — 빨강 · 노랑 · 파랑 · 하양 · 먹색 (2색을 섞어 새 색을 만든다) */
export type ArtistPigmentId = 'red' | 'yellow' | 'blue' | 'white' | 'ink';
/** 스텐실 채우기 질감 2종 — 스폰지 톡톡 · 물결 붓질 */
export type ArtistPaintTextureId = 'sponge' | 'wave';
/** 입체 클레이 파츠 6종 — 단추 · 별 · 하트 · 진주 · 리본 · 나뭇잎 */
export type ArtistClayPartId = 'button' | 'star' | 'heart' | 'pearl' | 'ribbon' | 'leaf';
/** 유약 바르기 스타일 3종 — 한 가지 색 · 위아래 투톤 · 물들임 그라데이션 */
export type ArtistGlazeStyleId = 'solid' | 'twotone' | 'gradient';

/** 캔버스 위에 놓은 스텐실 한 개 — 모양·위치·크기·섞은 물감(원색 A·B, B 비율)·질감 */
export interface ArtistStencil {
  shape: ArtistStencilShapeId;
  /** 정규화 좌표 (0~1) 캔버스 안 중심 */
  x: number;
  y: number;
  /** 캔버스 높이 기준 크기 (0.18~0.66) */
  size: number;
  a: ArtistPigmentId;
  b: ArtistPigmentId;
  /** 0~100 — B 물감의 비율 */
  mix: number;
  texture: ArtistPaintTextureId;
  /** 2단계에서 물감을 채웠는지 */
  filled: boolean;
}

/** 캔버스 위에 올린 입체 클레이 파츠 */
export interface ArtistClayPart {
  id: ArtistClayPartId;
  x: number;
  y: number;
}

export interface ArtistPotteryData {
  form: ArtistPotteryFormId;
  clay: ArtistClayId;
  /** 높이 0.5~1 (기본 0.8) */
  height: number;
  /** 배 불룩함 0~1 (기본 0.5) */
  belly: number;
  /** 입 벌림 0~1 (기본 0.5) */
  rim: number;
  glaze: ArtistGlazeId;
  pattern: ArtistPotteryPatternId;
  // ── 4차 개편(rev2) 선택 필드 — 없으면 예전 저장 그대로 ──
  /** 두 번째 유약 (투톤·물들임) */
  glaze2?: ArtistGlazeId;
  /** 유약 스타일 (없으면 solid) */
  glazeStyle?: ArtistGlazeStyleId;
  /** 가마 굽기 반전 결과 id · 이름 (예: 'galaxy' 은하수 유약) */
  firedId?: string;
  firedName?: string;
  firedLine?: string;
}

export interface ArtistWorkPayload {
  kind: 'artist';
  /** 라운드10-2차: 창작 매체 — 없으면 그림(paint) */
  medium?: ArtistMedium;
  topic: ArtistTopicId;
  ratio: ArtistRatioId;
  /** 그린 순서대로 저장한 획·번짐·스탬프 (되돌리기·지우개 순서 그대로) */
  marks: ArtistMark[];
  frame: ArtistFrameId;
  seal: ArtistSealId | null;
  sealColor?: string;
  /** medium='wood' 일 때: 나무 조각 데이터 */
  wood?: ArtistWoodData;
  /** medium='pottery' 일 때: 물레 도자기 데이터 */
  pottery?: ArtistPotteryData;
  // ── 4차 개편(v2): 입체 물감·스텐실 아트 & 물레 가마 반전 ──
  /** 4차 개편 페이로드 표시 (회화 트랙일 때) */
  rev?: 2;
  /** 회화 트랙: 스텐실 목록 */
  stencils?: ArtistStencil[];
  /** 회화 트랙: 입체 클레이 파츠 */
  parts?: ArtistClayPart[];
  /** 3단계 서프라이즈 카드 */
  surpriseId?: string;
  surpriseTitle?: string;
  surpriseLine?: string;
  /** 가마 굽기 반전 결과 (도자기 v2) */
  firedId?: string;
  firedName?: string;
  firedLine?: string;
}

// ── v3 7단계: 농부(햇살 농장) 작품 데이터 ────────────────────────
/** 기본 작물 6종 + 4차 개편 교배 작물 4종 — 딸기 · 당근 · 방울토마토 · 옥수수 · 허브 · 해바라기 · 무지개당근 · 하트토마토 · 캔디옥수수 · 달빛딸기 */
export type FarmerBaseCropId = 'strawberry' | 'carrot' | 'tomato' | 'corn' | 'herb' | 'sunflower';
export type FarmerHybridCropId = 'rainbowcarrot' | 'hearttomato' | 'candycorn' | 'moonberry';
export type FarmerCropId = FarmerBaseCropId | FarmerHybridCropId;
/** 밭 판 종류 — 4×3 · 4×4 · 5×3 · 5×4 */
export type FarmerGridId = 'g43' | 'g44' | 'g53' | 'g54';
/** 물길 관 모양 3종 — 직선 · ㄱ자 · T자 */
export type FarmerPipeKind = 'straight' | 'elbow' | 'tee';
/** 밭 판 타일 종류 — 수원 · 밭 · 물길 · 바위 · 빈 흙 */
export type FarmerTileKind = 'source' | 'plot' | 'pipe' | 'rock' | 'empty';
/** 해충·잡초 4종 — 애벌레 · 달팽이 · 잡초 · (바위는 장애물) */
export type FarmerPestId = 'caterpillar' | 'snail' | 'weed' | 'pebble';

/** 밭 판 한 칸 — 타일 종류·물길·회전·해충·심긴 작물 */
export interface FarmerTileState {
  kind: FarmerTileKind;
  /** kind='pipe' 일 때 관 모양 */
  pipe?: FarmerPipeKind;
  /** 회전 0~3 (시계방향 90° × rot) */
  rot?: 0 | 1 | 2 | 3;
  /** 이 타일에 해충이 올라가 물길을 막고 있는지 */
  pest?: boolean;
  pestKind?: FarmerPestId;
  /** kind='plot' 일 때 심긴 작물 */
  crop?: FarmerCropId | null;
}

/** 씨앗 교배 — 부모 두 가지와 그 결과 (결과가 교배 작물이 아니면 부모 중 하나) */
export interface FarmerCross {
  a: FarmerBaseCropId;
  b: FarmerBaseCropId;
  result: FarmerCropId;
  /** 교배로 새로 태어났는지 */
  hybrid: boolean;
}

/** 농장 도감 한 칸 — 발견한 교배 작물 기록 */
export interface FarmerCodexEntry {
  crop: FarmerHybridCropId;
  a: FarmerBaseCropId;
  b: FarmerBaseCropId;
  rare: boolean;
  firstDay: number;
  count: number;
}
/** 텃밭 구획 — 4칸(아담) · 6칸(넓음) */
export type FarmerLayoutId = 'beds4' | 'beds6';
/** 2단계 가꾸기 도구 — 햇빛 · 물뿌리개 · 영양 흙 */
export type FarmerCareId = 'sun' | 'water' | 'fertilizer';
/** 3단계 완성 바구니 종류 — 고리 바구니 · 나무 상자 · 천 바구니 */
export type FarmerBasketId = 'wicker' | 'crate' | 'cloth';
/** 3단계 리본 색 — 분홍 · 버터 · 세이지 · 하늘 */
export type FarmerRibbonId = 'pink' | 'butter' | 'sage' | 'sky';
/** 3단계 라벨 태그 — 하트 · 별 · 잎 · 해 */
export type FarmerTagId = 'heart' | 'star' | 'leaf' | 'sun';

/** 텃밭 한 칸 — 심은 작물과 성장 단계(0 씨앗 · 1 새싹 · 2 꽃 · 3 열매) */
export interface FarmerPlant {
  crop: FarmerCropId | null;
  growth: 0 | 1 | 2 | 3;
  /** 3단계에서 수확해 바구니에 담았는지 (다 자란 열매 칸만 true) */
  harvested?: boolean;
}

export interface FarmerWorkPayload {
  kind: 'farmer';
  layout: FarmerLayoutId;
  /** 텃밭 구획 칸 목록 (4칸 또는 6칸) — 작물 순서 그대로 */
  plants: FarmerPlant[];
  /** 3단계에서 수확해 바구니에 담은 작물 (담은 순서) */
  harvested: FarmerCropId[];
  basket: FarmerBasketId;
  ribbon: FarmerRibbonId;
  tag: FarmerTagId;
  tagColor?: string;
  // ── 4차 개편(v2): 물길 퍼즐 & 씨앗 교배 실험실 ──
  rev?: 2;
  gridId?: FarmerGridId;
  cols?: number;
  rows?: number;
  tiles?: FarmerTileState[];
  cross?: FarmerCross;
  /** 정리한 해충 수 */
  pestsCleared?: number;
  /** 3단계 개화·수확 서프라이즈 */
  surpriseId?: string;
  surpriseTitle?: string;
  surpriseLine?: string;
}

// ── v3 8단계: 작곡가(별빛 음악실) 작품 데이터 ────────────────────────
/** 1단계 악기 5종 — 피아노 · 실로폰(마림바) · 오르골 · 어쿠스틱 기타 · 바이올린 */
export type ComposerInstrumentId = 'piano' | 'xylophone' | 'musicbox' | 'guitar' | 'violin';
/** 1단계 분위기 3종 — 경쾌한 · 포근한 · 반짝이는 */
export type ComposerMoodId = 'bright' | 'cozy' | 'sparkly';
/** 3단계 앨범 표지 5종 — 레코드판 · 악보 · 별빛 무대 · 해님 정원 · 무지개 */
export type ComposerCoverId = 'record' | 'sheet' | 'starlight' | 'garden' | 'rainbow';
/** 3단계 음표 스티커 — 없음 · 음표 · 쌍음표 · 별 · 하트 · 반짝 · 달 · 구름 · 꽃 */
export type ComposerStickerId = 'none' | 'note' | 'notes' | 'star' | 'heart' | 'sparkle' | 'moon' | 'cloud' | 'flower';
/** 3단계 도장 4종 — 별 · 하트 · 음표 · 달 */
export type ComposerSealId = 'star' | 'heart' | 'note' | 'moon';

/** 컬러 음표 하나 — beat(0~COMPOSER_BEATS-1) 칸에 pitch(0 도 ~ 7 높은 도) 음.
 *  라운드10-2차: 같은 beat 에 음표를 2~3개 놓으면 화음이 된다 */
export interface ComposerNote {
  beat: number;
  pitch: number;
}

export interface ComposerWorkPayload {
  kind: 'composer';
  instrument: ComposerInstrumentId;
  mood: ComposerMoodId;
  /** 멜로디 — 같은 beat 에는 음표를 1~3개(화음) 놓을 수 있다 (beat→pitch 오름차순 정리) */
  notes: ComposerNote[];
  cover: ComposerCoverId;
  sticker: ComposerStickerId;
  /** 라운드10-2차: 스티커를 붙인 자리 (표지 안 정규화 좌표 0~1) — 없으면 오른쪽 위 기본 자리 */
  stickerPos?: { x: number; y: number };
  seal: ComposerSealId | null;
  sealColor?: string;
}

// ── 신규 직업 ① 별지기(별빛 천문대) 작품 데이터 ────────────────────
/** 1단계 밤하늘 색조 5종 — 쪽빛 · 보랏빛 · 청록빛 · 장밋빛 · 먹빛 */
export type StargazerToneId = 'indigo' | 'violet' | 'teal' | 'rose' | 'midnight';
/** 별자리 6종 — 토끼 · 곰 · 백조 · 왕관 · 고래 · 여우 */
export type StargazerConstellationId = 'rabbit' | 'bear' | 'swan' | 'crown' | 'whale' | 'fox';
/** 3단계 그릇 3종 — 별빛 유리병 · 초승달 모빌 · 별 등불 */
export type StargazerVesselId = 'jar' | 'mobile' | 'lantern';
/** 3단계 밤하늘 구슬 색 6종 — 금빛 · 분홍 · 보라 · 하늘 · 민트 · 복숭아 */
export type StargazerBeadId = 'gold' | 'rose' | 'violet' | 'sky' | 'mint' | 'peach';
/** 3단계 리본 4종 — 분홍 · 버터 · 세이지 · 하늘 */
export type StargazerRibbonId = 'pink' | 'butter' | 'sage' | 'sky';
/** 3단계 장식 참 — 없음 · 달 · 별 · 구름 · 혜성 */
export type StargazerCharmId = 'none' | 'moon' | 'star' | 'cloud' | 'comet';

export interface StargazerWorkPayload {
  kind: 'stargazer';
  /** 1단계 밤하늘 색조 */
  tone: StargazerToneId;
  /** 1단계 찾은 별자리 */
  constellation: StargazerConstellationId;
  /** 1단계 초점 다이얼 값 (0~1) */
  focus: number;
  /** 1단계 선명도 (0~1 — 목표 범위에 들면 1) */
  clarity: number;
  /** 2단계 이은 별자리 선 (별자리 edges 배열의 인덱스, 이은 순서) */
  edges: number[];
  /** 3단계 그릇 */
  vessel: StargazerVesselId;
  /** 3단계 밤하늘 구슬 색 */
  bead: StargazerBeadId;
  /** 3단계 리본 */
  ribbon: StargazerRibbonId;
  /** 3단계 장식 참 */
  charm: StargazerCharmId;
}

// ── 신규 직업 ② 교사(무지개 학교) 작품 데이터 ────────────────────
/** 1단계 주인공 인형 4종 — 아기 용 · 달 토끼 · 모험 다람쥐 · 별 고양이 */
export type TeacherHeroId = 'dragon' | 'rabbit' | 'squirrel' | 'cat';
/** 1단계 장소 4종 — 숲속 오두막 · 구름 위 섬 · 밤하늘 열차 · 무지개 언덕 */
export type TeacherPlaceId = 'cabin' | 'cloud' | 'train' | 'hill';
/** 1단계 반짝 사건 4종 — 잃어버린 열쇠 · 수상한 발자국 · 노래하는 꽃 · 바람에 날린 편지 */
export type TeacherEventId = 'lostkey' | 'footprint' | 'singingflower' | 'windletter';
/** 3단계 표지 스타일 3종 — 린넨 양장 · 파스텔 노트 · 금박 동화책 */
export type TeacherCoverId = 'linen' | 'pastel' | 'gold';
/** 3단계 책등 리본 4종 — 빨강 · 금빛 · 민트 · 라벤더 */
export type TeacherRibbonId = 'red' | 'gold' | 'mint' | 'lavender';
/** 2단계 소품 스티커 9종 — 열쇠 · 별 · 우산 · 하트 · 편지 · 음표 · 랜턴 · 꽃 · 무지개 */
export type TeacherStickerId = 'key' | 'star' | 'umbrella' | 'heart' | 'letter' | 'note' | 'lantern' | 'flower' | 'rainbow';
/** 2단계 말풍선 문구 9종 (컷마다 3개씩) */
export type TeacherBubbleId = 'hello' | 'excited' | 'curious' | 'wow' | 'aha' | 'wonder' | 'happy' | 'thanks' | 'bye';
/** 3컷 인덱스 — 0: 시작 · 1: 사건 · 2: 결말 */
export type TeacherCutIndex = 0 | 1 | 2;

export interface TeacherStickerPlacement {
  cut: TeacherCutIndex;
  /** 컷 안 6개 자리(0~5) 중 하나 */
  slot: number;
  id: TeacherStickerId;
}

export interface TeacherWorkPayload {
  kind: 'teacher';
  /** 1단계 주인공 인형 */
  hero: TeacherHeroId;
  /** 1단계 장소 */
  place: TeacherPlaceId;
  /** 1단계 반짝 사건 */
  event: TeacherEventId;
  /** 2단계 3컷 소품 스티커 배치 */
  stickers: TeacherStickerPlacement[];
  /** 2단계 컷별 말풍선 문구 (없으면 null) */
  bubbles: [TeacherBubbleId | null, TeacherBubbleId | null, TeacherBubbleId | null];
  /** 2단계 컷별 말풍선 자리 — 왼쪽/오른쪽 */
  bubbleSide: ['left' | 'right', 'left' | 'right', 'left' | 'right'];
  /** 3단계 표지 스타일 */
  cover: TeacherCoverId;
  /** 3단계 책등 리본 */
  ribbon: TeacherRibbonId;
  /** 3단계 표지 장식 스티커 (없으면 none) */
  coverSticker: TeacherStickerId | 'none';
  /** 3단계 제목 카드 (자동 조합 4안 중 고른 것, 0~3) */
  titleIdx: number;
}

// ── 신규 직업 ③ 호텔리어(구름 호텔) 작품 데이터 ────────────────────
/** 1단계 객실 테마 4종 — 포근 햇살 스위트 · 별빛 구름 룸 · 숲속 티룸 · 노을 바다 룸 */
export type HotelierThemeId = 'sunny' | 'cloud' | 'forest' | 'sunset';
/** 1단계 침구 색 4종 — 구름 크림 · 장미 홍차 · 민트 새싹 · 라벤더 꿈 */
export type HotelierBeddingId = 'cream' | 'rose' | 'mint' | 'lavender';
/** 1단계 조명 분위기 3종 — 아침 햇살 · 노을 무드 · 별빛 램프 */
export type HotelierLightId = 'morning' | 'sunset' | 'starlamp';
/** 2단계 기본 호텔 소품 6종 — 미니 케이크 · 웰컴 꽃병 · 찻잔 세트 · 쿠션 · 스탠드 · 웰컴 곰 */
export type HotelierPropId = 'cake' | 'vase' | 'teacup' | 'cushion' | 'lamp' | 'teddy';
/** 2단계 객실 진열 자리 6곳 — 협탁 · 벽 선반 · 창가 · 티 테이블 · 침대 발치 · 코너 */
export type HotelierSpotId = 'nightstand' | 'wall' | 'window' | 'table' | 'bedfoot' | 'corner';
/** 3단계 웰컴 카드 문구 4안 */
export type HotelierCardId = 'welcome' | 'cozy' | 'dream' | 'thanks';
/** 3단계 리본·실링 스탬프 색 4종 — 장미 · 금빛 · 민트 · 라벤더 */
export type HotelierSealId = 'rose' | 'gold' | 'mint' | 'lavender';
/** 3단계 웰컴 기프트 4종 — 마카롱 · 허브티 · 별쿠키 · 꽃잎 엽서 */
export type HotelierGiftId = 'macaron' | 'herbtea' | 'starcookie' | 'flowerletter';

/** 2단계 진열 자리 하나 — 내가 만든 다른 9개 직업의 작품(kind 'work') 또는 기본 호텔 소품(kind 'prop') */
export interface HotelierPlacement {
  spot: HotelierSpotId;
  kind: 'work' | 'prop';
  /** 기본 호텔 소품 id (kind 'prop') */
  prop?: HotelierPropId;
  /** 앨범의 내 작품 id (kind 'work') */
  workId?: string;
  /** 그 작품의 직업 종류 — 어떤 작품인지 조건 판정·그림에 쓴다 (kind 'work') */
  workJob?: WorkKind;
  /** 표시용 짧은 작품 제목 (kind 'work', 선택) */
  workTitle?: string;
}

export interface HotelierWorkPayload {
  kind: 'hotelier';
  /** 1단계 객실 테마 */
  theme: HotelierThemeId;
  /** 1단계 침구 색 */
  bedding: HotelierBeddingId;
  /** 1단계 조명 분위기 */
  light: HotelierLightId;
  /** 2단계 진열 자리 6곳 배치 (자리마다 0~1개) */
  placements: HotelierPlacement[];
  /** 3단계 웰컴 카드 문구 */
  card: HotelierCardId;
  /** 3단계 리본·실링 스탬프 색 */
  seal: HotelierSealId;
  /** 3단계 웰컴 기프트 */
  gift: HotelierGiftId;
}

export type AnyWorkPayload = BakerWorkPayload | FloristWorkPayload | VetWorkPayload | FashionWorkPayload | ArtistWorkPayload | FarmerWorkPayload | ComposerWorkPayload | StargazerWorkPayload | TeacherWorkPayload | HotelierWorkPayload;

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
  /** 선물한 주민 ID (v0.3, 한 작품에 한 번) */
  giftedTo?: string | null;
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
  /** 꽃집 — 색 조건(tint:*)이 특정 꽃종과 '같은 줄기'에서 맞아야 하는 주문(예: 버터빛 튤립)에 함께 적는 꽃종 id */
  matchFlower?: string;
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
  /** 슬롯 식별 정보 — 삭제 확인창을 연 뒤 다른 탭에서 슬롯이 바뀌었는지 대조할 때 쓴다 */
  villageId?: string;
  revision?: number;
  villageInstanceId?: string;
}

export interface OrderCheck {
  key: string;
  label: string;
  icon: string;
  met: boolean;
  hint: string;
  /** '빠른 완성'으로 의도적으로 건너뛴 항목 (성공 체크와 구분해 표시) */
  skipped?: boolean;
}

export interface RewardResult {
  ok: boolean;
  reason?: 'already_completed' | 'conditions_not_met' | 'mission_not_found' | 'not_open' | 'works_limit' | 'save_failed' | 'slot_conflict' | 'no_shop' | 'order_taken';
  checks: OrderCheck[];
  coinsGained: number;
  /** 주문 기본 보상 코인 (성장 보너스 제외) */
  baseCoins?: number;
  /** 빈 마을 성장 응원 보너스 코인 (아직 지을 가게가 남아 있을 때) */
  bonusCoins?: number;
  xpGained: number;
  leveledUp: boolean;
  newLevel: number;
  workId?: string;
}
