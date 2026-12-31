import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, activityDraftKey } from '../store/gameStore';
import { serializeComposerDraft } from '../domain/activityDrafts';
import { CoinPill, Modal, XpPill, TopBar, WorkImg } from '../components/common';
import { Icon, conditionIcon } from '../components/Icon';
import WorkResultModal from '../components/WorkResultModal';
import WorksLimitModal from '../components/WorksLimitModal';
import OrderCondCompact from '../components/OrderCondCompact';
import type {
  ComposerCoverId,
  ComposerInstrumentId,
  ComposerMoodId,
  ComposerNote,
  ComposerSealId,
  ComposerStickerId,
  ComposerWorkPayload,
  OrderCheck,
  RewardResult,
} from '../domain/types';
import {
  COMPOSER_BEATS,
  COMPOSER_COVERS,
  COMPOSER_INSTRUMENTS,
  COMPOSER_MOODS,
  COMPOSER_PITCHES,
  COMPOSER_SEALS,
  COMPOSER_STICKERS,
  COVER_BY_ID,
  INSTRUMENT_BY_ID,
  MOOD_BY_ID,
  PITCH_BY_INDEX,
  SEAL_BY_ID,
  STICKER_BY_ID,
  completeComposerConditions,
  composerMidiOf,
  evaluateComposerOrder,
  presetMelodyFor,
  sanitizeComposerPayload,
  suggestComposerTitle,
  toggleNoteAt,
  chordBeats,
} from '../data/composer';
import { allConditionsMet } from '../data/baker';
import { getShopName } from '../domain/logic';
import { josa } from '../domain/josa';
import { rrPath, starPath } from '../render/canvas';
import { drawComposerCover, drawNoteGlyph } from '../render/composer';
import { playComposerMelody, type PlayComposerMelodyResult } from '../audio/composerMelody';
import { sound } from '../audio/sound';
import { assetUrl } from '../assets';

type Step = 1 | 2 | 3;

interface ComposerDraftData {
  [key: string]: unknown;
  step: Step;
  instrument: ComposerInstrumentId;
  mood: ComposerMoodId;
  notes: ComposerNote[];
  cover: ComposerCoverId;
  sticker: ComposerStickerId;
  stickerPos?: { x: number; y: number };
  seal: ComposerSealId | null;
  sealColor?: string;
  history: ComposerNote[][];
  /** v1.2 — 입력해 둔 작품 제목도 임시 저장한다 */
  workName?: string;
}

/** 캔버스 논리 좌표 (16:9) — CSS 로 무대 안에 비율을 지켜 맞춘다 */
const FW = 1000;
const FH = 560;
const DPR = 2;
const STAGE_FONT = '"Jua", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

/** 컬러 음표 그리드 자리 — 12칸(비트) × 8음계(도~높은 도) */
export interface ComposerGridRect {
  x: number;
  y: number;
  w: number;
  h: number;
  gap: number;
  cols: number;
  rows: number;
}
const GRID: ComposerGridRect = { x: 66, y: 92, w: 558, h: 400, gap: 6, cols: COMPOSER_BEATS, rows: 8 };
/**
 * 라운드9: 1~2단계(음표 찍기)에서는 오른쪽 앨범 미리보기 패널을 접고 그리드가 캔버스 거의 전체를 쓴다.
 * 12×8 칸 하나가 손가락으로 정확히 누를 수 있을 만큼 커진다. 3단계(표지·도장)에서만 미리보기와 나란히 보인다.
 */
export const WIDE_GRID: ComposerGridRect = { x: 68, y: 102, w: 880, h: 438, gap: 6, cols: COMPOSER_BEATS, rows: 8 };
export function composerGridFor(step: number): ComposerGridRect {
  return step === 3 ? GRID : WIDE_GRID;
}

export interface ComposerCellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function composerCellRect(beat: number, pitch: number, g: ComposerGridRect = WIDE_GRID): ComposerCellRect {
  const cw = (g.w - g.gap * (g.cols - 1)) / g.cols;
  const ch = (g.h - g.gap * (g.rows - 1)) / g.rows;
  const col = Math.max(0, Math.min(g.cols - 1, beat));
  const row = Math.max(0, Math.min(g.rows - 1, 7 - pitch));
  return {
    x: g.x + col * (cw + g.gap),
    y: g.y + row * (ch + g.gap),
    w: cw,
    h: ch,
  };
}

/** 캔버스 논리 좌표 → 그리드 칸 (없으면 null) */
export function composerCellAt(lx: number, ly: number, g: ComposerGridRect = WIDE_GRID): { beat: number; pitch: number } | null {
  for (let beat = 0; beat < g.cols; beat++) {
    for (let pitch = 0; pitch < g.rows; pitch++) {
      const r = composerCellRect(beat, pitch, g);
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) return { beat, pitch };
    }
  }
  return null;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** 가로 스크롤 줄 — 내용이 넘칠 때만 양끝 화살표(스크롤 단서)를 보여 준다 */
