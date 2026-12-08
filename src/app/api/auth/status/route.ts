import { NextRequest, NextResponse } from "next/server";

import {
  SCOPE_COOKIE,
  SPOTIFY_CONFIG,
  hasPlaylistScopes,
} from "@/lib/spotify/auth";

import type { AuthStatusResponse } from "@/types/access";

/**
 * Erlaubtes Format einer Spotify Client ID:
 * genau 32 Zeichen, nur Kleinbuchstaben a-f und Ziffern.
 */
const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Liefert den Anmeldestatus dieses Geräts.
 *
 * GET /api/auth/status
 *
 * Der Browser kann HttpOnly-Cookies nicht lesen. Diese Route
 * meldet ihm deshalb nur, ob eine Spotify-Sitzung besteht und
 * ob eine eigene Client ID hinterlegt ist. Tokens und die
 * Client ID selbst werden niemals zurückgegeben.
 *
 * Zusätzlich wird die Redirect URI des Servers geliefert,
 * damit der Einrichtungs-Assistent sie zum Kopieren anzeigen
 * kann. Sie ist ohnehin in jeder Anmelde-Adresse sichtbar.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const customClientId = request.cookies.get("yearwego_client_id")?.value;

  const clientSource: AuthStatusResponse["clientSource"] =
    customClientId !== undefined && CLIENT_ID_PATTERN.test(customClientId)
      ? "custom"
      : "default";

  const accessToken = request.cookies.get("spotify_access_token")?.value;

  const refreshToken = request.cookies.get("spotify_refresh_token")?.value;

  const expiresAt = Number(
    request.cookies.get("spotify_token_expires_at")?.value ?? 0,
  );

  /**
   * Ein Access Token gilt nur, solange sein Ablaufzeitpunkt
   * in der Zukunft liegt. Mit einem Refresh Token kann
   * /api/auth/token jederzeit einen neuen Access Token holen.
   */
  const hasValidAccessToken =
    Boolean(accessToken) && Number.isFinite(expiresAt) && expiresAt > Date.now();

  const authenticated = Boolean(refreshToken) || hasValidAccessToken;

  /**
   * Playlists sind nur lesbar, wenn die Anmeldung beide
   * Playlist-Rechte erhalten hat. Bei einer Anmeldung vor
   * Phase 3 fehlt das Cookie oder die Rechte -> false.
   */
  const canReadPlaylists =
    authenticated && hasPlaylistScopes(request.cookies.get(SCOPE_COOKIE)?.value);

  const body: AuthStatusResponse = {
    authenticated,
    canReadPlaylists,
    clientSource,
    redirectUri: SPOTIFY_CONFIG.redirectUri || null,
  };

  const response = NextResponse.json(body);

  response.headers.set("Cache-Control", "no-store");

  return response;
}
