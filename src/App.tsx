import { useGame } from './store/gameStore';
import TitleScreen from './screens/TitleScreen';
import CreateVillageScreen from './screens/CreateVillageScreen';
import CreateResidentScreen from './screens/CreateResidentScreen';
import VillageScreen from './screens/VillageScreen';
import InteriorScreen from './screens/InteriorScreen';
import BakerScreen from './screens/BakerScreen';
import FloristScreen from './screens/FloristScreen';
import VetScreen from './screens/VetScreen';
import FashionScreen from './screens/FashionScreen';
import ArtistScreen from './screens/ArtistScreen';
import FarmerScreen from './screens/FarmerScreen';
import ComposerScreen from './screens/ComposerScreen';
import AlbumScreen from './screens/AlbumScreen';
import ShopModal from './components/ShopModal';
import BuildShopModal from './components/BuildShopModal';
import SettingsModal from './components/SettingsModal';
import { TodayModal, HelpModal, ToastLayer, RotateOverlay } from './components/Modals';
import { NewsBoardModal, EventCelebration, GrowthCelebration } from './components/NewsBoardModal';
import UpdateBanner from './components/UpdateBanner';
import SaveStatus from './components/SaveStatus';
import { Icon } from './components/Icon';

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

export default function App() {
  const booted = useGame((s) => s.booted);
  const screen = useGame((s) => s.screen);
  const modal = useGame((s) => s.modal);
  const baker = useGame((s) => s.baker);
  const data = useGame((s) => s.data);

  const needsData = screen === 'village' || screen === 'interior' || screen === 'baker' || screen === 'florist' || screen === 'vet' || screen === 'fashion' || screen === 'artist' || screen === 'farmer' || screen === 'composer' || screen === 'album';
  const effectiveScreen = needsData && !data ? 'title' : screen;

  return (
    <div className="app-root">
      {!booted ? (
        <Splash />
      ) : (
        <>
          {effectiveScreen === 'title' && <TitleScreen />}
          {effectiveScreen === 'create-village' && <CreateVillageScreen />}
          {effectiveScreen === 'create-resident' && <CreateResidentScreen />}
          {effectiveScreen === 'village' && <VillageScreen />}
          {effectiveScreen === 'interior' && <InteriorScreen />}
          {effectiveScreen === 'baker' && baker && (
            <BakerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'florist' && baker && (
            <FloristScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'vet' && baker && (
            <VetScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'fashion' && baker && (
            <FashionScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'artist' && baker && (
            <ArtistScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'farmer' && baker && (
            <FarmerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
          )}
          {effectiveScreen === 'composer' && baker && (
            <ComposerScreen key={`${baker.mode}-${baker.missionId ?? 'free'}-${baker.seedWorkId ?? ''}`} />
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
