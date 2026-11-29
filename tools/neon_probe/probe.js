// Neon letters probe (scratch, temp/neon-letters). Not production code: no network, chat output on purpose.
// - placement: one 12-value mount state (wall face, or floor/ceiling + the player's facing)
// - interact: a dye recolours (one used up outside Creative), Starstone Dust turns it back to Starstone blue,
//   empty hand toggles lit (stand-in for network power in this probe)
// - letters have 16 colours (a state array takes at most 16 values): light blue dye gives Starstone blue;
//   starstone:neon_probe_dyes shows the 16 dyes (vanilla light blue included) as a 16-value state
// - /scriptevent starstone:neon showcase   builds a wall with every letter, colour and power in front of you
// - /scriptevent starstone:neon budget     counts the block permutations of every block type in this world
import * as mc from "@minecraft/server";
// Namespace import: the DIAG mock lacks BlockTypes/BlockStates; the game has them (budget command only).
const { world, system, EquipmentSlot, GameMode, BlockPermutation } = mc;

const PREFIX = "starstone:neon_probe_";
const DYES_ID = PREFIX + "dyes";
const BLACK_ID = PREFIX + "black";
const BLACK_LOOKS = ["black_edge", "black_dark", "black_uv", "black_v4"];
const ALL_COLORS = ["starstone", "white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime",
    "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"];
const COLORS = ALL_COLORS.filter((c) => c !== "light_blue");
const ORDER = [..."abcdefghijklmnopqrstuvwxyz0123456789"].concat(
    ["colon", "exclamation", "question", "plus", "hyphen", "period", "apostrophe", "at"]);

const say = (player, text) => { try { player?.sendMessage(`§b[neon]§r ${text}`); } catch { /* left */ } };

// The colour a held item asks for: Starstone Dust = Starstone blue, a dye = its colour (all 17 names).
function wantedColor(typeId) {
    if (typeId === "starstone:dust") return "starstone";
    const m = /^minecraft:(.+)_dye$/.exec(typeId);
    return m && ALL_COLORS.includes(m[1]) ? m[1] : undefined;
}

function colorOf(block) {
    const s = block.permutation.getAllStates();
    return block.typeId === DYES_ID ? s["starstone:dye"] : s["starstone:color"];
}

function withColor(block, color) {
    if (block.typeId === DYES_ID) return block.permutation.withState("starstone:dye", color);
    return block.permutation.withState("starstone:color", color === "light_blue" ? "starstone" : color);
}

// Bedrock yaw: 0 south, 90 west, 180 north, -90 east.
function facingOf(player) {
    const a = (((player?.getRotation().y ?? 180) % 360) + 360) % 360;
    if (a < 45 || a >= 315) return "south";
    if (a < 135) return "west";
    if (a < 225) return "north";
    return "east";
}

function mountFor(face, player) {
    const f = String(face).toLowerCase();
    if (f === "up") return `up_${facingOf(player)}`;
    if (f === "down") return `down_${facingOf(player)}`;
    return f;
}

function useOne(player) {
    if (player.getGameMode() === GameMode.Creative) return;
    const equip = player.getComponent("minecraft:equippable");
    const item = equip?.getEquipment(EquipmentSlot.Mainhand);
    if (!item) return;
    if (item.amount > 1) { item.amount -= 1; equip.setEquipment(EquipmentSlot.Mainhand, item); }
    else equip.setEquipment(EquipmentSlot.Mainhand, undefined);
}

function describe(block) {
    const s = block.permutation.getAllStates();
    return `${block.typeId.replace(PREFIX, "")}: mount ${s["starstone:mount"]}, colour ${colorOf(block)}, lit ${s["starstone:powered"]}`;
}

system.beforeEvents.startup.subscribe((event) => {
    event.blockComponentRegistry.registerCustomComponent("starstone:neon_probe", {
        beforeOnPlayerPlace(e) {
            e.permutationToPlace = e.permutationToPlace.withState("starstone:mount", mountFor(e.face, e.player));
        },
        onPlayerInteract({ block, player }) {
            if (!player) return;
            const item = player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
            if (!item) {
                const lit = !block.permutation.getState("starstone:powered");
                block.setPermutation(block.permutation.withState("starstone:powered", lit));
                say(player, describe(block));
                return;
            }
            const color = wantedColor(item.typeId);
            if (!color || (block.typeId === DYES_ID && color === "starstone")) { say(player, `${describe(block)} (held ${item.typeId}: no effect)`); return; }
            const target = block.typeId !== DYES_ID && color === "light_blue" ? "starstone" : color;
            if (colorOf(block) === target) { say(player, `already ${target}, nothing used`); return; }
            block.setPermutation(withColor(block, color));
            block.dimension.playSound("sign.dye.use", block.center());
            useOne(player);
            say(player, describe(block));
        },
    });
});

world.afterEvents.playerPlaceBlock.subscribe((e) => {
    if (e.block.typeId.startsWith(PREFIX)) say(e.player, `placed ${describe(e.block)}`);
});

