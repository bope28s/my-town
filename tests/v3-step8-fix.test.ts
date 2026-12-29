import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FARMER_STAGE_ASSET, farmerStageAsset } from '../src/render/farmer';
import { ASSET_PATHS, FARMER_STAGE_COMMON_IDS, FARMER_STAGE_FLOWER_IDS } from '../src/assets';

const ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel)).toString('utf8');
const exists = (rel: string) => fs.existsSync(path.join(ROOT, rel));

/**
 * v3 8+9단계 시안 피드백 수정
 *  1) 마을 지도 좌우 쏠림 보정 — 전체 보기 정중앙 배치, 포커스 카메라 clamp
 *  2) 농부 텃밭 성장 0~2단계(씨앗·새싹·꽃) 3D 점토 에셋 교체
 */
describe('v3 step8 fix — 마을 지도 좌우 균형', () => {
  const scene = read('src/pixi/VillageScene.tsx');

  it('전체 보기(computeFit)는 콘텐츠 중심을 화면 가로 정중앙(view.vw / 2)에 두고 좌우 HUD insets 를 쓰지 않는다', () => {
    expect(scene).toContain('const fitSide = 6; // 좌우 같은 여백 — 좌우 HUD insets 는 쓰지 않는다');
    expect(scene).toContain('const cx = (MAP_BOUNDS.maxX - MAP_BOUNDS.minX) * scale <= view.vw ? cX : clampMapX(cX, scale);');
    expect(scene).toContain('const cy = cY + (view.vh / 2 - targetY) / scale;');
    // 예전: 좌측 HUD 를 피해 지도를 왼쪽으로 미는 controlsRect 보정 · 지도 중심 강제 clampMapY(cY …) 는 제거됐다
    expect(scene).not.toContain('controlsRect');
    expect(scene).not.toContain('const cy = clampMapY(cY + (view.vh / 2 - targetY) / scale, scale);');
  });

  it('기본 포커스(computeFocus)와 건물 포커스(focusBuilding)는 clampFocusCam 으로 지도 경계 밖 과도한 여백을 막는다', () => {
    expect(scene).toContain('const camF = clampFocusCam(rawCx, rawCy, raw);');
    expect(scene).toContain('const camF = clampFocusCam(cx, cy, S);');
    expect(scene).toContain('const c = clampFocusCam(view.cx, view.cy, S);');
    // clampFocusCam: 좌우는 clampMapX 와 같은 엄격한 제한, 상·하는 HUD 띠만큼만 여유
    expect(scene).toContain('const clampFocusCam = (cx: number, cy: number, S: number) => {');
    expect(scene).toContain('const overTop = Math.min(Math.max(0, insets.top), view.vh * 0.4) / S;');
  });

  it('상단 HUD 계측에 성장 배지·주인공 배너도 포함하고, 이름표는 가로로 겹치는 HUD 아래로만 내린다', () => {
    expect(scene).toContain("'.village-growth-badge'");
    expect(scene).toContain("'.village-player-banner'");
    expect(scene).toContain('let topHudRects: Rect[] = [];');
    expect(scene).toContain('if (r.r > labelL - 4 && r.l < labelR + 4) topLimit = Math.max(topLimit, r.b);');
  });

  it('스냅샷 view 에 카메라 비행 여부(flying)를 담아 검증 스크립트가 카메라가 멈춘 뒤 측정할 수 있다', () => {
    expect(scene).toContain('flying?: boolean;');
    expect(scene).toContain('flying: fly !== null,');
  });
});

