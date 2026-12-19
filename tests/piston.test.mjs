import assert from 'node:assert/strict';
import { mc, fixture, drain } from './runtimeFixture.mjs';
const definitions = new Map();
mc.system.beforeEvents = {startup:{subscribe(cb) { cb({blockComponentRegistry:{
    registerCustomComponent(id, definition) { definitions.set(id, definition); }
}, itemComponentRegistry:{ registerCustomComponent() {} }}); }}};
globalThis.__mcDimensions = new Map();
await import('../starstone_bp/scripts/main.js');
const { describePistonBlock } = await import('../starstone_bp/scripts/pistonController.js');
const { PISTON_AXES, isPending } = await import('../starstone_bp/scripts/pistonRepair.js');
const { placementIndex } = await import('../starstone_bp/scripts/persistence.js');
const { discoverAllLanes } = await import('../starstone_bp/scripts/networkController.js');
const cableController = await import('../starstone_bp/scripts/cableComponent.js');
const { faceSetStates } = await import('../starstone_bp/scripts/innerCorner.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
const { chunkIndex } = await import('../starstone_bp/scripts/chunkIndex.js');

let serial = 0;
function setup() {
    runtime.clearNetworks();
    const f = fixture();
    f.dim.id = `test:piston-${serial++}`;
    globalThis.__mcDimensions.set(f.dim.id, f.dim);
    const commands = [];
    const run = f.dim.runCommand;
    f.dim.runCommand = command => { commands.push(command); return run(command); };
    return {...f, commands};
}
const support = () => definitions.get('tel_starstone:piston_support');
// The engine's neighbour event: the cell on `direction` changed from `before` to `after` (the world already shows `after`).
function neighbour(f, block, direction, before, after, more = []) {
    support().onNeighborChanged({ block: f.dim.getBlock(block.location), dimension: f.dim, getChanges: () =>
        [{ direction, previousPermutation: { type: { id: before } }, blockPermutation: { type: { id: after } } }, ...more] });
}
function fire(f, positions, {origin={x:-1,y:-1,z:0}, facing=4, expanding=true}={}) {
    const piston = {isMoving:false, getAttachedBlocksLocations:() => positions};
    const block = f.put('minecraft:piston',origin.x,origin.y,origin.z,{facing_direction:facing});
    block.getComponent = () => piston;
    for (const callback of globalThis.__mcWorldSubscribers.pistonActivate || []) {
        callback({dimension:f.dim, block, piston, isExpanding:expanding});
    }
}
async function discover(block) {
    cableController.schedulePlaced(block); cableController.flushPending(); await drain();
    const work=discoverAllLanes(block); await drain(); await work; await drain();
}
function indexed(f, p) { return placementIndex.positionsInChunk(f.dim.id,Math.floor(p.x/16),Math.floor(p.z/16))
    .some(q=>q.x===p.x && q.y===p.y && q.z===p.z); }

// The calibrated map is part of the public adapter, with no inferred reversals.
assert.deepEqual(PISTON_AXES, [{x:0,y:-1,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1},
    {x:0,y:0,z:-1},{x:1,y:0,z:0},{x:-1,y:0,z:0}]);

// A piston head that replaces the support pops the cable once (departure), and the network splits.
{
    const f=setup();
    const source=f.put('tel_starstone:generator',-1,0,0);
    const cable=f.put('tel_starstone:cable',0,0,0);
    f.put('minecraft:stone',0,-1,0);
    const lamp=f.put('tel_starstone:lamp',1,0,0); f.put('minecraft:stone',1,-1,0);
    await discover(source);
    assert.equal(lamp.permutation.getState('tel_starstone:powered'),true);
    f.put('minecraft:piston_arm_collision',0,-1,0);
    neighbour(f,cable,'Down','minecraft:stone','minecraft:piston_arm_collision');
    neighbour(f,cable,'Down','minecraft:stone','minecraft:piston_arm_collision'); // a duplicate event
    fire(f,[{x:0,y:-1,z:0},{x:1,y:-1,z:0}]);
    await drain();
    assert.equal(f.dim.getBlock(cable.location).typeId,'minecraft:air');
    assert.equal(f.commands.filter(c=>c.includes('setblock 0 0 0 air destroy')).length,1);
    assert.equal(indexed(f,cable.location),false);
    assert.equal(lamp.permutation.getState('tel_starstone:powered'),false,'support motion splits electrical network');
    assert.equal(runtime.networkIdOf(`${f.dim.id}|0|0|0#main`),undefined);
    assert.equal(runtime.invariantHolds(),true);
    assert.equal(isPending(f.dim,{x:0,y:0,z:0}),false,'the piston job released its cells');
}

// A valid block that takes the place of the pushed support still pops the device (vanilla dust and torch parity).
for (const id of ['cable','bridge','lamp','redstone_input','redstone_output']) {
    const f=setup();
    const block=f.put(`tel_starstone:${id}`,0,0,0); f.put('minecraft:stone',0,-1,0);
    neighbour(f,block,'Down','minecraft:stone','minecraft:moving_block');
    await drain();
    assert.equal(f.dim.getBlock(block.location).typeId,'minecraft:air',`${id}: popped although stone stands below again`);
    assert.equal(f.commands.filter(c=>c.includes('setblock 0 0 0 air destroy')).length,1,id);
}

// An inner corner's selected support departing pops the whole device, even if another pair could remain.
{
    const f=setup();
    const block=f.put('tel_starstone:inner_corner',0,0,0,faceSetStates('up_north').states);
    f.put('minecraft:stone',0,-1,0); f.put('minecraft:stone',0,0,1);
    f.put('minecraft:moving_block',0,-1,0);
    neighbour(f,block,'Down','minecraft:stone','minecraft:moving_block');
    f.put('minecraft:stone',0,-1,0);
    await drain();
    assert.equal(f.dim.getBlock(block.location).typeId,'minecraft:air');
    assert.equal(f.commands.length,1);
}

// Any other support loss only schedules the refresh, which decides (an inner corner may shrink or pop): one removal in all.
{
    const f=setup();
    const block=f.put('tel_starstone:inner_corner',0,0,0,faceSetStates('up_north').states);
    f.put('minecraft:stone',0,-1,0); f.put('minecraft:stone',0,0,1);
    f.store.delete('0,-1,0');
    neighbour(f,block,'Down','minecraft:stone','minecraft:air');
    await drain();
    assert.equal(f.commands.filter(c=>c.includes('setblock 0 0 0 air destroy')).length,1,'the refresh removes it once, not the neighbour handler as well');
}

// Losing one of three supports only schedules the refresh: the corner shrinks and stays (no removal command).
{
    const f=setup();
    const block=f.put(faceSetStates('up_south_east').id,0,0,0,faceSetStates('up_south_east').states);
    for (const p of [[0,-1,0],[0,0,1],[1,0,0]]) f.put('minecraft:stone',...p);
    f.store.delete('1,0,0');
    neighbour(f,block,'East','minecraft:stone','minecraft:air');
    await drain();
    assert.equal(f.commands.length,0,'no removal: the corner keeps its two other faces');
    assert.notEqual(f.dim.getBlock(block.location).typeId,'minecraft:air');
}

// Unknown support (unloaded, or still moving) is no evidence; a valid support stays.
{
    const f=setup();
    const block=f.put('tel_starstone:cable',0,0,0); f.put('minecraft:stone',0,-1,0);
    f.unloaded.add('0,-1,0');
    neighbour(f,block,'Down','minecraft:stone','minecraft:air'); await drain();
    f.unloaded.clear();
    f.put('minecraft:moving_block',0,-1,0);
    neighbour(f,block,'Down','minecraft:stone','minecraft:air'); await drain();
    f.put('minecraft:stone',0,-1,0);
    neighbour(f,block,'Down','minecraft:dirt','minecraft:stone'); await drain();
    assert.equal(f.commands.length,0);
    assert.equal(f.dim.getBlock(block.location).typeId,'tel_starstone:cable');
}

// Budget: a power toggle next to 1,000 cables delivers one event each for a non-support direction and reads no block.
{
    const f=setup();
    const cables=[];
    for (let x=0;x<1000;x++) { cables.push(f.put('tel_starstone:cable',x,0,0)); f.put('minecraft:stone',x,-1,0); }
    let reads=0;
    const getBlock=f.dim.getBlock, loaded=f.dim.isChunkLoaded;
    f.dim.getBlock=p=>{ reads++; return getBlock(p); };
    f.dim.isChunkLoaded=p=>{ reads++; return loaded(p); };
    for (const cable of cables) support().onNeighborChanged({ block:cable, dimension:f.dim,
        getChanges:()=>[{direction:'North',previousPermutation:{type:{id:'minecraft:air'}},blockPermutation:{type:{id:'minecraft:redstone_block'}}}] });
    await drain();
    assert.equal(reads,0,'a change beside the cable, not at its support, costs no block read');
    assert.equal(f.commands.length,0);
}

// The support component hears neighbours only: no placement hook, no random tick, no tick; no
// support subscription remains in the controller.
assert.equal(typeof support().onNeighborChanged,'function');
for (const hook of ['onPlace','onRandomTick','onTick','onPlayerBreak']) assert.equal(support()[hook],undefined,hook);
for (const name of ['pistonController.js']) {
    const source=(await import('node:fs')).readFileSync(`starstone_bp/scripts/${name}`,'utf8');
    assert.doesNotMatch(source,/pistonActivate|playerPlaceBlock|playerBreakBlock|blockExplode|onRandomTick/,name);
}

// Push/pull cubes carry no support component or neighbour listener; their describe is empty.
for (const id of ['generator','conduit','conduit_elbow']) {
    const node=JSON.parse((await import('node:fs')).readFileSync(`starstone_bp/blocks/${id}.json`,'utf8'))['minecraft:block'];
    for (const group of [node.components,...(node.permutations||[]).map(p=>p.components)]) {
        assert.equal(group['tel_starstone:piston_support'],undefined,`${id}: no support component`);
        assert.equal(group['minecraft:neighbor_change'],undefined,`${id}: no neighbour listener`);
    }
    const f=setup();
    assert.equal(describePistonBlock(f.put(`tel_starstone:${id}`,0,0,0)),undefined,id);
}

// Native popping does not need onPlayerBreak to clear old electrical ownership.
for (const id of ['cable','bridge','lamp','redstone_input','redstone_output']) {
    const f=setup();
    const block=f.put(`tel_starstone:${id}`,0,0,0); f.put('minecraft:stone',0,-1,0);
    placementIndex.record(block); await discover(block);
    f.store.delete('0,0,0');
    fire(f,[{x:0,y:0,z:0}],{origin:{x:-1,y:0,z:0}});
    await drain();
    assert.equal(f.commands.length,0,`${id}: native destruction must not trigger a second drop`);
    assert.equal(indexed(f,block.location),false,`${id}: native drop clears durable hint`);
    for (const lane of ['main','ns','ew']) assert.equal(runtime.networkIdOf(`${f.dim.id}|0|0|0#${lane}`),undefined);
}

// While a piston job runs, its cells and their neighbours are pending; the job releases them when it ends.
{
    const f=setup();
    f.put('tel_starstone:cable',0,0,0);
    fire(f,[{x:0,y:-1,z:0}]);
    assert.equal(isPending(f.dim,{x:0,y:-1,z:0}),true);
    assert.equal(isPending(f.dim,{x:0,y:0,z:0}),true,'a neighbour of a moving cell');
    assert.equal(isPending(f.dim,{x:5,y:5,z:5}),false);
    await drain();
    assert.equal(isPending(f.dim,{x:0,y:-1,z:0}),false);
    assert.equal(isPending(f.dim,{x:0,y:0,z:0}),false);
}

// Full-cube movement repairs both components and preserves the engine's state.
// Cross x=15/16 also checks independently persisted chunk snapshots.
for (const enabled of [true,false]) {
    const f=setup();
    const source=f.put('tel_starstone:generator',15,0,0,{'tel_starstone:enabled':enabled});
    const oldLamp=f.put('tel_starstone:lamp',15,0,-1); f.put('minecraft:stone',15,-1,-1);
    const newLamp=f.put('tel_starstone:lamp',16,0,1); f.put('minecraft:stone',16,-1,1);
    await discover(source); await discover(newLamp);
    f.store.delete('15,0,0');
    const moved=f.put('tel_starstone:generator',16,0,0,{'tel_starstone:enabled':enabled});
    fire(f,[{x:15,y:0,z:0},{x:16,y:0,z:0}],{origin:{x:14,y:0,z:0}});
    await drain();
    assert.equal(oldLamp.permutation.getState('tel_starstone:powered'),false);
    assert.equal(newLamp.permutation.getState('tel_starstone:powered'),enabled);
    assert.equal(moved.permutation.getState('tel_starstone:enabled'),enabled);
    assert.equal(indexed(f,source.location),false);
    assert.equal(indexed(f,moved.location),true);
    const snapshots=[...chunkIndex.chunks()].filter(s=>s.dimensionId===f.dim.id);
    assert.ok(snapshots.some(s=>s.cx===1 && s.segments.some(segment=>segment.members.includes(`${f.dim.id}|16|0|0#main`))));
    assert.ok(snapshots.every(s=>s.segments.every(segment=>!segment.members.includes(`${f.dim.id}|15|0|0#main`))));
    assert.equal(runtime.invariantHolds(),true);
}

// Two same-type cubes in a chain must retain every final occupied hint and axis.
{
    const f=setup();
    for (const x of [0,1]) { const b=f.put('tel_starstone:conduit',x,0,0,{'minecraft:facing_direction':'east'}); placementIndex.record(b); }
    f.store.delete('0,0,0');
    f.put('tel_starstone:conduit',2,0,0,{'minecraft:facing_direction':'east'});
    fire(f,[{x:0,y:0,z:0},{x:1,y:0,z:0},{x:2,y:0,z:0}],{origin:{x:-1,y:0,z:0}});
    await drain();
    assert.equal(indexed(f,{x:0,y:0,z:0}),false);
    for (const x of [1,2]) {
        const b=f.dim.getBlock({x,y:0,z:0});
        assert.equal(b.permutation.getState('minecraft:facing_direction'),'east');
        assert.equal(indexed(f,b.location),true);
    }
    assert.equal(runtime.invariantHolds(),true);
}

console.log('pistons: neighbour departure and invalid support, network teardown, cube migration and index repair, chunk snapshots, chains, unknown support and the read budget passed');

// Timed devices are free-standing full blocks: their facing is the working face, not a mount.
// Breaking the block behind a trap must leave it in place (owner report 2026-11-30).
for (const id of ['spike_trap','flame_jet']) {
    const f=setup();
    const trap=f.put(`tel_starstone:${id}`,0,0,0,{'minecraft:facing_direction':'west','tel_starstone:setting':0});
    const wall=f.put('minecraft:stone',-1,0,0);
    f.store.delete('-1,0,0');
    assert.equal(describePistonBlock(trap),undefined,`${id}: no support to track`);
    neighbour(f,trap,'West','minecraft:stone','minecraft:air');
    assert.ok(wall);
    await drain();
    assert.equal(f.dim.getBlock(trap.location).typeId,`tel_starstone:${id}`,`${id}: survives losing the block behind it`);
    assert.equal(f.commands.filter(c=>c.includes('setblock 0 0 0')).length,0,`${id}: no support drop`);
}