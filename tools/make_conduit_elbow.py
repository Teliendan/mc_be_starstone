"""Generate the Starstone Conduit Elbow (an L-shaped Conduit, owner 2026-12-03; docs/DESIGN.md "Conduit Elbow").

Run from the workspace root:  python -I mods/starstone/tools/make_conduit_elbow.py [--check]
Writes every file listed in build() (path -> bytes). --check builds all of them in memory, compares with disk and exits 1
on any difference.

The Elbow is the Conduit's cube and textures mapped differently: its two ports (`tel_starstone:bend`, 12 values, one per
pair of perpendicular faces) show the Conduit end, every other face the vented casing with its slots along the way the
power runs past that face. The placement hint is a tiny glowing dot particle the script lines up along the targeted edge.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOD.parents[1] / "tools" / "formats"))
from json_files import dumps  # noqa: E402  (the one JSON writer)
BP = MOD / "starstone_bp"
RP = MOD / "starstone_rp"
ID = "tel_starstone:conduit_elbow"
STATE = "tel_starstone:bend"
POWERED = "tel_starstone:powered"
HINT = "tel_starstone:elbow_hint"

AXIS = {"east": "x", "west": "x", "up": "y", "down": "y", "north": "z", "south": "z"}
OPPOSITE = {"up": "down", "down": "up", "north": "south", "south": "north", "east": "west", "west": "east"}
FACES = ["down", "up", "north", "south", "west", "east"]
# The 12 bends, "<a>_<b>" with a before b in this order. The first is the default (the inventory block): the up port on
# top and the south port on a visible side.
ORDER = ["up", "down", "north", "south", "east", "west"]
BENDS = ["up_south"] + [f"{a}_{b}" for i, a in enumerate(ORDER) for b in ORDER[i + 1:]
                        if AXIS[a] != AXIS[b] and f"{a}_{b}" != "up_south"]


def ports(bend):
    return bend.split("_")


def vent_axis(bend, face):
    """The axis the casing slots run along on a non-port face.

    The face opposite a port shows the power turning toward the other port, so its slots run along the other port's axis.
    The two flank faces (both ports lie in their plane) follow the vertical port when there is one (the riser reads
    upright), else the north-south port (a flat elbow's top and bottom)."""
    a, b = ports(bend)
    if face == OPPOSITE[a]:
        return AXIS[b]
    if face == OPPOSITE[b]:
        return AXIS[a]
    return "y" if "y" in (AXIS[a], AXIS[b]) else "z"


def vent_vertical(face, axis):
    # Same rule as the Conduit (tests/packContract.test.mjs ventVertical): up/down lay texture rows along X.
    return axis == "z" if AXIS[face] == "y" else axis == "y"


def texture(bend, face, powered):
    off = "" if powered else "_off"
    if face in ports(bend):
        return f"tel_starstone:conduit_end{off}"
    return f"tel_starstone:conduit_side{'_v' if vent_vertical(face, vent_axis(bend, face)) else ''}{off}"


def material(tex):
    return {"texture": tex, "face_dimming": False, "ambient_occlusion": 0}


def materials(bend, powered):
    mats = {"*": material(texture(bend, "north", powered))}
    for face in FACES:
        mats[face] = material(texture(bend, face, powered))
    return mats


def text(data, indent=4):
    return dumps(data, indent=indent, ensure_ascii=False).encode("utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def merged(path, edit, indent):
    data = read_json(path)
    edit(data)
    return text(data, indent)


def block_file():
    conduit = read_json(BP / "blocks" / "conduit.json")["minecraft:block"]
    base = json.loads(json.dumps(conduit["components"]))
    del base["tel_starstone:conduit"]
    base["minecraft:loot"] = "loot_tables/tel/starstone/blocks/conduit_elbow.json"
    base["minecraft:material_instances"] = materials(BENDS[0], False)
    base[ID] = {}
    permutations = [{
        "condition": f"query.block_state('{STATE}') == '{bend}' && query.block_state('{POWERED}') == {str(on).lower()}",
        "components": {"minecraft:material_instances": materials(bend, on), "minecraft:light_emission": 1 if on else 0},
    } for bend in BENDS for on in (False, True)]
    return {
        "format_version": "1.26.70",
        "minecraft:block": {
            "description": {
                "identifier": ID,
                "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.network"},
                # No placement trait: the bend comes from the clicked face and the edge aimed at (conduitElbow.js).
                "states": {STATE: BENDS, POWERED: [False, True]},
            },
            "components": base,
            "permutations": permutations,
        },
    }


def png(width, height, rows):
    raw = b"".join(b"\x00" + bytes(v for px in row for v in px) for row in rows)
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def hint_texture():
    # A 4x4 soft dot: white core, translucent rim; the particle tints it Starstone cyan.
    alpha = [[0, 120, 120, 0], [120, 255, 255, 120], [120, 255, 255, 120], [0, 120, 120, 0]]
    return png(4, 4, [[(255, 255, 255, a) for a in row] for row in alpha])


def hint_particle():
    # One still, unlit (full-bright) dot that lives a little longer than the script's refresh, so the line stays steady.
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": HINT, "basic_render_parameters": {
            "material": "particles_blend", "texture": "textures/tel/starstone/particle/elbow_hint"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0},
            "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": 0.2},
            "minecraft:particle_appearance_billboard": {
                "size": [0.045, 0.045], "facing_camera_mode": "lookat_xyz",
                "uv": {"texture_width": 4, "texture_height": 4, "uv": [0, 0], "uv_size": [4, 4]}},
            "minecraft:particle_appearance_tinting": {"color": [0.55, 0.92, 1.0, 0.8]},
        }}}


