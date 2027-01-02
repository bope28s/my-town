/**
 * v2.4 (Phase 3 · 축 1) — 하루 마무리 · 밤 일기 (순수 함수).
 *
 *  일기 규칙: **오늘 저장된 사실에서만** 만든다(지어낸 문장 없음).
 *   1줄 — 오늘 한 일: 오늘 만든 작품(`works.createdAt`) · 오늘 마무리한 이야기(`afterglow.doneDay`) · 오늘 마친 주문
 *   2줄 — 마을의 인물·변화: 오늘 새 추억 카드 · 이야기 여운 한 줄 · 다녀간 손님 · 마을에 남은 내 작품
 *   3줄 — 내일 기대: 이어 가는 이야기 · 연작 다음 날 · (없으면) “내일도 천천히 만들어 가요.”
 *  · 2~3줄, 각 48자 이내. 날(`day`) 시드로 변형 문장을 골라 매일 같은 문장이 반복되지 않게 한다.
 *  · “오늘”의 기준선: `home.dayStartedAt`(이번 날 시작 시각) ?? `home.lastNightAt`(지난 하루 마무리 시각)
 *    ?? (1일차 새 마을이면 `village.createdAt`) — 기준선이 없는 옛 세이브는 날짜가 박힌 사실(이야기·추억)만 쓴다.
 */
import type { GameData, HomeState, NightDiaryEntry } from './types';
import { HOME_DIARY_KEEP, HOME_LINE_MAX, HOME_MAX_LINES, HOME_MIN_LINES } from '../data/home';
import { seriesTemplateOf } from '../data/storySeries';
import { homeDiariesOf, homeStateOf } from './home';
import { josa } from './josa';
import { activeLifeStory, activeSeriesOf, lifeStoriesOf } from './lifeStories';
import { workTokenOf } from './villageMemory';
import { JOB_BY_ID } from '../data/jobs';
import { dayPhaseOf } from './dayPhase';
import { resetDayPhase } from './dayPhase';
import { ensureVillageEvents } from './villageEvents';
import { morningAfterNight, advanceSeries } from './lifeStories';
import { clearPlazaStageForNewDay } from './tableaux';
import type { LifeStory, StorySeries } from './types';

/** 오늘의 기준선 — 이 시각 이후에 만들어진 것만 “오늘”로 센다. 기준선이 없으면 null */
export function dayBaselineOf(data: Pick<GameData, 'village'>): number | null {
  const h = data.village.home;
  if (h && typeof h.dayStartedAt === 'number' && Number.isFinite(h.dayStartedAt)) return h.dayStartedAt;
  if (h && typeof h.lastNightAt === 'number' && Number.isFinite(h.lastNightAt)) return h.lastNightAt;
  if (data.village.day === 1 && typeof data.village.createdAt === 'number' && Number.isFinite(data.village.createdAt)) return data.village.createdAt;
  return null;
}

function seededPick<T>(day: number, salt: number, arr: readonly T[]): T {
  const i = Math.abs(Math.floor(day) * 131 + salt * 37) % arr.length;
  return arr[i];
}

/** 48자 이내로 다듬는다 — 넘치면 말줄임 대신 짧은 대체 문장을 쓴다 */
function fit(line: string, fallback: string): string {
  const s = line.replace(/\s+/g, ' ').trim();
  if (s.length <= HOME_LINE_MAX) return s;
  return fallback;
}

export interface NightDiaryFacts {
  today: number;
  since: number | null;
  worksToday: GameData['works'];
  storiesDoneToday: LifeStory[];
  missionsDoneToday: GameData['missions'];
  memoriesToday: NonNullable<GameData['village']['memoryBook']>;
  activeStory: LifeStory | null;
  series: StorySeries | null;
}

/** 일기 문장의 근거가 되는 오늘의 사실들 — 테스트·안내에서도 같은 판정을 쓴다 */
export function nightDiaryFactsOf(data: GameData, now = Date.now()): NightDiaryFacts {
  const today = data.village.day;
  const since = dayBaselineOf(data);
  const inToday = (t: number | undefined | null): boolean => {
    if (typeof t !== 'number' || !Number.isFinite(t)) return false;
    if (since !== null) return t >= since && t <= now + 1000;
    return false;
  };
  const worksToday = data.works
    .filter((w) => inToday(w.createdAt))
    .sort((a, b) => b.createdAt - a.createdAt);
  const storiesDoneToday = lifeStoriesOf(data.village)
    .stories.filter((s) => s.stage === 'done' && s.afterglow?.doneDay === today)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const missionsDoneToday = data.missions
    .filter((m) => m.status === 'completed' && inToday(m.completedAt))
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const memoriesToday = (data.village.memoryBook ?? []).filter((e) => e.day === today);
  return {
    today,
    since,
    worksToday,
    storiesDoneToday,
    missionsDoneToday,
    memoriesToday,
    activeStory: activeLifeStory(data),
    series: activeSeriesOf(data),
  };
}

