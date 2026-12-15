import { Fragment, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PathDisplayMode } from "@bindings/PathDisplayMode";
import type { Settings } from "@bindings/Settings";
import { forgetFolder } from "../backend/knownScans";
import { reloadGrantedFolders } from "../state/scope";
import { api } from "../backend/api";
import { BACKEND_CONTRACT_VERSION } from "../backend/bootstrap";
import { toAppError } from "../backend/call";
import { useUpdateCheck } from "../components/UpdateBanner";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { hasCommand } from "../backend/features";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import { errorDetail } from "../lib/duplicates";
import { Kbd } from "../components/ui";
import { saveTheme } from "../data/themes";
import { CATEGORY_LABELS } from "../lib/categoryFiles";
import { fmt, modKey } from "../lib/format";
import { changedBackendSettings } from "../lib/settingsPrefs";
import { kbpsToMegabytesPerSecond, megabytesPerSecondToKbps } from "../lib/transfers";
import { useApp } from "../state/AppContext";
import { ThemePicker } from "./Settings";

const lines = (values?: string[]) => (values ?? []).join("\n");
// Keep a trailing empty line while typing so Enter starts a new entry; changedBackendSettings drops blanks before saving.
const parseLines = (text: string) => text.split("\n").map((line, index, all) => index === all.length - 1 ? line : line.trim()).filter((line, index, all) => line !== "" || index === all.length - 1);

