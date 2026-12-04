// Hologram Pedestal runtime (docs/DESIGN.md "Hologram Pedestal"): what a use does, the display entity's life (spawn, adopt,
// hide on power off, forget on every removal path), the stored type and the hold-style rule, against a mock world.
import assert from 'node:assert/strict';
import { fixture, mc, drain, worldProperties, renderRawMessage } from './runtimeFixture.mjs';

const props = worldProperties();
const {
    SETTING_COUNT, nextSetting, litFace, hasFlicker, storeKey, displayTag, interactAction, TOOL_TAGS, STYLE_INDEX, styleOf,
    classifyItem, ensureDisplay, forget, deviceSwitched, pedestalStats, registerHologramPedestal, pedestalComponent, onComponent, SOUNDS
} = await import('../starstone_bp/scripts/hologramPedestal.js');
const { placementIndex } = await import('../starstone_bp/scripts/persistence.js');
const { deviceSwitchConfigured } = await import('../starstone_bp/scripts/networkEvents.js');
const ID = 'starstone:hologram_pedestal', DISPLAY = 'starstone:hologram_pedestal_display';

// --- Pure rules ---------------------------------------------------------------------------------------------
assert.equal(SETTING_COUNT, 8);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(nextSetting), [1, 2, 3, 4, 5, 6, 7, 0], 'cycles 0..7..0');
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(litFace), ['north', 'east', 'south', 'west', 'north', 'east', 'south', 'west']);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(hasFlicker), [true, true, true, true, false, false, false, false], 'magenta flickers, yellow does not');
const l = { x: 3, y: 64, z: -2 };
assert.equal(storeKey('minecraft:overworld', l), 'starstone:pedestal:minecraft:overworld|3|64|-2');
assert.equal(displayTag(l), 'starstone:pedestal@3,64,-2');
assert.equal(interactAction({ powered: false, held: 'minecraft:apple', stored: undefined }), 'unpowered');
assert.equal(interactAction({ powered: true, held: undefined, stored: 'minecraft:apple' }), 'clear');
assert.equal(interactAction({ powered: true, held: undefined, stored: undefined }), 'none');
assert.equal(interactAction({ powered: true, held: 'minecraft:apple', stored: 'minecraft:apple' }), 'cycle');
assert.equal(interactAction({ powered: true, held: 'minecraft:stone', stored: 'minecraft:apple' }), 'set');
assert.deepEqual(STYLE_INDEX, { block: 0, flat: 1, tool: 2 });
assert.equal(styleOf({ isBlock: true }), 'block');
assert.equal(styleOf({ isBlock: true, liquidBreakable: true }), 'flat', 'a block water washes away (flower, torch) is drawn flat');
assert.equal(styleOf({ tags: ['minecraft:is_sword'] }), 'tool');
assert.equal(styleOf({ tags: ['minecraft:is_trident'] }), 'tool');
assert.equal(styleOf({ tags: ['minecraft:is_food'] }), 'flat', 'untagged is flat');
assert.equal(styleOf({}), 'flat');
assert.equal(styleOf({ isBlock: true, tags: ['minecraft:is_tool'] }), 'block', 'a block with tool tags stays a block');
assert.ok(TOOL_TAGS.includes('minecraft:is_pickaxe'));

// --- Mock world ---------------------------------------------------------------------------------------------
const f = fixture(); f.dim.id = 'test:pedestal';
globalThis.__mcDimensions = new Map([[f.dim.id, f.dim]]);
const entities = new Map(), hidden = new Set(), timeouts = [];
let nextId = 1;
f.dim.spawnEntity = (type, location, options) => {
    const e = {
        id: `e${nextId++}`, typeId: type, location, rotation: options?.initialRotation, tags: new Set(), isValid: true, properties: {}, commands: [],
        addTag(tag) { this.tags.add(tag); return true; },
        setProperty(key, value) { this.properties[key] = value; },
        runCommand(command) { this.commands.push(command); return { successCount: 1 }; },
        remove() { this.isValid = false; entities.delete(this.id); }
    };
    entities.set(e.id, e);
    return e;
};
f.dim.getEntities = ({ type, tags = [], location, maxDistance = Infinity } = {}) => [...entities.values()].filter(e =>
    (!type || e.typeId === type) && tags.every(t => e.tags.has(t)) &&
    (!location || Math.hypot(e.location.x - location.x, e.location.y - location.y, e.location.z - location.z) <= maxDistance));
