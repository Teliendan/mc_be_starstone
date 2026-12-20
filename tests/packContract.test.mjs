import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const bp = 'starstone_bp';
const rp = 'starstone_rp';
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const terrain = read(`${rp}/textures/terrain_texture.json`).texture_data;
const items = read(`${rp}/textures/item_texture.json`).texture_data;
const geometries = new Map();
for (const file of fs.readdirSync(`${rp}/models/blocks`)) {
    for (const geo of read(`${rp}/models/blocks/${file}`)['minecraft:geometry']) geometries.set(geo.description.identifier,geo);
}
for (const registry of [terrain,items]) for (const entry of Object.values(registry)) {
    const textures = Array.isArray(entry.textures) ? entry.textures : [entry.textures];
    for (const texture of textures) assert.ok(fs.existsSync(`${rp}/${texture}.png`),`missing texture ${texture}`);
}
const evaluate = (expression, states) => Function(`return (${expression.replace(/query.block_state\('([^']+)'\)/g,(_,key) => JSON.stringify(states[key]))});`)();
for (const name of fs.readdirSync(`${bp}/blocks`)) {
    const block = read(`${bp}/blocks/${name}`)['minecraft:block'];
    if (block.components['tel_starstone:piston_support']) {
        assert.equal(block.components['minecraft:tick'],undefined,`${name}: no scheduled support polling`);
        // Mounted devices hear their support through the engine's neighbour change (26.70); the pedestal stands on
        // its block below only, every other mount may face any side.
        assert.deepEqual(block.components['minecraft:neighbor_change'],
            {neighbor_directions:name==='hologram_pedestal.json'?['down']:['all']},`${name}: neighbour directions`);
    } else assert.equal(block.components['minecraft:neighbor_change'],undefined,`${name}: no listener without the support component`);
    if (['generator.json','conduit.json','conduit_elbow.json'].includes(name))
        assert.equal(block.components['tel_starstone:piston_support'],undefined,`${name}: a push/pull cube has no support component`);
    for (const [state,definition] of Object.entries(block.description.states || {})) {
        const values = Array.isArray(definition) ? definition : definition?.values;
        if (Array.isArray(values)) assert.ok(values.length<=16,`${name}: ${state} exceeds Bedrock's 16 values per state`);
        if (Number.isInteger(definition?.min) && Number.isInteger(definition?.max))
            assert.ok(definition.max-definition.min+1<=16,`${name}: ${state} exceeds Bedrock's 16 values per state`);
    }
    for (const components of [block.components,...block.permutations?.map(p => p.components) || []]) {
        for (const material of Object.values(components['minecraft:material_instances'] || {})) assert.ok(terrain[material.texture],`${name}: ${material.texture}`);
        const geometry = components['minecraft:geometry'];
        if (geometry && typeof geometry === 'object') {
            const geo = geometries.get(geometry.identifier);
            assert.ok(geo,`${name}: missing geometry`);
            for (const [bone,expression] of Object.entries(geometry.bone_visibility || {})) {
                assert.ok(geo.bones.some(b => b.name === bone));
                if (typeof expression === 'string') assert.ok(!/query\.(?!block_state\b)/.test(expression),expression);
            }
        }
    }
    const loot = read(path.join(bp,block.components['minecraft:loot']));
    for (const pool of loot.pools) for (const entry of pool.entries) assert.ok(!('count' in entry),'loot counts belong in set_count functions');
}
const cable = read(`${bp}/blocks/cable.json`)['minecraft:block'];
for (const powered of [false,true]) for (let mask=0;mask<16;mask++) {
    const states = { 'minecraft:block_face':'up', 'tel_starstone:powered':powered, 'tel_starstone:connections':mask };
    let material = cable.components['minecraft:material_instances'];
    for (const p of cable.permutations) if (evaluate(p.condition,states) && p.components['minecraft:material_instances']) material = p.components['minecraft:material_instances'];
    assert.equal(material['*'].texture,powered ? 'tel_starstone:cable_arm_on':'tel_starstone:cable_arm_off');
    const bones = cable.components['minecraft:geometry'].bone_visibility;
    for (const [index,arm] of ['n','e','s','w'].entries()) assert.equal(Boolean(evaluate(bones[`arm_${arm}`],states)),Boolean(mask & (1<<index)));
}
const uv = geometries.get('geometry.tel_starstone.conduit').bones[0].cubes[0].uv;
for (const [face,definition] of Object.entries(uv)) assert.equal(definition.material_instance,face);
const item = read(`${bp}/items/cable_item.json`)['minecraft:item'];
assert.equal(typeof item.components['minecraft:display_name'].value,'string');
assert.ok(items[item.components['minecraft:icon']]);
assert.equal(items['tel_starstone:inner_corner'].textures,'textures/tel/starstone/items/inner_corner');
// Thin devices are held as flat item sprites, not floating block models: each has
// a same-ID native block-item replacement, or a separate placer item (cable, corner).
for (const id of ['bridge','lamp','redstone_input','redstone_output']) {
    const replacement = read(`${bp}/items/${id}.json`)['minecraft:item'];
    assert.equal(replacement.description.identifier,`tel_starstone:${id}`);
    assert.deepEqual(replacement.components['minecraft:block_placer'],{block:`tel_starstone:${id}`,replace_block_item:true},`${id} item replaces its block item`);
    assert.ok(items[replacement.components['minecraft:icon']],`${id} item icon is registered`);
}
const manifest = read(`${bp}/manifest.json`);
assert.ok(manifest.dependencies.some(d => d.uuid === read(`${rp}/manifest.json`).header.uuid));
for (const pack of [bp,rp]) {
    const icon = fs.readFileSync(`${pack}/pack_icon.png`);
    assert.equal(icon.subarray(1,4).toString('ascii'),'PNG');
    assert.equal(icon.readUInt32BE(16),256);
    assert.equal(icon.readUInt32BE(20),256);
}
for (const [on,off] of [['generator.png','generator_off.png'],
    ['conduit_end.png','conduit_end_off.png'],
    ['conduit_side.png','conduit_side_off.png']]) {
    const onBytes=fs.readFileSync(`${rp}/textures/tel/starstone/blocks/${on}`);
    const offBytes=fs.readFileSync(`${rp}/textures/tel/starstone/blocks/${off}`);
    assert.equal(offBytes.readUInt32BE(16),16);
    assert.equal(offBytes.readUInt32BE(20),16);
    assert.equal(onBytes.equals(offBytes),false,`${off} must be visibly distinct from powered texture`);
}
console.log('pack contracts: assets, geometry bindings, all cable masks/power visuals, item name, loot and pack dependency passed');

