#!/usr/bin/env python3
"""Synthesise SFX/ambience, process voices and mix everything per timeline.json -> out/mix.wav.

All SFX are procedural (numpy). Voices are processed with ffmpeg (pitch/tempo/filters)
plus a numpy convolution reverb. Deterministic: fixed random seeds.
"""
import json
import os
import subprocess
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000
RNG = np.random.default_rng(1234)


# ---------------------------------------------------------------- helpers
def ffmpeg_load(path, filters=None):
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if filters:
        cmd += ["-af", filters]
    cmd += ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def fft_filter(x, lo=None, hi=None):
    """Brick-ish band filter with soft edges in the frequency domain."""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.ones_like(f)
    if hi:
        g *= 1 / (1 + (f / hi) ** 4)
    if lo:
        g *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)
    return np.fft.irfft(X * g, n)


def norm(x, peak=0.9):
    m = np.max(np.abs(x)) or 1
    return x / m * peak


def env_ad(n, attack, decay):
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-np.maximum(t - attack, 0) / decay)


def reverb(x, seconds=2.0, wet=0.4, damp=4000, seed=0, predelay=0.02):
    """Stereo convolution reverb with a synthetic exponentially decaying IR."""
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    outs = []
    for ch in range(2):
        ir = r.standard_normal(n) * np.exp(-t / (seconds / 6.5))
        ir = fft_filter(ir, hi=damp)
        ir[: int(predelay * SR)] = 0
        ir /= np.sqrt(np.sum(ir ** 2))
        m = len(x) + n
        y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)
        outs.append(y)
    dry = np.concatenate([x, np.zeros(n)])
    return np.stack([dry * (1 - wet) + outs[0] * wet * 1.2, dry * (1 - wet) + outs[1] * wet * 1.2], 1)


def stereo(x, pan=0.0):
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    return np.stack([x * l * 1.414, x * r * 1.414], 1)


# ---------------------------------------------------------------- one-shot SFX
def sfx_hop():
    t = t_axis(0.6)
    f = 60 * np.exp(-t * 3) + 38
    thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(len(t), 0.004, 0.16)
    cloth = fft_filter(RNG.standard_normal(len(t)), 300, 2500) * env_ad(len(t), 0.01, 0.07) * 0.35
    return reverb(norm(thump + cloth), 1.2, 0.3, 2500, seed=1)


def sfx_knock():
    t = t_axis(0.5)
    body = sum(a * np.sin(2 * np.pi * fr * t) for fr, a in ((170, 1), (330, .6), (510, .4), (880, .2)))
    body *= env_ad(len(t), 0.001, 0.045)
    click = fft_filter(RNG.standard_normal(len(t)), 1500, 6000) * env_ad(len(t), 0.0005, 0.006) * 0.6
    return reverb(norm(body + click), 0.9, 0.22, 3500, seed=2)


def sfx_slam():
    t = t_axis(1.2)
    boom = np.sin(2 * np.pi * (75 * np.exp(-t * 2) + 45) * t) * env_ad(len(t), 0.002, 0.25)
    crack = fft_filter(RNG.standard_normal(len(t)), 200, 5000) * env_ad(len(t), 0.001, 0.05)
    rattle = fft_filter(RNG.standard_normal(len(t)), 800, 4000) * env_ad(len(t), 0.05, 0.15) * \
        (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 23 * t))) * 0.3
    return reverb(norm(boom + crack + rattle), 1.4, 0.3, 3000, seed=3)


def sfx_latch():
    t = t_axis(0.35)
    s = sum(np.sin(2 * np.pi * fr * t) * env_ad(len(t), 0.0005, d) for fr, d in ((2400, .03), (3900, .02), (1300, .05)))
    s2 = np.roll(s, int(0.06 * SR)) * 0.7
    return reverb(norm(s + s2, 0.6), 0.6, 0.2, 5000, seed=4)


def sfx_switch():
    t = t_axis(0.15)
    s = fft_filter(RNG.standard_normal(len(t)), 1000, 7000) * env_ad(len(t), 0.0003, 0.004)
    s += np.sin(2 * np.pi * 1800 * t) * env_ad(len(t), 0.0003, 0.01) * 0.5
    return stereo(norm(s, 0.5))


def sfx_stinger():
    t = t_axis(4.0)
    boom = np.sin(2 * np.pi * (60 * np.exp(-t * 1.5) + 32) * t) * env_ad(len(t), 0.005, 1.0)
    screech = np.zeros_like(t)
    for fr in (820, 871, 925, 1233, 1311):
        screech += np.sin(2 * np.pi * fr * t * (1 + 0.06 * t)) * (1 + 0.3 * np.sin(2 * np.pi * 7.3 * t))
    screech *= env_ad(len(t), 0.01, 0.6) * 0.18
    hiss = fft_filter(RNG.standard_normal(len(t)), 2000, 9000) * env_ad(len(t), 0.003, 0.25) * 0.35
    return reverb(norm(boom + screech + hiss), 3.0, 0.45, 5000, seed=5)