def build():
    """path (relative to the mod) -> bytes of every file this generator owns."""
    out = {}
    out["starstone_bp/blocks/conduit_elbow.json"] = text(block_file())
    out["starstone_bp/loot_tables/tel/starstone/blocks/conduit_elbow.json"] = text({"format_version": "1.0.0", "pools": [{
        "name": "main", "rolls": 1, "entries": [{"type": "item", "name": ID, "functions": [{"function": "explosion_decay"}]}]}]})
    # The Conduit's recipe with the top Dust and the right Copper swapped (owner 2026-12-03).
    out["starstone_bp/recipes/conduit_elbow.json"] = text({"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": "tel_starstone:conduit_elbow_recipe"}, "tags": ["crafting_table"],
        "unlock": [{"item": "tel_starstone:dust"}], "pattern": [" C ", "CSD", " D "],
        "key": {"D": {"item": "tel_starstone:dust"}, "C": {"item": "minecraft:copper_ingot"},
                "S": {"item": "minecraft:chiseled_stone_bricks"}},
        "result": {"item": ID, "count": 2}}}, 2)
    out["starstone_rp/particles/elbow_hint.json"] = text(hint_particle(), 2)
    out["starstone_rp/textures/tel/starstone/particle/elbow_hint.png"] = hint_texture()
    # A faint glow under Vibrant Visuals: full emissive (255) was far too bright (owner in game 2026-12-03).
    out["starstone_rp/textures/tel/starstone/particle/elbow_hint.texture_set.json"] = text({
        "format_version": "1.21.30", "minecraft:texture_set": {
            "color": "elbow_hint", "metalness_emissive_roughness_subsurface": [0, 64, 255, 0]}}, 2)
    out["starstone_rp/blocks.json"] = merged(RP / "blocks.json", lambda d: d.__setitem__(ID, {"sound": "stone"}), 4)

    def catalog(data):
        for category in data["minecraft:crafting_items_catalog"]["categories"]:
            for group in category.get("groups", []):
                items = group["items"]
                if "tel_starstone:conduit" in items and ID not in items:
                    items.insert(items.index("tel_starstone:conduit") + 1, ID)
    out["starstone_bp/item_catalog/crafting_item_catalog.json"] = merged(
        BP / "item_catalog" / "crafting_item_catalog.json", catalog, 2)

    def policy(data):
        entry = json.loads(json.dumps(data["blocks"]["tel_starstone:conduit"]))
        entry["harvest"] = ("Same as the Conduit (owner 2026-12-03, Conduit Elbow): any tool or hand collects the native "
                            "self-drop; pickaxe effectiveness changes breaking speed without imposing a collection gate.")
        entry["loot_checks"] = {"loot_tables/tel/starstone/blocks/conduit_elbow.json":
                                entry["loot_checks"]["loot_tables/tel/starstone/blocks/conduit.json"]}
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
