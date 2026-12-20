"""Generate the Starstone Field Manual: its art, the styled form layout and the script's sheet table.

    python -B tools/make_manual.py            (from the mod folder; regen checks it)

Writes
- starstone_rp/textures/tel/starstone/manual/*.png   chrome (casing, sheet, tabs, buttons) and one picture per sheet
- starstone_rp/textures/tel/starstone/items/field_manual.png
- starstone_rp/ui/server_form.json                    the PDA layout (guide-books.md route "form + JSON UI")
- starstone_bp/scripts/manualSheets.js                sheet table, numbers read from the pack files
Inputs: tools/manual_spec.py (sheets), tools/manual_art.py (drawings), pack files (VALUES), vanilla reference textures.
Design and the page model: docs/MANUAL.md.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
MOD = HERE.parent
WS = MOD.parents[1]
sys.path.insert(0, str(HERE))
import manual_art as art  # noqa: E402
import manual_spec as spec  # noqa: E402

TEX = "textures/tel/starstone/manual/"
FAMILY = "§t§n§d"   # shared by all our mods' styled forms: one identical "hide the vanilla form" binding
MARKER = "§s§s§m"   # this layout; then one code per variant (optional packs present), then a reset
VARIANT_CODE = ["§0", "§1", "§2", "§3"]
SLOT_ENTRIES = 6    # per page: header, notes, counter, picture, rail mark (+ home mark), close (shared with manual.js)
TABS = len(spec.CHAPTERS)
SCREEN = (36, 12)   # sheet origin inside the 312 x 212 casing
NOTES_X = 118       # notes panel left edge in the sheet (picture area 3..116)
NINESLICE = {"scroll_rail": 1, "scroll_handle": 1}
TEXT = [0.91, 0.96, 1.0]
TEXT_DIM = [0.59, 0.75, 0.84]
COLL = {"binding_type": "collection", "binding_collection_name": "form_buttons"}


# ------------------------------------------------------------------ values from the pack

def _json(path):
    return json.loads((MOD / path).read_text(encoding="utf-8"))


def _max_light(path):
    return max(int(n) for n in re.findall(r'"minecraft:light_emission":\s*(\d+)', (MOD / path).read_text(encoding="utf-8")))


def _js_const(path, name):
    m = re.search(r"export const {} = ([^;]+);".format(name), (MOD / path).read_text(encoding="utf-8"))
    return json.loads(m.group(1))


def read_values(mod=MOD):
    under = _json("starstone_bp/feature_rules/ore_underground.json")["minecraft:feature_rules"]["distribution"]["y"]
    deep = _json("starstone_bp/feature_rules/ore_deep.json")["minecraft:feature_rules"]["distribution"]["y"]
    periods = _js_const("starstone_bp/scripts/timedDevices.js", "PERIODS")   # quick, normal, slow (ticks)
    seconds = [p / 20 for p in periods]
    fmt = lambda s: int(s) if s == int(s) else s
    return {
        "ore_max_y": under["extent"][1], "ore_min_y": under["extent"][0], "ore_deep_y": deep["extent"][1],
        "lamp_light": _max_light("starstone_bp/blocks/lamp.json"),
        "force_field_light": _max_light("starstone_bp/blocks/hardlight_panel.json"),
        "pedestal_light": _max_light("starstone_bp/blocks/hologram_pedestal.json"),
        "trap_quick": fmt(seconds[0]), "trap_normal": fmt(seconds[1]), "trap_slow": fmt(seconds[2]),
        "spike_damage": _js_const("starstone_bp/scripts/timedDevices.js", "SPIKE_DAMAGE"),
        "flame_damage": _js_const("starstone_bp/scripts/timedDevices.js", "FLAME_DAMAGE"),
        "flame_fire": _js_const("starstone_bp/scripts/timedDevices.js", "FLAME_FIRE_SECONDS"),
        "flame_reach": _js_const("starstone_bp/scripts/timedDevices.js", "FLAME_REACH"),
        "sorter_slots": _json("starstone_bp/blocks/sorter.json")["minecraft:block"]["components"][
            "minecraft:block_entity"]["container"]["slot_count"],
        **{"launch_{}".format(i + 1): blocks for i, blocks in enumerate(
            _js_const("starstone_bp/scripts/launchPad.js", "HEIGHTS"))},
    }


# The notes name light in words, not levels (exact numbers are on the wiki). The word each text uses, checked against
# the pack so a changed level cannot leave a wrong word behind.
LIGHT_BANDS = {"bright": range(12, 16), "moderate": range(8, 12), "faint": range(1, 8)}
LIGHT_WORDS = {"lamp_light": "bright", "force_field_light": "faint", "pedestal_light": "faint"}


def check_light_words(values):
    for key, word in LIGHT_WORDS.items():
        assert values[key] in LIGHT_BANDS[word], \
            "{} is now {}: the notes call it {}; reword them (docs/MANUAL.md)".format(key, values[key], word)


# ------------------------------------------------------------------ chrome art

def _bevel(d, box, light, dark):
    x0, y0, x1, y1 = box
    d.line((x0, y0, x1, y0), fill=light)
    d.line((x0, y0, x0, y1), fill=light)
    d.line((x0, y1, x1, y1), fill=dark)
    d.line((x1, y0, x1, y1), fill=dark)


def chrome(kit):
    out = {}
    # casing: graphite slate, rail and footer recesses, screws, the crystal power light, brand
    c = Image.new("RGBA", (312, 212), art.CLEAR)
    d = ImageDraw.Draw(c)
    d.rounded_rectangle((0, 0, 311, 211), 7, fill=art.CASE, outline=art.CASE_OUT)
    d.rounded_rectangle((2, 2, 309, 209), 6, outline=art.CASE_L)
    d.line((5, 207, 306, 207), fill=art.CASE_D)
    for sx, sy in ((7, 6), (304, 6), (7, 205), (304, 205)):
        d.ellipse((sx - 2, sy - 2, sx + 2, sy + 2), fill=art.CASE_D, outline=art.CASE_OUT)
        d.point((sx, sy), fill=art.CASE_L)
    d.rectangle((7, 12, 32, 12 + 4 * 26 + 1), fill=art.CASE_D)
    _bevel(d, (7, 12, 32, 12 + 4 * 26 + 1), art.CASE_OUT, art.CASE_L)
    d.rectangle((34, 183, 301, 206), fill=art.CASE_D)
    _bevel(d, (34, 183, 301, 206), art.CASE_OUT, art.CASE_L)
    _bevel(d, (SCREEN[0] - 1, SCREEN[1] - 1, SCREEN[0] + 264, SCREEN[1] + 166), art.CASE_OUT, art.CASE_L)
    cx = 168   # crystal light and brand sit between the casing rim (y 0-2) and the screen bevel (y 11)
    d.polygon([(cx, 4), (cx + 3, 7), (cx, 10), (cx - 3, 7)], fill=art.CYAN, outline=art.CASE_OUT)
    d.point((cx - 1, 6), fill=art.WHITE)
    kit.text(c, 300 - kit.text_w("STARSTONE"), 4, "STARSTONE", art.DIM)
    out["casing"] = c

    # sheet: dark grid, border, header strip, notes panel
    s = Image.new("RGBA", (264, 166), art.SHEET)
    d = ImageDraw.Draw(s)
    for gx in range(0, 264, 8):
        d.line((gx, 0, gx, 166), fill=art.GRID_MAJ if gx % 32 == 0 else art.GRID_MIN)
    for gy in range(0, 166, 8):
        d.line((0, gy, 264, gy), fill=art.GRID_MAJ if gy % 32 == 0 else art.GRID_MIN)
    d.rectangle((0, 0, 263, 165), outline=art.BORDER)
    d.rectangle((0, 0, 263, 16), fill=art.NOTE, outline=art.BORDER)
    d.rectangle((NOTES_X, 19, 261, 162), fill=art.NOTE, outline=art.CYAN_D)
    out["sheet"] = s

    for name, fill, line in (("tab", art.CASE_D, art.CASE_OUT), ("tab_hover", art.CASE_L, art.CYAN_D)):
        t = Image.new("RGBA", (22, 22), fill)
        d = ImageDraw.Draw(t)
        d.rectangle((0, 0, 21, 21), outline=line)
        _bevel(d, (1, 1, 20, 20), art.CASE_L, art.CASE_OUT)
        out[name] = t
    for k in range(TABS):
        r = Image.new("RGBA", (26, 4 * 26), art.CLEAR)
        d = ImageDraw.Draw(r)
        y = 1 + k * 26
        d.rectangle((1, y, 24, y + 23), outline=art.CYAN)
        d.rectangle((24, y + 4, 25, y + 19), fill=art.CYAN)
        out["rail_{}".format(k + 1)] = r
    for name, fill, line in (("nav", art.CASE, art.CASE_OUT), ("nav_hover", art.CASE_L, art.CYAN_D)):
        b = Image.new("RGBA", (84, 20), fill)
        d = ImageDraw.Draw(b)
        d.rectangle((0, 0, 83, 19), outline=line)
        _bevel(d, (1, 1, 82, 18), art.CASE_L, art.CASE_OUT)
        out[name] = b
    for name, col in (("close", art.DIM), ("close_hover", art.WHITE)):
        x = Image.new("RGBA", (12, 12), art.CLEAR)
        d = ImageDraw.Draw(x)
        d.rectangle((0, 0, 11, 11), fill=art.NOTE, outline=art.CYAN_D if col == art.DIM else art.CYAN)
        d.line((3, 3, 8, 8), fill=col)
        d.line((3, 8, 8, 3), fill=col)
        out[name] = x
    # scroll parts stretch over the notes' height: nine-slice files beside them (NINESLICE)
    rail = Image.new("RGBA", (3, 8), art.CLEAR)
    ImageDraw.Draw(rail).line((1, 0, 1, 7), fill=art.CYAN_DD)
    handle = Image.new("RGBA", (3, 8), art.CYAN_D)
    d = ImageDraw.Draw(handle)
    d.line((0, 0, 2, 0), fill=art.CYAN)
    d.line((0, 7, 2, 7), fill=art.CYAN)
    out["scroll_rail"], out["scroll_handle"] = rail, handle
    # the notes fade out at the bottom edge: a hint that more text follows below
    fade = Image.new("RGBA", (134, 7), art.CLEAR)
    for y in range(7):
        ImageDraw.Draw(fade).line((0, y, 133, y), fill=art.NOTE[:3] + (round(255 * (y + 1) / 7),))
    out["notes_fade"] = fade
    return out


def item_icon():
    """A slim data slate: graphite frame, cyan drawing on a dark screen, a crystal light on top."""
    im = Image.new("RGBA", (16, 16), art.CLEAR)
    d = ImageDraw.Draw(im)
    d.rectangle((2, 1, 13, 15), fill=art.CASE, outline=art.CASE_OUT)
    d.line((3, 2, 12, 2), fill=art.CASE_L)
    d.rectangle((4, 4, 11, 12), fill=art.SHEET)
    d.line((5, 10, 7, 10), fill=art.CYAN)
    d.line((7, 10, 7, 6), fill=art.CYAN)
    d.line((7, 6, 10, 6), fill=art.CYAN)
    d.point((5, 10), fill=art.WHITE)
    d.point((10, 6), fill=art.WHITE)
    d.line((9, 9, 10, 9), fill=art.CYAN_D)
    d.line((9, 11, 10, 11), fill=art.CYAN_D)
    d.point((7, 1), fill=art.CYAN)
    d.point((8, 1), fill=art.CYAN)
    d.point((8, 14), fill=art.CASE_L)
    return im


# ------------------------------------------------------------------ the form layout (JSON UI)

NOTE_LINES = 13          # lines the notes panel shows without scrolling
NOTES_PAD = (1, 5)       # above and below the text
assert sum(NOTES_PAD) + NOTE_LINES * 10 < 138, "a page of NOTE_LINES would scroll (138 = panel 142 - 4)"


def holder(name, size, offset, children, layer=4):
    """A stack panel naming the collection: its direct children may carry collection_index (vanilla pattern)."""
    return {name: {"type": "stack_panel", "orientation": "vertical", "size": size, "anchor_from": "top_left",
                   "anchor_to": "top_left", "offset": offset, "layer": layer, "collection_name": "form_buttons",
                   "controls": children}}


def text_binding():
    return {"binding_name": "#form_button_text", **COLL}


def image_bindings():
    return [{"binding_name": "#form_button_texture", "binding_name_override": "#texture", **COLL},
            {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system",
             **COLL},
            {"binding_type": "view", "source_property_name": "(not ((#texture = '') or (#texture = 'loading')))",
             "target_property_name": "#visible"}]


def form_button(name, index, size, visuals, icon=None):
    """A real form button (its press closes the form and reports this element to the script)."""
    def face(tex):
        controls = [{"icon": {"type": "image", "texture": icon, "size": [16, 16], "layer": 1}}] if icon else []
        return {"type": "image", "texture": TEX + tex, "controls": controls}
    return {name + "@common.button": {
        "collection_index": index, "size": size, "layer": 5,
        "$pressed_button_name": "button.form_button_click",
        "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
        "controls": [{"default": face(visuals[0])}, {"hover": face(visuals[1])}, {"pressed": face(visuals[1])}]}}


def close_button(index):
    button = form_button("close", index, [12, 12], ("close", "close_hover"))
    body = button["close@common.button"]
    # Esc presses this page's Close, so the sheet is saved however the manual is closed [in game].
    body["button_mappings"] = [
        {"from_button_id": "button.menu_select", "to_button_id": "button.form_button_click", "mapping_type": "pressed"},
        {"from_button_id": "button.menu_ok", "to_button_id": "button.form_button_click", "mapping_type": "focused"},
        {"from_button_id": "button.menu_cancel", "to_button_id": "button.form_button_click", "mapping_type": "global"}]
    return button


NAV_VISUALS = {"unchecked": "sst_manual_nav_off", "checked": "sst_manual_nav_off",
               "unchecked_hover": "sst_manual_nav_hover", "checked_hover": "sst_manual_nav_hover",
               "unchecked_locked": "sst_manual_nav_off", "checked_locked": "sst_manual_nav_off",
               "unchecked_locked_hover": "sst_manual_nav_off", "checked_locked_hover": "sst_manual_nav_off"}
TAB_VISUALS = {k: v.replace("nav", "tab") for k, v in NAV_VISUALS.items()}
HOME_VISUALS = {k: "sst_manual_empty" for k in NAV_VISUALS}
COPY_VISUALS = {k: "sst_manual_nav_hover" if v.endswith("hover") else "sst_manual_empty"
                for k, v in NAV_VISUALS.items()}   # invisible until hovered


def toggle(group, view_name, index, visuals, size, offset, extra=None, default=None, share_hover=False):
    """UI-only radio toggle of a variant's page group: selecting it shows page `index`. The home toggle has its own
    index (one past the last page), so selecting it never checks a page toggle."""
    states = {"$" + k + "_control": "server_form." + v for k, v in visuals.items()}
    if share_hover:     # the controls under this one are hovered too (turn_stack)
        states["consume_hover_events"] = False
    return {"type": "panel", "size": size, "anchor_from": "top_left", "anchor_to": "top_left", "offset": offset,
            "layer": 5, "controls": [{view_name + "@common.toggle": {
                "size": ["100%", "100%"], "$toggle_name": group, "$radio_toggle_group": True,
                "$toggle_group_forced_index": index, "$toggle_group_default_selected": default[0],
                "$toggle_default_state": index == default[0], **states, **(extra or {})}}]}


def variants():
    """One layout per combination of optional packs (spec.OPTIONAL_PACKS): (mask, its sheets in reading order).
    The script picks the variant from the packs it finds, so a missing pack's sheets are not in the book at all."""
    packs = list(spec.OPTIONAL_PACKS)
    out = []
    for mask in range(1 << len(packs)):
        have = {p for b, p in enumerate(packs) if mask >> b & 1}
        out.append((mask, [s for s in spec.SHEETS if s.get("requires") in (None, *have)]))
    return out


