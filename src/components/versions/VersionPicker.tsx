"use client";

import { useMemo } from "react";

import { getSongsByVersions, getVersions } from "@/lib/game/songDatabase";

import type { HitsterVersion } from "@/types/song";

type VersionPickerProps = {
  /**
   * Kürzel der angekreuzten Versionen aus page.tsx, damit die
   * Auswahl beim Ansichtswechsel erhalten bleibt.
   */
  selectedCodes: string[];

  /**
   * Version an- oder abwählen.
   */
  onToggle: (code: string) => void;

  /**
   * Öffnet die Ansicht "digital".
   */
  onPlayDigital: () => void;

  /**
   * Zurück zur vorherigen Ansicht.
   */
  onExit: () => void;
};

/**
 * Aktive Hitster-Versionen. Sie stehen fest in versions.json
 * und ändern sich zur Laufzeit nicht.
 */
const VERSIONS = getVersions();

/**
 * Einzahl oder Mehrzahl, z. B. "1 Karte" / "350 Karten".
 */
function plural(count: number, singular: string, pluralForm: string): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Ein Eintrag der Versionsliste mit Häkchen, Name,
 * Beschreibung und Kartenanzahl.
 */
function VersionRow({
  version,
  isSelected,
  onToggle,
}: {
  version: HitsterVersion;
  isSelected: boolean;
  onToggle: (code: string) => void;
}) {
  const isEmpty = version.cardCount === 0;

  const inputId = `version-${version.code}`;

  return (
    <li>
      <label
        htmlFor={inputId}
        className={`px-slot flex items-center gap-3 p-4 ${
          isEmpty ? "cursor-not-allowed opacity-50" : "cursor-pointer"
        }`}
      >
        <input
          id={inputId}
          type="checkbox"
          checked={isSelected}
          disabled={isEmpty}
          onChange={() => onToggle(version.code)}
          className="h-5 w-5 shrink-0 accent-[#4fae3a]"
        />

        <span className="min-w-0 flex-1">
          <span className="block font-semibold break-words text-white">
            {version.name}
          </span>

          {version.description && (
            <span className="block text-sm text-mist">
              {version.description}
            </span>
          )}

          <span className="block text-sm text-mist">
            {plural(version.cardCount, "Karte", "Karten")}
          </span>
        </span>
      </label>
    </li>
  );
}

/**
 * Ansicht „Hitster-Versionen“.
 *
 * Zeigt alle aktiven Versionen zum Ankreuzen. Mehrere lassen
 * sich zu einem Stapel ohne doppelte Songs mischen.
 */
export default function VersionPicker({
  selectedCodes,
  onToggle,
  onPlayDigital,
  onExit,
}: VersionPickerProps) {
  const { songs, duplicatesRemoved } = useMemo(
    () => getSongsByVersions(selectedCodes),
    [selectedCodes],
  );

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading text-center text-2xl">Hitster-Versionen</h2>

      <p className="mt-2 text-center text-sm text-mist">
        Wähle eine oder mehrere Versionen. Daraus wird ein Kartenstapel ohne
        doppelte Songs.
      </p>

      {VERSIONS.length > 0 ? (
        <ul className="mt-6 flex flex-col gap-3">
          {VERSIONS.map((version) => (
            <VersionRow
              key={version.code}
              version={version}
              isSelected={selectedCodes.includes(version.code)}
              onToggle={onToggle}
            />
          ))}
        </ul>
      ) : (
        <p className="px-slot mt-6 p-4 text-center text-sm text-mist">
          Keine Hitster-Versionen vorhanden.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-4">
        {songs.length > 0 && (
          <div
            role="status"
            className="px-success p-4 text-center font-semibold"
          >
            {plural(selectedCodes.length, "Version", "Versionen")} ·{" "}
            {plural(songs.length, "Karte", "Karten")}
            {duplicatesRemoved > 0 &&
              ` (${plural(duplicatesRemoved, "doppelte", "doppelte")} entfernt)`}
          </div>
        )}

        <button
          type="button"
          onClick={onPlayDigital}
          disabled={songs.length === 0}
          className="px-btn px-btn-mana"
        >
          Digital spielen
        </button>

        <button
          type="button"
          onClick={onExit}
          className="px-btn px-btn-wood px-btn-small"
        >
          Zurück
        </button>
      </div>
    </section>
  );
}
