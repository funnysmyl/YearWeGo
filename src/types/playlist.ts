import type { Song } from "@/types/song";

/**
 * Kurzinfo zu einer Playlist für die Auswahlliste.
 */
export type PlaylistSummary = {
  /**
   * Spotify-ID der Playlist.
   */
  id: string;

  /**
   * Name der Playlist.
   */
  name: string;

  /**
   * Adresse des Vorschaubilds, null ohne Bild.
   */
  imageUrl: string | null;

  /**
   * Anzahl der Einträge laut Spotify
   * (inklusive Podcasts und lokaler Dateien).
   */
  trackCount: number;

  /**
   * true, wenn die Playlist der angemeldeten Person gehört
   * oder gemeinsam bearbeitet wird. Nur dann liefert Spotify
   * im Development Mode ihre Songs.
   */
  ownedOrCollaborative: boolean;
};

/**
 * Eine Seite umgewandelter Songs aus einer Playlist.
 */
export type PlaylistPage = {
  /**
   * Gültige, umgewandelte Songs dieser Seite.
   */
  items: Song[];

  /**
   * Offset der nächsten Seite, null auf der letzten Seite.
   */
  nextOffset: number | null;

  /**
   * Gesamtzahl der Einträge der Playlist laut Spotify.
   */
  total: number;

  /**
   * Versionskennung der Playlist (snapshot_id) für den
   * Zwischenspeicher.
   */
  snapshotId: string;

  /**
   * Name der Playlist (auch category der Songs).
   */
  name: string;

  /**
   * Anzahl der Einträge dieser Seite, die nicht übernommen
   * wurden (Podcasts, lokale Dateien, ungültige Daten).
   */
  skipped: number;
};

/*
 * Spotify-Rohtypen
 *
 * Nur die Felder, die YearWeGo nutzt. Die Daten kommen von
 * außen und werden bei der Umwandlung zusätzlich geprüft.
 */

/**
 * Bild einer Playlist.
 */
export type SpotifyImageRaw = {
  url: string;
};

/**
 * Spotify-Konto, z. B. Besitzer einer Playlist.
 */
export type SpotifyUserRaw = {
  id: string;
};

/**
 * Interpret eines Tracks.
 */
export type SpotifyArtistRaw = {
  name: string;
};

/**
 * Album eines Tracks.
 *
 * release_date hat je nach Genauigkeit die Form
 * "1987", "1987-06" oder "1987-06-15".
 */
export type SpotifyAlbumRaw = {
  album_type?: string | null;
  release_date?: string | null;
};

/**
 * Track in einer Playlist.
 */
export type SpotifyTrackRaw = {
  type: "track";
  uri: string;
  name: string;
  is_local?: boolean;
  artists?: SpotifyArtistRaw[] | null;
  album?: SpotifyAlbumRaw | null;
  external_ids?: {
    isrc?: string | null;
  } | null;
};

/**
 * Podcast-Folge in einer Playlist. Wird nicht übernommen.
 */
export type SpotifyEpisodeRaw = {
  type: "episode";
};

/**
 * Eintrag aus GET /playlists/{id}/items.
 *
 * Seit Februar 2026 steht der Inhalt im Feld "item".
 * "track" ist der frühere Name und wird nur noch als
 * Rückfall gelesen.
 */
export type SpotifyPlaylistItemRaw = {
  is_local?: boolean;
  item?: SpotifyTrackRaw | SpotifyEpisodeRaw | null;
  track?: SpotifyTrackRaw | SpotifyEpisodeRaw | null;
};

/**
 * Seite aus GET /playlists/{id}/items.
 */
export type SpotifyPlaylistItemsPageRaw = {
  items: SpotifyPlaylistItemRaw[];
  offset: number;
  limit: number;
  total: number;
  next: string | null;
};

/**
 * Playlist aus GET /me/playlists oder GET /playlists/{id}.
 *
 * Die Anzahl der Einträge steht seit Februar 2026 in
 * "items.total", früher in "tracks.total".
 */
export type SpotifyPlaylistRaw = {
  id: string;
  name: string;
  images?: SpotifyImageRaw[] | null;
  owner: SpotifyUserRaw;
  collaborative: boolean;
  snapshot_id: string;
  items?: {
    total: number;
  } | null;
  tracks?: {
    total: number;
  } | null;
};

/**
 * Seite aus GET /me/playlists.
 */
export type SpotifyPlaylistListPageRaw = {
  items: (SpotifyPlaylistRaw | null)[];
  offset: number;
  limit: number;
  total: number;
  next: string | null;
};
