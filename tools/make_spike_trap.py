"""Generate the Spike Trap pack content: the block definition (working face x setting x power permutations),
the display entity (behaviour + client), its spike model for the three working-face orientations, the strike
animations and the spike texture. Spike positions come from tools/spike_layout.json, which the working-face
art in make_block_art.py also reads, so sockets and spikes cannot drift apart.

Run from the workspace root:  python -I mods/starstone/tools/make_spike_trap.py
Design: docs/DESIGN.md "Timed devices and the Spike Trap".
"""
import json
import random
from pathlib import Path

from PIL import Image

MOD = Path(__file__).resolve().parents[1]
BP, RP = MOD / 'starstone_bp', MOD / 'starstone_rp'
LAYOUT = json.loads((MOD / 'tools' / 'spike_layout.json').read_text(encoding='utf-8'))
SPIKES = LAYOUT['spikes']

BLOCK_ID = 'starstone:spike_trap'
DISPLAY_ID = 'starstone:spike_trap_display'
FACES = ['down', 'up', 'north', 'south', 'west', 'east']
FAMILY = {'down': 'down', 'up': 'up', 'north': 'side', 'south': 'side', 'west': 'side', 'east': 'side'}
SETTINGS = range(6)  # 0-2 magenta quick/normal/slow, 3-5 yellow quick/normal/slow (scripts/timedDevices.js)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8', newline='\n')


def material(texture):
    return {'texture': texture, 'face_dimming': False, 'ambient_occlusion': 0}


def casing_texture(setting, powered):
    return f'starstone:spike_trap_casing_{setting}_{"on" if powered else "off"}'


def block():
    permutations = []
    for face in FACES:
        for setting in SETTINGS:
            for powered in (False, True):
                permutations.append({
                    'condition': f"query.block_state('minecraft:block_face') == '{face}' && "
                                 f"query.block_state('starstone:setting') == {setting} && "
                                 f"query.block_state('starstone:powered') == {'true' if powered else 'false'}",
                    'components': {'minecraft:material_instances': {
                        '*': material(casing_texture(setting, powered)),
                        face: material(f'starstone:spike_trap_face_{FAMILY[face]}'),
                    }},
                })
    # Armed: a looping native tick registers the trap with the beat (no script work while unpowered).
    # The onTick component lives here with minecraft:tick: a component subscribed to onTick on a state
    # without minecraft:tick is a Content Log error (owner report 2026-11-29).
    permutations.append({
        'condition': "query.block_state('starstone:powered') == true",
        'components': {
            'minecraft:tick': {'interval_range': [20, 20], 'looping': True},
            'minecraft:light_emission': 1,
            # A permutation's custom components REPLACE the base list (documented; owner 2026-11-29: settings
            # could not be changed while powered), so the base component is repeated here.
            'starstone:spike_trap': {},
            'starstone:spike_trap_armed': {},
        },
    })
    return {
        'format_version': '1.26.50',
        'minecraft:block': {
            'description': {
                'identifier': BLOCK_ID,
                'menu_category': {'category': 'items'},
                'traits': {'minecraft:placement_position': {'enabled_states': ['minecraft:block_face']}},
                'states': {'starstone:setting': list(SETTINGS), 'starstone:powered': [False, True]},
            },
            'components': {
                'minecraft:tags': ['minecraft:is_pickaxe_item_destructible'],
                'minecraft:flammable': False,
                'minecraft:destructible_by_explosion': {'explosion_resistance': 6},
                'minecraft:destructible_by_mining': {'seconds_to_destroy': 5},
                'minecraft:liquid_detection': {'detection_rules': [
                    {'liquid_type': 'water', 'can_contain_liquid': False, 'on_liquid_touches': 'blocking'}]},
                'minecraft:map_color': [30, 40, 60],
                'minecraft:loot': 'loot_tables/blocks/spike_trap.json',
                'minecraft:geometry': 'minecraft:geometry.full_block',
                'minecraft:redstone_conductivity': {'redstone_conductor': True},
                'minecraft:material_instances': {'*': material(casing_texture(0, False))},
                # Immovable: the display entity and the working face would part company on a push.
                'minecraft:movable': {'movement_type': 'immovable'},
                'minecraft:light_emission': 0,
                'starstone:spike_trap': {},
            },
            'permutations': permutations,
        },
    }


