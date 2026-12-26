import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  WATER_FOOT_MARGIN,
  isWaterAt,
  isWalkablePoint,
  planWalk,
  buildObstacles,
  BRIDGE_RECT,
} from '../src/domain/villageTerrain';
import { composerCellRect, composerGridFor, WIDE_GRID } from '../src/screens/ComposerScreen';

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p)).toString('utf8');

describe('라운드9 — 저장 안정성 · 첫 가게 판정 · 빈 마을 안내', () => {
  it('저장 P0: expectedSlotState(villageInstanceId·revision) 검증과 첫 가게 판정(homeJobIdOf) 이 소스에 반영돼 있다', () => {
    const repo = read('src/db/repository.ts');
    const store = read('src/store/gameStore.ts');
    const firstJob = read('src/domain/firstJob.ts');
    expect(repo).toContain('expectedSlotState');
    expect(repo).toContain('villageInstanceId');
    expect(store).toContain('baseRevision');
    expect(store).toContain('instanceId');
    expect(store).toContain('expectedVillageId');
    // 무직 주인공: 건물 0번이 아니라 7개 직업 순서(unlockedJobs)로 첫 가게를 판정
    expect(firstJob).toContain("data.village.unlockedJobs?.find((id) => data.buildings?.some((b) => b.jobId === id))");
  });

  it('빈 마을: 상단 목표 "빈터를 눌러 첫 가게를 지어 봐!" · 오늘 모달 "첫 가게 무료로 열기" · 구형 4가게 안내', () => {
    const village = read('src/screens/VillageScreen.tsx');
    const modals = read('src/components/Modals.tsx');
    expect(village).toContain('빈터를 눌러 첫 가게를 지어 봐!');
    expect(village).toContain('data-empty="true"');
    expect(village).not.toContain("'빈터를 눌러 첫 가게를 지어 봐!' :");
    expect(village).toContain('legacy-village-notice');
    expect(village).toContain('새 슬롯에서 새 마을 시작');
    expect(modals).toContain('첫 가게 무료로 열기');
    expect(modals).toContain('today-open-first-shop');
  });

  it('타이틀: 7개 가게·7개 직업 문구로 수정(구버전 4개 문구 없음)', () => {
    const title = read('src/screens/TitleScreen.tsx');
    expect(title).toContain('7개 가게');
    expect(title).toContain('7개 직업 체험');
    expect(title).not.toContain('4개 가게');
    expect(title).not.toContain('4개 직업');
  });
});

describe('라운드9 — 모바일 창작·결과 화면', () => {
  it('결과 모달 저장 버튼은 스크롤 영역(result-scroll) 밖 하단 고정(result-footer)에 있다', () => {
    const modal = read('src/components/WorkResultModal.tsx');
    const css = read('src/styles.css');
    expect(modal).toContain('className="result-scroll"');
    expect(modal).toContain('data-testid="result-footer"');
    const scrollClose = modal.indexOf('</div>\n      </div>\n      {!saved &&');
    const saveIdx = modal.indexOf('data-testid="save-work-btn"');
    const scrollIdx = modal.indexOf('className="result-scroll"');
    expect(scrollIdx).toBeGreaterThan(-1);
    expect(saveIdx).toBeGreaterThan(scrollIdx);
    expect(scrollClose).toBeGreaterThan(-1);
    expect(modal.indexOf('data-testid="result-footer"')).toBeLessThan(saveIdx);
    expect(css).toContain('.result-card .result-scroll');
    expect(css).toContain('.result-card .result-footer');
    expect(css).toContain('overflow: hidden;');
  });

  it('작곡가 음표 칸: 1~2단계는 넓은 그리드(WIDE_GRID)로 확대 — 칸 하나가 12×8 기준 기존보다 확실히 크다', () => {
    expect(composerGridFor(2)).toBe(WIDE_GRID);
    expect(composerGridFor(3)).not.toBe(WIDE_GRID);
    const wide = composerCellRect(0, 0, composerGridFor(2));
    const narrow = composerCellRect(0, 0, composerGridFor(3));
    expect(wide.w).toBeGreaterThan(narrow.w * 1.45);
    expect(wide.h).toBeGreaterThan(narrow.h * 1.05);
    // 667×320 화면(캔버스 폭 ~310px)에서도 칸 폭 ≥ 20px
    expect((wide.w * 310) / 1000).toBeGreaterThanOrEqual(20);
  });

  it('화실·음악실 모바일 가로: 주문 패널은 띄운 카드, 도구판은 얇은 띠, 안내 배지는 무대 옆 여백으로', () => {
    const css = read('src/styles.css');
    expect(css).toContain('.artist-screen .order-panel,\n  .composer-screen .order-panel {');
    expect(css).toContain('max-height: 84px;');
    expect(css).toContain('.artist-screen .fashion-tool-badge,\n  .composer-screen .fashion-tool-badge {');
  });
});

