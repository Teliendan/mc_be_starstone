// neonLetters.js
//
// Neon letters (optional pack starstone_letters_bp; design in docs/NEON-LETTERS.md). Each glyph is two blocks:
// `starstone:neon_<key>` in Starstone blue (item, recipe, drop) and the hidden `starstone:neon_<key>_dyed` with
// the 16 dye colours. A dye on a letter swaps to the dyed block, Starstone Dust swaps back; one item is used
// outside Creative, like dyeing sign text. Both are flat consumers like the Lamp (constants.js KIND_BY_ID).
//
// Letters attach the shared surface component (support check, discovery, break scheduling); its placement hook
// adds the 12-value mount: a wall face, or up_/down_ plus the direction the player faced.

import { BlockPermutation, BlockTypes, EquipmentSlot, GameMode, ItemStack, system, world } from "@minecraft/server";
import { STATE_MOUNT, STATE_COLOR, STATE_POWERED, NEON_DYED_IDS, NEON_IDS, CABLE_ID, INNER_CORNER_IDS } from "./constants.js";
import { handleElectricalBreak } from "./electricalBreak.js";

export const NEON_DYES = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime",
    "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"];
const DUST_ID = "starstone:dust";
const DYED_SUFFIX = "_dyed";

// Scripted arm swing (RP animations/swing.animation.json): the engine does not swing for dye or Dust on a letter. Others
// and F5 see it, the player's own first-person view does not (bedrock-scripting arm-swing.md).
const SWING = "animation.starstone.swing";
const SWING_OPTIONS = { controller: "starstone.swing", stopExpression: "query.all_animations_finished", blendOutTime: 0 };

// The ids of `ids` that this world registers: letter ids exist only while the letters pack is on, and engine
// filters are given registered types only.
export function presentIds(ids) {
    const out = [];
    for (const id of ids) {
        try { if (BlockTypes.get(id)) out.push(id); } catch { /* not available */ }
    }
    return out;
}

// Bedrock yaw: 0 faces south, 90 west, 180 north, -90 east.
export function facingOfYaw(yaw) {
    const a = (((yaw ?? 180) % 360) + 360) % 360;
    if (a < 45 || a >= 315) return "south";
    if (a < 135) return "west";
    if (a < 225) return "north";
    return "east";
}

// The mount for a placement on `face` (the support face, lower or upper case) by a player looking along `yaw`.
export function mountFor(face, yaw) {
    const f = String(face).toLowerCase();
    if (f === "up" || f === "down") return `${f}_${facingOfYaw(yaw)}`;
    return f;
}

// What using `itemTypeId` on a letter does: { id, color } for the block to swap to (color undefined for the
// plain block), "same" when the letter already has that colour (nothing used), undefined when the item does
// nothing to letters.
export function neonRecolor(typeId, color, itemTypeId) {
    const dyed = typeId.endsWith(DYED_SUFFIX);
    const plainId = dyed ? typeId.slice(0, -DYED_SUFFIX.length) : typeId;
    if (itemTypeId === DUST_ID) return dyed ? { id: plainId, color: undefined } : "same";
    const match = /^minecraft:(.+)_dye$/.exec(itemTypeId ?? "");
    if (!match || !NEON_DYES.includes(match[1])) return undefined;
    if (dyed && color === match[1]) return "same";
    return { id: plainId + DYED_SUFFIX, color: match[1] };
}

function useOne(player, equippable, item) {
    if (player.getGameMode() === GameMode.Creative) return;
    if (item.amount > 1) {
        item.amount -= 1;
        equippable.setEquipment(EquipmentSlot.Mainhand, item);
    } else {
        equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
    }
}

