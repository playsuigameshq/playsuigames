"""Denah 1 bangunan 2 toko, tangga L + WC di bawah tangga (ruang ke-3 Toko 1).
Koordinat dalam meter: x ke kanan (timur), y ke belakang (utara). Depan/jalan di bawah (y kecil)."""
import sys
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle, Arc, Polygon, FancyArrowPatch
import ezdxf

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)

H = 3.5                      # lantai ke dak
N_RISERS = 19
RISE = H / N_RISERS          # 0.184
F1 = (0.15, 11.75, 1.05, 13.65)   # tanjakan 1, naik ke utara, 7 anak tangga
WIND = (0.15, 13.65, 1.05, 14.55) # 3 anak tangga kipas
F2 = (1.05, 13.65, 3.05, 14.55)   # tanjakan 2, naik ke timur, 8 anak tangga
LAND = (3.05, 13.65, 3.95, 14.55) # bordes atas = pelat dak

# dinding: (x0, y0, x1, y1)
EXT = [(0, 2.7, 0.15, 14.7), (7.85, 2.7, 8, 14.7), (0, 14.55, 8, 14.7), (0, 2.7, 8, 2.85)]
PART = [(3.95, 2.85, 4.05, 14.55),
        (0.15, 8.65, 3.95, 8.75), (4.05, 8.65, 7.85, 8.75),
        (1.05, 11.65, 3.95, 11.75), (4.05, 11.65, 7.85, 11.75),
        (1.05, 13.55, 2.55, 13.65), (1.05, 11.75, 1.15, 13.55),
        (2.55, 11.75, 2.65, 13.65),                                   # dinding lorong WC
        (5.45, 11.75, 5.55, 13.65), (4.05, 13.55, 5.45, 13.65)]          # WC Toko 2          # dinding WC
# bukaan dinding (dipotong dari dinding): rolling door, pintu, jendela
GAPS = [(0.5, 2.7, 3.6, 2.85), (4.4, 2.7, 7.5, 2.85),
        (0.35, 8.65, 1.25, 8.75), (6.65, 8.65, 7.55, 8.75),
        (2.75, 11.65, 3.55, 11.75), (6.85, 11.65, 7.65, 11.75),
        (1.5, 11.65, 2.2, 11.75),
        (3.2, 14.55, 3.75, 14.7), (4.3, 14.55, 4.9, 14.7), (6.6, 14.55, 7.6, 14.7),
        (4.35, 11.65, 5.05, 11.75)]
# pintu ayun: engsel (x, y), lebar, sudut awal, sudut akhir (derajat)
DOORS = [((0.35, 8.75), 0.9, 0, 90), ((7.55, 8.75), 0.9, 90, 180),
         ((3.55, 11.75), 0.8, 90, 180), ((7.65, 11.75), 0.8, 90, 180),
         ((1.5, 11.75), 0.7, 0, 90), ((4.35, 11.75), 0.7, 0, 90)]
WINDOWS = [(3.2, 14.55, 3.75, 14.7), (4.3, 14.55, 4.9, 14.7), (6.6, 14.55, 7.6, 14.7)]
ROLLING = [(0.5, 2.7, 3.6, 2.85), (4.4, 2.7, 7.5, 2.85)]

ROOMS = [("TOKO 1", "4 x 6 m", (1.95, 5.9)), ("TOKO 2", "4 x 6 m", (5.95, 5.9)),
         ("BELAKANG 1", "4 x 3 m", (2.2, 10.3)), ("BELAKANG 1", "4 x 3 m", (5.95, 10.3)),
         ("GUDANG", "", (3.3, 13.2)), ("BELAKANG 2", "dapur + cuci", (6.7, 12.95))]


