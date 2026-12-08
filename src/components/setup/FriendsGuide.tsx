"use client";

/**
 * Feste Adresse des Spotify-Dashboards.
 */
const SPOTIFY_DASHBOARD_URL = "https://developer.spotify.com/dashboard";

/**
 * Höchstzahl freigeschalteter Personen im Development Mode.
 */
const MAX_FRIENDS = 5;

type FriendsGuideProps = {
  /**
   * Redirect URI aus /api/auth/status. Ihr Ursprung ist die
   * Adresse der App, null falls nicht verfügbar.
   */
  redirectUri: string | null;

  /**
   * true, solange der Status noch geladen wird.
   */
  isStatusLoading: boolean;

  /**
   * Ansicht verlassen (zurück zur Startseite).
   */
  onExit: () => void;
};

/**
 * Leitet die Adresse der App aus der Redirect URI ab.
 */
function toAppUrl(redirectUri: string | null): string | null {
  if (!redirectUri) {
    return null;
  }

  try {
    return new URL(redirectUri).origin;
  } catch {
    return null;
  }
}

/**
 * Anleitung „Freunde freischalten“ für Personen mit
 * eigener Spotify-App (Zugangsstufe 2).
 */
export default function FriendsGuide({
  redirectUri,
  isStatusLoading,
  onExit,
}: FriendsGuideProps) {
  const appUrl = toAppUrl(redirectUri);

  return (
    <section className="px-panel p-6">
      <h2 className="px-heading mb-4 text-xl">Freunde freischalten</h2>

      <p className="text-sm text-mist">
        Über deine eigene Spotify-App können bis zu {MAX_FRIENDS} Personen
        YearWeGo nutzen, ohne selbst eine App anzulegen.
      </p>

      <div className="px-slot mt-5 p-4">
        <h3 className="px-heading mb-3 text-base">
          1. Im Spotify-Dashboard eintragen
        </h3>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-mist">
          <li>Öffne die Entwicklerseite und wähle deine App „YearWeGo“.</li>
          <li>
            Tippe auf <span className="font-semibold text-white">„Settings“</span>{" "}
            und dann auf{" "}
            <span className="font-semibold text-white">„User Management“</span>.
          </li>
          <li>
            Trage den Namen und die E-Mail-Adresse ein, mit der die Person bei
            Spotify angemeldet ist, und tippe auf{" "}
            <span className="font-semibold text-white">„Add user“</span>.
          </li>
          <li>Wiederhole das für jede Person, höchstens {MAX_FRIENDS}.</li>
        </ol>

        <a
          href={SPOTIFY_DASHBOARD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="px-btn px-btn-grass px-btn-small mt-5"
        >
          Spotify-Entwicklerseite öffnen
        </a>
      </div>

      <div className="px-slot mt-5 p-4">
        <h3 className="px-heading mb-3 text-base">
          2. Client ID weitergeben
        </h3>

        <p className="text-sm text-mist">
          Deine Client ID steht im Dashboard unter „Settings“ bei „Basic
          Information“. Schick sie deinen Freunden. Sie ist kein Geheimnis. Das{" "}
          <span className="font-semibold text-white">Client Secret</span> gibst
          du dagegen nie weiter.
        </p>
      </div>

      <div className="px-slot mt-5 p-4">
        <h3 className="px-heading mb-3 text-base">3. Was deine Freunde tun</h3>

        <ul className="list-disc space-y-2 pl-5 text-sm text-mist">
          <li>
            Sie öffnen diese Adresse:{" "}
            {appUrl ? (
              <span className="font-mono font-semibold break-all text-white">
                {appUrl}
              </span>
            ) : isStatusLoading ? (
              <span>wird geladen …</span>
            ) : (
              <span>die Adresse, unter der du YearWeGo nutzt.</span>
            )}
          </li>
          <li>
            Den Assistenten brauchen sie{" "}
            <span className="font-semibold text-white">nicht</span>.
          </li>
          <li>
            Im Menü wählen sie „Client ID eines Freundes eingeben“, fügen deine
            Client ID ein und melden sich mit ihrem Spotify-Konto an. Das gilt
            pro Gerät.
          </li>
          <li>Für die Wiedergabe brauchen sie Spotify Premium.</li>
        </ul>
      </div>

      <p className="mt-5 text-xs text-mist">
        Hinweis: Läuft dein Spotify Premium aus, funktioniert deine App auch
        für deine Freunde nicht mehr.
      </p>

      <button
        type="button"
        onClick={onExit}
        className="px-btn px-btn-wood px-btn-small mt-8"
      >
        Zurück
      </button>
    </section>
  );
}
