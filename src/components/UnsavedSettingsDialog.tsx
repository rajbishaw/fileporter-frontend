import { useLayoutEffect, useRef } from "react";
import { useApp } from "../state/AppContext";
import "../styles/settings.css";

export function UnsavedSettingsDialog() {
  const { pendingNavigation, leaveBusy, settingsBusy, leaveError, resolveSettingsNavigation } = useApp();
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !pendingNavigation) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, [pendingNavigation]);

  if (!pendingNavigation) return null;
  const cancel = () => { void resolveSettingsNavigation("cancel"); };
  return (
    <dialog ref={ref} className="unsaved-dialog st-dialog" aria-labelledby="unsaved-title" aria-describedby="unsaved-message"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!leaveBusy) cancel(); } }}
      onCancel={(event) => { event.preventDefault(); if (!leaveBusy) cancel(); }}>
      <h2 id="unsaved-title">Save your changes?</h2>
      <p id="unsaved-message">You changed some settings but haven’t saved them. Save them before you leave, or discard them.</p>
      {settingsBusy && !leaveBusy && <p className="small muted" role="status">Wait for the current Settings action to finish.</p>}
      {leaveError && <div className="banner err" role="alert">{leaveError}</div>}
      <div className="unsaved-actions">
        <button type="button" className="btn st-dialog-first" disabled={leaveBusy} onClick={cancel} autoFocus>Cancel</button>
        <button type="button" className="btn" disabled={leaveBusy || settingsBusy} onClick={() => { void resolveSettingsNavigation("discard"); }}>Discard changes</button>
        <button type="button" className="btn pri" disabled={leaveBusy || settingsBusy} onClick={() => { void resolveSettingsNavigation("save"); }}>{leaveBusy ? "Saving…" : "Save changes"}</button>
      </div>
    </dialog>
  );
}
