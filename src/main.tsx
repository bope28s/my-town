import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { installAudioUnlock } from './audio/sound';
import { installDebugHandle, useGame } from './store/gameStore';
import { preloadAssets } from './assets';
import { registerSW } from 'virtual:pwa-register';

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
  // 소프트 3D 에셋(마을·방·가구·주민·제빵)을 먼저 모두 불러온다
  await Promise.all([preloadAssets(), waitFonts()]);
  installAudioUnlock();
  installDebugHandle();
  if (import.meta.env.PROD) {
    try {
      registerSW({ immediate: false });
    } catch {
      /* PWA 등록은 실패해도 게임은 동작 */
    }
  }
  const el = document.getElementById('root');
  if (!el) return;
  createRoot(el).render(<App />);
  await useGame.getState().boot();
}

void start();
