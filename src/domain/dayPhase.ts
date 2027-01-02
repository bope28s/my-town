/**
 * v2.2 (Phase 1) — 하루 시간대 상태 머신.
 *
 * 통일 기준(D5 확정):  아침 시작 → 활동 2회(`AFTERNOON_AT`) 오후 → 활동 4회(`EVENING_AT`) 저녁.
 *  · 활동 1회 = ① 미니게임 작품 완성 ② 생활 이야기의 부탁·선물 완료 ③ 손님 맞이 완료
 *  · 되돌아가지 않는다(저장값이 활동 수보다 높으면 그대로 둔다) · 새로고침해도 저장값 그대로
 *  · Phase 1에서는 이 상태를 주민 동선(오후 놀러 가기·저녁 귀가)·일상 장면·연작의 ‘저녁’ 판정에만 쓴다.
 *    화면 틴트·glow·별자리 하늘 같은 조명 연출은 v2.4(Phase 3)에서 이 값을 읽어 그린다.
 */
import type { DayPhase, GameData, Village } from './types';

export const AFTERNOON_AT = 2;
export const EVENING_AT = 4;

export const DAY_PHASES: DayPhase[] = ['morning', 'afternoon', 'evening'];

const RANK: Record<DayPhase, number> = { morning: 0, afternoon: 1, evening: 2 };

export function isDayPhase(v: unknown): v is DayPhase {
  return v === 'morning' || v === 'afternoon' || v === 'evening';
}

/** 활동 횟수만으로 시간대를 정한다 — 2회 오후, 4회 저녁 */
export function phaseFromActions(actions: number): DayPhase {
  const n = Number.isFinite(actions) ? Math.max(0, Math.floor(actions)) : 0;
  if (n >= EVENING_AT) return 'evening';
  if (n >= AFTERNOON_AT) return 'afternoon';
  return 'morning';
}

export function dayActionsOf(village: Pick<Village, 'dayActions'> | null | undefined): number {
  const n = village?.dayActions;
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

/**
 * 지금 시간대. 저장값이 없으면(구 세이브·새 세이브) 활동 횟수로 계산한다.
 * 저장값이 활동 수 기준보다 낮으면 활동 기준으로 올려 준다(되돌아가지 않음).
 */
export function dayPhaseOf(data: Pick<GameData, 'village'> | null | undefined): DayPhase {
  const v = data?.village;
  const byActions = phaseFromActions(dayActionsOf(v));
  const stored = isDayPhase(v?.dayPhase) ? v!.dayPhase! : null;
  if (!stored) return byActions;
  return RANK[byActions] > RANK[stored] ? byActions : stored;
}

export function isEvening(data: Pick<GameData, 'village'> | null | undefined): boolean {
  return dayPhaseOf(data) === 'evening';
}

export const DAY_PHASE_LABEL: Record<DayPhase, string> = {
  morning: '아침',
  afternoon: '오후',
  evening: '저녁',
};

/**
 * 활동 1회를 더한다 — 활동 2회째에 오후, 4회째에 저녁으로 오르고 되돌아가지 않는다.
 * (저장할 데이터에 그대로 담아 커밋하면 새로고침 뒤에도 유지된다)
 */
export function bumpDayPhase(data: GameData, now = Date.now(), count = 1): GameData {
  const add = Math.max(0, Math.floor(count));
  if (add === 0) return data;
  const prevPhase = dayPhaseOf(data);
  const prevActions = dayActionsOf(data.village);
  const dayActions = prevActions + add;
  const next = phaseFromActions(dayActions);
  const dayPhase = RANK[next] > RANK[prevPhase] ? next : prevPhase;
  if (dayActions === data.village.dayActions && dayPhase === data.village.dayPhase) return data;
  return { ...data, village: { ...data.village, dayActions, dayPhase, updatedAt: now } };
}

/** 새 날 아침 — 활동 0 · 아침. 하루가 바뀔 때(nextDay)만 쓴다 */
export function resetDayPhase(data: GameData, now = Date.now()): GameData {
  return { ...data, village: { ...data.village, dayActions: 0, dayPhase: 'morning', updatedAt: now } };
}

/** 저녁으로 친다 — 하루 마무리를 시작할 때(활동 4회 미만이어도) v2.4에서 쓴다 */
export function forceEvening(data: GameData, now = Date.now()): GameData {
  const phase = dayPhaseOf(data);
  if (phase === 'evening') return data;
  return { ...data, village: { ...data.village, dayPhase: 'evening', updatedAt: now } };
}
