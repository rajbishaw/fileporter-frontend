// Shared model for the Clean landing and the "Ready to clean" review: categories, items and the helpers both
// the live (desktop) and sample (browser prototype) data sources use.
import { Archive, Clock, Code2, Copy, Download, HardDrive, type LucideIcon } from "lucide-react";
import type { FileKind } from "@bindings/FileKind";
import type { SuggestionItem } from "@bindings/SuggestionItem";
import type { SuggestionKind } from "@bindings/SuggestionKind";
import type { RegenerableFolder } from "@bindings/RegenerableFolder";
import { inferFileKind } from "../../lib/categoryFiles";

export type CleanCategoryId = "duplicates" | "temporary" | "developer" | "installer" | "large" | "old";
/** The three groups the landing's breakdown links name. */
export type CleanGroup = "large" | "duplicates" | "unnecessary";

export interface CleanCategoryDef {
  id: CleanCategoryId;
  name: string;
  /** One plain line: what it is and what happens when it goes. */
  description: string;
  icon: LucideIcon;
  group: CleanGroup;
  /** Evidence-backed categories start selected; the rest never do. */
  preselect: boolean;
}

export const CATEGORY_DEFS: CleanCategoryDef[] = [
  { id: "duplicates", name: "Duplicate files", description: "Identical copies, checked byte for byte. One copy of each is always kept.", icon: Copy, group: "duplicates", preselect: true },
  { id: "temporary", name: "Temporary files", description: "Unfinished downloads and temporary files that apps no longer need.", icon: Clock, group: "unnecessary", preselect: true },
  { id: "developer", name: "Developer files", description: "Dependency and build folders that can be created again, such as node_modules.", icon: Code2, group: "unnecessary", preselect: true },
  { id: "installer", name: "Installers", description: "Installer files for apps. Once an app is installed, you rarely need these.", icon: Download, group: "unnecessary", preselect: false },
  { id: "large", name: "Large files", description: "Over 500 MB. Nothing here is selected for you, so look through them first.", icon: HardDrive, group: "large", preselect: false },
  { id: "old", name: "Old files", description: "Not changed in over a year. Nothing here is selected for you.", icon: Archive, group: "large", preselect: false },
];
export const CATEGORY_BY_ID = Object.fromEntries(CATEGORY_DEFS.map((def) => [def.id, def])) as Record<CleanCategoryId, CleanCategoryDef>;

export interface CleanItem {
  /** Unique across every scan and category; also the selection key. */
  key: string;
  category: CleanCategoryId;
  scanId: string;
  /** A file of the scan (cleanup_preview) or a whole folder (regenerable_folders_preview). */
  target: { type: "file"; fileId: string } | { type: "folder"; relPath: string };
  suggestionId?: string;
  name: string;
  /** Absolute path, display only. */
  path: string;
  /** Parent folder for display, with the home folder shown as ~. */
  folder: string;
  sizeBytes: number;
  modifiedAt?: string;
  /** Why it is listed, in plain words. */
  reason: string;
  /** FilePorter has proof it can go (identical copy, temporary or rebuildable). */
  proof: boolean;
  preselect: boolean;
  fileKind: FileKind;
  fileCount?: number;
}

export interface CleanCategory extends CleanCategoryDef {
  items: CleanItem[];
  /** Items the backend reported beyond the loaded pages (not listed or selectable here). */
  more: { count: number; bytes: number };
}

export interface CleanData {
  categories: CleanCategory[];
  totalBytes: number;
  itemCount: number;
  /** When the newest scan behind these results finished (ISO). */
  scannedAt?: string;
  /** Some scans have no finished duplicate check, so copies may be missing. */
  duplicatesUnchecked: string[];
}

export const EMPTY_DATA: CleanData = { categories: [], totalBytes: 0, itemCount: 0, duplicatesUnchecked: [] };

const KIND_TO_CATEGORY: Record<SuggestionKind, CleanCategoryId> = {
  duplicates: "duplicates", temporary: "temporary", installer: "installer", large: "large", old: "old",
};
/** A file listed for several reasons shows once, under the first of these. */
const KIND_ORDER: SuggestionKind[] = ["duplicates", "temporary", "installer", "large", "old"];

const pathKey = (path: string) => path.replace(/[\\/]+$/, "").normalize("NFC").toLowerCase();
const insideAny = (path: string, folders: string[]) => {
  const p = pathKey(path);
  return folders.some((folder) => p.startsWith(`${folder}/`) || p.startsWith(`${folder}\\`));
};

/** Parent folder of a path, with the home folder shown as ~ (e.g. ~/Downloads). */
export function displayFolder(path: string): string {
  const separator = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  const dir = path.slice(0, path.lastIndexOf(separator)) || separator;
  return dir.replace(/^\/Users\/[^/]+|^\/home\/[^/]+|^[A-Za-z]:\\Users\\[^\\]+/, "~");
}

const REGEN_PRESELECT = new Set<RegenerableFolder["kind"]>(["cache", "buildOutput"]);

export interface ScanResult {
  scanId: string;
  finishedAt: string;
  suggestions: Partial<Record<SuggestionKind, { items: SuggestionItem[]; count: number; bytes: number }>>;
  duplicatesChecked: boolean;
  folderName: string;
  regenerable: RegenerableFolder[];
}

