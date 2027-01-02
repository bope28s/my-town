import { useState } from 'react';
import { useGame } from '../store/gameStore';
import { Icon, jobIcon } from './Icon';
import { AvatarImg, KoText } from './common';
import { sound } from '../audio/sound';
import { crewOfShop } from '../domain/firstJob';
import { JOB_BY_ID } from '../data/jobs';
import { getShopName } from '../domain/logic';
import { offerLifeStory, storyForShop } from '../domain/lifeStories';
import type { JobId } from '../domain/types';

/**
 * v2.2 (Phase 1 · 축 6) — 가게 실내에서 만난 크루의 ‘이야기 한 줄 대화’ 카드.
 *  · 발단만 본 이야기: [이야기 듣기] → 동기(offer) 공개
 *  · 동기(offer): 초상화 + 대사 + [응, 해 볼게] / [다음에] / (gift 가능한 이야기면) [이미 만든 작품 선물하기]
 *  · 진행 중(active): 지금 이 가게에서 할 일을 알려 준다 (보고 버튼 없음 — 작품을 만들면 자동 인식)
 * 구 자동 이벤트의 ‘수락하기/보고하기’ 카드(InteriorScreen 의 기존 부탁 카드)는 구 세이브 호환 전용으로 남는다.
 */
export default function StoryTalkCard({ jobId, onClose }: { jobId: JobId; onClose: () => void }) {
  const data = useGame((s) => s.data);
  const acceptStory = useGame((s) => s.acceptStory);
  const declineStory = useGame((s) => s.declineStory);
  const giftStory = useGame((s) => s.giftStory);
  const openStoryOffer = useGame((s) => s.openStoryOffer);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const view = storyForShop(data, jobId);
  if (!view) return null;
  const { story, phase } = view;
  const crew = crewOfShop(data, jobId);
  const shop = data.buildings.find((b) => b.jobId === jobId);
  const shopName = shop ? getShopName(shop) : JOB_BY_ID[jobId]?.buildingName ?? '가게';
  const step = story.steps[story.step] ?? null;
  const giftKind = story.motive?.acceptKind === 'gift' ? step?.acceptKind ?? jobId : null;
  const giftWorks = giftKind ? data.works.filter((w) => w.jobId === giftKind && !w.giftedTo).sort((a, b) => b.createdAt - a.createdAt) : [];
  const crewName = crew?.name ?? '친구';

  const doAccept = async () => {
    if (busy) return;
    setBusy(true);
    sound.play('select');
    const ok = await acceptStory(story.id);
    setBusy(false);
    if (ok) onClose();
  };
  const doDecline = async () => {
    sound.play('tap');
    await declineStory(story.id);
    onClose();
  };
  const doGift = async (workId: string) => {
    if (busy) return;
    setBusy(true);
    sound.play('select');
    const res = await giftStory(story.id, workId);
    setBusy(false);
    if (res.ok) onClose();
  };
  const doListen = async () => {
    sound.play('select');
    await openStoryOffer(story.id);
  };

  return (
    <div
      className="story-talk-card interior-story-card"
      data-testid="story-talk-card"
      data-phase={phase}
      data-story-id={story.id}
      data-template={story.templateId}
      role="dialog"
      aria-label={`${crewName}의 이야기`}
    >
      <div className="story-talk-head">
        {crew && (
          <span className="story-talk-avatar" aria-hidden="true">
            <AvatarImg appearance={crew.appearance} size={36} />
          </span>
        )}
        <div className="story-talk-headtext">
          <div className="story-talk-title" data-testid="story-talk-title">
            <Icon name="book" size={12} /> {story.title}
          </div>
          <div className="story-talk-who">{crewName} · {shopName}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-xs story-talk-x" data-testid="story-talk-close" aria-label="대화 닫기" onClick={onClose}>
          <Icon name="close" size={13} />
        </button>
      </div>

      {phase === 'prologue' && (
        <>
          <p className="story-talk-line" data-testid="story-talk-line">
            <KoText text={story.prologue.line} />
          </p>
          <div className="story-talk-actions">
            <button type="button" className="btn btn-primary btn-sm" data-testid="story-talk-listen" onClick={() => void doListen()}>
              <Icon name="book" size={14} /> 이야기 듣기
            </button>
            <button type="button" className="btn btn-ghost btn-sm" data-testid="story-talk-decline" onClick={onClose}>
              다음에
            </button>
          </div>
        </>
      )}

      {phase === 'offer' && story.motive && (
        <>
          <p className="story-talk-line" data-testid="story-talk-line">
            <b>{crewName}</b>: <KoText text={story.motive.line} />
          </p>
          {story.title && story.afterglow.memoryLine && (
            <p className="story-talk-sub">
              <Icon name="heart" size={12} /> 이 이야기는 ‘{story.title}’로 추억첩에 남아요.
            </p>
          )}
          {picking ? (
            <div className="story-talk-gifts" data-testid="story-talk-gift-list">
              <div className="story-talk-gifts-title">
                <Icon name={jobIcon(giftKind ?? jobId)} size={13} /> 어떤 작품을 선물할까요?
              </div>
              {giftWorks.length === 0 ? (
                <p className="story-talk-sub">아직 선물할 수 있는 작품이 없어요. 위의 [만들기]로 하나 만들면 돼요!</p>
              ) : (
                <div className="story-talk-gift-grid">
                  {giftWorks.slice(0, 8).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className="story-talk-gift-item"
                      data-testid={`story-talk-gift-item-${w.id}`}
                      disabled={busy}
                      onClick={() => void doGift(w.id)}
                    >
                      <Icon name={jobIcon(w.jobId)} size={13} /> 「{w.title}」
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPicking(false)}>
                돌아가기
              </button>
            </div>
          ) : (
            <div className="story-talk-actions">
              <button type="button" className="btn btn-primary btn-sm" data-testid="story-talk-accept" disabled={busy} onClick={() => void doAccept()}>
                <Icon name="check" size={14} /> 응, 해 볼게
              </button>
              {story.motive.acceptKind === 'gift' && (
                <button type="button" className="btn btn-sage btn-sm" data-testid="story-talk-gift" disabled={busy} onClick={() => setPicking(true)}>
                  <Icon name="gift" size={14} /> 이미 만든 작품 선물하기 ({giftWorks.length})
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" data-testid="story-talk-decline" disabled={busy} onClick={() => void doDecline()}>
                다음에
              </button>
            </div>
          )}
        </>
      )}

      {phase === 'active_here' && (
        <>
          <p className="story-talk-line" data-testid="story-talk-line">
            <b>{crewName}</b>: <KoText text={step?.instruction ?? story.motive?.line ?? ''} />
          </p>
          <p className="story-talk-sub">
            <Icon name="sparkle" size={12} /> 작품을 만들면 바로 이어져요 — 보고 버튼 없이 이야기가 마무리돼요.
          </p>
          <div className="story-talk-actions">
            {giftKind && giftWorks.length > 0 && !picking && (
              <button type="button" className="btn btn-sage btn-sm" data-testid="story-talk-gift" disabled={busy} onClick={() => setPicking(true)}>
                <Icon name="gift" size={14} /> 이미 만든 작품 선물하기 ({giftWorks.length})
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" data-testid="story-talk-close-2" onClick={onClose}>
              알겠어요
            </button>
          </div>
          {picking && (
            <div className="story-talk-gifts" data-testid="story-talk-gift-list">
              <div className="story-talk-gift-grid">
                {giftWorks.slice(0, 8).map((w) => (
                  <button key={w.id} type="button" className="story-talk-gift-item" data-testid={`story-talk-gift-item-${w.id}`} disabled={busy} onClick={() => void doGift(w.id)}>
                    <Icon name={jobIcon(w.jobId)} size={13} /> 「{w.title}」
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {(phase === 'active_elsewhere' || phase === 'active_waiting') && (
        <>
          <p className="story-talk-line" data-testid="story-talk-line">
            <b>{crewName}</b>:{' '}
            <KoText text={phase === 'active_waiting' ? `「${story.title}」 이야기를 같이 이어 가요!` : `「${story.title}」 이야기가 진행 중이에요.`} />
          </p>
          <div className="story-talk-actions">
            <button type="button" className="btn btn-ghost btn-sm" data-testid="story-talk-close-2" onClick={onClose}>
              알겠어요
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export { offerLifeStory };
