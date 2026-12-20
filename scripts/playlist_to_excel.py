#!/usr/bin/env python3
"""
Hitster DIY – Import: Spotify-Playlist -> Importliste für Hitster.xlsx
=====================================================================

Liest eine eigene Spotify-Playlist und schreibt eine Importliste mit sauberen
Links, Interpret, Titel und Nummernvorschlag für eine Hitster-Version:

    ausgabe/import/<Datum>_<KÜRZEL>_import.xlsx

Hitster.xlsx wird NUR gelesen, nie geändert. Jahre und Songversionen prüfst du
selbst, dann kopierst du die Zeilen als Block ins Songblatt der Version und
führst wie gewohnt excel_to_songs.py aus.

Anmeldung bei Spotify:
  * Authorization Code mit PKCE, ohne Client Secret, einzige Berechtigung
    playlist-read-private.
  * Client ID aus --client-id, sonst aus der Umgebungsvariable
    SPOTIFY_CLIENT_ID, sonst aus .env.local (nur diese eine Zeile wird
    gelesen, das Secret nie).
  * Rückleitung an http://127.0.0.1:8888/callback – diese Adresse muss im
    Spotify-Dashboard deiner App unter „Redirect URIs“ stehen.
  * Ein kleiner Server lauscht nur auf 127.0.0.1:8888, prüft state, nimmt genau
    eine Rückleitung an und beendet sich danach (spätestens nach 3 Minuten).
  * Der Token liegt nur im Arbeitsspeicher und wird nie gespeichert oder
    ausgegeben.

Nummern (Regeln aus dem Gesamtkonzept):
  * höchste No im Songblatt der Version + 1, fortlaufend; Lücken werden nicht
    aufgefüllt; leeres Blatt -> 1, 2, 3 …
  * Track schon in einer anderen Version -> eigene Nummer, Hinweis
    „schon vorhanden in RT-7“
  * Track schon in dieser Version -> keine Nummer, Zeile grau markiert
  * Track doppelt in der Playlist -> nur der erste bekommt eine Nummer

Spalten der Importliste: zuerst genau die Spalten aus der Kopfzeile des
Songblatts (gleiche Reihenfolge, zum Einfügen als Block; Jahr bleibt leer),
dann die Hilfsspalten „Spotify-Jahr“, „schon vorhanden in“, „Hinweise“.
Hat das Songblatt noch keine Kopfzeile, gelten die Spalten des ersten
Songblatts aus dem Blatt „Versionen“.

Blatt „Versionen“ und Muster (Hitster.xlsx wird dabei NICHT geändert):
  * Steht das Kürzel im Blatt „Versionen“ und ist „Muster“ leer, schlägt das
    Skript ein Muster vor (--muster oder das erste noch ungenutzte Muster aus
    dem Druckskript). Du trägst es selbst ein.
  * Fehlt das Kürzel im Blatt „Versionen“, muss das (von Hand angelegte)
    Songblatt mit --blatt genannt werden. Das Skript erzeugt dann die fertige
    Zeile für das Blatt „Versionen“ (mit Muster, aktiv = nein) zum Einfügen.
  * Beides steht in der Konsole und im Blatt „Versionen-Zeile“ der Importliste.
  * Ein eingetragenes Muster wird nie überschrieben.

Abbruch mit Meldung, wenn: Kürzel nicht aus zwei Buchstaben, Kürzel fehlt im
Blatt „Versionen“ und --blatt fehlt, Songblatt fehlt, Playlist-Link ungültig,
Client ID fehlt oder hat das falsche Format, Anmeldung fehlschlägt oder
Spotify die Playlist nicht herausgibt (fremde Playlist, Fehler 429 …).

Installation (einmalig):   python -m pip install -r requirements.txt
Aufruf im Projektordner:
    python scripts/playlist_to_excel.py "https://open.spotify.com/playlist/<ID>" --version BO
    python scripts/playlist_to_excel.py "<Playlist-Link>" --version BO --muster tapete
    python scripts/playlist_to_excel.py "<Playlist-Link>" --version BO --blatt "Boomer" --name "Boomer-Edition"
    python scripts/playlist_to_excel.py "<Playlist-Link>" --version RT --client-id <32 Zeichen>

Optionen:
  --version    KÜRZEL der Hitster-Version (Pflicht), z. B. BO
  --client-id  Client ID deiner Spotify-App (sonst SPOTIFY_CLIENT_ID / .env.local)
  --muster     Muster-Vorschlag, falls im Blatt „Versionen“ noch keins steht
  --blatt      Songblatt, nur nötig, wenn das Kürzel im Blatt „Versionen“ fehlt
  --name       Anzeigename für die neue Zeile im Blatt „Versionen“ (Standard: Blattname)
  --excel      Hitster.xlsx               (Standard: Hitster.xlsx)
  --songs      songs.json                 (Standard: src/data/songs.json)
  --out        eigener Dateiname statt ausgabe/import/<Datum>_<KÜRZEL>_import.xlsx
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import html
import http.server
import json
import os
import re
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill
except ImportError:
    sys.exit("Bitte zuerst installieren:  python -m pip install -r requirements.txt")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from excel_to_songs import (  # noqa: E402  (gemeinsame Regeln aus Schritt 1)
    SUSPICIOUS_TITLE, TRACK_RE, VERSIONEN_BLATT, VERSIONEN_SPALTEN, Abbruch, as_int, cell,
    clean, find_header, read_versions,
)

try:
    from generate_print_sheets import STANDARD_STIL, STYLES
    MUSTER = list(STYLES)
except ImportError:  # reportlab fehlt – Muster trotzdem bekannt
    MUSTER, STANDARD_STIL = ["verlauf", "leder", "bubbles", "tapete"], "bubbles"

# --------------------------------------------------------------------------
# Einstellungen
# --------------------------------------------------------------------------

REDIRECT_HOST, REDIRECT_PORT = "127.0.0.1", 8888
REDIRECT_URI = f"http://{REDIRECT_HOST}:{REDIRECT_PORT}/callback"
SCOPE = "playlist-read-private"
AUTH_URL = "https://accounts.spotify.com/authorize"
TOKEN_URL = "https://accounts.spotify.com/api/token"
API = "https://api.spotify.com/v1"
LOGIN_TIMEOUT = 180       # Sekunden bis zum Abbruch der Anmeldung
REQUEST_TIMEOUT = 15      # Sekunden pro Anfrage an Spotify
PAGE_SIZE = 50            # Einträge pro Seite der Playlist

CLIENT_ID_RE = re.compile(r"[0-9a-f]{32}")
CODE_RE = re.compile(r"[A-Z]{2}")
PLAYLIST_ID_RE = re.compile(r"[A-Za-z0-9]{22}")
TRACK_URI_RE = re.compile(r"spotify:track:([A-Za-z0-9]{22})")

HILFSSPALTEN = ["Spotify-Jahr", "schon vorhanden in", "Hinweise"]
STANDARD_SPALTEN = ["No", "Interpret", "Titel", "Jahr", "Link", "Tags"]

AUSGABE = Path("ausgabe") / "import"


class Fehler(Exception):
    """Abbruch mit verständlicher Meldung."""


# --------------------------------------------------------------------------
# Eingaben prüfen
# --------------------------------------------------------------------------

def parse_playlist_id(link: str) -> str:
    """Playlist-ID aus einem open.spotify.com-Link oder spotify:playlist:<ID>."""
    link = link.strip()
    m = re.fullmatch(r"spotify:playlist:([A-Za-z0-9]{22})", link)
    if m:
        return m.group(1)
    url = urllib.parse.urlparse(link)
    if url.scheme != "https" or url.hostname != "open.spotify.com":
        raise Fehler("Playlist-Link muss mit https://open.spotify.com/playlist/ beginnen "
                     "(Kurzlinks spotify.link vorher im Browser öffnen und den langen Link kopieren).")
    parts = [p for p in url.path.split("/") if p]
    if parts and parts[0].startswith("intl-"):
        parts = parts[1:]
    if len(parts) != 2 or parts[0] != "playlist" or not PLAYLIST_ID_RE.fullmatch(parts[1]):
        raise Fehler("Das ist kein Link auf eine Playlist (erwartet "
                     "https://open.spotify.com/playlist/<22 Zeichen>).")
    return parts[1]


def read_client_id(option: str | None) -> str:
    """Client ID aus Option, Umgebungsvariable oder .env.local (nur diese Zeile)."""
    source, value = "--client-id", option
    if not value:
        source, value = "Umgebungsvariable SPOTIFY_CLIENT_ID", os.environ.get("SPOTIFY_CLIENT_ID")
    if not value:
        env = Path(".env.local")
        if env.exists():
            for line in env.read_text(encoding="utf-8-sig").splitlines():
                key, sep, val = line.partition("=")
                if sep and key.strip() == "SPOTIFY_CLIENT_ID":
                    source, value = ".env.local", val.strip().strip('"').strip("'")
                    break
    if not value:
        raise Fehler("Keine Client ID gefunden. Mit --client-id angeben oder "
                     "SPOTIFY_CLIENT_ID in .env.local eintragen.")
    value = value.strip().lower()
    if not CLIENT_ID_RE.fullmatch(value):
        raise Fehler(f"Client ID aus {source} hat das falsche Format "
                     f"(genau 32 Zeichen, nur 0–9 und a–f).")
    return value


# --------------------------------------------------------------------------
# Excel und songs.json lesen (nur lesen!)
# --------------------------------------------------------------------------

def sheet_rows(ws):
    """Kopfzeile, Spaltenindex und Datenzeilen eines Songblatts (None, {}, [] wenn leer)."""
    rows = list(ws.iter_rows(values_only=True))
    hdr_idx, col = find_header(rows, ["No", "Link"])
    if hdr_idx is None:
        return None, {}, []
    header = [clean(v) for v in rows[hdr_idx]]
    return header, col, rows[hdr_idx + 1:]


def track_id_of(link) -> str | None:
    m = TRACK_RE.search(str(link or ""))
    return m.group(1) if m else None


def read_excel(path: Path, code: str, blatt_opt: str | None, name_opt: str | None,
               muster_opt: str | None) -> dict:
    """Alles, was der Import aus Hitster.xlsx braucht. Bricht bei fehlenden Angaben ab."""
    if not path.exists():
        raise Fehler(f"Excel-Mappe '{path}' nicht gefunden.")
    try:
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    except PermissionError:
        raise Fehler(f"'{path}' ist gesperrt – bitte in Excel schließen.") from None
    try:
        versions = read_versions(wb)
    except Abbruch as e:
        raise Fehler(str(e)) from None

    by_code = {v["code"]: v for v in versions}
    version = by_code.get(code)
    new_row = None
    if version is None:
        if not blatt_opt:
            raise Fehler(f"Kürzel {code} fehlt im Blatt „{VERSIONEN_BLATT}“. Entweder dort eine "
                         f"Zeile ergänzen (Blatt | {code} | Anzeigename | Muster | Beschreibung | "
                         f"aktiv) oder mit --blatt \"<Name des Songblatts>\" aufrufen, dann "
                         f"erzeugt das Skript die Zeile zum Einfügen.")
        sheet = blatt_opt.strip()
        other = next((v for v in versions if v["sheet"] == sheet), None)
        if other:
            raise Fehler(f"Blatt „{sheet}“ gehört im Blatt „{VERSIONEN_BLATT}“ schon zur Version "
                         f"{other['code']}.")
        version = {"code": code, "sheet": sheet, "name": (name_opt or sheet).strip(),
                   "style": "", "description": "", "active": False}
        new_row = True
    elif blatt_opt and blatt_opt.strip() != version["sheet"]:
        raise Fehler(f"Version {code} gehört laut Blatt „{VERSIONEN_BLATT}“ zum Blatt "
                     f"„{version['sheet']}“, nicht zu „{blatt_opt}“.")

    if version["sheet"] not in wb.sheetnames:
        raise Fehler(f"Songblatt „{version['sheet']}“ für Version {code} fehlt in der Excel. "
                     f"Bitte ein vorhandenes Songblatt kopieren (Rechtsklick auf den Reiter → "
                     f"„Verschieben/Kopieren“ → „Kopie erstellen“), umbenennen und die "
                     f"Songzeilen löschen.")

    # Muster: nie überschreiben, nur vorschlagen
    if muster_opt and muster_opt not in MUSTER:
        raise Fehler(f"Muster „{muster_opt}“ gibt es nicht. Vorhanden: {', '.join(MUSTER)}.")
    muster_note = None
    if version["style"]:
        if muster_opt and muster_opt != version["style"]:
            muster_note = (f"Version {code} hat schon das Muster „{version['style']}“ – "
                           f"--muster {muster_opt} wird ignoriert.")
    else:
        used = {v["style"] for v in versions if v["style"]}
        free = [m for m in MUSTER if m not in used]
        vorschlag = muster_opt or (free[0] if free else STANDARD_STIL)
        version = {**version, "style": vorschlag}
        if not new_row:
            muster_note = (f"Im Blatt „{VERSIONEN_BLATT}“ ist für {code} kein Muster eingetragen. "
                           f"Bitte in der Spalte „Muster“ „{vorschlag}“ eintragen.")

    # Songblatt der Version
    header, col, rows = sheet_rows(wb[version["sheet"]])
    header_note = None
    if header is None:
        template = None
        for v in versions:
            if v["sheet"] in wb.sheetnames and v["sheet"] != version["sheet"]:
                template, _, _ = sheet_rows(wb[v["sheet"]])
                if template:
                    break
        columns = [h for h in (template or STANDARD_SPALTEN) if h]
        header_note = (f"Songblatt „{version['sheet']}“ hat noch keine Kopfzeile. Bitte die "
                       f"Kopfzeile ({', '.join(columns)}) ab Zeile 4 wie in den anderen "
                       f"Songblättern anlegen – am einfachsten ein Songblatt kopieren.")
    else:
        columns = [h for h in header if h]

    max_no, in_version = 0, {}
    for row in rows:
        no = as_int(cell(row, col.get("No")))
        if no is not None:
            max_no = max(max_no, no)
        tid = track_id_of(cell(row, col.get("Link")))
        if tid and no is not None:
            in_version.setdefault(tid, no)

    # Alle Songblätter: wo steht ein Track schon (für „schon vorhanden in“)?
    elsewhere: dict[str, list[dict]] = {}
    names: dict[tuple, list[str]] = {}
    for v in versions:
        if v["sheet"] not in wb.sheetnames:
            continue
        hdr, c, data = sheet_rows(wb[v["sheet"]])
        if hdr is None:
            continue
        for row in data:
            tid = track_id_of(cell(row, c.get("Link")))
            no = as_int(cell(row, c.get("No")))
            if not tid or no is None:
                continue
            entry = {"card": f"{v['code']}-{no}", "code": v["code"],
                     "title": clean(cell(row, c.get("Titel"))),
                     "artist": clean(cell(row, c.get("Interpret"))),
                     "year": as_int(cell(row, c.get("Jahr")))}
            elsewhere.setdefault(tid, []).append(entry)
            names.setdefault((entry["artist"].lower(), entry["title"].lower()), []).append(tid)
    wb.close()

    return {"version": version, "versions": versions, "new_row": new_row,
            "muster_note": muster_note, "header_note": header_note, "columns": columns,
            "max_no": max_no, "in_version": in_version, "elsewhere": elsewhere, "names": names}


def merge_songs_json(path: Path, info: dict) -> None:
    """Ergänzt „schon vorhanden in“ um Einträge aus songs.json (falls Excel älter ist)."""
    if not path.exists():
        return
    try:
        songs = json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError:
        print(f"Hinweis: {path} ist kein gültiges JSON – wird ignoriert.", file=sys.stderr)
        return
    code = info["version"]["code"]
    for s in songs:
        m = TRACK_URI_RE.fullmatch(str(s.get("spotifyTrackUri", "")))
        if not m:
            continue
        tid = m.group(1)
        known = {e["card"] for e in info["elsewhere"].get(tid, [])}
        for e in s.get("editions", []):
            card = f"{e.get('version')}-{e.get('no')}"
            if card in known:
                continue
            entry = {"card": card, "code": e.get("version"), "title": s.get("title", ""),
                     "artist": s.get("artist", ""), "year": s.get("year")}
            info["elsewhere"].setdefault(tid, []).append(entry)
            key = (entry["artist"].lower(), entry["title"].lower())
            info["names"].setdefault(key, []).append(tid)
            if e.get("version") == code and isinstance(e.get("no"), int):
                info["in_version"].setdefault(tid, e["no"])


# --------------------------------------------------------------------------
# Anmeldung bei Spotify (PKCE, lokaler Callback-Server)
# --------------------------------------------------------------------------

def pkce_pair() -> tuple[str, str]:
    """code_verifier (64 Zeichen) und code_challenge (SHA-256, Base64url)."""
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
    verifier = "".join(secrets.choice(alphabet) for _ in range(64))
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def wait_for_callback(state: str, timeout: float = LOGIN_TIMEOUT,
                      open_url: str | None = None) -> str:
    """Lokaler Server auf 127.0.0.1:8888: nimmt genau eine Rückleitung an, liefert den Code."""
    result: dict[str, str] = {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802 (Name vorgegeben)
            url = urllib.parse.urlparse(self.path)
            if url.path != "/callback":
                self._page(404, "Nicht gefunden.")
                return
            q = urllib.parse.parse_qs(url.query)
            got_state = (q.get("state") or [""])[0]
            if not secrets.compare_digest(got_state, state):
                result["error"] = "state stimmt nicht überein – Anmeldung abgebrochen."
            elif "error" in q:
                result["error"] = f"Spotify meldet: {q['error'][0]}"
            elif q.get("code"):
                result["code"] = q["code"][0]
            else:
                result["error"] = "Spotify hat keinen Code geschickt."
            ok = "code" in result
            self._page(200 if ok else 400,
                       "Anmeldung erfolgreich – du kannst dieses Fenster schließen."
                       if ok else "Anmeldung fehlgeschlagen – Details im Terminal.")

        def _page(self, status: int, text: str):
            body = (f"<!doctype html><meta charset='utf-8'><title>YearWeGo Import</title>"
                    f"<p style='font-family:sans-serif'>{html.escape(text)}</p>").encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):  # keine Logs (die Adresse enthält den Code)
            pass

    try:
        server = http.server.HTTPServer((REDIRECT_HOST, REDIRECT_PORT), Handler)
    except OSError:
        raise Fehler(f"Port {REDIRECT_PORT} ist belegt. Läuft das Skript schon in einem "
                     f"anderen Fenster? Dieses schließen und erneut starten.") from None
    deadline = time.monotonic() + timeout
    try:
        if open_url:
            print("Browser öffnet sich für die Spotify-Anmeldung. Falls nicht, diese Adresse "
                  "öffnen:\n  " + open_url)
            webbrowser.open(open_url)
        while not result:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise Fehler("Keine Anmeldung innerhalb von 3 Minuten – abgebrochen.")
            server.timeout = remaining
            server.handle_request()
    finally:
        server.server_close()
    if "error" in result:
        raise Fehler(result["error"])
    return result["code"]


def http_json(req: urllib.request.Request, what: str) -> dict:
    """Anfrage ausführen und JSON liefern; Fehler als verständliche Meldung."""
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        status = e.code
        if status == 429:
            wait = e.headers.get("Retry-After", "")
            raise Fehler(f"{what}: zu viele Anfragen an Spotify (429)."
                         + (f" Bitte {wait} Sekunden warten" if wait.isdigit() else
                            " Bitte kurz warten") + " und erneut starten.") from None
        if status == 403:
            raise Fehler(f"{what}: Spotify verweigert den Zugriff (403). Im Development Mode "
                         f"gibt Spotify nur eigene oder gemeinsam bearbeitete Playlists heraus – "
                         f"Playlist in der Spotify-App in eine eigene kopieren. Oder: Dein Konto "
                         f"fehlt im User Management der App.") from None
        if status == 404:
            raise Fehler(f"{what}: nicht gefunden (404). Ist die Playlist gelöscht oder "
                         f"privat bei jemand anderem?") from None
        if status in (400, 401):
            raise Fehler(f"{what}: Spotify lehnt die Anfrage ab ({status}). Client ID und "
                         f"Redirect URI {REDIRECT_URI} im Dashboard prüfen.") from None
        raise Fehler(f"{what}: Spotify-Fehler {status}. Bitte später erneut versuchen.") from None
    except urllib.error.URLError as e:
        raise Fehler(f"{what}: keine Verbindung zu Spotify ({e.reason}).") from None
    except TimeoutError:
        raise Fehler(f"{what}: Spotify antwortet nicht (Zeitlimit).") from None
    except json.JSONDecodeError:
        raise Fehler(f"{what}: unerwartete Antwort von Spotify.") from None


def login(client_id: str) -> str:
    """Anmeldung per PKCE; liefert den Access Token (nur im Arbeitsspeicher)."""
    verifier, challenge = pkce_pair()
    state = secrets.token_urlsafe(24)
    url = AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": client_id, "response_type": "code", "redirect_uri": REDIRECT_URI,
        "scope": SCOPE, "state": state, "code_challenge_method": "S256",
        "code_challenge": challenge,
    })
    code = wait_for_callback(state, open_url=url)
    body = urllib.parse.urlencode({
        "grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT_URI,
        "client_id": client_id, "code_verifier": verifier,
    }).encode("ascii")
    req = urllib.request.Request(TOKEN_URL, data=body, method="POST", headers={
        "Content-Type": "application/x-www-form-urlencoded"})
    data = http_json(req, "Anmeldung")
    token = data.get("access_token")
    if not isinstance(token, str) or not token:
        raise Fehler("Anmeldung: Spotify hat keinen Token geschickt.")
    return token


# --------------------------------------------------------------------------
# Playlist lesen
# --------------------------------------------------------------------------

def api_get(token: str, path: str, params: dict, what: str) -> dict:
    url = f"{API}{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}",
                                               "Accept": "application/json"})
    return http_json(req, what)


def fetch_playlist(token: str, playlist_id: str, get=api_get) -> tuple[str, list[dict], int]:
    """Name, Tracks (in Playlist-Reihenfolge) und Anzahl aussortierter Einträge."""
    try:
        name = get(token, f"/playlists/{playlist_id}", {"fields": "name"}, "Playlist").get("name")
    except Fehler as e:
        if "403" in str(e) or "404" in str(e):
            raise
        name = None
    tracks, skipped, offset = [], 0, 0
    while True:
        page = get(token, f"/playlists/{playlist_id}/items",
                   {"limit": PAGE_SIZE, "offset": offset}, "Playlist lesen")
        items = page.get("items") or []
        for entry in items:
            track = (entry.get("item") or entry.get("track")) if isinstance(entry, dict) else None
            if (not isinstance(track, dict) or track.get("type") != "track"
                    or track.get("is_local") or entry.get("is_local")):
                skipped += 1
                continue
            m = TRACK_URI_RE.fullmatch(str(track.get("uri", "")))
            title = clean(track.get("name"))
            artists = [clean(a.get("name")) for a in track.get("artists") or []
                       if isinstance(a, dict) and clean(a.get("name"))]
            if not m or not title or not artists:
                skipped += 1
                continue
            album = track.get("album") or {}
            ym = re.match(r"(\d{4})", str(album.get("release_date", "")))
            year = int(ym.group(1)) if ym and int(ym.group(1)) > 0 else None
            tracks.append({"id": m.group(1), "title": title, "artists": artists,
                           "year": year, "album_type": album.get("album_type")})
        print(f"  {offset + len(items)} von {page.get('total', '?')} Einträgen gelesen")
        if not page.get("next") or not items:
            break
        offset += len(items)
    return name or "(ohne Namen)", tracks, skipped


# --------------------------------------------------------------------------
# Nummern und Hinweise
# --------------------------------------------------------------------------

def plan_rows(tracks: list[dict], info: dict, this_year: int) -> list[dict]:
    """Nummernvorschlag und Hinweise je Track nach den Regeln aus dem Konzept."""
    code = info["version"]["code"]
    next_no = info["max_no"] + 1
    first_pos: dict[str, int] = {}
    rows = []
    for pos, t in enumerate(tracks, start=1):
        artist = ", ".join(t["artists"])
        hints, no, mark = [], None, False
        other = [e for e in info["elsewhere"].get(t["id"], []) if e["code"] != code]
        if t["id"] in info["in_version"]:
            mark = True
            hints.append(f"bereits in dieser Version ({code}-{info['in_version'][t['id']]}) "
                         f"– nicht übernehmen")
        elif t["id"] in first_pos:
            mark = True
            hints.append(f"doppelt in der Playlist (wie Zeile {first_pos[t['id']] + 1}) "
                         f"– nicht übernehmen")
        else:
            no = next_no
            next_no += 1
            first_pos[t["id"]] = pos
        if other and not mark:
            e = other[0]
            hints.append(f"Interpret, Titel und Jahr müssen gleich sein wie in {e['card']}: "
                         f"„{e['artist']} – {e['title']}“, {e['year']}")
        y = t["year"]
        if y is None:
            hints.append("Spotify liefert kein Jahr")
        elif y < 1900 or y > this_year:
            hints.append(f"Spotify-Jahr {y} unplausibel")
        elif y == this_year:
            hints.append("aktuelles Jahr – Neuauflage/Remaster?")
        if t["album_type"] == "compilation":
            hints.append("Compilation – Jahr der Zusammenstellung?")
        if SUSPICIOUS_TITLE.search(t["title"]):
            hints.append("Titel mit Zusatz (Remaster/Live/Version/…)")
        same = [tid for tid in info["names"].get((artist.lower(), t["title"].lower()), [])
                if tid != t["id"]]
        if same:
            cards = sorted({e["card"] for tid in same for e in info["elsewhere"].get(tid, [])})
            hints.append("gleicher Interpret und Titel wie " + ", ".join(cards)
                         + ", aber anderer Spotify-Track")
        rows.append({
            "No": no, "Interpret": artist, "Titel": t["title"], "Jahr": None,
            "Link": f"https://open.spotify.com/track/{t['id']}", "Tags": None,
            "Spotify-Jahr": y,
            "schon vorhanden in": ", ".join(sorted({e["card"] for e in other})) or None,
            "Hinweise": "; ".join(hints) or None, "mark": mark,
        })
    return rows


# --------------------------------------------------------------------------
# Importliste schreiben
# --------------------------------------------------------------------------

def free_path(folder: Path, stem: str) -> Path:
    """Nie etwas überschreiben: bei gleichem Namen _v2, _v3 … anhängen."""
    folder.mkdir(parents=True, exist_ok=True)
    path, n = folder / f"{stem}.xlsx", 2
    while path.exists():
        path, n = folder / f"{stem}_v{n}.xlsx", n + 1
    return path


def write_import(path: Path, rows: list[dict], info: dict, notes: list[str]) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Import"
    columns = info["columns"] + HILFSSPALTEN
    ws.append(columns)
    bold = Font(bold=True)
    help_fill = PatternFill("solid", fgColor="DDEBF7")    # Hilfsspalten: nicht mitkopieren
    year_fill = PatternFill("solid", fgColor="FFF2CC")    # Jahr: nach Prüfung eintragen
    grey = PatternFill("solid", fgColor="D9D9D9")         # nicht übernehmen
    for i, name in enumerate(columns, start=1):
        c = ws.cell(row=1, column=i)
        c.font = bold
        if name in HILFSSPALTEN:
            c.fill = help_fill
    for r in rows:
        ws.append([r.get(name) for name in columns])
        line = ws.max_row
        for i, name in enumerate(columns, start=1):
            if r["mark"]:
                ws.cell(row=line, column=i).fill = grey
            elif name == "Jahr":
                ws.cell(row=line, column=i).fill = year_fill
    widths = {"No": 6, "Interpret": 32, "Titel": 40, "Jahr": 8, "Link": 56, "Tags": 14,
              "Spotify-Jahr": 13, "schon vorhanden in": 20, "Hinweise": 80}
    for i, name in enumerate(columns, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = widths.get(name, 14)
    ws.freeze_panes = "A2"

    v = info["version"]
    if info["new_row"] or notes:
        wv = wb.create_sheet("Versionen-Zeile")
        if info["new_row"]:
            wv.append([f"Diese Zeile im Blatt „{VERSIONEN_BLATT}“ von Hitster.xlsx ergänzen "
                       f"(aktiv auf „ja“ setzen, sobald die Songs eingetragen sind):"])
            wv.append(VERSIONEN_SPALTEN + ["Alter Nummernkreis"])
            wv.append([v["sheet"], v["code"], v["name"], v["style"], "", "nein", None])
            for c in wv[2]:
                c.font = bold
            wv.append([])
        for note in notes:
            wv.append([note])
        wv.column_dimensions["A"].width = 30
    wb.save(path)


# --------------------------------------------------------------------------
# Hauptprogramm
# --------------------------------------------------------------------------

def run(args) -> int:
    code = args.version.strip().upper()
    if not CODE_RE.fullmatch(code):
        raise Fehler(f"Kürzel „{args.version}“ muss aus zwei Buchstaben bestehen, z. B. BO.")
    playlist_id = parse_playlist_id(args.playlist)
    info = read_excel(Path(args.excel), code, args.blatt, args.name, args.muster)
    merge_songs_json(Path(args.songs), info)
    client_id = read_client_id(args.client_id)

    token = login(client_id)
    print("Angemeldet. Lese Playlist …")
    name, tracks, skipped = fetch_playlist(token, playlist_id)
    del token  # nur so lange wie nötig im Arbeitsspeicher

    if not tracks:
        raise Fehler("Die Playlist enthält keine übernehmbaren Songs.")
    rows = plan_rows(tracks, info, dt.date.today().year)

    notes = [n for n in (info["muster_note"], info["header_note"]) if n]
    v = info["version"]
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
    else:
        out = free_path(AUSGABE, f"{dt.date.today().isoformat()}_{code}_import")
    write_import(out, rows, info, notes)

    numbered = [r for r in rows if r["No"] is not None]
    marked = [r for r in rows if r["mark"]]
    hinted = [r for r in rows if r["Hinweise"] and not r["mark"]]
    print(f"\nPlaylist: {name}")
    aussortiert = f"{skipped} Eintrag" if skipped == 1 else f"{skipped} Einträge"
    print(f"  Songs gelesen:           {len(tracks)}" + (f" ({aussortiert} aussortiert: "
                                                       f"Podcasts, lokale Dateien …)" if skipped else ""))
    if numbered:
        print(f"  Nummernvorschlag:        {code}-{numbered[0]['No']} … {code}-{numbered[-1]['No']}"
              f" ({len(numbered)} Songs, höchste No im Blatt bisher: {info['max_no']})")
    print(f"  nicht übernehmen:        {len(marked)} (schon in {code} oder doppelt, grau markiert)")
    print(f"  schon in anderer Version: {sum(1 for r in rows if r['schon vorhanden in'])}")
    print(f"  mit Hinweis:             {len(hinted)}")
    if info["new_row"]:
        print(f"\nIm Blatt „{VERSIONEN_BLATT}“ fehlt {code}. Diese Zeile bitte von Hand ergänzen:")
        print(f"  {v['sheet']} | {code} | {v['name']} | {v['style']} | | nein")
        print("  (steht auch im Blatt „Versionen-Zeile“ der Importliste)")
    for note in notes:
        print(f"\nHinweis: {note}")
    print(f"\n-> {out}")
    print(f"Jetzt: Jahre prüfen und in die gelbe Spalte „Jahr“ eintragen, die Spalten "
          f"{info['columns'][0]} bis {info['columns'][-1]} der nicht grauen Zeilen ins Blatt "
          f"„{v['sheet']}“ kopieren, dann excel_to_songs.py ausführen.")
    return 0


def main():
    ap = argparse.ArgumentParser(description="Spotify-Playlist -> Importliste für Hitster.xlsx")
    ap.add_argument("playlist", help="Playlist-Link (https://open.spotify.com/playlist/…)")
    ap.add_argument("--version", required=True, metavar="KÜRZEL", help="z. B. BO")
    ap.add_argument("--client-id", help="Client ID (sonst SPOTIFY_CLIENT_ID / .env.local)")
    ap.add_argument("--muster", choices=MUSTER, help="Muster-Vorschlag, falls noch keins eingetragen")
    ap.add_argument("--blatt", help="Songblatt, wenn das Kürzel im Blatt „Versionen“ fehlt")
    ap.add_argument("--name", help="Anzeigename für eine neue Zeile im Blatt „Versionen“")
    ap.add_argument("--excel", default="Hitster.xlsx")
    ap.add_argument("--songs", default="src/data/songs.json")
    ap.add_argument("--out", help="eigener Dateiname (sonst ausgabe/import/…)")
    args = ap.parse_args()
    try:
        sys.exit(run(args))
    except Fehler as e:
        sys.exit(f"ABBRUCH: {e}")
    except KeyboardInterrupt:
        sys.exit("\nAbgebrochen.")


if __name__ == "__main__":
    main()