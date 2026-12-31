import type {
  AccessoryId,
  AccessorySlot,
  ExpressionId,
  HairStyleId,
  OutfitStyleId,
  ResidentAppearance,
} from '../domain/types';
import { assetSize, BIG_SMILE_ASSET, getImage, imageToCanvas } from '../assets';
import { CHAR_PART_REFS, type HslRef } from './charPartRefs';
import { CHAR_FACE_META } from './charMeta';
import { drawFashionWork as drawFashionWorkImpl } from './fashion';

/**
 * 주민 캐릭터 — v0.3.2 통짜 v2 인형 렌더러
 *  - `public/assets/char-v032/char-{hair}-{outfit}.png` (480×680 정규 프레임 투명 PNG):
 *    (경로를 v0.2의 238×400 `char/`와 분리해 브라우저·SW 캐시의 옛 이미지가 절대 히트하지 않게 한다)
 *    v2 소프트 3D 통짜 인형(3등신 피규어 톤) 5헤어 × 7의상(일반 4 + 제빵사 2 + 의사 가운) = 35종.
 *  - 피부색(2) · 머리색(6) · 옷 색(7, 하양·크림 화이트 포함) 재칠은 에셋 빌드 시 만든
 *    **분리 마스크**(`char-*.mask.png`: R=머리, G=피부, B=의상)**의 가중치로만** 적용해
 *    턱선·볼 경계가 머리카락으로 오인되는 번짐을 원천 차단한다.
 *  - 의사 가운(vet_coat)은 원본이 흰색이라 밝기 기준을 자기 원본에서 재고, 옷 색 7종(하양 포함)을 항상 염색한다.
 *    하양(크림 화이트)은 가운의 원본 흰 톤을 살리고, 다른 의상에서도 같은 밝은 크림 톤으로 염색된다.
 *  - 표정 3종: 기본 미소(원본 그대로) / 눈웃음(눈 영역만 주변 피부로 인페인팅 후 호 눈) /
 *    활짝 웃음(입 영역 인페인팅 후 열린 입).
 *  - 소품 8종은 통짜 인형 위에 얹는 별도 3D 레이어(acc-*.png). 베레모는 옷 색을 따른다.
 *    공용 5종(제빵사 모자·베레모·머리핀·안경·가방) + 2단계 직업 소품 3종(꽃 화관·청진기·리본 브로치).
 */

export const RESIDENT_W = 240;
export const RESIDENT_H = 340;
const DPR = 2;
const FW = RESIDENT_W * DPR; // 480
const FH = RESIDENT_H * DPR; // 680

/** 기본값일 때는 원본 픽셀을 그대로 쓴다 (v2 퀄리티 100%) */
const BASE_SKIN = '#FBE3CE';
const BASE_HAIR = '#8A5E45';
const BASE_OUTFIT = '#A8BCA1';

// ── 선택지 ──────────────────────────────────────────────────
export const SKIN_OPTIONS = [
  { id: '#FBE3CE', name: '크림' },
  { id: '#F1CCA9', name: '꿀빛' },
];

export const HAIR_COLOR_OPTIONS = [
  { id: '#5A463C', name: '밤색' },
  { id: '#8A5E45', name: '고동색' },
  { id: '#D9B577', name: '금발' },
  { id: '#3F3A38', name: '흑발' },
  { id: '#D49AA8', name: '분홍' },
  { id: '#93AFC8', name: '파랑' },
  // 라운드10-2차 — 작곡가 크루 '도레미'의 별빛 보라 머리
  { id: '#7C6BB3', name: '보라' },
];

/** 옷 색 기본값(분홍) — 의사 가운을 벗어날 때 자동으로만 바꿔 둔 하양은 이 값으로 돌아간다 */
export const OUTFIT_DEFAULT_COLOR = '#E8B6B5';
/** '하양(크림 화이트)' 옷 색 id — 의사 가운(vet_coat)을 고르면 이 색이 기본값이 된다 */
export const OUTFIT_WHITE_COLOR = '#F8F4EC';

export const OUTFIT_COLOR_OPTIONS = [
  { id: OUTFIT_DEFAULT_COLOR, name: '분홍' },
  { id: '#A8BCA1', name: '민트' },
  { id: '#9DBBD1', name: '하늘' },
  { id: '#E3CB97', name: '노랑' },
  { id: '#C2B1DA', name: '보라' },
  { id: '#E0B394', name: '살구' },
  // 크림 화이트 — 의사 가운의 기본색이고 다른 의상도 고르면 크림 화이트로 염색된다
  { id: OUTFIT_WHITE_COLOR, name: '하양' },
];

export const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; name: string; boy?: boolean }> = [
  { id: 'bob', name: '단발' },
  { id: 'short', name: '짧은 머리' },
  { id: 'ponytail', name: '양갈래' },
  { id: 'bun', name: '동그리' },
  { id: 'long', name: '긴 웨이브' },
  // 라운드10-2차 — 남자아이 헤어 3종
  { id: 'buzz', name: '스포츠머리', boy: true },
  { id: 'side', name: '옆가르마', boy: true },
  { id: 'curly', name: '곱슬머리', boy: true },
];

export const OUTFIT_STYLE_OPTIONS: Array<{ id: OutfitStyleId; name: string; job?: boolean; jobTag?: string; boy?: boolean }> = [
  { id: 'dress', name: '원피스' },
  { id: 'overalls', name: '멜빵' },
  { id: 'tee', name: '티셔츠' },
  { id: 'hoodie', name: '후드' },
  { id: 'baker_apron', name: '앞치마', job: true, jobTag: '제빵사' },
  { id: 'baker_chef', name: '조리복', job: true, jobTag: '제빵사' },
  { id: 'vet_coat', name: '의사 가운', job: true, jobTag: '수의사' },
  // 라운드10-2차 — 남자아이 복장 3종
  { id: 'shirt', name: '남방', boy: true },
  { id: 'vest', name: '조끼', boy: true },
  { id: 'sweater', name: '니트', boy: true },
];

export const EXPRESSION_OPTIONS: Array<{ id: ExpressionId; name: string }> = [
  { id: 'smile', name: '기본 미소' },
  { id: 'eyeSmile', name: '눈웃음' },
  { id: 'bigSmile', name: '활짝 웃음' },
];

export const ACCESSORY_OPTIONS: Array<{ id: AccessoryId; name: string; slot: AccessorySlot | null }> = [
  { id: 'none', name: '없음', slot: null },
  { id: 'baker_hat', name: '제빵사 모자', slot: 'head' },
  { id: 'beret', name: '베레모', slot: 'head' },
  { id: 'hairpin', name: '머리핀', slot: 'head' },
  { id: 'flower_crown', name: '꽃 화관', slot: 'head' },
  { id: 'straw_hat', name: '밀짚모자', slot: 'head' },
  { id: 'glasses', name: '안경', slot: 'face' },
  { id: 'stethoscope', name: '청진기', slot: 'neck' },
  { id: 'ribbon_brooch', name: '리본 브로치', slot: 'neck' },
  { id: 'bag', name: '작은 가방', slot: 'bag' },
];

/** 라운드10-2차 — 소품 착용 부위(슬롯). 부위마다 1개씩 동시에 착용한다 */
export const ACCESSORY_SLOTS: Array<{ id: AccessorySlot; name: string; hint: string; icon: string }> = [
  { id: 'head', name: '머리에', hint: '모자·화관·머리핀 중 1개', icon: 'star' },
  { id: 'face', name: '얼굴에', hint: '안경 1개', icon: 'eye' },
  { id: 'neck', name: '목·가슴에', hint: '청진기·리본 브로치 중 1개', icon: 'heart' },
  { id: 'bag', name: '가방', hint: '작은 가방 1개', icon: 'gift' },
];

