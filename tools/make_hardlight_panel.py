"""Hardlight Panel pack content: textures, MERS, model, culling, block, item, loot, recipe, atlases, sound definitions.

Run from the workspace root:  python -I mods/starstone/tools/make_hardlight_panel.py [--check]
Writes every file listed in build() (path -> bytes). --check builds all of them in memory, compares with disk and exits 1
on any difference, without writing. The sounds come from make_hardlight_sounds.py.

Design (docs/FORCE-FIELD.md, owner picks): thin 3 px sheet flush with one cell side, placed with its own
tel_starstone:facing state (6 facings x on/off = 12 permutations); on = solid and lit, off = no collision. The art is
the owner's A2b (on, fill scaled to 50 %) and Off 1; only the lines glow (MERS). Box numbers come from the probe rounds.
"""
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MOD = Path(__file__).resolve().parents[1]
WORKSPACE = MOD.parents[1]
sys.path.insert(0, str(MOD / "tools"))
sys.path.insert(0, str(WORKSPACE / "tools" / "formats"))
sys.path.insert(0, str(WORKSPACE / ".claude" / "skills" / "bedrock-blocks" / "scripts"))
import block_format  # noqa: E402
from json_files import dumps  # noqa: E402  (the one JSON writer)
from starstone_art import CRYSTAL as CR, ENERGY_OFF as OFF, ENERGY_ON as ON  # noqa: E402

BP, RP = MOD / "starstone_bp", MOD / "starstone_rp"
ID = "tel_starstone:hardlight_panel"
STATE = "tel_starstone:powered"
FACINGS = ["down", "up", "north", "south", "west", "east"]
FACING_STATE = "tel_starstone:facing"
FACING_VALUES = ["south", "down", "up", "north", "west", "east"]  # own state, south first (the old trait's default)
OPPOSITE = {"down": "up", "up": "down", "north": "south", "south": "north", "west": "east", "east": "west"}
ALL_STOPPED = ["up", "down", "north", "south", "east", "west"]
LIGHT_ON = 6
LAYER = "tel_starstone:culling_layer.hardlight_panel_{side}"

# Opacity rule: A2b's line texels have alpha >= LINE_ALPHA (235); every texel below is fill (150, 165). The on look scales each
# fill texel's alpha so the mean fill is 50 % and keeps colours and line texels unchanged.
LINE_ALPHA, FILL_OPACITY = 235, 0.50
EMISSIVE_LINE, EMISSIVE_FILL = 200, 0  # MERS: only the lines glow, fill matte
ROUGH_LINE, ROUGH_FILL = 160, 255

WATER_OFF = {"liquid_type": "water", "can_contain_liquid": True, "on_liquid_touches": "no_reaction",
             "stops_liquid_flowing_from_direction": [], "use_liquid_clipping": False}
WATER_ON_CONTAIN = {"liquid_type": "water", "can_contain_liquid": True, "on_liquid_touches": "blocking",
                    "stops_liquid_flowing_from_direction": ALL_STOPPED, "use_liquid_clipping": False}

# Sheet boxes in WORLD terms (+x east, -z north), 3 px thick, flush with one cell side.
SIDE_BOX = {
    "north": ([-8, 0, -8], [16, 16, 3]),
    "south": ([-8, 0, 5], [16, 16, 3]),
    "west": ([-8, 0, -8], [3, 16, 16]),
    "east": ([5, 0, -8], [3, 16, 16]),
    "down": ([-8, 0, -8], [16, 3, 16]),
    "up": ([-8, 13, -8], [16, 3, 16]),
}
# Geometry draws x mirrored and the collision/selection boxes follow the geometry cube (bedrock-block-families, "Boxes
# without transformation", verified 2026-12-01): GEO_BOX = the world box with x mirrored, used for geometry, collision, selection.
GEO_BOX = {side: ([-(o[0] + s[0]), o[1], o[2]], s) for side, (o, s) in SIDE_BOX.items()}
FACE_DIMS = {"north": (0, 1), "south": (0, 1), "east": (2, 1), "west": (2, 1), "up": (0, 2), "down": (0, 2)}


