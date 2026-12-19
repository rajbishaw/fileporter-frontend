import type { FileKind } from "@bindings/FileKind";
import type { FileSortKey } from "@bindings/FileSortKey";
import type { PageKey } from "../types";

/** Overview insight that Scan & Organize narrows its file list to. */
export type OrganizeFocus = "large" | "duplicates" | "organise";

/** Context passed to Scan & Organize; encoded in the URL so Back, Forward and reload keep it. */
export interface ScanFilter {
  focus?: OrganizeFocus;
  kind?: FileKind;
  sort?: FileSortKey;
  descending?: boolean;
}

/**
 * Most useful order for each Overview context: biggest first for large files and a type's storage,
 * most space to free first for duplicates (backend `recoverableBytes`), and by type for organise
 * moves (the preview has no priority score; its destinations are category folders).
 */
export function withContextSort(filter: ScanFilter): ScanFilter {
  if (filter.sort) return filter;
  if (filter.focus === "organise") return { ...filter, sort: "kind" };
  return { ...filter, sort: "largest" };
}

/** Drops empty fields; null means All files in the default order. */
export function normalizeScanFilter(filter: ScanFilter | null): ScanFilter | null {
  if (!filter) return null;
  const next: ScanFilter = {
    ...(filter.focus ? { focus: filter.focus } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.sort && (filter.sort !== "name" || filter.descending) ? { sort: filter.sort } : {}),
    ...(filter.descending && filter.sort !== "largest" ? { descending: true } : {}),
  };
  return Object.keys(next).length ? next : null;
}

/** Scan, Plan and Duplicates are tabs of one Organize workspace; each keeps its own page key and URL. */
export const ORGANIZE_TABS: readonly [PageKey, string][] = [["scan", "Scan"]];
export const isOrganizePage = (page: PageKey) => page === "scan" || page === "categories" || page === "duplicates";

// The Scan tab's filter, so returning to Scan from Plan, Duplicates or the top nav restores it.
let lastScanFilter: ScanFilter | null = null;
export const rememberScanFilter = (filter: ScanFilter | null) => { lastScanFilter = filter; };
export const rememberedScanFilter = () => lastScanFilter;

/** Backend default for `large` suggestions (`LARGE_FILE_BYTES`); Overview's Large files count uses it too. */
export const LARGE_FILE_BYTES = 500_000_000;

export const FOCUS_LABELS: Record<OrganizeFocus, string> = {
  large: "Large files",
  duplicates: "Duplicate files",
  organise: "Files to organise",
};

const PAGES: readonly PageKey[] = ["overview", "review", "apps", "scan", "categories", "duplicates", "rules", "history", "devices", "send", "transfers", "storage", "ai", "search", "qr", "settings"];
const FOCI: readonly OrganizeFocus[] = ["large", "duplicates", "organise"];
const KINDS: readonly FileKind[] = ["document", "image", "video", "audio", "archive", "code", "other"];
const SORTS: readonly FileSortKey[] = ["name", "kind", "size", "modified", "location", "largest"];

export function sameScanFilter(a: ScanFilter | null, b: ScanFilter | null): boolean {
  return (a?.focus ?? "") === (b?.focus ?? "") && (a?.kind ?? "") === (b?.kind ?? "") &&
    (a?.sort ?? "name") === (b?.sort ?? "name") && !!a?.descending === !!b?.descending;
}

/** Reads `?page=scan&show=large&type=video&sort=size&dir=desc`; unknown values are ignored. */
export function parseLocation(search: string): { page: PageKey; filter: ScanFilter | null } | null {
  const params = new URLSearchParams(search);
  const page = params.get("page") as PageKey | null;
  // The old Plan/Organise tab was removed; its links open Scan's "To organise" view.
  if (page === "categories") return { page: "scan", filter: { focus: "organise" } };
  if (page === "duplicates") return { page: "scan", filter: { focus: "duplicates" } };
  if (!page || !PAGES.includes(page)) return null;
  if (page !== "scan") return { page, filter: null };
  const focus = params.get("show") as OrganizeFocus | null;
  const kind = params.get("type") as FileKind | null;
  const sort = params.get("sort") as FileSortKey | null;
  const filter = normalizeScanFilter({
    ...(focus && FOCI.includes(focus) ? { focus } : {}),
    ...(kind && KINDS.includes(kind) ? { kind } : {}),
    ...(sort && SORTS.includes(sort) ? { sort } : {}),
    ...(params.get("dir") === "desc" ? { descending: true, sort: sort && SORTS.includes(sort) ? sort : "name" } : {}),
  });
  return { page, filter };
}

export function locationSearch(page: PageKey, filter: ScanFilter | null): string {
  const params = new URLSearchParams({ page });
  if (page === "scan" && filter?.focus) params.set("show", filter.focus);
  if (page === "scan" && filter?.kind) params.set("type", filter.kind);
  if (page === "scan" && filter?.sort) params.set("sort", filter.sort);
  if (page === "scan" && filter?.descending) params.set("dir", "desc");
  return `?${params.toString()}`;
}

/** Storage Analytics is available only in the desktop development build. */
export const LIVE_DESKTOP_PAGES: ReadonlySet<PageKey> = new Set<PageKey>(import.meta.env?.DEV ? ["storage"] : []);
