/**
 * v2.2 (Phase 1 · 축 6) — 서사형 생활 사건 엔진 (순수 함수).
 *
 * ‘심부름’이 아니라 ‘사건 경험’:
 *   발단(이웃 수다/발견) → 동기(내가 끼어들기 / 기존 작품 선물) → 여운(반응·마을 변화·추억 한 줄·다음 날 기억)
 *
 * 규칙(§6-7 확정):
 *   · 진행 중(active) 생활 부탁은 마을 전체 1개 · 열린 자동 사건은 최대 2개(진행 1 + 발단만 본 1)
 *   · 하루에 새로 시작하는 기본 자동 사건 1개 — 아니면 트리거는 버려진다(쌓지 않음)
 *   · 구 자동 이벤트(villageEvents 의 열린 부탁)가 있으면 새 이야기와 겹치지 않는다(호환 슬롯)
 *   · 일상 대화(말 걸기)·연작 자동 진행은 이 판정을 거치지 않는다
 */
import type {
  ActiveVillageEvent,
  GameData,
  JobId,
  LifeStoriesState,
  LifeStory,
  LifeStoryStage,
  StorySeries,
  Village,
  Work,
  WorkKind,
} from './types';
import { JOB_BY_ID } from '../data/jobs';
import { guestDefOf } from '../data/guests';
import { josa } from './josa';
import { greeterOfShop, protagonistOf } from './firstJob';
import { recordEventMemory } from './villageMemory';
import { eventsStateOf } from './villageEvents';
import { isWorkKindJobId } from '../data/crewProfiles';
import { XP_THRESHOLDS } from './types';
import {
  FIRST_GREETING_TEMPLATE_ID,
  LIFE_STORY_TEMPLATES,
  SERIES_TEMPLATES,
  firstGreetingReward,
  firstGreetingTemplateId,
  lifeStoryTemplateOf,
  seriesTemplateOf,
  type LifeStoryTemplate,
  type StoryCtx,
  type StorySeriesTemplate,
} from '../data/lifeStoryTemplates';
import { openPlazaStage, seriesJoinJobsFor } from './tableaux';
import { dayPhaseOf } from './dayPhase';

export const MAX_ACTIVE_LIFE_STORIES = 1;
export const MAX_OPEN_LIFE_STORIES = 2;
export const MAX_AUTO_EVENTS_PER_DAY = 1;
export const LIFE_STORY_KEEP = 20;
export const USED_TRIGGERS_KEEP = 40;
export const MAX_ACTIVE_SERIES = 1;
export const SERIES_KEEP = 5;

export const MORNING_GUEST_TEMPLATE_ID = 'story-morning-guest';

function levelFor(xp: number): number {
  let level = 1;
  for (let i = 0; i < XP_THRESHOLDS.length; i++) if (xp >= XP_THRESHOLDS[i]) level = i + 1;
  return Math.min(level, 5);
}

function shopNameOf(data: GameData, jobId: JobId | null | undefined): string {
  if (!jobId) return '마을';
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (!b) return JOB_BY_ID[jobId]?.buildingName ?? '가게';
  return b.customName || b.facade.signText || JOB_BY_ID[jobId]?.buildingName || '가게';
}

function crewNameOf(data: GameData, jobId: JobId | null | undefined, fallback = '친구'): string {
  if (!jobId) return protagonistOf(data)?.name ?? fallback;
  const r = greeterOfShop(data, jobId);
  return r?.name ?? fallback;
}

function touch(data: GameData, village: Village, now: number): GameData {
  return { ...data, village: { ...village, updatedAt: now } };
}

// ──────────────────────────────────────────────────────────
// 상태 정규화
// ──────────────────────────────────────────────────────────

export interface LifeStoriesNorm extends LifeStoriesState {
  stories: LifeStory[];
  seq: number;
  usedTriggers: string[];
  series: StorySeries[];
}

export function lifeStoriesOf(village: Village | null | undefined): LifeStoriesNorm {
  const st = village?.lifeStories;
  const stories = Array.isArray(st?.stories) ? st!.stories.filter((s): s is LifeStory => !!s && typeof s.id === 'string' && !!s.stage) : [];
  return {
    stories,
    seq: st?.seq ?? 0,
    lastSpawnDay: st?.lastSpawnDay,
    morningGuest: st?.morningGuest ?? null,
    usedTriggers: Array.isArray(st?.usedTriggers) ? st!.usedTriggers! : [],
    series: Array.isArray(st?.series) ? st!.series! : [],
  };
}

function writeState(data: GameData, state: LifeStoriesState, now: number): GameData {
  // 상한: 최신 LIFE_STORY_KEEP 편만 남기되 열려 있는 이야기는 반드시 유지한다
  const open = state.stories.filter((s) => isOpenStage(s.stage));
  const closed = state.stories.filter((s) => !isOpenStage(s.stage)).slice(-Math.max(0, LIFE_STORY_KEEP - open.length));
  const stories = [...open, ...closed].sort((a, b) => a.createdAt - b.createdAt);
  const usedTriggers = (state.usedTriggers ?? []).slice(-USED_TRIGGERS_KEEP);
  const series = (state.series ?? []).slice(-SERIES_KEEP);
  return touch(data, { ...data.village, lifeStories: { ...state, stories, usedTriggers, series } }, now);
}

