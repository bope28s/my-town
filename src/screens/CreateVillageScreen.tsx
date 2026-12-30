import { useEffect } from 'react';
import { useGame } from '../store/gameStore';
import { VILLAGE_NAME_SUGGESTIONS } from '../data/jobs';
import { BackButton } from '../components/common';
import { Icon } from '../components/Icon';
import { sound } from '../audio/sound';

export const JOB_SOFT: Record<string, string> = {
  baker: '#F7E6E4',
  florist: '#F7E6E4',
  vet: '#E4EDF3',
  fashion: '#EEE8F5',
  farmer: '#E8EEE3',
  artist: '#F5EEDD',
  composer: '#EEEAF5',
  stargazer: '#E7E5F8',
  firefighter: '#F5E4DF',
  teacher: '#F0E7DA',
  hotelier: '#E4EEEC',
};

function StepDots({ step }: { step: 1 | 2 | 3 }) {
  const labels = ['마을 이름', '내 주인공 만들기', '마을 입장'];
  return (
    <div className="step-dots" aria-label={`${step}단계 / 3단계`}>
      {labels.map((l, i) => (
        <span key={l} className={`step-dot ${step === i + 1 ? 'now' : step > i + 1 ? 'done' : ''}`}>
          <span className="step-num">{step > i + 1 ? <Icon name="check" size={11} strokeWidth={2} /> : i + 1}</span>
          <span className="step-label">{l}</span>
        </span>
      ))}
    </div>
  );
}

export { StepDots };

/**
 * v3 5단계 — 새 마을 시작 1단계: 마을 이름 정하기.
 *  이제 첫 직업·첫 가게를 먼저 고르지 않는다. 마을 이름을 정하고 내 대표 주인공(직업에 묶이지 않은 '마을 주인공')을
 *  만든 뒤 빈 광장에 입장한다. 첫 가게는 빈 광장의 빈터를 눌러 지으며, 건물을 세울 때 그 가게의 전담 크루가 함께 온다.
 *  (기존 세이브는 그대로 유지되어, 이전처럼 주인공이 첫 가게 직업을 겸하는 마을도 정상 동작한다.)
 */
export default function CreateVillageScreen() {
  const draft = useGame((s) => s.draft);
  const updateDraft = useGame((s) => s.updateDraft);
  const confirmVillage = useGame((s) => s.confirmVillage);
  const backToTitle = useGame((s) => s.backToTitle);

  useEffect(() => {
    if (!draft) {
      void backToTitle();
    }
  }, [draft, backToTitle]);

  if (!draft) return null;

  const pickSuggestion = () => {
    const pool = VILLAGE_NAME_SUGGESTIONS.filter((n) => n !== draft.villageName);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    updateDraft({ villageName: pick });
    sound.play('pop');
  };

  const shownName = draft.villageName.trim() || '초록빛 마을';

  return (
    <div className="screen create-screen create-village" data-testid="create-village-screen">
      <header className="hud">
        <div className="hud-left">
          <BackButton label="타이틀" onClick={() => void backToTitle()} testId="back-to-title" />
        </div>
        <div className="hud-center">
          <StepDots step={1} />
        </div>
        <div className="hud-right">
          <span className="hud-badge">슬롯 {draft.slotId}</span>
        </div>
      </header>

      <main className="create-body create-village-simple">
        <section className="panel name-panel">
          <h2 className="panel-title">
            <Icon name="home" size={20} /> 우리 마을 이름을 지어요
          </h2>
          <p className="panel-sub">마음에 드는 이름을 골라도 되고, 직접 써도 돼요!</p>
          <div className="name-field">
            <input
              className="text-input big-input"
              data-testid="village-name-input"
              value={draft.villageName}
              maxLength={16}
              placeholder="예: 초록빛 마을"
              onChange={(e) => updateDraft({ villageName: e.target.value })}
              aria-label="마을 이름"
            />
            <button className="btn btn-wood btn-round" onClick={pickSuggestion} aria-label="다른 이름 추천" title="다른 이름 추천">
              <Icon name="dice" size={19} />
            </button>
          </div>
          <div className="chip-row" role="group" aria-label="마을 이름 추천">
            {VILLAGE_NAME_SUGGESTIONS.map((n) => (
              <button
                key={n}
                className={`chip ${draft.villageName === n ? 'on' : ''}`}
                onClick={() => {
                  sound.play('select');
                  updateDraft({ villageName: n });
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="name-preview">
            <span className="name-preview-ico" aria-hidden="true">
              <Icon name="home" size={18} />
            </span>
            <span>
              마을 이름: <b>{shownName}</b>
            </span>
          </div>

          <div className="create-free-hero-note" data-testid="create-free-hero-note">
            <div className="create-free-hero-step">
              <span className="create-free-hero-ico" aria-hidden="true">
                <Icon name="user" size={18} />
              </span>
              <span>
                다음 단계에서 <b>내 대표 주인공(마을 주인공)</b>을 만들어요. 특정 가게 직업에 묶이지 않고
                어떤 가게든 자유롭게 오가요!
              </span>
            </div>
            <div className="create-free-hero-step">
              <span className="create-free-hero-ico" aria-hidden="true">
                <Icon name="sprout" size={18} />
              </span>
              <span>
                마을은 <b>빈 광장</b>에서 시작해요. 빈터를 눌러 첫 가게를 지으면 <b>그 가게의 전담 크루</b>가 함께 와요!
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="create-foot">
        <div className="chosen-job">
          <span className="chosen-emoji">
            <Icon name="heart" size={20} />
          </span>
          <span>
            새 마을: <b>{shownName}</b> · 빈 광장에서 첫 가게를 지어 마을을 키워요
          </span>
        </div>
        <button className="btn btn-primary btn-lg" data-testid="to-resident-btn" onClick={() => confirmVillage()}>
          다음: 내 주인공 만들기 <Icon name="arrowRight" size={17} />
        </button>
      </footer>
    </div>
  );
}
