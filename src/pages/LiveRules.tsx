import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { Rule } from "@bindings/Rule";
import type { RuleAction } from "@bindings/RuleAction";
import type { RuleCondition } from "@bindings/RuleCondition";
import type { RuleMatch } from "@bindings/RuleMatch";
import type { RuleSuggestion } from "@bindings/RuleSuggestion";
import type { RuleTrigger } from "@bindings/RuleTrigger";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { hasCommand } from "../backend/features";
import { errorDetail } from "../lib/duplicates";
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

export function triggerText(t: RuleTrigger) {
  return t.type === "daily" ? `Daily at ${t.time}` : t.type === "onChange" ? "When files change" : "Manually";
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
  const [match, setMatch] = useState<RuleMatch>(rule?.match ?? "all");
  const [triggerType, setTriggerType] = useState<RuleTrigger["type"]>(rule?.trigger.type ?? "manual");
  const [time, setTime] = useState(rule?.trigger.type === "daily" ? rule.trigger.time : "09:00");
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
    const trigger: RuleTrigger = triggerType === "daily" ? { type: "daily", time } : { type: triggerType };
    setSaving(true);
    try {
      await api.rulesSave({ ...(rule?.id ? { id: rule.id } : {}), name: name.trim(), enabled: rule?.enabled ?? true, match, conditions, action: nextAction, trigger, order: rule?.order ?? 0 });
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
      </div>{(rule?.conditions.length ?? 0) > 1 && <><p className="small muted">This rule has {rule!.conditions.length - 1} more condition(s), which are kept.</p>
        <label className="row small">Match <select aria-label="How conditions combine" value={match} onChange={(e) => setMatch(e.target.value as RuleMatch)}><option value="all">all conditions</option><option value="any">any condition</option></select></label></>}</div>
      <div className="fld"><label htmlFor="rule-act">Then…</label><select id="rule-act" value={act} onChange={(e) => setAct(e.target.value as RuleAction["type"])}><option value="move">Move to</option><option value="copy">Copy to</option><option value="rename">Rename using pattern</option></select></div>
      {act !== "rename"
        ? <div className="fld"><label htmlFor="rule-folder">Destination</label><div className="row">
            <select id="rule-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>{usable.length ? usable.map((f) => <option key={f.id} value={f.id}>{f.displayName}</option>) : <option value="">Add a folder in Settings first</option>}</select>
            <input type="text" aria-label="Subfolders" value={dest} placeholder="Finance / Receipts" onChange={(e) => setDest(e.target.value)} />
          </div><p className="small muted">A granted folder, then subfolders inside it (created when needed).</p></div>
        : <div className="fld"><label htmlFor="rule-pattern">Pattern</label><input id="rule-pattern" type="text" value={pattern} onChange={(e) => setPattern(e.target.value)} /><p className="small muted">Use {"{name}"}, {"{ext}"}, {"{date}"} (yyyy-mm-dd) and {"{n}"} (1, 2, 3…). The extension is kept if you leave out {"{ext}"}.</p></div>}
      <div className="fld"><label htmlFor="rule-trigger">Run</label><div className="row">
        <select id="rule-trigger" value={triggerType} onChange={(e) => setTriggerType(e.target.value as RuleTrigger["type"])}><option value="manual">Only when I preview it</option><option value="onChange">When files change</option><option value="daily">Every day at</option></select>
        {triggerType === "daily" && <input type="time" aria-label="Time of day" value={time} onChange={(e) => setTime(e.target.value)} />}
      </div>{triggerType !== "manual" && <p className="small muted">Triggered rules rescan the folder and only suggest changes. You still review and apply them.</p>}
      {error && errorDetail(error, "field") === "trigger" && <p className="small" role="alert" style={{ color: "var(--err)" }}>Enter a time like 09:00.</p>}</div>
      {error && <p className="small" role="alert" style={{ color: "var(--err)" }}>{error.message}{error.code !== "E_INVALID_INPUT" && ` (${error.code})`}</p>}
      <div className="row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={saving} onClick={() => { void save(); }}>Save rule</button></div>
    </div>
  );
}

