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
 * Vorkommen eines Songs in einer Hitster-Version.
 *
 * Beispiel: { version: "RT", no: 7 } ist die gedruckte Karte RT-7.
 */
export type Edition = {
  /**
   * Kürzel der Hitster-Version, z. B. "RT".
   */
  version: string;

  /**
   * Kartennummer innerhalb der Version, ab 1.
   */
  no: number;
};

/**
 * Eine Hitster-Version (ein Blatt der Excel), wie sie in
 * src/data/versions.json steht.
 */
export type HitsterVersion = {
  /**
   * Kürzel aus zwei Buchstaben, z. B. "RT".
   */
  code: string;

  /**
   * Name des Blatts in Hitster.xlsx.
   */
  sheet: string;

  /**
   * Anzeigename in der App.
   */
  name: string;

  /**
   * Kartenmuster der Songseite, z. B. "bubbles".
   */
  style: string;

  /**
   * Beschreibung, kann leer sein.
   */
  description: string;

  /**
   * Ob die Version in der App angeboten wird.
   */
  active: boolean;

  /**
   * Anzahl der Karten dieser Version.
   */
  cardCount: number;
};

/**
 * Repräsentiert einen Song innerhalb der App.
 *
 * Die spotifyTrackUri identifiziert den Spotify-Track.
 * Songs aus Hitster-Versionen stehen einmal pro Track in
 * songs.json; in editions steht, unter welcher Nummer sie in
 * welcher Version gedruckt sind.
 *
 * Titel, Interpret und Erscheinungsjahr werden erst nach
 * der Auflösung einer Karte angezeigt.
 */
export type Song = {
  /**
   * Kennung eines Songs aus einer Playlist: "pl-<Spotify-Track-ID>".
   *
   * Songs aus Hitster-Versionen haben keine qrCodeId, ihre
   * Kartennummern stehen in editions (z. B. RT-7).
   */
  qrCodeId?: string;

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
   * Einzelne Interpreten.
   * artist enthält dieselben Namen, mit ", " verbunden.
   */
  artists?: string[];

  /**
   * Hitster-Versionen und Kartennummern dieses Songs
   * (nur Songs aus songs.json).
   */
  editions?: Edition[];

  /**
   * Schlagwörter aus der Spalte "Tags" der Excel, z. B. "80er".
   */
  tags?: string[];

  /**
   * Bei Songs aus Playlists der Name der Playlist.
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

