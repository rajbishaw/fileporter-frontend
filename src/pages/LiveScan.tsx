import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppError } from "@bindings/AppError";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { FileSortKey } from "@bindings/FileSortKey";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import { api } from "../backend/api";
import { isAppError } from "../backend/call";
import { onBackendEvent, track } from "../backend/events";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, SlidersHorizontal, X } from "lucide-react";
import type { CleanupAction } from "@bindings/CleanupAction";
import { hasCommand } from "../backend/features";
import { FileListView } from "../components/FileListView";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { PlanCard, PlanStatus, usePlanFlow } from "./LivePlan";
import { FilePreview } from "../components/FileVisuals";
import { EmptyBox } from "../components/ui";
import { fmt } from "../lib/format";
import { CATEGORY_LABELS, createThumbnailLoader, fileDate, fileType, inferFileKind } from "../lib/categoryFiles";
import { FOCUS_LABELS, LARGE_FILE_BYTES, type OrganizeFocus, type ScanFilter } from "../lib/navigation";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { PlannedAction } from "@bindings/PlannedAction";
import { useApp } from "../state/AppContext";

function errorOf(error: unknown): AppError {
  return isAppError(error) ? error : { code: "E_INTERNAL", message: String(error), retryable: false };
}

export function LiveScan() {
  const { state, update, announce, consumeShortcut, go, setScanFilter } = useApp();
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
  const focus = state.scanFilter?.focus;
  const kind: FileKind | "" = state.scanFilter?.kind ?? "";
  // Type, sort and Overview context live in one URL-backed filter, so they never disagree.
  const sort: FileSortKey = state.scanFilter?.sort ?? "name";
  const descending = !!state.scanFilter?.descending && sort !== "largest";
  const patchFilter = (patch: ScanFilter) => setScanFilter({ ...state.scanFilter, ...patch });
  const setKind = (value: FileKind | "") => patchFilter({ kind: value || undefined });
  const setSort = (value: FileSortKey) => patchFilter({ sort: value });
  const setDescending = (value: boolean) => patchFilter({ descending: value });
  const clearContext = () => patchFilter({ focus: undefined, kind: undefined });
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [picked, setPicked] = useState<Map<string, FileItem>>(new Map());
  const [listRevision, setListRevision] = useState(0);
  const [cleanupAction, setCleanupAction] = useState<CleanupAction>("trash");
  const [archiveName, setArchiveName] = useState("");
  const [viewSize, setViewSize] = useFileViewSize();
  const cleanup = usePlanFlow(() => { setPicked(new Map()); setListRevision((value) => value + 1); });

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
  const clearFilters = () => { setMinMb(""); setMaxMb(""); setAfter(""); setBefore(""); setCursors([undefined]); };
  const activeFilters = [
    ...(minMb ? [{ key: "min", label: `≥ ${minMb} MB`, clear: () => { setMinMb(""); setCursors([undefined]); } }] : []),
    ...(maxMb ? [{ key: "max", label: `≤ ${maxMb} MB`, clear: () => { setMaxMb(""); setCursors([undefined]); } }] : []),
    ...(after ? [{ key: "after", label: `After ${after}`, clear: () => { setAfter(""); setCursors([undefined]); } }] : []),
    ...(before ? [{ key: "before", label: `Before ${before}`, clear: () => { setBefore(""); setCursors([undefined]); } }] : []),
  ];
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [scanId]);
  const cursor = cursors[cursors.length - 1];
  useEffect(() => { setCursors([undefined]); setPicked(new Map()); }, [focus, kind]);
  useEffect(() => { setCursors([undefined]); }, [sort, descending]);
  const grouped = focus === "duplicates" || focus === "organise";
  const focusList = useFocusFiles(grouped ? focus : undefined, scan.status === "scanning" ? undefined : scanId, listRevision);
  useEffect(() => {
    if (!scanId || scan.status === "scanning" || grouped) return;
    let active = true;
    setLoading(true);
    setError(null);
    api.filesList({
      scanId, limit: 50, sort, direction: descending ? "desc" : "asc",
      ...(kind ? { kind } : {}), ...(query ? { query } : {}), ...(cursor ? { cursor } : {}), ...filters,
      ...(focus === "large" ? { minSize: Math.max(filters.minSize ?? 0, LARGE_FILE_BYTES) } : {}),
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
  }, [scanId, scan.status, query, kind, focus, grouped, sort, descending, cursor, filters, update, listRevision]);

  // Duplicate groups and organise moves come from the backend's own detection; search, type, filters and sort narrow what is loaded.
  const focusGroups = useMemo(() => {
    if (!grouped || !focusList.data) return [];
    const needle = query.trim().toLowerCase();
    const from = filters.modifiedAfter ? Date.parse(filters.modifiedAfter) : undefined;
    const to = filters.modifiedBefore ? Date.parse(filters.modifiedBefore) : undefined;
    const matches = (file: FileItem) => {
      if (needle && !file.name.toLowerCase().includes(needle)) return false;
      if (kind && file.fileKind !== kind) return false;
      if (filters.minSize !== undefined && file.sizeBytes < filters.minSize) return false;
      if (filters.maxSize !== undefined && file.sizeBytes > filters.maxSize) return false;
      if (from === undefined && to === undefined) return true;
      const modified = file.modifiedAt ? Date.parse(file.modifiedAt) : NaN;
      return !Number.isNaN(modified) && (from === undefined || modified >= from) && (to === undefined || modified <= to);
    };
    const direction = descending ? -1 : 1;
    const byName = (a: FileItem, b: FileItem) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id);
    const modified = (file: FileItem) => { const time = file.modifiedAt ? Date.parse(file.modifiedAt) : NaN; return Number.isNaN(time) ? undefined : time; };
    const destination = (file: FileItem) => focusList.data?.destinations.get(file.id) ?? "";
    const compare = (a: FileItem, b: FileItem) => {
      switch (sort) {
        case "largest": return b.sizeBytes - a.sizeBytes || byName(a, b);
        case "size": return direction * (a.sizeBytes - b.sizeBytes) || byName(a, b);
        case "kind": return direction * (a.fileKind.localeCompare(b.fileKind) || destination(a).localeCompare(destination(b))) || byName(a, b);
        case "modified": {
          const left = modified(a);
          const right = modified(b);
          // Files without a modified time go last in either direction.
          if (left === undefined || right === undefined) return left === right ? byName(a, b) : left === undefined ? 1 : -1;
          return direction * (left - right) || byName(a, b);
        }
        case "location": return direction * a.path.localeCompare(b.path) || byName(a, b);
        default: return direction * byName(a, b);
      }
    };
    if (focus === "duplicates") {
      // A group stays whole (suggested copy first) when any copy matches, so the copies remain identifiable.
      // "largest" orders groups by the space removing the extra copies frees.
      return focusList.data.groups.filter((group) => group.files.some(matches))
        .sort((a, b) => sort === "largest"
          ? (b.group?.recoverableBytes ?? 0) - (a.group?.recoverableBytes ?? 0) || compare(a.files[0], b.files[0])
          : compare(a.files[0], b.files[0]));
    }
    return focusList.data.groups.map((group) => ({ ...group, files: group.files.filter(matches).sort(compare) }));
  }, [grouped, focusList.data, focus, query, kind, filters, sort, descending]);
  const visibleItems = grouped ? focusGroups.flatMap((group) => group.files) : items;
  const listLoading = grouped ? focusList.loading : loading;
  const listError = grouped ? focusList.error : error;
  const narrowed = !!(query || kind || activeFilters.length);
  const focusCount = !grouped ? total : narrowed ? visibleItems.length : focusList.data?.files;
  const focusLabel = [focus && FOCUS_LABELS[focus], kind && CATEGORY_LABELS[kind]].filter(Boolean).join(" · ");
  useEffect(() => { setPicked(new Map()); cleanup.setPlan(null); }, [scanId]);
  useEffect(() => {
    if (!picked.size) return;
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape" && !cleanup.plan) setPicked(new Map()); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked.size, cleanup.plan]);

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
  const fileList = (files: FileItem[], describe?: (file: FileItem) => ReactNode) => (
    <FileListView revision={scanId ?? ""} load={loadThumbnail} selector={false} items={files.map((file) => ({
      file: { id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes,
        path: displayPath(file), modifiedAt: file.modifiedAt, placeholder: file.isPlaceholder, symlink: file.isSymlink,
        thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined },
      collapsePath: true,
      description: describe?.(file),
      selected: picked.has(file.id),
      selectionDisabled: !!cleanup.operationId,
      onSelect: (on: boolean) => setPicked((previous) => { const next = new Map(previous); if (on) next.set(file.id, file); else next.delete(file.id); return next; }),
      actions: <><button className="btn sm" onClick={(event) => { infoButtonRef.current = event.currentTarget; api.filesGetMetadata({ id: file.id }).then(setDetail).catch((e: unknown) => setError(errorOf(e))); }}>Info</button>
        <button className="btn sm" onClick={() => { api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}>Show in {state.backend?.capabilities.fileManagerLabel ?? "file manager"}</button></>,
    }))} />
  );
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
          <div className="org-toolbar" role="toolbar" aria-label="Find and sort files">
            <label className="org-search">
              <Search size={14} aria-hidden="true" />
              <input ref={searchRef} type="search" aria-label="Search files" placeholder="Search by name…" value={query} onChange={(e) => { setQuery(e.target.value); setCursors([undefined]); }} />
            </label>
            <select aria-label="Filter by type" value={kind} onChange={(e) => { setKind(e.target.value as FileKind | ""); setCursors([undefined]); }}>
              <option value="">All types</option>
              {(["document", "image", "video", "audio", "archive", "code", "other"] as const).map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
            </select>
            <div className="org-sort">
              <select aria-label="Sort files" value={sort} onChange={(e) => setSort(e.target.value as FileSortKey)}>
                {([["name", "Name"], ["kind", "Type"], ["size", "Size"], ["modified", "Date modified"], ["location", "Location"], ["largest", focus === "duplicates" ? "Most space to free" : "Largest first"]] as const).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <button type="button" className="org-icon-btn" disabled={sort === "largest"} aria-label={descending ? "Sorted descending; switch to ascending" : "Sorted ascending; switch to descending"} title={descending ? "Descending" : "Ascending"}
                onClick={() => setDescending(!descending)}>
                {descending ? <ArrowDownWideNarrow size={15} aria-hidden="true" /> : <ArrowUpNarrowWide size={15} aria-hidden="true" />}
              </button>
            </div>
            <button type="button" className={`org-filter-btn${filtersOpen ? " on" : ""}`} aria-expanded={filtersOpen} aria-controls="org-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontal size={14} aria-hidden="true" /> Filters{activeFilters.length > 0 && <span className="org-badge">{activeFilters.length}</span>}
            </button>
            <span className="flex-1"></span>
            <FileViewSelector size={viewSize} onChange={setViewSize} />
            <button className="btn sm" disabled={busy} onClick={() => { void start(); }}>{folderId ? "Scan selected folder" : "Scan another folder"}</button>
          </div>
          <div id="org-filters" className={`org-filters${filtersOpen ? " open" : ""}`} hidden={!filtersOpen}>
            <label>Size from <span className="org-unit"><input type="number" min={0} aria-label="Minimum size in MB" value={minMb} onChange={(e) => { setMinMb(e.target.value); setCursors([undefined]); }} />MB</span></label>
            <label>to <span className="org-unit"><input type="number" min={0} aria-label="Maximum size in MB" value={maxMb} onChange={(e) => { setMaxMb(e.target.value); setCursors([undefined]); }} />MB</span></label>
            <label>Modified after <input type="date" value={after} onChange={(e) => { setAfter(e.target.value); setCursors([undefined]); }} /></label>
            <label>before <input type="date" value={before} onChange={(e) => { setBefore(e.target.value); setCursors([undefined]); }} /></label>
          </div>
          {focusLabel && <div key={focusLabel} className="org-focus" role="status">
            <b>{focusLabel}</b>
            {focus === "large" && <span className="org-focus-hint">Over {fmt(LARGE_FILE_BYTES)}</span>}
            <span className="org-focus-count">{listLoading ? "Updating…" : listError || focusCount === undefined ? "" :
              `Showing ${focusCount.toLocaleString()} matching ${focusCount === 1 ? "file" : "files"}${focus === "duplicates" && !narrowed && focusList.data ? ` in ${focusList.data.groupCount.toLocaleString()} ${focusList.data.groupCount === 1 ? "group" : "groups"}` : ""}${grouped && narrowed && focusList.data?.next ? " among those loaded" : ""}`}</span>
            <span className="flex-1"></span>
            {focus === "duplicates" && <button type="button" className="btn sm ghost" onClick={() => go("duplicates")}>Open Duplicates</button>}
            {focus === "organise" && <button type="button" className="btn sm ghost" onClick={() => go("categories")}>Organise by category…</button>}
            <button type="button" className="btn sm" onClick={clearContext}><X size={12} aria-hidden="true" /> Clear filter</button>
          </div>}
          <div className="org-summary">
            {!focusLabel && total !== undefined && !error && <span>{loading ? "Updating…" : `${total.toLocaleString()} ${total === 1 ? "file" : "files"}`}</span>}
            {activeFilters.map((filter) => <button type="button" key={filter.key} className="org-chip" onClick={filter.clear} aria-label={`Remove filter ${filter.label}`}>{filter.label} <X size={11} aria-hidden="true" /></button>)}
            {activeFilters.length > 1 && <button type="button" className="btn sm ghost" onClick={clearFilters}>Clear all</button>}
            <span className="flex-1"></span>
            {!listLoading && visibleItems.length > 0 && <label className="org-select-all"><input type="checkbox" checked={visibleItems.every((file) => picked.has(file.id))}
              ref={(input) => { if (input) input.indeterminate = visibleItems.some((file) => picked.has(file.id)) && !visibleItems.every((file) => picked.has(file.id)); }}
              onChange={(e) => setPicked((previous) => { const next = new Map(previous); visibleItems.forEach((file) => { if (e.target.checked) next.set(file.id, file); else next.delete(file.id); }); return next; })} /> {grouped ? "Select shown" : "Select page"}</label>}
          </div>
          <PlanStatus flow={cleanup} runningLabel={cleanupAction === "archive" ? "Archiving" : "Cleaning up"} />
          <PlanCard flow={cleanup} />
          {grouped && listError && <div className="banner err" role="alert">{listError.message} {listError.retryable !== false && <button className="btn sm" onClick={focusList.reload}>Try again</button>}</div>}
          {listLoading ? <div className={`file-grid file-grid-${viewSize} org-skeletons`} aria-label="Loading files" role="status">
            {Array.from({ length: viewSize === "small" ? 8 : 10 }, (_, index) => <div key={index} className="file-card org-skeleton"><div className="file-preview" /><div className="file-card-body"><span /><span /></div></div>)}
          </div> : listError ? null : visibleItems.length === 0 ? (
            <div className="org-empty">
              <Search size={22} strokeWidth={1.6} aria-hidden="true" />
              {narrowed
                ? <><b>No files match</b><p>Try a different name, type or filter.</p><button className="btn sm" onClick={() => { setQuery(""); setKind(""); clearFilters(); }}>Clear search and filters</button></>
                : focus === "large" ? <><b>No large files</b><p>Nothing in this folder is over {fmt(LARGE_FILE_BYTES)}.</p><button className="btn sm" onClick={clearContext}>Show all files</button></>
                : focus === "duplicates" ? <><b>No duplicate files</b><p>Check this folder for identical copies, or show all files.</p><span className="row"><button className="btn sm pri" onClick={() => go("duplicates")}>Check for duplicates</button><button className="btn sm" onClick={clearContext}>Show all files</button></span></>
                : focus === "organise" ? <><b>Nothing to organise</b><p>Every file is already in its category folder.</p><button className="btn sm" onClick={clearContext}>Show all files</button></>
                : <><b>This folder has no files</b><p>Scan another folder to browse its files.</p></>}
            </div>
          ) : grouped ? (
            <div className="org-groups">
              {focusGroups.map((group) => group.group ? <section key={group.id} className="org-group" aria-label={`${group.group.fileCount} identical copies of ${group.files[0]?.name ?? "a file"}`}>
                <header className="org-group-head">
                  <b>{group.group.fileCount.toLocaleString()} copies</b>
                  <span>{fmt(group.group.sizeBytes)} each · {fmt(group.group.recoverableBytes)} reclaimable</span>
                  <span className="org-group-reason" title={group.group.reason}>{group.group.reason}</span>
                </header>
                {fileList(group.files, (file) => file.id === group.group?.suggestedKeepId ? <span className="org-keep">Suggested to keep</span> : undefined)}
              </section> : <div key={group.id}>{fileList(group.files, (file) => {
                const to = focusList.data?.destinations.get(file.id);
                return to ? <span className="org-dest" title={to}>→ {shortPath(to)}</span> : undefined;
              })}</div>)}
              {focusList.data?.next && <button type="button" className="btn sm org-more" disabled={focusList.loadingMore} onClick={focusList.more}>{focusList.loadingMore ? "Loading…" : focus === "duplicates" ? "Show more groups" : "Show more files"}</button>}
            </div>
          ) : fileList(items)}
          {picked.size > 0 && !cleanup.plan && <div className="org-selbar" role="region" aria-label="Selected files">
            <b>{picked.size.toLocaleString()} selected</b>
            <span className="muted small">{fmt([...picked.values()].reduce((sum, file) => sum + file.sizeBytes, 0))}</span>
            {picked.size === 1 && <button className="btn sm" onClick={() => { const [file] = picked.values(); api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}>Show in {state.backend?.capabilities.fileManagerLabel ?? "file manager"}</button>}
            <span className="flex-1"></span>
            {hasCommand(state.backend?.ping, "cleanup_preview") && <>
              <select aria-label="Action for selected files" value={cleanupAction} onChange={(e) => setCleanupAction(e.target.value as CleanupAction)}>
                <option value="trash">Move to {state.backend?.capabilities.trashLabel ?? "Trash"}</option>
                <option value="moveToFolder">Move to review folder</option>
                <option value="archive">Zip into archive</option>
              </select>
              {cleanupAction === "archive" && <input type="text" aria-label="Archive name" placeholder="Archive name" value={archiveName} onChange={(e) => setArchiveName(e.target.value)} />}
              <button className="btn sm pri" disabled={cleanup.busy || !!cleanup.operationId || (cleanupAction === "archive" && !archiveName.trim())}
                onClick={() => { if (scanId) void cleanup.preview(() => api.cleanupPreview({ scanId, fileIds: [...picked.keys()], action: cleanupAction, ...(cleanupAction === "archive" ? { archiveName: archiveName.trim() } : {}) })); }}>Preview…</button>
            </>}
            <button className="btn sm" onClick={() => setPicked(new Map())}>Clear</button>
          </div>}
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
          {!grouped && <div className="row mt-2">
            <button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button>
            <span className="small muted">Page {cursors.length}</span>
            <button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button>
          </div>}
        </>
      )}
    </>
  );
}

function shortPath(path: string) {
  const separator = path.includes("\\") ? "\\" : "/";
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? `…${separator}${parts.slice(-2).join(separator)}` : path;
}

interface FocusGroup { id: string; files: FileItem[]; group?: DuplicateGroup }
interface FocusData { groups: FocusGroup[]; next?: string; planId?: string; files: number; groupCount: number; destinations: Map<string, string> }

function actionFile(action: PlannedAction): FileItem {
  return { id: action.fileId, name: action.name, path: action.from, location: [], sizeBytes: action.sizeBytes,
    fileKind: inferFileKind(action.name), isPlaceholder: false, isSymlink: false };
}

function withActions(data: FocusData, actions: PlannedAction[], next?: string): FocusData {
  const destinations = new Map(data.destinations);
  actions.forEach((action) => { if (action.to) destinations.set(action.fileId, action.to); });
  const files = [...(data.groups[0]?.files ?? []), ...actions.map(actionFile)];
  return { ...data, groups: [{ id: "organise", files }], next, destinations };
}

/** Loads duplicate groups (`duplicates_list`) or the organise preview's moves (`categorize_preview` + `plan_actions`) page by page. */
function useFocusFiles(focus: OrganizeFocus | undefined, scanId: string | undefined, revision: number) {
  const [data, setData] = useState<FocusData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const request = useRef(0);
  useEffect(() => {
    const id = ++request.current;
    setData(null);
    setError(null);
    setLoadingMore(false);
    if (!scanId || (focus !== "duplicates" && focus !== "organise")) { setLoading(false); return; }
    setLoading(true);
    const load: Promise<FocusData> = focus === "duplicates"
      ? api.duplicatesList({ scanId, limit: 50 }).then((page) => ({
        groups: page.items.map((group) => ({ id: group.groupId, files: group.files, group })), next: page.nextCursor,
        files: page.fileCount, groupCount: page.groupCount, destinations: new Map() }))
      : api.categorizePreview({ scanId }).then((plan) => withActions({ groups: [], planId: plan.planId, files: plan.actionCount, groupCount: 1, destinations: new Map() }, plan.actions, plan.nextActionsCursor));
    load.then((value) => { if (id === request.current) setData(value); })
      .catch((e: unknown) => { if (id === request.current) setError(errorOf(e)); })
      .finally(() => { if (id === request.current) setLoading(false); });
  }, [focus, scanId, revision, attempt]);
  const more = useCallback(() => {
    if (!data?.next || !scanId || loadingMore) return;
    const id = request.current;
    setLoadingMore(true);
    const load: Promise<FocusData> = focus === "duplicates"
      ? api.duplicatesList({ scanId, cursor: data.next, limit: 50 }).then((page) => ({
        ...data, groups: [...data.groups, ...page.items.map((group) => ({ id: group.groupId, files: group.files, group }))], next: page.nextCursor }))
      : api.planActions({ planId: data.planId!, cursor: data.next, limit: 200 }).then((page) => withActions(data, page.items, page.nextCursor));
    load.then((value) => { if (id === request.current) setData(value); })
      .catch((e: unknown) => { if (id === request.current) setError(errorOf(e)); })
      .finally(() => { if (id === request.current) setLoadingMore(false); });
  }, [data, focus, scanId, loadingMore]);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { data, loading, loadingMore, error, more, reload };
}
