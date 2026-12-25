import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, CoinPill, AvatarImg } from './common';
import { Icon, jobIcon } from './Icon';
import { JOB_BY_ID, VILLAGE_PLOT_IDS } from '../data/jobs';
import { shopGrowthInfo } from '../domain/logic';
import { crewPresetFor } from '../domain/crewPreset';
import { JOB_SOFT } from '../screens/CreateVillageScreen';
import { jobAccent } from '../render/village';
import { sound } from '../audio/sound';
import type { JobId } from '../domain/types';

/**
 * 빈터에 새 가게 짓기 — 빈 마을 성장 해금 (v3 5단계: 첫 가게 포함 모든 가게에 전담 크루).
 *  빈터를 눌러 직업과 가게 이름을 고르면, 그 가게의 전담 크루 추천 이름·외형 프리셋을 먼저 보여 준다.
 *  [이대로 바로 열기] 를 누르면 추천 크루와 함께 가게가 바로 열리고,
 *  [직접 꾸미기] 를 누르면 기존 캐릭터 꾸미기 화면(CreateResidentScreen)에서 이름·외형을 바꾼다.
 */
export default function BuildShopModal() {
  const data = useGame((s) => s.data);
  const buildPlotId = useGame((s) => s.buildPlotId);
  const closeBuildShop = useGame((s) => s.closeBuildShop);
  const beginBuildShop = useGame((s) => s.beginBuildShop);
  const buildShopWithPreset = useGame((s) => s.buildShopWithPreset);
  const busy = useGame((s) => s.busy);
  const [jobId, setJobId] = useState<JobId | null>(null);
  const [shopName, setShopName] = useState('');

  const info = data ? shopGrowthInfo(data) : null;
  const remaining = info?.remainingJobs ?? [];

  useEffect(() => {
    if (!jobId && remaining.length > 0) setJobId(remaining[0]);
  }, [jobId, remaining]);

  if (!data || !info || !buildPlotId) return null;
  const plotNum = (VILLAGE_PLOT_IDS as readonly string[]).indexOf(buildPlotId) + 1;
  const selected = jobId && remaining.includes(jobId) ? jobId : remaining[0] ?? null;
  const job = selected ? JOB_BY_ID[selected] : null;
  const short = info.cost !== null ? Math.max(0, info.cost - data.village.coins) : 0;
  const isFirstShop = data.buildings.length === 0;
  const preset = selected ? crewPresetFor(selected, data.residents.filter((r) => !r.isGuide).map((r) => r.name)) : null;

  const quickOpen = () => {
    if (!selected || !info.affordable || busy) return;
    void buildShopWithPreset(selected, shopName);
  };
  const customOpen = () => {
    if (!selected || !info.affordable) return;
    beginBuildShop(selected, shopName);
  };

  return (
    <Modal
      title={`${plotNum > 0 ? `${plotNum}번` : ''} 빈터에 새 가게 짓기`}
      icon="home"
      onClose={closeBuildShop}
      className="build-card"
      testId="build-shop-modal"
    >
      <div className="build-head">
        <span className="build-cost" data-testid="build-cost">
          <Icon name="coin" size={15} /> 새 가게 비용{' '}
          <b>{info.cost === 0 ? '무료 (첫 가게!)' : `${info.cost ?? 0}코인`}</b>
        </span>
        <CoinPill coins={data.village.coins} />
      </div>

      {!info.affordable ? (
        <div className="build-lack" data-testid="build-lack">
          <Icon name="coin" size={16} />
          <span>
            코인이 <b>{short}개</b> 더 모이면 여기에 새 가게를 지을 수 있어요! 미니게임을 한두 판 해 볼까요?
          </span>
        </div>
      ) : (
        <>
          <p className="build-sub">
            <Icon name="star" size={15} /> 어떤 가게를 지을까요? <small>(남은 가게 {remaining.length}곳)</small>
          </p>
          <div className="build-job-row" role="group" aria-label="지을 가게 고르기">
            {remaining.map((jid) => {
              const j = JOB_BY_ID[jid];
              const on = jid === selected;
              return (
                <button
                  key={jid}
                  type="button"
                  className={`build-job-card ${on ? 'on' : ''}`}
                  style={{ ['--job-color' as string]: jobAccent(jid), ['--job-soft' as string]: JOB_SOFT[jid] ?? '#F3ECDD' }}
                  data-testid={`build-job-${jid}`}
                  aria-pressed={on}
                  onClick={() => {
                    sound.play('select');
                    setJobId(jid);
                    setShopName('');
                  }}
                >
                  <span className="build-job-ico">
                    <Icon name={jobIcon(jid)} size={28} strokeWidth={1.4} />
                  </span>
                  <span className="build-job-name">{j.name}</span>
                  <span className="build-job-tag">{j.tagline}</span>
                  {on && (
                    <span className="build-job-check" aria-hidden="true">
                      <Icon name="check" size={12} strokeWidth={2.4} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {job && (
            <div className="build-name-row">
              <label className="opt-label" htmlFor="build-shop-name">
                <Icon name={jobIcon(job.id)} size={15} /> {job.name} 가게 이름
              </label>
              <input
                id="build-shop-name"
                className="text-input"
                data-testid="build-shop-name"
                value={shopName}
                maxLength={16}
                placeholder={job.buildingName}
                aria-label={`${job.name} 가게 이름`}
                onChange={(e) => setShopName(e.target.value)}
              />
            </div>
          )}

          {job && preset && (
            <div className="build-crew-card" data-testid="build-crew-card">
              <div className="build-crew-head">
                <span className="opt-label">
                  <Icon name="heart" size={15} /> 이 가게의 전담 크루
                </span>
                <span className="build-crew-tagline">{job.name} 가게를 맞이하고 함께 만들어 가요!</span>
              </div>
              <div className="build-crew-preview">
                <span className="build-crew-avatar">
                  <AvatarImg appearance={preset.appearance} size={62} />
                </span>
                <div className="build-crew-text">
                  <div className="build-crew-name" data-testid="build-crew-name">
                    {preset.name}
                    <small>· {job.name} 전담 크루 (추천)</small>
                  </div>
                  <p className="build-crew-note">
                    마음에 들면 <b>이대로 바로 열기</b>, 이름·머리·옷을 바꾸고 싶으면 <b>직접 꾸미기</b>를 눌러요!
                  </p>
                </div>
              </div>
              <div className="build-crew-actions">
                <button
                  className="btn btn-primary btn-lg"
                  data-testid="build-crew-quick-btn"
                  onClick={quickOpen}
                  disabled={!selected || !info.affordable || busy}
                >
                  <Icon name="check" size={17} /> 이대로 바로 열기
                </button>
                <button
                  className="btn btn-sage btn-lg"
                  data-testid="build-crew-custom-btn"
                  onClick={customOpen}
                  disabled={!selected || !info.affordable || busy}
                >
                  <Icon name="mirror" size={17} /> 직접 꾸미기
                </button>
              </div>
              <div className="build-next-note">
                <Icon name="sprout" size={15} /> {isFirstShop ? '첫 가게는 무료예요! ' : ''}
                어느 쪽을 골라도 가게와 전담 크루가 함께 열려요.
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
