import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, AvatarImg, KoText } from './common';
import { Icon, jobIcon } from './Icon';
import { TodayModal } from './Modals';
import { NewsBoardModal } from './NewsBoardModal';
import { DiaryArchive } from './NightDiaryModal';
import { homeDiariesOf } from '../domain/home';
import { sound } from '../audio/sound';
import { activeSeriesOf, openLifeStories, storyProgressLine, seriesEpisodeLine, seriesOf, lifeStoriesOf } from '../domain/lifeStories';
import { seriesTemplateOf } from '../data/storySeries';
import { crewOfShop } from '../domain/firstJob';
import { JOB_BY_ID } from '../data/jobs';
import { getShopName } from '../domain/logic';
import type { GameData, LifeStory } from '../domain/types';

export type NotebookTab = 'today' | 'news' | 'story';

const STAGE_LABEL: Record<string, string> = {
  prologue: '발단',
  offer: '이야기 기다림',
  active: '이야기 진행 중',
};

function StoryCard({ data, story }: { data: GameData; story: LifeStory }) {
  const jobId = story.motive?.fromJobId ?? story.prologue.speakerJobId ?? null;
  const crew = jobId ? crewOfShop(data, jobId) : undefined;
  const shop = jobId ? data.buildings.find((b) => b.jobId === jobId) : undefined;
  const shopName = shop ? getShopName(shop) : jobId ? JOB_BY_ID[jobId]?.buildingName ?? '가게' : '마을';
  return (
    <div className="story-card" data-testid={`story-card-${story.id}`} data-stage={story.stage}>
      {crew && (
        <span className="story-card-avatar" aria-hidden="true">
          <AvatarImg appearance={crew.appearance} size={34} />
        </span>
      )}
      <div className="story-card-body">
        <div className="story-card-head">
          <b className="story-card-title">{story.title}</b>
          <span className={`story-card-chip ${story.stage}`}>
            <Icon name={story.stage === 'active' ? 'sparkle' : 'book'} size={11} /> {STAGE_LABEL[story.stage] ?? story.stage}
          </span>
        </div>
        <div className="story-card-line"><KoText text={storyProgressLine(data, story)} /></div>
        <div className="story-card-shop">
          <Icon name={jobId ? jobIcon(jobId) : 'home'} size={11} /> {shopName}
          {crew ? ` · ${crew.name}` : ''}
        </div>
      </div>
    </div>
  );
}

