import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import type { LifetimeTotals } from "@bindings/LifetimeTotals";
import type { OperationKind } from "@bindings/OperationKind";
import type { OperationSummary } from "@bindings/OperationSummary";
import { api } from "../backend/api";
import { cx } from "../lib/cx";
import { Count, reducedMotion } from "./CountUp";
import { LifetimeBytes } from "./LifetimeBytes";

const WEEKS = 8;
type Series = "duplicates" | "cleanup" | "organised";
/** Theme colours only, so the chart follows every theme. */
const SERIES: { key: Series; label: string; color: string; kinds: OperationKind[] }[] = [
  { key: "duplicates", label: "Duplicates removed", color: "var(--acc)", kinds: ["duplicates"] },
  { key: "cleanup", label: "Files cleaned up", color: "var(--warn)", kinds: ["cleanup"] },
  { key: "organised", label: "Files organised", color: "var(--ok)", kinds: ["categorize", "rule"] },
];
// Undone and failed work didn't save anything, matching how lifetime totals are counted.
const COUNTED = new Set(["completed", "partial"]);

const startOfWeek = (date: Date) => {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
};

/** Overview → what FilePorter has saved: lifetime totals plus the last weeks of real History, by kind of work. */
export function SavingsWidget({ lifetime, revision, onOpen }: { lifetime?: LifetimeTotals; revision: unknown; onOpen?: () => void }) {
  const [rows, setRows] = useState<OperationSummary[] | null>(null);
  const [hidden, setHidden] = useState<Set<Series>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const [grown, setGrown] = useState(reducedMotion());
  useEffect(() => {
    let active = true;
    const from = startOfWeek(new Date());
    from.setDate(from.getDate() - 7 * (WEEKS - 1));
    api.historyList({ from: from.toISOString(), limit: 500 }).then((page) => { if (active) setRows(page.items); }).catch(() => { if (active) setRows([]); });
    return () => { active = false; };
  }, [revision]);
  useEffect(() => {
    if (!rows || grown) return;
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [rows, grown]);

  const weeks = useMemo(() => {
    const first = startOfWeek(new Date());
    first.setDate(first.getDate() - 7 * (WEEKS - 1));
    const buckets = Array.from({ length: WEEKS }, (_, index) => {
      const start = new Date(first);
      start.setDate(first.getDate() + index * 7);
      return { start, values: { duplicates: 0, cleanup: 0, organised: 0 } as Record<Series, number> };
    });
    for (const row of rows ?? []) {
      if (!COUNTED.has(row.status)) continue;
      const series = SERIES.find((item) => item.kinds.includes(row.kind));
      if (!series) continue;
      const index = Math.floor((startOfWeek(new Date(row.startedAt)).getTime() - first.getTime()) / (7 * 864e5));
      if (index >= 0 && index < WEEKS) buckets[index].values[series.key] += row.succeeded;
    }
    return buckets;
  }, [rows]);
  const visible = SERIES.filter((item) => !hidden.has(item.key));
  const totalOf = (values: Record<Series, number>) => visible.reduce((sum, item) => sum + values[item.key], 0);
  const max = Math.max(1, ...weeks.map((week) => totalOf(week.values)));
  const anything = weeks.some((week) => SERIES.some((item) => week.values[item.key] > 0));
  const toggle = (key: Series) => setHidden((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else if (next.size < SERIES.length - 1) next.add(key);
    return next;
  });
  const weekLabel = (date: Date) => date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const hovered = hover === null ? null : weeks[hover];

  return <section className="ovx-savings" aria-labelledby="ovx-savings-title">
    <div className="ovx-savings-total">
      <span className="ovx-savings-eyebrow"><Sparkles size={13} aria-hidden="true" /> <span id="ovx-savings-title">FilePorter has saved you</span></span>
      <b className="ovx-savings-value"><LifetimeBytes value={lifetime?.bytesFreed} duration={1200} /></b>
      <span className="ovx-savings-sub">
        <Count value={lifetime?.duplicatesRemoved} /> duplicates removed · <Count value={lifetime?.filesOrganised} /> files organised
      </span>
      {onOpen && <button type="button" className="ovx-link" onClick={onOpen}>Storage analytics<ArrowRight size={13} aria-hidden="true" /></button>}
    </div>
    <div className="ovx-savings-chart">
      <div className="ovx-savings-legend" role="group" aria-label="Show in chart">
        {SERIES.map((item) => <button key={item.key} type="button" aria-pressed={!hidden.has(item.key)} className={cx(hidden.has(item.key) && "off")} onClick={() => toggle(item.key)}>
          <span className="ov-swatch" style={{ background: item.color }} />{item.label}
        </button>)}
        <span className="ovx-savings-range">Last {WEEKS} weeks</span>
      </div>
      {rows === null ? <div className="ovx-savings-empty"><span className="spin xs" aria-hidden="true" /> Loading activity…</div>
        : !anything ? <div className="ovx-savings-empty">Nothing yet. Space you free and files you organise with FilePorter show up here.</div>
        : <div className="ovx-bars" onMouseLeave={() => setHover(null)}>
          {weeks.map((week, index) => {
            const total = totalOf(week.values);
            return <button key={index} type="button" className={cx("ovx-bar-col", hover === index && "on", hover !== null && hover !== index && "dim")}
              aria-label={`Week of ${weekLabel(week.start)}: ${visible.map((item) => `${week.values[item.key]} ${item.label.toLowerCase()}`).join(", ")}`}
              onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
              <span className="ovx-bar-stack" style={{ height: grown ? `${Math.max(total ? 6 : 2, (total / max) * 100)}%` : "0%", transitionDelay: `${index * 45}ms` }}>
                {total > 0 ? visible.map((item) => week.values[item.key] > 0 && <i key={item.key} style={{ flexGrow: week.values[item.key], background: item.color }} />) : <i className="none" />}
              </span>
              <small>{index === WEEKS - 1 ? "This week" : weekLabel(week.start)}</small>
            </button>;
          })}
          {hovered && <div className={cx("ovx-bar-tip", hover! > WEEKS / 2 && "left")} role="tooltip" style={{ left: `${((hover! + 0.5) / WEEKS) * 100}%` }}>
            <b>Week of {weekLabel(hovered.start)}</b>
            {visible.map((item) => <span key={item.key}><span className="ov-swatch" style={{ background: item.color }} />{item.label}<b>{hovered.values[item.key].toLocaleString()}</b></span>)}
          </div>}
        </div>}
    </div>
  </section>;
}
