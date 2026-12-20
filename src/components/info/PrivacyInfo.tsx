"use client";

import { useState, type ReactNode } from "react";

import { clearAllCache } from "@/lib/game/deckCache";

/**
 * Angaben zur verantwortlichen Person.
 *
 * Bitte selbst eintragen, bevor andere Personen die App nutzen.
 * Solange hier noch eckige Klammern stehen, zeigt die Seite die
 * Platzhalter an. Eine Anschrift wird bewusst nicht angezeigt.
 */
const RESPONSIBLE_NAME = "Laura Remmert";

const RESPONSIBLE_EMAIL = "lremmert40@gmail.com";

/**
 * Datum, an dem dieser Text zuletzt geändert wurde.
 */
const LAST_UPDATED = "20. 12. 2026";

/**
 * true, solange der Quellcode öffentlich auf GitHub steht.
 * Wird das Repository privat, auf false setzen.
 */
const IS_SOURCE_PUBLIC = true;

/**
 * Seite im Spotify-Konto, auf der man YearWeGo den Zugriff entzieht.
 */
const SPOTIFY_APPS_URL = "https://www.spotify.com/account/apps/";

type PrivacyInfoProps = {
  /**
   * Ansicht verlassen (zurück zur vorherigen Ansicht).
   */
  onExit: () => void;
};

/**
 * Ein Abschnitt der Datenschutzerklärung im Slot-Look.
 */
function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="px-slot mt-5 p-4">
      <h3 className="px-heading mb-3 text-base">{title}</h3>

      <div className="space-y-3 text-sm text-mist">{children}</div>
    </div>
  );
}

/**
 * Hervorgehobener Begriff im Fließtext.
 */