// Cutout lamp textures must retain alpha support in both power states.
const lamp = read(`${bp}/blocks/lamp.json`)['minecraft:block'];
for (const powered of [false,true]) {
    const states = { 'minecraft:block_face':'up', 'tel_starstone:powered':powered };
    let components = { ...lamp.components };
    for (const p of lamp.permutations) if (evaluate(p.condition,states)) components = { ...components,...p.components };
    assert.equal(components['minecraft:material_instances']['*'].render_method,'alpha_test');
    assert.equal(components['minecraft:material_instances']['*'].texture,powered ? 'tel_starstone:lamp_on':'tel_starstone:lamp_off');
}
const generator = read(`${bp}/blocks/generator.json`)['minecraft:block'];
for (const enabled of [false, true]) {
    const states = { 'tel_starstone:enabled':enabled };
    let components = { ...generator.components };
    for (const p of generator.permutations) if (evaluate(p.condition,states)) components = { ...components,...p.components };
    assert.equal(components['minecraft:material_instances']['*'].texture,
        enabled ? 'tel_starstone:generator' : 'tel_starstone:generator_off');
    assert.equal(components['minecraft:light_emission'],enabled ? 1 : 0);
}
// Vent lines run along the device's axis on every casing face (owner 2026-11-30). A full block shows each face's
// texture upright on the four sides; up and down lay texture rows along X. "_v" textures have vertical slots.
const AXIS = { east:'x', west:'x', up:'y', down:'y', north:'z', south:'z' };
const OPPOSITE = { east:'west', west:'east', up:'down', down:'up', north:'south', south:'north' };
const ventVertical = (face, axis) => AXIS[face] === 'y' ? axis === 'z' : axis === 'y';
const resolved = (block, states) => {
    let components = { ...block.components };
    for (const p of block.permutations) if (evaluate(p.condition,states)) components = { ...components,...p.components };
    return components;
};
const conduit = read(`${bp}/blocks/conduit.json`)['minecraft:block'];
for (const ends of [['east','west'],['up','down'],['north','south']]) for (const facing of ends) {
    for (const powered of [false,true]) {
        const components = resolved(conduit, { 'minecraft:facing_direction':facing, 'tel_starstone:powered':powered });
        const mats = components['minecraft:material_instances'];
        const off = powered ? '' : '_off';
        for (const face of Object.keys(uv)) assert.equal((mats[face] || mats['*']).texture,
            ends.includes(face) ? `tel_starstone:conduit_end${off}`
                : `tel_starstone:conduit_side${ventVertical(face, AXIS[facing]) ? '_v' : ''}${off}`, `conduit ${facing} ${face}`);
        assert.equal(components['minecraft:light_emission'],powered ? 1 : 0);
    }
}
// Traps: working face opposite the facing state, the port-style back on the facing side, casings in between.
for (const id of ['spike_trap','flame_jet']) {
    const trap = read(`${bp}/blocks/${id}.json`)['minecraft:block'];
    for (const facing of Object.keys(AXIS)) for (const setting of [0,5]) for (const powered of [false,true]) {
        const mats = resolved(trap, { 'minecraft:facing_direction':facing, 'tel_starstone:setting':setting,
            'tel_starstone:powered':powered })['minecraft:material_instances'];
        const s = powered ? 'on' : 'off';
        assert.match(mats[OPPOSITE[facing]].texture, new RegExp(`^tel_starstone:${id}_face`), `${id} ${facing}: working face`);
        assert.equal(mats[facing].texture, `tel_starstone:${id}_back_${s}`, `${id} ${facing}: back`);
        for (const face of Object.keys(AXIS)) if (AXIS[face] !== AXIS[facing]) assert.equal(mats[face].texture,
            `tel_starstone:${id}_casing_${setting}${ventVertical(face, AXIS[facing]) ? '_v' : ''}_${s}`, `${id} ${facing} ${face}`);
    }
}
// Creative inventory: the ore sits with the vanilla ores (Nature tab, Ores group; owner 2026-11-17).
assert.deepEqual(read(`${bp}/blocks/ore.json`)['minecraft:block'].description.menu_category,
    { category: 'nature', group: 'minecraft:itemGroup.name.ore' }, 'ore is in the creative Ores group');
