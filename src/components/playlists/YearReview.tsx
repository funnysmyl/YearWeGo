"use client";

import { useId, useMemo, useState, type FormEvent } from "react";

import { checkYear, type YearHint } from "@/lib/game/yearChecks";

import {
  MIN_CORRECTION_YEAR,
  getEffectiveYear,
  removeCorrection,
  setManualYear,
  type EffectiveYear,
} from "@/lib/game/yearCorrections";

import type { Song } from "@/types/song";

type YearReviewProps = {
  /**
   * Geladener Playlist-Stapel aus usePlaylistDeck.
   */
  songs: Song[];

  /**
   * Zur Playlist-Auswahl.
   */
  onChoosePlaylists: () => void;

  /**
   * Zurück zur vorherigen Ansicht.
   */
  onExit: () => void;
};

/**
 * Song mit seinen Hinweisen.
 */
type ReviewItem = {
  song: Song;
  hints: YearHint[];
};

/**
 * So viele Karten werden auf einmal angezeigt. Hält die
 * Ansicht auch bei sehr großen Stapeln schnell.
 */
const PAGE_SIZE = 50;

/**
 * Anzeigetexte für die Herkunft des Jahres.
 */
const SOURCE_LABELS: Record<EffectiveYear["source"], string> = {
  excel: "aus der Excel",
  spotify: "laut Spotify",
  musicbrainz: "laut MusicBrainz",
  manual: "von Hand geprüft",
};

/**
 * Einzahl oder Mehrzahl, z. B. "1 Karte" / "350 Karten".
 */
function plural(count: number, singular: string, pluralForm: string): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Wurde das Jahr schon von Hand geprüft?
 */
function isReviewed(song: Song): boolean {
  return getEffectiveYear(song).source === "manual";
}

/**
 * Reihenfolge der Liste: verdächtige Karten zuerst, darunter
 * die schon geprüften, danach alle übrigen.
 */
function getRank({ song, hints }: ReviewItem): number {
  if (hints.length === 0) {
    return 2;
  }

  return isReviewed(song) ? 1 : 0;
}

/**
 * Zahlenfeld zum Korrigieren eines Jahres.
 */
function YearForm({
  song,
  onDone,
}: {
  song: Song;

  /**
   * Gespeichert oder zurückgesetzt.
   */
  onDone: () => void;
}) {
  const effective = getEffectiveYear(song);

  const [value, setValue] = useState(String(effective.year));

  const [error, setError] = useState<string | null>(null);

  const inputId = useId();

  const errorId = useId();

  const currentYear = new Date().getFullYear();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const year = /^\d{4}$/.test(value) ? Number(value) : NaN;

    if (!(year >= MIN_CORRECTION_YEAR && year <= currentYear)) {
      setError(
        `Bitte ein Jahr von ${MIN_CORRECTION_YEAR} bis ${currentYear} eingeben.`,
      );

      return;
    }

    if (!setManualYear(song.spotifyTrackUri, year)) {
      setError(
        "Das Jahr konnte nicht gespeichert werden. Vielleicht ist der Speicher des Browsers voll oder gesperrt.",
      );

      return;
    }

    onDone();
  };

  const handleReset = () => {
    if (!removeCorrection(song.spotifyTrackUri)) {
      setError("Die Korrektur konnte nicht entfernt werden.");

      return;
    }

    onDone();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="px-4 pb-4">
      <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">
        Richtiges Jahr
      </label>

      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        autoFocus
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setValue(event.target.value.replace(/\D/g, ""));
          setError(null);
        }}
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        className="px-input"
      />

      {error && (
        <p id={errorId} role="alert" className="px-alert mt-4 p-4 text-sm">
          {error}
        </p>
      )}

      <div className="mt-5 flex gap-4">
        <button type="submit" className="px-btn px-btn-grass px-btn-small">
          Speichern
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={effective.source === "spotify"}
          className="px-btn px-btn-stone px-btn-small"
        >
          Zurücksetzen
        </button>
      </div>
    </form>
  );
}

/**
 * Ansicht „Jahre prüfen“.
 *
 * Zeigt die Karten des geladenen Playlist-Stapels, verdächtige
 * zuerst. Korrekturen gelten nur auf diesem Gerät. Songs aus
 * Hitster-Versionen kommen hier nicht vor, bei ihnen gilt
 * immer das Jahr aus der Excel.
 */
