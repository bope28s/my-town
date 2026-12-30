// 나만의 마을 — 서비스워커 교체 제어 + 직업별 런타임 캐시 정리
// skipWaiting:false 로 생성된 새 서비스워커는 waiting 상태로 기다린다.
// 앱(autoUpdate.ts)이 제작·편집 중이 아닌 안전 화면(타이틀·마을)일 때만 이 메시지를 보낸다.
self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 빌드 토큰 — vite.config.ts(injectSwBuildToken)가 빌드의 git 짧은 해시로 바꿔 끼운다.
// (vite.config.ts 의 런타임 캐시 이름 my-town-job-<빌드> · my-town-char-<빌드> 와 같은 값)
var MY_TOWN_BUILD = '__MY_TOWN_BUILD__';
var MY_TOWN_RUNTIME_CACHE_PREFIXES = ['my-town-job-', 'my-town-char-'];

// 새 빌드의 서비스워커가 활성화되면 옛 빌드가 쓰던 직업별 런타임 캐시를 지운다.
// public/assets 의 직업·캐릭터 이미지는 파일 이름에 내용 해시가 없어 같은 URL 로 내용이 바뀔 수 있으므로,
// 빌드마다 새 이름의 캐시에 다시 받는다. (핵심 프리캐시는 Workbox 가 revision 으로 판별한다)
self.addEventListener('activate', (event) => {
  if (!MY_TOWN_BUILD || MY_TOWN_BUILD.charAt(0) === '_') return; // 개발용 원본(빌드 토큰 치환 전)
  var keep = {};
  MY_TOWN_RUNTIME_CACHE_PREFIXES.forEach(function (prefix) {
    keep[prefix + MY_TOWN_BUILD] = true;
  });
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names.map(function (name) {
          var ours = MY_TOWN_RUNTIME_CACHE_PREFIXES.some(function (prefix) {
            return name.indexOf(prefix) === 0;
          });
          if (ours && !keep[name]) return caches.delete(name);
          return undefined;
        }),
      );
    }),
  );
});
