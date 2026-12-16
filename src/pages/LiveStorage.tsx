import { useCallback, useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { useComputerAccess } from "../components/ComputerAccess";
import { useVolumeStorage } from "../components/VolumeStorage";
import { SavingsWidget } from "../components/SavingsWidget";
import { DiskStorage, useIndexedBreakdown } from "../components/StorageBreakdown";
import { SpaceInsights } from "../components/SpaceInsights";
import { withContextSort } from "../lib/navigation";
import { useApp } from "../state/AppContext";
import { useScope } from "../state/scope";

/** Insights → Storage Analytics: disk space, file types per authorised location, and what FilePorter has saved. */
export function LiveStorage() {
  const { go, state } = useApp();
  const volumes = useVolumeStorage(state.backend?.ping);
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
  // Reload indexed-location information after grants change.
  const folderCount = access.folders?.length;
  useEffect(() => { if (folderCount !== undefined) void reload().catch(() => {}); }, [folderCount, reload]);
  const breakdown = useIndexedBreakdown(access.folders, summary);

  if (!summary && !error) return <div className="ovx-access-loading"><span className="spin" aria-hidden="true" /> Loading storage…</div>;
  return <div className="ovx">
    {error && <div className="banner err" role="alert">Couldn’t load storage. {error.message}</div>}
    <div className="ovx-primary">
      <DiskStorage volumes={volumes} breakdown={breakdown} onRefresh={async () => { await Promise.all([reload(), volumes.reload()]); if (breakdown.locations.length) await access.index(breakdown.locations); }}
        onIndex={(folders) => { void access.index(folders); }} indexing={!!access.run}
        onCategories={(kind) => { if (access.folders) scope.chooseAll(access.folders); go("scan", withContextSort({ kind })); }} />
      <SavingsWidget lifetime={summary?.lifetime} revision={summary} />
      <SpaceInsights ping={state.backend?.ping} />
    </div>
  </div>;
}
