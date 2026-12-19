// Desktop data for Clean: suggestions and rebuildable folders of every indexed location, the selection, and the
// "Scan again" run. Module state, so the landing and the review share one load and survive tab switches.
import { useSyncExternalStore } from "react";
import type { AppError } from "@bindings/AppError";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PingResponse } from "@bindings/PingResponse";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { SuggestionItem } from "@bindings/SuggestionItem";
import type { SuggestionKind } from "@bindings/SuggestionKind";
import { api } from "../../backend/api";
import { toAppError } from "../../backend/call";
import { onBackendEvent, track } from "../../backend/events";
import { hasCommand } from "../../backend/features";
import { forgetScan, recordScan } from "../../backend/knownScans";
import { buildCleanData, preselection, type CleanData, type CleanItem, type ScanResult } from "./model";

export interface ScanRun {
  /** Location being scanned and its position in the run. */
  current: string;
  index: number;
  count: number;
  phase: "scanning" | "copies";
  files: number;
  done?: number;
  total?: number;
  operationId?: string;
}

export interface LiveSnapshot {
  key: string;
  status: "idle" | "loading" | "ready" | "error";
  data: CleanData | null;
  error: AppError | null;
  run: ScanRun | null;
  runError: AppError | null;
  /** Locations a finished run couldn't scan, while others succeeded. */
  runFailed: string[];
  selection: ReadonlySet<string>;
}

let snap: LiveSnapshot = { key: "", status: "idle", data: null, error: null, run: null, runError: null, runFailed: [], selection: new Set() };
const listeners = new Set<() => void>();
const set = (patch: Partial<LiveSnapshot>) => { snap = { ...snap, ...patch }; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); startWatching(); return () => { listeners.delete(listener); }; };

export const useLiveClean = () => useSyncExternalStore(subscribe, () => snap);

/** Kinds asked for one by one; at most this many pages of 500 each are listed per kind. */
const KINDS: SuggestionKind[] = ["duplicates", "temporary", "installer", "large", "old"];
const MAX_PAGES = 4;

let generation = 0;
let lastScans: ScanSummary[] = [];
let lastPing: PingResponse | null | undefined;

async function loadKind(scanId: string, kind: SuggestionKind) {
  const items: SuggestionItem[] = [];
  let cursor: string | undefined;
  let count = 0, bytes = 0, checked = true;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await api.suggestionsList({ scanId, kinds: [kind], limit: 500, ...(cursor ? { cursor } : {}) });
    if (page === 0) {
      const total = result.totals.find((entry) => entry.kind === kind);
      count = total?.count ?? result.items.length;
      bytes = total?.bytes ?? 0;
      checked = result.duplicatesChecked;
    }
    items.push(...result.items.filter((item) => item.kind === kind));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return { items, count, bytes, checked };
}

async function loadScan(scan: ScanSummary, ping: PingResponse | null | undefined): Promise<ScanResult | null> {
  try {
    const kinds = await Promise.all(KINDS.map((kind) => loadKind(scan.scanId, kind)));
    const regenerable = hasCommand(ping, "regenerable_folders_list")
      ? await api.regenerableFoldersList({ scanId: scan.scanId }).then((value) => value.items).catch(() => [])
      : [];
    return {
      scanId: scan.scanId, finishedAt: scan.finishedAt, folderName: scan.folderName, regenerable,
      duplicatesChecked: kinds[0].checked,
      suggestions: Object.fromEntries(KINDS.map((kind, index) => [kind, kinds[index]])),
    };
  } catch (e) {
    const error = toAppError(e);
    // The backend no longer has this scan (pruned, or the folder was removed): drop it instead of failing.
    if (error.code === "E_NOT_FOUND") { forgetScan(scan.scanId); return null; }
    throw error;
  }
}

async function load(scans: ScanSummary[], ping: PingResponse | null | undefined, key: string) {
  const id = ++generation;
  const sameKey = key === snap.key;
  set({ key, status: "loading", error: null, ...(sameKey ? {} : { data: null }) });
  try {
    if (!hasCommand(ping, "suggestions_list")) {
      throw { code: "E_INVALID_INPUT", message: "This version of FilePorter can’t list clean-up suggestions. Update FilePorter to use Clean.", retryable: false } satisfies AppError;
    }
    const results = (await Promise.all(scans.map((scan) => loadScan(scan, ping)))).filter((value): value is ScanResult => !!value);
    if (id !== generation) return;
    const data = buildCleanData(results);
    const keys = new Set(data.categories.flatMap((category) => category.items.map((item) => item.key)));
    // A reload of the same results keeps the user's choices; new results start from the evidence-backed selection.
    const selection = sameKey && snap.data ? new Set([...snap.selection].filter((itemKey) => keys.has(itemKey))) : preselection(data);
    set({ status: "ready", data, selection });
  } catch (e) {
    if (id !== generation) return;
    set({ status: "error", error: toAppError(e) });
  }
}

/** Loads the given scans' results unless they are already loaded (or loading). */
export function ensureLoaded(scans: ScanSummary[], ping: PingResponse | null | undefined) {
  lastScans = scans;
  lastPing = ping;
  const key = scans.map((scan) => scan.scanId).sort().join(",");
  if (key === snap.key && snap.status !== "idle") return;
  if (!key) { generation++; set({ key, status: "ready", data: buildCleanData([]), error: null, selection: new Set() }); return; }
  void load(scans, ping, key);
}

