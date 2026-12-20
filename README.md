# 나만의 마을 — 1단계 프로토타입 (v0.2 · 리디자인 v2: 공간·비율·드레싱룸)

> 상상하고, 만들고, 나만의 세상을 완성해! — 초등 저학년 창의력 놀이 게임 『나만의 마을』 1.0 개발 **1단계** 결과물
>
> TypeScript + React + Vite + PixiJS 8 + Zustand + Dexie.js(IndexedDB) + Web Audio API + PWA. 서버·원격 DB 없이 기기에서만 동작합니다.

---

## 🆕 리디자인 v2 (2026-12-20) — 사용자 확정 5가지 개편

| # | 개편 | 핵심 내용 |
| --- | --- | --- |
| 1 | **마을 화면** | 지형을 **2400×1600** 넓은 초원 디오라마 월드로 새 제작(가장자리 크림 여백 없음). 10개 구역 마스터 배치도(빈 부지 9곳 간격 370px 이상). 첫 진입은 **줌인 포커스 뷰**(베이커리+광장+다리+인근 부지 3~4곳), 드래그/핀치/휠로 둘러보고 우측 하단 **`전체 보기`** 로 줌아웃. 베이커리 0.5·부지 0.52 비율 통일, 주민 키는 문 높이에 맞춰 129 논리 px. **빈 부지 이름표는 기본 숨김(눌렀을 때만 표시)**, NPC/주민 **말풍선은 한 번에 1개만** 표시 |
| 2 | **캐릭터 꾸미기** | 회원가입식 나열 → **드레싱 룸**: 왼쪽 전용 무대(랜덤 버튼은 무대 구석의 작은 아이콘 버튼으로 이동) + 오른쪽 **`얼굴`(피부색·머리색) / `헤어`(5종) / `의상`(4종+옷 색)** 탭. 헤어·의상은 실제 인형에서 크롭한 **그림 썸네일 카드**로 선택, 이름은 상단 컴팩트 바 |
| 3 | **빵집 내부** | 무거운 천장 보·벽 선반 제거, 벽을 낮추고 헤링본 바닥을 넓힌 **깨끗한 2:1 아이소메트릭 빈 방 셸(1005×655)** 새 제작(바닥 마름모를 원근 보정해 정확한 2:1로 맞춤). 가구 33종을 **정확한 2:1 아이소메트릭 뷰**로 재생성, 벽 장식은 벽면 기울기로 스큐. 모든 가구에 **2:1 접지 그림자** + 정확한 Y-sort. 배치/드래그 중 바닥 칸에 **초록(가능)/빨간(가구 있음)** 격자 하이라이트, 도크 썸네일 확대 |
| 4 | **제빵 미니게임** | 쿠키 4모양 베이스·크림·토핑 6종을 **매트 클레이/장난감 질감의 소프트 3D 미니어처 음식**으로 재생성. 크림은 채도를 낮춘 **파스텔 톤**(분홍 `#F3CBD4` 등)으로 전체 재칠, 토핑은 모두 클레이 색으로 통일 |
| 5 | **타이틀 화면** | 슬롯 카드 전체 노출 폐지 → **마을 전경(`img/title-bg.jpg`) 배경** 위 로고와 **`시작하기` / `이어하기`** 버튼만 강조. 버튼을 누르면 **저장 슬롯 3개 선택 모달**(새 마을 시작·이어하기·삭제·백업 안내)이 열림. 설정·도움말 유지 |

- 새 raw 에셋: `village-bg-wide` · `title-bg` · `room-shell-empty` · `iso-sheet-1..8/rugs` · `baker2-*` → `scripts/gen_assets_v2.py` → `scripts/process_assets.py`
- 검증 흐름·스크린샷: `scripts/screenshots.mjs` (타이틀 → `01b-slots` → 드레싱 룸 탭 → 줌인 마을/부지 선택/전체 보기 → 넓은 빵집 내부·격자 하이라이트 → 파스텔 제빵)

---

## ▶ 실행 방법

```bash
npm install          # (이미 설치됨)
npm run dev          # 개발 서버
npm run build        # tsc --noEmit && vite build (dist/)
npm run preview      # 빌드 결과 미리보기
npm run typecheck    # tsc --noEmit
npm test             # 단위 테스트 (vitest, 40개)
npm run shots        # 빌드 후 Playwright 검증 + 스크린샷 (screenshots/)
npm run assets       # (선택) asset-src/raw → public/assets 최적화 파이프라인
npm run assets:gen   # (선택) `images` 명령으로 소프트 3D 원본 에셋 재생성
```

