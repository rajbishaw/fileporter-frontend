import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";
import { StateSwitch } from "../components/ui";
import { CleanupDialog } from "../components/clean/CleanupDialog";
import { CategoryRow, DetailsPanel, SelectionBar } from "../components/clean/ReviewParts";
import { bytesOf, plural, size, type CleanCategoryId, type CleanItem } from "../components/clean/model";
import { takeRequestedCategory } from "../components/clean/nav";
import { useClean } from "../components/clean/useClean";
import { useRemoveShortcut } from "../lib/removeShortcut";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";
import "../styles/clean.css";

/** Clean → Review results: every category the scan found, what is selected, and one Clean up action. */
export function LiveCleanReview() {
  const { state, go, modal } = useApp();
  const view = useClean();
  const { data, selection, setSelection } = view;
  const [open, setOpen] = useState<ReadonlySet<CleanCategoryId>>(() => new Set());
  const [focusCategory] = useState(takeRequestedCategory);
  const [details, setDetails] = useState<CleanItem | null>(null);
  const [confirming, setConfirming] = useState<CleanItem[] | null>(null);
  const focusTarget = useRef<HTMLElement | null>(null);

  const items = useMemo(() => data.categories.flatMap((category) => category.items), [data]);
  const byKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  const chosen = items.filter((item) => selection.has(item.key));
  const selectedBytes = bytesOf(chosen);
  const back = () => go("overview");

  // A breakdown link on the landing opens its category, scrolled into view.
  useEffect(() => {
    if (!focusCategory || !data.categories.some((category) => category.id === focusCategory)) return;
    setOpen((current) => new Set([...current, focusCategory]));
    requestAnimationFrame(() => {
      focusTarget.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      focusTarget.current?.querySelector<HTMLElement>(".review-cat-main")?.focus({ preventScroll: true });
    });
  }, [focusCategory, data.categories.length > 0]);

  // Esc closes the details panel first, then returns to Clean. Open dialogs handle their own Esc.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || confirming || modal) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("dialog")) return;
      if (details) { setDetails(null); return; }
      back();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // Close the panel when its item goes away (cleaned up, Not now, rescan).
  useEffect(() => { if (details && !byKey.has(details.key)) setDetails(null); }, [byKey, details]);

  const select = (keys: string[], on: boolean) => {
    const next = new Set(selection);
    keys.forEach((key) => (on ? next.add(key) : next.delete(key)));
    setSelection(next);
  };
  const toggle = (id: CleanCategoryId) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const openCleanup = () => { if (!chosen.length) return; setDetails(null); setConfirming(chosen); };
  // ⌘ + Delete / Ctrl + Delete only opens the confirmation for the current selection; it never removes anything itself.
  useRemoveShortcut(openCleanup, state.page === "review" && view.phase === "ready" && !confirming);

  const total = data.totalBytes;
  const ready = view.phase === "ready";
  const sub = ready && data.itemCount
    ? `${size(selectedBytes)} selected of ${size(total)} found.`
    : ready ? "Review what FilePorter found." : view.phase === "scanning" ? "Scanning your computer. Results appear here when it finishes." : "Review what FilePorter found.";
  const dev = view.sample && state.mode === "development";

  let body;
  if (view.phase === "loading" || view.phase === "scanning") {
    body = <div className="review-cats" aria-busy="true" role="status" aria-label={view.phase === "scanning" ? view.scan?.detail ?? "Scanning" : "Loading your results"}>
      {view.phase === "scanning" && view.scan && <p className="review-state"><span className="spin" aria-hidden="true" /> {view.scan.title} {view.scan.detail}</p>}
      {Array.from({ length: 5 }, (_, index) => <div key={index} className="review-cat review-skeleton">
        <span className="review-skel" style={{ width: 18, height: 18 }} /><span className="review-skel" style={{ width: 20, height: 20 }} />
        <span className="review-skel-text"><span className="review-skel" style={{ width: 140 + ((index * 37) % 120) }} /><span className="review-skel" style={{ width: 260 + ((index * 53) % 140) }} /></span>
        <span className="review-skel" style={{ width: 64 }} />
      </div>)}
    </div>;
  } else if (view.phase === "error" && view.error) {
    body = <div className="review-note err review-error" role="alert"><XCircle size={18} aria-hidden="true" />
      <span><b>{view.error.title}</b>{view.error.message}</span>
      <button type="button" className="btn" onClick={view.error.retry}>{view.error.retryLabel}</button></div>;
  } else if (view.phase === "never" && view.never) {
    body = <div className="review-empty"><b>{view.never.title}</b><span>{view.never.sub}</span>
      <button type="button" className="btn pri" disabled={view.never.busy} onClick={view.never.start}>{view.never.action}</button></div>;
  } else if (!data.categories.length) {
    body = <div className="review-empty"><CheckCircle2 size={34} strokeWidth={1.5} aria-hidden="true" /><b>You’re all clear</b>
      <span>No copies, leftovers or large files were found{view.sample ? "" : " in the folders FilePorter can see"}.</span>
      {view.rescan && <button type="button" className="btn" onClick={view.rescan}>Scan again</button>}</div>;
  } else {
    body = <div className="review-cats">
      {data.categories.map((category) => <CategoryRow key={category.id} category={category} selection={selection} open={open.has(category.id)}
        onToggle={() => toggle(category.id)} onSelect={select} onDetails={setDetails} onDismiss={view.dismiss}
        focusRef={category.id === focusCategory ? (element) => { focusTarget.current = element; } : undefined} />)}
    </div>;
  }

  return <div className="review-page">
    <header className="review-head">
      <div>
        <h1>Ready to clean</h1>
        <p aria-live="polite">{sub}{view.refreshing && <span className="review-updating"> Updating…</span>}</p>
      </div>
      <span className="review-grow" />
      {dev && <StateSwitch page="review" options={[["loading", "Loading"], ["empty", "Nothing found"], ["error", "Error"]]} />}
      <button type="button" className="review-close" onClick={back} aria-label="Close and go back to Clean" title="Back to Clean (Esc)"><X size={18} aria-hidden="true" /></button>
    </header>
    {view.runNote && <div className="review-note warn"><AlertTriangle size={15} aria-hidden="true" /><span>{view.runNote}</span></div>}
    {ready && data.duplicatesUnchecked.length > 0 && <div className="review-note"><span>{data.duplicatesUnchecked.join(", ")} {data.duplicatesUnchecked.length === 1 ? "hasn’t" : "haven’t"} been checked for identical copies yet.</span>
      {view.rescan && <button type="button" className="btn sm" onClick={view.rescan}>Scan again</button>}</div>}
    {body}
    {ready && data.categories.length > 0 && <p className="review-hint"><span className="review-dot proof" aria-hidden="true" /> A filled dot means FilePorter found proof, such as an identical copy. A hollow dot is only a hint, so you decide. Nothing changes until you confirm.</p>}
    {ready && chosen.length > 0 && !confirming && <SelectionBar count={chosen.length} bytes={selectedBytes} onClear={() => setSelection(new Set())} onClean={openCleanup} beside={!!details} />}
    {details && <DetailsPanel item={details} selected={selection.has(details.key)} onClose={() => setDetails(null)} onSelect={(on) => select([details.key], on)}
      onReveal={view.reveal && details.target.type === "file" ? () => view.reveal?.(details) : null}
      onDismiss={view.dismiss && details.suggestionId ? () => { view.dismiss?.(details); setDetails(null); } : null}
      managerLabel={view.managerLabel} thumbnail={view.thumbnail} />}
    {confirming && <CleanupDialog items={confirming} trashLabel={view.trashLabel} onClose={() => setConfirming(null)}
      onCleaned={({ status, keys }) => { if (status === "completed") view.removed(keys); }} />}
    {ready && chosen.length === 0 && data.categories.length > 0 && <p className="sr" aria-live="polite">{plural(0, "item")} selected</p>}
  </div>;
}

export const reviewPage: PageDef = {
  title: "Ready to clean",
  sub: "Everything the scan found, grouped by why it can go.",
  ownHeading: true,
  spec: {
    purpose: "Review what Clean found and choose what to remove. Only evidence-backed items (identical copies, temporary and rebuildable files) start selected.",
    avail: [
      "Categories from the backend's suggestions: duplicates, temporary files, developer folders, installers, large and old files",
      "Select a whole category or single files; expand a category to see each file and why it is listed",
      "Details panel with preview, Show in Finder / File Explorer and Not now",
      "Clean up: Trash, a review folder or a zip, previewed by the backend before anything changes",
    ],
    flow: ["Review results", "Choose items", "Clean up", "Preview", "Confirm", "Undo in History"],
    cmds: ["suggestions_list", "regenerable_folders_list", "cleanup_preview", "regenerable_folders_preview", "operation_apply", "suggestions_dismiss"],
    states: ["Loading", "Results", "Nothing found", "Error"],
  },
  Body: LiveCleanReview,
};
