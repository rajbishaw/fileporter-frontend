import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { OperationDetail } from "@bindings/OperationDetail";
import type { OperationKind } from "@bindings/OperationKind";
import type { TransferItem } from "@bindings/TransferItem";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent, track } from "../backend/events";
import { DetailPanel, type DetailItem } from "../components/history/DetailPanel";
import {
  addPage, emptySource, FILTER_KINDS, FINAL_TRANSFER, feedEntries, feedHasMore, fmtBytes, itemOutcome, matchesQuery,
  operationEntry, retentionLine, sourcesToAdvance, transferEntry, type FeedSource, type HistoryEntryView, type HistoryFilter,
} from "../components/history/feed";
import { HistoryView } from "../components/history/HistoryView";
import { Notice, type NoticeState } from "../components/history/Notice";
import type { UndoRequest } from "../components/history/UndoConfirm";
import { createThumbnailLoader, inferFileKind } from "../lib/categoryFiles";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";

const FILTERS: HistoryFilter[] = ["all", "cleanup", "organize", "transfers", "scans"];
const PAGE = 50;

type SourceSpec = { type: "operations"; kind?: OperationKind } | { type: "transfers" };

function specsFor(filter: HistoryFilter): SourceSpec[] {
  if (filter === "all") return [{ type: "operations" }, { type: "transfers" }];
  if (filter === "transfers") return [{ type: "transfers" }];
  return (FILTER_KINDS[filter] ?? []).map((kind) => ({ type: "operations", kind }));
}

const errorText = (e: unknown) => {
  const error = toAppError(e);
  return error.code === "E_INTERNAL" ? "Something unexpected went wrong." : error.message;
};

async function fetchPage(spec: SourceSpec, cursor: string | undefined, query: string) {
  if (spec.type === "operations") {
    const page = await api.historyList({ limit: PAGE, ...(spec.kind ? { kind: spec.kind } : {}), ...(query ? { query } : {}), ...(cursor ? { cursor } : {}) });
    const entries = page.items.map(operationEntry);
    return { entries, rawTimes: entries.map((entry) => entry.at), nextCursor: page.nextCursor };
  }
  const page = await api.transfersList({ limit: PAGE, ...(cursor ? { cursor } : {}) });
  const entries = page.items.filter((item) => FINAL_TRANSFER.includes(item.state)).map(transferEntry).filter((entry) => matchesQuery(entry, query));
  return { entries, rawTimes: page.items.map((item) => Date.parse(item.startedAt) || 0), nextCursor: page.nextCursor };
}

/** Fetches the next page of whichever lists hold back the merged feed, until something new can be shown. */
async function advance(current: FeedSource[], specs: SourceSpec[], query: string): Promise<FeedSource[]> {
  let next = current;
  const before = feedEntries(current).length;
  for (let round = 0; round < 6; round++) {
    const indexes = sourcesToAdvance(next);
    if (!indexes.length) break;
    const pages = await Promise.all(indexes.map((index) => fetchPage(specs[index], next[index].cursor, query)));
    next = next.map((source, index) => indexes.includes(index) ? addPage(source, pages[indexes.indexOf(index)]) : source);
    if (feedEntries(next).length > before || !feedHasMore(next)) break;
  }
  return next;
}

const binName = () => /Windows/i.test(navigator.userAgent) ? "Recycle Bin" : "Trash";

function useDisplayPath() {
  const { state } = useApp();
  return useCallback((path: string) => {
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  }, [state.pathMode]);
}

