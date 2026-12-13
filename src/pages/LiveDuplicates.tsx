import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { ContextCount } from "@bindings/ContextCount";
import type { OpProgress } from "@bindings/OpProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { FileListView } from "../components/FileListView";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { createThumbnailLoader } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { PlanCard, PlanStatus, usePlanFlow } from "./LivePlan";

// The backend says whether a scan was checked (`checked`, kept across
// restarts). This local list is only a fallback for an older backend.
const CHECKED_KEY = "fileporter.dupesChecked";
const checkedScans = (): string[] => {
  try { return JSON.parse(localStorage.getItem(CHECKED_KEY) ?? "[]") as string[]; } catch { return []; }
};
const GROUPS_PAGE = 50;
// Default view: the user's own files of 64 KB or more (backend default).
// "Show all" adds copies inside code projects, dependency folders and tiny files.
const ALL_GROUPS = { contexts: ["user", "project", "dependency"] as ContextCount["context"][], minSizeBytes: 0 };
const CONFIDENCE: Record<DuplicateGroup["confidence"], [string, string]> = {
  safe: ["ok", "Safe to remove"],
  review: ["warn", "Check first"],
  keep: ["info", "Part of a project – keep"],
};
const markChecked = (scanId: string) =>
  localStorage.setItem(CHECKED_KEY, JSON.stringify([scanId, ...checkedScans().filter((id) => id !== scanId)].slice(0, 20)));

