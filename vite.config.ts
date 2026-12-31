import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PRECACHE_GLOBS, RUNTIME_CACHE_RULES, RUNTIME_CACHE_PREFIXES } from './src/pwa/assetPolicy';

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

// 직업별 런타임 캐시 이름 — 빌드(짧은 해시)마다 새 이름을 쓴다.
// public/assets 이미지는 파일 이름에 내용 해시가 없어 같은 URL 로 내용이 바뀔 수 있으므로,
// 새 빌드에서는 새 캐시에 다시 받고 옛 빌드 캐시는 서비스워커 activate 에서 지운다(sw-custom.js).
const runtimeJobCacheName = `${RUNTIME_CACHE_PREFIXES[0]}${gitShort}`;
const runtimeCharCacheName = `${RUNTIME_CACHE_PREFIXES[1]}${gitShort}`;

/**
 * public/sw-custom.js 의 __MY_TOWN_BUILD__ 자리표시자를 빌드의 git 짧은 해시로 바꾼다.
 * 서비스워커가 자기 빌드의 런타임 캐시 이름을 알고 옛 빌드 캐시만 지울 수 있게 한다.
 */
function injectSwBuildToken(): Plugin {
  return {
    name: 'my-town:inject-sw-build-token',
    enforce: 'post',
    closeBundle() {
      const file = new URL('./dist/sw-custom.js', import.meta.url);
      if (!existsSync(file)) return;
      const src = readFileSync(file, 'utf-8');
      if (!src.includes('__MY_TOWN_BUILD__')) return;
      writeFileSync(file, src.replaceAll('__MY_TOWN_BUILD__', gitShort));
    },
  };
}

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
      // 핵심 에셋(폰트·아이콘·SVG)은 아래 globPatterns 가 한 번만 담는다 —
      // includeAssets/manifest 아이콘을 따로 넣으면 같은 파일이 프리캐시 목록에 두 번 들어간다.
      includeAssets: [],
      includeManifestIcons: false,
      manifest: {
        name: '작은 마을',
        short_name: '작은 마을',
        description: '상상하고, 만들고, 나만의 세상을 완성해! 빵집·꽃집·동물병원부터 호텔까지 10개 가게를 만들고 꾸미는 힐링 창작 마을 게임',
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
        // (1) 설치 시 즉시 받는 핵심 프리캐시 — 앱 셸·타이틀/마을 배경·건물 외관·마을 성장 풍경·공용 가구·
        //     기본 방 셸·주인공/크루 기본 캐릭터(소품·표정 + 기본 조합)·마을 앞마당 동물.
        //     직업 미니게임·실내 전용 에셋(assets/<job>* · img/stage-* · room/room-<job>.jpg ·
        //     기본이 아닌 인형 조합 char-v032/char-*)은 아래 globPatterns 에 들어오지 않는다.
        globPatterns: PRECACHE_GLOBS,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // (2) 직업별 런타임 캐시 — 그 직업(가게 실내·미니게임)에 들어갈 때 처음 받아 CacheFirst 로 두고,
        //     이후 오프라인에서도 캐시에서 바로 연다. 규칙 정규식은 src/pwa/assetPolicy.ts 에서 온다
        //     (새 직업 폴더 assets/<job>*/ · img/stage-<job>.jpg · room/room-<job>.jpg 가 자동으로 걸린다).
        runtimeCaching: RUNTIME_CACHE_RULES.map((rule) => ({
          urlPattern: rule.pattern,
          handler: 'CacheFirst' as const,
          options: {
            cacheName: rule.id === 'char-combo' ? runtimeCharCacheName : runtimeJobCacheName,
            cacheableResponse: { statuses: [0, 200] },
          },
        })),
        // 새 버전 서비스워커는 waiting 상태로 기다리고, 앱이 안전 화면(타이틀·마을)일 때만
        // SKIP_WAITING 메시지(public/sw-custom.js)를 받아 교체한다 — 제작 중 교체 방지
        skipWaiting: false,
        clientsClaim: true,
        importScripts: ['sw-custom.js'],
      },
    }),
    injectSwBuildToken(),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800,
  },
});
