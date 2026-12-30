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
import { placeCrewBubble } from '../src/domain/crewBubble';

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

  it('타이틀: 10개 가게·10개 직업 문구를 GROWABLE_JOBS에서 세어 보여 준다(구버전 4개·7개 고정 문구 없음)', () => {
    const title = read('src/screens/TitleScreen.tsx');
    // 라운드13 — 고정 숫자 대신 실제 열린 직업 목록에서 세어 10개 기준으로 표시
    expect(title).toContain('const jobCount = GROWABLE_JOBS.length');
    expect(title).toContain('{jobCount}개 가게');
    expect(title).toContain('{jobCount}개 직업 체험');
    expect(title).not.toContain('7개 가게');
    expect(title).not.toContain('7개 직업');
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
  it('물가 발 너비(WATER_FOOT_MARGIN): 다리 아래 물가(2150,1000)는 물로 막고, 물가 바깥(2100,1000)은 걸을 수 있다', () => {
    expect(WATER_FOOT_MARGIN).toBeGreaterThanOrEqual(14);
    // 라운드13 2단계(안 B): 새 배경 물줄기(중심 2212,1000 · 반지름 55) 기준 — 발 너비만큼 물가가 넓어진다
    expect(isWaterAt(2150, 1000)).toBe(true);
    expect(isWaterAt(2100, 1000)).toBe(false);
    const obstacles = buildObstacles([]);
    const plan = planWalk({ x: 1005, y: 905 }, { x: 2150, y: 1000 }, obstacles);
    expect(plan.path.length).toBeGreaterThan(0);
    const end = plan.path[plan.path.length - 1];
    expect(isWaterAt(end.x, end.y)).toBe(false);
    expect(isWaterAt(end.x - 8, end.y) || isWaterAt(end.x + 8, end.y)).toBe(false);
    // 다리 통과 경로는 계속 유효
    const crossing = planWalk({ x: 1005, y: 905 }, { x: 2700, y: 900 }, obstacles);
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


describe('라운드9 마무리 — 누끼 · 시든 잎 · 배지 겹침', () => {
  // 실제 화면(Playwright)에서 잰 무대 기준 좌표: 크루 몸·상단 HUD(도구 막대·목표 배지·퀘스트 배너·안내·줌)·말풍선 143×70
  const CASES = [
    {
      key: '667x320', vw: 511, vh: 274, body: { left: 157, top: 86, width: 38, height: 53 }, sx: 176, tailY: 81,
      avoid: [
        { left: 10, top: 10, width: 271, height: 34, name: 'tools' },
        { left: 8, top: 48, width: 273, height: 34, name: 'goal' },
        { left: 255, top: 88, width: 250, height: 87, name: 'banner' },
        { left: 140, top: 220, width: 363, height: 46, name: 'hint' },
        { left: 8, top: 226, width: 124, height: 40, name: 'zoom' },
      ],
    },
    {
      key: '740x360', vw: 584, vh: 314, body: { left: 179, top: 99, width: 43, height: 60 }, sx: 200.5, tailY: 94,
      avoid: [
        { left: 10, top: 10, width: 271, height: 34, name: 'tools' },
        { left: 8, top: 48, width: 273, height: 34, name: 'goal' },
        { left: 296, top: 6, width: 280, height: 89, name: 'banner' },
        { left: 140, top: 260, width: 436, height: 46, name: 'hint' },
        { left: 8, top: 266, width: 124, height: 40, name: 'zoom' },
      ],
    },
    {
      key: '912x440', vw: 756, vh: 394, body: { left: 236, top: 124, width: 54, height: 76 }, sx: 263, tailY: 119,
      avoid: [
        { left: 10, top: 10, width: 271, height: 34, name: 'tools' },
        { left: 8, top: 48, width: 273, height: 34, name: 'goal' },
        { left: 418, top: 6, width: 330, height: 91, name: 'banner' },
        { left: 140, top: 340, width: 608, height: 46, name: 'hint' },
        { left: 8, top: 346, width: 124, height: 40, name: 'zoom' },
      ],
    },
    {
      key: '1280x800', vw: 1030, vh: 746, body: { left: 276, top: 249, width: 91, height: 129 }, sx: 321.5, tailY: 244,
      avoid: [
        { left: 10, top: 10, width: 271, height: 34, name: 'tools' },
        { left: 10, top: 54, width: 277, height: 36, name: 'goal' },
        { left: 692, top: 6, width: 330, height: 95, name: 'banner' },
        { left: 152, top: 700, width: 870, height: 36, name: 'hint' },
        { left: 10, top: 690, width: 145, height: 46, name: 'zoom' },
      ],
    },
  ];
  const W = 143;
  const H = 70;
  const ov = (a: { left: number; top: number }, b: { left: number; top: number; width: number; height: number }) =>
    !(a.left + W <= b.left || a.left >= b.left + b.width || a.top + H <= b.top || a.top >= b.top + b.height);

  it('placeCrewBubble: 4개 해상도에서 크루 말풍선이 목표 배지·도구 막대·퀘스트 배너·안내·크루 몸과 겹치지 않고 무대 안에 남는다', () => {
    for (const c of CASES) {
      const pos = placeCrewBubble(c.sx, c.tailY, c.body, c.vw, c.vh, W, H, c.avoid);
      expect(pos, c.key).not.toBeNull();
      if (!pos) continue;
      // 무대 밖으로 나가지 않는다
      expect(pos.left, c.key).toBeGreaterThanOrEqual(4);
      expect(pos.top, c.key).toBeGreaterThanOrEqual(4);
      expect(pos.left + W, c.key).toBeLessThanOrEqual(c.vw - 4);
      expect(pos.top + H, c.key).toBeLessThanOrEqual(c.vh - 4);
      // 어떤 HUD·크루 몸과도 겹치지 않는다 (목표 배지 포함)
      for (const o of c.avoid) expect(ov(pos, o), `${c.key} vs ${o.name}`).toBe(false);
      expect(ov(pos, c.body), `${c.key} vs crew body`).toBe(false);
    }
  });

  it('placeCrewBubble: 넓은 화면(1280×800)에서는 크루 머리 위 기본 자리를 그대로 쓴다', () => {
    const c = CASES[3];
    const pos = placeCrewBubble(c.sx, c.tailY, c.body, c.vw, c.vh, W, H, c.avoid);
    expect(pos).not.toBeNull();
    if (!pos) return;
    expect(pos.top + H).toBeLessThanOrEqual(c.body.top);
    expect(Math.round(pos.left + W / 2)).toBe(Math.round(c.sx));
  });

  it('마을 상단 안내 배너: 1100px 아래에서는 칩·꾸미기 버튼·성장 배지 줄 아래(왼쪽 정렬)로 내려 겹치지 않는다', () => {
    const css = read('src/styles.css');
    const m = css.match(/@media \(max-width: 1099px\) \{\s*\.village-hint-wrap \{([^}]*)\}/g) ?? [];
    const tail = css.slice(css.indexOf('라운드9 마무리: 1100px 아래에서는 안내 문구를'));
    const block = tail.slice(tail.indexOf('.village-hint-wrap {'), tail.indexOf('}', tail.indexOf('.village-hint-wrap {')));
    expect(block).toContain('left: 10px;');
    expect(block).toContain('top: 82px;');
    expect(block).toContain('right: auto;');
    expect(block).toContain('bottom: auto;');
    expect(block).toContain('transform: none;');
    expect(m.length).toBeGreaterThanOrEqual(1);
    // 839px 아래에서도 꾸미기 글자만 숨기고 배너 위치 규칙은 1099px 규칙을 그대로 쓴다
    expect(css).toContain('@media (max-width: 839px) {\n  .village-player-edit-label {\n    display: none;\n  }\n}');
  });

  it('동물병원 누끼: 고양이 보리·토끼 루루·강아지 콩이의 발밑 잔여물을 다각형으로 잘라 내는 보정 스크립트가 있다', () => {
    const py = read('scripts/round9_polish_assets.py');
    expect(py).toContain('rel = f"vet/animal-{name}.png"');
    expect(py).toContain('BOTTOM_POLYS');
    expect(py).toContain('"cat"');
    expect(py).toContain('"rabbit"');
    expect(py).toContain('defringe_and_feather');
    expect(py).toContain('drop_specks');
    // 세 동물 에셋 모두 정리 대상
    expect(py).toContain('for name in ("cat", "rabbit", "dog")');
  });
});
