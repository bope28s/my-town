import type {
  ComposerCoverId,
  ComposerInstrumentId,
  ComposerMoodId,
  ComposerNote,
  ComposerSealId,
  ComposerStickerId,
  ComposerWorkPayload,
  MissionCondition,
  MissionType,
  OrderCheck,
} from '../domain/types';

/**
 * v3 8단계 — 작곡가(별빛 음악실) 3단계 미니게임 데이터.
 *
 *  1단계: 악기 & 분위기 고르기 — 피아노 · 실로폰(마림바) · 오르골 · 어쿠스틱 기타 + 경쾌한 · 포근한 · 반짝이는
 *  2단계: 컬러 음표 블록 찍기 — 도레미파솔라시도 8색 음계 그리드(12칸)에 톡톡 음표를 찍고
 *         찍을 때마다 실제 Web Audio API 음이 울리며 [▶ 내 곡 들어보기]로 멜로디 전체를 감상
 *  3단계: 앨범 표지 · 제목 · 음표 스티커 완성 — 레코드판 · 악보 · 별빛 무대 표지와 도장을 골라 완성
 *
 * 예술가(빈 캔버스에 그리기)·농부(텃밭 가꾸기)와 달리, 소리를 직접 고르고 배치해 리듬과 멜로디를 짜는
 * '리듬·통합 세팅(코어 엔진 D)' 손맛이다.
 */

/** 멜로디 칸 수 — 컬러 음표 그리드의 가로 칸(비트) 수 */
export const COMPOSER_BEATS = 12;
/** 음계 수 — 도레미파솔라시도 */
export const COMPOSER_PITCH_COUNT = 8;

export interface ComposerPitchDef {
  /** 0(도) ~ 7(높은 도) */
  pitch: number;
  /** 계이름 */
  name: string;
  /** 높은 도 구분 이름 (완성 이름·기억 카드용) */
  full: string;
  /** 음표 블록 색 */
  hex: string;
  /** 도 = C4(60) 기준 MIDI 번호 (악기마다 옥타브를 더한다) */
  midi: number;
}

export const COMPOSER_PITCHES: ComposerPitchDef[] = [
  { pitch: 0, name: '도', full: '도', hex: '#E86A5E', midi: 60 },
  { pitch: 1, name: '레', full: '레', hex: '#F29B4B', midi: 62 },
  { pitch: 2, name: '미', full: '미', hex: '#F0C84B', midi: 64 },
  { pitch: 3, name: '파', full: '파', hex: '#7FBF7A', midi: 65 },
  { pitch: 4, name: '솔', full: '솔', hex: '#5BB6D6', midi: 67 },
  { pitch: 5, name: '라', full: '라', hex: '#6C7FD8', midi: 69 },
  { pitch: 6, name: '시', full: '시', hex: '#A47BD6', midi: 71 },
  { pitch: 7, name: '도', full: '높은 도', hex: '#E88BB5', midi: 72 },
];
export const PITCH_BY_INDEX: Record<number, ComposerPitchDef> = Object.fromEntries(COMPOSER_PITCHES.map((p) => [p.pitch, p]));

export interface ComposerInstrumentDef {
  id: ComposerInstrumentId;
  name: string;
  /** 완성 이름용 짧은 말 */
  noun: string;
  hint: string;
  /** 악기 음역(반음) — 실로폰·오르골은 한 옥타브 높게 울린다 */
  transpose: number;
  iconKey: string;
}

export const COMPOSER_INSTRUMENTS: ComposerInstrumentDef[] = [
  { id: 'piano', name: '피아노', noun: '피아노', hint: '딩동댕 맑고 포근한 건반 소리', transpose: 0, iconKey: 'music' },
  { id: 'xylophone', name: '실로폰', noun: '실로폰', hint: '통통 튀는 나무 건반 소리', transpose: 12, iconKey: 'stars' },
  { id: 'musicbox', name: '오르골', noun: '오르골', hint: '반짝반짝 작은 음악 상자 소리', transpose: 12, iconKey: 'sparkle' },
  { id: 'guitar', name: '어쿠스틱 기타', noun: '기타', hint: '살랑살랑 따뜻한 나일론 줄 소리', transpose: 0, iconKey: 'heart' },
  // 라운드10-2차 — 활로 켜는 현악기
  { id: 'violin', name: '바이올린', noun: '바이올린', hint: '아름답게 떨리는 활 현악기 소리', transpose: 0, iconKey: 'music' },
];
export const INSTRUMENT_BY_ID: Record<string, ComposerInstrumentDef> = Object.fromEntries(COMPOSER_INSTRUMENTS.map((i) => [i.id, i]));

export interface ComposerMoodDef {
  id: ComposerMoodId;
  name: string;
  /** 완성 이름 앞에 붙는 말 */
  adjective: string;
  hint: string;
  /** 분당 비트 수 (느낌의 빠르기) */
  bpm: number;
  iconKey: string;
}

