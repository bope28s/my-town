#!/usr/bin/env python3
"""마을 배경 상단 300px 상하 거울 반전 대칭 제거 — AI 생성 띠 합성 스크립트 (라운드11 후속 2).

배경: 라운드11 1차(`d53187c`)에서 2400×1600 지도 위로 300px(월드 y<0)를 연장할 때
      상단 띠(y 0..300)를 지도 윗부분(y 300..600)의 거울 반전 + 점진 블러로 채웠다.
      그 결과 뒤집힌 꽃집 울타리·`<>` 모양으로 꺾인 돌길·시냇물·거꾸로 선 나무가
      상하 대칭으로 보였다. 이 스크립트는 y≥300(플레이 영역, PLOT_LAYOUT·STREAM_POINTS·
      GROWTH_SCENERY 좌표 기준)을 그대로 보존하고, 상단 띠(y 0..300 + 블렌딩 겹침)만
      AI 이미지 편집(`images --edit`)으로 새로 만든 결과(asset-src/village-bg/raw/gen_top_*.png)
      를 정합·합성한다.

  · 왼쪽  생성 패널: x 0..840   (840×680)  — 좌측 확장 띠·꺾여 잘린 나무 2그루 윗부분 완성·초원
  · 가운데 생성 패널: x 760..2220 (1460×680) — 거울 꽃밭 울타리 제거, 돌길을 위로 자연 연장
  · 오른쪽 생성 패널: x 2130..3040 (910×680) — 시냇물을 위로 자연 연장, 대칭 성긴풀(스타버스트) 제거
  AI 입력은 기준 마스터(asset-src/backup/village-bg-3040x1900-pre-topfix.jpg)에서
  위 패널 좌표대로 잘라낸 크롭(y 0..680)을 `images --edit`에 넣은 것이고, AI 출력은
  입력 크롭과 같은 크기(픽셀 정합 유지)로 돌아와 호모그래피 보정이 필요 없다.
  패널끼리 겹치는 띠(760..840, 2130..2220)는 가로 페더로 섞고, y=294..320 구간만
  세로 페더로 아래 원본과 이어 붙인다(그 아래 y≥320은 원본 픽셀 그대로).
실행:

    python3 scripts/village_bg_top_symmetry_fix.py

산출물:
    asset-src/village-bg/village-bg-3040x1900-master.jpg  (quality 92)
    public/assets/img/village-bg.jpg                      (quality 84, progressive)
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, "asset-src", "backup", "village-bg-3040x1900-pre-topfix.jpg")
RAW = os.path.join(ROOT, "asset-src", "village-bg", "raw")
GEN_LEFT = os.path.join(RAW, "gen_top_left.png")
GEN_CENTER = os.path.join(RAW, "gen_top_center.png")
GEN_RIGHT = os.path.join(RAW, "gen_top_right.png")
MASTER = os.path.join(ROOT, "asset-src", "village-bg", "village-bg-3040x1900-master.jpg")
OUT_PUBLIC = os.path.join(ROOT, "public", "assets", "img", "village-bg.jpg")

WORLD_W, WORLD_H = 3040, 1900
TOP_H = 300            # 상단 거울 반전 띠 높이 (월드 y 0..300)
PANEL_H = 680          # AI 패널 높이 (y 0..680)
# 패널 좌표(x0, 폭) — 서로 겹쳐 가로 페더로 이어 붙인다
LEFT_X0, LEFT_W = 0, 840
CENTER_X0, CENTER_W = 760, 1460
RIGHT_X0, RIGHT_W = 2130, 910
# 가로 페더 구간(겹침 안쪽)
FEATHER_L0, FEATHER_L1 = 766, 834        # 왼쪽 → 가운데
FEATHER_R0, FEATHER_R1 = 2136, 2214      # 가운데 → 오른쪽
# 세로 페더: y≤294 는 AI, y 294..320 은 AI→원본, y≥320 은 원본 보존
SEAM_A, SEAM_B = 294, 320


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def load_panel(path: str, w: int) -> np.ndarray:
    arr = np.asarray(Image.open(path).convert("RGB"))
    assert arr.shape == (PANEL_H, w, 3), (path, arr.shape)
    return arr.astype(np.float32)


def build_ai_band() -> np.ndarray:
    """세 패널을 가로 페더로 이어 붙여 전폭(3040×680) 상단 띠를 만든다."""
    left = load_panel(GEN_LEFT, LEFT_W)
    center = load_panel(GEN_CENTER, CENTER_W)
    right = load_panel(GEN_RIGHT, RIGHT_W)

    xs = np.arange(WORLD_W, dtype=np.float32)
    w_left = 1.0 - smoothstep(FEATHER_L0, FEATHER_L1, xs)            # 0..766=1 → 834..=0
    w_center = smoothstep(FEATHER_L0, FEATHER_L1, xs) * (
        1.0 - smoothstep(FEATHER_R0, FEATHER_R1, xs)
    )
    w_right = smoothstep(FEATHER_R0, FEATHER_R1, xs)                 # 2136=0 → 2214..=1
    # 패널이 실제로 덮는 구간 밖은 0 으로 (합 = 1 유지 확인)
    w_left = np.where(xs < LEFT_X0 + LEFT_W, w_left, 0.0)
    w_center = np.where((xs >= CENTER_X0) & (xs < CENTER_X0 + CENTER_W), w_center, 0.0)
    w_right = np.where(xs >= RIGHT_X0, w_right, 0.0)
    wsum = w_left + w_center + w_right
    assert np.allclose(wsum, 1.0, atol=1e-4), float(wsum.min())

    band = np.zeros((PANEL_H, WORLD_W, 3), dtype=np.float32)
    for panel, x0, w in ((left, LEFT_X0, w_left), (center, CENTER_X0, w_center), (right, RIGHT_X0, w_right)):
        x_end = x0 + panel.shape[1]
        band[:, x0:x_end] += panel * w[x0:x_end][None, :, None]
    return band


def main() -> None:
    base = np.asarray(Image.open(BASE).convert("RGB"))
    assert base.shape == (WORLD_H, WORLD_W, 3), base.shape
    band = build_ai_band()

    # 세로 페더: y≤SEAM_A 는 AI, SEAM_A..SEAM_B 는 AI→원본, y≥SEAM_B 는 원본 보존
    yy = np.arange(PANEL_H, dtype=np.float32)
    w_ai = 1.0 - smoothstep(SEAM_A, SEAM_B, yy)
    out = base.astype(np.float32).copy()
    out[:PANEL_H] = base[:PANEL_H] * (1.0 - w_ai)[:, None, None] + band * w_ai[:, None, None]
    img = np.clip(np.rint(out), 0, 255).astype(np.uint8)

    # 검증 1: y≥SEAM_B(플레이 영역)는 원본과 픽셀 동일
    print("y>=%d 원본 보존(픽셀 동일):" % SEAM_B, np.array_equal(img[SEAM_B:], base[SEAM_B:]))
    blur = img.astype(np.float32)
    # 검증 2: 상단 띠 상하 거울 대칭 잔존 여부 — row y vs mirrored row 600-y (기존 0..300 반전 관계)
    def mirror_residual(arr: np.ndarray) -> float:
        a = arr.astype(np.float32)
        vals = [np.abs(a[y] - a[600 - y]).mean() for y in range(20, 280, 20)]
        return float(np.mean(vals))

    print("상단 상하 거울 대칭 잔존도(작을수록 대칭): before %.2f → after %.2f"
          % (mirror_residual(base[:600]), mirror_residual(img[:600])))
    # 검증 3: 상단 띠 세로 이음새(y 280..330) 행 방향 밝기 평균 단차
    row_mean = img.astype(np.float32)[250:360].mean(axis=(1, 2))
    dmax = float(np.abs(np.diff(row_mean)).max())
    print("y 250..360 행 밝기 평균 최대 단차: %.2f" % dmax)
    # 검증 4: 그라디언트 급변(세로 이음새) 확인
    gy = np.abs(np.diff(blur, axis=0)).mean(axis=(1, 2))
    print("세로 이음새 행 평균 그라디언트 y295..320:", [round(float(gy[y]), 2) for y in range(295, 321, 5)])

    os.makedirs(os.path.dirname(MASTER), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_PUBLIC), exist_ok=True)
    Image.fromarray(img).save(MASTER, "JPEG", quality=92, optimize=True)
    Image.fromarray(img).save(OUT_PUBLIC, "JPEG", quality=84, optimize=True, progressive=True)
    print("saved", os.path.relpath(MASTER, ROOT), os.path.getsize(MASTER) // 1024, "KB")
    print("saved", os.path.relpath(OUT_PUBLIC, ROOT), os.path.getsize(OUT_PUBLIC) // 1024, "KB")


if __name__ == "__main__":
    main()