def cut(rect, gaps):
    """Kurangi bukaan dari satu persegi dinding (hanya memotong searah dinding)."""
    pieces = [rect]
    for g in gaps:
        new = []
        for (x0, y0, x1, y1) in pieces:
            if g[0] >= x1 or g[2] <= x0 or g[1] >= y1 or g[3] <= y0:
                new.append((x0, y0, x1, y1)); continue
            if (x1 - x0) >= (y1 - y0):   # dinding horizontal
                if g[0] > x0: new.append((x0, y0, g[0], y1))
                if g[2] < x1: new.append((g[2], y0, x1, y1))
            else:
                if g[1] > y0: new.append((x0, y0, x1, g[1]))
                if g[3] < y1: new.append((x0, g[3], x1, y1))
        pieces = new
    return pieces


def walls():
    out = []
    for r in EXT + PART:
        out += cut(r, GAPS)
    return out


def treads_f1():
    x0, y0, x1, y1 = F1
    n = 7; g = (y1 - y0) / n
    return [((x0, y0 + i * g), (x1, y0 + i * g)) for i in range(n + 1)]


def treads_f2():
    x0, y0, x1, y1 = F2
    n = 8; g = (x1 - x0) / n
    return [((x0 + i * g, y0), (x0 + i * g, y1)) for i in range(n + 1)]


WINDER_LINES = [((1.05, 13.65), (0.15, 14.10)), ((1.05, 13.65), (0.60, 14.55))]


