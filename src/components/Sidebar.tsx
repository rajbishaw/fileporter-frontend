import { isProductionApp } from "../backend/build";
import { Fragment, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import logo from "../assets/logo.png";
import { SHOW_FUTURE } from "../config";
import { isDesktop } from "../backend/call";
import { NAV } from "../data/mock";
import { cx } from "../lib/cx";
import { dupGroups } from "../lib/format";
import { SIDEBAR, clampWidth, resolveDrag, type SidebarPrefs } from "../lib/sidebarPrefs";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import type { PageKey } from "../types";

/** Shared sizing so every sidebar icon has the same box and stroke weight. */
const ICON = { size: 18, strokeWidth: 1.75 } as const;
/** Section-heading icons are smaller; the stroke is scaled so the rendered line weight matches (≈1.3px). */
const HEADING_ICON = { size: 12, strokeWidth: 2.6 } as const;

export function Sidebar() {
  const { state, update, go } = useApp();
  const { incoming, devices } = useSharing();
  // Live size while dragging; committed to app state (and storage) on release to avoid app-wide re-renders.
  const [drag, setDrag] = useState<SidebarPrefs | null>(null);
  const { collapsed, width } = drag ?? state.sidebar;

  const setSidebar = (next: SidebarPrefs) =>
    update((s) => {
      s.sidebar = next;
    });

  const count = (k: PageKey): ReactNode => {
    if (isDesktop()) {
      if (k === "scan") return state.liveScan.summary?.filesScanned || "";
      if (k === "transfers") return incoming.length || "";
      if (k === "devices") return devices.filter((device) => device.state === "new").length || "";
      return "";
    }
    if (k === "duplicates") return dupGroups(state.files).length || "";
    if (k === "scan" && state.files.length) return state.files.length;
    if (k === "transfers" && state.incoming) return <b>1</b>;
    if (k === "devices") return state.devices.filter((d) => d.state === "new").length || "";
    return "";
  };

  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = state.sidebar.collapsed ? SIDEBAR.collapsed : state.sidebar.width;
    let next = state.sidebar;
    setDrag(next);
    document.body.classList.add("resizing");

    const move = (ev: globalThis.PointerEvent) => {
      next = resolveDrag(startW + ev.clientX - startX, state.sidebar.width);
      setDrag(next);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      document.body.classList.remove("resizing");
      setDrag(null);
      setSidebar(next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  };

  const resizeWithKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === "ArrowRight" ? SIDEBAR.step : e.key === "ArrowLeft" ? -SIDEBAR.step : 0;
    if (!delta) return;
    e.preventDefault();
    if (collapsed) {
      if (delta > 0) setSidebar({ collapsed: false, width });
    } else if (delta < 0 && width <= SIDEBAR.min) {
      setSidebar({ collapsed: true, width });
    } else {
      setSidebar({ collapsed: false, width: clampWidth(width + delta) });
    }
  };

  return (
    <div
      className={cx("sidewrap", collapsed && "collapsed", drag && "dragging")}
      style={{ width: collapsed ? SIDEBAR.collapsed : width }}
    >
      <nav className="side" id="sidebar-nav" aria-label="Main navigation">
        <div className="brand">
          <img className="logo" src={logo} alt="" />
          <span className="bt">FilePorter <span className="brand-version">0.0.1</span></span>
        </div>
        {NAV.filter((group) => !(group.future && isProductionApp())).map(({ icon: GroupIcon, ...s }) => (
          <Fragment key={s.g}>
            <div className="grp">
              <span className="gh">
                <GroupIcon {...HEADING_ICON} />
                {s.g}
              </span>
              {s.future && <span className="chip future text-[9.5px]">Future</span>}
            </div>
            {s.items.map(([k, Icon, label]) => {
              const c = count(k);
              const on = state.page === k;
              const locked = s.future && !SHOW_FUTURE;
              const tip = [collapsed && label, locked && "Future release"].filter(Boolean).join(" · ");
              return (
                <button
                  key={k}
                  className={cx("nav", on && "on", locked && "fut")}
                  title={tip || undefined}
                  aria-current={on ? "page" : undefined}
                  onClick={() => go(k)}
                >
                  <span className="ic">
                    <Icon {...ICON} />
                  </span>
                  <span className="lbl">{label}</span>
                  {c !== "" && <span className={cx("cnt", k === "transfers" && "alert")}>{c}</span>}
                </button>
              );
            })}
          </Fragment>
        ))}
      </nav>

      <div className="sidefoot">
        <button
          className="nav sidetoggle"
          aria-controls="sidebar-nav"
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setSidebar({ collapsed: !collapsed, width })}
        >
          <span className="ic">{collapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}</span>
          <span className="lbl">{collapsed ? "Expand sidebar" : "Collapse sidebar"}</span>
        </button>
      </div>

      <div
        className="sidegrip"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-controls="sidebar-nav"
        aria-valuemin={SIDEBAR.collapsed}
        aria-valuemax={SIDEBAR.max}
        aria-valuenow={collapsed ? SIDEBAR.collapsed : width}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={startResize}
        onKeyDown={resizeWithKeys}
        onDoubleClick={() => setSidebar({ collapsed: false, width: SIDEBAR.defaultWidth })}
      />
    </div>
  );
}