def chapter_first(sheets):
    first = {}
    for n, sheet in enumerate(sheets):
        first.setdefault(sheet["chapter"], n)
    return [first[c] for c in range(1, TABS + 1)]


def nav(v, prefix, i, n):
    """The Back and Next toggles of sheet i. Names are unique per place (a page, or the opening page's copy).
    Starting focus draws the hover look, so at open it goes to the invisible home toggle (precedence 1), not to the
    opening page's Next (0); after a page turn the sheet's Next (2) takes it, so a controller can keep pressing."""
    group, name = "sst_manual_page_{}".format(v), "sst_manual_{}_{}".format(v, prefix)
    return [
        {"back": toggle(group, name + "back_{}".format(i), (i - 1) % n, NAV_VISUALS, [84, 20], [36, 185],
                        {"$nav_text": "tel_starstone.manual.nav.back"}, (n,), share_hover=True)},
        {"next": toggle(group, name + "next_{}".format(i), (i + 1) % n, NAV_VISUALS, [84, 20], [216, 185],
                        {"$nav_text": "tel_starstone.manual.nav.next", "$default_focus_precedence": 0 if prefix else 2}, (n,),
                        share_hover=True)}]


def any_selected(names):
    """Visible while any of these toggles is selected (the game tracks the selection per toggle, not per index)."""
    binds = [{"binding_type": "view", "source_control_name": src, "source_property_name": "#toggle_state",
              "target_property_name": "#sst_s{}".format(j)} for j, src in enumerate(names)]
    binds.append({"binding_type": "view", "target_property_name": "#visible", "source_property_name":
                  "({})".format(" or ".join("#sst_s{}".format(j) for j in range(len(names))))})
    return binds


