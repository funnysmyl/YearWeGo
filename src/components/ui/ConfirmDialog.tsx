"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

type ConfirmDialogProps = {
  /**
   * true = Dialog anzeigen.
   */
  open: boolean;

  title: string;

  /**
   * Erklärungstext unter der Überschrift.
   */
  children: ReactNode;

  confirmLabel: string;

  cancelLabel?: string;

  /**
   * true, solange die bestätigte Aktion läuft.
   * Dann lässt sich der Dialog nicht schließen.
   */
  isBusy?: boolean;

  /**
   * Fehlermeldung der Aktion, null ohne Fehler.
   */
  error?: string | null;

  onConfirm: () => void;

  onCancel: () => void;
};

/**
 * Bestätigungsdialog im Pixel-Look.
 *
 * Nutzt das native <dialog> mit showModal(): Der Rest der
 * Seite ist gesperrt, der Fokus bleibt im Dialog und Escape
 * schließt ihn. Ein Tipp auf den abgedunkelten Hintergrund
 * bricht ebenfalls ab.
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Abbrechen",
  isBusy = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const titleId = useId();

  const descriptionId = useId();

  /**
   * Dialog passend zu "open" öffnen oder schließen.
   */
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const requestCancel = () => {
    if (!isBusy) {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        /**
         * Escape: Schließen übernimmt "open", damit
         * Zustand und Anzeige nicht auseinanderlaufen.
         */
        event.preventDefault();
        requestCancel();
      }}
      onClick={(event) => {
        /**
         * Klick direkt auf das <dialog>-Element = Hintergrund,
         * weil der Inhalt in einem eigenen Panel liegt.
         */
        if (event.target === event.currentTarget) {
          requestCancel();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm border-0 bg-transparent p-0 text-white backdrop:bg-[rgba(5,8,25,0.7)]"
    >
      <div className="px-panel p-6">
        <h2 id={titleId} className="px-heading mb-4 text-xl">
          {title}
        </h2>

        <div id={descriptionId} className="text-sm text-mist">
          {children}
        </div>

        {error && (
          <div role="alert" className="px-alert mt-5 p-4 text-sm">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-4">
          <button
            type="button"
            autoFocus
            onClick={requestCancel}
            disabled={isBusy}
            className="px-btn px-btn-stone"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            className="px-btn px-btn-life"
          >
            {isBusy ? "Bitte warten …" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
