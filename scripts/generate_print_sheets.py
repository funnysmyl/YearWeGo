#!/usr/bin/env python3
"""
Hitster DIY – Schritt 2: songs.json + QR-PNGs -> druckfertiges PDF
=================================================================

Erzeugt ein PDF mit Druckbögen (Vorderseite = QR-Code, Rückseite = Interpret /
Jahr / Titel). Seite 1 = Bogen 1 vorne, Seite 2 = Bogen 1 hinten, usw.
Rückseiten sind gespiegelt (Wenden über die lange Kante), jede Karte hat 3 mm
Beschnitt, außen sitzen Schnittmarken.

QR-Codes: PNG-Dateien im Ordner qr-codes/, STRENG benannt als
    Interpret_Titel_Jahr.png                 NOTHINGMORE_GoToWar_2017.png
    Interpret1_Interpret2_Titel_Jahr.png     NOTHINGMORE_DavidDraiman_ANGELSONG_2024.png
Letzter Teil = Jahr, vorletzter = Titel, alles davor = Interpreten in der
Reihenfolge wie in der Excel (dort durch Komma getrennt). Groß-/Klein-
schreibung, Leer-/Sonderzeichen und Akzente werden ignoriert; beim Titel darf
der Zusatz "(feat. …)" fehlen. Es gibt KEINE unscharfe Zuordnung: passt ein
Name nicht exakt, steht der Song mit dem erwarteten Dateinamen in
fehlende_qr.txt.

Installation (einmalig):   pip install reportlab
Aufruf im Projektordner:
    python scripts/generate_print_sheets.py                    # alle Songs
    python scripts/generate_print_sheets.py --test             # 1 Testbogen
    python scripts/generate_print_sheets.py --stil leder       # Look wählen
    python scripts/generate_print_sheets.py --kategorie Kurios
    python scripts/generate_print_sheets.py --nur-neue --merken
    python scripts/generate_print_sheets.py --vorschau         # Farb-/Stil-Übersicht

Optionen:
  --stil       verlauf | leder | bubbles           (Standard: verlauf)
  --sheet      A4 | A3 | SRA3                       (Standard: A3)
  --qr-ordner  Ordner mit den QR-PNGs               (Standard: qr-codes)
  --fehlende-qr erzeugen   Songs ohne PNG bekommen einen QR-Code mit dem
                           Spotify-Link (sonst werden sie übersprungen)
  --merken     schreibt die gedruckten No in gedruckt.json
  --nur-neue   lässt alle No aus gedruckt.json weg
"""

from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import random
import re
import sys
import tempfile
import unicodedata
from pathlib import Path

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import Color, HexColor, black, white
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

# --------------------------------------------------------------------------
# Einstellungen
# --------------------------------------------------------------------------

SHEETS = {"A4": (210, 297), "A3": (297, 420), "SRA3": (320, 450)}

BLEED = 3.0          # mm Beschnitt pro Kartenseite
MIN_MARGIN = 8.0     # mm freier Rand am Bogen
SAFE = 4.0           # mm Sicherheitsabstand für Text innerhalb der Karte
QR_SIZE_RATIO = 0.62 # QR-Kantenlänge relativ zur Karte

# Eine Farbe pro 5 Jahre (Startjahr des Abschnitts -> Farbe).
# Alles dunkle, satte Töne, damit weiße Schrift gut lesbar ist.
PALETTE = [
    (0,    "#4A4744", "Graphit"),        # bis 1934
    (1935, "#6B4A33", "Sepia"),
    (1940, "#4E6650", "Salbei"),
    (1945, "#6E4258", "Mauve"),
    (1950, "#7A6828", "Messing"),
    (1955, "#3D4457", "Schiefer"),
    (1960, "#4E3B6B", "Aubergine"),
    (1965, "#7A3E1D", "Zimt"),
    (1970, "#8C5A1B", "Bernstein"),
    (1975, "#5B6324", "Oliv"),
    (1980, "#16615E", "Petrol"),
    (1985, "#2B4A86", "Kobalt"),
    (1990, "#3A2F6B", "Indigo"),
    (1995, "#7B2350", "Beere"),
    (2000, "#2F5D3A", "Tanne"),
    (2005, "#9A4A23", "Terrakotta"),
    (2010, "#1E4E6E", "Nachtblau"),
    (2015, "#1F6B52", "Smaragd"),
    (2020, "#6E1A2C", "Weinrot"),
    (2025, "#4A3328", "Mokka"),
]

