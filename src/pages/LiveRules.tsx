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
import { saveUsesExistingFolder, subfolderNames, uniqueFolderName, usesExistingFolder } from "../lib/ruleRun";
import { scanFolder, scanLocations } from "../backend/scans";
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

const ADD_FOLDER = "__add_folder__";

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
  const [granted, setGranted] = useState(folders);
  const usable = granted.filter((f) => f.available);
  const [folderId, setFolderId] = useState(action && action.type !== "rename" ? action.destFolderId : scanFolderId ?? usable[0]?.id ?? "");
  const [dest, setDest] = useState(action && action.type !== "rename" ? action.destination.join(" / ") : "");
  const [useExisting, setUseExisting] = useState(usesExistingFolder(rule?.id));
  const destName = dest.split(/\s*[/›\\]\s*/).filter(Boolean).pop() ?? "";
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
      const saved = await api.rulesSave({ ...(rule?.id ? { id: rule.id } : {}), name: name.trim(), enabled: rule?.enabled ?? true, match, conditions, action: nextAction, trigger, order: rule?.order ?? 0 });
      if (saved.id) saveUsesExistingFolder(saved.id, useExisting);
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
            <select id="rule-folder" aria-label="Destination folder" value={folderId} onChange={(e) => {
              if (e.target.value !== ADD_FOLDER) { setFolderId(e.target.value); return; }
              api.foldersGrant({ title: "Choose a destination folder" }).then(({ folder }) => {
                if (!folder) return;
                setGranted((items) => [...items.filter((item) => item.id !== folder.id), folder]);
                setFolderId(folder.id);
              }).catch((err: unknown) => setError(toAppError(err)));
            }}>
              {!usable.length && <option value="">Choose a folder…</option>}
              {usable.map((f) => <option key={f.id} value={f.id}>{f.displayName}</option>)}
              <option value={ADD_FOLDER}>Choose another folder…</option>
            </select>
            <span className="muted">›</span>
            <input type="text" className="flex-1 min-w-[220px]" aria-label="Folder to move files into" value={dest} placeholder="Folder name, e.g. T or Finance / Receipts" onChange={(e) => setDest(e.target.value)} />
            <label className="row small rule-existing" title="What happens when this folder is already there">
              <input type="checkbox" checked={useExisting} disabled={!destName} onChange={(e) => setUseExisting(e.target.checked)} /> Use existing folder if it’s already there
            </label>
          </div>
          <p className="field-hint">{!destName
            ? "Type a folder name to move files into a folder inside the destination."
            : useExisting
              ? `If “${destName}” already exists, files are moved into it; otherwise it’s created.`
              : `A new folder is created each time the rule runs (“${destName}”, or “${destName} (2)” if that name is taken), and the files are moved into it.`}</p>
          {destName && !useExisting && triggerType !== "manual" && <p className="field-hint">Automatic runs (when files change or daily) still use the existing folder until the backend supports this option. Use “Run on all folders” to create a new one.</p>}</div>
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

interface RuleRun {
  rule: Rule;
  /** The rule previewed; a hidden copy when files go into a new folder. */
  ruleId: string;
  temp: boolean;
  folders: GrantedFolder[];
  index: number;
  results: string[];
}