/** v2.2 (Phase 1 · 축 6/축 4) — 수첩 ‘이야기’ 탭: 진행·기다림·발단 이야기 + 연작 + 최근 마무리 */
export function StoryList() {
  const data = useGame((s) => s.data);
  const openTableau = useGame((s) => s.openTableau);
  if (!data) return null;
  const open = openLifeStories(data);
  const waiting = open.filter((s) => s.stage === 'offer' || s.stage === 'prologue');
  const active = open.filter((s) => s.stage === 'active');
  const done = lifeStoriesOf(data.village)
    .stories.filter((s) => s.stage === 'done')
    .sort((a, b) => (b.afterglow.doneDay ?? 0) - (a.afterglow.doneDay ?? 0))
    .slice(0, 4);
  const series = activeSeriesOf(data);
  const seriesTpl = series ? seriesTemplateOf(series.templateId) : null;
  const ep = series ? series.episodes.find((e) => e.ep === series.episode) ?? null : null;
  const doneSeries = seriesOf(data)
    .filter((s) => s.status === 'done' && !!s.tableauId)
    .slice(-3)
    .reverse();
  return (
    <div className="story-list" data-testid="story-list">
      <div className="story-list-lead">
        <Icon name="book" size={14} /> 마을에서 일어난 작은 사건이 이야기가 돼요. 친구가 말을 걸면 여기에 담겨요.
      </div>

      {series && (
        <section
          className="story-series"
          data-testid="story-series-card"
          data-episode={series.episode}
          data-total={series.totalEpisodes}
          data-status={series.status}
          data-tableau={series.tableauId ?? ''}
        >
          <div className="story-series-head">
            <span className="story-series-chip">
              <Icon name="sparkle" size={12} /> 연작 · {series.episode}/{series.totalEpisodes}일차
            </span>
            <b>{series.title}</b>
          </div>
          <p className="story-series-line">{ep?.line ?? seriesEpisodeLine(series) ?? ''}</p>
          {((series.status === 'finale' && !series.tableauId) || (series.contributedJobIds ?? []).length > 0 || !!series.tableauId) && (
            <div className="story-series-actions" data-testid="story-series-actions">
              {series.status === 'finale' && !series.tableauId && (
                <p className="story-series-finale" data-testid="story-series-finale">
                  <Icon name="celebrate" size={12} /> 오늘 저녁, 광장에서 「{series.title}」가 열려요!
                </p>
              )}
              {(series.contributedJobIds ?? []).length > 0 && (
                <p className="story-series-joined" data-testid="story-series-joined">
                  <Icon name="heart" size={12} /> 내가 보탠 가게 {(series.contributedJobIds ?? []).length}곳
                </p>
              )}
              {series.tableauId && (
                <button
                  type="button"
                  className="btn btn-sage btn-sm story-series-tableau-btn"
                  data-testid="story-series-tableau"
                  data-tableau-id={series.tableauId}
                  onClick={() => {
                    sound.play('select');
                    openTableau(series.tableauId!);
                  }}
                >
                  <Icon name="celebrate" size={13} /> 그날의 한 컷 다시 보기
                </button>
              )}
            </div>
          )}
          {seriesTpl?.episodes && (
            <ol className="story-series-episodes" data-testid="story-series-episodes">
              {series.episodes.map((e) => (
                <li key={e.ep} className={`story-series-ep ${e.ep === series.episode ? 'now' : e.ep < series.episode ? 'past' : ''}`} data-ep={e.ep}>
                  <span className="story-series-ep-n">{e.ep}일차</span> {e.line}
                  {e.day <= data.village.day ? null : <small> · {e.day}일차</small>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {doneSeries.length > 0 && (
        <section className="story-section story-done-series" data-testid="story-done-series-section">
          <h4 className="story-section-title">지난 연작의 한 컷</h4>
          {doneSeries.map((s) => (
            <div key={s.id} className="story-done-card story-done-series-card" data-testid={`story-done-series-${s.id}`}>
              <div className="story-done-title">
                <Icon name="celebrate" size={12} /> {s.title}
                <small> · {s.finaleDay}일차</small>
              </div>
              {s.tableauId && (
                <button
                  type="button"
                  className="btn btn-sage btn-sm"
                  data-testid="story-done-series-tableau"
                  data-tableau-id={s.tableauId}
                  onClick={() => {
                    sound.play('select');
                    openTableau(s.tableauId!);
                  }}
                >
                  <Icon name="celebrate" size={12} /> 한 컷 다시 보기
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {active.length > 0 && (
        <section className="story-section" data-testid="story-active-section">
          <h4 className="story-section-title">지금 이어 가는 이야기</h4>
          {active.map((s) => (
            <StoryCard key={s.id} data={data} story={s} />
          ))}
        </section>
      )}

      {waiting.length > 0 && (
        <section className="story-section" data-testid="story-waiting-section">
          <h4 className="story-section-title">이야기를 기다리는 곳</h4>
          {waiting.map((s) => (
            <StoryCard key={s.id} data={data} story={s} />
          ))}
        </section>
      )}

      {open.length === 0 && (
        <div className="story-empty" data-testid="story-empty">
          <Icon name="heart" size={16} />
          <p>지금은 열린 이야기가 없어요. 가게에 들러 크루와 이야기를 나눠 보세요 — 첫 이야기는 그때 열려요!</p>
        </div>
      )}

      {done.length > 0 && (
        <section className="story-section" data-testid="story-done-section">
          <h4 className="story-section-title">최근 마무리된 이야기</h4>
          {done.map((s) => (
            <div key={s.id} className="story-done-card" data-testid={`story-done-${s.id}`}>
              <div className="story-done-title">
                <Icon name="check" size={12} /> {s.title}
                {s.afterglow.doneDay ? <small> · {s.afterglow.doneDay}일차</small> : null}
              </div>
              <div className="story-done-line"><KoText text={s.afterglow.memoryLine} /></div>
            </div>
          ))}
        </section>
      )}

      {/* v2.4 — 지난 밤 일기: 집에서 하루를 마무리하며 남긴 밤 일기를 여기서도 다시 읽는다 */}
      <section className="story-section diary-notebook-section" data-testid="notebook-diary-section">
        <h4 className="story-section-title">
          <Icon name="moon" size={13} /> 지난 밤 일기
        </h4>
        <DiaryArchive entries={homeDiariesOf(data.village)} compact />
      </section>
    </div>
  );
}

/**
 * v1.3 수첩 — 마을 상단의 '오늘'과 '소식'을 한곳에 묶은 두 탭 창.
 *  - 오늘: 지금 만들 수 있는 대표 주문·오늘의 현황 (TodayModal)
 *  - 소식: 수락한 부탁·놀러 온 손님·새 부탁 (NewsBoardModal)
 *  - v2.2 이야기: 서사형 생활 사건(발단→동기→여운)과 연작 골격 (StoryList)
 */
export default function NotebookModal({ initialTab = 'today' }: { initialTab?: NotebookTab } = {}) {
  const closeModal = useGame((s) => s.closeModal);
  const data = useGame((s) => s.data);
  const [tab, setTab] = useState<NotebookTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  if (!data) return null;
  const pick = (next: NotebookTab) => {
    sound.play('tap');
    setTab(next);
  };
  return (
    <Modal
      title={`수첩 · ${data.village.day}일차`}
      icon="notebook"
      onClose={closeModal}
      className="notebook-modal"
      testId="notebook-modal"
    >
      <div className="notebook-tabs" role="tablist" aria-label="수첩 탭">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'today'}
          className={`notebook-tab ${tab === 'today' ? 'on' : ''}`}
          data-testid="notebook-tab-today"
          onClick={() => pick('today')}
        >
          <Icon name="sun" size={15} /> 오늘
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'story'}
          className={`notebook-tab ${tab === 'story' ? 'on' : ''}`}
          data-testid="notebook-tab-story"
          onClick={() => pick('story')}
        >
          <Icon name="book" size={15} /> 이야기
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'news'}
          className={`notebook-tab ${tab === 'news' ? 'on' : ''}`}
          data-testid="notebook-tab-news"
          onClick={() => pick('news')}
        >
          <Icon name="bell" size={15} /> 소식
        </button>
      </div>
      <div className="notebook-body" role="tabpanel" data-tab={tab}>
        {tab === 'today' && <TodayModal embedded />}
        {tab === 'story' && <StoryList />}
        {tab === 'news' && <NewsBoardModal embedded />}
      </div>
    </Modal>
  );
}