# --- tiles (ported from the art scratch: hex_cells, line_distance, tile_a2_smooth A2b, tile_off_1, edge strips) -----------
def hex_cells(shift=(0.0, 0.0)):
    """Pixel-hex honeycomb: 8 px wide hexes, vertical edges 4 long, 45-degree slants (pitch 8, rows offset 4).
    Returns m (hex radius in px, 4 = edge), cell id, line mask, node mask."""
    ys, xs = np.mgrid[0:16, 0:16]
    px, py = xs + 0.5 + shift[0], ys + 0.5 + shift[1]
    base = [(0, 0), (8, 0), (4, 8), (12, 8)]
    best = np.full((16, 16), 1e9)
    cid = np.zeros((16, 16), int)
    for n, (bx, by) in enumerate(base):
        for ox in (-16, 0, 16):
            for oy in (-16, 0, 16):
                dx, dy = np.abs(px - (bx + ox)), np.abs(py - (by + oy))
                m = np.maximum(dx, (dx + dy) * 2 / 3)
                sel = m < best
                best = np.where(sel, m, best)
                cid = np.where(sel, n, cid)
    left, up, ul = np.roll(cid, 1, 1), np.roll(cid, 1, 0), np.roll(np.roll(cid, 1, 0), 1, 1)
    line = (cid != left) | (cid != up)
    node = np.zeros((16, 16), bool)
    for y in range(16):
        for x in range(16):
            if len({cid[y, x], left[y, x], up[y, x], ul[y, x]}) >= 3:
                node[y, x] = True
    return best, cid, line, node


def rgba(c, a):
    return (c[0], c[1], c[2], a)


def line_distance(line):
    """Steps (4-neighbour, wrapping) from each texel to the nearest line texel; 0 on the line."""
    dist = np.where(line, 0, 99)
    for step in range(1, 8):
        grown = np.zeros_like(line)
        reach = dist == step - 1
        for axis in (0, 1):
            for sh in (1, -1):
                grown |= np.roll(reach, sh, axis)
        dist = np.where((dist == 99) & grown, step, dist)
    return dist


def tile_on():
    """A2b: line, #2aa6ff halo, #1b58d6, #132f9c fill, lighter #1b58d6 centre; alpha line 235, node 255, centre 165, rest 150."""
    m, cid, line, node = hex_cells((0, 0.25))
    d = line_distance(line)
    centre = m < 2.2
    ramp = [ON[2], ON[1], CR[2], CR[1]]
    t = np.zeros((16, 16, 4), np.uint8)
    for y in range(16):
        for x in range(16):
            t[y, x] = rgba(ramp[min(int(d[y, x]), len(ramp) - 1)], 165 if centre[y, x] else 150)
    t[centre & (d >= 3)] = rgba(CR[2], 165)
    t[line] = rgba(ON[2], 235)
    t[node] = rgba(ON[2], 255)
    return t


def tile_off():
    """Off 1: the line and node pattern in dark Starstone blue at 6-29 % alpha."""
    m, cid, line, node = hex_cells((0, 0.25))
    t = np.zeros((16, 16, 4), np.uint8)
    t[...] = rgba(OFF[1], 16)
    t[line] = rgba(OFF[3], 52)
    t[node] = rgba(OFF[3], 74)
    return t


def strip_on():
    s = np.zeros((3, 16, 4), np.uint8)
    s[0], s[2] = rgba(CR[3], 200), rgba(CR[3], 200)
    s[1] = rgba(ON[2], 255)
    return s


def strip_off():
    s = np.zeros((3, 16, 4), np.uint8)
    s[0], s[2] = rgba(OFF[2], 26), rgba(OFF[2], 26)
    s[1] = rgba(OFF[3], 62)
    return s


def image(arr):
    return Image.fromarray(np.ascontiguousarray(arr), "RGBA")


