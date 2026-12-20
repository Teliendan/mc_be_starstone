"""Generate the Launch Pad's and Landing Pad's pack files (docs/LAUNCH-PAD.md): blocks, loot, recipes, the model with
the rising ring and its animation, the two ring particles and the entries in the shared files.

Run from the workspace root:  python -I mods/starstone/tools/make_launch_pads.py [--check]
Writes every file listed in build() (path -> bytes). --check builds all of them in memory, compares with disk and exits 1
on any difference. Block textures: make_block_art.py (launch_pad_*, landing_pad_*); the socket is the Conduit's port.
"""
import io
import json
import math
import sys
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOD.parents[1] / "tools" / "formats"))
from json_files import dumps  # noqa: E402  (the one JSON writer)
BP = MOD / "starstone_bp"
RP = MOD / "starstone_rp"
NS = "tel_starstone"
LAUNCH, LANDING = f"{NS}:launch_pad", f"{NS}:landing_pad"
POWERED, SETTING = f"{NS}:powered", f"{NS}:setting"
SETTINGS = 4
LAUNCH_LIGHT, LANDING_LIGHT = 1, 6
# The ring over a powered Landing Pad: four flat sheets, (px above the top, half width in px). Sheet n shows tile n of
# landing_pad_ring (make_block_art.py, RING_STEPS) and is only as wide as its ring.
RING_SHEETS = [(0.75, 3), (1.5, 5), (2.25, 7), (3, 8)]
RING_TICKS = 3                      # per frame
RING_FALL = 2                       # blocks: a fall from here up shows the landing ring, a jump in place (1.25) does not
SIDES = ["north", "south", "west", "east"]
TEXTURES = [f"launch_pad_{part}_{n}_{p}" for part in ("side", "top") for n in range(SETTINGS) for p in ("off", "on")] + \
    [f"landing_pad_{part}_{p}" for part in ("side", "top") for p in ("off", "on")] + ["landing_pad_ring", "pad_no_dust"]
LOOT = {block: f"loot_tables/tel/starstone/blocks/{block.split(':')[1]}.json" for block in (LAUNCH, LANDING)}
# A powered pad sheds no crumbs: the engine throws them when somebody lands, which looked like damage to the pad (owner: the
# ring is enough). The same component covers walking and mining, so those are clean too while it is on.
NO_DUST = {"minecraft:destruction_particles": {"texture": f"{NS}:pad_no_dust"}}
# The middle item says what the pad does: a Breeze throws, a Phantom floats (owner).
RECIPES = {LAUNCH: ("minecraft:breeze_rod", 2), LANDING: ("minecraft:phantom_membrane", 4)}


def material(texture, method):
    look = {"render_method": method} if method else {}
    return {"texture": f"{NS}:{texture}", **look, "face_dimming": False, "ambient_occlusion": 0}


def materials(side, top, powered, method=None, **extra):
    faces = {"*": side, "down": "conduit_end" if powered else "conduit_end_off", "up": top,
             **{face: side for face in SIDES}, **extra}
    return {face: material(texture, method) for face, texture in faces.items()}


def launch_materials(setting, powered):
    p = "on" if powered else "off"
    return materials(f"launch_pad_side_{setting}_{p}", f"launch_pad_top_{setting}_{p}", powered)


def block_file(block, states, base_materials, permutations):
    return {
        "format_version": "1.26.70",
        "minecraft:block": {
            "description": {
                "identifier": block,
                "menu_category": {"category": "items", "group": f"{NS}:itemGroup.name.devices"},
                "states": states,
            },
            "components": {
                "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
                "minecraft:flammable": False,
                "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
                "minecraft:destructible_by_mining": {"base_time_to_destroy": 5},
                "minecraft:liquid_detection": {"detection_rules": [
                    {"liquid_type": "water", "can_contain_liquid": False, "on_liquid_touches": "blocking"}]},
                "minecraft:map_color": "#4c3e5c",
                "minecraft:loot": LOOT[block],
                "minecraft:geometry": "minecraft:geometry.full_block",
                "minecraft:redstone_conductivity": {"redstone_conductor": True},
                "minecraft:material_instances": base_materials,
                "minecraft:movable": {"movement_type": "immovable"},
                "minecraft:light_dampening": 15,
                "minecraft:light_emission": 0,
                "minecraft:entity_fall_on": {"min_fall_distance": RING_FALL},
                block: {},
            },
            "permutations": permutations,
        },
    }


