import type { ItemOutcome } from "@bindings/ItemOutcome";
import type { ActionKind } from "@bindings/ActionKind";
import type { OperationKind } from "@bindings/OperationKind";
import type { OperationSummary } from "@bindings/OperationSummary";
import type { TransferSummary } from "@bindings/TransferSummary";

/** Filter chips on the History page. */
export type HistoryFilter = "all" | "cleanup" | "organize" | "transfers" | "scans";

export const FILTER_LABELS: Record<HistoryFilter, string> = {
  all: "All", cleanup: "Clean up", organize: "Organize", transfers: "Transfers", scans: "Scans",
};

export type EntryIcon = "scan" | "cleanup" | "duplicates" | "rule" | "organize" | "undo" | "sent" | "received" | "other";
export type Tone = "ok" | "err" | "warn" | "mut";
export type StatusIcon = "ok" | "err" | "warn" | "x" | "undo" | "info" | "busy";

export interface EntryStatus { tone: Tone; icon: StatusIcon; label: string }

/** One row of the unified History list, whatever produced it. */
export interface HistoryEntryView {
  key: string;
  source: "operation" | "transfer";
  id: string;
  filter: Exclude<HistoryFilter, "all"> | "other";
  icon: EntryIcon;
  title: string;
  detail: string;
  /** Epoch ms, used for ordering and grouping. */
  at: number;
  undoable: boolean;
  undone: boolean;
  /** Why undo isn't possible, user-facing. */
  undoReason?: string;
  /** Right-side status text when there is no Undo button. */
  status?: EntryStatus;
  /** Transfers that can be sent again. */
  retryLabel?: string;
  /** Extra data the page needs to act on the entry. */
  deviceId?: string;
  itemCount: number;
}

const OP_FILTER: Record<OperationKind, HistoryEntryView["filter"]> = {
  cleanup: "cleanup", duplicates: "cleanup", categorize: "organize", rule: "organize", scan: "scans", undo: "other",
};
const OP_ICON: Record<OperationKind, EntryIcon> = {
  cleanup: "cleanup", duplicates: "duplicates", categorize: "organize", rule: "rule", scan: "scan", undo: "undo",
};

/** Backend operation kinds behind each chip (Clean up covers duplicates too). */
export const FILTER_KINDS: Record<HistoryFilter, OperationKind[] | null> = {
  all: null, cleanup: ["cleanup", "duplicates"], organize: ["categorize", "rule"], transfers: [], scans: ["scan"],
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function fmtBytes(b: number): string {
  if (b < 1e3) return `${b} B`;
  if (b < 1e6) return `${(b / 1e3).toFixed(0)} KB`;
  if (b < 1e9) return `${(b / 1e6).toFixed(1)} MB`;
  return `${(b / 1e9).toFixed(2)} GB`;
}

const time = (value: string | undefined) => {
  const t = value ? Date.parse(value) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

export function operationEntry(op: OperationSummary): HistoryEntryView {
  const parts = op.detail.trim().replace(/\.$/, "").split(/\.\s+/).filter(Boolean);
  if (op.failed > 0 && !/fail/i.test(op.detail)) parts.push(`${op.failed.toLocaleString()} failed`);
  if (!parts.length) parts.push(plural(op.itemCount, "file"));
  const undone = op.status === "undone";
  let status: EntryStatus | undefined;
  if (op.status === "running") status = { tone: "mut", icon: "busy", label: "In progress" };
  else if (op.undoable) status = undefined;
  else if (undone) status = { tone: "mut", icon: "undo", label: "Undone" };
  else if (op.status === "failed") status = { tone: "err", icon: "err", label: "Failed" };
  else if (op.status === "cancelled" && !op.succeeded) status = { tone: "mut", icon: "x", label: "Cancelled" };
  else if (op.kind === "scan" || op.kind === "undo") status = op.status === "partial" || op.status === "partiallyUndone"
    ? { tone: "warn", icon: "warn", label: "Partly done" } : { tone: "ok", icon: "ok", label: "Done" };
  else status = { tone: "mut", icon: "info", label: "Can’t undo" };
  return {
    key: `op:${op.operationId}`, source: "operation", id: op.operationId,
    filter: OP_FILTER[op.kind], icon: OP_ICON[op.kind], title: op.title, detail: parts.join(" · "),
    at: time(op.startedAt), undoable: op.undoable && op.status !== "running", undone,
    undoReason: op.undoable ? undefined : op.undoUnavailableReason, status, itemCount: op.itemCount,
  };
}

export const FINAL_TRANSFER: readonly TransferSummary["state"][] = ["completed", "failed", "cancelled", "declined"];

export function transferEntry(t: TransferSummary): HistoryEntryView {
  const sent = t.direction === "sent";
  const parts = [`${sent ? "To" : "From"} ${t.deviceName}`, plural(t.fileCount, "file"), fmtBytes(t.totalBytes)];
  if (t.state === "completed" && t.verified) parts.push("Verified");
  if (t.state === "failed" && t.error?.message) parts.push(t.error.message.replace(/\.$/, ""));
  const status: EntryStatus = t.state === "completed" ? { tone: "ok", icon: "ok", label: "Completed" }
    : t.state === "failed" ? { tone: "err", icon: "err", label: "Failed" }
    : t.state === "declined" ? { tone: "mut", icon: "x", label: "Declined" }
    : t.state === "cancelled" ? { tone: "mut", icon: "x", label: "Cancelled" }
    : { tone: "mut", icon: "busy", label: "In progress" };
  const retryable = sent && (t.state === "cancelled" || t.state === "declined" || (t.state === "failed" && t.error?.retryable === true));
  return {
    key: `tx:${t.transferId}`, source: "transfer", id: t.transferId, filter: "transfers",
    icon: sent ? "sent" : "received", title: t.title, detail: parts.join(" · "), at: time(t.startedAt),
    undoable: false, undone: false, status, deviceId: t.deviceId, itemCount: t.fileCount,
    ...(retryable ? { retryLabel: t.state === "declined" ? "Send again" : "Retry" } : {}),
  };
}

export function matchesQuery(entry: HistoryEntryView, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || `${entry.title} ${entry.detail}`.toLowerCase().includes(q);
}

export function matchesFilter(entry: HistoryEntryView, filter: HistoryFilter): boolean {
  return filter === "all" || entry.filter === filter;
}

/* ---------- Merging several cursor-paged lists into one newest-first feed ---------- */

/** One paged list (operations of some kind, or transfers). */
export interface FeedSource {
  entries: HistoryEntryView[];
  cursor?: string;
  done: boolean;
  /** Oldest timestamp fetched so far, before client-side filtering. Infinity before the first page. */
  oldest: number;
}

export const emptySource = (): FeedSource => ({ entries: [], done: false, oldest: Infinity });

export function addPage(source: FeedSource, page: { entries: HistoryEntryView[]; rawTimes: number[]; nextCursor?: string }): FeedSource {
  const seen = new Set(source.entries.map((entry) => entry.key));
  return {
    entries: [...source.entries, ...page.entries.filter((entry) => !seen.has(entry.key))],
    cursor: page.nextCursor,
    done: !page.nextCursor,
    oldest: Math.min(source.oldest, ...page.rawTimes),
  };
}

/** Entries older than this can't be shown yet: an unfinished list might still have newer ones. */
export function feedCutoff(sources: FeedSource[]): number {
  let cutoff = -Infinity;
  for (const source of sources) if (!source.done) cutoff = Math.max(cutoff, source.oldest);
  return cutoff;
}

export function feedEntries(sources: FeedSource[]): HistoryEntryView[] {
  const cutoff = feedCutoff(sources);
  return sources.flatMap((source) => source.entries).filter((entry) => entry.at >= cutoff)
    .sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
}

export const feedHasMore = (sources: FeedSource[]) => sources.some((source) => !source.done);

/** Lists whose next page decides what can be shown next. */
export function sourcesToAdvance(sources: FeedSource[]): number[] {
  const cutoff = feedCutoff(sources);
  return sources.flatMap((source, index) => !source.done && source.oldest >= cutoff ? [index] : []);
}

/* ---------- Dates ---------- */

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function dayLabel(at: number, now = Date.now()): string {
  const today = startOfDay(now);
  const day = startOfDay(at);
  if (day === today) return "Today";
  if (day === startOfDay(today - 1)) return "Yesterday";
  const d = new Date(at);
  return d.toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long",
    ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}),
  });
}

