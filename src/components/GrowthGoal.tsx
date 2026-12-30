import { useMemo, useState } from 'react';
import { jobGrowthGoal } from '../data/growth';
import { JOB_BY_ID } from '../data/jobs';
import { assetUrl } from '../assets';
import { useAssetPathsReady } from '../hooks/useAssetReady';
import { itemThumbUrl } from '../render/items';
import { residentThumbUrl } from '../render/resident';
import type { AccessoryId, JobId, ResidentAppearance } from '../domain/types';
import { Icon } from './Icon';

const BASE_PREVIEW_APP: ResidentAppearance = {
  skin: '#FBE3CE',
  hairStyle: 'short',
  hairColor: '#8A5E45',
  outfitStyle: 'baker_apron',
  outfitColor: '#E8B6B5',
  accessory: 'baker_hat',
};

/**
 * 다음 성장 목표 & 보상 예고 카드 — 직업별(제빵사·플로리스트·수의사·패션디자이너)로 바뀐다.
 *  - `제빵사 Lv.2 도전 (20/60 XP)` 진행 막대 + 다음 레벨 보상 미리보기(새 레시피 · 특별 가구 · 특별 소품)
 *  - collapsible: 방을 가리면 안 되는 곳에서는 작은 배지(접힘)로 시작한다.
 */
export default function GrowthGoal({
  xp,
  jobId = 'baker',
  compact = false,
  testId = 'growth-goal',
  className = '',
  collapsible = false,
  defaultOpen = true,
}: {
  xp: number;
  jobId?: JobId;
  compact?: boolean;
  testId?: string;
  className?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const goal = useMemo(() => jobGrowthGoal(jobId, xp), [jobId, xp]);
  const jobName = JOB_BY_ID[jobId]?.name ?? '제빵사';
  const outfitThumb = useMemo(() => {
    const acc = (goal.next?.outfit.accessory ?? 'baker_hat') as AccessoryId;
    return residentThumbUrl(BASE_PREVIEW_APP, 'accessory', 72, { accessory: acc });
  }, [goal.next?.outfit.accessory]);
  // 레시피 미리보기 그림은 그 직업 폴더(런타임 에셋)에 있다 — 없으면 지연 로딩하고 준비되면 보여 준다
  const recipeThumbPath = goal.next?.recipe.thumb ?? '';
  const recipeThumbReady = useAssetPathsReady(useMemo(() => (recipeThumbPath ? [recipeThumbPath] : []), [recipeThumbPath]));

  if (!goal.next) {
    return (
      <div className={`growth-goal ${compact ? 'compact' : ''} ${className}`} data-testid={testId} data-level={goal.currentLevel} data-job={jobId}>
        <span className="growth-title">
          <Icon name="star" size={15} /> {jobName} Lv.{goal.currentLevel} — 최고 레벨이에요!
        </span>
      </div>
    );
  }
  const next = goal.next;
  const pct = Math.round(goal.ratio * 100);

  // 접힌 콤팩트 배지 — 방 인테리어를 가리지 않는 작은 알약
  if (collapsible && !open) {
    return (
      <button
        type="button"
        className={`growth-goal growth-pill ${compact ? 'compact' : ''} ${className}`}
        data-testid={testId}
        data-level={goal.currentLevel}
        data-job={jobId}
        data-collapsed="true"
        aria-expanded={false}
        aria-label={`${jobName} Lv.${next.level} 도전 목표 펼쳐 보기`}
        onClick={() => setOpen(true)}
      >
        <span className="growth-pill-main">
          <Icon name="star" size={15} />
          <span className="growth-title">
            {jobName} Lv.{next.level} 도전 <b data-testid="growth-xp">({xp}/{next.xpNeeded} XP)</b>
          </span>
        </span>
        <span className="growth-pct">{pct}%</span>
        <span className="growth-pill-caret" aria-hidden="true">
          ▾
        </span>
        <span className="growth-pill-bar" aria-hidden="true">
          <span className="growth-fill" style={{ width: `${pct}%` }} />
        </span>
      </button>
    );
  }

  return (
    <div
      className={`growth-goal ${compact ? 'compact' : ''} ${collapsible ? 'is-collapsible' : ''} ${className}`}
      data-testid={testId}
      data-level={goal.currentLevel}
      data-job={jobId}
      data-collapsed={collapsible ? 'false' : undefined}
    >
      <div className="growth-head">
        <span className="growth-title">
          <Icon name="star" size={15} /> {jobName} Lv.{next.level} 도전{' '}
          <b data-testid="growth-xp">
            ({xp}/{next.xpNeeded} XP)
          </b>
        </span>
        <span className="growth-pct">{pct}%</span>
        {collapsible && (
          <button
            type="button"
            className="growth-toggle"
            data-testid="growth-toggle"
            aria-label="목표 카드 접기"
            aria-expanded={true}
            title="접기"
            onClick={() => setOpen(false)}
          >
            ▴
          </button>
        )}
      </div>
      <div className="growth-bar" aria-hidden="true">
        <span className="growth-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="growth-rewards-label">
        <Icon name="gift" size={13} /> Lv.{next.level} 달성 보상 미리보기
      </div>
      <div className="growth-rewards">
        <span className="growth-reward" data-testid="growth-reward-recipe">
          <span className="growth-thumb recipe">
            {recipeThumbReady && <img src={assetUrl(next.recipe.thumb)} alt="" draggable={false} />}
          </span>
          <span className="growth-rw-text">
            <small>새 레시피</small>
            <b>{next.recipe.name}</b>
          </span>
        </span>
        <span className="growth-reward" data-testid="growth-reward-furniture">
          <span className="growth-thumb">
            <img src={itemThumbUrl(next.furniture.itemId)} alt="" draggable={false} />
          </span>
          <span className="growth-rw-text">
            <small>특별 가구</small>
            <b>{next.furniture.name}</b>
          </span>
        </span>
        <span className="growth-reward" data-testid="growth-reward-outfit">
          <span className="growth-thumb round">
            <img src={outfitThumb} alt="" draggable={false} />
          </span>
          <span className="growth-rw-text">
            <small>특별 소품</small>
            <b>{next.outfit.name}</b>
          </span>
        </span>
      </div>
    </div>
  );
}
