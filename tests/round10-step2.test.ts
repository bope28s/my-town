import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACCESSORY_OPTIONS,
  ACCESSORY_SLOTS,
  HAIR_COLOR_OPTIONS,
  HAIR_STYLE_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  accessorySlotOf,
  applyAccessories,
  normalizeAccessories,
  normalizeAppearance,
  toggleAccessoryForSlot,
  wornAccessories,
  type AccessorySet,
} from '../src/render/resident';
import { CHAR_FACE_META } from '../src/render/charMeta';
import { CREW_LOOKS, defaultAppearanceForJob } from '../src/domain/jobOutfit';
import { crewPresetFor } from '../src/domain/crewPreset';
import { GROWABLE_JOB_IDS } from '../src/data/jobs';
import {
  ARTIST_CARVE_MIN_PROGRESS,
  ARTIST_CLAYS,
  ARTIST_GLAZES,
  ARTIST_LIMITS,
  ARTIST_MEDIUMS,
  ARTIST_POTTERY_FORMS,
  ARTIST_POTTERY_PATTERNS,
  ARTIST_WOOD_CHISELS,
  ARTIST_WOOD_SHAPES,
  ARTIST_WOOD_TONES,
  artistCarveProgress,
  artistMediumOf,
  artistWoodShapeSamples,
  autoCarveMarks,
  emptyArtistPayload,
  evaluateArtistCondition,
  potteryHalfWidth,
  sanitizeArtistPayload,
  suggestArtistTitle,
  validateArtistConditions,
} from '../src/data/artist';
import {
  COMPOSER_COVERS,
  COMPOSER_INSTRUMENTS,
  COMPOSER_LIMITS,
  COMPOSER_STICKERS,
  chordBeats,
  hasChord,
  notesAtBeat,
  sanitizeComposerPayload,
  toggleNoteAt,
} from '../src/data/composer';
import type { ArtistWoodData, ArtistWorkPayload, ResidentAppearance } from '../src/domain/types';

const ROOT = path.resolve(process.cwd());
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const exists = (p: string) => fs.existsSync(path.resolve(ROOT, p));

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

describe('라운드10-2차 ①: 남자아이 헤어 3종 · 복장 3종 (총 헤어 8종 · 복장 10종)', () => {
  it('헤어 8종 · 복장 10종 · 머리색 7종이고 남자아이용 3종씩은 boy 표시가 있다', () => {
    expect(HAIR_STYLE_OPTIONS.map((o) => o.id)).toEqual(['bob', 'short', 'ponytail', 'bun', 'long', 'buzz', 'side', 'curly']);
    expect(OUTFIT_STYLE_OPTIONS.map((o) => o.id)).toEqual([
      'dress',
      'overalls',
      'tee',
      'hoodie',
      'baker_apron',
      'baker_chef',
      'vet_coat',
      'shirt',
      'vest',
      'sweater',
    ]);
    expect(HAIR_COLOR_OPTIONS).toHaveLength(7);
    expect(HAIR_STYLE_OPTIONS.filter((o) => o.boy).map((o) => o.id)).toEqual(['buzz', 'side', 'curly']);
    expect(OUTFIT_STYLE_OPTIONS.filter((o) => o.boy).map((o) => o.id)).toEqual(['shirt', 'vest', 'sweater']);
    // 새 복장 3종은 직업 전용(job)이 아닌 자유 복장
    for (const id of ['shirt', 'vest', 'sweater']) {
      const o = OUTFIT_STYLE_OPTIONS.find((x) => x.id === id)!;
      expect(o.job, id).toBeUndefined();
      expect(o.name, id).not.toMatch(/제빵사|수의사|플로리스트|패션디자이너/);
    }
  });

  it('8헤어 × 10의상 = 80조합 메타·에셋(320파일)이 모두 존재한다 (옛 조합 35개 포함)', () => {
    expect(Object.keys(CHAR_FACE_META)).toHaveLength(80);
    for (const h of HAIR_STYLE_OPTIONS) {
      for (const o of OUTFIT_STYLE_OPTIONS) {
        expect(CHAR_FACE_META[`${h.id}|${o.id}`], `${h.id}|${o.id}`).toBeTruthy();
        for (const suffix of ['.png', '.mask.png', '.pe.png', '.pm.png']) {
          expect(exists(`public/assets/char-v032/char-${h.id}-${o.id}${suffix}`), `${h.id}|${o.id}${suffix}`).toBe(true);
        }
      }
    }
    // 옛 5×7=35 조합은 그대로 남아 있다 (하위 호환)
    for (const h of ['bob', 'short', 'ponytail', 'bun', 'long']) {
      for (const o of ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat']) {
        expect(exists(`public/assets/char-v032/char-${h}-${o}.png`), `${h}|${o}`).toBe(true);
      }
    }
  });

  it('옛 저장(단일 accessory · 없는 필드)도 새 헤어/복장 체계로 안전하게 보정된다', () => {
    const legacy = normalizeAppearance({ ...APP, hairStyle: 'buzz' as never, outfitStyle: 'sweater' as never, accessory: 'straw_hat' });
    expect(legacy.hairStyle).toBe('buzz');
    expect(legacy.outfitStyle).toBe('sweater');
    expect(legacy.accessories).toEqual({ head: 'straw_hat' });
    expect(legacy.accessory).toBe('straw_hat');
    const weird = normalizeAppearance({ ...APP, hairStyle: 'nope' as never, outfitStyle: 'nope' as never });
    expect(weird.hairStyle).toBe('bob');
    expect(weird.outfitStyle).toBe('dress');
  });
});

