// Clean landing: one focal point. The brain scene, what was found, one Review results button, and a faint
// breakdown. Every other state (first run, scanning, error) keeps the same calm layout.
import { useState } from "react";
import { HeroCanvas } from "../hero/HeroCanvas";
import { StateSwitch } from "../ui";
import { useApp } from "../../state/AppContext";
import { ago, firstOfGroup, groupTotals, plural, reducedMotion, size, type CleanGroup } from "./model";
import { requestCategory } from "./nav";
import { useClean } from "./useClean";
import "../../styles/clean.css";

const GROUP_LABELS: [CleanGroup, string][] = [["large", "large files"], ["duplicates", "duplicates"], ["unnecessary", "unnecessary files"]];

export function CleanLanding() {
  const { state, go } = useApp();
  const view = useClean();
  const { data } = view;
  // Review results plays the loading storyboard first; leaving the tab unmounts it, which cancels the jump.
  const [preparing, setPreparing] = useState<number | null>(null);
  const [caption, setCaption] = useState("Opening your results");
  const [loopAt, setLoopAt] = useState(() => performance.now());

  const startReview = () => {
    requestCategory(null);
    if (reducedMotion()) { go("review"); return; }
    setCaption("Opening your results");
    setPreparing(performance.now());
  };
  const openCategory = (group: CleanGroup) => {
    requestCategory(firstOfGroup(data, group) ?? null);
    go("review");
  };

  const scanning = view.phase === "scanning";
  const mode = preparing !== null || scanning ? "load" : view.phase === "error" ? "error" : "static";
  const heroLabel = preparing !== null ? "Loading your results" : scanning ? "Scanning" : view.phase === "error" ? "Scan interrupted" : "FilePorter clean-up";
  const found = view.phase === "ready" && data.itemCount > 0;
  const totals = groupTotals(data);
  const dev = view.sample && state.mode === "development";

  let text;
  if (preparing !== null) {
    text = <>
      <h1 className="clean-found">Preparing your review…</h1>
      <p className="clean-sub" aria-live="polite">{caption}</p>
      <div className="clean-actions" aria-hidden="true" style={{ visibility: "hidden" }}><span className="btn pri clean-xl">Review results</span></div>
    </>;
  } else if (view.phase === "loading") {
    text = <div className="clean-skeleton" role="status" aria-label="Loading your results">
      <span className="clean-skel clean-skel-title" /><span className="clean-skel clean-skel-line" />
      <div className="clean-actions"><button type="button" className="btn pri clean-xl" disabled>Review results</button></div>
    </div>;
  } else if (scanning && view.scan) {
    text = <>
      <h1 className="clean-found">{view.scan.title}</h1>
      <p className="clean-sub" aria-live="polite">{view.scan.detail}</p>
      {view.scan.percent !== undefined && <div className="clean-progress" role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(view.scan.percent * 100)}><i style={{ width: `${Math.round(view.scan.percent * 100)}%` }} /></div>}
      <div className="clean-actions"><button type="button" className="btn pri clean-xl" disabled>Review results</button></div>
      {view.scan.cancel && <p className="clean-break"><button type="button" className="clean-link" onClick={view.scan.cancel}>Stop scanning</button></p>}
    </>;
  } else if (view.phase === "error" && view.error) {
    text = <>
      <h1 className="clean-found">{view.error.title}</h1>
      <p className="clean-sub clean-narrow" role="alert">{view.error.message}</p>
      <div className="clean-actions"><button type="button" className="btn pri clean-xl" onClick={view.error.retry}>{view.error.retryLabel}</button></div>
      {view.error.access && <p className="clean-break"><button type="button" className="clean-link" onClick={() => go("settings")}>Check access in Settings</button></p>}
    </>;
  } else if (view.phase === "never" && view.never) {
    text = <>
      <h1 className="clean-found">{view.never.title}</h1>
      <p className="clean-sub clean-narrow">{view.never.sub}</p>
      <div className="clean-actions"><button type="button" className="btn pri clean-xl" disabled={view.never.busy} onClick={view.never.start}>{view.never.action}</button></div>
      {view.never.note && <p className="clean-break" role="status">{view.never.note}</p>}
    </>;
  } else if (!found) {
    text = <>
      <h1 className="clean-found">Your computer has room to breathe</h1>
      <p className="clean-sub">Nothing to clean up right now.</p>
      {view.rescan && <div className="clean-actions"><button type="button" className="btn clean-xl" onClick={view.rescan}>Scan again</button></div>}
    </>;
  } else {
    const categories = data.categories.length;
    const links = GROUP_LABELS.filter(([group]) => totals[group] > 0);
    text = <>
      <h1 className="clean-found">{size(data.totalBytes)} found</h1>
      <p className="clean-sub">{plural(data.itemCount, "item")} in {plural(categories, "category", "categories")}
        {view.rescan && <><span aria-hidden="true"> · </span><button type="button" className="clean-link clean-link-acc" onClick={view.rescan}>Scan again</button></>}</p>
      <div className="clean-actions"><button type="button" className="btn pri clean-xl" onClick={startReview}>Review results</button></div>
      <p className="clean-break">{links.map(([group, label], index) => <span key={group}>
        {index > 0 && <span aria-hidden="true"> · </span>}
        <button type="button" className="clean-link" onClick={() => openCategory(group)} aria-label={`Review ${size(totals[group])} of ${label}`}>{size(totals[group])} {label}</button>
      </span>)}</p>
      {view.runNote && <p className="clean-note" role="status">{view.runNote}</p>}
    </>;
  }

  const foot = [view.footer.disk, view.footer.scannedAt && !scanning ? `Last scanned ${ago(view.footer.scannedAt)}` : null, view.refreshing ? "Updating…" : null].filter(Boolean).join(" · ");
  return <div className="clean-page">
    <div className="clean-landing">
      <div className="clean-hero">
        <HeroCanvas scene="clean" mode={mode} aria-label={heroLabel}
          startedAt={preparing ?? (scanning ? loopAt : undefined)} speed={scanning && preparing === null ? 0.6 : 1}
          onCaption={preparing !== null ? setCaption : undefined}
          onSequenceEnd={preparing !== null ? () => go("review") : scanning ? () => { if (!reducedMotion()) setLoopAt(performance.now()); } : undefined} />
      </div>
      {text}
    </div>
    {(foot || dev) && <footer className="clean-foot">
      {foot && <span>{foot}</span>}
      {dev && <StateSwitch page="overview" options={[["never", "Never scanned"], ["scanning", "Scanning"], ["empty", "Nothing found"], ["error", "Error"], ["loading", "Loading"]]} />}
    </footer>}
  </div>;
}
