import type { PlaylistPage, PlaylistSummary } from "@/types/playlist";

import type { Song, SpotifyTrackUri } from "@/types/song";

const SPOTIFY_API_URL = "https://api.spotify.com/v1";

/**
 * Format einer Spotify-ID (Track oder Playlist): 22 Zeichen Base62.
 */
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

/**
 * Playlist-URI: spotify:playlist:<id>
 */
const PLAYLIST_URI_PATTERN = /^spotify:playlist:([A-Za-z0-9]{22})$/;

/**
 * Pfad eines Playlist-Links auf open.spotify.com,
 * optional mit Sprachteil (z. B. /intl-de/ oder /intl-pt-br/).
 */
const PLAYLIST_PATH_PATTERN =
  /^\/(?:intl-[A-Za-z]{2}(?:-[A-Za-z]{2})?\/)?playlist\/([A-Za-z0-9]{22})\/?$/;

/**
 * Format eines ISRC, wie ihn /api/year/{isrc} erwartet.
 */
const ISRC_PATTERN = /^[A-Z0-9]{12}$/;

/**
 * Größter erlaubter Offset für /api/spotify/playlist/{id}.
 */
const MAX_PLAYLIST_OFFSET = 10_000;

/**
 * Fehler bei der Kommunikation mit Spotify.
 * Die message ist bereits eine verständliche deutsche Meldung.
 */
export class SpotifyApiError extends Error {
  readonly status: number;

  /**
   * Wartezeit in Sekunden bei zu vielen Anfragen (429), sonst null.
   */
  readonly retryAfter: number | null;

