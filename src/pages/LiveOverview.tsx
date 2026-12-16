import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Copy, FileStack, FolderInput, HardDrive, RefreshCw, Send, Sparkles, type LucideIcon } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import type { SuggestionTotal } from "@bindings/SuggestionTotal";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { hasCommand } from "../backend/features";
import { withContextSort, type ScanFilter } from "../lib/navigation";
import type { PageKey } from "../types";
import { useScope } from "../state/scope";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { ComputerAccessSection, disksFrom, useComputerAccess } from "../components/ComputerAccess";
import { Count } from "../components/CountUp";
import { useKnownScans } from "../backend/knownScans";
import { ActivityTimeline, ImpactSection, useActivityHistory } from "../components/Impact";
import { DiskStorage, useIndexedBreakdown } from "../components/StorageBreakdown";

/** Data loaded on its own, so one failing call never hides the rest. */
type Slot<T> = { data?: T; error?: AppError; loading?: boolean };



async function load<T>(p: Promise<T>): Promise<Slot<T>> {
  try { return { data: await p }; } catch (e) { return { error: toAppError(e) }; }
}

function Opportunity({ icon: Icon, tone, value, title, detail, action, onAction, loading }: {
  icon: LucideIcon; tone: string; value: ReactNode; title: string; detail: ReactNode; action: string; onAction: () => void; loading?: boolean;
}) {
  return <button type="button" className={`ovz-opp tone-${tone}`} onClick={onAction} aria-label={`${title}: ${action}`}>
    <span className="ovz-opp-icon"><Icon size={15} strokeWidth={2} aria-hidden="true" /></span>
    <span className="ovz-opp-text">
      <span className="ovz-opp-value">{loading ? <span className="ov-skeleton" /> : value}</span>
      <span className="ovz-opp-title">{title}</span>
      <span className="ovz-opp-detail">{detail}</span>
    </span>
    <span className="ovz-opp-action">{action}<ArrowRight size={13} strokeWidth={2} aria-hidden="true" /></span>
  </button>;
}

// The intro reveal plays on the first visit of a session only.
let introPlayed = false;

