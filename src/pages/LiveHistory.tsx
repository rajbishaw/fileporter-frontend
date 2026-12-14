import { useEffect, useMemo, useRef, useState } from "react";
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
const KIND_ICONS: Partial<Record<OperationKind, string>> = { cleanup: "🧹", duplicates: "🗂️", rule: "⚙️", categorize: "📁", undo: "↩️" };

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

  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history" || request.id <= handledShortcut.current) return;
    handledShortcut.current = request.id;
    consumeShortcut(request.id);
    let active = true;
    api.historyList({ limit: 50 }).then((page) => {
      if (!active) return;
      const latest = page.items.find((entry) => entry.undoable);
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
    if (starting || operationId || !entry.undoable) return;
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
      setError(toAppError(e));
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
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message} ({error.code})</div>}
      {result && <div className={`banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">{result.status}: {result.detail}</div>}
      {operationId && <div className="card mb-3"><span className="spin"></span> Undoing… {progress && `${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""}`} <button className="btn sm" onClick={() => { api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      <div className="row mb-3">
        <select aria-label="Filter by kind" value={kind} onChange={(e) => filter(() => setKind(e.target.value as OperationKind | ""))}>
          <option value="">All kinds</option>{(Object.keys(KIND_LABELS) as OperationKind[]).map((value) => <option key={value} value={value}>{KIND_LABELS[value]}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(e) => filter(() => setStatus(e.target.value as OperationStatus | ""))}>
          <option value="">All statuses</option>{(Object.keys(STATUS_LABELS) as OperationStatus[]).map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
        </select>
        <label className="small">From <input type="date" value={from} onChange={(e) => filter(() => setFrom(e.target.value))} /></label>
        <label className="small">To <input type="date" value={to} onChange={(e) => filter(() => setTo(e.target.value))} /></label>
        <form className="row" onSubmit={(e) => { e.preventDefault(); filter(() => setAppliedQuery(query.trim())); }}>
          <input type="search" aria-label="Search history" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </form>
        <span className="flex-1"></span>
        <details><summary className="small">Clean up</summary><div className="row mt-2">
          <label className="small">Clear file details older than <input type="number" min={0} aria-label="Days" value={pruneDays} onChange={(e) => setPruneDays(e.target.value)} /> days</label>
          <button className="btn sm" disabled={pruning} onClick={() => { void prune(); }}>Clear</button>
        </div><p className="small muted">Operations stay listed, but can’t be undone afterwards.</p></details>
      </div>
      {confirm && <div className="card mb-3"><b>{confirmItems?.length ? `Put back ${confirmItems.length} selected ${confirmItems.length === 1 ? "file" : "files"} from “${confirm.title}”?` : `Undo “${confirm.title}”?`}</b><p className="small muted">Files will be restored only if undo is still safe.</p><div className="row"><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn pri" disabled={starting} onClick={() => { void undo(confirm, confirmItems); }}>Confirm undo</button></div></div>}
      {loading ? <p>Loading history…</p> : !error && !entries.length ? <div className="empty">No operations yet.</div> : (
        <div className="card table-card p-0">
          <table>
            <thead><tr><th>Operation</th><th>Status</th><th>When</th><th></th></tr></thead>
            <tbody>{entries.map((entry) => (
              <tr key={entry.operationId}>
                <td><b>{KIND_ICONS[entry.kind] && <span aria-hidden="true">{KIND_ICONS[entry.kind]} </span>}{entry.title}</b><div className="small muted">{entry.detail}</div></td>
                <td>{STATUS_LABELS[entry.status]}</td><td>{new Date(entry.startedAt).toLocaleString()}</td>
                <td>
                  <div className="row">
                    <button className="btn sm" onClick={() => { void openDetail(entry.operationId); }}>Details</button>
                    {entry.undoable ? <button className="btn sm" disabled={!!operationId || starting} onClick={() => { setConfirm(entry); setConfirmItems(undefined); }}>Undo</button> : entry.undoUnavailableReason && <span className="small muted">{entry.undoUnavailableReason}</span>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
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