/** 오늘 밤 마을 일기 한 장 만들기 — 저장은 하지 않는다(하루 마무리 확정 때 pushNightDiary) */
export function buildNightDiary(data: GameData, now = Date.now()): NightDiaryEntry {
  const f = nightDiaryFactsOf(data, now);
  const day = f.today;
  const lines: string[] = [];

  // ── 1줄: 오늘 한 일 ──
  const latestWork = f.worksToday[0] ?? null;
  if (latestWork) {
    const t = reflectTitle(latestWork.title);
    if (f.worksToday.length >= 2) {
      lines.push(fit(`오늘 「${t}」 등 작품 ${f.worksToday.length}개를 만들었어요.`, seededPick(day, 1, [
        '오늘은 작품을 여러 개 만들었어요.',
        '오늘 만든 작품들이 앨범에 차곡차곡 쌓였어요.',
      ])));
    } else {
      lines.push(fit(
        seededPick(day, 1, [
          `오늘 「${t}」${josa(t, '을/를')} 만들었어요.`,
          `오늘 「${t}」${josa(t, '을/를')} 정성껏 만들었어요.`,
          `오늘 「${t}」${josa(t, '을/를')} 완성했어요.`,
        ]),
        '오늘 멋진 작품 하나를 완성했어요.',
      ));
    }
  } else if (f.storiesDoneToday.length > 0) {
    const s = f.storiesDoneToday[0];
    lines.push(fit(
      `오늘 「${reflectTitle(s.title)}」 이야기를 마무리했어요.`,
      '오늘 마을 이야기 하나를 기분 좋게 마무리했어요.',
    ));
  } else if (f.missionsDoneToday.length > 0) {
    const m = f.missionsDoneToday[0];
    const shop = shopNameOfMission(data, m.jobId);
    lines.push(fit(`오늘 「${shop}」 주문을 멋지게 마쳤어요.`, '오늘 맡은 주문을 멋지게 마쳤어요.'));
  } else {
    lines.push(seededPick(day, 2, [
      '오늘은 마을을 천천히 둘러보았어요.',
      '오늘은 마음 편히 마을을 산책했어요.',
      '오늘은 좋아하는 길을 천천히 걸었어요.',
    ]));
  }

  // ── 2줄: 마을의 인물·변화 ──
  const mem = f.memoriesToday[0] ?? null;
  if (mem) {
    lines.push(fit(`추억첩에 「${reflectTitle(mem.title)}」이 새로 남았어요.`, '추억첩에 새 추억이 한 장 남았어요.'));
  } else if (f.storiesDoneToday.length > 0) {
    const s = f.storiesDoneToday[0];
    const ml = s.afterglow?.memoryLine ?? '';
    const firstSentence = ml.split(/(?<=[.!?])\s/)[0] ?? ml;
    lines.push(fit(firstSentence, `「${reflectTitle(s.title)}」 이야기가 마을에 잔잔히 남았어요.`));
  } else if (f.missionsDoneToday.length > 0) {
    const m = f.missionsDoneToday[0];
    const from = (m.fromName ?? '').trim() || '손님';
    lines.push(fit(`${from} 손님이 기뻐하며 돌아갔어요.`, '오늘 다녀간 손님이 기뻐하며 돌아갔어요.'));
  } else if (data.works.length > 0) {
    lines.push(seededPick(day, 3, [
      '마을 곳곳에 네가 만든 작품이 자리하고 있어요.',
      '마을 친구들이 네 작품을 반갑게 반겨 줬어요.',
      '네가 만든 작품이 마을 풍경이 되었어요.',
    ]));
  } else {
    lines.push(seededPick(day, 4, [
      '마을 친구들이 오늘도 반갑게 인사했어요.',
      '광장에는 오늘도 포근한 바람이 불었어요.',
      '마을 친구들이 하나둘 인사를 건넸어요.',
    ]));
  }

  // ── 3줄: 내일 기대 ──
  if (f.activeStory) {
    lines.push(fit(
      `내일은 「${reflectTitle(f.activeStory.title)}」 이야기가 이어질 거예요.`,
      '내일은 이어 가는 이야기가 기다리고 있어요.',
    ));
  } else if (f.series) {
    if (f.series.episode >= f.series.totalEpisodes) {
      // 피날레 날(또는 그다음 날) — 광장 잔치가 오래 기억에 남을 거예요
      const sp = seriesTemplateOf(f.series.templateId);
      lines.push(fit(
        f.series.tableauId && sp?.memoryLine ? sp.memoryLine : '오늘 광장 잔치의 여운이 내일도 남아 있을 거예요.',
        '오늘 광장 잔치의 여운이 내일도 남아 있을 거예요.',
      ));
    } else {
      const nextEp = Math.min(f.series.totalEpisodes, f.series.episode + 1);
      lines.push(fit(
        `내일은 「${reflectTitle(f.series.title)}」 ${nextEp}일차가 기다려요.`,
        '내일은 연작 이야기의 다음 날이 기다려요.',
      ));
    }
  } else {
    lines.push(seededPick(day, 5, [
      '내일도 천천히 만들어 가요.',
      '내일 아침엔 어떤 손님이 올까요?',
      '내일은 어떤 이야기가 기다릴까요?',
    ]));
  }

  const capped = lines.slice(0, HOME_MAX_LINES);
  while (capped.length < HOME_MIN_LINES) capped.push('내일도 천천히 만들어 가요.');

  return {
    id: `diary-d${day}`,
    day,
    lines: capped,
    createdAt: now,
    workToken: latestWork ? workTokenOf(latestWork) : null,
  };
}

