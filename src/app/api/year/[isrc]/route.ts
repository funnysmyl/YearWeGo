import { NextRequest, NextResponse } from "next/server";

import { checkRateLimit, rateLimitResponse } from "@/lib/server/rateLimit";

/**
 * Einzige Adresse, die diese Route abruft. Der geprüfte ISRC
 * wird angehängt, alles andere ist fest vorgegeben. So kann die
 * Route nicht als offener Proxy missbraucht werden.
 */
const MUSICBRAINZ_ISRC_URL = "https://musicbrainz.org/ws/2/isrc/";

/**
 * Format eines ISRC, z. B. "USRC17607839".
 */
const ISRC_PATTERN = /^[A-Z0-9]{12}$/;

/**
 * Kontakt als E-Mail-Adresse oder https-Adresse. Nur einfache
 * Zeichen, damit der Wert sicher in einer Kopfzeile stehen darf.
 */
const CONTACT_PATTERN =
  /^(?:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|https:\/\/[A-Za-z0-9._~/%-]+)$/;

/**
 * Datum von MusicBrainz: "1982", "1982-10" oder "1982-10-01".
 * Unvollständige Jahre wie "198?" passen nicht.
 */
const DATE_PATTERN = /^(\d{4})(?:-|$)/;

const MIN_YEAR = 1900;

const TIMEOUT_MS = 8000;

/**
 * Abstand zwischen zwei Anfragen. MusicBrainz erlaubt höchstens
 * eine pro Sekunde, der kleine Zuschlag gleicht Schwankungen aus.
 */
const REQUEST_INTERVAL_MS = 1100;

/**
 * Längste Wartezeit in der Warteschlange. Ist sie erreicht,
 * wird die Anfrage abgelehnt statt lange offen zu bleiben.
 */
const MAX_QUEUE_WAIT_MS = 10_000;

const CACHE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Frühester Zeitpunkt für die nächste Anfrage an MusicBrainz.
 * Gilt je Server-Instanz.
 */
let nextRequestAt = 0;

function jsonNoStore(body: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });

  response.headers.set("Cache-Control", "no-store");

  return response;
}

/**
 * Antwort, wenn gerade zu viel los ist.
 */
function busyResponse(): NextResponse {
  const response = jsonNoStore(
    { error: "MusicBrainz ist gerade ausgelastet. Bitte später erneut versuchen." },
    503,
  );

  response.headers.set("Retry-After", "10");

  return response;
}

/**
 * Wartet, bis die nächste Anfrage erlaubt ist. Jeder Aufruf
 * reserviert sofort seinen Platz in der Warteschlange.
 *
 * Liefert false, wenn die Wartezeit zu lang wäre.
 */
async function waitForSlot(): Promise<boolean> {
  const now = Date.now();

  const slot = Math.max(now, nextRequestAt);

  const wait = slot - now;

  if (wait > MAX_QUEUE_WAIT_MS) {
    return false;
  }

  nextRequestAt = slot + REQUEST_INTERVAL_MS;

  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }

  return true;
}

/**
 * Prüft, ob ein Wert ein einfaches Objekt ist.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Liefert eine Liste von Objekten, sonst eine leere Liste.
 */
function toRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/**
 * Jahr aus einem Datum von MusicBrainz, null wenn es fehlt,
 * unvollständig ist oder nicht stimmen kann.
 */
function parseYear(date: unknown): number | null {
  const match = typeof date === "string" ? DATE_PATTERN.exec(date) : null;

  if (!match) {
    return null;
  }

  const year = Number(match[1]);

  return year >= MIN_YEAR && year <= new Date().getFullYear() ? year : null;
}

/**
 * Frühestes Jahr aus allen Aufnahmen und Veröffentlichungen,
 * null wenn keines bekannt ist.
 */
function findEarliestYear(data: unknown): number | null {
  const recordings = isRecord(data) ? toRecords(data.recordings) : [];

  const years = recordings
    .flatMap((recording) => [
      recording["first-release-date"],
      ...toRecords(recording.releases).map((release) => release.date),
    ])
    .map(parseYear)
    .filter((year): year is number => year !== null);

  return years.length > 0 ? Math.min(...years) : null;
}

/**
 * Sucht das früheste Erscheinungsjahr einer Aufnahme bei MusicBrainz.
 *
 * GET /api/year/USRC17607839
 *
 * Antwort: { year: 1982 }, { year: null } wenn MusicBrainz den
 * ISRC oder sein Jahr nicht kennt, oder { error: "…" }
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ isrc: string }> },
): Promise<NextResponse> {
  const retryAfter = checkRateLimit(request, "year");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  const { isrc } = await params;

  if (!ISRC_PATTERN.test(isrc)) {
    return jsonNoStore(
      { error: "Der ISRC ist ungültig (12 Zeichen, A-Z und 0-9)." },
      400,
    );
  }

  /**
   * MusicBrainz verlangt einen Kontakt im User-Agent.
   */
  const contact = process.env.MUSICBRAINZ_CONTACT?.trim() ?? "";

  if (!CONTACT_PATTERN.test(contact)) {
    return jsonNoStore(
      {
        error:
          "Die Jahressuche ist nicht eingerichtet: Die Umgebungsvariable MUSICBRAINZ_CONTACT fehlt oder ist keine E-Mail- oder https-Adresse.",
      },
      503,
    );
  }

  if (!(await waitForSlot())) {
    return busyResponse();
  }

  try {
    const response = await fetch(
      `${MUSICBRAINZ_ISRC_URL}${isrc}?inc=releases&fmt=json`,
      {
        headers: {
          "User-Agent": `YearWeGo/1.0 ( ${contact} )`,
          Accept: "application/json",
        },
        redirect: "error",
        next: { revalidate: CACHE_SECONDS },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );

    /**
     * ISRC bei MusicBrainz unbekannt: kein Fehler, nur kein Jahr.
     */
    if (response.status === 404) {
      return jsonNoStore({ year: null });
    }

    if (response.status === 503) {
      return busyResponse();
    }

    if (!response.ok) {
      console.error("MusicBrainz Fehler:", response.status);

      return jsonNoStore({ error: "MusicBrainz konnte nicht abgefragt werden." }, 502);
    }

    return jsonNoStore({ year: findEarliestYear(await response.json()) });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";

    console.error("MusicBrainz nicht erreichbar:", isTimeout ? "Timeout" : "Netzwerkfehler");

    return isTimeout
      ? jsonNoStore({ error: "MusicBrainz antwortet nicht. Bitte später erneut versuchen." }, 504)
      : jsonNoStore({ error: "MusicBrainz konnte nicht abgefragt werden." }, 502);
  }
}

