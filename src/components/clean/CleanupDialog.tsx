// Clean up confirmation: how to clean up (Trash, a review folder or a zip), the backend's preview of exactly what
// will happen, then apply, progress and an honest result (including partial failures). Undo lives in History.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Folder, XCircle } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import type { CleanupAction } from "@bindings/CleanupAction";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { Plan } from "@bindings/Plan";
import { api } from "../../backend/api";
import { isDesktop, toAppError } from "../../backend/call";
import { track } from "../../backend/events";
import { hasCommand } from "../../backend/features";
import { loadPlanActions } from "../../backend/plans";
import { FILE_ICONS } from "../FileVisuals";
import { cx } from "../../lib/cx";
import { inferFileKind } from "../../lib/categoryFiles";
import { useApp } from "../../state/AppContext";
import { useActions } from "../../state/useActions";
import { bytesOf, plural, size, type CleanItem } from "./model";

type Stage = { kind: "choose" } | { kind: "running"; index: number; count: number; done: number; total?: number } | { kind: "result"; result: Outcome };
interface Outcome { status: "completed" | "partial" | "failed" | "cancelled"; succeeded: number; failed: number; skipped: number; details: string[]; error?: AppError; operations: number }

const MAX_FILES = 10_000;

/** One plan per scan and target type: files through cleanup_preview, rebuildable folders through their own preview. */
async function preparePlans(items: CleanItem[], action: CleanupAction, archiveName: string, ping: Parameters<typeof hasCommand>[0]): Promise<Plan[]> {
  const byScan = new Map<string, CleanItem[]>();
  for (const item of items) byScan.set(item.scanId, [...(byScan.get(item.scanId) ?? []), item]);
  const requests: Promise<Plan>[] = [];
  for (const [scanId, list] of byScan) {
    const fileIds = list.flatMap((item) => item.target.type === "file" ? [item.target.fileId] : []);
    const folderPaths = list.flatMap((item) => item.target.type === "folder" ? [item.target.relPath] : []);
    if (fileIds.length && !hasCommand(ping, "cleanup_preview")) throw { code: "E_INVALID_INPUT", message: "This version of FilePorter can’t clean up files. Update FilePorter and try again.", retryable: false } satisfies AppError;
    if (folderPaths.length && !hasCommand(ping, "regenerable_folders_preview")) throw { code: "E_INVALID_INPUT", message: "This version of FilePorter can’t remove developer folders. Deselect them and try again.", retryable: false } satisfies AppError;
    for (let start = 0; start < fileIds.length; start += MAX_FILES) {
      requests.push(api.cleanupPreview({ scanId, fileIds: fileIds.slice(start, start + MAX_FILES), action, ...(action === "archive" && archiveName.trim() ? { archiveName: archiveName.trim() } : {}) }));
    }
    if (folderPaths.length) requests.push(api.regenerableFoldersPreview({ scanId, folderPaths }));
  }
  const plans = await Promise.all(requests);
  return Promise.all(plans.map(loadPlanActions));
}

