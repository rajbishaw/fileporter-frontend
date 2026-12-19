// One view of Clean's state for both screens: live backend data in the desktop app, sample data in the browser
// prototype. Pages only read this; they never branch on the data source themselves.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../backend/api";
import { isDesktop, toAppError } from "../../backend/call";
import { hasCommand } from "../../backend/features";
import { useKnownScans } from "../../backend/knownScans";
import { createThumbnailLoader } from "../../lib/categoryFiles";
import { useApp } from "../../state/AppContext";
import { useActions } from "../../state/useActions";
import { useGrantedFolders } from "../../state/scope";
import { homePickerTitle } from "../ComputerAccess";
import { useIndexedBreakdown } from "../StorageBreakdown";
import { useVolumeStorage } from "../VolumeStorage";
import { EMPTY_DATA, plural, size, type CleanData, type CleanItem } from "./model";
import * as live from "./liveStore";
import { hideSample, resetSample, sampleData, sampleSelection, setSampleSelection, showSample, useSampleState } from "./sample";

export interface CleanView {
  phase: "loading" | "never" | "scanning" | "error" | "ready";
  data: CleanData;
  /** Results are shown while a fresh copy loads. */
  refreshing: boolean;
  error: { title: string; message: string; retry: () => void; retryLabel: string; /** A permission problem may be the cause. */ access?: boolean } | null;
  scan: { title: string; detail: string; percent?: number; cancel?: () => void } | null;
  never: { title: string; sub: string; action: string; start: () => void; busy: boolean; note?: string } | null;
  /** Scan again (every indexed location). */
  rescan: (() => void) | null;
  /** Locations the last run couldn't scan, while others worked. */
  runNote: string | null;
  selection: ReadonlySet<string>;
  setSelection: (next: ReadonlySet<string>) => void;
  /** Not now: hide a suggestion until the file changes. */
  dismiss: ((item: CleanItem) => void) | null;
  reveal: ((item: CleanItem) => void) | null;
  thumbnail: ((id: string) => Promise<string | null>) | null;
  /** Items were cleaned up: take them out right away. */
  removed: (keys: ReadonlySet<string>) => void;
  footer: { disk?: string; scannedAt?: string };
  managerLabel: string;
  trashLabel: string;
  sample: boolean;
}

export function useClean(): CleanView {
  return isDesktop() ? useDesktopClean() : useSampleClean();
}

function useDesktopClean(): CleanView {
  const { state, toast } = useApp();
  const ping = state.backend?.ping;
  const caps = state.backend?.capabilities;
  const snap = live.useLiveClean();
  const granted = useGrantedFolders();
  const breakdown = useIndexedBreakdown(granted.folders, 0);
  const known = useKnownScans();
  const volumes = useVolumeStorage(ping);
  const scans = breakdown.locations.map((folder) => known[folder.id]).filter(Boolean);
  const scansKey = scans.map((scan) => scan.scanId).join(",");
  const foldersReady = granted.folders !== null;
  useEffect(() => {
    if (foldersReady && ping) live.ensureLoaded(scans, ping);
    // scans is derived from scansKey.
  }, [scansKey, foldersReady, ping]);

  const [choosing, setChoosing] = useState(false);
  const [chooseNote, setChooseNote] = useState<string>();
  const targets = [...breakdown.locations, ...breakdown.pending];
  const rescan = () => { live.clearRunError(); void live.startScan(targets, ping); };
  const choose = async () => {
    setChoosing(true);
    setChooseNote(undefined);
    try {
      const { folder } = await api.foldersGrant({ title: homePickerTitle() });
      await granted.reload();
      if (folder) void live.startScan([folder], ping);
      else setChooseNote("No folder chosen. Nothing changed.");
    } catch (e) {
      setChooseNote(toAppError(e).message);
    } finally {
      setChoosing(false);
    }
  };
  const thumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [snap.key]);

  const startup = volumes.summary?.volumes.find((volume) => volume.isStartup) ?? volumes.summary?.volumes[0];
  const disk = startup?.totalBytes && (startup.availableBytes ?? startup.freeBytes) !== null
    ? `${startup.displayName} · ${size(startup.availableBytes ?? startup.freeBytes ?? 0)} available of ${size(startup.totalBytes)}` : undefined;

  const base = {
    data: snap.data ?? EMPTY_DATA, refreshing: snap.status === "loading" && !!snap.data,
    error: null, scan: null, never: null, rescan: targets.length ? rescan : null,
    runNote: snap.runFailed.length ? `Couldn’t scan ${snap.runFailed.join(", ")}. The results below don’t include ${snap.runFailed.length === 1 ? "it" : "them"}.` : null,
    selection: snap.selection, setSelection: live.setSelection,
    dismiss: hasCommand(ping, "suggestions_dismiss") ? (item: CleanItem) => {
      live.dismiss(item).then(
        () => toast(`${item.name} won’t be suggested again unless it changes.`, hasCommand(ping, "suggestions_restore") ? "Undo" : undefined, () => { void live.restore(item); }),
        (e: unknown) => toast(`Couldn’t hide ${item.name}. ${toAppError(e).message}`),
      );
    } : null,
    reveal: (item: CleanItem) => {
      if (item.target.type !== "file") return;
      api.filesReveal({ id: item.target.fileId }).catch((e: unknown) => toast(`Couldn’t show ${item.name}. ${toAppError(e).message}`));
    },
    thumbnail, removed: live.removeItems,
    footer: { disk, scannedAt: snap.data?.scannedAt },
    managerLabel: caps?.fileManagerLabel ?? "your file manager", trashLabel: caps?.trashLabel ?? "Trash", sample: false,
  } satisfies Omit<CleanView, "phase">;

  const run = snap.run;
  if (run) {
    const where = run.count > 1 ? ` · location ${run.index} of ${run.count}` : "";
    return { ...base, phase: "scanning", scan: run.phase === "scanning"
      ? { title: "Scanning your computer…", detail: `Looking through ${run.current} · ${plural(run.files, "file")} checked${where}`, cancel: () => { void live.cancelScan(); } }
      : { title: "Checking for identical copies…", detail: `${run.current}${run.total ? ` · ${Math.min(100, Math.round(((run.done ?? 0) / run.total) * 100))}%` : ""}${where}`,
        percent: run.total ? (run.done ?? 0) / run.total : undefined, cancel: () => { void live.cancelScan(); } } };
  }
  if (state.liveScan.status === "scanning") {
    const files = state.liveScan.progress?.filesScanned ?? 0;
    return { ...base, phase: "scanning", scan: { title: "Scanning your computer…", detail: `${plural(files, "file")} checked` } };
  }
  if (snap.runError) return { ...base, phase: "error", error: { title: "We couldn’t finish the scan", message: snap.runError.message, retry: rescan, retryLabel: "Try again", access: true } };
  if (state.backendError) return { ...base, phase: "error", error: { title: "FilePorter couldn’t start", message: state.backendError, retry: () => window.location.reload(), retryLabel: "Restart FilePorter" } };
  if (!ping || !foldersReady) {
    if (granted.error) return { ...base, phase: "error", error: { title: "We couldn’t check which folders FilePorter can use", message: granted.error.message, retry: () => { void granted.reload(); }, retryLabel: "Try again" } };
    return { ...base, phase: "loading" };
  }
  if (!scansKey) {
    const pending = breakdown.pending;
    return { ...base, phase: "never", never: pending.length
      ? { title: "Ready when you are", sub: `FilePorter will look through ${pending.map((folder) => folder.displayName).join(", ")}. Nothing changes until you confirm.`, action: "Scan now", start: rescan, busy: false }
      : { title: "Find space you can free up", sub: "Choose a folder for FilePorter to look through. Your home folder covers Desktop, Documents and Downloads. Nothing changes until you confirm.",
        action: choosing ? "Waiting for your choice…" : "Choose what to scan", start: () => { void choose(); }, busy: choosing, note: chooseNote } };
  }
  if (snap.status === "error" && snap.error) return { ...base, phase: "error", error: { title: "We couldn’t load your results", message: snap.error.message, retry: live.reload, retryLabel: "Try again" } };
  if (!snap.data) return { ...base, phase: "loading" };
  return { ...base, phase: "ready" };
}

