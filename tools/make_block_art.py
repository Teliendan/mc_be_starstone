"""Generate every Starstone block texture at 16x16 (1 texel = 1 model unit).

    python -B mods/starstone/tools/make_block_art.py [--sheet DIR]

Full cubes (ore, conduit sides and ends, generator) are painted as whole tiles. The thin models
(cable, inner corner, bridge, adapters, lamp) sample small windows; LAYOUT below names every
window, and make_block_models.py maps the faces onto them. Parts that turn with their support
face (cable arms, hubs, adapter arms) are shaded symmetrically so no rotation looks wrong.
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from starstone_art import (CLEAR, CRYSTAL, ENERGY_OFF, ENERGY_ON, METAL, MOD, RED_OFF, RED_ON, RP, STONE,  # noqa: E402
                           Canvas, hexes)

OUT = RP / 'textures/tel/starstone/blocks'

# Texture windows used by the models: name -> (x, y, w, h).
LAYOUT = {
    'arm6': (0, 0, 6, 2),     # cable / inner corner arm, cell edge -> hub (6 units)
    'arm4': (0, 4, 4, 2),     # adapter and bridge arm, cell edge -> casing or port (4 units)
    'arm_side6': (0, 0, 6, 1),
    'arm_side4': (0, 4, 4, 1),
    'arm_end': (0, 0, 2, 1),
    'hub': (6, 6, 4, 4),      # cable hub top (4x4)
    'hub_side': (6, 6, 4, 1),
    'xhub': (0, 6, 4, 4),     # bridge dot (in the cable arm textures): cable hub closed east/west
    'xhub_side': (0, 6, 4, 1),
    'port': (0, 0, 4, 2),     # bridge port housing top (2x4 face, rotated)
    'port_side_long': (0, 0, 4, 1),
    'port_side_short': (4, 0, 2, 1),
    'plate8': (4, 4, 8, 8),   # adapter casing top (8x8)
    'plate8_side': (4, 4, 8, 1),
    'panel': (2, 2, 12, 12),  # lamp panel top
    'panel_side': (2, 2, 12, 1),
    'contact_ns': (6, 0, 4, 2),
    'contact_ew': (0, 6, 2, 4),
    'contact_side_long': (6, 0, 4, 1),
    'contact_side_short': (6, 0, 2, 1),
}


def bevel(c, x0, y0, x1, y1, light, dark, corner=None):
    """Outer rim of a raised plate: top/left lit, bottom/right shaded."""
    for x in range(x0, x1 + 1):
        c[x, y0], c[x, y1] = light, dark
    for y in range(y0, y1 + 1):
        c[x0, y], c[x1, y] = light, dark
    if corner:
        c[x1, y0] = c[x0, y1] = corner


def rivet(c, x, y):
    """2x2 bolt head lit from above."""
    c[x, y], c[x + 1, y], c[x, y + 1], c[x + 1, y + 1] = METAL[6], METAL[6], METAL[4], METAL[4]


# ---------------------------------------------------------------- casing family

def machine_frame():
    """Navy hardware tile shared by casing, conduit ends and generator: bevelled rim, recessed field.
    Lit from the top and symmetric left-right: the Conduit's custom geometry renders model X mirrored,
    so a top-left bevel would turn top-right there and clash with the Generator next to it."""
    c = Canvas(fill=METAL[3])
    for i in range(16):
        c[i, 0], c[i, 1] = METAL[5], METAL[4]
        c[i, 15], c[i, 14] = METAL[1], METAL[2]
    for i in range(1, 15):
        c[0, i] = c[15, i] = METAL[4] if i < 8 else METAL[3]
        c[1, i] = c[14, i] = METAL[3] if i < 8 else METAL[2]
    c[0, 15] = c[15, 15] = METAL[1]
    # Recessed field: shadow cast by the top frame, a lit lip at the bottom, mid-tone sides.
    c.rect(3, 3, 12, 12, METAL[2])
    for i in range(3, 13):
        c[i, 3] = METAL[1]
        c[i, 12] = METAL[3]
        c[3, i] = c[12, i] = METAL[1] if i < 8 else METAL[2]
    c[3, 12] = c[12, 12] = METAL[2]
    for x, y in ((1, 1), (13, 1), (1, 13), (13, 13)):
        rivet(c, x, y)
    return c


VENT_ROWS = (6, 9)


def vent_texels(vertical):
    """(slot, lip, along) per vent texel: the dark slot, the lit lip beside it, the position along the slot (5-10).
    Horizontal slots lie in rows 6 and 9 with the lip below; vertical ones in columns 6 and 9 with the lip right."""
    for k in VENT_ROWS:
        for t in range(5, 11):
            yield ((k, t), (k + 1, t), t) if vertical else ((t, k), (t, k + 1), t)


def casing(vertical=False):
    """vertical: the vent slots run up the texture. Every face of a full block shows its texture the same way, so
    the devices pick the variant per face to keep the lines along their axis (owner 2026-11-30)."""
    c = machine_frame()
    # Two vent slots in the field so a whole wall of casing is not a flat navy plane.
    for slot, lip, _ in vent_texels(vertical):
        c[slot], c[lip] = METAL[0], METAL[3]
    return c


def fill_vents(c, edge, mid, core, vertical=False):
    """Colour the casing's two vent slots: core in the middle, mid next, edge at the ends. Symmetric left-right,
    so the Conduit's mirrored model X shows it unchanged. The device's own colour on its sides tells the
    vented devices apart (owner 2026-11-30): Flame Jet embers, Spike Trap steel, Conduit starstone."""
    for slot, _, t in vent_texels(vertical):
        c[slot] = core if 7 <= t <= 8 else mid if t in (6, 9) else edge
    return c


# Conduit sides: starstone-blue vents, dim unpowered (ENERGY_OFF), glowing powered (ENERGY_ON, as the end's core).
CONDUIT_VENT = {False: ENERGY_OFF[1:4], True: ENERGY_ON[1:4]}


def conduit_side(powered, vertical=False):
    return fill_vents(casing(vertical), *CONDUIT_VENT[powered], vertical)


def conduit_end(powered):
    return port(ENERGY_ON if powered else ENERGY_OFF, powered)


def port(glow, powered):
    """Round port in the machine frame. glow: 5 tones (powered) or 4 tones (unpowered), dark -> light.
    The Conduit's ends in starstone blue, the traps' backs (their only power inlet) in their own colour; all with
    frame notches, glowing when powered (owner 2026-11-30: back-only power brought the notches back)."""
    c = machine_frame()
    # Round port: a 8x8 metal ring (lit lower-right lip, shadowed upper-left) around a 4x4 core.
    ring = [
        '..1111..',
        '.122224.',
        '12....34',
        '12....44',
        '12....44',
        '13....44',
        '.344444.',
        '..4444..',
    ]
    shade = {'1': METAL[1], '2': METAL[0], '3': METAL[3], '4': METAL[4]}
    for dy, row in enumerate(ring):
        for dx, ch in enumerate(row):
            if ch in shade:
                c[4 + dx, 4 + dy] = shade[ch]
    if powered:
        core = ['2333', '3443', '3443', '2332']
        key = {'2': glow[1], '3': glow[2], '4': glow[4]}
    else:
        core = ['1222', '2332', '2331', '1110']
        key = {'0': glow[0], '1': glow[1], '2': glow[2], '3': glow[3]}
    for dy, row in enumerate(core):
        for dx, ch in enumerate(row):
            c[6 + dx, 6 + dy] = key[ch]
    # Glow leaking into the ring on the powered end.
    if powered:
        for x, y in ((7, 5), (8, 5), (5, 7), (5, 8), (10, 7), (10, 8), (7, 10), (8, 10)):
            c[x, y] = glow[0]
    # Port notches in the frame, top/bottom/left/right, so the axis end reads as a socket.
    for x, y in ((7, 1), (8, 1), (7, 14), (8, 14), (1, 7), (1, 8), (14, 7), (14, 8)):
        c[x, y] = glow[1] if powered else METAL[0]
    return c


def generator(powered):
    c = machine_frame()
    gem = CRYSTAL if powered else [METAL[1], ENERGY_OFF[0], ENERGY_OFF[1], ENERGY_OFF[2],
                                    ENERGY_OFF[3], CRYSTAL[2], CRYSTAL[3]]
    # Cut gem seen from above: octagon outline, a ring of crown facets shaded by the direction
    # they face (top-left lit), a flat table in the middle with one glint line.
    facet = {'n': 5, 'w': 4, 'e': 2, 's': 1, 'nw': 6, 'ne': 3, 'sw': 3, 'se': 1}
    for dy in range(10):
        for dx in range(10):
            cut = min(dx, 9 - dx) + min(dy, 9 - dy)
            if cut < 2:
                continue  # octagon corners
            x, y = 3 + dx, 3 + dy
            if cut == 2 or dx in (0, 9) or dy in (0, 9):
                c[x, y] = gem[0]
            elif 3 <= dx <= 6 and 3 <= dy <= 6:
                c[x, y] = gem[5] if dx + dy == 7 else gem[4] if dx + dy < 7 else gem[3]
            else:
                ns = 'n' if dy < 3 else 's' if dy > 6 else ''
                we = 'w' if dx < 3 else 'e' if dx > 6 else ''
                if ns and we:  # diagonal facet, split from its neighbours along the diagonal
                    c[x, y] = gem[facet[ns + we]]
                else:
                    c[x, y] = gem[facet[ns or we]]
    c[6, 6] = gem[6]
    # Power taps at the four edge midpoints.
    tap = ENERGY_ON[3] if powered else ENERGY_OFF[1]
    tap_dark = ENERGY_ON[1] if powered else ENERGY_OFF[0]
    for x, y in ((7, 1), (1, 7)):
        c[x, y], c[x + (y == 1), y + (x == 1)] = tap, tap_dark
    for x, y in ((7, 14), (14, 7)):
        c[x, y], c[x + (y == 14), y + (x == 14)] = tap_dark, tap_dark
    return c


# ---------------------------------------------------------------- ore

def tone_field(x, y):
    """Tiling tone field over 16 texels (whole-number periods), mostly horizontal strata like deepslate."""
    t = (math.cos(2 * math.pi * (y + 0.6 * math.sin(2 * math.pi * x / 16)) / 8)
         + 0.6 * math.cos(2 * math.pi * (x + 2 * y) / 16 + 1.3)
         + 0.45 * math.cos(2 * math.pi * (3 * x - y) / 16 + 0.4))
    return t


def ore():
    c = Canvas()
    vals = sorted(tone_field(x, y) for y in range(16) for x in range(16))
    cuts = [vals[int(len(vals) * q)] for q in (0.18, 0.5, 0.85)]
    for y in range(16):
        for x in range(16):
            v = tone_field(x, y)
            c[x, y] = STONE[1 + sum(v > k for k in cuts)]
    # Lift the top-left edge of every lighter patch one step: stones read as lumps, not blur.
    base = [[c[x, y] for x in range(16)] for y in range(16)]
    for y in range(16):
        for x in range(16):
            here, up, left = base[y][x], base[(y - 1) % 16][x], base[y][(x - 1) % 16]
            if STONE.index(here) >= 3 and STONE.index(up) < STONE.index(here) and STONE.index(left) < STONE.index(here):
                c[x, y] = STONE[5]
            elif STONE.index(here) == 1 and STONE.index(up) == 1 and STONE.index(left) > 2:
                c[x, y] = STONE[0]
    # Crystal shards (x, y, rows): diagonal prisms lit on the top-left, 0 = dark seat in the rock.
    clusters = [
        (2, 1, ['65.', '543', '42.', '3..', '0..']),             # upright prism
        (9, 0, ['...6', '..65', '.643', '642.', '30..']),        # long '/' shard
        (6, 7, ['.6..', '6543', '.432', '..0.']),                # chunk
        (13, 6, ['6.', '54', '0.']),                             # chip
        (0, 10, ['6...', '554.', '.4432', '..30']),              # '\' shard
        (10, 11, ['.6.6', '6545', '4320', '0...']),             # twin points
    ]
    for x0, y0, rows in clusters:
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                if ch == '0':
                    c[(x0 + dx) % 16, (y0 + dy) % 16] = STONE[0]
                elif ch != '.':
                    c[(x0 + dx) % 16, (y0 + dy) % 16] = CRYSTAL[int(ch)]
    return c


# ---------------------------------------------------------------- storage block

def grain_field(x, y):
    """Tiling grain over 16 texels for packed dust: short crossing waves (periods 16/3..16/5), no direction."""
    return (math.cos(2 * math.pi * (3 * x + 2 * y) / 16 + 0.7)
            + math.cos(2 * math.pi * (2 * x - 5 * y) / 16 + 2.1)
            + 0.9 * math.cos(2 * math.pi * (5 * x + y) / 16 + 4.0)
            + 0.6 * math.cos(2 * math.pi * (x + 4 * y) / 16 + 1.2))


# Packed dust: the powered-energy hues (ENERGY_ON blue -> cyan -> white) in close steps, so the field shades smoothly.
PACKED = hexes('#1b58d6', '#2484ee', '#2aa6ff', '#45c2ff', '#5fdcff', '#9eedff', '#ffffff')


def starstone_block():
    """Block of Starstone (owner accepted in game 2026-11-30): nine Dust packed in the layout of the vanilla redstone
    block (a frame around a grainy field), but lit from inside: brightest in the middle, darker to a one-texel
    dark frame; three white sparks. A light frame broke the light-inside look (docs/DESIGN.md "Block of Starstone")."""
    c = Canvas()

    def value(x, y):
        d = max(abs(x - 7.5), abs(y - 7.5)) / 7.5            # 0 middle -> 1 at the frame
        return 0.5 * grain_field(x, y) + 3.0 * (1 - d) - 0.5 * (x + y) / 15  # bright middle, lighter top-left
    field = [(x, y) for y in range(1, 15) for x in range(1, 15)]
    vals = sorted(value(x, y) for x, y in field)
    cuts = [vals[int(len(vals) * q)] for q in (0.12, 0.32, 0.56, 0.82)]
    for x, y in field:
        c[x, y] = PACKED[sum(value(x, y) > k for k in cuts)]
    # Bright grains: the top-left texel of each top-tone clump steps up once more, as on the ore.
    base = {(x, y): PACKED.index(c[x, y]) for x, y in field}
    for x, y in field:
        if base[x, y] == 4 and base.get((x, y - 1), 0) < 4 and base.get((x - 1, y), 0) < 4:
            c[x, y] = PACKED[5]
    # Dark frame, one texel: top/left one step lighter than bottom/right.
    for i in range(16):
        c[i, 0], c[0, i] = PACKED[1], PACKED[1]
        c[i, 15], c[15, i] = PACKED[0], PACKED[0]
    c[15, 0] = c[0, 15] = PACKED[0]
    # Sparks: three white grains in the field, apart from each other.
    for x, y in ((4, 3), (11, 6), (5, 11)):
        c[x, y] = PACKED[6]
    return c


# ---------------------------------------------------------------- thin parts (windows, see LAYOUT)

def strip(c, x0, y0, pattern, ramp, end):
    """Two-texel-wide conductor; pattern indexes ramp, 'm' is a clamp in the end colour.
    Both rows match: the part turns with its support, so it carries no light direction."""
    for i, ch in enumerate(pattern):
        col = end if ch == 'm' else ramp[int(ch)]
        c[x0 + i, y0] = c[x0 + i, y0 + 1] = col


def cable_arm(powered):
    c = Canvas()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    # Palindromes: the end at the cell edge and the end at the hub look alike, so the
    # mirrored/rotated arms all join neighbours with a clamp pair (a coupling).
    strip(c, 0, 0, 'm2332m' if powered else 'm1221m', ramp, METAL[3])
    strip(c, 0, 4, 'm33m' if powered else 'm22m', ramp, METAL[3])
    # The Bridge's dot: the cable hub with metal east/west edges, so only the north-south lane runs through it
    # (the east-west lane passes underneath and must not look joined).
    x0, y0, _, _ = LAYOUT['xhub']
    edge, core = (ramp[1], ramp[4]) if powered else (ramp[1], ramp[3])
    for dy in range(4):
        for dx in range(4):
            corner = dx in (0, 3) and dy in (0, 3)
            inner = dx in (1, 2) and dy in (1, 2)
            side = dx in (0, 3)
            c[x0 + dx, y0 + dy] = METAL[4] if corner else core if inner else METAL[3] if side else edge
    return c


def redstone_arm(powered):
    c = Canvas()
    ramp = RED_ON if powered else RED_OFF
    strip(c, 0, 0, '213312' if powered else '123321', ramp, None)
    strip(c, 0, 4, '2332' if powered else '1221', ramp, None)
    c[2, 4] = ramp[1]
    # Dust grain: one darker texel per row, offset between rows (no checkerboard).
    c[2, 0] = ramp[1]
    c[4, 1] = ramp[1]
    return c


def cable_hub(powered):
    c = Canvas()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    x0, y0, _, _ = LAYOUT['hub']
    edge, core = (ramp[1], ramp[4]) if powered else (ramp[1], ramp[3])
    # Four-fold symmetric node: metal corners, conductor edges that continue the arms, bright core.
    for dy in range(4):
        for dx in range(4):
            corner = dx in (0, 3) and dy in (0, 3)
            inner = dx in (1, 2) and dy in (1, 2)
            c[x0 + dx, y0 + dy] = METAL[4] if corner else core if inner else edge
    return c


def bridge():
    """Port housings beside the Bridge's dot, where the east-west lane goes in underneath: dark mouth in the
    middle of the long side (towards the lane), metal ends; symmetric, as the part turns with its support."""
    c = Canvas()
    x0, y0, w, _ = LAYOUT['port']
    for dx, col in enumerate((METAL[3], METAL[0], METAL[0], METAL[3])):
        c[x0 + dx, y0] = c[x0 + dx, y0 + 1] = col
    x0, y0, w, _ = LAYOUT['port_side_short']
    for dx in range(w):
        c[x0 + dx, y0] = METAL[2]
    return c


ADAPTER_EMBLEM = [  # 6x6 "->" as seen from above: s/t shaft in the source colour, 0/1/2 head in the target colour
    '...0..',
    '...00.',
    'sss110',
    'ttt221',
    '...22.',
    '...2..',
]


def adapter_emblem(kind):
    """{(dx, dy): colour} of the emblem as seen from above (source left, target right), lit top rows."""
    red = {'s': RED_ON[3], 't': RED_ON[1], '0': RED_ON[4], '1': RED_ON[3], '2': RED_ON[1]}
    blue = {'s': ENERGY_ON[2], 't': ENERGY_ON[0], '0': ENERGY_ON[3], '1': ENERGY_ON[2], '2': ENERGY_ON[1]}
    src, dst = (red, blue) if kind == 'input' else (blue, red)
    key = {k: src[k] for k in 'st'} | {k: dst[k] for k in '012'}
    return {(dx, dy): key[ch] for dy, row in enumerate(ADAPTER_EMBLEM) for dx, ch in enumerate(row) if ch != '.'}


def casing8(c, x0, y0, emblem, mirror):
    """8x8 raised casing: bevelled rim, recessed field, 6x6 emblem (mirrored for the model's mirrored X)."""
    c.rect(x0, y0, x0 + 7, y0 + 7, METAL[2])
    bevel(c, x0, y0, x0 + 7, y0 + 7, METAL[5], METAL[1], METAL[3])
    for (dx, dy), col in emblem.items():
        c[x0 + 1 + (5 - dx if mirror else dx), y0 + 1 + dy] = col


def adapter(kind):
    """Redstone input: red -> blue. Output: blue -> red. An 8x8 casing whose emblem is one big arrow ("->";
    owner 2026-11-22: the old item icon's arrow, so the placed block and its icon match): shaft in the source
    colour, head in the target colour. Model X mirrors world X (see the cableVisual tests), so the emblem is
    drawn pointing to texture left; seen from above in the world it runs from the source on the left to the
    target on the right."""
    c = Canvas()
    x0, y0, _, _ = LAYOUT['plate8']
    casing8(c, x0, y0, adapter_emblem(kind), mirror=True)
    return c


def lamp(powered):
    """Top view of the whole device: 12x12 panel with a framed lens, four contacts to the cell edges."""
    c = Canvas()
    glow = ENERGY_ON if powered else ENERGY_OFF
    x0, y0 = 2, 2
    c.rect(x0, y0, x0 + 11, y0 + 11, METAL[3])
    bevel(c, x0, y0, x0 + 11, y0 + 11, METAL[5], METAL[1], METAL[3])
    for x, y in ((3, 3), (11, 3), (3, 11), (11, 11)):
        c[x, y] = METAL[5]
        c[x + 1, y + 1] = METAL[2]
    # Lens 8x8 behind a frame: four panes split by a metal cross (like a redstone lamp's cells).
    lx, ly = x0 + 2, y0 + 2
    for x in range(8):
        c[lx + x, ly - 1] = METAL[1]
        c[lx - 1, ly + x] = METAL[1]
        c[lx + x, ly + 8] = METAL[4]
        c[lx + 8, ly + x] = METAL[4]
    for dy in range(8):
        for dx in range(8):
            if dx in (3, 4) or dy in (3, 4):
                c[lx + dx, ly + dy] = (glow[1] if powered else METAL[2]) if (dx in (3, 4)) != (dy in (3, 4))                     else (glow[2] if powered else METAL[3])
                continue
            px, py = dx % 5, dy % 5  # position inside its 3x3 pane
            if powered:
                tone = 4 if px + py == 0 else 3 if px + py < 3 else 2
            else:
                tone = 3 if px + py == 0 else 1 if px + py < 3 else 0
            c[lx + dx, ly + dy] = glow[tone]
    # Contacts (4 long, 2 deep) to each cell edge.
    for x in range(6, 10):
        for y in (0, 1, 14, 15):
            c[x, y] = METAL[4] if x in (6, 9) else glow[2] if powered else METAL[2]
    for y in range(6, 10):
        for x in (0, 1, 14, 15):
            c[x, y] = METAL[4] if y in (6, 9) else glow[2] if powered else METAL[2]
    return c


# ---------------------------------------------------------------- spike trap

# Indicator lamps in the casing's rivet corners (docs/TRAPS.md, Spike Trap "Indicators"): the phase lamp
# top-left (Magenta / Yellow, vanilla dye names); white speed pips fill clockwise from the next corner
# (owner 2026-11-29): top-right (slow), + bottom-right (normal), + bottom-left (quick). Every face of the
# trap shows its texture unmirrored (top and bottom only turned), so the fill reads clockwise on all of them.
# Each lamp is (lower, upper) texel rows; dim unpowered, bright armed.
LAMP = {
    ('white', False): hexes('#7c869e', '#a3adc4'), ('white', True): hexes('#c8d2e6', '#ffffff'),
    ('magenta', False): hexes('#86307f', '#ad49a4'), ('magenta', True): hexes('#c23cb8', '#ff7bf2'),
    ('yellow', False): hexes('#8a7419', '#b39728'), ('yellow', True): hexes('#e0b417', '#ffe866'),
}
CORNERS = {'top_left': (1, 1), 'top_right': (13, 1), 'bottom_left': (1, 13), 'bottom_right': (13, 13)}
SPEED_PIPS = [['top_right', 'bottom_right', 'bottom_left'], ['top_right', 'bottom_right'], ['top_right']]  # quick, normal, slow
SPIKE_LAYOUT = json.loads((MOD / 'tools' / 'spike_layout.json').read_text(encoding='utf-8'))
# Working face (owner 2026-11-29: no frame, "more natural"): an edge-to-edge iron surface in the manner of
# vanilla iron: a one-texel darker rim and soft horizontal brushed bands (light row, mid row, darker row,
# shade breaks along each band). Socket style B (owner pick 2026-11-29): a shallow recess with a shadowed
# top/left inner edge and a lit lip below/right, no tip glint; tones raised for the brighter plate.
IRON_RIM = hexes('#b1b1b1', '#b9b9b9', '#c1c1c1', '#d1d1d1')
IRON_BAND = [hexes('#f2f2f2', '#ececec', '#e6e6e6'), hexes('#e6e6e6', '#e6e6e6', '#e6e6e6'),
             hexes('#dcdcdc', '#e0e0e0', '#d6d6d6')]
SOCKET, SOCKET_SHADOW, SOCKET_LIGHT = hexes('#8a8a8e', '#b0b0b0', '#f8f8f8')


def indicator_lamp(c, corner, colour, powered):
    x, y = CORNERS[corner]
    lower, upper = LAMP[(colour, powered)]
    c[x, y], c[x + 1, y], c[x, y + 1], c[x + 1, y + 1] = upper, upper, lower, lower


def empty_indicator(c, corner):
    x, y = CORNERS[corner]
    c[x, y], c[x + 1, y], c[x, y + 1], c[x + 1, y + 1] = METAL[0], METAL[0], METAL[1], METAL[1]


# Spike Trap vents: steel, like the spikes inside; dark unpowered, silver-white glow armed (owner 2026-11-30).
STEEL_VENT = {False: hexes('#3d4148', '#575c66', '#6d737e'), True: hexes('#8f9aab', '#c3ccd9', '#eef2f8')}
# Back face of both traps: the Conduit's round port in the trap's colour, no vents, no lamps (owner 2026-11-30:
# "same as conduit but with respective color"); ramps for port(): 4 tones unpowered, 5 armed.
STEEL_PORT = {False: hexes('#2c2f35', '#3d4148', '#575c66', '#6d737e'),
              True: hexes('#6f7a8c', '#8f9aab', '#c3ccd9', '#eef2f8', '#ffffff')}


def timed_casing(setting, powered, vertical=False):
    """Casing with the indicator lamps (shared by the timed devices; each fills its own vents).
    setting 0-2 magenta quick/normal/slow, 3-5 yellow quick/normal/slow (scripts/timedDevices.js)."""
    c = casing(vertical)
    indicator_lamp(c, 'top_left', 'magenta' if setting < 3 else 'yellow', powered)
    lit = SPEED_PIPS[setting % 3]
    for corner in ('top_right', 'bottom_left', 'bottom_right'):
        if corner in lit:
            indicator_lamp(c, corner, 'white', powered)
        else:
            empty_indicator(c, corner)
    return c


def spike_trap_casing(setting, powered, vertical=False):
    return fill_vents(timed_casing(setting, powered, vertical), *STEEL_VENT[powered], vertical)


def face_uv(family, a, b):
    rule = SPIKE_LAYOUT['face_uv'][family]
    return tuple(eval(expr, {}, {'a': a, 'b': b}) for expr in rule)  # trusted local data: "a", "16-b", "b"


def iron_surface():
    """Edge-to-edge brushed iron (deterministic): rim texels, then 3-row bands whose two shade breaks move per band."""
    c = Canvas()
    breaks = [(6, 11), (5, 10), (7, 12), (4, 9), (6, 10)]
    for y in range(16):
        band, row = divmod(y - 1, 3)
        b1, b2 = breaks[band % len(breaks)]
        for x in range(16):
            tones = IRON_BAND[row]
            c[x, y] = tones[0] if x < b1 else tones[1] if x < b2 else tones[2]
    for i in range(16):
        c[i, 0] = IRON_RIM[3] if i % 5 else IRON_RIM[2]
        c[i, 15] = IRON_RIM[2] if i < 8 else IRON_RIM[1]
        c[0, i] = IRON_RIM[0] if i % 3 == 0 else IRON_RIM[2]
        c[15, i] = IRON_RIM[0] if i % 3 == 0 else IRON_RIM[1]
    return c


def spike_trap_face(family):
    """Working face: brushed iron with the spike sockets (positions from tools/spike_layout.json)."""
    c = iron_surface()
    for spike in SPIKE_LAYOUT['spikes']:
        u, v = face_uv(family, spike['a'], spike['b'])
        size = spike['size']
        x0, y0 = round(u - size / 2), round(v - size / 2)
        x1, y1 = x0 + size - 1, y0 + size - 1
        c.rect(x0, y0, x1, y1, SOCKET)
        for x in range(x0, x1 + 1):
            c[x, y0] = SOCKET_SHADOW
        for y in range(y0, y1 + 1):
            c[x0, y] = SOCKET_SHADOW
        for x in range(x0, x1 + 2):
            if 1 <= x <= 14 and y1 + 1 <= 14:
                c[x, y1 + 1] = SOCKET_LIGHT
        for y in range(y0, y1 + 2):
            if x1 + 1 <= 14 and 1 <= y <= 14:
                c[x1 + 1, y] = SOCKET_LIGHT
    return c

# ---------------------------------------------------------------- flame jet

# Flame Jet (docs/TRAPS.md "Flame Jet"): the Spike Trap casing and lamps with warm vents, so a placed jet reads
# as fire from the side (owner pick 2026-11-30): the two vent slots hold embers, dim unpowered, glowing armed.
# Working face: the same brushed iron with one round nozzle in the middle (owner 2026-11-30: "only one central
# hole"); symmetric, so one texture serves every orientation.
EMBER = {False: hexes('#3a1810', '#5a2414', '#6e2c16'), True: hexes('#c2481a', '#f07a24', '#ffb547')}
NOZZLE_RING_DARK, NOZZLE_RING_LIGHT = hexes('#8f8f94', '#f4f4f4')
NOZZLE = hexes('#55555b', '#3a3a40', '#1d1d21')  # bore corners, bore, throat


EMBER_PORT = {False: hexes('#2a110b', '#3a1810', '#5a2414', '#6e2c16'),
              True: hexes('#a8361a', '#c2481a', '#f07a24', '#ffb547', '#fff0b0')}


def flame_jet_casing(setting, powered, vertical=False):
    return fill_vents(timed_casing(setting, powered, vertical), *EMBER[powered], vertical)


def flame_jet_face():
    """Brushed iron with one round nozzle (6x6, corners cut) centred on the face: lit rim below/right,
    shadowed rim above/left, dark bore with a black throat."""
    c = iron_surface()
    for i in range(6, 10):
        c[i, 5] = c[5, i] = NOZZLE_RING_DARK
        c[i, 10] = c[10, i] = NOZZLE_RING_LIGHT
    c.rect(6, 6, 9, 9, NOZZLE[1])
    for x, y in ((6, 6), (9, 6), (6, 9), (9, 9)):
        c[x, y] = NOZZLE[0]
    c.rect(7, 7, 8, 8, NOZZLE[2])
    return c


# ---------------------------------------------------------------- sorter

# Starstone Sorter (docs/SORTER.md): the machine frame on every face. Top: the intake grate in a starstone ring. Sides: a
# double chevron pointing the way the items leave. Spout face: a square chute. The inlet face is the Conduit's port.
CHEVRON = [(x, 4 + dy) for dy, xs in enumerate(((4, 5, 10, 11), (5, 6, 9, 10), (6, 7, 8, 9), (7, 8))) for x in xs]
TURN = {'down': lambda x, y: (x, y), 'left': lambda x, y: (15 - y, x), 'right': lambda x, y: (y, 15 - x)}


def sorter_side(direction, powered):
    """direction: where the chevrons point on the texture. The frame stays lit from the top, only the chevrons turn."""
    c = machine_frame()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for step, tone in enumerate((ramp[1], ramp[2 if powered else 3])):      # the leading chevron is the brighter one
        for x, y in CHEVRON:
            c[TURN[direction](x, y + 4 * step)] = tone
    return c


def sorter_top(powered):
    """Intake: a two-texel starstone ring around a dark shaft under three grate bars. Symmetric in every turn."""
    c = machine_frame()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for i in range(3, 13):
        for x, y in ((i, 3), (i, 12), (3, i), (12, i)):
            c[x, y] = ramp[2 if 6 <= i <= 9 else 1]
    c.rect(4, 4, 11, 11, METAL[0])
    for i in range(4, 12):
        for k in (5, 10):
            c[i, k] = c[k, i] = METAL[4]
    for x in (5, 10):
        for y in (5, 10):
            c[x, y] = METAL[5]
    return c


def sorter_spout():
    """Square chute: a raised collar (lit top, shaded bottom) around a black shaft with one lit inner lip."""
    c = machine_frame()
    c.rect(4, 4, 11, 11, METAL[4])
    for i in range(4, 12):
        c[i, 4], c[i, 11] = METAL[6], METAL[2]
        c[11, i] = METAL[3] if i > 4 else METAL[6]
    c.rect(6, 6, 9, 9, METAL[0])
    for i in range(6, 10):
        c[i, 9] = METAL[1]
    return c


# ---------------------------------------------------------------- launch pad and landing pad

# docs/LAUNCH-PAD.md. Both pads: the machine frame, the Conduit's port in the bottom, and pool connectors that cross the rim
# where two pads touch. They sit between the corners (height lights) and the middle (where a cable would arrive), mirrored, so
# they line up with every neighbour in every turn.
CONNECTOR = (4, 5, 10, 11)


def connectors(c, powered, sides):
    """Contact pairs through the rim: at the top edge of a side face (sides=True), on all four edges of a top face. Kept in
    the darker blues: only the Launch Pad's corner lights are white."""
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for i in CONNECTOR:
        for depth in range(2):
            tone = ramp[1 - depth if powered else 2 - depth]
            for x, y in [(i, depth)] if sides else [(i, depth), (i, 15 - depth), (depth, i), (15 - depth, i)]:
                c[x, y] = tone
    return c


def height_lights(c, setting, powered):
    """1-4 white corner lights for the launch height, filling clockwise from the top left; the others stay empty."""
    order = ('top_left', 'top_right', 'bottom_right', 'bottom_left')
    for k, corner in enumerate(order):
        if k <= setting:
            indicator_lamp(c, corner, 'white', powered)
        else:
            empty_indicator(c, corner)
    return c


def launch_pad_side(setting, powered):
    """Two chevrons pointing up over the casing: which way it throws."""
    c = machine_frame()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for step, tone in enumerate((ramp[1], ramp[2 if powered else 3])):
        for x, y in CHEVRON:
            c[x, 15 - (y + 4 * step)] = tone
    return height_lights(connectors(c, powered, True), setting, powered)


def launch_pad_top(setting, powered):
    """A round steel thrust plate in a starstone ring, with a bright core."""
    c = machine_frame()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for y in range(3, 13):
        for x in range(3, 13):
            r = math.hypot(x - 7.5, y - 7.5)
            if r < 5.2:
                c[x, y] = (METAL[6] if r < 1 else METAL[5] if y < 7 else METAL[4])
            if 3.6 <= r < 5.2:
                c[x, y] = ramp[(2 if r < 4.4 else 1) if powered else (3 if r < 4.4 else 2)]
            elif r < 1.2:
                c[x, y] = ramp[3]
    return height_lights(connectors(c, powered, False), setting, powered)


def landing_pad_side(powered):
    """Three level bars, brightest on top: the field stacked under the surface."""
    c = machine_frame()
    ramp = ENERGY_ON if powered else ENERGY_OFF
    for k, y in enumerate((5, 8, 11)):
        for x in range(4 + k, 12 - k):
            c[x, y] = ramp[3 - k] if k else ramp[3]
    return connectors(c, powered, True)


def landing_pad_top(powered):
    """A plain plate: the rim, one calm inset and nothing else, so the sparks above it and the Launch Pads' corner lights
    between such plates stay readable. No rivets: they would pass for corner lights."""
    c = Canvas(fill=METAL[3])
    for i in range(16):
        c[i, 0], c[i, 15] = METAL[4], METAL[2]
    c.rect(3, 3, 12, 12, METAL[2])
    for i in range(3, 13):
        c[i, 3] = METAL[1]
    if powered:
        c.rect(4, 5, 11, 11, ENERGY_OFF[0])
    return connectors(c, powered, False)


# The sparks over a powered Landing Pad: one column of this strip per spark post (tools/make_launch_pads.py). Each column
# holds a short dash that rises one texel a frame, gets shorter and darker with height and starts at its own moment.
SPARK_FRAMES = 16
SPARK_TOP = 12                      # texels a dash can rise: the posts' height
SPARK_START = (0, 9, 4, 13, 6, 2, 11, 7, 15, 3, 8, 12, 5, 14, 1, 10)
SPARK_REACH = (12, 9, 11, 8, 12, 10, 9, 12, 10, 11, 8, 12, 9, 11, 10, 12)


def landing_sparks():
    c = Canvas(16, 16 * SPARK_FRAMES, fill=(*ENERGY_OFF[2][:3], 0))
    for frame in range(SPARK_FRAMES):
        for x in range(16):
            head = (frame + SPARK_START[x]) % SPARK_FRAMES
            if head >= SPARK_REACH[x]:
                continue
            share = head / SPARK_REACH[x]
            tone = ENERGY_ON[3 if share < 0.3 else 2 if share < 0.6 else 1 if share < 0.85 else 0]
            for k in range(3 if share < 0.45 else 2 if share < 0.8 else 1):
                if head - k >= 0:
                    c[x, frame * 16 + 15 - (head - k)] = tone
    return c


TEXTURES = {
    'ore': ore,
    'starstone_block': starstone_block,
    'conduit_side': lambda: conduit_side(True),
    'conduit_side_off': lambda: conduit_side(False),
    'conduit_side_v': lambda: conduit_side(True, True),
    'conduit_side_v_off': lambda: conduit_side(False, True),
    'conduit_end': lambda: conduit_end(True),
    'conduit_end_off': lambda: conduit_end(False),
    'generator': lambda: generator(True),
    'generator_off': lambda: generator(False),
    'cable_arm_on': lambda: cable_arm(True),
    'cable_arm_off': lambda: cable_arm(False),
    'cable_hub_on': lambda: cable_hub(True),
    'cable_hub_off': lambda: cable_hub(False),
    'redstone_arm_on': lambda: redstone_arm(True),
    'redstone_arm_off': lambda: redstone_arm(False),
    'bridge': bridge,
    'redstone_input': lambda: adapter('input'),
    'redstone_output': lambda: adapter('output'),
    'lamp_on': lambda: lamp(True),
    'lamp_off': lambda: lamp(False),
    # Casing names: <device>_casing_<setting>[_v]_<on|off>; _v = vertical vent slots.
    **{f'spike_trap_casing_{n}{"_v" if v else ""}_{"on" if p else "off"}':
       (lambda n=n, p=p, v=v: spike_trap_casing(n, p, v)) for n in range(6) for p in (False, True) for v in (False, True)},
    **{f'spike_trap_face_{f}': (lambda f=f: spike_trap_face(f)) for f in ('side', 'up', 'down')},
    **{f'spike_trap_back_{"on" if p else "off"}': (lambda p=p: port(STEEL_PORT[p], p)) for p in (False, True)},
    **{f'flame_jet_casing_{n}{"_v" if v else ""}_{"on" if p else "off"}':
       (lambda n=n, p=p, v=v: flame_jet_casing(n, p, v)) for n in range(6) for p in (False, True) for v in (False, True)},
    'flame_jet_face': flame_jet_face,
    **{f'sorter_side_{d}_{"on" if p else "off"}': (lambda d=d, p=p: sorter_side(d, p)) for d in TURN for p in (False, True)},
    **{f'sorter_top_{"on" if p else "off"}': (lambda p=p: sorter_top(p)) for p in (False, True)},
    'sorter_spout': sorter_spout,
    'sorter_base': machine_frame,
    **{f'launch_pad_{part}_{n}_{"on" if p else "off"}': (lambda f=f, n=n, p=p: f(n, p))
       for part, f in (('side', launch_pad_side), ('top', launch_pad_top)) for n in range(4) for p in (False, True)},
    **{f'landing_pad_{part}_{"on" if p else "off"}': (lambda f=f, p=p: f(p))
       for part, f in (('side', landing_pad_side), ('top', landing_pad_top)) for p in (False, True)},
    'landing_pad_sparks': landing_sparks,
    'pad_no_dust': Canvas,
    **{f'flame_jet_back_{"on" if p else "off"}': (lambda p=p: port(EMBER_PORT[p], p)) for p in (False, True)},
}


def check_windows(images):
    """Every window a model samples must be fully painted in the textures that use it."""
    uses = {
        'arm6': ['cable_arm_on', 'cable_arm_off', 'redstone_arm_on',
                 'redstone_arm_off'],
        'arm4': ['cable_arm_on', 'cable_arm_off', 'redstone_arm_on',
                 'redstone_arm_off'],
        'hub': ['cable_hub_on', 'cable_hub_off'],
        'xhub': ['cable_arm_on', 'cable_arm_off'],
        'port': ['bridge'],
        'port_side_short': ['bridge'],
        'plate8': ['redstone_input', 'redstone_output'],
        'panel': ['lamp_on', 'lamp_off'],
        'contact_ns': ['lamp_on', 'lamp_off'],
        'contact_ew': ['lamp_on', 'lamp_off'],
    }
    for window, names in uses.items():
        x0, y0, w, h = LAYOUT[window]
        for name in names:
            im = images[name]
            holes = [(x, y) for y in range(y0, y0 + h) for x in range(x0, x0 + w) if im[x, y][3] == 0]
            assert not holes, f'{name}: window {window} has unpainted texels {holes}'


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--out', default=str(OUT), help='output folder (default: the resource pack)')
    args = ap.parse_args()
    images = {name: make() for name, make in TEXTURES.items()}
    check_windows(images)
    for name, c in images.items():
        c.save(Path(args.out) / f'{name}.png')
    print(f'wrote {len(images)} textures to {args.out}')


if __name__ == '__main__':
    main()