mc.world.getEntity = id => (hidden.has(id) ? undefined : entities.get(id));
mc.system.runTimeout = cb => { timeouts.push(cb); return timeouts.length; };
const runTimeouts = () => timeouts.splice(0).forEach(cb => cb());
const displays = () => [...entities.values()].filter(e => e.typeId === DISPLAY);
globalThis.__mcBlockTypes = new Set(['minecraft:stone', 'minecraft:poppy']);
globalThis.__mcWashable = new Set(['minecraft:poppy']);
globalThis.__mcItemTags = new Map([['minecraft:diamond_sword', ['minecraft:is_sword', 'minecraft:is_tool']], ['minecraft:stone', ['minecraft:is_tool']]]);

// classifyItem reads the item itself (no id table)
assert.equal(classifyItem('minecraft:apple'), 'flat');
assert.equal(classifyItem('minecraft:stone'), 'block');
assert.equal(classifyItem('minecraft:poppy'), 'flat');
assert.equal(classifyItem('minecraft:diamond_sword'), 'tool');

// --- Registration -------------------------------------------------------------------------------------------
const defs = new Map();
mc.system.beforeEvents = { startup: { subscribe(cb) { cb({ blockComponentRegistry: { registerCustomComponent(id, d) { defs.set(id, d); } } }); } } };
registerHologramPedestal();
assert.equal(defs.get('starstone:hologram_pedestal'), pedestalComponent);
assert.equal(defs.get('starstone:hologram_pedestal_on'), onComponent);
assert.equal(typeof pedestalComponent.beforeOnPlayerPlace, 'function', 'the shared surface hooks come along');
assert.equal(typeof pedestalComponent.onPlayerBreak, 'function');
assert.ok(deviceSwitchConfigured(), 'the power writer can reach the pedestal');

// --- Players ----------------------------------------------------------------------------------------------
function user(held) {
    const p = { held, bars: [], getComponent: () => ({ getEquipment: () => (p.held ? { typeId: p.held } : undefined) }),
        onScreenDisplay: { setActionBar: text => p.bars.push(text) } };
    return p;
}
const use = (block, player) => pedestalComponent.onPlayerInteract({ block, dimension: f.dim, player });
const pedestal = f.put(ID, 0, 0, 0, { 'starstone:setting': 0, 'starstone:powered': true });
const here = pedestal.location;
const stored = () => props.get(storeKey(f.dim.id, here));
const sounds = () => f.dim.sounds.map(s => `${s.id}@${s.options?.pitch}`);

// set
const alex = user('minecraft:apple');
use(pedestal, alex);
assert.equal(stored(), 'minecraft:apple', 'the type is stored');
assert.equal(displays().length, 1);
let d = displays()[0];
assert.ok(d.tags.has(displayTag(here)));
assert.deepEqual(d.location, { x: 0.5, y: 0, z: 0.5 });
assert.equal(d.rotation, 0);
assert.equal(d.properties['starstone:setting'], 0);
assert.equal(d.properties['starstone:style'], STYLE_INDEX.flat);
assert.deepEqual(d.commands, ['replaceitem entity @s slot.weapon.mainhand 0 minecraft:apple 1']);
runTimeouts();
assert.equal(d.commands.length, 2, 'equipped once more a tick later');
assert.deepEqual(sounds(), [`${SOUNDS.set.id}@${SOUNDS.set.pitch}`]);
assert.deepEqual(alex.bars, [], 'no action bar on set (D6 A)');
assert.deepEqual(pedestalStats(), { registered: 1, live: 1 });