type Section = "general" | "appearance" | "files" | "duplicates" | "sharing" | "folders" | "about";
const SECTIONS: { id: Section; label: string; hint: string }[] = [
  { id: "general", label: "General", hint: "This computer, space saved" },
  { id: "appearance", label: "Appearance", hint: "Theme, paths, file view" },
  { id: "files", label: "Files & history", hint: "Watching, history, categories" },
  { id: "duplicates", label: "Duplicates", hint: "Default action, exclusions" },
  { id: "sharing", label: "Sharing", hint: "Visibility, transfers" },
  { id: "folders", label: "Folder access", hint: "Folders FilePorter can use" },
  { id: "about", label: "About & updates", hint: "Version, updates, system" },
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
  const [upToDate, setUpToDate] = useState(false);
  // "You're on the latest version" fades out after 10 seconds.
  useEffect(() => {
    if (!upToDate) return;
    const timer = window.setTimeout(() => setUpToDate(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [upToDate]);
  const [installing, setInstalling] = useState(false);
  const [section, setSection] = useState<Section>("general");
  // Success messages clear themselves; errors stay until the next change or save.
  useEffect(() => {
    if (message?.type !== "success") return;
    const timer = window.setTimeout(() => setMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  const [overview, setOverview] = useState<OverviewSummary | null>(null);
  const [viewSize, setViewSize] = useFileViewSize();
  useEffect(() => {
    if (!hasCommand(state.backend?.ping, "overview_summary")) return;
    let active = true;
    api.overviewSummary().then((value) => { if (active) setOverview(value); })
      .catch((e: unknown) => console.error("Could not load the overview summary.", e));
    return () => { active = false; };
  }, [state.backend?.ping]);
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
      forgetFolder(id);
      setFolders(await api.foldersList());
      void reloadGrantedFolders();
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
    setUpToDate(next === null);
  };
  const installUpdate = async () => {
    setInstalling(true);
    try { await api.appUpdateInstall(); }
    catch (e) {
      const failure = toAppError(e);
      if (failure.code === "E_NOT_FOUND") setUpToDate(true);
      setUpdateNote(failure.code === "E_NOT_FOUND" ? null : failure.code === "E_INTERNAL" ? "The update couldn’t be installed. Nothing was changed; try again later." : failure.message);
      if (failure.code === "E_NOT_FOUND") updates.setUpdate(null);
    } finally { setInstalling(false); }
  };
  const trashLabel = state.backend?.capabilities.trashLabel ?? "Trash";
  const content: Record<Section, ReactNode> = !draft ? {} as Record<Section, ReactNode> : {
    general: <>
      <SettingRow title="This computer’s name" hint="What nearby computers see when you share files." htmlFor="device-name">
        <input id="device-name" type="text" value={draft.deviceName} maxLength={63} disabled={busy} onChange={(e) => change({ deviceName: e.target.value })} />
      </SettingRow>
      <SettingRow title="When a file name already exists" hint="Used when organising or moving files." htmlFor="conflict-policy">
        <select id="conflict-policy" value={draft.defaultConflictPolicy} disabled={busy} onChange={(e) => change({ defaultConflictPolicy: e.target.value as ConflictPolicy })}>
          <option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace (asks first)</option>
        </select>
      </SettingRow>
      <h3 className="set-heading">What FilePorter has done for you</h3>
      {overview ? <div className="set-stats">
        <div><b>{fmt(overview.lifetime.bytesFreed)}</b><span>space freed</span></div>
        <div><b>{overview.lifetime.duplicatesRemoved.toLocaleString()}</b><span>duplicates removed</span></div>
        <div><b>{overview.lifetime.filesOrganised.toLocaleString()}</b><span>files organised</span></div>
      </div> : <p className="small muted">Totals appear once FilePorter has organised or cleaned up files.</p>}
      {overview && <>
        <h3 className="set-heading">At a glance</h3>
        <dl className="set-facts">
          <dt>Folders FilePorter can use</dt><dd>{overview.folders.length} <button className="btn sm ghost" onClick={() => setSection("folders")}>Manage</button></dd>
          <dt>Last scan</dt><dd>{overview.latestScan ? `${overview.latestScan.folderName} · ${overview.latestScan.filesScanned.toLocaleString()} files · ${new Date(overview.latestScan.finishedAt).toLocaleString()}` : "No scan yet"}</dd>
          <dt>Paired computers</dt><dd>{overview.devices.paired} ({overview.devices.online} online now)</dd>
          {overview.folders.filter((folder) => folder.available && folder.freeBytes !== undefined && folder.totalBytes).slice(0, 3).map((folder) =>
            <Fragment key={folder.folderId}><dt>Free space · {folder.displayName}</dt><dd>{fmt(folder.freeBytes!)} of {fmt(folder.totalBytes!)}</dd></Fragment>)}
        </dl>
      </>}
    </>,
    appearance: <>
      <ThemePicker value={theme} disabled={busy || !settings} onChange={(next) => { setTheme(next); setMessage(null); }} />
      <SettingRow title="Show file locations as" hint="How paths appear across the app." htmlFor="path-mode">
        <select id="path-mode" value={draft.pathDisplayMode} disabled={busy} onChange={(e) => change({ pathDisplayMode: e.target.value as PathDisplayMode })}>
          <option value="friendly">Friendly labels</option><option value="short">Shortened path</option><option value="full">Full path</option>
        </select>
      </SettingRow>
      <SettingRow title="File view size" hint="Used for file lists and previews. Applies straight away.">
        <FileViewSelector size={viewSize} onChange={setViewSize} />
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
    about: (() => {
      const backend = state.backend;
      const caps = backend?.capabilities;
      const ping = backend?.ping;
      const contractOk = ping?.contractVersion === BACKEND_CONTRACT_VERSION;
      const yes = (on?: boolean) => <span className={`chip ${on ? "ok" : "mute"}`}>{on ? "Yes" : "No"}</span>;
      const diagnostics = {
        app: ping?.appVersion, build: import.meta.env.DEV ? "development" : "release", frontendContract: BACKEND_CONTRACT_VERSION,
        backendContract: ping?.contractVersion, protocol: ping?.protocolVersion, os: ping?.os, osVersion: ping?.osVersion,
        database: ping?.dbReady ? "ready" : "not ready", commands: ping?.commands?.length ?? 0, capabilities: caps,
        update: updates.update ?? null, lastUpdateCheck: updates.lastChecked?.toISOString() ?? null,
      };
      return <>
        <h3 className="set-heading">FilePorter</h3>
        <dl className="set-facts">
          <dt>App version</dt><dd><b>{ping?.appVersion ?? "—"}</b></dd>
          <dt>Build</dt><dd>{import.meta.env.DEV ? "Development — doesn’t update itself" : "Release"}</dd>
          <dt>System</dt><dd>{ping ? (/mac|windows|linux/i.test(ping.osVersion) ? ping.osVersion : `${ping.os === "macos" ? "macOS" : ping.os === "windows" ? "Windows" : ping.os} ${ping.osVersion}`) : "—"}</dd>
        </dl>

        <h3 className="set-heading">Updates</h3>
        <SettingRow title={updates.update ? `Version ${updates.update.version} is available` : "Software update"}
          hint={updates.update ? (updates.update.notes ?? `You have ${updates.update.currentVersion}. Updates are signed and checked before installing; FilePorter restarts to finish.`)
            : updates.error ?? updateNote ?? (import.meta.env.DEV ? "Development builds don’t update themselves; installed releases check at launch and daily." : "Checked at launch and once a day. Updates are signed and verified before installing.")}>
          {!updates.supported ? <span className="small muted">Not available in this version</span>
            : updates.update ? <button className="btn sm pri" disabled={installing} onClick={() => { void installUpdate(); }}>{installing ? "Updating…" : "Restart to update"}</button>
            : <button className="btn sm" disabled={checkingUpdate} onClick={() => { void checkUpdates(); }}>{checkingUpdate ? "Checking…" : "Check for updates"}</button>}
        </SettingRow>
        {upToDate && <p className="small set-note set-ok" role="status">✓ You’re on the latest version.</p>}
        <p className="small muted set-note">Last checked: {updates.lastChecked ? updates.lastChecked.toLocaleString() : "not yet in this session"}</p>

        <h3 className="set-heading">Backend connection</h3>
        {!ping ? <p className="small muted">{state.backendError ?? "Connecting…"}</p> : <dl className="set-facts">
          <dt>Status</dt><dd><span className="chip ok">Connected</span></dd>
          <dt>Contract</dt><dd>{ping.contractVersion} {contractOk ? <span className="chip ok">Matches</span> : <span className="chip warn">Expected {BACKEND_CONTRACT_VERSION}</span>}</dd>
          <dt>Sharing protocol</dt><dd>v{ping.protocolVersion}</dd>
          <dt>Database</dt><dd>{ping.dbReady ? <span className="chip ok">Ready</span> : <span className="chip err">Not ready</span>}</dd>
          <dt>Commands available</dt><dd>{ping.commands?.length ?? "Not reported (older backend)"}</dd>
        </dl>}

        {caps && <>
          <h3 className="set-heading">This computer</h3>
          <dl className="set-facts">
            <dt>Removed files go to</dt><dd>{caps.trash ? caps.trashLabel : "Not available"} {caps.trash && yes(caps.trashUndo)}<span className="small muted"> undo from {caps.trashLabel}</span></dd>
            <dt>Show files in</dt><dd>{caps.fileManagerLabel}</dd>
            <dt>Find nearby computers</dt><dd>{yes(caps.lanDiscovery)}</dd>
            <dt>Watch folders for changes</dt><dd>{yes(caps.folderMonitoring)}</dd>
            <dt>Resume interrupted transfers</dt><dd>{yes(caps.resumableTransfers)}</dd>
            <dt>Stay awake during transfers</dt><dd>{yes(caps.keepAwake)}</dd>
            <dt>Long file paths</dt><dd>{yes(caps.longPaths)}</dd>
          </dl>
        </>}

        <h3 className="set-heading">Keyboard shortcuts</h3>
        <table className="small set-shortcuts"><tbody>
          <tr><td>Choose a folder to scan</td><td><Kbd>{mod}</Kbd> <Kbd>O</Kbd></td></tr>
          <tr><td>Search files</td><td><Kbd>{mod}</Kbd> <Kbd>F</Kbd></td></tr>
          <tr><td>Undo the latest change</td><td><Kbd>{mod}</Kbd> <Kbd>Z</Kbd></td></tr>
        </tbody></table>

        <div className="row mt-4">
          <button className="btn sm" onClick={() => {
            navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2))
              .then(() => setMessage({ type: "success", text: "Diagnostics copied. Paste them into a bug report." }))
              .catch(() => setMessage({ type: "error", text: "Couldn’t copy diagnostics." }));
          }}>Copy diagnostics</button>
          <span className="small muted">Versions and capabilities only — no file names or paths.</span>
        </div>
      </>;
    })(),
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
