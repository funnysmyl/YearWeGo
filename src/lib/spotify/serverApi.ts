import { NextRequest, NextResponse } from "next/server";

import {
  ERROR_MESSAGES,
  OTHER_ERROR_MESSAGES,
  getForbiddenKind,
  getRateLimitMessage,
} from "@/lib/spotify/errorMessages";

/**
 * Basisadresse der Spotify Web API. Andere Ziele sind nicht erlaubt.
 */
const SPOTIFY_API_ORIGIN = "https://api.spotify.com";

const SPOTIFY_API_PATH_PREFIX = "/v1";

/**
 * Zeitlimit für eine Anfrage an Spotify.
 */
const REQUEST_TIMEOUT_MS = 8000;

/**
 * Ein Access Token gilt hier als abgelaufen, wenn er in weniger
 * als 60 Sekunden abläuft. Derselbe Wert wie in /api/auth/token,
 * damit der Browser nach "token_expired" dort wirklich einen
 * neuen Token bekommt.
 */
const TOKEN_REFRESH_MARGIN_MS = 60_000;

/**
 * Erlaubter Pfad unterhalb von /v1: nur Segmente aus Buchstaben,
 * Ziffern, "_" und "-", z. B. "/me/playlists".
 * Kein "..", keine Query, keine fremden Hosts.
 */
const PATH_PATTERN = /^(?:\/[A-Za-z0-9_-]+)+$/;

/**
 * Retry-After von Spotify: Wartezeit in Sekunden.
 */
const RETRY_AFTER_PATTERN = /^\d{1,6}$/;

/**
 * Query-Parameter für eine Anfrage an Spotify.
 */
export type SpotifyQueryParams = Record<string, string | number>;

/**
 * Fehlercodes, die an den Browser gehen.
 *
 * token_expired  = Access Token fehlt oder ist abgelaufen. Der Browser
 *                  ruft /api/auth/token auf und versucht es einmal erneut.
 * rate_limited   = Spotify meldet zu viele Anfragen (429).
 * premium_required = Spotify Premium fehlt (403).
 * user_not_registered = Konto fehlt im „User Management“ (403).
 * forbidden      = Spotify verweigert den Zugriff aus anderem Grund (403).
 * spotify_timeout = Spotify hat nicht rechtzeitig geantwortet.
 * spotify_error  = sonstiger Fehler von Spotify oder keine Verbindung.
 */
export type SpotifyApiErrorCode =
  | "token_expired"
  | "rate_limited"
  | "premium_required"
  | "user_not_registered"
  | "forbidden"
  | "spotify_timeout"
  | "spotify_error";

/**
 * Fehlgeschlagene Anfrage an Spotify.
 */
export type SpotifyGetFailure = {
  ok: false;
  status: number;
  code: SpotifyApiErrorCode;
  error: string;

  /**
   * Wartezeit in Sekunden bei "rate_limited", sonst null.
   */
  retryAfter: string | null;
};

/**
 * Ergebnis von spotifyGet. data ist ungeprüft und muss vom
 * Aufrufer auf das erwartete Format geprüft werden.
 */
export type SpotifyGetResult = { ok: true; data: unknown } | SpotifyGetFailure;

/**
 * JSON-Antwort, die niemals zwischengespeichert wird.
 */
export function jsonNoStore(
  body: Record<string, unknown>,
  status = 200,
): NextResponse {
  const response = NextResponse.json(body, { status });

  response.headers.set("Cache-Control", "no-store");

  return response;
}

/**
 * Baut aus einem Fehlschlag die Antwort an den Browser.
 * Bei "rate_limited" wird Retry-After durchgereicht.
 */
export function spotifyErrorResponse(failure: SpotifyGetFailure): NextResponse {
  const body: Record<string, unknown> = {
    code: failure.code,
    error: failure.error,
  };

  if (failure.retryAfter !== null) {
    body.retryAfter = Number(failure.retryAfter);
  }

  const response = jsonNoStore(body, failure.status);

  if (failure.retryAfter !== null) {
    response.headers.set("Retry-After", failure.retryAfter);
  }

  return response;
}

/**
 * Erstellt einen Fehlschlag.
 */
function failure(
  status: number,
  code: SpotifyApiErrorCode,
  error: string,
  retryAfter: string | null = null,
): SpotifyGetFailure {
  return { ok: false, status, code, error, retryAfter };
}