export const COMPOSER_MOODS: ComposerMoodDef[] = [
  { id: 'bright', name: '경쾌한', adjective: '신나는', hint: '통통 튀는 빠른 박자', bpm: 128, iconKey: 'sun' },
  { id: 'cozy', name: '포근한', adjective: '포근한', hint: '살랑살랑 느긋한 박자', bpm: 92, iconKey: 'heart' },
  { id: 'sparkly', name: '반짝이는', adjective: '반짝이는', hint: '별처럼 반짝반짝 박자', bpm: 112, iconKey: 'sparkle' },
];
export const MOOD_BY_ID: Record<string, ComposerMoodDef> = Object.fromEntries(COMPOSER_MOODS.map((m) => [m.id, m]));

export interface ComposerCoverDef {
  id: ComposerCoverId;
  name: string;
  hint: string;
}

export const COMPOSER_COVERS: ComposerCoverDef[] = [
  { id: 'record', name: '레코드판', hint: '동글동글 판을 돌려 듣는 레코드 표지', },
  { id: 'sheet', name: '악보', hint: '꽃무늬 액자에 담긴 악보 표지' },
  { id: 'starlight', name: '별빛 무대', hint: '별이 쏟아지는 쪽빛 무대 표지' },
  // 라운드10-2차 — 새 표지 2종
  { id: 'garden', name: '해님 정원', hint: '햇살 가득한 초록 정원에 음표가 피어나는 표지' },
  { id: 'rainbow', name: '무지개', hint: '파스텔 무지개가 둥글게 감싸는 표지' },
];
export const COVER_BY_ID: Record<string, ComposerCoverDef> = Object.fromEntries(COMPOSER_COVERS.map((c) => [c.id, c]));

export interface ComposerSealDef {
  id: ComposerSealId;
  name: string;
  hex: string;
  glyph: string;
}

export const COMPOSER_SEALS: ComposerSealDef[] = [
  { id: 'star', name: '별 도장', hex: '#E8B84C', glyph: '★' },
  { id: 'heart', name: '하트 도장', hex: '#E8757F', glyph: '♥' },
  { id: 'note', name: '음표 도장', hex: '#8E7BD6', glyph: '♪' },
  { id: 'moon', name: '달 도장', hex: '#6C7FD8', glyph: '☾' },
];
export const SEAL_BY_ID: Record<string, ComposerSealDef> = Object.fromEntries(COMPOSER_SEALS.map((s) => [s.id, s]));

export interface ComposerStickerDef {
  id: ComposerStickerId;
  name: string;
  glyph: string;
  hex: string;
}

export const COMPOSER_STICKERS: ComposerStickerDef[] = [
  { id: 'none', name: '없음', glyph: '', hex: '#B8ADA3' },
  { id: 'note', name: '음표', glyph: '♪', hex: '#8E7BD6' },
  { id: 'notes', name: '쌍음표', glyph: '♫', hex: '#5BB6D6' },
  { id: 'star', name: '별', glyph: '★', hex: '#E8B84C' },
  { id: 'heart', name: '하트', glyph: '♥', hex: '#E8757F' },
  { id: 'sparkle', name: '반짝', glyph: '✦', hex: '#F0C84B' },
  { id: 'moon', name: '달', glyph: '☾', hex: '#6C7FD8' },
  // 라운드10-2차 — 새 스티커 2종
  { id: 'cloud', name: '구름', glyph: '☁', hex: '#8FB8D8' },
  { id: 'flower', name: '꽃', glyph: '✿', hex: '#E88BB5' },
];
export const STICKER_BY_ID: Record<string, ComposerStickerDef> = Object.fromEntries(COMPOSER_STICKERS.map((s) => [s.id, s]));

export const COMPOSER_LIMITS = {
  beats: COMPOSER_BEATS,
  /** 전체 음표 상한 = 12박 × 화음 최대 3개 */
  notes: COMPOSER_BEATS * 3,
  /** 한 세로줄(박자)에 동시에 놓을 수 있는 음표(화음) 수 */
  chordMax: 3,
} as const;

export function emptyComposerPayload(): ComposerWorkPayload {
  return {
    kind: 'composer',
    instrument: 'piano',
    mood: 'cozy',
    notes: [],
    cover: 'record',
    sticker: 'none',
    seal: null,
    sealColor: SEAL_BY_ID.star.hex,
  };
}

