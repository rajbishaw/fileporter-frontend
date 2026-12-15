import { useEffect, useState } from "react";
import type { PingResponse } from "@bindings/PingResponse";
import { api } from "./api";
import { onBackendEvent } from "./events";
import { hasCommand } from "./features";

/** Counts shown on the Organize tabs and Scan chips; each is undefined when the backend can't provide it. */
export interface OrganizeCounts { organise?: number; duplicateFiles?: number; duplicateGroups?: number; large?: number }

const cache = new Map<string, Promise<OrganizeCounts>>();
const listeners = new Set<() => void>();
let watching = false;

function watch() {
  if (watching) return;
  watching = true;
  onBackendEvent((event) => {
    if (event.name !== "scan://completed" && event.name !== "op://completed") return;
    cache.clear();
    listeners.forEach((listener) => listener());
  });
}

async function load(scanId: string, ping?: PingResponse | null): Promise<OrganizeCounts> {
  const [dups, totals, preview] = await Promise.allSettled([
    // Same source as the Duplicates list, so the chip matches what it shows.
    api.duplicatesList({ scanId, limit: 1 }),
    hasCommand(ping, "suggestions_list") ? api.suggestionsList({ scanId, limit: 1 }).then((page) => page.totals) : Promise.reject(),
    api.categorizePreview({ scanId }).then((plan) => plan.actionCount),
  ]);
  const dup = dups.status === "fulfilled" && dups.value.checked ? dups.value : undefined;
  const large = totals.status === "fulfilled" ? totals.value.find((total) => total.kind === "large") : undefined;
  return {
    organise: preview.status === "fulfilled" ? preview.value : undefined,
    duplicateFiles: dup?.fileCount,
    duplicateGroups: dup?.groupCount,
    large: totals.status === "fulfilled" ? large?.count ?? 0 : undefined,
  };
}

/** Shared, cached per scan and refreshed after scans and operations finish. */
export function useOrganizeCounts(scanId: string | undefined, ping?: PingResponse | null): OrganizeCounts {
  const [counts, setCounts] = useState<OrganizeCounts>({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    watch();
    const listener = () => setRevision((value) => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  useEffect(() => {
    if (!scanId) { setCounts({}); return; }
    let active = true;
    let pending = cache.get(scanId);
    if (!pending) { pending = load(scanId, ping); cache.set(scanId, pending); }
    pending.then((value) => { if (active) setCounts(value); }).catch(() => {});
    return () => { active = false; };
  }, [scanId, ping, revision]);
  return counts;
}
