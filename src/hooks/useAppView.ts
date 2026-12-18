"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";

import { isAppView } from "@/components/ui/menuItems";

import { parseReturnTo } from "@/lib/spotify/returnTo";

import type { AppView } from "@/types/access";

/**
 * Eigenes Ereignis, mit dem ein Ansichtswechsel gemeldet wird.
 * history.replaceState löst selbst kein Ereignis aus.
 */
const VIEW_CHANGE_EVENT = "yearwego:viewchange";

/**
 * Name des Adress-Parameters, mit dem der Callback nach der
 * Anmeldung in eine Ansicht zurückleitet (z. B. "?view=setup").
 */
const RETURN_VIEW_PARAM = "view";

/**
 * Liest die Ansicht aus der Adresse.
 *
 * 1. Anker, z. B. "#setup"
 * 2. Rücksprung nach der Anmeldung, z. B. "?view=setup"
 *    (nur Werte aus der festen Rücksprung-Liste)
 * 3. sonst "home"
 */
function readViewFromLocation(): AppView {
  const hashValue = window.location.hash.slice(1);

  if (isAppView(hashValue)) {
    return hashValue;
  }

  const returnView = parseReturnTo(
    new URLSearchParams(window.location.search).get(RETURN_VIEW_PARAM),
  );

  return returnView ?? "home";
}

/**
 * Auf dem Server gibt es keine Adresse: immer "home".
 */
function getServerView(): AppView {
  return "home";
}

/**
 * Meldet Änderungen der Ansicht, sowohl durch setView als
 * auch durch manuelles Ändern des Ankers in der Adresszeile.
 */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  window.addEventListener(VIEW_CHANGE_EVENT, onChange);

  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener(VIEW_CHANGE_EVENT, onChange);
  };
}

/**
 * Schreibt die Ansicht in den Anker der Adresse und meldet
 * den Wechsel. Ersetzt den aktuellen Verlaufseintrag und legt
 * keinen neuen an. Ein eventueller Rücksprung-Parameter wird
 * dabei entfernt.
 */
function writeViewToLocation(nextView: AppView): void {
  const url = new URL(window.location.href);

  url.searchParams.delete(RETURN_VIEW_PARAM);
  url.hash = nextView === "home" ? "" : nextView;

  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );

  window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
}

type UseAppViewReturn = {
  /**
   * Aktuelle Ansicht.
   */
  view: AppView;

  /**
   * Ansicht öffnen. Die bisherige wird für goBack gemerkt.
   */
  setView: (nextView: AppView) => void;

  /**
   * Zurück zur vorherigen Ansicht, ohne vorherige zur Startseite.
   */
  goBack: () => void;
};

/**
 * Aktuelle Ansicht, gespeichert im Anker der Adresse.
 * Dadurch bleibt sie beim Neuladen erhalten.
 */
export function useAppView(): UseAppViewReturn {
  const view = useSyncExternalStore(
    subscribe,
    readViewFromLocation,
    getServerView,
  );

  /**
   * Zuvor geöffnete Ansichten, die letzte steht am Ende.
   *
   * Bewusst nur im Arbeitsspeicher: Nach dem Neuladen und nach
   * der Rückkehr von der Spotify-Anmeldung ist die Liste leer.
   * Deshalb führt „Zum Spiel“ in den Einrichtungs-Ansichten
   * weiterhin zur Startseite.
   */
  const previousViewsRef = useRef<AppView[]>([]);

  const setView = useCallback((nextView: AppView) => {
    const currentView = readViewFromLocation();

    if (nextView === "home") {
      /**
       * Auf der Startseite beginnt der Weg von vorn.
       */
      previousViewsRef.current = [];
    } else if (nextView !== currentView) {
      previousViewsRef.current.push(currentView);
    }

    writeViewToLocation(nextView);
  }, []);

  const goBack = useCallback(() => {
    writeViewToLocation(previousViewsRef.current.pop() ?? "home");
  }, []);

  return { view, setView, goBack };
}

