import { EmptyBox, FutureChip, StateSwitch } from "../components/ui";
import { SHOW_FUTURE } from "../config";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef } from "../types";

function Rules() {
  const { state, update, openModal } = useApp();
  const { rulePreview } = useActions();
  const ruleEdit = (id?: number) => openModal({ type: "ruleEdit", id });

  if (state.states.rules === "none")
    return (
      <EmptyBox
        icon="⚙️"
        title="No rules yet"
        text="Rules let you say things like “move invoices into Finance”. You’ll always see a preview first."
      >
        <button className="btn pri" onClick={() => ruleEdit()}>
          Create your first rule
        </button>
      </EmptyBox>
    );

  return (
    <>
      <div className="row mb-3.5">
        <button className="btn pri" onClick={() => ruleEdit()}>
          ＋ New rule
        </button>
        <span className="flex-1"></span>
        {SHOW_FUTURE && (
          <>
            <span className="small muted">Run rules automatically when new files arrive</span>
            <button className="toggle" disabled></button>
            <FutureChip />
          </>
        )}
      </div>
      <div className="card table-card p-0">
        <table>
          <thead>
            <tr>
              <th className="w-[60px]">On</th>
              <th>Rule</th>
              <th>When</th>
              <th>Then</th>
              <th className="w-[250px]"></th>
            </tr>
          </thead>
          <tbody>
            {state.rules.map((r) => (
              <tr key={r.id}>
                <td>
                  <button
                    className={cx("toggle", r.on && "on")}
                    aria-pressed={r.on}
                    aria-label={`Enable ${r.name}`}
                    onClick={() =>
                      update((s) => {
                        const rule = s.rules.find((x) => x.id === r.id)!;
                        rule.on = !rule.on;
                      })
                    }
                  ></button>
                </td>
                <td>
                  <b>{r.name}</b>
                </td>
                <td className="small">{r.cond}</td>
                <td className="small">{r.act}</td>
                <td>
                  <div className="row justify-end">
                    <button className="btn sm" onClick={() => ruleEdit(r.id)}>
                      Edit
                    </button>
                    <button className="btn sm pri" disabled={!r.on} onClick={() => rulePreview(r.id)}>
                      Preview & apply
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted mt-3">
        Rules run in list order. A file matched by one rule is not touched by later rules in the same run.
      </p>
    </>
  );
}

export const rulesPage: PageDef = {
  title: "Folder Rules",
  sub: "Rules describe where files should go. Every rule is previewed before it changes anything.",
  spec: {
    purpose: "User-defined folder rules. Background monitoring that runs rules automatically is a future release and hidden.",
    avail: [
      "Rule list with on/off toggle, condition and action",
      "Create / edit rule: name, condition (name contains, extension, older than, size), action (move, copy, rename)",
      "“Preview & apply” lists every affected file before anything changes",
      "Apply → progress → History entry with Undo",
      "Future: run automatically when files arrive (hidden)",
    ],
    flow: ["Rule list", "Create / edit", "Preview affected files", "Confirm", "Apply", "History / undo"],
    cmds: [
      "rules_list / rules_save / rules_delete",
      "rules_preview(ruleId, folder) → PlannedOperation[]",
      "operation_apply(planId)",
      "event op://progress",
    ],
    states: ["No rules", "Rule list", "Editor (with validation)", "Preview: 0 matches / N matches", "Applying", "Done"],
  },
  Head: () => <StateSwitch page="rules" options={[["none", "No rules yet"]]} />,
  Body: Rules,
};