def opacity_variant(img, target):
    px = img.load()
    fill = [px[x, y][3] for y in range(img.height) for x in range(img.width) if px[x, y][3] < LINE_ALPHA]
    k = target * 255 / (sum(fill) / len(fill))
    out = img.copy()
    po = out.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a < LINE_ALPHA:
                po[x, y] = (r, g, b, min(LINE_ALPHA - 1, round(a * k)))
    return out


def edge_square(strip, vertical):
    """16x16 texture holding the 16x3 edge strip in rows 0-2 (edge_h) or turned into columns 0-2 (edge_v)."""
    img = Image.new("RGBA", (16, 16))
    for x in range(16):
        for y in range(3):
            img.putpixel((y, x) if vertical else (x, y), strip.getpixel((x, y)))
    return img


def mers(img, lit):
    """Per-texel MERS: lines (alpha >= LINE_ALPHA) and fill get their own E and roughness; unlit = E 0, matte.
    Fully transparent texels carry the usual filler (0, 0, 38, 0)."""
    line_e, fill_e = (EMISSIVE_LINE, EMISSIVE_FILL) if lit else (0, 0)
    out = Image.new("RGBA", img.size)
    for y in range(img.height):
        for x in range(img.width):
            a = img.getpixel((x, y))[3]
            if a == 0:
                out.putpixel((x, y), (0, 0, 38, 0))
            elif a >= LINE_ALPHA:
                out.putpixel((x, y), (0, line_e, ROUGH_LINE if lit else ROUGH_FILL, 0))
            else:
                out.putpixel((x, y), (0, fill_e, ROUGH_FILL, 0))
    return out


def encoded(img, fmt):
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def looks():
    """name -> (colour image, lit); the six block textures."""
    on = opacity_variant(image(tile_on()), FILL_OPACITY)
    off = image(tile_off())
    eon, eoff = image(strip_on()), image(strip_off())
    return {
        "hardlight_on": (on, True), "hardlight_off": (off, False),
        "hardlight_edge_on_h": (edge_square(eon, False), True), "hardlight_edge_on_v": (edge_square(eon, True), True),
        "hardlight_edge_off_h": (edge_square(eoff, False), False), "hardlight_edge_off_v": (edge_square(eoff, True), False),
    }


# --- JSON pieces -------------------------------------------------------------------------------------------------------
def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def text(data, indent=2):
    return dumps(data, indent=indent, ensure_ascii=False).encode("utf-8")


def material(on):
    state = "on" if on else "off"
    textures = {"*": state, "edge_h": f"edge_{state}_h", "edge_v": f"edge_{state}_v"}
    return {slot: {"texture": f"tel_starstone:hardlight_{tex}", "render_method": "blend", "face_dimming": False,
                   "ambient_occlusion": 0} for slot, tex in textures.items()}


def shape(side, on):
    origin, size = GEO_BOX[side]
    box = block_format.selection(origin, size)
    return {
        "minecraft:geometry": {"identifier": f"geometry.tel_starstone.hardlight_panel_{side}",
                               "culling": f"tel_starstone:culling.hardlight_panel_{side}",
                               "culling_layer": LAYER.format(side=side)},
        "minecraft:collision_box": block_format.collision([(origin, size)], block_format.CURRENT_FORMAT) if on else False,
        "minecraft:selection_box": box,
        "minecraft:material_instances": material(on),
        "minecraft:light_emission": LIGHT_ON if on else 0,
    }


def geometry_file():
    geometries = []
    for side, (origin, size) in SIDE_BOX.items():
        uv = {face: {"uv": [0, 0], "uv_size": [size[a], size[b]]} for face, (a, b) in FACE_DIMS.items()}
        for face in FACINGS:  # the four 3 px edge faces show the edge strip, long side along the edge
            if face not in (side, OPPOSITE[side]):
                uv[face]["material_instance"] = "edge_v" if uv[face]["uv_size"][0] == 3 else "edge_h"
        geometries.append({
            "description": {"identifier": f"geometry.tel_starstone.hardlight_panel_{side}", "texture_width": 16, "texture_height": 16},
            "bones": [{"name": "sheet", "pivot": [0, 0, 0], "cubes": [{"origin": GEO_BOX[side][0], "size": size, "uv": uv}]}],
        })
    return {"format_version": "1.21.0", "minecraft:geometry": geometries}


