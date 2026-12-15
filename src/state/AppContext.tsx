import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { produce, type Draft } from "immer";
import type { Capabilities } from "@bindings/Capabilities";
import type { PingResponse } from "@bindings/PingResponse";
import type { AppError } from "@bindings/AppError";
import type { ScanProgress } from "@bindings/ScanProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { FileKind } from "@bindings/FileKind";
import { isDesktop } from "../backend/call";
import { INITIAL_DEVICES, INITIAL_HISTORY, INITIAL_RULES, INITIAL_TRANSFERS } from "../data/mock";
import { loadTheme, type ThemeId } from "../data/themes";
import { formatPath } from "../lib/format";
import { loadPreviewSettings } from "../lib/settingsPrefs";
import { loadSidebar, type SidebarPrefs } from "../lib/sidebarPrefs";
import { loadViewMode, type ViewMode } from "../lib/viewMode";
import type { ScopeWorkspace, WorkspaceScope } from "./scopeTypes";
import { locationSearch, normalizeScanFilter, parseLocation, sameScanFilter, type ScanFilter } from "../lib/navigation";
import type {
  Device,
  FileItem,
  FileType,
  HistoryEntry,
  Incoming,
  PageKey,
  PathMode,
  Platform,
  Rule,
  ScanState,
  SendState,
  Transfer,
} from "../types";

export type SortKey = "name" | "t" | "size" | "mod";
export type AppShortcut = "pickFolder" | "searchFiles" | "undoLatest";

