import type { CSSProperties } from "react";
import { cx } from "../../lib/cx";

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function lastUsedText(days: number) {
  if (days <= 0) return "active today";
  if (days === 1) return "active yesterday";
  if (days < 14) return `last used ${days} days ago`;
  if (days < 60) return `last used ${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `last used ${Math.round(days / 30)} months ago`;
  return "last used over a year ago";
}

/** Letter tile standing in for the app icon. */
export function AppIcon({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" }) {
  return (
    <span className={cx("apps-icon", size === "sm" && "sm")} style={{ "--ac": color } as CSSProperties} aria-hidden="true">
      {name.slice(0, 1)}
    </span>
  );
}

/** Native checkbox inside a 28px label so the hit target is comfortable. */
export function Check({ checked, label, onChange, disabled }: { checked: boolean; label: string; onChange: () => void; disabled?: boolean }) {
  return (
    <label className="apps-check">
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} aria-label={label} />
    </label>
  );
}
