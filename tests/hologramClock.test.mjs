// Hologram Pedestal world clock (rings, bob, flicker) (docs/DESIGN.md "Hologram Pedestal", the clock). q.time_stamp is a float32 tick count: above
// 2^24 ticks (about 9.7 days of play) it steps by 2, 4, 8... and a plain `time_stamp + frame_alpha` would stutter. The client
// entity's pre_animation lines interpolate between steps. This test runs a float32 mirror of those exact lines over 60 fps
// frames against 20 TPS ticks, for two entities created at different frames. DOCUMENTED/INFERRED, NOT YET CHECKED IN GAME.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const client = JSON.parse(fs.readFileSync('starstone_rp/entity/hologram_pedestal_display.entity.json', 'utf8'))['minecraft:client_entity'].description;
const pre = client.scripts.pre_animation;
const fr = Math.fround;
const lines = Object.fromEntries(['v.ts', 'v.q', 'v.step', 'v.since', 'v.lq', 'v.t'].map(n => [n, pre.find(l => l.startsWith(`${n} = `))]));
for (const [name, text] of Object.entries(lines)) assert.ok(text, `${name} line exists`);
assert.equal(lines['v.q'], 'v.q = math.mod(v.ts, 80);');
assert.equal(lines['v.t'], 'v.t = (v.step == 1) ? v.q + q.frame_alpha : v.q + math.min(v.since, v.step);');
assert.equal(lines['v.since'], 'v.since = (v.q == v.lq) ? v.since + q.delta_time * 20 : 0;');
const stepThresholds = [...lines['v.step'].matchAll(/v\.ts < (\d+)\) \? (\d+)/g)].map(m => [Number(m[1]), Number(m[2])]);
assert.deepEqual(stepThresholds, [[2 ** 24, 1], [2 ** 25, 2], [2 ** 26, 4], [2 ** 27, 8], [2 ** 28, 16], [2 ** 29, 32]], 'step table = float32 spacing');
assert.match(lines['v.step'], /: 64\)+;$/, 'the last step is 64');

// Float32 mirror of the six lines (Molang computes in float32).
function entity() {
    const v = { lq: fr(-1), since: fr(0) };
    return frame => {
        v.ts = fr(frame.timeStamp);
        v.q = fr(v.ts % 80);
        v.step = [...stepThresholds].find(([limit]) => v.ts < limit)?.[1] ?? 64;
        v.since = v.q === v.lq ? fr(v.since + fr(fr(frame.delta) * 20)) : fr(0);
        v.lq = v.q;
        v.t = v.step === 1 ? fr(v.q + fr(frame.alpha)) : fr(v.q + Math.min(v.since, v.step));
        return { t: v.t, step: v.step, q: v.q, ts: v.ts };
    };
}
const mod = (a, n) => ((a % n) + n) % n;

for (const t0 of [1e6, 2 ** 24 + 5, 2 ** 25 + 3, 2 ** 27 + 11]) {
    const a = entity(), b = entity();
    const FRAMES = 3 * 20 * 40; // 40 seconds at 60 fps
    const B_START = 7;          // created mid-tick, mid-step
    let prevA, prevB, firstChangeB, compared = 0;
    for (let i = 0; i < FRAMES; i++) {
        const tick = Math.floor(i / 3);
        const frame = { timeStamp: t0 + tick, alpha: (i % 3) / 3, delta: 1 / 60 };
        const ra = a(frame);
        const rb = i >= B_START ? b(frame) : undefined;
        for (const [r, prev, who] of [[ra, prevA, 'A'], [rb, prevB, 'B']]) {
            if (!r || !prev) continue;
            // Never backwards (except the mod-80 wrap) and never more than one step per frame.
            const advance = mod(r.t - prev.t, 80);
            const limit = (r.step === 1 ? 1 / 3 : r.step) + 1e-3;
            assert.ok(advance <= limit || advance > 80 - 1e-3, `${who} t0=${t0} frame ${i}: advance ${advance} (step ${r.step})`);
        }
        if (rb && prevB && firstChangeB === undefined && rb.q !== prevB.q) firstChangeB = i;
        if (rb && firstChangeB !== undefined && i >= firstChangeB) {
            assert.ok(Math.abs(mod(ra.t - rb.t + 40, 80) - 40) < 1e-3, `t0=${t0} frame ${i}: entities in step (${ra.t} vs ${rb.t})`);
            compared++;
        }
        if (t0 < 2 ** 24) {
            assert.equal(ra.t, fr(mod(frame.timeStamp, 80) + fr(frame.alpha)), `below 2^24 the formula is exactly mod(T, 80) + frame_alpha (frame ${i})`);
        }
        prevA = ra; prevB = rb ?? prevB;
    }
    if (t0 >= 2 ** 24) assert.ok(firstChangeB !== undefined && compared > 600, `t0=${t0}: the late entity caught up (${compared} frames compared)`);
}

// Seamless loop: the bob (one cycle per 40 ticks) and the rings (40 ticks) repeat inside the 80-tick clock.
assert.equal(Math.sin(16 * 9 * Math.PI / 180).toFixed(9), Math.sin(96 * 9 * Math.PI / 180).toFixed(9));
console.log('hologram clock ok');
