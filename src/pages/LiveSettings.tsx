import { useEffect, useLayoutEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PathDisplayMode } from "@bindings/PathDisplayMode";
import type { Settings } from "@bindings/Settings";
import { api } from "../backend/api";
import { BACKEND_CONTRACT_VERSION } from "../backend/bootstrap";
import { toAppError } from "../backend/call";
import { SettingsActions } from "../components/SettingsActions";
import { useUpdateCheck } from "../components/UpdateBanner";
import { errorDetail } from "../lib/duplicates";
import { Kbd } from "../components/ui";
import { saveTheme } from "../data/themes";
import { CATEGORY_LABELS } from "../lib/categoryFiles";
import { modKey } from "../lib/format";
import { changedBackendSettings } from "../lib/settingsPrefs";
import { kbpsToMegabytesPerSecond, megabytesPerSecondToKbps } from "../lib/transfers";
import { useApp } from "../state/AppContext";
import { ThemePicker } from "./Settings";

const lines = (values?: string[]) => (values ?? []).join("\n");
// Keep a trailing empty line while typing so Enter starts a new entry; changedBackendSettings drops blanks before saving.
const parseLines = (text: string) => text.split("\n").map((line, index, all) => index === all.length - 1 ? line : line.trim()).filter((line, index, all) => line !== "" || index === all.length - 1);