def draw_plan(ax, level):
    ax.set_aspect("equal"); ax.axis("off")
    # teras
    ax.add_patch(Rectangle((0, 0), 8, 2.7, fc="#d9d5cc", ec="none"))
    ax.text(4, 1.35, "TERAS / PARKIR\n8 x 2,7 m", ha="center", va="center", fontsize=9, color="#444")
    if level == "G":
        ax.add_patch(Rectangle((0.15, 2.85), 7.7, 11.7, fc="#f7f7f4", ec="none", zorder=0))
        ax.add_patch(Rectangle((1.15, 11.75), 1.4, 1.8, fc="#dfeef5", ec="none", zorder=0.5))
        for w in walls():
            ax.add_patch(Rectangle(w[:2], w[2] - w[0], w[3] - w[1], fc="#222", ec="none"))
        for d in DOORS:
            h, r, a0, a1 = d[:4]
            ax.add_patch(Arc(h, 2 * r, 2 * r, theta1=a0, theta2=a1, lw=0.8))
            import math
            leaf = math.radians(d[4] if len(d) > 4 else (90 if a0 <= 90 <= a1 else 270))
            ax.plot([h[0], h[0] + r * math.cos(leaf)], [h[1], h[1] + r * math.sin(leaf)], lw=0.8, c="k")
        for w in WINDOWS:
            ax.add_patch(Rectangle(w[:2], w[2] - w[0], w[3] - w[1], fc="#9cc8e8", ec="k", lw=0.5))
        for w in ROLLING:
            ax.plot([w[0], w[2]], [2.78, 2.78], c="k", lw=0.6, ls=(0, (4, 2)))
            ax.text((w[0] + w[2]) / 2, 3.05, "rolling door", ha="center", fontsize=6.5, color="#555")
        # tangga: tanjakan 1 + kipas utuh, tanjakan 2 + bordes di atas WC (putus-putus)
        for a, b in treads_f1() + WINDER_LINES:
            ax.plot([a[0], b[0]], [a[1], b[1]], c="k", lw=0.7)
        ax.add_patch(Rectangle(F1[:2], F1[2] - F1[0], WIND[3] - F1[1], fill=False, lw=0.9))
        for a, b in treads_f2():
            ax.plot([a[0], b[0]], [a[1], b[1]], c="#666", lw=0.6, ls="--")
        ax.add_patch(Rectangle(F2[:2], LAND[2] - F2[0], F2[3] - F2[1], fill=False, lw=0.7, ls="--", ec="#666"))
        # garis jalan + panah
        ax.plot([0.6, 0.6, 1.05], [11.85, 14.1, 14.1], c="#c0392b", lw=0.9)
        ax.plot([1.05, 2.95], [14.1, 14.1], c="#c0392b", lw=0.9, ls="--")
        ax.add_patch(FancyArrowPatch((2.6, 14.1), (3.0, 14.1), arrowstyle="-|>", mutation_scale=9, color="#c0392b"))
        ax.text(0.6, 11.25, "NAIK", ha="center", fontsize=7, color="#c0392b", weight="bold")
        ax.text(1.6, 12.97, "WC", ha="center", va="center", fontsize=8, weight="bold")
        ax.text(1.6, 12.72, "1,4 x 1,8 m", ha="center", va="center", fontsize=5.5, color="#555")
        ax.add_patch(Rectangle((4.05, 11.75), 1.4, 1.8, fc="#dfeef5", ec="none", zorder=0.5))
        ax.text(4.5, 12.97, "WC", ha="center", va="center", fontsize=8, weight="bold")
        ax.text(4.5, 12.72, "1,4 x 1,8 m", ha="center", va="center", fontsize=5.5, color="#555")
        ax.add_patch(Rectangle((4.55, 13.15), 0.4, 0.4, fc="white", ec="k", lw=0.6))
        ax.add_patch(Rectangle((4.05, 14.15), 1.4, 0.4, fc="#e8dccb", ec="k", lw=0.6))
        ax.text(4.75, 13.9, "rak", ha="center", va="center", fontsize=6, color="#555")
        ax.add_patch(Rectangle((5.0, 12.35), 0.45, 0.45, fc="white", ec="k", lw=0.6))
        # dapur Toko 2: meja dapur 0,6 m sepanjang dinding belakang + mesin cuci
        ax.add_patch(Rectangle((6.3, 13.95), 1.55, 0.6, fc="#ece6da", ec="k", lw=0.7))
        ax.add_patch(Rectangle((7.1, 14.05), 0.5, 0.38, fc="white", ec="k", lw=0.6))      # bak cuci
        for cx in (6.55, 6.85):
            ax.add_patch(plt.Circle((cx, 14.25), 0.1, fill=False, lw=0.6))                  # kompor
        ax.add_patch(Rectangle((5.65, 13.95), 0.6, 0.6, fc="white", ec="k", lw=0.7))        # mesin cuci
        ax.add_patch(plt.Circle((5.95, 14.25), 0.2, fill=False, lw=0.6))
        ax.text(7.05, 13.75, "meja dapur", ha="center", fontsize=6, color="#555")
        ax.text(5.95, 13.75, "m. cuci", ha="center", fontsize=6, color="#555")
        # kloset + wastafel
        ax.add_patch(Rectangle((1.65, 13.15), 0.4, 0.4, fc="white", ec="k", lw=0.6))
        ax.add_patch(Rectangle((2.1, 12.35), 0.45, 0.45, fc="white", ec="k", lw=0.6))
        for name, sub, (x, y) in ROOMS:
            ax.text(x, y, name, ha="center", va="center", fontsize=9, weight="bold")
            ax.text(x, y - 0.4, sub, ha="center", va="center", fontsize=7, color="#555")
        # ukuran gudang
        ax.text(3.3, 12.88, "1,3 x 1,9 m", ha="center", va="center", fontsize=5.5, color="#555")
        ax.text(3.3, 12.68, "+ kolong tangga", ha="center", va="center", fontsize=5.5, color="#555")
        # ukuran tangga: rantai ukuran di atas dinding belakang + panjang tanjakan 1
        y = 15.0
        for x0, x1, lab in [(0.15, 1.05, "0,9"), (1.05, 3.05, "2,0"), (3.05, 3.95, "0,9")]:
            ax.plot([x0, x1], [y, y], c="#1f6fb2", lw=0.6)
            for xx in (x0, x1):
                ax.plot([xx, xx], [y - 0.08, y + 0.08], c="#1f6fb2", lw=0.6)
            ax.text((x0 + x1) / 2, y + 0.12, lab, ha="center", va="bottom", fontsize=5.5, color="#1f6fb2")
        ax.text(2.05, y + 0.38, "tangga L, lebar 90 cm", ha="center", fontsize=5.5, color="#1f6fb2")
        ax.plot([-0.25, -0.25], [11.75, 13.65], c="#1f6fb2", lw=0.6)
        for yy in (11.75, 13.65):
            ax.plot([-0.33, -0.17], [yy, yy], c="#1f6fb2", lw=0.6)
        ax.text(-0.36, 12.7, "1,9", rotation=90, ha="center", va="center", fontsize=5.5, color="#1f6fb2")
        title = "DENAH LANTAI DASAR"
    else:
        ax.add_patch(Rectangle((0, 2.7), 8, 12, fc="#c9c9c9", ec="k", lw=1.5))
        ax.add_patch(Rectangle((0.08, 2.78), 7.84, 11.84, fill=False, ec="#555", lw=0.6, ls="--"))
        ax.text(4.0, 7.0, "DAK BETON\n(atap datar, dipakai Toko 1)", ha="center", va="center", fontsize=9, weight="bold")
        # rumah tangga
        ax.add_patch(Rectangle((0, 11.6), 4.1, 3.1, fc="#f7f7f4", ec="none"))
        for w in cut((0, 11.6, 4.1, 11.75), [(2.8, 11.6, 3.6, 11.75)]) + [(0, 11.6, 0.15, 14.7), (3.95, 11.6, 4.1, 14.7), (0, 14.55, 4.1, 14.7)]:
            ax.add_patch(Rectangle(w[:2], w[2] - w[0], w[3] - w[1], fc="#222", ec="none"))
        ax.add_patch(Arc((2.8, 11.6), 1.6, 1.6, theta1=270, theta2=360, lw=0.8))
        ax.plot([2.8, 2.8], [11.6, 10.8], c="k", lw=0.8)
        for a, b in treads_f1() + WINDER_LINES + treads_f2():
            ax.plot([a[0], b[0]], [a[1], b[1]], c="k", lw=0.6)
        ax.add_patch(Rectangle(F1[:2], F2[2] - F1[0], F2[3] - F1[1], fill=False, lw=0.6))
        ax.add_patch(Rectangle(F1[:2], F1[2] - F1[0], F1[3] - F1[1], fill=False, lw=0.6))
        ax.plot([1.05, 3.05], [13.6, 13.6], c="k", lw=1.2)   # railing
        ax.plot([1.05, 1.05], [11.75, 13.6], c="k", lw=1.2)
        ax.add_patch(Rectangle(LAND[:2], 0.9, 0.9, fc="#e6e6e0", ec="k", lw=0.6))
        ax.text(3.5, 14.1, "bordes", ha="center", va="center", fontsize=6)
        ax.text(2.45, 12.5, "RUMAH TANGGA\n4 x 3 m", ha="center", va="center", fontsize=8, weight="bold")
        ax.plot([0.6, 0.6, 1.05], [11.85, 14.1, 14.1], c="#c0392b", lw=0.9)
        ax.add_patch(FancyArrowPatch((1.05, 14.1), (3.05, 14.1), arrowstyle="-|>", mutation_scale=9, color="#c0392b"))
        ax.text(3.2, 10.6, "pintu ke dak", fontsize=6.5)
        title = "DENAH DAK"
    # dimensi
    for x0, x1, lab in [(0, 4, "4,00"), (4, 8, "4,00")]:
        ax.annotate("", (x0, -0.6), (x1, -0.6), arrowprops=dict(arrowstyle="<->", lw=0.6))
        ax.text((x0 + x1) / 2, -0.95, lab, ha="center", fontsize=7)
    for y0, y1, lab in [(0, 2.7, "2,70"), (2.7, 8.7, "6,00"), (8.7, 11.7, "3,00"), (11.7, 14.7, "3,00")]:
        ax.annotate("", (-0.6, y0), (-0.6, y1), arrowprops=dict(arrowstyle="<->", lw=0.6))
        ax.text(-0.85, (y0 + y1) / 2, lab, rotation=90, ha="center", va="center", fontsize=7)
    ax.text(4, 15.75, title, ha="center", fontsize=12, weight="bold")
    ax.text(8.6, 0.5, "JALAN", rotation=90, fontsize=7, color="#555")
    ax.set_xlim(-1.2, 9.0); ax.set_ylim(-1.3, 16.2)


