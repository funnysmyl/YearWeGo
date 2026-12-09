"use client";

import { useEffect, useId, useRef, useState } from "react";

import ClientIdField, { checkClientId } from "@/components/setup/ClientIdField";

import {
  LOGIN_WITH_RETURN_PATH,
  clearPendingLogin,
  isReturnFromLogin,
  markPendingLogin,
  readPendingLogin,
  replaceReturnParamWithHash,
  saveClientIdAndLogin,
} from "@/components/setup/setupLogin";

import PixelCheck from "@/components/ui/PixelCheck";

/**
 * Gesamtzahl der Schritte des Assistenten.
 */
const TOTAL_STEPS = 7;

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * Rücksprungziel des Assistenten nach der Spotify-Anmeldung.
 */
const RETURN_VIEW = "setup" as const;

/**
 * Feste Adresse des Spotify-Dashboards.
 */
const SPOTIFY_DASHBOARD_URL = "https://developer.spotify.com/dashboard";

/**
 * Vorgaben zum Kopieren für "Create app".
 */
const APP_NAME = "YearWeGo";
const APP_DESCRIPTION = "Privates Musikquiz";

/**
 * Wie lange "Kopiert" angezeigt wird.
 */
const COPIED_RESET_MS = 2000;

/**
 * Fehlercodes aus der Anmeldung und der Schritt, in dem
 * sich die Ursache beheben lässt. Alle übrigen: Schritt 6.
 */
const AUTH_ERROR_STEPS: Partial<Record<string, WizardStep>> = {
  custom_redirect_uri: 3,
  custom_invalid_client: 4,
  custom_user_not_allowed: 6,
};

type SetupWizardProps = {
  /**
   * Redirect URI aus /api/auth/status, null falls nicht verfügbar.
   */
  redirectUri: string | null;

  /**
   * true, solange der Status noch geladen wird.
   */
  isStatusLoading: boolean;

  /**
   * Status erneut abfragen, z. B. wenn die Redirect URI fehlt.
   */
  onReloadStatus: () => void;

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
   * Meldet, dass der Assistent den Fehler übernommen hat.
   */
  onAuthErrorHandled: () => void;

  /**
   * Zur Ansicht „Client ID eines Freundes eingeben“ wechseln.
   */
  onOpenFriendAccess: () => void;

  /**
   * Assistent verlassen (zurück zur Startseite).
   */
  onExit: () => void;
};

type CopyState = "idle" | "copied" | "failed";

/**
 * Hinweis nach einer fehlgeschlagenen Anmeldung.
 *
 * auth_error = Spotify hat mit einem Fehler zurückgeleitet.
 * no_return  = Anmeldung gestartet, aber Spotify hat nicht
 *              zurückgeleitet (z. B. Seite „INVALID_CLIENT“).
 */
type SetupNotice =
  | { kind: "auth_error"; code: string; message: string; step: WizardStep }
  | { kind: "no_return"; step: WizardStep };

/**
 * Kopiert über die markierte Auswahl im Eingabefeld.
 * Rückfall für Browser ohne Clipboard-API, z. B. ohne HTTPS.
 */
function copyWithSelection(input: HTMLInputElement | null): boolean {
  if (!input) {
    return false;
  }

  try {
    input.focus();
    input.select();
    input.setSelectionRange(0, input.value.length);

    return document.execCommand("copy");
  } catch {
    return false;
  }
}

type CopyFieldProps = {
  label: string;
  value: string;
  hint?: string;
};

/**
 * Schreibgeschütztes Feld mit Kopier-Button und Bestätigung.
 */
function CopyField({ label, value, hint }: CopyFieldProps) {
  const inputId = useId();

  const inputRef = useRef<HTMLInputElement>(null);

  const resetTimerRef = useRef<number | null>(null);

  const [copyState, setCopyState] = useState<CopyState>("idle");

  /**
   * Laufenden Timer beim Verlassen aufräumen.
   */
  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    let success = false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      success = copyWithSelection(inputRef.current);
    }

    if (!success) {
      /**
       * Text markiert lassen, damit er von Hand
       * kopiert werden kann.
       */
      inputRef.current?.select();
    }

    setCopyState(success ? "copied" : "failed");

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }

    resetTimerRef.current = window.setTimeout(() => {
      setCopyState("idle");
    }, COPIED_RESET_MS);
  };

  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">
        {label}
      </label>

      <div className="flex items-stretch gap-3">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          readOnly
          value={value}
          className="px-input min-w-0 flex-1"
          onFocus={(event) => event.currentTarget.select()}
        />

        <button
          type="button"
          onClick={handleCopy}
          className={
            copyState === "copied"
              ? "px-btn px-btn-grass px-btn-small w-auto shrink-0"
              : "px-btn px-btn-mana px-btn-small w-auto shrink-0"
          }
        >
          {copyState === "copied" ? "Kopiert" : "Kopieren"}
        </button>
      </div>

      <p role="status" className="mt-2 min-h-5 text-xs text-mist">
        {copyState === "copied" && `${label} kopiert.`}
        {copyState === "failed" &&
          "Kopieren nicht möglich. Der Text ist markiert, bitte von Hand kopieren."}
        {copyState === "idle" && hint}
      </p>
    </div>
  );
}

