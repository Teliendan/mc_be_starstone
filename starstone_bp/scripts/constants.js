// constants.js
//
// Central registry of every Starstone identifier used by the descriptor and
// graph systems: block ids, node lanes, block kinds, local arm names, descriptor
// port names, mounting faces, block-state names and conduit axis values.
//
// Pure data only. No Minecraft imports, no side effects at load.

// Block ids.
export const CABLE_ID = "tel_starstone:cable";
export const INNER_CORNER_ID = "tel_starstone:inner_corner";
// The trench and tunnel face sets of the same Inner Corner (innerCorner.js CORNER_LAYOUTS).
export const INNER_TRENCH_ID = "tel_starstone:inner_corner_trench";
export const INNER_CORNER_IDS = new Set([INNER_CORNER_ID, INNER_TRENCH_ID]);
export const BRIDGE_ID = "tel_starstone:bridge";
export const CONDUIT_ID = "tel_starstone:conduit";
// Conduit Elbow (docs/DESIGN.md "Conduit Elbow"): a Conduit whose two ports sit on two perpendicular faces.
export const CONDUIT_ELBOW_ID = "tel_starstone:conduit_elbow";
export const CONDUIT_IDS = new Set([CONDUIT_ID, CONDUIT_ELBOW_ID]);
export const GENERATOR_ID = "tel_starstone:generator";
export const LAMP_ID = "tel_starstone:lamp";
export const REDSTONE_INPUT_ID = "tel_starstone:redstone_input";
export const REDSTONE_OUTPUT_ID = "tel_starstone:redstone_output";
export const SPIKE_TRAP_ID = "tel_starstone:spike_trap";
export const SPIKE_DISPLAY_ID = "tel_starstone:spike_trap_display";
export const FLAME_JET_ID = "tel_starstone:flame_jet";
// Hologram Pedestal (docs/HOLOGRAM.md): a floor-only consumer powered by the Lamp rule; its display entity
// shows the item type stored in the block's world property. The mount face is fixed (FIXED_MOUNT_FACE below).
export const HOLOGRAM_PEDESTAL_ID = "tel_starstone:hologram_pedestal";
export const HOLOGRAM_DISPLAY_ID = "tel_starstone:hologram_pedestal_display";
// Force Field, block hardlight_panel (docs/FORCE-FIELD.md): a thin switching sheet that conducts only to other panels; networks feed it, it never feeds back.
export const HARDLIGHT_PANEL_ID = "tel_starstone:hardlight_panel";
export const PANEL_SOUND_ON = "tel_starstone.hardlight_panel.on";
export const PANEL_SOUND_OFF = "tel_starstone.hardlight_panel.off";
export const GENERATOR_SOUND_ON = "tel_starstone.generator.on";
export const GENERATOR_SOUND_OFF = "tel_starstone.generator.off";
// Starstone Sorter (docs/SORTER.md): a free-standing item filter, powered through one inlet face.
export const SORTER_ID = "tel_starstone:sorter";
// Launch Pad and Landing Pad (docs/LAUNCH-PAD.md): a socket in the bottom, and one shared pool through touching sides.
export const LAUNCH_PAD_ID = "tel_starstone:launch_pad";
export const LANDING_PAD_ID = "tel_starstone:landing_pad";
export const PAD_IDS = new Set([LAUNCH_PAD_ID, LANDING_PAD_ID]);
// Full-cube consumers with one inlet face (docs/TRAPS.md, docs/SORTER.md): kind "machine" (the pads: "pad"), free-standing, immovable.
export const MACHINE_IDS = new Set([SPIKE_TRAP_ID, FLAME_JET_ID, SORTER_ID, ...PAD_IDS]);
// Neon letters (optional pack starstone_letters_bp, docs/NEON-LETTERS.md): a plain Starstone-blue block and a
// hidden dyed block per glyph, both flat consumers like the Lamp. Their ids exist only when that pack is on, so
// engine filters (event blockTypes, getBlocks includeTypes) must use presentIds(), never these lists directly.
export const NEON_KEYS = [..."abcdefghijklmnopqrstuvwxyz0123456789",
    "colon", "exclamation", "question", "plus", "hyphen", "period", "apostrophe", "at"];
export const NEON_PLAIN_IDS = NEON_KEYS.map(key => `tel_starstone:neon_${key}`);
export const NEON_DYED_IDS = NEON_KEYS.map(key => `tel_starstone:neon_${key}_dyed`);
export const NEON_IDS = new Set([...NEON_PLAIN_IDS, ...NEON_DYED_IDS]);

// Block kinds in the descriptor contract (plan section 5.4).
export const KIND_CABLE = "cable";
export const KIND_INNER_CORNER = "inner-corner";
export const KIND_BRIDGE = "bridge";
export const KIND_CONDUIT = "conduit";
export const KIND_SOURCE = "source";
export const KIND_CONSUMER = "consumer";
export const KIND_ADAPTER_IN = "adapter-in";
export const KIND_ADAPTER_OUT = "adapter-out";
// A full-cube consumer (Spike Trap, Flame Jet, Sorter): no mount face, one contact on its inlet face.
export const KIND_MACHINE = "machine";
// A Launch Pad or Landing Pad: the machine's inlet in the bottom, plus side contacts that join pads only (padContactAllowed).
export const KIND_PAD = "pad";
// A Hardlight Panel: six contacts, joins panel groups only (never an ordinary network).
export const KIND_PANEL = "panel";

