import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { Modal, CoinPill } from './common';
import { Icon, jobIcon } from './Icon';
import { JOB_BY_ID, VILLAGE_PLOT_IDS } from '../data/jobs';
import { shopGrowthInfo } from '../domain/logic';
import { JOB_SOFT } from '../screens/CreateVillageScreen';
import { jobAccent } from '../render/village';
import { sound } from '../audio/sound';
import type { JobId } from '../domain/types';

/**
 * 빈터에 새 가게 짓기 — 빈 마을 성장 해금.
 *  코인이 모이면 마을의 빈터를 눌러 남은 직업 중 하나를 고르고, 새 가게 이름을 정한 뒤
 *  그 가게의 새 주민 캐릭터를 만드는 화면(CreateResidentScreen)으로 이어진다.
 */
export default function BuildShopModal() {
  const data = useGame((s) => s.data);
  const buildPlotId = useGame((s) => s.buildPlotId);
  const closeBuildShop = useGame((s) => s.closeBuildShop);
  const beginBuildShop = useGame((s) => s.beginBuildShop);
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

  const go = () => {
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
          <Icon name="coin" size={15} /> 새 가게 비용 <b>{info.cost ?? 0}</b>코인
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

          <div className="build-foot">
            <span className="build-next-note">
              <Icon name="sprout" size={15} /> 다음: 새 가게의 주민 친구를 만들어요!
            </span>
            <button className="btn btn-primary btn-lg" data-testid="build-next-btn" onClick={go} disabled={!selected || !info.affordable}>
              다음: 새 주민 만들기 <Icon name="arrowRight" size={16} />
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
