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
