import { useGame } from '../store/gameStore';
import { Modal, CoinPill } from './common';
import { Icon, conditionIcon, type IconName } from './Icon';
import { BAKER_ORDER_POOL } from '../data/baker';
import { sound } from '../audio/sound';

export function TodayModal() {
  const data = useGame((s) => s.data);
  const closeModal = useGame((s) => s.closeModal);
  const nextDay = useGame((s) => s.nextDay);
  if (!data) return null;
  const openMission = data.missions.find((m) => m.jobId === 'baker' && m.status === 'open');
  const completedCount = data.missions.filter((m) => m.jobId === 'baker' && m.status === 'completed').length;
  const upcoming = BAKER_ORDER_POOL[Math.max(0, completedCount - 1) % BAKER_ORDER_POOL.length];
  const shown = openMission
    ? {
        icon: openMission.orderIcon,
        title: openMission.orderTitle,
        fromName: openMission.fromName,
        conditions: openMission.concreteConditions,
      }
    : { icon: upcoming.icon, title: upcoming.title, fromName: upcoming.fromName, conditions: upcoming.conditions };
  const isUpcoming = !openMission;
  const completed = completedCount;
  const player = data.residents.find((r) => !r.isGuide);

  return (
    <Modal title={`오늘의 마을 · ${data.village.day}일차`} icon="sun" onClose={closeModal} className="today-card" testId="today-modal">
      <div className="today-hero">
        <span className="today-emoji" aria-hidden="true">
          <Icon name="bread" size={34} strokeWidth={1.4} />
        </span>
        <div>
          <div className="today-order-label">{isUpcoming ? '다음에 받을 주문 (빵집에서 주문 받기!)' : '지금 받은 주문'}</div>
          <div className="today-order-title" data-testid="today-order-title">
            {shown.title} — {shown.fromName}의 부탁
          </div>
          <div className="today-order-conds">
            꼭 필요한 것:{' '}
            {shown.conditions.map((c, i) => (
              <span key={c.key} className="cond-inline">
                {i > 0 && ' · '}
                <Icon name={conditionIcon(c.key, c.value)} size={14} />
                {c.label}
              </span>
            ))}{' '}
            <b>— 나머지는 마음대로!</b>
          </div>
        </div>
      </div>
      <div className="today-stats">
        <div className="today-stat">
          <Icon name="coin" size={18} />
          <b>{data.village.coins}</b>
          <small>코인</small>
        </div>
        <div className="today-stat">
          <Icon name="check" size={18} />
          <b>{completed}</b>
          <small>완료한 주문</small>
        </div>
        <div className="today-stat">
          <Icon name="palette" size={18} />
          <b>{data.works.length}</b>
          <small>내 작품</small>
        </div>
        <div className="today-stat">
          <Icon name="home" size={18} />
          <b>{data.village.tier}</b>
          <small>마을 등급</small>
        </div>
      </div>
      <div className="today-tips">
        <div className="today-tip">
          <Icon name="chair" size={15} /> 빵집 안에서 가구를 끌어다 방을 예쁘게 꾸며 보세요.
        </div>
        <div className="today-tip">
          <Icon name="heart" size={15} /> 주문에서 꼭 필요한 것만 맞추면 모양·색·토핑·이름은 모두 내 마음대로!
        </div>
        <div className="today-tip">
          <Icon name="book" size={15} /> 완성한 작품은 앨범에 모이고, 다시 꺼내 이어서 꾸밀 수 있어요.
        </div>
        <div className="today-tip">
          <Icon name="coin" size={15} /> 코인을 모아 상점에서 새 가구를 열어 보세요.
        </div>
      </div>
      <div className="today-foot">
        <span className="today-who">
          {player ? (
            <>
              <Icon name="user" size={14} /> {player.name} · 제빵사
            </>
          ) : (
            ''
          )}
        </span>
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={closeModal}>
            닫기
          </button>
          <button
            className="btn btn-sage"
            data-testid="next-day-btn"
            onClick={async () => {
              await nextDay();
              closeModal();
            }}
          >
            <Icon name="sun" size={15} /> 다음 날 보내기
          </button>
        </div>
      </div>
      <p className="today-note">천천히 놀아도 괜찮아요. 실제 시간이나 출석을 강요하지 않아요!</p>
    </Modal>
  );
}

