import { Modal } from './common';
import { Icon } from './Icon';
import type { FarmerCodexEntry } from '../domain/types';
import { CROP_BY_ID, FARMER_BASE_CROPS, FARMER_HYBRIDS } from '../data/farmer';
import { assetUrl } from '../assets';

/**
 * 4차 개편 — 햇살 농장 「교배 도감」.
 *  기본 씨앗 6종은 처음부터 알고, 교배 작물 4종(달빛딸기는 숨은 희귀 품종)은 직접 교배해 발견해야 한다.
 */
export default function FarmerCodexModal({
  open,
  codex,
  onClose,
}: {
  open: boolean;
  codex: FarmerCodexEntry[];
  onClose: () => void;
}) {
  if (!open) return null;
  const entries = codex ?? [];
  const found = (crop: string) => entries.find((e) => e.crop === crop) ?? null;
  const foundCount = FARMER_HYBRIDS.filter((h) => found(h.id)).length;
  return (
    <Modal title="햇살 농장 교배 도감" icon="book" onClose={onClose} className="codex-card mg4-codex-card" testId="farmer-codex-modal">
      <div className="codex-summary" data-testid="farmer-codex-summary">
        <span className="codex-badge found">
          <Icon name="sprout" size={14} /> 발견한 교배 품종 <b>{foundCount}</b> / {FARMER_HYBRIDS.length}
        </span>
        <span className="codex-badge match">
          <Icon name="heart" size={14} /> 기본 씨앗 6종은 언제나 교배할 수 있어요
        </span>
      </div>
      <div className="mg4-codex-section-title">
        <Icon name="leaf" size={14} /> 기본 씨앗 6종
      </div>
      <div className="mg4-codex-grid base" data-testid="farmer-codex-base">
        {FARMER_BASE_CROPS.map((c) => (
          <div key={c.id} className="mg4-codex-item base" data-testid={`farmer-codex-base-${c.id}`}>
            <div className="mg4-codex-thumb">
              <img src={assetUrl(c.asset)} alt="" draggable={false} />
            </div>
            <div className="mg4-codex-info">
              <b>{c.name}</b>
              <small>{c.hint}</small>
            </div>
          </div>
        ))}
      </div>
      <div className="mg4-codex-section-title">
        <Icon name="sparkle" size={14} /> 교배 작물 — 두 씨앗을 만나게 해요
      </div>
      <div className="mg4-codex-grid" data-testid="farmer-codex-grid">
        {FARMER_HYBRIDS.map((h) => {
          const e = found(h.id);
          const asset = assetUrl(h.asset);
          if (!e) {
            return (
              <div key={h.id} className={`mg4-codex-item ${h.rare ? 'rare' : ''} locked`} data-testid={`farmer-codex-entry-${h.id}`} data-found="false">
                <div className="mg4-codex-thumb locked">
                  <img src={asset} alt="" draggable={false} />
                  <span className="mg4-codex-qmark" aria-hidden="true">?</span>
                </div>
                <div className="mg4-codex-info">
                  <b>??? {h.rare ? '· 숨은 희귀 품종' : ''}</b>
                  <small>{h.hintLine}</small>
                </div>
              </div>
            );
          }
          const aDef = CROP_BY_ID[e.a];
          const bDef = CROP_BY_ID[e.b];
          return (
            <div key={h.id} className={`mg4-codex-item ${h.rare ? 'rare' : ''}`} data-testid={`farmer-codex-entry-${h.id}`} data-found="true">
              <div className="mg4-codex-thumb">
                <img src={asset} alt={h.name} draggable={false} />
                {h.rare && (
                  <span className="codex-heart" aria-hidden="true">
                    <Icon name="star" size={12} />
                  </span>
                )}
              </div>
              <div className="mg4-codex-info">
                <b>
                  {h.name} {h.rare ? '★' : ''}
                </b>
                <small>
                  {aDef?.name ?? e.a} × {bDef?.name ?? e.b} · 발견 {e.count}번
                </small>
                <small>{h.desc}</small>
              </div>
            </div>
          );
        })}
      </div>
      <div className="codex-hints" data-testid="farmer-codex-hints">
        <div className="codex-hints-title">
          <Icon name="search" size={14} /> 교배 힌트
        </div>
        <ul>
          <li>주황 당근이 들어가면 알록달록 무지개당근이 태어나요.</li>
          <li>노란 옥수수가 다른 씨앗과 만나면 캔디옥수수가 태어나요.</li>
          <li>빨간 둥근 씨앗 두 가지(딸기·방울토마토)가 만나면 하트토마토가 태어나요.</li>
          <li>빨간 딸기와 해님 닮은 꽃이 만나면… 어쩌면 전설의 품종이?!</li>
        </ul>
      </div>
    </Modal>
  );
}
