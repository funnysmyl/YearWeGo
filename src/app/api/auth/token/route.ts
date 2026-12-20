import { NextRequest, NextResponse } from "next/server";

import { checkRateLimit, rateLimitResponse } from "@/lib/server/rateLimit";

import {
  SCOPE_COOKIE,
  SPOTIFY_CONFIG,
  SpotifyConfigError,
  getClientConfig,
  getSpotifyAuthorizationHeader,
  type SpotifyClientConfig,
} from "@/lib/spotify/auth";

/**
 * Antwort beim Erneuern eines Spotify-Tokens.
 */
type SpotifyRefreshResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  refresh_token?: string;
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
 * JSON-Antwort, die niemals zwischengespeichert wird.
 */
function jsonNoStore(
  body: Record<string, unknown>,
  status = 200,
): NextResponse {
  const response = NextResponse.json(body, { status });

  response.headers.set("Cache-Control", "no-store");

  return response;
}

/**
 * Fordert mit dem Refresh Token einen neuen Access Token an.
 *
 * mode "secret": App von YearWeGo, Authentifizierung über
 *                den Authorization-Header mit Client Secret.
 * mode "pkce":   eigene App der Person, ohne Secret. Dafür
 *                steht client_id im Body.
 */
function refreshAccessToken(
  refreshToken: string,
  clientConfig: SpotifyClientConfig,
): Promise<Response> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (clientConfig.mode === "pkce") {
    body.set("client_id", clientConfig.clientId);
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
 * Gibt einen gültigen Access Token zurück.
 *
 * GET /api/auth/token
 *
 * Falls der vorhandene Access Token abgelaufen ist,
 * wird automatisch ein neuer angefordert.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  /**
   * Grenze vor allem gegen Schleifen: Jeder Aufruf mit
   * abgelaufenem Token löst eine Erneuerung bei Spotify aus.
   */
  const retryAfter = checkRateLimit(request, "token");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  let clientConfig: SpotifyClientConfig;

  /**
   * Konfiguration zuerst prüfen, damit eine fehlende
   * Umgebungsvariable klar benannt wird.
   *
   * Gilt nur für mode "secret": getClientConfig wirft dann
   * einen SpotifyConfigError. Im Modus "pkce" werden die
   * Umgebungsvariablen hier nicht gebraucht.
   */
  try {
    clientConfig = getClientConfig(request);
  } catch (error) {
    if (error instanceof SpotifyConfigError) {
      console.error(
        "Spotify-Konfiguration unvollständig. Fehlend:",
        error.missing.join(", "),
      );

      return jsonNoStore(
        {
          code: "config_missing",
          error: `Server-Konfiguration unvollständig. Fehlende Umgebungsvariablen: ${error.missing.join(", ")}`,
        },
        500,
      );
    }

    /**
     * Nur die Art des Fehlers loggen, keine Inhalte.
     */
    console.error(
      "Spotify Token Route Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return jsonNoStore(
      {
        code: "server_error",
        error:
          "Spotify ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
      },
      502,
    );
  }

  try {
    const accessToken = request.cookies.get("spotify_access_token")?.value;

    const refreshToken = request.cookies.get("spotify_refresh_token")?.value;

    const expiresAt = Number(
      request.cookies.get("spotify_token_expires_at")?.value ?? 0,
    );

    /**
     * Gültigen Access Token direkt zurückgeben.
     *
     * Erneuerung erfolgt bereits 60 Sekunden
     * vor dem eigentlichen Ablauf.
     */
    if (accessToken && expiresAt > Date.now() + 60_000) {
      return jsonNoStore({
        access_token: accessToken,
        expires_at: expiresAt,
      });
    }

    /**
     * Ohne Refresh Token ist eine erneute Anmeldung notwendig.
     * Das ist kein Fehler, sondern der normale Zustand
     * vor dem ersten Login.
     */
    if (!refreshToken) {
      return jsonNoStore(
        {
          authenticated: false,
          code: "not_authenticated",
          error: "Keine gültige Spotify-Sitzung vorhanden.",
        },
        401,
      );
    }

    /**
     * Neuen Access Token über den Refresh Token anfordern.
     */
    const refreshResponse = await refreshAccessToken(
      refreshToken,
      clientConfig,
    );

    if (!refreshResponse.ok) {
      console.error(
        "Spotify Token Refresh fehlgeschlagen:",
        clientConfig.mode,
        refreshResponse.status,
      );

      const response = jsonNoStore(
        {
          authenticated: false,
          code: "refresh_failed",
          error: "Spotify-Sitzung abgelaufen. Bitte melde dich erneut an.",
        },
        401,
      );

      /**
       * Löschen mit denselben Optionen wie beim Setzen
       * (path "/"). cookies.delete(name) ohne Pfad würde
       * nur Cookies unter /api/auth treffen.
       */
      for (const name of [
        "spotify_access_token",
        "spotify_refresh_token",
        "spotify_token_expires_at",
        SCOPE_COOKIE,
      ]) {
        response.cookies.set(name, "", cookieOptions(0));
      }

      return response;
    }

    const tokens = (await refreshResponse.json()) as SpotifyRefreshResponse;

    const newExpiresAt = Date.now() + tokens.expires_in * 1000;

    /**
     * Access Token an das Frontend zurückgeben.
     * Der Refresh Token bleibt serverseitig im HttpOnly-Cookie.
     */
    const response = jsonNoStore({
      access_token: tokens.access_token,
      expires_at: newExpiresAt,
    });

    response.cookies.set(
      "spotify_access_token",
      tokens.access_token,
      cookieOptions(tokens.expires_in),
    );

    response.cookies.set(
      "spotify_token_expires_at",
      String(newExpiresAt),
      cookieOptions(tokens.expires_in),
    );

    /**
     * Spotify kann einen neuen Refresh Token mitschicken.
     * Falls nicht, bleibt der bisherige erhalten.
     *
     * Bei PKCE ist das meist der Fall, und der alte Refresh
     * Token wird dabei ungültig. Deshalb muss der neue
     * unbedingt gespeichert werden.
     */
    if (tokens.refresh_token) {
      response.cookies.set(
        "spotify_refresh_token",
        tokens.refresh_token,
        cookieOptions(365 * 24 * 60 * 60),
      );
    }

    /**
     * Spotify meldet beim Refresh in der Regel den scope der
     * ursprünglichen Anmeldung mit. Falls ja, Cookie auffrischen
     * (gleiche Laufzeit wie der Refresh Token); falls nicht,
     * bleibt der bisherige Wert erhalten.
     *
     * Neue Rechte entstehen dadurch nicht: Dafür ist eine
     * erneute Anmeldung nötig.
     */
    if (typeof tokens.scope === "string") {
      response.cookies.set(
        SCOPE_COOKIE,
        tokens.scope,
        cookieOptions(365 * 24 * 60 * 60),
      );
    }

    return response;
  } catch (error) {
    /**
     * Nur die Art des Fehlers loggen, keine Inhalte.
     */
    console.error(
      "Spotify Token Route Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return jsonNoStore(
      {
        code: "server_error",
        error:
          "Spotify ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
      },
      502,
    );
  }
}