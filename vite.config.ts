import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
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
        // 새 버전 배포 시 기존 서비스워커를 기다리지 않고 즉시 교체·제어한다
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800,
  },
});
