/**
 * 에셋 지연 로딩(Lazy Load) 정책 — vite.config.ts(Workbox 프리캐시·런타임 캐시),
 * src/assets.ts(앱 에셋 로더), 회귀 테스트가 함께 쓰는 순수 규칙 모듈.
 *
 *  - 핵심 프리캐시(core): 앱 셸·타이틀/마을 배경·건물 외관·마을 성장 풍경·공용 가구·
 *    빵집 기본 방 셸·주인공/크루 기본 캐릭터(소품·표정 + 기본 조합)·마을 앞마당 동물.
 *    → 설치 직후 오프라인에서도 타이틀 → 마을 진입·이동과 실내(가구·기본 크루)가 바로 된다.
 *  - 직업별 런타임 캐시(runtime): 각 직업 미니게임·실내 전용 폴더(assets/baker*·florist*·vet*·
 *    fashion*·artist*·farmer*·composer*·stargazer*·teacher*·hotelier* …), 직업별 무대(img/stage-*.jpg)·방(room/room-<job>.jpg),
 *    그리고 기본 조합을 뺀 나머지 통짜 인형 조합(char-v032/char-<hair>-<outfit>*).
 *    → 그 직업(가게 실내·미니게임)에 들어갈 때 처음 내려받아 캐시에 두고, 이후엔 오프라인에서도 바로 연다.
 *
 * 새 직업(예: stargazer·teacher·hotelier)이 폴더 `assets/<직업id>…/` 로 에셋을 추가하면
 * 폴더 이름이 직업 id 로 시작하는지만으로 자동으로 런타임 캐시 규칙에 걸린다.
 */
import type { JobId } from '../domain/types';

/** public/assets/ 아래 폴더 중 설치 시 핵심 프리캐시로 남기는 폴더 (나머지 폴더는 직업별 런타임) */
export const CORE_ASSET_DIRS = ['img', 'growth', 'furniture', 'room', 'char-v032', 'char', 'stage'] as const;

/** 직업 폴더·직업별 stage/room 처럼 보여도 마을에서 바로 그려야 해서 핵심으로 남기는 예외 */
export const CORE_ASSET_PATH_EXCEPTIONS = ['vet/animal-'] as const;

/**
 * char-v032 통짜 인형 80조합 중 설치 시 핵심 프리캐시에 넣는 기본 조합.
 * 나머지 조합은 꾸미기·기록 화면에서 그 조합을 실제로 쓸 때 런타임 캐시로 받는다.
 */
export const CORE_CHAR_COMBOS = [
  'bob-dress', // 마을 주인공 기본 모습 · 타이틀 마스코트
  'short-baker_apron', // 성장 목표 '특별 소품' 미리보기(공용 베이스)
  'bun-baker_chef', // 제빵사 크루 콩이
  'ponytail-dress', // 플로리스트 크루 루루 · 안내 친구 미나
  'short-vet_coat', // 수의사 크루 보리
  'long-shirt', // 패션디자이너 크루 별이
  'bob-overalls', // 예술가 크루 그림이
  'side-tee', // 농부 크루 단비
  'curly-sweater', // 작곡가 크루 도레미
  'buzz-vest', // 별지기 크루 루나
  'bun-hoodie', // 교사 크루 초롱
  'long-baker_apron', // 호텔리어 크루 하늬
  'short-overalls', // 안내 친구 토토
] as const;

/** 직업 폴더 이름 → 직업 id. 뒤에 붙은 번호를 떼고 본 이름을 쓴다 (artist2 → artist, stargazer2 → stargazer) */
export function jobIdFromFolder(folder: string): JobId | null {
  const base = folder.replace(/\d+$/, '');
  return /^[a-z][a-z0-9_]*$/.test(base) ? (base as JobId) : null;
}

/** dist 기준 프리캐시 글롭 — 위 '핵심' 에셋만 정확히 포함한다(런타임 에셋은 globPatterns 로 들어오지 않는다) */
export const PRECACHE_GLOBS: string[] = [
  // 앱 셸: 해시가 붙은 JS/CSS 청크, index.html, sw-custom.js, svg(아이콘·표정), 폰트
  '**/*.{js,css,html,svg,woff2,ttf,ico}',
  // 루트 아이콘 PNG (pwa-192.png · pwa-512.png · apple-touch-icon.png)
  '*.png',
  // 타이틀·마을 배경, 건물 외관, 빈터 표지 (직업 무대 img/stage-*.jpg 는 제외)
  'assets/img/*.png',
  'assets/img/title-bg.jpg',
  'assets/img/village-bg.jpg',
  // 마을 성장 풍경 · 공용 가구
  'assets/growth/*.png',
  'assets/furniture/*.png',
  // v3.0 후속 — 실제 광장 무대 3D 클레이 소품 6종(풍선·가랜드·테이블·선물·배너·랜턴)
  'assets/stage/*.png',
  // 빵집 기본 방 셸 (다른 직업 room-*.jpg 는 런타임)
  'assets/room/room-shell.jpg',
  // 주인공·크루 캐릭터: 공용 소품·표정 + 기본 조합(본체·마스크·눈패치·입패치)
  'assets/char-v032/acc-*.png',
  'assets/char-v032/expr-*',
  `assets/char-v032/char-{${CORE_CHAR_COMBOS.join(',')}}*.png`,
  // 마을 앞마당에 놀러 오는 완치 동물 3종 (수의사 미니게임 밖 마을 풍경에서도 그린다)
  'assets/vet/animal-*.png',
];

