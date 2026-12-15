import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Check, FolderOpen, FolderSearch, HardDrive, Plus, RefreshCw, RotateCcw } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import { useKnownScans } from "../backend/knownScans";
import { cx } from "../lib/cx";
import { isOrganizePage } from "../lib/navigation";
import { useApp } from "../state/AppContext";
import { scopeTrail, useGrantedFolders, useScope, type ScopeApi, type ScopeWorkspace } from "../state/scope";
import { ToolbarPopover } from "./DuplicateParts";



function ErrorLine({ error, onDismiss }: { error: AppError; onDismiss: () => void }) {
  return <div className="scope-error" role="alert"><AlertTriangle size={13} aria-hidden="true" /><span>{error.message}</span>
    <button type="button" className="btn sm" onClick={onDismiss}>Dismiss</button></div>;
}

/** First screen of a workspace: nothing is loaded until the user says what to work with. */
function ScopeChooser({ scope, folders }: { scope: ScopeApi; folders: GrantedFolder[] | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const available = (folders ?? []).filter((folder) => folder.available);
  const pick = async () => {
    setBusy(true);
    setError(null);
    const result = await scope.pickFolder();
    setBusy(false);
    if (result.error) setError(result.error);
  };
  return <section className="scope-choose scope-choose-min" aria-labelledby="scope-choose-title">
    <h2 id="scope-choose-title">What do you want to clean up?</h2>
    <p>Nothing changes until you approve it.</p>
    <div className="scope-cards">
      <button type="button" className="scope-card" onClick={() => scope.chooseAll(folders ?? [])} disabled={folders === null || !available.length}>
        <span className="scope-card-icon" aria-hidden="true"><HardDrive size={22} strokeWidth={1.6} /></span>
        <b>Entire computer</b>
        <span>{folders === null ? "Checking access…" : available.length ? "Everything FilePorter can access" : "Grant computer access first"}</span>
      </button>
      <button type="button" className="scope-card" onClick={() => { void pick(); }} disabled={busy} aria-busy={busy}>
        <span className="scope-card-icon" aria-hidden="true"><FolderSearch size={22} strokeWidth={1.6} /></span>
        <b>A folder</b>
        <span>{busy ? "Waiting for the folder picker…" : "Pick one folder to focus on"}</span>
      </button>
    </div>
    {error && <ErrorLine error={error} onDismiss={() => setError(null)} />}
  </section>;
}

/** Compact indicator of the current scope with a menu to change it. */
/** One slim line: what you're working with (with a menu to change it) and, for the whole computer, which location. */
function ScopeBar({ scope, folders, busy, onError }: { scope: ScopeApi; folders: GrantedFolder[]; busy: boolean; onError: (error: AppError | null) => void }) {
  const current = scope.scope!;
  const known = useKnownScans();
  const { setScanFilter } = useApp();
  /** Back to Clean up's start screen (choose all files & folders or a folder). */
  const backToMain = () => { onError(null); setScanFilter(null); scope.reset(); };
  const folder = current.kind === "folder" ? folders.find((item) => item.id === current.folderId) : undefined;
  const run = async (action: () => Promise<AppError | null | { error: AppError | null }>) => {
    onError(null);
    const result = await action();
    const failure = result && "error" in result && !("code" in result) ? result.error : result as AppError | null;
    if (failure) onError(failure);
  };
  const showLocation = async (folderId: string) => {
    onError(null);
    scope.showLocation(folderId);
    if (!known[folderId]) { const failure = await scope.scan(folderId); if (failure) onError(failure); }
  };
  return <div className="scope-line" aria-label="Scope">
    {<button type="button" className="scope-back" onClick={backToMain} title="Back to choose what to clean up"><ArrowLeft size={14} aria-hidden="true" /><span>Clean up</span></button>}
    <ToolbarPopover label={current.kind === "all" ? "Entire computer" : folder?.displayName ?? "Folder"} ariaLabel="Change what you work with" closeOnSelect
      icon={current.kind === "all" ? <HardDrive size={14} aria-hidden="true" /> : <FolderOpen size={14} aria-hidden="true" />}>
      <span className="dup-pop-title">Work with</span>
      <button type="button" className={cx("scope-menu-item", current.kind === "all" && "on")} onClick={() => { if (current.kind !== "all") scope.chooseAll(folders); }}>
        <HardDrive size={13} aria-hidden="true" /><span>All accessible files &amp; folders</span>{current.kind === "all" && <Check size={13} aria-hidden="true" />}
      </button>
      {folders.length > 0 && <span className="dup-pop-title">Authorised folders</span>}
      {folders.map((item) => <button key={item.id} type="button" disabled={!item.available} title={item.path}
        className={cx("scope-menu-item", current.kind === "folder" && current.folderId === item.id && "on")}
        onClick={() => { void run(() => scope.useFolder(item.id)); }}>
        <FolderOpen size={13} aria-hidden="true" /><span>{scopeTrail(item.path).join(" / ")}{!item.available && " · unavailable"}</span>
        {current.kind === "folder" && current.folderId === item.id && <Check size={13} aria-hidden="true" />}
      </button>)}
      <button type="button" className="scope-menu-item" onClick={() => { void run(scope.pickFolder); }}>
        <Plus size={13} aria-hidden="true" /><span>Choose another folder…</span>
      </button>
      <hr />
      <button type="button" className="scope-menu-item" onClick={scope.reset}><RotateCcw size={13} aria-hidden="true" /><span>Start over</span></button>
    </ToolbarPopover>
    {current.kind === "folder" && folder && <span className="scope-line-path" title={folder.path}>{scopeTrail(folder.path).join(" / ")}</span>}
    {current.kind === "all" && folders.length > 0 && <label className="dup-select" htmlFor="scope-location" title="FilePorter shows one location at a time">
      <span>Location</span>
      <select id="scope-location" value={current.folderId ?? ""} disabled={busy} onChange={(e) => { void showLocation(e.target.value); }}>
        {!current.folderId && <option value="" disabled>Choose a location…</option>}
        {folders.map((item) => <option key={item.id} value={item.id} disabled={!item.available}>
          {item.displayName}{!item.available ? " (unavailable)" : known[item.id] ? ` · ${known[item.id].filesScanned.toLocaleString()} files` : " · not indexed"}
        </option>)}
      </select>
    </label>}
  </div>;
}

function ScopeEmpty({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return <section className="scope-empty">
    <span className="scope-empty-icon" aria-hidden="true">{icon}</span>
    <div><h3>{title}</h3><p>{text}</p></div>
    {children && <div className="scope-empty-actions">{children}</div>}
  </section>;
}

/**
 * Shared scope selection for a file workspace: the chooser first, then a compact scope bar. Results (children)
 * appear only once the scope's own scan is ready, so nothing from another scope or an older session shows.
 */
export function ScopeGate({ workspace, children }: { workspace: ScopeWorkspace; children: ReactNode }) {
  const { state, consumeShortcut } = useApp();
  const scope = useScope(workspace);
  const { folders } = useGrantedFolders();
  const [error, setError] = useState<AppError | null>(null);
  const live = state.liveScan;
  const current = scope.scope;
  const ready = !!current && !!live.summary && live.summary.folderId === current.folderId;
  // ⌘O / Ctrl+O "Choose folder" works before results exist (the Scan tab handles it once they do).
  const pickFolder = scope.pickFolder;
  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "pickFolder" || !isOrganizePage(state.page) || ready) return;
    consumeShortcut(request.id);
    void pickFolder().then((result) => { if (result.error) setError(result.error); });
  }, [state.shortcutRequest, state.page, ready, consumeShortcut, pickFolder]);

  if (!current) return <>{error && <ErrorLine error={error} onDismiss={() => setError(null)} />}<ScopeChooser scope={scope} folders={folders} /></>;
  if (folders === null) return <div className="scope-loading"><span className="spin" aria-hidden="true" /> Checking access…</div>;

  const folder = current.folderId ? folders.find((item) => item.id === current.folderId) : undefined;
  const scanning = live.status === "scanning" && live.target === current.folderId;
  const percentage = live.progress?.total ? Math.min(100, (live.progress.filesScanned / live.progress.total) * 100) : undefined;
  const rescan = async () => { if (!current.folderId) return; setError(null); const failure = await scope.scan(current.folderId); if (failure) setError(failure); };

  let body: ReactNode;
  if (current.folderId && !folder) {
    body = <ScopeEmpty icon={<AlertTriangle size={20} />} title="This folder is no longer authorised" text="FilePorter can’t use it any more. Choose what to work with again.">
      <button type="button" className="btn pri" onClick={scope.reset}>Choose again</button>
    </ScopeEmpty>;
  } else if (current.kind === "all" && !current.folderId) {
    body = folders.length
      ? <ScopeEmpty icon={<HardDrive size={20} />} title="Nothing indexed yet" text="None of your authorised locations has been indexed. Pick a location above to index it; files appear when it finishes." />
      : <ScopeEmpty icon={<HardDrive size={20} />} title="No locations authorised" text="FilePorter can only work with locations you authorise. Authorise one to begin." />;
  } else if (scanning && !ready) {
    body = <section className="scope-progress" role="status">
      <span className="spin" aria-hidden="true" />
      <div><b>Indexing {folder?.displayName ?? "folder"}…</b><span>{(live.progress?.filesScanned ?? 0).toLocaleString()} files · {(live.progress?.foldersScanned ?? 0).toLocaleString()} folders so far</span>
        <div className={cx("scn-progress", percentage === undefined && "indeterminate")} role="progressbar" aria-label="Indexing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage === undefined ? undefined : Math.round(percentage)}>
          <i style={percentage === undefined ? undefined : { width: `${percentage}%` }} />
        </div>
      </div>
      <button type="button" className="btn sm" disabled={!live.operationId} onClick={() => { void scope.cancel(); }}>Cancel</button>
    </section>;
  } else if (!ready) {
    const failed = live.status === "failed" ? live.error : null;
    body = <ScopeEmpty icon={<RefreshCw size={20} />} title={live.status === "cancelled" ? "Indexing cancelled" : failed ? "Indexing failed" : "Not indexed yet"}
      text={failed ? failed.message : `FilePorter hasn’t indexed ${folder?.displayName ?? "this folder"} yet. Index it to see its files; nothing is changed.`}>
      <button type="button" className="btn pri" onClick={() => { void rescan(); }}><RefreshCw size={13} aria-hidden="true" /> Index {folder?.displayName ?? "folder"}</button>
    </ScopeEmpty>;
  }

  return <>
    <ScopeBar scope={scope} folders={folders} busy={live.status === "scanning"} onError={setError} />
    {error && <ErrorLine error={error} onDismiss={() => setError(null)} />}
    {body}
    {ready && !body && children}
  </>;
}
