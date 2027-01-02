import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { josa, withJosa } from '../src/domain/josa';
import { ASSET_PATHS, FASHION_SHARED_ASSET_PATHS, RUNTIME_ASSET_PATHS } from '../src/assets';
import { jobIdOfAssetPath, isRuntimeAssetPath } from '../src/pwa/assetPolicy';
import {
  FIRST_STARGAZER_ORDER,
  STARGAZER_CONSTELLATION_BY_ID,
  STARGAZER_VESSEL_BY_ID,
  defaultStargazerExtras,
} from '../src/data/stargazer';
import {
  FIRST_TEACHER_ORDER,
  defaultTeacherFinish,
  rollTeacherStoryAvoidingOrder,
} from '../src/data/teacher';
import {
  FIRST_HOTELIER_ORDER,
  defaultHotelierFinish,
  rollHotelierRoomAvoidingOrder,
} from '../src/data/hotelier';
import { cheapestShopItemCost, buildGuideLines } from '../src/data/npc';
import { buildShopOnPlot, createFreeVillage, buildBackup, importBackupToData } from '../src/domain/logic';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { useGame } from '../src/store/gameStore';
import { emptyHotelierPayload } from '../src/data/hotelier';
import { defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { defaultCakePayload } from '../src/data/baker';
import { pickVisitorSlot } from '../src/domain/interiorVisit';
import type { GameData, MissionCondition, SlotId, Work } from '../src/domain/types';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');

describe('v1.1 — 조사(josa) 과/와', () => {
  it('받침이 있으면 과, 없으면 와', () => {
    expect(josa('빵집', '과/와')).toBe('과');
    expect(josa('부티크', '과/와')).toBe('와');
    expect(withJosa('빵집', '과/와')).toBe('빵집과');
    expect(josa('하트토마토', '이/가')).toBe('가');
    expect(josa('하트토마토', '을/를')).toBe('를');
    expect(josa('캔디옥수수', '이/가')).toBe('가');
    expect(josa('달빛딸기', '이/가')).toBe('가');
  });

  it('농부·합동 선물·결과·소식 창의 조사가 josa() 를 쓴다', () => {
    const farmer = read('src/screens/FarmerScreen.tsx');
    expect(farmer).toContain("josa(def?.name ?? '새 품종', '이/가')} 태어났어요");
    expect(farmer).toContain("${cropName}${josa(cropName, '을/를')} 바구니에 담았어요");
    expect(read('src/domain/villageEvents.ts')).toContain("josa(SHOP_SHORT[a] ?? '가게', '과/와')");
    expect(read('src/components/WorkResultModal.tsx')).toContain("${res.residentName}${josa(res.residentName, '이/가')} 기뻐해요");
    expect(read('src/components/NewsBoardModal.tsx')).toContain("${crewName}${josa(crewName, '과/와')} 함께 축하해요");
  });
});

describe('v1.1 — 토토 코인 말풍선 하한', () => {
  function villageWithWork(coins: number): GameData {
    const v = createFreeVillage(1 as SlotId, '테스트 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    const res = buildShopOnPlot({ ...v, village: { ...v.village, coins: 999 } }, 'p1', 'baker', undefined, { name: '콩이', appearance: defaultAppearanceForJob('baker') }, 2000);
    if (!res.ok) throw new Error('shop failed');
    const g = res.data;
    const work: Work = {
      id: 'w-coin-test',
      villageId: g.village.id,
      jobId: 'baker',
      type: 'free',
      title: '달콤 케이크',
      payload: defaultCakePayload() as unknown as Record<string, unknown>,
      createdAt: 3000,
      updatedAt: 3000,
      version: 1,
    };
    return { ...g, works: [...g.works, work], village: { ...g.village, coins } };
  }

  it('가장 싼 가구 값보다 코인이 적으면 코인 말풍선이 나오지 않는다', () => {
    const g = villageWithWork(0);
    expect(cheapestShopItemCost(g)).toBeGreaterThan(0);
    const lines = buildGuideLines(g);
    expect([...lines.mina, ...lines.toto].join(' ')).not.toContain('코인이 모였어');
    // 하한 바로 아래(가장 싼 값 - 1)에서도 나오지 않는다
    const low = buildGuideLines(villageWithWork(cheapestShopItemCost(g) - 1));
    expect([...low.mina, ...low.toto].join(' ')).not.toContain('코인이 모였어');
  });

  it('가장 싼 가구 값 이상이면 코인 말풍선이 나온다', () => {
    const g = villageWithWork(cheapestShopItemCost(villageWithWork(0)));
    const lines = buildGuideLines(g);
    expect([...lines.mina, ...lines.toto].join(' ')).toContain('코인이 모였어');
  });
});

describe('v1.1 — 신규 3직업 첫 진입 사전 체크 방지 (주문 조건과 겹치지 않는 초기값)', () => {
  it('별지기 — 첫 주문(유리병)과 겹치지 않는 그릇·구슬·리본·참으로 시작한다', () => {
    const conds = FIRST_STARGAZER_ORDER.conditions as unknown as MissionCondition[];
    const ex = defaultStargazerExtras(conds);
    expect(ex.vessel).not.toBe('jar');
    expect(STARGAZER_VESSEL_BY_ID[ex.vessel]).toBeTruthy();
    // 다른 주문 조건(구슬·리본·참)도 겹치지 않는다
    const ex2 = defaultStargazerExtras([
      { key: 'bead', label: '', hint: '', value: 'gold' },
      { key: 'ribbon:pink', label: '', hint: '' },
      { key: 'charm', label: '', hint: '', value: 'none' },
      { key: 'constellation', label: '', hint: '', value: 'rabbit' },
    ] as MissionCondition[]);
    expect(ex2.bead).not.toBe('gold');
    expect(ex2.ribbon).not.toBe('pink');
    expect(ex2.charm).not.toBe('none');
    // 별자리 조건은 밤하늘 별자리 자체(초점·잇기 전)라 기본값과 무관
    expect(STARGAZER_CONSTELLATION_BY_ID.rabbit).toBeTruthy();
  });

  it('교사 — 첫 주문(아기 용·잃어버린 열쇠)과 겹치지 않는 카드로 시작한다', () => {
    const conds = FIRST_TEACHER_ORDER.conditions as unknown as MissionCondition[];
    const hero = conds.find((c) => c.key === 'hero')?.value as 'dragon' | undefined;
    const event = conds.find((c) => c.key === 'event')?.value as 'lostkey' | undefined;
    for (const r of [0.01, 0.3, 0.55, 0.9]) {
      const story = rollTeacherStoryAvoidingOrder(() => r, { hero, event });
      expect(story.hero).not.toBe('dragon');
      expect(story.event).not.toBe('lostkey');
    }
    const fin = defaultTeacherFinish({ cover: 'linen', ribbon: 'red' });
    expect(fin.cover).not.toBe('linen');
    expect(fin.ribbon).not.toBe('red');
  });

  it('호텔리어 — 첫 주문(포근 햇살·아침 햇살)과 겹치지 않는 객실로 시작한다', () => {
    const conds = FIRST_HOTELIER_ORDER.conditions as unknown as MissionCondition[];
    const theme = conds.find((c) => c.key === 'theme')?.value as 'sunny' | undefined;
    const light = conds.find((c) => c.key === 'light')?.value as 'morning' | undefined;
    for (const r of [0.01, 0.3, 0.55, 0.9]) {
      const room = rollHotelierRoomAvoidingOrder(() => r, { theme, light });
      expect(room.theme).not.toBe('sunny');
      expect(room.light).not.toBe('morning');
    }
    const fin = defaultHotelierFinish({ card: 'welcome', seal: 'rose', gift: 'macaron' });
    expect(fin.card).not.toBe('welcome');
    expect(fin.seal).not.toBe('rose');
    expect(fin.gift).not.toBe('macaron');
  });
});

describe('v1.1 — 부티크 공유 에셋(vet2) 게이트', () => {
  it('물감병·염색 그릇은 런타임 에셋이고 부티크 화면 게이트가 함께 준비한다', () => {
    expect(FASHION_SHARED_ASSET_PATHS).toEqual(['vet2/potion-empty.png', 'vet2/mortar.png']);
    for (const p of FASHION_SHARED_ASSET_PATHS) {
      expect(ASSET_PATHS).toContain(p);
      expect(RUNTIME_ASSET_PATHS).toContain(p);
      expect(isRuntimeAssetPath(p)).toBe(true);
      expect(jobIdOfAssetPath(p)).toBe('vet');
    }
    const app = read('src/App.tsx');
    expect(app).toContain("paths={[...jobAssetPaths('fashion'), ...FASHION_SHARED_ASSET_PATHS, ...residentPaths]}");
    // 로드 전 빈 결과를 캐시하지 않는다
    expect(read('src/render/florist.ts')).not.toContain('tintCache.set(key, null)');
  });
});

describe('v1.1 — 직업별 지연 로딩 (마을·실내에서 미니게임 에셋 선로드 금지)', () => {
  it('마을 화면·실내 화면은 직업 에셋을 미리 받지 않는다', () => {
    expect(read('src/screens/VillageScreen.tsx')).not.toContain('prefetchJobAssets');
    expect(read('src/screens/InteriorScreen.tsx')).not.toContain('prefetchJobAssets');
  });

  it('실내 게이트는 방 배경·진열된 작품·입은 옷의 직업 에셋만 준비한다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('interiorDisplayedJobIds');
    expect(app).not.toContain('...jobAssetPaths(activeJobId),');
    // 미니게임 화면은 여전히 직업 전체 에셋을 게이트로 준비한다
    expect(app).toContain("paths={[...jobAssetPaths('baker'), ...residentPaths]}");
  });
});

describe('v1.1 — 별지기 초점 안내 문구', () => {
  it('"다이얼을 100%에 맞춰" 류 문구가 사라지고 선명도 기준으로 안내한다', () => {
    const src = read('src/screens/StargazerScreen.tsx');
    expect(src).not.toContain('다이얼을 100%에 맞춰');
    expect(src).toContain('선명도가 100%가 될 때까지 다이얼을 맞춰 주세요');
    expect(src).toContain('목표는 선명도 100%');
    // 밤하늘 이름 중복 제거 (toneDef.name 이 이미 '쪽빛 밤하늘' 등)
    expect(src).not.toContain('밤하늘 · ${toneDef.name}');
    expect(src).not.toContain('밤하늘 ${STARGAZER_TONE_BY_ID[tone].name}');
  });
});

describe('v1.1 — 화면 오류·오프라인 안내', () => {
  it('화면 게이트 실패 안내와 오류 바운더리가 있다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('오프라인에서는 처음 여는 가게를 불러올 수 없어요');
    expect(app).toContain('화면을 다시 불러와 주세요');
    expect(app).toContain('screen-assets-retry');
    expect(app).toContain('screen-assets-village');
    expect(app).toContain('마을로 돌아가기');
    expect(app).toContain('ScreenErrorBoundary');
    const eb = read('src/components/ScreenErrorBoundary.tsx');
    expect(eb).toContain('다시 시도');
    expect(eb).toContain('새로고침');
    expect(eb).toContain('마을로 돌아가기');
  });
});

