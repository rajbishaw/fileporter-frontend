import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ArrowRightLeft, Copy, FileStack, FolderInput, HardDrive, RefreshCw, Search, Send, Sparkles, Trash2, Undo2, Wand2, type LucideIcon } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import type { FileKind } from "@bindings/FileKind";
import type { OperationKind } from "@bindings/OperationKind";
import type { OverviewSummary } from "@bindings/OverviewSummary";
import type { SuggestionTotal } from "@bindings/SuggestionTotal";
import type { TransferSummary } from "@bindings/TransferSummary";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { onBackendEvent } from "../backend/events";
import { hasCommand } from "../backend/features";
import { scanFolder } from "../backend/scans";
import { withContextSort } from "../lib/navigation";
import { CATEGORY_LABELS } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { transferStateLabel } from "../lib/transfers";
import { useApp } from "../state/AppContext";

/** Data loaded on its own, so one failing call never hides the rest. */
type Slot<T> = { data?: T; error?: AppError; loading?: boolean };

const KIND_COLORS: Record<FileKind, string> = {
  document: "var(--info)",
  image: "var(--ok)",
  video: "var(--warn)",
  audio: "color-mix(in srgb, var(--acc) 70%, var(--info))",
  archive: "var(--err)",
  code: "color-mix(in srgb, var(--ok) 50%, var(--info))",
  other: "var(--ink3)",
};