- 검증 스크립트 환경 변수: `CHROME_PATH`(기본 `/workspace/tmp-browser/chromium`), `ONLY=mobile,tablet,desktop`(일부 기기만), `PORT`(기본 4327), `LD_LIBRARY_PATH`(chromium 번들 라이브러리), `TMPDIR`(큰 디스크 경로 — /tmp tmpfs 128MB 초과 방지).
- 결과는 `screenshots/report.json`과 각 기기 폴더의 PNG로 저장됩니다.

---

## 🎨 아트·UI 리디자인 v1 (2026-12-20, v2의 기반)

확정된 목표 시안 4종(마을 전경 · 주민 캐릭터 · 빵집 내부 · 제빵 UI)에 맞춰 2D 도형·파스텔 이모지 UI를 **소프트 3D 미니어처 디오라마 + 차분한 크림·세이지 UI**로 전면 교체했습니다.

### 색 팔레트 (CSS 변수 · UI 전역)
| 역할 | 색 |
| --- | --- |
| 배경/카드 | `#FAF5EA` · `#FFFDF8` |
| 활성/강조 | `#A8BCA1` (세이지) |
| 우드/보조 | `#D6B99B` |
| 메인 액션 | `#E8B6B5` (로즈) |
| 정보 | `#7598B2` |
| 텍스트/아이콘 | `#554B45` |

- UI 이모지 **0개**: 모든 아이콘을 `src/components/Icon.tsx`의 통일된 얇은 선형 SVG(24px, stroke 1.6, `currentColor`)로 교체.
- 두꺼운 3D 베벨 버튼·과한 그림자 제거 → 납작한 카드·1px 테두리·넓은 여백의 코지 UI.

### 실제 소프트 3D 에셋 파이프라인 (`scripts/gen_assets.py` → `scripts/process_assets.py`)
- `images` 명령으로 일관된 스타일의 원본 생성 → `asset-src/raw/` (71장)
  - 마을 디오라마 배경(곡선 돌길·시냇물·나무 다리·울타리·꽃밭), 미니어처 빵집, 빈 부지 표지판
  - 아이소메트릭 방 셸(벽 높이·아치 창문·헤링본 원목 바닥) + 가구·소품 33종(2×2 시트 분할)
  - 주민 인형 20종(머리 5 × 옷 4) — 피부 4 · 머리색 6 · 옷 색 6은 브라우저에서 픽셀 HSL 재칠
  - 제빵 무대: 나무 작업대, 세라믹 접시, 쿠키 4모양(반죽 4색·굽기 3단계 재칠), 휘핑크림(5색), 토핑 6종
- Python/PIL: 플러드필 배경·그림자 제거, 크롭·리사이즈·최적화 → `public/assets/` (PNG/JPG, 약 6.9MB)
- 앱 시작 시 `src/assets.ts`가 6개씩 나눠 미리 로드 → PixiJS 텍스처·Canvas 합성에 동기 사용.

### 화면별 변경
| 화면 | 내용 |
| --- | --- |
| 타이틀 | 마을 디오라마 배경 위 크림 슬롯 카드 3개, 3D 마스코트, 선형 아이콘 버튼, 새 PWA 아이콘·파비콘 |
| 마을 | 방사형 메뉴 폐기 → 디오라마 섬 위 곡선 돌길·시냇물·나무 다리 배경, 9개 부지 표지판 + 달콤 베이커리 스프라이트(안내 링), 3D 주민(미나·토토·내 주민). **왼쪽을 볼 때 이름표까지 좌우 반전되던 버그 수정**(몸통만 반전, 이름표 분리) |
| 빵집 내부 | 아이소메트릭 방 셸 + 9×5 격자를 마름모 아이소메트릭 좌표로 매핑(드래그·스냅·회전·선택·해금 유지). 벽지 4·바닥 4 테마는 벽·바닥 폴리곤에 패턴 덧칠. 가구 33종 소프트 3D 스프라이트 |
| 제빵사 | 나무 작업대 위 세라믹 접시 + 질감 있는 쿠키·크림·딸기/블루베리/초코/생일초 등 토핑 에셋, 결과·앨범 작품 미리보기도 같은 에셋으로 합성 |
| 앨범·상점·오늘·설정·모달 | 크림 카드 + 선형 아이콘으로 전면 재작성, 모든 기능·검증 훅 유지 |