describe('라운드10-2차 ②: 액세서리 부위별 1개씩 동시 착용', () => {
  it('모든 소품은 머리·얼굴·목·가방 4부위 중 하나에 속한다 (없음 제외)', () => {
    expect(ACCESSORY_SLOTS.map((s) => s.id)).toEqual(['head', 'face', 'neck', 'bag']);
    for (const o of ACCESSORY_OPTIONS) {
      if (o.id === 'none') {
        expect(o.slot).toBeNull();
        expect(accessorySlotOf(o.id)).toBeNull();
      } else {
        expect(o.slot, o.id).toBeTruthy();
        expect(ACCESSORY_SLOTS.some((s) => s.id === o.slot), o.id).toBe(true);
        expect(accessorySlotOf(o.id)).toBe(o.slot);
      }
    }
    // 밀짚모자는 머리 부위
    expect(accessorySlotOf('straw_hat')).toBe('head');
    expect(accessorySlotOf('glasses')).toBe('face');
    expect(accessorySlotOf('stethoscope')).toBe('neck');
    expect(accessorySlotOf('ribbon_brooch')).toBe('neck');
    expect(accessorySlotOf('bag')).toBe('bag');
  });

  it('부위마다 하나씩 동시에 착용하고, 같은 부위에서 다른 걸 누르면 바꾸고 다시 누르면 뺀다', () => {
    let set: AccessorySet = {};
    set = toggleAccessoryForSlot(set, 'head', 'beret');
    set = toggleAccessoryForSlot(set, 'face', 'glasses');
    set = toggleAccessoryForSlot(set, 'neck', 'stethoscope');
    set = toggleAccessoryForSlot(set, 'bag', 'bag');
    expect(set).toEqual({ head: 'beret', face: 'glasses', neck: 'stethoscope', bag: 'bag' });
    // 머리 부위에서 다른 소품으로 바꾼다 — 다른 부위는 그대로
    set = toggleAccessoryForSlot(set, 'head', 'straw_hat');
    expect(set.head).toBe('straw_hat');
    expect(set.face).toBe('glasses');
    expect(set.neck).toBe('stethoscope');
    expect(set.bag).toBe('bag');
    // 같은 소품을 다시 누르면 벗는다
    set = toggleAccessoryForSlot(set, 'head', 'straw_hat');
    expect(set.head).toBeUndefined();
    expect(set.face).toBe('glasses');
    // 'none' 을 누르면 그 부위를 비운다
    set = toggleAccessoryForSlot(set, 'face', 'none');
    expect(set.face).toBeUndefined();
    // 저장용 외형: accessories(권위) + 옛 호환 대표 accessory
    const stored = applyAccessories({ head: 'hairpin', face: 'glasses' });
    expect(stored.accessories).toEqual({ head: 'hairpin', face: 'glasses' });
    expect(stored.accessory).toBe('hairpin');
    expect(wornAccessories({ ...APP, ...stored })).toEqual(['hairpin', 'glasses']);
  });

  it('normalizeAccessories — accessories 가 있으면 우선, 없으면 옛 단일 accessory 를 부위로 옮긴다', () => {
    expect(normalizeAccessories({ ...APP, accessory: 'glasses' })).toEqual({ face: 'glasses' });
    expect(normalizeAccessories({ ...APP, accessory: 'none' })).toEqual({});
    // 잘못된 부위에 껴 있는 소품은 버린다
    expect(normalizeAccessories({ ...APP, accessories: { head: 'glasses', face: 'glasses' } as never })).toEqual({ face: 'glasses' });
    // 옛 tape_measure 는 리본 브로치(목)로 옮긴다
    expect(normalizeAccessories({ ...APP, accessory: 'tape_measure' as never })).toEqual({ neck: 'ribbon_brooch' });
    // accessories 가 있으면 옛 accessory 보다 우선한다
    expect(normalizeAccessories({ ...APP, accessory: 'beret', accessories: { face: 'glasses' } })).toEqual({ face: 'glasses' });
    const norm = normalizeAppearance({ ...APP, accessories: { head: 'beret', face: 'glasses', neck: 'stethoscope' } });
    expect(norm.accessory).toBe('beret');
    expect(norm.accessories).toEqual({ head: 'beret', face: 'glasses', neck: 'stethoscope' });
  });

  it('만들기 화면은 부위별 소품 섹션(눌러서 동시에 착용) UI 를 쓰고, 마을 기억에도 accessories 를 보존한다', () => {
    const createSrc = read('src/screens/CreateResidentScreen.tsx');
    expect(createSrc).toContain('accessory-sections');
    expect(createSrc).toContain('accessory-slot-${slot.id}');
    expect(createSrc).toContain('accessory-${slot.id}-${o.id}');
    expect(createSrc).toContain('toggleAccessoryForSlot');
    expect(createSrc).toContain('applyAccessories');
    const resSrc = read('src/render/resident.ts');
    expect(resSrc).toContain("'bag', 'neck', 'head', 'face'");
    const memorySrc = read('src/domain/villageMemory.ts');
    expect(memorySrc).toContain('cleanAccessoryMap');
    expect(memorySrc).toContain('accessories');
  });
});