const ACTIVITY_ICONS: Record<OperationKind, LucideIcon> = {
  scan: Search, categorize: FolderInput, duplicates: Copy, rule: Wand2, undo: Undo2, cleanup: Trash2,
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts up to `value` over a short duration; jumps straight there with reduced motion. */
function useCountUp(value: number | undefined, duration = 650, delay = 0, instant = false) {
  const [shown, setShown] = useState(instant && value !== undefined ? value : 0);
  const from = useRef(instant && value !== undefined ? value : 0);
  useEffect(() => {
    if (value === undefined) return;
    if (reducedMotion() || (instant && from.current === value)) { setShown(value); from.current = value; return; }
    const start = performance.now() + delay;
    const origin = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(origin + (value - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, delay, instant]);
  return shown;
}

function Count({ value, format = (n) => Math.round(n).toLocaleString(), duration, delay, instant }: { value?: number; format?: (n: number) => string; duration?: number; delay?: number; instant?: boolean }) {
  const shown = useCountUp(value, duration, delay, instant);
  return <>{value === undefined ? "—" : format(shown)}</>;
}

function ago(iso?: string) {
  if (!iso) return "";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : new Date(iso).toLocaleDateString();
}

async function load<T>(p: Promise<T>): Promise<Slot<T>> {
  try { return { data: await p }; } catch (e) { return { error: toAppError(e) }; }
}

function Insight({ icon: Icon, tone, value, title, detail, action, onAction, loading }: {
  icon: LucideIcon; tone: string; value: ReactNode; title: string; detail: ReactNode; action: string; onAction: () => void; loading?: boolean;
}) {
  return <article className={`ov-insight tone-${tone}`} aria-label={title}>
    <span className="ov-insight-icon"><Icon size={15} strokeWidth={1.9} aria-hidden="true" /></span>
    <div className="ov-insight-body">
      <span className="ov-insight-value">{loading ? <span className="ov-skeleton" /> : value}</span>
      <h3 className="ov-insight-title">{title}</h3>
      <p className="ov-insight-detail">{detail}</p>
    </div>
    <button type="button" className="ov-insight-action" onClick={onAction}>{action}<ArrowRight size={13} strokeWidth={2} aria-hidden="true" /></button>
  </article>;
}

// Scans whose storage reveal has played, so returning to Overview doesn't replay it.
const revealedScans = new Set<string>();
const REVEAL_DELAY = 250;
const REVEAL_DURATION = 1700;
/** Inverse of the reveal's ease-out (1 - (1 - t)^3): when the sweep reaches a given fraction of the bar. */
const sweepTime = (fraction: number) => 1 - Math.cbrt(1 - Math.min(1, Math.max(0, fraction)));

function StorageOverview({ overview, onCategories, onRefresh }: { overview: OverviewSummary; onCategories: (kind: FileKind) => void; onRefresh: () => Promise<void> }) {
  const scan = overview.latestScan!;
  const panel = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<"idle" | "reveal" | "done">(() => revealedScans.has(scan.scanId) || reducedMotion() ? "done" : "idle");
  const [replay, setReplay] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [hover, setHover] = useState<FileKind | null>(null);
  const inFlight = useRef(false);
  const revealStarted = useRef(0);
  useEffect(() => {
    if (reducedMotion()) { setPhase("done"); return; }
    if (revealedScans.has(scan.scanId) && replay === 0) { setPhase("done"); return; }
    // A rescan's own scan://completed refresh may already have started this reveal.
    if (Date.now() - revealStarted.current < 700) return;
    setPhase("idle");
    let timer = 0;
    const start = () => {
      revealStarted.current = Date.now();
      revealedScans.add(scan.scanId);
      setPhase("reveal");
      timer = window.setTimeout(() => setPhase("done"), REVEAL_DELAY + REVEAL_DURATION + 100);
    };
    const element = panel.current;
    if (!element || !("IntersectionObserver" in window)) { start(); return () => window.clearTimeout(timer); }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); start(); } }, { threshold: 0.3 });
    observer.observe(element);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [scan.scanId, replay]);
  useEffect(() => {
    if (!refreshedAt) return;
    const timer = window.setTimeout(() => setRefreshedAt(null), 3000);
    return () => window.clearTimeout(timer);
  }, [refreshedAt]);

  const refresh = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    setRefreshError(null);
    try {
      await onRefresh();
      setReplay((value) => value + 1);
      setRefreshedAt(Date.now());
    } catch (e) {
      // Keep the values already on screen; only report the failure.
      setRefreshError(toAppError(e).code === "E_INTERNAL" ? "Couldn’t refresh storage. The figures shown are from the last scan." : toAppError(e).message);
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  };

  const categories = [...overview.categories].filter((c) => c.totalBytes > 0).sort((a, b) => b.totalBytes - a.totalBytes);
  const categoryBytes = categories.reduce((sum, c) => sum + c.totalBytes, 0);
  // Widths are shares of whichever is larger, so the segments never add up to more than 100%.
  const base = Math.max(scan.totalBytes, categoryBytes, 1);
  let cumulative = 0;
  const segments = categories.map((c) => {
    const start = cumulative / base;
    cumulative += c.totalBytes;
    const width = (c.totalBytes / base) * 100;
    return { ...c, width, center: start * 100 + width / 2, share: c.totalBytes / base, delay: REVEAL_DELAY + sweepTime(start) * REVEAL_DURATION };
  });
  const hovered = segments.find((c) => c.kind === hover);
  const disk = overview.folders.find((folder) => folder.folderId === scan.folderId && folder.available && folder.totalBytes);
  const diskTotal = disk?.totalBytes;
  const diskFree = disk?.freeBytes !== undefined && diskTotal ? Math.min(diskTotal, Math.max(0, disk.freeBytes)) : undefined;
  const diskUsed = diskTotal !== undefined && diskFree !== undefined ? diskTotal - diskFree : undefined;
  const usedPercent = diskUsed !== undefined && diskTotal ? (diskUsed / diskTotal) * 100 : undefined;
  const instant = phase === "done";
  const counting = phase === "reveal";
  const countProps = { instant, delay: counting ? REVEAL_DELAY : 0, duration: counting ? REVEAL_DURATION : 650 };
  const value = (n: number) => (phase === "idle" ? 0 : n);
  const pct = (n: number) => (n > 0 && n < 0.01 ? "<1%" : `${Math.round(n * 100)}%`);

  return <section ref={panel} className={`ov-panel ov-storage storage-${phase}`} aria-labelledby="ov-storage-title" aria-busy={refreshing}>
    <div className="ov-storage-head">
      <div>
        <div className="ov-storage-title-row">
          <h2 id="ov-storage-title" className="ov-eyebrow">Storage · {scan.folderName}</h2>
          <button type="button" className={`ov-refresh${refreshing ? " spinning" : ""}`} onClick={() => { void refresh(); }} disabled={refreshing}
            aria-label={refreshing ? "Refreshing storage information" : "Refresh storage information"} title="Refresh storage information">
            <RefreshCw size={13} aria-hidden="true" />
          </button>
          <span className="ov-refresh-status" role="status">{refreshing ? "Rescanning…" : refreshedAt ? "Updated" : ""}</span>
        </div>
        <div className="ov-storage-total"><Count value={value(scan.totalBytes)} format={fmt} {...countProps} /><span>in this folder</span></div>
      </div>
      <dl className="ov-figures">
        <div><dt>Files</dt><dd><Count value={value(scan.filesScanned)} {...countProps} /></dd></div>
        <div><dt>Folders</dt><dd><Count value={value(scan.foldersScanned)} {...countProps} /></dd></div>
        {diskFree !== undefined && <div><dt>Free on disk</dt><dd>{fmt(diskFree)}</dd></div>}
      </dl>
    </div>
    {refreshError && <div className="op-banner err ov-refresh-error" role="alert"><div className="op-banner-body"><span>{refreshError}</span></div>
      <button className="btn sm" disabled={refreshing} onClick={() => { void refresh(); }}>Try again</button>
      <button className="op-dismiss" aria-label="Dismiss" onClick={() => setRefreshError(null)}>×</button></div>}
    <div className="ov-bar-track" onMouseLeave={() => setHover(null)}>
      <div className={`ov-bar${hover ? " has-hover" : ""}`} role="group" aria-label="Space by file type"
        style={{ animationDuration: `${REVEAL_DURATION}ms`, animationDelay: `${REVEAL_DELAY}ms` }}>
        {segments.map((c) => <button key={c.kind} type="button" className={`ov-seg${hover === c.kind ? " on" : ""}`}
          style={{ width: `${c.width}%`, background: KIND_COLORS[c.kind] }}
          aria-label={`${CATEGORY_LABELS[c.kind]}: ${fmt(c.totalBytes)}, ${pct(c.share)} of this folder, ${c.fileCount.toLocaleString()} files`}
          onMouseEnter={() => setHover(c.kind)} onFocus={() => setHover(c.kind)} onBlur={() => setHover(null)}
          onClick={() => setHover(hover === c.kind ? null : c.kind)} />)}
      </div>
      {hovered && phase !== "idle" && <div key={hovered.kind} className="ov-seg-tip" role="tooltip" style={{ left: `${Math.min(88, Math.max(12, hovered.center))}%` }}>
        <span className="ov-swatch" style={{ background: KIND_COLORS[hovered.kind] }} /><b>{CATEGORY_LABELS[hovered.kind]}</b>
        <span>{fmt(hovered.totalBytes)} · {pct(hovered.share)}</span>
        <span className="muted">{hovered.fileCount.toLocaleString()} {hovered.fileCount === 1 ? "file" : "files"}</span>
      </div>}
    </div>
    <ul className="ov-legend">
      {segments.map((c) => <li key={c.kind} style={counting ? { animationDelay: `${Math.round(c.delay)}ms` } : undefined}>
        <button type="button" title={`Show ${CATEGORY_LABELS[c.kind].toLowerCase()} in Scan & Organize`} onClick={() => onCategories(c.kind)} onMouseEnter={() => setHover(c.kind)} onMouseLeave={() => setHover(null)}>
          <span className="ov-swatch" style={{ background: KIND_COLORS[c.kind] }} />
          {CATEGORY_LABELS[c.kind]} <b>{fmt(c.totalBytes)}</b> <span className="muted">{c.fileCount.toLocaleString()}</span>
        </button>
      </li>)}
    </ul>
    {diskTotal !== undefined && diskUsed !== undefined && diskFree !== undefined && usedPercent !== undefined ? <div className="ov-disk">
      <span className="ov-disk-label">Disk</span>
      <div className="ov-disk-bar" role="img" aria-label={`Disk: ${fmt(diskUsed)} used, ${fmt(diskFree)} available of ${fmt(diskTotal)}`}>
        <i className="used" style={{ width: phase === "idle" ? "0%" : `${diskFree > 0 ? Math.min(usedPercent, 99) : 100}%` }} />
        {diskFree > 0 && <i className="free" />}
      </div>
      <span className="ov-disk-legend">
        <span><span className="ov-swatch used" />Used <b>{fmt(diskUsed)}</b> ({Math.round(usedPercent)}%)</span>
        <span><span className="ov-swatch free" />Available <b>{fmt(diskFree)}</b> ({Math.max(0, 100 - Math.round(usedPercent))}%)</span>
        <span className="muted">of {fmt(diskTotal)}</span>
      </span>
    </div> : <div className="ov-disk"><span className="ov-disk-label">Disk</span><span className="muted small">Disk space isn’t available for this folder.</span></div>}
  </section>;
}

