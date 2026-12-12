import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { FileSortKey } from "@bindings/FileSortKey";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import { api } from "../backend/api";
import { isAppError } from "../backend/call";
import { track } from "../backend/events";
import { EmptyBox } from "../components/ui";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";

function errorOf(error: unknown): AppError {
  return isAppError(error) ? error : { code: "E_INTERNAL", message: String(error), retryable: false };
}

export function LiveScan() {
  const { state, update, announce } = useApp();
  const scan = state.liveScan;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [startError, setStartError] = useState<AppError | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<FileKind | "">("");
  const [sort, setSort] = useState<FileSortKey>("name");
  const [descending, setDescending] = useState(false);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [items, setItems] = useState<FileItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<FileDetail | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [folderId, setFolderId] = useState("");
  const [includeHidden, setIncludeHidden] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.scansLatest(), api.foldersList()]).then(([summary, granted]) => {
      if (!active) return;
      setFolders(granted);
      update((s) => {
        if (!s.liveScan.summary && s.liveScan.status === "idle") {
          s.liveScan.summary = summary;
          if (summary) s.liveScan.status = "completed";
        }
      });
    }).catch((e: unknown) => { if (active) setError(errorOf(e)); });
    return () => { active = false; };
  }, [update]);

  const scanId = scan.summary?.scanId;
  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    if (!scanId || scan.status === "scanning") return;
    let active = true;
    setLoading(true);
    setError(null);
    api.filesList({
      scanId, limit: 50, sort, direction: descending ? "desc" : "asc",
      ...(kind ? { kind } : {}), ...(query ? { query } : {}), ...(cursor ? { cursor } : {}),
    }).then((page) => {
      if (!active) return;
      setItems(page.items);
      setNextCursor(page.nextCursor);
      setScrollTop(0);
    }).catch((e: unknown) => {
      if (active) {
        setItems([]);
        setNextCursor(undefined);
        const failure = errorOf(e);
        if (failure.code === "E_INVALID_INPUT" && cursor) {
          setCursors([undefined]);
        } else if (failure.code === "E_NOT_FOUND") {
          api.scansLatest().then((latest) => {
            if (!active) return;
            if (latest?.scanId === scanId) {
              setError(failure);
              return;
            }
            update((s) => {
              s.liveScan.summary = latest;
              s.liveScan.status = latest ? "completed" : "idle";
            });
            setCursors([undefined]);
          }).catch((latestError: unknown) => { if (active) setError(errorOf(latestError)); });
        } else setError(failure);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scanId, scan.status, query, kind, sort, descending, cursor, update]);

  const follow = (operationId: string) => {
    update((s) => {
      s.liveScan.operationId = operationId;
      s.liveScan.status = "scanning";
      s.liveScan.error = null;
      s.liveScan.progress = null;
    });
    let stop = () => {};
    stop = track(operationId, (event) => {
      if (event.name === "scan://progress") {
        update((s) => {
          if (s.liveScan.operationId === operationId) s.liveScan.progress = event.payload;
        });
      } else if (event.name === "scan://completed") {
        update((s) => {
          if (s.liveScan.operationId !== operationId) return;
          s.liveScan.summary = event.payload.summary;
          s.liveScan.status = "completed";
          s.liveScan.operationId = null;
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
        });
        announce(`Scan ${event.payload.status}.`);
        queueMicrotask(() => stop());
      }
    });
    setCursors([undefined]);
  };

  const start = async () => {
    if (busy || scan.status === "scanning") return;
    setBusy(true);
    setError(null);
    setStartError(null);
    try {
      let selectedId = folderId;
      if (!selectedId) {
        const { folder } = await api.foldersGrant({ title: "Choose a folder to scan" });
        if (!folder) return;
        selectedId = folder.id;
        setFolders((items) => [...items.filter((item) => item.id !== folder.id), folder]);
      }
      const { operationId } = await api.filesScan({ folderId: selectedId, includeHidden });
      follow(operationId);
    } catch (e) {
      const failure = errorOf(e);
      const details = failure.details;
      if (failure.code === "E_INVALID_INPUT" && details && typeof details === "object" &&
          !Array.isArray(details) && typeof details.operationId === "string") {
        follow(details.operationId);
      } else {
        setError(failure);
        setStartError(failure);
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!scan.operationId) return;
    try {
      await api.filesCancel({ operationId: scan.operationId });
    } catch (e) {
      setError(errorOf(e));
    }
  };

  const displayPath = (file: FileItem) => {
    if (state.pathMode === "full") return file.path;
    if (state.pathMode === "short") {
      const separator = file.path.includes("\\") ? "\\" : "/";
      return `…${separator}${file.path.split(/[\\/]/).filter(Boolean).slice(-2).join(separator)}`;
    }
    return [scan.summary?.folderName, ...file.location, file.name].filter(Boolean).join(" › ");
  };
  const showError = error ?? scan.error;
  const percentage = scan.progress?.total
    ? Math.min(100, (scan.progress.filesScanned / scan.progress.total) * 100)
    : undefined;
  const first = Math.max(0, Math.floor(scrollTop / 44) - 2);
  const visible = items.slice(first, first + 15);

  return (
    <>
      {showError && (
        <div className="banner err" role="alert">
          <div>
            <b>{showError.code === "E_INTERNAL" ? "An unexpected error occurred." : showError.message}</b>
            <div className="small">{showError.code}</div>
            {showError.code === "E_PERMISSION_DENIED" && <div className="small">Check folder permissions in your operating system settings.</div>}
            {showError.retryable && (showError === startError || showError === scan.error) && <button className="btn sm" disabled={busy || scan.status === "scanning"} onClick={() => { void start(); }}>Try again</button>}
          </div>
        </div>
      )}
      {scan.status !== "scanning" && <div className="row mb-3">
        <label htmlFor="scan-folder">Folder</label>
        <select id="scan-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">Choose a new folder…</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id} disabled={!folder.available}>{folder.displayName}{!folder.available ? " (unavailable)" : ""}</option>)}
        </select>
        <label className="row"><input type="checkbox" checked={includeHidden} onChange={(e) => setIncludeHidden(e.target.checked)} /> Include hidden files</label>
      </div>}
      {scan.status === "scanning" && (
        <div className="card">
          <div className="row"><span className="spin"></span><b>Scanning…</b></div>
          <p className="small muted">
            {scan.progress?.filesScanned ?? 0} files · {scan.progress?.foldersScanned ?? 0} folders
          </p>
          <div className={`bar my-3${percentage === undefined ? " indeterminate" : ""}`} role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage === undefined ? undefined : Math.round(percentage)}>
            <i style={percentage === undefined ? undefined : { width: `${percentage}%` }}></i>
          </div>
          <button className="btn" onClick={() => { void cancel(); }}>Cancel scan</button>
        </div>
      )}
      {scan.status === "cancelled" && <div className="banner warn">Scan cancelled. Previous results are retained.</div>}
      {scan.status === "failed" && !scan.error && <div className="banner err" role="alert">Scan failed. Check the application logs.</div>}
      {scan.status !== "scanning" && !scan.summary && (
        <EmptyBox icon="🔍" title="Scan a folder to get started" text="Choose a folder using the native picker.">
          <button className="btn pri" disabled={busy} onClick={() => { void start(); }}>{folderId ? "Scan selected folder" : "Choose folder…"}</button>
        </EmptyBox>
      )}
      {scan.status !== "scanning" && scan.summary && (
        <>
          <div className="banner ok">
            <div>
              <b>{scan.summary.folderName}</b> · {scan.summary.filesScanned} files · {fmt(scan.summary.totalBytes)}
              {scan.skipped > 0 && ` · ${scan.skipped} entries skipped`}
            </div>
          </div>
          <div className="row mb-3">
            <input type="search" aria-label="Search files" placeholder="Search by name…" value={query} onChange={(e) => { setQuery(e.target.value); setCursors([undefined]); }} />
            <select aria-label="Filter by type" value={kind} onChange={(e) => { setKind(e.target.value as FileKind | ""); setCursors([undefined]); }}>
              <option value="">All types</option>
              {(["document", "image", "video", "audio", "archive", "code", "other"] as const).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select aria-label="Sort files" value={sort} onChange={(e) => { setSort(e.target.value as FileSortKey); setCursors([undefined]); }}>
              {(["name", "kind", "size", "modified", "location"] as const).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <button className="btn sm" onClick={() => { setDescending(!descending); setCursors([undefined]); }}>{descending ? "Descending" : "Ascending"}</button>
            <span className="flex-1"></span>
            <button className="btn sm" disabled={busy} onClick={() => { void start(); }}>{folderId ? "Scan selected folder" : "Scan another folder"}</button>
          </div>
          {loading ? <p>Loading files…</p> : error ? null : items.length === 0 ? <div className="empty">No files found.</div> : (
            <div key={`${scanId}:${query}:${kind}:${sort}:${descending}:${cursor ?? ""}`} className="card p-0 overflow-auto" style={{ height: 440 }} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
              <div style={{ height: first * 44 }}></div>
              {visible.map((file) => (
                <div key={file.id} className="row px-3" style={{ height: 44, flexWrap: "nowrap", borderBottom: "1px solid var(--row-line)" }}>
                  <span className="flex-1" title={file.name}>{file.name} {file.isPlaceholder && <span className="chip mute">Cloud</span>} {file.isSymlink && <span className="chip mute">Link</span>}</span>
                  <span className="small muted">{fmt(file.sizeBytes)}</span>
                  <button className="btn sm" onClick={() => { api.filesGetMetadata({ id: file.id }).then(setDetail).catch((e: unknown) => setError(errorOf(e))); }}>Info</button>
                  <button className="btn sm" onClick={() => { api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}>Show in {state.backend?.capabilities.fileManagerLabel ?? "file manager"}</button>
                </div>
              ))}
              <div style={{ height: Math.max(0, items.length - first - visible.length) * 44 }}></div>
            </div>
          )}
          {detail && <div className="card mt-2"><b>{detail.file.name}</b><p className="path">{displayPath(detail.file)}</p><p className="small">Modified: {detail.file.modifiedAt ? new Date(detail.file.modifiedAt).toLocaleString() : "Unknown"} · {detail.isReadOnly ? "Read-only" : "Writable"}</p><button className="btn sm" onClick={() => setDetail(null)}>Close</button></div>}
          <div className="row mt-2">
            <button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button>
            <span className="small muted">Page {cursors.length}</span>
            <button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button>
          </div>
        </>
      )}
    </>
  );
}
