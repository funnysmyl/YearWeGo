import { createHash, randomBytes, randomInt } from "crypto";

import type { NextRequest } from "next/server";

/**
 * Spotify OAuth-Konfiguration.
 *
 * Sämtliche Zugangsdaten bleiben serverseitig.
 * trim() entfernt versehentlich mitkopierte Leerzeichen
 * aus den Umgebungsvariablen (z. B. im Vercel-Dashboard).
 */
export const SPOTIFY_CONFIG = {
  clientId: process.env.SPOTIFY_CLIENT_ID?.trim(),
  clientSecret: process.env.SPOTIFY_CLIENT_SECRET?.trim(),
  redirectUri: process.env.SPOTIFY_REDIRECT_URI?.trim(),

  authorizeUrl: "https://accounts.spotify.com/authorize",
  tokenUrl: "https://accounts.spotify.com/api/token",

  /**
   * Nur die nötigen Rechte:
   * streaming, user-read-email, user-read-private
   *   verlangt das Web Playback SDK.
   * user-modify-playback-state
   *   Song auf dem Player starten (PUT /me/player/play).
   * playlist-read-private, playlist-read-collaborative
   *   eigene und gemeinsame Playlists lesen (Phase 3).
   *
   * Keine Schreibrechte auf Playlists. Den Wiedergabezustand
   * liefert das SDK selbst, dafür ist kein Recht nötig.
   */
  scopes: [
    "streaming",
    "user-read-email",
    "user-read-private",
    "user-modify-playback-state",
    "playlist-read-private",
    "playlist-read-collaborative",
  ],
};

/**
 * Name des HttpOnly-Cookies mit dem von Spotify gemeldeten
 * scope (leerzeichengetrennte Liste der erteilten Rechte).
 */
export const SCOPE_COOKIE = "spotify_scope";

/**
 * Rechte, die zum Lesen eigener und gemeinsamer Playlists
 * nötig sind (Phase 3).
 */
export const PLAYLIST_SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
] as const;

/**
 * Name des HttpOnly-Cookies mit der eigenen Client ID
 * einer Person (Zugangsstufe 2).
 */
export const CLIENT_ID_COOKIE = "yearwego_client_id";

/**
 * Name des HttpOnly-Cookies mit dem PKCE Code Verifier.
 * Wird nur während der Anmeldung gebraucht (Pfad /api/auth).
 */
export const PKCE_VERIFIER_COOKIE = "spotify_pkce_verifier";

/**
 * Format einer Spotify Client ID:
 * genau 32 Zeichen, nur Ziffern und Kleinbuchstaben a-f.
 */
const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Erlaubte Zeichen für den PKCE Code Verifier (RFC 7636).
 */
const CODE_VERIFIER_CHARSET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";

/**
 * Länge des erzeugten Code Verifiers.
 * Erlaubt sind 43 bis 128 Zeichen.
 */
const CODE_VERIFIER_LENGTH = 64;

/**
 * Format eines gültigen Code Verifiers.
 */
const CODE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

/**
 * Art der Anmeldung bei Spotify.
 *
 * secret = App von YearWeGo mit Client Secret (Server)
 * pkce   = eigene App der Person, ohne Secret über PKCE
 */
export type SpotifyAuthMode = "secret" | "pkce";

/**
 * Client ID und Anmeldeart für eine Anfrage.
 */
export type SpotifyClientConfig = {
  clientId: string;
  mode: SpotifyAuthMode;
};

/**
 * Optionen für die Anmelde-URL.
 */
export type SpotifyAuthorizationOptions = {
  /**
   * Abweichende Client ID, z. B. die eigene App einer Person.
   * Ohne Angabe wird SPOTIFY_CLIENT_ID verwendet.
   */
  clientId?: string;

  /**
   * PKCE Code Challenge. Ist sie gesetzt, werden
   * code_challenge_method=S256 und code_challenge angehängt.
   */
  codeChallenge?: string;
};

/**
 * Fehler für eine unvollständige Spotify-Konfiguration.
 *
 * Enthält die Namen der fehlenden Umgebungsvariablen,
 * niemals deren Werte.
 */
export class SpotifyConfigError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(
      `Spotify-Konfiguration unvollständig. Fehlende Umgebungsvariablen: ${missing.join(", ")}`,
    );

    this.name = "SpotifyConfigError";
    this.missing = missing;
  }
}

/**
 * Gibt die Namen aller fehlenden Umgebungsvariablen zurück.
 *
 * Eine leere Liste bedeutet: Konfiguration vollständig.
 */
export function getMissingSpotifyConfig(): string[] {
  const missing: string[] = [];

  if (!SPOTIFY_CONFIG.clientId) {
    missing.push("SPOTIFY_CLIENT_ID");
  }

  if (!SPOTIFY_CONFIG.clientSecret) {
    missing.push("SPOTIFY_CLIENT_SECRET");
  }

  if (!SPOTIFY_CONFIG.redirectUri) {
    missing.push("SPOTIFY_REDIRECT_URI");
  }

  return missing;
}

/**
 * Prüft, ob die erforderlichen Umgebungsvariablen vorhanden sind.
 *
 * Wirft einen SpotifyConfigError, falls etwas fehlt.
 */
