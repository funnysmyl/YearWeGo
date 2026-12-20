"use client";

import { useCallback, useEffect, useState } from "react";

import { onBackOnline } from "@/lib/spotify/client";

import {
  ERROR_MESSAGES,
  OTHER_ERROR_MESSAGES,
  getAuthErrorMessage,
} from "@/lib/spotify/errorMessages";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type SpotifyTokenResponse = {
  access_token: string;
  expires_at: number;
};

type SpotifyErrorResponse = {
  error?: string;
  code?: string;
};

export type UseSpotifyAuthReturn = {
  status: AuthStatus;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  /**
   * Fehlercode aus der Anmeldung (?authError=...), z. B. damit
   * der Assistent zum passenden Schritt springen kann.
   */
  errorCode: string | null;

  refreshToken: () => Promise<string | null>;
  logout: () => Promise<void>;

  /**
   * Meldung und Fehlercode zurücksetzen, z. B. nachdem
   * der Assistent den Fehler übernommen hat.
   */
  clearError: () => void;
};

/**
 * Liest einen Fehlercode aus der URL, entfernt ihn
 * anschließend aus der Adresszeile und gibt ihn zurück.
 */
function readAuthErrorFromUrl(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("authError");

  if (!code) {
    return null;
  }

  url.searchParams.delete("authError");

  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);

  return code;
}

export function useSpotifyAuth(): UseSpotifyAuthReturn {
  const [status, setStatus] = useState<AuthStatus>("loading");

  const [accessToken, setAccessToken] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [errorCode, setErrorCode] = useState<string | null>(null);

  /**
   * true, wenn die letzte Abfrage an der Verbindung scheiterte.
   */
  const [isOffline, setIsOffline] = useState(false);

  /**
   * Fordert einen gültigen Access Token vom Backend an.
   */
  const refreshToken = useCallback(async (): Promise<string | null> => {
    try {
      setError(null);
      setIsOffline(false);

      const response = await fetch("/api/auth/token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        const data = (await response
          .json()
          .catch(() => ({}))) as SpotifyErrorResponse;

        /**
         * 401 = nicht angemeldet. Das ist vor dem ersten
         * Login der Normalfall und kein Fehler. Nur wenn eine
         * bestehende Sitzung abgelaufen ist, kommt ein Hinweis.
         */
        if (response.status === 401) {
          setAccessToken(null);
          setStatus("unauthenticated");

          if (data.code === "refresh_failed") {
            setError(ERROR_MESSAGES.login_required);
          }

          return null;
        }

        /**
         * Andere Fehler: Meldung des Servers übernehmen,
         * damit z. B. fehlende Umgebungsvariablen
         * konkret benannt werden.
         */
        throw new Error(
          data.error ??
            `Spotify-Token konnte nicht abgerufen werden (HTTP ${response.status}).`,
        );
      }

      const data = (await response.json()) as SpotifyTokenResponse;

      if (!data.access_token) {
        throw new Error(OTHER_ERROR_MESSAGES.noToken);
      }

      setAccessToken(data.access_token);
      setStatus("authenticated");

      return data.access_token;
    } catch (err) {
      /**
       * fetch wirft einen TypeError, wenn der Server gar nicht
       * erreichbar ist (z. B. offline). Eine bestehende Anmeldung
       * bleibt dann erhalten, damit das Spiel weitergehen kann.
       */
      if (err instanceof TypeError) {
        setError(ERROR_MESSAGES.offline);
        setIsOffline(true);
        setStatus((current) =>
          current === "authenticated" ? current : "unauthenticated",
        );

        return null;
      }

      setError(
        err instanceof Error ? err.message : OTHER_ERROR_MESSAGES.authUnknown,
      );
      setAccessToken(null);
      setStatus("unauthenticated");

      return null;
    }
  }, []);

  /**
   * Beim ersten Laden: bestehende Sitzung prüfen und
   * einen eventuellen Fehler aus der Anmeldung anzeigen.
   */
  useEffect(() => {
    const initialize = async () => {
      const urlErrorCode = readAuthErrorFromUrl();

      await refreshToken();

      if (urlErrorCode) {
        setError(getAuthErrorMessage(urlErrorCode));
        setErrorCode(urlErrorCode);
      }
    };

    void initialize();
  }, [refreshToken]);

  /**
   * Verbindung wieder da: Anmeldung erneut prüfen.
   */
  useEffect(() => {
    if (!isOffline) {
      return;
    }

    return onBackOnline(() => void refreshToken());
  }, [isOffline, refreshToken]);

  /**
   * Meldung und Fehlercode zurücksetzen.
   */
  const clearError = useCallback((): void => {
    setError(null);
    setErrorCode(null);
  }, []);

  /**
   * Beendet die lokale Spotify-Sitzung.
   */
  const logout = useCallback(async (): Promise<void> => {
    try {
      setError(null);

      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (!response.ok) {
        throw new Error(OTHER_ERROR_MESSAGES.logoutFailed);
      }

      setAccessToken(null);
      setStatus("unauthenticated");
    } catch (err) {
      setError(
        err instanceof TypeError
          ? ERROR_MESSAGES.offline
          : OTHER_ERROR_MESSAGES.logoutFailed,
      );

      throw err;
    }
  }, []);

  return {
    status,
    accessToken,
    isAuthenticated: status === "authenticated",
    isLoading: status === "loading",
    error,
    errorCode,
    refreshToken,
    logout,
    clearError,
  };
}
