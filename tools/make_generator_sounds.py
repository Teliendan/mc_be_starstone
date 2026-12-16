"""Generator switch sounds: original synthesis of a relay/breaker clunk with an electrical hum (on rises, off falls).

Run from the workspace root:  python -I mods/starstone/tools/make_generator_sounds.py [--check] [--variants]
Writes starstone_rp/sounds/generator/on.ogg and off.ogg (variant 1), mono, 44.1 kHz, peak -6 dBFS.
--variants also writes the three candidate pairs as wav into temp/generator-sound/ (v1_on.wav ... v3_off.wav) for the owner.
The intermediate wav files go to temp/starstone-sound-build/ (deleted afterwards). Deterministic: fixed seeds and ffmpeg
with bitexact flags, so a rerun gives the same bytes. --check rebuilds in scratch and exits 1 if a file on disk differs.
No sampled audio: oscillators, noise and envelopes only. Owner 2026-12-16: random.click was too cold, wanted a generated,
technical sound. Variant 1 is the recommendation and what the pack plays until the owner picks.
"""
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_hardlight_sounds import (SR, band_saw, one_pole_lowpass, phase_of, resonant_bandpass,  # noqa: E402
                                   high_pass, write_wav)

PEAK = 10 ** (-6 / 20)


def decay(n, tau):
    return np.exp(-np.arange(n) / SR / tau)


def place(buf, sound, at):
    start = int(at * SR)
    end = min(len(buf), start + len(sound))
    buf[start:end] += sound[:end - start]


def thump(f_a, f_b, dur, tau):
    """Heavy body of a contactor: a sine dropping in pitch, fast decay."""
    n = int(dur * SR)
    x = np.arange(n) / n
    return np.sin(2 * np.pi * phase_of(f_a * (f_b / f_a) ** x)) * decay(n, tau)


def tick(rng, dur, centre, q=3.0, tau=0.004):
    """The sharp metal edge of a relay: band-passed noise burst."""
    n = int(dur * SR)
    y = resonant_bandpass(rng.standard_normal(n), np.full(n, float(centre)), q) * decay(n, tau)
    return y / (np.max(np.abs(y)) + 1e-9)


