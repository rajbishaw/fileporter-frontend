import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Info, Laptop, ShieldCheck, X } from "lucide-react";
import { audioDir, desktopDir, documentDir, downloadDir, homeDir, pictureDir, videoDir } from "@tauri-apps/api/path";
import type { AppError } from "@bindings/AppError";
import type { FolderSpace } from "@bindings/FolderSpace";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { PingResponse } from "@bindings/PingResponse";
import { api } from "../backend/api";
import { forgetFolder } from "../backend/knownScans";
import { reloadGrantedFolders } from "../state/scope";
import { toAppError } from "../backend/call";
import { onBackendEvent, track } from "../backend/events";
import { hasCommand } from "../backend/features";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { InfoTip, StatusMark, type DupTone } from "./DuplicateParts";

/**
 * Commands the backend team will add for real computer-wide access (plan.md → "Backend Team Requirements — Pending").
 * Until `app_ping.commands` lists them, FilePorter can only authorise one location at a time with the native picker,
 * and the UI never reports full computer access.
 */
export const COMPUTER_ACCESS_COMMANDS = ["computer_access_propose", "computer_access_grant", "computer_access_status", "open_privacy_settings"] as const;

export function computerAccessSupported(ping?: PingResponse | null): boolean {
  return COMPUTER_ACCESS_COMMANDS.every((command) => hasCommand(ping, command));
}

const OS_NAMES: Record<string, string> = { macos: "macOS", windows: "Windows", linux: "Linux" };

type LocationKey = "home" | "desktop" | "documents" | "downloads" | "pictures" | "videos" | "music";
interface StandardLocation { key: LocationKey; label: string; path: string | null }
type Coverage = { state: "granted"; folder: GrantedFolder } | { state: "covered"; folder: GrantedFolder } | { state: "unavailable"; folder: GrantedFolder } | { state: "missing" };

const LOCATION_LOOKUPS: [LocationKey, string, () => Promise<string>][] = [
  ["home", "Home folder", homeDir], ["desktop", "Desktop", desktopDir], ["documents", "Documents", documentDir],
  ["downloads", "Downloads", downloadDir], ["pictures", "Pictures", pictureDir], ["videos", "Videos", videoDir], ["music", "Music", audioDir],
];

const trimSep = (path: string) => path.replace(/[\\/]+$/, "");
// macOS can report the same name decomposed (NFD) or composed (NFC); compare them as equal.
const pathKey = (path: string) => trimSep(path).normalize("NFC").toLowerCase();
const samePath = (a: string, b: string) => pathKey(a) === pathKey(b);
const inside = (child: string, parent: string) => {
  const c = pathKey(child);
  const p = pathKey(parent);
  return c.startsWith(`${p}/`) || c.startsWith(`${p}\\`);
};

/** The OS's own paths for the user's standard folders (read-only; asks for no permission). */
async function standardLocations(): Promise<StandardLocation[]> {
  return Promise.all(LOCATION_LOOKUPS.map(async ([key, label, lookup]) => {
    try {
      const path = await lookup();
      return { key, label, path: typeof path === "string" && path ? trimSep(path) : null };
    } catch {
      return { key, label, path: null };
    }
  }));
}

function coverage(location: StandardLocation, folders: GrantedFolder[]): Coverage {
  if (!location.path) return { state: "missing" };
  const exact = folders.find((folder) => samePath(folder.path, location.path!));
  if (exact) return exact.available ? { state: "granted", folder: exact } : { state: "unavailable", folder: exact };
  const parent = folders.find((folder) => folder.available && inside(location.path!, folder.path));
  return parent ? { state: "covered", folder: parent } : { state: "missing" };
}

/** Which disk a folder lives on, from its path: the startup disk, or a named external/other drive. */
function volumeOf(path: string): { key: string; label: string; system: boolean } {
  const drive = /^([a-zA-Z]):[\\/]/.exec(path);
  if (drive) { const letter = drive[1].toUpperCase(); return { key: letter, label: `Drive ${letter}:`, system: letter === "C" }; }
  const mounted = /^\/(Volumes|media\/[^/]+|mnt)\/([^/]+)/.exec(path);
  if (mounted) return { key: `${mounted[1]}/${mounted[2]}`, label: mounted[2], system: false };
  return { key: "/", label: "Startup disk", system: true };
}

export interface DiskInfo { key: string; label: string; system: boolean; total: number; free: number; folders: string[] }

