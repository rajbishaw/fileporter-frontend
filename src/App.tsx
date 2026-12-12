import { useEffect, useRef } from "react";
import { bootstrapBackend } from "./backend/bootstrap";
import { isDesktop } from "./backend/call";
import { ModalHost } from "./components/ModalHost";
import { PageHeader, SpecPanel } from "./components/PageChrome";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/Toasts";
import { TopBar } from "./components/TopBar";
import { SharingOverlays } from "./components/SharingOverlays";
import { FutureChip } from "./components/ui";
import { WindowChrome } from "./components/WindowChrome";
import { SAMPLE_DUPLICATES, SAMPLE_RULES, SHOW_FUTURE } from "./config";
import { applyTheme } from "./data/themes";
import { saveSidebar } from "./lib/sidebarPrefs";
import { PAGES } from "./pages";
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
import { useActions } from "./state/useActions";

function PageContent() {
  const { state, go } = useApp();
  const page = PAGES[state.page];
  const Body = page.Body;

  if (isDesktop()) {
    const LiveBody = state.page === "overview" ? LiveOverview : state.page === "scan" ? LiveScan : state.page === "categories" ? LiveCategories : state.page === "duplicates" ? LiveDuplicates : state.page === "rules" ? LiveRules : state.page === "history" ? LiveHistory : state.page === "devices" ? LiveDevices : state.page === "send" ? LiveSend : state.page === "transfers" ? LiveTransfers : state.page === "settings" ? LiveSettings : null;
    return (
      <div key={state.page} className="page-transition">
        {LiveBody ? <LiveBody /> : <div className="empty">This feature is not connected yet. No sample data is shown.</div>}
      </div>
    );
  }

  if ((state.page === "duplicates" && !SAMPLE_DUPLICATES) || (state.page === "rules" && !SAMPLE_RULES)) {
    return <div className="empty">This feature is not available yet.</div>;
  }

  if (!page.future || SHOW_FUTURE) {
    return (
      <div key={state.page} className="page-transition">
        <Body />
      </div>
    );
  }

  return (
    <div key={state.page} className="page-transition">
      <div className="futlock">
        <div className="futbody" aria-hidden="true" inert>
          <Body />
        </div>
        <div className="futov">
          <div className="futcard" role="status">
            <div className="futic">🔒</div>
            <FutureChip />
            <h3>{page.title} is future work</h3>
            <p>
              {page.spec.purpose} It isn’t part of the first release yet. A preview of the planned screen is shown faded
              behind this message.
            </p>
            <button className="btn pri" onClick={() => go("overview")}>
              Back to Overview
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const { state, update, modal, closeModal, live, go } = useApp();
  const { pickFolder } = useActions();
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    let active = true;
    bootstrapBackend().then(
      ({ ping, capabilities, settings }) => {
        if (!active) return;
        update((s) => {
          s.backend = { ping, capabilities };
          s.pathMode = settings.pathDisplayMode;
          if (ping.os === "macos") s.plat = "mac";
          else if (ping.os === "windows") s.plat = "win";
        });
      },
      (error: unknown) => {
        console.error("Backend startup failed.", error);
        if (active) update((s) => { s.backendError = "Backend startup failed. Check the application logs."; });
      },
    );
    return () => { active = false; };
  }, [update]);

  useEffect(() => {
    document.body.classList.toggle("showspec", state.showSpec);
  }, [state.showSpec]);

  useEffect(() => applyTheme(state.theme), [state.theme]);
  useEffect(() => saveSidebar(state.sidebar), [state.sidebar]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || state.navTick === 0) return;
    el.scrollTop = 0;
    el.focus({ preventScroll: true });
  }, [state.navTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modal) closeModal();
      if (!isDesktop() && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        go("scan");
        pickFolder();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <TopBar />
      <div className="stage">
        <div className="window">
          <WindowChrome />
          <div className="body">
            <Sidebar />
            <main>
              <PageHeader />
              <div className="content" id="content" tabIndex={-1} ref={contentRef}>
                <PageContent />
              </div>
            </main>
            {!isDesktop() && <SpecPanel />}
          </div>
          <ModalHost />
          {isDesktop() && <SharingOverlays />}
          <Toasts />
          <div className="sr" aria-live="polite">
            {live}
          </div>
        </div>
      </div>
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <SharingProvider><Shell /></SharingProvider>
    </AppProvider>
  );
}
