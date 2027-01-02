/**
 * v3 5단계 — 마을 추억첩 (경량 스냅샷) · 연결 데이터 보호 · 마을 성장 동기화.
 *
 * - 이벤트 완료 · 마을 성장 · 첫 작품 완성 · 단골 달성 · 가게 개업 · 마을 시작 같은 주요 순간을
 *   '마을 추억첩'에 가벼운 카드(제목·날짜·가게/직업·요약·작품 스타일 토큰·관련 주민 토큰)로 기록한다.
 * - 이미지 전체 픽셀이 아니라 작은 토큰만 복사해 두므로, 나중에 원본 작품이나 가구를 지워도
 *   추억 카드의 스냅샷과 문구는 그대로 남는다(deleteWork 는 memoryBook 을 건드리지 않는다).
 * - IndexedDB 용량 보호를 위해 최신 MAX_MEMORY_ENTRIES 장만 남기고, 문자열·토큰 길이에도 상한을 둔다.
 * - 모든 기록은 village.memoryBook(optional)에 들어가 기존 세이브·백업과 100% 호환된다.
 *
 * DOM·Pixi 없이 계산만 하는 순수 모듈이다(logic·villageEvents·store 가 함께 쓴다).
 */
import type {
  GameData,
  JobId,
  MemoryEntry,
  MemoryKind,
  MemoryResidentToken,
  MemoryWorkToken,
  Resident,
  Work,
  WorkKind,
  FarmerWorkPayload,
  ComposerWorkPayload,
  StargazerWorkPayload,
  TeacherWorkPayload,
  HotelierWorkPayload,
} from './types';
import { JOB_BY_ID } from '../data/jobs';
import { guestDefOf } from '../data/guests';
import { FRAME_BY_ID, POTTERY_FORM_BY_ID, potteryFiredOf, stencilColorId } from '../data/artist';
import { BASKET_BY_ID, CROP_BY_ID as FARMER_CROP_BY_ID, dominantFarmerCrop, sanitizeFarmerPayload } from '../data/farmer';
import { COVER_BY_ID as COMPOSER_COVER_BY_ID, INSTRUMENT_BY_ID as COMPOSER_INSTRUMENT_BY_ID, MOOD_BY_ID as COMPOSER_MOOD_BY_ID, composerNoteCount, composerTopPitchIds, sanitizeComposerPayload } from '../data/composer';
import { STARGAZER_BEAD_BY_ID, STARGAZER_CONSTELLATION_BY_ID, STARGAZER_VESSEL_BY_ID, sanitizeStargazerPayload, stargazerColors } from '../data/stargazer';
import { TEACHER_COVER_BY_ID, TEACHER_EVENT_BY_ID, TEACHER_HERO_BY_ID, sanitizeTeacherPayload, teacherColors } from '../data/teacher';
import { HOTELIER_BEDDING_BY_ID, HOTELIER_GIFT_BY_ID, HOTELIER_LIGHT_BY_ID, HOTELIER_THEME_BY_ID, hotelierColors, hotelierWorkCount, sanitizeHotelierPayload } from '../data/hotelier';
import { FABRIC_BY_ID as FASHION_FABRIC_BY_ID, mixDyeHex, nearestTargetColor } from '../data/fashion';
import { josa } from './josa';
import { crewOfShop, greeterOfShop, protagonistOf } from './firstJob';
import { GROWTH_LEVELS, clampGrowthLevel, growthInfoOf, MAX_GROWTH_LEVEL } from './villageGrowth';

/** 추억첩 최대 장 수 (IndexedDB 용량 보호 — 넘치면 오래된 카드부터 정리) */
export const MAX_MEMORY_ENTRIES = 60;
export const MEMORY_TITLE_MAX = 40;
export const MEMORY_SUMMARY_MAX = 140;
export const MEMORY_NAME_MAX = 16;
export const MEMORY_COLORS_MAX = 3;
export const MEMORY_RESIDENTS_MAX = 4;
/** 아이가 카드에 붙일 수 있는 스티커 후보 */
export const MEMORY_STICKERS = ['⭐', '💖', '🌈', '🌸', '🎀', '✨'] as const;

const MEMORY_KINDS: MemoryKind[] = ['start', 'shop', 'event', 'growth', 'first-work', 'regular'];
const WORK_KINDS: WorkKind[] = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'];