describe('v1.1 — 작곡가 빠른 완성·교사 되돌리기·패션 터치 취소', () => {
  it('작곡가 빠른 완성은 3단계로 이어지고 결과 창을 바로 열지 않는다', () => {
    const src = read('src/screens/ComposerScreen.tsx');
    const start = src.indexOf('const quickComplete = () => {');
    const end = src.indexOf('const doSave = async () => {', start);
    const body = src.slice(start, end);
    expect(body).toContain('setStep(3)');
    expect(body).not.toContain('setCheckOpen(true)');
    expect(body).toContain('빠른 완성! 주문 조건을 한 번에 채웠어요.');
  });

  it('교사 되돌리기는 컷 번호를 함께 기록한다', () => {
    const src = read('src/screens/TeacherScreen.tsx');
    expect(src).toContain('{ cut, stickers: stickers.map((x) => ({ ...x }))');
    expect(src).toContain('const targetCut = last.cut ?? cut;');
  });

  it('패션 옷 위 패치는 pointercancel 로 지워지지 않는다', () => {
    const src = read('src/screens/FashionScreen.tsx');
    expect(src).toContain('onPointerCancel={onGarmentPointerCancel}');
    expect(src).toContain('const onGarmentPointerCancel');
    expect(src).toContain('aria-label="물감 B 조금 줄이기"');
    expect(src).toContain('aria-label="물감 B 조금 더 넣기"');
    expect(src).toContain('aria-label="물감 A와 B 바꾸기"');
  });
});

