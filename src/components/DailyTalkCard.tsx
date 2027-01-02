import { useMemo, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Icon, jobIcon } from './Icon';
import { AvatarImg, KoText } from './common';
import { sound } from '../audio/sound';
import { crewOfShop, protagonistOf } from '../domain/firstJob';
import { JOB_BY_ID } from '../data/jobs';
import { DAY_PHASE_LABEL, dayPhaseOf } from '../domain/dayPhase';
import { getShopName } from '../domain/logic';
import type { JobId } from '../domain/types';

/**
 * v2.2 (Phase 1 · 축 4-4) — 주민에게 말을 걸면 열리는 일상 대화 카드 (무제한).
 *  · 시간대 인사 · 취향/오늘 마을 소식/잡담 3줄 + 기억 대사(있으면 맨 위에 강조)
 *  · 부탁 아님 · 보상 없음 · [더 듣기]로 몇 번이든 이어서 들을 수 있다(저장 없음·자동 사건 카운트 밖)
 */
export default function DailyTalkCard({ jobId, onClose }: { jobId: JobId | null; onClose: () => void }) {
  const data = useGame((s) => s.data);
  const talkToCrew = useGame((s) => s.talkToCrew);
  const [turn, setTurn] = useState(0);
  const talk = useMemo(() => talkToCrew(jobId, turn), [talkToCrew, jobId, turn, data]);
  if (!data || !talk) return null;
  const crew = jobId ? crewOfShop(data, jobId) : protagonistOf(data);
  const shop = jobId ? data.buildings.find((b) => b.jobId === jobId) : undefined;
  const shopName = shop ? getShopName(shop) : '';
  const jobName = jobId ? JOB_BY_ID[jobId]?.name ?? '' : '마을 주인공';
  const phase = dayPhaseOf(data);
  return (
    <div className="daily-talk-card" data-testid="daily-talk-card" data-job={jobId ?? 'player'} data-turn={turn} role="dialog" aria-label={`${talk.speaker}와의 일상 대화`}>
      <div className="daily-talk-head">
        <span className="daily-talk-avatar" aria-hidden="true">
          {crew ? <AvatarImg appearance={crew.appearance} size={40} /> : <Icon name="user" size={22} />}
        </span>
        <div className="daily-talk-headtext">
          <div className="daily-talk-name" data-testid="daily-talk-name">
            {jobId && <Icon name={jobIcon(jobId)} size={13} />} {talk.speaker}
            <span className="daily-talk-tag">
              {DAY_PHASE_LABEL[phase]} · {jobName}
              {shopName ? ` · ${shopName}` : ''}
            </span>
          </div>
        </div>
      </div>
      {talk.memory && (
        <div className="daily-talk-memory" data-testid="daily-talk-memory">
          <Icon name="heart" size={12} /> <KoText text={talk.memory} />
        </div>
      )}
      <div className="daily-talk-lines" role="status" aria-live="polite">
        {talk.lines.map((l, i) => (
          <p key={i} className="daily-talk-line" data-testid={`daily-talk-line-${i}`}>
            <KoText text={l} />
          </p>
        ))}
      </div>
      <div className="daily-talk-actions">
        <button
          type="button"
          className="btn btn-sage btn-sm"
          data-testid="daily-talk-more"
          onClick={() => {
            sound.play('tap');
            setTurn((t) => t + 1);
          }}
        >
          <Icon name="sparkle" size={13} /> 더 듣기
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="daily-talk-close"
          onClick={() => {
            sound.play('tap');
            onClose();
          }}
        >
          그만 듣기
        </button>
      </div>
    </div>
  );
}
