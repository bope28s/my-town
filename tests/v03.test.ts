import { describe, expect, it } from 'vitest';
import {
  applyMissionCompletion,
  buildBackup,
  checkInvariants,
  createInitialGame,
  deleteWork,
  displayWorkInCase,
  giftWorkToResident,
  importBackupToData,
  parseBackupText,
  removeDisplayedWork,
  renameShop,
  sanitizeBakerPayload,
  getShopName,
  MAX_DISPLAYED_WORKS,
  GIFT_BONUS_XP,
} from '../src/domain/logic';
import type { BakerWorkPayload, ResidentAppearance } from '../src/domain/types';
import {
  DISH_COLORS,
  DISH_SHAPES,
  DISH_SHAPE_BY_ID,
  DISH_COLOR_BY_ID,
  DEFAULT_DISH,
  normalizeDish,
  growthGoalFor,
  GROWTH_REWARDS,
  sanitizePayloadToppings,
} from '../src/data/baker';
import { JOBS } from '../src/data/jobs';
import {
  SKIN_OPTIONS,
  HAIR_STYLE_OPTIONS,
  HAIR_COLOR_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  OUTFIT_COLOR_OPTIONS,
  OUTFIT_WHITE_COLOR,
  OUTFIT_DEFAULT_COLOR,
  EXPRESSION_OPTIONS,
  ACCESSORY_OPTIONS,
  normalizeAppearance,
} from '../src/render/resident';

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

const PAYLOAD: BakerWorkPayload = {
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
  toppings: [{ id: 'strawberry', x: 0.1, y: -0.1, rot: 0 }],
  dish: { shape: 'lace', color: 'pink' },
};

function newGame(n = 1) {
  const g = createInitialGame(1, '마을', 'baker', '하늘이', APP, 1000);
  let d = g;
  for (let i = 0; i < n; i++) {
    const m = {
      id: `m-test-${i}`,
      villageId: d.village.id,
      type: 'normal' as const,
      jobId: 'baker' as const,
      templateId: 'baker-first',
      concreteConditions: d.missions[0].concreteConditions.map((c) => ({ ...c })),
      progress: 0,
      status: 'open' as const,
      reward: { coins: 35, xp: 20 },
      day: 1,
      orderTitle: '분홍 크림 딸기 쿠키',
      orderIcon: '🍓',
      fromName: '미나',
    };
    d = { ...d, missions: [...d.missions, m] };
    d = applyMissionCompletion(d, { missionId: m.id, work: { title: `쿠키 ${i}`, payload: PAYLOAD }, now: 2000 + i }).data;
  }
  return d;
}

describe('v0.3 가게 간판 이름 자유 설정', () => {
  it('기본 가게 이름은 달콤 베이커리이고 직접 정한 이름이 저장된다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘', APP, 1000);
    expect(g.buildings[0].customName).toBe('달콤 베이커리');
    expect(g.buildings[0].facade.signText).toBe('달콤 베이커리');
    expect(getShopName(g.buildings[0])).toBe('달콤 베이커리');
    const custom = createInitialGame(1, '마을', 'baker', '하늘', APP, 1000, '무지개 빵집');
    expect(custom.buildings[0].customName).toBe('무지개 빵집');
    expect(custom.buildings[0].facade.signText).toBe('무지개 빵집');
    expect(checkInvariants(custom)).toEqual([]);
  });

  it('renameShop은 이름을 다듬어 간판과 customName에 바로 반영한다', () => {
    const g = newGame(0);
    const res = renameShop(g, g.buildings[0].id, '  <반짝> 달빛 빵집  ');
    expect(res.ok).toBe(true);
    expect(res.name).toBe('반짝 달빛 빵집');
    expect(res.data.buildings[0].customName).toBe('반짝 달빛 빵집');
    expect(res.data.buildings[0].facade.signText).toBe('반짝 달빛 빵집');
    // 빈 이름은 이전 이름 유지
    const empty = renameShop(res.data, g.buildings[0].id, '   ');
    expect(empty.name).toBe('반짝 달빛 빵집');
    expect(checkInvariants(empty.data)).toEqual([]);
  });

  it('백업/복원에서도 가게 이름이 보존된다', () => {
    const g = newGame(0);
    const renamed = renameShop(g, g.buildings[0].id, '별빛 빵집').data;
    const parsed = parseBackupText(JSON.stringify(buildBackup(renamed)), { targetSlotId: 2 });
    expect(parsed.ok).toBe(true);
    const imported = importBackupToData(parsed.backup!, 2);
    expect(imported.buildings[0].customName).toBe('별빛 빵집');
    expect(imported.buildings[0].facade.signText).toBe('별빛 빵집');
  });
});

