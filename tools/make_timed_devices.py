"""Generate the timed devices' pack content. Both blocks share one definition shape (working face x setting x
power permutations, from trap_block()).

Spike Trap: the display entity (behaviour + client), its spike model for the three working-face orientations, the
strike animations and the spike texture. Spike positions come from tools/spike_layout.json, which the working-face
art in make_block_art.py also reads, so sockets and spikes cannot drift apart.
Flame Jet: the flame particle effect and its 4-frame flipbook texture (no entity).

Run from the workspace root:  python -I mods/starstone/tools/make_timed_devices.py
Design: docs/TRAPS.md.
"""
import json
import random
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / '.claude' / 'skills' / 'bedrock-blocks' / 'scripts'))
import block_format  # noqa: E402

MOD = Path(__file__).resolve().parents[1]
BP, RP = MOD / 'starstone_bp', MOD / 'starstone_rp'
LAYOUT = json.loads((MOD / 'tools' / 'spike_layout.json').read_text(encoding='utf-8'))
SPIKES = LAYOUT['spikes']

DISPLAY_ID = 'tel_starstone:spike_trap_display'
FACES = ['down', 'up', 'north', 'south', 'west', 'east']
# The working face points back at the placing player, like a piston (owner 2026-11-30): the native
# placement_direction trait stores the way the player looked, so the working face is its opposite.
OPPOSITE = {'down': 'up', 'up': 'down', 'north': 'south', 'south': 'north', 'west': 'east', 'east': 'west'}
FAMILY = {'down': 'down', 'up': 'up', 'north': 'side', 'south': 'side', 'west': 'side', 'east': 'side'}
SETTINGS = range(6)  # 0-2 magenta quick/normal/slow, 3-5 yellow quick/normal/slow (scripts/timedDevices.js)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8', newline='\n')


def material(texture):
    return {'texture': texture, 'face_dimming': False, 'ambient_occlusion': 0}


AXIS = {'down': 'y', 'up': 'y', 'north': 'z', 'south': 'z', 'west': 'x', 'east': 'x'}


def vertical_vents(face, axis):
    """Whether `face` needs the casing with vertical vent slots for the lines to run along `axis` (owner 2026-11-30:
    all sides alike, along the device's axis). Side faces show texture rows horizontally and columns upright; up
    and down faces lay rows along X and columns along Z. Shared with the Conduit's block JSON (packContract test)."""
    return axis == 'y' if AXIS[face] != 'y' else axis == 'z'


def trap_block(block_id, casing, face_texture, back):
    """casing(setting, powered, vertical), face_texture(face) and back(powered) name terrain textures.
    The back face (opposite the working face, toward the placing player's side) shows back()."""
    permutations = []
    for face in FACES:
        for setting in SETTINGS:
            for powered in (False, True):
                materials = {'*': material(casing(setting, powered, False))}
                for side in FACES:
                    if AXIS[side] != AXIS[face]:
                        materials[side] = material(casing(setting, powered, vertical_vents(side, AXIS[face])))
                materials[face] = material(face_texture(face))
                materials[OPPOSITE[face]] = material(back(powered))
                permutations.append({
                    'condition': f"query.block_state('minecraft:facing_direction') == '{OPPOSITE[face]}' && "
                                 f"query.block_state('tel_starstone:setting') == {setting} && "
                                 f"query.block_state('tel_starstone:powered') == {'true' if powered else 'false'}",
                    'components': {'minecraft:material_instances': materials},
                })
    # Armed: a looping native tick registers the trap with the beat (no script work while unpowered).
    # The onTick component lives here with minecraft:tick: a component subscribed to onTick on a state
    # without minecraft:tick is a Content Log error (owner report 2026-11-29).
    permutations.append({
        'condition': "query.block_state('tel_starstone:powered') == true",
        'components': {
            'minecraft:tick': {'interval_range': [20, 20], 'looping': True},
            'minecraft:light_emission': 1,
            # A permutation's custom components REPLACE the base list (documented; owner 2026-11-29: settings
            # could not be changed while powered), so the base component is repeated here.
            block_id: {},
            f'{block_id}_armed': {},
        },
    })
    return {
        'format_version': block_format.CURRENT_FORMAT,
        'minecraft:block': {
            'description': {
                'identifier': block_id,
                'menu_category': {'category': 'items', 'group': 'tel_starstone:itemGroup.name.devices'},
                'traits': {'minecraft:placement_direction': {'enabled_states': ['minecraft:facing_direction']}},
                'states': {'tel_starstone:setting': list(SETTINGS), 'tel_starstone:powered': [False, True]},
            },
            'components': {
                'minecraft:tags': ['minecraft:is_pickaxe_item_destructible'],
                'minecraft:flammable': False,
                'minecraft:destructible_by_explosion': {'explosion_resistance': 6},
                'minecraft:destructible_by_mining': block_format.mining(5, block_format.CURRENT_FORMAT),
                'minecraft:liquid_detection': {'detection_rules': [
                    {'liquid_type': 'water', 'can_contain_liquid': False, 'on_liquid_touches': 'blocking'}]},
                'minecraft:map_color': '#4c3e5c',
                'minecraft:loot': f'loot_tables/tel/starstone/blocks/{block_id.split(":")[1]}.json',
                'minecraft:geometry': 'minecraft:geometry.full_block',
                'minecraft:redstone_conductivity': {'redstone_conductor': True},
                'minecraft:material_instances': {'*': material(casing(0, False, False))},
                # Immovable: the spike display entity and the working face would part company on a push;
                # the Flame Jet follows the Spike Trap so the two behave alike.
                'minecraft:movable': {'movement_type': 'immovable'},
                'minecraft:light_emission': 0,
                block_id: {},
            },
            'permutations': permutations,
        },
    }


