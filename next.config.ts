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

const nextConfig: NextConfig = {
  allowedDevOrigins,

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
