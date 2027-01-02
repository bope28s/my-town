/**
 * v2.3 (Phase 2 · 축 3) — 10개 직업 창작품의 ‘마을 흔적’ 규칙 (순수 도메인).
 *
 * 규칙 한 줄: “가게에서 작품을 만들면, 그 작품은 마을의 한 곳에 반드시 흔적을 남긴다.”
 *  · 플레이어가 따로 ‘전시’를 누르지 않아도 그 직업의 가장 최근 작품이 자동으로 마을의 제자리에 보인다.
 *    (광장 전시 3칸 `plazaDisplay` 는 ‘내가 고른 자랑 작품’으로 그대로 유지 — 자동 흔적과 구별한다.)
 *  · 흔적은 대부분 파생(저장 없음). 저장은 선택 필드 `traces.picks` 뿐 — `picks[kind]` 가 살아 있는 작품이면
 *    그 작품을, 없으면 그 직업의 가장 최근 작품(`updatedAt ?? createdAt`)을 쓴다.
 *  · 작품이 지워지면 자동으로 다음 최신으로 넘어가고, 없으면 흔적도 사라진다(오류 없음).
 *  · 직업별 흔적:
 *      제빵사   광장 남동 피크닉 매트 — 최신 빵·케이크 작품 그림 + 작은 김이 나는 원
 *      플로리스트 꽃 화단 두 곳 곁 — 최신 꽃다발·화분 작품 그림
 *      수의사   동물병원 앞마당 완치 동물(기존) + 돌봄 선반(최신 작품) + 건강 리본 · 완치 동물 1마리 산책
 *      패션     대표 옷·선물받은 옷을 크루가 실제로 입고 다님 (wornWorkId · D-4 산책 연동)
 *      농부     장터 노점 위(성장 3 미만이면 같은 자리 나무 상자) — 최신 수확 바구니 작품 그림
 *      예술가   화실 앞 이젤 — 최신 그림/도자기 작품 그림 (광장 전시는 기존 유지)
 *      작곡가   마을 진입 직후·60~90초마다 오르골 + 음악실 앞 음표 반짝임 · D-3 감상 장면
 *      별지기   저녁(`dayPhase === 'evening'`) 하늘 띠에 최신 별자리 선·별점
 *      교사     학교 앞 이야기 게시판 — 최신 동화책 표지·제목 카드, 탭하면 3컷 미리보기 모달
 *      호텔리어 호텔 문 앞 웰컴 입간판 — 최신 객실 작품의 웰컴 카드 문구·실링 색 + 손님 1명
 *
 *  DOM·Pixi 없이 계산만 하는 순수 모듈이다. (그리기는 `render/villageTraces.ts`·`pixi/VillageScene.tsx`)
 */
import type {
  ComposerWorkPayload,
  CuredVisitor,
  DayPhase,
  GameData,
  JobId,
  MemoryWorkToken,
  Resident,
  StargazerWorkPayload,
  Village,
  VillageTraces,
  Work,
  WorkKind,
} from './types';
import { JOB_BY_ID } from '../data/jobs';
import { PLOT_LAYOUT, TRACE_PLAZA_SPOTS, TRACE_SHOP_OFFSETS, traceShopSpot, type TraceSpotDef } from '../data/npc';
import { STORY_BOARD_SPOT, HOTEL_WELCOME_SPOT, boardSpotOf } from '../data/storyBoard';
import { STARGAZER_CONSTELLATION_BY_ID, sanitizeStargazerPayload } from '../data/stargazer';
import { sanitizeComposerPayload } from '../data/composer';
import { GUEST_POOL, type GuestDef } from '../data/guests';
import { workTokenOf } from './villageMemory';
import { dayPhaseOf } from './dayPhase';
import { growthLevelOf } from './villageGrowth';
import { buildObstacles, routeBetween, type TerrainPoint } from './villageTerrain';
import { protagonistOf, greeterOfShop } from './firstJob';

