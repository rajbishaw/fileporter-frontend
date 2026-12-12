import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { CategorySummary } from "@bindings/CategorySummary";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { Plan } from "@bindings/Plan";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { planComplete, usePlanPages } from "./LivePlan";

export function LiveCategories() {
  const { state, go } = useApp();
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [destination, setDestination] = useState("");
  const [previewKind, setPreviewKind] = useState<FileKind | "">("");
  const [policy, setPolicy] = useState<ConflictPolicy>("keepBoth");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [kind, setKind] = useState<FileKind | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string>();
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [progress, setProgress] = useState<OpProgress | null>(null);
  const [result, setResult] = useState<OpCompleted | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.scansLatest(), api.settingsGet(), api.foldersList()]).then(async ([summary, settings, granted]) => {
      const counts = summary ? await api.categoriesSummary({ scanId: summary.scanId }) : [];
      if (!active) return;
      setScan(summary);
      setPolicy(settings.defaultConflictPolicy);
      setCategories(counts);
      setFolders(granted);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!scan || !kind) return;
    let active = true;
    setFilesLoading(true);
    setFiles([]);
    setNextCursor(undefined);
    api.filesList({ scanId: scan.scanId, kind, limit: 50, ...(cursor ? { cursor } : {}) })
      .then((response) => { if (active) { setFiles(response.items); setNextCursor(response.nextCursor); } })
      .catch((e: unknown) => { if (active) { setFiles([]); setError(toAppError(e)); } })
      .finally(() => { if (active) setFilesLoading(false); });
    return () => { active = false; };
  }, [scan, kind, cursor]);

  useEffect(() => {
    if (!plan) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [plan]);

  const preview = async () => {
    if (!scan || busy || operationId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setPlan(null);
    setConfirmed(false);
    try {
      setPlan(await api.categorizePreview({
        scanId: scan.scanId,
        conflictPolicy: policy,
        ...(destination ? { destFolderId: destination } : {}),
        ...(previewKind ? { kinds: [previewKind] } : {}),
      }));
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  const expires = plan ? Date.parse(plan.expiresAt) : NaN;
  const expired = !Number.isFinite(expires) || now >= expires;
  const completePreview = !!plan && planComplete(plan);
  const pages = usePlanPages(plan);
  const apply = async () => {
    if (!scan || !plan || busy || operationId || !completePreview || Date.now() >= expires || !Number.isFinite(expires) ||
        !plan.actionCount || (plan.needsReplaceConfirmation && !confirmed)) return;
    setBusy(true);
    setError(null);
    try {
      const started = await api.operationApply({ planId: plan.planId, confirmReplace: plan.needsReplaceConfirmation && confirmed });
      setPlan(null);
      setOperationId(started.operationId);
      let stop = () => {};
      stop = track(started.operationId, (event) => {
        if (event.name === "op://progress") setProgress(event.payload);
        if (event.name === "op://completed") {
          setResult(event.payload);
          setOperationId(null);
          setProgress(null);
          api.categoriesSummary({ scanId: scan.scanId }).then(setCategories).catch((e: unknown) => setError(toAppError(e)));
          queueMicrotask(() => stop());
        }
      });
    } catch (e) {
      const next = toAppError(e);
      if (next.code === "E_PLAN_STALE" || next.code === "E_NOT_FOUND") setPlan(null);
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const displayPath = (path: string) => {
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };

  if (loading) return <p>Loading categories…</p>;
  if (!scan) return error
    ? <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not load categories." : error.message} ({error.code})</div>
    : <div className="empty">Scan a folder before organizing files. <button className="btn" onClick={() => go("scan")}>Scan a folder</button></div>;
  return (
    <>
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message} ({error.code}) {(error.code === "E_PLAN_STALE" || error.code === "E_NOT_FOUND") && <button className="btn sm" onClick={() => { void preview(); }}>Preview again</button>}</div>}
      {result && <div className={`banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">{result.status}: {result.detail} {result.error && <span>{result.error.message} ({result.error.code})</span>} <button className="btn sm" onClick={() => go("history")}>View history</button>{result.status === "failed" && result.error?.retryable && <button className="btn sm" onClick={() => { void preview(); }}>Preview again</button>}</div>}
      {operationId && <div className="card mb-3"><span className="spin"></span> Organizing… {progress && `${progress.phase}: ${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""}`} <button className="btn sm" onClick={() => { api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      <div className="row mb-3"><span className="small muted">Last scan: {scan.folderName}</span><span className="flex-1"></span><select aria-label="Conflict handling" value={policy} disabled={busy || !!operationId} onChange={(e) => { setPolicy(e.target.value as ConflictPolicy); setPlan(null); }}><option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace</option></select><button className="btn pri" disabled={busy || !!operationId} onClick={() => { void preview(); }}>Preview organization…</button></div>
      <div className="row mb-3">
        <label htmlFor="organize-destination">Destination</label>
        <select id="organize-destination" value={destination} disabled={busy || !!operationId} onChange={(e) => { setDestination(e.target.value); setPlan(null); }}>
          <option value="">Scanned folder</option>
          {folders.filter((folder) => folder.available && folder.id !== scan.folderId).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
        </select>
        <label htmlFor="organize-kind">File category</label>
        <select id="organize-kind" value={previewKind} disabled={busy || !!operationId} onChange={(e) => { setPreviewKind(e.target.value as FileKind | ""); setPlan(null); }}>
          <option value="">All categories</option>
          {categories.map((category) => <option key={category.kind} value={category.kind}>{category.kind}</option>)}
        </select>
      </div>
      <div className="grid g4">{categories.map((category) => <button key={category.kind} className="card catc" onClick={() => { setKind(category.kind); setCursor(undefined); }}><b>{category.kind}</b><div className="stat">{category.fileCount}</div><span className="small muted">{fmt(category.totalBytes)}</span></button>)}</div>
      {kind && <div className="card mt-2"><div className="row"><b className="flex-1">{kind}</b><button className="btn sm" onClick={() => setKind(null)}>Close</button></div>{filesLoading ? <p className="small">Loading files…</p> : files.length ? files.map((file) => <div className="row py-1" key={file.id}><span className="flex-1">{file.name}</span><span className="small muted">{fmt(file.sizeBytes)}</span></div>) : !error && <p className="small muted">No files in this category.</p>}<div className="row"><button className="btn sm" disabled={!cursor || filesLoading} onClick={() => setCursor(undefined)}>First page</button><button className="btn sm" disabled={!nextCursor || filesLoading} onClick={() => setCursor(nextCursor)}>Next page</button></div></div>}
      {plan && <div className="card mt-3">
        <h3>Preview: {plan.title}</h3>
        <p>{plan.actionCount} changes · {plan.conflictCount} conflicts · {fmt(plan.totalBytes)}. Nothing has changed yet.</p>
        {!completePreview && <div className="banner err">The backend returned an incomplete preview. Applying is disabled.</div>}
        {expired && <div className="banner warn">This preview has expired. <button className="btn sm" onClick={() => { void preview(); }}>Preview again</button></div>}
        {!plan.actionCount && <p>Nothing to change.</p>}
        <div className="max-h-[300px] overflow-auto">
          {pages.shown.map((action) => <div className="py-2" key={action.actionId}><b>{action.name}</b> · {action.action}<div className="path">{displayPath(action.from)}{action.to && ` → ${displayPath(action.to)}`}</div>{action.conflict && <span className="small">Conflict: {action.conflict.policy}{action.conflict.resolvedName && ` → ${action.conflict.resolvedName}`}</span>}</div>)}
        </div>
        {pages.pages > 1 && <div className="row"><button className="btn sm" disabled={pages.page === 0 || pages.loading} onClick={() => { void pages.setPage(pages.page - 1); }}>Previous</button><span className="small">Page {pages.page + 1} of {pages.pages}{pages.loading && " · loading…"}</span><button className="btn sm" disabled={pages.page + 1 >= pages.pages || pages.loading} onClick={() => { void pages.setPage(pages.page + 1); }}>Next</button></div>}
        {pages.error && <div className="banner err">{pages.error.message} ({pages.error.code})</div>}
        {plan.needsReplaceConfirmation && <label className="row mt-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I understand existing files will move to {state.backend?.capabilities.trashLabel ?? "the system trash"} and cannot be restored by FilePorter undo.</label>}
        <div className="row mt-2"><button className="btn" onClick={() => setPlan(null)}>Cancel</button><button className="btn pri" disabled={busy || expired || !completePreview || !plan.actionCount || (plan.needsReplaceConfirmation && !confirmed)} onClick={() => { void apply(); }}>Apply preview</button></div>
      </div>}
    </>
  );
}
