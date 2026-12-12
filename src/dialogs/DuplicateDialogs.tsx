import { binName, fmt, sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import { selectedDuplicates, useActions } from "../state/useActions";

export function KeepOneCopyDialog() {
  const { closeModal } = useApp();
  return (
    <>
      <div className="mh">
        <div className="text-[24px]">✋</div>
        <h2>Keep at least one copy</h2>
      </div>
      <div className="mb">
        In at least one group every copy is selected. FilePorter won’t remove the last copy of a file. Unselect one copy in
        each red group.
      </div>
      <div className="mf">
        <button className="btn pri" onClick={closeModal}>
          OK
        </button>
      </div>
    </>
  );
}

export function DuplicatesConfirmDialog({ mode }: { mode: "trash" | "folder" }) {
  const { state, closeModal, pathOf } = useApp();
  const { runDup } = useActions();
  const sel = selectedDuplicates(state.files, state.dupSel);
  const bin = binName(state.plat);
  const trash = mode === "trash";

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">🗑️</div>
        <div>
          <h2>
            {trash
              ? `Move ${sel.length} duplicates to the ${bin}?`
              : `Move ${sel.length} duplicates to a review folder?`}
          </h2>
        </div>
      </div>
      <div className="mb">
        {trash ? (
          `They will go to the ${bin}, not be permanently deleted. You can Undo from History while the files are still there.`
        ) : (
          <>
            They will be moved to <span className="path">{pathOf([state.scan.folder!, "FilePorter Duplicates"], "")}</span> so
            you can check them before deleting.
          </>
        )}
        <ul className="small">
          {sel.slice(0, 6).map((x) => (
            <li key={x.id}>{x.name}</li>
          ))}
          {sel.length > 6 && <li>…and {sel.length - 6} more</li>}
        </ul>
        Space freed: <b>{fmt(sum(sel))}</b>
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button className="btn pri" data-focus onClick={() => runDup(mode)}>
          {trash ? "Move to " + bin : "Move to folder"}
        </button>
      </div>
    </>
  );
}
