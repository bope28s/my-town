import { describe, expect, it } from 'vitest';
import {
  applyFreeWork,
  applyMissionCompletion,
  applyTheme,
  addPlacement,
  buildBackup,
  canPlace,
  checkInvariants,
  createInitialGame,
  deleteWork,
  footprintOf,
  importBackupToData,
  levelFromXp,
  makeBakerMissionFromTemplate,
  movePlacement,
  parseBackupText,
  removePlacement,
  renameWork,
  resetLayout,
  rotatePlacement,
  unlockItem,
  validateBackupObject,
  xpInfo,
} from '../src/domain/logic';
import type { BakerWorkPayload, ResidentAppearance } from '../src/domain/types';
import {
  BAKER_ORDER_POOL as POOL,
  FIRST_BAKER_ORDER,
  validateMissionConditions,
} from '../src/data/baker';
import { ITEM_BY_ID } from '../src/data/catalog';

const CANNED_SLOT_TEST: ResidentAppearance = {
  skin: '#ffe1c4',
  hairStyle: 'bob',
  hairColor: '#8b5a3c',
  outfitStyle: 'dress',
  outfitColor: '#ff9db8',
};

const SAMPLE_MET_PAYLOAD: BakerWorkPayload = {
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
};

const SAMPLE_UNMET_PAYLOAD: BakerWorkPayload = {
  kind: 'baker',
  layers: [
    { sponge: 'vanilla', cream: 'milk' },
    { sponge: 'vanilla', cream: 'milk' },
  ],
  fillings: [],
  bake: 'soft',
  bakeMeter: 0.1,
  icing: 'mint',
  icingStyle: 'smooth',
  toppings: [{ id: 'blueberry', x: 0, y: 0, rot: 0 }],
};

