// sorterMachines.js
//
// Which slots of a furnace or brewing stand the Sorter may fill and empty (docs/SORTER.md): the vanilla hopper's rules.
// The script API can neither ask a block whether it takes an item nor an item whether it burns, so the lists are ours.
// Other add-ons' items burn by vanilla tag: minecraft:fuel itself is invisible to scripts [in game]. An item missing here is
// simply not moved; a hopper in between always works.

const FURNACES = new Set(["furnace", "lit_furnace", "blast_furnace", "lit_blast_furnace", "smoker", "lit_smoker"]);
const STAND = "brewing_stand";
const set = names => new Set(names.split(/\s+/));

// Bedrock fuels. Carpets burn only in Java; crimson and warped wood burns in neither edition.
const FUELS = set(`lava_bucket coal charcoal coal_block dried_kelp_block blaze_rod stick bowl ladder scaffolding bamboo
    bookshelf chiseled_bookshelf lectern composter chest trapped_chest barrel crafting_table cartography_table fletching_table
    smithing_table loom daylight_detector jukebox noteblock bow crossbow fishing_rod banner trapdoor fence_gate
    mangrove_roots mangrove_propagule azalea flowering_azalea deadbush leaf_litter short_dry_grass tall_dry_grass`);
const WOODEN = new RegExp("^(stripped_)?(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|poplar|bamboo)_" +
    "(log|wood|block|planks|slab|stairs|pressure_plate|button|trapdoor|fence|fence_gate|door|sign|hanging_sign|shelf|" +
    "sapling|boat|chest_boat|raft|chest_raft|mosaic|mosaic_slab|mosaic_stairs)$");
const OTHER_FUEL = /^(wooden_(slab|pressure_plate|button|door|sword|spear|shovel|pickaxe|axe|hoe)|[a-z_]+_wool)$/;

// On other add-ons' items only: crimson and warped planks and slabs carry these too. A block's own tags, such as wood, are
// also on its item [in game].
const FUEL_TAGS = ["wood", "minecraft:logs_that_burn", "minecraft:planks", "minecraft:wooden_slabs", "minecraft:coals"];

// The reagents of the vanilla brewing recipes.
const REAGENTS = set(`blaze_powder breeze_rod dragon_breath fermented_spider_eye ghast_tear glowstone_dust golden_carrot
    gunpowder magma_cream nether_wart phantom_membrane pufferfish rabbit_foot redstone slime speckled_melon spider_eye stone
    sugar turtle_helmet web`);
const BOTTLES = set("potion splash_potion lingering_potion");

const vanillaName = typeId => (typeId.startsWith("minecraft:") ? typeId.slice(10) : undefined);

export function isFuel(item) {
    const name = vanillaName(item.typeId);
    if (name === undefined) return FUEL_TAGS.some(tag => item.hasTag(tag));
    return FUELS.has(name) || WOODEN.test(name) || OTHER_FUEL.test(name);
}

// Furnace slots: 0 ingredient, 1 fuel, 2 result. Brewing stand: 0 ingredient, 1-3 bottles, 4 blaze powder.
export function isMachine(blockId) {
    const name = vanillaName(blockId);
    return FURNACES.has(name) || name === STAND;
}

// Slots that take this item through the machine's top (fromAbove) or a side; empty when it is refused.
export function fillSlots(blockId, fromAbove, item) {
    const name = vanillaName(item.typeId);
    if (FURNACES.has(vanillaName(blockId))) return fromAbove ? [0] : isFuel(item) ? [1] : [];
    if (fromAbove) return REAGENTS.has(name) ? [0] : [];
    return name === "blaze_powder" ? [4] : BOTTLES.has(name) ? [1, 2, 3] : [];
}

export const CRAFTER = "minecraft:crafter";

// Put a stack into a crafter as a hopper does, one item at a time: the first empty slot in reading order, then the smallest
// stack of the same item. Switched-off slots are skipped. `grid` is its minecraft:recipe_processing component.
export function fillCrafter(grid, item) {
    const slots = [];
    for (let slot = 0; slot < grid.inputSlotCount; slot++) {
        if (!grid.getInputSlotEnabled(slot)) continue;
        const there = grid.getInputItem(slot);
        if (!there || there.isStackableWith(item)) slots.push({ slot, before: there?.amount ?? 0, amount: there?.amount ?? 0 });
    }
    const count = item.amount;
    let placed = 0;
    while (placed < count) {
        let least;
        for (const entry of slots) if (!least || entry.amount < least.amount) least = entry;
        if (!least || least.amount >= item.maxAmount) break;
        least.amount++;
        placed++;
    }
    for (const { slot, before, amount } of slots) {
        if (amount === before) continue;
        const stack = item.clone();
        stack.amount = amount;
        grid.setInputItem(slot, stack);
    }
    return placed;
}

const FURNACE_OUT = [2, 1], STAND_OUT = [1, 2, 3];

// Slots to empty from below: the result, the bucket a lava bucket leaves in the fuel slot, the bottles.
export const emptySlots = blockId => (FURNACES.has(vanillaName(blockId)) ? FURNACE_OUT : STAND_OUT);
export const staysInside = (slots, slot, itemId) => slots === FURNACE_OUT && slot === 1 && itemId !== "minecraft:bucket";