describe('라운드9 — 퀘스트 수락·보고 흐름과 실내 담당 크루', () => {
  it('villageEvents: available → active → ready_to_report → done 상태와 1작품 1부탁 진행', () => {
    const ev = read('src/domain/villageEvents.ts');
    expect(read('src/domain/types.ts')).toContain("VillageEventStatus = 'available' | 'active' | 'ready_to_report' | 'done' | 'skipped'");
    for (const st of ["'available'", "'active'", "'ready_to_report'", "'done'"]) expect(ev).toContain(st);
    expect(ev).toContain('export function acceptEventQuest');
    expect(ev).toContain('export function reportEventQuest');
    expect(ev).toContain('export function interiorQuestForJob');
    expect(ev).toContain('export function eventBadgesOf');
    // advanceEventsForWork 는 보상/completions 를 reportEventQuest 때 넘기고 readyEventId 로 보고 대기를 알린다
    expect(ev).toContain('readyEventId');
    expect(ev).toMatch(/readyToReport \? \{ readyEventId: target\.eventId \}/);
    expect(ev).toContain('...(res.readyToReport ? { readyEventId: target.eventId } : {})');
  });

  it('마을: 느낌표(!) 노란 말풍선·체크(✓) 초록 말풍선 마커, 건물 탭 → 문 앞까지 걷기 → 가벼운 확인 바, 순간이동 제거', () => {
    const scene = read('src/pixi/VillageScene.tsx');
    const village = read('src/screens/VillageScreen.tsx');
    const news = read('src/components/NewsBoardModal.tsx');
    expect(scene).toContain('makeQuestMarkerCanvas');
    expect(scene).toContain('startWalkToBuilding');
    expect(scene).toContain('startWalkToPlot');
    expect(scene).toContain('stopPlayerWalk');
    expect(scene).toContain('onConfirmCancel');
    expect(scene).toContain("kind: 'building'");
    expect(scene).toContain('shopHitRectOf');
    expect(village).toContain('data-testid="village-enter-confirm"');
    expect(village).toContain('조금 더 볼래요');
    expect(village).toContain('spawnJobId={lastExitJobId}');
    expect(village).toContain('onArrivePlot');
    expect(news).toContain('내 퀘스트 수첩');
    expect(news).toContain('acceptedQuestsOf');
    expect(news).not.toContain('event-go-btn-');
  });

  it('실내: 담당 크루(crew)와 말풍선·수락/보고 버튼, 나가기 가벼운 확인 바', () => {
    const screen = read('src/screens/InteriorScreen.tsx');
    const scene = read('src/pixi/InteriorScene.tsx');
    expect(scene).toContain('crewOfShop');
    expect(scene).toContain('crewBubble');
    expect(scene).toContain('onCrewTap');
    expect(scene).toContain('getCrewClientPoint');
    expect(screen).toContain('interior-quest-accept-btn');
    expect(screen).toContain('interior-quest-report-btn');
    expect(screen).toContain('interior-confirm-bar');
    expect(screen).toContain('마을로 나갈까요?');
    expect(screen).toContain('acceptQuest(');
    expect(screen).toContain('reportQuest(');
  });
});

describe('라운드9 — 지형·히트박스·시각 보정', () => {
  it('물가 발 너비(WATER_FOOT_MARGIN): 다리 아래 물가(1337,969)는 물로 막고, 물가 바깥(1295,969)은 걸을 수 있다', () => {
    expect(WATER_FOOT_MARGIN).toBeGreaterThanOrEqual(14);
    expect(isWaterAt(1337, 969)).toBe(true);
    expect(isWaterAt(1295, 969)).toBe(false);
    const obstacles = buildObstacles([]);
    const plan = planWalk({ x: 600, y: 900 }, { x: 1337, y: 969 }, obstacles);
    expect(plan.path.length).toBeGreaterThan(0);
    const end = plan.path[plan.path.length - 1];
    expect(isWaterAt(end.x, end.y)).toBe(false);
    expect(isWaterAt(end.x - 8, end.y) || isWaterAt(end.x + 8, end.y)).toBe(false);
    // 다리 통과 경로는 계속 유효
    const crossing = planWalk({ x: 600, y: 900 }, { x: 1770, y: 900 }, obstacles);
    expect(crossing.path.length).toBeGreaterThanOrEqual(2);
    expect(crossing.path.every((p) => isWalkablePoint(p.x, p.y, obstacles) || (p.x >= BRIDGE_RECT.x0 && p.x <= BRIDGE_RECT.x1 && p.y >= BRIDGE_RECT.y0 && p.y <= BRIDGE_RECT.y1))).toBe(true);
  });

  it('반짝 부티크 히트박스 축소 · 이름표 유지(hysteresis) · SW 첫 로드 스플래시 · 부팅 배경', () => {
    const scene = read('src/pixi/VillageScene.tsx');
    expect(scene).toContain("if (jobId === 'fashion') return { halfW: 108, top: 256, foot: 6 };");
    expect(scene).toContain('tagChoice');
    const html = read('index.html');
    expect(html).toContain('boot-splash');
    expect(html).toContain('마을을 준비하고 있어요');
  });
});
