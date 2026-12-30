import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { ensureAssets, hasAllAssets, jobAssetPaths, residentComboPathsFor } from './assets';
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
 *  - 한 번 시도가 끝나면 실패한 파일이 있더라도 화면은 막지 않는다(예전처럼 그린다).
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
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const askedRef = useRef<string | null>(null);
  const ready = hasAllAssets(paths) || settledKey === planKey;
  useEffect(() => {
    if (ready || askedRef.current === planKey) return;
    askedRef.current = planKey;
    let alive = true;
    const work: Array<Promise<unknown>> = [ensureAssets(paths)];
    if (chunk) work.push(chunk());
    void Promise.allSettled(work).then(() => {
      if (alive) setSettledKey(planKey);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, ready]);
  if (!ready) return <AssetPrepSplash />;
  return <>{children}</>;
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
  // 실내도 입고 있는 부티크 옷 작품(주민 스프라이트에 합성)의 에셋이 필요하다
  const interiorWornJobIds = effectiveScreen === 'interior' ? wornJobIds(data) : [];
  const interiorWornKey = interiorWornJobIds.join(',');

  return (
    <div className="app-root">
      {!booted ? (
        <Splash />
      ) : (
        <>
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
              planKey={`interior|${activeJobId}|${lookKey}|${interiorWornKey}`}
              paths={[
                roomShellPath(activeJobId),
                ...jobAssetPaths(activeJobId),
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
              paths={[...jobAssetPaths('fashion'), ...residentPaths]}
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
        </>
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
