"use client";

import { useId } from "react";

/**
 * Format einer Spotify Client ID:
 * genau 32 Zeichen, nur Ziffern und Kleinbuchstaben a-f.
 */
const CLIENT_ID_LENGTH = 32;
const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Ergebnis der Sofortprüfung der Client ID.
 */
export type ClientIdCheck = {
  isValid: boolean;
  message: string;
};

/**
 * Entfernt Leerzeichen und Zeilenumbrüche und wandelt in
 * Kleinbuchstaben um, z. B. nach dem Einfügen.
 */
export function normalizeClientId(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

/**
 * Prüft die Client ID und liefert einen passenden Hinweis.
 */
export function checkClientId(value: string): ClientIdCheck {
  if (value.length === 0) {
    return {
      isValid: false,
      message: "Füge hier die Client ID deiner App ein.",
    };
  }

  if (/[^0-9a-f]/.test(value)) {
    return {
      isValid: false,
      message: "Erlaubt sind nur die Ziffern 0–9 und die Buchstaben a–f.",
    };
  }

  if (!CLIENT_ID_PATTERN.test(value)) {
    return {
      isValid: false,
      message: `${value.length} von ${CLIENT_ID_LENGTH} Zeichen.`,
    };
  }

  return { isValid: true, message: "Das Format passt." };
}

type ClientIdFieldProps = {
  /**
   * Aktueller Wert, bereits normalisiert.
   */
  value: string;

  /**
   * Neuer, normalisierter Wert nach jeder Eingabe.
   */
  onChange: (value: string) => void;

  /**
   * Abweichender Hinweis, solange das Feld leer ist.
   */
  emptyHint?: string;
};

/**
 * Eingabefeld für die Client ID mit Sofortprüfung.
 * Wird im Assistenten (Schritt 4) und in der Ansicht
 * „Client ID eines Freundes eingeben“ verwendet.
 */
export default function ClientIdField({
  value,
  onChange,
  emptyHint,
}: ClientIdFieldProps) {
  const inputId = useId();

  const statusId = useId();

  const check = checkClientId(value);

  const message =
    value.length === 0 && emptyHint ? emptyHint : check.message;

  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">
        Client ID
      </label>

      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(event) => onChange(normalizeClientId(event.target.value))}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={value.length > 0 && !check.isValid}
        aria-describedby={statusId}
        className="px-input"
      />

      <p
        id={statusId}
        role="status"
        className={
          check.isValid
            ? "mt-2 text-xs font-semibold text-[#7fd36a]"
            : value.length > 0
              ? "mt-2 text-xs text-[#ffb4aa]"
              : "mt-2 text-xs text-mist"
        }
      >
        {message}
      </p>
    </div>
  );
}
