#!/usr/bin/env python3
"""v0.3.1 소프트 3D 파츠 원본 생성기 (`images` CLI 사용).

생성 대상 (asset-src/raw/):
  - 캐릭터 파츠(cp-*) : 얼굴형 3 · 눈 4 · 코 3 · 입 4 · 귀 3 · 헤어 앞/뒤 5 · 의상 6 · 몸 · 신발 · 소품 5
  - 제빵 그릇 4종(dish-sheet)
  - 러그 3종 원본(top-view, rug-*-top)
  - 앉는 가구 뒷모습 5종(*-back)

이후 `scripts/build_parts.py` 가 투명 PNG 로 가공해 public/assets/ 로 보낸다.

사용: python3 scripts/gen_char_parts.py [그룹|키 ...]
  그룹: core, hair, outfits, accessories, dishes, rugs, seats
  환경변수 FORCE=1 이면 기존 파일도 다시 생성.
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
    "soft 3D miniature clay toy style, matte handmade clay and soft felt texture, chunky rounded shapes, "
    "cozy storybook palette of cream #FAF5EA, sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, "
    "deep brown #554B45, soft warm studio lighting, clean simple forms, no outlines"
)
BG = (
    "isolated and centered on a flat solid warm cream background (#FAF5EA), no ground shadow, no text, no labels"
)
SKIN_BASE = "warm pale peach clay skin tone (#F2CFB3)"
HAIR_BASE = "warm chestnut brown (#8F6148) felt-clay color"

P = {}

# ── 얼굴·이목구비 (시트) ─────────────────────────────────────────────
P["cp-faces"] = (
    "A clean sprite sheet of three separate blank soft 3D clay doll heads (no hair, no eyes, no mouth, no nose, "
    "no eyebrows, no ears) arranged in a horizontal row of three, each head centered in its own third with generous "
    "empty space around it, nothing touching, straight front view, smooth " + SKIN_BASE + ", smooth matte handmade "
    "clay texture, soft studio lighting, no outlines, flat solid warm cream background (#FAF5EA), no ground shadow, "
    "no text, no labels. Left: a perfectly round circular head. Middle: a slightly taller smooth oval head with a "
    "gentle narrow chin. Right: a soft slightly wide rounded face with smooth full cheeks and a gently rounded chin, "
    "completely smooth surface with no bumps or dents."
)
P["cp-eyes"] = (
    "A clean sprite sheet of four separate pairs of soft 3D clay doll eyes with tiny eyebrows, for a cute clay "
    "miniature doll face, arranged in a 2x2 grid, each pair centered in its own quadrant with generous empty space, "
    "nothing overlapping or touching the middle lines, front view, glossy dark brown bead eyes, soft chestnut "
    "eyebrows, soft 3D miniature clay toy style, no face, no head, no skin, " + BG + ". "
    "Top-left: round shiny bead eyes with a tiny white highlight. "
    "Top-right: happy closed smiling eyes shaped like two upward-curving arcs. "
    "Bottom-left: big sparkly eyes with a tiny star-shaped highlight. "
    "Bottom-right: sleepy half-lidded eyes with soft eyelids."
)
P["cp-noses"] = (
    "A clean sprite sheet of three separate tiny soft 3D clay doll noses arranged in a horizontal row of three, "
    "each nose centered in its own third with generous empty space around it, nothing touching, front view, "
    + SKIN_BASE + ", no eyes, no mouth, no face, no head, soft 3D miniature clay toy style, no outlines, flat solid "
    "warm cream background (#FAF5EA), no ground shadow, no text, no labels. "
    "Left: a tiny round dot nose bump. Middle: a small round button nose with soft nostril dimples. "
    "Right: a very small subtle rounded button nose."
)
P["cp-mouths"] = (
    "A clean sprite sheet of four separate small soft 3D clay doll mouths arranged in a 2x2 grid, each mouth centered "
    "in its own quadrant with generous empty space, nothing overlapping or touching the middle lines, front view, "
    "soft dusty terracotta-rose clay color (#C96A63), no face, no head, no skin, soft 3D miniature clay toy style, "
    + BG + ". "
    "Top-left: a gentle curved smile. Top-right: a happy open smiling mouth with a small soft pink tongue. "
    "Bottom-left: a cute cat-shaped mouth made of two small curved arcs. "
    "Bottom-right: a wide happy grin showing a row of small white teeth."
)
P["cp-ears"] = (
    "A clean sprite sheet of three separate small soft 3D clay doll ears (single left ear each) arranged in a "
    "horizontal row of three, each ear centered in its own third with generous empty space around it, nothing "
    "touching, front view, " + SKIN_BASE + ", no head, no face, soft 3D miniature clay toy style, no outlines, "
    "flat solid warm cream background (#FAF5EA), no ground shadow, no text, no labels. "
    "Left: a round cute ear. Middle: a smaller dainty ear. Right: a slightly pointed elf-like ear."
)

# ── 머리카락 앞/뒤 파츠 ──────────────────────────────────────────────
HAIR_FRONT_HEAD = (
    "A single soft 3D clay doll hair FRONT piece only, made of soft matte felt-clay, " + HAIR_BASE + ": "
)
HAIR_FRONT_TAIL = (
    " shaped like a wig cap frame with a large empty oval opening in the middle where a doll face would show "
    "(the face area is completely open, showing the plain background), no head, no face, no eyes, no body, no ears, "
    "symmetrical front view, " + STYLE + ", no outlines, " + BG + "."
)
P["cp-hair-front-bob"] = (
    HAIR_FRONT_HEAD + "a cute bob hairstyle with straight bangs across the forehead and two rounded side locks "
    "curving inward at cheek level, full rounded top volume" + HAIR_FRONT_TAIL
)
P["cp-hair-front-short"] = (
    HAIR_FRONT_HEAD + "a cute short cropped hairstyle with side-swept bangs across the forehead, short fluffy top "
    "volume and small short side locks near the ears" + HAIR_FRONT_TAIL
)
P["cp-hair-front-ponytail"] = (
    HAIR_FRONT_HEAD + "a cute center-parted fringe with two soft curved bangs sweeping to the left and right, "
    "small side tufts near the ears and two tiny dusty-rose hair ties at the sides" + HAIR_FRONT_TAIL
)
P["cp-hair-front-bun"] = (
    "A single soft 3D clay doll hair FRONT piece only, made of soft matte felt-clay, " + HAIR_BASE + ": a neat "
    "smooth updo hairstyle pulled back with soft straight bangs across the forehead and sleek rounded top "
    "volume, two short side pieces ending at cheek level, shaped like a wig cap frame with a large empty oval "
    "opening in the middle where a doll face would show and COMPLETELY OPEN at the bottom (no strap, no loop "
    "under the chin, the opening continues down to the bottom edge of the hair), no head, no face, no eyes, no "
    "body, no ears, symmetrical front view, " + STYLE + ", no outlines, " + BG + "."
)
P["cp-hair-front-long"] = (
    HAIR_FRONT_HEAD + "long wavy hair with center-parted soft curved bangs and long flowing side locks that fall "
    "past the cheeks down to the shoulders" + HAIR_FRONT_TAIL
)

HAIR_BACK_HEAD = (
    "A single soft 3D clay doll hair BACK piece only, made of soft matte felt-clay, " + HAIR_BASE + ": a solid "
    "hair silhouette seen from the front, no head, no face, no opening, no body, no ears, symmetrical front view, "
    + STYLE + ", no outlines, " + BG + ". "
)
P["cp-hair-back-bob"] = (
    HAIR_BACK_HEAD + "A rounded bob hair mass that sits behind a doll head, rounded dome at the top and gently wavy "
    "ends curling inward at the bottom, medium size."
)
P["cp-hair-back-short"] = (
    HAIR_BACK_HEAD + "A compact short cropped hair mass that sits behind a doll head, a small smooth rounded dome "
    "with a short nape, slightly wider at the top and tucked in at the bottom."
)
P["cp-hair-back-ponytail"] = (
    HAIR_BACK_HEAD + "A pair of long soft drooping twin-tail pigtails hanging down on the left and right sides from "
    "a small rounded top hair mass, each pigtail a plump teardrop shape with curled ends, tied at the top."
)
P["cp-hair-back-bun"] = (
    HAIR_BACK_HEAD + "A neat rounded hair mass with a smooth round hair bun ball sitting on top center, the bun is "
    "a big round clay ball with a tiny swirl line, hair mass rounded around the head."
)
P["cp-hair-back-long"] = (
    HAIR_BACK_HEAD + "A long flowing wavy hair mass reaching below the shoulders, wide and soft with gentle wavy "
    "ends, rounded dome at the top."
)

# ── 몸 · 의상 · 신발 ─────────────────────────────────────────────────
P["cp-body"] = (
    "A soft 3D clay doll body below the neck only: a short slender neck, two simple arms hanging down relaxed at "
    "the sides slightly away from the body with small rounded mitten hands, and two straight simple legs standing "
    "together, " + SKIN_BASE + ", no clothes, no head, no face, no hair, symmetrical front view, " + STYLE +
    ", no outlines, " + BG + "."
)
P["cp-shoes"] = (
    "A pair of cute soft 3D clay doll shoes with white ankle socks, front view: two rounded Mary-Jane style clay "
    "shoes in soft dusty rose color (#D89393) each with a tiny cream button, short white ribbed socks sticking out "
    "above the shoes, empty shoes with no legs, no feet, no body, symmetrical front view, " + STYLE + ", no "
    "outlines, " + BG + "."
)

OUTFIT_HEAD = (
    "A single piece of empty soft 3D miniature clay doll clothing, front view, clothing only with no doll, no head, "
    "no arms, no legs, no hands, no mannequin, no hanger, made of soft matte clay-felt fabric, "
)
OUTFIT_TAIL = (
    " symmetrical front view, " + STYLE + ", no outlines, " + BG + "."
)
P["cp-outfit-dress"] = (
    OUTFIT_HEAD + "a long-sleeved knee-length A-line doll dress in soft dusty rose (#E8B6B5) with a cream rounded "
    "Peter Pan collar and a thin cream waist ribbon, gentle flared skirt" + OUTFIT_TAIL
)
P["cp-outfit-overalls"] = (
    OUTFIT_HEAD + "a cream long-sleeved shirt with soft dusty rose (#E8B6B5) pinafore overalls over it: a bib front "
    "with two shoulder straps, two small round cream buttons, a small cream front pocket, short overall legs"
    + OUTFIT_TAIL
)
P["cp-outfit-tee"] = (
    OUTFIT_HEAD + "a short-sleeved soft dusty rose (#E8B6B5) t-shirt with a cream round neckline and a tiny cream "
    "heart print on the chest, and matching darker dusty rose shorts" + OUTFIT_TAIL
)
P["cp-outfit-hoodie"] = (
    OUTFIT_HEAD + "a soft dusty rose (#E8B6B5) long-sleeved hoodie with a soft hood collar, two cream drawstrings "
    "and a front kangaroo pocket, and warm gray-brown shorts" + OUTFIT_TAIL
)
P["cp-outfit-baker_apron"] = (
    OUTFIT_HEAD + "a cream long-sleeved baker shirt with a soft dusty rose (#E8B6B5) apron tied over it: apron "
    "from chest to knees with neck straps, waist ties and a front pocket with a tiny round cookie peeking out, and "
    "warm dark taupe-brown trousers" + OUTFIT_TAIL
)
P["cp-outfit-baker_chef"] = (
    OUTFIT_HEAD + "a white double-breasted long-sleeved chef coat with two rows of three small dusty rose (#E8B6B5) "
    "buttons, a soft dusty rose neckerchief scarf at the collar, and warm gray-brown trousers, symmetrical front "
    "view, " + STYLE + ", no outlines, isolated and centered on a flat solid soft sage green background "
    "(#A8BCA1), no ground shadow, no text, no labels."
)

# ── 소품 5종 ─────────────────────────────────────────────────────────
SAGE_BG = "isolated and centered on a flat solid soft sage green background (#A8BCA1), no ground shadow, no text, no labels"
P["cp-acc-baker_hat"] = (
    "A single soft 3D clay miniature baker chef hat: a puffy white cloud-like toque with three big round soft "
    "puffs and a slightly banded base with a thin dusty rose (#E8B6B5) stripe, clearly separated from the "
    "background with soft warm shading along its edges, front view, no head, no face, no hair, soft 3D miniature "
    "clay toy style, matte handmade clay texture, chunky rounded shapes, soft warm studio lighting, no outlines, "
    + SAGE_BG + "."
)
P["cp-acc-beret"] = (
    "A single soft 3D clay miniature French beret: a puffy softly tilted round dusty rose (#E8B6B5) felt beret "
    "with a tiny stem on top and a slightly darker band at the bottom edge, tilted a little to the right, front "
    "view, no head, no hair, no face, " + STYLE + ", no outlines, " + BG + "."
)
P["cp-acc-hairpin"] = (
    "A single small soft 3D clay miniature flower hair clip: a cute butter-yellow five-petal flower with a round "
    "golden center, front view, no head, no hair, " + STYLE + ", no outlines, " + BG + "."
)
P["cp-acc-glasses"] = (
    "A single pair of cute round soft 3D clay eyeglasses: thin warm brown round frames with two round lenses with a "
    "soft pale blue glassy sheen and a gentle bridge, front view, no face, no head, " + STYLE + ", no outlines, "
    + BG + "."
)
P["cp-acc-bag"] = (
    "A single small soft 3D clay miniature crossbody satchel bag: a cute rounded square tan-brown (#C89A6E) "
    "leather satchel pouch with a flap and a tiny cream button, with ONE thin brown strap attached to the top-left "
    "corner of the pouch and going up diagonally to the LEFT in a short straight line (strap length about 1.6 "
    "times the pouch size), strap ends near the upper-left (it is not a loop, it does not continue past the bag), "
    "front view, no body, no person, soft 3D miniature clay toy style, matte handmade clay texture, chunky "
    "rounded shapes, soft warm studio lighting, no outlines, " + SAGE_BG + "."
)

# ── 제빵 그릇 4종 시트 (2x2) ────────────────────────────────────────
P["dish-sheet"] = (
    "A clean sprite sheet of four separate soft 3D miniature empty dishes for a bakery baking game, arranged in a "
    "2x2 grid (top-left, top-right, bottom-left, bottom-right), each dish centered in its own quadrant with "
    "generous empty space around it, nothing overlapping or touching the middle lines, every dish viewed from "
    "directly above (top-down flat lay view) with gentle 3D shading and no shadows, soft matte clay and ceramic "
    "miniature style, soft studio lighting, no outlines, no food on the dishes, flat solid soft sage green "
    "background (#A8BCA1), no text, no labels. "
    "Top-left: a smooth round matte ivory-white ceramic plate with a gently raised rim. "
    "Top-right: a matte ivory-white ceramic plate shaped like a flower with twelve soft scalloped petals around the "
    "edge and tiny raised dots on the petals. "
    "Bottom-left: a warm light-oak wooden cutting board, rounded rectangle with a small round handle hole at the "
    "upper right corner and visible soft wood grain. "
    "Bottom-right: a rounded-corner square matte ivory-white ceramic tray with a gently raised rim."
)

# ── 러그 3종 (정사각 탑뷰 → 2:1 마름모로 워프) ──────────────────────
RUG_HEAD = (
    "A single square soft 3D miniature pastel rug seen from directly above (flat top-down view), filling most of "
    "the frame as a neat square with slightly rounded soft edges, thick cozy knitted wool and soft felt texture "
    "with a clearly visible chunky braided woven border, soft studio lighting, no outlines, "
)
P["rug-flower-top"] = (
    RUG_HEAD + "cream ivory base (#FBF1DE) woven with a thick sage-green (#A8BCA1) border frame and one large "
    "dusty-rose five-petal flower with a butter-yellow round center in the middle, " + BG + "."
)
P["rug-star-top"] = (
    RUG_HEAD + "soft lavender base (#E9E2F6) woven with a slightly darker lavender (#C2B1DA) border frame, one big "
    "butter-yellow star in the center and several tiny butter-yellow cream stars scattered around, " + BG + "."
)
P["rug-rainbow-top"] = (
    RUG_HEAD + "warm cream base (#FAF3E4) woven with a wood-tan (#D6B99B) border frame and a soft pastel rainbow "
    "arch in dusty rose, butter yellow, sage green, sky blue and lavender with two small white fluffy clouds at "
    "the ends, " + BG + "."
)

# ── 앉는 가구 뒷모습 5종 (기존 앞모습 PNG 편집) ─────────────────────
SEAT_BACK_TAIL = (
    " Show the exact same object from directly behind: same size, same position, same soft 3D clay miniature "
    "style, same colors, same warm studio lighting. Keep it isolated on a flat solid warm cream background "
    "(#FAF5EA), no ground shadow, no text."
)
P["chair_pink_back"] = (
    "Edit this image: a dusty-rose upholstered armchair. Show the exact same chair viewed from behind: we see the "
    "smooth rounded back of the backrest, the back of the armrests and the wooden legs, seat hidden." + SEAT_BACK_TAIL
)
P["chair_mint_back"] = (
    "Edit this image: a sage-green upholstered wingback armchair with a cushion and wooden legs. Show the exact "
    "same chair viewed from directly behind: we see the smooth rounded back of the backrest, the back of the "
    "armrests (a hint of the cushion peeking from the side) and the wooden legs, seat hidden." + SEAT_BACK_TAIL
)
P["stool_back"] = (
    "Edit this image: a round sage-green padded tufted stool with wooden legs. Show the exact same stool viewed "
    "from behind on the opposite back diagonal: same size, same position, tufted padded seat with soft dimples "
    "and wooden legs." + SEAT_BACK_TAIL
)
P["sofa_back"] = (
    "Edit this image: a dusty-rose two-seat sofa with cream cushions. Show the exact same sofa viewed from behind: "
    "a smooth rounded sofa back with the back of the armrests and wooden legs, cushions hidden from behind."
    + SEAT_BACK_TAIL
)
P["bench_back"] = (
    "Edit this image: a light-oak wooden bench with dusty-rose and sage cushions. Show the exact same bench viewed "
    "from behind: the wooden backrest slats seen from the back, the tops of the cushions peeking out, wooden "
    "armrests and legs." + SEAT_BACK_TAIL
)

# 앉는 가구 앞모습 중 iso 시트 가장자리가 잘렸던 2종은 새 원본으로 교체 (build_parts.py 가 furniture/*.png 로 저장)
FRONT_STYLE = (
    ", soft 3D clay and felt miniature diorama style, cozy storybook palette, soft warm studio lighting, matte "
    "handmade clay texture, chunky rounded shapes, clean simple forms, no outlines, exact 2:1 isometric game "
    "object view (camera elevated 30 degrees, we see the front-left and front-right sides, consistent scale), "
    "no ground shadow, isolated and centered on a flat solid warm cream background (#FAF5EA), no text, no labels."
)
P["chair_mint"] = "A small sage-green upholstered armchair with a rounded back and wooden legs" + FRONT_STYLE
P["stool"] = "A small round sage-green padded tufted stool with wooden legs" + FRONT_STYLE

EDIT_KEYS = {"chair_pink_back", "chair_mint_back", "stool_back", "sofa_back", "bench_back"}
EDIT_SRC = {
    "chair_pink_back": "work/my-town/public/assets/furniture/chair_pink.png",
    "chair_mint_back": "work/my-town/asset-src/raw/chair_mint.png",
    "stool_back": "work/my-town/asset-src/raw/stool.png",
    "sofa_back": "work/my-town/public/assets/furniture/sofa.png",
    "bench_back": "work/my-town/public/assets/furniture/bench.png",
}
# chair_mint_back / stool_back 는 새 앞모습(raw)을 편집해 만든다

GROUPS = {
    "core": ["cp-faces", "cp-eyes", "cp-noses", "cp-mouths", "cp-ears", "cp-body", "cp-shoes"],
    "hair": [k for k in P if k.startswith("cp-hair-")],
    "outfits": [k for k in P if k.startswith("cp-outfit-")],
    "accessories": [k for k in P if k.startswith("cp-acc-")],
    "dishes": ["dish-sheet"],
    "rugs": ["rug-flower-top", "rug-star-top", "rug-rainbow-top"],
    "seats": ["chair_mint", "stool"] + [k for k in EDIT_KEYS],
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
            print("skip (exists)", k)
            continue
        out_rel = os.path.relpath(out, WS)
        cmd = ["images", P[k], "--out", out_rel]
        if k in EDIT_KEYS:
            cmd += ["--edit", EDIT_SRC[k]]
        t0 = time.time()
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:140]}")
        if r.returncode != 0:
            print(r.stderr[:300])


if __name__ == "__main__":
    main()
