"use client";

import type { ReactNode } from "react";

type HelpInfoProps = {
  /**
   * Ansicht verlassen (zurück zur vorherigen Ansicht).
   */
  onExit: () => void;
};

/**
 * Ein häufiges Problem mit Lösung.
 */
type HelpProblem = {
  problem: string;
  solution: string;
};

/**
 * Typische Probleme beim Spielen, in der Reihenfolge,
 * in der sie meist auftreten.
 */
const PROBLEMS: readonly HelpProblem[] = [
  {
    problem: "„Bitte melde dich neu an.“",
    solution:
      "Die Spotify-Anmeldung ist abgelaufen. Tippe auf „Neu anmelden“ und bestätige bei Spotify.",
  },
  {
    problem: "„Spotify Premium fehlt.“",
    solution:
      "Zum Abspielen brauchst du Spotify Premium. Bei einer fremden Spotify-App braucht auch deren Besitzer Premium.",
  },
  {
    problem: "„Dein Spotify-Konto ist für diese App nicht freigeschaltet.“",
    solution:
      "Die Person, der die Spotify-App gehört, muss dein Konto unter „User Management“ eintragen. Oder richte unter „Eigenen Spotify-Zugang einrichten“ deine eigene App ein.",
  },
  {
    problem: "„Keine Verbindung.“",
    solution:
      "Prüfe WLAN oder mobile Daten. Sobald die Verbindung zurück ist, verbindet sich der Player von selbst. Tippe dann auf „Abspielen“.",
  },
  {
    problem: "„Spotify bremst gerade.“",
    solution:
      "Es kamen zu viele Anfragen auf einmal. Warte, bis der Countdown abgelaufen ist, und versuche es dann noch einmal.",
  },
  {
    problem: "Der Song startet nicht von selbst.",
    solution:
      "Vor allem auf dem iPhone darf Musik nur nach einem Tipp starten. Tippe einmal auf „Abspielen“.",
  },
  {
    problem: "Die Kamera startet nicht.",
    solution:
      "Erlaube der Seite den Zugriff auf die Kamera. Auf dem iPhone: Einstellungen → Apps → Safari → Kamera. Danach die Seite neu laden.",
  },
  {
    problem: "„Karte … ist nicht in der Songliste.“",
    solution:
      "Die Karte gehört nicht zu YearWeGo oder ist sehr alt. Nimm eine andere Karte.",
  },
  {
    problem: "Eine Playlist ist ausgegraut.",
    solution:
      "Spotify gibt nur eigene Playlists heraus. Kopiere sie in der Spotify-App über ⋯ → „Zu anderer Playlist hinzufügen“ → „Neue Playlist“ und tippe dann auf „Liste aktualisieren“.",
  },
  {
    problem: "Ein Erscheinungsjahr stimmt nicht.",
    solution:
      "Bei Playlists nennt Spotify oft das Jahr eines Remasters. Korrigiere es unter „Jahre prüfen“. Bei Hitster-Versionen gib der Spielleitung Bescheid.",
  },
  {
    problem: "Es hakt irgendwo anders.",
    solution:
      "Tippe oben rechts auf den Neuladen-Pfeil. Hilft das nicht, auf der Startseite „Player neu verbinden“ tippen.",
  },
];

/**
 * Ein Abschnitt der Hilfe im Slot-Look.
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
 * Ansicht „Hilfe“: die wichtigsten Punkte für Spieler.
 */
export default function HelpInfo({ onExit }: HelpInfoProps) {
  return (
    <section className="px-panel p-6">
      <h2 className="px-heading mb-4 text-xl">Hilfe</h2>

      <p className="text-sm text-mist">
        Bei YearWeGo hörst du einen Song und rätst, aus welchem Jahr er ist.
        Die Karten legt ihr in die richtige Reihenfolge, wie bei Hitster.
      </p>

      <Section title="Bevor es losgeht">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Tippe auf der Startseite auf <Term>„Mit Spotify anmelden“</Term>.
            Zum Abspielen brauchst du Spotify Premium.
          </li>
          <li>
            Warte, bis <Term>„Spotify-Player bereit“</Term> erscheint.
          </li>
          <li>
            Mach dein Handy laut. Die Musik kommt direkt aus YearWeGo, die
            Spotify-App muss nicht offen sein.
          </li>
          <li>
            Das Menü öffnest du mit den <Term>drei Strichen</Term> oben links.
            Es zeigt nur, was mit deinem Zugang möglich ist.
          </li>
        </ul>
      </Section>

      <Section title="Mit gedruckten Karten spielen">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Tippe auf <Term>„Karte scannen“</Term> und erlaube die Kamera.
          </li>
          <li>Halte den QR-Code der Karte vor die Kamera. Der Song startet sofort.</li>
          <li>Ratet das Jahr und dreht die Karte um.</li>
          <li>
            <Term>„Nächste Karte“</Term> stoppt die Musik und öffnet wieder
            die Kamera.
          </li>
        </ol>
      </Section>

      <Section title="Ohne Karten: Hitster-Versionen">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Menü → <Term>„Hitster-Versionen“</Term>, eine oder mehrere
            ankreuzen, dann <Term>„Digital spielen“</Term>.
          </li>
          <li>
            <Term>„Karte ziehen“</Term>: Der Song startet, die Karte bleibt
            verdeckt.
          </li>
          <li>
            <Term>„Aufdecken“</Term> zeigt Interpret, Jahr und Titel.
          </li>
          <li>
            <Term>„Nächste Karte“</Term> zieht weiter. Sind alle durch, mischt
            „Neu mischen“ den Stapel neu.
          </li>
        </ol>
      </Section>

      <Section title="Ohne Karten: eigene Playlists">
        <p>
          Dafür brauchst du einen eigenen Spotify-Zugang. Richte ihn über Menü
          → <Term>„Eigenen Spotify-Zugang einrichten“</Term> ein oder trag
          unter <Term>„Client ID eines Freundes eingeben“</Term> die Client ID
          eines Freundes ein.
        </p>

        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Menü → <Term>„Eigene Playlist spielen“</Term>.
          </li>
          <li>Eine oder mehrere eigene Playlists ankreuzen.</li>
          <li>
            <Term>„Stapel laden“</Term>, danach <Term>„Digital spielen“</Term>.
            Doppelte Songs werden automatisch entfernt.
          </li>
        </ol>

        <p>
          Jahre von Playlist-Songs kannst du unter <Term>„Jahre prüfen“</Term>{" "}
          korrigieren. Die Korrekturen gelten nur auf diesem Gerät.
        </p>
      </Section>

      <Section title="Wenn etwas nicht klappt">
        <dl className="space-y-3">
          {PROBLEMS.map(({ problem, solution }) => (
            <div key={problem}>
              <dt className="font-semibold text-white">{problem}</dt>
              <dd className="mt-1">{solution}</dd>
            </div>
          ))}
        </dl>
      </Section>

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
