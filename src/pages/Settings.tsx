import { useLayoutEffect, useState } from "react";
import { BACKEND_CONTRACT_VERSION } from "../backend/bootstrap";
import { SettingsActions } from "../components/SettingsActions";
import { FutureChip, Kbd } from "../components/ui";
import { DEFAULT_THEME, THEMES, saveTheme, type ThemeId } from "../data/themes";
import { cx } from "../lib/cx";
import { binName, modKey } from "../lib/format";
import { defaultPreviewSettings, loadPreviewSettings, savePreviewSettings, type PreviewSettings } from "../lib/settingsPrefs";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef, PathMode } from "../types";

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
  const [saved, setSaved] = useState(initial.settings);
  const [draft, setDraft] = useState(initial.settings);
  const [savedTheme, setSavedTheme] = useState(state.theme);
  const [theme, setTheme] = useState(state.theme);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    initial.error ? { type: "error", text: initial.error } : null,
  );
  const { pickFolder } = useActions();
  const mac = state.plat === "mac";
  const mod = modKey(state.plat);
  const settingsDirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const dirty = settingsDirty || theme !== savedTheme;
  const change = (patch: Partial<PreviewSettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setMessage(null);
  };
  const save = async (): Promise<boolean> => {
    if (!draft.names.mac.trim() || !draft.names.win.trim()) {
      setMessage({ type: "error", text: "Computer name cannot be empty." });
      return false;
    }
    let settingsSaved = false;
    try {
      if (settingsDirty) {
        savePreviewSettings(draft);
        setSaved(draft);
        update((s) => { s.pathMode = draft.pathMode; });
        settingsSaved = true;
      }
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

  const pathModes: [PathMode, string, string][] = [
    ["friendly", "Friendly labels", "Downloads › Work › file.pptx"],
    ["short", "Shortened path", mac ? "…/Work/file.pptx" : "…\\Work\\file.pptx"],
    ["full", "Full path", mac ? "/Users/yashwant/Downloads/Work/file.pptx" : "C:\\Users\\yashwant\\Downloads\\Work\\file.pptx"],
  ];

  const capabilities: [string, string][] = mac
    ? [
        ["Folder access", "Per-folder permission in Privacy & Security"],
        ["Deleted files", "Moved to Trash"],
        ["Discovery", "Bonjour / mDNS; macOS asks for Local Network permission"],
        ["Firewall", "May prompt for incoming connections"],
      ]
    : [
        ["Folder access", "Controlled Folder Access may block writes"],
        ["Deleted files", "Moved to Recycle Bin"],
        ["Discovery", "mDNS; requires Private network profile"],
        ["Firewall", "Defender Firewall prompt on first run"],
        ["Paths", "Long paths over 260 characters need special handling"],
      ];

  return (
    <div className="grid g2 settings-theme-preview" data-theme={theme}>
      <SettingsActions dirty={dirty} busy={false} onSave={() => { void save(); }} onDiscard={discard} />
      {message && <div className={`banner ${message.type === "error" ? "err" : "ok"} col-span-2`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
      {state.backendError && <div className="banner err col-span-2" role="alert">{state.backendError}</div>}
      {state.backend && (
        <div className="card col-span-2">
          <b>Backend connection</b>
          <p className="small muted">
            Contract {state.backend.ping.contractVersion} · Database {state.backend.ping.dbReady ? "ready" : "not ready"}
            {state.backend.ping.contractVersion !== BACKEND_CONTRACT_VERSION && ` · Expected contract ${BACKEND_CONTRACT_VERSION}`}
          </p>
        </div>
      )}
      <div className="card">
        <b>How file locations are shown</b>
        <p className="small muted">Open decision in the plan (section 6). Save your choice to use it across the app.</p>
        {pathModes.map(([k, label, example]) => (
          <label
            key={k}
            className={cx("optc", draft.pathMode === k && "sel")}
          >
            <input type="radio" name="path-mode" checked={draft.pathMode === k} onChange={() => change({ pathMode: k })} />
            <div>
              <b>{label}</b>
              <div className="path">{example}</div>
            </div>
          </label>
        ))}
      </div>

      <div className="card">
        <b>Safety defaults</b>
        <p className="small muted">Preview preferences only; these controls do not change files.</p>
        <div className="fld mt-2.5">
          <label>When a file name already exists</label>
          <select aria-label="When a file name already exists" value={draft.conflict} onChange={(e) => change({ conflict: e.target.value as PreviewSettings["conflict"] })}>
            <option value="keepBoth">Keep both (recommended)</option>
            <option value="skip">Skip</option>
            <option value="ask">Ask every time</option>
          </select>
          <span className="small muted">“Replace” always asks for confirmation and can’t be the default.</span>
        </div>
        <div className="fld">
          <label>Removed duplicates go to</label>
          <select aria-label="Removed duplicates go to" value={draft.duplicates} onChange={(e) => change({ duplicates: e.target.value as PreviewSettings["duplicates"] })}>
            <option value="trash">{binName(state.plat)}</option>
            <option value="review">A review folder</option>
          </select>
        </div>
        <div className="row">
          <button className="toggle on" disabled aria-label="Always show a preview before bulk changes" aria-pressed="true"></button>
          <span className="small">Always show a preview before bulk changes</span>
          <span className="chip mute">locked on</span>
        </div>
      </div>

      <div className="card">
        <b>Folder access</b>
        <p className="small muted">Folder access is simulated in this prototype.</p>
        <table className="mt-2">
          <tbody>
            <tr>
              <td>📁 Downloads</td>
              <td>
                <span className="chip ok">Allowed</span>
              </td>
              <td>
                <button className="btn sm">Remove</button>
              </td>
            </tr>
            <tr>
              <td>📁 Desktop</td>
              <td>
                <span className="chip ok">Allowed</span>
              </td>
              <td>
                <button className="btn sm">Remove</button>
              </td>
            </tr>
            <tr>
              <td>📁 Documents</td>
              <td>
                <span className="chip mute">Not granted</span>
              </td>
              <td>
                <button className="btn sm" onClick={pickFolder}>
                  Grant…
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <b>Sharing</b>
        <div className="fld mt-2.5">
          <label htmlFor="preview-device-name">This computer’s name</label>
          <input id="preview-device-name" type="text" maxLength={63} value={draft.names[state.plat]} onChange={(e) => change({ names: { ...draft.names, [state.plat]: e.target.value } })} />
        </div>
        <div className="row mb-2">
          <button className={cx("toggle", draft.visible && "on")} aria-label="Visible to nearby computers" aria-pressed={draft.visible} onClick={() => change({ visible: !draft.visible })}></button>
          <span className="small">Visible to nearby computers</span>
        </div>
        <div className="row">
          <button className="toggle on" disabled aria-label="Ask before receiving files" aria-pressed="true"></button>
          <span className="small">Ask before receiving files (required)</span>
          <span className="chip mute">locked on</span>
        </div>
        <div className="row mt-2">
          <button className="toggle" disabled></button>
          <span className="small">Watch folders in background and run rules</span>
          <FutureChip />
        </div>
      </div>

      <div className="card">
        <b>{`Platform capabilities – ${mac ? "macOS" : "Windows"}`}</b>
        <table className="small mt-2">
          <tbody>
            {capabilities.map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <b>Keyboard & accessibility</b>
        <table className="small mt-2">
          <tbody>
            <tr>
              <td>Choose folder to scan</td>
              <td>
                <Kbd>{mod}</Kbd> <Kbd>O</Kbd>
              </td>
            </tr>
            <tr>
              <td>Search files</td>
              <td>
                <Kbd>{mod}</Kbd> <Kbd>F</Kbd>
              </td>
            </tr>
            <tr>
              <td>Undo last operation</td>
              <td>
                <Kbd>{mod}</Kbd> <Kbd>Z</Kbd>
              </td>
            </tr>
            <tr>
              <td>Close dialog</td>
              <td>
                <Kbd>Esc</Kbd>
              </td>
            </tr>
            <tr>
              <td>Move between items</td>
              <td>
                <Kbd>Tab</Kbd> / <Kbd>↑</Kbd> <Kbd>↓</Kbd>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="small muted">Progress is announced to screen readers. Focus is always visible.</p>
      </div>

      <ThemePicker value={theme} onChange={(next) => { setTheme(next); setMessage(null); }} />
    </div>
  );
}

export function ThemePicker({ value, onChange, disabled = false }: { value: ThemeId; onChange: (theme: ThemeId) => void; disabled?: boolean }) {
  return (
      <div className="card col-span-2 themes-card">
        <b>Themes</b>
        <p className="small muted mb-0">
          Preview a theme here. Save changes to apply it throughout the app.
        </p>
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => {
            const on = value === t.id;
            const { bg, ink, muted, acc, onacc, swatches } = t.preview;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                className={cx("themec", on && "sel")}
                style={{ background: bg }}
                onClick={() => onChange(t.id)}
              >
                <div className="sw">
                  {swatches.map((c) => (
                    <i key={c} style={{ background: c }}></i>
                  ))}
                </div>
                <div className="nm" style={{ color: ink }}>
                  {t.name}
                </div>
                <div className="sub" style={{ color: muted }}>
                  {t.tags}
                </div>
                <div className="theme-status">
                  {on ? (
                    <span className="tag" style={{ background: acc, color: onacc }}>
                      Selected
                    </span>
                  ) : (
                    t.id === DEFAULT_THEME && (
                      <span className="tag" style={{ color: muted, border: `1px solid ${muted}55` }}>
                        Default
                      </span>
                    )
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
  );
}

export const settingsPage: PageDef = {
  title: "Settings",
  sub: "Preferences, permissions and platform information.",
  spec: {
    purpose:
      "App preferences, including the open decision from the plan: show full paths, shortened paths or friendly folder labels. Saving updates every table in the prototype.",
    avail: [
      "Path display mode (full / shortened / friendly)",
      "Default action for duplicates and conflicts",
      "Folder permissions granted to FilePorter",
      "Device name and visibility on the network",
      "Platform capabilities (what works on Windows vs macOS)",
      "Keyboard shortcuts & accessibility",
      "Themes: seven dark palettes, applied on save and remembered across restarts",
    ],
    flow: null,
    cmds: ["settings_get / settings_set", "platform_capabilities()"],
    states: ["Default"],
  },
  Body: Settings,
};
