// Budget test for Hardlight Panel walls (same harness as sliceBudget.test.mjs): no job step, callback or microtask burst may do
// work that grows with the world. A counting dimension/world counts native calls per call; the drain loop
// treats every system.run callback, every job step and every callback trigger as one call.
// Limits per call (performance.md "When a call needs a job"): <= 128 block reads, <= 16 block writes,
// <= 16 property writes; the generator callback that starts a walk must stay O(1) (<= 8 reads/writes).
import assert from 'node:assert/strict';
import { fixture, mc, worldProperties } from './runtimeFixture.mjs';

worldProperties();
const f = fixture();
globalThis.__mcDimensions = new Map([[f.dim.id, f.dim]]);
const c = { read: 0, write: 0, propSet: 0 };
const gb = f.dim.getBlock;
f.dim.getBlock = p => { c.read++; return gb(p); };
const sp = mc.world.setDynamicProperty;
mc.world.setDynamicProperty = (k, v) => { c.propSet++; return sp(k, v); };
const writeCounter = block => {
    const w = block.setPermutation;
    block.setPermutation = function (p) { c.write++; return w.call(this, p); };
    return block;
};

const runs = [], jobs = [];
globalThis.__mcRun = cb => { runs.push(cb); return runs.length; };
globalThis.__mcRunJob = job => { jobs.push(job); return jobs.length; };
const worst = { read: 0, write: 0, propSet: 0 };
let calls = 0;
function call(fn) {
    const before = { ...c };
    const r = fn();
    calls++;
    for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], c[k] - before[k]);
    return r;
}
async function drain() {
    for (let turn = 0; turn < 1e6; turn++) {
        for (const cb of runs.splice(0)) call(cb);
        for (const job of jobs.splice(0)) { if (!call(() => job.next().done)) jobs.push(job); }
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        if (!runs.length && !jobs.length) await new Promise(r => setImmediate(r));
        if (!runs.length && !jobs.length) return;
    }
    throw new Error('no finish');
}

