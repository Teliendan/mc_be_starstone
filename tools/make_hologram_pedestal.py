"""Generate the Hologram Pedestal (docs/HOLOGRAM.md).

Run from the workspace root:  python -I mods/starstone/tools/make_hologram_pedestal.py [--check]
Writes every file listed in build() (path -> bytes). --check builds all of them in memory, compares with disk and exits 1
on any difference.

Owner decisions that are still open (docs/HOLOGRAM.md "Decisions D1-D9") live in DECISIONS below: each is one
value. The display constants live in tools/hologram_calibration.json only (the contract with the measuring station: every
constant is its own `v.xx = ` line of the client entity's pre_animation).
"""
import io
import json
import math
import re
import sys
from pathlib import Path

MOD = Path(__file__).resolve().parents[1]
ROOT = MOD.parents[1]
sys.path.insert(0, str(ROOT / "tools" / "formats"))
sys.path.insert(0, str(ROOT / "tools" / "render"))
sys.path.insert(0, str(MOD / "tools"))
sys.path.insert(0, str(ROOT / ".claude" / "skills" / "bedrock-blocks" / "scripts"))
import block_format  # noqa: E402
from json_files import dumps  # noqa: E402  (the one JSON writer)
import starstone_art as art  # noqa: E402
BP = MOD / "starstone_bp"
RP = MOD / "starstone_rp"

ID = "tel_starstone:hologram_pedestal"
DISPLAY_ID = "tel_starstone:hologram_pedestal_display"
GEO_BLOCK = "geometry.tel_starstone.hologram_pedestal"
GEO_ENTITY = "geometry.tel_starstone.hologram_pedestal_display"
ICON = "hologram_pedestal"  # file name; atlas key tel_starstone:<ICON>
STATE_SETTING = "tel_starstone:setting"
STATE_POWERED = "tel_starstone:powered"
LIGHT_FACE = ["light_n", "light_e", "light_s", "light_w"]  # world N/E/S/W, setting % 4
COMPONENTS = ["tel_starstone:hologram_pedestal", "tel_starstone:piston_support", "tel_starstone:hologram_pedestal_on"]
CALIBRATION = json.loads((MOD / "tools" / "hologram_calibration.json").read_text(encoding="utf-8"))

# Open owner decisions (plan section C, 2026-12-04): the planner's recommended option is the default. Change one value here,
# run the generator, then follow the line after the D1-D9 table in docs/HOLOGRAM.md (names are in localization/catalog.json).
DECISIONS = {
    # D2 selection box [x, y, z] in model units: [14, 16, 14] = the floating item is clickable; [14, 4, 14] = base only.
    "selection_size": [14, 16, 14],
    # D3 the support the block gives to blocks placed on it: "stair" = none (sneak-placed torches and buttons do not attach);
    # None = vanilla's default full-face support.
    "support_shape": "stair",
    # D5 Creative group position: "last" or "after_lamp".
    "catalog_position": "after_lamp",
    # D9 lens look: True = dark lens while unpowered, lit while powered; False = always lit.
    "lens_dark_unpowered": True,
}

COLLISION_SIZE = [14, 4, 14]
ITEM_Y = CALIBRATION["item_y"]
RING_TICKS = 40
RING_RISE = 9.0
RING_GROW = 1.5
SIDE_TEXTURES = ["side", "top_off", "top_on", "light_off", "light_magenta", "light_yellow"]


# --- helpers ----------------------------------------------------------------------------------------

def text(data, indent=2):
    return dumps(data, indent=indent, ensure_ascii=False).encode("utf-8")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def merged(path, edit, indent):
    data = read_json(path)
    edit(data)
    return text(data, indent)


def png(canvas):
    buf = io.BytesIO()
    canvas.image().save(buf, format="PNG")
    return buf.getvalue()


def tga(image):
    buf = io.BytesIO()
    image.save(buf, format="TGA")
    return buf.getvalue()


def texture_set(stem, mers):
    """The .texture_set.json of one texture: an inline MERS(S) array or the name of a *_mers.tga beside it."""
    return text({"format_version": "1.21.30", "minecraft:texture_set": {
        "color": stem, "metalness_emissive_roughness_subsurface": mers}})


