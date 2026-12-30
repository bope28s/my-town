import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { minimatch } from 'minimatch';
import {
  ASSET_PATHS,
  CORE_ASSET_PATHS,
  RUNTIME_ASSET_PATHS,
  jobAssetPaths,
  residentComboPaths,
} from '../src/assets';
import {
  CORE_CHAR_COMBOS,
  PRECACHE_GLOBS,
  RUNTIME_CACHE_PREFIXES,
  isRuntimeAssetPath,
  jobIdOfAssetPath,
  runtimeCacheMatch,
} from '../src/pwa/assetPolicy';
import { CREW_LOOKS, defaultAppearanceForJob, defaultAppearanceForProtagonist } from '../src/domain/jobOutfit';
import { makeGuideResidents } from '../src/data/npc';

const ROOT = process.cwd();
const read = (p: string) => fs.readFileSync(path.resolve(ROOT, p)).toString('utf8');
const GROWABLE = ['baker', 'florist', 'vet', 'fashion', 'artist', 'farmer', 'composer', 'stargazer', 'teacher', 'hotelier'] as const;

/** dist 기준 글롭 글목록을 public/assets 기준 상대 경로에 맞춰 검사 */
function matchesPrecacheGlobs(assetPath: string): boolean {
  const distPath = `assets/${assetPath}`;
  return PRECACHE_GLOBS.some((g) => minimatch(distPath, g));
}

