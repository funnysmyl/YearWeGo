/**
 * Jahresfarben der Songseite.
 *
 * Exakt dieselbe Palette wie PALETTE in scripts/generate_print_sheets.py,
 * damit digitale Karten wie die gedruckten aussehen.
 * Bei Änderungen beide Stellen gleich halten.
 */

/**
 * Farbe eines 5-Jahres-Abschnitts.
 */
export type YearColor = {
  /**
   * Name der Farbe, z. B. "Graphit".
   */
  name: string;

  /**
   * Farbwert als Hex-Code, z. B. "#4A4744".
   */
  hex: string;
};

/**
 * Eintrag der Palette: Startjahr des Abschnitts und seine Farbe.
 */
type PaletteEntry = YearColor & {
  start: number;
};

/**
 * Eine Farbe pro 5 Jahre (Startjahr des Abschnitts -> Farbe).
 * Alles dunkle, satte Töne, damit weiße Schrift gut lesbar ist.
 */
const PALETTE: readonly PaletteEntry[] = [
  { start: 0, hex: "#4A4744", name: "Graphit" }, // bis 1934
  { start: 1935, hex: "#4A3328", name: "Mokka" },
  { start: 1940, hex: "#4E6650", name: "Salbei" },
  { start: 1945, hex: "#6E4258", name: "Mauve" },
  { start: 1950, hex: "#7A6828", name: "Messing" },
  { start: 1955, hex: "#3D4457", name: "Schiefer" },
  { start: 1960, hex: "#4E3B6B", name: "Aubergine" },
  { start: 1965, hex: "#7A3E1D", name: "Zimt" },
  { start: 1970, hex: "#8C5A1B", name: "Bernstein" },
  { start: 1975, hex: "#5E2F5A", name: "Pflaume" },
  { start: 1980, hex: "#16615E", name: "Petrol" },
  { start: 1985, hex: "#2B4A86", name: "Kobalt" },
  { start: 1990, hex: "#3A2F6B", name: "Indigo" },
  { start: 1995, hex: "#8A2B3B", name: "Karmin" },
  { start: 2000, hex: "#2F5D3A", name: "Tanne" },
  { start: 2005, hex: "#9A4A23", name: "Terrakotta" },
  { start: 2010, hex: "#1E4E6E", name: "Nachtblau" },
  { start: 2015, hex: "#1F6B52", name: "Smaragd" },
  { start: 2020, hex: "#6E1A2C", name: "Weinrot" },
  { start: 2025, hex: "#3E5C7E", name: "Taubenblau" },
];

/**
 * Liefert die Farbe für ein Erscheinungsjahr.
 *
 * Gleiche Regel wie base_hex() im Druckskript: Es gilt der letzte
 * Abschnitt, dessen Startjahr kleiner oder gleich dem Jahr ist.
 * Bis 1934 (und bei ungültigen Jahren) also Graphit,
 * ab 2025 Taubenblau.
 */
export function getYearColor(year: number): YearColor {
  let color: PaletteEntry = PALETTE[0];

  for (const entry of PALETTE) {
    if (year >= entry.start) {
      color = entry;
    }
  }

  return { name: color.name, hex: color.hex };
}