export default function YearReview({
  songs,
  onChoosePlaylists,
  onExit,
}: YearReviewProps) {
  const [onlySuspicious, setOnlySuspicious] = useState(true);

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  /**
   * Track-URI der Karte, deren Zahlenfeld offen ist.
   */
  const [openUri, setOpenUri] = useState<string | null>(null);

  /**
   * Alle Karten mit Hinweisen. Wird nur beim Öffnen der Ansicht
   * sortiert, damit nach dem Speichern keine Karte wegspringt.
   */
  const items = useMemo<ReviewItem[]>(
    () =>
      songs
        .map((song) => ({ song, hints: checkYear(song) }))
        .map((item) => ({ item, rank: getRank(item) }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ item }) => item),
    [songs],
  );

  const suspicious = items.filter((item) => item.hints.length > 0);

  const reviewedCount = suspicious.filter((item) =>
    isReviewed(item.song),
  ).length;

  const filtered = onlySuspicious ? suspicious : items;

  const visible = filtered.slice(0, visibleCount);

  const backButton = (
    <button
      type="button"
      onClick={onExit}
      className="px-btn px-btn-wood px-btn-small"
    >
      Zurück
    </button>
  );

  if (songs.length === 0) {
    return (
      <section className="px-panel p-6">
        <h2 className="px-heading text-center text-2xl">Jahre prüfen</h2>

        <p className="px-slot mt-6 p-4 text-center text-sm text-mist">
          Noch kein Stapel geladen. Wähle zuerst deine Playlists aus und tippe
          auf „Stapel laden“.
        </p>

        <div className="mt-6 flex flex-col gap-4">
          <button
            type="button"
            onClick={onChoosePlaylists}
            className="px-btn px-btn-mana"
          >
            Playlists wählen
          </button>

          {backButton}
        </div>
      </section>
    );
  }

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading text-center text-2xl">Jahre prüfen</h2>

      <p className="mt-2 text-center text-sm text-mist">
        Spotify nennt oft das Jahr einer Neuauflage. Tippe auf eine Karte, um
        das Jahr zu ändern. Stimmt es schon, speichere es unverändert, dann
        gilt die Karte als geprüft.
      </p>

      <p role="status" className="px-slot mt-6 p-4 text-center text-sm">
        {suspicious.length > 0
          ? `${plural(suspicious.length, "Karte", "Karten")} von ${songs.length.toLocaleString("de-DE")} verdächtig, davon ${reviewedCount.toLocaleString("de-DE")} geprüft`
          : `Keine der ${plural(songs.length, "Karte", "Karten")} ist verdächtig.`}
      </p>

      <label className="mt-5 flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={onlySuspicious}
          onChange={(event) => {
            setOnlySuspicious(event.target.checked);
            setVisibleCount(PAGE_SIZE);
            setOpenUri(null);
          }}
          className="h-5 w-5 shrink-0 accent-[#4fae3a]"
        />

        <span className="text-sm">nur verdächtige</span>
      </label>

      {visible.length > 0 && (
        <ul className="mt-5 flex flex-col gap-3">
          {visible.map(({ song, hints }) => {
            const effective = getEffectiveYear(song);

            const isOpen = openUri === song.spotifyTrackUri;

            const isDone = effective.source === "manual";

            return (
              <li key={song.spotifyTrackUri} className="px-slot">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenUri(isOpen ? null : song.spotifyTrackUri)
                  }
                  className="flex w-full cursor-pointer items-start gap-3 p-4 text-left focus-visible:outline-3 focus-visible:outline-gold"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words text-white">
                      {song.title}
                    </span>

                    <span className="block text-sm break-words text-mist">
                      {song.artist}
                    </span>

                    {!isDone &&
                      hints.map((hint) => (
                        <span
                          key={hint.code}
                          className="mt-2 block text-xs text-gold"
                        >
                          {hint.message}
                        </span>
                      ))}
                  </span>

                  <span className="shrink-0 text-right">
                    <span className="px-heading block text-xl">
                      {effective.year}
                    </span>

                    <span
                      className={`block text-xs ${isDone ? "text-[#7fd36a]" : "text-mist"}`}
                    >
                      {SOURCE_LABELS[effective.source]}
                    </span>

                    {effective.year !== song.year && (
                      <span className="block text-xs text-mist">
                        Spotify: {song.year}
                      </span>
                    )}
                  </span>
                </button>

                {isOpen && (
                  <YearForm song={song} onDone={() => setOpenUri(null)} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-6 flex flex-col gap-4">
        {filtered.length > visible.length && (
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            className="px-btn px-btn-stone px-btn-small"
          >
            Mehr anzeigen (
            {(filtered.length - visible.length).toLocaleString("de-DE")} weitere)
          </button>
        )}

        {backButton}
      </div>
    </section>
  );
}
