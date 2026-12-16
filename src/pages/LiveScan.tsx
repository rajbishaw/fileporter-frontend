import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppError } from "@bindings/AppError";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { FileSortKey } from "@bindings/FileSortKey";
import { api } from "../backend/api";
import { isAppError, toAppError } from "../backend/call";
import { onBackendEvent, track } from "../backend/events";
import { forgetScan, useKnownScans } from "../backend/knownScans";
import { useScope } from "../state/scope";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, Copy, Filter, FolderInput, FolderOpen, HardDrive, Info, RefreshCw, Search, SlidersHorizontal, X, XCircle } from "lucide-react";
import type { CleanupAction } from "@bindings/CleanupAction";
import { hasCommand } from "../backend/features";
import { DupDetails, DupItem, DupItemList, StatusMark, type DupTone } from "../components/DuplicateParts";
import { cx } from "../lib/cx";
import { useOrganizeCounts } from "../backend/organizeCounts";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { PlanCard, PlanStatus, usePlanFlow } from "./LivePlan";
import { FilePreview } from "../components/FileVisuals";
import { fmt } from "../lib/format";
import { CATEGORY_LABELS, KIND_COLORS, createThumbnailLoader, fileDate, fileType, inferFileKind } from "../lib/categoryFiles";
import { FOCUS_LABELS, LARGE_FILE_BYTES, withContextSort, type OrganizeFocus, type ScanFilter } from "../lib/navigation";
import { staleScanMessages } from "../lib/scanStaleness";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { PlannedAction } from "@bindings/PlannedAction";
import { useApp } from "../state/AppContext";

function errorOf(error: unknown): AppError {
  return isAppError(error) ? error : { code: "E_INTERNAL", message: String(error), retryable: false };
}