describe('마을 생성 (GDD 9.2 데이터 모델)', () => {
  it('첫 마을의 모든 레코드가 만들어지고 불변식을 지킨다', () => {
    const now = 1_700_000_000_000;
    const g = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', CANNED_SLOT_TEST, now);
    expect(g.slot.slotId).toBe(1);
    expect(g.slot.schemaVersion).toBe(2);
    expect(g.village.name).toBe('초록빛 마을');
    expect(g.village.coins).toBe(150);
    expect(g.village.day).toBe(1);
    expect(g.village.tier).toBe(1);
    // 2단계: 처음부터 4개 직업(제빵사·플로리스트·수의사·패션디자이너)과 4개 건물이 열려 있다
    expect(g.village.unlockedJobs).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(g.village.plotAssignments.p1).toBe('baker');
    expect(g.village.plotAssignments.p2).toBe('florist');
    expect(g.village.plotAssignments.p3).toBe('vet');
    expect(g.village.plotAssignments.p4).toBe('fashion');
    expect(Object.keys(g.village.plotAssignments)).toHaveLength(10);
    expect(g.residents.filter((r) => r.isGuide)).toHaveLength(2);
    expect(g.residents.find((r) => !r.isGuide)?.name).toBe('하늘이');
    expect(g.jobProgress).toHaveLength(4);
    expect(g.jobProgress[0]).toMatchObject({ jobId: 'baker', level: 1, xp: 0 });
    expect(g.jobProgress.map((p) => p.jobId)).toEqual(['baker', 'florist', 'vet', 'fashion']);
    expect(g.itemUnlocks.length).toBeGreaterThan(10);
    expect(g.buildings).toHaveLength(4);
    expect(g.buildings[0].jobId).toBe('baker');
    expect(g.buildings[0].interiorLayout.wallpaper).toBe('wp_cream');
    expect(g.buildings.find((b) => b.jobId === 'florist')?.customName).toBe('꽃송이 꽃집');
    expect(g.buildings.find((b) => b.jobId === 'vet')?.customName).toBe('몽글 동물병원');
    expect(g.buildings.find((b) => b.jobId === 'fashion')?.customName).toBe('반짝 부티크');
    expect(g.placements.length).toBeGreaterThan(8);
    expect(g.works).toHaveLength(0);
    expect(g.missions).toHaveLength(1);
    expect(g.missions[0].status).toBe('open');
    expect(g.settings.musicVolume).toBeGreaterThan(0);
    expect(g.settings.muted).toBe(false);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('이름이 비면 기본 이름으로 채운다', () => {
    const g = createInitialGame(2, '   ', 'baker', '', CANNED_SLOT_TEST);
    expect(g.village.name).toBe('초록빛 마을');
    expect(g.residents.find((r) => !r.isGuide)?.name).toBe('하늘이');
  });
});

describe('보상 무결성', () => {
  it('조건을 못 채우면 보상하지 않고 미션이 열린 채로 남는다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const beforeCoins = g.village.coins;
    const missionId = g.missions[0].id;
    const { data, result } = applyMissionCompletion(g, {
      missionId,
      work: { title: '연습 쿠키', payload: SAMPLE_UNMET_PAYLOAD },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('conditions_not_met');
    expect(result.checks.some((c) => !c.met)).toBe(true);
    expect(data.village.coins).toBe(beforeCoins);
    expect(data.jobProgress[0].xp).toBe(0);
    expect(data.missions[0].status).toBe('open');
    expect(data.works).toHaveLength(0);
  });

  it('조건을 채우면 코인·XP·작품이 한 번만 지급된다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const missionId = g.missions[0].id;
    const first = applyMissionCompletion(g, {
      missionId,
      work: { title: '분홍 딸기 쿠키', payload: SAMPLE_MET_PAYLOAD },
      now: 1000,
    });
    expect(first.result.ok).toBe(true);
    expect(first.result.coinsGained).toBe(35);
    expect(first.result.xpGained).toBe(20);
    expect(first.result.checks.every((c) => c.met)).toBe(true);
    expect(first.data.village.coins).toBe(150 + 35);
    expect(first.data.jobProgress[0].xp).toBe(20);
    expect(first.data.jobProgress[0].level).toBe(1);
    expect(first.data.missions[0].status).toBe('completed');
    expect(first.data.missions[0].completedAt).toBe(1000);
    expect(first.data.works).toHaveLength(1);
    expect(first.data.works[0].title).toBe('분홍 딸기 쿠키');
    expect(checkInvariants(first.data)).toEqual([]);

    // 중복 클릭 / 새로고침 후 재시도 시뮬레이션: 같은 미션을 다시 완료할 수 없다
    const second = applyMissionCompletion(first.data, {
      missionId,
      work: { title: '또 다른 이름', payload: SAMPLE_MET_PAYLOAD },
      now: 2000,
    });
    expect(second.result.ok).toBe(false);
    expect(second.result.reason).toBe('already_completed');
    expect(second.data.village.coins).toBe(185);
    expect(second.data.jobProgress[0].xp).toBe(20);
    expect(second.data.works).toHaveLength(1);
  });

  it('없는 미션은 실패한다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const { result } = applyMissionCompletion(g, { missionId: 'nope', work: { title: 'x', payload: SAMPLE_MET_PAYLOAD } });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('mission_not_found');
  });

  it('XP 누적에 따라 레벨이 오르고 레벨업을 알려 준다', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(59)).toBe(1);
    expect(levelFromXp(60)).toBe(2);
    expect(levelFromXp(159)).toBe(2);
    expect(levelFromXp(160)).toBe(3);
    expect(levelFromXp(300)).toBe(4);
    expect(levelFromXp(480)).toBe(5);
    expect(levelFromXp(99999)).toBe(5);
    expect(xpInfo(30)).toMatchObject({ level: 1, intoLevel: 30, need: 60 });
    expect(xpInfo(480).ratio).toBe(1);

    // Lv.1(20xp) → 60xp 넘기며 Lv.2 달성
    let g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const first = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '첫 작품', payload: SAMPLE_MET_PAYLOAD } });
    g = first.data;
    const tpl = POOL[0];
    const m2 = makeBakerMissionFromTemplate(g.village.id, 1, {
      templateId: tpl.templateId,
      title: tpl.title,
      icon: tpl.icon,
      fromName: tpl.fromName,
      type: 'normal',
      conditions: tpl.conditions,
      reward: tpl.reward,
    }, 1, 3000);
    g = { ...g, missions: [...g.missions, m2] };
    // 초코 시트 + 바나나 속재료 (다음 주문 템플릿 POOL[0])
    const payload2: BakerWorkPayload = {
      ...SAMPLE_MET_PAYLOAD,
      layers: SAMPLE_MET_PAYLOAD.layers.map((l) => ({ ...l, sponge: 'choco' as const })),
      fillings: ['banana'],
    };
    const res2 = applyMissionCompletion(g, { missionId: m2.id, work: { title: '초코 바나나', payload: payload2 }, now: 4000 });
    expect(res2.result.ok).toBe(true);
    expect(res2.data.jobProgress[0].xp).toBe(20 + tpl.reward.xp);
    // 60을 넘기도록 추가 완료 (20 + 20 + 12*2 = 64)
    let cur = res2.data;
    for (let i = 0; i < 2; i++) {
      const mm = makeBakerMissionFromTemplate(cur.village.id, 1, {
        templateId: 'baker-berry',
        title: '딸기 속 케이크',
        icon: '🍓',
        fromName: '토토',
        type: 'normal',
        conditions: [{ key: 'filling', label: '딸기 속재료', icon: '🍓', value: 'strawberry', hint: '딸기 조각' }],
        reward: { coins: 25, xp: 12 },
      }, 1, 5000 + i * 1000);
      cur = { ...cur, missions: [...cur.missions, mm] };
      const r = applyMissionCompletion(cur, { missionId: mm.id, work: { title: '딸기', payload: SAMPLE_MET_PAYLOAD } });
      if (i === 0) {
        expect(r.result.leveledUp).toBe(false);
        expect(r.data.jobProgress[0].xp).toBe(52);
      }
      if (i === 1) {
        expect(r.result.ok).toBe(true);
        expect(r.result.newLevel).toBe(2);
        expect(r.result.leveledUp).toBe(true);
        expect(r.data.jobProgress[0].level).toBe(2);
      }
      cur = r.data;
    }
    expect(cur.jobProgress[0].xp).toBe(64);
    expect(checkInvariants(cur)).toEqual([]);
  });
});

