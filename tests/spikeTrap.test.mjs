// Spike Trap: shared beat, front-cell rule, damage step, kill credit choice and network topology
// (docs/TRAPS.md).
import assert from 'node:assert/strict';
import { fixture, drain } from './runtimeFixture.mjs';
const { beatOf, strikesAt, nextSetting, changesSetting, frontOf, frontRule, overlapsCell, PERIODS, SPIKE_DAMAGE } =
    await import('../starstone_bp/scripts/timedDevices.js');
const { queueHit, flushHits, hitOptions, queuedHitCount } = await import('../starstone_bp/scripts/damageStep.js');
const { newestCredit } = await import('../starstone_bp/scripts/killCredit.js');
const { machineDescriptor, descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const { buildChunkSegments, validateChunkSegments } = await import('../starstone_bp/scripts/chunkIndex.js');
const { wrapFaces } = await import('../starstone_bp/scripts/cornerTopology.js');

// --- Beat: six settings, magenta on the beat, yellow half a period later -------------------------
assert.deepEqual(PERIODS, [20, 40, 80]);
assert.deepEqual(beatOf(0), { period: 20, offset: 0 }, 'magenta quick');
assert.deepEqual(beatOf(2), { period: 80, offset: 0 }, 'magenta slow');
assert.deepEqual(beatOf(3), { period: 20, offset: 10 }, 'yellow quick');
assert.deepEqual(beatOf(5), { period: 80, offset: 40 }, 'yellow slow');
const strikeTicks = setting => Array.from({ length: 160 }, (_, t) => t).filter(t => strikesAt(t, setting));
assert.deepEqual(strikeTicks(0), [0, 20, 40, 60, 80, 100, 120, 140]);
assert.deepEqual(strikeTicks(4), [20, 60, 100, 140], 'yellow normal: half a period after magenta normal');
for (const t of strikeTicks(2)) assert.ok(strikesAt(t, 0) && strikesAt(t, 1), 'equal phase: slow beats coincide with faster ones');
for (const t of strikeTicks(3)) assert.ok(!strikesAt(t, 0), 'magenta and yellow quick never coincide');
assert.deepEqual([0, 1, 2, 3, 4, 5].map(nextSetting), [1, 2, 3, 4, 5, 0], 'one cycle of six');
assert.equal(changesSetting('North', 'east'), true, 'a casing face changes the setting (engine Direction is capitalised)');
assert.equal(changesSetting('East', 'east'), false, 'the spike face does not');
assert.equal(SPIKE_DAMAGE, 4, 'owner 2026-11-29');

// --- Front cell ----------------------------------------------------------------------------------
assert.deepEqual(frontOf({ x: 1, y: 2, z: 3 }, 'north'), { x: 1, y: 2, z: 2 });
assert.deepEqual(frontOf({ x: 1, y: 2, z: 3 }, 'down'), { x: 1, y: 1, z: 3 });
assert.equal(frontRule({ air: true }), 'open');
assert.equal(frontRule({ liquid: true }), 'open', 'water stays, spikes go through');
assert.equal(frontRule({ washable: true, liquidBlocking: false, holdsLiquid: false }), 'pop', 'torch, crop');
assert.equal(frontRule({ washable: false, liquidBlocking: false, holdsLiquid: false }), 'pop',
    'flower: not washable per the API, but water flows into it (probe v1 failure)');
assert.equal(frontRule({ washable: false, liquidBlocking: true, holdsLiquid: false }), 'blocked', 'stone');
assert.equal(frontRule({ washable: false, liquidBlocking: false, holdsLiquid: true }), 'blocked', 'waterloggable fence');
const cell = { x: 0, y: 0, z: 0 };
assert.ok(overlapsCell({ center: { x: 0.5, y: 0.9, z: 0.5 }, extent: { x: 0.3, y: 0.9, z: 0.3 } }, cell), 'zombie standing in it');
assert.ok(overlapsCell({ center: { x: 0.5, y: 1.9, z: 0.5 }, extent: { x: 0.3, y: 0.95, z: 0.3 } }, cell), 'head-height trap: legs reach down');
assert.ok(!overlapsCell({ center: { x: 1.9, y: 0.9, z: 0.5 }, extent: { x: 0.3, y: 0.9, z: 0.3 } }, cell), 'neighbour cell');

// --- Damage step: one combined hit per entity ----------------------------------------------------
const hits = [];
const mob = (id) => ({ id, isValid: true, applyDamage(amount, options) { hits.push({ id, amount, options }); return true; } });
const player = { id: 'p1', isValid: true };
const zombie = mob('z'), cow = mob('c'), owner = { ...mob('p1') };
for (let i = 0; i < 6; i++) queueHit(zombie, 3, player);
queueHit(cow, 3, undefined);
queueHit(owner, 3, player);
assert.equal(queuedHitCount(), 3);
flushHits();
assert.equal(queuedHitCount(), 0);
assert.deepEqual(hits.find(h => h.id === 'z'), { id: 'z', amount: 18, options: { cause: 'entityAttack', damagingEntity: player } },
    'six traps on one zombie: one 18-damage credited hit');
assert.deepEqual(hits.find(h => h.id === 'c').options, { cause: 'contact' }, 'no credit: environmental hit');
assert.deepEqual(hits.find(h => h.id === 'p1').options, { cause: 'contact' }, 'the credited player is not their own attacker');
assert.deepEqual(hitOptions('z', undefined), { cause: 'contact' });

// --- Kill credit: newest generator credit among the network's sources --------------------------
const credits = new Map([['d|0|0|0', { p: 'old', t: 1 }], ['d|5|0|0', { p: 'new', t: 9 }], ['d|9|9|9', { p: 'elsewhere', t: 99 }]]);
assert.equal(newestCredit(['d|0|0|0#main', 'd|5|0|0#main', 'd|7|0|0#main'], credits).p, 'new');
assert.equal(newestCredit(['d|7|0|0#main'], credits), undefined, 'redstone input only: nobody');

// --- Topology: a full-cube consumer powered only through its back (owner 2026-11-30) ----------------
// The back (opposite the working face) behaves like a conduit end; no other face connects, nothing wraps,
// and with one port a trap never carries power between two neighbours.
const d = machineDescriptor({ workFace: 'east', powered: false });
assert.equal(d.kind, 'machine');
assert.equal(d.mountFace, undefined);
assert.deepEqual([...d.lanes[0].ports], ['world_west'], 'one port: the back');
assert.deepEqual(wrapFaces(d), [], 'wraps no edge, like a conduit');

// Fed through a conduit: a generator against the trap would itself wrap the trap's edges (generator rule).
const f = fixture(); f.dim.id = 'test:spike-trap';
const source = f.put('tel_starstone:generator', -1, 1, 0);
f.put('tel_starstone:conduit', 0, 1, 0, { 'minecraft:facing_direction': 'west' });                    // axis x
const trap = f.put('tel_starstone:spike_trap', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'tel_starstone:setting': 0 });  // back west
assert.equal(descriptorForBlock(trap).kind, 'machine');
f.put('minecraft:stone', 2, 0, 0);
f.put('tel_starstone:cable', 2, 1, 0, { 'minecraft:block_face': 'up', 'tel_starstone:connections': 8 });  // floor cable in front
f.put('tel_starstone:cable', 1, 2, 0, { 'minecraft:block_face': 'up' });                              // on the trap's top
f.put('tel_starstone:lamp', 1, 1, 1, { 'minecraft:block_face': 'south' });                            // on the trap's south side
let promise = discoverNetwork(source);
await drain();
let live = await promise;
const ref = (x, y, z) => `${f.dim.id}|${x}|${y}|${z}#main`;
assert.ok(live.nodes.has(ref(1, 1, 0)), 'a conduit behind the trap feeds it');
assert.ok(live.consumers.has(ref(1, 1, 0)), 'the trap is a consumer');
assert.ok(!live.nodes.has(ref(1, 2, 0)), 'a cable on the trap top does not join');
assert.ok(!live.nodes.has(ref(1, 1, 1)), 'a lamp on a trap side does not join');
assert.ok(!live.nodes.has(ref(2, 1, 0)), 'a cable in front of the working face does not join');

