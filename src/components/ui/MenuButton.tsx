"use client";

import type { Ref } from "react";

/**
 * Pixel-Grafik des Menü-Symbols (16 × 16): drei goldene Striche.
 *
 * O = braun-schwarze Außenlinie
 * B = Gold (Grundfarbe)
 * H = helles Gold (Lichtkante oben)
 * S = dunkles Gold (Schattenkante rechts)
 * . = transparent
 */
const MENU_ICON_PIXELS = [
  "................",
  ".OOOOOOOOOOOOOO.",
  ".OHHHHHHHHHHHHO.",
  ".OBBBBBBBBBBBSO.",
  ".OOOOOOOOOOOOOO.",
  "................",
  ".OOOOOOOOOOOOOO.",
  ".OHHHHHHHHHHHHO.",
  ".OBBBBBBBBBBBSO.",
  ".OOOOOOOOOOOOOO.",
  "................",
  ".OOOOOOOOOOOOOO.",
  ".OHHHHHHHHHHHHO.",
  ".OBBBBBBBBBBBSO.",
  ".OOOOOOOOOOOOOO.",
  "................",
] as const;

/**
 * Farben der einzelnen Pixel-Arten.
 */
const MENU_ICON_COLORS: Record<string, string> = {
  O: "#2a1a0e",
  B: "#f7c843",
  H: "#fff6c8",
  S: "#b8861b",
};

type PixelRun = {
  x: number;
  y: number;
  width: number;
  color: string;
};

/**
 * Fasst gleichfarbige Pixel einer Zeile zu Streifen zusammen,
 * damit das SVG mit möglichst wenigen Rechtecken auskommt.
 */
function buildPixelRuns(rows: readonly string[]): PixelRun[] {
  const runs: PixelRun[] = [];

  rows.forEach((row, y) => {
    let x = 0;

    while (x < row.length) {
      const color = MENU_ICON_COLORS[row[x]];

      if (!color) {
        x += 1;
        continue;
      }

      let width = 1;

      while (x + width < row.length && row[x + width] === row[x]) {
        width += 1;
      }

      runs.push({ x, y, width, color });

      x += width;
    }
  });

  return runs;
}

const MENU_ICON_RUNS = buildPixelRuns(MENU_ICON_PIXELS);

type MenuButtonProps = {
  isOpen: boolean;
  onClick: () => void;

  /**
   * Optional: Referenz auf den Button, damit das Seitenmenü
   * den Fokus beim Schließen zuverlässig zurückgeben kann.
   */
  ref?: Ref<HTMLButtonElement>;
};

/**
 * Menü-Button oben links.
 *
 * Gegenstück zum Neuladen-Button oben rechts. Öffnet und
 * schließt das Seitenmenü.
 */
export default function MenuButton({ isOpen, onClick, ref }: MenuButtonProps) {
  const label = isOpen ? "Menü schließen" : "Menü öffnen";

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className="px-menu-button"
      aria-label={label}
      aria-expanded={isOpen}
      title={label}
    >
      <svg
        viewBox="0 0 16 16"
        width="44"
        height="44"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="px-menu-icon"
      >
        {MENU_ICON_RUNS.map((run) => (
          <rect
            key={`${run.x}-${run.y}`}
            x={run.x}
            y={run.y}
            width={run.width}
            height={1}
            fill={run.color}
          />
        ))}
      </svg>
    </button>
  );
}
