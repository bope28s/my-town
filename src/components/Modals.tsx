import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, CoinPill } from './common';
import { Icon, conditionIcon, jobIcon, type IconName } from './Icon';
import { playerJobIdOf, protagonistOf } from '../domain/firstJob';
import { completedOrderCount, hasShopForJob, totalCompletedOrders } from '../domain/logic';
import { BAKER_ORDER_POOL, FIRST_BAKER_ORDER } from '../data/baker';
import { FIRST_FLORIST_ORDER, FLORIST_ORDER_POOL } from '../data/florist';
import { FIRST_VET_ORDER, VET_ORDER_POOL } from '../data/vet';
import { FIRST_FASHION_ORDER, FASHION_ORDER_POOL } from '../data/fashion';
import { FIRST_ARTIST_ORDER, ARTIST_ORDER_POOL } from '../data/artist';
import { FIRST_FARMER_ORDER, FARMER_ORDER_POOL } from '../data/farmer';
import { FIRST_COMPOSER_ORDER, COMPOSER_ORDER_POOL } from '../data/composer';
import { FIRST_STARGAZER_ORDER, STARGAZER_ORDER_POOL } from '../data/stargazer';
import { FIRST_TEACHER_ORDER, TEACHER_ORDER_POOL } from '../data/teacher';
import { FIRST_HOTELIER_ORDER, HOTELIER_ORDER_POOL } from '../data/hotelier';
import { JOB_BY_ID, GROWABLE_JOB_IDS } from '../data/jobs';
import { sound } from '../audio/sound';

const TODAY_POOLS: Record<string, { first: typeof FIRST_BAKER_ORDER; pool: typeof BAKER_ORDER_POOL }> = {
  baker: { first: FIRST_BAKER_ORDER, pool: BAKER_ORDER_POOL },
  florist: { first: FIRST_FLORIST_ORDER, pool: FLORIST_ORDER_POOL },
  vet: { first: FIRST_VET_ORDER, pool: VET_ORDER_POOL },
  fashion: { first: FIRST_FASHION_ORDER, pool: FASHION_ORDER_POOL },
  artist: { first: FIRST_ARTIST_ORDER, pool: ARTIST_ORDER_POOL },
  farmer: { first: FIRST_FARMER_ORDER, pool: FARMER_ORDER_POOL },
  composer: { first: FIRST_COMPOSER_ORDER, pool: COMPOSER_ORDER_POOL },
  stargazer: { first: FIRST_STARGAZER_ORDER, pool: STARGAZER_ORDER_POOL },
  teacher: { first: FIRST_TEACHER_ORDER, pool: TEACHER_ORDER_POOL },
  hotelier: { first: FIRST_HOTELIER_ORDER, pool: HOTELIER_ORDER_POOL },
};

