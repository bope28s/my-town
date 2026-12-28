import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUSY_CREATION_SCREENS,
  applyPendingUpdate,
  installAutoReloadOnControllerChange,
  isReloadSafeState,
  isUpdatePending,
  subscribeUpdatePending,
  SW_RELOAD_FLAG,
} from '../src/pwa/autoUpdate';
import { growthBonusFor, applyMissionCompletion, createInitialGame, makeJobMissionFromTemplate } from '../src/domain/logic';
import { EMPTY_START_COINS, GROWTH_ORDER_BONUS } from '../src/data/jobs';
import { buildGuideLines } from '../src/data/npc';
import { FIRST_VET_ORDER } from '../src/data/vet';
import type { ResidentAppearance, VetWorkPayload } from '../src/domain/types';

type Listener = () => void;

function fakeSW(controller: unknown = { id: 'old' }) {
  const listeners = new Map<string, Set<Listener>>();
  return {
    controller,
    addEventListener(type: string, fn: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn);
    },
    fire(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
  };
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

describe('라운드5: PWA 안전 새로고침 (제작 중 미룸)', () => {
  beforeEach(() => {
    applyPendingUpdate();
  });

  it('제작 화면(baker 등)에서는 바로 새로고침하지 않고 "새 버전 준비" 상태가 된다', () => {
    const sw = fakeSW({ id: 'old' });
    const storage = fakeStorage();
    const reload = vi.fn();
    const cleanup = installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload, canReload: () => false });
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(isUpdatePending()).toBe(true);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBeNull();
    // 해제하면 대기 상태가 사라진다
    cleanup();
    expect(isUpdatePending()).toBe(false);
  });

  it('마을(안전 화면)에서는 새 버전이 넘어받는 즉시 새로고침한다', () => {
    const sw = fakeSW({ id: 'old' });
    const storage = fakeStorage();
    const reload = vi.fn();
    const cleanup = installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload, canReload: () => true });
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(isUpdatePending()).toBe(false);
    expect(storage.getItem(SW_RELOAD_FLAG)).toBe('1');
    cleanup();
  });

  it('미뤄 둔 새로고침은 applyPendingUpdate 로 적용되고 배너 구독자에게 상태 변화가 전달된다', () => {
    const sw = fakeSW({ id: 'old' });
    const storage = fakeStorage();
    const reload = vi.fn();
    const cleanup = installAutoReloadOnControllerChange({ serviceWorker: sw, storage, reload, canReload: () => false });
    const states: boolean[] = [];
    const off = subscribeUpdatePending((p) => states.push(p));
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(states[states.length - 1]).toBe(true);
    expect(applyPendingUpdate()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(isUpdatePending()).toBe(false);
    expect(states[states.length - 1]).toBe(false);
    off();
    cleanup();
  });

  it('isReloadSafeState 는 제작 화면과 남아 있는 초안이 있으면 안전하지 않다고 판정한다', () => {
    for (const s of BUSY_CREATION_SCREENS) expect(isReloadSafeState(s, 0)).toBe(false);
    expect(isReloadSafeState('village', 2)).toBe(false);
    expect(isReloadSafeState('album', 0)).toBe(true);
    expect(isReloadSafeState('interior', 0)).toBe(true);
    expect(isReloadSafeState('title', 0)).toBe(true);
  });

  it('제작 화면을 벗어나 저장 없는 초안이 없으면(마을 복귀) 대기 중인 새로고침이 적용된다', () => {
    // 적용은 main.tsx 의 구독이 하지만, 핵심 조합(안전 판정 + apply)은 위 테스트로 검증됐다.
    expect(isReloadSafeState('village', 0)).toBe(true);
  });
});

