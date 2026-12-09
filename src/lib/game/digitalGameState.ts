import type { Song } from "@/types/song";

/**
 * Zustand des digitalen Spielmodus ("Digital mit Playlist").
 *
 * Eigener Reducer, damit der Scan-Reducer in gameState.ts
 * unverändert bleibt.
 */
export type DigitalGameState = {
  /**
   * Kartenstapel aus den gewählten Playlists.
   */
  deck: Song[];

  /**
   * Gemischte Reihenfolge der Indizes in deck.
   */
  order: number[];

  /**
   * Anzahl der bereits gezogenen Karten.
   * Zeigt zugleich auf die nächste Stelle in order.
   */
  position: number;

  /**
   * Aktuell gezogene Karte, null vor dem ersten Ziehen
   * und nach dem Ende des Stapels.
   */
  current: Song | null;

  /**
   * Ob Interpret, Jahr und Titel der aktuellen Karte
   * aufgedeckt sind.
   */
  revealed: boolean;

  /**
   * Zähler, der sich mit jeder neuen Karte erhöht.
   * Sorgt dafür, dass die Spieloberfläche pro Karte frisch startet.
   */
  round: number;

  /**
   * true, sobald DRAW keine Karte mehr liefern konnte,
   * weil der Stapel durchgespielt ist.
   */
  finished: boolean;
};

/**
 * Alle möglichen Aktionen im digitalen Spielablauf.
 *
 * START und RESHUFFLE tragen die gemischte Reihenfolge mit,
 * damit der Reducer selbst keinen Zufall erzeugt und rein bleibt.
 * Die Aktionen daher über startDigitalGame() und
 * reshuffleDigitalGame() erzeugen.
 */
export type DigitalGameAction =
  | { type: "START"; deck: Song[]; order: number[] }
  | { type: "DRAW" }
  | { type: "REVEAL" }
  | { type: "RESHUFFLE"; order: number[] }
  | { type: "RESET" };

/**
 * Startzustand des digitalen Spiels.
 */
export const initialDigitalGameState: DigitalGameState = {
  deck: [],
  order: [],
  position: 0,
  current: null,
  revealed: false,
  round: 0,
  finished: false,
};

/**
 * Liefert eine gleichverteilte Zufallszahl von 0 bis maxExclusive - 1.
 *
 * Nutzt crypto.getRandomValues und verwirft Werte oberhalb
 * des größten Vielfachen von maxExclusive, damit keine Zahl
 * häufiger vorkommt als andere.
 */
function randomIndex(maxExclusive: number): number {
  const range = 0x1_0000_0000;
  const limit = range - (range % maxExclusive);
  const buffer = new Uint32Array(1);

  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);

  return value % maxExclusive;
}

/**
 * Erzeugt eine gemischte Reihenfolge der Indizes 0 bis length - 1
 * (Fisher-Yates).
 */
export function shuffledOrder(length: number): number[] {
  const order = Array.from({ length }, (_, index) => index);

  for (let i = order.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const temp = order[i];
    order[i] = order[j];
    order[j] = temp;
  }

  return order;
}

/**
 * Erzeugt die Aktion START mit frisch gemischter Reihenfolge.
 */
export function startDigitalGame(deck: Song[]): DigitalGameAction {
  return { type: "START", deck, order: shuffledOrder(deck.length) };
}

/**
 * Erzeugt die Aktion RESHUFFLE mit frisch gemischter Reihenfolge.
 */
export function reshuffleDigitalGame(state: DigitalGameState): DigitalGameAction {
  return { type: "RESHUFFLE", order: shuffledOrder(state.deck.length) };
}

/**
 * Prüft, ob order jeden Index von 0 bis length - 1 genau einmal enthält.
 */
function isValidOrder(order: number[], length: number): boolean {
  if (order.length !== length) {
    return false;
  }

  const seen = new Set<number>();
  for (const index of order) {
    if (!Number.isInteger(index) || index < 0 || index >= length || seen.has(index)) {
      return false;
    }
    seen.add(index);
  }

  return true;
}

/**
 * Steuert den digitalen Spielablauf.
 *
 * Gezogen wird in der gemischten Reihenfolge, jede Karte
 * höchstens einmal pro Mischung. Ist der Stapel durch,
 * liefert DRAW keine Karte, sondern finished = true.
 */
export function digitalGameReducer(
  state: DigitalGameState,
  action: DigitalGameAction,
): DigitalGameState {
  switch (action.type) {
    case "START":
      if (!isValidOrder(action.order, action.deck.length)) {
        return state;
      }

      return {
        ...initialDigitalGameState,
        deck: action.deck,
        order: action.order,
      };

    case "DRAW": {
      if (state.finished) {
        return state;
      }

      if (state.position >= state.order.length) {
        return {
          ...state,
          current: null,
          revealed: false,
          finished: true,
        };
      }

      const song = state.deck[state.order[state.position]];

      return {
        ...state,
        position: state.position + 1,
        current: song,
        revealed: false,
        round: state.round + 1,
      };
    }

    case "REVEAL":
      if (state.current === null || state.revealed) {
        return state;
      }

      return {
        ...state,
        revealed: true,
      };

    case "RESHUFFLE":
      if (!isValidOrder(action.order, state.deck.length)) {
        return state;
      }

      return {
        ...state,
        order: action.order,
        position: 0,
        current: null,
        revealed: false,
        finished: false,
      };

    case "RESET":
      return initialDigitalGameState;

    default:
      return state;
  }
}
