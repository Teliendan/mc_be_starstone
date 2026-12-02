// Neon letters (optional pack starstone_letters_bp, docs/NEON-LETTERS.md): ids match the generated pack, the
// 12-value mount maps to the network's mount face, dye and Starstone Dust swap plain <-> dyed, and a letter is a
// flat consumer that lights on a powered network and passes power along like the Lamp.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mc, fixture, drain } from './runtimeFixture.mjs';
const { NEON_KEYS, NEON_PLAIN_IDS, NEON_DYED_IDS, NEON_IDS, KIND_BY_ID, CORE_ELECTRICAL_IDS, SURFACE_IDS, mountFaceOf } =
    await import('../starstone_bp/scripts/constants.js');
const { mountFor, facingOfYaw, neonRecolor, presentIds, neonLetterComponent, NEON_DYES, plainLetterOf, replaceDyedLetterItem } =
    await import('../starstone_bp/scripts/neonLetters.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;

// --- The ids and states match the generated pack -------------------------------------------------------------
const blockDir = new URL('../starstone_letters_bp/blocks/neon/', import.meta.url);
const files = readdirSync(blockDir).filter(name => name.endsWith('.json'));
const blocks = new Map(files.map(name => {
    const block = JSON.parse(readFileSync(new URL(name, blockDir), 'utf8'))['minecraft:block'];
    return [block.description.identifier, block];
}));
assert.equal(NEON_KEYS.length, 44);
assert.deepEqual([...blocks.keys()].sort(), [...NEON_IDS].sort(), 'constants.js lists exactly the generated letter blocks');
for (const id of NEON_PLAIN_IDS) {
    const { states } = blocks.get(id).description;
    assert.deepEqual(Object.keys(states), ['starstone:mount', 'starstone:powered'], id);
    assert.equal(states['starstone:mount'].length, 12);
}
for (const id of NEON_DYED_IDS) {
    const { states, menu_category } = blocks.get(id).description;
    assert.deepEqual(states['starstone:color'], NEON_DYES, `${id}: colour order = the script's dye list`);
    assert.equal(menu_category.category, 'none', 'dyed letters stay out of the Creative inventory');
}
const permutations = [...blocks.values()].reduce((sum, b) =>
    sum + Object.values(b.description.states).reduce((n, values) => n * values.length, 1), 0);
assert.equal(permutations, 17952, 'docs/NEON-LETTERS.md budget');
for (const block of blocks.values()) {
    assert.ok('starstone:neon_letter' in block.components && 'starstone:piston_support' in block.components);
}
// Engine filters never name letter ids unless the world registers them (the pack may be off).
assert.ok(CORE_ELECTRICAL_IDS.every(id => !NEON_IDS.has(id)));
assert.ok([...NEON_IDS].every(id => KIND_BY_ID[id] === 'consumer' && SURFACE_IDS.has(id)));
globalThis.__mcBlockTypes = undefined;
assert.deepEqual(presentIds(NEON_IDS), [], 'letters pack off: no letter id reaches an engine filter');
globalThis.__mcBlockTypes = new Set(['starstone:neon_a']);
assert.deepEqual(presentIds(NEON_IDS), ['starstone:neon_a']);
globalThis.__mcBlockTypes = undefined;

// --- Mount ---------------------------------------------------------------------------------------------------
assert.equal(facingOfYaw(0), 'south');
assert.equal(facingOfYaw(90), 'west');
assert.equal(facingOfYaw(180), 'north');
assert.equal(facingOfYaw(-90), 'east');
assert.equal(mountFor('North', 0), 'north', 'walls: the support face, whatever the player faces');
assert.equal(mountFor('Up', 180), 'up_north');
assert.equal(mountFor('down', -90), 'down_east');
const perm = states => ({ getState: key => states[key] });
assert.equal(mountFaceOf(perm({ 'starstone:mount': 'up_west' })), 'up');
assert.equal(mountFaceOf(perm({ 'starstone:mount': 'down_south' })), 'down');
assert.equal(mountFaceOf(perm({ 'starstone:mount': 'east' })), 'east');
assert.equal(mountFaceOf(perm({ 'minecraft:block_face': 'north' })), 'north', 'other surfaces keep block_face');
assert.equal(mountFaceOf(perm({})), undefined);

// --- Recolour ------------------------------------------------------------------------------------------------
assert.deepEqual(neonRecolor('starstone:neon_a', undefined, 'minecraft:red_dye'), { id: 'starstone:neon_a_dyed', color: 'red' });
assert.deepEqual(neonRecolor('starstone:neon_a_dyed', 'red', 'minecraft:blue_dye'), { id: 'starstone:neon_a_dyed', color: 'blue' });
assert.equal(neonRecolor('starstone:neon_a_dyed', 'red', 'minecraft:red_dye'), 'same', 'the same colour uses nothing');
assert.deepEqual(neonRecolor('starstone:neon_a_dyed', 'red', 'starstone:dust'), { id: 'starstone:neon_a', color: undefined });
assert.equal(neonRecolor('starstone:neon_a', undefined, 'starstone:dust'), 'same', 'already Starstone blue');
assert.deepEqual(neonRecolor('starstone:neon_colon', undefined, 'minecraft:light_blue_dye'),
    { id: 'starstone:neon_colon_dyed', color: 'light_blue' }, 'vanilla light blue differs from Starstone blue');
assert.equal(neonRecolor('starstone:neon_a', undefined, 'minecraft:ink_sac'), undefined);
assert.equal(neonRecolor('starstone:neon_a', undefined, 'minecraft:stone'), undefined);

// --- Component: support check, then the mount; dye on a placed letter ------------------------------------------
const surface = { beforeOnPlayerPlace(e) { e.cancel = e.face === 'Bad'; }, onPlace() {}, onPlayerBreak() {} };
const component = neonLetterComponent(surface);
const placing = face => ({ face, player: { getRotation: () => ({ x: 0, y: 180 }) }, cancel: false,
    permutationToPlace: mc.BlockPermutation.resolve('starstone:neon_a', { 'starstone:mount': 'north', 'starstone:powered': false }) });
const ok = placing('Up');
component.beforeOnPlayerPlace(ok);
assert.equal(ok.permutationToPlace.getState('starstone:mount'), 'up_north');
const refused = placing('Bad');
component.beforeOnPlayerPlace(refused);
assert.equal(refused.cancel, true);
assert.equal(refused.permutationToPlace.getState('starstone:mount'), 'north', 'no mount on a refused placement');

function holder(typeId, amount, mode = 'Survival') {
    let held = typeId ? new mc.ItemStack(typeId, amount) : undefined;
    return {
        held: () => held,
        getGameMode: () => mode,
        getComponent: () => ({ getEquipment: () => held, setEquipment: (_, item) => { held = item; } }),
    };
}
{
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    let letter = f.put('starstone:neon_a', 0, 0, 0, { 'starstone:mount': 'up_east', 'starstone:powered': true });
    const sounds = [];
    f.dim.playSound = id => sounds.push(id);
    const dyer = holder('minecraft:red_dye', 2);
    component.onPlayerInteract({ block: letter, player: dyer });
    assert.equal(letter.typeId, 'starstone:neon_a_dyed');
    assert.deepEqual(letter.permutation.getAllStates(),
        { 'starstone:mount': 'up_east', 'starstone:powered': true, 'starstone:color': 'red' }, 'mount and power kept');
    assert.equal(dyer.held().amount, 1, 'one dye used');
    assert.deepEqual(sounds, ['sign.dye.use']);
    component.onPlayerInteract({ block: letter, player: dyer });
    assert.equal(dyer.held().amount, 1, 'same colour: nothing used');
    const duster = holder('starstone:dust', 1);
    component.onPlayerInteract({ block: letter, player: duster });
    assert.equal(letter.typeId, 'starstone:neon_a');
    assert.equal(letter.permutation.getState('starstone:powered'), true);
    assert.equal(duster.held(), undefined, 'the last Dust is used up');
    const creative = holder('minecraft:lime_dye', 1, 'Creative');
    component.onPlayerInteract({ block: letter, player: creative });
    assert.equal(letter.permutation.getState('starstone:color'), 'lime');
    assert.equal(creative.held().amount, 1, 'Creative uses nothing');
    const empty = holder(undefined, 0);
    const before = letter.writes;
    component.onPlayerInteract({ block: letter, player: empty });
    assert.equal(letter.writes, before, 'an empty hand does nothing');
}

// --- Network: a letter is a flat consumer; letters in a row pass power along ----------------------------------
{
    const f = fixture();
    const letter = f.put('starstone:neon_b', 0, 0, 0, { 'starstone:mount': 'up_south' });
    const d = descriptorForBlock(letter);
    assert.equal(d.kind, 'consumer');
    assert.equal(d.mountFace, 'up');
    const wall = f.put('starstone:neon_c_dyed', 0, 5, 0, { 'starstone:mount': 'north', 'starstone:color': 'pink' });
    assert.equal(descriptorForBlock(wall).mountFace, 'north');
}
for (const [mount, support, step] of [['up_north', [0, -1, 0], [1, 0, 0]], ['north', [0, 0, 1], [1, 0, 0]]]) {
    runtime.clearNetworks();
    const f = fixture();
    const face = mount.split('_')[0];
    for (let i = 1; i <= 3; i++) f.put('minecraft:stone', i * step[0] + support[0], support[1], i * step[2] + support[2]);
    // Placed one by one, as a player does (each placement extends the known network).
    const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
    await placed(f.put('starstone:generator', 0, 0, 0));
    const wire = await placed(f.put('starstone:cable', step[0], 0, step[2], { 'minecraft:block_face': face }));
    const first = await placed(f.put('starstone:neon_h', 2 * step[0], 0, 2 * step[2], { 'starstone:mount': mount }));
    const second = await placed(f.put('starstone:neon_i_dyed', 3 * step[0], 0, 3 * step[2],
        { 'starstone:mount': mount, 'starstone:color': 'red' }));
    assert.equal(first.permutation.getState('starstone:powered'), true, `${mount}: the letter next to the cable lights`);
    assert.equal(second.permutation.getState('starstone:powered'), true, `${mount}: the next letter lights through it`);
    assert.ok(wire.permutation.getState('starstone:connections') > 0);
    // Breaking the support drops the letter and the one behind it goes dark.
    f.store.delete(`${2 * step[0] + support[0]},${support[1]},${2 * step[2] + support[2]}`);
    cable.scheduleAffected(f.dim.getBlock({ x: 2 * step[0] + support[0], y: support[1], z: 2 * step[2] + support[2] }));
    cable.flushPending(); await drain();
    assert.equal(f.dim.getBlock({ x: 2 * step[0], y: 0, z: 2 * step[2] }).typeId, 'minecraft:air', `${mount}: unsupported letter drops`);
    assert.equal(second.permutation.getState('starstone:powered'), false, `${mount}: cut off, dark`);
}
// Breaking a letter directly (pickaxe) splits the network through the letter component itself: the letter
// behind goes dark (owner in game 2026-12-02: it stayed lit when only a filtered break subscription knew letters).
{
    runtime.clearNetworks();
    const f = fixture();
    for (let i = 1; i <= 3; i++) f.put('minecraft:stone', i, -1, 0);
    const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
    await placed(f.put('starstone:generator', 0, 0, 0));
    await placed(f.put('starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'up' }));
    const first = await placed(f.put('starstone:neon_h', 2, 0, 0, { 'starstone:mount': 'up_north' }));
    const second = await placed(f.put('starstone:neon_i', 3, 0, 0, { 'starstone:mount': 'up_north' }));
    assert.equal(second.permutation.getState('starstone:powered'), true, 'lit through the first letter');
    const brokenBlockPermutation = first.permutation;
    f.store.delete('2,0,0');
    const component = neonLetterComponent({ onPlayerBreak: ({ block }) => cable.scheduleAffected(block) });
    component.onPlayerBreak({ block: f.dim.getBlock({ x: 2, y: 0, z: 0 }), dimension: f.dim, brokenBlockPermutation });
    cable.flushPending(); await drain(); await drain();
    assert.equal(second.permutation.getState('starstone:powered'), false, 'a directly broken letter cuts the row');
}
// Creative pick-block on a dyed letter: the dyed block's auto item becomes the plain letter (owner 2026-12-02).
{
    assert.equal(plainLetterOf('starstone:neon_q_dyed'), 'starstone:neon_q');
    assert.equal(plainLetterOf('starstone:neon_q'), undefined);
    assert.equal(plainLetterOf('minecraft:stone_dyed'), undefined, 'only letter ids');
    const slots = new Map();
    const player = { getComponent: () => ({ container: { setItem: (slot, item) => slots.set(slot, item) } }) };
    replaceDyedLetterItem({ player, slot: 4, itemStack: { typeId: 'starstone:neon_at_dyed', amount: 1 } });
    assert.deepEqual([slots.get(4).typeId, slots.get(4).amount], ['starstone:neon_at', 1]);
    replaceDyedLetterItem({ player, slot: 5, itemStack: { typeId: 'starstone:neon_at', amount: 1 } });
    replaceDyedLetterItem({ player, slot: 6, itemStack: undefined });
    assert.equal(slots.size, 1, 'plain letters and emptied slots are left alone');
}
console.log('neon letters ok');
