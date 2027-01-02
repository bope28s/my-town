/**
 * v2.2 (Phase 1 · 축 4-3 / 4-4) — 크루의 기억 대사와 일상 대화(무제한).
 *
 *  · 기억 대사(crewLines)는 저장 없이 지금 데이터에서 파생만 한다 — 우선순위:
 *      ① 선물 기억(선물해 준 작품) ② 생활 이야기 여운 ③ 연작 현재 편
 *      ④ 마을 흔적 기억(v2.3) ⑤ 단골 손님의 작품 기억 ⑥ 단짝 관계 ⑦ 기본 인사
 *    기존에 선물 반응이 모두 ‘player’ 문구로 떨어지던 결함도 여기서 크루별 문구로 교정한다.
 *  · 일상 대화(dailyTalkFor)는 플레이어가 먼저 말을 거는 대화다 — 부탁 아님·보상 없음·상한과 날짜 카운트 밖(무제한).
 *    저장하지 않고 `day`·`phase`·직업·차례(turn) 로 결정적으로 조립한다.
 */
import type { DayPhase, GameData, JobId, Resident, Work, WorkKind } from './types';
import { JOB_BY_ID } from '../data/jobs';
import { crewProfileOf, fillProfileLine, isWorkKindJobId, bestieOf } from '../data/crewProfiles';
import { greeterOfShop } from './firstJob';
import { josa } from './josa';
import { dayPhaseOf, dayActionsOf } from './dayPhase';
import { GUEST_POOL } from '../data/guests';
import { traceWorkOf, traceCrewLine } from './villageTraces';
import { seriesTemplateOf } from '../data/storySeries';

const GUEST_NAMES: Record<string, string> = Object.fromEntries(GUEST_POOL.map((g) => [g.id, g.name]));

function shopNameOf(data: GameData, jobId: JobId | null | undefined): string {
  if (!jobId) return '가게';
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (!b) return JOB_BY_ID[jobId]?.buildingName ?? '가게';
  return b.customName || b.facade.signText || JOB_BY_ID[jobId]?.buildingName || '가게';
}

function crewOf(data: GameData, jobId: JobId | null | undefined): Resident | undefined {
  if (!jobId) return undefined;
  return greeterOfShop(data, jobId);
}

function crewNameOf(data: GameData, jobId: JobId | null | undefined): string {
  return crewOf(data, jobId)?.name ?? '친구';
}

function isOpenShop(data: GameData, jobId: JobId | null | undefined): boolean {
  return !!jobId && data.buildings.some((b) => b.jobId === jobId);
}

/** ① 선물 기억 — 이 크루에게 선물한 작품(최신)에 대한 고마움 */
function giftMemoryLines(data: GameData, jobId: WorkKind): string[] {
  const crew = crewOf(data, jobId);
  if (!crew) return [];
  const profile = crewProfileOf(jobId);
  const gifted = data.works
    .filter((w) => w.giftedTo === crew.id)
    .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of gifted) {
    const title = (w.title ?? '작품').trim() || '작품';
    if (seen.has(title)) continue;
    seen.add(title);
    out.push(fillProfileLine(profile?.thanksLine ?? '지난번에 선물해 준 「{title}」, 정말 좋았어! 고마워!', { title }));
    if (out.length >= 2) break;
  }
  return out;
}

/** ② 이야기 여운 기억 — 이 크루가 얽힌 완료된 생활 이야기의 ‘다음 날 기억 대사’ */
function storyMemoryLines(data: GameData, jobId: WorkKind): string[] {
  const crew = crewOf(data, jobId);
  const stories = data.village.lifeStories?.stories ?? [];
  const rel = stories
    .filter((s) => s.stage === 'done' && s.afterglow?.done)
    .filter((s) => s.motive?.fromJobId === jobId || s.motive?.aboutJobId === jobId || (crew && s.motive?.aboutResidentId === crew.id))
    .sort((a, b) => (b.afterglow?.doneDay ?? 0) - (a.afterglow?.doneDay ?? 0) || b.updatedAt - a.updatedAt);
  const out: string[] = [];
  for (const s of rel) {
    const line = s.afterglow.tomorrowLine || s.afterglow.memoryLine;
    if (line && !out.includes(line)) out.push(line);
    if (out.length >= 2) break;
  }
  return out;
}

/** ③ 연작 기억 — 진행 중인 연작의 이 가게 편, 끝난 연작은 다음 날 기억 대사(반말) */
function seriesMemoryLines(data: GameData, jobId: WorkKind): string[] {
  const series = data.village.lifeStories?.series ?? [];
  const out: string[] = [];
  // 끝난 연작 — 한 컷이 남은 연작은 참여한 가게(주최·보탦 가게)가 다음 날 기억을 건넨다
  for (const s of [...series].reverse()) {
    if (s.status !== 'done' || !s.tableauId) continue;
    const tpl = seriesTemplateOf(s.templateId);
    const hosts = [...(tpl?.hosts ?? []), ...(tpl?.requires ?? [])];
    const joined = (s.contributedJobIds ?? []).includes(jobId) || hosts.includes(jobId);
    if (!joined) continue;
    out.push(tpl?.memoryLine ?? `어제 「${s.title}」 광장 잔치, 정말 좋았어!`);
    if (out.length >= 1) break;
  }
  // 진행 중인 연작 — 이 가게 편이거나 보탦 가게
  for (const s of series) {
    if (s.status === 'done') continue;
    const ep = s.episodes.find((e) => e.ep === s.episode);
    if (!ep) continue;
    if (ep.jobId !== jobId && !(s.contributedJobIds ?? []).includes(jobId)) continue;
    out.push(`「${s.title}」 ${ep.ep}일차 — ${ep.line}`);
  }
  return out.slice(0, 1);
}

