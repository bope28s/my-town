import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { FIRST_JOBS, VILLAGE_NAME_SUGGESTIONS, ENGINE_INFO, JOB_BY_ID, OPEN_JOB_IDS, VILLAGE_PLOT_IDS } from '../data/jobs';
import { BackButton } from '../components/common';
import { Icon, engineIcon, jobIcon } from '../components/Icon';
import { jobAccent } from '../render/village';
import { PLOT_LAYOUT } from '../data/npc';
import { defaultAppearanceForJob } from '../domain/jobOutfit';
import { sound } from '../audio/sound';

/**
 * 미니 지도 전용 핀 자리(가로 420px 기준 비율) — 실제 마을 배치(PLOT_LAYOUT)의 왼쪽→오른쪽·위→아래 흐름은 살리되,
 * 56px 높이 압축 미니 지도(핀 지름 22px)에서도 10개 핀 박스가 하나도 겹치지 않도록 위·가운데·아래 세 줄로 나눠
 * 가운데 줄 핀을 양옆 줄 사이에 엇갈려 놓았다. 줄 안 간격 ≥38px, 이웃 줄 가로 간격 ≥26px (420px 기준).
 * 검증: scripts/qa-round4.mjs (740·844·912·1280 핀 겹침 0)
 */
const PLOT_MINI_POS: Record<string, { x: number; y: number }> = {
  p2: { x: 0.2881, y: 0.06 },  // 위줄 왼쪽
  p7: { x: 0.5619, y: 0.06 },  // 위줄 오른쪽
  p1: { x: 0.125, y: 0.51 },   // 가운데줄 맨 왼쪽
  p5: { x: 0.2167, y: 0.51 },  // 가운데줄 왼쪽 (p2·p8 사이에 겹치지 않게 살짝 왼쪽)
  p4: { x: 0.4762, y: 0.51 },  // 가운데줄 가운데 (p7 아래·p10 위 피함)
  p6: { x: 0.7119, y: 0.51 },  // 가운데줄 오른쪽
  p3: { x: 0.8429, y: 0.51 },  // 가운데줄 맨 오른쪽
  p8: { x: 0.3, y: 0.96 },     // 아래줄 왼쪽 (p5와 엇갈림)
  p10: { x: 0.4126, y: 0.96 }, // 아래줄 가운데
  p9: { x: 0.5919, y: 0.96 },  // 아래줄 오른쪽
};

