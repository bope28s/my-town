import { Modal } from './common';
import { Icon } from './Icon';

/**
 * 작품 앨범이 가득 찼을 때(MAX_WORKS 200) 저장 실패 안내 창.
 *  - 갇히지 않도록 닫기 / 저장 없이 계속 / 앨범 정리하기 3가지 출구를 제공한다.
 *  - 앨범 정리하기로 다녀오면 지금 만든 작품은 임시 초안으로 남아 있어 돌아와 바로 저장할 수 있다.
 */
export default function WorksLimitModal({
  jobLabel,
  onClose,
  onContinue,
  onCleanup,
}: {
  jobLabel: string;
  onClose: () => void;
  onContinue: () => void;
  onCleanup: () => void;
}) {
  return (
    <Modal
      title="작품 앨범이 가득 찼어요!"
      icon="warn"
      onClose={onClose}
      className="works-limit-card"
      testId="works-limit-modal"
    >
      <p className="modal-text">
        앨범이 <b>200개</b>로 꽉 찼어요. 새 작품을 저장하려면 앨범에서 하나를 정리해 주세요.
      </p>
      <p className="modal-text soft">
        지금 만든 작품은 그대로 남아 있어요. <b>앨범 정리하기</b>를 누르고 하나 지운 뒤{' '}
        <b>만들던 화면으로</b> 돌아오면 바로 저장할 수 있어요.
      </p>
      <div className="modal-actions works-limit-actions">
        <button className="btn btn-ghost" data-testid="limit-close-btn" onClick={onClose}>
          닫기
        </button>
        <button className="btn btn-sage" data-testid="limit-continue-btn" onClick={onContinue}>
          <Icon name="palette" size={15} /> 저장 없이 계속
        </button>
        <button className="btn btn-primary" data-testid="limit-cleanup-btn" onClick={onCleanup}>
          <Icon name="book" size={15} /> 앨범 정리하기
        </button>
      </div>
      <p className="works-limit-note">
        <Icon name="info" size={14} /> {jobLabel}에서 만든 작품은 저장되기 전까지 이 화면에만 임시로 남아 있어요.
      </p>
    </Modal>
  );
}
