"""Regenerate the inner-corner blocks, their single bone-visibility model and item.

One geometry holds a cable-sized center per face and an arm per face and tangent
direction. The 54 face sets (any set with a perpendicular pair) live on two
blocks, because a block's permutations are the product of its state sizes:

* tel_starstone:inner_corner - the 39 sets with at most 6 external arms;
  face_set_low/high (8 x 5) = 1 + the set's index, arms_low/high (8 x 8) = 6 arm bits;
* tel_starstone:inner_corner_trench - the 15 trench and tunnel sets (two opposite
  faces), 8 external arms; face_set (16), arms_low/high (16 x 16).

Face-set value 0, the default state, means no faces chosen yet (onPlace picks them).

Each block has a fixed bit per (face, direction) arm (ARM_BIT, TRENCH_ARM_BIT,
kept in sync with scripts/innerCorner.js by the tests). An arm whose direction
ends in another active face's support is the internal bend and is visible
whenever both faces are. Otherwise the arm needs its bit. Model X mirrors world
X, as for the ordinary cable (see cableVisual tests). Writes every file it owns;
--model-only writes just the geometry.
"""
import json
import math
import sys
from pathlib import Path

from make_block_models import assign_uvs

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / '.claude' / 'skills' / 'bedrock-blocks' / 'scripts'))
import block_format  # noqa: E402

BP = Path(__file__).resolve().parents[1] / 'starstone_bp'
RP = Path(__file__).resolve().parents[1] / 'starstone_rp'
FACES = {'up': (0,1,0), 'down': (0,-1,0), 'north': (0,0,-1),
         'south': (0,0,1), 'east': (1,0,0), 'west': (-1,0,0)}
FACE_NAMES = list(FACES)
ARM_BIT = {
    'up': {'north':0,'south':1,'east':2,'west':3},
    'down': {'north':1,'south':0,'east':3,'west':2},
    'north': {'up':1,'down':0,'east':4,'west':5},
    'south': {'up':0,'down':1,'east':5,'west':4},
    'east': {'up':3,'down':2,'north':5,'south':4},
    'west': {'up':2,'down':3,'north':4,'south':5},
}
TRENCH_ARM_BIT = {
    'up': {'north':0,'south':1,'east':2,'west':3},
    'down': {'north':4,'south':5,'east':6,'west':7},
    'north': {'up':6,'down':3,'east':1,'west':5},
    'south': {'up':7,'down':2,'east':4,'west':0},
    'east': {'up':5,'down':0,'north':7,'south':3},
    'west': {'up':4,'down':1,'north':2,'south':6},
}
# Model face names whose normal lies on each axis.
AXIS_FACES = {0: ('east','west'), 1: ('up','down'), 2: ('north','south')}

def axis_of(vector):
    return next(i for i,v in enumerate(vector) if v)

def opposite(face):
    return next(f for f,n in FACES.items() if all(a == -b for a,b in zip(n, FACES[face])))

def perpendicular(a, b):
    return sum(x*y for x,y in zip(FACES[a],FACES[b])) == 0

def tangents(face):
    return [t for t in FACE_NAMES if perpendicular(face, t)]

def external(faces):
    return [(f, t) for f in faces for t in tangents(f) if opposite(t) not in faces]

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + '\n', encoding='utf-8', newline='\n')

def cube(lo, hi, uv):
    """Axis-aligned cube from cell-centered world bounds (-8..8 on every axis)."""
    return {'origin': [round(-hi[0], 4), round(lo[1] + 8, 4), round(lo[2], 4)],
            'size': [round(h - l, 4) for l,h in zip(lo, hi)], 'uv': uv}

def shell(face):
    """The cable's 0.02..0.14 shell just off the support plane of `face`."""
    normal = FACES[face]
    axis = axis_of(normal)
    sign = normal[axis]
    ends = sorted((-8*sign + .02*sign, -8*sign + .14*sign))
    return axis, ends

def uvs(surface_axis, surface, sides):
    """Surface faces get `surface`; the four thin sides get `sides`."""
    return {name: dict(surface if axis == surface_axis else sides)
            for axis, names in AXIS_FACES.items() for name in names}