export function LiveRules() {
  const { state, toast } = useApp();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [policy, setPolicy] = useState<ConflictPolicy>("keepBoth");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [suggestions, setSuggestions] = useState<RuleSuggestion[]>([]);
  const [applying, setApplying] = useState<string | null>(null);
  const [run, setRun] = useState<RuleRun | null>(null);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const runRef = useRef<RuleRun | null>(null);
  runRef.current = run;
  const scanCache = useRef(new Map<string, string>());
  const advance = (note: string) => setRun((current) => current && { ...current, index: current.index + 1, results: [...current.results, note] });
  const flow = usePlanFlow((result) => {
    if (applying) setSuggestions((items) => items.filter((item) => item.planId !== applying));
    setApplying(null);
    const current = runRef.current;
    if (current) advance(`${current.folders[current.index]?.displayName}: ${result.detail}`);
    else if (result.status !== "completed") toast(`Rule finished: ${result.status}`);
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
  const scanOnce = async (folderId: string) => {
    const cached = scanCache.current.get(folderId);
    if (cached) return cached;
    const summary = await scanFolder(folderId);
    scanCache.current.set(folderId, summary.scanId);
    return summary.scanId;
  };

  /** Runs a rule over every available granted folder, one folder's preview at a time. */
  const startRun = async (rule: Rule) => {
    setError(null);
    flow.setPlan(null);
    scanCache.current.clear();
    try {
      const granted = (await api.foldersList()).filter((folder) => folder.available);
      if (!granted.length) throw { code: "E_INVALID_INPUT", message: "Grant a folder in Settings first.", retryable: false };
      let ruleId = rule.id!;
      let temp = false;
      let note: string | undefined;
      const action = rule.action;
      if (action.type !== "rename" && action.destination.length && !usesExistingFolder(rule.id)) {
        setRunStatus("Checking the destination folder…");
        const parent = action.destination.slice(0, -1);
        const base = action.destination[action.destination.length - 1];
        // Include hidden files so a folder holding only hidden files still counts as existing.
        const destination = await scanFolder(action.destFolderId, true);
        const existing = subfolderNames(await scanLocations(destination.scanId), parent);
        const name = uniqueFolderName(base, existing);
        if (name !== base) {
          // The backend always reuses an existing folder, so preview a hidden copy of the rule that targets the new name.
          const { id: _, order: __, ...copy } = rule;
          const saved = await api.rulesSave({ ...copy, order: 0, name: `${rule.name} → ${name}`, enabled: false, trigger: { type: "manual" }, action: { ...action, destination: [...parent, name] } });
          ruleId = saved.id!;
          temp = true;
          setHidden((previous) => new Set(previous).add(ruleId));
          note = `“${base}” already exists, so a new folder “${name}” is created for these files.`;
        } else {
          note = `A new folder “${base}” is created for these files.`;
        }
      }
      setRun({ rule, ruleId, temp, folders: granted, index: 0, results: note ? [note] : [] });
    } catch (e) {
      setRunStatus(null);
      setError(toAppError(e));
    }
  };

  const finishRun = async (current: RuleRun) => {
    setRun(null);
    setRunStatus(null);
    if (current.temp) {
      await api.rulesDelete({ id: current.ruleId }).catch(() => {});
      setHidden((previous) => { const next = new Set(previous); next.delete(current.ruleId); return next; });
    }
    toast(`“${current.rule.name}” checked ${current.folders.length} ${current.folders.length === 1 ? "folder" : "folders"}.`);
  };

  useEffect(() => {
    const current = run;
    if (!current) return;
    if (current.index >= current.folders.length) { void finishRun(current); return; }
    const folder = current.folders[current.index];
    let active = true;
    setRunStatus(`Scanning ${folder.displayName} (${current.index + 1} of ${current.folders.length})…`);
    void flow.preview(async () => {
      const scanId = await scanOnce(folder.id);
      if (active) setRunStatus(null);
      return api.rulesPreview({ ruleId: current.ruleId, scanId, conflictPolicy: policy });
    });
    return () => { active = false; };
  }, [run?.ruleId, run?.index]);

  // Nothing to do in this folder: move on.
  useEffect(() => {
    if (run && flow.plan && flow.plan.actionCount === 0) advance(`${run.folders[run.index]?.displayName}: nothing to move`);
  }, [flow.plan?.planId]);

  // A hidden copy left behind (e.g. the screen closed mid-run) is removed.
  useEffect(() => () => {
    const current = runRef.current;
    if (current?.temp) void api.rulesDelete({ id: current.ruleId }).catch(() => {});
  }, []);

  if (rules === null) return flow.error ? <PlanStatus flow={flow} runningLabel="Applying rule" /> : <p>Loading rules…</p>;
  const busy = flow.busy || !!flow.operationId || !!run;

  return (
    <>
      <PlanStatus flow={flow} runningLabel="Applying rule" />
      {run && <div className="banner info" role="status">
        <div className="flex-1">
          <b>Running “{run.rule.name}” on all folders</b> · {Math.min(run.index + 1, run.folders.length)} of {run.folders.length}: {run.folders[run.index]?.displayName}
          {runStatus && <div className="small"><span className="spin"></span> {runStatus}</div>}
          {run.results.map((line, index) => <div className="small muted" key={index}>{line}</div>)}
        </div>
        <button className="btn sm" disabled={flow.busy || !!flow.operationId} onClick={() => { flow.setPlan(null); advance(`${run.folders[run.index]?.displayName}: skipped`); }}>Skip this folder</button>
        <button className="btn sm" disabled={flow.busy || !!flow.operationId} onClick={() => { flow.setPlan(null); void finishRun(run); }}>Stop</button>
      </div>}
      {!run && runStatus && <div className="banner" role="status"><span className="spin"></span> {runStatus}</div>}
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
        onSaved={() => { setEditing(null); flow.setPlan(null); reload().catch((e: unknown) => setError(toAppError(e))); toast("Rule saved. Use “Run on all folders” to preview it."); }}
      />}
      {deleting && <div className="card mb-3"><b>Delete “{deleting.name}”?</b><p className="small muted">The rule is removed. Files it already moved stay where they are (undo them from History).</p><div className="row"><button className="btn" onClick={() => setDeleting(null)}>Cancel</button><button className="btn dan" onClick={() => { void remove(deleting); }}>Delete rule</button></div></div>}
      {!rules.length && !editing
        ? <div className="empty"><p>⚙️ No rules yet. Rules let you say things like “move invoices into Finance”. You’ll always see a preview first.</p><button className="btn pri mt-3" onClick={() => setEditing("new")}>Create your first rule</button></div>
        : <>
          <div className="row mb-3">
            <button className="btn pri" disabled={!!editing} onClick={() => setEditing("new")}>＋ New rule</button>
            <span className="small muted">Earlier rules win when triggered rules match the same file.</span>
            <span className="flex-1"></span>
            <span className="small muted">Rules run on every folder you’ve granted. Each folder is scanned, then previewed before anything moves.</span>
            <select aria-label="Conflict handling" value={policy} disabled={busy} onChange={(e) => { setPolicy(e.target.value as ConflictPolicy); flow.setPlan(null); }}><option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace</option></select>
          </div>
          <div className="card table-card p-0"><table>
            <thead><tr><th className="w-[60px]">On</th><th className="w-[70px]">Order</th><th>Rule</th><th>When</th><th>Then</th><th>Runs</th><th className="w-[250px]"></th></tr></thead>
            <tbody>{rules.filter((r) => !hidden.has(r.id!)).map((r, index) => (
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
                  <button className="btn sm pri" disabled={busy || !r.enabled} onClick={() => { void startRun(r); }}>Run on all folders</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        </>}
      <PlanCard flow={flow} />
    </>
  );
}
