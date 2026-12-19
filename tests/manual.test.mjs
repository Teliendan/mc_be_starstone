// Field Manual: the form's entry order matches the generated UI layout, the rotation puts the saved sheet on UI page 0,
// Close saves the shown sheet, a chapter tab reopens at its first sheet, the gift comes once per player.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mc } from './runtimeFixture.mjs';

const item = new Map();
mc.system.beforeEvents = { startup: { subscribe(cb) { cb({ itemComponentRegistry: {
  registerCustomComponent(id, definition) { item.set(id, definition); } } }); } } };
const runs = [];
globalThis.__mcRun = (cb) => runs.push(cb);
const manual = await import('../starstone_bp/scripts/manual.js');
manual.registerManual();
const { SHEETS, CHAPTER_FIRST, TABS, SLOT_ENTRIES } = await import('../starstone_bp/scripts/manualSheets.js');
const N = SHEETS.length;

// 1. The UI's collection indices: tabs first, then per page header, notes, counter, picture, rail, close.
const ui = JSON.parse(fs.readFileSync('starstone_rp/ui/server_form.json', 'utf8'));
const indices = [];
(function walk(node, path) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, path));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) {
    if (k === 'collection_index' && typeof v === 'number') indices.push({ index: v, path });
    walk(v, `${path}/${k}`);
  }
})(ui.sst_manual_form, '');
const byIndex = new Map(indices.map((e) => [e.index, e.path]));
assert.equal(byIndex.size, indices.length, 'one control per collection index');
const form = manual.buildManual(0, true);
assert.equal(form.entries.length, TABS + N * SLOT_ENTRIES);
const notesIndices = [];
(function walk(node) {
  if (Array.isArray(node)) node.forEach(walk);
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) {
    if (k === '$body_index') notesIndices.push(v);
    walk(v);
  }
})(ui.sst_manual_form);
const expected = ['header', 'label', 'label', 'button', 'button', 'button'];
const role = ['/header', '/notes_holder', '/counter', '/picture', '/rail', '/close_holder'];
form.entries.forEach((entry, i) => {
  if (i < TABS) {
    assert.equal(entry.kind, 'button', `entry ${i} is a tab`);
    assert.match(byIndex.get(i), new RegExp(`/tab_${i}@common.button$`));
    return;
  }
  const slot = (i - TABS) % SLOT_ENTRIES;
  assert.equal(entry.kind, expected[slot], `entry ${i}`);
  assert.ok(byIndex.get(i)?.includes(role[slot]), `index ${i} in ${role[slot]}: ${byIndex.get(i)}`);
});
assert.equal(notesIndices.length, N);

// 2. Every %s in the English text has a value, and the values are numbers.
const catalog = JSON.parse(fs.readFileSync('localization/catalog.json', 'utf8'));
const english = (key) => {
  for (const pack of Object.values(catalog.packs)) if (pack.entries?.[key]) return pack.entries[key].source;
  return undefined;
};
for (const sheet of SHEETS) {
  for (const key of [sheet.title, ...sheet.paras.flatMap((p) => [p.head, ...p.lines.map((l) => l.body)]).filter(Boolean)])
    assert.ok(english(key) !== undefined, `catalog has ${key}`);
  for (const line of sheet.paras.flatMap((p) => p.lines)) {
    assert.equal((english(line.body).match(/%s/g) ?? []).length, line.args.length, line.body);
    for (const a of line.args) assert.match(a, /^-?\d+(\.\d+)?$/, `${line.body} arg ${a}`);
  }
}

// 3. Rotation and selection.
for (const start of [0, 7, N - 1]) {
  const f = manual.buildManual(start, true);
  assert.deepEqual(f.entries[TABS + 3].iconPath, SHEETS[start].picture, 'UI page 0 shows the saved sheet');
  for (const page of [0, 1, N - 1]) {
    const close = TABS + page * 3 + 2;
    assert.deepEqual(manual.readSelection(close, start), { close: (start + page) % N });
    assert.deepEqual(manual.readSelection(close - 2, start), {}, 'the picture is not an action');
  }
}
for (let k = 0; k < TABS; k++) assert.deepEqual(manual.readSelection(k, 5), { tab: k });

// 4. Without the letters pack the Neon sheet opens with the note that the pack is optional.
const neon = SHEETS.find((s) => s.id === 'neon_letters');
assert.equal(manual.notesText(neon, false).rawtext[0].translate, 'tel_starstone.manual.neon_letters.missing');
assert.notEqual(manual.notesText(neon, true).rawtext[0].translate, 'tel_starstone.manual.neon_letters.missing');

// 5. Using the item: opens at the saved sheet, Close saves the page shown; a tab reopens at the chapter start.
const props = new Map();
const added = [];
const player = {
  isValid: true, location: { x: 0, y: 64, z: 0 },
  getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v),
  getComponent: () => ({ container: { addItem: (s) => { added.push(s); return undefined; } } }),
  dimension: { spawnItem: () => assert.fail('inventory had room') },
};
const use = async (...responses) => {
  globalThis.__mcFormResponses = responses;
  globalThis.__mcFormsShown = [];
  item.get(manual.MANUAL_ITEM).onUse({ source: player });
  await runs.shift()();
  return globalThis.__mcFormsShown;
};
let shown = await use({ canceled: false, selection: TABS + 2 * 3 + 2 });
assert.equal(shown[0].form.entries[TABS + 3].iconPath, SHEETS[0].picture, 'first use: sheet 1.1');
assert.equal(props.get(manual.SHEET_PROPERTY), SHEETS[2].id, 'Close on UI page 2 saves the third sheet');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(shown[0].form.entries[TABS + 3].iconPath, SHEETS[2].picture, 'reopens on the saved sheet');
shown = await use({ canceled: false, selection: 2 }, { canceled: false, selection: TABS + 1 * 3 + 2 });
assert.equal(shown.length, 2);
assert.equal(shown[1].form.entries[TABS + 3].iconPath, SHEETS[CHAPTER_FIRST[2]].picture, 'tab 3 opens chapter 3');
assert.equal(props.get(manual.SHEET_PROPERTY), SHEETS[CHAPTER_FIRST[2] + 1].id);

// 6. The gift: once per player, on the first spawn of a session only.
const spawn = globalThis.__mcWorldSubscribers.playerSpawn.at(-1);
spawn({ player, initialSpawn: false });
assert.equal(added.length, 0);
spawn({ player, initialSpawn: true });
spawn({ player, initialSpawn: true });
assert.deepEqual(added.map((s) => [s.typeId, s.amount]), [[manual.MANUAL_ITEM, 1]]);
// A list paragraph shows one item per line.
const timing = manual.notesText(SHEETS.find((s) => s.id === 'trap_timing')).rawtext;
const items = timing.filter((r) => /trap_timing\.p2_\d$/.test(r.translate ?? ''));
assert.equal(items.length, 3);
for (const item of items.slice(1)) assert.equal(timing[timing.indexOf(item) - 1].text, '\n', 'line break before each item');
console.log('manual: layout, rotation, selection, gift');