describe('v0.3 진열장 전시', () => {
  it('작품을 진열장에 전시하고 최대 6개까지 유지하며 중복·한도 초과를 막는다', () => {
    let g = newGame(7);
    const bid = g.buildings[0].id;
    const ids = g.works.map((w) => w.id);
    for (let i = 0; i < MAX_DISPLAYED_WORKS; i++) {
      const r = displayWorkInCase(g, bid, ids[i], 3000 + i);
      expect(r.ok).toBe(true);
      g = r.data;
    }
    expect(g.buildings[0].displayedWorkIds).toHaveLength(MAX_DISPLAYED_WORKS);
    const dup = displayWorkInCase(g, bid, ids[0]);
    expect(dup.ok).toBe(false);
    expect(dup.reason).toBe('already_displayed');
    const full = displayWorkInCase(g, bid, ids[MAX_DISPLAYED_WORKS]);
    expect(full.ok).toBe(false);
    expect(full.reason).toBe('full');
    expect(checkInvariants(g)).toEqual([]);
    // 진열에서 빼기
    const removed = removeDisplayedWork(g, bid, ids[0]);
    expect(removed.ok).toBe(true);
    expect(removed.data.buildings[0].displayedWorkIds).not.toContain(ids[0]);
    // 없는 작품은 전시할 수 없다
    expect(displayWorkInCase(g, bid, 'w-nope').reason).toBe('no_work');
  });

  it('작품을 지우면 진열장 목록에서도 함께 정리된다', () => {
    let g = newGame(2);
    const bid = g.buildings[0].id;
    const wid = g.works[0].id;
    g = displayWorkInCase(g, bid, wid).data;
    expect(g.buildings[0].displayedWorkIds).toContain(wid);
    const after = deleteWork(g, wid);
    expect(after.buildings[0].displayedWorkIds).toEqual([]);
    expect(checkInvariants(after)).toEqual([]);
  });

  it('백업/복원 시 진열장 작품 ID가 새 슬롯 ID로 다시 매핑된다', () => {
    let g = newGame(2);
    const bid = g.buildings[0].id;
    g = displayWorkInCase(g, bid, g.works[0].id).data;
    g = displayWorkInCase(g, bid, g.works[1].id).data;
    const parsed = parseBackupText(JSON.stringify(buildBackup(g)), { targetSlotId: 3 });
    expect(parsed.ok).toBe(true);
    const imported = importBackupToData(parsed.backup!, 3);
    const disp = imported.buildings[0].displayedWorkIds ?? [];
    expect(disp).toHaveLength(2);
    for (const id of disp) expect(imported.works.some((w) => w.id === id)).toBe(true);
    expect(checkInvariants(imported)).toEqual([]);
  });
});

describe('v0.3 주민에게 선물하기', () => {
  it('선물하면 호감도 +1, 보너스 XP +3을 받고 같은 작품은 다시 선물할 수 없다', () => {
    let g = newGame(1);
    const wid = g.works[0].id;
    const mina = g.residents.find((r) => r.name === '미나')!;
    const xp0 = g.jobProgress[0].xp;
    const res = giftWorkToResident(g, wid, mina.id, 4000);
    expect(res.result.ok).toBe(true);
    expect(res.result.xpGained).toBe(GIFT_BONUS_XP);
    expect(res.result.affinity).toBe(1);
    expect(res.result.line.length).toBeGreaterThan(2);
    g = res.data;
    expect(g.jobProgress[0].xp).toBe(xp0 + GIFT_BONUS_XP);
    expect(g.residents.find((r) => r.id === mina.id)?.affinity).toBe(1);
    expect(g.works.find((w) => w.id === wid)?.giftedTo).toBe(mina.id);
    expect(checkInvariants(g)).toEqual([]);

    const again = giftWorkToResident(g, wid, mina.id);
    expect(again.result.ok).toBe(false);
    expect(again.result.reason).toBe('already_gifted');
    expect(again.data.jobProgress[0].xp).toBe(xp0 + GIFT_BONUS_XP);
    // 없는 작품·주민
    expect(giftWorkToResident(g, 'w-nope', mina.id).result.reason).toBe('no_work');
    expect(giftWorkToResident(g, wid, 'r-nope').result.reason).toBe('no_resident');
  });

  it('선물 정보가 백업/복원에서도 새 ID로 안전하게 매핑된다', () => {
    const g0 = newGame(1);
    const mina = g0.residents.find((r) => r.name === '미나')!;
    const g = giftWorkToResident(g0, g0.works[0].id, mina.id, 5000).data;
    const parsed = parseBackupText(JSON.stringify(buildBackup(g)), { targetSlotId: 2 });
    expect(parsed.ok).toBe(true);
    const imported = importBackupToData(parsed.backup!, 2);
    const w = imported.works[0];
    expect(w.giftedTo).toBeTruthy();
    expect(imported.residents.some((r) => r.id === w.giftedTo && r.name === '미나')).toBe(true);
    expect(checkInvariants(imported)).toEqual([]);
  });
});