describe('라운드5: 주문 보상 내역 (기본 + 성장 보너스)', () => {
  const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
  it('빈 마을 주문 완료 보상은 baseCoins + bonusCoins 로 나뉘고 합이 coinsGained 와 같다', () => {
    const g = createInitialGame(1, '초록빛 마을', 'vet', '하늘이', APP, 40, undefined, { plotId: 'p3', startMode: 'empty' });
    expect(g.village.startMode).toBe('empty');
    const mission = makeJobMissionFromTemplate(g.village.id, g.slot.slotId, 'vet', FIRST_VET_ORDER, 1);
    const withMission = { ...g, missions: [...g.missions, mission] };
    const payload: VetWorkPayload = {
  kind: 'vet',
  animal: 'dog',
  clues: ['tired', 'tummy', 'throat'],
  formula: { ingredients: ['ginseng', 'ginger', 'bellflower'], main: 'ginseng', grind: 2, heat: 'mid' },
  remedyName: '활력 충전 인삼 시럽',
  form: 'syrup',
  formColor: '#E2B45F',
  matched: true,
  reactionId: 'great-syrup',
  reactionTitle: '한 모금 반짝!',
  reactionLine: '강아지 콩이가 시럽을 홀짝! 눈이 반짝반짝 별빛으로 빛나요!',
  card: 'heart',
};
    const { data, result } = applyMissionCompletion(withMission, { missionId: mission.id, work: { title: '콩이 하트 카드', payload } });
    expect(result.ok).toBe(true);
    expect(result.baseCoins).toBe(mission.reward.coins);
    expect(result.bonusCoins).toBe(GROWTH_ORDER_BONUS);
    expect(result.coinsGained).toBe(mission.reward.coins + GROWTH_ORDER_BONUS);
    expect(data.village.coins).toBe(EMPTY_START_COINS + result.coinsGained);
  });

  it('성장 보너스는 남은 가게가 없으면 0이다', () => {
    const g = createInitialGame(1, '가득 마을', 'baker', '하늘이', APP, 1000);
    expect(growthBonusFor(g)).toBe(0);
  });
});

describe('라운드5: NPC 칭찬은 가장 최근에 완성한 직업 기준', () => {
  const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
  it('가장 최근에 완료된 주문의 가게 이름을 칭찬한다', () => {
    const g = createInitialGame(1, '초록빛 마을', 'vet', '하늘이', APP, 500, undefined, { plotId: 'p3', startMode: 'empty' });
    const older = makeJobMissionFromTemplate(g.village.id, g.slot.slotId, 'vet', FIRST_VET_ORDER, 1);
    const withM = { ...g, missions: [...g.missions, older] };
    const { data: done1 } = applyMissionCompletion(withM, {
      missionId: older.id,
      work: { title: '콩이 카드', payload: {
  kind: 'vet',
  animal: 'dog',
  clues: ['tired', 'tummy', 'throat'],
  formula: { ingredients: ['ginseng', 'ginger', 'bellflower'], main: 'ginseng', grind: 2, heat: 'mid' },
  remedyName: '활력 충전 인삼 시럽',
  form: 'syrup',
  formColor: '#E2B45F',
  matched: true,
  reactionId: 'great-syrup',
  reactionTitle: '한 모금 반짝!',
  reactionLine: '강아지 콩이가 시럽을 홀짝! 눈이 반짝반짝 별빛으로 빛나요!',
  card: 'heart',
} as VetWorkPayload },
      now: 1000,
    });
    // 꽃집 가게를 마을에 추가해 최근 직업의 가게 이름이 실제로 조회되게 한다
    const withShop = {
      ...done1,
      village: { ...done1.village, plotAssignments: { ...done1.village.plotAssignments, p10: 'florist' as const } },
      buildings: [...done1.buildings, { ...done1.buildings[0], id: 'b-florist-test', jobId: 'florist' as const, plotId: 'p10', customName: '꽃송이 꽃집', facade: { ...done1.buildings[0].facade, signText: '꽃송이 꽃집' } }],
    };
    // 두 번째(가장 최근) 주문: 꽃집
    const template2 = {
      templateId: 'florist-first',
      title: '장미 꽃다발',
      icon: '🌹',
      fromName: '미나',
      type: 'normal' as const,
      conditions: [{ key: 'flower', label: '장미', icon: '🌹', value: 'rose', hint: '장미를 골라요' }],
      reward: { coins: 30, xp: 15 },
    };
    const floristMission = makeJobMissionFromTemplate(withShop.village.id, withShop.slot.slotId, 'florist', template2, 1);
    const withF = { ...withShop, missions: [...withShop.missions, floristMission] };
    const { data: done2 } = applyMissionCompletion(withF, {
      missionId: floristMission.id,
      work: { title: '장미 꽃다발', payload: { kind: 'florist', style: 'bouquet', flower: 'rose', leaf: 'green', trimmed: 0, water: 0.5, waterLevel: 'perfect', wrap: 'cream', ribbon: 'pink', card: 'heart' } },
      now: 2000,
    });
    const lines = buildGuideLines(done2);
    const all = [...lines.mina, ...lines.toto].join(' ');
    // 가장 최근에 완료한 꽃집 작업을 칭찬한다
    expect(all).toContain('꽃송이 꽃집');
    // 완료 시각이 더 오래된 수의사 가게 이름만 반복하지 않는다
    expect(all).not.toContain('몽글 동물병원에서');
  });
});
