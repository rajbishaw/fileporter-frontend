import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Draft } from "immer";
import type { AppError } from "@bindings/AppError";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { knownScan, recordScan } from "../backend/knownScans";
import { useApp, type AppState } from "./AppContext";
import type { ScopeWorkspace, WorkspaceScope } from "./scopeTypes";

export type { ScopeWorkspace, WorkspaceScope } from "./scopeTypes";

/* Authorised folders, shared by every scope selector. */
let granted: GrantedFolder[] | null = null;
let grantedError: AppError | null = null;
const grantedListeners = new Set<() => void>();
const emitGranted = () => grantedListeners.forEach((listener) => listener());
export async function reloadGrantedFolders() {
  try { granted = await api.foldersList(); grantedError = null; } catch (e) { grantedError = toAppError(e); }
  emitGranted();
}
const subscribeGranted = (listener: () => void) => { grantedListeners.add(listener); return () => grantedListeners.delete(listener); };
export function useGrantedFolders() {
  const folders = useSyncExternalStore(subscribeGranted, () => granted);
  const error = useSyncExternalStore(subscribeGranted, () => grantedError);
  useEffect(() => { void reloadGrantedFolders(); }, []);
  return { folders, error, reload: reloadGrantedFolders };
}

/** Points a workspace at a scope. Results from the previous scope are dropped at once, so they can't flash. */
function point(draft: Draft<AppState>, workspace: ScopeWorkspace, scope: WorkspaceScope | null) {
  draft.scopes[workspace] = scope;
  const live = draft.liveScan;
  const folderId = scope?.folderId ?? null;
  // A scan already running for this folder keeps reporting; one for another folder finishes in the background
  // (its result is still recorded in knownScans).
  if (live.status === "scanning" && live.target === folderId) return;
  const summary = knownScan(folderId);
  draft.liveScan = { summary, operationId: null, progress: null, status: summary ? "completed" : "idle", error: null, skipped: 0, target: null };
}

/** The newest indexed authorised location, used first when the user picks "All accessible files & folders". */
export function newestIndexed(folders: GrantedFolder[]): string | null {
  return folders.filter((folder) => folder.available && knownScan(folder.id))
    .sort((a, b) => Date.parse(knownScan(b.id)!.finishedAt) - Date.parse(knownScan(a.id)!.finishedAt))[0]?.id ?? null;
}

/** Shared scope model for a workspace: the current scope plus every way to change it. */
export function useScope(workspace: ScopeWorkspace = "cleanup") {
  const { state, update, announce } = useApp();
  const scope = state.scopes[workspace];

  const set = useCallback((next: WorkspaceScope | null) => update((s) => point(s, workspace, next)), [update, workspace]);

  const follow = useCallback((operationId: string, folderId: string) => {
    update((s) => {
      if (s.liveScan.target === folderId && s.liveScan.status === "scanning") s.liveScan.operationId = operationId;
    });
    let stop = () => {};
    stop = track(operationId, (event) => {
      if (event.name === "scan://progress") {
        update((s) => { if (s.liveScan.operationId === operationId) s.liveScan.progress = event.payload; });
      } else if (event.name === "scan://completed") {
        recordScan(event.payload.summary);
        update((s) => {
          if (s.liveScan.operationId !== operationId) return;
          s.liveScan.summary = event.payload.summary;
          s.liveScan.status = "completed";
          s.liveScan.operationId = null;
          s.liveScan.target = null;
          s.liveScan.skipped = event.payload.skippedEntries;
        });
        announce(`Scan complete. ${event.payload.summary.filesScanned} files.`);
        queueMicrotask(() => stop());
      } else if (event.name === "op://completed" && event.payload.status !== "completed") {
        update((s) => {
          if (s.liveScan.operationId !== operationId) return;
          s.liveScan.status = event.payload.status === "cancelled" ? "cancelled" : "failed";
          s.liveScan.error = event.payload.error ?? null;
          s.liveScan.operationId = null;
          s.liveScan.target = null;
        });
        announce(`Scan ${event.payload.status}.`);
        queueMicrotask(() => stop());
      }
    });
  }, [update, announce]);

  /** Scans (or rescans) a folder of the current scope with the existing scan job. Resolves with an error, if any. */
  const scan = useCallback(async (folderId: string, includeHidden = false): Promise<AppError | null> => {
    update((s) => {
      s.liveScan.status = "scanning";
      s.liveScan.target = folderId;
      s.liveScan.operationId = null;
      s.liveScan.progress = null;
      s.liveScan.error = null;
    });
    try {
      const { operationId } = await api.filesScan({ folderId, includeHidden });
      follow(operationId, folderId);
      return null;
    } catch (e) {
      const failure = toAppError(e);
      const details = failure.details;
      // A scan of this folder is already running: join it.
      if (failure.code === "E_INVALID_INPUT" && details && typeof details === "object" && !Array.isArray(details) && typeof details.operationId === "string") {
        follow(details.operationId, folderId);
        return null;
      }
      update((s) => {
        if (s.liveScan.target !== folderId) return;
        s.liveScan.status = s.liveScan.summary ? "completed" : "idle";
        s.liveScan.target = null;
      });
      return failure;
    }
  }, [update, follow]);

  const cancel = useCallback(async () => {
    const operationId = state.liveScan.operationId;
    if (operationId) await api.filesCancel({ operationId });
  }, [state.liveScan.operationId]);

  /** Focus on one authorised folder; scans it only when FilePorter has no scan of it yet. */
  const useFolder = useCallback(async (folderId: string) => {
    set({ kind: "folder", folderId });
    return knownScan(folderId) ? null : scan(folderId);
  }, [set, scan]);

  /** Native folder picker (the existing grant flow), then focus on the chosen folder. */
  const pickFolder = useCallback(async (): Promise<{ folder: GrantedFolder | null; error: AppError | null }> => {
    try {
      const { folder } = await api.foldersGrant({ title: "Choose a folder to work with" });
      if (!folder) return { folder: null, error: null };
      await reloadGrantedFolders();
      return { folder, error: await useFolder(folder.id) };
    } catch (e) {
      return { folder: null, error: toAppError(e) };
    }
  }, [useFolder]);

  const chooseAll = useCallback((folders: GrantedFolder[]) => set({ kind: "all", folderId: newestIndexed(folders) }), [set]);
  const showLocation = useCallback((folderId: string) => set({ kind: "all", folderId }), [set]);
  /** Opens a workspace on an existing scan, e.g. from Overview's "From your last scan of …" cards. */
  const focusScan = useCallback((summary: ScanSummary) => {
    recordScan(summary);
    update((s) => {
      if (s.scopes[workspace]?.folderId === summary.folderId && s.liveScan.summary?.scanId === summary.scanId) return;
      point(s, workspace, { kind: "folder", folderId: summary.folderId });
    });
  }, [update, workspace]);

  return { scope, set, reset: () => set(null), chooseAll, showLocation, useFolder, pickFolder, scan, cancel, focusScan };
}

export type ScopeApi = ReturnType<typeof useScope>;

/** "Desktop / Projects / Website": a folder path relative to the home folder. */
export function scopeTrail(path: string): string[] {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean);
  const home = /^(Users|home)$/i.test(parts[0] ?? "") ? 2 : /^[a-z]:$/i.test(parts[0] ?? "") && /^users$/i.test(parts[1] ?? "") ? 3 : 0;
  const trail = parts.slice(home);
  return trail.length ? trail : [parts[parts.length - 1] ?? path];
}
