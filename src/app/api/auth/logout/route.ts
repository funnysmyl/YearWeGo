import { NextResponse } from "next/server";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Namen aller Auth-Cookies, die /api/auth/callback setzt.
 */
const AUTH_COOKIE_NAMES = [
  "spotify_access_token",
  "spotify_refresh_token",
  "spotify_token_expires_at",
] as const;

/**
 * Antwort der Logout-Route.
 */
type LogoutResponse = {
  ok: true;
};

/**
 * Fehlerantwort bei nicht erlaubter HTTP-Methode.
 */
type MethodNotAllowedResponse = {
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
 */
export async function POST(): Promise<NextResponse<LogoutResponse>> {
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
function methodNotAllowed(): NextResponse<MethodNotAllowedResponse> {
  return NextResponse.json<MethodNotAllowedResponse>(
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

export async function GET(): Promise<NextResponse<MethodNotAllowedResponse>> {
  return methodNotAllowed();
}

export async function PUT(): Promise<NextResponse<MethodNotAllowedResponse>> {
  return methodNotAllowed();
}

export async function PATCH(): Promise<NextResponse<MethodNotAllowedResponse>> {
  return methodNotAllowed();
}

export async function DELETE(): Promise<NextResponse<MethodNotAllowedResponse>> {
  return methodNotAllowed();
}