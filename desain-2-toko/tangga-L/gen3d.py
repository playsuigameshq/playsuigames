"""Model 3D (three.js, satu file HTML offline) dari denah tangga L.
Pakai data geometri dari denah_L.py supaya 3D dan denah selalu sama."""
import json, runpy, sys, tempfile
from pathlib import Path

HERE = Path(__file__).parent
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
THREE = Path.home() / ".claude/skills/architectural-concept-design/assets/viewer/three-r147"

sys_argv = sys.argv
sys.argv = ["denah_L.py", tempfile.mkdtemp()]
D = runpy.run_path(str(HERE / "denah_L.py"))
sys.argv = sys_argv

H = D["H"]; RISE = D["RISE"]
SLAB = 0.15; PARAPET = 0.6; RT_H = 2.4
WALL, FLOOR, TILE_WC, DAK, WOOD = "#e6e0d5", "#d6d1c6", "#b9d0de", "#a9a49b", "#8a5a34"

boxes, prisms, labels = [], [], []


def box(x0, y0, x1, y1, h0, h1, color, group="base", **kw):
    boxes.append(dict(r=[x0, y0, x1, y1], h=[h0, h1], c=color, g=group, **kw))


def prism(pts, h0, h1, color, group="base", holes=None, **kw):
    prisms.append(dict(p=pts, h=[h0, h1], c=color, g=group, holes=holes or [], **kw))


def label(text, x, y, z, group="lab-g"):
    labels.append(dict(t=text, x=x, y=y, z=z, g=group))


# ---------- lantai dasar ----------
box(0, 0, 8, 2.7, -0.08, -0.02, "#cfc8bb")                      # teras / parkir
box(0, 2.7, 8, 14.7, -0.15, 0.0, FLOOR, tex="tile")             # pelat lantai
box(1.15, 11.75, 2.55, 13.55, 0.0, 0.005, TILE_WC, tex="tile")  # lantai WC Toko 1
box(4.05, 11.75, 5.45, 13.55, 0.0, 0.005, TILE_WC, tex="tile")  # lantai WC Toko 2

WINDOW_SILL = {(3.2, 14.55, 3.75, 14.7): 1.2, (4.3, 14.55, 4.9, 14.7): 1.5, (6.6, 14.55, 7.6, 14.7): 1.05}
ROLL_HEAD, DOOR_HEAD, WIN_HEAD = 3.0, 2.1, 2.3

for w in D["walls"]():
    box(*w, 0.0, H, WALL)
for g in D["GAPS"]:
    x0, y0, x1, y1 = g
    if g in D["ROLLING"]:
        box(x0, y0, x1, y1, ROLL_HEAD, H, WALL)
        box(x0, y0 - 0.12, x1, y0 + 0.02, ROLL_HEAD - 0.35, ROLL_HEAD, "#7d8288")  # kotak rolling door
    elif g in WINDOW_SILL:
        sill = WINDOW_SILL[g]
        box(x0, y0, x1, y1, 0.0, sill, WALL)
        box(x0, y0, x1, y1, WIN_HEAD, H, WALL)
        my = (y0 + y1) / 2
        box(x0, my - 0.02, x1, my + 0.02, sill, WIN_HEAD, "#9cc8e8", glass=True)
        box(x0, my - 0.03, x1, my + 0.03, sill - 0.03, sill, "#555")
    else:
        box(x0, y0, x1, y1, DOOR_HEAD, H, WALL)

import math
for d in D["DOORS"]:
    (hx, hy), r, a0, a1 = d[:4]
    leaf = d[4] if len(d) > 4 else (90 if a0 <= 90 <= a1 else 270)
    a = math.radians(leaf)
    # daun pintu terbuka, digambar sebagai prisma tipis
    ex, ey = hx + r * math.cos(a), hy + r * math.sin(a)
    nx, ny = -math.sin(a) * 0.02, math.cos(a) * 0.02
    prism([[hx - nx, hy - ny], [ex - nx, ey - ny], [ex + nx, ey + ny], [hx + nx, hy + ny]], 0.0, 2.05, WOOD)

# ---------- tangga L ----------
F1, WIND, F2, LAND = D["F1"], D["WIND"], D["F2"], D["LAND"]
g1 = (F1[3] - F1[1]) / 7
STEP = "#d8c7a8"
for i in range(7):                       # tanjakan 1: masif (dinding bata di bawahnya)
    box(F1[0], F1[1] + i * g1, F1[2], F1[1] + (i + 1) * g1, 0.0, (i + 1) * RISE, STEP)
ic = (1.05, 13.65)                       # kipas: 3 anak tangga dari sudut dalam
wind_polys = [[(0.15, 13.65), (1.05, 13.65), (0.15, 14.10)],
              [ic, (0.15, 14.10), (0.15, 14.55), (0.60, 14.55)],
              [ic, (0.60, 14.55), (1.05, 14.55)]]
for k, poly in enumerate(wind_polys):
    prism([list(p) for p in poly], 0.0, (8 + k) * RISE, STEP)
g2 = (F2[2] - F2[0]) / 8
for j in range(8):                       # tanjakan 2: pelat miring di atas gudang
    top = (11 + j) * RISE
    box(F2[0] + j * g2, F2[1], F2[0] + (j + 1) * g2, F2[3], top - RISE - 0.12, top, STEP)
