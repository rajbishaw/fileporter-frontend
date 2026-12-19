import { UpdateBanner } from "./components/UpdateBanner";
import { isProductionApp } from "./backend/build";
import { useEffect, useRef } from "react";
import { bootstrapBackend } from "./backend/bootstrap";
import { isDesktop } from "./backend/call";
import { isOrganizePage, LIVE_DESKTOP_PAGES } from "./lib/navigation";
import { ScopeGate } from "./components/ScopeGate";
import { startKnownScans } from "./backend/knownScans";
import { ModalHost } from "./components/ModalHost";
import { PageHeader, SpecPanel } from "./components/PageChrome";
import { Toasts } from "./components/Toasts";
import { TopBar } from "./components/TopBar";
import { TopNav } from "./components/TopNav";
import { UnsavedSettingsDialog } from "./components/UnsavedSettingsDialog";
import { SharingOverlays } from "./components/SharingOverlays";
import { FutureChip } from "./components/ui";
import { WindowChrome } from "./components/WindowChrome";
import { SAMPLE_DUPLICATES, SAMPLE_RULES, SHOW_FUTURE } from "./config";
import { applyTheme } from "./data/themes";
import { requestRemoveSelected } from "./lib/removeShortcut";
import { saveViewMode } from "./lib/viewMode";
import { PAGES } from "./pages";
import { LiveOverview } from "./pages/LiveOverview";
import { LiveCleanReview } from "./pages/LiveCleanReview";
import { LiveApps } from "./pages/Apps";
import { LiveHistory } from "./pages/LiveHistory";
import { LiveCategories } from "./pages/LiveCategories";
import { LiveScan } from "./pages/LiveScan";
import { LiveSettings } from "./pages/LiveSettings";
import { LiveDevices } from "./pages/LiveDevices";
import { TransfersWorkspace } from "./pages/TransfersWorkspace";
import { LiveDuplicates } from "./pages/LiveDuplicates";
import { LiveRules } from "./pages/LiveRules";
import { LiveStorage } from "./pages/LiveStorage";
import { AppProvider, useApp } from "./state/AppContext";
import { SharingProvider } from "./state/SharingContext";

function PageContent() {
  const { state, go } = useApp();
  // Clean up is a single page now; old jumps to its removed tabs land on Scan's matching view.
  useEffect(() => {
    if (!isDesktop()) return;
    if (state.page === "duplicates") go("scan", { focus: "duplicates" });
    else if (state.page === "categories") go("scan", { focus: "organise" });
  }, [state.page, go]);
  const settingsOpened = useRef(false);
  const visited = useRef(new Set<string>());
  if (state.page === "settings") settingsOpened.current = true;
  const organize = isDesktop() && isOrganizePage(state.page);
  const cleanupScope = state.scopes.cleanup;
  if (organize) visited.current.add(state.page);
  return (
    <>
      {state.page !== "settings" && !organize && <ActivePageContent />}
      {/* Clean up: one shared scope for Scan, Plan and Duplicates. Tabs stay mounted once opened, so each keeps its own
          filters, selection and progress; a new scope remounts them so no result from the previous scope can show. */}
      {isDesktop() && (organize || cleanupScope) && <div className="org-ws" hidden={!organize}>
        <ScopeGate workspace="cleanup">
          <div key={cleanupScope ? `${cleanupScope.kind}:${cleanupScope.folderId ?? ""}` : "none"}>
            {visited.current.has("scan") && <div className="org-pane" hidden={state.page !== "scan"}><LiveScan /></div>}
            <div className="org-pane" hidden={state.page !== "categories"}><LiveCategories /></div>
            {visited.current.has("duplicates") && <div className="org-pane" hidden={state.page !== "duplicates"}><LiveDuplicates /></div>}
          </div>
        </ScopeGate>
      </div>}
      {settingsOpened.current && (
        <div className="page-transition" hidden={state.page !== "settings"}>
          {isDesktop() ? <LiveSettings /> : <SettingsBody />}
        </div>
      )}
    </>
  );
}

function SettingsBody() {
  const Body = PAGES.settings.Body;
  return <Body />;
}

function ActivePageContent() {
  const { state, go } = useApp();
  const page = PAGES[state.page];
  const Body = page.Body;

  if (isDesktop()) {
    const LiveBody = state.page === "overview" ? LiveOverview : state.page === "review" ? LiveCleanReview : state.page === "apps" ? LiveApps : state.page === "scan" ? LiveScan : state.page === "duplicates" ? LiveDuplicates : state.page === "rules" ? LiveRules : state.page === "storage" ? LiveStorage : state.page === "history" ? LiveHistory : state.page === "devices" ? LiveDevices : state.page === "send" || state.page === "transfers" ? TransfersWorkspace : null;
    return (
      <div key={state.page} className="page-transition">
        {page.future && !LIVE_DESKTOP_PAGES.has(state.page)
          ? <div className="empty future-empty"><b>{page.title} is coming in a future release</b><p>It isn’t available in this version yet.</p></div>
          : LiveBody ? <LiveBody /> : <div className="empty">This feature is not connected yet. No sample data is shown.</div>}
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
  const { state, update, modal, closeModal, live, requestShortcut } = useApp();
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    let active = true;
    bootstrapBackend().then(
      ({ ping, capabilities, settings }) => {
        if (!active) return;
        startKnownScans();
        update((s) => {
          s.backend = { ping, capabilities };
          s.pathMode = settings.pathDisplayMode;
          if (!s.platformManuallySelected) {
            if (ping.os === "macos") s.plat = "mac";
            else if (ping.os === "windows") s.plat = "win";
          }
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
  useEffect(() => saveViewMode(state.mode), [state.mode]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || state.navTick === 0) return;
    el.scrollTop = 0;
    el.focus({ preventScroll: true });
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }, [state.navTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modal) closeModal();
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
      } else if ((key === "backspace" || key === "delete") && !modal && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        requestRemoveSelected();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modal, closeModal, requestShortcut]);

  const production = isProductionApp();
  // The Mode/Platform switches are prototype tools: the desktop app always runs in normal mode.
  const mode = production || isDesktop() ? "normal" : state.mode;
  return (
    <div className={`app-shell ${mode}-mode`}>
      {!production && !isDesktop() && <TopBar />}
      <div className="stage">
        <div className="window">
          <div
            className="chrome-slot"
            aria-hidden={mode !== "development"}
            inert={mode !== "development"}
          >
            {mode === "development" && <WindowChrome />}
          </div>
          <TopNav />
          <div className="body">
            <main>
              {isDesktop() && <UpdateBanner />}
              <div className={`content${state.page === "categories" ? " categories-content" : ""}`} id="content" tabIndex={-1} ref={contentRef}>
                <PageHeader />
                <PageContent />
              </div>
            </main>
            {!isDesktop() && state.mode === "development" && <SpecPanel />}
          </div>
          <ModalHost />
          <UnsavedSettingsDialog />
          {isDesktop() && <SharingOverlays />}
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
  return (
    <AppProvider>
      <SharingProvider><Shell /></SharingProvider>
    </AppProvider>
  );
}
