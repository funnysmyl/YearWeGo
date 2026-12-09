"use client";

import Image from "next/image";

import { useEffect } from "react";

import type { UsePlaylistDeckReturn } from "@/hooks/usePlaylistDeck";

import type { PlaylistSummary } from "@/types/playlist";

type PlaylistPickerProps = {
  /**
   * Gemeinsamer Playlist-Zustand aus page.tsx.
   * Die Komponente ruft den Hook bewusst nicht selbst auf,
   * damit Auswahl und Stapel beim Ansichtswechsel erhalten bleiben.
   */
  deck: UsePlaylistDeckReturn;

  /**
   * Öffnet die Ansicht "digital".
   */
  onPlayDigital: () => void;

  /**
   * Zurück zur Startseite.
   */
  onExit: () => void;
};

/**
 * Größe der Vorschaubilder in Pixeln.
 */
const IMAGE_SIZE = 48;

/**
 * Einzahl oder Mehrzahl, z. B. "1 Playlist" / "3 Playlists".
 */
function plural(count: number, singular: string, pluralForm: string): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Anzeigename einer Playlist. Spotify erlaubt leere Namen.
 */
function displayName(name: string): string {
  return name.trim() === "" ? "Ohne Namen" : name;
}

/**
 * Ein Eintrag der Playlist-Liste mit Bild, Name, Anzahl
 * und Häkchen. Fremde Playlists sind ausgegraut und nur
 * abwählbar, falls sie schon gewählt sind.
 */
function PlaylistRow({
  playlist,
  isSelected,
  isDisabled,
  onToggle,
}: {
  playlist: PlaylistSummary;
  isSelected: boolean;
  isDisabled: boolean;
  onToggle: (id: string) => void;
}) {
  const isForeign = !playlist.ownedOrCollaborative;

  const isLocked = isDisabled || (isForeign && !isSelected);

  const inputId = `playlist-${playlist.id}`;

  return (
    <li>
      <label
        htmlFor={inputId}
        className={`px-slot flex items-center gap-3 p-3 ${
          isLocked ? "cursor-not-allowed opacity-50" : "cursor-pointer"
        }`}
      >
        <input
          id={inputId}
          type="checkbox"
          checked={isSelected}
          disabled={isLocked}
          onChange={() => onToggle(playlist.id)}
          className="h-5 w-5 shrink-0 accent-[#4fae3a]"
        />

        {playlist.imageUrl ? (
          <Image
            src={playlist.imageUrl}
            alt=""
            width={IMAGE_SIZE}
            height={IMAGE_SIZE}
            unoptimized
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="h-12 w-12 shrink-0 bg-[#0d1233]"
          />
        )}

        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-white">
            {displayName(playlist.name)}
          </span>

          <span className="block text-sm text-mist">
            {plural(playlist.trackCount, "Song", "Songs")}
            {isForeign && " · Nicht deine Playlist"}
          </span>
        </span>
      </label>
    </li>
  );
}

/**
 * Ansicht „Playlists auswählen“.
 *
 * Zeigt die eigenen Playlists zum Ankreuzen, lädt daraus
 * den Kartenstapel mit Fortschrittsbalken und führt danach
 * zum digitalen Spiel.
 */
