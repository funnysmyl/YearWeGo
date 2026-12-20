import type { NextConfig } from "next";

/**
 * Optionaler Hostname eines HTTPS-Tunnels (z. B. ngrok)
 * für Tests auf dem Smartphone während `npm run dev`.
 *
 * Beispiel in .env.local:
 * DEV_TUNNEL_HOST=mein-name.ngrok-free.app
 */
const devTunnelHost = process.env.DEV_TUNNEL_HOST;

/**
 * Hosts, die im Dev-Modus die Skripte unter /_next/ laden dürfen.
 *
 * 127.0.0.1 ist nötig, weil die Spotify-Redirect-URI lokal
 * auf 127.0.0.1 zeigt. Ohne diesen Eintrag blockiert Next 16
 * die Client-Skripte und die Seite bleibt beim Ladezustand stehen.
 * Gilt nur für `npm run dev`, nicht für den Vercel-Build.
 */
const allowedDevOrigins = ["127.0.0.1"];

if (devTunnelHost) {
  allowedDevOrigins.push(devTunnelHost);
}

/**
 * true nur bei `npm run dev`.
 */
const isDev = process.env.NODE_ENV === "development";

/**
 * Name des CSP-Headers.
 *
 * Die Regeln sind scharf geschaltet: Der Browser blockiert
 * alles, was nicht erlaubt ist, und meldet es in der Konsole.
 * Zum Suchen eines Fehlers vorübergehend wieder
 * "Content-Security-Policy-Report-Only" eintragen. Dann wird
 * nur gemeldet und nichts blockiert.
 */
const CSP_HEADER_NAME = "Content-Security-Policy";

/**
 * Zusätzliche Skript-Quellen im Dev-Modus.
 * React nutzt dort eval für bessere Fehlermeldungen.
 */
const devScriptSources = isDev ? ["'unsafe-eval'"] : [];

/**
 * Zusätzliche Verbindungen im Dev-Modus: WebSocket von Next.js
 * für das automatische Neuladen. Bewusst nicht "ws:" und "wss:"
 * allgemein, sonst blieben echte Verstöße im Dev-Modus unbemerkt.
 */
const devConnectSources = isDev
  ? [
      "ws://127.0.0.1:*",
      "ws://localhost:*",
      ...(devTunnelHost ? [`wss://${devTunnelHost}`] : []),
    ]
  : [];

/**
 * Regeln der Content-Security-Policy.
 *
 * script-src:  'unsafe-inline' ist nötig, weil Next.js eigene
 *              Inline-Skripte in die Seite schreibt. Bekannte
 *              Grenze: Damit würde auch ein eingeschleustes
 *              Inline-Skript laufen. Schutz davor ist, dass alle
 *              Ausgaben über React laufen (kein
 *              dangerouslySetInnerHTML). Der strengere Weg mit
 *              Nonces bräuchte eine proxy.ts und dynamisch
 *              gerenderte Seiten.
 * style-src:   'unsafe-inline' ist nötig für style-Attribute
 *              (z. B. Fortschrittsbalken, html5-qrcode).
 * img-src:     Cover liegen bei Spotify auf i.scdn.co, mosaic.scdn.co
 *              und weiteren Servern, eigene Playlist-Bilder auf
 *              *.spotifycdn.com.
 * connect-src: Die App selbst ruft nur die eigenen Routen und
 *              api.spotify.com auf.
 * frame-src:   Das Spotify SDK spielt die Musik in einem unsichtbaren
 *              iframe von sdk.scdn.co ab. Dessen Verbindungen zu
 *              weiteren Spotify-Diensten unterliegen den Regeln
 *              von Spotify, nicht diesen hier.
 *
 * Das Kamerabild des Scanners braucht keine eigene CSP-Regel,
 * es wird über die Permissions-Policy erlaubt.
 */
const cspDirectives: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": [
    "'self'",
    "'unsafe-inline'",
    "https://sdk.scdn.co",
    ...devScriptSources,
  ],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": [
    "'self'",
    "data:",
    "https://*.scdn.co",
    "https://*.spotifycdn.com",
  ],
  "font-src": ["'self'"],
  "connect-src": ["'self'", "https://api.spotify.com", ...devConnectSources],
  "frame-src": ["https://sdk.scdn.co"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

const contentSecurityPolicy = Object.entries(cspDirectives)
  .map(([directive, sources]) => `${directive} ${sources.join(" ")}`)
  .join("; ");

/**
 * Sicherheits-Header für alle Seiten und Routen.
 *
 * X-Frame-Options: Die Seite darf nicht in fremde Seiten
 * eingebettet werden (Schutz vor Clickjacking). Wirkt wie
 * frame-ancestors 'none', auch in älteren Browsern.
 *
 * Permissions-Policy: Kamera nur für die eigene Seite (Scanner),
 * Mikrofon und Standort für niemanden.
 *
 * HSTS setzt Vercel selbst, dafür ist hier nichts nötig.
 */
const securityHeaders = [
  { key: CSP_HEADER_NAME, value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  allowedDevOrigins,

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;