export function LiveSettings() {
  const { state, update, setSettingsGuard } = useApp();
  const mod = modKey(state.plat);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [savedTheme, setSavedTheme] = useState(state.theme);
  const [theme, setTheme] = useState(state.theme);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = settings && draft ? changedBackendSettings(settings, draft) : {};
  const updates = useUpdateCheck();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const dirty = Object.keys(patch).length > 0 || theme !== savedTheme;

  const load = async () => {
    setError(null);
    try {
      const [next, granted] = await Promise.all([api.settingsGet(), api.foldersList()]);
      setSettings(next);
      setDraft(next);
      setFolders(granted);
      setFoldersLoaded(true);
      update((s) => { s.pathMode = next.pathDisplayMode; });
    } catch (e) {
      setError(toAppError(e));
    }
  };
  useEffect(() => { void load(); }, []);

  const change = (next: Partial<Settings>) => {
    setDraft((current) => current && { ...current, ...next });
    setError(null);
    setMessage(null);
  };

  const save = async (): Promise<boolean> => {
    if (!settings || !draft || !dirty || busy) return false;
    if (!draft.deviceName.trim()) {
      setMessage({ type: "error", text: "Computer name cannot be empty." });
      return false;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    let backendSaved = false;
    try {
      if (Object.keys(patch).length) {
        const next = await api.settingsSet(patch);
        setSettings(next);
        setDraft(next);
        update((s) => { s.pathMode = next.pathDisplayMode; });
        backendSaved = true;
      }
      if (theme !== savedTheme) {
        saveTheme(theme);
        setSavedTheme(theme);
        update((s) => { s.theme = theme; });
      }
      setMessage({ type: "success", text: patch.categoryExtensions ? "Settings saved. Rescan your folders to apply the new categories." : "Settings saved." });
      return true;
    } catch (e) {
      console.error("Could not save settings.", e);
      const error = toAppError(e);
      setMessage({
        type: "error",
        text: backendSaved
          ? "Backend settings were saved, but the theme could not be saved. Try again."
          : error.code === "E_INTERNAL" ? "Could not save settings. Your changes are still pending."
            : errorDetail(error, "extension") ? `“${errorDetail(error, "extension")}” can’t be used as a category extension: ${error.message}` : error.message,
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    setDraft(settings);
    setTheme(savedTheme);
    setError(null);
    setMessage(null);
  };
  useLayoutEffect(() => { setSettingsGuard({ dirty, busy, save, discard }); });
  useLayoutEffect(() => () => { setSettingsGuard(null); }, [setSettingsGuard]);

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

  const restoreSuggestions = async () => {
    setBusy(true);
    setError(null);
    try {
      const { changed } = await api.suggestionsRestore({ all: true });
      setMessage({ type: "success", text: changed ? `${changed} dismissed ${changed === 1 ? "suggestion is" : "suggestions are"} back.` : "No suggestions were dismissed." });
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
    <div className="grid g2 settings-theme-preview" data-theme={theme}>
      <SettingsActions dirty={dirty} busy={busy || !settings} onSave={() => { void save(); }} onDiscard={discard} />
      {message && <div className={`banner ${message.type === "error" ? "err" : "ok"} col-span-2`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
      {error && <div className="banner err col-span-2" role="alert">{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message} ({error.code})</div>}
      {!draft ? <div className="card">{error ? error.retryable && <button className="btn" onClick={() => { void load(); }}>Try again</button> : "Loading settings…"}</div> : (
        <>
          <div className="card">
            <b>How file locations are shown</b>
            <div className="fld mt-2.5">
              <select aria-label="Path display mode" value={draft.pathDisplayMode} disabled={busy} onChange={(e) => change({ pathDisplayMode: e.target.value as PathDisplayMode })}>
                <option value="friendly">Friendly labels</option><option value="short">Shortened path</option><option value="full">Full path</option>
              </select>
            </div>
            <b>Safety defaults</b>
            <div className="fld mt-2.5">
              <label htmlFor="conflict-policy">When a file name already exists</label>
              <select id="conflict-policy" value={draft.defaultConflictPolicy} disabled={busy} onChange={(e) => change({ defaultConflictPolicy: e.target.value as ConflictPolicy })}>
                <option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace (requires confirmation)</option>
              </select>
            </div>
            <div className="fld">
              <label htmlFor="duplicate-action">Default duplicate action</label>
              <select id="duplicate-action" value={draft.defaultDuplicateAction} disabled={busy} onChange={(e) => change({ defaultDuplicateAction: e.target.value as DuplicateAction })}>
                <option value="trash">{state.backend?.capabilities.trashLabel ?? "Trash"}</option><option value="moveToReview">Move to review folder</option>
              </select>
            </div>
            <b>Duplicate exclusions</b>
            <p className="small muted">Files in these folders, or matching these names, are never listed as duplicates. One per line.</p>
            <div className="fld mt-2.5">
              <label htmlFor="dup-exclude-folders">Folders (inside a granted folder, e.g. code/archive)</label>
              <textarea id="dup-exclude-folders" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.folders)}
                onChange={(e) => change({ duplicateExclusions: { folders: parseLines(e.target.value), patterns: draft.duplicateExclusions?.patterns ?? [] } })} />
            </div>
            <div className="fld">
              <label htmlFor="dup-exclude-patterns">Name patterns (e.g. *.tf, LICENSE)</label>
              <textarea id="dup-exclude-patterns" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.patterns)}
                onChange={(e) => change({ duplicateExclusions: { folders: draft.duplicateExclusions?.folders ?? [], patterns: parseLines(e.target.value) } })} />
            </div>
          </div>
          <div className="card">
            <b>Sharing</b>
            <div className="fld mt-2.5">
              <label htmlFor="device-name">This computer’s name</label>
              <input id="device-name" type="text" value={draft.deviceName} maxLength={63} disabled={busy} onChange={(e) => change({ deviceName: e.target.value })} />
            </div>
            <label className="row mt-2"><input type="checkbox" checked={draft.discoverable} disabled={busy} onChange={(e) => change({ discoverable: e.target.checked })} /> Let nearby computers find this one</label>
            <p className="small muted">When off, new pairing requests are refused. Paired computers can still send.</p>
            {state.backend?.capabilities.keepAwake && <label className="row mt-2"><input type="checkbox" checked={draft.keepAwakeDuringTransfers} disabled={busy} onChange={(e) => change({ keepAwakeDuringTransfers: e.target.checked })} /> Keep this computer awake during transfers</label>}
            <div className="fld mt-2.5">
              <label htmlFor="upload-limit">Limit upload speed (MB/s)</label>
              <input id="upload-limit" type="number" min={0} step={0.5} placeholder="No limit" disabled={busy}
                value={draft.bandwidthLimitKbps ? kbpsToMegabytesPerSecond(draft.bandwidthLimitKbps) : ""}
                onChange={(e) => change({ bandwidthLimitKbps: megabytesPerSecondToKbps(Number(e.target.value) || 0) })} />
              <span className="small muted">Leave empty for no limit. Applies to running transfers straight away.</span>
            </div>
            <div className="fld">
              <label htmlFor="receive-folder">Save received files to</label>
              <select id="receive-folder" value={draft.defaultReceiveFolderId ?? ""} disabled={busy || !foldersLoaded}
                onChange={(e) => change({ defaultReceiveFolderId: e.target.value || undefined })}>
                <option value="">Downloads</option>
                {folders.filter((folder) => folder.available || folder.id === draft.defaultReceiveFolderId).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
              </select>
            </div>
          </div>
        </>
      )}
      {draft && <div className="card">
        <b>Files and history</b>
        <label className="row mt-2"><input type="checkbox" checked={draft.watchFolders} disabled={busy} onChange={(e) => change({ watchFolders: e.target.checked })} /> Watch scanned folders for changes</label>
        <p className="small muted">FilePorter tells you when files change after a scan, and rules set to run on change can suggest tidying.</p>
        <div className="fld mt-2.5">
          <label htmlFor="history-retention">Keep file-by-file history for (days)</label>
          <input id="history-retention" type="number" min={0} disabled={busy} value={draft.historyRetentionDays}
            onChange={(e) => change({ historyRetentionDays: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
          <span className="small muted">0 keeps everything. Older operations stay listed but can’t be undone.</span>
        </div>
        <b>File categories</b>
        <p className="small muted">Add extensions to a category (comma-separated, e.g. heic, raw). Changes apply from the next scan.</p>
        {(Object.keys(CATEGORY_LABELS) as FileKind[]).filter((kind) => kind !== "other").map((kind) => (
          <div className="fld" key={kind}>
            <label htmlFor={`category-${kind}`}>{CATEGORY_LABELS[kind]}</label>
            <input id={`category-${kind}`} type="text" disabled={busy} placeholder="Default extensions"
              value={(draft.categoryExtensions[kind] ?? []).join(", ")}
              onChange={(e) => {
                const values = e.target.value.split(",").map((value) => value.trim().replace(/^\./, "").toLowerCase()).filter((value, index, all) => value || index === all.length - 1);
                const next = { ...draft.categoryExtensions };
                if (values.some(Boolean) || e.target.value.includes(",")) next[kind] = values; else delete next[kind];
                change({ categoryExtensions: next });
              }} />
          </div>
        ))}
        <button className="btn sm" disabled={busy || !Object.keys(draft.categoryExtensions).length} onClick={() => change({ categoryExtensions: {} })}>Reset categories to defaults</button>
        <b className="block mt-3">Suggestions</b>
        <p className="small muted">Bring back suggestions you chose “Not now” for. This happens straight away.</p>
        <button className="btn sm" disabled={busy} onClick={() => { void restoreSuggestions(); }}>Show dismissed suggestions again</button>
      </div>}
      <div className="card">
        <b>Folder access</b>
        <p className="small muted">Folder access changes take effect immediately.</p>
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
        <b>About FilePorter</b>
        {state.backend && <p className="small">Version {state.backend.ping.appVersion}</p>}
        {updates.supported && <div className="row mt-2">
          <button className="btn sm" disabled={checkingUpdate} onClick={() => { setCheckingUpdate(true); void updates.check().then((next) => setMessage({ type: "success", text: next ? `FilePorter ${next.version} is available. Use “Restart to update” at the top of the window.` : "FilePorter is up to date." })).finally(() => setCheckingUpdate(false)); }}>{checkingUpdate ? "Checking…" : "Check for updates"}</button>
          {updates.error && <span className="small text-err">{updates.error}</span>}
        </div>}
        <b className="block mt-3">Backend and platform</b>
        {state.backend ? (
          <>
            <p className="small">Contract {state.backend.ping.contractVersion} · Database {state.backend.ping.dbReady ? "ready" : "not ready"}</p>
            {state.backend.ping.contractVersion !== BACKEND_CONTRACT_VERSION && <p className="banner warn">Expected backend contract {BACKEND_CONTRACT_VERSION}.</p>}
            <p className="small">File manager: {state.backend.capabilities.fileManagerLabel} · Trash: {state.backend.capabilities.trash ? state.backend.capabilities.trashLabel : "Unavailable"}</p>
            <p className="small muted">Background monitoring: {state.backend.capabilities.folderMonitoring ? "Available" : "Unavailable"} · Resumable transfers: {state.backend.capabilities.resumableTransfers ? "Available" : "Unavailable"}</p>
          </>
        ) : <p className="small muted">{state.backendError ?? "Connecting…"}</p>}
      </div>
      <div className="card">
        <b>Keyboard shortcuts</b>
        <table className="small mt-2"><tbody>
          <tr><td>Choose a folder to scan</td><td><Kbd>{mod}</Kbd> <Kbd>O</Kbd></td></tr>
          <tr><td>Search files</td><td><Kbd>{mod}</Kbd> <Kbd>F</Kbd></td></tr>
          <tr><td>Undo the latest operation</td><td><Kbd>{mod}</Kbd> <Kbd>Z</Kbd></td></tr>
        </tbody></table>
        <p className="small muted">Undo opens a confirmation before changing files.</p>
      </div>
      <ThemePicker value={theme} disabled={busy || !settings} onChange={(next) => { setTheme(next); setMessage(null); }} />
    </div>
  );
}
