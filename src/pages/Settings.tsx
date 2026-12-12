import { FutureChip, Kbd } from "../components/ui";
import { DEFAULT_THEME, THEMES } from "../data/themes";
import { cx } from "../lib/cx";
import { binName, modKey } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef, PathMode } from "../types";

function Settings() {
  const { state, update, toast } = useApp();
  const [savingPathMode, setSavingPathMode] = useState(false);
  const { pickFolder } = useActions();
  const mac = state.plat === "mac";
  const mod = modKey(state.plat);

  const setPathMode = async (mode: PathMode) => {
    if (savingPathMode || mode === state.pathMode) return;
    if (!isDesktop()) {
      update((s) => { s.pathMode = mode; });
      return;
    }
    if (!state.backend) {
      toast("Backend settings are unavailable.");
      return;
    }
    setSavingPathMode(true);
    try {
      const settings = await api.settingsSet({ pathDisplayMode: mode });
      update((s) => { s.pathMode = settings.pathDisplayMode; });
    } catch (error) {
      console.error("Could not save path display mode.", error);
      toast(isAppError(error) && error.code !== "E_INTERNAL" ? error.message : "Could not save settings.");
    } finally {
      setSavingPathMode(false);
    }
  };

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
    <div className="grid g2">
      {state.backendError && <div className="banner err col-span-2" role="alert">{state.backendError}</div>}
      {state.backend && (
        <div className="card col-span-2">
          <b>Backend connection</b>
          <p className="small muted">
            Contract {state.backend.ping.contractVersion} · Database {state.backend.ping.dbReady ? "ready" : "not ready"}
            {state.backend.ping.contractVersion !== "0.4.0" && " · Expected contract 0.4.0"}
          </p>
        </div>
      )}
      <div className="card">
        <b>How file locations are shown</b>
        <p className="small muted">Open decision in the plan (section 6). Pick one to see it across the app.</p>
        {pathModes.map(([k, label, example]) => (
          <div
            key={k}
            className={cx("optc", state.pathMode === k && "sel")}
            onClick={() => { void setPathMode(k); }}
          >
            <input type="radio" checked={state.pathMode === k} readOnly />
            <div>
              <b>{label}</b>
              <div className="path">{example}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <b>Safety defaults</b>
        <div className="fld mt-2.5">
          <label>When a file name already exists</label>
          <select>
            <option>Keep both (recommended)</option>
            <option>Skip</option>
            <option>Ask every time</option>
          </select>
          <span className="small muted">“Replace” always asks for confirmation and can’t be the default.</span>
        </div>
        <div className="fld">
          <label>Removed duplicates go to</label>
          <select>
            <option>{binName(state.plat)}</option>
            <option>A review folder</option>
          </select>
        </div>
        <div className="row">
          <button className="toggle on"></button>
          <span className="small">Always show a preview before bulk changes</span>
          <span className="chip mute">locked on</span>
        </div>
      </div>

      <div className="card">
        <b>Folder access</b>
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
          <label>This computer’s name</label>
          <input key={state.plat} type="text" defaultValue={mac ? "Yashwant’s MacBook Air" : "YASHWANT-LAPTOP"} />
        </div>
        <div className="row mb-2">
          <button className="toggle on"></button>
          <span className="small">Visible to nearby computers</span>
        </div>
        <div className="row">
          <button className="toggle on"></button>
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

      <ThemePicker />
    </div>
  );
}

export function ThemePicker() {
  const { state, update } = useApp();
  return (
      <div className="card col-span-2 themes-card">
        <b>Themes</b>
        <p className="small muted mb-0">
          Every theme stays dark and only changes accents, highlights and surfaces. Your choice applies instantly and is
          remembered next time you open FilePorter.
        </p>
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => {
            const on = state.theme === t.id;
            const { bg, ink, muted, acc, onacc, swatches } = t.preview;
            return (
              <button
                key={t.id}
                role="radio"
                aria-checked={on}
                className={cx("themec", on && "sel")}
                style={{ background: bg }}
                onClick={() =>
                  update((s) => {
                    s.theme = t.id;
                  })
                }
              >
                <div className="sw">
                  {swatches.map((c) => (
                    <i key={c} style={{ background: c }}></i>
                  ))}
                </div>
                <div className="nm" style={{ color: ink }}>
                  {t.name}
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
                <div className="sub" style={{ color: muted }}>
                  {t.tags}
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
      "App preferences, including the open decision from the plan: show full paths, shortened paths or friendly folder labels. Changing it here updates every table in the prototype.",
    avail: [
      "Path display mode (full / shortened / friendly)",
      "Default action for duplicates and conflicts",
      "Folder permissions granted to FilePorter",
      "Device name and visibility on the network",
      "Platform capabilities (what works on Windows vs macOS)",
      "Keyboard shortcuts & accessibility",
      "Themes: seven dark palettes, applied instantly and remembered across restarts",
    ],
    flow: null,
    cmds: ["settings_get / settings_set", "platform_capabilities()"],
    states: ["Default"],
  },
  Body: Settings,
};
import { useState } from "react";
import { api } from "../backend/api";
import { isAppError, isDesktop } from "../backend/call";
