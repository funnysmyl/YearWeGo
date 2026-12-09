#!/usr/bin/env python3
"""
Hitster DIY – Schritt 1: Excel -> songs.json + versions.json
============================================================

Baut src/data/songs.json und src/data/versions.json bei jedem Lauf KOMPLETT
neu aus der Excel-Mappe auf. Jedes Songblatt ist eine Hitster-Version.

Blatt „Versionen“ (Pflicht), eine Zeile pro Version:
    Blatt | Kürzel | Anzeigename | Muster | Beschreibung | aktiv | (Alter Nummernkreis)
  * Nur Versionen mit aktiv = ja werden gelesen; aktiv = nein steht trotzdem
    in versions.json (mit cardCount 0).
  * Abbruch mit Meldung, wenn ein Kürzel fehlt, doppelt ist oder nicht aus
    zwei Großbuchstaben besteht, wenn aktiv weder ja noch nein ist oder wenn
    das Songblatt einer aktiven Version fehlt.
  * Songblätter, die nicht im Blatt „Versionen“ stehen, werden ignoriert
    (Warnung in der Prüfliste).

Songblätter: Spalten No, Interpret, Titel, Jahr, Link und optional Tags
(mehrere Tags durch Komma getrennt).

songs.json – ein Eintrag pro Spotify-Track:
    { "spotifyTrackUri", "title", "artist", "artists", "year", "tags",
      "editions": [ { "version": "RT", "no": 7 }, … ] }
  Sortierung: nach der ersten Version (Reihenfolge im Blatt „Versionen“),
  dann nach No.

versions.json:
    [ { "code", "sheet", "name", "style", "description", "active", "cardCount" } ]

Prüfungen (alle Hinweise in ausgabe/pruefung/pruefliste.csv, Spalten
Art; Version; Blatt; No; Song; Hinweis):
  Fehler (Zeile wird übersprungen):
    - Zeile unvollständig, Link kein Spotify-Track, Jahr / No keine Zahl
    - gleiche No zweimal in einer Version
    - gleicher Track zweimal in einer Version
  Fehler (songs.json und versions.json werden NICHT geschrieben):
    - gleicher Track mit abweichendem Jahr, Titel oder Interpret in zwei
      Versionen – die gedruckten Rückseiten müssen gleich sein
  Warnung:
    - gleicher Interpret und Titel, aber anderer Track (z. B. Remaster)
    - Jahr unplausibel oder aktuelles Jahr, Titel mit Zusatz (Remaster/Live/…)
  Gleicher Track in zwei Versionen ist erlaubt (ein Song, zwei editions).

Am Ende: Änderungen gegenüber der bisherigen songs.json (neu, geändert,
entfernt), Songs gesamt, Karten je Version, Tracks in mehreren Versionen,
Anzahl Fehler und Warnungen. Eine songs.json im alten Format (qrCodeId,
category) wird für den Vergleich über „Alter Nummernkreis“ umgerechnet.

Installation (einmalig):   python -m pip install -r requirements.txt
Aufruf im Projektordner:
    python scripts/excel_to_songs.py Hitster.xlsx

Optionen:
  --out        songs.json       (Standard: src/data/songs.json)
  --versions   versions.json    (Standard: src/data/versions.json)
  --pruef      Prüfliste        (Standard: ausgabe/pruefung/pruefliste.csv)
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError:
    sys.exit("Bitte zuerst installieren:  python -m pip install -r requirements.txt")

VERSIONEN_BLATT = "Versionen"
VERSIONEN_SPALTEN = ["Blatt", "Kürzel", "Anzeigename", "Muster", "Beschreibung", "aktiv"]
REQUIRED = ["No", "Interpret", "Titel", "Jahr", "Link"]
CODE_RE = re.compile(r"[A-Z]{2}")
SUSPICIOUS_TITLE = re.compile(r"remaster|live|version|edit|mix|\?", re.I)
TRACK_RE = re.compile(r"track[:/]([A-Za-z0-9]{22})")
COMPARE_FIELDS = ["title", "artist", "artists", "year", "tags", "editions"]

FEHLER, WARNUNG = "Fehler", "Warnung"


class Abbruch(Exception):
    """Fehler im Aufbau der Mappe – das Skript bricht ohne Ausgabe ab."""


def clean(value) -> str:
    return "" if value is None else " ".join(str(value).split())


def split_list(text) -> list[str]:
    """Komma-getrennte Liste (Interpreten, Tags) – ohne Leerstellen und Doppelte."""
    out = []
    for part in clean(text).split(","):
        part = part.strip()
        if part and part not in out:
            out.append(part)
    return out


def as_int(value):
    """Ganze Zahl aus Excel-Wert, sonst None."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def find_header(rows, needed):
    """Index der Kopfzeile in den ersten 20 Zeilen und {Spaltenname: Index}."""
    for i, row in enumerate(rows[:20]):
        names = [clean(v) for v in row]
        if all(n in names for n in needed):
            return i, {n: names.index(n) for n in names if n}
    return None, {}


