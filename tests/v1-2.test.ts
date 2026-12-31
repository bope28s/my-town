import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { buildShopOnPlot, createFreeVillage } from '../src/domain/logic';
import { defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import {
  serializeArtistDraft,
  serializeBakerDraft,
  serializeComposerDraft,
  serializeFarmerDraft,
  serializeFashionDraft,
  serializeFloristDraft,
  serializeHotelierDraft,
  serializeStargazerDraft,
  serializeTeacherDraft,
  serializeVetDraft,
} from '../src/domain/activityDrafts';
import { getDb } from '../src/db/db';
import { saveGame } from '../src/db/repository';
import { activityDraftKey, useGame, type BakerSession } from '../src/store/gameStore';
import type { BakerWorkPayload, GameData, JobId, ResidentAppearance, SlotId, Work } from '../src/domain/types';

const ROOT = path.resolve(process.cwd());
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');

const OTHER_APP: ResidentAppearance = { skin: '#F1CCA9', hairStyle: 'ponytail', hairColor: '#5A463C', outfitStyle: 'overalls', outfitColor: '#9DBBD1', expression: 'bigSmile' };
const TITLE = '나의 멋진 작품';

const JOBS: JobId[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];
const JOB_CAP: Record<string, string> = {
  baker: 'Baker', florist: 'Florist', vet: 'Vet', fashion: 'Fashion', artist: 'Artist',
  farmer: 'Farmer', composer: 'Composer', stargazer: 'Stargazer', teacher: 'Teacher', hotelier: 'Hotelier',
};

/** 직업별 대표 초안 상태 (workName 포함) — 실제 화면이 넘기는 상태 모양 */
function sampleDraftState(job: JobId): Record<string, unknown> {
  switch (job) {
    case 'baker':
      return { step: 2, phase: 'baked', layers: [{ sponge: 'vanilla', cream: 'strawberry' }], selectedLayer: 1, fillings: ['strawberry'], bake: 'perfect', inner: 0.8, outer: 0.7, heat: 'mid', steamed: true, icing: 'pink', icingStyle: 'smooth', toppings: [{ id: 'strawberry' }], dishShape: 'round', dishColor: 'cream', workName: TITLE };
    case 'florist':
      return { stage: 'bloom', vessel: 'vase', vesselColor: 'pink', stems: [{ flower: 'rose' }], leaves: [{ id: 'green' }], care: { water: 2 }, trimmedLeaves: 1, ribbon: 'pink', card: 'heart', selectedFlower: 'rose', selectedTint: 'pink', selectedLeaf: 'green', workName: TITLE };
    case 'vet':
      return { stage: 'mix', animal: 'dog', scanned: ['head'], foundClues: ['fever'], ingredients: ['herb', 'honey'], main: 'herb', grind: 2, heat: 'low', card: 'heart', workName: TITLE };
    case 'fashion':
      return { stage: 'deco', base: 'dress', fabric: 'cotton', dyeA: 'berry', dyeB: 'cream', mix: 60, dyeStyle: 'gradient', decos: [{ id: 'ribbon' }], selectedDeco: 'ribbon', workName: TITLE };
    case 'artist':
      return { step: 2, track: 'paint', stencils: [{ shape: 'cloud' }], parts: [{ id: 'button' }], selectedIdx: 0, pigA: 'blue', pigB: 'white', mix: 40, texture: 'sponge', armedPart: 'button', frame: 'wood', seal: 'flower', sealColor: 'red', pottery: { height: 0.5 }, kilnOpen: false, workName: TITLE };
    case 'farmer':
      return { step: 2, gridId: 'g4', baseSeed: 7, tiles: [{ kind: 'seed' }], a: 'strawberry', b: 'tomato', harvested: ['strawberry'], harvestedPlots: [3], growth: { 3: 2 }, pestsCleared: 1, basket: 'wicker', ribbon: 'pink', tag: 'heart', growthDone: false, workName: TITLE };
    case 'composer':
      return { step: 3, instrument: 'piano', mood: 'cozy', notes: [{ beat: 1, pitch: 'do' }, { beat: 2, pitch: 'mi' }], cover: 'record', sticker: 'sparkle', stickerPos: { x: 0.31, y: 0.42 }, seal: 'star', sealColor: '#E8B84C', history: [], workName: TITLE };
    case 'stargazer':
      return { step: 3, tone: 'night', constellation: 'rabbit', focus: 100, edges: [[0, 1]], vessel: 'jar', bead: 'star', ribbon: 'mint', charm: 'moon', history: [], workName: TITLE };
    case 'teacher':
      return { step: 2, hero: 'rabbit', place: 'cabin', event: 'lostkey', stickers: [{ id: 'key', x: 0.5, y: 0.5 }], bubbles: ['hello', null, null], bubbleSide: ['left', 'left', 'left'], cover: 'linen', ribbon: 'pink', coverSticker: 'star', titleIdx: 0, cut: 1, history: [], workName: TITLE };
    case 'hotelier':
      return { step: 2, theme: 'sunny', bedding: 'cream', light: 'morning', placements: [{ spot: 'table', kind: 'prop', prop: 'teacup' }], card: 'welcome', seal: 'rose', gift: 'macaron', spot: 'table', history: [], workName: TITLE };
    default:
      return { workName: TITLE };
  }
}

function serializeFor(job: JobId, state: Record<string, unknown>): Record<string, unknown> {
  // 직업별 직렬화 함수에 대표 상태를 그대로 넘긴다 (테스트용 느슨한 타입)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const st = state as any;
  switch (job) {
    case 'baker': return serializeBakerDraft(st);
    case 'florist': return serializeFloristDraft(st);
    case 'vet': return serializeVetDraft(st);
    case 'fashion': return serializeFashionDraft(st);
    case 'artist': return serializeArtistDraft(st);
    case 'farmer': return serializeFarmerDraft(st);
    case 'composer': return serializeComposerDraft(st);
    case 'stargazer': return serializeStargazerDraft(st);
    case 'teacher': return serializeTeacherDraft(st);
    case 'hotelier': return serializeHotelierDraft(st);
    default: return st;
  }
}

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
    eventCelebration: null,
    growthCelebration: null,
    history: { past: [], future: [] },
    selectedPlacementId: null,
    saveError: null,
    saveErrorKind: null,
    saveConflict: false,
    saveConflictMissing: false,
    busy: false,
    toast: null,
    activeJobId: 'baker',
    buildPlotId: null,
    slots: [],
  });
}