def spike_trap():
    return trap_block('tel_starstone:spike_trap', casing_texture('spike_trap'),
                      lambda face: f'tel_starstone:spike_trap_face_{FAMILY[face]}',
                      lambda p: f'tel_starstone:spike_trap_back_{"on" if p else "off"}')


def casing_texture(device):
    """Terrain texture names from make_block_art.py: tel_starstone:<device>_casing_<setting>[_v]_<on|off>."""
    return lambda n, p, v: f'tel_starstone:{device}_casing_{n}{"_v" if v else ""}_{"on" if p else "off"}'


def flame_jet():
    # One round nozzle in the middle reads the same in every orientation: one face texture.
    return trap_block('tel_starstone:flame_jet', casing_texture('flame_jet'),
                      lambda face: 'tel_starstone:flame_jet_face',
                      lambda p: f'tel_starstone:flame_jet_back_{"on" if p else "off"}')


def display_entity():
    return {
        'format_version': block_format.CURRENT_FORMAT,
        'minecraft:entity': {
            'description': {
                'identifier': DISPLAY_ID,
                'is_spawnable': False,
                'is_summonable': True,
                'properties': {'tel_starstone:vertical': {'type': 'int', 'range': [0, 2], 'default': 0, 'client_sync': True}},
            },
            'components': {
                'minecraft:type_family': {'family': ['tel_starstone_spike_display', 'inanimate']},
                'minecraft:collision_box': {'width': 0.1, 'height': 0.1},
                'minecraft:physics': {'has_gravity': False, 'has_collision': False},
                'minecraft:knockback_resistance': {'value': 1.0},
                'minecraft:damage_sensor': {'triggers': {'cause': 'all', 'deals_damage': 'no'}},
                'minecraft:cannot_be_attacked': {},
                'minecraft:fire_immune': {},
                'minecraft:transient': {},
                'minecraft:conditional_bandwidth_optimization': {},
            },
        },
    }


def client_entity():
    return {
        'format_version': '1.10.0',
        'minecraft:client_entity': {'description': {
            'identifier': DISPLAY_ID,
            'materials': {'default': 'entity_alphatest'},
            'textures': {'default': 'textures/tel/starstone/entity/spike_trap'},
            'geometry': {o: f'geometry.tel_starstone.spike_trap_{o}' for o in ('horizontal', 'up', 'down')},
            'animations': {f'strike_{o}': f'animation.tel_starstone.spike_trap.strike_{o}' for o in ('horizontal', 'up', 'down')},
            'render_controllers': ['controller.render.tel_starstone.spike_trap'],
        }},
    }


def render_controller():
    return {
        'format_version': '1.8.0',
        'render_controllers': {'controller.render.tel_starstone.spike_trap': {
            'arrays': {'geometries': {'Array.geo': ['Geometry.horizontal', 'Geometry.up', 'Geometry.down']}},
            'geometry': "Array.geo[query.property('tel_starstone:vertical')]",
            'materials': [{'*': 'Material.default'}],
            'textures': ['Texture.default'],
        }},
    }


