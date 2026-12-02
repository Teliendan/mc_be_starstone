// panelComponent.js
//
// Hardlight Panel: placement discovery for the one custom component (docs/DESIGN.md "Hardlight Panel").
// Facing and on/off are native block states (placement_direction trait, starstone:powered), so the component
// has no other behaviour: a placed panel is discovered like any other Starstone block, merges into its panel
// group and the group's power is evaluated in slices (networkController.js).
import { system, world, BlockTypes } from "@minecraft/server";
import { HARDLIGHT_PANEL_ID } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";
import { configurePanelFeeds } from "./networkEvents.js";
import { panelFeederChanged } from "./networkController.js";

// Held items that place a block though their id is not a block id (vanilla signs, banners, redstone dust, string).
const PLACER_ITEM = /(_sign|banner|^minecraft:redstone|^minecraft:string)$/;

// A click on a panel with an item that places a block is refused, except another panel (walls are built by clicking
// panels). Reason: `support: stair` without stair states gives no support on other blocks, but with the panel's
// facing_direction state buttons and Lothlorien antlers still attached (owner in game 2026-12-02, Bedrock 1.26.65).
export function refusesPlacementOn(block, itemStack) {
    if (block?.typeId !== HARDLIGHT_PANEL_ID || !itemStack) return false;
    const id = itemStack.typeId;
    if (id === HARDLIGHT_PANEL_ID) return false;
    if (PLACER_ITEM.test(id)) return true;
    try { return BlockTypes.get(id) !== undefined; } catch { return false; }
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
