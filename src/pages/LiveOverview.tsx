import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { Device } from "@bindings/Device";
import type { OperationSummary } from "@bindings/OperationSummary";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { useApp } from "../state/AppContext";

export function LiveOverview() {
  const { go } = useApp();
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [history, setHistory] = useState<OperationSummary[]>([]);
  const [transfers, setTransfers] = useState<TransferSummary[]>([]);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      Promise.all([api.scansLatest(), api.devicesList(), api.historyList({ limit: 4 }), api.transfersList({ limit: 4 })])
        .then(([latest, nearby, recent, recentTransfers]) => {
          if (!active) return;
          setScan(latest);
          setDevices(nearby);
          setHistory(recent.items);
          setTransfers(recentTransfers.items);
          setError(null);
        })
        .catch((e: unknown) => { if (active) setError(toAppError(e)); })
        .finally(() => { if (active) setLoading(false); });
    };
    refresh();
    const off = onBackendEvent((event) => {
      if (event.name === "scan://completed" || event.name === "op://completed" ||
          event.name === "device://found" || event.name === "device://updated" || event.name === "device://lost" ||
          event.name === "transfer://state") refresh();
    });
    return () => { active = false; off(); };
  }, []);

  return (
    <>
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not load overview." : error.message} ({error.code})</div>}
      {loading ? <p>Loading overview…</p> : !error && (
        <>
          <div className="grid g3">
            <div className="card">
              <div className="muted small">Files scanned</div><div className="stat">{scan?.filesScanned ?? "—"}</div>
              <button className="btn sm pri mt-2" onClick={() => go("scan")}>{scan ? "Browse files" : "Scan a folder"}</button>
            </div>
            <h2 className="sect">Recent transfers</h2>
            <div className="card">
              {transfers.length ? transfers.map((entry) => (
                <div className="row py-2" key={entry.transferId}>
                  <b>{entry.title}</b><span className="small muted">{entry.deviceName} · {entry.state}</span>
                </div>
              )) : <p className="small muted">No transfers yet.</p>}
              <button className="btn sm" onClick={() => go("transfers")}>View transfers</button>
            </div>
            <div className="card"><div className="muted small">Duplicate groups</div><div className="stat">—</div><button className="btn sm mt-2" onClick={() => go("duplicates")}>Find duplicates</button></div>
            <div className="card"><div className="muted small">Trusted devices</div><div className="stat">{devices.filter((device) => device.state === "trusted").length}</div><button className="btn sm pri mt-2" onClick={() => go("devices")}>Nearby devices</button></div>
          </div>
          <h2 className="sect">Recent activity</h2>
          <div className="card">
            {history.length ? history.map((entry) => (
              <div className="row py-2" key={entry.operationId}>
                <b>{entry.title}</b><span className="small muted">{entry.status} · {entry.detail}</span>
              </div>
            )) : <p className="small muted">No operations yet.</p>}
          </div>
        </>
      )}
    </>
  );
}
