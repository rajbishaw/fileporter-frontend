import { useCallback, useEffect, useRef, useState } from "react";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { DuplicatesPage } from "@bindings/DuplicatesPage";
import type { OpProgress } from "@bindings/OpProgress";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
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
  const [loading, setLoading] = useState(true);
  // Groups load 50 at a time (most space to free first); totals cover all.
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);
  const [totals, setTotals] = useState<Omit<DuplicatesPage, "items" | "nextCursor"> | null>(null);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [defaultAction, setDefaultAction] = useState<DuplicateAction>("trash");
  const [finding, setFinding] = useState<string | null>(null);
  const [findProgress, setFindProgress] = useState<OpProgress | null>(null);
  const [findDetail, setFindDetail] = useState<string | null>(null);
  const flow = usePlanFlow(() => { if (scan) refresh(scan.scanId).catch((e: unknown) => setError(toAppError(e))); });
  const { setError } = flow;
  // Bumped by refresh, so a "show more" that was in flight is dropped.
  const generation = useRef(0);
  const moreInFlight = useRef(false);
  const trashLabel = state.backend?.capabilities.trashLabel ?? "Trash";

  const select = (next: DuplicateGroup[], prev: Record<string, boolean>) => {
    const out: Record<string, boolean> = { ...prev };
    for (const g of next) for (const f of g.files) out[f.id] = prev[f.id] ?? f.id !== g.suggestedKeepId;
    return out;
  };

  const refresh = useCallback(async (scanId: string) => {
    const gen = ++generation.current;
    const page = await api.duplicatesList({ scanId, limit: 50 });
    if (gen !== generation.current) return;
    setGroups(page.items);
    setTotals({ groupCount: page.groupCount, fileCount: page.fileCount, recoverableBytes: page.recoverableBytes });
    setNextCursor(page.nextCursor);
    setSelected(() => select(page.items, {}));
  }, []);

  const loadMore = async () => {
    if (!scan || !nextCursor || moreInFlight.current) return;
    moreInFlight.current = true;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await api.duplicatesList({ scanId: scan.scanId, cursor: nextCursor, limit: 50 });
      if (gen !== generation.current) return;
      setGroups((prev) => [...(prev ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
      setSelected((prev) => select(page.items, prev));
    } catch (e) {
      setError(toAppError(e));
    } finally {
      moreInFlight.current = false;
      setLoadingMore(false);
    }
  };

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
  // Copies not listed (groups over 50 files) are always kept.
  const wholeGroup = (groups ?? []).some((g) => g.files.length === g.fileCount && g.files.every((f) => selected[f.id]));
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
          <span className="muted">· {totals && `${totals.fileCount} files · up to ${fmt(totals.recoverableBytes)} to free · `}{chosen.length} copies selected in the {groups.length} shown · frees {fmt(frees)}</span>
          <span className="flex-1"></span>
          <button className="btn sm" disabled={busy} onClick={() => pick((g, id) => id !== g.suggestedKeepId)}>Select suggested</button>
          <button className="btn sm" disabled={busy} onClick={() => pick(() => false)}>Clear</button>
          <button className="btn sm" disabled={busy} onClick={() => { void find(scan); }}>Check again</button>
          <button className={`btn ${defaultAction === "moveToReview" ? "pri" : ""}`} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("moveToReview"); }}>Move to review folder…</button>
          <button className={`btn ${defaultAction === "trash" ? "pri" : ""}`} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("trash"); }}>Move {chosen.length} to {trashLabel}…</button>
        </div>
        {wholeGroup && <div className="banner warn">Keep at least one copy in each group. FilePorter won’t remove the last copy of a file.</div>}
        <PlanCard flow={flow} />
        {groups.map((g) => {
          const hidden = g.fileCount - g.files.length;
          const kept = g.files.filter((f) => !selected[f.id]).length + hidden;
          const files = g.files; // the suggested copy comes first
          return (
            <div className="dupg" key={g.groupId}>
              <div className="hd"><b>{files[0].name}</b><span className="muted small">{g.fileCount} copies · {fmt(g.sizeBytes)} each · checksum {g.contentHash.slice(0, 12)}…</span><span className="flex-1"></span>{kept === 0 ? <span className="chip err">At least one copy must be kept</span> : <span className="chip ok">Keeping {kept}</span>}</div>
              {files.map((f) => (
                <label key={f.id}>
                  <input type="checkbox" checked={!!selected[f.id]} disabled={busy} onChange={(e) => { const on = e.target.checked; setSelected((prev) => ({ ...prev, [f.id]: on })); flow.setPlan(null); setError(null); }} />{" "}
                  <span className="flex-1">{f.name} {f.id === g.suggestedKeepId && <span className="chip info">oldest – suggested keep</span>}</span>
                  <span className="path">{[scan.folderName, ...f.location].join(" › ")}</span>
                  <span className="muted small w-[90px] text-right">{f.modifiedAt ? f.modifiedAt.slice(0, 10) : "—"}</span>
                </label>
              ))}
              {hidden > 0 && <p className="small muted">{hidden} more {hidden === 1 ? "copy isn’t" : "copies aren’t"} listed and will be kept.</p>}
            </div>
          );
        })}
        {nextCursor && <div className="row mt-2"><span className="small muted">Showing {groups.length} of {totals?.groupCount ?? "?"} groups, most space to free first.</span><button className="btn" disabled={loadingMore} onClick={() => { void loadMore(); }}>{loadingMore ? "Loading…" : "Show 50 more groups"}</button></div>}
      </>}
    </>
  );
}
