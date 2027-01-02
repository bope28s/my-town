import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../store/gameStore';
import VillageScene, { type VillageApi } from '../pixi/VillageScene';
import { Modal } from '../components/common';
import { Icon, jobIcon, type IconName } from '../components/Icon';
import { JOB_BY_ID, type JobDefinition } from '../data/jobs';
import type { JobId } from '../domain/types';
import { getShopName, isGrowingVillage, shopGrowthInfo } from '../domain/logic';
import { josa } from '../domain/josa';
import { playerJobIdOf, isFirstOrderDone, isFreeProtagonist, protagonistOf } from '../domain/firstJob';
import { growthInfoOf } from '../domain/villageGrowth';
import { acceptedQuestsOf, availableQuestsOf, finaleEventOf, giverJobOf } from '../domain/villageEvents';
import { openLifeStories, storyForShop } from '../domain/lifeStories';
import { activePlazaStageOf, tableauById } from '../domain/tableaux';
import DailyTalkCard from '../components/DailyTalkCard';
import StoryTalkCard from '../components/StoryTalkCard';
import StoryBoardModal from '../components/StoryBoardModal';
import { BUBBLE_SHOW_MS, pickSingleSentence } from '../domain/v13';
import { sound } from '../audio/sound';
import { playComposerMelody } from '../audio/composerMelody';
import { workPayloadOf } from '../render/works';
import { ORRERY_MAX_NOTES, composerTraceOf, orreryIntervalMs } from '../domain/villageTraces';

/**
 * v1.3 마을 화면 — 「조잡한 느낌 정리」 파일럿.
 *  · 상단 HUD 는 3요소만: [마을 이름](→ 성장·날짜·주인공 꾸미기) · [수첩](오늘·소식 2탭) · [≡ 메뉴](앨범·상점·건물 옮기기·설정·타이틀).
 *  · 코인·직업 XP 는 마을에 상시로 두지 않는다 (상점·구매 확인 / 가게·보상 화면에서만).
 *  · 평상시 간판·이름표는 숨기고, 가게를 누르거나 도착했을 때만 간판 + 우하단 [<가게명>에 들어가기 →].
 *  · 하단 긴 사용법 문구와 기본 +/- 버튼은 없앤다. 좌하단 [전체 보기]만 두고, 전체 보기 안에서만 가게 목록·+/- 를 쓴다.
 *  · 한 화면에 딱 한 문장: 즉시 조치(저장 실패 등) → 직접 누른 반응 → 놀이 힌트 → 주변 대사.
 */
