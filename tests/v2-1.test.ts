import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPOSER_ORDER_POOL,
  FIRST_COMPOSER_ORDER,
  defaultComposerStart,
  evaluateComposerCondition,
  presetMelodyFor,
  type ComposerOrderTemplate,
} from '../src/data/composer';
import type { ComposerWorkPayload, MissionCondition } from '../src/domain/types';
import { artistNextBlockReason, stargazerNextBlockReason } from '../src/domain/v2';
import { TOPPING_BY_ID } from '../src/data/baker';

const ROOT = path.resolve(process.cwd());
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel)).toString('utf-8');

/** 주문 조건 + 기본값으로 시작했을 때 1개라도 미리 체크되는 조건이 있는지 */
function preChecked(tpl: ComposerOrderTemplate): string[] {
  const conds = tpl.conditions as MissionCondition[];
  const start = defaultComposerStart(conds);
  const payload: ComposerWorkPayload = {
    kind: 'composer',
    instrument: start.instrument,
    mood: start.mood,
    notes: [],
    cover: start.cover,
    sticker: start.sticker,
    seal: null,
  };
  return conds.filter((c) => evaluateComposerCondition(c, payload)).map((c) => c.key);
}

describe('v2.1 — 작곡가 1/2 사전 체크 방지 (조건을 피하는 기본값)', () => {
  it('첫 주문(반짝이는 분위기·음표 4개)은 기본값으로 미리 체크되지 않는다', () => {
    expect(preChecked(FIRST_COMPOSER_ORDER)).toEqual([]);
    const s = defaultComposerStart(FIRST_COMPOSER_ORDER.conditions as MissionCondition[]);
    expect(s.mood).not.toBe('sparkly');
  });

  it('모든 주문 템플릿(기본 피아노·포근한 분위기·레코드판·스티커 없음과 겹칠 수 있는 조건 포함)에서 사전 체크 0', () => {
    for (const tpl of COMPOSER_ORDER_POOL) expect(preChecked(tpl), tpl.templateId).toEqual([]);
  });

  it('기본 피아노가 주문 조건과 같으면 다른 악기로 비켜 시작한다', () => {
    const s = defaultComposerStart([{ key: 'instrument', label: '', hint: '', value: 'piano' } as MissionCondition]);
    expect(s.instrument).not.toBe('piano');
    const m = defaultComposerStart([{ key: 'instrument:piano', label: '', hint: '' } as MissionCondition]);
    expect(m.instrument).not.toBe('piano');
    const md = defaultComposerStart([{ key: 'mood', label: '', hint: '', value: 'cozy' } as MissionCondition]);
    expect(md.mood).not.toBe('cozy');
    const cv = defaultComposerStart([{ key: 'cover', label: '', hint: '', value: 'record' } as MissionCondition]);
    expect(cv.cover).not.toBe('record');
  });

  it('조건이 없으면 기본값(피아노·포근한·레코드판·스티커 없음) 그대로 시작한다', () => {
    const s = defaultComposerStart([]);
    expect(s).toEqual({ instrument: 'piano', mood: 'cozy', cover: 'record', sticker: 'none' });
    expect(presetMelodyFor(s.mood).length).toBeGreaterThan(0);
  });

  it('ComposerScreen 이 기본값 대신 defaultComposerStart 결과를 쓴다', () => {
    const src = read('src/screens/ComposerScreen.tsx');
    expect(src).toContain('defaultComposerStart(!isFree && mission ? mission.concreteConditions : [])');
    expect(src).toContain('initialStart.instrument');
    expect(src).toContain('initialStart.mood');
    expect(src).toContain('initialStart.cover');
    expect(src).toContain('initialStart.sticker');
  });
});

describe('v2.1 — 끊긴 안내 문구 정비', () => {
  it('화실 막힘 문장은 완결된 문장', () => {
    expect(artistNextBlockReason('paint', 1, { stencils: 0, unfilled: 0, unmet: 2 })).toBe('스텐실을 하나 놓아 줘');
    expect(artistNextBlockReason('paint', 2, { stencils: 2, unfilled: 1, unmet: 2 })).toBe('스텐실 하나 더 채워 줘');
    expect(artistNextBlockReason('paint', 2, { stencils: 2, unfilled: 3, unmet: 2 })).toBe('스텐실 3개 더 채워 줘');
  });

  it('별지기 막힘 문장은 실제 초점 규칙(초점 다이얼 → 선명도 100%)과 맞는 완결 문장', () => {
    expect(stargazerNextBlockReason(1, { focused: false, edgesLeft: 5, unmet: 2 })).toBe('초점 다이얼을 맞춰 선명하게 해 줘');
    expect(stargazerNextBlockReason(1, { focused: true, edgesLeft: 5, unmet: 2 })).toBeNull();
  });

  it('화실 안내 문장·가게 수 안내·빵집 CTA 문구', () => {
    expect(read('src/screens/ArtistScreen.tsx')).toContain("'눌러 옮기고 크기를 조절해요'");
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain('`열려 있는 ${data.buildings.length}개 가게에서 마음껏 만들어 볼까?`');
    expect(village).not.toContain('열려 있는 4개 가게');
    expect(read('src/screens/InteriorScreen.tsx')).toContain("baker: '케이크 만들기'");
  });
});

