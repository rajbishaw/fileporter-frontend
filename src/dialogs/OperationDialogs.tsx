import { useState } from "react";
import { CollisionSelect } from "../components/ui";
import { CATS, ICON, catName } from "../data/mock";
import { binName } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { CollisionPolicy } from "../types";

export function CategoryPreviewDialog() {
  const { state, closeModal, pathOf } = useApp();
  const { applyOp } = useActions();
  const [policy, setPolicy] = useState<CollisionPolicy>("keep");
  const folder = state.scan.folder!;
  const moves = state.files.slice(0, 20);
  const conflict = moves.find((x) => x.name.startsWith("project-assets (2)"));

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">👀</div>
        <div>
          <h2>Preview: organize {folder} by category</h2>
          <p className="small muted mt-1 mb-0">
            {moves.length} files will move into {CATS.length} folders. Nothing is changed until you confirm.
          </p>
        </div>
      </div>
      <div className="mb">
        <div className="banner warn">
          ⚠️{" "}
          <div>
            1 name conflict: <b>project-assets (2).zip</b> already exists in Archives. Choose what to do below. Default is{" "}
            <b>Keep both</b>.
          </div>
        </div>
        <div className="max-h-[260px] overflow-auto border border-line rounded-lg">
          <table>
            <thead>
              <tr>
                <th>File</th>
                <th>From</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {moves.map((x) => (
                <tr key={x.id}>
                  <td>
                    {ICON[x.t]} {x.name} {x === conflict && <span className="chip warn">conflict</span>}
                  </td>
                  <td className="path">{pathOf(x.dir, "")}</td>
                  <td className="path">{pathOf([folder, catName(x.t)], "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CollisionSelect value={policy} onChange={setPolicy} />
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button
          className="btn pri"
          data-focus
          onClick={() => applyOp({ kind: "Categorize", title: "Organized " + folder + " by type", n: moves.length, policy })}
        >
          Move {moves.length} files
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
