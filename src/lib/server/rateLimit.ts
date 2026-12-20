import { NextRequest, NextResponse } from "next/server";

/**
 * Einfache Begrenzung der Anfragen pro IP-Adresse und Route.
 *
 * Die Zähler liegen nur im Arbeitsspeicher der Server-Instanz.
 * Auf Vercel laufen mehrere Instanzen mit je eigenen Zählern,
 * und ein Neustart setzt sie zurück. Das ist deshalb nur eine
 * Grundsicherung gegen Schleifen und einfache Skripte, kein
 * Schutz vor gezielten Angriffen.
 *
 * IP-Adressen werden weder geloggt noch dauerhaft gespeichert.
 */

/**
 * Länge des Zeitfensters: 60 Sekunden.
 */
const WINDOW_MS = 60_000;

/**
 * Höchstens so viele Zähler bleiben im Speicher. Verhindert,
 * dass viele verschiedene Adressen den Speicher füllen.
 */
const MAX_ENTRIES = 10_000;

/**
 * Erlaubte Anfragen pro Zeitfenster und IP-Adresse.
 *
 * playlists: Liste der eigenen Playlists. Ein Aufruf löst bis
 *            zu 11 Anfragen an Spotify aus, deshalb niedriger
 *            als "playlist".
 * resolve:   Auflösen von Spotify-Kurzlinks beim Scannen.
 * token:     Access Token für das SDK. Ein Aufruf kann eine
 *            Erneuerung bei Spotify auslösen.
 */
const RATE_LIMITS = {
  "client-id": 10,
  login: 20,
  playlist: 120,
  playlists: 20,
  resolve: 30,
  token: 60,
  year: 60,
} as const;

export type RateLimitedRoute = keyof typeof RATE_LIMITS;

/**
 * Fehlerantwort bei zu vielen Anfragen. Gleicher Aufbau wie
 * "rate_limited" in serverApi.ts, retryAfter in Sekunden.
 */
export type RateLimitErrorResponse = {
  code: "rate_limited";
  error: string;
  retryAfter: number;
};

type RateLimitEntry = {
  count: number;

  /**
   * Ende des Zeitfensters (Millisekunden).
   */
  resetAt: number;
};

const entries = new Map<string, RateLimitEntry>();

/**
 * Zeitpunkt, ab dem wieder aufgeräumt wird.
 */
let nextCleanupAt = 0;

/**
 * Liest die IP-Adresse der Anfrage.
 *
 * Vercel setzt x-forwarded-for selbst und überschreibt Werte
 * aus dem Browser. Ohne die Kopfzeile teilen sich alle
 * Anfragen einen Zähler.
 */
function getClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");

  return forwardedFor?.split(",")[0].trim() || "unbekannt";
}

/**
 * Entfernt abgelaufene Zähler, höchstens einmal pro Zeitfenster.
 */
function removeExpiredEntries(now: number): void {
  if (now < nextCleanupAt) {
    return;
  }

  nextCleanupAt = now + WINDOW_MS;

  for (const [key, entry] of entries) {
    if (entry.resetAt <= now) {
      entries.delete(key);
    }
  }
}

/**
 * Zählt eine Anfrage und prüft die Grenze der Route.
 *
 * Liefert null, wenn die Anfrage erlaubt ist, sonst die
 * Wartezeit in Sekunden.
 */
export function checkRateLimit(
  request: NextRequest,
  route: RateLimitedRoute,
): number | null {
  const now = Date.now();

  removeExpiredEntries(now);

  const key = `${route}|${getClientIp(request)}`;

  const entry = entries.get(key);

  if (!entry || entry.resetAt <= now) {
    /**
     * Speicher voll: den ältesten Zähler verwerfen.
     */
    if (!entry && entries.size >= MAX_ENTRIES) {
      const oldestKey = entries.keys().next().value;

      if (oldestKey !== undefined) {
        entries.delete(oldestKey);
      }
    }

    entries.set(key, { count: 1, resetAt: now + WINDOW_MS });

    return null;
  }

  if (entry.count >= RATE_LIMITS[route]) {
    return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  }

  entry.count += 1;

  return null;
}

/**
 * Deutsche Meldung mit Wartezeit.
 */
function getRateLimitMessage(retryAfter: number): string {
  return `Zu viele Anfragen. Bitte warte ${retryAfter} ${
    retryAfter === 1 ? "Sekunde" : "Sekunden"
  } und versuche es dann erneut.`;
}

/**
 * Kopfzeilen für beide Antwortarten.
 */
function getRateLimitHeaders(retryAfter: number): Record<string, string> {
  return {
    "Cache-Control": "no-store",
    "Retry-After": String(retryAfter),
  };
}

/**
 * Antwort 429 als JSON, für Routen, die per fetch abgefragt werden.
 */
export function rateLimitResponse(
  retryAfter: number,
): NextResponse<RateLimitErrorResponse> {
  return NextResponse.json<RateLimitErrorResponse>(
    {
      code: "rate_limited",
      error: getRateLimitMessage(retryAfter),
      retryAfter,
    },
    { status: 429, headers: getRateLimitHeaders(retryAfter) },
  );
}

/**
 * Antwort 429 als einfacher Text, für Adressen, die der Browser
 * direkt als Seite öffnet (Anmeldung).
 */
export function rateLimitTextResponse(retryAfter: number): NextResponse {
  return new NextResponse(getRateLimitMessage(retryAfter), {
    status: 429,
    headers: {
      ...getRateLimitHeaders(retryAfter),
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}