export function CleanupDialog({ items, trashLabel, onClose, onCleaned }: {
  items: CleanItem[];
  trashLabel: string;
  onClose: () => void;
  /** Called with the result once something changed, so the review can refresh. */
  onCleaned: (outcome: { status: Outcome["status"]; keys: ReadonlySet<string> }) => void;
}) {
  const { state, go, requestShortcut, toast } = useApp();
  const actions = useActions();
  const desktop = isDesktop();
  const ping = state.backend?.ping;
  const ref = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState<CleanupAction>("trash");
  const [archiveName, setArchiveName] = useState("");
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: "choose" });
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const cancelled = useRef(false);
  const currentOp = useRef<string | null>(null);
  const running = stage.kind === "running";

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // Start on the confirm button when it's ready, otherwise on Cancel (not the scrolling list).
    (dialog.querySelector<HTMLButtonElement>(".review-confirm-btn:not(:disabled)") ?? dialog.querySelector<HTMLButtonElement>(".review-dialog-foot .btn"))?.focus();
    return () => { dialog.close(); };
  }, []);

  // Desktop: ask the backend for the exact plan whenever the method changes (zip names after a short pause).
  useEffect(() => {
    if (!desktop || stage.kind !== "choose") return;
    let active = true;
    setPlans(null);
    setError(null);
    setConfirmReplace(false);
    setPreparing(true);
    const timer = window.setTimeout(() => {
      preparePlans(items, method, archiveName, ping)
        .then((next) => { if (active) { setPlans(next); setNow(Date.now()); } })
        .catch((e: unknown) => { if (active) setError(toAppError(e)); })
        .finally(() => { if (active) setPreparing(false); });
    }, method === "archive" ? 400 : 0);
    return () => { active = false; window.clearTimeout(timer); };
    // items are fixed while the dialog is open.
  }, [desktop, method, archiveName, attempt, stage.kind]);
  useEffect(() => {
    if (!plans) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [plans]);

  const bytes = bytesOf(items);
  const files = items.filter((item) => item.target.type === "file");
  const folders = items.length - files.length;
  const unproven = items.filter((item) => !item.proof);
  const planned = plans?.reduce((sum, plan) => sum + plan.actionCount, 0) ?? 0;
  const plannedBytes = plans?.reduce((sum, plan) => sum + plan.totalBytes, 0) ?? bytes;
  const conflicts = plans?.reduce((sum, plan) => sum + plan.conflictCount, 0) ?? 0;
  const needsReplace = plans?.some((plan) => plan.needsReplaceConfirmation) ?? false;
  const online = plans?.reduce((sum, plan) => sum + (plan.skippedOnlineOnly ?? 0), 0) ?? 0;
  const expired = plans?.some((plan) => !(Date.parse(plan.expiresAt) > now)) ?? false;
  const shownBytes = desktop && plans ? plannedBytes : bytes;
  const listed = desktop && plans
    ? plans.flatMap((plan) => plan.actions.map((action) => ({ key: action.actionId, name: action.name, sizeBytes: action.sizeBytes, folder: action.action === "trashFolder" })))
    : items.map((item) => ({ key: item.key, name: item.name, sizeBytes: item.sizeBytes, folder: item.target.type === "folder" }));
  const count = desktop && plans ? planned : items.length;
  const label = method === "trash" ? `Move ${plural(count, "item")} to ${trashLabel}` : method === "moveToFolder" ? "Move to review folder" : "Zip and clean up";
  const blocked = desktop && (!plans || preparing || !planned || expired || (needsReplace && !confirmReplace) || (method === "archive" && !!error));

  const close = () => { if (!running) onClose(); };

  const applyDesktop = async () => {
    if (!plans) return;
    cancelled.current = false;
    const outcome: Outcome = { status: "completed", succeeded: 0, failed: 0, skipped: 0, details: [], operations: 0 };
    for (const [index, plan] of plans.entries()) {
      if (cancelled.current) break;
      setStage({ kind: "running", index: index + 1, count: plans.length, done: 0, total: plan.actionCount });
      try {
        const started = await api.operationApply({ planId: plan.planId, confirmReplace: plan.needsReplaceConfirmation && confirmReplace });
        currentOp.current = started.operationId;
        outcome.operations++;
        const result = await new Promise<OpCompleted>((resolve) => {
          let stop = () => {};
          stop = track(started.operationId, (event) => {
            if (event.name === "op://progress") setStage({ kind: "running", index: index + 1, count: plans.length, done: event.payload.completed, total: event.payload.total ?? plan.actionCount });
            if (event.name === "op://completed") { queueMicrotask(() => stop()); resolve(event.payload); }
          });
        });
        currentOp.current = null;
        outcome.succeeded += result.succeeded;
        outcome.failed += result.failed;
        outcome.skipped += result.skipped;
        if (result.detail) outcome.details.push(result.detail);
        if (result.error && !outcome.error) outcome.error = result.error;
        if (result.status === "cancelled") cancelled.current = true;
      } catch (e) {
        currentOp.current = null;
        const failure = toAppError(e);
        outcome.failed += plan.actionCount;
        if (!outcome.error) outcome.error = failure;
      }
    }
    outcome.status = outcome.succeeded === 0 ? (cancelled.current ? "cancelled" : "failed")
      : outcome.failed > 0 || cancelled.current ? "partial" : "completed";
    const keys = new Set(items.map((item) => item.key));
    if (outcome.succeeded > 0) onCleaned({ status: outcome.status, keys });
    if (outcome.status === "completed") {
      onClose();
      toast(`Cleaned up ${plural(outcome.succeeded, "item")} · ${size(plannedBytes)}`, outcome.operations === 1 ? "Undo" : "History",
        () => { if (outcome.operations === 1) requestShortcut("undoLatest"); go("history"); }, 8000, { tone: "ok", detail: outcome.details.join(" ") });
      return;
    }
    setStage({ kind: "result", result: outcome });
  };

  const applySample = () => {
    const keys = new Set(items.map((item) => item.key));
    onClose();
    actions.applyOp({
      kind: "Clean up", title: method === "trash" ? `Moved ${plural(items.length, "item")} to ${trashLabel}` : method === "moveToFolder" ? `Moved ${plural(items.length, "item")} to a review folder` : `Zipped ${plural(items.length, "item")}`,
      n: items.length,
      after: (_draft, status) => { if (status !== "cancelled") queueMicrotask(() => onCleaned({ status: "completed", keys })); },
    });
  };

  const stop = () => {
    cancelled.current = true;
    if (currentOp.current) api.operationCancel({ operationId: currentOp.current }).catch(() => {});
  };

  const options: [CleanupAction, string, string][] = [
    ["trash", `Move to ${trashLabel}`, `You can put items back from ${trashLabel} until you empty it, or undo in History.`],
    ["moveToFolder", "Move to a review folder", "Sets them aside in a FilePorter Review folder. No space is freed until you delete that folder."],
    ["archive", "Zip into an archive", `Compresses them into one zip, checks it, then moves the originals to ${trashLabel}.`],
  ];

  return <dialog ref={ref} className="review-dialog" aria-labelledby="review-dialog-title" aria-describedby="review-dialog-lead"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    {stage.kind === "result" ? <Result outcome={stage.result} onHistory={() => { onClose(); go("history"); }} onClose={onClose} /> : <>
      <h2 id="review-dialog-title">Clean up {plural(items.length, "item")}?</h2>
      <p className="review-dialog-lead" id="review-dialog-lead">
        {size(shownBytes)} {method === "moveToFolder" ? "will be set aside" : "will be freed"}. {method === "trash" ? "Nothing is deleted permanently yet." : method === "archive" ? "The zip stays on your computer." : ""}
      </p>
      <div className="review-minilist" aria-label="What will be cleaned up" role="list" aria-busy={preparing}>
        {listed.slice(0, 40).map((entry) => {
          const Icon = entry.folder ? Folder : FILE_ICONS[inferFileKind(entry.name)];
          return <div key={entry.key} className="review-mini" role="listitem"><span className="review-ficon" aria-hidden="true"><Icon size={13} /></span><b>{entry.name}</b><span className="review-size">{size(entry.sizeBytes)}</span></div>;
        })}
        {listed.length > 40 && <div className="review-mini-more">and {plural(listed.length - 40, "more item")}</div>}
      </div>
      {desktop && preparing && <p className="review-dialog-status" role="status"><span className="spin" aria-hidden="true" /> Preparing a preview…</p>}
      {unproven.length > 0 && <div className="review-note warn"><AlertTriangle size={15} aria-hidden="true" /><span>
        <b>{plural(unproven.length, "item")} {unproven.length === 1 ? "isn’t" : "aren’t"} proven unnecessary.</b> FilePorter can’t tell whether you still need {unproven.length === 1 ? "it" : "them"}: {unproven.slice(0, 2).map((item) => item.name).join(", ")}{unproven.length > 2 ? " and more" : ""}.</span></div>}
      {folders > 0 && method !== "trash" && <div className="review-note"><span>Developer folders always move to {trashLabel}; only files are {method === "archive" ? "zipped" : "set aside"}.</span></div>}
      {plans && planned < items.length && planned > 0 && <div className="review-note"><span>{plural(items.length - planned, "item")} changed or moved since the scan and will be left as they are.</span></div>}
      {online > 0 && <div className="review-note"><span>{plural(online, "online-only file")} {online === 1 ? "was" : "were"} left out so {online === 1 ? "it isn’t" : "they aren’t"} downloaded.</span></div>}
      {conflicts > 0 && <div className="review-note warn"><AlertTriangle size={15} aria-hidden="true" /><span>{plural(conflicts, "item")} {conflicts === 1 ? "has" : "have"} the same name as something already there.</span></div>}
      {needsReplace && <label className="review-confirm"><input type="checkbox" checked={confirmReplace} onChange={(event) => setConfirmReplace(event.target.checked)} /> Replace the existing items with the same name</label>}
      {expired && <div className="review-note warn"><AlertTriangle size={15} aria-hidden="true" /><span>This preview has expired.</span><button type="button" className="btn sm" onClick={() => setAttempt((value) => value + 1)}>Preview again</button></div>}
      {error && <div className="review-note err" role="alert"><XCircle size={15} aria-hidden="true" /><span>{error.message}</span>
        {error.retryable !== false && <button type="button" className="btn sm" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}</div>}
      {plans && !planned && !error && <div className="review-note"><span>Nothing to clean up: these items changed since the scan. Scan again to refresh.</span></div>}
      <fieldset className="review-methods" disabled={running}>
        <legend className="sr">How to clean up</legend>
        {options.map(([value, title, hint]) => <label key={value} className={cx("review-method", method === value && "on")}>
          <input type="radio" name="review-method" value={value} checked={method === value} onChange={() => setMethod(value)} />
          <span><b>{title}</b><span>{hint}</span></span>
        </label>)}
      </fieldset>
      {method === "archive" && <label className="review-field"><span>Zip name</span>
        <input type="text" value={archiveName} maxLength={120} placeholder={`FilePorter Archive ${new Date().toISOString().slice(0, 10)}`} disabled={running}
          onChange={(event) => setArchiveName(event.target.value.replace(/[\\/]/g, ""))} /></label>}
      {running && stage.kind === "running" && <div className="review-running" role="status">
        <span>{method === "archive" ? "Zipping" : "Cleaning up"}{stage.count > 1 ? ` · step ${stage.index} of ${stage.count}` : ""}{stage.total ? ` · ${stage.done.toLocaleString()} of ${stage.total.toLocaleString()}` : ""}</span>
        <div className="review-progress" role="progressbar" aria-label="Clean-up progress" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={stage.total ? Math.round((stage.done / stage.total) * 100) : undefined}><i style={{ width: `${stage.total ? Math.round((stage.done / stage.total) * 100) : 8}%` }} /></div>
      </div>}
      <div className="review-dialog-foot">
        {running ? <button type="button" className="btn" onClick={stop}>Stop</button> : <button type="button" className="btn" onClick={close}>Cancel</button>}
        <button type="button" className={cx("btn", method === "trash" ? "dan" : "pri", "review-confirm-btn")} disabled={blocked || running} aria-busy={running}
          onClick={() => { if (desktop) void applyDesktop(); else applySample(); }}>{running ? "Working…" : `${label} · ${size(shownBytes)}`}</button>
      </div>
    </>}
  </dialog>;
}