/** 빈터 위치를 한눈에 보여 주는 작은 지도 — 10개 빈터를 겹치지 않는 미니 지도 전용 자리에 찍는다 */
function PlotPicker({ value, onChange }: { value: string; onChange: (plotId: string) => void }) {
  const numOf = (pid: string) => String((VILLAGE_PLOT_IDS as readonly string[]).indexOf(pid) + 1);
  const plotLabel = (pid: string) => `${numOf(pid)}번 빈터`;
  return (
    <div className="plot-picker" data-testid="plot-picker">
      <div className="plot-picker-head">
        <span className="opt-label">
          <Icon name="map" size={15} /> 첫 가게를 지을 빈터 고르기
        </span>
        <span className="plot-picker-now" data-testid="plot-picker-now">
          {plotLabel(value)}에 지어요
        </span>
      </div>
      <div className="plot-mini-map" role="group" aria-label="빈터 10곳 중 첫 가게 자리 고르기">
        {VILLAGE_PLOT_IDS.map((pid) => {
          const def = PLOT_LAYOUT[pid];
          const pos = PLOT_MINI_POS[pid];
          if (!def || !pos) return null;
          const on = value === pid;
          const left = pos.x * 100;
          // 핀(지름 22~30px)이 미니 지도 위·아래 가장자리에서 잘리지 않도록 안쪽 여백을 둔 비율 위치
          const top = `calc(12px + (100% - 24px) * ${pos.y.toFixed(4)})`;
          return (
            <button
              key={pid}
              type="button"
              className={`plot-pin ${on ? 'on' : ''}`}
              style={{ left: `${left}%`, top }}
              data-testid={`plot-pick-${pid}`}
              aria-pressed={on}
              aria-label={`${plotLabel(pid)}에 첫 가게 짓기`}
              onClick={() => {
                sound.play('select');
                onChange(pid);
              }}
            >
              {on ? <Icon name="check" size={13} strokeWidth={2.6} /> : numOf(pid)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const JOB_SOFT: Record<string, string> = {
  baker: '#F7E6E4',
  florist: '#F7E6E4',
  vet: '#E4EDF3',
  fashion: '#EEE8F5',
  farmer: '#E8EEE3',
  artist: '#F5EEDD',
  composer: '#EEEAF5',
  firefighter: '#F5E4DF',
  teacher: '#F0E7DA',
  hotelier: '#E4EEEC',
};

function StepDots({ step }: { step: 1 | 2 | 3 }) {
  const labels = ['마을 이름·직업', '내 주민 만들기', '마을 입장'];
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

export default function CreateVillageScreen() {
  const draft = useGame((s) => s.draft);
  const updateDraft = useGame((s) => s.updateDraft);
  const confirmVillage = useGame((s) => s.confirmVillage);
  const backToTitle = useGame((s) => s.backToTitle);
  const setToast = useGame((s) => s.setToast);
  const [shakeJob, setShakeJob] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) {
      void backToTitle();
    }
  }, [draft, backToTitle]);

  if (!draft) return null;
  const selectedJob = JOB_BY_ID[draft.jobId];

  const pickSuggestion = () => {
    const pool = VILLAGE_NAME_SUGGESTIONS.filter((n) => n !== draft.villageName);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    updateDraft({ villageName: pick });
    sound.play('pop');
  };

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

      <main className="create-body">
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
              마을 이름: <b>{draft.villageName.trim() || '초록빛 마을'}</b>
            </span>
          </div>
          <div className="shop-name-create">
            <label className="opt-label" htmlFor="shop-name-create-input">
              <Icon name={jobIcon(selectedJob.id)} size={15} /> {selectedJob.name} 가게 이름{' '}
              <small>(나중에 가게 안에서 바꿀 수 있어요)</small>
            </label>
            <div className="name-field">
              <input
                id="shop-name-create-input"
                className="text-input"
                data-testid="shop-name-create-input"
                value={draft.shopName ?? ''}
                maxLength={16}
                placeholder={selectedJob.buildingName}
                aria-label={`${selectedJob.name} 가게 이름`}
                onChange={(e) => updateDraft({ shopName: e.target.value })}
              />
            </div>
          </div>
        </section>

        <section className="panel job-panel">
          <h2 className="panel-title">
            <Icon name="star" size={20} /> 첫 직업을 골라요
          </h2>
          <p className="panel-sub">제빵사·플로리스트·수의사·패션디자이너 4가지 직업을 처음부터 바로 골라서 시작해요! 다른 가게는 마을에서 언제든 오갈 수 있어요.</p>
          <PlotPicker value={draft.plotId ?? 'p1'} onChange={(pid) => updateDraft({ plotId: pid })} />
          <div className="job-grid" role="group" aria-label="첫 직업 4가지">
            {FIRST_JOBS.map((job) => {
              const on = draft.jobId === job.id;
              const engine = ENGINE_INFO[job.engine];
              const accent = jobAccent(job.id);
              return (
                <button
                  key={job.id}
                  className={`job-card ${on ? 'on' : ''} ${!OPEN_JOB_IDS.includes(job.id) ? 'locked' : ''} ${shakeJob === job.id ? 'shake' : ''}`}
                  style={{ ['--job-color' as string]: accent, ['--job-soft' as string]: JOB_SOFT[job.id] ?? '#F3ECDD' }}
                  data-testid={`job-card-${job.id}`}
                  aria-pressed={on}
                  onClick={() => {
                    if (!OPEN_JOB_IDS.includes(job.id)) {
                      sound.play('softError');
                      setShakeJob(job.id);
                      setTimeout(() => setShakeJob(null), 500);
                      setToast(`${job.name}는 ${job.futureNote}! 지금 열려 있는 4가지 직업 중에서 골라 주세요.`, 'info', 'soft');
                      return;
                    }
                    sound.play('select');
                    // 이미 고른 직업을 다시 눌러도 가게 이름·외모는 그대로 둔다
            if (draft.jobId === job.id) return;
            // 가게를 바꿔 고르면 그 가게에 어울리는 기본 옷(예: 동물병원=하얀 의사 가운, 빵집=제빵사 앞치마)으로 채운다
            updateDraft({ jobId: job.id, shopName: '', mode: 'new-village', appearance: defaultAppearanceForJob(job.id) });
                  }}
                >
                  <span className="job-emoji">
                    <Icon name={jobIcon(job.id)} size={34} strokeWidth={1.4} />
                  </span>
                  <span className="job-name">{job.name}</span>
                  <span className="job-tag">{job.tagline}</span>
                  <span className="job-engine">
                    <Icon name={engineIcon(job.engine)} size={12} /> {engine.name}
                  </span>
                  {OPEN_JOB_IDS.includes(job.id) ? (
                    on && (
                      <span className="job-check">
                        <Icon name="check" size={13} strokeWidth={2.2} />
                      </span>
                    )
                  ) : (
                    <span className="job-soon">곧 만나요</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="create-foot">
        <div className="chosen-job">
          <span className="chosen-emoji">
            <Icon name={jobIcon(selectedJob.id)} size={22} />
          </span>
          <span>
            첫 직업: <b>{selectedJob.name}</b> · {draft.plotId ? `${String((VILLAGE_PLOT_IDS as readonly string[]).indexOf(draft.plotId) + 1)}번 빈터` : '1번 빈터'} — {selectedJob.tagline}
          </span>
        </div>
        <button className="btn btn-primary btn-lg" data-testid="to-resident-btn" onClick={() => confirmVillage()}>
          다음: 내 주민 만들기 <Icon name="arrowRight" size={17} />
        </button>
      </footer>
    </div>
  );
}
