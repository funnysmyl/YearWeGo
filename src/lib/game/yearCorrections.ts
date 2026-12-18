import type { Song, SpotifyTrackUri } from "@/types/song";

/**
 * Jahreskorrekturen für Playlist-Songs im localStorage.
 *
 * Läuft nur im Browser. Alle Zugriffe stehen wie in deckCache.ts
 * in try/catch, weil localStorage im privaten Modus gesperrt oder
 * voll sein kann. Fehler führen nie zum Absturz: Lesen liefert
 * dann "keine Korrektur", Schreiben liefert false.
 *
 * Die Korrekturen gelten nur auf diesem Gerät. Bei Songs aus
 * Hitster-Versionen gilt immer das Jahr aus der Excel.
 */

/**
 * Schlüssel der gespeicherten Korrekturen. Ändert sich das Format
 * der gespeicherten Daten, wird die Versionsnummer erhöht.
 */
const STORAGE_KEY = "yearwego:years:v1";

/**
 * Format einer Track-URI.
 */
const TRACK_URI_PATTERN = /^spotify:track:[A-Za-z0-9]{22}$/;

/**
 * Frühestes erlaubtes Jahr.
 */
export const MIN_CORRECTION_YEAR = 1900;

/**
 * Woher eine Korrektur stammt.
 *
 * manual      = von Hand eingetragen
 * musicbrainz = automatisch bei MusicBrainz gefunden
 */
export type CorrectionSource = "manual" | "musicbrainz";

/**
 * Gespeicherte Korrektur eines Songs.
 */
export type YearCorrection = {
  year: number;

  source: CorrectionSource;

  /**
   * Zeitpunkt des Speicherns (Millisekunden seit 1970).
   */
  savedAt: number;
};

/**
 * Jahr, mit dem gespielt wird, und seine Herkunft.
 *
 * excel   = Hitster-Version, Jahr aus der Excel
 * spotify = Playlist-Song ohne Korrektur
 */
export type EffectiveYear = {
  year: number;
  source: CorrectionSource | "excel" | "spotify";
};

type CorrectionMap = ReadonlyMap<string, YearCorrection>;

const NO_CORRECTIONS: CorrectionMap = new Map();

/**
 * Zuletzt gelesener Inhalt samt Ergebnis. So wird bei langen
 * Songlisten nicht für jeden Song erneut alles ausgewertet.
 */
let lastRead: { raw: string; corrections: CorrectionMap } | null = null;

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Prüft ein Jahr: ganze Zahl von 1900 bis zum aktuellen Jahr.
 */
function isValidYear(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_CORRECTION_YEAR &&
    value <= new Date().getFullYear()
  );
}

/**
 * Prüft eine gespeicherte Korrektur.
 */
function isCorrection(value: unknown): value is YearCorrection {
  return (
    isRecord(value) &&
    isValidYear(value.year) &&
    (value.source === "manual" || value.source === "musicbrainz") &&
    typeof value.savedAt === "number" &&
    Number.isFinite(value.savedAt)
  );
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
 * Wertet den gespeicherten Inhalt aus. Ungültige Einträge
 * werden übersprungen, beschädigter Inhalt gilt als leer.
 */
function parseCorrections(raw: string): CorrectionMap {
  try {
    const data: unknown = JSON.parse(raw);

    if (!isRecord(data)) {
      return NO_CORRECTIONS;
    }

    return new Map(
      Object.entries(data).filter(
        (entry): entry is [string, YearCorrection] =>
          TRACK_URI_PATTERN.test(entry[0]) && isCorrection(entry[1]),
      ),
    );
  } catch {
    return NO_CORRECTIONS;
  }
}

/**
 * Liest alle Korrekturen. Wirft, wenn der Zugriff auf den
 * Speicher scheitert, damit beim Schreiben nichts verloren geht.
 */
function loadCorrections(storage: Storage): CorrectionMap {
  const raw = storage.getItem(STORAGE_KEY);

  if (raw === null) {
    return NO_CORRECTIONS;
  }

  if (lastRead?.raw !== raw) {
    lastRead = { raw, corrections: parseCorrections(raw) };
  }

  return lastRead.corrections;
}

/**
 * Speichert alle Korrekturen. Wirft bei vollem Speicher.
 */
function saveCorrections(storage: Storage, corrections: CorrectionMap): void {
  if (corrections.size === 0) {
    storage.removeItem(STORAGE_KEY);

    return;
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(corrections)));
}