def culling_file(side):
    # The four edge faces hide against a coplanar panel (same per-side culling layer); no rule against full blocks.
    # Face names are world directions (a geo +x cube's face rule uses direction west).
    rules = [{"direction": d, "condition": "same_culling_layer", "geometry_part": {"bone": "sheet", "cube": 0, "face": d}}
             for d in FACINGS if d not in (side, OPPOSITE[side])]
    return {"format_version": "1.21.80", "minecraft:block_culling_rules": {
        "description": {"identifier": f"tel_starstone:culling.hardlight_panel_{side}"}, "rules": rules}}


def block_file():
    permutations = []
    for facing in FACINGS:
        for on in (True, False):
            comps = shape(OPPOSITE[facing], on)
            comps["minecraft:liquid_detection"] = {"detection_rules": [dict(WATER_ON_CONTAIN if on else WATER_OFF)]}
            permutations.append({"condition": f"query.block_state('{FACING_STATE}') == '{facing}' && "
                                              f"query.block_state('{STATE}') == {str(on).lower()}",
                                 "components": comps})
    base = {
        "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
        "minecraft:flammable": False,
        "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
        "minecraft:destructible_by_mining": block_format.mining(5, block_format.CURRENT_FORMAT),
        "minecraft:liquid_detection": {"detection_rules": [dict(WATER_OFF)]},
        "minecraft:loot": "loot_tables/tel/starstone/blocks/hardlight_panel.json",
        "minecraft:movable": {"movement_type": "immovable"},
        "minecraft:light_dampening": 0,
        # No vanilla attachments hang on the panel (bedrock-blocks support-collision-properties.md, `stair` shape).
        "minecraft:support": {"shape": "stair"},
        **shape("up", False),  # default state: facing down (sheet on the up side), off
        ID: {},
    }
    return {
        "format_version": block_format.CURRENT_FORMAT,
        "minecraft:block": {
            "description": {
                "identifier": ID,
                "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.devices"},
                # Own facing state, set by panelComponent.js beforeOnPlayerPlace (piston-style rule). The native
                # placement_direction trait is not used: with it the engine gave full support to vanilla attachments
                # even with `support: stair` (owner probe 2026-12-10, Bedrock 1.26.70).
                "states": {FACING_STATE: list(FACING_VALUES), STATE: [False, True]},  # a placed panel starts off and switches on when its group is evaluated
            },
            "components": base,
            "permutations": permutations,
        },
    }


def merged(path, edit, indent):
    data = read_json(path)
    edit(data)
    return text(data, indent)


