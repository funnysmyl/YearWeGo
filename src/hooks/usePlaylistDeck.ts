"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  readCachedPlaylist,
  readSelection,
  writeCachedPlaylist,
  writeSelection,
} from "@/lib/game/deckCache";

import {
  fetchPlaylistPage,
  fetchPlaylists,
  onBackOnline,
  parsePlaylistLink,
  toErrorInfo,
  type RefreshTokenFn,
} from "@/lib/spotify/client";

import {
  OTHER_ERROR_MESSAGES,
  createOtherError,
  type SpotifyErrorInfo,
} from "@/lib/spotify/errorMessages";

import type { PlaylistSummary } from "@/types/playlist";

import type { Song } from "@/types/song";

/**
 * Zustand des Hooks.
 *
 * idle            = nichts läuft (Übersicht ggf. geladen, noch kein Stapel)
 * loadingOverview = Playlist-Übersicht wird geladen
 * building        = Kartenstapel wird gebaut
 * ready           = Kartenstapel ist fertig
 * error           = letzter Vorgang ist fehlgeschlagen (siehe error)
 */
export type PlaylistDeckStatus =
  | "idle"
  | "loadingOverview"
  | "building"
  | "ready"
  | "error";

/**
 * Fortschritt beim Bauen des Stapels.
 */
export type PlaylistDeckProgress = {
  /**
   * Bereits verarbeitete Einträge (inklusive übersprungener).
   */
  loaded: number;

  /**
   * Erwartete Einträge aller gewählten Playlists.
   */
  total: number;

  /**
   * Name der Playlist, die gerade geladen wird, sonst null.
   */
  currentName: string | null;

  /**
   * Nummer der Playlist, die gerade geladen wird (ab 1),
   * 0 wenn gerade keine geladen wird.
   */
  currentIndex: number;

  /**
   * Anzahl der Playlists dieses Ladevorgangs.
   */
  playlistCount: number;
};

export type UsePlaylistDeckReturn = {
  playlists: PlaylistSummary[];
  selectedIds: string[];
  deck: Song[];
  progress: PlaylistDeckProgress;
  status: PlaylistDeckStatus;
  error: SpotifyErrorInfo | null;

  /**
   * Anzahl der beim Zusammenführen entfernten Doppelten.
   */
  duplicatesRemoved: number;

  /**
   * Anzahl der Playlists, aus denen der aktuelle Stapel besteht.
   */
  deckPlaylistCount: number;

  /**
   * Lädt die Übersicht der eigenen Playlists.
   */
  loadOverview: () => Promise<void>;

  /**
   * Wählt eine Playlist aus oder ab.
   */
  toggleSelection: (id: string) => void;

  /**
   * Fügt eine Playlist über einen Link zur Auswahl hinzu.
   * Liefert false bei ungültigem Link.
   */
  addByLink: (text: string) => boolean;

  /**
   * Baut den Kartenstapel aus der Auswahl.
   */
  buildDeck: () => Promise<void>;

  /**
   * Bricht das Bauen des Stapels ab.
   */
  cancelBuild: () => void;
};

/**
 * Format einer Playlist-ID: 22 Zeichen Base62.
 */
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

/**
 * Höchstens so viele Playlists können gewählt werden
 * (wie im Zwischenspeicher).
 */
const MAX_SELECTION = 50;

const EMPTY_PROGRESS: PlaylistDeckProgress = {
  loaded: 0,
  total: 0,
  currentName: null,
  currentIndex: 0,
  playlistCount: 0,
};

/**
 * Wird geworfen, wenn das Bauen abgebrochen wurde.
 */
class BuildCancelledError extends Error {
  constructor() {
    super("Abgebrochen.");

    this.name = "BuildCancelledError";
  }
}

/**
 * Entfernt Playlists mit gleicher ID (Spotify liefert
 * gelegentlich dieselbe Playlist doppelt).
 */
function uniquePlaylists(playlists: PlaylistSummary[]): PlaylistSummary[] {
  const seen = new Set<string>();

  return playlists.filter((playlist) => {
    if (seen.has(playlist.id)) {
      return false;
    }

    seen.add(playlist.id);

    return true;
  });
}

/**
 * Entfernt Songs mit gleicher Track-URI. Der erste bleibt.
 */
function uniqueSongs(songs: Song[]): Song[] {
  const seen = new Set<string>();

  return songs.filter((song) => {
    if (seen.has(song.spotifyTrackUri)) {
      return false;
    }

    seen.add(song.spotifyTrackUri);

    return true;
  });
}

/**
 * Playlists laden, auswählen und zu einem Kartenstapel
 * ohne Doppelte zusammenführen.
 *
 * refreshToken kommt aus useSpotifyAuth und wird aufgerufen,
 * wenn der Server "token_expired" meldet.
 */
