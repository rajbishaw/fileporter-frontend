import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, EyeOff, Info } from "lucide-react";
import type { FileViewSize } from "../lib/categoryFiles";
import { cx } from "../lib/cx";

export type DupTone = "ok" | "warn" | "err" | "info" | "mute";

/** Closes a popover on Escape or a pointer press outside `ref`. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const onPointer = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) close(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onPointer); };
  }, [open, ref, close]);
}

/** A small ⓘ button that reveals a short explanation on demand. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  useDismiss(open, ref, () => setOpen(false));
  return <span ref={ref} className="dup-tip">
    <button type="button" className="dup-tip-btn" aria-label={label} title={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <Info size={13} aria-hidden="true" />
    </button>
    {open && <span id={id} role="note" className="dup-pop dup-tip-pop">{children}</span>}
  </span>;
}

/** A toolbar button that opens a small panel of options. */
export function ToolbarPopover({ label, icon, badge, children, ariaLabel, closeOnSelect = false }: { label: string; icon?: ReactNode; badge?: number; children: ReactNode; ariaLabel?: string; closeOnSelect?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, ref, () => setOpen(false));
  return <div ref={ref} className="dup-popover">
    <button type="button" className={cx("dup-ctl", open && "on")} aria-label={ariaLabel} title={ariaLabel} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      {icon}{label}{!!badge && <span className="dup-count" aria-label={`${badge} on`}>{badge}</span>}
      <ChevronDown size={12} aria-hidden="true" className="dup-caret" />
    </button>
    {open && <div id={id} className="dup-pop dup-popover-panel"
      onClick={closeOnSelect ? (event) => { if ((event.target as HTMLElement).closest("button:not(:disabled)")) setOpen(false); } : undefined}>{children}</div>}
  </div>;
}

/** A labelled native select styled as a compact toolbar control. */
export function ToolbarSelect<T extends string>({ label, value, options, disabled, onChange, id }: {
  label: string; value: T; options: { value: T; label: string }[]; disabled?: boolean; onChange: (value: T) => void; id: string;
}) {
  return <label className="dup-select" htmlFor={id}>
    <span>{label}</span>
    <select id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as T)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <ChevronDown size={12} aria-hidden="true" />
  </label>;
}

export interface HiddenGroupRow {
  key: string;
  tone: string;
  short: string;
  text: string;
  action: string;
  reveal: () => void;
}

/** One compact, expandable row that summarises every hidden group type. */
export function HiddenGroups({ rows, busy }: { rows: HiddenGroupRow[]; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!rows.length) return null;
  return <div className={cx("dup-hidden", open && "open")}>
    <button type="button" className="dup-hidden-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <EyeOff size={13} aria-hidden="true" />
      <span className="dup-hidden-title">Hidden groups</span>
      {rows.map((row) => <span key={row.key} className={`dup-hidden-part tone-${row.tone}`}><i aria-hidden="true" />{row.short}</span>)}
      <span className="dup-hidden-toggle">{open ? "Hide" : "Show"}<ChevronDown size={12} aria-hidden="true" /></span>
    </button>
    <div id={id} className={cx("dup-reveal", open && "open")} inert={!open}><div>
      <ul className="dup-hidden-list">
        {rows.map((row) => <li key={row.key} className={`tone-${row.tone}`}>
          <i aria-hidden="true" /><span>{row.text}</span>
          <button type="button" className="dup-link" disabled={busy} onClick={row.reveal}>{row.action}</button>
        </li>)}
      </ul>
    </div></div>
  </div>;
}

/** The storage-recovery headline with a selection meter, supporting figures and actions. */
export function RecoverySummary({ bytes, label, selectedBytes, totalBytes, stats, actions }: {
  bytes: string; label: string; selectedBytes: number; totalBytes: number; stats: ReactNode; actions: ReactNode;
}) {
  const share = totalBytes > 0 ? Math.min(100, (selectedBytes / totalBytes) * 100) : 0;
  return <section className="dup-summary" aria-label="Selection summary">
    <div className="dup-summary-main">
      <div className="dup-recover"><b>{bytes}</b><span>{label}</span></div>
      <div className="dup-meter" role="presentation"><i style={{ width: `${share}%` }} /></div>
      <div className="dup-summary-stats" aria-live="polite">{stats}</div>
    </div>
    <div className="dup-summary-actions">{actions}</div>
  </section>;
}

