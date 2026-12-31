import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { sound } from './audio/sound';
import { useGame } from './store/gameStore';
import TitleScreen from './screens/TitleScreen';
import CreateVillageScreen from './screens/CreateVillageScreen';
import CreateResidentScreen from './screens/CreateResidentScreen';
import VillageScreen from './screens/VillageScreen';
import InteriorScreen from './screens/InteriorScreen';
import AlbumScreen from './screens/AlbumScreen';
import ShopModal from './components/ShopModal';
import BuildShopModal from './components/BuildShopModal';
import SettingsModal from './components/SettingsModal';
import { TodayModal, HelpModal, ToastLayer, RotateOverlay } from './components/Modals';
import { NewsBoardModal, EventCelebration, GrowthCelebration } from './components/NewsBoardModal';
import UpdateBanner from './components/UpdateBanner';
import SaveStatus from './components/SaveStatus';
import { Icon } from './components/Icon';
import { ensureAssets, hasAllAssets, jobAssetPaths, missingAssets, residentComboPathsFor, FASHION_SHARED_ASSET_PATHS } from './assets';
import ScreenErrorBoundary from './components/ScreenErrorBoundary';
import { roomShellPath } from './data/catalog';
import { plazaDisplayWorksOf, wornWorkOf } from './domain/villageEvents';
import { GUEST_POOL } from './data/guests';
import type { GameData, JobId } from './domain/types';

// 직업 미니게임 화면 7종은 별도 청크로 나눠(React.lazy) 필요한 직업에 들어갈 때 받는다.
// (각 청크는 핵심 프리캐시에 들어가 오프라인에서도 바로 열린다)
const BakerScreen = lazy(() => import('./screens/BakerScreen'));
const FloristScreen = lazy(() => import('./screens/FloristScreen'));
const VetScreen = lazy(() => import('./screens/VetScreen'));
const FashionScreen = lazy(() => import('./screens/FashionScreen'));
const ArtistScreen = lazy(() => import('./screens/ArtistScreen'));
const FarmerScreen = lazy(() => import('./screens/FarmerScreen'));
const ComposerScreen = lazy(() => import('./screens/ComposerScreen'));
const StargazerScreen = lazy(() => import('./screens/StargazerScreen'));
const TeacherScreen = lazy(() => import('./screens/TeacherScreen'));
const HotelierScreen = lazy(() => import('./screens/HotelierScreen'));

function Splash() {
  return (
    <div className="screen splash-screen" data-testid="splash">
      <div className="splash-mark" aria-hidden="true">
        <Icon name="home" size={40} strokeWidth={1.3} />
      </div>
      <div className="splash-logo">나만의 마을</div>
      <p className="splash-text">
        <Icon name="sprout" size={16} /> 마을을 준비하는 중이에요...
      </p>
    </div>
  );
}

/** 직업 에셋·청크를 준비하는 동안 잠깐 보여 주는 화면 (빈 화면 방지) */
function AssetPrepSplash() {
  return (
    <div className="screen splash-screen" data-testid="asset-loading" role="status" aria-live="polite">
      <div className="splash-mark" aria-hidden="true">
        <Icon name="home" size={40} strokeWidth={1.3} />
      </div>
      <div className="splash-logo">나만의 마을</div>
      <p className="splash-text">
        <Icon name="sprout" size={16} /> 준비하는 중이에요...
      </p>
    </div>
  );
}

/**
 * 화면에 들어가기 전에 그 화면이 그릴 에셋(지연 로딩분)과 청크가 준비되도록 기다린다.
 *  - 이미 메모리에 다 있으면(핵심 프리캐시·기존 로드분) 기다리지 않고 바로 그린다.
 *  - 오프라인처럼 에셋·청크를 받지 못하면 빈 화면·깨진 그림 대신 친절한 안내와
 *    [다시 시도]·[마을로 돌아가기] 버튼을 보여 준다(오프라인에서는 처음 여는 가게를 불러올 수 없어요).
 */