export default function VillageScreen({ assetTick = 0 }: { assetTick?: number } = {}) {
  const data = useGame((s) => s.data);
  const toast = useGame((s) => s.toast);
  const openModal = useGame((s) => s.openModal);
  const enterInterior = useGame((s) => s.enterInterior);
  const enterHome = useGame((s) => s.enterHome);
  const openAlbum = useGame((s) => s.openAlbum);
  const backToTitle = useGame((s) => s.backToTitle);
  const setToast = useGame((s) => s.setToast);
  const moveBuilding = useGame((s) => s.moveBuilding);
  const openBuildShop = useGame((s) => s.openBuildShop);
  const beginProtagonistEdit = useGame((s) => s.beginProtagonistEdit);
  const ensureEventsToday = useGame((s) => s.ensureEventsToday);
  const openFinaleParty = useGame((s) => s.openFinaleParty);
  const openTableau = useGame((s) => s.openTableau);
  const requestNewVillage = useGame((s) => s.requestNewVillage);
  // 예전 고정형(4가게) 마을에서 빈터를 눌렀을 때 보여 줄 호환 안내
  const [legacyNotice, setLegacyNotice] = useState(false);
  const apiRef = useRef<VillageApi | null>(null);
  const [hintClosed, setHintClosed] = useState(false);
  // v2.1 — Pixi 장면이 준비되기 전 빈 녹색 화면 대신 지도 썸네일 + 로딩 안내를 보여 준다
  const [sceneReady, setSceneReady] = useState(false);
  // 전체 보기에서는 안내 배너를 잠시 감춘다 — 지도 전체가 화면을 꽉 채우고 간판과 겹치지 않게
  const [wholeView, setWholeView] = useState(false);
  // 건물 옮기기(마을 꾸미기) 모드 — 빈터로 가게를 옮기거나 서로 자리를 바꿀 수 있다
  const [layoutMode, setLayoutMode] = useState(false);
  // 내 캐릭터(주인공)를 선택해 발밑 링을 띄운 상태 — 다음 길/빈 땅 탭으로 걸어간다
  const [playerSelected, setPlayerSelected] = useState(false);
  // 실제로 목적지를 향해 걷고 있는 동안에만 true — 선택만 했을 때는 '걷는 중'을 띄우지 않는다
  const [playerWalking, setPlayerWalking] = useState(false);
  // 주인공이 가게 문 앞에 도착하면 뜨는 가벼운 확인([<가게명>에 들어가기 →])
  const [confirmEnter, setConfirmEnter] = useState<{ jobId: JobId; name: string } | null>(null);
  const lastExitJobId = useGame((s) => s.lastExitJobId);
  // v1.3 — 마을 이름을 누르면 여는 마을 정보(성장·날짜·주인공 꾸미기)
  const [hubOpen, setHubOpen] = useState(false);
  // v1.3 — [≡ 메뉴] 펼침
  const [menuOpen, setMenuOpen] = useState(false);
  // v1.3 — 전체 보기에서 먼 가게를 찾는 가게 목록 (기본은 접힘 — 지도를 가리지 않게)
  const [shopListOpen, setShopListOpen] = useState(false);
  // v1.3 — 주민·안내 친구를 직접 눌러 말을 걸 때만 3.5초 동안 뜨는 말풍선 (다른 문장이 없을 때 한 문장만)
  const [talkBubble, setTalkBubble] = useState(false);
  // v2.2 — 가게 크루를 누르면 열리는 대화 카드(일상 대화는 무제한 · 이야기 동기가 있으면 이야기 카드)
  const [talkTarget, setTalkTarget] = useState<{ jobId: JobId | null; residentId: string } | null>(null);
  const [storyTalkJob, setStoryTalkJob] = useState<JobId | null>(null);
  // v2.3 — 학교 앞 이야기 게시판(교사 흔적)을 누르면 여는 3컷 동화 미리보기
  const [storyBoardWorkId, setStoryBoardWorkId] = useState<string | null>(null);
  // v2.3 — 작곡가 흔적: 마을 진입 직후·60~90초마다 오르골이 울리면 1씩 올라 음표 반짝임을 띄운다
  const [composerPulse, setComposerPulse] = useState(0);
  const dismissOpening = useGame((s) => s.dismissOpening);
  const talkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (talkTimerRef.current) clearTimeout(talkTimerRef.current);
    };
  }, []);

  const activeJobId = useGame((s) => s.activeJobId);
  const playerJobId = data ? playerJobIdOf(data) : ('baker' as const);
  const firstDone = useMemo(() => (data ? isFirstOrderDone(data, playerJobId) : false), [data, playerJobId]);
  const bought = data?.itemUnlocks.some((u) => u.source === 'purchase') ?? false;
  const workCount = data?.works.length ?? 0;
  // 수첩 점 배지: 수락해서 담긴 부탁 + 아직 수락하지 않은 새 부탁(!) + 열려 있는 생활 이야기(동기·진행)
  const storyOpenCount = data ? openLifeStories(data).filter((st) => st.stage === 'offer' || st.stage === 'active').length : 0;
  const newsCount = data ? acceptedQuestsOf(data).length + availableQuestsOf(data).length + storyOpenCount : 0;
  const finaleEvent = data ? finaleEventOf(data) : null;
  // v3.0 — 실제 마을 광장이 무대가 된 날: 상단 배너로 ‘그날의 한 컷’을 다시 연다
  const plazaStageNow = data ? activePlazaStageOf(data) : null;
  const stageTableau = data && plazaStageNow ? tableauById(data, plazaStageNow.tableauId) : null;
  const eventsSig = data
    ? `${data.village.day}|${data.buildings.map((b) => b.jobId).join(',')}|${data.village.villageEvents?.generatedDay ?? '-'}|${data.village.villageEvents?.events?.map((e) => `${e.eventId}:${e.status}:${e.step}`).join(',') ?? '-'}`
    : '';
  // v3 4단계: 마을 화면에 들어오면 오늘의 소식 이벤트를 보장한다(멱등 — 바뀔 때만 저장)
  useEffect(() => {
    ensureEventsToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventsSig]);

  // v2.3 (Phase 2 · 축 3) — 작곡가의 ‘마을 흔적’: 마을에 들어오면 그 곡을 오르골처럼 낮게 흘리고,
  // 이후 60~90초마다 다시 들려준다. reducedMotion 이면 자동 재생을 생략한다(요청 재생은 그대로 가능).
  const composerTrace = useMemo(() => (data ? composerTraceOf(data) : null), [data]);
  const composerWorkId = composerTrace?.work.id ?? '';
  const composerUpdatedAt = composerTrace?.work.updatedAt ?? 0;
  const composerReduced = data?.settings.reducedMotion ?? false;
  useEffect(() => {
    if (!composerWorkId || composerReduced) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let playing: { stop: () => void } | null = null;
    const playOnce = () => {
      if (stopped) return;
      const cur = useGame.getState().data;
      if (!cur) return;
      const trace = composerTraceOf(cur);
      if (!trace || trace.payload.notes.length === 0) return;
      try {
        playing?.stop();
      } catch {
        /* noop */
      }
      playing = playComposerMelody(trace.payload, { maxNotes: ORRERY_MAX_NOTES, gain: 0.45 });
      setComposerPulse((v) => v + 1);
      timer = setTimeout(playOnce, orreryIntervalMs(cur.village.day, trace.work.id));
    };
    playOnce();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      try {
        playing?.stop();
      } catch {
        /* noop */
      }
    };
  }, [composerWorkId, composerUpdatedAt, composerReduced]);
  // 라운드13(v1.1): 마을에서는 직업 미니게임 에셋을 미리 받지 않는다 —
  // 외관·크루·전시 작품에 실제로 필요한 에셋만 App 게이트가 준비하고, 미니게임 에셋은 그 직업 미니게임에 들어갈 때 처음 받는다.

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
        // v1.3 보정 — 넓은 화면의 긴 두 문장 대신, 어느 화면 폭에서도 같은 짧은 한마디(12~15자 내외)로 통일한다
        text: `${homeShopName}에 들어가 볼까?`,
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
          ? { text: `열려 있는 ${data.buildings.length}개 가게에서 마음껏 만들어 볼까?`, icon: 'flower', action: 'none' }
          : { text: '광장을 산책하거나 가게를 눌러 들어가 봐!', icon: 'flower', action: 'none' };

  // ── v1.3 단일 문장 우선순위 큐 ─────────────────────────────────────────────
  //  urgent(저장 실패 등) → direct(직접 누른 반응 토스트) → hint(놀이 힌트) → ambient(주변 대사)
  const baseHintBar = !hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops;
  const showHintBar = !hintClosed && !layoutMode && !wholeView && !playerSelected && !confirmEnter && !noShops;
  const urgentToast = !!toast && (toast.kind === 'urgent' || !!toast.sticky);
  const hintVisible = baseHintBar && !toast && !talkBubble;
  const sentence = pickSingleSentence([
    urgentToast ? ({ kind: 'urgent', text: toast!.text } as const) : null,
    toast && !urgentToast ? ({ kind: 'direct', text: toast.text } as const) : null,
    hintVisible ? ({ kind: 'hint', text: hint.text } as const) : null,
  ]);
  // 주변 대사는 화면에 다른 문장이 없을 때만 — 토스트가 뜨는 동안에는 말풍선도 내린다
  const ambientAllowed = !toast && !hintVisible && !talkBubble && !confirmEnter && !layoutMode;
  void sentence;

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

  const closeMenu = () => setMenuOpen(false);
  const toggleLayout = () => {
    sound.play(layoutMode ? 'pop' : 'tap');
    apiRef.current?.setLayoutSelection(null);
    if (!layoutMode) apiRef.current?.selectPlot(null);
    apiRef.current?.clearPlayerSelection();
    setConfirmEnter(null);
    apiRef.current?.clearShopFocus();
    closeMenu();
    setLayoutMode((v) => !v);
  };

  const sceneBuildings = data.buildings;

  return (
    <div className="screen village-screen village-screen-v13" data-testid="village-screen">
      {/* 상단 HUD — 3요소만: [마을 이름] · [수첩] · [≡ 메뉴] */}
      <header className="hud hud-v13">
        <div className="hud-left">
          <button
            type="button"
            className="village-name-btn"
            data-testid="village-name-btn"
            aria-label={`${data.village.name} — 마을 성장·날짜·주인공 꾸미기`}
            onClick={() => {
              sound.play('tap');
              closeMenu();
              setHubOpen(true);
            }}
          >
            <Icon name="home" size={17} />
            <span data-testid="village-name-label">{data.village.name}</span>
          </button>
        </div>
        <div className="hud-center" />
        <div className="hud-right">
          <button
            type="button"
            className="btn-hud-v13 notebook-btn"
            data-testid="open-news"
            aria-label="수첩 — 오늘 · 소식"
            onClick={() => {
              sound.play('tap');
              closeMenu();
              openModal('notebook');
            }}
          >
            <Icon name="notebook" size={18} />
            <span className="hud-btn-label">수첩</span>
            {/* v1.3 수첩 안의 두 탭을 알려 주는 접근성 문구 (옛 오늘 버튼 자리) */}
            <span className="visually-hidden" data-testid="open-today">
              오늘
            </span>
            {newsCount > 0 && (
              <span className="news-count-badge" data-testid="news-count-badge">
                {newsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="btn-hud-v13 menu-btn"
            data-testid="village-menu-btn"
            aria-label="메뉴"
            aria-expanded={menuOpen}
            onClick={() => {
              sound.play('tap');
              setMenuOpen((v) => !v);
            }}
          >
            <Icon name="menu" size={19} />
            <span className="hud-btn-label">메뉴</span>
          </button>
        </div>
      </header>

      {menuOpen && (
        <>
          <button type="button" className="village-menu-backdrop" aria-label="메뉴 닫기" onClick={closeMenu} />
          <nav className="village-menu-panel" data-testid="village-menu-panel" aria-label="마을 메뉴">
            <button
              type="button"
              className="village-menu-item"
              data-testid="village-menu-home"
              onClick={() => {
                sound.play('tap');
                closeMenu();
                enterHome();
              }}
            >
              <Icon name="home" size={18} /> 내 집
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="open-album"
              onClick={() => {
                sound.play('tap');
                closeMenu();
                openAlbum();
              }}
            >
              <Icon name="book" size={18} /> 앨범
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="open-shop"
              onClick={() => {
                sound.play('tap');
                closeMenu();
                openModal('shop');
              }}
            >
              <Icon name="shop" size={18} /> 상점
            </button>
            <button
              type="button"
              className={`village-menu-item ${layoutMode ? 'on' : ''}`}
              data-testid="layout-mode-btn"
              aria-pressed={layoutMode}
              onClick={toggleLayout}
            >
              <Icon name={layoutMode ? 'check' : 'move'} size={18} /> {layoutMode ? '배치 완료' : '건물 옮기기'}
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="open-settings"
              onClick={() => {
                sound.play('tap');
                closeMenu();
                openModal('settings');
              }}
            >
              <Icon name="settings" size={18} /> 설정 · 백업
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="village-title-btn"
              onClick={() => {
                sound.play('tap');
                closeMenu();
                void backToTitle();
              }}
            >
              <Icon name="arrowLeft" size={18} /> 타이틀
            </button>
          </nav>
        </>
      )}

      <div className="village-stage">
        <VillageScene
          data={data}
          reducedMotion={reduced}
          layoutMode={layoutMode}
          spawnJobId={lastExitJobId}
          assetTick={assetTick}
          ambientAllowed={ambientAllowed}
          highlightShopJobId={confirmEnter?.jobId ?? null}
          suppressBubbles={!!toast}
          onEnterBuilding={(jobId) => enterInterior(jobId)}
          onEnterHome={() => enterHome()}
          onArriveBuilding={(jobId) => {
            const b = data.buildings.find((x) => x.jobId === jobId);
            const nm = b ? getShopName(b) : JOB_BY_ID[jobId]?.buildingName ?? '가게';
            sound.play('select');
            setConfirmEnter({ jobId, name: nm });
          }}
          onConfirmCancel={() => setConfirmEnter((cur) => (cur ? null : cur))}
          onArrivePlot={(plotId, futureJob) => onEmptyPlotTap(plotId, futureJob)}
          onPlotTap={onPlotTap}
          onNpcTalk={() => {
            // 직접 누른 대상의 반응 — 주변 대사·힌트보다 먼저, 딱 3.5초만
            useGame.getState().clearToast();
            setTalkBubble(true);
            if (talkTimerRef.current) clearTimeout(talkTimerRef.current);
            talkTimerRef.current = setTimeout(() => setTalkBubble(false), BUBBLE_SHOW_MS);
          }}
          onCrewTalk={(residentId, jobId) => {
            // v2.2 — 가게 크루를 누르면 대화 카드: 그 크루가 꺼낼 이야기(발단·동기·진행)가 있으면 이야기 카드, 아니면 일상 대화(무제한)
            useGame.getState().clearToast();
            setTalkBubble(false);
            setConfirmEnter(null);
            const view = jobId ? storyForShop(data, jobId) : null;
            if (view) {
              setTalkTarget(null);
              setStoryTalkJob(jobId);
            } else {
              setStoryTalkJob(null);
              setTalkTarget({ residentId, jobId });
            }
          }}
          onMoveBuilding={(jobId, plotId) => void onMoveBuilding(jobId, plotId)}
          onEmptyPlotTap={onEmptyPlotTap}
          onOpenNews={() => openModal('news')}
          onOpenStoryBoard={(workId) => {
            // v2.3 — 교사 흔적(이야기 게시판) 탭 → 3컷 동화 미리보기
            sound.play('tap');
            setTalkTarget(null);
            setStoryTalkJob(null);
            setConfirmEnter(null);
            setStoryBoardWorkId(workId);
          }}
          composerPulse={composerPulse}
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
          onViewChange={(whole) => {
            setWholeView(whole);
            if (!whole) setShopListOpen(false);
          }}
          onPlayerSelectChange={(sel) => {
            setPlayerSelected(sel);
            if (!sel) setPlayerWalking(false);
          }}
          onPlayerWalkChange={setPlayerWalking}
          bindApi={(api) => {
            apiRef.current = api;
            setSceneReady(!!api);
          }}
        />

        {/* v2.2 — 가게 크루와의 대화 카드: 이야기(발단·동기·진행) 또는 일상 대화(무제한) */}
        {storyTalkJob && !layoutMode && (
          <StoryTalkCard jobId={storyTalkJob} onClose={() => setStoryTalkJob(null)} />
        )}
        {talkTarget && !layoutMode && !storyTalkJob && (
          <DailyTalkCard jobId={talkTarget.jobId} onClose={() => setTalkTarget(null)} />
        )}

        {/* v2.2 — 새 마을 첫 오프닝: 마을의 한 줄 정체성과 공동 창작자 역할을 2줄로 (거창한 챕터 없음) */}
        {!data.village.openingSeen && data.village.day === 1 && data.buildings.length === 0 && !layoutMode && (
          <div className="village-opening-card" data-testid="village-opening" role="status" aria-live="polite">
            <div className="village-opening-title">
              <Icon name="home" size={16} /> {data.village.name}에 온 걸 환영해요!
            </div>
            <p className="village-opening-line" data-testid="village-opening-line-0">
              조용한 마을에 새로 이사 온 당신. 미나와 토토를 만나고, 새로운 친구들과 함께 가게를 하나씩 열어 갑니다.
            </p>
            <p className="village-opening-line" data-testid="village-opening-line-1">
              친구들의 재능과 당신의 상상이 모여, 세상에 하나뿐인 마을이 만들어집니다.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm village-opening-ok"
              data-testid="village-opening-ok"
              onClick={() => {
                sound.play('select');
                void dismissOpening();
              }}
            >
              <Icon name="check" size={14} /> 좋아, 시작해 볼게요!
            </button>
          </div>
        )}

        {!sceneReady && (
          <div className="village-loading" data-testid="village-loading" role="status" aria-live="polite">
            <div className="village-loading-card">
              <span>마을을 불러오는 중이에요</span>
              <span className="village-loading-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}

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
          /* v1.3 — 마을 상시 성장 배지·직업 XP 는 두지 않는다. 성장·날짜는 [마을 이름] 안에서 본다 */
          <span className="village-xp-hidden" hidden aria-hidden="true" />
        )}

        {/* v1.3 — 하단 지도 버튼: 평소엔 좌하단 [전체 보기] 하나만. 전체 보기 안에서만 가게 목록·+/- 를 연다 */}
        <div className={`map-controls map-controls-v13 ${wholeView ? 'is-whole' : ''}`} role="group" aria-label="지도 보기 조절">
          {wholeView && (
            <>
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
            </>
          )}
          <button
            className="map-btn map-btn-wide map-reset-v13"
            aria-label={wholeView ? '가까이 보기' : '전체 보기'}
            data-testid="zoom-reset"
            onClick={() => {
              sound.play('select');
              if (wholeView) apiRef.current?.focusView();
              else apiRef.current?.resetView();
            }}
          >
            <Icon name={wholeView ? 'search' : 'map'} size={17} /> <span>{wholeView ? '가까이 보기' : '전체 보기'}</span>
          </button>
          {wholeView && !layoutMode && sceneBuildings.length > 0 && (
            <button
              type="button"
              className={`map-btn map-btn-wide shop-list-toggle ${shopListOpen ? 'on' : ''}`}
              data-testid="village-shop-list-btn"
              aria-expanded={shopListOpen}
              onClick={() => {
                sound.play('tap');
                setShopListOpen((v) => !v);
              }}
            >
              <Icon name="shop" size={16} /> <span>가게 목록</span>
            </button>
          )}
        </div>

        {wholeView && shopListOpen && !layoutMode && sceneBuildings.length > 0 && (
          <div className="village-shop-list" data-testid="village-shop-list" role="list" aria-label="가게 목록 — 누르면 그 가게 앞으로 걸어가요">
            <div className="village-shop-list-title">
              <Icon name="shop" size={14} /> 가게 {sceneBuildings.length}곳
            </div>
            <div className="village-shop-list-grid">
              {sceneBuildings.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="listitem"
                  className="village-shop-chip"
                  data-testid={`shop-list-${b.jobId}`}
                  onClick={() => {
                    sound.play('select');
                    apiRef.current?.walkToBuilding(b.jobId);
                  }}
                >
                  <Icon name={jobIcon(b.jobId)} size={14} /> {getShopName(b)}
                </button>
              ))}
            </div>
          </div>
        )}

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

        {/* v3.0 — 오늘 저녁 광장에 무대가 열렸어요! 탭하면 그날의 한 컷을 다시 본다 */}
        {plazaStageNow && stageTableau && !layoutMode && (
          <button
            type="button"
            className="village-plaza-stage-banner"
            data-testid="plaza-stage-banner"
            data-template={plazaStageNow.templateId}
            data-host={plazaStageNow.hostKind}
            onClick={() => {
              sound.play('select');
              openTableau(plazaStageNow.tableauId);
            }}
          >
            <Icon name="celebrate" size={16} /> 「{stageTableau.title}」가 광장에서 열렸어요! <b>한 컷 보기</b>
          </button>
        )}

        {hintVisible && (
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
                걷는 중… <b>{player.name}</b>{josa(player.name, '이/가')} 걸어가고 있어요!
              </>
            ) : (
              <>
                {/* v1.2 — 문장을 한 덩어리로 묶어 flex gap 이 「빈 땅」 과 「을」 사이에 끼지 않게 */}
                <span>
                  걸어갈 <b>길이나 빈 땅</b>을 눌러 주세요!
                </span>{' '}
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
          <div className="village-confirm-bar village-enter-dock" data-testid="village-enter-confirm" role="dialog" aria-label="가게 들어가기 확인">
            <button
              type="button"
              className="btn btn-primary btn-lg village-enter-yes"
              data-testid="village-enter-yes"
              data-job={confirmEnter.jobId}
              onClick={() => {
                const jobId = confirmEnter.jobId;
                sound.play('whoosh');
                setConfirmEnter(null);
                apiRef.current?.clearShopFocus();
                enterInterior(jobId);
              }}
            >
              <span className="village-confirm-text">{confirmEnter.name}에 들어가기</span> <Icon name="arrowRight" size={17} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-round village-enter-no"
              data-testid="village-enter-no"
              aria-label="조금 더 볼래요"
              title="조금 더 볼래요"
              onClick={() => {
                sound.play('tap');
                setConfirmEnter(null);
                apiRef.current?.clearShopFocus();
              }}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        )}

        {/* v1.3 — 하단 긴 사용법 문구는 화면에서 감추고(스크린리더용 설명만 남김) 조작은 그림과 버튼이 안내한다 */}
        {!layoutMode && !showHintBar && (
          <div className="map-help" aria-hidden="true">
            끌어서 둘러보기 · 휠/핀치로 확대 · 캐릭터를 누른 뒤 빈 땅을 누르면 걸어가요
          </div>
        )}
      </div>

      {/* 마을 정보 — [마을 이름]을 누르면 마을 성장·날짜·주인공 꾸미기를 연다 */}
      {hubOpen && (
        <Modal
          title={data.village.name}
          icon="home"
          onClose={() => setHubOpen(false)}
          className="confirm-card village-hub-card"
          testId="village-hub-modal"
        >
          <div className="village-hub-rows">
            <div className="village-hub-row">
              <span className="village-hub-ico">
                <Icon name="sun" size={16} />
              </span>
              <span>날짜</span>
              <b data-testid="day-badge">{data.village.day}일차</b>
            </div>
            <div className="village-hub-row">
              <span className="village-hub-ico">
                <Icon name="sprout" size={16} />
              </span>
              <span>마을 성장</span>
              <b>
                Lv.{growthInfo.level} · {growthInfo.def.title}
              </b>
            </div>
            {growthInfo.next && (
              <div className="village-hub-row soft">
                <span className="village-hub-ico" />
                <span>다음</span>
                <span data-testid="village-growth-next">
                  {growthInfo.next.title} ({growthInfo.points}/{growthInfo.next.points})
                </span>
              </div>
            )}
            <div className="village-hub-row">
              <span className="village-hub-ico">
                <Icon name="user" size={16} />
              </span>
              <span>주인공</span>
              <b>
                {player?.name ?? ''} · {playerRoleLabel}
              </b>
            </div>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="hub-protagonist-edit-btn"
              onClick={() => {
                sound.play('tap');
                setHubOpen(false);
                beginProtagonistEdit('village');
              }}
            >
              <Icon name="mirror" size={15} /> 주인공 꾸미기
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setHubOpen(false)} data-testid="village-hub-close">
              닫기
            </button>
          </div>
        </Modal>
      )}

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
            별지기·교사·호텔리어까지 10가지 직업을 모두 지어 보려면 <b>빈 슬롯에서 새 마을을 시작</b>해 주세요. 슬롯이 3개라 지금 마을도 그대로 이어서 놀 수 있어요.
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

      {/* v2.3 — 교사 흔적(학교 앞 이야기 게시판)을 누르면 열리는 3컷 동화 미리보기 */}
      {storyBoardWorkId && (() => {
        const boardWork = data.works.find((w) => w.id === storyBoardWorkId);
        if (!boardWork) return null;
        return <StoryBoardModal work={boardWork} onClose={() => setStoryBoardWorkId(null)} />;
      })()}
    </div>
  );
}
