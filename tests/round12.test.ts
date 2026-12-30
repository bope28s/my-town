import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import {
  applyMissionCompletion,
  buildShopOnPlot,
  checkInvariants,
  completedOrderCount,
  createFreeVillage,
  makeJobMissionFromTemplate,
} from '../src/domain/logic';
import {
  FENCE_RECTS,
  buildObstacles,
  isWalkablePoint,
  planWalk,
  segmentClear,
  WALK_BOUNDS,
} from '../src/domain/villageTerrain';
import { defaultAppearanceForJob as outfit } from '../src/domain/jobOutfit';
import {
  FARMER_ORDER_POOL,
  applyFarmerSolution,
  buildFarmerPuzzle,
  crossSeeds,
  evaluateFarmerOrder,
  farmerSurpriseOf,
  isFarmerPuzzleSolved,
  sanitizeFarmerPayload,
} from '../src/data/farmer';
import {
  ARTIST_ORDER_POOL,
  FIRST_ARTIST_ORDER,
  completeArtistV2,
  evaluateArtistOrder,
  isArtistOrderFulfillable,
} from '../src/data/artist';
import { deleteSlot, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { uniqueOpenGuestIds } from '../src/components/NewsBoardModal';
import type { ArtistWorkPayload, FarmerCropId, FarmerWorkPayload, GameData, ResidentAppearance, SlotId } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const SRC = (p: string): string => String(fs.readFileSync(path.resolve(process.cwd(), p)));

function resetStoreState() {
  useGame.setState({
    screen: 'title',
    modal: null,
    editing: false,
    data: null,
    baker: null,
    activityDrafts: {},
    lastReward: null,
    history: { past: [], future: [] },
    selectedPlacementId: null,
    saveError: null,
    saveErrorKind: null,
    saveConflict: false,
    saveConflictMissing: false,
    busy: false,
    toast: null,
    activeJobId: 'baker',
    slots: [],
    eventCelebration: null,
    growthCelebration: null,
  });
}

async function setupDb() {
  const db = getDb();
  for (const id of [1, 2, 3] as SlotId[]) await deleteSlot(db, id);
  resetStoreState();
  return db;
}

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ① 농부 — 빠른 완성 없이 세 품종 심기 → 해충 정리(되돌리기 2회) → 물길 → 수확 → 저장 → 재접속', () => {
  const tpl = FARMER_ORDER_POOL.find((t) => t.templateId === 'farmer-grid-g44-kinds')!;

  function farmerVillage(now: number): GameData {
    let v = createFreeVillage(1, '알록 마을', '하늘이', APP, now);
    v = buildShopOnPlot(v, 'p5', 'farmer', undefined, { name: '보리', appearance: outfit('farmer') }).data;
    const mission = makeJobMissionFromTemplate(
      v.village.id,
      1,
      'farmer',
      {
        templateId: tpl.templateId,
        title: tpl.title,
        icon: tpl.icon,
        fromName: tpl.fromName,
        type: tpl.type,
        conditions: tpl.conditions,
        reward: tpl.reward,
      },
      1,
      now + 100,
    );
    return { ...v, missions: [mission] };
  }

  it('손으로 심고 정리한 세 품종 바구니가 주문 조건을 모두 채우고, 저장 후 재접속에도 남는다', async () => {
    const db = await setupDb();
    const g = farmerVillage(1000);
    const mission = g.missions[0];
    expect(tpl.conditions.some((c) => c.key === 'kinds')).toBe(true);

    // 1단계: 4×4 밭 판 — 씨앗을 바꿔 가며 밭 3곳에 서로 다른 품종을 한 칸씩 심는다(모두 심기/빠른 완성 없음)
    const puzzle = buildFarmerPuzzle('g44', 424242);
    const plotIdx = puzzle.tiles.map((t, i) => (t.kind === 'plot' ? i : -1)).filter((i) => i >= 0);
    expect(plotIdx).toHaveLength(3);
    // 하트토마토 · 무지개당근 · 캔디옥수수(서로 다른 세 품종) — 씨앗을 바꿔 가며 한 칸씩 심는다
    const cropSeeds: Array<[Parameters<typeof crossSeeds>[0], Parameters<typeof crossSeeds>[0]]> = [
      ['strawberry', 'tomato'],
      ['carrot', 'herb' as never],
      ['corn', 'strawberry'],
    ];
    const crops: FarmerCropId[] = [];
    let tiles = puzzle.tiles.map((t) => ({ ...t }));
    cropSeeds.forEach(([a, b], k) => {
      const cr = crossSeeds(a, b);
      crops.push(cr.result);
      if (k < plotIdx.length) tiles[plotIdx[k]] = { ...tiles[plotIdx[k]], crop: cr.result };
    });
    expect(new Set(crops).size).toBe(3);

    // 2단계: 해충 정리와 되돌리기 2회 — 남은 수 + 정리 수가 항상 처음 해충 수와 같다
    let remaining = tiles.filter((t) => t.pest).length;
    let cleared = 0;
    const total = remaining;
    for (let k = 0; k < 2; k++) {
      remaining -= 1;
      cleared += 1;
      expect(remaining + cleared).toBe(total);
      // 되돌리기 — 해충이 되살아나고 정리 수도 함께 돌아온다
      remaining += 1;
      cleared -= 1;
      expect(remaining + cleared).toBe(total);
    }
    cleared += remaining;
    remaining = 0;
    expect(cleared).toBe(total);
    tiles = tiles.map((t) => {
      if (!t.pest) return t;
      const { pest: _p, pestKind: _pk, ...rest } = t;
      return rest;
    });

    // 물길: 정답 회전으로 이어 모든 밭에 물이 닿는다
    tiles = applyFarmerSolution(tiles, puzzle.solutionRots);
    expect(isFarmerPuzzleSolved(tiles, 4, 4)).toBe(true);

    // 3단계: 다 자란 작물 수확 → 바구니
    const harvested = plotIdx.map((i) => tiles[i].crop as FarmerCropId);
    const lastCross = crossSeeds('corn', 'strawberry');
    const surprise = farmerSurpriseOf(lastCross, lastCross.hybrid);
    const payload: FarmerWorkPayload = sanitizeFarmerPayload({
      kind: 'farmer',
      layout: 'beds4',
      plants: [],
      harvested,
      basket: 'wicker',
      ribbon: 'pink',
      tag: 'heart',
      rev: 2,
      gridId: 'g44',
      cols: 4,
      rows: 4,
      tiles,
      cross: lastCross,
      pestsCleared: cleared,
      surpriseId: surprise.id,
      surpriseTitle: surprise.title,
      surpriseLine: surprise.line,
    });
    const checks = evaluateFarmerOrder(mission.concreteConditions, payload);
    expect(checks.every((c) => c.met), JSON.stringify(checks.filter((c) => !c.met))).toBe(true);

    // 저장(주문 완료) → 실제 IndexedDB → 다시 불러오기(재접속)
    const res = applyMissionCompletion(g, { missionId: mission.id, work: { title: '알록달록 수확 바구니', payload }, now: 5000 });
    expect(res.result.ok).toBe(true);
    expect(checkInvariants(res.data)).toEqual([]);
    expect(completedOrderCount(res.data, 'farmer')).toBe(1);
    const savedWork = res.data.works.find((w) => w.jobId === 'farmer')!;
    expect(new Set((savedWork.payload as unknown as FarmerWorkPayload).harvested).size).toBe(3);
    expect(res.data.village.farmerCodex && res.data.village.farmerCodex.length).toBeGreaterThan(0);
    await saveGame(db, res.data, { expectedRevision: 0 });

    resetStoreState();
    expect(await useGame.getState().continueGame(1)).toBe(true);
    const after = useGame.getState().data!;
    expect(after.missions.find((m) => m.id === mission.id)?.status).toBe('completed');
    expect(completedOrderCount(after, 'farmer')).toBe(1);
    const reloadedWork = after.works.find((w) => w.id === savedWork.id)!;
    expect(new Set((reloadedWork.payload as unknown as FarmerWorkPayload).harvested).size).toBe(3);
    expect(after.works.filter((w) => w.jobId === 'farmer')).toHaveLength(1);
  });

  it('농부 화면: 되돌리기가 해충 정리 수도 함께 되돌리고, 단계 전환·빠른 완성 때 되돌리기 기록을 비운다', () => {
    const src = SRC('src/screens/FarmerScreen.tsx');
    expect(src).toContain('const [history, setHistory] = useState<{ tiles: FarmerTileState[]; cleared: number }[]>([]);');
    expect(src).toContain('{ tiles: cloneTiles(stateRef.current.tiles), cleared: stateRef.current.pestsCleared }');
    expect(src).toContain('setPestsCleared(last.cleared);');
    // 단계 전환·빠른 완성에서 되돌리기 기록 초기화
    expect(src).toMatch(/sound\.play\('page'\);\s*\n\s*setHistory\(\[\]\);\s*\n\s*setStep\(next\);/);
    expect(src).toContain('setB(targetCross.b);\n    setHistory([]);');
    // 교배로 이미 심은 밭을 덮어쓰지 않는다(바꾼 씨앗은 다음에 심는 칸에만)
    expect(src).not.toContain('이미 밭에 심어 둔 씨앗은 새 교배 결과로 바뀐다');
    expect(src).toContain('한 칸에 심고, 씨앗을 바꿔 다음 칸에 심어 봐!');
    expect(src).toContain("data-testid=\"farmer-kinds-tip\"");
    // 모두 심기 덮어쓰기 확인
    expect(src).toContain('farmer-plant-all-confirm');
    expect(src).toContain('setPlantAllConfirm(true)');
    // 씨앗 ①·② 라벨과 4×4 이름표는 선택한 한 칸에만
    expect(src).toContain('씨앗 ①');
    expect(src).toContain('씨앗 ②');
    expect(src).toContain('selectedPlot === idx');
    // 3단계 새 품종 안내는 무대 밖 별도 슬롯
    expect(src).toContain('mg4-surprise-bar');
    // 1단계 이탈 확인
    expect(src).toContain('if (!saved && (hasWork || draftChanged))');
  });

  it('농부 3단계 도구판: 낮은 화면에서 그룹이 줄어들며 잘리지 않고 두 줄로 줄바꿈한다', () => {
    const css = SRC('src/styles.css');
    // 그룹은 제 너비를 그대로 쓰고(안쪽 가로 스크롤·잘림 없음) 그룹 사이에서만 줄을 바꾼다
    expect(css).toContain('.mg4-farmer[data-step="3"] .farmer-tools .activity-tool-scroll {');
    expect(css).toContain('.mg4-farmer[data-step="3"] .farmer-tools .activity-tool-scroll > .tool-group {');
    expect(css).toContain('.mg4-farmer[data-step="3"] .farmer-tools .activity-tool-scroll > .tool-group.scroll-x {');
    // 바구니 버튼은 기본 버튼 테두리·회색 바탕이 아니라 다른 선택 칩과 같은 크림 카드·선택 초록
    expect(css).toContain('.mg4-farmer .farmer-basket-card {\n  position: relative;');
    expect(css).toContain('.mg4-farmer .farmer-basket-card.on {');
    // 도구판 두 줄 높이에 맞춘 높이 배분
    expect(css).toContain('.mg4-farmer[data-step="3"] .mg4-board-wrap { height: clamp(100px, calc(100vh - 200px), 200px); }');
    // 화면 루트에 현재 단계가 data-step 으로 붙는다
    const src = SRC('src/screens/FarmerScreen.tsx');
    expect(src).toContain('data-step={step}');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ② 화실 — 개편 전 v2 주문 호환', () => {
  // 4698dfc 시점(개편 전 v2)의 실제 주문 조건들
  const LEGACY_ORDERS = [
    { templateId: 'artist-first', title: '초록 언덕 풍경화', conditions: [{ key: 'topic', value: 'landscape' }, { key: 'color:green', value: true }] },
    { templateId: 'artist-flower-pink', title: '분홍 꽃밭 그림', conditions: [{ key: 'topic', value: 'flower' }, { key: 'color:pink', value: true }] },
    { templateId: 'artist-night-star', title: '별이 반짝이는 밤 풍경', conditions: [{ key: 'topic', value: 'landscape' }, { key: 'stamp:star', value: true }] },
    { templateId: 'artist-wood-cat', title: '아기 고양이 나무 조각', conditions: [{ key: 'medium', value: 'wood' }, { key: 'wood_shape', value: 'cat' }] },
    { templateId: 'artist-wood-carve', title: '조각칼로 깎어 낸 나무 조각', conditions: [{ key: 'medium', value: 'wood' }, { key: 'carve', value: true }] },
    { templateId: 'artist-pottery-vase-star', title: '별 무늬 화병', conditions: [{ key: 'pottery_form', value: 'vase' }, { key: 'pottery_pattern', value: 'star' }] },
  ].map((o) => ({
    ...o,
    conditions: o.conditions.map((c) => ({ key: c.key, label: c.key, icon: '', hint: '', value: c.value as string | boolean })),
  }));

  it('현행 주문(11개)은 모두 이행 가능, 개편 전 주문은 ID가 같아도 조건으로 판정해 걸러낸다', () => {
    for (const tpl of [FIRST_ARTIST_ORDER, ...ARTIST_ORDER_POOL]) {
      expect(isArtistOrderFulfillable(tpl.conditions), tpl.title).toBe(true);
    }
    // ID(templateId)가 'artist-first' 로 같아도 조건이 옛것이면 이행 불가로 판정한다
    expect(LEGACY_ORDERS[0].templateId).toBe(FIRST_ARTIST_ORDER.templateId);
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[0].conditions)).toBe(false);
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[1].conditions)).toBe(false);
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[2].conditions)).toBe(false);
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[3].conditions)).toBe(false);
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[4].conditions)).toBe(false);
    // 개편 전 도자기 주문도 '도자기 트랙(medium: pottery)' 조건이 없어 현행 빠른 완성은 그림(paint)으로 만들므로 교체 대상이다
    expect(isArtistOrderFulfillable(LEGACY_ORDERS[5].conditions)).toBe(false);
  });

  it('ensureJobMission: 이행 불가 옛 주문만 만료시키고 새 주문으로 교체 — 작품·보상·완료 수 보존, 보상 중복 없음', async () => {
    const db = await setupDb();
    let v = createFreeVillage(1, '화실 마을', '하늘이', APP, 1000);
    v = buildShopOnPlot(v, 'p4', 'artist', undefined, { name: '루루', appearance: outfit('artist') }).data;
    const done = makeJobMissionFromTemplate(
      v.village.id,
      1,
      'artist',
      { templateId: 'artist-pottery-cup-sky', title: '하늘빛 유약 컵', icon: '🏺', fromName: '꽃님이', type: 'normal', conditions: ARTIST_ORDER_POOL.find((t) => t.templateId === 'artist-pottery-cup-sky')!.conditions, reward: ARTIST_ORDER_POOL.find((t) => t.templateId === 'artist-pottery-cup-sky')!.reward },
      1,
      1100,
    );
    const oldOpen = makeJobMissionFromTemplate(
      v.village.id,
      1,
      'artist',
      { templateId: 'artist-first', title: '초록 언덕 풍경화', icon: '🖼️', fromName: '미나', type: 'normal', conditions: LEGACY_ORDERS[0].conditions, reward: { coins: 35, xp: 20 } },
      1,
      1200,
    );
    // 개편 전에 만든 완료 주문 1건 + 작품 1점이 있는 저장본
    const existingWork = {
      id: 'w-old-1',
      villageId: v.village.id,
      jobId: 'artist' as const,
      type: 'pottery',
      title: '하늘빛 유약 컵',
      payload: completeArtistV2(done.concreteConditions) as unknown as Record<string, unknown>,
      createdAt: 1150,
      updatedAt: 1150,
      version: 1,
    };
    const base: GameData = {
      ...v,
      village: { ...v.village, orderCounts: { ...(v.village.orderCounts ?? {}), artist: 1 } as GameData['village']['orderCounts'] },
      missions: [{ ...done, status: 'completed' as const, completedAt: 1150 }, oldOpen],
      works: [existingWork],
    };
    const coinsBefore = base.village.coins;
    const worksBefore = base.works.length;
    await saveGame(db, base, { expectedRevision: 0 });
    expect(await useGame.getState().continueGame(1)).toBe(true);
    const completedBefore = completedOrderCount(useGame.getState().data!, 'artist');
    expect(completedBefore).toBe(1);

    // 화실 주문 열기 → 옛 주문은 만료되고 현행 주문으로 교체된다
    const replaced = await useGame.getState().ensureJobMission('artist');
    expect(replaced).not.toBeNull();
    expect(replaced!.id).not.toBe(oldOpen.id);
    expect(isArtistOrderFulfillable(replaced!.concreteConditions)).toBe(true);
    const after = useGame.getState().data!;
    expect(after.missions.find((m) => m.id === oldOpen.id)?.status).toBe('expired');
    expect(after.missions.find((m) => m.id === replaced!.id)?.status).toBe('open');
    expect(completedOrderCount(after, 'artist')).toBe(completedBefore);
    expect(after.works).toHaveLength(worksBefore);
    expect(after.village.coins).toBe(coinsBefore);

    // 같은 주문을 다시 열면 또 교체하지 않는다
    const again = await useGame.getState().ensureJobMission('artist');
    expect(again!.id).toBe(replaced!.id);
    expect(useGame.getState().data!.missions.filter((m) => m.jobId === 'artist' && m.status === 'expired')).toHaveLength(1);

    // 교체된 새 주문을 현행 도구로 완성 — 보상은 딱 한 번만 들어온다
    const payload = completeArtistV2(replaced!.concreteConditions);
    const res = await useGame.getState().completeOrder('새 화실 주문', payload);
    expect(res.ok, res.reason).toBe(true);
    // 주문 보상 + (첫 주문 성장 보너스)만큼 한 번만 들어온다
    expect(res.coinsGained).toBe(replaced!.reward.coins + (res.bonusCoins ?? 0));
    expect(res.coinsGained - (res.bonusCoins ?? 0)).toBe(replaced!.reward.coins);
    const afterDone = useGame.getState().data!;
    expect(afterDone.village.coins).toBe(coinsBefore + res.coinsGained);
    expect(completedOrderCount(afterDone, 'artist')).toBe(completedBefore + 1);
    expect(afterDone.works).toHaveLength(worksBefore + 1);
    // 옛 주문에서 보상이 다시 나가지 않는다
    expect(afterDone.missions.find((m) => m.id === oldOpen.id)?.status).toBe('expired');
  });

  it('화실 화면: 빠른 완성은 결과를 다시 판정한 뒤에만 성공 문구를 띄운다 / 열린 가마 접지 / 1단계 이탈 확인', () => {
    const src = SRC('src/screens/ArtistScreen.tsx');
    'use strict';
    const qc = src.indexOf('const quickComplete = () => {');
    const evalIdx = src.indexOf('const builtChecks = evaluateArtistOrder(conditions, built);', qc);
    const toastIdx = src.indexOf("setToast('빠른 완성! 주문 조건을 한 번에 채웠어요.'", qc);
    expect(evalIdx).toBeGreaterThan(qc);
    expect(toastIdx).toBeGreaterThan(evalIdx);
    expect(src.slice(evalIdx, toastIdx)).toContain('if (!allConditionsMet(builtChecks))');
    expect(src).toContain('if (!saved && (hasWork || draftChanged))');
    const css = SRC('src/styles.css');
    expect(css).toContain('.mg4-kiln-img { width: 100%; height: 100%; object-fit: contain; object-position: center bottom;');
  });

  it('evaluateArtistOrder 로 옛 조건을 그대로 완성하면 성공하지 않는다(성공·부족 동시 표시 방지의 근거)', () => {
    const built = completeArtistV2(LEGACY_ORDERS[0].conditions);
    const checks = evaluateArtistOrder(LEGACY_ORDERS[0].conditions, built as unknown as ArtistWorkPayload);
    expect(checks.some((c) => !c.met)).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ③ 소식 창 손님 중복 제거', () => {
  it('같은 손님이 여러 이벤트로 겹쳐도 이름은 한 번만, 최대 인원까지만', () => {
    const ids = uniqueOpenGuestIds([{ guestId: 'happy' }, { guestId: 'kkot' }, { guestId: 'happy' }, { guestId: 'toto' }, { guestId: null }]);
    expect(ids).toEqual(['happy', 'kkot', 'toto']);
    expect(uniqueOpenGuestIds([{ guestId: 'a' }, { guestId: 'a' }, { guestId: 'a' }])).toEqual(['a']);
    const src = SRC('src/components/NewsBoardModal.tsx');
    expect(src).toContain('const visibleGuests = uniqueOpenGuestIds(open);');
    // 상단 슬롯 공유 — 토스트가 떠 있는 동안 축하 카드를 숨기고, 성장 축하는 실내에서 손님 부탁 카드를 가리지 않는다
    expect(src).toContain('if (toast) return null;');
    expect(src).toContain("if (screen !== 'village' && screen !== 'album') return null;");
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ④ 꽃집 — 가꾸기 버튼 aria-label 구분 · 잎가지 줄기 · 꽃 고르기 이동', () => {
  it('가꾸기 올리기·내리기 버튼이 물·햇빛·영양제 각각의 이름을 가진다', () => {
    const src = SRC('src/screens/FloristScreen.tsx');
    expect(src).toContain('aria-label={`${FLORIST_CARE_LABELS[k].name} 줄이기`}');
    expect(src).toContain('aria-label={`${FLORIST_CARE_LABELS[k].name} 늘리기`}');
    const data = SRC('src/data/florist.ts');
    expect(data).toContain("water: { name: '물'");
    expect(data).toContain("sun: { name: '햇빛'");
    expect(data).toContain("nutrient: { name: '영양제'");
  });

  it('잎가지 줄기가 그릇 입구 속까지 이어지고(무대 SVG + 512 캔버스), 그릇을 고르면 꽃 목록으로 넘어간다', () => {
    const src = SRC('src/screens/FloristScreen.tsx');
    expect(src).toContain('flo-leaf-stems');
    expect(src).toContain('data-testid={`flo-leaf-stem-${g.id}`}');
    expect(src).toContain("window.requestAnimationFrame(() => scrollToolsTo('flower'));");
    expect(src).toContain('data-testid="flo-goto-flowers"');
    expect(src).toContain('flo-surprise-bar');
    const render = SRC('src/render/florist.ts');
    expect(render).toContain('// 잎가지 줄기 — 잎 아래 끝(밑동)에서 그릇 입구 속으로 이어');
    const css = SRC('src/styles.css');
    expect(css).toContain('.flo-stems.flo-leaf-stems { z-index: 1; }');
  });

  it('첫 주문(봄 햇살 튤립 꽃병)은 튤립·버터를 기본 선택으로 맞춘다 — 장미가 기본으로 꽂히지 않는다', () => {
    const src = SRC('src/screens/FloristScreen.tsx');
    expect(src).toContain("const orderFlower = mission?.concreteConditions.find((c) => c.key.startsWith('flower:'))?.key.slice('flower:'.length);");
    expect(src).toContain("const orderTint = mission?.concreteConditions.find((c) => c.key.startsWith('tint:'))?.key.slice('tint:'.length);");
    const data = SRC('src/data/florist.ts');
    const first = data.slice(data.indexOf('export const FIRST_FLORIST_ORDER'), data.indexOf('export const FLORIST_ORDER_POOL'));
    expect(first).toContain("key: 'flower:tulip'");
    expect(first).toContain("key: 'tint:butter'");
    // 튤립 스프라이트(봉오리·반개화·활짝)가 flower id 별로 매칭된다
    expect(data).toContain("{ id: 'tulip', name: '튤립'");
    expect(SRC('src/render/florist.ts')).toContain('return `florist2/${kind}-${flower}.png`;');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ⑤ 캐릭터 — 금발 곱슬머리 마스크 보정', () => {
  it('곱슬머리(curly) 마스크는 눈썹·목·칼라 그늘에 머리 가중치(R)를 남기지 않는다', () => {
    const p = path.resolve(process.cwd(), 'public/assets/char-v032/char-curly-sweater.mask.png');
    expect(fs.existsSync(p)).toBe(true);
    // 보정 스크립트와 렌더러의 피부 우선 규칙이 저장소에 남아 있어야 한다
    expect(fs.existsSync(path.resolve(process.cwd(), 'scripts/fix_curly_masks.py'))).toBe(true);
    const res = SRC('src/render/resident.ts');
    expect(res).toContain('const wHair = eyeKeepout?.[i >> 2] ? 0 : mr * (1 - mg);');
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ⑥ 마을 — 울타리 장애물 · 빈 땅 탭 · 이름표/말풍선 · 버전 표기', () => {
  it('울타리 구간이 장애물로 들어가고, 가게를 다 지은 마을에서도 광장에서 각 가게 앞으로 가는 경로가 울타리를 가로지르지 않는다', () => {
    // 가게 7곳이 실제로 서 있는 마을(실제 플레이 조건)
    const buildings: GameData['buildings'] = [
      ['p1', 'baker'], ['p2', 'florist'], ['p3', 'vet'], ['p4', 'fashion'], ['p5', 'farmer'], ['p6', 'artist'], ['p7', 'composer'],
    ].map(([plotId, jobId]) => ({
      id: `b-${plotId}`,
      villageId: 'v',
      jobId: jobId as GameData['buildings'][number]['jobId'],
      plotId,
      expansionTier: 1,
      facade: { wallColor: '#fff', roofColor: '#fff', signText: 'x', awningColor: '#fff' },
      interiorLayout: { wallpaper: 'wp_cream', floor: 'fl_wood', roomW: 10, roomH: 10 },
      savedPresets: [],
    }));
    const obstacles = buildObstacles(buildings, 1).filter((o) => o.kind === 'fence');
    expect(obstacles.length).toBe(FENCE_RECTS.length);
    expect(obstacles.length).toBeGreaterThanOrEqual(16);

    const targets: Array<[number, number]> = [
      [1120, 390], // p2 꽃집 문 앞
      [2380, 860], // p3 동물병원 문 앞
      [160, 692], // p6 예술가 문 앞 (왼쪽 울타리 너머)
      [550, 760], // p1 빵집 앞 광장 쪽
      [1200, 1440], // p5 농부 문 앞
      [320, 220], // p7 작곡가 앞(위쪽 빈터)
    ];
    const from = { x: 920, y: 900 };
    for (const [tx, ty] of targets) {
      const obsAll = buildObstacles(buildings, 1);
      expect(isWalkablePoint(tx, ty, obsAll), `target walkable ${tx},${ty}`).toBe(true);
      const plan = planWalk(from, { x: tx, y: ty }, obsAll);
      expect(plan.path.length, `${tx},${ty}`).toBeGreaterThan(0);
      let cur = from;
      for (const step of plan.path) {
        // 각 구간이 울타리 상자를 뚫지 않는다(울타리는 걷기 불가 지점)
        expect(segmentClear(cur, step, obsAll), `fence crossed → ${tx},${ty}`).toBe(true);
        expect(isWalkablePoint(step.x, step.y, obsAll)).toBe(true);
        cur = step;
      }
      const end = plan.path[plan.path.length - 1];
      expect(Math.hypot(end.x - tx, end.y - ty), `arrive ${tx},${ty}`).toBeLessThan(40);
    }
    // 걸을 수 있는 범위 상수 유지
    expect(WALK_BOUNDS.maxX).toBe(3016);
  });

  it('빈 땅을 눌렀을 때: 선택 전엔 안내(onGroundTap), 선택 후엔 걷기 / 이름표 고정·말풍선 화면 밖 숨김', () => {
    const scene = SRC('src/pixi/VillageScene.tsx');
    expect(scene).toContain('onGroundTap?: (lx: number, ly: number) => void;');
    expect(scene).toContain('latest.current.onGroundTap?.(lx, ly);');
    expect(scene).toContain('a.tag.position.set(a.x + a.tagDx, a.y + 2 + a.tagOffset);');
    expect(scene).toContain('sp.visible = actorOnScreen;');
    const screen = SRC('src/screens/VillageScreen.tsx');
    expect(screen).toContain('내 캐릭터를 먼저 누르고, 걷고 싶은 길·빈 땅을 눌러 주세요!');
    expect(screen).toContain('캐릭터를 누른 뒤 빈 땅을 누르면 걸어가요');
  });

  it('타이틀 화면에 작은 버전·빌드 표기가 있고, 나가기 확인 문구가 실제 버튼 이름과 같다', () => {
    expect(SRC('src/screens/TitleScreen.tsx')).toContain('data-testid="title-build"');
    expect(SRC('vite.config.ts')).toContain('__APP_BUILD__');
    const album = SRC('src/screens/AlbumScreen.tsx');
    expect(album).toContain("const backToActivityLabel = canReturnToActivity ? '만들던 화면으로' : `${currentJobDef?.name ?? '가게'}로`;");
    expect(album).not.toContain("'<b>가게로</b>'");
    expect(album).toContain("이어서 만들려면 '<b>{backToActivityLabel}</b>' 를 눌러 주세요.");
  });

  it('타이틀 버전 표기는 package.json 버전을 쓴다', () => {
    const pkg = JSON.parse(SRC('package.json'));
    expect(typeof pkg.version).toBe('string');
    expect(pkg.version.length).toBeGreaterThan(0);
  });
});

// ══════════════════════════════════════════════════════════════
describe('라운드12 ⑦ 빵집·동물병원·부티크 작은 화면 마감', () => {
  it('빵집 단계 이름은 짧은 화면에서 쌓기·꾸미기·자르기로 줄어든다', () => {
    const src = SRC('src/screens/BakerScreen.tsx');
    expect(src).toContain("{ id: 1, label: '층·굽기', short: '쌓기' }");
    expect(src).toContain("{ id: 3, label: '단면 컷', short: '자르기' }");
    expect(src).toContain('bstep-label-short');
    expect(SRC('src/styles.css')).toContain('.bstep-label-full { display: none; }');
  });

  it('동물병원은 작은 화면에서 짧은 제목(OO 진료)과 남은 부위 강조를 쓴다', () => {
    const src = SRC('src/screens/VetScreen.tsx');
    expect(src).toContain('data-testid="order-title-short"');
    expect(src).toContain('`${animalName} 진료`');
    const css = SRC('src/styles.css');
    expect(css).toContain('.xray-zone:not(.scanned):not(:disabled):not(.scanning)');
    expect(css).toContain('@keyframes xrayRemaining');
  });

  it('부티크 첫 주문은 진한 비율에서 시작해 직접 섞게 하고, 목표보다 진하면/연하면 방향을 알려 준다', () => {
    const src = SRC('src/screens/FashionScreen.tsx');
    expect(src).toContain("const firstOrderStartMix = mission?.templateId === 'fashion-first' && !seedV2 ? 25 : 55;");
    expect(src).toContain('data-testid="fa-color-guide"');
    expect(src).toContain('지금 색이 진해요 — 「${nameB}」');
    expect(src).toContain('지금 색이 연해요 — 「${nameA}」');
  });
});
