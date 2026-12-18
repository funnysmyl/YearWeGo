import { NextRequest, NextResponse } from "next/server";

import { checkRateLimit, rateLimitResponse } from "@/lib/server/rateLimit";

import { mapPlaylistItems } from "@/lib/spotify/playlistMapping";

import {
  jsonNoStore,
  spotifyErrorResponse,
  spotifyGet,
} from "@/lib/spotify/serverApi";

import type {
  PlaylistPage,
  SpotifyPlaylistItemRaw,
  SpotifyPlaylistItemsPageRaw,
  SpotifyPlaylistRaw,
} from "@/types/playlist";

/**
 * Einträge pro Abfrage (Höchstwert bei GET /playlists/{id}/items).
 */
const PAGE_LIMIT = 50;

/**
 * Größter erlaubter Offset.
 */
const MAX_OFFSET = 10_000;

/**
 * Format einer Playlist-ID: genau 22 Zeichen Base62.
 */
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

/**
 * Format des Query-Parameters offset: nur Ziffern.
 */
const OFFSET_PATTERN = /^\d{1,5}$/;

/**
 * Nur diese Felder der Playlist werden abgefragt. items(total)
 * ist der aktuelle Name, tracks(total) der frühere. Fehlen
 * beide, gehört die Playlist nicht der angemeldeten Person.
 */
const PLAYLIST_FIELDS = "name,snapshot_id,items(total),tracks(total)";

/**
 * Erklärung für fremde Playlists im Development Mode.
 */
const NOT_OWNED_MESSAGE =
  "Diese Playlist gehört nicht dir. Spotify gibt die Songs nur bei eigenen oder gemeinsam bearbeiteten Playlists heraus. Tipp: In der Spotify-App alle Songs der Playlist markieren und mit „Zu Playlist hinzufügen“ in eine eigene Playlist kopieren.";

/**
 * Parameter der dynamischen Route.
 */
type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Liest offset aus der Query. Fehlt er, gilt 0.
 * null bei ungültigem Wert.
 */
function parseOffset(value: string | null): number | null {
  if (value === null) {
    return 0;
  }

  if (!OFFSET_PATTERN.test(value)) {
    return null;
  }

  const offset = Number(value);

  return offset <= MAX_OFFSET ? offset : null;
}

/**
 * Antwort für ungültige Eingaben.
 */
function badRequest(code: string, error: string): NextResponse {
  return jsonNoStore({ code, error }, 400);
}

/**
 * Antwort für eine unerwartete Antwort von Spotify.
 */
function unexpectedResponse(): NextResponse {
  return jsonNoStore(
    {
      code: "spotify_error",
      error: "Spotify hat eine unerwartete Antwort geschickt.",
    },
    502,
  );
}

/**
 * Liefert eine Seite Songs aus einer Playlist.
 *
 * GET /api/spotify/playlist/{id}?offset=0
 *
 * Fragt gleichzeitig ab:
 * - GET /playlists/{id} (nur Name, snapshot_id, Anzahl)
 * - GET /playlists/{id}/items (50 Einträge ab offset)
 *
 * Name und snapshot_id kommen so auf jeder Seite mit. Fehlt
 * die Anzahl der Einträge, gehört die Playlist nicht der
 * angemeldeten Person: 403 "not_owned".
 *
 * Antwort: PlaylistPage. Inhalte werden nie geloggt.
 */
export async function GET(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const retryAfter = checkRateLimit(request, "playlist");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  const { id } = await context.params;

  if (!PLAYLIST_ID_PATTERN.test(id)) {
    return badRequest("invalid_id", "Ungültige Playlist-ID.");
  }

  const offset = parseOffset(request.nextUrl.searchParams.get("offset"));

  if (offset === null) {
    return badRequest(
      "invalid_offset",
      `Ungültiger offset. Erlaubt sind ganze Zahlen von 0 bis ${MAX_OFFSET}.`,
    );
  }

  try {
    const [playlist, page] = await Promise.all([
      spotifyGet(request, `/playlists/${id}`, { fields: PLAYLIST_FIELDS }),
      spotifyGet(request, `/playlists/${id}/items`, {
        limit: PAGE_LIMIT,
        offset,
      }),
    ]);

    /**
     * Zuerst die Playlist auswerten: Bei fremden Playlists
     * antwortet /items mit 403, die Erklärung kommt von hier.
     */
    if (!playlist.ok) {
      return spotifyErrorResponse(playlist);
    }

    if (!isRecord(playlist.data)) {
      console.error("Spotify Playlist: Metadaten haben ein unerwartetes Format.");

      return unexpectedResponse();
    }

    const meta = playlist.data as Partial<SpotifyPlaylistRaw>;

    if (!isRecord(meta.items) && !isRecord(meta.tracks)) {
      return jsonNoStore({ code: "not_owned", error: NOT_OWNED_MESSAGE }, 403);
    }

    if (typeof meta.snapshot_id !== "string" || meta.snapshot_id === "") {
      console.error("Spotify Playlist: snapshot_id fehlt.");

      return unexpectedResponse();
    }

    const name = typeof meta.name === "string" ? meta.name.trim() : "";

    if (!page.ok) {
      return spotifyErrorResponse(page);
    }

    if (!isRecord(page.data) || !Array.isArray(page.data.items)) {
      console.error("Spotify Playlist: Seite hat ein unerwartetes Format.");

      return unexpectedResponse();
    }

    const raw = page.data as Partial<SpotifyPlaylistItemsPageRaw>;

    const entries = (raw.items ?? []) as SpotifyPlaylistItemRaw[];

    const total =
      typeof raw.total === "number" &&
      Number.isInteger(raw.total) &&
      raw.total >= 0
        ? raw.total
        : 0;

    const { songs, skipped } = mapPlaylistItems(entries, name);

    /**
     * Nächste Seite nur, wenn noch Einträge folgen und der
     * Offset im erlaubten Bereich bleibt.
     */
    const following = offset + PAGE_LIMIT;

    const nextOffset =
      entries.length > 0 && following < total && following <= MAX_OFFSET
        ? following
        : null;

    const body: PlaylistPage = {
      items: songs,
      nextOffset,
      total,
      snapshotId: meta.snapshot_id,
      name,
      skipped,
    };

    return jsonNoStore(body);
  } catch (error) {
    /**
     * Nur die Art des Fehlers loggen, keine Inhalte.
     */
    console.error(
      "Spotify Playlist Fehler:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return jsonNoStore(
      {
        code: "server_error",
        error: "Die Playlist konnte nicht geladen werden.",
      },
      500,
    );
  }
}

