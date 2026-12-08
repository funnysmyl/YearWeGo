import type { Song } from "@/types/song";

/**
 * Zwischenspeicher für Playlists im localStorage.
 *
 * Läuft nur im Browser. Alle Zugriffe stehen in try/catch,
 * weil localStorage im privaten Modus gesperrt oder voll
 * sein kann. Fehler führen nie zum Absturz: Lesen liefert
 * dann "nichts gespeichert", Schreiben liefert false.
 */

/**
 * Präfix aller Playlist-Einträge, unabhängig von der Version.
 * Wird von clearAllCache genutzt, damit auch alte Versionen
 * verschwinden.
 */
const PLAYLIST_KEY_BASE = "yearwego:playlist:";

/**
 * Präfix der aktuellen Version. Ändert sich das Format der
 * gespeicherten Daten, wird die Versionsnummer erhöht und
 * alte Einträge werden einfach nicht mehr gelesen.
 */
const PLAYLIST_KEY_PREFIX = `${PLAYLIST_KEY_BASE}v1:`;

/**
 * Präfix der gespeicherten Auswahl, unabhängig von der Version.
 */
const SELECTION_KEY_BASE = "yearwego:selection:";

/**
 * Schlüssel der gespeicherten Auswahl (aktuelle Version).
 */
const SELECTION_KEY = `${SELECTION_KEY_BASE}v1`;

/**
 * Format einer Playlist-ID: 22 Zeichen Base62.
 */
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

/**
 * Format einer Track-URI.
 */
const TRACK_URI_PATTERN = /^spotify:track:[A-Za-z0-9]{22}$/;

/**
 * Höchstens so viele Playlists werden als Auswahl gespeichert.
 */
const MAX_SELECTION = 50;

/**
 * Gespeicherte Playlist.
 */
export type CachedPlaylist = {
  /**
   * Versionskennung der Playlist bei Spotify zum Zeitpunkt
   * des Speicherns.
   */
  snapshotId: string;

  /**
   * Zeitpunkt des Speicherns (Millisekunden seit 1970).
   */
  savedAt: number;

  /**
   * Umgewandelte Songs der Playlist.
   */
  songs: Song[];
};

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Liefert localStorage oder null, wenn er nicht verfügbar ist
 * (Server, privater Modus, vom Browser gesperrt).
 */
function getStorage(): Storage | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }

    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Prüft, ob ein Fehler "Speicher voll" bedeutet.
 * Die Browser nennen ihn unterschiedlich.
 */
function isQuotaExceeded(error: unknown): boolean {
  if (!(error instanceof DOMException)) {
    return false;
  }

  return (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 ||
    error.code === 1014
  );
}

/**
 * Prüft die Pflichtfelder eines gespeicherten Songs.
 */
function isCachedSong(value: unknown): value is Song {
  return (
    isRecord(value) &&
    typeof value.qrCodeId === "string" &&
    typeof value.spotifyTrackUri === "string" &&
    TRACK_URI_PATTERN.test(value.spotifyTrackUri) &&
    typeof value.title === "string" &&
    typeof value.artist === "string" &&
    typeof value.year === "number" &&
    Number.isInteger(value.year)
  );
}

/**
 * Liest und prüft einen gespeicherten Eintrag.
 * null bei fehlendem oder beschädigtem Inhalt.
 */
function parseCachedPlaylist(raw: string | null): CachedPlaylist | null {
  if (raw === null) {
    return null;
  }

  let data: unknown;

  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }

  if (
    !isRecord(data) ||
    typeof data.snapshotId !== "string" ||
    data.snapshotId === "" ||
    typeof data.savedAt !== "number" ||
    !Number.isFinite(data.savedAt) ||
    !Array.isArray(data.songs)
  ) {
    return null;
  }

  return {
    snapshotId: data.snapshotId,
    savedAt: data.savedAt,
    songs: data.songs.filter(isCachedSong),
  };
}

/**
 * Liest das Speicherdatum eines Eintrags, ohne die Songs
 * zu prüfen. Beschädigte Einträge gelten als ältest (0).
 */
function readSavedAt(raw: string | null): number {
  if (raw === null) {
    return 0;
  }

  try {
    const data: unknown = JSON.parse(raw);

    return isRecord(data) &&
      typeof data.savedAt === "number" &&
      Number.isFinite(data.savedAt)
      ? data.savedAt
      : 0;
  } catch {
    return 0;
  }
}

/**
 * Listet alle Schlüssel, die mit einem Präfix beginnen.
 */
function listKeys(storage: Storage, prefix: string): string[] {
  const keys: string[] = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);

    if (key !== null && key.startsWith(prefix)) {
      keys.push(key);
    }
  }

  return keys;
}

