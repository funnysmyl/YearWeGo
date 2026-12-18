import { NextRequest, NextResponse } from "next/server";

import {
  checkRateLimit,
  rateLimitResponse,
  type RateLimitErrorResponse,
} from "@/lib/server/rateLimit";

import {
  CLIENT_ID_COOKIE,
  SCOPE_COOKIE,
  SPOTIFY_CONFIG,
  isValidClientId,
} from "@/lib/spotify/auth";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Gültigkeit des Client-ID-Cookies: 1 Jahr.
 */
const CLIENT_ID_MAX_AGE = 365 * 24 * 60 * 60;

/**
 * Maximale Größe des JSON-Bodys in Bytes.
 */
const MAX_BODY_BYTES = 1024;

/**
 * Spotify-Cookies, die /api/auth/callback setzt.
 * Sie gehören immer zu genau einer Spotify-App und
 * einem Konto. Dazu zählt auch die Liste der erteilten
 * Rechte (scope), damit nach einer fehlgeschlagenen
 * Anmeldung keine veralteten Rechte liegen bleiben.
 */
const SPOTIFY_TOKEN_COOKIES = [
  "spotify_access_token",
  "spotify_refresh_token",
  "spotify_token_expires_at",
  SCOPE_COOKIE,
] as const;

/**
 * Erfolgsantwort.
 */
type ClientIdSuccessResponse = {
  ok: true;
};

/**
 * Fehlerantwort.
 */
type ClientIdErrorResponse = {
  code:
    | "forbidden_origin"
    | "unsupported_media_type"
    | "payload_too_large"
    | "invalid_json"
    | "invalid_client_id";
  error: string;
};

type ClientIdResponse =
  | ClientIdSuccessResponse
  | ClientIdErrorResponse
  | RateLimitErrorResponse;

/**
 * Optionen für das Client-ID-Cookie.
 */
function clientIdCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/**
 * Optionen zum Löschen eines Cookies.
 *
 * Pfad, sameSite und secure müssen den Optionen beim Setzen
 * entsprechen (path "/"), sonst löscht der Browser es nicht.
 */
function expiredCookieOptions() {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

/**
 * JSON-Antwort, die niemals zwischengespeichert wird.
 */
function jsonNoStore(
  body: ClientIdResponse,
  status = 200,
): NextResponse<ClientIdResponse> {
  const response = NextResponse.json<ClientIdResponse>(body, { status });

  response.headers.set("Cache-Control", "no-store");

  return response;
}

/**
 * Fehlerantwort mit Code und deutscher Meldung.
 */
function errorResponse(
  code: ClientIdErrorResponse["code"],
  error: string,
  status: number,
): NextResponse<ClientIdResponse> {
  return jsonNoStore({ code, error }, status);
}

/**
 * Löscht alle Spotify-Token-Cookies in der Antwort.
 */
function clearSpotifyTokenCookies(response: NextResponse): void {
  for (const name of SPOTIFY_TOKEN_COOKIES) {
    response.cookies.set(name, "", expiredCookieOptions());
  }
}

/**
 * Prüft, ob die Anfrage von der eigenen Seite kommt.
 *
 * Der Host aus dem Origin-Header muss zum Host der Anfrage,
 * zum weitergeleiteten Host (z. B. Tunnel) oder zum Host der
 * Redirect-URI passen. request.nextUrl ist dafür ungeeignet,
 * weil dort im Dev-Modus "localhost" statt 127.0.0.1 steht.
 * Ohne Origin-Header wird die Anfrage abgelehnt.
 */
function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  let originUrl: URL;

  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "https:" && originUrl.protocol !== "http:") {
    return false;
  }

  const allowedHosts = new Set<string>();

  const host = request.headers.get("host");

  if (host) {
    allowedHosts.add(host.toLowerCase());
  }

  const forwardedHost = request.headers.get("x-forwarded-host");

  if (forwardedHost) {
    allowedHosts.add(forwardedHost.split(",")[0].trim().toLowerCase());
  }

  if (SPOTIFY_CONFIG.redirectUri) {
    try {
      allowedHosts.add(new URL(SPOTIFY_CONFIG.redirectUri).host.toLowerCase());
    } catch {
      // Ungültige Redirect-URI: wird hier nicht berücksichtigt.
    }
  }

  return allowedHosts.has(originUrl.host.toLowerCase());
}

/**
 * Einheitliche Antwort bei fremder Herkunft.
 */
function forbiddenOrigin(): NextResponse<ClientIdResponse> {
  return errorResponse(
    "forbidden_origin",
    "Diese Anfrage ist nur von der YearWeGo-Seite aus erlaubt.",
    403,
  );
}

/**
 * Hinterlegt die Client ID der eigenen Spotify-App.
 *
 * POST /api/auth/client-id
 * Body: { "clientId": "<32 Zeichen 0-9a-f>" }
 *
 * Die bisherigen Spotify-Cookies (Tokens und scope) werden
 * gelöscht, weil sie zur vorherigen App gehören.
 */
export async function POST(
  request: NextRequest,
): Promise<NextResponse<ClientIdResponse>> {
  const retryAfter = checkRateLimit(request, "client-id");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  if (!isSameOriginRequest(request)) {
    return forbiddenOrigin();
  }

  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().startsWith("application/json")) {
    return errorResponse(
      "unsupported_media_type",
      "Bitte die Client ID als JSON senden.",
      415,
    );
  }

  let rawBody: string;

  try {
    rawBody = await request.text();
  } catch {
    return errorResponse(
      "invalid_json",
      "Die Anfrage konnte nicht gelesen werden.",
      400,
    );
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return errorResponse(
      "payload_too_large",
      "Die Anfrage ist zu groß.",
      413,
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(rawBody);
  } catch {
    return errorResponse(
      "invalid_json",
      "Die Anfrage enthält kein gültiges JSON.",
      400,
    );
  }

  const clientId =
    typeof data === "object" && data !== null
      ? (data as Record<string, unknown>).clientId
      : undefined;

  if (!isValidClientId(clientId)) {
    return errorResponse(
      "invalid_client_id",
      "Ungültige Client ID. Sie besteht aus genau 32 Zeichen (0–9 und a–f) und steht im Spotify-Dashboard der App.",
      400,
    );
  }

  const response = jsonNoStore({ ok: true });

  response.cookies.set(
    CLIENT_ID_COOKIE,
    clientId,
    clientIdCookieOptions(CLIENT_ID_MAX_AGE),
  );

  clearSpotifyTokenCookies(response);

  return response;
}

/**
 * Setzt den Zugang zurück: eigene Client ID und alle
 * Spotify-Cookies (Tokens und scope) werden gelöscht.
 *
 * DELETE /api/auth/client-id
 */
export async function DELETE(
  request: NextRequest,
): Promise<NextResponse<ClientIdResponse>> {
  const retryAfter = checkRateLimit(request, "client-id");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  if (!isSameOriginRequest(request)) {
    return forbiddenOrigin();
  }

  const response = jsonNoStore({ ok: true });

  response.cookies.set(CLIENT_ID_COOKIE, "", expiredCookieOptions());

  clearSpotifyTokenCookies(response);

  return response;
}