function reflectTitle(t: string | null | undefined): string {
  const s = (t ?? '').replace(/[「」]/g, '').replace(/\s+/g, ' ').trim();
  return s || '작품';
}

function shopNameOfMission(data: GameData, jobId: string): string {
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (b?.customName) return b.customName;
  if (b?.facade?.signText) return b.facade.signText;
  return JOB_BY_ID[jobId as keyof typeof JOB_BY_ID]?.buildingName ?? '가게';
}

/** 일기 한 장을 집 보관함에 넣는다 — 같은 날 일기는 한 장(새것으로 교체), 최신 HOME_DIARY_KEEP 장 유지 */
export function pushNightDiary(home: HomeState, entry: NightDiaryEntry): HomeState {
  const prev = (home.diaries ?? []).filter((d) => d.id !== entry.id && d.day !== entry.day);
  const diaries = [...prev, entry].sort((a, b) => a.day - b.day || a.createdAt - b.createdAt).slice(-HOME_DIARY_KEEP);
  return { ...home, diaries };
}

/** 일기 보관함 — 오래된 날 → 새 날 순 (화면은 뒤집어 최신부터 보여 준다) */
export function diaryArchiveOf(data: Pick<GameData, 'village'>): NightDiaryEntry[] {
  return homeDiariesOf(data.village);
}

export interface EndDayResult {
  data: GameData;
  diary: NightDiaryEntry;
  morningStory: LifeStory | null;
  openedSeries: StorySeries | null;
  startedSeries: StorySeries | null;
}

/**
 * 하루 마무리 확정 — 오늘 일기를 집에 넣고(최신 14장) 다음 날 아침으로 넘긴다.
 *  ① village.day + 1 · dayActions 0 · dayPhase 'morning' · 광장 연출(plazaStage) 해제
 *  ② 구 자동 이벤트 정리(새 자동 생성 없음) → 아침 손님 0~1명(`morningAfterNight`) → 연작 다음 편(`advanceSeries`)
 *  ③ home.lastNightDay · lastNightAt · dayStartedAt(새 날 시작 시각) 기록
 */
export function endDayInHomeDomain(data: GameData, now = Date.now()): EndDayResult {
  const diary = buildNightDiary(data, now);
  const baseHome = homeStateOf(data.village);
  const withDiary = pushNightDiary(baseHome, diary);

  const bumped: GameData = {
    ...data,
    village: { ...data.village, day: data.village.day + 1, updatedAt: now },
  };
  let next = resetDayPhase(bumped, now);
  // v3.0 — 다음 날 아침 광장 연출은 해제하고 한 컷·추억 카드만 남긴다
  next = clearPlazaStageForNewDay(next);
  next = ensureVillageEvents(next, now).data;
  const morning = morningAfterNight(next, now);
  next = morning.data;
  const seriesAdv = advanceSeries(next, now);
  next = seriesAdv.data;

  const home: HomeState = {
    ...withDiary,
    lastNightDay: diary.day,
    lastNightAt: now,
    dayStartedAt: now,
  };
  next = { ...next, village: { ...next.village, home, updatedAt: now } };
  return { data: next, diary, morningStory: morning.story, openedSeries: seriesAdv.opened, startedSeries: seriesAdv.started };
}

/** 하루 마무리를 시작할 때 — 활동 4회 미만이어도 저녁으로 친다(축 5 통일 기준) */
export function phaseIsEveningOrLater(data: Pick<GameData, 'village'>): boolean {
  return dayPhaseOf(data) === 'evening';
}
