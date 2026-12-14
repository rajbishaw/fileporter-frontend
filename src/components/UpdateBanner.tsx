import { useCallback, useEffect, useState } from "react";
import type { UpdateInfo } from "@bindings/UpdateInfo";
import { api } from "../backend/api";

/** First check shortly after launch, then once a day while the app is open. */
const FIRST_CHECK_MS = 10_000;
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * "A new version is available" bar. The backend checks the latest signed
 * release; installing downloads it, checks its signature, installs it and
 * restarts FilePorter. Nothing shows when up to date, offline, or when the
 * Microsoft Store handles updates.
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(() => {
    api.appUpdateCheck().then(setUpdate, () => {
      // Offline or the server is unreachable: try again at the next check.
    });
  }, []);

  useEffect(() => {
    const first = window.setTimeout(check, FIRST_CHECK_MS);
    const daily = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(daily);
    };
  }, [check]);

  if (!update || hiddenFor === update.version) return null;

  const install = () => {
    setInstalling(true);
    setError(null);
    api.appUpdateInstall().then(
      () => setInstalling(false),
      (e: { message?: string }) => {
        setInstalling(false);
        setError(e.message ?? "Couldn't update FilePorter. Try again later.");
      },
    );
  };

  return (
    <div className={`banner ${error ? "err" : "info"} update-banner`} role="status">
      <span style={{ flex: 1 }}>
        {error ?? (installing
          ? `Downloading FilePorter ${update.version}… FilePorter will restart when it's ready.`
          : `FilePorter ${update.version} is available (you have ${update.currentVersion}).`)}
      </span>
      {!installing && (
        <>
          <button className="btn sm pri" onClick={install}>{error ? "Try again" : "Restart to update"}</button>
          <button className="btn sm ghost" onClick={() => setHiddenFor(update.version)}>Later</button>
        </>
      )}
    </div>
  );
}
