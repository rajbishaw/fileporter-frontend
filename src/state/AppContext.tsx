import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { produce, type Draft } from "immer";
import type { Capabilities } from "@bindings/Capabilities";
import type { PingResponse } from "@bindings/PingResponse";
import type { AppError } from "@bindings/AppError";
import type { ScanProgress } from "@bindings/ScanProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { FileKind } from "@bindings/FileKind";
import { loadTheme, type ThemeId } from "../data/themes";
import { formatPath } from "../lib/format";
import { loadSidebar, type SidebarPrefs } from "../lib/sidebarPrefs";
import type { PageKey, PathMode, Platform } from "../types";

export type SortKey = "name" | "t" | "size" | "mod";
export type AppShortcut = "pickFolder" | "searchFiles" | "undoLatest";

export interface SettingsGuard {
  dirty: boolean;
  busy: boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

type NavigationIntent = { page: PageKey; shortcut?: AppShortcut };

export interface AppState {
  backend: { ping: PingResponse; capabilities: Capabilities } | null;
  backendError: string | null;
  shortcutRequest: { id: number; action: AppShortcut } | null;
  liveScan: {
    summary: ScanSummary | null;
    operationId: string | null;
    progress: ScanProgress | null;
    status: "idle" | "scanning" | "completed" | "cancelled" | "failed";
    error: AppError | null;
    skipped: number;
  };
  plat: Platform;
  page: PageKey;
  /** Bumped on every navigation so the content pane can reset scroll and focus. */
  navTick: number;
  pathMode: PathMode;
  theme: ThemeId;
  sidebar: SidebarPrefs;
  liveCategory: FileKind | null;
}

const initialState: AppState = {
  backend: null,
  backendError: null,
  shortcutRequest: null,
  liveScan: { summary: null, operationId: null, progress: null, status: "idle", error: null, skipped: 0 },
  plat: "mac",
  page: "overview",
  navTick: 0,
  pathMode: "friendly",
  theme: loadTheme(),
  sidebar: loadSidebar(),
  liveCategory: null,
};

export interface ToastItem {
  id: number;
  msg: string;
  action?: string;
  fn?: () => void;
}

interface AppContextValue {
  state: AppState;
  update: (recipe: (draft: Draft<AppState>) => void) => void;
  go: (page: PageKey) => void;
  pathOf: (dir: string[], name: string) => string;
  toasts: ToastItem[];
  toast: (msg: string, action?: string, fn?: () => void, ms?: number) => void;
  dismissToast: (id: number) => void;
  live: string;
  announce: (text: string) => void;
  requestShortcut: (action: AppShortcut) => void;
  consumeShortcut: (id: number) => void;
  setSettingsGuard: (guard: SettingsGuard | null) => void;
  pendingNavigation: boolean;
  leaveBusy: boolean;
  settingsBusy: boolean;
  leaveError: string;
  resolveSettingsNavigation: (choice: "save" | "discard" | "cancel") => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState);
  const shortcutId = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const settingsGuard = useRef<SettingsGuard | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const settingsBusyRef = useRef(false);
  const [pendingNavigation, setPendingNavigation] = useState<NavigationIntent | null>(null);
  const pendingNavigationRef = useRef<NavigationIntent | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const leaveBusyRef = useRef(false);
  const [leaveError, setLeaveError] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [live, setLive] = useState("");
  const toastId = useRef(0);

  const update = useCallback((recipe: (draft: Draft<AppState>) => void) => {
    setState((prev) => produce(prev, recipe));
  }, []);

  const commitNavigation = useCallback((intent: NavigationIntent) => {
    const shortcut = intent.shortcut;
    const id = shortcut ? ++shortcutId.current : undefined;
    update((s) => {
      s.page = intent.page;
      s.navTick++;
      if (shortcut && id !== undefined) s.shortcutRequest = { id, action: shortcut };
    });
  }, [update]);

  const requestNavigation = useCallback((intent: NavigationIntent) => {
    if (leaveBusyRef.current || pendingNavigationRef.current) return;
    if (stateRef.current.page === "settings" && intent.page !== "settings" && settingsGuard.current?.dirty) {
      setLeaveError("");
      pendingNavigationRef.current = intent;
      setPendingNavigation(intent);
    } else {
      commitNavigation(intent);
    }
  }, [commitNavigation]);

  const go = useCallback((page: PageKey) => requestNavigation({ page }), [requestNavigation]);
  const requestShortcut = useCallback((action: AppShortcut) => {
    requestNavigation({ page: action === "undoLatest" ? "history" : "scan", shortcut: action });
  }, [requestNavigation]);

  const setSettingsGuard = useCallback((guard: SettingsGuard | null) => {
    settingsGuard.current = guard;
    const busy = guard?.busy ?? false;
    if (busy !== settingsBusyRef.current) {
      settingsBusyRef.current = busy;
      setSettingsBusy(busy);
    }
  }, []);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!settingsGuard.current?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback(
    (msg: string, action?: string, fn?: () => void, ms = 5000) => {
      const id = ++toastId.current;
      setToasts((t) => [...t, { id, msg, action, fn }]);
      setLive(msg);
      setTimeout(() => dismissToast(id), ms);
    },
    [dismissToast],
  );

  const resolveSettingsNavigation = useCallback(async (choice: "save" | "discard" | "cancel") => {
    if (!pendingNavigation || leaveBusyRef.current) return;
    if (choice === "cancel") {
      pendingNavigationRef.current = null;
      setPendingNavigation(null);
      setLeaveError("");
      return;
    }
    const guard = settingsGuard.current;
    if (guard?.busy) return;
    if (choice === "discard") {
      guard?.discard();
    } else if (guard?.dirty) {
      leaveBusyRef.current = true;
      setLeaveBusy(true);
      setLeaveError("");
      try {
        if (!await guard.save()) {
          setLeaveError("Could not save your changes. Cancel to review the error in Settings and try again.");
          return;
        }
      } catch (error) {
        console.error("Could not save settings before navigating.", error);
        setLeaveError("Could not save your changes. Cancel to review Settings and try again.");
        return;
      } finally {
        leaveBusyRef.current = false;
        setLeaveBusy(false);
      }
    }
    pendingNavigationRef.current = null;
    setPendingNavigation(null);
    commitNavigation(pendingNavigation);
    if (choice === "save") toast("Settings saved.");
  }, [pendingNavigation, commitNavigation, toast]);

  const consumeShortcut = useCallback((id: number) => {
    update((s) => {
      if (s.shortcutRequest?.id === id) s.shortcutRequest = null;
    });
  }, [update]);

  const pathOf = useCallback(
    (dir: string[], name: string) => formatPath(state.plat, state.pathMode, dir, name),
    [state.plat, state.pathMode],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      update,
      go,
      pathOf,
      toasts,
      toast,
      dismissToast,
      live,
      announce: setLive,
      requestShortcut,
      consumeShortcut,
      setSettingsGuard,
      pendingNavigation: pendingNavigation !== null,
      leaveBusy,
      settingsBusy,
      leaveError,
      resolveSettingsNavigation,
    }),
    [state, update, go, pathOf, toasts, toast, dismissToast, live, requestShortcut, consumeShortcut, setSettingsGuard, pendingNavigation, leaveBusy, settingsBusy, leaveError, resolveSettingsNavigation],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
