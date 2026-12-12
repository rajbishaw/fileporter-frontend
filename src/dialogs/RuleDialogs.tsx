import { useState } from "react";
import { CollisionSelect } from "../components/ui";
import { FileListView } from "../components/FileListView";
import { SEED } from "../data/mock";
import { PROTOTYPE_FILE_KINDS } from "../lib/categoryFiles";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { CollisionPolicy, Rule } from "../types";

const DEFAULT_VALUE: Record<number, string> = { 1: "invoice", 2: "Screenshot", 3: "dmg, exe, msi" };
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function RuleEditDialog({ id }: { id?: number }) {
  const { state, update, closeModal, toast } = useApp();
  const existing = state.rules.find((x) => x.id === id);
  const [name, setName] = useState(existing?.name ?? "");
  const [cond, setCond] = useState("name contains");
  const [value, setValue] = useState((id && DEFAULT_VALUE[id]) || "");
  const [action, setAction] = useState("Move to");
  const [dest, setDest] = useState(id && existing ? existing.act.replace(/^Move to /, "") : "");
  const [error, setError] = useState(false);

  const save = () => {
    const n = name.trim();
    const v = value.trim();
    const d = dest.trim() || "Sorted";
    if (!n || !v) {
      setError(true);
      return;
    }
    const re = new RegExp(v.split(/,\s*/).map(escapeRegExp).join("|"), "i");
    const rule: Rule = {
      id: id || Date.now(),
      name: n,
      on: true,
      cond: cond[0].toUpperCase() + cond.slice(1) + ' "' + v + '"',
      act: action + " " + d,
      match: (x) => re.test(x.name),
      dest: d.split(/\s*[›/\\]\s*/),
    };
    update((s) => {
      const i = s.rules.findIndex((x) => x.id === id);
      if (id && i >= 0) s.rules[i] = rule;
      else s.rules.push(rule);
    });
    closeModal();
    toast("Rule saved. Use “Preview & apply” to run it.");
  };

  const remove = () => {
    update((s) => {
      s.rules = s.rules.filter((x) => x.id !== id);
    });
    closeModal();
    toast("Rule deleted");
  };

  return (
    <>
      <div className="mh">
        <h2>{id ? "Edit rule" : "New rule"}</h2>
      </div>
      <div className="mb">
        <div className="fld">
          <label>Rule name</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Receipts to Finance" data-focus />
        </div>
        <div className="fld">
          <label>When a file…</label>
          <div className="row">
            <select value={cond} onChange={(e) => setCond(e.target.value)}>
              <option>name contains</option>
              <option>extension is</option>
              <option>is older than (days)</option>
              <option>is larger than (MB)</option>
            </select>
            <input type="text" placeholder="invoice" value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
        </div>
        <div className="fld">
          <label>Then…</label>
          <div className="row">
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              <option>Move to</option>
              <option>Copy to</option>
              <option>Rename using pattern</option>
            </select>
            <input type="text" value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Documents › Finance" />
            <button className="btn sm">Browse…</button>
          </div>
        </div>
        <div className="fld">
          <label>Apply to folder</label>
          <select>
            <option>{state.scan.folder || "Downloads"}</option>
            <option>Desktop</option>
          </select>
        </div>
        {error && <p className="small text-err">Give the rule a name and a condition value.</p>}
      </div>
      <div className="mf">
        {id ? (
          <button className="btn mr-auto text-err" onClick={remove}>
            Delete rule
          </button>
        ) : null}
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button className="btn pri" onClick={save}>
          Save rule
        </button>
      </div>
    </>
  );
}

export function RulePreviewDialog({ id }: { id: number }) {
  const { state, closeModal, pathOf } = useApp();
  const { applyOp } = useActions();
  const [policy, setPolicy] = useState<CollisionPolicy>("keep");
  const [unselected, setUnselected] = useState<Set<number>>(new Set());
  const r = state.rules.find((x) => x.id === id);
  if (!r) return null;
  const files = (state.files.length ? state.files : SEED).filter(r.match);

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">👀</div>
        <div>
          <h2>Preview: {r.name}</h2>
          <p className="small muted mt-1 mb-0">
            {files.length} files match · {r.cond} → {r.act}
          </p>
        </div>
      </div>
      <div className="mb">
        <label className="row mb-2"><input type="checkbox" checked={files.every((file) => !unselected.has(file.id))}
          onChange={(event) => setUnselected(event.target.checked ? new Set() : new Set(files.map((file) => file.id)))} /> Select all</label>
        <div className="max-h-[260px] overflow-auto border border-line rounded-lg">
          <FileListView revision="prototype-rule" items={files.map((x) => ({
            file: { id: String(x.id), name: x.name, kind: PROTOTYPE_FILE_KINDS[x.t], size: x.size,
              path: `${pathOf(x.dir, "")} → ${pathOf(r.dest, "")}`, modifiedAt: x.mod },
            selected: !unselected.has(x.id),
            onSelect: (checked) => setUnselected((previous) => {
              const next = new Set(previous);
              if (checked) next.delete(x.id); else next.add(x.id);
              return next;
            }),
          }))} />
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
          onClick={() => applyOp({ kind: "Rule applied", title: r.name, n: files.length, policy })}
        >
          Apply to {files.length} files
        </button>
      </div>
    </>
  );
}

export function RuleNoMatchDialog({ name }: { name: string }) {
  const { closeModal } = useApp();
  return (
    <>
      <div className="mh">
        <h2>No files match “{name}”</h2>
      </div>
      <div className="mb">Nothing would change. Check the condition or scan a different folder.</div>
      <div className="mf">
        <button className="btn pri" onClick={closeModal}>
          OK
        </button>
      </div>
    </>
  );
}
