#!/usr/bin/env python3
"""
Hitster DIY – Schritt 2: songs.json -> druckfertiges PDF
=======================================================

Erzeugt ein PDF mit Druckbögen (Vorderseite = QR-Code, Rückseite = Interpret /
Jahr / Titel). Seite 1 = Bogen 1 vorne, Seite 2 = Bogen 1 hinten, usw.
Rückseiten sind gespiegelt (Wenden über die lange Kante), jede Karte hat 3 mm
Beschnitt, außen sitzen Schnittmarken.

QR-Codes (Option --qr):
  erzeugen (Standard)  Jeder QR-Code wird direkt aus dem Spotify-Link der Excel
                       erzeugt – keine PNG-Dateien nötig. Die Codes sind
                       STATISCH: sie enthalten den Link selbst
                       (https://open.spotify.com/track/<ID>), keine
                       Weiterleitung über einen fremden Dienst, laufen also
                       nie ab. Inhaltlich identisch mit z. B. Jotform-„static“.
  auto                 PNG aus qr-codes/ verwenden, wenn vorhanden, sonst erzeugen.
  png                  Nur PNGs aus qr-codes/ (alter Ablauf), Songs ohne PNG
                       werden übersprungen und in ausgabe/pruefung/fehlende_qr.txt gelistet.

PNG-Namensregel (nur für auto/png):
    Interpret_Titel_Jahr.png                 NOTHINGMORE_GoToWar_2017.png
    Interpret1_Interpret2_Titel_Jahr.png     NOTHINGMORE_DavidDraiman_ANGELSONG_2024.png

Selbsttest: Ist opencv installiert (pip install opencv-contrib-python-headless), wird
jeder erzeugte QR-Code nach dem Erzeugen wieder eingelesen und mit dem
Spotify-Link verglichen.

Stile der Songseite: jeder Stil steht für ein Excel-Blatt (KATEGORIE_STIL):
    Rock & Techno -> bubbles,  Guilty & Random -> verlauf,  Kurios -> leder,
    andere/neue Blätter -> bubbles.  Mit --stil lassen sich alle Karten auf
    einen Stil zwingen. Der Verlauf ist pro Karte verschieden (Richtung/Form),
    eine Karte sieht bei jedem Nachdruck aber gleich aus.

Ausgabe (nichts wird überschrieben, bei gleichem Namen _v2, _v3 …):
    ausgabe/druck/     2026-11-29_Druck_alle_444-Karten_23-Boegen_A3.pdf (+ _Inhalt.csv)
    ausgabe/test/      2026-11-29_Testbogen_20-Karten_1-Bogen_A3.pdf (+ _Inhalt.csv)
    ausgabe/vorschau/  2026-11-29_Stile-Vorschau.pdf
    ausgabe/pruefung/  fehlende_qr.txt (und pruefliste.csv aus Schritt 1)
    ausgabe/qr-bilder/ einzelne QR-PNGs (nur mit --qr-bilder)

Installation (einmalig):   pip install -r requirements.txt
Aufruf im Projektordner:
    python scripts/generate_print_sheets.py --test             # 1 Testbogen, alle Blätter gemischt
    python scripts/generate_print_sheets.py                    # alle Songs
    python scripts/generate_print_sheets.py --merken           # alle Songs + als gedruckt merken
    python scripts/generate_print_sheets.py --nur-neue --merken
    python scripts/generate_print_sheets.py --kategorie Kurios
    python scripts/generate_print_sheets.py --qr-bilder        # QR zusätzlich als PNGs
    python scripts/generate_print_sheets.py --vorschau         # Farb-/Stil-Übersicht

Optionen:
  --stil       verlauf | leder | bubbles  alle Karten in diesem Stil (Standard: nach Blatt)
  --sheet      A4 | A3 | SRA3                       (Standard: A3)
  --qr         erzeugen | auto | png                (Standard: erzeugen)
  --qr-ordner  Ordner mit den QR-PNGs               (Standard: qr-codes)
  --qr-bilder  [ORDNER]  QR-Codes zusätzlich als PNG (Standard: ausgabe/qr-bilder)
  --out        eigener Dateiname statt automatischer Benennung
  --merken     schreibt die gedruckten No in gedruckt.json
  --nur-neue   lässt alle No aus gedruckt.json weg
"""