def flt(value):
    """A Molang number with a decimal point."""
    return repr(float(value))


# --- Block --------------------------------------------------------------------------------------

def material(texture):
    return {"texture": texture, "face_dimming": False, "ambient_occlusion": 0}


def materials(top, lit=None, colour=None):
    out = {"*": material("tel_starstone:hologram_side"), "top": material(f"tel_starstone:hologram_{top}")}
    for face in LIGHT_FACE:
        out[face] = material(f"tel_starstone:hologram_light_{colour if face == lit else 'off'}")
    return out


def block_file():
    off_top = "top_off" if DECISIONS["lens_dark_unpowered"] else "top_on"
    components = {
        "minecraft:geometry": GEO_BLOCK,
        "minecraft:material_instances": materials(off_top),
        "minecraft:collision_box": block_format.collision([([-7, 0, -7], COLLISION_SIZE)], block_format.CURRENT_FORMAT),
        "minecraft:selection_box": {"origin": [-7, 0, -7], "size": DECISIONS["selection_size"]},
        "minecraft:light_dampening": 0,
        "minecraft:light_emission": 0,
        "minecraft:destructible_by_mining": block_format.mining(0.3, block_format.CURRENT_FORMAT),
        "minecraft:destructible_by_explosion": {"explosion_resistance": 0.3},
        "minecraft:movable": {"movement_type": "immovable"},
        "minecraft:flammable": False,
        "minecraft:liquid_detection": {"detection_rules": [{
            "liquid_type": "water", "can_contain_liquid": True, "on_liquid_touches": "no_reaction",
            "stops_liquid_flowing_from_direction": [], "use_liquid_clipping": False}]},
        "minecraft:loot": "loot_tables/tel/starstone/blocks/hologram_pedestal.json",
        # The pedestal stands on its block below only (fixed face up): listen to that direction, not all six.
        "minecraft:neighbor_change": {"neighbor_directions": ["down"]},
        COMPONENTS[0]: {},
        COMPONENTS[1]: {},
    }
    if DECISIONS["support_shape"]:
        components["minecraft:support"] = {"shape": DECISIONS["support_shape"]}
    # A permutation's custom components REPLACE the base list: the powered one names all three next to its native tick.
    permutations = [{
        "condition": f"query.block_state('{STATE_POWERED}') == true",
        "components": {
            "minecraft:light_emission": 7,
            "minecraft:tick": {"interval_range": [40, 40], "looping": True},
            **{name: {} for name in COMPONENTS},
        },
    }]
    for s in range(8):
        permutations.append({
            "condition": f"query.block_state('{STATE_POWERED}') == true && query.block_state('{STATE_SETTING}') == {s}",
            "components": {"minecraft:material_instances": materials("top_on", LIGHT_FACE[s % 4], "magenta" if s < 4 else "yellow")},
        })
    return {
        "format_version": block_format.CURRENT_FORMAT,
        "minecraft:block": {
            "description": {
                "identifier": ID,
                "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.devices"},
                # No placement trait and no mount state: the mount face is fixed to "up" in constants.js (FIXED_MOUNT_FACE).
                "states": {STATE_SETTING: list(range(8)), STATE_POWERED: [False, True]},
            },
            "components": components,
            "permutations": permutations,
        },
    }


def item_file():
    return {"format_version": block_format.CURRENT_FORMAT, "minecraft:item": {
        "description": {"identifier": ID, "menu_category": {"category": "items", "group": "tel_starstone:itemGroup.name.devices"}},
        "components": {"minecraft:icon": "tel_starstone:" + ICON, "minecraft:display_name": {"value": f"tile.{ID}.name"},
                       "minecraft:block_placer": {"block": ID, "replace_block_item": True}}}}


def loot_file():
    return {"format_version": "1.0.0", "pools": [{"name": "main", "rolls": 1, "entries": [{"type": "item", "name": ID}]}]}


