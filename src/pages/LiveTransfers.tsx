import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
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
import { ACTIVE_TRANSFER_STATES, resumeErrorMessage, resumeNeedsRetry, transferSpeed } from "../lib/transfers";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import { FILE_ICONS } from "../components/FileVisuals";
import { DeviceIcon, TransferBar, TransferRoute, TransferStatus } from "../components/ShareVisuals";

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
    <section className="share-panel share-incoming" aria-label={`Incoming from ${item.device.name}`}>
      <div className="share-panel-head">
        <DeviceIcon os={item.device.os} online />
        <div><b>{item.device.name} wants to send {item.fileCount.toLocaleString()} {item.fileCount === 1 ? "file" : "files"}</b>
          <div className="share-meta">{fmt(item.totalBytes)} · <TransferRoute from={item.device.name} to="This computer" active={false} /></div></div>
      </div>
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
    </section>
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

export type TransfersView = "incoming" | "outgoing" | "history";
const HISTORY_FILTERS = [["all", "All"], ["completed", "Completed"], ["failed", "Failed"], ["declined", "Declined"], ["cancelled", "Cancelled"]] as const;

const EMPTY: Record<TransfersView, { title: string; text: string }> = {
  incoming: { title: "No incoming requests", text: "When another computer sends you files, requests will appear here." },
  outgoing: { title: "No outgoing transfers", text: "Files you send will appear here while they’re on their way." },
  history: { title: "No transfer history yet", text: "Finished, failed, declined and cancelled transfers are kept here." },
};