function cleanText(v: unknown, fallback: string, max: number): string {
  const t = typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim() : '';
  return (t || fallback).slice(0, max);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 저장된 마을의 추억첩(정리된 복사본) — 없으면 빈 목록 */
export function memoryBookOf(village: { memoryBook?: unknown } | null | undefined): MemoryEntry[] {
  const raw = village?.memoryBook;
  if (!Array.isArray(raw)) return [];
  const out: MemoryEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const e = sanitizeMemoryEntry(item);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return sortMemoryEntries(out);
}

function sortMemoryEntries(list: MemoryEntry[]): MemoryEntry[] {
  return [...list].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** 추억 카드 한 장을 안전한 값만 남기도록 정리한다(가져온 백업·기존 저장에도 쓴다) */
export function sanitizeMemoryEntry(raw: unknown): MemoryEntry | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const kind = MEMORY_KINDS.includes(raw.kind as MemoryKind) ? (raw.kind as MemoryKind) : null;
  if (!kind) return null;
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? Math.max(0, Math.floor(raw.createdAt)) : 0;
  const day = typeof raw.day === 'number' && Number.isFinite(raw.day) ? Math.max(1, Math.floor(raw.day)) : 1;
  const jobId = typeof raw.jobId === 'string' && JOB_BY_ID[raw.jobId as JobId] ? (raw.jobId as JobId) : null;
  const shopName = typeof raw.shopName === 'string' && raw.shopName.trim() ? raw.shopName.trim().slice(0, 24) : null;
  const entry: MemoryEntry = {
    id,
    kind,
    title: cleanText(raw.title, '우리 마을의 추억', MEMORY_TITLE_MAX),
    createdAt,
    day,
    jobId,
    shopName,
    summary: cleanText(raw.summary, '함께한 순간을 기억해요!', MEMORY_SUMMARY_MAX),
    work: sanitizeWorkToken(raw.work),
    residents: sanitizeResidentTokens(raw.residents),
    eventTemplateId: typeof raw.eventTemplateId === 'string' ? raw.eventTemplateId.slice(0, 60) : null,
    guestId: typeof raw.guestId === 'string' ? raw.guestId.slice(0, 40) : null,
    // v3.0 — 한 컷·연작과 이어지는 추억 카드
    ...(typeof raw.tableauId === 'string' && raw.tableauId ? { tableauId: raw.tableauId.slice(0, 80) } : {}),
    ...(typeof raw.seriesId === 'string' && raw.seriesId ? { seriesId: raw.seriesId.slice(0, 60) } : {}),
    sticker: typeof raw.sticker === 'string' && raw.sticker.trim() ? raw.sticker.trim().slice(0, 4) : null,
  };
  return entry;
}

function sanitizeWorkToken(raw: unknown): MemoryWorkToken | null {
  if (!isObj(raw)) return null;
  const jobId = WORK_KINDS.includes(raw.jobId as WorkKind) ? (raw.jobId as WorkKind) : null;
  if (!jobId) return null;
  const colors = Array.isArray(raw.colors)
    ? raw.colors.filter((c): c is string => typeof c === 'string' && !!c.trim()).map((c) => c.slice(0, 24)).slice(0, MEMORY_COLORS_MAX)
    : [];
  return {
    jobId,
    title: cleanText(raw.title, '작품', 24),
    look: typeof raw.look === 'string' ? raw.look.slice(0, 24) : 'default',
    colors,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 40) : undefined,
  };
}

function sanitizeResidentTokens(raw: unknown): MemoryResidentToken[] {
  if (!Array.isArray(raw)) return [];
  const out: MemoryResidentToken[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!isObj(r)) continue;
    const id = typeof r.id === 'string' ? r.id.slice(0, 60) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const app = isObj(r.appearance) ? r.appearance : {};
    out.push({
      id,
      name: cleanText(r.name, '친구', MEMORY_NAME_MAX),
      jobId: typeof r.jobId === 'string' && JOB_BY_ID[r.jobId as JobId] ? (r.jobId as JobId) : null,
      appearance: {
        skin: typeof app.skin === 'string' ? app.skin.slice(0, 24) : '#FBE3CE',
        hairStyle: (typeof app.hairStyle === 'string' ? app.hairStyle : 'bob') as Resident['appearance']['hairStyle'],
        hairColor: typeof app.hairColor === 'string' ? app.hairColor.slice(0, 24) : '#8A5E45',
        outfitStyle: (typeof app.outfitStyle === 'string' ? app.outfitStyle : 'dress') as Resident['appearance']['outfitStyle'],
        outfitColor: typeof app.outfitColor === 'string' ? app.outfitColor.slice(0, 24) : '#E8B6B5',
        ...(typeof app.expression === 'string' ? { expression: app.expression as Resident['appearance']['expression'] } : {}),
        ...(typeof app.accessory === 'string' ? { accessory: app.accessory as Resident['appearance']['accessory'] } : {}),
        ...(isObj(app.accessories) ? { accessories: cleanAccessoryMap(app.accessories) } : {}),
      },
    });
    if (out.length >= MEMORY_RESIDENTS_MAX) break;
  }
  return out;
}