# Tapered spike: (end fraction of the length, size factor, uv) per segment; the tip uses the light texture half.
SEGMENTS = [(0.55, 1.0, [0, 0]), (0.85, 0.6, [0, 0]), (1.0, 0.3, [0, 16])]
# Retracted, every spike must sit wholly inside the trap cell (owner 2026-11-30: bases showed 2 px out of the back
# face with a 2 px base and a 16 px retract). BASE_DEPTH: how far a base reaches behind the working face; tilts are
# at most 4 degrees, so a 3 px base edge dips about 0.1 px and 0.5 hides any gap. RETRACT: the strike distance and the
# rest offset; the longest spike (15) rests 0.3 px under the working face, every base 0.2 px inside the back face.
BASE_DEPTH = 0.5
RETRACT = 15.3
assert max(s['length'] for s in SPIKES) < RETRACT < 16 - BASE_DEPTH


def spike_bones(orient):
    """Model space: the entity faces -z (yaw turns it); the default pose is RETRACTED inside the trap cell and the
    strike animation moves bone 'spikes' RETRACT px out. The entity stands at the front cell's bottom centre."""
    bones = [{'name': 'root', 'pivot': [0, 0, 0]}, {'name': 'spikes', 'parent': 'root', 'pivot': [0, 0, 0]}]
    for i, s in enumerate(SPIKES):
        a, b, size, length, tilt = s['a'], s['b'], s['size'], s['length'], s['tilt']
        cubes, start = [], -BASE_DEPTH  # behind the face so tilted bases show no gap
        for end_frac, factor, uv in SEGMENTS:
            end = length * end_frac
            w = max(0.5, size * factor)
            lo, hi = start, end
            if orient == 'horizontal':  # face plane z=+8, out toward -z, retracted +RETRACT
                origin, dims = [a - 8 - w / 2, b - w / 2, 8 - hi + RETRACT], [w, w, hi - lo]
            elif orient == 'up':        # face plane y=0, out toward +y, retracted -RETRACT
                origin, dims = [a - 8 - w / 2, lo - RETRACT, b - 8 - w / 2], [w, hi - lo, w]
            else:                       # down: face plane y=16, out toward -y, retracted +RETRACT
                origin, dims = [a - 8 - w / 2, 16 + RETRACT - hi, b - 8 - w / 2], [w, hi - lo, w]
            cubes.append({'origin': [round(v, 3) for v in origin], 'size': [round(v, 3) for v in dims], 'uv': uv})
            start = end
        pivot = {'horizontal': [a - 8, b, 8 + RETRACT], 'up': [a - 8, -RETRACT, b - 8], 'down': [a - 8, 16 + RETRACT, b - 8]}[orient]
        rotation = [tilt[0], tilt[1], 0] if orient == 'horizontal' else [tilt[0], 0, tilt[1]]
        bones.append({'name': f'spike{i}', 'parent': 'spikes', 'pivot': pivot, 'rotation': rotation, 'cubes': cubes})
    return bones


def geometry():
    return {
        'format_version': '1.12.0',
        'minecraft:geometry': [
            {'description': {'identifier': f'geometry.tel_starstone.spike_trap_{o}', 'texture_width': 32, 'texture_height': 32,
                             'visible_bounds_width': 4, 'visible_bounds_height': 4, 'visible_bounds_offset': [0, 0.5, 0]},
             'bones': spike_bones(o)}
            for o in ('horizontal', 'up', 'down')
        ],
    }


# Strike: out in 0.1 s (2 ticks; damage lands then), hold to 0.35 s, back by 0.7 s.
STRIKE_SECONDS = 0.7
OUT_MOVE = {'horizontal': [0, 0, -RETRACT], 'up': [0, RETRACT, 0], 'down': [0, -RETRACT, 0]}


def animations():
    return {
        'format_version': '1.8.0',
        'animations': {
            f'animation.tel_starstone.spike_trap.strike_{o}': {
                'animation_length': STRIKE_SECONDS,
                'bones': {'spikes': {'position': {'0.0': [0, 0, 0], '0.1': move, '0.35': move, '0.7': [0, 0, 0]}}},
            }
            for o, move in OUT_MOVE.items()
        },
    }


def spike_texture():
    """Iron (vanilla iron-block greys): shafts on the top half, light tips on the bottom half."""
    rng = random.Random(11)
    shaft = [(150, 150, 150), (165, 165, 165), (136, 136, 136), (178, 178, 178)]
    tip = [(222, 222, 222), (205, 205, 205), (238, 238, 238)]
    img = Image.new('RGBA', (32, 32))
    for y in range(32):
        for x in range(32):
            img.putpixel((x, y), (*rng.choice(shaft if y < 16 else tip), 255))
    return img