describe('v0.3 제빵 그릇 다양화', () => {
  it('그릇 모양 4종 × 파스텔 색상 5종이 있고 기본값이 있다', () => {
    expect(DISH_SHAPES).toHaveLength(4);
    expect(DISH_COLORS).toHaveLength(5);
    const ids = DISH_SHAPES.map((d) => d.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toEqual(['round', 'lace', 'wood', 'tray']);
    expect(DISH_SHAPE_BY_ID[DEFAULT_DISH.shape]).toBeTruthy();
    expect(DISH_COLOR_BY_ID[DEFAULT_DISH.color]).toBeTruthy();
    expect(normalizeDish(undefined)).toEqual(DEFAULT_DISH);
    expect(normalizeDish({ shape: 'nope', color: 'pink' })).toEqual({ shape: 'round', color: 'pink' });
    expect(normalizeDish({ shape: 'wood', color: 'nope' })).toEqual({ shape: 'wood', color: 'cream' });
  });

  it('작품 payload에 선택한 그릇이 저장되고 예전 작품(그릇 없음)도 그대로 동작한다', () => {
    const withDish = sanitizeBakerPayload(PAYLOAD);
    expect(withDish.dish).toEqual({ shape: 'lace', color: 'pink' });
    const noDish: BakerWorkPayload = { ...PAYLOAD };
    delete noDish.dish;
    const cleaned = sanitizeBakerPayload(noDish);
    expect(cleaned.dish).toEqual(DEFAULT_DISH);
    // 저장된 작품에 그릇이 남는다
    const g = createInitialGame(1, '마을', 'baker', '하늘', APP, 1000);
    const done = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '레이스 접시 쿠키', payload: PAYLOAD }, now: 2000 });
    expect(done.result.ok).toBe(true);
    expect((done.data.works[0].payload as unknown as BakerWorkPayload).dish).toEqual({ shape: 'lace', color: 'pink' });
    // 백업 검증 통과
    const parsed = parseBackupText(JSON.stringify(buildBackup(done.data)), { targetSlotId: 2 });
    expect(parsed.ok).toBe(true);
  });

  it('토핑 크기(scale)를 0.6~1.6으로 안전하게 저장한다', () => {
    const cleaned = sanitizePayloadToppings([
      { id: 'strawberry', x: 0, y: 0, rot: 0, scale: 5 },
      { id: 'strawberry', x: 0, y: 0, rot: 0, scale: 0.1 },
    ]);
    expect(cleaned[0].scale).toBe(1.6);
    expect(cleaned[1].scale).toBe(0.6);
    const p = sanitizeBakerPayload({ ...PAYLOAD, toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0, scale: 1.25 }] });
    expect(p.toppings[0].scale).toBe(1.25);
  });
});