export function isOpenStage(stage: LifeStoryStage): boolean {
  return stage === 'prologue' || stage === 'offer' || stage === 'active';
}

export function openLifeStories(data: GameData): LifeStory[] {
  return lifeStoriesOf(data.village).stories.filter((s) => isOpenStage(s.stage));
}

export function activeLifeStory(data: GameData): LifeStory | null {
  return lifeStoriesOf(data.village).stories.find((s) => s.stage === 'active') ?? null;
}

export function storyById(data: GameData, storyId: string): LifeStory | null {
  return lifeStoriesOf(data.village).stories.find((s) => s.id === storyId) ?? null;
}

/** 구 자동 이벤트(villageEvents) 중 아직 열려 있는 부탁 수 — 호환 슬롯 계산용 */
export function legacyOpenEventCount(data: GameData): number {
  const evs: ActiveVillageEvent[] = data.village.villageEvents?.events ?? [];
  return evs.filter((e) => e && (e.status === 'available' || e.status === 'active' || e.status === 'ready_to_report')).length;
}

/**
 * 새 기본 자동 사건을 시작해도 되는지 (일상 대화·연작 자동 진행은 이 판정을 거치지 않는다).
 *  · 열린 자동 사건(생활 이야기 + 구 자동 이벤트) < 2
 *  · 오늘 새 기본 자동 사건을 아직 시작하지 않음
 *  · 구 자동 이벤트 중 열린 것이 없음 (새 이야기와 겹치지 않게)
 */
export function canStartAutoStory(data: GameData): boolean {
  const st = lifeStoriesOf(data.village);
  const legacy = legacyOpenEventCount(data);
  if (legacy > 0) return false;
  const open = st.stories.filter((s) => isOpenStage(s.stage)).length + legacy;
  if (open >= MAX_OPEN_LIFE_STORIES) return false;
  if (st.lastSpawnDay === data.village.day) return false;
  return true;
}

/** 같은 템플릿으로 이미 이야기가 있었는지(첫 인사 제외 — 한 번만) */
function templateUsed(stories: LifeStory[], templateId: string): boolean {
  return stories.some((s) => s.templateId === templateId && s.stage !== 'dropped');
}

function templateAvailable(data: GameData, t: LifeStoryTemplate): boolean {
  const open = new Set(data.buildings.map((b) => b.jobId));
  if (!open.has(t.fromJob)) return false;
  if (t.aboutJob && !open.has(t.aboutJob)) return false;
  return true;
}

function ctxFor(data: GameData, opts: { fromJob: WorkKind; aboutJob?: WorkKind | null; title?: string | null; guestName?: string | null }): StoryCtx {
  const fromName = crewNameOf(data, opts.fromJob);
  const aboutName = opts.aboutJob ? crewNameOf(data, opts.aboutJob) : fromName;
  return {
    fromName,
    aboutName,
    fromShop: shopNameOf(data, opts.fromJob),
    aboutShop: shopNameOf(data, opts.aboutJob ?? opts.fromJob),
    title: opts.title || '작품',
    guestName: opts.guestName || '손님',
  };
}

function nextSeq(st: LifeStoriesState): number {
  return Math.max(st.seq ?? 0, st.stories.length) + 1;
}

// ──────────────────────────────────────────────────────────
// 이야기 만들기 · 트리거
// ──────────────────────────────────────────────────────────

/** 템플릿 하나로 이야기(발단 단계)를 만든다 */
function buildFromTemplate(data: GameData, t: LifeStoryTemplate, work: Work | null, now: number, seq: number): LifeStory {
  const aboutJob = t.aboutJob ?? t.fromJob;
  const title = work?.title ?? latestWorkTitleOf(data, aboutJob) ?? '작품';
  const c = ctxFor(data, { fromJob: t.fromJob, aboutJob: t.aboutJob ?? null, title });
  const aboutResident = greeterOfShop(data, aboutJob) ?? null;
  const join = t.acceptKind === 'join';
  const day = data.village.day;
  const steps = join
    ? []
    : [
        {
          jobId: t.fromJob as JobId,
          instruction: t.motive(c),
          acceptKind: t.fromJob,
          done: false,
        },
      ];
  return {
    id: `ls-s${data.slot.slotId}-${seq}`,
    templateId: t.id,
    title: t.title,
    stage: 'prologue',
    prologue: { kind: work ? 'work-made' : 'talk', speakerJobId: t.fromJob, line: t.prologue(c), day, seen: false },
    motive: {
      fromJobId: t.fromJob,
      aboutJobId: aboutJob,
      aboutResidentId: aboutResident?.id ?? null,
      line: t.motive(c),
      acceptKind: t.acceptKind,
    },
    steps,
    step: 0,
    afterglow: {
      reactLine: t.react(c),
      worldLine: t.world(c),
      memoryLine: t.memory(c),
      tomorrowLine: t.tomorrow(c),
      done: false,
    },
    fromWorkId: work?.id ?? null,
    fromWorkKind: work && isWorkKindJobId(work.jobId) ? work.jobId : null,
    seriesId: null,
    reward: { ...t.reward },
    createdAt: now,
    updatedAt: now,
    day,
  };
}

