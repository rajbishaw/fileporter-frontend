import type { PathMode, Platform } from "../types";

export function fmt(b: number): string {
  if (b < 1e3) return b + " B";
  if (b < 1e6) return (b / 1e3).toFixed(0) + " KB";
  if (b < 1e9) return (b / 1e6).toFixed(1) + " MB";
  return (b / 1e9).toFixed(2) + " GB";
}

export function formatPath(plat: Platform, mode: PathMode, dir: string[], name: string): string {
  const user = "yashwant";
  const parts = [...dir, name].filter(Boolean);
  if (mode === "friendly") return parts.join(" › ");
  const sep = plat === "win" ? "\\" : "/";
  const root = plat === "win" ? "C:\\Users\\" + user : "/Users/" + user;
  const full = root + sep + parts.join(sep);
  if (mode === "full") return full;
  return "…" + sep + parts.slice(name ? -2 : -1).join(sep);
}

export const modKey = (plat: Platform) => (plat === "mac" ? "⌘" : "Ctrl");