def cell(row, idx):
    return row[idx] if idx is not None and idx < len(row) else None


# --------------------------------------------------------------------------
# Blatt „Versionen“
# --------------------------------------------------------------------------

def read_versions(wb) -> list[dict]:
    if VERSIONEN_BLATT not in wb.sheetnames:
        raise Abbruch(f"Blatt „{VERSIONEN_BLATT}“ fehlt in der Excel.")
    rows = list(wb[VERSIONEN_BLATT].iter_rows(values_only=True))
    hdr_idx, col = find_header(rows, ["Blatt", "Kürzel"])
    if hdr_idx is None:
        raise Abbruch(f"Blatt „{VERSIONEN_BLATT}“: keine Kopfzeile mit „Blatt“ und „Kürzel“.")
    fehlend = [c for c in VERSIONEN_SPALTEN if c not in col]
    if fehlend:
        raise Abbruch(f"Blatt „{VERSIONEN_BLATT}“: Spalten fehlen: {', '.join(fehlend)}.")

    versions, codes, sheets = [], set(), set()
    for n, row in enumerate(rows[hdr_idx + 1:], start=hdr_idx + 2):
        sheet = clean(cell(row, col["Blatt"]))
        code = clean(cell(row, col["Kürzel"])).upper()
        if not sheet and not code:
            continue  # leere Zeile
        where = f"Blatt „{VERSIONEN_BLATT}“ Zeile {n}"
        if not sheet:
            raise Abbruch(f"{where}: Blattname fehlt (Kürzel {code}).")
        if not code:
            raise Abbruch(f"{where}: Kürzel fehlt für Blatt „{sheet}“.")
        if not CODE_RE.fullmatch(code):
            raise Abbruch(f"{where}: Kürzel „{code}“ muss aus zwei Buchstaben bestehen.")
        if code in codes:
            raise Abbruch(f"{where}: Kürzel {code} kommt doppelt vor.")
        if sheet in sheets:
            raise Abbruch(f"{where}: Blatt „{sheet}“ kommt doppelt vor.")
        aktiv = clean(cell(row, col["aktiv"])).lower()
        if aktiv not in ("ja", "nein"):
            raise Abbruch(f"{where}: aktiv muss „ja“ oder „nein“ sein, nicht „{aktiv}“.")
        codes.add(code)
        sheets.add(sheet)
        versions.append({
            "code": code,
            "sheet": sheet,
            "name": clean(cell(row, col["Anzeigename"])) or sheet,
            "style": clean(cell(row, col["Muster"])),
            "description": clean(cell(row, col["Beschreibung"])),
            "active": aktiv == "ja",
            "oldRange": as_int(cell(row, col.get("Alter Nummernkreis"))),
        })
    if not versions:
        raise Abbruch(f"Blatt „{VERSIONEN_BLATT}“ enthält keine Version.")

    fehlen = [v["sheet"] for v in versions if v["active"] and v["sheet"] not in wb.sheetnames]
    if fehlen:
        raise Abbruch("Songblatt fehlt für aktive Version(en): "
                      + ", ".join(f"„{s}“" for s in fehlen)
                      + ". Blatt anlegen oder im Blatt „Versionen“ auf aktiv = nein setzen.")
    return versions


# --------------------------------------------------------------------------
# Songblätter
# --------------------------------------------------------------------------

