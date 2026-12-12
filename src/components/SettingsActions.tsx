export function SettingsActions({ dirty, busy, onSave, onDiscard }: {
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="card col-span-2 row settings-actions">
      <span className="flex-1 small" role="status">{dirty ? "Unsaved changes" : "No unsaved changes"}</span>
      <button type="button" className="btn" disabled={!dirty || busy} onClick={onDiscard}>Discard Changes</button>
      <button type="button" className="btn pri" disabled={!dirty || busy} onClick={onSave}>
        {busy ? "Saving…" : "Save Changes"}
      </button>
    </div>
  );
}
