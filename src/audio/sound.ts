/**
 * 나만의 마을 — Web Audio API 사운드 모듈 (외부 오디오 파일 없이 합성)
 *  · 버튼 터치, 가구 격자 스냅/배치, 코인 획득, 오븐 완료 알림, 작품 완성/승급 팡파레
 *  · 배경음(마을·실내·제빵) + 효과음 개별 볼륨 / 음소거
 *  · 모바일 브라우저 정책: 첫 사용자 조작(pointerdown/keydown) 때 AudioContext 활성화
 */

export type SfxName =
  | 'tap'
  | 'snap'
  | 'place'
  | 'remove'
  | 'softError'
  | 'coin'
  | 'unlock'
  | 'ovenStart'
  | 'ovenDone'
  | 'pop'
  | 'cream'
  | 'fanfare'
  | 'levelUp'
  | 'whoosh'
  | 'page'
  | 'select'
  // ── 2단계 직업 3종 효과음 ──
  | 'water'
  | 'snip'
  | 'bloom'
  | 'sparkle'
  | 'stetho'
  | 'heal'
  | 'brush'
  | 'stamp';

export type MusicTheme = 'village' | 'interior' | 'baker' | 'florist' | 'vet' | 'fashion' | 'artist' | 'farmer' | 'composer' | 'stargazer' | 'teacher' | 'hotelier' | 'title';

/** v3 8단계 작곡가 — Web Audio 로 합성하는 악기 5종 (라운드10-2차 바이올린 추가) */
export type MelodyInstrument = 'piano' | 'xylophone' | 'musicbox' | 'guitar' | 'violin';

export interface MelodyState {
  tapCount: number;
  playCount: number;
  lastInstrument: MelodyInstrument | null;
  lastMidi: number | null;
  lastNotes: number;
  lastDurationMs: number;
  playing: boolean;
  startedAt: number;
  stoppedAt: number;
}

