"""Hardlight Panel sounds: original synthesis of a quiet electric zap (field on) and a collapsing "fzzt" (field off).

Run from the workspace root:  python -I mods/starstone/tools/make_hardlight_sounds.py [--check]
Writes starstone_rp/sounds/hardlight_panel/on.ogg (zap take 4) and off.ogg (fzzt take 1), mono, 44.1 kHz, peak -6 dBFS.
The intermediate wav files go to temp/starstone-sound-build/ (deleted afterwards). Deterministic: fixed seeds and ffmpeg
with bitexact flags, so a rerun gives the same bytes. --check rebuilds in scratch and exits 1 if a file on disk differs.
No sampled audio: everything is oscillators, noise and envelopes below. Owner picks 2026-12-01: on take 4, off take 1.
"""
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100


def band_saw(phase, top_harmonic):
    """Band-limited sawtooth from a running phase (cycles), summed harmonics."""
    out = np.zeros_like(phase)
    for k in range(1, top_harmonic + 1):
        out += np.sin(2 * np.pi * k * phase) / k
    return out * (2 / np.pi)


def phase_of(freq):
    return np.cumsum(freq) / SR


def resonant_bandpass(x, centre, q):
    """Time-varying two-pole resonator (state-variable filter); centre is an array in Hz."""
    low = band = 0.0
    y = np.empty_like(x)
    damp = 1.0 / q
    for i, sample in enumerate(x):
        f = 2 * np.sin(np.pi * min(centre[i], SR / 6) / SR)
        low += f * band
        high = sample - low - damp * band
        band += f * high
        y[i] = band
    return y


def one_pole_lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, sample in enumerate(x):
        acc = (1 - a) * sample + a * acc
        y[i] = acc
    return y


def envelope(n, attack, release_share, curve):
    t = np.arange(n) / SR
    env = np.minimum(1.0, t / attack)
    tail = int(n * release_share)
    if tail:
        env[-tail:] *= np.linspace(1, 0, tail) ** curve
    return env


def crackle(rng, n, rate, width):
    """Sparse short noise ticks: the 'spark' grit of an electric arc."""
    out = np.zeros(n)
    count = rng.poisson(rate * n / SR)
    for start in rng.integers(0, max(1, n - width), size=count):
        burst = rng.standard_normal(width) * np.hanning(width) * rng.uniform(0.3, 1.0)
        out[start:start + width] += burst
    return out - one_pole_lowpass(out, 1500)  # keep the bright part only


def high_pass(x, cutoff):
    return x - one_pole_lowpass(x, cutoff)


def crackle_ramp(rng, n, rate, width, rise):
    """Short clicks whose density grows over the sound (rise 0 = even, 1 = all towards the end)."""
    out = np.zeros(n)
    count = rng.poisson(rate * n / SR)
    starts = (n - width - 1) * (1 - (1 - rng.random(count)) ** (1 + 2 * rise))  # skewed towards the end
    for start in starts.astype(int):
        out[start:start + width] += rng.standard_normal(width) * np.hanning(width) * rng.uniform(0.4, 1.0)
    return out


def zap(take):
    """Field on, round 2 (owner: round-1 'bzzt' sounded like a fart): no low rumble or flutter, a bright electric
    zap rising in pitch with crackle, crisp attack. Everything below ~400 Hz is filtered out."""
    p = [  # duration s, tone start Hz, tone end Hz, crackle/s, click width, crackle rise, tone share, hiss start Hz, hiss end Hz
        (0.22, 700, 2400, 120, 30, 0.6, 0.60, 2000, 5000),   # 1 rising zap
        (0.32, 900, 1800, 260, 24, 1.0, 0.30, 2500, 6000),   # 2 crackle swell
        (0.15, 1000, 3800, 60, 20, 0.3, 0.70, 3000, 6000),   # 3 short zip
        (0.28, 600, 1500, 180, 36, 0.8, 0.50, 1800, 4500),   # 4 sparky, with a fifth above the tone
    ][take - 1]
    dur, f_a, f_b, rate, width, rise, share, h_a, h_b = p
    rng = np.random.default_rng(3000 + take)
    n = int(dur * SR)
    x = np.arange(n) / n
    freq = f_a * (f_b / f_a) ** (x ** 0.8)  # exponential chirp upwards
    tone = band_saw(phase_of(freq), 8)
    if take == 4:
        tone = tone + 0.6 * band_saw(phase_of(freq * 1.5), 5)
    tone /= np.max(np.abs(tone)) + 1e-9
    hiss = resonant_bandpass(rng.standard_normal(n), h_a * (h_b / h_a) ** x, 4.0)
    hiss /= np.max(np.abs(hiss)) + 1e-9
    clicks = crackle_ramp(rng, n, rate, width, rise)
    clicks /= np.max(np.abs(clicks)) + 1e-9
    body = share * tone + (1 - share) * 0.6 * hiss + 0.7 * clicks
    body = high_pass(high_pass(body, 400), 400)
    return body * envelope(n, 0.002, 0.35, 1.8)


