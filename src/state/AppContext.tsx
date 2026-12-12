import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { produce, type Draft } from "immer";
import type { Capabilities } from "@bindings/Capabilities";
import type { PingResponse } from "@bindings/PingResponse";
import type { AppError } from "@bindings/AppError";
import type { ScanProgress } from "@bindings/ScanProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import { isDesktop } from "../backend/call";
import { INITIAL_DEVICES, INITIAL_HISTORY, INITIAL_RULES, INITIAL_TRANSFERS } from "../data/mock";
import { loadTheme, type ThemeId } from "../data/themes";
import { formatPath } from "../lib/format";
import { loadSidebar, type SidebarPrefs } from "../lib/sidebarPrefs";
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

export interface AppState {
  backend: { ping: PingResponse; capabilities: Capabilities } | null;
  backendError: string | null;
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
  expandedHistory: string | null;
  removedDuplicates: FileItem[] | null;
  docQuery: string;
  op: { title: string; n: number; p: number; done: number | null } | null;
}

export const initialSend = (): SendState => ({ step: 1, items: [], device: null, pct: 0 });

const initialState: AppState = {
  backend: null,
  backendError: null,
  liveScan: { summary: null, operationId: null, progress: null, status: "idle", error: null, skipped: 0 },
  plat: "mac",
  page: "overview",
  navTick: 0,
  pathMode: "friendly",
  theme: loadTheme(),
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
  expandedHistory: null,
  removedDuplicates: null,
  docQuery: "revenue",
  op: null,
};

export type ModalSpec =
  | { type: "pickFolder" }
  | { type: "permission"; folder: string }
  | { type: "categoryPreview" }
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
  setPreviewState: (page: PageKey, key: string) => void;
  pathOf: (dir: string[], name: string) => string;
  modal: ModalSpec | null;
  /** Changes every time a dialog is opened, so the dialog remounts with fresh local state. */
  modalKey: number;
  openModal: (spec: ModalSpec) => void;
  closeModal: () => void;
  toasts: ToastItem[];
  toast: (msg: string, action?: string, fn?: () => void, ms?: number) => void;
  dismissToast: (id: number) => void;
  live: string;
  announce: (text: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState);
  const [modalState, setModalState] = useState<{ spec: ModalSpec; key: number } | null>(null);
  const modalKey = useRef(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [live, setLive] = useState("");
  const toastId = useRef(0);

  const update = useCallback((recipe: (draft: Draft<AppState>) => void) => {
    setState((prev) => produce(prev, recipe));
  }, []);

  const go = useCallback(
    (page: PageKey) =>
      update((s) => {
        s.page = page;
        s.navTick++;
      }),
    [update],
  );

  const setPreviewState = useCallback(
    (page: PageKey, key: string) =>
      update((s) => {
        if (key === "live") delete s.states[page];
        else s.states[page] = key;
      }),
    [update],
  );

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
    }),
    [state, update, go, setPreviewState, pathOf, modalState, openModal, closeModal, toasts, toast, dismissToast, live],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
