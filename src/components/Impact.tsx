import { useEffect, useState } from "react";
import { ArrowRight, Copy, FolderInput, FolderOpen, Search, Sparkles, Trash2, Undo2, Wand2, type LucideIcon } from "lucide-react";
import type { LifetimeTotals } from "@bindings/LifetimeTotals";
import type { OperationKind } from "@bindings/OperationKind";
import type { OperationStatus } from "@bindings/OperationStatus";
import type { OperationSummary } from "@bindings/OperationSummary";
import { api } from "../backend/api";
import { cx } from "../lib/cx";
import { Count } from "./CountUp";
import { LifetimeBytes } from "./LifetimeBytes";


export const KIND_ICONS: Record<OperationKind, LucideIcon> = { scan: Search, categorize: FolderInput, duplicates: Copy, rule: Wand2, undo: Undo2, cleanup: Trash2 };
export const STATUS_LABEL: Record<OperationStatus, string> = {
  running: "Running", completed: "Completed", partial: "Partly done", cancelled: "Cancelled", failed: "Failed", undone: "Undone", partiallyUndone: "Partly undone",
};
const KIND_LABEL: Record<OperationKind, string> = { scan: "Scan", categorize: "Organise", duplicates: "Duplicates", rule: "Folder rule", undo: "Undo", cleanup: "Clean-up" };
export const statusTone = (status: OperationStatus) =>
  status === "failed" ? "err" : status === "partial" || status === "partiallyUndone" || status === "cancelled" ? "warn" : status === "running" || status === "undone" ? "info" : "ok";

const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const mondayOf = (date: Date) => { const day = midnight(date); day.setDate(day.getDate() - ((day.getDay() + 6) % 7)); return day; };

/** The last 12 weeks of History (paged, at most 3,000 rows). Real operations only. */
export function useActivityHistory(revision: unknown) {
  const [rows, setRows] = useState<OperationSummary[] | null>(null);
  useEffect(() => {
    let active = true;
    const from = mondayOf(new Date());
    from.setDate(from.getDate() - 7 * 11);
    (async () => {
      const all: OperationSummary[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 6; page++) {
        const result = await api.historyList({ from: from.toISOString(), limit: 500, ...(cursor ? { cursor } : {}) });
        all.push(...result.items);
        cursor = result.nextCursor;
        if (!cursor) break;
      }
      return all;
    })().then((all) => { if (active) setRows([...new Map(all.map((row) => [row.operationId, row])).values()]); }).catch(() => { if (active) setRows([]); });
    return () => { active = false; };
  }, [revision]);
  return rows;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "Your FilePorter impact": space actually recovered (Trash only), duplicates removed and files organised. */
export function ImpactSection({ lifetime }: { lifetime?: LifetimeTotals }) {
  return <section className="ovz-impact" aria-labelledby="ovz-impact-title">
    <span className="ovz-impact-art" aria-hidden="true">
      <FolderOpen className="back" size={30} strokeWidth={1.5} />
      <Sparkles className="spark" size={13} strokeWidth={2} />
    </span>
    <div className="ovz-impact-main">
      <h2 id="ovz-impact-title" className="ovz-eyebrow">Your FilePorter impact</h2>
      <p className="ovz-hero-number"><b><LifetimeBytes value={lifetime?.bytesFreed} duration={1300} /></b><span>Recovered</span></p>
      <p className="ovz-hero-note">Space freed through confirmed file cleanup.</p>
    </div>
    <dl className="ovz-impact-stats">
      <div><dd><Count value={lifetime?.duplicatesRemoved} duration={1000} /></dd><dt>Duplicates removed</dt></div>
      <div><dd><Count value={lifetime?.filesOrganised} duration={1000} /></dd><dt>Files organised</dt></div>
    </dl>
  </section>;
}

const ago = (iso: string) => {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : new Date(iso).toLocaleDateString();
};

/** The latest file-management operations as a light timeline; History & Undo has the rest. */
export function ActivityTimeline({ rows, fallback, onHistory }: { rows: OperationSummary[] | null; fallback: OperationSummary[]; onHistory: () => void }) {
  const items = [...(rows && rows.length ? rows : fallback)].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, 6);
  return <section className="ovz-timeline" aria-labelledby="ovz-activity-title">
    <div className="ovz-section-head"><h2 id="ovz-activity-title">Recent activity</h2><button type="button" className="ovx-link" onClick={onHistory}>History &amp; Undo<ArrowRight size={13} aria-hidden="true" /></button></div>
    {items.length ? <ol className="ovz-events">
      {items.map((item) => {
        const Icon = KIND_ICONS[item.kind];
        const tone = statusTone(item.status);
        return <li key={item.operationId} className={`tone-${tone}`}>
          <span className="ovz-event-dot"><Icon size={12} strokeWidth={2.2} aria-hidden="true" /></span>
          <div className="ovz-event-body">
            <b>{item.title}</b>
            <span>{KIND_LABEL[item.kind]} · {item.kind === "scan" ? plural(item.itemCount, "file") + " read" : plural(item.succeeded, "file")}{item.failed > 0 && ` · ${item.failed} failed`}{item.skipped > 0 && ` · ${item.skipped} skipped`}</span>
          </div>
          <span className={cx("ovz-event-status", `tone-${tone}`, item.status === "running" && "live")}>{STATUS_LABEL[item.status]}</span>
          <time dateTime={item.finishedAt ?? item.startedAt}>{ago(item.finishedAt ?? item.startedAt)}</time>
        </li>;
      })}
    </ol> : <p className="ovx-note">No activity yet. Scans, clean-ups and organising you confirm appear here.</p>}
  </section>;
}
