import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { DetailPanel } from "../components/history/DetailPanel";
import { matchesFilter, matchesQuery, parseSampleWhen, retentionLine, type HistoryEntryView, type HistoryFilter } from "../components/history/feed";
import { HistoryView } from "../components/history/HistoryView";
import { extraSamples, extraTransfers, sampleOperation, sampleOperationItems, sampleTransfer, sampleTransferItems, type SampleOperation } from "../components/history/sample";
import type { UndoRequest } from "../components/history/UndoConfirm";
import { StateSwitch } from "../components/ui";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

const FILTERS: HistoryFilter[] = ["all", "cleanup", "organize", "transfers", "scans"];
const DETAIL_PAGE = 20;

/** Browser prototype: the same page as the desktop app, fed by sample data. */
function History() {
  const { state, update, consumeShortcut, toast, setPreviewState } = useApp();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<UndoRequest | null>(null);
  const [starting, setStarting] = useState(false);
  const [undoing, setUndoing] = useState<{ entryKey: string; text: string } | null>(null);
  /** Sample-only rows undone in this session, and files put back one by one. */
  const [undoneSamples, setUndoneSamples] = useState<Set<string>>(new Set());
  const [putBack, setPutBack] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [pruneDays, setPruneDays] = useState("90");
  const handledShortcut = useRef(0);
  const timers = useRef<number[]>([]);
  const firstSeen = useRef(new Map<string, number>());
  const [now] = useState(() => Date.now());
  useEffect(() => () => timers.current.forEach((timer) => clearTimeout(timer)), []);

  const preview = state.states.history;
  const seen = (key: string, when: string) => {
    const known = firstSeen.current.get(key);
    if (known !== undefined) return known;
    const at = parseSampleWhen(when, Date.now());
    firstSeen.current.set(key, at);
    return at;
  };

  const all = useMemo(() => {
    const ops = state.history.map((h) => sampleOperation({ ...h, detail: h.detail.replace(/\s*\(E_[A-Z_]+\)/g, "") }, seen(`op:${h.id}`, h.when)));
    const extras = extraSamples(now).map((entry): SampleOperation => undoneSamples.has(entry.key)
      ? { ...entry, undoable: false, undone: true, status: { tone: "mut", icon: "undo", label: "Undone" } } : entry);
    const transfers = state.transfers.map((t) => sampleTransfer(t, seen(`tx:${t.id}`, t.when)));
    return [...ops, ...extras, ...transfers, ...extraTransfers(now)].sort((a, b) => b.at - a.at);
  }, [state.history, state.transfers, undoneSamples, now]);

  const entries = preview === "loading" || preview === "error" ? null
    : preview === "empty" ? [] : all.filter((entry) => matchesFilter(entry, filter) && matchesQuery(entry, query));

  // Ctrl/Cmd+Z opens the confirmation for the latest undoable entry.
  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history" || request.id <= handledShortcut.current) return;
    handledShortcut.current = request.id;
    consumeShortcut(request.id);
    const latest = all.find((entry) => entry.undoable);
    if (latest) setConfirm({ entryKey: latest.key, title: latest.title });
    else toast("There’s nothing recent to undo.");
  }, [state.shortcutRequest, state.page, all, consumeShortcut, toast]);

  const finishUndo = (request: UndoRequest, count: number) => {
    const id = request.entryKey.replace(/^op:/, "");
    if (request.itemIds?.length) {
      setPutBack((previous) => new Set([...previous, ...request.itemIds!]));
      setPicked(new Set());
      toast(`Put back ${count.toLocaleString()} ${count === 1 ? "file" : "files"}. Sample only, nothing was changed.`);
      return;
    }
    if (id.startsWith("sample-")) setUndoneSamples((previous) => new Set(previous).add(request.entryKey));
    else update((s) => {
      const h = s.history.find((x) => x.id === id);
      if (!h) return;
      h.status = "undone";
      h.undo = false;
      h.detail = "Undone just now. All files restored.";
      if (h.kind === "Duplicates" && s.removedDuplicates) {
        s.files.push(...s.removedDuplicates);
        s.removedDuplicates = null;
      }
    });
    toast(`Undone. ${count.toLocaleString()} ${count === 1 ? "file" : "files"} put back.`);
  };

  const startUndo = (request: UndoRequest) => {
    const entry = all.find((item) => item.key === request.entryKey);
    if (!entry || starting || undoing) return;
    const count = request.itemIds?.length ?? entry.itemCount;
    setStarting(true);
    timers.current.push(window.setTimeout(() => {
      setStarting(false);
      setConfirm(null);
      setUndoing({ entryKey: entry.key, text: `Putting back 0 of ${count.toLocaleString()}` });
      let step = 0;
      const tick = () => {
        step++;
        setUndoing({ entryKey: entry.key, text: `Putting back ${Math.min(count, Math.round((count * step) / 4)).toLocaleString()} of ${count.toLocaleString()}` });
        if (step < 4) timers.current.push(window.setTimeout(tick, 250));
        else timers.current.push(window.setTimeout(() => { setUndoing(null); finishUndo(request, count); }, 200));
      };
      timers.current.push(window.setTimeout(tick, 250));
    }, 300));
  };

  const renderDetail = (entry: HistoryEntryView) => {
    const limit = limits[entry.key] ?? DETAIL_PAGE;
    const more = () => setLimits((value) => ({ ...value, [entry.key]: limit + DETAIL_PAGE }));
    if (entry.source === "transfer") {
      return <DetailPanel items={sampleTransferItems(entry, limit)} total={entry.itemCount} hasMore={entry.itemCount > limit} onMore={more}
        emptyText="No file list was kept for this transfer." />;
    }
    const sample = entry as SampleOperation;
    const items = sampleOperationItems(sample, putBack, limit);
    const total = sample.sample.count;
    return (
      <DetailPanel
        summary={total > 0 ? <>
          <span>{(total - sample.sample.skipped).toLocaleString()} done</span>
          {sample.sample.skipped > 0 && <span>{sample.sample.skipped.toLocaleString()} skipped</span>}
        </> : undefined}
        items={items} total={total} hasMore={total > limit} onMore={more}
        selected={picked} putBackDisabled={!!undoing || starting}
        onSelect={(ids, on) => setPicked((previous) => { const next = new Set(previous); ids.forEach((id) => on ? next.add(id) : next.delete(id)); return next; })}
        onPutBack={(itemIds) => setConfirm({ entryKey: entry.key, title: entry.title, itemIds })}
        emptyText={entry.undoReason ? "File details for this entry were cleared." : "No file details are kept for this entry."}
      />
    );
  };

  const days = Math.round(Number(pruneDays));
  return (
    <HistoryView
      retention={retentionLine(90)}
      entries={entries}
      error={preview === "error" ? "FilePorter couldn’t read its history. Your files weren’t changed." : null}
      onRetry={() => setPreviewState("history", "live")}
      filter={filter} filters={FILTERS} onFilter={setFilter}
      query={query} onQuery={setQuery}
      hasMore={false} loadingMore={false} onLoadMore={() => {}}
      undoing={undoing} confirm={confirm} confirmStarting={starting}
      onAskUndo={setConfirm} onCancelUndo={() => setConfirm(null)} onConfirmUndo={startUndo}
      onRetryTransfer={(entry) => toast(`Sample only. Nothing was sent to ${entry.deviceId ?? "the other computer"}.`)}
      renderDetail={renderDetail}
      headExtra={state.mode === "development" ? <StateSwitch page="history" options={[["loading", "Loading"], ["empty", "Empty"], ["error", "Error"]]} /> : undefined}
      footer={
        <details className="history-foot">
          <summary>Clear old undo details<ChevronDown size={13} aria-hidden="true" /></summary>
          <div className="history-foot-body">
            <label>Older than
              <input type="number" min={1} inputMode="numeric" aria-label="Days" value={pruneDays} onChange={(e) => setPruneDays(e.target.value)} />
              days</label>
            <button type="button" className="btn sm" disabled={!Number.isFinite(days) || days < 1} onClick={() => toast("Sample only. Nothing was cleared.")}>Clear</button>
          </div>
          <p>Entries stay listed, but you can no longer undo them or see their files.</p>
        </details>
      }
    />
  );
}

export const historyPage: PageDef = {
  title: "History",
  sub: "Everything FilePorter did, newest first. Undo puts files back where they were.",
  ownHeading: true,
  spec: {
    purpose: "One list of everything FilePorter did: clean-ups, organizing, rule runs, undos, scans and transfers. The single place to review and reverse changes.",
    avail: [
      "Newest first, grouped by day; search and filter chips (All, Clean up, Organize, Transfers, Scans)",
      "Undo when it is still safe, with a confirmation; otherwise “Can’t undo” and the reason",
      "Expand a row for its files and per-file outcome; put back selected files",
      "Transfers show Completed, Failed with reason and Retry, Declined or Cancelled",
      "Clear old undo details; retention comes from Settings",
    ],
    flow: ["List", "Expand", "Undo confirm", "Undo progress", "Undone"],
    cmds: [
      "history_list(kind, query, cursor)",
      "transfers_list(cursor) · transfer_items · transfer_retry",
      "operation_detail(id) · history_item_thumbnail",
      "operation_undo(id, itemIds?) · op://progress · op://completed",
      "history_prune(olderThanDays)",
    ],
    states: ["Loading", "Empty history", "No matches", "Load error", "List", "Undo in progress", "Undo partial"],
  },
  Body: History,
};
