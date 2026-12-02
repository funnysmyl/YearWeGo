# YearWeGo – Hitster DIY 🎵

Ein selbstgebautes Musik-Quiz nach dem Vorbild von **Hitster**:
Physische Karten mit QR-Code → mit dem Handy scannen → Song läuft sofort über
Spotify → Jahr raten → Karte umdrehen (Interpret, Jahr, Titel).

Das Projekt besteht aus **zwei Teilen**:

| Teil | Wozu | Technik |
|---|---|---|
| **Web-App „YearWeGo“** | Karte scannen, Song über Spotify abspielen, nächste Karte | Next.js 16, React 19, Tailwind CSS 4, Spotify Web Playback SDK, html5-qrcode, gehostet auf Vercel |
| **Druck-Werkzeuge** | Songliste pflegen und druckfertige Karten (PDF) erzeugen | 2 Python-Skripte im Ordner `scripts/` |

> **Kurz gesagt, wie alles zusammenhängt:**
> `Hitster.xlsx` (deine Songliste) → **Schritt 1** → `src/data/songs.json` (Datenbank der App)
> `songs.json` → **Schritt 2** → `ausgabe/druck/<Datum>_Druck_….pdf` (geht zur Druckerei)
> Die QR-Codes erzeugt Schritt 2 **selbst** aus dem Spotify-Link in der Excel. Von Hand musst du nur noch die Excel pflegen.

---

## Inhaltsverzeichnis