/** 저장·가져오기·불러오기 공통 — 이상한 값은 기본값으로 정리한다 */
export function sanitizeComposerPayload(p: Partial<ComposerWorkPayload> | null | undefined): ComposerWorkPayload {
  const instrument: ComposerInstrumentId =
    p && typeof p.instrument === 'string' && p.instrument in INSTRUMENT_BY_ID ? (p.instrument as ComposerInstrumentId) : 'piano';
  const mood: ComposerMoodId = p && typeof p.mood === 'string' && p.mood in MOOD_BY_ID ? (p.mood as ComposerMoodId) : 'cozy';
  const rawNotes = Array.isArray(p?.notes) ? p!.notes : [];
  // 라운드10-2차: 같은 beat 에 여러 음을 화음으로 둘 수 있다 — (beat,pitch) 중복만 버리고, beat 마다 chordMax 개까지
  const seen = new Set<string>();
  const perBeat = new Map<number, number>();
  const out: ComposerNote[] = [];
  for (const n of rawNotes) {
    if (!n || typeof n !== 'object') continue;
    const beat = Math.floor(Number((n as ComposerNote).beat));
    const pitch = Math.floor(Number((n as ComposerNote).pitch));
    if (!Number.isFinite(beat) || !Number.isFinite(pitch)) continue;
    if (beat < 0 || beat >= COMPOSER_BEATS || pitch < 0 || pitch >= COMPOSER_PITCH_COUNT) continue;
    const key = `${beat}:${pitch}`;
    if (seen.has(key)) continue;
    const cnt = perBeat.get(beat) ?? 0;
    if (cnt >= COMPOSER_LIMITS.chordMax) continue;
    seen.add(key);
    perBeat.set(beat, cnt + 1);
    out.push({ beat, pitch });
  }
  const notes = out.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch).slice(0, COMPOSER_LIMITS.notes);
  const cover: ComposerCoverId = p && typeof p.cover === 'string' && p.cover in COVER_BY_ID ? (p.cover as ComposerCoverId) : 'record';
  const sticker: ComposerStickerId =
    p && typeof p.sticker === 'string' && p.sticker in STICKER_BY_ID ? (p.sticker as ComposerStickerId) : 'none';
  const seal: ComposerSealId | null = p && typeof p.seal === 'string' && p.seal in SEAL_BY_ID ? (p.seal as ComposerSealId) : null;
  const sealColor =
    p && typeof p.sealColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.sealColor)
      ? p.sealColor
      : seal
        ? SEAL_BY_ID[seal].hex
        : undefined;
  // 스티커 자리(표지 안 정규화 0~1) — 없으면 기본 자리(오른쪽 위)
  let stickerPos: { x: number; y: number } | undefined;
  const sp = (p as { stickerPos?: unknown } | null | undefined)?.stickerPos as { x?: unknown; y?: unknown } | undefined;
  if (sp && typeof sp === 'object' && Number.isFinite(Number(sp.x)) && Number.isFinite(Number(sp.y))) {
    stickerPos = { x: Math.max(0.08, Math.min(0.92, Number(sp.x))), y: Math.max(0.08, Math.min(0.92, Number(sp.y))) };
  }
  return {
    kind: 'composer',
    instrument,
    mood,
    notes,
    cover,
    sticker,
    ...(stickerPos ? { stickerPos } : {}),
    seal,
    ...(sealColor ? { sealColor } : {}),
  };
}

/** beat 칸에 놓인 음표들 (화음이면 2~3개) */
export function notesAtBeat(notes: ComposerNote[], beat: number): ComposerNote[] {
  return notes.filter((n) => n.beat === beat).sort((a, b) => a.pitch - b.pitch);
}

/** beat 칸에 놓인 음표 (없으면 null — 첫 번째 음) */
export function noteAtBeat(notes: ComposerNote[], beat: number): ComposerNote | null {
  return notesAtBeat(notes, beat)[0] ?? null;
}

/** 한 박자에 2개 이상 음표가 겹쳐 있는지 (화음) */
export function hasChord(notes: ComposerNote[]): boolean {
  const cnt = new Map<number, number>();
  for (const n of notes) {
    const c = (cnt.get(n.beat) ?? 0) + 1;
    cnt.set(n.beat, c);
    if (c >= 2) return true;
  }
  return false;
}

/** 화음이 된 박자(beat) 번호 목록 */
export function chordBeats(notes: ComposerNote[]): number[] {
  const cnt = new Map<number, number>();
  for (const n of notes) cnt.set(n.beat, (cnt.get(n.beat) ?? 0) + 1);
  return Array.from(cnt.entries())
    .filter(([, c]) => c >= 2)
    .map(([b]) => b)
    .sort((a, b) => a - b);
}

/**
 * beat 칸을 톡톡 — 라운드10-2차 화음 지원:
 *  · 그 칸에 같은 음이 있으면 떼고 (placed=false)
 *  · 없으면 이 칸의 화음에 더한다 (같은 세로줄에 2~3개 → 화음, placed=true)
 *  · 이 칸이 이미 chordMax 개로 가득 차면 가장 낮은 음을 새 음으로 바꾼다 (replaced=true)
 */
export function toggleNoteAt(notes: ComposerNote[], beat: number, pitch: number): { notes: ComposerNote[]; placed: boolean; replaced: boolean; full?: boolean } {
  const at = notes.filter((n) => n.beat === beat);
  if (at.some((n) => n.pitch === pitch)) {
    return {
      notes: notes.filter((n) => !(n.beat === beat && n.pitch === pitch)).sort((a, b) => a.beat - b.beat || a.pitch - b.pitch),
      placed: false,
      replaced: false,
    };
  }
  if (at.length >= COMPOSER_LIMITS.chordMax) {
    const victim = [...at].sort((a, b) => a.pitch - b.pitch)[0];
    const next = notes.filter((n) => n !== victim);
    next.push({ beat, pitch });
    next.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
    return { notes: next.slice(-COMPOSER_LIMITS.notes), placed: true, replaced: true, full: true };
  }
  const next = [...notes.map((n) => ({ ...n })), { beat, pitch }];
  next.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
  return { notes: next.slice(-COMPOSER_LIMITS.notes), placed: true, replaced: false };
}