function makeWork(id: string, jobId: JobId, title: string, villageId: string): Work {
  return { id, villageId, jobId, type: jobId, title, payload: { kind: jobId }, createdAt: 1000, updatedAt: 1000, version: 1 };
}

function villageWithAllShops(): GameData {
  let v = createFreeVillage(1, '초록 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
  const plots: Array<[string, JobId]> = [
    ['p1', 'baker'], ['p2', 'florist'], ['p3', 'vet'], ['p4', 'fashion'], ['p6', 'artist'],
    ['p5', 'farmer'], ['p7', 'composer'], ['p10', 'stargazer'], ['p9', 'teacher'], ['p8', 'hotelier'],
  ];
  for (const [plotId, jobId] of plots) {
    const res = buildShopOnPlot({ ...v, village: { ...v.village, coins: 9000 } }, plotId, jobId, undefined, { name: `${jobId}크루`, appearance: OTHER_APP }, 2000);
    expect(res.ok, `${jobId} 가게`).toBe(true);
    v = res.data;
  }
  return {
    ...v,
    works: [makeWork('w-other-baker', 'baker', '무관한 케이크', v.village.id), makeWork('w-other-florist', 'florist', '무관한 꽃다발', v.village.id)],
  };
}

afterEach(() => {
  resetStoreState();
});

// ══════════════════════════════════════════════════════════════
describe('v1.2 A2 — 작업 초안 직렬화: 10개 직업 모두 workName·편집값을 보존한다', () => {
  it('직렬화 함수 10종이 workName 과 편집값을 그대로 담는다 (작곡가 stickerPos·음표 포함)', () => {
    for (const job of JOBS) {
      const state = sampleDraftState(job);
      const d = serializeFor(job, state);
      expect(d.workName, `${job} workName`).toBe(TITLE);
      // JSON 왕복(저장소 구조 복사)에도 값이 그대로 — 모든 키가 직렬화 결과에 있다
      for (const [k, val] of Object.entries(state)) {
        expect(JSON.parse(JSON.stringify(d))[k], `${job}.${k}`).toEqual(val);
      }
    }
    const composer = serializeFor('composer', sampleDraftState('composer'));
    expect(composer.stickerPos).toEqual({ x: 0.31, y: 0.42 });
    expect(composer.notes).toHaveLength(2);
    expect(composer.workName).toBe(TITLE);
  });

  it('10개 화면 모두 일반 임시 저장과 앨범 정리 직전 저장(limitCleanup)이 같은 직렬화 함수를 쓰고, workName 을 초안에서 복원한다', () => {
    for (const job of JOBS) {
      const src = read(`src/screens/${JOB_CAP[job]}Screen.tsx`);
      const fn = `serialize${JOB_CAP[job]}Draft(`;
      expect(src.split(fn).length - 1, `${job} 직렬화 함수 호출 횟수(임시 저장 + 정리 직전 저장)`).toBeGreaterThanOrEqual(2);
      // 직접 객체 리터럴로 임시 저장하는 옛 경로가 남아 있지 않다
      expect(src, `${job} 직접 리터럴 저장`).not.toMatch(new RegExp(`setActivityDraft\\(draftKey, '${job}', \\{`));
      expect(src, `${job} workName 복원`).toContain("useState(() => initialDraft?.workName ?? '')");
      expect(src, `${job} 새 작품 시작 시 제목 초기화`).toContain("setWorkName('');");
    }
    // 작곡가 — 두 저장 경로 모두 stickerPos 를 함께 넘긴다
    const composer = read('src/screens/ComposerScreen.tsx');
    const calls = composer.match(/serializeComposerDraft\(\{[^}]*\}\)/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const c of calls) {
      expect(c).toContain('stickerPos');
      expect(c).toContain('workName');
    }
  });
});

