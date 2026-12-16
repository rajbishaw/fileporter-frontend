import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, FolderInput, ListTree, Search, Trash2, Undo2, Wand2, X, XCircle, type LucideIcon } from "lucide-react";
import { RowMenu } from "../components/RowMenu";
import type { AppError } from "@bindings/AppError";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { OperationDetail } from "@bindings/OperationDetail";
import type { OperationKind } from "@bindings/OperationKind";
import type { OperationStatus } from "@bindings/OperationStatus";
import type { OperationSummary } from "@bindings/OperationSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { FileListView } from "../components/FileListView";
import { createThumbnailLoader, inferFileKind } from "../lib/categoryFiles";
import { useApp } from "../state/AppContext";

const STATUS_LABELS: Record<OperationStatus, string> = {
  running: "Running", completed: "Completed", partial: "Partly completed", cancelled: "Cancelled",
  failed: "Failed", undone: "Undone", partiallyUndone: "Partly undone",
};
const KIND_LABELS: Record<OperationKind, string> = {
  scan: "Scan", categorize: "Organise", duplicates: "Duplicates", rule: "Rule", undo: "Undo", cleanup: "Clean-up",
};
const KIND_ICONS: Record<OperationKind, LucideIcon> = { scan: Search, cleanup: Trash2, duplicates: Copy, rule: Wand2, categorize: FolderInput, undo: Undo2 };
const STATUS_TONES: Record<OperationStatus, string> = {
  running: "info", completed: "ok", partial: "warn", cancelled: "mute", failed: "err", undone: "mute", partiallyUndone: "warn",
};

