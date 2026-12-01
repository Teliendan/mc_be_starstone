// panelComponent.js
//
// Hardlight Panel: placement discovery for the one custom component (docs/DESIGN.md "Hardlight Panel").
// Facing and on/off are native block states (placement_direction trait, starstone:powered), so the component
// has no other behaviour: a placed panel is discovered like any other Starstone block, merges into its panel
// group and the group's power is evaluated in slices (networkController.js).
import { system } from "@minecraft/server";
import { HARDLIGHT_PANEL_ID } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";

export function registerPanelController() {
    system.beforeEvents.startup.subscribe((init) => {
        init.blockComponentRegistry.registerCustomComponent(HARDLIGHT_PANEL_ID, {
            onPlace({ block }) { schedulePlaced(block); }
        });
    });
}