/** Browser prototype: sample results, the sample scan from useActions, and the dev "Preview state" switch. */
function useSampleClean(): CleanView {
  const { state, setPreviewState, toast } = useApp();
  const actions = useActions();
  const sample = useSampleState();
  const data = useMemo(() => sampleData(state.plat, sample.hidden), [state.plat, sample.hidden, sample.scannedAt]);
  const scanning = state.scan.state === "scanning";
  const wasScanning = useRef(scanning);
  useEffect(() => {
    if (wasScanning.current && state.scan.state === "results") resetSample();
    wasScanning.current = scanning;
  }, [scanning, state.scan.state]);
  const page = state.page;
  const forced = state.states[page];
  const clearForced = () => setPreviewState(page, "live");
  const rescan = () => { clearForced(); actions.startScan("your home folder"); };
  const trashLabel = state.plat === "mac" ? "Trash" : "Recycle Bin";
  const base = {
    data: forced === "empty" ? EMPTY_DATA : data, refreshing: false, error: null, scan: null, never: null, rescan, runNote: null,
    selection: sampleSelection(data), setSelection: setSampleSelection,
    dismiss: (item: CleanItem) => {
      const keys = new Set([item.key]);
      hideSample(keys);
      toast(`${item.name} won’t be suggested again unless it changes.`, "Undo", () => showSample(keys));
    },
    reveal: (item: CleanItem) => toast(`Sample file: ${item.name} would open in ${state.plat === "mac" ? "Finder" : "File Explorer"}.`),
    thumbnail: null, removed: hideSample,
    footer: { disk: state.plat === "mac" ? "Macintosh HD · 292 GB available of 994 GB" : "Local Disk (C:) · 292 GB available of 994 GB", scannedAt: data.scannedAt },
    managerLabel: state.plat === "mac" ? "Finder" : "File Explorer", trashLabel, sample: true,
  } satisfies Omit<CleanView, "phase">;
  if (scanning || forced === "scanning") {
    const pct = forced === "scanning" ? 0.42 : state.scan.pct / 100;
    return { ...base, phase: "scanning", scan: { title: "Scanning your computer…", detail: `Looking through your home folder · ${Math.round(pct * 100)}%`, percent: pct,
      cancel: forced === "scanning" ? clearForced : actions.cancelScan } };
  }
  if (forced === "error") return { ...base, phase: "error", error: { title: "We couldn’t finish the scan", message: "FilePorter wasn’t allowed to open Documents. Allow access in your computer’s privacy settings, then try again.", retry: rescan, retryLabel: "Try again", access: true } };
  if (forced === "loading") return { ...base, phase: "loading" };
  if (forced === "never") return { ...base, phase: "never", never: { title: "Find space you can free up", sub: "Choose a folder for FilePorter to look through. Your home folder covers Desktop, Documents and Downloads. Nothing changes until you confirm.", action: "Choose what to scan", start: rescan, busy: false } };
  return { ...base, phase: "ready" };
}
