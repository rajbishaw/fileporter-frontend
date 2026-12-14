import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { DashboardCard } from "../components/DashboardCard";
import { fmt } from "../lib/format";
import { transferStateLabel } from "../lib/transfers";
import { useApp } from "../state/AppContext";

/** Data loaded on its own, so one failing call never hides the rest. */
type Slot<T> = { data?: T; error?: AppError };

async function load<T>(p: Promise<T>): Promise<Slot<T>> {
  try {
    return { data: await p };
  } catch (e) {
    return { error: toAppError(e) };
  }
}

const Failed = ({ e }: { e?: AppError }) =>
  e ? <span className="small muted" role="alert">Couldn't load: {e.message}</span> : null;

export function LiveOverview() {
  const { go } = useApp();
  const [summary, setSummary] = useState<Slot<OverviewSummary>>({});
  const [transfers, setTransfers] = useState<Slot<TransferSummary[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const gen = ++generation;
      const [overview, recentTransfers] = await Promise.all([
        load(api.overviewSummary()),
        load(api.transfersList({ limit: 5 }).then((p) => p.items)),
      ]);
      if (!active || gen !== generation) return;
      setSummary(overview);
      setTransfers(recentTransfers);
      setLoading(false);
    };
    void refresh();
    const off = onBackendEvent((event) => {
      if (event.name === "scan://completed" || event.name === "op://completed" || event.name === "pair://result" ||
          event.name === "device://found" || event.name === "device://updated" || event.name === "device://lost" ||
          event.name === "transfer://state") void refresh();
    });
    return () => { active = false; off(); };
  }, []);

  if (loading) return <p>Loading overview…</p>;

  const o = summary.data;
  const s = o?.latestScan;
  const d = o?.duplicates;
  const last = o?.lastTransfer;
  const lifetime = o?.lifetime;

  return (
    <>
      {summary.error && <div className="banner err" role="alert">Couldn't load the overview: {summary.error.message} ({summary.error.code})</div>}
      <div className="dashboard-grid">
        <DashboardCard title="Files scanned" value={s ? s.filesScanned.toLocaleString() : "—"}
          description={s ? `${s.folderName} · ${fmt(s.totalBytes)}${s.stale ? " · files changed since this scan" : ""}` : "No folder scanned yet"}
          action={<button className="btn sm pri" onClick={() => go("scan")}>{s ? (s.stale ? "Rescan" : "Browse files") : "Scan a folder"}</button>} />
        <DashboardCard title="Duplicate groups" value={d && d.groupCount > 0 ? d.groupCount.toLocaleString() : "—"}
          description={!s ? "Scan a folder first" : !d ? "Not checked yet" : d.groupCount > 0 ? `${fmt(d.recoverableBytes)} you could free · ${d.fileCount.toLocaleString()} files` : "None found"}
          action={<button className="btn sm" disabled={!s} onClick={() => go("duplicates")}>{d && d.groupCount > 0 ? "Review duplicates" : "Find duplicates"}</button>} />
        <DashboardCard title="Paired computers" value={o ? o.devices.paired : "—"}
          description={o ? (o.devices.paired ? `${o.devices.online} online now` : "None paired yet") : <Failed e={summary.error} />}
          action={<button className="btn sm pri" onClick={() => go("devices")}>Nearby devices</button>} />
        <DashboardCard title="Last transfer" value={last ? (last.direction === "sent" ? "Sent" : "Received") : "—"}
          description={last ? `${last.fileCount} ${last.fileCount === 1 ? "file" : "files"} · ${fmt(last.totalBytes)} · ${transferStateLabel(last.state, last.reason)}` : "No transfers yet"}
          action={<button className="btn sm" onClick={() => go("send")}>Send files</button>} />
      </div>

      {lifetime && <div className="card row mt-4">
        <b>So far FilePorter has</b>
        <span>freed <b>{fmt(lifetime.bytesFreed)}</b></span>
        <span>· removed <b>{lifetime.duplicatesRemoved.toLocaleString()}</b> duplicates</span>
        <span>· organised <b>{lifetime.filesOrganised.toLocaleString()}</b> files</span>
      </div>}

      {!!o?.folders.length && <>
        <h2 className="sect mt-4">Disk space</h2>
        <div className="card">
          {o.folders.map((folder) => {
            const used = folder.totalBytes && folder.freeBytes !== undefined ? folder.totalBytes - folder.freeBytes : undefined;
            const percent = used !== undefined && folder.totalBytes ? Math.min(100, (used / folder.totalBytes) * 100) : 0;
            return <div className="py-2" key={folder.folderId}>
              <div className="row"><b className="flex-1">{folder.displayName}</b>
                <span className="small muted">{!folder.available ? "Unavailable" : folder.freeBytes !== undefined && folder.totalBytes ? `${fmt(folder.freeBytes)} free of ${fmt(folder.totalBytes)}` : "Free space unknown"}</span></div>
              {folder.available && used !== undefined && <div className="bar mt-2" role="progressbar" aria-label={`${folder.displayName} disk usage`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><i style={{ width: `${percent}%` }}></i></div>}
            </div>;
          })}
        </div>
      </>}

      <div className="grid g2 mt-4">
        <div>
          <h2 className="sect">Recent activity</h2>
          <div className="card">
            {o?.recentHistory.length ? o.recentHistory.map((entry) => (
              <div className="row py-2" key={entry.operationId}>
                <b className="flex-1">{entry.title}</b><span className="small muted">{entry.status} · {entry.detail}</span>
              </div>
            )) : o && <p className="small muted">No operations yet.</p>}
            <button className="btn sm mt-2" onClick={() => go("history")}>View history</button>
          </div>
        </div>
        <div>
          <h2 className="sect">Recent transfers</h2>
          <div className="card">
            <Failed e={transfers.error} />
            {transfers.data?.length ? transfers.data.map((entry) => (
              <div className="row py-2" key={entry.transferId}>
                <b className="flex-1">{entry.title}</b>
                <span className="small muted">{entry.direction === "sent" ? "to" : "from"} {entry.deviceName} · {transferStateLabel(entry.state, entry.reason)}</span>
              </div>
            )) : !transfers.error && <p className="small muted">No transfers yet.</p>}
            <button className="btn sm mt-2" onClick={() => go("transfers")}>View transfers</button>
          </div>
        </div>
      </div>
    </>
  );
}