# railing tanjakan 2 sisi gudang
for j in range(9):
    x = F2[0] + j * g2
    hb = (10 + j) * RISE
    box(x - 0.015, 13.66, x + 0.015, 13.69, hb, hb + 0.9, "#333")
rail = []
for x, hb in [(F2[0], 10 * RISE), (F2[2], 18 * RISE)]:
    rail.append((x, hb + 0.9))
labels_rail = rail

# ---------- dak beton ----------
void = [[0.15, 11.75], [1.05, 11.75], [1.05, 13.65], [3.05, 13.65], [3.05, 14.55], [0.15, 14.55]]
prism([[0, 2.7], [8, 2.7], [8, 14.7], [0, 14.7]], H, H + SLAB, DAK, group="roof", holes=[void], tex="concrete")
top = H + SLAB
for r in [(0, 2.7, 8, 2.85), (0, 14.55, 8, 14.7), (0, 2.7, 0.15, 14.7), (7.85, 2.7, 8, 14.7)]:
    box(*r, top, top + PARAPET, WALL, group="roof")
box(0, 2.6, 8, 2.85, top + PARAPET, top + PARAPET + 0.06, "#cfcac2", group="roof")   # list atas parapet depan
# railing void tangga di lantai dak
box(1.05, 11.75, 1.09, 13.65, top, top + 0.95, "#333", group="roof")
box(1.05, 13.61, 3.05, 13.65, top, top + 0.95, "#333", group="roof")

# rumah tangga
for r in D["cut"]((0, 11.6, 4.1, 11.75), [(2.8, 11.6, 3.6, 11.75)]) + [(0, 11.6, 0.15, 14.7), (3.95, 11.6, 4.1, 14.7), (0, 14.55, 4.1, 14.7)]:
    box(*r, top, top + RT_H, WALL, group="rt")
box(2.8, 11.6, 3.6, 11.75, top + 2.1, top + RT_H, WALL, group="rt")
prism([[2.8, 11.6], [2.84, 11.6], [2.84, 10.8], [2.8, 10.8]], top, top + 2.05, WOOD, group="rt")
box(0, 11.6, 4.1, 14.7, top + RT_H, top + RT_H + 0.12, DAK, group="rt", tex="concrete")

# ---------- perabot ----------
WHITE = "#fbfbfa"
def toilet(x, y, back):           # x,y = tengah dinding belakang
    if back == "N":
        box(x - 0.2, y - 0.2, x + 0.2, y, 0, 0.8, WHITE); box(x - 0.18, y - 0.65, x + 0.18, y - 0.2, 0, 0.42, WHITE)
toilet(1.85, 13.55, "N"); toilet(4.75, 13.55, "N")
for b in [(2.1, 12.35, 2.55, 12.8), (5.0, 12.35, 5.45, 12.8)]:
    box(*b, 0.75, 0.85, WHITE); box(b[0] + 0.15, b[1] + 0.15, b[2] - 0.15, b[3] - 0.15, 0, 0.75, "#ddd")
# exhaust fan
FAN = "#7b8087"
for fx, fy in [(2.3, 13.25), (5.2, 13.25)]:
    box(fx - 0.15, fy - 0.15, fx + 0.15, fy + 0.15, H - 0.06, H, FAN)              # kipas plafon WC
box(5.13, 13.18, 5.27, 13.32, top, top + 0.7, FAN, group="roof")                    # pipa WC Toko 2 di dak
box(5.05, 13.1, 5.35, 13.4, top + 0.7, top + 0.78, FAN, group="roof")               # tudung
box(2.23, 13.18, 2.37, 13.32, top, top + RT_H + 0.75, FAN, group="rt")             # pipa WC Toko 1 lewat rumah tangga
box(2.15, 13.1, 2.45, 13.4, top + RT_H + 0.75, top + RT_H + 0.83, FAN, group="rt")
for fx, fh in [(3.5, 2.45), (6.7, 2.6)]:
    box(fx - 0.15, 14.7, fx + 0.15, 14.74, fh, fh + 0.3, FAN)                        # kisi luar
    box(fx - 0.15, 14.51, fx + 0.15, 14.55, fh, fh + 0.3, FAN)                       # kipas dalam
# rak sederhana di gudang
box(3.55, 11.85, 3.93, 13.5, 0, 1.9, "#b08a62")

# ---------- label ----------
for name, sub, (x, y) in D["ROOMS"]:
    label(name, x, 1.2, y)
label("WC", 1.85, 1.2, 12.6); label("WC", 4.6, 1.2, 12.6)
label("TERAS / PARKIR", 4, 0.6, 1.35)
label("RUMAH TANGGA", 2.4, top + 1.3, 12.6, group="lab-r")
label("DAK BETON", 6.0, top + 0.4, 8.0, group="lab-r")

data = dict(boxes=boxes, prisms=prisms, labels=labels, H=H, top=top)
js = (THREE / "three.min.js").read_text() + "\n" + (THREE / "OrbitControls.js").read_text() + "\n" + (THREE / "CSS2DRenderer.js").read_text()
html = (HERE / "viewer3d.html").read_text().replace("/*THREE*/", js).replace("/*DATA*/", json.dumps(data))
(OUT / "model-3d.html").write_text(html)
print("ok", len(boxes), "boxes", len(prisms), "prisms", round(len(html) / 1024), "KB")
