import type { Song } from "@/types/song";

/**
 * Prüfregeln für verdächtige Erscheinungsjahre.
 *
 * Übertragen aus scripts/excel_to_songs.py und ergänzt um Regeln
 * für Playlists. Spotify liefert das Jahr des Albums. Bei
 * Neuauflagen, Compilations und Live-Alben weicht es oft vom
 * Original-Erscheinungsjahr ab.
 *
 * Nur für Songs aus Playlists. Bei Hitster-Versionen gilt immer
 * das Jahr aus der Excel.
 */

/**
 * Kennung einer Regel.
 *
 * implausible_year = Jahr vor 1900, in der Zukunft oder ungültig
 * recent_year      = aktuelles Jahr oder Vorjahr
 * title_addition   = Titel mit Zusatz wie "Remaster" oder "Live"
 * compilation      = Song stammt von einer Compilation
 */
export type YearCheckCode =
  | "implausible_year"
  | "recent_year"
  | "title_addition"
  | "compilation";

/**
 * Hinweis auf ein möglicherweise falsches Jahr.
 */
export type YearHint = {
  code: YearCheckCode;

  /**
   * Deutscher Text für die Anzeige.
   */
  message: string;
};

/**
 * Ältere Jahre gelten wie im Excel-Skript als unplausibel.
 */
const MIN_YEAR = 1900;

/**
 * Titelzusätze, die auf eine spätere Fassung hindeuten.
 *
 * Gesucht werden ganze Wörter, damit z. B. "Stayin' Alive" nicht
 * als "Live" zählt. Auch Formen wie "Remastered" oder "Remix"
 * werden erkannt.
 */
const TITLE_ADDITION_PATTERN =
  /\b(?:remaster(?:ed)?|live|version|edit|\w*mix|mono|stereo|anniversary)\b/i;

/**
 * Prüft das Erscheinungsjahr eines Playlist-Songs.
 *
 * Liefert alle zutreffenden Hinweise, eine leere Liste bedeutet
 * unauffällig. Songs aus Hitster-Versionen (mit editions) werden
 * nicht geprüft und sind immer unauffällig.
 */
export function checkYear(song: Song): YearHint[] {
  if (song.editions && song.editions.length > 0) {
    return [];
  }

  const hints: YearHint[] = [];

  const currentYear = new Date().getFullYear();

  if (
    !Number.isInteger(song.year) ||
    song.year < MIN_YEAR ||
    song.year > currentYear
  ) {
    hints.push({
      code: "implausible_year",
      message: `Das Jahr ${song.year} ist unplausibel.`,
    });
  } else if (song.year >= currentYear - 1) {
    hints.push({
      code: "recent_year",
      message: `Das Jahr ${song.year} ist sehr aktuell. Wirklich ein neuer Song oder eine Neuauflage?`,
    });
  }

  const addition = TITLE_ADDITION_PATTERN.exec(song.title)?.[0];

  if (addition) {
    hints.push({
      code: "title_addition",
      message: `Der Titel enthält „${addition}“. Das Jahr kann von einer späteren Fassung stammen.`,
    });
  }

  if (song.albumType === "compilation") {
    hints.push({
      code: "compilation",
      message:
        "Der Song stammt von einer Compilation. Das Original ist oft älter.",
    });
  }

  return hints;
}