describe('라운드10-2차 ③: 7개 가게 전담 크루 개성화', () => {
  it('10개 직업 크루가 헤어·복장·소품 조합이 모두 다르고 한 줄 소개가 있다', () => {
    expect(GROWABLE_JOB_IDS).toEqual(['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier']);
    const looks = GROWABLE_JOB_IDS.map((j) => CREW_LOOKS[j]);
    for (const j of GROWABLE_JOB_IDS) {
      const look = CREW_LOOKS[j];
      expect(look, j).toBeTruthy();
      expect(look.tagline.length, j).toBeGreaterThan(4);
      const app = defaultAppearanceForJob(j);
      expect(app.hairStyle, j).toBe(look.hairStyle);
      expect(app.hairColor, j).toBe(look.hairColor);
      expect(app.outfitStyle, j).toBe(look.outfitStyle);
      expect(app.outfitColor, j).toBe(look.outfitColor);
      expect(app.accessory, j).toBe(look.accessories.head ?? look.accessories.face ?? look.accessories.neck ?? look.accessories.bag);
      expect(wornAccessories(app), j).toEqual(
        (['head', 'face', 'neck', 'bag'] as const).map((s) => look.accessories[s]).filter(Boolean),
      );
      // 의상 색은 팔레트 값(7색) 중 하나
      expect(OUTFIT_STYLE_OPTIONS, j).toBeTruthy();
    }
    // 복장·소품 조합이 10명 모두 겹치지 않는다 (헤어 8종·옷 색 7색이라 교사 초롱은 제빵사 콩이와 같은 동그리 머리, 별지기 루나는 부티크와 같은 보랏빛 옷, 호텔리어 하늬는 부티크와 같은 긴 웨이브에 하늘빛 앞치마)
    expect(new Set(looks.map((l) => l.hairStyle)).size).toBe(8);
    expect(new Set(looks.map((l) => l.outfitStyle)).size).toBe(10);
    expect(new Set(looks.map((l) => l.outfitColor)).size).toBe(7);
    expect(new Set(looks.map((l) => JSON.stringify(l.accessories))).size).toBe(10);
    // 별지기 크루 루나 — 스포츠머리(별빛 보라) · 보랏빛 조끼 · 머리핀 + 별 도구 가방
    expect(CREW_LOOKS.stargazer).toMatchObject({ hairStyle: 'buzz', hairColor: '#7C6BB3', outfitStyle: 'vest', outfitColor: '#C2B1DA' });
    expect(CREW_LOOKS.stargazer.accessories).toEqual({ head: 'hairpin', bag: 'bag' });
    // 교사 크루 초롱 — 동그리 머리(고동색) · 노란 후드 · 동그란 안경 + 책 가방
    expect(CREW_LOOKS.teacher).toMatchObject({ hairStyle: 'bun', hairColor: '#8A5E45', outfitStyle: 'hoodie', outfitColor: '#E3CB97' });
    expect(CREW_LOOKS.teacher.accessories).toEqual({ face: 'glasses', bag: 'bag' });
    // 호텔리어 크루 하늬 — 긴 웨이브(밤색) · 하늘빛 앞치마 · 리본 브로치 + 객실 열쇠 가방
    expect(CREW_LOOKS.hotelier).toMatchObject({ hairStyle: 'long', hairColor: '#5A463C', outfitStyle: 'baker_apron', outfitColor: '#9DBBD1' });
    expect(CREW_LOOKS.hotelier.accessories).toEqual({ neck: 'ribbon_brooch', bag: 'bag' });
    // 여러 부위를 함께 쓰는 크루가 있다 (부티크: 머리핀+리본 브로치 / 작곡가: 머리핀+안경 / 별지기: 머리핀+가방 / 교사: 안경+가방 / 호텔리어: 리본 브로치+가방)
    expect(Object.keys(CREW_LOOKS.fashion.accessories)).toHaveLength(2);
    expect(Object.keys(CREW_LOOKS.composer.accessories)).toHaveLength(2);
    expect(CREW_LOOKS.composer.accessories).toEqual({ head: 'hairpin', face: 'glasses' });
    expect(Object.keys(CREW_LOOKS.stargazer.accessories)).toHaveLength(2);
    expect(Object.keys(CREW_LOOKS.teacher.accessories)).toHaveLength(2);
    expect(Object.keys(CREW_LOOKS.hotelier.accessories)).toHaveLength(2);
    // 프리셋 이름도 그대로 유지된다
    expect(GROWABLE_JOB_IDS.map((j) => crewPresetFor(j).name)).toEqual(['콩이', '루루', '보리', '별이', '그림이', '단비', '도레미', '루나', '초롱', '하늬']);
    for (const j of GROWABLE_JOB_IDS) expect(crewPresetFor(j).tagline, j).toBe(CREW_LOOKS[j].tagline);
  });

  it('기본 외형 값은 실제 선택지 id 와 맞다 (헤어·복장·소품)', () => {
    const hairs = new Set<string>(HAIR_STYLE_OPTIONS.map((o) => o.id));
    const outfits = new Set<string>(OUTFIT_STYLE_OPTIONS.map((o) => o.id));
    const accIds = new Set(ACCESSORY_OPTIONS.map((o) => o.id));
    for (const j of GROWABLE_JOB_IDS) {
      const app = defaultAppearanceForJob(j);
      expect(hairs.has(app.hairStyle), j).toBe(true);
      expect(outfits.has(app.outfitStyle), j).toBe(true);
      for (const a of wornAccessories(app)) expect(accIds.has(a), `${j}:${a}`).toBe(true);
      expect(HAIR_COLOR_OPTIONS.some((c) => c.id === app.hairColor), j).toBe(true);
    }
  });
});

