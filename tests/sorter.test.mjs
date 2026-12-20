// Starstone Sorter (docs/SORTER.md): orientation, one power inlet, filter rule, sources and targets, moves without loss
// or duplicates, speed, registry lifecycle, block definition and recipe.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, drain, mc } from './runtimeFixture.mjs';
const S = await import('../starstone_bp/scripts/sorter.js');
const { sorterFaces, inletFaceOf, mountFaceOf, OPPOSITE_FACE, MACHINE_IDS } = await import('../starstone_bp/scripts/constants.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const ID = 'tel_starstone:sorter', POWERED = 'tel_starstone:powered';
const json = path => JSON.parse(readFileSync(path, 'utf8'));

// --- Item and container model (amounts, maximum stack, data that blocks stacking, potions) ------------------------
class Stack {
    constructor(typeId, amount = 1, { max = 64, data = '', potion } = {}) { Object.assign(this, { typeId, amount, max, data, potion }); }
    get maxAmount() { return this.max; }
    clone() { return new Stack(this.typeId, this.amount, this); }
    isStackableWith(o) { return this.max > 1 && this.typeId === o.typeId && this.data === o.data; }
    getComponent(id) {
        return id === 'minecraft:potion' && this.potion
            ? { potionEffectType: { id: this.potion }, potionDeliveryType: { id: 'Consume' } } : undefined;
    }
}
class Box {
    constructor(size, items = []) { this.size = size; this.slots = Array.from({ length: size }, (_, i) => items[i]); this.reads = 0; }
    get emptySlotsCount() { return this.slots.filter(s => !s).length; }
    getItem(i) { assert.ok(i >= 0 && i < this.size); this.reads++; return this.slots[i]?.clone(); }
    setItem(i, item) { this.slots[i] = item?.clone(); }
    addItem(item) {
        let left = item.amount;
        for (const s of this.slots) if (s?.isStackableWith(item)) { const n = Math.min(left, s.max - s.amount); s.amount += n; left -= n; }
        for (let i = 0; i < this.size && left; i++) if (!this.slots[i]) { const n = Math.min(left, item.max); this.slots[i] = item.clone(); this.slots[i].amount = n; left -= n; }
        if (!left) return undefined;
        const rest = item.clone(); rest.amount = left;
        item.amount = left;        // the worst an engine could do to its argument
        return rest;
    }
    transferItem(i, to) { const rest = to.addItem(this.slots[i]); this.slots[i] = rest; return rest; }
    count(typeId) { return this.slots.reduce((n, s) => n + (s?.typeId === typeId ? s.amount : 0), 0); }
}
const gem = n => new Stack('minecraft:diamond', n);
const bread = n => new Stack('minecraft:bread', n);
const sword = data => new Stack('minecraft:iron_sword', 1, { max: 1, data });
const potion = effect => new Stack('minecraft:potion', 1, { max: 1, potion: effect });

// --- Orientation: like a hopper; the inlet is opposite the spout, or away from the player when it points down --------
const at = (face, looked = 'north') => ({ getState: k => ({ 'minecraft:block_face': face, 'minecraft:cardinal_direction': looked })[k] });
for (const looked of ['north', 'south', 'west', 'east']) for (const face of ['up', 'down'])
    assert.deepEqual(sorterFaces(at(face, looked)), { spout: 'down', inlet: looked });
for (const face of ['north', 'south', 'west', 'east'])
    assert.deepEqual(sorterFaces(at(face)), { spout: OPPOSITE_FACE[face], inlet: face });
assert.ok(MACHINE_IDS.has(ID), 'a machine: free-standing and skipped by pistons');

// --- Network: consumer through the inlet only, never a junction -----------------------------------------------------
const t = fixture(); t.dim.id = 'test:sorter-net';
const gen = t.put('tel_starstone:generator', -1, 1, 0);
t.put('tel_starstone:conduit', 0, 1, 0, { 'minecraft:facing_direction': 'west' });
const placed = t.put(ID, 1, 1, 0, { 'minecraft:block_face': 'west' });                    // spout east, inlet west
t.put('tel_starstone:lamp', 1, 1, 1, { 'minecraft:block_face': 'south' });
t.put('tel_starstone:lamp', 2, 1, 0, { 'minecraft:block_face': 'east' });
assert.equal(descriptorForBlock(placed).kind, 'machine');
assert.equal(inletFaceOf(placed.permutation, ID), 'west');
assert.equal(mountFaceOf(placed.permutation), undefined, 'block_face is the clicked face, not a mount');
let promise = discoverNetwork(gen);
await drain();
const live = await promise, ref = (x, y, z) => `${t.dim.id}|${x}|${y}|${z}#main`;
assert.ok(live.consumers.has(ref(1, 1, 0)), 'fed through the inlet');
assert.ok(!live.nodes.has(ref(1, 1, 1)) && !live.nodes.has(ref(2, 1, 0)), 'passes no power on');
t.store.delete('1,1,0'); t.put(ID, 1, 1, 0, { 'minecraft:block_face': 'up', 'minecraft:cardinal_direction': 'east' });
promise = discoverNetwork(gen); await drain();
assert.ok(!(await promise).nodes.has(ref(1, 1, 0)), 'the conduit on another side does not feed it');

// --- Filter ---------------------------------------------------------------------------------------------------------
assert.equal(S.readFilter(new Box(9)), undefined, 'an empty filter moves nothing');
const filter = S.readFilter(new Box(9, [gem(64), undefined, sword('new'), potion('Healing'), new Stack('minecraft:bread', 1, { data: 'named' })]));
assert.ok(S.matches(filter, gem(1)), 'the sample amount does not matter');
assert.ok(S.matches(filter, sword('worn, enchanted')), 'tools match by type');
assert.ok(S.matches(filter, potion('Healing')) && !S.matches(filter, potion('Swiftness')), 'potions match by effect');
assert.ok(!S.matches(filter, bread(1)), 'a named sample matches only what stacks with it');
assert.ok(!S.matches(filter, new Stack('minecraft:dirt')));

// --- Targets and sources ----------------------------------------------------------------------------------------------
for (const id of ['chest', 'trapped_chest', 'barrel', 'hopper', 'dropper', 'dispenser', 'undyed_shulker_box', 'red_shulker_box',
    'copper_chest', 'waxed_oxidized_copper_chest']) {
    assert.ok(S.acceptsItems(`minecraft:${id}`), id);
    assert.equal(S.sourceSlots(`minecraft:${id}`), 'all', id);
}
for (const id of ['furnace', 'lit_furnace', 'brewing_stand', 'crafter', 'chiseled_bookshelf', 'air'])
    assert.ok(!S.acceptsItems(`minecraft:${id}`), `${id} needs a hopper between`);
assert.deepEqual(S.sourceSlots('minecraft:lit_furnace'), [2], 'only the result');
assert.deepEqual(S.sourceSlots('minecraft:brewing_stand'), [1, 2, 3], 'only the bottles');
assert.equal(S.sourceSlots('minecraft:air'), undefined);
assert.ok(S.acceptsItems('other:crate'), "other add-ons' containers");
assert.ok(!S.acceptsItems(ID) && !S.sourceSlots(ID), "a Sorter's filter is never storage");

// --- Runtime ----------------------------------------------------------------------------------------------------------
let now = 0, cleared = 0, drops = [];
mc.system.clearRun = () => { cleared++; };
const f = fixture(); f.dim.id = 'test:sorter-run';
f.dim.getEntities = ({ type, location: l, volume: v }) => {
    assert.equal(type, 'minecraft:item');
    assert.deepEqual(v, { x: 1, y: 1, z: 1 });
    return drops.filter(d => ['x', 'y', 'z'].every(a => d.location[a] >= l[a] && d.location[a] <= l[a] + 1));
};
function drop(item, location, velocity = { x: 0.1, y: 0, z: 0 }) {
    const entity = { item, location, velocity, getVelocity: () => entity.velocity, clearVelocity() { entity.velocity = { x: 0, y: 0, z: 0 }; },
        applyImpulse(v) { entity.velocity = v; }, remove() { drops = drops.filter(d => d !== entity); },
        getComponent: id => (id === 'minecraft:item' ? { itemStack: entity.item.clone() } : undefined) };
    drops.push(entity);
    return entity;
}
f.dim.spawnItem = (item, location) => drop(item, location, { x: 9, y: 9, z: 9 });
function store(id, x, y, z, box, states = {}) {
    const block = f.put(id, x, y, z, states);
    block.getComponent = name => (name === 'minecraft:inventory' ? { container: box } : undefined);
    return box;
}
const run = ticks => { for (let i = 0; i < ticks; i++) S.beatAt(now++); };
const samples = new Box(9, [gem(1)]);
store(ID, 0, 1, 0, samples, { 'minecraft:block_face': 'up', 'minecraft:cardinal_direction': 'north', [POWERED]: true });
const sorter = f.dim.getBlock({ x: 0, y: 1, z: 0 });
const chest = store('minecraft:chest', 0, 0, 0, new Box(27));
const above = store('minecraft:hopper', 0, 2, 0, new Box(5, [bread(64), gem(64)]), { facing_direction: 5, toggle_bit: true });
S.armSorter(sorter); S.armSorter(sorter);
assert.equal(S.armedSorters(), 1);

// Speed and selection: 10 a second, from a hopper above wherever it points, locked or not; the rest stays.
run(20);
assert.equal(chest.count('minecraft:diamond'), 10, '10 items a second');
assert.equal(above.count('minecraft:diamond'), 54, 'nothing lost or doubled');
run(400);
assert.deepEqual([chest.count('minecraft:diamond'), above.count('minecraft:diamond')], [64, 0]);
assert.equal(above.count('minecraft:bread'), 64, 'other items stay in the line');
assert.equal(chest.count('minecraft:bread'), 0);
assert.equal(samples.count('minecraft:diamond'), 1, 'the sample stays');

// A large chest is read in turns, yet every slot is reached.
const large = store('minecraft:chest', 0, 2, 0, new Box(54)); large.slots[53] = gem(3);
run(1 * S.BEAT); assert.ok(large.reads <= S.SLOTS_PER_BEAT);
run(20 * S.BEAT); assert.equal(large.count('minecraft:diamond'), 0);
assert.equal(chest.count('minecraft:diamond'), 67);

// Full target: nothing is taken; nearly full: only what fits.
const full = store('minecraft:barrel', 0, 0, 0, new Box(1, [gem(63)]));
large.slots[0] = gem(5); run(200);
assert.deepEqual([full.count('minecraft:diamond'), large.count('minecraft:diamond')], [64, 4]);

// Tools move as the real stack, only into a free slot.
samples.slots[1] = sword('sample'); S.armSorter(sorter);
large.slots[0] = undefined; large.slots[4] = sword('worn');
run(100); assert.equal(large.slots[4].data, 'worn', 'no free slot: stays');
const barrel = store('minecraft:barrel', 0, 0, 0, new Box(27));
run(100); assert.equal(barrel.slots[0].data, 'worn');
assert.equal(large.slots[4], undefined);

// No shulker box into a shulker box.
samples.slots[2] = new Stack('minecraft:red_shulker_box', 1, { max: 1 }); S.armSorter(sorter);
const shulker = store('minecraft:undyed_shulker_box', 0, 0, 0, new Box(27));
large.slots[0] = new Stack('minecraft:red_shulker_box', 1, { max: 1 });
run(100); assert.equal(shulker.emptySlotsCount, 27);
large.slots[0] = undefined;

// Drops above: whole matching stacks; the rest of a partial stack keeps its place and speed.
f.store.delete('0,2,0');
const pit = store('minecraft:barrel', 0, 0, 0, new Box(2));
drop(bread(5), { x: 0.5, y: 2.1, z: 0.5 }); drop(gem(40), { x: 0.2, y: 2.1, z: 0.5 }); drop(gem(7), { x: 1.5, y: 2.1, z: 0.5 });
run(S.BEAT);
assert.equal(pit.count('minecraft:diamond'), 40, 'taken whole in one beat');
assert.deepEqual(drops.map(d => [d.item.typeId, d.item.amount]), [['minecraft:bread', 5], ['minecraft:diamond', 7]]);
pit.slots[1] = bread(64); drops = []; drop(gem(64), { x: 0.5, y: 2.1, z: 0.5 });
run(S.BEAT);
assert.equal(pit.count('minecraft:diamond'), 64);
assert.deepEqual(drops.map(d => [d.item.amount, d.velocity]), [[40, { x: 0.1, y: 0, z: 0 }]]);
const kept = drops[0]; run(40);
assert.equal(drops[0], kept, 'a full target leaves the drop alone');
drops = [];

// Hoppers beside it feed it only when they point into it and are not locked; the spout side is never a source.
const out = store('minecraft:chest', 0, 0, 0, new Box(27));
const feeding = store('minecraft:hopper', 1, 1, 0, new Box(5, [gem(4), bread(1)]), { facing_direction: 4, toggle_bit: false });
const passing = store('minecraft:hopper', -1, 1, 0, new Box(5, [gem(4)]), { facing_direction: 4, toggle_bit: false });
const locked = store('minecraft:hopper', 0, 1, 1, new Box(5, [gem(4)]), { facing_direction: 2, toggle_bit: true });
S.armSorter(sorter); run(100);
assert.deepEqual([feeding, passing, locked, out].map(b => b.count('minecraft:diamond')), [0, 4, 4, 4]);
assert.equal(feeding.count('minecraft:bread'), 1);

// Sideways spout: into the container beside it, not the one below.
store(ID, 0, 1, 0, samples, { 'minecraft:block_face': 'east', [POWERED]: true });          // spout west
const west = store('minecraft:chest', -1, 1, 0, new Box(27));
store('minecraft:chest', 0, 2, 0, new Box(27, [gem(2)]));
run(60);
assert.deepEqual([west, out].map(b => b.count('minecraft:diamond')), [2, 4]);

// No target, or another Sorter as target: nothing leaves the source.
const src = store('minecraft:chest', 0, 2, 0, new Box(27, [gem(2)]));
f.store.delete('-1,1,0'); run(60);
store(ID, -1, 1, 0, new Box(9)); run(60);
assert.equal(src.count('minecraft:diamond'), 2);

// An unloaded chunk, a power cut or a broken block ends the work, and the interval with the last Sorter.
f.unloaded.add('0,1,0'); run(S.BEAT);
assert.deepEqual([S.armedSorters(), cleared], [0, 1], 'unloaded');
f.unloaded.clear(); S.armSorter(f.dim.getBlock({ x: 0, y: 1, z: 0 })); assert.equal(S.armedSorters(), 1);
f.dim.getBlock({ x: 0, y: 1, z: 0 }).permutation = sorter.permutation.withState(POWERED, false); run(S.BEAT);
assert.deepEqual([S.armedSorters(), cleared], [0, 2], 'unpowered');

// Neighbours work on different ticks.
assert.equal(new Set([0, 1, 2, 3].map(x => S.phaseOf({ x, y: -60, z: 5 }))).size, 4);
assert.ok([-7, -1, 0, 9].every(x => { const p = S.phaseOf({ x, y: -3, z: x }); return p >= 0 && p < S.BEAT; }));
assert.equal(S.ITEMS_PER_BEAT * 20 / S.BEAT, 10, 'owner: 10 items a second');

// --- Block definition ------------------------------------------------------------------------------------------------
const block = json('starstone_bp/blocks/sorter.json')['minecraft:block'], base = block.components;
assert.deepEqual(base['minecraft:block_entity'], { container: { slot_count: 9, title: 'tel_starstone.sorter.filter' } });
assert.deepEqual(base['minecraft:chest_obstruction'], { obstruction_rule: 'never' }, 'a chest under the spout opens');
assert.equal(base['minecraft:redstone_conductivity'].redstone_conductor, false, 'never locks the hopper line');
assert.equal(base['minecraft:movable'].movement_type, 'immovable');
const evaluate = (expression, states) =>
    Function(`return (${expression.replace(/query.block_state\('([^']+)'\)/g, (_, key) => JSON.stringify(states[key]))});`)();
for (const face of ['up', 'down', 'north', 'south', 'west', 'east']) for (const looked of ['north', 'south', 'west', 'east'])
    for (const on of [false, true]) {
        const states = { 'minecraft:block_face': face, 'minecraft:cardinal_direction': looked, [POWERED]: on };
        const hit = block.permutations.filter(p => evaluate(p.condition, states));
        const looks = hit.filter(p => p.components['minecraft:material_instances']);
        assert.equal(looks.length, 1, `${face}/${looked}/${on}: one look`);
        const m = looks[0].components['minecraft:material_instances'], { spout, inlet } = sorterFaces(at(face, looked));
        assert.equal(m[spout].texture, 'tel_starstone:sorter_spout');
        assert.equal(m[inlet].texture, on ? 'tel_starstone:conduit_end' : 'tel_starstone:conduit_end_off');
        assert.equal(m.up.texture, `tel_starstone:sorter_top_${on ? 'on' : 'off'}`);
        const armed = hit.filter(p => p.components['minecraft:tick']);
        assert.equal(armed.length, on ? 1 : 0, 'ticks only while powered');
        if (on) assert.ok(armed[0].components[ID] && armed[0].components[`${ID}_armed`], 'keeps the placement component');
    }
// Chevrons point at the spout: on the face seen from the south, east is to the right.
const look = (face, side) => block.permutations.find(p => evaluate(p.condition, { 'minecraft:block_face': face, 'minecraft:cardinal_direction': 'north', [POWERED]: true }) &&
    p.components['minecraft:material_instances']).components['minecraft:material_instances'][side].texture;
assert.equal(look('west', 'south'), 'tel_starstone:sorter_side_right_on');
assert.equal(look('west', 'north'), 'tel_starstone:sorter_side_left_on');
assert.equal(look('north', 'east'), 'tel_starstone:sorter_side_left_on');
assert.equal(look('up', 'south'), 'tel_starstone:sorter_side_down_on');

const recipe = json('starstone_bp/recipes/sorter.json')['minecraft:recipe_shaped'];
assert.equal(recipe.key[recipe.pattern[0][1]].item, 'minecraft:quartz', 'owner: no Sorters without quartz');
assert.equal(recipe.key[recipe.pattern[1][1]].item, 'minecraft:hopper');
assert.ok(json('starstone_bp/item_catalog/crafting_item_catalog.json')['minecraft:crafting_items_catalog'].categories
    .some(c => c.groups?.some(g => g.items.includes('tel_starstone:hologram_pedestal') && g.items.includes(ID))));
console.log('sorter ok');