export function LiveDuplicates() {
  const { state, go } = useApp();
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [viewSize, setViewSize] = useFileViewSize();
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [scan?.scanId]);
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);
  // Groups load a page at a time: a big folder can have tens of thousands.
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [totals, setTotals] = useState<{ groupCount: number; fileCount: number; recoverableBytes: number; contextCounts: ContextCount[]; smallGroupCount: number } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const showAllRef = useRef(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [defaultAction, setDefaultAction] = useState<DuplicateAction>("trash");
  const [finding, setFinding] = useState<string | null>(null);
  const [findProgress, setFindProgress] = useState<OpProgress | null>(null);
  const [findDetail, setFindDetail] = useState<string | null>(null);
  const flow = usePlanFlow(() => { if (scan) refresh(scan.scanId).catch((e: unknown) => setError(toAppError(e))); });
  const { setError } = flow;
  const trashLabel = state.backend?.capabilities.trashLabel ?? "Trash";

  const select = (next: DuplicateGroup[], prev: Record<string, boolean>) => {
    const out: Record<string, boolean> = { ...prev };
    // Pre-tick extra copies only where the backend is confident (never the kept copy).
    for (const g of next) for (const f of g.files) out[f.id] = prev[f.id] ?? (g.preselect && f.id !== g.suggestedKeepId);
    return out;
  };

  const refresh = useCallback(async (scanId: string): Promise<boolean> => {
    const first = await api.duplicatesList({ scanId, limit: GROUPS_PAGE, ...(showAllRef.current ? ALL_GROUPS : {}) });
    const checked = first.checked ?? checkedScans().includes(scanId);
    setGroups(checked ? first.items : null);
    setNextCursor(first.nextCursor);
    setTotals({
      groupCount: first.groupCount,
      fileCount: first.fileCount,
      recoverableBytes: first.recoverableBytes,
      contextCounts: first.contextCounts ?? [],
      smallGroupCount: first.smallGroupCount ?? 0,
    });
    setSelected(() => select(first.items, {}));
    return checked;
  }, []);

  const loadMore = async () => {
    if (!scan || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.duplicatesList({ scanId: scan.scanId, cursor: nextCursor, limit: GROUPS_PAGE, ...(showAllRef.current ? ALL_GROUPS : {}) });
      setGroups((prev) => [...(prev ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
      setSelected((prev) => select(page.items, prev));
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  // The running check's event subscription: dropped on unmount (the check
  // itself keeps running in the backend and is picked up again on return).
  const stopTracking = useRef<() => void>(() => {});
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stopTracking.current(); stopTracking.current = () => {}; };
  }, []);

  // Show a running check (started here, earlier, or after a rescan) and refresh when it ends.
  const follow = useCallback((s: ScanSummary, operationId: string, progress?: OpProgress) => {
    stopTracking.current();
    setFinding(operationId);
    setFindProgress(progress ?? null);
    let stop = () => {};
    stop = track(operationId, (event) => {
      if (event.name === "op://progress") setFindProgress(event.payload);
      if (event.name === "op://completed") {
        setFinding(null);
        setFindProgress(null);
        setFindDetail(event.payload.detail);
        if (event.payload.status === "completed") {
          markChecked(s.scanId);
          refresh(s.scanId).catch((e: unknown) => setError(toAppError(e)));
        }
        queueMicrotask(() => stop());
      }
    });
    stopTracking.current = () => stop();
  }, [refresh, setError]);

  // The backend joins a check already running for this scan instead of starting another.
  const find = useCallback(async (s: ScanSummary) => {
    setError(null);
    setFindDetail(null);
    try {
      const { operationId } = await api.duplicatesFind({ scanId: s.scanId });
      if (mounted.current) follow(s, operationId);
    } catch (e) {
      setError(toAppError(e));
    }
  }, [follow, setError]);

  useEffect(() => {
    let active = true;
    Promise.all([api.scansLatest(), api.settingsGet()]).then(async ([summary, settings]) => {
      if (!active) return;
      setScan(summary);
      setDefaultAction(settings.defaultDuplicateAction);
      if (!summary) return;
      // A check may already be running (left this screen mid-check, or the
      // automatic re-check after a rescan): follow it rather than start one.
      const [running, checked] = await Promise.all([
        api.duplicatesCheckStatus({ scanId: summary.scanId }).catch(() => null),
        refresh(summary.scanId),
      ]);
      if (!active) return;
      if (running) follow(summary, running.operationId, running.progress);
      else if (!checked) void find(summary);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [find, follow, refresh, setError]);

  const toggleAll = (on: boolean) => {
    if (!scan) return;
    showAllRef.current = on;
    setShowAll(on);
    flow.setPlan(null);
    refresh(scan.scanId).catch((e: unknown) => setError(toAppError(e)));
  };
  const hiddenProject = (totals?.contextCounts ?? [])
    .filter((c) => c.context !== "user")
    .reduce((a, c) => a + c.groupCount, 0);
  const hiddenSmall = totals?.smallGroupCount ?? 0;

  if (loading) return <p>Loading duplicates…</p>;
  if (!scan) return <div className="empty">Scan a folder before looking for duplicates. <button className="btn" onClick={() => go("scan")}>Scan a folder</button></div>;

  const all = (groups ?? []).flatMap((g) => g.files);
  const chosen = all.filter((f) => selected[f.id]);
  const frees = chosen.reduce((a, f) => a + f.sizeBytes, 0);
  const wholeGroup = (groups ?? []).some((g) =>
    g.files.filter((f) => selected[f.id]).length >= g.fileCount);
  const busy = flow.busy || !!flow.operationId || !!finding;
  const preview = (action: DuplicateAction) =>
    flow.preview(() => api.duplicatesPreview({ scanId: scan.scanId, fileIds: chosen.map((f) => f.id), action }));
  const pick = (v: (g: DuplicateGroup, id: string) => boolean) => {
    const out: Record<string, boolean> = {};
    for (const g of groups ?? []) for (const f of g.files) out[f.id] = v(g, f.id);
    setSelected(out);
    setError(null);
    flow.setPlan(null);
  };

  return (
    <>
      <PlanStatus flow={flow} runningLabel="Removing duplicates" />
      {finding && <div className="card mb-3"><span className="spin"></span> Comparing file contents in {scan.folderName}… {findProgress && `${findProgress.completed}${findProgress.total !== undefined ? ` of ${findProgress.total}` : ""} files`} <button className="btn sm" onClick={() => { api.operationCancel({ operationId: finding }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      {findDetail && !finding && <div className="banner ok" role="status">{findDetail}</div>}
      {groups !== null && !finding && !showAll && (hiddenProject > 0 || hiddenSmall > 0) && <div className="banner" role="status">
        Hidden: {hiddenProject > 0 && `${hiddenProject.toLocaleString()} groups inside code projects and dependency folders (they belong to their projects and usually must stay)`}{hiddenProject > 0 && hiddenSmall > 0 && " and "}{hiddenSmall > 0 && `${hiddenSmall.toLocaleString()} groups of small files under 64 KB`}.{" "}
        <button className="btn sm" onClick={() => toggleAll(true)}>Show all</button>
      </div>}
      {groups !== null && !finding && showAll && <div className="banner" role="status">Showing every group, including project and dependency files. <button className="btn sm" onClick={() => toggleAll(false)}>Show only my files</button></div>}
      {groups === null && !finding && <div className="empty">Duplicates haven’t been checked for this scan. <button className="btn pri" onClick={() => { void find(scan); }}>Check for duplicates</button></div>}
      {groups !== null && !groups.length && !finding && <div className="empty">🎉 No duplicates in {scan.folderName}. <button className="btn" onClick={() => { void find(scan); }}>Check again</button></div>}
      {!!groups?.length && <>
        <div className="card row mb-3">
          <b>{totals?.groupCount ?? groups.length} {(totals?.groupCount ?? groups.length) === 1 ? "group" : "groups"}</b>
          <span className="muted">· {totals && `${totals.fileCount} files · up to ${fmt(totals.recoverableBytes)} to free · `}{chosen.length} copies selected{nextCursor ? ` in the ${groups.length} groups shown` : ""} · frees {fmt(frees)}</span>
          <span className="flex-1"></span>
          <button className="btn sm" disabled={busy} onClick={() => pick((g, id) => id !== g.suggestedKeepId)}>Select suggested</button>
          <button className="btn sm" disabled={busy} onClick={() => pick(() => false)}>Clear</button>
          <button className="btn sm" disabled={busy} onClick={() => { void find(scan); }}>Check again</button>
          <button className={`btn ${defaultAction === "moveToReview" ? "pri" : ""}`} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("moveToReview"); }}>Review move to folder…</button>
          <button className={`btn ${defaultAction === "trash" ? "pri" : ""}`} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("trash"); }}>Review {chosen.length} for {trashLabel}…</button>
        </div>
        {flow.busy && !flow.plan && !flow.operationId && <div className="banner" role="status">Preparing the review… No files have been moved.</div>}
        {wholeGroup && <div className="banner warn">Keep at least one copy in each group. FilePorter won’t remove the last copy of a file.</div>}
        <PlanCard flow={flow} />
        <FileViewSelector size={viewSize} onChange={setViewSize} />
        {groups.map((g) => {
          const count = g.fileCount;
          const kept = count - g.files.filter((f) => selected[f.id]).length;
          const files = g.files; // the suggested copy comes first
          // Every copy has the same content: one thumbnail serves the whole group.
          const previewable = (f: (typeof files)[number]) => ["image", "video", "document"].includes(f.fileKind) && !f.isPlaceholder && !f.isSymlink;
          const groupThumb = files.find(previewable)?.id;
          return (
            <div className="dupg" key={g.groupId}>
              <div className="hd"><b>{files[0].name}</b><span className={`chip ${CONFIDENCE[g.confidence][0]}`}>{CONFIDENCE[g.confidence][1]}</span><span className="muted small">{g.reason} · {count} copies{count > files.length && ` (showing ${files.length})`} · {fmt(g.sizeBytes)} each · checksum {g.contentHash.slice(0, 12)}…</span><span className="flex-1"></span>{kept === 0 ? <span className="chip err">At least one copy must be kept</span> : <span className="chip ok">Keeping {kept}</span>}</div>
              <FileListView selector={false} revision={scan.scanId} load={loadThumbnail} items={files.map((f) => ({
                file: { id: f.id, name: f.name, kind: f.fileKind, size: f.sizeBytes,
                  path: [scan.folderName, ...f.location].join(" › "), modifiedAt: f.modifiedAt,
                  placeholder: f.isPlaceholder, symlink: f.isSymlink,
                  thumbnailId: previewable(f) ? groupThumb : undefined },
                selected: !!selected[f.id], selectionDisabled: busy,
                onSelect: (on) => { setSelected((prev) => ({ ...prev, [f.id]: on })); flow.setPlan(null); setError(null); },
                description: f.id === g.suggestedKeepId ? <span className="chip info">oldest – suggested keep</span> : undefined,
              }))} />
            </div>
          );
        })}
        {nextCursor && <div className="row mb-3">
          <span className="muted small">Showing {groups.length} of {totals?.groupCount ?? groups.length} groups, most space first.</span>
          <button className="btn" disabled={loadingMore} onClick={() => { void loadMore(); }}>{loadingMore ? "Loading…" : `Show ${Math.min(GROUPS_PAGE, (totals?.groupCount ?? 0) - groups.length) || GROUPS_PAGE} more groups`}</button>
        </div>}
      </>}
    </>
  );
}
