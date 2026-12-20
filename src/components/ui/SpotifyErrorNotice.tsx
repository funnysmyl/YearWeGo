"use client";

import { useEffect, useState } from "react";

import {
  getRateLimitMessage,
  type SpotifyErrorInfo,
} from "@/lib/spotify/errorMessages";

type SpotifyErrorNoticeProps = {
  error: SpotifyErrorInfo;

  /**
   * Zusätzliche Klassen, z. B. für den Abstand.
   */
  className?: string;
};

/**
 * Verbleibende Sekunden bis zu einem Zeitpunkt, mindestens 0.
 */
function getSecondsLeft(retryAt: number): number {
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

/**
 * Meldung „Spotify bremst gerade“ mit laufendem Countdown.
 *
 * Vorleseprogramme bekommen nur den festen Text vom Anfang,
 * sonst würden sie jede Sekunde neu vorlesen.
 */
function RateLimitCountdown({
  message,
  retryAt,
}: {
  message: string;
  retryAt: number;
}) {
  const [seconds, setSeconds] = useState(() => getSecondsLeft(retryAt));

  useEffect(() => {
    const timer = window.setInterval(() => {
      const left = getSecondsLeft(retryAt);

      setSeconds(left);

      if (left === 0) {
        window.clearInterval(timer);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [retryAt]);

  return (
    <>
      <span className="sr-only">{message}</span>

      <span aria-hidden="true">{getRateLimitMessage(seconds)}</span>
    </>
  );
}

/**
 * Einheitliche Anzeige für alle Spotify-Fehler.
 *
 * login_required = mit Button „Neu anmelden“
 * rate_limited   = mit Countdown
 */
export default function SpotifyErrorNotice({
  error,
  className = "",
}: SpotifyErrorNoticeProps) {
  /**
   * Anmeldung über die Spotify-Login-Route.
   */
  const handleLogin = () => {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- API-Route, keine Seite
    window.location.href = "/api/auth/login";
  };

  return (
    <div role="alert" className={`px-alert p-4 text-sm ${className}`}>
      <p>
        {error.subject && `„${error.subject}“: `}

        {error.retryAt !== null ? (
          <RateLimitCountdown
            key={error.retryAt}
            message={error.message}
            retryAt={error.retryAt}
          />
        ) : (
          error.message
        )}
      </p>

      {error.kind === "login_required" && (
        <button
          type="button"
          onClick={handleLogin}
          className="px-btn px-btn-grass px-btn-small mt-4"
        >
          Neu anmelden
        </button>
      )}
    </div>
  );
}
