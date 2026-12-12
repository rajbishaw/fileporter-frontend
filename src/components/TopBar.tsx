import { useApp } from "../state/AppContext";
import { isDesktop } from "../backend/call";
import { cx } from "../lib/cx";

export function TopBar() {
  const { state, update } = useApp();
  const developmentMode = state.mode === "development";
  const setMode = (mode: "development" | "normal") =>
    update((s) => {
      s.mode = mode;
    });
  const setPlat = (plat: "mac" | "win") =>
    update((s) => {
      s.plat = plat;
      s.platformManuallySelected = true;
    });

  return (
    <div className={`topbar${developmentMode ? "" : " normal-controls"}`}>
      {developmentMode && (
        <>
          <b>{isDesktop() ? "FilePorter" : "FilePorter prototype"}</b>
          <span>
            {isDesktop()
              ? state.backend
                ? "· connected to backend"
                : state.backendError
                  ? "· backend unavailable"
                  : "· connecting to backend"
              : "· clickable flows (mock data, no backend) · future-release screens locked"}
          </span>
        </>
      )}
      <span className="sp"></span>
      <span>Mode</span>
      <div className="seg" role="group" aria-label="Preview mode">
        <button
          type="button"
          className={cx(state.mode === "development" && "on")}
          aria-pressed={state.mode === "development"}
          onClick={() => setMode("development")}
        >
          Development
        </button>
        <button
          type="button"
          className={cx(state.mode === "normal" && "on")}
          aria-pressed={state.mode === "normal"}
          onClick={() => setMode("normal")}
        >
          Normal
        </button>
      </div>
      <span>Platform</span>
      <div className="seg" role="group" aria-label="Preview platform">
        <button
          type="button"
          className={cx(state.plat === "mac" && "on")}
          aria-pressed={state.plat === "mac"}
          onClick={() => setPlat("mac")}
        >
          macOS
        </button>
        <button
          type="button"
          className={cx(state.plat === "win" && "on")}
          aria-pressed={state.plat === "win"}
          onClick={() => setPlat("win")}
        >
          Windows
        </button>
      </div>
      {developmentMode && !isDesktop() && (
        <button
          className={cx("tbtn", state.showSpec && "on")}
          title="Show or hide the 'About this screen' notes"
          aria-pressed={state.showSpec}
          onClick={() =>
            update((s) => {
              s.showSpec = !s.showSpec;
            })
          }
        >
          ⓘ Screen notes
        </button>
      )}
    </div>
  );
}
