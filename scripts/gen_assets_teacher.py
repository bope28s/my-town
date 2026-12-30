#!/usr/bin/env python3
"""신규 직업 ② 교사(무지개 학교) 에셋 원본 생성 스크립트 (images CLI).

asset-src/raw/ 아래에 소프트 3D 점토·미니어처 톤 원본을 만든다.
 - building-teacher : 무지개 학교 건물 외관 (회색 #8E8E8E 균일 배경 → 누끼)
 - shop-iso-teacher : 학교 가구 2×2 아이소메트릭 시트 (칠판 · 동화 책꽂이 · 그림책 책상 · 인형극 무대)
 - room-teacher     : 학교 실내 배경 (room-shell.jpg 편집 · 1005×655 구도 유지)
 - stage-teacher    : 미니게임 무대 배경 (동화 공방 책상)
 - hero-sheet       : 1단계 주인공 인형 2×2 시트 (아기 용 · 달 토끼 · 모험 다람쥐 · 별 고양이)
 - place-sheet      : 1단계 장소 배경 2×2 시트 (숲속 오두막 · 구름 위 섬 · 밤하늘 열차 · 무지개 언덕)
 - sticker-sheet    : 2단계 소품 스티커 3×3 시트 (열쇠 · 별 · 우산 · 하트 · 편지 · 음표 · 랜턴 · 꽃 · 무지개)

실행: python3 scripts/gen_assets_teacher.py [building|furniture|room|stage|heroes|places|stickers ...]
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
    "sage green #A8BCA1, wood tan #D6B99B, dusty rose #E8B6B5, soft lavender #C2B1DA, "
    "warm butter yellow #F2B84B, sky blue #9CC4E4, soft coral #F29B7A and deep brown #554B45, "
    "soft warm studio lighting, matte handmade clay texture, chunky rounded shapes, clean simple forms, no outlines"
)

FLAT_GRAY = (
    "isolated on a perfectly flat solid medium neutral gray background (#8E8E8E) with NO cast shadow, "
    "NO ground shadow, NO reflection, NO floor plate, NO grass lawn, NO grass base, NO bushes, NO flowers "
    "on the ground; the bottom edge of the building meets the flat gray background directly"
)

BUILDING_BASE = (
    "A single charming tiny storybook school building, soft 3D clay miniature diorama, warm soft studio "
    "lighting, handmade matte clay texture, chunky rounded shapes, clean simple forms, no outlines. "
    "Front three-quarter view seen slightly from above (same angle as a toy dollhouse shop, we see the "
    "front facade and the right side wall), the entire building fully visible with margin, no people, "
    "no animals, no text, no letters, no numbers, no labels. "
)

SHEET_HEAD = (
    "A clean sprite sheet of four separate soft 3D miniature objects arranged in a 2x2 grid (top-left, top-right, "
    "bottom-left, bottom-right), each object centered in its quadrant with generous empty space around it, nothing "
    "overlapping or touching the middle lines. Every object is drawn in the same exact 2:1 isometric game view, "
    "aligned to a 2:1 isometric floor diamond (camera elevated 30 degrees, we see the front-left and front-right "
    "sides, consistent scale, consistent lighting), no ground shadow, " + STYLE + ", isolated on a flat solid "
    "medium neutral gray background (#8E8E8E), no text, no letters, no labels, no people. "
    "IMPORTANT: absolutely no shadow anywhere — no cast shadow, no contact shadow, no drop shadow, no floor "
    "shading and no reflection under or around any object; every object floats on one perfectly uniform flat solid "
    "medium neutral gray #8E8E8E background right up to its own crisp clay edge. "
)

P = {}
ARGS = {}

# ── 교사: 무지개 학교 (레인보우 아치가 있는 아담한 학교 건물) ──────────────
P["building-teacher"] = (
    BUILDING_BASE
    + "This one is a tiny rainbow schoolhouse, completely different silhouette from a bakery, an observatory or a "
    "music hall — no dome, no greenhouse, no striped awning, no shop display window. A two-story cream plaster "
    "schoolhouse with a plump coral-red tiled roof and warm butter-yellow wooden trim: the roof has a gentle wide "
    "gable and a tiny rainbow-striped flag waving on a little flagpole at the roof ridge; on the front facade a "
    "wide round-arched DOUBLE wooden front door painted warm butter-yellow with two little round windows, framed "
    "by a fat rainbow-colored arch band made of soft pastel clay stripes (rose, butter, mint, sky) curving over "
    "the door; above the rainbow arch a little open bell gable holding a small golden school bell and a tiny round "
    "school clock; on each side of the door a big round-arched classroom window glowing warm yellow from inside, "
    "with little wooden flower boxes of pastel clay flowers under the sills; a plain BLANK hanging wooden "
    "signboard with no text mounted nicely on the front wall beside the door (left of the door); two small cream "
    "stone steps at the door; a little rainbow garland of pastel clay pennants strung under the roofline; "
    "cream plaster, coral roof, butter yellow trim, pastel rainbow accents. " + FLAT_GRAY + "."
)

# ── 학교 가구 2×2 아이소메트릭 시트 ──────────────────────────────────────
P["shop-iso-teacher"] = (
    SHEET_HEAD
    + " Top-left: a chunky standing classroom chalkboard — a warm wooden A-frame easel holding a dark sage-green "
    "slate board with a little wooden chalk tray, two chalk sticks and a tiny pastel eraser (2:1 isometric game "
    "object view). "
    " Top-right: a low rounded warm-wood picture-book shelf with three shelves packed with plump colorful "
    "children's picture books (pastel spines in rose, butter, mint, sky), a tiny potted flower on top and a little "
    "star bookend (2:1 isometric game object view). "
    " Bottom-left: a cozy low warm-wood storybook desk with a big open picture book spread on top showing a "
    "simple clay rainbow and star picture, a tiny pastel hand-puppet and three crayons beside it (2:1 isometric "
    "game object view). "
    " Bottom-right: a tiny tabletop puppet theater stage — a small wooden story stage with plump coral-red velvet "
    "curtains pulled to the sides and a starry painted backdrop inside, a little storybook resting on the stage "
    "floor (2:1 isometric game object view)."
)

# ── 학교 실내 배경 (room-shell.jpg 구도 유지 · --edit) ─────────────────────
ROOM_LOCK = (
    "Keep the room box geometry EXACTLY unchanged: same two back walls meeting at the same top corner, same "
    "wall height, same outer wall edges and wall thickness, same wooden plank floor diamond with the exact "
    "same four corners, same size and position in the frame, same camera angle and framing, same plain warm "
    "cream background and soft shadow under the room box. "
)
P["room-teacher"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a cozy little rainbow school classroom: on the LEFT "
    "wall, a big soft sage-green chalkboard in a warm yellow wooden frame, with simple white chalk doodles of a "
    "sun, a star and a rainbow (no letters, no numbers), and below it deep butter-yellow wooden wainscot "
    "paneling; on the RIGHT wall warm cream plaster with a round red-rimmed school clock, a string of pastel "
    "rainbow pennant bunting along the top of the wall and a few pinned children's drawings (simple pictures of "
    "a flower, a star and a smiling sun — no letters); keep the same warm honey-colored wooden plank floor "
    "unchanged. The room stays completely EMPTY of furniture: no desks, no chairs, no bookshelf, no easel, no "
    "rug, no plants, no people, no text, no letters, no numbers, no labels. Soft 3D clay miniature dollhouse "
    "style, matte handmade clay texture, warm sunny afternoon light with pastel rainbow accents."
)
ARGS["room-teacher"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]

# ── 미니게임 무대 배경 ────────────────────────────────────────────────
P["stage-teacher"] = (
    "Wide soft 3D clay miniature classroom story-workshop backdrop for a little rainbow school's storybook "
    "craft table: a clean warm honey-wood work table surface in the center foreground, softly blurred cozy "
    "school classroom in the background with a big sage-green chalkboard with simple chalk doodles of a star, a "
    "sun and a rainbow (no letters), colorful pastel paper bunting, stacks of picture books, a cup of crayons "
    "and pencils, a big sunny round-arched window with pastel rainbow curtains and a little potted flower on "
    "the sill, warm golden afternoon light from the upper left, empty clean center table space with nothing on "
    "the table, " + STYLE + ", no people, no text, no letters, no labels, full-bleed, no border."
)

# ── 1단계 주인공 인형 2×2 시트 ────────────────────────────────────────
P["hero-sheet"] = (
    "A clean sprite sheet of four separate cute soft 3D clay miniature toy character figures arranged in a 2x2 "
    "grid (top-left, top-right, bottom-left, bottom-right), each character standing upright centered in its "
    "quadrant with generous empty space around it, nothing overlapping or touching the middle lines, front view, "
    "same consistent scale and lighting, each with a gentle smiling face and plump rounded clay body, "
    + STYLE + ", isolated on a perfectly flat solid medium neutral gray background (#8E8E8E), no cast shadow, no "
    "ground shadow, no reflection, no floor, no text, no labels. "
    " Top-left: a chubby baby dragon — soft mint-teal clay scales, cream belly, tiny round bat wings, two little "
    "pink horns and big friendly eyes. "
    " Top-right: a plump moon rabbit — cream-white clay bunny with long floppy ears, a tiny golden crescent-moon "
    "mark on its forehead and rosy cheeks. "
    " Bottom-left: an adventurous little squirrel — caramel-brown clay squirrel with a big fluffy curled tail, a "
    "tiny explorer hat and a little backpack. "
    " Bottom-right: a starry kitten — soft lavender-gray clay kitten with tiny golden star spots on its fur and a "
    "glowing star on the tip of its tail."
)

# ── 1단계 장소 배경 2×2 시트 ──────────────────────────────────────────
SCENE_SHARED = (
    "Each quadrant holds one complete rounded-corner square miniature clay diorama scene card centered in its "
    "quadrant with a clean margin of flat neutral gray (#8E8E8E) all around the card, no shadow, no people, no "
    "characters, no animals, no text, no letters, no labels, slightly elevated front view, full scene fills the "
    "card, " + STYLE + ". "
)
P["place-sheet"] = (
    "A clean sprite sheet of four separate soft 3D clay miniature storybook scene backgrounds arranged in a 2x2 "
    "grid (top-left, top-right, bottom-left, bottom-right). " + SCENE_SHARED
    + " Top-left: a cozy forest cottage — a little round wooden cabin with a red roof and a warm glowing window "
    "among plump clay trees, mushrooms and flowers, a winding path in front, soft afternoon light. "
    " Top-right: a tiny grassy island floating high above fluffy cream-white clouds, with a little round tree, a "
    "short wooden ladder and a tiny flag, clear light-blue sky behind. "
    " Bottom-left: a magical night-sky train — a cute round pastel steam train with glowing warm windows riding "
    "across a deep indigo starry sky among little clouds and a golden crescent moon. "
    " Bottom-right: a rainbow hill — a plump green hill with a big soft pastel rainbow arching over it, fluffy "
    "clouds and pastel flowers."
)

# ── 2단계 소품 스티커 3×3 시트 ────────────────────────────────────────
P["sticker-sheet"] = (
    "A clean sprite sheet of nine separate tiny soft 3D clay miniature story props arranged in a 3x3 grid (three "
    "rows, three columns), each object centered in its cell with generous empty space around it, nothing "
    "overlapping or touching the grid lines, all at the same consistent scale, front view, no ground shadow, no "
    "cast shadow, " + STYLE + ", isolated on a perfectly flat solid medium neutral gray background (#8E8E8E), "
    "no text, no letters, no labels. "
    " Row 1: a chunky golden key with a heart-shaped bow; a plump butter-gold five-pointed star; a cute coral-red "
    "umbrella with a curved wooden handle. "
    " Row 2: a plump blushing pink heart; a cream envelope sealed with a tiny pink heart; a glossy mint-blue music "
    "note. "
    " Row 3: a glowing warm lantern with a brass handle; a cute smiling daisy flower with pink petals; a tiny "
    "pastel rainbow arc with two puffy clouds."
)

GROUPS = {
    "building": ["building-teacher"],
    "furniture": ["shop-iso-teacher"],
    "room": ["room-teacher"],
    "stage": ["stage-teacher"],
    "heroes": ["hero-sheet"],
    "places": ["place-sheet"],
    "stickers": ["sticker-sheet"],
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
