import { NextRequest, NextResponse } from "next/server";

import { checkRateLimit, rateLimitResponse } from "@/lib/server/rateLimit";

/**
 * Nur Links dieser Hosts werden angenommen.
 */
const START_HOSTS = new Set(["spotify.link", "spotify.app.link"]);

/**
 * Nur auf diese Hosts darf eine Weiterleitung führen. Jeder
 * Schritt wird einzeln geprüft, damit die Route nie eine
 * fremde Adresse abruft (kein offener Proxy).
 *
 * open.spotify.com wird nie abgerufen: Die Track-ID steht
 * dann schon in der Adresse der Weiterleitung.
 */
const REDIRECT_HOSTS = new Set([...START_HOSTS, "open.spotify.com"]);

/**
 * Höchstens so viele Weiterleitungen werden verfolgt.
 */
const MAX_REDIRECTS = 5;

/**
 * Statuscodes, die eine Weiterleitung bedeuten.
 */
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Zeitlimit für den ganzen Ablauf mit allen Weiterleitungen.
 */
const TIMEOUT_MS = 8000;

const TRACK_URL_PATTERN =
  /open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?track\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/i;

const TRACK_URI_PATTERN = /spotify:track:([A-Za-z0-9]{22})(?![A-Za-z0-9])/;

/**
 * Höchstens so viele Zeichen einer HTML-Seite werden gelesen.
 * Der Rest wird gar nicht erst heruntergeladen.
 */
const MAX_BODY_LENGTH = 500_000;

const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html",
};

const NOT_A_TRACK_MESSAGE =
  "Dieser Kurzlink führt nicht zu einem einzelnen Song.";

const NOT_RESOLVED_MESSAGE =
  "Der Spotify-Kurzlink konnte nicht geöffnet werden.";

function jsonNoStore(body: Record<string, unknown>, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });

  response.headers.set("Cache-Control", "no-store");

  return response;
}

/**
 * Prüft eine Adresse: nur https, kein Port, keine
 * Zugangsdaten und ein Host aus der erlaubten Liste.
 */
function isAllowedUrl(url: URL, hosts: ReadonlySet<string>): boolean {
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    hosts.has(url.hostname.toLowerCase())
  );
}

/**
 * Liest höchstens maxLength Zeichen einer Antwort und bricht
 * den Download danach ab.
 */
async function readLimitedText(
  response: Response,
  maxLength: number,
): Promise<string> {
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let text = "";

  try {
    while (text.length < maxLength) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  return text.slice(0, maxLength);
}

/**
 * Löst einen Spotify-Kurzlink (spotify.link/…) in eine Track-ID auf.
 *
 * GET /api/spotify/resolve?url=https://spotify.link/abc123
 *
 * Antwort: { trackId: "<22 Zeichen>" } oder { error: "…" }
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const retryAfter = checkRateLimit(request, "resolve");

  if (retryAfter !== null) {
    return rateLimitResponse(retryAfter);
  }

  const rawUrl = request.nextUrl.searchParams.get("url");

  if (!rawUrl) {
    return jsonNoStore({ error: "Es wurde kein Link übergeben." }, 400);
  }

  let input: URL;

  try {
    input = new URL(rawUrl);
  } catch {
    return jsonNoStore({ error: "Der Link ist ungültig." }, 400);
  }

  if (!isAllowedUrl(input, START_HOSTS)) {
    return jsonNoStore({ error: "Es werden nur Spotify-Kurzlinks unterstützt." }, 400);
  }

  /**
   * Nur Host und Pfad weitergeben. Query und Anker aus der
   * Eingabe werden nicht mitgeschickt.
   */
  let current = new URL(`https://${input.hostname.toLowerCase()}${input.pathname}`);

  const signal = AbortSignal.timeout(TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetch(current, {
        redirect: "manual",
        headers: REQUEST_HEADERS,
        cache: "no-store",
        signal,
      });

      const location = response.headers.get("location");

      /**
       * Fall 1: Weiterleitung. Ziel prüfen, bevor es abgerufen wird.
       */
      if (REDIRECT_STATUSES.has(response.status) && location) {
        await response.body?.cancel().catch(() => undefined);

        let next: URL;

        try {
          next = new URL(location, current);
        } catch {
          return jsonNoStore({ error: NOT_RESOLVED_MESSAGE }, 502);
        }

        if (!isAllowedUrl(next, REDIRECT_HOSTS)) {
          /**
           * Nur den Host loggen, nie die ganze Adresse.
           */
          console.error(
            "Spotify-Kurzlink leitet auf einen nicht erlaubten Host weiter:",
            next.hostname,
          );

          return jsonNoStore({ error: NOT_RESOLVED_MESSAGE }, 502);
        }

        /**
         * Ziel ist open.spotify.com: Die Track-ID steht in der
         * Adresse. Führt sie zu einem Album, einer Playlist o. Ä.,
         * wird die Seite bewusst nicht durchsucht, weil sie viele
         * Songs enthalten kann.
         */
        if (next.hostname.toLowerCase() === "open.spotify.com") {
          const trackMatch = next.href.match(TRACK_URL_PATTERN);

          return trackMatch
            ? jsonNoStore({ trackId: trackMatch[1] })
            : jsonNoStore({ error: NOT_A_TRACK_MESSAGE }, 422);
        }

        current = next;

        continue;
      }

      /**
       * Fall 2: Die Weiterleitung erfolgt per HTML-Seite.
       * Dann steht der Ziel-Link im Seitentext.
       */
      const body = await readLimitedText(response, MAX_BODY_LENGTH);

      const bodyMatch = body.match(TRACK_URL_PATTERN) ?? body.match(TRACK_URI_PATTERN);

      return bodyMatch
        ? jsonNoStore({ trackId: bodyMatch[1] })
        : jsonNoStore({ error: NOT_A_TRACK_MESSAGE }, 422);
    }

    console.error("Spotify-Kurzlink: zu viele Weiterleitungen.");

    return jsonNoStore({ error: NOT_RESOLVED_MESSAGE }, 502);
  } catch (error) {
    /**
     * Nur die Art des Fehlers loggen, keine Adresse.
     */
    console.error(
      "Spotify-Kurzlink konnte nicht aufgelöst werden:",
      error instanceof Error ? error.name : "unbekannt",
    );

    return jsonNoStore({ error: NOT_RESOLVED_MESSAGE }, 502);
  }
}