/** 주민 한 명의 이름·외형 토큰 */
export function residentTokenOf(r: Resident): MemoryResidentToken {
  return {
    id: r.id,
    name: r.name,
    jobId: r.jobId ?? null,
    appearance: {
      skin: r.appearance.skin,
      hairStyle: r.appearance.hairStyle,
      hairColor: r.appearance.hairColor,
      outfitStyle: r.appearance.outfitStyle,
      outfitColor: r.appearance.outfitColor,
      ...(r.appearance.faceShape ? { faceShape: r.appearance.faceShape } : {}),
      ...(r.appearance.eyeStyle ? { eyeStyle: r.appearance.eyeStyle } : {}),
      ...(r.appearance.noseStyle ? { noseStyle: r.appearance.noseStyle } : {}),
      ...(r.appearance.mouthStyle ? { mouthStyle: r.appearance.mouthStyle } : {}),
      ...(r.appearance.earStyle ? { earStyle: r.appearance.earStyle } : {}),
      ...(r.appearance.expression ? { expression: r.appearance.expression } : {}),
      ...(r.appearance.accessory ? { accessory: r.appearance.accessory } : {}),
      ...(r.appearance.accessories ? { accessories: cleanAccessoryMap(r.appearance.accessories) } : {}),
    },
  };
}

/** 부위별 소품 맵을 추억 토큰용으로 안전하게 추린다 (head·face·neck·bag 만) */
function cleanAccessoryMap(raw: Record<string, unknown>): NonNullable<Resident['appearance']['accessories']> {
  const out: NonNullable<Resident['appearance']['accessories']> = {};
  for (const slot of ['head', 'face', 'neck', 'bag'] as const) {
    const v = raw[slot];
    if (typeof v === 'string' && v.length <= 24) out[slot] = v as NonNullable<Resident['appearance']['accessories']>[typeof slot];
  }
  return out;
}

const BAKE_NOTE: Record<string, string> = {
  soft: '촉촉하게 구움',
  perfect: '딱 알맞게 구움',
  toasty: '바삭하게 구움',
};