function ScreenAssetsGate({
  planKey,
  paths,
  chunk,
  children,
}: {
  planKey: string;
  paths: string[];
  chunk?: () => Promise<unknown>;
  children: ReactNode;
}) {
  const goVillage = useGame((s) => s.goVillage);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>(() => (hasAllAssets(paths) ? 'ready' : 'loading'));
  const [attempt, setAttempt] = useState(0);
  const [offline, setOffline] = useState<boolean>(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    if (hasAllAssets(paths)) {
      setPhase('ready');
      return;
    }
    let alive = true;
    setPhase('loading');
    void (async () => {
      let failed = false;
      try {
        await ensureAssets(paths);
      } catch {
        failed = true;
      }
      // loadOne 은 실패해도 resolve 하므로, 실제로 메모리에 다 올라왔는지 확인한다
      if (missingAssets(paths).length > 0) failed = true;
      if (chunk) {
        try {
          await chunk();
        } catch {
          failed = true;
        }
      }
      if (!alive) return;
      if (failed) {
        setOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
        setPhase('failed');
        return;
      }
      setPhase('ready');
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, attempt]);
  if (phase === 'failed') {
    return (
      <div className="screen gate-fail-screen" data-testid="screen-assets-fail" role="alert">
        <div className="gate-fail-card">
          <span className="gate-fail-ico" aria-hidden="true">
            <Icon name="warn" size={30} />
          </span>
          <h2 className="gate-fail-title" data-testid="screen-assets-fail-title">
            {offline ? '오프라인에서는 처음 여는 가게를 불러올 수 없어요' : '화면을 다시 불러와 주세요'}
          </h2>
          <p className="gate-fail-text">
            {offline
              ? '인터넷에 연결한 뒤 「다시 시도」를 눌러 주세요. 한 번 열어 본 가게는 인터넷 없이도 열려요.'
              : '가게 화면을 준비하지 못했어요. 잠시 뒤 「다시 시도」를 눌러 주세요.'}
            <br />
            만든 작품과 마을은 그대로 안전하게 남아 있어요.
          </p>
          <div className="gate-fail-actions">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="screen-assets-retry"
              onClick={() => {
                soundSafeTap();
                setAttempt((n) => n + 1);
              }}
            >
              <Icon name="refresh" size={15} /> 다시 시도
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="screen-assets-village"
              onClick={() => {
                soundSafeTap();
                goVillage();
              }}
            >
              <Icon name="home" size={15} /> 마을로 돌아가기
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (phase !== 'ready') return <AssetPrepSplash />;
  return <>{children}</>;
}

function soundSafeTap(): void {
  try {
    sound.play('tap');
  } catch {
    /* 소리는 실패해도 동작 */
  }
}

/**
 * 라운드13 — 마을에 놀러 오는 손님 20명의 통짜 인형 조합. 예전에는 손님이 마을에 나타났을 때
 * 그 조합 이미지를 불러오지 않아 이름표만 떠 있고 몸통이 비었다(꽃님이·해피).
 * 마을 게이트가 항상 이 조합까지 함께 준비해 두어, 손님이 새로 나타나도 몸이 바로 보이게 한다.
 */
const GUEST_COMBO_PATHS: string[] = residentComboPathsFor(GUEST_POOL.map((g) => g.appearance));

/** 주민 외형 조합 키 — 주민이 늘거나 꾸미기가 바뀌면 게이트가 다시 준비한다 */
function lookKeyOf(data: GameData | null): string {
  if (!data) return '';
  return data.residents.map((r) => `${r.appearance.hairStyle}-${r.appearance.outfitStyle}`).join(',');
}

/**
 * 주민이 입고 있는 부티크 옷 작품 — 입은 옷을 그리려면 패션 에셋이 필요하다.
 */
function wornJobIds(data: GameData | null): JobId[] {
  if (!data) return [];
  const ids = new Set<JobId>();
  for (const r of data.residents) {
    const w = wornWorkOf(data, r);
    if (w) ids.add(w.jobId);
  }
  return [...ids].sort();
}

/**
 * 마을 화면이 그리는 직업 에셋 — 광장에 전시한 내 작품(최대 3개)과 주민이 입고 있는 부티크 옷 작품.
 * 이 작품들을 그리려면 그 직업의 에셋이 필요하다.
 */
function villageExtraJobIds(data: GameData | null): JobId[] {
  if (!data) return [];
  const ids = new Set<JobId>(wornJobIds(data));
  for (const w of plazaDisplayWorksOf(data)) ids.add(w.jobId);
  return [...ids].sort();
}

/**
 * 실내 진열대에 전시한 작품의 직업 — 진열대에 실제로 걸린 작품을 그릴 때만 그 직업 에셋이 필요하다.
 * (실내에 들어갔다고 그 직업 미니게임 에셋을 전부 받지 않는다 — 미니게임에 들어갈 때 처음 받는다)
 */
function interiorDisplayedJobIds(data: GameData | null, activeJobId: JobId): JobId[] {
  if (!data) return [];
  const b = data.buildings.find((x) => x.jobId === activeJobId);
  if (!b?.displayedWorkIds?.length) return [];
  const ids = new Set<JobId>();
  for (const wid of b.displayedWorkIds) {
    const w = data.works.find((x) => x.id === wid);
    if (w) ids.add(w.jobId);
  }
  return [...ids].sort();
}

export default function App() {
  const booted = useGame((s) => s.booted);
  const screen = useGame((s) => s.screen);
  const modal = useGame((s) => s.modal);
  const baker = useGame((s) => s.baker);
  const activeJobId = useGame((s) => s.activeJobId);
  const data = useGame((s) => s.data);

  const needsData = screen === 'village' || screen === 'interior' || screen === 'baker' || screen === 'florist' || screen === 'vet' || screen === 'fashion' || screen === 'artist' || screen === 'farmer' || screen === 'composer' || screen === 'stargazer' || screen === 'teacher' || screen === 'hotelier' || screen === 'album';
  const effectiveScreen = needsData && !data ? 'title' : screen;

  // 지연 로딩 게이트가 기다릴 경로들 — 주민(주인공·크루·안내 친구) 조합 + 화면에 필요한 직업 에셋
  const lookKey = lookKeyOf(data);
  const residentPaths = data ? residentComboPathsFor(data.residents.map((r) => r.appearance)) : [];
  const villageJobIds = effectiveScreen === 'village' ? villageExtraJobIds(data) : [];
  const villageJobKey = villageJobIds.join(',');
  // 실내도 입고 있는 부티크 옷 작품(주민 스프라이트에 합성)과 진열대에 걸린 작품의 에셋이 필요하다
  const interiorWornJobIds = effectiveScreen === 'interior' ? wornJobIds(data) : [];
  const interiorWornKey = interiorWornJobIds.join(',');
  const interiorDisplayJobIds = effectiveScreen === 'interior' ? interiorDisplayedJobIds(data, activeJobId) : [];
  const interiorDisplayKey = interiorDisplayJobIds.join(',');

  return (
    <div className="app-root">
      {!booted ? (
        <Splash />
      ) : (
        <ScreenErrorBoundary resetKey={effectiveScreen}>
          {effectiveScreen === 'title' && <TitleScreen />}
          {effectiveScreen === 'create-village' && <CreateVillageScreen />}
          {effectiveScreen === 'create-resident' && <CreateResidentScreen />}
          {effectiveScreen === 'village' && (
            <ScreenAssetsGate
              planKey={`village|${lookKey}|${villageJobKey}|guests`}
              paths={[...residentPaths, ...GUEST_COMBO_PATHS, ...villageJobIds.flatMap((j) => jobAssetPaths(j))]}
            >
              <VillageScreen />
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'interior' && (
            <ScreenAssetsGate
              planKey={`interior|${activeJobId}|${lookKey}|${interiorWornKey}|${interiorDisplayKey}`}
              paths={[
                roomShellPath(activeJobId),
                ...interiorDisplayJobIds.flatMap((j) => jobAssetPaths(j)),
                ...interiorWornJobIds.flatMap((j) => jobAssetPaths(j)),
                ...residentPaths,
              ]}
            >
              <InteriorScreen />
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'baker' && baker && (
            <ScreenAssetsGate
              planKey={`baker|${lookKey}`}
              paths={[...jobAssetPaths('baker'), ...residentPaths]}
              chunk={() => import('./screens/BakerScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <BakerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'florist' && baker && (
            <ScreenAssetsGate
              planKey={`florist|${lookKey}`}
              paths={[...jobAssetPaths('florist'), ...residentPaths]}
              chunk={() => import('./screens/FloristScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <FloristScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'vet' && baker && (
            <ScreenAssetsGate
              planKey={`vet|${lookKey}`}
              paths={[...jobAssetPaths('vet'), ...residentPaths]}
              chunk={() => import('./screens/VetScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <VetScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'fashion' && baker && (
            <ScreenAssetsGate
              planKey={`fashion|${lookKey}`}
              paths={[...jobAssetPaths('fashion'), ...FASHION_SHARED_ASSET_PATHS, ...residentPaths]}
              chunk={() => import('./screens/FashionScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <FashionScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'artist' && baker && (
            <ScreenAssetsGate
              planKey={`artist|${lookKey}`}
              paths={[...jobAssetPaths('artist'), ...residentPaths]}
              chunk={() => import('./screens/ArtistScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <ArtistScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'farmer' && baker && (
            <ScreenAssetsGate
              planKey={`farmer|${lookKey}`}
              paths={[...jobAssetPaths('farmer'), ...residentPaths]}
              chunk={() => import('./screens/FarmerScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <FarmerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'composer' && baker && (
            <ScreenAssetsGate
              planKey={`composer|${lookKey}`}
              paths={[...jobAssetPaths('composer'), ...residentPaths]}
              chunk={() => import('./screens/ComposerScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <ComposerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'stargazer' && baker && (
            <ScreenAssetsGate
              planKey={`stargazer|${lookKey}`}
              paths={[...jobAssetPaths('stargazer'), ...residentPaths]}
              chunk={() => import('./screens/StargazerScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <StargazerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'teacher' && baker && (
            <ScreenAssetsGate
              planKey={`teacher|${lookKey}`}
              paths={[...jobAssetPaths('teacher'), ...residentPaths]}
              chunk={() => import('./screens/TeacherScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <TeacherScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'hotelier' && baker && (
            <ScreenAssetsGate
              planKey={`hotelier|${lookKey}`}
              paths={[...jobAssetPaths('hotelier'), ...residentPaths]}
              chunk={() => import('./screens/HotelierScreen')}
            >
              <Suspense fallback={<AssetPrepSplash />}>
                <HotelierScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
              </Suspense>
            </ScreenAssetsGate>
          )}
          {effectiveScreen === 'album' && <AlbumScreen />}
        </ScreenErrorBoundary>
      )}
      <ToastLayer />
      <UpdateBanner />
      <SaveStatus />
      {modal === 'settings' && <SettingsModal />}
      {modal === 'shop' && <ShopModal />}
      {modal === 'today' && <TodayModal />}
      {modal === 'help' && <HelpModal />}
      {modal === 'build' && <BuildShopModal />}
      {modal === 'news' && <NewsBoardModal />}
      <EventCelebration />
      <GrowthCelebration />
      <RotateOverlay />
    </div>
  );
}
