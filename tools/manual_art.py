"""Art of the Starstone Field Manual: the device chrome and one picture per sheet (make_manual.py writes them).

Pictures are schematic drawings, not renders: blocks are flat-shaded cubes, a cable is a centre dot on the face it is
mounted on plus an arm to each edge it connects across, devices are simple marks on their face. Rules the owner set:
no words in a picture (numbers and symbols only; the notes beside it are translated), a centre dot on every face that
carries cable, the Inner Corner drawn in the inside edge (its real model: a centre on each of its two faces, the bend
in the edge), no arm where nothing connects. Every picture is 1:1 (one pixel per UI unit), PIC_W x PIC_H.
"""
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

DEVICES = json.loads(Path(__file__).with_name("manual_devices.json").read_text(encoding="utf-8"))

PIC_W, PIC_H = 114, 140

# Palette: dark drafting sheet, Starstone cyan, trap-light magenta and yellow, red only for redstone.
CASE_OUT = (12, 14, 20, 255)
CASE_D = (24, 28, 38, 255)
CASE = (34, 40, 54, 255)
CASE_L = (52, 60, 80, 255)
SHEET = (8, 19, 34, 255)
GRID_MIN = (13, 29, 48, 255)
GRID_MAJ = (19, 41, 66, 255)
BORDER = (64, 132, 170, 255)
CYAN = (110, 232, 255, 255)
CYAN_D = (60, 150, 190, 255)
CYAN_DD = (36, 92, 122, 255)
WHITE = (232, 246, 255, 255)
DIM = (150, 190, 215, 255)
NOTE = (5, 13, 25, 255)
MAG = (255, 80, 200, 255)
YEL = (255, 214, 70, 255)
RED = (226, 52, 40, 255)
RED_D = (90, 18, 14, 255)
ORANGE = (255, 150, 40, 255)
WATER = (40, 90, 200, 255)
FACE_TOP = (30, 62, 92, 255)
FACE_S = (20, 46, 72, 255)
FACE_E = (15, 36, 58, 255)
OFF = (70, 96, 116, 255)
CABLE = (150, 236, 255, 255)      # every cable line, one colour; hubs WHITE
LEAD = (178, 188, 200, 255)       # callout leaders: thin and grey, never mistaken for wiring
HILITE = (60, 150, 190, 110)      # soft marker behind a part the sheet is about
CLEAR = (0, 0, 0, 0)