def launch_pad():
    state = "query.block_state('{}') == {}".format
    return block_file(LAUNCH, {SETTING: list(range(SETTINGS)), POWERED: [False, True]}, launch_materials(0, False), [{
        "condition": f"{state(SETTING, n)} && {state(POWERED, str(on).lower())}",
        "components": {"minecraft:material_instances": launch_materials(n, on),
                       **({"minecraft:light_emission": LAUNCH_LIGHT, **NO_DUST} if on else {})},
    } for n in range(SETTINGS) for on in (False, True)])


def landing_pad():
    return block_file(LANDING, {POWERED: [False, True]}, materials("landing_pad_side_off", "landing_pad_top_off", False), [{
        "condition": f"query.block_state('{POWERED}') == true",
        "components": {
            "minecraft:geometry": {"identifier": f"geometry.{NS}.landing_pad", "culling": f"{NS}:culling.landing_pad",
                                   "culling_layer": f"{NS}:culling_layer.landing_pad"},
            # One render method per block: the solid body takes the ring's. Plain alpha_test disappears far away.
            "minecraft:material_instances": materials("landing_pad_side_on", "landing_pad_top_on", True,
                                                      "alpha_test_to_opaque", ring="landing_pad_ring"),
            "minecraft:light_emission": LANDING_LIGHT,
            **NO_DUST,
        },
    }])


def geometry():
    def face(name):
        return {"uv": [0, 0], "uv_size": [16, 16], "material_instance": name}
    return {"format_version": "1.21.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.landing_pad", "texture_width": 16, "texture_height": 16},
        "bones": [
            {"name": "body", "pivot": [0, 0, 0], "cubes": [{
                "origin": [-8, 0, -8], "size": [16, 16, 16], "uv": {f: face(f) for f in [*SIDES, "up", "down"]}}]},
            # Sheet n's tile in the 2 x 2 of one frame; UVs count 16 across the whole frame.
            {"name": "ring", "pivot": [0, 0, 0], "cubes": [{
                "origin": [-half, 16 + up, -half], "size": [2 * half, 0, 2 * half],
                "uv": {f: {"uv": [(n % 2 * 16 + 8 - half) / 2, (n // 2 * 16 + 8 - half) / 2], "uv_size": [half, half],
                           "material_instance": "ring"} for f in ("up", "down")}} for n, (up, half) in enumerate(RING_SHEETS)]},
        ]}]}


def culling():
    return {"format_version": "1.21.80", "minecraft:block_culling_rules": {
        "description": {"identifier": f"{NS}:culling.landing_pad"},
        "rules": [{"direction": f, "condition": "same_culling_layer",
                   "geometry_part": {"bone": "body", "cube": 0, "face": f}} for f in SIDES]}}


def recipe(block):
    middle, count = RECIPES[block]
    return {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{block}_recipe"}, "tags": ["crafting_table"],
        "unlock": [{"item": f"{NS}:crystal"}], "pattern": ["III", "BRB", "BSB"],
        "key": {"I": {"item": "minecraft:iron_ingot"}, "B": {"item": "minecraft:chiseled_stone_bricks"},
                "R": {"item": middle}, "S": {"item": f"{NS}:crystal"}},
        "result": {"item": block, "count": count}}}


def ring(name, emitter, life, size, speed):
    """A flat ring lying over the pad: unlit, widening and fading over its life."""
    age = "(variable.particle_age / variable.particle_lifetime)"
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{NS}:{name}", "basic_render_parameters": {
            "material": "particles_blend", "texture": "textures/tel/starstone/particle/pad_ring"}},
        "components": {
            **emitter,
            "minecraft:emitter_shape_point": {"direction": [0, 1, 0]},
            "minecraft:particle_initial_speed": speed,
            "minecraft:particle_motion_dynamic": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_appearance_billboard": {
                "size": [f"{size[0]} + {size[1]} * {age}"] * 2, "facing_camera_mode": "emitter_transform_xz",
                "uv": {"texture_width": 16, "texture_height": 16, "uv": [0, 0], "uv_size": [16, 16]}},
            "minecraft:particle_appearance_tinting": {"color": [0.45, 0.88, 1.0, f"1.0 - {age}"]},
        }}}


def ring_texture():
    image = Image.new("RGBA", (16, 16), (255, 255, 255, 0))
    for y in range(16):
        for x in range(16):
            r = math.hypot(x - 7.5, y - 7.5)
            if 5.8 <= r < 8:
                image.putpixel((x, y), (255, 255, 255, 255 if 6.4 <= r < 7.5 else 120))
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def text(data, indent=2):
    return dumps(data, indent=indent, ensure_ascii=False).encode("utf-8")


