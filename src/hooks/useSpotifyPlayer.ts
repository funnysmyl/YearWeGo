"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  SpotifyApiError,
  fetchAccessToken,
  onBackOnline,
  playTrackOnDevice,
  toErrorInfo,
} from "@/lib/spotify/client";

import {
  OTHER_ERROR_MESSAGES,
  createError,
  createOtherError,
  withDetail,
  type SpotifyErrorInfo,
} from "@/lib/spotify/errorMessages";

import type { SpotifyTrackUri } from "@/types/song";

export type PlayerStatus = "idle" | "loading" | "ready" | "not_ready" | "error";

type UseSpotifyPlayerReturn = {
  player: SpotifyWebPlaybackPlayer | null;
  deviceId: string | null;
  status: PlayerStatus;
  error: SpotifyErrorInfo | null;

  /**
   * Läuft gerade Musik?
   */
  isPlaying: boolean;

  /**
   * Aktueller Track laut Player.
   * Wird im einfachen Modus nicht angezeigt (Spoilerschutz),
   * steht aber für spätere Spielmodi bereit.
   */
  currentTrack: SpotifyWebPlaybackTrack | null;

  initializePlayer: () => Promise<void>;
  disconnectPlayer: () => void;

  /**
   * Schaltet die Tonausgabe auf Mobilgeräten frei.
   * Muss direkt in einem Tipp-Ereignis aufgerufen werden.
   * Danach darf der Song auch ohne weiteren Tipp starten.
   */
  primePlayback: () => void;

  /**
   * Spielt einen Track von Anfang an ab.
   * Gibt true zurück, wenn Spotify den Befehl angenommen hat.
   */
  playTrack: (trackUri: SpotifyTrackUri) => Promise<boolean>;

  pausePlayback: () => Promise<void>;
  resumePlayback: () => Promise<void>;
};

const SDK_URL = "https://sdk.scdn.co/spotify-player.js";

/**
 * So lange darf das SDK nach einer Unterbrechung selbst wieder
 * verbinden. Danach wird der Player neu aufgebaut.
 */
const RECONNECT_DELAY_MS = 10_000;

/**
 * Längste Wartezeit auf eine Antwort des SDK. Ohne Verbindung
 * kann sie ausbleiben, das Spiel darf dann nicht hängen bleiben.
 */
const SDK_TIMEOUT_MS = 3000;

/**
 * Bricht das Warten auf das SDK nach SDK_TIMEOUT_MS ab.
 */
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("Der Spotify-Player antwortet nicht.")),
      SDK_TIMEOUT_MS,
    );

    promise.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

/**
 * Verständliche Meldung zu einem Fehler-Ereignis des SDK.
 *
 * Bei unklaren Ursachen wird die Originalmeldung von Spotify
 * zur Fehlersuche angehängt.
 */
function describePlayerEvent(
  eventName: SpotifyPlayerErrorEvent,
  detail: string,
): SpotifyErrorInfo {
  if (!navigator.onLine) {
    return createError("offline");
  }

  switch (eventName) {
    case "authentication_error":
      return createError("login_required");

    case "account_error":
      return createError("premium_required");

    case "initialization_error":
      return createOtherError(
        withDetail(OTHER_ERROR_MESSAGES.playerUnsupported, detail),
      );

    case "playback_error":
      return createOtherError(
        withDetail(OTHER_ERROR_MESSAGES.songNotPlayed, detail),
      );
  }
}

