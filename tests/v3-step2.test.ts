import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShopOnPlot,
  createInitialGame,
  updateProtagonistProfile,
} from '../src/domain/logic';
import { protagonistOf, protagonistIdOf } from '../src/domain/firstJob';
import { loadGame, saveGame } from '../src/db/repository';
import { getDb } from '../src/db/db';
import { useGame } from '../src/store/gameStore';
import { OPEN_JOB_IDS, JOB_BY_ID } from '../src/data/jobs';
import { INITIAL_PLAYER_SPOT_PREF, defaultLayoutFor } from '../src/data/catalog';
import {
  PROTAGONIST_SPOT_SLOTS,
  VISITOR_SPOT_SLOTS,
  VISITOR_FIRST_DELAY,
  VISITOR_STAY,
  blockedFloorCells,
  buildVisitorLines,
  pickVisitorFor,
  pickVisitorSlot,
  visitFeaturedFurnitureName,
  visitFeaturedWorkTitle,
  visitorAccentColor,
  visitorCandidates,
  visitorKindOf,
} from '../src/domain/interiorVisit';
import type { GameData, Placement, ResidentAppearance, SlotId } from '../src/domain/types';

const APP: ResidentAppearance = { skin: '#FBE3CE', hairStyle: 'bob', hairColor: '#8A5E45', outfitStyle: 'dress', outfitColor: '#E8B6B5' };
const NEW_APP: ResidentAppearance = {
  skin: '#F1CCA9',
  hairStyle: 'bun',
  hairColor: '#5A463C',
  outfitStyle: 'overalls',
  outfitColor: '#9DBBD1',
  expression: 'bigSmile',
  accessory: 'glasses',
};

function resetStoreState() {
  useGame.setState({
    screen: 'title',
    modal: null,
    editing: false,
    data: null,
    draft: null,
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
  });
}

/** 기본 db 의 슬롯을 비우고 마을 하나를 저장한 뒤 store 로 이어하기 */
async function storeWithSavedGame(data: GameData) {
  const db = getDb();
  for (const id of [1, 2, 3] as SlotId[]) {
    await db.slots.delete(id);
  }
  await saveGame(db, data, { expectedRevision: 0 });
  resetStoreState();
  const ok = await useGame.getState().continueGame(data.slot.slotId);
  expect(ok).toBe(true);
  return db;
}

function placementsForJob(jobId: (typeof OPEN_JOB_IDS)[number], buildingId: string, villageId: string): Placement[] {
  return defaultLayoutFor(jobId).map((seed, i) => ({
    placementId: `pl-${jobId}-${i}`,
    villageId,
    buildingId,
    itemId: seed.itemId,
    workId: null,
    x: seed.x,
    y: seed.y,
    rotation: seed.rotation,
    variant: 'default',
    surfaceId: seed.surfaceId,
  }));
}