def recipe_file():
    return {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": "tel_starstone:hologram_pedestal_recipe"}, "tags": ["crafting_table"],
        "unlock": [{"item": "tel_starstone:crystal"}], "pattern": [" P ", " C ", "SSS"],
        "key": {"P": {"item": "minecraft:glass_pane"}, "C": {"item": "tel_starstone:crystal"},
                "S": {"item": "minecraft:smooth_stone_slab"}},
        "result": {"item": ID, "count": 1}}}


# --- Display entity ---------------------------------------------------------------------------

def entity_bp():
    props = {
        "tel_starstone:setting": {"type": "int", "range": [0, 7], "default": 0, "client_sync": True},
        # 0 block, 1 flat, 2 tool, 3 reserved (sprite class, measuring station), 4 attachable (chosen on the client).
        "tel_starstone:style": {"type": "int", "range": [0, 7], "default": 1, "client_sync": True},
    }
    return {
        "format_version": block_format.CURRENT_FORMAT,
        "minecraft:entity": {
            "description": {"identifier": DISPLAY_ID, "is_spawnable": False, "is_summonable": True, "properties": props},
            "components": {
                "minecraft:type_family": {"family": ["tel_starstone_holo_display", "inanimate"]},
                "minecraft:collision_box": {"width": 0.1, "height": 0.1},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:knockback_resistance": {"value": 1.0},
                "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
                "minecraft:cannot_be_attacked": {},
                "minecraft:fire_immune": {},
                "minecraft:transient": {},
                "minecraft:conditional_bandwidth_optimization": {},
            },
        },
    }


def assert_float_literals(data):
    """Every float property needs float literals for its default and both range bounds (an integer literal makes the engine
    drop ALL the entity's properties, 1.26.65). Round-trips the written text with literal-type markers."""
    marked = json.loads(data.decode("utf-8"), parse_float=lambda t: ("F", t), parse_int=lambda t: ("I", t))
    count = 0
    for name, prop in marked["minecraft:entity"]["description"]["properties"].items():
        if prop["type"] == "float":
            values = [prop["default"], *prop["range"]]
            assert all(isinstance(v, tuple) and v[0] == "F" for v in values), f"{name}: float literals needed: {values}"
            count += 1
    return count


def solid_cube(origin, size, u, v):
    """A cube whose six faces all sample one texel at (u, v): colour columns of the entity texture."""
    face = {"uv": [u, v], "uv_size": [1, 1]}
    return {"origin": origin, "size": size, "uv": {f: dict(face) for f in ("north", "south", "east", "west", "up", "down")}}


RING_U, EMITTER_U = 17, 21


