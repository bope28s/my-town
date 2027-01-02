/**
 * v3.0 (Phase 4 · 축 2 + 축 6-6-2) — 며칠 이어지는 짧은 연작 5편 (R1~R5).
 *
 * 규칙:
 *  · 게임 속 날짜(`village.day`)만 쓴다 — 현실 시간 강요 없음.
 *  · 한 번에 1편만 진행(`MAX_ACTIVE_SERIES = 1`), 지난 기록은 최신 5편(SERIES_KEEP) 보관.
 *  · 플레이어가 아무것도 하지 않아도 편이 공개 일차에 맞춰 넘어가고, 피날레 날 저녁에
 *    실제 광장 연출(plazaStage) → 한 컷 저장(SavedTableau) → 추억 카드로 이어진다.
 *  · 하나도 보태지 않아도 주최 가게(hosts)만으로 완성된 광장 사건·한 컷이 열린다.
 *  · 한 컷 템플릿(TABLETAU_TEMPLATES)과 1:1: tableauId.
 */
import type { JobId, TableauHostKind, WorkKind } from '../domain/types';

export interface StorySeriesTemplate {
  templateId: string;
  title: string;
  totalEpisodes: number;
  /** 편별 공개 일차 오프셋 (startedDay 기준) */
  episodeOffsets: number[];
  /** 이 가게들이 모두 열려야 시작할 수 있다 */
  requires: WorkKind[];
  /** 주최 가게 — 하나도 보태지 않아도 한 컷 participants 에 들어가는 최소 참여 */
  hosts?: WorkKind[];
  /** 1:1 한 컷 템플릿 id */
  tableauId?: string;
  hostKind?: TableauHostKind;
  /** 축하 카드·추억 카드에 남는 한 줄 (반말 통일) */
  extraLine?: string;
  /** 피날레 다음 날 크루 기억 대사 (반말) */
  memoryLine?: string;
  /** 자동 시작 후보인지(테스트용 최소 골격은 false) */
  autoStart?: boolean;
  /** 이 날짜 이후에만 시작 */
  startedFromDay?: number;
  episodes: Array<{
    line: string;
    jobId?: WorkKind | null;
    /** 그 편에서 플레이어가 보탤 수 있는 도움 가게(선택) */
    helpJobs?: WorkKind[];
  }>;
}

/** 테스트용 최소 연작 1편 — 게임 속 날짜만 쓴다 (자동 시작 후보 아님) */
export const MIN_SERIES_TEMPLATE: StorySeriesTemplate = {
  templateId: 'series-mini-harvest',
  title: '첫 수확 감사 피크닉',
  totalEpisodes: 3,
  episodeOffsets: [0, 1, 2],
  requires: ['farmer'],
  episodes: [
    { line: '첫 수확이 빨갛게 익었어요!', jobId: 'farmer' },
    { line: '이웃들이 수확을 같이 나눠요.', jobId: 'farmer' },
    { line: '광장에서 작은 수확 피크닉을 열어요.', jobId: 'farmer' },
  ],
};

/** R1 — 루나의 작은 별빛 음악회 (별지기 + 작곡가, 4일) */
export const SERIES_LUNA_CONCERT: StorySeriesTemplate = {
  templateId: 'series-luna-concert',
  title: '루나의 작은 별빛 음악회',
  totalEpisodes: 4,
  episodeOffsets: [0, 1, 2, 3],
  requires: ['stargazer', 'composer'],
  hosts: ['stargazer', 'composer'],
  tableauId: 'tableau-luna-concert',
  hostKind: 'concert',
  extraLine: '별빛 아래, 마을의 작은 음악회가 시작됐어요!',
  memoryLine: '어제 광장 별빛 음악회, 정말 좋았어! 그 노래가 아직 귀에 맴돌아.',
  autoStart: true,
  startedFromDay: 1,
  episodes: [
    { line: '루나가 새 별자리를 발견하고 친구들에게 자랑해요.', jobId: 'stargazer' },
    { line: '작곡가 도레미가 별자리에 어울리는 노래를 지어요.', jobId: 'composer' },
    { line: '빵집과 꽃집 친구들이 자발적으로 음악회를 준비해요.', jobId: 'baker', helpJobs: ['baker', 'florist'] },
    { line: '별빛 음악회가 광장에서 열려요!', jobId: null },
  ],
};