export function LiveOverview() {
  const { state, go, update } = useApp();
  const ping = state.backend?.ping;
  const [summary, setSummary] = useState<Slot<OverviewSummary>>({ loading: true });
  const [transfers, setTransfers] = useState<Slot<TransferSummary[]>>({ loading: true });
  const [suggestions, setSuggestions] = useState<Slot<SuggestionTotal[]>>({ loading: true });
  const [organisable, setOrganisable] = useState<Slot<number>>({ loading: true });
  const generation = useRef(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const gen = ++generation.current;
      const [overview, recentTransfers] = await Promise.all([
        load(api.overviewSummary()),
        load(api.transfersList({ limit: 5 }).then((p) => p.items)),
      ]);
      if (!active || gen !== generation.current) return;
      setSummary(overview);
      setTransfers(recentTransfers);
      const scanId = overview.data?.latestScan?.scanId;
      if (!scanId) { setSuggestions({}); setOrganisable({}); return; }
      // Secondary insights load after the summary so the page appears quickly.
      const [totals, preview] = await Promise.all([
        hasCommand(ping, "suggestions_list") ? load(api.suggestionsList({ scanId, limit: 1 }).then((p) => p.totals)) : Promise.resolve({} as Slot<SuggestionTotal[]>),
        load(api.categorizePreview({ scanId }).then((plan) => plan.actionCount)),
      ]);
      if (!active || gen !== generation.current) return;
      setSuggestions(totals);
      setOrganisable(preview);
    };
    void refresh();
    const off = onBackendEvent((event) => {
      if (event.name === "scan://completed" || event.name === "op://completed" || event.name === "pair://result" ||
          event.name === "device://found" || event.name === "device://updated" || event.name === "device://lost" ||
          event.name === "transfer://state") void refresh();
    });
    return () => { active = false; off(); };
  }, [ping]);

  /** Rescans the folder for current category sizes, then reloads the summary (which includes fresh disk space). */
  const refreshStorage = async () => {
    const folderId = summary.data?.latestScan?.folderId;
    if (!folderId) throw { code: "E_NOT_FOUND", message: "There’s no scanned folder to refresh.", retryable: false };
    await scanFolder(folderId);
    const next = await api.overviewSummary();
    generation.current++;
    setSummary({ data: next });
  };

  const openSavings = () => {
    update((s) => { s.suggestionsRequest = { id: Date.now(), view: "savings" }; });
    go("categories");
  };

  const o = summary.data;
  const scan = o?.latestScan;

  if (summary.loading) return <div className="ov"><div className="ov-panel ov-loading"><span className="spin"></span> Loading your overview…</div></div>;

  const large = suggestions.data?.find((t) => t.kind === "large");
  const dup = o?.duplicates;
  const savings = (dup?.recoverableBytes ?? 0) + (large?.bytes ?? 0);
  const activity = [
    ...(o?.recentHistory ?? []).map((entry) => ({
      id: entry.operationId, at: entry.finishedAt ?? entry.startedAt, icon: ACTIVITY_ICONS[entry.kind], title: entry.title,
      detail: entry.detail, tone: entry.status === "failed" ? "err" : entry.status === "partial" || entry.status === "partiallyUndone" ? "warn" : "ok",
    })),
    ...(transfers.data ?? []).map((entry) => ({
      id: entry.transferId, at: entry.finishedAt ?? entry.startedAt, icon: entry.direction === "sent" ? Send : ArrowRightLeft,
      title: `${entry.direction === "sent" ? "Sent" : "Received"} ${entry.title}`,
      detail: `${entry.direction === "sent" ? "to" : "from"} ${entry.deviceName} · ${fmt(entry.totalBytes)} · ${transferStateLabel(entry.state, entry.reason)}`,
      tone: entry.state === "failed" ? "err" : entry.state === "completed" ? "ok" : "warn",
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 6);
  const lifetime = o?.lifetime;

  return (
    <div className="ov">
      <div className="ov-status" role="status">
        <span className={`ov-dot ${ping ? "ok" : "warn"}`} aria-hidden="true" />
        <span>{ping ? "Connected" : state.backendError ?? "Connecting…"}</span>
        <span className="ov-sep">·</span>
        <span>{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</span>
        {scan && <><span className="ov-sep">·</span><span>Last scan {ago(scan.finishedAt)}</span></>}
        {scan?.stale && <button className="btn sm ov-status-action" onClick={() => go("scan")}><RefreshCw size={12} aria-hidden="true" /> Files changed · Rescan</button>}
      </div>
      {summary.error && <div className="banner err" role="alert">Couldn’t load the overview. {summary.error.message}</div>}

      {!scan ? (
        <section className="ov-panel ov-empty">
          <HardDrive size={28} strokeWidth={1.5} aria-hidden="true" />
          <div><b>Scan a folder to see your overview</b><p>FilePorter reads file details only. Nothing changes during a scan.</p></div>
          <button className="btn pri" onClick={() => go("scan")}>Scan a folder</button>
        </section>
      ) : (
        <StorageOverview overview={o!} onCategories={(kind) => go("scan", withContextSort({ kind }))} onRefresh={refreshStorage} />
      )}

      {scan && <section aria-labelledby="ov-insights-title">
        <div className="ov-section-head"><h2 id="ov-insights-title" className="ov-section-title">Opportunities</h2><span>Ways to free up space and tidy this folder</span></div>
        <div className="ov-insights">
          <Insight icon={Copy} tone="warn" title="Duplicate files" value={dup ? <Count value={dup.fileCount} /> : "Not checked"}
            detail={dup ? (dup.groupCount ? `${dup.groupCount.toLocaleString()} groups · ${fmt(dup.recoverableBytes)} reclaimable` : "No duplicates found") : "Run a check to find identical copies."}
            action={dup ? "Review duplicates" : "Check for duplicates"} onAction={() => dup?.fileCount ? go("scan", withContextSort({ focus: "duplicates" })) : go("duplicates")} />
          <Insight icon={FileStack} tone="err" title="Large files" loading={suggestions.loading}
            value={large ? <Count value={large.count} /> : "—"}
            detail={large ? `${fmt(large.bytes)} in files over the large-file size` : suggestions.error ? "Couldn’t load large files." : "Available after a scan."}
            action="Review large files" onAction={() => go("scan", withContextSort({ focus: "large" }))} />
          <Insight icon={Sparkles} tone="ok" title="Potential savings" loading={suggestions.loading}
            value={<Count value={savings} format={fmt} />}
            detail="Duplicates plus large files you could remove or archive." action="See suggestions" onAction={openSavings} />
          <Insight icon={FolderInput} tone="info" title="Files to organise" loading={organisable.loading}
            value={organisable.data !== undefined ? <Count value={organisable.data} /> : "—"}
            detail={organisable.error ? "Couldn’t prepare a preview." : organisable.data ? "Could be sorted into category folders." : "Everything is already in place."}
            action="Organise files" onAction={() => go("scan", withContextSort({ focus: "organise" }))} />
        </div>
      </section>}

      <div className="ov-columns">
        <section className="ov-panel" aria-labelledby="ov-activity-title">
          <div className="ov-panel-head"><h2 id="ov-activity-title" className="ov-section-title">Recent activity</h2><button className="btn sm ghost" onClick={() => go("history")}>View all</button></div>
          {activity.length ? <ul className="ov-activity">
            {activity.map((item, index) => {
              const Icon = item.icon;
              return <li key={`${item.id}:${index}`} style={{ animationDelay: `${index * 40}ms` }}>
                <span className={`ov-activity-icon tone-${item.tone}`}><Icon size={14} strokeWidth={2} aria-hidden="true" /></span>
                <span className="ov-activity-body"><b>{item.title}</b><span>{item.detail}</span></span>
                <time dateTime={item.at}>{ago(item.at)}</time>
              </li>;
            })}
          </ul> : <p className="ov-empty-text">No activity yet. Organising, removing duplicates and transfers appear here.</p>}
        </section>

        <section className="ov-panel" aria-labelledby="ov-actions-title">
          <h2 id="ov-actions-title" className="ov-section-title">Quick actions</h2>
          <div className="ov-actions">
            {([
              [FolderInput, "Organise files", "Sort by type or date", "categories"],
              [Copy, "Find duplicates", "Free up space safely", "duplicates"],
              [FileStack, "Review large files", "Biggest files first", "scan", withContextSort({ focus: "large" })],
              [Send, "Share files", "Send to a nearby computer", "send"],
            ] as const).map(([Icon, label, hint, page, filter]) => (
              <button key={label} type="button" className="ov-action" onClick={() => go(page, filter)}>
                <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                <span><b>{label}</b><small>{hint}</small></span>
              </button>
            ))}
          </div>
          {lifetime && (lifetime.bytesFreed > 0 || lifetime.filesOrganised > 0 || lifetime.duplicatesRemoved > 0) && <p className="ov-lifetime">
            So far FilePorter freed <b><Count value={lifetime.bytesFreed} format={fmt} /></b>, removed <b><Count value={lifetime.duplicatesRemoved} /></b> duplicates and organised <b><Count value={lifetime.filesOrganised} /></b> files.
          </p>}
          {o && <p className="ov-devices">{o.devices.paired ? `${o.devices.paired} paired ${o.devices.paired === 1 ? "computer" : "computers"} · ${o.devices.online} online` : "No paired computers yet"} <button className="btn sm ghost" onClick={() => go("devices")}>Nearby devices</button></p>}
        </section>
      </div>
    </div>
  );
}