/** Real disk figures reported by the backend for the disks that hold authorised folders. */
export function disksFrom(folders: GrantedFolder[], spaces: FolderSpace[]): DiskInfo[] {
  const disks = new Map<string, DiskInfo>();
  for (const space of spaces) {
    const folder = folders.find((item) => item.id === space.folderId);
    if (!folder || !space.available || !space.totalBytes || space.freeBytes === undefined) continue;
    const volume = volumeOf(folder.path);
    const known = disks.get(volume.key);
    if (known) known.folders.push(folder.displayName);
    else disks.set(volume.key, { ...volume, total: space.totalBytes, free: Math.min(space.totalBytes, Math.max(0, space.freeBytes)), folders: [folder.displayName] });
  }
  return [...disks.values()].sort((a, b) => Number(b.system) - Number(a.system));
}

interface IndexRun { current: string; index: number; count: number; files: number; operationId?: string; done: string[]; failed: { name: string; message: string }[] }

/** Authorised folders, standard locations and the folder actions, shared by the Overview card and both dialogs. */
export function useComputerAccess() {
  const { update } = useApp();
  const [folders, setFolders] = useState<GrantedFolder[] | null>(null);
  const [locations, setLocations] = useState<StandardLocation[]>([]);
  const [error, setError] = useState<AppError | null>(null);
  const [run, setRun] = useState<IndexRun | null>(null);
  const cancelled = useRef(false);
  const reload = useCallback(async () => {
    try { setFolders(await api.foldersList()); setError(null); } catch (e) { setError(toAppError(e)); }
  }, []);
  useEffect(() => { void reload(); void standardLocations().then(setLocations); }, [reload]);
  useEffect(() => onBackendEvent((event) => {
    if (event.name === "scan://completed" || event.name === "folder://changed") void reload();
  }), [reload]);

  /** Opens the native picker through `folders_grant`. `folder` is exactly what the backend authorised (null if cancelled). */
  const grant = async (title: string): Promise<{ folder: GrantedFolder | null; error: AppError | null }> => {
    setError(null);
    try {
      const { folder } = await api.foldersGrant({ title });
      await reload();
      void reloadGrantedFolders();
      return { folder: folder ?? null, error: null };
    } catch (e) { const error = toAppError(e); setError(error); return { folder: null, error }; }
  };
  const revoke = async (id: string) => {
    setError(null);
    try {
      await api.foldersRevoke({ id });
      forgetFolder(id);
      // Results of a removed folder must not stay usable in Clean up.
      update((s) => {
        if (s.liveScan.summary?.folderId === id) { s.liveScan.summary = null; if (s.liveScan.status !== "scanning") s.liveScan.status = "idle"; }
        if (s.liveScan.target === id) { s.liveScan.status = "idle"; s.liveScan.target = null; s.liveScan.operationId = null; }
      });
      void reloadGrantedFolders();
      await reload();
    } catch (e) { setError(toAppError(e)); }
  };
  /** Scans folders one after another with the existing scan job; stops early on cancel. */
  const index = async (targets: GrantedFolder[]) => {
    if (run || !targets.length) return;
    cancelled.current = false;
    setError(null);
    const done: string[] = [];
    const failed: IndexRun["failed"] = [];
    for (const [position, folder] of targets.entries()) {
      if (cancelled.current) break;
      setRun({ current: folder.displayName, index: position + 1, count: targets.length, files: 0, done: [...done], failed: [...failed] });
      try {
        await new Promise<void>((resolve, reject) => {
          const follow = (operationId: string) => {
            setRun((value) => value && { ...value, operationId });
            let stop = () => {};
            stop = track(operationId, (event) => {
              if (event.name === "scan://progress") setRun((value) => value && { ...value, files: event.payload.filesScanned });
              else if (event.name === "scan://completed") { queueMicrotask(() => stop()); resolve(); }
              else if (event.name === "op://completed" && event.payload.status !== "completed") {
                queueMicrotask(() => stop());
                reject(event.payload.error ?? { code: "E_INTERNAL", message: `The scan was ${event.payload.status}.`, retryable: true });
              }
            });
          };
          api.filesScan({ folderId: folder.id, includeHidden: false }).then(({ operationId }) => follow(operationId)).catch((e: unknown) => {
            const failure = toAppError(e);
            const details = failure.details;
            if (failure.code === "E_INVALID_INPUT" && details && typeof details === "object" && !Array.isArray(details) && typeof details.operationId === "string") follow(details.operationId);
            else reject(failure);
          });
        });
        done.push(folder.displayName);
      } catch (e) {
        failed.push({ name: folder.displayName, message: toAppError(e).message });
      }
    }
    setRun(null);
    await reload();
    return { done, failed, cancelled: cancelled.current };
  };
  const cancelIndex = async () => {
    cancelled.current = true;
    if (run?.operationId) await api.filesCancel({ operationId: run.operationId }).catch(() => {});
  };
  return { folders, locations, error, setError, run, reload, grant, revoke, index, cancelIndex };
}

export type ComputerAccess = ReturnType<typeof useComputerAccess>;