function latestWorkTitleOf(data: GameData, jobId: JobId | null | undefined): string | null {
  const w = [...data.works].filter((x) => !jobId || x.jobId === jobId).sort((a, b) => b.createdAt - a.createdAt)[0];
  return w?.title ?? null;
}

/**
 * 작품 완성 직후 — 그 작품에서 이어지는 발단/동기 후보가 있으면 이야기를 하나 연다.
 * 상한(열린 자동 사건 2·하루 1개·구 자동 이벤트 0)에 걸리면 트리거는 버려진다(쌓지 않음).
 */
export function triggerAfterWork(data: GameData, work: Pick<Work, 'id' | 'title' | 'jobId'>, now = Date.now()): { data: GameData; started: LifeStory | null } {
  const st = lifeStoriesOf(data.village);
  const key = `work:${work.id}`;
  if (st.usedTriggers.includes(key)) return { data, started: null };
  const candidates = LIFE_STORY_TEMPLATES.filter(
    (t) => t.triggerWorkKind === work.jobId && !templateUsed(st.stories, t.id) && templateAvailable(data, t),
  );
  if (candidates.length === 0) return { data, started: null };
  if (!canStartAutoStory(data)) return { data, started: null };
  const t = candidates[0];
  const seq = nextSeq(st);
  const story = buildFromTemplate(data, t, { ...work, createdAt: now } as Work, now, seq);
  const nextState: LifeStoriesState = {
    ...st,
    seq,
    lastSpawnDay: data.village.day,
    stories: [...st.stories, story],
    usedTriggers: [...st.usedTriggers, key],
  };
  return { data: writeState(data, nextState, now), started: story };
}

/**
 * 가게 첫 방문/대화 — 그 가게의 ‘첫 이야기’ 동기를 딱 1개 연다(이미 이 가게의 첫 이야기가 있으면 안 연다).
 * 건물을 지어도 부탁은 생기지 않고, 첫 방문 뒤에야 이 동기가 열린다.
 */
export function triggerAfterShopVisit(data: GameData, jobId: JobId, now = Date.now()): { data: GameData; story: LifeStory | null } {
  if (!data.buildings.some((b) => b.jobId === jobId)) return { data, story: null };
  if (!isWorkKindJobId(jobId)) return { data, story: null };
  const st = lifeStoriesOf(data.village);
  const templateId = firstGreetingTemplateId(jobId);
  if (templateUsed(st.stories, templateId)) return { data, story: null };
  if (!canStartAutoStory(data)) return { data, story: null };
  const shop = shopNameOf(data, jobId);
  const crew = crewNameOf(data, jobId);
  const seq = nextSeq(st);
  const day = data.village.day;
  const crewRes = greeterOfShop(data, jobId) ?? null;
  const story: LifeStory = {
    id: `ls-s${data.slot.slotId}-${seq}`,
    templateId,
    title: `${shop}의 첫 이야기`,
    stage: 'offer',
    prologue: {
      kind: 'shop-open',
      speakerJobId: jobId,
      line: `${crew}${josa(crew, '이/가')} 새 가게 「${shop}」 문을 열고 첫 손님을 기다리고 있어요.`,
      day,
      seen: true,
    },
    motive: {
      fromJobId: jobId,
      aboutJobId: jobId,
      aboutResidentId: crewRes?.id ?? null,
      line: `첫 손님을 반갑게 맞이하고 싶어. 우리 가게 첫 작품을 만들어 줄래?`,
      acceptKind: 'make',
    },
    steps: [
      {
        jobId,
        instruction: `「${shop}」의 첫 작품을 만들어요`,
        acceptKind: jobId as WorkKind,
        done: false,
      },
    ],
    step: 0,
    afterglow: {
      reactLine: `${crew}${josa(crew, '이/가')} 첫 작품을 들고 환하게 웃었어요. “첫 손님이 정말 좋아하셨어!”`,
      worldLine: `「${shop}」에 첫 작품이 놓였어요.`,
      memoryLine: `「${shop}」의 첫 작품이 첫 손님을 웃게 했어요.`,
      tomorrowLine: '어제 첫 손님, 또 오겠대! 정말 기뻤어.',
      done: false,
    },
    fromWorkId: null,
    fromWorkKind: null,
    seriesId: null,
    reward: firstGreetingReward(),
    createdAt: now,
    updatedAt: now,
    day,
  };
  const nextState: LifeStoriesState = {
    ...st,
    seq,
    lastSpawnDay: day,
    stories: [...st.stories, story],
    usedTriggers: [...st.usedTriggers, `visit:${jobId}`],
  };
  return { data: writeState(data, nextState, now), story };
}

/** 발단 → 동기 (prologue → offer) — 플레이어가 그 크루에게 말을 걸었을 때 */
export function offerLifeStory(data: GameData, storyId: string, now = Date.now()): GameData {
  const st = lifeStoriesOf(data.village);
  const story = st.stories.find((s) => s.id === storyId);
  if (!story) return data;
  if (story.stage !== 'prologue' && story.stage !== 'offer') return data;
  if (story.stage === 'offer' && story.prologue.seen) return data;
  const updated: LifeStory = { ...story, stage: 'offer', prologue: { ...story.prologue, seen: true }, updatedAt: now };
  const nextState: LifeStoriesState = { ...st, stories: st.stories.map((s) => (s.id === storyId ? updated : s)) };
  return writeState(data, nextState, now);
}

