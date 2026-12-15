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
import { DupDetails, DupGroup, DupItem, DupItemList, HiddenGroups, InfoTip, RecoverySummary, StatusMark, ToolbarPopover, ToolbarSelect, type DupTone, type HiddenGroupRow } from "../components/DuplicateParts";
import { FilePreview, FileViewSelector, useFileViewSize } from "../components/FileVisuals";
import { RowMenu } from "../components/RowMenu";
import { createThumbnailLoader, fileDate, fileType } from "../lib/categoryFiles";
import { cx } from "../lib/cx";
import { CheckCircle2, RefreshCw, SlidersHorizontal, X } from "lucide-react";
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

const CONFIDENCE_TONE: Record<string, DupTone> = { ok: "ok", warn: "warn", mute: "info" };

const fullDate = (value?: string) => {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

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

  const hiddenRows: HiddenGroupRow[] = meta ? [
    ...ALL_CONTEXTS.filter((context) => context !== "user" && !contexts.includes(context)).flatMap((context) => {
      const count = meta.contextCounts.find((entry) => entry.context === context)?.groupCount ?? 0;
      return count ? [{ key: context, tone: context, short: `${count.toLocaleString()} ${context}`, text: `${count.toLocaleString()} ${CONTEXT_LABELS[context].toLowerCase().replace(" files", "")} ${count === 1 ? "group" : "groups"} hidden`, action: "Show", reveal: () => showContext(context, true) }] : [];
    }),
    ...notices.filter((notice) => notice.key !== "contexts").map((notice) => ({
      key: notice.key, tone: notice.key, text: notice.text, action: notice.action, reveal: () => reveal(notice.key),
      short: notice.key === "small" ? `${meta.smallGroupCount.toLocaleString()} small` : `${meta.keptGroupCount.toLocaleString()} kept`,
    })),
  ] : [];
  const advancedCount = contexts.filter((context) => context !== "user").length + (allSizes ? 1 : 0) + (includeKept ? 1 : 0);
  const reviewLabel = `${plural(chosen.length, "copy", "copies")}, ${fmt(frees)}`;
  const trashButton = <button key="trash" className={cx("btn sm", defaultAction === "trash" ? "pri" : "dup-secondary")} disabled={busy || !chosen.length || wholeGroup}
    aria-label={`Review ${reviewLabel} for ${trashLabel}`} onClick={() => { void preview("trash"); }}>Review for {trashLabel}…</button>;
  const moveButton = <button key="move" className={cx("btn sm", defaultAction === "moveToReview" ? "pri" : "dup-secondary")} disabled={busy || !chosen.length || wholeGroup}
    aria-label={`Review moving ${reviewLabel} to a folder`} title="Review moving the selected copies to a folder" onClick={() => { void preview("moveToReview"); }}>Move to folder…</button>;
  const toggleSet = (setter: typeof setCollapsed, id: string) => setter((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const keepRule = KEEP_POLICIES.find((policy) => policy.value === keepPolicy)?.label.replace("…", "") ?? "";

  if (!active) return null;
  return (
    <>
      <PlanStatus flow={flow} runningLabel="Removing duplicates" />
      <KeepOneCopyError flow={flow} field="groupId" text="Keep at least one copy in each group. FilePorter won’t remove the last copy of a file." />
      <div className="dup-toolbar" role="toolbar" aria-label="Duplicate options">
        <ToolbarSelect id="dup-scope" label="Look in" value={scope} disabled={busy} onChange={onScope}
          options={[{ value: "scan", label: scan.folderName }, { value: "allFolders", label: "All folders" }]} />
        <ToolbarSelect id="keep-policy" label="Copy to keep" value={keepPolicy} disabled={busy} options={KEEP_POLICIES}
          onChange={(value) => { setKeepPolicy(value); if (value !== "inFolder") setAppliedKeepFolder(""); }} />
        {keepPolicy === "inFolder" && <form className="dup-keepfolder" onSubmit={(e) => { e.preventDefault(); setAppliedKeepFolder(keepFolder.trim()); }}>
          <input type="text" aria-label="Folder to keep copies in" placeholder="Folder name, e.g. Photos" value={keepFolder} onChange={(e) => setKeepFolder(e.target.value)} />
          <button className="btn sm" disabled={busy || !keepFolder.trim()}>Apply</button>
        </form>}
        <ToolbarPopover label="Filters" icon={<SlidersHorizontal size={13} aria-hidden="true" />} badge={advancedCount}>
          <span className="dup-pop-title">Also show</span>
          {(["project", "dependency"] as const).map((context) => <label key={context}><input type="checkbox" checked={contexts.includes(context)} disabled={busy} onChange={(e) => showContext(context, e.target.checked)} /> {CONTEXT_LABELS[context]}</label>)}
          <label><input type="checkbox" checked={allSizes} disabled={busy} onChange={(e) => setAllSizes(e.target.checked)} /> Small files (all sizes)</label>
          <label><input type="checkbox" checked={includeKept} disabled={busy} onChange={(e) => setIncludeKept(e.target.checked)} /> Groups you kept</label>
        </ToolbarPopover>
        <span className="flex-1"></span>
        <FileViewSelector size={viewSize} onChange={setViewSize} />
        <button type="button" className="dup-ctl" disabled={busy} onClick={() => { void find(); }}><RefreshCw size={13} aria-hidden="true" className={cx(finding && "dup-spin")} /> {groups === null ? "Check for duplicates" : "Check again"}</button>
      </div>
      {finding && <div className="dup-note" role="status"><span className="spin" aria-hidden="true"></span><span>Comparing file contents{scope === "allFolders" ? " in all your folders" : ` in ${scan.folderName}`}…{findProgress && <span className="muted"> {findProgress.completed.toLocaleString()}{findProgress.total !== undefined ? ` of ${findProgress.total.toLocaleString()}` : ""} files</span>}</span>
        <button className="btn sm" onClick={() => { api.operationCancel({ operationId: finding }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      {findDetail && !finding && <div className="dup-note ok" role="status"><CheckCircle2 size={14} aria-hidden="true" /><span>{findDetail}</span>
        <button type="button" className="dup-dismiss" aria-label="Dismiss" onClick={() => setFindDetail(null)}><X size={13} aria-hidden="true" /></button></div>}
      <HiddenGroups rows={hiddenRows} busy={busy} />
      {groups === null && !finding && <div className="empty">Duplicates haven’t been checked{scope === "allFolders" ? " across all folders" : " for this scan"}. <button className="btn pri" onClick={() => { void find(); }}>Check for duplicates</button></div>}
      {groups !== null && !groups.length && !finding && <div className="empty">🎉 No duplicates to show{hiddenRows.length ? " with these filters" : ""}.</div>}
      {!!groups?.length && meta && <>
        <RecoverySummary bytes={fmt(meta.recoverableBytes)} label="Potential space recovery" selectedBytes={frees} totalBytes={meta.recoverableBytes}
          stats={<>{plural(meta.groupCount, "group")} · {plural(meta.fileCount, "file")} · <span className={cx("dup-picked", chosen.length > 0 && "on")}>{plural(chosen.length, "copy", "copies")} selected{chosen.length > 0 && <> · {fmt(frees)}</>}</span></>}
          actions={<>
            <button className="dup-act" disabled={busy} onClick={() => pick((group, id) => !group.kept && id !== group.suggestedKeepId)}>Select extra copies</button>
            <button className="dup-act" disabled={busy} onClick={() => pick(() => false)}>Clear selection</button>
            <span className="dup-divider" aria-hidden="true" />
            {defaultAction === "trash" ? [moveButton, trashButton] : [trashButton, moveButton]}
          </>} />
        {flow.busy && !flow.plan && !flow.operationId && <div className="dup-note" role="status"><span className="spin" aria-hidden="true"></span>Preparing the review… No files have been moved.</div>}
        {wholeGroup && <div className="dup-note warn" role="alert">Keep at least one copy in each group. FilePorter won’t remove the last copy of a file.</div>}
        <PlanCard flow={flow} />
        <div className="dup-groups">
        {groups.map((group) => {
          const removing = group.files.filter((file) => selected[file.id]);
          const kept = group.fileCount - removing.length;
          const confidence = CONFIDENCE[group.confidence];
          const open = !collapsed.has(group.groupId);
          const showDetails = details.has(group.groupId);
          const name = group.files[0]?.name ?? "Duplicate group";
          const suggested = group.files.find((file) => file.id === group.suggestedKeepId);
          return (
            <DupGroup key={group.groupId} label={name} title={name} open={open} onToggle={() => toggleSet(setCollapsed, group.groupId)}
              tone={kept === 0 ? "error" : removing.length > 0 ? "selected" : undefined}
              meta={<>{plural(group.fileCount, "copy", "copies")} · {fmt(group.sizeBytes)} each{removing.length > 0 && <> · keeping {kept.toLocaleString()}</>}</>}
              reclaim={<><b>{fmt(group.recoverableBytes)}</b> reclaimable</>}
              status={kept === 0 ? <StatusMark tone="err">Keep one copy</StatusMark>
                : group.kept ? <StatusMark tone="mute" title="You chose to keep every copy in this group">Kept</StatusMark>
                : <StatusMark tone={CONFIDENCE_TONE[confidence.chip] ?? "mute"}>{confidence.label}</StatusMark>}
              menu={<RowMenu label={`More actions for ${name}`} items={[
                { label: showDetails ? "Hide details" : "Show details", onSelect: () => toggleSet(setDetails, group.groupId) },
                group.kept
                  ? { label: "Stop keeping", disabled: busy, onSelect: () => { void keep(group, false); } }
                  : { label: "Keep all copies", disabled: busy, onSelect: () => { void keep(group, true); } },
              ]} />}
              showDetails={showDetails}
              details={<DupDetails rows={[
                ["Why", group.reason],
                ["Match", "Identical content, byte for byte"],
                ["Type", CONTEXT_LABELS[group.context]],
                ["Status", group.kept ? "Kept — every copy stays" : confidence.label],
                ["Suggested keep", <>{suggested?.name ?? "—"} <span className="muted">({keepRule}{keepPolicy === "inFolder" && appliedKeepFolder ? `: ${appliedKeepFolder}` : ""})</span></>],
                ...(group.fileCount > group.files.length ? [["Not listed", `${(group.fileCount - group.files.length).toLocaleString()} more copies, kept`] as [string, string]] : []),
                ["Content hash", group.contentHash, "path"],
              ]} />}>
              <DupItemList size={viewSize}>
                {group.files.map((file) => {
                  const on = !!selected[file.id];
                  const isSuggested = file.id === group.suggestedKeepId;
                  const path = file.path ? file.path : [scan.folderName, ...file.location].join(" › ");
                  const folder = file.location.length ? file.location[file.location.length - 1] : scan.folderName;
                  return <DupItem key={file.id} name={file.name} sub={<>in {folder}</>} selected={on} disabled={busy || group.kept}
                    tone={on ? "remove" : isSuggested ? "keep" : undefined}
                    onSelect={(value) => { setSelected((previous) => ({ ...previous, [file.id]: value })); flow.setPlan(null); setError(null); }}
                    status={on ? <StatusMark tone="err">Remove</StatusMark>
                      : <StatusMark tone={isSuggested ? "ok" : "mute"}>{isSuggested ? "Keep · suggested" : "Keep"}</StatusMark>}
                    preview={<FilePreview load={loadThumbnail} file={{ id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes, path, modifiedAt: file.modifiedAt,
                      placeholder: file.isPlaceholder, symlink: file.isSymlink,
                      thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined }} />}
                    size={fmt(file.sizeBytes)} date={fileDate(file.modifiedAt)}
                    details={<DupDetails rows={[
                      ["Location", path, "path"],
                      ["Modified", fullDate(file.modifiedAt)],
                      ["Kind", fileType(file.name)],
                      ...(file.isPlaceholder ? [["Storage", "Cloud file, not downloaded"] as [string, string]] : []),
                      ...(file.isSymlink ? [["Link", "Symbolic link"] as [string, string]] : []),
                    ]} />} />;
                })}
              </DupItemList>
            </DupGroup>
          );
        })}
        </div>
        {nextCursor && <button className="btn dup-more" disabled={loadingMore} onClick={() => { void loadMore(); }}>{loadingMore ? "Loading…" : "Show more groups"}</button>}
      </>}
    </>
  );
}

function RegenerableFoldersSection({ scan }: { scan: ScanSummary }) {
  const [viewSize] = useFileViewSize();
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
  const chosenBytes = chosen.reduce((total, item) => total + item.sizeBytes, 0);
  return <>
    <PlanStatus flow={flow} runningLabel="Moving folders" />
    {!data ? <p className="muted">Looking for project folders…</p> : !data.items.length ? <div className="empty">No rebuildable project folders (like node_modules or build output) in {scan.folderName}.</div> : <>
      <RecoverySummary bytes={fmt(data.totalBytes)} label="Potential space recovery" selectedBytes={chosenBytes} totalBytes={data.totalBytes}
        stats={<>{plural(data.items.length, "folder")} · {plural(data.fileCount, "file")} · <span className={cx("dup-picked", chosen.length > 0 && "on")}>{chosen.length.toLocaleString()} selected{chosen.length > 0 && <> · {fmt(chosenBytes)}</>}</span></>}
        actions={<button className="btn sm pri" disabled={busy || !chosen.length} onClick={() => { void flow.preview(() => api.regenerableFoldersPreview({ scanId: scan.scanId, folderPaths: chosen.map((item) => item.relPath) })); }}>Review {chosen.length} for removal…</button>} />
      {!!hints.length && <div className="dup-note warn"><span>You’ll need to run {hints.map((hint, index) => <span key={hint}>{index > 0 && ", "}<code>{hint}</code></span>)} in that project before using it again.</span></div>}
      <PlanCard flow={flow} />
      <div className="dup-flat">
        <DupItemList size={viewSize === "large" ? "medium" : viewSize}>
          {data.items.map((item) => {
            const on = selected.has(item.relPath);
            return <DupItem key={item.relPath} name={item.name} selected={on} disabled={busy} tone={on ? "remove" : undefined}
              sub={<>in {item.projectName}</>}
              onSelect={(value) => { flow.setPlan(null); setSelected((previous) => { const next = new Set(previous); if (value) next.add(item.relPath); else next.delete(item.relPath); return next; }); }}
              status={on ? <StatusMark tone="err">Remove</StatusMark> : <StatusMark tone="info" title="Run this command in the project to get the folder back">Rebuild with <code>{item.restoreHint}</code></StatusMark>}
              preview={<FilePreview folder load={async () => null} file={{ id: item.relPath, name: item.name, kind: "other", size: item.sizeBytes, path: item.relPath }} />}
              size={fmt(item.sizeBytes)} date={plural(item.fileCount, "file")}
              details={<DupDetails rows={[
                ["Folder", item.relPath, "path"],
                ["Project", <>{item.projectName} <span className="muted">({item.projectRelPath || "."})</span></>],
                ["Contents", plural(item.fileCount, "file")],
                ["To get it back", <code>{item.restoreHint}</code>],
              ]} />} />;
          })}
        </DupItemList>
      </div>
    </>}
  </>;
}

function IdenticalFoldersSection({ scan }: { scan: ScanSummary }) {
  const [viewSize] = useFileViewSize();
  const [sets, setSets] = useState<FolderDuplicateSet[] | null>(null);
  const [meta, setMeta] = useState<{ setCount: number; recoverableBytes: number; checked: boolean } | null>(null);
  const [nextCursor, setNextCursor] = useState<string>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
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
  const chosenBytes = allSets.reduce((total, set) => total + set.folders.filter((folder) => selected.has(folder.relPath)).length * set.sizeBytes, 0);
  const toggle = (relPath: string, on: boolean) => { flow.setPlan(null); setSelected((previous) => { const next = new Set(previous); if (on) next.add(relPath); else next.delete(relPath); return next; }); };
  return <>
    <PlanStatus flow={flow} runningLabel="Moving folders" />
    <KeepOneCopyError flow={flow} field="setId" text="Keep at least one copy of each folder." />
    {!meta ? <p className="muted">Looking for identical folders…</p> : !meta.checked ? <div className="empty">Run a duplicate check on the Duplicate files tab first; duplicate folders are found from it.</div>
      : !allSets.length ? <div className="empty">No identical folders in {scan.folderName}.</div> : <>
        <RecoverySummary bytes={fmt(meta.recoverableBytes)} label="Potential space recovery" selectedBytes={chosenBytes} totalBytes={meta.recoverableBytes}
          stats={<>{plural(meta.setCount, "set")} · <span className={cx("dup-picked", chosen.length > 0 && "on")}>{plural(chosen.length, "folder")} selected{chosen.length > 0 && <> · {fmt(chosenBytes)}</>}</span></>}
          actions={<button className="btn sm pri" disabled={busy || !chosen.length || wholeSet} onClick={() => { void flow.preview(() => api.folderDuplicatesPreview({ scanId: scan.scanId, folderPaths: chosen.map((folder) => folder.relPath) })); }}>Review {chosen.length} for removal…</button>} />
        {wholeSet && <div className="dup-note warn" role="alert">Keep at least one copy of each folder.</div>}
        <PlanCard flow={flow} />
        <div className="dup-groups">
          {allSets.map((set) => {
            const name = set.folders[0]?.name ?? "Folder";
            const removing = set.folders.filter((folder) => selected.has(folder.relPath)).length;
            const all = removing === set.folders.length;
            return <DupGroup key={set.setId} label={name} title={name} open={!collapsed.has(set.setId)}
              onToggle={() => setCollapsed((previous) => { const next = new Set(previous); if (next.has(set.setId)) next.delete(set.setId); else next.add(set.setId); return next; })}
              tone={all ? "error" : removing > 0 ? "selected" : undefined}
              meta={<>{plural(set.folders.length, "copy", "copies")} · {fmt(set.sizeBytes)} and {plural(set.fileCount, "file")} each</>}
              reclaim={<><b>{fmt(set.recoverableBytes)}</b> reclaimable</>}
              status={all ? <StatusMark tone="err">Keep one copy</StatusMark> : undefined}>
              <DupItemList size={viewSize === "large" ? "medium" : viewSize}>
                {set.folders.map((folder) => {
                  const on = selected.has(folder.relPath);
                  const isSuggested = folder.relPath === set.suggestedKeepRelPath;
                  const parent = folder.relPath.includes("/") ? folder.relPath.slice(0, folder.relPath.lastIndexOf("/")) : scan.folderName;
                  return <DupItem key={folder.relPath} name={folder.name} sub={<>in {parent}</>} selected={on} disabled={busy}
                    tone={on ? "remove" : isSuggested ? "keep" : undefined} onSelect={(value) => toggle(folder.relPath, value)}
                    status={on ? <StatusMark tone="err">Remove</StatusMark> : <StatusMark tone={isSuggested ? "ok" : "mute"}>{isSuggested ? "Keep · suggested" : "Keep"}</StatusMark>}
                    preview={<FilePreview folder load={async () => null} file={{ id: folder.relPath, name: folder.name, kind: "other", size: set.sizeBytes, path: folder.relPath }} />}
                    size={fmt(set.sizeBytes)} date={plural(set.fileCount, "file")}
                    details={<DupDetails rows={[["Folder", folder.relPath, "path"], ["Type", CONTEXT_LABELS[folder.context]]]} />} />;
                })}
              </DupItemList>
            </DupGroup>;
          })}
        </div>
        {nextCursor && <button className="btn dup-more" onClick={() => { void loadMore(); }}>Show more sets</button>}
      </>}
  </>;
}

export function LiveDuplicates() {
  const { state } = useApp();
  // The Clean up scope decides the scan; "All accessible" compares against every authorised folder.
  const scan = state.liveScan.summary;
  const [section, setSection] = useState<Section>("copies");
  const [scope, setScope] = useState<DuplicateScope>(state.scopes.cleanup?.kind === "all" ? "allFolders" : "scan");
  if (!scan) return null;
  return (
    <div className="dup-page">
      <div className="dup-tabs-row">
        <div className="seg dup-tabs" role="tablist" aria-label="Duplicate views">
          {([["copies", "Duplicate files", "duplicates_list"], ["regenerable", "Rebuildable folders", "regenerable_folders_list"], ["folders", "Duplicate folders", "folder_duplicates_list"]] as const)
            .filter(([, , command]) => command === "duplicates_list" || hasCommand(state.backend?.ping, command)).map(([id, label]) =>
            <button key={id} role="tab" aria-selected={section === id} className={section === id ? "on" : ""} onClick={() => setSection(id)}>{label}</button>)}
        </div>
        <InfoTip key={section} label="About this view">{SECTION_HINTS[section]}</InfoTip>
      </div>
      <ExactCopies scan={scan} scope={scope} onScope={setScope} active={section === "copies"} />
      {section === "regenerable" && <RegenerableFoldersSection scan={scan} />}
      {section === "folders" && <IdenticalFoldersSection scan={scan} />}
    </div>
  );
}