function summaryOf(access: ComputerAccess) {
  const folders = access.folders ?? [];
  const available = folders.filter((folder) => folder.available);
  const standard = access.locations.filter((location) => location.key !== "home" && location.path);
  const covered = standard.filter((location) => { const c = coverage(location, folders).state; return c === "granted" || c === "covered"; });
  const homeCovered = access.locations.some((location) => location.key === "home" && coverage(location, folders).state === "granted");
  const state: { tone: DupTone; label: string } = !folders.length ? { tone: "mute", label: "Not granted" }
    : !available.length ? { tone: "warn", label: "Locations unavailable" }
    // The home folder holds all of the user's files; system folders and other disks still aren't authorised.
    : homeCovered ? { tone: "ok", label: "Full access to your files" }
    : { tone: "warn", label: "Partial access" };
  return { folders, available, unavailable: folders.length - available.length, standard, covered, homeCovered, state };
}


export type AccessSummary = ReturnType<typeof summaryOf>;
export const accessSummary = (access: ComputerAccess) => summaryOf(access);

/**
 * Overview → the computer header: identity, access state and two actions — grant computer access (the home folder,
 * which holds Desktop, Documents, Downloads, Pictures, Movies and Music) or select one folder.
 * Never reports full access: this backend can't grant or verify it.
 */
