"""Review the Field Manual before handing it over (docs/MANUAL.md "Review").

    python -B tools/manual_review.py pictures [id ...]       contact sheet, 4x for up to 4 ids, else 3x
    python -B tools/manual_review.py pages [--loc=xx_XX] [id ...]   full page mocks (chrome, picture, notes) at 2x
    python -B tools/manual_review.py lines                     note lines per sheet in every locale

Images go to temp/starstone-manual/ in the workspace. The mocks use the real chrome, pictures and catalog texts with
the vanilla 8-px font, so the notes wrap as in the game (within a word or so). Generation-time checks (scale, centring,
margins) live in manual_art.py and fail make_manual.py; this tool is for looking.
"""
import json
import sys
import traceback
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
MOD = HERE.parent
WS = MOD.parents[1]
OUT = WS / "temp" / "starstone-manual"
sys.path.insert(0, str(HERE))
import make_manual as mm  # noqa: E402
import manual_art as art  # noqa: E402
import manual_spec as spec  # noqa: E402

NOTE_WIDTH = 132     # px of text per notes line (panel 142 minus padding and the scroll bar)
NOTE_LINES = 13      # lines visible without scrolling
LOCALES = ["en_US", "cs_CZ", "pl_PL", "es_ES", "es_MX", "pt_PT", "pt_BR", "de_DE", "fr_FR"]


def catalog():
    return json.loads((MOD / "localization/catalog.json").read_text(encoding="utf-8"))["packs"]["starstone_rp"]["entries"]


def plain(text):
    """The mock font (default8) has no accented letters: draw and measure each as its base letter (close in width;
    the game uses its full font)."""
    out = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return out.replace("\u00df", "ss")


class Texts:
    def __init__(self, loc="en_US"):
        self.cat, self.loc = catalog(), loc

    def __call__(self, key):
        e = self.cat[key]
        return plain(e["source"] if self.loc == "en_US" else e["translations"][self.loc]["text"])


def sheets(values):
    """The sheet rows as the script gets them, with each sheet's number and count in its chapter (full book)."""
    rows = json.loads(mm.sheets_js(values).split("export const SHEETS = ", 1)[1].split(";\n", 1)[0])
    count, seen = {}, {}
    for r in rows:
        count[r["chapter"]] = count.get(r["chapter"], 0) + 1
    for r in rows:
        seen[r["chapter"]] = seen.get(r["chapter"], 0) + 1
        r["index"], r["count"] = seen[r["chapter"]], count[r["chapter"]]
    return {r["id"]: r for r in rows}


def wrap(kit, text, width):
    out = []
    for para in text.split("\n"):
        line = ""
        for word in para.split(" "):
            t = (line + " " + word).strip()
            if kit.text_w(t) > width and line:
                out.append(line)
                line = word
            else:
                line = t
        out.append(line)
    return out


def note_lines(kit, sheet, T):
    lines = []
    for i, p in enumerate(sheet["paras"]):
        if i and not (p["label"] or p["head"]):   # manual.js: a blank line only before a paragraph without a heading
            lines.append(("w", ""))
        if p["label"] or p["head"]:
            head = (p["label"] + "  " if p["label"] else "") + (T(p["head"]) if p["head"] else "")
            lines += [("c", t) for t in wrap(kit, head, NOTE_WIDTH)]
        parts = []
        for line in p["lines"]:
            body = T(line["body"])
            for a in line["args"]:
                body = body.replace("%s", a, 1)
            parts.append(body)
        lines += [("w", t) for t in wrap(kit, "\n".join(parts), NOTE_WIDTH)]
    return lines


