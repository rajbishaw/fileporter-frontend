import { useMemo, useState } from "react";
import { CollisionSelect } from "../components/ui";
import { SuggestionsList, SuggestionsSummary } from "../components/Suggestions";
import { catName } from "../data/mock";
import { PROTOTYPE_FILE_KINDS } from "../lib/categoryFiles";
import { binName, sum } from "../lib/format";
import { conflictWarning } from "../lib/suggestions";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { CollisionPolicy } from "../types";

const noThumbnail = async () => null;

export function CategoryPreviewDialog({ onClose }: { onClose: () => void }) {
  const { state } = useApp();
  const { applyOp } = useActions();
  const [policy, setPolicy] = useState<CollisionPolicy>("keep");
  const [confirming, setConfirming] = useState(false);
  const folder = state.scan.folder!;
  const moves = state.files;
  const [selected, setSelected] = useState(() => new Set(moves.map((file) => String(file.id))));
  const conflict = moves.find((x) => x.name.startsWith("project-assets (2)"));
  const chosen = moves.filter((file) => selected.has(String(file.id)) && !(file === conflict && policy === "skip"));
  const suggestions = useMemo(() => moves.map((file) => {
    const destination = catName(file.t);
    const isConflict = file === conflict;
    const isSkipped = isConflict && policy === "skip";
    return {
      id: String(file.id),
      name: file.name,
      category: "organize" as const,
      file: { id: String(file.id), name: file.name, kind: PROTOTYPE_FILE_KINDS[file.t], size: file.size, path: "" },
      location: file.dir[file.dir.length - 1] ?? "Unavailable",
      action: isSkipped ? "Skip" : "Move",
      explanation: isSkipped ? "This file will stay where it is." : `Move this file into the ${destination} folder.`,
      destination,
      disabled: isSkipped,
      warning: isConflict ? conflictWarning(policy === "keep" ? "keepBoth" : policy, binName(state.plat)) : undefined,
    };
  }), [moves, conflict, policy, state.plat]);

  return (
    <>
      <div className="suggestions-popup-body">
        <SuggestionsSummary count={moves.length} bytes={sum(moves)} />
        {!confirming ? <SuggestionsList suggestions={suggestions} selected={selected} load={noThumbnail} onSelect={(ids, checked) => setSelected((previous) => {
          const next = new Set(previous);
          ids.forEach((id) => { if (checked) next.add(id); else next.delete(id); });
          return next;
        })} /> : <div className="suggestions-confirm-list">
          <h3>Confirm file moves</h3>
          <p className="small muted">Only these files will be moved.</p>
          {chosen.map((file) => <div key={file.id}>
            <p>{file.name} → {catName(file.t)}</p>
            {file === conflict && <p className="suggestion-warning">{conflictWarning(policy === "keep" ? "keepBoth" : policy, binName(state.plat))}</p>}
          </div>)}
        </div>}
        {!confirming && conflict && <details className="suggestions-conflicts"><summary>Name conflict options</summary><CollisionSelect value={policy} onChange={setPolicy} /></details>}
      </div>
      <div className="suggestions-popup-footer">
        <button className="btn" onClick={() => { if (confirming) setConfirming(false); else onClose(); }}>
          {confirming ? "Back" : "Cancel"}
        </button>
        <button
          className="btn pri"
          disabled={!chosen.length}
          onClick={() => { if (!confirming) { setConfirming(true); return; } onClose(); applyOp({ kind: "Categorize", title: "Organized " + folder + " by type", n: chosen.length, policy }); }}
        >
          {confirming ? "Confirm and Apply" : `Apply ${chosen.length} ${chosen.length === 1 ? "suggestion" : "suggestions"}`}
        </button>
      </div>
    </>
  );
}

export function OperationDialog() {
  const { state } = useApp();
  const { cancelOp } = useActions();
  const op = state.op;
  if (!op) return null;

  return (
    <>
      <div className="mh">
        <span className="spin"></span>
        <h2>{op.title}…</h2>
      </div>
      <div className="mb">
        <div className="bar" role="progressbar">
          <i style={{ width: `${Math.min(op.p, 100)}%` }}></i>
        </div>
        <p className="small">{op.done === null ? "Starting…" : `${op.done} of ${op.n} files`}</p>
      </div>
      <div className="mf">
        <button className="btn" onClick={cancelOp}>
          Cancel
        </button>
      </div>
    </>
  );
}

export function ConfirmReplaceDialog({ onConfirm }: { onConfirm: () => void }) {
  const { state, closeModal } = useApp();
  const [ok, setOk] = useState(false);

  return (
    <>
      <div className="mh">
        <div className="text-[26px]">⚠️</div>
        <div>
          <h2>Replace existing files?</h2>
        </div>
      </div>
      <div className="mb">
        Replacing overwrites the file that is already there. The replaced version is moved to the {binName(state.plat)} so it
        can be recovered, but FilePorter’s Undo cannot bring it back automatically.
        <label className="row mt-3">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I understand the existing file will
          be replaced
        </label>
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Back
        </button>
        <button className="btn dan" disabled={!ok} onClick={onConfirm}>
          Replace
        </button>
      </div>
    </>
  );
}

export function UndoDialog({ id }: { id: string }) {
  const { state, closeModal } = useApp();
  const { doUndo } = useActions();
  const h = state.history.find((x) => x.id === id);
  if (!h) return null;

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">↩️</div>
        <h2>Undo “{h.title}”?</h2>
      </div>
      <div className="mb">
        {h.n} files will be put back where they were. If any file has been changed since, it will be skipped and listed.
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button
          className="btn pri"
          data-focus
          onClick={() => {
            closeModal();
            doUndo(id);
          }}
        >
          Undo
        </button>
      </div>
    </>
  );
}
