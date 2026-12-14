// Shared preview → apply → progress flow for backend plans (duplicates, rules).
// Mirrors LiveCategories: a plan applies only while it is complete, unexpired
// and (for Replace) confirmed; progress and completion come from op:// events.
import { useEffect, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { Plan } from "@bindings/Plan";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
import { loadPlanActions } from "../backend/plans";
import { FileListView } from "../components/FileListView";
import { inferFileKind } from "../lib/categoryFiles";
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
    if (busy || operationId) return;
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
      setBusy(false);
    }
  };

  const cancel = () => {
    if (operationId) api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e)));
  };

  return { plan, setPlan, busy, error, setError, operationId, progress, result, setResult, confirmed, setConfirmed, preview, apply, applyPlan, cancel };
}

export type PlanFlow = ReturnType<typeof usePlanFlow>;

/** Error banner, completion banner and running-operation card. */
export function PlanStatus({ flow, runningLabel }: { flow: PlanFlow; runningLabel: string }) {
  const { go } = useApp();
  const { error, result, operationId, progress } = flow;
  return (
    <>
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "An unexpected error occurred." : error.message} ({error.code}) {(error.code === "E_PLAN_STALE" || error.code === "E_NOT_FOUND") && <button className="btn sm" onClick={() => { void flow.preview(); }}>Preview again</button>}</div>}
      {result && <div className={`banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">{result.status}: {result.detail} {result.error && <span>{result.error.message} ({result.error.code})</span>} <button className="btn sm" onClick={() => go("history")}>View history (undo)</button></div>}
      {operationId && <div className="card mb-3"><span className="spin"></span> {runningLabel}… {progress && (progress.phase === "archiving" && progress.bytesTotal
        ? `zipping ${fmt(progress.bytesDone ?? 0)} of ${fmt(progress.bytesTotal)}`
        : `${progress.phase === "trashing" ? "moving originals: " : ""}${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""} files`)} <button className="btn sm" onClick={flow.cancel}>Cancel</button></div>}
    </>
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

/** The preview card: every planned change, then Cancel / Apply. */
export function PlanCard({ flow }: { flow: PlanFlow }) {
  const { state } = useApp();
  const [now, setNow] = useState(Date.now());
  const plan = flow.plan;
  const heading = useRef<HTMLHeadingElement>(null);
  const pages = usePlanPages(plan);
  const archive = plan?.actions.find((action) => action.action === "archive");
  useEffect(() => {
    if (reviewFirst(plan?.kind)) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    }
  }, [plan?.planId, plan?.kind]);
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
  const show = (path: string) => {
    if (reviewFirst(plan.kind)) return path;
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };
  const controls = <div className="row mt-2">
    <button className="btn" onClick={() => flow.setPlan(null)}>Cancel</button>
    <button className="btn pri" disabled={flow.busy || expired || !complete || !plan.actionCount || (plan.needsReplaceConfirmation && !flow.confirmed)} onClick={() => { void flow.apply(); }}>{reviewFirst(plan.kind) ? `Confirm: ${w.button}` : w.button}</button>
  </div>;

  return (
    <div className="card mt-3">
      <h3 ref={heading} tabIndex={reviewFirst(plan.kind) ? -1 : undefined}>Preview: {plan.title}</h3>
      <p>{plan.actionCount} {plan.actionCount === 1 ? "file" : "files"} ({fmt(plan.totalBytes)}) {w.what}{plan.conflictCount ? ` · ${plan.conflictCount} name conflicts` : ""}. Nothing has changed yet.</p>
      {!complete && <div className="banner err">The backend returned an incomplete preview. Applying is disabled.</div>}
      {expired && <div className="banner warn">This preview has expired. <button className="btn sm" onClick={() => { void flow.preview(); }}>Preview again</button></div>}
      {!plan.actionCount && <p>No files match. Nothing would change.</p>}
      {archive?.to && <p className="small">The files are zipped into <span className="path">{show(archive.to)}</span>, the zip is checked against the originals, then the originals go to {trashLabel}. Undo puts them back.</p>}
      {!!plan.skippedOnlineOnly && <p className="small muted">{plan.skippedOnlineOnly} online-only {plan.skippedOnlineOnly === 1 ? "file was" : "files were"} left out so they aren’t downloaded.</p>}
      {!!plan.skippedProjects && <p className="small muted">{plan.skippedProjects} code {plan.skippedProjects === 1 ? "project was" : "projects were"} left out.</p>}
      {reviewFirst(plan.kind) && <><p className="small">Review the files below, then confirm to make the changes.</p>{controls}</>}
      <div className="max-h-[400px] overflow-auto">
        <FileListView revision={plan.planId} items={pages.shown.map((a) => {
          const kind = inferFileKind(a.name);
          return {
            file: { id: a.actionId, name: a.name, kind, size: a.sizeBytes,
              path: `${show(a.from)}${a.action === "trash" || a.action === "trashFolder" ? ` → ${trashLabel}` : a.to && a.action !== "archive" ? ` → ${show(a.to)}` : ""}`,
              thumbnailId: a.action !== "trashFolder" && ["image", "video", "document"].includes(kind) ? a.fileId : undefined },
            folder: a.action === "trashFolder",
            description: <>{a.action}{a.conflict && <> · Conflict: {a.conflict.policy}{a.conflict.resolvedName && ` → ${a.conflict.resolvedName}`}</>}</>,
          };
        })} />
      </div>
      {pages.pages > 1 && <div className="row"><button className="btn sm" disabled={pages.page === 0} onClick={() => { void pages.setPage(pages.page - 1); }}>Previous</button><span className="small">Page {pages.page + 1} of {pages.pages}</span><button className="btn sm" disabled={pages.page + 1 >= pages.pages} onClick={() => { void pages.setPage(pages.page + 1); }}>Next</button></div>}
      {plan.needsReplaceConfirmation && <label className="row mt-2"><input type="checkbox" checked={flow.confirmed} onChange={(e) => flow.setConfirmed(e.target.checked)} /> I understand existing files will move to {trashLabel} and be replaced.</label>}
      {plan.kind !== "duplicates" && controls}
    </div>
  );
}