// Every other Creative-visible core item sits in one of the three Items-tab groups the catalog declares
// (owner 2026-12-03), and an item's group (and its block's, when a separate item places it) matches the catalog.
{
    const catalog = read(`${bp}/item_catalog/crafting_item_catalog.json`)['minecraft:crafting_items_catalog'].categories;
    assert.deepEqual(catalog.map(c => c.category_name), ['items']);
    const groupOf = new Map();
    for (const g of catalog[0].groups) for (const id of g.items) groupOf.set(id, g.group_identifier.name);
    assert.deepEqual(catalog[0].groups.map(g => g.group_identifier.name),
        ['network', 'devices', 'materials'].map(n => `tel_starstone:itemGroup.name.${n}`));
    // Display order, by use (owner 2026-12-20, docs/DESIGN.md "Creative inventory").
    assert.deepEqual(catalog[0].groups.map(g => g.items.map(id => id.split(':')[1])), [
        ['generator', 'cable_item', 'inner_corner_item', 'bridge', 'conduit', 'conduit_elbow', 'redstone_input', 'redstone_output'],
        ['lamp', 'hologram_pedestal', 'sorter', 'launch_pad', 'landing_pad', 'hardlight_panel', 'spike_trap', 'flame_jet'],
        ['dust', 'compressed_dust', 'crystal', 'starstone_block']]);
    // The Field Manual is meta: loose in the Items tab, like vanilla's Book and Quill (owner 2026-12-20).
    const LOOSE = 'tel_starstone:field_manual';
    assert.deepEqual(read(`${bp}/items/field_manual.json`)['minecraft:item'].description.menu_category, { category: 'items' });
    const defs = [];
    for (const kind of ['items', 'blocks']) for (const file of fs.readdirSync(`${bp}/${kind}`)) {
        const def = read(`${bp}/${kind}/${file}`)[kind === 'items' ? 'minecraft:item' : 'minecraft:block'].description;
        if (def.menu_category.category !== 'none' && def.identifier !== 'tel_starstone:ore' && def.identifier !== LOOSE) defs.push(def);
    }
    for (const def of defs) assert.deepEqual(def.menu_category, { category: 'items', group: groupOf.get(def.identifier) },
        `${def.identifier}: listed in the catalog and in its group`);
    for (const id of groupOf.keys()) assert.ok(defs.some(d => d.identifier === id), `${id}: catalog entry is a visible item`);
}

// Thin Starstone blocks give no support to vanilla attachments (`support: stair`, verified in game 2026-12-13 to hold only
// without the placement_direction facing_direction trait); full cubes keep the default full support.
{
    const thin = ['cable','bridge','lamp','redstone_input','redstone_output','inner_corner','inner_corner_trench','hardlight_panel'].map(id => `${bp}/blocks/${id}.json`);
    for (const dir of ['starstone_letters_bp/blocks/neon']) for (const f of fs.readdirSync(dir)) thin.push(`${dir}/${f}`);
    for (const file of thin) {
        const node = read(file)['minecraft:block'];
        assert.deepEqual(node.components['minecraft:support'],{shape:'stair'},`${file} gives no support`);
        assert.equal(node.description.traits?.['minecraft:placement_direction'],undefined,`${file}: placement_direction facing_direction leaks support`);
    }
    for (const id of ['ore','starstone_block','generator','conduit','conduit_elbow','spike_trap','flame_jet','sorter','launch_pad','landing_pad']) {
        const file = `${bp}/blocks/${id}.json`;
        if (fs.existsSync(file)) assert.equal(read(file)['minecraft:block'].components['minecraft:support'],undefined,`${file} stays a full cube`);
    }
}