/** 작품 하나의 미니 스타일 토큰 — 원본 작품을 지워도 남는 요약만 추린다 */
export function workTokenOf(work: Pick<Work, 'jobId' | 'title' | 'payload'>): MemoryWorkToken | null {
  const jobId = work.jobId;
  if (!WORK_KINDS.includes(jobId as WorkKind)) return null;
  const p = isObj(work.payload) ? work.payload : {};
  const title = cleanText(work.title, '작품', 24);
  if (jobId === 'baker') {
    const layers = Array.isArray(p.layers) ? p.layers : [];
    const fillings = Array.isArray(p.fillings) ? p.fillings : [];
    const toppings = Array.isArray(p.toppings) ? p.toppings.length : 0;
    const dishColor = isObj(p.dish) && typeof p.dish.color === 'string' ? p.dish.color : null;
    const bottom = layers[0] && isObj(layers[0]) && typeof layers[0].sponge === 'string' ? layers[0].sponge : 'vanilla';
    const colors = [p.icing, bottom, dishColor].filter((c): c is string => typeof c === 'string' && !!c);
    const bake = typeof p.bake === 'string' ? BAKE_NOTE[p.bake] ?? '' : '';
    return {
      jobId: 'baker',
      title,
      look: bottom,
      colors: Array.from(new Set(colors)).slice(0, MEMORY_COLORS_MAX),
      note: [`${layers.length}층`, fillings.length > 0 ? `속 ${fillings.length}가지` : null, toppings > 0 ? `토핑 ${toppings}개` : null, bake || null].filter(Boolean).join(' · ') || undefined,
    };
  }
  if (jobId === 'florist') {
    if (p.rev === 2 && Array.isArray(p.stems)) {
      // 3차 개편(v2) — 꽃꽂이: 대표 꽃·꽃 색·그릇을 작은 토큰으로 남긴다
      const stems = (p.stems as Array<{ flower?: string; tint?: string }>).filter((s) => isObj(s));
      const counts = new Map<string, number>();
      for (const s of stems) if (typeof s.flower === 'string') counts.set(s.flower, (counts.get(s.flower) ?? 0) + 1);
      let look = typeof p.flower === 'string' ? p.flower : 'rose';
      let best = -1;
      for (const [f, n] of counts) if (n > best) {
        look = f;
        best = n;
      }
      const tints = Array.from(new Set(stems.map((s) => (typeof s.tint === 'string' ? s.tint : '')).filter(Boolean)));
      const vessel = typeof p.vessel === 'string' ? p.vessel : 'vase';
      const vesselName = vessel === 'bouquet' ? '꽃다발' : vessel === 'pot' ? '화분' : '꽃병';
      return {
        jobId: 'florist',
        title,
        look,
        colors: tints.slice(0, MEMORY_COLORS_MAX),
        note: `${stems.length}송이 · ${vesselName}`,
      };
    }
    const wrap = typeof p.wrap === 'string' && p.wrap !== 'none' ? p.wrap : null;
    const ribbon = typeof p.ribbon === 'string' && p.ribbon !== 'none' ? p.ribbon : null;
    const pot = typeof p.pot === 'string' ? p.pot : null;
    const colors = (p.style === 'pot' ? [pot, p.leaf] : [wrap, ribbon]).filter((c): c is string => typeof c === 'string' && !!c);
    return {
      jobId: 'florist',
      title,
      look: typeof p.flower === 'string' ? p.flower : 'rose',
      colors: Array.from(new Set(colors)).slice(0, MEMORY_COLORS_MAX),
      note: p.style === 'pot' ? '화분 꽃' : '꽃다발',
    };
  }
  if (jobId === 'vet') {
    const clues = Array.isArray(p.clues) ? p.clues.length : 0;
    const color = typeof p.formColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.formColor) ? [p.formColor] : [];
    return {
      jobId: 'vet',
      title,
      look: typeof p.animal === 'string' ? p.animal : 'dog',
      colors: color,
      note: typeof p.remedyName === 'string' ? p.remedyName : `단서 ${clues}가지`,
    };
  }
  if (jobId === 'artist') {
    if (p.rev === 2) {
      // 4차 개편(v2) — 회화(스텐실·파츠) · 도자기(가마 반전)
      if (p.medium === 'pottery' && isObj(p.pottery)) {
        const pot = p.pottery as { form?: string; glaze?: string; glaze2?: string; glazeStyle?: string };
        const formId = typeof pot.form === 'string' ? pot.form : 'cup';
        const formName = POTTERY_FORM_BY_ID[formId]?.noun ?? '컵';
        const fired = pot.glaze ? potteryFiredOf({ glaze: pot.glaze as never, glaze2: pot.glaze2 as never, glazeStyle: pot.glazeStyle as never }) : null;
        const firedName = typeof p.firedName === 'string' ? p.firedName : fired?.name ?? '도자기';
        return {
          jobId: 'artist',
          title,
          look: `pottery:${formId}`,
          colors: fired ? [fired.id] : [],
          note: [`도자기 ${formName}`, firedName].join(' · ').slice(0, 60),
        };
      }
      const stencilsRaw = Array.isArray(p.stencils) ? p.stencils : [];
      const partsRaw = Array.isArray(p.parts) ? p.parts : [];
      const shapes: string[] = [];
      const colors: string[] = [];
      for (const s of stencilsRaw) {
        if (!isObj(s) || !s.filled) continue;
        if (typeof s.shape === 'string') shapes.push(s.shape);
        if (typeof s.a === 'string' && typeof s.b === 'string') {
          const cid = stencilColorId({ a: s.a as never, b: s.b as never, mix: Number(s.mix) || 0 });
          if (!colors.includes(cid)) colors.push(cid);
        }
      }
      const domShape = shapes[0] ?? 'cloud';
      const frameName = FRAME_BY_ID[typeof p.frame === 'string' ? p.frame : 'wood']?.name ?? '액자';
      return {
        jobId: 'artist',
        title,
        look: `stencil:${domShape}`,
        colors: colors.slice(0, MEMORY_COLORS_MAX),
        note: [`스텐실 ${stencilsRaw.length}개`, partsRaw.length > 0 ? `파츠 ${partsRaw.length}개` : null, frameName].filter(Boolean).join(' · ').slice(0, 60),
      };
    }
    const marks = Array.isArray(p.marks) ? p.marks : [];
    const colorIds: string[] = [];
    let strokes = 0;
    let bleeds = 0;
    let stamps = 0;
    for (const m of marks) {
      if (!isObj(m)) continue;
      if (m.kind === 'stroke') {
        if (!m.erase) {
          strokes += 1;
          if (typeof m.color === 'string') colorIds.push(m.color);
        }
      } else if (m.kind === 'bleed') {
        bleeds += 1;
        if (typeof m.color === 'string') colorIds.push(m.color);
      } else if (m.kind === 'stamp') {
        stamps += 1;
      }
    }
    const frameName = FRAME_BY_ID[typeof p.frame === 'string' ? p.frame : 'wood']?.name ?? '액자';
    const noteParts = [
      strokes + bleeds > 0 ? `물감 ${strokes + bleeds}번` : null,
      stamps > 0 ? `스탬프 ${stamps}개` : null,
      frameName,
    ].filter(Boolean);
    return {
      jobId: 'artist',
      title,
      look: typeof p.topic === 'string' ? p.topic : 'landscape',
      colors: Array.from(new Set(colorIds)).slice(0, MEMORY_COLORS_MAX),
      note: noteParts.join(' · ') || undefined,
    };
  }
  if (jobId === 'farmer') {
    // v3 7단계 — 농부: 대표 작물·수확 색·바구니 종류를 작은 토큰으로 남긴다
    const fp = sanitizeFarmerPayload(p as Partial<FarmerWorkPayload>);
    if (fp.rev === 2) {
      // 4차 개편(v2) — 교배 품종·수확 작물·정리한 해충
      const res = fp.cross?.result ?? dominantFarmerCrop(fp) ?? 'strawberry';
      const cropName = FARMER_CROP_BY_ID[res]?.name ?? '작물';
      const basketName = BASKET_BY_ID[fp.basket]?.name ?? '바구니';
      return {
        jobId: 'farmer',
        title,
        look: res,
        colors: Array.from(new Set(fp.harvested)).slice(0, MEMORY_COLORS_MAX),
        note: `${fp.cross?.hybrid ? '새 품종 ' : ''}${cropName} · 수확 ${fp.harvested.length}개 · ${basketName}`.slice(0, 60),
      };
    }
    const crop = dominantFarmerCrop(fp) ?? 'strawberry';
    const basketName = BASKET_BY_ID[fp.basket]?.name ?? '바구니';
    return {
      jobId: 'farmer',
      title,
      look: crop,
      // 작물 종류 id (대표 색은 memoryToken 이 CROP_BY_ID 로 풀어 칠한다)
      colors: Array.from(new Set(fp.harvested)).slice(0, MEMORY_COLORS_MAX),
      note: `수확 ${fp.harvested.length}개 · ${basketName}`,
    };
  }
  if (jobId === 'composer') {
    // v3 8단계 — 작곡가: 악기·음표 색·분위기를 작은 토큰으로 남긴다 (원본을 지워도 카드가 남음)
    const cp = sanitizeComposerPayload(p as Partial<ComposerWorkPayload>);
    const instName = COMPOSER_INSTRUMENT_BY_ID[cp.instrument]?.name ?? '피아노';
    const moodName = COMPOSER_MOOD_BY_ID[cp.mood]?.name ?? '포근한';
    const coverName = COMPOSER_COVER_BY_ID[cp.cover]?.name ?? '레코드판';
    return {
      jobId: 'composer',
      title,
      look: cp.instrument,
      // 음계 번호를 문자열로 남기고 memoryToken 이 PITCH_BY_INDEX 로 색을 풀어 칠한다
      colors: composerTopPitchIds(cp).slice(0, MEMORY_COLORS_MAX),
      note: `${instName} · ${moodName} · ${coverName} · 음표 ${composerNoteCount(cp)}개`,
    };
  }
  if (jobId === 'stargazer') {
    // 신규 직업 ① 별지기 — 별자리·그릇·밤하늘 구슬 색을 작은 토큰으로 남긴다 (원본을 지워도 카드가 남음)
    const sp = sanitizeStargazerPayload(p as Partial<StargazerWorkPayload>);
    const cName = STARGAZER_CONSTELLATION_BY_ID[sp.constellation]?.noun ?? '별자리';
    const vName = STARGAZER_VESSEL_BY_ID[sp.vessel]?.name ?? '유리병';
    const beadName = STARGAZER_BEAD_BY_ID[sp.bead]?.name ?? '금빛 구슬';
    return {
      jobId: 'stargazer',
      title,
      look: sp.constellation,
      colors: stargazerColors(sp).slice(0, MEMORY_COLORS_MAX),
      note: `${cName} · ${vName} · ${beadName} · 선 ${sp.edges.length}개`,
    };
  }
  if (jobId === 'teacher') {
    // 신규 직업 ② 교사 — 주인공·사건·표지와 대표 색을 작은 토큰으로 남긴다 (원본을 지워도 카드가 남음)
    const tp = sanitizeTeacherPayload(p as Partial<TeacherWorkPayload>);
    const hName = TEACHER_HERO_BY_ID[tp.hero]?.name ?? '주인공';
    const eName = TEACHER_EVENT_BY_ID[tp.event]?.name ?? '사건';
    const cName = TEACHER_COVER_BY_ID[tp.cover]?.noun ?? '양장본';
    return {
      jobId: 'teacher',
      title,
      look: tp.hero,
      colors: teacherColors(tp).slice(0, MEMORY_COLORS_MAX),
      note: `${hName} · ${eName} · ${cName} · 스티커 ${tp.stickers.length}개`,
    };
  }
  if (jobId === 'hotelier') {
    // 신규 직업 ③ 호텔리어 — 객실 테마·침구·조명과 진열한 내 작품 수를 작은 토큰으로 남긴다 (원본을 지워도 카드가 남음)
    const hp = sanitizeHotelierPayload(p as Partial<HotelierWorkPayload>);
    const tName = HOTELIER_THEME_BY_ID[hp.theme]?.name ?? '객실';
    const bName = HOTELIER_BEDDING_BY_ID[hp.bedding]?.name ?? '침구';
    const lName = HOTELIER_LIGHT_BY_ID[hp.light]?.name ?? '조명';
    const gName = HOTELIER_GIFT_BY_ID[hp.gift]?.name ?? '웰컴 기프트';
    return {
      jobId: 'hotelier',
      title,
      look: hp.theme,
      colors: hotelierColors(hp).slice(0, MEMORY_COLORS_MAX),
      note: `${tName} · ${bName} · ${lName} · 진열 ${hp.placements.length}곳 · 내 작품 ${hotelierWorkCount(hp)}개 · ${gName}`.slice(0, 80),
    };
  }
  // fashion
  if (p.rev === 2 && isObj(p.dye)) {
    // 3차 개편(v2) — 부티크: 원단·염색 색·장식을 작은 토큰으로 남긴다
    const dye = p.dye as { a?: string; b?: string; mix?: number };
    const decosV2 = Array.isArray(p.decos) ? p.decos : [];
    const colors = [dye.a, dye.b].filter((c): c is string => typeof c === 'string' && !!c);
    const fabricId = typeof p.fabric === 'string' ? p.fabric : 'cotton';
    const fabricName = FASHION_FABRIC_BY_ID[fabricId]?.name ?? '면';
    const hex = colors.length === 2 ? mixDyeHex(colors[0] as never, colors[1] as never, Number(dye.mix) || 0) : null;
    const colorName = hex ? nearestTargetColor(hex).target.name : '';
    return {
      jobId: 'fashion',
      title,
      look: typeof p.base === 'string' ? p.base : 'dress',
      colors: colors.slice(0, MEMORY_COLORS_MAX),
      note: [colorName, `${fabricName} 원단`, decosV2.length > 0 ? `장식 ${decosV2.length}개` : null].filter(Boolean).join(' · ') || undefined,
    };
  }
  const strokes = Array.isArray(p.strokes) ? p.strokes : [];
  const patterns = Array.isArray(p.patterns) ? p.patterns : [];
  const decos = Array.isArray(p.decos) ? p.decos : [];
  const colorIds: string[] = [];
  for (const s of strokes) {
    if (isObj(s) && typeof s.color === 'string' && !s.erase) colorIds.push(s.color);
  }
  for (const pt of patterns) {
    if (isObj(pt) && typeof pt.color === 'string') colorIds.push(pt.color);
  }
  return {
    jobId: 'fashion',
    title,
    look: typeof p.base === 'string' ? p.base : 'dress',
    colors: Array.from(new Set(colorIds)).slice(0, MEMORY_COLORS_MAX),
    note: `꾸밈 ${patterns.length + decos.length}개`,
  };
}