def ring(freqs, dur, tau):
    """Damped metal housing ring: a few inharmonic partials."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = sum(np.sin(2 * np.pi * f * t + i) / (1 + i) for i, f in enumerate(freqs))
    return y * decay(n, tau)


def hum(f_a, f_b, dur, harmonics, cutoff, rise_in=0.03, fall_out=0.08):
    """Mains-like hum whose pitch glides from f_a to f_b, with an upper whine an octave and a bit above."""
    n = int(dur * SR)
    x = np.arange(n) / n
    f = f_a * (f_b / f_a) ** x
    y = band_saw(phase_of(f), harmonics) + 0.35 * np.sin(2 * np.pi * phase_of(f * 2.51))
    y = one_pole_lowpass(one_pole_lowpass(y, cutoff), cutoff)
    env = np.minimum(1, np.arange(n) / SR / rise_in) * np.minimum(1, (n - np.arange(n)) / SR / fall_out)
    return y * env


def sweep(f_a, f_b, dur, curve=1.0, tau=None):
    n = int(dur * SR)
    x = (np.arange(n) / n) ** curve
    y = np.sin(2 * np.pi * phase_of(f_a * (f_b / f_a) ** x))
    env = np.minimum(1, np.arange(n) / SR / 0.01) * np.minimum(1, (n - np.arange(n)) / SR / 0.06)
    return y * env * (decay(n, tau) if tau else 1.0)


def arc_crackle(rng, n, rate, width):
    out = np.zeros(n)
    for start in rng.integers(0, max(1, n - width), size=rng.poisson(rate * n / SR)):
        out[start:start + width] += rng.standard_normal(width) * np.hanning(width) * rng.uniform(0.3, 1)
    return high_pass(out, 2500)


def v1(on, rng):
    """Breaker clunk, then a hum that climbs (on) or sags (off). Heavy, warm, mechanical."""
    buf = np.zeros(int(0.62 * SR))
    place(buf, 1.0 * thump(140, 52, 0.16, 0.05), 0)
    place(buf, 0.55 * tick(rng, 0.03, 2400, 3.0, 0.006), 0)
    place(buf, 0.22 * ring([610, 1330, 2110], 0.25, 0.05), 0.002)
    if on:
        place(buf, 0.42 * hum(70, 190, 0.45, 10, 1800, 0.08, 0.12), 0.07)
        place(buf, 0.12 * sweep(500, 1500, 0.4, 1.4), 0.1)
    else:
        place(buf, 0.42 * hum(190, 58, 0.38, 10, 1500, 0.02, 0.2), 0.05)
        place(buf, 0.12 * sweep(1300, 380, 0.34, 0.8), 0.06)
    return buf


def v2(on, rng):
    """Electronic power-up / power-down: soft latch tick and a clean synthetic sweep, no heavy clunk."""
    buf = np.zeros(int(0.7 * SR))
    place(buf, 0.45 * tick(rng, 0.02, 3200, 4.0, 0.003), 0)
    place(buf, 0.5 * thump(220, 110, 0.09, 0.025), 0)
    if on:
        place(buf, 0.6 * sweep(180, 1400, 0.5, 1.6), 0.03)
        place(buf, 0.3 * sweep(360, 2800, 0.5, 1.6), 0.03)
        place(buf, 0.25 * ring([1760, 2640], 0.3, 0.12), 0.5 * 0.55)
    else:
        place(buf, 0.6 * sweep(1300, 130, 0.55, 0.7), 0.03)
        place(buf, 0.3 * sweep(2600, 260, 0.55, 0.7), 0.03)
    return buf


def v3(on, rng):
    """Industrial contactor: two-stage clunk (relay, then main contactor), mains buzz and arc crackle."""
    buf = np.zeros(int(0.7 * SR))
    place(buf, 0.6 * thump(180, 80, 0.08, 0.025), 0)
    place(buf, 0.5 * tick(rng, 0.02, 3000, 3.0, 0.004), 0)
    place(buf, 1.0 * thump(110, 42, 0.2, 0.07), 0.07)
    place(buf, 0.5 * tick(rng, 0.03, 1700, 2.5, 0.008), 0.07)
    place(buf, 0.25 * ring([420, 980, 1760], 0.3, 0.08), 0.07)
    n = int(0.5 * SR)
    if on:
        place(buf, 0.35 * hum(50, 100, 0.5, 14, 2200, 0.1, 0.1), 0.12)
        place(buf, 0.25 * arc_crackle(rng, n, 90, 28) * np.linspace(0.2, 1, n), 0.12)
    else:
        place(buf, 0.35 * hum(100, 40, 0.4, 14, 1800, 0.02, 0.2), 0.12)
        place(buf, 0.25 * arc_crackle(rng, n, 70, 28) * np.linspace(1, 0, n) ** 2, 0.12)
    return buf


VARIANTS = {1: v1, 2: v2, 3: v3}


def finish(signal):
    signal = one_pole_lowpass(signal, 9000)
    signal = signal - np.mean(signal)
    signal = high_pass(signal, 30)
    fade = int(0.006 * SR)
    signal[:2] *= 0
    signal[-fade:] *= np.linspace(1, 0, fade)
    return signal / np.max(np.abs(signal)) * PEAK


def make(variant, kind):
    rng = np.random.default_rng(5000 + variant * 10 + (kind == "on"))
    gain = 0.5 if variant == 2 else 1.0  # v2 is two sustained sweeps: same peak but much louder to the ear
    return finish(VARIANTS[variant](kind == "on", rng)) * gain


WORKSPACE = Path(__file__).resolve().parents[3]
TARGET = WORKSPACE / "mods" / "starstone" / "starstone_rp" / "sounds" / "generator"
SCRATCH = WORKSPACE / "temp" / "starstone-sound-build-generator"
VARIANT_DIR = WORKSPACE / "temp" / "generator-sound"
KINDS = ("on", "off")


def build(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for kind in KINDS:
        wav = directory / f"{kind}.wav"
        write_wav(wav, make(1, kind))
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                        "-fflags", "+bitexact", "-flags:a", "+bitexact", "-map_metadata", "-1",
                        "-c:a", "libvorbis", "-q:a", "5", "-ac", "1", str(directory / f"{kind}.ogg")], check=True)


def main():
    args = sys.argv[1:]
    shutil.rmtree(SCRATCH, ignore_errors=True)
    try:
        if "--variants" in args:
            VARIANT_DIR.mkdir(parents=True, exist_ok=True)
            for v in VARIANTS:
                for kind in KINDS:
                    write_wav(VARIANT_DIR / f"v{v}_{kind}.wav", make(v, kind))
            print(f"variants written to {VARIANT_DIR}")
        build(SCRATCH)
        if "--check" in args:
            bad = [k for k in KINDS if not (TARGET / f"{k}.ogg").is_file()
                   or (TARGET / f"{k}.ogg").read_bytes() != (SCRATCH / f"{k}.ogg").read_bytes()]
            for k in bad:
                print(f"DIFFERS: {k}.ogg")
            return 1 if bad else 0
        TARGET.mkdir(parents=True, exist_ok=True)
        for k in KINDS:
            shutil.copyfile(SCRATCH / f"{k}.ogg", TARGET / f"{k}.ogg")
            print(f"{k}.ogg: {(TARGET / f'{k}.ogg').stat().st_size} bytes")
        return 0
    finally:
        shutil.rmtree(SCRATCH, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
