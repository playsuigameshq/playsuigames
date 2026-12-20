"""Download ElevenLabs voice lines from a saved run-status JSON, matching by prompt prefix."""
import json, sys, subprocess, os
KEYS = {
 "n02": "Awal tahun", "n03": "Dari bahasa", "n04": "Konon", "n05": "...melepas", "n06": "Dan arwahnya",
 "n07": "Setiap malam", "n08": "Sejak itu", "n09": "Tapi dia", "n10": "Keresahan", "n11": "Setelah talinya",
 "n12": "Tapi warga", "n13": "Dilepaskan", "k01": "Siapa", "p01": "Culiii... culiii", "p02": "Culi! Culi!",
 "p03": "Culiii...",
}
d = json.load(open(sys.argv[1]))
words = json.load(open("lines/words.json")) if os.path.exists("lines/words.json") else {}
for m in d.get("media", []):
    text = m["prompt"].split("] ", 1)[-1] if m["prompt"].startswith("[") else m["prompt"]
    # strip inner tags
    import re
    plain = re.sub(r"\[[^\]]*\]\s*", "", m["prompt"]).strip()
    name = next((k for k, v in sorted(KEYS.items(), key=lambda kv: -len(kv[1])) if plain.startswith(v)), None)
    if not name:
        print("??", plain); continue
    out = f"lines/{name}.mp3"
    if not os.path.exists(out):
        subprocess.run(["curl", "-sS", "-o", out, m["url"]], check=True)
    words[name] = [w for w in m.get("words", []) if not w["text"].startswith("[")]
    print(name, m.get("duration_secs"))
json.dump(words, open("lines/words.json", "w"), indent=1)