// ══════════════════════════════════════════════════════════════
describe('v1.2 A2 — 앨범 다녀오기(복귀): 삭제 없음 / 무관 작품 1개 삭제 모두 제목·편집값 유지', () => {
  async function loadVillage(data: GameData) {
    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
    await saveGame(db, data, { expectedRevision: 0 });
    resetStoreState();
    const ok = await useGame.getState().continueGame(data.slot.slotId);
    expect(ok).toBe(true);
  }

  function sessionOf(data: GameData): BakerSession {
    return { mode: 'free', missionId: null, seedWorkId: null, villageInstanceId: data.slot.villageInstanceId };
  }

  async function albumTrip(job: JobId, deleteWorkId: string | null) {
    const state = sampleDraftState(job);
    const draft = serializeFor(job, state);
    const sess = sessionOf(useGame.getState().data!);
    const key = activityDraftKey(job, sess)!;
    expect(key).toContain(job);
    useGame.setState({ screen: job as never, activeJobId: job, baker: sess, modal: null });
    useGame.getState().setActivityDraft(key, job, draft);
    useGame.getState().openAlbum({ returnToActivity: true });
    expect(useGame.getState().screen).toBe('album');
    if (deleteWorkId) await useGame.getState().deleteWork(deleteWorkId);
    useGame.getState().returnToActivityFromAlbum();
    expect(useGame.getState().screen).toBe(job);
    return { key, state, draft };
  }

  for (const job of JOBS) {
    it(`${job} — (a) 삭제 없이 복귀 (b) 무관 작품 1개 삭제 후 복귀·재저장 시 제목과 편집값 유지`, async () => {
      const base = villageWithAllShops();
      const unrelated = job === 'baker' ? 'w-other-florist' : 'w-other-baker';
      await loadVillage(base);

      // (a) 삭제 없이 복귀
      const a = await albumTrip(job, null);
      const da = useGame.getState().activityDrafts[a.key];
      expect(da, `${job} 초안 유지`).toBeTruthy();
      expect(da.data.workName, `${job} 제목`).toBe(TITLE);
      expect(da.data).toEqual(expect.objectContaining(a.state));

      // (b) 무관 작품 1개 삭제 후 복귀
      const b = await albumTrip(job, unrelated);
      const db = useGame.getState().activityDrafts[b.key];
      expect(db, `${job} 삭제 후에도 초안 유지`).toBeTruthy();
      expect(useGame.getState().data!.works.some((w) => w.id === unrelated), '무관 작품 삭제').toBe(false);
      expect(db.data.workName, `${job} 삭제 후 제목`).toBe(TITLE);
      expect(db.data).toEqual(expect.objectContaining(b.state));

      // 복귀한 화면이 초안 값으로 다시 저장(재직렬화)해도 같은 값 — 제목·편집값 불변
      const restored = { ...sampleDraftState(job), ...(db.data as object) } as ReturnType<typeof sampleDraftState>;
      expect(serializeFor(job, restored)).toEqual(db.data);
      if (job === 'composer') {
        expect((db.data as { stickerPos?: { x: number; y: number } }).stickerPos).toEqual({ x: 0.31, y: 0.42 });
        expect((db.data as { notes?: unknown[] }).notes).toHaveLength(2);
      }
    });
  }

  it('호텔리어 — 진열 중인 작품 자체를 앨범에서 지우면 임시 저장본의 진열에서도 빠진다(유령 참조 없음)', async () => {
    const base = villageWithAllShops();
    await loadVillage(base);
    const job: JobId = 'hotelier';
    const state = {
      ...sampleDraftState('hotelier'),
      placements: [
        { spot: 'wall', kind: 'work', workId: 'w-other-baker', workJob: 'baker', workTitle: '무관한 케이크' },
        { spot: 'table', kind: 'prop', prop: 'teacup' },
      ],
      spot: 'wall',
    };
    const sess = sessionOf(useGame.getState().data!);
    const key = activityDraftKey(job, sess)!;
    useGame.setState({ screen: 'hotelier' as never, activeJobId: job, baker: sess, modal: null });
    useGame.getState().setActivityDraft(key, job, serializeFor('hotelier', state));
    useGame.getState().openAlbum({ returnToActivity: true });
    await useGame.getState().deleteWork('w-other-baker');
    const draft = useGame.getState().activityDrafts[key];
    // 삭제와 동시에 gameStore 가 호텔 초안의 진열에서 지운 작품을 치운다
    expect(draft.data.placements).toHaveLength(1);
    expect((draft.data.placements as Array<{ kind: string }>)[0].kind).toBe('prop');
    expect(draft.data.workName).toBe(TITLE);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v1.2 A2 — 작품 199→200개: 보상은 한 번만, 중복 보상 0, 200개에서 추가 저장은 막힌다', () => {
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
    toppings: [{ id: 'strawberry', x: 0, y: 0, rot: 0 }],
  };

  it('199개에서 주문 완성 → 200개(보상 1회). 같은 화면에서 다시 저장해도 보상 0. 200개에서 자유 창작은 works_limit', async () => {
    let v = createFreeVillage(1, '초록 마을', '하늘이', defaultAppearanceForProtagonist(), 1000);
    v = buildShopOnPlot({ ...v, village: { ...v.village, coins: 9000 } }, 'p1', 'baker', undefined, { name: '콩이', appearance: defaultAppearanceForJob('baker') }, 2000).data;
    const filler: Work[] = Array.from({ length: 199 }, (_, i) => makeWork(`w-fill-${i}`, i % 2 === 0 ? 'florist' : 'vet', `지난 작품 ${i}`, v.village.id));
    const base: GameData = { ...v, works: [...filler, ...v.works] };
    expect(base.works).toHaveLength(199);

    const db = getDb();
    for (const id of [1, 2, 3] as SlotId[]) await db.slots.delete(id);
    await saveGame(db, base, { expectedRevision: 0 });
    resetStoreState();
    expect(await useGame.getState().continueGame(base.slot.slotId)).toBe(true);

    await useGame.getState().openBaker('order', null, 'baker');
    expect(useGame.getState().baker?.mode).toBe('order');
    expect(useGame.getState().data!.works).toHaveLength(199);
    const coinsBefore = useGame.getState().data!.village.coins;

    const first = await useGame.getState().completeOrder('분홍 딸기 3층 케이크', PAYLOAD);
    expect(first.ok, '199→200 저장 성공').toBe(true);
    const afterFirst = useGame.getState().data!;
    expect(afterFirst.works).toHaveLength(200);
    expect(afterFirst.village.coins).toBe(coinsBefore + first.coinsGained);
    expect(first.coinsGained).toBeGreaterThan(0);

    // 같은 화면에서 한 번 더 저장(중복 클릭·재시도) — 보상 0, 작품 수 그대로
    const again = await useGame.getState().completeOrder('분홍 딸기 3층 케이크', PAYLOAD);
    expect(again.ok).toBe(false);
    expect(again.coinsGained).toBe(0);
    expect(again.xpGained).toBe(0);
    const afterAgain = useGame.getState().data!;
    expect(afterAgain.works).toHaveLength(200);
    expect(afterAgain.village.coins).toBe(afterFirst.village.coins);

    // 200개에서 자유 창작 저장은 한도 초과로 거절 — 보상·작품 변화 없음
    const free = await useGame.getState().saveFreeCreation('넘치는 작품', PAYLOAD);
    expect(free.ok).toBe(false);
    expect(free.reason).toBe('works_limit');
    expect(useGame.getState().data!.works).toHaveLength(200);
    expect(useGame.getState().data!.village.coins).toBe(afterFirst.village.coins);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v1.2 A1/A3 — 오프라인 마을 진입·타이틀 복귀·청크 실패 안내', () => {
  it('마을 게이트는 손님·전시 작품 에셋을 필수에서 빼고(선택 에셋) 임시 대체 표시로 연다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('optionalPaths=');
    expect(app).toContain('paths={residentPaths}');
    expect(app).toContain('optionalTick');
    // 실패 화면 두 곳 모두 타이틀로 돌아가기 버튼이 있다
    expect(app).toContain('data-testid="screen-assets-title"');
    expect(app).toContain('data-testid="screen-chunk-title"');
    const scene = read('src/pixi/VillageScene.tsx');
    expect(scene).toContain('getFallbackResidentSprite');
    expect(scene).toContain('getFallbackWorkCanvas');
    expect(scene).toContain('residentComboReady');
    expect(scene).toContain('workJobAssetsReady');
    expect(read('src/render/resident.ts')).toContain('export function getFallbackResidentSprite');
  });

  it('오류 화면: 이미지 실패는 다시 시도 유지, JS 청크 실패는 새로고침해서 다시 열기 + 마을/타이틀 복귀(자동 새로고침 없음)', () => {
    const app = read('src/App.tsx');
    const boundary = read('src/components/ScreenErrorBoundary.tsx');
    // 게이트 — 청크 실패는 이미지 실패와 분리된 화면
    expect(app).toContain("phase === 'chunk-failed'");
    expect(app).toContain('data-testid="screen-chunk-reload"');
    expect(app).toMatch(/screen-chunk-reload[\s\S]{0,600}새로고침해서 다시 열기/);
    expect(app).toContain('screen-assets-retry');
    expect(app).toContain('screen-chunk-village');
    expect(app).toContain('screen-chunk-title');
    // 경계 — chunk 오류 판별 + 재시도 숨김
    expect(boundary).toContain('export function isChunkLoadError');
    expect(boundary).toContain("kind === 'chunk'");
    expect(boundary).toMatch(/!chunk && \([\s\S]{0,200}screen-error-retry/);
    expect(boundary).toContain('data-testid="screen-error-reload"');
    expect(boundary).toContain('data-testid="screen-error-title"');
    expect(boundary).toContain('저장하지 않은 작업은 사라질 수 있어요');
    // 자동 새로고침 금지 — reload 호출은 버튼 onClick 안에서만
    const reloads = app.match(/location\.reload\(\)/g) ?? [];
    expect(reloads.length).toBe(1);
    expect((boundary.match(/location\.reload\(\)/g) ?? []).length).toBe(1);
  });
});

// ══════════════════════════════════════════════════════════════
describe('v1.2 B — 문구·마감 수정 소스 확인', () => {
  it('자유 창작 결과창의 「자유 창작 — 자유 창작」 중복을 없앴다', () => {
    const src = read('src/components/WorkResultModal.tsx');
    expect(src).not.toContain("' — 자유 창작'");
    expect(src).toContain("{!isFree && mission ? ` — ${mission.fromName}의 주문` : ''}");
  });

  it('설정·도움말 모달에 GA4 개인정보·이용 통계 안내가 있다', () => {
    const settings = read('src/components/SettingsModal.tsx');
    const modals = read('src/components/Modals.tsx');
    for (const src of [settings, modals]) {
      expect(src).toContain('Google Analytics');
      expect(src).toContain('개인정보');
      expect(src).toContain('이 기기 안에만');
    }
    expect(settings).toContain('data-testid="settings-privacy"');
    expect(modals).toContain('data-testid="help-privacy"');
  });

  it('동물병원 조제 — 667×320·720×320 에서 빈 플라스크 이름표가 상단 안내와 겹치지 않게 생략한다', () => {
    const css = read('src/styles.css');
    expect(css).toMatch(/@media \(max-height: 360px\) \{\s*\.vet-stage \.potion-label \{ display: none; \}/);
    // 기존 3줄 컴팩트 배치·절구/불 4칩 규칙은 그대로 남아 있다
    expect(css).toContain("'ing ing'");
    expect(css).toContain("'main pound'");
    expect(css).toContain("'heat heat'");
  });

  it('교사 2단계 — 낮은 화면에서 소품 스티커/말풍선 탭과 동화 본문 한 줄을 보여 준다', () => {
    const screen = read('src/screens/TeacherScreen.tsx');
    const css = read('src/styles.css');
    expect(screen).toContain('data-testid="teacher-step2-tab-sticker"');
    expect(screen).toContain('data-testid="teacher-step2-tab-bubble"');
    expect(screen).toContain('data-testid="teacher-story-line"');
    expect(screen).toContain('buildTeacherStoryLines(payload)[cut]');
    expect(css).toMatch(/data-step2-tab='sticker'\] \[data-teacher-tab='bubble'\] \{ display: none; \}/);
    expect(css).toMatch(/data-step2-tab='bubble'\] \[data-teacher-tab='sticker'\] \{ display: none; \}/);
    expect(css).toContain('.teacher-story-line');
  });

  it('작곡가 스티커 대비 보강 — 밝은 스티커는 테두리·바탕을 진하게, 칩 글자에 그림자', () => {
    const render = read('src/render/composer.ts');
    expect(render).toContain('function deepenHex');
    expect(render).toContain('function lumaOf');
    expect(render).toContain("ctx.fillStyle = rgba(def.hex, 0.18);");
    expect(render).toContain('const glyphColor = lumaOf(def.hex) > 0.62 ? deepenHex(def.hex, 0.28) : def.hex;');
    expect(read('src/styles.css')).toContain('.composer-sticker-glyph');
  });

  it('flex gap 안에서 문장이 쪼개지지 않게 — 「설정 · 백업」 에서 / 「빈 땅」 을 띄어짐 해소', () => {
    const title = read('src/screens/TitleScreen.tsx');
    expect(title).toMatch(/<p className="slot-modal-note">[\s\S]{0,400}<span>\s*이 기기에 자동 저장돼요 · 백업 파일은 <b>설정 · 백업<\/b>에서 옮길 수 있어요\s*<\/span>/);
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toMatch(/<span>\s*걸어갈 <b>길이나 빈 땅<\/b>을 눌러 주세요!\s*<\/span>/);
  });

  it('하단 알약 안내·실내 확인 바가 좌하단 힌트를 가리지 않게 한다', () => {
    const village = read('src/screens/VillageScreen.tsx');
    expect(village).toContain('const showHintBar = !hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops;');
    expect(village).toMatch(/\{!layoutMode && !showHintBar && \(\s*<div className="map-help"/);
    const interior = read('src/screens/InteriorScreen.tsx');
    expect(interior).toContain('!playerSelected && !exitConfirm && (');
  });

  it('화실·농장 도구판 묶음이 낮은 화면에서 찌그러지지 않는다 (비율 버튼 –/읽기/+ 한 줄)', () => {
    const css = read('src/styles.css');
    expect(css).toContain('.mg4-artist .artist-tools .activity-tool-scroll > .tool-group,');
    expect(css).toContain('.mg4-farmer .farmer-tools .activity-tool-scroll > .tool-group { flex: 0 0 auto; width: auto; }');
  });

  it('README 옛 이름 정리 — 「작은 마을」 과 최신 소개 문구', () => {
    const readme = read('README.md');
    expect(readme.startsWith('# 작은 마을')).toBe(true);
    expect(readme).not.toContain('초등 저학년');
    expect(readme).toContain('v1.2');
    expect(readme).toContain('my-town'); // 내부 저장 키·저장소 이름은 유지
  });
});
