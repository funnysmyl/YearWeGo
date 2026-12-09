import type { AppView } from "@/types/access";

/**
 * Name des kurzlebigen HttpOnly-Cookies, in dem die Login-Route
 * sich merkt, wohin nach erfolgreicher Anmeldung zurückgekehrt wird.
 */
export const RETURN_TO_COOKIE = "yearwego_return_to";

/**
 * Erlaubte Rücksprungziele. Nur Werte aus dieser festen Liste
 * werden angenommen, damit keine beliebigen Adressen
 * eingeschleust werden können.
 *
 * setup        = Assistent „Eigenen Spotify-Zugang einrichten“
 * friendAccess = Ansicht „Client ID eines Freundes eingeben“
 */
export const RETURN_TO_VALUES = [
  "setup",
  "friendAccess",
] as const satisfies readonly AppView[];

export type ReturnTo = (typeof RETURN_TO_VALUES)[number];

/**
 * Prüft einen Wert gegen die feste Liste.
 * Unbekannte oder fehlende Werte ergeben null.
 */
export function parseReturnTo(value: string | null | undefined): ReturnTo | null {
  return RETURN_TO_VALUES.find((allowed) => allowed === value) ?? null;
}
