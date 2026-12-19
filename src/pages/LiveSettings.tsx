import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Copy, Folder, Info, Plus, ShieldCheck } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PathDisplayMode } from "@bindings/PathDisplayMode";
import type { Settings } from "@bindings/Settings";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import { api } from "../backend/api";
import { BACKEND_CONTRACT_VERSION } from "../backend/bootstrap";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { accessSummary, computerAccessSupported, coverage, homePickerTitle, useComputerAccess } from "../components/ComputerAccess";
import { useFileViewSize } from "../components/FileVisuals";
import { LifetimeStats } from "../components/LifetimeStats";
import { SettingsActions } from "../components/SettingsActions";
import { useUpdateCheck } from "../components/UpdateBanner";
import { Keys, RetentionSelect, Segmented, SettingRow, SettingsGroup, SettingsMore, Status, Switch, describedBy, hintId } from "../components/settings/SettingsControls";
import { SettingsLayout, SettingsSkeleton, type SettingsSectionDef } from "../components/settings/SettingsLayout";
import { ThemeCards } from "../components/settings/ThemeCards";
import { saveTheme } from "../data/themes";
import { CATEGORY_LABELS } from "../lib/categoryFiles";
import { errorDetail } from "../lib/duplicates";
import { fmt, modKey } from "../lib/format";
import { changedBackendSettings } from "../lib/settingsPrefs";
import { kbpsToMegabytesPerSecond, megabytesPerSecondToKbps } from "../lib/transfers";
import { useApp } from "../state/AppContext";

const lines = (values?: string[]) => (values ?? []).join("\n");
// Keep a trailing empty line while typing so Enter starts a new entry; changedBackendSettings drops blanks before saving.
const parseLines = (text: string) => text.split("\n").map((line, index, all) => index === all.length - 1 ? line : line.trim()).filter((line, index, all) => line !== "" || index === all.length - 1);

type Section = "general" | "folders" | "appearance" | "scanning" | "transfers" | "about";
const SECTIONS: SettingsSectionDef<Section>[] = [
  { id: "general", label: "General" },
  { id: "folders", label: "Folder access" },
  { id: "appearance", label: "Appearance" },
  { id: "scanning", label: "Scanning & exclusions" },
  { id: "transfers", label: "Transfers" },
  { id: "about", label: "About" },
];

const nameProblem = (name: string) => name.trim() ? null : "Enter a name for this computer.";

