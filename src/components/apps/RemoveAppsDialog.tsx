import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CircleAlert, Info, TriangleAlert, Undo2 } from "lucide-react";
import type { SampleApp } from "../../data/apps";
import { binName, fmt, sum } from "../../lib/format";
import type { Platform } from "../../types";
import { removesOf, reviewOf } from "./AppRow";
import { AppIcon, plural } from "./parts";

export interface RemoveResult {
  ok: SampleApp[];
  fail: SampleApp[];
  freed: number;
}

interface Props {
  apps: SampleApp[];
  chk: Record<string, boolean>;
  plat: Platform;
  /** Applies the removal and returns what happened. */
  onCommit: () => RemoveResult;
  onUndo: (ids: string[]) => void;
  onClose: (result: RemoveResult | null) => void;
}

const nameList = (apps: SampleApp[]) => {
  const names = apps.map((a) => a.name);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

export function RemoveAppsDialog({ apps, chk, plat, onCommit, onUndo, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<"confirm" | "working" | "result">("confirm");
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState<RemoveResult | null>(null);
  const bin = binName(plat);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const handlers = useRef({ onCommit, onClose });
  handlers.current = { onCommit, onClose };

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  useEffect(() => {
    if (phase !== "working") return;
    let p = 0;
    const timer = window.setInterval(() => {
      p += 25;
      setPct(p);
      if (p < 100) return;
      window.clearInterval(timer);
      const r = handlers.current.onCommit();
      if (r.fail.length) {
        setResult(r);
        setPhase("result");
      } else {
        handlers.current.onClose(r);
      }
    }, 260);
    // Keep focus inside the dialog while the buttons are gone.
    titleRef.current?.focus();
    return () => window.clearInterval(timer);
  }, [phase]);

  const total = sum(apps.flatMap((a) => removesOf(a, chk)));
  const kept = sum(apps.flatMap((a) => reviewOf(a, chk)));
  const running = apps.filter((a) => a.running);
  const cancel = () => { if (phase !== "working") onClose(result); };

  return (
    <dialog ref={ref} className="apps-dialog" aria-labelledby="apps-dlg-title" aria-describedby="apps-dlg-lead"
      onCancel={(e) => { e.preventDefault(); cancel(); }}>
      {phase === "confirm" && <>
        <h2 id="apps-dlg-title">Remove {plural(apps.length, "app")}?</h2>
        <p id="apps-dlg-lead">
          {fmt(total)} will be moved to the {bin}, including {apps.length === 1 ? "the app’s" : "the apps’"} caches and preferences. You can put {apps.length === 1 ? "it" : "them"} back until you empty the {bin}.
        </p>
        <ul className="apps-dlg-list" aria-label={`Moving to the ${bin}`}>
          {apps.map((a) => (
            <li key={a.id}>
              <AppIcon name={a.name} color={a.color} size="sm" />
              <b>{a.name}</b>
              <span className="apps-dlg-n">{plural(removesOf(a, chk).length, "item")}</span>
              <span className="apps-file-size">{fmt(sum(removesOf(a, chk)))}</span>
            </li>
          ))}
        </ul>
        {kept > 0
          ? <p className="apps-note"><Info size={16} aria-hidden="true" /><span>{fmt(kept)} of settings and sign-in data is kept. Choose “Also remove data” if you want that gone too.</span></p>
          : <p className="apps-note warn"><TriangleAlert size={16} aria-hidden="true" /><span>Settings and sign-in data will also be removed. You may need to sign in again if you reinstall.</span></p>}
        {running.length > 0 && (
          <p className="apps-note warn"><TriangleAlert size={16} aria-hidden="true" />
            <span>{nameList(running)} {running.length === 1 ? "is" : "are"} open and can’t be removed until you quit {running.length === 1 ? "it" : "them"}.</span>
          </p>
        )}
        <div className="apps-dlg-foot">
          <button type="button" className="btn" onClick={cancel}>Cancel</button>
          <button type="button" className="btn dan" autoFocus onClick={() => setPhase("working")}>
            Move {apps.length} to {bin} · {fmt(total)}
          </button>
        </div>
      </>}

      {phase === "working" && <>
        <h2 id="apps-dlg-title" ref={titleRef} tabIndex={-1}>Removing {plural(apps.length, "app")}…</h2>
        <p id="apps-dlg-lead">Moving apps and their files to the {bin}.</p>
        <div className="bar apps-progress" role="progressbar" aria-label="Removing apps" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="apps-dlg-hint">Please keep FilePorter open.</p>
      </>}

      {phase === "result" && result && <>
        <h2 id="apps-dlg-title">
          {result.ok.length ? `Removed ${plural(result.ok.length, "app")}` : "Nothing was removed"}. {result.fail.length} couldn’t be removed
        </h2>
        <p id="apps-dlg-lead">
          {result.ok.length ? `${fmt(result.freed)} moved to the ${bin}. ${nameList(result.ok)} ${result.ok.length === 1 ? "was" : "were"} removed.` : "No files were changed."}
        </p>
        {result.fail.map((a) => (
          <p key={a.id} className="apps-note err" role="alert"><CircleAlert size={16} aria-hidden="true" /><span><b>{a.name}</b> is open. Quit it, then try again.</span></p>
        ))}
        <div className="apps-dlg-foot">
          {result.ok.length > 0 && (
            <button type="button" className="btn" onClick={() => { onUndo(result.ok.map((a) => a.id)); onClose(null); }}>
              <Undo2 size={14} aria-hidden="true" />Undo
            </button>
          )}
          <button type="button" className="btn pri" autoFocus onClick={() => onClose(result)}>Done</button>
        </div>
      </>}
    </dialog>
  );
}