describe('공통 해금(상점) 무결성', () => {
  it('잔액이 충분하면 코인을 정확히 빼고 해금한다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const res = unlockItem(g, 'stool'); // 15코인
    expect(res.ok).toBe(true);
    expect(res.data.village.coins).toBe(135);
    expect(res.data.itemUnlocks.some((u) => u.itemId === 'stool' && u.source === 'purchase')).toBe(true);
    expect(checkInvariants(res.data)).toEqual([]);
  });

  it('이미 열린 아이템은 다시 차감하지 않는다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const first = unlockItem(g, 'stool');
    const second = unlockItem(first.data, 'stool');
    expect(second.ok).toBe(false);
    expect(second.reason).toBe('already_unlocked');
    expect(second.data.village.coins).toBe(135);
  });

  it('잔액이 모자라면 해금하지 않고 잔액도 그대로다 (음수 불가)', () => {
    let g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    g = { ...g, village: { ...g.village, coins: 10 } };
    const res = unlockItem(g, 'sofa'); // 70코인
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('insufficient_coins');
    expect(res.data.village.coins).toBe(10);
    expect(res.data.itemUnlocks.some((u) => u.itemId === 'sofa')).toBe(false);
  });

  it('없는 아이템·기본 아이템은 상점에서 열 수 없다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    expect(unlockItem(g, 'unknown').reason).toBe('item_not_found');
    expect(unlockItem(g, 'oven').reason).toBe('not_for_sale');
  });
});