# ---------------------------------------------------------------- flame jet

# The jet: particles leave the nozzle along variable.direction (set by the script, a unit vector) and live
# long enough to cover variable.reach cells (1 or 2) at FLAME_SPEED; a little spread and growth make a cone.
FLAME_SPEED = 10       # blocks per second
FLAME_SECONDS = 0.3    # how long the nozzle fires per strike


def flame_particle():
    spread = 'Math.random(-0.1, 0.1)'
    return {
        'format_version': '1.10.0',
        'particle_effect': {
            'description': {
                'identifier': 'tel_starstone:flame_jet',
                'basic_render_parameters': {'material': 'particles_blend', 'texture': 'textures/tel/starstone/particle/flame'},
            },
            'components': {
                'minecraft:emitter_rate_steady': {'spawn_rate': 70, 'max_particles': 40},
                'minecraft:emitter_lifetime_once': {'active_time': FLAME_SECONDS},
                'minecraft:emitter_shape_point': {'direction': [
                    f'variable.direction.x + {spread}', f'variable.direction.y + {spread}', f'variable.direction.z + {spread}']},
                'minecraft:particle_lifetime_expression': {
                    'max_lifetime': f'variable.reach / {FLAME_SPEED} + Math.random(0, 0.05)'},
                'minecraft:particle_initial_speed': FLAME_SPEED,
                'minecraft:particle_motion_dynamic': {},
                'minecraft:particle_appearance_billboard': {
                    'size': ['0.12 + 0.28 * variable.particle_age / variable.particle_lifetime',
                             '0.12 + 0.28 * variable.particle_age / variable.particle_lifetime'],
                    'facing_camera_mode': 'lookat_xyz',
                    'uv': {'texture_width': 8, 'texture_height': 32, 'flipbook': {
                        'base_UV': [0, 0], 'size_UV': [8, 8], 'step_UV': [0, 8], 'max_frame': 4,
                        'stretch_to_lifetime': True, 'loop': False}},
                },
                'minecraft:particle_appearance_tinting': {'color': [
                    1, 1, 1, '1 - Math.clamp((variable.particle_age / variable.particle_lifetime - 0.75) / 0.25, 0, 1)']},
            },
        },
    }


def flame_texture():
    """4 frames of 8x8 top to bottom: white-yellow core, orange tongue, red wisp, grey smoke puff. Round blobs
    with a hot centre; deterministic jitter on the rim."""
    rng = random.Random(7)
    frames = [  # (radius, ramp from centre to rim)
        (2.6, [(255, 250, 210), (255, 226, 120), (255, 180, 60)]),
        (3.3, [(255, 214, 110), (255, 150, 40), (226, 90, 24)]),
        (3.6, [(250, 130, 40), (210, 70, 24), (150, 40, 20)]),
        (3.8, [(110, 96, 90), (84, 74, 70), (60, 54, 52)]),
    ]
    img = Image.new('RGBA', (8, 32))
    for f, (radius, ramp) in enumerate(frames):
        for y in range(8):
            for x in range(8):
                r = ((x - 3.5) ** 2 + (y - 3.5) ** 2) ** 0.5 + rng.uniform(-0.35, 0.35)
                if r > radius:
                    continue
                band = min(len(ramp) - 1, int(r / radius * len(ramp)))
                alpha = 255 if r < radius - 0.8 else 170
                img.putpixel((x, f * 8 + y), (*ramp[band], alpha))
    return img


def main():
    write(BP / 'blocks' / 'spike_trap.json', spike_trap())
    write(BP / 'blocks' / 'flame_jet.json', flame_jet())
    write(RP / 'particles' / 'flame_jet.json', flame_particle())
    flame_out = RP / 'textures/tel/starstone/particle/flame.png'
    flame_out.parent.mkdir(parents=True, exist_ok=True)
    flame_texture().save(flame_out)
    write(BP / 'entities' / 'spike_trap_display.json', display_entity())
    write(RP / 'entity' / 'spike_trap_display.entity.json', client_entity())
    write(RP / 'render_controllers' / 'spike_trap.render_controllers.json', render_controller())
    write(RP / 'models' / 'entity' / 'spike_trap.geo.json', geometry())
    write(RP / 'animations' / 'spike_trap.animation.json', animations())
    out = RP / 'textures/tel/starstone/entity/spike_trap.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    spike_texture().save(out)
    print('wrote Spike Trap and Flame Jet blocks, spike display entity, model, animations, spike texture, '
          'flame particle and flame texture')


if __name__ == '__main__':
    main()