/** ④ 마을 흔적 기억 (v2.3 Phase 2) — 네가 만든 「○○」이 마을의 제자리에 보인다 */
function traceMemoryLines(data: GameData, jobId: WorkKind): string[] {
  const w = traceWorkOf(data, jobId);
  if (!w) return [];
  return [traceCrewLine(jobId, (w.title ?? '').trim() || '작품')];
}

/** ⑤ 단골 손님의 작품 기억 */
function guestMemoryLines(data: GameData, jobId: WorkKind): string[] {
  const stamps = data.village.guestStamps ?? {};
  const out: string[] = [];
  for (const [gid, st] of Object.entries(stamps)) {
    if (!st?.lastWorkTitle) continue;
    if (st.lastWorkKind !== jobId) continue;
    const name = GUEST_NAMES[gid] ?? '';
    if (!name) continue;
    out.push(`${name} 손님이 우리 가게 「${st.lastWorkTitle}」${josa(st.lastWorkTitle, '을/를')} 아직도 기억하더라!`);
  }
  return out.slice(0, 2);
}

/** ⑥ 단짝 관계 대사 — 단짝 가게가 열려 있으면 */
function relationLines(data: GameData, jobId: WorkKind): string[] {
  const profile = crewProfileOf(jobId);
  const bestie = bestieOf(jobId);
  if (!profile || !bestie || !isOpenShop(data, bestie)) return [];
  return [fillProfileLine(profile.relationLine, { name: crewNameOf(data, bestie) })];
}

/** 우선순위 순 기억 대사만 (기본 인사 제외) */
export function crewMemoryLines(data: GameData, jobId: JobId | null | undefined): string[] {
  if (!isWorkKindJobId(jobId)) return [];
  const out: string[] = [];
  const push = (lines: string[]) => {
    for (const l of lines) if (l && !out.includes(l)) out.push(l);
  };
  push(giftMemoryLines(data, jobId));
  push(storyMemoryLines(data, jobId));
  push(seriesMemoryLines(data, jobId));
  push(traceMemoryLines(data, jobId));
  push(guestMemoryLines(data, jobId));
  push(relationLines(data, jobId));
  return out;
}

/** 기본 인사 (기억이 없을 때) */
export function crewGreetingLines(data: GameData, jobId: JobId | null | undefined): string[] {
  if (!isWorkKindJobId(jobId)) return [];
  const profile = crewProfileOf(jobId);
  if (!profile) return [];
  return profile.greeting.map((l) => fillProfileLine(l, { shop: shopNameOf(data, jobId), name: crewNameOf(data, jobId) }));
}

/** 기억 대사 → 기본 인사 순서의 전체 크루 대사 (마을 클릭·실내 첫 인사용) */
export function crewLines(data: GameData, jobId: JobId | null | undefined): string[] {
  const mem = crewMemoryLines(data, jobId);
  const hello = crewGreetingLines(data, jobId);
  return mem.length > 0 ? [...mem, ...hello] : hello;
}

// ──────────────────────────────────────────────────────────
// 일상 대화 — 플레이어가 먼저 말 걸기 (무제한 · 저장 없음 · 자동 사건 카운트 밖)
// ──────────────────────────────────────────────────────────

export interface DailyTalk {
  speaker: string;
  jobId: JobId | null;
  phase: DayPhase;
  /** 기억 대사 (있으면 카드에 강조해 보여 준다) */
  memory: string | null;
  /** 이번 차례의 대사 3줄 — 시간대 인사 + 한 가지 이야기 + 잡담 */
  lines: string[];
  turn: number;
}

// v2.2-fix3 — 일상 대화는 크루가 직접 건네는 말이므로 크루 프로필·이야기 동기와 같은 친근한 반말로 통일한다.
// 한 카드 안에서 해요체·반말이 섞이지 않게 인사말·분위기 대사·기본값을 모두 같은 말투로 둔다.
const PHASE_GREETING: Record<DayPhase, string[]> = {
  morning: ['좋은 아침! 오늘도 반가워.', '아침 공기가 참 맑아!', '좋은 아침! 오늘은 어떤 하루가 될까?'],
  afternoon: ['오후 햇살이 참 좋아!', '안녕! 오후 마을은 한결 활기차.', '점심은 맛있게 먹었어?'],
  evening: ['해가 지려고 해. 오늘 하루 어땠어?', '저녁 바람이 시원해!', '오늘도 수고 많았어. 저녁 시간이 참 좋네.'],
};

