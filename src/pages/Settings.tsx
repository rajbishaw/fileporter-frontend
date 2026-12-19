import { useLayoutEffect, useState } from "react";
import { Folder, Plus, ShieldCheck } from "lucide-react";
import { BACKEND_CONTRACT_VERSION } from "../backend/bootstrap";
import { SettingsActions } from "../components/SettingsActions";
import { Keys, RetentionSelect, Segmented, SettingRow, SettingsGroup, SettingsMore, Status, Switch, describedBy, hintId } from "../components/settings/SettingsControls";
import { SettingsLayout, type SettingsSectionDef } from "../components/settings/SettingsLayout";
import { ThemeCards } from "../components/settings/ThemeCards";
import { useFileViewSize } from "../components/FileVisuals";
import { saveTheme } from "../data/themes";
import { binName, modKey } from "../lib/format";
import { defaultPreviewSettings, loadPreviewSettings, savePreviewSettings, type PreviewSettings } from "../lib/settingsPrefs";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef, PathMode } from "../types";

type Section = "general" | "folders" | "appearance" | "scanning" | "transfers" | "about";
const SECTIONS: SettingsSectionDef<Section>[] = [
  { id: "general", label: "General" },
  { id: "folders", label: "Folder access" },
  { id: "appearance", label: "Appearance" },
  { id: "scanning", label: "Scanning & exclusions" },
  { id: "transfers", label: "Transfers" },
  { id: "about", label: "About" },
];

/**
 * Prototype-only preferences that mirror desktop settings. They follow the same Save / Discard model but are kept
 * for this browser session only; the stored preview preferences (settingsPrefs) are unchanged.
 */
interface SessionPrefs {
  historyRetentionDays: number;
  watchFolders: boolean;
  excludedFolders: string;
  excludedNames: string;
  keepAwake: boolean;
  uploadLimit: string;
  receiveFolder: string;
}
let sessionPrefs: SessionPrefs = {
  historyRetentionDays: 90, watchFolders: true, excludedFolders: "", excludedNames: "", keepAwake: true, uploadLimit: "", receiveFolder: "Downloads",
};
/** Simulated folder access; like the desktop app, changes apply straight away and aren't part of the draft. */
let sessionFolders = [
  { name: "Downloads", on: true },
  { name: "Desktop", on: true },
  { name: "Documents", on: false },
];

interface Draft { prefs: PreviewSettings; session: SessionPrefs }
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

