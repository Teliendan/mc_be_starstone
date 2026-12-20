"""Generate the Starstone Sorter's pack files (docs/SORTER.md): block, loot, recipe and its entries in the shared files.

Run from the workspace root:  python -I mods/starstone/tools/make_sorter.py [--check]
Writes every file listed in build() (path -> bytes). --check builds all of them in memory, compares with disk and exits 1
on any difference. Textures: make_block_art.py (sorter_*); the inlet is the Conduit's port.
"""
import json
import sys
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOD.parents[1] / "tools" / "formats"))
from json_files import dumps  # noqa: E402  (the one JSON writer)
BP = MOD / "starstone_bp"
RP = MOD / "starstone_rp"
ID = "tel_starstone:sorter"
POWERED = "tel_starstone:powered"
LOOT = "loot_tables/tel/starstone/blocks/sorter.json"
FILTER_SLOTS = 9
TEXTURES = [f"sorter_side_{d}_{p}" for d in ("down", "left", "right") for p in ("off", "on")] + [
    "sorter_top_off", "sorter_top_on", "sorter_spout", "sorter_base"]

FACES = ["down", "up", "north", "south", "west", "east"]
OPPOSITE = {"up": "down", "down": "up", "north": "south", "south": "north", "east": "west", "west": "east"}
# Looking at a side face from outside, the world direction on the viewer's right (faces show their texture unmirrored).
RIGHT_OF = {"north": "west", "south": "east", "east": "north", "west": "south"}
CLICKED = "query.block_state('minecraft:block_face')"
LOOKED = "query.block_state('minecraft:cardinal_direction')"


def orientations():
    """(condition, spout, inlet), the rule of sorterFaces() in scripts/constants.js."""
    for side in RIGHT_OF:
        yield f"({CLICKED} == 'up' || {CLICKED} == 'down') && {LOOKED} == '{side}'", "down", side
    for side in RIGHT_OF:
        yield f"{CLICKED} == '{side}'", OPPOSITE[side], side


def material(texture):
    return {"texture": f"tel_starstone:{texture}", "face_dimming": False, "ambient_occlusion": 0}


def materials(spout, inlet, powered):
    p = "on" if powered else "off"
    faces = {"up": f"sorter_top_{p}", "down": "sorter_base"}
    for side, right in RIGHT_OF.items():
        turn = "down" if spout == "down" else "right" if spout == right else "left"
        faces[side] = f"sorter_side_{turn}_{p}"
    faces[spout] = "sorter_spout"
    faces[inlet] = "conduit_end" if powered else "conduit_end_off"
    return {"*": material("sorter_base"), **{face: material(faces[face]) for face in FACES}}


def block_file():
    permutations = [{
        "condition": f"{condition} && query.block_state('{POWERED}') == {str(on).lower()}",
        "components": {"minecraft:material_instances": materials(spout, inlet, on)},
    } for condition, spout, inlet in orientations() for on in (False, True)]
    permutations.append({
        "condition": f"query.block_state('{POWERED}') == true",
        "components": {
            "minecraft:tick": {"interval_range": [20, 20], "looping": True},
            "minecraft:light_emission": 1,
            # A permutation's custom components replace the base list: repeat the base one.
            ID: {},
            f"{ID}_armed": {},
        },
    })
    return {
        "format_version": "1.26.70",
        "minecraft:block": {
            "description": {
                "identifier": ID,
                "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.devices"},
                "traits": {
                    "minecraft:placement_position": {"enabled_states": ["minecraft:block_face"]},
                    "minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"]},
                },
                "states": {POWERED: [False, True]},
            },
            "components": {
                "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
                "minecraft:flammable": False,
                "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
                "minecraft:destructible_by_mining": {"base_time_to_destroy": 5},
                "minecraft:liquid_detection": {"detection_rules": [
                    {"liquid_type": "water", "can_contain_liquid": False, "on_liquid_touches": "blocking"}]},
                "minecraft:map_color": "#4c3e5c",
                "minecraft:loot": LOOT,
                "minecraft:geometry": "minecraft:geometry.full_block",
                # Not a redstone conductor: a conducting block would lock the hoppers around it.
                "minecraft:redstone_conductivity": {"redstone_conductor": False},
                # A chest under the spout still opens, as under a hopper.
                "minecraft:chest_obstruction": {"obstruction_rule": "never"},
                # The filter samples. Contents persist, survive state changes and drop on break (native).
                "minecraft:block_entity": {"container": {"slot_count": FILTER_SLOTS, "title": "tel_starstone.sorter.filter"}},
                "minecraft:material_instances": materials("down", "south", False),
                "minecraft:movable": {"movement_type": "immovable"},
                "minecraft:light_emission": 0,
                ID: {},
            },
            "permutations": permutations,
        },
    }


def recipe():
    # Hopper in the middle; Quartz and two Crystals stand for the comparator of a vanilla sorter (owner).
    return {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": "tel_starstone:sorter_recipe"}, "tags": ["crafting_table"],
        "unlock": [{"item": "tel_starstone:crystal"}], "pattern": ["SQS", "CHC", "BDB"],
        "key": {"S": {"item": "tel_starstone:crystal"}, "Q": {"item": "minecraft:quartz"},
                "C": {"item": "minecraft:copper_ingot"}, "H": {"item": "minecraft:hopper"},
                "B": {"item": "minecraft:chiseled_stone_bricks"}, "D": {"item": "tel_starstone:dust"}},
        "result": {"item": ID, "count": 1}}}


def text(data, indent):
    return dumps(data, indent=indent, ensure_ascii=False).encode("utf-8")


def merged(path, edit, indent):
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    edit(data)
    return text(data, indent)


def catalog(data):
    for category in data["minecraft:crafting_items_catalog"]["categories"]:
        for group in category.get("groups", []):
            items = group["items"]
            if "tel_starstone:hologram_pedestal" in items and ID not in items:
                items.insert(items.index("tel_starstone:hologram_pedestal") + 1, ID)


def policy(data):
    entry = json.loads(json.dumps(data["blocks"]["tel_starstone:flame_jet"]))
    entry["loot_checks"] = {LOOT: entry["loot_checks"]["loot_tables/tel/starstone/blocks/flame_jet.json"]}
    data["blocks"][ID] = entry


def terrain(data):
    for name in TEXTURES:
        data["texture_data"][f"tel_starstone:{name}"] = {"textures": f"textures/tel/starstone/blocks/{name}"}


def build():
    """path (relative to the mod) -> bytes of every file this generator writes."""
    return {
        "starstone_bp/blocks/sorter.json": text(block_file(), 2),
        "starstone_bp/recipes/sorter.json": text(recipe(), 2),
        f"starstone_bp/{LOOT}": text({"format_version": "1.0.0", "pools": [{"name": "main", "rolls": 1, "entries": [
            {"type": "item", "name": ID, "functions": [{"function": "explosion_decay"}]}]}]}, 4),
        "starstone_bp/item_catalog/crafting_item_catalog.json": merged(
            BP / "item_catalog" / "crafting_item_catalog.json", catalog, 2),
        "starstone_bp/block_materials.json": merged(BP / "block_materials.json", policy, 2),
        "starstone_rp/blocks.json": merged(RP / "blocks.json", lambda d: d.__setitem__(ID, {"sound": "stone"}), 4),
        "starstone_rp/textures/terrain_texture.json": merged(RP / "textures" / "terrain_texture.json", terrain, 4),
    }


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
