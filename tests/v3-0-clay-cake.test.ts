import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { minimatch } from 'minimatch';
import {
  ASSET_PATHS,
  CORE_ASSET_PATHS,
  RUNTIME_ASSET_PATHS,
  STAGE_ASSET_PATHS,
  STAGE_CLAY_ASSET_IDS,
  STAGE_CLAY_CAKE_ASSET_IDS,
  TABLEAU_TOKEN_ASSET_IDS,
} from '../src/assets';
import { PRECACHE_GLOBS, isRuntimeAssetPath, runtimeCacheMatch } from '../src/pwa/assetPolicy';
import { TABLEAU_CLAY_TOKEN_ASSETS, tableauClayTokenAsset } from '../src/render/tableau';

const ROOT = process.cwd();
const read = (p: string) => String(fs.readFileSync(path.resolve(ROOT, p)));
const codeOnly = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const matchesPrecache = (assetPath: string) => PRECACHE_GLOBS.some((g) => minimatch(`assets/${assetPath}`, g));

/** v3.0 후속(clay cake) — 새 3D 클레이 PNG 3종 (생일 케이크 1 + 한 컷 대체 토큰 2) */
const NEW_ASSETS: Array<{ id: string; minDim: number; minBytes: number }> = [
  { id: 'birthday-cake', minDim: 380, minBytes: 40_000 },
  { id: 'token-baker', minDim: 300, minBytes: 20_000 },
  { id: 'token-composer', minDim: 300, minBytes: 20_000 },
];

