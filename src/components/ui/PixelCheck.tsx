/**
 * Pixel-Grafik des Hakens (8 × 8). X = Pixel, . = transparent.
 */
const CHECK_PIXELS = [
  "........",
  "......XX",
  ".....XX.",
  "X...XX..",
  "XX.XX...",
  ".XXX....",
  "..X.....",
  "........",
] as const;

/**
 * Grüner Pixel-Haken, z. B. für „Verbunden“.
 * Wird im Assistenten und in der Ansicht
 * „Client ID eines Freundes eingeben“ verwendet.
 */
export default function PixelCheck() {
  return (
    <svg
      viewBox="0 0 8 8"
      width="24"
      height="24"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="shrink-0"
    >
      {CHECK_PIXELS.flatMap((row, y) =>
        Array.from(row).map((pixel, x) =>
          pixel === "X" ? (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill="#7fd36a"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