function nextMemorySeq(book: MemoryEntry[]): number {
  let max = 0;
  for (const e of book) {
    const m = /-m(\d+)$/.exec(e.id);
    if (m) max = Math.max(max, Number(m[1]) || 0);
  }
  return max + 1;
}

export interface MemoryInput {
  kind: MemoryKind;
  title: string;
  summary: string;
  jobId?: JobId | null;
  shopName?: string | null;
  work?: MemoryWorkToken | null;
  residents?: MemoryResidentToken[];
  eventTemplateId?: string | null;
  guestId?: string | null;
  sticker?: string | null;
  /** v3.0: 한 컷 추억첩과 이어지는 카드면 그 한 컷 id */
  tableauId?: string | null;
  /** v3.0: 연작에서 남은 카드면 그 연작 id */
  seriesId?: string | null;
  createdAt?: number;
}

/** 추억첩에 카드 한 장을 더한다(최신 MAX_MEMORY_ENTRIES 장 유지 — 넘치면 오래된 카드부터 정리) */
export function addMemoryEntry(data: GameData, input: MemoryInput, now = Date.now()): GameData {
  const book = memoryBookOf(data.village);
  const createdAt = input.createdAt ?? now;
  const entry = sanitizeMemoryEntry({
    id: `mem-${data.village.id}-m${nextMemorySeq(book)}`,
    kind: input.kind,
    title: input.title,
    createdAt,
    day: data.village.day,
    jobId: input.jobId ?? null,
    shopName: input.shopName ?? null,
    summary: input.summary,
    work: input.work ?? null,
    residents: input.residents ?? [],
    eventTemplateId: input.eventTemplateId ?? null,
    guestId: input.guestId ?? null,
    sticker: input.sticker ?? null,
    ...(input.tableauId ? { tableauId: input.tableauId } : {}),
    ...(input.seriesId ? { seriesId: input.seriesId } : {}),
  });
  if (!entry) return data;
  const trimmed = sortMemoryEntries([...book, entry]).slice(-MAX_MEMORY_ENTRIES);
  return {
    ...data,
    village: { ...data.village, memoryBook: trimmed, updatedAt: now },
  };
}

