import { useEffect, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { OperationDetail } from "@bindings/OperationDetail";
import type { OperationSummary } from "@bindings/OperationSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { collectPages } from "../backend/paging";
import { FileListView } from "../components/FileListView";
import { inferFileKind } from "../lib/categoryFiles";
import { useApp } from "../state/AppContext";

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
  const cursor = cursors[cursors.length - 1];

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.historyList({ limit: 50, ...(cursor ? { cursor } : {}) })
      .then((page) => {
        if (!active) return;
        setEntries(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((e: unknown) => { if (active) { setEntries([]); setNextCursor(undefined); setError(toAppError(e)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cursor, refresh]);

  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history" || request.id <= handledShortcut.current) return;
    handledShortcut.current = request.id;
    consumeShortcut(request.id);
    let active = true;
    api.historyList({ limit: 50 }).then((page) => {
      if (!active) return;
      const latest = page.items.find(canUndo);
      if (latest) setConfirm(latest);
      else toast("There is no recent operation that can be undone.");
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [state.shortcutRequest, state.page, consumeShortcut, toast]);

  const openDetail = async (id: string) => {
    setError(null);
    try {
      const first = await api.operationDetail({ id, limit: 500 });
      const items = await collectPages(first, (cursor) => api.operationDetail({ id, cursor, limit: 500 }));
      setDetail({ ...first, items });
    } catch (e) {
      setError(toAppError(e));
    }
  };

  // The list only pre-checks undo (no disk work); remember operations whose
  // full check refused, so their row shows the reason instead of Undo.
  const [refused, setRefused] = useState<Record<string, string>>({});
  const canUndo = (entry: OperationSummary) => entry.undoable && !refused[entry.operationId];

  const undo = async (entry: OperationSummary) => {
    if (starting || operationId || !entry.undoable) return;
    setStarting(true);
    setError(null);
    setResult(null);
    try {
      const started = await api.operationUndo({ id: entry.operationId });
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
      {confirm && <div className="card mb-3"><b>Undo “{confirm.title}”?</b><p className="small muted">Files will be restored only if undo is still safe.</p><div className="row"><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn pri" disabled={starting} onClick={() => { void undo(confirm); }}>Confirm undo</button></div></div>}
      {loading ? <p>Loading history…</p> : !error && !entries.length ? <div className="empty">No operations yet.</div> : (
        <div className="card table-card p-0">
          <table>
            <thead><tr><th>Operation</th><th>Status</th><th>When</th><th></th></tr></thead>
            <tbody>{entries.map((entry) => (
              <tr key={entry.operationId}>
                <td><b>{entry.title}</b><div className="small muted">{entry.detail}</div></td>
                <td>{entry.status}</td><td>{new Date(entry.startedAt).toLocaleString()}</td>
                <td>
                  <div className="row">
                    <button className="btn sm" onClick={() => { void openDetail(entry.operationId); }}>Details</button>
                    {canUndo(entry) ? <button className="btn sm" disabled={!!operationId || starting} onClick={() => setConfirm(entry)}>Undo</button> : (refused[entry.operationId] ?? entry.undoUnavailableReason) && <span className="small muted">{refused[entry.operationId] ?? entry.undoUnavailableReason}</span>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="row mt-2"><button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button><span className="small muted">Page {cursors.length}</span><button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button></div>
      {detail && <div className="card mt-2"><div className="row"><b className="flex-1">{detail.summary.title}</b><button className="btn sm" onClick={() => setDetail(null)}>Close</button></div>{detail.items.length
        ? <FileListView revision={detail.summary.operationId} items={detail.items.map((item, index) => ({
          file: { id: String(index), name: item.name, kind: inferFileKind(item.name), size: 0,
            path: `${displayPath(item.from)}${item.to ? ` → ${displayPath(item.to)}` : ""}` },
          sizeUnavailable: true,
          description: <>{item.action} · {item.outcome}{item.error && <div className="small text-err">{item.error.message} ({item.error.code})</div>}</>,
        }))} /> : <p className="small muted">No file details.</p>}</div>}
    </>
  );
}