def page_panel(name, base, sources, nav_controls):
    """One sheet drawn from the six form entries starting at `base`."""
    sx, sy = SCREEN
    return {name: {
        "type": "panel", "size": ["100%", "100%"], "bindings": any_selected(sources),
        "controls": [
            holder("header", [240, 10], [sx + 5, sy + 4], [{"label": {
                "type": "label", "collection_index": base, "size": ["100%", 10], "color": TEXT, "shadow": True,
                "text": "#form_button_text", "bindings": [text_binding()]}}]),
            holder("notes_holder", [142, 142], [sx + NOTES_X + 1, sy + 20], [{"notes@server_form.sst_manual_notes": {
                "collection_index": base + 1, "size": [142, 142], "$body_index": base + 1}}]),
            holder("counter", [92, 10], [sx + 86, 191], [{"label": {
                "type": "label", "collection_index": base + 2, "size": ["100%", 10], "color": TEXT_DIM,
                "text_alignment": "center", "text": "#form_button_text", "bindings": [text_binding()]}}]),
            holder("picture", [art.PIC_W, art.PIC_H], [sx + 3, sy + 21], [{"image": {
                "type": "image", "collection_index": base + 3, "size": [art.PIC_W, art.PIC_H],
                "bindings": image_bindings()}}]),
            holder("rail", [26, 4 * 26], [7, 12], [{"image": {
                "type": "image", "collection_index": base + 4, "size": [26, 4 * 26], "bindings": image_bindings()}}],
                layer=6),
            holder("close_holder", [12, 12], [sx + 250, sy + 2], [close_button(base + 5)]),
            *nav_controls,
        ]}}