// the same item cycles the setting 0..7..0 and writes block and property
for (let i = 1; i <= 8; i++) {
    use(pedestal, alex);
    const want = i % 8;
    assert.equal(pedestal.permutation.getState('starstone:setting'), want, `cycle ${i}`);
    assert.equal(d.properties['starstone:setting'], want);
    assert.equal(displays().length, 1, 'still one display');
}
const bar = alex.bars[0], rendered = alex.bars.map(b => b.translate + ':' + (b.with?.rawtext[0]?.text ?? ''));
assert.deepEqual(rendered.slice(0, 5), ['starstone.message.pedestal.setting.flicker_on:', 'starstone.message.pedestal.setting.flicker_on:',
    'starstone.message.pedestal.setting.flicker_on:', 'starstone.message.pedestal.setting.flicker_off:', 'starstone.message.pedestal.setting.flicker_off:']);
assert.ok(bar.with.rawtext.length === 1 && alex.bars.length === 8);
assert.deepEqual(alex.bars.map(renderRawMessage), ['Float phase: east, flicker on', 'Float phase: south, flicker on',
    'Float phase: west, flicker on', 'Float phase: north, flicker off', 'Float phase: east, flicker off', 'Float phase: south, flicker off',
    'Float phase: west, flicker off', 'Float phase: north, flicker on'], 'the English texts resolve with their nested side label');
assert.equal(f.dim.sounds.at(-1).id, SOUNDS.cycle.id);

// a different item replaces the type and restyles (a block, then a tool)
use(pedestal, user('minecraft:stone'));
assert.equal(stored(), 'minecraft:stone');
assert.equal(d.properties['starstone:style'], STYLE_INDEX.block);
assert.equal(d.commands.at(-1), 'replaceitem entity @s slot.weapon.mainhand 0 minecraft:stone 1');
use(pedestal, user('minecraft:diamond_sword'));
assert.equal(d.properties['starstone:style'], STYLE_INDEX.tool);
assert.equal(displays().length, 1);

// unpowered: a hint, nothing else
const cold = f.put(ID, 5, 0, 0, { 'starstone:setting': 2, 'starstone:powered': false });
const sam = user('minecraft:apple');
use(cold, sam);
assert.equal(sam.bars.length, 1);
assert.equal(sam.bars[0].translate, 'starstone.message.pedestal.unpowered');
assert.equal(renderRawMessage(sam.bars[0]), 'Needs Starstone power');
assert.equal(props.get(storeKey(f.dim.id, cold.location)), undefined, 'nothing stored while unpowered');
assert.equal(displays().length, 1);
assert.equal(cold.permutation.getState('starstone:setting'), 2);

// power off hides the hologram and keeps the type; power on brings it back
deviceSwitched(pedestal, false);
assert.equal(displays().length, 0);
assert.equal(stored(), 'minecraft:diamond_sword', 'the type is remembered while off');
assert.deepEqual(pedestalStats(), { registered: 0, live: 0 });
deviceSwitched(pedestal, true);
assert.equal(displays().length, 1);
d = displays()[0];
assert.equal(d.commands[0], 'replaceitem entity @s slot.weapon.mainhand 0 minecraft:diamond_sword 1');
assert.equal(d.properties['starstone:style'], STYLE_INDEX.tool);

// the native tick re-ensures: alive display = nothing new; a hidden (unloaded) one is adopted, never doubled
onComponent.onTick({ block: pedestal });
assert.equal(displays().length, 1);
hidden.add(d.id);
onComponent.onTick({ block: pedestal });
assert.equal(displays().length, 1, 'the tagged display is adopted, not duplicated');
assert.equal(displays()[0], d);
hidden.clear();
// a duplicate left behind is removed
const twin = f.dim.spawnEntity(DISPLAY, { x: 0.5, y: 0, z: 0.5 }); twin.addTag(displayTag(here));
hidden.add(d.id);
onComponent.onTick({ block: pedestal });
assert.equal(displays().length, 1, 'extras are removed');
hidden.clear();