export function composerNoteCount(payload: ComposerWorkPayload): number {
  return payload.notes.length;
}

export function composerPitchesUsed(payload: ComposerWorkPayload): number[] {
  return Array.from(new Set(payload.notes.map((n) => n.pitch))).sort((a, b) => a - b);
}

export function composerHasPitch(payload: ComposerWorkPayload, pitch: number): boolean {
  return payload.notes.some((n) => n.pitch === pitch);
}

/** 가장 많이 쓴(없으면 가장 높은) 음 — 기억 카드 대표 색 */
export function dominantComposerPitch(payload: ComposerWorkPayload): number | null {
  if (payload.notes.length === 0) return null;
  const counts = new Map<number, number>();
  for (const n of payload.notes) counts.set(n.pitch, (counts.get(n.pitch) ?? 0) + 1);
  let best = -1;
  let bestN = 0;
  for (let p = 0; p < COMPOSER_PITCH_COUNT; p++) {
    const c = counts.get(p) ?? 0;
    if (c > bestN) {
      bestN = c;
      best = p;
    }
  }
  return best >= 0 ? best : null;
}

/** 작품에 쓴 음표 색 (최대 3개, 많이 쓴 순) */
export function composerNoteColors(payload: ComposerWorkPayload): string[] {
  const counts = new Map<number, number>();
  for (const n of payload.notes) counts.set(n.pitch, (counts.get(n.pitch) ?? 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 3)
    .map(([p]) => PITCH_BY_INDEX[p]?.hex)
    .filter((c): c is string => !!c);
}

/** 기억 카드용 — 많이 쓴 음계 번호(문자열) 최대 max 개 */
export function composerTopPitchIds(payload: ComposerWorkPayload, max = 3): string[] {
  const counts = new Map<number, number>();
  for (const n of payload.notes) counts.set(n.pitch, (counts.get(n.pitch) ?? 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, max)
    .map(([p]) => String(p));
}

/** 음표 하나의 MIDI 번호 — 도(C4=60) + 악기 음역 */
export function composerMidiOf(instrument: ComposerInstrumentId, pitch: number): number {
  const def = PITCH_BY_INDEX[Math.max(0, Math.min(COMPOSER_PITCH_COUNT - 1, pitch))];
  const inst = INSTRUMENT_BY_ID[instrument] ?? COMPOSER_INSTRUMENTS[0];
  return (def?.midi ?? 60) + inst.transpose;
}

export function composerFreqOf(instrument: ComposerInstrumentId, pitch: number): number {
  return 440 * Math.pow(2, (composerMidiOf(instrument, pitch) - 69) / 12);
}

/** 한 박자 길이(ms) — 분위기 BPM */
export function composerBeatMs(mood: ComposerMoodId): number {
  const def = MOOD_BY_ID[mood] ?? COMPOSER_MOODS[1];
  return 60000 / def.bpm;
}

/** 연주할 길이(박) — 마지막 음표 다음 박까지 (음표가 없으면 0) */
export function composerMelodyBeats(payload: ComposerWorkPayload): number {
  if (payload.notes.length === 0) return 0;
  const last = Math.max(...payload.notes.map((n) => n.beat));
  return Math.min(COMPOSER_BEATS, last + 1);
}

/** 미리 듣기 전체 길이(ms) */
export function composerMelodyDurationMs(payload: ComposerWorkPayload): number {
  const beats = composerMelodyBeats(payload);
  return Math.round(beats * composerBeatMs(payload.mood) + 420);
}

/** [빠른 완성]·조건 채우기용 기본 멜로디 3종 (음이 비지 않고 리듬이 자연스러운 8~11개) */
const MOOD_PRESETS: Record<ComposerMoodId, ComposerNote[]> = {
  bright: [
    { beat: 0, pitch: 0 },
    { beat: 1, pitch: 1 },
    { beat: 2, pitch: 2 },
    { beat: 3, pitch: 4 },
    { beat: 4, pitch: 2 },
    { beat: 5, pitch: 1 },
    { beat: 6, pitch: 0 },
    { beat: 7, pitch: 4 },
    { beat: 8, pitch: 2 },
    { beat: 9, pitch: 4 },
    { beat: 10, pitch: 7 },
    { beat: 11, pitch: 7 },
  ],
  cozy: [
    { beat: 0, pitch: 4 },
    { beat: 1, pitch: 4 },
    { beat: 2, pitch: 2 },
    { beat: 3, pitch: 1 },
    { beat: 4, pitch: 0 },
    { beat: 5, pitch: 2 },
    { beat: 6, pitch: 1 },
    { beat: 7, pitch: 0 },
    { beat: 8, pitch: 4 },
    { beat: 9, pitch: 2 },
    { beat: 10, pitch: 1 },
    { beat: 11, pitch: 0 },
  ],
  sparkly: [
    { beat: 0, pitch: 7 },
    { beat: 1, pitch: 4 },
    { beat: 2, pitch: 2 },
    { beat: 3, pitch: 4 },
    { beat: 4, pitch: 7 },
    { beat: 5, pitch: 6 },
    { beat: 6, pitch: 4 },
    { beat: 7, pitch: 2 },
    { beat: 8, pitch: 4 },
    { beat: 9, pitch: 7 },
    { beat: 10, pitch: 6 },
    { beat: 11, pitch: 7 },
  ],
};
export function presetMelodyFor(mood: ComposerMoodId): ComposerNote[] {
  return (MOOD_PRESETS[mood] ?? MOOD_PRESETS.cozy).map((n) => ({ ...n }));
}

/**
 * v2.1 — 주문 조건과 겹치지 않는 1단계 기본값.
 * 기본 피아노·포근한 분위기·레코드판 표지가 주문 조건과 우연히 같으면 1단계에 들어가자마자
 * 체크리스트가 미리 체크되어 보인다. 조건과 같은 기본값만 다른 값으로 비켜, 아이가 직접 골라야 체크되게 한다.
 */
export function defaultComposerStart(conditions: ReadonlyArray<MissionCondition>): {
  instrument: ComposerInstrumentId;
  mood: ComposerMoodId;
  cover: ComposerCoverId;
  sticker: ComposerStickerId;
} {
  const want = (key: string): string | undefined => {
    for (const c of conditions) {
      if (c.key === key) return String(c.value);
      if (c.key.startsWith(`${key}:`)) return c.key.slice(key.length + 1);
    }
    return undefined;
  };
  const pickAvoid = <T extends string>(list: readonly T[], preferred: T, avoid?: string): T => {
    if (avoid === undefined || String(preferred) !== avoid) return preferred;
    return list.find((x) => String(x) !== avoid) ?? preferred;
  };
  return {
    instrument: pickAvoid(COMPOSER_INSTRUMENTS.map((i) => i.id), 'piano', want('instrument')),
    mood: pickAvoid(COMPOSER_MOODS.map((m) => m.id), 'cozy', want('mood')),
    cover: pickAvoid(COMPOSER_COVERS.map((c) => c.id), 'record', want('cover')),
    sticker: pickAvoid(['none', ...COMPOSER_STICKERS.map((st) => st.id)] as const, 'none', want('sticker')) as ComposerStickerId,
  };
}

export function suggestComposerTitle(payload: ComposerWorkPayload): string {
  const inst = INSTRUMENT_BY_ID[payload.instrument] ?? COMPOSER_INSTRUMENTS[0];
  const mood = MOOD_BY_ID[payload.mood] ?? COMPOSER_MOODS[1];
  let title = `${mood.adjective} ${inst.noun} 멜로디`;
  if (title.length > 16) title = title.slice(0, 16);
  return title;
}

// ──────────────────────────────────────────────────────────
// 주문 조건 판정
// ──────────────────────────────────────────────────────────

export function isComposerConditionKeyValid(key: string): boolean {
  if (key === 'instrument' || key === 'mood' || key === 'pitch' || key === 'count' || key === 'cover' || key === 'sticker' || key === 'seal' || key === 'chord') return true;
  if (key.startsWith('instrument:')) return key.slice('instrument:'.length) in INSTRUMENT_BY_ID;
  if (key.startsWith('mood:')) return key.slice('mood:'.length) in MOOD_BY_ID;
  if (key.startsWith('pitch:')) {
    const n = Number(key.slice('pitch:'.length));
    return Number.isInteger(n) && n >= 0 && n < COMPOSER_PITCH_COUNT;
  }
  if (key.startsWith('cover:')) return key.slice('cover:'.length) in COVER_BY_ID;
  if (key.startsWith('sticker:')) return key.slice('sticker:'.length) in STICKER_BY_ID;
  if (key.startsWith('seal:')) return key.slice('seal:'.length) in SEAL_BY_ID;
  return false;
}

export function validateComposerConditions(conditions: MissionCondition[]): boolean {
  if (conditions.length < 1 || conditions.length > 2) return false;
  for (const c of conditions) {
    if (!isComposerConditionKeyValid(c.key)) return false;
    if (c.key === 'instrument' && !(String(c.value) in INSTRUMENT_BY_ID)) return false;
    if (c.key === 'mood' && !(String(c.value) in MOOD_BY_ID)) return false;
    if (c.key === 'pitch') {
      const n = Number(c.value);
      if (!Number.isInteger(n) || n < 0 || n >= COMPOSER_PITCH_COUNT) return false;
    }
    if (c.key === 'count') {
      const n = Number(c.value);
      if (!Number.isFinite(n) || n < 1 || n > COMPOSER_LIMITS.notes) return false;
    }
    if (c.key === 'cover' && !(String(c.value) in COVER_BY_ID)) return false;
    if (c.key === 'sticker' && !(String(c.value) in STICKER_BY_ID)) return false;
    if (c.key === 'seal' && !(String(c.value) in SEAL_BY_ID)) return false;
  }
  return true;
}

export function evaluateComposerCondition(condition: MissionCondition, payload: ComposerWorkPayload): boolean {
  const key = condition.key;
  const val = String(condition.value);
  if (key === 'instrument') return payload.instrument === val;
  if (key.startsWith('instrument:')) return payload.instrument === key.slice('instrument:'.length);
  if (key === 'mood') return payload.mood === val;
  if (key.startsWith('mood:')) return payload.mood === key.slice('mood:'.length);
  if (key === 'pitch') return composerHasPitch(payload, Number(val));
  if (key.startsWith('pitch:')) return composerHasPitch(payload, Number(key.slice('pitch:'.length)));
  if (key === 'count') return payload.notes.length >= Number(val);
  if (key === 'chord') return val === 'false' ? !hasChord(payload.notes) : hasChord(payload.notes);
  if (key === 'cover') return payload.cover === val;
  if (key.startsWith('cover:')) return payload.cover === key.slice('cover:'.length);
  if (key === 'sticker') return payload.sticker === val;
  if (key.startsWith('sticker:')) return payload.sticker === key.slice('sticker:'.length);
  if (key === 'seal') return payload.seal === val;
  if (key.startsWith('seal:')) return payload.seal === key.slice('seal:'.length);
  return false;
}

export function evaluateComposerOrder(conditions: MissionCondition[], payload: ComposerWorkPayload): OrderCheck[] {
  return conditions.map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    hint: c.hint,
    met: evaluateComposerCondition(c, payload),
  }));
}