def page_sources(v, i, sheets):
    """The toggles that lead to sheet i: its neighbours' Back and Next, their copies on the opening page and in the
    hover stacks, and its chapter's tab."""
    n = len(sheets)
    name = "sst_manual_{}_".format(v)
    sources = [name + p + t for p in ("", "open_")
               for t in ("next_{}".format((i - 1) % n), "back_{}".format((i + 1) % n))]
    sources += [name + "nextcopy_{}".format((i - 1) % n), name + "backcopy_{}".format((i + 1) % n)]
    return sources + [name + "tab_{}".format(k) for k, f in enumerate(chapter_first(sheets)) if f == i]


def page(v, i, sheets):
    return page_panel("page_{}".format(i), i * SLOT_ENTRIES, page_sources(v, i, sheets), nav(v, "", i, len(sheets)))


def turn_stack(v, sheets, part):
    """Lets the reader click Next (part "next") or Back ("back") again without moving the mouse. The game finds the
    hovered control only when the pointer moves, so a button that appears under a resting pointer does not react. Here a
    copy of every sheet's button lies over the real one, all hovered at once (share_hover). Panels are nested, the copy
    of the first sheet passed innermost and on top; the panel with sheet i's copy hides on the sheet that copy leads
    to, and everything inside with it, so on sheet p the top copy is p's and the copies of the sheets still ahead lie
    under it. The copies draw only their hover look and take no controller focus."""
    n = len(sheets)
    step, x = (1, 216) if part == "next" else (-1, 36)
    inner = None
    for i in range(n)[::step]:
        controls = [{"copy": toggle("sst_manual_page_{}".format(v), "sst_manual_{}_{}copy_{}".format(v, part, i),
                                    (i + step) % n, COPY_VISUALS, [84, 20], [x, 185],
                                    {"$nav_text": "tel_starstone.manual.nav." + part, "$toggle_focus_enabled": False},
                                    (n,), share_hover=True)}]
        if inner:
            controls.append(inner)
        panel = {"type": "panel", "size": ["100%", "100%"], "layer": 1, "controls": controls}
        if 0 <= i + step < n:
            binds = any_selected(page_sources(v, i + step, sheets))
            binds[-1]["source_property_name"] = "(not {})".format(binds[-1]["source_property_name"])
            panel["bindings"] = binds
        inner = {"copy_{}".format(i): panel}
    return {part + "_stack": {"type": "panel", "size": ["100%", "100%"], "layer": 10, "controls": [inner]}}