const TURN_LINES: Record<DayPhase, string[]> = {
  morning: ['아침 일찍 마을을 한 바퀴 돌았어!', '오늘은 어제보다 더 재밌는 일이 생길 것 같아.'],
  afternoon: ['오후엔 마을 친구들이 이곳저곳을 다니더라고.', '따뜻한 오후에는 가만히 앉아 있어도 기분이 좋아.'],
  evening: ['오늘 하루 동안 마을이 참 조용하고 평화로웠어.', '내일은 또 어떤 일이 생길까? 기대돼.'],
};

/**
 * 일상 대화 — 몇 번을 말을 걸어도(무제한) 열린다. 부탁이 아니고 보상도 없으며 저장 상태를 바꾸지 않는다.
 * `turn` 은 UI 가 말을 걸 때마다 1씩 올려 주는 지역 값(저장하지 않는다) — 대사가 차례로 돌아간다.
 */
export function dailyTalkFor(data: GameData, jobId: JobId | null | undefined, turn = 0): DailyTalk {
  if (!isWorkKindJobId(jobId)) {
    const player = data.residents.find((r) => r.id === data.village.protagonistId) ?? data.residents.find((r) => !r.isGuide);
    return { speaker: player?.name ?? '주인공', jobId: null, phase: dayPhaseOf(data), memory: null, lines: ['마을을 천천히 둘러보고 있어.'], turn };
  }
  const profile = crewProfileOf(jobId);
  const crew = crewOf(data, jobId);
  const speaker = crew?.name ?? profile?.jobId ?? '친구';
  const phase = dayPhaseOf(data);
  const day = data.village.day;
  const seed = day * 7 + (dayActionsOf(data.village) + 1) * 3;
  const pickIdx = (pool: string[], offset: number): string | null => {
    if (pool.length === 0) return null;
    return pool[(((seed + turn + offset) % pool.length) + pool.length) % pool.length];
  };

  // 이번 차례에 보여 줄 한 가지 이야기 후보 — 취향 · 오늘 마을 소식 · 잡담
  const likes = profile?.likes;
  const storyPool: string[] = [];
  // ③ 오늘 마을에서 본 일
  const series = (data.village.lifeStories?.series ?? []).find((s) => s.status !== 'done');
  if (series) {
    const ep = series.episodes.find((e) => e.ep === series.episode);
    if (ep) storyPool.push(`요즘 「${series.title}」 ${ep.ep}일차가 진행 중이야 — “${ep.line}”`);
  }
  const mg = data.village.lifeStories?.morningGuest;
  if (mg && mg.day === day) storyPool.push('아침에 손님이 찾아왔다던데, 정말 반가웠어!');
  const openStory = (data.village.lifeStories?.stories ?? []).find((s) => s.stage === 'active' || s.stage === 'offer');
  if (openStory) storyPool.push(`「${openStory.title}」 이야기, 나도 궁금해!`);
  const recentWork: Work | undefined = [...data.works].sort((a, b) => b.createdAt - a.createdAt)[0];
  if (recentWork) storyPool.push(`「${recentWork.title}」 정말 멋졌어! 나도 자꾸 생각나.`);
  // ② 취향 이야기
  if (likes) {
    storyPool.push(`난 ${likes.color}${josa(likes.color, '을/를')} 좋아해. ${likes.hobby}${josa(likes.hobby, '을/를')} 할 때가 제일 신나!`);
    storyPool.push(`오늘은 ${likes.food} 생각이 나… ${speaker}${josa(speaker, '은/는')} 그게 제일 좋아!`);
  }
  for (const l of profile?.dailyLines ?? []) storyPool.push(l);

  const greetPool = PHASE_GREETING[phase];
  const greeting = pickIdx(greetPool, 0) ?? '안녕!';
  const mid = pickIdx(storyPool, 0) ?? '오늘도 마을이 평화로워.';
  const tailPool = [...(profile?.dailyLines ?? []), ...TURN_LINES[phase]];
  const tail = pickIdx(tailPool, 3) ?? '천천히 둘러보고 가!';
  const lines = [greeting, mid];
  if (tail !== mid && tail !== greeting) lines.push(tail);

  const memory = crewMemoryLines(data, jobId)[0] ?? null;
  return { speaker, jobId, phase, memory, lines, turn };
}

/** 마을·실내에서 크루 옆에 보여 줄 짧은 한 줄 (말풍선/나레이터용) */
export function crewShortLine(data: GameData, jobId: JobId | null | undefined): string {
  const mem = crewMemoryLines(data, jobId);
  if (mem.length > 0) return mem[0];
  const hello = crewGreetingLines(data, jobId);
  if (hello.length > 0) return hello[0];
  return '안녕! 오늘도 좋은 하루야.';
}

/** 작품 종류 → 그 작품을 만든 가게 직업 (10직업 모두 1:1) */
export function jobOfWorkKind(kind: WorkKind): JobId {
  return kind;
}