/**
 * '빠른 완성' — 주문 조건을 한 번에 채운다 (화면의 빠른 완성 버튼·테스트 공용).
 *  조건에 맞는 악기·분위기·표지·스티커·도장을 고르고, 조건만큼 음표를 프리셋 멜로디로 채운 뒤
 *  필요한 음(pitch)이 없으면 빈 칸에 더하거나 다른 음표 하나를 바꿔 넣는다.
 */
export function completeComposerConditions(payload: ComposerWorkPayload, conditions: MissionCondition[]): ComposerWorkPayload {
  let instrument = payload.instrument;
  let mood = payload.mood;
  let cover = payload.cover;
  let sticker = payload.sticker;
  let seal = payload.seal;
  let sealColor = payload.sealColor;
  let notes = payload.notes.map((n) => ({ ...n }));
  const asPayload = (): ComposerWorkPayload => sanitizeComposerPayload({ kind: 'composer', instrument, mood, notes, cover, sticker, seal, sealColor });
  const beatCount = (b: number) => notes.filter((x) => x.beat === b).length;

  for (const c of conditions) {
    if (evaluateComposerCondition(c, asPayload())) continue;
    const key = c.key;
    const val = String(c.value);
    if (key === 'instrument' && val in INSTRUMENT_BY_ID) instrument = val as ComposerInstrumentId;
    else if (key.startsWith('instrument:') && key.slice(11) in INSTRUMENT_BY_ID) instrument = key.slice(11) as ComposerInstrumentId;
    else if (key === 'mood' && val in MOOD_BY_ID) mood = val as ComposerMoodId;
    else if (key.startsWith('mood:') && key.slice(5) in MOOD_BY_ID) mood = key.slice(5) as ComposerMoodId;
    else if (key === 'cover' && val in COVER_BY_ID) cover = val as ComposerCoverId;
    else if (key.startsWith('cover:') && key.slice(6) in COVER_BY_ID) cover = key.slice(6) as ComposerCoverId;
    else if (key === 'sticker' && val in STICKER_BY_ID) sticker = val as ComposerStickerId;
    else if (key.startsWith('sticker:') && key.slice(8) in STICKER_BY_ID) sticker = key.slice(8) as ComposerStickerId;
    else if (key === 'seal' && val in SEAL_BY_ID) seal = val as ComposerSealId;
    else if (key.startsWith('seal:') && key.slice(5) in SEAL_BY_ID) seal = key.slice(5) as ComposerSealId;
    else if (key === 'seal' || key.startsWith('seal:')) seal = seal ?? 'star';
  }
  if (seal) sealColor = SEAL_BY_ID[seal].hex;

  // 음표 조건(개수·음·화음) 채우기 — 프리셋 멜로디를 바탕으로
  const needCount = Math.max(
    0,
    ...conditions.filter((c) => c.key === 'count').map((c) => Number(c.value) || 0),
  );
  const needPitches = conditions
    .filter((c) => c.key === 'pitch' || c.key.startsWith('pitch:'))
    .map((c) => (c.key === 'pitch' ? Number(c.value) : Number(c.key.slice('pitch:'.length))))
    .filter((n) => Number.isInteger(n) && n >= 0 && n < COMPOSER_PITCH_COUNT);
  const needChord = conditions.some((c) => c.key === 'chord' && String(c.value) !== 'false');
  const hasNoteCondition = needCount > 0 || needPitches.length > 0 || needChord;

  if (notes.length === 0 || hasNoteCondition) {
    const preset = presetMelodyFor(mood);
    if (notes.length === 0) notes = preset.map((n) => ({ ...n }));
    if (needCount > notes.length) {
      // 화음으로 한 박자에 최대 chordMax 개까지 더 채운다 — 프리셋 음표가 없는 박자부터
      const tryAdd = (b: number, p: number) => {
        if (beatCount(b) >= COMPOSER_LIMITS.chordMax) return false;
        if (notes.some((x) => x.beat === b && x.pitch === p)) return false;
        notes.push({ beat: b, pitch: p });
        return true;
      };
      for (const n of preset) {
        if (notes.length >= needCount) break;
        for (let b = 0; b < COMPOSER_BEATS && notes.length < needCount; b++) tryAdd(b, n.pitch);
      }
      // 그래도 모자라면 같은 박자에 높은 도 화음을 더한다
      for (let b = 0; b < COMPOSER_BEATS && notes.length < needCount; b++) {
        for (const p of [7, 4, 0]) if (notes.length < needCount) tryAdd(b, p);
      }
    }
    for (const p of needPitches) {
      if (notes.some((n) => n.pitch === p)) continue;
      // 1) 빈 박자 또는 화음 자리가 있는 박자에 더하기
      let added = false;
      for (let b = 0; b < COMPOSER_BEATS && !added; b++) {
        if (beatCount(b) < COMPOSER_LIMITS.chordMax && !notes.some((x) => x.beat === b && x.pitch === p)) {
          notes.push({ beat: b, pitch: p });
          added = true;
        }
      }
      if (added) continue;
      // 2) 모든 박자가 가득 차면 필수 음이 아닌 음표 하나를 바꾼다 (뒤쪽 박자부터)
      const protect = new Set(needPitches.filter((q) => q !== p && notes.some((n) => n.pitch === q)));
      const candidates = [...notes].sort((a, b) => b.beat - a.beat || a.pitch - b.pitch);
      const victim = candidates.find((n) => !protect.has(n.pitch)) ?? candidates[0];
      if (victim) victim.pitch = p;
    }
    if (needChord) {
      // 화음이 아직 없다면 — 첫 박자에 다른 음을 하나 더해 2음 화음으로
      if (!hasChord(notes)) {
        const firstBeat = notes.length > 0 ? [...notes].sort((a, b) => a.beat - b.beat)[0].beat : 0;
        if (notes.length === 0) notes.push({ beat: 0, pitch: 0 });
        const taken = new Set(notes.filter((x) => x.beat === firstBeat).map((x) => x.pitch));
        const partner = [4, 2, 7, 0, 5, 1, 3, 6].find((p) => !taken.has(p)) ?? 4;
        if (beatCount(firstBeat) < COMPOSER_LIMITS.chordMax) notes.push({ beat: firstBeat, pitch: partner });
      }
    }
  }
  // 조건과 상관없이 빠른 완성은 최소한 멜로디가 있게 한다
  if (notes.length === 0) notes = presetMelodyFor(mood).slice(0, 8).map((n) => ({ ...n }));
  return sanitizeComposerPayload({ kind: 'composer', instrument, mood, notes, cover, sticker, seal, sealColor });
}