FONT_CANDIDATES = {
    "regular": [
        "C:/Windows/Fonts/arial.ttf",
        "/Library/Fonts/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ],
    "bold": [
        "C:/Windows/Fonts/arialbd.ttf",
        "/Library/Fonts/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ],
}


# --------------------------------------------------------------------------
# Farben
# --------------------------------------------------------------------------

def base_hex(year: int) -> str:
    color = PALETTE[0][1]
    for start, hx, _ in PALETTE:
        if year >= start:
            color = hx
    return color


def hex_rgb(hx: str):
    hx = hx.lstrip("#")
    return tuple(int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(hx: str, other, t: float) -> Color:
    """Farbe mit Weiß (other=1) oder Schwarz (other=0) mischen."""
    r, g, b = hex_rgb(hx)
    return Color(r + (other - r) * t, g + (other - g) * t, b + (other - b) * t)


# --------------------------------------------------------------------------
# Schriften / Text
# --------------------------------------------------------------------------

def register_fonts():
    names = {}
    for style, paths in FONT_CANDIDATES.items():
        for p in paths:
            if os.path.exists(p):
                name = f"Card-{style}"
                pdfmetrics.registerFont(TTFont(name, p))
                names[style] = name
                break
    if len(names) < 2:
        print("Warnung: Keine TTF-Schrift gefunden – nutze Helvetica.", file=sys.stderr)
        return "Helvetica", "Helvetica-Bold"
    return names["regular"], names["bold"]


def fit_text(text, font, max_w, max_lines, start_size, min_size=5.5):
    size = start_size
    while size >= min_size:
        lines = simpleSplit(text, font, size, max_w)
        if len(lines) <= max_lines:
            return lines, size
        size -= 0.5
    return simpleSplit(text, font, min_size, max_w)[:max_lines], min_size


def shadow_text(c, x, y, text, font, size, shadow=True):
    """Weißer Text, optional mit dezentem Schatten (für Leder/Bubbles)."""
    c.setFont(font, size)
    if shadow:
        c.saveState()
        c.setFillColor(black)
        c.setFillAlpha(0.35)
        c.drawCentredString(x + 0.25 * mm, y - 0.25 * mm, text)
        c.restoreState()
    c.setFillColor(white)
    c.drawCentredString(x, y, text)


# --------------------------------------------------------------------------
# Hintergründe der Songseite
# --------------------------------------------------------------------------

def clip_card(c, x, y, card):
    """Zeichenbereich auf Karte + Beschnitt begrenzen."""
    p = c.beginPath()
    p.rect((x - BLEED) * mm, (y - BLEED) * mm, (card + 2 * BLEED) * mm, (card + 2 * BLEED) * mm)
    c.clipPath(p, stroke=0, fill=0)


def bg_flat(c, x, y, card, hx, song):
    c.setFillColor(HexColor(hx))
    c.rect((x - BLEED) * mm, (y - BLEED) * mm, (card + 2 * BLEED) * mm,
           (card + 2 * BLEED) * mm, stroke=0, fill=1)


def bg_gradient(c, x, y, card, hx, song):
    b = BLEED
    c.linearGradient((x - b) * mm, (y + card + b) * mm, (x + card + b) * mm, (y - b) * mm,
                     (mix(hx, 1, 0.28), HexColor(hx), mix(hx, 0, 0.45)),
                     positions=(0, 0.45, 1), extend=True)
    # weicher Lichtschein oben links
    c.saveState()
    c.setFillColor(white)
    for i, (r, a) in enumerate([(30, 0.05), (22, 0.05), (14, 0.05)]):
        c.setFillAlpha(a)
        c.circle((x + card * 0.22) * mm, (y + card * 0.82) * mm, r * mm, stroke=0, fill=1)
    c.restoreState()


_LEATHER_CACHE: dict[str, str] = {}


def leather_texture(hx: str) -> str:
    """Leder-Textur als JPEG erzeugen (einmal pro Farbe, wird zwischengespeichert)."""
    if hx in _LEATHER_CACHE:
        return _LEATHER_CACHE[hx]
    from PIL import Image, ImageChops, ImageFilter, ImageOps

    px = 900
    base = Image.new("RGB", (px, px), tuple(int(v * 255) for v in hex_rgb(hx)))

    # grobe Narbung (Pebbles) + feine Körnung, als Relief geprägt
    coarse = Image.effect_noise((px // 7, px // 7), 70).resize((px, px), Image.BICUBIC)
    fine = Image.effect_noise((px, px), 45).filter(ImageFilter.GaussianBlur(0.8))
    relief = Image.blend(coarse, fine, 0.35).filter(ImageFilter.EMBOSS)
    relief = ImageOps.autocontrast(relief, cutoff=2)
    relief = Image.blend(Image.new("L", (px, px), 128), relief, 0.55)
    out = ImageChops.overlay(base, Image.merge("RGB", (relief,) * 3))

    # unregelmäßige Fleckigkeit wie bei echtem Leder
    blot = Image.effect_noise((12, 12), 60).resize((px, px), Image.BICUBIC)
    blot = Image.blend(Image.new("L", (px, px), 128), blot, 0.35)
    out = ImageChops.overlay(out, Image.merge("RGB", (blot,) * 3))

    # dunklere Ränder (Vignette)
    vign = Image.radial_gradient("L").resize((px, px), Image.BICUBIC)
    vign = vign.point(lambda v: int(min(255, max(0, (v - 90) * 0.9))))
    out = Image.composite(Image.new("RGB", (px, px), (0, 0, 0)), out,
                          vign.point(lambda v: int(v * 0.45)))

    path = os.path.join(tempfile.gettempdir(), f"hitster_leder_{hx.strip('#')}.jpg")
    out.save(path, quality=92)
    _LEATHER_CACHE[hx] = path
    return path


def bg_leather(c, x, y, card, hx, song):
    b = BLEED
    c.drawImage(leather_texture(hx), (x - b) * mm, (y - b) * mm,
                (card + 2 * b) * mm, (card + 2 * b) * mm)
    # Ziernaht
    inset = SAFE - 1.2
    c.saveState()
    c.setLineWidth(0.45 * mm)
    c.setDash(1.6 * mm, 1.0 * mm)
    c.setStrokeColor(black)
    c.setStrokeAlpha(0.45)
    c.roundRect((x + inset + 0.2) * mm, (y + inset - 0.2) * mm, (card - 2 * inset) * mm,
                (card - 2 * inset) * mm, 3 * mm, stroke=1, fill=0)
    c.setStrokeColor(mix(hx, 1, 0.55))
    c.setStrokeAlpha(0.9)
    c.roundRect((x + inset) * mm, (y + inset) * mm, (card - 2 * inset) * mm,
                (card - 2 * inset) * mm, 3 * mm, stroke=1, fill=0)
    c.restoreState()


def bg_bubbles(c, x, y, card, hx, song):
    b = BLEED
    bg_flat(c, x, y, card, hx, song)
    seed = int(hashlib.md5(str(song["qrCodeId"]).encode()).hexdigest(), 16)
    rnd = random.Random(seed)
    c.saveState()
    for _ in range(rnd.randint(9, 13)):
        r = rnd.uniform(4, 17)
        cx = x - b + rnd.uniform(0, card + 2 * b)
        cy = y - b + rnd.uniform(0, card + 2 * b)
        kind = rnd.random()
        if kind < 0.55:          # gefüllte, hellere Blase
            c.setFillColor(mix(hx, 1, rnd.uniform(0.15, 0.35)))
            c.setFillAlpha(rnd.uniform(0.35, 0.6))
            c.circle(cx * mm, cy * mm, r * mm, stroke=0, fill=1)
        elif kind < 0.8:         # dunklere Blase
            c.setFillColor(mix(hx, 0, rnd.uniform(0.2, 0.4)))
            c.setFillAlpha(rnd.uniform(0.35, 0.55))
            c.circle(cx * mm, cy * mm, r * mm, stroke=0, fill=1)
        else:                    # Ring
            c.setStrokeColor(white)
            c.setStrokeAlpha(0.35)
            c.setLineWidth(rnd.uniform(0.5, 1.2) * mm)
            c.circle(cx * mm, cy * mm, r * mm, stroke=1, fill=0)
    # kleine Glanzpunkte
    c.setFillColor(white)
    for _ in range(rnd.randint(4, 7)):
        c.setFillAlpha(rnd.uniform(0.25, 0.5))
        c.circle((x + rnd.uniform(0, card)) * mm, (y + rnd.uniform(0, card)) * mm,
                 rnd.uniform(0.6, 1.6) * mm, stroke=0, fill=1)
    c.restoreState()


STYLES = {"verlauf": bg_gradient, "leder": bg_leather, "bubbles": bg_bubbles}


# --------------------------------------------------------------------------
# QR-Code-PNGs finden
# --------------------------------------------------------------------------

def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.replace("ø", "o").replace("Ø", "O").replace("ß", "ss")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def strip_feat(title: str) -> str:
    return re.sub(r"\s*[\(\[]?(feat\.?|ft\.?|with)\s.*$", "", title, flags=re.I).strip() or title


def split_artists(artist: str) -> list[str]:
    """Mehrere Interpreten stehen in der Excel durch Komma getrennt."""
    return [a.strip() for a in str(artist).split(",") if a.strip()]


def build_qr_index(folder: Path):
    """PNG-Namen streng als Interpret1[_Interpret2…]_Titel_Jahr lesen."""
    index, invalid, dupes = {}, [], []
    if folder.is_dir():
        for p in sorted(folder.glob("*.png")):
            parts = p.stem.split("_")
            if len(parts) < 3 or not re.fullmatch(r"\d{4}", parts[-1]) or not all(parts):
                invalid.append(p.name)
                continue
            key = (tuple(norm(a) for a in parts[:-2]), norm(parts[-2]), parts[-1])
            if key in index:
                dupes.append(f"{p.name} (gleich wie {index[key].name})")
                continue
            index[key] = p
    return index, invalid, dupes


def find_qr(song, index):
    """Exakte Zuordnung: Interpreten in Excel-Reihenfolge, dann Titel, dann Jahr.
    Der Titel darf ohne den Zusatz "(feat. …)" geschrieben sein."""
    artists = tuple(norm(a) for a in split_artists(song["artist"]))
    year = str(song["year"])
    for title in (song["title"], strip_feat(song["title"])):
        key = (artists, norm(title), year)
        if key in index:
            return index[key]
    return None


def expected_name(song) -> str:
    clean = lambda t: re.sub(r"[^0-9A-Za-zÄÖÜäöüß]", "", t)
    return "_".join([clean(a) for a in split_artists(song["artist"])]
                    + [clean(song["title"]), str(song["year"])]) + ".png"


def closest_png(song, index) -> str:
    target = norm(expected_name(song)[:-4])
    names = {"".join(k[0]) + k[1] + k[2]: p.name for k, p in index.items()}
    hit = difflib.get_close_matches(target, list(names), n=1, cutoff=0.75)
    return names[hit[0]] if hit else ""


# --------------------------------------------------------------------------
# Kartenseiten
# --------------------------------------------------------------------------

def draw_front(c, x, y, card, song, fonts, qr_png):
    regular, _ = fonts
    b = BLEED
    c.setFillColor(white)
    c.rect((x - b) * mm, (y - b) * mm, (card + 2 * b) * mm, (card + 2 * b) * mm, stroke=0, fill=1)
    size = card * QR_SIZE_RATIO
    qx, qy = x + (card - size) / 2, y + (card - size) / 2 + 1.5
    if qr_png:
        c.drawImage(ImageReader(str(qr_png)), qx * mm, qy * mm, size * mm, size * mm,
                    preserveAspectRatio=True, anchor="c", mask="auto")
    else:  # aus dem Spotify-Link erzeugen
        track_id = song["spotifyTrackUri"].split(":")[-1]
        widget = qr.QrCodeWidget(f"https://open.spotify.com/track/{track_id}",
                                 barLevel="M", barBorder=0)
        x1, y1, x2, y2 = widget.getBounds()
        s = size * 0.9 * mm
        d = Drawing(s, s, transform=[s / (x2 - x1), 0, 0, s / (y2 - y1), 0, 0])
        d.add(widget)
        renderPDF.draw(d, c, (qx + size * 0.05) * mm, (qy + size * 0.05) * mm)
    c.setFillColor(HexColor("#999999"))
    c.setFont(regular, 5.5)
    c.drawCentredString((x + card / 2) * mm, (y + SAFE - 0.5) * mm, f"#{song['qrCodeId']}")


def draw_back(c, x, y, card, song, fonts, style):
    regular, bold = fonts
    hx = base_hex(int(song["year"]))
    c.saveState()
    clip_card(c, x, y, card)
    STYLES[style](c, x, y, card, hx, song)
    c.restoreState()

    shadow = style in ("leder", "bubbles", "verlauf")
    pad = SAFE + (1.5 if style == "leder" else 0)
    max_w = (card - 2 * pad - 2) * mm
    cx = (x + card / 2) * mm

    lines, size = fit_text(song["artist"], bold, max_w, 2, 10)
    top = (y + card - pad - 2) * mm
    for i, line in enumerate(lines):
        shadow_text(c, cx, top - size * (i + 1) * 1.05, line, bold, size, shadow)

    year_size = 44
    shadow_text(c, cx, (y + card / 2) * mm - year_size * 0.35, str(song["year"]),
                bold, year_size, shadow)

    lines, size = fit_text(song["title"], regular, max_w, 3, 9)
    bottom = (y + pad + 2) * mm
    n = len(lines)
    for i, line in enumerate(lines):
        shadow_text(c, cx, bottom + size * 1.1 * (n - 1 - i), line, regular, size, shadow)


# --------------------------------------------------------------------------
# Bogen-Layout
# --------------------------------------------------------------------------

def compute_grid(sheet_w, sheet_h, card, gutter):
    cols = int((sheet_w - 2 * MIN_MARGIN + gutter) // (card + gutter))
    rows = int((sheet_h - 2 * MIN_MARGIN + gutter) // (card + gutter))
    grid_w = cols * card + (cols - 1) * gutter
    grid_h = rows * card + (rows - 1) * gutter
    return cols, rows, (sheet_w - grid_w) / 2, (sheet_h - grid_h) / 2


def draw_crop_marks(c, cols, rows, x0, y0, card, gutter):
    c.setStrokeColor(black)
    c.setLineWidth(0.25)
    gap = 1.5
    length = max(2.0, min(5.0, x0 - BLEED - gap - 2, y0 - BLEED - gap - 2))
    xs = [x0 + i * (card + gutter) + d for i in range(cols) for d in (0, card)]
    ys = [y0 + j * (card + gutter) + d for j in range(rows) for d in (0, card)]
    top, right = max(ys), max(xs)
    for xv in xs:
        c.line(xv * mm, (y0 - BLEED - gap) * mm, xv * mm, (y0 - BLEED - gap - length) * mm)
        c.line(xv * mm, (top + BLEED + gap) * mm, xv * mm, (top + BLEED + gap + length) * mm)
    for yv in ys:
        c.line((x0 - BLEED - gap) * mm, yv * mm, (x0 - BLEED - gap - length) * mm, yv * mm)
        c.line((right + BLEED + gap) * mm, yv * mm, (right + BLEED + gap + length) * mm, yv * mm)


def draw_label(c, text, fonts):
    c.setFillColor(HexColor("#999999"))
    c.setFont(fonts[0], 6)
    c.drawString(MIN_MARGIN * mm, 3 * mm, text)


def render_preview(path, fonts, card=65):
    """Übersicht: alle Farben in allen Stilen."""
    gap, top_pad = 6, 22
    cols = len(STYLES)
    w = MIN_MARGIN * 2 + 40 + cols * (card + gap)
    h = MIN_MARGIN * 2 + top_pad + len(PALETTE) * (card + gap)
    c = canvas.Canvas(path, pagesize=(w * mm, h * mm))
    c.setFont(fonts[1], 14)
    c.drawString(MIN_MARGIN * mm, (h - MIN_MARGIN - 8) * mm, "Farbpalette (5 Jahre) × Stile")
    for j, style in enumerate(STYLES):
        c.setFont(fonts[1], 12)
        c.setFillColor(black)
        c.drawCentredString((MIN_MARGIN + 40 + j * (card + gap) + card / 2) * mm,
                            (h - MIN_MARGIN - 17) * mm, style)
    for i, (start, hx, name) in enumerate(PALETTE):
        y = h - MIN_MARGIN - top_pad - (i + 1) * (card + gap) + gap
        label = "bis 1934" if start == 0 else f"{start}–{start + 4}"
        c.setFillColor(black)
        c.setFont(fonts[1], 11)
        c.drawString(MIN_MARGIN * mm, (y + card / 2 + 2) * mm, label)
        c.setFont(fonts[0], 9)
        c.drawString(MIN_MARGIN * mm, (y + card / 2 - 4) * mm, f"{name} {hx}")
        year = 1932 if start == 0 else start + 2
        song = {"qrCodeId": str(i * 7 + 3), "artist": "Falling In Reverse",
                "title": "Watch The World Burn", "year": year}
        for j, style in enumerate(STYLES):
            x = MIN_MARGIN + 40 + j * (card + gap)
            c.saveState()
            p = c.beginPath()
            p.rect(x * mm, y * mm, card * mm, card * mm)
            c.clipPath(p, stroke=0, fill=0)
            draw_back(c, x, y, card, song, fonts, style)
            c.restoreState()
    c.save()
    print(f"Vorschau -> {path}")


# --------------------------------------------------------------------------
# Hauptprogramm
# --------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description="Hitster-Druckbögen erzeugen")
    ap.add_argument("--songs", default="src/data/songs.json")
    ap.add_argument("--qr-ordner", default="qr-codes")
    ap.add_argument("--out", default="hitster_druckboegen.pdf")
    ap.add_argument("--stil", choices=STYLES.keys(), default="verlauf")
    ap.add_argument("--sheet", choices=SHEETS.keys(), default="A3")
    ap.add_argument("--card", type=float, default=65.0, help="Kartengröße in mm")
    ap.add_argument("--gutter", type=float, default=2 * BLEED)
    ap.add_argument("--kategorie", action="append", help="nur dieses Excel-Blatt")
    ap.add_argument("--fehlende-qr", choices=["ueberspringen", "erzeugen"],
                    default="ueberspringen")
    ap.add_argument("--nur-neue", action="store_true",
                    help="No aus gedruckt.json weglassen")
    ap.add_argument("--merken", action="store_true",
                    help="gedruckte No in gedruckt.json eintragen")
    ap.add_argument("--protokoll", default="gedruckt.json")
    ap.add_argument("--test", action="store_true", help="nur den ersten Bogen")
    ap.add_argument("--vorschau", action="store_true", help="Farb-/Stil-Übersicht erzeugen")
    args = ap.parse_args()

    fonts = register_fonts()
    if args.vorschau:
        render_preview("vorschau_stile.pdf", fonts)
        return

    songs = json.loads(Path(args.songs).read_text(encoding="utf-8-sig"))
    if args.kategorie:
        songs = [s for s in songs if s.get("category") in args.kategorie]
    printed = set()
    proto = Path(args.protokoll)
    if proto.exists():
        printed = set(json.loads(proto.read_text(encoding="utf-8")))
    if args.nur_neue:
        songs = [s for s in songs if s["qrCodeId"] not in printed]

    index, invalid, dupes = build_qr_index(Path(args.qr_ordner))
    if not index and args.fehlende_qr == "ueberspringen":
        sys.exit(f"Keine PNGs in '{args.qr_ordner}' gefunden. Ordner prüfen oder "
                 f"--fehlende-qr erzeugen verwenden.")

    cards, missing, used = [], [], set()
    for s in songs:
        png = find_qr(s, index)
        if png:
            used.add(png)
            cards.append((s, png))
        elif args.fehlende_qr == "erzeugen":
            cards.append((s, None))
            missing.append(s)
        else:
            missing.append(s)

    sheet_w, sheet_h = SHEETS[args.sheet]
    card, gutter = args.card, args.gutter
    cols, rows, x0, y0 = compute_grid(sheet_w, sheet_h, card, gutter)
    per_sheet = cols * rows
    chunks = [cards[i:i + per_sheet] for i in range(0, len(cards), per_sheet)]
    if args.test:
        chunks = chunks[:1]
    if not chunks:
        sys.exit("Keine Karten zum Drucken.")

    c = canvas.Canvas(args.out, pagesize=(sheet_w * mm, sheet_h * mm))
    c.setTitle("Hitster DIY – Druckbögen")
    for n, chunk in enumerate(chunks, start=1):
        for k, (song, png) in enumerate(chunk):
            col, row = k % cols, k // cols
            draw_front(c, x0 + col * (card + gutter), y0 + (rows - 1 - row) * (card + gutter),
                       card, song, fonts, png)
        draw_crop_marks(c, cols, rows, x0, y0, card, gutter)
        draw_label(c, f"Bogen {n}/{len(chunks)} – VORDERSEITE (QR)", fonts)
        c.showPage()
        for k, (song, _) in enumerate(chunk):
            col, row = k % cols, k // cols
            mcol = cols - 1 - col  # gespiegelt für Wenden über die lange Kante
            draw_back(c, x0 + mcol * (card + gutter), y0 + (rows - 1 - row) * (card + gutter),
                      card, song, fonts, args.stil)
        draw_crop_marks(c, cols, rows, x0, y0, card, gutter)
        draw_label(c, f"Bogen {n}/{len(chunks)} – RÜCKSEITE (Songs, Stil: {args.stil})", fonts)
        c.showPage()
    c.save()

    n_cards = sum(len(ch) for ch in chunks)
    print(f"{args.out}: {len(chunks)} Bögen {args.sheet} à {per_sheet} Karten, "
          f"{n_cards} Karten, Stil '{args.stil}'.")
    if invalid:
        print(f"\n{len(invalid)} PNGs mit ungültigem Namen (erwartet Interpret_Titel_Jahr.png):")
        for name in invalid:
            print("  ", name)
    if dupes:
        print(f"\n{len(dupes)} PNGs doppelt (ignoriert):")
        for d in dupes:
            print("  ", d)
    if missing:
        what = "mit QR aus Spotify-Link erzeugt" if args.fehlende_qr == "erzeugen" else "übersprungen"
        with open("fehlende_qr.txt", "w", encoding="utf-8") as f:
            for s in missing:
                hint = closest_png(s, index)
                f.write(f"No {s['qrCodeId']}\t{s['artist']} – {s['title']} ({s['year']})"
                        f"\terwartet: {expected_name(s)}"
                        + (f"\tähnlich: {hint}" if hint else "") + "\n")
        print(f"\n{len(missing)} Songs ohne QR-PNG ({what}) – Liste in fehlende_qr.txt")
    unused = sorted(set(index.values()) - used)
    if unused:
        print(f"\n{len(unused)} PNGs ohne passenden Song:")
        for p in unused:
            print("  ", p.name)
    if args.merken and not args.test:
        printed |= {song["qrCodeId"] for ch in chunks for song, _ in ch}
        proto.write_text(json.dumps(sorted(printed, key=lambda q: (len(q), q)), indent=1),
                         encoding="utf-8")
        print(f"\n{len(printed)} No in {proto} gemerkt.")


if __name__ == "__main__":
    main()