/** 발단 장면을 봤다고 표시만 한다(카드 닫기) */
export function markPrologueSeen(data: GameData, storyId: string, now = Date.now()): GameData {
  const st = lifeStoriesOf(data.village);
  const story = st.stories.find((s) => s.id === storyId);
  if (!story || story.prologue.seen) return data;
  const updated: LifeStory = { ...story, prologue: { ...story.prologue, seen: true }, updatedAt: now };
  return writeState(data, { ...st, stories: st.stories.map((s) => (s.id === storyId ? updated : s)) }, now);
}

export type LifeStoryActionResult =
  | { ok: true; data: GameData; resolved: LifeStory | null }
  | { ok: false; reason: 'no_story' | 'not_offer' | 'active_exists' | 'no_work' | 'wrong_kind' | 'already_gifted' | 'not_here' };

/** 여운 마무리 — 보상 조용히 지급 · 추억첩 카드 · doneDay 기록 */
function completeStory(data: GameData, story: LifeStory, work: Pick<Work, 'id' | 'title' | 'jobId'> | null, now: number): GameData {
  const day = data.village.day;
  const reward = story.reward ?? { coins: 0, xp: 0 };
  const coins = Math.max(0, Math.round(data.village.coins + (reward.coins || 0)));
  const xpJob = story.motive?.fromJobId ?? story.prologue.speakerJobId ?? null;
  const jobProgress = xpJob
    ? data.jobProgress.map((jp) => (jp.jobId === xpJob ? { ...jp, xp: jp.xp + (reward.xp || 0), level: levelFor(jp.xp + (reward.xp || 0)) } : jp))
    : data.jobProgress;
  const done: LifeStory = {
    ...story,
    stage: 'done',
    step: story.steps.length,
    steps: story.steps.map((s) => (s.done ? s : { ...s, done: true })),
    afterglow: { ...story.afterglow, done: true, doneDay: day },
    updatedAt: now,
  };
  let next: GameData = {
    ...data,
    village: {
      ...data.village,
      coins,
      lifeStories: { ...lifeStoriesOf(data.village), stories: lifeStoriesOf(data.village).stories.map((s) => (s.id === story.id ? done : s)) },
      updatedAt: now,
    },
    jobProgress,
  };
  // 추억첩에 ‘이야기 한 줄’ 카드로 남긴다(요약 = memoryLine)
  next = recordEventMemory(
    next,
    {
      title: done.title,
      templateId: done.templateId,
      jobId: done.motive?.fromJobId ?? done.prologue.speakerJobId ?? null,
      doneLine: done.afterglow.memoryLine,
      guestId: null,
      guestName: null,
      workId: work?.id ?? done.fromWorkId ?? null,
      workTitle: work?.title ?? null,
    },
    now,
  );
  return next;
}

/** [응, 해 볼게] — offer → active. 부탁 없는 사건('join')은 바로 여운으로 마무리된다 */
export function acceptLifeStory(data: GameData, storyId: string, now = Date.now()): LifeStoryActionResult {
  const st = lifeStoriesOf(data.village);
  const story = st.stories.find((s) => s.id === storyId);
  if (!story) return { ok: false, reason: 'no_story' };
  if (story.stage !== 'offer') return { ok: false, reason: 'not_offer' };
  if (st.stories.some((s) => s.stage === 'active' && s.id !== storyId)) return { ok: false, reason: 'active_exists' };
  const join = story.motive?.acceptKind === 'join' || story.steps.length === 0;
  if (join) {
    const resolved: LifeStory = { ...story, stage: 'active', step: 0, updatedAt: now };
    const withActive = writeState(data, { ...st, stories: st.stories.map((s) => (s.id === storyId ? resolved : s)) }, now);
    const after = completeStory(withActive, resolved, null, now);
    return { ok: true, data: after, resolved: storyById(after, storyId) };
  }
  const updated: LifeStory = { ...story, stage: 'active', step: 0, updatedAt: now };
  const next = writeState(data, { ...st, stories: st.stories.map((s) => (s.id === storyId ? updated : s)) }, now);
  return { ok: true, data: next, resolved: null };
}

/** [다음에] — offer → dropped (기록은 남기고 자리만 비운다) */
export function declineLifeStory(data: GameData, storyId: string, now = Date.now()): GameData {
  const st = lifeStoriesOf(data.village);
  const story = st.stories.find((s) => s.id === storyId);
  if (!story || story.stage !== 'offer') return data;
  const updated: LifeStory = { ...story, stage: 'dropped', updatedAt: now };
  return writeState(data, { ...st, stories: st.stories.map((s) => (s.id === storyId ? updated : s)) }, now);
}

