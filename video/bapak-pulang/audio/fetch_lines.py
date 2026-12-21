"""Download ElevenLabs voice lines from a saved run-status JSON, matching by prompt prefix."""
import json, os, re, subprocess, sys
KEYS = {
 "n01": "Malam itu, Bu Sri", "n02": "Tujuh malam", "n03": "Rumah Bu Sri", "n04": "Pak Darmo, suaminya",
 "n05": "Aneh.", "n06": "Setiap dia", "n07": "Pak Darmo meninggal", "n08": "Suara lompatan",
 "k01": "Bu... bukain", "k02": "Halah", "k03": "Lho, Pak", "k04": "Si... siapa", "k05": "Bu! Bukain",
 "k06": "Ikhlas?", "k07": "Mas...", "s01": "Pak... kalau",
}
d = json.load(open(sys.argv[1]))
words = json.load(open("lines/words.json")) if os.path.exists("lines/words.json") else {}
for m in d.get("media", []):
    plain = re.sub(r"\[[^\]]*\]\s*", "", m["prompt"]).strip()
    name = next((k for k, v in sorted(KEYS.items(), key=lambda kv: -len(kv[1])) if plain.startswith(v)), None)
    if not name:
        print("??", plain); continue
    out = f"lines/{name}.mp3"
    if not os.path.exists(out):
        subprocess.run(["curl", "-sS", "-o", out, m["url"]], check=True)
    words[name] = [w for w in (m.get("words") or []) if not w["text"].startswith("[")]
    print(name, m.get("duration_secs"), plain[:40])
json.dump(words, open("lines/words.json", "w"), indent=1)
