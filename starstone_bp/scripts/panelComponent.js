// panelComponent.js
//
// Hardlight Panel: placement discovery for the one custom component (docs/DESIGN.md "Hardlight Panel").
// Facing (starstone:facing, set on placement) and on/off (starstone:powered) are block states, so the component
// has no other behaviour: a placed panel is discovered like any other Starstone block, merges into its panel
// group and the group's power is evaluated in slices (networkController.js).
import { system } from "@minecraft/server";
import { HARDLIGHT_PANEL_ID } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";
import { configurePanelFeeds } from "./networkEvents.js";
import { panelFeederChanged } from "./networkController.js";

// Facing is the panel's own block state starstone:facing, not the placement_direction trait: with the trait the engine
// gave full support to vanilla attachments even with `support: stair` (owner probe, Bedrock 1.26.70, 2026-12-10); with
// an own state the block's `minecraft:support {"shape": "stair"}` makes the engine itself refuse buttons, torches,
// lanterns, levers, rails and the 1.26.70 face-attached growths. No refusal list in script. Known limit: custom blocks of
// other mods (Lothlorien antlers) can still attach until beta Block.canPlace is stable (docs/VANILLA_PARITY.md).
//
// Value = what facing_direction would be: the way the player looked. Vertical rule is the one verified in game against a
// real piston (bedrock-blocks powered-devices.md "Piston-style facing"): eyes within 2 blocks horizontally of the cell
// centre and more than 2 above its base -> the front points up (facing 'down'); eyes below its base -> 'up'; else the
// dominant horizontal look axis.
export function panelFacingFor(block, player) {
    const eyes = player.getHeadLocation();
    const look = player.getViewDirection();
    const dx = eyes.x - (block.x + 0.5), dz = eyes.z - (block.z + 0.5), dy = eyes.y - block.y;
    if (Math.abs(dx) < 2 && Math.abs(dz) < 2) {
        if (dy > 2) return "down";
        if (dy < 0) return "up";
    }
    if (Math.abs(look.x) > Math.abs(look.z)) return look.x > 0 ? "east" : "west";
    return look.z > 0 ? "south" : "north";
}

export function registerPanelController() {
    // A feeding lane's power change re-evaluates the panel groups it feeds (powerPropagation -> networkEvents).
    // Without this a generator switch never reached a wall (owner in game, 2026-12-02).
    configurePanelFeeds({ feederChanged: panelFeederChanged });
    system.beforeEvents.startup.subscribe((init) => {
        init.blockComponentRegistry.registerCustomComponent(HARDLIGHT_PANEL_ID, {
            onPlace({ block }) { schedulePlaced(block); },
            beforeOnPlayerPlace(event) {
                if (!event.player) return;
                event.permutationToPlace = event.permutationToPlace.withState("starstone:facing", panelFacingFor(event.block, event.player));
            }
        });
    });
}