def entity_geo():
    bones = [{"name": "root", "pivot": [0, 0, 0]},
             {"name": "emitter", "parent": "root", "pivot": [0, 0, 0],
              "cubes": [solid_cube([-2, 4.05, -2], [4, 0.3, 4], EMITTER_U, 1)]},
             {"name": "disc", "parent": "root", "pivot": [0, 4.42, 0], "cubes": [{
                 "origin": [-5, 4.42, -5], "size": [10, 0, 10],
                 "uv": {"up": {"uv": [0, 0], "uv_size": [16, 16]}, "down": {"uv": [0, 0], "uv_size": [16, 16]}}}]}]
    for ring in ("ring_a", "ring_b"):
        cubes = [solid_cube([-2, 4.5, -2], [4, 0.2, 0.3], RING_U, 1), solid_cube([-2, 4.5, 1.7], [4, 0.2, 0.3], RING_U, 1),
                 solid_cube([-2, 4.5, -1.7], [0.3, 0.2, 3.4], RING_U, 1), solid_cube([1.7, 4.5, -1.7], [0.3, 0.2, 3.4], RING_U, 1)]
        bones.append({"name": ring, "parent": "root", "pivot": [0, 0, 0], "cubes": cubes})
    # held-item rig: spin (yaw) > comp (compensation) > holder (per-style rotation and scale) > rightItem
    pv = [0, ITEM_Y, 0]
    bones.append({"name": "spin", "parent": "root", "pivot": pv})
    bones.append({"name": "comp", "parent": "spin", "pivot": pv})
    bones.append({"name": "holder", "parent": "comp", "pivot": pv})
    bones.append({"name": "rightItem", "parent": "holder", "pivot": pv})
    return {
        "format_version": "1.16.0",
        "minecraft:geometry": [{
            "description": {"identifier": GEO_ENTITY, "texture_width": 32, "texture_height": 16,
                            "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.6, 0]},
            "bones": bones,
        }],
    }


def clock_lines():
    """The world clock (docs/HOLOGRAM.md, "The world clock") behind the rings, the bob and the flicker. Below 2^24
    ticks q.time_stamp is exact and this is mod(T, 80) + frame_alpha. Above it the stamp steps (float32), so every client
    interpolates between steps."""
    turn = CALIBRATION["clock_ticks"]
    return [
        "v.ts = q.time_stamp;",
        f"v.q = math.mod(v.ts, {turn});",
        "v.step = (v.ts < 16777216) ? 1 : ((v.ts < 33554432) ? 2 : ((v.ts < 67108864) ? 4 : ((v.ts < 134217728) ? 8 : "
        "((v.ts < 268435456) ? 16 : ((v.ts < 536870912) ? 32 : 64)))));",
        "v.since = (v.q == v.lq) ? v.since + q.delta_time * 20 : 0;",
        "v.lq = v.q;",
        "v.t = (v.step == 1) ? v.q + q.frame_alpha : v.q + math.min(v.since, v.step);",
    ]


CONSTANT_KEYS = [("face", "face"), ("fx", "fx"), ("fy", "fy"), ("fz", "fz"), ("sz", "size"), ("rx", "rx"), ("ry", "ry")]


def constant_line(var, key):
    """One select on v.cls over the styles that differ from the fallback; every unlisted index (1, 3, 5..7) gets the fallback."""
    styles = CALIBRATION["styles"]
    fallback = styles[CALIBRATION["fallback"]][key]
    cases = [(s["index"], s[key]) for s in styles.values() if s["index"] != styles[CALIBRATION["fallback"]]["index"]]
    expr = flt(fallback)
    for index, value in reversed(cases):
        expr = f"((v.cls == {index}) ? {flt(value)} : {expr})"
    # strip the outermost parentheses of the first case for readability
    if expr.startswith("(") and expr.endswith(")"):
        expr = expr[1:-1]
    return f"v.{var} = {expr};"


def pre_animation():
    m = CALIBRATION["motion"]
    clock = CALIBRATION["clock_ticks"]
    lines = clock_lines() + [
        "v.s = q.property('tel_starstone:setting');",
        f"v.ring = math.mod(v.t, {RING_TICKS}) / {RING_TICKS};",
        "v.att = q.equipped_item_is_attachable(0);",
        "v.cls = v.att ? 4 : q.property('tel_starstone:style');",
    ]
    lines += [constant_line(var, key) for var, key in CONSTANT_KEYS]
    # Billboard: every client turns the item to its own camera; v.face is the per-style offset. Settings 0-3 (magenta light)
    # flicker, 4-7 (yellow) do not; the lit light (v.s % 4) is the bob phase. v.tp is the bob time, wrapped within the clock.
    # The flicker runs on v.tf = clock + a per-pedestal seed from the display entity's own position (each coordinate reduced
    # first so huge coordinates stay exact in float32; abs guards a negative fmod), so neighbours blink at their own moments.
    # (Molang: a query that returns a non-number must not sit inside ||, hence v.att above and ternaries only.)
    lines += [
        "v.yaw = q.camera_rotation(1) - q.body_y_rotation + v.face;",
        f"v.tp = math.mod(v.t + math.mod(v.s, 4) * {flt(m['phase_ticks'])}, {flt(clock)});",
        f"v.bob = math.sin(v.tp * {flt(360 / m['bob_ticks'])}) * {flt(m['bob_amplitude'])};",
        f"v.seed = math.mod(math.abs(math.mod(math.floor(q.position(0)), {clock}) * {m['seed_x']} + "
        f"math.mod(math.floor(q.position(2)), {clock}) * {m['seed_z']}), {clock});",
        f"v.tf = math.mod(v.t + v.seed, {flt(clock)});",
        f"v.flick = (v.s < 4) ? (((math.mod(math.floor(v.tf), {m['flicker_every']}) == 0) || "
        f"(math.mod(math.floor(v.tf + {m['flicker_offset']}), {m['flicker_gap']}) < {m['flicker_width']})) ? 1 : 0) : 0;",
    ]
    return lines


def entity_rp():
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": DISPLAY_ID,
        "materials": {"additive": "entity_beam_additive"},
        "textures": {"default": "textures/tel/starstone/entity/hologram_pedestal"},
        "geometry": {"default": GEO_ENTITY},
        "animations": {"spin": "animation.tel_starstone.hologram_pedestal.spin", "rings": "animation.tel_starstone.hologram_pedestal.rings"},
        "scripts": {"initialize": ["v.lq = -1.0;", "v.since = 0.0;"], "pre_animation": pre_animation(), "animate": ["spin", "rings"]},
        "render_controllers": ["controller.render.tel_starstone.hologram_pedestal"],
        "enable_attachables": True,
        "held_item_ignores_lighting": True,
    }}}