export default function PlaylistPicker({
  deck,
  onPlayDigital,
  onExit,
}: PlaylistPickerProps) {
  const {
    playlists,
    selectedIds,
    deck: songs,
    progress,
    status,
    error,
    duplicatesRemoved,
    deckPlaylistCount,
    loadOverview,
    toggleSelection,
    buildDeck,
    cancelBuild,
  } = deck;

  const hasPlaylists = playlists.length > 0;

  const isBuilding = status === "building";

  const isLoadingOverview = status === "loadingOverview";

  /**
   * Beim ersten Öffnen die Übersicht laden. Der Zustand wird
   * erst im Callback gesetzt, nicht synchron im Effekt.
   */
  useEffect(() => {
    if (hasPlaylists) {
      return;
    }

    let isCurrent = true;

    void Promise.resolve().then(() => {
      if (isCurrent) {
        void loadOverview();
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [hasPlaylists, loadOverview]);

  const percent =
    progress.total > 0
      ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
      : 0;

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading text-center text-2xl">Playlists auswählen</h2>

      <p className="mt-2 text-center text-sm text-mist">
        Wähle eine oder mehrere eigene Playlists. Daraus wird ein
        Kartenstapel ohne doppelte Songs.
      </p>

      {/**
       * Hinweis: Spotify gibt nur eigene oder gemeinsam bearbeitete
       * Playlists heraus. Andere lassen sich schnell kopieren.
       */}
      <div className="px-slot mt-6 p-4 text-sm text-mist">
        <p>
          <span className="font-semibold text-white">Nur eigene Playlists:</span>{" "}
          Spotify gibt hier nur Playlists heraus, die dir gehören oder an
          denen du mitarbeitest. Playlists von Spotify (z. B. „All Out 80s“)
          oder von anderen Personen erscheinen ausgegraut oder gar nicht.
        </p>

        <p className="mt-3">
          <span className="font-semibold text-white">So geht’s schnell:</span>{" "}
          In der Spotify-App die Playlist öffnen, auf die drei Punkte (⋯)
          tippen, „Zu anderer Playlist hinzufügen“ und dann „Neue Playlist“
          wählen. Danach hier „Liste aktualisieren“ tippen – die Kopie
          erscheint als deine eigene Playlist.
        </p>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={isBuilding || isLoadingOverview}
          className="px-btn px-btn-stone px-btn-small mt-4"
        >
          {isLoadingOverview ? "Wird aktualisiert …" : "Liste aktualisieren"}
        </button>
      </div>

      {isLoadingOverview && !hasPlaylists && (
        <p role="status" className="mt-6 text-center text-mist">
          Playlists werden geladen …
        </p>
      )}

      {hasPlaylists && (
        <ul className="mt-6 flex max-h-[50vh] flex-col gap-3 overflow-y-auto pr-1">
          {playlists.map((playlist) => (
            <PlaylistRow
              key={playlist.id}
              playlist={playlist}
              isSelected={selectedIds.includes(playlist.id)}
              isDisabled={isBuilding}
              onToggle={toggleSelection}
            />
          ))}
        </ul>
      )}

      {!isLoadingOverview && !hasPlaylists && status !== "error" && (
        <p className="px-slot mt-6 p-4 text-center text-sm text-mist">
          Keine Playlists gefunden.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-4">
        {isBuilding ? (
          <>
            <div
              role="progressbar"
              aria-label="Stapel wird geladen"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="px-slot h-6 w-full p-[3px]"
            >
              <div
                className="h-full bg-[#4fae3a]"
                style={{ width: `${percent}%` }}
              />
            </div>

            <p role="status" className="text-center text-sm text-mist">
              {progress.currentIndex > 0
                ? `Lade Playlist ${progress.currentIndex} von ${progress.playlistCount}: ${displayName(progress.currentName ?? "")} – ${progress.loaded.toLocaleString("de-DE")} von ${progress.total.toLocaleString("de-DE")}`
                : "Stapel wird vorbereitet …"}
            </p>

            <button
              type="button"
              onClick={cancelBuild}
              className="px-btn px-btn-life px-btn-small"
            >
              Abbrechen
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => void buildDeck()}
            disabled={selectedIds.length === 0 || isLoadingOverview}
            className="px-btn px-btn-grass"
          >
            {selectedIds.length > 0
              ? `Stapel laden (${plural(selectedIds.length, "Playlist", "Playlists")})`
              : "Stapel laden"}
          </button>
        )}

        {!isBuilding && songs.length > 0 && (
          <>
            <div className="px-success p-4 text-center font-semibold">
              {plural(deckPlaylistCount, "Playlist", "Playlists")} ·{" "}
              {plural(songs.length, "Karte", "Karten")}
              {duplicatesRemoved > 0 &&
                ` (${plural(duplicatesRemoved, "doppelte", "doppelte")} entfernt)`}
            </div>

            <button
              type="button"
              onClick={onPlayDigital}
              className="px-btn px-btn-mana"
            >
              Digital spielen
            </button>
          </>
        )}

        {error && (
          <div role="alert" className="px-alert p-4 text-sm">
            {error}
          </div>
        )}

        {status === "error" && !hasPlaylists && (
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-btn px-btn-wood px-btn-small"
          >
            Erneut versuchen
          </button>
        )}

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
