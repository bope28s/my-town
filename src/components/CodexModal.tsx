import { useMemo } from 'react';
import type { VetCodexEntry, VetWorkPayload } from '../domain/types';
import { Modal } from './common';
import { Icon } from './Icon';
import { INGREDIENT_BY_ID, VET_CODEX_HINTS, VET_EFFECTS, VET_FORMS, VET_GRIND_LEVELS, VET_HEAT_BY_ID, VET_INGREDIENTS } from '../data/vet';
import { renderPotionCanvas } from '../render/vet';

/** 도감 한 칸용 영양제 미리보기 URL */
function potionThumb(entry: VetCodexEntry): string {
  const payload: VetWorkPayload = {
    kind: 'vet',
    animal: 'dog',
    clues: [],
    formula: { ingredients: entry.ingredients, main: entry.main, grind: entry.grind, heat: entry.heat },
    remedyName: entry.name,
    form: entry.form,
    formColor: entry.color,
    matched: entry.matched,
    reactionId: '',
    reactionTitle: entry.reactionTitle,
    reactionLine: '',
    card: 'heart',
  };
  return renderPotionCanvas(payload, 96).toDataURL('image/png');
}

export default function CodexModal({
  open,
  codex,
  onClose,
  shopName,
}: {
  open: boolean;
  codex: VetCodexEntry[];
  onClose: () => void;
  /** v2.0 — 사용자 가게 이름을 도감 제목에도 쓴다 */
  shopName?: string;
}) {
  const entries = useMemo(() => codex ?? [], [codex]);
  if (!open) return null;
  const matchedCount = entries.filter((e) => e.matched).length;
  return (
    <Modal title={`${shopName || "몽글 동물병원"} 도감`} icon="book" onClose={onClose} className="codex-card" testId="vet-codex-modal">
      <div className="codex-summary" data-testid="vet-codex-summary">
        <span className="codex-badge found">
          <Icon name="book" size={14} /> 발견한 영양제 <b>{entries.length}</b>가지
        </span>
        <span className="codex-badge match">
          <Icon name="heart" size={14} /> 단서를 모두 맞춘 영양제 <b>{matchedCount}</b>가지
        </span>
      </div>
      {entries.length === 0 ? (
        <div className="codex-empty" data-testid="vet-codex-empty">
          <Icon name="sparkle" size={22} />
          <p>아직 도감이 비어 있어요. 첫 영양제를 조제하면 여기에 차곡차곡 기록돼요!</p>
        </div>
      ) : (
        <div className="codex-grid" data-testid="vet-codex-grid">
          {entries.map((e) => (
            <div key={e.key} className={`codex-item ${e.matched ? 'matched' : ''}`} data-testid={`codex-entry-${e.key}`}>
              <div className="codex-thumb">
                <img src={potionThumb(e)} alt="" draggable={false} />
                {e.matched && (
                  <span className="codex-heart" aria-hidden="true">
                    <Icon name="heart" size={12} />
                  </span>
                )}
              </div>
              <div className="codex-info">
                <b>{e.name}</b>
                <small>
                  {VET_FORMS[e.form]?.name} · {e.ingredients.map((id) => INGREDIENT_BY_ID[id]?.name ?? id).join('+')}
                </small>
                <small>
                  {VET_GRIND_LEVELS[Math.min(3, e.grind)]?.name} 빻기 · {VET_HEAT_BY_ID[e.heat]?.name} · ×{e.count}
                </small>
                <em>「{e.reactionTitle}」</em>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="codex-hints" data-testid="vet-codex-hints">
        <div className="codex-hints-title">
          <Icon name="search" size={14} /> 아직 못 만난 재료의 비밀
        </div>
        <ul>
          {VET_CODEX_HINTS.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <div className="codex-ingredients">
          {VET_INGREDIENTS.map((ing) => (
            <span key={ing.id} className="codex-ing-chip" title={ing.hint}>
              <i style={{ background: ing.color }} /> {ing.emoji} {ing.name} <small>{VET_EFFECTS[ing.tag].label}</small>
            </span>
          ))}
        </div>
      </div>
    </Modal>
  );
}
