// Piston-style placement: Spike Trap, Flame Jet and Conduit take their direction from the
// native placement_direction trait. In the owner's game check a real piston and this trait ended the same way.
// minecraft:facing_direction is the way the placing player looked: a device's working face is its opposite,
// a conduit runs along its axis. No script placement hook, so nothing rotates after the block appears.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mc, fixture } from './runtimeFixture.mjs';
const definitions = new Map();
mc.system.beforeEvents = {startup:{subscribe(cb) { cb({blockComponentRegistry:{
    registerCustomComponent(id, definition) { definitions.set(id, definition); }
}, itemComponentRegistry:{ registerCustomComponent() {} }}); }}};
globalThis.__mcDimensions = new Map();
await import('../starstone_bp/scripts/main.js');
const { frontFaceOf, conduitAxisOf, mountFaceOf } = await import('../starstone_bp/scripts/constants.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');

const NATIVE = { 'minecraft:placement_direction': { enabled_states: ['minecraft:facing_direction'] } };
const f = fixture();
for (const id of ['spike_trap', 'flame_jet', 'conduit']) {
    const block = JSON.parse(readFileSync(`starstone_bp/blocks/${id}.json`, 'utf8'))['minecraft:block'];
    assert.deepEqual(block.description.traits, NATIVE, `${id}: native facing only`);
    assert.equal(block.description.states['tel_starstone:axis'], undefined, `${id}: no script-set axis state`);
    assert.equal(definitions.get(`tel_starstone:${id}`).beforeOnPlayerPlace, undefined, `${id}: no script placement`);
}

// Timed devices: looking down at the floor gives facing down; the working face is up, its texture on top.
for (const id of ['spike_trap', 'flame_jet']) {
    const block = JSON.parse(readFileSync(`starstone_bp/blocks/${id}.json`, 'utf8'))['minecraft:block'];
    const lookedDown = block.permutations.find(p => p.condition.startsWith("query.block_state('minecraft:facing_direction') == 'down'"));
    assert.ok(lookedDown.components['minecraft:material_instances'].up, `${id}: looked down, working face drawn on top`);
    const placed = f.put(`tel_starstone:${id}`, 0, 64, 0, { 'minecraft:facing_direction': 'north', 'tel_starstone:setting': 0 });
    assert.equal(frontFaceOf(placed.permutation), 'south', `${id}: looked north, faces back south`);
    assert.equal(mountFaceOf(placed.permutation), undefined, `${id}: a free-standing block, not mounted`);
    assert.equal(descriptorForBlock(placed).workFace, 'south', `${id}: the network reads the same working face`);
}

// Conduit: either look direction along an axis gives that axis.
for (const [facing, axis] of [['up','y'],['down','y'],['east','x'],['west','x'],['north','z'],['south','z']]) {
    const conduit = f.put('tel_starstone:conduit', 0, 70, 0, { 'minecraft:facing_direction': facing });
    assert.equal(conduitAxisOf(conduit.permutation), axis, `conduit looked ${facing}: axis ${axis}`);
}

// A lamp on a trap's side gets the trap's own contact, never a conduit-axis match: only conduits have an axis.
const g = fixture();
g.put('tel_starstone:spike_trap', 0, 0, 0, { 'minecraft:facing_direction': 'down', 'tel_starstone:setting': 0 });  // spikes up
const onFront = g.put('tel_starstone:lamp', 0, 1, 0, { 'minecraft:block_face': 'up' });
assert.ok(!descriptorForBlock(onFront).lanes[0].ports.has('back'), 'a lamp on the working face gets no back contact');
console.log('native facing ok');