function Result({ outcome, onHistory, onClose }: { outcome: Outcome; onHistory: () => void; onClose: () => void }) {
  const Icon = outcome.status === "failed" ? XCircle : outcome.status === "cancelled" ? AlertTriangle : CheckCircle2;
  const title = outcome.status === "partial" ? "Partly done" : outcome.status === "cancelled" ? "Stopped" : outcome.status === "failed" ? "Couldn’t clean up" : "Done";
  return <>
    <h2 id="review-dialog-title" className={cx("review-result", `tone-${outcome.status}`)}><Icon size={18} aria-hidden="true" /> {title}</h2>
    <p className="review-dialog-lead" id="review-dialog-lead" role="status">
      {outcome.succeeded > 0 && <>{plural(outcome.succeeded, "item")} cleaned up. </>}
      {outcome.failed > 0 && <>{plural(outcome.failed, "item")} couldn’t be cleaned up and {outcome.failed === 1 ? "is" : "are"} still selected. </>}
      {outcome.skipped > 0 && <>{plural(outcome.skipped, "item")} skipped. </>}
      {outcome.status === "failed" && !outcome.failed && "Nothing was changed. "}
    </p>
    {(outcome.details.length > 0 || outcome.error) && <div className="review-note"><span>{outcome.details.join(" ")}{outcome.error ? ` ${outcome.error.message}` : ""}</span></div>}
    {outcome.succeeded > 0 && <p className="review-dialog-hint">You can undo this in History.</p>}
    <div className="review-dialog-foot">
      {outcome.succeeded > 0 && <button type="button" className="btn" onClick={onHistory}>Open History</button>}
      <button type="button" className="btn pri" onClick={onClose} autoFocus>Close</button>
    </div>
  </>;
}
