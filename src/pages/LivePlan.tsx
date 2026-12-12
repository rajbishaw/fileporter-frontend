// Shared preview → apply → progress flow for backend plans (duplicates, rules).
// Mirrors LiveCategories: a plan applies only while it is complete, unexpired
// and (for Replace) confirmed; progress and completion come from op:// events.
import { useEffect, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { Plan } from "@bindings/Plan";
import type { PlannedAction } from "@bindings/PlannedAction";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { track } from "../backend/events";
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
      setPlan(await last.current());
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!plan || busy || operationId || !plan.actionCount || (plan.needsReplaceConfirmation && !confirmed)) return;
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

  return { plan, setPlan, busy, error, setError, operationId, progress, result, setResult, confirmed, setConfirmed, preview, apply, cancel };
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
      {operationId && <div className="card mb-3"><span className="spin"></span> {runningLabel}… {progress && `${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""} files`} <button className="btn sm" onClick={flow.cancel}>Cancel</button></div>}
    </>
  );
}

/** Previews carry the first 100 actions; this pages through the rest with
 *  plan_actions as the user moves on (50 per page). */
export function usePlanPages(plan: Plan | null, pageSize = 50) {
  const [actions, setActions] = useState<PlannedAction[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [page, setPageState] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  // The plan a page load belongs to; a load for an older plan is dropped.
  const current = useRef<string | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    current.current = plan?.planId ?? null;
    setActions(plan?.actions ?? []);
    setCursor(plan?.nextActionsCursor);
    setPageState(0);
    setError(null);
  }, [plan]);
  const pages = plan ? Math.max(1, Math.ceil(plan.actionCount / pageSize)) : 1;
  const setPage = async (next: number) => {
    if (!plan || next < 0 || next >= pages || inFlight.current) return;
    const planId = plan.planId;
    let have = actions;
    let c = cursor;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      while ((next + 1) * pageSize > have.length && c) {
        const more = await api.planActions({ planId, cursor: c, limit: 200 });
        if (current.current !== planId) return;
        have = [...have, ...more.items];
        c = more.nextCursor;
      }
      if (current.current !== planId) return;
      setActions(have);
      setCursor(c);
      setPageState(next);
    } catch (e) {
      if (current.current === planId) setError(toAppError(e));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };
  return { shown: actions.slice(page * pageSize, (page + 1) * pageSize), page, pages, setPage, loading, error };
}

/** A plan is complete when every action is either here or reachable by
 *  paging (the backend no longer sends huge plans in one response). */
export const planComplete = (plan: Plan) =>
  plan.actions.length === plan.actionCount || (!!plan.nextActionsCursor && plan.actions.length < plan.actionCount);

function verb(plan: Plan, trashLabel: string) {
  const n = plan.actionCount;
  const files = n === 1 ? "file" : "files";
  switch (plan.actions[0]?.action) {
    case "trash": return { what: `will move to ${trashLabel}`, button: `Move ${n} to ${trashLabel}` };
    case "copy": return { what: "will be copied", button: `Copy ${n} ${files}` };
    case "rename": return { what: "will be renamed", button: `Rename ${n} ${files}` };
    default: return { what: "will be moved", button: `Move ${n} ${files}` };
  }
}

/** The preview card: every planned change, then Cancel / Apply. */
export function PlanCard({ flow }: { flow: PlanFlow }) {
  const { state } = useApp();
  const [now, setNow] = useState(Date.now());
  const plan = flow.plan;
  const pages = usePlanPages(plan);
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
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };

  return (
    <div className="card mt-3">
      <h3>Preview: {plan.title}</h3>
      <p>{plan.actionCount} {plan.actionCount === 1 ? "file" : "files"} ({fmt(plan.totalBytes)}) {w.what}{plan.conflictCount ? ` · ${plan.conflictCount} name conflicts` : ""}. Nothing has changed yet.</p>
      {!complete && <div className="banner err">The backend returned an incomplete preview. Applying is disabled.</div>}
      {expired && <div className="banner warn">This preview has expired. <button className="btn sm" onClick={() => { void flow.preview(); }}>Preview again</button></div>}
      {!plan.actionCount && <p>No files match. Nothing would change.</p>}
      <div className="max-h-[300px] overflow-auto">
        {pages.shown.map((a) => (
          <div className="py-2" key={a.actionId}>
            <b>{a.name}</b> · {a.action}
            <div className="path">{show(a.from)}{a.action === "trash" ? ` → ${trashLabel}` : a.to && ` → ${show(a.to)}`}</div>
            {a.conflict && <span className="small">Conflict: {a.conflict.policy}{a.conflict.resolvedName && ` → ${a.conflict.resolvedName}`}</span>}
          </div>
        ))}
      </div>
      {pages.pages > 1 && <div className="row"><button className="btn sm" disabled={pages.page === 0 || pages.loading} onClick={() => { void pages.setPage(pages.page - 1); }}>Previous</button><span className="small">Page {pages.page + 1} of {pages.pages}{pages.loading && " · loading…"}</span><button className="btn sm" disabled={pages.page + 1 >= pages.pages || pages.loading} onClick={() => { void pages.setPage(pages.page + 1); }}>Next</button></div>}
      {pages.error && <div className="banner err">{pages.error.message} ({pages.error.code})</div>}
      {plan.needsReplaceConfirmation && <label className="row mt-2"><input type="checkbox" checked={flow.confirmed} onChange={(e) => flow.setConfirmed(e.target.checked)} /> I understand existing files will move to {trashLabel} and be replaced.</label>}
      <div className="row mt-2">
        <button className="btn" onClick={() => flow.setPlan(null)}>Cancel</button>
        <button className="btn pri" disabled={flow.busy || expired || !complete || !plan.actionCount || (plan.needsReplaceConfirmation && !flow.confirmed)} onClick={() => { void flow.apply(); }}>{w.button}</button>
      </div>
    </div>
  );
}
