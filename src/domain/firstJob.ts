import type { GameData, JobId } from './types';
import { OPEN_JOB_IDS } from '../data/jobs';

/** 플레이어가 처음 고른 직업(주민의 jobId) — 저장이 오래돼 없거나 닫힌 직업이면 'baker' 로 돌아간다 */
export function playerJobIdOf(data: GameData): JobId {
  const player = data.residents.find((r) => !r.isGuide);
  const jid = player?.jobId;
  if (jid && (OPEN_JOB_IDS as string[]).includes(jid)) return jid;
  return 'baker';
}

/** 직업별 첫 주문 템플릿 id (예: 'baker-first', 'florist-first', 'vet-first', 'fashion-first') */
export function firstOrderTemplateId(jobId: JobId): string {
  return `${jobId}-first`;
}

/** 플레이어가 첫 주문(선택한 직업의 첫 주문)을 끝냈는지 */
export function isFirstOrderDone(data: GameData, jobId?: JobId): boolean {
  const jid = jobId ?? playerJobIdOf(data);
  const tpl = firstOrderTemplateId(jid);
  return data.missions.some((m) => m.jobId === jid && m.templateId === tpl && m.status === 'completed');
}
