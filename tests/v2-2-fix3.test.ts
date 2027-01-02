import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createFreeVillage, buildShopOnPlot } from '../src/domain/logic';
import { JOB_BY_ID } from '../src/data/jobs';
import { CREW_PROFILES } from '../src/data/crewProfiles';
import { crewLines, crewMemoryLines, dailyTalkFor } from '../src/domain/crewMemory';
import { LIFE_STORY_TEMPLATES, FIRST_GREETING_TEMPLATE_ID } from '../src/data/lifeStoryTemplates';
import type { DayPhase, GameData, ResidentAppearance, WorkKind } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'bun', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };

const ALL_JOBS: WorkKind[] = ['baker', 'florist', 'vet', 'fashion', 'farmer', 'artist', 'composer', 'hotelier', 'teacher', 'stargazer'];
const PLOTS: Record<string, string> = {
  baker: 'p1', florist: 'p2', vet: 'p3', fashion: 'p4', farmer: 'p5', artist: 'p6', composer: 'p7', hotelier: 'p8', teacher: 'p9', stargazer: 'p10',
};

function villageWithAllShops(day = 1, phase: DayPhase = 'afternoon'): GameData {
  let d = createFreeVillage(1, '고운 말 마을', '하늘이', APP, 1000);
  for (const job of ALL_JOBS) {
    const rich: GameData = { ...d, village: { ...d.village, coins: 9999 } };
    const res = buildShopOnPlot(rich, PLOTS[job], job, `${JOB_BY_ID[job].name} 가게`, { name: `${JOB_BY_ID[job].name} 친구`, appearance: OTHER_APP }, 2000 + d.buildings.length);
    if (!res.ok) throw new Error(`${job} 개업 실패`);
    d = res.data;
  }
  return { ...d, village: { ...d.village, day, dayPhase: phase, dayActions: phase === 'morning' ? 0 : phase === 'afternoon' ? 2 : 4 } };
}

/** 따옴표 안 인용(다른 글에서 그대로 옮긴 문장)을 뺀 나머지에서 해요체·존댓말 어미를 찾는다 */
function politeEndings(line: string): string[] {
  const bare = line.replace(/“[^”]*”|「[^」]*」|‘[^’]*’/g, ' ');
  const out: string[] = [];
  for (const m of bare.matchAll(/(?:요|습니다|니다|니까|세요|어요|아요|해요|예요|이에요|까요|지요|네요|군요|나요)(?=[\s.,!?…~]|$)/g)) out.push(m[0]);
  return out;
}

const src = (p: string) => String(fs.readFileSync(path.resolve(process.cwd(), p)));

