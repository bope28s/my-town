import type { HairStyleId, JobId, ResidentAppearance } from './types';
import { RESIDENT_NAME_SUGGESTIONS } from '../data/jobs';
import { defaultAppearanceForJob } from './jobOutfit';

/**
 * v3 5단계 — 가게를 지을 때 함께 오는 '전담 크루' 추천 프리셋.
 *  건물을 세울 때마다 아이가 이름·외형을 처음부터 다 만들지 않아도 되도록
 *  가게 직업에 어울리는 기본 추천 이름·외형을 먼저 보여 주고,
 *  `[이대로 바로 열기]` 또는 `[직접 꾸미기]` 두 갈래를 고르게 한다.
 */
export interface CrewPreset {
  name: string;
  appearance: ResidentAppearance;
}

/** 직업별 추천 이름 · 머리 스타일 · 머리색 */
const PRESET_LOOKS: Record<string, { name: string; hairStyle: HairStyleId; hairColor: string }> = {
  baker: { name: '콩이', hairStyle: 'bun', hairColor: '#8A5E45' },
  florist: { name: '루루', hairStyle: 'ponytail', hairColor: '#D49AA8' },
  vet: { name: '보리', hairStyle: 'short', hairColor: '#5A463C' },
  fashion: { name: '별이', hairStyle: 'long', hairColor: '#3F3A38' },
  farmer: { name: '단비', hairStyle: 'bob', hairColor: '#D9B577' },
  artist: { name: '그림이', hairStyle: 'bob', hairColor: '#93AFC8' },
  composer: { name: '도레미', hairStyle: 'long', hairColor: '#93AFC8' },
  firefighter: { name: '보리', hairStyle: 'short', hairColor: '#3F3A38' },
  teacher: { name: '하늘이', hairStyle: 'ponytail', hairColor: '#8A5E45' },
  hotelier: { name: '루루', hairStyle: 'bun', hairColor: '#D9B577' },
};

/**
 * 직업의 전담 크루 추천 프리셋.
 *  avoidNames 에 이미 있는 이름(마을 주인공·이전 크루)은 피해서 고른다.
 */
export function crewPresetFor(jobId: JobId, avoidNames: string[] = []): CrewPreset {
  const look = PRESET_LOOKS[jobId] ?? PRESET_LOOKS.baker;
  const taken = new Set(avoidNames.map((n) => n.trim()).filter(Boolean));
  let name = look.name;
  if (taken.has(name)) {
    name =
      RESIDENT_NAME_SUGGESTIONS.find((n) => !taken.has(n)) ??
      RESIDENT_NAME_SUGGESTIONS.find((n) => n !== name) ??
      look.name;
  }
  const jobAppearance = defaultAppearanceForJob(jobId);
  // 의사 가운(vet)은 하양 가운 그대로, 다른 직업은 직업 옷에 어울리는 머리·표정만 살짝 다르게
  const appearance: ResidentAppearance = {
    ...jobAppearance,
    hairStyle: look.hairStyle,
    hairColor: look.hairColor,
    expression: jobId === 'fashion' || jobId === 'artist' || jobId === 'farmer' || jobId === 'composer' ? 'eyeSmile' : 'smile',
  };
  return { name, appearance };
}