def read_songs(wb, versions):
    """Alle Songblätter lesen. Gibt (songs nach URI, Hinweise, Abbruch-Fehler) zurück."""
    this_year = dt.date.today().year
    issues, blocking = [], 0
    songs: dict[str, dict] = {}         # URI -> Song
    first_seen: dict[str, tuple] = {}   # URI -> (Version, No) für Meldungen
    by_name: dict[tuple, set] = {}      # (Interpret, Titel) klein -> URIs
    order = {v["code"]: i for i, v in enumerate(versions)}

    known = {v["sheet"] for v in versions} | {VERSIONEN_BLATT}
    for name in wb.sheetnames:
        if name not in known:
            issues.append([WARNUNG, "", name, "", "",
                           "Blatt steht nicht im Blatt „Versionen“ – ignoriert"])

    for v in versions:
        if not v["active"]:
            continue
        code, sheet = v["code"], v["sheet"]
        rows = list(wb[sheet].iter_rows(values_only=True))
        hdr_idx, col = find_header(rows, ["No", "Link"])
        if hdr_idx is None:
            raise Abbruch(f"Blatt „{sheet}“: keine Kopfzeile mit „No“ und „Link“ gefunden.")
        fehlend = [c for c in REQUIRED if c not in col]
        if fehlend:
            raise Abbruch(f"Blatt „{sheet}“: Spalten fehlen: {', '.join(fehlend)}.")
        if "Tags" not in col:
            issues.append([WARNUNG, code, sheet, "", "", "Spalte „Tags“ fehlt – Tags leer"])

        seen_no: dict[int, str] = {}
        seen_track: dict[str, int] = {}
        for row in rows[hdr_idx + 1:]:
            no_raw, artist, title, year_raw, link = (cell(row, col[c]) for c in REQUIRED)
            tags = split_list(cell(row, col.get("Tags")))
            if not any([artist, title, link]):
                continue  # leere, vorbereitete Zeile
            song_txt = f"{clean(artist)} – {clean(title)}"

            def issue(art, msg, no=no_raw):
                issues.append([art, code, sheet, no, song_txt, msg])

            empty = [c for c, val in zip(REQUIRED, (no_raw, artist, title, year_raw, link))
                     if val is None or clean(val) == ""]
            if empty:
                issue(FEHLER, f"unvollständig, fehlt: {', '.join(empty)} – übersprungen")
                continue
            no = as_int(no_raw)
            if no is None or no < 1:
                issue(FEHLER, f"No '{no_raw}' ist keine Zahl ab 1 – übersprungen")
                continue
            m = TRACK_RE.search(str(link))
            if not m:
                issue(FEHLER, "Link ist kein Spotify-Track-Link – übersprungen")
                continue
            year = as_int(year_raw)
            if year is None:
                issue(FEHLER, f"Jahr '{year_raw}' ist keine Zahl – übersprungen")
                continue
            uri = f"spotify:track:{m.group(1)}"
            if no in seen_no:
                issue(FEHLER, f"No {code}-{no} doppelt (auch {seen_no[no]}) – übersprungen")
                continue
            if uri in seen_track:
                issue(FEHLER, f"gleicher Track schon als {code}-{seen_track[uri]} in dieser "
                              f"Version – übersprungen")
                continue

            artists = split_list(artist)
            entry = {
                "spotifyTrackUri": uri,
                "title": clean(title),
                "artist": ", ".join(artists),
                "artists": artists,
                "year": year,
                "tags": tags,
                "editions": [],
            }

            old = songs.get(uri)
            if old is not None:
                diffs = [f"{name} „{old[key]}“ statt „{entry[key]}“"
                         for name, key in (("Jahr", "year"), ("Titel", "title"),
                                           ("Interpret", "artist"))
                         if old[key] != entry[key]]
                if diffs:
                    fv, fno = first_seen[uri]
                    issue(FEHLER, f"gleicher Track wie {fv}-{fno}, dort aber {', '.join(diffs)} "
                                  f"– bitte angleichen, songs.json wird nicht geschrieben")
                    blocking += 1
                    continue
            seen_no[no] = f"Zeile mit {song_txt}"
            seen_track[uri] = no

            if year < 1900 or year > this_year:
                issue(WARNUNG, f"Jahr {year} unplausibel")
            elif year == this_year:
                issue(WARNUNG, f"Jahr {year} – wirklich neu, oder Neuauflage/Remaster?")
            if SUSPICIOUS_TITLE.search(entry["title"]):
                issue(WARNUNG, "Titel enthält Zusatz (Remaster/Live/Version/…) – so drucken?")

            if old is None:
                songs[uri] = entry
                first_seen[uri] = (code, no)
                old = entry
            else:
                old["tags"] += [t for t in tags if t not in old["tags"]]
            old["editions"].append({"version": code, "no": no})

            key = (entry["artist"].lower(), entry["title"].lower())
            others = by_name.setdefault(key, set())
            if others - {uri}:
                issue(WARNUNG, "gleicher Interpret und Titel wie "
                               + ", ".join(f"{e['version']}-{e['no']}"
                                           for u in sorted(others - {uri})
                                           for e in songs[u]["editions"])
                               + ", aber anderer Spotify-Track (Remaster?)")
            others.add(uri)

    for s in songs.values():
        s["editions"].sort(key=lambda e: (order[e["version"]], e["no"]))
    return songs, issues, blocking


# --------------------------------------------------------------------------
# Vergleich mit der bisherigen songs.json
# --------------------------------------------------------------------------

def load_previous(path: Path, versions) -> dict[str, dict]:
    """Bisherige songs.json nach URI; altes Format (qrCodeId/category) wird umgerechnet."""
    if not path.exists() or not path.read_text(encoding="utf-8-sig").strip():
        return {}
    by_sheet = {v["sheet"]: v for v in versions}
    prev = {}
    for s in json.loads(path.read_text(encoding="utf-8-sig")):
        s = dict(s)
        s.setdefault("tags", [])
        s.setdefault("artists", split_list(s.get("artist", "")))
        if "editions" not in s and "qrCodeId" in s:
            v = by_sheet.get(s.get("category", ""))
            old_no = as_int(s["qrCodeId"])
            if v and v["oldRange"] is not None and old_no is not None:
                s["editions"] = [{"version": v["code"], "no": old_no - v["oldRange"]}]
        prev.setdefault(s["spotifyTrackUri"], s)
    return prev


