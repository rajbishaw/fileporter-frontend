import { useEffect, useMemo, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { FileSortKey } from "@bindings/FileSortKey";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import { api } from "../backend/api";
import { isAppError } from "../backend/call";
import { onBackendEvent, track } from "../backend/events";
import { FileListView } from "../components/FileListView";
import { FilePreview } from "../components/FileVisuals";
import { EmptyBox } from "../components/ui";
import { fmt } from "../lib/format";
import { createThumbnailLoader, fileDate, fileType } from "../lib/categoryFiles";
import { useApp } from "../state/AppContext";

function errorOf(error: unknown): AppError {
  return isAppError(error) ? error : { code: "E_INTERNAL", message: String(error), retryable: false };
}

export function LiveScan() {
  const { state, update, announce, consumeShortcut } = useApp();
  const scan = state.liveScan;
  const searchRef = useRef<HTMLInputElement>(null);
  const chooseFolderRef = useRef<HTMLButtonElement>(null);
  const retryNewFolder = useRef(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const infoButtonRef = useRef<HTMLButtonElement | null>(null);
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
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [folderId, setFolderId] = useState("");
  const [includeHidden, setIncludeHidden] = useState(false);
  const [total, setTotal] = useState<number>();
  const [minMb, setMinMb] = useState("");
  const [maxMb, setMaxMb] = useState("");
  const [after, setAfter] = useState("");
  const [before, setBefore] = useState("");
  const [changedFolder, setChangedFolder] = useState<string | null>(null);

  useEffect(() => {
    if (!detail) return;
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [detail]);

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
  const scanFolderId = scan.summary?.folderId;
  useEffect(() => { setChangedFolder(null); }, [scanId]);
  useEffect(() => onBackendEvent((event) => {
    if (event.name === "folder://changed" && event.payload.folderId === scanFolderId) setChangedFolder(event.payload.folderId);
  }), [scanFolderId]);
  const stale = !!scan.summary && (scan.summary.stale || changedFolder === scan.summary.folderId);
  const megabytes = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Math.round(Number(value) * 1e6) : undefined;
  const filters = useMemo(() => {
    const min = megabytes(minMb);
    const max = megabytes(maxMb);
    return {
      ...(min !== undefined ? { minSize: min } : {}),
      ...(max !== undefined ? { maxSize: max } : {}),
      ...(after ? { modifiedAfter: new Date(`${after}T00:00:00`).toISOString() } : {}),
      ...(before ? { modifiedBefore: new Date(`${before}T23:59:59.999`).toISOString() } : {}),
    };
  }, [minMb, maxMb, after, before]);
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [scanId]);
  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    if (!scanId || scan.status === "scanning") return;
    let active = true;
    setLoading(true);
    setError(null);
    api.filesList({
      scanId, limit: 50, sort, direction: descending ? "desc" : "asc",
      ...(kind ? { kind } : {}), ...(query ? { query } : {}), ...(cursor ? { cursor } : {}), ...filters,
    }).then((page) => {
      if (!active) return;
      if (!cursor) setTotal(page.total);
      setItems(page.items);
      setNextCursor(page.nextCursor);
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
  }, [scanId, scan.status, query, kind, sort, descending, cursor, filters, update]);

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

  const start = async (chooseNewFolder = false, rescanId?: string) => {
    if (busy || scan.status === "scanning") return;
    setBusy(true);
    setError(null);
    setStartError(null);
    try {
      let selectedId = rescanId ?? (chooseNewFolder ? "" : folderId);
      retryNewFolder.current = !selectedId;
      if (!selectedId) {
        const { folder } = await api.foldersGrant({ title: "Choose a folder to scan" });
        if (!folder) return;
        selectedId = folder.id;
        setFolders((items) => [...items.filter((item) => item.id !== folder.id), folder]);
      }
      setFolderId(selectedId);
      retryNewFolder.current = false;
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

  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || state.page !== "scan") return;
    if (request.action === "searchFiles" && scan.status === "scanning") return;
    consumeShortcut(request.id);
    if (request.action === "pickFolder") void start(true);
    else if (request.action === "searchFiles") (searchRef.current ?? chooseFolderRef.current)?.focus();
  }, [state.shortcutRequest, state.page, scan.status, consumeShortcut]);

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
  return (
    <>
      {showError && (
        <div className="banner err" role="alert">
          <div>
            <b>{showError.code === "E_INTERNAL" ? "An unexpected error occurred." : showError.message}</b>
            <div className="small">{showError.code}</div>
            {showError.code === "E_PERMISSION_DENIED" && <div className="small">Check folder permissions in your operating system settings.</div>}
            {showError.retryable && (showError === startError || showError === scan.error) && <button className="btn sm" disabled={busy || scan.status === "scanning"} onClick={() => { void start(retryNewFolder.current); }}>Try again</button>}
          </div>
        </div>
      )}
      {scan.status !== "scanning" && <div className="row mb-3">
        <label htmlFor="scan-folder">Folder</label>
        <select id="scan-folder" value={folderId} disabled={busy} onChange={(e) => {
          if (e.target.value === "__new_folder__") void start(true);
          else setFolderId(e.target.value);
        }}>
          <option value="" disabled>Select a saved folder…</option>
          <option value="__new_folder__">Choose a new folder…</option>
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
          <button ref={chooseFolderRef} className="btn pri" disabled={busy} onClick={() => { void start(); }}>{folderId ? "Scan selected folder" : "Choose folder…"}</button>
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
          {stale && <div className="banner warn" role="status">Files changed since this scan. <button className="btn sm" disabled={busy} onClick={() => { void start(false, scan.summary!.folderId); }}>Rescan</button></div>}
          <div className="row mb-3">
            <input ref={searchRef} type="search" aria-label="Search files" placeholder="Search by name…" value={query} onChange={(e) => { setQuery(e.target.value); setCursors([undefined]); }} />
            <select aria-label="Filter by type" value={kind} onChange={(e) => { setKind(e.target.value as FileKind | ""); setCursors([undefined]); }}>
              <option value="">All types</option>
              {(["document", "image", "video", "audio", "archive", "code", "other"] as const).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select aria-label="Sort files" value={sort} onChange={(e) => { setSort(e.target.value as FileSortKey); setCursors([undefined]); }}>
              {(["name", "kind", "size", "modified", "location", "largest"] as const).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <button className="btn sm" disabled={sort === "largest"} onClick={() => { setSort("largest"); setDescending(false); setCursors([undefined]); }}>Largest files</button>
            <button className="btn sm" onClick={() => { setDescending(!descending); setCursors([undefined]); }}>{descending ? "Descending" : "Ascending"}</button>
            <span className="flex-1"></span>
            <button className="btn sm" disabled={busy} onClick={() => { void start(); }}>{folderId ? "Scan selected folder" : "Scan another folder"}</button>
          </div>
          <details className="mb-3"><summary className="small">Size and date filters</summary>
            <div className="row mt-2">
              <label className="small">Min MB <input type="number" min={0} aria-label="Minimum size in MB" value={minMb} onChange={(e) => { setMinMb(e.target.value); setCursors([undefined]); }} /></label>
              <label className="small">Max MB <input type="number" min={0} aria-label="Maximum size in MB" value={maxMb} onChange={(e) => { setMaxMb(e.target.value); setCursors([undefined]); }} /></label>
              <label className="small">Modified after <input type="date" value={after} onChange={(e) => { setAfter(e.target.value); setCursors([undefined]); }} /></label>
              <label className="small">Modified before <input type="date" value={before} onChange={(e) => { setBefore(e.target.value); setCursors([undefined]); }} /></label>
              {(minMb || maxMb || after || before) && <button className="btn sm" onClick={() => { setMinMb(""); setMaxMb(""); setAfter(""); setBefore(""); setCursors([undefined]); }}>Clear filters</button>}
            </div>
          </details>
          {total !== undefined && !loading && !error && <p className="small muted">{total.toLocaleString()} {kind ? `${kind} ` : ""}{total === 1 ? "file" : "files"}</p>}
          {loading ? <p>Loading files…</p> : error ? null : items.length === 0 ? <div className="empty">No files found.</div> : (
            <FileListView revision={scanId ?? ""} load={loadThumbnail} items={items.map((file) => ({
              file: { id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes,
                path: displayPath(file), modifiedAt: file.modifiedAt, placeholder: file.isPlaceholder, symlink: file.isSymlink,
                thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined },
              collapsePath: true,
              actions: <><button className="btn sm" onClick={(event) => { infoButtonRef.current = event.currentTarget; api.filesGetMetadata({ id: file.id }).then(setDetail).catch((e: unknown) => setError(errorOf(e))); }}>Info</button>
                <button className="btn sm" onClick={() => { api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}>Show in {state.backend?.capabilities.fileManagerLabel ?? "file manager"}</button></>,
            }))} />
          )}
          {detail && <div ref={detailRef} tabIndex={-1} className="file-detail card mt-2">
            <FilePreview key={detail.file.id} large load={loadThumbnail} file={{
              id: detail.file.id, name: detail.file.name, kind: detail.file.fileKind, size: detail.file.sizeBytes,
              path: displayPath(detail.file), placeholder: detail.file.isPlaceholder, symlink: detail.file.isSymlink,
              thumbnailId: ["image", "video", "document"].includes(detail.file.fileKind) && !detail.file.isPlaceholder && !detail.file.isSymlink ? detail.file.id : undefined,
            }} />
            <div className="file-detail-info"><h3>{detail.file.name}</h3>
              <dl className="file-metadata detail-metadata">
                <div><dt>File type</dt><dd>{fileType(detail.file.name)}</dd></div>
                <div><dt>Size</dt><dd>{fmt(detail.file.sizeBytes)}</dd></div>
                <div><dt>Created</dt><dd>{fileDate(detail.file.createdAt)}</dd></div>
                <div><dt>Last modified</dt><dd>{fileDate(detail.file.modifiedAt)}</dd></div>
                {detail.addedAt && <div><dt>Added</dt><dd>{fileDate(detail.addedAt)}</dd></div>}
                <div><dt>Location</dt><dd className="file-location">{displayPath(detail.file)}</dd></div>
                <div><dt>Permissions</dt><dd>{detail.isReadOnly ? "Read-only" : "Writable"}</dd></div>
              </dl>
              <button className="btn sm" onClick={() => {
                setDetail(null);
                if (infoButtonRef.current?.isConnected) infoButtonRef.current.focus();
                else searchRef.current?.focus();
              }}>Close</button>
            </div>
          </div>}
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
