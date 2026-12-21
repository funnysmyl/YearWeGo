"use client";

import { useEffect, useReducer, useRef, useState } from "react";

import CardBack from "@/components/game/CardBack";

import ConfirmDialog from "@/components/ui/ConfirmDialog";

import SpotifyErrorNotice from "@/components/ui/SpotifyErrorNotice";

import {
  digitalGameReducer,
  initialDigitalGameState,
  reshuffleDigitalGame,
  startDigitalGame,
} from "@/lib/game/digitalGameState";

import { getSongsByVersions, getVersions } from "@/lib/game/songDatabase";

import {
  getEffectiveYear,
  setMusicBrainzYear,
} from "@/lib/game/yearCorrections";

import type { EffectiveYear } from "@/lib/game/yearCorrections";

import { fetchOriginalYear } from "@/lib/spotify/client";

import type { SpotifyErrorInfo } from "@/lib/spotify/errorMessages";

import type { Song, SpotifyTrackUri } from "@/types/song";

/**
 * Woher der Kartenstapel kommt.
 *
 * version  = eine oder mehrere Hitster-Versionen (ohne Doppelungen)
 * playlist = Stapel aus der Playlist-Auswahl
 */
export type DigitalGameSource =
  | { kind: "version"; codes: string[] }
  | { kind: "playlist" };

/**
 * Wiedergabe der aktuellen Karte.
 */
type PlaybackPhase = "idle" | "starting" | "started" | "failed";

type DigitalGameScreenProps = {
  /**
   * Quelle des Stapels, null wenn noch keine gewählt ist
   * (z. B. nach dem Neuladen der Seite).
   *
   * Der Stapel wird beim ersten Anzeigen einmal gemischt. Für ein
   * neues Spiel bekommt die Komponente in page.tsx einen neuen key.
   */
  source: DigitalGameSource | null;

  /**
   * Songs und Anzahl der Playlists aus usePlaylistDeck,
   * nur für source.kind = "playlist".
   */
  playlistSongs: Song[];
  playlistCount: number;

  isAuthenticated: boolean;

  isPlayerReady: boolean;

  /**
   * Läuft gerade der Song aus diesem Spiel?
   */
  isPlaying: boolean;

  /**
   * true, wenn zuletzt dieses Spiel einen Song gestartet hat.
   * false, wenn inzwischen eine gescannte Karte gespielt wurde.
   * Dann startet „Abspielen“ den Song der Karte neu.
   */
  isPlaybackOwner: boolean;

  /**
   * Fehler des Players, z. B. bei Wiedergabeproblemen.
   */
  error: SpotifyErrorInfo | null;

  /**
   * Schaltet die Tonausgabe frei. Muss direkt im Tipp passieren.
   */
  onPrimePlayback: () => void;

  /**
   * Startet einen Song von Anfang an. Gibt true zurück,
   * wenn Spotify den Befehl angenommen hat.
   */
  onPlay: (trackUri: SpotifyTrackUri) => Promise<boolean>;

  onPause: () => Promise<void>;

  onResume: () => Promise<void>;

  /**
   * Zur Auswahl der Hitster-Versionen.
   */
  onChooseVersions: () => void;

  /**
   * Zur Playlist-Auswahl, null wenn die Zugangsstufe nicht reicht.
   */
  onChoosePlaylists: (() => void) | null;

  /**
   * Zur Startseite mit Anmeldung und Player.
   */
  onGoHome: () => void;

  /**
   * Zurück zur vorherigen Ansicht.
   */
  onExit: () => void;
};

/**
 * Einzahl oder Mehrzahl, z. B. "1 Karte" / "350 Karten".
 */