export interface SettingsGuard {
  dirty: boolean;
  busy: boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

type NavigationIntent = { page: PageKey; shortcut?: AppShortcut; filter?: ScanFilter | null; fromHistory?: boolean };

export interface AppState {
  backend: { ping: PingResponse; capabilities: Capabilities } | null;
  backendError: string | null;
  shortcutRequest: { id: number; action: AppShortcut } | null;
  /** Asks the Suggestions panel to open on a specific view (e.g. Storage savings from Overview). */
  suggestionsRequest: { id: number; view: "savings" } | null;
  /** What each file workspace works with; null until the user picks (see src/state/scope.ts). */
  scopes: Record<ScopeWorkspace, WorkspaceScope | null>;
  /** The scan behind the Clean up workspace's current scope (always a scan of `scopes.cleanup.folderId`). */
  liveScan: {
    summary: ScanSummary | null;
    operationId: string | null;
    progress: ScanProgress | null;
    status: "idle" | "scanning" | "completed" | "cancelled" | "failed";
    error: AppError | null;
    skipped: number;
    /** Folder the running scan belongs to. */
    target: string | null;
  };
  plat: Platform;
  platformManuallySelected: boolean;
  page: PageKey;
  /** Bumped on every navigation so the content pane can reset scroll and focus. */
  navTick: number;
  /** Context Scan & Organize was opened with (e.g. Large files from Overview); null is All files. */
  scanFilter: ScanFilter | null;
  pathMode: PathMode;
  theme: ThemeId;
  mode: ViewMode;
  sidebar: SidebarPrefs;
  showSpec: boolean;
  scan: { state: ScanState; folder: string | null; pct: number };
  files: FileItem[];
  filter: FileType | "all";
  q: string;
  sort: { k: SortKey; d: 1 | -1 };
  /** Per-page state forced from the "Preview state" switcher. */
  states: Partial<Record<PageKey, string>>;
  dupSel: Record<number, boolean>;
  history: HistoryEntry[];
  rules: Rule[];
  devices: Device[];
  selDevice: string | null;
  send: SendState;
  transfers: Transfer[];
  incoming: Incoming | null;
  selCat: FileType | null;
  liveCategory: FileKind | null;
  expandedHistory: string | null;
  removedDuplicates: FileItem[] | null;
  docQuery: string;
  op: { title: string; n: number; p: number; done: number | null } | null;
}

export const initialSend = (): SendState => ({ step: 1, items: [], device: null, pct: 0 });

function initialPathMode(): PathMode {
  if (isDesktop()) return "friendly";
  try {
    return loadPreviewSettings().pathMode;
  } catch (error) {
    console.error("Could not load preview settings.", error);
    return "friendly";
  }
}

const startLocation = typeof window === "undefined" ? null : parseLocation(window.location.search);

const initialState: AppState = {
  backend: null,
  backendError: null,
  shortcutRequest: null,
  suggestionsRequest: null,
  scopes: { cleanup: null },
  liveScan: { summary: null, operationId: null, progress: null, status: "idle", error: null, skipped: 0, target: null },
  plat: "mac",
  platformManuallySelected: false,
  page: startLocation?.page ?? "overview",
  navTick: 0,
  scanFilter: startLocation?.filter ?? null,
  pathMode: initialPathMode(),
  theme: loadTheme(),
  mode: loadViewMode(),
  sidebar: loadSidebar(),
  showSpec: true,
  scan: { state: "idle", folder: null, pct: 0 },
  files: [],
  filter: "all",
  q: "",
  sort: { k: "name", d: 1 },
  states: {},
  dupSel: {},
  history: isDesktop() ? [] : INITIAL_HISTORY,
  rules: isDesktop() ? [] : INITIAL_RULES,
  devices: isDesktop() ? [] : INITIAL_DEVICES,
  selDevice: null,
  send: initialSend(),
  transfers: isDesktop() ? [] : INITIAL_TRANSFERS,
  incoming: null,
  selCat: null,
  liveCategory: null,
  expandedHistory: null,
  removedDuplicates: null,
  docQuery: "revenue",
  op: null,
};

export type ModalSpec =
  | { type: "pickFolder" }
  | { type: "permission"; folder: string }
  | { type: "operation" }
  | { type: "confirmReplace"; onConfirm: () => void }
  | { type: "undo"; id: string }
  | { type: "keepOneCopy" }
  | { type: "duplicatesConfirm"; mode: "trash" | "folder" }
  | { type: "ruleEdit"; id?: number }
  | { type: "rulePreview"; id: number }
  | { type: "ruleNoMatch"; name: string }
  | { type: "pair"; id: string; code: string }
  | { type: "forget"; id: string }
  | { type: "incomingPair" }
  | { type: "cancelTransfer" }
  | { type: "incomingConflict" };

export interface ToastOptions { tone?: "ok"; detail?: string }

export interface ToastItem extends ToastOptions {
  id: number;
  msg: string;
  ms: number;
  action?: string;
  fn?: () => void;
}

interface AppContextValue {
  state: AppState;
  update: (recipe: (draft: Draft<AppState>) => void) => void;
  go: (page: PageKey, filter?: ScanFilter | null) => void;
  /** Changes the Scan & Organize context in place (e.g. Clear filter) and keeps the URL in step. */
  setScanFilter: (filter: ScanFilter | null) => void;
  setPreviewState: (page: PageKey, key: string) => void;
  pathOf: (dir: string[], name: string) => string;
  modal: ModalSpec | null;
  /** Changes every time a dialog is opened, so the dialog remounts with fresh local state. */
  modalKey: number;
  openModal: (spec: ModalSpec) => void;
  closeModal: () => void;
  toasts: ToastItem[];
  toast: (msg: string, action?: string, fn?: () => void, ms?: number, options?: ToastOptions) => void;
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
  const [modalState, setModalState] = useState<{ spec: ModalSpec; key: number } | null>(null);
  const modalKey = useRef(0);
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
    const filter = intent.page === "scan" ? normalizeScanFilter(intent.filter ?? null) : null;
    if (!intent.fromHistory) {
      const search = locationSearch(intent.page, filter);
      if (window.location.search !== search) window.history.pushState(null, "", search);
    }
    update((s) => {
      s.page = intent.page;
      s.scanFilter = filter;
      s.navTick++;
      if (shortcut && id !== undefined) {
        delete s.states[intent.page];
        s.shortcutRequest = { id, action: shortcut };
      }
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

  const go = useCallback((page: PageKey, filter?: ScanFilter | null) => requestNavigation({ page, filter }), [requestNavigation]);
  const setScanFilter = useCallback((next: ScanFilter | null) => {
    const filter = normalizeScanFilter(next);
    if (stateRef.current.page !== "scan" || sameScanFilter(stateRef.current.scanFilter, filter)) return;
    window.history.replaceState(null, "", locationSearch("scan", filter));
    update((s) => { s.scanFilter = filter; });
  }, [update]);

  useEffect(() => {
    const onPopState = () => {
      const target = parseLocation(window.location.search) ?? { page: "overview" as PageKey, filter: null };
      const current = stateRef.current;
      if (target.page === current.page && sameScanFilter(target.filter, current.scanFilter)) return;
      const blocked = leaveBusyRef.current || pendingNavigationRef.current ||
        (current.page === "settings" && target.page !== "settings" && settingsGuard.current?.dirty);
      if (blocked) {
        // Keep the address on the page still shown; the unsaved-settings prompt decides whether to leave.
        window.history.pushState(null, "", locationSearch(current.page, current.scanFilter));
        requestNavigation({ page: target.page, filter: target.filter });
      } else {
        commitNavigation({ page: target.page, filter: target.filter, fromHistory: true });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [commitNavigation, requestNavigation]);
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
    (msg: string, action?: string, fn?: () => void, ms = 5000, options?: ToastOptions) => {
      const id = ++toastId.current;
      setToasts((t) => [...t, { id, msg, action, fn, ms, ...options }]);
      setLive(options?.detail ? `${msg}. ${options.detail}` : msg);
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

  const setPreviewState = useCallback(
    (page: PageKey, key: string) =>
      update((s) => {
        if (key === "live") delete s.states[page];
        else s.states[page] = key;
      }),
    [update],
  );

  const openModal = useCallback((spec: ModalSpec) => setModalState({ spec, key: ++modalKey.current }), []);
  const closeModal = useCallback(() => setModalState(null), []);

  const pathOf = useCallback(
    (dir: string[], name: string) => formatPath(state.plat, state.pathMode, dir, name),
    [state.plat, state.pathMode],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      update,
      go,
      setScanFilter,
      setPreviewState,
      pathOf,
      modal: modalState?.spec ?? null,
      modalKey: modalState?.key ?? 0,
      openModal,
      closeModal,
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
    [state, update, go, setScanFilter, setPreviewState, pathOf, modalState, openModal, closeModal, toasts, toast, dismissToast, live, requestShortcut, consumeShortcut, setSettingsGuard, pendingNavigation, leaveBusy, settingsBusy, leaveError, resolveSettingsNavigation],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
