"use client";

import { getVersions } from "@/lib/game/songDatabase";

import type { HitsterVersion } from "@/types/song";

type VersionPickerProps = {
  /**
   * Version gewählt: page.tsx merkt sie sich und
   * öffnet die Ansicht "digital".
   */
  onPlay: (version: HitsterVersion) => void;

  /**
   * Zurück zur Startseite.
   */
  onExit: () => void;
};

/**
 * Aktive Hitster-Versionen. Sie stehen fest in versions.json
 * und ändern sich zur Laufzeit nicht.
 */
const VERSIONS = getVersions();

/**
 * Kartenanzahl mit Einzahl oder Mehrzahl, z. B. "350 Karten".
 */
function formatCardCount(count: number): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? "Karte" : "Karten"}`;
}

/**
 * Ansicht „Hitster-Versionen“.
 *
 * Listet alle aktiven Versionen mit Name, Beschreibung und
 * Kartenanzahl auf. „Spielen“ führt zum digitalen Spiel.
 */
export default function VersionPicker({ onPlay, onExit }: VersionPickerProps) {
  return (
    <section className="px-panel p-6">
      <h2 className="px-heading text-center text-2xl">Hitster-Versionen</h2>

      <p className="mt-2 text-center text-sm text-mist">
        Wähle eine Version und spiele sie digital, ganz ohne gedruckte Karten.
      </p>

      {VERSIONS.length > 0 ? (
        <ul className="mt-6 flex flex-col gap-4">
          {VERSIONS.map((version) => (
            <li key={version.code} className="px-slot p-4">
              <h3 className="px-heading text-lg break-words">{version.name}</h3>

              {version.description && (
                <p className="mt-1 text-sm text-mist">{version.description}</p>
              )}

              <p className="mt-1 text-sm text-mist">
                {formatCardCount(version.cardCount)}
              </p>

              <button
                type="button"
                onClick={() => onPlay(version)}
                disabled={version.cardCount === 0}
                aria-label={`Spielen: ${version.name}`}
                className="px-btn px-btn-grass px-btn-small mt-4"
              >
                Spielen
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-slot mt-6 p-4 text-center text-sm text-mist">
          Keine Hitster-Versionen vorhanden.
        </p>
      )}

      <button
        type="button"
        onClick={onExit}
        className="px-btn px-btn-wood px-btn-small mt-6"
      >
        Zurück
      </button>
    </section>
  );
}
