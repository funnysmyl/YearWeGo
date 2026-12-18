#!/usr/bin/env python3
"""
Hitster DIY – Schritt 2: songs.json + versions.json -> druckfertiges PDF
========================================================================

Erzeugt ein PDF mit Druckbögen (Vorderseite = QR-Code, Rückseite = Interpret /
Jahr / Titel). Seite 1 = Bogen 1 vorne, Seite 2 = Bogen 1 hinten, usw.
Rückseiten sind gespiegelt (Wenden über die lange Kante), jede Karte hat 3 mm
Beschnitt, außen sitzen Schnittmarken.

Hitster-Versionen: Jede Karte ist ein Eintrag aus "editions" in songs.json,
z. B. RT-7. Eine Version wird immer vollständig gedruckt, auch Songs, die in
anderen Versionen ebenfalls vorkommen. Kürzel und Nummer stehen klein unten
auf der QR-Seite. Ohne --version werden alle aktiven Versionen aus
versions.json gedruckt.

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

Muster der Songseite: kommt aus versions.json ("style" = Spalte „Muster“ im
    Blatt „Versionen“): bubbles, verlauf, leder, tapete, polaroid, konfetti,
    vinyl, kassette, streifen, neon oder sonne. Unbekannte oder leere Muster
    werden mit Hinweis als bubbles gedruckt. Mit --stil lassen sich alle
    Karten auf ein Muster zwingen. Alle Muster außer Leder sind pro Karte
    verschieden (berechnet aus z. B. "RT-7"), eine Karte sieht bei jedem
    Nachdruck aber gleich aus.
    tapete = 70er-Tapete: versetzte runde Ornamente (Ringe, Blüten oder
    Bögen) Ton in Ton mit warmem Akzent; Ornament, Raster und Drehung
    wechseln pro Karte.
    polaroid = gedrehte, halbtransparente Fotorahmen mit Klebestreifen.
    konfetti = Punkte, Papierstreifen, Kringel und Sternchen.
    vinyl    = Schallplatte mit Rillen und Etikett in einer Ecke.
    kassette = angedeutete Musikkassette mit Etikettstreifen und Spulen.
    streifen = diagonale Retro-Streifen in 3–4 Tönen.
    neon     = 80er-Synthwave: Sonne am Horizont, Neon-Gitter.
    sonne    = Sunburst-Strahlen von einem Punkt aus.
    Die Vorschau (--vorschau) zeigt alle Muster nebeneinander, darüber steht,
    welche aktiven Versionen sie nutzen, sonst „unbenutzt“.

Ausgabe (nichts wird überschrieben, bei gleichem Namen _v2, _v3 …):
    ausgabe/druck/     2026-12-14_Druck_alle_500-Karten_25-Boegen_A3.pdf (+ _Inhalt.csv)
                       2026-12-14_Druck_BO_120-Karten_6-Boegen_A3.pdf
                       2026-12-14_Druck_neue_RT_20-Karten_1-Bogen_A3.pdf
    ausgabe/test/      2026-12-14_Testbogen_20-Karten_1-Bogen_A3.pdf (+ _Inhalt.csv)
    ausgabe/vorschau/  2026-12-14_Stile-Vorschau.pdf (1 Seite: alle Farben × alle Muster)
    ausgabe/pruefung/  fehlende_qr.txt (und pruefliste.csv aus Schritt 1)
    ausgabe/qr-bilder/ einzelne QR-PNGs (nur mit --qr-bilder)

Installation (einmalig):   pip install -r requirements.txt
Aufruf im Projektordner:
    python scripts/generate_print_sheets.py --test             # 1 Testbogen, alle Versionen gemischt
    python scripts/generate_print_sheets.py                    # alle aktiven Versionen
    python scripts/generate_print_sheets.py --version BO       # nur Version BO, vollständig
    python scripts/generate_print_sheets.py --version BO --merken
    python scripts/generate_print_sheets.py --version RT --nur-neue --merken
    python scripts/generate_print_sheets.py --version RT --version GR
    python scripts/generate_print_sheets.py --qr-bilder        # QR zusätzlich als PNGs
    python scripts/generate_print_sheets.py --vorschau         # Farb-/Stil-Übersicht

Optionen:
  --version    KÜRZEL  nur diese Version(en), mehrfach möglich (Standard: alle aktiven)
  --stil       MUSTER  alle Karten in diesem Muster, z. B. tapete oder vinyl
                                          (Standard: Muster aus versions.json)
  --sheet      A4 | A3 | SRA3                       (Standard: A3)
  --qr         erzeugen | auto | png                (Standard: erzeugen)
  --qr-ordner  Ordner mit den QR-PNGs               (Standard: qr-codes)
  --qr-bilder  [ORDNER]  QR-Codes zusätzlich als PNG (Standard: ausgabe/qr-bilder)
  --out        eigener Dateiname statt automatischer Benennung
  --merken     schreibt die gedruckten Karten (z. B. "RT-7") in gedruckt.json
  --nur-neue   lässt alle Karten aus gedruckt.json weg (pro Version)
  --songs      songs.json     (Standard: src/data/songs.json)
  --versionen  versions.json  (Standard: src/data/versions.json)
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

# Songtitel unten auf der Songseite.
TITLE_SIZE = 11.5        # pt Startgröße (wird bei langen Titeln verkleinert)
TITLE_MIN_SIZE = 7.0     # pt kleinste Größe für sehr lange Titel
TITLE_MAX_LINES = 3
TITLE_BOTTOM = 5.0       # mm Abstand der untersten Titelzeile über dem Sicherheitsrand

# Eine Farbe pro 5 Jahre (Startjahr des Abschnitts -> Farbe).
# Alles dunkle, satte Töne, damit weiße Schrift gut lesbar ist.
PALETTE = [
    (0,    "#4A4744", "Graphit"),        # bis 1934
    (1935, "#4A3328", "Mokka"),
    (1940, "#4E6650", "Salbei"),
    (1945, "#6E4258", "Mauve"),
    (1950, "#7A6828", "Messing"),
    (1955, "#3D4457", "Schiefer"),
    (1960, "#4E3B6B", "Aubergine"),
    (1965, "#7A3E1D", "Zimt"),
    (1970, "#8C5A1B", "Bernstein"),
    (1975, "#5E2F5A", "Pflaume"),
    (1980, "#16615E", "Petrol"),
    (1985, "#2B4A86", "Kobalt"),
    (1990, "#3A2F6B", "Indigo"),
    (1995, "#8A2B3B", "Karmin"),
    (2000, "#2F5D3A", "Tanne"),
    (2005, "#9A4A23", "Terrakotta"),
    (2010, "#1E4E6E", "Nachtblau"),
    (2015, "#1F6B52", "Smaragd"),
    (2020, "#6E1A2C", "Weinrot"),
    (2025, "#3E5C7E", "Taubenblau"),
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


def blend(hx: str, other_hx: str, t: float) -> Color:
    """Farbe mit einer zweiten Farbe mischen (t = Anteil der zweiten Farbe)."""
    r, g, b = hex_rgb(hx)
    r2, g2, b2 = hex_rgb(other_hx)
    return Color(r + (r2 - r) * t, g + (g2 - g) * t, b + (b2 - b) * t)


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
    seed = int(hashlib.md5(f"{song['cardId']}{salt}".encode()).hexdigest(), 16)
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
    seed = int(hashlib.md5(str(song["cardId"]).encode()).hexdigest(), 16)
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


# Warmer Akzent der Tapete (Senf/Orange der 70er), wird nur beigemischt,
# damit die Jahresfarbe der Grundton bleibt.
TAPETE_AKZENT = "#E0A040"


def bg_tapete(c, x, y, card, hx, song):
    """70er-Tapete: versetzte runde Ornamente, Ton in Ton mit warmem Akzent."""
    b = BLEED
    rnd = card_random(song, "tapete")
    bg_flat(c, x, y, card, hx, song)

    # Farbtöne: alle aus der Jahresfarbe abgeleitet
    tones = [mix(hx, 1, 0.22), blend(hx, TAPETE_AKZENT, 0.45), mix(hx, 0, 0.35),
             blend(hx, TAPETE_AKZENT, 0.25)]
    rnd.shuffle(tones)
    motif = rnd.choice(["ringe", "blueten", "boegen"])
    step = card / rnd.choice([2.2, 2.6, 3.0, 3.4])     # Rasterabstand in mm
    radius = step * rnd.uniform(0.40, 0.48)
    angle = rnd.choice([0, 0, 15, 30, 45])             # Drehung des ganzen Musters
    ox, oy = rnd.uniform(0, step), rnd.uniform(0, step)

    c.saveState()
    cx, cy = x + card / 2, y + card / 2
    c.translate(cx * mm, cy * mm)
    c.rotate(angle)
    reach = (card / 2 + b) * 1.45 + step              # deckt die Karte auch gedreht ab
    # Bögen liegen als Schuppen übereinander (halber Reihenabstand, von oben
    # nach unten gezeichnet), Ringe und Blüten im versetzten Wabenraster.
    row_step = step / 2 if motif == "boegen" else step * 0.87
    if motif == "boegen":
        radius = step / 2
    rows = int(2 * reach / row_step) + 2
    cols = int(2 * reach / step) + 2
    for j in range(rows):
        py = reach - oy - j * row_step
        shift = step / 2 if j % 2 else 0
        for i in range(cols):
            px = -reach + ox + shift + i * step
            _tapete_ornament(c, px, py, radius, motif, tones, j + i, HexColor(hx))
    c.restoreState()

    # leichte Abdunklung, damit das Muster ruhig bleibt und weiße Schrift lesbar ist
    c.saveState()
    c.setFillColor(black)
    c.setFillAlpha(0.22)
    c.rect((x - b) * mm, (y - b) * mm, (card + 2 * b) * mm, (card + 2 * b) * mm,
           stroke=0, fill=1)
    c.restoreState()


def _tapete_ornament(c, px, py, radius, motif, tones, k, ground):
    """Ein Ornament der Tapete um den Punkt (px, py) in mm."""
    c.saveState()
    c.setFillAlpha(0.5)
    c.setStrokeAlpha(0.5)
    if motif == "ringe":
        # konzentrische Kreise in wechselnden Tönen
        for n, f in enumerate((1.0, 0.72, 0.46, 0.2)):
            c.setFillColor(tones[(k + n) % len(tones)])
            c.circle(px * mm, py * mm, radius * f * mm, stroke=0, fill=1)
    elif motif == "blueten":
        # Blüte: sechs Kreise im Kreis, Ring und Mittelpunkt
        c.setFillColor(tones[k % len(tones)])
        for a in range(6):
            w = math.radians(a * 60)
            c.circle((px + math.cos(w) * radius * 0.5) * mm,
                     (py + math.sin(w) * radius * 0.5) * mm, radius * 0.42 * mm,
                     stroke=0, fill=1)
        c.setStrokeColor(tones[(k + 1) % len(tones)])
        c.setLineWidth(radius * 0.1 * mm)
        c.circle(px * mm, py * mm, radius * 0.95 * mm, stroke=1, fill=0)
        c.setFillColor(tones[(k + 2) % len(tones)])
        c.circle(px * mm, py * mm, radius * 0.22 * mm, stroke=0, fill=1)
    else:
        # Bögen: Schuppen aus Regenbogen-Ringen, die nächste Reihe deckt die
        # untere Hälfte ab, sichtbar bleiben die Bögen
        c.setFillAlpha(1.0)
        c.setFillColor(ground)
        c.circle(px * mm, py * mm, radius * mm, stroke=0, fill=1)
        c.setFillAlpha(0.5)
        for n, f in enumerate((0.92, 0.68, 0.44, 0.2)):
            c.setFillColor(tones[n % len(tones)])
            c.circle(px * mm, py * mm, radius * f * mm, stroke=0, fill=1)
    c.restoreState()


# --------------------------------------------------------------------------
# Weitere Muster zur Auswahl für neue Versionen
# (polaroid, konfetti, vinyl, kassette, streifen, neon, sonne)
# --------------------------------------------------------------------------

# Akzentfarben, die nur beigemischt werden – die Jahresfarbe bleibt Grundton.
KONFETTI_FARBEN = ["#F2C14E", "#E85D9A", "#4EC5F2", "#7ED957", "#FFFFFF"]
NEON_FARBEN = ["#FF4FD8", "#3FE0FF", "#FFB13F"]
SONNE_AKZENT = "#F2B23E"


def _abdunkeln(c, x, y, card, alpha):
    """Leichte Abdunklung über die ganze Karte, damit weiße Schrift lesbar bleibt."""
    b = BLEED
    c.saveState()
    c.setFillColor(black)
    c.setFillAlpha(alpha)
    c.rect((x - b) * mm, (y - b) * mm, (card + 2 * b) * mm, (card + 2 * b) * mm,
           stroke=0, fill=1)
    c.restoreState()


def _rotiertes_rechteck(c, cx, cy, w, h, angle, stroke=0, fill=1, radius=0.0):
    """Rechteck um seinen Mittelpunkt (cx, cy) in mm gedreht zeichnen."""
    c.saveState()
    c.translate(cx * mm, cy * mm)
    c.rotate(angle)
    if radius:
        c.roundRect(-w / 2 * mm, -h / 2 * mm, w * mm, h * mm, radius * mm,
                    stroke=stroke, fill=fill)
    else:
        c.rect(-w / 2 * mm, -h / 2 * mm, w * mm, h * mm, stroke=stroke, fill=fill)
    c.restoreState()


def bg_polaroid(c, x, y, card, hx, song):
    """Polaroid: helle, leicht gedrehte Fotorahmen mit dunklem Fotofeld, Lichteinfall."""
    rnd = card_random(song, "polaroid")
    bg_flat(c, x, y, card, hx, song)
    cx, cy = x + card / 2, y + card / 2

    # zwei Fotos dahinter, etwas versetzt und stärker gedreht
    for _ in range(2):
        c.saveState()
        c.setFillColor(mix(hx, 1, rnd.uniform(0.25, 0.4)))
        c.setFillAlpha(rnd.uniform(0.15, 0.22))
        _rotiertes_rechteck(c, cx + rnd.uniform(-9, 9), cy + rnd.uniform(-9, 9),
                            card * 0.78, card * 0.92, rnd.uniform(-18, 18), radius=1)
        c.restoreState()

    # vorderes Polaroid: Rahmen (unten breiter) und dunkles Fotofeld
    angle = rnd.uniform(-7, 7)
    fw, fh = card * 0.86, card * 0.98
    c.saveState()
    c.translate((cx + rnd.uniform(-2, 2)) * mm, (cy + rnd.uniform(-2, 2)) * mm)
    c.rotate(angle)
    c.setFillColor(mix(hx, 1, 0.6))
    c.setFillAlpha(0.3)
    c.roundRect(-fw / 2 * mm, -fh / 2 * mm, fw * mm, fh * mm, 1 * mm, stroke=0, fill=1)
    rand, unten = card * 0.06, card * 0.2
    c.setFillColor(mix(hx, 0, 0.3))
    c.setFillAlpha(0.85)
    c.rect((-fw / 2 + rand) * mm, (-fh / 2 + unten) * mm, (fw - 2 * rand) * mm,
           (fh - rand - unten) * mm, stroke=0, fill=1)
    # Klebestreifen oben
    c.setFillColor(white)
    c.setFillAlpha(0.18)
    c.rotate(rnd.uniform(-12, 12))
    c.rect(-9 * mm, (fh / 2 - 3) * mm, 18 * mm, 6 * mm, stroke=0, fill=1)
    c.restoreState()

    # warmer Lichteinfall in einer Ecke des Fotos
    lx = x + rnd.choice([0.15, 0.85]) * card
    ly = y + rnd.choice([0.3, 0.85]) * card
    c.saveState()
    c.setFillColor(blend(hx, "#FFD08A", 0.6))
    for r, a in ((22, 0.05), (15, 0.06), (9, 0.07)):
        c.setFillAlpha(a)
        c.circle(lx * mm, ly * mm, r * mm, stroke=0, fill=1)
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.1)


def bg_konfetti(c, x, y, card, hx, song):
    """Konfetti: kleine Punkte, Streifen und Sternchen locker gestreut."""
    b = BLEED
    rnd = card_random(song, "konfetti")
    bg_flat(c, x, y, card, hx, song)
    farben = [blend(hx, f, rnd.uniform(0.35, 0.55)) for f in KONFETTI_FARBEN]
    c.saveState()
    for _ in range(rnd.randint(55, 80)):
        px = x - b + rnd.uniform(0, card + 2 * b)
        py = y - b + rnd.uniform(0, card + 2 * b)
        c.setFillColor(rnd.choice(farben))
        c.setStrokeColor(rnd.choice(farben))
        c.setFillAlpha(rnd.uniform(0.45, 0.7))
        c.setStrokeAlpha(rnd.uniform(0.45, 0.7))
        art = rnd.random()
        if art < 0.4:            # Punkt
            c.circle(px * mm, py * mm, rnd.uniform(0.6, 1.6) * mm, stroke=0, fill=1)
        elif art < 0.8:          # Papierstreifen
            _rotiertes_rechteck(c, px, py, rnd.uniform(2.5, 4.5), rnd.uniform(0.9, 1.4),
                                rnd.uniform(0, 180))
        elif art < 0.92:         # Kringel
            c.setLineWidth(0.5 * mm)
            c.arc((px - 1.6) * mm, (py - 1.6) * mm, (px + 1.6) * mm, (py + 1.6) * mm,
                  rnd.uniform(0, 360), rnd.uniform(120, 240))
        else:                    # Sternchen
            c.setLineWidth(0.4 * mm)
            r = rnd.uniform(1.2, 2.0)
            for k in range(3):
                w = math.radians(k * 60 + rnd.uniform(0, 60))
                c.line((px - math.cos(w) * r) * mm, (py - math.sin(w) * r) * mm,
                       (px + math.cos(w) * r) * mm, (py + math.sin(w) * r) * mm)
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.12)


def bg_vinyl(c, x, y, card, hx, song):
    """Vinyl: Schallplatte mit Rillen, Mittelpunkt in einer Ecke, Lichtreflex."""
    b = BLEED
    rnd = card_random(song, "vinyl")
    c.setFillColor(mix(hx, 0, 0.2))
    c.rect((x - b) * mm, (y - b) * mm, (card + 2 * b) * mm, (card + 2 * b) * mm,
           stroke=0, fill=1)
    # Mittelpunkt der Platte in einer Ecke, damit das Etikett nicht unter dem Jahr liegt
    ex = x + rnd.choice([rnd.uniform(-0.1, 0.12), rnd.uniform(0.88, 1.1)]) * card
    ey = y + rnd.choice([rnd.uniform(-0.1, 0.12), rnd.uniform(0.88, 1.1)]) * card
    radius = card * rnd.uniform(1.15, 1.35)
    c.saveState()
    c.setFillColor(mix(hx, 0, 0.55))
    c.circle(ex * mm, ey * mm, radius * mm, stroke=0, fill=1)
    # Rillen
    r, k = radius - 1.5, 0
    while r > card * 0.2:
        c.setStrokeColor(white if k % 2 else black)
        c.setStrokeAlpha(0.07 if k % 2 else 0.18)
        c.setLineWidth(rnd.uniform(0.15, 0.35) * mm)
        c.circle(ex * mm, ey * mm, r * mm, stroke=1, fill=0)
        r -= rnd.uniform(0.9, 1.8)
        k += 1
    # Etikett in Jahresfarbe mit warmem Akzent
    c.setFillColor(blend(hx, SONNE_AKZENT, 0.3))
    c.setFillAlpha(0.9)
    c.circle(ex * mm, ey * mm, card * 0.19 * mm, stroke=0, fill=1)
    c.setFillColor(black)
    c.setFillAlpha(0.6)
    c.circle(ex * mm, ey * mm, 1.2 * mm, stroke=0, fill=1)
    # Lichtreflex als zwei gegenüberliegende Keile
    c.setFillColor(white)
    c.setFillAlpha(0.06)
    w = rnd.uniform(0, 360)
    for start in (w, w + 180):
        c.wedge((ex - radius) * mm, (ey - radius) * mm, (ex + radius) * mm,
                (ey + radius) * mm, start, 14, stroke=0, fill=1)
    c.restoreState()


def bg_kassette(c, x, y, card, hx, song):
    """Kassette: angedeutete Musikkassette mit Etikettstreifen, Spulen und Schrauben."""
    rnd = card_random(song, "kassette")
    bg_flat(c, x, y, card, hx, song)
    cx, cy = x + card / 2, y + card / 2
    angle = rnd.uniform(-4, 4)
    kw, kh = card * 0.92, card * 0.62
    c.saveState()
    c.translate(cx * mm, cy * mm)
    c.rotate(angle)
    # Gehäuse
    c.setFillColor(mix(hx, 0, 0.3))
    c.setFillAlpha(0.55)
    c.setStrokeColor(mix(hx, 1, 0.45))
    c.setStrokeAlpha(0.5)
    c.setLineWidth(0.5 * mm)
    c.roundRect(-kw / 2 * mm, -kh / 2 * mm, kw * mm, kh * mm, 3 * mm, stroke=1, fill=1)
    # Etikettstreifen im oberen Teil (Reihenfolge der Töne pro Karte anders)
    toene = [blend(hx, "#E0A040", 0.45), blend(hx, "#E85D9A", 0.35),
             mix(hx, 1, 0.3), blend(hx, "#4EC5F2", 0.35)]
    rnd.shuffle(toene)
    sh = kh * 0.08
    top = kh / 2 - kh * 0.12
    for i, t in enumerate(toene[:rnd.choice([2, 3, 4])]):
        c.setFillColor(t)
        c.setFillAlpha(0.45)
        c.rect((-kw / 2 + 3) * mm, (top - (i + 1) * sh) * mm, (kw - 6) * mm, sh * mm,
               stroke=0, fill=1)
    # Bandfenster mit zwei Spulen, zwischen Jahr und Titel
    fw, fh = kw * 0.5, kh * 0.24
    fy = -kh * 0.27
    c.setFillColor(black)
    c.setFillAlpha(0.25)
    c.roundRect(-fw / 2 * mm, (fy - fh / 2) * mm, fw * mm, fh * mm, 2 * mm,
                stroke=0, fill=1)
    sr = fh * 0.38
    for sx in (-fw / 2 + fh * 0.5, fw / 2 - fh * 0.5):
        sy = fy
        c.setStrokeColor(mix(hx, 1, 0.55))
        c.setStrokeAlpha(0.55)
        c.setLineWidth(0.6 * mm)
        c.circle(sx * mm, sy * mm, sr * mm, stroke=1, fill=0)
        for k in range(6):  # Zähne der Spule
            w = math.radians(k * 60 + rnd.uniform(0, 60))
            c.line((sx + math.cos(w) * sr * 0.45) * mm, (sy + math.sin(w) * sr * 0.45) * mm,
                   (sx + math.cos(w) * sr * 0.8) * mm, (sy + math.sin(w) * sr * 0.8) * mm)
    # Schrauben in den Ecken
    c.setFillColor(mix(hx, 1, 0.5))
    c.setFillAlpha(0.45)
    for sx in (-kw / 2 + 3, kw / 2 - 3):
        for sy in (-kh / 2 + 3, kh / 2 - 3):
            c.circle(sx * mm, sy * mm, 0.9 * mm, stroke=0, fill=1)
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.08)


def bg_streifen(c, x, y, card, hx, song):
    """Streifen: diagonale Retro-Streifen, Winkel und Breiten pro Karte anders."""
    b = BLEED
    rnd = card_random(song, "streifen")
    bg_flat(c, x, y, card, hx, song)
    toene = [mix(hx, 1, 0.22), mix(hx, 0, 0.3), blend(hx, "#E0A040", 0.3),
             mix(hx, 1, 0.1)]
    rnd.shuffle(toene)
    angle = rnd.choice([30, 45, 60, -30, -45, -60])
    breiten = [rnd.uniform(2, 7) for _ in range(rnd.randint(3, 5))]
    cx, cy = x + card / 2, y + card / 2
    reach = (card / 2 + b) * 1.5
    c.saveState()
    c.translate(cx * mm, cy * mm)
    c.rotate(angle)
    pos, i = -reach + rnd.uniform(0, 10), 0
    while pos < reach:
        w = breiten[i % len(breiten)]
        c.setFillColor(toene[i % len(toene)])
        c.setFillAlpha(0.55)
        c.rect(pos * mm, -reach * mm, w * mm, 2 * reach * mm, stroke=0, fill=1)
        pos += w + rnd.uniform(1.5, 6)
        i += 1
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.15)


def bg_neon(c, x, y, card, hx, song):
    """Neon: 80er-Synthwave mit Sonne am Horizont und Perspektiv-Gitter."""
    b = BLEED
    rnd = card_random(song, "neon")
    neon = blend(hx, rnd.choice(NEON_FARBEN), 0.6)
    horizont = y + card * rnd.uniform(0.32, 0.45)
    # Himmel: oben dunkel, zum Horizont heller
    c.saveState()
    c.linearGradient(x * mm, (y + card + b) * mm, x * mm, horizont * mm,
                     (mix(hx, 0, 0.55), HexColor(hx), blend(hx, rnd.choice(NEON_FARBEN), 0.3)),
                     positions=(0, 0.6, 1), extend=True)
    c.restoreState()
    # Sonne mit waagerechten Schlitzen
    sx = x + card * rnd.uniform(0.25, 0.75)
    sr = card * rnd.uniform(0.2, 0.28)
    c.saveState()
    p = c.beginPath()
    p.rect((x - b) * mm, horizont * mm, (card + 2 * b) * mm, (card + b) * mm)
    c.clipPath(p, stroke=0, fill=0)
    c.setFillColor(blend(hx, "#FFB13F", 0.55))
    c.setFillAlpha(0.45)
    c.circle(sx * mm, horizont * mm, sr * mm, stroke=0, fill=1)
    c.setFillColor(mix(hx, 0, 0.2))
    c.setFillAlpha(0.6)
    for k in range(5):
        hy = horizont + sr * (0.12 + k * 0.17)
        c.rect((sx - sr) * mm, hy * mm, 2 * sr * mm, (0.6 + k * 0.25) * mm, stroke=0, fill=1)
    c.restoreState()
    # Boden mit Gitter
    c.saveState()
    c.setFillColor(mix(hx, 0, 0.6))
    c.rect((x - b) * mm, (y - b) * mm, (card + 2 * b) * mm, (horizont - y + b) * mm,
           stroke=0, fill=1)
    c.setStrokeColor(neon)
    c.setLineWidth(0.35 * mm)
    tiefe = horizont - (y - b)
    for k in range(1, 9):  # waagerechte Linien, zum Horizont dichter
        t = (k / 9) ** 2
        c.setStrokeAlpha(0.25 + 0.35 * t)
        ly = horizont - tiefe * t
        c.line((x - b) * mm, ly * mm, (x + card + b) * mm, ly * mm)
    c.setStrokeAlpha(0.35)
    fx = x + card / 2
    for k in range(-8, 9):  # Fluchtlinien
        c.line((fx + k * 2.5) * mm, horizont * mm, (fx + k * 18) * mm, (y - b) * mm)
    # Leuchtlinie am Horizont
    c.setStrokeAlpha(0.7)
    c.setLineWidth(0.6 * mm)
    c.line((x - b) * mm, horizont * mm, (x + card + b) * mm, horizont * mm)
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.1)


def bg_sonne(c, x, y, card, hx, song):
    """Sonne: Sunburst-Strahlen von einem Punkt aus, 70er-Look, warmer Kern."""
    rnd = card_random(song, "sonne")
    bg_flat(c, x, y, card, hx, song)
    ox = x + card * rnd.choice([rnd.uniform(-0.1, 0.2), rnd.uniform(0.4, 0.6),
                                rnd.uniform(0.8, 1.1)])
    oy = y + card * rnd.choice([rnd.uniform(-0.15, 0.1), rnd.uniform(0.9, 1.15)])
    strahlen = rnd.choice([12, 16, 20, 24])
    radius = card * 2
    start = rnd.uniform(0, 360)
    c.saveState()
    hell, dunkel = blend(hx, SONNE_AKZENT, 0.35), mix(hx, 0, 0.25)
    for k in range(strahlen):
        c.setFillColor(hell if k % 2 else dunkel)
        c.setFillAlpha(0.35)
        c.wedge((ox - radius) * mm, (oy - radius) * mm, (ox + radius) * mm,
                (oy + radius) * mm, start + k * 360 / strahlen, 360 / strahlen,
                stroke=0, fill=1)
    # warmer Kern
    c.setFillColor(blend(hx, SONNE_AKZENT, 0.6))
    for r, a in ((24, 0.08), (15, 0.1), (8, 0.14)):
        c.setFillAlpha(a)
        c.circle(ox * mm, oy * mm, r * mm, stroke=0, fill=1)
    c.restoreState()
    _abdunkeln(c, x, y, card, 0.15)



STYLES = {"verlauf": bg_gradient, "leder": bg_leather, "bubbles": bg_bubbles,
          "tapete": bg_tapete, "polaroid": bg_polaroid, "konfetti": bg_konfetti,
          "vinyl": bg_vinyl, "kassette": bg_kassette, "streifen": bg_streifen,
          "neon": bg_neon, "sonne": bg_sonne}

# Muster für Versionen ohne (bekanntes) Muster in versions.json.
STANDARD_STIL = "bubbles"


def style_for(card, forced=None) -> str:
    return forced or card["style"]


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
# Versionen und Karten
# --------------------------------------------------------------------------

CARD_ID_RE = re.compile(r"[A-Z]{2}-\d+")


def card_id(code: str, no: int) -> str:
    return f"{code}-{no}"


def card_sort_key(cid: str, order: dict[str, int]):
    """Sortierung: Version in der Reihenfolge von versions.json, dann Nummer."""
    code, _, no = cid.partition("-")
    return order.get(code, len(order)), code, int(no) if no.isdigit() else 0


def load_versions(path: Path) -> list[dict]:
    if not path.exists():
        sys.exit(f"{path} nicht gefunden. Bitte zuerst excel_to_songs.py ausführen.")
    versions = json.loads(path.read_text(encoding="utf-8-sig"))
    warned = set()
    for v in versions:
        style = v.get("style", "")
        if style not in STYLES:
            if v.get("active") and v["code"] not in warned:
                print(f"Hinweis: Version {v['code']} hat Muster „{style}“ – unbekannt, "
                      f"gedruckt wird {STANDARD_STIL}.", file=sys.stderr)
                warned.add(v["code"])
            v["style"] = STANDARD_STIL
    return versions


def build_cards(songs, versions, codes):
    """Eine Karte pro edition der gewählten Versionen, sortiert nach Nummer."""
    if songs and "editions" not in songs[0]:
        sys.exit("songs.json hat noch das alte Format (ohne editions). "
                 "Bitte zuerst excel_to_songs.py ausführen.")
    by_code = {v["code"]: v for v in versions}
    cards = []
    for code in codes:
        version = by_code[code]
        version_cards = []
        for song in songs:
            for e in song.get("editions", []):
                if e["version"] == code:
                    version_cards.append({**song, "code": code, "no": e["no"],
                                          "cardId": card_id(code, e["no"]),
                                          "style": version["style"]})
        cards += sorted(version_cards, key=lambda c: c["no"])
    return cards


def select_codes(versions, wanted):
    """Gewählte Kürzel prüfen; ohne Auswahl alle aktiven Versionen."""
    by_code = {v["code"]: v for v in versions}
    if not wanted:
        return [v["code"] for v in versions if v.get("active")]
    codes = []
    for raw in wanted:
        code = raw.strip().upper()
        if code not in by_code:
            sys.exit(f"Version „{raw}“ gibt es nicht. Vorhanden: "
                     + ", ".join(by_code) + " (siehe Blatt „Versionen“).")
        if not by_code[code].get("active"):
            sys.exit(f"Version {code} ist im Blatt „Versionen“ nicht aktiv – "
                     f"auf aktiv = ja setzen und excel_to_songs.py ausführen.")
        if code not in codes:
            codes.append(code)
    order = {v["code"]: i for i, v in enumerate(versions)}
    return sorted(codes, key=lambda c: order[c])


def load_printed(path: Path) -> set[str]:
    if not path.exists():
        return set()
    printed = set(json.loads(path.read_text(encoding="utf-8-sig")))
    old = sorted(p for p in printed if not CARD_ID_RE.fullmatch(str(p)))
    if old:
        sys.exit(f"{path} enthält Einträge ohne Kürzel ({', '.join(map(str, old[:5]))} …). "
                 f"Erwartet werden Einträge wie \"RT-7\".")
    return printed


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
    c.drawCentredString((x + card / 2) * mm, (y + SAFE - 0.5) * mm, song["cardId"])


def draw_back(c, x, y, card, song, fonts, style):
    regular, bold = fonts
    hx = base_hex(int(song["year"]))
    c.saveState()
    clip_card(c, x, y, card)
    STYLES[style](c, x, y, card, hx, song)
    c.restoreState()

    shadow = style in STYLES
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

    # Titel: größer und höher als früher (siehe TITLE_* oben bei den Einstellungen).
    # Die unterste Zeile steht fest, längere Titel wachsen nach oben.
    lines, size = fit_text(song["title"], regular, max_w, TITLE_MAX_LINES,
                           TITLE_SIZE, TITLE_MIN_SIZE)
    bottom = (y + pad + TITLE_BOTTOM) * mm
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


def render_preview(path, fonts, versions, card=65):
    """Übersicht auf einer Seite: alle Jahresfarben in allen Mustern (eine Spalte je Muster).

    Jede Zeile nutzt eine andere Beispielkarte, deshalb sieht man auch gleich,
    wie unterschiedlich die einzelnen Karten eines Musters ausfallen.
    """
    gap, top_pad = 6, 22
    cols = len(STYLES)
    w = MIN_MARGIN * 2 + 40 + cols * (card + gap)
    h = MIN_MARGIN * 2 + top_pad + len(PALETTE) * (card + gap)
    c = canvas.Canvas(str(path), pagesize=(w * mm, h * mm))
    c.setTitle("Hitster DIY – Stile-Vorschau")
    c.setFont(fonts[1], 14)
    c.drawString(MIN_MARGIN * mm, (h - MIN_MARGIN - 8) * mm, "Farbpalette (5 Jahre) × Stile")
    owner = {}
    for v in versions:
        if v.get("active"):
            owner.setdefault(v["style"], []).append(v["code"])
    for j, style in enumerate(STYLES):
        c.setFont(fonts[1], 12)
        c.setFillColor(black)
        c.drawCentredString((MIN_MARGIN + 40 + j * (card + gap) + card / 2) * mm,
                            (h - MIN_MARGIN - 17) * mm,
                            f"{style} ({', '.join(owner.get(style, [])) or 'unbenutzt'})")
    for i, (start, hx, name) in enumerate(PALETTE):
        y = h - MIN_MARGIN - top_pad - (i + 1) * (card + gap) + gap
        label = "bis 1934" if start == 0 else f"{start}–{start + 4}"
        c.setFillColor(black)
        c.setFont(fonts[1], 11)
        c.drawString(MIN_MARGIN * mm, (y + card / 2 + 2) * mm, label)
        c.setFont(fonts[0], 9)
        c.drawString(MIN_MARGIN * mm, (y + card / 2 - 4) * mm, f"{name} {hx}")
        year = 1932 if start == 0 else start + 2
        song = {"cardId": f"RT-{i * 7 + 3}", "artist": "Falling In Reverse",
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


def test_selection(songs, per_sheet):
    """Testbogen: Karten aus allen gewählten Versionen, gleichmäßig verteilt."""
    groups = {}
    for s in songs:
        groups.setdefault(s["code"], []).append(s)
    picked, i = [], 0
    while len(picked) < per_sheet and any(i < len(g) for g in groups.values()):
        for g in groups.values():
            if i < len(g) and len(picked) < per_sheet:
                picked.append(g[i])
        i += 1
    order = {code: n for n, code in enumerate(groups)}
    return sorted(picked, key=lambda s: (order[s["code"]], s["no"]))


# --------------------------------------------------------------------------
# Hauptprogramm
# --------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description="Hitster-Druckbögen erzeugen")
    ap.add_argument("--songs", default="src/data/songs.json")
    ap.add_argument("--versionen", default="src/data/versions.json")
    ap.add_argument("--qr", choices=["erzeugen", "auto", "png"], default=None,
                    help="Herkunft der QR-Codes (Standard: erzeugen)")
    ap.add_argument("--qr-ordner", default="qr-codes")
    ap.add_argument("--qr-bilder", nargs="?", const=str(ORDNER["qr"]), metavar="ORDNER",
                    help="QR-Codes zusätzlich als PNG speichern (Standard: ausgabe/qr-bilder)")
    ap.add_argument("--out", help="eigener Dateiname (sonst automatisch in ausgabe/)")
    ap.add_argument("--stil", choices=STYLES.keys(), default=None,
                    help="alle Karten in diesem Muster (Standard: Muster aus versions.json)")
    ap.add_argument("--sheet", choices=SHEETS.keys(), default="A3")
    ap.add_argument("--card", type=float, default=65.0, help="Kartengröße in mm")
    ap.add_argument("--gutter", type=float, default=2 * BLEED)
    ap.add_argument("--version", action="append", metavar="KÜRZEL",
                    help="nur diese Version, mehrfach möglich (Standard: alle aktiven)")
    ap.add_argument("--fehlende-qr", choices=["ueberspringen", "erzeugen"],
                    help=argparse.SUPPRESS)  # alte Option, entspricht --qr png/auto
    ap.add_argument("--nur-neue", action="store_true",
                    help="Karten aus gedruckt.json weglassen")
    ap.add_argument("--merken", action="store_true",
                    help="gedruckte Karten (z. B. RT-7) in gedruckt.json eintragen")
    ap.add_argument("--protokoll", default="gedruckt.json")
    ap.add_argument("--test", action="store_true",
                    help="1 Testbogen mit Karten aus allen (gewählten) Versionen")
    ap.add_argument("--vorschau", action="store_true", help="Farb-/Muster-Übersicht erzeugen")
    args = ap.parse_args()

    mode = args.qr or {"ueberspringen": "png", "erzeugen": "auto"}.get(args.fehlende_qr,
                                                                     "erzeugen")
    today = dt.date.today().isoformat()

    fonts = register_fonts()
    versions = load_versions(Path(args.versionen))
    if args.vorschau:
        render_preview(free_path(ORDNER["vorschau"], f"{today}_Stile-Vorschau"), fonts,
                       versions)
        return

    codes = select_codes(versions, args.version)
    if not codes:
        sys.exit("Keine aktive Version in versions.json.")
    order = {v["code"]: i for i, v in enumerate(versions)}
    songs = build_cards(json.loads(Path(args.songs).read_text(encoding="utf-8-sig")),
                        versions, codes)
    proto = Path(args.protokoll)
    printed = load_printed(proto)
    if args.nur_neue:
        songs = [s for s in songs if s["cardId"] not in printed]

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

    # Dateiname, z. B. ausgabe/druck/2026-12-14_Druck_BO_120-Karten_6-Boegen_A3.pdf
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
    else:
        if args.test:
            folder, what = ORDNER["test"], "Testbogen"
        else:
            parts = (["neue"] if args.nur_neue else []) + \
                    [slug(k) for k in (codes if args.version else [])]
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
            content.append([n, f"Reihe {row + 1}, Spalte {col + 1}", song["cardId"],
                            song["artist"], song["title"], song["year"],
                            song["code"], style])
        draw_crop_marks(c, cols, rows, x0, y0, card, gutter)
        draw_label(c, f"{out.name} – Bogen {n}/{len(chunks)} – RÜCKSEITE (Songs)", fonts)
        c.showPage()
    c.save()

    # Inhaltsliste neben dem PDF: welche Karte liegt auf welchem Bogen
    content_path = out.with_name(out.stem + "_Inhalt.csv")
    with open(content_path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Bogen", "Position (QR-Seite)", "Nummer", "Interpret", "Titel", "Jahr",
                    "Version", "Muster"])
        w.writerows(content)

    printed_cards = [cd for ch in chunks for cd in ch]
    generated = [s for s, png in printed_cards if png is None]
    styles_used = {}
    for row in content:
        styles_used[row[7]] = styles_used.get(row[7], 0) + 1
    print(f"{out}\n  {len(chunks)} Bögen {args.sheet} à {per_sheet} Karten, {n_cards} Karten")
    per_version = {}
    for row in content:
        per_version[row[6]] = per_version.get(row[6], 0) + 1
    print("  Versionen: " + ", ".join(f"{v} {n}" for v, n in per_version.items()))
    print("  Muster: " + ", ".join(f"{s} {n}" for s, n in styles_used.items()))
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
                print(f"   {s['cardId']} {s['artist']} – {s['title']}: gelesen '{got}'")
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
                f.write(f"{s['cardId']}\t{s['artist']} – {s['title']} ({s['year']})"
                        f"\terwartet: {expected_name(s)}"
                        + (f"\tähnlich: {hint}" if hint else "") + "\n")
        print(f"\n{len(missing)} Songs ohne QR-PNG ({what}) – Liste in {miss_path}")
    unused = sorted(set(index.values()) - used)
    if unused:
        print(f"\n{len(unused)} PNGs ohne passenden Song:")
        for p in unused:
            print("  ", p.name)
    if args.merken and not args.test:
        new = {song["cardId"] for song, _ in printed_cards} - printed
        printed |= new
        proto.write_text(json.dumps(sorted(printed, key=lambda q: card_sort_key(q, order)),
                                    indent=1) + "\n", encoding="utf-8")
        print(f"\n{len(new)} Karten neu gemerkt, {len(printed)} Karten in {proto}.")
    elif args.merken:
        print("\nHinweis: --merken wirkt nicht zusammen mit --test.")


if __name__ == "__main__":
    main()

    