interface ToneOpts {
  freq: number;
  type?: OscillatorType;
  dur?: number;
  gain?: number;
  attack?: number;
  slideTo?: number;
  when?: number;
  bus?: 'sfx' | 'music';
  pan?: number;
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** 음정(도레미파솔라시)을 MIDI 번호로: C4=60 */
const N = {
  C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, Bb5: 82, B5: 83,
  C6: 84, D6: 86, E6: 88, G6: 91, A6: 93,
  A2: 45, F2: 41, D2: 38, E2: 40, C2: 36, G2: 43, B2: 47,
};

interface MusicDef {
  bpm: number;
  steps: number[]; // 8분음표 기준 16스텝 (0 = 쉼표)
  chords: number[][]; // 4스텝마다 바뀌는 4개 코드 (패드)
  bass: number[];
  voice: 'musicbox' | 'soft';
  swing?: number;
}

const MUSIC: Record<MusicTheme, MusicDef> = {
  title: {
    bpm: 88,
    voice: 'musicbox',
    steps: [N.E5, N.G5, N.A5, 0, N.G5, N.E5, N.D5, 0, N.C5, N.D5, N.E5, N.G5, N.A5, 0, N.G5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
      [N.F3, N.A3, N.C4],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.C3, N.A2, N.F2, N.G2],
  },
  village: {
    bpm: 100,
    voice: 'musicbox',
    steps: [N.E5, N.G5, N.A5, N.G5, N.E5, N.D5, N.C5, N.D5, N.E5, N.G5, N.C6, N.A5, N.G5, N.E5, N.D5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
      [N.F3, N.A3, N.C4],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.C3, N.A2, N.F2, N.G2],
  },
  interior: {
    bpm: 86,
    voice: 'soft',
    steps: [N.A4, N.C5, N.F5, N.E5, N.D5, N.C5, N.A4, 0, N.Bb4, N.D5, N.F5, N.E5, N.D5, N.C5, 0, 0],
    chords: [
      [N.F3, N.A3, N.C4],
      [N.D3, N.F3, N.A3],
      [N.Bb4 - 24, N.D4, N.F4],
      [N.C4, N.E4, N.G4],
    ],
    bass: [N.F2, N.D2, N.D3 - 12 + 10, N.C3 - 12 + 10],
  },
  baker: {
    bpm: 112,
    voice: 'musicbox',
    steps: [N.G5, N.B5, N.D6, N.B5, N.G5, N.E5, N.D5, 0, N.G5, N.B5, N.D6, N.E6, N.D6, N.B5, N.A5, N.G5],
    chords: [
      [N.G3, N.B3, N.D4],
      [N.E3 + 12, N.G3 + 12, N.B3 + 12],
      [N.C4, N.E4, N.G4],
      [N.D4, N.F4 + 1, N.A4],
    ],
    bass: [N.G2, N.E2, N.C3, N.D3 - 12 + 12],
  },
  florist: {
    bpm: 96,
    voice: 'musicbox',
    steps: [N.C5, N.E5, N.G5, N.A5, N.G5, N.E5, N.D5, N.E5, N.C5, N.E5, N.G5, N.C6, N.A5, N.G5, N.E5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.F3, N.A3, N.C4],
      [N.G3, N.B3, N.D4],
      [N.A3, N.C4, N.E4],
    ],
    bass: [N.C3, N.F2, N.G2, N.A2],
  },
  vet: {
    bpm: 104,
    voice: 'soft',
    steps: [N.D5, N.F5, N.A5, N.G5, N.F5, N.E5, N.D5, 0, N.E5, N.G5, N.A5, N.C6, N.A5, N.G5, N.E5, 0],
    chords: [
      [N.D3, N.F3, N.A3],
      [N.Bb4 - 24, N.D4, N.F4],
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
    ],
    bass: [N.D2 + 12, N.Bb4 - 36, N.C3, N.A2],
  },
  fashion: {
    bpm: 108,
    voice: 'musicbox',
    steps: [N.E5, N.G5, N.B5, N.A5, N.G5, N.E5, N.D5, N.E5, N.G5, N.B5, N.E6, N.D6, N.B5, N.A5, N.G5, 0],
    chords: [
      [N.E4, N.G4, N.B4],
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
      [N.B3 + 12, N.D4 + 12, N.F4 + 12],
    ],
    bass: [N.E2, N.C3, N.A2, N.B2],
  },
  // v3 6단계 예술가(화실) — 사뿐사뿐 물감을 찍는 듯한 경쾌한 멜로디
  artist: {
    bpm: 100,
    voice: 'musicbox',
    steps: [N.F5, N.A5, N.C6, N.A5, N.G5, N.F5, N.D5, 0, N.G5, N.Bb5, N.D6, N.C6, N.A5, N.G5, N.F5, 0],
    chords: [
      [N.F3, N.A3, N.C4],
      [N.D3, N.F3, N.A3],
      [N.Bb4 - 24, N.D4, N.F4],
      [N.C4, N.E4, N.G4],
    ],
    bass: [N.F2, N.D2, N.D3 - 12 + 10, N.C3 - 12 + 10],
  },
  // v3 7단계 농부(햇살 농장) — 싱그럽게 통통 튀는 햇살 가득 텃밭 멜로디
  farmer: {
    bpm: 110,
    voice: 'musicbox',
    steps: [N.G5, N.A5, N.B5, N.D6, N.B5, N.A5, N.G5, 0, N.E5, N.G5, N.A5, N.B5, N.A5, N.G5, N.E5, 0],
    chords: [
      [N.G3, N.B3, N.D4],
      [N.C4, N.E4, N.G4],
      [N.D3, N.F4 + 1, N.A3 + 12],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.G2, N.C3, N.D3, N.G2],
  },
  // v3 8단계 작곡가(별빛 음악실) — 별처럼 반짝이는 오르골 왈츠 멜로디
  composer: {
    bpm: 104,
    voice: 'musicbox',
    steps: [N.C5, N.E5, N.G5, N.C6, N.B5, N.G5, N.E5, 0, N.A5, N.G5, N.F5, N.E5, N.D5, N.E5, N.C5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
      [N.F3, N.A3, N.C4],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.C3, N.A2, N.F2, N.G2],
  },
  // 신규 직업 ① 별지기(별빛 천문대) — 포근하고 신비로운 달빛 별자리 왈츠
  stargazer: {
    bpm: 92,
    voice: 'musicbox',
    steps: [N.D5, N.F5, N.A5, N.G5, N.F5, N.E5, N.D5, 0, N.E5, N.G5, N.B5, N.A5, N.G5, N.F5, N.E5, 0],
    chords: [
      [N.D3, N.F3, N.A3],
      [N.Bb4 - 24, N.D4, N.F4],
      [N.G3, N.B3, N.D4],
      [N.A3, N.C4, N.E4],
    ],
    bass: [N.D3, N.Bb4 - 36, N.G2, N.A2],
  },
  // 신규 직업 ② 교사(무지개 학교) — 3컷 동화처럼 통통 튀는 따뜻한 오르골 왈츠
  teacher: {
    bpm: 108,
    voice: 'musicbox',
    steps: [N.C5, N.D5, N.E5, N.G5, N.E5, N.D5, N.C5, 0, N.D5, N.E5, N.G5, N.A5, N.G5, N.E5, N.D5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.F3, N.A3, N.C4],
      [N.C4, N.E4, N.G4],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.C3, N.F2, N.C3, N.G2],
  },
  // 신규 직업 ③ 호텔리어(구름 호텔) — 포근한 객실처럼 잔잔한 오르골 자장가
  hotelier: {
    bpm: 92,
    voice: 'musicbox',
    steps: [N.G5, N.E5, N.C5, 0, N.D5, N.E5, N.G5, N.A5, N.G5, N.E5, N.D5, 0, N.C5, N.D5, N.E5, 0],
    chords: [
      [N.C4, N.E4, N.G4],
      [N.A3, N.C4, N.E4],
      [N.F3, N.A3, N.C4],
      [N.G3, N.B3, N.D4],
    ],
    bass: [N.C3, N.F2, N.A2, N.G2],
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  musicVolume = 0.55;
  sfxVolume = 0.8;
  muted = false;
  unlocked = false;
  sfxCount = 0;
  lastSfx: SfxName | null = null;
  sfxHistory: SfxName[] = [];
  musicTheme: MusicTheme | null = null;
  private desiredTheme: MusicTheme | null = null;
  /** v3 8단계 작곡가 — 음표 톡톡·내 곡 들어보기 상태 (검증·UI 표시용) */
  melodyState: MelodyState = {
    tapCount: 0,
    playCount: 0,
    lastInstrument: null,
    lastMidi: null,
    lastNotes: 0,
    lastDurationMs: 0,
    playing: false,
    startedAt: 0,
    stoppedAt: 0,
  };
  private melodyToken = 0;
  private melodyStopTimer: ReturnType<typeof setTimeout> | null = null;

  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private paused = false;

  /** 첫 사용자 조작에서 호출 — AudioContext를 만들고 재생 준비 */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.musicBus = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        this.musicBus.connect(this.master);
        this.sfxBus.connect(this.master);
        this.master.connect(this.ctx.destination);
        // 부드러운 소리용 노이즈 버퍼 1개
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.unlocked = true;
      if (this.desiredTheme) {
        const t = this.desiredTheme;
        this.desiredTheme = null;
        this.startMusic(t);
      }
    } catch {
      /* 오디오를 쓸 수 없는 환경에서도 게임은 정상 동작 */
    }
  }

  setVolumes(v: { musicVolume?: number; sfxVolume?: number; muted?: boolean }): void {
    if (typeof v.musicVolume === 'number') this.musicVolume = clamp01(v.musicVolume);
    if (typeof v.sfxVolume === 'number') this.sfxVolume = clamp01(v.sfxVolume);
    if (typeof v.muted === 'boolean') this.muted = v.muted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicBus || !this.sfxBus || !this.master) return;
    const t = this.ctx.currentTime;
    const m = this.muted ? 0 : this.musicVolume;
    const s = this.muted ? 0 : this.sfxVolume;
    this.musicBus.gain.setTargetAtTime(m * m * 0.42, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(s * 0.9, t, 0.02);
    this.master.gain.setTargetAtTime(0.9, t, 0.02);
  }

  private bus(name: 'sfx' | 'music'): GainNode | null {
    return name === 'music' ? this.musicBus : this.sfxBus;
  }

  private tone(o: ToneOpts): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + (o.when ?? 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    const dur = o.dur ?? 0.12;
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t0 + dur);
    const peak = o.gain ?? 0.2;
    const atk = o.attack ?? 0.008;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out: AudioNode = g;
    if (o.pan !== undefined && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.bus(o.bus ?? 'sfx') ?? c.destination);
    osc.connect(g);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(o: { dur: number; gain?: number; freq?: number; q?: number; type?: BiquadFilterType; when?: number; bus?: 'sfx' | 'music'; slideTo?: number }): void {
    if (!this.ctx || !this.noiseBuf) return;
    const c = this.ctx;
    const t0 = c.currentTime + (o.when ?? 0);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = c.createBiquadFilter();
    filt.type = o.type ?? 'bandpass';
    filt.frequency.setValueAtTime(o.freq ?? 1000, t0);
    if (o.slideTo) filt.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + o.dur);
    filt.Q.value = o.q ?? 0.9;
    const g = c.createGain();
    const peak = o.gain ?? 0.12;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.bus(o.bus ?? 'sfx') ?? c.destination);
    src.start(t0);
    src.stop(t0 + o.dur + 0.05);
  }

  /** 맑은 종소리 (배음 여러 개가 서로 다른 속도로 사라짐) */
  private bell(freq: number, when = 0, dur = 0.9, gain = 0.16, bus: 'sfx' | 'music' = 'sfx'): void {
    const partials: Array<[number, number, number]> = [
      [1, 1, 1],
      [2.01, 0.35, 0.7],
      [2.76, 0.22, 0.55],
      [5.4, 0.1, 0.35],
    ];
    for (const [ratio, amp, decay] of partials) {
      this.tone({ freq: freq * ratio, type: 'sine', dur: dur * decay, gain: gain * amp, attack: 0.004, when, bus });
    }
    this.tone({ freq: freq * 0.5, type: 'triangle', dur: dur * 0.5, gain: gain * 0.25, attack: 0.006, when, bus });
  }

  /**
   * v3 8단계 작곡가 — 악기별 음 하나를 Web Audio 로 합성한다.
   *  · piano: 삼각파 + 2·3배 배음, 부드러운 해머 어택
   *  · xylophone(마림바): 사인파 + 4배·9배 막대 배음의 짧은 통통 소리
   *  · musicbox(오르골): 사인파 + 비화성 배음의 긴 반짝 종소리
   *  · guitar: 삼각파 + 2배 배음 + 짧은 플럭 노이즈
   *  · violin(라운드10-2차): 톱니파 현 + 낮은 통과 필터 + 잔잔한 비브라토(활로 켜는 소리)
   */
  private synthNote(instrument: MelodyInstrument, midi: number, when = 0, dur = 0, gain = 1, bus: 'sfx' | 'music' = 'sfx'): void {
    const f = midi <= 0 ? 440 : 440 * Math.pow(2, (midi - 69) / 12);
    const g = Math.max(0.02, Math.min(1.5, gain));
    if (instrument === 'violin') {
      this.violinNote(f, when, dur || 0.9, g, bus);
    } else if (instrument === 'piano') {
      const d = dur || 0.62;
      this.tone({ freq: f, type: 'triangle', dur: d, gain: 0.2 * g, attack: 0.006, when, bus });
      this.tone({ freq: f * 2, type: 'sine', dur: d * 0.62, gain: 0.065 * g, attack: 0.004, when, bus });
      this.tone({ freq: f * 3.01, type: 'sine', dur: d * 0.3, gain: 0.022 * g, when, bus });
      this.noise({ dur: 0.022, gain: 0.022 * g, freq: 2200, type: 'bandpass', when, bus });
    } else if (instrument === 'xylophone') {
      const d = dur || 0.3;
      this.tone({ freq: f, type: 'sine', dur: d, gain: 0.27 * g, attack: 0.002, when, bus });
      this.tone({ freq: f * 3.93, type: 'sine', dur: d * 0.42, gain: 0.075 * g, when, bus });
      this.tone({ freq: f * 9.2, type: 'sine', dur: d * 0.16, gain: 0.022 * g, when, bus });
      this.noise({ dur: 0.02, gain: 0.02 * g, freq: 3600, type: 'bandpass', when, bus });
    } else if (instrument === 'musicbox') {
      const d = dur || 0.95;
      this.tone({ freq: f, type: 'sine', dur: d, gain: 0.17 * g, attack: 0.003, when, bus });
      this.tone({ freq: f * 2.01, type: 'sine', dur: d * 0.66, gain: 0.062 * g, when, bus });
      this.tone({ freq: f * 3.01, type: 'sine', dur: d * 0.4, gain: 0.024 * g, when, bus });
      this.tone({ freq: f * 5.4, type: 'sine', dur: d * 0.22, gain: 0.011 * g, when, bus });
      this.tone({ freq: f * 0.5, type: 'triangle', dur: d * 0.42, gain: 0.03 * g, when, bus });
    } else {
      // 어쿠스틱 기타 — 나일론 줄을 톡 뜯는 소리
      const d = dur || 0.6;
      this.tone({ freq: f, type: 'triangle', dur: d, gain: 0.21 * g, attack: 0.005, when, bus });
      this.tone({ freq: f * 2, type: 'sine', dur: d * 0.5, gain: 0.06 * g, when, bus });
      this.tone({ freq: f * 0.5, type: 'sine', dur: d * 0.7, gain: 0.05 * g, when, bus });
      this.noise({ dur: 0.03, gain: 0.045 * g, freq: 1700, type: 'bandpass', q: 1.4, when, bus });
    }
  }

  /**
   * 라운드10-2차 — 바이올린 음 하나: 활로 켜는 느린 어택, 톱니파 현을 낮은 통과 필터로 감싸고,
   * 5.4Hz 비브라토(LFO→detune)로 살짝 떨리는 현악기 소리를 만든다.
   */
  private violinNote(freq: number, when = 0, dur = 0.9, gain = 1, bus: 'sfx' | 'music' = 'sfx'): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + when;
    const d = Math.max(0.25, dur);
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(4600, Math.max(1300, freq * 4.2)), t0);
    filt.Q.value = 0.8;
    const g = c.createGain();
    const peak = 0.15 * gain;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.1, d * 0.35));
    g.gain.setValueAtTime(peak, t0 + d * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.4, t0);
    const lfoGain = c.createGain();
    lfoGain.gain.setValueAtTime(Math.min(16, Math.max(5, freq * 0.011)), t0);
    lfo.connect(lfoGain);
    const layers: Array<[OscillatorType, number, number]> = [
      ['sawtooth', 1, 1],
      ['triangle', 1, 0.55],
      ['sawtooth', 2.003, 0.16],
    ];
    for (const [type, mult, level] of layers) {
      const osc = c.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * mult, t0);
      lfoGain.connect(osc.detune);
      const og = c.createGain();
      og.gain.value = level;
      osc.connect(og);
      og.connect(filt);
      osc.start(t0);
      osc.stop(t0 + d + 0.06);
    }
    lfo.start(t0);
    lfo.stop(t0 + d + 0.06);
    filt.connect(g);
    g.connect(this.bus(bus) ?? c.destination);
    // 활이 현을 스치는 아주 약한 바람 소리
    this.noise({ dur: 0.04, gain: 0.016 * gain, freq: 2600, type: 'bandpass', when, bus });
  }

  /** 음표 하나를 바로 울린다 (그리드 톡톡 · 음계 미리 듣기) — 잠금 전이어도 상태는 기록 */
  playPitch(instrument: MelodyInstrument, midi: number, opts: { gain?: number; dur?: number } = {}): void {
    this.melodyState.tapCount += 1;
    this.melodyState.lastInstrument = instrument;
    this.melodyState.lastMidi = midi;
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.synthNote(instrument, midi, 0, opts.dur ?? 0, opts.gain ?? 1, 'sfx');
  }

  /**
   * 멜로디 전체 연주 — notes[i].when 은 지금부터의 초 단위 오프셋.
   *  모든 음을 한 번에 예약해 박자 흔들림 없이 연주하고, 끝날 때 playing 을 내린다.
   */
  playMelody(spec: {
    instrument: MelodyInstrument;
    notes: Array<{ midi: number; when: number; gain?: number }>;
    durationMs: number;
    gain?: number;
  }): { durationMs: number; notes: number } {
    const durationMs = Math.max(200, Math.round(spec.durationMs));
    this.melodyState.playCount += 1;
    this.melodyState.lastInstrument = spec.instrument;
    this.melodyState.lastNotes = spec.notes.length;
    this.melodyState.lastDurationMs = durationMs;
    this.melodyState.playing = true;
    this.melodyState.startedAt = Date.now();
    this.melodyToken += 1;
    const token = this.melodyToken;
    if (this.melodyStopTimer) clearTimeout(this.melodyStopTimer);
    this.melodyStopTimer = setTimeout(() => {
      if (token === this.melodyToken) {
        this.melodyState.playing = false;
        this.melodyState.stoppedAt = Date.now();
      }
    }, durationMs);
    if (!this.ctx || this.ctx.state === 'closed') return { durationMs, notes: spec.notes.length };
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const masterGain = spec.gain ?? 1;
    for (const n of spec.notes) {
      this.synthNote(spec.instrument, n.midi, Math.max(0, n.when), 0, (n.gain ?? 1) * masterGain, 'sfx');
    }
    return { durationMs, notes: spec.notes.length };
  }

  /** 연주를 멈추기만 하고 상태를 내린다 (화면 전환·다시 누르기) */
  stopMelody(): void {
    this.melodyToken += 1;
    if (this.melodyStopTimer) {
      clearTimeout(this.melodyStopTimer);
      this.melodyStopTimer = null;
    }
    if (this.melodyState.playing) {
      this.melodyState.playing = false;
      this.melodyState.stoppedAt = Date.now();
    }
  }

  play(name: SfxName): void {
    this.sfxCount += 1;
    this.lastSfx = name;
    this.sfxHistory.push(name);
    if (this.sfxHistory.length > 40) this.sfxHistory.shift();
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    switch (name) {
      case 'tap':
        this.tone({ freq: 620, slideTo: 820, type: 'sine', dur: 0.07, gain: 0.14 });
        this.noise({ dur: 0.02, gain: 0.03, freq: 2400, type: 'highpass' });
        break;
      case 'select':
        this.tone({ freq: 880, slideTo: 1100, type: 'triangle', dur: 0.09, gain: 0.1 });
        break;
      case 'snap':
        this.tone({ freq: 330, slideTo: 250, type: 'triangle', dur: 0.07, gain: 0.16 });
        this.tone({ freq: 1480, type: 'sine', dur: 0.04, gain: 0.05, when: 0.01 });
        break;
      case 'place':
        this.tone({ freq: 320, slideTo: 240, type: 'triangle', dur: 0.07, gain: 0.16 });
        this.tone({ freq: 660, type: 'sine', dur: 0.1, gain: 0.09, when: 0.045 });
        this.tone({ freq: 990, type: 'sine', dur: 0.16, gain: 0.08, when: 0.085 });
        break;
      case 'remove':
        this.tone({ freq: 520, slideTo: 320, type: 'sine', dur: 0.14, gain: 0.11 });
        break;
      case 'softError':
        this.tone({ freq: 300, slideTo: 230, type: 'sine', dur: 0.16, gain: 0.1 });
        this.tone({ freq: 240, slideTo: 190, type: 'sine', dur: 0.2, gain: 0.08, when: 0.09 });
        break;
      case 'coin':
        this.tone({ freq: 988, type: 'triangle', dur: 0.1, gain: 0.13 });
        this.tone({ freq: 1319, type: 'triangle', dur: 0.24, gain: 0.13, when: 0.08 });
        this.tone({ freq: 2637, type: 'sine', dur: 0.18, gain: 0.035, when: 0.09 });
        break;
      case 'unlock':
        [1319, 1661, 1976, 2637].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.22, gain: 0.085, when: i * 0.055 }));
        this.tone({ freq: 196, type: 'sine', dur: 0.16, gain: 0.14 });
        this.noise({ dur: 0.3, gain: 0.03, freq: 5200, type: 'highpass', when: 0.05 });
        break;
      case 'ovenStart':
        this.tone({ freq: 220, slideTo: 330, type: 'sine', dur: 0.35, gain: 0.09 });
        this.noise({ dur: 0.5, gain: 0.035, freq: 480, type: 'lowpass' });
        break;
      case 'ovenDone':
        this.bell(784, 0, 0.9, 0.16);
        this.bell(1046.5, 0.16, 1.1, 0.16);
        this.tone({ freq: 392, type: 'sine', dur: 0.5, gain: 0.07, when: 0.02 });
        this.noise({ dur: 0.25, gain: 0.03, freq: 6200, type: 'highpass', when: 0.16 });
        break;
      case 'pop':
        this.tone({ freq: 520, slideTo: 980, type: 'sine', dur: 0.06, gain: 0.14 });
        this.noise({ dur: 0.025, gain: 0.04, freq: 3000, type: 'bandpass' });
        break;
      case 'cream':
        this.noise({ dur: 0.2, gain: 0.09, freq: 950, slideTo: 380, type: 'lowpass', q: 1.2 });
        this.tone({ freq: 260, slideTo: 200, type: 'sine', dur: 0.16, gain: 0.07 });
        break;
      case 'fanfare':
        [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6].forEach((n, i) =>
          this.tone({ freq: midi(n), type: 'triangle', dur: 0.24, gain: 0.12, when: i * 0.075 }),
        );
        [N.C5, N.E5, N.G5, N.C6].forEach((n) => this.tone({ freq: midi(n), type: 'sine', dur: 0.9, gain: 0.075, when: 0.48 }));
        this.noise({ dur: 0.55, gain: 0.035, freq: 5600, type: 'highpass', when: 0.46 });
        this.bell(midi(N.C6), 0.5, 0.9, 0.08);
        break;
      case 'levelUp':
        [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6, N.E6, N.G6].forEach((n, i) =>
          this.tone({ freq: midi(n), type: 'triangle', dur: 0.2, gain: 0.11, when: i * 0.07 }),
        );
        [N.C4, N.E4, N.G4, N.C5, N.E5, N.G5, N.C6].forEach((n) => this.tone({ freq: midi(n), type: 'sine', dur: 1.3, gain: 0.065, when: 0.56 }));
        this.bell(midi(N.G6), 0.58, 1.4, 0.11);
        this.bell(midi(N.C6), 0.86, 1.4, 0.09);
        this.noise({ dur: 0.9, gain: 0.04, freq: 6400, type: 'highpass', when: 0.55 });
        break;
      case 'whoosh':
        this.noise({ dur: 0.22, gain: 0.06, freq: 500, slideTo: 1600, type: 'bandpass', q: 1.4 });
        break;
      case 'page':
        this.noise({ dur: 0.12, gain: 0.045, freq: 2800, slideTo: 1200, type: 'bandpass' });
        break;
      case 'water':
        // 물이 잔잔히 흩뿌려지는 소리 (꽃집 물주기)
        this.noise({ dur: 0.24, gain: 0.07, freq: 1500, slideTo: 2600, type: 'bandpass', q: 2.2 });
        [520, 700, 900].forEach((f, i) => this.tone({ freq: f, slideTo: f * 1.45, type: 'sine', dur: 0.09, gain: 0.075, when: i * 0.055 }));
        break;
      case 'snip':
        // 시든 잎을 톡 떼어내는 가위 소리
        this.noise({ dur: 0.06, gain: 0.1, freq: 4200, type: 'highpass' });
        this.tone({ freq: 1250, slideTo: 780, type: 'triangle', dur: 0.07, gain: 0.1, when: 0.015 });
        break;
      case 'bloom':
        // 꽃이 활짝 피어나는 반짝 소리
        [N.E5, N.G5, N.C6].forEach((n, i) => this.bell(midi(n), i * 0.07, 0.7, 0.1));
        this.noise({ dur: 0.3, gain: 0.025, freq: 6200, type: 'highpass', when: 0.08 });
        break;
      case 'sparkle':
        // 반짝반짝 짧은 반짝임
        [N.C6, N.E6, N.G6, N.C6].forEach((n, i) => this.tone({ freq: midi(n), type: 'sine', dur: 0.16, gain: 0.075, when: i * 0.045 }));
        break;
      case 'stetho':
        // 청진기로 콩닥콩닥 심장 소리를 듣는 소리
        this.tone({ freq: 96, slideTo: 72, type: 'sine', dur: 0.11, gain: 0.18 });
        this.tone({ freq: 88, slideTo: 68, type: 'sine', dur: 0.12, gain: 0.15, when: 0.17 });
        break;
      case 'heal':
        // 아픈 친구가 회복하는 따뜻한 화음
        [N.G4, N.B4, N.D5, N.G5].forEach((n, i) => this.tone({ freq: midi(n), type: 'triangle', dur: 0.34, gain: 0.1, when: i * 0.06 }));
        this.bell(midi(N.G5), 0.24, 0.8, 0.09);
        break;
      case 'brush':
        // 붓이 옷 위를 쓱 지나가는 소리
        this.noise({ dur: 0.1, gain: 0.05, freq: 900, slideTo: 1900, type: 'bandpass', q: 1.1 });
        this.tone({ freq: 660, slideTo: 820, type: 'sine', dur: 0.06, gain: 0.04 });
        break;
      case 'stamp':
        // 도장을 쿵 찍는 소리
        this.tone({ freq: 240, slideTo: 150, type: 'triangle', dur: 0.09, gain: 0.16 });
        this.noise({ dur: 0.04, gain: 0.05, freq: 2200, type: 'bandpass' });
        break;
    }
  }

  /** 배경음 요청 — 아직 잠금(잠든 AudioContext) 상태면 첫 조작 때 자동 시작 */
  startMusic(theme: MusicTheme): void {
    this.desiredTheme = theme;
    if (!this.ctx || !this.unlocked) return;
    if (this.musicTheme === theme && this.bgmTimer) return;
    this.stopMusicScheduler();
    this.musicTheme = theme;
    this.desiredTheme = null;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.12;
    const def = MUSIC[theme];
    const stepDur = 60 / def.bpm / 2; // 8분음표
    this.bgmTimer = setInterval(() => this.scheduleMusic(), 70);
    void stepDur;
  }

  stopMusic(): void {
    this.stopMusicScheduler();
    this.musicTheme = null;
    this.desiredTheme = null;
  }

  private stopMusicScheduler(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.musicTheme || this.paused || this.ctx.state !== 'running') {
      if (this.ctx) this.nextStepTime = this.ctx.currentTime + 0.1;
      return;
    }
    const def = MUSIC[this.musicTheme];
    const stepDur = 60 / def.bpm / 2;
    const horizon = this.ctx.currentTime + 0.28;
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 8) {
      guard += 1;
      this.playStep(def, this.stepIndex, Math.max(0, this.nextStepTime - this.ctx.currentTime), stepDur);
      this.stepIndex = (this.stepIndex + 1) % def.steps.length;
      this.nextStepTime += stepDur;
    }
  }

  private playStep(def: MusicDef, step: number, when: number, stepDur: number): void {
    if (!this.ctx) return;
    const note = def.steps[step];
    if (note > 0) {
      if (def.voice === 'musicbox') {
        this.tone({ freq: midi(note), type: 'sine', dur: stepDur * 2.4, gain: 0.11, attack: 0.006, when, bus: 'music' });
        this.tone({ freq: midi(note) * 2, type: 'sine', dur: stepDur * 1.1, gain: 0.028, when, bus: 'music' });
        this.tone({ freq: midi(note) * 3.01, type: 'sine', dur: stepDur * 0.5, gain: 0.012, when, bus: 'music' });
      } else {
        this.tone({ freq: midi(note), type: 'triangle', dur: stepDur * 2.2, gain: 0.085, attack: 0.02, when, bus: 'music' });
        this.tone({ freq: midi(note) * 2, type: 'sine', dur: stepDur * 1.2, gain: 0.025, when, bus: 'music' });
      }
    }
    if (step % 4 === 0) {
      const chordIdx = Math.floor(step / 4) % def.chords.length;
      const chord = def.chords[chordIdx];
      const bass = def.bass[chordIdx];
      for (const c of chord) {
        this.tone({ freq: midi(c), type: 'sine', dur: stepDur * 8.2, gain: 0.032, attack: 0.08, when, bus: 'music' });
      }
      this.tone({ freq: midi(bass), type: 'triangle', dur: stepDur * 5.5, gain: 0.075, attack: 0.03, when, bus: 'music' });
    }
    if (step % 2 === 1) {
      this.noise({ dur: 0.035, gain: 0.012, freq: 7200, type: 'highpass', when, bus: 'music' });
    }
  }

  /** 백그라운드 탭에서는 소리를 재우고, 돌아오면 이어서 재생 */
  handleVisibility(hidden: boolean): void {
    this.paused = hidden;
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') void this.ctx.suspend();
    } else if (this.unlocked && this.ctx.state === 'suspended') {
      void this.ctx.resume();
      this.nextStepTime = this.ctx.currentTime + 0.12;
    }
  }

  getState(): { unlocked: boolean; contextState: string; sfxCount: number; lastSfx: SfxName | null; musicTheme: MusicTheme | null; musicVolume: number; sfxVolume: number; muted: boolean; melody: MelodyState } {
    return {
      unlocked: this.unlocked,
      contextState: this.ctx?.state ?? 'none',
      sfxCount: this.sfxCount,
      lastSfx: this.lastSfx,
      musicTheme: this.musicTheme,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
      muted: this.muted,
      melody: { ...this.melodyState },
    };
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export const sound = new SoundEngine();

export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onGesture = () => sound.unlock();
  const onKey = () => sound.unlock();
  window.addEventListener('pointerdown', onGesture, { capture: true });
  window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onKey, { capture: true });
  const onVis = () => sound.handleVisibility(document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', onVis);
  (window as unknown as { __MY_TOWN_AUDIO__?: SoundEngine }).__MY_TOWN_AUDIO__ = sound;
  return () => {
    window.removeEventListener('pointerdown', onGesture, { capture: true });
    window.removeEventListener('touchstart', onGesture, { capture: true });
    window.removeEventListener('keydown', onKey, { capture: true });
    document.removeEventListener('visibilitychange', onVis);
  };
}
