import { useCallback, useEffect, useState } from "react";
import type { UpdateInfo } from "@bindings/UpdateInfo";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { useApp } from "../state/AppContext";

const DAY = 86_400_000;

/** Checks for a signed update at launch and daily; the backend itself returns null for dev and Store builds. */
export function useUpdateCheck() {
  const { state } = useApp();
  const supported = hasCommand(state.backend?.ping, "app_update_check");
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  /** The update, null when up to date, or undefined when the check failed. */
  const check = useCallback(async (): Promise<UpdateInfo | null | undefined> => {
    if (!supported) return undefined;
    try {
      const next = await api.appUpdateCheck();
      setUpdate(next);
      setError(null);
      setLastChecked(new Date());
      return next;
    } catch (e) {
      setError(toAppError(e).code === "E_INTERNAL" ? "Couldn't check for updates. Check your internet connection." : toAppError(e).message);
      return undefined;
    }
  }, [supported]);
  useEffect(() => {
    if (!supported) return;
    void check();
    const timer = window.setInterval(() => { void check(); }, DAY);
    return () => window.clearInterval(timer);
  }, [supported, check]);
  return { supported, update, error, check, setUpdate, lastChecked };
}

export function UpdateBanner() {
  const { toast } = useApp();
  const { update, setUpdate } = useUpdateCheck();
  const [installing, setInstalling] = useState(false);
  if (!update) return null;
  const install = async () => {
    setInstalling(true);
    try {
      await api.appUpdateInstall();
    } catch (e) {
      const error = toAppError(e);
      if (error.code === "E_NOT_FOUND") { setUpdate(null); toast("FilePorter is already up to date."); }
      else toast(error.code === "E_INTERNAL" ? "The update couldn't be installed. Nothing was changed; try again later." : error.message);
    } finally {
      setInstalling(false);
    }
  };
  return <div className="banner info update-banner" role="status">
    <div className="flex-1"><b>FilePorter {update.version} is available</b> (you have {update.currentVersion}).{update.notes && <div className="small muted">{update.notes}</div>}</div>
    <button className="btn sm pri" disabled={installing} onClick={() => { void install(); }}>{installing ? "Updating…" : "Restart to update"}</button>
    <button className="btn sm" disabled={installing} onClick={() => setUpdate(null)}>Later</button>
  </div>;
}