def opening_page(v, sheets):
    """The page shown when the form opens: the script appends a copy of the saved sheet's entries after the last
    sheet. Its neighbours depend on which sheet that is, so it holds every sheet's Back/Next pair and shows the pair
    whose sheet carries HOME_MARK (the text of its rail entry; each pair is a direct child of the collection stack)."""
    n = len(sheets)
    pairs = [{"nav_{}".format(i): {
        "type": "panel", "size": [312, 0], "collection_index": i * SLOT_ENTRIES + 4,
        "bindings": [{"binding_name": "#form_button_text", "binding_name_override": "#sst_mark", **COLL},
                     {"binding_type": "view", "source_property_name": "(not (#sst_mark = ''))",
                      "target_property_name": "#visible"}],
        "controls": nav(v, "open_", i, n)}} for i in range(n)]
    return page_panel("opening", n * SLOT_ENTRIES, ["sst_manual_{}_home".format(v)],
                      [holder("open_nav", [312, 212], [0, 0], pairs, layer=80)])   # over the hover stacks


def variant_panel(v, sheets):
    n = len(sheets)
    group, name, home = "sst_manual_page_{}".format(v), "sst_manual_{}_".format(v), (n,)
    tabs = []
    for k, (chapter, first) in enumerate(zip(spec.CHAPTERS, chapter_first(sheets))):
        tabs.append({"tab_{}".format(k): toggle(group, name + "tab_{}".format(k), first, TAB_VISUALS, [22, 22],
                                                [0, 0], {"$tab_icon": chapter["icon"]}, home)})
        tabs.append({"gap_{}".format(k): {"type": "panel", "size": [22, 4]}})
    marker = MARKER + VARIANT_CODE[v]
    return {"variant_{}".format(v): {
        "type": "panel", "size": [312, 212], "layer": 3,
        "bindings": [{"binding_name": "#title_text"},
                     {"binding_type": "view", "source_property_name": "(not ((#title_text - '{}') = #title_text))"
                      .format(marker), "target_property_name": "#visible"}],
        "controls": [
            {"tabs": {"type": "stack_panel", "orientation": "vertical", "size": [22, 4 * 26], "anchor_from": "top_left",
                      "anchor_to": "top_left", "offset": [9, 14], "layer": 5, "controls": tabs}},
            {"home": toggle(group, name + "home", n, HOME_VISUALS, [1, 1], [0, 0],
                            {"$default_focus_precedence": 1}, home)},
            {"pages": {"type": "panel", "size": ["100%", "100%"],
                       "controls": [*[page(v, i, sheets) for i in range(n)], opening_page(v, sheets)]}},
            turn_stack(v, sheets, "next"),
            turn_stack(v, sheets, "back"),
        ]}}


