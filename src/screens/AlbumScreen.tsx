import { useMemo, useState, useRef, useEffect } from 'react';
import { activityDraftKey, useGame } from '../store/gameStore';
import { CoinPill, Modal, TopBar, WorkImg, XpPill, AvatarImg, formatShortDate } from '../components/common';
import { Icon, jobIcon } from '../components/Icon';
import type { ComposerWorkPayload, FashionWorkPayload, JobId, Work } from '../domain/types';
import { JOB_BY_ID, GROWABLE_JOB_IDS } from '../data/jobs';
import { hasShopForJob, primaryShopJobId } from '../domain/logic';
import { MAX_PLAZA_DISPLAY, plazaDisplayIdsOf, wearingResidentsOf } from '../domain/villageEvents';
import { workPayloadOf } from '../render/works';
import { memoryCountOf } from '../domain/villageMemory';
import MemoryBook from '../components/MemoryBook';
import { sound } from '../audio/sound';
import { playComposerMelody, type PlayComposerMelodyResult } from '../audio/composerMelody';
import { josa } from '../domain/josa';

type Filter = 'all' | JobId;

export default function AlbumScreen() {
  const data = useGame((s) => s.data);
  const activeJobId = useGame((s) => s.activeJobId);
  const goVillage = useGame((s) => s.goVillage);
  const enterInterior = useGame((s) => s.enterInterior);
  const openBaker = useGame((s) => s.openBaker);
  const openModal = useGame((s) => s.openModal);
  const renameWork = useGame((s) => s.renameWork);
  const deleteWork = useGame((s) => s.deleteWork);
  const setToast = useGame((s) => s.setToast);
  const bakerSession = useGame((s) => s.baker);
  const togglePlazaWork = useGame((s) => s.togglePlazaWork);
  const wearWorkOn = useGame((s) => s.wearWorkOn);
  const activityDrafts = useGame((s) => s.activityDrafts);
  const albumReturnToActivity = useGame((s) => s.albumReturnToActivity);
  const returnToActivityFromAlbum = useGame((s) => s.returnToActivityFromAlbum);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reuseConfirmId, setReuseConfirmId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  // v3 5단계: 앨범 탭 — 내 작품 / 마을 추억첩
  const [albumTab, setAlbumTab] = useState<'works' | 'memory'>('works');
  // v3 8단계: 작곡가 작품 [▶ 곡 들어보기] 재생 상태
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playHandleRef = useRef<PlayComposerMelodyResult | null>(null);
  const stopAlbumMelody = () => {
    playHandleRef.current?.stop();
    playHandleRef.current = null;
    sound.stopMelody();
    setPlayingId(null);
  };
  useEffect(() => () => {
    playHandleRef.current?.stop();
  }, []);
  const toggleAlbumMelody = (w: Work, cp: ComposerWorkPayload) => {
    if (playingId === w.id) {
      stopAlbumMelody();
      sound.play('tap');
      return;
    }
    stopAlbumMelody();
    sound.play('select');
    setPlayingId(w.id);
    const handle = playComposerMelody(cp, {
      onEnd: () => {
        playHandleRef.current = null;
        setPlayingId((cur) => (cur === w.id ? null : cur));
      },
    });
    playHandleRef.current = handle;
    if (handle.notes === 0) setPlayingId(null);
  };

  const works = useMemo(() => (data ? [...data.works].sort((a, b) => b.createdAt - a.createdAt) : []), [data]);
  if (!data) return null;
  // 현재 열린 가게 — 아직 안 지은 가게를 가리키면 실제로 지어진 첫 가게로 바꾼다
  const currentJobId: JobId = primaryShopJobId(data, activeJobId);
  const currentJobBuilt = hasShopForJob(data, currentJobId);
  const currentJobDef = JOB_BY_ID[currentJobId];
  const residentName = (id?: string | null) => (id ? data.residents.find((r) => r.id === id)?.name ?? null : null);
  // 진행 중인 작업(초안)이 있으면 '마을로' 나가기 전에 확인한다 (앨범 왕복 자체는 작업을 버리지 않는다)
  const activeDraftKey = bakerSession ? activityDraftKey(activeJobId, bakerSession) : null;
  const activeDraft = activeDraftKey ? activityDrafts[activeDraftKey] : undefined;
  const hasActiveDraft = !!activeDraft;
  const activeJob = data.jobProgress.find((p) => p.jobId === activeJobId);
  // 만들던 화면으로 돌아가는 버튼 이름과 나가기 확인 문구를 같은 말로 맞춘다 — 초안이 있으면 앨범을 어디서 열었든 이 버튼은 만들던 화면으로 돌아간다
  const canReturnToActivity = !!(bakerSession && hasActiveDraft);
  const backToActivityLabel = canReturnToActivity ? '만들던 화면으로' : `${currentJobDef?.name ?? '가게'}로`;
  const shownWorks = filter === 'all' ? works : works.filter((w) => w.jobId === filter);
  const opened = openId ? works.find((w) => w.id === openId) ?? null : null;
  const openedPayload = opened ? workPayloadOf(opened) : null;
  const openedJob = opened ? JOB_BY_ID[opened.jobId] : null;
  const plazaIds = data ? plazaDisplayIdsOf(data.village) : [];
  const memoryCount = memoryCountOf(data);
  // v3 3단계: 부티크 옷이면 입고 있는 주민·미리보기용 WornLook
  const openedWorn = opened && opened.jobId === 'fashion' && openedPayload && openedPayload.kind === 'fashion'
    ? { id: opened.id, payload: openedPayload as FashionWorkPayload }
    : null;
  const wearTargets = data ? data.residents.filter((r) => !r.isGuide) : [];

  const openDetail = (w: Work) => {
    stopAlbumMelody();
    sound.play('page');
    setOpenId(w.id);
    setNameDraft(w.title);
    setConfirmDelete(false);
    setReuseConfirmId(null);
  };

  const startReuse = (w: Work) => {
    if (!hasShopForJob(data, w.jobId)) {
      sound.play('softError');
      setToast('아직 문을 열지 않은 가게의 작품이에요. 그 가게를 지은 뒤 다시 꾸밀 수 있어요!', 'lock', 'soft');
      return;
    }
    setOpenId(null);
    void openBaker('free', w.id, w.jobId);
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
                if (hasActiveDraft) {
                  sound.play('tap');
                  setExitConfirm(true);
                  return;
                }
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
                // 만들던 작업 화면으로 바로 돌아가 초안을 이어서 저장한다
                if (canReturnToActivity) returnToActivityFromAlbum();
                else enterInterior(currentJobId);
              }}
            >
              <Icon name={jobIcon(currentJobId)} size={15} />{' '}
              <span>{backToActivityLabel}</span>
            </button>
            <span className="hud-village">
              <Icon name="book" size={16} /> 내 작품 앨범
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={activeJob} compact />
            <span className="hud-badge" data-testid="album-count">
              <Icon name="palette" size={13} /> {works.length}개
            </span>
          </>
        }
        right={
          <>
            <button
              className="btn btn-hud btn-primary"
              data-testid="album-new-free-btn"
              disabled={!currentJobBuilt}
              onClick={() => void openBaker('free', null, currentJobId)}
            >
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
        <div className="album-tabs" role="tablist" aria-label="앨범 보기">
          <button
            role="tab"
            aria-selected={albumTab === 'works'}
            className={`album-tab ${albumTab === 'works' ? 'on' : ''}`}
            data-testid="album-tab-works"
            onClick={() => {
              sound.play('tap');
              setAlbumTab('works');
            }}
          >
            <Icon name="palette" size={16} /> 내 작품 앨범 <small>{works.length}</small>
          </button>
          <button
            role="tab"
            aria-selected={albumTab === 'memory'}
            className={`album-tab ${albumTab === 'memory' ? 'on' : ''}`}
            data-testid="album-tab-memory"
            onClick={() => {
              sound.play('page');
              setAlbumTab('memory');
            }}
          >
            <Icon name="book" size={16} /> 마을 추억첩 <small data-testid="memory-count-badge">{memoryCount}</small>
          </button>
        </div>
        {albumTab === 'memory' ? (
          <MemoryBook />
        ) : works.length === 0 ? (
          <div className="album-empty" data-testid="album-empty">
            <div className="album-empty-emoji" aria-hidden="true">
              <Icon name="cake" size={52} strokeWidth={1.2} />
            </div>
            <h2 className="album-empty-title">아직 만든 작품이 없어요</h2>
            <p className="album-empty-sub">가게에서 첫 작품을 만들면 여기에 차곡차곡 모여요!</p>
            <button
              className="btn btn-primary btn-lg"
              data-testid="album-empty-go"
              data-job={currentJobId}
              disabled={!currentJobBuilt}
              onClick={() => enterInterior(currentJobId)}
            >
              <Icon name={jobIcon(currentJobId)} size={17} /> {currentJobDef?.name ?? '가게'}에서 첫 작품 만들기
            </button>
            {!currentJobBuilt && (
              <p className="album-empty-lock" data-testid="album-empty-lock">
                아직 지어진 가게가 없어요. 마을 빈터에 가게를 먼저 지어 주세요!
              </p>
            )}
          </div>
        ) : (
          <>
            {albumReturnToActivity && (
              <div className="album-return-note" data-testid="album-return-note">
                <Icon name="warn" size={15} /> 하나를 지우고 왼쪽 위 <b>만들던 화면으로</b>를 누르면, 만들던 작품을 그대로 이어서 저장할 수 있어요!
              </div>
            )}
            <div className="album-note">
              <Icon name="info" size={15} /> 작품을 누르면 크게 보고, 이름을 바꾸거나 <b>다시 꺼내 꾸밀 수 있어요!</b>
            </div>
            <div className="album-filter" role="group" aria-label="직업별 작품 보기">
              <button
                className={`chip sm ${filter === 'all' ? 'on' : ''}`}
                data-testid="album-filter-all"
                aria-pressed={filter === 'all'}
                onClick={() => { sound.play('tap'); setFilter('all'); }}
              >
                전체 {works.length}
              </button>
              {GROWABLE_JOB_IDS.map((jid) => {
                const n = works.filter((w) => w.jobId === jid).length;
                return (
                  <button
                    key={jid}
                    className={`chip sm ${filter === jid ? 'on' : ''}`}
                    data-testid={`album-filter-${jid}`}
                    aria-pressed={filter === jid}
                    onClick={() => { sound.play('tap'); setFilter(jid); }}
                  >
                    <Icon name={jobIcon(jid)} size={13} /> {JOB_BY_ID[jid].name} {n}
                  </button>
                );
              })}
            </div>
            <div className="work-grid" data-testid="work-grid">
              {shownWorks.map((w, idx) => {
                const p = workPayloadOf(w);
                return (
                  <button key={w.id} className="work-card" data-testid={`work-card-${idx}`} data-job={w.jobId} onClick={() => openDetail(w)}>
                    <div className="work-card-img">{p ? <WorkImg payload={p} size={132} /> : <span className="work-missing"><Icon name="palette" size={36} /></span>}</div>
                    <div className="work-card-title">{w.title}</div>
                    <div className="work-card-meta">
                      <span>
                        <Icon name={jobIcon(w.jobId)} size={12} /> {JOB_BY_ID[w.jobId]?.name ?? '작품'}
                      </span>
                      <span>{formatShortDate(w.createdAt)}</span>
                    </div>
                    {residentName(w.giftedTo) && (
                      <span className="work-card-gift" data-testid={`work-card-gift-${idx}`}>
                        <Icon name="gift" size={11} /> {residentName(w.giftedTo)}에게 선물함
                      </span>
                    )}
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
        <Modal
          title="내가 만든 작품"
          icon="palette"
          onClose={() => {
            stopAlbumMelody();
            setOpenId(null);
          }}
          className="work-detail-card"
          testId="work-detail-modal"
        >
          <div className="work-detail-layout">
            <div className="work-detail-preview">
              <WorkImg payload={openedPayload} size={196} />
              {openedPayload.kind === 'composer' && (
                <button
                  type="button"
                  className={`btn btn-sm composer-play-btn work-detail-listen ${playingId === opened.id ? 'playing' : ''}`}
                  data-testid="work-listen-btn"
                  aria-pressed={playingId === opened.id}
                  onClick={() => toggleAlbumMelody(opened, openedPayload as ComposerWorkPayload)}
                >
                  <Icon name={playingId === opened.id ? 'close' : 'play'} size={14} /> {playingId === opened.id ? '멈추기' : '곡 들어보기'}
                </button>
              )}
            </div>
            <div className="work-detail-info">
              <div className="work-detail-meta">
                <Icon name={jobIcon(opened.jobId)} size={13} /> {openedJob?.name ?? '작품'} · {formatShortDate(opened.createdAt)} · {formatShortDate(opened.updatedAt)} 저장
              </div>
              {residentName(opened.giftedTo) && (
                <div className="work-detail-gift" data-testid="work-detail-gift">
                  <Icon name="gift" size={14} /> {residentName(opened.giftedTo)}에게 선물함
                </div>
              )}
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
                      startReuse(opened);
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
              <div className="work-town-section" data-testid="work-town-section">
                <div className="work-town-title">
                  <Icon name="sparkle" size={14} /> 마을에 보여 주기
                </div>
                <div className="work-town-actions">
                  <button
                    className={`btn btn-sm ${plazaIds.includes(opened.id) ? 'btn-sage' : 'btn-ghost'}`}
                    data-testid="work-plaza-btn"
                    data-on={plazaIds.includes(opened.id) ? 'true' : 'false'}
                    onClick={() => {
                      void togglePlazaWork(opened.id).then((r) => {
                        if (r.ok) setToast(r.on ? `광장에 전시했어요! (${r.count}/${MAX_PLAZA_DISPLAY})` : '광장에서 내렸어요.', r.on ? 'flower' : 'info', r.on ? 'good' : 'info');
                        else if (r.reason === 'full') setToast(`광장에는 작품을 ${MAX_PLAZA_DISPLAY}개까지 전시할 수 있어요! 하나를 내리고 다시 해 봐요.`, 'info', 'soft');
                      });
                    }}
                  >
                    <Icon name={plazaIds.includes(opened.id) ? 'check' : 'flower'} size={14} />{' '}
                    {plazaIds.includes(opened.id) ? `광장에 전시 중 (${plazaIds.length}/${MAX_PLAZA_DISPLAY})` : '마을 광장에 전시하기'}
                  </button>
                  <span className="work-town-note">광장 전시 {plazaIds.length}/{MAX_PLAZA_DISPLAY}</span>
                </div>
                {openedWorn && (
                  <div className="work-wear-section" data-testid="work-wear-section">
                    <div className="work-wear-title">
                      <Icon name="hanger" size={14} /> 누가 이 옷을 입어 볼까요?
                    </div>
                    <div className="work-wear-row">
                      {wearTargets.map((r) => {
                        const wearingThis = r.wornWorkId === opened.id;
                        const otherWorn = r.wornWorkId && r.wornWorkId !== opened.id ? data.works.find((w) => w.id === r.wornWorkId) : null;
                        return (
                          <button
                            key={r.id}
                            className={`work-wear-resident ${wearingThis ? 'on' : ''}`}
                            data-testid={`wear-resident-${r.id}`}
                            data-wearing={wearingThis ? 'true' : 'false'}
                            onClick={() => {
                              void wearWorkOn(r.id, wearingThis ? null : opened.id).then((res) => {
                                if (res.ok) setToast(wearingThis ? `${r.name}의 기본 옷으로 돌아갔어요!` : `${r.name}에게 「${opened.title}」${josa(opened.title, '을/를')} 입혔어요!`, 'hanger', 'good');
                              });
                            }}
                          >
                            <AvatarImg appearance={r.appearance} size={44} worn={wearingThis ? null : openedWorn} />
                            <span className="work-wear-name">{r.name}</span>
                            <span className="work-wear-state">
                              {wearingThis ? '입는 중 · 벗기기' : otherWorn ? `「${otherWorn.title}」 입는 중` : '입히기'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {wearingResidentsOf(data, opened.id).length > 0 && (
                      <div className="work-wear-note" data-testid="work-wear-note">
                        <Icon name="check" size={12} /> 지금{' '}
                        {(() => {
                          const names = wearingResidentsOf(data, opened.id).map((r) => r.name);
                          return names.length > 1 ? `${names.join(', ')} 친구들이` : `${names[0] ?? ''}${josa(names[0] ?? '', '이/가')}`;
                        })()}{' '}
                        입고 마을·가게를 걸어 다녀요!
                      </div>
                    )}
                  </div>
                )}
              </div>
              {confirmDelete && (
                <div className="delete-confirm" data-testid="delete-confirm">
                  <p>「{opened.title}」{josa(opened.title, '을/를')} 앨범에서 지울까요? 되돌릴 수 없어요.</p>
                  <div className="modal-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                      그만두기
                    </button>
                    <button
                      className="btn btn-rose btn-sm"
                      data-testid="work-delete-confirm"
                      onClick={async () => {
                        sound.play('remove');
                        stopAlbumMelody();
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
                다시 꾸미기를 누르면 이 작품의 모습을 그대로 불러와서 이어서 꾸밀 수 있어요. (원래 작품은 그대로 남아요!)
              </p>
            </div>
          </div>
        </Modal>
      )}

      {exitConfirm && (
        <Modal
          title="만들던 작품을 그만둘까요?"
          icon="palette"
          onClose={() => setExitConfirm(false)}
          className="confirm-card"
          testId="album-exit-confirm"
        >
          <p className="modal-text">마을로 나가면 지금 만들던 작품이 사라져요. 이어서 만들려면 '<b>{backToActivityLabel}</b>' 를 눌러 주세요.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" data-testid="album-exit-cancel" onClick={() => setExitConfirm(false)}>
              계속 만들기
            </button>
            <button
              className="btn btn-rose"
              data-testid="album-exit-confirm-btn"
              onClick={() => {
                setExitConfirm(false);
                sound.play('whoosh');
                goVillage();
              }}
            >
              그만두기
            </button>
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
            이 작품을 그대로 불러와 자유롭게 이어서 꾸밀 수 있어요. 원래 작품은 앨범에 그대로 남아요!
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
                const target = works.find((w) => w.id === id);
                const cur = useGame.getState().data;
                if (cur && !cur.settings.tutorialState.includes('reuse-guided')) {
                  void useGame.getState().updateSettings({ tutorialState: [...cur.settings.tutorialState, 'reuse-guided'] });
                }
                if (target) startReuse(target);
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