export function useSpotifyPlayer(
  accessToken: string | null,
): UseSpotifyPlayerReturn {
  const playerRef = useRef<SpotifyWebPlaybackPlayer | null>(null);

  const deviceIdRef = useRef<string | null>(null);

  /**
   * Zuletzt gestarteter Song. Nach einem Neuaufbau kennt der
   * Player ihn nicht mehr, „Abspielen“ startet ihn dann neu.
   */
  const lastTrackUriRef = useRef<SpotifyTrackUri | null>(null);

  const [player, setPlayer] = useState<SpotifyWebPlaybackPlayer | null>(null);

  const [deviceId, setDeviceId] = useState<string | null>(null);

  const [status, setStatus] = useState<PlayerStatus>("idle");

  const [error, setError] = useState<SpotifyErrorInfo | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);

  const [currentTrack, setCurrentTrack] =
    useState<SpotifyWebPlaybackTrack | null>(null);

  /**
   * Spotify SDK dynamisch laden.
   */
  const loadSpotifySDK = useCallback(async (): Promise<void> => {
    if (window.Spotify) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const loadError = () =>
        new SpotifyApiError(
          0,
          navigator.onLine
            ? OTHER_ERROR_MESSAGES.playerLoadFailed
            : createError("offline"),
        );

      const existingScript = document.querySelector<HTMLScriptElement>(
        `script[src="${SDK_URL}"]`,
      );

      if (existingScript) {
        const previousCallback = window.onSpotifyWebPlaybackSDKReady;

        window.onSpotifyWebPlaybackSDKReady = () => {
          previousCallback?.();
          resolve();
        };

        existingScript.addEventListener("error", () => reject(loadError()), {
          once: true,
        });

        return;
      }

      window.onSpotifyWebPlaybackSDKReady = () => {
        resolve();
      };

      const script = document.createElement("script");

      script.src = SDK_URL;
      script.async = true;

      script.onerror = () => {
        /**
         * Fehlgeschlagenes Skript entfernen, sonst würde der
         * nächste Versuch endlos darauf warten.
         */
        script.remove();

        reject(loadError());
      };

      document.body.appendChild(script);
    });
  }, []);

  /**
   * Spotify Player initialisieren und verbinden.
   */
  const initializePlayer = useCallback(async (): Promise<void> => {
    if (!accessToken) {
      setError(createError("login_required"));
      setStatus("error");
      return;
    }

    if (playerRef.current) {
      return;
    }

    try {
      setStatus("loading");
      setError(null);

      await loadSpotifySDK();

      if (!window.Spotify) {
        throw new SpotifyApiError(0, OTHER_ERROR_MESSAGES.playerLoadFailed);
      }

      const newPlayer = new window.Spotify.Player({
        name: "YearWeGo Player",

        volume: 0.5,

        getOAuthToken: async (callback) => {
          try {
            /**
             * Immer einen aktuellen Token vom Backend anfordern.
             */
            const token = await fetchAccessToken();

            callback(token);
          } catch (err) {
            /**
             * Ohne Token kann das SDK nicht weiterarbeiten.
             * Status sichtbar auf Fehler setzen, statt
             * dauerhaft "Wird verbunden …" anzuzeigen.
             */
            console.error("Spotify Token Fehler:", err);

            setError(toErrorInfo(err, OTHER_ERROR_MESSAGES.noToken));
            setStatus("error");
          }
        },
      });

      newPlayer.addListener("ready", ({ device_id }) => {
        deviceIdRef.current = device_id;

        setDeviceId(device_id);
        setError(null);
        setStatus("ready");
      });

      newPlayer.addListener("not_ready", ({ device_id }) => {
        console.warn("Spotify Player offline:", device_id);

        deviceIdRef.current = null;

        setDeviceId(null);
        setStatus("not_ready");
      });

      /**
       * Wiedergabezustand verfolgen (läuft / pausiert / welcher Track).
       */
      newPlayer.addListener("player_state_changed", (state) => {
        if (!state) {
          setIsPlaying(false);
          return;
        }

        const playing = !state.paused;

        setIsPlaying(playing);
        setCurrentTrack(state.track_window.current_track);

        /**
         * Läuft die Musik tatsächlich, sind ältere
         * Fehlermeldungen überholt.
         */
        if (playing) {
          setError(null);
        }
      });

      const errorEvents: SpotifyPlayerErrorEvent[] = [
        "initialization_error",
        "authentication_error",
        "account_error",
        "playback_error",
      ];

      for (const eventName of errorEvents) {
        newPlayer.addListener(eventName, ({ message }) => {
          console.error(`Spotify ${eventName}:`, message);

          setError(describePlayerEvent(eventName, message));

          /**
           * Ein Wiedergabefehler betrifft nur den einzelnen Song,
           * der Player selbst bleibt einsatzbereit.
           */
          if (eventName !== "playback_error") {
            setStatus("error");
          }
        });
      }

      newPlayer.addListener("autoplay_failed", () => {
        setError(createOtherError(OTHER_ERROR_MESSAGES.autoplayBlocked));
      });

      playerRef.current = newPlayer;

      setPlayer(newPlayer);

      const connected = await newPlayer.connect();

      if (!connected) {
        throw new SpotifyApiError(
          0,
          navigator.onLine
            ? OTHER_ERROR_MESSAGES.playerConnectFailed
            : createError("offline"),
        );
      }
    } catch (err) {
      playerRef.current?.disconnect();
      playerRef.current = null;
      deviceIdRef.current = null;

      setPlayer(null);
      setError(toErrorInfo(err, OTHER_ERROR_MESSAGES.playerUnknown));
      setStatus("error");
    }
  }, [accessToken, loadSpotifySDK]);

  /**
   * Tonausgabe freischalten (Mobilgeräte).
   */
  const primePlayback = useCallback((): void => {
    const activePlayer = playerRef.current;

    if (!activePlayer) {
      return;
    }

    void activePlayer.activateElement().catch(() => undefined);
  }, []);

  /**
   * Spielt einen Track von Anfang an ab.
   */
  const playTrack = useCallback(
    async (trackUri: SpotifyTrackUri): Promise<boolean> => {
      const activePlayer = playerRef.current;
      const activeDeviceId = deviceIdRef.current;

      lastTrackUriRef.current = trackUri;

      if (!activePlayer || !activeDeviceId) {
        setError(
          navigator.onLine
            ? createOtherError(OTHER_ERROR_MESSAGES.playerNotReady)
            : createError("offline"),
        );
        return false;
      }

      /**
       * Wird dies direkt in einem Tipp-Ereignis aufgerufen,
       * schaltet es die Tonausgabe frei. Außerhalb eines Tipps
       * schadet der Aufruf nicht.
       */
      void activePlayer.activateElement().catch(() => undefined);

      try {
        setError(null);

        await playTrackOnDevice(activeDeviceId, trackUri);

        return true;
      } catch (err) {
        console.error("Wiedergabe fehlgeschlagen:", err);

        setError(toErrorInfo(err, OTHER_ERROR_MESSAGES.songNotStarted));

        return false;
      }
    },
    [],
  );

  /**
   * Wiedergabe pausieren.
   *
   * Nur wenn tatsächlich ein Song geladen ist. Eine Pause
   * ins Leere löst im SDK sonst einen unnötigen playback_error aus.
   */
  const pausePlayback = useCallback(async (): Promise<void> => {
    const activePlayer = playerRef.current;

    if (!activePlayer) {
      return;
    }

    try {
      const state = await withTimeout(activePlayer.getCurrentState());

      if (!state || state.paused) {
        return;
      }

      await withTimeout(activePlayer.pause());
    } catch (err) {
      console.error("Pause fehlgeschlagen:", err);
    }
  }, []);

  /**
   * Wiedergabe fortsetzen.
   *
   * Kennt der Player den Song nicht mehr (z. B. nach einem
   * Neuaufbau), beginnt der zuletzt gestartete Song von vorn.
   */
  const resumePlayback = useCallback(async (): Promise<void> => {
    const activePlayer = playerRef.current;

    if (!activePlayer) {
      return;
    }

    void activePlayer.activateElement().catch(() => undefined);

    try {
      setError(null);

      const state = await withTimeout(activePlayer.getCurrentState());

      if (!state && lastTrackUriRef.current) {
        await playTrack(lastTrackUriRef.current);

        return;
      }

      await withTimeout(activePlayer.resume());
    } catch (err) {
      console.error("Fortsetzen fehlgeschlagen:", err);

      setError(toErrorInfo(err, OTHER_ERROR_MESSAGES.resumeFailed));
    }
  }, [playTrack]);

  /**
   * Player sauber trennen.
   */
  const disconnectPlayer = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.disconnect();
    }

    playerRef.current = null;
    deviceIdRef.current = null;

    setPlayer(null);
    setDeviceId(null);
    setIsPlaying(false);
    setCurrentTrack(null);
    setError(null);
    setStatus("idle");
  }, []);

  /**
   * Beim Unmount Player aufräumen.
   */
  useEffect(() => {
    return () => {
      playerRef.current?.disconnect();
      playerRef.current = null;
      deviceIdRef.current = null;
    };
  }, []);

  /**
   * Player bei Abmeldung automatisch trennen.
   */
  useEffect(() => {
    if (!accessToken && playerRef.current) {
      disconnectPlayer();
    }
  }, [accessToken, disconnectPlayer]);

  /**
   * Verbindung weg: sofort melden. Eine andere, noch offene
   * Fehlermeldung bleibt stehen.
   */
  useEffect(() => {
    const handleOffline = () => {
      if (playerRef.current) {
        setError((current) => current ?? createError("offline"));
      }
    };

    window.addEventListener("offline", handleOffline);

    return () => window.removeEventListener("offline", handleOffline);
  }, []);

  const isOfflineError = error?.kind === "offline";

  /**
   * Verbindung wieder da und der Player lief durch:
   * Es genügt, die Meldung zu entfernen.
   */
  useEffect(() => {
    if (!isOfflineError || status !== "ready") {
      return;
    }

    return onBackOnline(() => setError(null));
  }, [isOfflineError, status]);

  /**
   * Player hat die Verbindung verloren: Meldet er sich nicht von
   * selbst zurück, wird er getrennt. Der Status "idle" löst in
   * page.tsx den Neuaufbau aus.
   */
  const needsReconnect =
    status === "not_ready" || (status === "error" && isOfflineError);

  useEffect(() => {
    if (!needsReconnect) {
      return;
    }

    let timer: number | undefined;

    const scheduleReconnect = () => {
      window.clearTimeout(timer);

      timer = window.setTimeout(() => {
        if (navigator.onLine) {
          disconnectPlayer();
        }
      }, RECONNECT_DELAY_MS);
    };

    if (navigator.onLine) {
      scheduleReconnect();
    }

    window.addEventListener("online", scheduleReconnect);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", scheduleReconnect);
    };
  }, [needsReconnect, disconnectPlayer]);

  return {
    player,
    deviceId,
    status,
    error,
    isPlaying,
    currentTrack,
    initializePlayer,
    disconnectPlayer,
    primePlayback,
    playTrack,
    pausePlayback,
    resumePlayback,
  };
}