/**
 * Turns backend suggestions into review categories. Each file shows once (see KIND_ORDER); files inside a
 * rebuildable folder are covered by that folder; a duplicate's kept copy is never offered elsewhere, so selecting
 * everything can never remove every copy of a file.
 */
export function buildCleanData(results: ScanResult[]): CleanData {
  const lists = new Map<CleanCategoryId, CleanItem[]>(CATEGORY_DEFS.map((def) => [def.id, []]));
  const more = new Map<CleanCategoryId, { count: number; bytes: number }>(CATEGORY_DEFS.map((def) => [def.id, { count: 0, bytes: 0 }]));
  for (const result of results) {
    const folders = result.regenerable.map((folder) => pathKey(folder.path));
    for (const folder of result.regenerable) {
      lists.get("developer")!.push({
        key: `${result.scanId}:dir:${folder.relPath}`, category: "developer", scanId: result.scanId,
        target: { type: "folder", relPath: folder.relPath }, name: folder.name, path: folder.path, folder: displayFolder(folder.path),
        sizeBytes: folder.sizeBytes, reason: `In ${folder.projectName || result.folderName}. Restore it with “${folder.restoreHint}”.`,
        proof: true, preselect: REGEN_PRESELECT.has(folder.kind), fileKind: "other", fileCount: folder.fileCount,
      });
    }
    const keepers = new Set(result.suggestions.duplicates?.items.map((item) => item.keepFileId).filter(Boolean) as string[]);
    const seen = new Set<string>();
    for (const kind of KIND_ORDER) {
      const list = result.suggestions[kind];
      if (!list) continue;
      const category = KIND_TO_CATEGORY[kind];
      const def = CATEGORY_BY_ID[category];
      let loadedBytes = 0;
      for (const item of list.items) {
        loadedBytes += item.sizeBytes;
        if (seen.has(item.fileId) || (kind !== "duplicates" && keepers.has(item.fileId)) || insideAny(item.path, folders)) continue;
        seen.add(item.fileId);
        lists.get(category)!.push({
          key: `${result.scanId}:${item.fileId}`, category, scanId: result.scanId, target: { type: "file", fileId: item.fileId },
          suggestionId: item.suggestionId, name: item.name, path: item.path, folder: displayFolder(item.path),
          sizeBytes: item.sizeBytes, modifiedAt: item.modifiedAt, reason: item.reason,
          proof: kind === "duplicates" || kind === "temporary", preselect: def.preselect, fileKind: inferFileKind(item.name),
        });
      }
      const extra = more.get(category)!;
      extra.count += Math.max(0, list.count - list.items.length);
      extra.bytes += Math.max(0, list.bytes - loadedBytes);
    }
  }
  const categories = CATEGORY_DEFS.map((def) => ({
    ...def, items: lists.get(def.id)!.sort((a, b) => b.sizeBytes - a.sizeBytes), more: more.get(def.id)!,
  })).filter((category) => category.items.length || category.more.count);
  const scannedAt = results.map((result) => result.finishedAt).sort().pop();
  return {
    categories,
    totalBytes: categories.reduce((sum, category) => sum + bytesOf(category.items) + category.more.bytes, 0),
    itemCount: categories.reduce((sum, category) => sum + category.items.length + category.more.count, 0),
    scannedAt,
    duplicatesUnchecked: results.filter((result) => !result.duplicatesChecked).map((result) => result.folderName),
  };
}

export const bytesOf = (items: CleanItem[]) => items.reduce((sum, item) => sum + item.sizeBytes, 0);

/** Starting selection: evidence-backed items only. */
export const preselection = (data: CleanData) => new Set(data.categories.flatMap((category) => category.items.filter((item) => item.preselect).map((item) => item.key)));

/** Bytes per landing group: large files, duplicates and unnecessary files. */
export function groupTotals(data: CleanData): Record<CleanGroup, number> {
  const totals: Record<CleanGroup, number> = { large: 0, duplicates: 0, unnecessary: 0 };
  for (const category of data.categories) totals[category.group] += bytesOf(category.items) + category.more.bytes;
  return totals;
}

/** First category of a landing group, for its breakdown link. */
export const firstOfGroup = (data: CleanData, group: CleanGroup) => data.categories.find((category) => category.group === group)?.id;

/** Short sizes for headlines: "139 GB", "2.8 GB", "640 MB". */
export function size(bytes: number): string {
  if (bytes < 1e3) return `${bytes} B`;
  const [value, unit] = bytes < 1e6 ? [bytes / 1e3, "KB"] : bytes < 1e9 ? [bytes / 1e6, "MB"] : bytes < 1e12 ? [bytes / 1e9, "GB"] : [bytes / 1e12, "TB"];
  return `${value >= 100 || unit === "KB" ? Math.round(value) : value >= 10 ? Math.round(value) : value.toFixed(1)} ${unit}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "just now", "5 minutes ago", "3 days ago", "4 months ago". */
export function ago(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.round(hours / 24);
  if (days < 31) return `${plural(days, "day")} ago`;
  const months = Math.round(days / 30.4);
  if (months < 12) return `${plural(months, "month")} ago`;
  return `${plural(Math.round(months / 12), "year")} ago`;
}

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