// Map a block id to its descriptor kind.
export const KIND_BY_ID = {
    [CABLE_ID]: KIND_CABLE,
    [INNER_CORNER_ID]: KIND_INNER_CORNER,
    [INNER_TRENCH_ID]: KIND_INNER_CORNER,
    [BRIDGE_ID]: KIND_BRIDGE,
    [CONDUIT_ID]: KIND_CONDUIT,
    [CONDUIT_ELBOW_ID]: KIND_CONDUIT,
    [GENERATOR_ID]: KIND_SOURCE,
    [LAMP_ID]: KIND_CONSUMER,
    [HOLOGRAM_PEDESTAL_ID]: KIND_CONSUMER,
    [REDSTONE_INPUT_ID]: KIND_ADAPTER_IN,
    [REDSTONE_OUTPUT_ID]: KIND_ADAPTER_OUT,
    [SPIKE_TRAP_ID]: KIND_MACHINE,
    [FLAME_JET_ID]: KIND_MACHINE,
    [SORTER_ID]: KIND_MACHINE,
    [LAUNCH_PAD_ID]: KIND_PAD,
    [LANDING_PAD_ID]: KIND_PAD,
    [HARDLIGHT_PANEL_ID]: KIND_PANEL
};
// Block ids of the core pack only: always registered, safe in engine filters.
export const CORE_ELECTRICAL_IDS = Object.keys(KIND_BY_ID);
for (const id of NEON_IDS) KIND_BY_ID[id] = KIND_CONSUMER;

// Electrical node lanes (plan section 5.1). A bridge contributes two; every
// other electrical block contributes one.
export const LANE_MAIN = "main";
export const LANE_NS = "ns";
export const LANE_EW = "ew";

// Mounting faces.
export const FACE_UP = "up";
export const FACE_DOWN = "down";
export const FACE_NORTH = "north";
export const FACE_SOUTH = "south";
export const FACE_EAST = "east";
export const FACE_WEST = "west";
export const FACE_LIST = [FACE_UP, FACE_DOWN, FACE_NORTH, FACE_SOUTH, FACE_EAST, FACE_WEST];

// Block ids that mount on a support face (everything with a mount face).
export const SURFACE_IDS = new Set([CABLE_ID, INNER_CORNER_ID, INNER_TRENCH_ID, BRIDGE_ID, LAMP_ID, HOLOGRAM_PEDESTAL_ID, REDSTONE_INPUT_ID, REDSTONE_OUTPUT_ID, ...NEON_IDS]);

// Local cable arms and their connection bits (plan section 5.2).
export const ARM_NAMES = ["local_n", "local_e", "local_s", "local_w"];
export const ARM_BITS = {
    local_n: 1,
    local_e: 2,
    local_s: 4,
    local_w: 8
};

// Descriptor port names (plan section 5.4).
export const BACK_PORT = "back";
export const WORLD_UP = "world_up";
export const WORLD_DOWN = "world_down";
export const WORLD_NORTH = "world_north";
export const WORLD_SOUTH = "world_south";
export const WORLD_EAST = "world_east";
export const WORLD_WEST = "world_west";

// Block-state names (plan section 5.2/5.3).
export const STATE_BLOCK_FACE = "minecraft:block_face";
export const STATE_CONNECTIONS = "tel_starstone:connections";
export const STATE_POWERED = "tel_starstone:powered";
export const STATE_STAR_POWERED = "tel_starstone:star_powered";
export const STATE_POWERED_NS = "tel_starstone:powered_ns";
export const STATE_POWERED_EW = "tel_starstone:powered_ew";
export const STATE_ENABLED = "tel_starstone:enabled";
// Generator: the redstone power it last saw, so only a rising edge toggles it (the copper bulb rule).
export const STATE_REDSTONE_POWERED = "tel_starstone:redstone_powered";
export const STATE_SETTING = "tel_starstone:setting";
// Neon letters: one 12-value mount instead of block_face x cardinal_direction (24): a wall face, or up_/down_ plus
// the direction the player faced (floor and ceiling letters turn to the reader).
export const STATE_MOUNT = "tel_starstone:mount";
export const STATE_COLOR = "tel_starstone:color";
// Conduit Elbow: its two port faces, "<a>_<b>" (12 values, make_conduit_elbow.py).
export const STATE_BEND = "tel_starstone:bend";

// Timed devices (Spike Trap, Flame Jet) and the Conduit take their direction from the native placement_direction
// trait, like a piston: minecraft:facing_direction is the way the placing player looked, so a
// device's working face, which points back at the player, is its opposite; a conduit runs along its axis.
export const STATE_FACING_DIRECTION = "minecraft:facing_direction";
export const OPPOSITE_FACE = Object.freeze({ up: "down", down: "up", north: "south", south: "north", east: "west", west: "east" });
export function frontFaceOf(permutation) {
    let facing;
    try { facing = permutation.getState(STATE_FACING_DIRECTION); } catch { return undefined; }
    return OPPOSITE_FACE[facing];
}

