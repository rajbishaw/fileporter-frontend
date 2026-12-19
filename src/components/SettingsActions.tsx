/** The slim save bar shown at the bottom of Settings while there are unsaved changes. */
export function SettingsActions({ dirty, busy, onSave, onDiscard, problem }: {
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  /** A short reason the changes can't be saved yet, such as a field that needs fixing. */
  problem?: string | null;
}) {
  if (!dirty) return null;
  return (
    <div className="st-savebar-slot">
      <div className="st-savebar settings-actions" role="region" aria-label="Unsaved changes">
        <span className="st-savebar-text" role="status">
          <i aria-hidden="true" />
          <span>{busy ? "Saving your changes…" : "You have unsaved changes"}</span>
          {problem && !busy && <small>{problem}</small>}
        </span>
        <button type="button" className="btn" disabled={busy} onClick={onDiscard}>Discard</button>
        <button type="button" className="btn pri" disabled={busy} onClick={onSave}>{busy ? "Saving…" : "Save changes"}</button>
      </div>
    </div>
  );
}
