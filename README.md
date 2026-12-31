# 작은 마을 — v1.2 (10개 직업 · 통합 마감 수정)

> 상상하고, 만들고, 나만의 세상을 완성해! — **작은 마을** (만들고 꾸미는 힐링 창작 마을 게임) v1.2 결과물
>
> 빵집·꽃집·동물병원부터 호텔까지 10개 가게를 만들고 꾸미는 힐링 창작 마을 게임. 온 가족이 함께 즐겨요.
>
> TypeScript + React + Vite + PixiJS 8 + Zustand + Dexie.js(IndexedDB) + Web Audio API + PWA. 서버·원격 DB 없이 기기에서만 동작합니다.
>
> 타이틀 화면 아래 배지: `v1.2 · <짧은 커밋 해시>` (package.json version + git short hash).

---

## 🆕 v1.2 (2026-12-31) — 통합 마감 수정

| 영역 | 수정 내용 |
| --- | --- |
| **오프라인 마을 진입** | 캐릭터 캐시가 지워진 오프라인 상태에서도 손님·전시 작품만 임시 실루엣·액자로 보여 주고 마을이 열린다 (필수 에셋은 주민 조합만). 오류 화면에 **타이틀로 돌아가기** 추가 |
| **작품 200개 한도 → 앨범 정리 복귀** | 10개 직업 모두 일반 임시 저장과 앨범 정리 직전 저장이 **같은 직렬화 함수**를 쓰고 `workName`(작품 제목)을 보존. 작곡가 `stickerPos` 누락 수정. 호텔리어는 진열 중인 작품을 지우면 복귀 시 안내 |
| **직업 화면 JS 청크 실패** | 이미지 실패(다시 시도)와 구분 — 청크 실패는 **새로고침해서 다시 열기** + 마을/타이틀 복귀 안내(자동 새로고침 없음) |
| **GA4 안내** | 설정·도움말 모달에 익명 방문·버튼 클릭·앱 설치 통계만 수집하고 개인정보는 수집하지 않으며 모든 데이터는 기기 안에만 저장된다고 안내 |
| **낮은 화면 마감** | 동물병원 조제 빈 플라스크 이름표 겹침 해소 · 교사 2단계 스티커/말풍선 탭 분리 + 현재 컷 동화 본문 한 줄 · 화실 비율 버튼 한 줄 유지 |
| **문구·소소한 마감** | 자유 창작 결과창 「자유 창작 — 자유 창작」 중복 제거 · 하단 알약/확인 바가 좌하단 힌트를 가리지 않게 · flex gap 으로 조사가 떨어지던 문장 정리 · 작곡가 스티커 대비 보강 · README 이름 동기화 |

---

## 🆕 v1.1 (2026-12-31) — v1.0 종합 QA 통합 수정

| 영역 | 수정 내용 |
| --- | --- |
| **P0 수의사 조제 도구판** | 낮은 가로 화면(844×390·667×320)에서 `절구 빻기`가 잘리고 불 세기 4칩이 숨던 문제 — 컴팩트 3줄 배치로 모두 보이게 |
| **마을 전체 보기 아이콘 탭** | 667×320 전체 보기에서 간판 아이콘 중앙을 눌러도 반응 없던 문제 — 아이콘·이름표 자체를 터치 영역으로 |
| **부티크 선진입 물감** | 동물병원을 거쳤을 때만 보이던 물감 A·B·염색 그릇 — 부티크 화면 게이트가 `vet2` 공유 에셋을 함께 준비 |
| **호텔 객실 ↔ 앨범 동기화** | 앨범에서 지운 작품을 가리키는 진열·되돌리기 기록 정리, 입력한 작품 이름 임시 저장, 백업 불러오기 유령 참조 정리 |
| **오프라인·청크 오류 안내** | 미캐시 직업 오프라인 진입·JS 청크 실패 시 빈 화면 대신 안내 + 다시 시도·마을로 돌아가기 |
| **직업별 지연 로딩 정상화** | 마을·실내에서 미니게임 에셋을 미리 받지 않고 그 직업 미니게임에 들어갈 때 처음 내려받기 |
| **별지기 초점 문구** | "다이얼을 100%에 맞춰" → "선명도가 100%가 될 때까지 다이얼을 맞춰 주세요" (별자리 6종 공통) · 밤하늘 이름 중복 제거 |
| **신규 3직업 사전 체크** | 별지기·교사·호텔리어 1단계 진입 직후 '했어요!'가 미리 체크되던 초기값 수정 |
| **작곡가 빠른 완성** | 2단계 빠른 완성이 3단계로 이어지고 되돌리기·전체 지우기가 활성 상태 유지 |
| **토토 코인 말풍선** | 보유 코인이 가장 싼 가구 값보다 적으면 코인 말풍선을 띄우지 않음 |
| **하단 토스트·말풍선** | 낮은 화면에서 토스트를 줌/전체 보기 바 위로, 667×320 미나 말풍선이 간판 아이콘을 덮지 않게, 학교 실내 말풍선 겹침 해소 |
| **실내 깊이·유리병** | 알록 화실 실내 캐릭터 가림 보정, 별지기 3단계 유리병 별하늘을 유리병 실루엣으로 잘라 돌출 제거 |
| **문구·조사·접근성** | 동적 조사(`josa`) 일괄 수정, 패션 염색 ± 버튼 이름 추가, 칩 글자 잘림 보정, 나가기 모달 문구 통일, 슬롯 카드 '작품 N개', `직업 Lv.` 구분 |
| **누끼 3종** | `furniture/florist_table.png` · `vet/tool-snack.png` · `vet/tool-bandage.png` 보정 (비교 시트 `screenshots/v1-1/cutout-before-after-222222.png`) |

> 변경 이력은 아래의 이전 라운드 기록과 함께 `git log`에서 확인할 수 있습니다.

---

## 🆕 라운드 기록 (v1.0까지)

## 🆕 작은 가방 허리선 위치·대각선 끈 · 옷 색 하양(크림 화이트) (2026-12-22, 작업 브랜치 `fix/full-asset-and-playtest-audit`)

작은 가방(`acc-bag`)이 가슴·겨드랑이 높이에 매달려 끈이 거의 수평이던 것을 허리·골반 옆선으로 내려 크로스백 대각선으로 고쳤고, 옷 색 팔레트에 **하양(크림 화이트)**을 추가해 의사 가운을 고르면 기본으로 흰 가운이 나오게 했습니다. (원격 푸시·Vercel 배포는 하지 않음)

