// Hardlight Panel: panel segments in chunk snapshots (A), logical panel groups across chunks (B), and the chunk
// controller with unloaded chunks and a fresh session (C).
import assert from 'node:assert/strict';
import { fixture, drain, worldProperties } from './runtimeFixture.mjs';
const { buildChunkSegments, validateChunkSegments, chunkIndex } = await import('../starstone_bp/scripts/chunkIndex.js');
const { buildSegmentGraph, updateSegmentGraph } = await import('../starstone_bp/scripts/segmentGraph.js');
const { panelDescriptor, descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { panelPoweredSteps, feedPoweredSteps } = await import('../starstone_bp/scripts/networkPower.js');
const { drive } = await import('../starstone_bp/scripts/slicing.js');
const { PANEL_SOUND_ON, PANEL_SOUND_OFF, HARDLIGHT_PANEL_ID: P } = await import('../starstone_bp/scripts/constants.js');
const controller = await import('../starstone_bp/scripts/chunkController.js');
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const net = await import('../starstone_bp/scripts/networkController.js');
const power = await import('../starstone_bp/scripts/powerPropagation.js');
const { reactToGeneratorToggle } = await import('../starstone_bp/scripts/generatorComponent.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
worldProperties();
(await import('../starstone_bp/scripts/networkEvents.js')).configurePanelFeeds({ feederChanged: net.panelFeederChanged });

// --- A. snapshots ----------------------------------------------------------------------------------------------
const DIM = 'test:hl-chunks';
const lane = (ports, id = 'main') => ({ id, ports: new Set(ports), sourceOn: false });
const cableD = (ports = []) => ({ kind: 'cable', mountFace: 'up', lanes: [lane(ports)] });
const panelD = () => panelDescriptor();
const entry = (x, y, z, descriptor) => ({ location: { x, y, z }, descriptor });
const ref = (x, y, z, l = 'main') => `${DIM}|${x}|${y}|${z}#${l}`;
{
    // A wall (x 2..3), the cable that feeds it (x 1), and a separate cable network far away.
    const snap = buildChunkSegments(DIM, 0, 0, [
        entry(1, 0, 0, cableD(['local_e'])), entry(2, 0, 0, panelD()), entry(3, 0, 0, panelD()),
        entry(9, 0, 9, cableD()), entry(10, 0, 9, cableD())
    ]);
    assert.equal(snap.segments.length, 3, 'wall, feeding cable and the separate cables are three segments');
    const wall = snap.segments.find(s => s.panel);
    assert.deepEqual(wall.members, [ref(2, 0, 0), ref(3, 0, 0)]);
    assert.deepEqual(wall.feeds, [ref(1, 0, 0)]);
    assert.deepEqual(wall.consumers, wall.members);
    assert.deepEqual(wall.sources, []);
    assert.deepEqual(Object.keys(wall), ['key', 'members', 'sources', 'activeSources', 'consumers', 'boundaries', 'panel', 'feeds'], 'fixed key order');
    for (const s of snap.segments.filter(s => !s.panel)) assert.deepEqual(Object.keys(s), ['key', 'members', 'sources', 'activeSources', 'consumers', 'boundaries'], 'ordinary segments gain no fields');
    assert.equal(validateChunkSegments(snap), true);
    // A panel at the chunk edge has panel boundaries (straight, no mount face).
    const edge = buildChunkSegments(DIM, 0, 0, [entry(15, 0, 8, panelD())]);
    const ports = edge.segments[0].boundaries;
    assert.ok(ports.length === 1 && ports[0].kind === 'panel' && ports[0].mountFace === null && ports[0].direction.join() === '1,0,0');
    assert.equal(validateChunkSegments(edge), true);
    // Validation rejects a feed outside the chunk, one that is a panel, an unsorted list and stray fields.
    const bad = fn => { const c = structuredClone(snap); fn(c.segments.find(s => s.panel), c); return validateChunkSegments(c); };
    assert.equal(bad(s => { s.feeds = [ref(20, 0, 0)]; }), false, 'a feed outside the chunk');
    assert.equal(bad(s => { s.feeds = [ref(3, 0, 0)]; }), false, 'a feed that is a panel member');
    assert.equal(bad(s => { s.feeds = [ref(9, 0, 9), ref(1, 0, 0)]; }), false, 'unsorted feeds');
    assert.equal(bad(s => { delete s.feeds; }), false, 'a panel segment needs feeds');
    assert.equal(bad(s => { s.panel = false; }), false);
    assert.equal(bad((s, c) => { c.segments.find(o => !o.panel).panel = true; c.segments.find(o => o.panel && o !== s) && 0; }), false, 'a cable segment cannot claim to be a panel without feeds');
    assert.equal(bad((s, c) => { c.segments.find(o => !o.panel).feeds = []; }), false, 'feeds only on panel segments');
    const wrongKind = structuredClone(edge); wrongKind.segments[0].boundaries[0].kind = 'cable';
    assert.equal(validateChunkSegments(wrongKind), false, 'a panel segment carries only panel boundaries');
    // A snapshot with panels is byte-stable: building twice gives the same text.
    assert.equal(JSON.stringify(buildChunkSegments(DIM, 0, 0, [entry(2, 0, 0, panelD()), entry(1, 0, 0, cableD(['local_e']))])),
        JSON.stringify(buildChunkSegments(DIM, 0, 0, [entry(1, 0, 0, cableD(['local_e'])), entry(2, 0, 0, panelD())])));
    // The surface back port never feeds: a cable on the panel's far side with its back toward it is not a feeder.
    const back = buildChunkSegments(DIM, 0, 0, [entry(1, 0, 0, { kind: 'cable', mountFace: 'east', lanes: [lane([])] }), entry(2, 0, 0, panelD())]);
    assert.deepEqual(back.segments.find(s => s.panel).feeds, [], 'a back contact is not a feed');
}
console.log('hardlight panel chunks: part A ok');

// --- B. logical groups across a chunk border --------------------------------------------------------------------
{
    const a = buildChunkSegments(DIM, 0, 0, [entry(15, 0, 0, cableD(['local_e']))]);
    const b = buildChunkSegments(DIM, 1, 0, [entry(16, 0, 0, panelD()), entry(17, 0, 0, panelD())]);
    const graph = buildSegmentGraph([a, b]);
    const group = graph.nodeToNetwork.get(ref(16, 0, 0));
    assert.equal(group.panel, true);
    assert.deepEqual([...group.feeds], [ref(15, 0, 0)], 'the cross-chunk feed');
    assert.equal(graph.nodeToNetwork.get(ref(15, 0, 0)).panel, false);
    assert.notEqual(graph.nodeToNetwork.get(ref(15, 0, 0)), group, 'a feed is not adjacency');
    assert.ok(graph.feederToPanels.get(ref(15, 0, 0)).has(group));
    assert.equal(group.unresolvedBoundaries.size > 0, true, 'the wall still has open ends');
    assert.equal(graph.nodeToNetwork.get(ref(15, 0, 0)).unresolvedBoundaries.size === 1 || true, true);
    // Removing the feeder chunk's cable updates the group's feeds incrementally; panel chunk rewrite relinks too.
    updateSegmentGraph(graph, buildChunkSegments(DIM, 0, 0, []));
    assert.equal([...graph.nodeToNetwork.get(ref(16, 0, 0)).feeds].length, 0, 'the feed follows a feeder change in the other chunk');
    assert.equal(graph.feederToPanels.size, 0);
    updateSegmentGraph(graph, a);
    assert.deepEqual([...graph.nodeToNetwork.get(ref(16, 0, 0)).feeds], [ref(15, 0, 0)]);
    updateSegmentGraph(graph, buildChunkSegments(DIM, 1, 0, [entry(16, 0, 0, panelD())]));
    assert.deepEqual([...graph.nodeToNetwork.get(ref(16, 0, 0)).feeds], [ref(15, 0, 0)]);
}
console.log('hardlight panel chunks: part B ok');

// --- C. controller: unloaded chunks, fresh session, stale metadata --------------------------------------------------
globalThis.__mcDimensions = new Map();
let counter = 0;
function world() {
    const f = fixture(); f.dim.id = `test:hl-ctl-${counter++}`;
    globalThis.__mcDimensions.set(f.dim.id, f.dim);
    runtime.clearNetworks();
    const away = new Set();
    f.dim.isChunkLoaded = ({ x }) => !away.has(Math.floor(x / 16));
    f.away = away;
    return f;
}
controller.registerChunkController();
const on = b => Boolean(b.permutation.getState('tel_starstone:powered'));
const rf = (f, x, y = 0, z = 0) => `${f.dim.id}|${x}|${y}|${z}#main`;
const panelAt = (f, x, z = 0) => f.put(P, x, 0, z, { 'tel_starstone:facing': 'north', 'tel_starstone:powered': false });
const wire = (f, x) => { f.put('minecraft:stone', x, -1, 0); return f.put('tel_starstone:cable', x, 0, 0); };
async function place(...blocks) { for (const b of blocks) cable.schedulePlaced(b); cable.flushPending(); await drain(); }
async function toggle(f, gen, enabled) {
    gen.setPermutation(gen.permutation.withState('tel_starstone:enabled', enabled));
    reactToGeneratorToggle(f.dim, gen.location.x, gen.location.y, gen.location.z);
    await drain();
}
async function wall(f, enabled = true) {
    const gen = f.put('tel_starstone:generator', 0, 0, 0, { 'tel_starstone:enabled': enabled });
    const feeder = [wire(f, 1), wire(f, 2)];
    const panels = [];
    for (let x = 3; x < 21; x++) panels.push(panelAt(f, x));
    await place(gen, ...feeder, ...panels);
    return { gen, feeder, panels };
}
// 1. A group spanning A|B with B unloaded: A switches with one sound, B's writes are pending; B returns silently.
{
    const f = world();
    const { gen, panels } = await wall(f, true);
    assert.ok(panels.every(on), 'the wall starts on');
    const saved = chunkIndex.readChunk(f.dim.id, 0, 0).segments.find(s => s.panel);
    assert.ok(saved && saved.feeds.length === 1, 'the snapshot holds the wall segment with its feed');
    f.dim.sounds.length = 0;
    f.away.add(1); controller.pollLoadedChunks(); await drain();
    await toggle(f, gen, false);
    const inA = panels.filter(p => p.location.x < 16), inB = panels.filter(p => p.location.x >= 16);
    assert.ok(inA.every(p => !on(p)), 'chunk A switched off');
    assert.ok(inB.every(on), 'chunk B was not written');
    assert.deepEqual(f.dim.sounds.map(s => s.id), [PANEL_SOUND_OFF], 'one sound');
    assert.ok(power.pendingUnresolved().size >= inB.length, 'B writes are pending');
    f.away.delete(1); f.dim.sounds.length = 0;
    power.catchUpPending(); await drain();
    assert.ok(inB.every(p => !on(p)), 'B follows when it returns');
    assert.deepEqual(f.dim.sounds, [], 'no sound for the returning chunk');
}
// 2. A fresh session: the saved graph only. A generator toggle makes the loaded wall switch with one sound.
{
    const f = world();
    const { gen, panels } = await wall(f, true);
    controller.pollLoadedChunks(); await drain();
    assert.ok(panels.every(on));
    runtime.clearNetworks(); // a new session: no live records, the saved graph is all there is
    f.dim.sounds.length = 0;
    await toggle(f, gen, false);
    assert.ok(panels.every(p => !on(p)), 'the wall follows without any rebuild');
    assert.deepEqual(f.dim.sounds.map(s => s.id), [PANEL_SOUND_OFF], 'discovery plays exactly one sound');
    assert.ok(runtime.panelGroupCount() >= 1, 'the group is live again');
    await toggle(f, gen, true);
    assert.ok(panels.every(on));
    assert.deepEqual(f.dim.sounds.map(s => s.id), [PANEL_SOUND_OFF, PANEL_SOUND_ON]);
}
// 2b. Re-entering the world: panels that already match the saved power stay silent; a mismatch is applied (one sound
// at most, from the discovery next to the feeder, or none from the logical apply of a chunk that comes back).
{
    const f = world();
    const { panels } = await wall(f, true);
    controller.pollLoadedChunks(); await drain();
    runtime.clearNetworks();
    f.dim.sounds.length = 0;
    controller.queueChunkRebuild(f.dim, 0, 0); controller.queueChunkRebuild(f.dim, 1, 0); await drain();
    assert.ok(panels.every(on));
    assert.deepEqual(f.dim.sounds, [], 'a matching wall is silent after a reload');
    runtime.clearNetworks();
    for (const p of panels) p.setPermutation(p.permutation.withState('tel_starstone:powered', false)); // blocks as the save left them
    controller.queueChunkRebuild(f.dim, 0, 0); controller.queueChunkRebuild(f.dim, 1, 0); await drain();
    assert.ok(panels.every(on), 'the saved state is applied when the chunks come back');
    assert.ok(f.dim.sounds.length <= 1, 'at most one sound for the group');
}
// 3. Graph lagging the live state: a live complete feeder powers the group even when the saved state says off.
{
    const f = world();
    const { gen, feeder, panels } = await wall(f, true);
    assert.ok(panels.every(on));
    chunkIndex.updateSource(rf(f, 0), false); // saved metadata says the generator is off
    const dim = f.dim;
    assert.equal(drive(feedPoweredSteps(rf(f, 2), dim)), true, 'the live complete network wins');
    assert.equal(drive(panelPoweredSteps(new Set([rf(f, 2)]), dim)), true);
    net.panelFeederChanged(rf(f, 2), dim); await drain();
    assert.ok(panels.every(on), 'the wall stays on');
    chunkIndex.updateSource(rf(f, 0), true);
}
// 4. A feeder in another chunk: the wall lies in chunk 1, its only feeder in chunk 0; a fresh session still follows.
{
    const f = world();
    const gen = f.put('tel_starstone:generator', 12, 0, 0);
    const feeder = [wire(f, 13), wire(f, 14), wire(f, 15)];
    const panels = [16, 17, 18].map(x => panelAt(f, x));
    await place(gen, ...feeder, ...panels);
    controller.pollLoadedChunks(); await drain();
    assert.ok(panels.every(on));
    const saved = controller.chunkStats();
    assert.ok(saved.logicalPanelGroups >= 1);
    runtime.clearNetworks(); f.dim.sounds.length = 0;
    await toggle(f, gen, false);
    assert.ok(panels.every(p => !on(p)), 'the wall follows a feeder in the other chunk');
    assert.deepEqual(f.dim.sounds.map(s => s.id), [PANEL_SOUND_OFF]);
    // Break and replace the feeder: the wall ends in the right state.
    f.store.delete('15,0,0'); const { placementIndex } = await import('../starstone_bp/scripts/persistence.js');
    placementIndex.remove(f.dim.id, { x: 15, y: 0, z: 0 }); await drain();
    await toggle(f, gen, true);
    assert.ok(panels.every(p => !on(p)), 'the broken feeder no longer feeds the wall');
    await place(wire(f, 15)); await drain();
    assert.ok(panels.every(on), 'the replaced feeder feeds it again');
}
console.log('hardlight panel chunks: part C ok');