def build_ui():
    return {
        "namespace": "server_form",
        "long_form": {"modifications": [{"array_name": "bindings", "operation": "insert_back", "value": [
            {"binding_name": "#title_text"},
            {"binding_type": "view", "source_property_name": "((#title_text - '{}') = #title_text)".format(FAMILY),
             "target_property_name": "#visible"}]}]},
        "main_screen_content": {"modifications": [{"array_name": "controls", "operation": "insert_back", "value": [
            {"sst_manual_factory": {"type": "panel", "factory": {
                "name": "server_form_factory", "control_ids": {"long_form": "@server_form.sst_manual_form"}}}}]}]},
        "sst_manual_form": {
            "type": "panel", "size": [312, 212], "layer": 4,
            "bindings": [{"binding_name": "#title_text"},
                         {"binding_type": "view",
                          "source_property_name": "(not ((#title_text - '{}') = #title_text))".format(MARKER),
                          "target_property_name": "#visible"}],
            "controls": [
                {"casing": {"type": "image", "texture": TEX + "casing", "size": [312, 212], "layer": 1}},
                {"sheet": {"type": "image", "texture": TEX + "sheet", "size": [264, 166], "layer": 2,
                           "anchor_from": "top_left", "anchor_to": "top_left", "offset": list(SCREEN)}},
                *[variant_panel(v, sheets) for v, sheets in variants()],
            ]},
        "sst_manual_empty": {"type": "panel", "size": [0, 0]},
        **{name: {"type": "image", "texture": TEX + tex, "controls": [
            {"label": {"type": "label", "text": "$nav_text", "color": TEXT, "shadow": True, "layer": 1}}]}
           for name, tex in (("sst_manual_nav_off", "nav"), ("sst_manual_nav_hover", "nav_hover"))},
        **{name: {"type": "image", "texture": TEX + tex, "controls": [
            {"icon": {"type": "image", "texture": "$tab_icon", "size": [16, 16], "layer": 1}}]}
           for name, tex in (("sst_manual_tab_off", "tab"), ("sst_manual_tab_hover", "tab_hover"))},
        "sst_manual_notes": {"type": "panel", "controls": [
            {"scroll@server_form.sst_manual_scroll": {"size": ["100% - 4px", "100% - 4px"]}},
            {"fade": {"type": "image", "texture": TEX + "notes_fade", "size": [134, 7], "layer": 20,
                      "anchor_from": "bottom_left", "anchor_to": "bottom_left", "offset": [0, -2]}}]},
        "sst_manual_scroll_rail": {"type": "image", "texture": TEX + "scroll_rail", "size": [3, "100%"], "layer": 3},
        "sst_manual_scroll_handle": {"type": "image", "texture": TEX + "scroll_handle", "size": [3, "100%"],
                                     "layer": 4},
        "sst_manual_scroll@common.scrolling_panel": {
            "$show_background": False, "$scrolling_content": "server_form.sst_manual_body",
            "$scroll_size": [3, "100%"], "$scrolling_pane_size": ["100% - 2px", "100%"],
            "$scrolling_pane_offset": [0, 0], "$scroll_bar_right_padding_size": [0, 0],
            "$scroll_track_image_control": "server_form.sst_manual_scroll_rail",
            "$scroll_box_mouse_image_control": "server_form.sst_manual_scroll_handle",
            "$scroll_box_touch_image_control": "server_form.sst_manual_scroll_handle",
            "$allow_scroll_even_when_content_fits": False},
        "sst_manual_body": {
            "type": "stack_panel", "orientation": "vertical", "size": ["100% - 4px", "100%c"],
            "anchor_from": "top_left", "anchor_to": "top_left", "collection_name": "form_buttons",
            "controls": [
                {"top_padding": {"type": "panel", "size": ["100%", NOTES_PAD[0]]}},
                {"body_label": {"type": "label", "collection_index": "$body_index", "size": ["100% - 4px", "default"],
                                "offset": [3, 0], "color": TEXT, "shadow": True, "text": "#form_button_text",
                                "bindings": [text_binding()]}},
                {"bottom_padding": {"type": "panel", "size": ["100%", NOTES_PAD[1]]}}]},   # clears the fade
    }


