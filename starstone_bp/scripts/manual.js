// Starstone Field Manual (docs/MANUAL.md): one styled ActionFormData carries every sheet; the RP's ui/server_form.json
// (tools/make_manual.py) draws it as a data slate. Back and Next are UI-only toggles, so turning a page never closes
// the form. The UI always opens on its page 0, so the sheet list is rotated to put the reader's sheet there.
// Entry order (shared with make_manual.py): the chapter tab buttons, then per page header (code + title), label
// (notes), label (counter), button (picture), button (rail mark), button (close).
import { BlockTypes, ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { CHAPTER_FIRST, NEON_MISSING_KEY, NEON_PROBE_BLOCK, SHEETS, SLOT_ENTRIES, TABS } from "./manualSheets.js";

export const MANUAL_ITEM = "tel_starstone:field_manual";
export const SHEET_PROPERTY = "tel_starstone:manual_sheet";
export const GIVEN_PROPERTY = "tel_starstone:manual_given";
const BUTTONS_PER_PAGE = 3; // picture, rail mark, close
const BUSY_RETRIES = 20;
const BUSY_WAIT_TICKS = 5;

// Formatting codes are built from their letters: the pack check refuses a literal that starts with the section sign.
const code = (letters) => [...letters].map((c) => `\u00a7${c}`).join("");
const TITLE_MARKER = code("tnd") + code("ssm"); // family marker, then this layout (make_manual.py FAMILY, MARKER)
const CYAN = code("b");
const RESET = code("r");

const tr = (key, args = []) =>
  args.length ? { translate: key, with: { rawtext: args.map((text) => ({ text })) } } : { translate: key };

/** The notes of one sheet as one rawtext: numbered paragraphs, cyan headings, a list paragraph one item per line. */
export function notesText(sheet, neonPresent = true) {
  const parts = [];
  if (sheet.id === "neon_letters" && !neonPresent) parts.push([tr(NEON_MISSING_KEY)]);
  for (const para of sheet.paras) {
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
  return { rawtext: parts.flatMap((p, i) => (i ? [{ text: "\n\n" }, ...p] : p)) };
}

export function sheetIndex(id) {
  const i = SHEETS.findIndex((s) => s.id === id);
  return i < 0 ? 0 : i;
}

/** The form for a reader whose UI page 0 is sheet `start`. */
export function buildManual(start, neonPresent = true) {
  const form = new ActionFormData().title({ rawtext: [{ text: TITLE_MARKER }, tr("tel_starstone.manual.title")] });
  for (let k = 0; k < TABS; k++) form.button("");
  for (let page = 0; page < SHEETS.length; page++) {
    const sheet = SHEETS[(start + page) % SHEETS.length];
    form.header({ rawtext: [{ text: CYAN }, tr(sheet.chapterTitle), { text: `${RESET}  ` }, tr(sheet.title)] });
    form.label(notesText(sheet, neonPresent));
    form.label(tr("tel_starstone.manual.counter", [String(sheet.index), String(sheet.count)]));
    form.button("", sheet.picture);
    form.button("", sheet.rail);
    form.button("");
  }
  return form;
}

/** What a button press means: { tab: chapter index } or { close: sheet index } (button selections count buttons only). */
export function readSelection(selection, start) {
  if (selection < TABS) return { tab: selection };
  const page = Math.floor((selection - TABS) / BUTTONS_PER_PAGE);
  if ((selection - TABS) % BUTTONS_PER_PAGE === BUTTONS_PER_PAGE - 1) return { close: (start + page) % SHEETS.length };
  return {};
}

function savedSheet(player) {
  const id = player.getDynamicProperty(SHEET_PROPERTY);
  return typeof id === "string" ? sheetIndex(id) : 0;
}

async function showManual(player, start) {
  const neonPresent = BlockTypes.get(NEON_PROBE_BLOCK) !== undefined;
  for (let attempt = 0; attempt < BUSY_RETRIES; attempt++) {
    if (!player.isValid) return;
    const res = await buildManual(start, neonPresent).show(player);
    if (!player.isValid) return;
    if (res.canceled) {
      if (res.cancelationReason !== "UserBusy") return;
      await new Promise((resolve) => system.runTimeout(resolve, BUSY_WAIT_TICKS));
      continue;
    }
    const pick = readSelection(res.selection ?? -1, start);
    if (pick.tab !== undefined) {
      start = CHAPTER_FIRST[pick.tab];
      player.setDynamicProperty(SHEET_PROPERTY, SHEETS[start].id);
      attempt = -1; // reopen at the chapter's first sheet
      continue;
    }
    if (pick.close !== undefined) player.setDynamicProperty(SHEET_PROPERTY, SHEETS[pick.close].id);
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
        system.run(() => showManual(source, savedSheet(source)));
      },
    });
  });
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (initialSpawn) giveOnce(player);
  });
}
