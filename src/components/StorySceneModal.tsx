import { useGame } from '../store/gameStore';
import { Icon } from './Icon';
import { AvatarImg, KoText } from './common';
import { sound } from '../audio/sound';
import { crewOfShop } from '../domain/firstJob';
import { JOB_BY_ID } from '../data/jobs';
import { josa } from '../domain/josa';

/**
 * v2.2 (Phase 1 · 축 6) — 서사형 생활 사건의 ‘장면 카드’.
 *  · kind 'prologue' = 발단: 먼저 일어난 작은 사건 (부탁 아님 · 선택 없음)
 *  · kind 'afterglow' = 여운: 해결 순간의 반응 · 마을 변화 · 추억 한 줄 (보고 버튼 없음)
 * 화면 아래에 잠깐 떠 있는 카드 — 확인([좋아!])하면 큐의 다음 장면으로 넘어간다.
 */
export default function StorySceneModal() {
  const data = useGame((s) => s.data);
  const screen = useGame((s) => s.screen);
  const queue = useGame((s) => s.storyQueue);
  const dismiss = useGame((s) => s.dismissStoryScene);
  const eventCelebration = useGame((s) => s.eventCelebration);
  if (!data || queue.length === 0) return null;
  // 미니게임 결과 창·축하 카드·다른 장면과 겹치지 않게: 마을·실내·앨범에서만 보여 준다
  if (screen !== 'village' && screen !== 'interior' && screen !== 'album') return null;
  if (eventCelebration) return null;
  const scene = queue[0];
  const story = scene.story;
  const jobId = story.motive?.fromJobId ?? story.prologue.speakerJobId ?? null;
  const crew = jobId ? crewOfShop(data, jobId) : undefined;
  const shop = jobId ? data.buildings.find((b) => b.jobId === jobId) : undefined;
  const shopName = shop ? shop.customName || shop.facade.signText || JOB_BY_ID[shop.jobId].buildingName : jobId ? JOB_BY_ID[jobId]?.buildingName ?? '가게' : '마을';
  const crewName = crew?.name ?? (jobId ? '친구' : '주인공');
  const isAfter = scene.kind === 'afterglow';
  return (
    <div className="story-scene-layer" data-testid="story-scene" data-kind={scene.kind} data-template={story.templateId} role="status" aria-live="polite">
      <div className="story-scene-card">
        <div className="story-scene-head">
          <span className="story-scene-ico" aria-hidden="true">
            <Icon name={isAfter ? 'sparkle' : 'book'} size={18} />
          </span>
          <div className="story-scene-headtext">
            <div className="story-scene-kind" data-testid="story-scene-kind">
              {isAfter ? '이야기 여운' : '새 이야기의 발단'} · {shopName}
            </div>
            <div className="story-scene-title" data-testid="story-scene-title">
              {story.title}
            </div>
          </div>
          {crew && (
            <span className="story-scene-avatar">
              <AvatarImg appearance={crew.appearance} size={40} />
            </span>
          )}
        </div>
        {isAfter ? (
          <>
            <p className="story-scene-line" data-testid="story-scene-react">
              {/* v2.2-fix3 — 반응 문장은 ‘콩이가 …웃었어요’ 같은 3인칭 서술이라 화자 접두사(콩이:)를 붙이지 않는다 */}
              <KoText text={story.afterglow.reactLine} />
            </p>
            <p className="story-scene-world" data-testid="story-scene-world">
              <KoText text={story.afterglow.worldLine} />
            </p>
            <div className="story-scene-memory" data-testid="story-scene-memory">
              <Icon name="heart" size={13} /> <KoText text={story.afterglow.memoryLine} />
            </div>
            {(story.reward.coins > 0 || story.reward.xp > 0) && (
              <div className="story-scene-rewards">
                {story.reward.coins > 0 && (
                  <span className="reward-chip coin">
                    <Icon name="coin" size={13} /> +{story.reward.coins}
                  </span>
                )}
                {story.reward.xp > 0 && (
                  <span className="reward-chip xp">
                    <Icon name="star" size={12} /> +{story.reward.xp} XP
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <p className="story-scene-line" data-testid="story-scene-prologue">
              <KoText text={story.prologue.line} />
            </p>
            <p className="story-scene-hint">
              {crewName}
              {josa(crewName, '이/가')} 궁금해할 것 같아요. {shopName}에 들러 이야기를 나눠 보세요.
            </p>
          </>
        )}
        <div className="story-scene-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="story-scene-ok"
            onClick={() => {
              sound.play('select');
              dismiss();
            }}
          >
            <Icon name="check" size={14} /> {isAfter ? '좋아!' : '알겠어요'}
          </button>
        </div>
      </div>
    </div>
  );
}