describe('v0.3.2 통짜 v2 인형 선택지 & 성장 목표', () => {
  it('피부·머리색·헤어·의상·표정·소품 선택지가 기준 개수다', () => {
    // 피부색은 밝은 2톤(크림·꿀빛) — 입체감·볼터치가 자연스럽게 살아나는 톤만 남겼다
    expect(SKIN_OPTIONS).toHaveLength(2);
    expect(SKIN_OPTIONS.map((o) => o.id)).toEqual(['#FBE3CE', '#F1CCA9']);
    expect(HAIR_COLOR_OPTIONS).toHaveLength(7);
    expect(HAIR_STYLE_OPTIONS.map((o) => o.id)).toEqual(['bob', 'short', 'ponytail', 'bun', 'long', 'buzz', 'side', 'curly']);
    expect(OUTFIT_STYLE_OPTIONS).toHaveLength(10);
    expect(OUTFIT_STYLE_OPTIONS.filter((o) => !o.job)).toHaveLength(7);
    expect(OUTFIT_STYLE_OPTIONS.filter((o) => o.job).map((o) => o.id)).toEqual(['baker_apron', 'baker_chef', 'vet_coat']);
    expect(OUTFIT_COLOR_OPTIONS).toHaveLength(7);
    // 옷 색 7번째는 '하양(크림 화이트)' — 의사 가운을 고를 때의 기본색
    expect(OUTFIT_COLOR_OPTIONS.map((o) => o.name)).toEqual(['분홍', '민트', '하늘', '노랑', '보라', '살구', '하양']);
    expect(OUTFIT_COLOR_OPTIONS[6].id).toBe(OUTFIT_WHITE_COLOR);
    expect(OUTFIT_COLOR_OPTIONS.some((o) => o.id === OUTFIT_DEFAULT_COLOR)).toBe(true);
    expect(EXPRESSION_OPTIONS.map((o) => o.id)).toEqual(['smile', 'eyeSmile', 'bigSmile']);
    expect(ACCESSORY_OPTIONS.map((a) => a.id)).toEqual([
      'none',
      'baker_hat',
      'beret',
      'hairpin',
      'flower_crown',
      'straw_hat',
      'glasses',
      'stethoscope',
      'ribbon_brooch',
      'bag',
    ]);
  });

  it('예전 저장(모듈형 얼굴 파츠 · cap 머리 · 표정 없음)도 안전하게 통짜 인형 체계로 보정된다', () => {
    const legacy: ResidentAppearance = {
      skin: '#FBE3CE',
      hairStyle: 'cap',
      hairColor: '#5A463C',
      outfitStyle: 'overalls',
      outfitColor: '#9DBBD1',
      faceShape: 'soft',
      eyeStyle: 'happy',
      noseStyle: 'dot',
      mouthStyle: 'cat',
      earStyle: 'round',
    };
    const norm = normalizeAppearance(legacy);
    expect(norm.hairStyle).toBe('short');
    expect(norm.accessory).toBe('beret');
    expect(norm.expression).toBe('smile');
    // 모듈형 얼굴 값이 남아 있어도 표정은 기본 미소, 저장 원본은 건드리지 않는다
    expect(legacy.faceShape).toBe('soft');
    const same = normalizeAppearance(APP);
    expect(same.hairStyle).toBe('bob');
    expect(same.accessory).toBe('none');
    expect(same.expression).toBe('smile');
    // 알 수 없는 값은 기본값으로
    const unknown = normalizeAppearance({ ...APP, hairStyle: 'mohawk' as never, expression: 'wow' as never, accessory: 'crown' as never });
    expect(unknown.hairStyle).toBe('bob');
    expect(unknown.expression).toBe('smile');
    expect(unknown.accessory).toBe('none');
    // 긴 웨이브·제빵사 의상·표정·소품은 그대로 유지
    const chosen = normalizeAppearance({ ...APP, hairStyle: 'long', outfitStyle: 'baker_chef', expression: 'bigSmile', accessory: 'glasses' });
    expect(chosen.hairStyle).toBe('long');
    expect(chosen.outfitStyle).toBe('baker_chef');
    expect(chosen.expression).toBe('bigSmile');
    expect(chosen.accessory).toBe('glasses');
  });

  it('다음 성장 목표는 60/160/300/480 XP 기준으로 진행도와 보상 미리보기를 돌려준다', () => {
    const g1 = growthGoalFor(20);
    expect(g1.currentLevel).toBe(1);
    expect(g1.next?.level).toBe(2);
    expect(g1.next?.xpNeeded).toBe(60);
    expect(g1.ratio).toBeCloseTo(20 / 60, 3);
    expect(g1.next?.recipe.name.length).toBeGreaterThan(1);
    expect(g1.next?.furniture.itemId.length).toBeGreaterThan(1);
    expect(g1.next?.outfit.name.length).toBeGreaterThan(1);
    const g2 = growthGoalFor(60);
    expect(g2.currentLevel).toBe(2);
    expect(g2.next?.level).toBe(3);
    expect(g2.ratio).toBe(0);
    expect(growthGoalFor(480).next).toBeNull();
    expect(GROWTH_REWARDS[2].xpNeeded).toBe(60);
  });

  it('아직 잠긴 빈 부지 1곳 모두 작은 해금 조건 표시 정보를 가진다 (호텔리어까지 10개 직업은 영업 중)', () => {
    const open = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
    const plots = JOBS.filter((j) => !open.includes(j.id));
    expect(plots).toHaveLength(1);
    expect(plots.map((p) => p.id)).toEqual(['firefighter']);
    for (const p of plots) {
      expect(p.unlockLabel.length).toBeGreaterThan(0);
      expect(p.unlockDetail.length).toBeGreaterThan(3);
      expect(p.futureNote?.length).toBeGreaterThan(2);
    }
    for (const j of JOBS.filter((x) => open.includes(x.id))) {
      expect(j.playable).toBe(true);
      expect(j.unlockLabel).toBe('영업 중');
    }
  });
});
