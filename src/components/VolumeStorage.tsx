import { useCallback, useEffect, useState } from "react";
import type { PingResponse } from "@bindings/PingResponse";
import type { VolumeStorageSummary } from "@bindings/VolumeStorageSummary";
import { api } from "../backend/api";
import { hasCommand } from "../backend/features";
import { fmt } from "../lib/format";

export function useVolumeStorage(ping?: PingResponse | null) {
  const [summary, setSummary] = useState<VolumeStorageSummary | null>(null);
  const [error, setError] = useState(false);
  const supported = hasCommand(ping, "storage_volumes");
  const reload = useCallback(async () => {
    if (!supported) { setSummary(null); return; }
    try { setSummary(await api.storageVolumes()); setError(false); }
    catch (e) { setError(true); throw e; }
  }, [supported]);
  useEffect(() => { void reload().catch(() => {}); }, [reload]);
  return { summary, error, supported, reload };
}

export function VolumeList({ summary, error, supported }: {
  summary: VolumeStorageSummary | null; error: boolean; supported: boolean;
}) {
  if (!supported) return <p className="sto-note">Local volume statistics require a newer backend.</p>;
  if (error) return <p className="sto-note" role="alert">Couldn’t load local volumes. Refresh to try again.</p>;
  if (!summary) return <p className="sto-note">Loading local volumes…</p>;
  if (!summary.supported) return <p className="sto-note">Local volume statistics are not supported on this platform.</p>;
  if (!summary.volumes.length) return <p className="sto-note">No local disk-backed volumes found.</p>;
  const value = (bytes: number | null) => bytes == null ? "Unavailable" : fmt(bytes);
  return <div>
    <p className="sto-note">Mounted local volumes; volumes may share capacity. Values are not additive.</p>
    {summary.volumes.map((volume) => <div key={volume.mountPath} className="sto-others">
      <b>{volume.displayName}</b> <span>{volume.mountPath}</span>
      <dl className="sto-figs">
        <div><dt>Total</dt><dd>{value(volume.totalBytes)}</dd></div>
        <div><dt>Free</dt><dd>{value(volume.freeBytes)}</dd></div>
        <div><dt>Available to you</dt><dd>{value(volume.availableBytes)}</dd></div>
        <div><dt>Available for important use</dt><dd>{value(volume.importantUsageAvailableBytes)}</dd></div>
        <div><dt>Purgeable</dt><dd>{value(volume.purgeableBytes)}</dd></div>
        <div><dt>APFS snapshots</dt><dd>{volume.snapshotCount == null ? "Unavailable" : volume.snapshotCount.toLocaleString()}</dd></div>
        <div><dt>Purgeable snapshots</dt><dd>{volume.purgeableSnapshotCount == null ? "Unavailable" : volume.purgeableSnapshotCount.toLocaleString()}</dd></div>
      </dl>
    </div>)}
    <p className="sto-note">Important-use capacity is a separate macOS estimate, not purgeable space. Snapshot counts describe the mounted APFS volume, not snapshot sizes.</p>
  </div>;
}