# ------------------------------------------------------------------ the script's sheet table

def sheets_js(values):
    rows = []
    for sheet in spec.SHEETS:
        paras = []
        for i, p in enumerate(sheet["paras"], 1):
            if p["lines"]:
                lines = [{"body": spec.key(sheet["id"], "p{}_{}".format(i, n)), "args": [str(values[a]) for a in args]}
                         for n, args in enumerate(p["lines"], 1)]
            else:
                lines = [{"body": spec.key(sheet["id"], "p{}".format(i)), "args": [str(values[a]) for a in p["args"]]}]
            paras.append({"label": p["label"], "head": spec.key(sheet["id"], "h{}".format(i)) if p["head"] else None,
                          "lines": lines})
        rows.append({"id": sheet["id"], "chapter": sheet["chapter"], "requires": sheet.get("requires"),
                     "chapterTitle": spec.CHAPTERS[sheet["chapter"] - 1]["title"],
                     "title": spec.key(sheet["id"], "title"), "picture": TEX + "pic_" + sheet["id"],
                     "rail": TEX + "rail_{}".format(sheet["chapter"]), "paras": paras})
    head = ("// Generated by tools/make_manual.py from tools/manual_spec.py and the pack files: do not edit.\n"
            "// The Field Manual's sheets in reading order; numbers in args come from the pack (docs/MANUAL.md).\n")
    body = "export const SHEETS = {};\n".format(json.dumps(rows, indent=2, ensure_ascii=False))
    body += "// Optional pack -> a block type that exists only with it; bit b of the layout variant = pack b present.\n"
    body += "export const OPTIONAL_PACKS = {};\n".format(json.dumps(spec.OPTIONAL_PACKS))
    body += "export const SLOT_ENTRIES = {};\n".format(SLOT_ENTRIES)
    return head + body


