#!/usr/bin/env python3
"""Build timeline.json: scenes, audio cues and subtitle captions for the Cong Culi video.

Scene and cue times are hand-placed around the measured voice-line durations
(audio/lines/*.mp3). Captions come from the ElevenLabs word timestamps in
audio/lines/words.json, shifted by each line's start time.
"""
import json
import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
LINES = os.path.join(HERE, "audio", "lines")
FPS = 30


def dur(name):
    p = os.path.join(LINES, name + ".mp3")
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                         capture_output=True, text=True, check=True).stdout
    return float(out)


# voice cues: (name, start, gain, fx)  fx: dry | far | shout | close | ghost
VOICE = [
    ("p01", 0.8, 0.13, "far"),
    ("n01", 5.0, 1.0, "dry"),
    ("n02", 10.6, 1.0, "dry"),
    ("n03", 22.4, 1.0, "dry"),
    ("n04", 30.3, 1.0, "dry"),
    ("n05", 39.9, 1.0, "dry"),
    ("n06", 43.8, 1.0, "dry"),
    ("p01", 49.4, 0.45, "shout"),
    ("n07", 52.6, 1.0, "dry"),
    ("n08", 60.2, 1.0, "dry"),
    ("n09", 70.8, 1.0, "dry"),
    ("k01", 87.2, 0.95, "dry"),
    ("p01", 91.4, 1.0, "close"),
    ("n10", 95.6, 1.0, "dry"),
    ("n11", 107.8, 1.0, "dry"),
    ("n12", 115.6, 1.0, "dry"),
    ("n13", 124.0, 1.0, "dry"),
    ("p01", 126.6, 0.35, "ghost"),
]

# playback speed per voice fx (shout is delivered faster)
SPEED = {"shout": 1.35}

SCENES = [
    ("opening", 0.0, 10.2),
    ("demangan", 10.2, 29.8),
    ("makam", 29.8, 48.2),
    ("keliling", 48.2, 59.8),
    ("kampung_mati", 59.8, 70.4),
    ("ketukan", 70.4, 95.0),
    ("pembongkaran", 95.0, 107.4),
    ("penutup", 107.4, 131.5),
]

# SFX one-shots: (sfx, t, gain)
SFX = [("hop", 48.6 + i * 0.95, 0.25 + 0.03 * i) for i in range(11)] + [
    ("stinger_low", 39.6, 0.5),
    ("slam", 63.0, 0.9), ("latch", 63.6, 0.6), ("slam", 65.4, 0.6), ("latch", 66.0, 0.4),
    ("switch", 66.6, 0.5), ("switch", 67.4, 0.5), ("switch", 68.2, 0.5), ("switch", 69.0, 0.5),
    ("knock", 84.6, 1.0), ("knock", 85.15, 1.0), ("knock", 85.7, 1.0),
    ("stinger", 92.45, 0.7),
    ("dig", 97.0, 0.5), ("dig", 98.6, 0.5), ("dig", 100.1, 0.5), ("dig", 101.7, 0.5),
    ("stinger_low", 104.2, 0.35),
    ("flicker", 126.0, 0.5), ("flicker", 127.4, 0.5),
    ("boom", 129.4, 0.3),
]

# Beds: (bed, start, end, gain, fade)
BEDS = [
    ("night", 0.0, 95.0, 0.55, 2.0),
    ("drone", 0.0, 29.8, 0.35, 3.0),
    ("drone", 29.8, 59.8, 0.5, 2.0),
    ("drone_tense", 70.4, 93.6, 0.55, 4.0),
    ("day_wind", 95.0, 107.4, 0.5, 1.0),
    ("night", 107.4, 129.0, 0.45, 2.0),
    ("drone", 115.0, 129.0, 0.3, 4.0),
]

# On-screen text: (text, sub, start, end, style)
TITLES = [
    ("Demangan, Yogyakarta", "awal 2000-an", 11.0, 17.0, "place"),
    ("pocong njaluk diuculi", "pocong yang minta dilepaskan", 22.6, 29.4, "quote"),
    ("CONG CULI", "pocong njaluk diuculi", 129.8, 133.5, "end"),
]


