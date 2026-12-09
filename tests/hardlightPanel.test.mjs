// Hardlight Panel: descriptor and static rules (A), walks and runtime (B), power, controller and writer (C).
import assert from 'node:assert/strict';
import { fixture, drain, worldProperties } from './runtimeFixture.mjs';
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const controller = await import('../starstone_bp/scripts/chunkController.js');
const { descriptorForBlock, feedLaneToward, panelDescriptor } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const { reactToGeneratorToggle } = await import('../starstone_bp/scripts/generatorComponent.js');
const mutation = await import('../starstone_bp/scripts/mutationController.js');
const repair = await import('../starstone_bp/scripts/repair.js');
const { player } = await import('./runtimeFixture.mjs');
const { PANEL_SOUND_ON, PANEL_SOUND_OFF } = await import('../starstone_bp/scripts/constants.js');
const { isFaceSupportValid } = await import('../starstone_bp/scripts/support.js');
const { describePistonBlock } = await import('../starstone_bp/scripts/pistonController.js');
const { buildIndexedChunkSegments } = await import('../starstone_bp/scripts/chunkIndex.js');
const { placementIndex } = await import('../starstone_bp/scripts/persistence.js');
const { HARDLIGHT_PANEL_ID, KIND_BY_ID, CORE_ELECTRICAL_IDS } = await import('../starstone_bp/scripts/constants.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
const net = await import('../starstone_bp/scripts/networkController.js');
worldProperties();
// main.js wires this through registerPanelController (eventWiring.test asserts it); this suite wires it directly.
(await import('../starstone_bp/scripts/networkEvents.js')).configurePanelFeeds({ feederChanged: net.panelFeederChanged });
globalThis.__mcDimensions = new Map();
controller.registerChunkController();
let counter = 0;
function world() {
    const f = fixture(); f.dim.id = `test:panel-${counter++}`;
    globalThis.__mcDimensions.set(f.dim.id, f.dim);
    runtime.clearNetworks();
    return f;
}
const stone = (f, x, z, y = -1) => f.put('minecraft:stone', x, y, z);
const UP = [0, 1, 0], DOWN = [0, -1, 0], NORTH = [0, 0, -1], SOUTH = [0, 0, 1], EAST = [1, 0, 0], WEST = [-1, 0, 0];

// --- A. descriptor and static rules ---------------------------------------------------------------------------
assert.equal(HARDLIGHT_PANEL_ID, 'starstone:hardlight_panel');
assert.equal(KIND_BY_ID[HARDLIGHT_PANEL_ID], 'panel');
assert.ok(CORE_ELECTRICAL_IDS.includes(HARDLIGHT_PANEL_ID), 'breaks and rebuilds filter on the panel');
{
    const f = world();
    const panel = f.put(HARDLIGHT_PANEL_ID, 0, 0, 0, { 'starstone:powered': true });
    const d = descriptorForBlock(panel);
    assert.equal(d.kind, 'panel');
    assert.equal(d.mountFace, undefined);
    assert.equal(d.lanes.length, 1);
    assert.equal(d.lanes[0].id, 'main');
    assert.deepEqual([...d.lanes[0].ports].sort(), ['world_down', 'world_east', 'world_north', 'world_south', 'world_up', 'world_west']);
    assert.equal(d.lanes[0].powered, true);
    assert.equal(d.lanes[0].sourceOn, false, 'a panel is never a source');
    assert.equal(panelDescriptor().lanes[0].powered, false);
    assert.equal(feedLaneToward(d, UP), undefined, 'a panel feeds nothing');

    // A cable beside a panel draws its arm into the panel cell, and not into an empty cell.
    stone(f, 0, 0); stone(f, 1, 0); stone(f, 2, 0);
    const wire = f.put('starstone:cable', 1, 0, 1 - 1, { 'minecraft:block_face': 'up' });
    f.store.delete('0,0,0');
    assert.equal(cable.computeCableMask(wire), 0, 'empty neighbours draw no arm');
    f.put(HARDLIGHT_PANEL_ID, 2, 0, 0);
    assert.equal(cable.computeCableMask(wire), 2, 'the east arm points into the panel');
    f.put(HARDLIGHT_PANEL_ID, 1, 0, -1);
    assert.equal(cable.computeCableMask(wire), 3, 'north and east arms');
}
// feedLaneToward per feeder kind.
{
    const f = world();
    stone(f, 0, 0);
    const lane = (block, dir) => feedLaneToward(descriptorForBlock(block), dir);
    const cableE = f.put('starstone:cable', 0, 0, 0, { 'minecraft:block_face': 'up', 'starstone:connections': 2 });
    assert.equal(lane(cableE, EAST), 'main', 'a cable arm toward the panel feeds');
    assert.equal(lane(cableE, WEST), undefined, 'a cable arm away from it does not');
    const conduit = f.put('starstone:conduit', 0, 3, 0, { 'minecraft:facing_direction': 'east' });
    assert.equal(lane(conduit, EAST), 'main', 'a conduit end feeds');
    assert.equal(lane(conduit, WEST), 'main', 'the other end too');
    assert.equal(lane(conduit, UP), undefined, 'a conduit side does not');
    assert.equal(lane(conduit, NORTH), undefined);
    const gen = f.put('starstone:generator', 0, 5, 0);
    for (const dir of [UP, DOWN, NORTH, SOUTH, EAST, WEST]) assert.equal(lane(gen, dir), 'main', 'a generator feeds on every face');
    const input = f.put('starstone:redstone_input', 0, 7, 0, { 'minecraft:block_face': 'up', 'starstone:powered': true });
    assert.equal(lane(input, EAST), 'main', 'a Redstone Input tangent port feeds');
    assert.equal(lane(input, DOWN), undefined, 'the surface back port never feeds');
    const lamp = f.put('starstone:lamp', 0, 9, 0, { 'minecraft:block_face': 'up' });
    assert.equal(lane(lamp, NORTH), 'main', 'a flat device (D1-A) feeds through its tangent port');
    assert.equal(lane(lamp, DOWN), undefined);
    // Spike Trap: facing down (player looked down) puts the working face up and the back below... facing north: back is north.
    const trap = f.put('starstone:spike_trap', 0, 11, 0, { 'minecraft:facing_direction': 'north' });
    const back = descriptorForBlock(trap).lanes[0].ports;
    assert.equal(back.size, 1);
    const backDir = { world_up: UP, world_down: DOWN, world_north: NORTH, world_south: SOUTH, world_east: EAST, world_west: WEST }[[...back][0]];
    assert.equal(lane(trap, backDir), 'main', 'a Spike Trap back facing the panel feeds (harmless, D1)');
    const bridge = f.put('starstone:bridge', 0, 13, 0, { 'minecraft:block_face': 'up' });
    assert.equal(lane(bridge, NORTH), 'ns');
    assert.equal(lane(bridge, EAST), 'ew');
}
// Nothing that needs support attaches to a panel (owner in game 2026-12-02: buttons and Lothlorien antlers did); full
// blocks and another panel place against it as against any block (owner 2026-12-03); an empty hand is left alone.
{
    const { refusesPlacementOn } = await import('../starstone_bp/scripts/panelComponent.js');
    const panel = { typeId: 'starstone:hardlight_panel' };
    const item = typeId => ({ typeId });
    for (const id of ['minecraft:stone_button', 'lothlorien:mallorn_button', 'lothlorien:deer_antler',
        'lothlorien:elven_lantern', 'minecraft:torch', 'minecraft:redstone_torch', 'minecraft:soul_lantern', 'minecraft:lantern',
        'minecraft:oak_sign', 'minecraft:oak_hanging_sign', 'minecraft:banner', 'minecraft:redstone', 'minecraft:string',
        'minecraft:lever', 'minecraft:ladder', 'minecraft:frame', 'minecraft:rail', 'minecraft:golden_rail',
        'minecraft:stone_pressure_plate', 'minecraft:white_carpet', 'minecraft:candle', 'minecraft:oak_door', 'minecraft:vine',
        'minecraft:icicle', 'minecraft:ice_crystal', 'minecraft:amethyst_cluster', 'minecraft:small_amethyst_bud',
        'minecraft:large_amethyst_bud', 'minecraft:pointed_dripstone', 'minecraft:sulfur_spike', 'minecraft:sign',
        'minecraft:bell', 'minecraft:tube_coral_fan'])
        assert.equal(refusesPlacementOn(panel, item(id)), true, `${id} is refused on a panel`);
    for (const id of ['starstone:hardlight_panel', 'minecraft:stone', 'minecraft:glass', 'minecraft:sea_lantern',
        'minecraft:redstone_block', 'minecraft:redstone_lamp', 'minecraft:oak_planks', 'minecraft:oak_stairs',
        'minecraft:oak_fence', 'minecraft:torchflower_seeds', 'minecraft:amethyst_block', 'minecraft:dripstone_block', 'minecraft:sulfur', 'minecraft:zombie_head', 'minecraft:skeleton_skull', 'lothlorien:mallorn_planks', 'minecraft:diamond_sword'])
        assert.equal(refusesPlacementOn(panel, item(id)), false, `${id} is left alone`);
    assert.equal(refusesPlacementOn(panel, undefined), false, 'empty hand');
    assert.equal(refusesPlacementOn({ typeId: 'minecraft:stone' }, item('minecraft:stone_button')), false, 'other blocks untouched');
}
// Support, pistons and chunk snapshots.
{
    const f = world();
    for (const powered of [false, true]) {
        const panel = f.put(HARDLIGHT_PANEL_ID, 5, 5, 5, { 'starstone:powered': powered });
        for (const face of ['up', 'down', 'north', 'south', 'east', 'west']) assert.equal(isFaceSupportValid(panel, face), false, `no support on ${face} (powered ${powered})`);
        assert.equal(describePistonBlock(panel), undefined, 'natively immovable, nothing to track');
    }
    // A chunk with panels and cables builds a snapshot with a panel segment that records its in-chunk feeder (M2).
    for (let x = 0; x < 4; x++) stone(f, x, 0);
    f.put('starstone:cable', 0, 0, 0); f.put('starstone:cable', 1, 0, 0);
    f.put(HARDLIGHT_PANEL_ID, 2, 0, 0); f.put(HARDLIGHT_PANEL_ID, 3, 0, 0);
    for (const b of f.store.values()) if (KIND_BY_ID[b.typeId]) placementIndex.record(b);
    const g = buildIndexedChunkSegments(f.dim, 0, 0, placementIndex); let step;
    do step = g.next(); while (!step.done);
    const panelSegment = step.value.segments.find(s => s.panel);
    assert.deepEqual(panelSegment.members, [`${f.dim.id}|2|0|0#main`, `${f.dim.id}|3|0|0#main`]);
    assert.deepEqual(panelSegment.feeds, [`${f.dim.id}|1|0|0#main`], 'the feeder cable is recorded, not joined');
    assert.equal(step.value.segments.filter(s => !s.panel).length, 1, 'the cables stay one separate segment');
}
console.log('hardlight panel: part A ok');

// --- shared helpers for parts B and C -------------------------------------------------------------------------
const P = HARDLIGHT_PANEL_ID;
const ref = (f, x, y, z, lane = 'main') => `${f.dim.id}|${x}|${y}|${z}#${lane}`;
const panelAt = (f, x, y, z, facing = 'north', powered = false) => f.put(P, x, y, z, { 'minecraft:facing_direction': facing, 'starstone:powered': powered });
const wire = (f, x, z) => { stone(f, x, z); return f.put('starstone:cable', x, 0, z); };
async function place(f, ...blocks) {
    for (const b of blocks) cable.schedulePlaced(b);
    cable.flushPending(); await drain();
}
async function settle(promise) { const guarded = promise.then(v => v, e => { throw e; }); await drain(); return guarded; }
const on = b => Boolean(b.permutation.getState('starstone:powered'));
const sounds = f => f.dim.sounds.map(s => s.id);
const groupOf = (f, x, y, z) => { const id = runtime.networkIdOf(ref(f, x, y, z)); return id === undefined ? undefined : runtime.networkOf(id); };
async function toggle(f, gen, enabled) {
    gen.setPermutation(gen.permutation.withState('starstone:enabled', enabled));
    reactToGeneratorToggle(f.dim, gen.location.x, gen.location.y, gen.location.z);
    await drain();
}
async function breakBlock(f, x, y, z) {
    const capture = net.captureRemovedNetworks(f.dim, x, y, z);
    f.store.delete(`${x},${y},${z}`);
    await settle(net.removeAndSplitNetwork(capture));
}
// No record mixes panel and ordinary nodes.
function assertNoMixing(f, label) {
    for (const rec of runtime.snapshot()) {
        if (![...rec.nodes][0].startsWith(f.dim.id + '|')) continue; // a leftover of an earlier scenario's world
        const panelNodes = [...rec.nodes].filter(n => { const [x, y, z] = n.split('#')[0].split('|').slice(1).map(Number); return f.dim.getBlock({ x, y, z }).typeId === P; });
        assert.ok(panelNodes.length === 0 || panelNodes.length === rec.nodes.size, `${label}: record ${rec.id} mixes panel and ordinary nodes`);
        assert.equal(Boolean(rec.panel), panelNodes.length > 0, `${label}: record ${rec.id} panel flag`);
    }
    assert.ok(runtime.invariantHolds(), `${label}: runtime invariant`);
}

// --- B. walks and runtime --------------------------------------------------------------------------------------
// Three panels in an L with mixed facings form one group; a diagonal panel stays separate.
{
    const f = world();
    const a = panelAt(f, 0, 0, 0, 'down'), b = panelAt(f, 1, 0, 0, 'north'), c = panelAt(f, 1, 0, 1, 'east'), d = panelAt(f, 2, 0, 2, 'up');
    await place(f, a, b, c, d);
    const group = groupOf(f, 0, 0, 0);
    assert.equal(group.panel, true);
    assert.deepEqual([...group.nodes].sort(), [ref(f, 0, 0, 0), ref(f, 1, 0, 0), ref(f, 1, 0, 1)].sort());
    assert.equal(group.feeds.size, 0);
    assert.notEqual(runtime.networkIdOf(ref(f, 2, 0, 2)), runtime.networkIdOf(ref(f, 0, 0, 0)), 'a diagonal panel is its own group');
    assert.equal(group.powered, false);
    assert.equal(f.dim.sounds.length, 0, 'unfed panels switch nothing');
    assertNoMixing(f, 'L group');
}
// A group records its feeds with the right lane, bridge lanes included.
{
    const f = world();
    stone(f, -1, 0); stone(f, 0, -1); stone(f, 0, 1);
    const bridgeEw = f.put('starstone:bridge', -1, 0, 0), bridgeNs = f.put('starstone:bridge', 0, 0, -1);
    const cableS = wire(f, 0, 1);
    await place(f, panelAt(f, 0, 0, 0), bridgeEw, bridgeNs, cableS);
    const group = groupOf(f, 0, 0, 0);
    assert.deepEqual([...group.feeds].sort(), [ref(f, -1, 0, 0, 'ew'), ref(f, 0, 0, -1, 'ns'), ref(f, 0, 0, 1)].sort());
    for (const feed of group.feeds) assert.ok(runtime.networksFedBy(feed).has(group.id));
    assert.equal(runtime.feederCount(), 3);
    assert.equal(runtime.panelGroupCount(), 1);
    assertNoMixing(f, 'feeds');
}
// A panel next to an unloaded cell gets an unresolved boundary.
{
    const f = world();
    f.unloaded.add('16,0,0');
    await place(f, panelAt(f, 15, 0, 0));
    assert.ok(groupOf(f, 15, 0, 0).unresolvedBoundaries.size >= 1, 'boundary toward the unloaded chunk');
}
// An ordinary walk never contains a panel, never reaches the far cable, and records panelContacts.
{
    const f = world();
    const gen = f.put('starstone:generator', 0, 0, 0);
    const c1 = wire(f, 1, 0), c2 = wire(f, 2, 0), c3 = wire(f, 4, 0);
    const lamp = f.put('starstone:lamp', 5, 0, 0); stone(f, 5, 0);
    await place(f, gen, c1, c2, panelAt(f, 3, 0, 0), c3, lamp);
    const walked = await settle(discoverNetwork(c2));
    assert.deepEqual([...walked.nodes].sort(), [ref(f, 0, 0, 0), ref(f, 1, 0, 0), ref(f, 2, 0, 0)].sort(), 'only the near side');
    assert.ok(![...walked.nodes].some(n => n.includes('|3|0|0#')), 'no panel in an ordinary walk');
    assert.deepEqual([...walked.panelContacts.get(ref(f, 3, 0, 0))], [ref(f, 2, 0, 0)]);
    assert.equal(walked.panel, false);
    const far = await settle(discoverNetwork(c3));
    assert.deepEqual([...far.nodes].sort(), [ref(f, 4, 0, 0), ref(f, 5, 0, 0)].sort());
    assert.equal(runtime.networkIdOf(ref(f, 5, 0, 0)) !== runtime.networkIdOf(ref(f, 2, 0, 0)), true);
    assertNoMixing(f, 'ordinary walk');
}
// Merge and remove keep feederIndex consistent.
{
    const f = world();
    const c1 = wire(f, -1, 0);
    await place(f, c1, panelAt(f, 0, 0, 0), panelAt(f, 2, 0, 0));
    assert.equal(runtime.panelGroupCount(), 2);
    await place(f, panelAt(f, 1, 0, 0));
    assert.equal(runtime.panelGroupCount(), 1, 'a bridging panel merges the groups');
    assert.equal(runtime.networksFedBy(ref(f, -1, 0, 0)).size, 1);
    assert.ok(runtime.invariantHolds());
    await breakBlock(f, 1, 0, 0);
    assert.equal(runtime.panelGroupCount(), 2, 'removing the middle splits it again');
    assert.equal(runtime.feederCount(), 1);
    assert.ok(runtime.invariantHolds());
    await breakBlock(f, -1, 0, 0);
    assert.equal(runtime.feederCount(), 0, 'the removed feeder leaves every group');
    assertNoMixing(f, 'merge and remove');
}
console.log('hardlight panel: part B ok');

// --- C. power, controller, writer ------------------------------------------------------------------------------
// 1. One-way: generator, cable, 3-panel wall, cable, lamp. The wall turns on, the far lamp stays off.
{
    const f = world();
    const gen = f.put('starstone:generator', 0, 0, 0);
    const c1 = wire(f, 1, 0), c2 = wire(f, 2, 0), c3 = wire(f, 7, 0);
    const lamp = f.put('starstone:lamp', 8, 0, 0); stone(f, 8, 0);
    const wall = [3, 4, 5].map(x => panelAt(f, x, 0, 0));
    await place(f, gen, c1, c2, c3, lamp, ...wall);
    assert.ok(wall.every(on), 'the wall is on');
    assert.equal(on(lamp), false, 'the far lamp stays off');
    assert.equal(on(c3), false);
    assert.notEqual(runtime.networkIdOf(ref(f, 8, 0, 0)), runtime.networkIdOf(ref(f, 1, 0, 0)));
    assert.equal(runtime.networkOf(runtime.networkIdOf(ref(f, 1, 0, 0))).powered, true);
    assertNoMixing(f, 'one-way');
}
// 2. Two networks feed one wall: on when either is on, and the networks stay separate.
{
    const f = world();
    const genA = f.put('starstone:generator', -3, 0, 0, { 'starstone:enabled': true });
    const genB = f.put('starstone:generator', 6, 0, 0, { 'starstone:enabled': false });
    const ca = [wire(f, -2, 0), wire(f, -1, 0)], cb = [wire(f, 5, 0), wire(f, 4, 0)];
    const lampB = f.put('starstone:lamp', 4, 0, 1); stone(f, 4, 1);
    const wall = [0, 1, 2, 3].map(x => panelAt(f, x, 0, 0));
    await place(f, genA, genB, ...ca, ...cb, lampB, ...wall);
    assert.ok(wall.every(on), 'A is on');
    f.dim.sounds.length = 0; // each panel placed into the powered group played its own on sound
    assert.equal(on(lampB), false, "B's lamp stays off");
    const idA = runtime.networkIdOf(ref(f, -2, 0, 0)), idB = runtime.networkIdOf(ref(f, 5, 0, 0));
    assert.notEqual(idA, idB, 'the feeding networks stay separate');
    assert.equal(groupOf(f, 0, 0, 0).feeds.size, 2);
    await toggle(f, genA, false);
    assert.ok(wall.every(b => !on(b)), 'both off: wall off');
    await toggle(f, genB, true);
    assert.ok(wall.every(on), 'B on: wall on');
    assert.equal(on(lampB), true, "B's own lamp is lit by B");
    await toggle(f, genA, true);
    assert.ok(wall.every(on));
    await toggle(f, genB, false);
    assert.ok(wall.every(on), 'A still on');
    await toggle(f, genA, false);
    assert.ok(wall.every(b => !on(b)));
    assert.deepEqual(sounds(f), [PANEL_SOUND_OFF, PANEL_SOUND_ON, PANEL_SOUND_OFF], 'one sound per group switch: off, on, (no change twice), off');
    assertNoMixing(f, 'two networks');
}
// 3. Conduit end, generator face and Redstone Input each feed; a conduit side does not.
{
    const f = world();
    // conduit end
    const gen = f.put('starstone:generator', -2, 0, 0);
    const conduit = f.put('starstone:conduit', -1, 0, 0, { 'minecraft:facing_direction': 'east' });
    const pConduit = panelAt(f, 0, 0, 0);
    // generator face
    const gen2 = f.put('starstone:generator', 0, 0, 5);
    const pGen = panelAt(f, 0, 0, 6);
    // redstone input
    stone(f, 0, 10);
    const input = f.put('starstone:redstone_input', 0, 0, 10, { 'starstone:powered': true });
    const pInput = panelAt(f, 1, 0, 10);
    // conduit side: axis z beside a panel, powered from its own generator
    const gen3 = f.put('starstone:generator', 10, 0, 0);
    const side = f.put('starstone:conduit', 10, 0, 1, { 'minecraft:facing_direction': 'south' });
    const pSide = panelAt(f, 11, 0, 1);
    await place(f, gen, conduit, pConduit, gen2, pGen, input, pInput, gen3, side, pSide);
    assert.equal(on(pConduit), true, 'a conduit end feeds');
    assert.equal(on(pGen), true, 'a generator face feeds');
    assert.equal(on(pInput), true, 'a Redstone Input feeds');
    assert.equal(on(pSide), false, 'a conduit side does not');
    assert.equal(groupOf(f, 11, 0, 1).feeds.size, 0);
    assertNoMixing(f, 'feeder kinds');
}
// 4. Placement: a panel placed beside a powered wall joins and turns on (one sound); a cable between a powered network
// and an unfed wall turns it on.
{
    const f = world();
    const gen = f.put('starstone:generator', 0, 0, 0);
    const c1 = wire(f, 1, 0);
    const wall = [panelAt(f, 2, 0, 0), panelAt(f, 3, 0, 0)];
    await place(f, gen, c1, ...wall);
    assert.ok(wall.every(on));
    f.dim.sounds.length = 0;
    const extra = panelAt(f, 4, 0, 0);
    await place(f, extra);
    assert.equal(on(extra), true, 'the new panel joins and turns on');
    assert.deepEqual(sounds(f), [PANEL_SOUND_ON], 'exactly one on sound');
    assert.equal(runtime.panelGroupCount(), 1);
    assertNoMixing(f, 'panel placement');
}
{
    const f = world();
    const gen = f.put('starstone:generator', 0, 0, 0);
    const c1 = wire(f, 1, 0);
    const wall = [panelAt(f, 3, 0, 0), panelAt(f, 4, 0, 0)];
    await place(f, gen, c1, ...wall);
    assert.ok(wall.every(b => !on(b)), 'the wall is unfed');
    const c2 = wire(f, 2, 0);
    await place(f, c2);
    assert.ok(wall.every(on), 'the new cable feeds the wall');
    assert.equal(on(c2), true);
    assert.deepEqual(sounds(f), [PANEL_SOUND_ON]);
    assertNoMixing(f, 'cable placement');
}
// 5. Removal: breaking the only feeding cable turns the wall off with one off sound; breaking a middle panel turns
// the unfed half off and keeps the fed half on.
{
    const f = world();
    const gen = f.put('starstone:generator', 0, 0, 0);
    const c1 = wire(f, 1, 0);
    const wall = [2, 3, 4, 5].map(x => panelAt(f, x, 0, 0));
    await place(f, gen, c1, ...wall);
    assert.ok(wall.every(on));
    f.dim.sounds.length = 0;
    await breakBlock(f, 3, 0, 0);
    assert.equal(on(wall[0]), true, 'the fed half stays on');
    assert.equal(on(wall[2]), false, 'the unfed half goes off');
    assert.equal(on(wall[3]), false);
    assert.deepEqual(sounds(f), [PANEL_SOUND_OFF], 'one off sound for the unfed half');
    f.dim.sounds.length = 0;
    await breakBlock(f, 1, 0, 0);
    assert.equal(on(wall[0]), false, 'breaking the only feeding cable turns the rest off');
    assert.deepEqual(sounds(f), [PANEL_SOUND_OFF]);
    assertNoMixing(f, 'removal');
}
// 6. Sound count: a 50-panel wall gives exactly one sound per switch, and none on a rediscovery with unchanged power.
{
    const f = world();
    const gen = f.put('starstone:generator', -2, 0, 0, { 'starstone:enabled': false });
    const feeder = wire(f, -1, 0);
    const wall = [];
    for (let x = 0; x < 10; x++) for (let y = 0; y < 5; y++) wall.push(panelAt(f, x, y, 0));
    await place(f, gen, feeder, ...wall);
    assert.equal(runtime.panelGroupCount(), 1);
    assert.equal(f.dim.sounds.length, 0);
    await toggle(f, gen, true);
    assert.ok(wall.every(on));
    assert.deepEqual(sounds(f), [PANEL_SOUND_ON], 'one sound for 50 panels');
    await settle(net.discoverAndRegisterNetwork(wall[17]));
    await toggle(f, gen, true);
    assert.deepEqual(sounds(f), [PANEL_SOUND_ON], 'rediscovery with unchanged power is silent');
    await toggle(f, gen, false);
    assert.deepEqual(sounds(f), [PANEL_SOUND_ON, PANEL_SOUND_OFF]);
    assert.ok(wall.every(b => !on(b)));
}
// 6b. Each player hears the switch from the panel nearest to them (owner 2026-12-02: a 20-wide wall switched at
// its edge sounded faint from its centre); a player out of range hears nothing.
{
    const f = world();
    const gen = f.put('starstone:generator', -2, 0, 0, { 'starstone:enabled': false });
    const feeder = wire(f, -1, 0);
    const wall = [];
    for (let x = 0; x < 20; x++) wall.push(panelAt(f, x, 0, 0));
    await place(f, gen, feeder, ...wall);
    const near = f.dim.players[0];
    near.location = { x: 19.5, y: 0, z: 3 };
    const far = { location: { x: 200, y: 0, z: 0 }, playSound() { throw new Error('out of range'); } };
    f.dim.players.push(far);
    await toggle(f, gen, true);
    assert.deepEqual(f.dim.sounds.map(s => [s.id, s.location]), [[PANEL_SOUND_ON, { x: 19.5, y: 0.5, z: 0.5 }]],
        'one sound, at the panel nearest the player');
}
// 7. Water: a waterlogged panel switching on drains; a dry one gets no write; switching off never writes water.
{
    const f = world();
    const gen = f.put('starstone:generator', -2, 0, 0, { 'starstone:enabled': false });
    const feeder = wire(f, -1, 0);
    const wet = panelAt(f, 0, 0, 0), dry = panelAt(f, 1, 0, 0);
    wet.isWaterlogged = true;
    await place(f, gen, feeder, wet, dry);
    await toggle(f, gen, true);
    assert.equal(wet.isWaterlogged, false);
    assert.equal(wet.waterWrites, 1, 'one water write');
    assert.equal(dry.waterWrites, undefined, 'a dry panel gets no water write');
    wet.isWaterlogged = true;
    await toggle(f, gen, false);
    assert.equal(wet.isWaterlogged, true, 'switching off never writes water');
    assert.equal(wet.waterWrites, 1);
}
// 8. Reconcile: queueMutation beside a wall re-registers the group with correct feeds; rebuild_nearby restores group and power.
{
    const f = world();
    const gen = f.put('starstone:generator', -2, 0, 0);
    const feeder = wire(f, -1, 0);
    const wall = [0, 1, 2].map(x => panelAt(f, x, 0, 0));
    await place(f, gen, feeder, ...wall);
    assert.ok(wall.every(on));
    runtime.clearNetworks();
    gen.setPermutation(gen.permutation.withState('starstone:enabled', false)); // changed while nothing watched
    f.dim.sounds.length = 0;
    mutation.queueMutation(f.dim, { x: -1, y: 0, z: 0 });
    await drain();
    const group = groupOf(f, 0, 0, 0);
    assert.ok(group?.panel, 'the group is registered again');
    assert.deepEqual([...group.feeds], [ref(f, -1, 0, 0)]);
    assert.ok(wall.every(b => !on(b)), 'the wall follows its feeder');
    assert.deepEqual(sounds(f), [PANEL_SOUND_OFF]);
    assertNoMixing(f, 'queueMutation');
    runtime.clearNetworks();
    gen.setPermutation(gen.permutation.withState('starstone:enabled', true));
    repair.startRebuildNearby(player(f.dim), { radius: 8, height: 1 });
    await drain();
    assert.ok(wall.every(on), 'rebuild_nearby restores group and power');
    assert.deepEqual(groupOf(f, 1, 0, 0).feeds.size, 1);
    assertNoMixing(f, 'rebuild_nearby');
}
console.log('hardlight panel: part C ok');
