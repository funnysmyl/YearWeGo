"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { AccessLevel, AuthStatusResponse } from "@/types/access";

type ClientSource = AuthStatusResponse["clientSource"];

export type UseAccessLevelReturn = {
  level: AccessLevel;
  clientSource: ClientSource;
  redirectUri: string | null;
  isLoading: boolean;
  reload: () => Promise<void>;
};

/**
 * Ergebnis einer Statusabfrage.
 */
type AccessStatus = {
  level: AccessLevel;
  clientSource: ClientSource;
  redirectUri: string | null;
};

/**
 * Gespeichertes Ergebnis inklusive des Anmeldestatus,
 * für den es abgefragt wurde.
 */
type AccessResult = AccessStatus & {
  isAuthenticated: boolean;
};

/**
 * Rückfallwert bei Fehlern: kein Spotify.
 */
const FALLBACK_STATUS: AccessStatus = {
  level: 0,
  clientSource: "default",
  redirectUri: null,
};

/**
 * Prüft, ob die Antwort von /api/auth/status das erwartete
 * Format hat. Alles andere wird wie ein Fehler behandelt.
 */
function isAuthStatusResponse(data: unknown): data is AuthStatusResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }

  const candidate = data as Record<string, unknown>;

  return (
    typeof candidate.authenticated === "boolean" &&
    (candidate.clientSource === "default" ||
      candidate.clientSource === "custom") &&
    (typeof candidate.redirectUri === "string" ||
      candidate.redirectUri === null)
  );
}

/**
 * Leitet die Zugangsstufe aus dem Status ab.
 *
 * Eigene Client ID -> Stufe 2
 * Angemeldet mit Standard-Client-ID -> Stufe 1
 * Sonst -> Stufe 0
 */
function toAccessLevel(status: AuthStatusResponse): AccessLevel {
  if (status.clientSource === "custom") {
    return 2;
  }

  if (status.authenticated) {
    return 1;
  }

  return 0;
}

/**
 * Fragt /api/auth/status ab.
 *
 * Wirft nie: Bei Netzwerk-, Server- oder Formatfehlern
 * kommt Stufe 0 zurück.
 */
async function fetchAccessStatus(): Promise<AccessStatus> {
  try {
    const response = await fetch("/api/auth/status", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });

    if (!response.ok) {
      console.error(
        "Zugangsstatus konnte nicht abgerufen werden:",
        response.status,
      );

      return FALLBACK_STATUS;
    }

    const data: unknown = await response.json();

    if (!isAuthStatusResponse(data)) {
      console.error("Zugangsstatus: Antwort hat ein unerwartetes Format.");

      return FALLBACK_STATUS;
    }

    return {
      level: toAccessLevel(data),
      clientSource: data.clientSource,
      redirectUri: data.redirectUri,
    };
  } catch {
    /**
     * Server nicht erreichbar (z. B. offline).
     * Kein Absturz: Es bleibt bei Stufe 0.
     */
    console.error("Zugangsstatus: Keine Verbindung zum Server.");

    return FALLBACK_STATUS;
  }
}

/**
 * Ermittelt die Zugangsstufe dieses Geräts über /api/auth/status.
 *
 * isAuthenticated kommt aus useSpotifyAuth. Ändert sich der
 * Anmeldestatus, wird der Status neu abgefragt. Bei einem
 * Netzwerk- oder Serverfehler gilt Stufe 0.
 */
export function useAccessLevel(isAuthenticated: boolean): UseAccessLevelReturn {
  const [result, setResult] = useState<AccessResult | null>(null);

  const [isReloading, setIsReloading] = useState<boolean>(false);

  /**
   * Zählt die Anfragen hoch. Nur die Antwort der jeweils
   * neuesten Anfrage darf den Zustand setzen, damit eine
   * langsame ältere Antwort nichts überschreibt.
   */
  const requestIdRef = useRef(0);

  /**
   * Beim Start und bei jeder Änderung des Anmeldestatus
   * den Zugangsstatus neu abfragen.
   *
   * Der Zustand wird erst im Callback gesetzt, nicht
   * synchron im Effekt.
   */
  useEffect(() => {
    const requestId = ++requestIdRef.current;

    void fetchAccessStatus().then((status) => {
      if (requestId !== requestIdRef.current) {
        return;
      }

      setResult({ ...status, isAuthenticated });
      setIsReloading(false);
    });

    /**
     * Beim erneuten Ausführen oder Verlassen der Komponente
     * wird die laufende Anfrage ungültig.
     */
    return () => {
      requestIdRef.current += 1;
    };
  }, [isAuthenticated]);

  /**
   * Manuelles Neuladen, z. B. nach dem Speichern
   * einer eigenen Client ID.
   */
  const reload = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;

    setIsReloading(true);

    const status = await fetchAccessStatus();

    if (requestId !== requestIdRef.current) {
      return;
    }

    setResult({ ...status, isAuthenticated });
    setIsReloading(false);
  }, [isAuthenticated]);

  /**
   * Das Ergebnis ist veraltet, solange es noch keines gibt
   * oder es für einen anderen Anmeldestatus abgefragt wurde.
   */
  const isStale =
    result === null || result.isAuthenticated !== isAuthenticated;

  return {
    level: result?.level ?? 0,
    clientSource: result?.clientSource ?? "default",
    redirectUri: result?.redirectUri ?? null,
    isLoading: isStale || isReloading,
    reload,
  };
}