describe('배치(꾸미기) 규칙', () => {
  const base = () => createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
  const buildingId = (g: ReturnType<typeof base>) => g.buildings[0].id;

  it('방 밖·겹침·미해금은 놓을 수 없다', () => {
    const g = base();
    const table = ITEM_BY_ID.table_round; // 1x1
    expect(canPlace(g, buildingId(g), 'table_round', 0, 0, 0, 'floor').ok).toBe(true);
    // 기본 배치: 반죽대(1,0) 2x1, 오븐(6,0) 2x1, 테이블(7,2), 의자(8,2) ...
    expect(canPlace(g, buildingId(g), 'table_round', 1, 0, 0, 'floor').ok).toBe(false); // 반죽대와 겹침
    expect(canPlace(g, buildingId(g), 'table_round', 1, 0, 0, 'floor').reason).toBe('occupied');
    expect(canPlace(g, buildingId(g), 'table_round', 20, 0, 0, 'floor').ok).toBe(false);
    expect(canPlace(g, buildingId(g), 'table_round', 0, -1, 0, 'floor').ok).toBe(false);
    expect(canPlace(g, buildingId(g), 'balloon', 3, 1, 0, 'floor').reason).toBe('not_unlocked');
    expect(canPlace(g, buildingId(g), 'frame_croissant', 2, 1, 0, 'floor').reason).toBe('wrong_surface');
    expect(canPlace(g, buildingId(g), 'table_round', 2, 1, 0, 'wall').reason).toBe('wrong_surface');
    expect(table.size.w).toBe(1);
  });

  it('러그는 겹쳐도 되고 가구 위에 깔린다', () => {
    const g = base();
    // 러그는 blocks=false → 다른 가구와 겹침 허용
    const res = addPlacement(g, buildingId(g), 'rug_flower', 6, 2, 0, 'floor');
    expect(res.ok).toBe(true);
    // 같은 자리에 테이블(7,2)이 이미 있음 → 러그는 겹쳐도 추가 가능
    const res2 = addPlacement(g, buildingId(g), 'plant_monstera', 5, 4, 0, 'floor');
    expect(res2.ok).toBe(true);
  });

  it('추가·이동·회전·제거가 격자 규칙을 지킨다', () => {
    let g = base();
    g = unlockItem(g, 'table_long').data; // 상점 아이템 해금 후 배치
    const add = addPlacement(g, buildingId(g), 'table_long', 2, 1, 0, 'floor');
    expect(add.ok).toBe(true);
    const pid = add.placement!.placementId;
    // 2x1을 90도 회전하면 1x2 → 자리 확인
    const rot = rotatePlacement(add.data, pid);
    expect(rot.ok).toBe(true);
    expect(rot.data.placements.find((p) => p.placementId === pid)?.rotation).toBe(90);
    const fp = footprintOf(ITEM_BY_ID.table_long, 2, 1, 90);
    expect(fp.w).toBe(1);
    expect(fp.h).toBe(2);
    // 겹치는 자리로 이동 실패
    const blocked = movePlacement(rot.data, pid, 1, 0, 90);
    expect(blocked.ok).toBe(false);
    // 빈 자리로 이동 성공
    const moved = movePlacement(rot.data, pid, 4, 0, 90);
    expect(moved.ok).toBe(true);
    expect(moved.data.placements.find((p) => p.placementId === pid)?.y).toBe(0);
    // 제거
    const removed = removePlacement(moved.data, pid);
    expect(removed.placements.some((p) => p.placementId === pid)).toBe(false);
  });

  it('회전이 불가능한 소품은 회전하지 않는다', () => {
    const g = base();
    const add = addPlacement(g, buildingId(g), 'plant_monstera', 4, 4, 0, 'floor');
    expect(add.ok).toBe(true);
    const rot = rotatePlacement(add.data, add.placement!.placementId);
    expect(rot.ok).toBe(false);
    expect(rot.reason).toBe('not_rotatable');
  });

  it('벽 장식은 벽 슬롯에만 놓인다', () => {
    const g = base();
    const add = addPlacement(g, buildingId(g), 'frame_croissant', 4, 0, 0, 'wall');
    expect(add.ok).toBe(false); // 기본 배치에 창문(3~4)과 겹침
    const add2 = addPlacement(g, buildingId(g), 'frame_croissant', 5, 0, 0, 'wall');
    expect(add2.ok).toBe(true);
    expect(add2.placement?.surfaceId).toBe('wall');
  });

  it('테마(벽지·바닥)는 해금된 것만 바꿀 수 있다', () => {
    const g = base();
    const ok = applyTheme(g, buildingId(g), 'wp_mint');
    expect(ok.ok).toBe(true);
    expect(ok.data.buildings[0].interiorLayout.wallpaper).toBe('wp_mint');
    const locked = applyTheme(g, buildingId(g), 'wp_sky');
    expect(locked.ok).toBe(false);
    expect(locked.reason).toBe('not_unlocked');
    const notTheme = applyTheme(g, buildingId(g), 'oven');
    expect(notTheme.ok).toBe(false);
  });

  it('기본 배치로 되돌리면 원래 가구 구성이 복구된다', () => {
    let g = base();
    g = unlockItem(g, 'stool').data;
    const count0 = g.placements.length;
    const added = addPlacement(g, buildingId(g), 'stool', 3, 1, 0, 'floor').data;
    expect(added.placements.length).toBe(count0 + 1);
    const reset = resetLayout(added, buildingId(g), 1);
    expect(reset.placements.length).toBe(count0);
    expect(reset.placements.some((p) => p.itemId === 'stool')).toBe(false);
  });
});

