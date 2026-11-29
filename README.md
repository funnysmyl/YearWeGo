# YearWeGo als Hitster DIY 🎵

Ein selbstgebautes Musik-Quiz nach dem Vorbild von **Hitster**:
Physische Karten mit QR-Code → mit dem Handy/Laptop scannen → Song läuft über
Spotify → Jahr raten → Karte umdrehen (Interpret, Jahr, Titel).

Das Projekt besteht aus **zwei Teilen**:

| Teil | Wozu | Technik |
|---|---|---|
| **Web-App** | Karte scannen, Song über Spotify abspielen | Next.js 16, React 19, Spotify Web Playback SDK |
| **Druck-Werkzeuge** | Songliste pflegen und druckfertige Karten (PDF) erzeugen | 2 Python-Skripte im Ordner `scripts/` |

> **Kurz gesagt, wie alles zusammenhängt:**
> `Hitster.xlsx` (deine Songliste) → **Schritt 1** → `src/data/songs.json` (Datenbank der App)
> `songs.json` + `qr-codes/*.png` → **Schritt 2** → `hitster_druckboegen.pdf` (geht zur Druckerei)

---

## Inhaltsverzeichnis

1. [Projektstruktur](#1-projektstruktur)
2. [Neuer Rechner: einmalige Einrichtung](#2-neuer-rechner-einmalige-einrichtung)
3. [Web-App starten](#3-web-app-starten)
4. [Karten erstellen – Schritt 1: Excel → songs.json](#4-karten-erstellen--schritt-1-excel--songsjson)
5. [Karten erstellen – Schritt 2: Druck-PDF](#5-karten-erstellen--schritt-2-druck-pdf)
6. [Neue Songs hinzufügen (Routine)](#6-neue-songs-hinzufügen-routine)
7. [Für andere: das Spiel selbst nachbauen](#7-für-andere-das-spiel-selbst-nachbauen)
8. [In der Druckerei](#8-in-der-druckerei)
9. [Referenz: Regeln, Farben, Optionen](#9-referenz-regeln-farben-optionen)
10. [Fehlerbehebung](#10-fehlerbehebung)
11. [Projektstand & offene Punkte](#11-projektstand--offene-punkte)

---

## 1. Projektstruktur

```
hitster-diy/
├─ Hitster.xlsx                 ← Songliste (Quelle der Wahrheit)
├─ qr-codes/                    ← QR-Code-Bilder, eins pro Song
├─ gedruckt.json                ← welche Karten schon gedruckt wurden (automatisch)
├─ .env.example                 ← Vorlage für die Spotify-Zugangsdaten
├─ .env.local                   ← deine echten Zugangsdaten (NICHT im Git!)
├─ scripts/
│  ├─ requirements.txt          ← Python-Pakete
│  ├─ excel_to_songs.py         ← Schritt 1: Excel → songs.json
│  └─ generate_print_sheets.py  ← Schritt 2: songs.json + PNGs → Druck-PDF
└─ src/
   ├─ app/                      ← Seiten & API-Routen (Spotify-Login)
   ├─ components/               ← Scanner, Player, Login-Button
   ├─ data/songs.json           ← Song-Datenbank der App (von Schritt 1 erzeugt)
   ├─ hooks/, lib/              ← Spotify-Logik
   └─ types/song.ts             ← Aufbau eines Songs
```

### Aufbau der Excel (`Hitster.xlsx`)

Jedes Blatt (`Rock & Techno`, `Guilty & Random`, `Kurios`, …) hat ab Zeile 4 diese Spalten:

| No | Interpret | Titel | Jahr | Link | QR-Code | Test | Karte | Test Karte |
|---|---|---|---|---|---|---|---|---|
| eindeutige Kartennummer | mehrere mit Komma: `Kayzo, Bad Omens` | | 4-stellig | Spotify-Track-Link | ✔️ wenn PNG erstellt | ✔️ wenn PNG mit App getestet | 🟨 druckbereit / ✔️ fertig / ✖️ Fehler | ✔️ wenn gedruckte Karte getestet |

- Die Skripte lesen nur **No, Interpret, Titel, Jahr und Link**. Die Status-Spalten pflegst du von Hand.
- Nummernkreise: `Rock & Techno` = 1…999, `Guilty & Random` = 1001…, `Kurios` = 2001…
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

Erwartet: u. a. `package.json`, `scripts`, `src`, `Hitster.xlsx`, `qr-codes`.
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
python -m pip install -r scripts/requirements.txt
```

Erwartet: `Successfully installed openpyxl-… reportlab-…` oder `Requirement already satisfied`.

---

## 3. Web-App starten

### 3.1 Spotify-App anlegen (einmalig)

Voraussetzungen von Spotify (Stand 2026):

- Der Besitzer der Spotify-Entwickler-App braucht **Spotify Premium**.
- Pro Entwickler gibt es **eine** App im „Development Mode“ mit **höchstens 5 freigeschalteten Nutzern**.
- Als Rückleitungs-Adresse ist **`localhost` verboten**. Stattdessen muss **`127.0.0.1`** benutzt werden.
- Das Abspielen im Browser (Web Playback SDK) funktioniert nur mit einem **Premium-Konto**.

Schritte:

1. https://developer.spotify.com/dashboard öffnen und mit deinem Spotify-Konto anmelden.
2. **„Create app“** klicken und ausfüllen:
   - App name: `Hitster DIY`
   - App description: `Privates Musikquiz`
   - Redirect URI: `http://127.0.0.1:3000/api/auth/callback` → **„Add“** klicken
   - Bei „Which API/SDKs are you planning to use?“: **Web API** und **Web Playback SDK** anhaken
   - Nutzungsbedingungen akzeptieren → **„Save“**
3. In der App auf **„Settings“** gehen: **Client ID** kopieren, dann **„View client secret“** und das **Client Secret** kopieren.
4. Mitspieler mit eigenem Spotify-Konto: unter **„User Management“** deren Name und Spotify-E-Mail eintragen (max. 5).

### 3.2 Zugangsdaten eintragen

1. Im VS-Code-Explorer (links) die Datei **`.env.example`** anklicken → Rechtsklick → **„Kopieren“** → Rechtsklick auf freie Fläche → **„Einfügen“**.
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

1. **Mit Spotify anmelden** → Spotify fragt nach Erlaubnis → zurück zur App.
2. **„Spotify Player initialisieren“** klicken → Status `ready`.
3. **„Karte scannen“** → Kamera erlauben → QR-Code vor die Kamera halten.

Beenden: im Terminal `Strg+C`.

---

## 4. Karten erstellen – Schritt 1: Excel → songs.json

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
Excel: 444 gültige Songs
  neu hinzugefügt:   12
  schon vorhanden:   432 (übersprungen)
songs.json enthält jetzt 444 Songs -> src/data/songs.json
11 Hinweise -> pruefliste.csv
```

**3.** `pruefliste.csv` öffnen (mit Excel). Darin stehen:

- unvollständige Zeilen (werden **nicht** übernommen, z. B. fehlender Link),
- Jahre, die geprüft werden sollten (z. B. aktuelles Jahr → Remaster statt Original?),
- Titel mit Zusätzen wie „Remaster“, „Live“, „Version“.

**4.** Korrekturen an vorhandenen Songs übernehmen (nur wenn nötig):

```
python scripts/excel_to_songs.py Hitster.xlsx --aktualisieren
```

---

## 5. Karten erstellen – Schritt 2: Druck-PDF

### 5.1 QR-Codes ablegen

Pro Song eine PNG-Datei in den Ordner **`qr-codes/`**. Der QR-Code enthält den **Spotify-Link** des Songs.
Die Dateien müssen **streng** so heißen:

```
Interpret_Titel_Jahr.png
Interpret1_Interpret2_Titel_Jahr.png      (bei mehreren Interpreten)
```

Beispiele:

| Excel | Dateiname |
|---|---|
| NOTHING MORE · Go To War · 2017 | `NOTHINGMORE_GoToWar_2017.png` |
| Kayzo, Bad Omens · Suffocate · 2020 | `Kayzo_BadOmens_Suffocate_2020.png` |
| NOTHING MORE, David Draiman · ANGEL SONG (feat. David Draiman) · 2024 | `NOTHINGMORE_DavidDraiman_ANGELSONG_2024.png` |

Die Regeln im Detail stehen in [Abschnitt 9.1](#91-namensregel-für-qr-pngs).

### 5.2 Testbogen erzeugen

```
python scripts/generate_print_sheets.py --test --stil leder
```

Erwartete Ausgabe (Beispiel):

```
hitster_druckboegen.pdf: 1 Bögen A3 à 20 Karten, 20 Karten, Stil 'leder'.
```

Eventuell folgen zusätzliche Listen:

| Meldung | Bedeutung | Was tun |
|---|---|---|
| `… Songs ohne QR-PNG (übersprungen) – Liste in fehlende_qr.txt` | Zu diesen Songs gibt es keine passende PNG | `fehlende_qr.txt` öffnen: dort steht der **erwartete Dateiname** → PNG so umbenennen |
| `PNGs mit ungültigem Namen` | Name passt nicht ins Muster (z. B. Leerzeichen statt `_`, kein Jahr am Ende) | Datei umbenennen |
| `PNGs ohne passenden Song` | Interpret/Titel vertauscht, Tippfehler, falsches Jahr | Mit dem erwarteten Namen aus `fehlende_qr.txt` vergleichen |

Dann `hitster_druckboegen.pdf` öffnen: **Seite 1 = QR-Seite, Seite 2 = Songseite.**
Ein paar Codes vom Bildschirm mit der App scannen.

### 5.3 Endgültige Druckdatei erzeugen

```
python scripts/generate_print_sheets.py --stil leder --merken
```

Erwartet am Ende: `… No in gedruckt.json gemerkt.`
`--merken` trägt alle gedruckten Karten in `gedruckt.json` ein. So weiß das Skript beim nächsten Mal, was schon gedruckt ist.

Die Datei **`hitster_druckboegen.pdf`** bringst du zur Druckerei (siehe [Abschnitt 8](#8-in-der-druckerei)).

---

## 6. Neue Songs hinzufügen

1. **Excel:** neue Zeilen eintragen, mit einer **neuen, noch nie benutzten No** im passenden Nummernkreis. Speichern, schließen.
2. **QR-Codes:** neue PNGs in `qr-codes/` legen (Namensregel beachten).
3. **Schritt 1:**

   ```
   python scripts/excel_to_songs.py Hitster.xlsx
   ```

   Erwartet: `neu hinzugefügt: <Anzahl neuer Songs>`, der Rest `(übersprungen)`.
4. **Schritt 2, nur die neuen Karten:**

   ```
   python scripts/generate_print_sheets.py --nur-neue --stil leder --merken
   ```

5. **Speichern ins Git** (damit der neue Stand nicht verloren geht):

   ```
   git add .
   git commit -m "Neue Songs hinzugefügt"
   git push
   ```

---

## 7. Für andere: das Spiel selbst nachbauen

1. Einrichtung wie in [Abschnitt 2](#2-einmalige-einrichtung).
2. Eigene Spotify-App wie in [Abschnitt 3](#3-web-app-starten) (jeder braucht seine eigene Client ID).
3. Eigene Songliste: `Hitster.xlsx` übernehmen oder mit gleichem Aufbau neu anlegen ([Abschnitt 1](#aufbau-der-excel-hitsterxlsx)).
4. Damit die eigene Liste eingelesen wird, `src/data/songs.json` einmal leeren. Dafür den Inhalt komplett durch `[]` ersetzen.
5. **Ohne eigene QR-PNGs:** Das Skript kann die QR-Codes selbst aus dem Spotify-Link erzeugen:

   ```
   python scripts/generate_print_sheets.py --fehlende-qr erzeugen --stil verlauf
   ```

⚠️ **Vorsicht: Erzeugung der QR-Codes kann unzuverlässig sein!**
- Empfohlen sind statische QR-Codes. Beispiel-Seite zum Generieren: https://www.jotform.com/de/qr-code-generator/static-qr/. 
(Webseite benötigt E-Mail zum Starten, jedoch werden generierte Codes direkt in den Download-Ordner gesichert.)

---

## 8. In der Druckerei

- **Beidseitiger Digitaldruck**, Format **A3** (oder SRA3 → dann `--sheet SRA3` verwenden, 24 statt 20 Karten pro Bogen)
- **Karton 300–350 g/m²**, am besten **matt laminiert**, denn Glanz spiegelt beim Scannen
- **„Wenden über die lange Kante“** und **„in Originalgröße drucken, nicht skalieren“**
- **Schneiden nach den Schnittmarken** (oder selbst mit einem Hebelschneider)
- ⚠️ **Zuerst einen einzelnen Testbogen drucken lassen** und alle 20 Karten mit der App scannen
- Kartengröße 65 × 65 mm, 3 mm Beschnitt, Rückseiten automatisch gespiegelt

---

## 9. Referenz: Regeln, Farben, Optionen

### 9.1 Namensregel für QR-PNGs

- **Letzter Teil = Jahr, vorletzter Teil = Titel, alles davor = Interpreten**, getrennt durch `_`.
- Die Interpreten in **derselben Reihenfolge wie in der Excel** (dort durch Komma getrennt).
- Egal sind: Groß-/Kleinschreibung, Leerzeichen, Sonderzeichen (`'`, `.`, `&`, `-` …), Akzente (`å` = `a`).
- Beim Titel darf `(feat. …)` weggelassen werden.
- Das Jahr muss exakt dem Jahr in der Excel entsprechen. Wird ein Jahr in der Excel korrigiert, muss die PNG umbenannt werden.
- **Keine ungefähre Zuordnung:** Ein Name passt oder er passt nicht. Vertauschte Reihenfolge wird bewusst nicht erkannt.

### 9.2 Farben der Songseite (eine Farbe pro 5 Jahre)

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

→ `vorschau_stile.pdf`. Farben ändern: Liste `PALETTE` oben in `scripts/generate_print_sheets.py`.

### 9.3 Alle Optionen

**`excel_to_songs.py`**

| Option | Wirkung |
|---|---|
| `Hitster.xlsx` | Pfad zur Excel (Pflicht) |
| `--aktualisieren` | geänderte Excel-Werte bei vorhandenen Songs übernehmen |

**`generate_print_sheets.py`**

| Option | Wirkung | Standard |
|---|---|---|
| `--stil verlauf\|leder\|bubbles` | Look der Songseite | `verlauf` |
| `--test` | nur den ersten Bogen erzeugen | |
| `--merken` | gedruckte No in `gedruckt.json` eintragen | |
| `--nur-neue` | Karten aus `gedruckt.json` weglassen | |
| `--kategorie "Kurios"` | nur ein Excel-Blatt (mehrfach möglich) | alle |
| `--fehlende-qr erzeugen` | Songs ohne PNG bekommen QR aus dem Spotify-Link | überspringen |
| `--sheet A4\|A3\|SRA3` | Bogengröße | `A3` |
| `--card 63.5` | Kartengröße in mm | `65` |
| `--vorschau` | `vorschau_stile.pdf` mit allen Farben × Stilen | |

### 9.4 Was gehört ins Git?

| Ins Git ✅ | Nicht ins Git ❌ |
|---|---|
| `Hitster.xlsx`, `qr-codes/`, `src/data/songs.json`, `gedruckt.json`, `.env.example` | `.env.local` (Zugangsdaten!), `node_modules/` |
| alle Skripte und der App-Code | erzeugte Dateien: `*.pdf`, `pruefliste.csv`, `fehlende_qr.txt`, `__pycache__/` |

---

## 10. Fehlerbehebung

| Problem / Meldung | Lösung |
|---|---|
| `python` / `node` / `git` „wird nicht erkannt“ | Programm installieren (Abschnitt 2.1), **VS Code neu starten**. Windows: `py` statt `python` probieren |
| `No module named 'openpyxl'` / `'reportlab'` | `python -m pip install -r scripts/requirements.txt` |
| `No such file or directory: 'Hitster.xlsx'` | Terminal ist im falschen Ordner → `ls` prüfen, ggf. `cd hitster-diy` |
| `PermissionError` | Excel oder PDF ist noch geöffnet → schließen, Befehl wiederholen |
| `Keine PNGs in 'qr-codes' gefunden` | Ordner muss exakt `qr-codes` heißen und direkt in `hitster-diy` liegen |
| `ACHTUNG – … nicht (mehr) in der Excel` | Song steht in `songs.json`, aber nicht in der Excel. Wenn gewollt: Eintrag in `songs.json` löschen (den ganzen `{ … },`-Block) |
| `Keine Karten zum Drucken.` | Keine PNG passt (→ `fehlende_qr.txt`) oder mit `--nur-neue` ist alles schon gedruckt |
| Karte falsch gedruckt, soll neu | Ihre No aus `gedruckt.json` löschen, dann `--nur-neue --merken` |
| Spotify: `INVALID_CLIENT: Invalid redirect URI` | Redirect URI im Spotify-Dashboard und in `.env.local` müssen **exakt** `http://127.0.0.1:3000/api/auth/callback` sein |
| Spotify-Login klappt, aber „State stimmt nicht überein“ | App über **http://127.0.0.1:3000** öffnen, nicht über `localhost` |
| `Spotify-Konfiguration unvollständig. Bitte .env.local überprüfen.` | `.env.local` fehlt oder ist unvollständig (Abschnitt 3.2), danach `npm run dev` neu starten |
| Mitspieler kann sich nicht anmelden | Im Spotify-Dashboard unter „User Management“ eintragen (max. 5) |
| Player startet nicht / spielt nichts | Spotify-Konto braucht **Premium** |
| Kamera geht nicht | Browser-Berechtigung erlauben; die Kamera funktioniert nur über `127.0.0.1` oder `https://` |
| `npm run dev` meckert über die Node-Version | Node.js LTS neu installieren (mind. 20.9) |

---

## 11. Projektstand & offene Punkte

**Fertig**

- Spotify-Login (OAuth, Tokens als HttpOnly-Cookies), Player-Initialisierung
- QR-Scanner in der App (zeigt den gescannten Inhalt an)
- Songdatenbank-Pflege aus Excel (Schritt 1), Druck-PDF mit 3 Stilen (Schritt 2)

**Offen**

- Gescannten Spotify-Link abspielen und danach Titel/Interpret/Jahr aus `songs.json` anzeigen (`src/lib/scanner/parseQR.ts`, `src/components/game/GameScreen.tsx`, `src/lib/game/gameState.ts` sind noch leer)
- Nutzung am Handy über das Heimnetz: Die Kamera braucht dort `https://`. Dafür wäre z. B. ein Hosting nötig (die neue Adresse muss dann als zweite Redirect URI bei Spotify eingetragen werden).