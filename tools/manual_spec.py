"""The Starstone Field Manual's sheet table: the one list that make_manual.py turns into the UI, the art list and
scripts/manualSheets.js. Texts live in localization/catalog.json (keys below); design in docs/MANUAL.md.

A sheet: id, chapter (1-4), optional "requires" (an OPTIONAL_PACKS name), paragraphs. A paragraph shows an optional callout label
(matching the numbers in the sheet's picture), an optional cyan heading and a body; keys are
tel_starstone.manual.<id>.title, .<id>.h<i>, .<id>.p<i> (i counts paragraphs from 1). args names values read from the
pack files (VALUES in make_manual.py), filled into the body's %s in order, so numbers never drift from the game.
"""

CHAPTERS = [
    {"id": "materials", "icon": "textures/tel/starstone/items/dust"},
    {"id": "wiring", "icon": "textures/tel/starstone/items/cable"},
    {"id": "power", "icon": "textures/tel/starstone/blocks/generator"},
    {"id": "devices", "icon": "textures/tel/starstone/items/lamp"},
]
for _c in CHAPTERS:   # the chapter's name, shown in the sheet heading
    _c["title"] = "tel_starstone.manual.chapter." + _c["id"]


def P(label=None, head=True, body=True, args=(), lines=None):
    """lines: one args list per line; the body is then keys p<i>_1.. shown one per line (a list that must not run on)."""
    return {"label": label, "head": head, "body": body, "args": list(args), "lines": lines}


SHEETS = [
    {"id": "ore", "chapter": 1, "paras": [P("1", args=["ore_max_y", "ore_min_y"]), P("2", args=["ore_deep_y"]), P()]},
    {"id": "refining", "chapter": 1, "paras": [P("1"), P("2"), P("3")]},
    {"id": "unlocks", "chapter": 1, "paras": [P(head=False), P("1"), P("2"), P("3")]},
    {"id": "cables", "chapter": 2, "paras": [P(), P("1"), P("2")]},
    {"id": "corners", "chapter": 2, "paras": [P("1"), P("2")]},
    {"id": "crossings", "chapter": 2, "paras": [P("1")]},
    {"id": "conduit", "chapter": 2, "paras": [P("1"), P("2"), P()]},
    {"id": "elbow", "chapter": 2, "paras": [P("1"), P("2")]},
    {"id": "carries", "chapter": 2, "paras": [P(head=False), P("1"), P("2"), P("3"), P("4")]},
    {"id": "signal", "chapter": 2, "paras": [P("1"), P("2"), P("3"), P()]},
    {"id": "generator", "chapter": 3, "paras": [P(head=False), P("1"), P("2"), P()]},
    {"id": "credit", "chapter": 3, "paras": [P("1"), P("2")]},
    {"id": "redstone_in", "chapter": 3, "paras": [P("1"), P()]},
    {"id": "generator_redstone", "chapter": 3, "paras": [P(head=False), P("1"), P("2"), P(head=False)]},
    {"id": "redstone_out", "chapter": 3, "paras": [P("1"), P("2")]},
    {"id": "dark", "chapter": 3, "paras": [P("1"), P("2"), P("3"), P()]},
    {"id": "lamp", "chapter": 4, "paras": [P(head=False), P("1")]},
    {"id": "force_field", "chapter": 4, "paras": [P("1"), P("2"), P("3"), P()]},
    {"id": "pedestal", "chapter": 4, "paras": [P(head=False), P("1"), P("2"), P()]},
    {"id": "pedestal_settings", "chapter": 4, "paras": [P(head=False), P("1"), P("2")]},
    {"id": "trap_timing", "chapter": 4,
     "paras": [P(head=False), P("1-3", lines=[["trap_slow"], ["trap_normal"], ["trap_quick"]]), P()]},
    {"id": "trap_power", "chapter": 4, "paras": [P("1"), P(), P("2")]},
    {"id": "spike_trap", "chapter": 4, "paras": [P("1", args=["spike_damage"]), P("2")]},
    {"id": "flame_jet", "chapter": 4,
     "paras": [P("1", args=["flame_reach", "flame_damage", "flame_fire"]), P(), P("2")]},
    {"id": "neon_letters", "chapter": 4, "requires": "letters", "paras": [P(head=False), P("1"), P("2")]},
    {"id": "sorter", "chapter": 4, "paras": [P(head=False), P("1", args=["sorter_slots"]), P("2"), P("3"), P("4")]},
    {"id": "launch_pad", "chapter": 4,
     "paras": [P(head=False), P("1"), P("2", lines=[["launch_1"], ["launch_2"], ["launch_3"], ["launch_4"]]), P(head=False)]},
    {"id": "landing_pad", "chapter": 4, "paras": [P(head=False), P("1"), P("2")]},
]

# Optional packs: name -> a block type that exists only with that pack on. A sheet with "requires": name is left out
# of the book (its own layout variant) when the pack is off.
OPTIONAL_PACKS = {"letters": "tel_starstone:neon_a"}


def key(sheet_id, part):
    return "tel_starstone.manual.{}.{}".format(sheet_id, part)