export type AccessorySet = Partial<Record<AccessorySlot, AccessoryId>>;

/** 소품 id → 착용 부위 */
export function accessorySlotOf(id: AccessoryId): AccessorySlot | null {
  return ACCESSORY_OPTIONS.find((o) => o.id === id)?.slot ?? null;
}

/** 부위 순서(그리기·대표 순서) */
const SLOT_ORDER: AccessorySlot[] = ['head', 'face', 'neck', 'bag'];

export type NormalizedAppearance = ResidentAppearance & {
  hairStyle: HairStyleId;
  outfitStyle: OutfitStyleId;
  expression: ExpressionId;
  /** 대표 소품(첫 번째로 착용한 것) — 옛 단일 소품 코드와의 호환용 */
  accessory: AccessoryId;
  /** 부위별 소품 착용 맵 */
  accessories: AccessorySet;
};

const HAIR_IDS: HairStyleId[] = ['bob', 'short', 'ponytail', 'bun', 'long', 'buzz', 'side', 'curly'];
const OUTFIT_IDS: OutfitStyleId[] = ['dress', 'overalls', 'tee', 'hoodie', 'baker_apron', 'baker_chef', 'vet_coat', 'shirt', 'vest', 'sweater'];
const ACC_IDS: AccessoryId[] = ['none', 'baker_hat', 'beret', 'hairpin', 'glasses', 'bag', 'flower_crown', 'stethoscope', 'ribbon_brooch', 'straw_hat'];
const EXPR_IDS: ExpressionId[] = ['smile', 'eyeSmile', 'bigSmile'];

const pickIn = <T extends string>(value: unknown, list: T[], fallback: T): T =>
  typeof value === 'string' && (list as string[]).includes(value) ? (value as T) : fallback;

/**
 * 라운드10-2차 — 부위별 소품 맵을 안전하게 정리한다.
 *  - 새 저장(`accessories`)이 있으면 그것만 신뢰한다 (같은 부위는 마지막 유효값 1개).
 *  - 없으면 옛 단일 값(`accessory`)을 그 부위로 옮긴다. 예전 줄자(tape_measure)는 리본 브로치로.
 */
export function normalizeAccessories(app: ResidentAppearance, legacyCap = false): AccessorySet {
  const out: AccessorySet = {};
  const src = app.accessories;
  if (src && typeof src === 'object') {
    for (const slot of SLOT_ORDER) {
      const raw = (src as Record<string, unknown>)[slot];
      if (typeof raw !== 'string') continue;
      const id = raw === 'tape_measure' ? 'ribbon_brooch' : raw;
      if (ACC_IDS.includes(id as AccessoryId) && id !== 'none' && accessorySlotOf(id as AccessoryId) === slot) {
        out[slot] = id as AccessoryId;
      }
    }
    return out;
  }
  const rawAcc = (app.accessory as string) === 'tape_measure' ? 'ribbon_brooch' : app.accessory;
  const id = pickIn(rawAcc, ACC_IDS, legacyCap ? 'beret' : 'none');
  const slot = accessorySlotOf(id);
  if (id !== 'none' && slot) out[slot] = id;
  return out;
}

/** 부위 순서대로 실제로 착용한 소품 목록 (none 제외) */
export function wornAccessories(app: ResidentAppearance): AccessoryId[] {
  const set = normalizeAccessories(app);
  return SLOT_ORDER.map((s) => set[s]).filter((v): v is AccessoryId => !!v);
}

/** 부위 하나에 소품을 토글한다 — 같은 소품을 다시 누르면 벗고, 다른 소품이면 바꾼다 */
export function toggleAccessoryForSlot(set: AccessorySet, slot: AccessorySlot, id: AccessoryId): AccessorySet {
  const next: AccessorySet = { ...set };
  if (id === 'none' || next[slot] === id) delete next[slot];
  else next[slot] = id;
  return next;
}

/** 소품 맵을 저장용 외형으로 — `accessories`(권위)와 옛 호환 `accessory`(대표 1개)를 함께 쓴다 */
export function applyAccessories(set: AccessorySet): Partial<ResidentAppearance> {
  const norm: AccessorySet = {};
  for (const slot of SLOT_ORDER) if (set[slot]) norm[slot] = set[slot];
  const primary = SLOT_ORDER.map((s) => norm[s]).find((v): v is AccessoryId => !!v) ?? 'none';
  return { accessories: norm, accessory: primary };
}

