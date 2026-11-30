// Piston-style placement: the block's front faces the player, as for a vanilla piston or observer.
// A player standing within two blocks horizontally gets a vertical front when their eyes are more
// than two blocks above the block's base (front up) or below it (front down); otherwise the front
// turns toward them horizontally, from their look direction. The clicked face does not matter.
// The two-block box is centred on the block, so it is symmetric at negative coordinates.
// Owner request 2026-11-30. Used by the Conduit only: it stores an axis (released state), so it cannot take the
// native placement_direction trait without resetting placed conduits. The Spike Trap and Flame Jet use that
// trait; in the owner's game check it, this rule and a real piston all ended in the same direction.

const NEAR = 2;
const ABOVE = 2;

// Returns "up" | "down" | "north" | "south" | "east" | "west": the direction the front points.
export function pistonFacing(player, blockLocation) {
    const feet = player.location;
    const eyeY = player.getHeadLocation().y;
    const dx = feet.x - (blockLocation.x + 0.5);
    const dz = feet.z - (blockLocation.z + 0.5);
    if (Math.abs(dx) < NEAR && Math.abs(dz) < NEAR) {
        if (eyeY - blockLocation.y > ABOVE) return "up";
        if (blockLocation.y - eyeY > 0) return "down";
    }
    // Horizontal: against the look direction, so the front looks back at the player.
    const view = player.getViewDirection();
    if (Math.abs(view.x) > Math.abs(view.z)) return view.x > 0 ? "west" : "east";
    return view.z > 0 ? "north" : "south";
}

export const AXIS_OF_FACING = Object.freeze({ up: "y", down: "y", east: "x", west: "x", north: "z", south: "z" });

// The direction for a beforeOnPlayerPlace event, or undefined without a player (keep what the engine chose).
export function placementFacing(event) {
    const player = event.player;
    if (!player) return undefined;
    try { return pistonFacing(player, event.block.location); }
    catch { return undefined; }
}
