// neonLetters.js
//
// Neon letters (optional pack starstone_letters_bp; design in docs/NEON-LETTERS.md). Each glyph is two blocks:
// `starstone:neon_<key>` in Starstone blue (item, recipe, drop) and the hidden `starstone:neon_<key>_dyed` with
// the 16 dye colours. A dye on a letter swaps to the dyed block, Starstone Dust swaps back; one item is used
// outside Creative, like dyeing sign text. Both are flat consumers like the Lamp (constants.js KIND_BY_ID).
//
// The placement component reuses the surface component (support check, discovery, break scheduling) and adds
// the 12-value mount: a wall face, or up_/down_ plus the direction the player faced.

import { BlockPermutation, BlockTypes, EquipmentSlot, GameMode } from "@minecraft/server";
import { STATE_MOUNT, STATE_COLOR, STATE_POWERED } from "./constants.js";

export const NEON_DYES = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime",
    "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"];
const DUST_ID = "starstone:dust";
const DYED_SUFFIX = "_dyed";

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

function recolor({ block, player }) {
    if (!player || !block?.isValid) return;
    const equippable = player.getComponent("minecraft:equippable");
    const item = equippable?.getEquipment(EquipmentSlot.Mainhand);
    if (!item) return;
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
}

// The block component of every letter block, built on the shared surface component.
export function neonLetterComponent(surface) {
    return {
        beforeOnPlayerPlace(event) {
            surface.beforeOnPlayerPlace(event);
            if (event.cancel) return;
            try {
                event.permutationToPlace = event.permutationToPlace.withState(STATE_MOUNT,
                    mountFor(event.face, event.player?.getRotation().y));
            } catch {
                event.cancel = true;
            }
        },
        onPlace: surface.onPlace,
        onPlayerBreak: surface.onPlayerBreak,
        onPlayerInteract: recolor,
    };
}
