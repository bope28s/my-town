import type { GameData, JobId, Resident } from './types';
import { GROWABLE_JOB_IDS } from '../data/jobs';

/** 주민 이름을 비워 두었을 때 쓰는 기본 이름 — 주민 만들기 화면과 저장 함수가 같은 값을 쓴다 */
export const DEFAULT_RESIDENT_NAME = '하늘이';

/** 예전 저장의 첫 주민 ID 규칙(주인공 ID가 따로 없던 저장을 찾을 때 쓴다) */
export function legacyPlayerResidentId(slotId: number): string {
  return `r-s${slotId}-player`;
}

/** 예전 저장의 첫 주민 ID 패턴 — 구버전에서 다른 슬롯으로 옮긴 저장은 슬롯 번호가 달라도 이 패턴을 찾는다.
 *  라운드8: 구버전(라운드5 이전)의 '다른 슬롯으로 백업 복원'은 주민 ID를 `r-s{대상}-{원래ID}` 로 다시 만들어
 *  `r-s3-r-s2-r-s1-player` 처럼 슬롯 접두어가 여러 겹으로 쌓인다. 한 겹(`r-s1-player`)만 보던 정규식은
 *  이런 저장을 못 찾아, IndexedDB 키 정렬 순서상 알파벳이 앞선 새 가게 주민(`r-s2-r-s1-fashion` 등)을
 *  주인공으로 골랐다(192조합 중 171조합 재현). 여러 겹의 `r-s{n}-` 접두어 뒤 `player` 인 ID를 모두 찾는다. */
export const LEGACY_PLAYER_ID_PATTERN = /^(?:r-s\d+-)+player$/;

export function isLegacyPlayerResidentId(id: string): boolean {
  return LEGACY_PLAYER_ID_PATTERN.test(id);
}

/** 안내 주민이 아닌 예전 첫 주민(현재 슬롯 번호 우선, 그다음 다른 슬롯 번호 패턴)을 찾는다 */
export function findLegacyPlayerResident<T extends { id: string; isGuide: boolean }>(residents: T[], slotId: number): T | undefined {
  const exact = legacyPlayerResidentId(slotId);
  return (
    residents.find((r) => r.id === exact && !r.isGuide) ??
    residents.find((r) => isLegacyPlayerResidentId(r.id) && !r.isGuide)
  );
}

/**
 * 이 마을의 주인공(플레이어가 직접 조종하는 주민)을 찾는다.
 * - village.protagonistId 에 명시된 ID를 먼저 쓴다.
 * - 예전 저장처럼 protagonistId 가 없으면 `r-s{n}-player` ID를 먼저 찾고, 없으면 첫 비안내 주민을 쓴다.
 * - 안내 주민(isGuide)은 주인공이 아니다.
 */
export function protagonistOf(data: GameData): Resident | undefined {
  const explicit = data.village.protagonistId;
  if (explicit) {
    const found = data.residents.find((r) => r.id === explicit);
    if (found) return found;
  }
  // 현재 슬롯 번호의 r-s{n}-player 를 먼저 찾고, 없으면 구버전에서 다른 슬롯으로 옮긴 저장의
  // r-s{m}-player 패턴까지 찾는다 — 주민 저장 순서와 무관하게 주인공이 유지된다
  const legacy = findLegacyPlayerResident(data.residents, data.village.slotId);
  if (legacy) return legacy;
  const nonGuides = data.residents.filter((r) => !r.isGuide);
  return nonGuides[0] ?? data.residents[0];
}

export function protagonistIdOf(data: GameData): string | null {
  return protagonistOf(data)?.id ?? null;
}

export function protagonistNameOf(data: GameData, fallback = '나'): string {
  return protagonistOf(data)?.name ?? fallback;
}

export function isProtagonistResident(data: GameData, resident: Resident): boolean {
  const id = protagonistIdOf(data);
  return id !== null && resident.id === id;
}

