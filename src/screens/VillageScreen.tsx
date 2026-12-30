import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../store/gameStore';
import VillageScene, { type VillageApi } from '../pixi/VillageScene';
import { CoinPill, XpPill, TopBar, Modal } from '../components/common';
import GrowthGoal from '../components/GrowthGoal';
import { Icon, jobIcon, type IconName } from '../components/Icon';
import { JOB_BY_ID, type JobDefinition } from '../data/jobs';
import type { JobId } from '../domain/types';
import { getShopName, isGrowingVillage, shopGrowthInfo } from '../domain/logic';
import { withJosa, josa } from '../domain/josa';
import { playerJobIdOf, isFirstOrderDone, isFreeProtagonist, protagonistOf } from '../domain/firstJob';
import { growthInfoOf } from '../domain/villageGrowth';
import { acceptedQuestsOf, finaleEventOf, giverJobOf } from '../domain/villageEvents';
import { sound } from '../audio/sound';
import { playComposerMelody } from '../audio/composerMelody';
import { workPayloadOf } from '../render/works';
import { prefetchJobAssets } from '../assets';

export default function VillageScreen() {
  const data = useGame((s) => s.data);
  const openModal = useGame((s) => s.openModal);
  const enterInterior = useGame((s) => s.enterInterior);
  const openAlbum = useGame((s) => s.openAlbum);
  const backToTitle = useGame((s) => s.backToTitle);
  const setToast = useGame((s) => s.setToast);
  const moveBuilding = useGame((s) => s.moveBuilding);
  const openBuildShop = useGame((s) => s.openBuildShop);
  const beginProtagonistEdit = useGame((s) => s.beginProtagonistEdit);
  const ensureEventsToday = useGame((s) => s.ensureEventsToday);
  const openFinaleParty = useGame((s) => s.openFinaleParty);
  const requestNewVillage = useGame((s) => s.requestNewVillage);
  // 예전 고정형(4가게) 마을에서 빈터를 눌렀을 때 보여 줄 호환 안내
  const [legacyNotice, setLegacyNotice] = useState(false);
  const apiRef = useRef<VillageApi | null>(null);
  const [hintClosed, setHintClosed] = useState(false);
  // 전체 보기에서는 안내 배너를 잠시 감춘다 — 지도 전체가 화면을 꽉 채우고 간판과 겹치지 않게
  const [wholeView, setWholeView] = useState(false);
  // 건물 옮기기(마을 꾸미기) 모드 — 빈터로 가게를 옮기거나 서로 자리를 바꿀 수 있다
  const [layoutMode, setLayoutMode] = useState(false);
  // 내 캐릭터(주인공)를 선택해 발밑 링을 띄운 상태 — 다음 길/빈 땅 탭으로 걸어간다
  const [playerSelected, setPlayerSelected] = useState(false);
  // 실제로 목적지를 향해 걷고 있는 동안에만 true — 선택만 했을 때는 '걷는 중'을 띄우지 않는다
  const [playerWalking, setPlayerWalking] = useState(false);
  // 라운드9: 주인공이 가게 문 앞에 도착하면 뜨는 가벼운 확인 바("OO에 들어갈까요?")
  const [confirmEnter, setConfirmEnter] = useState<{ jobId: JobId; name: string } | null>(null);
  const lastExitJobId = useGame((s) => s.lastExitJobId);

  const activeJobId = useGame((s) => s.activeJobId);
  // v3 5단계: 가게를 지어 전담 크루가 늘거나 바뀌면 마을 장면을 새로 만들어 새 크루가 가게 앞을 산책하게 한다
  const crewSignature = data
    ? data.residents
        .filter((r) => !r.isGuide && r.id !== data.village.protagonistId)
        .map((r) => `${r.id}:${r.jobId ?? ''}`)
        .join('|')
    : '';
  const activeJob = data?.jobProgress.find((p) => p.jobId === activeJobId) ?? data?.jobProgress[0];
  const playerJobId = data ? playerJobIdOf(data) : ('baker' as const);
  const firstDone = useMemo(() => (data ? isFirstOrderDone(data, playerJobId) : false), [data, playerJobId]);
  const bought = data?.itemUnlocks.some((u) => u.source === 'purchase') ?? false;
  const workCount = data?.works.length ?? 0;
  // '소식' 배지는 수락해서 수첩에 담긴 부탁 수 — 새 부탁(!)은 건물 위 느낌표로 알린다
  const newsCount = data ? acceptedQuestsOf(data).length : 0;
  const finaleEvent = data ? finaleEventOf(data) : null;
  const eventsSig = data
    ? `${data.village.day}|${data.buildings.map((b) => b.jobId).join(',')}|${data.village.villageEvents?.generatedDay ?? '-'}|${data.village.villageEvents?.events?.map((e) => `${e.eventId}:${e.status}:${e.step}`).join(',') ?? '-'}`
    : '';
  // v3 4단계: 마을 화면에 들어오면 오늘의 소식 이벤트를 보장한다(멱등 — 바뀔 때만 저장)
  useEffect(() => {
    ensureEventsToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventsSig]);
  // 마을에 들어오면 대표 가게(activeJobId)의 미니게임 에셋을 뒤에서 미리 받아 둔다 —
  // 그 가게에 들어가 미니게임을 열 때 기다리지 않고 바로 열린다 (다른 직업은 그 가게에 들어갈 때 받는다)
  useEffect(() => {
    prefetchJobAssets(activeJobId);
  }, [activeJobId]);

  if (!data) return null;
  const player = protagonistOf(data);
  const reduced = data.settings.reducedMotion;
  const noShops = data.buildings.length === 0;
  const freeHero = isFreeProtagonist(data);
  const growthInfo = growthInfoOf(data);
  const homeBuilding = data.buildings.find((b) => b.jobId === playerJobId) ?? data.buildings.find((b) => b.jobId === activeJobId) ?? data.buildings[0];
  const shopJob = homeBuilding ? JOB_BY_ID[homeBuilding.jobId] : undefined;
  const homeShopName = homeBuilding ? getShopName(homeBuilding) : '';
  const playerRoleLabel = freeHero ? '마을 주인공' : shopJob?.name ?? '마을 주인공';
  // 좁은 가로 화면(740·800 등)에서는 안내 문구를 짧게 줄여 지도 확대 버튼과 절대 겹치지 않게 한다
  const narrowHint = typeof window !== 'undefined' && window.innerWidth <= 899;

  const growth = shopGrowthInfo(data);
  const growthJobNames = growth.remainingJobs.map((id) => JOB_BY_ID[id].name).join('·');
  // 라운드10: 보고 대기(ready_to_report) 부탁이 있으면 새 가게 안내보다 "OO에 가서 보상을 받자!"를 먼저 안내한다
  const readyQuest = data ? acceptedQuestsOf(data).find((e) => e.status === 'ready_to_report') ?? null : null;
  const readyJob = readyQuest ? giverJobOf(readyQuest) : null;
  const readyShop = readyJob ? data!.buildings.find((b) => b.jobId === readyJob) : undefined;
  const readyShopName = readyShop ? getShopName(readyShop) : '';
  const readyHintJob: typeof playerJobId = readyJob ?? homeBuilding?.jobId ?? playerJobId;
  const hint: { text: string; icon: IconName; action: 'job' | 'shop' | 'build' | 'none'; jobId?: typeof playerJobId } = noShops
    ? {
        text: narrowHint
          ? '빈터를 눌러 첫 가게를 지어 봐!'
          : '빈 광장이에요! 빈터 표지판을 눌러 첫 가게를 지어 봐! (첫 가게는 무료예요)',
        icon: 'sprout',
        action: 'build',
      }
    : readyQuest && readyShopName
      ? {
          text: narrowHint ? `${readyShopName}에 가서 보상을 받자!` : `${readyShopName}에 가서 크루에게 보고하고 보상을 받자!`,
          icon: 'gift',
          action: 'job',
          jobId: readyHintJob,
        }
      : !firstDone
    ? {
        text: narrowHint
          ? `${homeShopName}에 들어가 볼까?`
          : growth.canGrow
            ? `${withJosa(homeShopName)} 눌러 첫 주문을 해 봐!`
            : `${withJosa(homeShopName)} 눌러 ${shopJob?.name ?? '가게'}에 들어가 봐! 다른 가게도 열려 있어!`,
        icon: jobIcon(playerJobId),
        action: 'job',
        jobId: playerJobId,
      }
    : growth.canGrow
      ? growth.affordable
        ? {
            text: narrowHint
              ? `코인이 모였어! 빈터를 눌러 새 가게를 지어!`
              : `코인이 모였어! 빈터를 눌러 새 가게(${growthJobNames} 중 하나)를 지어 봐!`,
            icon: 'sprout',
            action: 'build',
          }
        : {
            text: narrowHint
              ? `미니게임으로 코인을 모아 봐! (${data.village.coins}/${growth.cost}코인)`
              : `가게에서 미니게임을 하고 코인을 모아 봐! 다음 가게 ${growth.cost}코인 (${data.village.coins}/${growth.cost})`,
            icon: 'coin',
            action: 'none',
          }
      : !bought
        ? { text: '상점에서 새 가구를 열어 방을 꾸며 봐!', icon: 'shop', action: 'shop' }
        : workCount < 2
          ? { text: '열려 있는 4개 가게에서 마음껏 만들어 볼까?', icon: 'flower', action: 'none' }
          : { text: '광장을 산책하거나 가게를 눌러 들어가 봐!', icon: 'flower', action: 'none' };

  const onPlotTap = (job: JobDefinition) => {
    sound.play('tap');
    setToast(`${job.name} 자리예요. ${job.unlockDetail}`, 'info', 'info');
  };

  const onEmptyPlotTap = (plotId: string, futureJob?: JobDefinition) => {
    sound.play('tap');
    if (layoutMode) {
      setToast('옮길 가게를 먼저 눌러 주세요!', 'tap', 'info');
      return;
    }
    // 라운드9: 처음부터 4개 가게가 열려 있던 예전 고정형 마을 — 새 직업은 새 슬롯에서 이용한다는 안내
    if (!isGrowingVillage(data) && !growth.canGrow) {
      setLegacyNotice(true);
      return;
    }
    if (futureJob) {
      // 예전(4개 가게 가득 찬) 마을의 2~4챕터 자리 안내
      onPlotTap(futureJob);
      return;
    }
    if (growth.canGrow) {
      if (growth.affordable) {
        openBuildShop(plotId);
      } else {
        const short = Math.max(0, (growth.cost ?? 0) - data.village.coins);
        setToast(`새 가게를 지으려면 코인이 ${short}개 더 필요해요! (비용 ${growth.cost}코인) 미니게임으로 모아 봐요.`, 'coin', 'info');
      }
      return;
    }
    setToast('여기는 빈터예요. 「건물 옮기기」로 가게를 옮겨 볼 수 있어요!', 'tap', 'info');
  }; 

  const onMoveBuilding = async (jobId: JobId, plotId: string) => {
    if (!data) return;
    const moving = data.buildings.find((b) => b.jobId === jobId);
    const swapped = data.buildings.find((b) => b.plotId === plotId && b.jobId !== jobId);
    const res = await moveBuilding(jobId, plotId);
    if (!res.ok || !moving) {
      sound.play('softError');
      return;
    }
    if (res.swappedWith && swapped) {
      setToast(`「${getShopName(moving)}」와 「${getShopName(swapped)}」가 자리를 바꿨어요!`, 'refresh', 'good');
    } else {
      const nm = getShopName(moving);
      setToast(`「${nm}」${josa(nm, '을/를')} 새 부지로 옮겼어요!`, 'home', 'good');
    }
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
            <button className="btn btn-hud btn-sky news-hud-btn" data-testid="open-news" onClick={() => openModal('news')}>
              <Icon name="bell" size={18} />
              <span className="hud-btn-label">소식</span>
              {newsCount > 0 && (
                <span className="news-count-badge" data-testid="news-count-badge">
                  {newsCount}
                </span>
              )}
            </button>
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
          key={crewSignature}
          data={data}
          reducedMotion={reduced}
          layoutMode={layoutMode}
          spawnJobId={lastExitJobId}
          onEnterBuilding={(jobId) => enterInterior(jobId)}
          onArriveBuilding={(jobId) => {
            const b = data.buildings.find((x) => x.jobId === jobId);
            const nm = b ? getShopName(b) : JOB_BY_ID[jobId]?.buildingName ?? '가게';
            sound.play('select');
            setConfirmEnter({ jobId, name: nm });
          }}
          onConfirmCancel={() => setConfirmEnter((cur) => (cur ? null : cur))}
          onArrivePlot={(plotId, futureJob) => onEmptyPlotTap(plotId, futureJob)}
          onPlotTap={onPlotTap}
          onNpcTalk={() => undefined}
          onMoveBuilding={(jobId, plotId) => void onMoveBuilding(jobId, plotId)}
          onEmptyPlotTap={onEmptyPlotTap}
          onOpenNews={() => openModal('news')}
          onGroundTap={() => {
            // 주인공을 고르지 않은 채 빈 땅을 누르면 — 어떻게 걸어가는지 한 줄로 알려 준다
            if (!playerSelected && !layoutMode) {
              sound.play('tap');
              setToast('내 캐릭터를 먼저 누르고, 걷고 싶은 길·빈 땅을 눌러 주세요!', 'tap', 'info');
            }
          }}
          onPlazaWorkTap={(workId) => {
            const w = data.works.find((x) => x.id === workId);
            if (!w) return;
            const p = workPayloadOf(w);
            if (p && p.kind === 'composer') {
              // 마을 광장에 전시된 악보·오르골 작품 탭 → 멜로디를 살짝 울린다
              sound.stopMelody();
              playComposerMelody(p, { maxNotes: 8, gain: 0.8 });
              setToast(`「${w.title}」 멜로디가 살짝 울려 퍼져요!`, 'music', 'good');
            } else {
              sound.play('sparkle');
              setToast(`광장에 전시된 「${w.title}」 — 멋져요!`, 'sparkle', 'info');
            }
          }}
          onViewChange={(whole) => setWholeView(whole)}
          onPlayerSelectChange={(sel) => {
            setPlayerSelected(sel);
            if (!sel) setPlayerWalking(false);
          }}
          onPlayerWalkChange={setPlayerWalking}
          bindApi={(api) => {
            apiRef.current = api;
          }}
        />

        {player && (
          <div className="village-player-bar" data-testid="village-player-bar">
            <button
            type="button"
            className={`village-player-chip ${playerSelected ? 'is-selected' : ''} ${playerSelected && playerWalking ? 'is-walking' : ''}`}
            data-testid="player-chip"
            data-selected={playerSelected ? 'true' : 'false'}
            aria-pressed={playerSelected}
            aria-label={playerSelected ? '내 캐릭터 선택 해제' : '내 캐릭터 선택해서 걸어가기'}
            onClick={() => {
              sound.play('tap');
              if (playerSelected) apiRef.current?.clearPlayerSelection();
              else apiRef.current?.selectPlayer();
            }}
          >
            <Icon name="user" size={14} /> {player.name} · {playerRoleLabel}
          </button>
            {/* 칩과 기능 분리(v3 §1·§2): 칩은 카메라 이동·걷기 선택, 옆의 거울(연필) 버튼은 주인공 외형·이름 꾸미기만 담당 */}
            <button
              type="button"
              className="village-player-edit-btn"
              data-testid="edit-protagonist-btn"
              aria-label="내 캐릭터 꾸미기 (외형·이름 바꾸기)"
              title="내 캐릭터 꾸미기"
              onClick={() => {
                sound.play('tap');
                apiRef.current?.clearPlayerSelection();
                setLayoutMode(false);
                beginProtagonistEdit('village');
              }}
            >
              <Icon name="mirror" size={16} />
              <span className="village-player-edit-label">꾸미기</span>
            </button>
          </div>
        )}

        {noShops ? (
          <button
            type="button"
            className="growth-goal growth-pill compact village-growth village-empty-goal"
            data-testid="growth-goal"
            data-empty="true"
            aria-label="빈터를 눌러 첫 가게를 지어 봐!"
            onClick={() => {
              sound.play('select');
              const firstEmpty = (['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] as string[]).find((pid) => !data.buildings.some((b) => b.plotId === pid)) ?? 'p1';
              openBuildShop(firstEmpty);
            }}
          >
            <span className="growth-pill-main">
              <Icon name="sprout" size={15} />
              <span className="growth-title">빈터를 눌러 첫 가게를 지어 봐!</span>
            </span>
          </button>
        ) : (
          <GrowthGoal xp={activeJob?.xp ?? 0} jobId={activeJobId} compact collapsible defaultOpen={false} className="village-growth" testId="growth-goal" />
        )}

        {/* v3 5단계: 마을 성장 단계 배지 — 분수·노점·무대가 어디까지 열렸는지 한눈에 보여 준다 */}
        <div
          className="village-growth-badge"
          data-testid="village-growth-badge"
          data-level={growthInfo.level}
          data-points={growthInfo.points}
          title={growthInfo.def.description}
        >
          <Icon name="sprout" size={14} />
          <span>
            마을 성장 <b>Lv.{growthInfo.level}</b> · {growthInfo.def.title}
          </span>
          {growthInfo.next && (
            <small data-testid="village-growth-next">
              다음: {growthInfo.next.title} ({growthInfo.points}/{growthInfo.next.points})
            </small>
          )}
        </div>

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
          <button
            className={`map-btn map-btn-wide layout-mode-btn ${layoutMode ? 'on' : ''}`}
            aria-label={layoutMode ? '건물 배치 완료' : '건물 옮기기'}
            aria-pressed={layoutMode}
            data-testid="layout-mode-btn"
            onClick={() => {
              sound.play(layoutMode ? 'pop' : 'tap');
              apiRef.current?.setLayoutSelection(null);
              if (!layoutMode) apiRef.current?.selectPlot(null);
              apiRef.current?.clearPlayerSelection();
              setConfirmEnter(null);
              setLayoutMode((v) => !v);
            }}
          >
            <Icon name={layoutMode ? 'check' : 'move'} size={17} /> <span>{layoutMode ? '배치 완료' : '건물 옮기기'}</span>
          </button>
        </div>

        {finaleEvent && !layoutMode && (
          <button
            className="village-finale-banner"
            data-testid="plaza-party-banner"
            onClick={() => {
              sound.play('select');
              void openFinaleParty(finaleEvent.eventId);
            }}
          >
            <Icon name="celebrate" size={16} /> 「{finaleEvent.title}」 광장 파티가 기다려요! <b>파티 열기</b>
          </button>
        )}

        {!hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops && (
          <div className={`village-hint-wrap ${!firstDone || readyQuest ? 'urgent' : ''}`} data-testid="village-hint-wrap">
            <button
              className={`village-hint ${!firstDone || readyQuest ? 'urgent' : ''}`}
              data-testid="village-hint"
              data-hint-kind={readyQuest && readyShopName ? 'ready_report' : hint.action}
              onClick={() => {
                if (hint.action === 'job') {
                  // 라운드9: 안내를 눌러도 순간이동하지 않고 그 가게 문 앞까지 걸어가 입장 확인을 띄운다
                  sound.play('select');
                  apiRef.current?.walkToBuilding(hint.jobId ?? playerJobId);
                } else if (hint.action === 'shop') {
                  openModal('shop');
                } else if (hint.action === 'build') {
                  sound.play('select');
                  const firstEmpty = (['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] as string[]).find((pid) => !data.buildings.some((b) => b.plotId === pid)) ?? 'p2';
                  openBuildShop(firstEmpty);
                }
              }}
            >
              <span className="hint-ico" aria-hidden="true">
                <Icon name={hint.icon} size={18} />
              </span>
              <span className="hint-text">{hint.text}</span>
            </button>
            <button
              type="button"
              className="village-hint-close"
              data-testid="village-hint-close"
              aria-label="안내 닫기"
              title="안내 닫기"
              onClick={() => {
                sound.play('tap');
                setHintClosed(true);
              }}
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        )}

        {playerSelected && !layoutMode && player && (
          <div className="player-move-banner village-player-banner" data-testid="village-player-move-banner">
            <Icon name="tap" size={16} />{' '}
            {playerWalking ? (
              <>
                걷는 중… <b>{player.name}</b>이(가) 걸어가고 있어요!
              </>
            ) : (
              <>
                걸어갈 <b>길이나 빈 땅</b>을 눌러 주세요!{' '}
                <span className="pending-name">{player.name}</span>
              </>
            )}
            <button
              className="btn btn-ghost btn-xs"
              data-testid="village-player-move-cancel"
              onClick={() => {
                sound.play('tap');
                apiRef.current?.clearPlayerSelection();
              }}
            >
              취소
            </button>
          </div>
        )}

        {layoutMode && (
          <div className="layout-banner" data-testid="layout-banner">
            <span className="layout-banner-ico" aria-hidden="true">
              <Icon name="move" size={18} />
            </span>
            <span className="layout-banner-text">
              가게를 고르고 <b>초록색 빈터</b>를 눌러 봐!
            </span>
            <button
              className="btn btn-ghost btn-xs"
              data-testid="layout-done-btn"
              onClick={() => {
                sound.play('pop');
                apiRef.current?.setLayoutSelection(null);
                setLayoutMode(false);
              }}
            >
              완료
            </button>
          </div>
        )}

        {confirmEnter && !layoutMode && (
          <div className="village-confirm-bar" data-testid="village-enter-confirm" role="dialog" aria-label="가게 들어가기 확인">
            <span className="village-confirm-text">
              <Icon name="home" size={15} /> {confirmEnter.name}에 들어갈까요?
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="village-enter-yes"
              onClick={() => {
                const jobId = confirmEnter.jobId;
                sound.play('whoosh');
                setConfirmEnter(null);
                enterInterior(jobId);
              }}
            >
              <Icon name="check" size={14} /> 들어가기
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              data-testid="village-enter-no"
              onClick={() => {
                sound.play('tap');
                setConfirmEnter(null);
              }}
            >
              조금 더 볼래요
            </button>
          </div>
        )}

        {!layoutMode && (
          <div className="map-help" aria-hidden="true">
            끌어서 둘러보기 · 휠/핀치로 확대 · 캐릭터를 누른 뒤 빈 땅을 누르면 걸어가요
          </div>
        )}      </div>
      {legacyNotice && (
        <Modal
          title="새 직업은 새 마을에서 만나요"
          icon="home"
          onClose={() => setLegacyNotice(false)}
          className="confirm-card legacy-village-modal"
          testId="legacy-village-notice"
        >
          <p className="modal-text">
            지금 마을은 예전 방식(가게 4곳 고정)으로 만든 마을이라 <b>새 가게를 더 지을 수 없어요</b>. 마을과 작품은 <b>그대로 안전하게 남아 있어요!</b>
          </p>
          <p className="modal-text soft">
            농부·예술가·작곡가까지 7가지 직업을 모두 지어 보려면 <b>빈 슬롯에서 새 마을을 시작</b>해 주세요. 슬롯이 3개라 지금 마을도 그대로 이어서 놀 수 있어요.
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setLegacyNotice(false)} data-testid="legacy-village-close">
              이 마을 계속 놀기
            </button>
            <button
              className="btn btn-primary"
              data-testid="legacy-village-new"
              onClick={() => {
                setLegacyNotice(false);
                void requestNewVillage();
              }}
            >
              <Icon name="sprout" size={15} /> 새 슬롯에서 새 마을 시작
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