/** R2 — 토토의 생일 파티 (미나·토토 + 빵집, 4일) */
export const SERIES_TOTO_BIRTHDAY: StorySeriesTemplate = {
  templateId: 'series-toto-birthday',
  title: '토토의 생일 파티',
  totalEpisodes: 4,
  episodeOffsets: [0, 1, 2, 3],
  requires: ['baker'],
  hosts: ['baker'],
  tableauId: 'tableau-toto-birthday',
  hostKind: 'birthday',
  extraLine: '토토가 환하게 웃었어요! 다 함께 생일을 축하해요!',
  memoryLine: '토토가 어제 받은 선물을 품에 안고 다녀! 정말 기뻐 보였어.',
  autoStart: true,
  startedFromDay: 1,
  episodes: [
    { line: '미나와 토토가 광장에서 뭘 꾸미기 시작했어요 — “토토 생일이 곧이야!”', jobId: 'baker' },
    { line: '이웃들이 하나둘 생일 파티를 보태요.', jobId: 'baker', helpJobs: ['florist', 'fashion', 'artist'] },
    { line: '케이크와 선물, 꽃이 차곡차곡 준비돼요.', jobId: 'baker', helpJobs: ['baker', 'florist'] },
    { line: '광장에서 토토의 생일 파티가 열려요!', jobId: null },
  ],
};

/** R3 — 첫 수확 감사 피크닉 (농부, 3일) */
export const SERIES_HARVEST_PICNIC: StorySeriesTemplate = {
  templateId: 'series-harvest-picnic',
  title: '첫 수확 감사 피크닉',
  totalEpisodes: 3,
  episodeOffsets: [0, 1, 2],
  requires: ['farmer'],
  hosts: ['farmer'],
  tableauId: 'tableau-harvest-picnic',
  hostKind: 'picnic',
  extraLine: '첫 수확을 함께 나눠 먹는 포근한 피크닉이 열렸어요!',
  memoryLine: '어제 수확 피크닉, 바구니가 가득해서 정말 즐거웠어!',
  autoStart: true,
  startedFromDay: 1,
  episodes: [
    { line: '첫 수확이 빨갛게 익었어요!', jobId: 'farmer' },
    { line: '이웃들이 수확을 같이 나누고 있어요.', jobId: 'farmer', helpJobs: ['baker', 'florist'] },
    { line: '광장에 피크닉 매트가 펼쳐져요!', jobId: null },
  ],
};

/** R4 — 꽃 피는 날의 작은 전시회 (예술가 + 꽃집, 4일) */
export const SERIES_FLOWER_EXHIBIT: StorySeriesTemplate = {
  templateId: 'series-flower-exhibit',
  title: '꽃 피는 날의 작은 전시회',
  totalEpisodes: 4,
  episodeOffsets: [0, 1, 2, 3],
  requires: ['artist', 'florist'],
  hosts: ['artist', 'florist'],
  tableauId: 'tableau-flower-exhibit',
  hostKind: 'exhibit',
  extraLine: '꽃과 그림, 도자기와 동화가 광장에 나란히 피었어요!',
  memoryLine: '어제 작은 전시회, 꽃이랑 그림이 나란히 있어서 정말 예뻤어!',
  autoStart: true,
  startedFromDay: 1,
  episodes: [
    { line: '꽃 화단이 활짝 폈어요!', jobId: 'florist' },
    { line: '예술가가 그 꽃을 그림과 도자기로 담아요.', jobId: 'artist' },
    { line: '교사의 3컷 동화가 전시에 합류해요.', jobId: 'teacher', helpJobs: ['teacher', 'florist'] },
    { line: '광장에서 작은 전시회가 열려요!', jobId: null },
  ],
};

