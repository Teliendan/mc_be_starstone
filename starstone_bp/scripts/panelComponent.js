// panelComponent.js
//
// Hardlight Panel: placement discovery for the one custom component (docs/DESIGN.md "Hardlight Panel").
// Facing and on/off are native block states (placement_direction trait, starstone:powered), so the component
// has no other behaviour: a placed panel is discovered like any other Starstone block, merges into its panel
// group and the group's power is evaluated in slices (networkController.js).
import { system, world } from "@minecraft/server";
import { HARDLIGHT_PANEL_ID } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";
import { configurePanelFeeds } from "./networkEvents.js";
import { panelFeederChanged } from "./networkController.js";

// Held items whose block needs support from the face it is placed against: vanilla families and the Lothlorien
// mounted blocks. Item ids, not block ids (signs, banners, redstone dust and string place blocks of other ids).
const NEEDS_SUPPORT = new RegExp([
    '^minecraft:(redstone|string|frame|glow_frame|ladder|lever|rail|repeater|comparator|tripwire_hook|vine|glow_lichen|sculk_vein|sign|bell)$',
    // Face-attached growths (icicles, ice crystals, amethyst buds, dripstone, sulfur spikes) and coral fans. Mob heads stay
    // allowed: in vanilla a head needs no support (it stays when its block is removed).
    '^minecraft:(icicle|ice_crystal|amethyst_cluster|small_amethyst_bud|medium_amethyst_bud|large_amethyst_bud|pointed_dripstone|sulfur_spike)$',
    '_coral_fan$', '_button$', 'torch$', '_sign$', 'banner$', '_rail$', 'pressure_plate$', 'carpet$', 'candle$', '_door$',
    '^minecraft:(soul_|copper_|exposed_copper_|weathered_copper_|oxidized_copper_|waxed_[a-z_]*)?lantern$',
    '^lothlorien:(deer_antler|elven_chandelier|elven_lantern|elven_lantern_heartwood|elven_rope|firefly_jar|chrysalis)$'
].join('|'));

// A click on a panel with an item whose block needs support is refused, as a torch is. Reason: `support: stair`
// without stair states gives no support on other blocks, but with the panel's facing_direction state buttons and
// Lothlorien antlers still attached (owner in game 2026-12-02, Bedrock 1.26.65). Full blocks and other panels place
// against a panel as against any block (owner decision 2026-12-03). The list is kept and extended with the 1.26.70
// face-attached items (owner 2026-12-10: a `minecraft:block_face` placement probe was rejected because the panel then
// places against the clicked face instead of the near-edge placement the owner is used to).
export function refusesPlacementOn(block, itemStack) {
    if (block?.typeId !== HARDLIGHT_PANEL_ID || !itemStack) return false;
    return NEEDS_SUPPORT.test(itemStack.typeId);
}

export function registerPanelController() {
    world.beforeEvents.playerInteractWithBlock.subscribe(event => {
        if (refusesPlacementOn(event.block, event.itemStack)) event.cancel = true;
    });
    // A feeding lane's power change re-evaluates the panel groups it feeds (powerPropagation -> networkEvents).
    // Without this a generator switch never reached a wall (owner in game, 2026-12-02).
    configurePanelFeeds({ feederChanged: panelFeederChanged });
    system.beforeEvents.startup.subscribe((init) => {
        init.blockComponentRegistry.registerCustomComponent(HARDLIGHT_PANEL_ID, {
            onPlace({ block }) { schedulePlaced(block); }
        });
    });
}