def page(kit, chrome, sheet, T, values):
    im = chrome["casing"].copy()
    sx, sy = mm.SCREEN
    im.alpha_composite(chrome["sheet"], (sx, sy))
    im.alpha_composite(chrome["rail_{}".format(sheet["chapter"])], (7, 12))
    for k, ch in enumerate(spec.CHAPTERS):
        im.alpha_composite(chrome["tab"], (9, 14 + 26 * k))
        im.alpha_composite(kit.icon(MOD / "starstone_rp" / (ch["icon"] + ".png")), (12, 17 + 26 * k))
    try:
        im.alpha_composite(art.PICTURES[sheet["id"]](kit, values), (sx + 3, sy + 21))
    except Exception:
        traceback.print_exc()
    im.alpha_composite(chrome["close"], (sx + 250, sy + 2))
    x = kit.text(im, sx + 5, sy + 4, T(sheet["chapterTitle"]), art.CYAN, True)
    kit.text(im, x + 8, sy + 4, T(sheet["title"]), art.WHITE, True)
    lines = note_lines(kit, sheet, T)
    nx, y = sx + mm.NOTES_X + 4, sy + 22
    for kind, t in lines:
        if y > sy + 152:
            break
        kit.text(im, nx, y, t, art.CYAN if kind == "c" else art.WHITE, True)
        y += 10
    if len(lines) > NOTE_LINES:
        im.alpha_composite(chrome["notes_fade"], (sx + mm.NOTES_X + 1, sy + 153))
        d = ImageDraw.Draw(im)
        d.line((sx + 258, sy + 22, sx + 258, sy + 160), fill=art.CYAN_DD)
        h = max(8, 138 * NOTE_LINES // len(lines))
        d.rectangle((sx + 257, sy + 22, sx + 259, sy + 22 + h), fill=art.CYAN_D)
    for x0, key in ((36, "back"), (216, "next")):
        im.alpha_composite(chrome["nav"], (x0, 185))
        t = T("tel_starstone.manual.nav." + key)
        kit.text(im, x0 + 42 - kit.text_w(t) // 2, 191, t, art.WHITE, True)
    c = T("tel_starstone.manual.counter").replace("%s", str(sheet["index"]), 1).replace("%s", str(sheet["count"]), 1)
    kit.text(im, 168 - kit.text_w(c) // 2, 191, c, art.DIM)
    return im, len(lines)


def board(images, cols, scale, labels=None):
    w, h = images[0].size
    W, H = w * scale + 10, h * scale + (22 if labels else 10)
    rows = (len(images) + cols - 1) // cols
    out = Image.new("RGBA", (cols * W + 10, rows * H + 10), (40, 40, 44, 255))
    d = ImageDraw.Draw(out)
    for i, im in enumerate(images):
        x, y = 10 + (i % cols) * W, 10 + (i // cols) * H
        if labels:
            d.text((x, y), labels[i], fill=(255, 255, 255, 255))
            y += 14
        out.alpha_composite(im.resize((w * scale, h * scale), Image.NEAREST), (x, y))
    return out


def on_sheet(pic):
    """A picture over the sheet's grid, as the game shows it."""
    bg = Image.new("RGBA", pic.size, art.SHEET)
    d = ImageDraw.Draw(bg)
    for x in range(0, pic.width, 8):
        d.line((x, 0, x, pic.height), fill=art.GRID_MIN)
    for y in range(0, pic.height, 8):
        d.line((0, y, pic.width, y), fill=art.GRID_MIN)
    bg.alpha_composite(pic)
    return bg


def main(argv):
    if not argv or argv[0] not in ("pictures", "pages", "lines"):
        print(__doc__)
        return 2
    mode, args = argv[0], argv[1:]
    kit, values = art.Kit(MOD, WS), mm.read_values()
    OUT.mkdir(parents=True, exist_ok=True)
    if mode == "pictures":
        ids = args or [s["id"] for s in spec.SHEETS]
        small = len(ids) <= 4
        out = board([on_sheet(art.PICTURES[i](kit, values)) for i in ids], 2 if small else 4, 4 if small else 3, ids)
        out.save(OUT / "pictures.png")
        print(OUT / "pictures.png")
    elif mode == "pages":
        loc = "en_US"
        if args and args[0].startswith("--loc="):
            loc = args.pop(0)[6:]
        rows, chrome, T = sheets(values), mm.chrome(kit), Texts(loc)
        ids = args or list(rows)
        images = []
        for sid in ids:
            im, n = page(kit, chrome, rows[sid], T, values)
            images.append(im)
            print("{:20} {:2} note lines{}".format(sid, n, "" if n <= NOTE_LINES else "  (scrolls)"))
        board(images, 2 if len(ids) > 1 else 1, 2).save(OUT / "pages.png")
        print(OUT / "pages.png")
    else:
        rows = sheets(values)
        print("{:20} ".format("sheet") + " ".join("{:>5}".format(l[:2]) for l in LOCALES))
        for sid, row in rows.items():
            counts = [len(note_lines(kit, row, Texts(loc))) for loc in LOCALES]
            print("{:20} ".format(sid) + " ".join("{:>5}".format(c) for c in counts))
        print("({} lines fit without scrolling)".format(NOTE_LINES))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
