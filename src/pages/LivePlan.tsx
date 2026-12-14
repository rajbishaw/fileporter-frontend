// Shared preview → apply → progress flow for backend plans (duplicates, rules).
// Mirrors LiveCategories: a plan applies only while it is complete, unexpired
// and (for Replace) confirmed; progress and completion come from op:// events.
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Archive, CheckCircle2, Copy, FolderInput, PenLine, Trash2, X, XCircle, type LucideIcon } from "lucide-react";
import type { OpPhase } from "@bindings/OpPhase";
import type { PlannedAction } from "@bindings/PlannedAction";
import type { AppError } from "@bindings/AppError";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { Plan } from "@bindings/Plan";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { loadPlanActions } from "../backend/plans";
import { FilePreview } from "../components/FileVisuals";
import { createThumbnailLoader, inferFileKind } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";

export function usePlanFlow(onFinished?: (result: OpCompleted) => void) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [progress, setProgress] = useState<OpProgress | null>(null);
  const [result, setResult] = useState<OpCompleted | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const last = useRef<(() => Promise<Plan>) | null>(null);
  const submitting = useRef(false);
  const finished = useRef(onFinished);
  finished.current = onFinished;

  const preview = async (make?: () => Promise<Plan>) => {
    if (make) last.current = make;
    if (!last.current || busy || operationId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setPlan(null);
    setConfirmed(false);
    try {
      setPlan(await loadPlanActions(await last.current()));
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!plan || !plan.actionCount || (plan.needsReplaceConfirmation && !confirmed)) return;
    await applyPlan(plan.planId, plan.needsReplaceConfirmation && confirmed);
  };

  /** Applies a plan by ID, e.g. a rule suggestion the user approved without opening the preview. */
  const applyPlan = async (planId: string, confirmReplace = false) => {
    if (busy || operationId || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const started = await api.operationApply({ planId, confirmReplace });
      setPlan(null);
      setOperationId(started.operationId);
      let stop = () => {};
      stop = track(started.operationId, (event) => {
        if (event.name === "op://progress") setProgress(event.payload);
        if (event.name === "op://completed") {
          setResult(event.payload);
          setOperationId(null);
          setProgress(null);
          finished.current?.(event.payload);
          queueMicrotask(() => stop());
        }
      });
    } catch (e) {
      const next = toAppError(e);
      if (next.code === "E_PLAN_STALE" || next.code === "E_NOT_FOUND") setPlan(null);
      setError(next);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const cancel = () => {
    if (operationId) api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e)));
  };

  return { plan, setPlan, busy, error, setError, operationId, progress, result, setResult, confirmed, setConfirmed, preview, apply, applyPlan, cancel };
}

export type PlanFlow = ReturnType<typeof usePlanFlow>;

const PHASE_LABELS: Record<OpPhase, string> = {
  scanning: "Scanning", hashing: "Comparing contents", planning: "Preparing", copying: "Copying files", moving: "Moving files",
  renaming: "Renaming files", trashing: "Moving to the Trash", verifying: "Verifying", undoing: "Putting files back", archiving: "Zipping files",
};

