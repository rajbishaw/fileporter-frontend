import { useCallback, useEffect, useMemo, useState } from "react";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { OpProgress } from "@bindings/OpProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { collectPages } from "../backend/paging";
import { FileListView } from "../components/FileListView";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { createThumbnailLoader } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { PlanCard, PlanStatus, usePlanFlow } from "./LivePlan";

// duplicates_list is empty until duplicates_find has run for a scan, so
// remember which scans were checked (a new scan needs a new check).
const CHECKED_KEY = "fileporter.dupesChecked";
const checkedScans = (): string[] => {
  try { return JSON.parse(localStorage.getItem(CHECKED_KEY) ?? "[]") as string[]; } catch { return []; }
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
  const [totals, setTotals] = useState<{ groupCount: number; fileCount: number; recoverableBytes: number } | null>(null);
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
    for (const g of next) for (const f of g.files) out[f.id] = prev[f.id] ?? f.id !== g.suggestedKeepId;
    return out;
  };

  const refresh = useCallback(async (scanId: string) => {
    const first = await api.duplicatesList({ scanId, limit: 200 });
    const next = await collectPages(first, (cursor) => api.duplicatesList({ scanId, cursor, limit: 200 }));
    setGroups(next);
    setTotals({
      groupCount: first.groupCount,
      fileCount: first.fileCount,
      recoverableBytes: first.recoverableBytes,
    });
    setSelected(() => select(next, {}));
  }, []);

  const find = useCallback(async (s: ScanSummary) => {
    setError(null);
    setFindDetail(null);
    try {
      const { operationId } = await api.duplicatesFind({ scanId: s.scanId });
      setFinding(operationId);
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
    } catch (e) {
      setError(toAppError(e));
    }
  }, [refresh, setError]);

  useEffect(() => {
    let active = true;
    Promise.all([api.scansLatest(), api.settingsGet()]).then(async ([summary, settings]) => {
      if (!active) return;
      setScan(summary);
      setDefaultAction(settings.defaultDuplicateAction);
      if (!summary) return;
      if (checkedScans().includes(summary.scanId)) await refresh(summary.scanId);
      else void find(summary);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [find, refresh, setError]);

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
      {groups === null && !finding && <div className="empty">Duplicates haven’t been checked for this scan. <button className="btn pri" onClick={() => { void find(scan); }}>Check for duplicates</button></div>}
      {groups !== null && !groups.length && !finding && <div className="empty">🎉 No duplicates in {scan.folderName}. <button className="btn" onClick={() => { void find(scan); }}>Check again</button></div>}
      {!!groups?.length && <>
        <div className="card row mb-3">
          <b>{totals?.groupCount ?? groups.length} {(totals?.groupCount ?? groups.length) === 1 ? "group" : "groups"}</b>
          <span className="muted">· {totals && `${totals.fileCount} files · up to ${fmt(totals.recoverableBytes)} to free · `}{chosen.length} copies selected · frees {fmt(frees)}</span>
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
          return (
            <div className="dupg" key={g.groupId}>
              <div className="hd"><b>{files[0].name}</b><span className="muted small">{count} copies{count > files.length && ` (showing ${files.length})`} · {fmt(g.sizeBytes)} each · checksum {g.contentHash.slice(0, 12)}…</span><span className="flex-1"></span>{kept === 0 ? <span className="chip err">At least one copy must be kept</span> : <span className="chip ok">Keeping {kept}</span>}</div>
              <FileListView selector={false} revision={scan.scanId} load={loadThumbnail} items={files.map((f) => ({
                file: { id: f.id, name: f.name, kind: f.fileKind, size: f.sizeBytes,
                  path: [scan.folderName, ...f.location].join(" › "), modifiedAt: f.modifiedAt,
                  placeholder: f.isPlaceholder, symlink: f.isSymlink,
                  thumbnailId: ["image", "video", "document"].includes(f.fileKind) && !f.isPlaceholder && !f.isSymlink ? f.id : undefined },
                selected: !!selected[f.id], selectionDisabled: busy,
                onSelect: (on) => { setSelected((prev) => ({ ...prev, [f.id]: on })); flow.setPlan(null); setError(null); },
                description: f.id === g.suggestedKeepId ? <span className="chip info">oldest – suggested keep</span> : undefined,
              }))} />
            </div>
          );
        })}
      </>}
    </>
  );
}