function recolor({ block, player }, itemTypeId) {
    if (!player?.isValid || !block?.isValid) return;
    const equippable = player.getComponent("minecraft:equippable");
    const item = equippable?.getEquipment(EquipmentSlot.Mainhand);
    if (!item || item.typeId !== itemTypeId) return;
    const permutation = block.permutation;
    const result = neonRecolor(block.typeId, permutation.getState(STATE_COLOR), item.typeId);
    if (!result || result === "same") return;
    const states = {
        [STATE_MOUNT]: permutation.getState(STATE_MOUNT),
        [STATE_POWERED]: Boolean(permutation.getState(STATE_POWERED)),
    };
    if (result.color !== undefined) states[STATE_COLOR] = result.color;
    block.setPermutation(BlockPermutation.resolve(result.id, states));
    block.dimension.playSound("sign.dye.use", block.center());
    useOne(player, equippable, item);
    player.playAnimation(SWING, SWING_OPTIONS);
}

// Letters have no component of their own (the core would register it whether or not the optional pack is on, and
// the Content Log warns about a component no block uses): they attach the shared `starstone:surface`, whose hooks
// call these two. Placement against a letter therefore works like against a Lamp (owner 2026-12-03).
// Placement: a block whose permutation has the mount state takes it from the clicked face and the player.
export function applyMountOnPlace(event) {
    try {
        if (event.permutationToPlace.getState(STATE_MOUNT) === undefined) return;
    } catch {
        return; // no mount state: not a letter
    }
    try {
        event.permutationToPlace = event.permutationToPlace.withState(STATE_MOUNT,
            mountFor(event.face, event.player?.getRotation().y));
    } catch {
        event.cancel = true;
    }
}

// Break: split the network here, because no engine-filtered break subscription names letter ids (the pack may be
// off). Core blocks get their split from main.js's filtered subscription.
export function splitOnLetterBreak(event) {
    if (NEON_IDS.has(event.brokenBlockPermutation?.type?.id)) handleElectricalBreak(event);
}

// Recolour: dye or Starstone Dust used on a letter. A world event because the letters have no component of their
// own. It fires on every block click, so the checks are ordered by cost and the work is deferred one tick (before
// events are read-only). Nothing is cancelled: dye and Dust have no vanilla effect on a block.
const DYE_ITEM = /^minecraft:.+_dye$/;
export function recolorGate(event) {
    if (!event.isFirstEvent) return;
    const itemId = event.itemStack?.typeId;
    if (itemId === undefined || (itemId !== DUST_ID && !DYE_ITEM.test(itemId))) return;
    const { block, player } = event;
    if (!NEON_IDS.has(block?.typeId)) return;
    system.run(() => {
        // One tick later: re-check only the target block and the selected slot's item type.
        if (!block.isValid || !NEON_IDS.has(block.typeId)) return;
        recolor({ block, player }, itemId);
    });
}
export function registerNeonRecolor() {
    world.beforeEvents.playerInteractWithBlock.subscribe(recolorGate);
}

// Creative pick-block gives a block's own auto item. For the hidden dyed letter that is a grey raw item (owner in game
// 2026-12-02); for a cable and an inner corner it is a second item beside the crafted one, which does not stack with it
// and fits no recipe. Nothing else can put one in an inventory but /give. It becomes the item the block drops.
// No includeItems filter: engine filters never name letter ids (the pack may be off); the check is one Map lookup.
const PICKED_ITEM = new Map([
    [CABLE_ID, "starstone:cable_item"],
    ...[...INNER_CORNER_IDS].map(id => [id, "starstone:inner_corner_item"]),
    ...NEON_DYED_IDS.map(id => [id, id.slice(0, -DYED_SUFFIX.length)])
]);
export function pickedItemOf(typeId) {
    return PICKED_ITEM.get(typeId);
}
export function replacePickedItem({ player, slot, itemStack }) {
    const item = pickedItemOf(itemStack?.typeId);
    if (!item) return;
    try { player.getComponent("minecraft:inventory").container.setItem(slot, new ItemStack(item, itemStack.amount)); }
    catch { /* player gone or slot changed meanwhile */ }
}
export function registerPickFix() {
    world.afterEvents.playerInventoryItemChange.subscribe(replacePickedItem, { ignoreQuantityChange: true });
}
