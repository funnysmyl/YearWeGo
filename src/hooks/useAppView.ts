"use client";

import { useCallback, useSyncExternalStore } from "react";

import { MENU_ITEMS } from "@/components/ui/menuItems";

import type { AppView } from "@/types/access";

/**
 * Eigenes Ereignis, mit dem ein Ansichtswechsel gemeldet wird.
 * history.replaceState löst selbst kein Ereignis aus.
 */
const VIEW_CHANGE_EVENT = "yearwego:viewchange";

/**
 * Prüft, ob ein Wert eine bekannte Ansicht ist.
 * Alle Ansichten kommen in der Menüliste vor.
 */
function isAppView(value: string): value is AppView {
  return MENU_ITEMS.some((item) => item.view === value);
}

/**
 * Liest die Ansicht aus dem Anker der Adresse (z. B. "#setup").
 * Unbekannte oder fehlende Werte ergeben "home".
 */
function readViewFromHash(): AppView {
  const value = window.location.hash.slice(1);

  return isAppView(value) ? value : "home";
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
 * legen keinen neuen an.
 */
export function useAppView(): [AppView, (nextView: AppView) => void] {
  const view = useSyncExternalStore(subscribe, readViewFromHash, getServerView);

  const setView = useCallback((nextView: AppView) => {
    const url = new URL(window.location.href);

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

