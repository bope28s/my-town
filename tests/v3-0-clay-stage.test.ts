import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { minimatch } from 'minimatch';
import { ASSET_PATHS, CORE_ASSET_PATHS, RUNTIME_ASSET_PATHS, STAGE_ASSET_PATHS, STAGE_CLAY_ASSET_IDS } from '../src/assets';
import { PRECACHE_GLOBS, isRuntimeAssetPath, runtimeCacheMatch } from '../src/pwa/assetPolicy';

const ROOT = process.cwd();
const read = (p: string) => String(fs.readFileSync(path.resolve(ROOT, p)));
const codeOnly = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const matchesPrecache = (assetPath: string) => PRECACHE_GLOBS.some((g) => minimatch(`assets/${assetPath}`, g));

/** 광장 무대 6종 — 예전 2D 도형 kind → 새 3D 클레이 PNG 경로 */
const STAGE_KIND_ASSETS: Record<string, string> = {
  balloon: 'stage/balloons.png',
  pennant: 'stage/garland.png',
  cakeTable: 'stage/party-table.png',
  giftBox: 'stage/gift-box.png',
  banner: 'stage/stage-banner.png',
  lantern: 'stage/lantern.png',
};

describe('v3.0-clay-stage: 광장 무대 3D 클레이 소품 6종 교체', () => {
  it('6종 PNG 가 public/assets/stage 에 투명 배경 RGBA PNG 로 있다', () => {
    expect([...STAGE_CLAY_ASSET_IDS].sort()).toEqual(['balloons', 'garland', 'gift-box', 'lantern', 'party-table', 'stage-banner']);
    for (const id of STAGE_CLAY_ASSET_IDS) {
      const p = path.resolve(ROOT, 'public/assets/stage', `${id}.png`);
      expect(fs.existsSync(p), p).toBe(true);
      const buf = fs.readFileSync(p);
      // PNG 시그니처 + IHDR color type 6(RGBA — 알파 채널 있는 투명 배경 PNG)
      expect(Array.from(buf.subarray(0, 8)).join(','), id).toBe('137,80,78,71,13,10,26,10');
      expect(buf.subarray(25, 26)[0], id).toBe(6);
      expect(buf.length, id).toBeGreaterThan(20_000);
      // 2배 해상도 표시(dpr 2)에서도 또렷하도록 최소 크기
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      expect(Math.max(w, h), id).toBeGreaterThanOrEqual(380);
    }
  });

  it('6종 모두 ASSET_PATHS·핵심 프리캐시에 들어가고 런타임 캐시 규칙엔 걸리지 않는다', () => {
    for (const p of STAGE_ASSET_PATHS) {
      expect(ASSET_PATHS).toContain(p);
      expect(CORE_ASSET_PATHS).toContain(p);
      expect(RUNTIME_ASSET_PATHS).not.toContain(p);
      expect(isRuntimeAssetPath(p), p).toBe(false);
      expect(matchesPrecache(p), `precache ${p}`).toBe(true);
      expect(runtimeCacheMatch(`https://my-town.example/assets/${p}`), `runtime ${p}`).toBeNull();
    }
    // 다른 직업 폴더 에셋은 여전히 런타임이고, stage 폴더만 핵심으로 옮겨졌다
    expect(isRuntimeAssetPath('baker/plate.png')).toBe(true);
    expect(runtimeCacheMatch('https://my-town.example/assets/baker/plate.png')).toBe('job-folder');
  });

  it('plazaStage — 6종 kind 를 3D 클레이 PNG Sprite 로 그리고, PNG 가 없을 때만 기존 2D 도형으로 폴백한다', () => {
    const code = codeOnly('src/pixi/plazaStage.ts');
    for (const [kind, asset] of Object.entries(STAGE_KIND_ASSETS)) {
      expect(code, kind).toMatch(new RegExp(`${kind}:\\s*\\{\\s*asset:\\s*'${asset.replace('/', '\\/')}'`));
    }
    expect(code).toContain("import { getImage, hasImage, residentComboReady } from '../assets'");
    expect(code).toContain('texFromImage');
    expect(code).toContain('function clayTextureOf');
    expect(code).toContain('hasImage(spec.asset)');
    // 클레이 Sprite 경로가 먼저고, 2D 폴백(propCanvas → drawTableauProp)은 그 뒤에만 있다
    const clayAt = code.indexOf("new Sprite(texFromImage(clay.img))");
    const fallbackAt = code.indexOf('const canvas = propCanvas(kind, hostKind, scale)');
    expect(clayAt).toBeGreaterThan(-1);
    expect(fallbackAt).toBeGreaterThan(clayAt);
    expect(code).toContain('drawTableauProp');
    // 소품마다 실제로 클레이 Sprite 로 그렸는지 meta 에 남긴다(검증·스크린샷용)
    expect(code).toContain("source?: 'clay' | '2d'");
    expect(code).toContain('meta.props.push({ kind, x, y, ...placed })');
    expect(code).toContain("return { source: 'clay', w, h, anchorY: clay.spec.anchorY, z: sp.zIndex }");
    expect(code).toContain("return { source: '2d' }");
  });

  it('reducedMotion·저녁 조명·광장 하단 배너 구조를 그대로 유지한다', () => {
    const code = codeOnly('src/pixi/plazaStage.ts');
    // reducedMotion 이면 둥실임·반짝임 자동 애니메이션을 생략
    expect(code).toMatch(/const animate = \(elapsed: number\) => \{\s*if \(reducedMotion\) return;/);
    // 저녁 별빛 장면의 따뜻한 바닥 빛무리·랜턴 불빛 유지
    expect(code).toContain("hostKind === 'birthday' ? 0xffe2b0 : 0xffe9a8");
    expect(code).toMatch(/place\('lantern', 826, 704, 0\.85, spin\)/);
    expect(code).toMatch(/place\('lantern', 1318, 704, 0\.85, spin\)/);
    // 풍선 묶음은 별빛 음악회(concert/festival)와 생일 파티(birthday) 모두에 놓인다
    expect((code.match(/place\('balloon'/g) ?? []).length).toBeGreaterThanOrEqual(4);
    // 한 컷(모달) 쪽 그리기와 광장 하단 배너 DOM 은 그대로
    expect(read('src/screens/VillageScreen.tsx')).toContain('data-testid="plaza-stage-banner"');
    expect(read('src/render/tableau.ts')).toContain("case 'balloon':");
  });
});
