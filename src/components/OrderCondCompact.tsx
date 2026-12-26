import { Modal } from './common';
import { Icon } from './Icon';
import type { OrderCheck } from '../domain/types';

/**
 * 라운드10: 작은 화면(≤860px 폭 / ≤480px 높이)의 화실·음악실 주문 카드용 압축 조건 요약.
 *  - 조건 목록(cond-list)을 숨기는 대신 「반짝이는 분위기 · 음표 4개」처럼 한 줄 요약 + 진행도(했어요/전체)를 보여 준다.
 *  - 누르면 상세 창에서 각 조건의 설명(힌트)을 그대로 볼 수 있다.
 *  - 그 밖의 화면 크기에서는 CSS 로 숨긴다(.order-cond-compact).
 */
export default function OrderCondCompact({
  checks,
  open,
  onOpen,
  onClose,
  testIdPrefix = 'order-cond',
}: {
  checks: OrderCheck[];
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  testIdPrefix?: string;
}) {
  if (checks.length === 0) return null;
  const met = checks.filter((c) => c.met).length;
  const summary = checks.map((c) => c.label).join(' · ');
  return (
    <>
      <button
        type="button"
        className="order-cond-compact"
        data-testid={`${testIdPrefix}-compact`}
        data-met={`${met}/${checks.length}`}
        aria-label={`꼭 필요한 것 ${checks.length}가지 중 ${met}가지 했어요 — ${summary}. 눌러서 자세히 보기`}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        <span className="occ-summary">{summary}</span>
        <span className={`occ-progress ${met === checks.length ? 'all' : ''}`}>
          {met}/{checks.length}
        </span>
        <Icon name="arrowRight" size={11} />
      </button>
      {open && (
        <Modal
          title={`꼭 필요한 것 ${checks.length}가지`}
          icon="check"
          onClose={onClose}
          className="confirm-card order-cond-modal"
          testId={`${testIdPrefix}-detail`}
        >
          <ul className="cond-list order-cond-modal-list">
            {checks.map((c) => (
              <li key={c.key} className={`cond-item ${c.met ? 'ok' : ''}`} data-testid={`${testIdPrefix}-detail-${c.key}`} data-met={c.met ? 'true' : 'false'}>
                <span className="cond-mark" aria-hidden="true">
                  {c.met ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                </span>
                <span className="cond-text">
                  <b>{c.label}</b>
                  <small>{c.met ? '했어요!' : c.hint}</small>
                </span>
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" data-testid={`${testIdPrefix}-detail-close`} onClick={onClose}>
              <Icon name="check" size={14} /> 알겠어요
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