function shopNameOf(data: GameData, jobId: JobId | null | undefined): string | null {
  if (!jobId) return null;
  const b = data.buildings.find((x) => x.jobId === jobId);
  if (b) return b.customName || b.facade.signText || JOB_BY_ID[jobId]?.buildingName || null;
  return JOB_BY_ID[jobId]?.buildingName ?? null;
}

function tokenList(...list: Array<Resident | undefined | null>): MemoryResidentToken[] {
  const out: MemoryResidentToken[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!r || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(residentTokenOf(r));
    if (out.length >= MEMORY_RESIDENTS_MAX) break;
  }
  return out;
}

// ──────────────────────────────────────────────────────────
// 순간별 기록
// ──────────────────────────────────────────────────────────

/** 새 마을의 첫걸음 — 빈 광장에 주인공이 도착했다 */
export function recordStartMemory(data: GameData, now = Date.now()): GameData {
  const player = protagonistOf(data);
  return addMemoryEntry(
    data,
    {
      kind: 'start',
      title: `「${data.village.name}」 첫걸음!`,
      summary: '빈 광장에 내 주인공이 도착했어요. 빈터를 눌러 첫 가게를 지어 봐요!',
      jobId: null,
      residents: tokenList(player),
      createdAt: now,
    },
    now,
  );
}