/**
 * Liefert die gespeicherten Playlists der aktuellen Version,
 * die älteste zuerst. Der Schlüssel exceptKey wird ausgelassen.
 */
function listPlaylistKeysOldestFirst(
  storage: Storage,
  exceptKey: string,
): string[] {
  return listKeys(storage, PLAYLIST_KEY_PREFIX)
    .filter((key) => key !== exceptKey)
    .map((key) => ({ key, savedAt: readSavedAt(storage.getItem(key)) }))
    .sort((a, b) => a.savedAt - b.savedAt)
    .map((entry) => entry.key);
}

/**
 * Liest eine gespeicherte Playlist.
 *
 * null, wenn nichts gespeichert ist, der Eintrag beschädigt
 * ist oder localStorage nicht verfügbar ist. Beschädigte
 * Einträge werden dabei entfernt.
 */
export function readCachedPlaylist(id: string): CachedPlaylist | null {
  if (!PLAYLIST_ID_PATTERN.test(id)) {
    return null;
  }

  const storage = getStorage();

  if (!storage) {
    return null;
  }

  const key = `${PLAYLIST_KEY_PREFIX}${id}`;

  try {
    const raw = storage.getItem(key);

    const cached = parseCachedPlaylist(raw);

    if (raw !== null && cached === null) {
      storage.removeItem(key);
    }

    return cached;
  } catch {
    return null;
  }
}

/**
 * Speichert eine Playlist.
 *
 * Ist der Speicher voll, werden die ältesten anderen
 * Playlists nacheinander gelöscht, bis es passt. Passt die
 * Playlist auch dann nicht, sind die anderen Einträge
 * trotzdem gelöscht (die Speichergrenze ist vorher nicht
 * bekannt).
 *
 * Liefert true bei Erfolg, sonst false.
 */
export function writeCachedPlaylist(
  id: string,
  snapshotId: string,
  songs: readonly Song[],
): boolean {
  if (!PLAYLIST_ID_PATTERN.test(id) || snapshotId === "") {
    return false;
  }

  const storage = getStorage();

  if (!storage) {
    return false;
  }

  const key = `${PLAYLIST_KEY_PREFIX}${id}`;

  const entry: CachedPlaylist = {
    snapshotId,
    savedAt: Date.now(),
    songs: [...songs],
  };

  let value: string;

  try {
    value = JSON.stringify(entry);
  } catch {
    return false;
  }

  try {
    storage.setItem(key, value);

    return true;
  } catch (error) {
    if (!isQuotaExceeded(error)) {
      return false;
    }
  }

  /**
   * Speicher voll: älteste Einträge löschen und erneut versuchen.
   */
  try {
    const candidates = listPlaylistKeysOldestFirst(storage, key);

    for (const oldKey of candidates) {
      storage.removeItem(oldKey);

      try {
        storage.setItem(key, value);

        return true;
      } catch (error) {
        if (!isQuotaExceeded(error)) {
          return false;
        }
      }
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Liest die gespeicherte Auswahl (Liste von Playlist-IDs).
 * Ungültige oder doppelte IDs werden übersprungen.
 * Leere Liste, wenn nichts gespeichert ist.
 */
export function readSelection(): string[] {
  const storage = getStorage();

  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(SELECTION_KEY);

    if (raw === null) {
      return [];
    }

    const data: unknown = JSON.parse(raw);

    if (!Array.isArray(data)) {
      return [];
    }

    const ids = data.filter(
      (value): value is string =>
        typeof value === "string" && PLAYLIST_ID_PATTERN.test(value),
    );

    return [...new Set(ids)].slice(0, MAX_SELECTION);
  } catch {
    return [];
  }
}

/**
 * Speichert die Auswahl (Liste von Playlist-IDs).
 * Ungültige oder doppelte IDs werden nicht gespeichert.
 *
 * Liefert true bei Erfolg, sonst false.
 */
export function writeSelection(ids: readonly string[]): boolean {
  const storage = getStorage();

  if (!storage) {
    return false;
  }

  const valid = [
    ...new Set(ids.filter((id) => PLAYLIST_ID_PATTERN.test(id))),
  ].slice(0, MAX_SELECTION);

  try {
    storage.setItem(SELECTION_KEY, JSON.stringify(valid));

    return true;
  } catch {
    return false;
  }
}

/**
 * Löscht alle gespeicherten Playlists und die Auswahl,
 * auch Einträge älterer Versionen. Andere Daten im
 * localStorage bleiben unberührt.
 */
export function clearAllCache(): void {
  const storage = getStorage();

  if (!storage) {
    return;
  }

  try {
    const keys = [
      ...listKeys(storage, PLAYLIST_KEY_BASE),
      ...listKeys(storage, SELECTION_KEY_BASE),
    ];

    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Speicher nicht verfügbar: nichts zu löschen.
  }
}
