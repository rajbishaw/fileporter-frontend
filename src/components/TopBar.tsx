import { useApp } from "../state/AppContext";
import { isDesktop } from "../backend/call";
import { cx } from "../lib/cx";

export function TopBar() {
  const { state, update } = useApp();
  const setPlat = (plat: "mac" | "win") =>
    update((s) => {
      s.plat = plat;
    });

  return (
    <div className="topbar">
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
      <span className="sp"></span>
      {!isDesktop() && <>
      <span>Platform</span>
      <div className="seg">
        <button className={cx(state.plat === "mac" && "on")} onClick={() => setPlat("mac")}>
          macOS
        </button>
        <button className={cx(state.plat === "win" && "on")} onClick={() => setPlat("win")}>
          Windows
        </button>
      </div>
      <button
        className={cx("tbtn", state.showSpec && "on")}
        title="Show or hide the 'About this screen' notes"
        onClick={() =>
          update((s) => {
            s.showSpec = !s.showSpec;
          })
        }
      >
        ⓘ Screen notes
      </button>
      </>}
    </div>
  );
}
