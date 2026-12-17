// Spike Trap runtime: arming, display ownership and timing, against a mock world (guards: the first strike shows, two traps on one space do not share spikes, settings can be
// changed while powered).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, mc } from './runtimeFixture.mjs';
const { armTrap, beatAt, disarmAt, armedCount, displayTag, SETTLE_TICKS } =
    await import('../starstone_bp/scripts/timedDevices.js');

// --- Mock entities on the fixture dimension ---------------------------------------------------
const f = fixture(); f.dim.id = 'test:spike-runtime';
const entities = new Map(), hidden = new Set(), timeouts = [];
let nextId = 1;
function makeEntity(typeId, location, rotation) {
    const e = {
        id: `e${nextId++}`, typeId, location, rotation, tags: new Set(), isValid: true, animations: [], properties: {},
        addTag(tag) { this.tags.add(tag); return true; },
        setProperty(key, value) { this.properties[key] = value; },
        playAnimation(name) { this.animations.push(name); },
        remove() { this.isValid = false; entities.delete(this.id); },
        getComponent() { return undefined; },
        getAABB() { return { center: location, extent: { x: 0.05, y: 0.05, z: 0.05 } }; }
    };
    entities.set(e.id, e);
    return e;
}
f.dim.spawnEntity = (type, location, options) => makeEntity(type, location, options?.initialRotation);
f.dim.getEntities = ({ type, tags = [], location, maxDistance = Infinity } = {}) => [...entities.values()].filter(e =>
    (!type || e.typeId === type) && tags.every(t => e.tags.has(t)) &&
    (!location || Math.hypot(e.location.x - location.x, e.location.y - location.y, e.location.z - location.z) <= maxDistance));
f.dim.playSound = () => {};
mc.world.getEntity = id => (hidden.has(id) ? undefined : entities.get(id));
mc.system.runTimeout = (cb) => { timeouts.push(cb); return timeouts.length; };
const displays = () => [...entities.values()].filter(e => e.typeId === 'tel_starstone:spike_trap_display');
const at = tick => { mc.system.currentTick = tick; };

// Two traps aimed at the same space (1,1,0): one from the west, one from the east.
// Working face -> stored facing_direction (the way the placing player looked: the opposite).
const LOOKED = { east: 'west', west: 'east', north: 'south', south: 'north', up: 'down', down: 'up' };
const trapState = face => ({ 'minecraft:facing_direction': LOOKED[face], 'tel_starstone:setting': 0, 'tel_starstone:powered': true });
const west = f.put('tel_starstone:spike_trap', 0, 1, 0, trapState('east'));
const east = f.put('tel_starstone:spike_trap', 2, 1, 0, trapState('west'));

at(100);
armTrap(west);
armTrap(east);
assert.equal(armedCount(), 2);
assert.equal(displays().length, 2, 'each armed trap gets its own spikes at once, before its first strike');
const westDisplay = displays().find(e => e.tags.has(displayTag(west.location)));
const eastDisplay = displays().find(e => e.tags.has(displayTag(east.location)));
assert.ok(westDisplay && eastDisplay && westDisplay !== eastDisplay, 'two traps on one space never share spikes');
assert.equal(westDisplay.rotation, -90, 'faces east');
assert.equal(eastDisplay.rotation, 90, 'faces west');

beatAt(100);
assert.equal(westDisplay.animations.length + eastDisplay.animations.length, 0,
    `no strike before the client has the new spikes (${SETTLE_TICKS} ticks)`);
assert.equal(timeouts.length, 0, 'no hit without visible spikes');

at(110); armTrap(west); armTrap(east);
assert.equal(displays().length, 2, 'the 20-tick heartbeat does not spawn more spikes');

at(120); beatAt(120);
assert.deepEqual([westDisplay.animations.length, eastDisplay.animations.length], [1, 1], 'both strike together, each its own spikes');
assert.equal(timeouts.length, 1, 'one hit step for the beat');
timeouts.shift()();  // runs the hit step: no living targets, must not throw

at(130); beatAt(130);
assert.deepEqual([westDisplay.animations.length, eastDisplay.animations.length], [1, 1], 'magenta quick: nothing between beats');

// Switched off: the trap is dropped at its next strike and takes only its own spikes.
west.setPermutation(west.permutation.withState('tel_starstone:powered', false));
at(140); beatAt(140);
assert.equal(armedCount(), 1);
assert.ok(!westDisplay.isValid, 'unpowered trap: spikes removed');
assert.ok(eastDisplay.isValid && eastDisplay.animations.length === 2, 'the other trap keeps striking');

// After a chunk reload the trap adopts its own leftover spikes instead of spawning a second set.
hidden.add(eastDisplay.id);
disarmAt(f.dim, east.location);          // its display could not be reached, so it stays
hidden.delete(eastDisplay.id);
assert.equal(armedCount(), 0);
at(150); armTrap(east);
assert.equal(displays().length, 1, 'own leftover adopted');
at(160); beatAt(160);
assert.equal(eastDisplay.animations.length, 3, 'adopted spikes strike without a settle wait');
disarmAt(f.dim, east.location);
assert.equal(displays().length, 0);

// The powered states keep the base component (a permutation's custom components replace the base list).
const block = JSON.parse(readFileSync('starstone_bp/blocks/spike_trap.json', 'utf8'))['minecraft:block'];
const custom = comps => Object.keys(comps).filter(k => k.includes(':') && !k.startsWith('minecraft:'));
for (const p of block.permutations) {
    const listed = custom(p.components);
    if (listed.length) assert.ok(listed.includes('tel_starstone:spike_trap'), `${p.condition}: keeps the interaction component`);
}
const armedPerm = block.permutations.find(p => p.components['tel_starstone:spike_trap_armed']);
assert.ok(armedPerm.components['minecraft:tick'], 'the onTick component sits next to minecraft:tick');

console.log('spike trap runtime: ok');