/** One view of the Transfers workspace. Data, events and actions are the shared ones from SharingContext. */
export function LiveTransfers({ view }: { view: TransfersView }) {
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
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof HISTORY_FILTERS)[number][0]>("all");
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
  const needle = query.trim().toLowerCase();
  const shown = entries.filter((entry) => {
    const active = ACTIVE_TRANSFER_STATES.includes(entry.state);
    if (view === "incoming") return active && entry.direction === "received";
    if (view === "outgoing") return active && entry.direction === "sent";
    if (active) return false;
    if (status !== "all" && entry.state !== status) return false;
    return !needle || entry.title.toLowerCase().includes(needle) || entry.deviceName.toLowerCase().includes(needle);
  });
  const requests = view === "incoming" ? incoming : [];
  const empty = EMPTY[view];
  const paged = cursors.length > 1 || !!nextCursor;
  return (
    <div className="share-page xfer-view">
      {view === "history" && (entries.some((entry) => !ACTIVE_TRANSFER_STATES.includes(entry.state)) || needle || status !== "all") && <div className="xfer-filters">
        <label className="scn-search"><Search size={14} aria-hidden="true" /><input type="search" aria-label="Search transfers" placeholder="Search by name or computer…" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="seg" role="radiogroup" aria-label="Status">{HISTORY_FILTERS.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={status === value} className={status === value ? "on" : ""} onClick={() => setStatus(value)}>{label}</button>)}</div>
      </div>}
      {requests.map((item) => <IncomingCard key={item.transferId} item={item} resumed={entries.some((entry) => entry.transferId === item.transferId)} />)}
      {view !== "history" && shown.length > 0 && <KeepAwakeNote />}
      {error && <div className="op-banner err" role="alert"><div className="op-banner-body"><b>Couldn’t load or update transfers</b><span>{error.code === "E_INTERNAL" ? "Something unexpected went wrong." : error.message}</span></div></div>}
      {loading ? <ul className="xfer-list" aria-label="Loading transfers">{Array.from({ length: 3 }, (_, index) => <li key={index} className="xfer-row xfer-skeleton"><span /><span /></li>)}</ul>
        : !error && !shown.length && !requests.length ? <div className="xfer-empty"><b>{needle || status !== "all" ? "No matching transfers" : empty.title}</b><p>{needle || status !== "all" ? "Try another search or status." : empty.text}</p>{view !== "incoming" && !needle && status === "all" && <button className="btn sm pri" onClick={() => go("send")}>Send files</button>}</div> : (
        <>
          {(["active", "done"] as const).map((group) => {
            const list = shown.filter((entry) => (group === "active") === ACTIVE_TRANSFER_STATES.includes(entry.state));
            if (!list.length) return null;
            return <section key={group} aria-label={group === "active" ? "Active transfers" : "Earlier transfers"}>
              {view === "incoming" && requests.length > 0 && <h2 className="ov-section-title">Arriving now</h2>}
              <ul className="xfer-list">
                {list.map((entry, rowIndex) => {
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
                  const KindIcon = FILE_ICONS[inferFileKind(entry.title)];
                  const flowing = entry.state === "transferring" || entry.state === "verifying";
                  const from = entry.direction === "sent" ? "This computer" : entry.deviceName;
                  const to = entry.direction === "sent" ? entry.deviceName : "This computer";
                  // Index keeps keys unique even if the backend repeats an id.
                  return <li key={`${entry.transferId}:${rowIndex}`} className={`xfer-row state-${entry.state}`}>
                    <div className="xfer-main">
                      <span className="xfer-icon"><KindIcon size={16} strokeWidth={1.8} aria-hidden="true" /></span>
                      <div className="xfer-text">
                        <div className="xfer-title">
                          {canListItems ? <button type="button" className="xfer-name" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : entry.transferId)} title={entry.title}>{entry.title} <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span></button> : <b className="xfer-name" title={entry.title}>{entry.title}</b>}
                          <TransferStatus state={entry.state} reason={entry.reason} />
                          {entry.verified && <span className="share-pill ok">Verified</span>}
                        </div>
                        <div className="xfer-sub">
                          <TransferRoute from={from} to={to} active={flowing} />
                          <span>{entry.fileCount.toLocaleString()} {entry.fileCount === 1 ? "file" : "files"} · {fmt(entry.totalBytes)}</span>
                          {!active && <span className="muted">{new Date(entry.finishedAt ?? entry.startedAt).toLocaleString()}</span>}
                        </div>
                      </div>
                      <div className="xfer-actions">
                        {entry.state === "interrupted" && canResume && <button className="btn sm pri" disabled={busy} onClick={() => { void resume(); }}>Resume</button>}
                        {(retryable || (entry.direction === "sent" && resumeError && resumeNeedsRetry(resumeError))) && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await retryTransfer(entry.transferId, entry.deviceId); go("send"); }); }}>{entry.state === "declined" ? "Send again" : "Retry"}</button>}
                        {active && <button className="btn sm" disabled={busy} onClick={() => { void run(async () => { await api.transferCancel({ transferId: entry.transferId }); }); }}>Cancel</button>}
                      </div>
                    </div>
                    {active && (progress || entry.state !== "interrupted") && <div className="xfer-progress">
                      <TransferBar done={progress?.bytesDone} total={progress?.totalBytes || undefined} tone={entry.state === "interrupted" ? "warn" : "acc"} label={`${entry.title} progress`} />
                      <span className="share-meta">{progress ? <>{fmt(progress.bytesDone)} of {fmt(progress.totalBytes)}{progress.totalBytes ? ` · ${Math.round((progress.bytesDone / progress.totalBytes) * 100)}%` : ""} · {progress.filesDone}/{progress.fileCount} files{entry.state === "transferring" && <> · <b>{transferSpeed(progress)}</b></>}{progress.resumedFromBytes ? ` · Resumed at ${fmt(progress.resumedFromBytes)}` : ""}</> : entry.state === "awaitingApproval" ? "Waiting for approval…" : "Getting ready…"}</span>
                    </div>}
                    {entry.error && <p className={`share-meta ${entry.state === "interrupted" ? "warn" : "err"}`}>{entry.error.code === "E_INTERNAL" ? "Something unexpected went wrong." : entry.error.message}</p>}
                    {resumeError && <p className="share-meta err">{resumeErrorMessage(resumeError)}</p>}
                    {isOpen && <div className="xfer-items"><TransferItems transferId={entry.transferId} /></div>}
                  </li>;
                })}
              </ul>
            </section>;
          })}
        </>
      )}
      {paged && <div className="row mt-2"><button className="btn sm" disabled={cursors.length === 1 || loading} onClick={() => setCursors((value) => value.slice(0, -1))}>Previous</button><span className="small muted">Page {cursors.length}</span><button className="btn sm" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) setCursors((value) => [...value, nextCursor]); }}>Next</button></div>}
    </div>
  );
}
