/**
 * Spotify-URI eines Tracks.
 *
 * Format: spotify:track:<Spotify-Track-ID>
 */
export type SpotifyTrackUri = `spotify:track:${string}`;

/**
 * Art des Albums, auf dem ein Song bei Spotify erschienen ist.
 *
 * Hilft später bei der Jahresprüfung: Auf Compilations
 * steht oft das Jahr der Neuauflage statt des Originals.
 */
export type AlbumType = "album" | "single" | "compilation";

/**
 * Repräsentiert einen Song innerhalb der App.
 *
 * Die qrCodeId identifiziert die physische Spielkarte.
 * Die spotifyTrackUri identifiziert den zugehörigen Spotify-Track.
 *
 * Titel, Interpret und Erscheinungsjahr werden erst nach
 * der Auflösung einer Karte angezeigt.
 */
export type Song = {
  /**
   * Eindeutige ID der physischen Spielkarte.
   *
   * Diese ID wird im QR-Code gespeichert.
   *
   * Beispiel: "001"
   *
   * Songs aus Playlists haben keine gedruckte Karte.
   * Dort lautet die ID "pl-<Spotify-Track-ID>".
   */
  qrCodeId: string;

  /**
   * Spotify-URI des Songs.
   */
  spotifyTrackUri: SpotifyTrackUri;

  /**
   * Titel des Songs.
   *
   * Wird erst nach der Auflösung angezeigt.
   */
  title: string;

  /**
   * Interpret des Songs.
   *
   * Wird erst nach der Auflösung angezeigt.
   */
  artist: string;

  /**
   * Erscheinungsjahr des Songs.
   *
   * Wird erst nach der Auflösung angezeigt.
   */
  year: number;

  /**
   * Einzelne Interpreten, falls bekannt (Songs aus Playlists).
   * artist enthält dieselben Namen, mit ", " verbunden.
   */
  artists?: string[];

  /**
   * Kategorie des Songs, bei Songs aus Playlists
   * der Name der Playlist.
   */
  category?: string;

  /**
   * ISRC des Songs (internationale Aufnahme-Kennung),
   * falls Spotify sie liefert.
   */
  isrc?: string;

  /**
   * Art des Albums, falls Spotify sie liefert.
   */
  albumType?: AlbumType;
};

/**
 * Repräsentiert die vollständige lokale Songdatenbank.
 */
export type SongDatabase = Song[];