def draw_section(ax):
    """Potongan tangga tanjakan 2, dilihat dari depan ke belakang (x = timur)."""
    ax.set_aspect("equal"); ax.axis("off")
    ax.add_patch(Rectangle((-0.15, -0.15), 4.25, 0.15, fc="#888"))
    ax.add_patch(Rectangle((-0.15, 0), 0.3, H, fc="#222")); ax.add_patch(Rectangle((3.95, 0), 0.1, H, fc="#222"))
    ax.add_patch(Rectangle((0.15, H), 3.95, 0.15, fc="#888"))          # pelat dak + bordes
    ax.add_patch(Rectangle((1.7, 0), 0.1, 2.25, fc="#444"))             # dinding WC
    # anak tangga: kipas + tanjakan 2 (tanjakan 1 menjauh dari penonton)
    pts = [(0.15, 0)]
    h = 7 * RISE
    ax.add_patch(Rectangle((0.15, 0), 0.9, h + 3 * RISE, fc="#e8e2d6", ec="k", lw=0.5))
    ax.text(0.6, 0.9, "tanjakan 1\n+ kipas", ha="center", fontsize=6)
    h += 3 * RISE
    x = 1.05; g = 0.25; poly = [(1.05, h - 0.35)]
    for i in range(8):
        poly += [(x, h), (x, h + RISE)]
        h += RISE; x += g
        poly[-1] = (x - g, h); poly.append((x, h))
    poly += [(3.05, H), (3.05, H - 0.35), (1.05, 10 * RISE - 0.35)]
    ax.add_patch(Polygon(poly, closed=True, fc="#e8e2d6", ec="k", lw=0.6))
    # tinggi bebas WC
    for xx in (1.8, 3.05):
        under = 10 * RISE - 0.35 + (xx - 1.05) / 0.25 * RISE if xx < 3.05 else H
        ax.annotate("", (xx + 0.08, 0), (xx + 0.08, under), arrowprops=dict(arrowstyle="<->", lw=0.6, color="#1f6fb2"))
        ax.text(xx + 0.13, under / 2, f"{under:.2f}", fontsize=6.5, color="#1f6fb2", rotation=90, va="center")
    ax.text(2.8, 0.6, "GUDANG", ha="center", fontsize=9, weight="bold")
    ax.text(2.0, H + 0.45, f"POTONGAN TANGGA (tinggi {H:.2f} m, {N_RISERS} tanjakan @ {RISE*100:.1f} cm)",
            ha="center", fontsize=9, weight="bold")
    ax.set_xlim(-0.5, 4.6); ax.set_ylim(-0.5, H + 0.8)