export function usePlaylistDeck(
  refreshToken: RefreshTokenFn,
): UsePlaylistDeckReturn {
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [deck, setDeck] = useState<Song[]>([]);

  const [progress, setProgress] = useState<PlaylistDeckProgress>(EMPTY_PROGRESS);

  const [status, setStatus] = useState<PlaylistDeckStatus>("idle");

  const [error, setError] = useState<SpotifyErrorInfo | null>(null);

  const [duplicatesRemoved, setDuplicatesRemoved] = useState(0);

  const [deckPlaylistCount, setDeckPlaylistCount] = useState(0);

  /**
   * Aktuelle Werte für Funktionen, die nach await weiterlaufen.
   */
  const selectedIdsRef = useRef<string[]>([]);

  const playlistsRef = useRef<PlaylistSummary[]>([]);

  const deckRef = useRef<Song[]>([]);

  const isBusyRef = useRef(false);

  const isMountedRef = useRef(true);

  /**
   * Steuerung zum Abbrechen des laufenden Aufbaus.
   */
  const buildControllerRef = useRef<AbortController | null>(null);

  /**
   * Beim Start: gespeicherte Auswahl wiederherstellen.
   * Der Zustand wird erst im Callback gesetzt, nicht synchron
   * im Effekt. Beim Verlassen wird ein laufender Aufbau
   * abgebrochen.
   */
  useEffect(() => {
    isMountedRef.current = true;

    void Promise.resolve().then(() => {
      if (!isMountedRef.current || selectedIdsRef.current.length > 0) {
        return;
      }

      const saved = readSelection();

      selectedIdsRef.current = saved;
      setSelectedIds(saved);
    });

    return () => {
      isMountedRef.current = false;
      buildControllerRef.current?.abort();
    };
  }, []);

  /**
   * Übernimmt eine neue Auswahl in Zustand und Zwischenspeicher.
   */
  const applySelection = useCallback((ids: string[]): void => {
    selectedIdsRef.current = ids;
    setSelectedIds(ids);
    writeSelection(ids);
  }, []);

  const loadOverview = useCallback(async (): Promise<void> => {
    if (isBusyRef.current) {
      return;
    }

    isBusyRef.current = true;

    setStatus("loadingOverview");
    setError(null);

    try {
      const result = uniquePlaylists(await fetchPlaylists(refreshToken));

      if (!isMountedRef.current) {
        return;
      }

      playlistsRef.current = result;
      setPlaylists(result);
      setStatus(deckRef.current.length > 0 ? "ready" : "idle");
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }

      setError(toErrorInfo(err, OTHER_ERROR_MESSAGES.playlistsNotLoaded));
      setStatus("error");
    } finally {
      isBusyRef.current = false;
    }
  }, [refreshToken]);

  const isOfflineError = error?.kind === "offline";

  /**
   * Verbindung wieder da: Fehlt die Übersicht noch, wird sie
   * geladen. Sonst verschwindet nur die Meldung.
   */
  useEffect(() => {
    if (!isOfflineError) {
      return;
    }

    return onBackOnline(() => {
      if (playlistsRef.current.length === 0) {
        void loadOverview();

        return;
      }

      setError(null);
      setStatus(deckRef.current.length > 0 ? "ready" : "idle");
    });
  }, [isOfflineError, loadOverview]);

  const toggleSelection = useCallback(
    (id: string): void => {
      if (!PLAYLIST_ID_PATTERN.test(id)) {
        return;
      }

      const current = selectedIdsRef.current;

      if (current.includes(id)) {
        applySelection(current.filter((selectedId) => selectedId !== id));

        return;
      }

      if (current.length >= MAX_SELECTION) {
        setError(
          createOtherError(
            `Es können höchstens ${MAX_SELECTION} Playlists gewählt werden.`,
          ),
        );

        return;
      }

      applySelection([...current, id]);
    },
    [applySelection],
  );

  const addByLink = useCallback(
    (text: string): boolean => {
      const id = parsePlaylistLink(text);

      if (!id) {
        setError(
          createOtherError(
            "Das ist kein gültiger Playlist-Link. Kopiere in Spotify bei der Playlist „Teilen“ → „Link kopieren“.",
          ),
        );

        return false;
      }

      setError(null);

      const current = selectedIdsRef.current;

      if (current.includes(id)) {
        return true;
      }

      if (current.length >= MAX_SELECTION) {
        setError(
          createOtherError(
            `Es können höchstens ${MAX_SELECTION} Playlists gewählt werden.`,
          ),
        );

        return false;
      }

      applySelection([...current, id]);

      return true;
    },
    [applySelection],
  );

  const cancelBuild = useCallback((): void => {
    buildControllerRef.current?.abort();
  }, []);

  const buildDeck = useCallback(async (): Promise<void> => {
    if (isBusyRef.current) {
      return;
    }

    const ids = [...selectedIdsRef.current];

    if (ids.length === 0) {
      setError(createOtherError("Bitte wähle mindestens eine Playlist aus."));

      return;
    }

    isBusyRef.current = true;

    const controller = new AbortController();

    buildControllerRef.current = controller;

    /**
     * Wirft, wenn abgebrochen wurde oder die Komponente
     * nicht mehr angezeigt wird.
     */
    const ensureActive = (): void => {
      if (controller.signal.aborted || !isMountedRef.current) {
        throw new BuildCancelledError();
      }
    };

    /**
     * Erwartete Einträge je Playlist: zuerst aus der
     * Übersicht, nach der ersten Seite der echte Wert.
     */
    const totals = new Map<string, number>(
      ids.map((id) => [
        id,
        playlistsRef.current.find((playlist) => playlist.id === id)
          ?.trackCount ?? 0,
      ]),
    );

    const sumTotals = (): number =>
      [...totals.values()].reduce((sum, value) => sum + value, 0);

    let loaded = 0;

    let currentName: string | null = null;

    let currentIndex = 0;

    /**
     * Fortschritt mit den aktuellen Werten melden.
     */
    const reportProgress = (): void => {
      setProgress({
        loaded,
        total: sumTotals(),
        currentName,
        currentIndex,
        playlistCount: ids.length,
      });
    };

    setStatus("building");
    setError(null);
    reportProgress();

    const collected: Song[] = [];

    try {
      for (const [index, id] of ids.entries()) {
        currentIndex = index + 1;

        currentName =
          playlistsRef.current.find((playlist) => playlist.id === id)?.name ||
          "Playlist";

        reportProgress();

        /**
         * Erste Seite: liefert die aktuelle snapshot_id.
         */
        const first = await fetchPlaylistPage(id, 0, refreshToken);

        ensureActive();

        currentName = first.name || currentName;

        totals.set(id, first.total);

        const cached = readCachedPlaylist(id);

        /**
         * Unverändert: Songs aus dem Zwischenspeicher nehmen.
         */
        if (cached && cached.snapshotId === first.snapshotId) {
          collected.push(...cached.songs);

          loaded += first.total;

          reportProgress();

          continue;
        }

        /**
         * Neu oder geändert: alle Seiten nacheinander laden.
         */
        const songs: Song[] = [...first.items];

        let isConsistent = true;

        loaded += first.items.length + first.skipped;

        reportProgress();

        let nextOffset = first.nextOffset;

        while (nextOffset !== null) {
          const page = await fetchPlaylistPage(id, nextOffset, refreshToken);

          ensureActive();

          /**
           * Hat sich die Playlist während des Ladens geändert,
           * wird das Ergebnis nicht zwischengespeichert.
           */
          if (page.snapshotId !== first.snapshotId) {
            isConsistent = false;
          }

          songs.push(...page.items);

          loaded += page.items.length + page.skipped;

          reportProgress();

          nextOffset = page.nextOffset;
        }

        if (isConsistent) {
          writeCachedPlaylist(id, first.snapshotId, songs);
        }

        collected.push(...songs);
      }

      ensureActive();

      const merged = uniqueSongs(collected);

      deckRef.current = merged;

      setDeck(merged);
      setDuplicatesRemoved(collected.length - merged.length);
      setDeckPlaylistCount(ids.length);
      setProgress({
        loaded: sumTotals(),
        total: sumTotals(),
        currentName: null,
        currentIndex: 0,
        playlistCount: ids.length,
      });
      setStatus("ready");
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }

      if (err instanceof BuildCancelledError) {
        setProgress(EMPTY_PROGRESS);
        setStatus(deckRef.current.length > 0 ? "ready" : "idle");

        return;
      }

      setError({
        ...toErrorInfo(err, OTHER_ERROR_MESSAGES.deckNotBuilt),
        subject: currentName,
      });
      setProgress(EMPTY_PROGRESS);
      setStatus("error");
    } finally {
      if (buildControllerRef.current === controller) {
        buildControllerRef.current = null;
      }

      isBusyRef.current = false;
    }
  }, [refreshToken]);

  return {
    playlists,
    selectedIds,
    deck,
    progress,
    status,
    error,
    duplicatesRemoved,
    deckPlaylistCount,
    loadOverview,
    toggleSelection,
    addByLink,
    buildDeck,
    cancelBuild,
  };
}
