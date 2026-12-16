import { useCallback, useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { disksFrom, useComputerAccess } from "../components/ComputerAccess";
import { SavingsWidget } from "../components/SavingsWidget";
import { DiskStorage, useIndexedBreakdown } from "../components/StorageBreakdown";
import { withContextSort } from "../lib/navigation";
import { useApp } from "../state/AppContext";
import { useScope } from "../state/scope";

/** Insights → Storage Analytics: disk space, file types per authorised location, and what FilePorter has saved. */
export function LiveStorage() {
  const { go } = useApp();
  const access = useComputerAccess();
  const scope = useScope("cleanup");
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const reload = useCallback(async () => {
    try { setSummary(await api.overviewSummary()); setError(null); } catch (e) { setError(toAppError(e)); throw e; }
  }, []);
  useEffect(() => {
    void reload().catch(() => {});
    return onBackendEvent((event) => {
      if (event.name === "scan://completed" || event.name === "op://completed" || event.name === "folder://changed") void reload().catch(() => {});
    });
  }, [reload]);
  // Granting or removing access changes which disks the backend reports.
  const folderCount = access.folders?.length;
  useEffect(() => { if (folderCount !== undefined) void reload().catch(() => {}); }, [folderCount, reload]);
  const breakdown = useIndexedBreakdown(access.folders, summary);
  const disks = disksFrom(access.folders ?? [], summary?.folders ?? []);
  const main = disks.find((disk) => disk.system) ?? null;

  if (!summary && !error) return <div className="ovx-access-loading"><span className="spin" aria-hidden="true" /> Loading storage…</div>;
  return <div className="ovx">
    {error && <div className="banner err" role="alert">Couldn’t load storage. {error.message}</div>}
    <div className="ovx-primary">
      <DiskStorage disk={main} others={disks.filter((disk) => disk !== main)} breakdown={breakdown} onRefresh={async () => { await reload(); if (breakdown.locations.length) await access.index(breakdown.locations); }}
        onIndex={(folders) => { void access.index(folders); }} indexing={!!access.run}
        onCategories={(kind) => { if (access.folders) scope.chooseAll(access.folders); go("scan", withContextSort({ kind })); }}
        emptyText={access.folders?.length ? "Disk space for your startup disk appears once a location on it is authorised." : "Disk space appears once you authorise a location on this computer. Use Grant computer access on Overview."} />
      <SavingsWidget lifetime={summary?.lifetime} revision={summary} />
    </div>
  </div>;
}
