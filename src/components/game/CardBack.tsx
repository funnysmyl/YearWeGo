"use client";

import { useCallback } from "react";

import PixelCheck from "@/components/ui/PixelCheck";

import { getYearColor } from "@/lib/game/yearColors";
import type { Song } from "@/types/song";

/**
 * Schriftgrößen relativ zur Kartenbreite (cqw = 1 % der Breite).
 *
 * Abgeleitet aus scripts/generate_print_sheets.py (Karte 65 mm):
 * Interpret 10 pt fett, Jahr 44 pt, Titel 11,5 pt bis 7 pt.
 */
const ARTIST_SIZE = 5.4;
const ARTIST_MIN_SIZE = 3.0;
const ARTIST_MAX_LINES = 2;

const YEAR_SIZE = 23.9;

const TITLE_SIZE = 6.2;
const TITLE_MIN_SIZE = 3.8;
const TITLE_MAX_LINES = 3;

/**
 * Schrittweite beim Verkleinern (entspricht etwa 0,5 pt im Druck).
 */
const SIZE_STEP = 0.27;

const LINE_HEIGHT = 1.1;

/**
 * Weißer Text mit dezentem Schatten wie auf der gedruckten Karte.
 */
const TEXT_SHADOW = "0.4cqw 0.4cqw 0 rgba(0, 0, 0, 0.35)";

/**
 * Druckschrift der Karten statt der Pixel-Schrift der App,
 * damit die Rückseite wie die gedruckte Songseite aussieht.
 */
const CARD_FONT = "Arial, Helvetica, sans-serif";

type CardBackProps = {
  /**
   * Song, dessen Rückseite angezeigt wird.
   */
  song: Song;

  /**
   * Anzuzeigendes Jahr. Kann von song.year abweichen,
   * z. B. nach einer Jahreskorrektur.
   */
  year: number;

  /**
   * Optionaler kleiner Text unter dem Jahr, z. B. "korrigiert".
   */
  yearHint?: string;

  /**
   * Zeigt einen kleinen Haken unten rechts in der Ecke:
   * Das Jahr wurde bestätigt.
   */
  isYearChecked?: boolean;
};

/**
 * Verkleinert die Schrift eines Elements schrittweise, bis der Text
 * in höchstens maxLines Zeilen passt (wie fit_text() im Druckskript).
 *
 * Liefert eine Callback-Ref. Sie misst direkt am Element, sobald es
 * eingehängt ist, und setzt die Schriftgröße dort. So wird keine Ref
 * während des Renderns gelesen und kein State im Effekt gesetzt.
 *
 * Die Größe ist relativ zur Kartenbreite, deshalb passt das Ergebnis
 * auch nach einer Größenänderung. Neu gemessen wird trotzdem, sobald
 * Schriften geladen sind oder sich die Breite ändert.
 *
 * Das Element muss den Text als key tragen, damit bei neuem Text
 * neu gemessen wird.
 */
function useFitText(startSize: number, minSize: number, maxLines: number) {
  return useCallback(
    (element: HTMLParagraphElement | null) => {
      if (!element) {
        return;
      }

      let cancelled = false;

      const fit = () => {
        if (cancelled) {
          return;
        }

        /**
         * Zum Messen die Zeilenbegrenzung aufheben, sonst ist
         * scrollHeight je nach Browser schon abgeschnitten.
         */
        element.style.display = "block";

        let next = startSize;
        element.style.fontSize = `${next}cqw`;

        while (next > minSize) {
          const fontPx = parseFloat(getComputedStyle(element).fontSize);
          const maxHeight = fontPx * LINE_HEIGHT * maxLines + 1;

          if (element.scrollHeight <= maxHeight) {
            break;
          }

          next = Math.max(minSize, next - SIZE_STEP);
          element.style.fontSize = `${next}cqw`;
        }

        element.style.display = "-webkit-box";
      };

      fit();
      void document.fonts?.ready.then(fit);

      /**
       * Beobachtet wird die Karte, nicht der Text selbst, damit
       * das Verkleinern keine neue Messung auslöst.
       */
      const card = element.parentElement;
      const observer = new ResizeObserver(fit);
      if (card) {
        observer.observe(card);
      }

      return () => {
        cancelled = true;
        observer.disconnect();
      };
    },
    [startSize, minSize, maxLines],
  );
}

/**
 * Rückseite einer Karte im Stil der gedruckten Songseite:
 * quadratisch in der Jahresfarbe, oben Interpret, Mitte Jahr,
 * unten Titel.
 *
 * Alle Texte werden über React ausgegeben, nie als HTML.
 */
export default function CardBack({
  song,
  year,
  yearHint,
  isYearChecked = false,
}: CardBackProps) {
  const color = getYearColor(year);

  const fitArtist = useFitText(ARTIST_SIZE, ARTIST_MIN_SIZE, ARTIST_MAX_LINES);
  const fitTitle = useFitText(TITLE_SIZE, TITLE_MIN_SIZE, TITLE_MAX_LINES);

  return (
    <div
      className="@container relative aspect-square w-full overflow-hidden text-white"
      style={{
        backgroundColor: color.hex,
        fontFamily: CARD_FONT,
        textShadow: TEXT_SHADOW,
        boxShadow: "0 0 0 3px var(--ink), 6px 6px 0 3px rgba(0, 0, 0, 0.45)",
      }}
    >
      <p
        key={song.artist}
        ref={fitArtist}
        className="absolute top-[9%] right-[8%] left-[8%] overflow-hidden text-center font-bold break-words"
        style={{
          fontSize: `${ARTIST_SIZE}cqw`,
          lineHeight: LINE_HEIGHT,
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: ARTIST_MAX_LINES,
        }}
      >
        {song.artist}
      </p>

      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center">
        <p
          className="font-bold"
          style={{ fontSize: `${YEAR_SIZE}cqw`, lineHeight: 1 }}
        >
          {year}
        </p>

        {yearHint && (
          <p
            className="mt-[1cqw] opacity-85"
            style={{ fontSize: "3.6cqw", lineHeight: LINE_HEIGHT }}
          >
            {yearHint}
          </p>
        )}
      </div>

      <p
        key={song.title}
        ref={fitTitle}
        className="absolute right-[8%] bottom-[12%] left-[8%] overflow-hidden text-center break-words"
        style={{
          fontSize: `${TITLE_SIZE}cqw`,
          lineHeight: LINE_HEIGHT,
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: TITLE_MAX_LINES,
        }}
      >
        {song.title}
      </p>

      {/**
       * Haken in Weiß statt Grün, damit er auf jeder Jahresfarbe
       * lesbar ist. Er liegt unterhalb des Titels in der Ecke.
       */}
      {isYearChecked && (
        <span
          role="img"
          aria-label="Jahr geprüft"
          title="Jahr geprüft"
          className="absolute right-[3.5%] bottom-[3.5%] h-[7cqw] w-[7cqw] opacity-85 [&_rect]:fill-white [&_svg]:h-full [&_svg]:w-full"
        >
          <PixelCheck />
        </span>
      )}
    </div>
  );
}