def merged(path, edit, indent):
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    edit(data)
    return text(data, indent)


def catalog(data):
    for category in data["minecraft:crafting_items_catalog"]["categories"]:
        for group in category.get("groups", []):
            items, after = group["items"], f"{NS}:sorter"
            for block in (LAUNCH, LANDING):
                if after in items and block not in items:
                    items.insert(items.index(after) + 1, block)
                after = block


def policy(data):
    for block in (LAUNCH, LANDING):
        entry = json.loads(json.dumps(data["blocks"][f"{NS}:flame_jet"]))
        entry["loot_checks"] = {LOOT[block]: entry["loot_checks"]["loot_tables/tel/starstone/blocks/flame_jet.json"]}
        if block == LANDING:
            entry["property_checks"].pop("RP:local_light")  # its field has its own Vibrant Visuals colour (local_lighting.json)
        data["blocks"][block] = entry


def terrain(data):
    for name in TEXTURES:
        data["texture_data"][f"{NS}:{name}"] = {"textures": f"textures/tel/starstone/blocks/{name}"}


def flipbooks():
    return [{"flipbook_texture": "textures/tel/starstone/blocks/landing_pad_ring", "atlas_tile": f"{NS}:landing_pad_ring",
             "ticks_per_frame": RING_TICKS, "blend_frames": False}]


def build():
    """path (relative to the mod) -> bytes of every file this generator writes."""
    burst = {"minecraft:emitter_rate_steady": {"spawn_rate": 20, "max_particles": 8},
             "minecraft:emitter_lifetime_once": {"active_time": 0.2}}
    # Instant: a steady emitter's first particle comes only after 1 / spawn_rate s, which read as a late ring.
    ripple = {"minecraft:emitter_rate_instant": {"num_particles": 1},
              "minecraft:emitter_lifetime_once": {"active_time": 0.6}}
    files = {
        "starstone_bp/blocks/launch_pad.json": text(launch_pad()),
        "starstone_bp/blocks/landing_pad.json": text(landing_pad()),
        "starstone_rp/models/blocks/landing_pad.geo.json": text(geometry()),
        "starstone_rp/block_culling/landing_pad.json": text(culling()),
        "starstone_rp/textures/flipbook_textures.json": text(flipbooks()),
        "starstone_rp/particles/launch_ring.json": text(ring("launch_ring", burst, 0.35, (0.45, 0.25), 6)),
        "starstone_rp/particles/landing_ring.json": text(ring("landing_ring", ripple, 0.6, (0.6, 1.3), 0)),
        "starstone_rp/textures/tel/starstone/particle/pad_ring.png": ring_texture(),
        # The faint glow of the Elbow's hint: full emissive was far too bright under Vibrant Visuals.
        "starstone_rp/textures/tel/starstone/particle/pad_ring.texture_set.json": text({
            "format_version": "1.21.30", "minecraft:texture_set": {
                "color": "pad_ring", "metalness_emissive_roughness_subsurface": [0, 64, 255, 0]}}),
        "starstone_bp/item_catalog/crafting_item_catalog.json": merged(
            BP / "item_catalog" / "crafting_item_catalog.json", catalog, 2),
        "starstone_bp/block_materials.json": merged(BP / "block_materials.json", policy, 2),
        "starstone_rp/blocks.json": merged(
            RP / "blocks.json", lambda d: d.update({LAUNCH: {"sound": "stone"}, LANDING: {"sound": "stone"}}), 4),
        "starstone_rp/textures/terrain_texture.json": merged(RP / "textures" / "terrain_texture.json", terrain, 4),
    }
    for block in (LAUNCH, LANDING):
        files[f"starstone_bp/recipes/{block.split(':')[1]}.json"] = text(recipe(block))
        files[f"starstone_bp/{LOOT[block]}"] = text({"format_version": "1.0.0", "pools": [{
            "name": "main", "rolls": 1,
            "entries": [{"type": "item", "name": block, "functions": [{"function": "explosion_decay"}]}]}]}, 4)
    return files


def main():
    files = build()
    if "--check" in sys.argv[1:]:
        bad = [p for p, data in files.items() if not (MOD / p).is_file() or (MOD / p).read_bytes() != data]
        for p in bad:
            print(f"DIFFERS: {p}")
        print(f"{len(files) - len(bad)}/{len(files)} files match")
        return 1 if bad else 0
    for p, data in files.items():
        (MOD / p).parent.mkdir(parents=True, exist_ok=True)
        (MOD / p).write_bytes(data)
    print(f"wrote {len(files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