def label(song) -> str:
    eds = ", ".join(f"{e['version']}-{e['no']}" for e in song.get("editions", []))
    return f"{eds or '?'} {song.get('artist')} – {song.get('title')}"


def diff_songs(prev, new):
    added = [s for u, s in new.items() if u not in prev]
    removed = [s for u, s in prev.items() if u not in new]
    changed = []
    for u, s in new.items():
        if u in prev:
            fields = [f for f in COMPARE_FIELDS if prev[u].get(f) != s.get(f)]
            if fields:
                changed.append((s, fields))
    return added, changed, removed


def print_list(title, items, limit=25):
    print(f"  {title}: {len(items)}")
    for text in items[:limit]:
        print(f"     {text}")
    if len(items) > limit:
        print(f"     … und {len(items) - limit} weitere")


# --------------------------------------------------------------------------
# Hauptprogramm
# --------------------------------------------------------------------------

def run(args) -> int:
    xlsx = Path(args.xlsx)
    if not xlsx.exists():
        raise Abbruch(f"Excel-Mappe '{xlsx}' nicht gefunden.")
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    versions = read_versions(wb)
    songs, issues, blocking = read_songs(wb, versions)

    order = {v["code"]: i for i, v in enumerate(versions)}
    result = sorted(songs.values(),
                    key=lambda s: (order[s["editions"][0]["version"]], s["editions"][0]["no"]))
    cards = {v["code"]: 0 for v in versions}
    for s in result:
        for e in s["editions"]:
            cards[e["version"]] += 1
    versions_json = [{"code": v["code"], "sheet": v["sheet"], "name": v["name"],
                      "style": v["style"], "description": v["description"],
                      "active": v["active"], "cardCount": cards[v["code"]]}
                     for v in versions]

    pruef = Path(args.pruef)
    pruef.parent.mkdir(parents=True, exist_ok=True)
    with open(pruef, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Art", "Version", "Blatt", "No", "Song", "Hinweis"])
        w.writerows(issues)

    n_err = sum(1 for i in issues if i[0] == FEHLER)
    n_warn = len(issues) - n_err
    out, out_versions = Path(args.out), Path(args.versions)

    if blocking:
        print(f"ABBRUCH: {blocking} Track(s) stehen mit abweichendem Jahr, Titel oder "
              f"Interpret in mehreren Versionen.")
        print(f"songs.json und versions.json wurden NICHT geschrieben. Details in {pruef}")
        print(f"{n_err} Fehler, {n_warn} Warnungen")
        return 1

    prev = load_previous(out, versions)
    added, changed, removed = diff_songs(prev, songs)

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    out_versions.parent.mkdir(parents=True, exist_ok=True)
    out_versions.write_text(json.dumps(versions_json, ensure_ascii=False, indent=2) + "\n",
                            encoding="utf-8")

    print("Änderungen gegenüber der bisherigen songs.json" + ("" if prev else " (keine vorhanden)"))
    print_list("neu", [label(s) for s in added])
    print_list("geändert", [f"{label(s)}: {', '.join(fields)}" for s, fields in changed])
    print_list("entfernt", [label(s) for s in removed])

    multi = [s for s in result if len(s["editions"]) > 1]
    print(f"\nSongs gesamt: {len(result)}")
    print("Karten je Version:")
    for v in versions_json:
        state = "" if v["active"] else "  (nicht aktiv)"
        print(f"  {v['code']}  {v['name']:<20} {v['cardCount']:>4}{state}")
    print_list("Tracks in mehreren Versionen", [label(s) for s in multi], limit=10)
    print(f"\n{n_err} Fehler, {n_warn} Warnungen -> {pruef}")
    if n_err:
        print("ACHTUNG – Zeilen mit Fehlern fehlen in songs.json, bitte Prüfliste ansehen.")
    print(f"-> {out}\n-> {out_versions}")
    return 0


def main():
    ap = argparse.ArgumentParser(description="Excel -> songs.json + versions.json")
    ap.add_argument("xlsx")
    ap.add_argument("--out", default="src/data/songs.json")
    ap.add_argument("--versions", default="src/data/versions.json")
    ap.add_argument("--pruef", default="ausgabe/pruefung/pruefliste.csv")
    args = ap.parse_args()
    try:
        sys.exit(run(args))
    except Abbruch as e:
        sys.exit(f"ABBRUCH: {e}")


if __name__ == "__main__":
    main()

    