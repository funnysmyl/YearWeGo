import { NextRequest, NextResponse } from "next/server";

import {
  PKCE_VERIFIER_COOKIE,
  SPOTIFY_CONFIG,
  SpotifyConfigError,
  getClientConfig,
  getSpotifyAuthorizationHeader,
  type SpotifyClientConfig,
} from "@/lib/spotify/auth";

import { RETURN_TO_COOKIE, parseReturnTo } from "@/lib/spotify/returnTo";

/**
 * Antwort von Spotify beim erfolgreichen Token-Austausch.
 */
type SpotifyTokenResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token: string;
};

const isProduction = process.env.NODE_ENV === "production";

/**
 * Einheitliche Optionen für alle Auth-Cookies.
 */
function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/**
 * Ermittelt die Adresse der App, auf die nach dem Callback
 * weitergeleitet wird.
 *
 * Spotify ruft den Callback immer unter der Redirect-URI auf,
 * dort werden also auch die Cookies gesetzt. Die Weiterleitung
 * muss deshalb auf denselben Host gehen. request.url ist dafür
 * ungeeignet: Im Dev-Modus steht dort "localhost", auch wenn
 * die App über 127.0.0.1 aufgerufen wurde.
 */
function getAppOrigin(request: NextRequest): string {
  const redirectUri = SPOTIFY_CONFIG.redirectUri;

  if (redirectUri) {
    try {
      return new URL(redirectUri).origin;
    } catch {
      // Ungültige Redirect-URI: auf die Anfrage-Adresse ausweichen.
    }
  }

  return request.nextUrl.origin;
}

/**
 * Entfernt die temporären Anmelde-Cookies (State,
 * PKCE Verifier und Rücksprungziel).
 *
 * Wichtig: Der Pfad muss exakt dem Pfad beim Setzen
 * entsprechen ("/api/auth"), sonst wird das Cookie
 * nicht gelöscht.
 */
function clearTempCookies(response: NextResponse): void {
  for (const name of [
    "spotify_auth_state",
    PKCE_VERIFIER_COOKIE,
    RETURN_TO_COOKIE,
  ]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/api/auth",
      maxAge: 0,
    });
  }
}

/**
 * Leitet mit einem Fehlercode zurück zur Startseite.
 */
function redirectWithAuthError(
  request: NextRequest,
  code: string,
): NextResponse {
  const response = NextResponse.redirect(
    new URL(
      `/?authError=${encodeURIComponent(code)}`,
      getAppOrigin(request),
    ),
  );

  clearTempCookies(response);

  return response;
}

/**
 * Tauscht den Authorization Code gegen Tokens.
 *
 * mode "secret": App von YearWeGo, Authentifizierung über
 *                den Authorization-Header mit Client Secret.
 * mode "pkce":   eigene App der Person, ohne Secret. Dafür
 *                stehen client_id und code_verifier im Body.
 */
function exchangeCode(
  code: string,
  clientConfig: SpotifyClientConfig,
  codeVerifier: string | null,
): Promise<Response> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: SPOTIFY_CONFIG.redirectUri!,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (clientConfig.mode === "pkce") {
    body.set("client_id", clientConfig.clientId);
    body.set("code_verifier", codeVerifier ?? "");
  } else {
    headers.Authorization = getSpotifyAuthorizationHeader();
  }

  return fetch(SPOTIFY_CONFIG.tokenUrl, {
    method: "POST",
    headers,
    body,
    cache: "no-store",
  });
}

/**
 * Verarbeitet die Rückkehr von Spotify.
 *
 * GET /api/auth/callback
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
      console.error(
        "Spotify Callback nicht möglich. Fehlende Umgebungsvariablen:",
        error.missing.join(", "),
      );

      return redirectWithAuthError(request, "config_missing");
    }

    console.error("Spotify Callback Fehler:", error);

    return redirectWithAuthError(request, "server_error");
  }

  /**
   * Im Modus "pkce" wird nur die Redirect URI gebraucht.
   */
  if (clientConfig.mode === "pkce" && !SPOTIFY_CONFIG.redirectUri) {
    console.error(
      "Spotify Callback nicht möglich. Fehlende Umgebungsvariablen:",
      "SPOTIFY_REDIRECT_URI",
    );

    return redirectWithAuthError(request, "config_missing");
  }

  try {
    const searchParams = request.nextUrl.searchParams;

    const code = searchParams.get("code");
    const returnedState = searchParams.get("state");
    const spotifyError = searchParams.get("error");

    const savedState = request.cookies.get("spotify_auth_state")?.value;

    const codeVerifier =
      request.cookies.get(PKCE_VERIFIER_COOKIE)?.value ?? null;

    /**
     * Rücksprungziel aus der Login-Route, erneut gegen
     * die feste Liste geprüft.
     */
    const returnTo = parseReturnTo(request.cookies.get(RETURN_TO_COOKIE)?.value);

    /**
     * Spotify hat einen Fehler zurückgegeben,
     * z. B. "access_denied" bei Abbruch durch die Person.
     */
    if (spotifyError) {
      return redirectWithAuthError(request, spotifyError);
    }

    /**
     * Authorization Code und State müssen vorhanden sein.
     */
    if (!code || !returnedState || !savedState) {
      return redirectWithAuthError(request, "invalid_callback");
    }

    /**
     * CSRF-Schutz: zurückgegebener und gespeicherter
     * State müssen übereinstimmen.
     */
    if (returnedState !== savedState) {
      return redirectWithAuthError(request, "state_mismatch");
    }

    /**
     * PKCE: Ohne Verifier ist kein Token-Tausch möglich,
     * z. B. wenn das Cookie nach 10 Minuten abgelaufen ist.
     */
    if (clientConfig.mode === "pkce" && !codeVerifier) {
      return redirectWithAuthError(request, "invalid_callback");
    }

    /**
     * Authorization Code gegen Access Token tauschen.
     */
    const tokenResponse = await exchangeCode(code, clientConfig, codeVerifier);

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();

      console.error(
        "Spotify Token Exchange fehlgeschlagen:",
        clientConfig.mode,
        tokenResponse.status,
        errorText,
      );

      return redirectWithAuthError(request, "token_exchange_failed");
    }

    const tokens = (await tokenResponse.json()) as SpotifyTokenResponse;

    const expiresAt = Date.now() + tokens.expires_in * 1000;

    /**
     * Erfolgreich: zurück zur App auf demselben Host, auf dem
     * die Cookies gesetzt werden. Mit Rücksprungziel direkt
     * in die gemerkte Ansicht, z. B. den Assistenten.
     */
    const targetPath = returnTo ? `/?view=${returnTo}` : "/";

    const response = NextResponse.redirect(
      new URL(targetPath, getAppOrigin(request)),
    );

    response.cookies.set(
      "spotify_access_token",
      tokens.access_token,
      cookieOptions(tokens.expires_in),
    );

    response.cookies.set(
      "spotify_refresh_token",
      tokens.refresh_token,
      cookieOptions(365 * 24 * 60 * 60),
    );

    response.cookies.set(
      "spotify_token_expires_at",
      String(expiresAt),
      cookieOptions(tokens.expires_in),
    );

    clearTempCookies(response);

    return response;
  } catch (error) {
    console.error("Spotify Callback Fehler:", error);

    return redirectWithAuthError(request, "server_error");
  }
}