describe('작품 앨범 관리', () => {
  it('이름을 바꾸면 다듬어지고 version이 오른다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const done = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '첫 쿠키', payload: SAMPLE_MET_PAYLOAD } }).data;
    const id = done.works[0].id;
    const renamed = renameWork(done, id, '  <반짝> 별쿠키  ');
    expect(renamed.works[0].title).toBe('반짝 별쿠키');
    expect(renamed.works[0].version).toBe(2);
  });

  it('작품을 지우면 그 작품을 가리키던 배치도 안전하게 정리된다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const done = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '첫 쿠키', payload: SAMPLE_MET_PAYLOAD } }).data;
    const workId = done.works[0].id;
    const withRef = {
      ...done,
      placements: [
        ...done.placements,
        {
          placementId: 'pl-ref',
          villageId: done.village.id,
          buildingId: done.buildings[0].id,
          itemId: null,
          workId,
          x: 5,
          y: 0,
          rotation: 0 as const,
          variant: 'default',
          surfaceId: 'wall' as const,
        },
      ],
    };
    const after = deleteWork(withRef, workId);
    expect(after.works).toHaveLength(0);
    expect(after.placements.some((p) => p.workId === workId)).toBe(false);
    expect(checkInvariants(after)).toEqual([]);
  });

  it('자유 창작 XP는 처음 한 번만 준다', () => {
    const g = createInitialGame(1, '마을', 'baker', '하늘이', CANNED_SLOT_TEST);
    const a = applyFreeWork(g, SAMPLE_MET_PAYLOAD, '자유 쿠키 1');
    expect(a.result.ok).toBe(true);
    expect(a.result.xpGained).toBe(5);
    expect(a.data.jobProgress[0].xp).toBe(5);
    const b = applyFreeWork(a.data, SAMPLE_MET_PAYLOAD, '자유 쿠키 2');
    expect(b.result.ok).toBe(true);
    expect(b.result.xpGained).toBe(0);
    expect(b.data.works).toHaveLength(2);
    expect(b.data.village.coins).toBe(g.village.coins);
  });
});

