/**
 * Alle Texte und Arten von Spotify-Fehlern an einer Stelle.
 *
 * Wird im Browser und in den API-Routen verwendet und enthält
 * deshalb weder React noch Browser-Funktionen.
 */

/**
 * Art eines Fehlers. Danach richtet sich die Anzeige, siehe
 * SpotifyErrorNotice.tsx.
 *
 * login_required      = Sitzung abgelaufen (401), mit Button
 * premium_required    = Spotify Premium fehlt (403)
 * user_not_registered = Konto fehlt im „User Management“ (403)
 * playlist_not_owned  = fremde Playlist (403)
 * forbidden           = sonstige Ablehnung (403)
 * rate_limited        = zu viele Anfragen (429), mit Countdown
 * offline             = keine Verbindung
 * other               = alles Übrige, der Text steht in message
 */
export type SpotifyErrorKind =
  | "login_required"
  | "premium_required"
  | "user_not_registered"
  | "playlist_not_owned"
  | "forbidden"
  | "rate_limited"
  | "offline"
  | "other";

/**
 * Arten mit festem Text.
 */
type FixedErrorKind = Exclude<SpotifyErrorKind, "rate_limited" | "other">;

/**
 * Ein Fehler, wie ihn die Oberfläche anzeigt.
 */
export type SpotifyErrorInfo = {
  kind: SpotifyErrorKind;

  /**
   * Fertige deutsche Meldung.
   */
  message: string;

  /**
   * Worauf sich der Fehler bezieht, z. B. der Name einer
   * Playlist. Steht vor der Meldung, sonst null.
   */
  subject: string | null;

  /**
   * Nur bei "rate_limited": Zeitpunkt (Millisekunden), ab dem
   * es wieder geht. null, wenn Spotify keinen genannt hat.
   */
  retryAt: number | null;
};

/**
 * Meldungen der Fehlerarten mit festem Text.
 */
export const ERROR_MESSAGES: Record<FixedErrorKind, string> = {
  login_required: "Bitte melde dich neu an.",
  premium_required:
    "Spotify Premium fehlt. Dein Spotify-Konto braucht Premium. Läuft die Anmeldung über eine eigene Spotify-App, braucht auch deren Besitzer Premium.",
  user_not_registered:
    "Dein Spotify-Konto ist für diese App nicht freigeschaltet. Es muss im Spotify-Dashboard unter „User Management“ eingetragen werden.",
  playlist_not_owned:
    "Diese Playlist gehört nicht dir. Spotify gibt die Songs nur bei eigenen oder gemeinsam bearbeiteten Playlists heraus. Tipp: Kopiere die Songs in der Spotify-App in eine eigene Playlist.",
  forbidden: "Spotify hat den Zugriff verweigert.",
  offline: "Keine Verbindung. Prüfe deine Internetverbindung.",
};

/**
 * Meldungen für alle übrigen Fehler (Art "other").
 */
export const OTHER_ERROR_MESSAGES = {
  serverUnavailable:
    "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
  serverFormat: "Der Server hat eine unerwartete Antwort geschickt.",
  noToken: "Kein gültiger Spotify-Token erhalten.",

  spotifyUnavailable:
    "Spotify ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
  spotifyTimeout:
    "Spotify antwortet gerade nicht. Bitte versuche es gleich noch einmal.",
  spotifyRejected:
    "Spotify hat die Anfrage abgelehnt. Bitte versuche es gleich noch einmal.",
  spotifyFormat: "Spotify hat eine unerwartete Antwort geschickt.",
  spotifyProblems:
    "Spotify hat gerade technische Probleme. Bitte gleich noch einmal versuchen.",

  playerNotReady: "Der Spotify-Player ist noch nicht bereit.",
  playerLoadFailed:
    "Der Spotify-Player konnte nicht geladen werden. Bitte versuche es gleich noch einmal.",
  playerConnectFailed: "Verbindung zum Spotify-Player fehlgeschlagen.",
  playerUnsupported:
    "Der Spotify-Player konnte in diesem Browser nicht gestartet werden.",
  playerNotFound: "Spotify findet den Player nicht. Lade die Seite neu.",
  playerUnknown: "Unbekannter Fehler im Spotify-Player.",
  autoplayBlocked:
    "Der Browser hat den automatischen Start blockiert. Tippe auf „Abspielen“.",

  songNotLoaded:
    "Spotify konnte den Song nicht laden. Prüfe den Link auf dieser Karte.",
  songNotAllowed: "Spotify erlaubt die Wiedergabe dieses Songs gerade nicht.",
  songNotPlayed: "Der Song konnte nicht abgespielt werden.",
  songNotStarted: "Der Song konnte nicht gestartet werden.",
  resumeFailed: "Die Wiedergabe konnte nicht fortgesetzt werden.",
  commandBlocked:
    "Spotify hat den Befehl blockiert. Lade die Seite neu und versuche es erneut.",

  invalidPlaylistId: "Ungültige Playlist-ID.",
  invalidPlaylistOffset: "Ungültige Position in der Playlist.",
  playlistsNotLoaded: "Die Playlists konnten nicht geladen werden.",
  deckNotBuilt: "Der Kartenstapel konnte nicht gebaut werden.",
  shortLinkFailed: "Der Spotify-Kurzlink konnte nicht geöffnet werden.",

  logoutFailed: "Abmeldung fehlgeschlagen.",
  authUnknown: "Unbekannter Authentifizierungsfehler.",
} as const;