def animations():
    ring_b = "math.mod(v.ring + 0.5, 1)"
    return {"format_version": "1.8.0", "animations": {
        "animation.tel_starstone.hologram_pedestal.spin": {"loop": True, "bones": {
            "spin": {"rotation": [0, "v.yaw", 0], "position": [f"v.flick * {flt(CALIBRATION['motion']['flicker_shift'])}", "v.bob", 0]},
            "comp": {"position": ["v.fx * v.sz", "v.fy * v.sz", "v.fz * v.sz"]},
            "holder": {"rotation": ["v.rx", "v.ry", 0], "scale": "v.sz * (1 - v.flick)"}}},
        "animation.tel_starstone.hologram_pedestal.rings": {"loop": True, "bones": {
            "ring_a": {"position": [0, f"v.ring * {flt(RING_RISE)}", 0],
                       "scale": [f"1 + v.ring * {flt(RING_GROW)}", 1, f"1 + v.ring * {flt(RING_GROW)}"]},
            "ring_b": {"position": [0, f"{ring_b} * {flt(RING_RISE)}", 0],
                       "scale": [f"1 + {ring_b} * {flt(RING_GROW)}", 1, f"1 + {ring_b} * {flt(RING_GROW)}"]}}},
    }}


def render_controllers():
    return {"format_version": "1.8.0", "render_controllers": {"controller.render.tel_starstone.hologram_pedestal": {
        "geometry": "Geometry.default",
        "materials": [{"*": "Material.additive"}],
        "textures": ["Texture.default"],
        # Only the beam parts are named: root, spin, comp, holder and rightItem stay out (the held item is the engine's).
        "part_visibility": [{"emitter": True}, {"disc": True}, {"ring_*": True}],
    }}}


# --- Block geometry ---------------------------------------------------------------------------

def block_cube(origin, size, faces):
    uv = {}
    for name, (u, s, mi) in faces.items():
        d = {"uv": u, "uv_size": s}
        if mi:
            d["material_instance"] = mi
        uv[name] = d
    return {"origin": origin, "size": size, "uv": uv}