def notes(ax):
    ax.axis("off")
    txt = ("CATATAN\n"
           "• Tangga L di ruang ke-3 (Belakang 2) Toko 1, pojok kiri belakang.\n"
           "  Tanjakan 1 naik ke belakang (7 anak tangga, lebar 90 cm),\n"
           "  belok 3 anak tangga kipas, tanjakan 2 ke kanan (8 anak tangga)\n"
           "  sampai bordes di atas gudang. Naik dari ruang tengah lewat bukaan.\n"
           f"• Optrede ±{RISE*100:.1f} cm, antrede 25-27 cm.\n"
           "• WC Toko 1: 1,4 x 1,8 m mepet tangga, pintu langsung dari\n"
           "  Belakang 1 (perlu exhaust/roster). Kolong tangga + sisa ruang = gudang.\n"
           "• WC Toko 2: 1,4 x 1,8 m, pintu langsung dari Belakang 1 (sama\n  seperti Toko 1); sisa ruang jadi rak +\n"
           "  dapur kecil (meja 1,55 m, kompor, bak cuci) + mesin cuci.\n"
           "• Atap seluruhnya dak beton datar; rumah tangga di atas tangga\n"
           "  dengan pintu ke dak. Dak dipakai Toko 1.\n"
           "• Ukuran ruang = ukuran as dinding sesuai sketsa.\n"
           "• Konsep, bukan gambar kerja: struktur dak, tangga dan\n"
           "  kemiringan dak (talang) perlu dihitung tukang/ahli.")
    ax.text(0, 1, txt, va="top", fontsize=8, family="DejaVu Sans")