/** [이미 만든 작품 선물하기] — offer + acceptKind 'gift' → 기존 작품을 선물하고 바로 여운 */
export function giftLifeStory(data: GameData, storyId: string, workId: string, now = Date.now()): LifeStoryActionResult {
  const st = lifeStoriesOf(data.village);
  const story = st.stories.find((s) => s.id === storyId);
  if (!story) return { ok: false, reason: 'no_story' };
  if (story.stage !== 'offer' && story.stage !== 'active') return { ok: false, reason: 'not_offer' };
  if (story.motive?.acceptKind !== 'gift') return { ok: false, reason: 'not_offer' };
  if (st.stories.some((s) => s.stage === 'active' && s.id !== storyId)) return { ok: false, reason: 'active_exists' };
  const work = data.works.find((w) => w.id === workId);
  if (!work) return { ok: false, reason: 'no_work' };
  if (work.giftedTo) return { ok: false, reason: 'already_gifted' };
  const step = story.steps[story.step] ?? story.steps[0];
  if (step && step.acceptKind && step.acceptKind !== work.jobId) return { ok: false, reason: 'wrong_kind' };
  // 선물 — 그 이야기의 주인공(aboutResidentId)에게. 없으면 동기를 건넨 가게의 크루
  const residentId =
    story.motive.aboutResidentId ??
    (story.motive.aboutJobId ? greeterOfShop(data, story.motive.aboutJobId)?.id : undefined) ??
    greeterOfShop(data, story.motive.fromJobId)?.id ??
    null;
  let next = data;
  if (residentId && data.residents.some((r) => r.id === residentId)) {
    const progress = next.jobProgress.find((p) => p.jobId === work.jobId);
    const xp = (progress?.xp ?? 0) + 3;
    next = {
      ...next,
      residents: next.residents.map((r) => (r.id === residentId ? { ...r, affinity: (r.affinity ?? 0) + 1 } : r)),
      works: next.works.map((w) => (w.id === workId ? { ...w, giftedTo: residentId, updatedAt: now, version: w.version + 1 } : w)),
      jobProgress: next.jobProgress.map((p) => (p.jobId === work.jobId ? { ...p, xp, level: levelFor(xp) } : p)),
    };
  }
  const gifted: LifeStory = {
    ...story,
    stage: 'active',
    steps: story.steps.map((s, i) => (i === story.step ? { ...s, done: true, workId, workTitle: work.title, doneAt: now } : s)),
    step: Math.min(story.steps.length, story.step + 1),
    updatedAt: now,
  };
  const st2 = lifeStoriesOf(next.village);
  next = writeState(next, { ...st2, stories: st2.stories.map((s) => (s.id === storyId ? gifted : s)) }, now);
  next = completeStory(next, gifted, work, now);
  return { ok: true, data: next, resolved: storyById(next, storyId) };
}

/**
 * 진행 중(active) 이야기의 부탁 작품을 완성하면 자동 인식 → 여운.
 * 보고 버튼 없음. 반응·마을 변화·추억 한 줄은 이야기에 미리 담겨 있다.
 */
export function advanceLifeStoryForWork(
  data: GameData,
  work: Pick<Work, 'id' | 'title' | 'jobId'>,
  now = Date.now(),
): { data: GameData; resolved: LifeStory[] } {
  const st = lifeStoriesOf(data.village);
  const resolved: LifeStory[] = [];
  let cur = data;
  for (const story of st.stories.filter((s) => s.stage === 'active')) {
    const step = story.steps[story.step];
    if (!step || step.done) continue;
    if (step.jobId !== work.jobId) continue;
    if (step.acceptKind && step.acceptKind !== work.jobId) continue;
    const stCur = lifeStoriesOf(cur.village);
    const live = stCur.stories.find((s) => s.id === story.id) ?? story;
    const advancedStep = { ...step, done: true, workId: work.id, workTitle: work.title, doneAt: now };
    const steps = live.steps.map((s, i) => (i === live.step ? advancedStep : s));
    const nextStep = live.step + 1;
    const allDone = nextStep >= steps.length;
    const updated: LifeStory = { ...live, steps, step: nextStep, updatedAt: now };
    cur = writeState(cur, { ...stCur, stories: stCur.stories.map((s) => (s.id === story.id ? updated : s)) }, now);
    if (allDone) {
      cur = completeStory(cur, updated, work, now);
      const done = storyById(cur, story.id);
      if (done) resolved.push(done);
    }
  }
  return { data: cur, resolved };
}

/**
 * 하루 마무리 → 다음 날 아침 — 어제 만든 작품을 보고 손님 0~1명이 찾아온다(발단).
 * (v2.2에서는 nextDay에서도 불려, 하루가 바뀔 때 아침 손님 발단을 만든다)
 */
