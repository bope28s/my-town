import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import {
  FIRST_VET_ORDER,
  VET_GRIND_MAX,
  VET_HEAT_BY_ID,
  VET_INGREDIENTS,
  VET_ORDER_POOL,
  buildVetOutcome,
  deriveForm,
  evaluateVetOrder,
  recipeKeyOf,
  summarizeFormula,
  validateVetConditions,
  vetPatientOf,
} from '../src/data/vet';
import {
  applyFreeWork,
  applyMissionCompletion,
  buildBackup,
  createInitialGame,
  parseBackupText,
  sanitizeVetPayload,
  validateConditionsForJob,
  evaluateConditionsForJob,
} from '../src/domain/logic';
import { workTokenOf } from '../src/domain/villageMemory';
import { SCHEMA_VERSION, type ResidentAppearance, type VetFormula, type VetWorkPayload } from '../src/domain/types';
import { makeTestDb } from '../src/db/db';
import { listSlotSummaries, loadGame, saveGame } from '../src/db/repository';
import { makeJobMissionFromTemplate } from '../src/domain/logic';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };

const formula = (over: Partial<VetFormula> = {}): VetFormula => ({
  ingredients: ['ginseng', 'ginger', 'bellflower'],
  main: 'ginseng',
  grind: 2,
  heat: 'mid',
  ...over,
});

const dogPayload = (over: Partial<VetWorkPayload> = {}): VetWorkPayload => ({
  ...buildVetOutcome('dog', ['tired', 'tummy', 'throat'], formula()),
  card: 'heart',
  ...over,
});

