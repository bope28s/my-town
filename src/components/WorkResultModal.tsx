import { useState, useRef, useEffect } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, WorkImg } from './common';
import { Icon, conditionIcon, jobIcon } from './Icon';
import type { AnyWorkPayload, ComposerWorkPayload, JobId, Mission, OrderCheck, Resident, RewardResult } from '../domain/types';
import { josa } from '../domain/josa';
import { orderedGiftResidents, protagonistNameOf } from '../domain/firstJob';
import { actualRewardSummary, needsDisplayReplace, resultPhaseOf, shopNameForJob } from '../domain/v13';
import { sound } from '../audio/sound';
import { playComposerMelody, type PlayComposerMelodyResult } from '../audio/composerMelody';
import { WorkImg as _WorkImg } from './common';

void _WorkImg;

/**
 * 전 직업 공통 완성·저장 모달 (v1.3 정리).
 *  · 왼쪽 절반 이상을 큰 완성품 미리보기로 쓰고, 저장 전·후에 같은 자리에 고정한다.
 *  · 저장 전(편집): 추천 제목 입력란 + [앨범에 저장](딥 그린) + [더 꾸미기].
 *  · 저장 후(전시·선물): '앨범에 저장했어요' + 실제 받은 보상 한 줄 + [<가게명>에 전시](딥 그린)
 *    + 주민에게 선물하기 + <가게명>으로 돌아가기 →.
 *  · 진열대 6칸이 가득 차면 자동으로 바꾸지 않고, 바꿀 작품을 이 모달에서 고르게 한다.
 *  · 저장 실패·앨범 200개 한도·선물 중복 안내는 일반 안내보다 우선한다.
 */
