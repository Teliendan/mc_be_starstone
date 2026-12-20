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
import { registerNeonRecolor, registerPickFix } from "./neonLetters.js";
import { registerConduitElbow } from "./conduitElbow.js";
import { registerHologramPedestal } from "./hologramPedestal.js";
import { registerSorter } from "./sorter.js";
import { registerLaunchPad } from "./launchPad.js";
import { registerManual } from "./manual.js";

// Placement discovery runs from each block component's onPlace hook (cableComponent.js,
// generatorComponent.js): the new node is discovered and merged into the runtime
// index, while unrelated cached networks stay untouched.

// Engine-side event filter for core blocks; neon letters report their own breaks (electricalBreak.js).
world.afterEvents.playerBreakBlock.subscribe(handleElectricalBreak, { blockTypes: CORE_ELECTRICAL_IDS });

// The only gated block is the ore, which is not electrical but may support a cable.
registerHarvestGate(({ block }) => scheduleAffected(block));
registerOreExperience();

registerCableComponent();

// React to generator toggles with a power-only recompute of the
// containing network, never a topology rebuild.
registerGeneratorController();

// Expose the bounded /scriptevent diagnostics and rebuild
// commands to players.
registerDiagnostics();
registerRecovery();
registerMutationController();
registerChunkController();
registerRedstoneAdapters();
registerPistonController();

// Spike Trap: shared beat, display entity, damage step and kill credit (docs/TRAPS.md).
registerTimedDevices();

// Hardlight Panel: placement discovery; panel groups follow their feeding networks (docs/FORCE-FIELD.md).
registerPanelController();

// Creative pick-block on a dyed letter, cable or inner corner gives the normal item; dye and Dust recolour a letter.
registerPickFix();
registerNeonRecolor();

// Conduit Elbow: the bend from the clicked face and edge, and the held-item placement hint.
registerConduitElbow();

// Hologram Pedestal: item display, settings and the power-driven hologram (docs/HOLOGRAM.md).
registerHologramPedestal();

// Sorter: moves matching items while powered (docs/SORTER.md).
registerSorter();

// Launch Pad and Landing Pad: launches on a jump or on power-on, and safe landings (docs/LAUNCH-PAD.md).
registerLaunchPad();

// Field Manual: the guide item, given once per player on first join (docs/MANUAL.md).
registerManual();