  constructor(status: number, message: string, retryAfter: number | null = null) {
    super(message);

    this.name = "SpotifyApiError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/**
 * Funktion, die einen neuen Access Token holt, z. B.
 * refreshToken aus useSpotifyAuth. null = nicht angemeldet.
 */
export type RefreshTokenFn = () => Promise<string | null>;

/**
 * Fehlerantwort der eigenen API-Routen.
 */
type OwnApiError = {
  code: string | null;
  error: string | null;
  retryAfter: number | null;
};

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Holt einen gültigen Access Token vom eigenen Backend.
 * Das Backend erneuert abgelaufene Tokens automatisch.
 */
export async function fetchAccessToken(): Promise<string> {
  const response = await fetch("/api/auth/token", {
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new SpotifyApiError(
        401,
        "Spotify-Sitzung abgelaufen. Bitte melde dich erneut an.",
      );
    }

    throw new SpotifyApiError(
      response.status,
      "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
    );
  }

  const data = (await response.json()) as { access_token?: string };

  if (!data.access_token) {
    throw new SpotifyApiError(500, "Kein gültiger Spotify-Token erhalten.");
  }

  return data.access_token;
}

/**
 * Führt eine Anfrage an die Spotify Web API aus.
 */
async function spotifyFetch(
  path: string,
  method: "GET" | "PUT" | "POST",
  body?: unknown,
): Promise<Response> {
  const token = await fetchAccessToken();

  return fetch(`${SPOTIFY_API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
}

/**
 * Liest die Fehlermeldung aus einer Spotify-Antwort.
 *
 * Spotify liefert z. B.:
 * { "error": { "status": 403, "message": "…", "reason": "PREMIUM_REQUIRED" } }
 */
async function readSpotifyErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();

    if (!text) {
      return "";
    }

    try {
      const data = JSON.parse(text) as {
        error?: { message?: string; reason?: string } | string;
        error_description?: string;
      };

      if (typeof data.error === "string") {
        return `${data.error} ${data.error_description ?? ""}`.trim();
      }

      return `${data.error?.reason ?? ""} ${data.error?.message ?? ""}`.trim();
    } catch {
      /**
       * Keine JSON-Antwort, z. B. reiner Text.
       */
      return text.slice(0, 200).trim();
    }
  } catch {
    return "";
  }
}

/**
 * Hängt die Originalmeldung von Spotify an, falls vorhanden.
 */
function withDetail(message: string, detail: string): string {
  return detail ? `${message} (Spotify: ${detail})` : message;
}

/**
 * Übersetzt Fehler der Wiedergabe in verständliche Meldungen.
 */
function describePlaybackError(status: number, detail: string): string {
  /**
   * Development Mode: Konto ist nicht im Spotify-Dashboard
   * unter "User Management" eingetragen.
   */
  if (/not be registered|not registered|user management/i.test(detail)) {
    return "Dieses Spotify-Konto ist für die App nicht freigeschaltet. Es muss im Spotify-Dashboard unter „User Management“ eingetragen werden.";
  }

  if (/premium/i.test(detail)) {
    return "Für die Wiedergabe wird ein Spotify-Premium-Konto benötigt.";
  }

  if (status === 400) {
    return withDetail(
      "Spotify konnte den Song nicht laden. Prüfe den Link auf dieser Karte.",
      detail,
    );
  }

  if (status === 401) {
    return "Spotify-Sitzung abgelaufen. Bitte melde dich erneut an.";
  }

  if (status === 403) {
    if (/restriction/i.test(detail)) {
      return "Spotify hat den Befehl blockiert. Lade die Seite neu und versuche es erneut.";
    }

    return withDetail(
      "Spotify erlaubt die Wiedergabe dieses Songs gerade nicht.",
      detail,
    );
  }

  if (status === 404) {
    return "Spotify findet den Player nicht. Lade die Seite neu.";
  }

  if (status === 429) {
    return "Zu viele Anfragen an Spotify. Bitte kurz warten.";
  }

  if (status >= 500) {
    return "Spotify hat gerade technische Probleme. Bitte gleich noch einmal versuchen.";
  }

  return withDetail(`Spotify-Fehler (HTTP ${status}).`, detail);
}

async function throwPlaybackError(response: Response): Promise<never> {
  const detail = await readSpotifyErrorDetail(response);

  console.error("Spotify API Fehler:", response.status, detail);

  throw new SpotifyApiError(
    response.status,
    describePlaybackError(response.status, detail),
  );
}

/**
 * Überträgt die Wiedergabe auf das angegebene Gerät,
 * ohne sofort abzuspielen.
 */
export async function transferPlayback(deviceId: string): Promise<void> {
  const response = await spotifyFetch("/me/player", "PUT", {
    device_ids: [deviceId],
    play: false,
  });

  if (!response.ok) {
    await throwPlaybackError(response);
  }
}

/**
 * Spielt einen Track von Anfang an auf dem angegebenen Gerät ab.
 *
 * Kennt Spotify das Gerät noch nicht (HTTP 404), was direkt nach
 * dem Start des Players vorkommen kann, wird die Wiedergabe
 * zuerst auf das Gerät übertragen und einmal neu versucht.
 */
export async function playTrackOnDevice(
  deviceId: string,
  trackUri: SpotifyTrackUri,
): Promise<void> {
  const play = () =>
    spotifyFetch(
      `/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
      "PUT",
      {
        uris: [trackUri],
        position_ms: 0,
      },
    );

  let response = await play();

  if (response.status === 404) {
    await transferPlayback(deviceId);

    await wait(500);

    response = await play();
  }

  if (!response.ok) {
    await throwPlaybackError(response);
  }
}

/**
 * Löst einen Spotify-Kurzlink (spotify.link/…) über das
 * eigene Backend in eine Track-URI auf.
 */
export async function resolveShortLink(shortUrl: string): Promise<SpotifyTrackUri> {
  const response = await fetch(
    `/api/spotify/resolve?url=${encodeURIComponent(shortUrl)}`,
    { cache: "no-store" },
  );

  const data = (await response.json().catch(() => ({}))) as {
    trackId?: string;
    error?: string;
  };

  if (!response.ok || !data.trackId || !/^[A-Za-z0-9]{22}$/.test(data.trackId)) {
    throw new SpotifyApiError(
      response.ok ? 422 : response.status,
      data.error ?? "Der Spotify-Kurzlink konnte nicht geöffnet werden.",
    );
  }

  return `spotify:track:${data.trackId}`;
}

/*
 * Playlists
 *
 * Diese Funktionen rufen nur die eigenen Routen unter
 * /api/spotify auf. Der Access Token bleibt im HttpOnly-Cookie.
 */

/**
 * Liest eine Wartezeit in Sekunden (ganze Zahl >= 0).
 */
function toRetryAfter(value: unknown): number | null {
  const seconds =
    typeof value === "string" && /^\d{1,6}$/.test(value.trim())
      ? Number(value.trim())
      : value;

  return typeof seconds === "number" && Number.isInteger(seconds) && seconds >= 0
    ? seconds
    : null;
}

/**
 * Liest code, error und retryAfter aus einer Fehlerantwort
 * der eigenen Routen. Retry-After aus dem Header hat Vorrang.
 */
async function readOwnApiError(response: Response): Promise<OwnApiError> {
  const data: unknown = await response.json().catch(() => null);

  const record = isRecord(data) ? data : {};

  return {
    code: typeof record.code === "string" ? record.code : null,
    error: typeof record.error === "string" ? record.error : null,
    retryAfter:
      toRetryAfter(response.headers.get("Retry-After")) ??
      toRetryAfter(record.retryAfter),
  };
}

/**
 * Baut aus einer Fehlerantwort einen SpotifyApiError
 * mit verständlicher Meldung.
 */
function toOwnApiError(status: number, apiError: OwnApiError): SpotifyApiError {
  if (status === 429) {
    const message =
      apiError.retryAfter !== null
        ? `Zu viele Anfragen an Spotify. Bitte warte ${apiError.retryAfter} Sekunden und versuche es dann erneut.`
        : "Zu viele Anfragen an Spotify. Bitte warte kurz und versuche es dann erneut.";

    return new SpotifyApiError(429, message, apiError.retryAfter);
  }

  if (status === 401) {
    return new SpotifyApiError(
      401,
      "Spotify-Sitzung abgelaufen. Bitte melde dich erneut an.",
    );
  }

  return new SpotifyApiError(
    status,
    apiError.error ??
      "Spotify ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
  );
}

/**
 * Ruft eine eigene Route auf. Netzwerkfehler werden zu
 * einer verständlichen Meldung.
 */
async function fetchOwnRoute(url: string): Promise<Response> {
  try {
    return await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new SpotifyApiError(
      0,
      "Keine Verbindung zum Server. Prüfe deine Internetverbindung.",
    );
  }
}

/**
 * Ruft eine eigene Route auf und liefert die JSON-Antwort.
 *
 * Bei 401 "token_expired" wird genau einmal refreshToken()
 * aufgerufen und die Anfrage wiederholt. Bei 429 wird nicht
 * automatisch wiederholt, sondern ein Fehler mit Wartezeit
 * (retryAfter) geworfen.
 */
async function requestOwnApi(
  url: string,
  refreshToken: RefreshTokenFn,
): Promise<unknown> {
  let response = await fetchOwnRoute(url);

  if (response.status === 401) {
    const apiError = await readOwnApiError(response);

    if (apiError.code !== "token_expired") {
      throw toOwnApiError(401, apiError);
    }

    const token = await refreshToken();

    if (!token) {
      throw toOwnApiError(401, apiError);
    }

    response = await fetchOwnRoute(url);
  }

  if (!response.ok) {
    throw toOwnApiError(response.status, await readOwnApiError(response));
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new SpotifyApiError(
      502,
      "Der Server hat eine unerwartete Antwort geschickt.",
    );
  }
}

/**
 * Fehler für eine Antwort im falschen Format.
 */
function unexpectedFormat(): SpotifyApiError {
  return new SpotifyApiError(
    502,
    "Der Server hat eine unerwartete Antwort geschickt.",
  );
}

/**
 * Prüft, ob ein Wert eine ganze Zahl >= 0 ist.
 */
function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Prüft das Format einer PlaylistSummary.
 */
function isPlaylistSummary(value: unknown): value is PlaylistSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SPOTIFY_ID_PATTERN.test(value.id) &&
    typeof value.name === "string" &&
    (value.imageUrl === null ||
      (typeof value.imageUrl === "string" &&
        value.imageUrl.startsWith("https://"))) &&
    isCount(value.trackCount) &&
    typeof value.ownedOrCollaborative === "boolean"
  );
}