export function LiveRules() {
  const { state, go, toast } = useApp();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [policy, setPolicy] = useState<ConflictPolicy>("keepBoth");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [suggestions, setSuggestions] = useState<RuleSuggestion[]>([]);
  const [applying, setApplying] = useState<string | null>(null);
  const flow = usePlanFlow((result) => {
    if (applying) setSuggestions((items) => items.filter((item) => item.planId !== applying));
    setApplying(null);
    if (result.status !== "completed") toast(`Rule finished: ${result.status}`);
  });
  const { setError } = flow;

  const reload = useCallback(async () => {
    const [list, granted] = await Promise.all([api.rulesList(), api.foldersList()]);
    setRules([...list].sort((a, b) => a.order - b.order));
    setFolders(granted);
  }, []);

  const suggestionsSupported = hasCommand(state.backend?.ping, "rules_suggestions");
  useEffect(() => {
    if (!suggestionsSupported) return;
    let active = true;
    api.rulesSuggestions().then((items) => { if (active) setSuggestions(items); })
      .catch((e: unknown) => { if (active) setError(toAppError(e)); });
    const off = onBackendEvent((event) => {
      if (event.name !== "rule://suggested") return;
      const now = new Date();
      const item: RuleSuggestion = { ...event.payload, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 86_400_000).toISOString() };
      setSuggestions((items) => [...items.filter((existing) => existing.ruleId !== item.ruleId), item]);
    });
    return () => { active = false; off(); };
  }, [setError, suggestionsSupported]);

  const reviewSuggestion = (item: RuleSuggestion) => {
    void flow.preview(async () => {
      const page = await api.planActions({ planId: item.planId, limit: 500 });
      return {
        planId: item.planId, kind: "rule", title: `${item.ruleName}: ${item.actionCount} ${item.actionCount === 1 ? "file" : "files"} to tidy`,
        actions: page.items, nextActionsCursor: page.nextCursor, actionCount: item.actionCount,
        conflictCount: page.items.filter((action) => action.conflict).length,
        totalBytes: page.items.reduce((total, action) => total + action.sizeBytes, 0),
        needsReplaceConfirmation: page.items.some((action) => action.conflict?.policy === "replace"),
        createdAt: item.createdAt, expiresAt: item.expiresAt,
      };
    });
  };
  const applySuggestion = (item: RuleSuggestion) => {
    setApplying(item.planId);
    void flow.applyPlan(item.planId);
  };
  const dragFrom = useRef<number | null>(null);
  const move = async (index: number, delta: number) => {
    if (!rules || delta === 0) return;
    const next = [...rules];
    const [moved] = next.splice(index, 1);
    next.splice(index + delta, 0, moved);
    setRules(next);
    try {
      setRules(await api.rulesReorder({ ids: next.map((rule) => rule.id!) }).then((list) => [...list].sort((a, b) => a.order - b.order)));
    } catch (e) {
      setError(toAppError(e));
      await reload().catch(() => {});
    }
  };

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
      {suggestions.filter((item) => Date.parse(item.expiresAt) > Date.now()).map((item) => <div className="banner info" key={item.planId}>
        <div className="flex-1">Rule <b>{item.ruleName}</b> has {item.actionCount} {item.actionCount === 1 ? "file" : "files"} to tidy.</div>
        <button className="btn sm" disabled={busy} onClick={() => reviewSuggestion(item)}>Review</button>
        <button className="btn sm pri" disabled={busy} onClick={() => applySuggestion(item)}>Apply</button>
      </div>)}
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
            <span className="small muted">Earlier rules win when triggered rules match the same file.</span>
            <span className="flex-1"></span>
            {scan ? <span className="small muted">Preview runs on your last scan of <b>{scan.folderName}</b>.</span> : <span className="small muted">Scan a folder to preview a rule. <button className="btn sm" onClick={() => go("scan")}>Scan</button></span>}
            <select aria-label="Conflict handling" value={policy} disabled={busy} onChange={(e) => { setPolicy(e.target.value as ConflictPolicy); flow.setPlan(null); }}><option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace</option></select>
          </div>
          <div className="card table-card p-0"><table>
            <thead><tr><th className="w-[60px]">On</th><th className="w-[70px]">Order</th><th>Rule</th><th>When</th><th>Then</th><th>Runs</th><th className="w-[250px]"></th></tr></thead>
            <tbody>{rules.map((r, index) => (
              <tr key={r.id} draggable={!busy}
                onDragStart={() => { dragFrom.current = index; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const from = dragFrom.current; dragFrom.current = null; if (from !== null) void move(from, index - from); }}
                title="Drag to reorder">
                <td><button className={`toggle ${r.enabled ? "on" : ""}`} aria-pressed={r.enabled} aria-label={`Enable ${r.name}`} onClick={() => { void toggle(r); }}></button></td>
                <td><div className="row">
                  <button className="btn sm" aria-label={`Move ${r.name} up`} disabled={busy || index === 0} onClick={() => { void move(index, -1); }}>↑</button>
                  <button className="btn sm" aria-label={`Move ${r.name} down`} disabled={busy || index === rules.length - 1} onClick={() => { void move(index, 1); }}>↓</button>
                </div></td>
                <td><b>{r.name}</b></td>
                <td className="small">{r.conditions.map(condText).join(r.match === "any" ? " or " : " and ")}</td>
                <td className="small">{actText(r.action, folders)}</td>
                <td className="small">{triggerText(r.trigger)}</td>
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