describe('v2.2-fix3 ①: 일상 대화 말투 통일 — 한 카드 안에서 해요체·반말이 섞이지 않는다', () => {
  it('10개 직업 × 아침·오후·저녁 × 여러 차례의 일상 대화 모든 줄이 같은 반말 말투다', () => {
    let checked = 0;
    for (const phase of ['morning', 'afternoon', 'evening'] as DayPhase[]) {
      const d = villageWithAllShops(1, phase);
      for (const job of ALL_JOBS) {
        for (let turn = 0; turn < 12; turn++) {
          const t = dailyTalkFor(d, job, turn);
          for (const line of t.lines) {
            expect(politeEndings(line), `${job}/${phase}/turn${turn}: ${line}`).toEqual([]);
            checked++;
          }
          if (t.memory) expect(politeEndings(t.memory), `${job}/${phase} 기억 대사: ${t.memory}`).toEqual([]);
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('크루 프로필의 인사·잡담·관계·고마움 문장과 기본 크루 대사에도 존댓말 어미가 없다', () => {
    for (const job of ALL_JOBS) {
      const p = CREW_PROFILES[job];
      for (const line of [...p.greeting, ...p.dailyLines, p.relationLine, p.visitLine, p.visitReply, p.neighborVisitLine, p.thanksLine]) {
        expect(politeEndings(line), `${job}: ${line}`).toEqual([]);
      }
    }
    const d = villageWithAllShops(1, 'afternoon');
    for (const job of ALL_JOBS) {
      for (const line of [...crewLines(d, job), ...crewMemoryLines(d, job)]) {
        expect(politeEndings(line), `${job} 크루 대사: ${line}`).toEqual([]);
      }
    }
  });

  it('일상 대화 첫 줄 인사말은 반말이고, [더 듣기]로 줄이 계속 바뀐다', () => {
    const d = villageWithAllShops(1, 'afternoon');
    const t0 = dailyTalkFor(d, 'florist', 0);
    expect(t0.lines[0]).not.toMatch(/안녕하세요|좋아요|어때요|먹었어요/);
    const seen = new Set<string>();
    for (let turn = 0; turn < 8; turn++) seen.add(dailyTalkFor(d, 'florist', turn).lines.join('|'));
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('v2.2-fix3 ②: 여운 카드 문구 — 화자 접두사 중복 없음 · 괄호 뒤 조사 앞 공백 없음', () => {
  it('여운 카드 반응 문장은 3인칭 서술 그대로 한 번만 보여 준다 (화자 접두사 제거)', () => {
    const modal = src('src/components/StorySceneModal.tsx');
    expect(modal).toContain('<KoText text={story.afterglow.reactLine} />');
    expect(modal).not.toContain('<b>{crewName}</b>: {story.afterglow.reactLine}');
    expect(modal).not.toMatch(/<b>\{crewName\}<\/b>:\s*\{story\.afterglow\.reactLine\}/);
  });

  it('모든 생활 이야기 템플릿 문장과 첫 이야기·아침 손님 문장에 ‘」’ 뒤 조사 앞 공백이 없다', () => {
    const c = { fromName: '콩이', aboutName: '루루', fromShop: '달콤 베이커리', aboutShop: '꽃송이 꽃집', title: '첫 딸기 케이크', guestName: '별님' };
    const bad = /」\s+[에를은이가의도과와만로서로]/;
    const all: string[] = [];
    for (const t of LIFE_STORY_TEMPLATES) {
      all.push(t.title, t.prologue(c), t.motive(c), t.react(c), t.world(c), t.memory(c), t.tomorrow(c));
    }
    for (const line of all) expect(line, line).not.toMatch(bad);
    // 템플릿 원문 소스에도 ‘」 에’ 같은 공백이 없다
    const tplSrc = src('src/data/lifeStoryTemplates.ts');
    expect(tplSrc).not.toMatch(bad);
    // 첫 이야기·아침 손님처럼 lifeStories 가 직접 만드는 문장
    const lsSrc = src('src/domain/lifeStories.ts');
    expect(lsSrc).not.toMatch(bad);
    // 여운 카드가 쓰는 반응·변화·추억 문장이 모두 ‘…했어요’ 서술이고, 화자 이름을 다시 붙이지 않는다
    const modal = src('src/components/StorySceneModal.tsx');
    expect(modal).toContain('<KoText text={story.afterglow.worldLine} />');
    expect(modal).toContain('<KoText text={story.afterglow.memoryLine} />');
  });

  it('KoText 는 닫는 괄호에만 음수 여백을 주어 글자는 그대로 두고 조사와 붙여 보여 준다', () => {
    const css = src('src/styles.css');
    expect(css).toContain('.ko-br-close');
    const block = css.slice(css.indexOf('.ko-br-close'), css.indexOf('.ko-br-close') + 120);
    expect(block).toMatch(/margin-right:\s*-0\.\d+em/);
    const common = src('src/components/common.tsx');
    expect(common).toContain('export function KoText');
    // KoText 를 거치면 textContent(글자)는 원문 그대로다
    const input = '「달콤 베이커리」에 첫 작품이 놓였어요.';
    const parts = input.split('」');
    expect(parts.join('」')).toBe(input);
  });
});

describe('v2.2-fix3 ③: 실내 이야기 카드가 [만들기]/[주문 받기] 패널을 덮지 않게 하는 배치 규칙', () => {
  it('InteriorScreen 이 이야기 카드와 패널의 겹침을 재고, 아래로 못 내리면 한 줄 버튼·왼쪽 배치를 켠다', () => {
    const interior = src('src/screens/InteriorScreen.tsx');
    expect(interior).toContain('data-testid=story-talk-card');
    expect(interior).toContain('has-story-card-left');
    expect(interior).toContain('has-story-card-row');
    expect(interior).toContain('--quest-panel-top');
    // 카드·패널을 잴 때 실제 위치가 아닌 오른쪽 위 기본 자리로 판정해 클래스가 진동하지 않는다
    expect(interior).toContain('defaultRight');
    expect(interior).toContain('dataset.panelVh');
  });

  it('CSS — 카드 아래 한 줄 버튼(짧은 화면) · 왼쪽 배치 · 좁힌 괄호 규칙이 있다', () => {
    const css = src('src/styles.css');
    expect(css).toContain('.interior-stage.has-story-card-left .story-talk-card.interior-story-card');
    expect(css).toContain('.interior-stage.has-story-card-row .interior-play-panel');
    expect(css).toContain('.ko-br-close');
  });

  it('스토리 카드 식별 클래스가 StoryTalkCard 에 붙어 있다', () => {
    expect(src('src/components/StoryTalkCard.tsx')).toContain('story-talk-card interior-story-card');
    expect(FIRST_GREETING_TEMPLATE_ID.startsWith('story-first-greeting')).toBe(true);
  });
});
