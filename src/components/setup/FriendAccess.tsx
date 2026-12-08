"use client";

import { useEffect, useState } from "react";

import ClientIdField, { checkClientId } from "@/components/setup/ClientIdField";

import {
  clearPendingLogin,
  readPendingLogin,
  saveClientIdAndLogin,
} from "@/components/setup/setupLogin";

type FriendAccessProps = {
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
 * Gerät. Nach der Anmeldung geht es im Assistenten bei
 * Schritt 6 („Verbindung prüfen“) weiter.
 */
export default function FriendAccess({ onExit }: FriendAccessProps) {
  /**
   * Anmeldung gestartet, aber Spotify hat nicht zurückgeleitet,
   * z. B. wegen einer falschen Client ID („INVALID_CLIENT“).
   * Die Ansicht wird nur im Browser angezeigt.
   */
  const [missedReturn, setMissedReturn] = useState(readPendingLogin);

  const [clientId, setClientId] = useState("");

  const [isSaving, setIsSaving] = useState(false);

  const [saveError, setSaveError] = useState<string | null>(null);

  const clientIdCheck = checkClientId(clientId);

  /**
   * Die erkannte, nicht zurückgekehrte Anmeldung ist erledigt.
   */
  useEffect(() => {
    if (missedReturn) {
      clearPendingLogin();
    }
  }, [missedReturn]);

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

    const error = await saveClientIdAndLogin(clientId);

    if (error) {
      setSaveError(error);
      setIsSaving(false);
    }
  };

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading mb-4 text-xl">
        Client ID eines Freundes eingeben
      </h2>

      <p className="text-sm text-mist">
        Hat dich jemand in der eigenen Spotify-App freigeschaltet, gib hier
        deren Client ID ein. Eine eigene App und den Assistenten brauchst du
        dann nicht.
      </p>

      <div className="px-slot mt-5 p-4">
        <h3 className="px-heading mb-3 text-base">Voraussetzungen</h3>

        <ul className="list-disc space-y-2 pl-5 text-sm text-mist">
          <li>
            Die Person hat dich in ihrer App unter{" "}
            <span className="font-semibold text-white">„User Management“</span>{" "}
            mit der E-Mail-Adresse deines Spotify-Kontos eingetragen.
          </li>
          <li>Du hast ihre Client ID bekommen (32 Zeichen).</li>
          <li>Für die Wiedergabe im Browser brauchst du Spotify Premium.</li>
        </ul>
      </div>

      {missedReturn && (
        <div role="alert" className="px-alert mt-5 p-4 text-sm">
          <p className="font-semibold">
            Spotify hat nicht zu YearWeGo zurückgeleitet.
          </p>

          <p className="mt-3">
            Zeigte Spotify „INVALID_CLIENT“? Prüfe, ob die Client ID
            vollständig ist. Stimmt sie, muss die Person, von der du sie hast,
            ihre App im Spotify-Dashboard prüfen (Redirect URI).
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
        Die Client ID wird nur auf diesem Gerät gespeichert. Eine bestehende
        Spotify-Anmeldung auf diesem Gerät wird dabei beendet.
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
