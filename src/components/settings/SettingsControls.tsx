import { useId, type ReactNode } from "react";
import { AlertCircle, Check, ChevronRight } from "lucide-react";
import { cx } from "../../lib/cx";

/** A titled group of rows. Titles are sentence case, not tracked uppercase eyebrows. */
export function SettingsGroup({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="st-group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {hint && <p className="st-group-hint">{hint}</p>}
      <div className="st-rows">{children}</div>
    </section>
  );
}

/** Advanced options, collapsed until asked for. */
export function SettingsMore({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <details className="st-more">
      <summary><ChevronRight size={14} aria-hidden="true" />{title}</summary>
      <div className="st-more-body">
        {hint && <p className="st-group-hint">{hint}</p>}
        {children}
      </div>
    </details>
  );
}

export const hintId = (id: string) => `${id}-hint`;
export const errorId = (id: string) => `${id}-error`;
/** `aria-describedby` for a control in a row: its hint, then its error. */
export const describedBy = (id: string, hint: boolean, error?: string | null) =>
  [hint && hintId(id), error && errorId(id)].filter(Boolean).join(" ") || undefined;

/**
 * Title and one plain hint on the left, the control on the right.
 * With `id`, the title is a <label> for the control with that id (inputs, selects and switches alike).
 */
export function SettingRow({ id, title, hint, hintClassName, error, stack, children }: {
  id?: string;
  title: ReactNode;
  hint?: ReactNode;
  hintClassName?: string;
  error?: string | null;
  stack?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cx("st-row", stack && "stack")}>
      <div className="st-row-text">
        {id ? <label className="st-row-title" htmlFor={id}>{title}</label> : <span className="st-row-title">{title}</span>}
        {hint && <span className={cx("st-row-hint", hintClassName)} id={id ? hintId(id) : undefined}>{hint}</span>}
      </div>
      {(children || error) && <div className={cx("st-row-ctl", error && "has-error")}>
        {children}
        {error && <p className="st-field-error" id={id ? errorId(id) : undefined}><AlertCircle size={13} aria-hidden="true" />{error}</p>}
      </div>}
    </div>
  );
}

/** An on/off switch. Name it with a row label (`id` + SettingRow) or `label`. */
export function Switch({ id, checked, disabled, label, describedBy: description, onChange }: {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  label?: string;
  describedBy?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button id={id} type="button" role="switch" className="st-switch" aria-checked={checked} aria-label={label}
      aria-describedby={description} disabled={disabled} onClick={() => onChange(!checked)}>
      <span aria-hidden="true" />
    </button>
  );
}

/** A small set of mutually exclusive choices shown side by side. */
export function Segmented<T extends string>({ label, value, options, onChange, disabled }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="st-seg" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" aria-pressed={value === option} disabled={disabled} onClick={() => onChange(option)}>{text}</button>
      ))}
    </div>
  );
}

export type StatusTone = "ok" | "warn" | "err" | "mute";
export function Status({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <span className={cx("st-status", tone)}>{tone === "ok" && <Check size={14} aria-hidden="true" />}{children}</span>;
}

/** Ready-made choices for undo history; a saved value outside them is kept as its own option. */
const RETENTION_PRESETS: [number, string][] = [[30, "30 days"], [90, "90 days"], [180, "6 months"], [365, "1 year"], [0, "Forever"]];
export function RetentionSelect({ id, value, disabled, describedBy: description, onChange }: {
  id: string;
  value: number;
  disabled?: boolean;
  describedBy?: string;
  onChange: (days: number) => void;
}) {
  const options = RETENTION_PRESETS.some(([days]) => days === value) ? RETENTION_PRESETS
    : [...RETENTION_PRESETS.slice(0, -1), [value, `${value.toLocaleString()} ${value === 1 ? "day" : "days"}`] as [number, string], RETENTION_PRESETS[RETENTION_PRESETS.length - 1]]
      .sort((a, b) => (a[0] || Infinity) - (b[0] || Infinity));
  return (
    <select id={id} className="st-select" value={value} disabled={disabled} aria-describedby={description}
      onChange={(event) => onChange(Number(event.target.value))}>
      {options.map(([days, text]) => <option key={days} value={days}>{text}</option>)}
    </select>
  );
}

/** Keys of a keyboard shortcut. */
export function Keys({ keys }: { keys: string[] }) {
  return <span className="st-keys">{keys.map((key) => <kbd key={key} className="kbd">{key}</kbd>)}</span>;
}