// A device mounted ON the back joins; one on the working face stays apart.
const g = fixture(); g.dim.id = 'test:spike-trap-mounted';
const gen2 = g.put('tel_starstone:generator', 0, 2, 0);
g.put('tel_starstone:spike_trap', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'tel_starstone:setting': 0 });
g.put('tel_starstone:lamp', 0, 1, 0, { 'minecraft:block_face': 'west' });   // on the back, below the generator
g.put('tel_starstone:lamp', 2, 1, 0, { 'minecraft:block_face': 'east' });   // on the working face
promise = discoverNetwork(gen2);
await drain();
live = await promise;
assert.ok(live.nodes.has(`${g.dim.id}|0|1|0#main`), 'a lamp on the back reaches the generator');
assert.ok(live.consumers.has(`${g.dim.id}|1|1|0#main`), 'a device mounted on the back feeds the trap');
assert.ok(!live.nodes.has(`${g.dim.id}|2|1|0#main`), 'a lamp on the working face stays apart');

// A cable arm beside the back, pointing into it, joins (the conduit-end rule).
const b = fixture(); b.dim.id = 'test:spike-trap-beside';
const gen4 = b.put('tel_starstone:generator', -1, 1, 0);
b.put('tel_starstone:spike_trap', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'tel_starstone:setting': 0 });
b.put('minecraft:stone', 0, 0, 0);
b.put('tel_starstone:cable', 0, 1, 0, { 'minecraft:block_face': 'up', 'tel_starstone:connections': 10 });  // floor cable, arms west + east
promise = discoverNetwork(gen4);
await drain();
live = await promise;
assert.ok(live.consumers.has(`${b.dim.id}|1|1|0#main`), 'a floor cable pointing into the back feeds the trap');

