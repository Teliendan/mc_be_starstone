// damageStep.js
//
// The one damage step shared by every timed device (docs/DESIGN.md, "One damage step for all
// devices"). A device never damages an entity itself: it queues (entity, amount, attacker), and the
// flush gives each entity ONE hit with the summed amount. Several same-tick hits would otherwise be
// swallowed by the hurt cooldown (probe 2026-11-29: a six-trap chamber dealt one trap's damage per
// round). Any future trap type queues here too, so all of them combine.
//
// Credited hits name the player as attacker (XP, player-kill drops, looting, retaliation: like a
// thrown trident). The credited player caught by their own network's trap takes an unattributed hit.

const queued = new Map(); // entity id -> { entity, amount, attacker }

export function queueHit(entity, amount, attacker) {
    const entry = queued.get(entity.id);
    if (entry) {
        entry.amount += amount;
        if (!entry.attacker && attacker) entry.attacker = attacker;
    } else {
        queued.set(entity.id, { entity, amount, attacker });
    }
}

// Pure: the applyDamage options for one combined hit.
export function hitOptions(targetId, attacker) {
    if (attacker && attacker.id !== targetId) return { cause: "entityAttack", damagingEntity: attacker };
    return { cause: "contact" };
}

export function flushHits() {
    for (const { entity, amount, attacker } of queued.values()) {
        try {
            if (!entity.isValid) continue;
            const credited = attacker?.isValid ? attacker : undefined;
            entity.applyDamage(amount, hitOptions(entity.id, credited));
        } catch (err) {
            console.warn(`[Starstone] Trap hit failed: ${err.message}`);
        }
    }
    queued.clear();
}

export function queuedHitCount() {
    return queued.size;
}