export function validateSpotifyConfig(): void {
  const missing = getMissingSpotifyConfig();

  if (missing.length > 0) {
    throw new SpotifyConfigError(missing);
  }
}

/**
 * Prüft, ob ein Wert das Format einer Spotify Client ID hat.
 */
export function isValidClientId(value: unknown): value is string {
  return typeof value === "string" && CLIENT_ID_PATTERN.test(value);
}

/**
 * Prüft, ob ein scope-Wert alle Playlist-Rechte enthält.
 *
 * Fehlt der Wert (z. B. Anmeldung vor Phase 3), gilt false.
 */
export function hasPlaylistScopes(scope: string | null | undefined): boolean {
  if (!scope) {
    return false;
  }

  const granted = new Set(scope.split(/\s+/).filter(Boolean));

  return PLAYLIST_SCOPES.every((name) => granted.has(name));
}

/**
 * Ermittelt Client ID und Anmeldeart für eine Anfrage.
 *
 * Gültige eigene Client ID im Cookie -> "pkce" mit dieser ID.
 * Sonst -> "secret" mit SPOTIFY_CLIENT_ID aus der Umgebung.
 *
 * Wirft einen SpotifyConfigError, wenn im Modus "secret"
 * die Umgebungsvariablen unvollständig sind.
 */
export function getClientConfig(request: NextRequest): SpotifyClientConfig {
  const customClientId = request.cookies.get(CLIENT_ID_COOKIE)?.value;

  if (isValidClientId(customClientId)) {
    return {
      clientId: customClientId,
      mode: "pkce",
    };
  }

  validateSpotifyConfig();

  return {
    clientId: SPOTIFY_CONFIG.clientId!,
    mode: "secret",
  };
}

/**
 * Erstellt einen kryptografisch sicheren Zufallswert.
 *
 * Wird für den OAuth-State verwendet.
 */
export function generateState(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Erstellt einen PKCE Code Verifier.
 *
 * 64 Zeichen aus dem erlaubten Zeichensatz, jedes Zeichen
 * gleichverteilt und kryptografisch zufällig gewählt.
 */
export function generateCodeVerifier(): string {
  let verifier = "";

  for (let i = 0; i < CODE_VERIFIER_LENGTH; i += 1) {
    verifier += CODE_VERIFIER_CHARSET[randomInt(CODE_VERIFIER_CHARSET.length)];
  }

  return verifier;
}

/**
 * Erstellt die PKCE Code Challenge zu einem Code Verifier.
 *
 * SHA-256 des Verifiers, Base64url-kodiert ohne "=".
 * Wirft einen Fehler, wenn der Verifier ungültig ist.
 */
export function createCodeChallenge(verifier: string): string {
  if (!CODE_VERIFIER_PATTERN.test(verifier)) {
    throw new Error("Ungültiger PKCE Code Verifier.");
  }

  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Erstellt den Authorization-Header für Spotify.
 */
export function getSpotifyAuthorizationHeader(): string {
  validateSpotifyConfig();

  const credentials = Buffer.from(
    `${SPOTIFY_CONFIG.clientId}:${SPOTIFY_CONFIG.clientSecret}`,
  ).toString("base64");

  return `Basic ${credentials}`;
}

/**
 * Erstellt eine URL für die Spotify-Anmeldung.
 *
 * Ohne Optionen: App von YearWeGo, wie bisher. Alle drei
 * Umgebungsvariablen müssen gesetzt sein.
 *
 * Mit clientId: Anmeldung über diese Client ID. Dafür wird
 * nur SPOTIFY_REDIRECT_URI gebraucht.
 *
 * Mit codeChallenge: PKCE-Anmeldung (S256).
 *
 * Die Redirect URI ist immer SPOTIFY_REDIRECT_URI.
 *
 * show_dialog=true: Spotify zeigt immer die Bestätigungsseite
 * mit dem angemeldeten Konto, auch wenn der Zugriff schon
 * einmal erlaubt wurde. Ohne diesen Wert meldet Spotify still
 * das Konto an, das im Browser gerade bei Spotify angemeldet
 * ist, z. B. das einer anderen Person auf einem geteilten Gerät.
 */
export function createSpotifyAuthorizationUrl(
  state: string,
  options: SpotifyAuthorizationOptions = {},
): string {
  const { clientId, codeChallenge } = options;

  if (clientId === undefined) {
    validateSpotifyConfig();
  } else {
    if (!isValidClientId(clientId)) {
      throw new Error("Ungültige Spotify Client ID.");
    }

    if (!SPOTIFY_CONFIG.redirectUri) {
      throw new SpotifyConfigError(["SPOTIFY_REDIRECT_URI"]);
    }
  }

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId ?? SPOTIFY_CONFIG.clientId!,
    redirect_uri: SPOTIFY_CONFIG.redirectUri!,
    scope: SPOTIFY_CONFIG.scopes.join(" "),
    state,
    show_dialog: "true",
  });

  if (codeChallenge !== undefined) {
    params.set("code_challenge_method", "S256");
    params.set("code_challenge", codeChallenge);
  }

  return `${SPOTIFY_CONFIG.authorizeUrl}?${params.toString()}`;
}