describe('직업별 지연 로딩 — 핵심 프리캐시 vs 직업별 런타임 캐시 정책', () => {
  it('모든 에셋이 핵심과 런타임으로 겹침 없이 한 번씩 나뉜다', () => {
    const core = new Set(CORE_ASSET_PATHS);
    const runtime = new Set(RUNTIME_ASSET_PATHS);
    expect(core.size + runtime.size).toBe(ASSET_PATHS.length);
    expect(ASSET_PATHS.every((p) => core.has(p) || runtime.has(p))).toBe(true);
    expect(CORE_ASSET_PATHS.every((p) => !runtime.has(p))).toBe(true);
    expect(CORE_ASSET_PATHS.every((p) => !isRuntimeAssetPath(p))).toBe(true);
    expect(RUNTIME_ASSET_PATHS.every((p) => isRuntimeAssetPath(p))).toBe(true);
  });

  it('핵심 에셋만 프리캐시 글롭에 정확히 걸리고, 런타임 에셋은 하나도 걸리지 않는다', () => {
    for (const p of CORE_ASSET_PATHS) expect(matchesPrecacheGlobs(p), `core ${p}`).toBe(true);
    for (const p of RUNTIME_ASSET_PATHS) expect(matchesPrecacheGlobs(p), `runtime ${p}`).toBe(false);
  });

  it('런타임 에셋은 모두 Workbox 런타임 캐시 규칙에 걸리고, 핵심 에셋은 어느 규칙에도 걸리지 않는다', () => {
    for (const p of RUNTIME_ASSET_PATHS) {
      expect(runtimeCacheMatch(`https://my-town.example/assets/${p}`), `runtime ${p}`).not.toBeNull();
    }
    for (const p of CORE_ASSET_PATHS) {
      expect(runtimeCacheMatch(`https://my-town.example/assets/${p}`), `core ${p}`).toBeNull();
    }
  });

  it('기본 크루 10명·안내 친구·주인공 기본 모습의 인형 조합은 핵심 프리캐시에 있다', () => {
    const core = new Set(CORE_ASSET_PATHS);
    for (const job of GROWABLE) {
      expect(CREW_LOOKS[job], job).toBeTruthy();
      for (const p of residentComboPaths(defaultAppearanceForJob(job))) expect(core.has(p), `${job} ${p}`).toBe(true);
    }
    for (const guide of makeGuideResidents('test-village')) {
      for (const p of residentComboPaths(guide.appearance)) expect(core.has(p), `guide ${guide.name} ${p}`).toBe(true);
    }
    for (const p of residentComboPaths(defaultAppearanceForProtagonist())) expect(core.has(p), `protagonist ${p}`).toBe(true);
    // 기본 조합은 캐릭터 런타임 규칙(부정 lookahead)에도 걸리지 않는다
    for (const combo of CORE_CHAR_COMBOS) {
      expect(runtimeCacheMatch(`https://my-town.example/assets/char-v032/char-${combo}.png`), combo).toBeNull();
      expect(runtimeCacheMatch(`https://my-town.example/assets/char-v032/char-${combo}.mask.png`), combo).toBeNull();
    }
  });

  it('기본이 아닌 인형 조합은 런타임 캐시로 내려받는다', () => {
    const runtime = new Set(RUNTIME_ASSET_PATHS);
    const combo = residentComboPaths({ hairStyle: 'bob', outfitStyle: 'shirt' });
    expect(combo).toEqual([
      'char-v032/char-bob-shirt.png',
      'char-v032/char-bob-shirt.mask.png',
      'char-v032/char-bob-shirt.pe.png',
      'char-v032/char-bob-shirt.pm.png',
    ]);
    for (const p of combo) {
      expect(runtime.has(p), p).toBe(true);
      expect(runtimeCacheMatch(`https://my-town.example/assets/${p}`), p).toBe('char-combo');
      expect(jobIdOfAssetPath(p)).toBeNull(); // 캐릭터 조합은 특정 직업 에셋 묶음에 넣지 않는다
    }
    // 알 수 없는 헤어·의상은 기본값( bob·dress )으로 안전하게 보정
    expect(residentComboPaths({ hairStyle: 'nope', outfitStyle: 'nope' })[0]).toBe('char-v032/char-bob-dress.png');
  });

  it('10개 직업 에셋이 미니게임 폴더 + 그 직업의 무대·방 배경으로 묶인다', () => {
    for (const job of GROWABLE) expect(jobAssetPaths(job).length, job).toBeGreaterThan(0);

    expect(jobAssetPaths('baker')).toContain('baker/plate.png');
    expect(jobAssetPaths('baker')).toContain('baker/bench-bg.jpg');
    expect(jobAssetPaths('baker')).not.toContain('florist/flower-rose.png');

    expect(jobAssetPaths('florist')).toEqual(expect.arrayContaining(['florist2/vase-tall.png', 'img/stage-florist.jpg', 'room/room-florist.jpg']));
    expect(jobAssetPaths('vet')).toEqual(expect.arrayContaining(['vet2/mortar.png', 'img/stage-vet.jpg', 'room/room-vet.jpg']));
    expect(jobAssetPaths('fashion')).toEqual(expect.arrayContaining(['fashion/base-dress.png', 'img/stage-fashion.jpg', 'room/room-fashion.jpg']));
    expect(jobAssetPaths('artist')).toEqual(expect.arrayContaining(['artist/pottery-wheel.png', 'artist2/kiln-closed.png', 'img/stage-artist.jpg', 'room/room-artist.jpg']));
    expect(jobAssetPaths('farmer')).toEqual(expect.arrayContaining(['farmer/stage-seed.png', 'farmer2/source.png', 'img/stage-farmer.jpg', 'room/room-farmer.jpg']));
    // 작곡가 미니게임은 그림 없이 캔버스로 그린다 — 무대·방 배경만 런타임
    expect(jobAssetPaths('composer').sort()).toEqual(['img/stage-composer.jpg', 'room/room-composer.jpg'].sort());
    // 신규 직업 ① 별지기 — 그릇·장식 참 폴더(assets/stargazer/) + 무대·방 배경
    expect(jobAssetPaths('stargazer')).toEqual(
      expect.arrayContaining([
        'stargazer/vessel-jar.png',
        'stargazer/vessel-mobile.png',
        'stargazer/vessel-lantern.png',
        'stargazer/charm-moon.png',
        'stargazer/charm-star.png',
        'stargazer/charm-cloud.png',
        'stargazer/charm-comet.png',
        'img/stage-stargazer.jpg',
        'room/room-stargazer.jpg',
      ]),
    );
    // 건물 외관(shop-stargazer.png)은 마을 핵심 표시 — img/*.png 프리캐시 글롭에 걸려 핵심이다
    expect(CORE_ASSET_PATHS).toContain('img/shop-stargazer.png');
    expect(jobAssetPaths('stargazer')).not.toContain('img/shop-stargazer.png');
    // 신규 직업 ② 교사 — 주인공·장소·소품 스티커 폴더(assets/teacher/) + 무대·방 배경
    expect(jobAssetPaths('teacher')).toEqual(
      expect.arrayContaining([
        'teacher/hero-dragon.png',
        'teacher/hero-rabbit.png',
        'teacher/hero-squirrel.png',
        'teacher/hero-cat.png',
        'teacher/place-cabin.png',
        'teacher/place-cloud.png',
        'teacher/place-train.png',
        'teacher/place-hill.png',
        'teacher/sticker-key.png',
        'teacher/sticker-star.png',
        'teacher/sticker-rainbow.png',
        'img/stage-teacher.jpg',
        'room/room-teacher.jpg',
      ]),
    );
    expect(CORE_ASSET_PATHS).toContain('img/shop-teacher.png');
    expect(jobAssetPaths('teacher')).not.toContain('img/shop-teacher.png');
    // 신규 직업 ③ 호텔리어 — 객실 테마·기본 소품·웰컴 기프트 폴더(assets/hotelier/) + 무대·방 배경
    expect(jobAssetPaths('hotelier')).toEqual(
      expect.arrayContaining([
        'hotelier/theme-sunny.png',
        'hotelier/theme-cloud.png',
        'hotelier/theme-forest.png',
        'hotelier/theme-sunset.png',
        'hotelier/prop-cake.png',
        'hotelier/prop-vase.png',
        'hotelier/prop-teacup.png',
        'hotelier/prop-cushion.png',
        'hotelier/prop-lamp.png',
        'hotelier/prop-teddy.png',
        'hotelier/gift-macaron.png',
        'hotelier/gift-herbtea.png',
        'hotelier/gift-starcookie.png',
        'hotelier/gift-flowerletter.png',
        'img/stage-hotelier.jpg',
        'room/room-hotelier.jpg',
      ]),
    );
    expect(CORE_ASSET_PATHS).toContain('img/shop-hotelier.png');
    expect(jobAssetPaths('hotelier')).not.toContain('img/shop-hotelier.png');
    // 호텔리어 가구 4종은 공용 furniture 폴더라 핵심 프리캐시에 들어간다
    for (const f of ['reception_desk', 'luggage_cart', 'lobby_sofa', 'key_rack']) {
      expect(CORE_ASSET_PATHS).toContain(`furniture/${f}.png`);
    }

    // 마을 앞마당 완치 동물은 마을 풍경용이라 핵심이다
    for (const a of ['cat', 'dog', 'rabbit']) expect(CORE_ASSET_PATHS).toContain(`vet/animal-${a}.png`);

    // 직업 묶음은 서로 겹치지 않고, 캐릭터 조합을 뺀 모든 런타임 에셋을 덮는다
    const grouped = GROWABLE.flatMap((j) => jobAssetPaths(j));
    expect(new Set(grouped).size).toBe(grouped.length);
    const nonCharRuntime = RUNTIME_ASSET_PATHS.filter((p) => !p.startsWith('char-v032/char-'));
    expect([...grouped].sort()).toEqual([...nonCharRuntime].sort());
  });

  it('앞으로 추가될 직업 폴더·무대·방 파일도 규칙 수정 없이 런타임 캐시에 걸린다', () => {
    for (const job of ['firefighter']) {
      expect(isRuntimeAssetPath(`${job}/sample.png`), job).toBe(true);
      expect(jobIdOfAssetPath(`${job}/sample.png`), job).toBe(job);
      expect(jobIdOfAssetPath(`${job}2/sample.png`), job).toBe(job);
      expect(runtimeCacheMatch(`https://my-town.example/assets/${job}/sample.png`), job).toBe('job-folder');
      expect(jobIdOfAssetPath(`img/stage-${job}.jpg`), job).toBe(job);
      expect(runtimeCacheMatch(`https://my-town.example/assets/img/stage-${job}.jpg`), job).toBe('stage');
      expect(jobIdOfAssetPath(`room/room-${job}.jpg`), job).toBe(job);
      expect(runtimeCacheMatch(`https://my-town.example/assets/room/room-${job}.jpg`), job).toBe('room');
      expect(jobAssetPaths(job), job).toEqual([]); // 아직 에셋을 등록하기 전에는 빈 목록(안전)
    }
  });

  it('vite 설정은 좁힌 프리캐시 글롭과 CacheFirst 런타임 캐시를 쓴다', () => {
    const vite = read('vite.config.ts');
    expect(vite).toContain('globPatterns: PRECACHE_GLOBS');
    expect(vite).toContain('runtimeCaching:');
    expect(vite).toContain("handler: 'CacheFirst'");
    expect(vite).toContain('RUNTIME_CACHE_RULES');
    expect(vite).toContain('injectSwBuildToken');
    expect(vite).toContain('skipWaiting: false');
    expect(vite).toContain("importScripts: ['sw-custom.js']");
    // 예전의 전체 프리캐시 글롭(모든 png·jpg)은 사라졌다
    expect(vite).not.toContain("globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,ico,woff2,ttf}']");
    // 빌드마다 새 런타임 캐시 이름을 쓰고, sw-custom.js 가 옛 빌드 캐시를 정리한다
    expect(read('public/sw-custom.js')).toContain('SKIP_WAITING');
    expect(read('public/sw-custom.js')).toContain('caches.delete');
    expect(RUNTIME_CACHE_PREFIXES).toEqual(['my-town-job-', 'my-town-char-']);
  });

  it('앱 로더는 핵심만 시작 시 불러오고, 직업·주민 조합은 필요할 때 지연 로딩한다', () => {
    const assets = read('src/assets.ts');
    expect(assets).toContain('loadLimited(CORE_ASSET_PATHS)');
    expect(assets).toContain('export function ensureJobAssets');
    expect(assets).toContain('export function ensureResidentAssets');
    expect(assets).toContain('export function prefetchJobAssets');
    expect(read('src/main.tsx')).toContain('preloadAssets()');
    // App 게이트가 화면별로 필요한 에셋·청크를 기다리고, 직업 화면은 React.lazy 로 나뉜다
    const app = read('src/App.tsx');
    expect(app).toContain('ScreenAssetsGate');
    for (const name of ['Baker', 'Florist', 'Vet', 'Fashion', 'Artist', 'Farmer', 'Composer', 'Stargazer', 'Teacher', 'Hotelier']) {
      expect(app).toContain(`lazy(() => import('./screens/${name}Screen'))`);
    }
    expect(app).toContain('data-testid="asset-loading"');
  });
});
