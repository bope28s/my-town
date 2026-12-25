#!/usr/bin/env python3
"""v3 8단계 재디자인 — 건물 외관 3종 + 실내 껍데기 3종 원본 생성 스크립트 (images CLI).

사용자 피드백(12-25):
 - "건물이 지도위에 떠있지? ... 스티커를 붙인 느낌이 아니라 실제 건물이 지어진것 처럼 보여야 해."
 - "화랑이랑 작곡가는 건물 외관이 빵집이랑 똑같은 거 같은데?? 실내 디자인은 왜 다 똑같고."

원본은 asset-src/raw/ 에 저장한다.
 - building-artist-v3  : 알록 화실 — 큰 격자 통유리 채광창 + 지붕 천창이 있는 비대칭 2층 아틀리에 (테라코타·크림)
 - building-composer-v3: 별빛 음악실 — 둥근 아치 입구·높은 아치 창·지붕 위 별빛 종탑이 있는 아치형 연주홀 (라벤더·크림·금빛)
 - building-farmer-v3  : 햇살 농장 — 기존 목재+유리 온실 지붕 형태는 유지하고 바닥 잔디 판/화단/울타리만 제거
 - room-artist-v3      : 화실 실내 껍데기 (room-shell.jpg 구도 유지 · 왼쪽 벽 통유리 채광창)
 - room-farmer-v3      : 농장 실내 껍데기 (왼쪽 벽 온실 유리창 + 원목 대들보)
 - room-composer-v3    : 음악실 실내 껍데기 (둥근 아치 창 + 벨벳 커튼 + 구석 단상)

배경은 모두 '평평한 단색 중성 회색 #8E8E8E · 그림자 없음' — 누끼(플러드필) 전용.
실내 3종은 기존 room-shell.jpg 를 --edit 기준으로 삼아 1005×655 좌표계(바닥 마름모)를 그대로 유지한다.

실행: python3 scripts/gen_assets_redesign.py [building|room|building-artist ...]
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
    "wood tan #D6B99B, deep brown #554B45, soft warm studio lighting, matte handmade clay texture, "
    "chunky rounded shapes, clean simple forms, no outlines"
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

P = {}
ARGS = {}

# ── 예술가: 알록 화실 (아틀리에) ────────────────────────────────────────
P["building-artist-v3"] = (
    BUILDING_BASE
    + "This one is a painter's atelier art studio, completely different silhouette from a small bakery — do NOT "
    "draw a bakery, no striped awning. A tall asymmetrical two-storey atelier cottage: the right two-thirds of "
    "the front facade is one enormous floor-to-ceiling arched glass curtain wall with a grid of warm honey-wood "
    "mullions and big panes, glowing with warm golden sunlight from inside, and behind the glass you can see a "
    "tiny wooden easel with a colorful flower painting, a small work table and hanging palettes; the left side "
    "of the facade is a cream plaster wall with terracotta-apricot timber framing and a small rounded wooden "
    "front door with a tiny glass pane; above is a steep terracotta-apricot tiled roof with a big slanted "
    "glass skylight panel set into the roof tiles and a small attic loft dormer with a round window; a warm "
    "brick chimney on the roof ridge; a plain BLANK hanging wooden signboard with no text mounted on the "
    "front wall above the door, a little stone doorstep at the door, a small round paint palette decoration "
    "and a few paint pots on the window sill; terracotta, cream and butter-yellow tones. "
    + FLAT_GRAY + "."
)

# ── 작곡가: 별빛 음악실 (아치형 연주홀) ────────────────────────────────
P["building-composer-v3"] = (
    BUILDING_BASE
    + "This one is a starlight music hall, a tiny arched concert hall, completely different silhouette from a "
    "small bakery — do NOT draw a bakery, no striped awning, no shop display window. A tall rounded concert "
    "hall building: cream plaster walls with soft lavender trim, a curved lavender-periwinkle tiled roof that "
    "rises to a small open bell tower on the roof with a glowing golden star finial, a tiny golden bell and a "
    "little crescent moon ornament; in the middle of the front facade is a tall grand round-arched entrance "
    "with a cream stone arch frame and arched wooden double doors; on each side of the entrance are tall "
    "narrow round-arched windows with cream stone frames, glowing warm golden yellow from inside with tiny "
    "star lights and little golden music-note ornaments; above the arched entrance a tiny curved balcony "
    "balustrade with a crescent moon decoration; a plain BLANK hanging wooden signboard with no text mounted "
    "nicely above the arched entrance; two small stone steps at the entrance; lavender, cream and golden "
    "accents. "
    + FLAT_GRAY + "."
)

# ── 농부: 기존 원본 편집 — 잔디 판·화단·울타리 제거 ─────────────────────
P["building-farmer-v3"] = (
    "Edit this picture of a cottage farm shop: keep the cottage building itself EXACTLY the same — the same "
    "cream plaster walls with warm wooden timber framing, the same terracotta tiled roof with the green-framed "
    "glass skylight panel, the same green-and-cream striped awning over the open produce window with the "
    "vegetable crates inside, the same arched wooden front door with the small hanging blank wooden signboard, "
    "the same little round window on the right side wall, the same brick chimney. Now REMOVE the entire "
    "grass-and-stone ground plate and everything standing on the ground around the building: remove the wooden "
    "garden fence on the left, both raised wooden planter beds with carrots and sprouts, the small wooden crate "
    "of vegetables leaning at the front corner, the hay bale, the sunflowers, the green bushes, the pink "
    "flowers and the stone patio. Only the cottage itself remains, with its small grey stone doorstep directly "
    "at the bottom of the door, and the bottom edge of the wooden walls and stone foundation meets a perfectly "
    "flat solid medium neutral gray background (#8E8E8E) directly. No grass, no lawn, no plants outside, no "
    "ground shadow, no cast shadow. Keep the same front three-quarter camera angle, the same size and position "
    "of the building in the frame, same soft 3D clay miniature style, no text, no letters, no labels."
)
ARGS["building-farmer-v3"] = ["--edit", os.path.join(RAW, "building-farmer.png")]

# ── 실내 껍데기 3종 (room-shell.jpg 구도 유지 · --edit) ─────────────────
ROOM_LOCK = (
    "Keep the room box geometry EXACTLY unchanged: same two back walls meeting at the same top corner, same "
    "wall height, same outer wall edges and wall thickness, same wooden plank floor diamond with the exact "
    "same four corners, same size and position in the frame, same camera angle and framing, same plain warm "
    "cream background and soft shadow under the room box. "
)

P["room-artist-v3"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a sunny painter's atelier art studio: on the LEFT wall, "
    "replace the plain wall with a huge floor-to-ceiling gridded glass studio window — a warm honey-wood lattice "
    "of big rectangular panes reaching from the baseboard to the top of the wall — with warm golden morning "
    "sunlight streaming in through the glass panes and a soft sunbeam glow; keep the RIGHT wall warm cream "
    "plaster with thin honey-wood trim, a soft terracotta-apricot wooden wainscot paneling along the bottom and "
    "a couple of tiny pinned pastel paint-swatch cards on it; keep the same warm honey-colored wooden plank "
    "floor unchanged. The room stays completely EMPTY: no easel, no table, no chairs, no rug, no furniture, "
    "no plants, no people, no text, no letters, no labels. Soft 3D clay miniature dollhouse style, matte "
    "handmade clay texture, warm soft lighting."
)
ARGS["room-artist-v3"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]

P["room-farmer-v3"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a sunny greenhouse farm workshop: on the LEFT wall, "
    "replace the plain wall with a big greenhouse glass wall — fresh sage-green painted wooden mullions framing "
    "rows of large glass panes from the baseboard to the top of the wall, with warm sunlight and soft green "
    "foliage glow through the glass; add warm honey-wood structural beams: a wooden corner post and thick "
    "wooden rafters/beams running along the top of the walls; keep the RIGHT wall warm cream plaster with "
    "sage-green wooden wainscot paneling along the bottom and thin honey-wood trim; keep the same warm "
    "honey-colored wooden plank floor unchanged. The room stays completely EMPTY: no shelves, no table, no "
    "chairs, no plants, no pots, no rug, no furniture, no people, no text, no letters, no labels. Soft 3D clay "
    "miniature dollhouse style, matte handmade clay texture, warm soft morning lighting."
)
ARGS["room-farmer-v3"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]

P["room-composer-v3"] = (
    ROOM_LOCK
    + "Change only the wall surfaces and decoration into a cozy little starlight concert-hall music room: on "
    "the LEFT wall, add three tall round-arched windows with cream stone arch frames and soft lavender velvet "
    "curtains tied to their sides, the windows glowing warm golden with a deep indigo starry night sky and a "
    "small crescent moon; in the BACK CORNER where the two walls meet, add a very low curved wooden performance "
    "stage — a shallow one-step quarter-round wooden dais hugging the corner, with a tiny golden crescent moon "
    "and star ornament on the wall above it; keep the RIGHT wall warm cream plaster with soft lavender wooden "
    "wainscot paneling along the bottom, thin honey-wood trim and a few tiny golden music-note ornaments; keep "
    "the same warm honey-colored wooden plank floor unchanged except for the corner dais. The room stays "
    "completely EMPTY of furniture: no piano, no shelves, no table, no chairs, no rug, no plants, no people, "
    "no text, no letters, no labels. Soft 3D clay miniature dollhouse style, matte handmade clay texture, warm "
    "golden starlight with a soft lamp glow."
)
ARGS["room-composer-v3"] = ["--edit", os.path.join(ROOT, "public", "assets", "room", "room-shell.jpg")]


GROUPS = {
    "building": ["building-artist-v3", "building-composer-v3", "building-farmer-v3"],
    "room": ["room-artist-v3", "room-farmer-v3", "room-composer-v3"],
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
        cmd = ["images", P[k], "--out", out_rel] + ARGS.get(k, [])
        t0 = time.time()
        r = subprocess.run(cmd, capture_output=True, text=True)
        print(f"{k}: rc={r.returncode} {time.time()-t0:.1f}s {r.stdout.strip()[:300]}", flush=True)
        if r.returncode != 0:
            print(r.stderr[:600], flush=True)


if __name__ == "__main__":
    main()