/** "Just now", "12 min ago", "3 h ago" today; the time of day for earlier days (the day is the group heading). */
export function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (startOfDay(at) === startOfDay(now) && minutes >= 0) {
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes} min ago`;
    return `${Math.floor(minutes / 60)} h ago`;
  }
  return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function groupByDay(entries: HistoryEntryView[], now = Date.now()): { label: string; entries: HistoryEntryView[] }[] {
  const groups: { label: string; entries: HistoryEntryView[] }[] = [];
  for (const entry of entries) {
    const label = dayLabel(entry.at, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}

/** Retention copy under the heading. 0 days keeps undo details until the user clears them. */
export function retentionLine(days: number | null | undefined): string {
  if (days === null || days === undefined) return "Cleanups, moves and transfers. Older entries stay listed but can’t be undone.";
  if (days <= 0) return "Cleanups, moves and transfers, kept until you clear them.";
  return `Cleanups, moves and transfers. Kept for ${plural(days, "day")}; older entries stay listed but can’t be undone.`;
}

/* ---------- Per-file outcome ---------- */

const ACTION_DONE: Record<ActionKind, string> = {
  move: "Moved", copy: "Copied", rename: "Renamed", trash: "Moved to the Trash", trashFolder: "Moved to the Trash", archive: "Archived",
};

export function itemOutcome(action: ActionKind, outcome: ItemOutcome, binName = "Trash", error?: string): EntryStatus {
  if (outcome === "undone") return { tone: "mut", icon: "undo", label: "Put back" };
  if (outcome === "skipped") return { tone: "warn", icon: "warn", label: error ? `Skipped: ${error}` : "Skipped" };
  if (outcome === "failed") return { tone: "err", icon: "err", label: error ? `Failed: ${error}` : "Failed" };
  if (outcome === "pending") return { tone: "mut", icon: "x", label: "Not done" };
  const label = ACTION_DONE[action].replace("Trash", binName);
  return { tone: "mut", icon: "ok", label };
}

/* ---------- Prototype ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads the sample data's "Today, 11:42" / "Yesterday, 17:05" / "8 Dec, 09:30" / "Just now". */
export function parseSampleWhen(when: string, now = Date.now()): number {
  const text = when.trim().toLowerCase();
  if (!text || text === "just now") return now;
  const clock = /(\d{1,2}):(\d{2})/.exec(text);
  const [h, m] = clock ? [Number(clock[1]), Number(clock[2])] : [12, 0];
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (text.startsWith("today")) return Math.min(d.getTime(), now);
  if (text.startsWith("yesterday")) { d.setDate(d.getDate() - 1); return d.getTime(); }
  const date = /(\d{1,2})\s+([a-z]{3})/.exec(text);
  if (date && MONTHS.includes(date[2])) {
    d.setMonth(MONTHS.indexOf(date[2]), Number(date[1]));
    if (d.getTime() > now) d.setFullYear(d.getFullYear() - 1);
    return d.getTime();
  }
  return now;
}
