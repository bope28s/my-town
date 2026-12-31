import { useState, useRef, useEffect } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, WorkImg, AvatarImg } from './common';
import { Icon, conditionIcon, jobIcon } from './Icon';
import type { AnyWorkPayload, ComposerWorkPayload, JobId, Mission, OrderCheck, Resident, RewardResult } from '../domain/types';
import { JOB_BY_ID } from '../data/jobs';
import { growthBonusFor } from '../domain/logic';
import { josa } from '../domain/josa';
import { orderedGiftResidents, protagonistNameOf } from '../domain/firstJob';
import { sound } from '../audio/sound';
import { playComposerMelody, type PlayComposerMelodyResult } from '../audio/composerMelody';

/**
 * 2단계 직업 3종(플로리스트·수의사·패션디자이너) 공통 결과 모달.
 * 제빵사 결과 모달과 같은 흐름: 조건 체크 → 이름 짓고 앨범 저장 → 진열장 전시 / 주민 선물 / 앨범 보관 / 한 번 더.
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
  freeXp,
  savingNow,
  onSave,
  onAgain,
  onGotoInterior,
  onClose,
  onRework,
  allowClose = false,
  onEditClose,
  celebrate = true,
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
  const giftWork = useGame((s) => s.giftWork);
  const openAlbum = useGame((s) => s.openAlbum);
  const setToast = useGame((s) => s.setToast);
  const saveError = useGame((s) => s.saveError);
  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const [giftMsg, setGiftMsg] = useState<{ name: string; line: string } | null>(null);
  const [displayedNow, setDisplayedNow] = useState(false);
  const [displayCount, setDisplayCount] = useState(0);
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
    if (!open) stopListen();
    return () => {
      listenRef.current?.stop();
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
  const jobDef = JOB_BY_ID[jobId];
  const savedWorkId = reward?.workId ?? null;
  // 주문 보상 미리보기와 저장 후 보상 표시를 같은 기준으로 — 빈 마을 성장 보너스(+80)가 붙으면 함께 보여 준다
  const previewBaseCoins = isFree ? 0 : mission?.reward.coins ?? 0;
  const previewBonusCoins = isFree || !mission ? 0 : growthBonusFor(data);
  const previewCoins = previewBaseCoins + previewBonusCoins;
  const savedTotalCoins = reward?.coinsGained ?? 0;
  const savedBonusCoins =
    reward?.bonusCoins ?? (saved ? Math.max(0, savedTotalCoins - (isFree ? 0 : mission?.reward.coins ?? 0)) : 0);
  const savedBaseCoins = reward?.baseCoins ?? Math.max(0, savedTotalCoins - savedBonusCoins);
  const giftResidents: Resident[] = orderedGiftResidents(data);
  const condDefByKey = new Map((mission?.concreteConditions ?? []).map((c) => [c.key, c]));

  const doDisplay = async () => {
    if (!savedWorkId) return;
    const res = await displayWork(savedWorkId);
    if (res.ok) {
      sound.play('place');
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setToast(`${jobDef.name} 진열대에 전시했어요! (${res.count}/6)`, 'check', 'good');
    } else if (res.reason === 'already_displayed') {
      setDisplayedNow(true);
      setDisplayCount(res.count);
      setToast('이미 진열대에 전시된 작품이에요!', 'info', 'info');
    } else if (res.reason === 'full') {
      sound.play('softError');
      setToast('진열대가 가득 찼어요! 앨범에서 다른 작품을 내려 주세요.', 'info', 'soft');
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
      setToast('이미 선물한 작품이에요! 다른 작품으로 선물해 봐요.', 'info', 'info');
    }
  };

  return (
    <Modal
      title={saved ? '앨범에 저장했어요!' : '멋진 작품이 완성됐어요!'}
      icon={saved ? 'book' : 'sparkle'}
      onClose={saved ? onClose : allowClose ? onEditClose : undefined}
      lockBackdrop={!saved && !allowClose}
      className={`result-card result-card-${jobId}`}
      testId="result-modal"
    >
      <div className="result-scroll">
      <div className="result-layout">
        <div className="result-preview">
          <WorkImg payload={payload} size={172} />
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
          <div className="result-artist">
            <Icon name="palette" size={13} /> {protagonistNameOf(data)}의 작품
          </div>
        </div>
        <div className="result-info">
          <div className="result-order-line">
            <Icon name={isFree ? 'palette' : jobIcon(jobId)} size={16} /> {isFree ? '자유 창작' : mission?.orderTitle ?? '주문'}
            {!isFree && mission ? ` — ${mission.fromName}의 주문` : ' — 자유 창작'}
          </div>
          {!isFree && checks.length > 0 && (
            <ul className="check-list" data-testid="result-checks">
              {checks.map((c) => (
                <li key={c.key} className={`${c.met ? 'ok' : 'no'}${c.skipped ? ' skipped' : ''}`}>
                  <Icon name={c.skipped ? 'sparkle' : c.met ? 'check' : 'close'} size={13} strokeWidth={2} />
                  <Icon name={conditionIcon(c.key, condDefByKey.get(c.key)?.value)} size={14} />
                  <span>{c.label}{c.skipped ? ' · 빠른 완성으로 건너뜀' : ''}</span>
                </li>
              ))}
            </ul>
          )}
          {isFree && <p className="result-free-note">자유롭게 만든 작품이에요. 어떤 모습도 멋져요!</p>}

          {!saved ? (
            <>
              {isFree && freeXp <= 0 ? (
                // 라운드13 — 첫 자유 작품만 경험치 안내, 이후에는 앨범 저장 안내 문구만 보여 준다
                <p className="result-free-note result-free-save-note" data-testid="result-free-save-note">
                  앨범에 저장하면 언제든 다시 꺼내 꾸밀 수 있어요!
                </p>
              ) : (
                <div className="reward-row" data-testid="reward-row">
                  {!isFree && (
                    <span className="reward-chip coin" data-testid="reward-coin">
                      <Icon name="coin" size={14} /> +{previewCoins}
                    </span>
                  )}
                  <span className="reward-chip xp" data-testid="reward-xp">
                    <Icon name="star" size={13} /> +{isFree ? freeXp : mission?.reward.xp ?? 0} XP
                  </span>
                </div>
              )}
              {previewBonusCoins > 0 && (
                <div className="reward-breakdown" data-testid="reward-breakdown">
                  <Icon name="sprout" size={13} /> 기본 {previewBaseCoins} + 보너스 {previewBonusCoins} (가게 성장 응원)
                </div>
              )}
              <label className="opt-label" htmlFor="work-name-input-2">
                <Icon name="pencil" size={15} /> 작품 이름을 지어 보세요 <span className="opt-hint">(마음대로!)</span>
              </label>
              <div className="name-field">
                <input
                  id="work-name-input-2"
                  className="text-input"
                  data-testid="work-name-input"
                  value={workName}
                  maxLength={24}
                  placeholder={suggested}
                  onChange={(e) => setWorkName(e.target.value)}
                  onFocus={() => sound.play('select')}
                />
                <button className="btn btn-wood btn-round" title="추천 이름 넣기" aria-label="추천 이름 넣기" onClick={() => setWorkName(suggested)}>
                  <Icon name="dice" size={18} />
                </button>
              </div>
              <div className="suggest-line">
                추천 이름: <b>{suggested}</b> — 마음에 안 들면 직접 지어도 돼요!
              </div>
              <p className="result-note">
                {isFree
                  ? freeXp > 0
                    ? '처음 만든 자유 작품은 경험치를 받아요! 앨범에 저장하면 언제든 다시 꺼내 꾸밀 수 있어요!'
                    : '앨범에 저장하면 언제든 다시 꺼내 꾸밀 수 있어요!'
                  : '저장하면 코인과 경험치를 받고, 앨범에서 다시 꺼내 꾸밀 수 있어요!'}
              </p>
            </>
          ) : (
            <div className="saved-box" data-testid="saved-box">
              {reward?.leveledUp && (
                <div className="levelup-banner" data-testid="levelup-banner">
                  <Icon name="star" size={16} /> 레벨 업! Lv.{reward.newLevel}이 됐어요!
                </div>
              )}
              {isFree && savedTotalCoins === 0 && (reward?.xpGained ?? 0) === 0 ? (
                <p className="result-free-note result-free-save-note" data-testid="result-free-save-note">
                  앨범에 저장하면 언제든 다시 꺼내 꾸밀 수 있어요!
                </p>
              ) : (
                <div className="reward-row" data-testid="reward-row">
                  <span className="reward-chip coin" data-testid="reward-coin">
                    <Icon name="coin" size={14} /> +{savedTotalCoins}
                  </span>
                  <span className="reward-chip xp" data-testid="reward-xp">
                    <Icon name="star" size={13} /> +{reward?.xpGained ?? 0} XP
                  </span>
                </div>
              )}
              {savedBonusCoins > 0 && (
                <div className="reward-breakdown" data-testid="reward-breakdown">
                  <Icon name="sprout" size={13} /> 기본 {savedBaseCoins} + 보너스 {savedBonusCoins} (가게 성장 응원)
                </div>
              )}
              <div className="saved-name">「{workName.trim() || suggested}」</div>
              <div className="after-title">
                <Icon name="heart" size={15} /> 이 작품을 어떻게 할까요?
              </div>
              <div className="after-choices">
                <button
                  className={`after-choice display ${displayedNow ? 'done' : ''}`}
                  data-testid="result-display-btn"
                  onClick={() => void doDisplay()}
                >
                  <span className="after-ico">
                    <Icon name={displayedNow ? 'check' : 'shop'} size={18} />
                  </span>
                  <span className="after-text">
                    <b>{displayedNow ? `진열대에 전시됨! (${displayCount}/6)` : '진열대에 전시하기'}</b>
                    <small>{jobDef.buildingName} 진열대에 내 작품이 올라가요</small>
                  </span>
                </button>
                <button
                  className="after-choice gift"
                  data-testid="result-gift-btn"
                  onClick={() => {
                    sound.play('tap');
                    setGiftPickerOpen((v) => !v);
                  }}
                >
                  <span className="after-ico">
                    <Icon name="gift" size={18} />
                  </span>
                  <span className="after-text">
                    <b>주민에게 선물하기</b>
                    <small>좋아하는 마음을 받아요 · 호감도 +1</small>
                  </span>
                </button>
                <button
                  className="after-choice album"
                  data-testid="result-album-btn"
                  onClick={() => {
                    onClose?.();
                    openAlbum();
                  }}
                >
                  <span className="after-ico">
                    <Icon name="book" size={18} />
                  </span>
                  <span className="after-text">
                    <b>앨범에 보관하기</b>
                    <small>앨범에서 언제든 다시 보고 꾸며요</small>
                  </span>
                </button>
              </div>
              {giftPickerOpen && (
                <div className="gift-picker" data-testid="gift-picker">
                  <div className="gift-picker-title">누구에게 선물할까요?</div>
                  <div className="gift-row">
                    {giftResidents.map((r) => {
                      const key = r.isGuide ? (r.name === '미나' ? 'mina' : 'toto') : 'player';
                      return (
                        <button key={r.id} className="gift-resident" data-testid={`gift-to-${key}`} onClick={() => void doGift(r)}>
                          <AvatarImg appearance={r.appearance} size={50} />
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
                    <Icon name="heart" size={14} />
                  </span>
                  <span className="gift-say">
                    <b>{giftMsg.name}</b> 「{giftMsg.line}」
                    <small>호감도 +1 · 보너스 XP +3</small>
                  </span>
                </div>
              )}
              <div className="modal-actions secondary result-secondary">
                <button className="btn btn-ghost btn-sm" data-testid="result-interior-btn" onClick={onGotoInterior}>
                  <Icon name="home" size={14} /> {jobDef.name} 가게로
                </button>
                {onRework && (
                  <button className="btn btn-ghost btn-sm" data-testid="result-rework-btn" onClick={onRework}>
                    <Icon name="refresh" size={14} /> 복사해서 다시 꾸미기
                  </button>
                )}
                <button className="btn btn-primary btn-sm" data-testid="result-again-btn" onClick={onAgain}>
                  <Icon name="sparkle" size={14} /> 한 번 더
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
                <b>저장하지 못했어요.</b> 작품은 그대로 있으니 다시 눌러 주세요. ({saveError})
              </span>
            </div>
          )}
          <div className="result-footer-row">
            {allowClose && onEditClose && (
              <button type="button" className="btn btn-ghost btn-sm result-edit-close" data-testid="result-edit-close-btn" onClick={onEditClose}>
                <Icon name="pencil" size={14} /> 편집으로 돌아가기
              </button>
            )}
            <button className="btn btn-primary btn-lg result-save" data-testid="save-work-btn" disabled={savingNow} onClick={onSave}>
              <Icon name="book" size={16} /> {saveError ? '다시 저장' : '작품 앨범에 저장'}
            </button>
          </div>
        </div>
      )}
      {celebrate ? null : null}
    </Modal>
  );
}
