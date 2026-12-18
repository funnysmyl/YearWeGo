import type { AccessLevel, AppView } from "@/types/access";

/**
 * Bereiche des Seitenmenüs in Anzeigereihenfolge.
 */
export const MENU_SECTIONS = [
  "Spiel-Modi",
  "Playlists",
  "Nutzung & Rechte",
  "Hilfe",
] as const;

export type MenuSection = (typeof MENU_SECTIONS)[number];

/**
 * Aktionen, die ein Menüpunkt statt einer Ansicht auslösen kann.
 */
export type MenuAction = "resetAccess";

/**
 * Gemeinsame Felder aller Menüpunkte.
 */
type MenuItemBase = {
  section: MenuSection;
  label: string;
  minLevel: AccessLevel;
};

/**
 * Menüpunkt, der eine Ansicht öffnet.
 */
export type MenuViewItem = MenuItemBase & {
  kind: "view";
  view: AppView;
};

/**
 * Menüpunkt, der eine Aktion auslöst.
 *
 * view ist hier immer undefined, damit item.view auf allen
 * Einträgen lesbar bleibt (z. B. in useAppView).
 */
export type MenuActionItem = MenuItemBase & {
  kind: "action";
  action: MenuAction;
  view?: undefined;
};

/**
 * Ein Eintrag im Seitenmenü.
 */
export type MenuItem = MenuViewItem | MenuActionItem;

/**
 * Alle Menüpunkte gemäß Tabelle „Burger-Menü“ im Gesamtkonzept,
 * ergänzt um „Client ID eines Freundes eingeben“.
 *
 * „Eigene Playlist spielen“ und „Playlists auswählen“ führen
 * beide zur Playlist-Auswahl. Von dort geht es ins Spiel.
 */
export const MENU_ITEMS: readonly MenuItem[] = [
  { kind: "view", section: "Spiel-Modi", label: "Karten scannen", view: "home", minLevel: 0 },
  { kind: "view", section: "Spiel-Modi", label: "Hitster-Versionen", view: "versions", minLevel: 1 },
  { kind: "view", section: "Spiel-Modi", label: "Eigene Playlist spielen", view: "playlists", minLevel: 2 },

  { kind: "view", section: "Playlists", label: "Playlists auswählen", view: "playlists", minLevel: 2 },
  { kind: "view", section: "Playlists", label: "Jahre prüfen", view: "yearReview", minLevel: 2 },

  {
    kind: "view",
    section: "Nutzung & Rechte",
    label: "Eigenen Spotify-Zugang einrichten",
    view: "setup",
    minLevel: 0,
  },
  {
    kind: "view",
    section: "Nutzung & Rechte",
    label: "Client ID eines Freundes eingeben",
    view: "friendAccess",
    minLevel: 0,
  },
  { kind: "view", section: "Nutzung & Rechte", label: "Freunde freischalten", view: "friends", minLevel: 2 },
  {
    kind: "action",
    section: "Nutzung & Rechte",
    label: "Zugang zurücksetzen",
    action: "resetAccess",
    minLevel: 1,
  },

  { kind: "view", section: "Hilfe", label: "Hilfe", view: "help", minLevel: 0 },
  { kind: "view", section: "Hilfe", label: "Datenschutz", view: "privacy", minLevel: 0 },
];

/**
 * Ansichten ohne eigenen Menüpunkt.
 *
 * Das digitale Spiel wird aus „Hitster-Versionen“ (ab Stufe 1)
 * oder aus der Playlist-Auswahl (ab Stufe 2) geöffnet.
 */
const VIEWS_WITHOUT_MENU_ITEM: readonly Pick<
  MenuViewItem,
  "view" | "label" | "minLevel"
>[] = [{ view: "digital", label: "Digital spielen", minLevel: 1 }];

/**
 * Alle bekannten Ansichten, mit und ohne Menüpunkt.
 */
const ALL_VIEWS = [...MENU_ITEMS, ...VIEWS_WITHOUT_MENU_ITEM];

/**
 * Anzeigenamen der Zugangsstufen.
 */
export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  0: "Gast",
  1: "Basis",
  2: "Eigener Zugang",
};

/**
 * Menüpunkte, die bei der angegebenen Stufe sichtbar sind.
 */
export function getVisibleMenuItems(level: AccessLevel): MenuItem[] {
  return MENU_ITEMS.filter((item) => item.minLevel <= level);
}

/**
 * Prüft, ob ein Wert eine bekannte Ansicht ist.
 */
export function isAppView(value: string): value is AppView {
  return ALL_VIEWS.some((item) => item.view === value);
}

/**
 * Mindeststufe einer Ansicht. Unbekannte Ansichten gelten ab Stufe 0.
 */
export function getViewMinLevel(view: AppView): AccessLevel {
  return ALL_VIEWS.find((item) => item.view === view)?.minLevel ?? 0;
}

/**
 * Überschrift einer Ansicht.
 */
export function getViewLabel(view: AppView): string {
  return ALL_VIEWS.find((item) => item.view === view)?.label ?? "";
}
