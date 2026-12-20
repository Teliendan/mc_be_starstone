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

// 1. Per variant: collection indices per page are header, notes, counter, picture, rail, close; tabs point at each chapter's first sheet of that variant.
const ui = JSON.parse(fs.readFileSync('starstone_rp/ui/server_form.json', 'utf8'));
const variantPanels = ui.sst_manual_form.controls.map((c) => Object.entries(c)[0]).filter(([k]) => k.startsWith('variant_'));
assert.equal(variantPanels.length, 1 << Object.keys(OPTIONAL_PACKS).length);
const expected = ['header', 'label', 'label', 'button', 'button', 'button'];
const role = ['/header', '/notes_holder', '/counter', '/picture', '/rail', '/close_holder'];

// Reads the layout the way the game does: one toggle of the group is selected, a page shows while any toggle it names is
// selected. From every opening sheet: each click leaves exactly one page, the right one, with working Back and Next.
function clickThrough(panel, pages, book, present) {
  const n = book.length;
  const shownBy = pages.map((p) => Object.values(p)[0].bindings.filter((b) => b.source_control_name).map((b) => b.source_control_name));
  const visible = (selected) => {
    const on = shownBy.flatMap((names, i) => (names.includes(selected) ? [i] : []));
    assert.equal(on.length, 1, `${selected} shows exactly one page`);
    return on[0];
  };
  const togglesIn = (node) => [...JSON.stringify(node).matchAll(/"([a-z0-9_]+)@common\.toggle"/g)].map((m) => m[1]);
  const tabs = togglesIn(panel.controls.find((c) => c.tabs));
  const [homeToggle] = togglesIn(panel.controls.find((c) => c.home));
  assert.equal(visible(homeToggle), n, 'the form opens on the opening page');
  const pairs = Object.values(pages[n])[0].controls.find((c) => c.open_nav).open_nav.controls.map((c) => Object.values(c)[0]);
  for (let home = 0; home < n; home++) {
    const { entries } = manual.buildManual(home, present);
    assert.deepEqual(entries[n * SLOT_ENTRIES + 1], entries[home * SLOT_ENTRIES + 1], 'the opening page copies the saved sheet');
    const shown = pairs.filter((p) => entries[p.collection_index].text !== '');
    assert.equal(shown.length, 1, 'one Back/Next pair on the opening page');
    const [back, next] = togglesIn(shown[0]);
    assert.deepEqual([visible(back), visible(next)], [(home + n - 1) % n, (home + 1) % n], `neighbours of sheet ${home}`);
  }
  for (let i = 0; i < n; i++) {
    const [back, next] = togglesIn(pages[i]);
    assert.deepEqual([visible(back), visible(next)], [(i + n - 1) % n, (i + 1) % n], `neighbours of page ${i}`);
  }
  // The hover stacks: on every sheet the top visible copy of Next (Back) is that sheet's, and the copies of the sheets
  // still ahead are already there (hovered since the pointer came), so repeated clicks need no mouse movement.
  const hides = (body, selected) => (body.bindings ?? []).some((b) => b.source_control_name === selected);
  const copies = (part, selected) => {       // top first
    const out = [];
    const [outer] = panel.controls.find((c) => c[`${part}_stack`])[`${part}_stack`].controls;
    for (let body = Object.values(outer)[0]; body && !hides(body, selected); ) {
      out.unshift(...togglesIn(body.controls.find((c) => c.copy)));
      const inner = body.controls.find((c) => !c.copy);
      body = inner && Object.values(inner)[0];
    }
    return out;
  };
  const ways = new Set(shownBy.flat().filter((name) => name !== homeToggle));
  for (const [part, step] of [['next', 1], ['back', -1]]) {
    const all = copies(part, homeToggle);
    assert.equal(all.length, n, `on the opening page every ${part} copy is ready`);
    for (const way of ways) {
      const p = visible(way);
      const left = copies(part, way);
      assert.equal(left.length, step > 0 ? n - p : p + 1, `${part} copies after ${way}`);
      left.forEach((name, k) => assert.equal(visible(name), (p + step * (k + 1) + n) % n, `${part} click ${k + 1} from ${p}`));
    }
  }
  // Starting focus looks like hover: at open it belongs to the invisible home toggle, later to the sheet's Next.
  const focus = (node, name) => JSON.parse(JSON.stringify(node).match(new RegExp(`"${name}@common\\.toggle":(\\{.*?\\})`))[1]).$default_focus_precedence ?? 0;
  assert.ok(focus(panel, homeToggle) > focus(pages[n], `sst_manual_${manual.variantOf(present)}_open_next_0`), 'nothing looks marked at open');
  assert.ok(focus(pages[0], togglesIn(pages[0])[1]) > focus(panel, homeToggle), 'a turned page hands focus to Next');
  assert.deepEqual(tabs.map(visible), [1, 2, 3, 4].map((c) => book.findIndex((s) => s.chapter === c)), 'tabs');
}
for (const present of [ALL, NONE]) {
  const v = manual.variantOf(present);
  const panel = variantPanels.find(([k]) => k === `variant_${v}`)[1];
  const book = manual.bookSheets(present);
  const pages = panel.controls.find((c) => c.pages).pages.controls;
  assert.equal(pages.length, book.length + 1, `variant ${v}: the sheets, then the opening page`);
  const byIndex = new Map();
  pages.forEach((p, i) => {
    const pageBody = Object.values(p)[0];
    assert.equal(pageBody.collection_index, undefined, 'a page is a plain panel, not a collection item');
    for (const holder of pageBody.controls) {
      const [name, body] = Object.entries(holder)[0];
      if (!body.collection_name || name === 'open_nav') continue;
      for (const c of body.controls) {
        const index = Object.values(c)[0].collection_index;
        assert.ok(!byIndex.has(index), `one control per index ${index}`);
        byIndex.set(index, `/${name}`);
      }
    }
    const notes = JSON.stringify(pageBody).match(/"\$body_index":(\d+)/);
    assert.equal(Number(notes[1]), i * SLOT_ENTRIES + 1);
  });
  const form = manual.buildManual(0, present);
  assert.equal(form.entries.length, (book.length + 1) * SLOT_ENTRIES);
  form.entries.forEach((entry, i) => {
    const slot = i % SLOT_ENTRIES;
    assert.equal(entry.kind, expected[slot], `entry ${i}`);
    assert.ok(byIndex.get(i)?.includes(role[slot]), `index ${i} in ${role[slot]}: ${byIndex.get(i)}`);
  });
  clickThrough(panel, pages, book, present);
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
  id: 'p1', isValid: true, location: { x: 0, y: 64, z: 0 },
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
assert.equal(shown[0].form.entries.length, (book.length + 1) * SLOT_ENTRIES);
assert.equal(props.get(manual.SHEET_PROPERTY), book[2].id, 'Close on page 2 saves the third sheet');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(shown.length, 1);
assert.equal(homeOf(shown[0].form), 2, 'reopens on the saved sheet');
props.set(manual.SHEET_PROPERTY, 'neon_letters');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(homeOf(shown[0].form), 0, 'a saved sheet whose pack is off opens the first sheet');

// Close on the opening page keeps the sheet it copies.
props.set(manual.SHEET_PROPERTY, book[5].id);
await use({ canceled: false, selection: book.length * 3 + 2 });
assert.equal(props.get(manual.SHEET_PROPERTY), book[5].id, 'Close on the opening page keeps the sheet');

// A doubled click opens one form; after it closes the manual opens again.
globalThis.__mcFormResponses = [{ canceled: true, cancelationReason: 'UserClosed' }, { canceled: true, cancelationReason: 'UserClosed' }];
globalThis.__mcFormsShown = [];
for (let i = 0; i < 2; i++) item.get(manual.MANUAL_ITEM).onUse({ source: player });
await Promise.all(runs.splice(0).map((run) => run()));
assert.equal(globalThis.__mcFormsShown.length, 1, 'a doubled click shows one form');
shown = await use({ canceled: true, cancelationReason: 'UserClosed' });
assert.equal(shown.length, 1, 'opens again after closing');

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

// 7. Every block of the packs is covered: tools/manual_devices.json gives its row on 'What carries power', its words and its sheet.
const { KIND_BY_ID } = await import('../starstone_bp/scripts/constants.js');
const table = JSON.parse(fs.readFileSync('tools/manual_devices.json', 'utf8'));
const records = (name) => JSON.parse(fs.readFileSync(`wiki/${name}.json`, 'utf8'));
const blockIds = ['starstone_bp/blocks', 'starstone_letters_bp/blocks'].flatMap((dir) => fs.readdirSync(dir, { recursive: true })
  .filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'))['minecraft:block'].description.identifier));
const sheetText = (id, row) => english(`tel_starstone.manual.${id}.${row}`) ?? assert.fail(`no text ${id}.${row}`);
const checkEnds = JSON.stringify(records('behavior/player-actions')).match(/Some parts connect only at certain faces\.[^"]*/)[0];
const wikiNames = JSON.stringify(records('features'));
const entryOf = (id) => table.devices[id] ?? table.devices[Object.keys(table.devices).find((k) => k.endsWith('*') && id.startsWith(k.slice(0, -1)))];
const HINT = 'see docs/MANUAL.md, "A new block"';
for (const id of new Set([...blockIds, ...Object.keys(KIND_BY_ID)])) {
  const entry = entryOf(id);
  assert.ok(entry, `${id} is missing in tools/manual_devices.json: ${HINT}`);
  assert.ok(SHEETS.some((s) => s.id === entry.sheet), `${id}: no sheet '${entry.sheet}' explains it: ${HINT}`);
  const kind = KIND_BY_ID[id];
  if (kind) assert.equal(entry.row, table.row_of_kind[kind], `${id}: the row of network kind '${kind}': ${HINT}`);
  else assert.ok(entry.row === null || entry.row === 'none', `${id} carries no power`);
  if (entry.row === null) continue;
  const said = entry.with ? table.devices[entry.with] : entry;
  assert.ok(said.word && said.icon, `${id}: word and icon for 'What carries power': ${HINT}`);
  assert.ok(sheetText('carries', table.rows[entry.row]).includes(said.word), `'What carries power' does not name ${id} as '${said.word}': ${HINT}`);
  const name = table.devices[id] ? english(`tile.${id}.name`) : entry.word;   // a family (Neon Letters) is one wiki feature
  if (!entry.with) assert.ok(wikiNames.includes(`"${name}"`), `${id}: no wiki feature '${name}'`);
  if (!table.fixed_contacts.includes(kind)) continue;
  assert.ok(entry.dark && sheetText('dark', 'p3').includes(entry.dark), `'If it stays dark' does not name ${id}: ${HINT}`);
  assert.ok(checkEnds.includes(name), `wiki network/check-ends does not name '${name}': ${HINT}`);
}
console.log('manual: layout variants, home mark, selection, gift, every block covered');
