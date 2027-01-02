import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../store/gameStore';
import InteriorScene, { type InteriorApi, type PreviewState, type VisitorScreenRect } from '../pixi/InteriorScene';
import { Modal, WorkImg, AvatarImg } from '../components/common';
import { Icon, jobIcon, tabIcon } from '../components/Icon';
import { DOCK_TABS, ITEM_BY_ID, JOB_DISPLAY_ITEM, JOB_EQUIPMENT_IDS, itemsForTab, type DockTab } from '../data/catalog';
import { JOB_BY_ID } from '../data/jobs';
import type { ItemDefinition } from '../domain/types';
import { canBeTabletop, isTabletopHost } from '../domain/tabletop';
import { getShopName, displayedWorkIdsOf, visiblePlacementsForBuilding } from '../domain/logic';
import { greeterOfShop, protagonistNameOf, protagonistOf } from '../domain/firstJob';
import { interiorQuestForJob, SHOP_SHORT } from '../domain/villageEvents';
import { storyForShop } from '../domain/lifeStories';
import StoryTalkCard from '../components/StoryTalkCard';
import DailyTalkCard from '../components/DailyTalkCard';
import { BUBBLE_SHOW_MS } from '../domain/v13';
import { workPayloadOf } from '../render/works';
import { itemThumbUrl, themeSwatchUrl } from '../render/items';
import { sound } from '../audio/sound';
import { josa } from '../domain/josa';
const thumbCache = new Map<string, string>();
function thumbFor(item: ItemDefinition): string {
  let url = thumbCache.get(item.id);
  if (!url) {
    url = item.category === 'wallpaper' || item.category === 'floor' ? themeSwatchUrl(item.id) : itemThumbUrl(item.id);
    thumbCache.set(item.id, url);
  }
  return url;
}

/** 4방향 회전(0/90/180/270도)이 가리키는 대각선 방향 화살표 — 0=↘, 90=↙, 180=↖, 270=↗ */
export const ROT_ARROWS: Record<number, string> = { 0: '↘', 90: '↙', 180: '↖', 270: '↗' };

/** 직업별 가게 이름 추천 */
export const SHOP_NAME_SUGGESTIONS: Record<string, string[]> = {
  baker: ['달콤 베이커리', '별빛 베이커리', '몽글 쿠키집', '반짝 빵집'],
  florist: ['꽃송이 꽃집', '반짝 꽃다발', '싱그러운 정원', '몽글 플라워'],
  vet: ['몽글 동물병원', '포근 동물병원', '해님 동물클리닉', '콩이 동물병원'],
  fashion: ['반짝 부티크', '별빛 옷가게', '몽글 스튜디오', '알록 패션하우스'],
  artist: ['알록 화실', '무지개 아뜰리에', '몽글 그림공방', '별빛 화실'],
  farmer: ['햇살 농장', '싱싱 텃밭', '해님 농장', '초록 들판 농장'],
  composer: ['별빛 음악실', '도레미 음악실', '반짝 멜로디하우스', '달빛 작곡실'],
  stargazer: ['별빛 천문대', '달빛 천문대', '반짝 별자리관', '별송이 천문대'],
  teacher: ['무지개 학교', '반짝 동화 학교', '무지개 교실', '꿈나무 학교'],
  hotelier: ['구름 호텔', '몽글 호텔', '별빛 호텔', '하늘 정원 호텔'],
};

/** 직업별 주문 버튼 이름 */
export const JOB_ORDER_CTA: Record<string, string> = {
  baker: '주문 받기',
  florist: '주문 받기',
  vet: '진료 보기',
  fashion: '디자인 주문',
  artist: '그림 주문 받기',
  farmer: '농사 주문 받기',
  composer: '작곡 주문 받기',
  stargazer: '별지기 주문 받기',
  teacher: '교사 주문 받기',
  hotelier: '호텔리어 주문 받기',
};

/** v1.3 — 평소 모드의 가장 눈에 띄는 버튼(자유 창작) 이름 */
export const JOB_MAKE_CTA: Record<string, string> = {
  baker: '케이크 만들기',
  florist: '꽃 만들기',
  vet: '진료 시작하기',
  fashion: '옷 만들기',
  artist: '그림 그리기',
  farmer: '밭 가꾸기',
  composer: '멜로디 만들기',
  stargazer: '별자리 만들기',
  teacher: '동화 만들기',
  hotelier: '객실 꾸미기',
};

const REASON_TEXT: Record<string, string> = {
  occupied: '여기는 다른 가구가 있어요! 다른 칸을 눌러 봐요.',
  out_of_bounds: '방 안에 놓아 주세요!',
  wrong_surface: '벽에 거는 소품은 벽에, 바닥 가구는 바닥에 놓아요!',
  needs_tabletop: '이 소품은 테이블·책상 위에만 올릴 수 있어요!',
  limit: '가구가 너무 많아요! 하나를 치우고 놓아요.',
  not_unlocked: '아직 열리지 않은 가구예요. 상점에서 열어 봐요!',
  no_item: '이 가구는 놓을 수 없어요.',
};

/**
 * v1.3 꽃집 실내(다른 직업 공통) — 「평소」와 「공간 꾸미기」를 나눈다.
 *  · 평소: 가게 이름 + [만들기](딥 그린) + [주문 받기/주문 이어하기]만. 가구는 움직이지 않고,
 *    가구를 끌려고 하면 최초 1회 '가구를 옮기려면 공간 꾸미기를 눌러요'만 알려 준다.
 *  · 공간 꾸미기: 놀이 버튼을 숨기고 가구 목록·되돌리기·회전·배치 완료를 보여 준다.
 *  · 크루 말풍선은 입장 직후 3.5초, 크루를 누르면 다시 3.5초, 빈 곳을 누르면 즉시 닫힌다.
 */
