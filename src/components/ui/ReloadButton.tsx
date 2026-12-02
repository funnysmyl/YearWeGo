"use client";

import { useState } from "react";

/**
 * Pixel-Grafik des Neuladen-Pfeils (16 × 16).
 *
 * O = braun-schwarze Außenlinie
 * R = Rot (Grundfarbe)
 * H = helles Rot (Lichtkante oben links)
 * S = dunkles Rot (Schattenkante unten rechts)
 * . = transparent
 */
const RELOAD_ICON_PIXELS = [
  ".......OOO......",
  ".......OROO.....",
  "....OOOORROO....",
  "...OOHHHRRROO...",
  "..OOHRRRRRRRO...",
  ".OOHRROORRROO...",
  ".OHRROOORROO....",
  ".OHROO.OROOOOOO.",
  ".OHRO..OOO.ORRO.",
  ".ORROO....OORSO.",
  ".ORRROO..OORRSO.",
  ".OORRROOOORRSOO.",
  "..OORRRRRRSSOO..",
  "...OORSSSSSOO...",
  "....OOOOOOOO....",
  "................",
] as const;

/**
 * Farben der einzelnen Pixel-Arten.
 */
const RELOAD_ICON_COLORS: Record<string, string> = {
  O: "#2a1a0e",
  R: "#c43c35",
  H: "#f07060",
  S: "#8c2420",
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
      const color = RELOAD_ICON_COLORS[row[x]];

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

const RELOAD_ICON_RUNS = buildPixelRuns(RELOAD_ICON_PIXELS);

/**
 * Neuladen-Button oben rechts.
 *
 * Wird vor allem für die Home-Bildschirm-Web-App auf dem iPhone
 * gebraucht, weil dort „Zum Aktualisieren ziehen“ nicht funktioniert.
 */
export default function ReloadButton() {
  const [isReloading, setIsReloading] = useState(false);

  const handleReload = () => {
    if (isReloading) {
      return;
    }

    setIsReloading(true);

    /**
     * Kurze Verzögerung, damit die Dreh-Animation
     * sichtbar startet, bevor die Seite neu lädt.
     */
    window.setTimeout(() => {
      window.location.reload();
    }, 180);
  };

  return (
    <button
      type="button"
      onClick={handleReload}
      className="px-reload"
      aria-label="Seite neu laden"
      title="Seite neu laden"
    >
      <svg
        viewBox="0 0 16 16"
        width="44"
        height="44"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className={isReloading ? "px-reload-icon px-reload-spinning" : "px-reload-icon"}
      >
        {RELOAD_ICON_RUNS.map((run) => (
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
