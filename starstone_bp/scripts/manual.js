// Starstone Field Manual (docs/MANUAL.md): one styled ActionFormData carries every sheet; the RP's ui/server_form.json
// (tools/make_manual.py) draws it as a data slate. Back, Next and the chapter tabs are UI-only toggles, so reading
// never closes the form. A copy of the sheet the reader left open follows the last sheet; that page shows at open, and
// HOME_MARK in the original's rail entry tells the layout which Back and Next belong to it.
// Entry order (shared with make_manual.py): per sheet header (chapter + title), label (notes), label (counter),
// button (picture), button (rail mark; HOME_MARK on the open sheet), button (close).
import { BlockTypes, ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { OPTIONAL_PACKS, SHEETS } from "./manualSheets.js";

export const MANUAL_ITEM = "tel_starstone:field_manual";
export const SHEET_PROPERTY = "tel_starstone:manual_sheet";
export const GIVEN_PROPERTY = "tel_starstone:manual_given";
const BUTTONS_PER_PAGE = 3; // picture, rail mark, close
const BUSY_RETRIES = 20;
const BUSY_WAIT_TICKS = 5;

/** Ids of players whose manual is open or waiting to open: a doubled click must not queue a second one. */
const reading = new Set();

// Formatting codes are built from their letters: the pack check refuses a literal that starts with the section sign.
const code = (letters) => [...letters].map((c) => `\u00a7${c}`).join("");
const TITLE_MARKER = code("tnd") + code("ssm"); // family marker, then this layout (make_manual.py FAMILY, MARKER)
export const HOME_MARK = code("r"); // invisible text in the open sheet's rail entry
const CYAN = code("b");
const RESET = code("r");

const tr = (key, args = []) =>
  args.length ? { translate: key, with: { rawtext: args.map((text) => ({ text })) } } : { translate: key };

/** The layout variant for the optional packs present: bit b = pack b of OPTIONAL_PACKS. */
export function variantOf(present) {
  return Object.keys(OPTIONAL_PACKS).reduce((mask, pack, b) => (present.has(pack) ? mask | (1 << b) : mask), 0);
}

/** The sheets in the book for these packs, each with its number and the count within its chapter. */
export function bookSheets(present) {
  const sheets = SHEETS.filter((s) => !s.requires || present.has(s.requires));
  const count = {};
  for (const s of sheets) count[s.chapter] = (count[s.chapter] ?? 0) + 1;
  const seen = {};
  return sheets.map((s) => ({ ...s, index: (seen[s.chapter] = (seen[s.chapter] ?? 0) + 1), count: count[s.chapter] }));
}

/** The notes of one sheet as one rawtext: numbered paragraphs under cyan headings (no blank line between them; a
 * paragraph without a heading gets one), a list paragraph one item per line. */
export function notesText(sheet) {
  const parts = [];
  const gaps = [];
  for (const para of sheet.paras) {
    gaps.push(para.label || para.head ? "\n" : "\n\n"); // the cyan heading separates; a blank line only before plain text
    const p = [];
    if (para.label || para.head) {
      p.push({ text: CYAN + (para.label ? `${para.label}  ` : "") });
      if (para.head) p.push(tr(para.head));
      p.push({ text: RESET + "\n" });
    }
    para.lines.forEach((line, i) => {
      if (i) p.push({ text: "\n" });
      p.push(tr(line.body, line.args));
    });
    parts.push(p);
  }
  return { rawtext: parts.flatMap((p, i) => (i ? [{ text: gaps[i] }, ...p] : p)) };
}

/** The form for these packs, opening on sheet `home` (an index into bookSheets(present)). */
export function buildManual(home, present = new Set()) {
  const marker = TITLE_MARKER + code(String(variantOf(present))) + RESET;
  const form = new ActionFormData().title({ rawtext: [{ text: marker }, tr("tel_starstone.manual.title")] });
  const sheets = bookSheets(present);
  // The last page is a copy of the open sheet: the layout shows it first; HOME_MARK picks its Back and Next.
  [...sheets, sheets[home]].forEach((sheet, i) => {
    form.header({ rawtext: [{ text: CYAN }, tr(sheet.chapterTitle), { text: `${RESET}  ` }, tr(sheet.title)] });
    form.label(notesText(sheet));
    form.label(tr("tel_starstone.manual.counter", [String(sheet.index), String(sheet.count)]));
    form.button("", sheet.picture);
    form.button(i === home ? HOME_MARK : "", sheet.rail);
    form.button("");
  });
  return form;
}

/** The sheet whose Close was pressed (button selections count buttons only), or undefined. */
export function closedSheet(selection) {
  return selection >= 0 && selection % BUTTONS_PER_PAGE === BUTTONS_PER_PAGE - 1
    ? Math.floor(selection / BUTTONS_PER_PAGE)
    : undefined;
}

function presentPacks() {
  return new Set(Object.keys(OPTIONAL_PACKS).filter((pack) => BlockTypes.get(OPTIONAL_PACKS[pack]) !== undefined));
}

async function openManual(player) {
  const id = player.id;
  if (reading.has(id)) return;
  reading.add(id);
  try {
    await showManual(player);
  } finally {
    reading.delete(id);
  }
}

async function showManual(player) {
  const present = presentPacks();
  const sheets = bookSheets(present);
  const saved = player.getDynamicProperty(SHEET_PROPERTY);
  const home = Math.max(0, sheets.findIndex((s) => s.id === saved));
  for (let attempt = 0; attempt < BUSY_RETRIES; attempt++) {
    if (!player.isValid) return;
    const res = await buildManual(home, present).show(player);
    if (!player.isValid) return;
    if (res.canceled) {
      if (res.cancelationReason !== "UserBusy") return;
      await new Promise((resolve) => system.runTimeout(resolve, BUSY_WAIT_TICKS));
      continue;
    }
    let closed = closedSheet(res.selection ?? -1);
    if (closed === sheets.length) closed = home; // closed on the opening page
    if (closed !== undefined && sheets[closed]) player.setDynamicProperty(SHEET_PROPERTY, sheets[closed].id);
    return;
  }
}

/** One manual per player, the first time they join a world with the mod on. */
function giveOnce(player) {
  if (player.getDynamicProperty(GIVEN_PROPERTY)) return;
  player.setDynamicProperty(GIVEN_PROPERTY, true);
  const stack = new ItemStack(MANUAL_ITEM, 1);
  const left = player.getComponent("minecraft:inventory")?.container?.addItem(stack);
  if (left) player.dimension.spawnItem(left, player.location);
}

export function registerManual() {
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    itemComponentRegistry.registerCustomComponent(MANUAL_ITEM, {
      onUse({ source }) {
        system.run(() => openManual(source));
      },
    });
  });
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) return;
    reading.delete(player.id); // in case the last session ended with the manual open
    giveOnce(player);
  });
}
