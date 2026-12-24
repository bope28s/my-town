import { useEffect, useState, useSyncExternalStore } from 'react';
import { useGame } from '../store/gameStore';
import { applyPendingUpdate, isReloadSafeState, isUpdatePending, subscribeUpdatePending } from '../pwa/autoUpdate';
import { Icon } from './Icon';

/**
 * 새 버전 준비 배너 — 제작 중(저장 안 한 초안이 있는 동안)에는 자동 새로고침을 미루고
 * "저장 후 새로고침" 안내만 조용히 띄운다. 안전한 화면(마을·로비 등)으로 넘어가면
 * 자동으로 새로고침된다.
 */
export default function UpdateBanner() {
  const pending = useSyncExternalStore(subscribeUpdatePending, isUpdatePending, isUpdatePending);
  const screen = useGame((s) => s.screen);
  const draftCount = useGame((s) => Object.keys(s.activityDrafts).length);
  const modal = useGame((s) => s.modal);
  const editing = useGame((s) => s.editing);
  const [safe, setSafe] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const nextSafe = isReloadSafeState(screen, draftCount, { modal, editing });
    setSafe(nextSafe);
    // 안전한 화면이면서 새로고침을 아직 못 한 경우(예: 탭이 숨겨져 있던 사이) 자동 적용
    if (nextSafe) applyPendingUpdate();
  }, [pending, screen, draftCount, modal, editing]);

  useEffect(() => {
    if (!pending) setDismissed(false);
  }, [pending]);

  if (!pending || dismissed) return null;
  return (
    <div className={`update-banner ${safe ? 'ready' : 'waiting'}`} data-testid="update-banner" role="status" aria-live="polite">
      <span className="update-banner-ico" aria-hidden="true">
        <Icon name="refresh" size={15} />
      </span>
      <span className="update-banner-text">
        <b>새 버전이 준비됐어요</b>
        <small>{safe ? '지금 새로고침할게요!' : '만들기를 마치면 저장 후 새로고침할게요'}</small>
      </span>
      {safe ? (
        <button type="button" className="btn btn-primary btn-xs" data-testid="update-banner-reload" onClick={() => applyPendingUpdate()}>
          새로고침
        </button>
      ) : (
        <button
          type="button"
          className="update-banner-close"
          aria-label="안내 닫기"
          title="안내 닫기"
          onClick={() => setDismissed(true)}
        >
          <Icon name="close" size={12} />
        </button>
      )}
    </div>
  );
}
