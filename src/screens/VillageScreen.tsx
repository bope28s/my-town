import { useMemo, useRef } from 'react';
import { useGame } from '../store/gameStore';
import VillageScene, { type VillageApi } from '../pixi/VillageScene';
import { CoinPill, XpPill, TopBar } from '../components/common';
import GrowthGoal from '../components/GrowthGoal';
import { Icon, type IconName } from '../components/Icon';
import { JOB_BY_ID, type JobDefinition } from '../data/jobs';
import { getShopName } from '../domain/logic';
import { sound } from '../audio/sound';

export default function VillageScreen() {
  const data = useGame((s) => s.data);
  const openModal = useGame((s) => s.openModal);
  const enterInterior = useGame((s) => s.enterInterior);
  const openAlbum = useGame((s) => s.openAlbum);
  const backToTitle = useGame((s) => s.backToTitle);
  const setToast = useGame((s) => s.setToast);
  const apiRef = useRef<VillageApi | null>(null);

  const activeJobId = useGame((s) => s.activeJobId);
  const activeJob = data?.jobProgress.find((p) => p.jobId === activeJobId) ?? data?.jobProgress[0];
  const firstDone = useMemo(
    () => !!data?.missions.some((m) => m.templateId === 'baker-first' && m.status === 'completed'),
    [data],
  );
  const bought = data?.itemUnlocks.some((u) => u.source === 'purchase') ?? false;
  const workCount = data?.works.length ?? 0;

  if (!data) return null;
  const player = data.residents.find((r) => !r.isGuide);
  const reduced = data.settings.reducedMotion;
  const bakeryBuilding = data.buildings.find((b) => b.jobId === activeJobId) ?? data.buildings.find((b) => b.jobId === 'baker') ?? data.buildings[0];
  const shopJob = JOB_BY_ID[bakeryBuilding.jobId];

  const hint: { text: string; icon: IconName; action: 'baker' | 'shop' | 'none' } = !firstDone
    ? { text: `${getShopName(data.buildings.find((b) => b.jobId === 'baker'))}를 눌러 빵집에 들어가 봐! 다른 가게도 열려 있어!`, icon: 'bread', action: 'baker' }
    : !bought
      ? { text: '상점에서 새 가구를 열어 방을 꾸며 봐!', icon: 'shop', action: 'shop' }
      : workCount < 2
        ? { text: '열려 있는 4개 가게에서 마음껏 만들어 볼까?', icon: 'flower', action: 'none' }
        : { text: '광장을 산책하거나 가게를 눌러 들어가 봐!', icon: 'flower', action: 'none' };

  const onPlotTap = (job: JobDefinition) => {
    sound.play('tap');
    setToast(`${job.name} 자리예요. ${job.unlockDetail}`, 'info', 'info');
  };

  return (
    <div className="screen village-screen" data-testid="village-screen">
      <TopBar
        left={
          <>
            <button
              className="btn btn-ghost btn-sm back-btn"
              data-testid="village-title-btn"
              onClick={() => {
                sound.play('tap');
                void backToTitle();
              }}
            >
              <Icon name="arrowLeft" size={15} /> <span>타이틀</span>
            </button>
            <span className="hud-village" data-testid="village-name-label">
              <Icon name="home" size={16} /> {data.village.name}
            </span>
            <span className="hud-badge day" data-testid="day-badge">
              <Icon name="sun" size={13} /> {data.village.day}일차
            </span>
          </>
        }
        center={
          <>
            <CoinPill coins={data.village.coins} />
            <XpPill progress={activeJob} />
          </>
        }
        right={
          <>
            <button className="btn btn-hud btn-wood" data-testid="open-today" onClick={() => openModal('today')}>
              <Icon name="sun" size={18} />
              <span className="hud-btn-label">오늘</span>
            </button>
            <button className="btn btn-hud btn-rose" data-testid="open-shop" onClick={() => openModal('shop')}>
              <Icon name="shop" size={18} />
              <span className="hud-btn-label">상점</span>
            </button>
            <button className="btn btn-hud btn-sage" data-testid="open-album" onClick={() => openAlbum()}>
              <Icon name="book" size={18} />
              <span className="hud-btn-label">앨범</span>
            </button>
            <button className="btn btn-hud btn-ghost" data-testid="open-settings" onClick={() => openModal('settings')}>
              <Icon name="settings" size={18} />
              <span className="hud-btn-label">설정</span>
            </button>
          </>
        }
      />

      <div className="village-stage">
        <VillageScene
          data={data}
          reducedMotion={reduced}
          onEnterBuilding={(jobId) => enterInterior(jobId)}
          onPlotTap={onPlotTap}
          onNpcTalk={() => undefined}
          bindApi={(api) => {
            apiRef.current = api;
          }}
        />

        {player && (
          <div className="village-player-chip" data-testid="player-chip">
            <Icon name="user" size={14} /> {player.name} · {shopJob?.name ?? '주민'}
          </div>
        )}

        <GrowthGoal xp={activeJob?.xp ?? 0} jobId={activeJobId} compact collapsible defaultOpen={false} className="village-growth" testId="growth-goal" />

        <div className="map-controls" role="group" aria-label="지도 보기 조절">
          <button
            className="map-btn"
            aria-label="확대"
            data-testid="zoom-in"
            onClick={() => {
              sound.play('tap');
              apiRef.current?.zoomBy(1.18);
            }}
          >
            <Icon name="plus" size={19} />
          </button>
          <button
            className="map-btn"
            aria-label="축소"
            data-testid="zoom-out"
            onClick={() => {
              sound.play('tap');
              apiRef.current?.zoomBy(0.85);
            }}
          >
            <Icon name="minus" size={19} />
          </button>
          <button
            className="map-btn map-btn-wide"
            aria-label="전체 보기"
            data-testid="zoom-reset"
            onClick={() => {
              sound.play('select');
              apiRef.current?.resetView();
            }}
          >
            <Icon name="map" size={17} /> <span>전체 보기</span>
          </button>
        </div>

        <button
          className={`village-hint ${!firstDone ? 'urgent' : ''}`}
          data-testid="village-hint"
          onClick={() => {
            if (hint.action === 'baker') {
              sound.play('select');
              enterInterior('baker');
            } else if (hint.action === 'shop') {
              openModal('shop');
            }
          }}
        >
          <span className="hint-ico" aria-hidden="true">
            <Icon name={hint.icon} size={18} />
          </span>
          <span>{hint.text}</span>
        </button>

        <div className="map-help" aria-hidden="true">
          끌어서 둘러보기 · 휠/핀치로 확대 · 빵집을 눌러 들어가기
        </div>      </div>
    </div>
  );
}
