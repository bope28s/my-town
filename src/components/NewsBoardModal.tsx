import { useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, WorkImg, AvatarImg } from './common';
import { Icon, jobIcon, type IconName } from './Icon';
import type { ActiveVillageEvent, JobId, WorkKind } from '../domain/types';
import { JOB_BY_ID } from '../data/jobs';
import { guestDefOf, MAX_VILLAGE_GUESTS } from '../data/guests';
import {
  REGULAR_STAMP_GOAL,
  activeEventsOf,
  currentStepOf,
  eventsStateOf,
  eventStepLabel,
  openShopJobsOf,
  unlockedGuestsOf,
} from '../domain/villageEvents';
import { workPayloadOf } from '../render/works';
import { sound } from '../audio/sound';

const ICON_OK: IconName[] = ['cake', 'palette', 'gift', 'heart', 'cookie', 'flower', 'paw', 'hanger', 'celebrate', 'bell'];

function newsIcon(icon: string): IconName {
  return (ICON_OK.includes(icon as IconName) ? icon : 'bell') as IconName;
}

/**
 * v3 4단계 — '오늘의 마을 소식' 보드.
 * 한 번에 메인 1건 + 가게 깜짝 손님 1~2건만 보여 주고, 시간 제한·실패 없이
 * 건너뛰기 · 나중에 하기 · 이미 만든 작품으로 참여하기 · 손님 직접 초대하기를 지원한다.
 */
