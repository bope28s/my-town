#!/usr/bin/env python3
"""v3 8+9단계 시안 피드백 수정 — 농부 텃밭 성장 0~2단계(씨앗 · 새싹 · 꽃) 3D 점토 에셋 원본 생성 (images CLI).

바구니 · 배경 · 다 자란 열매(crop-*.png)와 같은 소프트 3D 점토/미니어처 톤으로
성장 0~2단계를 그리기 위한 투명 배경 에셋 원본을 asset-src/raw/ 에 만든다.
 - farmer-stage-seed    : 씨앗 — 흙더미 + 씨앗 알갱이 + 갓 돋은 싹 끝 (단일 오브젝트)
 - farmer-stage-sprout  : 새싹 — 두 잎 새싹 + 작은 흙더미 (단일 오브젝트)
 - farmer-stage-flowers : 꽃 6종 3×2 시트 (딸기 · 당근 · 방울토마토 / 옥수수 · 허브 · 해바라기 — 작물 색 변주)

실행: python3 scripts/gen_assets_step8fix.py [seed|sprout|flowers ...]
존재하는 원본은 FORCE=1 이 아니면 건너뛴다.
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
RAW = os.path.join(ROOT, "asset-src", "raw")
os.makedirs(RAW, exist_ok=True)

TOY = (
    "soft matte clay miniature toy, chunky rounded 3D storybook toy, matte powdery clay texture, "
    "no shine, no gloss, pastel desaturated colors, cozy cream #FAF5EA sage #A8BCA1 wood #D6B99B "
    "dusty rose #E8B6B5 palette with a few warm butter-yellow and terracotta accents, soft warm studio "
    "lighting, no outlines"
)

P = {}

# ── 씨앗 (성장 0단계) ──────────────────────────────────────────────────
P["farmer-stage-seed"] = (
    "A single cute soft 3D clay miniature garden seed mound, flat front view facing the viewer, centered in the "
    "frame with generous empty space around it, chunky rounded shapes, " + TOY + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. The object: a small plump "
    "dome of dark chocolate-brown clay soil, with three chubby golden-cream teardrop seeds nestled in a little "
    "cluster on top of the mound, and one tiny fresh light-green clay sprout tip curling up from behind the seeds. "
    "Simple, clean, low and low-profile like a tiny planted seed mound."
)

# ── 새싹 (성장 1단계) ──────────────────────────────────────────────────
P["farmer-stage-sprout"] = (
    "A single cute soft 3D clay miniature young seedling sprout, flat front view facing the viewer, centered in "
    "the frame with generous empty space around it, chunky rounded shapes, " + TOY + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no labels. IMPORTANT: absolutely no shadow anywhere — no "
    "cast shadow, no contact shadow, no drop shadow, no floor shading and no reflection under, beside or behind "
    "the object; the object floats on one perfectly uniform flat solid medium neutral gray #8E8E8E background "
    "right up to its own crisp clay edge. The object: a short thick fresh-green clay stem growing up from a small "
    "dark chocolate-brown clay soil mound at its base, with two plump rounded sage-green leaves spreading left "
    "and right like a happy baby sprout, and one tiny lighter leaf bud in the middle. Clean simple silhouette, "
    "no flowers, no fruit."
)

# ── 꽃 6종 3×2 시트 (성장 2단계 — 작물 색 변주) ─────────────────────────
P["farmer-stage-flowers"] = (
    "A clean sprite sheet of six separate soft 3D clay miniature flowers arranged in a 3x2 grid (three in the top "
    "row, three in the bottom row), each flower centered in its cell with generous empty space around it, nothing "
    "overlapping, flat front view facing the viewer, chunky rounded shapes, " + TOY + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no ground shadow, no text, no labels. Every flower has the same "
    "simple chubby shape and size: a round five-petal blossom head with a round center, a short thick green clay "
    "stem and two small green leaves. "
    " Top-left: rosy strawberry-red petals with a butter-yellow round center. "
    " Top-middle: soft carrot-orange petals with a golden-yellow round center. "
    " Top-right: bright tomato-red petals with a pale butter-yellow round center. "
    " Bottom-left: butter-yellow corn petals with a warm orange round center. "
    " Bottom-middle: pale cream-white herb petals with a soft sage-green round center. "
    " Bottom-right: golden sunflower-yellow petals with a warm chocolate-brown seed center."
)

GROUPS = {
    "seed": ["farmer-stage-seed"],
    "sprout": ["farmer-stage-sprout"],
    "flowers": ["farmer-stage-flowers"],
}


def main():
    args = sys.argv[1:]
    keys = []
    if not args:
        keys = list(P.keys())
    else:
        for a in args:
            if a in GROUPS:
                keys.extend(GROUPS[a])
            elif a in P:
                keys.append(a)
            else:
                print("unknown key/group:", a)
                sys.exit(1)
    for k in keys:
        out = os.path.join(RAW, f"{k}.png")
        if os.path.exists(out) and os.environ.get("FORCE") != "1":
            print("skip (exists)", k, flush=True)
            continue
        out_rel = os.path.relpath(out, WS)
        t0 = time.time()
        r = subprocess.run(["images", P[k], "--out", out_rel], capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:200]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:400], flush=True)


if __name__ == "__main__":
    main()
