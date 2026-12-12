import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { TransferIncoming } from "@bindings/TransferIncoming";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { FileListView } from "../components/FileListView";
import { inferFileKind } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";

function IncomingCard({ item }: { item: TransferIncoming }) {
  const { state } = useApp();
  const { accept, decline } = useSharing();
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [folderId, setFolderId] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.foldersList().then((items) => { if (active) setFolders(items.filter((folder) => folder.available)); })
      .catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, []);
  const respond = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try { if (approve) await accept(item.transferId, folderId || undefined); else await decline(item.transferId); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const parts = item.defaultDest.split(/[\\/]/).filter(Boolean).slice(-2);
  const destination = state.pathMode === "full" ? item.defaultDest : state.pathMode === "short" ? `…/${parts.join("/")}` : parts.join(" › ");
  return (
    <div className="card mb-3">
      <b>{item.device.name} wants to send {item.fileCount} {item.fileCount === 1 ? "file" : "files"}</b>
      <p className="small muted">{fmt(item.totalBytes)}</p>
      <FileListView revision={item.transferId} items={item.items.map((entry, index) => ({
        file: { id: String(index), name: entry.name, kind: inferFileKind(entry.name), size: entry.sizeBytes, path: "" },
        folder: entry.isFolder, description: entry.isFolder ? `${entry.fileCount} files` : undefined,
      }))} />
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not process the transfer." : error.message} ({error.code})</div>}
      <div className="row">
        <label htmlFor={`dest-${item.transferId}`}>Save to</label>
        <select id={`dest-${item.transferId}`} value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">Downloads ({destination})</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
        </select>
        <span className="flex-1"></span>
        <button className="btn" disabled={busy} onClick={() => { void respond(false); }}>Decline</button>
        <button className="btn pri" disabled={busy} onClick={() => { void respond(true); }}>Accept</button>
      </div>
    </div>
  );
}

export function LiveTransfers() {
  const { go } = useApp();
  const { incoming, transferVersion, transferProgress, retryTransfer } = useSharing();
  const [entries, setEntries] = useState<TransferSummary[]>([]);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    let active = true;
    setLoading(true);
    api.transfersList({ limit: 50, ...(cursor ? { cursor } : {}) })
      .then((page) => { if (active) { setEntries(page.items); setNextCursor(page.nextCursor); } })
      .catch((e: unknown) => { if (active) { setEntries([]); setNextCursor(undefined); setError(toAppError(e)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cursor, transferVersion]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  return (
    <>
      {incoming.map((item) => <IncomingCard key={item.transferId} item={item} />)}
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not load or update transfers." : error.message} ({error.code})</div>}
      {loading ? <p>Loading transfers…</p> : !error && !entries.length ? <div className="empty">No transfers yet.</div> : (
        <div className="card table-card p-0"><table><thead><tr><th>Direction</th><th>Items</th><th>Device</th><th>Size</th><th>Status</th><th></th></tr></thead><tbody>
          {entries.map((entry) => {
            const progress = transferProgress[entry.transferId];
            const active = ["queued", "connecting", "awaitingApproval", "transferring", "verifying"].includes(entry.state);
            const retryable = entry.direction === "sent" && (entry.state === "cancelled" || entry.state === "declined" || (entry.state === "failed" && entry.error?.retryable));
            return <tr key={entry.transferId}><td>{entry.direction}</td><td>{entry.title}</td><td>{entry.deviceName}</td><td>{fmt(entry.totalBytes)}</td><td>{entry.state}{entry.verified && <span className="chip ok">Verified</span>}{progress && <div className="small muted">{fmt(progress.bytesDone)} / {fmt(progress.totalBytes)} · {progress.filesDone}/{progress.fileCount} files</div>}{entry.error && <div className="small text-err">{entry.error.code === "E_INTERNAL" ? "An unexpected error occurred." : entry.error.message} ({entry.error.code})</div>}</td><td>{active && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await api.transferCancel({ transferId: entry.transferId }); }); }}>Cancel</button>}{retryable && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await retryTransfer(entry.transferId, entry.deviceId); go("send"); }); }}>{entry.state === "declined" ? "Send again" : "Retry"}</button>}</td></tr>;
          })}
        </tbody></table></div>
      )}
      <div className="row mt-2"><button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button><span className="small muted">Page {cursors.length}</span><button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button></div>
    </>
  );
}
