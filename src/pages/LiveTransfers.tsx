import { Fragment, useEffect, useMemo, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { TransferIncoming } from "@bindings/TransferIncoming";
import type { TransferItem } from "@bindings/TransferItem";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { FileListView } from "../components/FileListView";
import { KeepAwakeNote } from "../components/KeepAwakeNote";
import { createThumbnailLoader, inferFileKind } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { ACTIVE_TRANSFER_STATES, resumeErrorMessage, resumeNeedsRetry, transferSpeed, transferStateLabel } from "../lib/transfers";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";

function IncomingCard({ item, resumed }: { item: TransferIncoming; resumed: boolean }) {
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
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not process the transfer." : error.message} ({error.code}){error.code === "E_DISK_FULL" && !resumed && " Choose another folder, or free up space and accept again."}</div>}
      {resumed && <p className="small muted">This transfer continues into the folder you chose before.</p>}
      <div className="row">
        {!resumed && <><label htmlFor={`dest-${item.transferId}`}>Save to</label>
        <select id={`dest-${item.transferId}`} value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">Default folder ({destination})</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
        </select></>}
        <span className="flex-1"></span>
        <button className="btn" disabled={busy} onClick={() => { void respond(false); }}>Decline</button>
        <button className="btn pri" disabled={busy} onClick={() => { void respond(true); }}>Accept</button>
      </div>
    </div>
  );
}

function TransferItems({ transferId }: { transferId: string }) {
  const [items, setItems] = useState<TransferItem[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const load = useMemo(() => createThumbnailLoader((itemId) => api.transferItemThumbnail({ transferId, itemId })), [transferId]);
  const fetchPage = async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.transferItems({ transferId, limit: 100, ...(cursor ? { cursor } : {}) });
      setItems((previous) => cursor ? [...(previous ?? []), ...page.items] : page.items);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void fetchPage(); }, [transferId]);
  if (error) return <div className="banner err" role="alert">{error.message} ({error.code})</div>;
  if (!items) return <p className="small muted">Loading files…</p>;
  if (!items.length) return <p className="small muted">No file list is available for this transfer.</p>;
  return <>
    <FileListView revision={transferId} load={load} items={items.map((entry) => ({
      file: { id: entry.itemId, name: entry.name, kind: inferFileKind(entry.name), size: entry.sizeBytes, path: entry.relPath, thumbnailId: entry.itemId },
      sizeUnavailable: entry.sizeBytes === 0,
    }))} />
    {nextCursor && <button className="btn sm mt-2" disabled={loading} onClick={() => { void fetchPage(nextCursor); }}>Show more files</button>}
  </>;
}

export function LiveTransfers() {
  const { state, go } = useApp();
  const canListItems = hasCommand(state.backend?.ping, "transfer_items");
  const canResume = hasCommand(state.backend?.ping, "transfer_resume");
  const { incoming, transferVersion, transferProgress, resumeTransfer, retryTransfer } = useSharing();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [resumeFailed, setResumeFailed] = useState<Record<string, AppError>>({});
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
      {incoming.map((item) => <IncomingCard key={item.transferId} item={item} resumed={entries.some((entry) => entry.transferId === item.transferId)} />)}
      {entries.some((entry) => ACTIVE_TRANSFER_STATES.includes(entry.state)) && <KeepAwakeNote />}
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not load or update transfers." : error.message} ({error.code})</div>}
      {loading ? <p>Loading transfers…</p> : !error && !entries.length ? <div className="empty">No transfers yet.</div> : (
        <div className="card table-card p-0"><table><thead><tr><th>Direction</th><th>Items</th><th>Device</th><th>Size</th><th>Status</th><th></th></tr></thead><tbody>
          {entries.map((entry) => {
            const progress = transferProgress[entry.transferId];
            const active = ACTIVE_TRANSFER_STATES.includes(entry.state);
            const retryable = entry.direction === "sent" && (entry.state === "cancelled" || entry.state === "declined" || (entry.state === "failed" && entry.error?.retryable));
            const resumeError = resumeFailed[entry.transferId];
            const resume = () => run(async () => {
              try {
                await resumeTransfer(entry.transferId);
                setResumeFailed(({ [entry.transferId]: _, ...rest }) => rest);
              } catch (e) {
                setResumeFailed((previous) => ({ ...previous, [entry.transferId]: toAppError(e) }));
              }
            });
            const isOpen = expanded === entry.transferId;
            return <Fragment key={entry.transferId}><tr>
              <td>{entry.direction}</td>
              <td>{canListItems ? <button type="button" className="btn sm ghost" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : entry.transferId)}>{isOpen ? "▾" : "▸"} {entry.title}</button> : entry.title}</td>
              <td>{entry.deviceName}</td><td>{fmt(entry.totalBytes)}</td>
              <td>{transferStateLabel(entry.state, entry.reason)}{entry.verified && <span className="chip ok">Verified</span>}
                {progress && <div className="small muted">{fmt(progress.bytesDone)} / {fmt(progress.totalBytes)} · {progress.filesDone}/{progress.fileCount} files{entry.state === "transferring" && ` · ${transferSpeed(progress)}`}{progress.resumedFromBytes ? ` · Resumed at ${fmt(progress.resumedFromBytes)}` : ""}</div>}
                {entry.error && <div className={`small ${entry.state === "interrupted" ? "muted" : "text-err"}`}>{entry.error.code === "E_INTERNAL" ? "An unexpected error occurred." : entry.error.message}{entry.state !== "interrupted" && ` (${entry.error.code})`}</div>}
                {resumeError && <div className="small text-err">{resumeErrorMessage(resumeError)}</div>}</td>
              <td><div className="row">
                {entry.state === "interrupted" && canResume && <button className="btn sm pri" disabled={busy} onClick={() => { void resume(); }}>Resume</button>}
                {active && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await api.transferCancel({ transferId: entry.transferId }); }); }}>Cancel</button>}
                {(retryable || (entry.direction === "sent" && resumeError && resumeNeedsRetry(resumeError))) && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await retryTransfer(entry.transferId, entry.deviceId); go("send"); }); }}>{entry.state === "declined" ? "Send again" : "Retry"}</button>}
              </div></td>
            </tr>
            {isOpen && <tr><td colSpan={6}><TransferItems transferId={entry.transferId} /></td></tr>}
            </Fragment>;
          })}
        </tbody></table></div>
      )}
      <div className="row mt-2"><button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button><span className="small muted">Page {cursors.length}</span><button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button></div>
    </>
  );
}
