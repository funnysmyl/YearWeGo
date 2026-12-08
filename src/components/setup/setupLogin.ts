/**
 * Gemeinsame Hilfsfunktionen für die Anmeldung mit einer
 * eigenen Client ID: im Assistenten und in der Ansicht
 * „Client ID eines Freundes eingeben“.
 *
 * Nur im Browser verwenden.
 */

/**
 * Anmeldung mit Rückkehr in den Assistenten (Schritt 6).
 */
export const LOGIN_WITH_RETURN_PATH = "/api/auth/login?returnTo=setup";

/**
 * Schlüssel im sessionStorage: Zeitpunkt, zu dem die
 * Anmeldung bei Spotify gestartet wurde.
 */
const PENDING_LOGIN_KEY = "yearwego_setup_login_pending";

/**
 * Nach 10 Minuten gilt eine gestartete Anmeldung als verfallen,
 * wie die temporären Anmelde-Cookies.
 */
const PENDING_LOGIN_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Merkt sich, dass die Anmeldung bei Spotify gestartet wird.
 */
export function markPendingLogin(): void {
  try {
    window.sessionStorage.setItem(PENDING_LOGIN_KEY, String(Date.now()));
  } catch {
    // sessionStorage nicht verfügbar: ohne Erkennung weiter.
  }
}

/**
 * Entfernt die Markierung der gestarteten Anmeldung.
 */
export function clearPendingLogin(): void {
  try {
    window.sessionStorage.removeItem(PENDING_LOGIN_KEY);
  } catch {
    // sessionStorage nicht verfügbar: nichts zu tun.
  }
}

/**
 * true, wenn eine Anmeldung gestartet wurde, die noch nicht
 * abgeschlossen und nicht verfallen ist.
 */
export function readPendingLogin(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const value = window.sessionStorage.getItem(PENDING_LOGIN_KEY);

    if (!value) {
      return false;
    }

    const startedAt = Number(value);

    return (
      Number.isFinite(startedAt) &&
      Date.now() - startedAt < PENDING_LOGIN_MAX_AGE_MS
    );
  } catch {
    return false;
  }
}

/**
 * Liest die Fehlermeldung aus einer JSON-Antwort der API.
 */
export function readApiErrorMessage(data: unknown): string | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const error = (data as Record<string, unknown>).error;

  return typeof error === "string" ? error : null;
}

/**
 * Speichert die Client ID auf diesem Gerät und leitet danach
 * zur Spotify-Anmeldung mit Rückkehr in den Assistenten weiter.
 *
 * Rückgabe: null, wenn die Weiterleitung gestartet wurde,
 * sonst eine lesbare Fehlermeldung.
 */
export async function saveClientIdAndLogin(
  clientId: string,
): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/client-id", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId }),
    });

    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);

      return (
        readApiErrorMessage(data) ??
        `Speichern fehlgeschlagen (HTTP ${response.status}).`
      );
    }

    markPendingLogin();

    window.location.assign(
      new URL(LOGIN_WITH_RETURN_PATH, window.location.origin).toString(),
    );

    return null;
  } catch {
    return "Keine Verbindung zum Server. Prüfe deine Internetverbindung.";
  }
}