export function LiveOverview() {
  const [intro] = useState(() => !introPlayed);
  useEffect(() => { introPlayed = true; }, []);
  const { state, go, update } = useApp();
  const ping = state.backend?.ping;
  const [summary, setSummary] = useState<Slot<OverviewSummary>>({ loading: true });
  const access = useComputerAccess();
  const scope = useScope("cleanup");
  // Re-read file types whenever the overview reloads (after scans and file operations).
  const indexedBreakdown = useIndexedBreakdown(access.folders, summary.data);
  const history = useActivityHistory(summary.data);
  const folderCount = access.folders?.length;
  // Granting or removing access changes which disks the backend reports, so reload the summary.
  const knownFolders = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (folderCount === undefined) return;
    if (knownFolders.current !== undefined && knownFolders.current !== folderCount) {
      api.overviewSummary().then((next) => { generation.current++; setSummary({ data: next }); }).catch(() => {});
    }
    knownFolders.current = folderCount;
  }, [folderCount]);
  const [suggestions, setSuggestions] = useState<Slot<SuggestionTotal[]>>({ loading: true });
  const [organisable, setOrganisable] = useState<Slot<number>>({ loading: true });
  const generation = useRef(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const gen = ++generation.current;
      const overview = await load(api.overviewSummary());
      if (!active || gen !== generation.current) return;
      setSummary(overview);
    };
    void refresh();
    const off = onBackendEvent((event) => {
      if (event.name === "scan://completed" || event.name === "op://completed" || event.name === "pair://result" ||
          event.name === "device://found" || event.name === "device://updated" || event.name === "device://lost" ||
          event.name === "transfer://state") void refresh();
    });
    return () => { active = false; off(); };
  }, [ping]);



  // Opportunities cover the entire computer: every indexed location (nested ones once, through their parent).
  // The backend reports them per index, so they're summed here; duplicates are found within each location.
  const known = useKnownScans();
  const opsScans = indexedBreakdown.locations.map((folder) => known[folder.id]).filter(Boolean);
  if (!opsScans.length && summary.data?.latestScan) opsScans.push(summary.data.latestScan);
  const opsKey = opsScans.map((item) => item.scanId).join(",");
  /** Folder holding the most large files / duplicates / files to organise, so each Review opens where those items are. */
  const [topFolder, setTopFolder] = useState<{ large?: string; duplicates?: string; organise?: string }>({});
  const [dupTotals, setDupTotals] = useState<Slot<{ checked: boolean; unchecked: number; groupCount: number; fileCount: number; recoverableBytes: number }>>({ loading: true });
  useEffect(() => {
    if (!opsKey) { setSuggestions({}); setOrganisable({}); setDupTotals({}); return; }
    let active = true;
    const ids = opsKey.split(",");
    const folders = opsScans.map((item) => item.folderId);
    setSuggestions({ loading: true }); setOrganisable({ loading: true }); setDupTotals({ loading: true });
    void Promise.all([
      hasCommand(ping, "suggestions_list")
        ? load(Promise.all(ids.map((scanId) => api.suggestionsList({ scanId, limit: 1 }).then((p) => p.totals))).then((lists) => {
          if (active) setTopFolder((top) => ({ ...top, large: folderOf(folders, lists.map((list) => list.find((t) => t.kind === "large")?.count ?? 0)) }));
          const byKind = new Map<string, SuggestionTotal>();
          for (const total of lists.flat()) {
            const sum = byKind.get(total.kind);
            byKind.set(total.kind, sum ? { ...sum, count: sum.count + total.count, bytes: sum.bytes + total.bytes } : { ...total });
          }
          return [...byKind.values()];
        }))
        : Promise.resolve({} as Slot<SuggestionTotal[]>),
      load(Promise.all(ids.map((scanId) => api.categorizePreview({ scanId }).then((plan) => plan.actionCount))).then((counts) => {
        if (active) setTopFolder((top) => ({ ...top, organise: folderOf(folders, counts) }));
        return counts.reduce((a, b) => a + b, 0);
      })),
      load(Promise.all(ids.map((scanId) => api.duplicatesList({ scanId, limit: 1 }))).then((pages) => {
        if (active) setTopFolder((top) => ({ ...top, duplicates: folderOf(folders, pages.map((page) => page.checked ? page.recoverableBytes : 0)) }));
        return {
        checked: pages.some((page) => page.checked),
        unchecked: pages.filter((page) => !page.checked).length,
        groupCount: pages.reduce((sum, page) => sum + (page.checked ? page.groupCount : 0), 0),
        fileCount: pages.reduce((sum, page) => sum + (page.checked ? page.fileCount : 0), 0),
        recoverableBytes: pages.reduce((sum, page) => sum + (page.checked ? page.recoverableBytes : 0), 0),
      };
      })),
    ]).then(([totals, preview, dups]) => {
      if (!active) return;
      setSuggestions(totals); setOrganisable(preview); setDupTotals(dups);
    });
    return () => { active = false; };
  }, [opsKey, ping, summary.data]);

  const reloadSummary = async () => {
    const next = await api.overviewSummary();
    generation.current++;
    setSummary({ data: next });
  };

  const openSavings = () => {
    update((s) => { s.suggestionsRequest = { id: Date.now(), view: "savings" }; });
    goScope("scan");
  };

  const o = summary.data;
  const scan = o?.latestScan;
  /** Opportunities cover the entire computer, so their actions open Clean up on "Entire computer" (changeable there). */
  const goScope = (page: PageKey, filter?: ScanFilter | null, folderId?: string) => {
    if (folderId) scope.set({ kind: "all", folderId });
    else if (opsScans.length && access.folders) scope.chooseAll(access.folders);
    go(page, filter);
  };

  if (summary.loading) return <div className="ov"><div className="ov-panel ov-loading"><span className="spin"></span> Loading your overview…</div></div>;

  const large = suggestions.data?.find((t) => t.kind === "large");
  const dup = dupTotals.data?.checked ? dupTotals.data : undefined;
  const savings = (dup?.recoverableBytes ?? 0) + (large?.bytes ?? 0);

  const disks = disksFrom(access.folders ?? [], o?.folders ?? []);
  const mainDisk = disks.find((disk) => disk.system) ?? null;
  const hour = new Date().getHours();
  const greeting = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className={intro ? "ovz intro" : "ovz"}>
      <header className="ovz-hello">
        <span className="ovz-hello-meta">
          <span className={`ov-dot ${ping ? "ok live" : "warn"}`} aria-hidden="true" />{ping ? "Connected" : state.backendError ?? "Connecting…"}
          <span className="ov-sep">·</span>{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          {scan?.stale && <button className="ovx-link ovz-hello-action" disabled={!!access.run} onClick={() => {
            const folder = access.folders?.find((item) => item.id === scan.folderId);
            if (folder) void access.index([folder]); else goScope("scan");
          }}><RefreshCw size={12} className={access.run ? "spin-icon" : undefined} aria-hidden="true" /> {access.run ? `Rescanning ${access.run.current}…` : "Files changed · Rescan"}</button>}
        </span>
        <h1>{greeting}</h1>
        <p>Here’s what FilePorter has done for you, and what’s worth tidying next.</p>
      </header>
      {summary.error && <div className="banner err" role="alert">Couldn’t load the overview. {summary.error.message}</div>}

      <ImpactSection lifetime={o?.lifetime} />

      <div className="ovz-computer"><ComputerAccessSection access={access} /></div>

      <DiskStorage disk={mainDisk} others={disks.filter((disk) => disk !== mainDisk)} breakdown={indexedBreakdown} onRefresh={async () => {
          // One refresh for both columns: fresh disk space, then re-index the indexed locations for current file types.
          await reloadSummary();
          if (indexedBreakdown.locations.length) await access.index(indexedBreakdown.locations);
        }}
        onIndex={(folders) => { void access.index(folders); }} indexing={!!access.run}
        onCategories={(kind) => goScope("scan", withContextSort({ kind }))}
        emptyText={access.folders?.length ? "Disk space for your startup disk appears once a location on it is authorised." : "Disk space appears once you authorise a location on this computer."} />

      <section className="ovz-opps-wrap" aria-labelledby="ov-insights-title">
        <div className="ovz-section-head">
          <h2 id="ov-insights-title">Opportunities</h2>
          {opsScans.length > 0 && <span>Across your entire computer · {opsScans.length} indexed {opsScans.length === 1 ? "location" : "locations"}</span>}
          {indexedBreakdown.pending.length > 0 && <span className="ovz-opps-hint">{indexedBreakdown.pending.map((folder) => folder.displayName).join(", ")} not indexed yet ·
            <button type="button" className="ovx-link" disabled={!!access.run} onClick={() => { void access.index(indexedBreakdown.pending); }}>{access.run ? `Indexing ${access.run.current}…` : "Index to include"}</button></span>}
        </div>
        {opsScans.length ? <div className="ovz-opps">
          <Opportunity icon={Copy} tone="warn" title="Duplicate files" loading={dupTotals.loading} value={dup ? <Count value={dup.fileCount} /> : "—"}
            detail={dup ? `${dup.groupCount ? `${fmt(dup.recoverableBytes)} reclaimable` : "None found"}${dupTotals.data?.unchecked ? ` · ${dupTotals.data.unchecked} not checked` : ""}` : "Not checked yet"}
            action={dup ? "Review" : "Check now"} onAction={() => goScope("scan", withContextSort({ focus: "duplicates" }), topFolder.duplicates)} />
          <Opportunity icon={FileStack} tone="err" title="Large files" loading={suggestions.loading}
            value={large ? <Count value={large.count} /> : "—"}
            detail={large ? `${fmt(large.bytes)} in total` : suggestions.error ? "Couldn’t load" : "After a scan"}
            action="Review" onAction={() => goScope("scan", withContextSort({ focus: "large" }), topFolder.large)} />
          <Opportunity icon={Sparkles} tone="ok" title="Potential savings" loading={suggestions.loading}
            value={<Count value={savings} format={fmt} />}
            detail="Duplicates + large files" action="See suggestions" onAction={openSavings} />
          <Opportunity icon={FolderInput} tone="info" title="Files to organise" loading={organisable.loading}
            value={organisable.data !== undefined ? <Count value={organisable.data} /> : "—"}
            detail={organisable.error ? "Couldn’t prepare" : organisable.data ? "Ready to sort" : "All in place"}
            action="Review" onAction={() => goScope("scan", withContextSort({ focus: "organise" }), topFolder.organise)} />
        </div> : <div className="ovx-empty">
          <HardDrive size={18} strokeWidth={1.6} aria-hidden="true" />
          <span>Scan a folder to find duplicates, large files and files to organise.</span>
          <button className="btn sm pri" onClick={() => go("scan")}>Choose what to scan</button>
        </div>}
      </section>

      <ActivityTimeline rows={history} fallback={o?.recentHistory ?? []} onHistory={() => go("history")} />

      {o && <p className="ovz-footnote">{o.devices.paired ? `${o.devices.paired} paired ${o.devices.paired === 1 ? "computer" : "computers"} · ${o.devices.online} online` : "No paired computers yet"}
        <button type="button" className="ovx-link" onClick={() => go("devices")}>Nearby devices</button>
        <button type="button" className="ovx-link" onClick={() => go("send")}><Send size={12} aria-hidden="true" /> Send files</button></p>}
    </div>
  );
}

/** Folder of the scan with the largest value, or undefined when all are zero. */
function folderOf(folderIds: string[], values: number[]) {
  let best = -1;
  values.forEach((value, index) => { if (value > 0 && (best < 0 || value > values[best])) best = index; });
  return best < 0 ? undefined : folderIds[best];
}
