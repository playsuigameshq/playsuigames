#!/usr/bin/env python3
"""Build timeline.json for "Bapak Pulang": scenes, voice cues, SFX and ambience beds.

No on-screen text: the film is told by voice, sound and picture only.
Times are hand-placed around the measured voice-line durations (audio/lines/*.mp3).
"""
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
LINES = os.path.join(HERE, "audio", "lines")
FPS = 30


def dur(name):
    p = os.path.join(LINES, name + ".mp3")
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                         capture_output=True, text=True, check=True).stdout
    return float(out)


# voice cues: (name, start, gain, fx)  fx: dry | door | outside | whisper
VOICE = [
    ("k01", 1.7, 0.95, "door"),      # Bu... bukain, Bu. Ini Bapak...
    ("n01", 5.5, 1.0, "dry"),
    ("n02", 14.0, 1.0, "dry"),
    ("n03", 26.4, 1.0, "dry"),
    ("n04", 30.4, 1.0, "dry"),
    ("k02", 36.8, 0.95, "outside"),  # Halah, pocong apaan...
    ("k03", 42.7, 1.0, "outside"),   # Lho, Pak Slamet! Kok lari?
    ("n05", 45.6, 1.0, "dry"),
    ("n06", 52.0, 1.0, "dry"),
    ("k04", 59.4, 1.0, "outside"),   # Si... siapa itu?!
    ("k05", 68.5, 1.0, "outside"),   # Bu! Bukain, Bu!
    ("s01", 73.0, 0.95, "dry"),      # Bu Sri, crying, inside
    ("k06", 81.0, 0.95, "outside"),  # Ikhlas? Maksud Ibu apa?
    ("n07", 86.6, 1.0, "dry"),
    ("n08", 97.0, 1.0, "dry"),
    ("k07", 107.0, 1.0, "whisper"),  # Mas... tolong lepasin taliku...
]

SCENES = [
    ("hook", 0.0, 13.2),
    ("kampung", 13.2, 29.6),
    ("ronda", 29.6, 51.2),
    ("ikut", 51.2, 68.0),
    ("pintu", 68.0, 84.0),
    ("twist", 84.0, 102.6),
    ("penutup", 102.6, 111.0),
]

# hops that follow Pak Darmo: in step with his walk, stop when he stops, then chase
WALK_HOPS = [51.6 + i * 0.95 for i in range(6)]            # 51.6 .. 56.35, he stops at 56.8
RUN_HOPS = [62.9 + i * 0.5 for i in range(9)]              # chase while he runs

SFX = (
    [("knock", t, 1.0) for t in (0.25, 0.8, 1.35)] +
    [("knock", t, 0.9) for t in (9.6, 10.15)] +
    [("knock", 12.35, 1.1)] +
    [("hop", 16.0 + i * 0.95, 0.22 + 0.02 * i) for i in range(9)] +          # pocong in the alley
    [("stinger_low", 25.8, 0.45)] +
    [("hop", t, 0.3) for t in WALK_HOPS] +
    [("stinger_low", 57.3, 0.5), ("flicker", 58.3, 0.6)] +
    [("hop", t, 0.35 + 0.04 * i) for i, t in enumerate(RUN_HOPS)] +
    [("flicker", 63.6, 0.4), ("flicker", 64.9, 0.4), ("flicker", 66.2, 0.4)] +
    [("bang", t, 0.9) for t in (68.1, 68.55, 69.0, 72.25)] +
    [("stinger", 85.3, 0.75)] +
    [("stinger_low", 96.4, 0.5)] +
    [("knock", t, 1.25) for t in (105.2, 105.75, 106.3)] +
    [("boom", 110.0, 0.3)]
)
HEARTBEAT = [(53.0 + i * 0.85, 0.25 + 0.012 * i) for i in range(11)] + [(62.8 + i * 0.5, 0.45) for i in range(10)]
SFX += [("heartbeat", t, g) for t, g in HEARTBEAT]

# Beds: (bed, start, end, gain, fade)
BEDS = [
    ("room", 0.0, 13.0, 0.5, 1.0),
    ("drone", 0.0, 13.0, 0.3, 1.0),
    ("night", 13.2, 72.6, 0.55, 1.5),
    ("drone", 13.2, 51.2, 0.35, 3.0),
    ("drone_tense", 51.2, 68.0, 0.55, 2.0),
    ("room", 72.6, 80.8, 0.45, 0.3),
    ("night", 80.8, 104.0, 0.5, 0.5),
    ("drone", 84.0, 104.2, 0.45, 2.0),
]

# Moments where the whole mix is pulled down (start, end, level): the beat before the final knocks
DUCKS = [(12.6, 13.3, 0.1), (104.1, 105.1, 0.05)]


def main():
    cues = []
    for name, t, gain, fx in VOICE:
        cues.append({"kind": "voice", "file": f"lines/{name}.mp3", "t": t, "dur": round(dur(name), 3), "gain": gain, "fx": fx})
    tl = {
        "fps": FPS,
        "duration": SCENES[-1][2],
        "scenes": [{"id": s, "start": a, "end": b} for s, a, b in SCENES],
        "voice": cues,
        "sfx": [{"name": n, "t": round(t, 3), "gain": g} for n, t, g in SFX],
        "beds": [{"name": n, "start": a, "end": b, "gain": g, "fade": f} for n, a, b, g, f in BEDS],
        "ducks": [{"start": a, "end": b, "level": l} for a, b, l in DUCKS],
        "walk_hops": WALK_HOPS,
        "run_hops": RUN_HOPS,
        "titles": [],
        "captions": [],
    }
    v = sorted(cues, key=lambda c: c["t"])
    for a, b in zip(v, v[1:]):
        assert a["t"] + a["dur"] <= b["t"] + 0.05, f"overlap {a['file']} -> {b['file']}"
    for c in v:
        sc = next(s for s in SCENES if s[1] <= c["t"] < s[2])
        assert c["t"] + c["dur"] <= sc[2] + 0.3, f"{c['file']} runs past scene {sc[0]}"
    json.dump(tl, open(os.path.join(HERE, "timeline.json"), "w"), indent=1)
    print(f"duration {tl['duration']}s, {len(cues)} voice, {len(SFX)} sfx")


if __name__ == "__main__":
    main()
