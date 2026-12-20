import { NextRequest, NextResponse } from "next/server";

import {
  PKCE_VERIFIER_COOKIE,
  SCOPE_COOKIE,
  SPOTIFY_CONFIG,
  SpotifyConfigError,
  getClientConfig,
  getSpotifyAuthorizationHeader,
  type SpotifyAuthMode,
  type SpotifyClientConfig,
} from "@/lib/spotify/auth";

import {
  RETURN_TO_COOKIE,
  parseReturnTo,
  type ReturnTo,
} from "@/lib/spotify/returnTo";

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

/**
 * Für die Auswertung gelesene Teile einer Spotify-Fehlerantwort
 * beim Token-Austausch. Die Antwort wird nie vollständig geloggt.
 */
type SpotifyTokenError = {
  error: string | null;
  description: string | null;
};

/**
 * Adresse zum Prüfen des angemeldeten Kontos.
 */
const SPOTIFY_ME_URL = "https://api.spotify.com/v1/me";

/**
 * Zeitlimit für die Kontoprüfung nach dem Token-Austausch.
 */
const ACCOUNT_CHECK_TIMEOUT_MS = 5000;

/**
 * Format eines OAuth-Fehlercodes, der ins Log geschrieben
 * werden darf (z. B. "invalid_grant"). Alles andere wird
 * als "unbekannt" geloggt.
 */
const LOGGABLE_ERROR_CODE_PATTERN = /^[a-z_]{1,40}$/;

/**
 * Fehlercodes, die Spotify laut OAuth-Standard (RFC 6749)
 * an den Callback anhängen kann. Nur diese werden an die App
 * weitergegeben. Alles andere wird zu "invalid_callback",
 * damit ein präparierter Link keinen eigenen Text in die
 * Fehlermeldung schreiben kann.
 */
const SPOTIFY_OAUTH_ERRORS = new Set([
  "access_denied",
  "invalid_request",
  "invalid_scope",
  "server_error",
  "temporarily_unavailable",
  "unauthorized_client",
  "unsupported_response_type",
]);

/**
 * Höchste Laufzeit eines Access Tokens, die übernommen wird
 * (Spotify: 3600 Sekunden). Schützt vor unsinnigen Werten.
 */
const MAX_EXPIRES_IN_SECONDS = 24 * 60 * 60;

const isProduction = process.env.NODE_ENV === "production";

/**
 * Prüft die Token-Antwort von Spotify.
 *
 * Gibt die Tokens nur zurück, wenn access_token und
 * refresh_token nicht leer sind und expires_in eine positive
 * ganze Zahl ist. Sonst null, dann werden keine Cookies gesetzt.
 */
function readTokenResponse(data: unknown): SpotifyTokenResponse | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const record = data as Record<string, unknown>;

  const { access_token, refresh_token, expires_in, token_type, scope } = record;

  if (
    typeof access_token !== "string" ||
    access_token === "" ||
    typeof refresh_token !== "string" ||
    refresh_token === "" ||
    typeof expires_in !== "number" ||
    !Number.isInteger(expires_in) ||
    expires_in <= 0 ||
    expires_in > MAX_EXPIRES_IN_SECONDS
  ) {
    return null;
  }

  return {
    access_token,
    refresh_token,
    expires_in,
    token_type: typeof token_type === "string" ? token_type : "",
    scope: typeof scope === "string" ? scope : "",
  };
}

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
 *
 * Mit Rücksprungziel (z. B. "setup") wird die Ansicht
 * mitgegeben, damit der Assistent die Meldung anzeigt
 * und zum passenden Schritt springen kann.
 */