export function NewsBoardModal() {
  const data = useGame((s) => s.data);
  const closeModal = useGame((s) => s.closeModal);
  const enterInterior = useGame((s) => s.enterInterior);
  const joinEventWithWork = useGame((s) => s.joinEventWithWork);
  const openFinaleParty = useGame((s) => s.openFinaleParty);
  const skipEventsToday = useGame((s) => s.skipEventsToday);
  const restartEventsToday = useGame((s) => s.restartEventsToday);
  const inviteGuest = useGame((s) => s.inviteGuest);
  const setToast = useGame((s) => s.setToast);

  const [picker, setPicker] = useState<{ eventId: string; kind: WorkKind } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteJob, setInviteJob] = useState<JobId | 'auto'>('auto');

  const works = useMemo(() => (data ? [...data.works].sort((a, b) => b.createdAt - a.createdAt) : []), [data]);
  if (!data) return null;
  const day = data.village.day;
  const st = eventsStateOf(data.village);
  const active = activeEventsOf(data);
  const main = active.find((e) => e.scope === 'main') ?? null;
  const surprises = active.filter((e) => e.scope === 'surprise');
  const skippedToday = st.skippedDay === day;
  const openJobs = openShopJobsOf(data);
  const unlocked = unlockedGuestsOf(st);
  const visibleGuests = active.filter((e) => e.guestId).map((e) => e.guestId!).slice(0, MAX_VILLAGE_GUESTS);

  const pickerWorks = picker ? works.filter((w) => w.jobId === picker.kind) : [];

  const renderEventCard = (ev: ActiveVillageEvent, scopeLabel: string) => {
    const step = currentStepOf(ev);
    const guest = guestDefOf(ev.guestId);
    const stamp = ev.guestId ? data.village.guestStamps?.[ev.guestId] : undefined;
    const isFinale = !!step && step.jobId === null;
    const kindWorks = step?.acceptKind ? works.filter((w) => w.jobId === step.acceptKind) : [];
    const doneCount = ev.steps.filter((s) => s.done).length;
    return (
      <section key={ev.eventId} className={`news-event news-event-${ev.scope}`} data-testid={`news-event-${ev.eventId}`} data-scope={ev.scope} data-kind={ev.kind}>
        <div className="news-event-head">
          <span className={`news-ico news-ico-${ev.scope}`} aria-hidden="true">
            <Icon name={newsIcon(ev.icon)} size={20} />
          </span>
          <div className="news-event-title-wrap">
            <div className="news-event-meta">
              <span className="news-scope-chip">{scopeLabel}</span>
              <span className="news-kind-chip">
                {ev.kind === 'relay' ? '릴레이' : ev.kind === 'duo' ? '두 가게 연계' : ev.scope === 'surprise' ? '손님 방문' : '단독 의뢰'}
              </span>
              {guest && (
                <span className="news-guest-chip" data-testid={`news-guest-stamp-${ev.eventId}`}>
                  <Icon name="heart" size={11} /> {guest.name} · 단골 도장 {stamp?.stamps ?? 0}/{REGULAR_STAMP_GOAL}
                </span>
              )}
            </div>
            <h3 className="news-event-title">{ev.title}</h3>
            <p className="news-event-summary">{ev.summary}</p>
          </div>
        </div>

        <ol className="news-steps" data-testid={`news-steps-${ev.eventId}`}>
          {ev.steps.map((s, i) => {
            const cls = s.done ? 'done' : i === ev.step ? 'now' : 'todo';
            return (
              <li key={i} className={`news-step ${cls}`} data-done={s.done ? 'true' : 'false'}>
                <span className="news-step-num">{s.done ? <Icon name="check" size={11} strokeWidth={2.4} /> : i + 1}</span>
                <span className="news-step-label">{eventStepLabel(ev, i)}</span>
              </li>
            );
          })}
        </ol>

        {step && (
          <div className="news-now">
            <div className="news-now-line">
              <Icon name={isFinale ? 'celebrate' : jobIcon(step.jobId ?? 'baker')} size={15} />
              <span data-testid={`news-instruction-${ev.eventId}`}>{step.instruction}</span>
            </div>
            <div className="news-actions">
              {isFinale ? (
                <button
                  className="btn btn-primary btn-sm"
                  data-testid={`event-finale-btn-${ev.eventId}`}
                  onClick={() => {
                    void openFinaleParty(ev.eventId).then((r) => {
                      if (r.ok) closeModal();
                    });
                  }}
                >
                  <Icon name="celebrate" size={15} /> 광장 파티 열기
                </button>
              ) : (
                <button
                  className="btn btn-primary btn-sm"
                  data-testid={`event-go-btn-${ev.eventId}`}
                  onClick={() => {
                    sound.play('select');
                    closeModal();
                    enterInterior(step.jobId ?? undefined);
                  }}
                >
                  <Icon name="home" size={15} /> 가게로 가기
                </button>
              )}
              {step.acceptKind && (
                <button
                  className="btn btn-sage btn-sm"
                  data-testid={`event-join-btn-${ev.eventId}`}
                  disabled={kindWorks.length === 0}
                  title={kindWorks.length === 0 ? '아직 이 가게의 작품이 없어요. 가게에서 만들면 돼요!' : '이미 만든 작품으로 참여'}
                  onClick={() => {
                    sound.play('tap');
                    setPicker({ eventId: ev.eventId, kind: step.acceptKind as WorkKind });
                  }}
                >
                  <Icon name="book" size={14} /> 이미 만든 작품으로 참여 ({kindWorks.length})
                </button>
              )}
              <button className="btn btn-ghost btn-sm" data-testid={`event-later-btn-${ev.eventId}`} onClick={closeModal}>
                나중에 하기
              </button>
            </div>
            {doneCount > 0 && !isFinale && (
              <div className="news-progress-note">
                <Icon name="check" size={12} /> {doneCount}/{ev.steps.length} 단계 완료 — 천천히 해도 괜찮아요!
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <Modal title={`오늘의 마을 소식 · ${day}일차`} icon="bell" onClose={closeModal} className="news-card" testId="news-board">
      <div className="news-lead">
        <Icon name="info" size={15} /> 한 번에 메인 소식 1건과 깜짝 손님 1~2건만 와요. 시간 제한도 실패도 없어요!
      </div>

      {skippedToday && active.length === 0 && (
        <div className="news-rest-box" data-testid="news-skipped">
          <Icon name="sun" size={22} />
          <p>오늘의 소식은 잠시 쉬어 가고 있어요. 내일 다시 새 소식이 찾아와요!</p>
          <button
            className="btn btn-sage btn-sm"
            data-testid="news-restart-btn"
            onClick={() => {
              void restartEventsToday();
            }}
          >
            <Icon name="bell" size={14} /> 그래도 오늘 소식 받아 보기
          </button>
        </div>
      )}

      <div className="news-list">
        {main && renderEventCard(main, '메인 소식')}
        {surprises.map((ev) => renderEventCard(ev, '깜짝 손님'))}
      </div>

      {active.length === 0 && !skippedToday && (
        <div className="news-rest-box" data-testid="news-all-done">
          <Icon name="star" size={22} />
          <p>오늘의 소식은 모두 마쳤어요! 내일 또 새 소식이 찾아와요. 지금 손님을 직접 불러도 좋아요!</p>
        </div>
      )}

      {picker && (
        <div className="news-panel" data-testid="news-work-picker">
          <div className="news-panel-title">
            <Icon name={jobIcon(picker.kind)} size={15} /> {JOB_BY_ID[picker.kind]?.name ?? '가게'}에서 이미 만든 작품을 골라 전해요
            <button className="btn btn-ghost btn-xs" data-testid="news-work-picker-close" onClick={() => setPicker(null)}>
              닫기
            </button>
          </div>
          {pickerWorks.length === 0 ? (
            <p className="news-panel-empty">아직 이 가게의 작품이 없어요. 가게에서 하나 만들면 돼요!</p>
          ) : (
            <div className="news-work-grid">
              {pickerWorks.slice(0, 12).map((w) => {
                const p = workPayloadOf(w);
                return (
                  <button
                    key={w.id}
                    className="news-work-card"
                    data-testid={`news-work-${w.id}`}
                    onClick={() => {
                      void joinEventWithWork(picker.eventId, w.id).then((r) => {
                        if (r.ok) setPicker(null);
                        else setToast('이 작품으로는 지금 단계를 도울 수 없어요.', 'info', 'soft');
                      });
                    }}
                  >
                    <span className="news-work-img">{p ? <WorkImg payload={p} size={72} /> : <Icon name="palette" size={26} />}</span>
                    <span className="news-work-title">{w.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {inviteOpen && (
        <div className="news-panel" data-testid="news-invite-panel">
          <div className="news-panel-title">
            <Icon name="gift" size={15} /> 손님 직접 초대하기 — 어느 손님을 부를까요?
            <button className="btn btn-ghost btn-xs" data-testid="news-invite-close" onClick={() => setInviteOpen(false)}>
              닫기
            </button>
          </div>
          <div className="chip-row">
            <button
              className={`chip sm ${inviteJob === 'auto' ? 'on' : ''}`}
              data-testid="invite-job-auto"
              onClick={() => {
                sound.play('tap');
                setInviteJob('auto');
              }}
            >
              손님이 좋아하는 가게로
            </button>
            {openJobs.map((jid) => (
              <button
                key={jid}
                className={`chip sm ${inviteJob === jid ? 'on' : ''}`}
                data-testid={`invite-job-${jid}`}
                onClick={() => {
                  sound.play('tap');
                  setInviteJob(jid);
                }}
              >
                <Icon name={jobIcon(jid)} size={12} /> {JOB_BY_ID[jid]?.name ?? jid}
              </button>
            ))}
          </div>
          <div className="news-guest-grid">
            {unlocked.map((g) => {
              const stamp = data.village.guestStamps?.[g.id];
              return (
                <button
                  key={g.id}
                  className="news-guest-card"
                  data-testid={`invite-guest-${g.id}`}
                  onClick={() => {
                    void inviteGuest(g.id, inviteJob === 'auto' ? undefined : inviteJob).then((r) => {
                      if (r.ok) {
                        setInviteOpen(false);
                        setToast(`${g.name} 손님을 초대했어요! 마을에서 반겨 주세요!`, 'gift', 'good');
                      }
                    });
                  }}
                >
                  <AvatarImg appearance={g.appearance} size={46} />
                  <span className="news-guest-name">{g.name}</span>
                  <span className="news-guest-like">
                    <Icon name={jobIcon(g.likesKind)} size={11} /> {g.likesLabel}
                  </span>
                  <span className="news-guest-stamps" aria-label={`단골 도장 ${stamp?.stamps ?? 0}/${REGULAR_STAMP_GOAL}`}>
                    {'●'.repeat(stamp?.stamps ?? 0)}
                    {'○'.repeat(Math.max(0, REGULAR_STAMP_GOAL - (stamp?.stamps ?? 0)))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {visibleGuests.length > 0 && (
        <div className="news-guest-note" data-testid="news-guest-note">
          <Icon name="heart" size={13} /> 지금 마을에 놀러 온 손님: {visibleGuests.map((id) => guestDefOf(id)?.name).filter(Boolean).join(', ')} (최대 {MAX_VILLAGE_GUESTS}명)
        </div>
      )}

      <div className="modal-actions news-foot">
        <button
          className="btn btn-ghost btn-sm"
          data-testid="news-skip-btn"
          disabled={active.length === 0}
          onClick={() => {
            void skipEventsToday();
          }}
        >
          <Icon name="sun" size={14} /> 오늘은 건너뛰기
        </button>
        <button
          className="btn btn-sage btn-sm"
          data-testid="news-invite-btn"
          onClick={() => {
            sound.play('tap');
            setPicker(null);
            setInviteOpen((v) => !v);
          }}
        >
          <Icon name="gift" size={14} /> 손님 직접 초대하기
        </button>
        <button className="btn btn-primary btn-sm" data-testid="news-close-btn" onClick={closeModal}>
          닫기
        </button>
      </div>
    </Modal>
  );
}

/**
 * 이벤트 완료 축하 카드 — 미니게임 결과 창을 닫고 가게·마을로 돌아오면 다 함께 축하한다.
 * 화면 위에 떠 있지만 바깥 영역은 터치를 막지 않는다(pointer-events: none).
 */
export function EventCelebration() {
  const data = useGame((s) => s.data);
  const screen = useGame((s) => s.screen);
  const celebration = useGame((s) => s.eventCelebration);
  const dismiss = useGame((s) => s.dismissEventCelebration);
  if (!data || !celebration) return null;
  if (screen !== 'village' && screen !== 'interior' && screen !== 'album') return null;
  const crewName = (() => {
    const crew = data.residents.find((r) => !r.isGuide && r.jobId === celebration.heroJobId && r.id !== data.village.protagonistId);
    return crew?.name ?? null;
  })();
  return (
    <div className="event-celebration-layer" data-testid="event-celebration" role="status" aria-live="polite">
      <div className="event-celebration-card">
        <span className="event-celebration-ico" aria-hidden="true">
          <Icon name="celebrate" size={26} />
        </span>
        <div className="event-celebration-body">
          <div className="event-celebration-title">
            🎉 「{celebration.title}」 완료!{crewName ? ` ${crewName}와 함께 축하해요!` : ' 다 같이 축하해요!'}
          </div>
          <div className="event-celebration-line">{celebration.doneLine}</div>
          <div className="event-celebration-rewards">
            <span className="reward-chip coin">
              <Icon name="coin" size={13} /> +{celebration.rewardCoins}
            </span>
            <span className="reward-chip xp">
              <Icon name="star" size={12} /> +{celebration.rewardXp} XP
            </span>
            {celebration.guestName && (
              <span className="event-celebration-stamp" data-testid="event-celebration-stamp">
                <Icon name="heart" size={12} /> {celebration.guestName} 단골 도장 {celebration.guestStamps ?? 0}/{REGULAR_STAMP_GOAL}
              </span>
            )}
            {celebration.rareItemName && (
              <span className="event-celebration-rare" data-testid="event-celebration-rare">
                <Icon name="gift" size={12} /> 단골 선물: {celebration.rareItemName}
              </span>
            )}
            {celebration.newFriendName && (
              <span className="event-celebration-friend" data-testid="event-celebration-friend">
                <Icon name="user" size={12} /> 새 친구 소개: {celebration.newFriendName}
              </span>
            )}
          </div>
        </div>
        <button className="btn btn-primary btn-sm event-celebration-ok" data-testid="event-celebration-ok" onClick={dismiss}>
          <Icon name="check" size={14} /> 신나요!
        </button>
      </div>
    </div>
  );
}

/**
 * v3 5단계 — 마을 성장 축하 카드.
 * 마을 성장 단계가 오르면(분수·꽃 화단 → 노점·가로등 → 무대·배너) 이벤트 축하 카드 다음에 떠서
 * 새로 열린 풍경을 알리고, 이 순간도 추억첩에 남았음을 전한다.
 */
export function GrowthCelebration() {
  const data = useGame((s) => s.data);
  const screen = useGame((s) => s.screen);
  const growth = useGame((s) => s.growthCelebration);
  const eventCelebration = useGame((s) => s.eventCelebration);
  const dismiss = useGame((s) => s.dismissGrowthCelebration);
  if (!data || !growth || eventCelebration) return null;
  if (screen !== 'village' && screen !== 'interior' && screen !== 'album') return null;
  return (
    <div className="event-celebration-layer growth-celebration-layer" data-testid="growth-celebration" role="status" aria-live="polite">
      <div className="event-celebration-card growth-celebration-card">
        <span className="event-celebration-ico growth-celebration-ico" aria-hidden="true">
          <Icon name="sprout" size={26} />
        </span>
        <div className="event-celebration-body">
          <div className="event-celebration-title">
            🌱 마을이 한 뼘 자랐어요! <b data-testid="growth-celebration-title">Lv.{growth.level} · {growth.title}</b>
          </div>
          <div className="event-celebration-line">{growth.description} 이 순간은 마을 추억첩에도 남았어요!</div>
        </div>
        <button className="btn btn-primary btn-sm event-celebration-ok" data-testid="growth-celebration-ok" onClick={dismiss}>
          <Icon name="check" size={14} /> 좋아요!
        </button>
      </div>
    </div>
  );
}
