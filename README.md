# YearWeGo – Hitster DIY 🎵

Ein selbstgebautes Musik-Quiz nach dem Vorbild von **Hitster**:
Physische Karten mit QR-Code → mit dem Handy scannen → Song läuft sofort über
Spotify → Jahr raten → Karte umdrehen (Interpret, Jahr, Titel).

Das Projekt besteht aus **zwei Teilen**:

| Teil | Wozu | Technik |
|---|---|---|
| **Web-App „YearWeGo“** | Karte scannen, Song über Spotify abspielen, nächste Karte; Seitenmenü mit Zugangsstufen, Assistent für einen eigenen Spotify-Zugang; digital spielen ohne Karten, mit Hitster-Versionen oder eigenen Playlists | Next.js 16, React 19, Tailwind CSS 4, Spotify Web Playback SDK, html5-qrcode, gehostet auf Vercel |
| **Druck-Werkzeuge** | Songs aus Spotify-Playlists importieren, Songliste pflegen und druckfertige Karten (PDF) erzeugen, pro Hitster-Version | 3 Python-Skripte im Ordner `scripts/` |

> **Kurz gesagt, wie alles zusammenhängt:**
> Spotify-Playlist → **Import** → `ausgabe/import/<Datum>_<Kürzel>_import.xlsx` → Jahre prüfen, Zeilen in die Excel kopieren
> `Hitster.xlsx` (deine Songliste, ein Blatt pro Hitster-Version) → **Schritt 1** → `src/data/songs.json` + `src/data/versions.json` (Datenbank der App)
> `songs.json` + `versions.json` → **Schritt 2** → `ausgabe/druck/<Datum>_Druck_….pdf` (geht zur Druckerei)
> Die QR-Codes erzeugt Schritt 2 **selbst** aus dem Spotify-Link in der Excel. Von Hand musst du nur noch die Excel pflegen.

