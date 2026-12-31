import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal } from './common';
import { Icon } from './Icon';
import { TodayModal } from './Modals';
import { NewsBoardModal } from './NewsBoardModal';
import { sound } from '../audio/sound';

export type NotebookTab = 'today' | 'news';

/**
 * v1.3 수첩 — 마을 상단의 '오늘'과 '소식'을 한곳에 묶은 두 탭 창.
 *  - 오늘: 지금 만들 수 있는 대표 주문·오늘의 현황 (TodayModal)
 *  - 소식: 수락한 부탁·놀러 온 손님·새 부탁 (NewsBoardModal)
 * 열 때 탭을 고를 수 있고, 두 탭은 각각 기존 내용을 그대로 담는다.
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
          aria-selected={tab === 'news'}
          className={`notebook-tab ${tab === 'news' ? 'on' : ''}`}
          data-testid="notebook-tab-news"
          onClick={() => pick('news')}
        >
          <Icon name="bell" size={15} /> 소식
        </button>
      </div>
      <div className="notebook-body" role="tabpanel" data-tab={tab}>
        {tab === 'today' ? <TodayModal embedded /> : <NewsBoardModal embedded />}
      </div>
    </Modal>
  );
}