const STEP = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, east: { x: 1, z: 0 }, west: { x: -1, z: 0 } };
const RIGHT = { north: "east", east: "south", south: "west", west: "north" };
const BACK = { north: "south", south: "north", east: "west", west: "east" };

// Wall 3 blocks ahead, 17 wide, 5 high, letters on the face towards the player (left to right as seen).
// Row 1: the dye test block lit in the 16 dyes (vanilla light blue included);
// row 2: A..P lit, one letter colour each (Starstone blue first); row 3: the same unlit;
// row 4: Q..Z 0..5 lit blue; row 5: 6..9 and the symbols lit blue. Only air cells are filled.
function showcase(player) {
    const f = facingOf(player);
    const fw = STEP[f], rt = STEP[RIGHT[f]];
    const base = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
    const dim = player.dimension;
    const letter = (key, color, lit) => [PREFIX + key, { "starstone:color": color, "starstone:powered": lit }];
    const rows = [
        ALL_COLORS.slice(1).map((c) => [DYES_ID, { "starstone:dye": c, "starstone:powered": true }]),
        ORDER.slice(0, 16).map((k, i) => letter(k, COLORS[i], true)),
        ORDER.slice(0, 16).map((k, i) => letter(k, COLORS[i], false)),
        ORDER.slice(16, 32).map((k) => letter(k, "starstone", true)),
        ORDER.slice(32).map((k) => letter(k, "starstone", true)),
        BLACK_LOOKS.map((look) => [BLACK_ID, { "starstone:look": look, "starstone:powered": true }]),
    ];
    let skipped = 0, failed = 0;
    rows.forEach((row, j) => {
        const y = base.y + 5 - j;
        row.forEach(([id, states], i) => {
            const wall = { x: base.x + 3 * fw.x + (i - 8) * rt.x, y, z: base.z + 3 * fw.z + (i - 8) * rt.z };
            const cell = { x: wall.x - fw.x, y, z: wall.z - fw.z };
            const w = dim.getBlock(wall), c = dim.getBlock(cell);
            if (!w || !c) { skipped++; return; }
            if (w.isAir) w.setType("minecraft:polished_deepslate");
            if (!c.isAir) { skipped++; return; }
            try { c.setPermutation(BlockPermutation.resolve(id, { "starstone:mount": BACK[f], ...states })); }
            catch { failed++; }
        });
    });
    say(player, `showcase built facing ${f}${skipped ? `, ${skipped} cells skipped (not air or not loaded)` : ""}`
        + `${failed ? `, ${failed} blocks failed` : ""}. Row 1 (dye test), left to right: ${ALL_COLORS.slice(1).join(", ")}. `
        + `Rows 2-3: ${COLORS.join(", ")}. Bottom row, black looks 1-4: ${BLACK_LOOKS.join(", ")}.`);
}

// Counts every block type's permutations: the product, over its states, of the values valid for that type.
function* budgetJob(player) {
    const totals = new Map();
    let all = 0, unknownStates = 0, n = 0;
    const odd = new Set();
    const types = mc.BlockTypes.getAll();
    for (let t = 0; t < types.length; t++) {
        const type = types[t];
        let count = 1;
        let perm, names;
        try { perm = BlockPermutation.resolve(type.id); names = Object.keys(perm.getAllStates()); }
        catch (err) { odd.add(`${type.id}:${err?.message ?? err}`); continue; }
        for (let k = 0; k < names.length; k++) {
            const name = names[k];
            // validValues was not iterable for some state in game (v2): accept arrays and array-likes only.
            let raw;
            try { raw = mc.BlockStates.get(name)?.validValues; } catch { raw = undefined; }
            // v3: for...of over validValues threw "value is not iterable" although it passes Array.isArray: index it.
            const length = raw && typeof raw.length === "number" ? raw.length : -1;
            if (length < 0) { unknownStates++; odd.add(`${name}:${typeof raw}`); continue; }
            let valid = 0;
            for (let i = 0; i < length; i++) { try { perm.withState(name, raw[i]); valid++; } catch { /* not valid here */ } }
            count *= Math.max(valid, 1);
        }
        const group = type.id.startsWith(PREFIX) ? "neon probe" : type.id.split(":")[0];
        totals.set(group, (totals.get(group) ?? 0) + count);
        all += count;
        if (++n % 40 === 0) yield;
    }
    const parts = [...totals].sort((a, b) => b[1] - a[1]).map(([g, c]) => `${g} ${c}`).join(", ");
    say(player, `block types ${n}, permutations ${all} (cap 65536): ${parts}`
        + (odd.size ? `; ${unknownStates} states without a value list (counted as 1), problems: ${[...odd].slice(0, 8).join(", ")}` : ""));
}

system.afterEvents.scriptEventReceive.subscribe((e) => {
    if (e.id !== "starstone:neon") return;
    const player = e.sourceEntity;
    const cmd = e.message.trim();
    if (cmd === "showcase" && player) showcase(player);
    else if (cmd === "budget") system.runJob(budgetJob(player));
    else say(player, "use: /scriptevent starstone:neon showcase | budget");
});
