import { useEffect } from "react";
import { Fragment } from "react";
import { EmptyBox, StateSwitch, StatusChip } from "../components/ui";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef } from "../types";

function History() {
  const { state, update, consumeShortcut, toast } = useApp();
  const { undoOp } = useActions();

  useEffect(() => {
    const request = state.shortcutRequest;
    if (!request || request.action !== "undoLatest" || state.page !== "history") return;
    consumeShortcut(request.id);
    const latest = state.history.find((entry) => entry.undo);
    if (latest) undoOp(latest.id);
    else toast("There is no recent operation to undo.");
  }, [state.shortcutRequest, state.page, state.history, consumeShortcut, toast, undoOp]);

  if (state.states.history === "empty")
    return (
      <EmptyBox
        icon="🕘"
        title="No changes yet"
        text="When you organize, rename or remove files, each change shows up here with an Undo option."
      />
    );

  return (
    <>
      <div className="card table-card p-0">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Type</th>
              <th>What</th>
              <th>Files</th>
              <th>Status</th>
              <th className="w-[120px]"></th>
            </tr>
          </thead>
          <tbody>
            {state.history.map((h) => (
              <Fragment key={h.id}>
                <tr
                  className="cursor-pointer"
                  onClick={() =>
                    update((s) => {
                      s.expandedHistory = s.expandedHistory === h.id ? null : h.id;
                    })
                  }
                >
                  <td className="small">{h.when}</td>
                  <td className="small">{h.kind}</td>
                  <td>
                    <b>{h.title}</b> <span className="path">{h.id}</span>
                  </td>
                  <td>{h.n}</td>
                  <td>
                    <StatusChip status={h.status} />
                  </td>
                  <td>
                    {h.undo ? (
                      <button
                        className="btn sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          undoOp(h.id);
                        }}
                      >
                        ↩ Undo
                      </button>
                    ) : (
                      <span className="small muted">—</span>
                    )}
                  </td>
                </tr>
                {state.expandedHistory === h.id && (
                  <tr>
                    <td colSpan={6} className="bg-[var(--sunken)]">
                      <div className="small">{h.detail}</div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted mt-2.5">
        Click a row for details. Undo is only offered while every affected file is still where FilePorter put it.
      </p>
    </>
  );
}

export const historyPage: PageDef = {
  title: "History & Undo",
  sub: "Every change FilePorter makes is recorded here. Undo puts files back where they were.",
  spec: {
    purpose: "Operation journal (backed by Developer 1’s operation log). The single place to review and reverse changes.",
    avail: [
      "List of operations: when, type, title, file count, status",
      "Statuses: completed, partial, cancelled, failed, undone",
      "Undo button when undo is still safe; explanation when it is not",
      "Expandable detail with per-file outcome",
    ],
    flow: ["Operation list", "Select", "Undo confirm", "Undo progress", "Undone"],
    cmds: [
      "history_list(limit, cursor)",
      "operation_detail(operationId)",
      "operation_undo(operationId)",
      "E_UNDO_UNAVAILABLE (files changed since)",
    ],
    states: ["Empty history", "List", "Undo in progress", "Undo partial"],
  },
  Head: () => <StateSwitch page="history" options={[["empty", "Empty"]]} />,
  Body: History,
};
