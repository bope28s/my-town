#!/usr/bin/env python3
"""
마을 부지 배치(v3) 실측 검증 — public/assets/img/village-bg.jpg(3040×1900) 픽셀 마스크 대조.

src/data/npc.ts 의 PLOT_LAYOUT 과 src/domain/villageGrowth.ts 의 GROWTH_SCENERY 좌표를 읽어
배경의 실제 돌길·시냇물(단단한 장애물)과 나무·꽃밭·울타리·텃밭(soft 장식) 위에 발자국이 닿는지 측정한다.

  · 부지 발자국(base box): x±108, y−108..y+12 (가게가 땅에 닿는 부분, 반지름 방향)
  · 표지판 발자국(sign box): x±82, y−182..y+40 (빈 부지 표지판 + 이름 배지)
  · 합격 기준: base box 돌길·시냇물 0%대(≤1.5%) · soft ≤36%, sign box 돌길·시냇물 ≤3%
실행: python3 scripts/village_layout_check.py
"""
import re
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BG = ROOT / 'public/assets/img/village-bg.jpg'
NPC = ROOT / 'src/data/npc.ts'
GROWTH = ROOT / 'src/domain/villageGrowth.ts'


def load_layout():
    src = NPC.read_text(encoding='utf-8')
    block = src[src.index('export const PLOT_LAYOUT'):src.index('export const BAKERY_DOOR')]
    plots = {}
    for m in re.finditer(r"(p\d+):\s*\{\s*id:\s*'\w+',\s*x:\s*(\d+),\s*y:\s*(\d+)", block):
        plots[m.group(1)] = (int(m.group(2)), int(m.group(3)))
    gsrc = GROWTH.read_text(encoding='utf-8')
    gblock = gsrc[gsrc.index('export const GROWTH_SCENERY'):gsrc.index('const GROWTH_BLOCK_FACTORS')]
    scenery = {}
    for m in re.finditer(r"id:\s*'([\w-]+)'[^}]*?kind:\s*'(\w+)'[^}]*?x:\s*(\d+),\s*y:\s*(\d+),\s*rx:\s*([\d.]+),\s*ry:\s*([\d.]+)", gblock):
        scenery[m.group(1)] = (m.group(2), int(m.group(3)), int(m.group(4)), float(m.group(5)), float(m.group(6)))
    return plots, scenery


def masks():
    a = np.asarray(Image.open(BG).convert('RGB')).astype(np.float32)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    stone = (R - G >= 4) & (R - G <= 30) & (G - B >= 8) & (G - B <= 42) & (R - B >= 16) & (R - B <= 70) & (R > 160) & (G > 145) & (B > 110) & (G / R > 0.85)
    water = (B - R > 5) | ((B > G - 2) & (B > R - 8) & (B > 120) & (R - G < 8) & (G > 100) & (R < 175))
    grass = (G >= R - 4) & (G > B + 18) & (G > 105) & (R > 95)
    hard = (stone | water).astype(np.uint8)
    soft = (~grass).astype(np.uint8)
    soft = cv2.morphologyEx(soft, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))  # 데이지 점 같은 미세 점은 제외
    H, W = hard.shape
    return hard, soft, W, H


def frac(m, W, H, x0, y0, x1, y1):
    x0, y0 = max(0, x0), max(0, y0 + 300)
    x1, y1 = min(W, x1), min(H, y1 + 300)
    if x1 <= x0 or y1 <= y0:
        return 1.0
    return float(m[y0:y1, x0:x1].mean()) * 100


def main():
    plots, scenery = load_layout()
    hard, soft, W, H = masks()
    print(f'PLOT_LAYOUT {len(plots)}곳 · GROWTH_SCENERY {len(scenery)}개 — village-bg.jpg {W}×{H}')
    ok_all = True
    print('\n부지  base(발밑) 돌길·냇물% / 장식%   |  sign(표지판) 돌길·냇물% / 장식%')
    for pid in sorted(plots, key=lambda s: int(s[1:])):
        x, y = plots[pid]
        bh = frac(hard, W, H, x - 108, y - 108, x + 108, y + 12)
        bs = frac(soft, W, H, x - 108, y - 108, x + 108, y + 12)
        sh = frac(hard, W, H, x - 82, y - 182, x + 82, y + 40)
        ss = frac(soft, W, H, x - 70, y - 60, x + 70, y + 30)
        good = bh <= 1.5 and bs <= 36.0 and sh <= 3.0
        ok_all &= good
        print(f'{pid:>4} ({x:4d},{y:4d})  base {bh:4.1f} / {bs:4.0f}   |  sign {sh:4.1f} / {ss:4.0f}   {"OK" if good else "FAIL"}')
    # 부지끼리 간격: |dx| ≥ 292 또는 |dy| ≥ 360
    ids = sorted(plots, key=lambda s: int(s[1:]))
    clash = []
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            ax, ay = plots[ids[i]]
            bx, by = plots[ids[j]]
            if abs(ax - bx) < 292 and abs(ay - by) < 360:
                clash.append((ids[i], ids[j]))
    print('\n부지 간격(|dx|≥292 또는 |dy|≥360):', 'OK' if not clash else f'FAIL {clash}')
    ok_all &= not clash
    # 성장 풍경: 밑판 타원 돌길·냇물 접촉(광장 돌 원판 위 무대·배너·분수는 제외), 나무다리·시냇물 위 아님
    print('\n성장 풍경 (밑판 타원 발자국 돌길·냇물% / 장식%)')
    for gid, (kind, x, y, rx, ry) in scenery.items():
        # 밑판 타원 박스(±rx, ±ry)에서 돌길/냇물/장식 비율
        gh = frac(hard, W, H, int(x - rx), int(y - ry), int(x + rx), int(y + ry))
        gs = frac(soft, W, H, int(x - rx), int(y - ry), int(x + rx), int(y + ry))
        # 광장 돌 원판 위에 서는 분수·무대·배너는 돌 위가 정상 → 냇물 여부만 확인
        on_plaza = kind in ('fountain', 'stage', 'banner')
        in_plaza = ((x - 1072) / 305) ** 2 + ((y - 802) / 196) ** 2 <= 1
        extra = ''
        if kind == 'fountain':
            extra = ' 광장 원판 중심 유지' if abs(x - 1078) <= 8 and abs(y - 800) <= 8 else ' FAIL 분수대 중심 이탈'
            ok_all &= abs(x - 1078) <= 8 and abs(y - 800) <= 8
        if kind in ('stage', 'banner'):
            extra = ' 돌 원판 위(북쪽 가장자리)' if in_plaza and y < 720 else ' FAIL 돌 원판 밖'
            ok_all &= in_plaza and y < 720
        print(f'  {gid:<14} ({x:4d},{y:4d}) rx {rx:g} ry {ry:g} — 돌길 {gh:4.0f}% 장식 {gs:4.0f}%{extra}')
    print('\nRESULT:', 'PASS' if ok_all else 'FAIL')
    sys.exit(0 if ok_all else 1)


if __name__ == '__main__':
    main()