export function ComputerAccessSection({ access }: { access: ComputerAccess }) {
  const { state, toast } = useApp();
  const ping = state.backend?.ping;
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [busy, setBusy] = useState<"home" | "folder" | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "info" | "warn"; text: ReactNode } | null>(null);
  const [mismatch, setMismatch] = useState<GrantedFolder | null>(null);
  useEffect(() => {
    if (!hasCommand(ping, "device_self")) return;
    let active = true;
    api.deviceSelf().then((self) => { if (active) setDeviceName(self.name); }).catch(() => {});
    return () => { active = false; };
  }, [ping]);
  const os = osLabel(ping);
  const s = summaryOf(access);
  const status: { tone: DupTone; label: string } = access.folders === null && access.error ? { tone: "err", label: "Status unavailable" } : s.state;

  if (access.folders === null && !access.error) return <section className="ovx-access ovx-access-loading" aria-label="Computer access"><span className="spin" aria-hidden="true" /> Checking access…</section>;

  const granted = s.folders.length > 0;
  const home = access.locations.find((location) => location.key === "home");
  // With the home folder authorised, separately authorised folders inside it are redundant, so don't count them.
  const outside = s.available.filter((folder) => !home?.path || !(samePath(folder.path, home.path) || inside(folder.path, home.path))).length;
  const meta = [os, !granted ? "No locations authorised"
    : s.homeCovered ? `All your files${outside ? ` + ${outside} other ${outside === 1 ? "location" : "locations"}` : ""}`
    : `${s.available.length} authorised ${s.available.length === 1 ? "location" : "locations"}${s.unavailable ? ` · ${s.unavailable} unavailable` : ""}`].filter(Boolean).join(" · ");
  const homeGranted = !!home?.path && s.folders.some((folder) => folder.available && samePath(folder.path, home.path!));
  const path = (folder: GrantedFolder) => <><b>{folder.displayName}</b> <span className="path">({folder.path})</span></>;

  /** Opens the native picker through `folders_grant` and reports exactly what was authorised. */
  const authorise = async (mode: "home" | "folder") => {
    setBusy(mode);
    setNotice(null);
    setMismatch(null);
    const before = new Set(s.folders.map((folder) => folder.id));
    // The picker can't be opened at a given folder (handoff B-14), so its message names the folder to pick.
    const title = mode === "home" ? `To give FilePorter access to all your files, click ${home?.path ? `“${home.path.split(/[\\/]/).filter(Boolean).pop()}” under Locations` : "your home folder"}, then click Open` : "Choose a folder for FilePorter to work with";
    const { folder, error } = await access.grant(title);
    setBusy(null);
    if (error) return;
    if (!folder) { setNotice({ tone: "info", text: "No folder chosen. Nothing changed." }); return; }
    const existed = before.has(folder.id);
    if (mode === "home" && home?.path && !samePath(folder.path, home.path)) {
      if (existed) setNotice({ tone: "warn", text: <>You chose {path(folder)}, which already had access, not your home folder. Nothing changed. Open <b>{home.path}</b> in the picker, then click Open.</> });
      else setMismatch(folder);
      return;
    }
    if (existed) setNotice({ tone: "info", text: <>{path(folder)} already had access. Nothing changed.</> });
    else gained(folder);
  };
  /** New access: confirm it, then index the location so every figure on Overview reflects it. */
  const gained = (folder: GrantedFolder) => {
    toast("Access gained", undefined, undefined, 5000, { tone: "ok", detail: `FilePorter can now work with ${folder.displayName}. Indexing it to update your overview…` });
    void access.index([folder]);
  };
  const resolveMismatch = async (keep: boolean) => {
    const chosen = mismatch;
    if (!chosen) return;
    setMismatch(null);
    if (keep) { gained(chosen); return; }
    await access.revoke(chosen.id);
    setNotice({ tone: "info", text: <>Removed access to <b>{chosen.displayName}</b>. Your other locations are unchanged.</> });
  };

  return <section className="ovx-access" aria-labelledby="ovx-computer-name">
    <div className="ovx-access-row">
      <span className="ovx-access-icon" aria-hidden="true"><Laptop size={20} strokeWidth={1.6} /></span>
      <div className="ovx-access-id">
        <h2 id="ovx-computer-name">{deviceName ?? "This computer"}</h2>
        <span>{meta}</span>
      </div>
      <div className="ovx-access-side">
        <span className="ovx-access-state" key={status.label}>
          <StatusMark tone={status.tone}>{status.label}</StatusMark>
          <InfoTip label="About computer access">
            Grant computer access authorises your home folder, which includes Desktop, Documents, Downloads, Pictures, Movies and Music. FilePorter reads file details only and changes nothing until you confirm.
            {granted && (s.homeCovered ? " Your home folder is authorised, so FilePorter can reach all your files. Applications, system folders and other disks aren’t included." : " Other folders and disks stay out of reach, so this is partial access.")}
            {!computerAccessSupported(ping) && " This version can’t check Full Disk Access yet."}
          </InfoTip>
        </span>
        <button type="button" className="btn pri" disabled={!!busy || !!mismatch || homeGranted} title={homeGranted ? `Your home folder (${home?.path}) is authorised` : undefined} onClick={() => { void authorise("home"); }}>
          {homeGranted ? <Check size={14} aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />} {homeGranted ? "Computer access granted" : busy === "home" ? "Waiting for picker…" : "Grant computer access"}</button>
      </div>
    </div>
    {busy === "home" && home?.path && <p className="ovx-access-hint" role="status">In the window that opened, click <b>{home.path.split(/[\\/]/).filter(Boolean).pop()}</b> under Locations in its sidebar (your home folder, {home.path}), then click Open. That gives FilePorter access to Desktop, Documents, Downloads, Pictures, Movies, Music and your other folders.</p>}
    {notice && <div className={cx("cxa-note", notice.tone === "ok" && "ok", notice.tone === "warn" && "warn")} role="status">
      {notice.tone === "ok" ? <Check size={13} aria-hidden="true" /> : notice.tone === "warn" ? <AlertTriangle size={13} aria-hidden="true" /> : <Info size={13} aria-hidden="true" />}<span>{notice.text}</span>
      <button type="button" className="dup-dismiss" aria-label="Dismiss" onClick={() => setNotice(null)}><X size={13} aria-hidden="true" /></button></div>}
    {mismatch && <div className="cxa-note warn cxa-mismatch" role="alert">
      <AlertTriangle size={13} aria-hidden="true" />
      <span>You chose {path(mismatch)}, not your home folder{home?.path ? <> (<span className="path">{home.path}</span>)</> : null}. FilePorter has access to the folder you chose. Keep it?</span>
      <span className="cxa-confirm-actions">
        <button type="button" className="btn sm" onClick={() => { void resolveMismatch(false); }}>Remove it</button>
        <button type="button" className="btn sm pri" onClick={() => { void resolveMismatch(true); }}>Keep</button>
      </span>
    </div>}
    {access.error && <ErrorNote error={access.error} onDismiss={() => access.setError(null)} />}
    {access.run && <IndexProgress run={access.run} onCancel={() => { void access.cancelIndex(); }} />}
  </section>;
}

function osLabel(ping?: PingResponse | null) {
  if (!ping) return undefined;
  return /mac|windows|linux/i.test(ping.osVersion) ? ping.osVersion : `${OS_NAMES[ping.os] ?? ping.os} ${ping.osVersion}`.trim();
}

function ErrorNote({ error, onDismiss }: { error: AppError; onDismiss?: () => void }) {
  return <div className="cxa-note err" role="alert"><AlertTriangle size={13} aria-hidden="true" /><span>{error.message}</span>
    {onDismiss && <button type="button" className="dup-dismiss" aria-label="Dismiss" onClick={onDismiss}><X size={13} aria-hidden="true" /></button>}</div>;
}

function IndexProgress({ run, onCancel }: { run: IndexRun; onCancel: () => void }) {
  return <div className="cxa-progress" role="status">
    <span className="spin" aria-hidden="true" />
    <span><b>Indexing {run.current}</b> · location {run.index} of {run.count} · {run.files.toLocaleString()} files so far</span>
    <button type="button" className="btn sm" onClick={onCancel}>Stop</button>
    <div className="scn-progress indeterminate"><i /></div>
  </div>;
}

/** A focus-managed dialog shell using the app's modal styles. */
