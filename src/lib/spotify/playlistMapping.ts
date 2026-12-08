import type {
  SpotifyPlaylistItemRaw,
  SpotifyTrackRaw,
} from "@/types/playlist";

import type { AlbumType, Song } from "@/types/song";

/**
 * Gültige Track-URI: "spotify:track:" plus 22 Zeichen
 * Base62-ID. Die ID steht in der ersten Gruppe.
 */
const TRACK_URI_PATTERN = /^spotify:track:([A-Za-z0-9]{22})$/;

/**
 * Jahr am Anfang von release_date ("1987", "1987-06", "1987-06-15").
 */
const RELEASE_YEAR_PATTERN = /^(\d{4})/;

/**
 * Format einer ISRC: 2 Buchstaben Land, 3 Zeichen Code,
 * 7 Ziffern (z. B. "USUM71703861").
 */
const ISRC_PATTERN = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

/**
 * Album-Arten, die übernommen werden.
 */
const ALBUM_TYPES: readonly AlbumType[] = ["album", "single", "compilation"];

/**
 * Ergebnis der Umwandlung mehrerer Playlist-Einträge.
 */
export type PlaylistMappingResult = {
  songs: Song[];
  skipped: number;
};

/**
 * Liefert den Track eines Eintrags oder null, wenn der
 * Eintrag kein Track ist (z. B. Podcast) oder fehlt.
 *
 * Liest zuerst das aktuelle Feld "item", dann den
 * früheren Namen "track".
 */
function getTrack(item: SpotifyPlaylistItemRaw): SpotifyTrackRaw | null {
  const content = item.item ?? item.track ?? null;

  if (
    typeof content !== "object" ||
    content === null ||
    content.type !== "track"
  ) {
    return null;
  }

  return content;
}

/**
 * Liest die Namen der Interpreten. Leere oder fehlende
 * Namen werden übersprungen.
 */
function toArtists(artists: unknown): string[] {
  if (!Array.isArray(artists)) {
    return [];
  }

  const names: string[] = [];

  for (const artist of artists) {
    if (typeof artist !== "object" || artist === null) {
      continue;
    }

    const name = (artist as Record<string, unknown>).name;

    if (typeof name === "string" && name.trim() !== "") {
      names.push(name.trim());
    }
  }

  return names;
}

/**
 * Liest das Jahr aus den ersten 4 Ziffern von release_date.
 *
 * Spotify liefert bei unbekanntem Datum teils "0000".
 * Das gilt wie ein fehlendes Jahr: null.
 */
function toYear(releaseDate: unknown): number | null {
  if (typeof releaseDate !== "string") {
    return null;
  }

  const match = RELEASE_YEAR_PATTERN.exec(releaseDate);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);

  return year > 0 ? year : null;
}

/**
 * Liest die ISRC. Großschreibung und Bindestriche werden
 * angeglichen; passt das Format nicht, gibt es keine ISRC.
 */
function toIsrc(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const isrc = value.trim().toUpperCase().replace(/-/g, "");

  return ISRC_PATTERN.test(isrc) ? isrc : undefined;
}

/**
 * Liest die Album-Art. Unbekannte Werte werden ignoriert.
 */
function toAlbumType(value: unknown): AlbumType | undefined {
  return ALBUM_TYPES.find((type) => type === value);
}

/**
 * Wandelt einen Playlist-Eintrag von Spotify in einen Song um.
 *
 * Übernommen werden nur Einträge vom Typ "track", die keine
 * lokale Datei sind und eine gültige URI haben. Titel,
 * mindestens ein Interpret und ein Jahr müssen vorhanden sein,
 * sonst lässt sich keine Karte bilden.
 *
 * Ungültige Einträge ergeben null.
 */
export function trackToSong(
  item: SpotifyPlaylistItemRaw,
  playlistName: string,
): Song | null {
  if (typeof item !== "object" || item === null || item.is_local === true) {
    return null;
  }

  const track = getTrack(item);

  if (!track || track.is_local === true) {
    return null;
  }

  const uriMatch =
    typeof track.uri === "string" ? TRACK_URI_PATTERN.exec(track.uri) : null;

  if (!uriMatch) {
    return null;
  }

  const trackId = uriMatch[1];

  const title = typeof track.name === "string" ? track.name.trim() : "";

  const artists = toArtists(track.artists);

  const year = toYear(track.album?.release_date);

  if (title === "" || artists.length === 0 || year === null) {
    return null;
  }

  const song: Song = {
    qrCodeId: `pl-${trackId}`,
    spotifyTrackUri: `spotify:track:${trackId}`,
    title,
    artist: artists.join(", "),
    artists,
    year,
    category: playlistName,
  };

  const isrc = toIsrc(track.external_ids?.isrc);

  if (isrc) {
    song.isrc = isrc;
  }

  const albumType = toAlbumType(track.album?.album_type);

  if (albumType) {
    song.albumType = albumType;
  }

  return song;
}

/**
 * Wandelt mehrere Playlist-Einträge um und zählt,
 * wie viele davon ungültig waren.
 */
export function mapPlaylistItems(
  items: readonly SpotifyPlaylistItemRaw[],
  playlistName: string,
): PlaylistMappingResult {
  const songs: Song[] = [];

  let skipped = 0;

  for (const item of items) {
    const song = trackToSong(item, playlistName);

    if (song) {
      songs.push(song);
    } else {
      skipped += 1;
    }
  }

  return { songs, skipped };
}