> **Neu (Dezember 2026):** YearWeGo ist für 10–20 Personen ausgelegt. Spotify erlaubt pro App nur 5 Nutzer,
> deshalb kann jede Person über einen Assistenten ihre **eigene Spotify-App** anlegen und nur deren Client ID eintragen
> (ohne Secret). Details in [Abschnitt 5.2–5.6](#52-zugangsstufen).
> Ab Stufe 2 lassen sich außerdem **eigene Playlists zu einem Kartenstapel** zusammenführen ([Abschnitt 5.8](#58-playlists-laden-stufe-2)).
> Seit dem 9. 12. 2026 ist jedes Excel-Blatt eine **Hitster-Version** mit eigenem Kürzel (RT, GR, KU …).
> Karten heißen jetzt z. B. **RT-7**, jede Version beginnt bei 1 und wird für sich gedruckt ([Abschnitt 1](#hitster-versionen)).
> Neue Versionen entstehen aus Spotify-Playlists über das Import-Skript ([Abschnitt 8.3](#83-songs-aus-einer-spotify-playlist-importieren)).
> Für die Songseite gibt es 11 Muster zur Auswahl ([Abschnitt 7.2](#72-muster-der-songseite)).
> Seit dem 18. 12. 2026 kann man auch **ohne gedruckte Karten** spielen ([Abschnitt 5.9](#59-digital-spielen)). Bei Songs aus Playlists
> hilft die App, falsche Erscheinungsjahre zu finden und zu korrigieren ([Abschnitt 5.10](#510-jahre-von-playlist-songs-prüfen)).
> Was schon funktioniert und was noch geplant ist, steht in [Abschnitt 13](#13-projektstand--offene-punkte).

> **Zum ersten Mal hier?** [Abschnitt 2](#2-einmalige-einrichtung) erklärt Schritt für Schritt, wie du das Projekt
> auf deinen Rechner holst, die Pakete installierst und typische Fehler behebst.

---

## Inhaltsverzeichnis

1. [Projektstruktur](#1-projektstruktur) – Ordner, Hitster-Versionen, Aufbau der Excel, songs.json, versions.json
2. [Einrichtung: Projekt klonen, Pakete installieren, häufige Fehler](#2-einmalige-einrichtung)
3. [Web-App lokal starten](#3-web-app-lokal-starten)
4. [Web-App online & aufs Handy (Vercel)](#4-web-app-online--aufs-handy-vercel)
5. [So funktioniert die App](#5-so-funktioniert-die-app) – Spielablauf, Zugangsstufen, Menü, eigener Spotify-Zugang, Playlists, digital spielen, Jahre prüfen, Datenschutz
6. [Karten erstellen – Schritt 1: Excel → songs.json](#6-karten-erstellen--schritt-1-excel--songsjson)
7. [Karten erstellen – Schritt 2: Druck-PDF](#7-karten-erstellen--schritt-2-druck-pdf)
8. [Neue Songs und neue Versionen hinzufügen](#8-neue-songs-und-neue-versionen-hinzufügen)
9. [Für andere: mitspielen oder nachbauen](#9-für-andere-mitspielen-oder-nachbauen)
10. [In der Druckerei](#10-in-der-druckerei)
11. [Referenz: QR-Codes, Farben, Optionen](#11-referenz-qr-codes-farben-optionen)
12. [Fehlerbehebung](#12-fehlerbehebung)
13. [Projektstand & offene Punkte](#13-projektstand--offene-punkte)

---

## 1. Projektstruktur

```
hitster-diy/
├─ Hitster.xlsx                 ← Songliste (Quelle der Wahrheit), ein Blatt pro Hitster-Version
├─ gedruckt.json                ← welche Karten schon gedruckt wurden, z. B. "RT-7" (automatisch, bleibt lokal, nicht im Git)
├─ requirements.txt             ← Python-Pakete für die Druck-Skripte
├─ AGENTS.md                    ← Hinweise für KI-Assistenten (wird von `next dev` gepflegt)
├─ ausgabe/                     ← ALLES, was die Skripte erzeugen (darf jederzeit gelöscht werden)
│  ├─ druck/                    ← PDFs für die Druckerei + Inhaltsliste (.csv) je PDF
│  ├─ test/                     ← Testbögen
│  ├─ vorschau/                 ← Farb-/Muster-Übersicht
│  ├─ pruefung/                 ← pruefliste.csv, fehlende_qr.txt
│  ├─ import/                   ← Importlisten aus Spotify-Playlists (<Datum>_<Kürzel>_import.xlsx)
│  └─ qr-bilder/                ← einzelne QR-PNGs (nur auf Wunsch)
├─ .gitignore                   ← was NICHT ins Git kommt (siehe 11.6)
├─ .env.example                 ← Vorlage für die Spotify-Zugangsdaten (ohne echte Werte, ins Git)
├─ .env.local                   ← deine echten Zugangsdaten (NICHT im Git!)
├─ scripts/
│  ├─ playlist_to_excel.py      ← Import: Spotify-Playlist → Importliste mit Nummernvorschlag
│  ├─ excel_to_songs.py         ← Schritt 1: Excel → songs.json + versions.json
│  └─ generate_print_sheets.py  ← Schritt 2: songs.json + versions.json → Druck-PDF (inkl. QR-Codes, 11 Muster)
└─ src/
   ├─ app/
   │  ├─ page.tsx               ← Startseite: Spielablauf, Seitenmenü, Ansichten, „Zugang zurücksetzen“
   │  ├─ layout.tsx             ← Pixel-Schrift, Home-Bildschirm-Einstellungen (iPhone)
   │  ├─ globals.css            ← Pixel-Look (Nachthimmel, Panels, Buttons, Seitenmenü)
   │  └─ api/
   │     ├─ auth/
   │     │  ├─ login/           ← startet die Anmeldung (Secret oder PKCE)
   │     │  ├─ callback/        ← Rückkehr von Spotify, Token-Tausch, Kontoprüfung, merkt erteilte Rechte
   │     │  ├─ token/           ← liefert/erneuert den Access Token
   │     │  ├─ logout/          ← löscht die Token-Cookies (POST)
   │     │  ├─ status/          ← angemeldet? eigene Client ID? Playlist-Rechte? Redirect URI (ohne Geheimnisse)
   │     │  └─ client-id/       ← eigene Client ID setzen (POST) oder zurücksetzen (DELETE)
   │     ├─ spotify/
   │     │  ├─ resolve/         ← löst Spotify-Kurzlinks (spotify.link/…) auf
   │     │  ├─ playlists/       ← Liste der eigenen Playlists (bis 500)
   │     │  └─ playlist/[id]/   ← eine Seite Songs (50) einer Playlist, mit Name und snapshot_id
   │     └─ year/[isrc]/        ← frühestes Erscheinungsjahr eines Songs laut MusicBrainz
   ├─ components/
   │  ├─ auth/SpotifyAuth.tsx   ← Spotify-Panel (Anmelden/Abmelden, Hinweis „neu anmelden“ für Playlists)
   │  ├─ info/
   │  │  ├─ HelpInfo.tsx        ← Ansicht „Hilfe“ für Spieler (Ablauf, typische Fehler)
   │  │  └─ PrivacyInfo.tsx     ← Ansicht „Datenschutz“ mit Button „Gespeicherte Playlists löschen“
   │  ├─ scanner/QRScanner.tsx  ← Kamera + QR-Erkennung
   │  ├─ game/
   │  │  ├─ GameScreen.tsx      ← Rundenbildschirm (Play/Pause, Nächste Karte)
   │  │  ├─ DigitalGameScreen.tsx ← digitales Spiel (Karte ziehen, aufdecken, nächste Karte)
   │  │  └─ CardBack.tsx        ← digitale Kartenrückseite im Stil der gedruckten Songseite
   │  ├─ player/SpotifyPlayer.tsx
   │  ├─ playlists/
   │  │  ├─ PlaylistPicker.tsx  ← Ansicht „Playlists auswählen“ (Liste, Stapel laden, Fortschritt)
   │  │  └─ YearReview.tsx      ← Ansicht „Jahre prüfen“
   │  ├─ versions/
   │  │  └─ VersionPicker.tsx   ← Ansicht „Hitster-Versionen“ (eine oder mehrere auswählen)
   │  ├─ setup/
   │  │  ├─ SetupWizard.tsx     ← Assistent „Eigenen Spotify-Zugang einrichten“ (7 Schritte)
   │  │  ├─ FriendAccess.tsx    ← „Client ID eines Freundes eingeben“
   │  │  ├─ FriendsGuide.tsx    ← Anleitung „Freunde freischalten“
   │  │  ├─ ClientIdField.tsx   ← Eingabefeld Client ID mit Sofortprüfung
   │  │  └─ setupLogin.ts       ← Client ID speichern + Anmeldung starten (gemeinsam genutzt)
   │  └─ ui/
   │     ├─ MenuButton.tsx      ← drei Striche oben links
   │     ├─ SideMenu.tsx        ← Seitenmenü (von links, Tastatur, Escape, Fokusfalle)
   │     ├─ menuItems.tsx       ← alle Menüpunkte mit Mindeststufe
   │     ├─ ConfirmDialog.tsx   ← Bestätigungsdialog (z. B. „Zugang zurücksetzen?“)
   │     ├─ PixelCheck.tsx      ← grüner Pixel-Haken
   │     └─ ReloadButton.tsx    ← Neuladen-Pfeil oben rechts
   ├─ data/
   │  ├─ songs.json             ← Song-Datenbank der App (von Schritt 1 erzeugt)
   │  └─ versions.json          ← Hitster-Versionen aus dem Blatt „Versionen“ (von Schritt 1 erzeugt)
   ├─ hooks/                    ← useSpotifyAuth, useSpotifyPlayer, useAccessLevel, useAppView, usePlaylistDeck
   ├─ lib/
   │  ├─ game/                  ← Spielzustand (digitalGameState.ts), Song-Suche (songDatabase.ts),
   │  │                           Jahresfarben (yearColors.ts), deckCache.ts (Zwischenspeicher der Playlists),
   │  │                           verdächtige Jahre (yearChecks.ts), Jahreskorrekturen (yearCorrections.ts)
   │  ├─ scanner/parseQR.ts     ← erkennt, was im QR-Code steht
   │  └─ spotify/               ← OAuth inkl. PKCE (auth.ts), Rücksprungziele (returnTo.ts), Web-API-Client (client.ts),
   │                              serverseitiger Spotify-Abruf (serverApi.ts), Umwandlung Playlist → Song (playlistMapping.ts)
   └─ types/                    ← Typen (Song, Edition, HitsterVersion, Playlist, Spiel, Zugangsstufen/Ansichten, Spotify-Player)
```

### Hitster-Versionen

Jedes Songblatt der Excel ist eine eigene **Hitster-Version** mit einem Kürzel aus zwei Buchstaben.
Die Kartennummer ist **Kürzel + laufende Nummer ab 1**, z. B. `RT-7`. Sie steht bewusst nicht auf der Karte, weil sie beim Spielen zu viel verraten würde. Welche Karte welche Nummer hat, zeigt die `_Inhalt.csv` neben jedem Druck-PDF.

| Excel-Blatt | Kürzel | Nummern | Muster der Songseite |
|---|---|---|---|
| `Rock & Techno` | RT | RT-1, RT-2 … | bubbles |
| `Guilty & Random` | GR | GR-1, GR-2 … | verlauf |
| `Kurios` | KU | KU-1, KU-2 … | leder |
| `Nuermi` | NU | NU-1, NU-2 … | streifen |
| `Boomer` (vorbereitet, nicht aktiv) | BO | – | – |

- Ein Song darf in **mehreren Versionen** vorkommen (z. B. RT-7 und NU-12). Jede Version wird immer **vollständig** gedruckt.
- Gedruckte Karten bleiben gültig, weil ihr QR-Code den **Spotify-Link** enthält und nicht die Nummer.
- Die alten Nummern (z. B. `1001`, `2001`) gibt es seit der Umstellung am 9. 12. 2026 nicht mehr. Damals wurde einmalig umgerechnet: GR-Nummer = alte Nummer − 1000, KU-Nummer = alte Nummer − 2000, RT blieb gleich.
- ⚠️ **Eine einmal vergebene Nummer niemals ändern oder innerhalb der Version neu vergeben.** Lücken (z. B. RT-135) bleiben Lücken.

### Aufbau der Excel (`Hitster.xlsx`)

**Blatt „Versionen“** (ganz vorne) – eine Zeile pro Hitster-Version, steuert Schritt 1, Schritt 2 und die App:

| Blatt | Kürzel | Anzeigename | Muster | Beschreibung | aktiv | Alter Nummernkreis |
|---|---|---|---|---|---|---|
| Rock & Techno | RT | Rock & Techno | bubbles | | ja | 0 |
| Guilty & Random | GR | Guilty & Random | verlauf | | ja | 1000 |
| Kurios | KU | Kurios | leder | | ja | 2000 |
| Nuermi | NU | Nuermi | streifen | | ja | |
| Boomer | BO | Boomer | | | nein | |

- **Blatt:** Name des Songblatts, genau so geschrieben wie der Reiter.
- **Kürzel:** zwei Großbuchstaben, eindeutig.
- **Anzeigename:** Name der Version in der App.
- **Muster:** eines der 11 Muster aus [7.2](#72-muster-der-songseite), z. B. `bubbles` oder `tapete`. Ein unbekanntes oder leeres Muster wird mit Hinweis als `bubbles` gedruckt.
- **aktiv:** `ja` oder `nein`. Nur aktive Versionen kommen in `songs.json` und werden gedruckt.
- **Alter Nummernkreis:** nur noch zur Erinnerung an die Umstellung, bei neuen Versionen leer lassen.

**Liste „Verfügbare Muster“** (von Hand gepflegt): steht im Blatt „Versionen“ **rechts** neben der Versionen-Tabelle, mit einer leeren Spalte Abstand und mit der Kopfzeile in derselben Zeile wie „Blatt“, „Kürzel“ …
Spalten: `Verfügbare Muster | Aussehen | genutzt von`. Sie dient nur zum Nachschlagen (oder als Quelle einer Auswahlliste über „Daten → Datenüberprüfung → Liste“).
⚠️ Nicht **unter** die Versionen-Tabelle schreiben, sonst liest Schritt 1 die Zeilen als Versionen und bricht ab. Die Kopfzeile heißt „Verfügbare Muster“, nicht „Muster“.

**Songblätter** (`Rock & Techno`, `Guilty & Random`, `Kurios`, …) haben diese Spalten:

| No | Interpret | Titel | Jahr | Link | Tags |
|---|---|---|---|---|---|
| Nummer in der Version (1, 2, 3 …) | mehrere mit Komma: `Kayzo, Bad Omens` | | 4-stellig | Spotify-Track-Link | optional, mit Komma: `80er, Party` |

- Die Überschriftenzeile muss `No`, `Interpret`, `Titel`, `Jahr` und `Link` enthalten und in den ersten 20 Zeilen stehen (aktuell Zeile 4). Weitere Spalten sind egal. Fehlt eine Pflichtspalte, bricht Schritt 1 mit einer Meldung ab.
- **No** enthält nur die Zahl, das Kürzel kommt aus dem Blatt „Versionen“.
- **Tags** sind optionale Schlagwörter, mit Komma getrennt (z. B. `80er, Party, Deutsch`). Sie landen in `songs.json` (`"tags"`), bei Songs in mehreren Versionen zusammengeführt. Gedacht für spätere digitale Spielmodi über Versionen hinweg (z. B. ein Stapel „80er-Party“). Auf gedruckte Karten haben sie keinen Einfluss, ein Filter in der App ist noch nicht gebaut.
- Zeilen ohne Link (vorbereitete Songs) meldet Schritt 1 als Fehler „unvollständig“. Sie werden erst übernommen, wenn alles eingetragen ist.
- Welche Karten gedruckt sind, steht automatisch in `gedruckt.json`. Den QR-Code erzeugt Schritt 2 selbst aus dem Link.
- Solange die Mappe in Excel geöffnet ist, liegt daneben eine Sperrdatei `~$Hitster.xlsx`. Sie ist harmlos, verschwindet beim Schließen und steht in der `.gitignore`.

### Aufbau eines Songs in `songs.json`

Ein Eintrag pro Spotify-Track. In `editions` steht, unter welcher Nummer er in welcher Version gedruckt ist:

```json
{
  "spotifyTrackUri": "spotify:track:6wUK8WB3cbNUAAGjNmKy3M",
  "title": "Suffocate",
  "artist": "Kayzo, Bad Omens",
  "artists": ["Kayzo", "Bad Omens"],
  "year": 2020,
  "tags": [],
  "editions": [
    { "version": "RT", "no": 7 }
  ]
}
```

Songs aus Playlists ([5.8](#58-playlists-laden-stufe-2)) stehen nie in `songs.json`. Sie haben statt `editions` die Kennung `qrCodeId` = `pl-<Spotify-Track-ID>` und als `category` den Namen der Playlist. Zusätzlich gibt es, falls Spotify sie liefert, die optionalen Felder `isrc` (Aufnahme-Kennung) und `albumType` (`album`, `single` oder `compilation`) für die Jahresprüfung ([5.10](#510-jahre-von-playlist-songs-prüfen)).

### Aufbau von `versions.json`

Entsteht in Schritt 1 aus dem Blatt „Versionen“:

```json
{
  "code": "RT",
  "sheet": "Rock & Techno",
  "name": "Rock & Techno",
  "style": "bubbles",
  "description": "",
  "active": true,
  "cardCount": 350
}
```

`cardCount` ist die Zahl der gültigen Karten dieser Version. Inaktive Versionen stehen mit `"active": false` und `cardCount` 0 drin.

---

## 2. Einmalige Einrichtung

Dieser Abschnitt ist für alle, die das Projekt zum ersten Mal auf ihren Rechner holen. Vorkenntnisse sind nicht nötig, wichtig ist nur die Reihenfolge: **2.1 → 2.2 → 2.3 → 2.4 → 2.5**.

**Was brauche ich wofür?** Beide Teile des Projekts lassen sich getrennt nutzen:

| Ich möchte … | Node.js | Python | Spotify |
|---|---|---|---|
| die Web-App starten | ✅ | – | eigene Spotify-App und Spotify Premium ([3.1](#31-spotify-app-anlegen-einmalig)) |
| Karten als PDF erzeugen | – | ✅ | – |
| Songs aus einer Playlist importieren | – | ✅ | eigene Spotify-App ([8.3](#83-songs-aus-einer-spotify-playlist-importieren)) |

Außerdem: ein Rechner mit Windows oder macOS, eine Internetverbindung, das Recht, Programme zu installieren, und zum Bearbeiten der Songliste Excel (oder ein Programm, das `.xlsx` speichern kann).

**Wo gebe ich die Befehle ein?** Im **Terminal**, also einem Fenster, in das man Befehle tippt und mit **Enter** abschickt. Am einfachsten geht das direkt in VS Code (Menü **Terminal → Neues Terminal**).
Befehle wie `npm install` funktionieren erst, wenn die Programme aus 2.1 installiert sind **und** das Terminal im Projektordner steht. Das ist der Ordner, in dem die Datei `package.json` liegt.

> Alle Befehle stehen in grauen Kästen und können 1:1 kopiert werden.
> Sie funktionieren unter **Windows (PowerShell / VS-Code-Terminal)** und **macOS**.
> **Mac:** Schreibe überall `python3` statt `python`.

### 2.1 Programme installieren

| Programm | Download | Hinweis |
|---|---|---|
| **Git** | https://git-scm.com/downloads | Standard-Einstellungen sind ok |
| **Node.js** (LTS, mind. 20.9) | https://nodejs.org | „LTS“-Version wählen. Der Befehl `npm` wird automatisch mitinstalliert |
| **Python** (3.10 oder neuer) | https://www.python.org/downloads/ | ⚠️ Windows: Haken bei **„Add python.exe to PATH“** setzen |
| **VS Code** | https://code.visualstudio.com | |

Danach den Rechner einmal neu starten (oder zumindest VS Code), damit alle Befehle gefunden werden.

### 2.2 Projekt klonen und in VS Code öffnen

1. VS Code öffnen → `Strg+Umschalt+P` (Mac: `Cmd+Shift+P`) → **„Git: Clone“** eintippen → Enter.
2. Die Adresse des Repositories einfügen → Enter. Du findest sie auf der GitHub-Seite des Projekts über den grünen Button **„Code“ → „HTTPS“** (Form: `https://github.com/<name>/hitster-diy.git`).
3. Einen Zielordner wählen → **„Öffnen“** klicken, wenn VS Code fragt.
4. Terminal öffnen: Menü **Terminal → Neues Terminal**. Alle folgenden Befehle gibst du dort ein.

**Andere Wege, falls das nicht klappt:**

- **Im Terminal:** erst mit `cd` in den gewünschten Zielordner wechseln, dann `git clone <Adresse>` ausführen. Danach in VS Code **Datei → Ordner öffnen…** und den neuen Ordner `hitster-diy` wählen.
- **Ohne Git:** auf GitHub **„Code“ → „Download ZIP“**, die Datei **entpacken** und den entpackten Ordner in VS Code öffnen. Spätere Änderungen musst du dann jedes Mal neu herunterladen.

Lege das Projekt am besten in einen normalen Ordner deines Benutzers (z. B. `Dokumente/Projekte`), nicht in einen mit OneDrive oder iCloud synchronisierten. Die Synchronisierung kann die Installation der Pakete stören.

Kontrolle – im Terminal eingeben:

```
ls
```

Erwartet: u. a. `package.json`, `scripts`, `src`, `Hitster.xlsx`. Dann bist du im richtigen Ordner. **Alle** folgenden Befehle werden hier ausgeführt.
Siehst du stattdessen nur einen Ordner `hitster-diy`, wechsle hinein:

```
cd hitster-diy
```

### 2.3 Versionen prüfen

```
git --version
node --version
npm --version
python --version
```

Erwartet z. B.: `git version 2.x`, `v22.x.x` (mind. `v20.9.0`), `10.x.x`, `Python 3.12.x`.
Was du nach der Tabelle oben nicht brauchst, darf fehlen.
Kommt „nicht gefunden“: Programm (neu) installieren und VS Code neu starten.
Windows-Sonderfall: Klappt `python` nicht, probiere `py` und nutze das dann überall.

### 2.4 Pakete installieren

Pakete sind fertige Bausteine, die das Projekt benutzt. Sie liegen nicht im Repository und müssen nach dem Klonen einmal heruntergeladen werden.

**Für die Web-App** – im Terminal, im Projektordner:

```
npm install
```

`npm` liest die Datei `package.json` und lädt alles in den neuen Ordner `node_modules`. Das kann ein paar Minuten dauern.
Erwartet am Ende: `added … packages`. Warnungen („npm warn …“) und Hinweise auf „vulnerabilities“ sind kein Abbruch. Entscheidend ist, dass am Ende kein `npm error` steht.

Den Befehl musst du nur wiederholen, wenn sich `package.json` geändert hat, z. B. nach einem `git pull`.

**Für die Druck-Skripte** – ebenfalls im Projektordner:

```
python -m pip install -r requirements.txt
```

Erwartet: `Successfully installed openpyxl-… reportlab-…` oder `Requirement already satisfied`.

Optional, aber empfohlen – damit Schritt 2 jeden erzeugten QR-Code automatisch probeliest (Selbsttest):

```
python -m pip install opencv-contrib-python-headless
```

### 2.5 Prüfen, ob alles funktioniert

**Druck-Skripte** (geht sofort, ohne Spotify-Zugang):

```
python scripts/generate_print_sheets.py --test
```

Erwartet: ein PDF mit 20 Karten im Ordner `ausgabe/test/`.

**Web-App:**

```
npm run dev
```

Erwartet: `✓ Ready`. Im Browser zeigt **http://127.0.0.1:3000** die Startseite. Beenden mit `Strg+C`.
Für die Anmeldung und zum Abspielen fehlen jetzt noch die Spotify-Zugangsdaten. Sie sind aus Sicherheitsgründen nicht im Repository, jeder legt eigene an. Weiter mit [Abschnitt 3](#3-web-app-lokal-starten).

### 2.6 Häufige Fehler bei der Einrichtung

**Klonen und Node.js / npm**

| Meldung | Ursache | Lösung |
|---|---|---|
| `Repository not found` beim Klonen | Adresse falsch oder das Repository ist privat | Adresse von der GitHub-Seite kopieren. Bei einem privaten Repository Zugriff geben lassen und bei GitHub anmelden |
| `npm` / `node` „wird nicht erkannt“ oder `command not found` | Node.js fehlt, oder das Terminal war bei der Installation schon offen | Node.js installieren ([2.1](#21-programme-installieren)), VS Code komplett schließen und neu öffnen |
| Windows: `npm.ps1 kann nicht geladen werden, da die Ausführung von Skripts auf diesem System deaktiviert ist` | PowerShell blockiert Skripte | `npm.cmd install` statt `npm install` eingeben (ebenso `npm.cmd run dev`). Oder dauerhaft erlauben: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `ENOENT … package.json` | Das Terminal steht im falschen Ordner | Mit `ls` prüfen, ob `package.json` zu sehen ist, sonst mit `cd hitster-diy` in den Projektordner wechseln |
| `EBADENGINE` / `Unsupported engine` oder Next.js verlangt eine neuere Node-Version | Node.js ist zu alt | Aktuelle LTS-Version installieren, VS Code neu starten |
| Windows: `EPERM` / `EBUSY` | Eine Datei ist gesperrt (laufende App, Virenscanner, OneDrive) | `npm run dev` mit `Strg+C` beenden, Projekt aus dem OneDrive-Ordner verschieben, erneut versuchen |
| Mac: `EACCES` / `permission denied` | Keine Schreibrechte im Ordner | Projekt in den eigenen Benutzerordner legen. Nicht `sudo npm install` verwenden |
| `ETIMEDOUT`, `ENOTFOUND`, `SELF_SIGNED_CERT_IN_CHAIN` | Keine Verbindung zum Paketserver, oft wegen VPN, Firmen- oder Schulnetz | Internet prüfen, VPN ausschalten oder ein anderes Netz nutzen |
| `npm install` ist mittendrin abgebrochen | Installation unvollständig | Ordner `node_modules` löschen und `npm install` erneut ausführen. Die Datei `package-lock.json` behalten |
| Hinweis auf „vulnerabilities“ | Automatische Sicherheitsprüfung von npm | Für den Start nicht nötig. Nicht `npm audit fix --force` ausführen, das kann Paketversionen unpassend ändern |
| `next` „wird nicht erkannt“ bei `npm run dev` | Die Pakete fehlen | Zuerst `npm install` ausführen |
| `npm run dev` startet auf Port 3001 | Port 3000 ist belegt, meist läuft die App schon in einem anderen Terminal | Das andere Terminal mit `Strg+C` beenden und neu starten. Die Spotify-Anmeldung ist auf Port 3000 eingestellt |

**Python**

| Meldung | Ursache | Lösung |
|---|---|---|
| `python` „wird nicht erkannt“ | Haken „Add python.exe to PATH“ fehlte bei der Installation | `py` statt `python` probieren oder Python mit gesetztem Haken neu installieren. Mac: `python3` |
| Windows: `python` öffnet den Microsoft Store | Python ist nicht installiert, Windows bietet nur den Store an | Python von python.org installieren, VS Code neu starten |
| `pip` „wird nicht erkannt“ | `pip` ist nicht direkt erreichbar | Immer `python -m pip …` verwenden, wie oben angegeben |
| Mac: `externally-managed-environment` | Das System schützt sein eigenes Python | Eine eigene Umgebung im Projektordner anlegen: `python3 -m venv .venv`, dann `source .venv/bin/activate`, danach den Installationsbefehl wiederholen. Das Aktivieren ist in jedem neuen Terminal nötig. Den Ordner `.venv` nicht ins Git aufnehmen |
| `No module named 'openpyxl'` / `'reportlab'` | Pakete fehlen oder wurden für ein anderes Python installiert | `python -m pip install -r requirements.txt` mit demselben Befehl (`python`, `py` oder `python3`) ausführen, mit dem du auch die Skripte startest |

Weitere Fehler beim Drucken, bei der Anmeldung und im Spiel stehen in [Abschnitt 12](#12-fehlerbehebung).

---

## 3. Web-App lokal starten

### 3.1 Spotify-App anlegen (einmalig)

Wer das Projekt geklont hat, legt hier eine **eigene** Spotify-App an. Im Repository sind keine Zugangsdaten enthalten.

Diese App ist **deine** App (Zugangsstufe 1). Ihre Zugangsdaten stehen in den Umgebungsvariablen.
Weitere Personen brauchen das hier nicht, sie richten ihren Zugang später in der App selbst ein ([Abschnitt 5.4](#54-eigener-spotify-zugang-stufe-2)).

Voraussetzungen von Spotify (Stand Dezember 2026):

- Der Besitzer der Spotify-Entwickler-App braucht **Spotify Premium**.
- Jede App im „Development Mode“ erlaubt **höchstens 5 freigeschaltete Nutzer**.
- Seit Juli 2026 sind pro Entwicklerkonto bis zu 25 Apps möglich. Das bringt aber **keine zusätzlichen Nutzer**, weil Nutzer- und API-Kontingent für das ganze Konto gelten. Mehr Personen gehen nur über eigene Apps anderer Leute (Stufe 2).
- Als Rückleitungs-Adresse ist **`localhost` verboten**. Lokal muss **`127.0.0.1`** benutzt werden, online eine **`https://`**-Adresse.
- Das Abspielen im Browser (Web Playback SDK) funktioniert nur mit einem **Premium-Konto**.
- Im Development Mode liefert Spotify die Songs nur von **eigenen oder gemeinsam bearbeiteten Playlists**. Playlists von Spotify selbst (z. B. „All Out 80s“) und von anderen Personen gehen nicht ([5.8](#58-playlists-laden-stufe-2)).
- Die Spotify Developer Policy verbietet Spiele und Quizze mit Spotify-Daten. YearWeGo bleibt deshalb **privat** und wird nicht öffentlich beworben.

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
4. Für das Import-Skript ([8.3](#83-songs-aus-einer-spotify-playlist-importieren)) unter **Settings → Redirect URIs** zusätzlich `http://127.0.0.1:8888/callback` eintragen → **„Add“** → **„Save“**.
5. Mitspieler mit eigenem Spotify-Konto: unter **„User Management“** deren Name und Spotify-E-Mail eintragen (max. 5).
   Empfohlene Platzplanung: **4 Plätze für Stufe 1, 1 Platz als Reserve zum Testen**. Alle weiteren Personen gehen über Stufe 2.

### 3.2 Zugangsdaten eintragen

1. Im VS-Code-Explorer (links) die Datei **`.env.example`** anklicken → Rechtsklick → **„Kopieren“** → Rechtsklick auf freie Fläche → **„Einfügen“**.
   Gibt es `.env.example` nicht: Rechtsklick auf freie Fläche → **„Neue Datei…“** und direkt mit Schritt 2 weitermachen.
2. Die Kopie umbenennen in **`.env.local`** (genau so, mit Punkt am Anfang).
3. `.env.local` öffnen und die Platzhalter ersetzen:

```
SPOTIFY_CLIENT_ID=hier_deine_client_id
SPOTIFY_CLIENT_SECRET=hier_dein_client_secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3000/api/auth/callback
MUSICBRAINZ_CONTACT=hier_deine_email_adresse
```

4. Speichern. ⚠️ Diese Datei **niemals** ins Git hochladen oder weitergeben. Das Secret ist wie ein Passwort.

`SPOTIFY_REDIRECT_URI` gilt für **alle** Anmeldungen, auch für die eigenen Apps anderer Personen (Stufe 2).
Der Assistent zeigt genau diesen Wert zum Kopieren an. Wer lokal mit einer eigenen App testet, muss daher die `127.0.0.1`-Adresse in seiner App eintragen.

`MUSICBRAINZ_CONTACT` ist **optional** und nur für die automatische Jahressuche bei Playlist-Songs da ([5.10](#510-jahre-von-playlist-songs-prüfen)).
Erlaubt ist eine E-Mail-Adresse oder eine `https://`-Adresse, z. B. die deiner App. Ein Konto bei MusicBrainz ist nicht nötig. Ohne den Wert ist die Jahressuche abgeschaltet, alles andere läuft normal.
Nach jeder Änderung an `.env.local` muss `npm run dev` neu gestartet werden.

### 3.3 Starten

Voraussetzung: `npm install` ist durchgelaufen ([2.4](#24-pakete-installieren)) und `.env.local` ist ausgefüllt (3.2). Dann im Terminal, im Projektordner:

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
2. Unter **„Environment Variables“** dieselben Werte wie in `.env.local` eintragen, aber mit der Vercel-Adresse:

   ```
   SPOTIFY_CLIENT_ID=hier_deine_client_id
   SPOTIFY_CLIENT_SECRET=hier_dein_client_secret
   SPOTIFY_REDIRECT_URI=https://<deine-app>.vercel.app/api/auth/callback
   MUSICBRAINZ_CONTACT=hier_deine_email_adresse
   ```

   (Versehentlich mitkopierte Leerzeichen am Anfang/Ende werden von der App automatisch entfernt.)
3. **„Deploy“** klicken.
4. Im **Spotify-Dashboard** (Settings → Redirect URIs) zusätzlich `https://<deine-app>.vercel.app/api/auth/callback` eintragen → **„Save“**. Die `127.0.0.1`-Adresse bleibt für die lokale Entwicklung drin.

Danach wird bei jedem `git push` automatisch neu veröffentlicht.

> Ändert sich die Vercel-Adresse, müssen **alle** Personen der Stufe 2 die neue Redirect URI in ihrer eigenen Spotify-App nachtragen.

### 4.2 Auf den Home-Bildschirm legen (iPhone)

1. Die Vercel-Adresse in **Safari** öffnen.
2. **Teilen-Symbol → „Zum Home-Bildschirm“** → „Hinzufügen“.
3. YearWeGo startet jetzt wie eine eigene App im Vollbild (ohne Safari-Leisten).

Gut zu wissen:

- In der Home-Bildschirm-App gibt es kein „Zum Aktualisieren ziehen“. Dafür ist oben rechts der **rote Pfeil im Kreis** (Neuladen-Button).
- Nach einem Update zeigt iOS manchmal noch den alten Stand. Dann den Neuladen-Button tippen, oder die App ganz schließen und neu öffnen.
- Kamera- und Spotify-Freigabe werden für die Home-Bildschirm-App separat abgefragt.
- Die Home-Bildschirm-App hat eigene Cookies und einen eigenen Speicher. Eine in Safari gespeicherte Client ID, Playlist-Auswahl, zwischengespeicherte Playlists oder Jahreskorrekturen gelten dort **nicht**, sie werden in der Home-Bildschirm-App getrennt eingerichtet.

---

## 5. So funktioniert die App

### 5.1 Spielablauf (Karten scannen)

1. **Mit Spotify anmelden** → Spotify fragt nach Erlaubnis → zurück zur App. Die Anmeldung bleibt gespeichert (Tokens als sichere HttpOnly-Cookies).
2. Der **Spotify-Player verbindet sich automatisch**. Ist er bereit, erscheint unter dem Spotify-Panel die grüne Zeile **„Spotify-Player bereit“**. Klappt es nicht, gibt es den Button **„Player neu verbinden“**.
3. **„Karte scannen“** → Kamera erlauben → QR-Code vor die Kamera halten. Die Seite scrollt den Scanner automatisch in die Bildschirmmitte.
4. Sobald der Code erkannt ist, **startet der Song sofort**. Im Rundenbildschirm gibt es Play/Pause und **„Nächste Karte“** (stoppt die Musik und öffnet direkt wieder die Kamera).

Wechselst du während einer Runde ins Menü oder eine andere Ansicht, läuft die Runde weiter und ist beim Zurückkehren unverändert da.

**Welche QR-Inhalte die App versteht:**

| Inhalt im QR-Code | Was passiert |
|---|---|
| Spotify-Track-Link (`https://open.spotify.com/track/<ID>`, auch `…/intl-de/track/<ID>`) | Song wird direkt abgespielt (Standard bei unseren gedruckten Karten, alte und neue) |
| Spotify-Kurzlink (`https://spotify.link/…`) | wird über `/api/spotify/resolve` aufgelöst, dann abgespielt. Führt der Link zu einem Album/einer Playlist, kommt eine Fehlermeldung |
| eigene Karten-ID mit Kürzel (z. B. `hitster://song/RT-7` oder `…/k/RT-7`) | Song wird über die Kartennummer in `songs.json` gesucht (Groß-/Kleinschreibung egal). Alte Nummern ohne Kürzel (`7`, `1001`) werden nicht mehr erkannt |
| alles andere | Fehlermeldung mit dem gelesenen Inhalt. Der Scanner sucht weiter |

Ein abgelehnter Code wird gemerkt und nicht ständig neu gemeldet.

**Design:** Pixel-Look im Stil eines Sandbox-Spiels: Pixel-Schrift (*Pixelify Sans*), Nachthimmel mit Sternen, blockige Buttons. Alle Farben und Bausteine (`px-panel`, `px-btn`, `px-drawer`, `px-reload` …) stehen in `src/app/globals.css`.

### 5.2 Zugangsstufen

Jedes Gerät hat eine von drei Stufen. Sie wird über `GET /api/auth/status` ermittelt (Hook `useAccessLevel`) und steht oben im Menü als **„Zugang: Gast / Basis / Eigener Zugang“**.

| Stufe | Name im Menü | Wann | Belegt Plätze in deiner Spotify-App |
|---|---|---|---|
| 0 | Gast | keine Spotify-Anmeldung, keine eigene Client ID | nein |
| 1 | Basis | angemeldet über **deine** App (Client ID + Secret aus den Umgebungsvariablen) | ja (User Management, max. 5) |
| 2 | Eigener Zugang | auf dem Gerät ist eine **eigene Client ID** gespeichert (eigene App oder die App eines Freundes) | nein |

- Die Stufe gilt **pro Gerät und Browser**. Ein Konto gibt es nicht.
- Stufe 2 gilt, sobald die Client ID gespeichert ist, auch wenn die Anmeldung danach noch fehlschlägt.
- Wer über die Client ID eines Freundes angemeldet ist, hat ebenfalls Stufe 2 und sieht alle Menüpunkte der Stufe 2.
- Wer als Besitzer der Standard-App selbst Playlists nutzen will, trägt über „Client ID eines Freundes eingeben“ die eigene Client ID ein und hat dann Stufe 2.
- Stufe 3 (Konto, geräteübergreifend) ist im Konzept optional und noch nicht gebaut.

### 5.3 Seitenmenü

Die **drei Striche oben links** öffnen das Menü von links. Es schließt per **Escape**, **Tipp auf den Hintergrund**, **„Schließen“** oder erneutem Tipp auf die drei Striche. Mit der Tastatur bleibt der Fokus im Menü (Tab / Umschalt+Tab), danach springt er zurück auf den Menü-Button. Solange es offen ist, scrollt die Seite dahinter nicht.

Das Menü zeigt nur, was auf der aktuellen Stufe nutzbar ist:

| Bereich | Menüpunkt | ab Stufe | Stand |
|---|---|---|---|
| Spiel-Modi | Karten scannen | 0 | ✅ |
| Spiel-Modi | Hitster-Versionen | 1 | ✅ ([5.9](#59-digital-spielen)) |
| Spiel-Modi | Eigene Playlist spielen | 2 | ✅ öffnet die Playlist-Auswahl ([5.8](#58-playlists-laden-stufe-2)) |
| Playlists | Playlists auswählen | 2 | ✅ ([5.8](#58-playlists-laden-stufe-2)) |
| Playlists | Jahre prüfen | 2 | ✅ ([5.10](#510-jahre-von-playlist-songs-prüfen)) |
| Nutzung & Rechte | Eigenen Spotify-Zugang einrichten | 0 | ✅ Assistent ([5.4](#54-eigener-spotify-zugang-stufe-2)) |
| Nutzung & Rechte | Client ID eines Freundes eingeben | 0 | ✅ ([5.5](#55-freunde-freischalten-und-client-id-eines-freundes)) |
| Nutzung & Rechte | Freunde freischalten | 2 | ✅ Anleitung ([5.5](#55-freunde-freischalten-und-client-id-eines-freundes)) |
| Nutzung & Rechte | Zugang zurücksetzen | 1 | ✅ ([5.6](#56-zugang-zurücksetzen)) |
| Hilfe | Hilfe | 0 | ✅ Spielablauf und typische Fehler für Spieler |
| Hilfe | Datenschutz | 0 | ✅ Datenschutzerklärung, „Gespeicherte Playlists löschen“ ([5.11](#511-datenschutz)) |

**„Zurück“** führt zur vorher geöffneten Ansicht, ein Tipp auf den Titel **YearWeGo** immer zur Startseite. Nach dem Neuladen der Seite führt „Zurück“ zur Startseite.

Die gewählte Ansicht steht im Anker der Adresse (z. B. `…/#setup`) und bleibt beim Neuladen erhalten.
Reicht die Stufe für eine Ansicht nicht (mehr), z. B. nach dem Zurücksetzen, zeigt die App die Startseite.
Alle Menüpunkte samt Mindeststufe stehen in `src/components/ui/menuItems.tsx`.

### 5.4 Eigener Spotify-Zugang (Stufe 2)

Jede Person legt **einmalig eine eigene Spotify-App** an und gibt **nur deren Client ID** ein. Die Anmeldung läuft dann mit **PKCE** (eine OAuth-Variante ohne Client Secret).
Die Client ID ist kein Geheimnis und liegt nur als Cookie auf dem Gerät. Jede Person verbraucht dabei ihr eigenes API-Kontingent, deins wird entlastet.

**Menü → „Eigenen Spotify-Zugang einrichten“** startet den Assistenten (etwa 5 Minuten):

| Schritt | Inhalt |
|---|---|
| 1 | „Hast du Spotify Premium?“ – ohne Premium geht es nicht (Hinweis) |
| 2 | Button **„Spotify-Entwicklerseite öffnen“** (fester Link auf `developer.spotify.com/dashboard`, neuer Tab) |
| 3 | Werte für „Create app“ mit **Kopieren-Buttons**: App name `YearWeGo`, Beschreibung `Privates Musikquiz`, **Redirect URI** (kommt vom Server, exakt übernehmen). Danach Haken bei **Web API** und **Web Playback SDK**, „Save“ |
| 4 | **Client ID** eintragen, mit Sofortprüfung (genau 32 Zeichen, nur 0–9 und a–f; Leerzeichen und Großbuchstaben werden beim Einfügen bereinigt) |
| 5 | **„Speichern und Verbindung testen“**: Client ID wird gespeichert, eine bestehende Anmeldung auf dem Gerät endet, dann geht es zu Spotify |
| 6 | **Verbindung prüfen** nach der Rückkehr: grüner Pixel-Haken „Verbunden“ oder ein Hinweis, was zu tun ist |
| 7 | Fertig: Zusammenfassung, „Zum Spiel“. Im Menü steht jetzt „Zugang: Eigener Zugang“ |

Schlägt die Anmeldung fehl, springt der Assistent direkt zum passenden Schritt:

| Fehler | Bedeutung | Sprung zu |
|---|---|---|
| `custom_redirect_uri` | Redirect URI fehlt in der eigenen App oder weicht ab | Schritt 3 |
| `custom_invalid_client` | Spotify kennt die Client ID nicht (falsch kopiert oder App gelöscht) | Schritt 4 |
| `custom_user_not_allowed` | Spotify antwortet mit 403: Konto nicht im User Management oder Besitzer ohne Premium | Schritt 6 (mit Anleitung) |
| Spotify leitet gar nicht zurück | Spotify zeigt „INVALID_CLIENT“; erkannt über eine Markierung im sessionStorage, auch nach der Zurück-Taste in Safari | Schritt 6 (Hinweis mit Links zu Schritt 3 und 4) |

### 5.5 Freunde freischalten und Client ID eines Freundes

Wer Stufe 2 hat, kann bis zu **5 Personen** in der eigenen Spotify-App freischalten. Diese brauchen dann **keine eigene App**.

**Menü → „Freunde freischalten“** (ab Stufe 2) erklärt:

1. Im Spotify-Dashboard der eigenen App unter **Settings → User Management** Name und Spotify-E-Mail der Person eintragen → „Add user“.
2. Die **Client ID** weitergeben (kein Geheimnis). Das **Client Secret** nie weitergeben.
3. Die Freunde öffnen die App-Adresse (wird angezeigt), wählen **Menü → „Client ID eines Freundes eingeben“**, fügen die Client ID ein und melden sich mit ihrem eigenen Spotify-Konto an. Premium ist für die Wiedergabe nötig.

Läuft das Premium des App-Besitzers aus, funktioniert dessen App auch für alle seine Freunde nicht mehr.

### 5.6 Zugang zurücksetzen

**Menü → „Zugang zurücksetzen“** (ab Stufe 1) fragt nach einer Bestätigung und löscht dann auf diesem Gerät die gespeicherte Client ID und alle Spotify-Tokens. Der Player wird getrennt, das Gerät ist wieder **Gast** (Stufe 0).
Die Spotify-App im Dashboard bleibt bestehen und kann jederzeit wieder eingetragen werden.

### 5.7 Technik: Anmeldung, Cookies, Routen

Die App kennt zwei Anmeldewege. Welcher gilt, entscheidet der Server bei **jeder Anfrage** anhand des Cookies `yearwego_client_id` (`getClientConfig()` in `src/lib/spotify/auth.ts`):

| | `secret` (Stufe 1) | `pkce` (Stufe 2) |
|---|---|---|
| Client ID | `SPOTIFY_CLIENT_ID` | aus Cookie `yearwego_client_id` |
| Client Secret | `SPOTIFY_CLIENT_SECRET` (nur Server) | keins |
| Login | wie bisher | zusätzlich `code_challenge_method=S256` und `code_challenge` |
| Token-Tausch / Erneuerung | Authorization-Header mit Secret | `client_id` und `code_verifier` im Body |
| nach dem Token-Tausch | – | Kontoprüfung `GET /v1/me` (bei 403 keine Tokens) |

**Berechtigungen (Scopes):** `streaming`, `user-read-email`, `user-read-private` (verlangt das Web Playback SDK), `user-modify-playback-state` (Song starten) und seit Phase 3 `playlist-read-private`, `playlist-read-collaborative`. `user-read-playback-state` fragt die App seit Phase 5 nicht mehr an, weil sie es nicht braucht. Bestehende Anmeldungen laufen unverändert weiter.
Wer sich vor Phase 3 angemeldet hat, sieht im Spotify-Panel den Hinweis **„Für Playlists bitte einmal neu anmelden“** mit Button. Spotify zeigt bei der Neuanmeldung die neuen Rechte an.

**Cookies** (alle HttpOnly, SameSite=Lax, in Produktion Secure):

| Cookie | Pfad | Laufzeit | Inhalt |
|---|---|---|---|
| `yearwego_client_id` | `/` | 1 Jahr | eigene Client ID (Stufe 2) |
| `spotify_access_token`, `spotify_token_expires_at` | `/` | ca. 1 Stunde | Access Token und Ablaufzeit |
| `spotify_refresh_token` | `/` | 1 Jahr | Refresh Token (bei PKCE nach jeder Erneuerung ein neuer) |
| `spotify_scope` | `/` | 1 Jahr | von Spotify erteilte Rechte (für `canReadPlaylists`) |
| `spotify_auth_state` | `/api/auth` | 10 Minuten | CSRF-Schutz der Anmeldung |
| `spotify_pkce_verifier` | `/api/auth` | 10 Minuten | PKCE Code Verifier (64 Zeichen), nach dem Callback gelöscht |
| `yearwego_return_to` | `/api/auth` | 10 Minuten | Rücksprungziel nach der Anmeldung (nur `setup` erlaubt) |

Schlägt die Erneuerung des Tokens fehl, löscht `/api/auth/token` alle Token-Cookies und `spotify_scope` (mit Pfad `/`).

**Routen:**

| Route | Zweck |
|---|---|
| `GET /api/auth/login` (`?returnTo=setup`) | startet die Anmeldung über den passenden Weg |
| `GET /api/auth/callback` | Rückkehr von Spotify, prüft State, tauscht den Code, setzt Cookies (inkl. `spotify_scope`), leitet nach `/` bzw. `/?view=setup` |
| `GET /api/auth/token` | gültiger Access Token, erneuert bei Bedarf |
| `POST /api/auth/logout` | löscht die Token-Cookies und `spotify_scope`, nur von der eigenen Seite aus (Origin-Prüfung) |
| `GET /api/auth/status` | `{ authenticated, canReadPlaylists, clientSource: "default" \| "custom", redirectUri }` – nie Tokens oder die Client ID selbst |
| `POST /api/auth/client-id` | Body `{ "clientId": "…" }`: prüft das Format, setzt das Cookie, löscht alte Tokens |
| `DELETE /api/auth/client-id` | Zugang zurücksetzen: Client ID und Tokens löschen |
| `GET /api/spotify/playlists` | `{ playlists: PlaylistSummary[] }` – alle eigenen und gefolgten Playlists (höchstens 500) mit `ownedOrCollaborative` |
| `GET /api/spotify/playlist/{id}?offset=0` | eine Seite (50 Einträge) als `PlaylistPage`: Songs, `nextOffset`, `total`, `snapshotId`, `name`, `skipped`. Fremde Playlist: 403 `not_owned` |
| `GET /api/spotify/resolve?url=…` | `{ trackId }` zu einem Kurzlink von `spotify.link` oder `spotify.app.link`. Folgt höchstens 5 Weiterleitungen und prüft bei jeder den Host |
| `GET /api/year/{isrc}` | `{ year: 1982 }` oder `{ year: null }` – frühestes Jahr laut MusicBrainz. Höchstens etwa eine Anfrage pro Sekunde an MusicBrainz (je Server-Instanz), gefundene Songs bleiben 30 Tage zwischengespeichert. Fehler: 400 (ISRC ungültig), 502, 503 (ausgelastet oder `MUSICBRAINZ_CONTACT` fehlt), 504 |

Die Playlist-Routen fragen Spotify nur serverseitig ab (`src/lib/spotify/serverApi.ts`): Token aus dem Cookie, nur Pfade unter `https://api.spotify.com/v1/`, Zeitlimit 8 s.
Fehlercodes an den Browser: `token_expired` (401, der Browser holt über `/api/auth/token` einen neuen Token und versucht es **einmal** erneut), `rate_limited` (429 mit `Retry-After`, keine automatische Wiederholung), `spotify_timeout` (504), `spotify_error` (502), `invalid_id` / `invalid_offset` (400).

**Song-Suche in der App** (`src/lib/game/songDatabase.ts`):

| Funktion | Wozu |
|---|---|
| `findSongByCardId("RT-7")` | Song zu einer Kartennummer mit Kürzel, sonst `null` |
| `findSongByTrackUri(uri)` | Song zu einem Spotify-Track |
| `getVersions()` | alle aktiven Hitster-Versionen aus `versions.json`, in der Reihenfolge der Excel |
| `getSongsByVersion("RT")` | alle Songs einer Version, nach Nummer sortiert |
| `getSongsByVersions(["RT", "NU"])` | Songs mehrerer Versionen ohne Doppelungen, dazu die Anzahl der entfernten |
| `getSongCount()` | Anzahl der Songs in `songs.json` |

`songs.json` und `versions.json` werden nur von dir per `git push` geändert. Die App hat keine Route, die sie schreibt.

Sicherheitsregeln, die schon umgesetzt sind:

- Nutzer geben **nie** ein Client Secret ein; Stufe 2 läuft nur über PKCE.
- Die Redirect URI baut der Server immer aus `SPOTIFY_REDIRECT_URI`, nie aus Eingaben. Rücksprungziele nur aus einer festen Liste (`src/lib/spotify/returnTo.ts`).
- `/api/auth/client-id` und `/api/auth/logout` nehmen nur Anfragen von der eigenen Seite an (Origin-Prüfung, `src/lib/server/sameOrigin.ts`). `client-id` nimmt nur JSON bis höchstens 1 KB an.
- `/api/auth/callback` gibt nur bekannte Fehlercodes von Spotify an die App weiter und prüft die Token-Antwort, bevor Cookies gesetzt werden. Unbekannte Codes in `?authError=…` zeigt die App nicht an.
- Die Playlist-Routen sind **kein offener Proxy**: feste Spotify-Adresse, geprüfte Playlist-ID (22 Zeichen) und `offset` (0–10.000), alle Antworten mit `Cache-Control: no-store`.
- Logs enthalten nur Statuscodes und Fehlercodes, keine Tokens, keine Playlist-Namen und keine vollständigen Spotify-Antworten.
- Die Jahressuche ruft nur eine feste MusicBrainz-Adresse mit geprüftem ISRC (12 Zeichen) ab. Spotify-Tokens und Nutzerdaten gehen nicht an MusicBrainz. Die Route verlangt keine Anmeldung, ist aber begrenzt (siehe unten).
- Die Kurzlink-Auflösung ist **kein offener Proxy**: Sie verfolgt Weiterleitungen von Hand und ruft nur `spotify.link` und `spotify.app.link` ab. Führt eine Weiterleitung auf einen anderen Host, bricht sie ab.
- **Anfragegrenzen** pro IP-Adresse und Minute (`src/lib/server/rateLimit.ts`): `client-id` 10, `login` 20, `playlists` 20, `resolve` 30, `token` 60, `year` 60, `playlist/{id}` 120. Darüber antwortet die Route mit 429 und `Retry-After`. Die Zähler liegen im Arbeitsspeicher jeder Server-Instanz, das ist nur eine Grundsicherung.
- **Sicherheits-Header** (`next.config.ts`): Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (Kamera nur für die eigene Seite). HSTS setzt Vercel selbst.
- Links im Assistenten gehen nur auf `developer.spotify.com`. Playlist-Bilder werden nur von `https://`-Adressen übernommen.

Bekannte Grenzen, bewusst so gelassen:

- **Access Token im Browser:** `/api/auth/token` gibt den Access Token an JavaScript im Browser, weil das Web Playback SDK ihn verlangt. Er gilt höchstens eine Stunde. Nur der Refresh Token bleibt ausschließlich im HttpOnly-Cookie.
- **`'unsafe-inline'` bei `script-src`:** Next.js schreibt eigene Inline-Skripte in die Seite. Mit einer CSP in `next.config.ts` geht es deshalb nicht ohne `'unsafe-inline'`. Ein eingeschleustes Inline-Skript würde die CSP also nicht aufhalten. Schutz davor ist, dass alle Ausgaben über React laufen und es kein `dangerouslySetInnerHTML` gibt. Der strengere Weg mit Nonces bräuchte eine `proxy.ts` und dynamisch gerenderte Seiten.

### 5.8 Playlists laden (Stufe 2)

**Menü → „Playlists auswählen“** (ab Stufe 2) baut aus eigenen Playlists einen Kartenstapel zum digitalen Spielen ([5.9](#59-digital-spielen)).

1. Beim ersten Öffnen lädt die App die Liste deiner Playlists mit Bild, Name und Anzahl Songs. Doppelt gelieferte Playlists erscheinen nur einmal.
2. Playlists anhaken (höchstens 50). Playlists, die dir nicht gehören, sind **ausgegraut** („Nicht deine Playlist“) und lassen sich nicht wählen.
3. **„Stapel laden“**: Fortschrittsbalken mit z. B. „Lade Playlist 2 von 3: Boomer Hitser – 150 von 500“, jederzeit **„Abbrechen“**.
4. Ergebnis z. B. **„3 Playlists · 412 Karten (8 doppelte entfernt)“** und Button **„Digital spielen“**.

Was dabei passiert:

- Übernommen werden nur echte Songs: keine Podcasts, keine lokalen Dateien, keine Einträge ohne Titel, Interpret oder Jahr (Jahr `0000` gilt als fehlend). Das Jahr stammt aus dem Erscheinungsdatum des Albums.
- Doppelte Songs (gleiche Spotify-Track-URI) werden beim Zusammenführen entfernt.
- **Zwischenspeicher im localStorage:** Pro Playlist werden `snapshot_id` und die umgewandelten Songs gespeichert (`yearwego:playlist:v1:<id>`), die Auswahl unter `yearwego:selection:v1`. Beim nächsten Laden prüft eine Abfrage der ersten Seite, ob sich die Playlist geändert hat. Nur dann wird sie neu geladen, sonst kommt sie sofort aus dem Speicher. Ist der Speicher voll, werden die ältesten Playlists gelöscht.
- Auswahl und Stapel bleiben beim Wechsel der Ansicht erhalten (der Hook `usePlaylistDeck` liegt in `page.tsx`). Nach dem Neuladen der Seite ist die Auswahl wieder da, der Stapel wird mit „Stapel laden“ schnell aus dem Zwischenspeicher gebaut.
- Playlist-Songs stehen nie in der Excel und haben keine Kartennummer. In der App heißen sie `pl-<Track-ID>`.

**Nur eigene Playlists:** Spotify gibt im Development Mode nur die Songs von Playlists heraus, die dir gehören oder an denen du mitarbeitest. Playlists von Spotify selbst (z. B. „All Out 80s“) und von anderen Personen gehen nicht.
**So geht’s schnell:** In der Spotify-App die Playlist öffnen, auf die drei Punkte (⋯) tippen, „Zu anderer Playlist hinzufügen“ → „Neue Playlist“. Danach in YearWeGo **„Liste aktualisieren“** tippen, die Kopie erscheint als eigene Playlist. Dieser Hinweis steht auch direkt in der Ansicht.

### 5.9 Digital spielen

Digital spielen heißt: Die App zieht die Karten, gedruckte Karten sind nicht nötig. Voraussetzung sind die Anmeldung bei Spotify und ein bereiter Player (beides auf der Startseite).

**Kartenstapel wählen:**

| Quelle | ab Stufe | Weg |
|---|---|---|
| Hitster-Versionen | 1 | Menü → „Hitster-Versionen“ → eine oder mehrere ankreuzen → „Digital spielen“ |
| Eigene Playlists | 2 | Menü → „Eigene Playlist spielen“ → Stapel laden ([5.8](#58-playlists-laden-stufe-2)) → „Digital spielen“ |

Bei mehreren Versionen werden doppelte Songs entfernt, also gleicher Spotify-Track oder gleicher Interpret und Titel. Unter der Auswahl steht z. B. „2 Versionen · 1.007 Karten (28 doppelte entfernt)“. Versionen und Playlists lassen sich nicht zusammen mischen.

**Ablauf:**

1. **„Karte ziehen“**: Eine zufällige Karte wird verdeckt gezogen, der Song startet sofort. Pause, Fortsetzen und „Song von vorne“ sind jederzeit möglich.
2. **„Aufdecken“** zeigt Interpret, Jahr und Titel in der Jahresfarbe. Das Muster der gedruckten Karte wird nicht nachgebildet. Bei Hitster-Versionen steht die Kartennummer klein darunter.
3. **„Nächste Karte“** stoppt die Musik und zieht weiter. Oben steht z. B. „37 von 412 gespielt“.
4. Sind alle Karten gespielt oder tippst du auf **„Neu mischen“**, beginnt der Stapel von vorn.

Das Spiel bleibt beim Wechsel der Ansicht erhalten, nach dem Neuladen der Seite ist es weg. Eine andere Auswahl startet ein neues Spiel. Scannen und digitales Spiel teilen sich den Player, es läuft immer nur ein Song.

### 5.10 Jahre von Playlist-Songs prüfen

Spotify nennt das Jahr des **Albums**. Bei Remastern und Compilations ist das oft nicht das Originaljahr. Deshalb gibt es für Playlist-Songs drei Hilfen. Bei Hitster-Versionen gilt dagegen **immer das Jahr aus der Excel**.

**1. Hinweise:** Die App markiert Songs als verdächtig, wenn das Jahr unplausibel oder sehr aktuell ist, der Titel einen Zusatz wie „Remaster“ oder „Live“ hat oder der Song von einer Compilation stammt.

**2. Von Hand, Menü → „Jahre prüfen“ (ab Stufe 2):** zeigt die Karten des geladenen Stapels, verdächtige zuerst. Karte antippen, Jahr eintragen, „Speichern“. Stimmt das Jahr schon, unverändert speichern, dann gilt es als geprüft. „Zurücksetzen“ stellt das Jahr von Spotify wieder her.

**3. Automatisch über MusicBrainz:** MusicBrainz ist eine freie Musikdatenbank. Beim **Ziehen** einer Playlist-Karte fragt die App dort im Hintergrund nach dem frühesten Jahr. Die Anfrage nutzt die Aufnahme-Kennung (ISRC), höchstens einmal pro gezogener Karte, und hält die Musik nicht auf. Ist das gefundene Jahr früher als das von Spotify, wird es gespeichert. Fehler bleiben ohne Meldung, dann gilt das Spotify-Jahr. Nötig ist `MUSICBRAINZ_CONTACT` ([3.2](#32-zugangsdaten-eintragen)).

Vorrang: **von Hand → MusicBrainz → Spotify**. Ein von Hand gespeichertes Jahr wird nie automatisch überschrieben.

| Text unter dem Jahr | Bedeutung |
|---|---|
| korrigiert | Das Jahr weicht von Spotify ab (von Hand oder laut MusicBrainz) |
| geprüft | Das Spotify-Jahr wurde von Hand oder durch MusicBrainz bestätigt |
| kein Text | Hitster-Version oder nicht bestätigt |

Gut zu wissen:

- Korrekturen liegen im localStorage (`yearwego:years:v1`) und gelten nur **auf diesem Gerät**. Sie ändern weder `Hitster.xlsx` noch `songs.json`.
- Deckst du auf, bevor MusicBrainz geantwortet hat, kann das Jahr auf der offenen Karte noch auf das frühere springen.
- Hat ein Remaster einen eigenen ISRC, kennt MusicBrainz darunter oft nur das spätere Jahr. Dann hilft nur die Korrektur von Hand.

### 5.11 Datenschutz

**Menü → „Datenschutz“** erklärt in einfacher Sprache, welche Daten anfallen: Cookies der Spotify-Anmeldung und die Client ID, Playlists und Jahreskorrekturen im Browser-Speicher, ISRC-Anfragen an MusicBrainz, Hosting bei Vercel.

- Der Button **„Gespeicherte Playlists löschen“** entfernt alle gespeicherten Playlists und die Auswahl (`clearAllCache()` in `deckCache.ts`). Jahreskorrekturen bleiben erhalten. Ein schon geladener Stapel ist bis zum Neuladen der Seite noch spielbar.
- ⚠️ Name und E-Mail stehen oben in `src/components/info/PrivacyInfo.tsx` (`RESPONSIBLE_NAME`, `RESPONSIBLE_EMAIL`). Vor der Weitergabe an andere selbst eintragen und bei Änderungen `LAST_UPDATED` anpassen. Eine Anschrift wird bewusst nicht angezeigt. Steht der Quellcode nicht mehr öffentlich auf GitHub, `IS_SOURCE_PUBLIC` auf `false` setzen.
- Der Abschnitt „Was bewusst nicht geregelt ist“ nennt offen: ungeklärte Anwendbarkeit der DSGVO im privaten Kreis, kein Vertrag zur Auftragsverarbeitung mit Vercel (gibt es im Tarif Hobby nicht), keine Postanschrift, öffentlicher Quellcode.
- Der Text nennt die Rechtsgrundlagen, die Übermittlung an Vercel in die USA (EU-US Data Privacy Framework) und die Protokolle im Vercel-Tarif Hobby (etwa 1 Stunde). Wechselt das Projekt den Tarif oder kommen Dienste wie Analyse-Werkzeuge dazu, muss der Text angepasst werden.
- „Abmelden“ trennt die Verbindung zu Spotify. Der Server speichert keine Spotify-Daten, deshalb gibt es dort nichts nachträglich zu löschen (Spotify Developer Policy: Löschung spätestens 5 Tage nach dem Trennen).
- Ändert sich, welche Daten die App speichert oder an wen sie gehen, muss der Text in `PrivacyInfo.tsx` mitgeändert werden.

**Menü → „Hilfe“** fasst für Spieler zusammen: Anmeldung, Karten scannen, Hitster-Versionen, eigene Playlists und typische Fehlermeldungen mit Lösung.

---

## 6. Karten erstellen – Schritt 1: Excel → songs.json

Das Skript liest das Blatt **„Versionen“** und alle **aktiven** Songblätter und baut daraus bei jedem Lauf **komplett neu**:

- `src/data/songs.json` – ein Eintrag pro Spotify-Track mit allen Versionen, in denen er vorkommt
- `src/data/versions.json` – die Hitster-Versionen mit Anzahl Karten
- `ausgabe/pruefung/pruefliste.csv` – alle Fehler und Warnungen

Weil alles aus der Excel neu entsteht, gibt es kein `--aktualisieren` mehr: Korrekturen in der Excel sind nach dem nächsten Lauf immer drin.
Stattdessen zeigt das Skript, was sich gegenüber der bisherigen `songs.json` geändert hat (neu, geändert, entfernt).

**1.** Excel speichern und **schließen** (das Skript liest nur den gespeicherten Stand).

**2.** Ausführen:

```
python scripts/excel_to_songs.py Hitster.xlsx
```

Erwartete Ausgabe (Beispiel mit dem Stand vom 9. 12. 2026, gekürzt):

```
Änderungen gegenüber der bisherigen songs.json
  neu: 0
  geändert: 0
  entfernt: 0

Songs gesamt: 500
Karten je Version:
  RT  Rock & Techno         350
  GR  Guilty & Random        68
  KU  Kurios                 82
  Tracks in mehreren Versionen: 0

1 Fehler, 17 Warnungen -> ausgabe/pruefung/pruefliste.csv
ACHTUNG – Zeilen mit Fehlern fehlen in songs.json, bitte Prüfliste ansehen.
-> src/data/songs.json
-> src/data/versions.json
```

**3.** `ausgabe/pruefung/pruefliste.csv` öffnen (mit Excel). Spalten: `Art; Version; Blatt; No; Song; Hinweis`.

| Art | Beispiele | Was tun? |
|---|---|---|
| **Fehler** – Zeile fehlt in `songs.json` | unvollständig (z. B. Link fehlt), Link ist kein Spotify-Track, Jahr oder No keine Zahl, gleiche No zweimal in einer Version, gleicher Track zweimal in einer Version | In der Excel beheben, Skript neu ausführen |
| **Fehler** – Skript schreibt **gar nichts** | gleicher Track in zwei Versionen, aber mit anderem Jahr, Titel oder Interpret („dort aber Jahr „2015“ statt „2016““) | Angaben in beiden Blättern angleichen, denn gedruckte Rückseiten müssen gleich sein. Dann neu ausführen |
| **Warnung** – nur ein Hinweis | Jahr unplausibel oder aktuelles Jahr (Remaster statt Original?), Titel mit Zusatz („Remaster“, „Live“, „Version“ …), gleicher Interpret und Titel mit anderem Track, Blatt steht nicht im Blatt „Versionen“ | Prüfen. Stimmt alles, **nichts tun** (die Warnung erscheint bei jedem Lauf wieder) |

Bei Warnungen konkret:

- **Jahr stimmt:** nichts tun.
- **Jahr ist falsch** (z. B. Jahr der Neuauflage): in der Excel korrigieren und Schritt 1 neu ausführen. Ist die Karte schon gedruckt, stimmt ihre Rückseite nicht mehr → nachdrucken ([12.1](#121-druck-werkzeuge-und-einrichtung), „Karte falsch gedruckt“).
- **Titelzusatz soll nicht auf die Karte:** Titel in der Excel kürzen oder den Spotify-Link der Originalaufnahme eintragen.

**Was das Skript sonst noch prüft** und dann mit klarer Meldung abbricht (es entsteht keine Datei):
fehlendes Blatt „Versionen“, fehlendes oder doppeltes Kürzel, Kürzel nicht aus zwei Großbuchstaben, `aktiv` weder `ja` noch `nein`, fehlendes Songblatt einer aktiven Version, fehlende Pflichtspalte.

> Nach Schritt 1 die geänderten Dateien `songs.json` und `versions.json` ins Git pushen, damit auch die Online-App (Vercel) die neuen Songs kennt.

---

## 7. Karten erstellen – Schritt 2: Druck-PDF

### 7.1 QR-Codes – nichts zu tun

Schritt 2 erzeugt für jeden Song den QR-Code **selbst** aus dem Spotify-Link der Excel.
Du musst keine Webseite mehr benutzen, nichts herunterladen und nichts umbenennen.

Die Codes sind **statisch**: Im Code steht direkt `https://open.spotify.com/track/<ID>`, ohne Umweg über einen fremden Dienst.
Sie können also nie ablaufen und brauchen kein Konto (siehe [Abschnitt 11.1](#111-qr-codes-statisch-oder-dynamisch)).

Auf der QR-Seite steht sonst nichts, auch keine Kartennummer. Gemischte Stapel lassen sich über das Muster der Songseite wieder nach Versionen sortieren.

### 7.2 Muster der Songseite

Jede Hitster-Version hat ihr eigenes Muster. So erkennt man schon an der Rückseite, aus welcher Version eine Karte ist.
Das Muster kommt aus der Spalte **„Muster“** im Blatt „Versionen“ (in `versions.json` das Feld `style`):

| Version | Muster |
|---|---|
| RT – Rock & Techno | **bubbles** |
| GR – Guilty & Random | **verlauf** – jede Karte verläuft anders (Richtung, Form, Lichtpunkt) |
| KU – Kurios | **leder** |
| NU – Nuermi | **streifen** – diagonale Retro-Streifen in 3–4 Tönen |
| unbekanntes oder leeres Muster | **bubbles** (mit Hinweis beim Druck) |

**Weitere Muster zur Auswahl für neue Versionen:**

| Muster | Aussehen |
|---|---|
| `polaroid` | gedrehte, halbtransparente Fotorahmen mit Klebestreifen |
| `konfetti` | Punkte, Papierstreifen, Kringel und Sternchen |
| `vinyl` | Schallplatte mit Rillen, Etikett in einer Ecke |
| `kassette` | Musikkassette mit Etikettstreifen, Spulen zwischen Jahr und Titel |
| `tapete` | 70er-Tapete mit runden Ornamenten (Ringe, Blüten oder Bögen) |
| `neon` | 80er-Synthwave: Sonne am Horizont, Neon-Gitter |
| `sonne` | Sunburst-Strahlen von einem Punkt aus, 70er-Look |

Alle Muster nutzen die Jahresfarbe als Grundton und dunkeln leicht ab, damit die weiße Schrift lesbar bleibt.

Das passiert automatisch, du musst nichts angeben. Die QR-Seite sieht bei allen Mustern gleich aus.
Alle Muster außer Leder sehen pro Karte unterschiedlich aus (berechnet aus der Kartennummer, z. B. „RT-7“), aber bei jedem Nachdruck derselben Karte wieder gleich.
Hinweis: Karten, die **vor** der Umstellung am 9. 12. 2026 gedruckt wurden, haben ein etwas anderes Bubbles-/Verlauf-Muster als ihr Nachdruck. Farbe, Texte und QR-Code bleiben gleich.

Alle 11 Muster in allen Jahresfarben auf **einer** (breiten) Seite ansehen, eine Spalte je Muster. Über jeder Spalte steht, welche aktiven Versionen das Muster nutzen, sonst „unbenutzt“. Jede Zeile ist eine andere Beispielkarte, deshalb sieht man dort auch, wie unterschiedlich die Karten eines Musters ausfallen:

```
python scripts/generate_print_sheets.py --vorschau
```

→ `ausgabe/vorschau/<Datum>_Stile-Vorschau.pdf`

Nur zum Ausprobieren alle Karten in **einem** Muster: z. B. `--test --version NU --stil vinyl`. Der Dateiname endet dann auf `_nur-vinyl`.
**Muster für eine Version festlegen:** in der Spalte „Muster“ im Blatt „Versionen“ eintragen, dann Schritt 1 ausführen.

### 7.3 Testbogen erzeugen

```
python scripts/generate_print_sheets.py --test
```

Der Testbogen enthält **einen vollen Bogen Karten aus allen aktiven Versionen gemischt** (also alle Muster). Bei A3 sind das 20 Karten, bei SRA3 24.
Mit `--version` lässt sich der Testbogen auf bestimmte Versionen beschränken, z. B. `--test --version KU`.

Erwartete Ausgabe (Beispiel):

```
ausgabe/test/2026-12-09_Testbogen_20-Karten_1-Bogen_A3.pdf
  1 Bögen A3 à 20 Karten, 20 Karten
  Versionen: RT 7, GR 7, KU 6
  Muster: bubbles 7, verlauf 7, leder 6
  QR: 20 erzeugt, 0 aus PNG
  Inhaltsliste: ausgabe/test/2026-12-09_Testbogen_20-Karten_1-Bogen_A3_Inhalt.csv
QR-Selbsttest: alle 20 erzeugten Codes gelesen und mit dem Spotify-Link verglichen – ok.
```

Steht dort `QR-Selbsttest übersprungen`, ist das optionale Paket aus [Abschnitt 2.4](#24-pakete-installieren) nicht installiert. Das PDF ist trotzdem in Ordnung.

Das PDF öffnen: **Seite 1 = QR-Seite (ohne Nummer), Seite 2 = Songseite.** Ein paar Codes vom Bildschirm mit der App scannen.

### 7.4 Endgültige Druckdatei erzeugen

**Eine Version drucken** (immer vollständig, auch Songs, die schon in anderen Versionen gedruckt sind):

```
python scripts/generate_print_sheets.py --version KU --merken
```

→ `ausgabe/druck/<Datum>_Druck_KU_82-Karten_5-Boegen_A3.pdf`

**Mehrere Versionen in einer Datei:**

```
python scripts/generate_print_sheets.py --version RT --version GR --merken
```

**Alle aktiven Versionen** (ohne `--version`):

```
python scripts/generate_print_sheets.py --merken
```

Erwartet (Beispiel mit dem aktuellen Stand von 500 Karten):

```
ausgabe/druck/2026-12-09_Druck_alle_500-Karten_25-Boegen_A3.pdf
  25 Bögen A3 à 20 Karten, 500 Karten
  Versionen: RT 350, GR 68, KU 82
  …
0 Karten neu gemerkt, 500 Karten in gedruckt.json.
```

Für SRA3 (24 Karten pro Bogen, weniger Bögen):

```
python scripts/generate_print_sheets.py --sheet SRA3 --merken
```

→ `ausgabe/druck/<Datum>_Druck_alle_500-Karten_21-Boegen_SRA3.pdf`

`--merken` trägt alle gedruckten Karten (z. B. `"RT-7"`) in `gedruckt.json` ein, sortiert nach Version und Nummer. So weiß das Skript beim nächsten Mal, was schon gedruckt ist.
Ohne `--merken` entsteht nur das PDF, `gedruckt.json` bleibt unverändert. Mit `--test` wirkt `--merken` nicht.

Die **PDF-Datei aus `ausgabe/druck/`** bringst du zur Druckerei (siehe [Abschnitt 10](#10-in-der-druckerei)).
Daneben liegt eine gleichnamige **`_Inhalt.csv`** mit den Spalten `Bogen; Position (QR-Seite); Nummer; Interpret; Titel; Jahr; Version; Muster`. Sie zeigt für jeden Bogen, welche Karte wo liegt. Praktisch zum Kontrollieren und für Nachdrucke.

### 7.5 Dateinamen und Ordner

Alles Erzeugte landet in `ausgabe/`. **Nichts wird überschrieben:** Gibt es den Namen schon, hängt das Skript `_v2`, `_v3` … an.

| Datei | Bedeutung |
|---|---|
| `druck/2026-12-09_Druck_alle_500-Karten_25-Boegen_A3.pdf` | alle aktiven Versionen (A3) |
| `druck/2026-12-09_Druck_alle_500-Karten_21-Boegen_SRA3.pdf` | alle aktiven Versionen (SRA3) |
| `druck/2026-12-18_Druck_NU_520-Karten_26-Boegen_A3.pdf` | nur eine Version (`--version NU`) |
| `druck/2026-12-18_Druck_neue_RT_GR_3-Karten_1-Bogen_A3.pdf` | Nachdruck korrigierter Karten (`--version RT --version GR --nur-neue`) |
| `druck/2026-12-14_Druck_neue_RT_20-Karten_1-Bogen_A3.pdf` | nur neue Karten einer Version (`--version RT --nur-neue`) |
| `druck/2026-12-14_Druck_neue_20-Karten_1-Bogen_A3.pdf` | nur neue Karten aller Versionen (`--nur-neue`) |
| `…_Inhalt.csv` | Inhaltsliste zum gleichnamigen PDF |
| `test/2026-12-09_Testbogen_20-Karten_1-Bogen_A3.pdf` | Testbogen |
| `vorschau/2026-12-09_Stile-Vorschau.pdf` | Farb-/Muster-Übersicht |
| `pruefung/pruefliste.csv` | Hinweise aus Schritt 1 (wird jedes Mal neu geschrieben) |
| `import/2026-12-16_NU_import.xlsx` | Importliste aus einer Spotify-Playlist ([8.3](#83-songs-aus-einer-spotify-playlist-importieren)) |

Unten auf jedem Bogen steht klein der Dateiname. So weißt du auch beim ausgedruckten Bogen, aus welcher Datei er stammt.

Den Ordner `ausgabe/` darfst du jederzeit ganz löschen. Wichtig ist nur `gedruckt.json` im Hauptordner. Sie liegt nur auf deinem Rechner und ist nicht im Git (Abschnitt 11.6).

### 7.6 QR-Codes zusätzlich als Bilder (optional)

```
python scripts/generate_print_sheets.py --test --qr-bilder
```

→ `ausgabe/qr-bilder/` mit einer PNG pro Karte, automatisch benannt als `Interpret_Titel_Jahr.png`.

---

## 8. Neue Songs und neue Versionen hinzufügen

### 8.1 Neue Songs für eine bestehende Version

1. **Excel:** im Blatt der Version neue Zeilen eintragen (mit Spotify-Link). Die **No** schließt an die höchste vorhandene Nummer an (z. B. nach RT-354 kommt 355). Lücken werden nicht aufgefüllt, damit eine Nummer nie doppelt vergeben wird. Speichern, schließen.
2. **Schritt 1:**

   ```
   python scripts/excel_to_songs.py Hitster.xlsx
   ```

   Erwartet: `neu: <Anzahl neuer Songs>` mit Liste, `geändert: 0`, `entfernt: 0`. Prüfliste ansehen ([Abschnitt 6](#6-karten-erstellen--schritt-1-excel--songsjson)).
3. **Schritt 2, nur die neuen Karten dieser Version:** erst ansehen, dann merken.

   ```
   python scripts/generate_print_sheets.py --version RT --nur-neue
   ```

   PDF in `ausgabe/druck/` prüfen, ein paar Codes mit der App scannen. Passt alles:

   ```
   python scripts/generate_print_sheets.py --version RT --nur-neue --merken
   ```

   Ohne `--version` werden die neuen Karten **aller** aktiven Versionen gedruckt. Das Muster kommt automatisch aus dem Blatt „Versionen“. Ist der Bogen nicht voll, bleiben die übrigen Plätze weiß.

4. **Speichern ins Git** (damit der neue Stand nicht verloren geht und Vercel neu veröffentlicht):

   ```
   git add .
   git commit -m "Neue Songs hinzugefügt"
   git push
   ```

### 8.2 Neue Hitster-Version anlegen (einmalig, von Hand)

Beispiel: Version **NU – Nuermi**.

1. Im Blatt **„Versionen“** eine Zeile ergänzen: `Nuermi | NU | Nuermi | <Muster> | <Beschreibung> | nein` (Spalte „Alter Nummernkreis“ leer lassen). `aktiv` erst auf `ja` setzen, wenn die Songs eingetragen sind.
2. Ein vorhandenes Songblatt kopieren: Rechtsklick auf den Reiter → **„Verschieben/Kopieren“** → **„Kopie erstellen“**. Die Kopie genau so umbenennen wie in Spalte „Blatt“ (hier `Nuermi`) und die Songzeilen löschen. Kopfzeile in Zeile 4 und Formatierung bleiben so erhalten.
3. Songs eintragen, **No ab 1** – am einfachsten über den Import aus einer Spotify-Playlist ([8.3](#83-songs-aus-einer-spotify-playlist-importieren)).
4. `aktiv` auf `ja`, dann Schritt 1 und Schritt 2 wie gewohnt:

   ```
   python scripts/excel_to_songs.py Hitster.xlsx
   python scripts/generate_print_sheets.py --test --version NU
   python scripts/generate_print_sheets.py --version NU --merken
   ```

Gut zu wissen:

- Ein Song darf in mehreren Versionen stehen. Jahr, Titel und Interpret müssen dann **in allen Blättern gleich** sein, sonst bricht Schritt 1 ab.
- Solange die Version noch nicht fertig ist, `aktiv` auf `nein` setzen. Dann fehlen ihre Songs in `songs.json`, und sie wird nicht gedruckt. Ihr Songblatt darf dann auch noch fehlen.
- Fehlt das Songblatt einer aktiven Version, bricht Schritt 1 mit einer Meldung ab, die sagt, was zu ergänzen ist.
- Zeigt Schritt 1 die neue Version als „(nicht aktiv)“ und gibt die alte Songzahl aus, steht `aktiv` noch auf `nein`.

### 8.3 Songs aus einer Spotify-Playlist importieren

Das Skript `scripts/playlist_to_excel.py` liest eine **eigene** Spotify-Playlist und schreibt eine **Importliste** mit sauberen Links, Interpret, Titel und Nummernvorschlag.
`Hitster.xlsx` wird dabei nur gelesen, nie geändert.

**Voraussetzungen (einmalig):**

- Im Spotify-Dashboard deiner App steht die Redirect URI `http://127.0.0.1:8888/callback` ([3.1](#31-spotify-app-anlegen-einmalig)).
- Die Client ID nimmt das Skript aus `--client-id`, sonst aus der Umgebungsvariable `SPOTIFY_CLIENT_ID`, sonst aus `.env.local` (nur diese eine Zeile, nie das Secret).
- Die Playlist gehört dir. Fremde Playlists in der Spotify-App über ⋯ → „Zu anderer Playlist hinzufügen“ → „Neue Playlist“ kopieren.
- Blatt der Version und Zeile im Blatt „Versionen“ sind angelegt ([8.2](#82-neue-hitster-version-anlegen-einmalig-von-hand)). Fehlt die Zeile noch, mit `--blatt "<Blattname>"` aufrufen: Das Skript erzeugt dann die fertige Zeile zum Einfügen.

**Ablauf:**

1. Excel schließen, dann:

   ```
   python scripts/playlist_to_excel.py "https://open.spotify.com/playlist/<ID>" --version NU
   ```

2. Der Browser öffnet die Spotify-Anmeldung (nur Recht `playlist-read-private`, Anmeldung per PKCE ohne Secret). Danach „Anmeldung erfolgreich“. Ein kleiner Server lauscht nur auf `127.0.0.1:8888`, nimmt genau eine Rückleitung an und beendet sich (spätestens nach 3 Minuten). Der Token liegt nur im Arbeitsspeicher.
3. Ergebnis: `ausgabe/import/<Datum>_NU_import.xlsx`

   | Spalten | Inhalt |
   |---|---|
   | No … Tags | genau die Spalten des Songblatts, in derselben Reihenfolge. **Jahr bleibt leer** (gelb) |
   | Spotify-Jahr | Jahr laut Spotify (oft Compilation oder Remaster, nur ein Anhaltspunkt) |
   | schon vorhanden in | z. B. `RT-7`, wenn der Track schon in einer anderen Version steht |
   | Hinweise | z. B. „bereits in dieser Version“, „doppelt in der Playlist“, Titelzusatz, Compilation, gleicher Titel mit anderem Track |

   **Nummern:** höchste No im Blatt + 1, Lücken werden nicht aufgefüllt. Tracks, die schon in dieser Version stehen oder doppelt in der Playlist sind, bekommen **keine** Nummer und sind **grau**.
4. **Jahre prüfen:** das **Original-Erscheinungsjahr** eintragen, nicht das Jahr von Album, Compilation oder Remaster.
   Bei „schon vorhanden in …“ müssen Titel, Interpret und Jahr **genau** wie dort geschrieben sein, sonst bricht Schritt 1 ab. Titelzusätze wie „- Remaster“ oder „- Radio Edit“ kürzen.
5. Spalten **No bis Tags** der nicht grauen Zeilen kopieren und im Songblatt unter der Kopfzeile mit **„Werte einfügen“** einfügen.
6. `aktiv` auf `ja`, Excel schließen, Schritt 1 ausführen ([Abschnitt 6](#6-karten-erstellen--schritt-1-excel--songsjson)).

**Optionen** siehe [11.5](#115-alle-optionen).

---

## 9. Für andere: mitspielen oder nachbauen

**Mitspielen mit deiner YearWeGo-Adresse (empfohlen).** Niemand muss etwas installieren oder ein eigenes Vercel-Projekt anlegen:

| Situation | Was die Person tut |
|---|---|
| Sie ist in **deinem** User Management eingetragen (Stufe 1, max. 4 Personen) | App-Adresse öffnen, „Mit Spotify anmelden“ |
| Sie hat **Spotify Premium** und will unabhängig sein (Stufe 2) | Menü → „Eigenen Spotify-Zugang einrichten“ ([5.4](#54-eigener-spotify-zugang-stufe-2)) |
| Ein Freund mit eigener App hat sie freigeschaltet | Menü → „Client ID eines Freundes eingeben“ ([5.5](#55-freunde-freischalten-und-client-id-eines-freundes)) |
| Sie spielt nur am Tisch mit (Stufe 0) | nichts, sie rät auf dem Handy des Spielleiters mit |

**Komplett nachbauen** (eigene Songliste, eigene Karten, eigene Adresse):

1. Einrichtung wie in [Abschnitt 2](#2-einmalige-einrichtung).
2. Eigene Spotify-App wie in [Abschnitt 3](#3-web-app-lokal-starten) (jeder braucht seine eigene Client ID).
3. Für die Nutzung am Handy: eigenes Vercel-Projekt wie in [Abschnitt 4](#4-web-app-online--aufs-handy-vercel).
4. Eigene Songliste: `Hitster.xlsx` übernehmen oder mit gleichem Aufbau neu anlegen, also Blatt „Versionen“ plus ein Songblatt pro Version ([Abschnitt 1](#aufbau-der-excel-hitsterxlsx)).
5. `gedruckt.json` ist nicht im Repository. Das Druck-Skript startet ohne sie mit „noch nichts gedruckt“ und legt sie mit `--merken` selbst an. `songs.json` und `versions.json` baut Schritt 1 ohnehin neu.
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
Weil der Code den Link und nicht die Kartennummer enthält, funktionieren alle gedruckten Karten auch nach der Umstellung auf Kürzel-Nummern unverändert.

Technik: Fehlerkorrektur-Stufe **Q** (bis ca. 25 % des Codes dürfen verdeckt oder spiegelnd sein), Größe ca. 36 × 36 mm, als Vektorgrafik gedruckt (gestochen scharf), mit breitem weißem Rand.

### 11.2 Alter Ablauf mit eigenen PNGs (optional)

Wer doch eigene PNGs verwenden will (`--qr auto` oder `--qr png`), legt sie in `qr-codes/`, **streng** benannt:

```
Interpret_Titel_Jahr.png
Interpret1_Interpret2_Titel_Jahr.png      (bei mehreren Interpreten)
```

- **Letzter Teil = Jahr, vorletzter Teil = Titel, alles davor = Interpreten**, getrennt durch `_`, in der Reihenfolge der Excel.
- Egal sind: Groß-/Kleinschreibung, Leerzeichen, Sonderzeichen, Akzente. Beim Titel darf `(feat. …)` fehlen.
- `--qr auto`: PNG nehmen, wenn vorhanden, sonst erzeugen. `--qr png`: Songs ohne PNG überspringen (Liste mit Kartennummern in `ausgabe/pruefung/fehlende_qr.txt`).

### 11.3 Farben der Songseite (eine Farbe pro 5 Jahre)

| Jahre | Farbe | | Jahre | Farbe |
|---|---|---|---|---|
| bis 1934 | Graphit | | 1980–84 | Petrol |
| 1935–39 | Mokka | | 1985–89 | Kobalt |
| 1940–44 | Salbei | | 1990–94 | Indigo |
| 1945–49 | Mauve | | 1995–99 | Karmin |
| 1950–54 | Messing | | 2000–04 | Tanne |
| 1955–59 | Schiefer | | 2005–09 | Terrakotta |
| 1960–64 | Aubergine | | 2010–14 | Nachtblau |
| 1965–69 | Zimt | | 2015–19 | Smaragd |
| 1970–74 | Bernstein | | 2020–24 | Weinrot |
| 1975–79 | Pflaume | | 2025–29 | Taubenblau |

Übersicht aller Farben und Muster als PDF erzeugen:

```
python scripts/generate_print_sheets.py --vorschau
```

→ `ausgabe/vorschau/<Datum>_Stile-Vorschau.pdf`. Farben ändern: Liste `PALETTE` oben in `scripts/generate_print_sheets.py`.
Die App nutzt dieselben Farben für die digitale Kartenrückseite (`src/lib/game/yearColors.ts`). Wer die Palette ändert, ändert beide Stellen.

Am 18. 12. 2026 wurden vier Farben ersetzt: Sepia → **Mokka** (1935–39), Oliv → **Pflaume** (1975–79), Beere → **Karmin** (1995–99), Mokka → **Taubenblau** (2025–29).
Schon gedruckte Karten behalten ihre alte Farbe, erst ein Nachdruck bekommt die neue.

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

| Option | Wirkung | Standard |
|---|---|---|
| `Hitster.xlsx` | Pfad zur Excel (Pflicht) | |
| `--out pfad.json` | wohin `songs.json` geschrieben wird | `src/data/songs.json` |
| `--versions pfad.json` | wohin `versions.json` geschrieben wird | `src/data/versions.json` |
| `--pruef pfad.csv` | wohin die Prüfliste geschrieben wird | `ausgabe/pruefung/pruefliste.csv` |

**`generate_print_sheets.py`**

| Option | Wirkung | Standard |
|---|---|---|
| `--version KÜRZEL` | nur diese Version, mehrfach möglich (`--version RT --version GR`), Groß-/Kleinschreibung egal | alle aktiven |
| `--stil MUSTER` | alle Karten in diesem Muster, z. B. `tapete` oder `vinyl` (nur zum Ausprobieren) | Muster aus `versions.json` |
| `--test` | 1 Testbogen mit Karten aus allen (gewählten) Versionen | |
| `--merken` | gedruckte Karten (z. B. `RT-7`) in `gedruckt.json` eintragen (wirkt nicht mit `--test`) | |
| `--nur-neue` | Karten aus `gedruckt.json` weglassen (pro Version) | |
| `--qr erzeugen\|auto\|png` | Herkunft der QR-Codes (siehe 11.1/11.2) | `erzeugen` |
| `--qr-ordner ORDNER` | Ordner mit eigenen QR-PNGs | `qr-codes` |
| `--qr-bilder [ORDNER]` | QR-Codes zusätzlich als PNGs speichern | `ausgabe/qr-bilder` |
| `--out datei.pdf` | eigener Dateiname statt automatischer Benennung | |
| `--sheet A4\|A3\|SRA3` | Bogengröße | `A3` |
| `--card 63.5` | Kartengröße in mm | `65` |
| `--gutter 6` | Abstand zwischen den Karten in mm | `6` (2 × Beschnitt) |
| `--songs pfad.json` | andere Song-Datei | `src/data/songs.json` |
| `--versionen pfad.json` | andere Versionen-Datei | `src/data/versions.json` |
| `--protokoll pfad.json` | andere Merk-Datei | `gedruckt.json` |
| `--vorschau` | Übersicht aller Farben × Muster in `ausgabe/vorschau/` | |

`--kategorie` gibt es nicht mehr, dafür `--version`.

**`playlist_to_excel.py`**

| Option | Wirkung | Standard |
|---|---|---|
| `"<Playlist-Link>"` | Link der Playlist (`https://open.spotify.com/playlist/…` oder `spotify:playlist:…`, Pflicht) | |
| `--version KÜRZEL` | Hitster-Version, für die importiert wird (Pflicht) | |
| `--client-id ID` | Client ID deiner Spotify-App | `SPOTIFY_CLIENT_ID` bzw. `.env.local` |
| `--muster MUSTER` | Muster-Vorschlag, falls im Blatt „Versionen“ noch keins steht (wird nur vorgeschlagen, nie eingetragen) | erstes ungenutztes Muster |
| `--blatt NAME` | Songblatt, nur nötig, wenn das Kürzel im Blatt „Versionen“ fehlt | |
| `--name NAME` | Anzeigename für die vorgeschlagene Versionen-Zeile | Blattname |
| `--excel pfad.xlsx` | andere Excel | `Hitster.xlsx` |
| `--songs pfad.json` | andere Song-Datei (für „schon vorhanden in“) | `src/data/songs.json` |
| `--out datei.xlsx` | eigener Dateiname | `ausgabe/import/<Datum>_<KÜRZEL>_import.xlsx` |

### 11.6 Was gehört ins Git?

| Ins Git ✅ | Nicht ins Git ❌ |
|---|---|
| `Hitster.xlsx`, `src/data/songs.json`, `src/data/versions.json` | `.env.local` und alle anderen `.env*`-Dateien (Zugangsdaten!) |
| `.env.example` (nur Platzhalter, keine echten Werte) | `node_modules/`, `.next/`, `out/`, `build/`, `coverage/` |
| alle Skripte und der App-Code, `requirements.txt`, `.gitignore` | `.vercel/`, `*.tsbuildinfo`, `next-env.d.ts` (werden automatisch erzeugt) |
| `README.md`, `AGENTS.md` | den ganzen Ordner `ausgabe/`, `gedruckt.json`, `__pycache__/`, `.venv/`, `*.pem`, Debug-Logs, Excel-Sperrdateien `~$*` |

Das alles regelt die Datei **`.gitignore`** im Hauptordner. Drei Zeilen darin sind wichtig:

- `!.env.example` direkt unter `.env*`: Die Regel `.env*` würde sonst auch die harmlose Vorlage ausschließen. Dann fehlt sie nach einem neuen Klonen.
- `~$*`: schließt die Sperrdatei aus, die Excel anlegt, solange eine Mappe geöffnet ist (z. B. `~$Hitster.xlsx`).
- `gedruckt.json` steht bewusst in der `.gitignore`. Für das öffentliche Repository hat sie keinen Nutzen. Folge: Auf einem anderen Rechner fehlt der Druckstand, und `--nur-neue` würde dort alle Karten als neu ansehen. Wer auf mehreren Rechnern druckt, kopiert die Datei von Hand mit.

Prüfen, was Git gerade ignoriert bzw. übernimmt:

```
git status --ignored
```

---

## 12. Fehlerbehebung

### 12.1 Druck-Werkzeuge und Einrichtung

| Problem / Meldung | Lösung |
|---|---|
| `python` / `node` / `git` „wird nicht erkannt“ | Programm installieren (Abschnitt 2.1), **VS Code neu starten**. Windows: `py` statt `python` probieren |
| `No module named 'openpyxl'` / `'reportlab'` | `python -m pip install -r requirements.txt` |
| `No such file or directory: 'Hitster.xlsx'` / `Excel-Mappe … nicht gefunden` | Terminal ist im falschen Ordner → `ls` prüfen, ggf. `cd hitster-diy` |
| `PermissionError` | Excel oder PDF ist noch geöffnet → schließen, Befehl wiederholen |
| `~$Hitster.xlsx` liegt im Hauptordner | Excel-Sperrdatei, solange die Mappe offen ist. Excel schließen. Bleibt sie danach (z. B. nach Absturz), bei geschlossenem Excel löschen |
| `ABBRUCH: Blatt „Versionen“ fehlt` / `Kürzel fehlt` / `Songblatt fehlt für aktive Version` | Blatt „Versionen“ prüfen (Abschnitt 1). Bei einer neuen Version: Songblatt anlegen oder `aktiv` auf `nein` setzen |
| `ABBRUCH: … Track(s) stehen mit abweichendem Jahr, Titel oder Interpret in mehreren Versionen` | Details in `pruefliste.csv`. Angaben in beiden Blättern angleichen, Schritt 1 neu ausführen. Bis dahin bleiben `songs.json` und `versions.json` unverändert |
| Song fehlt in `songs.json` | In `pruefliste.csv` nach „Fehler“ suchen (z. B. unvollständig, No doppelt). Ist die Version aktiv? |
| `QR-Selbsttest übersprungen` | Kein Fehler. Optional `python -m pip install opencv-contrib-python-headless` |
| `ACHTUNG – … QR-Codes ließen sich nicht korrekt lesen` | Spotify-Link des Songs in der Excel prüfen, dann Schritt 1 neu ausführen |
| `songs.json hat noch das alte Format (ohne editions)` | Schritt 1 ausführen (`excel_to_songs.py`) |
| `Version „XX“ gibt es nicht` | Kürzel prüfen. Die Meldung listet die vorhandenen Kürzel auf |
| `Version BH ist im Blatt „Versionen“ nicht aktiv` | `aktiv` auf `ja` setzen, Schritt 1 ausführen, dann drucken |
| `Hinweis: Version … hat Muster „…“ – unbekannt, gedruckt wird bubbles` | Spalte „Muster“ im Blatt „Versionen“ prüfen: eines der 11 Muster aus Abschnitt 7.2, genau so geschrieben |
| Neue Version fehlt in Schritt 1 („(nicht aktiv)“, alte Songzahl) | Im Blatt „Versionen“ `aktiv` auf `ja` setzen, Excel schließen, Schritt 1 erneut ausführen |
| `ABBRUCH: Blatt „Versionen“ Zeile …: Kürzel fehlt` / `Blattname fehlt` nach Einfügen einer Liste im Blatt „Versionen“ | Zusätzliche Tabellen (z. B. „Verfügbare Muster“) rechts neben die Versionen-Tabelle stellen, nicht darunter |
| `gedruckt.json enthält Einträge ohne Kürzel` | Die Datei hat noch alte Nummern (z. B. `"7"`). Einträge auf das Format `"RT-7"` umstellen |
| `Keine Karten zum Drucken.` | Mit `--nur-neue` ist alles schon gedruckt, oder die Version hat keine Karten (Schritt 1 ausführen) |
| Karte hat „falsches“ Muster | Das Muster kommt aus der Spalte „Muster“ im Blatt „Versionen“ (Abschnitt 7.2) |
| Nach neuem Klonen fehlt `gedruckt.json` | Gewollt, sie ist nicht im Git (Abschnitt 11.6). Datei vom alten Rechner kopieren. Ohne sie gilt jede Karte als noch nicht gedruckt |
| Nach neuem Klonen fehlt `.env.example` | Sie war früher durch `.env*` ausgeschlossen. Prüfen, ob `!.env.example` in der `.gitignore` steht, dann auf dem alten Rechner `git add .env.example` |
| Karte falsch gedruckt, soll neu | Ihre Nummer (z. B. `"RT-7"`) aus `gedruckt.json` löschen, dann `--version RT --nur-neue --merken` |
| `npm run dev` meckert über die Node-Version | Node.js LTS neu installieren (mind. 20.9) |
| Vercel-Deploy schlägt fehl | Lokal `npm run build` ausführen. Die Fehlermeldung zeigt die Datei und Zeile |

### 12.2 Web-App und Spotify (deine App, Stufe 1)

| Problem / Meldung | Lösung |
|---|---|
| Spotify: `INVALID_CLIENT: Invalid redirect URI` | Die Redirect URI muss im Spotify-Dashboard **exakt** so stehen wie in `.env.local` (lokal) bzw. in den Vercel-Umgebungsvariablen (online) |
| Spotify-Login klappt, aber „State stimmt nicht überein“ | Lokal über **http://127.0.0.1:3000** öffnen, nicht über `localhost` |
| `Spotify-Konfiguration unvollständig. Fehlende Umgebungsvariablen: …` | Die genannten Variablen fehlen in `.env.local` (lokal, danach `npm run dev` neu starten) bzw. bei Vercel (danach neu deployen) |
| Mitspieler kann sich nicht anmelden | Im Spotify-Dashboard unter „User Management“ eintragen (max. 5). Sind alle Plätze belegt: eigenen Zugang einrichten lassen (Stufe 2) |
| Player startet nicht / spielt nichts | Spotify-Konto braucht **Premium**. Sonst „Player neu verbinden“ tippen |
| Song startet nach dem Scan nicht von selbst | Einmal Play im Rundenbildschirm tippen. iOS erlaubt Ton nur nach einem Tipp |
| Karte gescannt → „Karte „…“ ist nicht in der Songliste“ | Der QR-Code enthält eine Kartennummer, die nicht in `songs.json` steht. Alte Nummern ohne Kürzel (`7`, `1001`) gibt es nicht mehr. Sonst Schritt 1 ausführen und pushen |
| Kurzlink → „führt nicht zu einem einzelnen Song“ | Der `spotify.link` zeigt auf ein Album/eine Playlist. Track-Link verwenden |
| Kamera geht nicht | Browser-Berechtigung erlauben (iPhone: Einstellungen → Apps → Safari → Kamera). Die Kamera funktioniert nur über `127.0.0.1` oder `https://` |
| Home-Bildschirm-App zeigt alten Stand | Neuladen-Button oben rechts tippen oder App ganz schließen und neu öffnen |

### 12.3 Eigener Spotify-Zugang und Menü (Stufe 2)

| Problem / Meldung | Lösung |
|---|---|
| Assistent: „Spotify hat nicht zu YearWeGo zurückgeleitet“ / Spotify zeigt `INVALID_CLIENT` | „Invalid redirect URI“ → Schritt 3: Redirect URI exakt in der eigenen App eintragen und „Save“. „Invalid client“ → Schritt 4: Client ID vollständig kopieren |
| „Die Redirect URI passt nicht zu deiner Spotify-App“ | Redirect URI aus Schritt 3 kopieren, im Dashboard unter „Settings“ eintragen, „Save“, dann „Erneut anmelden“ |
| „Spotify kennt diese Client ID nicht“ | Client ID neu aus „Settings → Basic Information“ kopieren. Wurde die App gelöscht, neu anlegen |
| „Spotify verweigert den Zugriff auf deine App (Fehler 403)“ | Das angemeldete Konto im User Management der App eintragen. Der App-Besitzer braucht Premium |
| Nach „Speichern“ ist die bisherige Anmeldung weg | Gewollt: Tokens gehören immer zu genau einer Spotify-App. Einfach neu anmelden |
| „Diese Anfrage ist nur von der YearWeGo-Seite aus erlaubt.“ | Die App über ihre normale Adresse öffnen (dieselbe wie in `SPOTIFY_REDIRECT_URI`), nicht über eine Vorschau- oder Zwischenadresse |
| Freund: Anmeldung klappt nicht | Er muss im User Management **deiner** App stehen (max. 5) und Premium haben. Seine Client ID muss deine sein, nicht die eines anderen |
| Eigener Zugang in der Home-Bildschirm-App weg | Home-Bildschirm-App und Safari haben getrennte Cookies. In der Home-Bildschirm-App erneut einrichten |
| Menüpunkt fehlt | Das Menü zeigt nur Punkte der aktuellen Stufe (Tabelle in 5.3). Stufe steht oben im Menü |
| Alles durcheinander, neu anfangen | Menü → „Zugang zurücksetzen“, dann Assistent neu starten |

### 12.4 Playlists (Stufe 2)

| Problem / Meldung | Lösung |
|---|---|
| Menüpunkt „Playlists auswählen“ fehlt | Gibt es erst ab Stufe 2. Über „Client ID eines Freundes eingeben“ eine eigene Client ID eintragen (auch die deiner Standard-App) und neu anmelden |
| Spotify-Panel: „Für Playlists bitte einmal neu anmelden“ | Die Anmeldung stammt von vor Phase 3 und hat die Playlist-Rechte noch nicht. „Neu anmelden“ tippen und bei Spotify zustimmen |
| Playlist ausgegraut („Nicht deine Playlist“) oder Spotify-Playlist fehlt in der Liste | Spotify gibt nur eigene oder gemeinsam bearbeitete Playlists heraus. In der Spotify-App über ⋯ → „Zu anderer Playlist hinzufügen“ → „Neue Playlist“ kopieren, dann „Liste aktualisieren“ |
| Neue Playlist erscheint nicht in der Liste | „Liste aktualisieren“ im Hinweisfeld tippen |
| „Diese Playlist gehört nicht dir …“ beim Laden | Eine gewählte Playlist ist fremd. Abwählen bzw. wie oben kopieren |
| „Zu viele Anfragen an Spotify. Bitte warte … Sekunden“ | Spotify bremst (429). Die angegebene Zeit warten und erneut „Stapel laden“ tippen |
| „Spotify ist gerade nicht erreichbar“ / im Terminal `Spotify API Fehler: 503` | Kurze Störung bei Spotify. Einfach noch einmal versuchen |
| `/api/spotify/playlist/…` zeigt die Next.js-Seite „404 This page could not be found“ | Ordner falsch angelegt: Die Datei muss unter `src/app/api/spotify/playlist/[id]/route.ts` liegen (Einzahl `playlist`), nicht unter `playlists/` |
| Stapel enthält weniger Karten als die Playlist Songs | Podcasts, lokale Dateien, Songs ohne Jahr und Doppelte werden aussortiert (Abschnitt 5.8) |
| Auswahl oder Stapel in der Home-Bildschirm-App weg | Eigener Speicher getrennt von Safari, dort erneut auswählen |

### 12.5 Import aus Spotify (`playlist_to_excel.py`)

| Problem / Meldung | Lösung |
|---|---|
| Spotify zeigt `INVALID_CLIENT: Invalid redirect URI` | `http://127.0.0.1:8888/callback` im Spotify-Dashboard deiner App eintragen und „Save“ |
| `Keine Client ID gefunden` / `falsches Format` | `--client-id <32 Zeichen>` angeben oder `SPOTIFY_CLIENT_ID` in `.env.local` prüfen |
| `Kürzel … fehlt im Blatt „Versionen“` | Zeile im Blatt „Versionen“ ergänzen oder mit `--blatt "<Blattname>"` aufrufen |
| `Songblatt „…“ für Version … fehlt` | Songblatt anlegen (vorhandenes Blatt kopieren und umbenennen) |
| `Songblatt „…“ hat noch keine Kopfzeile` | Kopfzeile ab Zeile 4 wie in den anderen Songblättern anlegen, am einfachsten ein Songblatt kopieren |
| `Port 8888 ist belegt` | Läuft das Skript noch in einem anderen Fenster? Schließen und erneut starten |
| `Keine Anmeldung innerhalb von 3 Minuten` | Erneut starten und im Browser anmelden |
| `state stimmt nicht überein` | Erneut starten, nur den gerade geöffneten Anmelde-Tab benutzen |
| `Spotify verweigert den Zugriff (403)` | Fremde Playlist: in der Spotify-App in eine eigene kopieren. Oder: Konto fehlt im User Management der App |
| `zu viele Anfragen (429)` | Die genannte Zeit warten, dann erneut starten |
| Mac: `CERTIFICATE_VERIFY_FAILED` | Einmal „Install Certificates.command“ aus dem Python-Ordner unter Programme ausführen |
| `PermissionError` / Excel gesperrt | Hitster.xlsx in Excel schließen |

### 12.6 Digital spielen und Jahre

| Problem / Meldung | Lösung |
|---|---|
| Menüpunkt „Hitster-Versionen“ fehlt | Gibt es erst ab Stufe 1. Zuerst auf der Startseite bei Spotify anmelden |
| „Karte ziehen“ ist gesperrt | Anmeldung oder Player fehlt. „Zur Startseite“ tippen und warten, bis „Spotify-Player bereit“ erscheint |
| „Noch kein Kartenstapel vorhanden“ | Nach dem Neuladen ist das Spiel weg. Versionen oder Playlists neu wählen |
| „Jahre prüfen“: „Noch kein Stapel geladen“ | Unter „Playlists auswählen“ zuerst „Stapel laden“ tippen |
| Es wird nie ein Jahr automatisch korrigiert | `MUSICBRAINZ_CONTACT` fehlt oder enthält noch den Platzhalter (lokal danach `npm run dev` neu starten, bei Vercel neu deployen). Zum Prüfen `/api/year/<ISRC>` im Browser öffnen |
| Ein Remaster zeigt trotzdem das falsche Jahr | MusicBrainz kennt für diese Aufnahme kein früheres Jahr. Unter „Jahre prüfen“ von Hand eintragen |
| Falsches Jahr bei einer Hitster-Version | In der Excel korrigieren und Schritt 1 ausführen ([Abschnitt 6](#6-karten-erstellen--schritt-1-excel--songsjson)) |
| Korrekturen fehlen auf einem anderen Gerät | Sie gelten nur auf dem Gerät und in dem Browser, in dem sie gespeichert wurden |

---

## 13. Projektstand & offene Punkte

Das Projekt entsteht Schritt für Schritt in Phasen.

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Seitenmenü und Zugangsstufen | ✅ fertig |
| 2 | Eigener Spotify-Zugang mit Assistent | ✅ fertig |
| 3 | Playlists laden | ✅ fertig |
| 4 | Digitaler Modus: Grundlagen | ✅ fertig |
| 4A | Hitster-Versionen und Import aus Spotify | 🔶 fast fertig |
| 4B | Digitaler Modus: Spiel und Jahresprüfung | 🔶 gebaut, Abnahme offen |
| 5 | Absicherung, Hilfe und Datenschutz | geplant |
| 6 | Online-Räume | optional |
| 7 | Konten | optional |

**Was schon funktioniert**

- Karten scannen, Song startet sofort über Spotify, nächste Karte
- Nutzung im Browser und als Home-Bildschirm-App auf dem iPhone
- Seitenmenü mit Zugangsstufen und Assistent für einen eigenen Spotify-Zugang
- Eigene Playlists zu einem Kartenstapel zusammenführen
- Digital spielen, ohne gedruckte Karten: mit einer oder mehreren Hitster-Versionen oder eigenen Playlists
- Erscheinungsjahre von Playlist-Songs prüfen und korrigieren, von Hand und über MusicBrainz
- Hilfe für Spieler und Datenschutzerklärung in der App
- Songliste in Excel pflegen, mit automatischer Prüfung auf Fehler und Doppelungen
- Neue Songs aus einer Spotify-Playlist importieren
- Druckfertige Karten pro Hitster-Version, mit 11 Mustern und automatisch erzeugten QR-Codes
- Laufende Pflege: Fehler in der Songliste korrigiert, betroffene Karten neu gedruckt

**Was geplant ist**

- Zusätzliche Absicherung der App, Tests auf weiteren Geräten
- Optional: Online-Räume und Konten