# Placeholders: assign_uvs() maps every face onto its 16x16 texture window when the model is written.
HUB_TOP = HUB_SIDE = {'material_instance': 'hub'}
ARM_TOP = ARM_SIDE = {}

def center(face):
    axis, ends = shell(face)
    lo, hi = [-2.0]*3, [2.0]*3
    lo[axis], hi[axis] = ends
    return cube(lo, hi, uvs(axis, HUB_TOP, HUB_SIDE))

def arm(face, toward):
    axis, ends = shell(face)
    direction = FACES[toward]
    along = axis_of(direction)
    lo, hi = [-1.0]*3, [1.0]*3
    lo[axis], hi[axis] = ends
    lo[along], hi[along] = (2.0, 8.14) if direction[along] > 0 else (-8.14, -2.0)
    return cube(lo, hi, uvs(axis, ARM_TOP, ARM_SIDE))

# Every face set with a bend, in ascending bit-mask order (as INNER_PAIRS in innerCorner.js).
FACE_SETS = []
for mask in range(1 << len(FACE_NAMES)):
    faces = [f for i, f in enumerate(FACE_NAMES) if mask & (1 << i)]
    if any(perpendicular(a, b) for i, a in enumerate(faces) for b in faces[i+1:]):
        FACE_SETS.append(faces)
LAYOUTS = {
    'tel_starstone:inner_corner': {'sets': [s for s in FACE_SETS if len(external(s)) <= 6],
        'arm_bit': ARM_BIT, 'arm_shift': 3,
        'face_states': [('tel_starstone:face_set_low', 8), ('tel_starstone:face_set_high', 5)]},
    'tel_starstone:inner_corner_trench': {'sets': [s for s in FACE_SETS if len(external(s)) > 6],
        'arm_bit': TRENCH_ARM_BIT, 'arm_shift': 4,
        'face_states': [('tel_starstone:face_set', 16)]},
}
for layout in LAYOUTS.values():
    assert len(layout['sets']) + 1 <= math.prod(size for _, size in layout['face_states'])
    for faces in layout['sets']:
        bits = [layout['arm_bit'][f][t] for f, t in external(faces)]
        assert len(set(bits)) == len(bits) and max(bits, default=0) < 2 * layout['arm_shift'], faces

def any_of(state, values):
    return '(' + ' || '.join(f"query.block_state('{state}') == {v}" for v in values) + ')'

def set_condition(layout, indices):
    """Molang true when the block holds one of the face sets at `indices`."""
    terms = []
    for index in indices:
        parts, rest = [], index + 1  # value 0 = no faces chosen
        for name, size in layout['face_states']:
            parts.append(f"query.block_state('{name}') == {rest % size}")
            rest //= size
        terms.append(parts[0] if len(parts) == 1 else '(' + ' && '.join(parts) + ')')
    return '(' + ' || '.join(terms) + ')'

def arm_bit(layout, bit):
    shift = layout['arm_shift']
    state = 'tel_starstone:arms_low' if bit < shift else 'tel_starstone:arms_high'
    return any_of(state, [v for v in range(1 << shift) if v & (1 << (bit % shift))])

def visibility(layout):
    sets = layout['sets']
    result = {f'center_{face}': set_condition(layout, [i for i, s in enumerate(sets) if face in s])
              for face in FACE_NAMES}
    for face in FACE_NAMES:
        for toward in tangents(face):
            internal = [i for i, s in enumerate(sets) if face in s and opposite(toward) in s]
            outer = [i for i, s in enumerate(sets) if face in s and opposite(toward) not in s]
            parts = [set_condition(layout, internal)] if internal else []
            if outer:
                bit = arm_bit(layout, layout['arm_bit'][face][toward])
                parts.append(f'({set_condition(layout, outer)} && {bit})')
            result[f'arm_{face}_{toward}'] = ' || '.join(parts)
    return result

bones = [{'name': f'center_{face}', 'pivot': [0,0,0], 'cubes': [center(face)]} for face in FACE_NAMES]
bones += [{'name': f'arm_{face}_{toward}', 'pivot': [0,0,0], 'cubes': [arm(face, toward)]}
          for face in FACE_NAMES for toward in tangents(face)]

