// Hologram Pedestal, network side (docs/HOLOGRAM.md): a floor-only consumer with a FIXED mount face
// (constants.js FIXED_MOUNT_FACE) that follows the Lamp's rules everywhere: descriptor, live walk, break split, support,
// pistons, chunk segments, outer-edge wraps. The display and the item are tested in hologramPedestal.test.mjs.
import assert from 'node:assert/strict';
import { mc, fixture, drain } from './runtimeFixture.mjs';
const { HOLOGRAM_PEDESTAL_ID, KIND_BY_ID, SURFACE_IDS, CORE_ELECTRICAL_IDS, FIXED_MOUNT_FACE, mountFaceOf } =
    await import('../starstone_bp/scripts/constants.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { isFaceSupportValid, supportBlock } = await import('../starstone_bp/scripts/support.js');
const { describePistonBlock } = await import('../starstone_bp/scripts/pistonController.js');
const { buildChunkSegments, validateChunkSegments } = await import('../starstone_bp/scripts/chunkIndex.js');
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const { configureDeviceSwitch } = await import('../starstone_bp/scripts/networkEvents.js');
const { handleElectricalBreak } = await import('../starstone_bp/scripts/electricalBreak.js');

const ID = 'tel_starstone:hologram_pedestal';
const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
const powered = block => block.permutation.getState('tel_starstone:powered');
const names = descriptor => [...descriptor.lanes[0].ports].sort();

// --- Constants -------------------------------------------------------------------------------------------
assert.equal(HOLOGRAM_PEDESTAL_ID, ID);
assert.equal(KIND_BY_ID[ID], 'consumer');
assert.ok(SURFACE_IDS.has(ID) && CORE_ELECTRICAL_IDS.includes(ID), 'engine break filter and surface set know it');
assert.equal(FIXED_MOUNT_FACE[ID], 'up');
const perm = (states, id = ID) => ({ type: { id }, getState: key => states[key] });
assert.equal(mountFaceOf(perm({ 'tel_starstone:setting': 3 })), 'up', 'no mount state: the fixed face');
assert.equal(mountFaceOf(perm({ 'minecraft:block_face': 'north' }, 'tel_starstone:lamp')), 'north', 'a Lamp keeps its own face');
assert.equal(mountFaceOf({ getState: () => undefined }), undefined);

// --- Descriptor: a Lamp-shaped consumer; the back contact over a Generator, a vertical Conduit, an up-facing trap ---
{
    runtime.clearNetworks();
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    const pedestal = f.put(ID, 0, 0, 0);
    const lamp = f.put('tel_starstone:lamp', 5, 0, 0, { 'minecraft:block_face': 'up' });
    f.put('minecraft:stone', 5, -1, 0);
    const d = descriptorForBlock(pedestal);
    assert.equal(d.kind, 'consumer');
    assert.equal(d.mountFace, 'up');
    assert.deepEqual(d, descriptorForBlock(lamp), 'same descriptor as a Lamp on the floor');
    assert.deepEqual(names(d), ['world_east', 'world_north', 'world_south', 'world_west'], 'four tangent ports, no back over stone');
    for (const [below, states] of [['tel_starstone:generator', {}], ['tel_starstone:conduit', { 'minecraft:facing_direction': 'up' }],
        ['tel_starstone:spike_trap', { 'minecraft:facing_direction': 'up' }]]) {
        f.put(below, 0, -1, 0, states);
        assert.ok(names(descriptorForBlock(pedestal)).includes('back'), `${below} below gives a back contact`);
    }
    f.put('tel_starstone:conduit', 0, -1, 0, { 'minecraft:facing_direction': 'north' });
    assert.ok(!names(descriptorForBlock(pedestal)).includes('back'), 'a sideways Conduit gives none');
}

// --- Live network: Generator, floor cable, pedestal, pedestal ----------------------------------------------
{
    runtime.clearNetworks();
    const f = fixture();
    for (let x = 1; x <= 3; x++) f.put('minecraft:stone', x, -1, 0);
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    const wire = await placed(f.put('tel_starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'up' }));
    // The power writer tells the pedestal when its state flips (the hologram follows the power).
    const switches = [];
    configureDeviceSwitch({ typeId: ID, switched: (block, on) => switches.push(`${block.location.x}:${on}`) });
    const first = await placed(f.put(ID, 2, 0, 0));
    const second = await placed(f.put(ID, 3, 0, 0, { 'tel_starstone:setting': 5 }));
    assert.deepEqual(switches.sort(), ['2:true', '3:true'], 'both pedestals were switched on by the writer');
    assert.equal(powered(first), true, 'the pedestal next to the cable lights');
    assert.equal(powered(second), true, 'the next pedestal lights through it');
    assert.equal(second.permutation.getState('tel_starstone:setting'), 5, 'power writes keep the setting');
    assert.ok(wire.permutation.getState('tel_starstone:connections') > 0);

    // Breaking the middle one splits the row (handleElectricalBreak, the engine-filtered break path).
    const brokenBlockPermutation = first.permutation;
    f.store.delete('2,0,0');
    handleElectricalBreak({ block: f.dim.getBlock({ x: 2, y: 0, z: 0 }), dimension: f.dim, brokenBlockPermutation });
    await drain(); await drain();
    assert.equal(powered(second), false, 'cut off from the Generator, dark');
    assert.ok(switches.includes('3:false'), 'the writer reports the pedestal going dark');

    // Breaking the support drops the pedestal and the one behind it goes dark again.
    const third = await placed(f.put(ID, 2, 0, 0));
    assert.equal(powered(second), true, 'restored through the new pedestal');
    f.store.delete('2,-1,0');
    cable.scheduleAffected(f.dim.getBlock({ x: 2, y: -1, z: 0 }));
    cable.flushPending(); await drain();
    assert.equal(f.dim.getBlock({ x: 2, y: 0, z: 0 }).typeId, 'minecraft:air', 'unsupported pedestal drops');
    assert.equal(powered(second), false);
    assert.equal(third.isValid, true);
}

// --- A pedestal joins two networks (Lamp behaviour) ----------------------------------------------------------
{
    runtime.clearNetworks();
    const f = fixture();
    for (let x = 1; x <= 5; x++) f.put('minecraft:stone', x, -1, 0);
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    await placed(f.put('tel_starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'up' }));
    const far = await placed(f.put('tel_starstone:cable', 4, 0, 0, { 'minecraft:block_face': 'up' }));
    const end = await placed(f.put('tel_starstone:lamp', 5, 0, 0, { 'minecraft:block_face': 'up' }));
    assert.equal(powered(far), false, 'the far cable is its own, unpowered network');
    assert.equal(powered(end), false);
    await placed(f.put(ID, 2, 0, 0));
    assert.equal(powered(far), false, 'one cell short of the far cable');
    await placed(f.put(ID, 3, 0, 0));
    assert.equal(powered(far), true, 'two pedestals bridge the gap, as two Lamps would');
    assert.equal(powered(end), true);
}

// --- Support: nothing Starstone mounts on it; the support below is the mount -------------------------------
{
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    const pedestal = f.put(ID, 0, 0, 0);
    for (const face of ['up', 'down', 'north', 'south', 'east', 'west']) {
        assert.equal(isFaceSupportValid(pedestal, face), false, `no support on ${face}`);
    }
    assert.equal(supportBlock(pedestal).typeId, 'minecraft:stone', 'the support is the block below');
}

// --- The surface placement hook: the cell below decides, whatever face was clicked ------------------------------
{
    const defs = new Map();
    mc.system.beforeEvents = { startup: { subscribe(cb) { cb({ blockComponentRegistry: { registerCustomComponent(id, d) { defs.set(id, d); } } }); } } };
    cable.registerCableComponent();
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    const placing = (face, at) => ({ face, cancel: false, block: f.dim.getBlock(at), dimension: f.dim, player: { getRotation: () => ({ x: 0, y: 0 }) },
        permutationToPlace: mc.BlockPermutation.resolve(ID, { 'tel_starstone:setting': 0, 'tel_starstone:powered': false }) });
    for (const face of ['North', 'Up', 'West']) {
        const ok = placing(face, { x: 0, y: 0, z: 0 });
        defs.get('tel_starstone:surface').beforeOnPlayerPlace(ok);
        assert.equal(ok.cancel, false, `${face} click over stone: allowed`);
        const bad = placing(face, { x: 6, y: 0, z: 6 });
        defs.get('tel_starstone:surface').beforeOnPlayerPlace(bad);
        assert.equal(bad.cancel, true, `${face} click over air: cancelled (the cell below is checked, not the clicked side)`);
    }
    // A Lamp still checks behind the clicked face.
    const lamp = { face: 'North', cancel: false, block: f.dim.getBlock({ x: 0, y: 0, z: 0 }), dimension: f.dim, player: { getRotation: () => ({ x: 0, y: 0 }) },
        permutationToPlace: mc.BlockPermutation.resolve('tel_starstone:lamp', { 'tel_starstone:powered': false }) };
    defs.get('tel_starstone:surface').beforeOnPlayerPlace(lamp);
    assert.equal(lamp.cancel, true, 'a Lamp on a north click needs a support to the south: none');
}

// --- Pistons: it cannot be pushed; the block below moving pops it -----------------------------------------
{
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    const pedestal = f.put(ID, 0, 0, 0);
    const info = describePistonBlock(pedestal);
    assert.equal(info.identity, `${ID}|up`);
    assert.equal(info.supports.length, 1);
    assert.deepEqual(info.supports[0].position, { x: 0, y: -1, z: 0 });
    assert.equal(info.supports[0].valid(f.dim.getBlock({ x: 0, y: -1, z: 0 })), true);
    assert.equal(info.supports[0].valid(f.dim.getBlock({ x: 9, y: 9, z: 9 })), false);
}

// --- Chunk segments: a pedestal at the chunk edge meets a floor cable over the border ------------------------------
{
    const dimId = 'minecraft:overworld';
    const e = (x, y, z, block) => ({ location: { x, y, z }, descriptor: descriptorForBlock(block) });
    const f = fixture();
    const pedestal = f.put(ID, 15, 0, 0);
    const wire = f.put('tel_starstone:cable', 16, 0, 0, { 'minecraft:block_face': 'up' });
    f.put('minecraft:stone', 15, -1, 0); f.put('minecraft:stone', 16, -1, 0);
    const left = buildChunkSegments(dimId, 0, 0, [e(15, 0, 0, pedestal)]);
    const right = buildChunkSegments(dimId, 1, 0, [e(16, 0, 0, wire)]);
    assert.equal(validateChunkSegments(left), true);
    assert.equal(validateChunkSegments(right), true);
    const east = left.segments[0].boundaries.find(p => p.direction.join() === '1,0,0');
    assert.ok(east, 'the pedestal reaches east over the chunk border');
    assert.deepEqual([east.destination, east.kind, east.mountFace], [[1, 0], 'consumer', 'up']);
    const west = right.segments[0].boundaries.find(p => p.direction.join() === '-1,0,0');
    assert.ok(west && west.destination.join() === '0,0', 'reciprocal port on the cable side');
}

// --- Outer-edge wrap (Lamp parity, owner decision D8): a cable on the side of the block below meets the pedestal ----
{
    const f = fixture(); f.dim.id = 'test:pedestal-edge';
    f.put('minecraft:stone', 0, 0, 0);
    const source = f.put('tel_starstone:generator', 1, -1, 0);
    const wire = f.put('tel_starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'east' });
    const pedestal = f.put(ID, 0, 1, 0);
    cable.scheduleAffected(wire); cable.scheduleAffected(pedestal); cable.flushPending(); cable.flushPending();
    const promise = discoverNetwork(source); await drain();
    assert.ok((await promise).nodes.has(`${f.dim.id}|0|1|0#main`), 'generator -> wall cable -> pedestal around the outside edge');
}
console.log('hologram pedestal network ok');
