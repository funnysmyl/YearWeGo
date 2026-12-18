/**
 * Zugangsstufe eines Geräts.
 *
 * 0 = ohne Spotify
 * 1 = Spotify über die Standard-Client-ID der App
 * 2 = Spotify über eine eigene, auf diesem Gerät hinterlegte Client ID
 */
export type AccessLevel = 0 | 1 | 2;

/**
 * Antwort von GET /api/auth/status.
 *
 * Enthält bewusst keine Tokens und keine Client ID,
 * sondern nur Ja/Nein-Informationen für die Oberfläche.
 *
 * redirectUri ist der Wert aus SPOTIFY_REDIRECT_URI, damit
 * er im Spotify-Dashboard exakt so eingetragen werden kann.
 * null, falls die Umgebungsvariable fehlt.
 *
 * canReadPlaylists ist true, wenn die aktuelle Anmeldung die
 * Rechte playlist-read-private und playlist-read-collaborative
 * erhalten hat. Sonst ist eine erneute Anmeldung nötig.
 */
export type AuthStatusResponse = {
  authenticated: boolean;
  canReadPlaylists: boolean;
  clientSource: "default" | "custom";
  redirectUri: string | null;
};

/**
 * Ansichten der Startseite, erreichbar über das Seitenmenü.
 *
 * versions     = Hitster-Version zum digitalen Spielen auswählen
 * digital      = digitales Spiel (ohne eigenen Menüpunkt, wird aus
 *                "versions" oder "playlists" geöffnet)
 * friendAccess = Client ID eines Freundes eingeben (ohne Assistent)
 */
export type AppView =
  | "home"
  | "setup"
  | "friendAccess"
  | "friends"
  | "versions"
  | "playlists"
  | "yearReview"
  | "digital"
  | "help"
  | "privacy";

  