fig = plt.figure(figsize=(16.54, 11.69))   # A3 landscape
gs = fig.add_gridspec(2, 3, width_ratios=[1.25, 1.25, 1], height_ratios=[1, 0.62])
a1 = fig.add_subplot(gs[:, 0]); draw_plan(a1, "G")
a2 = fig.add_subplot(gs[:, 1]); draw_plan(a2, "R")
a3 = fig.add_subplot(gs[0, 2]); draw_section(a3)
a4 = fig.add_subplot(gs[1, 2]); notes(a4)
fig.subplots_adjust(left=0.01, right=0.99, top=0.94, bottom=0.02, wspace=0.02)
fig.suptitle("1 BANGUNAN 2 TOKO  -  TANGGA L + 2 WC  -  ATAP DAK BETON", fontsize=15, weight="bold")
fig.savefig(OUT / "denah-tangga-L.pdf"); fig.savefig(OUT / "denah-tangga-L.png", dpi=150)

f2, ax = plt.subplots(figsize=(7, 11)); draw_plan(ax, "G")
f2.savefig(OUT / "denah-lantai-dasar.png", dpi=170, bbox_inches="tight")

# DXF skala 1:1 meter
doc = ezdxf.new("R2018"); msp = doc.modelspace()
for name in ("A-WALL", "A-DOOR", "A-GLAZ", "A-FLOR-STRS", "A-FURN", "A-ANNO-TEXT"):
    doc.layers.add(name)
for (x0, y0, x1, y1) in walls():
    msp.add_lwpolyline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], close=True, dxfattribs={"layer": "A-WALL"})
for d in DOORS:
    h, r, a0, a1 = d[:4]
    msp.add_arc(h, r, a0, a1, dxfattribs={"layer": "A-DOOR"})
for (x0, y0, x1, y1) in WINDOWS:
    msp.add_lwpolyline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], close=True, dxfattribs={"layer": "A-GLAZ"})
for a, b in treads_f1() + WINDER_LINES + treads_f2():
    msp.add_line(a, b, dxfattribs={"layer": "A-FLOR-STRS"})
msp.add_lwpolyline([(0.15, 11.75), (1.05, 11.75), (1.05, 13.65), (3.95, 13.65), (3.95, 14.55), (0.15, 14.55)], close=True,
                   dxfattribs={"layer": "A-FLOR-STRS"})
for name, sub, (x, y) in ROOMS:
    msp.add_text(name, height=0.2, dxfattribs={"layer": "A-ANNO-TEXT"}).set_placement((x, y), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
for r in [(6.3, 13.95, 7.85, 14.55), (5.65, 13.95, 6.25, 14.55)]:
    msp.add_lwpolyline([(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])], close=True, dxfattribs={"layer": "A-FURN"})
msp.add_text("WC 1,4 x 1,8 m", height=0.1, dxfattribs={"layer": "A-ANNO-TEXT"}).set_placement((4.5, 12.85), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
for txt, pt in [("GUDANG 1,3 x 1,9 m + kolong tangga", (3.3, 12.9)), ("TANGGA L lebar 0,9: 0,9 + 2,0 + bordes 0,9; tanjakan 1 = 1,9", (2.05, 15.0))]:
    msp.add_text(txt, height=0.1, dxfattribs={"layer": "A-ANNO-TEXT"}).set_placement(pt, align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
msp.add_text("WC 1,4 x 1,8 m", height=0.1, dxfattribs={"layer": "A-ANNO-TEXT"}).set_placement((1.45, 12.85), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
doc.saveas(OUT / "denah-lantai-dasar_1to1_meter.dxf")
print("ok", sorted(p.name for p in OUT.iterdir()))