function Term({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-white">{children}</span>;
}

/**
 * Ansicht „Datenschutz“.
 *
 * Erklärt in einfacher Sprache, welche Daten YearWeGo verarbeitet,
 * wo sie liegen, wie lange und wie man sie löscht. Der Button
 * „Gespeicherte Playlists löschen“ leert den Playlist-Speicher
 * dieses Browsers.
 */
export default function PrivacyInfo({ onExit }: PrivacyInfoProps) {
  /**
   * true, sobald der Playlist-Speicher gelöscht wurde.
   */
  const [isCleared, setIsCleared] = useState(false);

  /**
   * Gespeicherte Playlists und die Auswahl löschen.
   * Andere Daten (z. B. Jahreskorrekturen) bleiben erhalten.
   */
  const handleClearPlaylists = () => {
    clearAllCache();

    setIsCleared(true);
  };

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading mb-4 text-xl">Datenschutz</h2>

      <p className="text-sm text-mist">
        YearWeGo ist ein privates Musikspiel für Freunde und Familie. Es gibt
        keine Werbung, keine Analyse- oder Tracking-Werkzeuge und keine
        Benutzerkonten. Hier steht, welche Daten trotzdem anfallen und wie du
        sie löschst.
      </p>

      <Section title="Wer ist verantwortlich?">
        <p>
          <Term>{RESPONSIBLE_NAME}</Term>
          <br />
          E-Mail: <span className="break-all">{RESPONSIBLE_EMAIL}</span>
        </p>

        <p>
          YearWeGo ist ein privates, nicht kommerzielles Projekt für einen
          kleinen Kreis von Freunden und Familie. An diese E-Mail-Adresse
          kannst du dich bei allen Fragen zu deinen Daten wenden.
        </p>
      </Section>

      <Section title="Cookies auf deinem Gerät">
        <p>
          Damit die Anmeldung bei Spotify funktioniert, speichert YearWeGo
          kleine Dateien (Cookies) in deinem Browser. Sie sind nur für den
          Server von YearWeGo lesbar, nicht für Skripte auf der Seite.
        </p>

        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Term>Spotify-Anmeldung:</Term> Zugangsschlüssel (Tokens) von
            Spotify, ihr Ablaufzeitpunkt und die Liste der erteilten Rechte.
            Der kurzlebige Schlüssel gilt etwa eine Stunde, der zum Erneuern
            ein Jahr.
          </li>
          <li>
            <Term>Eigener Spotify-Zugang:</Term> die Client ID deiner eigenen
            Spotify-App oder der App eines Freundes, ein Jahr lang. Sie ist kein
            Geheimnis.
          </li>
          <li>
            <Term>Während der Anmeldung:</Term> drei Hilfswerte zum Schutz vor
            Missbrauch und für die Rückkehr in die richtige Ansicht. Sie
            verschwinden nach spätestens 10 Minuten.
          </li>
        </ul>

        <p>
          YearWeGo sieht dabei dein Spotify-Passwort nie. Die Anmeldung läuft
          direkt bei Spotify. Auf dem Server von YearWeGo wird nichts davon
          gespeichert: Die Cookies liegen nur auf deinem Gerät.
        </p>
      </Section>

      <Section title="Daten im Browser-Speicher">
        <p>
          Einige Daten bleiben nur in deinem Browser auf diesem Gerät. Sie
          werden nicht an YearWeGo übertragen.
        </p>

        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Term>Gespeicherte Playlists:</Term> die Songs deiner geladenen
            Playlists (Titel, Interpret, Jahr) und deine Auswahl. So lädt der
            Stapel beim nächsten Mal schneller. Sie bleiben, bis du sie löschst
            oder der Speicher voll ist.
          </li>
          <li>
            <Term>Jahreskorrekturen:</Term> von Hand oder über MusicBrainz
            korrigierte Erscheinungsjahre. Sie bleiben, bis du sie unter „Jahre
            prüfen“ zurücksetzt oder die Website-Daten im Browser löschst.
          </li>
        </ul>
      </Section>

      <Section title="Spotify">
        <p>
          Zum Abspielen verbindet sich die App mit Spotify. Dabei erhält
          Spotify wie bei jeder Nutzung deines Spotify-Kontos deine IP-Adresse
          und erfährt, welche Songs abgespielt werden. Playlists, Cover und
          Songdaten werden bei Spotify abgefragt.
        </p>

        <p>
          Dafür gilt die Datenschutzerklärung von Spotify. Die Verbindung
          trennst du jederzeit mit „Abmelden“ auf der Startseite. Den Zugriff
          von YearWeGo auf dein Konto entziehst du zusätzlich in deinem
          Spotify-Konto unter{" "}
          <a
            href={SPOTIFY_APPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-white underline"
          >
            „Apps verwalten“
          </a>
          .
        </p>
      </Section>

      <Section title="MusicBrainz">
        <p>
          Bei Songs aus Playlists fragt der Server von YearWeGo bei der freien
          Musikdatenbank MusicBrainz nach dem frühesten Erscheinungsjahr. Dabei
          wird nur die Aufnahme-Kennung des Songs (ISRC) übermittelt, nicht
          dein Name, dein Spotify-Konto oder deine IP-Adresse.
        </p>
      </Section>

      <Section title="Hosting">
        <p>
          YearWeGo läuft im kostenlosen Tarif bei <Term>Vercel Inc.</Term>{" "}
          (USA). Beim Aufruf der Seite verarbeitet Vercel technisch notwendige
          Daten wie IP-Adresse, Uhrzeit, Browser und aufgerufene Adresse. Die
          Protokolle, die YearWeGo einsehen kann, löscht Vercel nach etwa
          einer Stunde. Daten, die Vercel zum Betrieb seines Dienstes selbst
          erhebt, verarbeitet Vercel nach seiner eigenen Datenschutzerklärung.
        </p>

        <p>
          Vercel ist nach dem EU-US Data Privacy Framework zertifiziert. Für
          die Übermittlung in die USA gilt deshalb der
          Angemessenheitsbeschluss der EU-Kommission (Art. 45 DSGVO).
        </p>

        <p>
          Zum Schutz vor Missbrauch merkt sich der Server deine IP-Adresse
          außerdem höchstens eine Minute lang im Arbeitsspeicher, um zu viele
          Anfragen zu begrenzen. Die Protokolle von YearWeGo enthalten keine
          Tokens, Playlist-Namen oder Songs.
        </p>
      </Section>

      <Section title="Rechtsgrundlagen">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Term>Anmeldung, Abspielen, Playlists, Jahressuche:</Term> Du
            nutzt diese Funktionen, weil du sie willst. Ohne die Daten
            funktionieren sie nicht (Art. 6 Abs. 1 lit. b DSGVO).
          </li>
          <li>
            <Term>Protokolle und Begrenzung der Anfragen:</Term> berechtigtes
            Interesse an einem sicheren und stabilen Betrieb (Art. 6 Abs. 1
            lit. f DSGVO).
          </li>
          <li>
            <Term>Cookies und Browser-Speicher:</Term> Sie sind für die
            Funktionen, die du nutzt, unbedingt erforderlich. Eine
            Einwilligung ist dafür nicht nötig (§ 25 Abs. 2 Nr. 2 TDDDG).
          </li>
        </ul>

        <p>
          Du musst keine Daten angeben. Ohne Spotify-Anmeldung kann YearWeGo
          aber keine Musik abspielen.
        </p>
      </Section>

      <Section title="Keine Weitergabe">
        <p>
          Deine Daten werden nicht verkauft, nicht für Werbung genutzt und an
          niemanden außer den oben genannten Diensten weitergegeben.
        </p>
      </Section>

      <Section title="Was bewusst nicht geregelt ist">
        <p>
          YearWeGo ist ein privates Projekt. Damit du weißt, woran du bist,
          steht hier offen, was anders ist als bei einem gewerblichen Angebot:
        </p>

        <ul className="list-disc space-y-2 pl-5">
          <li>
            Ob die Datenschutz-Grundverordnung für ein Projekt im Freundes- und
            Familienkreis überhaupt gilt, ist rechtlich nicht abschließend
            geklärt. Diese Erklärung informiert dich trotzdem so vollständig
            wie möglich.
          </li>
          <li>
            Mit Vercel gibt es keinen Vertrag zur Auftragsverarbeitung (Art. 28
            DSGVO). Im kostenlosen Tarif bietet Vercel keinen an. Es gelten die
            allgemeinen Nutzungsbedingungen und die Datenschutzerklärung von
            Vercel.
          </li>
          <li>
            Eine Postanschrift wird nicht genannt, weil das Projekt
            ausschließlich privat genutzt wird. Erreichbar bin ich über die
            oben genannte E-Mail-Adresse.
          </li>
          {IS_SOURCE_PUBLIC && (
            <li>
              Der Quellcode von YearWeGo ist öffentlich auf GitHub einsehbar.
              Er enthält keine Daten von Mitspielerinnen und Mitspielern.
            </li>
          )}
        </ul>
      </Section>

      <Section title="Daten löschen">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Term>Anmeldung und Client ID:</Term> Menü → „Zugang zurücksetzen“
            oder auf der Startseite „Abmelden“.
          </li>
          <li>
            <Term>Gespeicherte Playlists:</Term> mit dem Button hier unten.
          </li>
          <li>
            <Term>Jahreskorrekturen:</Term> unter „Jahre prüfen“ einzeln
            zurücksetzen.
          </li>
          <li>
            <Term>Alles auf einmal:</Term> in den Browser-Einstellungen die
            Website-Daten dieser Seite löschen.
          </li>
        </ul>

        {isCleared ? (
          <p role="status" className="px-success mt-2 p-4">
            Gespeicherte Playlists und Auswahl wurden gelöscht. Ein gerade
            geladener Stapel bleibt bis zum Neuladen der Seite noch spielbar.
          </p>
        ) : (
          <button
            type="button"
            onClick={handleClearPlaylists}
            className="px-btn px-btn-life px-btn-small mt-2"
          >
            Gespeicherte Playlists löschen
          </button>
        )}
      </Section>

      <Section title="Deine Rechte">
        <p>
          Du hast das Recht auf Auskunft, Berichtigung, Löschung,
          Einschränkung der Verarbeitung und Datenübertragbarkeit. Gegen die
          Verarbeitung aus berechtigtem Interesse kannst du widersprechen.
          Schreib dazu an die oben genannte E-Mail-Adresse.
        </p>

        <p>
          Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde
          beschweren, zum Beispiel bei der Behörde deines Wohnorts.
        </p>
      </Section>

      <p className="mt-5 text-xs text-mist">Stand: {LAST_UPDATED}</p>

      <button
        type="button"
        onClick={onExit}
        className="px-btn px-btn-wood px-btn-small mt-8"
      >
        Zurück
      </button>
    </section>
  );
}