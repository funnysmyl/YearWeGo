import { NextRequest, NextResponse } from "next/server";

import {
  PKCE_VERIFIER_COOKIE,
  SPOTIFY_CONFIG,
  SpotifyConfigError,
  createCodeChallenge,
  createSpotifyAuthorizationUrl,
  generateCodeVerifier,
  generateState,
  getClientConfig,
  type SpotifyClientConfig,
} from "@/lib/spotify/auth";

/**
 * Lebensdauer der temporären Anmelde-Cookies (State und
 * PKCE Verifier): 10 Minuten.
 */
const TEMP_COOKIE_MAX_AGE = 600;

/**
 * Optionen für die temporären Anmelde-Cookies.
 *
 * Pfad /api/auth: Die Cookies werden nur an die
 * Auth-Routen geschickt, nicht an die restliche App.
 */
function tempCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: TEMP_COOKIE_MAX_AGE,
  };
}

/**
 * Leitet mit einem Fehlercode zurück zur Startseite.
 * Die Startseite übersetzt den Code in eine lesbare Meldung.
 */
function redirectWithAuthError(
  request: NextRequest,
  code: string,
): NextResponse {
  return NextResponse.redirect(
    new URL(`/?authError=${encodeURIComponent(code)}`, request.url),
  );
}

/**
 * Meldet fehlende Umgebungsvariablen im Log (nur Namen)
 * und leitet mit "config_missing" zurück.
 */
function configMissing(request: NextRequest, missing: string[]): NextResponse {
  console.error(
    "Spotify Login nicht möglich. Fehlende Umgebungsvariablen:",
    missing.join(", "),
  );

  return redirectWithAuthError(request, "config_missing");
}

/**
 * Startet die Spotify-Authentifizierung.
 *
 * GET /api/auth/login
 *
 * mode "secret": App von YearWeGo, wie bisher.
 * mode "pkce":   eigene App der Person (Client ID aus dem
 *                Cookie), Anmeldung mit PKCE ohne Secret.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  let clientConfig: SpotifyClientConfig;

  /**
   * Im Modus "secret" prüft getClientConfig alle drei
   * Umgebungsvariablen und wirft, falls etwas fehlt.
   */
  try {
    clientConfig = getClientConfig(request);
  } catch (error) {
    if (error instanceof SpotifyConfigError) {
      return configMissing(request, error.missing);
    }

    console.error("Spotify Login Fehler:", error);

    return redirectWithAuthError(request, "server_error");
  }

  /**
   * Im Modus "pkce" wird nur die Redirect URI gebraucht.
   */
  if (clientConfig.mode === "pkce" && !SPOTIFY_CONFIG.redirectUri) {
    return configMissing(request, ["SPOTIFY_REDIRECT_URI"]);
  }

  try {
    const state = generateState();

    let authorizationUrl: string;
    let codeVerifier: string | null = null;

    if (clientConfig.mode === "pkce") {
      codeVerifier = generateCodeVerifier();

      authorizationUrl = createSpotifyAuthorizationUrl(state, {
        clientId: clientConfig.clientId,
        codeChallenge: createCodeChallenge(codeVerifier),
      });
    } else {
      authorizationUrl = createSpotifyAuthorizationUrl(state);
    }

    const response = NextResponse.redirect(authorizationUrl);

    /**
     * State wird temporär in einem HttpOnly-Cookie gespeichert.
     *
     * Bei der Rückkehr von Spotify wird geprüft,
     * ob der zurückgegebene State übereinstimmt.
     */
    response.cookies.set("spotify_auth_state", state, tempCookieOptions());

    /**
     * PKCE: Der Verifier bleibt im HttpOnly-Cookie und wird
     * im Callback für den Token-Austausch gebraucht.
     */
    if (codeVerifier) {
      response.cookies.set(
        PKCE_VERIFIER_COOKIE,
        codeVerifier,
        tempCookieOptions(),
      );
    }

    return response;
  } catch (error) {
    if (error instanceof SpotifyConfigError) {
      return configMissing(request, error.missing);
    }

    console.error("Spotify Login Fehler:", error);

    return redirectWithAuthError(request, "server_error");
  }
}
