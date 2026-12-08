"use client";

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

/**
 * Elemente, die per Tab erreichbar sind.
 */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

type SideMenuProps = {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;

  /**
   * Optional: kleine Zeile unter der Überschrift,
   * z. B. die aktuelle Zugangsstufe.
   */
  headerNote?: string;

  /**
   * Optional: Element, das beim Schließen den Fokus zurückbekommt,
   * in der Regel der Menü-Button. Ohne Angabe wird das Element
   * fokussiert, das vor dem Öffnen den Fokus hatte.
   */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Seitenmenü, das von links hereinfährt.
 *
 * - schließt per Escape, Tipp auf den Hintergrund und Schließen-Knopf
 * - Fokus springt beim Öffnen ins Menü und beim Schließen zurück
 * - Tab bleibt innerhalb des Menüs
 * - die Seite dahinter scrollt nicht, solange es offen ist
 *
 * Das Menü bleibt immer im DOM, damit die Animation beim Schließen
 * sichtbar ist. Geschlossen ist es per "inert" nicht erreichbar.
 */
export default function SideMenu({
  isOpen,
  onClose,
  children,
  headerNote,
  returnFocusRef,
}: SideMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  const titleId = useId();

  /**
   * Aktuelles onClose in einer Ref, damit der Effekt unten nicht
   * bei jedem neuen onClose-Callback neu startet und dabei den
   * Fokus hin- und herspringen lässt.
   */
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const panel = panelRef.current;

    const activeElement = document.activeElement;

    const previouslyFocused =
      activeElement instanceof HTMLElement && activeElement !== document.body
        ? activeElement
        : null;

    /**
     * Ziel für die Fokus-Rückgabe schon beim Öffnen merken.
     * Der Menü-Button bleibt währenddessen dasselbe Element.
     */
    const focusTarget = returnFocusRef?.current ?? previouslyFocused;

    /**
     * Scrollen der Seite dahinter sperren.
     */
    const html = document.documentElement;
    const body = document.body;

    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    panel?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();

        return;
      }

      if (event.key !== "Tab" || !panel) {
        return;
      }

      /**
       * Fokusfalle: Tab und Umschalt+Tab bleiben im Menü.
       */
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus({ preventScroll: true });

        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      const current = document.activeElement;

      const isInside = current instanceof Node && panel.contains(current);

      if (event.shiftKey) {
        if (!isInside || current === first || current === panel) {
          event.preventDefault();
          last.focus();
        }

        return;
      }

      if (!isInside || current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;

      focusTarget?.focus({ preventScroll: true });
    };
  }, [isOpen, returnFocusRef]);

  return (
    <>
      <div
        className={
          isOpen
            ? "px-drawer-backdrop px-drawer-backdrop-open"
            : "px-drawer-backdrop"
        }
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        inert={!isOpen}
        className={
          isOpen ? "px-panel px-drawer px-drawer-open" : "px-panel px-drawer"
        }
      >
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h2 id={titleId} className="px-heading text-2xl">
              Menü
            </h2>

            {headerNote && (
              <p className="mt-1 text-xs text-mist">{headerNote}</p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-btn px-btn-stone px-btn-small w-auto"
          >
            Schließen
          </button>
        </div>

        {children}
      </div>
    </>
  );
}