// Sorter, placed like a hopper: minecraft:block_face is the clicked face. On a side face the spout points back at the
// clicked block and the inlet is opposite; on a top or bottom face the spout points down and the inlet is the side away
// from the placing player (minecraft:cardinal_direction, the way they looked).
export const STATE_CARDINAL_DIRECTION = "minecraft:cardinal_direction";
export function sorterFaces(permutation) {
    const clicked = permutation.getState(STATE_BLOCK_FACE);
    if (clicked === FACE_UP || clicked === FACE_DOWN) {
        return { spout: FACE_DOWN, inlet: permutation.getState(STATE_CARDINAL_DIRECTION) };
    }
    return { spout: OPPOSITE_FACE[clicked], inlet: clicked };
}

// The one face a machine takes power through: a trap's back, the Sorter's inlet, a pad's bottom.
export function inletFaceOf(permutation, typeId) {
    if (PAD_IDS.has(typeId)) return FACE_DOWN;
    if (typeId !== SORTER_ID) return OPPOSITE_FACE[frontFaceOf(permutation)];
    try { return sorterFaces(permutation).inlet; } catch { return undefined; }
}

// May two neighbours at straight direction `dir` join, given their kinds? A pad's side contacts join pads only: a cable,
// conduit or generator beside a pad stays separate. Its bottom port follows the ordinary rules. The one rule for the live
// walk, the drawn cable and corner arms, the saved segments and the Force Field feeds.
export function padContactAllowed(kindA, kindB, dir) {
    if (dir[1] !== 0) return true;
    return (kindA === KIND_PAD) === (kindB === KIND_PAD);
}

// A conduit's axis ("x" | "y" | "z") from its facing; undefined without one. Only call it for a conduit: the timed
// devices carry the same state.
export function conduitAxisOf(permutation) {
    let facing;
    try { facing = permutation.getState(STATE_FACING_DIRECTION); } catch { return undefined; }
    return AXIS_FOR_FACE[facing];
}

// Blocks whose mount face is part of their identity (no block_face or mount state): block id -> face.
export const FIXED_MOUNT_FACE = Object.freeze({ [HOLOGRAM_PEDESTAL_ID]: FACE_UP });

// The support face a surface element sits on, from its permutation: the block_face trait, or the face part of
// a neon letter's mount ("up_north" -> "up", "east" -> "east"). Undefined when the block has neither.
export function mountFaceOf(permutation) {
    // A block with no mount state at all sits on a fixed face (the pedestal: always on the floor).
    let fixed;
    try { fixed = FIXED_MOUNT_FACE[permutation?.type?.id]; } catch { fixed = undefined; }
    if (fixed !== undefined) return fixed;
    // The Sorter's block_face is the clicked face it was placed from, not a mount: it stands on its own.
    if (permutation?.type?.id === SORTER_ID) return undefined;
    let face;
    try { face = permutation.getState(STATE_BLOCK_FACE); } catch { face = undefined; }
    if (face !== undefined) return face;
    let mount;
    try { mount = permutation.getState(STATE_MOUNT); } catch { return undefined; }
    return typeof mount === "string" ? mount.split("_")[0] : undefined;
}

// Conduit axis values. A surface element only gains a back contact when its
// support is a conduit whose axis points along the element's support normal.
export const AXIS_X = "x";
export const AXIS_Y = "y";
export const AXIS_Z = "z";
export const AXIS_FOR_FACE = {
    [FACE_UP]: AXIS_Y,
    [FACE_DOWN]: AXIS_Y,
    [FACE_NORTH]: AXIS_Z,
    [FACE_SOUTH]: AXIS_Z,
    [FACE_EAST]: AXIS_X,
    [FACE_WEST]: AXIS_X
};

// The two faces a Conduit or Conduit Elbow conducts through: a straight Conduit's axis ends, an Elbow's bend.
// Undefined for any other block or an unreadable state.
const FACES_FOR_AXIS = { [AXIS_X]: [FACE_EAST, FACE_WEST], [AXIS_Y]: [FACE_UP, FACE_DOWN], [AXIS_Z]: [FACE_NORTH, FACE_SOUTH] };
export function conduitPortFaces(permutation, typeId) {
    let id = typeId;
    try { id ??= permutation.type.id; } catch { return undefined; }
    if (id === CONDUIT_ID) return FACES_FOR_AXIS[conduitAxisOf(permutation)];
    if (id !== CONDUIT_ELBOW_ID) return undefined;
    let bend;
    try { bend = permutation.getState(STATE_BEND); } catch { return undefined; }
    const faces = typeof bend === "string" ? bend.split("_") : [];
    return faces.length === 2 && faces.every(face => AXIS_FOR_FACE[face]) && AXIS_FOR_FACE[faces[0]] !== AXIS_FOR_FACE[faces[1]]
        ? faces : undefined;
}