def fzzt(take):
    """Field off: a hissing 'f' that drops in pitch and collapses, buzz dying under it."""
    p = [  # duration s, hiss start Hz, hiss end Hz, buzz start Hz, buzz end Hz, flutter Hz, hiss share
        (0.34, 4200, 900, 120, 60, 55, 0.65),
        (0.28, 5200, 1400, 140, 80, 48, 0.55),
        (0.45, 3600, 600, 100, 45, 62, 0.75),
        (0.24, 6000, 1800, 150, 95, 70, 0.50),
    ][take - 1]
    dur, h_a, h_b, b_a, b_b, flutter, share = p
    rng = np.random.default_rng(2000 + take)
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = t / dur
    hiss = resonant_bandpass(rng.standard_normal(n), h_a * (h_b / h_a) ** x, 2.2)
    hiss /= np.max(np.abs(hiss)) + 1e-9
    buzz_f = b_a + (b_b - b_a) * x ** 0.7
    flutter_rate = flutter * (1 - 0.6 * x)  # the flutter slows as the field collapses
    am = 1 - 0.6 * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * np.cumsum(flutter_rate) / SR)))
    buzz = one_pole_lowpass(band_saw(phase_of(buzz_f), 20) * am, 2400)
    buzz /= np.max(np.abs(buzz)) + 1e-9
    body = share * hiss * (1 - 0.5 * x) + (1 - share) * buzz + crackle(rng, n, 30 * (1 - x[0]), 70) * 0.3
    return body * envelope(n, 0.004, 0.7, 2.2)


def finish(signal):
    signal = one_pole_lowpass(one_pole_lowpass(signal, 6500), 6500)  # soften: quiet field, not a harsh arc
    signal = signal - np.mean(signal)
    fade = int(0.004 * SR)  # no click at the ends
    signal[:fade] *= np.linspace(0, 1, fade)
    signal[-fade:] *= np.linspace(1, 0, fade)
    peak = np.max(np.abs(signal))
    return signal / peak * 10 ** (-6 / 20)


def write_wav(path, signal):
    data = np.round(signal * 32767).astype("<i2").tobytes()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data)



WORKSPACE = Path(__file__).resolve().parents[3]
TARGET = WORKSPACE / "mods" / "starstone" / "starstone_rp" / "sounds" / "hardlight_panel"
SCRATCH = WORKSPACE / "temp" / "starstone-sound-build"
PICKS = {"on": (zap, 4), "off": (fzzt, 1)}


def build(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, (make, take) in PICKS.items():
        wav = directory / f"{name}.wav"
        write_wav(wav, finish(make(take)))
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                        "-fflags", "+bitexact", "-flags:a", "+bitexact", "-map_metadata", "-1",
                        "-c:a", "libvorbis", "-q:a", "5", "-ac", "1", str(directory / f"{name}.ogg")], check=True)


def main():
    check = "--check" in sys.argv[1:]
    shutil.rmtree(SCRATCH, ignore_errors=True)
    try:
        if check:
            build(SCRATCH)
            bad = [n for n in PICKS if not (TARGET / f"{n}.ogg").is_file()
                   or (TARGET / f"{n}.ogg").read_bytes() != (SCRATCH / f"{n}.ogg").read_bytes()]
            for n in bad:
                print(f"DIFFERS: {n}.ogg")
            return 1 if bad else 0
        build(SCRATCH)
        TARGET.mkdir(parents=True, exist_ok=True)
        for n in PICKS:
            shutil.copyfile(SCRATCH / f"{n}.ogg", TARGET / f"{n}.ogg")
            print(f"{n}.ogg: {(TARGET / f'{n}.ogg').stat().st_size} bytes")
        return 0
    finally:
        shutil.rmtree(SCRATCH, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
