/**
 * v1.3 화면 정리 파일럿 — 화면 여러 곳에서 함께 쓰는 규칙(순수 함수).
 *
 *  · 한 번에 딱 한 문장만 보여 주는 우선순위 큐: 즉시 조치(저장 실패·앨범 한도) → 직접 누른 대상 반응
 *    → 놀이 힌트 → 주변 대사.
 *  · 말풍선·토스트 표시 시간: 짧은 반응 2.5초, 주민 한마디·놀이 힌트 3.5~4초, 즉시 조치 오류는 수동으로 닫을 때까지.
 *  · 꽃집 작업대: 현재 단계에서 쓸 도구만 펼친다.
 *  · 완성·저장 모달: 저장 전(편집)과 저장 후(전시·선물)를 나눈다.
 *  · 마을 진입: 전체 보기 대신 가까운 거리에서 시작한다.
 */
import type { Building, GameData, JobId } from './types';

/** 말풍선(크루·주민 한마디)이 한 번에 머무는 시간 */
export const BUBBLE_SHOW_MS = 3500;

/** 문장 종류별 자동으로 사라지기까지의 시간(ms). null = 수동으로 닫을 때까지 유지 */
export const TOAST_MS: Record<SentenceKind, number | null> = {
  urgent: null,
  direct: 2500,
  hint: 3800,
  ambient: 3500,
};

export type SentenceKind = 'urgent' | 'direct' | 'hint' | 'ambient';
/** 화면에 문장을 내보내는 주체(우선순위) — urgent > direct > hint > ambient */
export type SentencePriority = 'urgent' | 'direct' | 'hint' | 'ambient';

export const SENTENCE_RANK: Record<SentencePriority, number> = {
  urgent: 3,
  direct: 2,
  hint: 1,
  ambient: 0,
};

export interface SentenceCandidate {
  kind: SentenceKind;
  text: string;
}

/** 여러 후보 중 지금 보여 줄 딱 한 문장을 고른다 (우선순위가 높은 것, 같으면 먼저 온 것) */
export function pickSingleSentence(candidates: Array<SentenceCandidate | null | undefined>): SentenceCandidate | null {
  let best: SentenceCandidate | null = null;
  for (const c of candidates) {
    if (!c || !c.text) continue;
    if (!best || SENTENCE_RANK[c.kind] > SENTENCE_RANK[best.kind]) best = c;
  }
  return best;
}

/** 새 문장이 지금 화면에 있는 문장을 밀어낼 수 있는지 — 우선순위가 높거나 같을 때만 */
export function shouldReplaceSentence(current: SentenceKind | null | undefined, next: SentenceKind): boolean {
  if (!current) return true;
  return SENTENCE_RANK[next] >= SENTENCE_RANK[current];
}

/** 토스트가 자동으로 사라지기까지의 시간 — null 이면 수동으로 닫아야 한다 */
export function toastDurationFor(kind: SentenceKind): number | null {
  return TOAST_MS[kind];
}

/** 저장 실패·앨범 200개 한도·진열대 가득 등 바로 조치해야 하는 안내 문구인지 */
export function isUrgentSentence(text: string): boolean {
  return /저장(하지|할 수) 못|저장 실패|앨범.*(가득|200)|200개|한도|진열대가 가득|다른 곳에서 먼저/.test(text);
}

/** 주변 대사를 12~15자 안팎의 짧은 한마디로 다듬는다 — 이미 짧으면 그대로 둔다 */
export function shortenAmbient(text: string, max = 15): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max + 1) return t;
  const firstClause = t.split(/[.!?~]/)[0]?.trim() ?? t;
  if (firstClause.length >= 4 && firstClause.length <= max + 1) return firstClause;
  return `${t.slice(0, max)}…`;
}

/** 안내 친구(미나·토토)와 주민의 짧은 주변 대사 — 12~15자 내외 */
export const AMBIENT_SHORT: Record<'mina' | 'toto' | 'crew', string[]> = {
  mina: ['안녕, 어서 와!', '같이 구경해 볼까?', '오늘 마을은 맑아!', '천천히 둘러봐~', '궁금한 건 눌러서 봐~'],
  toto: ['빈터가 열 곳이야!', '강 건너에도 있어!', '같이 걸어 볼까?', '저기 반짝인다!', '숨은 곳도 있어~'],
  crew: ['좋은 하루야!', '우리 가게 잘 왔어~', '천천히 해도 돼!', '오늘도 화이팅!'],
};

export function ambientLine(who: 'mina' | 'toto' | 'crew', index: number): string {
  const arr = AMBIENT_SHORT[who] ?? AMBIENT_SHORT.crew;
  const i = ((index % arr.length) + arr.length) % arr.length;
  return arr[i];
}

/** 가게 이름 — 사용자가 지은 이름을 쓰고, 빈 값일 때만 그 직업의 기본 이름을 쓴다 */
export function shopNameForJob(data: GameData | null | undefined, jobId: JobId): string {
  const b = data?.buildings.find((x) => x.jobId === jobId);
  const name = b ? b.customName || b.facade?.signText || '' : '';
  if (name.trim()) return name.trim();
  return JOB_DEFAULT_SHOP_NAME[jobId] ?? '가게';
}