/** 가게 개업 — 전담 크루와 함께 문을 열었다 */
export function recordShopMemory(
  data: GameData,
  info: { jobId: JobId; shopName: string; crew?: Resident | null },
  now = Date.now(),
): GameData {
  const crewName = info.crew?.name ?? null;
  const summary = crewName
    ? `전담 크루로 ${crewName}${josa(crewName, '이/가')} 합류했어요! 「${info.shopName}」의 문을 열었어요!`
    : `「${info.shopName}」의 문을 열었어요!`;
  return addMemoryEntry(
    data,
    {
      kind: 'shop',
      title: `「${info.shopName}」 문을 열었어요!`,
      summary,
      jobId: info.jobId,
      shopName: info.shopName,
      residents: tokenList(info.crew, protagonistOf(data)),
      createdAt: now,
    },
    now,
  );
}

export interface EventMemoryInput {
  title: string;
  templateId?: string;
  jobId?: JobId | null;
  doneLine: string;
  guestId?: string | null;
  guestName?: string | null;
  workId?: string | null;
  workTitle?: string | null;
  /** v3.0: 구 자동 릴레이 호환 한 컷이 만들어지면 그 id */
  tableauId?: string | null;
  seriesId?: string | null;
}

/** 이벤트 완료 — 함께한 친구·작품 요약·손님 한 줄 후기가 담긴 기념 카드 */
export function recordEventMemory(data: GameData, info: EventMemoryInput, now = Date.now()): GameData {
  const jobId = info.jobId && JOB_BY_ID[info.jobId] ? info.jobId : null;
  const work = info.workId ? data.works.find((w) => w.id === info.workId) : undefined;
  const workToken: MemoryWorkToken | null = work
    ? workTokenOf(work)
    : null;
  const guest = info.guestId ? guestDefOf(info.guestId) : null;
  const guestLine = info.guestName ?? guest?.name ?? null;
  const doneLine = cleanText(info.doneLine, '다 같이 신나게 축하해요!', 90);
  const summary = guestLine && !doneLine.includes(guestLine) ? `${doneLine} ${guestLine} 손님이 함께 기뻐해요!` : doneLine;
  return addMemoryEntry(
    data,
    {
      kind: 'event',
      title: info.title,
      summary,
      jobId,
      shopName: shopNameOf(data, jobId),
      work: workToken ?? (info.workTitle ? { jobId: (info.jobId as WorkKind) ?? 'baker', title: info.workTitle, look: 'default', colors: [] } : null),
      residents: tokenList(jobId ? greeterOfShop(data, jobId) : undefined, protagonistOf(data)),
      eventTemplateId: info.templateId ?? null,
      guestId: guest?.id ?? info.guestId ?? null,
      ...(info.tableauId ? { tableauId: info.tableauId } : {}),
      ...(info.seriesId ? { seriesId: info.seriesId } : {}),
      createdAt: now,
    },
    now,
  );
}

/** 단골 달성 — 손님과 단골 친구가 되었다 */
export function recordRegularMemory(data: GameData, guestId: string, now = Date.now()): GameData {
  const guest = guestDefOf(guestId);
  if (!guest) return data;
  const jobId: JobId = guest.likesKind;
  return addMemoryEntry(
    data,
    {
      kind: 'regular',
      title: `「${guest.name}」 손님과 단골 친구가 되었어요!`,
      summary: guest.regularLine,
      jobId,
      shopName: shopNameOf(data, jobId),
      residents: tokenList(crewOfShop(data, jobId), protagonistOf(data)),
      guestId: guest.id,
      createdAt: now,
    },
    now,
  );
}

/** 첫 작품 완성 — 그 가게 직업의 첫 작품을 만들었다 */
export function recordFirstWorkMemory(data: GameData, work: Work, now = Date.now()): GameData {
  const jobName = JOB_BY_ID[work.jobId]?.name ?? '가게';
  const title = cleanText(work.title, '작품', 24);
  // v3 7단계 — 농부의 첫 작품은 '첫 농작물 바구니' 카드로 남긴다
  const cardTitle = work.jobId === 'farmer' ? `첫 농작물 바구니 「${title}」 완성!` : `첫 ${jobName} 작품 「${title}」 완성!`;
  return addMemoryEntry(
    data,
    {
      kind: 'first-work',
      title: cardTitle,
      summary: `「${shopNameOf(data, work.jobId) ?? jobName}」의 첫 작품을 만들었어요. 앨범에 차곡차곡 모여요!`,
      jobId: work.jobId,
      shopName: shopNameOf(data, work.jobId),
      work: workTokenOf(work),
      residents: tokenList(protagonistOf(data), crewOfShop(data, work.jobId)),
      createdAt: now,
    },
    now,
  );
}

