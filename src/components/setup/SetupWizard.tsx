"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * Gesamtzahl der Schritte des Assistenten.
 * Schritte 4 bis 7 folgen später.
 */
const TOTAL_STEPS = 7;

/**
 * Bisher umgesetzte Schritte.
 */
type WizardStep = 1 | 2 | 3;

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
   * Assistent verlassen (zurück zur Startseite).
   */
  onExit: () => void;
};

type CopyState = "idle" | "copied" | "failed";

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
 * Teil 1: Premium-Abfrage, Spotify-Dashboard öffnen,
 * Werte für "Create app" kopieren.
 */
export default function SetupWizard({
  redirectUri,
  isStatusLoading,
  onReloadStatus,
  onExit,
}: SetupWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);

  const [hasPremium, setHasPremium] = useState<boolean | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);

  const isFirstRenderRef = useRef(true);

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

    setStep((current) => (current === 3 ? 2 : 1));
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
            disabled
            className="px-btn px-btn-mana mt-6"
          >
            Weiter
          </button>

          <p className="mt-3 text-center text-xs text-mist">
            Die nächsten Schritte folgen in Kürze.
          </p>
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
