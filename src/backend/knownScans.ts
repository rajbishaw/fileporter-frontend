import { useSyncExternalStore } from "react";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "./api";
import { onBackendEvent } from "./events";

/**
 * The newest completed scan FilePorter has seen for each authorised folder, so switching scope reuses it instead of
 * rescanning. Only real `scan://completed` summaries (and `scans_latest`) are recorded. The backend has no
 * "latest scan per folder" query yet (handoff B-11), so this lives in the frontend.
 */
const KEY = "fileporter.knownScans.v1";
type Known = Record<string, ScanSummary>;

let known: Known = read();
const listeners = new Set<() => void>();
let started = false;

function read(): Known {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Known : {};
  } catch {
    return {};
  }
}

function write(next: Known) {
  known = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or unavailable: keep in memory */ }
  listeners.forEach((listener) => listener());
}

export function recordScan(summary: ScanSummary) {
  const current = known[summary.folderId];
  if (current && Date.parse(current.finishedAt) > Date.parse(summary.finishedAt)) return;
  write({ ...known, [summary.folderId]: summary });
}

/** Drops a scan the backend no longer has (e.g. pruned or the folder was removed). */
export function forgetScan(scanId: string) {
  const entry = Object.entries(known).find(([, summary]) => summary.scanId === scanId);
  if (!entry) return;
  const next = { ...known };
  delete next[entry[0]];
  write(next);
}

export function forgetFolder(folderId: string) {
  if (!known[folderId]) return;
  const next = { ...known };
  delete next[folderId];
  write(next);
}

export const knownScan = (folderId: string | null | undefined): ScanSummary | null => (folderId && known[folderId]) || null;

/** Starts recording completed scans. Call once the backend is connected. */
export function startKnownScans() {
  if (started) return;
  started = true;
  onBackendEvent((event) => { if (event.name === "scan://completed") recordScan(event.payload.summary); });
  api.scansLatest().then((summary) => { if (summary) recordScan(summary); }).catch(() => {});
}

export function useKnownScans(): Known {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => known);
}
