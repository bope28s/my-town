import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { installAudioUnlock } from './audio/sound';
import { installDebugHandle, useGame } from './store/gameStore';
import { preloadAssets } from './assets';
import { registerSW } from 'virtual:pwa-register';
import { initPwaAnalytics } from './pwaAnalytics';
import {
  applyPendingUpdate,
  installAutoReloadOnControllerChange,
  isReloadSafeState,
  isUpdatePending,
  scheduleAutoReloadFlagClear,
  watchServiceWorkerUpdates,
} from './pwa/autoUpdate';

async function waitFonts(): Promise<void> {
  try {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    await Promise.race([
      Promise.all([fonts.load('16px Jua'), fonts.load('14px "Gowun Dodum"')]),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    /* 글꼴을 못 불러와도 기본 글꼴로 동작 */
  }
}

async function start(): Promise<void> {
  // 새 서비스워커가 배포되어 페이지를 넘겨받으면(controllerchange) 새 번들을 받도록
  // 딱 한 번 자동 새로고침한다. 등록보다 먼저 리스너를 붙여 첫 설치의 clientsClaim 과
  // 업데이트를 구분하고, immediate: true 로 에셋을 기다리지 않고 바로 등록·업데이트 확인한다.
  if (import.meta.env.PROD) {
    try {
      const canReloadNow = (): boolean => {
        const st = useGame.getState();
        return isReloadSafeState(st.screen, Object.keys(st.activityDrafts).length, { modal: st.modal, editing: st.editing });
      };
      installAutoReloadOnControllerChange({ canReload: canReloadNow });
      // 제작을 마치고 안전한 화면(마을·로비 등)으로 넘어가면 미뤄 둔 새 버전을 자동 적용한다
      useGame.subscribe(() => {
        if (isUpdatePending() && canReloadNow()) applyPendingUpdate();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && isUpdatePending() && canReloadNow()) applyPendingUpdate();
      });
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          watchServiceWorkerUpdates(registration);
        },
      });
    } catch {
      /* PWA 등록은 실패해도 게임은 동작 */
    }
  }

  // 핵심 에셋(타이틀·마을·가구·공용 소품·기본 크루)만 먼저 불러온다 —
  // 직업 미니게임·실내 전용 에셋과 나머지 인형 조합은 그 화면에 들어갈 때 지연 로딩한다.
  await Promise.all([preloadAssets(), waitFonts()]);
  installAudioUnlock();
  installDebugHandle();
  const el = document.getElementById('root');
  if (!el) return;
  createRoot(el).render(<App />);
  await useGame.getState().boot();

  // 자동 새로고침으로 들어온 페이지가 안정적으로 뜬 뒤 가드 플래그를 풀어
  // 다음 배포도 같은 세션에서 자동 반영되게 한다.
  if (import.meta.env.PROD) {
    try {
      scheduleAutoReloadFlagClear();
    } catch {
      /* ignore */
    }
  }
}

// PWA 설치·독립 실행 GA4 추적 (게임 로직과 무관, 실패해도 조용히 넘어감)
initPwaAnalytics();

void start();
