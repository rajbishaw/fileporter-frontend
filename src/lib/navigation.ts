import type { FileKind } from "@bindings/FileKind";
import type { PageKey } from "../types";

/** Overview insight that Scan & Organize narrows its file list to. */
export type OrganizeFocus = "large" | "duplicates" | "organise";

/** Context passed to Scan & Organize; encoded in the URL so Back, Forward and reload keep it. */
export interface ScanFilter {
  focus?: OrganizeFocus;
  kind?: FileKind;
}

/** Backend default for `large` suggestions (`LARGE_FILE_BYTES`); Overview's Large files count uses it too. */
export const LARGE_FILE_BYTES = 500_000_000;

export const FOCUS_LABELS: Record<OrganizeFocus, string> = {
  large: "Large files",
  duplicates: "Duplicate files",
  organise: "Files to organise",
};

const PAGES: readonly PageKey[] = ["overview", "scan", "categories", "duplicates", "rules", "history", "devices", "send", "transfers", "storage", "ai", "search", "qr", "settings"];
const FOCI: readonly OrganizeFocus[] = ["large", "duplicates", "organise"];
const KINDS: readonly FileKind[] = ["document", "image", "video", "audio", "archive", "code", "other"];

export function sameScanFilter(a: ScanFilter | null, b: ScanFilter | null): boolean {
  return (a?.focus ?? "") === (b?.focus ?? "") && (a?.kind ?? "") === (b?.kind ?? "");
}

/** Reads `?page=scan&show=large&type=video`; unknown values are ignored. */
export function parseLocation(search: string): { page: PageKey; filter: ScanFilter | null } | null {
  const params = new URLSearchParams(search);
  const page = params.get("page") as PageKey | null;
  if (!page || !PAGES.includes(page)) return null;
  if (page !== "scan") return { page, filter: null };
  const focus = params.get("show") as OrganizeFocus | null;
  const kind = params.get("type") as FileKind | null;
  const filter: ScanFilter = {
    ...(focus && FOCI.includes(focus) ? { focus } : {}),
    ...(kind && KINDS.includes(kind) ? { kind } : {}),
  };
  return { page, filter: filter.focus || filter.kind ? filter : null };
}

export function locationSearch(page: PageKey, filter: ScanFilter | null): string {
  const params = new URLSearchParams({ page });
  if (page === "scan" && filter?.focus) params.set("show", filter.focus);
  if (page === "scan" && filter?.kind) params.set("type", filter.kind);
  return `?${params.toString()}`;
}
