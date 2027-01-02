import { useEffect, useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal } from './common';
import { Icon } from './Icon';
import { tableauById, composeTableau, type ComposedTableau } from '../domain/tableaux';
import { renderTableauSceneCanvas, hasTableauClayToken } from '../render/tableau';
import { renderWorkTransparentCanvas, workPayloadOf, workPlacedJobIds } from '../render/works';
import { workJobAssetsReady, residentComboReady } from '../assets';
import { getResidentSprite } from '../render/resident';
import { greeterOfShop, protagonistOf } from '../domain/firstJob';
import { playComposerMelody } from '../audio/composerMelody';
import { sound } from '../audio/sound';
import type { SavedTableauParticipant } from '../domain/types';

/**
 * v3.0 (Phase 4 · 축 2) — ‘그날의 한 컷’ 다시 보기 모달.
 *
 * · 16:9 장면: 템플릿 배경 + 고정 소품 + **참여한 가게의 작품·크루만** 그린다(빈 슬롯·점선 없음).
 * · 1개 가게만 참여한 한 컷도 장면 중심에 그 작품이 크게 놓인 완성된 그림이 된다.
 * · 자막 칩도 참여한 작품에만 붙는다 — 칩 개수 = 참여 가게 수.
 * · 원본 작품을 지웠으면 저장된 미니 토큰 카드로 그려 장면이 그대로 남는다.
 * · 667×320에서도 스크롤 없이 장면·자막·닫기 버튼이 보이도록 CSS로 높이를 묶는다.
 */