/** 마을 성장 — 새 풍경이 열렸다 */
export function recordGrowthMemory(data: GameData, level: number, now = Date.now()): GameData {
  const def = GROWTH_LEVELS[Math.max(0, Math.min(GROWTH_LEVELS.length - 1, level - 1))];
  if (!def || level <= 1) return data;
  const crews = data.buildings.map((b) => crewOfShop(data, b.jobId)).filter((r): r is Resident => !!r);
  return addMemoryEntry(
    data,
    {
      kind: 'growth',
      title: `마을이 자랐어요 — ${def.title}`,
      summary: def.description,
      jobId: null,
      residents: tokenList(protagonistOf(data), ...crews),
      createdAt: now,
    },
    now,
  );
}

export interface GrowthSyncResult {
  data: GameData;
  leveledUp: boolean;
  fromLevel: number;
  toLevel: number;
  /** 이번에 새로 열린 성장 단계(축하 카드용) */
  newLevels: number[];
}

/**
 * 마을 성장 단계를 현재 상태(가게·완료 소식·단골)와 맞춘다.
 *  - 저장된 단계(village.growthLevel)가 없던 기존 세이브: 지금 단계를 조용히 기준으로 기록만 하고 축하·추억 기록은 하지 않는다.
 *  - 단계가 오르면 village.growthLevel 을 올리고 새로 연 단계마다 추억첩에 카드를 남긴다.
 */
export function syncVillageGrowth(data: GameData, now = Date.now()): GrowthSyncResult {
  const info = growthInfoOf(data);
  const hasStored = typeof data.village.growthLevel === 'number' && Number.isFinite(data.village.growthLevel);
  const prev = clampGrowthLevel(data.village.growthLevel ?? 1);
  if (!hasStored) {
    // 기존 세이브 호환: 지금 단계를 기준선으로 조용히 저장한다(되돌아가지 않게).
    if (info.level === 1) return { data, leveledUp: false, fromLevel: 1, toLevel: 1, newLevels: [] };
    const baseline: GameData = { ...data, village: { ...data.village, growthLevel: info.level } };
    return { data: baseline, leveledUp: false, fromLevel: info.level, toLevel: info.level, newLevels: [] };
  }
  if (info.level <= prev) return { data, leveledUp: false, fromLevel: prev, toLevel: prev, newLevels: [] };
  let working: GameData = { ...data, village: { ...data.village, growthLevel: info.level, updatedAt: now } };
  const newLevels: number[] = [];
  for (let lv = Math.max(2, prev + 1); lv <= Math.min(MAX_GROWTH_LEVEL, info.level); lv++) {
    working = recordGrowthMemory(working, lv, now);
    newLevels.push(lv);
  }
  return { data: working, leveledUp: true, fromLevel: prev, toLevel: info.level, newLevels };
}

/** 앱이 아는 모든 종류의 추억 개수 (앨범 탭 배지용) */
export function memoryCountOf(data: GameData | null | undefined): number {
  return data ? memoryBookOf(data.village).length : 0;
}

/** 아이가 추억 카드의 제목을 바꾸거나 스티커를 붙인다 */
export function updateMemoryEntry(
  data: GameData,
  entryId: string,
  patch: { title?: string; sticker?: string | null },
  now = Date.now(),
): GameData {
  const book = memoryBookOf(data.village);
  if (!book.some((e) => e.id === entryId)) return data;
  const next = book.map((e) => {
    if (e.id !== entryId) return e;
    return {
      ...e,
      ...(patch.title !== undefined ? { title: cleanText(patch.title, e.title, MEMORY_TITLE_MAX) } : {}),
      ...(patch.sticker !== undefined ? { sticker: patch.sticker ? String(patch.sticker).slice(0, 4) : null } : {}),
    };
  });
  return { ...data, village: { ...data.village, memoryBook: next, updatedAt: now } };
}

/** 백업 가져오기 검증용 — memoryBook 이 있으면 모양과 상한을 확인한다 */
export function validateMemoryBook(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw)) return '마을 추억첩 정보가 잘못됐어요.';
  if (raw.length > MAX_MEMORY_ENTRIES + 20) return '마을 추억첩이 너무 길어요.';
  for (const item of raw) {
    if (!isObj(item)) return '마을 추억첩 정보가 잘못됐어요.';
    if (typeof item.id !== 'string' || !item.id || typeof item.title !== 'string' || typeof item.summary !== 'string') {
      return '마을 추억첩 정보가 잘못됐어요.';
    }
    if (!MEMORY_KINDS.includes(item.kind as MemoryKind)) return '마을 추억첩 정보가 잘못됐어요.';
    if (typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)) return '마을 추억첩 정보가 잘못됐어요.';
    if (item.residents !== undefined && !Array.isArray(item.residents)) return '마을 추억첩 정보가 잘못됐어요.';
  }
  return null;
}

/** 백업 가져오기 — 추억첩을 정리(상한·문자열 길이)해 새 마을에 그대로 옮긴다 */
export function normalizeMemoryBookForImport(raw: unknown): MemoryEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return sortMemoryEntries(
    raw
      .map((e) => sanitizeMemoryEntry(e))
      .filter((e): e is MemoryEntry => !!e)
      .slice(-MAX_MEMORY_ENTRIES),
  );
}
