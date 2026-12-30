#!/usr/bin/env python3
"""신규 직업 ① 별지기(별빛 천문대) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-stargazer : 별빛 천문대 건물 외관 (회색 #8E8E8E 균일 배경 → 누끼)
 - shop-iso-stargazer : 천문대 가구 2×2 아이소메트릭 시트 (망원경 · 별지도 책상 · 별빛 진열대 · 천구의)
 - room-stargazer     : 천문대 실내 배경 (room-shell.jpg 편집 · 1005×655 구도 유지)
 - stage-stargazer    : 미니게임 무대 배경 (별빛 천문대 작업대)
 - vessel-jar         : 별빛 유리병 (3단계 그릇)
 - vessel-mobile      : 초승달 모빌 (3단계 그릇)
 - vessel-lantern     : 별 등불 (3단계 그릇)
 - charm-sheet        : 장식 참 2×2 시트 (달 · 별 · 구름 · 혜성)

실행: python3 scripts/gen_assets_stargazer.py [building|furniture|room|stage|vessels|charms ...]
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
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, soft lavender #C2B1DA, deep twilight indigo "
    "#3B3F7A, periwinkle #8E8FD8, warm butter-gold #F0D58C and deep brown #554B45, soft warm studio lighting, "
    "matte handmade clay texture, chunky rounded shapes, clean simple forms, no outlines"
)

FLAT_GRAY = (
    "isolated on a perfectly flat solid medium neutral gray background (#8E8E8E) with NO cast shadow, "
    "NO ground shadow, NO reflection, NO floor plate, NO grass lawn, NO grass base, NO bushes, NO flowers "
    "on the ground; the bottom edge of the building meets the flat gray background directly"
)

BUILDING_BASE = (
    "A single charming tiny storybook shop building, soft 3D clay miniature diorama, warm soft studio "
    "lighting, handmade matte clay texture, chunky rounded shapes, clean simple forms, no outlines. "
    "Front three-quarter view seen slightly from above (same angle as a toy dollhouse shop, we see the "
    "front facade and the right side wall), the entire building fully visible with margin, no people, "
    "no animals, no text, no letters, no labels. "
)

SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no labels, no people. "
    "IMPORTANT: absolutely no shadow anywhere — no cast shadow, no contact shadow, no drop shadow, no floor "
    "shading and no reflection under or around any object; every object floats on one perfectly uniform flat solid "
    "medium neutral gray #8E8E8E background right up to its own crisp clay edge. "
)

P = {}
ARGS = {}

# ── 별지기: 별빛 천문대 (둥근 돔 천문대) ─────────────────────────────────
P["building-stargazer"] = (
    BUILDING_BASE
    + "This one is a tiny stargazer's observatory, completely different silhouette from a bakery or a music hall — "
    "do NOT draw a bakery, no striped awning, no shop display window. A round little stone-and-plaster observatory "
    "tower: warm cream plaster walls with soft twilight indigo-blue wooden trim and plump stone corner quoins, "
    "crowned by a big plump deep indigo-blue dome roof with a wide open observing slit (a tall narrow slot in the "
    "dome) from which the shiny brass tip of a telescope pokes out, and tiny golden star dots painted on the dome, "
    "a little golden crescent moon finial on top of the dome; below the dome a cream stone ring cornice; on the "
    "front facade a tall rounded-arched wooden front door with a tiny brass star door knocker, fat cream stone arch "
    "around the door, and on each side of the door a small round window glowing warm golden yellow from inside with "
    "tiny star lights; a plain BLANK hanging wooden signboard with no text mounted nicely on the front wall above "
    "the door; a little brass star-and-crescent ornament above the door; two small stone steps at the door; deep "
    "twilight indigo, cream and brass-gold accents. " + FLAT_GRAY + "."
)

# ── 천문대 가구 2×2 아이소메트릭 시트 ──────────────────────────────────
P["shop-iso-stargazer"] = (
    SHEET_HEAD
    + " Top-left: a chunky brass stargazing telescope with a wide rounded tube and a small lens hood, mounted on a "
    "warm wooden tripod with three stout legs, a little brass finder scope and a golden star ornament on the tube"
    " (2:1 isometric game object view). "
    " Top-right: a cozy wooden star-chart desk with a cream star-map scroll spread on top, a small brass compass, a "
    "tiny glowing lantern and a little stack of star cards (2:1 isometric game object view). "
    " Bottom-left: a warm wooden display shelf with three shelves holding three glowing star jars in pastel glass "
    "(pale blue, pale pink, pale gold) with tiny golden star stoppers (2:1 isometric game object view). "
    " Bottom-right: a chunky brass celestial globe — a golden armillary sphere globe with rings on a warm wooden "
    "pedestal stand, with tiny star dots on the sphere (2:1 isometric game object view)."
)

# ── 천문대 실내 배경 (room-shell.jpg 구도 유지 · --edit) ─────────────────
ROOM_LOCK = (
    "Keep the room box geometry EXACTLY unchanged: same two back walls meeting at the same top corner, same "
    "wall height, same outer wall edges and wall thickness, same wooden plank floor diamond with the exact "
    "same four corners, same size and position in the frame, same camera angle and framing, same plain warm "
    "cream background and soft shadow under the room box. "
)
P["room-stargazer"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a cozy little stargazer's observatory room: on the LEFT "
    "wall, add two tall round-arched windows with cream stone arch frames and soft indigo velvet curtains tied to "
    "their sides, the windows showing a deep indigo starry night sky with a little crescent moon and scattered "
    "stars; on the RIGHT wall keep warm cream plaster with deep twilight indigo-blue wooden wainscot paneling "
    "along the bottom, thin honey-wood trim, a round brass star-and-crescent wall ornament and a couple of tiny "
    "pinned star-chart cards; keep the same warm honey-colored wooden plank floor unchanged. The room stays "
    "completely EMPTY of furniture: no telescope, no shelves, no table, no chairs, no rug, no plants, no people, "
    "no text, no letters, no labels. Soft 3D clay miniature dollhouse style, matte handmade clay texture, soft "
    "warm lantern glow with deep blue starlight."
)
ARGS["room-stargazer"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-stargazer"] = (
    "Wide soft 3D clay miniature observatory dome room backdrop for a stargazer's starlight observatory at night: "
    "a clean warm honey-wood work table surface in the center foreground, softly blurred cozy observatory interior "
    "in the background with a big arched dome opening showing a deep indigo starry night sky full of stars, a "
    "crescent moon and a soft milky way, a brass telescope silhouette standing by the opening, shelves with "
    "glowing star jars, hanging golden star lanterns and star-chart posters on the cream stone walls, warm golden "
    "lantern light from the upper left, empty clean center table space with nothing on the table, "
    + STYLE + ", no people, no text, no labels, full-bleed, no border."
)

# ── 3단계 그릇 3종 (회색 #8E8E8E 균일 배경 · 그림자 없음) ────────────────
VESSEL_BG = (
    " isolated on a perfectly flat solid medium neutral gray background (#8E8E8E), no shadow, no cast shadow, "
    "no reflection, no floor, no ground plate; the object floats on the flat gray background right up to its own "
    "crisp clay edge, centered with generous empty margin on all sides, no text, no labels, no people."
)
P["vessel-jar"] = (
    "A single soft 3D clay miniature craft object: a cute round frosted glass jar in pale periwinkle-sky blue "
    "matte clay, plump round belly, short narrow neck with a chunky cream cork stopper, a soft white rim "
    "highlight on the glass, a tiny brass star charm tag tied on the neck with a cream string, the inside of the "
    "jar is a soft empty pale glow (no stars, no contents inside), front view, " + STYLE + "." + VESSEL_BG
)
P["vessel-mobile"] = (
    "A single soft 3D clay miniature craft object: a plump golden crescent moon ornament (crescent opening "
    "upwards like a cradle) made of warm butter-gold clay with a small brass hanging ring at its top, and a thin "
    "short cream ribbon loop, nothing hanging underneath it yet — just the crescent moon topper of a nursery "
    "mobile, front view, " + STYLE + "." + VESSEL_BG
)
P["vessel-lantern"] = (
    "A single soft 3D clay miniature craft object: a round hanging star lantern, a chunky cream ceramic-and-brass "
    "little dome lantern with a big round pale glowing cream glass window in the center of its front, a curved "
    "brass ring hanger on top, a tiny golden star finial at the bottom, softly glowing warm butter-gold glass "
    "that is empty inside, front view, " + STYLE + "." + VESSEL_BG
)

# ── 장식 참 2×2 시트 (달 · 별 · 구름 · 혜성) ──────────────────────────
P["charm-sheet"] = (
    "A clean sprite sheet of four separate tiny soft 3D miniature hanging charm beads arranged in a 2x2 grid "
    "(top-left, top-right, bottom-left, bottom-right), each object centered in its quadrant with generous empty "
    "space around it, nothing overlapping or touching the middle lines, each with a tiny brass ring loop on its top "
    "so it can hang from a string, all at the same consistent scale, front view, no ground shadow, no cast shadow, "
    + STYLE + ", isolated on a perfectly flat solid medium neutral gray background (#8E8E8E), no text, no labels. "
    " Top-left: a little golden crescent moon charm. "
    " Top-right: a plump butter-gold five-pointed star charm. "
    " Bottom-left: a puffy cream-white little cloud charm. "
    " Bottom-right: a smiling little comet charm — a golden star head with a soft pastel pink-and-lavender tail."
)

GROUPS = {
    "building": ["building-stargazer"],
    "furniture": ["shop-iso-stargazer"],
    "room": ["room-stargazer"],
    "stage": ["stage-stargazer"],
    "vessels": ["vessel-jar", "vessel-mobile", "vessel-lantern"],
    "charms": ["charm-sheet"],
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
        cmd = ["images", P[k], "--out", out_rel] + ARGS.get(k, [])
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:300]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:600], flush=True)


if __name__ == "__main__":
    main()