/**
 * Baut die Adresse der Anfrage und stellt sicher, dass sie
 * unter https://api.spotify.com/v1/ liegt.
 *
 * Wirft bei einem ungültigen Pfad. Das ist ein Programmfehler,
 * Pfade kommen nie direkt aus dem Browser.
 */
function buildSpotifyUrl(path: string, params: SpotifyQueryParams): URL {
  if (!PATH_PATTERN.test(path)) {
    throw new Error("Ungültiger Spotify-API-Pfad.");
  }

  const url = new URL(`${SPOTIFY_API_ORIGIN}${SPOTIFY_API_PATH_PREFIX}${path}`);

  if (
    url.origin !== SPOTIFY_API_ORIGIN ||
    !url.pathname.startsWith(`${SPOTIFY_API_PATH_PREFIX}/`)
  ) {
    throw new Error("Ungültiger Spotify-API-Pfad.");
  }

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  return url;
}

/**
 * Liest den Access Token aus dem HttpOnly-Cookie.
 * null, wenn er fehlt oder (fast) abgelaufen ist.
 */
function readAccessToken(request: NextRequest): string | null {
  const accessToken = request.cookies.get("spotify_access_token")?.value;

  const expiresAt = Number(
    request.cookies.get("spotify_token_expires_at")?.value ?? 0,
  );

  if (!accessToken || !(expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS)) {
    return null;
  }

  return accessToken;
}

/**
 * Fragt die Spotify Web API mit dem Access Token aus dem
 * Cookie ab (GET).
 *
 * path ist der Pfad unterhalb von /v1, z. B. "/me/playlists".
 * Der Token verlässt den Server nie. Geloggt werden nur
 * Statuscodes, nie Inhalte oder Tokens.
 */
export async function spotifyGet(
  request: NextRequest,
  path: string,
  params: SpotifyQueryParams = {},
): Promise<SpotifyGetResult> {
  const url = buildSpotifyUrl(path, params);

  const accessToken = readAccessToken(request);

  if (!accessToken) {
    return failure(
      401,
      "token_expired",
      ERROR_MESSAGES.login_required,
    );
  }

  let response: Response;

  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      console.error("Spotify API: Zeitlimit überschritten.");

      return failure(
        504,
        "spotify_timeout",
        OTHER_ERROR_MESSAGES.spotifyTimeout,
      );
    }

    console.error("Spotify API: nicht erreichbar.");

    return failure(
      502,
      "spotify_error",
      OTHER_ERROR_MESSAGES.spotifyUnavailable,
    );
  }

  /**
   * Spotify lehnt den Token ab (z. B. widerrufen):
   * wie ein abgelaufener Token behandeln.
   */
  if (response.status === 401) {
    return failure(
      401,
      "token_expired",
      ERROR_MESSAGES.login_required,
    );
  }

  if (response.status === 429) {
    const retryAfterHeader = response.headers.get("Retry-After")?.trim() ?? "";

    const retryAfter = RETRY_AFTER_PATTERN.test(retryAfterHeader)
      ? retryAfterHeader
      : null;

    console.error("Spotify API: zu viele Anfragen (HTTP 429).");

    return failure(
      429,
      "rate_limited",
      getRateLimitMessage(retryAfter === null ? null : Number(retryAfter)),
      retryAfter,
    );
  }

  /**
   * Zugriff verweigert: Der Grund steht nur im Text der Antwort.
   * Der Text wird ausgewertet, aber weder geloggt noch weitergegeben.
   */
  if (response.status === 403) {
    const detail = await response.text().catch(() => "");

    const code = getForbiddenKind(detail) ?? "forbidden";

    console.error("Spotify API: Zugriff verweigert (HTTP 403):", code);

    return failure(403, code, ERROR_MESSAGES[code]);
  }

  if (!response.ok) {
    console.error("Spotify API Fehler:", response.status);

    return failure(
      502,
      "spotify_error",
      OTHER_ERROR_MESSAGES.spotifyRejected,
    );
  }

  try {
    const data: unknown = await response.json();

    return { ok: true, data };
  } catch {
    console.error("Spotify API: Antwort ist kein gültiges JSON.");

    return failure(
      502,
      "spotify_error",
      OTHER_ERROR_MESSAGES.spotifyFormat,
    );
  }
}