from __future__ import annotations

import argparse
import difflib
import hashlib
import csv
import datetime as dt
import json
import math
import os
import random
import re
import sys
import tempfile
import unicodedata
from pathlib import Path

from reportlab.graphics.barcode import qrencoder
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
# Fehlerkorrektur Q = bis ~25 % des Codes dürfen beschädigt/spiegelnd sein.
QR_LEVEL = qrencoder.QRErrorCorrectLevel.Q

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


def card_random(song, salt=""):
    """Zufall, der pro Karte immer gleich ausfällt (Nachdruck sieht identisch aus)."""
    seed = int(hashlib.md5(f"{song['qrCodeId']}{salt}".encode()).hexdigest(), 16)
    return random.Random(seed)


def bg_gradient(c, x, y, card, hx, song):
    """Farbverlauf mit pro Karte unterschiedlicher Richtung, Stärke und Form."""
    b = BLEED
    rnd = card_random(song, "verlauf")
    light = mix(hx, 1, rnd.uniform(0.18, 0.34))
    dark = mix(hx, 0, rnd.uniform(0.35, 0.55))
    mid_pos = rnd.uniform(0.35, 0.6)
    cx, cy = x + card / 2, y + card / 2
    half = card / 2 + b

    if rnd.random() < 0.3:
        # runder Verlauf: heller Kern irgendwo auf der Karte, nach außen dunkler
        lx = x + rnd.uniform(0.15, 0.85) * card
        ly = y + rnd.uniform(0.15, 0.85) * card
        radius = rnd.uniform(1.1, 1.6) * card
        c.radialGradient(lx * mm, ly * mm, radius * mm, (light, HexColor(hx), dark),
                         positions=(0, mid_pos * 0.8, 1), extend=True)
    else:
        # gerader Verlauf in zufälliger Richtung
        angle = rnd.uniform(0, 2 * math.pi)
        dx, dy = math.cos(angle) * half * 1.42, math.sin(angle) * half * 1.42
        c.linearGradient((cx - dx) * mm, (cy - dy) * mm, (cx + dx) * mm, (cy + dy) * mm,
                         (light, HexColor(hx), dark), positions=(0, mid_pos, 1), extend=True)
        lx, ly = cx - math.cos(angle) * card * 0.3, cy - math.sin(angle) * card * 0.3

    # weicher Lichtschein auf der hellen Seite
    c.saveState()
    c.setFillColor(white)
    alpha = rnd.uniform(0.03, 0.06)
    for r in (30, 22, 14):
        c.setFillAlpha(alpha)
        c.circle(lx * mm, ly * mm, r * mm * rnd.uniform(0.85, 1.15), stroke=0, fill=1)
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

# Jeder Stil steht für ein Excel-Blatt. Neue Blätter ohne Eintrag bekommen STANDARD_STIL.
KATEGORIE_STIL = {
    "Rock & Techno": "bubbles",
    "Guilty & Random": "verlauf",
    "Kurios": "leder",
}
STANDARD_STIL = "bubbles"


def style_for(song, forced=None) -> str:
    return forced or KATEGORIE_STIL.get(song.get("category", ""), STANDARD_STIL)


# --------------------------------------------------------------------------
# Ausgabe-Ordner und Dateinamen
# --------------------------------------------------------------------------

AUSGABE = Path("ausgabe")
ORDNER = {
    "druck": AUSGABE / "druck",          # PDFs für die Druckerei + Inhaltsliste
    "test": AUSGABE / "test",            # Testbögen
    "vorschau": AUSGABE / "vorschau",    # Farb-/Stil-Übersicht
    "pruefung": AUSGABE / "pruefung",    # pruefliste.csv, fehlende_qr.txt
    "qr": AUSGABE / "qr-bilder",         # optionale QR-PNGs
}


