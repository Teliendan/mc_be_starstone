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
| `tools/manual_spec.py` | chapters, sheet order, paragraphs, which pack values fill which `%s` |
| `tools/manual_art.py` | chrome palette, one drawing function per sheet |
| `tools/make_manual.py` | generator (regen): art, `starstone_rp/ui/server_form.json`, `starstone_bp/scripts/manualSheets.js` |
| `starstone_bp/scripts/manual.js` | item component, form, rotation, gift |
| `tests/manual.test.mjs` | suite `manual`: form entries vs UI collection indices, rotation, selection, gift |

Texts: catalog keys `tel_starstone.manual.<sheet>.title|h<i>|p<i>` (a list paragraph: `p<i>_<n>`, one item per line, because a translated sentence list runs together), plus `.counter`, `.nav.back`, `.nav.next`,
`.title`, `.neon_letters.missing`. Numbers are never written into texts. `make_manual.read_values` reads them from the
ore feature rules, the blocks' `light_emission`, and the `PERIODS`/damage/fire/reach constants in `timedDevices.js`.

## Page model

The form is one `ActionFormData` whose title starts with the family marker `§t§n§d` plus this layout's `§s§s§m`. The
RP layout restyles only that form: route "form + JSON UI" in the `bedrock-scripting` reference `guide-books.md`.

- **Uniform pages.** Each UI page has the same six entries: header (chapter name + sheet title; the footer counter numbers the sheet), notes label, counter label, picture
  button, rail-mark button, close button. The four chapter tabs come first. `SLOT_ENTRIES` and `TABS` are shared by
  the generator, the script and the test.
- **Rotation.** Vanilla radio toggles always start on UI page 0, and the server cannot choose another page. So the
  script rotates the sheet list: UI page 0 is the reader's saved sheet. Back and Next are UI-only toggles that turn
  pages without closing the form and wrap around the ends.
- **Visibility.** A page shows when any of its sources is selected: the previous page's Next, the next page's Back, or
  for page 0 a hidden "home" toggle that is selected when the form opens.
- **Real buttons.** A chapter tab closes the form and reopens it at the chapter's first sheet. Close saves the sheet
  on screen in `tel_starstone:manual_sheet`; the manual reopens there. Esc is mapped onto Close, so it saves too
  (untested). If the mapping does not work, Esc closes without saving.
- **Highlights.** The rail mark (`rail_<chapter>`) and the counter come with each sheet's data, so they stay correct
  under rotation.
- **Neon Letters.** The sheet is always present. Without the letters pack (no `tel_starstone:neon_a` block type) its
  notes start with the line that the pack is optional.

## Pictures

- 114 x 140, drawn 1:1 in a 312 x 212 casing; the notes panel takes the rest (about 13 lines; longer notes scroll,
  and a fade on the bottom edge hints at more). Text in the vanilla 8-px font.
- No words: only numbers, symbols and icons. Notes are translated; pictures are not.
- Owner rules:
  - A centre dot on every face that carries cable.
  - An arm only where something connects.
  - The Inner Corner is drawn in the inside edge, with a centre on each of its faces and the bend in the edge.
  - No unused blocks.
  - The signal graph puts blocks on the X axis and a dark-to-bright red scale on the Y axis.
  - Cables are straight 2-px lines in one colour (`CABLE`); leaders are dotted and dim, so they never read as cable.
  - Iso scale is a multiple of 4 (asserted), so face centres and edge midpoints land on whole pixels.
- Review: render a contact sheet and check every picture against the mechanics it explains before handing it over.