/**
 * Meldungen für Fehlercodes, die von /api/auth/login und
 * /api/auth/callback per ?authError=... übergeben werden.
 */
const AUTH_ERROR_MESSAGES: Partial<Record<string, string>> = {
  access_denied: "Die Spotify-Anmeldung wurde abgebrochen.",
  state_mismatch:
    "Die Anmeldung konnte nicht bestätigt werden. Bitte versuche es erneut.",
  invalid_callback:
    "Spotify hat eine unvollständige Antwort geschickt. Bitte versuche es erneut.",
  token_exchange_failed:
    "Spotify hat die Anmeldung abgelehnt. Prüfe die Redirect-URI im Spotify-Dashboard und ob dein Konto unter „User Management“ freigeschaltet ist.",
  config_missing:
    "Die Server-Konfiguration ist unvollständig. Prüfe die Umgebungsvariablen.",
  server_error: "Bei der Anmeldung ist ein Serverfehler aufgetreten.",

  /**
   * Fehler bei eigenen Spotify-Apps (Zugangsstufe 2).
   */
  custom_redirect_uri:
    "Die Redirect URI passt nicht zu deiner Spotify-App. Trage sie im Spotify-Dashboard unter „Settings“ exakt so ein, wie sie im Assistenten in Schritt 3 steht, und tippe auf „Save“.",
  custom_invalid_client:
    "Spotify kennt diese Client ID nicht. Prüfe, ob du sie vollständig kopiert hast und ob deine App im Spotify-Dashboard noch existiert.",
  custom_user_not_allowed:
    "Spotify verweigert den Zugriff auf deine App (Fehler 403). Dein Spotify-Konto muss in der App unter „User Management“ eingetragen sein, und der Besitzer der App braucht Spotify Premium.",
};

/**
 * Weitere Fehlercodes des OAuth-Standards (RFC 6749), die
 * /api/auth/callback von Spotify übernimmt. Sie werden mit
 * ihrem Code angezeigt, weil es keinen eigenen Text gibt.
 */
const OAUTH_ERROR_CODES: ReadonlySet<string> = new Set([
  "invalid_request",
  "invalid_scope",
  "temporarily_unavailable",
  "unauthorized_client",
  "unsupported_response_type",
]);

/**
 * Lesbare Meldung zu einem Fehlercode aus der Anmeldung.
 *
 * Der Code steht in der Adresse (?authError=...) und kann von
 * jedem gesetzt werden. Unbekannte Codes werden deshalb nie
 * angezeigt, sondern ergeben eine allgemeine Meldung.
 */
export function getAuthErrorMessage(code: string): string {
  const message = AUTH_ERROR_MESSAGES[code];

  if (message) {
    return message;
  }

  if (OAUTH_ERROR_CODES.has(code)) {
    return `Spotify-Anmeldung fehlgeschlagen (${code}).`;
  }

  return OTHER_ERROR_MESSAGES.authUnknown;
}

/**
 * Ab dieser Wartezeit wird in Minuten statt Sekunden gezählt.
 */
const MINUTES_FROM_SECONDS = 120;

/**
 * Meldung bei zu vielen Anfragen.
 *
 * null = Wartezeit unbekannt, 0 = Wartezeit ist vorbei.
 */
export function getRateLimitMessage(seconds: number | null): string {
  if (seconds === null) {
    return "Spotify bremst gerade. Bitte warte kurz und versuche es dann erneut.";
  }

  if (seconds <= 0) {
    return "Die Wartezeit ist vorbei. Du kannst es jetzt erneut versuchen.";
  }

  if (seconds > MINUTES_FROM_SECONDS) {
    return `Spotify bremst gerade. Bitte in ${Math.ceil(seconds / 60)} Minuten erneut versuchen.`;
  }

  return `Spotify bremst gerade. Bitte in ${seconds} ${
    seconds === 1 ? "Sekunde" : "Sekunden"
  } erneut versuchen.`;
}

/**
 * Erkennt an der Originalmeldung von Spotify, warum ein
 * Zugriff verweigert wurde. null, wenn kein Grund erkennbar ist.
 */
export function getForbiddenKind(
  detail: string,
): "user_not_registered" | "premium_required" | null {
  if (/not be registered|not registered|user management/i.test(detail)) {
    return "user_not_registered";
  }

  return /premium/i.test(detail) ? "premium_required" : null;
}

/**
 * Fehler mit festem Text.
 */
export function createError(kind: FixedErrorKind): SpotifyErrorInfo {
  return { kind, message: ERROR_MESSAGES[kind], subject: null, retryAt: null };
}

/**
 * Fehler mit eigenem Text.
 */
export function createOtherError(message: string): SpotifyErrorInfo {
  return { kind: "other", message, subject: null, retryAt: null };
}

/**
 * Fehler bei zu vielen Anfragen, mit Wartezeit in Sekunden.
 */
export function createRateLimitError(
  retryAfter: number | null,
): SpotifyErrorInfo {
  return {
    kind: "rate_limited",
    message: getRateLimitMessage(retryAfter),
    subject: null,
    retryAt: retryAfter === null ? null : Date.now() + retryAfter * 1000,
  };
}

/**
 * Hängt die Originalmeldung von Spotify an, falls vorhanden.
 */
export function withDetail(message: string, detail: string): string {
  return detail ? `${message} (Spotify: ${detail})` : message;
}