describe('v2.1 — 버튼 대비·결과창 잘림·부탁 카드 CSS', () => {
  const css = read('src/styles.css');
  it('마을 입장 버튼 안 이름표 글씨가 버튼 색(크림)을 물려받는다', () => {
    expect(css).toContain('.village-enter-dock .village-enter-yes .village-confirm-text {\n  color: inherit;');
  });
  it('전시 완료(.done) 버튼은 호버·직업 화면 .btn-primary:hover 보다 우선해 밝은 배경+짙은 초록 글씨 유지', () => {
    expect(css).toContain('.result-v13 .result-actions-v13 .result-display-primary.done:hover:not(:disabled) {');
    expect(css).toContain('background: #E3EFE2;');
  });
  it('결과창 미리보기 그림은 스테이지 안에 절대 배치 + contain', () => {
    const idx = css.indexOf('.result-v13 .result-preview .work-img');
    expect(idx).toBeGreaterThan(0);
    const block = css.slice(idx, idx + 360);
    expect(block).toContain('position: absolute;');
    expect(block).toContain('inset: 0;');
    expect(block).toContain('object-fit: contain;');
  });
  it('부탁 카드 문장은 줄 수 제한(-webkit-line-clamp)으로 잘리지 않는다', () => {
    const idx = css.indexOf('.interior-event-line {');
    const block = css.slice(idx, idx + 400);
    expect(block).toContain('display: block;');
    expect(block).toContain('overflow: visible;');
    expect(block).not.toContain('-webkit-line-clamp');
  });
  it('부탁 카드 주요 버튼은 딥 그린 바탕 + 크림 글씨', () => {
    expect(css).toContain('.interior-event-actions .btn.btn-primary {');
    expect(css).toContain('.interior-event-actions .btn.btn-primary:hover:not(:disabled) {');
  });
  it('첫 마을 안내 알약은 좁은 화면에서 플레이어 칩 줄 오른쪽에 붙는다', () => {
    expect(css).toContain('@media (max-width: 1040px)');
    expect(css).toContain('.village-screen-v13 .village-growth.village-empty-goal {\n    left: auto;\n    right: 8px;');
  });
  it('마을 무대는 지도 썸네일 배경 + 로딩 안내를 쓰고, 결과 모달 위에서는 토스트를 아래로 내린다', () => {
    expect(css).toContain("url('/assets/img/village-bg.jpg')");
    expect(css).toContain('.village-loading {');
    expect(css).toContain('.app-root:has([data-testid=result-modal]) .toast {');
    expect(css).toContain('.toast-above-tray {');
  });
});

describe('v2.1 — 주민 부탁 카드 유지·주민 배치·로딩', () => {
  it('부탁 카드는 crewBubbleOn(3.5초)과 분리해 questHere 만으로 보인다', () => {
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain('{questHere && !decorMode && (');
    expect(interior).not.toContain('{questHere && crewBubbleOn');
    // 일반 크루 말풍선 3.5초 규칙은 유지
    expect(interior).toContain('setTimeout(() => setCrewBubbleOn(false), BUBBLE_SHOW_MS)');
  });
  it('가게 크루는 입구(문 앞)에서 옆으로 비켜 서고, 빈 마을 카메라는 p1 이름표가 상단 HUD 아래로 오게 맞춘다', () => {
    const scene = read('src/pixi/VillageScene.tsx');
    expect(scene).toContain('const cx = def ? def.x + 74 : PLAYER_HOME.x + 80 * (i + 1);');
    expect(scene).toContain('const cy = def ? def.y + 62 : PLAYER_HOME.y;');
    expect(scene).toContain('const minCyForBadge = p1BadgeWorldY');
    expect(scene).toContain('const gridFill = (view.vw * 0.92)');
  });
  it('마을 화면은 Pixi 준비 전 로딩 안내를 보여 주고, boot-splash 도 타이틀 배경 썸네일을 쓴다', () => {
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain('data-testid="village-loading"');
    expect(village).toContain('setSceneReady(!!api)');
    expect(read('index.html')).toContain("url('/assets/img/title-bg.jpg')");
  });
});

describe('v2.1 — 제빵사 딸기 크기·토핑 접지·실내 화분 비율', () => {
  it('딸기 토핑은 다른 토핑보다 유난히 크지 않다', () => {
    expect(TOPPING_BY_ID.strawberry.size).toBeLessThan(1);
    expect(TOPPING_BY_ID.strawberry.size).toBeGreaterThan(0.6);
  });
  it('토핑 그림은 바닥을 아이싱에 살짝 묻히고 접지 그림자를 발밑에 그린다', () => {
    const cake = read('src/render/cake.ts');
    // v2.1-fix2 — 고정 오프셋이 아니라 PNG 의 실제 불투명 하단(발)에 그림자 중심을 붙인다
    expect(cake).toContain('function toppingFootFrac(img: HTMLCanvasElement): number {');
    expect(cake).toContain('const footY = drawTop + h * toppingFootFrac(img);');
    expect(cake).toContain('ctx.drawImage(img, -w / 2, drawTop, w, h);');
    // 잘린 조각 윗면은 둥근 사각형·나뉜 폭으로 정리
    expect(cake).toContain('const w = g.rx * 0.78 * scale;');
    expect(cake).toContain('const wedgePath = () => {');
  });
  it('화분·식물 소품은 그리는 크기만 86% 로 줄인다(좌표·히트박스 유지)', () => {
    expect(read('src/pixi/InteriorScene.tsx')).toContain("const visual = item.category === 'plant' ? 0.86 : 1;");
  });
});
