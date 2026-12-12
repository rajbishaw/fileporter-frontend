import type { FileItem, PathMode, Platform } from "../types";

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

/** Groups files by checksum; only groups with more than one copy are duplicates. */
export function dupGroups(files: FileItem[]): FileItem[][] {
  const m: Record<string, FileItem[]> = {};
  files.forEach((x) => (m[x.hash] = m[x.hash] || []).push(x));
  return Object.values(m).filter((g) => g.length > 1);
}

/** Copies other than the first in each group are suggested for removal unless the user changed them. */
export const isDupSelected = (sel: Record<number, boolean>, id: number, index: number) => sel[id] ?? index > 0;

export const sum = (items: { size: number }[]) => items.reduce((a, b) => a + b.size, 0);

export const binName = (plat: Platform) => (plat === "mac" ? "Trash" : "Recycle Bin");
export const fileManager = (plat: Platform) => (plat === "mac" ? "Finder" : "Explorer");
export const modKey = (plat: Platform) => (plat === "mac" ? "⌘" : "Ctrl");
