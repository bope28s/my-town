import type { JobId, ResidentAppearance } from './types';
import { RESIDENT_NAME_SUGGESTIONS } from '../data/jobs';
import { CREW_LOOKS, defaultAppearanceForJob } from './jobOutfit';

/**
 * v3 5단계 — 가게를 지을 때 함께 오는 '전담 크루' 추천 프리셋.
 *  건물을 세울 때마다 아이가 이름·외형을 처음부터 다 만들지 않아도 되도록
 *  가게 직업에 어울리는 기본 추천 이름·외형을 먼저 보여 주고,
 *  `[이대로 바로 열기]` 또는 `[직접 꾸미기]` 두 갈래를 고르게 한다.
 *
 *  라운드10-2차 — 7개 가게 전담 크루는 헤어·복장·소품·색감을 모두 다르게 입은
 *  전용 외형(`CREW_LOOKS`)을 쓴다.
 */
export interface CrewPreset {
  name: string;
  appearance: ResidentAppearance;
  /** 한 줄 소개 (크루를 소개할 때) */
  tagline?: string;
}

/** 직업별 추천 이름 */
const PRESET_NAMES: Record<string, string> = {
  baker: '콩이',
  florist: '루루',
  vet: '보리',
  fashion: '별이',
  farmer: '단비',
  artist: '그림이',
  composer: '도레미',
  stargazer: '루나',
  firefighter: '보리',
  teacher: '하늘이',
  hotelier: '루루',
};

/**
 * 직업의 전담 크루 추천 프리셋.
 *  avoidNames 에 이미 있는 이름(마을 주인공·이전 크루)은 피해서 고른다.
 */
export function crewPresetFor(jobId: JobId, avoidNames: string[] = []): CrewPreset {
  const preferred = PRESET_NAMES[jobId] ?? PRESET_NAMES.baker;
  const taken = new Set(avoidNames.map((n) => n.trim()).filter(Boolean));
  let name = preferred;
  if (taken.has(name)) {
    name =
      RESIDENT_NAME_SUGGESTIONS.find((n) => !taken.has(n)) ??
      RESIDENT_NAME_SUGGESTIONS.find((n) => n !== name) ??
      preferred;
  }
  const appearance = defaultAppearanceForJob(jobId);
  return { name, appearance, tagline: CREW_LOOKS[jobId]?.tagline };
}