def block_geo():
    all_faces = ("north", "south", "east", "west", "up", "down")
    base_faces = {f: ([1, 0], [14, 4], None) for f in ("north", "south", "east", "west")}
    base_faces["down"] = ([1, 1], [14, 14], None)
    base_faces["up"] = ([1, 1], [14, 14], "top")
    base = block_cube([-7, 0, -7], [14, 4, 14], base_faces)

    def light(mi, origin, size):
        return block_cube(origin, size, {f: ([0, 0], [16, 16], mi) for f in all_faces})

    lights = [
        light("light_n", [-1, 4, -7], [2, 0.5, 1]),
        light("light_s", [-1, 4, 6], [2, 0.5, 1]),
        light("light_e", [-7, 4, -1], [1, 0.5, 2]),  # world east is geo -x
        light("light_w", [6, 4, -1], [1, 0.5, 2]),
    ]
    return {"format_version": "1.21.0", "minecraft:geometry": [{
        "description": {"identifier": GEO_BLOCK, "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "base", "pivot": [0, 0, 0], "cubes": [base]}, {"name": "lights", "pivot": [0, 0, 0], "cubes": lights}]}]}


# --- Art ----------------------------------------------------------------------------------------

def hexc(code):
    return art.hexes(code)[0]


LENS_CENTRE = 7.5


def lens_ramp(lit):
    """(outer rim, body, core) of the round lens: dark crystal while unpowered, the bright ramp when lit."""
    return (art.CRYSTAL[1], art.CRYSTAL[3], art.CRYSTAL[5]) if lit else (art.CRYSTAL[0], art.CRYSTAL[1], art.CRYSTAL[2])


def make_top(lit):
    c = art.Canvas(16, 16, art.METAL[1])
    # the face the model shows is texels 1..14: bevel lit from the top-left, plate, shadow bottom-right
    c.rect(1, 1, 14, 14, art.METAL[3])
    c.rect(2, 2, 13, 13, art.METAL[2])
    for i in range(1, 15):
        for xy in ((i, 1), (1, i)):
            c[xy] = art.METAL[5]
        for xy in ((i, 14), (14, i)):
            c[xy] = art.METAL[1]
    c[1, 1] = art.METAL[6]
    # four slots at the edge middles, one under each light cube
    for x0, y0, x1, y1 in ((6, 1, 9, 2), (6, 13, 9, 14), (1, 6, 2, 9), (13, 6, 14, 9)):
        c.rect(x0, y0, x1, y1, art.METAL[0])
    # a shallow dish around the lens (one step lighter, a groove at its rim) and a rivet in each corner
    for y in range(2, 14):
        for x in range(2, 14):
            d = math.hypot(x - LENS_CENTRE, y - LENS_CENTRE)
            if d <= 6.2 and c[x, y] == art.METAL[2]:
                c[x, y] = art.METAL[1] if 4.4 < d <= 5.2 else art.METAL[3]
    for x, y in ((3, 3), (12, 3), (3, 12), (12, 12)):
        c[x, y] = art.METAL[5]
        c[x + 1, y + 1] = art.METAL[1]
    # round lens, radius 3.4
    rim, body, core = lens_ramp(lit)
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - LENS_CENTRE, y - LENS_CENTRE)
            if d <= 3.4:
                c[x, y] = rim if d > 2.7 else (body if d > 1.3 else core)
    c[6, 6] = art.CRYSTAL[5] if lit else art.CRYSTAL[2]  # highlight, top-left
    return c


def make_top_mers():
    """Per-texel MERS of the lit top: only the lens glows."""
    from PIL import Image
    out = Image.new("RGBA", (16, 16), (0, 0, 200, 0))
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - LENS_CENTRE, y - LENS_CENTRE)
            if d <= 3.4:
                out.putpixel((x, y), (0, 90 if d > 2.7 else 170, 200, 0))
    return out


def make_side():
    c = art.Canvas(16, 16, art.METAL[1])
    c.rect(1, 0, 14, 0, art.METAL[5])
    c.rect(1, 1, 14, 1, art.METAL[4])
    c.rect(1, 2, 14, 2, art.METAL[3])
    c.rect(1, 3, 14, 3, art.METAL[1])
    for x in (3, 12):
        c[x, 1] = art.METAL[6]  # rivets
    return c


def make_light(centre, rim):
    c = art.Canvas(16, 16, hexc(centre))
    for i in range(16):
        for xy in ((i, 0), (i, 15), (0, i), (15, i)):
            c[xy] = hexc(rim)
    return c


def make_beam():
    c = art.Canvas(32, 16)
    for y in range(16):          # radial glow disc, columns 0..15
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5) / 8.0
            if d < 1.0:
                c[x, y] = (120, 220, 255, int(190 * (1.0 - d) ** 1.5) + 4)
    c.rect(RING_U - 1, 0, RING_U + 2, 15, (170, 235, 255, 200))
    c.rect(EMITTER_U - 1, 0, EMITTER_U + 2, 15, (90, 200, 255, 180))
    return c


def make_icon():
    """The placed block seen from above (flat device icon rule): the lit top with the first setting's light and an outline."""
    top = make_top(True)
    c = art.Canvas(16, 16)
    for y in range(2, 14):
        for x in range(2, 14):
            c[x, y] = top[x, y]
    for x in (7, 8):
        c[x, 2] = hexc("#ff7bf2")
    c.outline(lambda x, y: art.METAL[0])
    return c


# --- Build ------------------------------------------------------------------------------------

def build():
    """path (relative to the mod) -> bytes of every file this generator owns."""
    out = {}
    out["starstone_bp/blocks/hologram_pedestal.json"] = text(block_file())
    out["starstone_bp/items/hologram_pedestal.json"] = text(item_file())
    out["starstone_bp/loot_tables/tel/starstone/blocks/hologram_pedestal.json"] = text(loot_file(), 4)
    out["starstone_bp/recipes/hologram_pedestal.json"] = text(recipe_file())
    entity = text(entity_bp())
    assert assert_float_literals(entity) == 0
    out["starstone_bp/entities/hologram_pedestal_display.json"] = entity
    out["starstone_rp/models/blocks/hologram_pedestal.geo.json"] = text(block_geo())
    out["starstone_rp/models/entity/hologram_pedestal_display.geo.json"] = text(entity_geo())
    out["starstone_rp/entity/hologram_pedestal_display.entity.json"] = text(entity_rp())
    out["starstone_rp/animations/hologram_pedestal.animation.json"] = text(animations())
    out["starstone_rp/render_controllers/hologram_pedestal.render_controllers.json"] = text(render_controllers())

    tex = "starstone_rp/textures/tel/starstone/blocks/hologram"
    blocks = {
        "side": (make_side(), [0, 0, 200, 0]),
        "top_off": (make_top(False), [0, 0, 200, 0]),
        "top_on": (make_top(True), "top_on_mers"),
        "light_off": (art.Canvas(16, 16, art.METAL[1]), [0, 0, 200, 0]),
        "light_magenta": (make_light("#ff7bf2", "#c23cb8"), [0, 90, 128, 0]),
        "light_yellow": (make_light("#ffe866", "#e0b417"), [0, 90, 128, 0]),
    }
    assert list(blocks) == SIDE_TEXTURES
    blocks["light_off"][0].rect(0, 0, 15, 0, art.METAL[0])
    for name, (canvas, mers) in blocks.items():
        out[f"{tex}/{name}.png"] = png(canvas)
        out[f"{tex}/{name}.texture_set.json"] = texture_set(name, mers)
    out[f"{tex}/top_on_mers.tga"] = tga(make_top_mers())
    out["starstone_rp/textures/tel/starstone/entity/hologram_pedestal.png"] = png(make_beam())
    out["starstone_rp/textures/tel/starstone/entity/hologram_pedestal.texture_set.json"] = texture_set("hologram_pedestal", [0, 96, 255, 0])
    out[f"starstone_rp/textures/tel/starstone/items/{ICON}.png"] = png(make_icon())
    out[f"starstone_rp/textures/tel/starstone/items/{ICON}.texture_set.json"] = texture_set(ICON, [0, 0, 200, 0])

    def terrain(data):
        for name in SIDE_TEXTURES:
            data["texture_data"][f"tel_starstone:hologram_{name}"] = {"textures": f"textures/tel/starstone/blocks/hologram/{name}"}
    out["starstone_rp/textures/terrain_texture.json"] = merged(RP / "textures" / "terrain_texture.json", terrain, 4)

    def items(data):
        data["texture_data"]["tel_starstone:" + ICON] = {"textures": f"textures/tel/starstone/items/{ICON}"}
    out["starstone_rp/textures/item_texture.json"] = merged(RP / "textures" / "item_texture.json", items, 4)
    out["starstone_rp/blocks.json"] = merged(RP / "blocks.json", lambda d: d.__setitem__(ID, {"sound": "glass"}), 4)

    def catalog(data):
        for category in data["minecraft:crafting_items_catalog"]["categories"]:
            for group in category.get("groups", []):
                items = group["items"]
                if "tel_starstone:lamp" in items and ID not in items:
                    if DECISIONS["catalog_position"] == "after_lamp":
                        items.insert(items.index("tel_starstone:lamp") + 1, ID)
                    else:
                        items.append(ID)
    out["starstone_bp/item_catalog/crafting_item_catalog.json"] = merged(
        BP / "item_catalog" / "crafting_item_catalog.json", catalog, 2)

    def policy(data):
        data["blocks"][ID] = json.loads(json.dumps(data["blocks"]["tel_starstone:lamp"]))
    out["starstone_bp/block_materials.json"] = merged(BP / "block_materials.json", policy, 2)
    check(out)
    return out


def check(files):
    """Assertions on what the engine punishes, run on the bytes that will be written."""
    from bedrock_model import model_faces
    geo = json.loads(files["starstone_rp/models/entity/hologram_pedestal_display.geo.json"])["minecraft:geometry"][0]
    mats = {k: {"asset": "x", "renderMethod": "blend"} for k in ("*", "north", "south", "east", "west", "up", "down")}
    boxes = {}
    for f in model_faces(geo, mats, strict=False):
        boxes[(f.box[0], f.box[1])] = f.box[2]
    for (bone, idx), pts in boxes.items():
        xs, ys, zs = ([p[i] for p in pts] for i in range(3))
        assert -8 <= min(xs) and max(xs) <= 8 and -8 <= min(zs) and max(zs) <= 8 and 0 <= min(ys) and max(ys) <= 16, \
            f"cube {bone}[{idx}] leaves the cell"
    bones = {b["name"]: b for b in geo["bones"]}
    assert [b["name"] for b in geo["bones"]].count("rightItem") == 1 and "cubes" not in bones["rightItem"]
    chain, n = [], "rightItem"
    while n:
        chain.append(n)
        n = bones[n].get("parent")
    assert chain == ["rightItem", "holder", "comp", "spin", "root"], chain
    client = json.loads(files["starstone_rp/entity/hologram_pedestal_display.entity.json"])
    pre = client["minecraft:client_entity"]["description"]["scripts"]["pre_animation"]
    for var, key in CONSTANT_KEYS:
        assert sum(line.startswith(f"v.{var} = ") for line in pre) == 1, f"v.{var} must appear exactly once"
    for prefix in ("v.ts = ", "v.yaw = ", "v.tp = ", "v.bob = ", "v.seed = ", "v.tf = ", "v.flick = ", "v.q = ", "v.step = ", "v.since = ", "v.lq = ", "v.t = "):
        assert sum(line.startswith(prefix) for line in pre) == 1, prefix
    for line in pre:
        var = line.split(" = ")[0]
        if var in ("v.face", "v.fx", "v.fy", "v.fz", "v.sz", "v.rx", "v.ry"):
            body = re.sub(r"v\.cls == \d+", "", line.split(" = ", 1)[1])
            numbers = re.findall(r"-?\d+(?:\.\d+)?", body)
            assert numbers and all("." in n for n in numbers), f"{line}: every number needs a decimal point"
    block = json.loads(files["starstone_bp/blocks/hologram_pedestal.json"])["minecraft:block"]
    assert len(block["description"]["states"][STATE_SETTING]) * len(block["description"]["states"][STATE_POWERED]) == 16
    powered = block["permutations"][0]["components"]
    assert all(name in powered for name in COMPONENTS) and "minecraft:tick" in powered


def main():
    check_only = "--check" in sys.argv[1:]
    files = build()
    if check_only:
        bad = [p for p, data in files.items() if not (MOD / p).is_file() or (MOD / p).read_bytes() != data]
        for p in bad:
            print(f"DIFFERS: {p}")
        print(f"{len(files) - len(bad)}/{len(files)} files match")
        return 1 if bad else 0
    for p, data in files.items():
        target = MOD / p
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        print(p)
    print(f"wrote {len(files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