export function morningAfterNight(data: GameData, now = Date.now()): { data: GameData; story: LifeStory | null } {
  const st = lifeStoriesOf(data.village);
  const day = data.village.day;
  if (st.morningGuest && st.morningGuest.day === day) return { data, story: null };
  const latest = [...data.works].sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!latest) return { data, story: null };
  if (!data.buildings.some((b) => b.jobId === latest.jobId)) return { data, story: null };
  if (!isWorkKindJobId(latest.jobId)) return { data, story: null };
  const workKind = latest.jobId as WorkKind;
  if (templateUsed(st.stories, MORNING_GUEST_TEMPLATE_ID)) return { data, story: null };
  if (!canStartAutoStory(data)) return { data, story: null };
  const unlocked = eventsStateOf(data.village).unlockedGuestIds ?? [];
  const guestIds = unlocked.length > 0 ? unlocked : [];
  const guest = guestIds.length > 0 ? guestDefOf(guestIds[(day + 1) % guestIds.length]) : null;
  const guestName = guest?.name ?? '손님';
  const shop = shopNameOf(data, latest.jobId);
  const crew = crewNameOf(data, latest.jobId);
  const crewRes = greeterOfShop(data, latest.jobId) ?? null;
  const seq = nextSeq(st);
  const story: LifeStory = {
    id: `ls-s${data.slot.slotId}-${seq}`,
    templateId: MORNING_GUEST_TEMPLATE_ID,
    title: '아침에 찾아온 손님',
    stage: 'prologue',
    prologue: {
      kind: 'morning',
      speakerJobId: latest.jobId,
      guestId: guest?.id ?? null,
      line: `${guestName} 손님이 어제 만든 「${latest.title}」을 보고 「${shop}」에 찾아왔어요!`,
      day,
      seen: false,
    },
    motive: {
      fromJobId: latest.jobId,
      aboutJobId: latest.jobId,
      aboutResidentId: crewRes?.id ?? null,
      line: `${guestName} 손님이 “어제 그 작품 옆에 어울릴 작은 것 하나만 더 있으면 좋겠다”고 했어. ${crew}가 작은 것 하나 더 만들어 줄래?`,
      acceptKind: 'make',
    },
    steps: [{ jobId: latest.jobId, instruction: `${guestName} 손님이 기다리는 작은 작품 하나를 만들어요`, acceptKind: workKind, done: false }],
    step: 0,
    afterglow: {
      reactLine: `${guestName} 손님이 새 작품을 보고 박수를 쳤어요. “역시 여기 가게구나!”`,
      worldLine: `아침부터 「${shop}」에 반가운 손님이 머물고 있어요.`,
      memoryLine: `아침 손님 ${guestName}${josa(guestName, '이/가')} 「${latest.title}」을 기억하고 찾아왔어요.`,
      tomorrowLine: '아침 손님, 그 작품 기억하고 있더라!',
      done: false,
    },
    fromWorkId: null,
    fromWorkKind: null,
    seriesId: null,
    reward: { coins: 20, xp: 15 },
    createdAt: now,
    updatedAt: now,
    day,
  };
  const nextState: LifeStoriesState = {
    ...st,
    seq,
    lastSpawnDay: day,
    morningGuest: { day, guestId: guest?.id ?? 'guest', eventId: story.id },
    stories: [...st.stories, story],
    usedTriggers: [...st.usedTriggers, `morning:${day}`],
  };
  return { data: writeState(data, nextState, now), story };
}

/** 이야기의 발단·동기 문장을 순서대로 */
export function lifeStoryLines(data: GameData, storyId: string): string[] {
  const story = storyById(data, storyId);
  if (!story) return [];
  const out: string[] = [story.prologue.line];
  if (story.motive) out.push(story.motive.line);
  return out;
}

// ──────────────────────────────────────────────────────────
// 가게에서 보여 줄 이야기 (실내·마을 대화 카드용)
// ──────────────────────────────────────────────────────────

export interface StoryAtShop {
  story: LifeStory;
  phase: 'prologue' | 'offer' | 'active_here' | 'active_elsewhere' | 'active_waiting';
}

/**
 * 이 가게(직업)의 크루가 지금 꺼내야 할 이야기.
 * 우선순위: 이 가게의 동기(offer) → 지금 이 가게에서 할 작업(active_here) → 발단만 본 이야기(prologue)
 *          → 진행 중이지만 다른 가게 차례(active_elsewhere/active_waiting)
 */
export function storyForShop(data: GameData, jobId: JobId): StoryAtShop | null {
  const open = openLifeStories(data);
  const offer = open.find((s) => s.stage === 'offer' && s.motive?.fromJobId === jobId);
  if (offer) return { story: offer, phase: 'offer' };
  const active = open.filter((s) => s.stage === 'active');
  for (const s of active) {
    const step = s.steps[s.step];
    if (step && step.jobId === jobId) return { story: s, phase: 'active_here' };
  }
  const prologue = open.find((s) => s.stage === 'prologue' && (s.motive?.fromJobId === jobId || s.prologue.speakerJobId === jobId));
  if (prologue) return { story: prologue, phase: 'prologue' };
  for (const s of active) {
    if (s.motive?.fromJobId === jobId) return { story: s, phase: 'active_waiting' };
    if (s.motive?.aboutJobId === jobId) return { story: s, phase: 'active_elsewhere' };
  }
  return null;
}

/** 마을에서 그 가게 크루 옆에 ‘…’ 말을 걸기 표시를 띄울 이야기 (offer 상태만) */
export function offerMarkersOf(data: GameData): Array<{ jobId: JobId; storyId: string; title: string }> {
  const out: Array<{ jobId: JobId; storyId: string; title: string }> = [];
  const seen = new Set<string>();
  for (const s of openLifeStories(data)) {
    const job = s.motive?.fromJobId;
    if (!job || seen.has(job)) continue;
    if (s.stage === 'offer' || (s.stage === 'prologue' && !s.prologue.seen)) {
      seen.add(job);
      out.push({ jobId: job, storyId: s.id, title: s.title });
    }
  }
  return out;
}

