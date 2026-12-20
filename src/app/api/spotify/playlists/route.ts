import { NextRequest, NextResponse } from "next/server";

import { checkRateLimit, rateLimitResponse } from "@/lib/server/rateLimit";

import {
  jsonNoStore,
  spotifyErrorResponse,
  spotifyGet,
} from "@/lib/spotify/serverApi";

import type {
  PlaylistSummary,
  SpotifyPlaylistListPageRaw,
  SpotifyPlaylistRaw,
  SpotifyUserRaw,
} from "@/types/playlist";

/**
 * Playlists pro Abfrage (Höchstwert bei Spotify).
 */
const PAGE_LIMIT = 50;

/**
 * Höchstens so viele Playlists werden geladen.
 */
const MAX_PLAYLISTS = 500;

/**
 * Erlaubtes Format einer Playlist-ID: genau 22 Zeichen Base62,
 * wie in /api/spotify/playlist/[id].
 */
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Liest die ID des angemeldeten Kontos aus der Antwort von /me.
 */
function readUserId(data: unknown): string | null {
  if (!isRecord(data)) {
    return null;
  }

  const { id } = data as Partial<SpotifyUserRaw>;

  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * Liest die Adresse des ersten Bildes. Nur https-Adressen
 * werden übernommen.
 */
function readImageUrl(images: unknown): string | null {
  if (!Array.isArray(images)) {
    return null;
  }

  for (const image of images) {
    if (
      isRecord(image) &&
      typeof image.url === "string" &&
      image.url.startsWith("https://")
    ) {
      return image.url;
    }
  }

  return null;
}

/**
 * Liest die Anzahl der Einträge aus { total }.
 */
function readTotal(value: unknown): number | null {
  if (!isRecord(value)) {
    return null;
  }

  const { total } = value;

  return typeof total === "number" && Number.isInteger(total) && total >= 0
    ? total
    : null;
}

/**
 * Wandelt eine Playlist von Spotify in eine PlaylistSummary um.
 *
 * Die Anzahl steht seit Februar 2026 in "items.total", früher
 * in "tracks.total". Fehlt sie (z. B. bei fremden Playlists
 * im Development Mode), gilt 0.
 *
 * Ungültige Einträge ergeben null.
 */
function toPlaylistSummary(
  value: unknown,
  userId: string,
): PlaylistSummary | null {
  if (!isRecord(value)) {
    return null;
  }

  const raw = value as Partial<SpotifyPlaylistRaw>;

  if (typeof raw.id !== "string" || !PLAYLIST_ID_PATTERN.test(raw.id)) {
    return null;
  }

  const ownerId = isRecord(raw.owner) ? raw.owner.id : undefined;

  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name.trim() : "",
    imageUrl: readImageUrl(raw.images),
    trackCount: readTotal(raw.items) ?? readTotal(raw.tracks) ?? 0,
    ownedOrCollaborative: ownerId === userId || raw.collaborative === true,
  };
}

/**
 * Liefert die Playlists der angemeldeten Person.
 *
 * GET /api/spotify/playlists
 *
 * Lädt /me/playlists seitenweise (höchstens 500 Playlists) und
 * wandelt sie in PlaylistSummary um. Der Access Token kommt aus
 * dem HttpOnly-Cookie. Inhalte werden nie geloggt.
 *
 * Antwort: { playlists: PlaylistSummary[] }
 * Fehler:  { code, error } mit 401 "token_expired", 429
 *          "rate_limited" (mit Retry-After), 502/504 sonst.
 *
 * Ein Aufruf löst bis zu 11 Anfragen an Spotify aus. Deshalb
 * gilt eine eigene, niedrigere Grenze als für einzelne Playlists.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const retryAfter = checkRateLimit(request, "playlists");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  try {
    /**
     * Eigenes Konto und erste Seite gleichzeitig abfragen.
     */
    const [me, firstPage] = await Promise.all([
      spotifyGet(request, "/me"),
      spotifyGet(request, "/me/playlists", { limit: PAGE_LIMIT, offset: 0 }),
    ]);

    if (!me.ok) {
      return spotifyErrorResponse(me);
    }

    const userId = readUserId(me.data);

    if (!userId) {
      console.error("Spotify Playlists: Konto-ID fehlt in der Antwort.");

      return jsonNoStore(
        {
          code: "spotify_error",
          error: "Spotify hat eine unerwartete Antwort geschickt.",
        },
        502,
      );
    }

    const playlists: PlaylistSummary[] = [];

    let page = firstPage;
    let offset = 0;

    while (true) {
      if (!page.ok) {
        return spotifyErrorResponse(page);
      }

      if (!isRecord(page.data) || !Array.isArray(page.data.items)) {
        console.error("Spotify Playlists: Seite hat ein unerwartetes Format.");

        return jsonNoStore(
          {
            code: "spotify_error",
            error: "Spotify hat eine unerwartete Antwort geschickt.",
          },
          502,
        );
      }

      const { items, total } = page.data as Partial<SpotifyPlaylistListPageRaw>;

      const entries: unknown[] = items ?? [];

      for (const entry of entries) {
        if (playlists.length >= MAX_PLAYLISTS) {
          break;
        }

        const summary = toPlaylistSummary(entry, userId);

        if (summary) {
          playlists.push(summary);
        }
      }

      offset += PAGE_LIMIT;

      const isLastPage =
        entries.length === 0 ||
        typeof total !== "number" ||
        offset >= total ||
        offset >= MAX_PLAYLISTS ||
        playlists.length >= MAX_PLAYLISTS;

      if (isLastPage) {
        break;
      }

      page = await spotifyGet(request, "/me/playlists", {
        limit: PAGE_LIMIT,
        offset,
      });
    }

    return jsonNoStore({ playlists });
  } catch (error) {
    /**
     * Nur die Art des Fehlers loggen, keine Inhalte.
     */
    console.error(
      "Spotify Playlists Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return jsonNoStore(
      {
        code: "server_error",
        error: "Die Playlists konnten nicht geladen werden.",
      },
      500,
    );
  }
}