export function LiveSettings() {
  const { state, update, setSettingsGuard } = useApp();
  const mac = state.plat === "mac";
  const mod = modKey(state.plat);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [savedTheme, setSavedTheme] = useState(state.theme);
  const [theme, setTheme] = useState(state.theme);
  const access = useComputerAccess();
  const folders = access.folders ?? [];
  const foldersLoaded = access.folders !== null;
  const [error, setError] = useState<AppError | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<"home" | "folder" | null>(null);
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
  const nameError = draft ? nameProblem(draft.deviceName) : null;

  const load = async () => {
    setError(null);
    try {
      const next = await api.settingsGet();
      setSettings(next);
      setDraft(next);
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
    if (next.categoryExtensions) setFieldErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith("category-"))));
  };

  const save = async (): Promise<boolean> => {
    if (!settings || !draft || !dirty || busy) return false;
    if (nameError) {
      setSection("general");
      setMessage({ type: "error", text: "Computer name cannot be empty." });
      window.requestAnimationFrame(() => document.getElementById("device-name")?.focus());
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
      setFieldErrors({});
      setMessage({ type: "success", text: patch.categoryExtensions ? "Settings saved. Rescan your folders to apply the new categories." : "Settings saved." });
      return true;
    } catch (e) {
      console.error("Could not save settings.", e);
      const error = toAppError(e);
      const extension = errorDetail(error, "extension");
      if (!backendSaved && extension) {
        // Point at the category whose field holds the rejected extension.
        const kind = (Object.keys(draft.categoryExtensions) as FileKind[]).find((key) => draft.categoryExtensions[key]?.some((value) => value.trim() === extension));
        if (kind) {
          setFieldErrors({ [`category-${kind}`]: `“${extension}” can’t be used: ${error.message}` });
          setSection("scanning");
        }
      }
      setMessage({
        type: "error",
        text: backendSaved
          ? "Backend settings were saved, but the theme could not be saved. Try again."
          : error.code === "E_INTERNAL" ? "Could not save settings. Your changes are still pending."
            : extension ? `“${extension}” can’t be used as a category extension: ${error.message}` : error.message,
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
    setFieldErrors({});
  };
  useLayoutEffect(() => { setSettingsGuard({ dirty, busy, save, discard }); });
  useLayoutEffect(() => () => { setSettingsGuard(null); }, [setSettingsGuard]);

  /** Folder access changes apply straight away; they are not part of the draft. */
  const grant = async (title: string, mode: "home" | "folder" = "folder") => {
    setBusy(true);
    setPicking(mode);
    setMessage(null);
    const before = new Set(folders.map((folder) => folder.id));
    const { folder } = await access.grant(title);
    setPicking(null);
    setBusy(false);
    if (folder) setMessage({ type: "success", text: before.has(folder.id) ? `${folder.displayName} already had access. Nothing changed.` : `FilePorter can now use ${folder.displayName}.` });
  };

  const revoke = async (folder: GrantedFolder) => {
    setBusy(true);
    setMessage(null);
    await access.revoke(folder.id);
    setBusy(false);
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
  const trashLabel = state.backend?.capabilities.trashLabel ?? (mac ? "Trash" : "Recycle Bin");
  const scanning = state.liveScan.status === "scanning";

  const content = (): ReactNode => {
    if (!draft) return null;
    switch (section) {
      case "general": return <>
        <SettingsGroup title="This computer">
          <SettingRow id="device-name" title="Computer name" hint="What nearby computers see when you share files." error={nameError}>
            <input id="device-name" className="st-input" type="text" value={draft.deviceName} maxLength={63} disabled={busy} autoComplete="off" spellCheck={false}
              aria-invalid={!!nameError} aria-describedby={describedBy("device-name", true, nameError)} onChange={(e) => change({ deviceName: e.target.value })} />
          </SettingRow>
          <SettingRow id="conflict-policy" title="When a file name already exists" hint="Used when organising or moving files. Replacing always asks first.">
            <select id="conflict-policy" className="st-select" value={draft.defaultConflictPolicy} disabled={busy} aria-describedby={hintId("conflict-policy")}
              onChange={(e) => change({ defaultConflictPolicy: e.target.value as ConflictPolicy })}>
              <option value="keepBoth">Keep both (add a number)</option><option value="skip">Skip the file</option><option value="replace">Replace (asks first)</option>
            </select>
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="History">
          <SettingRow id="history-retention" title="Keep undo history for" hint="After this, entries stay listed but can’t be undone.">
            <RetentionSelect id="history-retention" value={draft.historyRetentionDays} disabled={busy} describedBy={hintId("history-retention")}
              onChange={(days) => change({ historyRetentionDays: Math.max(0, Math.round(days)) })} />
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="What FilePorter has done for you">
          {overview ? <LifetimeStats lifetime={overview.lifetime} />
            : <SettingRow title="Nothing yet" hint="Space freed, duplicates removed and files organised appear here once FilePorter has cleaned up or organised files." />}
        </SettingsGroup>
        {overview && <SettingsGroup title="At a glance">
          <SettingRow title="Folders FilePorter can use" hint={`${overview.folders.length} ${overview.folders.length === 1 ? "folder" : "folders"}`}>
            <button type="button" className="btn st-btn" onClick={() => setSection("folders")}>Manage</button>
          </SettingRow>
          <SettingRow title="Last scan" hint={overview.latestScan ? `${overview.latestScan.filesScanned.toLocaleString()} files · ${new Date(overview.latestScan.finishedAt).toLocaleString()}` : undefined}>
            <span className="st-value quiet">{overview.latestScan ? overview.latestScan.folderName : "No scan yet"}</span>
          </SettingRow>
          <SettingRow title="Paired computers" hint={`${overview.devices.online} online now`}>
            <span className="st-value">{overview.devices.paired.toLocaleString()}</span>
          </SettingRow>
          {overview.folders.filter((folder) => folder.available && folder.freeBytes !== undefined && folder.totalBytes).slice(0, 3).map((folder) =>
            <SettingRow key={folder.folderId} title={`Free space on ${folder.displayName}`} hint={`of ${fmt(folder.totalBytes!)}`}>
              <span className="st-value">{fmt(folder.freeBytes!)}</span>
            </SettingRow>)}
        </SettingsGroup>}
      </>;

      case "folders": {
        const summary = accessSummary(access);
        const home = access.locations.find((location) => location.key === "home");
        const homeName = home?.path?.split(/[\\/]/).filter(Boolean).pop();
        const homeGranted = !!home?.path && summary.homeCovered;
        const missing = access.locations.filter((location) => location.key !== "home" && location.path && coverage(location, folders).state === "missing");
        return <>
          <p className="st-note"><ShieldCheck size={16} aria-hidden="true" /><span>FilePorter can only look at folders you’ve allowed. Changes here apply right away. Removing access never deletes or moves any files.</span></p>
          <SettingsGroup title="Allowed folders">
            {!foldersLoaded ? <SettingRow title="Loading folders…" />
              : !folders.length ? <SettingRow title="No folders yet" hint="Add a folder so FilePorter can scan, clean up and organise it." />
              : folders.map((folder) => (
                <SettingRow key={folder.id} title={<><Folder size={15} aria-hidden="true" />{folder.displayName}</>} hint={folder.path} hintClassName="path">
                  {folder.available ? <Status tone="ok">Allowed</Status> : <Status tone="warn">Not reachable</Status>}
                  <button type="button" className="btn st-btn" disabled={busy || scanning} title={scanning ? "Wait for the current scan to finish" : undefined}
                    aria-label={`Remove access to ${folder.displayName}`} onClick={() => { void revoke(folder); }}>Remove access</button>
                </SettingRow>
              ))}
            {missing.map((location) => (
              <SettingRow key={location.key} title={<><Folder size={15} aria-hidden="true" />{location.label}</>} hint={location.path} hintClassName="path">
                <button type="button" className="btn st-btn" disabled={busy} aria-label={`Allow access to ${location.label}`}
                  onClick={() => { void grant(`Choose your ${location.label} folder, then click Open`); }}>Allow access</button>
              </SettingRow>
            ))}
          </SettingsGroup>
          <div className="st-actions">
            <button type="button" className="btn st-btn" disabled={busy} onClick={() => { void grant("Choose a folder for FilePorter to work with"); }}>
              <Plus size={14} aria-hidden="true" />{picking === "folder" ? "Waiting for the picker…" : "Add a folder…"}</button>
          </div>
          <SettingsGroup title="Computer permissions">
            <SettingRow title="Access to all your files"
              hint={picking === "home" && homeName ? `In the window that opened, click “${homeName}” under Locations, then click Open.`
                : homeGranted ? "Your home folder is allowed, so FilePorter can reach Desktop, Documents, Downloads and your other folders."
                : "Allow your home folder to include Desktop, Documents, Downloads, Pictures and your other folders in one step."}>
              {homeGranted ? <Status tone="ok">Allowed</Status>
                : <button type="button" className="btn st-btn" disabled={busy || !foldersLoaded} onClick={() => { void grant(homePickerTitle(home?.path), "home"); }}>
                  {picking === "home" ? "Waiting for the picker…" : "Allow home folder…"}</button>}
            </SettingRow>
            <SettingRow title={mac ? "Full Disk Access" : "Controlled folder access"}
              hint={mac ? "Lets FilePorter see protected places like Mail and Library. Optional. Turn it on in System Settings, Privacy & Security."
                : "Windows Security can block changes in protected folders. If changes fail, allow FilePorter under Ransomware protection."}>
              <Status tone="mute">{computerAccessSupported(state.backend?.ping) ? "Managed by the system" : "Not checked by this version"}</Status>
            </SettingRow>
          </SettingsGroup>
        </>;
      }

      case "appearance": return <>
        <SettingsGroup title="Theme" hint="Preview a theme here. Save your changes to use it everywhere.">
          <ThemeCards value={theme} disabled={busy || !settings} onChange={(next) => { setTheme(next); setMessage(null); }} />
        </SettingsGroup>
        <SettingsGroup title="Display">
          <SettingRow id="path-mode" title="Show file locations as" hint="How paths appear across the app.">
            <select id="path-mode" className="st-select" value={draft.pathDisplayMode} disabled={busy} aria-describedby={hintId("path-mode")}
              onChange={(e) => change({ pathDisplayMode: e.target.value as PathDisplayMode })}>
              <option value="friendly">Friendly labels (Downloads › Work)</option>
              <option value="short">Shortened path ({mac ? "…/Work/file" : "…\\Work\\file"})</option>
              <option value="full">Full path</option>
            </select>
          </SettingRow>
          <SettingRow title="File view size" hint="Used for file lists and previews. Applies straight away.">
            <Segmented label="File view size" value={viewSize} onChange={setViewSize}
              options={[["small", "Small"], ["medium", "Medium"], ["large", "Large"]] as const} />
          </SettingRow>
        </SettingsGroup>
      </>;

      case "scanning": return <>
        <SettingsGroup title="Scanning">
          <SettingRow id="watch-folders" title="Watch folders for changes" hint="Tells you when files change after a scan.">
            <Switch id="watch-folders" checked={draft.watchFolders} disabled={busy} describedBy={hintId("watch-folders")} onChange={(on) => change({ watchFolders: on })} />
          </SettingRow>
          <SettingRow id="duplicate-action" title="Remove duplicates by" hint="The method offered first when you remove duplicates.">
            <select id="duplicate-action" className="st-select" value={draft.defaultDuplicateAction} disabled={busy} aria-describedby={hintId("duplicate-action")}
              onChange={(e) => change({ defaultDuplicateAction: e.target.value as DuplicateAction })}>
              <option value="trash">Moving to the {trashLabel}</option><option value="moveToReview">Moving to a review folder</option>
            </select>
          </SettingRow>
          <SettingRow title="Dismissed suggestions" hint="Bring back suggestions you chose “Not now” for. Applies right away.">
            <button type="button" className="btn st-btn" disabled={busy} onClick={() => { void restoreSuggestions(); }}>Show them again</button>
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="Exclusions" hint="Duplicate checks skip these. Nothing in them is changed.">
          <SettingRow id="dup-exclude-folders" title="Never check these folders" hint="One per line, inside a folder you’ve allowed, like code/archive." stack>
            <textarea id="dup-exclude-folders" className="st-textarea" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.folders)} aria-describedby={hintId("dup-exclude-folders")}
              onChange={(e) => change({ duplicateExclusions: { folders: parseLines(e.target.value), patterns: draft.duplicateExclusions?.patterns ?? [] } })} />
          </SettingRow>
          <SettingRow id="dup-exclude-patterns" title="Never check these names" hint="One per line. Wildcards allowed, like *.tf or LICENSE." stack>
            <textarea id="dup-exclude-patterns" className="st-textarea" rows={3} disabled={busy} value={lines(draft.duplicateExclusions?.patterns)} aria-describedby={hintId("dup-exclude-patterns")}
              onChange={(e) => change({ duplicateExclusions: { folders: draft.duplicateExclusions?.folders ?? [], patterns: parseLines(e.target.value) } })} />
          </SettingRow>
        </SettingsGroup>
        <SettingsMore title="File categories" hint="Add extensions to a category, separated by commas, like heic, raw. Applies from the next scan.">
          {(Object.keys(CATEGORY_LABELS) as FileKind[]).filter((kind) => kind !== "other").map((kind) => {
            const id = `category-${kind}`;
            const problem = fieldErrors[id];
            return <SettingRow key={kind} id={id} title={CATEGORY_LABELS[kind]} error={problem}>
              <input id={id} className="st-input wide" type="text" disabled={busy} placeholder="Built-in extensions" autoComplete="off" spellCheck={false}
                aria-invalid={!!problem} aria-describedby={describedBy(id, false, problem)}
                value={(draft.categoryExtensions[kind] ?? []).join(", ")}
                onChange={(e) => {
                  const values = e.target.value.split(",").map((value) => value.trim().replace(/^\./, "").toLowerCase()).filter((value, index, all) => value || index === all.length - 1);
                  const next = { ...draft.categoryExtensions };
                  if (values.some(Boolean) || e.target.value.includes(",")) next[kind] = values; else delete next[kind];
                  change({ categoryExtensions: next });
                }} />
            </SettingRow>;
          })}
          <div className="st-actions">
            <button type="button" className="btn st-btn" disabled={busy || !Object.keys(draft.categoryExtensions).length} onClick={() => change({ categoryExtensions: {} })}>Reset to built-in categories</button>
          </div>
        </SettingsMore>
      </>;

      case "transfers": {
        const limit = draft.bandwidthLimitKbps ? kbpsToMegabytesPerSecond(draft.bandwidthLimitKbps) : "";
        return <>
          <SettingsGroup title="Sharing">
            <SettingRow id="discoverable" title="Visible to nearby computers" hint="When off, new pairing requests are refused. Paired computers can still send.">
              <Switch id="discoverable" checked={draft.discoverable} disabled={busy} describedBy={hintId("discoverable")} onChange={(on) => change({ discoverable: on })} />
            </SettingRow>
            {state.backend?.capabilities.keepAwake && <SettingRow id="keep-awake" title="Stay awake during transfers" hint={mac ? "Closing the lid still puts the computer to sleep." : "Closing the lid or pressing the power button still sleeps the computer."}>
              <Switch id="keep-awake" checked={draft.keepAwakeDuringTransfers} disabled={busy} describedBy={hintId("keep-awake")} onChange={(on) => change({ keepAwakeDuringTransfers: on })} />
            </SettingRow>}
          </SettingsGroup>
          <SettingsGroup title="Limits and location">
            <SettingRow id="upload-limit" title="Upload speed limit" hint="Leave empty for no limit.">
              <input id="upload-limit" className="st-input num" type="number" inputMode="decimal" min={0} step={0.5} placeholder="None" disabled={busy}
                aria-describedby={`${hintId("upload-limit")} upload-limit-unit`} value={limit}
                onChange={(e) => change({ bandwidthLimitKbps: megabytesPerSecondToKbps(Math.max(0, Number(e.target.value) || 0)) })} />
              <span className="st-unit" id="upload-limit-unit">MB/s</span>
            </SettingRow>
            <SettingRow id="receive-folder" title="Save received files to" hint="Choose one of the folders you’ve allowed.">
              <select id="receive-folder" className="st-select" value={draft.defaultReceiveFolderId ?? ""} disabled={busy || !foldersLoaded} aria-describedby={hintId("receive-folder")}
                onChange={(e) => change({ defaultReceiveFolderId: e.target.value || undefined })}>
                <option value="">Downloads (default)</option>
                {folders.filter((folder) => folder.available || folder.id === draft.defaultReceiveFolderId).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
              </select>
            </SettingRow>
          </SettingsGroup>
        </>;
      }

      case "about": {
        const backend = state.backend;
        const caps = backend?.capabilities;
        const ping = backend?.ping;
        const contractOk = ping?.contractVersion === BACKEND_CONTRACT_VERSION;
        const yes = (on?: boolean) => <Status tone={on ? "ok" : "mute"}>{on ? "Yes" : "No"}</Status>;
        const system = ping ? (/mac|windows|linux/i.test(ping.osVersion) ? ping.osVersion : `${ping.os === "macos" ? "macOS" : ping.os === "windows" ? "Windows" : ping.os} ${ping.osVersion}`) : null;
        const diagnostics = {
          app: ping?.appVersion, build: import.meta.env.DEV ? "development" : "release", frontendContract: BACKEND_CONTRACT_VERSION,
          backendContract: ping?.contractVersion, protocol: ping?.protocolVersion, os: ping?.os, osVersion: ping?.osVersion,
          database: ping?.dbReady ? "ready" : "not ready", commands: ping?.commands?.length ?? 0, capabilities: caps,
          update: updates.update ?? null, lastUpdateCheck: updates.lastChecked?.toISOString() ?? null,
        };
        const updateHint = updates.update ? (updates.update.notes ?? `You have ${updates.update.currentVersion}. Updates are signed and checked before installing; FilePorter restarts to finish.`)
          : updates.error ?? updateNote ?? (upToDate ? "You’re on the latest version."
            : import.meta.env.DEV ? "Development builds don’t update themselves. Installed releases check at launch and daily."
            : `Checked at launch and once a day. Last checked: ${updates.lastChecked ? updates.lastChecked.toLocaleString() : "not yet in this session"}.`);
        return <>
          <SettingsGroup title="FilePorter">
            <SettingRow title="Version" hint={`${import.meta.env.DEV ? "Development build" : "Release build"}${system ? ` on ${system}` : ""}`}>
              <span className="st-value">{ping?.appVersion ?? "Unknown"}</span>
            </SettingRow>
            <SettingRow title={updates.update ? `Version ${updates.update.version} is available` : "Software update"} hint={updateHint}>
              {!updates.supported ? <Status tone="mute">Not available in this version</Status>
                : updates.update ? <button type="button" className="btn pri st-btn" disabled={installing} onClick={() => { void installUpdate(); }}>{installing ? "Updating…" : "Restart to update"}</button>
                : <>{upToDate && <Status tone="ok">Up to date</Status>}
                  <button type="button" className="btn st-btn" disabled={checkingUpdate} onClick={() => { void checkUpdates(); }}>{checkingUpdate ? "Checking…" : "Check for updates"}</button></>}
            </SettingRow>
          </SettingsGroup>
          <SettingsGroup title="Keyboard shortcuts">
            <SettingRow title="Choose a folder to scan"><Keys keys={[mod, "O"]} /></SettingRow>
            <SettingRow title="Search files"><Keys keys={[mod, "F"]} /></SettingRow>
            <SettingRow title="Undo the latest change"><Keys keys={[mod, "Z"]} /></SettingRow>
            <SettingRow title="Clean up or remove the selection" hint="Always asks before anything is removed."><Keys keys={[mod, "Delete"]} /></SettingRow>
            <SettingRow title="Close a dialog"><Keys keys={["Esc"]} /></SettingRow>
          </SettingsGroup>
          <SettingsGroup title="Support">
            <SettingRow title="Diagnostics" hint="Versions and capabilities only. No file names or paths.">
              <button type="button" className="btn st-btn" onClick={() => {
                navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2))
                  .then(() => setMessage({ type: "success", text: "Diagnostics copied. Paste them into a bug report." }))
                  .catch(() => setMessage({ type: "error", text: "Couldn’t copy diagnostics." }));
              }}><Copy size={14} aria-hidden="true" />Copy diagnostics</button>
            </SettingRow>
          </SettingsGroup>
          <SettingsMore title="Connection and system details">
            {!ping ? <SettingRow title="Backend" hint={state.backendError ?? "Connecting…"} />
              : <>
                <SettingRow title="Backend contract" hint={contractOk ? "Matches this app" : `This app expects ${BACKEND_CONTRACT_VERSION}`}>
                  <span className="st-value quiet">{ping.contractVersion}</span>{contractOk ? <Status tone="ok">Matches</Status> : <Status tone="warn">Different</Status>}
                </SettingRow>
                <SettingRow title="Sharing protocol"><span className="st-value quiet">v{ping.protocolVersion}</span></SettingRow>
                <SettingRow title="Database">{ping.dbReady ? <Status tone="ok">Ready</Status> : <Status tone="err">Not ready</Status>}</SettingRow>
                <SettingRow title="Commands available"><span className="st-value quiet">{ping.commands?.length ?? "Not reported (older backend)"}</span></SettingRow>
              </>}
            {caps && <>
              <SettingRow title="Removed files go to" hint={caps.trash ? `Can be put back from the ${caps.trashLabel}` : undefined}>
                <span className="st-value quiet">{caps.trash ? caps.trashLabel : "Not available"}</span>{caps.trash && yes(caps.trashUndo)}
              </SettingRow>
              <SettingRow title="Show files in"><span className="st-value quiet">{caps.fileManagerLabel}</span></SettingRow>
              <SettingRow title="Find nearby computers">{yes(caps.lanDiscovery)}</SettingRow>
              <SettingRow title="Watch folders for changes">{yes(caps.folderMonitoring)}</SettingRow>
              <SettingRow title="Resume interrupted transfers">{yes(caps.resumableTransfers)}</SettingRow>
              <SettingRow title="Stay awake during transfers">{yes(caps.keepAwake)}</SettingRow>
              <SettingRow title="Long file paths">{yes(caps.longPaths)}</SettingRow>
            </>}
          </SettingsMore>
        </>;
      }
    }
  };

  const failure = error ?? access.error;
  const banners = <>
    {message && <div className={`banner ${message.type === "error" ? "err" : "ok"}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
    {failure && <div className="banner err" role="alert">
      <span>{failure.code === "E_INTERNAL" ? "Something went wrong. Please try again." : failure.message}</span>
      {!draft && error?.retryable ? <button type="button" className="btn sm" onClick={() => { void load(); }}>Try again</button>
        : !error && <button type="button" className="btn sm" onClick={() => access.setError(null)}>Dismiss</button>}
    </div>}
    {!draft && !error && <p className="sr" role="status">Loading settings…</p>}
  </>;

  return (
    <SettingsLayout theme={theme} sub="Choose how FilePorter works on this computer. Most changes apply when you save them."
      sections={SECTIONS} section={section} onSection={setSection} banners={banners}
      footer={<SettingsActions dirty={dirty} busy={busy} problem={nameError ? "Add a computer name to save." : null} onSave={() => { void save(); }} onDiscard={discard} />}>
      {draft ? content() : error ? <p className="st-note"><Info size={16} aria-hidden="true" /><span>Settings couldn’t be loaded. Your saved settings haven’t changed.</span></p> : <SettingsSkeleton />}
    </SettingsLayout>
  );
}