/**
 * Assistent zum Einrichten eines eigenen Spotify-Zugangs.
 *
 * 1. Premium-Abfrage
 * 2. Spotify-Dashboard öffnen
 * 3. Werte für "Create app" kopieren
 * 4. Client ID eintragen
 * 5. Speichern und Verbindung testen
 * 6. Verbindung prüfen (nach Rückkehr von Spotify)
 * 7. Fertig
 *
 * Bei Fehlern aus der Anmeldung springt der Assistent direkt
 * zu dem Schritt, in dem sich die Ursache beheben lässt.
 */
export default function SetupWizard({
  redirectUri,
  isStatusLoading,
  onReloadStatus,
  isConnected,
  isCheckingConnection,
  authErrorCode,
  authErrorMessage,
  onAuthErrorHandled,
  onOpenFriendAccess,
  onExit,
}: SetupWizardProps) {
  /**
   * Rückkehr von der Anmeldung: direkt bei Schritt 6 weiter.
   * Der Assistent wird nur im Browser angezeigt, nie vom
   * Server vorgerendert, daher ist das Lesen der Adresse hier
   * unproblematisch.
   */
  const [returnedFromLogin] = useState(() => isReturnFromLogin(RETURN_VIEW));

  /**
   * Anmeldung gestartet, aber Spotify hat nicht zurückgeleitet,
   * z. B. weil Spotify die Seite „INVALID_CLIENT“ gezeigt hat
   * und die Person die App neu geöffnet hat.
   */
  const [missedReturn] = useState(
    () => !returnedFromLogin && readPendingLogin(),
  );

  const [step, setStep] = useState<WizardStep>(
    returnedFromLogin || missedReturn ? 6 : 1,
  );

  const [notice, setNotice] = useState<SetupNotice | null>(
    missedReturn ? { kind: "no_return", step: 6 } : null,
  );

  /**
   * Zuletzt übernommener Fehlercode, damit derselbe Code
   * nicht mehrfach ausgewertet wird.
   */
  const [handledErrorCode, setHandledErrorCode] = useState<string | null>(
    null,
  );

  const [hasPremium, setHasPremium] = useState<boolean | null>(null);

  const [clientId, setClientId] = useState("");

  const [isSaving, setIsSaving] = useState(false);

  const [saveError, setSaveError] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);

  const isFirstRenderRef = useRef(true);

  const clientIdCheck = checkClientId(clientId);

  /**
   * Fehler aus der Anmeldung übernehmen: Meldung merken und
   * zum passenden Schritt springen. Nur direkt nach der
   * Rückkehr in den Assistenten, nicht bei alten Fehlern.
   */
  if (
    returnedFromLogin &&
    authErrorCode !== null &&
    authErrorCode !== handledErrorCode
  ) {
    const targetStep = AUTH_ERROR_STEPS[authErrorCode] ?? 6;

    setHandledErrorCode(authErrorCode);
    setNotice({
      kind: "auth_error",
      code: authErrorCode,
      message:
        authErrorMessage ?? "Die Anmeldung bei Spotify ist fehlgeschlagen.",
      step: targetStep,
    });
    setStep(targetStep);
  }

  /**
   * Hinweis nur in dem Schritt anzeigen, für den er gilt.
   */
  const activeNotice = notice !== null && notice.step === step ? notice : null;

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
   * Zurück-Taste von der Spotify-Fehlerseite: Safari stellt die
   * Seite oft aus dem Zwischenspeicher wieder her, ohne neu zu
   * laden. Dann den Hinweis hier anzeigen.
   */
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || !readPendingLogin()) {
        return;
      }

      clearPendingLogin();
      setIsSaving(false);
      setNotice({ kind: "no_return", step: 6 });
      setStep(6);
    };

    window.addEventListener("pageshow", handlePageShow);

    return () => {
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  /**
   * Nach der Rückkehr "?view=setup" durch den Anker "#setup"
   * ersetzen. So bleibt die Ansicht beim Neuladen erhalten,
   * ohne erneut bei Schritt 6 zu starten.
   */
  useEffect(() => {
    if (returnedFromLogin) {
      replaceReturnParamWithHash(RETURN_VIEW);
    }
  }, [returnedFromLogin]);

  /**
   * Bei jedem Schrittwechsel den Fokus auf die Überschrift
   * setzen, damit Screenreader den neuen Schritt vorlesen.
   * Beim ersten Anzeigen nicht, sonst springt die Seite.
   */
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;

      return;
    }

    headingRef.current?.focus({ preventScroll: false });
  }, [step]);

  const goBack = () => {
    if (step === 1) {
      onExit();

      return;
    }

    setStep((current) => (current > 1 ? ((current - 1) as WizardStep) : 1));
  };

  /**
   * Client ID speichern und danach zur Spotify-Anmeldung
   * mit Rückkehr in den Assistenten weiterleiten.
   */
  const handleSave = async () => {
    if (!clientIdCheck.isValid || isSaving) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const error = await saveClientIdAndLogin(clientId, RETURN_VIEW);

    if (error) {
      setSaveError(error);
      setIsSaving(false);
    }
  };

  return (
    <section className="px-panel p-6">
      <p className="text-xs text-mist">
        Schritt {step} von {TOTAL_STEPS}
      </p>

      {step === 1 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Hast du Spotify Premium?
          </h2>

          <p className="text-sm text-mist">
            Für einen eigenen Zugang legst du bei Spotify eine kleine eigene
            App an. Das dauert etwa fünf Minuten.
          </p>

          <div className="mt-6 flex gap-4">
            <button
              type="button"
              onClick={() => {
                setHasPremium(true);
                setStep(2);
              }}
              className="px-btn px-btn-grass"
            >
              Ja
            </button>

            <button
              type="button"
              onClick={() => setHasPremium(false)}
              className="px-btn px-btn-stone"
            >
              Nein
            </button>
          </div>

          {hasPremium === false && (
            <div role="alert" className="px-alert mt-6 p-4 text-sm">
              Spotify verlangt Premium, um eigene Apps anzulegen und Musik
              direkt im Browser abzuspielen. Ohne Premium ist ein eigener
              Zugang leider nicht möglich.
            </div>
          )}

          <div className="px-slot mt-6 p-4">
            <p className="text-sm text-mist">
              Hat dich jemand in der eigenen Spotify-App freigeschaltet? Dann
              brauchst du keine eigene App, sondern nur deren Client ID.
            </p>

            <button
              type="button"
              onClick={onOpenFriendAccess}
              className="px-btn px-btn-wood px-btn-small mt-4"
            >
              Client ID eines Freundes eingeben
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Spotify-Entwicklerseite öffnen
          </h2>

          <ol className="list-decimal space-y-2 pl-5 text-sm text-mist">
            <li>Öffne die Entwicklerseite. Sie startet in einem neuen Tab.</li>
            <li>Melde dich mit deinem Spotify-Konto an.</li>
            <li>
              Beim ersten Besuch: Nutzungsbedingungen bestätigen und, falls
              gefragt, die E-Mail-Adresse verifizieren.
            </li>
            <li>
              Tippe auf <span className="font-semibold text-white">„Create app“</span>.
            </li>
            <li>Komm danach hierher zurück und tippe auf „Weiter“.</li>
          </ol>

          <a
            href={SPOTIFY_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-btn px-btn-grass mt-6"
          >
            Spotify-Entwicklerseite öffnen
          </a>

          <button
            type="button"
            onClick={() => setStep(3)}
            className="px-btn px-btn-mana mt-6"
          >
            Weiter
          </button>
        </div>
      )}

      {step === 3 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            App anlegen
          </h2>

          {activeNotice?.kind === "auth_error" && (
            <div role="alert" className="px-alert mb-5 p-4 text-sm">
              <p>{activeNotice.message}</p>

              <p className="mt-3">
                Hast du die Redirect URI korrigiert und gespeichert, kannst du
                dich direkt erneut anmelden.
              </p>

              <a
                href={LOGIN_WITH_RETURN_PATH}
                onClick={markPendingLogin}
                className="px-btn px-btn-grass px-btn-small mt-4"
              >
                Erneut anmelden
              </a>
            </div>
          )}

          <p className="mb-5 text-sm text-mist">
            Fülle das Formular „Create app“ mit diesen Werten aus. „Website“
            kannst du leer lassen.
          </p>

          <div className="flex flex-col gap-4">
            <CopyField label="App name" value={APP_NAME} />

            <CopyField label="App description" value={APP_DESCRIPTION} />

            {redirectUri ? (
              <CopyField
                label="Redirect URI"
                value={redirectUri}
                hint="Einfügen und auf „Add“ tippen. Sie muss exakt so übernommen werden."
              />
            ) : isStatusLoading ? (
              <div className="px-slot p-4 text-sm text-mist">
                Redirect URI wird geladen …
              </div>
            ) : (
              <div role="alert" className="px-alert p-4 text-sm">
                <p>Die Redirect URI konnte nicht geladen werden.</p>

                <button
                  type="button"
                  onClick={onReloadStatus}
                  className="px-btn px-btn-stone px-btn-small mt-4"
                >
                  Erneut laden
                </button>
              </div>
            )}
          </div>

          <div className="px-slot mt-6 p-4">
            <h3 className="px-heading mb-3 text-base">Danach im Formular</h3>

            <ol className="list-decimal space-y-2 pl-5 text-sm text-mist">
              <li>
                Bei „Which API/SDKs are you planning to use?“ die Haken{" "}
                <span className="font-semibold text-white">Web API</span> und{" "}
                <span className="font-semibold text-white">Web Playback SDK</span>{" "}
                setzen.
              </li>
              <li>Den Nutzungsbedingungen von Spotify zustimmen (Haken).</li>
              <li>
                Auf <span className="font-semibold text-white">„Save“</span>{" "}
                tippen.
              </li>
            </ol>
          </div>

          <button
            type="button"
            onClick={() => setStep(4)}
            className="px-btn px-btn-mana mt-6"
          >
            Weiter
          </button>
        </div>
      )}

      {step === 4 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Client ID eintragen
          </h2>

          {activeNotice?.kind === "auth_error" && (
            <div role="alert" className="px-alert mb-5 p-4 text-sm">
              {activeNotice.message}
            </div>
          )}

          <ol className="mb-5 list-decimal space-y-2 pl-5 text-sm text-mist">
            <li>Öffne im Spotify-Dashboard deine neue App „YearWeGo“.</li>
            <li>
              Tippe auf <span className="font-semibold text-white">„Settings“</span>.
            </li>
            <li>
              Unter „Basic Information“ steht die{" "}
              <span className="font-semibold text-white">Client ID</span>.
              Kopiere sie und füge sie hier ein. Das Client Secret brauchst du
              nicht.
            </li>
          </ol>

          <ClientIdField value={clientId} onChange={setClientId} />

          <button
            type="button"
            onClick={() => setStep(5)}
            disabled={!clientIdCheck.isValid}
            className="px-btn px-btn-mana mt-6"
          >
            Weiter
          </button>
        </div>
      )}

      {step === 5 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Speichern und Verbindung testen
          </h2>

          <p className="text-sm text-mist">
            Die Client ID wird nur auf diesem Gerät gespeichert. Danach leitet
            YearWeGo dich zu Spotify weiter. Dort bestätigst du den Zugriff
            und kommst automatisch hierher zurück.
          </p>

          <div className="px-slot mt-5 p-4">
            <p className="text-xs text-mist">Client ID</p>

            <p className="mt-1 font-mono text-sm break-all">{clientId}</p>
          </div>

          <p className="mt-5 text-xs text-mist">
            Hinweis: Die bisherige Anmeldung in YearWeGo wird dabei beendet.
            Spotify zeigt dir danach, mit welchem Konto du dich anmeldest.
          </p>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!clientIdCheck.isValid || isSaving}
            className="px-btn px-btn-grass mt-6"
          >
            {isSaving ? "Wird gespeichert …" : "Speichern und Verbindung testen"}
          </button>

          {saveError && (
            <div role="alert" className="px-alert mt-6 p-4 text-sm">
              {saveError}
            </div>
          )}
        </div>
      )}

      {step === 6 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Verbindung prüfen
          </h2>

          {isCheckingConnection ? (
            <div role="status" className="px-slot p-4 text-sm text-mist">
              Verbindung wird geprüft …
            </div>
          ) : activeNotice?.kind === "no_return" ? (
            <div>
              <div role="alert" className="px-alert p-4 text-sm">
                <p className="font-semibold">
                  Spotify hat nicht zu YearWeGo zurückgeleitet.
                </p>

                <p className="mt-3">
                  Meist zeigt Spotify dann eine Seite mit „INVALID_CLIENT“:
                </p>

                <ul className="mt-3 list-disc space-y-1 pl-5">
                  <li>
                    „Invalid redirect URI“: Die Redirect URI fehlt im
                    Dashboard oder weicht ab. Weiter mit Schritt 3.
                  </li>
                  <li>
                    „Invalid client“: Die Client ID stimmt nicht oder die App
                    wurde gelöscht. Weiter mit Schritt 4.
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-btn px-btn-mana mt-6"
              >
                Zu Schritt 3: Redirect URI
              </button>

              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-btn px-btn-stone mt-6"
              >
                Zu Schritt 4: Client ID
              </button>

              <a
                href={LOGIN_WITH_RETURN_PATH}
                onClick={markPendingLogin}
                className="px-btn px-btn-grass mt-6"
              >
                Erneut anmelden
              </a>
            </div>
          ) : activeNotice?.kind === "auth_error" ? (
            <div>
              <div role="alert" className="px-alert p-4 text-sm">
                <p className="font-semibold">Noch nicht verbunden.</p>

                <p className="mt-3">{activeNotice.message}</p>

                {activeNotice.code === "custom_user_not_allowed" && (
                  <>
                    <ol className="mt-3 list-decimal space-y-1 pl-5">
                      <li>Öffne im Spotify-Dashboard deine App „YearWeGo“.</li>
                      <li>Tippe auf „Settings“ und dann auf „User Management“.</li>
                      <li>
                        Trage Name und E-Mail-Adresse deines Spotify-Kontos ein
                        und tippe auf „Add user“.
                      </li>
                      <li>Prüfe, ob der Besitzer der App Spotify Premium hat.</li>
                      <li>
                        Prüfe beim erneuten Anmelden, ob Spotify das richtige
                        Konto anzeigt.
                      </li>
                    </ol>

                    <p className="mt-3">
                      Gehört die App einer anderen Person? Dann muss diese
                      Person dich in ihrer App eintragen.
                    </p>
                  </>
                )}
              </div>

              {activeNotice.code === "custom_user_not_allowed" && (
                <a
                  href={SPOTIFY_DASHBOARD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-btn px-btn-mana mt-6"
                >
                  Spotify-Entwicklerseite öffnen
                </a>
              )}

              <a
                href={LOGIN_WITH_RETURN_PATH}
                onClick={markPendingLogin}
                className="px-btn px-btn-grass mt-6"
              >
                Erneut anmelden
              </a>

              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-btn px-btn-stone mt-6"
              >
                Client ID ändern
              </button>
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
                Die Spotify-App ist eingerichtet und dein Spotify-Konto ist
                angemeldet.
              </p>

              <button
                type="button"
                onClick={() => setStep(7)}
                className="px-btn px-btn-mana mt-6"
              >
                Weiter
              </button>
            </div>
          ) : (
            <div>
              <div role="alert" className="px-alert p-4 text-sm">
                <p className="font-semibold">Noch nicht verbunden.</p>

                <ul className="mt-3 list-disc space-y-1 pl-5">
                  <li>Ist die Redirect URI exakt so eingetragen?</li>
                  <li>Sind „Web API“ und „Web Playback SDK“ angehakt?</li>
                  <li>Hast du die Anmeldung bei Spotify bestätigt?</li>
                </ul>
              </div>

              <a
                href={LOGIN_WITH_RETURN_PATH}
                onClick={markPendingLogin}
                className="px-btn px-btn-grass mt-6"
              >
                Erneut anmelden
              </a>

              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-btn px-btn-stone mt-6"
              >
                Client ID ändern
              </button>
            </div>
          )}
        </div>
      )}

      {step === 7 && (
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="px-heading mt-2 mb-4 text-xl outline-none"
          >
            Fertig!
          </h2>

          <ul className="list-disc space-y-2 pl-5 text-sm text-mist">
            <li>YearWeGo nutzt jetzt die Spotify-App mit dieser Client ID.</li>
            <li>Die Musik läuft über dein Spotify-Premium-Konto.</li>
            <li>Die Einstellung gilt nur auf diesem Gerät.</li>
            <li>Im Menü steht jetzt „Zugang: Eigener Zugang“.</li>
          </ul>

          <button
            type="button"
            onClick={onExit}
            className="px-btn px-btn-grass mt-6"
          >
            Zum Spiel
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={goBack}
        className="px-btn px-btn-wood px-btn-small mt-8"
      >
        Zurück
      </button>
    </section>
  );
}
