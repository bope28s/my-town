#!/usr/bin/env python3
"""v3 8단계 — 작곡가(별빛 음악실) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-composer : 작곡가 가게(별빛 음악실) 건물 외관 (크림 배경 → 누끼)
 - shop-iso-composer : 음악실 가구 2×2 아이소메트릭 시트 (피아노 · 악보 진열대 · 작곡 책상 · 축음기/오르골 스탠드)
 - room-composer     : 음악실 실내 배경 (빈 방 셸)
 - room-composer-v2  : room-artist-v2 구도를 편집해 1005×655 로 맞춘 음악실 배경 (편집)
 - stage-composer    : 미니게임 무대 배경 (별빛 음악실 작업대)

실행: python3 scripts/gen_assets_step8.py [building|furniture|room|room-v2|stage ...]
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

STYLE = (
    "soft 3D clay and felt miniature diorama style, cozy storybook palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, soft lavender #C2B1DA, pale periwinkle "
    "#B5A8D6, warm butter-gold #F0D58C and deep brown #554B45, soft warm studio lighting, matte handmade "
    "clay texture, chunky rounded shapes, clean simple forms, no outlines"
)
TOY = (
    "soft matte clay miniature toy, chunky rounded 3D storybook toy, matte powdery clay texture, "
    "no shine, no gloss, pastel desaturated colors, cozy cream #FAF5EA lavender #C2B1DA wood #D6B99B "
    "butter-gold #F0D58C palette with a few sage and terracotta accents, soft warm studio lighting, no outlines"
)
ISO = " (2:1 isometric game object view)"

BUILDING_HEAD = (
    "A single charming tiny storybook shop building, soft 3D clay miniature diorama, cozy palette of cream #FAF5EA, "
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5 and deep brown #554B45, warm soft studio lighting, "
    "handmade matte clay texture, chunky rounded shapes, clean simple forms, no outlines. Front three-quarter view "
    "seen slightly from above (same angle as a toy dollhouse shop), cream plaster walls with warm wooden timber "
    "framing, a pitched tiled roof with a small brick chimney, a striped cream-and-pastel fabric awning, a big "
    "display window at the front-right side, an arched wooden front door on the front-left side, a plain BLANK "
    "hanging wooden signboard with no text mounted above the front door, a little stone step at the door, soft "
    "green bushes and small pastel flowers around the base. Entire building fully visible with margin, isolated on "
    "a flat solid warm cream background (#FAF5EA), soft contact shadow only under the building, no people, no "
    "animals, no text, no letters, no labels."
)

SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no labels, no people. "
)

P = {}

# ── 작곡가 건물 외관 (별빛 음악실) ─────────────────────────────────────
P["building-composer"] = (
    BUILDING_HEAD + " This one is a charming little music room and composition studio (starlight music room): a soft "
    "lavender-periwinkle tiled roof with a round little attic window glowing warm yellow and a small golden star "
    "finial on the ridge, cream plaster walls with warm wooden timber framing, a cream and soft lavender striped "
    "awning, a big arched display window at the front-right showing a tiny cream grand piano, a golden music note "
    "mobile and little star lights, a rounded arched wooden front door on the front-left with a little brass "
    "doorbell, a plain BLANK hanging wooden signboard with no text mounted clearly on the front wall above the front "
    "door, a little stone step at the door, a tiny hanging star lantern beside the door, a small potted pastel "
    "flower by the window, small green bushes and tiny flowers around the base."
)

# ── 음악실 가구 2×2 아이소메트릭 시트 ─────────────────────────────────
P["shop-iso-composer"] = (
    SHEET_HEAD
    + " IMPORTANT: absolutely no shadow anywhere — no cast shadow, no contact shadow, no drop shadow, no floor "
    "shading and no reflection under or around any object; every object floats on one perfectly uniform flat solid "
    "medium neutral gray #8E8E8E background right up to its own crisp clay edge. "
    + " Top-left: a cute upright piano with warm honey-wood and cream cabinet, soft lavender front panel, a row of "
    "black and white keys, a small sheet of music on the music stand and two tiny brass candle holders on top"
    + ISO + ". "
    " Top-right: a warm wooden sheet-music display rack with a slanted front holding rows of colorful little music "
    "books and rolled sheet music, a golden treble clef ornament on top" + ISO + ". "
    " Bottom-left: a charming wooden composing desk with blank cream sheet-music papers, a quill pen in a small ink "
    "pot, a little round desk lamp and a tiny wooden metronome" + ISO + ". "
    " Bottom-right: a vintage gramophone with a curvy brass horn on a little wooden cabinet, next to a tiny cream "
    "and lavender music box with a little golden crank" + ISO + "."
)

# ── 음악실 실내 배경 (빈 방 셸) ───────────────────────────────────────
P["room-composer"] = (
    "A tiny soft 3D clay miniature dollhouse cutaway room box: two back walls meeting in a corner (left wall and "
    "right wall, back corner near the top center) and a warm wooden floor seen as a diamond (front corner near the "
    "bottom center), viewed from above at about 30 degrees, the same camera angle and framing as a toy room-box "
    "diorama, the room box fills most of the frame with no roof. A cozy little music room: soft cream plaster "
    "walls with pale lavender wooden wainscot paneling along the bottom and thin honey-wood trim, a few tiny pinned "
    "sheet-music cards and little golden music note decorations on the wall, a warm honey-colored wooden plank "
    "floor, soft warm evening starlight mixed with a golden lamp glow from the upper left, the room is completely "
    "EMPTY with no furniture, no piano, no shelves, no table, no chairs, no rug, no people, " + STYLE + ", isolated "
    "on a plain solid warm cream background (#FAF5EA), soft shadow under the room box, no text, no labels."
)

# ── 음악실 실내 배경 v2 — room-artist-v2 구도(1005×655)를 편집 ─────────
P["room-composer-v2"] = (
    "Keep the exact same room box geometry, camera angle, framing, wall and floor perspective, lighting direction "
    "and overall composition unchanged. Change the decoration of this empty dollhouse room box into a cozy little "
    "composer's music room: repaint the wall wainscot paneling from sage green to soft pale lavender; replace the "
    "pinned painting cards on the left wall with a few tiny pinned sheet-music pages and small golden music-note "
    "and star wall decorations; keep the walls warm cream, the wooden trim and honey-wood plank floor the same; "
    "keep the room completely EMPTY with no piano, no furniture, no shelves, no table, no chairs, no rug, no "
    "people, no text, no letters, no labels. Soft 3D clay miniature diorama style, matte handmade clay texture, "
    "warm soft lighting."
)

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-composer"] = (
    "Wide soft 3D clay miniature music room backdrop for a composer's starlight music room: a clean warm honey-wood "
    "composing desk surface in the center foreground, softly blurred cream and pale lavender music room interior in "
    "the background with a big arched window showing a deep indigo starry night sky and a crescent moon, shelves of "
    "colorful music books, a cream grand piano silhouette, hanging golden star lanterns and little music-note "
    "mobiles, warm golden lamp light from the upper left, empty clean center table space with nothing on the table, "
    "" + STYLE + ", no people, no text, no labels, full-bleed, no border."
)

GROUPS = {
    "building": ["building-composer"],
    "furniture": ["shop-iso-composer"],
    "room": ["room-composer"],
    "room-v2": ["room-composer-v2"],
    "stage": ["stage-composer"],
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
        cmd = ["images", P[k], "--out", out_rel]
        if k == "room-composer-v2":
            base = os.path.join(RAW, "room-artist-v2.png")
            cmd = ["images", P[k], "--edit", os.path.relpath(base, WS), "--out", out_rel]
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:200]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:400], flush=True)


if __name__ == "__main__":
    main()
