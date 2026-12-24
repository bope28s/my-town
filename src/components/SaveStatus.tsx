import { useGame } from '../store/gameStore';
import { Icon } from './Icon';

/**
 * 저장 상태 안내 — IndexedDB 저장 실패와 다른 탭과의 슬롯 충돌을 사용자에게 분명히 알린다.
 * - saveError: 상단 배너 + [다시 저장] / [닫기]
 * - saveConflict: 최신 저장을 다시 불러온 사실과 확인 안내
 */
export default function SaveStatus() {
  const saveError = useGame((s) => s.saveError);
  const saveErrorKind = useGame((s) => s.saveErrorKind);
  const saveConflict = useGame((s) => s.saveConflict);
  const saveConflictMissing = useGame((s) => s.saveConflictMissing);
  const saving = useGame((s) => s.saving);
  const retrySave = useGame((s) => s.retrySave);
  const clearSaveError = useGame((s) => s.clearSaveError);
  const reloadLatestSave = useGame((s) => s.reloadLatestSave);
  const dismissSaveConflict = useGame((s) => s.dismissSaveConflict);

  return (
    <>
      {saveConflict && (
        <div
          className="save-conflict-backdrop"
          role="alertdialog"
          aria-modal="true"
          aria-label="슬롯 충돌 안내"
          data-testid="slot-conflict-modal"
          data-conflict-kind={saveConflictMissing ? 'missing' : 'changed'}
        >
          <div className="save-conflict-card">
            <div className="save-conflict-title">
              <Icon name="warn" size={18} />{' '}
              {saveConflictMissing ? '다른 탭에서 이 마을을 지웠어요' : '다른 탭에서 이 마을이 바뀌었어요'}
            </div>
            {saveConflictMissing ? (
              <p>
                다른 화면에서 이 슬롯을 삭제해서, 오래된 화면으로 저장하면 새 기록을 덮어쓸 수 있어요.
                <br />
                <b>저장하지 않았어요.</b> 확인을 누르면 타이틀로 돌아가요.
              </p>
            ) : (
              <p>
                오래된 화면으로 저장하면 최신 기록을 덮어쓸 수 있어서 저장하지 않았어요.
                <br />
                <b>최신 저장을 다시 불러왔어요.</b> 지금 화면부터 이어서 놀아 주세요.
              </p>
            )}
            <div className="modal-actions">
              {!saveConflictMissing && (
                <button type="button" className="btn btn-ghost btn-sm" data-testid="slot-conflict-reload-btn" onClick={() => void reloadLatestSave()}>
                  <Icon name="refresh" size={14} /> 최신 저장 다시 불러오기
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" data-testid="slot-conflict-ok-btn" onClick={dismissSaveConflict}>
                <Icon name="check" size={14} /> 확인
              </button>
            </div>
          </div>
        </div>
      )}
      {saveError && !saveConflict && (
        <div className="save-error-banner" role="alert" data-testid="save-error-banner" data-error-kind={saveErrorKind ?? 'general'}>
          <span className="save-error-ico" aria-hidden="true">
            <Icon name="warn" size={16} />
          </span>
          <span className="save-error-text">
            <b>저장하지 못했어요.</b> {saveError}
            {saveErrorKind === 'work' ? ' 작품 화면의 [다시 저장]을 눌러 주세요.' : ''}
          </span>
          {saveErrorKind !== 'work' && (
            <button type="button" className="btn btn-primary btn-xs" data-testid="save-error-retry-btn" disabled={saving} onClick={() => void retrySave()}>
              <Icon name="refresh" size={13} /> 다시 저장
            </button>
          )}
          <button type="button" className="save-error-close" aria-label="저장 오류 안내 닫기" data-testid="save-error-close-btn" onClick={clearSaveError}>
            <Icon name="close" size={12} />
          </button>
        </div>
      )}
    </>
  );
}