function plural(count: number, singular: string, pluralForm: string): string {
  return `${count.toLocaleString("de-DE")} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Überschrift mit der Quelle, z. B. "Kurios",
 * "Rock & Techno + Nuermi" oder "3 Playlists".
 */
function getTitle(source: DigitalGameSource | null, playlistCount: number): string {
  if (source === null) {
    return "Digital spielen";
  }

  if (source.kind === "playlist") {
    return plural(playlistCount, "Playlist", "Playlists");
  }

  return getVersions()
    .filter((version) => source.codes.includes(version.code))
    .map((version) => version.name)
    .join(" + ");
}

/**
 * Songs der Quelle.
 */
function getDeck(source: DigitalGameSource | null, playlistSongs: Song[]): Song[] {
  if (source === null) {
    return [];
  }

  return source.kind === "playlist"
    ? playlistSongs
    : getSongsByVersions(source.codes).songs;
}

/**
 * Kartennummern eines Songs in den gespielten Versionen, z. B.
 * "RT-7" oder "RT-156 · NU-5". Leer bei Songs aus Playlists.
 */
function getCardNumbers(source: DigitalGameSource | null, song: Song): string {
  if (source?.kind !== "version") {
    return "";
  }

  return (song.editions ?? [])
    .filter((edition) => source.codes.includes(edition.version))
    .map((edition) => `${edition.version}-${edition.no}`)
    .join(" · ");
}

/**
 * Kleiner Text unter dem Jahr einer aufgedeckten Karte.
 *
 * korrigiert = das Jahr weicht von Spotify ab
 *
 * Ohne Text: Hitster-Version oder Jahr wie bei Spotify.
 */
function getYearHint(song: Song, effective: EffectiveYear): string | undefined {
  if (effective.source === "excel") {
    return undefined;
  }

  return effective.year !== song.year ? "korrigiert" : undefined;
}

/**
 * Bekommt die aufgedeckte Karte den kleinen Haken in der Ecke?
 *
 * Ja, wenn das Jahr von Spotify bestätigt wurde, von Hand oder
 * durch MusicBrainz. Nie bei Hitster-Versionen.
 */
function isYearChecked(
  song: Song,
  effective: EffectiveYear,
  originalYear: number | undefined,
): boolean {
  if (effective.source === "excel" || effective.year !== song.year) {
    return false;
  }

  return effective.source === "manual" || originalYear === song.year;
}

/**
 * Spielbildschirm des digitalen Modus.
 *
 * Karte ziehen → Song startet → aufdecken → nächste Karte.
 * Interpret, Titel und Jahr erscheinen erst nach „Aufdecken“.
 */
export default function DigitalGameScreen({
  source,
  playlistSongs,
  playlistCount,
  isAuthenticated,
  isPlayerReady,
  isPlaying,
  isPlaybackOwner,
  error,
  onPrimePlayback,
  onPlay,
  onPause,
  onResume,
  onChooseVersions,
  onChoosePlaylists,
  onGoHome,
  onExit,
}: DigitalGameScreenProps) {
  /**
   * Überschrift vom Beginn des Spiels, damit sie zum Stapel passt,
   * auch wenn die Auswahl inzwischen geändert wurde.
   */
  const [title] = useState(() => getTitle(source, playlistCount));

  /**
   * Stapel einmal beim ersten Anzeigen mischen.
   */
  const [game, dispatch] = useReducer(
    digitalGameReducer,
    initialDigitalGameState,
    (initialState) =>
      digitalGameReducer(
        initialState,
        startDigitalGame(getDeck(source, playlistSongs)),
      ),
  );

  const [playback, setPlayback] = useState<PlaybackPhase>("idle");

  /**
   * Pause oder Fortsetzen läuft gerade.
   */
  const [isBusy, setIsBusy] = useState(false);

  const [isReshuffleOpen, setIsReshuffleOpen] = useState(false);

  /**
   * In diesem Spiel bei MusicBrainz gefundene Jahre je Track-URI.
   * Jeder Song wird so höchstens einmal erfolgreich nachgeschlagen.
   * Eine neue Antwort zeichnet außerdem die offene Karte neu.
   */
  const [originalYears, setOriginalYears] = useState<
    ReadonlyMap<SpotifyTrackUri, number>
  >(new Map());

  const { current, revealed, finished, position, round } = game;

  const cardRef = useRef<HTMLDivElement | null>(null);

  /**
   * Nach jedem Ziehen die Karte nach oben scrollen, damit auf
   * dem Handy Karte und Buttons zusammen sichtbar sind.
   * Bei „Bewegung reduzieren“ ohne Animation.
   */
  useEffect(() => {
    if (round === 0) {
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    cardRef.current?.scrollIntoView({
      block: "start",
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [round]);

  const total = game.deck.length;

  const isStarting = playback === "starting";

  const isRunning = playback === "started" && isPlaying;

  /**
   * Song von Anfang an spielen. Erst die laufende Musik stoppen
   * und darauf warten, damit die Pause nicht den neuen Song trifft.
   */
  const startSong = async (song: Song) => {
    setPlayback("starting");

    await onPause();

    const started = await onPlay(song.spotifyTrackUri);

    setPlayback(started ? "started" : "failed");
  };

  /**
   * Originaljahr eines Playlist-Songs im Hintergrund nachschlagen.
   *
   * Nur mit ISRC und ohne gespeicherte Korrektur. Schlägt die
   * Abfrage fehl, bleibt es still beim Jahr von Spotify.
   */
  const lookUpOriginalYear = async (song: Song) => {
    if (
      source?.kind !== "playlist" ||
      !song.isrc ||
      originalYears.has(song.spotifyTrackUri) ||
      getEffectiveYear(song).source !== "spotify"
    ) {
      return;
    }

    const year = await fetchOriginalYear(song.isrc);

    if (year === null) {
      return;
    }

    setMusicBrainzYear(song, year);

    setOriginalYears((previous) =>
      new Map(previous).set(song.spotifyTrackUri, year),
    );
  };

  /**
   * „Karte ziehen“ und „Nächste Karte“. Das Freischalten der
   * Tonausgabe muss direkt im Tipp passieren (iPhone).
   */
  const handleDraw = () => {
    if (isStarting) {
      return;
    }

    onPrimePlayback();

    const nextSong = game.deck[game.order[position]];

    dispatch({ type: "DRAW" });

    if (nextSong) {
      void startSong(nextSong);
      void lookUpOriginalYear(nextSong);
    } else {
      setPlayback("idle");
      void onPause();
    }
  };

  /**
   * Hauptbutton: Abspielen, Pause oder Fortsetzen.
   */
  const handleMainButton = async () => {
    if (!current || isStarting || isBusy) {
      return;
    }

    if (playback !== "started" || !isPlaybackOwner) {
      onPrimePlayback();

      await startSong(current);

      return;
    }

    setIsBusy(true);

    try {
      if (isPlaying) {
        await onPause();
      } else {
        await onResume();
      }
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * Alle Karten neu mischen und von vorn beginnen.
   */
  const handleReshuffle = () => {
    setIsReshuffleOpen(false);
    setPlayback("idle");

    void onPause();

    dispatch(reshuffleDigitalGame(game));
  };

  const backButton = (
    <button
      type="button"
      onClick={onExit}
      className="px-btn px-btn-wood px-btn-small"
    >
      Zurück
    </button>
  );

  /**
   * Ohne Stapel: Hinweis und Weg zur passenden Auswahl.
   */
  if (total === 0) {
    const showVersions = source?.kind !== "playlist";
    const showPlaylists = source?.kind !== "version";

    return (
      <section className="px-panel p-6">
        <h2 className="px-heading text-center text-2xl">{title}</h2>

        <p className="px-slot mt-6 p-4 text-center text-sm text-mist">
          Noch kein Kartenstapel vorhanden. Wähle zuerst aus, womit du spielen
          willst.
        </p>

        <div className="mt-6 flex flex-col gap-4">
          {showVersions && (
            <button
              type="button"
              onClick={onChooseVersions}
              className="px-btn px-btn-mana"
            >
              Hitster-Versionen wählen
            </button>
          )}

          {showPlaylists && onChoosePlaylists && (
            <button
              type="button"
              onClick={onChoosePlaylists}
              className="px-btn px-btn-mana"
            >
              Playlists wählen
            </button>
          )}

          {backButton}
        </div>
      </section>
    );
  }

  const mainLabel = isStarting
    ? "Song startet …"
    : playback === "failed"
      ? "Song abspielen"
      : isRunning
        ? "Pause"
        : "Abspielen";

  const statusLabel = isStarting
    ? "Song startet …"
    : playback === "failed"
      ? "Nicht gestartet"
      : isRunning
        ? "Song läuft"
        : "Pausiert";

  const statusColor =
    playback === "failed" ? "#c43c35" : isRunning ? "#4fae3a" : "#f7c843";

  const cardNumbers = current ? getCardNumbers(source, current) : "";

  const effectiveYear = current ? getEffectiveYear(current) : null;

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading text-center text-2xl break-words">{title}</h2>

      <p className="mt-2 text-center text-sm text-mist">
        {position.toLocaleString("de-DE")} von {total.toLocaleString("de-DE")}{" "}
        gespielt
      </p>

      {/**
       * Ohne Anmeldung oder Player lässt sich keine Karte abspielen.
       * Beides liegt auf der Startseite.
       */}
      {!isPlayerReady && (
        <div className="px-slot mt-6 p-4 text-center text-sm text-mist">
          <p role="status">
            {isAuthenticated
              ? "Der Spotify-Player ist noch nicht bereit."
              : "Melde dich zuerst auf der Startseite bei Spotify an."}
          </p>

          <button
            type="button"
            onClick={onGoHome}
            className="px-btn px-btn-stone px-btn-small mt-4"
          >
            Zur Startseite
          </button>
        </div>
      )}

      {/**
       * Mit gezogener Karte steht der Fehler unter der Karte.
       */}
      {error && !current && (
        <SpotifyErrorNotice error={error} className="mt-5" />
      )}

      {finished && (
        <div className="mt-6 flex flex-col gap-5">
          <div role="status" className="px-success p-4 text-center">
            <p className="font-semibold">Stapel durchgespielt!</p>

            <p className="mt-2 text-sm">
              Alle {plural(total, "Karte", "Karten")} waren dran.
            </p>
          </div>

          <button
            type="button"
            onClick={handleReshuffle}
            className="px-btn px-btn-mana py-5 text-xl"
          >
            Neu mischen
          </button>
        </div>
      )}

      {!finished && !current && (
        <div className="mt-6 flex flex-col gap-5">
          <p className="px-slot p-4 text-center text-sm text-mist">
            {plural(total, "Karte ist", "Karten sind")} gemischt. Beim Ziehen
            startet sofort der Song.
          </p>

          <button
            type="button"
            onClick={handleDraw}
            disabled={!isPlayerReady}
            className="px-btn px-btn-mana py-5 text-xl"
          >
            Karte ziehen
          </button>
        </div>
      )}

      {current && (
        <>
          {/**
           * Verdeckte und aufgedeckte Karte sind gleich groß,
           * damit beim Aufdecken nichts verrutscht.
           */}
          <div
            ref={cardRef}
            aria-live="polite"
            className="mx-auto mt-6 w-full max-w-60 scroll-mt-[calc(env(safe-area-inset-top)+4.5rem)]"
          >
            {revealed && effectiveYear ? (
              <CardBack
                key={round}
                song={current}
                year={effectiveYear.year}
                yearHint={getYearHint(current, effectiveYear)}
                isYearChecked={isYearChecked(
                  current,
                  effectiveYear,
                  originalYears.get(current.spotifyTrackUri),
                )}
              />
            ) : (
              <div className="px-slot flex aspect-square w-full items-center justify-center">
                <p className="px-title text-5xl">????</p>
              </div>
            )}

            <p className="mt-4 min-h-4 text-center text-xs text-mist">
              {revealed && cardNumbers}
            </p>
          </div>

          <div className="mt-2 flex items-center justify-center gap-2 text-mist">
            <span
              className="px-dot"
              style={{ backgroundColor: statusColor }}
              aria-hidden="true"
            />

            <span aria-live="polite">{statusLabel}</span>
          </div>

          {error && <SpotifyErrorNotice error={error} className="mt-5" />}

          <div className="mt-6 flex flex-col gap-5">
            <button
              type="button"
              onClick={() => void handleMainButton()}
              disabled={isStarting || isBusy || !isPlayerReady}
              className={`px-btn ${isRunning ? "px-btn-stone" : "px-btn-grass"}`}
            >
              {mainLabel}
            </button>

            {/**
             * „Aufdecken“ bleibt nach dem Tippen gesperrt stehen, damit
             * ein Doppeltipp nicht gleich die nächste Karte zieht.
             */}
            <button
              type="button"
              onClick={() => dispatch({ type: "REVEAL" })}
              disabled={revealed}
              className="px-btn px-btn-mana py-5 text-xl"
            >
              {revealed ? "Aufgedeckt" : "Aufdecken"}
            </button>

            <button
              type="button"
              onClick={handleDraw}
              disabled={isStarting || !isPlayerReady}
              className={`px-btn ${revealed ? "px-btn-mana" : "px-btn-wood"}`}
            >
              Nächste Karte
            </button>
          </div>
        </>
      )}

      <div className="mt-8 flex flex-col gap-4">
        {current && (
          <>
            <button
              type="button"
              onClick={() => {
                onPrimePlayback();
                void startSong(current);
              }}
              disabled={isStarting || isBusy || !isPlayerReady}
              className="px-btn px-btn-wood px-btn-small"
            >
              Song von vorne
            </button>

            <button
              type="button"
              onClick={() => setIsReshuffleOpen(true)}
              disabled={isStarting}
              className="px-btn px-btn-wood px-btn-small"
            >
              Neu mischen
            </button>
          </>
        )}

        {backButton}
      </div>

      <ConfirmDialog
        open={isReshuffleOpen}
        title="Neu mischen?"
        confirmLabel="Neu mischen"
        onConfirm={handleReshuffle}
        onCancel={() => setIsReshuffleOpen(false)}
      >
        <p>
          Alle {plural(total, "Karte", "Karten")} kommen zurück in den Stapel.
          Schon gespielte Karten können dann wieder drankommen.
        </p>
      </ConfirmDialog>
    </section>
  );
}