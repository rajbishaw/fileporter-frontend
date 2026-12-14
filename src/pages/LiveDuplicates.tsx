import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CopyContext } from "@bindings/CopyContext";
import type { DuplicateAction } from "@bindings/DuplicateAction";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { DuplicateScope } from "@bindings/DuplicateScope";
import type { DuplicatesPage } from "@bindings/DuplicatesPage";
import type { FolderDuplicateSet } from "@bindings/FolderDuplicateSet";
import type { KeepPolicy } from "@bindings/KeepPolicy";
import type { OpProgress } from "@bindings/OpProgress";
import type { RegenerableFolders } from "@bindings/RegenerableFolders";
import type { ScanSummary } from "@bindings/ScanSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { track } from "../backend/events";
import { FileListView } from "../components/FileListView";
import { FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { createThumbnailLoader } from "../lib/categoryFiles";
import { cx } from "../lib/cx";
import { ChevronDown, EyeOff, Info, RefreshCw, SlidersHorizontal } from "lucide-react";
import { ALL_CONTEXTS, CONFIDENCE, CONTEXT_LABELS, errorDetail, hiddenNotices, initialSelection, removesEveryCopy } from "../lib/duplicates";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { PlanCard, PlanStatus, usePlanFlow, type PlanFlow } from "./LivePlan";

type Section = "copies" | "regenerable" | "folders";

const SECTION_HINTS: Record<Section, string> = {
  copies: "Files with exactly the same content, even if their names differ. Keep one copy and remove the extras.",
  regenerable: "Folders that coding tools create and can rebuild, such as node_modules. Safe to remove; each row shows the command that brings it back.",
  folders: "Whole folders whose contents match another folder, such as “Photos” and “Photos (1)”. Keep one and remove the extra folder in one step.",
};
type PageMeta = Omit<DuplicatesPage, "items" | "nextCursor">;

const KEEP_POLICIES: { value: KeepPolicy; label: string }[] = [
  { value: "oldest", label: "Oldest copy" },
  { value: "newest", label: "Newest copy" },
  { value: "shortestPath", label: "Shortest path" },
  { value: "inFolder", label: "Copy in folder…" },
];

function KeepOneCopyError({ flow, field, text }: { flow: PlanFlow; field: string; text: string }) {
  if (flow.error?.code !== "E_INVALID_INPUT" || !errorDetail(flow.error, field)) return null;
  return <div className="banner warn">{text}</div>;
}

function ExactCopies({ scan, scope, onScope, active }: { scan: ScanSummary; scope: DuplicateScope; onScope: (scope: DuplicateScope) => void; active: boolean }) {
  const { state } = useApp();
  const [viewSize, setViewSize] = useFileViewSize();
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [scan.scanId]);
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [nextCursor, setNextCursor] = useState<string>();
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [contexts, setContexts] = useState<CopyContext[]>(["user"]);
  const [allSizes, setAllSizes] = useState(false);
  const [includeKept, setIncludeKept] = useState(false);
  const [keepPolicy, setKeepPolicy] = useState<KeepPolicy>("oldest");
  const [keepFolder, setKeepFolder] = useState("");
  const [appliedKeepFolder, setAppliedKeepFolder] = useState("");
  const [defaultAction, setDefaultAction] = useState<DuplicateAction>("trash");
  const [loadingMore, setLoadingMore] = useState(false);
  const [finding, setFinding] = useState<string | null>(null);
  const [findProgress, setFindProgress] = useState<OpProgress | null>(null);
  const [findDetail, setFindDetail] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<Set<string>>(new Set());
  const autoChecked = useRef(new Set<string>());
  const flow = usePlanFlow(() => setRevision((value) => value + 1));
  const { setError } = flow;
  const trashLabel = state.backend?.capabilities.trashLabel ?? "Trash";
  const request = useMemo(() => ({
    scanId: scan.scanId,
    ...(contexts.length === 1 && contexts[0] === "user" ? {} : { contexts }),
    ...(allSizes ? { minSizeBytes: 0 } : {}),
    ...(includeKept ? { includeKept: true } : {}),
    ...(scope === "allFolders" ? { scope } : {}),
    keepPolicy,
    ...(keepPolicy === "inFolder" && appliedKeepFolder ? { keepFolderPath: appliedKeepFolder } : {}),
  }), [scan.scanId, contexts, allSizes, includeKept, scope, keepPolicy, appliedKeepFolder]);

  const followed = useRef<string | null>(null);
  const follow = useCallback((operationId: string) => {
      if (followed.current === operationId) return;
      followed.current = operationId;
      setFinding(operationId);
      let stop = () => {};
      stop = track(operationId, (event) => {
        if (event.name === "op://progress") setFindProgress(event.payload);
        if (event.name === "op://completed") {
          setFinding(null);
          setFindProgress(null);
          setFindDetail(event.payload.detail);
          setRevision((value) => value + 1);
          queueMicrotask(() => stop());
        }
      });
  }, []);

  const find = useCallback(async () => {
    setError(null);
    setFindDetail(null);
    try {
      const request = { scanId: scan.scanId, ...(scope === "allFolders" ? { scope } : {}) };
      const running = hasCommand(state.backend?.ping, "duplicates_check_status") ? await api.duplicatesCheckStatus(request) : null;
      if (running) {
        if (running.progress) setFindProgress(running.progress);
        follow(running.operationId);
        return;
      }
      follow((await api.duplicatesFind(request)).operationId);
    } catch (e) {
      setError(toAppError(e));
    }
  }, [scan.scanId, scope, setError, follow, state.backend?.ping]);

  useEffect(() => {
    if (!hasCommand(state.backend?.ping, "duplicates_check_status")) return;
    let active = true;
    api.duplicatesCheckStatus({ scanId: scan.scanId, ...(scope === "allFolders" ? { scope } : {}) }).then((running) => {
      if (!active || !running) return;
      if (running.progress) setFindProgress(running.progress);
      follow(running.operationId);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [scan.scanId, scope, follow, setError, state.backend?.ping]);

  useEffect(() => {
    api.settingsGet().then((settings) => setDefaultAction(settings.defaultDuplicateAction))
      .catch((e: unknown) => setError(toAppError(e)));
  }, [setError]);

  useEffect(() => {
    let active = true;
    flow.setPlan(null);
    api.duplicatesList({ ...request, limit: 50 }).then((page) => {
      if (!active) return;
      const { items, nextCursor: next, ...rest } = page;
      setGroups(rest.checked ? items : null);
      setMeta(rest);
      setNextCursor(next);
      setSelected(initialSelection(items, {}));
      const key = `${scan.scanId}:${scope}`;
      if (!rest.checked && !autoChecked.current.has(key)) {
        autoChecked.current.add(key);
        void find();
      }
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [request, revision]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.duplicatesList({ ...request, cursor: nextCursor, limit: 50 });
      setGroups((previous) => [...(previous ?? []), ...page.items]);
      setSelected((previous) => initialSelection(page.items, previous));
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const keep = async (group: DuplicateGroup, keepIt: boolean) => {
    setError(null);
    try {
      if (keepIt) await api.duplicatesKeepGroup({ scanId: scan.scanId, groupId: group.groupId });
      else await api.duplicatesUnkeepGroup({ scanId: scan.scanId, groupId: group.groupId });
      setRevision((value) => value + 1);
    } catch (e) {
      setError(toAppError(e));
    }
  };

  const busy = flow.busy || !!flow.operationId || !!finding;
  const list = groups ?? [];
  const chosen = list.flatMap((group) => group.files).filter((file) => selected[file.id]);
  const frees = chosen.reduce((total, file) => total + file.sizeBytes, 0);
  const wholeGroup = list.some((group) => removesEveryCopy(group, selected));
  const preview = (action: DuplicateAction) => flow.preview(() => api.duplicatesPreview({
    scanId: scan.scanId, fileIds: chosen.map((file) => file.id), action, ...(scope === "allFolders" ? { scope } : {}),
  }));
  const pick = (choose: (group: DuplicateGroup, id: string) => boolean) => {
    const out: Record<string, boolean> = {};
    for (const group of list) for (const file of group.files) out[file.id] = choose(group, file.id);
    setSelected(out);
    setError(null);
    flow.setPlan(null);
  };
  const notices = meta ? hiddenNotices(meta, { contexts, allSizes, includeKept }) : [];
  const showContext = (context: CopyContext, on: boolean) =>
    setContexts((previous) => ALL_CONTEXTS.filter((item) => item === "user" || (item === context ? on : previous.includes(item))));
  const reveal = (key: "contexts" | "small" | "kept") => {
    if (key === "contexts") setContexts(ALL_CONTEXTS);
    else if (key === "small") setAllSizes(true);
    else setIncludeKept(true);
  };

  const hiddenRows = meta ? [
    ...ALL_CONTEXTS.filter((context) => context !== "user" && !contexts.includes(context)).flatMap((context) => {
      const count = meta.contextCounts.find((entry) => entry.context === context)?.groupCount ?? 0;
      return count ? [{ key: context, tone: context, text: `${count.toLocaleString()} ${CONTEXT_LABELS[context].toLowerCase().replace(" files", "")} ${count === 1 ? "group" : "groups"} hidden`, action: "Show", reveal: () => showContext(context, true) }] : [];
    }),
    ...notices.filter((notice) => notice.key !== "contexts").map((notice) => ({ key: notice.key, tone: notice.key, text: notice.text, action: notice.action, reveal: () => reveal(notice.key) })),
  ] : [];
  const advancedCount = contexts.filter((context) => context !== "user").length + (allSizes ? 1 : 0) + (includeKept ? 1 : 0);
  const trashButton = <button key="trash" className={cx("btn", defaultAction === "trash" && "pri")} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("trash"); }}>Review {chosen.length} for {trashLabel}…</button>;
  const moveButton = <button key="move" className={cx("btn", defaultAction === "moveToReview" && "pri")} disabled={busy || !chosen.length || wholeGroup} onClick={() => { void preview("moveToReview"); }}>Review move to folder…</button>;
  const toggleSet = (setter: typeof setCollapsed, id: string) => setter((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  if (!active) return null;
  return (
    <>
      <PlanStatus flow={flow} runningLabel="Removing duplicates" />
      <KeepOneCopyError flow={flow} field="groupId" text="Keep at least one copy in each group. FilePorter won’t remove the last copy of a file." />
      <div className="dup-toolbar" role="toolbar" aria-label="Duplicate options">
        <label className="dup-toggle"><input type="checkbox" checked={scope === "allFolders"} disabled={busy} onChange={(e) => onScope(e.target.checked ? "allFolders" : "scan")} /> All folders</label>
        <label className="dup-field" htmlFor="keep-policy">Copy to keep
          <select id="keep-policy" value={keepPolicy} disabled={busy} onChange={(e) => { setKeepPolicy(e.target.value as KeepPolicy); if (e.target.value !== "inFolder") setAppliedKeepFolder(""); }}>
            {KEEP_POLICIES.map((policy) => <option key={policy.value} value={policy.value}>{policy.label}</option>)}
          </select>
        </label>
        {keepPolicy === "inFolder" && <form className="dup-field" onSubmit={(e) => { e.preventDefault(); setAppliedKeepFolder(keepFolder.trim()); }}>
          <input type="text" aria-label="Folder to keep copies in" placeholder="Photos" value={keepFolder} onChange={(e) => setKeepFolder(e.target.value)} />
          <button className="btn sm" disabled={busy || !keepFolder.trim()}>Apply</button>
        </form>}
        <details className="dup-advanced">
          <summary><SlidersHorizontal size={13} aria-hidden="true" /> Advanced{advancedCount > 0 && <span className="org-badge">{advancedCount}</span>}</summary>
          <div className="dup-advanced-panel">
            <span className="dup-advanced-title">Also show</span>
            {(["project", "dependency"] as const).map((context) => <label key={context}><input type="checkbox" checked={contexts.includes(context)} disabled={busy} onChange={(e) => showContext(context, e.target.checked)} /> {CONTEXT_LABELS[context]}</label>)}
            <label><input type="checkbox" checked={allSizes} disabled={busy} onChange={(e) => setAllSizes(e.target.checked)} /> Small files (all sizes)</label>
            <label><input type="checkbox" checked={includeKept} disabled={busy} onChange={(e) => setIncludeKept(e.target.checked)} /> Groups you kept</label>
          </div>
        </details>
        <span className="flex-1"></span>
        <FileViewSelector size={viewSize} onChange={setViewSize} />
        <button className="btn sm" disabled={busy} onClick={() => { void find(); }}><RefreshCw size={12} aria-hidden="true" /> {groups === null ? "Check for duplicates" : "Check again"}</button>
      </div>
      {finding && <div className="dup-finding" role="status"><span className="spin"></span> Comparing file contents{scope === "allFolders" ? " in all your folders" : ` in ${scan.folderName}`}… {findProgress && `${findProgress.completed.toLocaleString()}${findProgress.total !== undefined ? ` of ${findProgress.total.toLocaleString()}` : ""} files`} <button className="btn sm" onClick={() => { api.operationCancel({ operationId: finding }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      {findDetail && !finding && <div className="banner ok dup-done" role="status">{findDetail}</div>}
      {hiddenRows.length > 0 && <div className="dup-hidden" aria-label="Hidden groups">
        {hiddenRows.map((row) => <div key={row.key} className={`dup-hidden-row tone-${row.tone}`}>
          <EyeOff size={12} aria-hidden="true" /><span>{row.text}</span>
          <button type="button" className="dup-link" disabled={busy} onClick={row.reveal}>{row.action}</button>
        </div>)}
      </div>}
      {groups === null && !finding && <div className="empty">Duplicates haven’t been checked{scope === "allFolders" ? " across all folders" : " for this scan"}. <button className="btn pri" onClick={() => { void find(); }}>Check for duplicates</button></div>}
      {groups !== null && !groups.length && !finding && <div className="empty">🎉 No duplicates to show{hiddenRows.length ? " with these filters" : ""}.</div>}
      {!!groups?.length && meta && <>
        <div className="dup-summary" role="region" aria-label="Selection summary">
          <div className="dup-summary-figures">
            <span className="dup-recover"><b>{fmt(meta.recoverableBytes)}</b><small>can be freed</small></span>
            <span className="dup-stat"><b>{meta.groupCount.toLocaleString()}</b> {meta.groupCount === 1 ? "group" : "groups"}</span>
            <span className="dup-stat"><b>{meta.fileCount.toLocaleString()}</b> files</span>
            <span className={cx("dup-stat dup-picked", chosen.length > 0 && "on")} aria-live="polite"><b>{chosen.length.toLocaleString()}</b> {chosen.length === 1 ? "copy" : "copies"} selected{chosen.length > 0 && <> · frees <b>{fmt(frees)}</b></>}</span>
          </div>
          <div className="dup-summary-actions">
            <button className="btn sm ghost" disabled={busy} onClick={() => pick((group, id) => !group.kept && id !== group.suggestedKeepId)}>Select all extra copies</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => pick(() => false)}>Clear</button>
            <span className="dup-divider" aria-hidden="true" />
            {defaultAction === "trash" ? [moveButton, trashButton] : [trashButton, moveButton]}
          </div>
        </div>
        {flow.busy && !flow.plan && !flow.operationId && <div className="banner" role="status">Preparing the review… No files have been moved.</div>}
        {wholeGroup && <div className="banner warn">Keep at least one copy in each group. FilePorter won’t remove the last copy of a file.</div>}
        <PlanCard flow={flow} />
        {groups.map((group) => {
          const removing = group.files.filter((file) => selected[file.id]);
          const kept = group.fileCount - removing.length;
          const confidence = CONFIDENCE[group.confidence];
          const open = !collapsed.has(group.groupId);
          const showDetails = details.has(group.groupId);
          return (
            <section className={cx("dupg", removing.length > 0 && "has-selection")} key={group.groupId} aria-label={group.files[0]?.name}>
              <div className="hd">
                <button type="button" className="dupg-toggle" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${group.files[0]?.name ?? "group"}`} onClick={() => toggleSet(setCollapsed, group.groupId)}><ChevronDown size={14} aria-hidden="true" /></button>
                <div className="dupg-title">
                  <b title={group.files[0]?.name}>{group.files[0]?.name}</b>
                  <span className="dupg-meta">{group.fileCount.toLocaleString()} copies · {fmt(group.sizeBytes)} each · <span className="dupg-free">{fmt(group.recoverableBytes)} reclaimable</span></span>
                </div>
                <span className="dupg-tags">
                  <span className={`chip ${confidence.chip}`}>{confidence.label}</span>
                  <span className="chip info">{CONTEXT_LABELS[group.context]}</span>
                  {group.kept && <span className="chip mute">Kept</span>}
                  {kept === 0 && <span className="chip err">Keep at least one copy</span>}
                </span>
                <span className="dupg-keeping">Keeping {kept}</span>
                <button type="button" className="btn sm ghost" aria-expanded={showDetails} onClick={() => toggleSet(setDetails, group.groupId)}>{showDetails ? "Hide details" : "Details"}</button>
                {group.kept
                  ? <button className="btn sm" disabled={busy} onClick={() => { void keep(group, false); }}>Stop keeping</button>
                  : <button className={cx("btn sm", group.confidence === "keep" ? "pri" : "ghost")} disabled={busy} onClick={() => { void keep(group, true); }}>Keep all</button>}
              </div>
              {showDetails && <dl className="dupg-details">
                <div><dt>Why</dt><dd>{group.reason}</dd></div>
                {group.fileCount > group.files.length && <div><dt>Not listed</dt><dd>{(group.fileCount - group.files.length).toLocaleString()} more copies, kept</dd></div>}
                <div><dt>Content hash</dt><dd className="path" title={group.contentHash}>{group.contentHash}</dd></div>
              </dl>}
              <div className={cx("dupg-body", open && "open")}><div>
                <FileListView selector={false} revision={scan.scanId} load={loadThumbnail} items={group.files.map((file) => ({
                  file: { id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes,
                    path: file.path ? file.path : [scan.folderName, ...file.location].join(" › "), modifiedAt: file.modifiedAt,
                    placeholder: file.isPlaceholder, symlink: file.isSymlink,
                    thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined },
                  collapsePath: true,
                  selected: !!selected[file.id], selectionDisabled: busy || group.kept,
                  onSelect: (on) => { setSelected((previous) => ({ ...previous, [file.id]: on })); flow.setPlan(null); setError(null); },
                  description: selected[file.id] ? <span className="dup-status remove">Remove</span>
                    : <span className="dup-status keep">{file.id === group.suggestedKeepId ? "Keep · suggested" : "Keep"}</span>,
                }))} />
              </div></div>
            </section>
          );
        })}
        {nextCursor && <button className="btn" disabled={loadingMore} onClick={() => { void loadMore(); }}>{loadingMore ? "Loading…" : "Show more groups"}</button>}
      </>}
    </>
  );
}

function RegenerableFoldersSection({ scan }: { scan: ScanSummary }) {
  const [data, setData] = useState<RegenerableFolders | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [revision, setRevision] = useState(0);
  const flow = usePlanFlow(() => setRevision((value) => value + 1));
  const { setError } = flow;
  useEffect(() => {
    let active = true;
    api.regenerableFoldersList({ scanId: scan.scanId }).then((value) => { if (active) { setData(value); setSelected(new Set()); } })
      .catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [scan.scanId, revision, setError]);
  const busy = flow.busy || !!flow.operationId;
  const chosen = data?.items.filter((item) => selected.has(item.relPath)) ?? [];
  const hints = [...new Set(chosen.map((item) => item.restoreHint))];
  return <>
    <PlanStatus flow={flow} runningLabel="Moving folders" />
    {!data ? <p>Looking for project folders…</p> : !data.items.length ? <div className="empty">No rebuildable project folders (like node_modules or build output) in {scan.folderName}.</div> : <>
      <div className="dup-summary">
        <div className="dup-summary-figures">
          <span className="dup-recover"><b>{fmt(data.totalBytes)}</b><small>can be freed</small></span>
          <span className="dup-stat"><b>{data.items.length.toLocaleString()}</b> {data.items.length === 1 ? "folder" : "folders"}</span>
          <span className="dup-stat"><b>{data.fileCount.toLocaleString()}</b> files</span>
          <span className={cx("dup-stat dup-picked", chosen.length > 0 && "on")} aria-live="polite"><b>{chosen.length}</b> selected</span>
        </div>
        <div className="dup-summary-actions"><button className="btn pri" disabled={busy || !chosen.length} onClick={() => { void flow.preview(() => api.regenerableFoldersPreview({ scanId: scan.scanId, folderPaths: chosen.map((item) => item.relPath) })); }}>Review {chosen.length} for removal…</button></div>
      </div>
      {!!hints.length && <div className="banner warn">You’ll need to run {hints.map((hint, index) => <span key={hint}>{index > 0 && ", "}<code>{hint}</code></span>)} in that project before using it again.</div>}
      <PlanCard flow={flow} />
      <div className="card table-card p-0"><table>
        <thead><tr><th></th><th>Folder</th><th>Project</th><th>Size</th><th>To get it back</th></tr></thead>
        <tbody>{data.items.map((item) => <tr key={item.relPath}>
          <td><input type="checkbox" aria-label={`Select ${item.relPath}`} checked={selected.has(item.relPath)} disabled={busy}
            onChange={(e) => { flow.setPlan(null); setSelected((previous) => { const next = new Set(previous); if (e.target.checked) next.add(item.relPath); else next.delete(item.relPath); return next; }); }} /></td>
          <td><b>{item.name}</b></td>
          <td>{item.projectName} <span className="small muted">({item.projectRelPath || "."})</span></td>
          <td>{fmt(item.sizeBytes)} <span className="small muted">· {item.fileCount.toLocaleString()} files</span></td>
          <td><code>{item.restoreHint}</code></td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </>;
}

function IdenticalFoldersSection({ scan }: { scan: ScanSummary }) {
  const [sets, setSets] = useState<FolderDuplicateSet[] | null>(null);
  const [meta, setMeta] = useState<{ setCount: number; recoverableBytes: number; checked: boolean } | null>(null);
  const [nextCursor, setNextCursor] = useState<string>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [revision, setRevision] = useState(0);
  const flow = usePlanFlow(() => setRevision((value) => value + 1));
  const { setError } = flow;
  const preselect = (items: FolderDuplicateSet[], previous: Set<string>) => {
    const next = new Set(previous);
    for (const set of items) for (const folder of set.folders) if (folder.relPath !== set.suggestedKeepRelPath) next.add(folder.relPath);
    return next;
  };
  useEffect(() => {
    let active = true;
    api.folderDuplicatesList({ scanId: scan.scanId, limit: 50 }).then(({ items, nextCursor: next, ...rest }) => {
      if (!active) return;
      setSets(items);
      setMeta(rest);
      setNextCursor(next);
      setSelected(preselect(items, new Set()));
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); });
    return () => { active = false; };
  }, [scan.scanId, revision, setError]);
  const loadMore = async () => {
    if (!nextCursor) return;
    try {
      const page = await api.folderDuplicatesList({ scanId: scan.scanId, cursor: nextCursor, limit: 50 });
      setSets((previous) => [...(previous ?? []), ...page.items]);
      setSelected((previous) => preselect(page.items, previous));
      setNextCursor(page.nextCursor);
    } catch (e) { setError(toAppError(e)); }
  };
  const busy = flow.busy || !!flow.operationId;
  const allSets = sets ?? [];
  const wholeSet = allSets.some((set) => set.folders.every((folder) => selected.has(folder.relPath)));
  const chosen = allSets.flatMap((set) => set.folders.filter((folder) => selected.has(folder.relPath)));
  return <>
    <PlanStatus flow={flow} runningLabel="Moving folders" />
    <KeepOneCopyError flow={flow} field="setId" text="Keep at least one copy of each folder." />
    {!meta ? <p>Looking for identical folders…</p> : !meta.checked ? <div className="empty">Run a duplicate check on the Duplicate files tab first; duplicate folders are found from it.</div>
      : !allSets.length ? <div className="empty">No identical folders in {scan.folderName}.</div> : <>
        <div className="dup-summary">
          <div className="dup-summary-figures">
            <span className="dup-recover"><b>{fmt(meta.recoverableBytes)}</b><small>can be freed</small></span>
            <span className="dup-stat"><b>{meta.setCount.toLocaleString()}</b> {meta.setCount === 1 ? "set" : "sets"}</span>
            <span className={cx("dup-stat dup-picked", chosen.length > 0 && "on")} aria-live="polite"><b>{chosen.length}</b> {chosen.length === 1 ? "folder" : "folders"} selected</span>
          </div>
          <div className="dup-summary-actions"><button className="btn pri" disabled={busy || !chosen.length || wholeSet} onClick={() => { void flow.preview(() => api.folderDuplicatesPreview({ scanId: scan.scanId, folderPaths: chosen.map((folder) => folder.relPath) })); }}>Review {chosen.length} for removal…</button></div>
        </div>
        {wholeSet && <div className="banner warn">Keep at least one copy of each folder.</div>}
        <PlanCard flow={flow} />
        {allSets.map((set) => <div className="dupg" key={set.setId}>
          <div className="hd"><div className="dupg-title"><b title={set.folders[0]?.name}>{set.folders[0]?.name}</b><span className="dupg-meta">{set.folders.length} copies · {fmt(set.sizeBytes)} and {set.fileCount.toLocaleString()} files each</span></div></div>
          {set.folders.map((folder) => <label key={folder.relPath}>
            <input type="checkbox" checked={selected.has(folder.relPath)} disabled={busy}
              onChange={(e) => { flow.setPlan(null); setSelected((previous) => { const next = new Set(previous); if (e.target.checked) next.add(folder.relPath); else next.delete(folder.relPath); return next; }); }} />
            <span className="path flex-1" title={folder.relPath}>{folder.relPath}</span>
            <span className="chip info">{CONTEXT_LABELS[folder.context]}</span>
            {folder.relPath === set.suggestedKeepRelPath && <span className="chip ok">Suggested copy to keep</span>}
          </label>)}
        </div>)}
        {nextCursor && <button className="btn" onClick={() => { void loadMore(); }}>Show more sets</button>}
      </>}
  </>;
}

export function LiveDuplicates() {
  const { state, go } = useApp();
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<Section>("copies");
  const [scope, setScope] = useState<DuplicateScope>("scan");
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    if (!helpOpen) return;
    const close = (event: KeyboardEvent | MouseEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as HTMLElement).closest(".dup-help")) setHelpOpen(false);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("mousedown", close);
    return () => { window.removeEventListener("keydown", close); window.removeEventListener("mousedown", close); };
  }, [helpOpen]);
  useEffect(() => {
    let active = true;
    api.scansLatest().then((summary) => { if (active) setScan(summary); })
      .catch((e: unknown) => console.error("Could not load the latest scan.", e))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (loading) return <p>Loading duplicates…</p>;
  if (!scan) return <div className="empty">Scan a folder before looking for duplicates. <button className="btn" onClick={() => go("scan")}>Scan a folder</button></div>;
  return (
    <>
      <div className="dup-tabs-row">
      <div className="seg dup-tabs" role="tablist" aria-label="Duplicate views">
        {([["copies", "Duplicate files", "duplicates_list"], ["regenerable", "Rebuildable folders", "regenerable_folders_list"], ["folders", "Duplicate folders", "folder_duplicates_list"]] as const)
          .filter(([, , command]) => command === "duplicates_list" || hasCommand(state.backend?.ping, command)).map(([id, label]) =>
          <button key={id} role="tab" aria-selected={section === id} className={section === id ? "on" : ""} onClick={() => { setSection(id); setHelpOpen(false); }}>{label}</button>)}
      </div>
      <span className="dup-help">
        <button type="button" className="dup-help-btn" aria-expanded={helpOpen} aria-controls="dup-help-text" aria-label="About this view" title="About this view" onClick={() => setHelpOpen(!helpOpen)}><Info size={14} aria-hidden="true" /></button>
        {helpOpen && <span id="dup-help-text" className="dup-help-pop" role="note">{SECTION_HINTS[section]}</span>}
      </span>
      </div>
      <ExactCopies scan={scan} scope={scope} onScope={setScope} active={section === "copies"} />
      {section === "regenerable" && <RegenerableFoldersSection scan={scan} />}
      {section === "folders" && <IdenticalFoldersSection scan={scan} />}
    </>
  );
}
