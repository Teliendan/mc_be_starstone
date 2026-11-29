"""Build the neon letters probe: a copy of the current Starstone packs plus 44 probe letter blocks.

Run from the workspace root:  python -I mods/starstone/tools/neon_probe/build.py
Deploy:                       .\\mods deploy starstone --from temp/neon-letters/out
Restore the real packs:       .\\mods deploy starstone
Scratch only: glyphs are a 5x7 pixel font as tube cubes and the colours are flat placeholders, not the final art.
The checks are listed in mods/starstone/docs/NEON-LETTERS.md.
"""
import json
import shutil
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
MOD = HERE.parents[1]  # mods/starstone
OUT = HERE.parents[3] / "temp" / "neon-letters" / "out"  # workspace scratch, never in the mod
BP, RP = OUT / "starstone_bp", OUT / "starstone_rp"
PREFIX = "starstone:neon_probe_"
GROUP = "starstone:itemGroup.name.neon_letters"


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = data if isinstance(data, str) else json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


# --- glyphs: key, shown character, braille cells (dot lists, UEB), 5x7 bitmap -----------------------------
# Cells: one entry per braille cell; the last cell is the glyph's own, earlier ones are prefixes.
LETTER_DOTS = {
    "a": "1", "b": "12", "c": "14", "d": "145", "e": "15", "f": "124", "g": "1245", "h": "125", "i": "24",
    "j": "245", "k": "13", "l": "123", "m": "134", "n": "1345", "o": "135", "p": "1234", "q": "12345",
    "r": "1235", "s": "234", "t": "2345", "u": "136", "v": "1236", "w": "2456", "x": "1346", "y": "13456",
    "z": "1356",
}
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
    "hyphen": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
    "period": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
    "apostrophe": ["..#..", "..#..", ".....", ".....", ".....", ".....", "....."],
    "at": [".###.", "#...#", "#.###", "#.#.#", "#.###", "#....", ".###."],
}
SYMBOLS = [("colon", ":", ["25"]), ("exclamation", "!", ["235"]), ("question", "?", ["236"]),
           ("plus", "+", ["5", "235"]), ("hyphen", "-", ["36"]), ("period", ".", ["256"]),
           ("apostrophe", "'", ["3"]), ("at", "@", ["4", "1"])]
DIGIT_LETTER = dict(zip("1234567890", "abcdefghij"))

GLYPHS = [(k, k.upper(), [LETTER_DOTS[k]]) for k in "abcdefghijklmnopqrstuvwxyz"]
GLYPHS += [(d, d, ["3456", LETTER_DOTS[DIGIT_LETTER[d]]]) for d in "0123456789"]
GLYPHS += SYMBOLS
assert len(GLYPHS) == 44 and set(FONT) == {k for k, _, _ in GLYPHS}


def braille(dots):
    return chr(0x2800 + sum(1 << (int(d) - 1) for d in dots))


def cell_rows(dots):
    """2x3 grid, rows top/middle/bottom; left column dots 1-2-3, right 4-5-6. D = dust, g = glass pane."""
    return [("D" if str(r + 1) in dots else "g") + ("D" if str(r + 4) in dots else "g") for r in range(3)]


# --- colours ------------------------------------------------------------------------------------------------
# Undyed = Starstone blue (ENERGY_ON / ENERGY_OFF ramps of tools/starstone_art.py); then the 16 dyes in the
# vanilla creative order. Placeholder dye colours: vanilla dye diffuse colours, lit = core towards white.
DYES = {
    "white": "f9fffe", "light_gray": "9d9d97", "gray": "474f52", "black": "1d1d21", "brown": "835432",
    "red": "b02e26", "orange": "f9801d", "yellow": "fed83d", "lime": "80c71f", "green": "5e7c16",
    "cyan": "169c9c", "light_blue": "3ab3da", "blue": "3c44aa", "purple": "8932b8", "magenta": "c74ebd",
    "pink": "f38baa",
}
# A state array takes at most 16 values (content log "too many input elements, expected no more than 16",
# owner's game 1.26.65, 2026-11-29). Letters keep 16 colours: light blue dye gives Starstone blue. One test
# block tries all 17 through the integer range form ("values": {"min", "max"}).
ALL_COLORS = ["starstone"] + list(DYES)
COLORS = [c for c in ALL_COLORS if c != "light_blue"]


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def scale(c, f):
    return tuple(min(255, round(x * f)) for x in c)