export interface ComposerOrderTemplate {
  templateId: string;
  title: string;
  icon: string;
  fromName: string;
  type: MissionType;
  conditions: MissionCondition[];
  reward: { coins: number; xp: number };
}

export const FIRST_COMPOSER_ORDER: ComposerOrderTemplate = {
  templateId: 'composer-first',
  title: '반짝이는 첫 멜로디',
  icon: '🎼',
  fromName: '미나',
  type: 'normal',
  conditions: [
    { key: 'mood', label: '반짝이는 분위기 고르기', icon: '✨', value: 'sparkly', hint: '1단계에서 반짝이는 분위기를 골라요' },
    { key: 'count', label: '음표 4개 이상 넣기', icon: '🎵', value: 4, hint: '2단계 그리드에 음표를 4개 이상 톡톡 찍어요' },
  ],
  reward: { coins: 35, xp: 20 },
};

export const COMPOSER_ORDER_POOL: ComposerOrderTemplate[] = [
  {
    templateId: 'composer-piano-high',
    title: '높은 도가 반짝이는 피아노 곡',
    icon: '🎹',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'instrument', label: '피아노 고르기', icon: '🎹', value: 'piano', hint: '1단계에서 피아노를 골라요' },
      { key: 'pitch', label: '높은 도 음표 넣기', icon: '🎵', value: 7, hint: '2단계에서 분홍빛 높은 도 칸에 음표를 찍어요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'composer-xylo-bright',
    title: '통통 튀는 실로폰 행진곡',
    icon: '🥁',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'instrument', label: '실로폰 고르기', icon: '🥁', value: 'xylophone', hint: '1단계에서 실로폰을 골라요' },
      { key: 'mood', label: '경쾌한 분위기 고르기', icon: '☀️', value: 'bright', hint: '1단계에서 경쾌한 분위기를 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'composer-musicbox-cozy',
    title: '포근한 오르골 자장가',
    icon: '🎁',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'instrument', label: '오르골 고르기', icon: '🎁', value: 'musicbox', hint: '1단계에서 오르골을 골라요' },
      { key: 'mood', label: '포근한 분위기 고르기', icon: '💗', value: 'cozy', hint: '1단계에서 포근한 분위기를 골라요' },
    ],
    reward: { coins: 32, xp: 16 },
  },
  {
    templateId: 'composer-guitar-six',
    title: '기타로 연주하는 여섯 음 멜로디',
    icon: '🎸',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'instrument', label: '어쿠스틱 기타 고르기', icon: '🎸', value: 'guitar', hint: '1단계에서 어쿠스틱 기타를 골라요' },
      { key: 'count', label: '음표 6개 이상 넣기', icon: '🎵', value: 6, hint: '2단계 그리드에 음표를 6개 이상 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'composer-record-cover',
    title: '레코드판 표지 싱글 앨범',
    icon: '💿',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '레코드판 표지 고르기', icon: '💿', value: 'record', hint: '3단계에서 레코드판 표지를 골라요' },
      { key: 'count', label: '음표 4개 이상 넣기', icon: '🎵', value: 4, hint: '2단계 그리드에 음표를 4개 이상 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'composer-sheet-do',
    title: '도 음으로 시작하는 악보',
    icon: '📜',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '악보 표지 고르기', icon: '📜', value: 'sheet', hint: '3단계에서 악보 표지를 골라요' },
      { key: 'pitch', label: '도 음표 넣기', icon: '🎵', value: 0, hint: '2단계에서 빨간 도 칸에 음표를 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'composer-starlight-star',
    title: '별빛 무대 앨범',
    icon: '🌌',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '별빛 무대 표지 고르기', icon: '🌌', value: 'starlight', hint: '3단계에서 별빛 무대 표지를 골라요' },
      { key: 'seal', label: '별 도장 찍기', icon: '⭐', value: 'star', hint: '3단계에서 별 도장을 찍어요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
  {
    templateId: 'composer-heart-sticker',
    title: '하트 스티커 반짝이는 곡',
    icon: '💝',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'sticker', label: '하트 스티커 붙이기', icon: '💝', value: 'heart', hint: '3단계에서 하트 스티커를 골라요' },
      { key: 'mood', label: '반짝이는 분위기 고르기', icon: '✨', value: 'sparkly', hint: '1단계에서 반짝이는 분위기를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  // 라운드10-2차 — 바이올린 · 화음 · 새 표지/스티커 주문
  {
    templateId: 'composer-violin-cozy',
    title: '바이올린 달빛 자장가',
    icon: '🎻',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'instrument', label: '바이올린 고르기', icon: '🎻', value: 'violin', hint: '1단계에서 바이올린을 골라요' },
      { key: 'mood', label: '포근한 분위기 고르기', icon: '💗', value: 'cozy', hint: '1단계에서 포근한 분위기를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'composer-chord-bright',
    title: '두 음이 함께 울리는 화음 곡',
    icon: '🎶',
    fromName: '미나',
    type: 'normal',
    conditions: [
      { key: 'chord', label: '화음 넣기 (한 칸에 음표 2개)', icon: '🎶', value: true, hint: '2단계에서 같은 세로줄에 다른 음을 하나 더 찍어요' },
      { key: 'count', label: '음표 6개 이상 넣기', icon: '🎵', value: 6, hint: '2단계 그리드에 음표를 6개 이상 찍어요' },
    ],
    reward: { coins: 36, xp: 18 },
  },
  {
    templateId: 'composer-garden-cover',
    title: '해님 정원 표지 앨범',
    icon: '🌻',
    fromName: '꽃님이',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '해님 정원 표지 고르기', icon: '🌻', value: 'garden', hint: '3단계에서 해님 정원 표지를 골라요' },
      { key: 'count', label: '음표 4개 이상 넣기', icon: '🎵', value: 4, hint: '2단계 그리드에 음표를 4개 이상 찍어요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
  {
    templateId: 'composer-rainbow-flower',
    title: '무지개 표지 꽃 스티커 앨범',
    icon: '🌈',
    fromName: '토토',
    type: 'normal',
    conditions: [
      { key: 'cover', label: '무지개 표지 고르기', icon: '🌈', value: 'rainbow', hint: '3단계에서 무지개 표지를 골라요' },
      { key: 'sticker', label: '꽃 스티커 붙이기', icon: '✿', value: 'flower', hint: '3단계에서 꽃 스티커를 골라요' },
    ],
    reward: { coins: 34, xp: 18 },
  },
];