| 영역 | 구현 내용 |
| --- | --- |
| **1. 작은 가방 위치** | `resident.ts` `ACC_DRAW.bag` — `dx 0.55 → 0.45`, `dy 1.33 → 1.76`으로 내려 본체 중심이 가슴(로컬 y≈225)에서 허리·골반 옆선(로컬 y≈255)에 앉는다. 손(팔)은 가방 옆으로 그대로 보이고, 옷 원피스·조리복·의사 가운 15종 모두 같은 높이 비율이다 |
| **2. 크로스백 끈 각도** | `drawBagStrap` — 끈 위 끝점을 입(`mouth`) 기준에서 **눈 중심(`eyeMid`) 기준**`(mx − 0.60·S, my + 0.80·S)`으로 바꿔, 5헤어 × 의사 가운/원피스/조리복 15종 모두 반대쪽(화면 왼) 목 옆 어깨 꼭대기에서 가방 고리까지 **약 42° 대각선**으로 이어진다(기존에는 `bun|vet_coat`만 입 좌표가 내려가 31°로 눕는 편차가 있었다). 몸 밖은 `getBaseAlpha` 실루엣으로 자르고 머리카락 마스크 R 뒤는 가리는 기존 처리는 그대로 |
| **3. 옷 색 하양(크림 화이트)** | `OUTFIT_COLOR_OPTIONS`에 7번째 색 `하양`(`OUTFIT_WHITE_COLOR = '#F8F4EC'`) 추가(6종→7종). `getRecoloredLayer`의 `paleFabric`을 의사 가운 외에 **하양 염색에도** 적용 — 원본 옷의 기준 HSL을 직접 재서 밝기를 옮겨 `vet_coat`은 원본 흰 가운의 입체감·명암을 살린 크림 화이트가 되고, `dress`·`overalls`·`tee`·`hoodie`·`baker_apron`·`baker_chef`도 깔끔한 크림 화이트로 염색된다 |
| **4. 생성 화면 UX** | `CreateResidentScreen` — 의상 카드에서 **의사 가운을 고르면 옷 색이 자동으로 하양**이 된다(다른 색 칩을 누르면 분홍·민트 등으로 언제든 변경 가능). 의사 가운에서 다른 의상으로 넘어갈 때 자동으로 맞춘 하양만 기본 분홍(`OUTFIT_DEFAULT_COLOR`)으로 되돌리고, 의사 가운 썸네일은 고르기 전에도 흰 가운으로 미리 보이며 랜덤 뽑기에서도 의사 가운은 하양으로 시작한다. 의상 탭 힌트 `7종 · 색 6종 → 7종 · 색 7종` |
| **5. 검수 스크립트** | `char-vet-check.mjs` — 가방 클로즈업 행의 창을 48px 아래까지 늘려 본체가 잘리지 않게 하고, 염색 시트를 7색(`vet-dye-7colors.png`)으로 갱신. `tests/v03.test.ts` 옷 색 선택지 7종(하양 포함) 검사 갱신 |

### 검증 결과

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | 0 오류 |
| `npm test` | 9 파일 · **97/97 통과** |
| `npm run build` | 성공 (PWA precache 307개) |
| `scripts/verify-fixes.mjs` (912×440 · 844×390 · 1280×800) | **93/93 통과** (가방 보정 후 · 하양 추가 후 각 1회) |
| `scripts/screenshots.mjs` (mobile 844×390) | 251/252 — 실패 1건은 기존 안경 렌즈 픽셀 검사(`eyesSame=false`, 이전 커밋에서도 동일) |
| `scripts/char-vet-check.mjs` | `vet-acc-full.png`·`vet-acc-sheet.png` 가방 행(5헤어 × 가운/원피스/조리복) · `vet-912-bag.png` · `vet-dye-7colors.png`(마지막 행 하양) · 생성 화면 캡처 `vet-{912,844,desktop}-coat-*`(흰 가운 기본) — console error 0 |
| 생성 화면 흐름 점검(Playwright 912×440) | 힌트 `7종 · 색 7종` · 스와치 7종 · 의사 가운 선택 → 하양 선택됨 · 하늘 칩 → 하늘 · 다른 의상에서 하양 칩 → 크림 화이트 원피스/멜빵 — console error 0 |

---

## 🆕 의사 가운(vet_coat) 추가 · 청진기 목 뒤 마스킹 · 가방 끈 · 리본 브로치 (2026-12-22, 작업 브랜치 `fix/full-asset-and-playtest-audit`)

5헤어 × **의사 가운** 통짜 인형 5종을 새로 만들고, 청진기가 얼굴 앞에 붙어 보이던 문제와 작은 가방 끈이 칼라에서 끊기던 문제를 고쳤으며, 패션디자이너 Lv.5 소품 **줄자(`tape_measure`)를 리본 브로치(`ribbon_brooch`)로 교체**했습니다. (원격 푸시·Vercel 배포는 하지 않음)