# v1/v2 boosted every lit colour to full brightness, so pairs that differ mainly in brightness merged: white,
# light gray, gray and black lit near-white, green and lime alike (owner, 2026-11-30). v3: a hand-picked lit
# (core, rim) per dye that keeps brightness steps; black glows as a black light (UV violet). Placeholder art.
LIT = {
    "white": ("ffffff", "dce6f0"), "light_gray": ("b8bcc0", "80868a"), "gray": ("70767a", "44494c"),
    "black": ("4a2f8f", "24124f"), "brown": ("d8a070", "8a4e22"), "red": ("ff8a80", "ff2a1a"),
    "orange": ("ffc080", "ff7a10"), "yellow": ("fff6a0", "ffd820"), "lime": ("e0ff9a", "9cf020"),
    "green": ("7fcc6a", "237a14"), "cyan": ("a0fff4", "10d0c8"), "light_blue": ("c8f0ff", "50c0ff"),
    "blue": ("a8b0ff", "3a4cff"), "purple": ("d8a0ff", "9a30f0"), "magenta": ("ffa8f4", "f040e0"),
    "pink": ("ffd0e0", "ff8ab0"),
}

# v4 (owner: lit white and greys still alike, black a bright purple): dimmer tubes also glow and light less.
# Vibrant Visuals emissive (MERS green; lamp strength 115) and light level per lit colour; others 115 and LIGHT.
GLOW = {"light_gray": 60, "gray": 30, "black": 25}
LIGHT_BY = {"light_gray": 10, "gray": 7, "black": 4}

# v5: four lit looks for black, side by side (owner wants to see them): (core, rim, glow, light).
BLACK_LOOKS = {
    "black_edge": ("1c1430", "5a3fb0", 20, 2),   # 1: dark tube, faint violet edge glow
    "black_dark": ("141418", "2a2a30", 0, 0),    # 2: dark when lit too, an outline sign
    "black_uv": ("2a1060", "4b1fa0", 60, 4),     # 3: deep UV violet
    "black_v4": ("4a2f8f", "24124f", 25, 4),     # 4: the v4 look
}
for _k, (_c, _r, _g, _l) in BLACK_LOOKS.items():
    LIT[_k] = (_c, _r); GLOW[_k] = _g; LIGHT_BY[_k] = _l


def tones(color):
    """(core, rim) for (lit, unlit)."""
    if color == "starstone":
        return {True: (rgb("bff5ff"), rgb("2aa6ff")), False: (rgb("24478a"), rgb("1a3263"))}
    base = rgb(DYES["black" if color in BLACK_LOOKS else color])
    core, rim = LIT[color]
    return {True: (rgb(core), rgb(rim)), False: (scale(base, 0.5), scale(base, 0.32))}


# --- copy the real packs ------------------------------------------------------------------------------------
shutil.rmtree(OUT, ignore_errors=True)
for pack in ("starstone_bp", "starstone_rp"):
    shutil.copytree(MOD / pack, OUT / pack)

# --- textures: one 16x16 per colour and power; top-left quadrant = tube front (core), the rest = rim ---------
terrain = read_json(RP / "textures" / "terrain_texture.json")
for color in ALL_COLORS + list(BLACK_LOOKS):
    for lit, (core, rim) in tones(color).items():
        img = Image.new("RGBA", (16, 16), (*rim, 255))
        for y in range(8):
            for x in range(8):
                img.putpixel((x, y), (*core, 255))
        name = f"{color}_{'on' if lit else 'off'}"
        (RP / "textures" / "blocks" / "neon_probe").mkdir(parents=True, exist_ok=True)
        img.save(RP / "textures" / "blocks" / "neon_probe" / f"{name}.png")
        terrain["texture_data"][f"starstone:neon_probe_{name}"] = {"textures": f"textures/blocks/neon_probe/{name}"}
        # Inline MERS (no TGA): lit glows at the shipped lamp strength (255 x 0.45), unlit never glows.
        write(RP / "textures" / "blocks" / "neon_probe" / f"{name}.texture_set.json", {"format_version": "1.21.30",
              "minecraft:texture_set": {"color": name, "metalness_emissive_roughness_subsurface": [0, GLOW.get(color, 115) if lit else 0, 60, 0]}})