def strip_tags(words):
    """Drop '[slow, low, ominous]'-style direction tags that span several tokens."""
    out, inside = [], False
    for w in words:
        t = w["text"]
        if t.startswith("["):
            inside = True
        if not inside:
            out.append(w)
        if inside and t.endswith("]"):
            inside = False
    # tag openers were already removed when fetching; drop the orphaned rest ("low,", "ominous]")
    for i, w in enumerate(out[:4]):
        if w["text"].endswith("]"):
            return out[i + 1:]
    return out


def captions(words, start, max_words=4):
    caps, cur = [], []
    for w in strip_tags(words):
        cur.append(w)
        txt = w["text"]
        if len(cur) >= max_words or re.search(r"[.,:?!]|\.\.\.$", txt):
            caps.append(cur)
            cur = []
    if cur:
        caps.append(cur)
    out = []
    for c in caps:
        text = " ".join(x["text"] for x in c).replace('"', "")
        out.append({"text": text, "start": round(start + c[0]["start"], 3), "end": round(start + c[-1]["end"] + 0.15, 3)})
    return out


def main():
    words = json.load(open(os.path.join(LINES, "words.json")))
    # n01 words come from the spike run (not in words.json): hand-timed
    words.setdefault("n01", [
        {"text": "Kalau", "start": 0.08, "end": 0.4}, {"text": "kamu", "start": 0.44, "end": 0.72},
        {"text": "dengar", "start": 0.8, "end": 1.04}, {"text": "suara", "start": 1.12, "end": 1.44},
        {"text": "itu", "start": 1.52, "end": 1.76}, {"text": "tengah", "start": 1.8, "end": 2.08},
        {"text": "malam...", "start": 2.16, "end": 2.72}, {"text": "jangan", "start": 3.52, "end": 3.76},
        {"text": "jawab.", "start": 3.84, "end": 4.56}])
    cues, caps = [], []
    for name, t, gain, fx in VOICE:
        d = dur(name) / SPEED.get(fx, 1.0)
        cues.append({"kind": "voice", "file": f"lines/{name}.mp3", "t": t, "dur": round(d, 3), "gain": gain, "fx": fx})
        if name.startswith("n") or name == "k01":
            for c in captions(words.get(name, []), t):
                c["who"] = "kumis" if name == "k01" else "narator"
                caps.append(c)
    # pocong captions (stylised)
    caps += [
        {"text": "Culi... culi...", "start": 1.0, "end": 4.6, "who": "pocong"},
        {"text": "CULI! CULI!", "start": 49.5, "end": 52.3, "who": "pocong"},
        {"text": "Culi...", "start": 91.6, "end": 93.5, "who": "pocong"},
    ]
    caps.sort(key=lambda c: c["start"])
    for i in range(len(caps) - 1):  # no overlaps
        caps[i]["end"] = min(caps[i]["end"], caps[i + 1]["start"] - 0.02)
    tl = {
        "fps": FPS,
        "duration": SCENES[-1][2],
        "scenes": [{"id": s, "start": a, "end": b} for s, a, b in SCENES],
        "voice": cues,
        "sfx": [{"name": n, "t": round(t, 3), "gain": g} for n, t, g in SFX],
        "beds": [{"name": n, "start": a, "end": b, "gain": g, "fade": f} for n, a, b, g, f in BEDS],
        "titles": [{"text": a, "sub": b, "start": s, "end": e, "style": st} for a, b, s, e, st in TITLES],
        "captions": caps,
    }
    # sanity: voice lines must not overlap each other
    v = sorted(cues, key=lambda c: c["t"])
    for a, b in zip(v, v[1:]):
        assert a["t"] + a["dur"] <= b["t"] + 0.05, f"overlap {a['file']} -> {b['file']}"
    json.dump(tl, open(os.path.join(HERE, "timeline.json"), "w"), indent=1)
    print(f"duration {tl['duration']}s, {len(cues)} voice, {len(SFX)} sfx, {len(caps)} captions")


if __name__ == "__main__":
    main()
