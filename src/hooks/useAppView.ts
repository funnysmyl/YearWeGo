"use client";

import { useCallback, useSyncExternalStore } from "react";

import { MENU_ITEMS } from "@/components/ui/menuItems";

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
 * Prüft, ob ein Wert eine bekannte Ansicht ist.
 * Alle Ansichten kommen in der Menüliste vor.
 */
function isAppView(value: string): value is AppView {
  return MENU_ITEMS.some((item) => item.view === value);
}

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
 * Aktuelle Ansicht, gespeichert im Anker der Adresse.
 *
 * Dadurch bleibt die Ansicht beim Neuladen erhalten.
 * Wechsel ersetzen den aktuellen Verlaufseintrag und
 * legen keinen neuen an. Ein eventueller Rücksprung-
 * Parameter wird dabei entfernt.
 */
export function useAppView(): [AppView, (nextView: AppView) => void] {
  const view = useSyncExternalStore(
    subscribe,
    readViewFromLocation,
    getServerView,
  );

  const setView = useCallback((nextView: AppView) => {
    const url = new URL(window.location.href);

    url.searchParams.delete(RETURN_VIEW_PARAM);
    url.hash = nextView === "home" ? "" : nextView;

    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );

    window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
  }, []);

  return [view, setView];
}
