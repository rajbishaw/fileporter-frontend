import { useEffect, useMemo, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { CategorySummary } from "@bindings/CategorySummary";
import type { CleanupAction } from "@bindings/CleanupAction";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { FileItem } from "@bindings/FileItem";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { OrganizeLayout } from "@bindings/OrganizeLayout";
import type { Plan } from "@bindings/Plan";
import type { ScanSummary } from "@bindings/ScanSummary";
import type { SuggestionsPage } from "@bindings/SuggestionsPage";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { onBackendEvent, track } from "../backend/events";
import { loadPlanActions } from "../backend/plans";
import { AssistantSuggestions } from "../components/AssistantSuggestions";
import { CategoryBrowser } from "../components/CategoryBrowser";
import { FileListView } from "../components/FileListView";
import { SuggestionsLauncher, SuggestionsPopup, SuggestionsSummary } from "../components/Suggestions";
import { CATEGORY_LABELS } from "../lib/categoryFiles";
import { errorDetail } from "../lib/duplicates";
import { backendSuggestion, dismissalKey, plannedSuggestion, type AssistantSuggestion } from "../lib/suggestions";
import { useApp } from "../state/AppContext";
import { PlanCard, PlanStatus, planComplete, usePlanFlow } from "./LivePlan";

const DISMISSED_KEY = "fileporter.dismissedSuggestions";

export function LiveCategories() {
  const { state, go, update, toast } = useApp();
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [folders, setFolders] = useState<GrantedFolder[]>([]);
  const [destination, setDestination] = useState("");
  const [previewKind, setPreviewKind] = useState<FileKind | "">("");
  const [policy, setPolicy] = useState<ConflictPolicy>("keepBoth");
  const [layout, setLayout] = useState<OrganizeLayout>("type");
  const [excludeText, setExcludeText] = useState("");
  const [excludePaths, setExcludePaths] = useState<string[]>([]);
  const [includeProjects, setIncludeProjects] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectionScan = useRef<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionKind, setSuggestionKind] = useState<FileKind | "">("");
  const [suggestionsView, setSuggestionsView] = useState<"savings" | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [now, setNow] = useState(Date.now());
  const kind = state.liveCategory;
  const [files, setFiles] = useState<FileItem[]>([]);
  const [filesLoading, setFilesLoading] = useState(!!state.liveCategory);
  const [filesError, setFilesError] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string>();
  const [filesRevision, setFilesRevision] = useState(0);
  const [scannedFiles, setScannedFiles] = useState<FileItem[]>([]);
  const [scannedFilesLoading, setScannedFilesLoading] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [progress, setProgress] = useState<OpProgress | null>(null);
  const [result, setResult] = useState<OpCompleted | null>(null);
  const notifiedError = useRef<AppError | null>(null);
  const [assist, setAssist] = useState<SuggestionsPage | null>(null);
  // Each time the popup opens, start on the category the user is looking at.
  useEffect(() => {
    if (suggestionsOpen) setSuggestionKind(suggestionsView ? "" : previewKind || state.liveCategory || "");
  }, [suggestionsOpen]);
  // Overview's Potential savings opens the panel straight on Storage savings.
  const suggestionsRequest = state.suggestionsRequest;
  useEffect(() => {
    if (!suggestionsRequest) return;
    update((s) => { if (s.suggestionsRequest?.id === suggestionsRequest.id) s.suggestionsRequest = null; });
    setConfirming(false);
    setSuggestionsView(suggestionsRequest.view);
    setSuggestionKind("");
    setSuggestionsOpen(true);
  }, [suggestionsRequest, update]);
  const changeSuggestionKind = (next: FileKind | "") => {
    setSuggestionKind(next);
    // The organise preview is limited to the toolbar's category; widen it so moves for the new choice exist.
    if (previewKind && previewKind !== next) { setPreviewKind(""); setPlan(null); }
  };
  const [assistLoading, setAssistLoading] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [cleanupAction, setCleanupAction] = useState<CleanupAction>("trash");
  const [cleanupFolder, setCleanupFolder] = useState("");
  const [archiveName, setArchiveName] = useState("");
  const cleanupFlow = usePlanFlow(() => {
    setSelected((previous) => new Set([...previous].filter((id) => id.startsWith("organize:"))));
    setFilesRevision((value) => value + 1);
  });

  useEffect(() => {
    if (error && error !== notifiedError.current && state.page !== "categories" && !suggestionsOpen) {
      notifiedError.current = error;
      toast(`Suggestions: ${error.message} (${error.code})`);
    }
  }, [error, state.page, suggestionsOpen, toast]);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
      if (!Array.isArray(saved) || !saved.every((value) => typeof value === "string")) throw new Error("Invalid saved suggestions.");
      setDismissed(new Set(saved));
    } catch (e) {
      setError(toAppError(e));
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.scansLatest(), api.settingsGet(), api.foldersList()]).then(async ([summary, settings, granted]) => {
      const counts = summary ? await api.categoriesSummary({ scanId: summary.scanId }) : [];
      if (!active) return;
      setScan(summary);
      setPolicy(settings.defaultConflictPolicy);
      setCategories(counts);
      setFolders(granted);
    }).catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => onBackendEvent((event) => {
    if (event.name !== "scan://completed" && event.name !== "op://completed") return;
    setPlan(null);
    setConfirming(false);
    api.scansLatest().then((summary) => {
      setScan(summary);
      if (summary) api.categoriesSummary({ scanId: summary.scanId }).then(setCategories).catch((e: unknown) => setError(toAppError(e)));
      else setCategories([]);
      setFilesRevision((value) => value + 1);
    }).catch((e: unknown) => setError(toAppError(e)));
  }), []);

  useEffect(() => {
    if (!scan) { setScannedFiles([]); return; }
    let active = true;
    setScannedFilesLoading(true);
    const loadFiles = async () => {
      const items: FileItem[] = [];
      let next: string | undefined;
      do {
        const page = await api.filesList({ scanId: scan.scanId, limit: 500, ...(next ? { cursor: next } : {}) });
        if (!active) return;
        items.push(...page.items);
        next = page.nextCursor;
      } while (next);
      if (active) setScannedFiles(items);
    };
    loadFiles().catch((e: unknown) => { if (active) { setScannedFiles([]); setError(toAppError(e)); } })
      .finally(() => { if (active) setScannedFilesLoading(false); });
    return () => { active = false; };
  }, [scan, filesRevision]);

  useEffect(() => {
    if (!scan || !hasCommand(state.backend?.ping, "suggestions_list")) { setAssist(null); return; }
    let active = true;
    setAssistLoading(true);
    api.suggestionsList({ scanId: scan.scanId, limit: 50 })
      .then((page) => { if (active) setAssist(page); })
      .catch((e: unknown) => { if (active) { setAssist(null); setError(toAppError(e)); } })
      .finally(() => { if (active) setAssistLoading(false); });
    return () => { active = false; };
  }, [scan, filesRevision, state.backend?.ping]);

  const loadMoreSuggestions = async () => {
    if (!scan || !assist?.nextCursor || assistLoading) return;
    setAssistLoading(true);
    try {
      const page = await api.suggestionsList({ scanId: scan.scanId, limit: 50, cursor: assist.nextCursor });
      setAssist((previous) => previous && { ...page, items: [...previous.items, ...page.items] });
    } catch (e) {
      setError(toAppError(e));
    } finally {
      setAssistLoading(false);
    }
  };

  const checkDuplicates = async () => {
    if (!scan || checkingDuplicates) return;
    setCheckingDuplicates(true);
    try {
      const { operationId } = await api.duplicatesFind({ scanId: scan.scanId });
      let stop = () => {};
      stop = track(operationId, (event) => {
        if (event.name !== "op://completed") return;
        setCheckingDuplicates(false);
        queueMicrotask(() => stop());
      });
    } catch (e) {
      setCheckingDuplicates(false);
      setError(toAppError(e));
    }
  };

  useEffect(() => {
    if (!scan || !kind) return;
    let active = true;
    setFilesLoading(true);
    setFilesError(false);
    setFiles([]);
    setNextCursor(undefined);
    api.filesList({ scanId: scan.scanId, kind, limit: 50, ...(cursor ? { cursor } : {}) })
      .then((response) => { if (active) { setFiles(response.items); setNextCursor(response.nextCursor); } })
      .catch((e: unknown) => { if (active) { setFiles([]); setFilesError(true); setError(toAppError(e)); } })
      .finally(() => { if (active) setFilesLoading(false); });
    return () => { active = false; };
  }, [scan, kind, cursor, filesRevision]);

  useEffect(() => {
    if (!plan) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [plan]);

  useEffect(() => {
    if (!scan || operationId) return;
    let active = true;
    setPreviewLoading(true);
    setPlan(null);
    setConfirmed(false);
    api.categorizePreview({
        scanId: scan.scanId,
        conflictPolicy: policy,
        ...(destination ? { destFolderId: destination } : {}),
        ...(previewKind ? { kinds: [previewKind] } : {}),
        ...(layout === "date" ? { layout } : {}),
        ...(excludePaths.length ? { excludePaths } : {}),
        ...(includeProjects ? { includeProjects } : {}),
      }).then(loadPlanActions).then((next) => {
        if (!active) return;
        setPlan(next);
        if (selectionScan.current !== scan.scanId) {
          selectionScan.current = scan.scanId;
          setSelected(new Set(next.actions.filter((action) => action.conflict?.policy !== "skip").map((action) => `organize:${action.fileId}`)));
        }
      }).catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setPreviewLoading(false); });
    return () => { active = false; };
  }, [scan, policy, destination, previewKind, layout, excludePaths, includeProjects, filesRevision, previewRevision, operationId]);

  const preview = () => {
    setError(null);
    setConfirming(false);
    setSuggestionsOpen(true);
    setPreviewRevision((value) => value + 1);
  };

  const expires = plan ? Date.parse(plan.expiresAt) : NaN;
  const expired = !Number.isFinite(expires) || now >= expires;
  const completePreview = !!plan && planComplete(plan);
  const filesById = useMemo(() => new Map(scannedFiles.map((file) => [file.id, file])), [scannedFiles]);
  const matchedPreview = !!plan && plan.actions.every((action) => filesById.has(action.fileId));
  const chosen = plan?.actions.filter((action) => {
    const file = filesById.get(action.fileId);
    return file && selected.has(`organize:${action.fileId}`) && action.conflict?.policy !== "skip" &&
      !dismissed.has(dismissalKey("organize", file));
  }) ?? [];
  const needsReplace = chosen.some((action) => action.conflict?.policy === "replace");
  const trashLabel = state.backend?.capabilities.trashLabel ?? "the system trash";
  const suggestions = useMemo(() => {
    const moves: AssistantSuggestion[] = (plan?.actions ?? []).flatMap((action) => {
      const file = filesById.get(action.fileId);
      if (!file) return [];
      return [{ ...plannedSuggestion(action, trashLabel), id: `organize:${file.id}`, fileId: file.id,
        category: "organize", sizeBytes: file.sizeBytes, dismissalKey: dismissalKey("organize", file) }];
    });
    return [...moves.filter((item) => !dismissed.has(item.dismissalKey)), ...(assist?.items ?? []).map(backendSuggestion)];
  }, [plan, filesById, trashLabel, dismissed, assist]);
  const moveSuggestions = suggestions.filter((item) => item.category === "organize");
  const backendTotal = (assist?.totals ?? []).reduce((total, item) => total + item.count, 0);
  const pendingCount = moveSuggestions.filter((item) => !item.disabled).length + backendTotal;
  const counts = {
    organize: moveSuggestions.length,
    ...Object.fromEntries((assist?.totals ?? []).map((item) => [item.kind, item.count])),
    all: moveSuggestions.length + backendTotal,
  };
  const movedBytes = moveSuggestions.reduce((total, item) => total + item.sizeBytes, 0);
  const cleanupChosen = suggestions.filter((item) => item.category !== "organize" && selected.has(item.id));
  const cleanupFileIds = [...new Set(cleanupChosen.map((item) => item.fileId))];
  const reviewSelected = cleanupChosen.length > 0;
  const previewCleanup = () => {
    if (!scan || !cleanupFileIds.length) return;
    void cleanupFlow.preview(() => api.cleanupPreview({
      scanId: scan.scanId, fileIds: cleanupFileIds, action: cleanupAction,
      ...(cleanupAction === "moveToFolder" && cleanupFolder ? { destFolderId: cleanupFolder } : {}),
      ...(cleanupAction === "archive" ? { archiveName: archiveName.trim() } : {}),
    }));
  };
  const dismiss = async (item: AssistantSuggestion) => {
    if (item.suggestionId) {
      try {
        await api.suggestionsDismiss({ suggestionIds: [item.suggestionId] });
        setSelected((previous) => { const next = new Set(previous); next.delete(item.id); return next; });
        setAssist((previous) => previous && { ...previous, items: previous.items.filter((entry) => entry.suggestionId !== item.suggestionId) });
        if (scan) {
          const fresh = await api.suggestionsList({ scanId: scan.scanId, limit: 1 });
          setAssist((previous) => previous && { ...previous, totals: fresh.totals, duplicatesChecked: fresh.duplicatesChecked });
        }
      } catch (e) { setError(toAppError(e)); }
      return;
    }
    try {
      const next = new Set(dismissed).add(item.dismissalKey);
      localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]));
      setDismissed(next);
      setSelected((previous) => { const nextSelected = new Set(previous); nextSelected.delete(item.id); return nextSelected; });
      setConfirming(false);
    } catch (e) { setError(toAppError(e)); }
  };
  const apply = async () => {
    if (!scan || !plan || busy || operationId || !completePreview || !matchedPreview || Date.now() >= expires || !Number.isFinite(expires) ||
        !confirming || scannedFilesLoading || reviewSelected || !chosen.length || (needsReplace && !confirmed)) return;
    setBusy(true);
    setError(null);
    try {
      const started = await api.operationApplySelected({ planId: plan.planId, actionIds: chosen.map((action) => action.actionId), confirmReplace: needsReplace && confirmed });
      setPlan(null);
      setConfirming(false);
      setOperationId(started.operationId);
      let stop = () => {};
      stop = track(started.operationId, (event) => {
        if (event.name === "op://progress") setProgress(event.payload);
        if (event.name === "op://completed") {
          setResult(event.payload);
          setOperationId(null);
          setProgress(null);
          queueMicrotask(() => stop());
        }
      });
    } catch (e) {
      const next = toAppError(e);
      if (next.code === "E_PLAN_STALE" || next.code === "E_NOT_FOUND") setPlan(null);
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const displayPath = (path: string) => {
    if (state.pathMode === "full") return path;
    const parts = path.split(/[\\/]/).filter(Boolean).slice(-2);
    return state.pathMode === "friendly" ? parts.join(" › ") : `…/${parts.join("/")}`;
  };

  if (loading) return <p>Loading categories…</p>;
  if (!scan) return error
    ? <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not load categories." : error.message} ({error.code})</div>
    : <div className="empty">Scan a folder before organizing files. <button className="btn" onClick={() => go("scan")}>Scan a folder</button></div>;
  const allCategories: CategorySummary[] = (Object.keys(CATEGORY_LABELS) as FileKind[]).map((categoryKind) =>
    categories.find((category) => category.kind === categoryKind) ?? { kind: categoryKind, fileCount: 0, totalBytes: 0 },
  );
  return (
    <>
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? `Could not complete the request: ${error.message}` : error.message} ({error.code}) {(error.code === "E_PLAN_STALE" || error.code === "E_NOT_FOUND") && <button className="btn sm" onClick={preview}>Preview again</button>}</div>}
      {result && <div className={`banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">{result.status}: {result.detail} {result.error && <span>{result.error.message} ({result.error.code})</span>} <button className="btn sm" onClick={() => go("history")}>View history</button>{result.status === "failed" && result.error?.retryable && <button className="btn sm" onClick={() => { void preview(); }}>Preview again</button>}</div>}
      {operationId && <div className="card mb-3"><span className="spin"></span> Organizing… {progress && `${progress.phase}: ${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""}`} <button className="btn sm" onClick={() => { api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel</button></div>}
      <div className="category-toolbar">
        <p className="category-scan">Last scan: <b>{scan.folderName}</b></p>
        <div className="category-controls">
          <label className="category-field" htmlFor="organize-destination"><span>Destination</span>
            <select id="organize-destination" value={destination} disabled={busy || !!operationId} onChange={(e) => {
              if (e.target.value !== "__add_folder__") { setDestination(e.target.value); setPlan(null); return; }
              api.foldersGrant({ title: "Choose where to organise files" }).then(({ folder }) => {
                if (!folder) return;
                setFolders((items) => [...items.filter((item) => item.id !== folder.id), folder]);
                setDestination(folder.id === scan.folderId ? "" : folder.id);
                setPlan(null);
              }).catch((err: unknown) => setError(toAppError(err)));
            }}>
              <option value="">Scanned folder ({scan.folderName})</option>
              {folders.filter((folder) => folder.available && folder.id !== scan.folderId).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
              <option value="__add_folder__">Choose another folder…</option>
            </select>
          </label>
          <label className="category-field" htmlFor="organize-kind"><span>File category</span>
            <select id="organize-kind" value={previewKind} disabled={busy || !!operationId} onChange={(e) => { setPreviewKind(e.target.value as FileKind | ""); setPlan(null); }}>
              <option value="">All categories</option>
              {categories.map((category) => <option key={category.kind} value={category.kind}>{CATEGORY_LABELS[category.kind]}</option>)}
            </select>
          </label>
          <label className="category-field" htmlFor="organize-conflict"><span>Conflict handling</span>
            <select id="organize-conflict" value={policy} disabled={busy || !!operationId} onChange={(e) => { setPolicy(e.target.value as ConflictPolicy); setPlan(null); }}>
              <option value="keepBoth">Keep both</option><option value="skip">Skip</option><option value="replace">Replace</option>
            </select>
          </label>
          <label className="category-field" htmlFor="organize-layout"><span>Sort into</span>
            <select id="organize-layout" value={layout} disabled={busy || !!operationId} onChange={(e) => { setLayout(e.target.value as OrganizeLayout); setPlan(null); }}>
              <option value="type">Folders by type</option><option value="date">Folders by date (YYYY/MM Month)</option>
            </select>
          </label>
          <form className="category-field" onSubmit={(e) => { e.preventDefault(); setExcludePaths(excludeText.split(",").map((value) => value.trim()).filter(Boolean)); setPlan(null); }}>
            <label htmlFor="organize-exclude"><span>Leave out folders</span></label>
            <input id="organize-exclude" type="text" placeholder="Work/Clients, Taxes" aria-describedby="organize-exclude-hint" value={excludeText} disabled={busy || !!operationId} onChange={(e) => setExcludeText(e.target.value)}
              onBlur={() => { const next = excludeText.split(",").map((value) => value.trim()).filter(Boolean); if (next.join(",") !== excludePaths.join(",")) { setExcludePaths(next); setPlan(null); } }} />
            <span id="organize-exclude-hint" className="field-hint">Files in these folders won’t be moved. Separate folders with commas.</span>
          </form>
          <button className="btn pri category-action" disabled={busy || !!operationId} onClick={() => { if (plan) setSuggestionsOpen(true); else preview(); }}>Preview organization…</button>
        </div>
      </div>
      <CategoryBrowser
        categories={allCategories}
        kind={kind}
        onKindChange={(next) => { update((s) => { s.liveCategory = next; }); setFiles([]); setFilesLoading(!!next); setFilesError(false); setCursor(undefined); }}
        files={files.map((file) => ({
          id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes,
          path: displayPath(file.path), createdAt: file.createdAt, modifiedAt: file.modifiedAt,
          placeholder: file.isPlaceholder, symlink: file.isSymlink,
          thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined,
        }))}
        loading={filesLoading}
        filesError={filesError}
        onRetry={() => { setError(null); setFilesRevision((value) => value + 1); }}
        desktop
        managerLabel={state.backend?.capabilities.fileManagerLabel ?? "file manager"}
        revision={`${scan.scanId}:${filesRevision}`}
        pagination={<div className="row mt-3"><button className="btn sm" disabled={!cursor || filesLoading} onClick={() => setCursor(undefined)}>First page</button><button className="btn sm" disabled={!nextCursor || filesLoading} onClick={() => setCursor(nextCursor)}>Next page</button></div>}
      />
      <SuggestionsLauncher count={pendingCount} visible={!!operationId || !!result || !!error} onOpen={() => { setSuggestionsView(null); setSuggestionsOpen(true); }} />
      {suggestionsOpen && <SuggestionsPopup onClose={() => { setConfirming(false); setSuggestionsOpen(false); setSuggestionsView(null); }} dismissDisabled={busy}>
      <div className="suggestions-popup-body">
        {result && <div className={`banner ${result.status === "completed" ? "ok" : result.status === "failed" ? "err" : "warn"}`} role="status">
          {result.status}: {result.detail} {result.error && `${result.error.message} (${result.error.code})`}
          <button className="btn sm" onClick={() => { setSuggestionsOpen(false); go("history"); }}>View history and undo</button>
        </div>}
        {operationId && <div className="banner" role="status">Organizing… {progress && `${progress.phase}: ${progress.completed}${progress.total !== undefined ? ` of ${progress.total}` : ""}`}
          <button className="btn sm" onClick={() => { api.operationCancel({ operationId }).catch((e: unknown) => setError(toAppError(e))); }}>Cancel operation</button></div>}
        {!previewLoading && !plan && !operationId && <p role="status">Organization suggestions are unavailable. <button className="btn sm" onClick={preview}>Try again</button></p>}
        <SuggestionsSummary count={counts.all}
          bytes={movedBytes + (assist?.totals ?? []).reduce((total, item) => total + item.bytes, 0)} />
        {plan && (!!plan.skippedProjects || includeProjects) && <div className="banner info">
          {includeProjects ? "Code projects are included in this preview." : `${plan.skippedProjects} code ${plan.skippedProjects === 1 ? "project was" : "projects were"} left out so their files stay together.`}
          <button className="btn sm" disabled={busy || !!operationId} onClick={() => { setIncludeProjects(!includeProjects); setPlan(null); }}>{includeProjects ? "Leave projects out" : "Include them"}</button>
        </div>}
        {!!plan?.skippedOnlineOnly && <div className="banner info">{plan.skippedOnlineOnly} online-only {plan.skippedOnlineOnly === 1 ? "file was" : "files were"} left out so they aren’t downloaded.</div>}
        {plan && !completePreview && <div className="banner err">The backend returned an incomplete preview. Applying is disabled.</div>}
        {plan && !scannedFilesLoading && !matchedPreview && <div className="banner err">Some previewed files are missing from the scan results. Refresh the scan before applying.</div>}
        {plan && expired && <div className="banner warn">This preview has expired. <button className="btn sm" onClick={preview}>Preview again</button></div>}
        <div hidden={confirming}><AssistantSuggestions suggestions={suggestions} selected={selected} disabled={busy || !!operationId}
          revision={`${scan.scanId}:${filesRevision}`} files={new Map(scannedFiles.map((file) => [file.id, {
            id: file.id, name: file.name, kind: file.fileKind, size: file.sizeBytes, path: file.path,
            placeholder: file.isPlaceholder, symlink: file.isSymlink,
            thumbnailId: ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined,
          }]))}
          managerLabel={state.backend?.capabilities.fileManagerLabel ?? "file manager"}
          onReveal={(id) => { api.filesReveal({ id }).catch((e: unknown) => setError(toAppError(e))); }}
          onDismiss={(item) => { void dismiss(item); }}
          counts={counts}
          initialTab={suggestionsView ?? undefined}
          fileKind={suggestionKind}
          loading={previewLoading || scannedFilesLoading || assistLoading}
          onFileKindChange={changeSuggestionKind}
          emptyDuplicates={assist && !assist.duplicatesChecked
            ? <p>Duplicates haven’t been checked for this scan. <button className="btn sm" disabled={checkingDuplicates} onClick={() => { void checkDuplicates(); }}>{checkingDuplicates ? "Checking…" : "Check for duplicates"}</button></p>
            : undefined}
          footer={assist?.nextCursor && <button type="button" className="btn sm suggestions-show-more" disabled={assistLoading} onClick={() => { void loadMoreSuggestions(); }}>Load more suggestions</button>}
          onSelect={(ids, checked) => {
            setConfirmed(false);
            setConfirming(false);
            setSelected((previous) => {
              const next = new Set(previous);
              ids.forEach((id) => { if (checked) next.add(id); else next.delete(id); });
              return next;
            });
          }} /></div>
        {reviewSelected && !confirming && hasCommand(state.backend?.ping, "cleanup_preview") && <div className="card">
          <b>Clean up {cleanupFileIds.length} selected {cleanupFileIds.length === 1 ? "file" : "files"}</b>
          {chosen.length > 0 && <p className="small muted">Organise moves are applied separately. Finish this clean-up, or untick these files, to apply the moves.</p>}
          <div className="row mt-2">
            <select aria-label="Clean-up action" value={cleanupAction} disabled={cleanupFlow.busy || !!cleanupFlow.operationId} onChange={(e) => { setCleanupAction(e.target.value as CleanupAction); cleanupFlow.setPlan(null); }}>
              <option value="trash">Move to {trashLabel}</option>
              <option value="moveToFolder">Move to a review folder</option>
              <option value="archive">Zip into an archive</option>
            </select>
            {cleanupAction === "moveToFolder" && <select aria-label="Review folder" value={cleanupFolder} onChange={(e) => { setCleanupFolder(e.target.value); cleanupFlow.setPlan(null); }}>
              <option value="">“FilePorter Review” in the scanned folder</option>
              {folders.filter((folder) => folder.available).map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
            </select>}
            {cleanupAction === "archive" && <input type="text" aria-label="Archive name" placeholder="Old reports" value={archiveName} onChange={(e) => { setArchiveName(e.target.value); cleanupFlow.setPlan(null); }} />}
            <button className="btn pri" disabled={cleanupFlow.busy || !!cleanupFlow.operationId || (cleanupAction === "archive" && !archiveName.trim())} onClick={previewCleanup}>Preview clean-up…</button>
          </div>
          {cleanupFlow.error?.code === "E_INVALID_INPUT" && errorDetail(cleanupFlow.error, "groupId") && <div className="banner warn mt-2">Keep at least one copy of each duplicate. Deselect one of the copies.</div>}
          {cleanupFlow.error?.code === "E_INVALID_INPUT" && errorDetail(cleanupFlow.error, "field") === "archiveName" && <div className="banner warn mt-2">Choose a different archive name.</div>}
        </div>}
        <PlanStatus flow={cleanupFlow} runningLabel={cleanupAction === "archive" ? "Archiving" : "Cleaning up"} />
        <PlanCard flow={cleanupFlow} />
        {confirming && <div className="card">
          <b>Confirm these file changes</b>
          <p className="small muted">Only the files listed below will be moved.</p>
          <div className="suggestions-confirm-list">
            <FileListView selector={false} revision={`${scan.scanId}:${filesRevision}`} items={chosen.map((action) => {
              const file = filesById.get(action.fileId);
              return {
                file: { id: action.actionId, name: action.name, kind: file?.fileKind ?? "other", size: action.sizeBytes,
                  path: `${action.from} → ${action.to ?? ""}`, placeholder: file?.isPlaceholder, symlink: file?.isSymlink,
                  thumbnailId: file && ["image", "video", "document"].includes(file.fileKind) && !file.isPlaceholder && !file.isSymlink ? file.id : undefined },
                description: action.conflict?.policy === "replace" ? <span className="suggestion-warning">The existing file at {action.to} will be moved to {trashLabel}.</span> : undefined,
              };
            })} />
          </div>
          {needsReplace && <label className="row mt-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I understand existing files will move to {trashLabel} and cannot be restored by FilePorter undo.</label>}
        </div>}
        {error && <div className="banner err" role="alert">{error.message} ({error.code})</div>}
      </div>
      <div className="suggestions-popup-footer">
        <button className="btn" disabled={busy} onClick={() => { if (confirming) setConfirming(false); else setSuggestionsOpen(false); }}>{confirming ? "Back" : "Cancel"}</button>
        <button className="btn pri" disabled={busy || !!operationId || scannedFilesLoading || expired || !completePreview || !matchedPreview || !chosen.length || reviewSelected || (confirming && needsReplace && !confirmed)}
          onClick={() => { if (confirming) void apply(); else { setConfirmed(false); setConfirming(true); } }}>{confirming ? "Confirm and Apply" : `Apply ${chosen.length} ${chosen.length === 1 ? "suggestion" : "suggestions"}`}</button>
      </div>
      </SuggestionsPopup>}
    </>
  );
}