function Settings() {
  const { state, update, setSettingsGuard } = useApp();
  const [initial] = useState(() => {
    try {
      return { settings: loadPreviewSettings(), error: "" };
    } catch (error) {
      console.error("Could not load preview settings.", error);
      return { settings: defaultPreviewSettings(), error: "Could not load saved preview settings. Saving will replace them." };
    }
  });
  const [saved, setSaved] = useState<Draft>(() => ({ prefs: initial.settings, session: sessionPrefs }));
  const [draft, setDraft] = useState<Draft>(saved);
  const [savedTheme, setSavedTheme] = useState(state.theme);
  const [theme, setTheme] = useState(state.theme);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    initial.error ? { type: "error", text: initial.error } : null,
  );
  const [section, setSection] = useState<Section>("general");
  const [folders, setFolders] = useState(sessionFolders);
  const [viewSize, setViewSize] = useFileViewSize();
  const { pickFolder } = useActions();
  const mac = state.plat === "mac";
  const mod = modKey(state.plat);
  const prefsDirty = JSON.stringify(draft.prefs) !== JSON.stringify(saved.prefs);
  const dirty = !same(draft, saved) || theme !== savedTheme;
  const name = draft.prefs.names[state.plat];
  const nameError = name.trim() ? null : "Enter a name for this computer.";
  const limitError = draft.session.uploadLimit.trim() && !(Number(draft.session.uploadLimit) >= 0) ? "Enter a number of MB/s, or leave it empty." : null;

  const changePrefs = (patch: Partial<PreviewSettings>) => {
    setDraft((current) => ({ ...current, prefs: { ...current.prefs, ...patch } }));
    setMessage(null);
  };
  const changeSession = (patch: Partial<SessionPrefs>) => {
    setDraft((current) => ({ ...current, session: { ...current.session, ...patch } }));
    setMessage(null);
  };
  const save = async (): Promise<boolean> => {
    const problem = nameError ? { section: "general" as const, field: "device-name" } : limitError ? { section: "transfers" as const, field: "upload-limit" } : null;
    if (problem) {
      setSection(problem.section);
      setMessage({ type: "error", text: nameError ? "Computer name cannot be empty." : "Upload speed limit must be a number." });
      window.requestAnimationFrame(() => document.getElementById(problem.field)?.focus());
      return false;
    }
    let settingsSaved = false;
    try {
      if (prefsDirty) {
        savePreviewSettings(draft.prefs);
        update((s) => { s.pathMode = draft.prefs.pathMode; });
      }
      sessionPrefs = draft.session;
      setSaved(draft);
      settingsSaved = true;
      if (theme !== savedTheme) {
        saveTheme(theme);
        setSavedTheme(theme);
        update((s) => { s.theme = theme; });
      }
      setMessage({ type: "success", text: "Settings saved." });
      return true;
    } catch (error) {
      console.error("Could not save preview settings.", error);
      setMessage({ type: "error", text: settingsSaved ? "Preferences were saved, but the theme could not be saved. Try again." : "Could not save settings. Your changes are still pending." });
      return false;
    }
  };
  const discard = () => {
    setDraft(saved);
    setTheme(savedTheme);
    setMessage(null);
  };
  useLayoutEffect(() => { setSettingsGuard({ dirty, busy: false, save, discard }); });
  useLayoutEffect(() => () => { setSettingsGuard(null); }, [setSettingsGuard]);

  const toggleFolder = (index: number) => {
    const next = folders.map((folder, i) => i === index ? { ...folder, on: !folder.on } : folder);
    sessionFolders = next;
    setFolders(next);
    const folder = next[index];
    setMessage({ type: "success", text: folder.on ? `FilePorter can now use ${folder.name}.` : `Removed access to ${folder.name}. No files were changed.` });
  };

  const pathModes: [PathMode, string][] = [
    ["friendly", "Friendly labels (Downloads › Work)"],
    ["short", `Shortened path (${mac ? "…/Work/file.pptx" : "…\\Work\\file.pptx"})`],
    ["full", "Full path"],
  ];
  const home = mac ? "/Users/yashwant" : "C:\\Users\\yashwant";
  const sep = mac ? "/" : "\\";
  const capabilities: [string, string][] = mac
    ? [
        ["Folder access", "Per-folder permission in Privacy & Security"],
        ["Removed files", "Moved to the Trash"],
        ["Finding nearby computers", "Bonjour; macOS asks for Local Network permission"],
        ["Firewall", "May ask to allow incoming connections"],
      ]
    : [
        ["Folder access", "Controlled folder access may block changes"],
        ["Removed files", "Moved to the Recycle Bin"],
        ["Finding nearby computers", "Needs a Private network profile"],
        ["Firewall", "Defender Firewall asks on first run"],
        ["Long paths", "Paths over 260 characters need special handling"],
      ];

  const content = () => {
    switch (section) {
      case "general": return <>
        <SettingsGroup title="This computer">
          <SettingRow id="device-name" title="Computer name" hint="What nearby computers see when you share files." error={nameError}>
            <input id="device-name" className="st-input" type="text" maxLength={63} value={name} autoComplete="off" spellCheck={false}
              aria-invalid={!!nameError} aria-describedby={describedBy("device-name", true, nameError)}
              onChange={(e) => changePrefs({ names: { ...draft.prefs.names, [state.plat]: e.target.value } })} />
          </SettingRow>
          <SettingRow id="conflict-policy" title="When a file name already exists" hint="Used when organising or moving files. Replacing always asks first.">
            <select id="conflict-policy" className="st-select" value={draft.prefs.conflict} aria-describedby={hintId("conflict-policy")}
              onChange={(e) => changePrefs({ conflict: e.target.value as PreviewSettings["conflict"] })}>
              <option value="keepBoth">Keep both (add a number)</option>
              <option value="skip">Skip the file</option>
              <option value="ask">Ask me each time</option>
            </select>
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="History">
          <SettingRow id="history-retention" title="Keep undo history for" hint="After this, entries stay listed but can’t be undone.">
            <RetentionSelect id="history-retention" value={draft.session.historyRetentionDays} describedBy={hintId("history-retention")}
              onChange={(days) => changeSession({ historyRetentionDays: days })} />
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="What FilePorter has done for you">
          <SettingRow title="Nothing yet" hint="Space freed, duplicates removed and files organised appear here once FilePorter has cleaned up or organised files." />
        </SettingsGroup>
      </>;

      case "folders": return <>
        <p className="st-note"><ShieldCheck size={16} aria-hidden="true" /><span>FilePorter can only look at folders you’ve allowed. Changes here apply right away. Removing access never deletes or moves any files. Folder access is simulated in this prototype.</span></p>
        <SettingsGroup title="Folders">
          {folders.map((folder, index) => (
            <SettingRow key={folder.name} title={<><Folder size={15} aria-hidden="true" />{folder.name}</>} hint={`${home}${sep}${folder.name}`} hintClassName="path">
              {folder.on && <Status tone="ok">Allowed</Status>}
              <button type="button" className="btn st-btn" aria-label={`${folder.on ? "Remove access to" : "Allow access to"} ${folder.name}`} onClick={() => toggleFolder(index)}>
                {folder.on ? "Remove access" : "Allow access"}</button>
            </SettingRow>
          ))}
        </SettingsGroup>
        <div className="st-actions">
          <button type="button" className="btn st-btn" onClick={pickFolder}><Plus size={14} aria-hidden="true" />Add a folder…</button>
        </div>
        <SettingsGroup title="Computer permissions">
          <SettingRow title={mac ? "Full Disk Access" : "Controlled folder access"}
            hint={mac ? "Lets FilePorter see protected places like Mail and Library. Optional. Turn it on in System Settings, Privacy & Security."
              : "Windows Security can block changes in protected folders. If changes fail, allow FilePorter under Ransomware protection."}>
            <Status tone="mute">Optional</Status>
          </SettingRow>
        </SettingsGroup>
      </>;

      case "appearance": return <>
        <SettingsGroup title="Theme" hint="Preview a theme here. Save your changes to use it everywhere.">
          <ThemeCards value={theme} onChange={(next) => { setTheme(next); setMessage(null); }} />
        </SettingsGroup>
        <SettingsGroup title="Display">
          <SettingRow id="path-mode" title="Show file locations as" hint="How paths appear across the app.">
            <select id="path-mode" className="st-select" value={draft.prefs.pathMode} aria-describedby={hintId("path-mode")}
              onChange={(e) => changePrefs({ pathMode: e.target.value as PathMode })}>
              {pathModes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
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
            <Switch id="watch-folders" checked={draft.session.watchFolders} describedBy={hintId("watch-folders")} onChange={(on) => changeSession({ watchFolders: on })} />
          </SettingRow>
          <SettingRow id="duplicate-action" title="Remove duplicates by" hint="The method offered first when you remove duplicates.">
            <select id="duplicate-action" className="st-select" value={draft.prefs.duplicates} aria-describedby={hintId("duplicate-action")}
              onChange={(e) => changePrefs({ duplicates: e.target.value as PreviewSettings["duplicates"] })}>
              <option value="trash">Moving to the {binName(state.plat)}</option>
              <option value="review">Moving to a review folder</option>
            </select>
          </SettingRow>
          <SettingRow title="Preview before bulk changes" hint="FilePorter always shows what will change before it changes anything.">
            <Status tone="mute">Always on</Status>
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="Exclusions" hint="Duplicate checks skip these. Nothing in them is changed.">
          <SettingRow id="dup-exclude-folders" title="Never check these folders" hint="One per line, inside a folder you’ve allowed, like code/archive." stack>
            <textarea id="dup-exclude-folders" className="st-textarea" rows={3} value={draft.session.excludedFolders} aria-describedby={hintId("dup-exclude-folders")}
              onChange={(e) => changeSession({ excludedFolders: e.target.value })} />
          </SettingRow>
          <SettingRow id="dup-exclude-patterns" title="Never check these names" hint="One per line. Wildcards allowed, like *.tf or LICENSE." stack>
            <textarea id="dup-exclude-patterns" className="st-textarea" rows={3} value={draft.session.excludedNames} aria-describedby={hintId("dup-exclude-patterns")}
              onChange={(e) => changeSession({ excludedNames: e.target.value })} />
          </SettingRow>
        </SettingsGroup>
      </>;

      case "transfers": return <>
        <SettingsGroup title="Sharing">
          <SettingRow id="discoverable" title="Visible to nearby computers" hint="When off, new pairing requests are refused. Paired computers can still send.">
            <Switch id="discoverable" checked={draft.prefs.visible} describedBy={hintId("discoverable")} onChange={(on) => changePrefs({ visible: on })} />
          </SettingRow>
          <SettingRow id="keep-awake" title="Stay awake during transfers" hint={mac ? "Closing the lid still puts the computer to sleep." : "Closing the lid or pressing the power button still sleeps the computer."}>
            <Switch id="keep-awake" checked={draft.session.keepAwake} describedBy={hintId("keep-awake")} onChange={(on) => changeSession({ keepAwake: on })} />
          </SettingRow>
          <SettingRow title="Ask before receiving files" hint="You always choose whether to accept files from another computer.">
            <Status tone="mute">Always on</Status>
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="Limits and location">
          <SettingRow id="upload-limit" title="Upload speed limit" hint="Leave empty for no limit." error={limitError}>
            <span className="st-inline">
              <input id="upload-limit" className="st-input num" type="text" inputMode="decimal" placeholder="None" value={draft.session.uploadLimit}
                aria-invalid={!!limitError} aria-describedby={[describedBy("upload-limit", true, limitError), "upload-limit-unit"].join(" ")}
                onChange={(e) => changeSession({ uploadLimit: e.target.value })} />
              <span className="st-unit" id="upload-limit-unit">MB/s</span>
            </span>
          </SettingRow>
          <SettingRow id="receive-folder" title="Save received files to" hint="Choose one of the folders you’ve allowed.">
            <select id="receive-folder" className="st-select" value={draft.session.receiveFolder} aria-describedby={hintId("receive-folder")}
              onChange={(e) => changeSession({ receiveFolder: e.target.value })}>
              {folders.filter((folder) => folder.on || folder.name === draft.session.receiveFolder || folder.name === "Downloads").map((folder) =>
                <option key={folder.name} value={folder.name}>{folder.name}{folder.name === "Downloads" ? " (default)" : ""}</option>)}
            </select>
          </SettingRow>
        </SettingsGroup>
      </>;

      case "about": return <>
        <SettingsGroup title="FilePorter">
          <SettingRow title="Version" hint={`Browser prototype. Expects backend contract ${BACKEND_CONTRACT_VERSION}.`}>
            <span className="st-value quiet">Prototype</span>
          </SettingRow>
          <SettingRow title="Backend" hint={state.backend ? `Contract ${state.backend.ping.contractVersion} · database ${state.backend.ping.dbReady ? "ready" : "not ready"}` : state.backendError ?? "Sample data. No files are changed."}>
            {state.backend ? <Status tone={state.backend.ping.contractVersion === BACKEND_CONTRACT_VERSION ? "ok" : "warn"}>{state.backend.ping.contractVersion === BACKEND_CONTRACT_VERSION ? "Connected" : "Different contract"}</Status>
              : <Status tone="mute">Not connected</Status>}
          </SettingRow>
        </SettingsGroup>
        <SettingsGroup title="Keyboard shortcuts" hint="Progress is announced to screen readers, and focus is always visible.">
          <SettingRow title="Choose a folder to scan"><Keys keys={[mod, "O"]} /></SettingRow>
          <SettingRow title="Search files"><Keys keys={[mod, "F"]} /></SettingRow>
          <SettingRow title="Undo the latest change"><Keys keys={[mod, "Z"]} /></SettingRow>
          <SettingRow title="Clean up or remove the selection" hint="Always asks before anything is removed."><Keys keys={[mod, "Delete"]} /></SettingRow>
          <SettingRow title="Close a dialog"><Keys keys={["Esc"]} /></SettingRow>
          <SettingRow title="Move between items"><Keys keys={["Tab", "↑", "↓"]} /></SettingRow>
        </SettingsGroup>
        <SettingsMore title={`What works on ${mac ? "macOS" : "Windows"}`}>
          {capabilities.map(([title, value]) => <SettingRow key={title} title={title} hint={value} />)}
        </SettingsMore>
      </>;
    }
  };

  const banners = <>
    {message && <div className={`banner ${message.type === "error" ? "err" : "ok"}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
    {state.backendError && <div className="banner err" role="alert">{state.backendError}</div>}
  </>;

  return (
    <SettingsLayout theme={theme} sub="Choose how FilePorter works on this computer. Most changes apply when you save them."
      sections={SECTIONS} section={section} onSection={setSection} banners={banners}
      footer={<SettingsActions dirty={dirty} busy={false} problem={nameError ? "Add a computer name to save." : limitError ? "Fix the upload speed limit to save." : null}
        onSave={() => { void save(); }} onDiscard={discard} />}>
      {content()}
    </SettingsLayout>
  );
}

export const settingsPage: PageDef = {
  title: "Settings",
  sub: "Choose how FilePorter works on this computer.",
  ownHeading: true,
  spec: {
    purpose:
      "App preferences in six groups: General, Folder access, Appearance, Scanning & exclusions, Transfers and About. Edits are drafts until saved; folder access changes apply straight away.",
    avail: [
      "Computer name, name-conflict policy and undo history",
      "Folder access: allow or remove folders; removing access never deletes files",
      "Themes: seven dark palettes, previewed here and applied on save",
      "Path display mode and file view size",
      "Watch folders, duplicate default action and exclusions",
      "Visibility to nearby computers, staying awake, upload limit and where received files go",
      "Version, updates, keyboard shortcuts and platform capabilities",
    ],
    flow: null,
    cmds: ["settings_get / settings_set", "folders_grant / folders_list / folders_revoke", "suggestions_restore", "app_update_check / app_update_install"],
    states: ["Default", "Unsaved changes", "Validation error"],
  },
  Body: Settings,
};