export function reload() {
  if (snap.key) void load(lastScans, lastPing, snap.key);
}

export function setSelection(next: ReadonlySet<string>) { set({ selection: next }); }

/** "Not now": hides one suggestion; the backend remembers it until the file changes. */
export async function dismiss(item: CleanItem) {
  if (!item.suggestionId || !snap.data) return;
  await api.suggestionsDismiss({ suggestionIds: [item.suggestionId] });
  removeItems(new Set([item.key]));
}

export async function restore(item: CleanItem) {
  if (!item.suggestionId) return;
  await api.suggestionsRestore({ suggestionIds: [item.suggestionId] });
  reload();
}

/** Takes items out right away (after a clean-up or Not now); the next reload confirms it. */
export function removeItems(keys: ReadonlySet<string>) {
  if (!snap.data) return;
  const categories = snap.data.categories.map((category) => ({ ...category, items: category.items.filter((item) => !keys.has(item.key)) }))
    .filter((category) => category.items.length || category.more.count);
  const data = { ...snap.data, categories,
    totalBytes: categories.reduce((sum, category) => sum + category.items.reduce((a, item) => a + item.sizeBytes, 0) + category.more.bytes, 0),
    itemCount: categories.reduce((sum, category) => sum + category.items.length + category.more.count, 0) };
  set({ data, selection: new Set([...snap.selection].filter((key) => !keys.has(key))) });
}

let cancelled = false;
const patchRun = (patch: Partial<ScanRun>) => { const current: ScanRun | null = snap.run; if (current) set({ run: { ...current, ...patch } }); };

function follow(operationId: string, onEvent: (event: Parameters<Parameters<typeof track>[1]>[0]) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let stop = () => {};
    stop = track(operationId, (event) => {
      onEvent(event);
      if (event.name === "scan://completed") { queueMicrotask(() => stop()); resolve(); }
      else if (event.name === "op://completed") {
        queueMicrotask(() => stop());
        if (event.payload.status === "completed") resolve();
        else reject(event.payload.error ?? ({ code: event.payload.status === "cancelled" ? "E_CANCELLED" : "E_INTERNAL", message: event.payload.detail || `The scan was ${event.payload.status}.`, retryable: true } satisfies AppError));
      }
    });
  });
}

const runningId = (e: unknown) => {
  const error = toAppError(e);
  const details = error.details;
  return error.code === "E_INVALID_INPUT" && details && typeof details === "object" && !Array.isArray(details) && typeof details.operationId === "string" ? details.operationId : null;
};

/** Scans each location with the existing scan job, then checks it for identical copies. */
export async function startScan(folders: GrantedFolder[], ping: PingResponse | null | undefined) {
  if (snap.run || !folders.length) return;
  cancelled = false;
  set({ runError: null, runFailed: [] });
  const failed: { name: string; error: AppError }[] = [];
  for (const [index, folder] of folders.entries()) {
    if (cancelled) break;
    const base = { current: folder.displayName, index: index + 1, count: folders.length };
    set({ run: { ...base, phase: "scanning", files: 0 } });
    try {
      let summary: ScanSummary | null = null;
      const onEvent = (event: Parameters<Parameters<typeof track>[1]>[0]) => {
        if (event.name === "scan://progress") patchRun({ files: event.payload.filesScanned });
        if (event.name === "scan://completed") summary = event.payload.summary;
      };
      let operationId: string;
      try { operationId = (await api.filesScan({ folderId: folder.id, includeHidden: false })).operationId; }
      catch (e) { const joined = runningId(e); if (!joined) throw e; operationId = joined; }
      patchRun({ operationId });
      await follow(operationId, onEvent);
      const finished = summary as ScanSummary | null;
      if (finished) recordScan(finished);
      if (finished && !cancelled && hasCommand(ping, "duplicates_find")) {
        patchRun({ phase: "copies", done: undefined, total: undefined, operationId: undefined });
        try {
          let checkId: string;
          try { checkId = (await api.duplicatesFind({ scanId: finished.scanId })).operationId; }
          catch (e) { const joined = runningId(e); if (!joined) throw e; checkId = joined; }
          patchRun({ operationId: checkId });
          await follow(checkId, (event) => {
            if (event.name === "op://progress") patchRun({ done: event.payload.completed, total: event.payload.total });
          });
        } catch { /* The scan itself finished; copies can be checked again later. */ }
      }
    } catch (e) {
      if (!cancelled) failed.push({ name: folder.displayName, error: toAppError(e) });
    }
  }
  const all = failed.length === folders.length;
  set({ run: null, runError: all && failed[0] ? failed[0].error : null, runFailed: all ? [] : failed.map((entry) => entry.name) });
  // Same scan IDs (e.g. a cancelled first scan) don't change the key, so refresh explicitly.
  reload();
}

export async function cancelScan() {
  cancelled = true;
  const operationId = snap.run?.operationId;
  if (operationId) await api.operationCancel({ operationId }).catch(() => api.filesCancel({ operationId }).catch(() => {}));
}

export const clearRunError = () => set({ runError: null, runFailed: [] });

/** Anything that changes files (clean-ups, undo, duplicate checks elsewhere) refreshes the results. */
let watching = false;
let timer = 0;
function startWatching() {
  if (watching) return;
  watching = true;
  onBackendEvent((event) => {
    if (event.name !== "op://completed" || snap.run || !snap.key) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(reload, 400);
  });
}
