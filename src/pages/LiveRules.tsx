import { useCallback, useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { Rule } from "@bindings/Rule";
import type { RuleAction } from "@bindings/RuleAction";
import type { RuleCondition } from "@bindings/RuleCondition";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { PlanCard, PlanStatus, usePlanFlow } from "./LivePlan";

type CondType = Exclude<RuleCondition["type"], "kind">;
const COND: Record<CondType, { label: string; hint: string; list: boolean }> = {
  nameContains: { label: "name contains", hint: "invoice, receipt", list: true },
  nameStartsWith: { label: "name starts with", hint: "Screenshot", list: true },
  extension: { label: "extension is", hint: "dmg, exe, msi", list: true },
  olderThan: { label: "is older than (days)", hint: "30", list: false },
  largerThan: { label: "is larger than (MB)", hint: "100", list: false },
};

function condText(c: RuleCondition) {
  switch (c.type) {
    case "olderThan": return `Older than ${c.days} days`;
    case "largerThan": return `Larger than ${fmt(c.bytes)}`;
    case "kind": return `Kind is ${c.values.join(", ")}`;
    default: return `${COND[c.type].label[0].toUpperCase()}${COND[c.type].label.slice(1)} “${c.values.join(", ")}”`;
  }
}

function actText(a: RuleAction, folders: GrantedFolder[]) {
  if (a.type === "rename") return `Rename to “${a.pattern}”`;
  const f = folders.find((x) => x.id === a.destFolderId);
  return `${a.type === "copy" ? "Copy" : "Move"} to ${[f ? f.displayName : "(folder removed)", ...a.destination].join(" › ")}`;
}

function RuleEditor({ rule, folders, scanFolderId, onSaved, onClose }: {
  rule: Rule | null; folders: GrantedFolder[]; scanFolderId?: string; onSaved: () => void; onClose: () => void;
}) {
  const first = rule?.conditions[0];
  const startType: CondType = first && first.type !== "kind" ? first.type : "nameContains";
  const startValue = !first ? "" : "values" in first ? first.values.join(", ") : first.type === "olderThan" ? String(first.days) : String(Math.round(first.bytes / 1e6));
  const action = rule?.action;
  const [name, setName] = useState(rule?.name ?? "");
  const [type, setType] = useState<CondType>(startType);
  const [value, setValue] = useState(startValue);
  const [act, setAct] = useState<RuleAction["type"]>(action?.type ?? "move");
  const usable = folders.filter((f) => f.available);
  const [folderId, setFolderId] = useState(action && action.type !== "rename" ? action.destFolderId : scanFolderId ?? usable[0]?.id ?? "");
  const [dest, setDest] = useState(action && action.type !== "rename" ? action.destination.join(" / ") : "");
  const [pattern, setPattern] = useState(action?.type === "rename" ? action.pattern : "{date} {name}");
  const [error, setError] = useState<AppError | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError(null);
    const condition: RuleCondition = COND[type].list
      ? { type: type as "nameContains" | "nameStartsWith" | "extension", values: value.split(",").map((v) => v.trim()).filter(Boolean) }
      : type === "olderThan" ? { type, days: Math.max(0, parseInt(value, 10) || 0) } : { type: "largerThan", bytes: Math.round((parseFloat(value) || 0) * 1e6) };
    const nextAction: RuleAction = act === "rename"
      ? { type: "rename", pattern }
      : { type: act, destFolderId: folderId, destination: dest.split(/\s*[/›\\]\s*/).filter(Boolean) };
    // Keep any extra conditions the rule already had (the editor shows the first).
    const conditions = [condition, ...(rule?.conditions.slice(1) ?? [])];
    setSaving(true);
    try {
      // Keep the rule's match, trigger and order (contract 0.7.0); new rules run by hand.
      await api.rulesSave({
        ...(rule?.id ? { id: rule.id } : {}), name: name.trim(), enabled: rule?.enabled ?? true, conditions, action: nextAction,
        match: rule?.match ?? "all", trigger: rule?.trigger ?? { type: "manual" }, order: rule?.order ?? 0,
      });
      onSaved();
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card mb-3">
      <h3>{rule ? "Edit rule" : "New rule"}</h3>
      <div className="fld"><label htmlFor="rule-name">Rule name</label><input id="rule-name" type="text" value={name} placeholder="e.g. Receipts to Finance" onChange={(e) => setName(e.target.value)} /></div>
      <div className="fld"><label htmlFor="rule-cond">When a file…</label><div className="row">
        <select id="rule-cond" value={type} onChange={(e) => setType(e.target.value as CondType)}>{Object.entries(COND).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
        <input type="text" aria-label="Condition value" value={value} placeholder={COND[type].hint} onChange={(e) => setValue(e.target.value)} />
      </div>{(rule?.conditions.length ?? 0) > 1 && <p className="small muted">This rule has {rule!.conditions.length - 1} more condition(s), which are kept.</p>}</div>
      <div className="fld"><label htmlFor="rule-act">Then…</label><select id="rule-act" value={act} onChange={(e) => setAct(e.target.value as RuleAction["type"])}><option value="move">Move to</option><option value="copy">Copy to</option><option value="rename">Rename using pattern</option></select></div>
      {act !== "rename"
        ? <div className="fld"><label htmlFor="rule-folder">Destination</label><div className="row">
            <select id="rule-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>{usable.length ? usable.map((f) => <option key={f.id} value={f.id}>{f.displayName}</option>) : <option value="">Add a folder in Settings first</option>}</select>
            <input type="text" aria-label="Subfolders" value={dest} placeholder="Finance / Receipts" onChange={(e) => setDest(e.target.value)} />
          </div><p className="small muted">A granted folder, then subfolders inside it (created when needed).</p></div>
        : <div className="fld"><label htmlFor="rule-pattern">Pattern</label><input id="rule-pattern" type="text" value={pattern} onChange={(e) => setPattern(e.target.value)} /><p className="small muted">Use {"{name}"}, {"{ext}"}, {"{date}"} (yyyy-mm-dd) and {"{n}"} (1, 2, 3…). The extension is kept if you leave out {"{ext}"}.</p></div>}
      {error && <p className="small" role="alert" style={{ color: "var(--err)" }}>{error.message}{error.code !== "E_INVALID_INPUT" && ` (${error.code})`}</p>}
      <div className="row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={saving} onClick={() => { void save(); }}>Save rule</button></div>
    </div>
  );
}

export function LiveRules() {
  const { go, toast } = useApp();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [policy, setPolicy] = useState<ConflictPolicy>("keepBoth");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const flow = usePlanFlow();
  const { setError } = flow;

  const reload = useCallback(async () => {
    const [list, granted] = await Promise.all([api.rulesList(), api.foldersList()]);
    setRules(list);
    setFolders(granted);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([reload(), api.scansLatest(), api.settingsGet()]).then(([, summary, settings]) => {
      if (!active) return;
      setScan(summary);
      setPolicy(settings.defaultConflictPolicy);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [reload, setError]);

  const toggle = async (rule: Rule) => {
    try {
      await api.rulesSave({ ...rule, enabled: !rule.enabled });
      await reload();
    } catch (e) {
      setError(toAppError(e));
    }
  };
  const remove = async (rule: Rule) => {
    setDeleting(null);
    try {
      await api.rulesDelete({ id: rule.id! });
    } catch (e) {
      const err = toAppError(e);
      if (err.code !== "E_NOT_FOUND") setError(err);
    }
    flow.setPlan(null);
    await reload().catch((e: unknown) => setError(toAppError(e)));
    toast("Rule deleted");
  };
  const preview = (rule: Rule) => {
    if (!scan) return;
    void flow.preview(() => api.rulesPreview({ ruleId: rule.id!, scanId: scan.scanId, conflictPolicy: policy }));
  };

  if (rules === null) return flow.error ? <PlanStatus flow={flow} runningLabel="Applying rule" /> : <p>Loading rules…</p>;
  const busy = flow.busy || !!flow.operationId;

  return (
    <>
      <PlanStatus flow={flow} runningLabel="Applying rule" />
      {editing && <RuleEditor
        rule={editing === "new" ? null : editing}
        folders={folders}
        scanFolderId={scan?.folderId}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); flow.setPlan(null); reload().catch((e: unknown) => setError(toAppError(e))); toast("Rule saved. Use “Preview & apply” to run it."); }}
      />}
      {deleting && <div className="card mb-3"><b>Delete “{deleting.name}”?</b><p className="small muted">The rule is removed. Files it already moved stay where they are (undo them from History).</p><div className="row"><button className="btn" onClick={() => setDeleting(null)}>Cancel</button><button className="btn dan" onClick={() => { void remove(deleting); }}>Delete rule</button></div></div>}
      {!rules.length && !editing
        ? <div className="empty">⚙️ No rules yet. Rules let you say things like “move invoices into Finance”. You’ll always see a preview first. <button className="btn pri" onClick={() => setEditing("new")}>Create your first rule</button></div>
        : <>
          <div className="row mb-3">
            <button className="btn pri" disabled={!!editing} onClick={() => setEditing("new")}>＋ New rule</button>
            <span className="flex-1"></span>
            {scan ? <span className="small muted">Preview runs on your last scan of <b>{scan.folderName}</b>.</span> : <span className="small muted">Scan a folder to preview a rule. <button className="btn sm" onClick={() => go("scan")}>Scan</button></span>}
            <select aria-label="Conflict handling" value={policy} disabled={busy} onChange={(e) => { setPolicy(e.target.value as ConflictPolicy); flow.setPlan(null); }}><option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace</option></select>
          </div>
          <div className="card table-card p-0"><table>
            <thead><tr><th className="w-[60px]">On</th><th>Rule</th><th>When</th><th>Then</th><th className="w-[250px]"></th></tr></thead>
            <tbody>{rules.map((r) => (
              <tr key={r.id}>
                <td><button className={`toggle ${r.enabled ? "on" : ""}`} aria-pressed={r.enabled} aria-label={`Enable ${r.name}`} onClick={() => { void toggle(r); }}></button></td>
                <td><b>{r.name}</b></td>
                <td className="small">{r.conditions.map(condText).join(" and ")}</td>
                <td className="small">{actText(r.action, folders)}</td>
                <td><div className="row justify-end">
                  <button className="btn sm" disabled={busy} onClick={() => setEditing(r)}>Edit</button>
                  <button className="btn sm" disabled={busy} onClick={() => setDeleting(r)}>Delete</button>
                  <button className="btn sm pri" disabled={busy || !r.enabled || !scan} onClick={() => preview(r)}>Preview &amp; apply</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        </>}
      <PlanCard flow={flow} />
    </>
  );
}
