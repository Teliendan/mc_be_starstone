// Field Manual: the form's entry order matches each generated layout variant, the home mark sits on the saved sheet,
// Close saves the shown sheet, optional-pack sheets leave the book with their pack, the gift comes once per player.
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
const { SHEETS, SLOT_ENTRIES, OPTIONAL_PACKS } = await import('../starstone_bp/scripts/manualSheets.js');
const ALL = new Set(Object.keys(OPTIONAL_PACKS));
const NONE = new Set();
const N = SHEETS.length;

// 1. Per variant: collection indices per page are header, notes, counter, picture, rail, close; the page panel itself
// reads its rail entry (the home mark); tabs point at each chapter's first sheet of that variant.
const ui = JSON.parse(fs.readFileSync('starstone_rp/ui/server_form.json', 'utf8'));
const variantPanels = ui.sst_manual_form.controls.map((c) => Object.entries(c)[0]).filter(([k]) => k.startsWith('variant_'));
assert.equal(variantPanels.length, 1 << Object.keys(OPTIONAL_PACKS).length);
const expected = ['header', 'label', 'label', 'button', 'button', 'button'];
const role = ['/header', '/notes_holder', '/counter', '/picture', '/rail', '/close_holder'];
for (const present of [ALL, NONE]) {
  const v = manual.variantOf(present);
  const panel = variantPanels.find(([k]) => k === `variant_${v}`)[1];
  const book = manual.bookSheets(present);
  const pages = panel.controls.find((c) => c.pages).pages.controls;
  assert.equal(pages.length, book.length, `variant ${v} pages`);
  const byIndex = new Map();
  pages.forEach((p, i) => {
    const pageBody = Object.values(p)[0];
    assert.equal(pageBody.collection_index, i * SLOT_ENTRIES + 4, 'the page reads its rail entry');
    (function walk(node, path) {
      if (Array.isArray(node)) node.forEach((n) => walk(n, path));
      else if (node && typeof node === 'object') for (const [k, val] of Object.entries(node)) {
        if (k === 'collection_index' && typeof val === 'number' && path !== '') {
          assert.ok(!byIndex.has(val), `one control per index ${val}`);
          byIndex.set(val, path);
        }
        walk(val, `${path}/${k}`);
      }
    })(pageBody, '');
    const notes = JSON.stringify(pageBody).match(/"\$body_index":(\d+)/);
    assert.equal(Number(notes[1]), i * SLOT_ENTRIES + 1);
  });
  const form = manual.buildManual(0, present);
  assert.equal(form.entries.length, book.length * SLOT_ENTRIES);
  form.entries.forEach((entry, i) => {
    const slot = i % SLOT_ENTRIES;
    assert.equal(entry.kind, expected[slot], `entry ${i}`);
    assert.ok(byIndex.get(i)?.includes(role[slot]), `index ${i} in ${role[slot]}: ${byIndex.get(i)}`);
  });
  const tabs = panel.controls.find((c) => c.tabs).tabs.controls.filter((c) => Object.keys(c)[0].startsWith('tab_'));
  tabs.forEach((t, k) => {
    const toggle = Object.values(Object.values(t)[0].controls[0])[0];
    assert.equal(toggle.$toggle_group_forced_index, book.findIndex((s) => s.chapter === k + 1), `tab ${k}`);
  });
  assert.match(form.titleText?.rawtext?.[0]?.text ?? JSON.stringify(form.titleText), new RegExp(`\u00a7${v}`));
}
assert.equal(manual.bookSheets(NONE).some((s) => s.requires), false, 'no optional sheet without its pack');
assert.equal(manual.bookSheets(ALL).length, N);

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

// 3. Selection: only Close is an action, and it names the page's sheet.
for (const page of [0, 1, N - 1]) {
  assert.equal(manual.closedSheet(page * 3 + 2), page);
  assert.equal(manual.closedSheet(page * 3), undefined, 'the picture is not an action');
  assert.equal(manual.closedSheet(page * 3 + 1), undefined, 'the rail is not an action');
}
const homeOf = (form) => {
  const marks = form.entries.filter((e, i) => i % SLOT_ENTRIES === 4).map((e) => e.text);
  assert.equal(marks.filter((t) => t === manual.HOME_MARK).length, 1, 'exactly one home mark');
  return marks.indexOf(manual.HOME_MARK);
};
for (const home of [0, 7, N - 1]) assert.equal(homeOf(manual.buildManual(home, ALL)), home);

// 4. Chapter counters count the sheets of the book that is shown.
const devices = (present) => manual.bookSheets(present).filter((s) => s.chapter === 4);
assert.equal(devices(NONE).at(-1).count, devices(ALL).at(-1).count - 1);

// 5. Using the item: opens at the saved sheet, Close saves the page shown.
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
let shown = await use({ canceled: false, selection: 2 * 3 + 2 });
assert.equal(homeOf(shown[0].form), 0, 'first use: the first sheet');
const book = manual.bookSheets(new Set());
assert.equal(props.get(manual.SHEET_PROPERTY), book[2].id, 'Close on page 2 saves the third sheet');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(shown.length, 1);
assert.equal(homeOf(shown[0].form), 2, 'reopens on the saved sheet');
props.set(manual.SHEET_PROPERTY, 'neon_letters');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(homeOf(shown[0].form), 0, 'a saved sheet whose pack is off opens the first sheet');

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
// Headed paragraphs follow without a blank line; a paragraph without a heading gets one.
const gapsOf = (id) => manual.notesText(SHEETS.find((s) => s.id === id)).rawtext.filter((r) => /^\n+$/.test(r.text ?? '')).map((r) => r.text);
assert.ok(gapsOf('cables').every((g) => g === '\n'), 'cables: headed paragraphs, single breaks');
assert.ok(gapsOf('generator_redstone').includes('\n\n'), 'generator_redstone: blank line before its plain last paragraph');
console.log('manual: layout variants, home mark, selection, gift');