def sfx_stinger_low():
    t = t_axis(3.0)
    e = np.sin(np.pi * np.clip(t / 3.0, 0, 1)) ** 2
    s = (np.sin(2 * np.pi * 41 * t) + 0.6 * np.sin(2 * np.pi * 43.5 * t) + 0.3 * np.sin(2 * np.pi * 123 * t)) * e
    s += fft_filter(RNG.standard_normal(len(t)), 80, 600) * e * 0.4
    return reverb(norm(s, 0.8), 2.5, 0.35, 1500, seed=6)


def sfx_dig():
    t = t_axis(0.9)
    scrape = fft_filter(RNG.standard_normal(len(t)), 600, 4000) * env_ad(len(t), 0.12, 0.15)
    thunk = np.sin(2 * np.pi * 95 * t) * env_ad(len(t), 0.002, 0.07) * 0.8
    thunk = np.roll(thunk, int(0.35 * SR))
    soil = fft_filter(RNG.standard_normal(len(t)), 200, 1500) * env_ad(len(t), 0.4, 0.2) * 0.4
    return reverb(norm(scrape * 0.7 + thunk + soil), 0.8, 0.15, 3000, seed=7)


def sfx_flicker():
    t = t_axis(0.8)
    buzz = np.sign(np.sin(2 * np.pi * 100 * t)) * 0.3 + np.sin(2 * np.pi * 200 * t) * 0.3
    gate = (np.sin(2 * np.pi * 9 * t + 3 * np.sin(2 * np.pi * 2.1 * t)) > -0.2).astype(float)
    s = fft_filter(buzz * gate * env_ad(len(t), 0.02, 0.5), 80, 3000)
    return stereo(norm(s, 0.4), 0.3)


def sfx_bang():
    """Fist on a wooden door: heavier and rattlier than a knock."""
    t = t_axis(0.9)
    body = sum(a * np.sin(2 * np.pi * fr * t) for fr, a in ((95, 1), (190, .7), (310, .4), (620, .2)))
    body *= env_ad(len(t), 0.002, 0.09)
    rattle = fft_filter(RNG.standard_normal(len(t)), 700, 4000) * env_ad(len(t), 0.01, 0.12) * \
        (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 31 * t))) * 0.35
    return reverb(norm(body + rattle), 1.0, 0.25, 3000, seed=9)


def sfx_heartbeat():
    t = t_axis(0.7)
    beat = lambda d: np.roll(np.sin(2 * np.pi * 52 * t) * env_ad(len(t), 0.004, 0.07), int(d * SR))
    s = beat(0) + 0.7 * beat(0.22)
    return stereo(norm(fft_filter(s, hi=180), 0.9))


def sfx_boom():
    t = t_axis(5.0)
    s = np.sin(2 * np.pi * (45 * np.exp(-t * 1.2) + 28) * t) * env_ad(len(t), 0.004, 1.6)
    s += fft_filter(RNG.standard_normal(len(t)), 30, 300) * env_ad(len(t), 0.002, 0.6) * 0.6
    return reverb(norm(s), 3.5, 0.4, 1200, seed=8)


SFX = {name[4:]: fn for name, fn in globals().items() if name.startswith("sfx_")}


# ---------------------------------------------------------------- beds (generated per span)
def bed_night(sec, seed=10):
    r = np.random.default_rng(seed)
    t = t_axis(sec)
    n = len(t)
    wind = fft_filter(r.standard_normal(n), 60, 500) * (0.55 + 0.45 * np.sin(2 * np.pi * 0.07 * t + 1) ** 2)
    wind = norm(wind, 0.25)
    crickets = np.zeros((n, 2))
    for k, (fr, rate, pan) in enumerate(((4650, 1.7, -0.6), (5100, 2.3, 0.5), (4300, 1.1, 0.1))):
        c = np.zeros(n)
        tt = 0.3 + r.random()
        while tt < sec - 0.5:
            i0 = int(tt * SR)
            ln = int(0.18 * SR)
            seg = np.arange(ln) / SR
            chirp = np.sin(2 * np.pi * fr * seg) * (0.5 + 0.5 * np.sin(2 * np.pi * 32 * seg)) * np.sin(np.pi * seg / 0.18)
            c[i0:i0 + ln] += chirp[: max(0, min(ln, n - i0))]
            tt += 1 / rate + r.random() * 0.25
        crickets += stereo(c * 0.05, pan)
    return stereo(wind) + crickets