function LiveOperationDetail({ entry, revision, busy, onAskUndo }: { entry: HistoryEntryView; revision: number; busy: boolean; onAskUndo: (request: UndoRequest) => void }) {
  const displayPath = useDisplayPath();
  const [detail, setDetail] = useState<OperationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const id = entry.id;
  const load = useMemo(() => createThumbnailLoader((itemId) => api.historyItemThumbnail({ operationId: id, itemId })), [id]);

  useEffect(() => {
    let active = true;
    setError(null);
    api.operationDetail({ id, limit: 100 })
      .then((value) => { if (active) { setDetail(value); setPicked(new Set()); } })
      .catch((e: unknown) => { if (active) { setDetail(null); setError(errorText(e)); } });
    return () => { active = false; };
  }, [id, revision, attempt]);

  const more = async () => {
    if (!detail?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await api.operationDetail({ id, cursor: detail.nextCursor, limit: 100 });
      setDetail((previous) => previous && previous.summary.operationId === id ? { ...previous, items: [...previous.items, ...page.items], nextCursor: page.nextCursor } : previous);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const summary = detail?.summary;
  const items: DetailItem[] | null = detail ? detail.items.map((item, index) => ({
    id: item.itemId ?? `item-${index}`,
    name: item.name,
    path: item.to ? `${displayPath(item.from)} → ${displayPath(item.to)}` : displayPath(item.from),
    kind: inferFileKind(item.name),
    folder: item.action === "trashFolder",
    status: itemOutcome(item.action, item.outcome, binName(), item.error?.message),
    selectable: !!summary?.undoable && !!item.itemId && item.outcome === "done",
    thumbId: item.itemId && item.action !== "archive" ? item.itemId : undefined,
  })) : null;

  return (
    <DetailPanel
      summary={summary && (summary.succeeded || summary.failed || summary.skipped) ? <>
        {summary.succeeded > 0 && <span>{summary.succeeded.toLocaleString()} done</span>}
        {summary.skipped > 0 && <span>{summary.skipped.toLocaleString()} skipped</span>}
        {summary.failed > 0 && <span className="history-status err">{summary.failed.toLocaleString()} failed</span>}
      </> : undefined}
      items={items} loading={!detail && !error} error={error}
      onRetry={() => { if (detail) void more(); else setAttempt((value) => value + 1); }}
      total={summary?.itemCount} hasMore={!!detail?.nextCursor} loadingMore={loadingMore} onMore={() => { void more(); }}
      load={load} selected={picked} putBackDisabled={busy}
      onSelect={(ids, on) => setPicked((previous) => { const next = new Set(previous); ids.forEach((itemId) => on ? next.add(itemId) : next.delete(itemId)); return next; })}
      onPutBack={(itemIds) => onAskUndo({ entryKey: entry.key, title: entry.title, itemIds })}
      emptyText={entry.undoable ? "No file details are kept for this entry." : "File details for this entry were cleared."}
    />
  );
}

function LiveTransferDetail({ entry, revision }: { entry: HistoryEntryView; revision: number }) {
  const [items, setItems] = useState<TransferItem[] | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const id = entry.id;
  const load = useMemo(() => createThumbnailLoader((itemId) => api.transferItemThumbnail({ transferId: id, itemId })), [id]);

  useEffect(() => {
    let active = true;
    setError(null);
    api.transferItems({ transferId: id, limit: 100 })
      .then((page) => { if (active) { setItems(page.items); setCursor(page.nextCursor); } })
      .catch((e: unknown) => { if (active) { setItems(null); setError(errorText(e)); } });
    return () => { active = false; };
  }, [id, revision, attempt]);

  const more = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await api.transferItems({ transferId: id, cursor, limit: 100 });
      setItems((previous) => [...(previous ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <DetailPanel
      items={items?.map((item) => {
        const folder = item.relPath.split("/").slice(0, -1).join(" › ");
        return { id: item.itemId, name: item.name, path: folder || undefined, kind: inferFileKind(item.name), size: fmtBytes(item.sizeBytes), thumbId: item.itemId };
      }) ?? null}
      loading={!items && !error} error={error}
      onRetry={() => { if (items) void more(); else setAttempt((value) => value + 1); }}
      total={entry.itemCount} hasMore={!!cursor} loadingMore={loadingMore} onMore={() => { void more(); }} load={load}
      emptyText="No file list was kept for this transfer."
    />
  );
}

export function LiveHistory() {
  const { state, consumeShortcut, toast, go } = useApp();
  const { retryTransfer, transferVersion } = useSharing();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [sources, setSources] = useState<FeedSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reload, setReload] = useState(0);
  /** Bumped when files change through this page, so open details reload. */
  const [detailRevision, setDetailRevision] = useState(0);
  const [retention, setRetention] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<UndoRequest | null>(null);
  const [starting, setStarting] = useState(false);
  const [undoing, setUndoing] = useState<{ entryKey: string; operationId: string; text: string } | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [pruneDays, setPruneDays] = useState("90");
  const [pruning, setPruning] = useState(false);
  const generation = useRef(0);
  const listKey = useRef("");
  const stopTracking = useRef<(() => void) | null>(null);
  const handledShortcut = useRef(0);
  const specs = useMemo(() => specsFor(filter), [filter]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedQuery(query.trim()), query.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    api.settingsGet().then((settings) => {
      if (!active) return;
      setRetention(settings.historyRetentionDays);
      if (settings.historyRetentionDays > 0) setPruneDays(String(settings.historyRetentionDays));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // Load the first page of every list. A filter or search change shows the skeleton; a refresh keeps the rows on screen.
  useEffect(() => {
    const id = ++generation.current;
    const key = `${filter}|${appliedQuery}`;
    if (listKey.current !== key) { listKey.current = key; setSources(null); }
    setError(null);
    setMoreError(null);
    advance(specs.map(emptySource), specs, appliedQuery)
      .then((next) => { if (id === generation.current) setSources(next); })
      .catch((e: unknown) => { if (id === generation.current) { setSources(null); setError(errorText(e)); } });
  }, [specs, filter, appliedQuery, reload]);

  // Keep the list current when something finishes elsewhere (a clean-up, a transfer).
  const refreshSoon = useRef<number | undefined>(undefined);
  const scheduleRefresh = useCallback(() => {
    clearTimeout(refreshSoon.current);
    refreshSoon.current = window.setTimeout(() => setReload((value) => value + 1), 700);
  }, []);
  useEffect(() => onBackendEvent((event) => { if (event.name === "op://completed") scheduleRefresh(); }), [scheduleRefresh]);
  const firstVersion = useRef(transferVersion);
  useEffect(() => { if (transferVersion !== firstVersion.current) scheduleRefresh(); }, [transferVersion, scheduleRefresh]);
  useEffect(() => () => { clearTimeout(refreshSoon.current); stopTracking.current?.(); }, []);

  const loadMore = async () => {
    if (!sources || loadingMore) return;
    const id = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await advance(sources, specs, appliedQuery);
      if (id === generation.current) setSources(next);
    } catch (e) {
      if (id === generation.current) setMoreError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  // Ctrl/Cmd+Z: confirm undo of the latest undoable operation.
  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history" || request.id <= handledShortcut.current) return;
    handledShortcut.current = request.id;
    consumeShortcut(request.id);
    let active = true;
    api.historyList({ limit: PAGE }).then((page) => {
      if (!active) return;
      const latest = page.items.find((entry) => entry.undoable && entry.status !== "running");
      if (latest) setConfirm({ entryKey: `op:${latest.operationId}`, title: latest.title });
      else toast("There’s nothing recent to undo.");
    }).catch((e: unknown) => { if (active) setNotice({ tone: "err", title: "Couldn’t check what to undo", text: errorText(e) }); });
    return () => { active = false; };
  }, [state.shortcutRequest, state.page, consumeShortcut, toast]);

  const startUndo = async (request: UndoRequest) => {
    if (starting || undoing) return;
    const id = request.entryKey.replace(/^op:/, "");
    setStarting(true);
    setNotice(null);
    try {
      const started = await api.operationUndo({ id, ...(request.itemIds?.length ? { itemIds: request.itemIds } : {}) });
      setConfirm(null);
      setUndoing({ entryKey: request.entryKey, operationId: started.operationId, text: "Undoing…" });
      let stop = () => {};
      stop = track(started.operationId, (event) => {
        if (event.name === "op://progress") {
          const { completed, total } = event.payload;
          setUndoing((value) => value && { ...value, text: total ? `Putting back ${completed.toLocaleString()} of ${total.toLocaleString()}` : "Undoing…" });
        }
        if (event.name === "op://completed") {
          const result = event.payload;
          const back = `${result.succeeded.toLocaleString()} ${result.succeeded === 1 ? "file" : "files"} put back`;
          if (result.status === "completed" || result.status === "undone") toast(`Undone. ${back}.`);
          else if (result.status === "cancelled") setNotice({ tone: "warn", title: "Undo stopped", text: `${back} before it stopped. ${result.detail}` });
          else setNotice({
            tone: result.status === "failed" ? "err" : "warn",
            title: result.status === "failed" ? "Couldn’t undo" : "Partly undone",
            text: [result.succeeded ? back : "", result.failed ? `${result.failed.toLocaleString()} couldn’t be put back` : "", result.detail].filter(Boolean).join(". "),
          });
          setUndoing(null);
          stopTracking.current = null;
          setReload((value) => value + 1);
          setDetailRevision((value) => value + 1);
          queueMicrotask(() => stop());
        }
      });
      stopTracking.current = stop;
    } catch (e) {
      const error = toAppError(e);
      setConfirm(null);
      setNotice({ tone: "err", title: error.code === "E_UNDO_UNAVAILABLE" ? "Can’t undo this any more" : "Couldn’t undo", text: errorText(e) });
      setReload((value) => value + 1);
    } finally {
      setStarting(false);
    }
  };

  const retry = async (entry: HistoryEntryView) => {
    if (!entry.deviceId || retryingKey) return;
    setRetryingKey(entry.key);
    setNotice(null);
    try {
      await retryTransfer(entry.id, entry.deviceId);
      go("send");
    } catch (e) {
      setNotice({ tone: "err", title: "Couldn’t send again", text: errorText(e) });
    } finally {
      setRetryingKey(null);
    }
  };

  const prune = async () => {
    const days = Math.round(Number(pruneDays));
    if (!Number.isFinite(days) || days < 1 || pruning) return;
    setPruning(true);
    try {
      const { pruned } = await api.historyPrune({ olderThanDays: days });
      toast(pruned ? `Cleared undo details from ${pruned.toLocaleString()} ${pruned === 1 ? "entry" : "entries"}.` : "Nothing that old to clear.");
      setReload((value) => value + 1);
      setDetailRevision((value) => value + 1);
    } catch (e) {
      setNotice({ tone: "err", title: "Couldn’t clear old details", text: errorText(e) });
    } finally {
      setPruning(false);
    }
  };

  const entries = useMemo(() => sources ? feedEntries(sources) : null, [sources]);
  const days = Math.round(Number(pruneDays));

  return (
    <HistoryView
      retention={retentionLine(retention)}
      entries={entries}
      error={error ?? moreError}
      onRetry={() => setReload((value) => value + 1)}
      filter={filter} filters={FILTERS} onFilter={setFilter}
      query={query} onQuery={setQuery}
      hasMore={!!sources && feedHasMore(sources)} loadingMore={loadingMore} onLoadMore={() => { void loadMore(); }}
      undoing={undoing && {
        entryKey: undoing.entryKey, text: undoing.text,
        onCancel: () => { api.operationCancel({ operationId: undoing.operationId }).catch((e: unknown) => setNotice({ tone: "err", title: "Couldn’t stop the undo", text: errorText(e) })); },
      }}
      confirm={confirm} confirmStarting={starting}
      onAskUndo={setConfirm} onCancelUndo={() => setConfirm(null)} onConfirmUndo={(request) => { void startUndo(request); }}
      onRetryTransfer={(entry) => { void retry(entry); }} retryingKey={retryingKey}
      renderDetail={(entry) => entry.source === "operation"
        ? <LiveOperationDetail key={entry.key} entry={entry} revision={detailRevision} busy={!!undoing || starting} onAskUndo={setConfirm} />
        : <LiveTransferDetail key={entry.key} entry={entry} revision={detailRevision} />}
      notice={notice && <Notice notice={notice} onDismiss={() => setNotice(null)} />}
      footer={
        <details className="history-foot">
          <summary>Clear old undo details<ChevronDown size={13} aria-hidden="true" /></summary>
          <div className="history-foot-body">
            <label>Older than
              <input type="number" min={1} inputMode="numeric" aria-label="Days" value={pruneDays} onChange={(e) => setPruneDays(e.target.value)} />
              days</label>
            <button type="button" className="btn sm" disabled={pruning || !Number.isFinite(days) || days < 1} onClick={() => { void prune(); }}>
              {pruning ? "Clearing…" : "Clear"}
            </button>
          </div>
          <p>Entries stay listed, but you can no longer undo them or see their files.</p>
        </details>
      }
    />
  );
}