// empty hand clears the type and the display
use(pedestal, user(undefined));
assert.equal(stored(), undefined);
assert.equal(displays().length, 0);
assert.equal(f.dim.sounds.at(-1).pitch ?? f.dim.sounds.at(-1).options?.pitch, SOUNDS.clear.pitch);
const idle = user(undefined);
use(pedestal, idle);
assert.deepEqual(idle.bars, [], 'an empty hand on an empty pedestal does nothing');

// removals forget everything: placement index (break, support pop, piston, mutation) and explosions
use(pedestal, user('minecraft:apple'));
assert.equal(displays().length, 1);
placementIndex.record(pedestal);
placementIndex.remove(f.dim.id, here);
assert.equal(displays().length, 0, 'a placement-index removal removes the hologram');
assert.equal(stored(), undefined);
use(pedestal, user('minecraft:apple'));
for (const cb of globalThis.__mcWorldSubscribers.blockExplode) cb({ dimension: f.dim, block: { location: here }, explodedBlockPermutation: { type: { id: ID } } });
assert.equal(displays().length, 0, 'an explosion removes it at once');
assert.equal(stored(), undefined);
use(pedestal, user('minecraft:apple'));
for (const cb of globalThis.__mcWorldSubscribers.playerBreakBlock) cb({ dimension: f.dim, block: { location: here }, brokenBlockPermutation: pedestal.permutation });
assert.equal(displays().length, 0, 'a break removes it');
for (const cb of globalThis.__mcWorldSubscribers.blockExplode) cb({ dimension: f.dim, block: { location: here }, explodedBlockPermutation: { type: { id: 'minecraft:stone' } } });
// other removals leave pedestals alone
use(pedestal, user('minecraft:apple'));
placementIndex.remove(f.dim.id, { x: 9, y: 9, z: 9 });
assert.equal(displays().length, 1, 'another cell leaves it alone');
forget(f.dim, here);
assert.equal(displays().length, 0);

// onPlace: a fresh placement clears a stale type left by /setblock; a permutation write on the same block does not
props.set(storeKey(f.dim.id, here), 'minecraft:apple');
pedestalComponent.onPlace({ block: pedestal, previousBlock: { type: { id: 'minecraft:air' } } });
assert.equal(stored(), undefined, 'stale key cleared on a fresh placement');
props.set(storeKey(f.dim.id, here), 'minecraft:apple');
pedestalComponent.onPlace({ block: pedestal, previousBlock: { type: { id: ID } } });
assert.equal(stored(), 'minecraft:apple', 'the same block re-written keeps its type');
await drain();

// an unknown item id (its add-on was removed): no display, no throw, the type is kept
globalThis.__mcItemTypes = new Set(['minecraft:apple']);
props.set(storeKey(f.dim.id, here), 'gone:thing');
assert.equal(ensureDisplay(pedestal), undefined);
assert.equal(displays().length, 0);
assert.equal(stored(), 'gone:thing');
onComponent.onTick({ block: pedestal });
deviceSwitched(pedestal, true);
globalThis.__mcItemTypes = undefined;
ensureDisplay(pedestal);
assert.equal(displays().length, 1, 'the add-on is back: the hologram shows again');
forget(f.dim, here);

// an unloaded chunk spawns nothing
props.set(storeKey(f.dim.id, here), 'minecraft:apple');
f.dim.isChunkLoaded = () => false;
assert.equal(ensureDisplay(pedestal), undefined);
assert.equal(displays().length, 0);
console.log('hologram pedestal runtime ok');