1. [Projektstruktur](#1-projektstruktur)
2. [Neuer Rechner: einmalige Einrichtung](#2-einmalige-einrichtung)
3. [Web-App lokal starten](#3-web-app-lokal-starten)
4. [Web-App online & aufs Handy (Vercel)](#4-web-app-online--aufs-handy-vercel)
5. [So funktioniert die App](#5-so-funktioniert-die-app)
6. [Karten erstellen – Schritt 1: Excel → songs.json](#6-karten-erstellen--schritt-1-excel--songsjson)
7. [Karten erstellen – Schritt 2: Druck-PDF](#7-karten-erstellen--schritt-2-druck-pdf)
8. [Neue Songs hinzufügen (Routine)](#8-neue-songs-hinzufügen)
9. [Für andere: das Spiel selbst nachbauen](#9-für-andere-das-spiel-selbst-nachbauen)
10. [In der Druckerei](#10-in-der-druckerei)
11. [Referenz: QR-Codes, Farben, Optionen](#11-referenz-qr-codes-farben-optionen)
12. [Fehlerbehebung](#12-fehlerbehebung)
13. [Projektstand & offene Punkte](#13-projektstand--offene-punkte)

---

## 1. Projektstruktur

```
hitster-diy/
├─ Hitster.xlsx                 ← Songliste (Quelle der Wahrheit)
├─ gedruckt.json                ← welche Karten schon gedruckt wurden (automatisch, ins Git!)
├─ requirements.txt             ← Python-Pakete für die Druck-Skripte
├─ AGENTS.md                    ← Hinweise für KI-Assistenten (wird von `next dev` gepflegt)
├─ ausgabe/                     ← ALLES, was die Skripte erzeugen (darf jederzeit gelöscht werden)
│  ├─ druck/                    ← PDFs für die Druckerei + Inhaltsliste (.csv) je PDF
│  ├─ test/                     ← Testbögen
│  ├─ vorschau/                 ← Farb-/Stil-Übersicht
│  ├─ pruefung/                 ← pruefliste.csv, fehlende_qr.txt
│  └─ qr-bilder/                ← einzelne QR-PNGs (nur auf Wunsch)
├─ .gitignore                   ← was NICHT ins Git kommt (siehe 11.6)
├─ .env.example                 ← Vorlage für die Spotify-Zugangsdaten (ohne echte Werte, ins Git)
├─ .env.local                   ← deine echten Zugangsdaten (NICHT im Git!)
├─ scripts/
│  ├─ excel_to_songs.py         ← Schritt 1: Excel → songs.json
│  └─ generate_print_sheets.py  ← Schritt 2: songs.json → Druck-PDF (inkl. QR-Codes)
└─ src/
   ├─ app/
   │  ├─ page.tsx               ← Startseite / Spielablauf
   │  ├─ layout.tsx             ← Pixel-Schrift, Home-Bildschirm-Einstellungen (iPhone)
   │  ├─ globals.css            ← Pixel-Look (Nachthimmel, Panels, Buttons)
   │  └─ api/
   │     ├─ auth/               ← Spotify-Login: login, callback, token, logout
   │     └─ spotify/resolve/    ← löst Spotify-Kurzlinks (spotify.link/…) auf
   ├─ components/
   │  ├─ auth/SpotifyAuth.tsx   ← Spotify-Panel (Anmelden/Abmelden)
   │  ├─ scanner/QRScanner.tsx  ← Kamera + QR-Erkennung
   │  ├─ game/GameScreen.tsx    ← Rundenbildschirm (Play/Pause, Nächste Karte)
   │  ├─ player/SpotifyPlayer.tsx
   │  └─ ui/ReloadButton.tsx    ← Neuladen-Pfeil oben rechts
   ├─ data/songs.json           ← Song-Datenbank der App (von Schritt 1 erzeugt)
   ├─ hooks/                    ← useSpotifyAuth, useSpotifyPlayer
   ├─ lib/
   │  ├─ game/                  ← Spielzustand, Song-Suche
   │  ├─ scanner/parseQR.ts     ← erkennt, was im QR-Code steht
   │  └─ spotify/               ← OAuth, Web-API-Client, Player
   └─ types/                    ← Typen (Song, Spiel, Spotify-Player)
```

### Aufbau der Excel (`Hitster.xlsx`)

Jedes Blatt (`Rock & Techno`, `Guilty & Random`, `Kurios`, …) hat ab Zeile 4 diese Spalten:

| No | Interpret | Titel | Jahr | Link | QR-Code | Test | Karte | Test Karte |
|---|---|---|---|---|---|---|---|---|
| eindeutige Kartennummer | mehrere mit Komma: `Kayzo, Bad Omens` | | 4-stellig | Spotify-Track-Link | (entfällt – wird automatisch erzeugt) | ✔️ wenn QR mit App getestet | 🟨 druckbereit / ✔️ fertig / ✖️ Fehler | ✔️ wenn gedruckte Karte getestet |

- Die Skripte lesen nur **No, Interpret, Titel, Jahr und Link**. Die Status-Spalten pflegst du von Hand.
- Die Spalte **QR-Code** brauchst du nicht mehr: Jeder Song mit gültigem Link bekommt seinen QR-Code automatisch.
- Nummernkreise: `Rock & Techno` = 1…999, `Guilty & Random` = 1001…, `Kurios` = 2001…
- Jedes Blatt hat seinen eigenen Kartenstil: `Rock & Techno` = **bubbles**, `Guilty & Random` = **verlauf**, `Kurios` = **leder** (siehe [7.2](#72-stil-der-songseite)). Der **Name des Blatts** entscheidet, also Blätter nicht umbenennen.
- ⚠️ **Eine einmal vergebene No niemals ändern oder neu vergeben**, sonst passen gedruckte Karten nicht mehr.

### Aufbau eines Songs in `songs.json`

```json
{
  "qrCodeId": "7",
  "spotifyTrackUri": "spotify:track:6wUK8WB3cbNUAAGjNmKy3M",
  "title": "Suffocate",
  "artist": "Kayzo, Bad Omens",
  "artists": ["Kayzo", "Bad Omens"],
  "year": 2020,
  "category": "Rock & Techno"
}
```

---

## 2. Einmalige Einrichtung

> Alle Befehle stehen in grauen Kästen und können 1:1 kopiert werden.
> Sie funktionieren unter **Windows (PowerShell / VS-Code-Terminal)** und **macOS**.
> **Mac:** Schreibe überall `python3` statt `python`.

### 2.1 Programme installieren

| Programm | Download | Hinweis |
|---|---|---|
| **Git** | https://git-scm.com/downloads | Standard-Einstellungen sind ok |
| **Node.js** (LTS, mind. 20.9) | https://nodejs.org | „LTS“-Version wählen |
| **Python** (3.10 oder neuer) | https://www.python.org/downloads/ | ⚠️ Windows: Haken bei **„Add python.exe to PATH“** setzen |
| **VS Code** | https://code.visualstudio.com | |

Danach den Rechner einmal neu starten (oder zumindest VS Code), damit alle Befehle gefunden werden.

### 2.2 Projekt klonen und in VS Code öffnen

1. VS Code öffnen → `Strg+Umschalt+P` (Mac: `Cmd+Shift+P`) → **„Git: Clone“** eintippen → Enter.
2. Die Adresse deines Repositories einfügen (z. B. `https://github.com/<dein-name>/hitster-diy.git`) → Enter.
3. Einen Zielordner wählen → **„Öffnen“** klicken, wenn VS Code fragt.
4. Terminal öffnen: Menü **Terminal → Neues Terminal**. Alle folgenden Befehle gibst du dort ein.

Kontrolle – im Terminal eingeben:

```
ls
```

Erwartet: u. a. `package.json`, `scripts`, `src`, `Hitster.xlsx`.
Siehst du stattdessen nur einen Ordner `hitster-diy`, wechsle hinein:

```
cd hitster-diy
```

### 2.3 Versionen prüfen

```
git --version
node --version
python --version
```

Erwartet z. B.: `git version 2.x`, `v22.x.x` (mind. `v20.9.0`), `Python 3.12.x`.
Kommt „nicht gefunden“: Programm (neu) installieren und VS Code neu starten.
Windows-Sonderfall: Klappt `python` nicht, probiere `py` und nutze das dann überall.

### 2.4 Pakete installieren

Für die Web-App:

```
npm install
```

Erwartet am Ende: `added … packages` (Warnungen „npm warn …“ sind normal).

Für die Druck-Skripte:

```
python -m pip install -r requirements.txt
```

Erwartet: `Successfully installed openpyxl-… reportlab-…` oder `Requirement already satisfied`.

Optional, aber empfohlen – damit Schritt 2 jeden erzeugten QR-Code automatisch probeliest (Selbsttest):

```
python -m pip install opencv-contrib-python-headless
```

---

## 3. Web-App lokal starten

### 3.1 Spotify-App anlegen (einmalig)

Voraussetzungen von Spotify (Stand 2026):

- Der Besitzer der Spotify-Entwickler-App braucht **Spotify Premium**.
- Pro Entwickler gibt es **eine** App im „Development Mode“ mit **höchstens 5 freigeschalteten Nutzern**.
- Als Rückleitungs-Adresse ist **`localhost` verboten**. Lokal muss **`127.0.0.1`** benutzt werden, online eine **`https://`**-Adresse.
- Das Abspielen im Browser (Web Playback SDK) funktioniert nur mit einem **Premium-Konto**.

Schritte:

1. https://developer.spotify.com/dashboard öffnen und mit deinem Spotify-Konto anmelden.
2. **„Create app“** klicken und ausfüllen:
   - App name: `YearWeGo`
   - App description: `Privates Musikquiz`
   - Redirect URI: `http://127.0.0.1:3000/api/auth/callback` → **„Add“** klicken
     (die Online-Adresse kommt in [Abschnitt 4](#4-web-app-online--aufs-handy-vercel) dazu)
   - Bei „Which API/SDKs are you planning to use?“: **Web API** und **Web Playback SDK** anhaken
   - Nutzungsbedingungen akzeptieren → **„Save“**
3. In der App auf **„Settings“** gehen: **Client ID** kopieren, dann **„View client secret“** und das **Client Secret** kopieren.
4. Mitspieler mit eigenem Spotify-Konto: unter **„User Management“** deren Name und Spotify-E-Mail eintragen (max. 5).

### 3.2 Zugangsdaten eintragen

1. Im VS-Code-Explorer (links) die Datei **`.env.example`** anklicken → Rechtsklick → **„Kopieren“** → Rechtsklick auf freie Fläche → **„Einfügen“**.
   Gibt es `.env.example` nicht: Rechtsklick auf freie Fläche → **„Neue Datei…“** und direkt mit Schritt 2 weitermachen.
2. Die Kopie umbenennen in **`.env.local`** (genau so, mit Punkt am Anfang).
3. `.env.local` öffnen und die Platzhalter ersetzen:

```
SPOTIFY_CLIENT_ID=hier_deine_client_id
SPOTIFY_CLIENT_SECRET=hier_dein_client_secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3000/api/auth/callback
```

4. Speichern. ⚠️ Diese Datei **niemals** ins Git hochladen oder weitergeben. Das Secret ist wie ein Passwort.

### 3.3 Starten

```
npm run dev
```

Erwartet: eine Meldung wie `▲ Next.js 16.x … Local: http://localhost:3000` und `✓ Ready`.

Jetzt im Browser **http://127.0.0.1:3000** öffnen (**nicht** `localhost`, sonst schlägt der Spotify-Login fehl).
Der Ablauf in der App ist in [Abschnitt 5](#5-so-funktioniert-die-app) beschrieben.

Beenden: im Terminal `Strg+C`.

Vor dem Hochladen (Push) einmal prüfen, ob alles fehlerfrei baut:

```
npm run build
```

---

## 4. Web-App online & aufs Handy (Vercel)

Am Handy braucht die Kamera eine **`https://`**-Adresse. Deshalb läuft die App auf **Vercel**.

### 4.1 Einrichten (einmalig)

1. https://vercel.com öffnen, mit GitHub anmelden → **„Add New… → Project“** → das Repository `hitster-diy` importieren.
2. Unter **„Environment Variables“** dieselben drei Werte wie in `.env.local` eintragen, aber mit der Vercel-Adresse:

   ```
   SPOTIFY_CLIENT_ID=hier_deine_client_id
   SPOTIFY_CLIENT_SECRET=hier_dein_client_secret
   SPOTIFY_REDIRECT_URI=https://<deine-app>.vercel.app/api/auth/callback
   ```

   (Versehentlich mitkopierte Leerzeichen am Anfang/Ende werden von der App automatisch entfernt.)
3. **„Deploy“** klicken.
4. Im **Spotify-Dashboard** (Settings → Redirect URIs) zusätzlich `https://<deine-app>.vercel.app/api/auth/callback` eintragen → **„Save“**. Die `127.0.0.1`-Adresse bleibt für die lokale Entwicklung drin.

Danach wird bei jedem `git push` automatisch neu veröffentlicht.

### 4.2 Auf den Home-Bildschirm legen (iPhone)

1. Die Vercel-Adresse in **Safari** öffnen.
2. **Teilen-Symbol → „Zum Home-Bildschirm“** → „Hinzufügen“.
3. YearWeGo startet jetzt wie eine eigene App im Vollbild (ohne Safari-Leisten).

Gut zu wissen:

- In der Home-Bildschirm-App gibt es kein „Zum Aktualisieren ziehen“. Dafür ist oben rechts der **rote Pfeil im Kreis** (Neuladen-Button).
- Nach einem Update zeigt iOS manchmal noch den alten Stand. Dann den Neuladen-Button tippen, oder die App ganz schließen und neu öffnen.
- Kamera- und Spotify-Freigabe werden für die Home-Bildschirm-App separat abgefragt.

---

## 5. So funktioniert die App

1. **Mit Spotify anmelden** → Spotify fragt nach Erlaubnis → zurück zur App. Die Anmeldung bleibt gespeichert (Tokens als sichere HttpOnly-Cookies).
2. Der **Spotify-Player verbindet sich automatisch**. Ist er bereit, erscheint unter dem Spotify-Panel die grüne Zeile **„Spotify-Player bereit“**. Klappt es nicht, gibt es den Button **„Player neu verbinden“**.
3. **„Karte scannen“** → Kamera erlauben → QR-Code vor die Kamera halten. Die Seite scrollt den Scanner automatisch in die Bildschirmmitte.
4. Sobald der Code erkannt ist, **startet der Song sofort**. Im Rundenbildschirm gibt es Play/Pause und **„Nächste Karte“** (stoppt die Musik und öffnet direkt wieder die Kamera).

**Welche QR-Inhalte die App versteht:**

| Inhalt im QR-Code | Was passiert |
|---|---|
| Spotify-Track-Link (`https://open.spotify.com/track/<ID>`, auch `…/intl-de/track/<ID>`) | Song wird direkt abgespielt (Standard bei unseren gedruckten Karten) |
| Spotify-Kurzlink (`https://spotify.link/…`) | wird über `/api/spotify/resolve` aufgelöst, dann abgespielt. Führt der Link zu einem Album/einer Playlist, kommt eine Fehlermeldung |
| eigene Karten-ID (z. B. `hitster://song/001`) | Song wird über die No in `songs.json` gesucht |
| alles andere | Fehlermeldung mit dem gelesenen Inhalt. Der Scanner sucht weiter |

Ein abgelehnter Code wird gemerkt und nicht ständig neu gemeldet.

**Design:** Pixel-Look im Stil eines Sandbox-Spiels: Pixel-Schrift (*Pixelify Sans*), Nachthimmel mit Sternen, blockige Buttons. Alle Farben und Bausteine (`px-panel`, `px-btn`, `px-reload` …) stehen in `src/app/globals.css`.

---

## 6. Karten erstellen – Schritt 1: Excel → songs.json

Das Skript liest **alle Blätter** der Excel und ergänzt `src/data/songs.json`:

- **Neue** Songs (No noch nicht in der JSON) werden **hinzugefügt**.
- **Vorhandene** Songs werden **übersprungen** und bleiben unverändert.
- Hast du in der Excel etwas an einem vorhandenen Song geändert (z. B. das Jahr), wird es angezeigt, aber nur mit `--aktualisieren` übernommen.

**1.** Excel speichern und **schließen**.

**2.** Ausführen:

```
python scripts/excel_to_songs.py Hitster.xlsx
```

Erwartete Ausgabe (Beispiel):

```
Excel: 500 gültige Songs
  neu hinzugefügt:   12
  schon vorhanden:   488 (übersprungen)
songs.json enthält jetzt 500 Songs -> src/data/songs.json
11 Hinweise -> ausgabe/pruefung/pruefliste.csv
```

**3.** `ausgabe/pruefung/pruefliste.csv` öffnen (mit Excel). Darin stehen:

- unvollständige Zeilen (werden **nicht** übernommen, z. B. fehlender Link),
- Jahre, die geprüft werden sollten (z. B. aktuelles Jahr → Remaster statt Original?),
- Titel mit Zusätzen wie „Remaster“, „Live“, „Version“.

**4.** Korrekturen an vorhandenen Songs übernehmen (nur wenn nötig):

```
python scripts/excel_to_songs.py Hitster.xlsx --aktualisieren
```

> Nach Schritt 1 die geänderte `songs.json` ins Git pushen, damit auch die Online-App (Vercel) die neuen Songs kennt.

---

## 7. Karten erstellen – Schritt 2: Druck-PDF

### 7.1 QR-Codes – nichts zu tun

Schritt 2 erzeugt für jeden Song den QR-Code **selbst** aus dem Spotify-Link der Excel.
Du musst keine Webseite mehr benutzen, nichts herunterladen und nichts umbenennen.

Die Codes sind **statisch**: Im Code steht direkt `https://open.spotify.com/track/<ID>`, ohne Umweg über einen fremden Dienst.
Sie können also nie ablaufen und brauchen kein Konto (siehe [Abschnitt 11.1](#111-qr-codes-statisch-oder-dynamisch)).

### 7.2 Stil der Songseite

Jeder Stil steht für ein Excel-Blatt. So erkennt man schon an der Rückseite, aus welcher Kategorie eine Karte ist:

| Excel-Blatt | Stil |
|---|---|
| `Rock & Techno` | **bubbles** |
| `Guilty & Random` | **verlauf** – jede Karte verläuft anders (Richtung, Form, Lichtpunkt) |
| `Kurios` | **leder** |
| jedes neue/andere Blatt | **bubbles** |

Das passiert automatisch, du musst nichts angeben. Die QR-Seite sieht bei allen Stilen gleich aus.
Die Zuordnung steht oben im Skript in der Liste `KATEGORIE_STIL` und lässt sich dort ändern.
Bubbles und Verlauf sehen pro Karte unterschiedlich aus, aber bei jedem Nachdruck derselben Karte wieder gleich.

Alle drei Stile in allen Jahresfarben auf **einer** Seite ansehen. Jede Zeile ist eine andere Beispielkarte, deshalb sieht man dort auch, wie unterschiedlich Verläufe und Bubbles ausfallen:

```
python scripts/generate_print_sheets.py --vorschau
```

→ `ausgabe/vorschau/<Datum>_Stile-Vorschau.pdf`

Nur zum Ausprobieren alle Karten in **einem** Stil: `--stil leder` (bzw. `verlauf`, `bubbles`) anhängen. Der Dateiname endet dann auf `_nur-leder`.

### 7.3 Testbogen erzeugen

```
python scripts/generate_print_sheets.py --test
```

Der Testbogen enthält **einen vollen Bogen Karten aus allen Excel-Blättern gemischt** (also alle drei Stile). Bei A3 sind das 20 Karten, bei SRA3 24.

Erwartete Ausgabe (Beispiel):

```
ausgabe/test/2026-11-30_Testbogen_20-Karten_1-Bogen_A3.pdf
  1 Bögen A3 à 20 Karten, 20 Karten
  Stile: bubbles 7, verlauf 7, leder 6
  QR: 20 erzeugt, 0 aus PNG
  Inhaltsliste: ausgabe/test/2026-11-30_Testbogen_20-Karten_1-Bogen_A3_Inhalt.csv
QR-Selbsttest: alle 20 erzeugten Codes gelesen und mit dem Spotify-Link verglichen – ok.
```

Steht dort `QR-Selbsttest übersprungen`, ist das optionale Paket aus [Abschnitt 2.4](#24-pakete-installieren) nicht installiert. Das PDF ist trotzdem in Ordnung.

Das PDF öffnen: **Seite 1 = QR-Seite, Seite 2 = Songseite.** Ein paar Codes vom Bildschirm mit der App scannen (Spalte **Test** in der Excel).

### 7.4 Endgültige Druckdatei erzeugen

```
python scripts/generate_print_sheets.py --merken
```

Erwartet (Beispiel mit dem aktuellen Stand von 500 Karten):

```
ausgabe/druck/2026-11-30_Druck_alle_500-Karten_25-Boegen_A3.pdf
  25 Bögen A3 à 20 Karten, 500 Karten
  …
500 No in gedruckt.json gemerkt.
```

Für SRA3 (24 Karten pro Bogen, weniger Bögen):

```
python scripts/generate_print_sheets.py --sheet SRA3 --merken
```

→ `ausgabe/druck/2026-11-30_Druck_alle_500-Karten_21-Boegen_SRA3.pdf`

`--merken` trägt alle gedruckten Karten in `gedruckt.json` ein. So weiß das Skript beim nächsten Mal, was schon gedruckt ist.

Die **PDF-Datei aus `ausgabe/druck/`** bringst du zur Druckerei (siehe [Abschnitt 10](#10-in-der-druckerei)).
Daneben liegt eine gleichnamige **`_Inhalt.csv`**: Sie zeigt für jeden Bogen, welche Karte (No, Song, Stil) wo liegt. Praktisch zum Kontrollieren und für Nachdrucke.

### 7.5 Dateinamen und Ordner

Alles Erzeugte landet in `ausgabe/`. **Nichts wird überschrieben:** Gibt es den Namen schon, hängt das Skript `_v2`, `_v3` … an.

| Datei | Bedeutung |
|---|---|
| `druck/2026-11-30_Druck_alle_500-Karten_25-Boegen_A3.pdf` | alle Songs (A3) |
| `druck/2026-11-30_Druck_alle_500-Karten_21-Boegen_SRA3.pdf` | alle Songs (SRA3) |
| `druck/2026-12-14_Druck_neue_20-Karten_1-Bogen_A3.pdf` | nur neue Songs (`--nur-neue`) |
| `druck/2026-12-14_Druck_Kurios_75-Karten_4-Boegen_A3.pdf` | nur ein Blatt (`--kategorie Kurios`) |
| `…_Inhalt.csv` | Inhaltsliste zum gleichnamigen PDF |
| `test/2026-11-30_Testbogen_20-Karten_1-Bogen_A3.pdf` | Testbogen |
| `vorschau/2026-11-30_Stile-Vorschau.pdf` | Farb-/Stil-Übersicht |
| `pruefung/pruefliste.csv` | Hinweise aus Schritt 1 (wird jedes Mal neu geschrieben) |

Unten auf jedem Bogen steht klein der Dateiname. So weißt du auch beim ausgedruckten Bogen, aus welcher Datei er stammt.

Den Ordner `ausgabe/` darfst du jederzeit ganz löschen. Wichtig ist nur `gedruckt.json` im Hauptordner.

### 7.6 QR-Codes zusätzlich als Bilder (optional)

```
python scripts/generate_print_sheets.py --test --qr-bilder
```

→ `ausgabe/qr-bilder/` mit einer PNG pro Karte, automatisch benannt als `Interpret_Titel_Jahr.png`.

---

## 8. Neue Songs hinzufügen

1. **Excel:** neue Zeilen eintragen (mit Spotify-Link), mit einer **neuen, noch nie benutzten No** im passenden Nummernkreis. Speichern, schließen.
2. **Schritt 1:**

   ```
   python scripts/excel_to_songs.py Hitster.xlsx
   ```

   Erwartet: `neu hinzugefügt: <Anzahl neuer Songs>`, der Rest `(übersprungen)`.
3. **Schritt 2, nur die neuen Karten:** erst ansehen, dann merken.

   ```
   python scripts/generate_print_sheets.py --nur-neue
   ```

   PDF in `ausgabe/druck/` prüfen, ein paar Codes mit der App scannen. Passt alles:

   ```
   python scripts/generate_print_sheets.py --nur-neue --merken
   ```

   Die Stile kommen automatisch aus dem Excel-Blatt. Ist der Bogen nicht voll, bleiben die übrigen Plätze weiß.

4. **Speichern ins Git** (damit der neue Stand nicht verloren geht und Vercel neu veröffentlicht):

   ```
   git add .
   git commit -m "Neue Songs hinzugefügt"
   git push
   ```

---

## 9. Für andere: das Spiel selbst nachbauen

1. Einrichtung wie in [Abschnitt 2](#2-einmalige-einrichtung).
2. Eigene Spotify-App wie in [Abschnitt 3](#3-web-app-lokal-starten) (jeder braucht seine eigene Client ID).
3. Für die Nutzung am Handy: eigenes Vercel-Projekt wie in [Abschnitt 4](#4-web-app-online--aufs-handy-vercel).
4. Eigene Songliste: `Hitster.xlsx` übernehmen oder mit gleichem Aufbau neu anlegen ([Abschnitt 1](#aufbau-der-excel-hitsterxlsx)).
5. Damit die eigene Liste eingelesen wird, `src/data/songs.json` einmal leeren. Dafür den Inhalt komplett durch `[]` ersetzen. Ebenso `gedruckt.json` durch `[]` ersetzen.
6. Schritt 1 und Schritt 2 wie oben ausführen. QR-Codes entstehen automatisch.

---

## 10. In der Druckerei

- **Beidseitiger Digitaldruck**, Format **A3** (20 Karten pro Bogen) oder **SRA3** (24 Karten pro Bogen → `--sheet SRA3`)
- **Karton 300–350 g/m²**, am besten **matt laminiert**, denn Glanz spiegelt beim Scannen
- **„Wenden über die lange Kante“** und **„in Originalgröße drucken, nicht skalieren“**
- **Schneiden nach den Schnittmarken** (oder selbst mit einem Hebelschneider)
- ⚠️ **Zuerst einen einzelnen Testbogen drucken lassen** und alle Karten darauf mit der App scannen
- Kartengröße 65 × 65 mm, 3 mm Beschnitt, Rückseiten automatisch gespiegelt

---

## 11. Referenz: QR-Codes, Farben, Optionen

### 11.1 QR-Codes: statisch oder dynamisch?

| | Statisch | Dynamisch |
|---|---|---|
| Was steht im Code? | der Spotify-Link selbst | ein Kurzlink des Anbieters, der weiterleitet |
| Läuft ab? | nie | sobald der Anbieter das Abo/Konto beendet |
| Unser Skript | ✅ erzeugt immer statische Codes | – |

Ein statischer QR-Code ist nur eine andere Schreibweise für den Text darin. Egal ob Jotform oder unser Skript: Der Inhalt ist derselbe Spotify-Link.
Die älteren Jotform-PNGs enthalten `https://open.spotify.com/intl-de/track/<ID>`, das Skript `https://open.spotify.com/track/<ID>`. Beide öffnen denselben Song, und die App akzeptiert beide Schreibweisen.

Technik: Fehlerkorrektur-Stufe **Q** (bis ca. 25 % des Codes dürfen verdeckt oder spiegelnd sein), Größe ca. 36 × 36 mm, als Vektorgrafik gedruckt (gestochen scharf), mit breitem weißem Rand.

### 11.2 Alter Ablauf mit eigenen PNGs (optional)

Wer doch eigene PNGs verwenden will (`--qr auto` oder `--qr png`), legt sie in `qr-codes/`, **streng** benannt:

```
Interpret_Titel_Jahr.png
Interpret1_Interpret2_Titel_Jahr.png      (bei mehreren Interpreten)
```

- **Letzter Teil = Jahr, vorletzter Teil = Titel, alles davor = Interpreten**, getrennt durch `_`, in der Reihenfolge der Excel.
- Egal sind: Groß-/Kleinschreibung, Leerzeichen, Sonderzeichen, Akzente. Beim Titel darf `(feat. …)` fehlen.
- `--qr auto`: PNG nehmen, wenn vorhanden, sonst erzeugen. `--qr png`: Songs ohne PNG überspringen (Liste in `ausgabe/pruefung/fehlende_qr.txt`).

### 11.3 Farben der Songseite (eine Farbe pro 5 Jahre)

| Jahre | Farbe | | Jahre | Farbe |
|---|---|---|---|---|
| bis 1934 | Graphit | | 1980–84 | Petrol |
| 1935–39 | Sepia | | 1985–89 | Kobalt |
| 1940–44 | Salbei | | 1990–94 | Indigo |
| 1945–49 | Mauve | | 1995–99 | Beere |
| 1950–54 | Messing | | 2000–04 | Tanne |
| 1955–59 | Schiefer | | 2005–09 | Terrakotta |
| 1960–64 | Aubergine | | 2010–14 | Nachtblau |
| 1965–69 | Zimt | | 2015–19 | Smaragd |
| 1970–74 | Bernstein | | 2020–24 | Weinrot |
| 1975–79 | Oliv | | 2025–29 | Mokka |

Übersicht aller Farben und Stile als PDF erzeugen:

```
python scripts/generate_print_sheets.py --vorschau
```

→ `ausgabe/vorschau/<Datum>_Stile-Vorschau.pdf`. Farben ändern: Liste `PALETTE` oben in `scripts/generate_print_sheets.py`.

### 11.4 Schrift auf der Songseite

Oben steht der Interpret (fett), in der Mitte groß das Jahr, unten der Titel.
Größe und Höhe des Titels lassen sich oben in `scripts/generate_print_sheets.py` einstellen:

| Einstellung | Bedeutung | Wert |
|---|---|---|
| `TITLE_SIZE` | Schriftgröße des Titels in pt (lange Titel werden automatisch kleiner) | `11.5` |
| `TITLE_MIN_SIZE` | kleinste Schriftgröße für sehr lange Titel | `7.0` |
| `TITLE_MAX_LINES` | höchstens so viele Zeilen | `3` |
| `TITLE_BOTTOM` | Abstand der untersten Titelzeile über dem Sicherheitsrand in mm | `5.0` |

Nach einer Änderung immer zuerst mit `--test` prüfen, ob lange Titel noch Abstand zum Jahr haben.

### 11.5 Alle Optionen

**`excel_to_songs.py`**

| Option | Wirkung |
|---|---|
| `Hitster.xlsx` | Pfad zur Excel (Pflicht) |
| `--aktualisieren` | geänderte Excel-Werte bei vorhandenen Songs übernehmen |

**`generate_print_sheets.py`**

| Option | Wirkung | Standard |
|---|---|---|
| `--stil verlauf\|leder\|bubbles` | alle Karten in diesem Stil (nur zum Ausprobieren) | Stil nach Excel-Blatt |
| `--test` | 1 Testbogen mit Karten aus allen Blättern | |
| `--merken` | gedruckte No in `gedruckt.json` eintragen (wirkt nicht mit `--test`) | |
| `--nur-neue` | Karten aus `gedruckt.json` weglassen | |
| `--kategorie "Kurios"` | nur ein Excel-Blatt (mehrfach möglich) | alle |
| `--qr erzeugen\|auto\|png` | Herkunft der QR-Codes (siehe 11.1/11.2) | `erzeugen` |
| `--qr-ordner ORDNER` | Ordner mit eigenen QR-PNGs | `qr-codes` |
| `--qr-bilder [ORDNER]` | QR-Codes zusätzlich als PNGs speichern | `ausgabe/qr-bilder` |
| `--out datei.pdf` | eigener Dateiname statt automatischer Benennung | |
| `--sheet A4\|A3\|SRA3` | Bogengröße | `A3` |
| `--card 63.5` | Kartengröße in mm | `65` |
| `--gutter 6` | Abstand zwischen den Karten in mm | `6` (2 × Beschnitt) |
| `--songs pfad.json` | andere Song-Datei | `src/data/songs.json` |
| `--protokoll pfad.json` | andere Merk-Datei | `gedruckt.json` |
| `--vorschau` | Übersicht aller Farben × Stile in `ausgabe/vorschau/` | |

### 11.6 Was gehört ins Git?

| Ins Git ✅ | Nicht ins Git ❌ |
|---|---|
| `Hitster.xlsx`, `src/data/songs.json`, `gedruckt.json` | `.env.local` und alle anderen `.env*`-Dateien (Zugangsdaten!) |
| `.env.example` (nur Platzhalter, keine echten Werte) | `node_modules/`, `.next/`, `out/`, `build/`, `coverage/` |
| alle Skripte und der App-Code, `requirements.txt`, `.gitignore` | `.vercel/`, `*.tsbuildinfo`, `next-env.d.ts` (werden automatisch erzeugt) |
| `README.md`, `AGENTS.md` | den ganzen Ordner `ausgabe/`, `__pycache__/`, `*.pem`, Debug-Logs |

Das alles regelt die Datei **`.gitignore`** im Hauptordner. Zwei Zeilen darin sind wichtig:

- `!.env.example` direkt unter `.env*`: Die Regel `.env*` würde sonst auch die harmlose Vorlage ausschließen. Dann fehlt sie nach einem neuen Klonen.
- `gedruckt.json` darf **nicht** in der `.gitignore` stehen. Sonst geht auf einem anderen Rechner verloren, welche Karten schon gedruckt sind, und `--nur-neue` würde alles noch einmal drucken.

Prüfen, was Git gerade ignoriert bzw. übernimmt:

```
git status --ignored
```

---

## 12. Fehlerbehebung

| Problem / Meldung | Lösung |
|---|---|
| `python` / `node` / `git` „wird nicht erkannt“ | Programm installieren (Abschnitt 2.1), **VS Code neu starten**. Windows: `py` statt `python` probieren |
| `No module named 'openpyxl'` / `'reportlab'` | `python -m pip install -r requirements.txt` |
| `No such file or directory: 'Hitster.xlsx'` | Terminal ist im falschen Ordner → `ls` prüfen, ggf. `cd hitster-diy` |
| `PermissionError` | Excel oder PDF ist noch geöffnet → schließen, Befehl wiederholen |
| `QR-Selbsttest übersprungen` | Kein Fehler. Optional `python -m pip install opencv-contrib-python-headless` |
| `ACHTUNG – … QR-Codes ließen sich nicht korrekt lesen` | Spotify-Link des Songs in der Excel prüfen, dann Schritt 1 mit `--aktualisieren` |
| `ACHTUNG – … nicht (mehr) in der Excel` | Song steht in `songs.json`, aber nicht in der Excel. Wenn gewollt: Eintrag in `songs.json` löschen (den ganzen `{ … },`-Block) |
| Karte hat „falschen“ Stil | Der Stil kommt vom Namen des Excel-Blatts (Abschnitt 7.2). Blatt umbenannt? Dann `KATEGORIE_STIL` im Skript anpassen |
| `Keine Karten zum Drucken.` | Mit `--nur-neue` ist alles schon gedruckt, oder `songs.json` ist leer (Schritt 1 ausführen) |
| Nach neuem Klonen fehlt `gedruckt.json` oder `.env.example` | Beide waren früher in der `.gitignore`. Datei auf dem alten Rechner ins Git übernehmen (Abschnitt 11.6) |
| Karte falsch gedruckt, soll neu | Ihre No aus `gedruckt.json` löschen, dann `--nur-neue --merken` |
| Spotify: `INVALID_CLIENT: Invalid redirect URI` | Die Redirect URI muss im Spotify-Dashboard **exakt** so stehen wie in `.env.local` (lokal) bzw. in den Vercel-Umgebungsvariablen (online) |
| Spotify-Login klappt, aber „State stimmt nicht überein“ | Lokal über **http://127.0.0.1:3000** öffnen, nicht über `localhost` |
| `Spotify-Konfiguration unvollständig. Fehlende Umgebungsvariablen: …` | Die genannten Variablen fehlen in `.env.local` (lokal, danach `npm run dev` neu starten) bzw. bei Vercel (danach neu deployen) |
| Mitspieler kann sich nicht anmelden | Im Spotify-Dashboard unter „User Management“ eintragen (max. 5) |
| Player startet nicht / spielt nichts | Spotify-Konto braucht **Premium**. Sonst „Player neu verbinden“ tippen |
| Song startet nach dem Scan nicht von selbst | Einmal Play im Rundenbildschirm tippen. iOS erlaubt Ton nur nach einem Tipp |
| Karte gescannt → „ist nicht in der Songliste“ | Die Karten-ID fehlt in `songs.json` → Schritt 1 ausführen und pushen |
| Kurzlink → „führt nicht zu einem einzelnen Song“ | Der `spotify.link` zeigt auf ein Album/eine Playlist. Track-Link verwenden |
| Kamera geht nicht | Browser-Berechtigung erlauben (iPhone: Einstellungen → Apps → Safari → Kamera). Die Kamera funktioniert nur über `127.0.0.1` oder `https://` |
| Home-Bildschirm-App zeigt alten Stand | Neuladen-Button oben rechts tippen oder App ganz schließen und neu öffnen |
| `npm run dev` meckert über die Node-Version | Node.js LTS neu installieren (mind. 20.9) |
| Vercel-Deploy schlägt fehl | Lokal `npm run build` ausführen. Die Fehlermeldung zeigt die Datei und Zeile |

---

## 13. Projektstand & offene Punkte

**Fertig**

- Spotify-Login (OAuth, Tokens als HttpOnly-Cookies), Player verbindet sich automatisch
- QR-Scanner: Spotify-Track-Links (auch `intl-xx`), Spotify-Kurzlinks, eigene Karten-IDs; verständliche Fehlermeldungen
- Spielablauf: Scan → Song startet sofort → Play/Pause → „Nächste Karte“ öffnet direkt die Kamera
- Online auf Vercel, als Home-Bildschirm-App auf dem iPhone nutzbar (Neuladen-Button, Safe-Area für Notch/Dynamic Island, ruhiger Hintergrund beim Scrollen)
- Automatisches Zentrieren von Scanner und Rundenbildschirm
- Songdatenbank-Pflege aus Excel (Schritt 1), Druck-PDF mit 3 Stilen und automatisch erzeugten, geprüften QR-Codes (Schritt 2)
- Druckdateien für alle 500 Karten (A3: 25 Bögen, SRA3: 21 Bögen)

**Offen / Ideen**

- Gedruckte Karten vollständig mit der App testen (Spalte „Test Karte“ in der Excel)
- Spotify erlaubt im Development Mode höchstens 5 Nutzer. Für mehr Mitspieler muss die Spotify-App erweitert werden (Antrag bei Spotify) oder Workflow mit Create App von Spielern