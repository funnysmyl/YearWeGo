import type { NextRequest } from "next/server";

import { SPOTIFY_CONFIG } from "@/lib/spotify/auth";

/**
 * Prüft, ob eine Anfrage von der eigenen Seite kommt.
 *
 * Für Routen, die etwas ändern (Client ID setzen, Zugang
 * zurücksetzen, abmelden). Eine fremde Seite kann solche
 * Anfragen sonst im Namen der angemeldeten Person auslösen.
 *
 * Der Host aus dem Origin-Header muss zum Host der Anfrage,
 * zum weitergeleiteten Host (z. B. Tunnel) oder zum Host der
 * Redirect-URI passen. request.nextUrl ist dafür ungeeignet,
 * weil dort im Dev-Modus "localhost" statt 127.0.0.1 steht.
 * Ohne Origin-Header wird die Anfrage abgelehnt. Browser
 * schicken ihn bei POST und DELETE immer mit.
 *
 * Hinweis zu x-forwarded-host: Auf Vercel setzt die Plattform
 * diese Kopfzeile selbst, ein Wert aus dem Browser kommt nicht
 * durch. Läuft die App einmal ohne Vercel und ohne einen Proxy,
 * der die Kopfzeile überschreibt, könnte ein Angreifer sie
 * mitschicken. Dann die Prüfung von x-forwarded-host entfernen.
 */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  let originUrl: URL;

  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "https:" && originUrl.protocol !== "http:") {
    return false;
  }

  const allowedHosts = new Set<string>();

  const host = request.headers.get("host");

  if (host) {
    allowedHosts.add(host.toLowerCase());
  }

  const forwardedHost = request.headers.get("x-forwarded-host");

  if (forwardedHost) {
    allowedHosts.add(forwardedHost.split(",")[0].trim().toLowerCase());
  }

  if (SPOTIFY_CONFIG.redirectUri) {
    try {
      allowedHosts.add(new URL(SPOTIFY_CONFIG.redirectUri).host.toLowerCase());
    } catch {
      // Ungültige Redirect-URI: wird hier nicht berücksichtigt.
    }
  }

  return allowedHosts.has(originUrl.host.toLowerCase());
}