export function TodayModal({ embedded = false }: { embedded?: boolean } = {}) {
  const data = useGame((s) => s.data);
  const closeModal = useGame((s) => s.closeModal);
  // v2.4 (Phase 3 · D2 B안) — ‘다음 날 보내기’를 집 동선으로 교체: 집으로 가서 [하루 마무리하기]로 하루를 마친다
  const enterHome = useGame((s) => s.enterHome);
  const openBuildShop = useGame((s) => s.openBuildShop);
  if (!data) return null;
  const player = protagonistOf(data);
  // 라운드9: 아직 지어진 가게가 없는 빈 마으 — 제빵사 주문 대신 '첫 가게 무료로 열기'를 먼저 보여 준다
  const emptyVillage = data.buildings.length === 0;
  // 오늘의 대표 주문은 플레이어가 처음 고른 직업의 가게 — 그 가게가 아직 없으면 지어진 첫 가게로 보여 준다
  const preferredJobId = playerJobIdOf(data);
  const heroJobId = hasShopForJob(data, preferredJobId) ? preferredJobId : data.buildings[0]?.jobId ?? preferredJobId;
  const heroBuilt = hasShopForJob(data, heroJobId);
  const heroSet = TODAY_POOLS[heroJobId] ?? TODAY_POOLS.baker;
  const openMission = heroBuilt ? data.missions.find((m) => m.jobId === heroJobId && m.status === 'open') : undefined;
  const completedCount = completedOrderCount(data, heroJobId);
  const upcoming = completedCount === 0 ? heroSet.first : heroSet.pool[(completedCount - 1) % heroSet.pool.length];
  const shown = openMission
    ? {
        icon: openMission.orderIcon,
        title: openMission.orderTitle,
        fromName: openMission.fromName,
        conditions: openMission.concreteConditions,
      }
    : { icon: upcoming.icon, title: upcoming.title, fromName: upcoming.fromName, conditions: upcoming.conditions };
  const isUpcoming = !openMission;
  // '오늘의 마을' 완료 주문 수는 열려 있는 4개 직업 전체의 누적 완료 수를 합산한다
  // (missions 가 150건 상한으로 정리돼도 village.orderCounts 로 정확히 센다)
  const completed = totalCompletedOrders(data);
  const heroJobName = JOB_BY_ID[heroJobId]?.name ?? '가게';
  // v3 6단계: 5개 직업(기본 4종 + 예술가)의 오늘 주문 현황
  const jobToday = GROWABLE_JOB_IDS.map((jid) => {
    const built = hasShopForJob(data, jid);
    const om = built ? data.missions.find((m) => m.jobId === jid && m.status === 'open') : undefined;
    const done = completedOrderCount(data, jid);
    const set = TODAY_POOLS[jid] ?? TODAY_POOLS.baker;
    const next = done === 0 ? set.first : set.pool[(done - 1) % set.pool.length];
    return {
      jobId: jid,
      built,
      title: om ? om.orderTitle : next.title,
      fromName: om ? om.fromName : next.fromName,
      open: !!om,
      done,
      jp: data.jobProgress.find((p) => p.jobId === jid),
    };
  });

  return (
    <Modal title={`오늘의 마을 · ${data.village.day}일차`} icon="sun" onClose={closeModal} className="today-card" testId="today-modal" embedded={embedded}>
      <div className="today-hero" data-empty-village={emptyVillage ? 'true' : undefined}>
        <span className="today-emoji" aria-hidden="true">
          <Icon name={emptyVillage ? 'sprout' : jobIcon(heroJobId)} size={34} strokeWidth={1.4} />
        </span>
        <div>
          {emptyVillage ? (
            <>
              <div className="today-order-label">아직 가게가 없어요 · 첫 가게는 무료!</div>
              <div className="today-order-title" data-testid="today-order-title">
                첫 가게 무료로 열기
              </div>
              <div className="today-order-conds">
                빈터를 눌러 <b>{GROWABLE_JOB_IDS.length}가지 직업</b> 중 첫 가게를 골라 지어 보세요 — 전담 크루가 함께 와서 주문을 도와줘요!
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm today-first-shop-btn"
                data-testid="today-open-first-shop"
                onClick={() => {
                  sound.play('select');
                  const firstEmpty = (['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] as string[]).find((pid) => !data.buildings.some((b) => b.plotId === pid)) ?? 'p1';
                  closeModal();
                  openBuildShop(firstEmpty);
                }}
              >
                <Icon name="sprout" size={15} /> 첫 가게 무료로 열기
              </button>
            </>
          ) : (
            <>
              <div className="today-order-label">
                {isUpcoming ? `다음에 받을 주문 (${heroJobName} 가게에서 주문 받기!)` : `지금 받은 주문 · ${heroJobName}`}
              </div>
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
            </>
          )}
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
          <b data-testid="today-completed-count">{completed}</b>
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
      <div className="today-job-list" data-testid="today-job-list">
        {jobToday.map((j) => (
          <div
            key={j.jobId}
            className={`today-job-row ${j.built ? (j.open ? 'open' : '') : 'locked'}`}
            data-testid={`today-job-${j.jobId}`}
            data-locked={j.built ? 'false' : 'true'}
          >
            <span className="today-job-name">
              <Icon name={jobIcon(j.jobId)} size={14} /> {JOB_BY_ID[j.jobId].name}
              <small>Lv.{j.jp?.level ?? 1}</small>
            </span>
            {j.built ? (
              <span className="today-job-order">
                {j.open ? '지금 주문' : '다음 주문'}: <b>{j.title}</b> — {j.fromName}의 부탁 <small>(완료 {j.done})</small>
              </span>
            ) : (
              <span className="today-job-order locked">
                <Icon name="lock" size={12} /> 아직 문을 열지 않은 가게예요 · 빈터에 가게를 지으면 주문을 받아요
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="today-tips">
        <div className="today-tip">
          <Icon name="chair" size={15} /> 가게 안에서 가구를 끌어다 방을 예쁘게 꾸며 보세요.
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
              <Icon name="user" size={14} /> {player.name} ·{' '}
              {player.jobId ? JOB_BY_ID[player.jobId]?.name ?? '주민' : '마을 주인공'}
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
            onClick={() => {
              closeModal();
              enterHome();
            }}
          >
            <Icon name="home" size={15} /> 집으로 가서 하루 마무리하기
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
              <b>가게 들어가기</b>: 마을 지도에서 빵집·꽃집·동물병원·부티크·화실·농장·음악실·천문대·학교·호텔 건물을 누르면 안으로 들어가요.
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
              모든 기록은 <b>이 기기의 브라우저(IndexedDB)</b>에 자동 저장돼요. 만든 작품과 마을 기록은 인터넷으로 보내지 않아요.
            </li>
            <li>슬롯은 3개예요. 브라우저 데이터를 지우면 기록도 사라지니, 설정에서 <b>백업 파일</b>을 가끔 내려받아 두세요.</li>
            <li>다른 기기에서 이어 하려면: 설정 → 백업 파일 내려받기 → 새 기기에서 불러오기!</li>
            <li>화면을 세로로 들면 가로로 돌려 달라는 안내가 나와요.</li>
          </ul>
        </section>
        <section className="help-sec help-privacy" data-testid="help-privacy">
          <h3>
            <Icon name="info" size={16} /> 이용 통계와 개인정보
          </h3>
          <ul>
            <li>익명 방문·버튼 클릭·앱 설치 통계(<b>Google Analytics</b>)만 수집해요.</li>
            <li>이름·연락처·작품 내용 같은 개인정보는 수집하지 않아요.</li>
            <li>모든 마을·작품 데이터는 이 기기 안에만 저장돼요.</li>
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
  const screen = useGame((s) => s.screen);
  const clearToast = useGame((s) => s.clearToast);
  // v2.1 — 화실·농장 토스트가 하단 작업 도구 트레이를 가리지 않도록 트레이 바로 위로 띄운다
  const [trayBottom, setTrayBottom] = useState<number | null>(null);
  // 화면을 옮기면 예전 화면의 '즉시 조치' 안내는 의미가 없어지므로 내려 둔다
  useEffect(() => {
    const cur = useGame.getState().toast;
    if (cur?.sticky) clearToast();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);
  useEffect(() => {
    if (!toast || !(screen === 'artist' || screen === 'farmer')) {
      setTrayBottom(null);
      return;
    }
    const measure = () => {
      // 결과 모달이 열려 있으면 CSS가 모달 아래 띠로 내리므로 트레이 기준을 쓰지 않는다
      if (document.querySelector('[data-testid=result-modal]')) {
        setTrayBottom(null);
        return;
      }
      const tray = document.querySelector('.v2-tray');
      if (!tray) {
        setTrayBottom(null);
        return;
      }
      const r = tray.getBoundingClientRect();
      setTrayBottom(Math.max(10, Math.round(window.innerHeight - r.top + 8)));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [toast, screen]);
  if (!toast) return null;
  const tone = toast.tone ?? 'info';
  const icon: IconName = tone === 'good' ? 'check' : tone === 'soft' ? 'info' : 'info';
  // 라운드13 — 화면별로 토스트 자리를 옮겨 부탁 카드·성장 HUD·보드 가운데를 가리지 않게 한다
  const placeCls =
    screen === 'interior' ? 'toast-interior' : screen === 'farmer' || screen === 'artist' ? 'toast-bottom' : screen === 'village' ? 'toast-village' : '';
  const lifted = (screen === 'artist' || screen === 'farmer') && trayBottom !== null;
  return (
    <div
      key={toast.id}
      className={`toast toast-${tone} ${toast.sticky ? 'toast-sticky' : ''} ${placeCls} ${lifted ? 'toast-above-tray' : ''}`}
      style={lifted ? { bottom: `${trayBottom}px` } : undefined}
      role="status"
      data-testid="toast"
      data-kind={toast.kind ?? 'direct'}
    >
      <span className="toast-ico">
        <Icon name={icon} size={16} />
      </span>
      <span className="toast-text">{toast.text}</span>
      {toast.sticky && (
        <button
          type="button"
          className="toast-close"
          aria-label="안내 닫기"
          data-testid="toast-close"
          onClick={() => {
            sound.play('tap');
            clearToast();
          }}
        >
          <Icon name="close" size={13} strokeWidth={2.2} />
        </button>
      )}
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