export default function TableauScene() {
  const data = useGame((s) => s.data);
  const tableauViewId = useGame((s) => s.tableauViewId);
  const closeTableau = useGame((s) => s.closeTableau);
  const [playing, setPlaying] = useState(false);

  const tableau = useMemo(() => (data && tableauViewId ? tableauById(data, tableauViewId) : null), [data, tableauViewId]);
  useEffect(() => {
    setPlaying(false);
  }, [tableauViewId]);

  if (!data || !tableauViewId || !tableau) return null;

  const composed: ComposedTableau = composeTableau(tableau.templateId, tableau.participants);

  const workCanvases = new Map<string, HTMLCanvasElement | null>();
  const workCanvasOf = (p: SavedTableauParticipant): HTMLCanvasElement | null => {
    if (!p.workId) return null;
    if (workCanvases.has(p.workId)) return workCanvases.get(p.workId) ?? null;
    let out: HTMLCanvasElement | null = null;
    const w = data.works.find((x) => x.id === p.workId);
    const payload = w ? workPayloadOf(w) : null;
    const need = w && payload ? [w.jobId, ...workPlacedJobIds(payload)] : null;
    if (w && payload && need && need.every((j) => workJobAssetsReady(j))) {
      try {
        out = renderWorkTransparentCanvas(payload, 180);
      } catch {
        out = null;
      }
    }
    workCanvases.set(p.workId, out);
    return out;
  };
  // 실작품 그림이 없어 대체 토큰 스티커로 그려지는 참여 가게 수(검증용 속성)
  const tokenCount = composed.items.filter((it) => !workCanvasOf(it.participant)).length;
  // 그중 글자 스티커 대신 3D 클레이 그림(빵집 미니 케이크·작곡가 음표)으로 그려지는 토큰 수
  const clayTokenCount = composed.items.filter((it) => !workCanvasOf(it.participant) && hasTableauClayToken(it.participant.jobId)).length;

  const crewCanvasOf = (p: SavedTableauParticipant): HTMLCanvasElement | null => {
    const r = greeterOfShop(data, p.jobId as never);
    if (!r || r.id === protagonistOf(data)?.id) return null;
    if (!residentComboReady(r.appearance)) return null;
    try {
      return getResidentSprite(r.appearance, false, null).canvas;
    } catch {
      return null;
    }
  };

  const guideName = composed.hostKind === 'birthday' ? '토토' : composed.hostKind === 'concert' ? '미나' : null;
  const hostRes = guideName ? data.residents.find((r) => r.isGuide && r.name === guideName) ?? null : null;
  const hostCanvas = hostRes && residentComboReady(hostRes.appearance) ? getResidentSprite(hostRes.appearance, false, null).canvas : null;

  let dataUrl = '';
  try {
    const canvas = renderTableauSceneCanvas(composed, { workCanvasOf, crewCanvasOf, hostCanvas, showCrews: true });
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    dataUrl = '';
  }

  const composerParticipant = composed.items.find((it) => it.participant.jobId === 'composer') ?? null;
  const composerWork = composerParticipant
    ? (composerParticipant.participant.workId ? data.works.find((w) => w.id === composerParticipant.participant.workId) : undefined) ??
      [...data.works].filter((w) => w.jobId === 'composer').sort((a, b) => b.createdAt - a.createdAt)[0]
    : undefined;
  const composerPayload = composerWork ? workPayloadOf(composerWork) : null;
  const canPlay = !!composerPayload && composerPayload.kind === 'composer' && composerPayload.notes.length > 0;

  const playMelody = () => {
    if (!composerPayload || composerPayload.kind !== 'composer') return;
    sound.stopMelody();
    playComposerMelody(composerPayload, { maxNotes: 16, gain: 0.8 });
    setPlaying(true);
    window.setTimeout(() => setPlaying(false), 2400);
  };

  return (
    <Modal
      title={`${tableau.title} · ${tableau.day}일차 한 컷`}
      icon="celebrate"
      onClose={closeTableau}
      className="tableau-modal"
      testId="tableau-modal"
    >
      <div className="tableau-stage-wrap">
        <div
          className="tableau-stage"
          data-testid="tableau-stage"
          data-template={tableau.templateId}
          data-host={composed.hostKind}
          data-participants={composed.participantCount}
          data-empty-slots="0"
          data-token-count={tokenCount}
          data-clay-token-count={clayTokenCount}
        >
          {dataUrl ? (
            <img className="tableau-canvas" src={dataUrl} alt={`${tableau.title} 한 컷 장면`} data-testid="tableau-canvas" draggable={false} />
          ) : (
            <div className="tableau-canvas tableau-canvas-fallback" data-testid="tableau-canvas-fallback" aria-label={`${tableau.title} 한 컷`} />
          )}
        </div>

        {/* 자막 칩은 참여한 작품에만 — 개수 = 참여 가게 수 (빈 칩 없음) */}
        <div className="tableau-captions" data-testid="tableau-captions" data-count={composed.items.length}>
          {composed.items.map((it) => (
            <span key={it.participant.jobId} className="tableau-caption-chip" data-testid="tableau-caption" data-job={it.participant.jobId}>
              <Icon name="sparkle" size={11} /> {it.captionLine}
            </span>
          ))}
        </div>

        <div className="tableau-foot" data-testid="tableau-meta">
          <span className="tableau-meta-chip">
            <Icon name="heart" size={12} /> 참여한 가게 <b data-testid="tableau-participant-count">{composed.participantCount}</b>곳
          </span>
          {tableau.hostName && (
            <span className="tableau-meta-chip soft">
              <Icon name="user" size={12} /> {tableau.hostName}
            </span>
          )}
          {canPlay && (
            <button type="button" className="btn btn-sage btn-sm tableau-play-btn" data-testid="tableau-play" onClick={playMelody}>
              <Icon name="music" size={13} /> {playing ? '이 곡이 울려 퍼져요…' : '이 곡 듣기'}
            </button>
          )}
        </div>
        <p className="tableau-line" data-testid="tableau-line">
          {tableau.extraLine ?? composed.extraLine}
        </p>
      </div>
      <div className="modal-actions tableau-actions">
        <button type="button" className="btn btn-primary" data-testid="tableau-close" onClick={() => { sound.play('tap'); closeTableau(); }}>
          <Icon name="check" size={14} /> 닫기
        </button>
      </div>
    </Modal>
  );
}