export function LiveHistory() {
  const { state, consumeShortcut, toast } = useApp();
  const [entries, setEntries] = useState<OperationSummary[]>([]);
  const [detail, setDetail] = useState<OperationDetail | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [confirm, setConfirm] = useState<OperationSummary | null>(null);
  const [starting, setStarting] = useState(false);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [progress, setProgress] = useState<OpProgress | null>(null);
  const [result, setResult] = useState<OpCompleted | null>(null);
  const handledShortcut = useRef(0);
  const [kind, setKind] = useState<OperationKind | "">("");
  const [status, setStatus] = useState<OperationStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmItems, setConfirmItems] = useState<string[] | undefined>();
  const [pruneDays, setPruneDays] = useState("90");
  const [pruning, setPruning] = useState(false);
  // The list only pre-checks undo (no disk work); remember operations whose
  // full check refused, so their row shows the reason instead of Undo.
  const [refused, setRefused] = useState<Record<string, string>>({});
  const canUndo = (entry: OperationSummary) => entry.undoable && !refused[entry.operationId];
  const filters = useMemo(() => ({
    ...(kind ? { kind } : {}), ...(status ? { status } : {}),
    ...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
    ...(to ? { to: new Date(`${to}T23:59:59.999`).toISOString() } : {}),
    ...(appliedQuery ? { query: appliedQuery } : {}),
  }), [kind, status, from, to, appliedQuery]);
  const loadThumbnail = useMemo(() => {
    const operationId = detail?.summary.operationId;
    return createThumbnailLoader((itemId) => operationId ? api.historyItemThumbnail({ operationId, itemId }) : Promise.resolve(null));
  }, [detail?.summary.operationId]);
  const cursor = cursors[cursors.length - 1];

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.historyList({ limit: 50, ...filters, ...(cursor ? { cursor } : {}) })
      .then((page) => {
        if (!active) return;
        setEntries(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((e: unknown) => { if (active) { setEntries([]); setNextCursor(undefined); setError(toAppError(e)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cursor, refresh, filters]);
  const filter = (apply: () => void) => { apply(); setCursors([undefined]); };
  const filtered = !!(kind || status || from || to || appliedQuery);

  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history" || request.id <= handledShortcut.current) return;
    handledShortcut.current = request.id;
    consumeShortcut(request.id);
    let active = true;
    api.historyList({ limit: 50 }).then((page) => {
      if (!active) return;
      const latest = page.items.find(canUndo);
      if (latest) { setConfirm(latest); setConfirmItems(undefined); }
      else toast("There is no recent operation that can be undone.");
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [state.shortcutRequest, state.page, consumeShortcut, toast]);

  const openDetail = async (id: string) => {
    setError(null);
    try {
      const first = await api.operationDetail({ id, limit: 100 });
      setDetail(first);
      setPicked(new Set());
    } catch (e) {
      setError(toAppError(e));
    }
  };

  const undo = async (entry: OperationSummary, itemIds?: string[]) => {
    if (starting || operationId || !canUndo(entry)) return;
    setStarting(true);
    setError(null);
    setResult(null);
    try {
      const started = await api.operationUndo({ id: entry.operationId, ...(itemIds?.length ? { itemIds } : {}) });
      setOperationId(started.operationId);
      setConfirm(null);
      let stop = () => {};
      stop = track(started.operationId, (event) => {
        if (event.name === "op://progress") setProgress(event.payload);
        if (event.name === "op://completed") {
          setResult(event.payload);
          setOperationId(null);
          setProgress(null);
          setDetail(null);
          setRefresh((value) => value + 1);
          queueMicrotask(() => stop());
        }
      });
    } catch (e) {
      const err = toAppError(e);
      if (err.code === "E_UNDO_UNAVAILABLE") setRefused((prev) => ({ ...prev, [entry.operationId]: err.message }));
      setError(err);
      setConfirm(null);
      setRefresh((value) => value + 1);
    } finally {
      setStarting(false);
    }
  };

  const loadingMore = useRef(false);
  const loadMoreDetail = async () => {
    if (!detail?.nextCursor || loadingMore.current) return;
    loadingMore.current = true;
    const id = detail.summary.operationId;
    try {
      const page = await api.operationDetail({ id, cursor: detail.nextCursor, limit: 100 });
      setDetail((previous) => previous?.summary.operationId === id ? { ...previous, items: [...previous.items, ...page.items], nextCursor: page.nextCursor } : previous);
    } catch (e) {
      setError(toAppError(e));
    } finally {
      loadingMore.current = false;
    }
  };

  const prune = async () => {
    const days = Math.round(Number(pruneDays));
    if (!Number.isFinite(days) || days < 0 || pruning) return;
    setPruning(true);
    setError(null);
    try {
      const { pruned } = await api.historyPrune({ olderThanDays: days });
      toast(pruned ? `Cleared file details from ${pruned} ${pruned === 1 ? "operation" : "operations"}.` : "Nothing to clear.");
      setRefresh((value) => value + 1);
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setPruning(false);
    }
  };

  const displayPath = (path: string) => {
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };

  return (
    <>
      {error && <div className="op-banner err" role="alert"><XCircle size={16} aria-hidden="true" /><div className="op-banner-body"><b>{error.code === "E_UNDO_UNAVAILABLE" ? "Can’t undo this any more" : "Something went wrong"}</b><span>{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message}</span></div><button className="op-dismiss" aria-label="Dismiss" onClick={() => setError(null)}><X size={14} aria-hidden="true" /></button></div>}
      {result && <div className={`op-banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">
        {result.status === "completed" ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
        <div className="op-banner-body"><b>{result.status === "completed" ? "Undone" : result.status === "failed" ? "Undo failed" : "Partly undone"}{result.succeeded > 0 && <span className="op-count">{result.succeeded.toLocaleString()} put back</span>}{result.failed > 0 && <span className="op-count err">{result.failed} failed</span>}</b><span>{result.detail}</span></div></div>}
      {operationId && <div className="op-progress" role="status"><div className="op-progress-head"><span className="spin" aria-hidden="true"></span><b>Putting files back…</b><span className="muted">{progress ? `${progress.completed.toLocaleString()}${progress.total !== undefined ? ` of ${progress.total.toLocaleString()}` : ""} files` : "Starting…"}</span><span className="flex-1"></span><button className="btn sm" onClick={() => { api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>
        <div className={`op-bar${progress?.total ? "" : " indeterminate"}`}><i style={progress?.total ? { width: `${Math.min(100, (progress.completed / progress.total) * 100)}%` } : undefined} /></div></div>}
      <div className="hist-filters" role="search">
        <label className="org-search"><Search size={14} aria-hidden="true" />
          <input type="search" aria-label="Search history" placeholder="Search activity…" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") filter(() => setAppliedQuery(query.trim())); }}
            onBlur={() => { if (query.trim() !== appliedQuery) filter(() => setAppliedQuery(query.trim())); }} />
        </label>
        <select aria-label="Filter by type" value={kind} onChange={(e) => filter(() => setKind(e.target.value as OperationKind | ""))}>
          <option value="">All types</option>{(Object.keys(KIND_LABELS) as OperationKind[]).map((value) => <option key={value} value={value}>{KIND_LABELS[value]}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(e) => filter(() => setStatus(e.target.value as OperationStatus | ""))}>
          <option value="">All statuses</option>{(Object.keys(STATUS_LABELS) as OperationStatus[]).map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
        </select>
        <span className="hist-dates">
          <input type="date" aria-label="From date" value={from} onChange={(e) => filter(() => setFrom(e.target.value))} />
          <span className="muted">–</span>
          <input type="date" aria-label="To date" value={to} onChange={(e) => filter(() => setTo(e.target.value))} />
        </span>
        {filtered && <button className="btn sm ghost" onClick={() => filter(() => { setKind(""); setStatus(""); setFrom(""); setTo(""); setQuery(""); setAppliedQuery(""); })}>Clear filters</button>}
        <span className="flex-1"></span>
        <details className="hist-cleanup"><summary>Trim history…</summary><div className="hist-cleanup-body">
          <label className="small">Clear file details older than <input type="number" min={0} aria-label="Days" className="w-[64px]" value={pruneDays} onChange={(e) => setPruneDays(e.target.value)} /> days</label>
          <button className="btn sm" disabled={pruning} onClick={() => { void prune(); }}>{pruning ? "Clearing…" : "Clear"}</button>
          <p className="small muted">Activities stay listed but can’t be undone afterwards.</p>
        </div></details>
      </div>
      {confirm && <div className="op-banner warn" role="alertdialog" aria-label="Confirm undo"><Undo2 size={16} aria-hidden="true" /><div className="op-banner-body"><b>{confirmItems?.length ? `Put back ${confirmItems.length} selected ${confirmItems.length === 1 ? "file" : "files"} from “${confirm.title}”?` : `Undo “${confirm.title}”?`}</b><span>Files are restored only where it’s still safe.</span></div>
        <button className="btn sm" autoFocus onClick={() => setConfirm(null)}>Cancel</button><button className="btn sm pri" disabled={starting} onClick={() => { void undo(confirm, confirmItems); }}>{starting ? "Starting…" : "Confirm undo"}</button></div>}
      {loading ? <div className="data-table-wrap"><table className="data-table"><tbody>{Array.from({ length: 5 }, (_, index) => <tr key={index} className="row-skeleton"><td><span /></td><td><span /></td><td><span /></td><td><span /></td></tr>)}</tbody></table></div>
        : !error && !entries.length ? <div className="share-empty">
          {filtered ? <><b>No matching activity</b><p>{from || to ? "Nothing happened in this date range with these filters." : "Try a different search or filter."}</p><button className="btn sm" onClick={() => filter(() => { setKind(""); setStatus(""); setFrom(""); setTo(""); setQuery(""); setAppliedQuery(""); })}>Clear filters</button></>
            : <><b>No activity yet</b><p>Organising, removing duplicates and rules appear here, and you can undo them.</p></>}
        </div> : (
        <div className="data-table-wrap suggestions-fade" key={`${kind}|${status}|${from}|${to}|${appliedQuery}|${cursor ?? ""}`}>
          <table className="data-table hist-table">
            <thead><tr><th>Activity</th><th>Type</th><th className="num">Files</th><th>When</th><th>Status</th><th className="col-actions"><span className="sr">Actions</span></th></tr></thead>
            <tbody>{entries.map((entry) => {
              const Icon = KIND_ICONS[entry.kind];
              return <tr key={entry.operationId}>
                <td className="col-main"><b title={entry.title}>{entry.title}</b><span title={entry.detail}>{entry.detail}</span></td>
                <td className="col-nowrap"><span className="hist-kind"><Icon size={13} aria-hidden="true" />{KIND_LABELS[entry.kind]}</span></td>
                <td className="num">{entry.itemCount.toLocaleString()}{entry.failed > 0 && <span className="hist-failed" title={`${entry.failed} failed`}> · {entry.failed} failed</span>}</td>
                <td className="col-nowrap muted" title={new Date(entry.startedAt).toLocaleString()}>{new Date(entry.startedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                <td><span className={`share-pill ${STATUS_TONES[entry.status]}`}>{STATUS_LABELS[entry.status]}</span></td>
                <td className="col-actions"><div className="row-actions">
                  {canUndo(entry) && <button className="btn sm" disabled={!!operationId || starting} onClick={() => { setConfirm(entry); setConfirmItems(undefined); }}>Undo</button>}
                  <RowMenu label={`More actions for ${entry.title}`} items={[
                    { label: "View files", icon: <ListTree size={13} aria-hidden="true" />, onSelect: () => { void openDetail(entry.operationId); } },
                    ...(canUndo(entry) ? [{ label: "Undo…", icon: <Undo2 size={13} aria-hidden="true" />, onSelect: () => { setConfirm(entry); setConfirmItems(undefined); }, disabled: !!operationId || starting }] : []),
                  ]} />
                </div>{!canUndo(entry) && (refused[entry.operationId] ?? entry.undoUnavailableReason) && <span className="hist-note" title={refused[entry.operationId] ?? entry.undoUnavailableReason ?? undefined}>Can’t undo</span>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
      <div className="row mt-2"><button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button><span className="small muted">Page {cursors.length}</span><button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button></div>
      {detail && <div className="card mt-2">
        <div className="row"><b className="flex-1">{detail.summary.title}</b>
          {detail.summary.undoable && picked.size > 0 && <button className="btn sm pri" disabled={!!operationId || starting} onClick={() => { setConfirm(detail.summary); setConfirmItems([...picked]); }}>Undo {picked.size} selected</button>}
          <button className="btn sm" onClick={() => setDetail(null)}>Close</button></div>
        {detail.summary.undoable && detail.items.some((item) => item.itemId && item.outcome === "done") && <p className="small muted">Tick files to put back only those.</p>}
        {detail.items.length
        ? <FileListView revision={detail.summary.operationId} load={loadThumbnail} items={detail.items.map((item, index) => {
          const selectable = detail.summary.undoable && !!item.itemId && item.outcome === "done";
          return {
            file: { id: item.itemId ?? String(index), name: item.name, kind: inferFileKind(item.name), size: 0,
              path: `${displayPath(item.from)}${item.to ? ` → ${displayPath(item.to)}` : ""}`,
              thumbnailId: item.itemId && item.action !== "archive" ? item.itemId : undefined },
            folder: item.action === "trashFolder",
            sizeUnavailable: true,
            ...(selectable ? {
              selected: picked.has(item.itemId!), selectionDisabled: !!operationId || starting,
              onSelect: (on: boolean) => setPicked((previous) => { const next = new Set(previous); if (on) next.add(item.itemId!); else next.delete(item.itemId!); return next; }),
            } : {}),
            description: <>{item.action} · {item.outcome === "undone" ? "put back" : item.outcome}{item.error && <div className="small text-err">{item.error.message} ({item.error.code})</div>}</>,
          };
        })} /> : <p className="small muted">No file details.</p>}
        {detail.nextCursor && <button className="btn sm mt-2" onClick={() => { void loadMoreDetail(); }}>Show more ({detail.items.length.toLocaleString()} of {detail.summary.itemCount.toLocaleString()})</button>}
        {!detail.summary.undoable && detail.summary.undoUnavailableReason && <p className="small muted">{detail.summary.undoUnavailableReason}</p>}
      </div>}
    </>
  );
}