def bed_drone(sec, seed=11, tense=False):
    r = np.random.default_rng(seed)
    t = t_axis(sec)
    s = (np.sin(2 * np.pi * 55 * t) + np.sin(2 * np.pi * 55.6 * t) + 0.5 * np.sin(2 * np.pi * 82.4 * t + 1)) * 0.3
    s *= 0.7 + 0.3 * np.sin(2 * np.pi * 0.11 * t)
    s += fft_filter(r.standard_normal(len(t)), 40, 250) * 0.5
    if tense:
        hi = (np.sin(2 * np.pi * 440 * t) + np.sin(2 * np.pi * 466.2 * t)) * (0.6 + 0.4 * np.sin(2 * np.pi * 5.5 * t))
        s += hi * 0.05 * np.linspace(0.2, 1.0, len(t)) ** 2
        s *= np.linspace(0.6, 1.2, len(t))
    s = norm(s, 0.3)
    return np.stack([s, np.roll(s, 240)], 1)


def bed_drone_tense(sec):
    return bed_drone(sec, 12, tense=True)


def bed_day_wind(sec, seed=13):
    r = np.random.default_rng(seed)
    t = t_axis(sec)
    w = fft_filter(r.standard_normal(len(t)), 80, 900) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.13 * t) ** 2)
    hum = fft_filter(r.standard_normal(len(t)), 50, 200) * 0.3
    return stereo(norm(w + hum, 0.3))


def bed_room(sec, seed=14):
    """Quiet interior: low room tone plus the oil lamp's faint hiss."""
    r = np.random.default_rng(seed)
    t = t_axis(sec)
    tone = fft_filter(r.standard_normal(len(t)), 40, 180) * 0.6
    hiss = fft_filter(r.standard_normal(len(t)), 2500, 7000) * 0.05 * (0.8 + 0.2 * np.sin(2 * np.pi * 0.7 * t))
    return stereo(norm(tone + hiss, 0.2))


BEDS = {"room": bed_room, "night": bed_night, "drone": bed_drone, "drone_tense": bed_drone_tense, "day_wind": bed_day_wind}


# ---------------------------------------------------------------- voices
def voice(cue):
    path = os.path.join(HERE, "audio", cue["file"])
    fx = cue["fx"]
    if fx == "dry":
        x = ffmpeg_load(path, "highpass=f=70")
        return reverb(norm(x, 0.85), 0.8, 0.08, 4000, seed=20)
    if fx == "door":       # heard through a closed wooden door
        x = ffmpeg_load(path, "highpass=f=150,lowpass=f=1100")
        return reverb(norm(x, 0.8), 1.2, 0.35, 1500, seed=21)
    if fx == "outside":    # in the open alley at night
        x = ffmpeg_load(path, "highpass=f=90")
        return reverb(norm(x, 0.85), 1.8, 0.22, 3500, seed=22)
    if fx == "whisper":    # right in your ear, a little too low
        x = ffmpeg_load(path, f"asetrate={SR}*0.9,aresample={SR},atempo=1.1111,highpass=f=80")
        return reverb(norm(x, 0.95), 2.5, 0.3, 3000, seed=23)
    raise ValueError(fx)


# ---------------------------------------------------------------- mix
def place(mix, sig, t, gain):
    i = int(t * SR)
    if i >= len(mix):
        return
    sig = sig[: len(mix) - i]
    mix[i:i + len(sig)] += sig * gain


def main():
    tl = json.load(open(os.path.join(HERE, "timeline.json")))
    n = int(tl["duration"] * SR)
    mix = np.zeros((n, 2))
    for b in tl["beds"]:
        sec = b["end"] - b["start"]
        sig = BEDS[b["name"]](sec)
        f = int(b["fade"] * SR)
        e = np.ones(len(sig))
        e[:f] = np.linspace(0, 1, f)
        e[-f:] = np.minimum(e[-f:], np.linspace(1, 0, f))
        place(mix, sig * e[:, None], b["start"], b["gain"])
    cache = {}
    for s in tl["sfx"]:
        if s["name"] not in cache:
            cache[s["name"]] = SFX[s["name"]]()
        place(mix, cache[s["name"]], s["t"], s["gain"])
    for v in tl["voice"]:
        place(mix, voice(v), v["t"], v["gain"])
    # pull the whole mix down for the silent beats (voices placed after a duck are added back below)
    for d in tl.get("ducks", []):
        i0, i1 = int(d["start"] * SR), int(d["end"] * SR)
        ramp = int(0.15 * SR)
        g = np.full(i1 - i0, d["level"])
        g[:ramp] = np.linspace(1, d["level"], ramp)
        mix[i0:i1] *= g[:, None]
    # fade the tail out over the last 1.5 s
    k = int(1.5 * SR)
    mix[-k:] *= np.linspace(1, 0, k)[:, None]
    # master: gentle soft-clip then normalise to -1 dBFS
    mix = np.tanh(mix * 0.9)
    mix = mix / np.max(np.abs(mix)) * 10 ** (-1 / 20)
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    out = os.path.join(HERE, "out", "mix.wav")
    with wave.open(out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((mix * 32767).astype("<i2").tobytes())
    rms = 20 * np.log10(np.sqrt(np.mean(mix ** 2)))
    print(f"wrote {out}: {n / SR:.1f}s, rms {rms:.1f} dBFS")


if __name__ == "__main__":
    main()
