"""Sonora — lámina de identidad visual (Surco Cartográfico).
Uso: python -I identity.py <carpeta_fuentes> <salida.png>
Se dibuja a 2x y se reduce (antialias).
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageFont

FD, OUT = sys.argv[1].rstrip("/\\") + "/", sys.argv[2]
W, H, S = 2000, 2800, 2

INK = (15, 14, 19)
PANEL = (21, 20, 26)
GRAPH = (30, 28, 36)
BONE = (237, 230, 216)
VERM = (255, 90, 54)
OCHRE = (217, 164, 65)
SLATE = (91, 107, 127)


def s(v):
    return int(round(v * S))


def F(name, size):
    return ImageFont.truetype(FD + name, s(size))


def A(c, a):
    return (*c, a)


SERIF = "InstrumentSerif-Regular.ttf"
SERIF_I = "InstrumentSerif-Italic.ttf"
SANS = "InstrumentSans-Regular.ttf"
SANS_B = "InstrumentSans-Bold.ttf"
MONO = "GeistMono-Regular.ttf"

img = Image.new("RGB", (s(W), s(H)), INK)
d = ImageDraw.Draw(img, "RGBA")


def text(x, y, t, font, fill, anchor="la"):
    d.text((s(x), s(y)), t, font=font, fill=fill, anchor=anchor)


def rrect(box, r, fill=None, outline=None, width=1, dr=None):
    (dr or d).rounded_rectangle([s(box[0]), s(box[1]), s(box[2]), s(box[3])], radius=s(r), fill=fill, outline=outline, width=s(width) if outline else 0)


def circle(cx, cy, r, fill=None, outline=None, width=1, dr=None):
    (dr or d).ellipse([s(cx - r), s(cy - r), s(cx + r), s(cy + r)], fill=fill, outline=outline, width=s(width) if outline else 0)


def line(pts, fill, width=1, dr=None):
    (dr or d).line([(s(x), s(y)) for x, y in pts], fill=fill, width=max(1, s(width)))


def mask_rrect(size, r, top_only=False):
    m = Image.new("L", size, 0)
    md = ImageDraw.Draw(m)
    md.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=s(r), fill=255)
    if top_only:
        md.rectangle([0, size[1] - s(r) - 1, size[0], size[1]], fill=255)
    return m


# ───────────────────────── Cabecera ─────────────────────────
def logo(cx, cy, R):
    for r, w in ((R, 3.2), (R * 0.74, 2.2), (R * 0.48, 2.2)):
        circle(cx, cy, r, outline=A(BONE, 255), width=w)
    # la muesca: una cuña que abre el disco hacia la derecha
    d.pieslice([s(cx - R - 4), s(cy - R - 4), s(cx + R + 4), s(cy + R + 4)], -24, 24, fill=INK)
    circle(cx, cy, R * 0.17, fill=VERM)


logo(172, 192, 54)
text(256, 196, "sonora", F(SERIF, 118), BONE, "lm")
text(1880, 172, "SISTEMA VISUAL", F(MONO, 19), A(BONE, 200), "rm")
text(1880, 208, "lámina I · diciembre 2026", F(MONO, 19), A(BONE, 110), "rm")
line([(120, 292), (1880, 292)], A(BONE, 55), 1)

# ───────────────────── Campo de surcos ─────────────────────
PX0, PY0, PX1, PY1 = 120, 350, 1320, 2150
pw, ph = PX1 - PX0, PY1 - PY0
layer = Image.new("RGB", (s(pw), s(ph)), PANEL)
ld = ImageDraw.Draw(layer, "RGBA")
cx, cy = pw * 0.5, ph * 0.52
for i in range(1, 186):
    r0 = 14 + i * 5.2
    major = i % 6 == 0
    pts = []
    n = 900
    for k in range(n + 1):
        th = 2 * math.pi * k / n
        wob = 1.1 * math.sin(7 * th + i * 0.37) * math.sin(i * 0.11) + 0.6 * math.sin(3 * th - i * 0.21)
        r = r0 + wob
        pts.append((s(cx + r * math.cos(th)), s(cy + r * math.sin(th))))
    alpha = 92 if major else int(16 + 14 * (0.5 + 0.5 * math.sin(i * 0.5)))
    ld.line(pts, fill=A(BONE, alpha), width=s(1.6) if major else s(0.8))
img.paste(layer, (s(PX0), s(PY0)), mask_rrect(layer.size, 36))

# ───────────────────────── Tarjetas ─────────────────────────
PAD, GUT = 48, 32
COLW = (pw - 2 * PAD - 2 * GUT) / 3
COLS = [[560, 420, 660], [380, 700, 560], [640, 460, 540]]
FEATURED = (1, 1)
motifs = [
    ("rings", SLATE, BONE), ("sun", INK, VERM), ("strata", OCHRE, INK),
    ("dots", GRAPH, OCHRE), ("rings", VERM, INK), ("arc", BONE, SLATE),
    ("sun", SLATE, OCHRE), ("strata", INK, BONE), ("dots", VERM, BONE),
]
avatar_cols = [OCHRE, SLATE, VERM, BONE, OCHRE, SLATE, VERM, OCHRE, SLATE]


def motif(kind, c1, c2, w, h, seed):
    im = Image.new("RGB", (s(w), s(h)), c1)
    md = ImageDraw.Draw(im, "RGBA")
    if kind == "rings":
        ox, oy = w * 0.18, h * 0.92
        for j in range(1, 40):
            r = j * 13
            md.ellipse([s(ox - r), s(oy - r), s(ox + r), s(oy + r)], outline=A(c2, 150 if j % 4 == 0 else 60), width=s(1.6 if j % 4 == 0 else 0.9))
    elif kind == "sun":
        R = w * 0.42
        ox, oy = w * 0.5, h * 0.98
        md.ellipse([s(ox - R), s(oy - R), s(ox + R), s(oy + R)], fill=c2)
        for j in range(1, 9):
            y = h * 0.98 - R - j * 14
            if y > 18:
                md.line([(s(w * 0.12), s(y)), (s(w * 0.88), s(y))], fill=A(c2, max(30, 140 - j * 14)), width=s(1))
    elif kind == "strata":
        y, step, j = 14.0, 3.0, 0
        while y < h - 6:
            md.line([(s(18), s(y)), (s(w - 18), s(y))], fill=A(c2, 170 if j % 5 == 0 else 70), width=s(1.4 if j % 5 == 0 else 0.8))
            y += step
            step *= 1.085
            j += 1
    elif kind == "dots":
        rnd = random.Random(seed)
        g = 22
        for gx in range(int(w // g) + 1):
            for gy in range(int(h // g) + 1):
                x, y = gx * g + 11, gy * g + 11
                v = 0.5 + 0.5 * math.sin(gx * 0.55 + seed) * math.cos(gy * 0.35)
                r = 1.2 + 5.2 * v * (0.85 + 0.15 * rnd.random())
                md.ellipse([s(x - r), s(y - r), s(x + r), s(y + r)], fill=A(c2, 210))
    elif kind == "arc":
        for j in range(1, 16):
            r = j * 22
            md.arc([s(w - r), s(-r), s(w + r), s(r)], 90, 180, fill=A(c2, 170 if j % 3 == 0 else 80), width=s(1.6 if j % 3 == 0 else 1))
    return im


def numbered(x, y, n):
    circle(x, y, 15, fill=A(INK, 235), outline=A(BONE, 230), width=1.4)
    text(x, y + 1, f"{n:02d}", F(MONO, 13), BONE, "mm")


card_index = 0
for ci, col in enumerate(COLS):
    x = PX0 + PAD + ci * (COLW + GUT)
    y = PY0 + PAD
    for ri, h in enumerate(col):
        w = COLW
        feat = (ci, ri) == FEATURED
        kind, c1, c2 = motifs[card_index]
        ih = round(h * (0.55 if feat else 0.6))
        rrect((x, y, x + w, y + h), 26, fill=GRAPH)
        im = motif(kind, c1, c2, w, ih, card_index * 7 + 3)
        img.paste(im, (s(x), s(y)), mask_rrect(im.size, 26, top_only=True))
        if c1 == INK:  # el borde de la imagen oscura no se pierde
            d.line([(s(x + 1), s(y + ih)), (s(x + w - 1), s(y + ih))], fill=A(BONE, 30), width=s(1))
        # reproducir
        bx, by = x + w - 46, y + ih - 46
        on_verm = c1 == VERM or (kind == "sun" and c2 == VERM)
        circle(bx, by, 25, fill=A(INK, 245) if on_verm else A(VERM, 250))
        tri = [(bx - 7, by - 10), (bx - 7, by + 10), (bx + 11, by)]
        d.polygon([(s(a), s(b)) for a, b in tri], fill=VERM if on_verm else INK)
        # texto: canción y artista
        ty = y + ih + 30
        rrect((x + 24, ty, x + 24 + w * 0.62, ty + 15), 7, fill=A(BONE, 235))
        rrect((x + 24, ty + 29, x + 24 + w * 0.38, ty + 39), 5, fill=A(BONE, 95))
        rem = h - ih
        dato_y = None
        if rem >= 250:
            dato_y = ty + 66
            rrect((x + 20, dato_y, x + w - 20, dato_y + 74), 12, fill=A(BONE, 9))
            d.rectangle([s(x + 20), s(dato_y + 12), s(x + 23), s(dato_y + 62)], fill=VERM)
            rrect((x + 38, dato_y + 22, x + w - 46, dato_y + 31), 4, fill=A(BONE, 70))
            rrect((x + 38, dato_y + 43, x + w * 0.62, dato_y + 52), 4, fill=A(BONE, 70))
        # pie: autor y acciones
        fy = y + h - 34
        circle(x + 37, fy, 13, fill=avatar_cols[card_index])
        rrect((x + 60, fy - 5, x + 60 + 86, fy + 5), 5, fill=A(BONE, 100))
        hx = x + w - 30
        for k in range(2):
            circle(hx - k * 30, fy, 8, outline=A(BONE, 120), width=1.4)
        if feat:
            numbered(x + 34, y + 34, 1)
            numbered(bx - 50, by, 2)
            numbered(x + 24 + w * 0.62 + 30, ty + 8, 3)
            if dato_y:
                numbered(x + w * 0.62 + 44, dato_y + 47, 4)
            numbered(x + 60 + 86 + 30, fy, 5)
        y += h + GUT
        card_index += 1

# ─────────────────────── Panel derecho ───────────────────────
RX = 1380
lab = F(MONO, 18)
text(RX, 352, "fig. 1 — paleta", lab, A(BONE, 150))
swatches = [
    ("Tinta", INK, "#0F0E13 · fondo"),
    ("Grafito", GRAPH, "#1E1C24 · superficies"),
    ("Hueso", BONE, "#EDE6D8 · texto y líneas"),
    ("Bermellón", VERM, "#FF5A36 · lo que suena"),
    ("Ocre", OCHRE, "#D9A441 · acento cálido"),
    ("Pizarra", SLATE, "#5B6B7F · acento frío"),
]
y = 398
for name, col, info in swatches:
    rrect((RX, y, RX + 86, y + 86), 16, fill=col, outline=A(BONE, 60) if col in (INK, GRAPH) else None, width=1.2)
    text(RX + 112, y + 30, name, F(SANS, 30), BONE, "lm")
    text(RX + 112, y + 64, info, F(MONO, 16), A(BONE, 130), "lm")
    y += 110

text(RX, 1078, "fig. 2 — tipografía", lab, A(BONE, 150))
text(RX - 4, 1100, "Aa", F(SERIF_I, 196), BONE, "la")
text(RX + 268, 1150, "Ag", F(SANS_B, 92), A(BONE, 230), "la")
text(RX + 272, 1272, "0:30", F(MONO, 40), VERM, "la")
specs = [("Instrument Serif", SERIF, 34, "titulares"), ("Instrument Sans", SANS, 28, "interfaz"), ("Geist Mono", MONO, 23, "datos y cotas")]
y = 1370
for name, font, size, role in specs:
    text(RX, y, name, F(font, size), BONE, "ls")
    text(1880, y, role, F(MONO, 15), A(BONE, 120), "rs")
    line([(RX, y + 14), (1880, y + 14)], A(BONE, 26), 1)
    y += 58

text(RX, 1574, "fig. 3 — anatomía de una tarjeta", lab, A(BONE, 150))
parts = ["portada o foto", "reproducir", "canción y artista", "el dato", "quién la comparte"]
y = 1640
for i, p in enumerate(parts, 1):
    numbered(RX + 15, y, i)
    text(RX + 46, y + 1, p, F(SANS, 26), BONE, "lm")
    y += 56
text(RX, 1960, "columnas de alto libre", F(MONO, 15), A(BONE, 120), "la")
text(RX, 1988, "retícula de 3 · separación 32", F(MONO, 15), A(BONE, 120), "la")
text(RX, 2016, "esquinas 26 · margen 24", F(MONO, 15), A(BONE, 120), "la")
# muestra del logotipo en pequeño, anclando el panel
logo(1880 - 40, 2112 - 4, 34)

# ─────────────────────── Onda de 30 s ───────────────────────
text(120, 2218, "fig. 4 — treinta segundos", lab, A(BONE, 150))
BY0, BY1 = 2262, 2462
mid = (BY0 + BY1) / 2
N, STEP = 220, 8
rnd = random.Random(30)
play = 0.37
for k in range(N):
    t = k / (N - 1)
    env = (math.sin(math.pi * t) ** 0.55) * (0.72 + 0.28 * math.sin(t * 9.3))
    a = env * (0.45 + 0.55 * abs(math.sin(k * 0.29) * math.cos(k * 0.071))) * (0.82 + 0.18 * rnd.random())
    a = max(0.04, a)
    hh = a * (BY1 - BY0) / 2
    x = 120 + k * STEP + 2
    col = A(BONE, 232) if t <= play else A(BONE, 58)
    rrect((x - 2, mid - hh, x + 2, mid + hh), 2, fill=col)
px = 120 + play * (N - 1) * STEP + 2
line([(px, BY0 - 6), (px, BY1 + 6)], VERM, 2.4)
circle(px, BY0 - 12, 8, fill=VERM)
for sec in range(31):
    x = 120 + sec / 30 * ((N - 1) * STEP) + 2
    major = sec % 5 == 0
    line([(x, 2492), (x, 2492 + (16 if major else 8))], A(BONE, 150 if major else 70), 1.2)
mono_t = F(MONO, 17)
text(122, 2538, "0:00", mono_t, A(BONE, 150), "la")
text(120 + 0.5 * (N - 1) * STEP + 2, 2538, "0:15", mono_t, A(BONE, 150), "ma")
text(120 + (N - 1) * STEP + 4, 2538, "0:30", mono_t, A(BONE, 150), "ra")
text(px, 2538, "0:11", mono_t, VERM, "ma")

# ────────────────────────── Pie ──────────────────────────
line([(120, 2636), (1880, 2636)], A(BONE, 55), 1)
text(120, 2690, "SONORA · SURCO CARTOGRÁFICO", F(MONO, 17), A(BONE, 140), "lm")
text(1880, 2690, "LÁMINA I · ESCUCHAR ES MIRAR CON CUIDADO", F(MONO, 17), A(BONE, 140), "rm")

img.resize((W, H), Image.LANCZOS).save(OUT, optimize=True)
print("ok", OUT)
