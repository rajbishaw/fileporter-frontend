import { useLayoutEffect, useRef } from "react";
import { useApp } from "../state/AppContext";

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
    <dialog ref={ref} className="unsaved-dialog" aria-labelledby="unsaved-title" aria-describedby="unsaved-message"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!leaveBusy) cancel(); } }}
      onCancel={(event) => { event.preventDefault(); if (!leaveBusy) cancel(); }}>
      <h2 id="unsaved-title">Unsaved changes</h2>
      <p id="unsaved-message">You have unsaved changes. Would you like to save them before leaving?</p>
      {settingsBusy && !leaveBusy && <p className="small muted" role="status">Wait for the current Settings operation to finish.</p>}
      {leaveError && <div className="banner err" role="alert">{leaveError}</div>}
      <div className="row unsaved-actions">
        <button className="btn" disabled={leaveBusy} onClick={cancel} autoFocus>Cancel</button>
        <button className="btn" disabled={leaveBusy || settingsBusy} onClick={() => { void resolveSettingsNavigation("discard"); }}>Discard Changes</button>
        <button className="btn pri" disabled={leaveBusy || settingsBusy} onClick={() => { void resolveSettingsNavigation("save"); }}>{leaveBusy ? "Saving…" : "Save Changes"}</button>
      </div>
    </dialog>
  );
}