export function LiveScan() {
  const { state, update, consumeShortcut, setScanFilter } = useApp();
  const scan = state.liveScan;
  const scope = useScope("cleanup");
  const searchRef = useRef<HTMLInputElement>(null);
  const chooseFolderRef = useRef<HTMLButtonElement>(null);
  const retryNewFolder = useRef(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const infoButtonRef = useRef<HTMLButtonElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [startError, setStartError] = useState<AppError | null>(null);
  const [query, setQuery] = useState("");
  // Kept while another Organize tab is shown (the app filter is cleared there), so this tab keeps its list.
  const heldFilter = useRef(state.scanFilter);
  if (state.page === "scan") heldFilter.current = state.scanFilter;
  const scanFilter = heldFilter.current;
  const focus = scanFilter?.focus;
  const kind: FileKind | "" = scanFilter?.kind ?? "";
  // Type, sort and Overview context live in one URL-backed filter, so they never disagree.
  const sort: FileSortKey = scanFilter?.sort ?? "name";
  const descending = !!scanFilter?.descending && sort !== "largest";
  const patchFilter = (patch: ScanFilter) => setScanFilter({ ...scanFilter, ...patch });
  const setKind = (value: FileKind | "") => patchFilter({ kind: value || undefined });
  const setSort = (value: FileSortKey) => patchFilter({ sort: value });
  const setDescending = (value: boolean) => patchFilter({ descending: value });
  const clearContext = () => patchFilter({ focus: undefined, kind: undefined });
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [items, setItems] = useState<FileItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<FileDetail | null>(null);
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
  const organise = usePlanFlow(() => { setConfirmOrganise(false); setListRevision((value) => value + 1); });
  const [confirmOrganise, setConfirmOrganise] = useState(false);

  useEffect(() => {
    if (!detail) return;
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [detail]);

  const scanId = scan.summary?.scanId;
  const scanFolderId = scan.summary?.folderId;
  useEffect(() => { setChangedFolder(null); setCursors([undefined]); }, [scanId]);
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
  const counts = useOrganizeCounts(scanId, state.backend?.ping);
  const [kindCounts, setKindCounts] = useState<Map<FileKind, number> | null>(null);
  useEffect(() => {
    if (!scanId || scan.status === "scanning") return;
    let active = true;
    api.categoriesSummary({ scanId }).then((rows) => { if (active) setKindCounts(new Map(rows.map((row) => [row.kind, row.fileCount]))); })
      .catch(() => { if (active) setKindCounts(null); });
    return () => { active = false; };
  }, [scanId, scan.status, listRevision]);
  /** Exact per-type totals of the organise plan, so counts match the "To organise" filter. */
  const [organiseKinds, setOrganiseKinds] = useState<Map<FileKind, { count: number; bytes: number; planId: string }> | null>(null);
  useEffect(() => {
    setOrganiseKinds(null);
    if (focus !== "organise" || !scanId || scan.status === "scanning") return;
    let active = true;
    const kinds = ["document", "image", "video", "audio", "archive", "code", "other"] as const;
    Promise.all(kinds.map((k) => api.categorizePreview({ scanId, kinds: [k] }).then((plan) => [k, { count: plan.actionCount, bytes: plan.totalBytes, planId: plan.planId }] as const)))
      .then((rows) => { if (active) setOrganiseKinds(new Map(rows)); })
      .catch(() => { if (active) setOrganiseKinds(null); });
    return () => { active = false; };
  }, [focus, scanId, scan.status, listRevision]);
  const typeCount = (value: FileKind) => focus === "organise" ? organiseKinds?.get(value)?.count : focus ? undefined : kindCounts?.get(value);
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [scanId]);
  const cursor = cursors[cursors.length - 1];
  useEffect(() => { setCursors([undefined]); setPicked(new Map()); setConfirmOrganise(false); }, [focus, kind]);
  useEffect(() => { setCursors([undefined]); }, [sort, descending]);
  const grouped = focus === "duplicates" || focus === "organise";
  const focusList = useFocusFiles(grouped ? focus : undefined, scan.status === "scanning" ? undefined : scanId, listRevision);
  const organiseRoot = useMemo(() => {
    const first = focusList.data?.destinations.values().next().value;
    return first ? tildeDir(tildeDirRaw(first)) : "";
  }, [focusList.data]);
  const organiseFiles = useMemo(() => (focusList.data?.groups[0]?.files ?? []).filter((file) => !kind || file.fileKind === kind), [focusList.data, kind]);
  const organiseLoaded = useMemo(() => ({ count: organiseFiles.length, bytes: organiseFiles.reduce((sum, file) => sum + file.sizeBytes, 0) }), [organiseFiles]);
  // All types: the full plan's own totals (summing per-type previews can disagree with it). One type: that type's preview.
  const organiseTotal = kind ? organiseKinds?.get(kind)
    : focusList.data?.bytes !== undefined ? { count: focusList.data.files, bytes: focusList.data.bytes } : undefined;
  const organiseFolders = useMemo(() => {
    const byFolder = new Map<string, { path: string; name: string; kind: FileKind; count: number; bytes: number }>();
    for (const file of organiseFiles) {
      const to = focusList.data?.destinations.get(file.id);
      if (!to) continue;
      const path = tildeDirRaw(to);
      const entry = byFolder.get(path) ?? { path, name: path.split(/[\\/]/).pop() || path, kind: file.fileKind, count: 0, bytes: 0 };
      entry.count++; entry.bytes += file.sizeBytes;
      byFolder.set(path, entry);
    }
    return [...byFolder.values()].sort((a, b) => b.count - a.count);
  }, [organiseFiles, focusList.data]);
  /** When this location has no large files, find indexed locations that do (e.g. Desktop indexed on its own). */
  const known = useKnownScans();
  const [largeElsewhere, setLargeElsewhere] = useState<{ folderId: string; name: string; count: number }[]>([]);
  const noLargeHere = focus === "large" && counts.large === 0;
  const otherScans = Object.values(known).filter((item) => item.scanId !== scanId).map((item) => `${item.folderId}:${item.scanId}`).join(",");
  useEffect(() => {
    setLargeElsewhere([]);
    if (!noLargeHere || !otherScans || !hasCommand(state.backend?.ping, "suggestions_list")) return;
    let active = true;
    const others = Object.values(known).filter((item) => item.scanId !== scanId);
    Promise.all(others.map((item) => api.suggestionsList({ scanId: item.scanId, limit: 1 })
      .then((page) => ({ folderId: item.folderId, name: item.folderName, count: page.totals.find((t) => t.kind === "large")?.count ?? 0 }))
      .catch(() => null)))
      .then((rows) => { if (active) setLargeElsewhere(rows.filter((row): row is { folderId: string; name: string; count: number } => !!row && row.count > 0).sort((a, b) => b.count - a.count)); });
    return () => { active = false; };
  }, [noLargeHere, otherScans, scanId, state.backend?.ping]);
  /** Runs the duplicate check for this location in place, then reloads the list. */
  const [dupCheck, setDupCheck] = useState<{ done: number; total?: number } | null>(null);
  const checkDuplicates = async () => {
    if (!scanId || dupCheck) return;
    setDupCheck({ done: 0 });
    try {
      const { operationId } = await api.duplicatesFind({ scanId });
      let stop = () => {};
      stop = track(operationId, (event) => {
        if (event.name === "op://progress") setDupCheck({ done: event.payload.completed, total: event.payload.total });
        if (event.name === "op://completed") { setDupCheck(null); setListRevision((value) => value + 1); queueMicrotask(() => stop()); }
      });
    } catch (e) { setDupCheck(null); setError(errorOf(e)); }
  };
  /** Applies the organise plan shown here — only the chosen type when a type is selected. */
  const applyOrganise = async () => {
    if (!scanId) return;
    if (!kind && focusList.data?.planId) { await organise.applyPlan(focusList.data.planId); return; }
    // Apply the same plan whose numbers are on screen; the backend rejects it (E_PLAN_STALE) if files changed since.
    const shown = kind ? organiseKinds?.get(kind)?.planId : undefined;
    if (shown) { await organise.applyPlan(shown); return; }
    try {
      const plan = await api.categorizePreview({ scanId, ...(kind ? { kinds: [kind] } : {}) });
      if (plan.needsReplaceConfirmation) { organise.setError({ code: "E_INVALID_INPUT", message: "Some moves would replace existing files. Set name clashes to “Keep both” in Settings and try again.", retryable: false } as AppError); return; }
      await organise.applyPlan(plan.planId);
    } catch (e) { organise.setError(toAppError(e)); }
  };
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
          // The backend no longer has this scan: forget it so the scope asks to index the folder again.
          forgetScan(scanId);
          update((s) => {
            if (s.liveScan.summary?.scanId !== scanId) return;
            s.liveScan.summary = null;
            s.liveScan.status = "idle";
          });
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

  /** New folder → the shared scope picker; otherwise rescans the scope's folder. Scan state lives in the scope model. */
  const start = async (chooseNewFolder = false, rescanId?: string) => {
    if (busy || scan.status === "scanning") return;
    setBusy(true);
    setError(null);
    setStartError(null);
    try {
      const folderId = rescanId ?? scan.summary?.folderId;
      retryNewFolder.current = chooseNewFolder || !folderId;
      const failure = retryNewFolder.current ? (await scope.pickFolder()).error : await scope.scan(folderId!, includeHidden);
      if (failure) { setError(failure); setStartError(failure); }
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
    try {
      await scope.cancel();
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
  const scanning = scan.status === "scanning";
  const summary = scan.summary;
  const fileManager = state.backend?.capabilities.fileManagerLabel ?? "file manager";
  const togglePick = (file: FileItem, on: boolean) => setPicked((previous) => { const next = new Map(previous); if (on) next.set(file.id, file); else next.delete(file.id); return next; });
  const openInfo = (file: FileItem, button: HTMLButtonElement) => { infoButtonRef.current = button; api.filesGetMetadata({ id: file.id }).then(setDetail).catch((e: unknown) => setError(errorOf(e))); };
  const allShown = visibleItems.length > 0 && visibleItems.every((file) => picked.has(file.id));
  const someShown = visibleItems.some((file) => picked.has(file.id));
  const selectShown = (on: boolean) => setPicked((previous) => { const next = new Map(previous); visibleItems.forEach((file) => { if (on) next.set(file.id, file); else next.delete(file.id); }); return next; });
  const preview = (file: FileItem) => <FilePreview load={loadThumbnail} file={{ id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes,
    path: displayPath(file), modifiedAt: file.modifiedAt, placeholder: file.isPlaceholder, symlink: file.isSymlink,
    thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined }} />;
  const flagsOf = (file: FileItem, extra?: ReactNode) => <>
    {extra}
    {focus !== "large" && file.sizeBytes >= LARGE_FILE_BYTES && <span className="chip err">Large</span>}
    {file.isPlaceholder && <span className="chip mute">Cloud file</span>}
    {file.isSymlink && <span className="chip mute">Link</span>}
  </>;
  const detailsOf = (file: FileItem) => <div className="scn-file-details">
    <DupDetails rows={[["Location", displayPath(file), "path"], ["Modified", fileDate(file.modifiedAt)], ["Kind", fileType(file.name)],
      ...(file.isPlaceholder ? [["Storage", "Cloud file, not downloaded"] as [string, string]] : []),
      ...(file.isSymlink ? [["Link", "Symbolic link"] as [string, string]] : [])]} />
    <div className="scn-file-actions">
      <button type="button" className="btn sm" onClick={(event) => openInfo(file, event.currentTarget)}><Info size={12} aria-hidden="true" /> More info</button>
      <button type="button" className="btn sm" onClick={() => { api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}><FolderOpen size={12} aria-hidden="true" /> Show in {fileManager}</button>
    </div>
  </div>;
  const fileRows = (files: FileItem[], describe?: (file: FileItem) => ReactNode, withHead = true) => viewSize === "large" ? (
    <DupItemList size="large">
      {files.map((file) => <DupItem key={file.id} name={file.name} selectLabel={`Select ${file.name}`} selected={picked.has(file.id)} disabled={!!cleanup.operationId}
        onSelect={(on) => togglePick(file, on)} status={<span className="scn-flags">{flagsOf(file, describe?.(file))}</span>}
        sub={<span title={file.path}>{tildeDir(file.path)}</span>} preview={preview(file)}
        size={fmt(file.sizeBytes)} date={file.modifiedAt ? fileDate(file.modifiedAt) : undefined} details={detailsOf(file)} />)}
    </DupItemList>
  ) : (
    <div className={`scn-table scn-${viewSize}`} role="table" aria-label="Files">
      {withHead && <div className="scn-tr scn-th" role="row">
        <span role="columnheader" className="scn-td-check">
          <input type="checkbox" aria-label={grouped ? "Select every file shown" : "Select every file on this page"} checked={allShown} disabled={!visibleItems.length}
            ref={(input) => { if (input) input.indeterminate = someShown && !allShown; }} onChange={(e) => selectShown(e.target.checked)} />
        </span>
        <span role="columnheader">Name</span><span role="columnheader" className="scn-td-loc">Location</span>
        <span role="columnheader" className="scn-td-size">Size</span><span role="columnheader" className="scn-td-date">Modified</span>
        <span role="columnheader" className="scn-td-flags">{focus === "organise" ? "Moves to" : "Flags"}</span><span role="columnheader" aria-label="Details" />
      </div>}
      {files.map((file) => <ScanRow key={file.id} file={file} selected={picked.has(file.id)} disabled={!!cleanup.operationId}
        onSelect={(on) => togglePick(file, on)} preview={preview(file)} location={tildeDir(file.path)}
        flags={flagsOf(file, describe?.(file))} details={detailsOf(file)} />)}
    </div>
  );
  const status: { tone: DupTone; label: string } = scanning ? { tone: "info", label: "Scanning" }
    : scan.status === "failed" ? { tone: "err", label: "Last scan failed" }
    : scan.status === "cancelled" ? { tone: "warn", label: "Scan cancelled" }
    : stale ? { tone: "warn", label: staleScanMessages(scan.summary?.changedSinceScan, changedFolder === scanFolderId).status } : { tone: "ok", label: "Up to date" };
  const focusCounts: Record<OrganizeFocus, number | undefined> = { organise: counts.organise, duplicates: counts.duplicateFiles, large: counts.large };
  const sizeFilters = activeFilters.filter((filter) => filter.key === "min" || filter.key === "max").length;
  const dateFilters = activeFilters.length - sizeFilters;
  return (
    <div className="scn-page">
      {showError && (
        <div className="scn-note err" role="alert">
          <XCircle size={14} aria-hidden="true" />
          <span><b>{showError.code === "E_INTERNAL" ? "Something unexpected went wrong." : showError.message}</b>
            {showError.code === "E_PERMISSION_DENIED" && " Check folder permissions in your system settings."}
            <span className="scn-code">{showError.code}</span></span>
          {showError.retryable && (showError === startError || showError === scan.error) && <button className="btn sm" disabled={busy || scanning} onClick={() => { void start(retryNewFolder.current); }}>Try again</button>}
        </div>
      )}

      {/* Folder bar: folder, scan status, then find / sort / view / rescan */}
      {(summary || scanning) ? <section className="scn-bar" aria-label="Folder and scan status">
        {scanning ? <div className="scn-bar-status scanning">
          <span className="spin" aria-hidden="true" />
          <span><b>Scanning{summary ? "" : "…"}</b> {(scan.progress?.filesScanned ?? 0).toLocaleString()} files · {(scan.progress?.foldersScanned ?? 0).toLocaleString()} folders so far</span>
          <div className={`scn-progress${percentage === undefined ? " indeterminate" : ""}`} role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage === undefined ? undefined : Math.round(percentage)}>
            <i style={percentage === undefined ? undefined : { width: `${percentage}%` }} />
          </div>
        </div> : <>
          <span className="scn-bar-status">
            {summary && <>Scanned {agoText(summary.finishedAt)} · {summary.filesScanned.toLocaleString()} files · {fmt(summary.totalBytes)}</>}
            {status.tone !== "ok" && <StatusMark tone={status.tone}>{status.label}</StatusMark>}
          </span>
        </>}
        <span className="flex-1" />
        {!scanning && summary && <>
          <label className="scn-search">
            <Search size={14} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Search files" placeholder="Search files…" value={query} onChange={(e) => { setQuery(e.target.value); setCursors([undefined]); }} />
          </label>
          <div className="scn-sort">
            <label className="dup-select" htmlFor="scn-sort">
              <span>Sort</span>
              <select id="scn-sort" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as FileSortKey)}>
                {([["name", "Name"], ["kind", "Type"], ["size", "Size"], ["modified", "Date modified"], ["location", "Location"], ["largest", focus === "duplicates" ? "Most space to free" : "Largest first"]] as const).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <ChevronDown size={12} aria-hidden="true" />
            </label>
            <button type="button" className="dup-ctl scn-dir" disabled={sort === "largest"} aria-label={descending ? "Sorted descending; switch to ascending" : "Sorted ascending; switch to descending"} title={descending ? "Descending" : "Ascending"}
              onClick={() => setDescending(!descending)}>
              {descending ? <ArrowDownWideNarrow size={14} aria-hidden="true" /> : <ArrowUpNarrowWide size={14} aria-hidden="true" />}
            </button>
          </div>
          <button type="button" className={cx("dup-ctl", filtersOpen && "on")} aria-expanded={filtersOpen} aria-controls="org-filters" aria-label="More filters" title="More filters" onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={13} aria-hidden="true" /> Filters{activeFilters.length > 0 && <span className="dup-count">{activeFilters.length}</span>}
          </button>
          <FileViewSelector size={viewSize} onChange={setViewSize} />
        </>}
        {scanning ? <button className="btn sm" onClick={() => { void cancel(); }}>Cancel scan</button> : <>
          {summary && <button type="button" className="btn sm scn-rescan" disabled={busy} title={`Rescan ${summary.folderName}`}
            onClick={() => { void start(false, summary.folderId); }}>
            <RefreshCw size={12} aria-hidden="true" /> Rescan</button>}
        </>}
      </section> : null}
      {!scanning && summary && stale && <div className="scn-note warn" role="status"><i className="scn-dot" aria-hidden="true" /><span>{staleScanMessages(summary.changedSinceScan, changedFolder === summary.folderId).scan}</span>
        <button className="btn sm" disabled={busy} onClick={() => { void start(false, summary.folderId); }}>Rescan</button></div>}
      {!scanning && summary && summary.skippedProtectedCount > 0 && <div className="scn-note warn" role="status">
        <Info size={14} aria-hidden="true" />
        <span>
          {summary.skippedProtected.some((path) => path.reason === "cloud") && <>Cloud storage locations were skipped so online-only files aren’t downloaded. </>}
          {summary.skippedProtected.some((path) => path.reason === "tcc" || path.reason === "permission") && <>Some protected folders need access and weren’t scanned. </>}
          {summary.skippedProtected.some((path) => path.reason === "unavailable") && <>Some folders were unavailable and weren’t scanned. </>}
          {summary.skippedProtectedCount > summary.skippedProtected.length && "Additional skipped locations aren’t listed here."}
        </span>
      </div>}
      {scan.status === "cancelled" && <div className="scn-note" role="status"><span>Scan cancelled. Your previous results are still shown.</span></div>}
      {scan.status === "failed" && !scan.error && <div className="scn-note err" role="alert"><XCircle size={14} aria-hidden="true" /><span>The scan failed. Check the application logs, then try again.</span></div>}

      {!scanning && summary && (
        <>
          <div className={cx("dup-reveal scn-filters-wrap", filtersOpen && "open")} inert={!filtersOpen}><div>
            <div id="org-filters" className="scn-filters" role="group" aria-label="More filters">
              <fieldset>
                <legend>File size{sizeFilters > 0 && <i className="scn-dot on" aria-hidden="true" />}</legend>
                <label>At least <span className="org-unit"><input type="number" min={0} aria-label="Minimum size in MB" placeholder="0" value={minMb} onChange={(e) => { setMinMb(e.target.value); setCursors([undefined]); }} />MB</span></label>
                <label>At most <span className="org-unit"><input type="number" min={0} aria-label="Maximum size in MB" placeholder="Any" value={maxMb} onChange={(e) => { setMaxMb(e.target.value); setCursors([undefined]); }} />MB</span></label>
              </fieldset>
              <fieldset>
                <legend>Date modified{dateFilters > 0 && <i className="scn-dot on" aria-hidden="true" />}</legend>
                <label>After <input type="date" aria-label="Modified after" value={after} onChange={(e) => { setAfter(e.target.value); setCursors([undefined]); }} /></label>
                <label>Before <input type="date" aria-label="Modified before" value={before} onChange={(e) => { setBefore(e.target.value); setCursors([undefined]); }} /></label>
              </fieldset>
              <fieldset>
                <legend>Next rescan</legend>
                <label><input type="checkbox" checked={includeHidden} onChange={(e) => setIncludeHidden(e.target.checked)} /> Include hidden files</label>
              </fieldset>
              <div className="scn-filter-actions">
                <button type="button" className="dup-act" disabled={!activeFilters.length} onClick={clearFilters}>Reset</button>
                <button type="button" className="btn sm" onClick={() => setFiltersOpen(false)}>Done</button>
              </div>
            </div>
          </div></div>

          {/* Categories: one row of chips; focus chips and type chips combine, All files clears both. */}
          <div className="scn-chips" role="group" aria-label="Show">
            <button type="button" className={cx("scn-chip", !focus && !kind && "on")} aria-pressed={!focus && !kind} onClick={() => { clearContext(); setCursors([undefined]); }}>
              All files<span className="scn-chip-n">{summary.filesScanned.toLocaleString()}</span></button>
            {(["organise", "duplicates", "large"] as const).map((value) => <button key={value} type="button" className={cx("scn-chip", focus === value && "on")} aria-pressed={focus === value}
              onClick={() => { setScanFilter(focus === value ? { ...scanFilter, focus: undefined } : sort === "name" && !descending ? withContextSort({ ...scanFilter, focus: value, sort: undefined }) : { ...scanFilter, focus: value }); setCursors([undefined]); }}>
              {value === "organise" ? "To organise" : value === "duplicates" ? "Duplicates" : "Large"}
              {focusCounts[value] !== undefined && <span className="scn-chip-n">{focusCounts[value]!.toLocaleString()}</span>}</button>)}
            <label className={cx("dup-select scn-type", kind && "on")} htmlFor="scn-type">
              {kind && <i className="scn-chip-dot" style={{ background: KIND_COLORS[kind] }} aria-hidden="true" />}
              <span>Type</span>
              <select id="scn-type" value={kind} onChange={(e) => { setKind(e.target.value as FileKind | ""); setCursors([undefined]); }}>
                <option value="">All types</option>
                {(["document", "image", "video", "audio", "archive", "code", "other"] as const).map((value) => {
                  const count = typeCount(value);
                  return <option key={value} value={value}>{CATEGORY_LABELS[value]}{count !== undefined ? ` (${count.toLocaleString()})` : ""}</option>;
                })}
              </select>
              <ChevronDown size={12} aria-hidden="true" />
            </label>
          </div>

          {/* Context from Overview and other pages */}
          {focus && <div key={focusLabel} className="scn-context" role="status">
            <span className="scn-context-icon" aria-hidden="true">{focus === "large" ? <HardDrive size={15} /> : focus === "duplicates" ? <Copy size={15} /> : focus === "organise" ? <FolderInput size={15} /> : <Filter size={15} />}</span>
            <div className="scn-context-text">
              <b>{focus === "organise" ? "Files needing organisation" : focusLabel}{focus && kind ? ` · ${CATEGORY_LABELS[kind]}` : ""}</b>
              {focus === "organise" && organiseFolders.length > 0 && !listLoading ? <span className="org-into" title="Files keep their names. If a name is taken, both copies are kept. Undo any time from History & Undo.">
                {organiseTotal ? <>{organiseTotal.count.toLocaleString()} {organiseTotal.count === 1 ? "file" : "files"} · {fmt(organiseTotal.bytes)}</> : <>{organiseLoaded.count.toLocaleString()}{focusList.data?.next ? "+" : ""} {organiseLoaded.count === 1 ? "file" : "files"} · {fmt(organiseLoaded.bytes)}</>}<span className="org-into-arrow" aria-label="move to">→</span>
                {organiseFolders.map((folder) => <span key={folder.path} className="org-into-folder"><i style={{ background: KIND_COLORS[folder.kind] }} aria-hidden="true" />{organiseRoot && organiseRoot !== "~" ? `${organiseRoot}/` : "~/"}{folder.name}</span>)}
              </span> :
              <span>{listLoading ? "Updating…" : listError || focusCount === undefined ? "" :
                focus === "organise" && !narrowed ? `${focusCount.toLocaleString()} ${focusCount === 1 ? "file" : "files"} could be sorted into category folders.`
                : focus === "large" ? `${focusCount.toLocaleString()} ${focusCount === 1 ? "file is" : "files are"} over ${fmt(LARGE_FILE_BYTES)}.`
                : `Showing ${focusCount.toLocaleString()} matching ${focusCount === 1 ? "file" : "files"}${focus === "duplicates" && !narrowed && focusList.data ? ` in ${focusList.data.groupCount.toLocaleString()} ${focusList.data.groupCount === 1 ? "group" : "groups"}` : ""}${grouped && narrowed && focusList.data?.next ? " among those loaded" : ""}.`}</span>}
            </div>
            {focus === "organise" && !!focusCount && !organise.operationId && (confirmOrganise
              ? <span className="row scn-confirm"><span>Move {kind ? `${(organiseKinds?.get(kind)?.count ?? focusCount).toLocaleString()} ${CATEGORY_LABELS[kind].toLowerCase()}` : `${focusCount.toLocaleString()} files`}?</span>
                <button type="button" className="btn sm pri" disabled={organise.busy} onClick={() => { void applyOrganise(); }}>{organise.busy ? "Starting…" : "Move files"}</button>
                <button type="button" className="btn sm" onClick={() => setConfirmOrganise(false)}>Cancel</button></span>
              : <button type="button" className="btn sm pri" onClick={() => setConfirmOrganise(true)}>Apply changes</button>)}
            <button type="button" className="dup-act" onClick={clearContext}><X size={12} aria-hidden="true" /> Clear filter</button>
          </div>}
          <PlanStatus flow={organise} runningLabel="Organising" />

          {/* 3. File browser */}
          {(activeFilters.length > 0 || (viewSize === "large" && visibleItems.length > 0 && !listLoading)) && <div className="scn-results">
            {viewSize === "large" && !listLoading && visibleItems.length > 0 && <label className="scn-select-all"><input type="checkbox" checked={allShown}
              ref={(input) => { if (input) input.indeterminate = someShown && !allShown; }} onChange={(e) => selectShown(e.target.checked)} /> Select all</label>}
            {activeFilters.map((filter) => <button type="button" key={filter.key} className="org-chip" onClick={filter.clear} aria-label={`Remove filter ${filter.label}`}>{filter.label} <X size={11} aria-hidden="true" /></button>)}
            {activeFilters.length > 0 && <button type="button" className="dup-act" onClick={clearFilters}>Clear all</button>}
          </div>}
          <PlanStatus flow={cleanup} runningLabel={cleanupAction === "archive" ? "Archiving" : "Cleaning up"} />
          <PlanCard flow={cleanup} />
          {grouped && listError && <div className="scn-note err" role="alert"><XCircle size={14} aria-hidden="true" /><span>{listError.message}</span>{listError.retryable !== false && <button className="btn sm" onClick={focusList.reload}>Try again</button>}</div>}
          {listLoading ? <div className={`dupi-list dupi-${viewSize} scn-skeletons`} aria-label="Loading files" role="status">
            {Array.from({ length: viewSize === "small" ? 10 : 8 }, (_, index) => <div key={index} className="dupi scn-skeleton"><span className="dupi-main"><span className="dupi-thumb" /><span className="dupi-text"><span /><span /></span></span></div>)}
          </div> : listError ? null : visibleItems.length === 0 ? (
            <div className="scn-empty">
              <Search size={20} strokeWidth={1.6} aria-hidden="true" />
              {narrowed
                ? <><b>{query && !kind && !activeFilters.length ? `No files named “${query}”` : "No files match"}</b><p>Try a different name, file type or filter.</p><button className="btn sm" onClick={() => { setQuery(""); setKind(""); clearFilters(); }}>Clear search and filters</button></>
                : focus === "large" ? <><b>No large files</b><p>Nothing in this folder is over {fmt(LARGE_FILE_BYTES)}.</p>
                  {largeElsewhere.length > 0 && <span className="row scn-elsewhere">{largeElsewhere.slice(0, 3).map((item) => <button key={item.folderId} type="button" className="btn sm pri" onClick={() => scope.showLocation(item.folderId)}>{item.count.toLocaleString()} in {item.name} · Show</button>)}</span>}
                  {largeElsewhere.length > 0 && <p className="small muted">macOS can keep FilePorter out of Desktop, Documents and Pictures inside your home folder. Allow Full Disk Access in System Settings → Privacy &amp; Security, then rescan.</p>}
                  <button className="btn sm" onClick={clearContext}>Show all files</button></>
                : focus === "duplicates" ? <><b>No duplicate files</b><p>Check this folder for identical copies, or show all files.</p><span className="row"><button className="btn sm pri" disabled={!!dupCheck} onClick={() => { void checkDuplicates(); }}>{dupCheck ? `Checking${dupCheck.total ? ` ${Math.round((dupCheck.done / dupCheck.total) * 100)}%` : ""}…` : "Check for duplicates"}</button><button className="btn sm" onClick={clearContext}>Show all files</button></span></>
                : focus === "organise" ? <><b>Nothing to organise</b><p>Every file is already in its category folder.</p><button className="btn sm" onClick={clearContext}>Show all files</button></>
                : <><b>This folder has no files</b><p>Choose another folder to browse its files.</p></>}
            </div>
          ) : grouped ? (
            <div className="org-groups">
              {focusGroups.map((group, groupIndex) => group.group ? <section key={group.id} className="scn-group" aria-label={`${group.group.fileCount} identical copies of ${group.files[0]?.name ?? "a file"}`}>
                <header className="scn-group-head">
                  <b>{group.group.fileCount.toLocaleString()} copies</b>
                  <span>{fmt(group.group.sizeBytes)} each · {fmt(group.group.recoverableBytes)} reclaimable</span>
                  <span className="org-group-reason" title={group.group.reason}>{group.group.reason}</span>
                </header>
                {fileRows(group.files, (file) => file.id === group.group?.suggestedKeepId ? <span className="chip ok">Keep</span> : <span className="chip err">Duplicate</span>, groupIndex === 0)}
              </section> : <div key={group.id} className="scn-list">{fileRows(group.files, (file) => {
                const to = focusList.data?.destinations.get(file.id);
                return to ? <span className="org-moveto" title={to}><FolderOpen size={13} aria-hidden="true" /><span>{tildeDir(to)}</span></span> : <span className="chip info">To organise</span>;
              })}</div>)}
              {focusList.data?.next && <button type="button" className="btn sm org-more" disabled={focusList.loadingMore} onClick={focusList.more}>{focusList.loadingMore ? "Loading…" : focus === "duplicates" ? "Show more groups" : "Show more files"}</button>}
            </div>
          ) : <div className="scn-list">{fileRows(items)}</div>}
          {picked.size > 0 && !cleanup.plan && <div className="org-selbar scn-selbar" role="region" aria-label="Selected files">
            <b>{picked.size.toLocaleString()} selected</b>
            <span className="muted small">{fmt([...picked.values()].reduce((sum, file) => sum + file.sizeBytes, 0))}</span>
            {picked.size === 1 && <button className="dup-act" onClick={() => { const [file] = picked.values(); api.filesReveal({ id: file.id }).catch((e: unknown) => setError(errorOf(e))); }}>Show in {fileManager}</button>}
            <span className="flex-1"></span>
            {hasCommand(state.backend?.ping, "cleanup_preview") && <>
              <label className="dup-select" htmlFor="scn-action">
                <select id="scn-action" aria-label="Action for selected files" value={cleanupAction} onChange={(e) => setCleanupAction(e.target.value as CleanupAction)}>
                  <option value="trash">Move to {state.backend?.capabilities.trashLabel ?? "Trash"}</option>
                  <option value="moveToFolder">Move to review folder</option>
                  <option value="archive">Zip into archive</option>
                </select>
                <ChevronDown size={12} aria-hidden="true" />
              </label>
              {cleanupAction === "archive" && <input type="text" aria-label="Archive name" placeholder="Archive name" value={archiveName} onChange={(e) => setArchiveName(e.target.value)} />}
              <button className="btn sm pri" disabled={cleanup.busy || !!cleanup.operationId || (cleanupAction === "archive" && !archiveName.trim())}
                onClick={() => { if (scanId) void cleanup.preview(() => api.cleanupPreview({ scanId, fileIds: [...picked.keys()], action: cleanupAction, ...(cleanupAction === "archive" ? { archiveName: archiveName.trim() } : {}) })); }}>Preview…</button>
            </>}
            <button className="dup-act" onClick={() => setPicked(new Map())}>Clear</button>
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
          {!grouped && (cursors.length > 1 || nextCursor) && <div className="scn-pager">
            <button className="dup-ctl" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button>
            <span className="small muted">Page {cursors.length}</span>
            <button className="dup-ctl" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button>
          </div>}
        </>
      )}
    </div>
  );
}

/** Parent folder of a path, unchanged otherwise. */
function tildeDirRaw(path: string) {
  const separator = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  return path.slice(0, path.lastIndexOf(separator)) || separator;
}

/** Parent folder of a path, with the home folder shown as ~ (e.g. ~/Downloads/Work). */
function tildeDir(path: string) {
  const separator = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  const dir = path.slice(0, path.lastIndexOf(separator)) || separator;
  return dir.replace(/^\/Users\/[^/]+|^\/home\/[^/]+|^[A-Za-z]:\\Users\\[^\\]+/, "~");
}

function agoText(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : new Date(iso).toLocaleDateString();
}

/** One file as a table row: select, icon/thumbnail and name, location, size, modified, flags, details. */
function ScanRow({ file, selected, disabled, onSelect, preview, location, flags, details }: {
  file: FileItem; selected: boolean; disabled: boolean; onSelect: (on: boolean) => void;
  preview: ReactNode; location: string; flags: ReactNode; details: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <div className={cx("scn-tr", selected && "selected")} role="row">
    <span className="scn-td-check" role="cell"><input type="checkbox" aria-label={`Select ${file.name}`} checked={selected} disabled={disabled} onChange={(e) => onSelect(e.target.checked)} /></span>
    <span className="scn-td-name" role="cell"><span className="scn-icon">{preview}</span><span className="scn-name" title={file.name}>{file.name}</span></span>
    <span className="scn-td-loc" role="cell" title={file.path}>{location}</span>
    <span className="scn-td-size" role="cell">{fmt(file.sizeBytes)}</span>
    <span className="scn-td-date" role="cell">{file.modifiedAt ? fileDate(file.modifiedAt) : "—"}</span>
    <span className="scn-td-flags scn-flags" role="cell">{flags}</span>
    <span role="cell"><button type="button" className="dupi-more" aria-label={`Details for ${file.name}`} title="Details" aria-expanded={open} onClick={() => setOpen(!open)}><Info size={14} aria-hidden="true" /></button></span>
    <div className={cx("dup-reveal scn-tr-details", open && "open")} inert={!open}><div>{details}</div></div>
  </div>;
}

interface FocusGroup { id: string; files: FileItem[]; group?: DuplicateGroup }
interface FocusData { groups: FocusGroup[]; next?: string; planId?: string; files: number; bytes?: number; groupCount: number; destinations: Map<string, string> }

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
      : api.categorizePreview({ scanId }).then((plan) => withActions({ groups: [], planId: plan.planId, files: plan.actionCount, bytes: plan.totalBytes, groupCount: 1, destinations: new Map() }, plan.actions, plan.nextActionsCursor));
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
