import { useGame } from '../store/gameStore';
import { Modal, KoText } from './common';
import { Icon, jobIcon } from './Icon';
import type { NightDiaryEntry } from '../domain/types';
import { sound } from '../audio/sound';

/**
 * v2.4 (Phase 3 · 축 1) — 오늘 밤 마을 일기 카드.
 *  · [하루 마무리하기] → 짧은 밤 연출 → 이 카드(‘N일차 밤’ · 사실 기반 2~3줄 · 오늘 작품 미니 토큰)
 *  · [잘 자요, 내일 만나요] → 일기를 집에 넣고 다음 날 아침으로(endDayInHome)
 *  · [아직 더 놀래요] → 일기를 남기지 않고 집에 그대로 머문다(저녁 조명은 유지)
 */
export default function NightDiaryModal({ entry }: { entry: NightDiaryEntry }) {
  const endDayInHome = useGame((s) => s.endDayInHome);
  const cancelHomeNight = useGame((s) => s.cancelHomeNight);
  return (
    <Modal
      title={`${entry.day}일차 밤 · 오늘의 마을 일기`}
      icon="moon"
      onClose={() => {
        sound.play('tap');
        cancelHomeNight();
      }}
      className="night-diary-modal"
      testId="night-diary-modal"
    >
      <div className="night-diary-card" data-testid="night-diary-card" data-day={entry.day}>
        <div className="night-diary-sky" aria-hidden="true">
          <span className="night-diary-moon">
            <Icon name="moon" size={22} />
          </span>
          <span className="night-diary-star s1">✦</span>
          <span className="night-diary-star s2">✧</span>
          <span className="night-diary-star s3">✦</span>
        </div>
        <div className="night-diary-lines" role="status" aria-live="polite">
          {entry.lines.map((line, i) => (
            <p key={i} className="night-diary-line" data-testid={`night-diary-line-${i}`}>
              <KoText text={line} />
            </p>
          ))}
        </div>
        {entry.workToken && (
          <div className="night-diary-token" data-testid="night-diary-token">
            <span className="night-diary-token-ico" aria-hidden="true">
              <Icon name={jobIcon(entry.workToken.jobId)} size={14} />
            </span>
            <span className="night-diary-token-text">
              <b>{entry.workToken.title}</b>
              {entry.workToken.note ? <small> · {entry.workToken.note}</small> : null}
            </span>
          </div>
        )}
      </div>
      <div className="modal-actions night-diary-actions">
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="night-diary-cancel"
          onClick={() => {
            sound.play('tap');
            cancelHomeNight();
          }}
        >
          아직 더 놀래요
        </button>
        <button
          type="button"
          className="btn btn-primary"
          data-testid="night-diary-sleep"
          onClick={() => {
            sound.play('select');
            void endDayInHome();
          }}
        >
          <Icon name="sun" size={15} /> 잘 자요, 내일 만나요
        </button>
      </div>
      <p className="night-diary-note">오늘 만든 것과 마을에서 있었던 일만 담았어요. 내일 아침에 다시 만나요!</p>
    </Modal>
  );
}

/** 일기 보관함 — 집 화면과 수첩 ‘이야기’ 탭에서 지난 밤 일기를 다시 읽는다(최신이 위) */
export function DiaryArchive({ entries, compact = false }: { entries: NightDiaryEntry[]; compact?: boolean }) {
  if (entries.length === 0) {
    return (
      <div className="diary-archive-empty" data-testid="diary-archive-empty">
        <Icon name="moon" size={15} />
        <span>아직 남긴 밤 일기가 없어요. 우리 집에서 [하루 마무리하기]를 누르면 오늘 밤 일기가 여기에 남아요.</span>
      </div>
    );
  }
  const list = [...entries].sort((a, b) => b.day - a.day || b.createdAt - a.createdAt);
  return (
    <div className={`diary-archive ${compact ? 'is-compact' : ''}`} data-testid="diary-archive" data-count={list.length}>
      {list.map((d) => (
        <article key={d.id} className="diary-archive-card" data-testid={`diary-archive-${d.id}`} data-day={d.day}>
          <header className="diary-archive-head">
            <span className="diary-archive-day">
              <Icon name="moon" size={12} /> {d.day}일차 밤
            </span>
            {d.workToken && (
              <span className="diary-archive-token">
                <Icon name={jobIcon(d.workToken.jobId)} size={11} /> {d.workToken.title}
              </span>
            )}
          </header>
          {d.lines.map((line, i) => (
            <p key={i} className="diary-archive-line">
              <KoText text={line} />
            </p>
          ))}
        </article>
      ))}
    </div>
  );
}