afterEach(() => {
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('v3 2단계 ①: 주인공 상시 꾸미기 — 도메인 (updateProtagonistProfile)', () => {
  it('주인공의 이름·외형만 바꾸고 직업·다른 주민·안내 친구는 그대로 둔다', () => {
    const data = createInitialGame(1, '초록빛 마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const before = protagonistOf(data)!;
    const othersBefore = data.residents.filter((r) => r.id !== before.id);
    const res = updateProtagonistProfile(data, { name: '별이', appearance: NEW_APP }, 2000);
    expect(res.ok).toBe(true);
    expect(res.name).toBe('별이');
    const after = protagonistOf(res.data)!;
    expect(after.id).toBe(before.id);
    expect(after.name).toBe('별이');
    expect(after.jobId).toBe('florist');
    expect(after.appearance).toEqual(NEW_APP);
    // 다른 주민(안내 친구 포함)은 그대로
    expect(res.data.residents.filter((r) => r.id !== before.id)).toEqual(othersBefore);
    expect(res.data.village.protagonistId).toBe(before.id);
    expect(res.data.buildings).toEqual(data.buildings);
    // 이름은 앞뒤 공백을 정리하고 10자로 자른다
    const long = updateProtagonistProfile(data, { name: '  아주아주아주아주긴이름   ', appearance: NEW_APP }, 3000);
    expect(long.name.length).toBeLessThanOrEqual(10);
    expect(long.name.startsWith('아주')).toBe(true);
    // 빈 이름이면 원래 이름을 유지한다
    const blank = updateProtagonistProfile(data, { name: '   ', appearance: NEW_APP }, 4000);
    expect(blank.name).toBe(before.name);
  });

  it('protagonistId 가 없는 예전 세이브도 예전 규칙(r-s{n}-player)으로 주인공을 찾아 꾸미고, protagonistId 를 명시해 둔다', () => {
    const data = createInitialGame(2, '옛 마을', 'baker', '옛날이', APP, 1000, undefined, { startMode: 'empty' });
    // 예전 저장처럼 protagonistId 를 지우고 주민 순서를 바꿔 둔다
    const legacy: GameData = {
      ...data,
      village: { ...data.village, protagonistId: undefined },
      residents: [...data.residents].reverse(),
    };
    expect(protagonistOf(legacy)!.id).toBe('r-s2-player');
    const res = updateProtagonistProfile(legacy, { name: '새롬이', appearance: NEW_APP }, 2000);
    expect(res.ok).toBe(true);
    expect(res.data.village.protagonistId).toBe('r-s2-player');
    const after = protagonistOf(res.data)!;
    expect(after.name).toBe('새롬이');
    expect(after.appearance).toEqual(NEW_APP);
    expect(after.jobId).toBe('baker');
  });

  it('기존 4종 세이브 모두에서 주인공 꾸미기가 직업·가게를 유지한 채 동작한다', () => {
    for (const jobId of OPEN_JOB_IDS) {
      const data = createInitialGame(1, `${JOB_BY_ID[jobId].name} 마을`, jobId, '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
      const pid = protagonistIdOf(data);
      const res = updateProtagonistProfile(data, { name: '새이름', appearance: NEW_APP }, 2000);
      expect(res.ok).toBe(true);
      const after = protagonistOf(res.data)!;
      expect(after.id).toBe(pid);
      expect(after.jobId).toBe(jobId);
      expect(after.name).toBe('새이름');
      expect(after.appearance.hairStyle).toBe('bun');
      expect(res.data.buildings[0].jobId).toBe(jobId);
    }
  });

  it('주민이 하나도 없는 손상된 데이터에서는 ok=false 를 돌려주고 원본을 바꾸지 않는다', () => {
    const data = createInitialGame(1, '빈 마을', 'baker', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const broken: GameData = { ...data, residents: [], village: { ...data.village, protagonistId: undefined } };
    const res = updateProtagonistProfile(broken, { name: '별이', appearance: NEW_APP }, 2000);
    expect(res.ok).toBe(false);
    expect(res.data).toBe(broken);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 2단계 ①: 주인공 상시 꾸미기 — store 흐름 · saveGame(revision) 방어', () => {
  it('beginProtagonistEdit → 이름·외형 수정 → confirmProtagonistEdit 로 저장하면 마을로 돌아오고 DB·상단 이름·다른 화면이 새 모습을 쓴다', async () => {
    const data = createInitialGame(1, '꽃마을', 'florist', '하늘이', APP, 1000, '꽃송이 꽃집', { plotId: 'p1', startMode: 'empty' });
    const db = await storeWithSavedGame(data);
    const revBefore = useGame.getState().data!.slot.revision!;

    useGame.getState().beginProtagonistEdit('village');
    expect(useGame.getState().screen).toBe('create-resident');
    const draft = useGame.getState().draft!;
    expect(draft.mode).toBe('edit-protagonist');
    expect(draft.jobId).toBe('florist');
    expect(draft.residentName).toBe('하늘이');
    expect(draft.appearance).toEqual(APP);
    expect(draft.returnScreen).toBe('village');

    useGame.getState().updateDraft({ residentName: '별이', appearance: NEW_APP });
    const ok = await useGame.getState().confirmProtagonistEdit();
    expect(ok).toBe(true);
    const st = useGame.getState();
    expect(st.screen).toBe('village');
    expect(st.draft).toBeNull();
    expect(st.data).not.toBeNull();
    const p = protagonistOf(st.data!)!;
    expect(p.name).toBe('별이');
    expect(p.appearance).toEqual(NEW_APP);
    expect(p.jobId).toBe('florist');
    expect(st.data!.slot.revision).toBe(revBefore + 1);
    expect(st.toast?.text ?? '').toContain('별이');

    // 실제 DB 에도 저장됐다 (saveGame)
    const saved = (await loadGame(db, 1))!;
    const sp = protagonistOf(saved)!;
    expect(sp.name).toBe('별이');
    expect(sp.appearance).toEqual(NEW_APP);
    expect(sp.jobId).toBe('florist');
    expect(saved.village.protagonistId).toBe(sp.id);
    expect(saved.slot.revision).toBe(revBefore + 1);
  });

  it('그만두기(cancelProtagonistEdit)는 아무것도 저장하지 않고 원래 화면으로 돌아간다', async () => {
    const data = createInitialGame(1, '꽃마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await storeWithSavedGame(data);
    const snapshot = JSON.stringify(useGame.getState().data!.residents);
    useGame.getState().beginProtagonistEdit('village');
    useGame.getState().updateDraft({ residentName: '안바뀜', appearance: NEW_APP });
    useGame.getState().cancelProtagonistEdit();
    expect(useGame.getState().screen).toBe('village');
    expect(useGame.getState().draft).toBeNull();
    expect(JSON.stringify(useGame.getState().data!.residents)).toBe(snapshot);
    expect(protagonistOf(useGame.getState().data!)!.name).toBe('하늘이');
  });

  it('실내에서 열면 저장 뒤 실내로 돌아가고, name 입력 초깃값은 현재 주인공의 것이다', async () => {
    const data = createInitialGame(1, '꽃마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    await storeWithSavedGame(data);
    useGame.getState().enterInterior('florist');
    expect(useGame.getState().screen).toBe('interior');
    useGame.getState().beginProtagonistEdit();
    expect(useGame.getState().draft!.returnScreen).toBe('interior');
    useGame.getState().updateDraft({ residentName: '루루' });
    const ok = await useGame.getState().confirmProtagonistEdit();
    expect(ok).toBe(true);
    expect(useGame.getState().screen).toBe('interior');
  });

  it('revision 충돌: 다른 탭이 먼저 저장하면 주인공 꾸미기 저장은 덮어쓰지 않고 멈추며 최신 저장을 불러온다', async () => {
    const data = createInitialGame(1, '꽃마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const db = await storeWithSavedGame(data);

    useGame.getState().beginProtagonistEdit('village');
    useGame.getState().updateDraft({ residentName: '이 탭 이름', appearance: NEW_APP });

    // 다른 탭이 같은 슬롯을 먼저 저장한다 (revision +1)
    const latest = (await loadGame(db, 1))!;
    await saveGame(
      db,
      { ...latest, village: { ...latest.village, name: '다른 탭 마을' }, slot: { ...latest.slot } },
      { expectedRevision: latest.slot.revision, expectedVillageInstanceId: latest.slot.villageInstanceId },
    );

    const ok = await useGame.getState().confirmProtagonistEdit();
    expect(ok).toBe(false);
    const st = useGame.getState();
    expect(st.saveConflict).toBe(true);
    expect(st.screen).toBe('create-resident'); // 편집 화면에 남아 다시 시도할 수 있다
    expect(st.draft?.residentName).toBe('이 탭 이름');
    // DB 는 다른 탭의 저장을 그대로 보존한다 — 이 탭의 덮어쓰기 없음
    const afterDb = (await loadGame(db, 1))!;
    expect(afterDb.village.name).toBe('다른 탭 마을');
    expect(protagonistOf(afterDb)!.name).toBe('하늘이');
    // 메모리 데이터는 최신 저장으로 다시 불러왔다
    expect(st.data!.village.name).toBe('다른 탭 마을');
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 2단계 ②: 동료 크루 자율 방문 — 스폰 슬롯 분리 · 방문 후보 · 칭찬 말풍선', () => {
  it('방문 자리(VISITOR_SPOT_SLOTS)는 주인공 자리(PROTAGONIST_SPOT_SLOTS)와 분리돼 있고, 주인공 기본 자리 3곳과 겹치지 않는다', () => {
    expect(PROTAGONIST_SPOT_SLOTS[0]).toEqual([4, 4]);
    const playerFirst = new Set(INITIAL_PLAYER_SPOT_PREF.slice(0, 3).map(([c, r]) => `${c},${r}`));
    for (const [c, r] of VISITOR_SPOT_SLOTS) {
      expect(playerFirst.has(`${c},${r}`)).toBe(false);
      expect(c >= 0 && c < 9 && r >= 0 && r < 5).toBe(true);
    }
    // 방문 자리끼리 중복 없음
    expect(new Set(VISITOR_SPOT_SLOTS.map(([c, r]) => `${c},${r}`)).size).toBe(VISITOR_SPOT_SLOTS.length);
  });

  it('네 가게 기본 배치 모두에서 주인공(4,4)과 가장 먼 방문 자리가 가구 없이 잡힌다', () => {
    for (const jobId of OPEN_JOB_IDS) {
      const pls = placementsForJob(jobId, 'b1', 'v');
      const blocked = blockedFloorCells(pls);
      // 방문 자리 목록 중 가구가 차지한 칸은 하나도 없어야 한다(모든 기본 방에서 비어 있음)
      const blockedVisitorSlots = VISITOR_SPOT_SLOTS.filter(([c, r]) => blocked.has(`${c},${r}`));
      expect(blockedVisitorSlots, `${jobId} 기본 배치`).toEqual([]);
      const slot = pickVisitorSlot(blocked, [4, 4]);
      expect(slot, `${jobId}`).not.toBeNull();
      expect(blocked.has(`${slot![0]},${slot![1]}`)).toBe(false);
      expect(slot).not.toEqual([4, 4]);
      // 주인공 자리와 충분히 떨어져 있다 (가로·세로 격자 거리 2칸 이상)
      expect(Math.hypot(slot![0] - 4, slot![1] - 4)).toBeGreaterThanOrEqual(2);
    }
  });

  it('pickVisitorSlot 은 막힌 칸과 주인공이 서 있는 칸을 피하고, 모든 칸이 막히면 null 을 돌려준다', () => {
    const blocked = new Set<string>(VISITOR_SPOT_SLOTS.map(([c, r]) => `${c},${r}`));
    expect(pickVisitorSlot(blocked, [4, 4])).toBeNull();
    // 주인공이 (8,3)에 서 있으면 그 칸은 피한다
    const free = new Set<string>();
    const s1 = pickVisitorSlot(free, [8, 3]);
    expect(s1).not.toEqual([8, 3]);
    expect(VISITOR_SPOT_SLOTS.some(([c, r]) => c === s1![0] && r === s1![1])).toBe(true);
    // 주인공과 가까운 자리보다 먼 자리를 고른다
    const s2 = pickVisitorSlot(free, [4, 4]);
    expect(Math.hypot(s2![0] - 4, s2![1] - 4)).toBeGreaterThanOrEqual(3);
  });

  it('첫 가게 1개만 열린 초기에는 안내 친구(미나·토토)가, 다른 가게가 열리면 그 가게의 동료 크루가 놀러 온다', () => {
    const one = createInitialGame(1, '첫 마을', 'florist', '하늘이', APP, 1000, undefined, { plotId: 'p1', startMode: 'empty' });
    const bld = one.buildings[0];
    const cand1 = visitorCandidates(one, bld);
    expect(cand1.crew.length).toBe(0);
    expect(cand1.guides.map((g) => g.name).sort()).toEqual(['미나', '토토']);
    for (const r of [0, 0.4, 0.99]) {
      const v = pickVisitorFor(one, bld, () => r)!;
      expect(v.isGuide).toBe(true);
      expect(['미나', '토토']).toContain(v.name);
      expect(visitorKindOf(v)).toBe('guide');
    }

    // 두 번째 가게(동물병원)를 지으면 그 가게의 동료 크루가 후보가 된다 (가게 값 코인을 넣어 둔다)
    const rich: GameData = { ...one, village: { ...one.village, coins: 5000 } };
    const grown = buildShopOnPlot(rich, 'p3', 'vet', '몽글 동물병원', { name: '콩이', appearance: NEW_APP }, 2000);
    expect(grown.ok).toBe(true);
    const d2 = grown.data;
    const florist = d2.buildings.find((b) => b.jobId === 'florist')!;
    const cand2 = visitorCandidates(d2, florist);
    expect(cand2.crew.map((r) => r.name)).toEqual(['콩이']);
    expect(cand2.crew[0].jobId).toBe('vet');
    const v2 = pickVisitorFor(d2, florist, () => 0)!;
    expect(v2.name).toBe('콩이');
    expect(visitorKindOf(v2)).toBe('crew');
    expect(v2.id).not.toBe(protagonistOf(d2)!.id);
    // 자기 가게(동물병원) 안에서는 콩이가 아니라 주인공·안내 친구가 후보 기준에서 빠진다
    const vet = d2.buildings.find((b) => b.jobId === 'vet')!;
    const candVet = visitorCandidates(d2, vet);
    expect(candVet.crew.length).toBe(0);
    expect(candVet.guides.length).toBe(2);
    // 앨범/가게 색: 동료 크루는 자기 직업 색, 안내 친구는 안내 색
    expect(visitorAccentColor(cand2.crew[0])).toBe(JOB_BY_ID.vet.color);
    expect(visitorAccentColor(cand2.guides[0])).toBeTruthy();
  });

  it('칭찬 말풍선 문구는 가게 이름 · 최근 작품 · 대표 가구를 차례로 담고, 없는 것은 빼고 만든다', () => {
    const data = createInitialGame(1, '꽃마을', 'florist', '하늘이', APP, 1000, '꽃송이 꽃집', { plotId: 'p1', startMode: 'empty' });
    const b = data.buildings[0];
    const guide = data.residents.find((r) => r.isGuide)!;
    const noWork = buildVisitorLines(data, b, guide);
    expect(noWork.some((l) => l.includes('꽃송이 꽃집'))).toBe(true);
    const furn = visitFeaturedFurnitureName(data, b, data.placements);
    expect(furn).toBeTruthy();
    expect(noWork.some((l) => l.includes(furn!))).toBe(true);
    // 아직 작품이 없으면 작품 칭찬 문장은 없다
    expect(visitFeaturedWorkTitle(data, b)).toBeNull();
    expect(noWork.some((l) => l.includes('만들었다며'))).toBe(false);

    // 작품을 하나 넣으면 작품 제목을 칭찬한다
    const withWork: GameData = {
      ...data,
      works: [
        {
          id: 'w-test-1',
          villageId: data.village.id,
          jobId: 'florist',
          type: 'bouquet',
          title: '노을 꽃다발',
          payload: { kind: 'florist' },
          createdAt: 5000,
          updatedAt: 5000,
          version: 1,
        },
      ],
    };
    expect(visitFeaturedWorkTitle(withWork, b)).toBe('노을 꽃다발');
    const lines = buildVisitorLines(withWork, b, guide);
    const iShop = lines.findIndex((l) => l.includes('꽃송이 꽃집'));
    const iWork = lines.findIndex((l) => l.includes('노을 꽃다발'));
    const iFurn = lines.findIndex((l) => l.includes(furn!));
    expect(iShop).toBeGreaterThanOrEqual(0);
    expect(iWork).toBeGreaterThan(iShop);
    expect(iFurn).toBeGreaterThan(iWork);
    // 방문 크루(다른 가게) 말풍선은 자기 직업·이름을 넣어 인사한다
    const rich: GameData = { ...data, village: { ...data.village, coins: 5000 } };
    const grown = buildShopOnPlot(rich, 'p3', 'vet', '몽글 동물병원', { name: '콩이', appearance: NEW_APP }, 2000).data;
    const vetCrew = grown.residents.find((r) => r.name === '콩이')!;
    const crewLines = buildVisitorLines(grown, grown.buildings.find((x) => x.jobId === 'florist')!, vetCrew);
    expect(crewLines[0]).toContain('콩이');
    expect(crewLines[0]).toContain('수의사');
    expect(crewLines.join(' ')).toContain('꽃송이 꽃집');
  });

  it('방문 주기 상수는 가끔 놀러 오는 흐름(첫 방문 0~5초, 10초 이상 머묾)으로 잡혀 있다', () => {
    expect(VISITOR_FIRST_DELAY).toBeGreaterThan(0);
    expect(VISITOR_FIRST_DELAY).toBeLessThanOrEqual(5);
    expect(VISITOR_STAY).toBeGreaterThanOrEqual(10);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v3 2단계: 화면·소스 연결 확인', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p)).toString('utf8');
  const villageSrc = read('src/screens/VillageScreen.tsx');
  const createSrc = read('src/screens/CreateResidentScreen.tsx');
  const interiorSrc = read('src/pixi/InteriorScene.tsx');
  const storeSrc = read('src/store/gameStore.ts');
  const css = read('src/styles.css');

  it('VillageScreen: 상단 칩(이동·걷기 선택) 옆에 분리된 꾸미기 버튼(edit-protagonist-btn)이 있고, 칩 클릭 동작은 그대로다', () => {
    expect(villageSrc).toContain('data-testid="edit-protagonist-btn"');
    expect(villageSrc.indexOf('data-testid="player-chip"')).toBeGreaterThan(-1);
    expect(villageSrc.indexOf('data-testid="player-chip"')).toBeLessThan(villageSrc.indexOf('data-testid="edit-protagonist-btn"'));
    // 칩 클릭은 기존처럼 카메라 이동·걷기 선택만 한다
    expect(villageSrc).toContain("if (playerSelected) apiRef.current?.clearPlayerSelection();\n              else apiRef.current?.selectPlayer();");
    // 꾸미기 버튼은 편집 모드만 연다
    expect(villageSrc).toContain("beginProtagonistEdit('village');");
    expect(villageSrc).toContain('<div className="village-player-bar" data-testid="village-player-bar">');
    // 버튼은 칩과 같은 묶음 안에 있다
    const barStart = villageSrc.indexOf('village-player-bar');
    const chipAt = villageSrc.indexOf('data-testid="player-chip"');
    const editAt = villageSrc.indexOf('data-testid="edit-protagonist-btn"');
    const barEnd = villageSrc.indexOf('</div>', editAt);
    expect(barStart).toBeLessThan(chipAt);
    expect(editAt).toBeLessThan(barEnd);
  });

  it('CSS: 꾸미기 버튼은 클릭 가능한 작은 버튼이고 칩 줄과 나란히 놓인다', () => {
    expect(css).toContain('.village-player-bar {');
    expect(css).toContain('.village-player-edit-btn {');
    const idx = css.indexOf('.village-player-edit-btn {');
    const block = css.slice(idx, css.indexOf('}', idx));
    expect(block).toContain('pointer-events: auto;');
    expect(block).toContain('cursor: pointer;');
    // 기존 칩 스타일 계약 유지
    const chipIdx = css.indexOf('.village-player-chip {');
    expect(css.slice(chipIdx, css.indexOf('}', chipIdx))).toContain('pointer-events: auto;');
    expect(css).toContain('.village-player-bar .village-player-chip {');
  });

  it('CreateResidentScreen: 기존 주민 꾸미기 화면을 edit-protagonist 모드로 재사용해 저장(confirmProtagonistEdit)한다', () => {
    expect(createSrc).toContain("const isEdit = draft.mode === 'edit-protagonist';");
    expect(createSrc).toContain("data-testid={isEdit ? 'save-protagonist-btn' : 'enter-village-btn'}");
    expect(createSrc).toContain('await confirmProtagonistEdit();');
    expect(createSrc).toContain('if (isEdit) cancelProtagonistEdit();');
    expect(createSrc).toContain("data-mode={draft.mode ?? 'new-village'}");
    // 기존 주민 꾸미기 파츠 탭(머리·옷·색·소품)을 그대로 쓴다
    expect(createSrc).toContain("data-testid={`dress-tab-${t.id}`}");
    expect(createSrc).toContain('data-testid="resident-name-input"');
    expect(createSrc).toContain('data-testid={`accessory-${slot.id}-${o.id}`}');
    // 직업은 모드에서 고정 — 편집 모드에서 가게 고르기를 다시 하지 않는다
    expect(createSrc).toContain('내 주인공의 가게예요 · 직업은 그대로 유지돼요');
  });

  it('gameStore: 주인공 꾸미기 저장은 saveGame(revision 검사)을 쓰는 commitWithOutcome 을 거친다', () => {
    expect(storeSrc).toContain('async confirmProtagonistEdit()');
    const idx = storeSrc.indexOf('async confirmProtagonistEdit()');
    const block = storeSrc.slice(idx, idx + 2600);
    expect(block).toContain('domUpdateProtagonistProfile(cur, { name: d.residentName, appearance: d.appearance })');
    expect(block).toContain('commitWithOutcome(res.data, baseRevision)');
    expect(block).toContain("d.mode !== 'edit-protagonist'");
  });

  it('InteriorScene: 방문 크루를 문에서 방문 자리로 들이고, 주인공과 다른 자리·깊이 정렬로 그리며, 터치를 가로채지 않는다', () => {
    expect(interiorSrc).toContain('pickVisitorSlot(occ, playerCell, visitorBoxHits)');
    expect(interiorSrc).toContain('pickVisitorFor(d, bld)');
    expect(interiorSrc).toContain('buildVisitorLines(d, bld, resident, latest.current.placements)');
    expect(interiorSrc).toContain('VISITOR_SPOT_SLOTS');
    expect(interiorSrc).toContain("makeLayer('resident-visitor')");
    expect(interiorSrc).toContain("makeLayer('visitor-bubble-layer')");
    expect(interiorSrc).toContain('updateVisitor(dt, t, calm)');
    expect(interiorSrc).toContain('forceVisit(residentId)');
    // 방문 크루는 포인터 판정에 끼지 않는다(터치를 가로채지 않음)
    expect(interiorSrc).not.toContain('visitorHitAt');
    expect(interiorSrc).not.toContain('visitorPending');
    // 주인공 이동은 방문 크루가 머무는 칸을 피한다
    expect(interiorSrc).toContain('occupiedFloorForPlayer()');
  });
});