function HScroll({ className = '', testId, children }: { className?: string; testId: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [ov, setOv] = useState({ left: false, right: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max > 2 && el.scrollLeft < max - 2;
    setOv((cur) => (cur.left === left && cur.right === right ? cur : { left, right }));
  };
  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);
  const nudge = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(110, el.clientWidth - 8);
    el.scrollLeft = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + dir * step));
    update();
  };
  return (
    <div className={`h-scroll-wrap ${ov.left ? 'more-left' : ''} ${ov.right ? 'more-right' : ''}`}>
      {ov.left && (
        <button type="button" className="h-scroll-arrow left" data-testid={`${testId}-left`} aria-label="왼쪽으로 더 보기" onClick={() => nudge(-1)}>
          <Icon name="arrowLeft" size={14} />
        </button>
      )}
      <div className={`h-scroll ${className}`} ref={ref} onScroll={update} data-testid={testId}>
        {children}
      </div>
      {ov.right && (
        <button type="button" className="h-scroll-arrow right" data-testid={`${testId}-right`} aria-label="오른쪽으로 더 보기" onClick={() => nudge(1)}>
          <Icon name="arrowRight" size={14} />
        </button>
      )}
    </div>
  );
}

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/** 별 반짝이 — 재생 중 음표 위로 톡톡 */
function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  starPath(ctx, cx, cy, 4, r, r * 0.32, -Math.PI / 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** 그리드 위에 음표 블록 하나를 그린다 */
function drawNoteBlock(ctx: CanvasRenderingContext2D, r: ComposerCellRect, pitch: number, active: boolean, pop: number): void {
  const def = PITCH_BY_INDEX[pitch];
  if (!def) return;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const scale = 1 + Math.sin(clamp01(pop) * Math.PI) * 0.12 + (active ? 0.06 : 0);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  // 그림자
  rrPath(ctx, r.x + 1.5, r.y + 3.5, r.w, r.h, 12);
  ctx.fillStyle = 'rgba(60, 44, 32, 0.22)';
  ctx.fill();
  // 블록 몸체
  rrPath(ctx, r.x, r.y, r.w, r.h, 12);
  ctx.fillStyle = def.hex;
  ctx.fill();
  // 위쪽 하이라이트
  rrPath(ctx, r.x + 3, r.y + 3, r.w - 6, r.h * 0.42, 9);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fill();
  // 테두리
  rrPath(ctx, r.x, r.y, r.w, r.h, 12);
  ctx.strokeStyle = active ? '#FFF7D6' : hexA('#FFFFFF', 0.65);
  ctx.lineWidth = active ? 4 : 2;
  ctx.stroke();
  // 음표 기호
  drawNoteGlyph(ctx, cx - r.w * 0.08, cy + r.h * 0.12, Math.min(r.w, r.h) * 0.19, '#FFFDF6', { light: 'rgba(255,255,255,0.35)' });
  ctx.restore();
  if (active) {
    // 재생 중인 칸 — 바깥 반짝 링
    rrPath(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 15);
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

/**
 * v3 8단계 — 작곡가(별빛 음악실) 3단계 미니게임.
 *  1) 악기 & 분위기 고르기 — 피아노 · 실로폰 · 오르골 · 어쿠스틱 기타 / 경쾌한 · 포근한 · 반짝이는
 *  2) 컬러 음표 블록 찍기 — 도레미파솔라시도 8색 그리드(12칸)에 톡톡, 찍을 때마다 실제 소리, [▶ 내 곡 들어보기]
 *  3) 앨범 표지 · 음표 스티커 · 도장으로 완성
 */
export default function ComposerScreen() {
  const data = useGame((s) => s.data);
  const session = useGame((s) => s.baker);
  const ensureJobMission = useGame((s) => s.ensureJobMission);
  const completeOrder = useGame((s) => s.completeOrder);
  const saveFreeCreation = useGame((s) => s.saveFreeCreation);
  const leaveBaker = useGame((s) => s.leaveBaker);
  const openBaker = useGame((s) => s.openBaker);
  const openAlbum = useGame((s) => s.openAlbum);
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);

  const mission = useMemo(
    () => (session?.missionId ? data?.missions.find((m) => m.id === session.missionId) ?? null : null),
    [data, session],
  );
  const seedWork = useMemo(() => {
    if (session?.mode === 'free' && session.seedWorkId && data) {
      const w = data.works.find((x) => x.id === session.seedWorkId);
      if (w && w.payload && (w.payload as { kind?: string }).kind === 'composer') {
        return sanitizeComposerPayload(w.payload as unknown as ComposerWorkPayload);
      }
    }
    return null;
  }, [session, data]);

  const isFree = session?.mode === 'free';
  const draftKey = activityDraftKey('composer', session);
  const [initialDraft] = useState<ComposerDraftData | null>(() => {
    const d = draftKey ? useGame.getState().activityDrafts[draftKey]?.data : undefined;
    return (d as ComposerDraftData | undefined) ?? null;
  });
  const [step, setStep] = useState<Step>(initialDraft?.step ?? (seedWork ? 2 : 1));
  const [instrument, setInstrument] = useState<ComposerInstrumentId>(initialDraft?.instrument ?? seedWork?.instrument ?? 'piano');
  const [mood, setMood] = useState<ComposerMoodId>(initialDraft?.mood ?? seedWork?.mood ?? 'cozy');
  const [notes, setNotes] = useState<ComposerNote[]>(initialDraft?.notes ?? seedWork?.notes ?? []);
  const [cover, setCover] = useState<ComposerCoverId>(initialDraft?.cover ?? seedWork?.cover ?? 'record');
  const [sticker, setSticker] = useState<ComposerStickerId>(initialDraft?.sticker ?? seedWork?.sticker ?? 'none');
  const [stickerPos, setStickerPos] = useState<{ x: number; y: number } | undefined>(initialDraft?.stickerPos ?? seedWork?.stickerPos);
  const [seal, setSeal] = useState<ComposerSealId | null>(initialDraft?.seal ?? seedWork?.seal ?? null);
  const [sealColor, setSealColor] = useState<string | undefined>(initialDraft?.sealColor ?? seedWork?.sealColor);
  const [history, setHistory] = useState<ComposerNote[][]>(initialDraft?.history ?? []);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [missing, setMissing] = useState<OrderCheck[] | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reward, setReward] = useState<RewardResult | null>(null);
  const [workName, setWorkName] = useState(() => initialDraft?.workName ?? '');
  const [savingNow, setSavingNow] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [, setLimitTried] = useState(false);
  const [condDetailOpen, setCondDetailOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playBeat, setPlayBeat] = useState(-1);
  const [activePitch, setActivePitch] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ step, instrument, mood, notes, cover, sticker, stickerPos, seal, sealColor, playBeat, activePitch });
  stateRef.current = { step, instrument, mood, notes, cover, sticker, stickerPos, seal, sealColor, playBeat, activePitch };
  const animRef = useRef<number | null>(null);
  const paintRef = useRef<(now?: number) => void>(() => {});
  const popRef = useRef<{ beat: number; start: number } | null>(null);
  const sparkRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; born: number; dur: number; color: string; size: number }>>([]);
  const playHandleRef = useRef<PlayComposerMelodyResult | null>(null);

  const payload: ComposerWorkPayload = {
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

  useEffect(() => {
    if (session?.mode === 'order' && !mission) void ensureJobMission('composer');
  }, [session, mission, ensureJobMission]);

  useEffect(() => {
    (window as unknown as { __MT_COMPOSER__?: unknown }).__MT_COMPOSER__ = {
      getState: () => {
        const s = stateRef.current;
        return {
          step: s.step,
          instrument: s.instrument,
          mood: s.mood,
          notes: s.notes.map((n) => ({ beat: n.beat, pitch: n.pitch })),
          noteCount: s.notes.length,
          chords: chordBeats(s.notes),
          cover: s.cover,
          sticker: s.sticker,
          stickerPos: s.stickerPos ?? null,
          seal: s.seal,
          sealColor: s.sealColor ?? null,
          playBeat: s.playBeat,
          playing: sound.getState().melody.playing,
          melody: sound.getState().melody,
          audio: sound.getState().contextState,
        };
      },
      cellRect: (beat: number, pitch: number) => composerCellRect(beat, pitch, composerGridFor(stateRef.current.step)),
      grid: composerGridFor(stateRef.current.step),
      fw: FW,
      fh: FH,
    };
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
      playHandleRef.current?.stop();
      playHandleRef.current = null;
      sound.stopMelody();
    };
  }, []);

  // ── 캔버스 그리기: 컬러 음표 그리드 + 앨범 표지 미리보기 ──
  const paint = (now = performance.now()) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const s = stateRef.current;
    const g = composerGridFor(s.step);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, FW, FH);

    // ── 왼쪽: 컬러 음표 그리드 패널 (1~2단계는 캔버스 전체 폭) ──
    ctx.save();
    rrPath(ctx, 14, 26, s.step === 3 ? 622 : 972, 508, 32);
    ctx.fillStyle = 'rgba(255, 251, 240, 0.62)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(190, 170, 210, 0.55)';
    ctx.stroke();
    // 제목
    ctx.font = `700 25px ${STAGE_FONT}`;
    ctx.fillStyle = '#5A4668';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const title =
      s.step === 1
        ? '1단계 · 악기와 분위기를 골라요'
        : s.step === 2
          ? '2단계 · 컬러 음표를 톡톡 찍어요'
          : '3단계 · 앨범 표지와 도장을 골라요';
    ctx.fillText(title, 34, 54);
    ctx.restore();

    // 칸 번호(비트) — 그리드 위 (라운드10-2차: 화음이 있는 박자는 금빛 링 + 세로 띠로 표시)
    const cw = (g.w - g.gap * (g.cols - 1)) / g.cols;
    const chordSet = new Set(chordBeats(s.notes));
    ctx.save();
    for (const cb of chordSet) {
      const x = g.x + cb * (cw + g.gap) + cw / 2;
      rrPath(ctx, x - cw / 2 - 2, g.y - 6, cw + 4, g.h + 12, 16);
      ctx.fillStyle = 'rgba(255, 224, 130, 0.16)';
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 15px ${STAGE_FONT}`;
    for (let b = 0; b < g.cols; b++) {
      const x = g.x + b * (cw + g.gap) + cw / 2;
      const isBeat = b % 4 === 0;
      const isChord = chordSet.has(b);
      ctx.beginPath();
      ctx.arc(x, g.y - 20, 11, 0, Math.PI * 2);
      ctx.fillStyle = isChord ? '#F6D46B' : isBeat ? 'rgba(181,168,214,0.55)' : 'rgba(255,253,248,0.85)';
      ctx.fill();
      if (isChord) {
        ctx.strokeStyle = '#C98F27';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, g.y - 20, 13.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = isChord ? '#6B4A10' : isBeat ? '#4B3C63' : '#8A7B96';
      ctx.fillText(String(b + 1), x, g.y - 19);
    }
    ctx.restore();

    // 그리드 칸들 + 왼쪽 음계 이름표
    const fromBeat = s.playBeat;
    for (let p = 0; p < g.rows; p++) {
      const def = PITCH_BY_INDEX[p];
      if (!def) continue;
      const firstRect = composerCellRect(0, p, g);
      const labelY = firstRect.y + firstRect.h / 2;
      // 음계 이름표 (왼쪽)
      ctx.save();
      ctx.beginPath();
      ctx.arc(g.x - 24, labelY, 15, 0, Math.PI * 2);
      ctx.fillStyle = def.hex;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `700 13px ${STAGE_FONT}`;
      ctx.fillStyle = '#FFFDF6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p === 7 ? '도↑' : def.name, g.x - 24, labelY + 1);
      ctx.restore();

      for (let b = 0; b < g.cols; b++) {
        const r = composerCellRect(b, p, g);
        // 라운드10-2차: 같은 박자에 여러 음을 놓을 수 있어 (beat, pitch) 쌍으로 판정
        const isHere = s.notes.some((n) => n.beat === b && n.pitch === p);
        // 빈 칸
        rrPath(ctx, r.x, r.y, r.w, r.h, 11);
        ctx.fillStyle = isHere ? 'transparent' : b % 4 === 0 ? hexA(def.hex, 0.14) : hexA(def.hex, 0.075);
        ctx.fill();
        if (!isHere) {
          rrPath(ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 11);
          ctx.strokeStyle = hexA(def.hex, 0.42);
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    }
    // 놓인 음표 블록 (재생 중인 칸 강조)
    for (const n of s.notes) {
      const r = composerCellRect(n.beat, n.pitch, g);
      const active = fromBeat === n.beat;
      const pop = popRef.current && popRef.current.beat === n.beat ? (now - popRef.current.start) / 320 : 0;
      drawNoteBlock(ctx, r, n.pitch, active, pop);
    }
    // playing hint bar — 지금 소리가 나는 칸 위 반짝이
    if (fromBeat >= 0) {
      const x = g.x + fromBeat * (cw + g.gap) + cw / 2;
      ctx.save();
      ctx.globalAlpha = 0.75;
      rrPath(ctx, x - cw / 2 - 2, g.y - 4, cw + 4, g.h + 8, 14);
      ctx.strokeStyle = 'rgba(255, 224, 130, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.restore();
    }
    // 톡톡 반짝이
    for (const sp of sparkRef.current) {
      const t = clamp01((now - sp.born) / sp.dur);
      if (t >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      drawSparkle(ctx, sp.x + sp.vx * t, sp.y + sp.vy * t + 26 * t * t, sp.size * (1 + t * 0.5), sp.color);
      ctx.restore();
    }

    // ── 오른쪽: 앨범 표지 미리보기 패널 (3단계 — 표지·도장 고를 때) ──
    if (s.step === 3) {
    ctx.save();
    rrPath(ctx, 646, 26, 340, 508, 32);
    ctx.fillStyle = 'rgba(255, 251, 240, 0.62)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(190, 170, 210, 0.55)';
    ctx.stroke();
    ctx.font = `700 21px ${STAGE_FONT}`;
    ctx.fillStyle = '#5A4668';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('내 앨범 미리보기', 816, 54);
    ctx.restore();

    // 표지
    drawComposerCover(ctx, payload, 816 - 122, 74, 244);

    // 아래 요약 — 악기 · 분위기 · 음표 수
    const inst = INSTRUMENT_BY_ID[instrument];
    const moodDef = MOOD_BY_ID[mood];
    const coverDef = COVER_BY_ID[cover];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 19px ${STAGE_FONT}`;
    ctx.fillStyle = '#5A4668';
    ctx.fillText(`${coverDef?.name ?? '레코드판'} 앨범`, 816, 342);
    ctx.font = `600 16px ${STAGE_FONT}`;
    ctx.fillStyle = '#7A6A88';
    const chordN = chordBeats(notes).length;
    ctx.fillText(`${inst?.name ?? '피아노'} · ${moodDef?.name ?? '포근한'} · 음표 ${notes.length}개${chordN > 0 ? ` · 화음 ${chordN}곳` : ''}`, 816, 370);
    // 라운드10: 요약 아래 의미가 모호하던 동그란 색 점 7개 표시를 제거했다.
    // 도장·스티커 표시
    ctx.font = `600 14px ${STAGE_FONT}`;
    ctx.fillStyle = '#8A7B96';
    const stickerDef = STICKER_BY_ID[sticker];
    const sealDef = seal ? SEAL_BY_ID[seal] : null;
    ctx.fillText(
      `스티커 ${sticker === 'none' ? '없음' : stickerDef?.name ?? '음표'} · 도장 ${sealDef?.name.replace(' 도장', '') ?? '없음'}`,
      816,
      428,
    );
    // 조그만 안내
    ctx.font = `600 13.5px ${STAGE_FONT}`;
    ctx.fillStyle = '#9A8AA8';
    ctx.fillText(sticker !== 'none' ? '표지를 누르면 스티커가 그 자리에 붙어요!' : '표지·스티커·도장을 골라 앨범을 완성해요!', 816, 466);
    ctx.restore();
    }
  };
  paintRef.current = paint;

  const schedulePaint = () => {
    if (animRef.current !== null) return;
    animRef.current = requestAnimationFrame((now) => {
      animRef.current = null;
      const live = sparkRef.current.filter((f) => now - f.born < f.dur);
      sparkRef.current = live;
      if (popRef.current && now - popRef.current.start > 340) popRef.current = null;
      paintRef.current(now);
      if (sparkRef.current.length > 0 || popRef.current) schedulePaint();
    });
  };

  useEffect(() => {
    paintRef.current(performance.now());
  });

  // 작업 초안 저장 (완료·저장된 작품은 제외) — 작품 제목·스티커 위치(stickerPos)까지 함께 저장한다
  useEffect(() => {
    if (!draftKey || saved) return;
    const d: ComposerDraftData = serializeComposerDraft({ step, instrument, mood, notes, cover, sticker, stickerPos, seal, sealColor, history, workName });
    useGame.getState().setActivityDraft(draftKey, 'composer', d);
  }, [draftKey, saved, step, instrument, mood, notes, cover, sticker, stickerPos, seal, sealColor, history, workName]);

  if (!data || !session) return null;

  const conditions = !isFree && mission ? mission.concreteConditions : [];
  const condDefByKey = new Map(conditions.map((c) => [c.key, c]));
  const checks = conditions.length > 0 ? evaluateComposerOrder(conditions, payload) : [];
  const suggested = suggestComposerTitle(payload);
  const firstFree = !data.settings.tutorialState.includes('free-created');
  const freeXp = firstFree ? 5 : 0;
  const building = data.buildings.find((b) => b.jobId === 'composer');
  const shopName = getShopName(building);
  const jobProgress = data.jobProgress.find((p) => p.jobId === 'composer');
  const orderTitle = isFree ? '자유 창작' : mission?.orderTitle ?? '주문';
  const orderFrom = isFree ? '나의 상상' : `${mission?.fromName ?? '친구'}의 부탁`;
  const hasWork = notes.length > 0 || cover !== 'record' || sticker !== 'none' || seal !== null;
  const canUndo = history.length > 0;
  const moodDef = MOOD_BY_ID[mood];
  const instDef = INSTRUMENT_BY_ID[instrument];

  const snapshot = (): ComposerNote[] => notes.map((n) => ({ ...n }));

  const onBack = () => {
    if (!saved && hasWork) {
      sound.play('tap');
      setExitConfirm(true);
      return;
    }
    sound.play('whoosh');
    leaveBaker();
  };

  const spawnSparks = (beat: number, pitch: number) => {
    const r = composerCellRect(beat, pitch, composerGridFor(stateRef.current.step));
    const def = PITCH_BY_INDEX[pitch];
    const now = performance.now();
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const parts = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 22 + Math.random() * 30;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        born: now,
        dur: 520 + Math.random() * 200,
        color: def?.hex ?? '#F0C84B',
        size: 5 + Math.random() * 3,
      };
    });
    sparkRef.current = [...sparkRef.current, ...parts];
    popRef.current = { beat, start: now };
    schedulePaint();
  };

  const onCellTap = (beat: number, pitch: number) => {
    // 라운드10-2차 — 같은 세로줄(박자)에 다른 음을 누르면 화음으로 더해진다 (한 박자에 최대 3음)
    const res = toggleNoteAt(notes, beat, pitch);
    if (res.placed) {
      if (notes.length !== res.notes.length || res.replaced) setHistory((h) => [...h.slice(-39), snapshot()]);
      setNotes(res.notes);
      // 찍을 때마다 실제 Web Audio 음이 울린다 (화음이면 여러 음이 동시에)
      sound.playPitch(instrument, composerMidiOf(instrument, pitch));
      if (res.notes.filter((n) => n.beat === beat).length >= 2) sound.play('snap');
      spawnSparks(beat, pitch);
      if (res.full) setToast('한 칸에는 음표를 3개까지 넣을 수 있어요! 가장 낮은 음을 새 음으로 바꿨어요.', 'info', 'soft');
    } else {
      setHistory((h) => [...h.slice(-39), snapshot()]);
      setNotes(res.notes);
      sound.play('remove');
    }
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * FW;
    const ly = ((e.clientY - rect.top) / Math.max(1, rect.height)) * FH;
    const cell = composerCellAt(lx, ly, composerGridFor(stateRef.current.step));
    if (cell) {
      onCellTap(cell.beat, cell.pitch);
      return;
    }
    // 3단계: 표지 미리보기를 누르면 — 고른 스티커가 있으면 그 자리에 붙이고, 없으면 표지가 살짝 반짝
    if (lx >= 690 && lx <= 946 && ly >= 70 && ly <= 322) {
      if (stateRef.current.step === 3 && sticker !== 'none') {
        const x0 = 816 - 122;
        const y0 = 74;
        const size = 244;
        const px = Math.max(0.12, Math.min(0.88, (lx - x0) / size));
        const py = Math.max(0.12, Math.min(0.88, (ly - y0) / size));
        setStickerPos({ x: Number(px.toFixed(3)), y: Number(py.toFixed(3)) });
        sound.play('stamp');
        const now = performance.now();
        sparkRef.current = [
          ...sparkRef.current,
          { x: lx, y: ly, vx: 0, vy: -26, born: now, dur: 560, color: '#F0C84B', size: 11 },
        ];
        schedulePaint();
        return;
      }
      if (notes.length > 0) previewPitch(notes[0]?.pitch ?? 0);
    }
  };

  const previewPitch = (pitch: number) => {
    setActivePitch(pitch);
    sound.playPitch(instrument, composerMidiOf(instrument, pitch));
    const now = performance.now();
    sparkRef.current = [
      ...sparkRef.current,
      {
        x: 816,
        y: 190,
        vx: 0,
        vy: -24,
        born: now,
        dur: 620,
        color: PITCH_BY_INDEX[pitch]?.hex ?? '#F0C84B',
        size: 12,
      },
    ];
    schedulePaint();
    window.setTimeout(() => setActivePitch((cur) => (cur === pitch ? null : cur)), 280);
  };

  const stopPlayback = () => {
    playHandleRef.current?.stop();
    playHandleRef.current = null;
    sound.stopMelody();
    setPlaying(false);
    setPlayBeat(-1);
  };

  const togglePlay = () => {    if (playing) {
      stopPlayback();
      sound.play('tap');
      return;
    }
    if (notes.length === 0) {
      sound.play('softError');
      setToast('먼저 2단계에서 음표를 톡톡 찍어 주세요!', 'music', 'soft');
      return;
    }
    sound.play('select');
    setPlaying(true);
    setPlayBeat(-1);
    const handle = playComposerMelody(payload, {
      onNote: (beat) => setPlayBeat(beat),
      onEnd: () => {
        setPlaying(false);
        setPlayBeat(-1);
        playHandleRef.current = null;
      },
    });
    playHandleRef.current = handle;
    if (handle.notes === 0) setPlaying(false);
  };

  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setNotes(last.map((n) => ({ ...n })));
    sound.play('remove');
  };

  const clearAll = () => {
    if (!hasWork) return;
    sound.play('tap');
    setClearConfirm(true);
  };
  const doClearAll = () => {
    setClearConfirm(false);
    stopPlayback();
    setHistory((h) => [...h.slice(-39), snapshot()]);
    setNotes([]);
    setCover('record');
    setSticker('none');
    setSeal(null);
    setSealColor(undefined);
    sound.play('remove');
    setToast('음표와 표지를 모두 비웠어요! 되돌리기로 하나씩 되살릴 수도 있어요.', 'info', 'info');
  };

  const applyInstrument = (id: ComposerInstrumentId) => {
    setInstrument(id);
    stopPlayback();
    sound.play('select');
    // 고른 악기 소리를 도–미–솔 세 음으로 미리 들려준다
    sound.playMelody({
      instrument: id,
      notes: [
        { midi: composerMidiOf(id, 0), when: 0 },
        { midi: composerMidiOf(id, 2), when: 0.16 },
        { midi: composerMidiOf(id, 4), when: 0.32 },
      ],
      durationMs: 900,
      gain: 0.9,
    });
  };

  const applyMood = (id: ComposerMoodId) => {
    setMood(id);
    sound.play('select');
  };

  const goStep = (next: Step) => {
    if (next === step) return;
    sound.play('page');
    setStep(next);
  };

  const onComplete = () => {
    if (!isFree && !allConditionsMet(checks)) {
      sound.play('softError');
      setMissing(checks.filter((c) => !c.met));
      return;
    }
    if (notes.length === 0) {
      sound.play('softError');
      setToast('2단계에서 음표를 1개 이상 톡톡 찍어 주세요!', 'music', 'soft');
      return;
    }
    stopPlayback();
    sound.play('page');
    setMissing(null);
    setCheckOpen(true);
  };

  const quickComplete = () => {
    // v1.1 — 빠른 완성은 다른 직업처럼 조건을 한 번에 채우고 3단계(앨범 표지 꾸미기)로 이어진다.
    // (결과 창을 바로 열면 3단계를 건너뛰고, 모달 뒤의 되돌리기·전체 지우기가 가려져 비활성처럼 보였다)
    if (isFree) {
      let next = sanitizeComposerPayload(payload);
      if (next.notes.length < 4) {
        next = sanitizeComposerPayload({ ...next, notes: presetMelodyFor(next.mood).slice(0, 8) });
      }
      setHistory((h) => [...h.slice(-39), snapshot()]);
      setNotes(next.notes);
      setMissing(null);
      setStep(3);
      sound.play('page');
      setToast('빠른 완성! 멜로디를 한 번에 채워 앨범 표지를 꾸밀 수 있어요.', 'sparkle', 'good');
      return;
    }
    const out = completeComposerConditions(payload, conditions);
    setHistory((h) => [...h.slice(-39), snapshot()]);
    setInstrument(out.instrument);
    setMood(out.mood);
    setNotes(out.notes);
    setCover(out.cover);
    setSticker(out.sticker);
    setSeal(out.seal);
    setSealColor(out.sealColor);
    setMissing(null);
    setStep(3);
    sound.play('page');
    setToast('빠른 완성! 주문 조건을 한 번에 채웠어요.', 'sparkle', 'good');
  };

  const doSave = async () => {
    if (savingNow || saved) return;
    setSavingNow(true);
    const title = (workName.trim() || suggested).slice(0, 24);
    const outPayload = sanitizeComposerPayload(payload);
    const res = isFree ? await saveFreeCreation(title, outPayload) : await completeOrder(title, outPayload);
    setSavingNow(false);
    if (res.ok) {
      useGame.getState().clearActivityDraft(draftKey);
      setSaved(true);
      setReward(res);
      sound.play('fanfare');
      setTimeout(() => sound.play('coin'), 340);
      if (res.leveledUp) setTimeout(() => sound.play('levelUp'), 950);
    } else if (res.reason === 'order_taken' || res.reason === 'already_completed') {
      sound.play('softError');
      setSaved(false);
      setReward(null);
      setCheckOpen(false);
      setToast('이 주문은 다른 곳에서 먼저 마무리돼서 이 멜로디는 저장되지 않았어요.', 'info', 'soft');
    } else if (res.reason === 'works_limit') {
      sound.play('softError');
      setLimitTried(true);
      setLimitOpen(true);
    } else if (res.reason === 'save_failed') {
      sound.play('softError');
      setSaved(false);
      setReward(null);
    } else if (res.reason === 'slot_conflict') {
      sound.play('softError');
      setCheckOpen(false);
    } else if (res.reason === 'no_shop') {
      sound.play('softError');
      setToast('아직 문을 열지 않은 가게예요. 지어진 음악실에서 작곡해 봐요!', 'lock', 'soft');
      setCheckOpen(false);
    } else {
      sound.play('softError');
      setToast('잠깐! 조건을 다시 확인해 볼까요?', 'info', 'soft');
      setCheckOpen(false);
    }
  };

  const limitCleanup = () => {
    setLimitOpen(false);
    setCheckOpen(false);
    if (draftKey) {
      // 일반 임시 저장과 같은 직렬화 함수 — stickerPos·workName 까지 보존한다
      const d: ComposerDraftData = serializeComposerDraft({ step, instrument, mood, notes, cover, sticker, stickerPos, seal, sealColor, history, workName });
      useGame.getState().setActivityDraft(draftKey, 'composer', d);
    }
    openAlbum({ returnToActivity: true });
  };
  const limitContinue = () => {
    setLimitOpen(false);
    setCheckOpen(false);
  };
  const limitClose = () => {
    setLimitOpen(false);
  };

  const resetForNew = () => {
    stopPlayback();
    useGame.getState().clearActivityDraft(draftKey);
    setStep(1);
    setInstrument('piano');
    setMood('cozy');
    setNotes([]);
    setCover('record');
    setSticker('none');
    setSeal(null);
    setSealColor(undefined);
    setHistory([]);
    setMissing(null);
    setSaved(false);
    setReward(null);
    setWorkName('');
    setCheckOpen(false);
    setLimitOpen(false);
    setLimitTried(false);
  };

  const again = async () => {
    setCheckOpen(false);
    if (isFree) resetForNew();
    else await openBaker('order', null, 'composer');
  };

  const toolBadge =
    step === 1
      ? `1단계 · ${instDef?.name ?? '피아노'} · ${moodDef?.name ?? '포근한'} — 악기와 분위기를 골라요`
      : step === 2
        ? notes.length === 0
          ? '2단계 · 컬러 음표 칸을 톡톡 눌러 멜로디를 찍어요'
          : chordBeats(notes).length > 0
            ? '2단계 · 같은 세로줄에 음을 더 누르면 화음! ▶ 내 곡 들어보기'
            : '2단계 · 같은 세로줄에 다른 음을 누르면 화음! ▶ 내 곡 들어보기'
        : '3단계 · 표지·스티커·도장을 골라 앨범을 완성해요';

  const summaryText =
    step === 1
      ? `${instDef?.name ?? '피아노'} · ${moodDef?.name ?? '포근한'} (${moodDef?.bpm ?? 92} BPM)`
      : step === 2
        ? `음표 ${notes.length}개${chordBeats(notes).length > 0 ? ` · 화음 ${chordBeats(notes).length}곳` : ''} · ${COVER_BY_ID[cover]?.name ?? '레코드판'} 표지`
        : `${COVER_BY_ID[cover]?.name ?? '레코드판'} · 스티커 ${STICKER_BY_ID[sticker]?.name ?? '없음'} · 도장 ${seal ? SEAL_BY_ID[seal]?.name.replace(' 도장', '') : '없음'}`;

  return (
    <div
      className="screen baker-screen activity-screen farmer-screen composer-screen"
      data-testid="composer-screen"
      data-step={step}
      data-instrument={instrument}
      data-mood={mood}
      data-cover={cover}
      data-seal={seal ?? 'none'}
      data-sticker={sticker}
    >
      <TopBar
        left={
          <>
            <button className="btn btn-ghost btn-sm back-btn" data-testid="composer-back-btn" onClick={onBack}>
              <Icon name="arrowLeft" size={15} /> <span>{shopName}{josa(shopName, '으로/로')}</span>
            </button>
            <span className="hud-village">
              <Icon name="music" size={16} /> {isFree ? '자유 창작' : '작곡가 주문'}
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={jobProgress} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-sage" data-testid="composer-album-btn" onClick={() => openAlbum()}>
              <Icon name="book" size={18} />
              <span className="hud-btn-label">앨범</span>
            </button>
            <button className="btn btn-hud btn-ghost" onClick={() => openModal('settings')}>
              <Icon name="settings" size={18} />
              <span className="hud-btn-label">설정</span>
            </button>
          </>
        }
      />

      <div className="baker-body">
        <aside className="order-panel farmer-order composer-order" data-testid="order-panel">
          <div className="order-head">
            <span className="order-icon" data-testid="order-icon">
              <Icon name="music" size={26} strokeWidth={1.4} />
            </span>
            <div>
              <div className="order-from">{orderFrom}</div>
              <div className="order-title" data-testid="order-title">
                {orderTitle}
              </div>
            </div>
          </div>
          {!isFree && (
            <>
              <div className="order-label">꼭 필요한 것 {conditions.length}가지</div>
              <ul className="cond-list">
                {checks.map((c) => (
                  <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`cond-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                    <span className="cond-mark" aria-hidden="true">
                      {c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                    </span>
                    <span className="cond-ico" aria-hidden="true">
                      <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={17} />
                    </span>
                    <span className="cond-text">
                      <b>{c.label}</b>
                      <small>{c.met ? '했어요!' : c.hint}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <OrderCondCompact checks={checks} open={condDetailOpen} onOpen={() => setCondDetailOpen(true)} onClose={() => setCondDetailOpen(false)} testIdPrefix="composer-cond" />
              <div className="free-ribbon">
                <Icon name="heart" size={16} />
                <span>
                  나머지는 <b>마음대로!</b>
                  <small>악기·멜로디·표지 모두 내 마음</small>
                </span>
              </div>
            </>
          )}
          {isFree && (
            <div className="free-ribbon big">
              <Icon name="music" size={20} />
              <span>
                무엇이든 <b>마음대로!</b>
                <small>악기를 고르고 컬러 음표로 나만의 멜로디를 만들어요.</small>
              </span>
            </div>
          )}
          <div className="baker-steps step-tabs" role="tablist" aria-label="작곡 순서 — 단계를 눌러 언제든 돌아가요">
            {(
              [
                { id: 1 as Step, label: '악기', full: '1단계 · 악기와 분위기' },
                { id: 2 as Step, label: '음표', full: '2단계 · 컬러 음표 찍기' },
                { id: 3 as Step, label: '앨범', full: '3단계 · 앨범 표지와 도장' },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={step === s.id}
                className={`bstep step-tab ${step === s.id ? 'now' : ''} ${step > s.id ? 'done' : ''}`}
                data-testid={`composer-step-tab-${s.id}`}
                title={s.full}
                onClick={() => goStep(s.id)}
              >
                <b>{step > s.id ? <Icon name="check" size={10} strokeWidth={2.4} /> : s.id}</b>
                {s.label}
              </button>
            ))}
          </div>
          {data.works.length >= 200 && (
            <div className="works-limit-pill" data-testid="works-limit-pill">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200) — 새 작품 저장 전에 하나를 정리해요
            </div>
          )}
        </aside>

        <div className="baker-stage-wrap">
          <div className="activity-stage farmer-stage composer-stage" style={{ backgroundImage: `url(${assetUrl('img/stage-composer.jpg')})` }}>
            <div className="farmer-canvas-wrap composer-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={FW * DPR}
                height={FH * DPR}
                className="farmer-canvas composer-canvas"
                data-testid="composer-canvas"
                data-step={step}
                aria-label="컬러 음표 그리드에 멜로디를 찍고 앨범 표지를 미리 보는 무대"
                onPointerDown={onCanvasPointerDown}
              />
            </div>
            <span className="fashion-tool-badge farmer-tool-badge composer-tool-badge" data-testid="composer-tool-badge">
              {toolBadge}
            </span>
            <div className="fashion-summary farmer-summary composer-summary" data-testid="composer-summary">
              {summaryText}
            </div>
          </div>

          <div className="baker-tools activity-tools fashion-tools farmer-tools composer-tools" data-testid="composer-tools">
            <div className="activity-tool-scroll farmer-tool-scroll composer-tool-scroll">
              {step === 1 && (
                <>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">
                      1단계 · 악기를 골라요 {instDef ? <small>· {instDef.hint}</small> : null}
                    </span>
                    <HScroll className="fashion-tool-row" testId="composer-instrument-row">
                      <div className="composer-chip-row" role="group" aria-label="악기 고르기">
                        {COMPOSER_INSTRUMENTS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`tool-chip composer-instrument-chip ${instrument === c.id ? 'on' : ''}`}
                            data-testid={`composer-instrument-${c.id}`}
                            aria-pressed={instrument === c.id}
                            title={c.hint}
                            onClick={() => applyInstrument(c.id)}
                          >
                            {instrument === c.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <Icon name={c.iconKey as 'music'} size={15} /> {c.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row">
                    <span className="tool-label">
                      분위기를 골라요 {moodDef ? <small>· {moodDef.hint}</small> : null}
                    </span>
                    <HScroll className="fashion-tool-row" testId="composer-mood-row">
                      <div className="composer-chip-row" role="group" aria-label="분위기 고르기">
                        {COMPOSER_MOODS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`tool-chip composer-mood-chip ${mood === m.id ? 'on' : ''}`}
                            data-testid={`composer-mood-${m.id}`}
                            aria-pressed={mood === m.id}
                            title={m.hint}
                            onClick={() => applyMood(m.id)}
                          >
                            {mood === m.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <Icon name={m.iconKey as 'sun'} size={15} /> {m.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="tool-group fashion-row composer-row-full">
                    <span className="tool-label">
                      2단계 · 음계를 미리 들어 봐요 <small>· 컬러 칸을 톡톡 누르면 음표가 찍혀요</small>
                    </span>
                    <HScroll className="fashion-tool-row" testId="composer-pitch-row">
                      <div className="composer-pitch-row" role="group" aria-label="도레미파솔라시도 미리 듣기">
                        {COMPOSER_PITCHES.map((p) => (
                          <button
                            key={p.pitch}
                            type="button"
                            className={`composer-pitch-btn ${activePitch === p.pitch ? 'on' : ''}`}
                            data-testid={`composer-pitch-${p.pitch}`}
                            style={{ background: p.hex }}
                            title={`${p.full} 소리 듣기`}
                            onClick={() => previewPitch(p.pitch)}
                          >
                            {p.pitch === 7 ? '도↑' : p.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row composer-row-full">
                    <span className="tool-label">
                      {playing ? '연주 중…' : '내 멜로디'}
                      <small> · {notes.length}개 음표 · {moodDef?.name ?? '포근한'} {moodDef?.bpm ?? 92} BPM</small>
                    </span>
                    <div className="composer-tip">
                      그리드 <b>칸을 톡톡</b> 누르면 그 음이 울리며 음표가 찍혀요. <b>같은 세로줄(박자)</b>에 다른 음을 더 누르면 <b>화음</b>이 돼요(한 칸에 3개까지). 같은 칸을 다시 누르면 지워져요.
                    </div>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="tool-group fashion-row composer-row-full">
                    <span className="tool-label">3단계 · 앨범 표지</span>
                    <HScroll className="fashion-tool-row" testId="composer-cover-row">
                      <div className="composer-cover-row">
                        {COMPOSER_COVERS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`composer-cover-card ${cover === c.id ? 'on' : ''}`}
                            data-testid={`composer-cover-${c.id}`}
                            aria-pressed={cover === c.id}
                            title={c.hint}
                            onClick={() => {
                              setCover(c.id);
                              sound.play('page');
                            }}
                          >
                            <WorkImg payload={{ ...payload, cover: c.id }} size={50} />
                            <span className="composer-cover-name">{c.name}</span>
                            {cover === c.id && (
                              <span className="thumb-check" aria-hidden="true">
                                <Icon name="check" size={11} strokeWidth={2.4} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row composer-row-full">
                    <span className="tool-label">
                      음표 스티커
                      {sticker !== 'none' && <small> · 미리보기 표지를 눌러 붙일 자리를 정해요</small>}
                    </span>
                    <HScroll className="fashion-tool-row" testId="composer-sticker-row">
                      <div className="composer-chip-row">
                        {COMPOSER_STICKERS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            className={`tool-chip composer-sticker-chip ${sticker === st.id ? 'on' : ''}`}
                            data-testid={`composer-sticker-${st.id}`}
                            aria-pressed={sticker === st.id}
                            title={st.name}
                            onClick={() => {
                              setSticker(st.id);
                              sound.play('stamp');
                            }}
                          >
                            {sticker === st.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            {st.id === 'none' ? '없음' : <span className="composer-sticker-glyph" style={{ color: st.hex }}>{st.glyph}</span>} {st.id === 'none' ? '' : st.name}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                  <div className="tool-group fashion-row composer-row-full">
                    <span className="tool-label">도장</span>
                    <HScroll className="fashion-tool-row" testId="composer-seal-row">
                      <div className="composer-chip-row">
                        {COMPOSER_SEALS.map((sd) => (
                          <button
                            key={sd.id}
                            type="button"
                            className={`tool-chip composer-seal-chip ${seal === sd.id ? 'on' : ''}`}
                            data-testid={`composer-seal-${sd.id}`}
                            aria-pressed={seal === sd.id}
                            title={sd.name}
                            onClick={() => {
                              if (seal === sd.id) {
                                setSeal(null);
                                setSealColor(undefined);
                              } else {
                                setSeal(sd.id);
                                setSealColor(sd.hex);
                              }
                              sound.play('stamp');
                            }}
                          >
                            {seal === sd.id && <Icon name="check" size={13} strokeWidth={2.4} />}
                            <span className="composer-seal-dot" style={{ background: sd.hex }} aria-hidden="true" /> {sd.name.replace(' 도장', '')}
                          </button>
                        ))}
                      </div>
                    </HScroll>
                  </div>
                </>
              )}
            </div>

            <div className="tool-actions fashion-actions farmer-actions composer-actions">
              <button className="btn btn-ghost btn-sm" data-testid="composer-undo-btn" disabled={!canUndo} onClick={undo}>
                <Icon name="undo" size={14} /> 되돌리기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="composer-clear-btn" disabled={!hasWork} onClick={clearAll}>
                <Icon name="trash" size={14} /> 전체 지우기
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="composer-quick-btn" onClick={quickComplete}>
                <Icon name="sparkle" size={14} /> 빠른 완성
              </button>
              <button
                className={`btn btn-sm composer-play-btn ${playing ? 'playing' : ''}`}
                data-testid="composer-play-btn"
                aria-pressed={playing}
                disabled={notes.length === 0 && !playing}
                onClick={togglePlay}
              >
                <Icon name={playing ? 'close' : 'play'} size={14} /> {playing ? '멈추기' : '내 곡 들어보기'}
              </button>
              {step === 1 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="composer-step-next" onClick={() => goStep(2)}>
                  다음: 음표 찍기 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 2 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="composer-step-next-2" onClick={() => goStep(3)}>
                  다음: 앨범 완성 <Icon name="arrowRight" size={16} />
                </button>
              )}
              {step === 3 && (
                <button className="btn btn-primary btn-lg tool-next complete-btn" data-testid="composer-complete-btn" onClick={onComplete}>
                  앨범 완성! <Icon name="sparkle" size={16} />
                </button>
              )}
            </div>
          </div>

          {missing && missing.length > 0 && (
            <div className="missing-card" data-testid="missing-card">
              <div className="missing-head">거의 다 됐어요!</div>
              <ul className="missing-list">
                {missing.map((m) => (
                  <li key={m.key}>
                    <Icon name={conditionIcon(m.key, condDefByKey.get(m.key)?.value)} size={15} /> <b>{m.label}</b> — {m.hint}
                  </li>
                ))}
              </ul>
              <div className="missing-note">나머지는 정말 마음대로 해도 돼요!</div>
              <div className="modal-actions">
                <button className="btn btn-primary btn-sm" onClick={() => setMissing(null)} data-testid="missing-ok-btn">
                  알겠어요!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {clearConfirm && (
        <Modal
          title="음표와 앨범 표지를 모두 비울까요?"
          icon="trash"
          onClose={() => setClearConfirm(false)}
          className="confirm-card"
          testId="composer-clear-confirm"
        >
          <p className="modal-text">
            지금 찍은 음표 {notes.length}개와 고른 표지·스티커·도장이 모두 처음 상태로 돌아가요.
          </p>
          <p className="modal-text soft">하나씩 되돌리고 싶으면 [되돌리기]를 눌러요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="composer-clear-cancel" onClick={() => setClearConfirm(false)}>
              그만두기
            </button>
            <button className="btn btn-rose" data-testid="composer-clear-confirm-btn" onClick={doClearAll}>
              <Icon name="trash" size={14} /> 모두 비우기
            </button>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="작곡하던 멜로디를 그만둘까요?"
          icon="music"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="work-exit-confirm"
        >
          <p className="modal-text">지금 나가면 찍은 음표와 고른 앨범 표지가 사라져요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="work-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 작곡하기
            </button>
            <button
              className="btn btn-rose"
              data-testid="work-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
                stopPlayback();
                useGame.getState().clearActivityDraft(draftKey);
                sound.play('whoosh');
                leaveBaker();
              }}
            >
              그만두기
            </button>
          </div>
        </Modal>
      )}

      <WorkResultModal
        open={checkOpen}
        jobId="composer"
        isFree={!!isFree}
        mission={mission}
        checks={checks}
        payload={payload}
        suggested={suggested}
        workName={workName}
        setWorkName={setWorkName}
        saved={saved}
        reward={reward}
        freeXp={freeXp}
        savingNow={savingNow}
        onSave={() => void doSave()}
        onAgain={() => void again()}
        onGotoInterior={() => {
          setCheckOpen(false);
          leaveBaker();
        }}
        onClose={() => {
          setCheckOpen(false);
          leaveBaker();
        }}
        onRework={() => {
          const wid = reward?.workId;
          if (wid) void openBaker('free', wid, 'composer');
        }}
        allowClose
        onEditClose={() => setCheckOpen(false)}
      />

      {limitOpen && (
        <WorksLimitModal
          jobLabel="별빛 음악실"
          onClose={limitClose}
          onContinue={limitContinue}
          onCleanup={limitCleanup}
        />
      )}
    </div>
  );
}

