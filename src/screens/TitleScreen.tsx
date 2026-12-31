import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import type { SlotId, SlotSummary } from '../domain/types';
import { GROWABLE_JOBS, JOB_BY_ID } from '../data/jobs';
import { AvatarImg, Modal } from '../components/common';
import { Icon, jobIcon } from '../components/Icon';
import { sound } from '../audio/sound';
import { josa } from '../domain/josa';

const MASCOT = {
  skin: '#FBE3CE',
  hairStyle: 'bob' as const,
  hairColor: '#8A5E45',
  outfitStyle: 'dress' as const,
  outfitColor: '#E8B6B5',
  faceShape: 'soft' as const,
  eyeStyle: 'happy' as const,
  noseStyle: 'dot' as const,
  mouthStyle: 'smile' as const,
  earStyle: 'round' as const,
  accessory: 'hairpin' as const,
};

export default function TitleScreen() {
  const slots = useGame((s) => s.slots);
  const booted = useGame((s) => s.booted);
  const dbError = useGame((s) => s.dbError);
  const beginNewGame = useGame((s) => s.beginNewGame);
  const continueGame = useGame((s) => s.continueGame);
  const deleteSaveSlot = useGame((s) => s.deleteSaveSlot);
  const openModal = useGame((s) => s.openModal);
  const refreshSlots = useGame((s) => s.refreshSlots);
  const [slotOpen, setSlotOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SlotSummary | null>(null);
  /** 삭제 확인창을 연 뒤 다른 탭에서 슬롯이 바뀌어 삭제를 멈췄을 때의 안내 */
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const titleSlotPick = useGame((s) => s.titleSlotPick);
  const consumeTitleSlotPick = useGame((s) => s.consumeTitleSlotPick);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  // 설정의 '새 마을 시작'으로 돌아온 경우 — 슬롯 고르기 창을 바로 연다
  useEffect(() => {
    if (titleSlotPick) {
      setSlotOpen(true);
      consumeTitleSlotPick();
    }
  }, [titleSlotPick, consumeTitleSlotPick]);

  const savedCount = slots.filter((s) => s.exists).length;
  // 라운드13 — 직업·가게 수는 실제 열린 직업 목록(GROWABLE_JOBS)에서 세어 10개 기준으로 보여 준다
  const jobCount = GROWABLE_JOBS.length;
  const jobNameList = GROWABLE_JOBS.map((j) => j.name).join(' · ');

  const openSlots = () => {
    sound.play('tap');
    setSlotOpen(true);
  };

  return (
    <div className="screen title-screen" data-testid="title-screen">
      <div className="title-bg" aria-hidden="true">
        <div className="title-bg-img" />
        <div className="title-veil" />
      </div>

      <header className="title-head">
        <div className="title-logo-wrap">
          <div className="title-mascot">
            <AvatarImg appearance={MASCOT} size={96} happy />
          </div>
          <div className="title-logo-text">
            <h1 className="game-logo" data-testid="game-logo">
              작은 마을
            </h1>
            <p className="game-tagline">
              <Icon name="sparkle" size={15} /> 상상하고, 만들고, 나만의 세상을 완성해!
            </p>
          </div>
        </div>
        <div className="title-top-btns">
          <button className="btn btn-ghost btn-sm" onClick={() => openModal('settings')} data-testid="title-settings-btn">
            <Icon name="settings" size={15} /> 설정 · 백업
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => openModal('help')} data-testid="title-help-btn">
            <Icon name="help" size={15} /> 도움말
          </button>
        </div>
      </header>

      <main className="title-hero">
        <div className="title-hero-card">
          <p className="title-hero-kicker">
            <Icon name="sparkle" size={16} /> 빵집·꽃집·동물병원·부티크·화실·농장·음악실·천문대·학교·호텔, {jobCount}개 가게에서 펼쳐지는 이야기
          </p>
          <h2 className="title-hero-title">
            쿠키를 굽고, 꽃다발을 만들고, 옷을 디자인하고,
            <br />
            그림·텃밭·멜로디까지 — 나만의 작은 마을을 만들어 보세요!
          </h2>
          <div className="title-actions">
            <button className="btn btn-primary btn-xl title-main-btn" data-testid="title-start-btn" onClick={openSlots}>
              <Icon name="sprout" size={20} /> 시작하기
            </button>
            <button className="btn btn-sage btn-xl title-main-btn" data-testid="title-continue-btn" onClick={openSlots}>
              <Icon name="play" size={19} /> 이어하기
              {savedCount > 0 && <span className="title-saved-count">{savedCount}</span>}
            </button>
          </div>
          <p className="title-saved-hint">
            {savedCount > 0 ? `저장된 마을이 ${savedCount}개 있어요. 슬롯을 골라 이어서 놀아요!` : '아직 저장된 마을이 없어요. 새 마을을 시작해 볼까요?'}
          </p>
        </div>
      </main>

      <footer className="title-foot">
        <span>
          <Icon name="download" size={14} /> 이 기기에 자동 저장돼요 · 슬롯 3개 · 백업 파일로 옮길 수 있어요
        </span>
        <span className="title-ver">
          {jobCount}개 직업 체험<span className="title-jobs"> · {jobNameList}</span>
        </span>
        <span className="title-build" data-testid="title-build" title="앱 버전과 빌드(짧은 커밋 해시) — 새로 배포되면 바뀌어요">
          v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'} · {typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev'}
        </span>
      </footer>

      {dbError && (
        <div className="title-error" role="alert">
          <Icon name="warn" size={16} /> {dbError}
        </div>
      )}

      {slotOpen && (
        <Modal
          title="어떤 마을로 놀아 볼까?"
          icon="home"
          onClose={() => setSlotOpen(false)}
          className="slot-modal"
          testId="slot-select-modal"
        >
          <main className="slot-row in-modal" aria-label="저장 슬롯 3개">
            {([1, 2, 3] as SlotId[]).map((id) => {
              const sum = slots.find((s) => s.slotId === id);
              const exists = !!sum?.exists;
              if (!exists) {
                return (
                  <button
                    key={id}
                    className="slot-card slot-empty"
                    data-testid={`slot-${id}`}
                    data-state={booted ? 'empty' : 'loading'}
                    onClick={() => {
                      sound.play('tap');
                      setSlotOpen(false);
                      beginNewGame(id);
                    }}
                  >
                    <span className="slot-num">슬롯 {id}</span>
                    <span className="slot-plus" aria-hidden="true">
                      <Icon name="plus" size={26} />
                    </span>
                    <span className="slot-empty-title">빈 슬롯이에요</span>
                    <span className="slot-empty-sub">
                      <Icon name="sprout" size={15} /> 새 마을 시작하기
                    </span>
                  </button>
                );
              }
              const job = sum!.jobId ? JOB_BY_ID[sum!.jobId] : null;
              return (
                <div
                  key={id}
                  className="slot-card slot-filled"
                  data-testid={`slot-${id}`}
                  data-state="filled"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    sound.play('select');
                    setSlotOpen(false);
                    void continueGame(id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setSlotOpen(false);
                      void continueGame(id);
                    }
                  }}
                >
                  <div className="slot-top">
                    <span className="slot-num">슬롯 {id}</span>
                    <button
                      className="slot-del"
                      aria-label={`슬롯 ${id} 지우기`}
                      data-testid={`slot-${id}-delete`}
                      onClick={(e) => {
                        e.stopPropagation();
                        sound.play('tap');
                        setDeleteNotice(null);
                        setDeleteTarget(sum!);
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                  <div className="slot-job">
                    <Icon name={sum!.jobId ? jobIcon(sum!.jobId) : 'user'} size={28} strokeWidth={1.4} />
                  </div>
                  <div className="slot-name" data-testid={`slot-${id}-name`}>
                    {sum!.villageName}
                  </div>
                  <div className="slot-sub">
                    {sum!.residentName} · {job?.name ?? '마을 주인공'}
                  </div>
                  <div className="slot-stats">
                    <span>
                      <Icon name="coin" size={13} /> {sum!.coins}
                    </span>
                    <span>
                      <Icon name="sun" size={13} /> {sum!.day}일차
                    </span>
                    <span>
                      <Icon name="palette" size={13} /> 작품 {sum!.workCount}개
                    </span>
                  </div>
                  <button
                    className="btn btn-primary btn-sm slot-go"
                    data-testid={`slot-${id}-continue`}
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.play('select');
                      setSlotOpen(false);
                      void continueGame(id);
                    }}
                  >
                    <Icon name="play" size={14} /> 이어하기
                  </button>
                </div>
              );
            })}
          </main>
          <p className="slot-modal-note">
            <Icon name="download" size={14} />
            {/* v1.2 — 문장을 한 덩어리로 묶어 flex gap 이 「설정 · 백업」 과 「에서」 사이에 끼지 않게 */}
            <span>
              이 기기에 자동 저장돼요 · 백업 파일은 <b>설정 · 백업</b>에서 옮길 수 있어요
            </span>
          </p>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title={`슬롯 ${deleteTarget.slotId}${josa(String(deleteTarget.slotId), '을/를')} 지울까요?`}
          icon="trash"
          onClose={() => setDeleteTarget(null)}
          className="confirm-card"
        >
          <p className="modal-text">
            <b>{deleteTarget.villageName}</b> 마을과 만든 작품 {deleteTarget.workCount}개가 모두 사라져요. 되돌릴 수 없어요.
          </p>
          <p className="modal-text soft">필요하면 먼저 그 마을에 들어가 설정에서 백업 파일을 내려받아 두세요.</p>
          {deleteNotice && (
            <div className="import-warn" role="alert" data-testid="delete-slot-changed-notice">
              <Icon name="warn" size={15} /> {deleteNotice}
            </div>
          )}
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => { setDeleteTarget(null); setDeleteNotice(null); }} data-testid="cancel-delete-slot">
              그만두기
            </button>
            <button
              className="btn btn-rose"
              data-testid="confirm-delete-slot"
              onClick={async () => {
                sound.play('remove');
                // 확인창을 연 당시의 마을(villageId·revision·인스턴스)을 기준으로 대조한다 —
                // 그사이 다른 탭에서 새 마을로 바뀌었으면 지우지 않는다
                const res = await deleteSaveSlot(deleteTarget.slotId, {
                  slotId: deleteTarget.slotId,
                  exists: true,
                  villageId: deleteTarget.villageId,
                  revision: deleteTarget.revision,
                  villageInstanceId: deleteTarget.villageInstanceId,
                });
                if (res.ok) {
                  setDeleteTarget(null);
                  setDeleteNotice(null);
                  return;
                }
                sound.play('softError');
                const latest = useGame.getState().slots.find((s) => s.slotId === deleteTarget.slotId);
                if (latest?.exists) {
                  setDeleteTarget(latest);
                  setDeleteNotice(
                    `다른 곳에서 슬롯 ${deleteTarget.slotId}${josa(String(deleteTarget.slotId), '이/가')} 바뀌었어요. 지금은 「${latest.villageName}」 마을이에요. 내용을 확인한 뒤 다시 골라 주세요.`,
                  );
                } else {
                  setDeleteTarget(null);
                  setDeleteNotice(null);
                  useGame.getState().setToast(`슬롯 ${deleteTarget.slotId}${josa(String(deleteTarget.slotId), '은/는')} 이미 비어 있어요.`, 'info', 'info');
                }
              }}
            >
              <Icon name="trash" size={15} /> 정말 지우기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
