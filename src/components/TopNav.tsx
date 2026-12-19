import { useLayoutEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import logo from "../assets/logo.png";
import { isDesktop } from "../backend/call";
import { isOrganizePage, rememberedScanFilter } from "../lib/navigation";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import type { PageKey } from "../types";

type Tab = { label: string; page: PageKey; on: (p: PageKey) => boolean };

/** Top-level sections. Each tab opens `page` and stays highlighted for every page key it owns. */
export const TABS: readonly Tab[] = [
  { label: "Clean", page: "overview", on: (p) => p === "overview" || p === "review" },
  { label: "Apps", page: "apps", on: (p) => p === "apps" },
  { label: "Organize", page: "scan", on: (p) => isOrganizePage(p) || p === "rules" },
  { label: "Transfer", page: "transfers", on: (p) => p === "transfers" || p === "send" || p === "devices" },
  { label: "History", page: "history", on: (p) => p === "history" },
];

export function TopNav() {
  const { state, go } = useApp();
  const { incoming, devices } = useSharing();
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number; ready: boolean } | null>(null);
  const page = state.page;
  const badge = isDesktop()
    ? incoming.length + devices.filter((d) => d.state === "new").length
    : (state.incoming ? 1 : 0) + state.devices.filter((d) => d.state === "new").length;

  // Slide the underline to the active tab; re-measured when the bar resizes.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const el = nav.querySelector<HTMLElement>(".topnav-tab.on");
      setInd((prev) => (el ? { x: el.offsetLeft, w: el.offsetWidth, ready: !!prev } : null));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [page, badge > 0]);

  return (
    <header className="topnav">
      <div className="topnav-brand">
        <img className="logo" src={logo} alt="" />
        <b>FilePorter</b>
      </div>
      <nav className="topnav-tabs" aria-label="Main" ref={navRef}>
        {TABS.map((t) => {
          const on = t.on(page);
          return (
            <button key={t.label} type="button" className={cx("topnav-tab", on && "on")} aria-current={on ? "page" : undefined}
              onClick={() => go(t.page, t.page === "scan" ? rememberedScanFilter() : undefined)}>
              {t.label}
              {t.page === "transfers" && badge > 0 && <span className="topnav-badge" aria-label={`${badge} waiting`}>{badge}</span>}
            </button>
          );
        })}
        {ind && <span className={cx("topnav-ind", ind.ready && "ready")} aria-hidden="true" style={{ transform: `translateX(${ind.x}px) scaleX(${ind.w / 100})` }} />}
      </nav>
      <div className="topnav-end">
        <button type="button" className={cx("topnav-icon", page === "settings" && "on")} aria-label="Settings" title="Settings"
          aria-current={page === "settings" ? "page" : undefined} onClick={() => go("settings")}>
          <SlidersHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
