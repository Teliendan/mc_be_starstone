import { register } from 'node:module';
register('./shims/minecraft-server-loader.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
export const mc = await import('./shims/minecraft-server.mjs');
const runs = [], jobs = [];
export const intervals = [];
globalThis.__mcRun = cb => { runs.push(cb); return runs.length; };
globalThis.__mcRunJob = job => { jobs.push(job); return jobs.length; };
globalThis.__mcRunInterval = cb => intervals.push(cb);
globalThis.__mcWorldSubscribers = {};
globalThis.__mcWorldBeforeSubscribers = {};
const language = new Map(readFileSync('starstone_rp/texts/en_US.lang','utf8')
    .split(/\r?\n/).filter(line=>line && !line.startsWith('#')).map(line=>{
        const equals=line.indexOf('=');
        return [line.slice(0,equals),line.slice(equals+1)];
    }));
export function renderRawMessage(value) {
    if (typeof value === 'string') return value;
    if (Array.isArray(value?.rawtext)) return value.rawtext.map(renderRawMessage).join('');
    if (typeof value?.text === 'string') return value.text;
    if (typeof value?.translate !== 'string' || !language.has(value.translate)) throw new Error(`Missing message translation: ${value?.translate}`);
    // Shared helper payload: no `with` without arguments, otherwise { rawtext: [...] } (nested RawMessages allowed).
    if (value.with !== undefined && (!Array.isArray(value.with?.rawtext) || value.with.rawtext.length === 0)) throw new Error('Translation arguments must be a non-empty rawtext container');
    const args=(value.with?.rawtext || []).map(renderRawMessage);
    const template=language.get(value.translate);
    if (value.translate.startsWith('tel_starstone.message.')) {
        if (/(^|[^%])%[1-9]\d*/.test(template)) throw new Error(`Unsupported bare positional placeholder: ${value.translate}`);
        const count=(template.match(/%s/g)||[]).length;
        if (args.length!==count) throw new Error(`Translation argument count ${args.length} does not match ${count}: ${value.translate}`);
    }
    let sequential=0;
    return template.replace(/%%([1-9]\d*)|%s/g,(_,index)=>{
        const position=index ? Number(index)-1 : sequential++;
        if (args[position] === undefined) throw new Error(`Missing translation argument ${position+1}: ${value.translate}`);
        return args[position];
    });
}
export async function drain() {
    for (let turn = 0; turn < 100000; turn++) {
        for (const cb of runs.splice(0)) cb();
        for (const job of jobs.splice(0)) if (!job.next().done) jobs.push(job);
        await Promise.resolve();
        await Promise.resolve();
        // Longer promise chains (gates, sliced jobs) settle within one macrotask.
        if (!runs.length && !jobs.length) await new Promise(resolve => setImmediate(resolve));
        if (!runs.length && !jobs.length) return;
    }
    throw new Error('Scheduler did not finish');
}
// Default (first) value of every state of the two inner-corner blocks, from their JSON.
const cornerDefaults = Object.fromEntries(['inner_corner', 'inner_corner_trench'].map(name => {
    const block = JSON.parse(readFileSync(`starstone_bp/blocks/${name}.json`, 'utf8'))['minecraft:block'];
    return [block.description.identifier,
        Object.fromEntries(Object.entries(block.description.states).map(([key, values]) => [key, values[0]]))];
}));
globalThis.__mcResolvePermutation = (id, states = {}) => permutation(id, { ...(cornerDefaults[id] || {}), ...states });
function permutation(id, states) {
    return {
        type: { id },
        getState: key => states[key],
        getAllStates: () => ({ ...states }),
        withState(key, value) {
            if (!(key in states)) throw new Error(`Unknown state ${key} on ${id}`);
            return permutation(id, { ...states, [key]: value });
        },
        // Water washes these block types away (flowers, torches): a test sets globalThis.__mcWashable (Set of ids).
        canBeDestroyedByLiquidSpread: () => globalThis.__mcWashable?.has(id) === true,
        isLiquidBlocking: () => id === 'minecraft:stone' || id === 'tel_starstone:generator' || id === 'tel_starstone:conduit' ||
            id === 'tel_starstone:conduit_elbow'
    };
}
export function fixture() {
    const store = new Map();
    const unloaded = new Set();
    const dim = {
        id: 'minecraft:overworld',
        isChunkLoaded: ({ x,y,z }) => !unloaded.has(`${x},${y},${z}`),
        getBlock(p) {
            if (p.y < -64 || p.y > 319) throw new Error('Out of bounds');
            if (!dim.isChunkLoaded(p)) return undefined;
            return store.get(`${p.x},${p.y},${p.z}`) || make('minecraft:air', p.x,p.y,p.z, {});
        },
        heightRange: { min: -64, max: 320 },
        // Trivial Dimension.getBlocks: filters the placed blocks inside the volume by type.
        getBlocks(volume, { includeTypes = [] } = {}, allowUnloadedChunks = false) {
            const { from, to } = volume;
            const found = [];
            for (const block of store.values()) {
                const { x, y, z } = block.location;
                if (x < from.x || x > to.x || y < from.y || y > to.y || z < from.z || z > to.z) continue;
                if (!includeTypes.includes(block.typeId)) continue;
                if (!allowUnloadedChunks && !dim.isChunkLoaded(block.location)) continue;
                found.push({ x, y, z });
            }
            return { getBlockLocationIterator: () => found[Symbol.iterator]() };
        },
        xp: [],
        // Hardlight Panel switch sounds (and any other playSound): { id, location } in call order.
        sounds: [],
        playSound(id, location, options) { dim.sounds.push({ id, location, options }); },
        // One listening player at the origin by default; a player sound lands in the same list.
        players: [],
        getPlayers() { return dim.players; },
        spawnXp(location, amount) { dim.xp.push({ location, amount }); },
        runCommand(command) {
            const [,x,y,z] = command.split(' ');
            store.delete(`${x},${y},${z}`);
            return { successCount: 1 };
        }
    };
    function make(id,x,y,z,states) {
        return {
            type: { id }, typeId: id, isValid: true, isAir: id === 'minecraft:air', isLiquid: false,
            // Waterlogging (Hardlight Panel): the writer clears it on switch-on; waterWrites counts the calls.
            isWaterlogged: false,
            setWaterlogged(value) { this.isWaterlogged = value; this.waterWrites = (this.waterWrites || 0) + 1; },
            dimension: dim, location: { x,y,z }, permutation: permutation(id, states), writes: 0,
            center() { return { x: x + 0.5, y: y + 0.5, z: z + 0.5 }; },
            getRedstonePower() { return this.redstonePower; },
            // A permutation of another block type changes the block, as in game.
            setPermutation(perm) { this.permutation = perm; this.type = perm.type; this.typeId = perm.type.id; this.writes++; },
            setType(typeId) { store.set(`${x},${y},${z}`, make(typeId,x,y,z,{})); }
        };
    }
    function put(id,x,y,z,states = {}) {
        const defaults = id === 'tel_starstone:generator' ? { 'tel_starstone:enabled': true, 'tel_starstone:redstone_powered': false } :
            cornerDefaults[id] ? cornerDefaults[id] :
            id === 'tel_starstone:bridge' ? { 'minecraft:block_face': 'up', 'tel_starstone:powered_ns': false, 'tel_starstone:powered_ew': false } :
            id === 'tel_starstone:conduit' ? { 'minecraft:facing_direction': 'up', 'tel_starstone:powered': false } :
            id === 'tel_starstone:conduit_elbow' ? { 'tel_starstone:bend': 'up_south', 'tel_starstone:powered': false } :
            id === 'tel_starstone:hardlight_panel' ? { 'tel_starstone:facing': 'north', 'tel_starstone:powered': false } :
            // Timed devices have no block_face: the native facing_direction carries the way the player looked.
            id === 'tel_starstone:spike_trap' || id === 'tel_starstone:flame_jet' ?
                { 'minecraft:facing_direction': 'down', 'tel_starstone:setting': 0, 'tel_starstone:powered': false } :
            // The Sorter keeps the clicked face and the way the player looked (constants.js sorterFaces).
            id === 'tel_starstone:sorter' ? { 'minecraft:block_face': 'up', 'minecraft:cardinal_direction': 'north', 'tel_starstone:powered': false } :
            // The pads are never turned; only the Launch Pad has a height.
            id === 'tel_starstone:launch_pad' ? { 'tel_starstone:setting': 0, 'tel_starstone:powered': false } :
            id === 'tel_starstone:landing_pad' ? { 'tel_starstone:powered': false } :
            // The Hologram Pedestal has neither block_face nor mount: its mount face is fixed (constants.js FIXED_MOUNT_FACE).
            id === 'tel_starstone:hologram_pedestal' ? { 'tel_starstone:setting': 0, 'tel_starstone:powered': false } :
            // Neon letters have no block_face: their 12-value mount carries the face (constants.js mountFaceOf).
            id.startsWith('tel_starstone:neon_') ? { 'tel_starstone:mount': 'up_north', 'tel_starstone:powered': false,
                ...(id.endsWith('_dyed') ? { 'tel_starstone:color': 'white' } : {}) } :
            id === 'tel_starstone:redstone_input' || id === 'tel_starstone:redstone_output' ?
                { 'minecraft:block_face': 'up', 'tel_starstone:powered': false, 'tel_starstone:star_powered': false, 'tel_starstone:arms_ne': 0, 'tel_starstone:arms_sw': 0 } :
            { 'minecraft:block_face': 'up', 'tel_starstone:powered': false, 'tel_starstone:connections': 0 };
        const block = make(id,x,y,z, { ...defaults, ...states });
        store.set(`${x},${y},${z}`, block);
        return block;
    }
    dim.players.push({ typeId: 'minecraft:player', isValid: true, location: { x: 0, y: 0, z: 0 },
        playSound(id, options) { dim.sounds.push({ id, location: options?.location, options, player: this }); } });
    return { dim, put, store, unloaded };
}
// A dynamic-property store on the fake world (undefined deletes, as the engine does).
export function worldProperties() {
    const props = new Map();
    mc.world.getDynamicProperty = key => props.get(key);
    mc.world.getDynamicPropertyIds = () => [...props.keys()];
    mc.world.setDynamicProperty = (key, value) => value === undefined ? props.delete(key) : props.set(key, value);
    return props;
}
export function player(dim, target) {
    return {
        typeId: 'minecraft:player', isValid: true, dimension: dim, location: { x:0,y:0,z:0 }, messages: [], rawMessages: [],
        sendMessage(text) { this.messages.push(renderRawMessage(text)); this.rawMessages.push(text); },
        getBlockFromViewDirection() { return target ? { block: target } : undefined; },
        properties: new Map(), items: [],
        getDynamicProperty(key) { return this.properties.get(key); },
        setDynamicProperty(key, value) { this.properties.set(key, value); },
        getComponent(id) { return id === 'minecraft:inventory' ? { container: { addItem: (stack) => { this.items.push(stack); } } } : undefined; }
    };
}