// A generator at the trap's side does not feed it.
const s = fixture(); s.dim.id = 'test:spike-trap-side';
const gen5 = s.put('tel_starstone:generator', 1, 1, 1);
s.put('tel_starstone:spike_trap', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'tel_starstone:setting': 0 });
promise = discoverNetwork(gen5);
await drain();
live = await promise;
assert.ok(!live.nodes.has(`${s.dim.id}|1|1|0#main`), 'a generator at the side does not feed the trap');

// The trap facing the generator takes no power from it.
const h = fixture(); h.dim.id = 'test:spike-trap-facing';
const gen3 = h.put('tel_starstone:generator', 0, 1, 0);
h.put('tel_starstone:spike_trap', 1, 1, 0, { 'minecraft:facing_direction': 'east', 'tel_starstone:setting': 0 });
promise = discoverNetwork(gen3);
await drain();
live = await promise;
assert.ok(!live.nodes.has(`${h.dim.id}|1|1|0#main`), 'working face toward the generator: no contact');

// Saved chunk segments with a trap validate (kind "machine", boundary ports, consumer list).
const entries = [
    { location: { x: 0, y: 1, z: 0 }, descriptor: descriptorForBlock(source) },
    { location: { x: 1, y: 1, z: 0 }, descriptor: descriptorForBlock(trap) },
    { location: { x: 15, y: 1, z: 0 }, descriptor: machineDescriptor({ workFace: 'west' }) },  // back east
];
const snapshot = buildChunkSegments(f.dim.id, 0, 0, entries);
assert.ok(validateChunkSegments(snapshot), 'segments with traps validate');
const boundary = snapshot.segments.flatMap(s => s.boundaries).filter(p => p.ref.includes('|15|1|0'));
assert.ok(boundary.some(p => p.direction[0] === 1 && p.kind === 'machine'), 'a trap at the chunk edge exports its back contact');
assert.ok(snapshot.segments.some(s => s.consumers.includes(`${f.dim.id}|1|1|0#main`)), 'trap listed as consumer');

// --- Retracted spikes stay inside the trap cell (owner 2026-11-30: bases showed 2 px out of the back face) ---------
// Model space per orientation (tools/make_timed_devices.py): the trap cell along its axis, the rest pose is retracted.
{
    const { readFileSync } = await import('node:fs');
    const geo = JSON.parse(readFileSync('starstone_rp/models/entity/spike_trap.geo.json', 'utf8'))['minecraft:geometry'];
    const cell = { horizontal: [2, 8, 24], up: [1, -16, 0], down: [1, 16, 32] };  // [axis index, min, max]
    const rad = d => d * Math.PI / 180;
    const turn = (p, pivot, [rx, ry, rz]) => {  // small tilts: either rotation order and sign stays well inside
        let [x, y, z] = p.map((v, i) => v - pivot[i]);
        [y, z] = [y * Math.cos(rad(rx)) - z * Math.sin(rad(rx)), y * Math.sin(rad(rx)) + z * Math.cos(rad(rx))];
        [x, z] = [x * Math.cos(rad(ry)) + z * Math.sin(rad(ry)), -x * Math.sin(rad(ry)) + z * Math.cos(rad(ry))];
        [x, y] = [x * Math.cos(rad(rz)) - y * Math.sin(rad(rz)), x * Math.sin(rad(rz)) + y * Math.cos(rad(rz))];
        return [x + pivot[0], y + pivot[1], z + pivot[2]];
    };
    for (const g of geo) {
        const orient = g.description.identifier.split('_').pop();
        const [axis, lo, hi] = cell[orient];
        for (const bone of g.bones) for (const cube of bone.cubes || []) {
            for (const corner of [0, 1, 2, 3, 4, 5, 6, 7]) {
                const p = cube.origin.map((o, i) => o + ((corner >> i) & 1 ? cube.size[i] : 0));
                const v = turn(p, bone.pivot, bone.rotation || [0, 0, 0])[axis];
                assert.ok(v > lo + 0.05 && v < hi - 0.05, `${orient} ${bone.name}: retracted corner at ${v.toFixed(2)} outside ${lo}..${hi}`);
            }
        }
    }
}

console.log('spike trap: ok');