# ------------------------------------------------------------------ main

def write_png(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


def write_text(text, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def main():
    kit = art.Kit(MOD, WS)
    values = read_values()
    check_light_words(values)
    tex_dir = MOD / "starstone_rp" / TEX
    for name, img in chrome(kit).items():
        write_png(img, tex_dir / (name + ".png"))
        if name in NINESLICE:
            write_text(json.dumps({"nineslice_size": NINESLICE[name], "base_size": list(img.size)}) + "\n",
                       tex_dir / (name + ".json"))
    missing = [s["id"] for s in spec.SHEETS if s["id"] not in art.PICTURES]
    assert not missing, missing
    for sheet in spec.SHEETS:
        pic = art.PICTURES[sheet["id"]](kit, values)
        art.check_picture(pic, sheet["id"])
        write_png(pic, tex_dir / ("pic_" + sheet["id"] + ".png"))
    write_png(item_icon(), MOD / "starstone_rp/textures/tel/starstone/items/field_manual.png")
    ui = build_ui()
    # compact: indenting the nested Next copies would triple the file
    write_text(json.dumps(ui, separators=(",", ":"), ensure_ascii=False) + "\n", MOD / "starstone_rp/ui/server_form.json")
    write_text(sheets_js(values), MOD / "starstone_bp/scripts/manualSheets.js")
    print("manual: {} sheets".format(len(spec.SHEETS)))


if __name__ == "__main__":
    main()