| 영역 | 구현 내용 |
| --- | --- |
| **1. 의사 가운 5종** | `asset-src/raw/char-{bob,short,ponytail,bun,long}-vet_coat.png`를 기존 `images --edit` 톤(3등신 소프트 3D 클레이, 크림 배경·조명)으로 생성 — 흰 가운 + 민트 셔츠 + 베이지 바지, 청진기 없는 기본 가운. `build_char_v2.py`에 `vet_coat` 분기(`vet_coat_outfit`: 흰 가운 덩어리만 B 채널에, 조끼·셔츠·바지·피부·머리는 원래 색 유지) · `process_assets.remove_bg_character(edge_barrier=…)` — 흰 가운 하이라이트가 크림 배경과 거리가 15 미만이라 거리 플러드가 소매를 파먹던 것을 하이스테리시스 색 경사 장벽 + 2px 축소 + 테두리 크림 팀 벱기로 막아 기존 30종과 같은 누끼 두께로 맞췄다(기존 30종은 barrier 미사용 — 파일 동일). `charMeta.ts`(5종 추가 35·기존 30줄 그대로)·`charPartRefs.ts`(기준 HSL 불변) 자동 생성 스트립. |
| **2. 의사 가운 등록·염색** | `OutfitStyleId`·`CHAR_OUTFITS`·`OUTFIT_STYLE_OPTIONS`에 `vet_coat`('의사 가운', `job:true`, `jobTag:'수의사'`) 등록, 생성 화면 의상 탭 7종(3열 그리드) · 직업 태그를 `o.jobTag`로 표시. 흰 가운은 원본 밝기가 세이지옷과 달라 `recolorWithMask(…, paleFabric=true)`로 마스크 B 픽셀에서 기준 밝기를 직접 재고 색상·채도는 목표 색으로 고정 — `targetsFor`가 `vet_coat`의 옷 색 6종을 항상 염색(명암 유지). |
| **3. 청진기 목 뒤 마스킹** | `resident.ts` `drawStethoscope` — 소품 레이어를 먼저 합성한 뒤 마스크 G(피부: 얼굴·턱·목) 영역에서 아치 윗부분(귀팁)을 지워 턱 뒤로 들어가게 했다(가위로 `mouthY + 0.62·span` 위 띠만 — 손·팔은 건드리지 않음). 이제 목에 건 청진기처럼 턱 아래 목에서 나와 가슴 패드가 가슴에 닿는다. |
| **4. 작은 가방 어깨 끈** | `build_char_v2.build_bag_strap`으로 원본 끈 스텁의 단면 색·질감을 그대로 이어 만든 전용 끈 레이어 `acc-bag-strap.png`(640×44)를 추가하고 `acc-bag.png`는 본체(329×304)만 남겼다. `resident.ts` `drawBagStrap`이 가방 고리에서 반대쪽(화면 왼) 어깨 꼭대기까지 대각선으로 그리며, `getBaseAlpha` 실루엣 밖은 잘리고 `getMaskChannels().r`(머리카락 마스크) 뒤로 넘어간 부분은 가려진다(긴 머리·양갈래는 머리카락 뒤, 단발·짧은머리·동그리는 어깨선 실루엣에서 끝남). |
| **5. 줄자 → 리본 브로치** | `cp-acc-ribbon_brooch.png`(파스텔 분홍 리본 + 크림 진주, 세이지 배경) 생성 → `cutout_ramp` → `acc-ribbon_brooch.png`(667×556). `AccessoryId`·`ACCESSORY_OPTIONS`('리본 브로치')·`ACC_IDS`·`CHAR_ACC_IDS`·`ACC_DRAW`(anchor `eyes`, w 0.5, dx 0.30, dy 1.05 — 왼쪽 가슴 옷깃 위) · 패션디자이너 Lv.5 보상(`growth.ts`) · 생성 화면 소품 힌트 · 옛 저장 `tape_measure`→`ribbon_brooch` 자동 이전. `acc-tape_measure.png` 삭제. |