/** 선물·안내 순서: 안내 주민 먼저, 그다음 주인공, 그다음 다른 주민들 (주민 저장 순서와 무관하게 항상 같은 순서) */
export function orderedGiftResidents(data: GameData): Resident[] {
  const guides = data.residents.filter((r) => r.isGuide);
  const protagonist = protagonistOf(data);
  const others = data.residents.filter((r) => !r.isGuide && r.id !== protagonist?.id);
  return [...guides, ...(protagonist ? [protagonist] : []), ...others];
}

/**
 * 주인공의 집(첫) 가게 직업.
 *  - 기존 세이브(주인공이 첫 가게 직업을 겸하던 저장): 주인공의 jobId 그대로.
 *  - v3 5단계 '마을 주인공'(직업 없는 protagonistId): 처음 지은 가게의 직업 → 가게가 아직 없으면 'baker'.
 */
export function homeJobIdOf(data: GameData): JobId {
  const player = protagonistOf(data);
  const jid = player?.jobId;
  if (jid && (GROWABLE_JOB_IDS as string[]).includes(jid)) return jid;
  // 라운드9(qa26): IndexedDB 는 건물을 기본키 순서로 돌려줘 개점 순서와 다를 수 있다.
  // 직업이 없는 새 주인공은 가게를 연 순서(unlockedJobs)에서 실제로 지어진 첫 가게를 찾는다.
  const firstBuilt = (isFreeProtagonist(data)
    ? data.village.unlockedJobs?.find((id) => data.buildings?.some((b) => b.jobId === id))
    : undefined) ?? data.buildings?.[0]?.jobId;
  if (firstBuilt && (GROWABLE_JOB_IDS as string[]).includes(firstBuilt)) return firstBuilt;
  return 'baker';
}

/** 플레이어의 집(첫) 가게 직업 — 저장이 오래돼 없거나 닫힌 직업이면 ‘baker' 로 돌아간다 */
export function playerJobIdOf(data: GameData): JobId {
  return homeJobIdOf(data);
}

/** 직업에 묶이지 않은 '마을 주인공'(v3 5단계 새 시작 흐름)인지 — 기존 세이브는 주인공이 첫 가게 직업을 겸한다 */
export function isFreeProtagonist(data: GameData): boolean {
  const player = protagonistOf(data);
  return !!player && (player.jobId === null || player.jobId === undefined);
}

/**
 * 가게의 전담 크루 — 그 가게 직업의 안내·주인공이 아닌 주민.
 *  - v3 5단계 새 마을: 모든 가게(1번째 포함)에 전담 크루가 1:1로 있다.
 *  - 기존 세이브 호환: 첫 가게는 주인공이 그 가게를 겸하므로, 전담 크루가 없으면 주인공을 돌려준다.
 */
export function crewOfShop(data: GameData, jobId: JobId): Resident | undefined {
  const player = protagonistOf(data);
  const dedicated = data.residents.find((r) => !r.isGuide && r.jobId === jobId && r.id !== player?.id);
  if (dedicated) return dedicated;
  if (player && player.jobId === jobId) return player;
  return undefined;
}

/** 이 가게를 맞이하는 동료 크루(전담 크루, 없으면 기존 세이브의 주인공) */
export function greeterOfShop(data: GameData, jobId: JobId): Resident | undefined {
  return crewOfShop(data, jobId) ?? protagonistOf(data);
}

/** 직업별 첫 주문 템플릿 id (예: 'baker-first', 'florist-first', 'vet-first', 'fashion-first') */
export function firstOrderTemplateId(jobId: JobId): string {
  return `${jobId}-first`;
}

/** 플레이어가 첫 주문(선택한 직업의 첫 주문)을 끝냈는지 — 오래된 주문 기록이 정리(150건 상한)돼
 *  missions 에서 빠졌어도 누적 주문 수(village.orderCounts)가 1 이상이면 완료로 본다 */
export function isFirstOrderDone(data: GameData, jobId?: JobId): boolean {
  const jid = jobId ?? playerJobIdOf(data);
  const tpl = firstOrderTemplateId(jid);
  if (data.missions.some((m) => m.jobId === jid && m.templateId === tpl && m.status === 'completed')) return true;
  const stored = data.village.orderCounts?.[jid];
  if (typeof stored === 'number' && Number.isFinite(stored) && stored > 0) return true;
  return false;
}
