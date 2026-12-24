// 나만의 마을 — 서비스워커 교체 제어
// skipWaiting:false 로 생성된 새 서비스워커는 waiting 상태로 기다린다.
// 앱(autoUpdate.ts)이 제작·편집 중이 아닌 안전 화면(타이틀·마을)일 때만 이 메시지를 보낸다.
self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
