#!/usr/bin/env python3
"""
Hitster DIY – Schritt 1: Excel -> songs.json (inkrementell)
==========================================================

Liest alle Blätter der Excel-Mappe (Spalten: No, Interpret, Titel, Jahr, Link)
und ergänzt src/data/songs.json:

  * Songs, deren No schon in songs.json steht, werden übersprungen
    (bestehende Einträge bleiben unverändert).
  * Nur neue Songs werden hinzugefügt.
  * Weicht ein bestehender Song von der Excel ab (z. B. Jahr korrigiert),
    gibt es einen Hinweis. Mit --aktualisieren werden solche Songs
    mit den Excel-Werten überschrieben.

Zusätzlich entsteht ausgabe/pruefung/pruefliste.csv mit unvollständigen oder verdächtigen Zeilen.

Installation (einmalig):   pip install openpyxl
Aufruf im Projektordner:
    python scripts/excel_to_songs.py Hitster.xlsx
    python scripts/excel_to_songs.py Hitster.xlsx --aktualisieren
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
    sys.exit("Bitte zuerst installieren:  pip install openpyxl")

REQUIRED = ["No", "Interpret", "Titel", "Jahr", "Link"]
FIELDS = ["spotifyTrackUri", "title", "artist", "artists", "year", "category"]
SUSPICIOUS_TITLE = re.compile(r"remaster|live|version|edit|mix|\?", re.I)
TRACK_RE = re.compile(r"track[:/]([A-Za-z0-9]{22})")


def split_artists(text) -> list[str]:
    """Mehrere Interpreten stehen in der Excel durch Komma getrennt."""
    return [" ".join(a.split()) for a in str(text).split(",") if a.strip()]


def read_excel(path: Path):
    """Alle gültigen Songs + Hinweise aus der Mappe lesen."""
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    this_year = dt.date.today().year
    songs, issues = [], []
    seen_no, seen_track = {}, {}

    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        hdr_idx = next((i for i, r in enumerate(rows[:20])
                        if r and "No" in [str(v).strip() for v in r if v]
                        and "Link" in [str(v).strip() for v in r if v]), None)
        if hdr_idx is None:
            continue
        hdr = [str(v).strip() if v else "" for v in rows[hdr_idx]]
        missing_cols = [c for c in REQUIRED if c not in hdr]
        if missing_cols:
            issues.append([ws.title, "", "", f"Spalten fehlen: {missing_cols}"])
            continue
        col = {name: hdr.index(name) for name in REQUIRED}

        for row in rows[hdr_idx + 1:]:
            no, artist, title, year, link = (row[col[c]] if col[c] < len(row) else None
                                             for c in REQUIRED)
            if not any([artist, title, link]):
                continue  # leere, vorbereitete Zeile

            def issue(msg):
                issues.append([ws.title, no, f"{artist} – {title}", msg])

            empty = [c for c, v in zip(REQUIRED, (no, artist, title, year, link)) if not v]
            if empty:
                issue(f"unvollständig, fehlt: {', '.join(empty)} – übersprungen")
                continue
            m = TRACK_RE.search(str(link))
            if not m:
                issue("Link ist kein Spotify-Track-Link – übersprungen")
                continue
            try:
                year = int(year)
            except (TypeError, ValueError):
                issue(f"Jahr '{year}' ist keine Zahl – übersprungen")
                continue

            qr_id = str(int(no)) if isinstance(no, (int, float)) else str(no).strip()
            uri = f"spotify:track:{m.group(1)}"
            if qr_id in seen_no:
                issue(f"No {qr_id} doppelt (auch in {seen_no[qr_id]}) – übersprungen")
                continue
            if uri in seen_track:
                issue(f"gleicher Spotify-Track wie No {seen_track[uri]}")
            seen_no[qr_id] = ws.title
            seen_track[uri] = qr_id

            if year < 1900 or year > this_year:
                issue(f"Jahr {year} unplausibel")
            elif year == this_year:
                issue(f"Jahr {year} – wirklich neu, oder Neuauflage/Remaster?")
            if SUSPICIOUS_TITLE.search(str(title)):
                issue("Titel enthält Zusatz (Remaster/Live/Version/…) – so drucken?")

            artists = split_artists(artist)
            songs.append({
                "qrCodeId": qr_id,
                "spotifyTrackUri": uri,
                "title": " ".join(str(title).split()),
                "artist": ", ".join(artists),
                "artists": artists,
                "year": year,
                "category": ws.title,
            })
    return songs, issues


def sort_key(song):
    q = song["qrCodeId"]
    return (0, int(q), "") if q.isdigit() else (1, 0, q)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--out", default="src/data/songs.json")
    ap.add_argument("--pruef", default="ausgabe/pruefung/pruefliste.csv")
    ap.add_argument("--aktualisieren", action="store_true",
                    help="bestehende Songs mit geänderten Excel-Werten überschreiben")
    args = ap.parse_args()

    excel_songs, issues = read_excel(Path(args.xlsx))

    out = Path(args.out)
    existing = []
    if out.exists() and out.read_text(encoding="utf-8-sig").strip():
        existing = json.loads(out.read_text(encoding="utf-8-sig"))
    by_id = {s["qrCodeId"]: s for s in existing}
    for s in existing:  # ältere Einträge um die Interpreten-Liste ergänzen
        s.setdefault("artists", split_artists(s.get("artist", "")))

    added, changed, updated = [], [], []
    for song in excel_songs:
        old = by_id.get(song["qrCodeId"])
        if old is None:
            by_id[song["qrCodeId"]] = song
            added.append(song)
            continue
        diffs = [f for f in FIELDS if old.get(f) != song.get(f)]
        if diffs:
            if args.aktualisieren:
                old.update(song)
                updated.append(song["qrCodeId"])
            else:
                changed.append((song["qrCodeId"], song["title"], diffs))

    excel_ids = {s["qrCodeId"] for s in excel_songs}
    orphans = [s for s in by_id.values() if s["qrCodeId"] not in excel_ids]
    result = sorted(by_id.values(), key=sort_key)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    Path(args.pruef).parent.mkdir(parents=True, exist_ok=True)
    with open(args.pruef, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Blatt", "No", "Song", "Hinweis"])
        w.writerows(issues)

    print(f"Excel: {len(excel_songs)} gültige Songs")
    print(f"  neu hinzugefügt:   {len(added)}")
    print(f"  schon vorhanden:   {len(excel_songs) - len(added)} (übersprungen)")
    if updated:
        print(f"  aktualisiert:      {len(updated)} ({', '.join(updated)})")
    if changed:
        print(f"  in Excel geändert: {len(changed)} – NICHT übernommen "
              f"(mit --aktualisieren übernehmen):")
        for qid, title, diffs in changed:
            print(f"     No {qid} {title}: {', '.join(diffs)}")
    if orphans:
        print(f"  ACHTUNG – {len(orphans)} Song(s) in songs.json, aber nicht (mehr) in "
              f"der Excel (bitte von Hand aus songs.json löschen, falls nicht gewollt):")
        for s in orphans:
            print(f"     No {s['qrCodeId']} {s.get('artist')} – {s.get('title')}")
    print(f"songs.json enthält jetzt {len(result)} Songs -> {out}")
    print(f"{len(issues)} Hinweise -> {args.pruef}")


if __name__ == "__main__":
    main()