describe('v3.0-clay-cake: 생일 파티 케이크·한 컷 빵/음표 토큰 3D 클레이 교체', () => {
  it('3종 PNG 가 public/assets/stage 에 투명 배경 RGBA PNG 로 있다', () => {
    expect([...STAGE_CLAY_CAKE_ASSET_IDS]).toEqual(['birthday-cake']);
    expect([...TABLEAU_TOKEN_ASSET_IDS].sort()).toEqual(['token-baker', 'token-composer']);
    for (const { id, minDim, minBytes } of NEW_ASSETS) {
      const p = path.resolve(ROOT, 'public/assets/stage', `${id}.png`);
      expect(fs.existsSync(p), p).toBe(true);
      const buf = fs.readFileSync(p);
      // PNG 시그니처 + IHDR color type 6(RGBA — 알파 채널 있는 투명 배경 PNG)
      expect(Array.from(buf.subarray(0, 8)).join(','), id).toBe('137,80,78,71,13,10,26,10');
      expect(buf.subarray(25, 26)[0], id).toBe(6);
      expect(buf.length, id).toBeGreaterThan(minBytes);
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      expect(Math.max(w, h), id).toBeGreaterThanOrEqual(minDim);
    }
  });

  it('3종 모두 ASSET_PATHS·핵심 프리캐시(assets/stage/*.png)에 들어가고 런타임 캐시 규칙엔 걸리지 않는다', () => {
    const newPaths = ['stage/birthday-cake.png', 'stage/token-baker.png', 'stage/token-composer.png'];
    for (const p of newPaths) {
      expect(STAGE_ASSET_PATHS).toContain(p);
      expect(ASSET_PATHS).toContain(p);
      expect(CORE_ASSET_PATHS).toContain(p);
      expect(RUNTIME_ASSET_PATHS).not.toContain(p);
      expect(isRuntimeAssetPath(p), p).toBe(false);
      expect(matchesPrecache(p), `precache ${p}`).toBe(true);
      expect(runtimeCacheMatch(`https://my-town.example/assets/${p}`), `runtime ${p}`).toBeNull();
    }
    // 기존 광장 무대 6종도 그대로 핵심 프리캐시
    expect([...STAGE_CLAY_ASSET_IDS]).toHaveLength(6);
    for (const id of STAGE_CLAY_ASSET_IDS) {
      expect(CORE_ASSET_PATHS).toContain(`stage/${id}.png`);
      expect(matchesPrecache(`stage/${id}.png`)).toBe(true);
    }
  });

  it('plazaStage — 생일 파티 테이블 위 2D 초 2개를 3D 클레이 케이크 Sprite 로 교체하고 PNG 가 없을 때만 2D 초로 폴백한다', () => {
    const code = codeOnly('src/pixi/plazaStage.ts');
    // 생일 케이크 클레이 소품 정의 + 배치
    expect(code).toMatch(/birthdayCake:\s*\{\s*asset:\s*'stage\/birthday-cake\.png'/);
    expect(code).toContain("place('birthdayCake', cx, cakeY, 1, null, false, cakeLift)");
    // 예전 2D 초 2개 배치(place('candle', ...))는 사라지고, PNG 없을 때만 2D 초 2개로 폴백
    expect(code).not.toMatch(/place\('candle'/);
    expect(code).toContain("if (kind === 'birthdayCake')");
    expect(code).toContain("propCanvas('candle', hostKind, scale * 0.85)");
    // 클레이 Sprite 경로가 먼저고, 2D 폴백은 그 뒤에만 있다
    const clayAt = code.indexOf('new Sprite(texFromImage(clay.img))');
    const fallbackAt = code.indexOf("if (kind === 'birthdayCake')");
    expect(clayAt).toBeGreaterThan(-1);
    expect(fallbackAt).toBeGreaterThan(clayAt);
    // 케이크는 파티 테이블 발밑 z 보다 위(식탁보 위)에 그린다 + 촛불 후광
    expect(code).toContain('const cakeLift = Math.max(0, tableFootZ - cakeY + 6)');
    expect(code).toContain('const glowSp = canvasSprite(cakeGlowCanvas(), 2)');
    expect(code).toContain('glowSp.zIndex = cakeY + cakeLift - 1');
    // 생일 파티에서 케이크·후광은 반짝임 목록에 들어가고 reducedMotion 이면 animate 가 일찍 반환한다
    expect(code).toMatch(/const animate = \(elapsed: number\) => \{\s*if \(reducedMotion\) return;/);
    expect(code).toContain('if (!reducedMotion) spin.push({ sp: glowSp, base: 0.62, phase: 1.7, y: glowY })');
    // 광장 무대 메타에 클레이 소품으로 기록
    expect(code).toContain('meta.props.push({ kind, x, y, ...placed })');
    expect(code).toContain("return { source: 'clay', w, h, anchorY: clay.spec.anchorY, z: sp.zIndex }");
  });

  it('tableau — 한 컷 빵집·작곡가 대체 토큰은 글자(빵·♪) 대신 3D 클레이 그림으로 그리고, 실작품이 있으면 실작품을 먼저 그린다', () => {
    const code = codeOnly('src/render/tableau.ts');
    expect(TABLEAU_CLAY_TOKEN_ASSETS).toEqual({ baker: 'stage/token-baker.png', composer: 'stage/token-composer.png' });
    expect(tableauClayTokenAsset('baker')).toBe('stage/token-baker.png');
    expect(tableauClayTokenAsset('composer')).toBe('stage/token-composer.png');
    expect(tableauClayTokenAsset('florist')).toBeNull();
    // makeTableauTokenCard 진입에서 클레이 그림을 먼저 확인 → 글자 스티커로 떨어지지 않는다
    expect(code).toMatch(/export function makeTableauTokenCard\(p: SavedTableauParticipant\): HTMLCanvasElement \{\s*const clayImg = clayTokenImageOf\(p\.jobId\);\s*if \(clayImg\) return makeClayTokenCanvas\(p, clayImg\);/);
    expect(code).toContain('function makeClayTokenCanvas(p: SavedTableauParticipant, img: HTMLImageElement): HTMLCanvasElement');
    expect(code).toContain('export function hasTableauClayToken(jobId: string): boolean');
    // 글자 글리프에서 빵·음표가 빠졌다(클레이 그림이 없더라도 '빵' 글자가 나오지 않는다)
    const glyphBlock = code.slice(code.indexOf('const glyph: Record<string, string> = {'), code.indexOf('};', code.indexOf('const glyph: Record<string, string> = {')));
    expect(glyphBlock).not.toContain('baker');
    expect(glyphBlock).not.toContain('composer');
    expect(glyphBlock).not.toContain('빵');
    expect(glyphBlock).not.toContain('♪');
    // 실작품 그림(raw)이 있으면 기존대로 실작품을 먼저 그리고, 대체 토큰은 else 에서만 그린다
    const rawAt = code.indexOf('const raw = opts.workCanvasOf ? opts.workCanvasOf(p) : null;');
    const tokenAt = code.indexOf('ctx.drawImage(makeTableauTokenCard(p), box.x, box.top, box.size, box.size)');
    expect(rawAt).toBeGreaterThan(-1);
    expect(tokenAt).toBeGreaterThan(rawAt);
    // 기존 스티커 톤·배치 코드(다른 직업 폴백)는 그대로 남아 있다
    expect(code).toContain("dropEllipse(ctx, 80, hasTitle ? 141 : 135, 52, 11, 0.34, '94, 62, 42')");
    // 클레이 토큰도 접지 그림자·이름표를 그대로 갖는다
    expect(code).toContain("dropEllipse(ctx, 80, hasTitle ? 117 : 138, 46, 10, 0.32, '94, 62, 42')");
  });

  it('TableauScene — 대체 토큰 중 클레이 그림으로 그려진 수를 data-clay-token-count 로 남긴다(검증용)', () => {
    const scene = read('src/components/TableauScene.tsx');
    expect(scene).toContain("import { renderTableauSceneCanvas, hasTableauClayToken } from '../render/tableau';");
    expect(scene).toContain('const clayTokenCount = composed.items.filter((it) => !workCanvasOf(it.participant) && hasTableauClayToken(it.participant.jobId)).length;');
    expect(scene).toContain('data-clay-token-count={clayTokenCount}');
    expect(scene).toContain('data-token-count={tokenCount}');
  });
});
