import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TABLETAU_TEMPLATES } from '../src/data/tableaus';
import { composeTableau } from '../src/domain/tableaux';
import {
  TABLEAU_CREW_FEET_OFFSET,
  TABLEAU_TOKEN_FEET_OVERLAP,
  TABLEAU_TOKEN_SCALE,
  tableauTokenBox,
} from '../src/render/tableau';
import type { WorkKind } from '../src/domain/types';

const SCENE_W = 960;
const SCENE_H = 540;
/** 한 컷 주최 안내 친구(토토·미나) 발밑 — renderTableauSceneCanvas 의 hostCanvas 하단 */
const HOST_FEET_Y = SCENE_H * 0.36 + 66;

function src(rel: string): string {
  return String(fs.readFileSync(path.resolve(process.cwd(), rel)));
}
function codeOnly(rel: string): string {
  return src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('v3.0-fix2 ①: 수첩 연작 카드 — 문구와 [한 컷 다시 보기] 버튼 사이 여백', () => {
  it('두 요소가 story-series-actions 한 줄 안에서 간격을 두고 놓인다(문구 → 버튼 순서)', () => {
    const nb = src('src/components/NotebookModal.tsx');
    const start = nb.indexOf('className="story-series-actions"');
    expect(start).toBeGreaterThan(-1);
    const block = nb.slice(start, nb.indexOf('story-series-episodes', start));
    const joinedAt = block.indexOf('data-testid="story-series-joined"');
    const btnAt = block.indexOf('data-testid="story-series-tableau"');
    expect(joinedAt).toBeGreaterThan(-1);
    expect(btnAt).toBeGreaterThan(joinedAt);
    // 예전처럼 문구(p)와 버튼이 인라인 흐름으로 바로 맞닿지 않는다
    expect(nb).not.toMatch(/story-series-joined[\s\S]{0,400}?<\/p>\s*\{series\.tableauId/);
  });

  it('스타일 — flex-wrap: wrap + 넉넉한 gap(≥10px) · align-items: center · 버튼 높이/패딩 균형', () => {
    const css = src('src/styles.css');
    const i = css.indexOf('.story-series-actions {');
    expect(i).toBeGreaterThan(-1);
    const block = css.slice(i, css.indexOf('}', i) + 1);
    expect(block).toContain('display: flex');
    expect(block).toContain('flex-wrap: wrap');
    expect(block).toContain('align-items: center');
    const gapM = block.match(/gap:\s*(\d+)px\s+(\d+)px/);
    expect(gapM).not.toBeNull();
    expect(Number(gapM![1])).toBeGreaterThanOrEqual(8); // 줄이 바뀔 때 세로 간격
    expect(Number(gapM![2])).toBeGreaterThanOrEqual(10); // 나란할 때 가로 간격
    const j = css.indexOf('.story-series-tableau-btn {');
    const btn = css.slice(j, css.indexOf('}', j) + 1);
    expect(btn).not.toContain('margin-top');
    expect(btn).toContain('min-height: 30px');
    expect(btn).toContain('padding: 5px 13px');
    expect(btn).toContain('white-space: nowrap');
  });
});

describe('v3.0-fix2 ②: 한 컷 대체 토큰 스티커 — 위치·크기·톤', () => {
  it('실작품보다 작게(0.62배) · 크루 발밑에 살짝만 걸치도록 낮춘다', () => {
    expect(TABLEAU_TOKEN_SCALE).toBeLessThan(0.7);
    expect(TABLEAU_TOKEN_SCALE).toBeGreaterThan(0.5);
    expect(TABLEAU_CREW_FEET_OFFSET).toBe(26);
    expect(TABLEAU_TOKEN_FEET_OVERLAP).toBeLessThan(12);
  });

  it('1가게 참여(R2 토토의 생일 파티 · 빵집) — 빵 배지가 토토·제빵사 몸통을 가리지 않고 테이블 위에 놓인다', () => {
    const composed = composeTableau('tableau-toto-birthday', [{ jobId: 'baker', caption: '' }]);
    expect(composed.items).toHaveLength(1);
    const it0 = composed.items[0];
    const box = tableauTokenBox(it0);
    const workSize = 168 * it0.scale;
    const crewTop = box.feetY - 150 * Math.min(1.15, it0.scale);
    const bodyLine = crewTop + (box.feetY - crewTop) * 0.6;
    expect(box.size).toBeCloseTo(workSize * 0.62, 5);
    expect(box.size).toBeLessThan(workSize * 0.7);
    // 토토(주최) 발밑보다 아래 — 토토를 전혀 가리지 않는다
    expect(box.top).toBeGreaterThan(HOST_FEET_Y);
    // 제빵사 크루는 몸통 위쪽 60%를 가리지 않고 신발 끝에만 살짝 걸친다
    expect(box.top).toBeGreaterThan(bodyLine);
    expect(box.top).toBeGreaterThanOrEqual(box.feetY - 8 * it0.scale - 0.01);
    // 장면 안에 들어온다
    expect(box.top).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThan(SCENE_H);
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.size).toBeLessThan(SCENE_W);
    // 예전(실작품 크기·중앙 cy+8·scale)보다 아래(+80px 이상)에 있고 더 작다
    const oldTop = box.cy + 8 * it0.scale - workSize / 2;
    expect(box.top).toBeGreaterThan(oldTop + 70);
  });

  it('여러 가게 참여(R1 별빛 음악회 3곳) — ♪ 배지가 크루 몸통을 가리지 않고 무대 앞에 놓인다', () => {
    const composed = composeTableau('tableau-luna-concert', [{ jobId: 'stargazer', caption: '' }, { jobId: 'composer', caption: '' }, { jobId: 'baker', caption: '' }]);
    const itC = composed.items.find((x) => x.participant.jobId === 'composer')!;
    const box = tableauTokenBox(itC);
    const crewTop = box.feetY - 150 * Math.min(1.15, itC.scale);
    const bodyLine = crewTop + (box.feetY - crewTop) * 0.6;
    expect(box.top).toBeGreaterThan(HOST_FEET_Y);
    expect(box.top).toBeGreaterThan(bodyLine);
    expect(box.bottom).toBeLessThan(SCENE_H);
  });

  it('모든 템플릿 × 모든 직업 자리에서 배지가 장면 밖으로 나가거나 크루 몸통을 덮지 않는다', () => {
    for (const tpl of Object.values(TABLETAU_TEMPLATES)) {
      const jobs = Object.keys(tpl.anchors) as WorkKind[];
      for (const jobId of jobs) {
        // 1가게 참여
        const one = composeTableau(tpl.templateId, [{ jobId, caption: '' }]);
        const b1 = tableauTokenBox(one.items[0]);
        expect(b1.top, `${tpl.templateId} ${jobId} single top`).toBeGreaterThan(0);
        expect(b1.bottom, `${tpl.templateId} ${jobId} single bottom`).toBeLessThan(SCENE_H - 4);
        // 여러 가게 참여(자리·배율 그대로)
        const many = composeTableau(
          tpl.templateId,
          jobs.map((j) => ({ jobId: j, caption: '' })),
        );
        for (const it of many.items) {
          const b = tableauTokenBox(it);
          const crewTop = b.feetY - 150 * Math.min(1.15, it.scale);
          const bodyLine = crewTop + (b.feetY - crewTop) * 0.6;
          expect(b.top, `${tpl.templateId} ${it.participant.jobId} many top`).toBeGreaterThan(bodyLine);
          expect(b.bottom, `${tpl.templateId} ${it.participant.jobId} many bottom`).toBeLessThan(SCENE_H - 4);
          expect(b.x, `${tpl.templateId} ${it.participant.jobId} many x`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('스티커 톤 — 따뜻한 크림 외곽 · 둥근 테두리 · 하이라이트 · 부드러운 접지 그림자, 실작품보다 작게 그린다', () => {
    const render = codeOnly('src/render/tableau.ts');
    // 크림 외곽(#FFFDF6→#FFF6E6→#F7E7CC) + 크림 테두리
    expect(render).toContain('#FFFDF6');
    expect(render).toContain('#FFF6E6');
    expect(render).toContain('#F7E7CC');
    expect(render).toContain('rgba(205,168,114,0.78)');
    // 하이라이트(윗면 광택)
    expect(render).toContain('rgba(255,255,255,0.5)');
    // 부드러운 접지 그림자(dropEllipse) — 스티커 캔버스 안에 품는다
    expect(render).toContain("dropEllipse(ctx, 80, hasTitle ? 141 : 135, 52, 11, 0.34, '94, 62, 42')");
    // 배치: 실작품은 기존 그대로, 토큰은 tableauTokenBox 로 작게·낮게
    expect(render).toContain('const box = tableauTokenBox(item)');
    expect(render).toContain('ctx.drawImage(makeTableauTokenCard(p), box.x, box.top, box.size, box.size)');
    // 기존 금지 규칙(빈 슬롯 0 · 점선 없음)은 그대로
    for (const bad of ['비어 있어', 'dashed', '점선', 'emptySlot']) {
      expect(render).not.toContain(bad);
    }
  });

  it('한 컷 모달이 대체 토큰 수를 data-token-count 로 남긴다(검증용)', () => {
    const scene = src('src/components/TableauScene.tsx');
    expect(scene).toContain('const tokenCount = composed.items.filter((it) => !workCanvasOf(it.participant)).length;');
    expect(scene).toContain('data-token-count={tokenCount}');
    expect(scene).toContain('data-empty-slots="0"');
  });
});