def build():
    """path (relative to the mod) -> bytes of every file this generator owns."""
    out = {}
    tex = "starstone_rp/textures/tel/starstone/blocks/hardlight"
    for name, (img, lit) in looks().items():
        out[f"{tex}/{name}.png"] = encoded(img, "PNG")
        out[f"{tex}/{name}_mers.tga"] = encoded(mers(img, lit), "TGA")
        out[f"{tex}/{name}.texture_set.json"] = text({"format_version": "1.21.30", "minecraft:texture_set": {
            "color": name, "metalness_emissive_roughness_subsurface": f"{name}_mers"}})
    icon = image(tile_on())
    out["starstone_rp/textures/tel/starstone/items/hardlight_panel.png"] = encoded(icon, "PNG")
    out["starstone_rp/textures/tel/starstone/items/hardlight_panel.texture_set.json"] = text({
        "format_version": "1.21.30", "minecraft:texture_set": {
            "color": "hardlight_panel", "metalness_emissive_roughness_subsurface": [0, 0, 200, 0]}})

    def terrain(data):
        for name in looks():
            data["texture_data"][f"tel_starstone:{name}"] = {"textures": f"textures/tel/starstone/blocks/hardlight/{name}"}
    out["starstone_rp/textures/terrain_texture.json"] = merged(RP / "textures" / "terrain_texture.json", terrain, 4)

    def items(data):
        data["texture_data"]["tel_starstone:hardlight_panel"] = {"textures": "textures/tel/starstone/items/hardlight_panel"}
    out["starstone_rp/textures/item_texture.json"] = merged(RP / "textures" / "item_texture.json", items, 4)

    out["starstone_rp/models/blocks/hardlight_panel.geo.json"] = text(geometry_file())
    for side in SIDE_BOX:
        out[f"starstone_rp/block_culling/hardlight_panel_{side}.json"] = text(culling_file(side))
    out["starstone_rp/blocks.json"] = merged(RP / "blocks.json", lambda d: d.__setitem__(ID, {"sound": "stone"}), 4)
    out["starstone_rp/sounds/sound_definitions.json"] = text({"format_version": "1.14.0", "sound_definitions": {
        f"tel_starstone.{name}.{kind}": {"category": "block", "sounds": [
            {"name": f"sounds/tel/starstone/{name}/{kind}", "volume": 0.6}]}
        for name in ("hardlight_panel", "generator") for kind in ("on", "off")}})  # generator: make_generator_sounds.py

    out["starstone_bp/blocks/hardlight_panel.json"] = text(block_file())
    out["starstone_bp/loot_tables/tel/starstone/blocks/hardlight_panel.json"] = text({"format_version": "1.0.0", "pools": [{
        "name": "main", "rolls": 1, "entries": [{"type": "item", "name": ID, "functions": [{"function": "explosion_decay"}]}]}]})
    out["starstone_bp/items/hardlight_panel.json"] = text({"format_version": block_format.CURRENT_FORMAT, "minecraft:item": {
        "description": {"identifier": ID, "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.devices"}},
        "components": {"minecraft:icon": "tel_starstone:hardlight_panel",
                       "minecraft:display_name": {"value": f"tile.{ID}.name"},
                       "minecraft:block_placer": {"block": ID, "replace_block_item": True}}}})
    out["starstone_bp/recipes/hardlight_panel.json"] = text({"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": "tel_starstone:hardlight_panel_recipe"}, "tags": ["crafting_table"],
        "unlock": [{"item": "tel_starstone:crystal"}], "pattern": ["GGG", "GSG", "GGG"],
        "key": {"G": {"item": "minecraft:glass_pane"}, "S": {"item": "tel_starstone:crystal"}},
        "result": {"item": ID, "count": 8}}})

    def policy(data):
        entry = json.loads(json.dumps(data["blocks"]["tel_starstone:generator"]))
        entry["harvest"] = ("Same as the Generator (owner 2026-12-01, Hardlight Panel): any tool or hand collects the native "
                            "self-drop; pickaxe effectiveness changes breaking speed without imposing a collection gate.")
        entry["loot_checks"] = {"loot_tables/tel/starstone/blocks/hardlight_panel.json": entry["loot_checks"]["loot_tables/tel/starstone/blocks/generator.json"]}
        entry.setdefault("property_checks", {})["minecraft:map_color"] = {
            "counterpart": "minecraft:glass_pane", "absent": True,
            "source": "AllayMC BedrockData 1.21.0.03 dump, bedrock-blocks remaining-block-properties.md"}
        entry["property_checks"].pop("RP:local_light", None)  # the panel has its own Vibrant Visuals light colour (RP local_lighting.json)
        data["blocks"][ID] = entry
    out["starstone_bp/block_materials.json"] = merged(BP / "block_materials.json", policy, 2)
    return out


def main():
    check = "--check" in sys.argv[1:]
    files = build()
    if check:
        bad = [p for p, data in files.items() if not (MOD / p).is_file() or (MOD / p).read_bytes() != data]
        for p in bad:
            print(f"DIFFERS: {p}")
        print(f"{len(files) - len(bad)}/{len(files)} files match")
        return 1 if bad else 0
    for p, data in files.items():
        target = MOD / p
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    print(f"wrote {len(files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