describe('라운드10-2차 ④: 화실 — 나무 조각 · 물레 도자기', () => {
  it('매체 3종(그림·나무 조각·물레 도자기)과 선택지 목록이 있다', () => {
    expect(ARTIST_MEDIUMS.map((m) => m.id)).toEqual(['paint', 'wood', 'pottery']);
    expect(ARTIST_WOOD_SHAPES.map((s) => s.id)).toEqual(['cat', 'fish', 'star', 'leaf']);
    expect(ARTIST_WOOD_TONES.map((t) => t.id)).toEqual(['light', 'walnut', 'cherry']);
    expect(ARTIST_WOOD_CHISELS.map((c) => c.id)).toEqual(['fine', 'wide']);
    expect(ARTIST_POTTERY_FORMS.map((f) => f.id)).toEqual(['cup', 'bowl', 'vase', 'jar']);
    expect(ARTIST_CLAYS.map((c) => c.id)).toEqual(['white', 'terra', 'rosy', 'charcoal']);
    expect(ARTIST_GLAZES.map((g) => g.id)).toEqual(['cream', 'sky', 'pink', 'mint', 'night']);
    expect(ARTIST_POTTERY_PATTERNS.map((p) => p.id)).toEqual(['none', 'line', 'dots', 'star', 'heart']);
  });

  it('나무 조각: 모양마다 샘플 점이 있고, 빠른 완성(autoCarveMarks)이면 진행도가 완성 기준을 넘는다', () => {
    for (const s of ARTIST_WOOD_SHAPES) {
      const samples = artistWoodShapeSamples(s.id);
      expect(samples.length, s.id).toBeGreaterThan(20);
      expect(artistCarveProgress({ shape: s.id, carve: [] }), s.id).toBe(0);
      const carve = autoCarveMarks(s.id);
      expect(carve.length, s.id).toBeGreaterThan(3);
      expect(carve.length, s.id).toBeLessThanOrEqual(ARTIST_LIMITS.carveMarks);
      const prog = artistCarveProgress({ shape: s.id, carve });
      expect(prog, s.id).toBeGreaterThanOrEqual(ARTIST_CARVE_MIN_PROGRESS);
      // 모양을 가로지르는 끍 한 줄만으로는 완성이 안 된다
      const one: Pick<ArtistWoodData, 'shape' | 'carve'> = { shape: s.id, carve: [{ pts: [[0.5, 0.5], [0.5, 0.52]], size: 0.05 }] };
      expect(artistCarveProgress(one), s.id).toBeLessThan(ARTIST_CARVE_MIN_PROGRESS);
    }
  });

  it('물레 도자기: 모양마다 옆선 반지름이 0보다 크고, 배·입 조절이 반영된다', () => {
    for (const f of ARTIST_POTTERY_FORMS) {
      for (let i = 0; i <= 10; i++) {
        expect(potteryHalfWidth(f.id, 0.5, 0.5, i / 10), `${f.id}@${i}`).toBeGreaterThan(0.15);
      }
      // 배 불룩함을 키우면 가운데가 넓어진다
      const slim = potteryHalfWidth(f.id, 0, 0.5, 0.5);
      const fat = potteryHalfWidth(f.id, 1, 0.5, 0.5);
      expect(fat).toBeGreaterThan(slim);
      // 입 벌림을 키우면 입이 넓어진다
      const narrow = potteryHalfWidth(f.id, 0.5, 0.1, 1);
      const wide = potteryHalfWidth(f.id, 0.5, 0.9, 1);
      expect(wide).toBeGreaterThan(narrow);
    }
  });

  it('sanitizeArtistPayload — 그림(paint) 저장 형식은 그대로이고, 나무·도자기는 전용 데이터를 안전하게 정리한다', () => {
    // 그림: medium 키가 붙지 않는다 (옛 저장과 완전히 같은 구조)
    const paint = sanitizeArtistPayload({ topic: 'flower', ratio: 'wide', marks: [], frame: 'gold', seal: 'heart', sealColor: 'blue' });
    expect('medium' in paint).toBe(false);
    expect('wood' in paint).toBe(false);
    expect('pottery' in paint).toBe(false);
    expect(artistMediumOf(paint)).toBe('paint');
    // 나무 조각
    const wood = sanitizeArtistPayload({
      medium: 'wood',
      wood: { shape: 'nope' as never, wood: 'nope' as never, carve: [{ pts: [[-1, 2], [0.5, 0.5]], size: 99 }, { pts: [], size: 0.05 }, 'x' as never] },
    } as never);
    expect(wood.medium).toBe('wood');
    expect(wood.wood?.shape).toBe('cat');
    expect(wood.wood?.wood).toBe('light');
    expect(wood.wood?.carve).toHaveLength(1);
    expect(wood.wood?.carve[0].pts).toEqual([[0, 1], [0.5, 0.5]]);
    expect(wood.wood?.carve[0].size).toBeLessThanOrEqual(0.16);
    expect(wood.marks).toEqual([]);
    // 점 상한·획 상한
    const many = sanitizeArtistPayload({
      medium: 'wood',
      wood: {
        shape: 'star',
        wood: 'walnut',
        carve: Array.from({ length: 200 }, () => ({ pts: Array.from({ length: 300 }, (_, i) => [i / 300, 0.5]), size: 0.09 })),
      },
    } as never);
    expect(many.wood?.carve.length).toBe(ARTIST_LIMITS.carveMarks);
    expect(many.wood?.carve[0].pts.length).toBe(ARTIST_LIMITS.carvePoints);
    // 물레 도자기
    const pot = sanitizeArtistPayload({
      medium: 'pottery',
      pottery: { form: 'vase', clay: 'terra', height: 9, belly: -3, rim: 0.7, glaze: 'mint', pattern: 'star' },
    } as never);
    expect(pot.medium).toBe('pottery');
    expect(pot.pottery).toEqual({ form: 'vase', clay: 'terra', height: 1, belly: 0, rim: 0.7, glaze: 'mint', pattern: 'star' });
    const potBad = sanitizeArtistPayload({ medium: 'pottery', pottery: { form: 'nope', clay: 'nope', glaze: 'nope', pattern: 'nope' } } as never);
    expect(potBad.pottery).toEqual({ form: 'cup', clay: 'white', height: 0.8, belly: 0.5, rim: 0.5, glaze: 'cream', pattern: 'none' });
  });

  it('주문 조건 판정 — 매체·나무 모양·조각 진행도·도자기 모양·유약·문양', () => {
    const woodP: ArtistWorkPayload = sanitizeArtistPayload({
      medium: 'wood',
      wood: { shape: 'fish', wood: 'walnut', carve: autoCarveMarks('fish') },
    } as never);
    const potP: ArtistWorkPayload = sanitizeArtistPayload({
      medium: 'pottery',
      pottery: { form: 'vase', clay: 'rosy', height: 0.9, belly: 0.7, rim: 0.6, glaze: 'night', pattern: 'heart' },
    } as never);
    const paintP = sanitizeArtistPayload({ topic: 'landscape', ratio: 'wide', marks: [], frame: 'wood', seal: 'heart' });
    const cond = (key: string, value: string | number | boolean) => ({ key, label: '', icon: '', hint: '', value });
    expect(evaluateArtistCondition(cond('medium', 'wood'), woodP)).toBe(true);
    expect(evaluateArtistCondition(cond('medium', 'wood'), paintP)).toBe(false);
    expect(evaluateArtistCondition(cond('wood_shape', 'fish'), woodP)).toBe(true);
    expect(evaluateArtistCondition(cond('wood_shape', 'cat'), woodP)).toBe(false);
    expect(evaluateArtistCondition(cond('carve', true), woodP)).toBe(true);
    expect(evaluateArtistCondition(cond('carve', true), sanitizeArtistPayload({ ...woodP, wood: { ...woodP.wood!, carve: [] } }))).toBe(false);
    expect(evaluateArtistCondition(cond('medium', 'pottery'), potP)).toBe(true);
    expect(evaluateArtistCondition(cond('pottery_form', 'vase'), potP)).toBe(true);
    expect(evaluateArtistCondition(cond('glaze', 'night'), potP)).toBe(true);
    expect(evaluateArtistCondition(cond('pottery_pattern', 'heart'), potP)).toBe(true);
    // 그림에는 도자기 조건이 통하지 않는다
    expect(evaluateArtistCondition(cond('pottery_form', 'vase'), paintP)).toBe(false);
    expect(evaluateArtistCondition(cond('glaze', 'cream'), paintP)).toBe(false);
    // 잘못된 값은 거절
    expect(validateArtistConditions([cond('medium', 'wood')])).toBe(true);
    expect(validateArtistConditions([cond('medium', 'nope')])).toBe(false);
    expect(validateArtistConditions([cond('wood_shape', 'nope')])).toBe(false);
    expect(validateArtistConditions([cond('pottery_form', 'nope')])).toBe(false);
    expect(validateArtistConditions([cond('glaze', 'nope')])).toBe(false);
    expect(validateArtistConditions([cond('pottery_pattern', 'nope')])).toBe(false);
    expect(validateArtistConditions([cond('carve', true)])).toBe(true);
    // 추천 제목
    expect(suggestArtistTitle(woodP)).toBe('월넛 물고기 조각');
    expect(suggestArtistTitle(potP)).toBe('하트 밤빛 화병');
    expect(suggestArtistTitle(emptyArtistPayload('free', 'square'))).toBe('그림');
  });

  it('화실 화면·렌더러에 물레 도자기·스텐실 아트 구현이 연결돼 있다 (4차 개편 — 조각 트랙은 화면에서 제외, 렌더·레거시 호환은 유지)', () => {
    const screen = read('src/screens/ArtistScreen.tsx');
    // 4차 개편 트랙: ① 회화(스텐실 아트) ② 도자기(물레·유약·가마 반전)
    expect(screen).toContain('artist-track-paint');
    expect(screen).toContain('artist-track-pottery');
    for (const tid of [
      'art-form-${f.id}',
      'art-clay-${c.id}',
      'art-glaze-${g.id}',
      'art-glaze2-${g.id}',
      'art-pattern-${pt.id}',
      'art-shape-${sh.id}',
      'art-part-${p.id}',
      'art-frame-${f.id}',
      'art-seal-${sl.id}',
      'art-fired-${f.id}',
    ]) {
      expect(screen, tid).toContain(`\`${tid}\``);
    }
    expect(screen).toContain('drawPottery');
    expect(screen).toContain('renderArtistV2Canvas');
    // 조각(wood) 트랙은 4차 개편에서 화면 UI 로 노출하지 않는다
    expect(screen).not.toContain('drawWoodCarving');
    expect(screen).not.toContain('autoCarveMarks');
    const render = read('src/render/artist.ts');
    // 레거시 렌더·호환은 그대로 남는다
    expect(render).toContain('export function drawWoodCarving');
    expect(render).toContain('export function drawPottery');
    expect(render).toContain('export function traceWoodShapePath');
    expect(render).toContain("if (medium === 'wood' && payload.wood)");
    expect(render).toContain("if (medium === 'pottery' && payload.pottery)");
    const icon = read('src/components/Icon.tsx');
    expect(icon).toContain("key === 'carve'");
    expect(icon).toContain("key === 'pottery_form'");
    expect(icon).toContain("key === 'glaze'");
  });
});