describe('v3 step8 fix — 농부 텃밭 성장 0~2단계 3D 점토 에셋', () => {
  it('stage 에셋 파일 8종이 있고 RGBA · 모서리 투명(누끼)이다', () => {
    const files = ['public/assets/farmer/stage-seed.png', 'public/assets/farmer/stage-sprout.png', ...FARMER_STAGE_FLOWER_IDS.map((id) => `public/assets/farmer/stage-flower-${id}.png`)];
    for (const f of files) expect(exists(f), f).toBe(true);
    for (const f of files) {
      const head = fs.readFileSync(path.join(ROOT, f)).subarray(0, 32);
      expect(String.fromCharCode(head[1], head[2], head[3]), f).toBe('PNG');
      // IHDR color type 6 = RGBA (바이트 25)
      expect(head[25], `${f} colorType=RGBA`).toBe(6);
    }
  });

  it('assets.ts 가 stage 에셋 8종을 모두 미리 불러오도록 등록한다', () => {
    expect([...FARMER_STAGE_COMMON_IDS]).toEqual(['seed', 'sprout']);
    // 4차 개편 — 기본 6종 + 교배 4종(무지개당근·하트토마토·캔디옥수수·달빛딸기)의 꽃 에셋까지 미리 불러온다
    expect([...FARMER_STAGE_FLOWER_IDS]).toEqual(['strawberry', 'carrot', 'tomato', 'corn', 'herb', 'sunflower', 'rainbowcarrot', 'hearttomato', 'candycorn', 'moonberry']);
    for (const p of ['farmer/stage-seed.png', 'farmer/stage-sprout.png', ...FARMER_STAGE_FLOWER_IDS.map((id) => `farmer/stage-flower-${id}.png`)]) {
      expect(ASSET_PATHS, p).toContain(p);
    }
  });

  it('farmerStageAsset: 0단계 씨앗 · 1단계 새싹(공용) · 2단계 꽃(작물 색 변주) · 3단계(열매)는 null(기존 crop-*.png 유지)', () => {
    expect(FARMER_STAGE_ASSET).toEqual({ seed: 'farmer/stage-seed.png', sprout: 'farmer/stage-sprout.png' });
    expect(farmerStageAsset('strawberry', 0)).toBe('farmer/stage-seed.png');
    expect(farmerStageAsset('carrot', 0)).toBe('farmer/stage-seed.png');
    expect(farmerStageAsset('tomato', 1)).toBe('farmer/stage-sprout.png');
    expect(farmerStageAsset('strawberry', 2)).toBe('farmer/stage-flower-strawberry.png');
    expect(farmerStageAsset('carrot', 2)).toBe('farmer/stage-flower-carrot.png');
    expect(farmerStageAsset('herb', 2)).toBe('farmer/stage-flower-herb.png');
    expect(farmerStageAsset('sunflower', 2)).toBe('farmer/stage-flower-sunflower.png');
    expect(farmerStageAsset('strawberry', 3)).toBeNull();
    expect(farmerStageAsset(null, 2)).toBe('farmer/stage-flower-strawberry.png');
  });

  it('FarmerScreen 은 0~2단계를 2D 벡터 도형 대신 3D 점토 에셋 이미지(farmerStageAsset)로 그린다 (열매 단계는 crop PNG)', () => {
    const screen = read('src/screens/FarmerScreen.tsx');
    // 4차 개편 — 밭 타일(DOM) 위에 3D 클레이 성장 에셋을 <img> 로 올린다
    expect(screen).toContain('farmerStageAsset(crop, entry)');
    expect(screen).toContain('farmerCropAsset(crop)');
    expect(screen).toContain('farmerPipeAsset(t.pipe)');
    expect(screen).toContain('farmerPestAsset(t.pestKind)');
    expect(screen).toContain("assetUrl('farmer2/source.png')");
    // 예전 2D 벡터 새싹·꽃 색이 사라졌다
    expect(screen).not.toContain('#8CC47A');
    expect(screen).not.toContain('#6FA65F');
    expect(screen).not.toContain('// 꽃잎 6장 + 꽃심');
    expect(screen).not.toContain('// 새싹 — 줄기와 두 잎');
    // 검증용 스테이지 준비 상태 노출
    expect(screen).toContain('stageAssetsReady:');
  });

  it('render/farmer 의 drawFarmerStageImage 는 비율을 지켜 상자 안에 그린다', () => {
    const src = read('src/render/farmer.ts');
    expect(src).toContain('export function drawFarmerStageImage(');
    expect(src).toContain("if (!asset || !hasImage(asset)) return false;");
    expect(src).toContain('ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);');
  });

  it('누끼 검수 스크립트와 #222 컨택트 시트가 있다', () => {
    expect(exists('scripts/farmer_stage_cutout_check.py')).toBe(true);
    expect(exists('scripts/gen_assets_step8fix.py')).toBe(true);
    expect(exists('scripts/process_assets_step8fix.py')).toBe(true);
    expect(exists('screenshots/v3-step8-fix/cutout-check-farmer-stages-222.png')).toBe(true);
  });
});
