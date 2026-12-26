import { describe, expect, it } from 'vitest';
import { CHAR_FACE_META } from '../src/render/charMeta';
import { CHAR_PART_REFS } from '../src/render/charPartRefs';
import {
  HAIR_STYLE_OPTIONS,
  OUTFIT_STYLE_OPTIONS,
  EXPRESSION_OPTIONS,
  ACCESSORY_OPTIONS,
  SKIN_OPTIONS,
  normalizeAppearance,
  normalizeSkin,
} from '../src/render/resident';
import { ASSET_PATHS } from '../src/assets';
import { residentImagePath } from '../src/render/resident';
import type { ResidentAppearance } from '../src/domain/types';

const HAIRS = ['bob', 'short', 'ponytail', 'bun', 'long', 'buzz', 'side', 'curly'];
const OUTFITS = ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat', 'shirt', 'vest', 'sweater'];

const APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'bob',
  hairColor: '#8A5E45',
  outfitStyle: 'dress',
  outfitColor: '#E8B6B5',
};

describe('v0.3.2 통짜 v2 인형 메타 & 의자 4방향', () => {
  it('선택지가 5헤어(긴 웨이브 포함) · 7의상(제빵사 2종·의사 가운 포함) · 표정 3종 · 소품 8종+없음 체계다', () => {
    expect(HAIR_STYLE_OPTIONS.map((o) => o.id)).toEqual(HAIRS);
    expect(OUTFIT_STYLE_OPTIONS.map((o) => o.id)).toEqual(OUTFITS);
    expect(EXPRESSION_OPTIONS.map((o) => o.id)).toEqual(['smile', 'eyeSmile', 'bigSmile']);
    expect(ACCESSORY_OPTIONS.map((o) => o.id)).toEqual([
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
    // 2단계 직업 소품 3종의 한국어 이름
    expect(ACCESSORY_OPTIONS.find((o) => o.id === 'flower_crown')?.name).toBe('꽃 화관');
    expect(ACCESSORY_OPTIONS.find((o) => o.id === 'stethoscope')?.name).toBe('청진기');
    expect(ACCESSORY_OPTIONS.find((o) => o.id === 'ribbon_brooch')?.name).toBe('리본 브로치');
    // 의상 이름에는 직업 이름을 넣지 않는다 (7종 모두 옷 이름만)
    expect(OUTFIT_STYLE_OPTIONS.map((o) => o.name)).toEqual(['원피스', '멜빵', '티셔츠', '후드', '앞치마', '조리복', '의사 가운', '남방', '조끼', '니트']);
    for (const o of OUTFIT_STYLE_OPTIONS) {
      expect(o.name, o.id).not.toMatch(/제빵사|수의사|플로리스트|패션디자이너/);
    }
    // 의사 가운은 수의사 직업 의상이고, 미리보기 태그도 직업별로 다르다
    const coat = OUTFIT_STYLE_OPTIONS.find((o) => o.id === 'vet_coat');
    expect(coat?.name).toBe('의사 가운');
    expect(coat?.job).toBe(true);
    expect(coat?.jobTag).toBe('수의사');
    expect(OUTFIT_STYLE_OPTIONS.find((o) => o.id === 'baker_chef')?.jobTag).toBe('제빵사');
    expect(OUTFIT_STYLE_OPTIONS.find((o) => o.id === 'baker_chef')?.name).toBe('조리복');
    expect(OUTFIT_STYLE_OPTIONS.find((o) => o.id === 'baker_apron')?.name).toBe('앞치마');
    // 옛 cap(베레모) 헤어는 헤어 목록에서 빠지고 소품 베레모로 옮겨졌다
    expect((HAIR_STYLE_OPTIONS as Array<{ id: string }>).some((o) => o.id === 'cap')).toBe(false);
  });

  it('모든 통짜 인형(8헤어 × 10의상 = 80)에 얼굴 좌표(눈 2 · 입 1)가 있다', () => {
    expect(Object.keys(CHAR_FACE_META)).toHaveLength(80);
    for (const h of HAIRS) {
      for (const o of OUTFITS) {
        const m = CHAR_FACE_META[`${h}|${o}`];
        expect(m, `${h}|${o}`).toBeTruthy();
        expect(m.eyes, `${h}|${o} eyes`).toHaveLength(2);
        expect(m.eyes[0][0], `${h}|${o} left/right eye order`).toBeLessThan(m.eyes[1][0]);
        expect(m.mouth, `${h}|${o} mouth`).toBeTruthy();
        // 입은 두 눈 사이 중앙 아래에 있다
        expect(m.mouth![1]).toBeGreaterThan(m.eyes[0][1]);
        expect(m.mouth![0]).toBeGreaterThan(m.eyes[0][0]);
        expect(m.mouth![0]).toBeLessThan(m.eyes[1][0]);
        // 두 눈은 같은 높이에 있고 얼굴 폭 안에 들어온다
        expect(Math.abs(m.eyes[0][1] - m.eyes[1][1])).toBeLessThan(12);
        expect(m.eyes[1][0] - m.eyes[0][0]).toBeGreaterThan(28);
        expect(m.eyes[1][0] - m.eyes[0][0]).toBeLessThan(90);
        // 눈·입 크기는 프레임(240×340) 안의 합리적인 범위
        for (const e of m.eyes) {
          expect(e[2]).toBeGreaterThan(10);
          expect(e[2]).toBeLessThan(40);
          expect(e[3]).toBeGreaterThan(10);
          expect(e[3]).toBeLessThan(40);
        }
        expect(m.mouth![2]).toBeGreaterThan(10);
        expect(m.mouth![2]).toBeLessThan(50);
      }
    }
  });

  it('색 재칠 기준 HSL(피부·머리·의상)이 자동 생성돼 있다', () => {
    for (const k of ['skin', 'hair', 'fabric'] as const) {
      const [h, s, l] = CHAR_PART_REFS[k];
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
      expect(s).toBeGreaterThan(0.05);
      expect(s).toBeLessThan(0.8);
      expect(l).toBeGreaterThan(0.2);
      expect(l).toBeLessThan(0.85);
    }
  });

  it('인형 에셋은 캐시 버스팅된 char-v032/ 경로만 쓴다 (옛 char/ 238×400 캐시 히트 차단)', () => {
    const charPaths = ASSET_PATHS.filter((p) => p.startsWith('char'));
    // 통짜 인형 80×4(본체·마스크·눈패치·입패치) + 소품 9(v3 7단계 밀짚모자 포함) + 가방 끈 1 + 표정 3 = 333
    expect(charPaths).toHaveLength(333);
    expect(charPaths.every((p) => p.startsWith('char-v032/'))).toBe(true);
    expect(ASSET_PATHS.some((p) => p.startsWith('char/'))).toBe(false);
    expect(residentImagePath(APP)).toBe('char-v032/char-bob-dress.png');
  });

  it('표정 기본값은 smile 이고 알 수 없는 값은 안전하게 보정된다', () => {
    const a = normalizeAppearance(APP);
    expect(a.expression).toBe('smile');
    expect(a.accessory).toBe('none');
    const b = normalizeAppearance({ ...APP, hairStyle: 'long', outfitStyle: 'baker_apron', expression: 'eyeSmile', accessory: 'glasses' });
    expect(b.hairStyle).toBe('long');
    expect(b.outfitStyle).toBe('baker_apron');
    expect(b.expression).toBe('eyeSmile');
    expect(b.accessory).toBe('glasses');
    // 2단계 직업 소품 3종과 의사 가운도 저장값 그대로 유지된다
    for (const acc of ['flower_crown', 'stethoscope', 'ribbon_brooch'] as const) {
      expect(normalizeAppearance({ ...APP, accessory: acc }).accessory).toBe(acc);
    }
    expect(normalizeAppearance({ ...APP, outfitStyle: 'vet_coat' }).outfitStyle).toBe('vet_coat');
    // 옛 줄자(tape_measure) 저장값은 리본 브로치로 이어 준다
    expect(normalizeAppearance({ ...APP, accessory: 'tape_measure' as never }).accessory).toBe('ribbon_brooch');
  });

  it('피부색은 밝은 2톤(크림·꿀빛)이고 예전 4톤 저장값은 가까운 톤으로 안전하게 보정된다', () => {
    expect(SKIN_OPTIONS.map((o) => o.id)).toEqual(['#FBE3CE', '#F1CCA9']);
    expect(normalizeSkin('#FBE3CE')).toBe('#FBE3CE');
    expect(normalizeSkin('#f1cca9')).toBe('#F1CCA9');
    // 예전 살구·카라멜 등 진한 톤 저장값 → 밝은 톤으로 폴백
    expect(normalizeSkin('#E2B48C')).toBe('#F1CCA9');
    expect(normalizeSkin('#C3946E')).toBe('#F1CCA9');
    expect(normalizeSkin('#ffe1c4')).toBe('#FBE3CE');
    expect(normalizeSkin('unknown')).toBe('#FBE3CE');
    const legacy = normalizeAppearance({ ...APP, skin: '#C3946E' });
    expect(SKIN_OPTIONS.map((o) => o.id)).toContain(legacy.skin);
    // 저장 원본은 건드리지 않는다
    const src = { ...APP, skin: '#C3946E' };
    normalizeAppearance(src);
    expect(src.skin).toBe('#C3946E');
  });
});