/** 피부색은 밝은 2톤(크림·꿀빛) — 예전 4톤 저장값(살구·카라멜 등)은 가장 가까운 톤으로 안전하게 보정한다 */
export function normalizeSkin(hex: unknown): string {
  const raw = typeof hex === 'string' ? hex.trim() : '';
  const up = raw.toUpperCase();
  if (SKIN_OPTIONS.some((o) => o.id.toUpperCase() === up)) {
    return SKIN_OPTIONS.find((o) => o.id.toUpperCase() === up)!.id;
  }
  if (!/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return SKIN_OPTIONS[0].id;
  const c = hexToHsl(raw, SKIN_OPTIONS[0].id);
  let best = SKIN_OPTIONS[0].id;
  let bd = Infinity;
  for (const o of SKIN_OPTIONS) {
    const t = hexToHsl(o.id);
    const dh = Math.min(Math.abs(c.h - t.h), 360 - Math.abs(c.h - t.h)) / 180;
    const d = dh * 0.5 + Math.abs(c.s - t.s) * 0.8 + Math.abs(c.l - t.l) * 1.4;
    if (d < bd) {
      bd = d;
      best = o.id;
    }
  }
  return best;
}

/** 예전 저장(cap 머리 · 모듈형 얼굴 파츠 · 표정 없음 · 4톤 피부 · 단일 소품)도 통짜 인형 체계로 안전하게 보정 */
export function normalizeAppearance(app: ResidentAppearance): NormalizedAppearance {
  const legacyCap = (app.hairStyle as string) === 'cap';
  const accessories = normalizeAccessories(app, legacyCap);
  const primary = SLOT_ORDER.map((s) => accessories[s]).find((v): v is AccessoryId => !!v) ?? 'none';
  return {
    ...app,
    skin: normalizeSkin(app.skin),
    hairStyle: legacyCap ? 'short' : pickIn(app.hairStyle, HAIR_IDS, 'bob'),
    outfitStyle: pickIn(app.outfitStyle, OUTFIT_IDS, 'dress'),
    expression: pickIn(app.expression, EXPR_IDS, 'smile'),
    accessory: primary,
    accessories,
  };
}

// ── 색 도우미 (HSL) ──────────────────────────────────────────
interface HSL {
  h: number;
  s: number;
  l: number;
}

function hexToHsl(hex: string, fallback = BASE_OUTFIT): HSL {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  let hx = fallback;
  if (m) {
    let n = m[1];
    if (n.length === 3) n = n.split('').map((c) => c + c).join('');
    hx = '#' + n;
  }
  const n = parseInt(hx.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = (((h % 360) + 360) % 360) / 360;
  return [hue2rgb(p, q, hk + 1 / 3), hue2rgb(p, q, hk), hue2rgb(p, q, hk - 1 / 3)];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function rgbToHslParts(r: number, g: number, b: number): HSL {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

// ── 에셋 캔버스 로딩 ─────────────────────────────────────────
const rawCanvasCache = new Map<string, HTMLCanvasElement | null>();

function loadAssetCanvas(path: string): HTMLCanvasElement | null {
  const hit = rawCanvasCache.get(path);
  if (hit !== undefined) return hit;
  if (assetSize(path).w <= 1) {
    rawCanvasCache.set(path, null);
    return null;
  }
  const c = imageToCanvas(path);
  rawCanvasCache.set(path, c);
  return c;
}

// ── 마스크 기반 재칠 ─────────────────────────────────────────
interface Targets {
  hair?: HSL;
  skin?: HSL;
  fabric?: HSL;
}

function targetsFor(app: NormalizedAppearance): Targets | null {
  const t: Targets = {};
  if (app.hairColor.toUpperCase() !== BASE_HAIR) t.hair = hexToHsl(app.hairColor, BASE_HAIR);
  if (app.skin.toUpperCase() !== BASE_SKIN) t.skin = hexToHsl(app.skin, BASE_SKIN);
  // 의사 가운(vet_coat)은 원본이 흰색이라 '원본 그대로'에 해당하는 옷 색이 없다 — 옷 색 7종(하양 포함)을 항상 염색한다
  if (app.outfitStyle === 'vet_coat' || app.outfitColor.toUpperCase() !== BASE_OUTFIT) {
    t.fabric = hexToHsl(app.outfitColor, BASE_OUTFIT);
  }
  return Object.keys(t).length ? t : null;
}

const CH_KEYS: Array<{ ch: 0 | 1 | 2; key: 'hair' | 'skin' | 'fabric' }> = [
  { ch: 0, key: 'hair' },
  { ch: 1, key: 'skin' },
  { ch: 2, key: 'fabric' },
];

/** 캔버스 픽셀을 분리 마스크 가중치로만 재칠한다 (마스크 밖 픽셀은 손대지 않음)
 *  alphaMask=true면 마스크 파일 대신 src의 알파를 피부 가중치(R 채널)로 쓴다.
 *  → `.pe`/`.pm` 표정 패치처럼 크림 피부색으로 구워진 레이어도 같은 피부색으로 매끄럽게 재칠된다. */
function recolorWithMask(
  src: HTMLCanvasElement,
  mask: HTMLCanvasElement | null,
  targets: Targets,
  alphaMask = false,
  eyes: FaceAnchor[] = [],
  paleFabric = false,
): HTMLCanvasElement {
  // 원본 크기와 무관하게 항상 정규 프레임(FW×FH = 480×680) 기준으로 재칠한다
  const out = document.createElement('canvas');
  out.width = FW;
  out.height = FH;
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(src, 0, 0, FW, FH);
  let img: ImageData;
  let maskData: Uint8ClampedArray;
  try {
    img = ctx.getImageData(0, 0, FW, FH);
    if (alphaMask) {
      // 패치 RGB 전체를 피부색으로 맞추고 원본 알파를 합성 단계에 그대로 쓴다.
      maskData = new Uint8ClampedArray(FW * FH * 4);
      for (let i = 0; i < img.data.length; i += 4) {
        maskData[i] = 0;
        // Source alpha already blends the feathered edge into the base. Applying
        // it again to the color leaves the old skin tone around the patch.
        maskData[i + 1] = 255;
        maskData[i + 2] = 0;
        maskData[i + 3] = 255;
      }
    } else if (mask) {
      const mc = document.createElement('canvas');
      mc.width = FW;
      mc.height = FH;
      const m2 = mc.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      m2.drawImage(mask, 0, 0, FW, FH);
      maskData = m2.getImageData(0, 0, FW, FH).data;
    } else {
      return out;
    }
  } catch {
    return out;
  }
  const d = img.data;
  // 흰 가운은 원본 밝기가 기존 세이지 옷보다 훨씬 밝아 전역 기준(CHAR_PART_REFS.fabric)을 그대로 쓰면
  // 명암이 포화돼 평평해진다. 마스크 B(의상) 픽셀에서 이 원본의 기준 HSL을 직접 잰다.
  let fabricRef: HslRef | undefined;
  if (paleFabric && targets.fabric && !alphaMask) {
    let sh = 0;
    let ss = 0;
    let sl = 0;
    let sn = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128 || maskData[i + 2] < 168) continue;
      const c = rgbToHslParts(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
      sh += c.h;
      ss += c.s;
      sl += c.l;
      sn += 1;
    }
    if (sn > 60) fabricRef = [sh / sn, ss / sn, sl / sn];
  }
  const prepared = CH_KEYS.map(({ ch, key }) => {
    const tgt = targets[key];
    if (!tgt) return null;
    const pale = key === 'fabric' && !!fabricRef;
    const ref: HslRef = pale ? (fabricRef as HslRef) : CHAR_PART_REFS[key];
    return { ch, tgt, pale, refH: ref[0], refS: ref[1], refL: ref[2] };
  }).filter((v): v is { ch: 0 | 1 | 2; tgt: HSL; pale: boolean; refH: number; refS: number; refL: number } => !!v);
  if (!prepared.length) return out;

  // Treat the eye apertures independently of the generated hair mask. This
  // also protects the full iris when a browser still has an old mask cached.
  const eyeKeepout = targets.hair && eyes.length ? hairDyeKeepout(eyes) : null;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 6) continue;
    const mr = maskData[i] / 255;
    const mg = maskData[i + 1] / 255;
    const mb = maskData[i + 2] / 255;
    // 피부(G)로 잡힌 경계 픽셀은 머리 염색에서 제외한다 — 밝은 머리색(금발 등)이 턱·목 테두리로 번지지 않게
    const wHair = eyeKeepout?.[i >> 2] ? 0 : mr * (1 - mg);
    const wSkin = mg * (1 - mr);
    const wFab = mb * (1 - mr) * (1 - mg);
    if (wHair < 0.004 && wSkin < 0.004 && wFab < 0.004) continue;
    const c = rgbToHslParts(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    let r = d[i] / 255;
    let g = d[i + 1] / 255;
    let b = d[i + 2] / 255;
    for (const p of prepared) {
      const w = p.ch === 0 ? wHair : p.ch === 1 ? wSkin : wFab;
      if (w < 0.004) continue;
      const h2 = p.pale ? p.tgt.h : p.tgt.h + (c.h - p.refH) * 0.35;
      // 흰 옷은 그림자·하이라이트 모두 거의 무채색이라 원본 색상·채도가 노이즈뿐이다 → 쓸 수 없고,
      // 밝기만 따지며 하이라이트는 살짝 연한 면이 되게 채도를 조금 낮춘다.
      const s2 = p.pale
        ? clamp01(p.tgt.s * (1 - 0.3 * clamp01((c.l - p.refL) / 0.12)))
        : clamp01(p.tgt.s * (0.7 + 0.3 * (c.s / Math.max(1e-3, p.refS))));
      const k = Math.max(0.35, Math.min(1, p.tgt.l / Math.max(1e-3, p.refL)));
      let l2 = clamp01(p.tgt.l + (c.l - p.refL) * k);
      if (l2 > 0.86) l2 = 0.86 + (l2 - 0.86) * 0.45;
      const [nr, ng, nb] = hslToRgb(h2, s2, l2);
      r = r * (1 - w) + nr * w;
      g = g * (1 - w) + ng * w;
      b = b * (1 - w) + nb * w;
    }
    d[i] = Math.round(clamp01(r) * 255);
    d[i + 1] = Math.round(clamp01(g) * 255);
    d[i + 2] = Math.round(clamp01(b) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** 단색 계열 레이어(베레모)를 옷 색 계열로 재칠 */
function recolorSolid(src: HTMLCanvasElement, targetHex: string): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(src, 0, 0);
  let img: ImageData;
  try {
    img = ctx.getImageData(0, 0, out.width, out.height);
  } catch {
    return out;
  }
  const d = img.data;
  let n = 0;
  let mh = 0;
  let ms = 0;
  let ml = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const c = rgbToHslParts(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    mh += c.h;
    ms += c.s;
    ml += c.l;
    n += 1;
  }
  if (!n) return out;
  const refS = ms / n;
  const refL = ml / n;
  const tgt = hexToHsl(targetHex, BASE_OUTFIT);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const c = rgbToHslParts(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    const s2 = clamp01(tgt.s * (0.72 + 0.28 * (c.s / Math.max(1e-3, refS))));
    const k = Math.max(0.5, Math.min(1, tgt.l / Math.max(1e-3, refL)));
    let l2 = clamp01(tgt.l + (c.l - refL) * k);
    if (l2 > 0.86) l2 = 0.86 + (l2 - 0.86) * 0.45;
    const [nr, ng, nb] = hslToRgb(tgt.h, s2, l2);
    d[i] = Math.round(nr * 255);
    d[i + 1] = Math.round(ng * 255);
    d[i + 2] = Math.round(nb * 255);
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

// ── 레이어 캐시 ──────────────────────────────────────────────
const layerCache = new Map<string, HTMLCanvasElement>();

function recolorKey(app: NormalizedAppearance): string {
  return `${app.skin}|${app.hairColor}|${app.outfitColor}`;
}

function getRecoloredLayer(path: string, baseName: string, app: NormalizedAppearance, alphaMask = false): HTMLCanvasElement | null {
  const targets = targetsFor(app);
  const key = `${path}|${recolorKey(app)}|${alphaMask ? 'a' : 'm'}`;
  const hit = layerCache.get(key);
  if (hit) return hit;
  const src = loadAssetCanvas(path);
  if (!src) return null;
  let res: HTMLCanvasElement;
  if (!targets) {
    res = src;
  } else if (alphaMask) {
    res = recolorWithMask(src, null, targets, true);
  } else {
    const mask = loadAssetCanvas(`char-v032/${baseName}.mask.png`);
    const meta = CHAR_FACE_META[`${app.hairStyle}|${app.outfitStyle}`];
    // 흰 가운(vet_coat)과 '하양' 염색은 원본 옷보다 훨씬 밝은 색이라 그 원본 옷의 기준 HSL을 직접 재서
    // 밝기를 옮긴다(전역 세이지 기준을 쓰면 명암이 날아가 평평해진다)
    const paleFabric = app.outfitStyle === 'vet_coat' || app.outfitColor.toUpperCase() === OUTFIT_WHITE_COLOR;
    res = mask ? recolorWithMask(src, mask, targets, false, meta?.eyes, paleFabric) : src;
  }
  layerCache.set(key, res);
  return res;
}

type FaceAnchor = [number, number, number, number];

const hairKeepoutCache = new WeakMap<FaceAnchor[], Uint8Array>();

function hairDyeKeepout(eyes: FaceAnchor[]): Uint8Array {
  const cached = hairKeepoutCache.get(eyes);
  if (cached) return cached;
  const protectedPixels = new Uint8Array(FW * FH);
  for (const [cx, cy, w, h] of eyes) {
    if (w <= 0 || h <= 0) continue;
    const rx = w * DPR * 0.72;
    const ry = h * DPR * 0.69;
    const x0 = Math.max(0, Math.floor(cx * DPR - rx));
    const x1 = Math.min(FW, Math.ceil(cx * DPR + rx));
    const y0 = Math.max(0, Math.floor(cy * DPR - ry));
    const y1 = Math.min(FH, Math.ceil(cy * DPR + ry));
    for (let y = y0; y < y1; y++) {
      const dy = (y + .5 - cy * DPR) / ry;
      for (let x = x0; x < x1; x++) {
        const dx = (x + .5 - cx * DPR) / rx;
        if (dx * dx + dy * dy <= 1) protectedPixels[y * FW + x] = 1;
      }
    }
  }
  hairKeepoutCache.set(eyes, protectedPixels);
  return protectedPixels;
}

/** Match the patch to skin sampled at its existing feather, without repainting the texture. */
function getBlendedSkinPatch(
  path: string,
  baseName: string,
  app: NormalizedAppearance,
  base: HTMLCanvasElement | null,
  anchors: FaceAnchor[],
): HTMLCanvasElement | null {
  const key = `matched-skin|${path}|${recolorKey(app)}`;
  const cached = layerCache.get(key);
  if (cached) return cached;
  const fallback = getRecoloredLayer(path, baseName, app, true);
  const mask = loadAssetCanvas(`char-v032/${baseName}.mask.png`);
  if (!fallback || !base || !mask || !anchors.length) return fallback;
  const out = document.createElement('canvas');
  out.width = FW;
  out.height = FH;
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  const baseCtx = base.getContext('2d');
  const maskCtx = mask.getContext('2d');
  if (!outCtx || !baseCtx || !maskCtx) return fallback;
  try {
    outCtx.drawImage(fallback, 0, 0, FW, FH);
    const data = outCtx.getImageData(0, 0, FW, FH);
    const patch = data.data;
    const face = baseCtx.getImageData(0, 0, FW, FH).data;
    const skin = maskCtx.getImageData(0, 0, FW, FH).data;
    const sorted = [...anchors].sort((a, b) => a[0] - b[0]);
    for (let n = 0; n < sorted.length; n++) {
      const [ax, ay, aw, ah] = sorted[n];
      if (aw <= 0 || ah <= 0) continue;
      const cx = ax * DPR, cy = ay * DPR;
      const rx = aw * 1.17 * DPR + 12, ry = ah * 1.28 * DPR + 12;
      const prev = sorted[n - 1], next = sorted[n + 1];
      // Match each eye to its own cheek instead of averaging the whole face.
      const minX = Math.max(0, Math.floor(cx - rx), prev ? Math.ceil((ax + prev[0]) * DPR / 2) : 0);
      const maxX = Math.min(FW, Math.ceil(cx + rx), next ? Math.ceil((ax + next[0]) * DPR / 2) : FW);
      const minY = Math.max(0, Math.floor(cy - ry)), maxY = Math.min(FH, Math.ceil(cy + ry));
      const differences: number[][] = [[], [], []];
      const lightDelta: number[] = [];
      const above: number[] = [], below: number[] = [];
      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          const p = (y * FW + x) * 4;
          const alpha = patch[p + 3];
          if (alpha > 145 || face[p + 3] < 246 || skin[p + 1] < 145 || skin[p] > 35 || skin[p + 2] > 85) continue;
          const r = face[p], g = face[p + 1], blue = face[p + 2];
          // Measure at the existing feather, excluding lashes, hair and reflected light.
          if (r < 157 || g < 95 || r - blue < 16 || r - g < 7 || r - g > 93) continue;
          if (alpha < 17) {
            const donors = y < cy ? above : below;
            donors.push(r * .299 + g * .587 + blue * .114);
            continue;
          }
          const dr = r - patch[p], dg = g - patch[p + 1], db = blue - patch[p + 2];
          lightDelta.push(dr * .299 + dg * .587 + db * .114);
          differences[0].push(dr);
          differences[1].push(dg);
          differences[2].push(db);
        }
      }
      if (lightDelta.length < 22) continue;
      const median = (d: number[]) => d.sort((a, b) => a - b)[Math.floor(d.length / 2)];
      const localLight = median(lightDelta);
      // Preserve the inpainted shading, including the feather itself. A full
      // color replacement exposes the patch as a pair of circular overlays.
      const edgeLift = Math.max(0, Math.min(9, localLight * .72));
      const colors = differences.map((d) =>
        Math.max(-4, Math.min(4, median(d) - localLight)) * .62,
      );
      const topTone = above.length >= 22 ? median(above) : (below.length >= 22 ? median(below) : null);
      const bottomTone = below.length >= 22 ? median(below) : topTone;
      for (let y = minY; y < maxY; y++) {
        const t = clamp01((y - cy) / (ry * .9) + .5);
        const target = topTone === null || bottomTone === null ? null : topTone * (1 - t) + bottomTone * t;
        for (let x = minX; x < maxX; x++) {
          const p = (y * FW + x) * 4;
          const q = clamp01((patch[p + 3] - 91) / 147);
          if (!q) continue;
          const mix = q * q * (3 - 2 * q);
          const light = patch[p] * .299 + patch[p + 1] * .587 + patch[p + 2] * .114;
          const donorLift = target === null ? 0 : Math.max(0, Math.min(17, (target - light - 1.5) * .7));
          const lift = Math.max(edgeLift, donorLift);
          for (let k = 0; k < 3; k++) patch[p + k] = Math.round(patch[p + k] + (lift + colors[k]) * mix);
        }
      }
    }
    outCtx.putImageData(data, 0, 0);
    layerCache.set(key, out);
    return out;
  } catch {
    return fallback;
  }
}

/** 소품 8종 배치 규칙 (얼굴 좌표 meta 기준 — 통짜 인형마다 얼굴 크기·위치가 달라도 자연스럽게 얹힌다) */
interface AccCfg {
  anchor: 'eyes' | 'eyes_pouch' | 'top' | 'head' | 'eye_pair' | 'neck';
  w: number; // anchor='eyes': 두 눈 바깥끝 폭(span) 대비 스프라이트 폭 / anchor='eye_pair': 눈 사이 거리 대비 배율 / anchor='neck': 넓이 배율
  dx?: number;
  dy?: number;
  bottom?: number; // anchor='top': 머리 꼭대기(headTop)에서 아래로 내려온 bottom 높이 (span 배수)
  /** anchor='head': 눈 중심(eyeMid)에서 아래로 내려온 아랫변 높이 (span 배수, 음수=위) — 화관처럼 머리에 쓰는 소품 */
  headBottom?: number;
  /** anchor='neck': 턱 아래(입 중심)에서 소품 꼭대기까지의 거리(span 배수). 높이는 h(span 배수)로 따로 잡는다 */
  h?: number;
  pouch?: [number, number]; // 가방 주머니 중심의 스프라이트 내 상대 위치
  /** anchor='eye_pair': 스프라이트 안에서 두 렌즈 중심의 상대 좌표 (sepFrac=렌즈 간격/스프라이트 폭, midX=중심 x, yFrac=렌즈 중심 y) */
  lens?: { sepFrac: number; midX: number; yFrac: number };
}
const ACC_DRAW: Record<string, AccCfg> = {
  // 안경: 렌즈 두 개의 중심이 정확히 두 눈 중심 위에 오도록 렌즈 간격 기준으로 크기·위치를 잡는다
  // (acc-glasses.png 781×331 실측: 렌즈 중심 x 191.5/587.7, y 164.7)
  glasses: { anchor: 'eye_pair', w: 1.0, dx: 0, dy: 0, lens: { sepFrac: 396.3 / 781, midX: 389.6 / 781, yFrac: 164.7 / 331 } },
  hairpin: { anchor: 'eyes', w: 0.42, dx: 0.59, dy: -0.417 },
  baker_hat: { anchor: 'top', w: 1.12, dx: 0.0, bottom: 0.49 },
  beret: { anchor: 'top', w: 1.45, dx: 0.03, bottom: 0.517 },
  // 작은 가방은 이제 본체만(329×304) — 어깨까지 이어지는 긴 끈은 전용 레이어(acc-bag-strap.png)를 따로 그린다
  // 가슴·겨드랑이 높이(dy 1.33)가 아니라 허리·골반 옆선 높이에 앉히고, 끈은 반대쪽 어깨 꼭대기부터 ~42° 대각선으로 그린다
  bag: { anchor: 'eyes_pouch', w: 0.576, dx: 0.45, dy: 1.76, pouch: [0.494, 0.474] },
  // 꽃 화관: 머리 위 허공의 고리(halo)처럼 뜨지 않고 앞 꽃이 이마 헤어라인·뒤 꽃띠가 정수리에 닿도록
  // 눈 중심 기준(head)으로 내렸다. w 1.50 → 머리 폭 안에 자연스럽게 앉는다
  flower_crown: { anchor: 'head', w: 1.5, dx: 0.0, headBottom: -0.44 },
  // 청진기: 목에 걸친 아치 윗부분은 얼굴·턱 뒤로 가려지고 가슴패드가 가슴에 닿도록
  stethoscope: { anchor: 'neck', w: 0.68, dx: 0.0, dy: 0.08, h: 0.98 },
  // 리본 브로치: 왼쪽 가슴(화면 오른쪽) 옷깃 위에 딱 붙게
  ribbon_brooch: { anchor: 'eyes', w: 0.5, dx: 0.3, dy: 1.05 },
  // v3 7단계 농부 밀짚모자: 넓은 챙이 머리 위에 살짝 덮이도록 (baker_hat 과 같은 top 앵커)
  straw_hat: { anchor: 'top', w: 1.52, dx: 0.0, bottom: 0.5 },
};

// ── 소품 가림용 마스크 채널 (얼굴·턱 뒤로 청진기 아치를, 머리카락 뒤로 가방 끈을 숨긴다) ──
interface MaskChannels {
  r: Uint8Array; // 머리카락
  g: Uint8Array; // 피부(얼굴·턱·목·손)
}
const maskChannelCache = new Map<string, MaskChannels | null>();

function getMaskChannels(baseName: string): MaskChannels | null {
  const hit = maskChannelCache.get(baseName);
  if (hit !== undefined) return hit;
  const mc = loadAssetCanvas(`char-v032/${baseName}.mask.png`);
  if (!mc) {
    maskChannelCache.set(baseName, null);
    return null;
  }
  const t = document.createElement('canvas');
  t.width = FW;
  t.height = FH;
  const tctx = t.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  tctx.drawImage(mc, 0, 0, FW, FH);
  const d = tctx.getImageData(0, 0, FW, FH).data;
  const r = new Uint8Array(FW * FH);
  const g = new Uint8Array(FW * FH);
  for (let i = 0, j = 0; i < r.length; i++, j += 4) {
    r[i] = d[j];
    g[i] = d[j + 1];
  }
  const res = { r, g };
  maskChannelCache.set(baseName, res);
  return res;
}

const baseAlphaCache = new Map<string, Uint8Array | null>();

function getBaseAlpha(baseName: string): Uint8Array | null {
  const hit = baseAlphaCache.get(baseName);
  if (hit !== undefined) return hit;
  const c = loadAssetCanvas(`char-v032/${baseName}.png`);
  if (!c) {
    baseAlphaCache.set(baseName, null);
    return null;
  }
  const t = document.createElement('canvas');
  t.width = FW;
  t.height = FH;
  const tctx = t.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  tctx.drawImage(c, 0, 0, FW, FH);
  const d = tctx.getImageData(0, 0, FW, FH).data;
  const a = new Uint8Array(FW * FH);
  for (let i = 0, j = 3; i < a.length; i++, j += 4) a[i] = d[j];
  baseAlphaCache.set(baseName, a);
  return a;
}

/** 청진기: 아치 윗부분(귀팁·윗단)을 얼굴·턱·목(피부 마스크 G) 뒤로 가리고 가슴 위에만 보이게 */
function drawStethoscope(
  ctx: CanvasRenderingContext2D,
  spr: HTMLCanvasElement,
  x: number,
  y: number,
  dw: number,
  dh: number,
  baseName: string,
  meta: (typeof CHAR_FACE_META)[string],
): void {
  const layer = document.createElement('canvas');
  layer.width = FW;
  layer.height = FH;
  const lc = layer.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  lc.drawImage(spr, x, y, dw, dh);
  const mask = getMaskChannels(baseName);
  if (mask) {
    const img = lc.getImageData(0, 0, FW, FH);
    const d = img.data;
    const mouthY = meta.mouth ? meta.mouth[1] : meta.eyeMid[1] + meta.span * 0.42;
    // 목 아래(손 등)의 피부는 건드리지 않기 위해 턱·목 띠까지만 가린다
    const cutY = Math.min(FH, Math.round((mouthY + meta.span * 0.62) * DPR));
    for (let yy = 0; yy < cutY; yy++) {
      const row = yy * FW;
      for (let xx = 0; xx < FW; xx++) {
        const w = mask.g[row + xx];
        if (w < 6) continue;
        const i = (row + xx) * 4 + 3;
        if (d[i]) d[i] = Math.round(d[i] * Math.max(0, 1 - w / 110));
      }
    }
    lc.putImageData(img, 0, 0);
  }
  ctx.drawImage(layer, 0, 0);
}

/** 작은 가방: 가방 고리에 붙는 끈을 반대쪽(화면 왼쪽) 어깨 위까지 이어 그리고,
 *  몸 밖으로 나가는 부분은 실루엣으로 잘라내고 머리카락 뒤로 넘어가면 가린다. */
function drawBagStrap(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  dw: number,
  dh: number,
  baseName: string,
  meta: (typeof CHAR_FACE_META)[string],
): void {
  const strap = loadAssetCanvas('char-v032/acc-bag-strap.png');
  if (!strap) return;
  const S = meta.span;
  const mx = meta.eyeMid[0];
  const my = meta.eyeMid[1];
  // 가방 왼쪽 위 고리(스프라이트 안 상대 위치)에서 반대쪽(화면 왼쪽) 목 옆 어깨선 꼭대기까지
  // — 눈 중심 기준 상대좌표라 인형마다 같은 각도(약 42°)의 크로스백 대각선이 된다
  const ax = bx + 0.070 * dw;
  const ay = by + 0.049 * dh;
  const tx = (mx - 0.60 * S) * DPR;
  const ty = (my + 0.80 * S) * DPR;
  const dx = tx - ax;
  const dy = ty - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const ext = 0.07 * S * DPR; // 가방 뒤로 살짝 들어가 이음매를 가린다
  const height = 0.063 * S * DPR;
  const layer = document.createElement('canvas');
  layer.width = FW;
  layer.height = FH;
  const lc = layer.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  lc.save();
  lc.translate(ax - ux * ext, ay - uy * ext);
  lc.rotate(Math.atan2(dy, dx));
  lc.imageSmoothingEnabled = true;
  lc.imageSmoothingQuality = 'high';
  lc.drawImage(strap, 0, -height / 2, len + ext, height);
  lc.restore();
  const mask = getMaskChannels(baseName);
  const alpha = getBaseAlpha(baseName);
  if (mask && alpha) {
    const img = lc.getImageData(0, 0, FW, FH);
    const d = img.data;
    for (let i = 0, p = 3; i < alpha.length; i++, p += 4) {
      if (!d[p]) continue;
      const a = alpha[i] / 255;
      const hw = mask.r[i];
      const keep = a * (hw > 8 ? Math.max(0, 1 - hw / 110) : 1);
      d[p] = Math.round(d[p] * keep);
    }
    lc.putImageData(img, 0, 0);
  }
  ctx.drawImage(layer, 0, 0);
}

function getLenslessFrame(): HTMLCanvasElement | null {
  const key = 'glasses-frame-only';
  const cached = layerCache.get(key);
  if (cached) return cached;
  const src = loadAssetCanvas('char-v032/acc-glasses.png');
  if (!src) return null;
  const frame = document.createElement('canvas');
  frame.width = src.width;
  frame.height = src.height;
  const ctx = frame.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0);
  const pixels = ctx.getImageData(0, 0, frame.width, frame.height);
  // In this sprite the lens and its reflections have baked alpha 61.
  // Strip that layer only inside the two openings, preserving the curved
  // inner wall and textured frame rather than painting a new solid ring.
  const sy = frame.height / 331;
  const sx = frame.width / 781;
  for (const cx of [191.5, 587.7]) {
    for (let y = Math.floor(36 * sy); y < Math.ceil(294 * sy); y++) {
      const dy = (y / sy - 164.7) / 128;
      for (let x = Math.floor((cx - 128) * sx); x < Math.ceil((cx + 128) * sx); x++) {
        const dx = (x / sx - cx) / 127;
        const a = (y * frame.width + x) * 4 + 3;
        if (dx * dx + dy * dy <= 1 && pixels.data[a] <= 75) pixels.data[a] = 0;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  layerCache.set(key, frame);
  return frame;
}

function getAccessorySprite(acc: AccessoryId, outfitColor: string): HTMLCanvasElement | null {
  if (acc === 'none') return null;
  if (acc === 'glasses') return getLenslessFrame();
  if (acc === 'beret') {
    const key = `acc-beret|${outfitColor}`;
    const hit = layerCache.get(key);
    if (hit) return hit;
    const src = loadAssetCanvas('char-v032/acc-beret.png');
    if (!src) return null;
    const res = recolorSolid(src, outfitColor);
    layerCache.set(key, res);
    return res;
  }
  return loadAssetCanvas(`char-v032/acc-${acc}.png`);
}

function drawAccessory(ctx: CanvasRenderingContext2D, acc: AccessoryId, outfitColor: string, meta: (typeof CHAR_FACE_META)[string] | undefined, baseName: string): void {
  if (acc === 'none' || !meta) return;
  const cfg = ACC_DRAW[acc];
  if (!cfg) return;
  const spr = getAccessorySprite(acc, outfitColor);
  if (!spr) return;
  const span = meta.span;
  const mx = meta.eyeMid[0];
  const my = meta.eyeMid[1];
  let dw: number;
  let dh: number;
  let x: number;
  let y: number;
  if (cfg.anchor === 'eye_pair' && cfg.lens && meta.eyes.length === 2) {
    const [e0, e1] = meta.eyes;
    const eyeSep = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
    const eyeMidX = (e0[0] + e1[0]) / 2;
    const eyeMidY = (e0[1] + e1[1]) / 2;
    const L = cfg.lens;
    dw = ((eyeSep * cfg.w) / L.sepFrac) * DPR;
    dh = (spr.height / spr.width) * dw;
    x = (eyeMidX + (cfg.dx ?? 0) * eyeSep) * DPR - L.midX * dw;
    y = (eyeMidY + (cfg.dy ?? 0) * eyeSep) * DPR - L.yFrac * dh;
  } else {
    dw = span * cfg.w * DPR;
    dh = (spr.height / spr.width) * dw;
    if (cfg.anchor === 'eyes') {
      x = (mx + (cfg.dx ?? 0) * span) * DPR - dw / 2;
      y = (my + (cfg.dy ?? 0) * span) * DPR - dh / 2;
    } else if (cfg.anchor === 'eyes_pouch') {
      const [px, py] = cfg.pouch ?? [0.5, 0.5];
      x = (mx + (cfg.dx ?? 0) * span) * DPR - px * dw;
      y = (my + (cfg.dy ?? 0) * span) * DPR - py * dh;
    } else if (cfg.anchor === 'neck') {
      // 목에 두르는 소품(청진기): 턱 아래 입 중심에서 dy·span 아래에서 시작해 가슴까지 내려온다 (아치 상단은 drawStethoscope에서 얼굴·턱 뒤로 가린다)
      dh = span * (cfg.h ?? 1.0) * DPR;
      dw = (spr.width / spr.height) * dh;
      const mouthY = meta.mouth ? meta.mouth[1] : my + span * 0.42;
      x = (mx + (cfg.dx ?? 0) * span) * DPR - dw / 2;
      y = (mouthY + (cfg.dy ?? 0.15) * span) * DPR;
    } else if (cfg.anchor === 'head') {
      // 화관 등 머리에 쓰는 소품: 아랫변(앞 꽃)을 눈 중심에서 headBottom·span 아래에 앉힌다
      const bottomY = (my + (cfg.headBottom ?? -0.44) * span) * DPR;
      x = (mx + (cfg.dx ?? 0) * span) * DPR - dw / 2;
      y = bottomY - dh;
    } else {
      const bottomY = (meta.headTop + (cfg.bottom ?? 0) * span) * DPR;
      x = (mx + (cfg.dx ?? 0) * span) * DPR - dw / 2;
      y = bottomY - dh;
    }
  }
  if (acc === 'baker_hat') {
    // Paint the contact shadow only on opaque hair; it must not float beside the head.
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    paintSoftEllipse(ctx, x + dw / 2, y + dh * 0.94, dw * 0.43, span * 0.085 * DPR, 0.24);
    ctx.restore();
  }
  if (acc === 'stethoscope') {
    drawStethoscope(ctx, spr, x, y, dw, dh, baseName, meta);
    return;
  }
  if (acc === 'bag') {
    drawBagStrap(ctx, x, y, dw, dh, baseName, meta);
    ctx.drawImage(spr, x, y, dw, dh);
    return;
  }
  ctx.drawImage(spr, x, y, dw, dh);
}

function paintSoftEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  opacity: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(45,45,45,${opacity})`);
  g.addColorStop(0.55, `rgba(45,45,45,${opacity * 0.55})`);
  g.addColorStop(1, 'rgba(45,45,45,0)');
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

let residentGroundShadow: HTMLCanvasElement | undefined;
/** Separate from the doll's sprite, so it never mirrors or hops with the body. */
export function getResidentGroundShadow(): HTMLCanvasElement {
  if (residentGroundShadow) return residentGroundShadow;
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) paintSoftEllipse(ctx, 96, 48, 92, 46, 0.45);
  residentGroundShadow = c;
  return c;
}

function drawSmileEyes(
  ctx: CanvasRenderingContext2D,
  eyes: (typeof CHAR_FACE_META)[string]['eyes'],
  framed: boolean,
): void {
  // Render exactly one arc per eye. Don't composite the source sprite's
  // extra bright rim or interior shadow under the doll's existing brows.
  ctx.save();
  ctx.strokeStyle = '#654331';
  ctx.lineCap = 'round';
  const frameY = (eyes[0][1] + eyes[1][1]) / 2;
  for (const [cx, cy, eyeW] of eyes) {
    const x = cx * DPR;
    // drawAccessory() centers both frame openings on this same shared vertical axis.
    const y = (framed ? frameY - 0.65 : cy) * DPR;
    const rx = eyeW * DPR * (framed ? 0.40 : 0.50);
    ctx.lineWidth = Math.max(1.4, eyeW * (framed ? 0.090 : 0.122)) * DPR;
    ctx.beginPath();
    ctx.moveTo(x - rx, y + rx * 0.17);
    ctx.quadraticCurveTo(x, y - rx * 0.88, x + rx, y + rx * 0.17);
    ctx.stroke();
  }
  ctx.restore();
}

// ── 합성 ─────────────────────────────────────────────────────
/** v3 3단계: 주민이 입고 있는 부티크 옷 작품 — 있으면 기본 옷 위에 그 작품(본 + 아이가 그린 그림·장식)을 입혀 그린다 */
export interface WornLook {
  id: string;
  payload: import('../domain/types').FashionWorkPayload;
}

/** 의상 본 종류별 착용 배치(논리 240×340 좌표): S=512 캔버스 논리 크기, top=의상 본 윗선 y, cx=가운데 x */
const WORN_SPEC: Record<string, { S: number; cx: number; top: number; baseTopFrac: number }> = {
  dress: { S: 168, cx: 122, top: 167, baseTopFrac: 0.11 },
  tee: { S: 138, cx: 122, top: 178, baseTopFrac: 0.1705 },
  jacket: { S: 146, cx: 122, top: 172, baseTopFrac: 0.2135 },
  hat: { S: 124, cx: 122, top: 54, baseTopFrac: 0.241 },
};

function drawWornLook(ctx: CanvasRenderingContext2D, worn: WornLook): void {
  const base = String(worn?.payload?.base ?? 'dress');
  const spec = WORN_SPEC[base] ?? WORN_SPEC.dress;
  const S = spec.S;
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(S * DPR);
  layer.height = Math.ceil(S * DPR);
  const lctx = layer.getContext('2d') as CanvasRenderingContext2D | null;
  if (!lctx) return;
  lctx.scale(DPR, DPR);
  try {
    // render/fashion 의 drawFashionWork — 의상 본 + (의상 모양으로 자른) 붓질·패턴 + 장식 PNG
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    drawFashionWorkImpl(lctx, worn.payload, S);
  } catch {
    return;
  }
  const left = (spec.cx - S / 2) * DPR;
  const top = (spec.top - spec.baseTopFrac * S) * DPR;
  ctx.drawImage(layer, left, top);
}

// fashion.ts 의 drawFashionWork 를 그대로 써서 착용 옷을 그린다 (순환 참조 없음)

function composeResident(app: NormalizedAppearance, worn?: WornLook | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FW;
  canvas.height = FH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const baseName = `char-${app.hairStyle}-${app.outfitStyle}`;

  // 1) 통짜 인형 베이스 (마스크 재칠 포함)
  const base = getRecoloredLayer(`char-v032/${baseName}.png`, baseName, app);
  if (base) ctx.drawImage(base, 0, 0, FW, FH);

  // 2) 표정 (기본 미소는 원본 그대로)
  const meta = CHAR_FACE_META[`${app.hairStyle}|${app.outfitStyle}`];
  if (app.expression === 'eyeSmile' && meta && meta.eyes.length === 2) {
    const patch = getBlendedSkinPatch(`char-v032/${baseName}.pe.png`, baseName, app, base, meta.eyes);
    if (patch) {
      ctx.drawImage(patch, 0, 0, FW, FH);
      drawSmileEyes(ctx, meta.eyes, app.accessories.face === 'glasses');
    }
  } else if (app.expression === 'bigSmile' && meta && meta.mouth) {
    const patch = getBlendedSkinPatch(`char-v032/${baseName}.pm.png`, baseName, app, base, [meta.mouth]);
    if (patch) ctx.drawImage(patch, 0, 0, FW, FH);
    const spr = loadAssetCanvas(BIG_SMILE_ASSET);
    if (spr) {
      const mc = meta.mouth;
      const sw = mc[2] * .99 * DPR;
      const sh = (spr.height / spr.width) * sw;
      const cx = mc[0] * DPR;
      const cy = (mc[1] + .35) * DPR;
      ctx.drawImage(spr, cx - sw / 2, cy - sh / 2, sw, sh);
    }
  }

  // 3) v3 3단계: 주민이 입고 있는 부티크 옷(있으면) — 표정 위, 소품(안경·가방 등) 아래에 그린다
  if (worn && worn.payload) drawWornLook(ctx, worn);

  // 4) 소품 레이어 — 부위별로 1개씩 동시에 착용한 소품을 모두 얹는다
  //    (가방 → 목·가슴 → 머리 → 얼굴(안경) 순서: 몸에 두르는 것부터, 얼굴 앞을 가리는 안경은 맨 위에)
  const drawOrder: AccessorySlot[] = ['bag', 'neck', 'head', 'face'];
  for (const slot of drawOrder) {
    const acc = app.accessories[slot];
    if (acc) drawAccessory(ctx, acc, app.outfitColor, meta, baseName);
  }

  return canvas;
}

export interface ResidentSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const residentCache = new Map<string, ResidentSprite>();

function appearanceKey(app: ResidentAppearance): string {
  const a = normalizeAppearance(app);
  return [
    a.skin,
    a.hairStyle,
    a.hairColor,
    a.outfitStyle,
    a.outfitColor,
    a.expression,
    a.accessory,
    SLOT_ORDER.map((s) => a.accessories[s] ?? '-').join(','),
  ].join('|');
}

export function getResidentSprite(app: ResidentAppearance, happy = false, worn?: WornLook | null): ResidentSprite {
  const wornOk = worn && worn.payload && worn.payload.kind === 'fashion' ? worn : null;
  const key = appearanceKey(app) + (happy ? '|happy' : '') + (wornOk ? `|worn:${wornOk.id}` : '');
  const hit = residentCache.get(key);
  if (hit) return hit;
  const composed = composeResident(normalizeAppearance(app), wornOk);
  const canvas = document.createElement('canvas');
  canvas.width = FW;
  canvas.height = FH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.drawImage(composed, 0, 0);
  if (happy) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255, 240, 214, 0.10)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  // PixiJS canvasSprite(canvas, 4.8)가 논리 크기 240×340으로 그려지도록 DPR 2 캔버스
  const sprite: ResidentSprite = { canvas, w: RESIDENT_W, h: RESIDENT_H };
  residentCache.set(key, sprite);
  return sprite;
}

export function residentSpriteUrl(app: ResidentAppearance, happy = false): string {
  return getResidentSprite(app, happy).canvas.toDataURL('image/png');
}

/**
 * v1.2 — 오프라인·캐시 없음으로 인형 조합 이미지를 그릴 수 없을 때의 임시 실루엣.
 * 마을 화면(손님 등)이 빈 몸통 대신 따뜻한 크림빛 실루엣을 보여 주어, 마을 자체는 열린다.
 */
const fallbackResidentCache = new Map<string, ResidentSprite>();

export function getFallbackResidentSprite(color = '#A8BCA1'): ResidentSprite {
  const key = String(color || '#A8BCA1');
  const hit = fallbackResidentCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = FW;
  canvas.height = FH;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(DPR, DPR);
  const cx = RESIDENT_W / 2;
  // 몸통 — 아래로 갈수록 넓어지는 둥근 실루엣
  ctx.fillStyle = 'rgba(233, 223, 208, 0.96)';
  ctx.strokeStyle = 'rgba(85, 75, 69, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 30, 318);
  ctx.quadraticCurveTo(cx - 34, 196, cx - 20, 168);
  ctx.quadraticCurveTo(cx, 152, cx + 20, 168);
  ctx.quadraticCurveTo(cx + 34, 196, cx + 30, 318);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 머리
  ctx.beginPath();
  ctx.arc(cx, 118, 43, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 목둘레 색 띠 — 그 직업/손님 색으로 누구인지 살짝 구분
  ctx.fillStyle = key;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(cx - 22, 164);
  ctx.quadraticCurveTo(cx - 22, 158, cx - 16, 158);
  ctx.lineTo(cx + 16, 158);
  ctx.quadraticCurveTo(cx + 22, 158, cx + 22, 164);
  ctx.quadraticCurveTo(cx + 22, 170, cx + 16, 170);
  ctx.lineTo(cx - 16, 170);
  ctx.quadraticCurveTo(cx - 22, 170, cx - 22, 164);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  // 얼굴 — 점 눈과 미소
  ctx.fillStyle = 'rgba(85, 75, 69, 0.55)';
  ctx.beginPath();
  ctx.arc(cx - 14, 115, 3.2, 0, Math.PI * 2);
  ctx.arc(cx + 14, 115, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(85, 75, 69, 0.5)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, 124, 11, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();
  const sprite: ResidentSprite = { canvas, w: RESIDENT_W, h: RESIDENT_H };
  fallbackResidentCache.set(key, sprite);
  return sprite;
}

// ── 드레싱 룸용 그림 썸네일 ──────────────────────────────────
const thumbCache = new Map<string, string>();
const THUMB_DPR = 2;

export type ResidentThumbPart = 'hair' | 'outfit' | 'accessory' | 'expression';

/** logical 크롭 영역(240×340 프레임 기준) */
const THUMB_CROP: Record<ResidentThumbPart, { sx: number; sy: number; sw: number; sh: number }> = {
  hair: { sx: 16, sy: 12, sw: 208, sh: 208 },
  outfit: { sx: 26, sy: 150, sw: 188, sh: 188 },
  accessory: { sx: 14, sy: 6, sw: 212, sh: 262 },
  expression: { sx: 46, sy: 54, sw: 148, sh: 148 },
};

/**
 * 드레싱 룸 썸네일용 — patch 를 합친 최종 외형(미리보기 조합이 무엇인지 알 때도 같은 계산을 쓴다).
 * 예전 단일 소품 patch({ accessory })만 준 미리보기는 부위 맵보다 그 값을 우선한다.
 */
export function mergeThumbAppearance(app: ResidentAppearance, patch?: Partial<ResidentAppearance>): ResidentAppearance {
  const merged = { ...normalizeAppearance(app), ...patch } as ResidentAppearance;
  if (patch && 'accessory' in patch && !('accessories' in patch)) {
    merged.accessories = normalizeAccessories({ ...merged, accessories: undefined, accessory: patch.accessory } as ResidentAppearance);
  }
  return merged;
}

/**
 * 파츠 하나를 바꿔 본 모습을 동그란 크림 배경 위에 잘라 넣은 그림 썸네일.
 *  - hair / expression: 머리(얼굴) 부분 확대
 *  - outfit: 몸통~신발 부분 확대
 *  - accessory: 머리~허리(모자·안경·가방까지) 확대
 */
export function residentThumbUrl(
  app: ResidentAppearance,
  part: ResidentThumbPart,
  size = 120,
  patch?: Partial<ResidentAppearance>,
): string {
  const merged = mergeThumbAppearance(app, patch);
  const key = `${part}|${appearanceKey(merged)}|${size}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = size * THUMB_DPR;
  c.height = size * THUMB_DPR;
  const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.scale(THUMB_DPR, THUMB_DPR);

  const bg = ctx.createRadialGradient(size * 0.5, size * 0.4, size * 0.05, size * 0.5, size * 0.5, size * 0.55);
  bg.addColorStop(0, '#FFFDF8');
  bg.addColorStop(1, '#E9EFE3');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.clip();

  const crop = THUMB_CROP[part] ?? THUMB_CROP.hair;
  const fit = (size * 0.94) / Math.max(crop.sw, crop.sh);
  ctx.translate((size - crop.sw * fit) / 2, (size - crop.sh * fit) / 2);
  ctx.scale(fit, fit);
  ctx.translate(-crop.sx, -crop.sy);
  const composed = getResidentSprite(merged, false).canvas;
  ctx.drawImage(composed, 0, 0, RESIDENT_W, RESIDENT_H);
  ctx.restore();

  const url = c.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}

/** @deprecated v0.3.2 통짜 인형 체계 — 호환용으로만 남김 */
export function residentImagePath(app: ResidentAppearance): string {
  const a = normalizeAppearance(app);
  return `char-v032/char-${a.hairStyle}-${a.outfitStyle}.png`;
}

export { getImage };
