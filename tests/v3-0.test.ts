import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildBackup,
  buildShopOnPlot,
  checkInvariants,
  createFreeVillage,
  deleteWork,
  importBackupToData,
  validateBackupObject,
} from '../src/domain/logic';
import { JOB_BY_ID } from '../src/data/jobs';
import {
  ALL_SERIES_TEMPLATES,
  MIN_SERIES_TEMPLATE,
  SERIES_TEMPLATES,
  seriesTemplateOf,
} from '../src/data/storySeries';
import {
  DEFAULT_TABLEAU_TEMPLATE_ID,
  JOB_TABLEAU_CAPTION,
  PLAZA_STAGE_CENTER,
  PLAZA_STAGE_CROWD_SPOTS,
  PLAZA_STAGE_SPOTS,
  TABLETAU_TEMPLATES,
  tableauTemplateOf,
  tableauTemplateIdForSeries,
} from '../src/data/tableaus';
import { PLAZA, PLOT_LAYOUT } from '../src/data/npc';
import {
  MAX_TABLEAUX,
  activePlazaStageOf,
  clearPlazaStageForNewDay,
  composeTableau,
  rawPlazaStageOf,
  recordTableauMemory,
  sanitizePlazaStage,
  sanitizeTableau,
  saveLegacyRelayTableau,
  saveTableau,
  tableauById,
  tableauCaptionLine,
  tableauxOf,
  validatePlazaStage,
  validateTableaux,
} from '../src/domain/tableaux';
import {
  advanceSeries,
  contributeSeriesForWork,
  maybeOpenSeriesFinale,
  pickStartableSeriesTemplate,
  activeSeriesOf,
  startSeries,
} from '../src/domain/lifeStories';
import { bumpDayPhase, forceEvening, resetDayPhase } from '../src/domain/dayPhase';
import { endDayInHomeDomain, buildNightDiary } from '../src/domain/nightDiary';
import { crewMemoryLines } from '../src/domain/crewMemory';
import { memoryBookOf } from '../src/domain/villageMemory';
import { loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import type { GameData, JobId, ResidentAppearance, SavedTableauParticipant, SlotId, Work, WorkKind } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1' };

const PLOTS: Record<string, string> = {
  baker: 'p1',
  florist: 'p2',
  vet: 'p3',
  fashion: 'p4',
  farmer: 'p5',
  artist: 'p6',
  composer: 'p7',
  hotelier: 'p8',
  teacher: 'p9',
  stargazer: 'p10',
};
const ALL_JOBS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];

const BAKER_OK = {
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
    { sponge: 'vanilla', cream: 'strawberry' },
  ],
  fillings: ['strawberry'],
  bake: 'perfect',
  bakeMeter: 0.5,
  icing: 'pink',
  icingStyle: 'smooth',
  toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
};

function src(rel: string): string {
  return String(fs.readFileSync(path.resolve(process.cwd(), rel)));
}

/** 소스 주석을 뺀 코드만 — 금지 문구 검사는 설명 주석이 아니라 실제 코드/문자열에만 적용한다 */
function codeOnly(rel: string): string {
  return src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function gameWithShops(jobs: JobId[], day = 1): GameData {
  let d = createFreeVillage(1, '우리 마을', '하늘이', APP, 1000);
  for (const job of jobs) {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, PLOTS[job], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + d.buildings.length);
    expect(res.ok, `${job} 가게 개업`).toBe(true);
    d = res.data;
  }
  return { ...d, village: { ...d.village, day } };
}

function makeWork(data: GameData, id: string, kind: WorkKind, title: string, createdAt = 5000): Work {
  return { id, villageId: data.village.id, jobId: kind, type: 'free', title, payload: { ...BAKER_OK, kind } as unknown as Record<string, unknown>, createdAt, updatedAt: createdAt, version: 1 };
}

function dayUp(d: GameData, day: number): GameData {
  return { ...d, village: { ...d.village, day } };
}

afterEach(() => {
  useGame.setState({ data: null, screen: 'title', modal: null, tableauViewId: null, storyQueue: [], eventCelebration: null, growthCelebration: null, homeNight: null });
});