const { schedulePlaced, scheduleAffected } = await import('../starstone_bp/scripts/cableComponent.js');
const { registerChunkController, pollLoadedChunks, chunkStats } = await import('../starstone_bp/scripts/chunkController.js');
const { reactToGeneratorToggle } = await import('../starstone_bp/scripts/generatorComponent.js');
const { placementIndex } = await import('../starstone_bp/scripts/persistence.js');
const { captureRemovedNetworks, removeAndSplitNetwork } = await import('../starstone_bp/scripts/networkController.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
registerChunkController();
// main.js wires this through registerPanelController; the test wires it directly.
(await import('../starstone_bp/scripts/networkEvents.js')).configurePanelFeeds({ feederChanged: (await import('../starstone_bp/scripts/networkController.js')).panelFeederChanged });

const P = 'tel_starstone:hardlight_panel';
const order = [];
const writeCounter2 = block => {
    const w = block.setPermutation;
    block.setPermutation = function (p) { c.write++; order.push(block.typeId === P ? 'panel' : 'cable'); return w.call(this, p); };
    const ww = block.setWaterlogged;
    if (block.typeId === P) block.setWaterlogged = function (v) { c.write++; return ww.call(this, v); };
    return block;
};
const sounds = f.dim.sounds;
f.dim.players[0].location = { x: 10, y: 70, z: -4 }; // the listener stands in front of the wall
globalThis.__mcDimensions = new Map([[f.dim.id, f.dim]]);

// One 2,024-cable network (a 45x45 floor over nine chunks); a 20x20 wall (400 panels) in the plane z=-1 beside the
// floor's north edge (its arms point into the bottom row of the wall).
const cables = [];
for (let x = 0; x < 45; x++) for (let z = 0; z < 45; z++) {
    f.put('minecraft:stone', x, 63, z);
    if (x === 0 && z === 0) continue;
    const b = writeCounter2(f.put('tel_starstone:cable', x, 64, z, { 'tel_starstone:connections': 0, 'minecraft:block_face': 'up' }));
    placementIndex.record(b); scheduleAffected(b); cables.push(b);
}
const wall = [];
for (let x = 0; x < 20; x++) for (let y = 64; y < 84; y++) {
    const b = writeCounter2(f.put(P, x, y, -1, { 'tel_starstone:facing': 'north', 'tel_starstone:powered': false }));
    if ((x + y) % 5 === 0) b.isWaterlogged = true;
    placementIndex.record(b); wall.push(b);
}
const gen = writeCounter2(f.put('tel_starstone:generator', 0, 64, 0, { 'tel_starstone:enabled': true }));
schedulePlaced(gen); await drain();
for (const b of wall) schedulePlaced(b);
await drain();
pollLoadedChunks(); await drain();
const on = b => Boolean(b.permutation.getState('tel_starstone:powered'));
assert.equal(runtime.panelGroupCount() >= 1, true, 'the wall is one live group');
assert.ok(wall.every(on), 'the wall is on');
const limit = (what, v, max) => assert.ok(v <= max, `${what}: ${v} > ${max}`);
function report(label) {
    limit(`${label}: block reads per call`, worst.read, 128);
    limit(`${label}: block writes per call`, worst.write, 16);
    limit(`${label}: property writes per call`, worst.propSet, 16);
    console.log(`${label}: ${calls} calls, worst per call ${JSON.stringify(worst)}`);
}
const reset = () => { for (const k of Object.keys(worst)) worst[k] = 0; calls = 0; order.length = 0; sounds.length = 0; };

// W1: the generator toggle: O(1) callback, sliced steps, one sound, the panels are written ahead of the cables.
for (const enabled of [false, true]) {
    reset();
    if (enabled) for (const b of wall.filter(b => (b.location.x + b.location.y) % 5 === 0)) b.isWaterlogged = true;
    gen.setPermutation(gen.permutation.withState('tel_starstone:enabled', enabled));
    const before = { ...c };
    call(() => reactToGeneratorToggle(f.dim, 0, 64, 0));
    assert.ok(c.read - before.read <= 8 && c.write - before.write <= 8, `the callback stays O(1): ${c.read - before.read} reads`);
    await drain();
    report(`W1 toggle generator ${enabled ? 'on' : 'off'} (400 panels, 2,024 cables)`);
    assert.ok(wall.every(b => on(b) === enabled), 'every panel switched');
    assert.ok(cables.every(b => on(b) === enabled), 'every cable switched');
    assert.deepEqual(sounds.map(s => s.id), [enabled ? 'tel_starstone.hardlight_panel.on' : 'tel_starstone.hardlight_panel.off'], 'exactly one sound');
    const lastPanel = order.lastIndexOf('panel'), firstPanel = order.indexOf('panel');
    const cablesBefore = order.slice(0, lastPanel).filter(x => x === 'cable').length;
    console.log(`  panel writes ${firstPanel}..${lastPanel} of ${order.length}; cable writes before the last panel: ${cablesBefore}`);
    assert.ok(cablesBefore < 100, `panels are written ahead of the cables (${cablesBefore} cables first)`);
    if (enabled) assert.ok(wall.every(b => !b.isWaterlogged), 'every waterlogged panel drained');
}

// W2: placing and removing a wall panel stays within budget.
reset();
{
    const extra = writeCounter2(f.put(P, 20, 64, -1, { 'tel_starstone:facing': 'north', 'tel_starstone:powered': false }));
    call(() => { schedulePlaced(extra); });
    await drain();
    report('W2 place one panel into the wall');
    assert.ok(on(extra), 'it joins the powered wall');
    reset();
    f.store.delete('20,64,-1');
    placementIndex.remove(f.dim.id, extra.location);
    const capture = call(() => captureRemovedNetworks(f.dim, 20, 64, -1));
    assert.ok(capture);
    call(() => { removeAndSplitNetwork(capture); });
    await drain();
    report('W2 remove one panel of the wall');
}
// W3: placing and removing the feeding cable of a wall (the only feeder of a half) stays within budget too.
reset();
{
    const victim = cables.find(b => b.location.x === 8 && b.location.z === 0);
    f.store.delete('8,64,0');
    placementIndex.remove(f.dim.id, victim.location);
    const capture = call(() => captureRemovedNetworks(f.dim, 8, 64, 0));
    assert.ok(capture);
    call(() => { removeAndSplitNetwork(capture); });
    await drain();
    report('W3 break a feeding cable');
    reset();
    const back = writeCounter2(f.put('tel_starstone:cable', 8, 64, 0, { 'tel_starstone:connections': 0, 'minecraft:block_face': 'up' }));
    call(() => { schedulePlaced(back); });
    await drain();
    report('W3 place the feeding cable again');
    assert.ok(wall.every(on));
}
console.log('hardlightPanelBudget: ok');