export function StatusMark({ tone, children, title }: { tone: DupTone; children: ReactNode; title?: string }) {
  return <span className={`dup-mark tone-${tone}`} title={title}><i aria-hidden="true" />{children}</span>;
}

/** A collapsible duplicate group: a quiet header with the essentials, details on demand. */
export function DupGroup({ title, label, meta, reclaim, status, menu, open, onToggle, details, showDetails, tone, children }: {
  title: ReactNode; label: string; meta: ReactNode; reclaim?: ReactNode; status?: ReactNode; menu?: ReactNode;
  open: boolean; onToggle: () => void; details?: ReactNode; showDetails?: boolean; tone?: "selected" | "error"; children: ReactNode;
}) {
  const id = useId();
  return <section className={cx("dupg", tone && `is-${tone}`)} aria-label={label}>
    <header className="dupg-hd">
      <button type="button" className="dupg-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <ChevronRight size={14} aria-hidden="true" className="dupg-chevron" />
        <span className="dupg-title"><b title={label}>{title}</b><span className="dupg-meta">{meta}</span></span>
      </button>
      {reclaim && <span className="dupg-reclaim">{reclaim}</span>}
      {status}
      {menu}
    </header>
    {details !== undefined && <div className={cx("dup-reveal", showDetails && "open")} inert={!showDetails}><div>{details}</div></div>}
    <div id={id} className={cx("dup-reveal", open && "open")} inert={!open}><div>{children}</div></div>
  </section>;
}

export function DupDetails({ rows }: { rows: [string, ReactNode, string?][] }) {
  return <dl className="dup-details">
    {rows.map(([term, value, className]) => <div key={term}><dt>{term}</dt><dd className={className}>{value}</dd></div>)}
  </dl>;
}

export function DupItemList({ size, children }: { size: FileViewSize; children: ReactNode }) {
  return <div className={`dupi-list dupi-${size}`} role="list">{children}</div>;
}

/** One copy inside a group: checkbox and preview, name and Keep/Remove status, size and date, details on demand. */
export function DupItem({ name, sub, preview, status, size, date, kind, selected, disabled, onSelect, details, tone, selectLabel }: {
  name: string; sub?: ReactNode; preview: ReactNode; status?: ReactNode; size: ReactNode; date?: ReactNode; kind?: ReactNode;
  selected: boolean; disabled?: boolean; onSelect: (on: boolean) => void; details?: ReactNode; tone?: "keep" | "remove"; selectLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div role="listitem" className={cx("dupi", selected && "selected", tone && `is-${tone}`, disabled && "locked")}>
    <label className="dupi-main">
      <input type="checkbox" checked={selected} disabled={disabled} aria-label={selectLabel ?? `Remove ${name}`} onChange={(event) => onSelect(event.target.checked)} />
      <span className="dupi-thumb">{preview}</span>
      <span className="dupi-text">
        <span className="dupi-name" title={name}>{name}</span>
        <span className="dupi-sub">{status}{sub && <span className="dupi-where">{sub}</span>}</span>
      </span>
    </label>
    <span className="dupi-facts">
      {kind && <span className="dupi-kind">{kind}</span>}
      <span className="dupi-size">{size}</span>
      {date && <span className="dupi-date">{date}</span>}
    </span>
    {details && <button type="button" className="dupi-more" aria-label={`Details for ${name}`} title="Details" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <Info size={14} aria-hidden="true" />
    </button>}
    {details && <div id={id} className={cx("dup-reveal dupi-details", open && "open")} inert={!open}><div>{details}</div></div>}
  </div>;
}