class Kit:
    """Texture and font access: the mod's own textures and the vanilla reference packs."""

    def __init__(self, mod, ws):
        self.sst = Path(mod) / "starstone_rp/textures/tel/starstone"
        self.bp = Path(mod) / "starstone_bp"
        self.letters_bp = Path(mod) / "starstone_letters_bp"
        packs = Path(ws) / "reference/vanilla/current/resource_packs"
        versioned = sorted((p for p in packs.glob("vanilla_1.*") if p.is_dir()),
                           key=lambda p: [int(n) for n in p.name.split("_")[1].split(".")], reverse=True)
        self.vanilla = [packs / "vanilla"] + versioned + [packs / "vanilla_base"]
        self.font = Image.open(packs / "vanilla/font/default8.png").convert("RGBA")
        self._glyphs = {}

    def van(self, rel):
        for pack in self.vanilla:
            path = pack / "textures" / (rel + ".png")
            if path.exists():
                return path
        raise FileNotFoundError(rel)

    def own(self, rel):
        return self.sst / (rel + ".png")

    def icon(self, path, size=16, frame=0):
        im = Image.open(path).convert("RGBA")
        if im.height > im.width:  # flipbook: first frame
            im = im.crop((0, frame * im.width, im.width, (frame + 1) * im.width))
        if im.size == (size, size):
            return im
        assert size % im.width == 0 or im.width % size == 0, \
            "{}: {} -> {} px is not a whole-number scale (pixels would smear)".format(path.name, im.width, size)
        return im.resize((size, size), Image.NEAREST)

    # ---- vanilla bitmap font: 8 px cells, 12 px rows starting 3 px down (default8.png) ----
    def glyph(self, ch):
        if ch not in self._glyphs:
            c = ord(ch) if ord(ch) < 256 else ord("?")
            gx, gy = (c % 16) * 8, (c // 16) * 12 + 3
            g = self.font.crop((gx, gy, gx + 8, gy + 8))
            alpha = g.getchannel("A")
            width = 0
            for x in range(8):
                if any(alpha.getpixel((x, y)) for y in range(8)):
                    width = x + 1
            self._glyphs[ch] = (alpha, 4 if ch == " " else width + 1)
        return self._glyphs[ch]

    def text_w(self, s):
        return sum(self.glyph(c)[1] for c in s) - 1

    def text(self, img, x, y, s, col=WHITE, shadow=False):
        for ch in s:
            mask, w = self.glyph(ch)
            if shadow:
                img.paste(tuple(v // 4 for v in col[:3]) + (255,), (x + 1, y + 1), mask)
            img.paste(col, (x, y), mask)
            x += w
        return x


# ---------------------------------------------------------------- primitives

def callout(kit, img, d, x, y, label, col=CYAN):
    w = max(kit.text_w(label) + 6, 11)
    d.rounded_rectangle((x - w // 2, y - 5, x - w // 2 + w - 1, y + 5), 5, fill=SHEET, outline=col)
    kit.text(img, x - kit.text_w(label) // 2, y - 3, label, col)


def pixels(a, b):
    """Pixel-art line from a to b: integer steps, a 2:1 slope gives clean pairs (iso edges, cables)."""
    x0, y0 = (int(round(v)) for v in a)
    x1, y1 = (int(round(v)) for v in b)
    dx, dy = x1 - x0, y1 - y0
    n = max(abs(dx), abs(dy))
    if n == 0:
        return [(x0, y0)]
    sx, sy = (dx > 0) - (dx < 0), (dy > 0) - (dy < 0)
    if abs(dx) >= abs(dy):
        return [(x0 + i * sx, y0 + sy * ((i * abs(dy)) // abs(dx))) for i in range(abs(dx) + 1)]
    return [(x0 + sx * ((i * abs(dx)) // abs(dy)), y0 + i * sy) for i in range(abs(dy) + 1)]


def pline(d, a, b, col, w=1):
    """A straight pixel line; w=2 doubles it across its main direction (below a flat line, right of a steep one)."""
    pts = pixels(a, b)
    flat = abs(pts[-1][0] - pts[0][0]) >= abs(pts[-1][1] - pts[0][1])
    for x, y in pts:
        d.point((x, y), fill=col)
        if w > 1:
            d.point((x, y + 1) if flat else (x + 1, y), fill=col)


def leader(d, a, b, col=LEAD):
    """Solid 1-px callout leader. Run it to the callout's centre and draw the callout after it, so they touch."""
    for q in pixels(a, b):
        d.point(q, fill=col)


def cross(d, x, y, r=3, col=RED):
    d.line((x - r, y - r, x + r, y + r), fill=col, width=2)
    d.line((x - r, y + r, x + r, y - r), fill=col, width=2)


def arrow(d, x0, y0, x1, y1, col=CYAN, head=3):
    d.line((x0, y0, x1, y1), fill=col)
    ang = math.atan2(y1 - y0, x1 - x0)
    pts = [(x1, y1)]
    for s in (-1, 1):
        a = ang + math.pi + s * 0.6
        pts.append((x1 + head * math.cos(a), y1 + head * math.sin(a)))
    d.polygon(pts, fill=col)


def place(canvas, icon, box):
    """Paste icon centred in box (x0, y0, x1, y1 exclusive); refuses a half-pixel offset."""
    x0, y0, x1, y1 = box
    fx, fy = x1 - x0 - icon.width, y1 - y0 - icon.height
    assert fx >= 0 and fy >= 0 and fx % 2 == 0 and fy % 2 == 0, \
        "icon {} in box {}: does not fit or sits half a pixel off centre".format(icon.size, box)
    canvas.alpha_composite(icon, (x0 + fx // 2, y0 + fy // 2))


def slot(kit, img, d, x, y, path=None, size=16, outline=CYAN_D):
    """An inventory-style cell: a 1-px frame around a size x size interior; the icon is centred in it."""
    d.rectangle((x, y, x + size + 1, y + size + 1), fill=NOTE, outline=outline)
    if path is not None:
        place(img, kit.icon(path, size) if isinstance(path, Path) else path, (x + 1, y + 1, x + 1 + size, y + 1 + size))


class Grid:
    """A top-down schematic: cols x rows cells of 16 px (one block face, 1:1) with 1-px grid lines between them.
    Cables are 2-px bands through the cell's middle pixels 7 and 8; the hub is pixels 6..9; faces fill the cell."""
    C = 16

    def __init__(self, img, x0, y0, cols, rows, fill=FACE_TOP, line=CYAN_DD):
        self.img, self.d, self.x0, self.y0, self.cols, self.rows = img, ImageDraw.Draw(img), x0, y0, cols, rows
        self.d.rectangle((x0, y0, x0 + cols * (self.C + 1), y0 + rows * (self.C + 1)), fill=line)
        for i in range(cols):
            for j in range(rows):
                bx, by = self.cell(i, j)
                self.d.rectangle((bx, by, bx + self.C - 1, by + self.C - 1), fill=fill)

    def cell(self, i, j):
        """Top-left pixel of cell (i, j)'s interior."""
        return self.x0 + 1 + i * (self.C + 1), self.y0 + 1 + j * (self.C + 1)

    def centre(self, i, j):
        """The cell's middle as a point between pixels 7 and 8 (for leaders and callouts)."""
        bx, by = self.cell(i, j)
        return bx + 8, by + 8

    def face(self, i, j, icon):
        bx, by = self.cell(i, j)
        place(self.img, icon, (bx, by, bx + self.C, by + self.C))

    def cable(self, i, j, arms, col=CABLE, hub=WHITE):
        """Arms (any of n, e, s, w) from the middle to the cell edge and across the grid line; hub on top."""
        bx, by = self.cell(i, j)
        a, b = bx + 7, by + 7
        reach = {"n": (a, by - 1, a + 1, b), "s": (a, b, a + 1, by + self.C), "w": (bx - 1, b, a, b + 1),
                 "e": (a, b, bx + self.C, b + 1)}
        for arm in arms:
            self.d.rectangle(reach[arm], fill=col)
        if hub:
            self.d.rectangle((bx + 6, by + 6, bx + 9, by + 9), fill=hub)

    def run(self, cells, col=CABLE, hub=WHITE):
        """Cables on these cells; arms follow the game rule (side-by-side neighbours always join)."""
        names = {(0, -1): "n", (1, 0): "e", (0, 1): "s", (-1, 0): "w"}
        for (i, j) in cells:
            self.cable(i, j, [n for (di, dj), n in names.items() if (i + di, j + dj) in cells], col, hub)


def centred(canvas, layer, box=(0, 0, PIC_W, PIC_H)):
    bb = layer.getbbox()
    if not bb:
        return
    part = layer.crop(bb)
    x0, y0, x1, y1 = box
    canvas.alpha_composite(part, (x0 + (x1 - x0 - part.width) // 2, y0 + (y1 - y0 - part.height) // 2))


def tint(icon, col):
    """A cyan hologram version of an icon: luminance kept, colour replaced."""
    out = Image.new("RGBA", icon.size, CLEAR)
    for x in range(icon.width):
        for y in range(icon.height):
            r, g, b, a = icon.getpixel((x, y))
            if a:
                lum = (r * 3 + g * 6 + b) / 2550
                out.putpixel((x, y), (int(col[0] * (0.4 + 0.6 * lum)), int(col[1] * (0.4 + 0.6 * lum)),
                                      int(col[2] * (0.4 + 0.6 * lum)), min(a, 220)))
    return out


# ---------------------------------------------------------------- isometric scenes

class Iso:
    """2:1 pixel isometric. The viewer sees the up, south (+z) and east (+x) faces. A block's vertical edge is h =
    1.22 s (the 2:1 dimetric ratio, made even): with h = s cubes read as flat slabs."""

    def __init__(self, s=20, size=(240, 240), origin=(120, 120)):
        assert s % 4 == 0, "iso scale must be a multiple of 4: face centres and edge midpoints land on whole pixels"
        self.s = s
        self.h = 2 * round(s * 0.6124)
        self.img = Image.new("RGBA", size, CLEAR)
        self.d = ImageDraw.Draw(self.img)
        self.o = origin
        self.cubes = []

    def p(self, x, y, z):
        return (round(self.o[0] + (x - z) * self.s), round(self.o[1] + (x + z) * self.s / 2 - y * self.h))

    def cube(self, x, y, z, faces=(FACE_TOP, FACE_S, FACE_E), line=CYAN_D, size=(1, 1, 1)):
        self.cubes.append(((x, y, z), faces, line, size))

    def draw_cubes(self):
        for (x, y, z), faces, line, (sx, sy, sz) in sorted(self.cubes, key=lambda c: (sum(c[0]), c[0][1])):
            x1, y1, z1 = x + sx, y + sy, z + sz
            P = self.p
            top, south, east = faces
            for pts, col in (
                    ([P(x, y1, z), P(x1, y1, z), P(x1, y1, z1), P(x, y1, z1)], top),
                    ([P(x, y, z1), P(x1, y, z1), P(x1, y1, z1), P(x, y1, z1)], south),
                    ([P(x1, y, z), P(x1, y, z1), P(x1, y1, z1), P(x1, y1, z)], east)):
                if col is not None:
                    self.d.polygon(pts, fill=col)
                    for a, b in zip(pts, pts[1:] + pts[:1]):
                        pline(self.d, a, b, line)
        self.cubes = []

    # face geometry: centre and edge midpoints of a block face
    @staticmethod
    def face_centre(b, face):
        x, y, z = b
        return {"up": (x + .5, y + 1, z + .5), "south": (x + .5, y + .5, z + 1), "east": (x + 1, y + .5, z + .5)}[face]

    @staticmethod
    def edge_mid(b, face, toward):
        x, y, z = b
        table = {
            "up": {"east": (x + 1, y + 1, z + .5), "west": (x, y + 1, z + .5), "north": (x + .5, y + 1, z),
                   "south": (x + .5, y + 1, z + 1)},
            "south": {"up": (x + .5, y + 1, z + 1), "down": (x + .5, y, z + 1), "east": (x + 1, y + .5, z + 1),
                      "west": (x, y + .5, z + 1)},
            "east": {"up": (x + 1, y + 1, z + .5), "down": (x + 1, y, z + .5), "north": (x + 1, y + .5, z),
                     "south": (x + 1, y + .5, z + 1)},
        }
        return table[face][toward]

    def cable(self, b, face, arms, col=CABLE, hub=WHITE):
        """A cable cell: a 2-px arm from the face centre to each named edge, then the centre dot on top."""
        c = self.p(*self.face_centre(b, face))
        for toward in arms:
            pline(self.d, c, self.p(*self.edge_mid(b, face, toward)), col, 2)
        self.dot(c, hub)
        return c

    def wire(self, a, b, col=CABLE):
        """A cable run between two model points (bends, inner corners)."""
        pline(self.d, self.p(*a), self.p(*b), col, 2)

    def dot(self, c, col=WHITE, r=None):
        """Centre hub, centred on the 2-px cable band."""
        self.d.rectangle((c[0] - 1, c[1] - 1, c[0] + 2, c[1] + 2), fill=col)

    def quad(self, pts, col):
        """A filled quad, blended (a translucent highlight behind a part)."""
        layer = Image.new("RGBA", self.img.size, CLEAR)
        ImageDraw.Draw(layer).polygon([self.p(*q) for q in pts], fill=col)
        self.img.alpha_composite(layer)

    def plate(self, b, face, col, inset=0.22, line=None):
        """A flat square device on a face (lamp, adapter)."""
        x, y, z = b
        i, j = inset, 1 - inset
        pts = {"up": [(x + i, y + 1, z + i), (x + j, y + 1, z + i), (x + j, y + 1, z + j), (x + i, y + 1, z + j)],
               "south": [(x + i, y + i, z + 1), (x + j, y + i, z + 1), (x + j, y + j, z + 1), (x + i, y + j, z + 1)],
               "east": [(x + 1, y + i, z + i), (x + 1, y + i, z + j), (x + 1, y + j, z + j), (x + 1, y + j, z + i)]}[face]
        poly = [self.p(*q) for q in pts]
        self.d.polygon(poly, fill=col, outline=line or col)
        return self.p(*self.face_centre(b, face))

    def ring(self, b, face, col, r=0.28, width=1):
        """A round socket or conduit end on a face."""
        cx, cy, cz = self.face_centre(b, face)
        pts = []
        for k in range(24):
            a = 2 * math.pi * k / 24
            u, v = r * math.cos(a), r * math.sin(a)
            q = {"up": (cx + u, cy, cz + v), "south": (cx + u, cy + v, cz), "east": (cx, cy + v, cz + u)}[face]
            pts.append(self.p(*q))
        self.d.polygon(pts, outline=col, fill=NOTE)
        if width > 1:
            self.d.line(pts + [pts[0]], fill=col, width=width)
        return self.p(cx, cy, cz)


# ---------------------------------------------------------------- side views (cut drawings)

def hatch_rect(d, box, line=CYAN_DD, fill=FACE_S, step=4, outline=CYAN_D):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=fill)
    for k in range(-(y1 - y0), x1 - x0, step):
        a = (x0 + max(k, 0), y0 + max(-k, 0))
        b = (x0 + min(k + (y1 - y0), x1 - x0), y0 + min(x1 - x0 - k, y1 - y0))
        d.line((a, b), fill=line)
    d.rectangle(box, outline=outline)


# ---------------------------------------------------------------- the pictures

def pic_ore(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    top_y, bot_y = 40, v["ore_min_y"]            # world Y range shown: surface-ish down to the bottom
    gx0, gx1 = 40, 72
    y0px, y1px = 10, 132

    def Y(world_y):
        return round(y0px + (top_y - world_y) * (y1px - y0px) / (top_y - bot_y))

    # ground column: grass at the top, stone below
    img.alpha_composite(kit.icon(kit.van("blocks/grass_side_carried"), 16), (gx0 + 8, Y(top_y) - 2))
    d.rectangle((gx0, Y(top_y) + 14, gx1, y1px), fill=FACE_S, outline=CYAN_D)
    main = (gx0 + 1, Y(v["ore_max_y"]), gx1 - 1, Y(v["ore_min_y"]))
    for k in range(main[1], main[3], 4):            # main layer: sparse hatch
        d.line((main[0], k, main[2], k), fill=CYAN_DD)
    deep = (gx0 + 1, Y(v["ore_deep_y"]), gx1 - 1, Y(v["ore_min_y"]))
    for k in range(deep[1], deep[3], 2):            # deep layer: dense hatch
        d.line((deep[0], k, deep[2], k), fill=CYAN_D)
    d.rectangle(main, outline=CYAN)
    # Y scale on the left: numbers only
    for wy in (v["ore_max_y"], 0, v["ore_deep_y"], v["ore_min_y"]):
        t = str(wy)
        d.line((gx0 - 3, Y(wy), gx0, Y(wy)), fill=DIM)
        kit.text(img, gx0 - 5 - kit.text_w(t), Y(wy) - 3, t, DIM)
    kit.text(img, gx0 - 5 - kit.text_w("Y"), y0px - 2, "Y", DIM)
    note(kit, ImageDrawProxy(img, d), (gx1, (main[1] + Y(v["ore_deep_y"])) // 2), (12, 0), "1")
    note(kit, ImageDrawProxy(img, d), (gx1, (deep[1] + deep[3]) // 2), (12, 0), "2")
    return img


def pic_refining(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    dust, copper = kit.own("items/dust"), kit.van("items/copper_ingot")
    y = 8
    slot(kit, img, d, 4, y, kit.own("blocks/ore"))
    arrow(d, 25, y + 9, 33, y + 9)
    slot(kit, img, d, 36, y, kit.van("items/iron_pickaxe"))
    arrow(d, 57, y + 9, 65, y + 9)
    slot(kit, img, d, 68, y, dust)
    callout(kit, img, d, 106, y + 9, "1")
    gy = 44
    for i, p in enumerate([None, dust, None, dust, copper, dust, None, dust, None]):
        slot(kit, img, d, 4 + (i % 3) * 18, gy + (i // 3) * 18, p)
    arrow(d, 61, gy + 27, 69, gy + 27)
    slot(kit, img, d, 72, gy + 18, kit.own("items/compressed_dust"))
    callout(kit, img, d, 106, gy + 27, "2")
    ry = 112
    slot(kit, img, d, 4, ry, kit.own("items/compressed_dust"))
    arrow(d, 25, ry + 9, 33, ry + 9)
    slot(kit, img, d, 36, ry, kit.van("blocks/furnace_front_on"))
    arrow(d, 57, ry + 9, 65, ry + 9)
    slot(kit, img, d, 68, ry, kit.own("items/crystal"))
    callout(kit, img, d, 106, ry + 9, "3")
    return img


def icons(kit):
    """The item icons the pictures use (path or ready image)."""
    o, b = kit.own, kit.van
    return {
        "dust": o("items/dust"), "cable": o("items/cable"), "crystal": o("items/crystal"),
        "compressed": o("items/compressed_dust"), "inner": o("items/inner_corner"), "bridge": o("items/bridge"),
        "lamp": o("items/lamp"), "input": o("items/redstone_input"), "output": o("items/redstone_output"),
        "field": o("items/hardlight_panel"), "pedestal": o("items/hologram_pedestal"), "neon": o("items/neon/s"),
        # blocks appear as one flat face, 1:1 (small 3D renders read as noise at this size)
        "generator": o("blocks/generator"), "conduit": o("blocks/conduit_side"), "elbow": o("blocks/conduit_end"),
        "block": o("blocks/starstone_block"), "spike": o("blocks/spike_trap_face_side"),
        "flame": o("blocks/flame_jet_face"), "sorter": o("blocks/sorter_side_down_on"),
        "launch_pad": o("blocks/launch_pad_top_0_on"), "landing_pad": o("blocks/landing_pad_top_on"),
        "lamp_on": o("blocks/lamp_on"), "lamp_off": o("blocks/lamp_off"),
    }


# Sheet 'unlocks' shows every recipe of both BPs, read from their files, so a new recipe cannot be missed.
# Notes p2-p4 name the groups in words. The letters pack is included even when a world leaves it off (owner); the
# Field Manual is always unlocked (every player is given one), so it is not on the sheet.
UNLOCKERS = [("1", "tel_starstone:dust", "dust"), ("2", "tel_starstone:cable_item", "cable"),
             ("3", "tel_starstone:crystal", "crystal")]
RESULT_ICONS = {"tel_starstone:cable_item": "cable", "tel_starstone:compressed_dust": "compressed",
                "tel_starstone:inner_corner_item": "inner", "tel_starstone:bridge": "bridge"}
UNLOCK_ORDER = ["cable", "conduit", "elbow", "compressed", "block", "inner", "bridge", "generator", "lamp",
                "input", "output", "field", "pedestal", "spike", "flame", "sorter", "launch_pad", "landing_pad", "neon"]


def device_icon(block):
    """The icon of a block in manual_devices.json; a key ending in * covers a family."""
    devices = DEVICES["devices"]
    entry = devices.get(block) or next((v for k, v in devices.items() if k.endswith("*") and block.startswith(k[:-1])), {})
    return entry.get("icon")


def unlock_groups(kit):
    """[(label, unlocking icon, [result icons])] from the recipes' `unlock` items, main and letters pack."""
    found = {item: [] for _, item, _ in UNLOCKERS}
    paths = sorted((kit.bp / "recipes").glob("*.json")) + sorted((kit.letters_bp / "recipes").rglob("*.json"))
    for path in paths:
        recipe = next(v for k, v in json.loads(path.read_text(encoding="utf-8")).items() if k.startswith("minecraft:recipe"))
        unlocks = recipe.get("unlock", [])
        for unlock in unlocks if isinstance(unlocks, list) else [unlocks]:
            if unlock.get("item") in found:
                result = recipe["result"]["item"]
                key = RESULT_ICONS.get(result) or device_icon(result)
                assert key, "{}: no icon for {} on sheet 'unlocks' (RESULT_ICONS or manual_devices.json)".format(path.name, result)
                if key not in found[unlock["item"]]:
                    found[unlock["item"]].append(key)
    rank = lambda k: UNLOCK_ORDER.index(k) if k in UNLOCK_ORDER else len(UNLOCK_ORDER)
    return [(label, key, sorted(found[item], key=rank)) for label, item, key in UNLOCKERS]


def pic_unlocks(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    ic = icons(kit)
    y = 4
    for label, key, results in unlock_groups(kit):
        rows = (len(results) + 3) // 4
        mid = y + rows * 9
        callout(kit, img, d, 7, mid, label)
        slot(kit, img, d, 13, mid - 9, ic[key], outline=CYAN)
        arrow(d, 32, mid, 37, mid)
        for i, r in enumerate(results):
            slot(kit, img, d, 39 + (i % 4) * 18, y + (i // 4) * 18, ic[r])
        y += rows * 18 + 12
    return img


MARGIN = 2   # px kept clear inside the picture's edges


def check_picture(img, pid):
    """Generation-time checks every picture must pass (others: Kit.icon scale, place() centring, Iso scale)."""
    assert img.size == (PIC_W, PIC_H), "{}: picture is {}, not {}x{}".format(pid, img.size, PIC_W, PIC_H)
    bb = img.getchannel("A").getbbox()
    assert bb, pid + ": empty picture"
    x0, y0, x1, y1 = bb
    assert x0 >= MARGIN and y0 >= MARGIN and x1 <= PIC_W - MARGIN and y1 <= PIC_H - MARGIN, \
        "{}: drawing {} runs into the {}-px margin (cut off or crowding the frame)".format(pid, bb, MARGIN)


def scene_png(iso, box=(0, 0, PIC_W, PIC_H)):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    centred(img, iso.img, box)
    return img


def floor_cables(s, cells, y=0):
    """Cables on the top faces of (x, y, z) blocks; arms follow the game rule: every side-by-side neighbour joins."""
    names = {(1, 0): "east", (-1, 0): "west", (0, 1): "south", (0, -1): "north"}
    for (x, z) in cells:
        s.cable((x, y, z), "up", [n for (dx, dz), n in names.items() if (x + dx, z + dz) in cells])


def note(kit, s, point, offset, label, col=CYAN):
    """A numbered callout at point + offset with a leader to the point (drawn last, over everything).
    point may be a list: the callout sits at the first point + offset and sends one leader to each point (a part
    that covers several faces)."""
    points = point if isinstance(point, list) else [point]
    cx, cy = points[0][0] + offset[0], points[0][1] + offset[1]
    for px, py in points:
        leader(s.d, (px, py), (cx, cy))
    callout(kit, s.img, s.d, cx, cy, label, col)


def pic_cables(kit, v):
    s = Iso(s=16)
    for x in range(4):
        for z in range(3):
            if (x, z) != (3, 0):          # no cable there: leaving it out keeps the slab inside the picture
                s.cube(x, 0, z)
    s.draw_cubes()
    # a crossing, a straight run and a corner; neighbours always join
    floor_cables(s, {(1, 0), (0, 1), (1, 1), (2, 1), (1, 2), (3, 1), (3, 2)})
    note(kit, s, s.p(1.5, 1, 1.5), (-20, -20), "1")
    note(kit, s, s.p(3.5, 0.5, 3), (16, 16), "2")
    return scene_png(s)


def pic_corners(kit, v):
    s = Iso(s=20)
    for x in range(4):
        s.cube(x, 0, 0)
    s.cube(0, 1, 0)
    s.cube(0, 2, 0)
    s.draw_cubes()
    # Inner Corner in the air cell (1, 1, 0): cable on the floor face and on the wall face, bent through the edge
    s.wire((1.5, 1, .5), (1, 1, .5))
    s.wire((1, 1, .5), (1, 1.5, .5))
    s.wire((1.5, 1, .5), (2, 1, .5))
    s.wire((1, 1.5, .5), (1, 2, .5))
    s.dot(s.p(1.5, 1, .5))
    s.dot(s.p(1, 1.5, .5))
    # wall: up the column's side and over its top edge (2); floor: a T over the front edge (2, 3)
    s.cable((0, 2, 0), "east", ["down", "up"])
    s.cable((0, 2, 0), "up", ["east"])
    s.cable((2, 0, 0), "up", ["west", "east", "south"])
    s.cable((3, 0, 0), "up", ["west"])
    s.cable((2, 0, 0), "south", ["up"])
    note(kit, s, [s.p(1.5, 1, .5), s.p(1, 1.5, .5)], (30, -34), "1")   # both faces it covers
    note(kit, s, s.p(1, 3, .5), (18, -9), "2")
    note(kit, s, s.p(2.5, 1, 1), (-22, 22), "2")
    return scene_png(s)


def pic_crossings(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    g = Grid(img, 14, 36, 5, 4)
    ic = icons(kit)
    # line A (powered, row 1): a Generator on the left, a lit Lamp on the right, through the Bridge
    g.face(0, 1, kit.icon(ic["generator"]))
    g.cable(1, 1, "we")
    g.cable(3, 1, "we")
    g.face(4, 1, kit.icon(ic["lamp_on"]))
    # line B (unpowered, column 2): under A through the Bridge, to a dark Lamp
    g.cable(2, 0, "s", OFF, DIM)
    g.cable(2, 2, "ns", OFF, DIM)
    g.face(2, 3, kit.icon(ic["lamp_off"]))
    # the Bridge: a plate with two separate lanes, B stopping short of A
    bx, by = g.cell(2, 1)
    g.d.rectangle((bx + 1, by + 1, bx + 14, by + 14), fill=NOTE, outline=WHITE)
    g.d.rectangle((bx - 1, by + 7, bx + 16, by + 8), fill=CABLE)
    g.d.rectangle((bx + 7, by - 1, bx + 8, by + 4), fill=OFF)
    g.d.rectangle((bx + 7, by + 11, bx + 8, by + 16), fill=OFF)
    note(kit, ImageDrawProxy(img, g.d), (bx + 15, by), (15, -15), "1")
    return img


LIT = (200, 250, 255, 255)
GEN_FACES = (CYAN_DD, (24, 70, 96, 255), (18, 56, 80, 255))


def generator_block(s, b):
    """A Generator: its own tone, a lit core on each visible face."""
    for face in ("up", "south", "east"):
        s.plate(b, face, CYAN_D, inset=0.32, line=CYAN)


def conduit_marks(s, b, axis, ends_visible=()):
    """A Conduit's lane: dashed along the visible side faces (x-ray), round ends where drawn."""
    x, y, z = b
    if axis == "x":
        a, c = (x, y + .5, z + 1), (x + 1, y + .5, z + 1)
    else:
        a, c = (x + 1, y + .5, z), (x + 1, y + .5, z + 1)
    for i, q in enumerate(pixels(s.p(*a), s.p(*c))):
        if i % 4 < 2:
            s.d.point(q, fill=CYAN)
    for face in ends_visible:
        s.ring(b, face, CYAN, r=0.26)


CONDUIT_FACES = ((40, 52, 70, 255), (34, 44, 60, 255), (28, 36, 50, 255))


def conduit_block(s, b, ends=()):
    """A Conduit or Elbow seen from outside: metal tone, lane bars on its visible sides, rings on visible ends."""
    for face in ("up", "south", "east"):
        if face in ends:
            s.ring(b, face, CYAN, r=0.26)


def pic_conduit(kit, v):
    s = Iso(s=20)
    for x in range(3):
        s.cube(x, 0, 0)
    s.draw_cubes()
    # into the hidden west end: a floor cable pointing at it (drawn before the column, which hides its tip)
    floor_cables(s, {(0, 0), (1, 0)})
    s.wire((1.5, 1, .5), (2, 1, .5))
    s.cube(2, 1, 0, faces=CONDUIT_FACES, line=CYAN)     # the Conduit: ends west and east
    s.cube(2, 2, 0)
    s.draw_cubes()
    conduit_block(s, (2, 1, 0), ends=("east",))
    lit = s.plate((2, 1, 0), "east", LIT, inset=0.24, line=WHITE)
    # its sides never connect: a cross on the side face
    dark = s.p(*s.face_centre((2, 1, 0), "south"))
    cross(s.d, dark[0], dark[1], 4, YEL)
    note(kit, s, s.p(3, 1.85, .5), (22, -22), "1")
    note(kit, s, dark, (0, 30), "2")
    return scene_png(s)


def pic_elbow(kit, v):
    s = Iso(s=16)
    for x in range(4):
        s.cube(x, 0, 0, faces=CONDUIT_FACES, line=CYAN)
    s.cube(0, 1, 0, faces=GEN_FACES, line=CYAN)
    s.draw_cubes()
    generator_block(s, (0, 1, 0))
    # under the floor: Elbow (up and east) - Conduit - Conduit - Elbow (west and up), a lit lamp on top of the last
    for x in (1, 2):
        conduit_marks(s, (x, 0, 0), "x")
    for i, q in enumerate(pixels(s.p(.5, .5, 1), s.p(1, .5, 1)) + pixels(s.p(.5, 1, 1), s.p(.5, .5, 1))
                          + pixels(s.p(3, .5, 1), s.p(3.5, .5, 1)) + pixels(s.p(3.5, .5, 1), s.p(3.5, 1, 1))):
        if i % 4 < 2:
            s.d.point(q, fill=CYAN)
    s.ring((3, 0, 0), "up", CYAN, r=0.26)
    lamp = s.plate((3, 0, 0), "up", LIT, inset=0.22, line=WHITE)
    note(kit, s, s.p(.5, .5, 1), (-10, 20), "1")
    note(kit, s, s.p(3.5, .5, 1), (0, 22), "1")
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    centred(img, s.img, (0, 2, PIC_W, 98))
    d = ImageDraw.Draw(img)
    # placing: the clicked face, split by its diagonals into four zones; a click near the top edge lights the dots
    # on that edge, and the free end turns that way
    fx, fyy, fs = 22, 102, 32
    d.rectangle((fx, fyy, fx + fs, fyy + fs), fill=FACE_S, outline=CYAN_D)
    pline(d, (fx, fyy), (fx + fs, fyy + fs), CYAN_DD)
    pline(d, (fx + fs, fyy), (fx, fyy + fs), CYAN_DD)
    for k in range(7):
        x = fx + 4 + k * (fs - 8) // 6
        d.rectangle((x - 1, fyy + 2, x, fyy + 3), fill=CYAN)
    cxk, cyk = fx + fs // 2 + 3, fyy + 10
    d.line((cxk - 3, cyk, cxk + 3, cyk), fill=WHITE)
    d.line((cxk, cyk - 3, cxk, cyk + 3), fill=WHITE)
    note(kit, ImageDrawProxy(img, d), (fx + fs - 2, fyy + 3), (22, 0), "2")
    return img


class ImageDrawProxy:
    """Lets note() draw on a flat picture."""
    def __init__(self, img, d):
        self.img, self.d = img, d


def flow_symbol(d, x, y, kind):
    """Where power goes in (from the left) and out of a component (the box)."""
    if kind == "none":
        cross(d, x, y, 3)
        return
    d.rectangle((x - 2, y - 2, x + 2, y + 2), fill=CYAN_D, outline=CYAN)
    arrow(d, x - 7, y, x - 3, y, col=WHITE, head=2)                         # in
    out = {"both": [(1, 0), (0, 1), (0, -1)], "ends": [(1, 0)], "in": []}[kind]
    for dx, dy in out:
        arrow(d, x + 3 * dx, y + 3 * dy, x + 7 * dx, y + 7 * dy, col=WHITE, head=2)
    if kind == "ends":                                                      # closed sides
        d.line((x - 3, y - 4, x + 3, y - 4), fill=CYAN)
        d.line((x - 3, y + 4, x + 3, y + 4), fill=CYAN)


def pic_carries(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    ic = icons(kit)
    y = 3
    for n, kind in enumerate(DEVICES["rows"], 1):
        keys = [e["icon"] for e in DEVICES["devices"].values() if e["row"] == kind and "icon" in e]
        lines = -(-len(keys) // 5)                                              # 5 slots fit the width
        wide = -(-len(keys) // lines)
        callout(kit, img, d, 9, y + 4, str(n))
        for i, k in enumerate(keys):
            slot(kit, img, d, 20 + i % wide * 18, y + i // wide * 18, ic[k])
        flow_symbol(d, 9, y + 18, kind)
        y += lines * 18 + 7
    assert y - 7 <= PIC_H, "sheet 'carries': too many devices for the picture"
    return img


def pic_signal(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    blocks = 16
    cell = 4                                   # stone texture at 1/4 scale
    cx, cy, ch = 30, 18, 56                    # plot left, top, height; x axis is a row of blocks
    cw = blocks * cell
    X = lambda b: cx + b * cell
    Y = lambda lvl: cy + ch - round(lvl * ch / 15)
    # red brightness scale on the Y axis: dark at 0, bright at 15
    for lvl in range(16):
        f = lvl / 15
        col = tuple(int(RED_D[i] + (RED[i] - RED_D[i]) * f) for i in range(3)) + (255,)
        d.rectangle((cx - 7, Y(lvl) - 2, cx - 4, Y(lvl) + 1), fill=col)
    for lvl in (0, 15):
        t = str(lvl)
        kit.text(img, cx - 9 - kit.text_w(t), Y(lvl) - 3, t, DIM)
    d.line((cx - 1, cy - 4, cx - 1, cy + ch + 1), fill=DIM)
    # x axis: one stone block per block of distance from the source
    stone = kit.icon(kit.van("blocks/stone"), cell)
    for b in range(blocks):
        img.alpha_composite(stone, (X(b), cy + ch + 2))
    for b in (0, 15):     # under that block: the source's neighbour and the last lit block
        t = str(b)
        kit.text(img, X(b) + cell // 2 - kit.text_w(t) // 2, cy + ch + 9, t, DIM)
    # redstone: 15 next to the source, one less per block; colour follows the strength
    for b in range(blocks):
        lvl = max(15 - b, 0)
        f = lvl / 15
        col = tuple(int(RED_D[i] + (RED[i] - RED_D[i]) * f) for i in range(3)) + (255,)
        d.line((X(b), Y(lvl), X(b + 1) - 1, Y(lvl)), fill=col, width=2)
        if lvl > 0:
            d.line((X(b + 1) - 1, Y(lvl), X(b + 1) - 1, Y(lvl - 1)), fill=col, width=2)
    # Starstone: always on
    d.line((cx, Y(15) - 3, X(blocks), Y(15) - 3), fill=CYAN, width=2)
    callout(kit, img, d, X(blocks) + 12, Y(15) - 2, "1")
    callout(kit, img, d, X(blocks) + 12, Y(0) - 2, "2", RED)
    # under water: waves over a powered line with a lit lamp
    wy = 100
    for k in range(5):
        x = 10 + k * 18
        d.arc((x, wy, x + 18, wy + 8), 200, 340, fill=WATER)
        d.arc((x, wy + 8, x + 18, wy + 16), 200, 340, fill=WATER)
    hatch_rect(d, (6, 129, PIC_W - 6, 136))       # the floor; a powered line on it, a lit lamp at its end
    d.rectangle((8, 126, 95, 127), fill=CABLE)
    for x in (20, 50, 80):
        d.rectangle((x - 1, 125, x + 2, 128), fill=WHITE)
    img.alpha_composite(kit.icon(kit.own("blocks/lamp_on"), 16), (96, 112))
    callout(kit, img, d, 50, 115, "3")
    return img


def pic_generator(kit, v):
    s = Iso(s=20)
    for x in range(1, 4):
        s.cube(x, 0, 0)
    gen = (CYAN_DD, (24, 70, 96, 255), (18, 56, 80, 255))
    s.cube(1, 1, 0, faces=gen, line=CYAN)
    s.draw_cubes()
    # generator marks: a lit core on its faces
    for face in ("up", "south", "east"):
        s.plate((1, 1, 0), face, CYAN_D, inset=0.32, line=CYAN)
    # 1: a lamp mounted on its east face (lit)
    lamp = s.plate((1, 1, 0), "east", (200, 250, 255, 255), inset=0.2, line=WHITE)
    # 2: a cable on the south face of the block it stands on, meeting the generator over the outside edge,
    # running on to a lit lamp two blocks along
    s.cable((1, 0, 0), "south", ["up", "east"])
    s.cable((2, 0, 0), "south", ["west", "east"])
    s.plate((3, 0, 0), "south", (200, 250, 255, 255), inset=0.2, line=WHITE)
    edge = s.p(1.5, 1, 1)
    note(kit, s, lamp, (20, -20), "1")
    note(kit, s, edge, (-20, 20), "2")
    return scene_png(s)


def face_crop(kit, tex, x, y, size=8, scale=2):
    im = Image.open(tex).convert("RGBA").crop((x, y, x + size, y + size))
    return im.resize((size * scale, size * scale), Image.NEAREST)


def pic_credit(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    ic = icons(kit)
    steve = face_crop(kit, kit.van("entity/steve"), 8, 8)
    zombie = face_crop(kit, kit.van("entity/zombie/zombie"), 8, 8)
    orb = tint(Image.open(kit.van("entity/experience_orb")).convert("RGBA").crop((0, 0, 16, 16)), (190, 255, 70))
    dust = kit.icon(kit.van("items/redstone_dust"))
    flesh = kit.icon(kit.van("items/rotten_flesh"))

    def chain(y, items, label, col):
        callout(kit, img, d, 7, y + 9, label, col)
        x = 15
        for i, it in enumerate(items):
            slot(kit, img, d, x, y, it)
            if i < len(items) - 1:
                arrow(d, x + 18, y + 9, x + 23, y + 9, col=col, head=2)
            x += 24
    gen = ic["generator"]
    spike = ic["spike"]
    chain(14, [steve, gen, spike, zombie], "1", CYAN)
    # the kill is yours: experience, and the loot of a player kill (Looting counts: more of it)
    for x, it in ((39, orb), (63, flesh), (87, flesh)):
        slot(kit, img, d, x, 42, it, outline=CYAN)
        arrow(d, x + 9, 37, x + 9, 41, head=2)
    d.line((96, 33, 96, 37), fill=CYAN)
    d.line((48, 37, 96, 37), fill=CYAN)
    # switched by redstone: the kill counts for nobody, ordinary loot only
    chain(82, [dust, gen, spike, zombie], "2", RED)
    slot(kit, img, d, 87, 110, flesh, outline=CYAN_D)
    arrow(d, 96, 101, 96, 109, col=RED, head=2)
    return img


def pic_redstone_in(kit, v):
    s = Iso(s=20)
    for x in range(1, 4):
        s.cube(x, 0, 0)
    s.cube(1, 1, 0)
    s.draw_cubes()
    # a lever on top of the block powers it; the Redstone Input on its south face
    top = s.p(1.5, 2, .5)
    s.d.line((top, (top[0] + 4, top[1] - 10)), fill=(150, 110, 70, 255), width=2)
    s.d.rectangle((top[0] + 2, top[1] - 13, top[0] + 6, top[1] - 9), fill=RED)
    s.d.polygon([s.p(1.3, 2, .35), s.p(1.7, 2, .35), s.p(1.7, 2, .65), s.p(1.3, 2, .65)], fill=(110, 110, 110, 255))
    inp = s.plate((1, 1, 0), "south", (60, 30, 40, 255), inset=0.18, line=RED)
    s.dot(inp, RED, r=2)
    # Starstone side: down to the floor block's front face (same surface), along to a lit lamp
    s.d.line((inp, s.p(1.5, 1, 1)), fill=CYAN, width=2)
    s.cable((1, 0, 0), "south", ["up", "east"])
    s.cable((2, 0, 0), "south", ["west", "east"])
    s.plate((3, 0, 0), "south", (200, 250, 255, 255), inset=0.2, line=WHITE)
    note(kit, s, inp, (-25, 0), "1")
    return scene_png(s)


def pic_generator_redstone(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    x0, x1 = 22, 110
    # input signal: two button presses, then a lever held on and switched off
    sig = [(0, 0), (8, 1), (16, 0), (30, 1), (38, 0), (54, 1), (76, 0), (88, 0)]
    state = [(0, 1), (8, 0), (30, 1), (54, 0), (88, 0)]   # starts on; flips on each rising edge only
    rows = [(34, sig, RED, kit.icon(kit.van("items/redstone_dust"))),
            (94, state, CYAN, kit.icon(icons(kit)["generator"]))]
    for base, pts, col, ic in rows:
        img.alpha_composite(ic, (3, base - 18))
        d.line((x0, base, x1, base), fill=CYAN_DD)
        prev = None
        for t, lvl in pts:
            px, py = x0 + t, base - lvl * 20
            if prev:
                d.line((prev[0], prev[1], px, prev[1]), fill=col, width=2)
                d.line((px, prev[1], px, py), fill=col, width=2)
            prev = (px, py)
        d.line((prev[0], prev[1], x1, prev[1]), fill=col, width=2)
    for t in (8, 30, 54):                          # rising edges: dotted guides down to the flips
        for yy in range(36, 94, 4):
            d.point((x0 + t, yy), fill=DIM)
    arrow(d, x0, 118, x1, 118, col=DIM)            # time
    callout(kit, img, d, x0 + 19, 56, "1")
    callout(kit, img, d, x0 + 70, 56, "2")
    return img


def pic_redstone_out(kit, v):
    s = Iso(s=16)
    for x in range(4):
        s.cube(x, 0, 0)
    gen = (CYAN_DD, (24, 70, 96, 255), (18, 56, 80, 255))
    s.cube(0, 1, 0, faces=gen, line=CYAN)
    s.cube(2, 1, 0)                                  # the block the Output is mounted on
    piston = ((118, 118, 118, 255), (104, 104, 104, 255), (60, 56, 50, 255))   # pushed out east: the base shows
    s.cube(3, 1, 0, faces=piston, line=(200, 200, 200, 255))
    s.draw_cubes()
    for face in ("up", "south", "east"):
        s.plate((0, 1, 0), face, CYAN_D, inset=0.32, line=CYAN)
    # extended piston head and arm (east)
    pline(s.d, s.p(4, 1.5, .5), s.p(4.6, 1.5, .5), (150, 120, 80, 255), 2)
    s.d.polygon([s.p(4.6, 1.05, .05), s.p(4.6, 1.95, .05), s.p(4.6, 1.95, .95), s.p(4.6, 1.05, .95)],
                fill=(150, 120, 80, 255), outline=(200, 200, 200, 255))
    # cable: generator's outside edge -> floor block front faces -> up the block's front face -> over the top edge
    s.cable((0, 0, 0), "south", ["up", "east"])
    s.cable((1, 0, 0), "south", ["west", "east"])
    s.cable((2, 0, 0), "south", ["west", "up"])
    s.cable((2, 1, 0), "south", ["down", "up"])
    out = s.plate((2, 1, 0), "up", (60, 30, 40, 255), inset=0.18, line=RED)
    s.dot(out, RED, r=2)
    pline(s.d, out, s.p(2.5, 2, 1), CABLE, 2)
    note(kit, s, out, (-12, -24), "1")
    note(kit, s, s.p(2.2, 1.3, 1), (-15, 30), "2")
    return scene_png(s)


def pic_dark(kit, v):
    s = Iso(s=16)
    for x in range(5):
        s.cube(x, 0, 0)
    gen = (CYAN_DD, (24, 70, 96, 255), (18, 56, 80, 255))
    s.cube(0, 1, 0, faces=gen, line=CYAN)
    s.cube(4, 1, 0, faces=CONDUIT_FACES, line=CYAN)   # a Conduit, its ends north and south
    s.draw_cubes()
    for face in ("up", "south", "east"):
        s.plate((0, 1, 0), face, CYAN_D, inset=0.32, line=CYAN)
    s.ring((4, 1, 0), "south", CYAN)
    s.plate((4, 1, 0), "south", OFF, inset=0.36)          # dark lamp on its end
    s.cable((1, 0, 0), "up", ["west"])
    # gap at block 2: no cable
    s.cable((3, 0, 0), "up", ["east"], col=OFF, hub=DIM)
    g = s.p(2.5, 1, .5)
    cross(s.d, g[0], g[1], 3, YEL)
    gs = s.p(0.5, 2, .5)
    callout(kit, s.img, s.d, gs[0], gs[1] - 12, "1")
    note(kit, s, (g[0], g[1] - 4), (0, -14), "2")
    side = s.p(4, 1, .5)                      # the off cable's tip meets the Conduit's side
    cross(s.d, side[0], side[1] - 3, 3, YEL)
    note(kit, s, (side[0], side[1] - 4), (0, -22), "3")
    return scene_png(s)


def pic_lamp(kit, v):
    s = Iso(s=24)
    s.cube(0, 0, 0)
    s.cube(1, 0, 0)
    s.draw_cubes()
    lit = (200, 250, 255, 255)
    s.cable((0, 0, 0), "south", ["east"])
    l1 = s.plate((1, 0, 0), "south", lit, inset=0.2, line=WHITE)
    l2 = s.plate((1, 0, 0), "up", lit, inset=0.2, line=WHITE)
    edge = s.p(1.5, 1, 1)
    note(kit, s, edge, (32, 16), "1")
    return scene_png(s)


def field_wall(d, x0, y0, cols, rows, c, on):
    for i in range(cols):
        for j in range(rows):
            box = (x0 + i * c, y0 + j * c, x0 + i * c + c - 1, y0 + j * c + c - 1)
            if on:
                d.rectangle(box, fill=(40, 120, 160, 255), outline=CYAN)
                d.line((box[0] + 3, box[3] - 3, box[2] - 3, box[1] + 3), fill=(150, 235, 255, 255))
            else:
                d.rectangle(box, outline=OFF)


def figure(d, x, y, col=WHITE):
    """A standing player, 20 px tall; (x, y) = feet."""
    d.ellipse((x - 3, y - 20, x + 3, y - 14), outline=col)
    d.line((x, y - 14, x, y - 6), fill=col)
    d.line((x - 4, y - 11, x + 4, y - 11), fill=col)
    d.line((x, y - 6, x - 3, y), fill=col)
    d.line((x, y - 6, x + 3, y), fill=col)


def pic_force_field(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    c = 18
    x0, y0 = 28, 14
    field_wall(d, x0, y0, 3, 2, c, True)
    d.line((4, y0 + c + c // 2, x0, y0 + c + c // 2), fill=CABLE, width=2)        # the one feed
    d.rectangle((4, y0 + c + c // 2 - 1, 7, y0 + c + c // 2 + 2), fill=WHITE)
    for i in range(2):                                                          # power spreading panel to panel
        arrow(d, x0 + i * c + 12, y0 + c + 9, x0 + i * c + 24, y0 + c + 9, col=WHITE, head=2)
    arrow(d, x0 + 9, y0 + c + 4, x0 + 9, y0 + 12, col=WHITE, head=2)
    note(kit, ImageDrawProxy(img, d), (14, y0 + c + c // 2), (0, -20), "1")
    figure(d, x0 + 3 * c + 14, y0 + 2 * c)
    cross(d, x0 + 3 * c + 5, y0 + c, 3, YEL)
    note(kit, ImageDrawProxy(img, d), (x0 + 3 * c + 5, y0 + c - 4), (14, -14), "2")
    # off: an open frame, the player walks through
    y1 = 88
    field_wall(d, x0, y1, 3, 2, c, False)
    figure(d, x0 + c + 9, y1 + 2 * c)
    arrow(d, x0 + 3 * c + 24, y1 + c, x0 + 2 * c + 10, y1 + c, col=DIM)
    callout(kit, img, d, 12, y1 + c, "3")
    return img


def pedestal_side(d, x, y, w=28):
    """A Hologram Pedestal seen from the side; (x, y) = bottom left."""
    d.rectangle((x, y - 6, x + w, y), fill=(60, 66, 78, 255), outline=CYAN_D)
    d.rectangle((x + 3, y - 8, x + w - 3, y - 6), fill=CYAN)


def pic_pedestal(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    hatch_rect(d, (34, 84, 74, 104))
    pedestal_side(d, 40, 84)
    holo = tint(kit.icon(kit.van("items/diamond_sword"), 32), (130, 240, 255))
    img.alpha_composite(holo, (42, 40))
    for k in range(3):
        d.line((44 + k * 4, 76, 50 + k * 4, 68), fill=CYAN_DD)
    arrow(d, 82, 44, 82, 36, col=DIM, head=2)
    arrow(d, 82, 56, 82, 64, col=DIM, head=2)
    # 1: hold an item and use; 2: an empty hand clears
    slot(kit, img, d, 16, 114, kit.van("items/diamond_sword"))
    callout(kit, img, d, 8, 122, "1")
    slot(kit, img, d, 72, 114, None)
    callout(kit, img, d, 64, 122, "2")
    return img


def pic_pedestal_settings(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    # the base from above: four edge lights, one lit (the bob side), and the colour light
    bx, by, bs = 30, 10, 48
    d.rectangle((bx, by, bx + bs, by + bs), fill=(60, 66, 78, 255), outline=CYAN_D)
    d.ellipse((bx + 16, by + 16, bx + 32, by + 32), fill=CYAN_D, outline=CYAN)
    lights = {"n": (bx + bs // 2, by + 3), "e": (bx + bs - 3, by + bs // 2), "s": (bx + bs // 2, by + bs - 3),
              "w": (bx + 3, by + bs // 2)}
    for k, (lx, ly) in lights.items():
        d.rectangle((lx - 2, ly - 1, lx + 1, ly), fill=MAG if k == "n" else (40, 44, 52, 255))
    # 2: the same light in magenta (flickers) or yellow (steady)
    d.rectangle((bx + bs + 10, by + 14, bx + bs + 15, by + 17), fill=MAG)
    d.rectangle((bx + bs + 10, by + 26, bx + bs + 15, by + 29), fill=YEL)
    callout(kit, img, d, bx + bs + 26, by + 21, "2")
    # bob chart: two pedestals set to neighbouring sides bob a quarter cycle apart
    cx0, cy0 = 10, 100
    d.line((cx0, cy0, PIC_W - 8, cy0), fill=CYAN_DD)
    for phase, col in ((0, CYAN), (math.pi / 2, DIM)):
        pts = [(cx0 + t, cy0 - round(14 * math.sin(t / 16 + phase))) for t in range(0, PIC_W - 18)]
        d.line(pts, fill=col, width=1)
    arrow(d, cx0, 128, PIC_W - 8, 128, col=DIM)
    # 1: the side light and what it sets, the place in the bob: one leader to the light, one down to both curves
    nx, ny = bx - 14, lights["n"][1]
    leader(d, (lights["n"][0] - 3, ny), (nx, ny))
    leader(d, (nx, cy0 - round(14 * math.sin((nx - cx0) / 16))), (nx, ny))
    callout(kit, img, d, nx, ny, "1")
    return img


def trap_face(kit, size, pips, phase_col):
    """A trap's casing as the game shows it armed: the real state texture (pips 3/2/1 = quick/normal/slow, phase lamp
    magenta or yellow; docs/TRAPS.md), at a whole-number scale."""
    state = {3: 0, 2: 1, 1: 2}[pips] + (3 if phase_col == YEL else 0)
    return kit.icon(kit.own("blocks/spike_trap_casing_{}_on".format(state)), size)


def pic_trap_timing(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    for i, n in enumerate((1, 2, 3)):                   # slow, normal, quick
        fx = 5 + i * 36
        img.alpha_composite(trap_face(kit, 32, n, MAG), (fx, 6))
        callout(kit, img, d, fx + 16, 48, str(n))
    # strikes over 8 seconds at the normal beat: magenta on the beat, yellow halfway between
    period = v["trap_normal"]
    cx, cw, secs = 14, 92, 8
    T = lambda t: cx + round(t * cw / secs)
    for row, (col, off) in enumerate(((MAG, 0.0), (YEL, 0.5))):
        base = 78 + row * 22
        d.rectangle((cx - 8, base - 7, cx - 5, base - 3), fill=col)
        d.line((cx, base, cx + cw, base), fill=CYAN_DD)
        t = off * period
        while t < secs:
            d.rectangle((T(t), base - 10, T(t) + 2, base), fill=col)
            t += period
    ax = 112
    d.line((cx, ax, cx + cw, ax), fill=DIM)
    for t in range(0, secs + 1, 2):
        d.line((T(t), ax, T(t), ax + 2), fill=DIM)   # seconds
        kit.text(img, T(t) - kit.text_w(str(t)) // 2, ax + 4, str(t), DIM)
    return img


def pic_trap_power(kit, v):
    s = Iso(s=20, size=(200, 140), origin=(80, 60))
    s.cube(1, 0, 0)
    s.cube(2, 0, 0)
    trap = ((70, 74, 84, 255), (60, 64, 74, 255), (52, 56, 66, 255))
    s.cube(1, 1, 0, faces=trap, line=(170, 180, 195, 255))
    s.draw_cubes()
    # working face west (hidden); round socket on the back (east face), a cable on the floor runs up to it
    sock = s.ring((1, 1, 0), "east", CYAN, r=0.3, width=2)
    s.cable((2, 0, 0), "up", ["west"])
    note(kit, s, sock, (20, -20), "1")
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    centred(img, s.img, (0, 0, PIC_W, 84))
    d = ImageDraw.Draw(img)
    # 2: top view, two traps aimed at one space: one from the west, one from the south
    c = 16
    x0, y0 = 36, 94
    for i in range(2):
        for j in range(2):
            d.rectangle((x0 + i * c, y0 + j * c, x0 + i * c + c - 1, y0 + j * c + c - 1), outline=CYAN_DD)
    trap_top = (60, 64, 74, 255)
    d.rectangle((x0, y0, x0 + c - 1, y0 + c - 1), fill=trap_top, outline=(170, 180, 195, 255))
    d.line((x0 + c - 1, y0 + 3, x0 + c - 1, y0 + c - 4), fill=WHITE)                  # its working face: east
    d.rectangle((x0 + c, y0 + c, x0 + 2 * c - 1, y0 + 2 * c - 1), fill=trap_top, outline=(170, 180, 195, 255))
    d.line((x0 + c + 3, y0 + c, x0 + 2 * c - 4, y0 + c), fill=WHITE)                  # its working face: north
    zombie = face_crop(kit, kit.van("entity/zombie/zombie"), 8, 8, scale=1).resize((12, 12), Image.NEAREST)
    img.alpha_composite(zombie, (x0 + c + 2, y0 + 2))
    arrow(d, x0 + c - 1, y0 + c // 2, x0 + c + 1, y0 + c // 2, col=WHITE, head=2)
    arrow(d, x0 + c + c // 2, y0 + c, x0 + c + c // 2, y0 + c - 2, col=WHITE, head=2)
    note(kit, ImageDrawProxy(img, d), (x0 + 2 * c - 3, y0 + c // 2), (22, 0), "2")
    return img


def spike_block(d, x, y, b, facing_right=True):
    d.rectangle((x, y, x + b, y + b), fill=(60, 64, 74, 255), outline=(170, 180, 195, 255))
    fx = x + b if facing_right else x
    d.line((fx, y + 3, fx, y + b - 3), fill=WHITE)
    d.ellipse((x + 2 if facing_right else x + b - 7, y + b // 2 - 3, x + 7 if facing_right else x + b - 2,
               y + b // 2 + 3), outline=CYAN)


def pic_spike_trap(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    b = 24
    hatch_rect(d, (4, 34, PIC_W - 4, 40))
    spike_block(d, 14, 10, b)
    zombie = face_crop(kit, kit.van("entity/zombie/zombie"), 8, 8, scale=2)
    img.alpha_composite(zombie, (14 + b + 6, 14))
    for k in range(3):                                     # spikes out into the cell in front
        yy = 14 + k * 8
        d.polygon([(14 + b, yy - 2), (14 + b, yy + 2), (14 + 2 * b - 2, yy)], fill=WHITE)
    callout(kit, img, d, 14 + 2 * b + 16, 18, "1")
    # 2: a crop in front pops off and drops
    hatch_rect(d, (4, 112, PIC_W - 4, 118))
    spike_block(d, 14, 88, b)
    img.alpha_composite(kit.icon(kit.van("blocks/wheat_stage_7"), 16), (14 + b + 6, 92))
    for k in range(3):
        yy = 92 + k * 8
        d.polygon([(14 + b, yy - 2), (14 + b, yy + 2), (14 + 2 * b - 2, yy)], fill=WHITE)
    img.alpha_composite(kit.icon(kit.van("items/wheat")), (14 + 2 * b + 8, 96))
    arrow(d, 14 + 2 * b + 4, 94, 14 + 2 * b + 10, 98, col=DIM, head=2)
    callout(kit, img, d, 14 + 2 * b + 34, 100, "2")
    return img


def flame(d, x, y, length, b):
    steps = max(1, length)
    for k in range(steps):
        f = k / steps
        h = int(b * (0.55 - 0.3 * f))
        col = (255, int(230 - 120 * f), int(120 - 100 * f), 255)
        d.rectangle((x + k, y + b // 2 - h // 2, x + k + 1, y + b // 2 + h // 2), fill=col)


def pic_flame_jet(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    b = 22
    reach = v["flame_reach"]
    hatch_rect(d, (4, 34, PIC_W - 4, 40))
    spike_block(d, 8, 12, b)
    flame(d, 8 + b, 12, reach * b, b)
    for k in range(reach + 1):                             # cell marks: the flame reaches `reach` blocks
        x = 8 + b + k * b
        d.line((x, 6, x, 10), fill=DIM)
    note(kit, ImageDrawProxy(img, d), (8 + b + reach * b // 2, 12 + b // 2 + 4), (0, 22), "1")
    # 2: water in front puts it out
    hatch_rect(d, (4, 112, PIC_W - 4, 118))
    spike_block(d, 8, 90, b)
    flame(d, 8 + b, 90, 6, b)
    for k in range(3):
        d.arc((8 + b + 8, 92 + k * 6, 8 + 2 * b + 8, 98 + k * 6), 200, 340, fill=WATER)
    d.rectangle((8 + b + 8, 90, 8 + 2 * b + 8, 90 + b), outline=WATER)
    callout(kit, img, d, 8 + 2 * b + 26, 101, "2")
    return img


def pic_neon_letters(kit, v):
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    hatch_rect(d, (12, 6, 111, 41))
    for i, ch in enumerate("sst"):
        img.alpha_composite(kit.icon(kit.own("items/neon/" + ch), 32), (14 + i * 32, 8))
    d.rectangle((3, 23, 11, 24), fill=CABLE)
    # recipe grid for S (braille dots 2-3-4): column 1 the prefix (empty), Crystal bottom left,
    # columns 2-3 the braille cell, Dust = raised dot, Glass Pane = flat
    dust, pane, crystal = kit.own("items/dust"), kit.van("blocks/glass_pane_top"), kit.own("items/crystal")
    grid = [None, pane, dust, None, dust, pane, crystal, dust, pane]
    gx, gy = 22, 52
    for i, p in enumerate(grid):
        slot(kit, img, d, gx + (i % 3) * 18, gy + (i // 3) * 18, p)
    arrow(d, gx + 58, gy + 27, gx + 66, gy + 27)
    slot(kit, img, d, gx + 70, gy + 18, kit.own("items/neon/s"))
    callout(kit, img, d, 10, gy + 27, "1")
    # 2: dye a letter
    slot(kit, img, d, 40, 116, kit.van("items/dye_powder_red"))
    arrow(d, 61, 125, 69, 125)
    red = tint(kit.icon(kit.own("items/neon/s"), 16), (255, 90, 80))
    slot(kit, img, d, 72, 116, red)
    callout(kit, img, d, 28, 125, "2")
    return img


def hopper_side(d, x, y, b, out="down"):
    """A hopper seen from the side in a b x b cell: bowl, funnel and its spout, down or to the right."""
    fill, line = (60, 64, 74, 255), (170, 180, 195, 255)
    q = b // 4
    d.rectangle((x + q, y + 2 * q, x + 3 * q, y + 3 * q), fill=fill, outline=line)
    d.rectangle((x, y, x + b - 1, y + 2 * q), fill=fill, outline=line)
    if out == "down":
        d.rectangle((x + 6 * b // 16, y + 3 * q, x + 10 * b // 16, y + b - 1), fill=fill, outline=line)
    else:
        d.rectangle((x + 3 * q, y + 2 * q + 2, x + b - 1, y + 3 * q - 1), fill=fill, outline=line)


def pic_sorter(kit, v):
    """Side view of one Sorter in a hopper line: chest below, cable at the socket, a hopper feeding its free side."""
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    b, x, y = 32, 41, 54
    for i in range(3):                                      # the line above runs on to the right
        hopper_side(d, 9 + i * b, y - b, b, out="right")
    for i, icon in enumerate(("items/diamond", "items/bread", "items/diamond")):
        img.alpha_composite(kit.icon(kit.van(icon)), (17 + i * b, 4))
    hopper_side(d, x - b, y, b, out="right")
    img.alpha_composite(kit.icon(kit.own("blocks/sorter_side_down_on"), b), (x, y))
    img.alpha_composite(kit.icon(kit.van("blocks/chest_front"), b), (x, y + b))
    img.alpha_composite(kit.icon(kit.van("items/diamond")), (x + 8, y + b + 13))
    # the socket on the right side with its cable
    d.rectangle((x + b, y + 11, x + b + 2, y + 20), fill=CYAN)
    d.rectangle((x + b + 3, y + 15, PIC_W - 8, y + 16), fill=CABLE)
    draw = ImageDrawProxy(img, d)
    note(kit, draw, (x + 6, y + 26), (-24, 20), "1")
    note(kit, draw, (x + 28, y - 3), (30, 4), "2")
    note(kit, draw, (x + 28, y + b + 3), (24, 10), "3")
    note(kit, draw, (x + b + 14, y + 16), (12, 14), "4")
    return img


def pic_launch_pad(kit, v):
    """A jump on the pad, and the four heights to scale over the pad faces that set them."""
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    img.alpha_composite(kit.icon(kit.own("blocks/launch_pad_side_0_on"), 32), (41, 26))
    figure(d, 57, 22)
    arrow(d, 72, 22, 72, 4, col=WHITE)
    note(kit, ImageDrawProxy(img, d), (42, 30), (-20, -10), "1")
    base, px = 117, 48 / v["launch_4"]
    for n in range(4):
        x = 8 + n * 28
        d.rectangle((x + 6, base - round(v["launch_{}".format(n + 1)] * px), x + 9, base - 1), fill=CYAN)
        img.alpha_composite(kit.icon(kit.own("blocks/launch_pad_top_{}_on".format(n))), (x, base + 2))
    callout(kit, img, d, 14, 90, "2")
    return img


def pic_landing_pad(kit, v):
    """Side view: a fall onto the rising ring, the socket in the bottom, no contact at the side. From above: pads in a pool."""
    img = Image.new("RGBA", (PIC_W, PIC_H), CLEAR)
    d = ImageDraw.Draw(img)
    x, y, b = 41, 36, 32
    figure(d, x + 16, y - 10)
    arrow(d, x + 30, y - 26, x + 30, y - 10, col=WHITE)
    for half, up in ((4, 3), (9, 6), (14, 9)):                                        # the ring on its way: up and wider
        d.rectangle((x + b // 2 - half, y - up, x + b // 2 + half - 1, y - up), fill=CYAN)
    img.alpha_composite(kit.icon(kit.own("blocks/landing_pad_side_on"), b), (x, y))
    d.rectangle((x + 11, y + b, x + 20, y + b + 2), fill=CYAN)                        # the socket and its cable
    d.rectangle((x + 15, y + b + 3, x + 16, y + b + 9), fill=CABLE)
    d.rectangle((x + 15, y + b + 9, PIC_W - 8, y + b + 10), fill=CABLE)
    note(kit, ImageDrawProxy(img, d), (x + 12, y + b + 2), (-20, 8), "2")
    d.rectangle((6, y + 15, x - 8, y + 16), fill=OFF)                                 # a cable at the side stays dark
    cross(d, x - 5, y + 16, 3, YEL)
    for i, pad in enumerate(("landing_pad_top_on", "launch_pad_top_1_on", "landing_pad_top_on")):
        img.alpha_composite(kit.icon(kit.own("blocks/" + pad), b), (9 + i * b, 104))
    note(kit, ImageDrawProxy(img, d), (9 + b, 113), (0, -18), "1")
    return img


PICTURES = {
    "ore": pic_ore, "refining": pic_refining, "unlocks": pic_unlocks, "cables": pic_cables, "corners": pic_corners,
    "crossings": pic_crossings, "conduit": pic_conduit, "elbow": pic_elbow, "carries": pic_carries,
    "signal": pic_signal, "generator": pic_generator, "credit": pic_credit, "redstone_in": pic_redstone_in,
    "generator_redstone": pic_generator_redstone, "redstone_out": pic_redstone_out, "dark": pic_dark,
    "lamp": pic_lamp, "force_field": pic_force_field, "pedestal": pic_pedestal,
    "pedestal_settings": pic_pedestal_settings, "trap_timing": pic_trap_timing, "trap_power": pic_trap_power,
    "spike_trap": pic_spike_trap, "flame_jet": pic_flame_jet, "neon_letters": pic_neon_letters,
    "sorter": pic_sorter, "launch_pad": pic_launch_pad, "landing_pad": pic_landing_pad,
}
