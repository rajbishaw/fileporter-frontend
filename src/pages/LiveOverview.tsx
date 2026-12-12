import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { Device } from "@bindings/Device";
import type { DuplicatesPage } from "@bindings/DuplicatesPage";
import type { OperationSummary } from "@bindings/OperationSummary";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";

/** One card's data: loaded on its own, so one failing call never hides the rest. */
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
  const [scan, setScan] = useState<Slot<ScanSummary | null>>({});
  const [dupes, setDupes] = useState<Slot<DuplicatesPage | null>>({});
  const [devices, setDevices] = useState<Slot<Device[]>>({});
  const [history, setHistory] = useState<Slot<OperationSummary[]>>({});
  const [transfers, setTransfers] = useState<Slot<TransferSummary[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const gen = ++generation;
      const [latest, nearby, recent, recentTransfers] = await Promise.all([
        load(api.scansLatest()),
        load(api.devicesList()),
        load(api.historyList({ limit: 5 }).then((p) => p.items)),
        load(api.transfersList({ limit: 5 }).then((p) => p.items)),
      ]);
      // Totals only: one group is enough to get groupCount and recoverableBytes.
      const scanId = latest.data?.scanId;
      const dup: Slot<DuplicatesPage | null> = scanId ? await load(api.duplicatesList({ scanId, limit: 1 })) : { data: null };
      if (!active || gen !== generation) return;
      setScan(latest);
      setDevices(nearby);
      setHistory(recent);
      setTransfers(recentTransfers);
      setDupes(dup);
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

  // Paired = trusted, whether online now ("trusted") or not ("unavailable").
  const paired = (devices.data ?? []).filter((d) => d.state === "trusted" || d.state === "unavailable");
  const online = paired.filter((d) => d.state === "trusted").length;
  const s = scan.data;
  const d = dupes.data;
  const last = transfers.data?.[0];

  return (
    <>
      <div className="grid g4">
        <div className="card">
          <div className="muted small">Files scanned</div>
          <div className="stat">{s ? s.filesScanned.toLocaleString() : "—"}</div>
          {s && <div className="small muted">{s.folderName} · {fmt(s.totalBytes)}</div>}
          <Failed e={scan.error} />
          <button className="btn sm pri mt-2" onClick={() => go("scan")}>{s ? "Browse files" : "Scan a folder"}</button>
        </div>
        <div className="card">
          <div className="muted small">Duplicate groups</div>
          <div className="stat">{d && d.groupCount > 0 ? d.groupCount.toLocaleString() : "—"}</div>
          <div className="small muted">
            {!s ? "Scan a folder first" : d && d.groupCount > 0 ? `${fmt(d.recoverableBytes)} you could free · ${d.fileCount.toLocaleString()} files` : "Not checked yet, or none found"}
          </div>
          <Failed e={dupes.error} />
          <button className="btn sm mt-2" disabled={!s} onClick={() => go("duplicates")}>{d && d.groupCount > 0 ? "Review duplicates" : "Find duplicates"}</button>
        </div>
        <div className="card">
          <div className="muted small">Paired computers</div>
          <div className="stat">{paired.length}</div>
          <div className="small muted">{paired.length ? `${online} online now · ${paired.map((p) => p.name).join(", ")}` : "None paired yet"}</div>
          <Failed e={devices.error} />
          <button className="btn sm pri mt-2" onClick={() => go("devices")}>Nearby devices</button>
        </div>
        <div className="card">
          <div className="muted small">Last transfer</div>
          <div className="stat">{last ? (last.direction === "sent" ? "Sent" : "Received") : "—"}</div>
          {last && <div className="small muted">{last.fileCount} {last.fileCount === 1 ? "file" : "files"} · {fmt(last.totalBytes)} · {last.state}</div>}
          <Failed e={transfers.error} />
          <button className="btn sm mt-2" onClick={() => go("send")}>Send files</button>
        </div>
      </div>

      <div className="grid g2 mt-4">
        <div>
          <h2 className="sect">Recent activity</h2>
          <div className="card">
            <Failed e={history.error} />
            {history.data?.length ? history.data.map((entry) => (
              <div className="row py-2" key={entry.operationId}>
                <b className="flex-1">{entry.title}</b><span className="small muted">{entry.status} · {entry.detail}</span>
              </div>
            )) : !history.error && <p className="small muted">No operations yet.</p>}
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
                <span className="small muted">{entry.direction === "sent" ? "to" : "from"} {entry.deviceName} · {entry.state}</span>
              </div>
            )) : !transfers.error && <p className="small muted">No transfers yet.</p>}
            <button className="btn sm mt-2" onClick={() => go("transfers")}>View transfers</button>
          </div>
        </div>
      </div>
    </>
  );
}