/** 진행 중(active) 이야기 — 수첩 ‘이야기’ 탭에 보여 줄 한 줄 요약 */
export function storyProgressLine(data: GameData, story: LifeStory): string {
  if (story.stage === 'offer') return `「${story.title}」 — ${crewNameOf(data, story.motive?.fromJobId ?? null)}${josa(crewNameOf(data, story.motive?.fromJobId ?? null), '이/가')} 이야기를 꺼내요`;
  if (story.stage === 'active') {
    const step = story.steps[story.step];
    const where = step?.jobId ? shopNameOf(data, step.jobId) : '';
    return `「${story.title}」 — ${where}${where ? '에서' : ''} ${step?.instruction ?? '이야기를 이어 가요'}`;
  }
  if (story.stage === 'done') return `「${story.title}」 — ${story.afterglow.memoryLine}`;
  if (story.stage === 'dropped') return `「${story.title}」 — 잠시 접어 두었어요`;
  return `「${story.title}」 — ${story.prologue.line}`;
}

// ──────────────────────────────────────────────────────────
// 연작 StorySeries — v3.0(Phase 4): R1~R5 본편 5편 · 날짜 자동 진행 · 피날레 광장 사건
// ──────────────────────────────────────────────────────────

export function seriesOf(data: GameData): StorySeries[] {
  return lifeStoriesOf(data.village).series ?? [];
}

export function activeSeriesOf(data: GameData): StorySeries | null {
  return seriesOf(data).find((s) => s.status === 'running' || s.status === 'finale') ?? null;
}

/** 다음에 자동으로 시작할 수 있는 연작 템플릿 — 핵심 가게가 열려 있고, 아직 하지 않았으며, 시작 일차가 된 것 */
export function pickStartableSeriesTemplate(data: GameData): StorySeriesTemplate | null {
  const st = lifeStoriesOf(data.village);
  if (st.series.some((s) => s.status === 'running' || s.status === 'finale')) return null;
  const used = new Set(st.series.map((s) => s.templateId));
  const open = new Set(data.buildings.map((b) => b.jobId));
  const day = data.village.day;
  for (const t of SERIES_TEMPLATES) {
    if (!t.autoStart) continue;
    if (used.has(t.templateId)) continue;
    if (day < (t.startedFromDay ?? 1)) continue;
    if (!t.requires.every((j) => open.has(j))) continue;
    return t;
  }
  return null;
}

function buildSeries(data: GameData, tpl: StorySeriesTemplate): StorySeries {
  const day = data.village.day;
  return {
    id: `series-${tpl.templateId}-${day}-${data.slot.slotId}`,
    templateId: tpl.templateId,
    title: tpl.title,
    totalEpisodes: tpl.totalEpisodes,
    startedDay: day,
    episodeDays: tpl.episodeOffsets.map((o) => day + o),
    episodes: tpl.episodes.map((e, i) => ({
      ep: i + 1,
      day: day + (tpl.episodeOffsets[i] ?? i),
      line: e.line,
      seen: i === 0,
      playerJoined: false,
      jobId: e.jobId ?? null,
    })),
    episode: 1,
    finaleDay: day + Math.max(...tpl.episodeOffsets),
    status: 'running',
    contributedJobIds: [],
    tableauId: null,
  };
}

/** 연작 하나를 시작한다 — 핵심 가게가 열려 있고 진행 중인 연작이 없을 때만 (templateId 생략 시 자동 선택) */
export function startSeries(
  data: GameData,
  templateId?: string,
  now = Date.now(),
): { data: GameData; series: StorySeries | null; reason?: string } {
  const st = lifeStoriesOf(data.village);
  if (st.series.some((s) => s.status === 'running' || s.status === 'finale')) return { data, series: null, reason: 'active_exists' };
  const tpl: StorySeriesTemplate | null = templateId ? seriesTemplateOf(templateId) : pickStartableSeriesTemplate(data);
  if (!tpl) return { data, series: null, reason: templateId ? 'no_template' : 'none_startable' };
  const open = new Set(data.buildings.map((b) => b.jobId));
  if (!tpl.requires.every((j) => open.has(j))) return { data, series: null, reason: 'not_open' };
  const series = buildSeries(data, tpl);
  const next = writeState(data, { ...st, series: [...st.series, series] }, now);
  return { data: next, series };
}

/**
 * 날짜가 넘어갈 때 연작을 자동으로 진행한다 — 플레이어가 아무것도 하지 않아도
 * 공개 일차가 되면 다음 편이 열리고, 피날레 날에는 status 'finale', 그다음 날 'done'.
 * 진행 중인 연작이 없으면 시작 조건을 갖춘 다음 연작(R1→R5)을 그날 아침에 시작한다.
 */