write(RP/'models/blocks/starstone_inner_corner.geo.json',
      {'format_version':'1.21.0','minecraft:geometry':[assign_uvs({
          'description':{'identifier':'geometry.tel_starstone.inner_corner',
              'texture_width':16,'texture_height':16,'visible_bounds_width':2,
              'visible_bounds_height':2,'visible_bounds_offset':[0,.5,0]},
          'bones':bones})]})
if '--model-only' in sys.argv:
    sys.exit(0)

def material(state):
    base = {'render_method':'alpha_test','face_dimming':False,'ambient_occlusion':0.0}
    return {'*': {'texture': f'tel_starstone:cable_arm_{state}', **base},
            'hub': {'texture': f'tel_starstone:cable_hub_{state}', **base}}

def block(identifier):
    layout = LAYOUTS[identifier]
    states = {name: list(range(size)) for name, size in layout['face_states']}
    states['tel_starstone:arms_low'] = list(range(1 << layout['arm_shift']))
    states['tel_starstone:arms_high'] = list(range(1 << layout['arm_shift']))
    states['tel_starstone:powered'] = [False, True]
    return {'format_version':block_format.CURRENT_FORMAT,'minecraft:block':{
        'description':{'identifier':identifier,'menu_category':{'category':'none'},'states':states},
        'components':{'minecraft:flammable':False,
            'minecraft:destructible_by_explosion':{'explosion_resistance':0},
            'minecraft:liquid_detection':{'detection_rules':[{
                'liquid_type':'water','can_contain_liquid':True,'on_liquid_touches':'no_reaction',
                'stops_liquid_flowing_from_direction':[],'use_liquid_clipping':True}]},
            'minecraft:neighbor_change':{'neighbor_directions':['all']},
            # Gives no support to vanilla attachments (bedrock-blocks support-collision-properties.md, `stair` shape, no traits).
            'minecraft:support':{'shape':'stair'},
            'tel_starstone:piston_support':{},'minecraft:light_dampening':0,
            'minecraft:selection_box':{'origin':[-8,0,-8],'size':[16,16,16]},
            'minecraft:collision_box':False,
            'minecraft:destructible_by_mining':block_format.mining(0,block_format.CURRENT_FORMAT),
            'minecraft:loot':'loot_tables/tel/starstone/blocks/inner_corner.json',
            'minecraft:geometry':{'identifier':'geometry.tel_starstone.inner_corner',
                                  'bone_visibility':visibility(layout)},
            'minecraft:material_instances':material('off'),
            'tel_starstone:inner_corner':{},
            'minecraft:movable':{'movement_type':'popped'},
            'minecraft:light_emission':0},
        'permutations':[
            {'condition':"query.block_state('tel_starstone:powered') == true",
             'components':{'minecraft:material_instances':material('on'),
                           'minecraft:light_emission':1}}]}}

write(BP/'blocks/inner_corner.json', block('tel_starstone:inner_corner'))
write(BP/'blocks/inner_corner_trench.json', block('tel_starstone:inner_corner_trench'))
write(BP/'items/inner_corner_item.json',{'format_version':block_format.CURRENT_FORMAT,'minecraft:item':{
    'description':{'identifier':'tel_starstone:inner_corner_item','menu_category':{'category':'items','group':'tel_starstone:itemGroup.name.network'}},
    'components':{'minecraft:max_stack_size':64,'minecraft:icon':'tel_starstone:inner_corner',
        'minecraft:block_placer':{'block':'tel_starstone:inner_corner'},
        'minecraft:display_name':{'value':'item.tel_starstone:inner_corner_item'}}}})
write(BP/'loot_tables/tel/starstone/blocks/inner_corner.json',{'format_version':'1.0.0','pools':[
    {'name':'main','rolls':1,'entries':[{'type':'item','name':'tel_starstone:inner_corner_item'}]}]})
write(BP/'recipes/inner_corner.json',{'format_version':'1.20.10','minecraft:recipe_shaped':{
    'description':{'identifier':'tel_starstone:inner_corner_recipe'},'tags':['crafting_table'],
    'unlock':[{'item':'tel_starstone:cable_item'}],'pattern':['C ',' C'],
    'key':{'C':{'item':'tel_starstone:cable_item'}},
    'result':{'item':'tel_starstone:inner_corner_item','count':1}}})