describe('2차 개편: 몽글 약국 · 맞춤 영양제 실험실 — 조합 엔진', () => {
  it('재료·주 재료·빻기·가열이 매번 다른 이름·형태·색을 만든다', () => {
    const a = summarizeFormula(formula({ ingredients: ['ginseng', 'honey'], main: 'ginseng', heat: 'mid' }), ['tired']);
    const b = summarizeFormula(formula({ ingredients: ['chamomile', 'lavender'], main: 'chamomile', heat: 'high', grind: 3 }), ['sleep']);
    const c = summarizeFormula(formula({ ingredients: ['blueberry', 'flax'], main: 'blueberry', grind: 3, heat: 'none' }), ['fur']);
    expect(a.form).toBe('syrup');
    expect(b.form).toBe('jelly');
    expect(c.form).toBe('pill');
    expect(new Set([a.name, b.name, c.name]).size).toBe(3);
    expect(new Set([a.color, b.color, c.color]).size).toBe(3);
    expect(a.name).toContain('인삼');
    expect(b.name).toContain('캐모마일');
    expect(VET_HEAT_BY_ID[a.form === 'syrup' ? 'mid' : 'low'].name).toBe('중불');
  });

  it('형태는 빻기·불 세기 규칙을 따른다', () => {
    expect(deriveForm(0, 'none')).toBe('powder');
    expect(deriveForm(1, 'none')).toBe('powder');
    expect(deriveForm(2, 'none')).toBe('pill');
    expect(deriveForm(3, 'none')).toBe('pill');
    expect(deriveForm(0, 'low')).toBe('syrup');
    expect(deriveForm(1, 'mid')).toBe('syrup');
    expect(deriveForm(2, 'high')).toBe('jelly');
    expect(deriveForm(3, 'high')).toBe('jelly');
  });

  it('주 재료를 바꾸면 같은 재료라도 이름·색이 달라진다', () => {
    const a = summarizeFormula(formula({ ingredients: ['ginseng', 'honey'], main: 'ginseng', heat: 'low' }), ['tired']);
    const b = summarizeFormula(formula({ ingredients: ['ginseng', 'honey'], main: 'honey', heat: 'low' }), ['tired']);
    expect(a.name).not.toBe(b.name);
    expect(a.color).not.toBe(b.color);
  });

  it('단서(증상)와 재료 효과가 맞으면 matched, 빠지면 missingTags 로 알려 준다', () => {
    const ok = summarizeFormula(formula(), ['tired', 'tummy', 'throat']);
    expect(ok.matched).toBe(true);
    expect(ok.missingTags).toEqual([]);
    const missing = summarizeFormula(formula({ ingredients: ['ginseng', 'honey'] }), ['tired', 'tummy', 'throat']);
    expect(missing.matched).toBe(false);
    expect(missing.missingTags).toEqual(['tummy', 'throat']);
    expect(missing.tags).toEqual(['vitality']);
  });

  it('코믹 반전 리액션: 단서를 다 맞추면 형태별 성공, 빠지면 그 단서의 황당 반전', () => {
    const great = buildVetOutcome('dog', ['tired', 'tummy', 'throat'], formula());
    expect(great.matched).toBe(true);
    expect(great.reactionId).toBe('great-syrup');
    expect(great.reactionLine).toContain('강아지 콩이');

    const honeyBonus = buildVetOutcome('dog', ['tired', 'tummy', 'throat'], formula({ ingredients: ['honey', 'ginger', 'bellflower'], main: 'honey', heat: 'mid' }));
    expect(honeyBonus.reactionId).toBe('great-honey-bonus');
    expect(honeyBonus.reactionTitle).toContain('달콤');

    const jelly = buildVetOutcome('cat', ['sleep', 'fur', 'tummy'], formula({ ingredients: ['chamomile', 'blueberry', 'mint'], main: 'chamomile', grind: 3, heat: 'high' }));
    expect(jelly.form).toBe('jelly');
    expect(jelly.reactionId).toBe('great-jelly');

    const oops = buildVetOutcome('dog', ['tired', 'tummy', 'throat'], formula({ ingredients: ['ginseng', 'honey'], main: 'ginseng', heat: 'mid' }));
    expect(oops.matched).toBe(false);
    expect(oops.reactionId).toBe('oops-tummy');
    expect(oops.reactionTitle).toContain('꾸르륵');
    expect(oops.reactionLine).toContain('꾸르륵');
  });

  it('레시피 서명은 주 재료·다른 재료·빻기·가열로 정해지고, 순서 변화는 같은 서명이다', () => {
    const k1 = recipeKeyOf(formula({ ingredients: ['ginseng', 'honey'], main: 'ginseng' }));
    const k2 = recipeKeyOf(formula({ ingredients: ['honey', 'ginseng'], main: 'ginseng' }));
    const k3 = recipeKeyOf(formula({ ingredients: ['ginseng', 'honey'], main: 'honey' }));
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('모든 주문 템플릿이 유효하고 실제로 달성 가능하다', () => {
    expect(VET_ORDER_POOL).toHaveLength(8);
    for (const t of [FIRST_VET_ORDER, ...VET_ORDER_POOL]) {
      expect(validateVetConditions(t.conditions), t.templateId).toBe(true);
      expect(t.clues).toHaveLength(3);
      // 템플릿의 동물·단서로 환자를 찾을 수 있다
      expect(vetPatientOf(t.templateId)).toEqual({ animal: t.animal, clues: t.clues });
      // 조건을 채우는 처방으로 평가를 통과한다
      const ing: VetFormula['ingredients'] = [];
      let main: VetFormula['ingredients'][number] = 'ginseng';
      let heat: VetFormula['heat'] = 'mid';
      let grind = 0;
      for (const c of t.conditions) {
        if (c.key === 'ingredient' && !ing.includes(c.value as never)) ing.push(c.value as never);
        if (c.key === 'main') main = c.value as never;
        if (c.key === 'heat') heat = c.value as VetFormula['heat'];
        if (c.key === 'grind') grind = Number(c.value);
        if (c.key === 'form') {
          const form = c.value as string;
          if (form === 'jelly') heat = 'high';
          else if (form === 'syrup') heat = 'low';
          else if (form === 'pill') {
            heat = 'none';
            grind = VET_GRIND_MAX;
          } else if (form === 'powder') {
            heat = 'none';
            grind = 1;
          }
        }
      }
      while (ing.length < 2) {
        const extra = VET_INGREDIENTS.find((i) => !ing.includes(i.id))!;
        ing.push(extra.id);
      }
      if (!ing.includes(main)) main = ing[0];
      const p = { ...buildVetOutcome(t.animal, t.clues, { ingredients: ing, main, grind, heat }), card: 'heart' as const };
      expect(evaluateVetOrder(t.conditions, p).every((c) => c.met), t.templateId).toBe(true);
    }
  });

  it('조건 검증 — 재료·불 세기·형태·단서 키가 동작하고 잘못된 값은 거부된다', () => {
    expect(validateConditionsForJob('vet', FIRST_VET_ORDER.conditions)).toBe(true);
    expect(validateVetConditions([{ key: 'form', label: '젤리', icon: '', value: 'jelly', hint: '' }])).toBe(true);
    expect(validateVetConditions([{ key: 'form', label: '없는 형태', icon: '', value: 'slime', hint: '' }])).toBe(false);
    expect(validateVetConditions([{ key: 'clue:unknown', label: 'x', icon: '', value: 'x', hint: '' }])).toBe(false);
    expect(validateVetConditions([{ key: 'grind', label: '빻기', icon: '', value: 0, hint: '' }])).toBe(false);
    const p = dogPayload();
    expect(evaluateConditionsForJob('vet', FIRST_VET_ORDER.conditions, p).every((c) => c.met)).toBe(true);
    expect(evaluateVetOrder([{ key: 'form', label: '말랑 젤리', icon: '', value: 'jelly', hint: '' }], p)[0].met).toBe(false);
  });

  it('sanitizeVetPayload 가 잘못된 재료·빻기·가열을 안전한 값으로 정리한다', () => {
    const messy = {
      ...dogPayload(),
      formula: { ingredients: ['ginseng', 'moonrock', 'honey', 'mint', 'flax'], main: 'moonrock', grind: 99, heat: 'plasma' },
      clues: ['tired', 'tummy', 'throat'],
    } as unknown as VetWorkPayload;
    const clean = sanitizeVetPayload(messy);
    expect(clean.formula.ingredients).toEqual(['ginseng', 'honey', 'mint']);
    expect(clean.formula.main).toBe('ginseng');
    expect(clean.formula.grind).toBe(VET_GRIND_MAX);
    expect(clean.formula.heat).toBe('none');
    expect(clean.form).toBe('pill');
    expect(clean.formColor).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('2차 개편: 약국 도감 · 완치 동물 마을 방문 연동', () => {
  it('수의사 주문을 완성하면 도감에 기록되고, 단서를 다 맞춘 영양제면 완치 동물이 마을에 놀러 온다', () => {
    const g = createInitialGame(1, '몽글 마을', 'vet', '하늘이', APP, 1000);
    const m = makeJobMissionFromTemplate(g.village.id, 1, 'vet', FIRST_VET_ORDER, 1, 4000);
    const done = applyMissionCompletion({ ...g, missions: [...g.missions, m] }, { missionId: m.id, work: { title: '활력 인삼 시럽', payload: dogPayload() }, now: 4100 });
    expect(done.result.ok).toBe(true);
    const codex = done.data.village.vetCodex ?? [];
    expect(codex).toHaveLength(1);
    expect(codex[0].name).toContain('인삼');
    expect(codex[0].matched).toBe(true);
    expect(codex[0].count).toBe(1);
    const cured = done.data.village.curedVisitors ?? [];
    expect(cured).toHaveLength(1);
    expect(cured[0].animal).toBe('dog');
    expect(cured[0].remedyName).toContain('인삼');
    // 추억첩 토큰 — 동물·영양제 색·이름이 요약된다
    const token = workTokenOf(done.data.works[done.data.works.length - 1]);
    expect(token?.look).toBe('dog');
    expect(token?.colors[0]).toMatch(/^#/);
    expect(token?.note).toContain('인삼');
  });

  it('같은 레시피는 도감 횟수만 늘고, 다른 레시피는 새 항목이 된다 — 단서가 안 맞으면 완치 동물은 그대로', () => {
    let g = createInitialGame(1, '몽글 마을', 'vet', '하늘이', APP, 1000);
    const free1 = applyFreeWork(g, dogPayload({ animal: 'dog' }), '인삼 시럽 1', 3000);
    g = free1.data;
    expect(g.village.vetCodex).toHaveLength(1);
    expect(g.village.curedVisitors).toHaveLength(1);
    // 같은 처방 다시
    const free2 = applyFreeWork(g, dogPayload({ animal: 'dog' }), '인삼 시럽 2', 3100);
    g = free2.data;
    expect(g.village.vetCodex).toHaveLength(1);
    expect(g.village.vetCodex![0].count).toBe(2);
    // 단서가 맞지 않는 처방 (고양이 단서에 활력만) → 도감에는 새 항목, 완치 동물은 늘지 않음
    const wrong = buildVetOutcome('cat', ['sleep', 'fur', 'tummy'], formula({ ingredients: ['ginseng', 'honey'], main: 'ginseng', heat: 'low' }));
    const free3 = applyFreeWork(g, { ...wrong, card: 'paw' }, '고양이 인삼 시럽', 3200);
    g = free3.data;
    expect(g.village.vetCodex).toHaveLength(2);
    expect(g.village.vetCodex!.find((e) => e.key === recipeKeyOf(wrong.formula))?.matched).toBe(false);
    expect(g.village.curedVisitors).toHaveLength(1);
    // 다른 동물이 완치되면 최신 순으로 추가된다
    const catCure = buildVetOutcome('cat', ['sleep', 'fur', 'tummy'], formula({ ingredients: ['chamomile', 'blueberry', 'mint'], main: 'chamomile', grind: 3, heat: 'high' }));
    g = applyFreeWork(g, { ...catCure, card: 'star' }, '꿀잠 젤리', 3300).data;
    expect(g.village.curedVisitors!.map((v) => v.animal)).toEqual(['cat', 'dog']);
    expect(g.village.curedVisitors![0].remedyName).toContain('캐모마일');
  });
});

describe('2차 개편: 저장 스키마 v2 — 예전 저장 자동 초기화', () => {
  it('저장된 슬롯의 스키마 버전이 예전 버전이면 불러올 때 깔끔하게 비우고 새 시작으로 돌려준다', async () => {
    expect(SCHEMA_VERSION).toBe(2);
    const db = makeTestDb(`my-town-reset-${Date.now()}`);
    const g = createInitialGame(1, '옛 마을', 'baker', '별이', APP, 1000);
    await saveGame(db, g);
    expect((await loadGame(db, 1))?.village.name).toBe('옛 마을');
    // 예전 스키마(1) 슬롯으로 되돌린다 (실제 v1 저장소를 흉내)
    await db.slots.update(1, { schemaVersion: 1 });
    expect(await loadGame(db, 1)).toBeNull();
    // 슬롯과 마을 데이터가 모두 비워졌다
    expect(await db.slots.count()).toBe(0);
    expect(await db.works.count()).toBe(0);
    expect(await db.villages.count()).toBe(0);
    expect(await db.settings.count()).toBe(0);
    const sums = await listSlotSummaries(db);
    expect(sums.every((s) => !s.exists)).toBe(true);
    await db.close();
  });

  it('예전 버전(schemaVersion 1) 백업은 새 버전에서 거절되고, 새 백업은 통과한다', () => {
    const g = createInitialGame(1, '새 마을', 'baker', '별이', APP, 1000);
    const bak = buildBackup(g, 5000);
    expect(parseBackupText(JSON.stringify(bak), { targetSlotId: 2 }).ok).toBe(true);
    const old = { ...bak, schemaVersion: 1 };
    const parsed = parseBackupText(JSON.stringify(old), { targetSlotId: 2 });
    expect(parsed.ok).toBe(false);
    expect(parsed.errors.join(' ')).toContain('이전 버전');
  });
});
