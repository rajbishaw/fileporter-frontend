import { useEffect, useRef, type ComponentType } from "react";
import { bootstrapBackend } from "./backend/bootstrap";
import { isDesktop } from "./backend/call";
import { PageHeader } from "./components/PageChrome";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/Toasts";
import { UpdateBanner } from "./components/UpdateBanner";
import { UnsavedSettingsDialog } from "./components/UnsavedSettingsDialog";
import { SharingOverlays } from "./components/SharingOverlays";
import { applyTheme } from "./data/themes";
import { saveSidebar } from "./lib/sidebarPrefs";
import { LiveOverview } from "./pages/LiveOverview";
import { LiveHistory } from "./pages/LiveHistory";
import { LiveCategories } from "./pages/LiveCategories";
import { LiveScan } from "./pages/LiveScan";
import { LiveSettings } from "./pages/LiveSettings";
import { LiveDevices } from "./pages/LiveDevices";
import { LiveSend } from "./pages/LiveSend";
import { LiveTransfers } from "./pages/LiveTransfers";
import { LiveDuplicates } from "./pages/LiveDuplicates";
import { LiveRules } from "./pages/LiveRules";
import { AppProvider, useApp } from "./state/AppContext";
import { SharingProvider } from "./state/SharingContext";
import type { PageKey } from "./types";

function PageContent() {
  const { state } = useApp();
  const settingsOpened = useRef(false);
  if (state.page === "settings") settingsOpened.current = true;
  const Body = LIVE[state.page];
  return (
    <>
      {state.page !== "settings" && state.page !== "categories" && Body && (
        <div key={state.page} className="page-transition"><Body /></div>
      )}
      {/* Categories and Settings stay mounted so their state survives navigation. */}
      <div hidden={state.page !== "categories"}><LiveCategories /></div>
      {settingsOpened.current && (
        <div className="page-transition" hidden={state.page !== "settings"}>
          <LiveSettings />
        </div>
      )}
    </>
  );
}

const LIVE: Partial<Record<PageKey, ComponentType>> = {
  overview: LiveOverview,
  scan: LiveScan,
  duplicates: LiveDuplicates,
  rules: LiveRules,
  history: LiveHistory,
  devices: LiveDevices,
  send: LiveSend,
  transfers: LiveTransfers,
};

function Shell() {
  const { state, update, live, requestShortcut } = useApp();
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    bootstrapBackend().then(
      ({ ping, capabilities, settings }) => {
        if (!active) return;
        update((s) => {
          s.backend = { ping, capabilities };
          s.pathMode = settings.pathDisplayMode;
          s.plat = ping.os === "windows" ? "win" : "mac";
        });
      },
      (error: unknown) => {
        console.error("Backend startup failed.", error);
        if (active) update((s) => { s.backendError = "FilePorter couldn't finish starting. Quit and open it again."; });
      },
    );
    return () => { active = false; };
  }, [update]);

  useEffect(() => applyTheme(state.theme), [state.theme]);
  useEffect(() => saveSidebar(state.sidebar), [state.sidebar]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || state.navTick === 0) return;
    el.scrollTop = 0;
    // A shortcut (such as Ctrl/⌘+F) may already have focused a control on the
    // new screen; keep that focus instead of moving it to the content area.
    const active = document.activeElement;
    if (active && active !== el && el.contains(active)) return;
    el.focus({ preventScroll: true });
  }, [state.navTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      const key = e.key.toLowerCase();
      const target = e.target instanceof HTMLElement ? e.target : null;
      const isSearch = target?.matches('input[type="search"]') ?? false;
      if (key === "f" && isSearch) {
        e.preventDefault();
        target?.focus();
        return;
      }
      if (target?.isContentEditable || target?.matches("input, textarea, select")) return;
      if (key === "o") {
        e.preventDefault();
        requestShortcut("pickFolder");
      } else if (key === "f") {
        e.preventDefault();
        requestShortcut("searchFiles");
      } else if (key === "z") {
        e.preventDefault();
        requestShortcut("undoLatest");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requestShortcut]);

  return (
    <div className="app-shell normal-mode">
      <div className="stage">
        <div className="window">
          <div className="body">
            <Sidebar />
            <main>
              <UpdateBanner />
              <PageHeader />
              <div className={`content${state.page === "categories" ? " categories-content" : ""}`} id="content" tabIndex={-1} ref={contentRef}>
                <PageContent />
              </div>
            </main>
          </div>
          <UnsavedSettingsDialog />
          <SharingOverlays />
          <Toasts />
          <div className="sr" aria-live="polite">
            {live}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  // FilePorter's interface only runs inside the desktop app.
  if (!isDesktop()) {
    return <div className="empty" role="alert">FilePorter runs as a desktop app. Open the FilePorter application to use it.</div>;
  }
  return (
    <AppProvider>
      <SharingProvider><Shell /></SharingProvider>
    </AppProvider>
  );
}
