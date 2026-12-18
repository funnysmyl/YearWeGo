import songsData from "@/data/songs.json";

import versionsData from "@/data/versions.json";

import type {
  HitsterVersion,
  Song,
  SongDatabase,
  SpotifyTrackUri,
} from "@/types/song";

/**
 * Lokale Songliste aus src/data/songs.json.
 */
const SONGS: SongDatabase = songsData as SongDatabase;

/**
 * Hitster-Versionen aus src/data/versions.json.
 */
const VERSIONS: HitsterVersion[] = versionsData as HitsterVersion[];

/**
 * Kartennummer mit Kürzel, z. B. "RT-7". Groß- und
 * Kleinschreibung sind egal, führende Nullen auch ("rt-007").
 */
const CARD_ID_PATTERN = /^([A-Za-z]{2})-(\d{1,6})$/;

/**
 * Einheitliche Schreibweise einer Kartennummer, z. B. "RT-7".
 */
function toCardKey(version: string, no: number): string {
  return `${version.toUpperCase()}-${no}`;
}

/**
 * Nachschlagetabellen für schnellen Zugriff.
 */
const songsByCardId = new Map<string, Song>();

const songsByVersion = new Map<string, Song[]>();

for (const song of SONGS) {
  for (const edition of song.editions ?? []) {
    songsByCardId.set(toCardKey(edition.version, edition.no), song);

    const code = edition.version.toUpperCase();
    const list = songsByVersion.get(code) ?? [];

    list.push(song);
    songsByVersion.set(code, list);
  }
}

/**
 * Songs jeder Version nach Kartennummer sortieren.
 */
for (const [code, list] of songsByVersion) {
  const noOf = (song: Song): number =>
    song.editions?.find((edition) => edition.version.toUpperCase() === code)
      ?.no ?? 0;

  list.sort((a, b) => noOf(a) - noOf(b));
}

const songsByTrackUri = new Map<SpotifyTrackUri, Song>(
  SONGS.map((song) => [song.spotifyTrackUri, song]),
);

/**
 * Sucht einen Song anhand der Kartennummer mit Kürzel, z. B. "RT-7".
 *
 * Alte Nummern ohne Kürzel ("7", "1001") werden nicht mehr
 * erkannt. Gedruckte Karten enthalten ohnehin den Spotify-Link.
 */
export function findSongByCardId(cardId: string): Song | null {
  const match = CARD_ID_PATTERN.exec(cardId.trim());

  if (!match) {
    return null;
  }

  return songsByCardId.get(toCardKey(match[1], Number(match[2]))) ?? null;
}

/**
 * Sucht einen Song anhand der Spotify-URI.
 *
 * Wird genutzt, wenn ein QR-Code direkt einen Spotify-Link enthält.
 */
export function findSongByTrackUri(trackUri: SpotifyTrackUri): Song | null {
  return songsByTrackUri.get(trackUri) ?? null;
}

/**
 * Alle aktiven Hitster-Versionen in der Reihenfolge der Excel.
 */
export function getVersions(): HitsterVersion[] {
  return VERSIONS.filter((version) => version.active);
}

/**
 * Alle Songs einer Hitster-Version, nach Kartennummer sortiert.
 * Leere Liste bei unbekanntem Kürzel.
 */
export function getSongsByVersion(code: string): Song[] {
  return [...(songsByVersion.get(code.trim().toUpperCase()) ?? [])];
}

/**
 * Vergleichsschlüssel aus Interpret und Titel, ohne
 * Rücksicht auf Groß- und Kleinschreibung.
 */
function toNameKey(song: Song): string {
  return `${song.artist}|${song.title}`.toLowerCase();
}

/**
 * Songs mehrerer Hitster-Versionen ohne Doppelungen.
 */
export type VersionDeck = {
  songs: Song[];

  /**
   * Anzahl der Karten, die als Doppelung entfallen sind.
   */
  duplicatesRemoved: number;
};

/**
 * Fasst die Songs mehrerer Hitster-Versionen zusammen.
 *
 * Als Doppelung gilt derselbe Spotify-Track oder derselbe
 * Interpret und Titel mit anderem Track (z. B. Remaster).
 * Es bleibt jeweils der zuerst gefundene Song.
 */
export function getSongsByVersions(codes: readonly string[]): VersionDeck {
  const seenUris = new Set<SpotifyTrackUri>();
  const seenNames = new Set<string>();

  const songs: Song[] = [];
  let duplicatesRemoved = 0;

  for (const song of codes.flatMap(getSongsByVersion)) {
    const nameKey = toNameKey(song);

    if (seenUris.has(song.spotifyTrackUri) || seenNames.has(nameKey)) {
      duplicatesRemoved += 1;
      continue;
    }

    seenUris.add(song.spotifyTrackUri);
    seenNames.add(nameKey);
    songs.push(song);
  }

  return { songs, duplicatesRemoved };
}

/**
 * Anzahl der Songs in der Liste.
 */
export function getSongCount(): number {
  return SONGS.length;
}