/** 마을 흔적을 가진 10개 직업(작품 종류) — 1:1 */
export const TRACE_KINDS: WorkKind[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
export const MAX_TRACE_PICKS = TRACE_KINDS.length;

/** 오르골 자동 재생 간격 — 마을 진입 직후 한 번, 이후 60~90초마다 (D5-A 확정) */
export const ORRERY_MIN_INTERVAL_MS = 60_000;
export const ORRERY_MAX_INTERVAL_MS = 90_000;
export const ORRERY_MAX_NOTES = 14;

export function isTraceKind(v: unknown): v is WorkKind {
  return typeof v === 'string' && (TRACE_KINDS as string[]).includes(v);
}

function isWorkKindPayload(w: Work, kind: WorkKind): boolean {
  if (w.jobId !== kind) return false;
  const k = (w.payload as { kind?: unknown } | null | undefined)?.kind;
  return k === undefined || k === kind;
}

// ──────────────────────────────────────────────────────────
// traces 읽기 · 파생
// ──────────────────────────────────────────────────────────

export function tracesOf(village: Village | null | undefined): VillageTraces {
  const raw = village?.traces;
  if (!raw || typeof raw !== 'object') return {};
  const picks: Partial<Record<WorkKind, string>> = {};
  const rawPicks = raw.picks;
  if (rawPicks && typeof rawPicks === 'object' && !Array.isArray(rawPicks)) {
    for (const [k, v] of Object.entries(rawPicks as Record<string, unknown>)) {
      if (isTraceKind(k) && typeof v === 'string' && v) picks[k] = v;
    }
  }
  return { ...(Object.keys(picks).length > 0 ? { picks } : {}), ...(typeof raw.updatedAt === 'number' ? { updatedAt: raw.updatedAt } : {}) };
}

/** 직업별 가장 최근 작품 — `updatedAt ?? createdAt` 최신 (같으면 뒤에 있는 작품) */
function latestWorkByKind(data: GameData): Partial<Record<WorkKind, Work>> {
  const out: Partial<Record<WorkKind, Work>> = {};
  for (const w of data.works ?? []) {
    if (!isTraceKind(w.jobId)) continue;
    if (!isWorkKindPayload(w, w.jobId)) continue;
    const cur = out[w.jobId];
    const t = (w.updatedAt ?? w.createdAt ?? 0) as number;
    const ct = cur ? ((cur.updatedAt ?? cur.createdAt ?? 0) as number) : -Infinity;
    if (!cur || t >= ct) out[w.jobId] = w;
  }
  return out;
}

// 데이터 객체는 불변(변경 시 새 객체)이라 WeakMap 캐시가 안전하다 — 렌더·대사 호출이 잦다
const latestCache = new WeakMap<GameData, Partial<Record<WorkKind, Work>>>();

function latestOf(data: GameData): Partial<Record<WorkKind, Work>> {
  let hit = latestCache.get(data);
  if (!hit) {
    hit = latestWorkByKind(data);
    latestCache.set(data, hit);
  }
  return hit;
}

/** 고정된 흔적 작품 id — 살아 있는 같은 직업 작품일 때만 */
export function tracePickOf(data: GameData, kind: WorkKind): string | null {
  const id = tracesOf(data.village).picks?.[kind];
  if (!id) return null;
  const w = data.works.find((x) => x.id === id);
  if (!w || !isWorkKindPayload(w, kind)) return null;
  return w.id;
}

/**
 * 그 직업의 흔적 작품 — `picks[kind]`(살아 있는 작품이면) ?? 그 직업의 가장 최근 작품.
 * 없으면 null(흔적 없음 — 오류 없음). 작품을 지우면 자동으로 다음 최신이 된다.
 */
export function traceWorkOf(data: GameData, kind: WorkKind): Work | null {
  const picked = tracePickOf(data, kind);
  if (picked) {
    const w = data.works.find((x) => x.id === picked);
    if (w) return w;
  }
  return latestOf(data)[kind] ?? null;
}

/** 흔적 작품을 지워도 남는 미니 토큰(추억첩·밤 일기와 같은 철학) */
export function traceTokenOf(data: GameData, kind: WorkKind): MemoryWorkToken | null {
  const w = traceWorkOf(data, kind);
  return w ? workTokenOf(w) : null;
}

/** 직업별 흔적 작품 요약 — 테스트·안내·기억 대사용 */
export interface TraceSummary {
  kind: WorkKind;
  workId: string;
  title: string;
  picked: boolean;
  updatedAt: number;
}

export function traceSummariesOf(data: GameData): TraceSummary[] {
  const out: TraceSummary[] = [];
  for (const kind of TRACE_KINDS) {
    const w = traceWorkOf(data, kind);
    if (!w) continue;
    out.push({ kind, workId: w.id, title: w.title, picked: tracePickOf(data, kind) === w.id, updatedAt: w.updatedAt ?? w.createdAt });
  }
  return out;
}

// ──────────────────────────────────────────────────────────
// 흔적 고정(picks) — 선택 기능
// ──────────────────────────────────────────────────────────

export function setTracePick(
  data: GameData,
  kind: WorkKind,
  workId: string | null,
  now = Date.now(),
): { data: GameData; ok: boolean; reason?: 'no_work' | 'wrong_kind' | 'bad_kind' } {
  if (!isTraceKind(kind)) return { data, ok: false, reason: 'bad_kind' };
  if (workId === null) return clearTracePick(data, kind, now);
  const work = data.works.find((w) => w.id === workId);
  if (!work) return { data, ok: false, reason: 'no_work' };
  if (!isWorkKindPayload(work, kind)) return { data, ok: false, reason: 'wrong_kind' };
  const cur = tracesOf(data.village);
  const picks = { ...(cur.picks ?? {}), [kind]: workId };
  return {
    data: { ...data, village: { ...data.village, traces: { ...cur, picks, updatedAt: now }, updatedAt: now } },
    ok: true,
  };
}

export function clearTracePick(data: GameData, kind: WorkKind, now = Date.now()): { data: GameData; ok: boolean; changed: boolean } {
  const cur = tracesOf(data.village);
  if (!cur.picks || !(kind in cur.picks)) return { data, ok: true, changed: false };
  const picks = { ...cur.picks };
  delete picks[kind];
  const traces: VillageTraces = { ...(Object.keys(picks).length > 0 ? { picks } : {}), updatedAt: now };
  return { data: { ...data, village: { ...data.village, traces, updatedAt: now } }, ok: true, changed: true };
}

/** 화면 동기화용 서명 — 흔적 작품·수정 시각·고정 여부·대표 착용자가 바뀌면 달라진다 */
export function traceSignatureOf(data: GameData): string {
  const parts: string[] = [];
  for (const kind of TRACE_KINDS) {
    const w = traceWorkOf(data, kind);
    if (!w) {
      parts.push(`${kind}:-`);
      continue;
    }
    let extra = '';
    if (kind === 'fashion') {
      const wear = traceFashionWearOf(data);
      extra = `:${wear?.resident.id ?? '-'}:${wear?.derived ? 'd' : 'e'}`;
    }
    parts.push(`${kind}:${w.id}:${w.updatedAt ?? w.createdAt}:${w.title}:${tracePickOf(data, kind) === w.id ? 'p' : 'a'}${extra}`);
  }
  return parts.join('|');
}

// ──────────────────────────────────────────────────────────
// 백업 검증 · 정리
// ──────────────────────────────────────────────────────────

/** 백업 검증용 — 있으면 모양만 확인한다(옛 백업에는 없다). 오류 문구 또는 null */
export function validateTraces(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '마을 흔적 정보가 잘못됐어요.';
  const t = raw as Record<string, unknown>;
  if (t.updatedAt !== undefined && (typeof t.updatedAt !== 'number' || !Number.isFinite(t.updatedAt))) return '마을 흔적 정보가 잘못됐어요.';
  if (t.picks !== undefined) {
    if (!t.picks || typeof t.picks !== 'object' || Array.isArray(t.picks)) return '마을 흔적 정보가 잘못됐어요.';
    for (const [k, v] of Object.entries(t.picks as Record<string, unknown>)) {
      if (!isTraceKind(k)) return '마을 흔적 정보가 잘못됐어요.';
      if (typeof v !== 'string' || v.length === 0 || v.length > 64) return '마을 흔적 정보가 잘못됐어요.';
    }
  }
  return null;
}

// ──────────────────────────────────────────────────────────
// 패션디자이너 — 대표 옷/선물한 옷을 크루가 입고 다님 (D-4 연동)
// ──────────────────────────────────────────────────────────

export interface TraceFashionWear {
  resident: Resident;
  work: Work;
  /** true = 저장된 wornWorkId 없이 흔적 규칙으로 입은 ‘대표 옷’ */
  derived: boolean;
}

/**
 * 패션 흔적의 대표 착용자.
 *  ① 그 옷을 실제로 입고 있는 주민(저장된 wornWorkId)
 *  ② 그 옷을 선물받은 크루(giftedTo)
 *  ③ 부티크 전담 크루(또는 첫 크루)가 대표 옷으로 입고 산책 (파생 · 저장 없음)
 * 주인공·안내 친구는 크루 산책(D-4)을 하지 않으므로 제외한다.
 */
export function traceFashionWearOf(data: GameData): TraceFashionWear | null {
  const work = traceWorkOf(data, 'fashion');
  if (!work) return null;
  const explicit = (data.residents ?? []).find((r) => r.wornWorkId === work.id);
  if (explicit) return { resident: explicit, work, derived: false };
  const heroId = protagonistOf(data)?.id ?? null;
  if (work.giftedTo) {
    const gifted = data.residents.find((r) => r.id === work.giftedTo && !r.isGuide && r.id !== heroId);
    if (gifted) return { resident: gifted, work, derived: true };
  }
  const stylist = greeterOfShop(data, 'fashion');
  if (stylist && !stylist.isGuide && stylist.id !== heroId && data.buildings.some((b) => b.jobId === 'fashion')) {
    return { resident: stylist, work, derived: true };
  }
  const anyCrew = data.residents.find((r) => !r.isGuide && r.id !== heroId && !!r.jobId);
  if (anyCrew) return { resident: anyCrew, work, derived: true };
  return null;
}

/** 이 주민이 흔적 규칙으로(저장 없이) 입는 대표 옷 — `wornWorkOf` 가 null 일 때만 쓴다 */
export function traceWornWorkFor(data: GameData, resident: Resident | null | undefined): Work | null {
  if (!resident) return null;
  const wear = traceFashionWearOf(data);
  return wear && wear.derived && wear.resident.id === resident.id ? wear.work : null;
}

// ──────────────────────────────────────────────────────────
// 별지기 — 저녁 하늘 별자리
// ──────────────────────────────────────────────────────────

export interface StargazerTrace {
  work: Work;
  payload: StargazerWorkPayload;
  constellationId: string;
  /** 별자리 완성 이름 (예: 토끼 별자리) */
  constellationName: string;
  /** 작품에 이은 선(별자리 edges 인덱스) — 화면엔 이 선과 모든 별점을 그린다 */
  edges: number[];
  /** 저녁(`dayPhase === 'evening'`)에만 하늘에 뜬다 */
  visible: boolean;
}

export function stargazerTraceOf(data: GameData): StargazerTrace | null {
  const work = traceWorkOf(data, 'stargazer');
  if (!work) return null;
  const raw = work.payload as Partial<StargazerWorkPayload> | null | undefined;
  if (!raw || raw.kind !== 'stargazer') return null;
  const payload = sanitizeStargazerPayload(raw);
  const def = STARGAZER_CONSTELLATION_BY_ID[payload.constellation];
  if (!def) return null;
  const edges = payload.edges.filter((i) => Number.isInteger(i) && i >= 0 && i < def.edges.length);
  return {
    work,
    payload,
    constellationId: def.id,
    constellationName: def.noun,
    edges: Array.from(new Set(edges)),
    visible: dayPhaseOf(data) === 'evening',
  };
}

// ──────────────────────────────────────────────────────────
// 작곡가 — 마을 오르골 (마을 진입 직후 · 60~90초마다)
// ──────────────────────────────────────────────────────────

export interface ComposerTrace {
  work: Work;
  payload: ComposerWorkPayload;
}

export function composerTraceOf(data: GameData): ComposerTrace | null {
  const work = traceWorkOf(data, 'composer');
  if (!work) return null;
  const raw = work.payload as Partial<ComposerWorkPayload> | null | undefined;
  if (!raw || raw.kind !== 'composer') return null;
  const payload = sanitizeComposerPayload(raw);
  if (!Array.isArray(payload.notes) || payload.notes.length === 0) return { work, payload };
  return { work, payload };
}

/** 다음 오르골이 울릴 때까지의 간격(ms) — 60~90초, 날짜·곡으로 결정적 */
export function orreryIntervalMs(day: number, workId: string): number {
  let h = Math.abs(Math.floor(day)) * 131;
  for (let i = 0; i < workId.length; i++) h = (h * 31 + workId.charCodeAt(i)) >>> 0;
  const span = ORRERY_MAX_INTERVAL_MS - ORRERY_MIN_INTERVAL_MS;
  return ORRERY_MIN_INTERVAL_MS + (h % (span + 1));
}

// ──────────────────────────────────────────────────────────
// 수의사 — 완치 동물 산책 (축 4 동선 합류)
// ──────────────────────────────────────────────────────────

export interface CuredWalkPlan {
  animal: CuredVisitor['animal'];
  /** 완치 동물이 걸어 다니는 경로 (동물병원 앞마당 → 광장 남서쪽 → 다시 앞마당) */
  route: TerrainPoint[];
}

/** 완치 동물이 노는 광장 자리 — 분수·화단·전시·손님 자리와 겹치지 않는 남서쪽 돌판 */
export const CURED_WALK_SPOT: TerrainPoint = { x: 852, y: 902 };

/** 오후에 완치 동물 1마리가 동물병원 앞마당을 나와 광장까지 산책했다 돌아오는 경로(파생 · 저장 없음) */
export function curedWalkOf(data: GameData, phase: DayPhase = dayPhaseOf(data)): CuredWalkPlan | null {
  if (phase !== 'afternoon') return null;
  const visitors = data.village.curedVisitors ?? [];
  if (visitors.length === 0) return null;
  const vetB = data.buildings.find((b) => b.jobId === 'vet');
  const base = (vetB && PLOT_LAYOUT[vetB.plotId]) || PLOT_LAYOUT.p3;
  if (!base) return null;
  const start: TerrainPoint = { x: base.x - 96, y: base.y + 44 };
  const obstacles = buildObstacles(data.buildings, growthLevelOf(data));
  const there = routeBetween(start, CURED_WALK_SPOT, obstacles);
  const back = routeBetween(CURED_WALK_SPOT, start, obstacles);
  if (!there || !back || there.length === 0 || back.length === 0) return null;
  // routeBetween 은 출발점을 빼고 ‘다음에 걷게 될 점들’을 돌려준다 → 맨 앞에 출발점을 넣어 왕복 경로를 만든다
  return { animal: visitors[0].animal, route: [start, ...there, ...back] };
}

// ──────────────────────────────────────────────────────────
// 수의사 — 완치 동물 ‘다 나았어요!’ 말풍선 차례 (v2.4 보정)
// ──────────────────────────────────────────────────────────

/** 말풍선 한 마리 차례의 주기(초)와 보이는 시간(초) — 두 마리가 동시에 띄우지 않는다 */
export const CURED_BUBBLE_PERIOD = 9;
export const CURED_BUBBLE_SHOW = 5.5;

/**
 * v2.4 — 완치 동물이 2마리 이상이면 “다 나았어요!” 말풍선이 겹친다.
 * 한 번에 딱 한 마리만(차례로 돌아가며) 띄운다 — `still`(reducedMotion)이면 깜빡이지 않고 첫 동물만 계속 보여 준다.
 * @returns active = 지금 차례인 동물 번호, visible = 그 동물의 말풍선을 지금 보여 줄지
 */
export function curedBubbleStateOf(count: number, t: number, still = false): { active: number; visible: boolean } {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return { active: -1, visible: false };
  if (n === 1) return { active: 0, visible: true };
  if (still) return { active: 0, visible: true };
  const tt = Math.max(0, t);
  const cycle = Math.floor(tt / CURED_BUBBLE_PERIOD);
  const phase = tt - cycle * CURED_BUBBLE_PERIOD;
  return { active: cycle % n, visible: phase < CURED_BUBBLE_SHOW };
}

// ──────────────────────────────────────────────────────────
// 흔적 자리 (월드 좌표) — 렌더·겹침 테스트·스냅샷 공용
// ──────────────────────────────────────────────────────────

function plotBaseOf(data: GameData, kind: WorkKind): { x: number; y: number } | null {
  const b = data.buildings.find((x) => x.jobId === kind);
  const plotId = b?.plotId ?? JOB_BY_ID[kind as JobId]?.plotId;
  const def = plotId ? PLOT_LAYOUT[plotId] : undefined;
  return def ? { x: def.x, y: def.y } : null;
}

/**
 * 직업별 흔적이 놓이는 월드 자리들 — 흔적 작품이 없어도 자리 자체는 항상 같은 곳이다(겹침 테스트용).
 *  · fashion 은 ‘입고 다니는’ 흔적이라 고정 자리가 없다(빈 배열).
 *  · farmer 는 성장 3단계 이상이면 노점 위(farmerStall), 그 전에는 같은 자리 땅 위(farmerGround).
 */
export function traceAnchorsOf(data: GameData, kind: WorkKind): TraceSpotDef[] {
  if (kind === 'baker') return [TRACE_PLAZA_SPOTS.bakerPicnic];
  if (kind === 'florist') return [TRACE_PLAZA_SPOTS.floristBed1, TRACE_PLAZA_SPOTS.floristBed2];
  if (kind === 'farmer') return [growthLevelOf(data) >= 3 ? TRACE_PLAZA_SPOTS.farmerStall : TRACE_PLAZA_SPOTS.farmerGround];
  if (kind === 'stargazer') return [TRACE_PLAZA_SPOTS.stargazerSky];
  if (kind === 'fashion') return [];
  const base = plotBaseOf(data, kind);
  if (!base) return [];
  if (kind === 'teacher') return [boardSpotOf(base, STORY_BOARD_SPOT)];
  if (kind === 'hotelier') return [boardSpotOf(base, HOTEL_WELCOME_SPOT)];
  const off = TRACE_SHOP_OFFSETS[kind];
  return off ? [traceShopSpot(base, off)] : [];
}

/** 호텔 웰컴 입간판 곁에 서는 손님 1명 — 작품 id 로 결정적(기본 손님 4명 중 하나) */
export function hotelWelcomeGuestOf(work: Work | null): GuestDef | null {
  const starters = GUEST_POOL.filter((g) => g.starter);
  const pool = starters.length > 0 ? starters : GUEST_POOL;
  if (pool.length === 0) return null;
  const id = work?.id ?? 'hotel';
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  return pool[h % pool.length];
}

// ──────────────────────────────────────────────────────────
// 기억 대사 (반말 통일 — v2.2-fix3)
// ──────────────────────────────────────────────────────────

/** 직업별 흔적 기억 대사 — 크루가 자기 가게의 흔적을 가볍게 언급한다(반말) */
export const TRACE_CREW_LINES: Record<WorkKind, string> = {
  baker: '네가 만든 「{title}」, 광장 피크닉 자리에 놓아 뒀어! 지나가다 냄새 맡아 봐!',
  florist: '네가 만든 「{title}」, 꽃 화단 옆에 세워 뒀어! 꽃밭이 더 환해졌어!',
  vet: '네가 만든 「{title}」 덕분에 완치된 동물 친구들이 마을을 산책하고 있어!',
  fashion: '네가 만든 「{title}」, 마을 친구가 입고 산책하고 있어! 정말 잘 어울리지?',
  artist: '네가 만든 「{title}」, 화실 앞 이젤에 걸어 뒀어! 다들 한눈에 반했어!',
  farmer: '네가 만든 「{title}」, 장터 노점에 올려 뒀어! 오늘 수확한 것처럼 싱싱해!',
  composer: '네가 만든 「{title}」, 마을에 들어오면 오르골처럼 흘러나와! 들어 봐!',
  stargazer: '네가 만든 「{title}」, 저녁 하늘에 별자리로 떠 있어! 해가 지면 꼭 봐!',
  teacher: '네가 만든 동화 「{title}」, 학교 앞 이야기 게시판에 붙여 뒀어!',
  hotelier: '네가 만든 「{title}」, 호텔 문 앞 웰컴 입간판에 걸어 뒀어! 손님들이 반가워해!',
};

export function traceCrewLine(kind: WorkKind, title: string): string {
  const t = (title ?? '').trim() || '작품';
  return (TRACE_CREW_LINES[kind] ?? '네가 만든 「{title}」, 마을에 잘 보이게 둬 뒀어!').replace('{title}', t);
}