describe('v1.1 — 방문 크루 자리(가구 그림에 가리지 않는 칸)', () => {
  it('가구 그림과 겹치는 자리를 알려 주면 그 자리를 피해 고른다', () => {
    const plain = pickVisitorSlot(new Set(), [0, 0]);
    expect(plain).toEqual([7, 4]);
    const avoided = pickVisitorSlot(new Set(), [0, 0], (c, r) => c === 7 && r === 4);
    expect(avoided).not.toEqual([7, 4]);
    expect(avoided).toEqual([8, 3]);
    // 모든 칸이 가구에 가리면(avoid 모두 true) 원래 자리를 그대로 돌려줘 방문이 막히지 않는다
    expect(pickVisitorSlot(new Set(), [0, 0], () => true)).toEqual([7, 4]);
  });
});

describe('v1.1 — 호텔 객실 ↔ 앨범·백업 동기화', () => {
  function hotelBase(): GameData {
    const v = createFreeVillage(1 as SlotId, '테스트 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    const res = buildShopOnPlot({ ...v, village: { ...v.village, coins: 999 } }, 'p8', 'hotelier', undefined, { name: '하늬', appearance: defaultAppearanceForJob('hotelier') }, 2000);
    if (!res.ok) throw new Error('hotelier shop failed');
    return res.data;
  }
  it('백업에 없는(지워진) 작품을 가리키는 호텔 진열은 불러오기에서 정리된다', () => {
    const g = hotelBase();
    const room = emptyHotelierPayload();
    room.placements = [
      { spot: 'nightstand', kind: 'prop', prop: 'cake' },
      { spot: 'wall', kind: 'work', workId: 'w-gone', workJob: 'baker', workTitle: '지워진 작품' },
      { spot: 'window', kind: 'prop', prop: 'vase' },
    ];
    const hw: Work = { id: 'w-hotel-1', villageId: g.village.id, jobId: 'hotelier', type: 'free', title: '포근 객실', payload: room as unknown as Record<string, unknown>, createdAt: 5000, updatedAt: 5000, version: 1 };
    const withWork = { ...g, works: [...g.works, hw] };
    const backup = buildBackup(withWork, 7100);
    const imp = importBackupToData(backup, 2 as SlotId, 7200);
    const iw = imp.works.find((w) => w.jobId === 'hotelier')!;
    const pls = (iw.payload as unknown as { placements: Array<{ kind: string; workId?: string }> }).placements;
    expect(pls.some((p) => p.kind === 'work')).toBe(false);
    expect(pls.filter((p) => p.kind === 'prop')).toHaveLength(2);
  });

  it('앨범에서 작품을 지우면 편집 중 호텔 객실 초안(activityDrafts)의 진열·되돌리기 기록에서도 그 작품 참조가 빠진다', async () => {
    const g = hotelBase();
    const bakerWork: Work = { id: 'w-baker-keep', villageId: g.village.id, jobId: 'baker', type: 'free', title: '달콤 케이크', payload: defaultCakePayload() as unknown as Record<string, unknown>, createdAt: 3000, updatedAt: 3000, version: 1 };
    const doomedWork: Work = { id: 'w-doomed', villageId: g.village.id, jobId: 'baker', type: 'free', title: '지울 작품', payload: defaultCakePayload() as unknown as Record<string, unknown>, createdAt: 3001, updatedAt: 3001, version: 1 };
    const data: GameData = { ...g, works: [...g.works, bakerWork, doomedWork] };
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
    await saveGame(db, data, { expectedRevision: 0 });
    useGame.setState({ screen: 'title', modal: null, data: null, baker: null, activityDrafts: {}, history: { past: [], future: [] }, toast: null } as never);
    const cont = await useGame.getState().continueGame(data.slot.slotId);
    expect(cont).toBe(true);
    const draftKey = 'hotelier:order:test';
    const snap = { spot: 'wall', kind: 'work', workId: 'w-baker-keep', workJob: 'baker', workTitle: '달콤 케이크' };
    const doomed = { spot: 'window', kind: 'work', workId: 'w-doomed', workJob: 'baker', workTitle: '지울 작품' };
    const prop = { spot: 'nightstand', kind: 'prop', prop: 'cake' };
    useGame.setState({
      activityDrafts: {
        [draftKey]: {
          jobId: 'hotelier',
          data: {
            step: 2, theme: 'sunny', bedding: 'cream', light: 'morning', card: 'welcome', seal: 'rose', gift: 'macaron', spot: 'wall', workName: '내 객실',
            placements: [prop, snap, doomed],
            history: [[prop, snap, doomed], [prop, doomed]],
          },
          updatedAt: 1,
        },
      },
    } as never);
    await useGame.getState().deleteWork('w-doomed');
    const d = useGame.getState().activityDrafts[draftKey]?.data as { placements: Array<{ workId?: string }>; history: Array<Array<{ workId?: string }>>; workName?: string };
    expect(d.placements.map((p) => p.workId ?? 'prop')).toEqual(['prop', 'w-baker-keep']);
    expect(d.history[0].some((p) => p.workId === 'w-doomed')).toBe(false);
    expect(d.history[1].every((p) => p.workId !== 'w-doomed')).toBe(true);
    expect(d.history[0].some((p) => p.workId === 'w-baker-keep')).toBe(true);
    // 이름도 함께 남아 있다(무관한 작품 삭제 시 제목 유지)
    expect(d.workName).toBe('내 객실');
    useGame.setState({ screen: 'title', data: null, baker: null, activityDrafts: {}, history: { past: [], future: [] }, toast: null } as never);
  });

  it('호텔리어 화면은 삭제된 작품 참조를 정리하고 작품 이름을 초안에 저장·복원한다', () => {
    const src = read('src/screens/HotelierScreen.tsx');
    expect(src).toContain('aliveWorkIds.has(p.workId)');
    expect(src).toContain('initialDraft?.workName');
    expect(src).toContain('step, theme, bedding, light, placements, card, seal, gift, spot, history, workName,');
  });
});

describe('v1.1 — 버전 표기', () => {
  it('package.json 은 2.0(두 자리 버전), README 머리글도 최신 v2.0 을 따른다', () => {
    expect(JSON.parse(read('package.json')).version).toBe('3.0');
    expect(read('README.md')).toContain('v3.0');
    expect(read('README.md').split('\n')[0]).not.toContain('v0.2');
  });
});
