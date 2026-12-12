import type { ReactNode } from "react";
import { useApp } from "../state/AppContext";
import type { OpStatus, PageKey } from "../types";
import { cx } from "../lib/cx";

export function FutureChip({ className }: { className?: string }) {
  return <span className={cx("chip future", className)}>Future</span>;
}

const STATUS: Record<OpStatus, [string, string]> = {
  completed: ["ok", "Completed"],
  partial: ["warn", "Partial"],
  undone: ["mute", "Undone"],
  failed: ["err", "Failed"],
  cancelled: ["warn", "Cancelled"],
};

export function StatusChip({ status }: { status: OpStatus }) {
  const [tone, label] = STATUS[status];
  return <span className={`chip ${tone}`}>{label}</span>;
}

export function EmptyBox({ icon, title, text = "", children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}

/** "Preview state" pills in the page header that force a page into a demo state. */
export function StateSwitch({ page, options }: { page: PageKey; options: [string, string][] }) {
  const { state, setPreviewState } = useApp();
  const cur = state.states[page] || "live";
  return (
    <div className="statesw">
      <span>Preview state:</span>
      {[["live", "Live flow"], ...options].map(([k, l]) => (
        <button key={k} className={cur === k ? "on" : ""} onClick={() => setPreviewState(page, k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function NeedScan() {
  const { go } = useApp();
  return (
    <EmptyBox icon="🔍" title="Scan a folder first" text="This screen uses results from the last scan.">
      <button className="btn pri" onClick={() => go("scan")}>
        Go to Scan & Organize
      </button>
    </EmptyBox>
  );
}

/** Name-conflict policy picker used by every preview dialog. */
export function CollisionSelect({ value, onChange }: { value: string; onChange: (v: "keep" | "skip" | "replace") => void }) {
  return (
    <div className="row mt-3">
      <span className="small">
        <b>If a name already exists:</b>
      </span>
      <select value={value} onChange={(e) => onChange(e.target.value as "keep" | "skip" | "replace")}>
        <option value="keep">Keep both (add “ (2)”)</option>
        <option value="skip">Skip that file</option>
        <option value="replace">Replace existing</option>
      </select>
    </div>
  );
}