/**
 * Prüft die Pflichtfelder eines Songs aus einer Playlist.
 */
function isPlaylistSong(value: unknown): value is Song {
  return (
    isRecord(value) &&
    typeof value.qrCodeId === "string" &&
    typeof value.spotifyTrackUri === "string" &&
    /^spotify:track:[A-Za-z0-9]{22}$/.test(value.spotifyTrackUri) &&
    typeof value.title === "string" &&
    typeof value.artist === "string" &&
    typeof value.year === "number" &&
    Number.isInteger(value.year)
  );
}

/**
 * Lädt die Playlists der angemeldeten Person.
 *
 * GET /api/spotify/playlists
 */
export async function fetchPlaylists(
  refreshToken: RefreshTokenFn,
): Promise<PlaylistSummary[]> {
  const data = await requestOwnApi("/api/spotify/playlists", refreshToken);

  if (!isRecord(data) || !Array.isArray(data.playlists)) {
    throw unexpectedFormat();
  }

  return data.playlists.filter(isPlaylistSummary);
}

/**
 * Lädt eine Seite Songs aus einer Playlist.
 *
 * GET /api/spotify/playlist/{id}?offset=…
 *
 * Bei einer fremden Playlist wirft die Funktion einen
 * SpotifyApiError mit status 403 und der Erklärung des Servers.
 */