describe('백업 내보내기 · 가져오기 검증', () => {
  const makePlayed = () => {
    const g = createInitialGame(1, '초록빛 마을', 'baker', '하늘이', CANNED_SLOT_TEST, 1000);
    const done = applyMissionCompletion(g, { missionId: g.missions[0].id, work: { title: '분홍 딸기 쿠키', payload: SAMPLE_MET_PAYLOAD }, now: 2000 }).data;
    return unlockItem(done, 'stool').data;
  };

  it('내보내고 다시 불러오면 내용이 그대로 보존된다', () => {
    const g = makePlayed();
    const backup = buildBackup(g, 5000);
    const text = JSON.stringify(backup);
    const parsed = parseBackupText(text, { targetSlotId: 2 });
    expect(parsed.ok).toBe(true);
    expect(parsed.backup).toBeDefined();
    const imported = importBackupToData(parsed.backup!, 2, 6000);
    expect(imported.slot.slotId).toBe(2);
    expect(imported.settings.slotId).toBe(2);
    expect(imported.village.name).toBe(g.village.name);
    expect(imported.village.coins).toBe(g.village.coins);
    expect(imported.works).toHaveLength(1);
    expect(imported.works[0].title).toBe(g.works[0].title);
    expect(imported.works[0].payload).toEqual(g.works[0].payload);
    expect(imported.placements).toHaveLength(g.placements.length);
    expect(imported.itemUnlocks.some((u) => u.itemId === 'stool')).toBe(true);
    expect(imported.residents).toHaveLength(g.residents.length);
    expect(imported.missions).toHaveLength(g.missions.length);
    expect(imported.missions.find((m) => m.templateId === 'baker-first')?.status).toBe('completed');
    // 모든 레코드가 새 슬롯의 마을/건물/작품을 가리킨다 (유령 참조 없음)
    for (const p of imported.placements) {
      expect(imported.buildings.some((b) => b.id === p.buildingId)).toBe(true);
      if (p.workId) expect(imported.works.some((w) => w.id === p.workId)).toBe(true);
      if (p.itemId) expect(imported.itemUnlocks.some((u) => u.itemId === p.itemId)).toBe(true);
    }
    expect(checkInvariants(imported)).toEqual([]);
  });

  it('손상된 JSON·잘못된 형식·큰 파일을 거부한다', () => {
    expect(parseBackupText('{not json').ok).toBe(false);
    expect(parseBackupText('').ok).toBe(false);
    expect(parseBackupText('x'.repeat(2_100_001)).ok).toBe(false);
    expect(validateBackupObject({ format: 'other', schemaVersion: 1 }).ok).toBe(false);
    expect(validateBackupObject(null).ok).toBe(false);
    expect(validateBackupObject([]).ok).toBe(false);
  });

  it('내용 변조(음수 코인·없는 아이템·유령 작품 참조·알 수 없는 조건)를 거부한다', () => {
    const g = makePlayed();
    const mk = () => JSON.parse(JSON.stringify(buildBackup(g, 7000)));
    const negative = mk();
    negative.data.village.coins = -50;
    expect(validateBackupObject(negative).ok).toBe(false);

    const badItem = mk();
    badItem.data.placements[0].itemId = 'faust_sword';
    expect(validateBackupObject(badItem).ok).toBe(false);

    const ghostWork = mk();
    ghostWork.data.placements[0].itemId = null;
    ghostWork.data.placements[0].workId = 'w-does-not-exist';
    expect(validateBackupObject(ghostWork).ok).toBe(false);

    const badCond = mk();
    badCond.data.missions[0].concreteConditions = [{ key: 'put-everything', label: '다 넣기', icon: '?', value: 1, hint: '?' }];
    expect(validateBackupObject(badCond).ok).toBe(false);

    const badJob = mk();
    badJob.data.village.unlockedJobs = ['wizard'];
    expect(validateBackupObject(badJob).ok).toBe(false);

    const badVersion = mk();
    badVersion.schemaVersion = 99;
    expect(validateBackupObject(badVersion).ok).toBe(false);

    const protoJson = JSON.stringify(buildBackup(g, 7000)).replace('"village":{', '"village":{"__proto__":{"polluted":true},');
    expect(validateBackupObject(JSON.parse(protoJson)).ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const tooManyWorks = mk();
    tooManyWorks.data.works = Array.from({ length: 201 }, (_, i) => ({ ...tooManyWorks.data.works[0], id: `w${i}` }));
    expect(validateBackupObject(tooManyWorks).ok).toBe(false);

    const badVolume = mk();
    badVolume.settings.musicVolume = 5;
    expect(validateBackupObject(badVolume).ok).toBe(false);
  });
});

describe('주문 템플릿 — 창의적 자유도 보장', () => {
  it('첫 주문은 꼭 필요한 조건이 3개다 (나머지는 자유)', () => {
    expect(FIRST_BAKER_ORDER.conditions).toHaveLength(3);
    expect(FIRST_BAKER_ORDER.conditions.map((c) => c.key).sort()).toEqual(['cream', 'filling', 'layers']);
    expect(validateMissionConditions(FIRST_BAKER_ORDER.conditions)).toBe(true);
  });

  it('모든 다음 주문은 조건이 1~3개이고 레시피·재료와 일치한다', () => {
    expect(POOL.length).toBeGreaterThanOrEqual(5);
    for (const tpl of POOL) {
      expect(tpl.conditions.length).toBeGreaterThanOrEqual(1);
      expect(tpl.conditions.length).toBeLessThanOrEqual(3);
      expect(validateMissionConditions(tpl.conditions)).toBe(true);
      expect(tpl.reward.coins).toBeGreaterThan(0);
      expect(tpl.reward.xp).toBeGreaterThan(0);
      for (const c of tpl.conditions) expect(c.hint.length).toBeGreaterThan(3);
    }
  });

  it('조건 개수가 0개거나 3개면 잘못된 주문으로 본다', () => {
    expect(validateMissionConditions([])).toBe(false);
    expect(
      validateMissionConditions([
        { key: 'shape', label: 'a', icon: 'a', value: 'cookie', hint: 'a' },
        { key: 'cream', label: 'b', icon: 'b', value: 'pink', hint: 'b' },
        { key: 'dough', label: 'c', icon: 'c', value: 'butter', hint: 'c' },
      ]),
    ).toBe(false);
    expect(validateMissionConditions([{ key: 'shape', label: 'a', icon: 'a', value: 'dragon', hint: 'a' }])).toBe(false);
  });
});
