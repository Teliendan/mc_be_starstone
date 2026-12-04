import { world } from "@minecraft/server";
import { CORE_ELECTRICAL_IDS } from "./constants.js";
import { handleElectricalBreak } from "./electricalBreak.js";
import { registerCableComponent, scheduleAffected } from "./cableComponent.js";
import { registerGeneratorController } from "./generatorComponent.js";
import { registerDiagnostics } from "./diagnostics.js";
import { registerRecovery } from "./repair.js";
import { registerMutationController } from "./mutationController.js";
import { registerChunkController } from "./chunkController.js";
import { registerRedstoneAdapters } from "./redstoneAdapters.js";
import { registerHarvestGate } from "./harvestGate.js";
import { registerOreExperience } from "./oreExperience.js";
import { registerPistonController } from "./pistonController.js";
import { registerTimedDevices } from "./timedDevices.js";
import { registerPanelController } from "./panelComponent.js";
import { registerNeonPickFix, registerNeonRecolor } from "./neonLetters.js";
import { registerConduitElbow } from "./conduitElbow.js";
import { registerHologramPedestal } from "./hologramPedestal.js";

// Engine-side event filter for core blocks; neon letters report their own breaks (electricalBreak.js).
world.afterEvents.worldLoad.subscribe(() => {
    console.log("[Starstone] Starstone active.");
});

// Placement discovery runs from each block component's onPlace hook (cableComponent.js,
// generatorComponent.js): the new node is discovered and merged into the runtime
// index, while unrelated cached networks stay untouched.

world.afterEvents.playerBreakBlock.subscribe(handleElectricalBreak, { blockTypes: CORE_ELECTRICAL_IDS });

// The only gated block is the ore, which is not electrical but may support a cable.
registerHarvestGate(({ block }) => scheduleAffected(block));
registerOreExperience();

registerCableComponent();

// Task 4.6: react to generator toggles with a power-only recompute of the
// containing network, never a topology rebuild.
registerGeneratorController();

// Task 5.1: expose the bounded /scriptevent diagnostics, rebuild, and debug
// commands to players.
registerDiagnostics();
registerRecovery();
registerMutationController();
registerChunkController();
registerRedstoneAdapters();
registerPistonController();

// Spike Trap: shared beat, display entity, damage step and kill credit (docs/DESIGN.md).
registerTimedDevices();

// Hardlight Panel: placement discovery; panel groups follow their feeding networks (docs/DESIGN.md).
registerPanelController();

// Neon letters: a picked dyed letter becomes the plain letter item; dye and Dust recolour a letter.
registerNeonPickFix();
registerNeonRecolor();

// Conduit Elbow: the bend from the clicked face and edge, and the held-item placement hint.
registerConduitElbow();

// Hologram Pedestal: item display, spin settings and the power-driven hologram (docs/DESIGN.md).
registerHologramPedestal();