export function HelpModal() {
  const closeModal = useGame((s) => s.closeModal);
  return (
    <Modal title="도움말" icon="help" onClose={closeModal} className="help-card" testId="help-modal">
      <div className="help-grid">
        <section className="help-sec">
          <h3>
            <Icon name="tap" size={16} /> 움직이는 방법
          </h3>
          <ul>
            <li>
              <b>마을 둘러보기</b>: 화면을 끌면 이동해요. 휠(마우스)이나 두 손가락으로 확대·축소할 수 있어요.
            </li>
            <li>
              <b>빵집 들어가기</b>: 달콤 베이커리 건물을 누르면 안으로 들어가요.
            </li>
            <li>
              <b>가구 놓기</b>: 오른쪽 가구 목록에서 <b>끌어다 방에 놓거나</b>, 가구를 누른 뒤 방 칸을 눌러도 돼요.
            </li>
            <li>
              <b>가구 옮기기</b>: 놓인 가구를 끌면 칸에 딱 붙어요. 가구를 누르면 돌리기·치우기 버튼이 나와요.
            </li>
            <li>
              <b>토핑 올리기</b>: 토핑을 쿠키로 끌어다 놓거나, 토핑을 누른 뒤 쿠키를 눌러요. 올린 토핑은 눌러서 뺄 수 있어요.
            </li>
          </ul>
        </section>
        <section className="help-sec">
          <h3>
            <Icon name="heart" size={16} /> 이 게임의 약속
          </h3>
          <ul>
            <li>
              주문의 <b>꼭 필요한 것 1~2개</b>만 맞추면 돼요. 나머지 모양·색·토핑·이름은 <b>모두 내 마음대로</b>!
            </li>
            <li>한 번 연 가구는 어디에든 몇 개든 놓을 수 있어요.</li>
            <li>실패해도 코인을 잃지 않아요. 천천히 다시 해 보면 돼요.</li>
            <li>같은 작품을 여러 개 만들거나 다시 꾸며도 언제든 괜찮아요.</li>
          </ul>
        </section>
        <section className="help-sec">
          <h3>
            <Icon name="download" size={16} /> 저장과 백업
          </h3>
          <ul>
            <li>
              모든 기록은 <b>이 기기의 브라우저(IndexedDB)</b>에 자동 저장돼요. 인터넷으로 아무것도 보내지 않아요.
            </li>
            <li>슬롯은 3개예요. 브라우저 데이터를 지우면 기록도 사라지니, 설정에서 <b>백업 파일</b>을 가끔 내려받아 두세요.</li>
            <li>다른 기기에서 이어 하려면: 설정 → 백업 파일 내려받기 → 새 기기에서 불러오기!</li>
            <li>화면을 세로로 들면 가로로 돌려 달라는 안내가 나와요.</li>
          </ul>
        </section>
      </div>
      <div className="modal-actions">
        <button className="btn btn-primary" onClick={closeModal}>
          알겠어요!
        </button>
      </div>
    </Modal>
  );
}

export function ToastLayer() {
  const toast = useGame((s) => s.toast);
  if (!toast) return null;
  const tone = toast.tone ?? 'info';
  const icon: IconName = tone === 'good' ? 'check' : tone === 'soft' ? 'info' : 'info';
  return (
    <div key={toast.id} className={`toast toast-${tone}`} role="status" data-testid="toast">
      <span className="toast-ico">
        <Icon name={icon} size={16} />
      </span>
      <span className="toast-text">{toast.text}</span>
    </div>
  );
}

export function RotateOverlay() {
  return (
    <div className="rotate-overlay" data-testid="rotate-overlay" role="dialog" aria-label="가로 화면 안내">
      <div className="rotate-card">
        <div className="rotate-phone" aria-hidden="true">
          <Icon name="rotate" size={38} strokeWidth={1.3} />
        </div>
        <h2>가로로 돌려 주세요!</h2>
        <p>
          휴대폰·태블릿을 옆으로 돌리면
          <br />
          마을이 넓고 시원하게 보여요!
        </p>
        <div className="rotate-dots" aria-hidden="true">
          <Icon name="sprout" size={16} />
          <Icon name="home" size={16} />
          <Icon name="bread" size={16} />
          <Icon name="sparkle" size={16} />
        </div>
      </div>
    </div>
  );
}

export { sound, CoinPill };
