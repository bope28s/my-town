import { useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { CoinPill, Modal, TopBar, WorkImg, XpPill, formatShortDate } from '../components/common';
import { Icon } from '../components/Icon';
import type { BakerWorkPayload, Work } from '../domain/types';
import { sound } from '../audio/sound';

function workPayload(w: Work): BakerWorkPayload | null {
  const p = w.payload as unknown as BakerWorkPayload;
  return p && p.kind === 'baker' ? p : null;
}

export default function AlbumScreen() {
  const data = useGame((s) => s.data);
  const goVillage = useGame((s) => s.goVillage);
  const enterInterior = useGame((s) => s.enterInterior);
  const openBaker = useGame((s) => s.openBaker);
  const openModal = useGame((s) => s.openModal);
  const renameWork = useGame((s) => s.renameWork);
  const deleteWork = useGame((s) => s.deleteWork);
  const setToast = useGame((s) => s.setToast);
  const [openId, setOpenId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reuseConfirmId, setReuseConfirmId] = useState<string | null>(null);

  const works = useMemo(() => (data ? [...data.works].sort((a, b) => b.createdAt - a.createdAt) : []), [data]);
  if (!data) return null;
  const baker = data.jobProgress.find((p) => p.jobId === 'baker');
  const opened = openId ? works.find((w) => w.id === openId) ?? null : null;
  const openedPayload = opened ? workPayload(opened) : null;

  const openDetail = (w: Work) => {
    sound.play('page');
    setOpenId(w.id);
    setNameDraft(w.title);
    setConfirmDelete(false);
    setReuseConfirmId(null);
  };

  return (
    <div className="screen album-screen" data-testid="album-screen">
      <TopBar
        left={
          <>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="album-village-btn"
              onClick={() => {
                sound.play('whoosh');
                goVillage();
              }}
            >
              <Icon name="arrowLeft" size={15} /> <span>마을로</span>
            </button>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="album-interior-btn"
              onClick={() => {
                sound.play('page');
                enterInterior();
              }}
            >
              <Icon name="bread" size={15} /> <span>빵집으로</span>
            </button>
            <span className="hud-village">
              <Icon name="book" size={16} /> 내 작품 앨범
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={baker} compact />
            <span className="hud-badge" data-testid="album-count">
              <Icon name="palette" size={13} /> {works.length}개
            </span>
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-primary" data-testid="album-new-free-btn" onClick={() => void openBaker('free')}>
              <Icon name="palette" size={18} />
              <span className="hud-btn-label">자유 창작</span>
            </button>
            <button className="btn btn-hud btn-ghost" onClick={() => openModal('settings')}>
              <Icon name="settings" size={18} />
              <span className="hud-btn-label">설정</span>
            </button>
          </>
        }
      />

      <main className="album-body">
        {works.length === 0 ? (
          <div className="album-empty" data-testid="album-empty">
            <div className="album-empty-emoji" aria-hidden="true">
              <Icon name="cake" size={52} strokeWidth={1.2} />
            </div>
            <h2 className="album-empty-title">아직 만든 작품이 없어요</h2>
            <p className="album-empty-sub">빵집에서 첫 쿠키를 만들면 여기에 차곡차곡 모여요!</p>
            <button className="btn btn-primary btn-lg" data-testid="album-empty-go" onClick={() => enterInterior()}>
              <Icon name="strawberry" size={17} /> 빵집에서 첫 쿠키 만들기
            </button>
          </div>
        ) : (
          <>
            <div className="album-note">
              <Icon name="info" size={15} /> 작품을 누르면 크게 보고, 이름을 바꾸거나 <b>다시 꺼내 꾸밀 수 있어요!</b>
            </div>
            <div className="work-grid" data-testid="work-grid">
              {works.map((w, idx) => {
                const p = workPayload(w);
                return (
                  <button key={w.id} className="work-card" data-testid={`work-card-${idx}`} onClick={() => openDetail(w)}>
                    <div className="work-card-img">{p ? <WorkImg payload={p} size={132} /> : <span className="work-missing"><Icon name="palette" size={36} /></span>}</div>
                    <div className="work-card-title">{w.title}</div>
                    <div className="work-card-meta">
                      <span>
                        <Icon name="bread" size={12} /> 제빵사
                      </span>
                      <span>{formatShortDate(w.createdAt)}</span>
                    </div>
                    <span className="work-card-open">
                      눌러서 크게 보기 <Icon name="eye" size={12} />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="album-limit">작품 {works.length} / 200개 · 기기에 자동 저장돼요</div>
          </>
        )}
      </main>

      {opened && openedPayload && (
        <Modal title="내가 만든 작품" icon="palette" onClose={() => setOpenId(null)} className="work-detail-card" testId="work-detail-modal">
          <div className="work-detail-layout">
            <div className="work-detail-preview">
              <WorkImg payload={openedPayload} size={196} />
            </div>
            <div className="work-detail-info">
              <div className="work-detail-meta">
                <Icon name="bread" size={13} /> 제빵사 · {formatShortDate(opened.createdAt)} · {formatShortDate(opened.updatedAt)} 저장
              </div>
              <label className="opt-label" htmlFor="work-rename-input">
                <Icon name="pencil" size={15} /> 작품 이름
              </label>
              <div className="name-field">
                <input
                  id="work-rename-input"
                  className="text-input"
                  data-testid="work-rename-input"
                  value={nameDraft}
                  maxLength={24}
                  onChange={(e) => setNameDraft(e.target.value)}
                />
                <button
                  className="btn btn-sage btn-sm"
                  data-testid="work-rename-save"
                  disabled={!nameDraft.trim() || nameDraft.trim() === opened.title}
                  onClick={async () => {
                    await renameWork(opened.id, nameDraft);
                    sound.play('select');
                    setToast('작품 이름을 바꿨어요!', 'check', 'good');
                  }}
                >
                  이름 저장
                </button>
              </div>
              <div className="work-detail-actions">
                <button
                  className="btn btn-primary"
                  data-testid="work-reuse-btn"
                  onClick={() => {
                    if (!data.settings.tutorialState.includes('reuse-guided')) {
                      setReuseConfirmId(opened.id);
                    } else {
                      setOpenId(null);
                      void openBaker('free', opened.id);
                    }
                  }}
                >
                  <Icon name="refresh" size={16} /> 이 작품으로 다시 꾸미기
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  data-testid="work-delete-btn"
                  onClick={() => {
                    sound.play('tap');
                    setConfirmDelete(true);
                  }}
                >
                  <Icon name="trash" size={14} /> 앨범에서 지우기
                </button>
              </div>
              {confirmDelete && (
                <div className="delete-confirm" data-testid="delete-confirm">
                  <p>「{opened.title}」을(를) 앨범에서 지울까요? 되돌릴 수 없어요.</p>
                  <div className="modal-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                      그만두기
                    </button>
                    <button
                      className="btn btn-rose btn-sm"
                      data-testid="work-delete-confirm"
                      onClick={async () => {
                        sound.play('remove');
                        await deleteWork(opened.id);
                        setOpenId(null);
                        setConfirmDelete(false);
                        setToast('작품을 앨범에서 지웠어요.', 'trash', 'info');
                      }}
                    >
                      <Icon name="trash" size={14} /> 지우기
                    </button>
                  </div>
                </div>
              )}
              <p className="result-note">
                다시 꾸미기를 누르면 이 작품의 모양·크림·토핑을 그대로 불러와서 이어서 꾸밀 수 있어요. (원래 작품은 그대로 남아요!)
              </p>
            </div>
          </div>
        </Modal>
      )}

      {reuseConfirmId && (
        <Modal
          title="이 작품으로 다시 꾸며 볼까요?"
          icon="refresh"
          onClose={() => setReuseConfirmId(null)}
          className="confirm-card"
        >
          <p className="modal-text">
            이 작품의 <b>모양·반죽색·크림·토핑</b>을 그대로 불러와 자유롭게 이어서 꾸밀 수 있어요. 원래 작품은 앨범에 그대로 남아요!
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setReuseConfirmId(null)}>
              그만두기
            </button>
            <button
              className="btn btn-primary"
              data-testid="work-reuse-confirm"
              onClick={() => {
                const id = reuseConfirmId;
                setReuseConfirmId(null);
                setOpenId(null);
                void openBaker('free', id).then(() => {
                  const cur = useGame.getState().data;
                  if (cur && !cur.settings.tutorialState.includes('reuse-guided')) {
                    void useGame.getState().updateSettings({ tutorialState: [...cur.settings.tutorialState, 'reuse-guided'] });
                  }
                });
              }}
            >
              <Icon name="refresh" size={15} /> 다시 꾸미기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