/**
 * Liest die Korrektur eines Songs, null wenn keine vorhanden ist.
 */
function readCorrection(uri: SpotifyTrackUri): YearCorrection | null {
  const storage = getStorage();

  if (!storage) {
    return null;
  }

  try {
    return loadCorrections(storage).get(uri) ?? null;
  } catch {
    return null;
  }
}

/**
 * Liefert das Jahr, mit dem ein Song gespielt wird.
 *
 * Hitster-Versionen: immer das Jahr aus der Excel, Korrekturen
 * werden ignoriert. Playlist-Songs: von Hand eingetragenes Jahr
 * vor MusicBrainz vor dem Jahr von Spotify.
 *
 * Pro Song gibt es höchstens eine Korrektur. Der Vorrang ergibt
 * sich daraus, dass ein Jahr von MusicBrainz nie eine Korrektur
 * von Hand überschreiben darf.
 */
export function getEffectiveYear(song: Song): EffectiveYear {
  if (song.editions && song.editions.length > 0) {
    return { year: song.year, source: "excel" };
  }

  const correction = readCorrection(song.spotifyTrackUri);

  if (correction) {
    return { year: correction.year, source: correction.source };
  }

  return { year: song.year, source: "spotify" };
}

/**
 * Speichert ein von Hand eingetragenes Jahr. Eine vorhandene
 * Korrektur des Songs wird ersetzt.
 *
 * Liefert false bei ungültiger URI, bei einem Jahr außerhalb von
 * 1900 bis zum aktuellen Jahr oder wenn nicht gespeichert
 * werden konnte.
 */
export function setManualYear(uri: SpotifyTrackUri, year: number): boolean {
  if (!TRACK_URI_PATTERN.test(uri) || !isValidYear(year)) {
    return false;
  }

  const storage = getStorage();

  if (!storage) {
    return false;
  }

  try {
    const corrections = new Map(loadCorrections(storage));

    corrections.set(uri, { year, source: "manual", savedAt: Date.now() });

    saveCorrections(storage, corrections);

    return true;
  } catch {
    return false;
  }
}

/**
 * Speichert ein bei MusicBrainz gefundenes Jahr, wenn es früher
 * ist als das Jahr von Spotify.
 *
 * Eine vorhandene Korrektur bleibt immer bestehen. Geprüft wird
 * das erst hier beim Speichern, weil während der Abfrage ein Jahr
 * von Hand eingetragen worden sein kann.
 *
 * Liefert true, wenn das Jahr gespeichert wurde.
 */
export function setMusicBrainzYear(song: Song, year: number): boolean {
  const uri = song.spotifyTrackUri;

  if (
    (song.editions && song.editions.length > 0) ||
    !TRACK_URI_PATTERN.test(uri) ||
    !isValidYear(year) ||
    year >= song.year
  ) {
    return false;
  }

  const storage = getStorage();

  if (!storage) {
    return false;
  }

  try {
    const corrections = new Map(loadCorrections(storage));

    if (corrections.has(uri)) {
      return false;
    }

    corrections.set(uri, { year, source: "musicbrainz", savedAt: Date.now() });

    saveCorrections(storage, corrections);

    return true;
  } catch {
    return false;
  }
}

/**
 * Entfernt die Korrektur eines Songs. Danach gilt wieder
 * das Jahr von Spotify.
 *
 * Liefert true, wenn danach keine Korrektur mehr gespeichert ist.
 */
export function removeCorrection(uri: SpotifyTrackUri): boolean {
  const storage = getStorage();

  if (!storage) {
    return false;
  }

  try {
    const corrections = new Map(loadCorrections(storage));

    if (corrections.delete(uri)) {
      saveCorrections(storage, corrections);
    }

    return true;
  } catch {
    return false;
  }
}