export default function InteriorScreen() {
  const data = useGame((s) => s.data);
  const activityDrafts = useGame((s) => s.activityDrafts);
  const selectedPlacementId = useGame((s) => s.selectedPlacementId);
  const selectPlacement = useGame((s) => s.selectPlacement);
  const addPlacement = useGame((s) => s.addPlacement);
  const addTabletopPlacement = useGame((s) => s.addTabletopPlacement);
  const movePlacement = useGame((s) => s.movePlacement);
  const movePlacementToTabletop = useGame((s) => s.movePlacementToTabletop);
  const rotatePlacement = useGame((s) => s.rotatePlacement);
  const removePlacement = useGame((s) => s.removePlacement);
  const undoPlacement = useGame((s) => s.undoPlacement);
  const redoPlacement = useGame((s) => s.redoPlacement);
  const resetLayout = useGame((s) => s.resetLayout);
  const applyThemeItem = useGame((s) => s.applyThemeItem);
  const unlockItem = useGame((s) => s.unlockItem);
  const openBaker = useGame((s) => s.openBaker);
  const activeJobId = useGame((s) => s.activeJobId);
  const leaveInterior = useGame((s) => s.leaveInterior);
  const openAlbum = useGame((s) => s.openAlbum);
  const openModal = useGame((s) => s.openModal);
  const setToast = useGame((s) => s.setToast);
  const markTutorial = useGame((s) => s.markTutorial);
  const renameShop = useGame((s) => s.renameShop);
  const setPlayerPos = useGame((s) => s.setPlayerPos);
  const history = useGame((s) => s.history);
  const setEditing = useGame((s) => s.setEditing);
  const joinEventWithWork = useGame((s) => s.joinEventWithWork);
  const acceptQuest = useGame((s) => s.acceptQuest);
  const reportQuest = useGame((s) => s.reportQuest);
  const removeDisplayedWork = useGame((s) => s.removeDisplayedWork);
  const [eventPicker, setEventPicker] = useState(false);
  const [eventDismissedId, setEventDismissedId] = useState<string | null>(null);
  // 제작 중인 초안이 있을 때만 나가기 확인 (평상시엔 바로 마을로)
  const [exitConfirm, setExitConfirm] = useState(false);
  // v1.3 — 평소(false) / 공간 꾸미기(true)
  const [decorMode, setDecorMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // v1.3 — 크루 말풍선: 입장 직후·크루 탭 때만 3.5초
  const [crewBubbleOn, setCrewBubbleOn] = useState(true);
  const crewBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const decorViewBefore = useRef<{ zoom: number; cx: number; cy: number } | null>(null);
  const moveBlockedShown = useRef(false);

  const [tab, setTab] = useState<DockTab>('equipment');
  // 설비 탭은 현재 가게 전용 설비를 기본 필터로 보여 주고, 토글로 전체 설비를 볼 수 있다
  const [equipAll, setEquipAll] = useState(false);
  const [shopNameOpen, setShopNameOpen] = useState(false);
  const [shopNameDraft, setShopNameDraft] = useState('');
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{ itemId: string; clientX: number; clientY: number } | null>(null);
  const [unlockPromptId, setUnlockPromptId] = useState<string | null>(null);
  // 플레이어 캐릭터를 눌러 이동 대기 중인 상태(초록 바닥 칸 안내)
  const [playerSelected, setPlayerSelected] = useState(false);
  // 실내 확대 배율 (1 = 방 전체 맞춤, 최대 2.5배)
  const [zoom, setZoom] = useState(1);
  const apiRef = useRef<InteriorApi | null>(null);
  // 라운드9 마무리: 담당 크루 말풍선이 가리지 않아야 할 실내 HUD(목표 배지·도구 막대·퀘스트 배너·안내·줌) 사각형
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const [crewBubbleAvoid, setCrewBubbleAvoid] = useState<VisitorScreenRect[]>([]);
  const dragRef = useRef<{ itemId: string; pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const building =
    data?.buildings.find((b) => b.jobId === activeJobId) ?? data?.buildings.find((b) => b.jobId === 'baker') ?? data?.buildings[0];
  const placements = useMemo(() => {
    if (!data || !building) return [];
    // 꽃집(온실)은 예전 기본 배치로 남아 있던 둥근 창문·벽시계만 숨기고,
    // 사용자가 직접 놓거나 옮긴 장식은 그대로 보여 준다. 충돌 판정도 같은 목록(visiblePlacements)을 쓴다.
    return visiblePlacementsForBuilding(data, building.id);
  }, [data, building]);
  // 가게 이름 편집 입력이 열려 있는 동안에는 PWA 자동 새로고침을 미룬다
  useEffect(() => {
    setEditing(shopNameOpen);
    return () => setEditing(false);
  }, [shopNameOpen, setEditing]);
  const tutorialSeen = data?.settings.tutorialState.includes('interior-guided') ?? true;
  const [showTutorial, setShowTutorial] = useState(!tutorialSeen);
  useEffect(() => {
    if (tutorialSeen) setShowTutorial(false);
  }, [tutorialSeen]);
  // 다른 가게로 옮기면 캐릭터 선택·놓기 대기·확대를 모두 기본으로 되돌린다
  useEffect(() => {
    setPlayerSelected(false);
    setPendingItemId(null);
    setZoom(1);
    setDecorMode(false);
    setMenuOpen(false);
    setEventDismissedId(null);
    setTalkMode(null);
  }, [building?.id]);

  // v1.3 — 크루 말풍선: 입장 직후 3.5초만 보였다가 사라진다. 탭하면 다시 3.5초
  const showCrewBubble = useCallback(() => {
    setCrewBubbleOn(true);
    if (crewBubbleTimer.current) clearTimeout(crewBubbleTimer.current);
    crewBubbleTimer.current = setTimeout(() => setCrewBubbleOn(false), BUBBLE_SHOW_MS);
  }, []);
  const hideCrewBubble = useCallback(() => {
    if (crewBubbleTimer.current) clearTimeout(crewBubbleTimer.current);
    crewBubbleTimer.current = null;
    setCrewBubbleOn(false);
  }, []);
  useEffect(() => {
    showCrewBubble();
    return () => {
      if (crewBubbleTimer.current) clearTimeout(crewBubbleTimer.current);
    };
  }, [building?.id, showCrewBubble]);

  // 라운드13(v1.1): 실내에 들어왔다고 그 직업 미니게임 에셋을 미리 받지 않는다 —
  // 미니게임 에셋은 「주문 받기」로 그 직업 미니게임에 들어갈 때 처음 받는다(게이트가 준비한다).

  // 크루 말풍선 자리 계산용 HUD 사각형 측정 — 배너·목표 배지·도구 막대가 나타나거나 커지면 다시 잰다
  useEffect(() => {
    const stage = stageWrapRef.current;
    if (!stage) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const sr = stage.getBoundingClientRect();
      const els = stage.querySelectorAll<HTMLElement>('.stage-tools, [data-testid=growth-goal], [data-testid=interior-event-banner], .interior-hint, .interior-zoom, .interior-play-panel');
      const rects: VisitorScreenRect[] = [];
      els.forEach((el) => {
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        rects.push({ left: r.left - sr.left, top: r.top - sr.top, width: r.width, height: r.height });
      });
      setCrewBubbleAvoid((prev) => (JSON.stringify(prev) === JSON.stringify(rects) ? prev : rects));
      // v2.1 — 부탁 카드가 길어져 오른쪽 [만들기] 패널을 가리면, 패널을 카드 아래로 내린다(좁은 화면은 CSS가 카드를 왼쪽으로 옮겨 겹치지 않는다)
      // v2.1-fix2 — 고정 78px 대신 패널(가게 제목 + 버튼)의 실제 높이를 재서, 제목 윗부분까지 포함한 패널 전체가
      //   카드 하단 + 여백(12px) 아래에서 시작하도록 중심(top)을 계산한다.
      // v2.2-fix3 — v2.2 이야기 대화 카드(.interior-story-card)도 같은 규칙으로 피한다. 다만 카드가 길어
      //   패널을 카드 아래로 내려도 화면 밖으로 밀리면(667×320 같은 짧은 가로 화면) 카드를 왼쪽 위로 옮긴다.
      const bannerEl = stage.querySelector<HTMLElement>('[data-testid=interior-event-banner]');
      const cardEl = stage.querySelector<HTMLElement>('[data-testid=story-talk-card]');
      const panelEl = stage.querySelector<HTMLElement>('[data-testid=interior-play-panel]');
      // 같은 값을 다시 쓰면 MutationObserver 가 다시 돌므로, 값이 달라질 때만 손댄다
      const setStageClass = (name: string, on: boolean) => {
        if (stage.classList.contains(name) !== on) stage.classList.toggle(name, on);
      };
      const setStageVar = (name: string, value: string | null) => {
        if (value === null) {
          if (stage.style.getPropertyValue(name) !== '') stage.style.removeProperty(name);
        } else if (stage.style.getPropertyValue(name) !== value) {
          stage.style.setProperty(name, value);
        }
      };
      let panelBelowAt = 0; // 카드 하단(스테이지 기준 px) — 패널을 이 아래로 내린다
      let rowCenter = 0; // > 0 이면 패널을 카드 아래 '한 줄' 버튼 배치로 놓는다
      let cardLeft = false; // 카드를 왼쪽 위로 옮겨야 하는가
      let rowH = 0;
      if (panelEl) {
        const pr = panelEl.getBoundingClientRect();
        // 한 줄(row) 배치일 때는 패널 높이가 줄어드니, 세로 패널 높이는 마지막으로 잰 값을 쓴다
        // (그대로 pr.height 를 쓰면 세로↔한줄 배치를 오가며 진동한다)
        const inRow = stage.classList.contains('has-story-card-row');
        let panelH = pr.height;
        if (inRow) {
          const cached = Number(stage.dataset.panelVh || 0);
          if (cached > 0) panelH = cached;
        } else {
          stage.dataset.panelVh = String(Math.round(pr.height));
        }
        // 이동 전(기본 50% 가운데) 패널 윗변과 비교해야 클래스를 켜고 끌 때 값이 흔들리지 않는다
        const panelDefaultTop = sr.top + sr.height / 2 - panelH / 2;
        const gap = 12;
        // ① 구 자동 부탁 카드(호환)
        if (bannerEl) {
          const br = bannerEl.getBoundingClientRect();
          const xOverlap = br.right > pr.left + 4 && br.left < pr.right - 4;
          if (xOverlap && br.bottom + gap > panelDefaultTop) panelBelowAt = Math.max(panelBelowAt, br.bottom - sr.top);
        }
        // ② 이야기 대화 카드 — 기본 자리(오른쪽 위 top 6px · right 8px) 기준으로 판정한다.
        //    왼쪽으로 옮긴 뒤의 실제 위치로 판정하면 클래스가 켜고 꺼지며 진동하므로 기본 자리를 계산한다.
        if (cardEl) {
          const cr = cardEl.getBoundingClientRect();
          const defaultRight = sr.right - 8;
          const defaultLeft = defaultRight - cr.width;
          const defaultBottom = sr.top + 6 + cr.height;
          const xOverlap = defaultRight > pr.left + 4 && defaultLeft < pr.right - 4;
          if (xOverlap && defaultBottom + gap > panelDefaultTop) {
            const cardBottomRel = defaultBottom - sr.top;
            if (cardBottomRel + gap + panelH <= sr.height - 6) {
              // 세로 패널(가게 제목 + 버튼 두 줄)을 카드 아래에 그대로 내린다
              panelBelowAt = Math.max(panelBelowAt, cardBottomRel);
            } else {
              // 카드 아래에 버튼 두 개를 한 줄로 놓아 본다(667×320 같은 짧은 가로 화면)
              rowH = Math.max(0, ...Array.from(panelEl.querySelectorAll<HTMLElement>('button')).map((b) => b.getBoundingClientRect().height));
              const rowTop = cardBottomRel + 8;
              if (rowH > 0 && rowTop + rowH <= sr.height - 4) {
                rowCenter = rowTop + rowH / 2;
              } else {
                cardLeft = true;
              }
            }
          }
        }
        // translateY(-50%) 이므로 top 에는 패널 '중심'을 넣는다 = 패널 윗변(카드 하단 + gap) + 높이/2
        if (rowCenter > 0) {
          setStageVar('--quest-panel-top', `${Math.round(rowCenter)}px`);
          setStageVar('--quest-banner-bottom', `${Math.round(rowCenter - rowH / 2)}px`);
          setStageClass('has-quest-banner', true);
          setStageClass('has-story-card-row', true);
        } else if (panelBelowAt > 0) {
          const panelCenter = Math.round(panelBelowAt + gap + panelH / 2);
          setStageVar('--quest-panel-top', `${panelCenter}px`);
          setStageVar('--quest-banner-bottom', `${Math.round(panelBelowAt)}px`);
          setStageClass('has-quest-banner', true);
          setStageClass('has-story-card-row', false);
        } else {
          setStageVar('--quest-panel-top', null);
          setStageVar('--quest-banner-bottom', null);
          setStageClass('has-quest-banner', false);
          setStageClass('has-story-card-row', false);
        }
      } else {
        setStageVar('--quest-panel-top', null);
        setStageVar('--quest-banner-bottom', null);
        setStageClass('has-quest-banner', false);
        setStageClass('has-story-card-row', false);
      }
      setStageClass('has-story-card-left', cardLeft);
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    schedule();
    const ro = new ResizeObserver(schedule);
    ro.observe(stage);
    stage.querySelectorAll<HTMLElement>('[data-testid=growth-goal], [data-testid=interior-event-banner]').forEach((el) => ro.observe(el));
    const mo = new MutationObserver(schedule);
    mo.observe(stage, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'data-phase'] });
    window.addEventListener('resize', schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [building?.id]);

  useEffect(() => {
    return () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // v2.2 (Phase 1 · 축 6/축 4) — 이 가게 크루가 꺼낼 이야기(발단·동기·진행)와 대화 카드 상태
  const storyView = data && building ? storyForShop(data, building.jobId) : null;
  const storySig = storyView ? `${storyView.story.id}:${storyView.story.stage}` : '';
  const [talkMode, setTalkMode] = useState<'story' | 'daily' | null>(null);
  // 새 이야기 동기(offer)·발단이 생기면 크루가 먼저 이야기를 꺼낸다 (같은 이야기에서는 다시 열지 않음)
  useEffect(() => {
    if (!storyView) return;
    if (storyView.phase === 'offer' || storyView.phase === 'prologue') setTalkMode('story');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storySig, building?.jobId]);

  if (!data || !building) return null;
  const jobDef = JOB_BY_ID[building.jobId];
  const nameSuggestions = SHOP_NAME_SUGGESTIONS[building.jobId] ?? SHOP_NAME_SUGGESTIONS.baker;
  // v1.3 — 실내·주문·전시·앨범 모두 같은 '사용자 지정 가게 이름'을 쓴다 (빈 값일 때만 기본 이름)
  const shopName = getShopName(building);
  const displayedIds = displayedWorkIdsOf(building);
  const displayedWorks = displayedIds
    .map((id) => data.works.find((w) => w.id === id))
    .filter((w): w is NonNullable<typeof w> => !!w);
  const displayItemId = JOB_DISPLAY_ITEM[building.jobId] ?? 'display_case';
  const unlockedIds = new Set(data.itemUnlocks.map((u) => u.itemId));
  const selected = placements.find((p) => p.placementId === selectedPlacementId) ?? null;
  const selectedItem = selected?.itemId ? ITEM_BY_ID[selected.itemId] : null;
  const tabDef = DOCK_TABS.find((t) => t.id === tab)!;
  const allTabItems = itemsForTab(tab);
  const jobEquipIds = JOB_EQUIPMENT_IDS[building.jobId] ?? [];
  const items = tab !== 'equipment'
    ? allTabItems
    : equipAll
      ? [...allTabItems].sort((a, b) => Number(jobEquipIds.includes(b.id)) - Number(jobEquipIds.includes(a.id)))
      : allTabItems.filter((i) => jobEquipIds.includes(i.id));
  const isTheme = (item: ItemDefinition) => item.category === 'wallpaper' || item.category === 'floor';
  // 라운드9: 이 가게의 전담 크루가 안내할 부탁 — 수락(available) · 작업(active_work) · 보고(ready_to_report)
  const questView = interiorQuestForJob(data, building.jobId);
  const questHere = questView && questView.event.eventId !== eventDismissedId ? questView : null;
  const eventHere = questHere?.event ?? null;
  const eventHereStep = questHere?.step ?? null;
  // 실내에 서 있는 담당 크루 — 새 마을은 그 가게 전담 크루, 예전 세이브는 주인공(또는 안내)
  const eventCrew = greeterOfShop(data, building.jobId) ?? protagonistOf(data);
  const eventKindWorks = eventHereStep?.acceptKind ? data.works.filter((w) => w.jobId === eventHereStep.acceptKind) : [];
  // 이 가게의 지금 받은 주문 — 부탁이 없을 때 크루 말풍선에 보여 준다
  const openOrderHere = data.missions.find((m) => m.jobId === building.jobId && m.status === 'open');
  const makeCta = JOB_MAKE_CTA[building.jobId] ?? '만들기';
  const orderCta = openOrderHere ? '주문 이어하기' : JOB_ORDER_CTA[building.jobId] ?? '주문 받기';
  const crewBubbleText = questHere
    ? questHere.phase === 'ready_to_report'
      ? `「${eventHere!.title}」 부탁을 다 해결했어요! 저에게 보고해 주세요!`
      : questHere.phase === 'available'
        ? `손님 부탁이 왔어요! 「${eventHere!.title}」`
        : questHere.phase === 'active_waiting'
          ? `「${eventHere!.title}」 다음 부탁은 ${SHOP_SHORT[eventHereStep?.jobId ?? 'baker'] ?? '다른 가게'}에서 해요!`
          : (eventHereStep?.instruction ?? `「${eventHere!.title}」 부탁을 함께 해요!`)
    : openOrderHere
      ? `지금 주문: ${openOrderHere.orderTitle}`
      : '오늘 주문을 받아 볼까요?';
  // 수락·보고를 기다리는 부탁은 상시 말풍선 대신 작은 ! 핀으로만 알린다
  const crewPin = questHere && (questHere.phase === 'available' || questHere.phase === 'ready_to_report')
    ? questHere.phase === 'ready_to_report'
      ? { label: '✓', color: '#A8D5B5' }
      : { label: '!', color: '#F4C95D' }
    : null;
  // 크루를 탭하면 — v2.2: 이야기(동기·발단·이 가게 차례)가 있으면 이야기 카드, 아니면 일상 대화(무제한) + 말풍선
  const onCrewTap = () => {
    sound.play('tap');
    if (storyView && (storyView.phase === 'offer' || storyView.phase === 'prologue' || storyView.phase === 'active_here')) {
      setTalkMode('story');
      return;
    }
    setTalkMode('daily');
    showCrewBubble();
  };
  const currentTheme = (item: ItemDefinition) =>
    (item.category === 'wallpaper' && building.interiorLayout.wallpaper === item.id) ||
    (item.category === 'floor' && building.interiorLayout.floor === item.id);

  const finishTutorial = () => {
    setShowTutorial(false);
    markTutorial('interior-guided');
  };

  const showReason = (reason?: string) => {
    setToast(REASON_TEXT[reason ?? ''] ?? '여기에는 놓을 수 없어요. 다른 곳을 눌러 봐요.', 'info', 'soft');
  };

  async function onRequestAdd(preview: PreviewState) {
    if (!preview.valid) {
      sound.play('softError');
      showReason(preview.reason);
      return;
    }
    // 탁자 위 소품 — 받침 가구의 자리(slot)에 올린다
    const ok =
      preview.surface === 'table' && preview.hostPlacementId !== undefined && preview.tabletopSlot !== undefined
        ? await addTabletopPlacement(preview.itemId, preview.hostPlacementId, preview.tabletopSlot)
        : await addPlacement(preview.itemId, preview.x, preview.y, preview.rotation, preview.surface);
    if (ok) {
      sound.play('place');
      setPendingItemId(null);
      finishTutorial();
    }
  }

  const onRequestMove = async (placementId: string, x: number, y: number, tabletop?: { hostPlacementId: string; slot: number }) => {
    const ok = tabletop
      ? await movePlacementToTabletop(placementId, tabletop.hostPlacementId, tabletop.slot)
      : await movePlacement(placementId, x, y);
    // 옮기기가 실제로 성공했을 때만 놓기 효과음을 낸다 — 거부되었으면 스토어가 이유를 토스트로 안내한다
    sound.play(ok ? 'place' : 'softError');
    finishTutorial();
  };

  // 평소 모드에서 가구를 끌려고 하면 최초 1회만 안내한다
  const onMoveBlocked = () => {
    if (moveBlockedShown.current) return;
    moveBlockedShown.current = true;
    sound.play('softError');
    setToast('가구를 옮기려면 공간 꾸미기를 눌러요', 'tap', 'info');
  };

  // 플레이어 캐릭터 선택/이동
  const onPlayerSelectChange = (sel: boolean) => {
    setPlayerSelected(sel);
    if (sel) {
      selectPlacement(null);
      setPendingItemId(null);
    }
  };
  const onRequestPlayerPos = async (col: number, row: number) => {
    await setPlayerPos(col, row);
    finishTutorial();
  };
  const handleSelectPlacement = (id: string | null) => {
    if (id) setPlayerSelected(false);
    selectPlacement(id);
  };

  function onWindowMove(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 9) d.moved = true;
    if (d.moved) setDragGhost({ itemId: d.itemId, clientX: e.clientX, clientY: e.clientY });
  }

  async function onWindowUp(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    window.removeEventListener('pointermove', onWindowMove);
    window.removeEventListener('pointerup', onWindowUp);
    window.removeEventListener('pointercancel', onWindowUp);
    setDragGhost(null);
    if (!d.moved || e.type === 'pointercancel') return;
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
    const api = apiRef.current;
    if (!api) return;
    const preview = api.computePreview(d.itemId, e.clientX, e.clientY, 0);
    if (preview.valid) {
      // 도크에서 끌어다 탁자 위에 놓은 경우 — 상판 자리로 올린다
      const ok =
        preview.surface === 'table' && preview.hostPlacementId !== undefined && preview.tabletopSlot !== undefined
          ? await addTabletopPlacement(d.itemId, preview.hostPlacementId, preview.tabletopSlot)
          : await addPlacement(d.itemId, preview.x, preview.y, preview.rotation, preview.surface);
      if (ok) {
        sound.play('place');
        setPendingItemId(null);
        finishTutorial();
      }
    } else {
      sound.play('softError');
      showReason(preview.reason);
    }
  }

  const onCardPointerDown = (e: React.PointerEvent, item: ItemDefinition) => {
    // Touch swipes scroll the list; a tap enters placement mode instead.
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (!unlockedIds.has(item.id) || isTheme(item)) return;
    dragRef.current = { itemId: item.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };

  const onCardClick = async (item: ItemDefinition) => {
    if (suppressClickRef.current) return;
    if (!unlockedIds.has(item.id)) {
      sound.play('tap');
      setUnlockPromptId(item.id);
      return;
    }
    if (isTheme(item)) {
      if (currentTheme(item)) return;
      const ok = await applyThemeItem(item.id);
      if (ok) {
        sound.play('place');
        setToast(
          item.category === 'wallpaper' ? `벽지를 ${item.name}${josa(item.name, '으로/로')} 바꿨어요!` : `바닥을 ${item.name}${josa(item.name, '으로/로')} 바꿨어요!`,
          'check',
          'good',
        );
      }
      return;
    }
    sound.play('select');
    setPlayerSelected(false);
    setPendingItemId((cur) => (cur === item.id ? null : item.id));
  };

  const promptItem = unlockPromptId ? ITEM_BY_ID[unlockPromptId] : null;
  const coinsAfter = promptItem ? data.village.coins - promptItem.cost : 0;

  const doUnlock = async () => {
    if (!promptItem) return;
    const res = await unlockItem(promptItem.id);
    if (res.ok) {
      sound.play('unlock');
      setToast(`${promptItem.name}${josa(promptItem.name, '을/를')} 열었어요! 이제 어디에든 놓을 수 있어요.`, 'check', 'good');
      setUnlockPromptId(null);
    } else if (res.reason === 'insufficient_coins') {
      sound.play('softError');
      setToast('코인이 조금 모자라요! 주문을 완성해서 코인을 모아 봐요.', 'info', 'soft');
    } else if (res.reason === 'already_unlocked') {
      setUnlockPromptId(null);
    }
  };

  const doReset = async () => {
    await resetLayout();
    sound.play('place');
    setToast('기본 배치로 돌렸어요! 되돌리려면 되돌리기 버튼을 눌러요.', 'info', 'info');
  };

  // ── v1.3 평소 ↔ 공간 꾸미기 ────────────────────────────────────────────────
  const toggleDecor = () => {
    sound.play(decorMode ? 'pop' : 'tap');
    setMenuOpen(false);
    if (!decorMode) {
      // 꾸미기 시작 전의 방 위치·배율을 기억해 둔다 — 배치를 마치면 같은 자리로 돌아온다
      const v = apiRef.current?.getView();
      decorViewBefore.current = v ? { zoom: v.zoom, cx: v.cx, cy: v.cy } : null;
      setPlayerSelected(false);
      setPendingItemId(null);
      hideCrewBubble();
      setDecorMode(true);
      return;
    }
    // 배치 완료 → 놀이 버튼으로 되돌리고 같은 방 위치·배율로 복귀
    selectPlacement(null);
    setPendingItemId(null);
    setDecorMode(false);
    const v = decorViewBefore.current;
    if (v) {
      // 가구 목록이 닫히며 방 크기가 바뀐 뒤에 같은 위치·배율로 다시 맞춘다
      window.requestAnimationFrame(() => {
        apiRef.current?.setView(v.zoom, v.cx, v.cy);
        window.setTimeout(() => apiRef.current?.setView(v.zoom, v.cx, v.cy), 140);
      });
    }
  };

  // 제작 중인 초안이 있을 때만 나갈지 묻는다 — 평소엔 한 번에 마을로
  const hasDraft = Object.keys(activityDrafts).some((k) => k.startsWith(`${building.jobId}|`));
  const onBackClick = () => {
    sound.play('tap');
    if (hasDraft) {
      setExitConfirm(true);
      return;
    }
    leaveInterior();
  };

  return (
    <div
      className={`screen interior-screen interior-v13 ${decorMode ? 'is-decor' : 'is-play'}`}
      data-testid="interior-screen"
      data-mode={decorMode ? 'decor' : 'play'}
      data-pending={pendingItemId ?? ''}
      data-selected={selectedPlacementId ?? ''}
      data-player-selected={playerSelected ? 'true' : 'false'}
    >
      <header className="hud hud-v13 interior-hud">
        <div className="hud-left">
          <button className="btn btn-ghost btn-sm back-btn" data-testid="interior-back-btn" onClick={onBackClick}>
            <Icon name="arrowLeft" size={15} /> <span>마을로</span>
          </button>
        </div>
        <div className="hud-center" />
        <div className="hud-right">
          <button
            type="button"
            className={`btn-hud-v13 decor-toggle ${decorMode ? 'on' : ''}`}
            data-testid="interior-decor-btn"
            aria-pressed={decorMode}
            onClick={toggleDecor}
          >
            <Icon name={decorMode ? 'check' : 'pencil'} size={17} />
            <span className="hud-btn-label">{decorMode ? '배치 완료' : '공간 꾸미기'}</span>
          </button>
          <button
            type="button"
            className="btn-hud-v13 menu-btn"
            data-testid="interior-menu-btn"
            aria-label="메뉴"
            aria-expanded={menuOpen}
            onClick={() => {
              sound.play('tap');
              setMenuOpen((v) => !v);
            }}
          >
            <Icon name="menu" size={19} />
          </button>
        </div>
      </header>

      {menuOpen && (
        <>
          <button type="button" className="village-menu-backdrop" aria-label="메뉴 닫기" onClick={() => setMenuOpen(false)} />
          <nav className="village-menu-panel interior-menu-panel" data-testid="interior-menu-panel" aria-label="가게 메뉴">
            <button
              type="button"
              className="village-menu-item"
              data-testid="interior-album-btn"
              onClick={() => {
                sound.play('tap');
                setMenuOpen(false);
                openAlbum();
              }}
            >
              <Icon name="book" size={18} /> 앨범
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="interior-shop-btn"
              onClick={() => {
                sound.play('tap');
                setMenuOpen(false);
                openModal('shop');
              }}
            >
              <Icon name="shop" size={18} /> 상점
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="rename-shop-btn"
              onClick={() => {
                sound.play('tap');
                setMenuOpen(false);
                setShopNameDraft(shopName);
                setShopNameOpen(true);
              }}
            >
              <Icon name="pencil" size={18} /> 가게 이름 바꾸기
            </button>
            <button
              type="button"
              className="village-menu-item"
              data-testid="interior-settings-btn"
              onClick={() => {
                sound.play('tap');
                setMenuOpen(false);
                openModal('settings');
              }}
            >
              <Icon name="settings" size={18} /> 설정 · 백업
            </button>
          </nav>
        </>
      )}

      <div className="interior-body">
        <div className="interior-stage" ref={stageWrapRef}>
          <InteriorScene
            data={data}
            building={building}
            placements={placements}
            selectedPlacementId={selectedPlacementId}
            pendingItemId={pendingItemId}
            dragGhost={dragGhost}
            reducedMotion={data.settings.reducedMotion}
            playerSelected={playerSelected}
            onSelect={handleSelectPlacement}
            onRequestMove={(id, x, y, tabletop) => void onRequestMove(id, x, y, tabletop)}
            onRequestAdd={(p) => void onRequestAdd(p)}
            onRequestPlayerPos={(col, row) => void onRequestPlayerPos(col, row)}
            onPlayerSelectChange={onPlayerSelectChange}
            crewBubble={crewBubbleOn && !decorMode ? crewBubbleText : null}
            crewBubbleAvoid={crewBubbleAvoid}
            onCrewTap={onCrewTap}
            decorMode={decorMode}
            crewPin={crewPin}
            onMoveBlocked={onMoveBlocked}
            onBackgroundTap={() => {
              if (crewBubbleTimer.current || crewBubbleOn) hideCrewBubble();
              if (menuOpen) setMenuOpen(false);
            }}
            onZoomChange={setZoom}
            bindApi={(api) => {
              apiRef.current = api;
            }}
          />

          {/* 평소 모드 — 가게 이름 + [꽃 만들기](딥 그린) + [주문 받기/이어하기]만 오른쪽에 */}
          {!decorMode && (
            <div className="interior-play-panel" data-testid="interior-play-panel">
              <div className="interior-shop-name">
                <span className="interior-shop-name-text" data-testid="shop-name-label">
                  {shopName}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-xl interior-make-btn"
                data-testid="make-free-btn"
                data-job={building.jobId}
                onClick={() => {
                  sound.play('select');
                  void openBaker('free');
                }}
              >
                <Icon name={jobIcon(building.jobId)} size={20} />
                <span>{makeCta}</span>
              </button>
              <button
                type="button"
                className="btn btn-sage btn-lg interior-order-btn"
                data-testid="bake-start-btn"
                data-job={building.jobId}
                onClick={() => {
                  sound.play('select');
                  void openBaker('order');
                }}
              >
                <Icon name="shop" size={18} />
                <span>{orderCta}</span>
              </button>
            </div>
          )}

          {/* 부탁 카드 — v2.1: 일반 인사 말풍선(3.5초)과 분리해, 사용자가 수락·보고·‘나중에’ 닫기·이동하기 전까지 유지한다 */}
          {questHere && !decorMode && (
            <div
              className="interior-event-banner"
              data-testid="interior-event-banner"
              data-event-id={questHere.event.eventId}
              data-scope={questHere.event.scope}
              data-phase={questHere.phase}
            >
              {eventCrew && (
                <span className="interior-event-avatar">
                  <AvatarImg appearance={eventCrew.appearance} size={38} />
                </span>
              )}
              <div className="interior-event-text">
                <div className="interior-event-title">
                  {questHere.phase === 'ready_to_report' ? (
                    <>
                      <Icon name="check" size={13} /> 보고 대기 · {questHere.event.title}
                    </>
                  ) : questHere.phase === 'available' ? (
                    <>
                      <Icon name="bell" size={13} /> 새 부탁 · {questHere.event.title}
                    </>
                  ) : (
                    <>
                      <Icon name="bell" size={13} /> {questHere.event.title}
                    </>
                  )}
                </div>
                <div className="interior-event-line" data-testid="interior-event-line">
                  <b>{eventCrew?.name ?? '주인공'}</b>:{' '}
                  {questHere.phase === 'ready_to_report'
                    ? `부탁을 모두 해결하셨네요! 제가 확인하고 보상을 드릴게요.`
                    : questHere.phase === 'available'
                      ? `${questHere.event.summary} — ${eventHereStep?.instruction ?? '도와주세요!'}`
                      : questHere.phase === 'active_waiting'
                        ? `이 부탁의 다음 작업은 ${SHOP_SHORT[eventHereStep?.jobId ?? 'baker'] ?? '다른 가게'}에 있어요: ${eventHereStep?.instruction ?? ''}`
                        : eventHereStep?.instruction ?? ''}
                </div>
              </div>
              <div className="interior-event-actions">
                {questHere.phase === 'available' && (
                  <button
                    className="btn btn-primary btn-sm"
                    data-testid="interior-quest-accept-btn"
                    onClick={() => {
                      sound.play('select');
                      void acceptQuest(questHere.event.eventId).then((ok) => {
                        if (!ok) setToast('지금은 수락할 수 없어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
                        else showCrewBubble();
                      });
                    }}
                  >
                    <Icon name="check" size={14} /> 수락하기
                  </button>
                )}
                {questHere.phase === 'ready_to_report' && (
                  <button
                    className="btn btn-primary btn-sm"
                    data-testid="interior-quest-report-btn"
                    onClick={() => {
                      sound.play('fanfare');
                      void reportQuest(questHere.event.eventId).then((ok) => {
                        if (!ok) setToast('지금은 보고할 수 없어요. 다시 한 번 눌러 주세요.', 'info', 'soft');
                        else showCrewBubble();
                      });
                    }}
                  >
                    <Icon name="gift" size={14} /> 보고하기
                  </button>
                )}
                {questHere.phase === 'active_work' && (
                  <>
                    <button
                      className="btn btn-primary btn-sm"
                      data-testid="interior-event-help-btn"
                      onClick={() => {
                        sound.play('select');
                        void openBaker('order');
                      }}
                    >
                      <Icon name={jobIcon(building.jobId)} size={14} /> 미니게임으로 돕기
                    </button>
                    {eventHereStep?.acceptKind && (
                      <button
                        className="btn btn-sage btn-sm"
                        data-testid="interior-event-join-btn"
                        disabled={eventKindWorks.length === 0}
                        title={eventKindWorks.length === 0 ? '아직 이 가게의 작품이 없어요. 위의 미니게임으로 만들면 돼요!' : '이미 만든 작품을 전해요'}
                        onClick={() => {
                          sound.play('tap');
                          setEventPicker(true);
                        }}
                      >
                        <Icon name="book" size={14} /> 이미 만든 작품 전달 ({eventKindWorks.length})
                      </button>
                    )}
                  </>
                )}
                {questHere.phase !== 'ready_to_report' && (
                  <button
                    className="btn btn-ghost btn-xs interior-event-later"
                    data-testid="interior-event-later-btn"
                    onClick={() => {
                      sound.play('tap');
                      setEventDismissedId(questHere.event.eventId);
                    }}
                  >
                    나중에
                  </button>
                )}
              </div>
            </div>
          )}

          {/* v2.2 — 이야기 한 줄 대화 카드 · 일상 대화 카드 (구 자동 부탁 카드는 구 세이브 호환 전용으로만 남는다) */}
          {talkMode === 'story' && !decorMode && (
            <StoryTalkCard jobId={building.jobId} onClose={() => setTalkMode(null)} />
          )}
          {talkMode === 'daily' && !decorMode && (
            <DailyTalkCard jobId={building.jobId} onClose={() => setTalkMode(null)} />
          )}

          {data.works.length >= 200 && (
            <div className="album-full-chip" data-testid="album-full-chip">
              <Icon name="warn" size={13} /> 앨범 가득 참 ({data.works.length}/200)
              <button type="button" data-testid="album-full-cleanup-btn" onClick={() => openAlbum()}>
                앨범 정리
              </button>
            </div>
          )}

          {/* 공간 꾸미기 도구 — 꾸미기 모드에서만 보인다 */}
          {decorMode && (
            <div className="stage-tools" data-testid="decor-tools">
              <button
                className="tool-btn"
                data-testid="undo-btn"
                disabled={history.past.length === 0}
                onClick={() => {
                  sound.play('tap');
                  void undoPlacement();
                }}
              >
                <Icon name="undo" size={15} /> 되돌리기
              </button>
              <button
                className="tool-btn"
                data-testid="redo-btn"
                disabled={history.future.length === 0}
                onClick={() => {
                  sound.play('tap');
                  void redoPlacement();
                }}
              >
                <Icon name="redo" size={15} /> 다시
              </button>
              <button className="tool-btn" data-testid="reset-layout-btn" onClick={() => void doReset()}>
                <Icon name="refresh" size={15} /> 기본 배치
              </button>
              {displayedIds.length > 0 && (
                <span className="display-chip" data-testid="displayed-count-chip">
                  <Icon name="shop" size={14} /> 진열 {displayedIds.length}/6
                </span>
              )}
            </div>
          )}

          {/* 평소 모드 — 진열된 작품을 누르면 제목·만든 사람·다시 꾸미기 */}
          {!decorMode && selected && selectedItem && selected.itemId === displayItemId && displayedWorks.length > 0 && (
            <div className="display-info-panel" data-testid="display-info-panel">
              <div className="display-info-head">
                <Icon name="frame" size={15} /> 진열된 작품
              </div>
              {displayedWorks.map((w) => (
                <div key={w.id} className="display-info-item" data-testid={`display-work-${w.id}`}>
                  <span className="display-info-thumb">
                    <WorkImg payload={workPayloadOf(w)!} size={52} />
                  </span>
                  <span className="display-info-text">
                    <b>{w.title}</b>
                    <small>{protagonistNameOf(data)}의 작품</small>
                  </span>
                  <span className="display-info-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      data-testid={`display-rework-${w.id}`}
                      onClick={() => {
                        sound.play('select');
                        void openBaker('free', w.id, building.jobId);
                      }}
                    >
                      <Icon name="pencil" size={13} /> 다시 꾸미기
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      data-testid={`display-remove-${w.id}`}
                      onClick={() => {
                        sound.play('remove');
                        void removeDisplayedWork(w.id);
                      }}
                    >
                      <Icon name="close" size={12} /> 전시 내리기
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}

          {decorMode && selected && selectedItem && (
            <div className="placement-bar" data-testid="placement-bar" data-rot={selected.rotation}>
              <span className="placement-name">{selectedItem.name}</span>
              {isTabletopHost(selectedItem) && (
                <span className="placement-dir" data-testid="tabletop-host-chip" title="소품을 골라 이 가구의 상판을 누르면 위에 올라가요">
                  위에 소품 올리기
                </span>
              )}
              {selectedItem.rotatable && (
                <span
                  className="placement-dir"
                  data-testid="placement-dir"
                  data-rot={selected.rotation}
                  title="바라보는 방향"
                  aria-label={`바라보는 방향 ${ROT_ARROWS[selected.rotation] ?? '↘'}`}
                >
                  <span className="placement-dir-arrow" aria-hidden="true">
                    {ROT_ARROWS[selected.rotation] ?? '↘'}
                  </span>
                  방향
                </span>
              )}
              {selectedItem.rotatable && (
                <button
                  className="btn btn-info btn-sm"
                  data-testid="rotate-placement-btn"
                  aria-label="돌리기 (돌릴 때마다 방향이 90도씩 바뀌어요)"
                  onClick={async () => {
                    const ok = await rotatePlacement(selected.placementId);
                    if (ok) sound.play('snap');
                  }}
                >
                  <Icon name="rotate" size={14} /> 돌리기
                </button>
              )}
              <button
                className="btn btn-rose btn-sm"
                data-testid="remove-placement-btn"
                onClick={() => {
                  sound.play('remove');
                  void removePlacement(selected.placementId);
                }}
              >
                <Icon name="trash" size={14} /> 치우기
              </button>
              <button className="btn btn-ghost btn-sm btn-round" aria-label="선택 해제" onClick={() => selectPlacement(null)}>
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          {decorMode && pendingItemId && !dragGhost && (
            <div className="pending-banner" data-testid="pending-banner">
              <Icon name="tap" size={16} />{' '}
              {canBeTabletop(ITEM_BY_ID[pendingItemId]) ? (
                <>탁자를 누르면 <b>탁자 위</b>에, 바닥 칸을 누르면 바닥에 놓아요!</>
              ) : (
                <>방에서 놓고 싶은 칸을 눌러 주세요!</>
              )}{' '}
              <span className="pending-name">{ITEM_BY_ID[pendingItemId]?.name}</span>
              <button className="btn btn-ghost btn-xs" onClick={() => setPendingItemId(null)}>
                취소
              </button>
            </div>
          )}

          {decorMode && playerSelected && !pendingItemId && !dragGhost && (
            <div className="player-move-banner" data-testid="player-move-banner">
              <Icon name="tap" size={16} /> 캐릭터를 옮길 <b>초록 칸</b>을 눌러 주세요!{' '}
              <span className="pending-name">{protagonistNameOf(data)}</span>
              <button className="btn btn-ghost btn-xs" data-testid="player-move-cancel" onClick={() => setPlayerSelected(false)}>
                취소
              </button>
            </div>
          )}

          {/* 하단 도움말은 가운데 공간(줌 버튼 우측부터 시작)에만 띄워 좌하단 줌 버튼과 겹치지 않게 한다.
              v1.2 — 「마을로 나갈까요?」 확인 바가 뜨는 동안에는 도움말을 잠시 감춰 확인 바가 가리지 않게 한다 */}
          {decorMode && showTutorial && !pendingItemId && !dragGhost && !playerSelected && !exitConfirm && (
            <div className="interior-hint" data-testid="interior-hint">
              <Icon name="tap" size={16} />
              <span>
                <b>가구를 끌어다 놓거나</b> 가구를 누른 뒤 <b>초록 칸</b>을 눌러도 돼요.
              </span>
              <button className="hint-close" aria-label="안내 닫기" onClick={() => finishTutorial()}>
                <Icon name="close" size={12} />
              </button>
            </div>
          )}

          {exitConfirm && (
            <div className="interior-confirm-bar" data-testid="interior-exit-confirm" role="dialog" aria-label="마을로 나가기 확인">
              <span className="interior-confirm-text">
                <Icon name="warn" size={15} /> 만들던 초안이 있어요. 마을로 나갈까요?
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="interior-exit-yes"
                onClick={() => {
                  sound.play('whoosh');
                  setExitConfirm(false);
                  leaveInterior();
                }}
              >
                <Icon name="check" size={14} /> 나가기
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                data-testid="interior-exit-no"
                onClick={() => {
                  sound.play('tap');
                  setExitConfirm(false);
                }}
              >
                더 있을래요
              </button>
            </div>
          )}

          <div className="interior-zoom" role="group" aria-label="실내 확대·축소">
            <button
              type="button"
              className="map-btn"
              data-testid="interior-zoom-out"
              aria-label="축소"
              title="축소"
              disabled={zoom <= 1.001}
              onClick={() => {
                sound.play('tap');
                apiRef.current?.zoomBy(0.8);
              }}
            >
              <Icon name="minus" size={18} />
            </button>
            <button
              type="button"
              className="map-btn interior-zoom-level"
              data-testid="interior-zoom-level"
              aria-label="확대 초기화"
              title="누르면 원래 크기로"
              disabled={zoom <= 1.001}
              onClick={() => {
                sound.play('tap');
                apiRef.current?.resetView();
              }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="map-btn"
              data-testid="interior-zoom-in"
              aria-label="확대"
              title="확대"
              disabled={zoom >= 2.499}
              onClick={() => {
                sound.play('tap');
                apiRef.current?.zoomBy(1.25);
              }}
            >
              <Icon name="plus" size={18} />
            </button>
          </div>
        </div>

        {decorMode && (
          <aside className="dock" data-testid="furniture-dock">
            <div className="dock-tabs" role="tablist" aria-label="가구 종류">
              {DOCK_TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-label={t.label}
                  title={t.label}
                  className={`dock-tab ${tab === t.id ? 'on' : ''}`}
                  data-testid={`dock-tab-${t.id}`}
                  onClick={() => {
                    sound.play('tap');
                    setTab(t.id);
                  }}
                >
                  <Icon name={tabIcon(t.id)} size={18} />
                </button>
              ))}
            </div>
            <div className="dock-title" data-testid="dock-title">
              <span>
                <Icon name={tabIcon(tab)} size={15} /> {tabDef.label}
              </span>
              <span className="dock-count">{items.length}개</span>
            </div>
            {tab === 'equipment' && (
              <div className="dock-filter" role="group" aria-label="설비 보기 범위">
                <button
                  className={`chip sm ${!equipAll ? 'on' : ''}`}
                  data-testid="equip-filter-own"
                  aria-pressed={!equipAll}
                  onClick={() => {
                    sound.play('tap');
                    setEquipAll(false);
                  }}
                >
                  {jobDef?.name ?? '우리 가게'} 설비
                </button>
                <button
                  className={`chip sm ${equipAll ? 'on' : ''}`}
                  data-testid="equip-filter-all"
                  aria-pressed={equipAll}
                  onClick={() => {
                    sound.play('tap');
                    setEquipAll(true);
                  }}
                >
                  전체 설비
                </button>
              </div>
            )}
            <div className="dock-cards">
              {items.map((item) => {
                const unl = unlockedIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    className={`dock-card ${!unl ? 'locked' : ''} ${pendingItemId === item.id ? 'pending' : ''} ${currentTheme(item) ? 'current' : ''}`}
                    data-testid={`dock-item-${item.id}`}
                    data-locked={unl ? 'false' : 'true'}
                    title={item.description}
                    onPointerDown={(e) => onCardPointerDown(e, item)}
                    onClick={() => void onCardClick(item)}
                  >
                    <span className="dock-thumb">
                      <img src={thumbFor(item)} alt="" draggable={false} />
                    </span>
                    {!unl && (
                      <span className="dock-lock">
                        <Icon name="lock" size={10} /> {item.cost}
                      </span>
                    )}
                    {currentTheme(item) && (
                      <span className="dock-check">
                        <Icon name="check" size={11} strokeWidth={2.2} />
                      </span>
                    )}
                    {pendingItemId === item.id && <span className="dock-pending-tag">놓는 중</span>}
                    {item.rotatable && (() => {
                      const selRot = selected && selected.itemId === item.id ? selected.rotation : null;
                      return (
                        <span
                          className={`dock-rot ${selRot !== null ? 'on' : ''}`}
                          data-testid={`dock-rot-${item.id}`}
                          title={selRot !== null ? `지금 방향 ${ROT_ARROWS[selRot]}` : '돌려서 놓을 수 있어요'}
                          aria-hidden="true"
                        >
                          {selRot !== null ? <b>{ROT_ARROWS[selRot]}</b> : <Icon name="rotate" size={11} />}
                        </span>
                      );
                    })()}
                    <span className="dock-name">{item.name}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {decorMode && dragGhost && (
        <div className="drag-ghost" style={{ left: dragGhost.clientX, top: dragGhost.clientY }} aria-hidden="true">
          <img src={thumbFor(ITEM_BY_ID[dragGhost.itemId])} alt="" />
        </div>
      )}

      {eventPicker && eventHere && eventHereStep && (
        <Modal
          title={`${JOB_BY_ID[building.jobId]?.name ?? '가게'}에서 만든 작품 전달`}
          icon="book"
          onClose={() => setEventPicker(false)}
          className="news-card event-work-picker"
          testId="interior-event-picker"
        >
          <p className="modal-text">
            지금 소식: <b>{eventHere.title}</b> — {eventHereStep.instruction}
          </p>
          {eventKindWorks.length === 0 ? (
            <p className="news-panel-empty">아직 이 가게의 작품이 없어요. 위의 미니게임으로 하나 만들면 돼요!</p>
          ) : (
            <div className="news-work-grid">
              {[...eventKindWorks]
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, 12)
                .map((w) => {
                  const p = workPayloadOf(w);
                  return (
                    <button
                      key={w.id}
                      className="news-work-card"
                      data-testid={`interior-work-${w.id}`}
                      onClick={() => {
                        sound.play('select');
                        void joinEventWithWork(eventHere.eventId, w.id).then((r) => {
                          if (r.ok) setEventPicker(false);
                          else setToast('이 작품으로는 지금 단계를 도울 수 없어요.', 'info', 'soft');
                        });
                      }}
                    >
                      <span className="news-work-img">{p ? <WorkImg payload={p} size={72} /> : <Icon name="palette" size={26} />}</span>
                      <span className="news-work-title">{w.title}</span>
                    </button>
                  );
                })}
            </div>
          )}
          <div className="modal-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setEventPicker(false)}>
              닫기
            </button>
          </div>
        </Modal>
      )}

      {shopNameOpen && (
        <Modal
          title="가게 이름 바꾸기"
          icon="pencil"
          onClose={() => setShopNameOpen(false)}
          className="confirm-card shop-name-modal"
          testId="shop-name-modal"
        >
          <p className="modal-text">
            {jobDef?.name ?? '가게'} 간판과 마을 건물에 <b>바로</b> 나타나요. 우리 가게를 멋지게 지어 볼까요?
          </p>
          <div className="name-field">
            <input
              className="text-input"
              data-testid="shop-name-input"
              value={shopNameDraft}
              maxLength={16}
              placeholder={jobDef?.buildingName ?? '달콤 베이커리'}
              aria-label="가게 이름"
              onChange={(e) => setShopNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void (async () => {
                    const saved = await renameShop(shopNameDraft);
                    setShopNameOpen(false);
                    setToast(`가게 이름을 「${saved}」${josa(saved, '으로/로')} 바꿨어요!`, 'check', 'good');
                  })();
                }
              }}
            />
            <button className="btn btn-wood btn-round" title="기본 이름 넣기" aria-label="기본 이름 넣기" onClick={() => setShopNameDraft(jobDef?.buildingName ?? '달콤 베이커리')}>
              <Icon name="refresh" size={16} />
            </button>
          </div>
          <div className="chip-row">
            {nameSuggestions.map((n) => (
              <button
                key={n}
                className={`chip sm ${shopNameDraft === n ? 'on' : ''}`}
                onClick={() => {
                  sound.play('select');
                  setShopNameDraft(n);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setShopNameOpen(false)}>
              그만두기
            </button>
            <button
              className="btn btn-primary"
              data-testid="shop-name-save"
              onClick={async () => {
                const saved = await renameShop(shopNameDraft);
                sound.play('place');
                setShopNameOpen(false);
                setToast(`가게 이름을 「${saved}」${josa(saved, '으로/로')} 바꿨어요!`, 'check', 'good');
              }}
            >
              <Icon name="check" size={15} /> 이 이름으로 저장
            </button>
          </div>
        </Modal>
      )}

      {promptItem && (
        <Modal
          title={`${promptItem.name}${josa(promptItem.name, '을/를')} 열까요?`}
          icon="shop"
          onClose={() => setUnlockPromptId(null)}
          className="unlock-card"
          testId="unlock-prompt"
        >
          <div className="unlock-preview">
            <img src={thumbFor(promptItem)} alt="" />
          </div>
          <p className="modal-text">{promptItem.description}.</p>
          <p className="modal-text soft">한 번 열면 이 마을 어디에든 마음껏 놓을 수 있어요!</p>
          <div className="unlock-price-row">
            <span className="pill coin-pill">
              <Icon name="coin" size={14} />
              <span className="pill-val">{promptItem.cost}코인</span>
            </span>
            <span className={`unlock-after ${coinsAfter < 0 ? 'short' : ''}`}>
              {coinsAfter >= 0 ? `열면 ${coinsAfter}코인이 남아요` : `${-coinsAfter}코인이 더 필요해요`}
            </span>
          </div>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setUnlockPromptId(null)} data-testid="unlock-cancel">
              다음에
            </button>
            <button
              className="btn btn-wood"
              onClick={() => void doUnlock()}
              disabled={coinsAfter < 0}
              data-testid="unlock-confirm"
            >
              <Icon name="coin" size={15} /> 열기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