/** R5 — 마을 별빛 축제 (온 마을 10곳, 5일) — 기존 STAR_FESTIVAL 흡수 */
export const SERIES_STARLIGHT_FESTIVAL: StorySeriesTemplate = {
  templateId: 'series-starlight-festival',
  title: '마을 별빛 축제',
  totalEpisodes: 5,
  episodeOffsets: [0, 1, 2, 3, 4],
  requires: ['baker', 'florist', 'vet', 'fashion', 'farmer', 'artist', 'composer', 'stargazer', 'teacher', 'hotelier'],
  hosts: ['baker', 'florist', 'vet', 'fashion', 'farmer', 'artist', 'composer', 'stargazer', 'teacher', 'hotelier'],
  tableauId: 'tableau-starlight-festival',
  hostKind: 'festival',
  extraLine: '열 가게의 재능이 모여 마을 별빛 축제가 환하게 빛났어요!',
  memoryLine: '별빛 축제가 정말 환했어! 열 가게 친구들이 다 모여서 신났지.',
  autoStart: true,
  startedFromDay: 5,
  episodes: [
    { line: '가게마다 별빛 장식과 음식을 준비하기 시작했어요.', jobId: 'florist' },
    { line: '축제 간식과 무대 의상이 만들어져요.', jobId: 'baker', helpJobs: ['baker', 'fashion'] },
    { line: '축제 멜로디와 별자리가 하늘에 걸려요.', jobId: 'composer', helpJobs: ['composer', 'stargazer'] },
    { line: '모두가 별빛 무대를 기다리며 들떠 있어요.', jobId: 'hotelier', helpJobs: ['hotelier', 'teacher'] },
    { line: '광장 별빛 무대에서 마을 별빛 축제가 열려요!', jobId: null },
  ],
};

/** 자동 시작 후보 — R1 → R2 → R3 → R4 → R5 순서 (테스트용 최소 골격 제외) */
export const SERIES_TEMPLATES: StorySeriesTemplate[] = [
  SERIES_LUNA_CONCERT,
  SERIES_TOTO_BIRTHDAY,
  SERIES_HARVEST_PICNIC,
  SERIES_FLOWER_EXHIBIT,
  SERIES_STARLIGHT_FESTIVAL,
];

/** 테스트·호환용 — 최소 골격까지 포함한 전체 목록 */
export const ALL_SERIES_TEMPLATES: StorySeriesTemplate[] = [MIN_SERIES_TEMPLATE, ...SERIES_TEMPLATES];

export function seriesTemplateOf(templateId: string): StorySeriesTemplate | null {
  return ALL_SERIES_TEMPLATES.find((t) => t.templateId === templateId) ?? null;
}

/** 그 연작의 한 편에서 플레이어가 보탤 수 있는 가게(그 편의 주인공 + 도움 가게 + 주최) */
export function episodeJoinJobsOf(template: StorySeriesTemplate, ep: number): WorkKind[] {
  const e = template.episodes[Math.max(0, Math.min(template.episodes.length - 1, ep - 1))];
  const out: WorkKind[] = [];
  const push = (j: WorkKind | null | undefined) => {
    if (j && !out.includes(j)) out.push(j);
  };
  push(e?.jobId ?? null);
  for (const h of e?.helpJobs ?? []) push(h);
  for (const h of template.hosts ?? []) push(h);
  return out;
}

/** 연작의 주최 가게 직업 id (JobId) — 추억 카드의 대표 가게 */
export function hostJobOf(template: StorySeriesTemplate | null): JobId | null {
  const h = template?.hosts?.[0] ?? template?.requires?.[0] ?? null;
  return (h as JobId | undefined) ?? null;
}