// ══════════════════════════════════════════════════════════════
describe('v3.0 ①: 연작 5편 (R1~R5) — 데이터·1:1 한 컷 템플릿', () => {
  it('연작 본편 5편이 모두 있고 제목·주최 가게·편수·한 컷 템플릿이 1:1 로 이어진다', () => {
    expect(SERIES_TEMPLATES).toHaveLength(5);
    expect(SERIES_TEMPLATES.every((t) => t.autoStart)).toBe(true);
    expect(MIN_SERIES_TEMPLATE.autoStart).toBeFalsy();
    const byId = Object.fromEntries(SERIES_TEMPLATES.map((t) => [t.templateId, t]));
    expect(byId['series-luna-concert'].title).toBe('루나의 작은 별빛 음악회');
    expect(byId['series-luna-concert'].tableauId).toBe('tableau-luna-concert');
    expect(byId['series-luna-concert'].requires).toEqual(['stargazer', 'composer']);
    expect(byId['series-luna-concert'].totalEpisodes).toBe(4);
    expect(byId['series-toto-birthday'].title).toBe('토토의 생일 파티');
    expect(byId['series-toto-birthday'].tableauId).toBe('tableau-toto-birthday');
    expect(byId['series-toto-birthday'].hosts).toEqual(['baker']);
    expect(byId['series-harvest-picnic'].title).toBe('첫 수확 감사 피크닉');
    expect(byId['series-harvest-picnic'].tableauId).toBe('tableau-harvest-picnic');
    expect(byId['series-harvest-picnic'].totalEpisodes).toBe(3);
    expect(byId['series-flower-exhibit'].title).toBe('꽃 피는 날의 작은 전시회');
    expect(byId['series-flower-exhibit'].tableauId).toBe('tableau-flower-exhibit');
    expect(byId['series-starlight-festival'].title).toBe('마을 별빛 축제');
    expect(byId['series-starlight-festival'].tableauId).toBe('tableau-starlight-festival');
    expect(byId['series-starlight-festival'].totalEpisodes).toBe(5);
    expect(byId['series-starlight-festival'].requires).toHaveLength(10);
    for (const t of SERIES_TEMPLATES) {
      expect(t.episodes).toHaveLength(t.totalEpisodes);
      expect(t.episodeOffsets).toEqual(Array.from({ length: t.totalEpisodes }, (_, i) => i));
      expect(t.tableauId && TABLETAU_TEMPLATES[t.tableauId], `${t.templateId} 한 컷 템플릿`).toBeTruthy();
      expect(tableauTemplateIdForSeries(t.templateId)).toBe(t.tableauId);
      expect(t.hosts && t.hosts.length).toBeGreaterThan(0);
      expect(t.title.length).toBeLessThanOrEqual(24);
    }
    expect(ALL_SERIES_TEMPLATES).toHaveLength(6);
    expect(seriesTemplateOf('series-luna-concert')?.title).toBe('루나의 작은 별빛 음악회');
  });

  it('한 컷 템플릿 5종 — 참여 자리(anchors)·고정 소품(baseProps)·minParticipants 1, 빈 슬롯/점선 필드 없음', () => {
    const ids = ['tableau-luna-concert', 'tableau-toto-birthday', 'tableau-harvest-picnic', 'tableau-flower-exhibit', 'tableau-starlight-festival'];
    for (const id of ids) {
      const tpl = TABLETAU_TEMPLATES[id];
      expect(tpl, id).toBeTruthy();
      expect(tpl.templateId).toBe(id);
      expect(tpl.minParticipants).toBe(1);
      expect(tpl.baseProps.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(tpl.anchors)).toHaveLength(10);
      const json = JSON.stringify(tpl);
      expect(json).not.toContain('emptyHint');
      expect(json).not.toContain('점선');
      expect(json).not.toContain('비어 있어');
      for (const job of Object.keys(JOB_TABLEAU_CAPTION)) {
        const a = tpl.anchors[job as WorkKind]!;
        expect(a.jobId).toBe(job);
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x).toBeLessThanOrEqual(1);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeLessThanOrEqual(1);
        expect(a.scale).toBeGreaterThan(0.5);
        expect(a.caption.length).toBeGreaterThan(1);
      }
    }
    expect(tableauTemplateOf('알 수 없는 템플릿').templateId).toBe(DEFAULT_TABLEAU_TEMPLATE_ID);
    // 소스에도 금지 문구·금지 필드가 없다
    const dataSrc = codeOnly('src/data/tableaus.ts');
    const domSrc = codeOnly('src/domain/tableaux.ts');
    for (const bad of ['emptyHint', '점선 실루엣', '아직 비어 있어요']) {
      expect(dataSrc).not.toContain(bad);
      expect(domSrc).not.toContain(bad);
    }
    expect(domSrc).toContain('emptySlotCount: 0');
    const sceneSrc = codeOnly('src/components/TableauScene.tsx');
    const renderSrc = codeOnly('src/render/tableau.ts');
    for (const bad of ['비어 있어', 'dashed', '점선', 'empty-slot-icon', 'empty-slot-item', 'emptySlot'] ) {
      expect(sceneSrc).not.toContain(bad);
      expect(renderSrc).not.toContain(bad);
    }
    // 화면에 ‘빈 슬롯 0’임을 데이터로도 남긴다
    expect(sceneSrc).toContain('data-empty-slots="0"');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3.0 ②: 연작 자동 진행 — 날짜만 넘겨도 편이 열리고, 불참해도 피날레가 열린다', () => {
  it('R1: 별지기·작곡가가 열리면 자동 시작 → 날짜마다 다음 편 → 피날레 날 저녁 실제 광장 연출 + 한 컷', () => {
    // 핵심 가게가 하나만 열리면 R1 은 시작되지 않는다
    let d = gameWithShops(['stargazer'], 1);
    expect(advanceSeries(d, 100).started).toBeNull();
    d = gameWithShops(['stargazer', 'composer'], 1);
    const a1 = advanceSeries(d, 200);
    expect(a1.started?.templateId).toBe('series-luna-concert');
    expect(a1.started?.episode).toBe(1);
    expect(a1.started?.totalEpisodes).toBe(4);
    expect(a1.started?.finaleDay).toBe(4);
    d = a1.data;
    // 한 번에 1편만 진행(MAX_ACTIVE_SERIES=1) — 같은 날 다른 연작이 또 시작되지 않는다
    expect(startSeries(d, 'series-toto-birthday').series).toBeNull(); // 다른 템플릿을 직접 불러도 active_exists 로 막힌다
    expect(startSeries(d, 'series-toto-birthday').reason).toBe('active_exists');
  });

  it('R1: 플레이어가 아무것도 하지 않아도 2·3·4일차 편이 차례로 열리고 저녁에 광장 무대 + 한 컷 + 추억 카드가 만들어진다', () => {
    let d = advanceSeries(gameWithShops(['stargazer', 'composer'], 1), 100).data;
    const sid = activeSeriesOf(d)!.id;

    d = dayUp(d, 2);
    const a2 = advanceSeries(d, 200);
    expect(a2.opened?.episode).toBe(2);
    expect(a2.data.village.lifeStories!.series![d.village.lifeStories!.series!.length - 1].episodes[1].seen).toBe(true);
    d = a2.data;

    d = dayUp(d, 3);
    const a3 = advanceSeries(d, 300);
    expect(a3.opened?.episode).toBe(3);
    d = a3.data;

    d = dayUp(d, 4);
    const a4 = advanceSeries(d, 400);
    expect(a4.opened?.episode).toBe(4);
    const s4 = a4.data.village.lifeStories!.series![d.village.lifeStories!.series!.length - 1];
    expect(s4.status).toBe('finale');
    expect(s4.episode).toBe(4);
    d = a4.data;

    // 낮에는 아직 광장 사건이 열리지 않는다
    expect(activePlazaStageOf(d)).toBeNull();
    const before = maybeOpenSeriesFinale(d, 450);
    expect(before.opened).toBe(false);
    expect(before.data.village.plazaStage ?? null).toBeNull();

    // 저녁(활동 4회 또는 하루 마무리 시작) → 실제 광장 연출 + 한 컷 저장 + 추억 카드
    const evening = forceEvening(d, 500);
    const fin = maybeOpenSeriesFinale(evening, 500);
    expect(fin.opened).toBe(true);
    expect(fin.tableauId).toBeTruthy();
    expect(fin.title).toBe('루나의 작은 별빛 음악회');
    const after = fin.data;
    const stage = activePlazaStageOf(after);
    expect(stage).toBeTruthy();
    expect(stage!.hostKind).toBe('concert');
    expect(stage!.tableauId).toBe(fin.tableauId);
    expect(stage!.day).toBe(4);
    // 아무도 보태지 않았어도 주최 가게(별지기·작곡가)만으로 성립한다
    expect(stage!.participantJobIds).toEqual(['stargazer', 'composer']);
    const tab = tableauById(after, fin.tableauId)!;
    expect(tab.templateId).toBe('tableau-luna-concert');
    expect(tab.participants.map((p) => p.jobId)).toEqual(['stargazer', 'composer']);
    expect(tab.seriesId).toBe(sid);
    expect(tab.stagedDay).toBe(4);
    // 추억 카드 — kind 'event', tableauId·seriesId
    const mem = memoryBookOf(after.village).filter((e) => e.tableauId === tab.id);
    expect(mem).toHaveLength(1);
    expect(mem[0].kind).toBe('event');
    expect(mem[0].seriesId).toBe(sid);
    expect(mem[0].title).toBe('루나의 작은 별빛 음악회');
    // 같은 순간에 다시 불러도 중복 생성하지 않는다
    const again = maybeOpenSeriesFinale(after, 600);
    expect(again.opened).toBe(false);
    expect(tableauxOf(again.data.village)).toHaveLength(1);
    expect(checkInvariants(after)).toEqual([]);

    // 밤 일기 3줄 — 피날레가 끝난 날은 연작의 기억 한 줄
    const diary = buildNightDiary(after, 700);
    expect(diary.lines.length).toBeGreaterThanOrEqual(2);
    expect(diary.lines.some((l) => l.includes('별빛 음악회'))).toBe(true);
  });

  it('다음 날 아침(endDayInHomeDomain) — 광장 연출은 해제되고 한 컷·추억 카드는 남으며, 연작은 done·기억 대사가 붙는다', () => {
    let d = advanceSeries(gameWithShops(['stargazer', 'composer'], 1), 100).data;
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = advanceSeries(dayUp(d, 3), 300).data;
    d = advanceSeries(dayUp(d, 4), 400).data;
    d = font_open(d, 500);
    expect(activePlazaStageOf(d)).toBeTruthy();
    const tabId = activePlazaStageOf(d)!.tableauId;

    const end = endDayInHomeDomain(d, 600);
    const next = end.data;
    expect(next.village.day).toBe(5);
    expect(next.village.plazaStage ?? null).toBeNull();
    expect(activePlazaStageOf(next)).toBeNull();
    // 한 컷·추억 카드는 영구 보존
    expect(tableauById(next, tabId)).toBeTruthy();
    expect(memoryBookOf(next.village).some((e) => e.tableauId === tabId)).toBe(true);
    expect(tableauxOf(next.village)).toHaveLength(1);
    expect(checkInvariants(next)).toEqual([]);
    // 연작 기록은 남고 상태는 done — 기억 대사가 반말로 이어진다
    const s = next.village.lifeStories!.series![d.village.lifeStories!.series!.length - 1];
    expect(s.status).toBe('done');
    expect(s.tableauId).toBe(tabId);
    const memLines = crewMemoryLines(next, 'composer');
    expect(memLines.some((l) => l.includes('별빛 음악회'))).toBe(true);
    const trace = crewMemoryLines(next, 'stargazer');
    expect(trace.some((l) => l.includes('별빛 음악회'))).toBe(true);
  });

  it('R2: 빵집만 열려도 시작되고, 참여 가게가 빵집 1곳뿐이어도 완성된 한 컷이 열린다', () => {
    let d = gameWithShops(['baker'], 1);
    const a1 = advanceSeries(d, 100);
    expect(a1.started?.templateId).toBe('series-toto-birthday');
    expect(a1.started?.finaleDay).toBe(4);
    d = a1.data;
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = advanceSeries(dayUp(d, 3), 300).data;
    d = advanceSeries(dayUp(d, 4), 400).data;
    expect(activeSeriesOf(d)!.status).toBe('finale');
    const fin = maybeOpenSeriesFinale(forceEvening(d, 500), 500);
    expect(fin.opened).toBe(true);
    expect(fin.tableauId).toBeTruthy();
    const tab = tableauById(fin.data, fin.tableauId!)!;
    expect(tab.participants).toHaveLength(1);
    expect(tab.participants[0].jobId).toBe('baker');
    expect(tab.templateId).toBe('tableau-toto-birthday');
    expect(tab.hostName).toBe('토토');
    // 1개 참여 한 컷 — 장면 중심에 크게, 빈 슬롯 0
    const composed = composeTableau(tab.templateId, tab.participants);
    expect(composed.participantCount).toBe(1);
    expect(composed.items).toHaveLength(1);
    expect(composed.emptySlotCount).toBe(0);
    expect(composed.items[0].x).toBe(0.5);
    expect(composed.items[0].scale).toBeGreaterThanOrEqual(1.3);
    expect(composed.items[0].anchored).toBe(false);
    expect(composed.baseProps.length).toBeGreaterThan(0);
    expect(composed.items[0].captionLine).toContain('빵집의 생일 케이크');
    expect(activePlazaStageOf(fin.data)!.participantJobIds).toEqual(['baker']);
    expect(checkInvariants(fin.data)).toEqual([]);
  });

  it('R3~R5 시작 조건 — 농부→R3, 예술가·꽃집→R4, 10곳 다 열면 R5, 앞선 연작이 끝나야 다음 연작이 시작된다', () => {
    expect(pickStartableSeriesTemplate(gameWithShops(['farmer'], 1))?.templateId).toBe('series-harvest-picnic');
    expect(pickStartableSeriesTemplate(gameWithShops(['artist', 'florist'], 1))?.templateId).toBe('series-flower-exhibit');
    const ten = pickStartableSeriesTemplate(gameWithShops(ALL_JOBS, 1));
    // 10곳이 다 열려 있어도 가장 앞선 연작(R1)부터
    expect(ten?.templateId).toBe('series-luna-concert');
    // R5 는 startedFromDay 5 — 5일차가 돼야 자동 후보
    const tenDay5 = gameWithShops(ALL_JOBS, 5);
    const noEarlier = { ...tenDay5, village: { ...tenDay5.village, lifeStories: { ...tenDay5.village.lifeStories!, stories: [], series: SERIES_TEMPLATES.slice(0, 4).map((t, i) => ({ id: `s-${i}`, templateId: t.templateId, title: t.title, totalEpisodes: t.totalEpisodes, startedDay: 1, episodeDays: [], episodes: [], episode: t.totalEpisodes, finaleDay: 4, status: 'done' as const })) } } };
    expect(pickStartableSeriesTemplate(noEarlier)?.templateId).toBe('series-starlight-festival');
  });

  it('플레이어가 보탠 가게(contributeSeriesForWork)가 contributedJobIds 에 쌓이고 피날레 한 컷 참여에 더해진다', () => {
    let d = advanceSeries(gameWithShops(['stargazer', 'composer', 'baker', 'florist'], 1), 100).data;
    // 1일차(별지기 편)의 작품은 별지기만 보탤 수 있다
    d = contributeSeriesForWork(d, { id: 'w-x', title: '토끼 별자리', jobId: 'baker' }, 150);
    expect(activeSeriesOf(d)!.contributedJobIds ?? []).toEqual([]);
    d = contributeSeriesForWork(d, { id: 'w-s', title: '토끼 별자리', jobId: 'stargazer' }, 160);
    expect(activeSeriesOf(d)!.contributedJobIds).toEqual(['stargazer']);
    // 2일차(작곡가 편)
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = contributeSeriesForWork(d, { id: 'w-c', title: '별빛 자장가', jobId: 'composer' }, 260);
    expect(activeSeriesOf(d)!.contributedJobIds).toEqual(['stargazer', 'composer']);
    // 3일차(빵집·꽃집 도움 편)
    d = advanceSeries(dayUp(d, 3), 300).data;
    d = contributeSeriesForWork(d, { id: 'w-b', title: '별 모양 쿠키', jobId: 'baker' }, 360);
    expect(activeSeriesOf(d)!.contributedJobIds).toEqual(['stargazer', 'composer', 'baker']);
    // 작품이 마을에 남아 있으면 참여한 가게의 최신 작품이 한 컷에 함께 담긴다
    d = { ...d, works: [makeWork(d, 'w-s', 'stargazer', '토끼 별자리', 5100), makeWork(d, 'w-c', 'composer', '별빛 자장가', 5200), makeWork(d, 'w-b', 'baker', '별 모양 쿠키', 5300)] };
    // 4일차(피날레)
    d = advanceSeries(dayUp(d, 4), 400).data;
    const pending = activePlazaStageOf(forceEvening(d, 500));
    expect(pending).toBeNull();
    const fin = maybeOpenSeriesFinale(forceEvening(d, 500), 500);
    const tab = tableauById(fin.data, fin.tableauId!)!;
    expect(tab.participants.map((p) => p.jobId)).toEqual(['stargazer', 'composer', 'baker']);
    expect(tab.participants.find((p) => p.jobId === 'baker')!.workTitle).toBe('별 모양 쿠키');
    expect(checkInvariants(fin.data)).toEqual([]);
  });

  it('dayPhase 기준 — 활동 2회 오후·4회 저녁으로 피날레도 자동으로 열린다', () => {
    let d = advanceSeries(gameWithShops(['farmer'], 1), 100).data;
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = advanceSeries(dayUp(d, 3), 300).data;
    expect(activeSeriesOf(d)!.status).toBe('finale');
    // 활동 2회(오후)에는 아직
    const afternoon = bumpDayPhase(d, 320, 2);
    expect(maybeOpenSeriesFinale(afternoon, 330).opened).toBe(false);
    // 활동 4회(저녁) → 광장 피크닉 무대 + 한 컷
    const evening = bumpDayPhase(afternoon, 340, 2);
    const fin = maybeOpenSeriesFinale(evening, 350);
    expect(fin.opened).toBe(true);
    expect(fin.data.village.plazaStage!.hostKind).toBe('picnic');
    expect(activePlazaStageOf(fin.data)!.participantJobIds).toEqual(['farmer']);
    expect(checkInvariants(fin.data)).toEqual([]);
  });
});

function font_open(d: GameData, now: number): GameData {
  return maybeOpenSeriesFinale(forceEvening(d, now), now).data;
}

// ══════════════════════════════════════════════════════════════
describe('v3.0 ③: 빈 슬롯·점선 없는 composeTableau — 1개~10개 참여 모두 완성된 장면', () => {
  it('참여 1~10개 모두에서 장면 항목 수 = 참여 수, 빈 슬롯 0, 자막은 참여한 작품에만', () => {
    const jobs: WorkKind[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
    for (const tplId of Object.keys(TABLETAU_TEMPLATES)) {
      for (let n = 1; n <= jobs.length; n++) {
        const parts: SavedTableauParticipant[] = jobs.slice(0, n).map((job, i) => ({
          jobId: job,
          crewName: `친구${i + 1}`,
          workTitle: `작품${i + 1}`,
          caption: TABLETAU_TEMPLATES[tplId].anchors[job]!.caption,
        }));
        const c = composeTableau(tplId, parts);
        expect(c.items).toHaveLength(n);
        expect(c.participantCount).toBe(n);
        expect(c.emptySlotCount).toBe(0);
        expect(c.baseProps.length).toBeGreaterThan(0);
        // 자막은 참여자만 — 다른 직업 자막은 없다
        const joined = c.items.map((it) => it.captionLine).join(' | ');
        for (const it of c.items) {
          expect(it.captionLine).toContain(it.participant.caption);
          expect(it.x).toBeGreaterThanOrEqual(0);
          expect(it.x).toBeLessThanOrEqual(1);
          expect(it.y).toBeGreaterThanOrEqual(0);
          expect(it.y).toBeLessThanOrEqual(1);
          expect(it.scale).toBeGreaterThan(0);
        }
        const json = JSON.stringify(c);
        expect(json).not.toContain('비어');
        expect(json).not.toContain('점선');
        expect(json).not.toContain('emptyHint');
        expect(json).not.toContain('placeholder');
        void joined;
      }
    }
    // 1개 참여 → 장면 중심에 크게
    const one = composeTableau('tableau-starlight-festival', [{ jobId: 'artist', caption: '화실의 그림', workTitle: '봄꽃' }]);
    expect(one.items[0].x).toBe(0.5);
    expect(one.items[0].scale).toBeGreaterThanOrEqual(1.3);
    expect(one.items[0].captionLine).toContain('「봄꽃」');
    // 여러 가게 참여 → 각자 자리로 퍼지고 자막·크루 이름이 붙는다
    const four = composeTableau('tableau-toto-birthday', [
      { jobId: 'baker', crewName: '콩이', caption: '빵집의 생일 케이크', workTitle: '딸기 케이크' },
      { jobId: 'florist', crewName: '루루', caption: '꽃집의 축하 꽃다발', workTitle: '봄 꽃다발' },
      { jobId: 'composer', crewName: '도레미', caption: '작곡가의 생일 축하 노래', workTitle: '생일 노래' },
      { jobId: 'artist', crewName: '그림이', caption: '화실의 파티 초대 그림', workTitle: '축하 그림' },
    ]);
    expect(four.items).toHaveLength(4);
    expect(new Set(four.items.map((it) => `${it.x},${it.y}`)).size).toBe(4);
    expect(four.items.every((it) => it.anchored)).toBe(true);
    expect(four.items[0].captionLine).toBe('콩이 · 빵집의 생일 케이크 「딸기 케이크」');
    // 2개 참여도 빈 자리 없이 앵커 자리 사용
    const two = composeTableau('tableau-luna-concert', [
      { jobId: 'stargazer', caption: '별지기의 별자리 그릇' },
      { jobId: 'composer', caption: '작곡가의 별빛 노래' },
    ]);
    expect(two.items).toHaveLength(2);
    expect(two.items.every((it) => it.anchored)).toBe(true);
  });

  it('한 컷 자막 헬퍼 — 크루 이름·자막·작품 제목이 참여 작품에만 붙는다', () => {
    expect(tableauCaptionLine({ jobId: 'baker', crewName: '콩이', caption: '빵집의 생일 케이크', workTitle: '딸기 케이크' })).toBe('콩이 · 빵집의 생일 케이크 「딸기 케이크」');
    expect(tableauCaptionLine({ jobId: 'baker', caption: '빵집의 생일 케이크' })).toBe('빵집의 생일 케이크');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3.0 ④: 한 컷 저장·정리·검증·백업 왕복·구 세이브 호환', () => {
  it('saveTableau: 최신 12장 유지·중복 방지·작품 토큰 보존, 정리된 한 컷을 가리키던 추억 카드 참조만 비운다', () => {
    let d = gameWithShops(['baker'], 1);
    const work = makeWork(d, 'w-cake', 'baker', '딸기 케이크', 5000);
    d = { ...d, works: [work] };
    let lastId = '';
    for (let day = 1; day <= 13; day++) {
      d = dayUp(d, day);
      const res = saveTableau(d, { templateId: 'tableau-toto-birthday', participantJobIds: ['baker'], seriesId: `series-x-${day}` }, 1000 + day);
      expect(res.tableau).toBeTruthy();
      d = res.data;
      lastId = res.tableau!.id;
      if (day === 1) {
        // 같은 날 같은 템플릿·같은 연작은 중복 생성하지 않는다
        const dup = saveTableau(d, { templateId: 'tableau-toto-birthday', participantJobIds: ['baker'], seriesId: `series-x-${day}` }, 1500);
        expect(dup.tableau!.id).toBe(res.tableau!.id);
        expect(tableauxOf(dup.data.village)).toHaveLength(1);
      }
      // 첫 한 컷을 가리키는 추억 카드
      if (day === 1) d = recordTableauMemory(d, res.tableau!, { seriesId: `series-x-${day}` }, 1001);
    }
    const list = tableauxOf(d.village);
    expect(list).toHaveLength(MAX_TABLEAUX);
    expect(list[list.length - 1].id).toBe(lastId);
    expect(list.some((t) => t.day === 1)).toBe(false); // 가장 오래된 한 컷은 정리됨
    // 정리된 한 컷을 가리키던 추억 카드는 카드가 남고 참조(tableauId)만 비워졌다
    const mem = memoryBookOf(d.village)[0];
    expect(mem).toBeTruthy();
    expect(mem.tableauId ?? null).toBeNull();
    expect(checkInvariants(d)).toEqual([]);
    // 참여 작품 토큰·제목이 저장된다
    const latest = list[list.length - 1];
    expect(latest.participants[0].workTitle).toBe('딸기 케이크');
    expect(latest.participants[0].workToken?.jobId).toBe('baker');
    expect(latest.participants[0].workId).toBe('w-cake');
  });

  it('원본 작품을 지워도 저장된 한 컷은 토큰·제목으로 그대로 남는다 (deleteWork → checkInvariants 0)', () => {
    let d = advanceSeries(gameWithShops(['baker'], 1), 100).data;
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = advanceSeries(dayUp(d, 3), 300).data;
    d = advanceSeries(dayUp(d, 4), 400).data;
    d = { ...d, works: [makeWork(d, 'w-c1', 'baker', '생일 케이크', 6000)] };
    const fin = maybeOpenSeriesFinale(forceEvening(d, 500), 500);
    const beforeTab = tableauById(fin.data, fin.tableauId!)!;
    expect(beforeTab.participants[0].workId).toBe('w-c1');
    expect(beforeTab.participants[0].workToken).toBeTruthy();
    const afterDelete = deleteWork(fin.data, 'w-c1', 600);
    expect(afterDelete.works).toHaveLength(0);
    const tab = tableauById(afterDelete, fin.tableauId!)!;
    expect(tab).toBeTruthy();
    expect(tab.participants[0].workId ?? null).toBeNull();
    expect(tab.participants[0].workTitle).toBe('생일 케이크');
    expect(tab.participants[0].workToken?.jobId).toBe('baker');
    expect(memoryBookOf(afterDelete.village).some((e) => e.tableauId === tab.id)).toBe(true);
    expect(checkInvariants(afterDelete)).toEqual([]);
  });

  it('백업 왕복 — tableaux 토큰·plazaStage·추억 카드 참조가 보존되고 작품 참조는 새 ID로 재매핑된다', () => {
    let d = advanceSeries(gameWithShops(['baker', 'farmer'], 1), 100).data;
    // R1 없음 → baker+farmer → R3? pickStartable: R1 no, R2 baker yes → R2 starts
    expect(activeSeriesOf(d)!.templateId).toBe('series-toto-birthday');
    d = { ...d, works: [makeWork(d, 'w-round', 'baker', '딸기 케이크', 6000)] };
    d = advanceSeries(dayUp(d, 2), 200).data;
    d = advanceSeries(dayUp(d, 3), 300).data;
    d = advanceSeries(dayUp(d, 4), 400).data;
    const fin = maybeOpenSeriesFinale(forceEvening(d, 500), 500);
    d = fin.data;
    const tabId = fin.tableauId!;
    const backup = buildBackup(d, 700);
    const json = JSON.parse(JSON.stringify(backup));
    const valid = validateBackupObject(json, { targetSlotId: 2 });
    expect(valid.errors).toEqual([]);
    const imported = importBackupToData(json, 2, 800);
    const tab = tableauById(imported, tabId)!;
    expect(tab).toBeTruthy();
    expect(tab.participants.map((p) => p.jobId)).toEqual(['baker']);
    const newWork = imported.works.find((w) => w.title === '딸기 케이크');
    expect(newWork).toBeTruthy();
    expect(tab.participants[0].workId).toBe(newWork!.id);
    expect(tab.participants[0].workToken?.jobId).toBe('baker');
    expect(tab.participants[0].workToken?.title).toBe('딸기 케이크');
    expect(tab.seriesId).toBe(activeSeriesOf(d)!.id);
    // 추억 카드 참조 유지
    expect(memoryBookOf(imported.village).some((e) => e.tableauId === tabId && e.seriesId === tab.seriesId)).toBe(true);
    // 광장 연출 유지(그날)
    expect(rawPlazaStageOf(imported.village)?.tableauId).toBe(tabId);
    expect(checkInvariants(imported)).toEqual([]);
    // 구 세이브(한 컷·광장 연출 필드 없음) — 그대로 통과·가져오기 가능
    const old = gameWithShops(['baker'], 2);
    expect(old.village.tableaux).toBeUndefined();
    expect(old.village.plazaStage).toBeUndefined();
    expect(validateBackupObject(JSON.parse(JSON.stringify(buildBackup(old, 900))), { targetSlotId: 3 }).errors).toEqual([]);
    const oldImported = importBackupToData(JSON.parse(JSON.stringify(buildBackup(old, 900))), 3, 950);
    expect(tableauxOf(oldImported.village)).toEqual([]);
    expect(activePlazaStageOf(oldImported)).toBeNull();
    expect(checkInvariants(oldImported)).toEqual([]);
  });

  it('검증 — 깨진 한 컷·광장 무대는 백업 검증에서 걸러지고, 정리 함수는 안전하게 비운다', () => {
    expect(validateTableaux(undefined)).toBeNull();
    expect(validateTableaux('nope')).toBeTruthy();
    expect(validateTableaux([{ id: 't', templateId: 'x', title: 'y', participants: [] }])).toBeTruthy();
    expect(validateTableaux([{ id: 't', templateId: 'x', title: 'y', participants: [{ jobId: 'nobody', caption: 'c' }] }])).toBeTruthy();
    expect(validateTableaux([{ id: 't', templateId: 'tableau-toto-birthday', title: '토토의 생일 파티', participants: [{ jobId: 'baker', caption: '케이크' }] }])).toBeNull();
    expect(validatePlazaStage(null)).toBeNull();
    expect(validatePlazaStage({ tableauId: 't', templateId: 'x', day: 'no', participantJobIds: [], hostKind: 'birthday', phaseFrom: 'evening' })).toBeTruthy();
    expect(validatePlazaStage({ tableauId: 't', templateId: 'tableau-toto-birthday', day: 2, participantJobIds: ['baker'], hostKind: 'birthday', phaseFrom: 'evening' })).toBeNull();
    // 알 수 없는 템플릿은 기본(별빛 축제) 템플릿으로 대체되어 장면이 비지 않는다
    expect(sanitizeTableau({ id: 't', templateId: 'nope', title: 'x', participants: [{ jobId: 'baker', caption: 'c' }] })!.templateId).toBe('tableau-starlight-festival');
    expect(sanitizeTableau({ id: 't', templateId: 'nope', title: 'x', participants: [] })).toBeNull();
    const s = sanitizePlazaStage({ tableauId: 't', templateId: 'nope', day: 3, participantJobIds: ['baker', 'baker', 'xxx'], hostKind: 'wrong', phaseFrom: 'x' });
    expect(s).toBeTruthy();
    expect(s!.participantJobIds).toEqual(['baker']);
    expect(s!.hostKind).toBe('festival');
    expect(s!.phaseFrom).toBe('evening');
  });

  it('plazaStage 는 그날·시간대에만 유효하고 다음 날 아침 해제된다', () => {
    const d = gameWithShops(['baker'], 3);
    const tab = saveTableau(d, { templateId: 'tableau-toto-birthday', participantJobIds: ['baker'] }, 100).tableau!;
    const withStage = {
      ...d,
      village: { ...d.village, tableaux: [tab], plazaStage: { tableauId: tab.id, templateId: tab.templateId, day: 3, participantJobIds: ['baker'] as WorkKind[], hostKind: 'birthday' as const, phaseFrom: 'evening' as const } },
    };
    expect(activePlazaStageOf(resetDayPhase(withStage, 200))).toBeNull(); // 아침
    expect(activePlazaStageOf(bumpDayPhase(withStage, 200, 2))).toBeNull(); // 오후
    expect(activePlazaStageOf(bumpDayPhase(withStage, 200, 4))).toBeTruthy(); // 저녁
    expect(activePlazaStageOf(dayUp(withStage, 4))).toBeNull(); // 다음 날
    const cleared = clearPlazaStageForNewDay(dayUp(withStage, 4));
    expect(cleared.village.plazaStage).toBeNull();
    expect(tableauxOf(cleared.village)).toHaveLength(1);
  });

  it('구 자동 릴레이(생일 파티·별빛 축제) 완료도 같은 파이프라인으로 광장 연출·한 컷을 만든다', () => {
    let d = gameWithShops(ALL_JOBS, 2);
    const res = saveLegacyRelayTableau(d, { eventTemplateId: 'festival-starlight-10', title: '마을 별빛 축제', doneLine: '별이 쏟아져요!', participantJobIds: ['baker', 'florist', 'composer'] }, 500);
    expect(res.tableau?.templateId).toBe('tableau-starlight-festival');
    expect(res.tableau?.participants.map((p) => p.jobId)).toEqual(['baker', 'florist', 'composer']);
    expect(res.stage?.hostKind).toBe('festival');
    d = res.data;
    expect(activePlazaStageOf(forceEvening(d, 600))).toBeTruthy();
    const bday = saveLegacyRelayTableau(d, { eventTemplateId: 'relay-birthday', title: '미나의 생일 파티', participantJobIds: ['baker'] }, 700);
    expect(bday.tableau?.templateId).toBe('tableau-toto-birthday');
    expect(bday.tableau?.participants).toHaveLength(1);
    expect(checkInvariants(bday.data)).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3.0 ⑤: 실제 광장 무대 자리 — 광장 안·기존 풍경과 겹치지 않음', () => {
  it('참여 가게 작품 자리와 모인 크루 자리는 광장 타원 안에 있고 서로 겹치지 않는다', () => {
    const inside = (p: { x: number; y: number }) => {
      const dx = (p.x - PLAZA.cx) / PLAZA.rx;
      const dy = (p.y - PLAZA.cy) / PLAZA.ry;
      return dx * dx + dy * dy < 0.94;
    };
    for (const s of PLAZA_STAGE_SPOTS) expect(inside(s), `spot ${s.x},${s.y}`).toBe(true);
    for (const s of PLAZA_STAGE_CROWD_SPOTS) expect(inside(s), `crowd ${s.x},${s.y}`).toBe(true);
    const all = [...PLAZA_STAGE_SPOTS, ...PLAZA_STAGE_CROWD_SPOTS];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const dist = Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y);
        expect(dist, `${i}-${j}`).toBeGreaterThan(26);
      }
    }
    // 무대 중심은 광장 안
    expect(inside(PLAZA_STAGE_CENTER)).toBe(true);
    // 모든 부지 문 앞·광장 전시 3칸과 너무 가깝지 않다
    const display: Array<[number, number]> = [[1022, 910], [1078, 900], [966, 912]];
    for (const s of PLAZA_STAGE_SPOTS) {
      for (const [dx, dy] of display) expect(Math.hypot(s.x - dx, s.y - dy), `${s.x},${s.y} vs display`).toBeGreaterThan(24);
    }
    // 10개 부지가 모두 광장 밖에서 자기 자리를 지킨다(부지 위치는 그대로)
    expect(Object.keys(PLOT_LAYOUT)).toHaveLength(10);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3.0 ⑥: 스토어 — 건물을 지으면 연작이 시작되고, 날짜 넘김·하루 마무리와 저장이 이어진다', () => {
  async function storeWithSavedGame(data: GameData) {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
    await saveGame(db, data, { expectedRevision: 0 });
    useGame.setState({ data: null, screen: 'title', modal: null, tableauViewId: null, storyQueue: [], eventCelebration: null, growthCelebration: null, homeNight: null });
    const ok = await useGame.getState().continueGame(data.slot.slotId);
    expect(ok).toBe(true);
    return db;
  }

  it('별지기·작곡가 가게를 지으면 그 자리에서 R1 이 시작되고, nextDay 마다 다음 편이 열린다', async () => {
    const base = createFreeVillage(1, '연작 마을', '하늘이', APP, 1000);
    await storeWithSavedGame(base);
    await useGame.getState()._saveNow({ ...useGame.getState().data!, village: { ...useGame.getState().data!.village, coins: 9999 } });
    for (const [plot, job] of [
      ['p10', 'stargazer'],
      ['p7', 'composer'],
    ] as Array<[string, JobId]>) {
      useGame.getState().openBuildShop(plot);
      expect(await useGame.getState().buildShopWithPreset(job, `${JOB_BY_ID[job].name} 가게`)).toBe(true);
      useGame.getState().dismissGrowthCelebration();
    }
    let d = useGame.getState().data!;
    const s = activeSeriesOf(d);
    expect(s).toBeTruthy();
    expect(s!.templateId).toBe('series-luna-concert');
    expect(s!.finaleDay).toBe(4);
    // 다음 날 → 2일차
    await useGame.getState().nextDay();
    d = useGame.getState().data!;
    expect(d.village.day).toBe(2);
    expect(activeSeriesOf(d)!.episode).toBe(2);
    // 저장된 뒤 다시 불러와도 연작·한 컷이 그대로다
    await useGame.getState()._saveNow(null);
    const loaded = await loadGame(getDb(), 1);
    expect(loaded?.village.lifeStories?.series?.length).toBe(1);
    expect(loaded?.village.lifeStories?.series?.[0].episode).toBe(2);
    expect(checkInvariants(d)).toEqual([]);
  });

  it('한 컷 모달 열기/닫기 상태 — openTableau·closeTableau 와 화면 연결', () => {
    useGame.setState({ tableauViewId: null });
    useGame.getState().openTableau('tab-s1-d4-1');
    expect(useGame.getState().tableauViewId).toBe('tab-s1-d4-1');
    useGame.getState().closeTableau();
    expect(useGame.getState().tableauViewId).toBeNull();
    // 진입점: 축하 카드 · 추억첩 · 수첩 · 광장 배너가 모두 한 컷을 연다
    expect(src('src/components/NewsBoardModal.tsx')).toContain("data-testid=\"event-celebration-tableau\"");
    expect(src('src/components/MemoryBook.tsx')).toContain("data-testid=\"memory-tableau-open\"");
    expect(src('src/components/NotebookModal.tsx')).toContain("data-testid=\"story-series-tableau\"");
    expect(src('src/screens/VillageScreen.tsx')).toContain("data-testid=\"plaza-stage-banner\"");
    expect(src('src/App.tsx')).toContain('<TableauScene />');
  });
});
