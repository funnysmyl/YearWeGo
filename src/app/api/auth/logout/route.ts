import { NextRequest, NextResponse } from "next/server";

import { isSameOriginRequest } from "@/lib/server/sameOrigin";

import { SCOPE_COOKIE } from "@/lib/spotify/auth";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Namen aller Auth-Cookies, die /api/auth/callback setzt.
 * Dazu zählt auch die Liste der erteilten Rechte (scope).
 * Die eigene Client ID bleibt erhalten, sie gehört zum
 * Gerät und nicht zur Anmeldung.
 */
const AUTH_COOKIE_NAMES = [
  "spotify_access_token",
  "spotify_refresh_token",
  "spotify_token_expires_at",
  SCOPE_COOKIE,
] as const;

/**
 * Antwort der Logout-Route.
 */
type LogoutResponse = {
  ok: true;
};

/**
 * Fehlerantwort, z. B. bei nicht erlaubter HTTP-Methode
 * oder fremder Herkunft.
 */
type LogoutErrorResponse = {
  code?: "forbidden_origin";
  error: string;
};

/**
 * Optionen zum Löschen eines Auth-Cookies.
 *
 * Wichtig: Pfad, sameSite und secure müssen exakt den
 * Optionen beim Setzen in callback/route.ts entsprechen
 * (path "/"), sonst löscht der Browser das Cookie nicht.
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
 * Beendet die Spotify-Sitzung, indem alle Auth-Cookies
 * gelöscht werden.
 *
 * POST /api/auth/logout
 *
 * Nur von der eigenen Seite aus erlaubt. Sonst könnte eine
 * fremde Seite die Person unbemerkt abmelden.
 */
export async function POST(
  request: NextRequest,
): Promise<NextResponse<LogoutResponse | LogoutErrorResponse>> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json<LogoutErrorResponse>(
      {
        code: "forbidden_origin",
        error: "Diese Anfrage ist nur von der YearWeGo-Seite aus erlaubt.",
      },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const response = NextResponse.json<LogoutResponse>(
    { ok: true },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );

  for (const name of AUTH_COOKIE_NAMES) {
    response.cookies.set(name, "", expiredCookieOptions());
  }

  return response;
}

/**
 * Einheitliche Antwort für alle anderen Methoden.
 */
function methodNotAllowed(): NextResponse<LogoutErrorResponse> {
  return NextResponse.json<LogoutErrorResponse>(
    { error: "Methode nicht erlaubt. Bitte POST verwenden." },
    {
      status: 405,
      headers: {
        Allow: "POST",
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function GET(): Promise<NextResponse<LogoutErrorResponse>> {
  return methodNotAllowed();
}

export async function PUT(): Promise<NextResponse<LogoutErrorResponse>> {
  return methodNotAllowed();
}

export async function PATCH(): Promise<NextResponse<LogoutErrorResponse>> {
  return methodNotAllowed();
}

export async function DELETE(): Promise<NextResponse<LogoutErrorResponse>> {
  return methodNotAllowed();
}