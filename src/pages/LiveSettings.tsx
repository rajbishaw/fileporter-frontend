import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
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

type Section = "general" | "files" | "duplicates" | "sharing" | "folders" | "about";
const SECTIONS: { id: Section; label: string; hint: string }[] = [
  { id: "general", label: "General", hint: "Look and safety" },
  { id: "files", label: "Files & history", hint: "Watching, history, categories" },
  { id: "duplicates", label: "Duplicates", hint: "Default action, exclusions" },
  { id: "sharing", label: "Sharing", hint: "Name, visibility, transfers" },
  { id: "folders", label: "Folder access", hint: "Folders FilePorter can use" },
  { id: "about", label: "About & updates", hint: "Version, shortcuts" },
];

function SettingRow({ title, hint, htmlFor, children }: { title: string; hint?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return <div className="set-row">
    <div className="set-label">{htmlFor ? <label htmlFor={htmlFor}>{title}</label> : <span>{title}</span>}{hint && <p>{hint}</p>}</div>
    <div className="set-control">{children}</div>
  </div>;
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" className={`toggle ${checked ? "on" : ""}`} role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}></button>;
}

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
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [section, setSection] = useState<Section>("general");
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

  const checkUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateNote(null);
    const next = await updates.check();
    setCheckingUpdate(false);
    if (!updates.error) setUpdateNote(next ? null : "You’re on the latest version.");
  };
  const installUpdate = async () => {
    setInstalling(true);
    try { await api.appUpdateInstall(); }
    catch (e) {
      const failure = toAppError(e);
      setUpdateNote(failure.code === "E_NOT_FOUND" ? "You’re on the latest version." : failure.code === "E_INTERNAL" ? "The update couldn’t be installed. Nothing was changed; try again later." : failure.message);
      if (failure.code === "E_NOT_FOUND") updates.setUpdate(null);
    } finally { setInstalling(false); }
  };
  const trashLabel = state.backend?.capabilities.trashLabel ?? "Trash";
  const content: Record<Section, ReactNode> = !draft ? {} as Record<Section, ReactNode> : {
    general: <>
      <ThemePicker value={theme} disabled={busy || !settings} onChange={(next) => { setTheme(next); setMessage(null); }} />
      <SettingRow title="Show file locations as" hint="How paths appear across the app." htmlFor="path-mode">
        <select id="path-mode" value={draft.pathDisplayMode} disabled={busy} onChange={(e) => change({ pathDisplayMode: e.target.value as PathDisplayMode })}>
          <option value="friendly">Friendly labels</option><option value="short">Shortened path</option><option value="full">Full path</option>
        </select>
      </SettingRow>
      <SettingRow title="When a file name already exists" hint="Used when organising or moving files." htmlFor="conflict-policy">
        <select id="conflict-policy" value={draft.defaultConflictPolicy} disabled={busy} onChange={(e) => change({ defaultConflictPolicy: e.target.value as ConflictPolicy })}>
          <option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace (asks first)</option>
        </select>
      </SettingRow>
    </>,
    files: <>
      <SettingRow title="Watch folders for changes" hint="Tells you when files change after a scan.">
        <Toggle label="Watch folders for changes" checked={draft.watchFolders} disabled={busy} onChange={(on) => change({ watchFolders: on })} />
      </SettingRow>
      <SettingRow title="Keep undo history for" hint="0 keeps everything. Older operations stay listed but can’t be undone." htmlFor="history-retention">
        <div className="row"><input id="history-retention" className="w-[90px]" type="number" min={0} disabled={busy} value={draft.historyRetentionDays}
          onChange={(e) => change({ historyRetentionDays: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /><span className="small muted">days</span></div>
      </SettingRow>
      <SettingRow title="Dismissed suggestions" hint="Bring back suggestions you chose “Not now” for.">
        <button className="btn sm" disabled={busy} onClick={() => { void restoreSuggestions(); }}>Show them again</button>
      </SettingRow>
      <details className="set-more">
        <summary>Customise file categories</summary>
        <p className="small muted">Add extensions to a category, separated by commas (e.g. heic, raw). Applies from the next scan.</p>
        {(Object.keys(CATEGORY_LABELS) as FileKind[]).filter((kind) => kind !== "other").map((kind) => (
          <SettingRow key={kind} title={CATEGORY_LABELS[kind]} htmlFor={`category-${kind}`}>
            <input id={`category-${kind}`} type="text" disabled={busy} placeholder="Default extensions"
              value={(draft.categoryExtensions[kind] ?? []).join(", ")}
              onChange={(e) => {
                const values = e.target.value.split(",").map((value) => value.trim().replace(/^\./, "").toLowerCase()).filter((value, index, all) => value || index === all.length - 1);
                const next = { ...draft.categoryExtensions };
                if (values.some(Boolean) || e.target.value.includes(",")) next[kind] = values; else delete next[kind];
                change({ categoryExtensions: next });
              }} />
          </SettingRow>
        ))}
        <button className="btn sm mt-2" disabled={busy || !Object.keys(draft.categoryExtensions).length} onClick={() => change({ categoryExtensions: {} })}>Reset to defaults</button>
      </details>
    </>,
    duplicates: <>
      <SettingRow title="Remove duplicates by" hint="The action offered first on the Duplicates page." htmlFor="duplicate-action">
        <select id="duplicate-action" value={draft.defaultDuplicateAction} disabled={busy} onChange={(e) => change({ defaultDuplicateAction: e.target.value as DuplicateAction })}>
          <option value="trash">Moving to {trashLabel}</option><option value="moveToReview">Moving to a review folder</option>
        </select>
      </SettingRow>
      <SettingRow title="Never check these folders" hint="One per line, inside a granted folder (e.g. code/archive)." htmlFor="dup-exclude-folders">
        <textarea id="dup-exclude-folders" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.folders)}
          onChange={(e) => change({ duplicateExclusions: { folders: parseLines(e.target.value), patterns: draft.duplicateExclusions?.patterns ?? [] } })} />
      </SettingRow>
      <SettingRow title="Never check these names" hint="One per line, wildcards allowed (e.g. *.tf, LICENSE)." htmlFor="dup-exclude-patterns">
        <textarea id="dup-exclude-patterns" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.patterns)}
          onChange={(e) => change({ duplicateExclusions: { folders: draft.duplicateExclusions?.folders ?? [], patterns: parseLines(e.target.value) } })} />
      </SettingRow>
    </>,
    sharing: <>
      <SettingRow title="This computer’s name" hint="What nearby computers see." htmlFor="device-name">
        <input id="device-name" type="text" value={draft.deviceName} maxLength={63} disabled={busy} onChange={(e) => change({ deviceName: e.target.value })} />
      </SettingRow>
      <SettingRow title="Visible to nearby computers" hint="When off, new pairing requests are refused. Paired computers can still send.">
        <Toggle label="Visible to nearby computers" checked={draft.discoverable} disabled={busy} onChange={(on) => change({ discoverable: on })} />
      </SettingRow>
      {state.backend?.capabilities.keepAwake && <SettingRow title="Stay awake during transfers" hint="Closing the lid still puts the computer to sleep.">
        <Toggle label="Stay awake during transfers" checked={draft.keepAwakeDuringTransfers} disabled={busy} onChange={(on) => change({ keepAwakeDuringTransfers: on })} />
      </SettingRow>}
      <SettingRow title="Upload speed limit" hint="Leave empty for no limit." htmlFor="upload-limit">
        <div className="row"><input id="upload-limit" className="w-[90px]" type="number" min={0} step={0.5} placeholder="None" disabled={busy}
          value={draft.bandwidthLimitKbps ? kbpsToMegabytesPerSecond(draft.bandwidthLimitKbps) : ""}
          onChange={(e) => change({ bandwidthLimitKbps: megabytesPerSecondToKbps(Number(e.target.value) || 0) })} /><span className="small muted">MB/s</span></div>
      </SettingRow>
      <SettingRow title="Save received files to" htmlFor="receive-folder">
        <select id="receive-folder" value={draft.defaultReceiveFolderId ?? ""} disabled={busy || !foldersLoaded}
          onChange={(e) => change({ defaultReceiveFolderId: e.target.value || undefined })}>
          <option value="">Default (Downloads)</option>
          {folders.filter((folder) => folder.available || folder.id === draft.defaultReceiveFolderId).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
        </select>
      </SettingRow>
    </>,
    folders: <>
      <p className="small muted">FilePorter can only see and change files in these folders. Changes here apply straight away.</p>
      <div className="set-list">
        {!foldersLoaded ? <p className="small muted">Loading…</p> : !folders.length && <p className="small muted">No folders yet.</p>}
        {folders.map((folder) => (
          <div className="set-list-row" key={folder.id}>
            <span className="flex-1">{folder.displayName} {!folder.available && <span className="chip warn">Unavailable</span>}</span>
            <button className="btn sm" disabled={busy || state.liveScan.status === "scanning"} onClick={() => { void revoke(folder.id); }}>Remove</button>
          </div>
        ))}
      </div>
      <button className="btn sm pri mt-3" disabled={busy} onClick={() => { void grant(); }}>＋ Add a folder…</button>
    </>,
    about: <>
      <SettingRow title="Version" hint={state.backend ? undefined : state.backendError ?? "Connecting…"}>
        <b>{state.backend?.ping.appVersion ?? "—"}</b>
      </SettingRow>
      <SettingRow title="Updates" hint={updates.update ? `FilePorter ${updates.update.version} is ready to install.${updates.update.notes ? ` ${updates.update.notes}` : ""}`
        : updates.error ?? updateNote ?? (import.meta.env.DEV ? "Development builds don’t update themselves; installed releases check daily." : "FilePorter checks for updates every day.")}>
        {!updates.supported ? <span className="small muted">Not available in this version</span>
          : updates.update ? <button className="btn sm pri" disabled={installing} onClick={() => { void installUpdate(); }}>{installing ? "Updating…" : "Restart to update"}</button>
          : <button className="btn sm" disabled={checkingUpdate} onClick={() => { void checkUpdates(); }}>{checkingUpdate ? "Checking…" : "Check for updates"}</button>}
      </SettingRow>
      <SettingRow title="Keyboard shortcuts">
        <table className="small set-shortcuts"><tbody>
          <tr><td>Choose a folder to scan</td><td><Kbd>{mod}</Kbd> <Kbd>O</Kbd></td></tr>
          <tr><td>Search files</td><td><Kbd>{mod}</Kbd> <Kbd>F</Kbd></td></tr>
          <tr><td>Undo the latest change</td><td><Kbd>{mod}</Kbd> <Kbd>Z</Kbd></td></tr>
        </tbody></table>
      </SettingRow>
      {state.backend && <details className="set-more">
        <summary>Technical details</summary>
        <p className="small">Contract {state.backend.ping.contractVersion} · Database {state.backend.ping.dbReady ? "ready" : "not ready"}</p>
        {state.backend.ping.contractVersion !== BACKEND_CONTRACT_VERSION && <p className="banner warn">Expected backend contract {BACKEND_CONTRACT_VERSION}.</p>}
        <p className="small">File manager: {state.backend.capabilities.fileManagerLabel} · Trash: {state.backend.capabilities.trash ? state.backend.capabilities.trashLabel : "Unavailable"}</p>
        <p className="small muted">Folder watching: {state.backend.capabilities.folderMonitoring ? "Available" : "Unavailable"} · Resumable transfers: {state.backend.capabilities.resumableTransfers ? "Available" : "Unavailable"}</p>
      </details>}
    </>,
  };
  const current = SECTIONS.find((item) => item.id === section)!;

  return (
    <div className="settings-layout settings-theme-preview" data-theme={theme}>
      <nav className="settings-nav" aria-label="Settings sections">
        {SECTIONS.map((item) => <button key={item.id} type="button" aria-current={section === item.id ? "page" : undefined}
          className={section === item.id ? "on" : ""} onClick={() => setSection(item.id)}>
          <span>{item.label}</span><small>{item.hint}</small>
        </button>)}
      </nav>
      <section className="settings-panel" aria-labelledby="settings-section-title">
        <h2 id="settings-section-title">{current.label}</h2>
        {message && <div className={`banner ${message.type === "error" ? "err" : "ok"}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
        {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Something went wrong. Please try again." : error.message}</div>}
        {!draft ? <p className="small muted">{error ? error.retryable && <button className="btn" onClick={() => { void load(); }}>Try again</button> : "Loading settings…"}</p>
          : <div key={section} className="suggestions-fade">{content[section]}</div>}
        {dirty && <div className="settings-savebar" role="status">
          <span className="flex-1">You have unsaved changes.</span>
          <button type="button" className="btn sm" disabled={busy} onClick={discard}>Discard</button>
          <button type="button" className="btn sm pri" disabled={busy} onClick={() => { void save(); }}>{busy ? "Saving…" : "Save changes"}</button>
        </div>}
      </section>
    </div>
  );
}
