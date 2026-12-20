// Minimal @minecraft/server fake for Node tests that exercise deferred work.
// Tests provide the callback implementations through globalThis.
// BlockPermutation.resolve builds a fixture permutation (runtimeFixture.mjs).
export const BlockPermutation = {
    resolve: (id, states) => globalThis.__mcResolvePermutation(id, states)
};
export const system = {
    afterEvents: { scriptEventReceive: { subscribe() {} } },
    run: (callback) => globalThis.__mcRun(callback),
    runJob: (job) => globalThis.__mcRunJob(job),
    runInterval: (callback, tickInterval) =>
        globalThis.__mcRunInterval(callback, tickInterval),
    clearRun: id => globalThis.__mcClearRun?.(id),
    // Tests may advance it (Conduit Elbow click records are matched by tick).
    currentTick: 0
};

// Subscribers registered by production modules (main.js, cableComponent.js) go
// into a global registry so a test can find them regardless of which module
// instance (@minecraft/server resolved via the loader vs. a direct import)
// owns the object that calls `.subscribe()`.
const dynamicProperties = new Map();
export const world = {
    getDimension(id) {
        const dimension = globalThis.__mcDimensions?.get(id);
        if (!dimension) throw new Error(`Unknown dimension ${id}`);
        return dimension;
    },
    getAllPlayers: () => globalThis.__mcPlayers || [],
    getDynamicProperty: (key) => dynamicProperties.get(key),
    getDynamicPropertyIds: () => [...dynamicProperties.keys()],
    // Test estimate only; production uses the actual engine byte counter.
    getDynamicPropertyTotalByteCount: () => [...dynamicProperties.values()].reduce((sum,value)=>sum+Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value),'utf8'),0),
    setDynamicProperty(key, value) {
        if (value === undefined) dynamicProperties.delete(key);
        else dynamicProperties.set(key, value);
    },
    beforeEvents: {
        playerBreakBlock: { subscribe(cb) { ((globalThis.__mcWorldBeforeSubscribers ??= {}).playerBreakBlock ??= []).push(cb); } },
        playerInteractWithBlock: { subscribe(cb) { ((globalThis.__mcWorldBeforeSubscribers ??= {}).playerInteractWithBlock ??= []).push(cb); } },
        entityHurt: { subscribe(cb, options) { ((globalThis.__mcWorldBeforeSubscribers ??= {}).entityHurt ??= []).push(Object.assign(cb, { options })); } }
    },
    afterEvents: {
        playerButtonInput: { subscribe(cb, options) { (globalThis.__mcWorldSubscribers.playerButtonInput ??= []).push(Object.assign(cb, { options })); } },
        blockExplode: { subscribe(cb) { (globalThis.__mcWorldSubscribers.blockExplode ??= []).push(cb); } },
        playerInventoryItemChange: { subscribe(cb) { (globalThis.__mcWorldSubscribers.playerInventoryItemChange ??= []).push(cb); } },
        pistonActivate: { subscribe(cb) { (globalThis.__mcWorldSubscribers.pistonActivate ??= []).push(cb); } },
        playerLeave: { subscribe(cb) { (globalThis.__mcWorldSubscribers.playerLeave ??= []).push(cb); } },
        playerSpawn: {
            subscribe(cb) {
                (globalThis.__mcWorldSubscribers.playerSpawn ??= []).push(cb);
            }
        },
        worldLoad: {
            subscribe(cb) {
                (globalThis.__mcWorldSubscribers.worldLoad ??= []).push(cb);
            }
        },
        playerPlaceBlock: {
            subscribe(cb) {
                (globalThis.__mcWorldSubscribers.playerPlaceBlock ??= []).push(
                    cb
                );
            }
        },
        playerBreakBlock: {
            subscribe(cb) {
                (globalThis.__mcWorldSubscribers.playerBreakBlock ??= []).push(
                    cb
                );
            }
        }
    },
    runtime: {}
};
// Axis-aligned block volume, as built by repair.js for Dimension.getBlocks.
export class BlockVolume {
    constructor(from, to) { this.from = from; this.to = to; }
}
export class LiquidType { static Water = "Water"; }
// Records what a script sets, for particle assertions.
export class MolangVariableMap {
    constructor() { this.values = {}; }
    setFloat(name, value) { this.values[name] = value; }
    setVector3(name, value) { this.values[name] = { ...value }; }
}
// Registered block types: a test sets globalThis.__mcBlockTypes (Set of ids); default = none of the optional
// neon letters, as in a world without the letters pack.
export const BlockTypes = { get: id => (globalThis.__mcBlockTypes?.has(id) ? { id } : undefined) };
export const EquipmentSlot = { Mainhand: "Mainhand" };
// Registered item types: a test sets globalThis.__mcItemTypes (Set of ids); default = every id is known.
export const ItemTypes = { get: id => (!globalThis.__mcItemTypes || globalThis.__mcItemTypes.has(id) ? { id } : undefined) };
export const GameMode = { Creative: "Creative", Survival: "Survival", Spectator: "Spectator" };
export const InputButton = { Jump: "Jump", Sneak: "Sneak" };
export const ButtonState = { Pressed: "Pressed", Released: "Released" };
export const EntityDamageCause = { fall: "fall" };
export class BlockSourceType {}
export class ItemStack {
    constructor(typeId, amount = 1) {
        this.typeId = typeId;
        this.amount = amount;
    }
    // Tags a test assigns per item id: globalThis.__mcItemTags (Map id -> string[]).
    getTags() { return globalThis.__mcItemTags?.get(this.typeId) ?? []; }
    get localizationKey() { return `item.${this.typeId}`; }
}
