# Starstone Field Manual

A handheld data slate (`tel_starstone:field_manual`) with 25 drawing sheets in four chapters: Materials, Wiring,
Power, Devices. Each sheet shows a schematic picture on the left and numbered notes on the right; the numbers in the
picture match the notes.

## Getting it

- Every player is given one the first time they join a world with the mod on (also in existing worlds). The flag is
  the player's dynamic property `tel_starstone:manual_given`. If the inventory is full, the manual drops at the
  player's feet.
- Recipe: Glass Pane above Starstone Dust, shaped, unlocked by picking up Dust. Stacks to 1. Creative: Starstone
  Materials group, last.

## Files

| File | Role |
|---|---|
| `tools/manual_spec.py` | chapters, sheet order, paragraphs, which pack values fill which `%s`, optional packs |
| `tools/manual_art.py` | palette, drawing kit (`Iso`, `Grid`, `slot`, `note`), one drawing function per sheet, checks |
| `tools/make_manual.py` | generator (regen): art, `starstone_rp/ui/server_form.json`, `starstone_bp/scripts/manualSheets.js` |
| `tools/manual_review.py` | review images: `pictures`, `pages [--loc=xx_XX]`, `lines` (note lines per locale) |
| `starstone_bp/scripts/manual.js` | item component, form, home mark, gift |
| `tests/manual.test.mjs` | suite `manual`: form entries vs each variant's collection indices, tabs, home mark, gift |

Texts: catalog keys `tel_starstone.manual.<sheet>.title|h<i>|p<i>` (a list paragraph: `p<i>_<n>`, one item per line,
because a translated sentence list runs together), plus `.chapter.<id>`, `.counter`, `.nav.back`, `.nav.next`, `.title`.
Numbers are never typed into texts: `make_manual.read_values` reads them from the ore feature rules and the
`PERIODS`/damage/fire/reach constants in `timedDevices.js`. Light is named in words (bright, faint), not levels: exact
numbers are on the wiki. `LIGHT_WORDS` in `make_manual.py` fails the build if a block's `light_emission` leaves the band
its word stands for.

## Page model

The form is one `ActionFormData` whose title starts with the family marker `§t§n§d`, this layout's `§s§s§m`, a variant
code `§<n>` and `§r`. The RP layout restyles only that form: route "form + JSON UI" in the `bedrock-scripting`
reference `guide-books.md`.

- **Uniform pages.** Each sheet sends six entries: header (chapter name + sheet title), notes label, counter label,
  picture button, rail button, close button. `SLOT_ENTRIES` is shared by the generator, the script and the test.
- **Nothing closes while reading.** Back, Next and the four chapter tabs are UI-only radio toggles of one group. A tab
  toggle has the index of its chapter's first page; a page shows when any toggle that leads to it is selected.
- **Opening on the saved sheet.** The script writes `HOME_MARK` (`§r`, invisible) as the text of that sheet's rail
  button. Each page panel is a direct child of the collection stack panel (height 0, so pages overlap) bound to its
  rail entry; it also shows while the hidden home toggle (its own index, one past the last page, selected at open) is
  selected and its mark is not empty.
- **Close** is the only real button that acts: it saves the sheet on screen in `tel_starstone:manual_sheet`. Esc is
  mapped onto Close (untested; without it Esc closes without saving).
- **Optional packs.** A sheet with `"requires"` (Neon Letters: the letters pack, probed by `tel_starstone:neon_a`) is in
  the book only when its pack is on. The generator writes one layout variant per combination of optional packs, each
  with its own page count, tab targets and toggle names; the script picks the variant and computes the chapter
  counters for the sheets it sends.

## Adding a sheet

1. `manual_spec.py`: a row in `SHEETS` (chapter, paragraphs, `args` for pack numbers, `requires` if a pack is optional).
2. Catalog: `.title`, `.h<i>`, `.p<i>` in English and the eight locales (`docs/localization.md`), then
   `.\mods localize build starstone`.
3. `manual_art.py`: `pic_<id>`, registered in `PICTURES`, built from the kit (rules below).
4. `python -B tools/make_manual.py`; `git add -N` new files; `node tests/manual.test.mjs`.
5. Review (below), then the full verify.

## Pictures

- 114 x 140, drawn 1:1 in a 312 x 212 casing; the notes panel takes the rest (13 lines; longer notes scroll, a fade
  on the bottom edge shows that more follows). Text in the vanilla 8-px font.
- No words: only numbers, symbols and icons. Notes are translated; pictures are not.
- Notes: a cyan heading per paragraph and no blank line between paragraphs; a blank line only before a paragraph
  without a heading. Budget about 13 lines in English (other locales run 1-3 longer). Keep every fact a player acts
  on; drop what another sheet already says and anything the picture shows on its own.
- The general rules for schematic pictures (iso proportions, flat faces, centring, leaders, whole-number scaling) and
  the checks that enforce them: `bedrock-scripting` reference `guide-books.md`, "Schematic pictures".
- Starstone rules (owner):
  - A centre dot on every face that carries cable; an arm only where something connects.
  - Cables are straight 2-px lines in one colour (`CABLE`); unpowered ones `OFF` with a dim hub.
  - The Inner Corner: cable on both faces of the inside edge with the bend in the edge; its callout sends one leader
    to each face. No highlight shapes.
  - No unused blocks. A side that does not connect gets a yellow cross, nothing else.
  - The signal graph puts blocks on the X axis and a dark-to-bright red scale on the Y axis.
  - Trap faces are the real armed casing textures (`trap_face`), so the lights sit where the game shows them.

## Review

Before handing over, for every changed sheet:

1. `python -B tools/manual_review.py pictures <ids>` and read the image: is every part drawn where the game puts it,
   with the connections the mechanics give (check the mod's docs, not memory)? Anything off-centre, cut off, smeared or
   unlike its sibling pictures?
2. `python -B tools/manual_review.py pages <ids>`: the picture and the notes together; do the numbers match?
3. `python -B tools/manual_review.py lines`: pages over 13 lines scroll in some locale; keep notes brief.