def slug(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-")


def free_path(folder: Path, stem: str, suffix=".pdf") -> Path:
    """Nie etwas überschreiben: bei gleichem Namen _v2, _v3 … anhängen."""
    folder.mkdir(parents=True, exist_ok=True)
    path, n = folder / f"{stem}{suffix}", 2
    while path.exists():
        path, n = folder / f"{stem}_v{n}{suffix}", n + 1
    return path


# --------------------------------------------------------------------------
# QR-Codes erzeugen (statisch, direkt aus dem Spotify-Link)
# --------------------------------------------------------------------------

def qr_text(song) -> str:
    """Inhalt des QR-Codes: der normale Spotify-Track-Link."""
    track_id = song["spotifyTrackUri"].split(":")[-1]
    return f"https://open.spotify.com/track/{track_id}"


def qr_matrix(text: str) -> list[list[bool]]:
    code = qrencoder.QRCode(None, QR_LEVEL)
    code.addData(text)
    code.make()
    n = code.getModuleCount()
    return [[bool(code.isDark(r, col)) for col in range(n)] for r in range(n)]


def draw_qr_vector(c, x, y, size, matrix):
    """QR als Vektorgrafik zeichnen (gestochen scharf in jeder Druckauflösung)."""
    n = len(matrix)
    m = size / n
    c.saveState()
    c.setFillColor(black)
    for r, row in enumerate(matrix):
        col = 0
        while col < n:  # zusammenhängende dunkle Module als ein Rechteck
            if row[col]:
                start = col
                while col < n and row[col]:
                    col += 1
                c.rect((x + start * m) * mm, (y + size - (r + 1) * m) * mm,
                       (col - start) * m * mm, m * mm, stroke=0, fill=1)
            else:
                col += 1
    c.restoreState()


def qr_image(matrix, px_per_module=12, border=4):
    """QR als PIL-Bild (für Selbsttest und --qr-bilder)."""
    from PIL import Image
    n = len(matrix)
    size = (n + 2 * border) * px_per_module
    img = Image.new("L", (size, size), 255)
    px = img.load()
    for r, row in enumerate(matrix):
        for col, dark in enumerate(row):
            if dark:
                x0, y0 = (col + border) * px_per_module, (r + border) * px_per_module
                for yy in range(y0, y0 + px_per_module):
                    for xx in range(x0, x0 + px_per_module):
                        px[xx, yy] = 0
    return img


def self_test(songs):
    """Jeden erzeugten QR wieder einlesen und mit dem Link vergleichen."""
    # Gelesen wird mit dem WeChat-Leser aus opencv-contrib (ZXing-basiert, so
    # zuverlässig wie Handy-Scanner). Der einfache cv2.QRCodeDetector findet bei
    # manchen fehlerfreien Codes die Ecken nicht und würde Fehlalarme melden.
    try:
        import cv2
        import numpy as np
        reader = cv2.wechat_qrcode_WeChatQRCode()
    except (ImportError, AttributeError):
        return None
    bad = []
    for s in songs:
        text = qr_text(s)
        img = np.array(qr_image(qr_matrix(text), px_per_module=6))
        decoded = reader.detectAndDecode(img)[0]
        if text not in decoded:
            bad.append((s, " | ".join(decoded)))
    return bad


# --------------------------------------------------------------------------
# QR-Code-PNGs finden (nur für --qr auto / png)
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
    else:  # aus dem Spotify-Link erzeugen (weißer Rand drumherum = Ruhezone)
        inner = size * 0.9
        draw_qr_vector(c, qx + (size - inner) / 2, qy + (size - inner) / 2, inner,
                       qr_matrix(qr_text(song)))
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
    """Übersicht: alle Farben in allen Stilen, dazu Beispiele für den Farbverlauf."""
    gap, top_pad = 6, 22
    cols = len(STYLES)
    w = MIN_MARGIN * 2 + 40 + cols * (card + gap)
    h = MIN_MARGIN * 2 + top_pad + len(PALETTE) * (card + gap)
    c = canvas.Canvas(str(path), pagesize=(w * mm, h * mm))
    c.setFont(fonts[1], 14)
    c.drawString(MIN_MARGIN * mm, (h - MIN_MARGIN - 8) * mm, "Farbpalette (5 Jahre) × Stile")
    owner = {s: k for k, s in KATEGORIE_STIL.items()}
    for j, style in enumerate(STYLES):
        c.setFont(fonts[1], 12)
        c.setFillColor(black)
        c.drawCentredString((MIN_MARGIN + 40 + j * (card + gap) + card / 2) * mm,
                            (h - MIN_MARGIN - 17) * mm,
                            f"{style} ({owner.get(style, 'Standard')})")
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
    c.showPage()

    # Seite 2: 12 Karten im Verlauf-Stil – jede verläuft anders
    h = MIN_MARGIN * 2 + top_pad + 4 * (card + gap)
    c.setPageSize((w * mm, h * mm))
    c.setFont(fonts[1], 14)
    c.setFillColor(black)
    c.drawString(MIN_MARGIN * mm, (h - MIN_MARGIN - 8) * mm,
                 "Verlauf: jede Karte bekommt eine eigene Richtung/Form")
    for k in range(12):
        col, row = k % 3, k // 3
        x = MIN_MARGIN + 40 + col * (card + gap)
        y = h - MIN_MARGIN - top_pad - (row + 1) * (card + gap) + gap
        song = {"qrCodeId": str(1001 + k), "artist": "Beispiel", "title": f"Karte {k + 1}",
                "year": 1990 + 3 * k}
        c.saveState()
        p = c.beginPath()
        p.rect(x * mm, y * mm, card * mm, card * mm)
        c.clipPath(p, stroke=0, fill=0)
        draw_back(c, x, y, card, song, fonts, "verlauf")
        c.restoreState()
    c.save()
    print(f"Vorschau -> {path}")


def test_selection(songs, per_sheet):
    """Testbogen: Karten aus allen Excel-Blättern, gleichmäßig verteilt."""
    groups = {}
    for s in songs:
        groups.setdefault(s.get("category", ""), []).append(s)
    picked, i = [], 0
    while len(picked) < per_sheet and any(i < len(g) for g in groups.values()):
        for g in groups.values():
            if i < len(g) and len(picked) < per_sheet:
                picked.append(g[i])
        i += 1
    order = {cat: n for n, cat in enumerate(groups)}
    return sorted(picked, key=lambda s: order[s.get("category", "")])


# --------------------------------------------------------------------------
# Hauptprogramm
# --------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description="Hitster-Druckbögen erzeugen")
    ap.add_argument("--songs", default="src/data/songs.json")
    ap.add_argument("--qr", choices=["erzeugen", "auto", "png"], default=None,
                    help="Herkunft der QR-Codes (Standard: erzeugen)")
    ap.add_argument("--qr-ordner", default="qr-codes")
    ap.add_argument("--qr-bilder", nargs="?", const=str(ORDNER["qr"]), metavar="ORDNER",
                    help="QR-Codes zusätzlich als PNG speichern (Standard: ausgabe/qr-bilder)")
    ap.add_argument("--out", help="eigener Dateiname (sonst automatisch in ausgabe/)")
    ap.add_argument("--stil", choices=STYLES.keys(), default=None,
                    help="alle Karten in diesem Stil (Standard: Stil nach Excel-Blatt)")
    ap.add_argument("--sheet", choices=SHEETS.keys(), default="A3")
    ap.add_argument("--card", type=float, default=65.0, help="Kartengröße in mm")
    ap.add_argument("--gutter", type=float, default=2 * BLEED)
    ap.add_argument("--kategorie", action="append", help="nur dieses Excel-Blatt")
    ap.add_argument("--fehlende-qr", choices=["ueberspringen", "erzeugen"],
                    help=argparse.SUPPRESS)  # alte Option, entspricht --qr png/auto
    ap.add_argument("--nur-neue", action="store_true",
                    help="No aus gedruckt.json weglassen")
    ap.add_argument("--merken", action="store_true",
                    help="gedruckte No in gedruckt.json eintragen")
    ap.add_argument("--protokoll", default="gedruckt.json")
    ap.add_argument("--test", action="store_true",
                    help="1 Testbogen mit Karten aus allen Excel-Blättern")
    ap.add_argument("--vorschau", action="store_true", help="Farb-/Stil-Übersicht erzeugen")
    args = ap.parse_args()

    mode = args.qr or {"ueberspringen": "png", "erzeugen": "auto"}.get(args.fehlende_qr,
                                                                     "erzeugen")
    today = dt.date.today().isoformat()

    fonts = register_fonts()
    if args.vorschau:
        render_preview(free_path(ORDNER["vorschau"], f"{today}_Stile-Vorschau"), fonts)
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

    sheet_w, sheet_h = SHEETS[args.sheet]
    card, gutter = args.card, args.gutter
    cols, rows, x0, y0 = compute_grid(sheet_w, sheet_h, card, gutter)
    per_sheet = cols * rows
    if args.test:
        songs = test_selection(songs, per_sheet)

    index, invalid, dupes = ({}, [], []) if mode == "erzeugen" else \
        build_qr_index(Path(args.qr_ordner))
    if not index and mode == "png":
        sys.exit(f"Keine PNGs in '{args.qr_ordner}' gefunden. Ordner prüfen oder "
                 f"--qr erzeugen verwenden.")

    cards, missing, used = [], [], set()
    for s in songs:
        png = find_qr(s, index) if index else None
        if png:
            used.add(png)
            cards.append((s, png))
        elif mode == "png":
            missing.append(s)
        else:
            cards.append((s, None))
            if mode == "auto":
                missing.append(s)

    chunks = [cards[i:i + per_sheet] for i in range(0, len(cards), per_sheet)]
    if not chunks:
        sys.exit("Keine Karten zum Drucken.")
    n_cards = sum(len(ch) for ch in chunks)

    # Dateiname, z. B. ausgabe/druck/2026-11-29_Druck_alle_444-Karten_23-Boegen_A3.pdf
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
    else:
        if args.test:
            folder, what = ORDNER["test"], "Testbogen"
        else:
            parts = (["neue"] if args.nur_neue else []) + \
                    [slug(k) for k in (args.kategorie or [])]
            scope = "_".join(parts) or "alle"
            folder, what = ORDNER["druck"], f"Druck_{scope}"
        boegen = f"{len(chunks)}-Bogen" if len(chunks) == 1 else f"{len(chunks)}-Boegen"
        stem = f"{today}_{what}_{n_cards}-Karten_{boegen}_{args.sheet}"
        if args.stil:
            stem += f"_nur-{args.stil}"
        out = free_path(folder, stem)

    c = canvas.Canvas(str(out), pagesize=(sheet_w * mm, sheet_h * mm))
    c.setTitle("Hitster DIY – Druckbögen")
    content = []
    for n, chunk in enumerate(chunks, start=1):
        for k, (song, png) in enumerate(chunk):
            col, row = k % cols, k // cols
            draw_front(c, x0 + col * (card + gutter), y0 + (rows - 1 - row) * (card + gutter),
                       card, song, fonts, png)
        draw_crop_marks(c, cols, rows, x0, y0, card, gutter)
        draw_label(c, f"{out.name} – Bogen {n}/{len(chunks)} – VORDERSEITE (QR)", fonts)
        c.showPage()
        for k, (song, _) in enumerate(chunk):
            col, row = k % cols, k // cols
            mcol = cols - 1 - col  # gespiegelt für Wenden über die lange Kante
            style = style_for(song, args.stil)
            draw_back(c, x0 + mcol * (card + gutter), y0 + (rows - 1 - row) * (card + gutter),
                      card, song, fonts, style)
            content.append([n, f"Reihe {row + 1}, Spalte {col + 1}", song["qrCodeId"],
                            song["artist"], song["title"], song["year"],
                            song.get("category", ""), style])
        draw_crop_marks(c, cols, rows, x0, y0, card, gutter)
        draw_label(c, f"{out.name} – Bogen {n}/{len(chunks)} – RÜCKSEITE (Songs)", fonts)
        c.showPage()
    c.save()

    # Inhaltsliste neben dem PDF: welche Karte liegt auf welchem Bogen
    content_path = out.with_name(out.stem + "_Inhalt.csv")
    with open(content_path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Bogen", "Position (QR-Seite)", "No", "Interpret", "Titel", "Jahr",
                    "Blatt", "Stil"])
        w.writerows(content)

    printed_cards = [cd for ch in chunks for cd in ch]
    generated = [s for s, png in printed_cards if png is None]
    styles_used = {}
    for row in content:
        styles_used[row[7]] = styles_used.get(row[7], 0) + 1
    print(f"{out}\n  {len(chunks)} Bögen {args.sheet} à {per_sheet} Karten, {n_cards} Karten")
    print("  Stile: " + ", ".join(f"{s} {n}" for s, n in styles_used.items()))
    print(f"  QR: {len(generated)} erzeugt, {len(printed_cards) - len(generated)} aus PNG")
    print(f"  Inhaltsliste: {content_path}")

    if generated:
        bad = self_test(generated)
        if bad is None:
            print("QR-Selbsttest übersprungen (optional einschalten mit: "
                  "python -m pip install opencv-contrib-python-headless).")
        elif bad:
            print(f"\nACHTUNG – {len(bad)} QR-Codes ließen sich nicht korrekt lesen:")
            for s, got in bad:
                print(f"   No {s['qrCodeId']} {s['artist']} – {s['title']}: gelesen '{got}'")
        else:
            print(f"QR-Selbsttest: alle {len(generated)} erzeugten Codes gelesen "
                  f"und mit dem Spotify-Link verglichen – ok.")

    if args.qr_bilder:
        out_dir = Path(args.qr_bilder)
        out_dir.mkdir(parents=True, exist_ok=True)
        for s, _ in printed_cards:
            qr_image(qr_matrix(qr_text(s))).save(out_dir / expected_name(s))
        print(f"{len(printed_cards)} QR-PNGs -> {out_dir}/")

    if invalid:
        print(f"\n{len(invalid)} PNGs mit ungültigem Namen (erwartet Interpret_Titel_Jahr.png):")
        for name in invalid:
            print("  ", name)
    if dupes:
        print(f"\n{len(dupes)} PNGs doppelt (ignoriert):")
        for d in dupes:
            print("  ", d)
    if missing:
        what = "QR aus Spotify-Link erzeugt" if mode == "auto" else "übersprungen"
        ORDNER["pruefung"].mkdir(parents=True, exist_ok=True)
        miss_path = ORDNER["pruefung"] / "fehlende_qr.txt"
        with open(miss_path, "w", encoding="utf-8") as f:
            for s in missing:
                hint = closest_png(s, index)
                f.write(f"No {s['qrCodeId']}\t{s['artist']} – {s['title']} ({s['year']})"
                        f"\terwartet: {expected_name(s)}"
                        + (f"\tähnlich: {hint}" if hint else "") + "\n")
        print(f"\n{len(missing)} Songs ohne QR-PNG ({what}) – Liste in {miss_path}")
    unused = sorted(set(index.values()) - used)
    if unused:
        print(f"\n{len(unused)} PNGs ohne passenden Song:")
        for p in unused:
            print("  ", p.name)
    if args.merken and not args.test:
        printed |= {song["qrCodeId"] for song, _ in printed_cards}
        proto.write_text(json.dumps(sorted(printed, key=lambda q: (len(q), q)), indent=1),
                         encoding="utf-8")
        print(f"\n{len(printed)} No in {proto} gemerkt.")
    elif args.merken:
        print("\nHinweis: --merken wirkt nicht zusammen mit --test.")


if __name__ == "__main__":
    main()