export function advanceSeries(
  data: GameData,
  now = Date.now(),
): { data: GameData; changed: boolean; opened: StorySeries | null; started: StorySeries | null } {
  const st = lifeStoriesOf(data.village);
  const day = data.village.day;
  let changed = false;
  let opened: StorySeries | null = null;
  const series = st.series.map((s) => {
    if (s.status === 'done') return s;
    let next: StorySeries = s;
    // 공개 일차가 된 편까지 한 번에 연다 (날짜를 건너뛰어도 어긋나지 않게)
    let ep = s.episode;
    for (let i = 0; i < s.episodes.length; i++) {
      if (s.episodes[i].day <= day && s.episodes[i].ep > ep) ep = s.episodes[i].ep;
    }
    if (ep !== s.episode) {
      // 지나간 편은 본 것으로 표시하고, 플레이어가 보태지 않은 편도 자동으로 넘어간다
      next = { ...next, episode: ep, episodes: next.episodes.map((e) => (e.ep < ep ? { ...e, seen: true } : e.ep === ep ? { ...e, seen: true } : e)) };
    }
    let status: StorySeries['status'] = next.status;
    if (day > s.finaleDay) status = 'done';
    else if (day >= s.finaleDay) status = 'finale';
    if (status !== next.status) next = { ...next, status };
    if (next !== s) {
      changed = true;
      if (ep > s.episode) opened = next;
    }
    return next;
  });
  let working = changed ? writeState(data, { ...st, series }, now) : data;
  // 진행 중인 연작이 없으면 시작 조건을 갖춘 다음 연작을 자동으로 연다
  let started: StorySeries | null = null;
  const hasActive = series.some((s) => s.status === 'running' || s.status === 'finale');
  if (!hasActive) {
    const tpl = pickStartableSeriesTemplate(working);
    if (tpl) {
      const res = startSeries(working, tpl.templateId, now);
      if (res.series) {
        working = res.data;
        started = res.series;
        changed = true;
      }
    }
  }
  return { data: working, changed, opened, started };
}

/** 플레이어가 연작의 한 편에 작품을 보탠다(선택) */
export function joinSeriesEpisode(data: GameData, seriesId: string, ep: number, jobId: WorkKind, now = Date.now()): GameData {
  const st = lifeStoriesOf(data.village);
  const series = st.series.map((s) => {
    if (s.id !== seriesId) return s;
    const contributed = Array.from(new Set([...(s.contributedJobIds ?? []), jobId]));
    return {
      ...s,
      contributedJobIds: contributed,
      episodes: s.episodes.map((e) => (e.ep === ep ? { ...e, playerJoined: true } : e)),
    };
  });
  return writeState(data, { ...st, series }, now);
}

/**
 * 작품 완성 직후 — 그 작품의 가게가 지금 연작 편에서 보탤 수 있는 곳이면 contributedJobIds 에 쌓는다.
 * (피날레 한 컷의 participants 가 이 값 + 주최 가게로 채워진다)
 */
export function contributeSeriesForWork(
  data: GameData,
  work: { id?: string | null; title?: string | null; jobId: JobId },
  now = Date.now(),
): GameData {
  if (!isWorkKindJobId(work.jobId)) return data;
  const target = seriesJoinJobsFor(data, work.jobId as WorkKind);
  if (!target) return data;
  const s = target.series;
  const already = (s.contributedJobIds ?? []).includes(work.jobId as WorkKind) && (s.episodes.find((e) => e.ep === target.ep)?.playerJoined ?? false);
  if (already && (s.contributedJobIds ?? []).includes(work.jobId as WorkKind)) return data;
  return joinSeriesEpisode(data, s.id, target.ep, work.jobId as WorkKind, now);
}

/**
 * 피날레 저녁 판정 — 연작의 마지막 날이자 `dayPhase === 'evening'` 이고 아직 한 컷이 없으면
 * 실제 광장 연출과 한 컷을 연다(openPlazaStage). 아침·오후에는 아무 일도 하지 않는다.
 */
export function maybeOpenSeriesFinale(
  data: GameData,
  now = Date.now(),
): { data: GameData; opened: boolean; tableauId: string | null; title: string | null } {
  const s = activeSeriesOf(data);
  if (!s) return { data, opened: false, tableauId: null, title: null };
  if (s.tableauId) return { data, opened: false, tableauId: s.tableauId, title: s.title };
  if (data.village.day !== s.finaleDay) return { data, opened: false, tableauId: null, title: null };
  if (dayPhaseOf(data) !== 'evening') return { data, opened: false, tableauId: null, title: null };
  const res = openPlazaStage(data, s.id, now);
  if (!res.tableau) return { data, opened: false, tableauId: null, title: null };
  return { data: res.data, opened: res.opened, tableauId: res.tableau.id, title: res.tableau.title };
}

/** 연재의 현재 편 한 줄 (일상 대화·수첩용) */
export function seriesEpisodeLine(series: StorySeries): string | null {
  const cur = series.episodes.find((e) => e.ep === series.episode) ?? series.episodes[series.episodes.length - 1];
  return cur ? cur.line : null;
}

// 재수출 — UI 가 템플릿 상수 없이도 이야기 종류를 알 수 있게
export { FIRST_GREETING_TEMPLATE_ID, lifeStoryTemplateOf };
export type { StoryCtx, LifeStoryTemplate };