write(RP / "textures" / "terrain_texture.json", terrain)

# Item sprites: the glyph in lit Starstone blue with a dark outline (2 texels per font pixel).
items_atlas = read_json(RP / "textures" / "item_texture.json")
ICON_FILL, ICON_EDGE = rgb("5fdcff"), rgb("121f43")
for key, _, _ in GLYPHS:
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    on = {(3 + 2 * c + dx, 1 + 2 * r + dy) for r, row in enumerate(FONT[key]) for c, ch in enumerate(row)
          if ch == "#" for dx in (0, 1) for dy in (0, 1)}
    for x, y in on:
        for nx in range(x - 1, x + 2):
            for ny in range(y - 1, y + 2):
                if 0 <= nx < 16 and 0 <= ny < 16 and (nx, ny) not in on:
                    img.putpixel((nx, ny), (*ICON_EDGE, 255))
    for x, y in on:
        img.putpixel((x, y), (*ICON_FILL, 255))
    (RP / "textures" / "items" / "neon_probe").mkdir(parents=True, exist_ok=True)
    img.save(RP / "textures" / "items" / "neon_probe" / f"{key}.png")
    items_atlas["texture_data"][f"starstone_neon_probe_{key}"] = {"textures": f"textures/items/neon_probe/{key}"}
    write(RP / "textures" / "items" / "neon_probe" / f"{key}.texture_set.json", {"format_version": "1.21.30",
          "minecraft:texture_set": {"color": key, "metalness_emissive_roughness_subsurface": [0, 0, 200, 0]}})
write(RP / "textures" / "item_texture.json", items_atlas)


# --- geometry: the glyph lies on the floor, top to the north, read west to east; tubes 2x2 per font pixel ------
def rectangles(rows):
    """Greedy merge: horizontal runs, then identical runs in following rows."""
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