function assetFolder(path: string): string {
  const i = path.indexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

function isCoreCharComboFile(path: string): boolean {
  if (!path.startsWith('char-v032/char-')) return false;
  const name = path.slice('char-v032/char-'.length);
  return CORE_CHAR_COMBOS.some(
    (c) => name === `${c}.png` || name === `${c}.mask.png` || name === `${c}.pe.png` || name === `${c}.pm.png`,
  );
}

/** assets 경로가 직업별 런타임 에셋인지 (false 면 핵심 프리캐시) */
export function isRuntimeAssetPath(path: string): boolean {
  if (CORE_ASSET_PATH_EXCEPTIONS.some((p) => path.startsWith(p))) return false;
  if (path.startsWith('char-v032/')) return path.startsWith('char-v032/char-') && !isCoreCharComboFile(path);
  if (path.startsWith('room/')) return path !== 'room/room-shell.jpg';
  if (path.startsWith('img/')) return path.startsWith('img/stage-');
  const folder = assetFolder(path);
  if (!folder) return false;
  return !(CORE_ASSET_DIRS as readonly string[]).includes(folder);
}

function jobIdFromFileName(file: string): JobId | null {
  const m = /^([a-z0-9_]+)\.(?:jpg|jpeg|png)$/.exec(file);
  return m ? (m[1] as JobId) : null;
}

/** 런타임 에셋을 직업별로 묶는다 — 폴더 이름이 직업 id 로 시작(artist2→artist)하거나, img/stage-<job>.jpg · room/room-<job>.jpg */
export function jobIdOfAssetPath(path: string): JobId | null {
  if (!isRuntimeAssetPath(path)) return null;
  if (path.startsWith('img/stage-')) return jobIdFromFileName(path.slice('img/stage-'.length));
  if (path.startsWith('room/')) return jobIdFromFileName(path.slice('room/room-'.length));
  const folder = assetFolder(path);
  return jobIdFromFolder(folder);
}

const coreComboGuard = CORE_CHAR_COMBOS.join('|');

/**
 * Workbox runtimeCaching 정규식(요청 URL 전체에 대해 검사) — 순서대로 매칭한다.
 *  - char-combo: 기본 조합을 뺀 통짜 인형 조합
 *  - room / stage: 직업별 실내 배경 · 무대 배경 (room-shell.jpg 는 핵심)
 *  - job-folder: 핵심 폴더(img·growth·furniture·room·char-v032)와 마을 동물(vet/animal-*)을 뺀
 *    모든 assets 하위 폴더 = 직업 폴더
 * 어느 규칙도 job 이름을 나열하지 않으므로, 새 직업 폴더 assets/<job>…/ 도 자동으로 걸린다.
 */
export const RUNTIME_CACHE_RULES: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  {
    id: 'char-combo',
    pattern: new RegExp(
      `/assets/char-v032/char-(?!(?:${coreComboGuard})\\.(?:mask\\.png|pe\\.png|pm\\.png|png)$)[^/]+\\.png$`,
    ),
  },
  { id: 'room', pattern: /\/assets\/room\/room-(?!shell\.)[^/]+\.jpg$/ },
  { id: 'stage', pattern: /\/assets\/img\/stage-[^/]+\.jpg$/ },
  { id: 'job-folder', pattern: /\/assets\/(?!(?:img|growth|furniture|room|char-v032|char|stage)\/)(?!vet\/animal-)[^/]+\/.+$/ },
];

/** 런타임 캐시 이름 접두사 — 빌드 해시(gitShort)를 뒤에 붙여 빌드마다 새 캐시를 쓴다(sw-custom.js 가 옛 빌드 캐시를 정리) */
export const RUNTIME_CACHE_PREFIXES = ['my-town-job-', 'my-town-char-'] as const;

export function runtimeCacheMatch(url: string): string | null {
  for (const r of RUNTIME_CACHE_RULES) if (r.pattern.test(url)) return r.id;
  return null;
}