export default function WorkResultModal({
  open,
  jobId,
  isFree,
  mission,
  checks,
  payload,
  suggested,
  workName,
  setWorkName,
  saved,
  reward,
  savingNow,
  onSave,
  onGotoInterior,
  onClose,
  allowClose = false,
  onEditClose,
}: {
  open: boolean;
  jobId: JobId;
  isFree: boolean;
  mission: Mission | null;
  checks: OrderCheck[];
  payload: AnyWorkPayload;
  suggested: string;
  workName: string;
  setWorkName: (v: string) => void;
  saved: boolean;
  reward: RewardResult | null;
  freeXp: number;
  savingNow: boolean;
  onSave: () => void;
  onAgain: () => void;
  onGotoInterior: () => void;
  /** 저장 완료 창을 닫을 때(가게 화면으로 정상 복귀) */
  onClose?: () => void;
  /** '복사해서 다시 꾸미기' — 방금 저장한 작품을 새 자유 창작으로 불러온다(원본 보존) */
  onRework?: () => void;
  /** 저장이 막혔을 때(만석 등) 편집 화면으로 돌아갈 수 있게 X 를 허용 */
  allowClose?: boolean;
  onEditClose?: () => void;
  celebrate?: boolean;
}) {
  const data = useGame((s) => s.data);
  const displayWork = useGame((s) => s.displayWork);
  const removeDisplayedWork = useGame((s) => s.removeDisplayedWork);
  const giftWork = useGame((s) => s.giftWork);
  const openAlbum = useGame((s) => s.openAlbum);
  const setToast = useGame((s) => s.setToast);
  const saveError = useGame((s) => s.saveError);
  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const [giftMsg, setGiftMsg] = useState<{ name: string; line: string } | null>(null);
  const [displayedNow, setDisplayedNow] = useState(false);
  const [displayCount, setDisplayCount] = useState(0);
  // 진열대가 가득 찼을 때 바꿀 작품 고르기 (자동 교체 금지)
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  // 전시 성공 순간 진열대(미리보기 옆 버튼·미리보기)를 잠깐 비춘다
  const [spotlight, setSpotlight] = useState(false);
  const spotTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // v3 8단계: 작곡가 결과 창에서 완성한 곡 미리 듣기
  const [listenPlaying, setListenPlaying] = useState(false);
  const listenRef = useRef<PlayComposerMelodyResult | null>(null);
  const stopListen = () => {
    listenRef.current?.stop();
    listenRef.current = null;
    sound.stopMelody();
    setListenPlaying(false);
  };
  useEffect(() => {
    if (!open) {
      stopListen();
      setGiftPickerOpen(false);
      setGiftMsg(null);
      setDisplayedNow(false);
      setReplaceOpen(false);
      setSwappingId(null);
      setSpotlight(false);
    }
    return () => {
      listenRef.current?.stop();
      if (spotTimer.current) clearTimeout(spotTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const toggleListen = () => {
    if (listenPlaying) {
      stopListen();
      sound.play('tap');
      return;
    }
    sound.play('select');
    setListenPlaying(true);
    const handle = playComposerMelody(payload as ComposerWorkPayload, {
      onEnd: () => {
        listenRef.current = null;
        setListenPlaying(false);
      },
    });
    listenRef.current = handle;
    if (handle.notes === 0) setListenPlaying(false);
  };

  if (!open || !data) return null;
  const phase = resultPhaseOf(saved);
  // v1.3 — 실내·주문·전시·앨범 모두 같은 사용자 지정 가게 이름을 쓴다
  const shopName = shopNameForJob(data, jobId);
  const savedWorkId = reward?.workId ?? null;
  const displayedIds = data.buildings.find((b) => b.jobId === jobId)?.displayedWorkIds ?? [];
  const displayedWorks = displayedIds
    .map((id) => data.works.find((w) => w.id === id))
    .filter((w): w is NonNullable<typeof w> => !!w);
  const giftResidents: Resident[] = orderedGiftResidents(data);
  const condDefByKey = new Map((mission?.concreteConditions ?? []).map((c) => [c.key, c]));
  const rewardLine = actualRewardSummary(reward);
  const titleText = workName.trim() || suggested;

  const flashSpotlight = () => {
    setSpotlight(true);
    if (spotTimer.current) clearTimeout(spotTimer.current);
    spotTimer.current = setTimeout(() => setSpotlight(false), 1400);
  };

  const finishDisplay = (count: number) => {
    sound.play('place');
    setDisplayedNow(true);
    setDisplayCount(count);
    setReplaceOpen(false);
    setSwappingId(null);
    flashSpotlight();
    setToast(`${shopName} 진열대에 전시했어요! (${count}/6)`, 'check', 'good', { kind: 'hint' });
  };

  const doDisplay = async () => {
    if (!savedWorkId) return;
    if (needsDisplayReplace(displayedIds.length)) {
      // 가득 찼으면 자동으로 바꾸지 않는다 — 바꿀 작품을 고르게 한다
      sound.play('tap');
      setReplaceOpen(true);
      return;
    }
    const res = await displayWork(savedWorkId);
    if (res.ok) {
      finishDisplay(res.count);
    } else if (res.reason === 'already_displayed') {
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setToast('이미 진열대에 전시된 작품이에요!', 'info', 'info', { kind: 'hint' });
    } else if (res.reason === 'full') {
      sound.play('softError');
      setReplaceOpen(true);
      setToast('진열대가 가득 찼어요 — 바꿀 작품을 골라 주세요', 'info', 'soft', { kind: 'hint' });
    }
  };

  const doReplaceDisplay = async (oldWorkId: string) => {
    if (!savedWorkId || swappingId) return;
    setSwappingId(oldWorkId);
    await removeDisplayedWork(oldWorkId);
    const res = await displayWork(savedWorkId);
    setSwappingId(null);
    if (res.ok) {
      finishDisplay(res.count);
    } else if (res.reason === 'already_displayed') {
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setReplaceOpen(false);
    } else {
      sound.play('softError');
      setToast('바꾸지 못했어요. 다시 한 번 골라 주세요.', 'info', 'soft');
    }
  };

  const doGift = async (resident: Resident) => {
    if (!savedWorkId) return;
    const res = await giftWork(savedWorkId, resident.id);
    if (res.ok) {
      setGiftPickerOpen(false);
      setGiftMsg({ name: res.residentName, line: res.line });
      sound.play('fanfare');
      setToast(`${res.residentName}${josa(res.residentName, '이/가')} 기뻐해요! 호감도 +1 · 보너스 XP +${res.xpGained}`, 'heart', 'good');
    } else if (res.reason === 'already_gifted') {
      // 선물 중복 안내는 일반 안내보다 우선한다
      sound.play('softError');
      setToast('이미 선물한 작품이에요! 다른 작품으로 선물해 봐요.', 'info', 'info', { kind: 'direct' });
    }
  };

  return (
    <Modal
      title={saved ? '앨범에 저장했어요!' : '멋진 작품이 완성됐어요!'}
      icon={saved ? 'book' : 'sparkle'}
      onClose={saved ? onClose : allowClose ? onEditClose : undefined}
      lockBackdrop={!saved && !allowClose}
      className={`result-card result-card-${jobId} result-v13 ${saved ? 'is-saved' : 'is-edit'} ${spotlight ? 'is-spotlight' : ''}`}
      testId="result-modal"
    >
      <div className="result-scroll">
        <div className="result-layout">
          {/* 왼쪽 절반 이상 — 큰 완성품 미리보기 (저장 전·후 같은 자리) */}
          <div className="result-preview">
            <div className="result-preview-stage" data-testid="result-preview-stage">
              <WorkImg payload={payload} size="100%" className="result-preview-img" />
              {spotlight && (
                <span className="result-spotlight" aria-hidden="true" data-testid="result-spotlight" />
              )}
            </div>
            {jobId === 'composer' && (
              <button
                type="button"
                className={`btn btn-sm composer-play-btn result-listen-btn ${listenPlaying ? 'playing' : ''}`}
                data-testid="result-listen-btn"
                aria-pressed={listenPlaying}
                onClick={toggleListen}
              >
                <Icon name={listenPlaying ? 'close' : 'play'} size={14} /> {listenPlaying ? '멈추기' : '곡 들어보기'}
              </button>
            )}
          </div>

          <div className="result-info">
            <div className="result-order-line">
              <Icon name={isFree ? 'palette' : jobIcon(jobId)} size={16} /> {isFree ? '자유 창작' : mission?.orderTitle ?? '주문'}
              {!isFree && mission ? ` — ${mission.fromName}의 주문` : ''}
            </div>

            {phase === 'edit' ? (
              <>
                {!isFree && checks.length > 0 && (
                  <ul className="check-list result-check-chips" data-testid="result-checks">
                    {checks.map((c) => (
                      <li key={c.key} className={`${c.met ? 'ok' : 'no'}${c.skipped ? ' skipped' : ''}`}>
                        <Icon name={c.skipped ? 'sparkle' : c.met ? 'check' : 'close'} size={13} strokeWidth={2} />
                        <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={14} />
                        <span>
                          {c.label}
                          {c.skipped ? ' · 빠른 완성' : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="opt-label" htmlFor="work-name-input-2">
                  <Icon name="pencil" size={15} /> 작품 이름
                </label>
                <div className="name-field">
                  <input
                    id="work-name-input-2"
                    className="text-input result-name-input"
                    data-testid="work-name-input"
                    value={workName}
                    maxLength={24}
                    placeholder={suggested}
                    onChange={(e) => setWorkName(e.target.value)}
                    onFocus={() => sound.play('select')}
                  />
                  <button
                    type="button"
                    className="btn btn-wood btn-round"
                    title="추천 이름 넣기"
                    aria-label="추천 이름 넣기"
                    data-testid="work-name-suggest-btn"
                    onClick={() => {
                      sound.play('snap');
                      setWorkName(suggested);
                    }}
                  >
                    <Icon name="dice" size={18} />
                  </button>
                </div>
              </>
            ) : (
              <div className="saved-box" data-testid="saved-box">
                {reward?.leveledUp && (
                  <div className="levelup-banner" data-testid="levelup-banner">
                    <Icon name="star" size={16} /> 레벨 업! Lv.{reward.newLevel}
                  </div>
                )}
                <div className="saved-name" data-testid="saved-work-title">
                  {titleText}
                </div>
                <div className="result-maker" data-testid="result-maker">
                  {protagonistNameOf(data)}의 작품
                </div>
                {/* 실제로 받은 보상만 한 줄 — 보상이 0이면 아무것도 띄우지 않는다 */}
                {rewardLine && (
                  <div className="reward-row result-reward-line" data-testid="reward-row">
                    {rewardLine.coins > 0 && (
                      <span className="reward-chip coin" data-testid="reward-coin">
                        <Icon name="coin" size={14} /> +{rewardLine.coins} 코인
                      </span>
                    )}
                    {rewardLine.xp > 0 && (
                      <span className="reward-chip xp" data-testid="reward-xp">
                        <Icon name="star" size={13} /> +{rewardLine.xp} 경험치
                      </span>
                    )}
                  </div>
                )}

                <div className="result-actions-v13">
                  <button
                    type="button"
                    className={`btn btn-primary btn-xl result-display-primary ${displayedNow ? 'done' : ''}`}
                    data-testid="result-display-btn"
                    aria-pressed={displayedNow}
                    onClick={() => void doDisplay()}
                  >
                    <Icon name={displayedNow ? 'check' : 'shop'} size={20} />
                    <span>{displayedNow ? `${shopName}에 전시됨 (${displayCount}/6)` : `${shopName}에 전시`}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-lg result-gift-secondary"
                    data-testid="result-gift-btn"
                    aria-expanded={giftPickerOpen}
                    onClick={() => {
                      sound.play('tap');
                      setGiftPickerOpen((v) => !v);
                    }}
                  >
                    <Icon name="gift" size={18} /> 주민에게 선물하기
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost result-back-link"
                    data-testid="result-interior-btn"
                    onClick={onGotoInterior}
                  >
                    {shopName}
                    {josa(shopName, '으로/로')} 돌아가기 <Icon name="arrowRight" size={16} />
                  </button>
                </div>

                {replaceOpen && (
                  <div className="replace-picker" data-testid="replace-picker">
                    <div className="replace-title">
                      <Icon name="warn" size={14} /> 진열대가 가득 찼어요 — 바꿀 작품을 골라 주세요
                    </div>
                    <div className="replace-row">
                      {displayedWorks.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className="replace-item"
                          data-testid={`replace-work-${w.id}`}
                          disabled={!!swappingId}
                          onClick={() => void doReplaceDisplay(w.id)}
                        >
                          <span className="replace-thumb">
                            <WorkImg payload={w.payload as unknown as AnyWorkPayload} size={48} />
                          </span>
                          <span className="replace-name">{w.title}</span>
                        </button>
                      ))}
                    </div>
                    <button type="button" className="btn btn-ghost btn-xs" data-testid="replace-cancel" onClick={() => setReplaceOpen(false)}>
                      그만두기
                    </button>
                  </div>
                )}

                {giftPickerOpen && (
                  <div className="gift-picker" data-testid="gift-picker">
                    <div className="gift-picker-title">누구에게 선물할까요?</div>
                    <div className="gift-row">
                      {giftResidents.map((r) => {
                        const key = r.isGuide ? (r.name === '미나' ? 'mina' : 'toto') : 'player';
                        return (
                          <button key={r.id} className="gift-resident" data-testid={`gift-to-${key}`} onClick={() => void doGift(r)}>
                            <span className="gift-resident-name">{r.name}</span>
                            <span className="gift-affinity">호감도 {r.affinity ?? 0}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {giftMsg && (
                  <div className="gift-reaction" data-testid="gift-reaction">
                    <span className="gift-hearts" aria-hidden="true">
                      <Icon name="heart" size={16} />
                      <Icon name="heart" size={20} />
                    </span>
                    <span className="gift-say">
                      <b>{giftMsg.name}</b> 「{giftMsg.line}」
                    </span>
                  </div>
                )}
                <div className="result-album-link-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    data-testid="result-album-btn"
                    onClick={() => {
                      onClose?.();
                      openAlbum();
                    }}
                  >
                    <Icon name="book" size={13} /> 앨범에서 보기
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {!saved && (
        <div className="result-footer" data-testid="result-footer">
          {saveError && (
            <div className="save-fail-box" role="alert" data-testid="save-fail-box">
              <Icon name="warn" size={15} />
              <span>
                <b>저장하지 못했어요.</b> 작품과 제목은 그대로 있으니 다시 눌러 주세요. ({saveError})
              </span>
            </div>
          )}
          <div className="result-footer-row">
            {allowClose && onEditClose && (
              <button type="button" className="btn btn-ghost btn-lg result-edit-close" data-testid="result-edit-close-btn" onClick={onEditClose}>
                <Icon name="pencil" size={15} /> 더 꾸미기
              </button>
            )}
            <button className="btn btn-primary btn-lg result-save" data-testid="save-work-btn" disabled={savingNow} onClick={onSave}>
              <Icon name="book" size={16} /> {saveError ? '다시 저장' : saveError ? '다시 저장' : '앨범에 저장'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