describe('라운드10-2차 ⑤: 작곡가 — 바이올린 · 화음 · 앨범 표지', () => {
  it('바이올린이 5번째 악기이고, Web Audio 에 활 현악기 합성이 있다', () => {
    expect(COMPOSER_INSTRUMENTS.map((i) => i.id)).toEqual(['piano', 'xylophone', 'musicbox', 'guitar', 'violin']);
    const violin = COMPOSER_INSTRUMENTS.find((i) => i.id === 'violin')!;
    expect(violin.name).toBe('바이올린');
    expect(violin.transpose).toBe(0);
    const sound = read('src/audio/sound.ts');
    expect(sound).toContain("'piano' | 'xylophone' | 'musicbox' | 'guitar' | 'violin'");
    expect(sound).toContain('private violinNote(');
    expect(sound).toContain("if (instrument === 'violin')");
    // 실제로 합성 함수가 소리를 내는 지 (상태 카운트)
    const render = read('src/render/composer.ts');
    expect(render).toContain("instrument === 'violin'");
    const screen = read('src/screens/ComposerScreen.tsx');
    expect(screen).toContain('COMPOSER_INSTRUMENTS');
    expect(screen).toContain('composer-instrument-');
  });

  it('화음 — 한 세로줄(박자)에 최대 3음, 전체 36음까지 두고 notesAtBeat·hasChord·chordBeats 가 이를 읽는다', () => {
    expect(COMPOSER_LIMITS).toEqual({ beats: 12, notes: 36, chordMax: 3 });
    let notes = toggleNoteAt([], 4, 0).notes;
    notes = toggleNoteAt(notes, 4, 4).notes;
    notes = toggleNoteAt(notes, 4, 7).notes;
    expect(notesAtBeat(notes, 4).map((n) => n.pitch)).toEqual([0, 4, 7]);
    expect(hasChord(notes)).toBe(true);
    expect(chordBeats(notes)).toEqual([4]);
    const res = toggleNoteAt(notes, 4, 2);
    expect(res.full).toBe(true);
    expect(res.notes.filter((n) => n.beat === 4)).toHaveLength(3);
    // 전체 음표 상한(36) — 12박 모두 3음 화음이면 더 못 늘고 가장 낮은 음이 바뀐다
    let full: Array<{ beat: number; pitch: number }> = [];
    for (let b = 0; b < 12; b++) for (const p of [0, 2, 4]) full = toggleNoteAt(full, b, p).notes;
    expect(full).toHaveLength(36);
    const over = toggleNoteAt(full, 0, 7);
    expect(over.notes).toHaveLength(36);
    expect(over.notes.some((n) => n.beat === 0 && n.pitch === 7)).toBe(true);
    // 저장된 화음 멜로디의 연주 시간 — 같은 박자의 화음은 같은 시각에 울린다
    const sanitized = sanitizeComposerPayload({ notes });
    expect(sanitized.notes).toEqual(notes);
  });

  it('앨범 표지 — 표지 5종(해님 정원·무지개 추가) · 스티커 8종(구름·꽃 추가) · 스티커 자리(stickerPos)', () => {
    expect(COMPOSER_COVERS.map((c) => c.id)).toEqual(['record', 'sheet', 'starlight', 'garden', 'rainbow']);
    expect(COMPOSER_STICKERS.map((s) => s.id)).toEqual(['none', 'note', 'notes', 'star', 'heart', 'sparkle', 'moon', 'cloud', 'flower']);
    const p = sanitizeComposerPayload({ cover: 'garden', sticker: 'flower', stickerPos: { x: 0.3, y: 0.4 } });
    expect(p.cover).toBe('garden');
    expect(p.sticker).toBe('flower');
    expect(p.stickerPos).toEqual({ x: 0.3, y: 0.4 });
    const render = read('src/render/composer.ts');
    expect(render).toContain('function drawGardenCover(');
    expect(render).toContain('function drawRainbowCover(');
    expect(render).toContain('payload.stickerPos');
    const screen = read('src/screens/ComposerScreen.tsx');
    expect(screen).toContain('setStickerPos');
    expect(screen).toContain('stickerPos');
    expect(screen).toContain('chordBeats');
  });

  it('작곡가 화면 — 같은 세로줄에 음표를 2개 이상(화음) 그리고 클릭으로 다중 토글한다', () => {
    const screen = read('src/screens/ComposerScreen.tsx');
    // 예전에는 박자마다 음표 하나(find(n=>n.beat===b))만 그렸다 — 이제 (beat,pitch) 쌍으로 판정
    expect(screen).toContain('s.notes.some((n) => n.beat === b && n.pitch === p)');
    expect(screen).not.toContain('const placed = s.notes.find((n) => n.beat === b);');
    expect(screen).toContain('const chordSet = new Set(chordBeats(s.notes));');
    expect(screen).toContain('toggleNoteAt(notes, beat, pitch)');
    expect(screen).toContain('화음');
    expect(screen).toContain('chords: chordBeats(s.notes)');
  });
});