### 검증 결과

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | 0 오류 |
| `npm test` | 9 파일 · **97/97 통과** (35종 메타·의상 7종·소품 개명·Lv.5 보상·리본 스프라이트 검사 갱신) |
| `npm run build` | 성공 (PWA precache 307개 · 새 에셋 내용 해시 반영) |
| `scripts/verify-fixes.mjs` (912×440 · 844×390 · 1280×800) | **93/93 통과** |
| `scripts/screenshots.mjs` (mobile 844×390) | 251/252 — 실패 1건은 이번 작업 전 `d53187c`에서도 동일(안경 렌즈 픽셀 검사, `eyesSame=false`, 기존 버그) |
| 의사 가운·소품 검수 (`scripts/char-vet-check.mjs`) | `screenshots/char-v032/vet-*` — 5헤어 × 옷 색 6종 염색 시트, 다크 배경(#222), 피부 2톤 × 머리색 6종, 소품(청진기·가방·리본 브로치) × 5헤어 × 의상 3종 클로즈업, 생성 화면 캡처 912×440·844×390·1280×800 (5헤어 의사 가운 · 소품 3종 · 하늘 염색) |
| `scripts/char-p1-check.mjs` (갱신) | 35종 컨택트 시트 라이트/다크 · 소품 9종 × 헤어 5종(리본 브로치 포함) 재생성 · console error 0 |

---

## 🆕 P1 캐릭터 마스크 보정 · 마을 지도 상단 · 소품 착용감 (2026-12-22, 작업 브랜치 `fix/full-asset-and-playtest-audit`)

`char-v032/` 통짜 인형의 투명 알파와 RGB 마스크(R=머리, G=피부, B=옷)를 다시 굽고, 마을 지도 위쪽 건물이 지도 밖으로 나가던 문제와 소품이 떠 보이던 착용감을 고쳤습니다. (원격 푸시·Vercel 배포는 하지 않음)

| 영역 | 수정 내용 |
| --- | --- |
| **1. 캐릭터 알파(누끼)** | `scripts/process_assets.py`에 `remove_bg_character` 추가 — 배경을 2차 곡면으로 추정해 국소 배경색 거리로만 잇고, 바닥 그림자는 '아래쪽 + 아주 매끈한 픽셀'로 한정. 기존 `remove_bg_legacy`는 바닥 그림자 규칙이 크림 옷(멜빵 흰 줄무늬·후드 크림 바지·티셔츠 반바지·조리복 넥타이) 실루엣을 빗살처럼 파먹었다. `build_char_v2.py`가 이 경로를 쓰도록 교체 |
| **2. 마스크 보정 (`build_char_v2.py`)** | ① `normalize_eyebrows` — 좌우 눈썹이 같은 가중치로 머리색을 따르게(파랑 머리에서 한쪽만 갈색빛이던 비대칭 해결) ② `fix_baker_apron_masks` — 앞치마·소매 사이 그늘 주름의 R 번짐을 B(옷)로 옮기고, 주머니 속 나무 숟가락을 B에서 뺀다 ③ `fill_pale_hand_skin` — 손목의 아주 밝은 살구빛이 어느 채널에도 안 잡혀 남던 작은 구멍을 피부로 ④ `fix_bob_neck_bleed`·`fix_collar_bleed` — 단발 턱 아래 목·칼라와 양갈래 칼라 그늘의 R/G 번짐 정리 |
| **3. 마을 지도 상단** | `village-bg.jpg`를 2400×1900으로 재생성(위 300px은 상단 띠 거울반전+점진 블러, `extend_village_bg_top`)하고 `VillageScene`이 `y=-300`에서 그리게 했다(`VILLAGE_BG_TOP`). 꽃송이 꽃집·몽글 동물병원·반짝 부티크 지붕이 지도 밖 크림 여백으로 삐져나오지 않고, `전체 보기`도 지도만 깔끔하게 맞춘다 |
| **4. 소품 착용감 (`resident.ts`)** | `flower_crown`을 머리 꼭대기 기준(top)에서 눈 중심 기준 새 앵커 `head`(w 1.50, `headBottom` −0.44)로 내려 이마 헤어라인·정수리에 앉힘(허공의 고리 현상 제거). `bag` dy 1.625→1.33(끈 위 끝이 칼라·어깨선에 닿음), `stethoscope`(0.68·0.08·0.98)·`tape_measure`(0.65·0.07·1.03)는 목둘레에 붙게 조정 |

### 검증 결과

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | 0 오류 |
| `npm test` | 9 파일 · **97/97 통과** |
| `npm run build` | 성공 (PWA precache 286개 · 수정 PNG의 md5가 precache revision과 일치) |
| `scripts/verify-fixes.mjs` (912×440 · 844×390 · 1280×800) | **93/93 통과** |
| 캐릭터 검수 (`scripts/char-check.mjs` · `scripts/char-p1-check.mjs`) | 30종 시트(라이트/다크 #222, 파랑 머리·피부 2톤·의상 색 6종)·소품 9종×헤어 5종·가방·생성 화면 캡처 → `screenshots/char-v032/` (gitignored) |

---

## 🆕 2단계 — 플로리스트 · 수의사 · 패션디자이너 (2026-12-22) + 버그 3종 수정 · 직업 소품 3종

첫 뼈대(제빵사)에 이어 3개 직업의 플레이 루프를 로컬에서 완성하고, 실기기 피드백에서 나온 버그 3종과 직업별 새 소품 3종을 더했습니다. (`jake82.com` 메인 연결은 보류)

| 영역 | 구현 내용 |
| --- | --- |
| **1. 2단계 직업 3종** | 플로리스트(꽃 고르기 → 다듬기 → 물 주기 게이지 → 포장지·리본·카드 꾸밈) · 수의사(그림 단서 3장 → 알맞은 돌봄 도구 짝 찾기 → 기념 케어 카드) · 패션디자이너(의상 본 선택 → 실시간 드로잉 캔버스: 붓·지우개·패턴 도장·3D 장식 → 완성). 마을 지도에 꽃집·동물병원·부티크 건물과 내부 12가구(전용 가구 12종), 성장 목표(Lv.2~5 보상), 앨범·진열대 전시·주민 선물, 백업/이전 호환, 설정 항목이 모두 들어간다 |
| **2. 부티크 지우개 버그 수정** | `src/render/fashion.ts` — 3D 의상 본(소프트 3D PNG)은 캔버스에 그대로 먼저 그리고, 아이가 그린 붓질·패턴·지우개는 **분리된 드로잉 레이어** 캔버스에만 그린 뒤 의상 실루엣으로 `destination-in` 마스크해 얹는다. 지우개(`destination-out`)는 이 레이어에만 적용되므로 의상 본 픽셀은 지워지지 않는다. 회귀 테스트 `tests/fashion-layer.test.ts` + Playwright 픽셀 검사(지우개 후 밑단·소매 유지) 추가 |
| **3. 밝은 에셋 누끼 손실 복구** | 크림 배경 그림자 휴리스틱이 흰/크림 표면을 배경으로 삼키던 문제를 해결했다. `fashion-bases`(모자 윗부분·원피스·재킷·**티셔츠** 날카로운 가장자리)와 `florist-cards`(카드 3종 흰 종이)는 그림자 없는 **중간 회색**(`#8E8E8E`)으로, `florist-wraps`(포장지 4종 밝은 면)는 **짙은 숯색**(`#3A3A3A`)으로 원본을 `images --edit`로 다시 그려 `process_assets_stage2.py`의 `remove_bg` / `remove_bg_flat`(그림자 없는 단색 배경용 플러드필)으로 재처리했다 |
| **4. 동물병원 말풍선 위치** | `VetScreen`의 질문 말풍선을 동물 머리 위(좁게 세로로 접히던 `left:50%` 절대배치)에서 무대 **오른쪽 위 단서 카드 위 여백**으로 옮겼다. `width:max-content; max-width:min(46%, 260px)`로 가로로 읽기 좋게 띄우고 동물 얼굴·상단 토스트를 가리지 않는다(Playwright가 말풍선·동물 영역 비겹침 + 너비/높이를 검사) |
| **5. 직업 소품 3종** | 플로리스트 **꽃 화관**(`flower_crown`) · 수의사 **청진기**(`stethoscope`) · 패션디자이너 **줄자**(`tape_measure`). 기존 소품과 같은 소프트 3D 클레이 PNG(단색 스튜디오 배경 → `cutout_ramp` → 디프린지)로 `public/assets/char-v032/acc-*.png`에 추가하고, `ACCESSORY_OPTIONS`(소품 8종+없음) · `ACC_DRAW`에 머리 위(`flower_crown`: anchor `top`) / 목걸이형(`neck`: 입 아래 목→가슴, 얼굴 좌표 `eyeMid·mouth·span` 기준) 배치를 등록했다. 드레싱 룸 소품 탭은 3×3(9칸)으로 늘어났고, 각 직업 Lv.5 성장 보상이 그 직업 전용 소품을 가리킨다 |

### 검증 결과 (2026-12-22)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **8 파일 · 91 테스트 전부 통과** (신규: `fashion-layer.test.ts` 지우개 레이어 분리 3 · 소품 3종 선택지/에셋/성장 보상) |
| `npm run build` | 성공 (PWA precache 286개 · 약 24.5MB) |
| Playwright 모바일 844×390 | **252/252 통과** · console error 0 · page error 0 |
| Playwright 태블릿 1024×768 | **251/251 통과** · console error 0 · page error 0 |
| Playwright 데스크톱 1280×800 | **248/248 통과** · console error 0 · page error 0 |
| 시각 검수 | `35d-fashion-decorated`(지우개 후 티셔츠 온전 + 지운 자국만 비침) · `35-fashion-start`(의상 본 4종 썸네일) · `25-florist-decorate`(포장지·카드 썸네일) · `29/30-vet-*`(말풍선) · `03d~03f-create-resident-accessory-*`(새 소품 3종 착용) · `screenshots/char-v032/accessories-new.png`(헤어 5종 × 새 소품 3종) |
| 라이브 검증 (`live-stage2-check.mjs`, https://my-town-roan.vercel.app) | **모바일 19/19 · 데스크톱 19/19 통과** · 콘솔·페이지·네트워크 오류 0 · 라이브 번들 `index-CWc2cd-z.js` = 로컬 빌드 · 새 소품 3종·복구 에셋 로드 확인 · 서비스워커 precache에 새 소품 3종(내용 해시) 포함 |
| 배포 | `bope28s/my-town` `main` 푸시 `a94396c` → Vercel 프로덕션 자동 배포 (라이브 스크린샷 `screenshots/live/{mobile,desktop}/s2-*.png`, gitignored) |

---

## 🆕 v0.3.3 (2026-12-20) — 눈웃음 중복 눈썹 제거 · 피부 얼룩 근본 해결(2톤) · 안경 위치 · 소품 누끼 정리

실기기 캡처로 짚은 통짜 인형 렌더링 문제 3가지와 소품 누끼를 고친 패치입니다. `char-v032/` 에셋은 같은 경로·같은 파일명으로 다시 구웠다.

| 영역 | 구현 내용 |
| --- | --- |
| **1. 눈웃음(⌒ ⌒) 정리** | `expr-eyes-happy.png`에는 웃는 호 위에 별도의 갈색 눈썹 2개가 같이 잘려 들어가 있었다(원본 `cp-eyes.png` TR 칸에 눈썹+호가 한 세트). `build_char_v2.py build_expr`가 아래쪽의 짙은 호 2개만 골라(성분 분리·투명 정리) 타이트하게 크롭한다(320×69). 렌더러는 두 호의 중심 간격을 `CHAR_FACE_META.eyes` 두 눈 중심 간격에 맞춰 각 호를 눈동자 바로 위에 올린다(이전: 눈 바깥끝 span 기준 → 호가 살짝 안쪽·아래로 어긋났음) |
| **2. 피부 얼룩(하이라이트 구멍·눈가 패치)** | ① `segment()` 피부 마스크는 볼·코·이마의 밝은 하이라이트와 옅은 그림자(`sv·rg` 문턱 밖)가 구멍으로 남고, 속눈썹·흰자 둘레가 빠져 다른 톤 재칠 시 크림색 얼룩이 됐다 → `refine_masks()`가 얼굴 내부 구멍을 메우고 **눈(홍채·흰자·속눈썹)만 따로 떼어** 피부/머리에서 제외한다(눈동자는 머리색으로 재칠되지 않음) ② `.pe`/`.pm` 표정 패치는 크림 피부색으로 인페인팅돼 베이스 마스크(G=0)로는 재칠되지 않아 얼굴에 크림 패치가 그대로 남았다 → `recolorWithMask(..., alphaMask)`로 패치 자체의 알파를 피부 가중치로 써서 같은 피부색으로 매끄럽게 재칠한다 ③ 인페인팅이 주변의 어두운 속눈썹·눈썹 그늘을 블러로 끌어와 탁한 주황 반점을 만들던 문제를 `inpaint_region`(기준 픽셀 밖을 주변 깨끗한 피부색으로 먼저 연장 후 확산)으로 수정했다 ④ 30종 전체 × 피부 2톤 × 표정 3종 시트로 확인 |
| **3. 피부색 2톤으로 축소** | `SKIN_OPTIONS`를 밝고 입체감·볼터치가 자연스러운 **크림 `#FBE3CE` · 꿀빛 `#F1CCA9`** 2톤으로 줄였다. 예전 4톤 저장값(살구·카라멜 등)은 `normalizeSkin()`이 가장 가까운 톤으로 안전하게 폴백하며, 드레싱 룸 스와치 선택 표시도 보정된 톤 기준이다 |
| **4. 안경 위치 보정** | `acc-glasses.png`를 다시 누끼 떠(프레임·반투명 렌즈 0.24 유지) 스프라이트 실측 렌즈 중심(191.5/587.7, 164.7)을 `ACC_DRAW.glasses`에 등록. `anchor: 'eye_pair'`가 **두 렌즈 중심이 정확히 두 눈 중심(=눈웃음 호 중심) 위에 오도록** 렌즈 간격 기준으로 크기·위치를 계산한다(기본 미소·눈웃음·활짝 웃음 공통) |
| **5. 소품 누끼·질감 정리** | `build_char_v2.py build_acc`를 자산별 맞춤 컷아웃으로 교체: **제빵사 모자**(초록 배경 → 검은 회색 얼룩·찢긴 누끼 제거, 깨끗한 크림 화이트 + 파스텔 리본), **머리핀**(크림 배경에 붙은 부드러운 그림자를 경사 기반 플러드로 분리, 아래 흰 테두리 찌꺼기 제거), **안경·가방·베레모**도 스튜디오 그림자·헤일로 없이 다시 정리 |
| **6. 검수 도구** | `scripts/char-check.mjs` — 실제 앱 코드로 30종 × 2톤 × 표정 3종 얼굴 시트, 안경 착용 클로즈업, 소품 5종, 전신 샘플을 그려 `screenshots/char-v032/`에 저장 |

### v0.3.3 검증 결과 (2026-12-20)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **6 파일 · 67 테스트 전부 통과** (v0.3.3: 피부 2톤·구 저장값 폴백 테스트 추가) |
| `npm run build` | 성공 (PWA precache 214개) |
| Playwright 모바일 844×390 | **164/164 통과** · console error 0 · page error 0 |
| 라이브 검증 (`live-v032-check.mjs`, https://my-town-roan.vercel.app) | **모바일 35/35 · 데스크톱 35/35 통과** · 콘솔·페이지·네트워크 오류 0 · 라이브 번들 `index-COdWSg6S.js` = 로컬 빌드 |
| 30종 시트 눈 검수 | 카라멜(꿀빛) 기준 30종 × 기본 미소/눈웃음/활짝 웃음 + 크림 30종 × 3표정 — 이중 눈썹 0 · 피부 얼룩 0 · 안경 어긋남 0 |

---

## 🆕 v0.3.2 (2026-12-20) — v2 통짜 3D 인형 복원 · 표정 3종 · 소품 · 턱선 번짐 해결 · 의자 4방향 각도 · 간판 입체 워프

v0.3.1의 모듈형 파츠 대신 **v2 수준의 3등신 소프트 3D 통짜 인형**으로 되돌리고, 그 위에 소품·표정을 얹는 체계로 정리한 패치입니다.

| 영역 | 구현 내용 |
| --- | --- |
| **1. 통짜 v2 인형 30종** | `public/assets/char-v032/char-{hair}-{outfit}.png` (480×680 정규 프레임) — 헤어 5종(**단발 · 짧은 머리 · 양갈래 · 동그리 · 긴 웨이브(long)**) × 의상 6종(원피스·멜빵·티셔츠·후드 + **제빵사 앞치마·조리복**). 기존 v2 인형 20종(기준)은 git의 v2 에셋을 그대로 되살리고, 긴 웨이브 4종·제빵사 복장 10종은 v2와 같은 소프트 3D 피규어 톤으로 새로 생성했다. 예전 `cap`(베레모) 헤어는 소품 베레모로 옮기고 저장 호환(`normalizeAppearance`: cap → short + beret)만 유지 |
| **2. 턱선·볼 번짐 원천 해결** | 에셋 빌드 시 인형마다 **분리 마스크**(`char-*.mask.png`: R=머리, G=피부, B=의상)를 만들어 두고, 피부 4색·머리색 6색·옷 색 6색 재칠은 **마스크 가중치로만** 적용한다. 턱·목 그늘은 안쪽에서 피부로, 실루엣의 머리 하이라이트는 바깥쪽에서 머리로 흡수하는 애매 픽셀 규칙을 적용해 어두운 머리 + 밝은 피부 조합에서도 턱선·볼에 얼룩이 없다. 기본값(크림·고동색·민트)은 원본 픽셀을 그대로 쓴다 |
| **3. 표정 3종** | 기본 미소(원본 그대로) · **눈웃음**(눈 영역만 주변 피부로 인페인팅한 `char-*.pe.png` 위에 3D 호 눈) · **활짝 웃음**(입 영역 인페인팅 `char-*.pm.png` + 열린 입). 얼굴 좌표는 빌드 시 검출해 `src/render/charMeta.ts`(눈 2·입·눈 중간점·span·headTop)로 자동 생성 |
| **4. 소품 5종 레이어** | 제빵사 모자 · 베레모(옷 색 따라감) · 머리핀 · **깨끗한 정면 둥근 안경**(접힌 다리 제거 + 반투명 렌즈로 눈이 보임) · 작은 가방. 얼굴 좌표 기준으로 통짜 인형마다 위치·크기를 맞춰 얹는다 |
| **5. 드레싱 룸** | 탭을 **얼굴(피부색·머리색·표정 3종) / 헤어 / 의상 / 소품** 4탭으로 정리(모듈형 얼굴형·눈·코·입·귀 선택 UI 제거, 예전 저장 값은 무시하고 안전 호환). 헤어·의상·표정·소품 썸네일은 모두 새 통짜 인형에서 잘라낸 실제 그림 |
| **6. 의자 4방향 뒷모습 재정렬** | `chair_pink`·`chair_mint`·`stool`·`sofa`·`bench` 뒷모습(`*_back.png`)을 실제 2:1 아이소메트릭 회전(뒤에서 본 각도, 뒤·상판이 대각선을 따라감)으로 다시 생성했다. 민트 의자 앞모습이 반대 대각선(↙)을 보고 있던 것을 바로잡고(좌우 반전), 스툴은 회전 대칭이라 앞모습과 동일한 2:1 뷰를 뒷모습으로 쓴다. `06c-interior-4way-chairs`에서 원형 테이블 양옆 의자가 정면으로 마주 보게 앉는다 |
| **7. 가게 간판 입체 워프** | 처마에 매달린 실제 나무 명판의 네 모서리(`BAKERY_SIGN_QUAD`, 원근 사다리꼴)에 맞춰 명판을 **호모그래피 워프**로 얹는다. 두꺼운 3D 나무 프레임 베벨·모서리 황동 못·오목한 크림 목재 판·새겨진 듯한 입체 글씨·처마 아래 그림자를 그려 건물에 달린 간판처럼 보인다 |
| **8. 캐시 버스팅 긴급 수정** | 실기기 브라우저·PWA 캐시에 남은 v0.2의 238×400 `assets/char/*` 이미지가 같은 URL로 불려 인형이 왼쪽 위에 반 토막으로 그려지던 문제를 근본 해결했다. 인형 에셋 폴더를 `public/assets/char-v032/`로 옮기고 `src/assets.ts`·`src/render/resident.ts`·에셋 빌드 스크립트의 경로를 모두 `char-v032/...`로 통일해 옛 캐시가 절대 히트하지 않게 했다. `vite.config.ts` Workbox에 `skipWaiting: true`·`clientsClaim: true`를 명시하고, 렌더러는 원본 크기와 무관하게 항상 정규 프레임 `FW×FH`(480×680) 기준으로 베이스·패치·마스크 재칠을 그리도록 방어 코드를 보강했다 |

### v0.3.2 검증 결과 (2026-12-20)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **6 파일 · 66 테스트 전부 통과** (v0.3.2 신규: 선택지 체계·30종 얼굴 좌표·재칠 기준·캐시 버스팅 경로·표정 보정) |
| `npm run build` | 성공 (PWA precache 214개 · 약 17.2MB) |
| Playwright 모바일 844×390 | **164/164 통과** · console error 0 · page error 0 |
| Playwright 태블릿 1024×768 | **163/163 통과** · console error 0 · page error 0 |
| Playwright 데스크톱 1280×800 | **164/164 통과** · console error 0 · page error 0 |

- 에셋 파이프라인: `scripts/gen_char_v2.py`(`images` CLI로 긴 웨이브·제빵사 복장·깨끗한 안경 원본 생성) → `scripts/build_char_v2.py`(투명 프레임·분리 마스크·표정 인페인팅 패치·소품 스프라이트·`charMeta.ts`·`charPartRefs.ts` 생성). `npm run assets:genchars` / `npm run assets:char`. 좌석 뒷모습은 `scripts/build_parts.py seats`(`npm run assets:parts`)가 만든다
- 모듈형 `public/assets/char-parts/`·`scripts/gen_char_parts.py`·`preview_char.py`는 v0.3.1 흔적으로 번들에서 제외했다
- 새 스크린샷: `02b-create-resident-face` · `02c-create-resident-face-bottom`(모바일은 스크롤 후 표정 줄) · `03/03b/03c-create-resident-*` · `06c-interior-4way-chairs` · `04-village-lively`·`16-village-after-order`(간판)

---

## 🆕 v0.3.1 (2026-12-20) — 3D 비주얼 복원·4방향 가구·UI 겹침 정리 패치

v0.3에서 Canvas 2D 도형으로 대체됐던 캐릭터·그릇·러그를 **소프트 3D 미니어처 PNG 에셋**으로 되살리고, 간판·4방향 회전·UI 겹침을 다듬은 패치입니다.

| 영역 | 구현 내용 |
| --- | --- |
| **1. 캐릭터 소프트 3D PNG 파츠** | `public/assets/char-parts/*.png` (480×680 정규 프레임 투명 PNG 40장) — 얼굴형 3 · 눈 4 · 코 3 · 입 4 · 귀 3 · 헤어 앞/뒤 5 · 몸 · 신발 · 의상 6(일반 4+제빵사 앞치마·조리복) · 소품 5. `src/render/resident.ts`가 `뒤머리 → 몸 → 의상 → 신발 → 귀 → 얼굴 → 눈/코/입 → 앞머리 → 소품` 순서로 합성하며, 피부 4색·머리 6색·옷 6색·베레모는 파츠 픽셀을 HSL로 부드럽게 재칠(`CHAR_PART_REFS` 기준값 자동 생성). 드레싱 룸 썸네일·마을·빵집·제빵·앨범 모두 동일 파츠 사용 |
| **2. 제빵 그릇 4종 3D 에셋** | `public/assets/baker/dish-{round,lace,wood,tray}.png` (512×512 투명 PNG, 매트 도자기·꽃잎 접시·원목 도마·모서리 트레이). `getDishCanvas()`가 파스텔 5색으로 픽셀 틴트(도자기는 음영 대비를 부드럽게 유지, 나무 도마는 나뭇결 명암을 살린 파스텔 워시) + 부드러운 접지 그림자 → 무대·결과·앨범·진열장·썸네일 공통 |
| **3. 러그 3종 3D 직물** | `furniture/rug_{flower,star,rainbow}.png` (512×256, 정확한 2:1 마름모) — 탑뷰 니트/펠트 원본을 2:1 마름모로 원근 변환 + 가장자리 패브릭 입체 음영·직조 결. 바닥 2×2 칸에 뜨지 않고 정확히 밀착 |
| **4. 가게 간판** | 처마 위 나무 간판 실측 영역(`BAKERY_SIGN`, 554×560 좌표계)에 **밝은 크림색 목재 명판 + 굵고 진한 갈색 글씨**(Jua, 보드에 맞춰 자동 크기·줄바꿈)로 재작성 → `달콤 베이커리`·`별빛 빵집` 등이 또렷하게 읽힘. 주민 이름표와 겹치던 건물 아래 둥근 배지는 제거 |
| **5. 앉는 가구 4방향 회전** | `chair_pink` · `chair_mint` · `stool` · `sofa` · `bench`에 뒷모습 PNG(`*_back.png`) 추가, `rotatable: true` 확장(원형 `table_round`는 그대로). `rotation 0/90/180/270` → 앞(↘)·앞반전(↙)·뒤(↖)·뒤반전(↗) 매핑(`itemArtPath(itemId, rotation)`), 기존 저장 0·90 호환. 고스트 미리보기·드래그·배치바 방향 칩(`↘` 등)·도크 카드 회전 방향 배지까지 회전 방향을 직관적으로 표시 → 테이블을 사이에 두고 의자끼리 **마주 보게** 배치 가능 |
| **6. UI 겹침 정리** | ① 빵집 내부 성장 목표 카드: 툴바 아래 **작은 접힘 배지**로 시작(방을 가리지 않음), 누르면 보상 미리보기 펼침, 접기 버튼. 아이템 이름 줄임표 제거(말줄임 없이 줄바꿈) ② 마을 줌 버튼(`+`/`-`/`전체 보기`)을 **아래쪽 가로 한 줄**로 배치해 `4챕터` 등 빈 부지 배지와 겹치지 않음 ③ 제빵 그릇 바를 **한 줄 슬림 바**(아이콘 24px, 높이 38px)로 정돈해 작업대 반죽을 가리지 않음 |
| **함께 고친 것** | v2 iso 시트 가장자리가 잘려 있던 `chair_mint`·`stool` 앞모습을 새 소프트 3D 원본으로 교체, 미사용 `public/assets/char/` 통짜 인형 20장 번들 제외 |

### v0.3.1 검증 결과 (2026-12-20)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **5 파일 · 61 테스트 전부 통과** (기존 55 + v0.3.1 신규 6: 앉는 가구 5종 회전·뒷모습 경로 매핑·0→90→180→270 순환·테이블 사이 마주 보기 배치·저장 호환/이동·그릇 선택지 유지) |
| `npm run build` | 성공 (PWA precache 126개 · 에셋 약 10.9MB) |
| Playwright 모바일 844×390 | **162/162 통과** · console error 0 · page error 0 |
| Playwright 태블릿 1024×768 | **161/161 통과** · console error 0 · page error 0 |
| Playwright 데스크톱 1280×800 | **162/162 통과** · console error 0 · page error 0 |

- v0.3.1 신규 검증: 빈 부지 배지가 줌 버튼과 겹치지 않음(`badgePoints` 스냅샷) · 지도 줌 버튼 가로 한 줄 · 빵집 내부 목표 배지 접힘/펼침·이름 미절단(`scrollWidth` 검사) · 의자 선택 방향 칩(↘/↖/↗) · 의자 0→90→180→270 회전과 되돌리기 · 도크 회전 방향 배지 · 그릇 바 높이≤46·반죽 원 미가림
- 신규 스크린샷: `03-create-resident`(3D 인형) · `04-village-lively`(3D 인형·처마 간판·부지 배지/줌 버튼) · `05-interior`(접힘 목표 배지·니트 러그) · `05c-growth-expanded`(펼친 보상 카드) · `06c-interior-4way-chairs`(뒷모습 의자 마주 보기·방향 칩) · `08a-baker-dish-selected`(슬림 그릇 바·3D 그릇) · `11-baker-decorated` · `15c-interior-display-case`
- 에셋 파이프라인: `scripts/gen_char_parts.py`(`images` CLI로 `asset-src/raw/cp-*`·`dish-sheet`·`rug-*-top`·`*-back` 생성) → `scripts/build_parts.py`(투명 PNG 가공·정규 프레임 배치·2:1 마름모 워프·`src/render/charPartRefs.ts` 생성). `npm run assets:genparts` / `npm run assets:parts`

---

## 🆕 v0.3 (2026-12-20) — 뼈대·드레싱룸·생동감 완성 패치

| 영역 | 구현 내용 |
| --- | --- |
| **A. 가구 오류 수정** | 동그란 테이블을 상판이 온전히 보이는 2:1 아이소메트릭 에셋으로 교체(`public/assets/furniture/table_round-v2.png`) · 러그 3종을 바닥 2×2 마름모에 정확히 밀착하는 평평한 캔버스 아트로 재제작(두께·뜸 제거) · 배치 모드에 들어가면 기본 안내 배너를 숨기고 배치 가이드 1개만 표시 |
| **A. 마을 생동감** | 주민 발밑 부드러운 접지 그림자 + 걷기 통통 튀는 발걸음(기우뚱·스쿼시) · 건물·부지·주민을 한 깊이 레이어(Y-sort)로 정렬해 건물 뒤로 자연스럽게 가림 · 한 번에 말풍선 1개 + 이름표 겹침 자동 보정 · 빈 부지 9곳에 작은 직업 상징 아이콘 + 해금 조건 배지(`Lv.2`~`Lv.5`, `2~4챕터`) 상시 표시, 누르면 상세 안내 |
| **B. 완성 작품 활용** | 제빵 완성 후 `진열장에 전시하기`(빵집 진열장에 최대 6개, 진열장 가구 위에 실제 쿠키 표시) · `주민에게 선물하기`(미나·토토·내 주민 선택 → 하트·반응 말풍선, 호감도 +1·보너스 XP +3, 작품당 1회) · `앨범에 보관하기` |
| **B. 성장 목표 예고** | 마을·빵집 HUD 목표 카드에 `제빵사 Lv.2 도전 (20/60 XP)` 진행 막대와 Lv 달성 보상 미리보기(새 레시피·특별 가구·특별 소품)를 그림 썸네일로 표시 |
| **B. 제빵 미니게임 · 그릇** | 밀대를 좌우로 문질러 반죽 펴기(드래그) · 짤주머니 크림 짜기 흔들림 강화 · 토핑 크기(×0.7~1.6)·각도(45°씩) 조절 · 단계별 원터치 `빠른 완성` · 그릇 모양 4종(둥근 접시·꽃잎 접시·나무 도마·모서리 트레이) × 파스텔 색 5종 선택 → `Work.payload.dish`로 저장해 앨범·진열장에도 함께 표시 |
| **C. 모듈형 캐릭터** | 통짜 PNG 픽셀 재칠을 버리고 Canvas 2D **레이어 파츠 렌더러**로 전환(머리카락 번짐 근본 해결) — 얼굴형 3 · 피부색 4 · 눈 4 · 코 3 · 입 4 · 귀 3 · 헤어 5(머리색 6) · 의상 6(일반 4 + 제빵사 앞치마·조리복) · 소품 5(제빵사 모자·베레모·머리핀·안경·작은 가방). 드레싱 룸 `얼굴·표정 / 헤어 / 의상 / 소품` 4탭, 모든 파츠 그림 썸네일 |
| **가게 이름** | `Building.customName`(기본 `달콤 베이커리`) — 마을 만들기 화면에서 지정하거나 빵집 상단 바 연필 아이콘으로 언제든 변경 → 빵집 처마 간판·발밑 이름표·마을 지도 건물 간판·상단 바에 즉시 반영 |
| **글씨 크기** | 전 화면 폰트 최소 14px 이상, 제목 18~24px로 확대(모바일 가로 844×390 포함 레이아웃 검증) |
| **함께 고친 버그** | 살짝 구운(toasty) 반죽의 색상환 보간이 분홍·연두 반죽을 파랑·보라로 넘기던 기존 버그 수정 · 화면 전환 때 WebGL 컨텍스트가 정리되며 실패하는 기기 대비 Pixi 초기화 재시도 및 해상도 상한(1.5) 조정 |

### v0.3 검증 결과 (2026-12-20)

| 항목 | 결과 |
| --- | --- |
| `npx tsc --noEmit` | **0 오류** |
| `npx vitest run` | **4 파일 · 55 테스트 전부 통과** (기존 40 + v0.3 신규 15: 가게이름·전시·선물·그릇·파츠·성장목표) |
| `npm run build` | 성공 (PWA precache 97개) |
| Playwright 모바일 844×390 | **149/149 통과** · console error 0 · page error 0 |
| Playwright 태블릿 1024×768 | **148/148 통과** · console error 0 · page error 0 |
| Playwright 데스크톱 1280×800 | **149/149 통과** · console error 0 · page error 0 |

- 신규 검증 스크린샷: `02b-create-resident-face` · `03-create-resident` · `03b-create-resident-outfit` · `03c-create-resident-accessory` · `04-village-lively`(그림자·걷기·부지 배지·성장 목표) · `05-interior`(동그란 테이블 상판·평평한 러그) · `05a-rename-shop` · `05b0-interior-placing-guide-single` · `08a-baker-dish-selected` · `11-baker-decorated`(토핑 크기·각도) · `13-baker-saved`(완성 후 선택지) · `13a-gift-picker` · `13b-gift-reaction` · `15c-interior-display-case` · `16-village-after-order`(바꾼 가게 이름 간판)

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

### 🧒 창의성 우선 원칙 (온 가족이 함께하는 힐링 창작 놀이)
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
│  │   ├─ furniture/ *.png (33종 · 통일된 2:1 아이소메트릭 + 앉는 가구 5종 *_back.png 뒷모습)
│  │   ├─ char-parts/*.png (v0.3.1 · 소프트 3D 모듈형 파츠 40장 · 480×680 정규 프레임)
│  │   └─ baker/ bench-bg.jpg · plate.png · dish-{round,lace,wood,tray}.png(v0.3.1) · cookie/star/heart/toast.png · cream.png · topping-*.png (매트 클레이)
│  └─ fonts/ Jua(363KB) · GowunDodum(391KB) + OFL 라이선스
├─ scripts/
│  ├─ gen_assets_v2.py            # v2 원본 생성 (scenery / furniture(iso-sheet) / baker(baker2))
│  ├─ gen_char_parts.py           # v0.3.1 파츠·그릇·러그·뒷모습 원본 생성(`images` CLI → asset-src/raw)
│  ├─ build_parts.py              # v0.3.1 투명 PNG 가공·정규 프레임 배치·2:1 마름모 워프·charPartRefs.ts 생성
│  ├─ gen_assets.py               # (v1) 원본 생성 스크립트
│  ├─ process_assets.py           # 배경 제거·방 원근 보정·시트 분할·크롭·리사이즈 → public/assets
│  ├─ screenshots.mjs             # 실제 플레이 루프 Playwright 검증 + 스크린샷(로컬)
│  └─ live-check.mjs              # 라이브 Vercel URL 검증(타이틀→슬롯→마을→빵집→제빵 · 오류 0)
├─ tests/ domain.test.ts(26) · db.test.ts(7) · baker.test.ts(7) · v03.test.ts(15) · v031.test.ts(6)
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
- 다음 단계 후보: ① `jake82.com` `Kids Game` 카테고리에 『작은 마을』 카드 연결 ② 플로리스트·수의사·패션디자이너 오더 ③ 부지 해금·마을 티어 진행 ④ 작업대에서 주민 외모/이름 수정
- 게임 이름은 **『작은 마을』** 로 확정했습니다 (v1.0에서 타이틀·메타·PWA 매니페스트의 옛 이름 정리).
- 폰트: Jua(OFL) · Gowun Dodum(OFL) — `public/fonts/`에 라이선스 포함