/** Error, running and result states for a plan, announced to screen readers. */
export function PlanStatus({ flow, runningLabel }: { flow: PlanFlow; runningLabel: string }) {
  const { go, requestShortcut } = useApp();
  const { error, result, operationId, progress } = flow;
  const byBytes = progress?.phase === "archiving" && !!progress.bytesTotal;
  const done = byBytes ? progress!.bytesDone ?? 0 : progress?.completed ?? 0;
  const total = byBytes ? progress!.bytesTotal : progress?.total;
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : undefined;
  const tone = result ? (result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn") : "ok";
  const ResultIcon = tone === "ok" ? CheckCircle2 : tone === "err" ? XCircle : AlertTriangle;
  return (
    <div aria-live="polite">
      {error && <div className="op-banner err" role="alert">
        <XCircle size={16} aria-hidden="true" />
        <div className="op-banner-body"><b>{error.code === "E_PLAN_STALE" ? "Files changed since the preview" : error.code === "E_NOT_FOUND" ? "This preview is no longer available" : "Couldn’t complete that"}</b>
          <span>{error.code === "E_INTERNAL" ? "Something unexpected went wrong. Nothing was changed." : error.message}</span></div>
        {(error.code === "E_PLAN_STALE" || error.code === "E_NOT_FOUND" || error.retryable) && <button className="btn sm" onClick={() => { void flow.preview(); }}>Preview again</button>}
        <button className="op-dismiss" aria-label="Dismiss" onClick={() => flow.setError(null)}><X size={14} aria-hidden="true" /></button>
      </div>}
      {operationId && <div className="op-progress" role="status">
        <div className="op-progress-head">
          <span className="spin" aria-hidden="true"></span>
          <b>{progress ? PHASE_LABELS[progress.phase] : runningLabel}…</b>
          <span className="muted">{byBytes ? `${fmt(done)} of ${fmt(total!)}` : progress ? `${progress.completed.toLocaleString()}${progress.total !== undefined ? ` of ${progress.total.toLocaleString()}` : ""} files` : "Starting…"}</span>
          {percent !== undefined && <span className="op-percent">{percent}%</span>}
          <span className="flex-1"></span>
          <button className="btn sm" onClick={flow.cancel}>Cancel</button>
        </div>
        <div className={`op-bar${percent === undefined ? " indeterminate" : ""}`} role="progressbar" aria-label={runningLabel}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={percent === undefined ? undefined : { width: `${percent}%` }} /></div>
      </div>}
      {result && !operationId && <div className={`op-banner ${tone}`} role="status">
        <ResultIcon size={16} aria-hidden="true" />
        <div className="op-banner-body">
          <b>{result.status === "completed" ? "Done" : result.status === "partial" ? "Partly done" : result.status === "cancelled" ? "Cancelled" : "Failed"}
            {result.succeeded > 0 && <span className="op-count">{result.succeeded.toLocaleString()} {result.succeeded === 1 ? "file" : "files"}</span>}
            {result.failed > 0 && <span className="op-count err">{result.failed.toLocaleString()} failed</span>}
            {result.skipped > 0 && <span className="op-count">{result.skipped.toLocaleString()} skipped</span>}</b>
          <span>{result.detail}{result.error && ` ${result.error.message}`}</span>
        </div>
        {result.status === "failed" && result.error?.retryable && <button className="btn sm" onClick={() => { void flow.preview(); }}>Try again</button>}
        {result.succeeded > 0 && result.status !== "failed" && <button className="btn sm" onClick={() => { requestShortcut("undoLatest"); go("history"); }}>Undo…</button>}
        <button className="btn sm ghost" onClick={() => go("history")}>History</button>
        <button className="op-dismiss" aria-label="Dismiss" onClick={() => flow.setResult(null)}><X size={14} aria-hidden="true" /></button>
      </div>}
    </div>
  );
}

/** Keep large previews readable without sending an unsupported paging command. */
export function usePlanPages(plan: Plan | null, pageSize = 50) {
  const [page, setPageState] = useState(0);
  useEffect(() => {
    setPageState(0);
  }, [plan?.planId]);
  const pages = plan ? Math.max(1, Math.ceil(plan.actionCount / pageSize)) : 1;
  const setPage = (next: number) => {
    if (plan && next >= 0 && next < pages) setPageState(next);
  };
  return {
    shown: plan?.actions.slice(page * pageSize, (page + 1) * pageSize) ?? [],
    page,
    pages,
    setPage,
  };
}

/** Applying is disabled unless the returned plan contains every action. */
export const planComplete = (plan: Plan) => plan.actions.length === plan.actionCount;

function verb(plan: Plan, trashLabel: string) {
  const n = plan.actionCount;
  const files = n === 1 ? "file" : "files";
  switch (plan.actions[0]?.action) {
    case "trash": return { what: `will move to ${trashLabel}`, button: `Move ${n} to ${trashLabel}` };
    case "trashFolder": return { what: `${n === 1 ? "folder" : "folders"} will move to ${trashLabel}`, button: `Move ${n} ${n === 1 ? "folder" : "folders"} to ${trashLabel}` };
    case "archive": return { what: `will be zipped, checked, then moved to ${trashLabel}`, button: `Archive ${n} ${files}` };
    case "copy": return { what: "will be copied", button: `Copy ${n} ${files}` };
    case "rename": return { what: "will be renamed", button: `Rename ${n} ${files}` };
    default: return { what: "will be moved", button: `Move ${n} ${files}` };
  }
}

/** Removal plans are reviewed first; the confirm button sits above the list. */
const reviewFirst = (kind?: Plan["kind"]) => kind === "duplicates" || kind === "cleanup";
const ACTION_ICONS: Record<PlannedAction["action"], LucideIcon> = {
  move: FolderInput, copy: Copy, rename: PenLine, trash: Trash2, trashFolder: Trash2, archive: Archive,
};

function commonFolder(paths: string[]): string | undefined {
  const folders = paths.map((path) => path.split(/[\\/]/).slice(0, -1).join("/"));
  return folders.length && folders.every((folder) => folder === folders[0]) ? folders[0] : undefined;
}

/** The preview card: what will happen, to which files, then Cancel / Confirm. */
export function PlanCard({ flow }: { flow: PlanFlow }) {
  const { state } = useApp();
  const [now, setNow] = useState(Date.now());
  const plan = flow.plan;
  const heading = useRef<HTMLHeadingElement>(null);
  const pages = usePlanPages(plan);
  const archive = plan?.actions.find((action) => action.action === "archive");
  const load = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [plan?.planId]);
  useEffect(() => {
    if (!plan) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [plan?.planId]);
  useEffect(() => {
    if (!plan) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [plan]);
  if (!plan) return null;

  const trashLabel = state.backend?.capabilities.trashLabel ?? "the Trash";
  const expires = Date.parse(plan.expiresAt);
  const expired = !Number.isFinite(expires) || now >= expires;
  const complete = planComplete(plan);
  const w = verb(plan, trashLabel);
  const kind = plan.actions[0]?.action ?? "move";
  const destructive = kind === "trash" || kind === "trashFolder";
  const Icon = ACTION_ICONS[kind];
  const show = (path: string) => {
    if (reviewFirst(plan.kind) || state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };
  const destinations = plan.actions.filter((a) => a.to && a.action !== "archive").map((a) => a.to!);
  const sharedDestination = destructive ? trashLabel : archive?.to ? show(archive.to) : commonFolder(destinations);
  const minutesLeft = Math.max(0, Math.ceil((expires - now) / 60000));
  const blocked = flow.busy || expired || !complete || !plan.actionCount || (plan.needsReplaceConfirmation && !flow.confirmed);
  const controls = <div className="plan-actions">
    <button className="btn" disabled={flow.busy} onClick={() => flow.setPlan(null)}>Cancel</button>
    <button className={`btn ${destructive ? "dan" : "pri"}`} disabled={blocked} aria-busy={flow.busy} onClick={() => { void flow.apply(); }}>
      {flow.busy ? "Starting…" : reviewFirst(plan.kind) ? `Confirm: ${w.button}` : w.button}
    </button>
  </div>;

  return (
    <section className={`plan-card${destructive ? " destructive" : ""}`} aria-labelledby={`plan-${plan.planId}`}>
      <div className="plan-head">
        <span className="plan-icon"><Icon size={16} strokeWidth={1.9} aria-hidden="true" /></span>
        <div className="plan-head-text">
          <h3 id={`plan-${plan.planId}`} ref={heading} tabIndex={-1}>{plan.title}</h3>
          <div className="plan-facts">
            <span><b>{plan.actionCount.toLocaleString()}</b> {plan.actionCount === 1 ? "file" : "files"}</span>
            {plan.totalBytes > 0 && <span><b>{fmt(plan.totalBytes)}</b></span>}
            {sharedDestination && <span className="plan-dest">→ <b title={sharedDestination}>{sharedDestination}</b></span>}
            {plan.conflictCount > 0 && <span className="plan-warn">{plan.conflictCount} name {plan.conflictCount === 1 ? "conflict" : "conflicts"}</span>}
            {!expired && <span className="muted">Valid for {minutesLeft} min</span>}
          </div>
        </div>
        {reviewFirst(plan.kind) && controls}
      </div>
      <p className="plan-note">{plan.actionCount ? `${w.what[0].toUpperCase()}${w.what.slice(1)}. Nothing has changed yet.` : "No files match. Nothing would change."}</p>
      {!complete && <div className="op-banner err"><XCircle size={16} aria-hidden="true" /><div className="op-banner-body"><span>The preview is incomplete, so it can’t be applied.</span></div></div>}
      {expired && <div className="op-banner warn"><AlertTriangle size={16} aria-hidden="true" /><div className="op-banner-body"><span>This preview has expired.</span></div><button className="btn sm" onClick={() => { void flow.preview(); }}>Preview again</button></div>}
      {archive?.to && <p className="plan-note">Files are zipped into <span className="path">{show(archive.to)}</span>, checked against the originals, then moved to {trashLabel}. Undo puts them back.</p>}
      {!!plan.skippedOnlineOnly && <p className="plan-note">{plan.skippedOnlineOnly} online-only {plan.skippedOnlineOnly === 1 ? "file was" : "files were"} left out so they aren’t downloaded.</p>}
      {!!plan.skippedProjects && <p className="plan-note">{plan.skippedProjects} code {plan.skippedProjects === 1 ? "project was" : "projects were"} left out.</p>}
      {plan.actionCount > 0 && <ul className="plan-list">
        {pages.shown.map((a) => {
          const fileKind = inferFileKind(a.name);
          const RowIcon = ACTION_ICONS[a.action];
          return <li key={a.actionId}>
            <FilePreview file={{ id: a.actionId, name: a.name, kind: fileKind, size: a.sizeBytes, path: "",
              thumbnailId: a.action !== "trashFolder" && ["image", "video", "document"].includes(fileKind) ? a.fileId : undefined }} folder={a.action === "trashFolder"} load={load} />
            <div className="plan-row-main">
              <b title={a.name}>{a.name}</b>
              <span className="plan-path" title={a.from}>{show(a.from)}</span>
            </div>
            {!sharedDestination && <div className="plan-row-to"><RowIcon size={12} aria-hidden="true" /><span title={a.to}>{a.action === "trash" || a.action === "trashFolder" ? trashLabel : a.to ? show(a.to) : "—"}</span></div>}
            {a.conflict && <span className={`plan-conflict ${a.conflict.policy}`} title={a.conflict.resolvedName ? `Saved as ${a.conflict.resolvedName}` : undefined}>
              {a.conflict.policy === "keepBoth" ? "Keep both" : a.conflict.policy === "replace" ? "Replaces existing" : "Skipped"}</span>}
            <span className="plan-size">{a.sizeBytes ? fmt(a.sizeBytes) : ""}</span>
          </li>;
        })}
      </ul>}
      {pages.pages > 1 && <div className="plan-pager"><button className="btn sm" disabled={pages.page === 0} onClick={() => { void pages.setPage(pages.page - 1); }}>Previous</button><span className="small muted">Page {pages.page + 1} of {pages.pages}</span><button className="btn sm" disabled={pages.page + 1 >= pages.pages} onClick={() => { void pages.setPage(pages.page + 1); }}>Next</button></div>}
      {plan.needsReplaceConfirmation && <label className="plan-confirm"><input type="checkbox" checked={flow.confirmed} onChange={(e) => flow.setConfirmed(e.target.checked)} /> I understand existing files will move to {trashLabel} and be replaced.</label>}
      {!reviewFirst(plan.kind) && controls}
    </section>
  );
}
