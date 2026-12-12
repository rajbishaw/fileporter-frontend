import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PathDisplayMode } from "@bindings/PathDisplayMode";
import type { Settings } from "@bindings/Settings";
import type { SettingsPatch } from "@bindings/SettingsPatch";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { useApp } from "../state/AppContext";
import { ThemePicker } from "./Settings";

export function LiveSettings() {
  const { state, update } = useApp();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError(null);
    try {
      const [next, granted] = await Promise.all([api.settingsGet(), api.foldersList()]);
      setSettings(next);
      setName(next.deviceName);
      setFolders(granted);
      setFoldersLoaded(true);
      update((s) => { s.pathMode = next.pathDisplayMode; });
    } catch (e) {
      setError(toAppError(e));
    }
  };
  useEffect(() => { void load(); }, []);

  const change = async (patch: SettingsPatch) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.settingsSet(patch);
      setSettings(next);
      setName(next.deviceName);
      update((s) => { s.pathMode = next.pathDisplayMode; });
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  const grant = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.foldersGrant({ title: "Grant folder access" });
      if (result.folder) {
        setFolders(await api.foldersList());
        setFoldersLoaded(true);
      }
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.foldersRevoke({ id });
      update((s) => {
        if (s.liveScan.summary?.folderId === id) {
          s.liveScan.summary = null;
          if (s.liveScan.status !== "scanning") s.liveScan.status = "idle";
        }
      });
      setFolders(await api.foldersList());
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid g2">
      {error && <div className="banner err col-span-2" role="alert">{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message} ({error.code})</div>}
      {!settings ? <div className="card">{error ? error.retryable && <button className="btn" onClick={() => { void load(); }}>Try again</button> : "Loading settings…"}</div> : (
        <>
          <div className="card">
            <b>How file locations are shown</b>
            <div className="fld mt-2.5">
              <select aria-label="Path display mode" value={settings.pathDisplayMode} disabled={busy} onChange={(e) => { void change({ pathDisplayMode: e.target.value as PathDisplayMode }); }}>
                <option value="friendly">Friendly labels</option><option value="short">Shortened path</option><option value="full">Full path</option>
              </select>
            </div>
            <b>Safety defaults</b>
            <div className="fld mt-2.5">
              <label htmlFor="conflict-policy">When a file name already exists</label>
              <select id="conflict-policy" value={settings.defaultConflictPolicy} disabled={busy} onChange={(e) => { void change({ defaultConflictPolicy: e.target.value as ConflictPolicy }); }}>
                <option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace (requires confirmation)</option>
              </select>
            </div>
            <div className="fld">
              <label htmlFor="duplicate-action">Default duplicate action</label>
              <select id="duplicate-action" value={settings.defaultDuplicateAction} disabled={busy} onChange={(e) => { void change({ defaultDuplicateAction: e.target.value as DuplicateAction }); }}>
                <option value="trash">{state.backend?.capabilities.trashLabel ?? "Trash"}</option><option value="moveToReview">Move to review folder</option>
              </select>
              <span className="small muted">Duplicate detection is not available yet.</span>
            </div>
          </div>
          <div className="card">
            <b>Sharing</b>
            <form onSubmit={(e) => { e.preventDefault(); void change({ deviceName: name }); }}>
              <div className="fld mt-2.5">
                <label htmlFor="device-name">This computer’s name</label>
                <input id="device-name" type="text" value={name} maxLength={63} onChange={(e) => setName(e.target.value)} />
              </div>
              <button className="btn" type="submit" disabled={busy || name === settings.deviceName || !name.trim()}>Save name</button>
            </form>
            <p className="small muted">Discovery visibility control is not available yet.</p>
          </div>
        </>
      )}
      <div className="card">
        <b>Folder access</b>
        {!foldersLoaded ? <p className="small muted">Folder access has not been loaded.</p> : folders.length === 0 && <p className="small muted">No folders granted.</p>}
        {folders.map((folder) => (
          <div className="row mt-2" key={folder.id}>
            <span className="flex-1">{folder.displayName} {!folder.available && <span className="chip warn">Unavailable</span>}</span>
            <button className="btn sm" disabled={busy || state.liveScan.status === "scanning"} onClick={() => { void revoke(folder.id); }}>Remove</button>
          </div>
        ))}
        <button className="btn sm mt-2" disabled={busy} onClick={() => { void grant(); }}>Grant folder…</button>
      </div>
      <div className="card">
        <b>Backend and platform</b>
        {state.backend ? (
          <>
            <p className="small">Contract {state.backend.ping.contractVersion} · Database {state.backend.ping.dbReady ? "ready" : "not ready"}</p>
            {state.backend.ping.contractVersion !== "0.4.0" && <p className="banner warn">Expected backend contract 0.4.0.</p>}
            <p className="small">File manager: {state.backend.capabilities.fileManagerLabel} · Trash: {state.backend.capabilities.trash ? state.backend.capabilities.trashLabel : "Unavailable"}</p>
            <p className="small muted">Background monitoring: {state.backend.capabilities.folderMonitoring ? "Available" : "Unavailable"} · Resumable transfers: {state.backend.capabilities.resumableTransfers ? "Available" : "Unavailable"}</p>
          </>
        ) : <p className="small muted">{state.backendError ?? "Connecting…"}</p>}
      </div>
      <ThemePicker />
    </div>
  );
}
