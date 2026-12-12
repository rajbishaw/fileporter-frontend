import { useState } from "react";
import { cx } from "../lib/cx";
import { binName } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { CollisionPolicy } from "../types";

export function CancelTransferDialog() {
  const { closeModal } = useApp();
  const { confirmCancelTransfer } = useActions();
  return (
    <>
      <div className="mh">
        <h2>Cancel this transfer?</h2>
      </div>
      <div className="mb">
        Files that already arrived completely will stay on the other computer. The file in progress will be removed.
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Keep sending
        </button>
        <button className="btn dan" onClick={confirmCancelTransfer}>
          Cancel transfer
        </button>
      </div>
    </>
  );
}

export function IncomingConflictDialog() {
  const { state, update, closeModal, toast, pathOf } = useApp();
  const [choice, setChoice] = useState<CollisionPolicy>("keep");
  const [understood, setUnderstood] = useState(false);
  const replace = choice === "replace";

  const options: [CollisionPolicy, string, string][] = [
    ["keep", "Keep both", "Incoming file is saved as “Q3 Board Deck (2).pptx”. Nothing is lost."],
    ["replace", "Replace", `Your current file is moved to the ${binName(state.plat)} and the incoming one takes its place.`],
    ["skip", "Skip", "Don’t receive this file. Other files still arrive."],
  ];

  const finish = () => {
    const inc = state.incoming!;
    closeModal();
    const note = choice === "keep" ? " (1 saved as copy)" : choice === "skip" ? " (1 skipped)" : "";
    update((s) => {
      s.incoming = null;
      s.transfers.unshift({
        id: "tx-n",
        dir: "received",
        what: inc.items.join(", ") + note,
        size: inc.size,
        peer: inc.from,
        when: "Just now",
        status: "completed",
        verified: true,
      });
    });
    toast("📥 Received and verified 3 files from " + inc.from);
  };

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">📄</div>
        <div>
          <h2>“Q3 Board Deck.pptx” already exists</h2>
          <p className="small muted mt-1 mb-0">in {pathOf(["Downloads", "FilePorter"], "")}</p>
        </div>
      </div>
      <div className="mb">
        <table className="small mb-3">
          <tbody>
            <tr>
              <th></th>
              <th>Size</th>
              <th>Modified</th>
            </tr>
            <tr>
              <td>Your file</td>
              <td>8.4 MB</td>
              <td>30 Sep 2026</td>
            </tr>
            <tr>
              <td>Incoming</td>
              <td>8.6 MB</td>
              <td>11 Dec 2026</td>
            </tr>
          </tbody>
        </table>
        {options.map(([k, title, desc]) => (
          <div key={k} className={cx("optc", choice === k && "sel")} onClick={() => setChoice(k)}>
            <input type="radio" name="cc" checked={choice === k} readOnly />{" "}
            <div>
              <b>{title}</b>
              <div className="small muted">{desc}</div>
            </div>
          </div>
        ))}
        <label className="row small mt-1.5">
          <input type="checkbox" /> Do this for all conflicts in this transfer
        </label>
        {replace && (
          <label className="row small mt-2 text-err">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I understand my
            current file will be replaced
          </label>
        )}
      </div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel transfer
        </button>
        <button className={cx("btn", replace ? "dan" : "pri")} disabled={replace && !understood} onClick={finish}>
          {replace ? "Replace" : "Continue"}
        </button>
      </div>
    </>
  );
}