FRONT = {"uv": [1, 1], "uv_size": [6, 6]}
SIDE = {"uv": [9, 9], "uv_size": [6, 6]}
TUBE = 1.5
geometries = []
for key, _, _ in GLYPHS:
    cubes = []
    for r, c, w, h in rectangles(FONT[key]):
        x0, z0 = 3 + 2 * c, 1 + 2 * r  # world texels, x east, z south
        sx, sz = 2 * w, 2 * h
        geo_x = -((x0 - 8) + sx)  # block geometry renders x mirrored (bedrock-block-families)
        cubes.append({"origin": [geo_x, 0, z0 - 8], "size": [sx, TUBE, sz],
                      "uv": {"up": FRONT, "north": SIDE, "south": SIDE, "east": SIDE, "west": SIDE}})
    geometries.append({
        "description": {"identifier": f"geometry.starstone_neon_probe_{key}", "texture_width": 16,
                        "texture_height": 16, "visible_bounds_width": 2, "visible_bounds_height": 2,
                        "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "glyph", "pivot": [0, 0, 0], "cubes": cubes}],
    })
write(RP / "models" / "blocks" / "starstone_neon_probe.geo.json", {"format_version": "1.21.0", "minecraft:geometry": geometries})

# --- blocks ---------------------------------------------------------------------------------------------------
# One state for the mount (12 values instead of block_face x cardinal_direction = 24), set in beforeOnPlayerPlace.
# Wall: the support face the letter is on. Floor/ceiling: up_/down_ + the direction the player faced.
# Floor letters point their top away from the player, ceiling letters towards them (readable looking up).
ROTATION = {
    "north": [90, 180, 0], "south": [90, 0, 0], "east": [90, 90, 0], "west": [90, -90, 0],
    "up_north": [0, 0, 0], "up_east": [0, -90, 0], "up_south": [0, 180, 0], "up_west": [0, 90, 0],
    "down_north": [180, 0, 0], "down_east": [180, -90, 0], "down_south": [180, 180, 0], "down_west": [180, 90, 0],
}
LIGHT = 12


def material(color, lit):
    return {"*": {"texture": f"starstone:neon_probe_{color}_{'on' if lit else 'off'}", "render_method": "alpha_test",
                  "face_dimming": not lit, "ambient_occlusion": 0 if lit else 1}}


blocks_rp = read_json(RP / "blocks.json")
# Verifier material policy (BP/block_materials.json), copied from the Lamp: same material, sound and light role.
policy = read_json(BP / "block_materials.json")
def add_block(ident, file_key, geo_key, color_state, color_values, color_conditions):
    """One probe block: mount rotations, then one material/light permutation per colour and power."""
    permutations = [{"condition": f"query.block_state('starstone:mount') == '{m}'",
                     "components": {"minecraft:transformation": {"rotation": rot}}} for m, rot in ROTATION.items()]
    for color, test in color_conditions:
        for lit in (False, True):
            comps = {"minecraft:material_instances": material(color, lit)}
            if lit:
                comps["minecraft:light_emission"] = LIGHT_BY.get(color, LIGHT)
            permutations.append({"condition": f"{test} && query.block_state('starstone:powered') == {str(lit).lower()}",
                                 "components": comps})
    write(BP / "blocks" / f"neon_probe_{file_key}.json", {
        "format_version": "1.26.50",
        "minecraft:block": {
            "description": {
                "identifier": ident,
                "menu_category": {"category": "items", "group": GROUP},
                "states": {"starstone:mount": list(ROTATION), color_state: color_values, "starstone:powered": [False, True]},
            },
            "components": {
                "minecraft:geometry": f"geometry.starstone_neon_probe_{geo_key}",
                "minecraft:material_instances": material("starstone", False),
                "minecraft:selection_box": {"origin": [-8, 0, -8], "size": [16, 2, 16]},
                "minecraft:collision_box": {"origin": [-8, 0, -8], "size": [16, 2, 16]},
                "minecraft:light_dampening": 0,
                "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.3},
                "minecraft:destructible_by_explosion": {"explosion_resistance": 0.3},
                "minecraft:flammable": False,
                "minecraft:liquid_detection": {"detection_rules": [{"liquid_type": "water", "can_contain_liquid": True,
                                                                    "on_liquid_touches": "no_reaction",
                                                                    "stops_liquid_flowing_from_direction": [],
                                                                    "use_liquid_clipping": False}]},
                "minecraft:movable": {"movement_type": "popped"},
                "minecraft:map_color": [42, 166, 255],
                "minecraft:loot": f"loot_tables/blocks/neon_probe_{file_key}.json",
                "starstone:neon_probe": {},
            },
            "permutations": permutations,
        },
    })
    write(BP / "loot_tables" / "blocks" / f"neon_probe_{file_key}.json",
          {"format_version": "1.0.0", "pools": [{"name": "main", "rolls": 1, "entries": [{"type": "item", "name": ident}]}]})
    write(BP / "items" / f"neon_probe_{file_key}.json", {
        "format_version": "1.21.120",
        "minecraft:item": {
            "description": {"identifier": ident, "menu_category": {"category": "items", "group": GROUP}},
            "components": {
                "minecraft:icon": f"starstone_neon_probe_{geo_key}",
                "minecraft:display_name": {"value": f"tile.{ident}.name"},
                "minecraft:block_placer": {"block": ident, "replace_block_item": True},
            },
        },
    })
    blocks_rp[ident] = {"sound": "glass"}
    policy["blocks"][ident] = policy["blocks"]["starstone:lamp"]


for key, shown, cells in GLYPHS:
    add_block(PREFIX + key, key, key, "starstone:color", COLORS,
              [(c, f"query.block_state('starstone:color') == '{c}'") for c in COLORS])
# Dye test block (v3): the A shape with the 16 dyes as a 16-value array, so the showcase shows every dye
# colour, vanilla light blue included (the letters map light blue dye to Starstone blue). v2's integer range
# state for 17 colours was rejected in game ("values: expected an array").
RANGE_ID = PREFIX + "dyes"
add_block(RANGE_ID, "dyes", "a", "starstone:dye", list(DYES),
          [(c, f"query.block_state('starstone:dye') == '{c}'") for c in DYES])
BLACK_ID = PREFIX + "black"
add_block(BLACK_ID, "black", "a", "starstone:look", list(BLACK_LOOKS),
          [(c, f"query.block_state('starstone:look') == '{c}'") for c in BLACK_LOOKS])
write(RP / "blocks.json", blocks_rp)
write(BP / "block_materials.json", policy)

# --- creative group: own collapsible group in the Items tab; items[] in the intended order --------------------
write(BP / "item_catalog" / "crafting_item_catalog.json", {
    "format_version": "1.26.60",
    "minecraft:crafting_items_catalog": {"categories": [{
        "category_name": "items",
        "groups": [{"group_identifier": {"icon": PREFIX + "a", "name": GROUP},
                    "items": [PREFIX + k for k, _, _ in GLYPHS] + [RANGE_ID, BLACK_ID]}],
    }]},
})

# --- recipes: the braille cell, fully filled; a prefixed glyph = prefix cell + the base glyph's block ---------
by_cell = {cells[0]: key for key, _, cells in GLYPHS if len(cells) == 1}
seen = {}
for key, shown, cells in GLYPHS:
    rows = cell_rows(cells[0])
    pattern_key = {"D": {"item": "starstone:dust"}, "g": {"item": "minecraft:glass_pane"}}
    if len(cells) == 2:
        rows = [rows[0] + " ", rows[1] + "L", rows[2] + " "]
        pattern_key["L"] = {"item": PREFIX + by_cell[cells[1]]}
    shape = (tuple(rows), pattern_key.get("L", {}).get("item"))
    assert shape not in seen, (key, seen.get(shape))
    seen[shape] = key
    write(BP / "recipes" / f"neon_probe_{key}.json", {
        "format_version": "1.26.50",
        "minecraft:recipe_shaped": {
            "description": {"identifier": f"starstone:neon_probe_{key}_recipe"},
            "tags": ["crafting_table"],
            "unlock": [{"item": "starstone:dust"}],
            "assume_symmetry": False,
            "pattern": rows,
            "key": pattern_key,
            "result": {"item": PREFIX + key, "count": 4},
        },
    })

# --- text: probe names in every RP locale (no translations: probe only); pack names tagged PROBE --------------
names = [f"tile.{PREFIX}{key}.name=Neon {shown} {''.join(braille(c) for c in cells)}" for key, shown, cells in GLYPHS]
names.append(f"tile.{RANGE_ID}.name=Neon dye test: 16 dyes")
names.append(f"tile.{BLACK_ID}.name=Neon black test: 4 looks")
names.append(f"{GROUP}=Neon Letters")
for pack in (BP, RP):
    for lang in sorted((pack / "texts").glob("*.lang")):
        text = lang.read_text(encoding="utf-8")
        lines = [l + " PROBE" if l.startswith("pack.name=") else l for l in text.split("\n")]
        lines = [l for l in lines if l != ""] + (names if pack == RP else [names[-1]])
        lang.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")

# --- script ---------------------------------------------------------------------------------------------------
shutil.copy(HERE / "probe.js", BP / "scripts" / "neon_probe.js")
main = BP / "scripts" / "main.js"
main.write_text(main.read_text(encoding="utf-8").rstrip("\n") + '\nimport "./neon_probe.js";\n', encoding="utf-8", newline="\n")

per_block = len(ROTATION) * len(COLORS) * 2  # plus the range test block: 12 x 17 x 2 = 408
print(f"{len(GLYPHS)} letters, {len(COLORS)} colours, {len(ROTATION)} mounts: {per_block} permutations each, "
      f"{per_block * len(GLYPHS)} in all; {len(ALL_COLORS) * 2} block textures, {len(GLYPHS)} item sprites")
print("written to", OUT)
