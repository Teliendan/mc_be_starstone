"""Generate the Starstone neon letters: the optional pack starstone_letters_bp, their art in the shared starstone_rp
and their names in localization/catalog.json. Design and owner decisions: docs/NEON-LETTERS.md.

Run from anywhere:  python -B mods/starstone/tools/make_neon_letters.py
Then:               .\\mods localize build starstone ; .\\mods verify starstone

Per glyph (44): `tel_starstone:neon_<key>` in Starstone blue (item, recipe, drop; mount 12 x powered 2 = 24
permutations) and the hidden `tel_starstone:neon_<key>_dyed` (mount 12 x 16 dyes x powered 2 = 384). 17,952 in all,
paid only by worlds with the letters pack on. Art: a 5x7 font as 2x2-texel tubes (16 texels per block, owner
decision), tube fronts in the core colour, sides in the rim colour; one 16x16 texture per colour and power.
The glass sound is the block's own BP `minecraft:sound`; the shared RP's blocks.json holds no letter entry, because
with the pack off the Content Log warns about each one (1.26.65, 2026-12-03).
"""
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
WORKSPACE = MOD.parents[1]
sys.path.insert(0, str(WORKSPACE / "tools"))
sys.path.insert(0, str(WORKSPACE / "tools" / "formats"))
sys.path.insert(0, str(WORKSPACE / ".claude" / "skills" / "bedrock-blocks" / "scripts"))
import block_format  # noqa: E402
from localization import revision  # noqa: E402
from json_files import write_json  # noqa: E402  (the one JSON writer)

BP = MOD / "starstone_letters_bp"
RP = MOD / "starstone_rp"
CORE_BP = MOD / "starstone_bp"
PREFIX = "tel_starstone:neon_"
GROUP = "tel_starstone:itemGroup.name.neon_letters"
LOCALES = ("cs_CZ", "es_ES", "es_MX", "pt_PT", "pt_BR", "de_DE", "fr_FR", "pl_PL")
# Fixed pack identity: never regenerate (a new uuid is a different pack to every world).
BP_UUID, BP_MODULE_UUID = "6a1d3c52-8e47-4f0b-9b3e-2c5f7d18a964", "b83e9f21-4c6a-4d75-a0e2-91f4c3d5e7a8"