export async function fetchPlaylistPage(
  id: string,
  offset: number,
  refreshToken: RefreshTokenFn,
): Promise<PlaylistPage> {
  if (!SPOTIFY_ID_PATTERN.test(id)) {
    throw new SpotifyApiError(400, "Ungültige Playlist-ID.");
  }

  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_PLAYLIST_OFFSET) {
    throw new SpotifyApiError(400, "Ungültige Position in der Playlist.");
  }

  const data = await requestOwnApi(
    `/api/spotify/playlist/${encodeURIComponent(id)}?offset=${offset}`,
    refreshToken,
  );

  if (
    !isRecord(data) ||
    !Array.isArray(data.items) ||
    !(data.nextOffset === null || isCount(data.nextOffset)) ||
    !isCount(data.total) ||
    typeof data.snapshotId !== "string" ||
    typeof data.name !== "string" ||
    !isCount(data.skipped)
  ) {
    throw unexpectedFormat();
  }

  return {
    items: data.items.filter(isPlaylistSong),
    nextOffset: data.nextOffset,
    total: data.total,
    snapshotId: data.snapshotId,
    name: data.name,
    skipped: data.skipped,
  };
}

/**
 * Fragt das früheste bekannte Erscheinungsjahr einer Aufnahme ab.
 *
 * GET /api/year/{isrc}
 *
 * Das Nachschlagen ist nur eine Verbesserung und darf das Spiel nie
 * stören. Deshalb wirft die Funktion nicht: null bedeutet, dass das
 * Jahr unbekannt ist oder die Abfrage fehlgeschlagen ist.
 */
export async function fetchOriginalYear(isrc: string): Promise<number | null> {
  if (!ISRC_PATTERN.test(isrc)) {
    return null;
  }

  try {
    const response = await fetchOwnRoute(`/api/year/${isrc}`);

    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json();

    return isRecord(data) && isCount(data.year) ? data.year : null;
  } catch {
    return null;
  }
}

/**
 * Liest die Playlist-ID aus einem Link oder einer URI.
 *
 * Akzeptiert:
 * - https://open.spotify.com/playlist/<id>
 * - https://open.spotify.com/intl-de/playlist/<id>
 *   (auch mit ?si=… oder anderen Parametern)
 * - spotify:playlist:<id>
 *
 * Liefert die ID oder null.
 */
export function parsePlaylistLink(text: string): string | null {
  const value = text.trim();

  const uriMatch = PLAYLIST_URI_PATTERN.exec(value);

  if (uriMatch) {
    return uriMatch[1];
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "open.spotify.com") {
    return null;
  }

  const pathMatch = PLAYLIST_PATH_PATTERN.exec(url.pathname);

  return pathMatch ? pathMatch[1] : null;
}
