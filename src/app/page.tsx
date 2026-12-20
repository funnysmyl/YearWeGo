"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import SpotifyAuth from "@/components/auth/SpotifyAuth";

import DigitalGameScreen, {
  type DigitalGameSource,
} from "@/components/game/DigitalGameScreen";

import GameScreen from "@/components/game/GameScreen";

import HelpInfo from "@/components/info/HelpInfo";

import PrivacyInfo from "@/components/info/PrivacyInfo";

import PlaylistPicker from "@/components/playlists/PlaylistPicker";

import YearReview from "@/components/playlists/YearReview";

import QRScanner from "@/components/scanner/QRScanner";

import FriendAccess from "@/components/setup/FriendAccess";

import FriendsGuide from "@/components/setup/FriendsGuide";

import SetupWizard from "@/components/setup/SetupWizard";

import { readApiErrorMessage } from "@/components/setup/setupLogin";

import ConfirmDialog from "@/components/ui/ConfirmDialog";

import MenuButton from "@/components/ui/MenuButton";

import ReloadButton from "@/components/ui/ReloadButton";

import SideMenu from "@/components/ui/SideMenu";

import SpotifyErrorNotice from "@/components/ui/SpotifyErrorNotice";

import VersionPicker from "@/components/versions/VersionPicker";

import {
  ACCESS_LEVEL_LABELS,
  MENU_SECTIONS,
  getViewLabel,
  getViewMinLevel,
  getVisibleMenuItems,
  type MenuAction,
} from "@/components/ui/menuItems";

import { useAccessLevel } from "@/hooks/useAccessLevel";

import { useAppView } from "@/hooks/useAppView";

import { usePlaylistDeck } from "@/hooks/usePlaylistDeck";

import { useSpotifyAuth } from "@/hooks/useSpotifyAuth";

import { useSpotifyPlayer } from "@/hooks/useSpotifyPlayer";

import { gameReducer, initialGameState } from "@/lib/game/gameState";

import { findSongByCardId } from "@/lib/game/songDatabase";

import { parseQRCode } from "@/lib/scanner/parseQR";

import {
  SpotifyApiError,
  resolveShortLink,
  toErrorInfo,
} from "@/lib/spotify/client";

import { ERROR_MESSAGES, OTHER_ERROR_MESSAGES } from "@/lib/spotify/errorMessages";

import type { AppView } from "@/types/access";

import type { Song, SpotifyTrackUri } from "@/types/song";

/**
 * Ein gestartetes digitales Spiel.
 */
type DigitalGame = {
  /**
   * Nummer des Spiels. Eine neue Nummer mischt einen neuen Stapel.
   */
  id: number;

  source: DigitalGameSource;

  /**
   * Songs und Anzahl der Playlists beim Start,
   * nur für Spiele aus der Playlist-Auswahl.
   */
  playlistSongs: Song[];
  playlistCount: number;
};

/**
 * Leerer Playlist-Stapel für Spiele mit Hitster-Versionen.
 */
const NO_SONGS: Song[] = [];

/**
 * Anzeige-Texte und Farben für den Player-Status.
 */
const PLAYER_STATUS = {
  idle: { label: "Wird verbunden …", color: "#f7c843" },
  loading: { label: "Wird verbunden …", color: "#f7c843" },
  ready: { label: "Bereit", color: "#4fae3a" },
  not_ready: { label: "Offline", color: "#e08a35" },
  error: { label: "Fehler", color: "#c43c35" },
} as const;

/**
 * Maximale Länge, mit der ein gelesener QR-Inhalt
 * in einer Fehlermeldung angezeigt wird.
 */
const MAX_SHOWN_CODE_LENGTH = 80;

/**
 * Spielphasen, deren Bereich automatisch in die
 * Bildschirmmitte gescrollt wird.
 */
const CENTERED_PHASES = ["scanning", "resolving", "round"] as const;

/**
 * Ansichten mit eigener Oberfläche. Alle übrigen außer
 * "home" zeigen den Platzhalter „Kommt bald“.
 */
