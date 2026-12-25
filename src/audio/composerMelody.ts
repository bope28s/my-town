/**
 * v3 8단계 작곡가 — 저장된 멜로디(ComposerWorkPayload)를 Web Audio 로 실제 연주하는 도우미.
 *  · ComposerScreen 의 [▶ 내 곡 들어보기] · 그리드 톡톡
 *  · AlbumScreen 상세의 [▶ 곡 들어보기]
 *  · 마을 광장에 전시된 작품 탭(멜로디 살짝 울리기)
 * 가 모두 같은 계획(composerMelodyPlan)을 쓴다.
 */
import type { ComposerWorkPayload } from '../domain/types';
import { COMPOSER_BEATS, INSTRUMENT_BY_ID, composerBeatMs, composerMidiOf, sanitizeComposerPayload } from '../data/composer';
import { sound } from './sound';

export interface MelodyNotePlan {
  beat: number;
  pitch: number;
  midi: number;
  /** 연주 시작까지의 오프셋(ms) */
  timeMs: number;
  /** 오프셋(초, Web Audio 예약용) */
  when: number;
}

export interface MelodyPlan {
  payload: ComposerWorkPayload;
  beatMs: number;
  notes: MelodyNotePlan[];
  /** 전체 연주 길이(ms) — 마지막 음 + 여운 */
  durationMs: number;
}

/**
 * 멜로디 재생 계획.
 *  - maxNotes 를 주면 앞에서부터 그 수만큼만 (광장 '살짝 울리기'용)
 *  - atMs 만큼 늦게 시작하는 것처럼 계획 (화면의 재생 헤드와 맞출 때)
 */
export function composerMelodyPlan(
  raw: ComposerWorkPayload,
  opts: { maxNotes?: number; atMs?: number } = {},
): MelodyPlan {
  const payload = sanitizeComposerPayload(raw);
  const beatMs = composerBeatMs(payload.mood);
  const all = payload.notes.filter((n) => n.beat >= 0 && n.beat < COMPOSER_BEATS);
  const use = typeof opts.maxNotes === 'number' ? all.slice(0, Math.max(0, opts.maxNotes)) : all;
  const atMs = Math.max(0, opts.atMs ?? 0);
  const notes: MelodyNotePlan[] = use.map((n) => ({
    beat: n.beat,
    pitch: n.pitch,
    midi: composerMidiOf(payload.instrument, n.pitch),
    timeMs: n.beat * beatMs,
    when: Math.max(0, (n.beat * beatMs - atMs) / 1000),
  }));
  const lastBeat = use.length > 0 ? Math.max(...use.map((n) => n.beat)) + 1 : 0;
  const durationMs = use.length === 0 ? 0 : Math.max(250, Math.round(Math.max(0, lastBeat * beatMs - atMs) + 420));
  return { payload, beatMs, notes, durationMs };
}

export interface PlayComposerMelodyResult {
  durationMs: number;
  notes: number;
  /** 연주를 멈추고 예약된 UI 콜백을 모두 취소한다 */
  stop: () => void;
}

/**
 * 멜로디를 재생한다. onNote(beat) 콜백은 각 음표가 울리는 순간 불리고,
 * onEnd() 는 마지막 여운까지 끝났을 때 불린다.
 */
export function playComposerMelody(
  raw: ComposerWorkPayload,
  opts: { maxNotes?: number; gain?: number; onNote?: (beat: number, index: number) => void; onEnd?: () => void } = {},
): PlayComposerMelodyResult {
  const plan = composerMelodyPlan(raw, { maxNotes: opts.maxNotes });
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const t of timers) clearTimeout(t);
    timers.length = 0;
    sound.stopMelody();
  };
  if (plan.notes.length === 0) {
    opts.onEnd?.();
    return { durationMs: 0, notes: 0, stop };
  }
  const res = sound.playMelody({
    instrument: plan.payload.instrument,
    notes: plan.notes.map((n) => ({ midi: n.midi, when: n.when })),
    durationMs: plan.durationMs,
    gain: opts.gain ?? 1,
  });
  plan.notes.forEach((n, i) => {
    if (!opts.onNote) return;
    timers.push(
      setTimeout(() => {
        if (!stopped) opts.onNote?.(n.beat, i);
      }, n.timeMs),
    );
  });
  if (opts.onEnd) {
    timers.push(
      setTimeout(() => {
        if (!stopped) opts.onEnd?.();
      }, plan.durationMs),
    );
  }
  return { durationMs: res.durationMs, notes: res.notes, stop };
}

/** 악기 이름 한 글자 안내 (UI·토스트용) */
export function composerInstrumentName(payload: Pick<ComposerWorkPayload, 'instrument'>): string {
  return INSTRUMENT_BY_ID[payload.instrument]?.name ?? '피아노';
}