/** 직업별 기본 가게 이름 (jobs.ts 의 buildingName 과 같은 값 — 순환 import 를 피하려고 여기 둔다) */
export const JOB_DEFAULT_SHOP_NAME: Record<JobId, string> = {
  baker: '달콤 베이커리',
  florist: '꽃송이 꽃집',
  vet: '몽글 동물병원',
  fashion: '반짝 부티크',
  artist: '알록 화실',
  farmer: '햇살 농장',
  composer: '별빛 음악실',
  stargazer: '별빛 천문대',
  teacher: '무지개 학교',
  hotelier: '구름 호텔',
  firefighter: '씩씩 소방서',
};

// ── 꽃집 작업대 ─────────────────────────────────────────────────────────────

export type FloristStage = 'arrange' | 'care' | 'bloom';
export type FloristArrangeTab = 'vessel' | 'flower' | 'leaf';

export const FLORIST_ARRANGE_TABS: FloristArrangeTab[] = ['vessel', 'flower', 'leaf'];

/** 단계별로 작업대 도구판에 펼쳐 보이는 도구 그룹 */
export function floristStageTools(stage: FloristStage): string[] {
  if (stage === 'arrange') return [...FLORIST_ARRANGE_TABS];
  if (stage === 'care') return ['water', 'sun', 'nutrient'];
  return ['ribbon', 'card'];
}

/** 1단계에서 지금 펼쳐 보이는 그룹 — 그릇·꽃·잎 중 하나만 */
export function floristArrangeVisibleTab(active: FloristArrangeTab): FloristArrangeTab {
  return FLORIST_ARRANGE_TABS.includes(active) ? active : 'vessel';
}

/** 다음 단계로 넘어갈 수 없을 때 '한 가지 행동' 문장 — 색으로만 막지 않는다 */
export function floristNextBlockReason(
  stage: FloristStage,
  opts: { stems: number; careOk: boolean; wiltedLeft: number },
): string | null {
  if (stage === 'arrange') {
    return opts.stems === 0 ? '꽃을 한 송이 꽂아 봐' : null;
  }
  if (stage === 'care') {
    if (opts.wiltedLeft > 0) return '시든 잎을 눌러 정리해 봐';
    if (!opts.careOk) return '물·햇빛·영양제를 초록 구간에 맞춰 봐';
    return null;
  }
  return null;
}

/** 주문 조건을 '버터빛 튤립 1/2' 같은 짧은 칩 문장으로 */
export function floristOrderChip(met: number, total: number, label: string): string {
  return `${label} ${met}/${total}`;
}

/** 조건 이름에서 꼬리 설명을 떼어 짧은 주문 칩 문장으로 만든다 — 첫 미완 조건 + 진행 수 */
export function floristOrderChipText(checks: Array<{ label: string; met: boolean }>): string {
  const total = checks.length;
  if (total === 0) return '';
  const met = checks.filter((c) => c.met).length;
  const first = checks.find((c) => !c.met) ?? checks[checks.length - 1];
  const short = (first?.label ?? '주문')
    .replace(/\s*\d+\s*(송이|가지|개)$/, '')
    .replace(/(에 꽂기|에 심기|하기)$/, '')
    .trim();
  return floristOrderChip(met, total, short || '주문');
}

// ── 완성·저장 모달 ──────────────────────────────────────────────────────────

export type ResultPhase = 'edit' | 'saved';

/** 저장 전에는 제목·저장·더 꾸미기, 저장 뒤에는 전시·선물·복귀 */
export function resultPhaseOf(saved: boolean): ResultPhase {
  return saved ? 'saved' : 'edit';
}

/** 진열대(가게당 6칸)에 이미 꽉 차서 교체할 작품을 골라야 하는지 */
export function needsDisplayReplace(displayedCount: number, max = 6): boolean {
  return displayedCount >= max;
}

export interface ResultRewardLike {
  coinsGained?: number;
  xpGained?: number;
  bonusCoins?: number;
  leveledUp?: boolean;
  newLevel?: number;
}

/** 저장 뒤 보여 줄 '실제로 받은 보상만' 한 줄 — 받은 것이 없으면 null */
export function actualRewardSummary(reward: ResultRewardLike | null | undefined): { coins: number; xp: number } | null {
  if (!reward) return null;
  const coins = Math.max(0, reward.coinsGained ?? 0);
  const xp = Math.max(0, reward.xpGained ?? 0);
  if (coins === 0 && xp === 0) return null;
  return { coins, xp };
}

// ── 마을 진입(가까운 거리) ───────────────────────────────────────────────────

/**
 * 가까운 거리 진입의 기준 가게 — 마지막으로 나온 가게가 있으면 그 가게,
 * 없으면 주인공의 집 가게(첫 가게), 그것도 없으면 null(빈 마을: 주인공 중심).
 */
export function streetAnchorJobId(
  buildings: Building[],
  lastExitJobId: JobId | null | undefined,
  homeJobId: JobId | null | undefined,
): JobId | null {
  if (lastExitJobId && buildings.some((b) => b.jobId === lastExitJobId)) return lastExitJobId;
  if (homeJobId && buildings.some((b) => b.jobId === homeJobId)) return homeJobId;
  return buildings[0]?.jobId ?? null;
}