function redirectWithAuthError(
  request: NextRequest,
  code: string,
  returnTo: ReturnTo | null,
): NextResponse {
  const params = new URLSearchParams();

  if (returnTo) {
    params.set("view", returnTo);
  }

  params.set("authError", code);

  const response = NextResponse.redirect(
    new URL(`/?${params.toString()}`, getAppOrigin(request)),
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
 * Liest error und error_description aus der Fehlerantwort
 * des Token-Austauschs. Kein JSON oder unerwartetes Format
 * ergibt leere Werte.
 */
async function readTokenError(response: Response): Promise<SpotifyTokenError> {
  try {
    const data: unknown = await response.json();

    if (typeof data !== "object" || data === null) {
      return { error: null, description: null };
    }

    const record = data as Record<string, unknown>;

    return {
      error: typeof record.error === "string" ? record.error : null,
      description:
        typeof record.error_description === "string"
          ? record.error_description
          : null,
    };
  } catch {
    return { error: null, description: null };
  }
}

/**
 * Gibt den Fehlercode nur dann für das Log zurück, wenn er
 * dem üblichen Format entspricht. Verhindert, dass beliebiger
 * Text aus der Antwort im Log landet.
 */
function toLoggableErrorCode(code: string | null): string {
  return code !== null && LOGGABLE_ERROR_CODE_PATTERN.test(code)
    ? code
    : "unbekannt";
}

/**
 * Ordnet eine Fehlerantwort des Token-Austauschs einem
 * authError-Code zu.
 *
 * Nur bei eigenen Apps (mode "pkce") gibt es genauere Codes,
 * weil die Person die Ursache im eigenen Dashboard beheben kann.
 * Die Beschreibung wird nur geprüft, nicht weitergegeben.
 */
function toTokenErrorCode(
  mode: SpotifyAuthMode,
  tokenError: SpotifyTokenError,
): string {
  if (mode !== "pkce") {
    return "token_exchange_failed";
  }

  if (tokenError.description && /redirect uri/i.test(tokenError.description)) {
    return "custom_redirect_uri";
  }

  if (tokenError.error === "invalid_client") {
    return "custom_invalid_client";
  }

  return "token_exchange_failed";
}

/**
 * Prüft bei eigenen Apps, ob das angemeldete Konto die App
 * überhaupt nutzen darf.
 *
 * Spotify antwortet mit 403, wenn die Person nicht im
 * „User Management“ der App steht oder der Besitzer der App
 * kein Premium hat. Nur dann wird false zurückgegeben.
 * Andere Fehler (z. B. Spotify nicht erreichbar) blockieren
 * die Anmeldung nicht. Geloggt wird nur der Status.
 */
async function hasAccountAccess(accessToken: string): Promise<boolean> {
  try {
    const response = await fetch(SPOTIFY_ME_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(ACCOUNT_CHECK_TIMEOUT_MS),
    });

    if (response.status === 403) {
      console.error("Spotify Kontoprüfung: Zugriff verweigert (HTTP 403).");

      return false;
    }

    if (!response.ok) {
      console.error("Spotify Kontoprüfung nicht möglich:", response.status);
    }

    return true;
  } catch {
    console.error("Spotify Kontoprüfung: Spotify nicht erreichbar.");

    return true;
  }
}

/**
 * Verarbeitet die Rückkehr von Spotify.
 *
 * GET /api/auth/callback
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  /**
   * Rücksprungziel aus der Login-Route, erneut gegen
   * die feste Liste geprüft. Gilt auch für Fehler, damit
   * z. B. der Assistent die Meldung anzeigen kann.
   */
  const returnTo = parseReturnTo(request.cookies.get(RETURN_TO_COOKIE)?.value);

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

      return redirectWithAuthError(request, "config_missing", returnTo);
    }

    console.error(
      "Spotify Callback Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return redirectWithAuthError(request, "server_error", returnTo);
  }

  /**
   * Im Modus "pkce" wird nur die Redirect URI gebraucht.
   */
  if (clientConfig.mode === "pkce" && !SPOTIFY_CONFIG.redirectUri) {
    console.error(
      "Spotify Callback nicht möglich. Fehlende Umgebungsvariablen:",
      "SPOTIFY_REDIRECT_URI",
    );

    return redirectWithAuthError(request, "config_missing", returnTo);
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
     * Spotify hat einen Fehler zurückgegeben,
     * z. B. "access_denied" bei Abbruch durch die Person.
     * Nur bekannte Codes werden weitergegeben.
     */
    if (spotifyError) {
      return redirectWithAuthError(
        request,
        SPOTIFY_OAUTH_ERRORS.has(spotifyError) ? spotifyError : "invalid_callback",
        returnTo,
      );
    }

    /**
     * Authorization Code und State müssen vorhanden sein.
     */
    if (!code || !returnedState || !savedState) {
      return redirectWithAuthError(request, "invalid_callback", returnTo);
    }

    /**
     * CSRF-Schutz: zurückgegebener und gespeicherter
     * State müssen übereinstimmen.
     */
    if (returnedState !== savedState) {
      return redirectWithAuthError(request, "state_mismatch", returnTo);
    }

    /**
     * PKCE: Ohne Verifier ist kein Token-Tausch möglich,
     * z. B. wenn das Cookie nach 10 Minuten abgelaufen ist.
     */
    if (clientConfig.mode === "pkce" && !codeVerifier) {
      return redirectWithAuthError(request, "invalid_callback", returnTo);
    }

    /**
     * Authorization Code gegen Access Token tauschen.
     */
    const tokenResponse = await exchangeCode(code, clientConfig, codeVerifier);

    if (!tokenResponse.ok) {
      const tokenError = await readTokenError(tokenResponse);

      /**
       * Nur Modus, Status und Fehlercode loggen,
       * nie die vollständige Antwort.
       */
      console.error(
        "Spotify Token Exchange fehlgeschlagen:",
        clientConfig.mode,
        tokenResponse.status,
        toLoggableErrorCode(tokenError.error),
      );

      return redirectWithAuthError(
        request,
        toTokenErrorCode(clientConfig.mode, tokenError),
        returnTo,
      );
    }

    const tokens = readTokenResponse(
      await tokenResponse.json().catch(() => null),
    );

    if (!tokens) {
      console.error(
        "Spotify Token Exchange: Antwort hat ein unerwartetes Format.",
        clientConfig.mode,
      );

      return redirectWithAuthError(request, "server_error", returnTo);
    }

    /**
     * Eigene App: Darf dieses Konto die App nutzen?
     * Bei 403 werden keine Tokens gesetzt.
     */
    if (
      clientConfig.mode === "pkce" &&
      !(await hasAccountAccess(tokens.access_token))
    ) {
      return redirectWithAuthError(request, "custom_user_not_allowed", returnTo);
    }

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

    /**
     * Von Spotify tatsächlich erteilte Rechte merken.
     * /api/auth/status leitet daraus canReadPlaylists ab.
     * Gleiche Laufzeit wie der Refresh Token.
     */
    response.cookies.set(
      SCOPE_COOKIE,
      tokens.scope,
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
    /**
     * Nur die Art des Fehlers loggen, keine Inhalte.
     */
    console.error(
      "Spotify Callback Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return redirectWithAuthError(request, "server_error", returnTo);
  }
}