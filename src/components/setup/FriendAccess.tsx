"use client";

import { useEffect, useState } from "react";

import ClientIdField, { checkClientId } from "@/components/setup/ClientIdField";

import {
  clearPendingLogin,
  getLoginPath,
  isReturnFromLogin,
  markPendingLogin,
  readPendingLogin,
  replaceReturnParamWithHash,
  saveClientIdAndLogin,
} from "@/components/setup/setupLogin";

import PixelCheck from "@/components/ui/PixelCheck";

/**
 * Rücksprungziel dieser Ansicht nach der Spotify-Anmeldung.
 */
const RETURN_VIEW = "friendAccess" as const;

/**
 * Anmeldung mit Rückkehr in diese Ansicht.
 */
const LOGIN_PATH = getLoginPath(RETURN_VIEW);

/**
 * Meldungen für Fehler, deren Ursache in der App der Person
 * liegt, von der die Client ID stammt. Die allgemeinen
 * Meldungen aus useSpotifyAuth sprechen von „deiner App“
 * und passen hier nicht.
 */
const FRIEND_ERROR_MESSAGES: Partial<Record<string, string>> = {
  custom_user_not_allowed:
    "Spotify verweigert den Zugriff (Fehler 403). Dein Spotify-Konto ist in der App, zu der diese Client ID gehört, nicht freigeschaltet.",
  custom_invalid_client:
    "Spotify kennt diese Client ID nicht. Prüfe, ob sie vollständig ist, oder frag nach der aktuellen Client ID. Vielleicht wurde die App gelöscht.",
  custom_redirect_uri:
    "Die Spotify-App der Person ist nicht vollständig eingerichtet: Die Redirect URI fehlt oder weicht ab. Die Person findet die richtige Adresse in YearWeGo unter „Freunde freischalten“.",
};

/**
 * Hinweis nach einer fehlgeschlagenen Anmeldung.
 */
type FriendNotice = {
  code: string;
  message: string;
};

type FriendAccessProps = {
  /**
   * true, wenn angemeldet und Zugangsstufe 2.
   */
  isConnected: boolean;

  /**
   * true, solange Anmeldung oder Zugangsstufe noch geprüft werden.
   */
  isCheckingConnection: boolean;

  /**
   * Fehlercode aus der Anmeldung, null ohne Fehler.
   */
  authErrorCode: string | null;

  /**
   * Lesbare Meldung zum Fehlercode.
   */
  authErrorMessage: string | null;

  /**
   * Meldet, dass diese Ansicht den Fehler übernommen hat.
   */
  onAuthErrorHandled: () => void;

  /**
   * Ansicht verlassen (zurück zur Startseite).
   */
  onExit: () => void;
};

/**
 * Ansicht „Client ID eines Freundes eingeben“.
 *
 * Für Personen, die in der Spotify-App einer anderen Person
 * unter „User Management“ eingetragen sind. Sie brauchen den
 * Assistenten nicht, sondern nur deren Client ID auf diesem
 * Gerät. Nach der Anmeldung kehrt Spotify in diese Ansicht
 * zurück. Sie zeigt dann das Ergebnis mit Hinweisen, die zur
 * Lage von Freunden passen: Sie haben keinen Zugriff auf das
 * Spotify-Dashboard der anderen Person.
 */