const IMPLEMENTED_VIEWS: readonly AppView[] = [
  "home",
  "setup",
  "friendAccess",
  "friends",
  "versions",
  "playlists",
  "yearReview",
  "digital",
  "help",
  "privacy",
];

/**
 * Kürzt den gelesenen QR-Inhalt für die Anzeige.
 */
function shortenScannedText(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");

  if (trimmed.length <= MAX_SHOWN_CODE_LENGTH) {
    return trimmed;
  }

  return `${trimmed.slice(0, MAX_SHOWN_CODE_LENGTH)}…`;
}

/**
 * Prüft, ob zwei Listen dieselben Kürzel enthalten,
 * unabhängig von der Reihenfolge.
 */
function hasSameCodes(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((code) => b.includes(code));
}

/**
 * Prüft, ob ein Fehler beim Öffnen eines Kurzlinks dauerhaft ist.
 * Fehlende Verbindung, Serverfehler und zu viele Anfragen (429)
 * sind es nicht, der Code darf dann erneut gescannt werden.
 */
function isPermanentLinkError(err: unknown): boolean {
  return (
    err instanceof SpotifyApiError &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 429
  );
}

export default function Home() {
  /**
   * Einzige Instanz des Auth-Hooks.
   * Wird an SpotifyAuth weitergegeben, damit alle
   * Bereiche denselben Anmeldestatus verwenden.
   */
  const auth = useSpotifyAuth();

  /**
   * Zugangsstufe dieses Geräts (0 = Gast, 1 = Basis, 2 = eigener Zugang).
   */
  const accessLevel = useAccessLevel(auth.isAuthenticated);

  /**
   * Einzige Instanz des Playlist-Hooks. Liegt hier und nicht
   * in der Ansicht, damit Auswahl und Kartenstapel beim
   * Wechsel der Ansicht erhalten bleiben.
   */
  const playlistDeck = usePlaylistDeck(auth.refreshToken);

  const {
    status: playerStatus,
    error: playerError,
    isPlaying,
    initializePlayer,
    disconnectPlayer,
    primePlayback,
    playTrack,
    pausePlayback,
    resumePlayback,
  } = useSpotifyPlayer(auth.accessToken);

  const [game, dispatch] = useReducer(gameReducer, initialGameState);

  /**
   * Seitenmenü offen oder geschlossen.
   */
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  /**
   * Bestätigungsdialog „Zugang zurücksetzen“.
   */
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);

  const [isResetting, setIsResetting] = useState(false);

  const [resetError, setResetError] = useState<string | null>(null);

  /**
   * Aktuell gewählte Ansicht. Steht im Anker der Adresse
   * (z. B. "#setup") und bleibt so beim Neuladen erhalten.
   * Nach der Anmeldung kann der Callback per "?view=setup"
   * oder "?view=friendAccess" in eine Ansicht zurückleiten.
   * goBack öffnet die vorherige Ansicht („Zurück“).
   */
  const { view, setView, goBack } = useAppView();

  /**
   * Kürzel der angekreuzten Hitster-Versionen. Liegt hier, damit
   * die Auswahl beim Wechsel der Ansicht erhalten bleibt.
   */
  const [selectedVersionCodes, setSelectedVersionCodes] = useState<string[]>([]);

  /**
   * Laufendes digitales Spiel, null = noch keins gestartet.
   */
  const [digitalGame, setDigitalGame] = useState<DigitalGame | null>(null);

  /**
   * Welcher Spielmodus zuletzt einen Song gestartet hat. Beide
   * teilen sich einen Player. So setzt „Abspielen“ nie den Song
   * des jeweils anderen Modus fort.
   */
  const [playbackOwner, setPlaybackOwner] = useState<"scan" | "digital" | null>(
    null,
  );

  /**
   * Menü-Button, der beim Schließen des Menüs
   * den Fokus zurückbekommt.
   */
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  /**
   * Bereits abgelehnte QR-Inhalte samt Fehlermeldung.
   * Verhindert, dass derselbe ungültige Code erneut
   * ausgewertet oder ein Kurzlink mehrfach aufgelöst wird.
   */
  const rejectedCodesRef = useRef<Map<string, string>>(new Map());

  /**
   * Der gerade aktive Spielbereich (Scanner, Kurzlink oder Runde).
   * Es ist immer nur einer davon sichtbar, daher reicht eine Referenz.
   */
  const activeSectionRef = useRef<HTMLDivElement | null>(null);

  const currentPlayerStatus = PLAYER_STATUS[playerStatus];

  const isPlayerReady = playerStatus === "ready";

  /**
   * Ansicht, die tatsächlich angezeigt wird.
   * Reicht die Stufe für die gewählte Ansicht nicht
   * (mehr) aus, z. B. nach dem Abmelden, gilt "home".
   */
  const currentView: AppView =
    getViewMinLevel(view) <= accessLevel.level ? view : "home";

  /**
   * Nach dem Neuladen ist die Stufe kurz noch unbekannt.
   * Solange eine höhere Ansicht gewählt ist, wird nichts
   * angezeigt, statt kurz die Startseite aufblitzen zu lassen.
   */
  const isViewPending = view !== currentView && accessLevel.isLoading;

  const visibleMenuItems = getVisibleMenuItems(accessLevel.level);

  const menuHeaderNote = accessLevel.isLoading
    ? "Zugang wird geprüft …"
    : `Zugang: ${ACCESS_LEVEL_LABELS[accessLevel.level]}`;

  /**
   * Verbunden über eine eigene Client ID (Stufe 2) und angemeldet.
   * Gilt für den Assistenten und die Freund-Ansicht.
   */
  const isCustomConnected = auth.isAuthenticated && accessLevel.level === 2;

  /**
   * Anmeldung oder Zugangsstufe werden noch geprüft.
   */
  const isCheckingConnection = auth.isLoading || accessLevel.isLoading;

  /**
   * Menü öffnen bzw. schließen.
   */
  const toggleMenu = useCallback(() => {
    setIsMenuOpen((open) => !open);
  }, []);

  const closeMenu = useCallback(() => {
    setIsMenuOpen(false);
  }, []);

  /**
   * Menüpunkt gewählt: Ansicht wechseln und Menü schließen.
   * Eine laufende Runde wird dabei weder pausiert noch beendet.
   */
  const openView = useCallback(
    (nextView: AppView) => {
      setView(nextView);
      setIsMenuOpen(false);
    },
    [setView],
  );

  /**
   * Hitster-Version an- oder abwählen.
   */
  const toggleVersion = useCallback((code: string) => {
    setSelectedVersionCodes((codes) =>
      codes.includes(code)
        ? codes.filter((current) => current !== code)
        : [...codes, code],
    );
  }, []);

  /**
   * Neues digitales Spiel beginnen. Läuft noch ein Song
   * aus dem vorherigen Spiel, wird er gestoppt.
   */
  const startDigitalGame = (game: Omit<DigitalGame, "id">) => {
    if (playbackOwner === "digital") {
      void pausePlayback();
    }

    setDigitalGame({ ...game, id: (digitalGame?.id ?? 0) + 1 });
  };

  /**
   * „Digital spielen“ in der Versionsliste: Die Karten kommen
   * aus den angekreuzten Hitster-Versionen. Bei unveränderter
   * Auswahl geht das laufende Spiel weiter.
   */
  const playVersions = () => {
    const isSameGame =
      digitalGame?.source.kind === "version" &&
      hasSameCodes(digitalGame.source.codes, selectedVersionCodes);

    if (!isSameGame) {
      startDigitalGame({
        source: { kind: "version", codes: selectedVersionCodes },
        playlistSongs: NO_SONGS,
        playlistCount: 0,
      });
    }

    setView("digital");
  };

  /**
   * „Digital spielen“ in der Playlist-Auswahl: Der Stapel
   * kommt aus den Playlists. Wurde er nicht neu geladen,
   * geht das laufende Spiel weiter.
   */
  const playPlaylists = () => {
    const isSameGame =
      digitalGame?.source.kind === "playlist" &&
      digitalGame.playlistSongs === playlistDeck.deck;

    if (!isSameGame) {
      startDigitalGame({
        source: { kind: "playlist" },
        playlistSongs: playlistDeck.deck,
        playlistCount: playlistDeck.deckPlaylistCount,
      });
    }

    setView("digital");
  };

  /**
   * Song einer digitalen Karte starten.
   */
  const playDigitalTrack = (trackUri: SpotifyTrackUri): Promise<boolean> => {
    setPlaybackOwner("digital");

    return playTrack(trackUri);
  };

  /**
   * Song einer gescannten Karte starten.
   */
  const playScannedTrack = (trackUri: SpotifyTrackUri): Promise<boolean> => {
    setPlaybackOwner("scan");

    return playTrack(trackUri);
  };

  /**
   * Gescannte Karte fortsetzen. Lief zuletzt eine digitale
   * Karte, beginnt der Song der gescannten Karte von vorn.
   */
  const resumeScannedTrack = async (trackUri: SpotifyTrackUri) => {
    if (playbackOwner === "scan") {
      await resumePlayback();
    } else {
      await playScannedTrack(trackUri);
    }
  };

  /**
   * Menüpunkt mit Aktion gewählt: Menü schließen und Aktion starten.
   */
  const runMenuAction = useCallback((action: MenuAction) => {
    setIsMenuOpen(false);

    if (action === "resetAccess") {
      setResetError(null);
      setIsResetDialogOpen(true);
    }
  }, []);

  /**
   * Zugang zurücksetzen: Client ID und Tokens auf dem Server
   * löschen, danach Anmeldung und Stufe neu laden, den Player
   * trennen und zur Startseite wechseln.
   */
  const handleResetAccess = async () => {
    if (isResetting) {
      return;
    }

    setIsResetting(true);
    setResetError(null);

    try {
      const response = await fetch("/api/auth/client-id", {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);

        setResetError(
          readApiErrorMessage(data) ??
            `Zurücksetzen fehlgeschlagen (HTTP ${response.status}).`,
        );
        setIsResetting(false);

        return;
      }

      /**
       * Erst die Anmeldung neu laden, damit der Player nach dem
       * Trennen nicht mit dem alten Token neu verbunden wird.
       */
      await auth.refreshToken();

      disconnectPlayer();

      await accessLevel.reload();

      setDigitalGame(null);
      setPlaybackOwner(null);
      setView("home");
      setIsResetDialogOpen(false);
      setIsResetting(false);
    } catch {
      setResetError(ERROR_MESSAGES.offline);
      setIsResetting(false);
    }
  };

  /**
   * Player nach der Anmeldung automatisch verbinden.
   */
  useEffect(() => {
    if (auth.isAuthenticated && playerStatus === "idle") {
      void initializePlayer();
    }
  }, [auth.isAuthenticated, playerStatus, initializePlayer]);

  /**
   * Scrollt den aktiven Spielbereich in die Bildschirmmitte.
   *
   * - Zwei Frames warten, bis React und der Browser das
   *   neue Layout vollständig berechnet haben.
   * - visualViewport liefert auf dem iPhone die wirklich
   *   sichtbare Höhe (ohne Safari-Leisten).
   * - Ist der Bereich höher als der Bildschirm, wird er
   *   oben bündig statt abgeschnitten angezeigt.
   * - Bei „Bewegung reduzieren“ wird ohne Animation gesprungen.
   */
  const centerActiveSection = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const element = activeSectionRef.current;

        if (!element) {
          return;
        }

        const prefersReducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;

        const viewportHeight =
          window.visualViewport?.height ?? window.innerHeight;

        const rect = element.getBoundingClientRect();

        const offset = Math.max(16, (viewportHeight - rect.height) / 2);

        const target = Math.max(0, window.scrollY + rect.top - offset);

        window.scrollTo({
          top: target,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
      });
    });
  }, []);

  /**
   * Bei jedem Wechsel in eine Spielphase den
   * zugehörigen Bereich mittig anzeigen.
   */
  useEffect(() => {
    if ((CENTERED_PHASES as readonly string[]).includes(game.phase)) {
      centerActiveSection();
    }
  }, [game.phase, centerActiveSection]);

  /**
   * Code ablehnen und Meldung anzeigen.
   */
  const rejectCode = (decodedText: string, message: string) => {
    rejectedCodesRef.current.set(decodedText, message);

    dispatch({ type: "SCAN_REJECTED", message });
  };

  /**
   * Runde mit einem Spotify-Track starten.
   * Der Song startet automatisch, sobald die Spieloberfläche erscheint.
   */
  const startRound = (spotifyTrackUri: SpotifyTrackUri, cardId: string | null) => {
    dispatch({
      type: "CARD_SCANNED",
      card: { spotifyTrackUri, cardId },
    });
  };

  /**
   * Gescannten QR-Code auswerten.
   *
   * true  = Code angenommen, Scanner schließt.
   * false = Code abgelehnt, Scanner sucht weiter.
   */
  const handleScan = (decodedText: string): boolean => {
    const knownError = rejectedCodesRef.current.get(decodedText);

    if (knownError) {
      dispatch({ type: "SCAN_REJECTED", message: knownError });
      return false;
    }

    const parsed = parseQRCode(decodedText);

    switch (parsed.kind) {
      case "invalid":
        /**
         * Gelesenen Inhalt mit anzeigen, damit z. B. Weiterleitungs-Links
         * von QR-Generatoren sofort erkennbar sind.
         */
        rejectCode(
          decodedText,
          `${parsed.reason} Gelesen: „${shortenScannedText(decodedText)}“`,
        );
        return false;

      case "spotify":
        startRound(parsed.spotifyTrackUri, null);
        return true;

      case "card": {
        /**
         * Eigene Karten-IDs (z. B. hitster://song/001) brauchen
         * einen Eintrag in songs.json, um den Song zu finden.
         */
        const song = findSongByCardId(parsed.cardId);

        if (!song) {
          rejectCode(decodedText, `Karte „${parsed.cardId}“ ist nicht in der Songliste.`);
          return false;
        }

        startRound(song.spotifyTrackUri, parsed.cardId);
        return true;
      }

      case "shortlink":
        dispatch({ type: "RESOLVE_STARTED" });

        void resolveShortLink(parsed.url)
          .then((trackUri) => startRound(trackUri, null))
          .catch((err: unknown) => {
            const { message } = toErrorInfo(
              err,
              OTHER_ERROR_MESSAGES.shortLinkFailed,
            );

            /**
             * Nur dauerhafte Fehler merken, keine Netzwerkprobleme.
             */
            if (isPermanentLinkError(err)) {
              rejectedCodesRef.current.set(decodedText, message);
            }

            dispatch({ type: "RESOLVE_FAILED", message });
          });

        return true;

      default:
        return false;
    }
  };

  /**
   * "Karte scannen": Tonausgabe freischalten und Kamera öffnen.
   * Das Freischalten muss direkt im Tipp passieren, damit der
   * Song nach dem Scan ohne weiteren Tipp starten darf.
   */
  const handleStartScan = () => {
    primePlayback();

    /**
     * Läuft noch ein Song aus dem digitalen Spiel, stoppen.
     */
    if (playbackOwner === "digital") {
      void pausePlayback();
    }

    dispatch({ type: "START_SCAN" });
  };

  /**
   * "Nächste Karte": Tonausgabe freischalten, Musik stoppen
   * und Kamera direkt öffnen.
   */
  const handleNextCard = () => {
    primePlayback();

    void pausePlayback();

    dispatch({ type: "NEXT_CARD" });
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center px-4 pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-[max(3rem,env(safe-area-inset-bottom))]">
      {/**
       * Menü-Button oben links.
       * Liegt fixiert über dem Seitenmenü und schließt es auch wieder.
       */}
      <MenuButton
        ref={menuButtonRef}
        isOpen={isMenuOpen}
        onClick={toggleMenu}
      />

      {/**
       * Neuladen-Button oben rechts.
       * Ersetzt in der Home-Bildschirm-App das fehlende
       * „Zum Aktualisieren ziehen“.
       */}
      <ReloadButton />

      {/**
       * Seitenmenü mit den Menüpunkten der aktuellen Zugangsstufe.
       * Bereiche ohne sichtbare Punkte werden ausgeblendet.
       */}
      <SideMenu
        isOpen={isMenuOpen}
        onClose={closeMenu}
        headerNote={menuHeaderNote}
        returnFocusRef={menuButtonRef}
      >
        <nav aria-label="Bereiche" className="flex flex-col gap-4">
          {MENU_SECTIONS.map((section) => {
            const items = visibleMenuItems.filter(
              (item) => item.section === section,
            );

            if (items.length === 0) {
              return null;
            }

            return (
              <section key={section} className="px-slot p-4">
                <h3 className="px-heading mb-4 text-lg">{section}</h3>

                <ul className="flex flex-col gap-4">
                  {items.map((item) => {
                    if (item.kind === "action") {
                      return (
                        <li key={item.action}>
                          <button
                            type="button"
                            onClick={() => runMenuAction(item.action)}
                            className="px-btn px-btn-wood px-btn-small"
                          >
                            {item.label}
                          </button>
                        </li>
                      );
                    }

                    const isActive = item.view === currentView;

                    return (
                      <li key={item.view}>
                        <button
                          type="button"
                          onClick={() => openView(item.view)}
                          aria-current={isActive ? "page" : undefined}
                          className={
                            isActive
                              ? "px-btn px-btn-mana px-btn-small"
                              : "px-btn px-btn-wood px-btn-small"
                          }
                        >
                          {item.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>
      </SideMenu>

      <div className="w-full max-w-md">
        <header className="mb-10 text-center">
          {/**
           * Der Titel führt aus jeder Ansicht zur Startseite.
           * px-title steht am Button, weil Browser den
           * Textschatten nicht an Buttons vererben.
           */}
          <h1>
            <button
              type="button"
              onClick={() => setView("home")}
              aria-label="YearWeGo – zur Startseite"
              className="px-title cursor-pointer text-5xl focus-visible:outline-3 focus-visible:outline-offset-8 focus-visible:outline-gold sm:text-6xl"
            >
              YearWeGo
            </button>
          </h1>
        </header>

        {/**
         * Assistent für den eigenen Spotify-Zugang.
         */}
        {currentView === "setup" && (
          <SetupWizard
            redirectUri={accessLevel.redirectUri}
            isStatusLoading={accessLevel.isLoading}
            onReloadStatus={() => void accessLevel.reload()}
            isConnected={isCustomConnected}
            isCheckingConnection={isCheckingConnection}
            authErrorCode={auth.errorCode}
            authErrorMessage={auth.error}
            onAuthErrorHandled={auth.clearError}
            onOpenFriendAccess={() => setView("friendAccess")}
            onExit={goBack}
          />
        )}

        {/**
         * Client ID eines Freundes eingeben (ohne Assistent).
         * Spotify leitet nach der Anmeldung hierher zurück.
         */}
        {currentView === "friendAccess" && (
          <FriendAccess
            isConnected={isCustomConnected}
            isCheckingConnection={isCheckingConnection}
            authErrorCode={auth.errorCode}
            authErrorMessage={auth.error}
            onAuthErrorHandled={auth.clearError}
            onExit={goBack}
          />
        )}

        {/**
         * Anleitung „Freunde freischalten“.
         */}
        {currentView === "friends" && (
          <FriendsGuide
            redirectUri={accessLevel.redirectUri}
            isStatusLoading={accessLevel.isLoading}
            onExit={goBack}
          />
        )}

        {/**
         * Hitster-Versionen auswählen und digital spielen.
         */}
        {currentView === "versions" && (
          <VersionPicker
            selectedCodes={selectedVersionCodes}
            onToggle={toggleVersion}
            onPlayDigital={playVersions}
            onExit={goBack}
          />
        )}

        {/**
         * Playlists auswählen und Kartenstapel laden.
         */}
        {currentView === "playlists" && (
          <PlaylistPicker
            deck={playlistDeck}
            onPlayDigital={playPlaylists}
            onExit={goBack}
          />
        )}

        {/**
         * Jahre des geladenen Playlist-Stapels prüfen und korrigieren.
         */}
        {currentView === "yearReview" && (
          <YearReview
            songs={playlistDeck.deck}
            onChoosePlaylists={() => setView("playlists")}
            onExit={goBack}
          />
        )}

        {/**
         * Hilfe für Spieler.
         */}
        {currentView === "help" && <HelpInfo onExit={goBack} />}

        {/**
         * Datenschutzerklärung mit Löschen der gespeicherten Playlists.
         */}
        {currentView === "privacy" && <PrivacyInfo onExit={goBack} />}

        {/**
         * Digitales Spiel. Bleibt in anderen Ansichten versteckt
         * eingebunden, damit Stapel und Karte erhalten bleiben.
         * Ein neues Spiel bekommt über den key einen neuen Stapel.
         */}
        <div hidden={currentView !== "digital"}>
          <DigitalGameScreen
            key={digitalGame?.id ?? 0}
            source={digitalGame?.source ?? null}
            playlistSongs={digitalGame?.playlistSongs ?? NO_SONGS}
            playlistCount={digitalGame?.playlistCount ?? 0}
            isAuthenticated={auth.isAuthenticated}
            isPlayerReady={isPlayerReady}
            isPlaying={isPlaying && playbackOwner === "digital"}
            isPlaybackOwner={playbackOwner === "digital"}
            error={playerError}
            onPrimePlayback={primePlayback}
            onPlay={playDigitalTrack}
            onPause={pausePlayback}
            onResume={resumePlayback}
            onChooseVersions={() => setView("versions")}
            onChoosePlaylists={
              getViewMinLevel("playlists") <= accessLevel.level
                ? () => setView("playlists")
                : null
            }
            onGoHome={() => setView("home")}
            onExit={goBack}
          />
        </div>

        {/**
         * Platzhalter für alle noch nicht umgesetzten Ansichten.
         */}
        {!IMPLEMENTED_VIEWS.includes(currentView) && (
          <section className="px-panel p-6 text-center">
            <h2 className="px-heading text-xl">{getViewLabel(currentView)}</h2>

            <p className="mt-3 text-mist">Kommt bald.</p>

            <button
              type="button"
              onClick={goBack}
              className="px-btn px-btn-wood px-btn-small mt-6"
            >
              Zurück
            </button>
          </section>
        )}

        {/**
         * Spielbereich bleibt immer eingebunden und wird in anderen
         * Ansichten nur versteckt. So läuft eine Runde weiter und
         * startet beim Zurückkehren nicht neu.
         */}
        <div hidden={currentView !== "home" || isViewPending}>
          <div className="flex flex-col gap-8">
            <SpotifyAuth auth={auth} />

            {auth.isAuthenticated &&
              (isPlayerReady ? (
                /**
                 * Schlanke Statuszeile ohne Kasten:
                 * grüner Punkt + grüner Text, zentriert
                 * direkt unter dem Spotify-Panel.
                 */
                <div
                  role="status"
                  className="-mt-3 flex items-center justify-center gap-3"
                >
                  <span
                    className="px-dot"
                    style={{ backgroundColor: currentPlayerStatus.color }}
                    aria-hidden="true"
                  />

                  <span className="font-semibold text-[#7fd36a] [text-shadow:2px_2px_0_var(--ink)]">
                    Spotify-Player bereit
                  </span>
                </div>
              ) : (
                <section className="px-panel p-6">
                  <h2 className="px-heading mb-4 text-xl">Spotify-Player</h2>

                  <div className="px-slot flex items-center gap-3 p-4">
                    <span
                      className="px-dot"
                      style={{ backgroundColor: currentPlayerStatus.color }}
                      aria-hidden="true"
                    />

                    <p className="text-mist">
                      Status:{" "}
                      <span className="font-semibold text-white">
                        {currentPlayerStatus.label}
                      </span>
                    </p>
                  </div>

                  {playerError && game.phase !== "round" && (
                    <SpotifyErrorNotice error={playerError} className="mt-5" />
                  )}

                  {(playerStatus === "error" || playerStatus === "not_ready") && (
                    <button
                      onClick={disconnectPlayer}
                      className="px-btn px-btn-grass mt-6"
                    >
                      Player neu verbinden
                    </button>
                  )}
                </section>
              ))}

            {/**
             * Der Player meldet eine fehlende Verbindung oft erst
             * spät. Bis dahin steht der Hinweis hier.
             */}
            {auth.isAuthenticated &&
              isPlayerReady &&
              game.phase !== "round" &&
              playerError?.kind === "offline" && (
                <SpotifyErrorNotice error={playerError} />
              )}

            {auth.isAuthenticated && game.phase === "idle" && (
              <button
                onClick={handleStartScan}
                disabled={!isPlayerReady}
                className="px-btn px-btn-mana py-5 text-xl"
              >
                {isPlayerReady ? "Karte scannen" : "Player verbindet …"}
              </button>
            )}

            {auth.isAuthenticated && game.phase === "scanning" && (
              <div ref={activeSectionRef} className="flex flex-col gap-5">
                {game.errorMessage && (
                  <div role="alert" className="px-alert p-4 text-sm break-all">
                    {game.errorMessage}
                  </div>
                )}

                {/**
                 * onStarted: Sobald das Kamerabild läuft, hat der
                 * Scanner seine endgültige Höhe – dann erneut zentrieren.
                 */}
                <QRScanner
                  onScan={handleScan}
                  onStarted={centerActiveSection}
                  onClose={() => dispatch({ type: "CANCEL_SCAN" })}
                />
              </div>
            )}

            {auth.isAuthenticated && game.phase === "resolving" && (
              <div ref={activeSectionRef}>
                <section className="px-panel p-6 text-center">
                  <p className="px-heading text-lg">Spotify-Link wird geöffnet …</p>

                  <button
                    onClick={() => dispatch({ type: "CANCEL_SCAN" })}
                    className="px-btn px-btn-wood px-btn-small mt-6"
                  >
                    Abbrechen
                  </button>
                </section>
              </div>
            )}

            {auth.isAuthenticated && game.phase === "round" && game.card && (
              <div ref={activeSectionRef}>
                <GameScreen
                  key={game.round}
                  isPlaying={isPlaying && playbackOwner === "scan"}
                  error={playerError}
                  onPlay={() => playScannedTrack(game.card!.spotifyTrackUri)}
                  onPause={pausePlayback}
                  onResume={() => resumeScannedTrack(game.card!.spotifyTrackUri)}
                  onNextCard={handleNextCard}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/**
       * Bestätigung vor dem Zurücksetzen des Zugangs.
       */}
      <ConfirmDialog
        open={isResetDialogOpen}
        title="Zugang zurücksetzen?"
        confirmLabel="Zurücksetzen"
        isBusy={isResetting}
        error={resetError}
        onConfirm={() => void handleResetAccess()}
        onCancel={() => setIsResetDialogOpen(false)}
      >
        <p>
          Die gespeicherte Client ID und die Spotify-Anmeldung werden auf
          diesem Gerät gelöscht. Danach bist du wieder Gast.
        </p>

        <p className="mt-3">
          Deine Spotify-App im Dashboard bleibt bestehen. Du kannst sie über
          „Eigenen Spotify-Zugang einrichten“ jederzeit wieder eintragen.
        </p>
      </ConfirmDialog>
    </main>
  );
}