def display_entity():
    return {
        'format_version': '1.26.50',
        'minecraft:entity': {
            'description': {
                'identifier': DISPLAY_ID,
                'is_spawnable': False,
                'is_summonable': True,
                'properties': {'starstone:vertical': {'type': 'int', 'range': [0, 2], 'default': 0, 'client_sync': True}},
            },
            'components': {
                'minecraft:type_family': {'family': ['starstone_spike_display', 'inanimate']},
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
            'textures': {'default': 'textures/entity/spike_trap'},
            'geometry': {o: f'geometry.starstone.spike_trap_{o}' for o in ('horizontal', 'up', 'down')},
            'animations': {f'strike_{o}': f'animation.starstone.spike_trap.strike_{o}' for o in ('horizontal', 'up', 'down')},
            'render_controllers': ['controller.render.starstone.spike_trap'],
        }},
    }


def render_controller():
    return {
        'format_version': '1.8.0',
        'render_controllers': {'controller.render.starstone.spike_trap': {
            'arrays': {'geometries': {'Array.geo': ['Geometry.horizontal', 'Geometry.up', 'Geometry.down']}},
            'geometry': "Array.geo[query.property('starstone:vertical')]",
            'materials': [{'*': 'Material.default'}],
            'textures': ['Texture.default'],
        }},
    }


# Tapered spike: (end fraction of the length, size factor, uv) per segment; the tip uses the light texture half.
SEGMENTS = [(0.55, 1.0, [0, 0]), (0.85, 0.6, [0, 0]), (1.0, 0.3, [0, 16])]


def spike_bones(orient):
    """Model space: the entity faces -z (yaw turns it); the default pose is RETRACTED inside the trap cell and the
    strike animation moves bone 'spikes' 16 px out. The entity stands at the front cell's bottom centre."""
    bones = [{'name': 'root', 'pivot': [0, 0, 0]}, {'name': 'spikes', 'parent': 'root', 'pivot': [0, 0, 0]}]
    for i, s in enumerate(SPIKES):
        a, b, size, length, tilt = s['a'], s['b'], s['size'], s['length'], s['tilt']
        cubes, start = [], -2.0  # 2 px behind the face so tilted bases show no gap
        for end_frac, factor, uv in SEGMENTS:
            end = length * end_frac
            w = max(0.5, size * factor)
            lo, hi = start, end
            if orient == 'horizontal':  # face plane z=+8, out toward -z, retracted +16
                origin, dims = [a - 8 - w / 2, b - w / 2, 8 - hi + 16], [w, w, hi - lo]
            elif orient == 'up':        # face plane y=0, out toward +y, retracted -16
                origin, dims = [a - 8 - w / 2, lo - 16, b - 8 - w / 2], [w, hi - lo, w]
            else:                       # down: face plane y=16, out toward -y, retracted +16
                origin, dims = [a - 8 - w / 2, 32 - hi, b - 8 - w / 2], [w, hi - lo, w]
            cubes.append({'origin': [round(v, 3) for v in origin], 'size': [round(v, 3) for v in dims], 'uv': uv})
            start = end
        pivot = {'horizontal': [a - 8, b, 24], 'up': [a - 8, -16, b - 8], 'down': [a - 8, 32, b - 8]}[orient]
        rotation = [tilt[0], tilt[1], 0] if orient == 'horizontal' else [tilt[0], 0, tilt[1]]
        bones.append({'name': f'spike{i}', 'parent': 'spikes', 'pivot': pivot, 'rotation': rotation, 'cubes': cubes})
    return bones


def geometry():
    return {
        'format_version': '1.12.0',
        'minecraft:geometry': [
            {'description': {'identifier': f'geometry.starstone.spike_trap_{o}', 'texture_width': 32, 'texture_height': 32,
                             'visible_bounds_width': 4, 'visible_bounds_height': 4, 'visible_bounds_offset': [0, 0.5, 0]},
             'bones': spike_bones(o)}
            for o in ('horizontal', 'up', 'down')
        ],
    }


# Strike: out in 0.1 s (2 ticks; damage lands then), hold to 0.35 s, back by 0.7 s.
STRIKE_SECONDS = 0.7
OUT_MOVE = {'horizontal': [0, 0, -16], 'up': [0, 16, 0], 'down': [0, -16, 0]}


def animations():
    return {
        'format_version': '1.8.0',
        'animations': {
            f'animation.starstone.spike_trap.strike_{o}': {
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


def main():
    write(BP / 'blocks' / 'spike_trap.json', block())
    write(BP / 'entities' / 'spike_trap_display.json', display_entity())
    write(RP / 'entity' / 'spike_trap_display.entity.json', client_entity())
    write(RP / 'render_controllers' / 'spike_trap.render_controllers.json', render_controller())
    write(RP / 'models' / 'entity' / 'spike_trap.geo.json', geometry())
    write(RP / 'animations' / 'spike_trap.animation.json', animations())
    out = RP / 'textures' / 'entity' / 'spike_trap.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    spike_texture().save(out)
    print('wrote Spike Trap block, display entity, model, animations and spike texture')


if __name__ == '__main__':
    main()