### 유지한 것
- `src/domain/`, `src/db/`, `src/store/`(토스트 문구 제외), `src/audio/`의 검증된 게임 로직과 단위 테스트 40/40
- 모든 `data-testid`, PixiJS 검증 API(`__MT_VILLAGE__`, `__MT_INTERIOR__`, `__MT_BAKER__`, `__MT_BAKER_STAGE__`, `__MY_TOWN__`, `__MY_TOWN_AUDIO__`)
- 2026-12-20 **테스트 배포 완료** — GitHub [`bope28s/my-town`](https://github.com/bope28s/my-town) · Vercel 라이브 <https://my-town-roan.vercel.app> (`jake82.com` 메인 목록 페이지에는 아직 연결하지 않음)

---

## 🎮 1단계에서 실제로 동작하는 것

| 흐름 | 내용 |
| --- | --- |
| 타이틀 | 로고·3D 마스코트, **저장 슬롯 3개**(빈 슬롯 / 이어하기 / 삭제 확인), 설정·백업, 도움말 |
| 마을 만들기 | 마을 이름(입력·5개 추천·랜덤), 첫 직업 4장(제빵사만 플레이 가능, 나머지는 다정한 안내 토스트) |
| 주민 만들기 | 이름(입력·추천·랜덤), 피부색 4 · 머리색 6 · 머리 모양 5 · 옷 모양 4 · 옷 색 6 — 3D 인형 실시간 미리보기 |
| 마을 지도 (PixiJS) | 디오라마 마을 배경 + 10개 부지(빈터 표지판) + 달콤 베이커리, **안내 NPC 2명**(미나·토토)이 광장과 돌길·나무 다리를 걸으며 말풍선 표시, 내 주민 말풍선, 드래그 팬 · 버튼/핀치/휠 확대 · 전체 보기, 부지 탭 시 "곧 열려요" 안내 |
| 건물 내부 꾸미기 | 아이소메트릭 9×5 방, 벽지 4·바닥 4 테마, 기본 가구 12개. 오른쪽 도크에서 가구 끌어다 놓기(칸 스냅·충돌/방 밖/미해금 안내), 누른 뒤 방을 눌러 놓기, 놓인 가구 끌어 옮기기, 선택 → 회전·치우기, 되돌리기/다시, 기본 배치 복원, 잠긴 가구 해금 프롬프트(코인 차감) |
| 제빵사 첫 주문 | 미나의 **「분홍 크림 딸기 쿠키」** — 꼭 필요한 조건은 딱 2가지(분홍 크림 + 딸기 토핑), 나머지는 "나머지는 마음대로!". ① 반죽 → ② 오븐 타이밍 → ③ 꾸미기(크림 파이핑 애니메이션, 토핑 끌어다 놓기/눌러서 놓기/눌러서 빼기) → ④ 결과 모달 |
| 보상·레벨 | 주문 완료 +35코인·+20XP, Lv.1~5 임계값 60/160/300/480, 레벨업 배너, 중복 보상 차단 |
| 작품 앨범 | 저장한 작품 카드 그리드, 크게 보기, 이름 바꾸기, 삭제(확인), **이 작품으로 다시 꾸미기**(모양·크림·토핑 불러오기 → 새 작품 저장, 원본 보존, 첫 저장 +5XP) |
| 상점 | 해금형 가구 26종 필터, 코인으로 열기 |
| 오늘의 마을 | 지금 받은 주문 / 다음 주문과 조건, 마을 현황, 팁 |
| 설정·백업 | 배경음·효과음 볼륨, 전체 음소거, 움직임 줄이기, **JSON 백업 내보내기/불러오기**, 슬롯 삭제 |
| 세로 화면 | 가로 회전 안내 오버레이 |
| PWA | 매니페스트(가로 고정·테마 `#A8BCA1`)·서비스워커·오프라인 캐시(에셋 포함) — Vercel 라이브에서 동작 |

### 🔊 사운드 (Web Audio API 합성 — 외부 음원 파일 없음)
- **효과음**: `tap`, `select`, `snap`, `place`, `remove`, `softError`, `coin`, `unlock`, `ovenStart`, `ovenDone`, `pop`, `cream`, `fanfare`, `levelUp`, `whoosh`, `page`
- **배경음**: 타이틀·마을·내부·제빵사 화면별 음악상자풍 멜로디 루프
- 검증용: `window.__MY_TOWN_AUDIO__.getState()`

### 🧒 초등 저학년 창의성 우선 원칙
- 모든 안내·주문 문구는 짧고 따뜻한 말투 + **색 + 아이콘 + 그림 단서**
- 주문 조건은 **1~2개만**, 모양·반죽색·굽기·토핑·이름은 자유
- 시간 압박·실패 벌점 없음(오븐도 어떤 결과든 칭찬 문구)
- 완성 작품은 앨범에서 다시 보고, 이름을 바꾸고, 꺼내서 이어서 꾸밀 수 있음

---

## 🗂 프로젝트 구조

```
work/my-town/
├─ index.html · package.json · tsconfig.json · vite.config.ts · vitest.config.ts
├─ asset-src/raw/                 # `images`로 생성한 원본 소프트 3D 이미지 (v2: wide bg·title·room-empty·iso-sheet·baker2 포함, 번들 제외)
├─ public/
│  ├─ favicon.svg · pwa-192.png · pwa-512.png · apple-touch-icon.png
│  ├─ assets/                     # 최적화된 게임 에셋
│  │   ├─ img/ village-bg.jpg(2400×1600) · title-bg.jpg · bakery.png · plot.png
│  │   ├─ room/room-shell.jpg (1005×655 · 2:1 바닥 보정)
│  │   ├─ furniture/ *.png (33종 · 통일된 2:1 아이소메트릭)
│  │   ├─ char/char-{머리5}-{옷4}.png (20종)
│  │   └─ baker/ bench-bg.jpg · plate.png · cookie/star/heart/toast.png · cream.png · topping-*.png (매트 클레이)
│  └─ fonts/ Jua(363KB) · GowunDodum(391KB) + OFL 라이선스
├─ scripts/
│  ├─ gen_assets_v2.py            # v2 원본 생성 (scenery / furniture(iso-sheet) / baker(baker2))
│  ├─ gen_assets.py               # (v1) 원본 생성 스크립트
│  ├─ process_assets.py           # 배경 제거·방 원근 보정·시트 분할·크롭·리사이즈 → public/assets
│  ├─ screenshots.mjs             # 실제 플레이 루프 Playwright 검증 + 스크린샷(로컬)
│  └─ live-check.mjs              # 라이브 Vercel URL 검증(타이틀→슬롯→마을→빵집→제빵 · 오류 0)
├─ tests/ domain.test.ts(26) · db.test.ts(7) · baker.test.ts(7)
└─ src/
   ├─ assets.ts                   # 에셋 사전 로더(6개씩 분할 로딩)
   ├─ domain/types.ts · logic.ts
   ├─ data/ jobs.ts · catalog.ts · baker.ts · npc.ts
   ├─ db/ db.ts · repository.ts
   ├─ store/gameStore.ts
   ├─ audio/sound.ts
   ├─ render/ resident.ts(3D 인형 재칠) · village.ts(빵집·부지·말풍선) · items.ts(가구·테마) · pastry.ts(쿠키·크림·토핑) · canvas.ts
   ├─ pixi/ kit.ts · VillageScene.tsx · InteriorScene.tsx · BakerStage.tsx
   ├─ screens/ TitleScreen · CreateVillageScreen · CreateResidentScreen · VillageScreen · InteriorScreen · BakerScreen · AlbumScreen
   ├─ components/ common.tsx · Icon.tsx(선형 SVG 아이콘 60여 종) · Modals.tsx · ShopModal.tsx · SettingsModal.tsx
   ├─ App.tsx · main.tsx · styles.css
```

### 데이터·보상 무결성 요약 (기존 검증 로직 유지)
- `applyMissionCompletion`: 미션 존재·열림·이미 완료·조건 충족·작품 200개 한도 검사 후에만 보상 반영, 중복/재시도 거부
- `unlockItem`: 코인 부족 시 차감 없음, 이미 열림·미판매 구분
- 백업: 2MB·깊이·위험 키·스키마·모든 참조·조건 타당성 검증 후 대상 슬롯에만 재ID 매핑 덮어쓰기

---

## ✅ 1단계 리디자인 v2 검증 결과 (2026-12-20)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **3 파일 · 40 테스트 전부 통과** (`domain` 26 · `db` 7 · `baker` 7 — 도메인/DB/제빵 로직 무변경) |
| `npm run build` | 성공 — PWA precache 97개 · 에셋 약 7.4MB |
| Playwright 모바일 가로 844×390 (터치·dpr2) | **108/108 통과** · console error 0 · page error 0 |
| Playwright 태블릿 1024×768 (터치·dpr2) | **107/107 통과** · console error 0 · page error 0 |
| Playwright 데스크톱 1280×800 (마우스·휠) | **108/108 통과** · console error 0 · page error 0 |
| 세로 390×844 회전 안내 | 표시 확인 (`screenshots/portrait-rotate.png`) |
| v2 신규 검증 | 타이틀→슬롯 모달·드레싱 룸 탭/그림 썸네일·줌인 포커스/드래그 스크롤/전체 보기·베이커리 지붕 미절단·부지 이름표 선택 표시·말풍선 동시 1개·격자 초록/빨간 하이라이트·테마 이어하기 유지 |

### 📸 스크린샷 (`work/my-town/screenshots/`)
- `mobile/` (844×390 @2x) · `tablet/` (1024×768 @2x) · `desktop/` (1280×800)
  - 핵심: `01-title.png` · `01b-slots.png` · `03-create-resident.png` · `03b-create-resident-outfit.png` · `04-village.png` · `04b-village-plot-selected.png` · `04c-village-whole.png` · `05-interior.png` · `05b-interior-placing-guide.png` · `06-interior-edit.png` · `11-baker-decorated.png` · `19-title-with-slot.png` · `19b-slots-filled.png` · `20-interior-after-reload.png`
  - 추가: 생성·해금·제빵 단계·앨범 상세·상점·오늘·설정·백업 등 30여 종 + `report.json`
- `portrait-rotate.png` (세로 화면 안내)

---

## 🚀 테스트 배포 (2026-12-20)
- **GitHub**: <https://github.com/bope28s/my-town> (public, `main` 브랜치, 최초 커밋 `b6ac470`). 소스·`public/`·`scripts/`·`tests/`·설정만 커밋하며 `node_modules/`·`dist/`·`asset-src/`·`screenshots/`·`tmp-*`는 `.gitignore`로 제외.
- **Vercel**: 프로젝트 `my-town` (팀 `bope28s-projects` · Hobby · Vite 프리셋 자동 감지 · `main` 푸시 시 자동 배포).
  - 라이브 URL: **<https://my-town-roan.vercel.app>** (Vercel 프로젝트 `my-town`의 Production 도메인. 프로젝트 별칭 `my-town-bope28s-projects.vercel.app`도 동일하게 동작. `my-town.vercel.app`은 타 계정이 사용 중이다)
  - Deployment Protection(Vercel Authentication) 해제 — 공개 접근 가능. `vercel.json`으로 `index.html`·`sw.js`·`workbox-*.js`·`manifest.webmanifest`는 `no-cache`.
  - `jake82.com` 메인 목록(`domain_main`)에는 아직 연결하지 않음(테스트 배포).
- **라이브 검증**: `node scripts/live-check.mjs` (모바일 844×390·데스크톱 1280×800) — 타이틀 → 슬롯 모달 → 마을 만들기 → 주민 만들기 → 마을 → 빵집 내부 → 제빵(오븐 단계까지) **17/17 통과 × 2기기**, 콘솔 에러 0 · 페이지 에러 0 · 네트워크 실패 0. 라이브 번들 `assets/index-Ba2NegRR.js` · `assets/index-DKigGMWV.css`가 로컬 빌드와 SHA-256 일치. 스크린샷은 `screenshots/live/{mobile,desktop}/`(01-title.png · 01b-slots.png · 04-village.png · 05-interior.png · 08-baker-dough.png · 09-baker-oven.png, gitignored).

## 📌 범위와 다음 단계 메모
- **이번 단계에서 하지 않은 것**: `jake82.com` 메인 목록 연결(테스트 배포라 보류), 원격 DB, 나머지 9개 직업 플레이 루프, 주민 외모 재편집 화면
- 다음 단계 후보: ① `jake82.com` `Kids Game` 카테고리에 『나만의 마을』 카드 연결 ② 플로리스트·수의사·패션디자이너 오더 ③ 부지 해금·마을 티어 진행 ④ 작업대에서 주민 외모/이름 수정
- 게임 이름 **『나만의 마을』** 은 잠정명입니다.
- 폰트: Jua(OFL) · Gowun Dodum(OFL) — `public/fonts/`에 라이선스 포함
