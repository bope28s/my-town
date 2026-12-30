import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// 타이틀 화면 구석의 작은 버전/빌드 표기용 — package.json 버전 + git 짧은 해시(설치된 PWA가 구버전인지 눈으로 확인)
const pkgVersion = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')).version ?? '0.1.0';
  } catch {
    return '0.1.0';
  }
})();
const gitShort = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: new URL('.', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'dev';
  }
})();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkgVersion),
    __APP_BUILD__: JSON.stringify(gitShort),
  },
  plugins: [
    react(),
    VitePWA({
      // 자동 교체(skipWaiting)를 플러그인이 강제하지 않도록 prompt 모드로 두고, 앱이 안전 화면에서 직접 SKIP_WAITING 을 보낸다
      registerType: 'prompt',
      injectRegister: null,
      strategies: 'generateSW',
      devOptions: { enabled: false, type: 'module' },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'fonts/Jua-Regular.woff2', 'fonts/GowunDodum-Regular.woff2'],
      manifest: {
        name: '나만의 마을',
        short_name: '나만의 마을',
        description: '상상하고, 만들고, 나만의 세상을 완성해! 초등 저학년 창의력 놀이 게임',
        lang: 'ko',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'landscape',
        background_color: '#FAF5EA',
        theme_color: '#A8BCA1',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // vite-plugin-pwa 기본값(/^assets\//)은 public/assets/ 아래의 고정 URL 에셋(인형·마스크·
        // 가구 PNG 등)까지 해시 없는 파일로 취급해 precache revision을 null로 둔다. 그러면 파일
        // 내용이 바뀌어도 서비스워커가 새로 받지 않아 설치된 PWA에 옛 이미지가 남는다.
        // 내용 해시(revision)를 생략할 대상은 Vite가 해시를 붙여 내보내는 assets 루트 파일만으로 좁힌다.
        dontCacheBustURLsMatching: /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,ico,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // 새 버전 서비스워커는 waiting 상태로 기다리고, 앱이 안전 화면(타이틀·마을)일 때만
        // SKIP_WAITING 메시지(public/sw-custom.js)를 받아 교체한다 — 제작 중 교체 방지
        skipWaiting: false,
        clientsClaim: true,
        importScripts: ['sw-custom.js'],
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800,
  },
});