def write(path, data, indent=2):
    """New files: 2-space JSON. The shared RP files keep their 4-space layout (indent=4)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, str):
        path.write_text(data, encoding="utf-8", newline="\n")
    else:
        write_json(path, data, indent=indent, ensure_ascii=False)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


# --- glyphs: key, shown character, kind, braille cells (UEB dots; the last cell is the glyph's own) ---------------
LETTER_DOTS = {
    "a": "1", "b": "12", "c": "14", "d": "145", "e": "15", "f": "124", "g": "1245", "h": "125", "i": "24",
    "j": "245", "k": "13", "l": "123", "m": "134", "n": "1345", "o": "135", "p": "1234", "q": "12345",
    "r": "1235", "s": "234", "t": "2345", "u": "136", "v": "1236", "w": "2456", "x": "1346", "y": "13456",
    "z": "1356",
}
# One font for all 44 glyphs: 5 wide, 7 tall, one-pixel strokes, rounded corners cut, symbols centred.
FONT = {
    "a": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "b": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "c": [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
    "d": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    "e": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "f": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    "g": [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"],
    "h": ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "i": [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "j": ["..###", "...#.", "...#.", "...#.", "#..#.", "#..#.", ".##.."],
    "k": ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    "l": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "m": ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
    "n": ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
    "o": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "p": ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
    "q": [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
    "r": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "s": [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    "t": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "u": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "v": ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    "w": ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
    "x": ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
    "y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    "z": ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
    "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
    "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
    "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
    "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
    "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
    "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
    "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
    "colon": [".....", "..#..", "..#..", ".....", "..#..", "..#..", "....."],
    "exclamation": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
    "question": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
    "plus": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
    "hyphen": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
    "period": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
    "apostrophe": ["..#..", "..#..", ".....", ".....", ".....", ".....", "....."],
    "at": [".###.", "#...#", "#.###", "#.#.#", "#.###", "#....", ".###."],
}
SYMBOLS = [("colon", ":", ["25"]), ("exclamation", "!", ["235"]), ("question", "?", ["236"]),
           ("plus", "+", ["5", "235"]), ("hyphen", "-", ["36"]), ("period", ".", ["256"]),
           ("apostrophe", "'", ["3"]), ("at", "@", ["4", "1"])]
DIGIT_LETTER = dict(zip("1234567890", "abcdefghij"))
GLYPHS = [(k, k.upper(), "letter", [LETTER_DOTS[k]]) for k in "abcdefghijklmnopqrstuvwxyz"]
GLYPHS += [(d, d, "digit", ["3456", LETTER_DOTS[DIGIT_LETTER[d]]]) for d in "0123456789"]
GLYPHS += [(k, s, "symbol", cells) for k, s, cells in SYMBOLS]
assert len(GLYPHS) == 44 and set(FONT) == {k for k, *_ in GLYPHS}
# Must equal NEON_KEYS in starstone_bp/scripts/constants.js (tests/neonLetters.test.mjs compares them).
ORDER = [k for k, *_ in GLYPHS]


def cell_rows(dots):
    """2x3 braille grid, rows top/middle/bottom; left column dots 1-2-3, right 4-5-6. D = dust, g = glass pane."""
    return [("D" if str(r + 1) in dots else "g") + ("D" if str(r + 4) in dots else "g") for r in range(3)]


# --- colours ------------------------------------------------------------------------------------------------------
# Dye order = vanilla creative order and the state array order (white first = the dyed block's default).
DYES = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green", "cyan",
        "light_blue", "blue", "purple", "magenta", "pink"]
DYE_BASE = {
    "white": "f9fffe", "light_gray": "9d9d97", "gray": "474f52", "black": "1d1d21", "brown": "835432",
    "red": "b02e26", "orange": "f9801d", "yellow": "fed83d", "lime": "80c71f", "green": "5e7c16",
    "cyan": "169c9c", "light_blue": "3ab3da", "blue": "3c44aa", "purple": "8932b8", "magenta": "c74ebd",
    "pink": "f38baa",
}
# Lit (core, rim), tuned with the owner on probes v2-v5 (2026-11-30, Vibrant Visuals on): greys keep brightness
# steps; black is look 1 (dark tube, faint edge glow) with less violet than the probe.
LIT = {
    "starstone": ("bff5ff", "2aa6ff"),
    "white": ("ffffff", "dce6f0"), "light_gray": ("b8bcc0", "80868a"), "gray": ("70767a", "44494c"),
    "black": ("1a1726", "4e4878"), "brown": ("d8a070", "8a4e22"), "red": ("ff8a80", "ff2a1a"),
    "orange": ("ffc080", "ff7a10"), "yellow": ("fff6a0", "ffd820"), "lime": ("e0ff9a", "9cf020"),
    "green": ("7fcc6a", "237a14"), "cyan": ("a0fff4", "10d0c8"), "light_blue": ("c8f0ff", "50c0ff"),
    "blue": ("a8b0ff", "3a4cff"), "purple": ("d8a0ff", "9a30f0"), "magenta": ("ffa8f4", "f040e0"),
    "pink": ("ffd0e0", "ff8ab0"),
}
UNLIT_STARSTONE = ("24478a", "1a3263")  # ENERGY_OFF ramp of tools/starstone_art.py
GLOW = {"light_gray": 60, "gray": 30}  # Vibrant Visuals emissive (MERS green); others 115 (the Lamp)
# Lit black: a black tube whose top/left edge glows violet (owner, 2026-11-30: "now" 37324f was too dim next to the
# other colours; violet+ picked from renders). Only those edge texels are emissive, at the other colours' strength.
EDGE_LIGHT = {"black": "5a5290"}
EDGE_GLOW = 115
LIGHT = {"light_gray": 10, "gray": 7, "black": 2}  # light level when lit; others 12


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def scale(c, f):
    return tuple(min(255, round(x * f)) for x in c)


def tones(color, lit):
    if lit:
        return tuple(rgb(h) for h in LIT[color])
    if color == "starstone":
        return tuple(rgb(h) for h in UNLIT_STARSTONE)
    base = rgb(DYE_BASE[color])
    return scale(base, 0.5), scale(base, 0.32)


def texture_name(color, lit):
    return f"neon_{color}_{'on' if lit else 'off'}"


def lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def front_tones(core, rim):
    """Tube front: (light, shade) = the core and a core-rim mix, brighter first (black's core is the darker one)."""
    mid = tuple(round(a + (b - a) * 0.55) for a, b in zip(core, rim))
    return tuple(sorted((core, mid), key=lum, reverse=True))


# --- glyph shape: 2x2 texels per font pixel, smoothed diagonals, top/left light (owner pick "B smooth", 2026-11-30) ---
GLYPH_X, GLYPH_Z = 3, 1  # texel offset of the 10x14 glyph grid in the block (x east, z south; glyph top north)


def glyph_texels(rows):
    """Texels (x, y) of a glyph on its 10x14 grid. A diagonal step (two font pixels touching only at a corner) gets
    both texels beside the touching corner, so diagonals and cut corners read as one tube. Where two diagonal arms
    meet at a pixel (V, X, Y, W, M, Q; K's junction), the joins in the notch between the arms are left out:
    they filled it into a lump."""
    on = {(c, r) for r, row in enumerate(rows) for c, ch in enumerate(row) if ch == "#"}
    tex = {(2 * c + dx, 2 * r + dy) for c, r in on for dx in (0, 1) for dy in (0, 1)}
    joins = {}  # (pixel, arm direction) -> {"up": texel, "low": texel}; arms seen from both pixels of a pair
    for c, r in on:
        for dc in (-1, 1):
            if (c + dc, r + 1) in on and (c + dc, r) not in on and (c, r + 1) not in on:
                if dc == 1:  # "\": this pixel (2c+1, 2r+1) touches (2c+2, 2r+2)
                    pair = {"up": (2 * c + 2, 2 * r + 1), "low": (2 * c + 1, 2 * r + 2)}
                    joins[((c, r), "LR")], joins[((c + 1, r + 1), "UL")] = pair, pair
                else:  # "/": this pixel (2c, 2r+1) touches (2c-1, 2r+2)
                    pair = {"up": (2 * c - 1, 2 * r + 1), "low": (2 * c, 2 * r + 2)}
                    joins[((c, r), "LL")], joins[((c - 1, r + 1), "UR")] = pair, pair
    drop = set()
    for (c, r) in on:
        arms = {d: joins[((c, r), d)] for d in ("UL", "UR", "LL", "LR") if ((c, r), d) in joins}
        if "UL" in arms and "UR" in arms:  # V: notch above
            drop |= {arms["UL"]["up"], arms["UR"]["up"]}
        if "LL" in arms and "LR" in arms:  # inverted V: notch below
            drop |= {arms["LL"]["low"], arms["LR"]["low"]}
        if set(arms) == {"UR", "LR"}:  # "<" (K): notch to the right
            drop |= {arms["UR"]["low"], arms["LR"]["up"]}
        if set(arms) == {"UL", "LL"}:  # ">": notch to the left
            drop |= {arms["UL"]["low"], arms["LL"]["up"]}
    for pair in joins.values():
        tex |= {t for t in pair.values() if t not in drop}
    return tex


def glyph_light(tex):
    """Light from the top left: a top edge, or a left edge whose above-left texel is empty too (else the lower
    side of a "\\" step would light up and the diagonal would zig-zag). Everything else is shade."""
    return {(x, y) for x, y in tex if (x, y - 1) not in tex or ((x - 1, y) not in tex and (x - 1, y - 1) not in tex)}


def cover(cells):
    """Rectangles [x, y, w, h] covering a texel set: runs merged one way, then the other; the smaller cover wins."""
    if not cells:
        return []
    w = max(x for x, _ in cells) + 1
    h = max(y for _, y in cells) + 1
    rows = ["".join("#" if (x, y) in cells else "." for x in range(w)) for y in range(h)]
    cols = ["".join("#" if (x, y) in cells else "." for y in range(h)) for x in range(w)]
    by_rows = [[c, r, rw, rh] for r, c, rw, rh in rectangles(rows)]
    by_cols = [[x, y, xw, yh] for x, y, yh, xw in rectangles(cols)]  # a "row" here is column x, runs go down
    return min(by_rows, by_cols, key=len)


# --- RP: textures, item sprites, geometry, atlases, blocks.json -------------------------------------------------
def write_rp():
    tex_dir, item_dir = RP / "textures/tel/starstone/blocks/neon", RP / "textures/tel/starstone/items/neon"
    shutil.rmtree(tex_dir, ignore_errors=True)
    shutil.rmtree(item_dir, ignore_errors=True)
    terrain = read_json(RP / "textures" / "terrain_texture.json")
    terrain["texture_data"] = {k: v for k, v in terrain["texture_data"].items() if not k.startswith(PREFIX)}
    for color in ["starstone"] + DYES:
        for lit in (False, True):
            core, rim = tones(color, lit)
            light, shade = front_tones(core, rim)
            # Sides darker than the front, like every other colour: lit black's rim is its brighter tone, so its
            # sides take a darkened shade instead (owner, 2026-11-30).
            sides = rim if lum(rim) <= lum(shade) else scale(shade, 0.7)
            img = Image.new("RGBA", (16, 16), (*sides, 255))  # top-left 8x8 = front (light over shade), rest = sides
            for y in range(8):
                for x in range(8):
                    img.putpixel((x, y), (*(light if y < 4 else shade), 255))
            name = texture_name(color, lit)
            tex_dir.mkdir(parents=True, exist_ok=True)
            img.save(tex_dir / f"{name}.png")
            terrain["texture_data"]["tel_starstone:" + name] = {"textures": f"textures/tel/starstone/blocks/neon/{name}"}
            if lit and color in EDGE_LIGHT:
                light = rgb(EDGE_LIGHT[color])
                for y in range(4):
                    for x in range(8):
                        img.putpixel((x, y), (*light, 255))
                img.save(tex_dir / f"{name}.png")
                # Only the edge texels glow (MERS G); the dark body and sides stay unlit black in Vibrant Visuals.
                mers = Image.new("RGBA", (16, 16), (0, 0, 60, 0))
                for y in range(4):
                    for x in range(8):
                        mers.putpixel((x, y), (0, EDGE_GLOW, 60, 0))
                mers.save(tex_dir / f"{name}_mers.tga")
                pbr = name + "_mers"
            else:
                pbr = [0, GLOW.get(color, 115) if lit else 0, 60, 0]
            write(tex_dir / f"{name}.texture_set.json", {"format_version": "1.21.30", "minecraft:texture_set": {
                "color": name, "metalness_emissive_roughness_subsurface": pbr}})
    write(RP / "textures" / "terrain_texture.json", terrain, indent=4)

    # Item sprites: the placed glyph's front (same texels, light and shade) in lit Starstone blue, dark outline.
    items = read_json(RP / "textures" / "item_texture.json")
    items["texture_data"] = {k: v for k, v in items["texture_data"].items() if not k.startswith("tel_starstone:neon_")}
    (light, shade), edge = front_tones(*tones("starstone", True)), rgb("121f43")
    for key in ORDER:
        img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        tex = glyph_texels(FONT[key])
        lit_texels = glyph_light(tex)
        on = {(GLYPH_X + x, GLYPH_Z + y) for x, y in tex}
        for x, y in on:
            for nx in range(x - 1, x + 2):
                for ny in range(y - 1, y + 2):
                    if 0 <= nx < 16 and 0 <= ny < 16 and (nx, ny) not in on:
                        img.putpixel((nx, ny), (*edge, 255))
        for x, y in tex:
            img.putpixel((GLYPH_X + x, GLYPH_Z + y), (*(light if (x, y) in lit_texels else shade), 255))
        item_dir.mkdir(parents=True, exist_ok=True)
        img.save(item_dir / f"{key}.png")
        write(item_dir / f"{key}.texture_set.json", {"format_version": "1.21.30", "minecraft:texture_set": {
            "color": key, "metalness_emissive_roughness_subsurface": [0, 0, 200, 0]}})
        items["texture_data"][f"tel_starstone:neon_{key}"] = {"textures": f"textures/tel/starstone/items/neon/{key}"}
    write(RP / "textures" / "item_texture.json", items, indent=4)

    geometries = []
    # One cube per rectangle of light or shade front texels (a face takes one tone); sides all rim.
    up = {True: {"uv": [1, 1], "uv_size": [2, 2]}, False: {"uv": [1, 5], "uv_size": [2, 2]}}
    side = {"uv": [9, 9], "uv_size": [6, 6]}
    for key in ORDER:
        cubes = []
        tex = glyph_texels(FONT[key])
        lit_texels = glyph_light(tex)
        for is_light, cells in ((True, lit_texels), (False, tex - lit_texels)):
            for x, y, w, h in cover(cells):
                x0, z0 = GLYPH_X + x, GLYPH_Z + y  # world texels: x east, z south; the glyph top points north
                geo_x = -((x0 - 8) + w)  # block geometry renders x mirrored (bedrock-block-families)
                cubes.append({"origin": [geo_x, 0, z0 - 8], "size": [w, 1.5, h],
                              "uv": {"up": up[is_light], "north": side, "south": side, "east": side, "west": side}})
        geometries.append({
            "description": {"identifier": f"geometry.tel_starstone.neon_{key}", "texture_width": 16,
                            "texture_height": 16, "visible_bounds_width": 2, "visible_bounds_height": 2,
                            "visible_bounds_offset": [0, 0.5, 0]},
            "bones": [{"name": "glyph", "pivot": [0, 0, 0], "cubes": cubes}],
        })
    # One cube per line: pretty-printed, the ~770 cubes made a 1.1 MB file.
    parts = []
    for geo in geometries:
        bone = geo["bones"][0]
        cubes = ",\n".join("        " + json.dumps(c) for c in bone["cubes"])
        parts.append('  {"description": ' + json.dumps(geo["description"]) + ',\n   "bones": [{"name": '
                     + json.dumps(bone["name"]) + ', "pivot": ' + json.dumps(bone["pivot"]) + ', "cubes": [\n'
                     + cubes + "\n   ]}]}")
    write(RP / "models" / "blocks" / "starstone_neon.geo.json",
          '{"format_version": "1.21.0", "minecraft:geometry": [\n' + ",\n".join(parts) + "\n]}\n")

    blocks = read_json(RP / "blocks.json")
    blocks = {k: v for k, v in blocks.items() if not k.startswith(PREFIX)}  # letters sound through their BP
    write(RP / "blocks.json", blocks, indent=4)


def rectangles(rows):
    """Greedy merge: horizontal runs, then identical runs in the following rows. [row, col, width, height]."""
    runs = []
    for r, row in enumerate(rows):
        c = 0
        while c < len(row):
            if row[c] == "#":
                start = c
                while c < len(row) and row[c] == "#":
                    c += 1
                runs.append([r, start, c - start, 1])
            else:
                c += 1
    merged = []
    for run in runs:
        for m in merged:
            if m[1] == run[1] and m[2] == run[2] and m[0] + m[3] == run[0]:
                m[3] += 1
                break
        else:
            merged.append(run)
    return merged


# --- BP: blocks, items, loot, recipes, creative group ------------------------------------------------------------
# Wall: the support face (minecraft:block_face semantics). Floor/ceiling: up_/down_ + the direction the player
# faced; floor letters point their top away from the player, ceiling letters towards them (readable looking up).
ROTATION = {
    "north": [90, 180, 0], "south": [90, 0, 0], "east": [90, 90, 0], "west": [90, -90, 0],
    "up_north": [0, 0, 0], "up_east": [0, -90, 0], "up_south": [0, 180, 0], "up_west": [0, 90, 0],
    "down_north": [180, 0, 0], "down_east": [180, -90, 0], "down_south": [180, 180, 0], "down_west": [180, 90, 0],
}


def material(color, lit):
    return {"*": {"texture": "tel_starstone:" + texture_name(color, lit), "render_method": "alpha_test",
                  "face_dimming": not lit, "ambient_occlusion": 0 if lit else 1}}


def block_json(ident, key, colors, hidden):
    states = {"tel_starstone:mount": list(ROTATION)}
    if hidden:
        states["tel_starstone:color"] = colors
    states["tel_starstone:powered"] = [False, True]
    permutations = [{"condition": f"query.block_state('tel_starstone:mount') == '{m}'",
                     "components": {"minecraft:transformation": {"rotation": rot}}} for m, rot in ROTATION.items()]
    for color in colors:
        for lit in (False, True):
            comps = {"minecraft:material_instances": material(color, lit)}
            if lit:
                comps["minecraft:light_emission"] = LIGHT.get(color, 12)
            test = f"query.block_state('tel_starstone:powered') == {str(lit).lower()}"
            if hidden:
                test = f"query.block_state('tel_starstone:color') == '{color}' && " + test
            permutations.append({"condition": test, "components": comps})
    category = {"category": "none"} if hidden else {"category": "items", "group": GROUP}
    return {
        "format_version": block_format.CURRENT_FORMAT,
        "minecraft:block": {
            "description": {"identifier": ident, "menu_category": category, "states": states},
            "components": {
                "minecraft:geometry": f"geometry.tel_starstone.neon_{key}",
                "minecraft:material_instances": material(colors[0], False),
                "minecraft:selection_box": {"origin": [-8, 0, -8], "size": [16, 2, 16]},
                "minecraft:collision_box": block_format.collision([([-8, 0, -8], [16, 2, 16])], block_format.CURRENT_FORMAT),
                "minecraft:light_dampening": 0,
                "minecraft:destructible_by_mining": block_format.mining(0.3, block_format.CURRENT_FORMAT),
                "minecraft:destructible_by_explosion": {"explosion_resistance": 0.3},
                "minecraft:flammable": False,
                "minecraft:liquid_detection": {"detection_rules": [{
                    "liquid_type": "water", "can_contain_liquid": True, "on_liquid_touches": "no_reaction",
                    "stops_liquid_flowing_from_direction": [], "use_liquid_clipping": False}]},
                "minecraft:movable": {"movement_type": "popped"},
                "minecraft:sound": {"sound": "glass"},
                "minecraft:loot": f"loot_tables/tel/starstone/blocks/neon/{key}.json",
                "tel_starstone:surface": {},
                "minecraft:neighbor_change": {"neighbor_directions": ["all"]},
                # Gives no support to vanilla attachments (bedrock-blocks support-collision-properties.md, `stair`
                # shape; verified to hold with no traits).
                "minecraft:support": {"shape": "stair"},
                "tel_starstone:piston_support": {},
            },
            "permutations": permutations,
        },
    }


def write_bp():
    for sub in ("blocks", "items", "loot_tables", "recipes", "item_catalog"):
        shutil.rmtree(BP / sub, ignore_errors=True)
    core = read_json(CORE_BP / "manifest.json")
    write(BP / "manifest.json", json.dumps({
        "format_version": 2,
        "header": {"name": "pack.name", "description": "pack.description", "uuid": BP_UUID,
                   "version": core["header"]["version"], "min_engine_version": core["header"]["min_engine_version"]},
        "modules": [{"type": "data", "uuid": BP_MODULE_UUID, "version": [1, 0, 0]}],
        "dependencies": [{"uuid": core["header"]["uuid"], "version": core["header"]["version"]}],
    }, indent=4) + "\n")
    policy = {k: v for k, v in read_json(CORE_BP / "block_materials.json").items() if k != "blocks"}
    lamp = read_json(CORE_BP / "block_materials.json")["blocks"]["tel_starstone:lamp"]
    # The letters sound through BP minecraft:sound, not a shared-RP blocks.json entry (see the module docstring).
    lamp = json.loads(json.dumps(lamp))
    lamp["property_checks"].pop("RP:sound")
    lamp["property_checks"]["minecraft:sound"] = {
        "counterpart": "minecraft:redstone_lamp", "expected": {"sound": "glass"},
        "source": "reference/vanilla/current/resource_packs/vanilla/blocks.json"}
    # Vibrant Visuals light colour is set per block id (RP local_lighting.json), and a dyed letter's colour is a state.
    lamp["property_checks"]["RP:local_light"] = {
        "counterpart": "minecraft:redstone_lamp", "absent": True,
        "source": "local_lighting.json takes a block id, not a state, so a dyed letter cannot match its dye; plain and dyed letters "
                  "keep the standard colour alike (owner 2026-12-16, 1.26.70; Microsoft Learn 'Light Sources')."}
    policy["blocks"] = {}
    seen = {}
    for key, shown, kind, cells in GLYPHS:
        plain, dyed = PREFIX + key, PREFIX + key + "_dyed"
        write(BP / "blocks" / "neon" / f"{key}.json", block_json(plain, key, ["starstone"], False))
        write(BP / "blocks" / "neon" / f"{key}_dyed.json", block_json(dyed, key, DYES, True))
        policy["blocks"][plain] = policy["blocks"][dyed] = lamp
        # A dyed letter drops a plain one, like a dyed sign (owner 2026-11-29).
        write(BP / "loot_tables/tel/starstone/blocks/neon" / f"{key}.json", {"pools": [
            {"rolls": 1, "entries": [{"type": "item", "name": plain}]}]})
        write(BP / "items" / "neon" / f"{key}.json", {
            "format_version": block_format.CURRENT_FORMAT,
            "minecraft:item": {
                "description": {"identifier": plain, "menu_category": {"category": "items", "group": GROUP}},
                "components": {
                    "minecraft:icon": f"tel_starstone:neon_{key}",
                    "minecraft:display_name": {"value": f"tile.{plain}.name"},
                    "minecraft:block_placer": {"block": plain, "replace_block_item": True},
                },
            },
        })
        # Recipe (owner 2026-11-30): column 1 = the prefix, columns 2-3 = the glyph's braille cell fully filled
        # (dot = Starstone Dust, flat = glass pane); a Starstone Crystal bottom left; 4 per craft. Column 1 is the
        # right half of the braille prefix cell: @ (dot 4) top, + (dot 5) middle, the number sign (dots 3456) top and
        # middle (its bottom slot holds the crystal); empty for one-cell glyphs.
        cell = cell_rows(cells[-1])
        prefix = cells[0] if len(cells) == 2 else ""
        rows = [("D" if "4" in prefix else " ") + cell[0], ("D" if "5" in prefix else " ") + cell[1], "C" + cell[2]]
        pattern_key = {"D": {"item": "tel_starstone:dust"}, "g": {"item": "minecraft:glass_pane"},
                       "C": {"item": "tel_starstone:crystal"}}
        shape = tuple(rows)
        assert shape not in seen, (key, seen.get(shape))
        seen[shape] = key
        write(BP / "recipes" / "neon" / f"{key}.json", {
            "format_version": "1.26.50",
            "minecraft:recipe_shaped": {
                "description": {"identifier": f"tel_starstone:neon_{key}_recipe"},
                "tags": ["crafting_table"],
                "unlock": [{"item": "tel_starstone:crystal"}],
                "assume_symmetry": False,
                "pattern": rows,
                "key": pattern_key,
                "result": {"item": plain, "count": 4},
            },
        })
    write(BP / "block_materials.json", policy)
    # Own collapsible group in the Items tab, in ORDER (items[] order is the display order, probe 2026-11-30).
    write(BP / "item_catalog" / "crafting_item_catalog.json", {
        "format_version": "1.26.60",
        "minecraft:crafting_items_catalog": {"categories": [{
            "category_name": "items",
            "groups": [{"group_identifier": {"icon": PREFIX + "a", "name": GROUP},
                        "items": [PREFIX + k for k in ORDER]}],
        }]},
    })
    write_pack_icon()


def write_pack_icon():
    """The pack icon in the workspace house style: tools/make_letters_pack_icon.py (A, B, C on deepslate bricks)."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from make_letters_pack_icon import build
    build().convert("RGB").save(BP / "pack_icon.png")


# --- names: localization/catalog.json (all nine locales; generated wording, status ai-draft) ---------------------
NAME = {  # kind -> en_US, then LOCALES order; "{}" = the character
    "letter": ["Neon Letter {}", "Neonové písmeno {}", "Letra de neón {}", "Letra de neón {}", "Letra de néon {}",
               "Letra de neon {}", "Neonbuchstabe {}", "Lettre néon {}", "Neonowa litera {}"],
    "digit": ["Neon Digit {}", "Neonová číslice {}", "Dígito de neón {}", "Dígito de neón {}",
              "Algarismo de néon {}", "Algarismo de neon {}", "Neonziffer {}", "Chiffre néon {}", "Neonowa cyfra {}"],
    "symbol": ["Neon Symbol {}", "Neonový symbol {}", "Símbolo de neón {}", "Símbolo de neón {}",
               "Símbolo de néon {}", "Símbolo de neon {}", "Neonsymbol {}", "Symbole néon {}", "Neonowy symbol {}"],
}
GROUP_NAME = ["Neon Letters", "Neonová písmena", "Letras de neón", "Letras de neón", "Letras de néon",
              "Letras de neon", "Neonbuchstaben", "Lettres néon", "Neonowe litery"]
PACK_NAME = ["Starstone — Neon Letters", "Starstone — Neonová písmena", "Starstone — Letras de neón",
             "Starstone — Letras de neón", "Starstone — Letras de néon", "Starstone — Letras de neon",
             "Starstone — Neonbuchstaben", "Starstone — Lettres néon", "Starstone — Neonowe litery"]
PACK_DESCRIPTION = [
    "Optional neon letters, digits and symbols that light up on a Starstone network. Requires the Starstone packs.",
    "Volitelná neonová písmena, číslice a symboly, které svítí na síti Starstonu. Vyžaduje balíčky Starstone.",
    "Letras, dígitos y símbolos de neón opcionales que se encienden en una red de Starstone. Requiere los paquetes de Starstone.",
    "Letras, dígitos y símbolos de neón opcionales que se encienden en una red de Starstone. Requiere los paquetes de Starstone.",
    "Letras, algarismos e símbolos de néon opcionais que acendem numa rede de Starstone. Requer os pacotes Starstone.",
    "Letras, algarismos e símbolos de neon opcionais que acendem em uma rede de Starstone. Requer os pacotes Starstone.",
    "Optionale Neonbuchstaben, -ziffern und -symbole, die an einem Starstone-Netz leuchten. Benötigt die Starstone-Pakete.",
    "Lettres, chiffres et symboles néon facultatifs qui s'allument sur un réseau Starstone. Nécessite les packs Starstone.",
    "Opcjonalne neonowe litery, cyfry i symbole, które świecą w sieci Starstone. Wymaga pakietów Starstone.",
]
KIND_MEANING = {"letter": "capital letter", "digit": "digit", "symbol": "punctuation or symbol character"}


def entry(source, translations, context):
    e = {"source": source, "context": context, "placeholders": [], "translations": {}}
    return e, dict(zip(LOCALES, translations))


def set_entries(catalog, pack, entries):
    glossary = catalog.get("glossary")
    target = catalog["packs"].setdefault(pack, {"kind": "behavior" if pack.endswith("_bp") else "resource",
                                                "entries": {}})["entries"]
    for key, (e, texts) in entries.items():
        old = target.get(key)
        if old and all(old.get(k) == e[k] for k in ("source", "context", "placeholders")) and \
                all(old["translations"].get(loc, {}).get("text") == texts[loc] for loc in LOCALES):
            continue  # unchanged: keep its status and review
        fingerprint = revision(e, glossary)
        e["translations"] = {loc: {"text": texts[loc], "based_on": fingerprint, "status": "ai-draft"}
                             for loc in LOCALES}
        target[key] = e


def block_context(kind, shown, dyed):
    look = ("Same block after a dye was used on it (hidden variant); same name as the undyed one."
            if dyed else "Placeable block item.")
    return {
        "meaning": f"Neon sign block showing the {KIND_MEANING[kind]} '{shown}'. A thin glowing tube shape that "
                   f"lights up when its Starstone network has power. {look}",
        "location": "starstone_rp: inventory/block tooltip",
        "trigger": "Viewed in inventory, Creative inventory or recipe book.",
        "tone": "Clear Minecraft UI",
        "grammar": f"Standalone noun phrase ending with the character itself ('{shown}'); keep the character "
                   "exactly as written, last. No sentence punctuation.",
        "constraints": "Neon = the glowing sign tube. Keep the shown character unchanged and last.",
    }


def write_catalog():
    path = MOD / "localization" / "catalog.json"
    catalog = read_json(path)
    rp = {}
    for key, shown, kind, _ in GLYPHS:
        texts = [t.format(shown) for t in NAME[kind]]
        for dyed in (False, True):
            ident = PREFIX + key + ("_dyed" if dyed else "")
            rp[f"tile.{ident}.name"] = entry(texts[0], texts[1:], block_context(kind, shown, dyed))
    rp[GROUP] = entry(GROUP_NAME[0], GROUP_NAME[1:], {
        "meaning": "Name of the collapsible Creative inventory group holding every neon letter, digit and symbol.",
        "location": "starstone_rp: Creative inventory, Items tab, group header",
        "trigger": "Viewed when opening the Creative inventory with the letters pack on.",
        "tone": "Clear Minecraft UI", "grammar": "Plural noun phrase, title of a group.",
        "constraints": "Short; like vanilla group names."})
    set_entries(catalog, "starstone_rp", rp)
    pack_context = {
        "meaning": "Pack title or description for starstone_letters_bp, the optional neon letters pack of Starstone. "
                   "BP means behavior pack. Keep mod brands unchanged.",
        "location": "starstone_letters_bp: pack selection screen",
        "trigger": "Shown when the player views or uses this content.",
        "tone": "Clear Minecraft UI",
        "grammar": "Pack title or a complete description; localize pack type and descriptive words.",
        "constraints": "Preserve namespace IDs, commands, coordinates, color codes, placeholder order and lore "
                       "proper names. Action-bar labels must stay short; no assumed player gender.",
    }
    texts = {"pack.name": entry(PACK_NAME[0], PACK_NAME[1:], pack_context)}
    # The catalog owns an existing description (it gained the wiki line in 2026-12); only a new pack takes this one.
    if "pack.description" not in catalog["packs"].get("starstone_letters_bp", {}).get("entries", {}):
        texts["pack.description"] = entry(PACK_DESCRIPTION[0], PACK_DESCRIPTION[1:], pack_context)
    set_entries(catalog, "starstone_letters_bp", texts)
    # The group name is shown from the RP; packs keep their keys in catalog order (letters pack after the core).
    write(path, catalog)


def main():
    write_rp()
    write_bp()
    write_catalog()
    print(f"{len(GLYPHS)} glyphs: {len(GLYPHS) * 2} blocks, {len(GLYPHS) * (24 + 384)} permutations; "
          f"{(1 + len(DYES)) * 2} block textures, {len(GLYPHS)} item sprites")


if __name__ == "__main__":
    main()