export default function FriendAccess({
  isConnected,
  isCheckingConnection,
  authErrorCode,
  authErrorMessage,
  onAuthErrorHandled,
  onExit,
}: FriendAccessProps) {
  /**
   * Rückkehr von der Anmeldung über "?view=friendAccess".
   * Die Ansicht wird nur im Browser angezeigt.
   */
  const [returnedFromLogin] = useState(() => isReturnFromLogin(RETURN_VIEW));

  /**
   * true = Ergebnis der Anmeldung anzeigen, false = Formular.
   */
  const [showResult, setShowResult] = useState(returnedFromLogin);

  /**
   * Anmeldung gestartet, aber Spotify hat nicht zurückgeleitet,
   * z. B. wegen einer falschen Client ID („INVALID_CLIENT“).
   */
  const [missedReturn, setMissedReturn] = useState(
    () => !returnedFromLogin && readPendingLogin(),
  );

  const [notice, setNotice] = useState<FriendNotice | null>(null);

  /**
   * Zuletzt übernommener Fehlercode, damit derselbe Code
   * nicht mehrfach ausgewertet wird.
   */
  const [handledErrorCode, setHandledErrorCode] = useState<string | null>(
    null,
  );

  const [clientId, setClientId] = useState("");

  const [isSaving, setIsSaving] = useState(false);

  const [saveError, setSaveError] = useState<string | null>(null);

  const clientIdCheck = checkClientId(clientId);

  /**
   * Fehler aus der Anmeldung übernehmen. Nur direkt nach der
   * Rückkehr in diese Ansicht, nicht bei alten Fehlern.
   */
  if (
    returnedFromLogin &&
    authErrorCode !== null &&
    authErrorCode !== handledErrorCode
  ) {
    setHandledErrorCode(authErrorCode);
    setNotice({
      code: authErrorCode,
      message:
        FRIEND_ERROR_MESSAGES[authErrorCode] ??
        authErrorMessage ??
        "Die Anmeldung bei Spotify ist fehlgeschlagen.",
    });
  }

  /**
   * Übernommenen Fehler im Auth-Hook zurücksetzen, damit er
   * nicht zusätzlich auf der Startseite erscheint.
   */
  useEffect(() => {
    if (returnedFromLogin && authErrorCode !== null) {
      onAuthErrorHandled();
    }
  }, [returnedFromLogin, authErrorCode, onAuthErrorHandled]);

  /**
   * Nach der Rückkehr (mit oder ohne Ergebnis) ist die
   * gestartete Anmeldung erledigt.
   */
  useEffect(() => {
    if (returnedFromLogin || missedReturn) {
      clearPendingLogin();
    }
  }, [returnedFromLogin, missedReturn]);

  /**
   * "?view=friendAccess" durch den Anker "#friendAccess"
   * ersetzen, damit Neuladen das Formular zeigt.
   */
  useEffect(() => {
    if (returnedFromLogin) {
      replaceReturnParamWithHash(RETURN_VIEW);
    }
  }, [returnedFromLogin]);

  /**
   * Zurück-Taste von der Spotify-Fehlerseite: Safari stellt die
   * Seite oft aus dem Zwischenspeicher wieder her, ohne neu zu laden.
   */
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || !readPendingLogin()) {
        return;
      }

      clearPendingLogin();
      setIsSaving(false);
      setShowResult(false);
      setMissedReturn(true);
    };

    window.addEventListener("pageshow", handlePageShow);

    return () => {
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  const handleSave = async () => {
    if (!clientIdCheck.isValid || isSaving) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setMissedReturn(false);

    const error = await saveClientIdAndLogin(clientId, RETURN_VIEW);

    if (error) {
      setSaveError(error);
      setIsSaving(false);
    }
  };

  /**
   * Buttons nach einer fehlgeschlagenen Anmeldung.
   */
  const retryButtons = (
    <>
      <a
        href={LOGIN_PATH}
        onClick={markPendingLogin}
        className="px-btn px-btn-grass mt-6"
      >
        Erneut anmelden
      </a>

      <button
        type="button"
        onClick={() => setShowResult(false)}
        className="px-btn px-btn-stone mt-6"
      >
        Client ID ändern
      </button>
    </>
  );

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading mb-4 text-xl">
        Client ID eines Freundes eingeben
      </h2>

      {showResult ? (
        isCheckingConnection ? (
          <div role="status" className="px-slot p-4 text-sm text-mist">
            Verbindung wird geprüft …
          </div>
        ) : notice ? (
          <div>
            <div role="alert" className="px-alert p-4 text-sm">
              <p className="font-semibold">Noch nicht verbunden.</p>

              <p className="mt-3">{notice.message}</p>

              {notice.code === "custom_user_not_allowed" && (
                <ol className="mt-3 list-decimal space-y-1 pl-5">
                  <li>
                    Bitte die Person, von der du die Client ID hast, dich in
                    ihrer Spotify-App unter „User Management“ einzutragen: mit
                    deinem Namen und der E-Mail-Adresse deines Spotify-Kontos.
                  </li>
                  <li>
                    Du selbst musst dafür nichts im Spotify-Dashboard tun.
                  </li>
                  <li>
                    Prüfe beim erneuten Anmelden, ob Spotify das richtige Konto
                    anzeigt. Dort kannst du das Konto auch wechseln.
                  </li>
                  <li>Die Person braucht selbst Spotify Premium.</li>
                </ol>
              )}

              <p className="mt-3">
                Bis das klappt, ist auf diesem Gerät niemand bei Spotify
                angemeldet. Über „Zugang zurücksetzen“ im Menü entfernst du die
                Client ID wieder.
              </p>
            </div>

            {retryButtons}
          </div>
        ) : isConnected ? (
          <div>
            <div
              role="status"
              className="px-success flex items-center justify-center gap-3 p-4"
            >
              <PixelCheck />

              <span className="font-semibold">Verbunden</span>
            </div>

            <p className="mt-4 text-sm text-mist">
              Dein Spotify-Konto ist über die App deines Freundes angemeldet.
              Die Musik läuft über dein eigenes Konto.
            </p>

            <button
              type="button"
              onClick={onExit}
              className="px-btn px-btn-grass mt-6"
            >
              Zum Spiel
            </button>
          </div>
        ) : (
          <div>
            <div role="alert" className="px-alert p-4 text-sm">
              <p className="font-semibold">Noch nicht verbunden.</p>

              <ul className="mt-3 list-disc space-y-1 pl-5">
                <li>Hast du die Anmeldung bei Spotify bestätigt?</li>
                <li>Hast du dich mit dem richtigen Spotify-Konto angemeldet?</li>
                <li>Ist die Client ID vollständig?</li>
              </ul>
            </div>

            {retryButtons}
          </div>
        )
      ) : (
        <div>
          <p className="text-sm text-mist">
            Hat dich jemand in der eigenen Spotify-App freigeschaltet, gib hier
            deren Client ID ein. Eine eigene App und den Assistenten brauchst
            du dann nicht.
          </p>

          <div className="px-slot mt-5 p-4">
            <h3 className="px-heading mb-3 text-base">Voraussetzungen</h3>

            <ul className="list-disc space-y-2 pl-5 text-sm text-mist">
              <li>
                Die Person hat dich in ihrer App unter{" "}
                <span className="font-semibold text-white">
                  „User Management“
                </span>{" "}
                mit der E-Mail-Adresse deines Spotify-Kontos eingetragen.
              </li>
              <li>Du hast ihre Client ID bekommen (32 Zeichen).</li>
              <li>Für die Wiedergabe im Browser brauchst du Spotify Premium.</li>
              <li>
                Einen Zugang zum Spotify-Dashboard brauchst du nicht. Du meldest
                dich mit deinem normalen Spotify-Konto an.
              </li>
            </ul>
          </div>

          {missedReturn && (
            <div role="alert" className="px-alert mt-5 p-4 text-sm">
              <p className="font-semibold">
                Spotify hat nicht zu YearWeGo zurückgeleitet.
              </p>

              <p className="mt-3">
                Zeigte Spotify „INVALID_CLIENT“? Prüfe, ob die Client ID
                vollständig ist. Stimmt sie, muss die Person, von der du sie
                hast, ihre App im Spotify-Dashboard prüfen (Redirect URI).
              </p>
            </div>
          )}

          <div className="mt-5">
            <ClientIdField
              value={clientId}
              onChange={setClientId}
              emptyHint="Füge hier die Client ID ein, die du bekommen hast."
            />
          </div>

          <p className="mt-4 text-xs text-mist">
            Die Client ID wird nur auf diesem Gerät gespeichert. Die bisherige
            Anmeldung in YearWeGo wird dabei beendet. Spotify zeigt dir danach,
            mit welchem Konto du dich anmeldest.
          </p>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!clientIdCheck.isValid || isSaving}
            className="px-btn px-btn-grass mt-6"
          >
            {isSaving ? "Wird gespeichert …" : "Speichern und anmelden"}
          </button>

          {saveError && (
            <div role="alert" className="px-alert mt-6 p-4 text-sm">
              {saveError}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onExit}
        className="px-btn px-btn-wood px-btn-small mt-8"
      >
        Zurück
      </button>
    </section>
  );
}
