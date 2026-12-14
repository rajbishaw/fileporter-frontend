import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRightLeft, Copy, FileStack, FolderInput, HardDrive, RefreshCw, Search, Send, Sparkles, Trash2, Undo2, Wand2, type LucideIcon } from "lucide-react";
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
  return <button type="button" className={`ov-insight tone-${tone}`} onClick={onAction}>
    <span className="ov-insight-icon"><Icon size={16} strokeWidth={1.9} aria-hidden="true" /></span>
    <span className="ov-insight-body">
      <span className="ov-insight-value">{loading ? <span className="ov-skeleton" /> : value}</span>
      <span className="ov-insight-title">{title}</span>
      <span className="ov-insight-detail">{detail}</span>
    </span>
    <span className="ov-insight-action">{action} →</span>
  </button>;
}

// Scans whose storage reveal has played, so returning to Overview doesn't replay it.
const revealedScans = new Set<string>();
const REVEAL_DELAY = 250;
const REVEAL_DURATION = 1700;
/** Inverse of the reveal's ease-out (1 - (1 - t)^3): when the sweep reaches a given fraction of the bar. */
const sweepTime = (fraction: number) => 1 - Math.cbrt(1 - Math.min(1, Math.max(0, fraction)));

function StorageOverview({ overview, onCategories }: { overview: OverviewSummary; onCategories: () => void }) {
  const scan = overview.latestScan!;
  const panel = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<"idle" | "reveal" | "done">(() => revealedScans.has(scan.scanId) || reducedMotion() ? "done" : "idle");
  useEffect(() => {
    if (revealedScans.has(scan.scanId) || reducedMotion()) { setPhase("done"); return; }
    setPhase("idle");
    let timer = 0;
    const start = () => {
      revealedScans.add(scan.scanId);
      setPhase("reveal");
      timer = window.setTimeout(() => setPhase("done"), REVEAL_DELAY + REVEAL_DURATION + 100);
    };
    const element = panel.current;
    if (!element || !("IntersectionObserver" in window)) { start(); return () => window.clearTimeout(timer); }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); start(); } }, { threshold: 0.3 });
    observer.observe(element);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [scan.scanId]);

  const categories = [...overview.categories].filter((c) => c.totalBytes > 0).sort((a, b) => b.totalBytes - a.totalBytes);
  const categoryBytes = categories.reduce((sum, c) => sum + c.totalBytes, 0);
  // Widths are shares of whichever is larger, so the segments never add up to more than 100%.
  const base = Math.max(scan.totalBytes, categoryBytes, 1);
  let cumulative = 0;
  const segments = categories.map((c) => {
    const start = cumulative / base;
    cumulative += c.totalBytes;
    return { ...c, width: (c.totalBytes / base) * 100, delay: REVEAL_DELAY + sweepTime(start) * REVEAL_DURATION };
  });
  const disk = overview.folders.find((folder) => folder.folderId === scan.folderId && folder.available && folder.totalBytes);
  const diskUsed = disk?.totalBytes !== undefined && disk.freeBytes !== undefined ? disk.totalBytes - disk.freeBytes : undefined;
  const instant = phase === "done";
  const counting = phase === "reveal";
  const countProps = { instant, delay: counting ? REVEAL_DELAY : 0, duration: counting ? REVEAL_DURATION : 650 };
  const value = (n: number) => (phase === "idle" ? 0 : n);

  return <section ref={panel} className={`ov-panel ov-storage storage-${phase}`} aria-labelledby="ov-storage-title">
    <div className="ov-storage-head">
      <div>
        <h2 id="ov-storage-title" className="ov-eyebrow">Storage · {scan.folderName}</h2>
        <div className="ov-storage-total"><Count value={value(scan.totalBytes)} format={fmt} {...countProps} /><span>in this folder</span></div>
      </div>
      <dl className="ov-figures">
        <div><dt>Files</dt><dd><Count value={value(scan.filesScanned)} {...countProps} /></dd></div>
        <div><dt>Folders</dt><dd><Count value={value(scan.foldersScanned)} {...countProps} /></dd></div>
        {disk && <div><dt>Free on disk</dt><dd>{fmt(disk.freeBytes ?? 0)}</dd></div>}
      </dl>
    </div>
    <div className="ov-bar-track">
      <div className="ov-bar" role="img" aria-label={`Space by file type: ${categories.map((c) => `${CATEGORY_LABELS[c.kind]} ${fmt(c.totalBytes)}`).join(", ")}`}
        style={{ animationDuration: `${REVEAL_DURATION}ms`, animationDelay: `${REVEAL_DELAY}ms` }}>
        {segments.map((c) => <i key={c.kind} title={`${CATEGORY_LABELS[c.kind]} · ${fmt(c.totalBytes)}`} style={{ width: `${c.width}%`, background: KIND_COLORS[c.kind] }} />)}
      </div>
    </div>
    <ul className="ov-legend">
      {segments.map((c) => <li key={c.kind} style={counting ? { animationDelay: `${Math.round(c.delay)}ms` } : undefined}>
        <button type="button" onClick={onCategories}>
          <span className="ov-swatch" style={{ background: KIND_COLORS[c.kind] }} />
          {CATEGORY_LABELS[c.kind]} <b>{fmt(c.totalBytes)}</b> <span className="muted">{c.fileCount.toLocaleString()}</span>
        </button>
      </li>)}
    </ul>
    {disk && diskUsed !== undefined && <div className="ov-disk">
      <span>Disk</span>
      <div className="ov-disk-bar"><i style={{ width: phase === "idle" ? "0%" : `${Math.min(100, Math.max(0, (diskUsed / disk.totalBytes!) * 100))}%` }} /></div>
      <span className="muted">{fmt(diskUsed)} used of {fmt(disk.totalBytes!)}</span>
    </div>}
  </section>;
}

export function LiveOverview() {
  const { state, go } = useApp();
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
        <StorageOverview overview={o!} onCategories={() => go("categories")} />
      )}

      {scan && <section aria-labelledby="ov-insights-title">
        <h2 id="ov-insights-title" className="ov-section-title">Opportunities</h2>
        <div className="ov-insights">
          <Insight icon={Copy} tone="warn" title="Duplicate files" value={dup ? <Count value={dup.fileCount} /> : "Not checked"}
            detail={dup ? (dup.groupCount ? `${dup.groupCount.toLocaleString()} groups · ${fmt(dup.recoverableBytes)} reclaimable` : "No duplicates found") : "Run a check to find identical copies."}
            action={dup ? "Review" : "Check now"} onAction={() => go("duplicates")} />
          <Insight icon={FileStack} tone="err" title="Large files" loading={suggestions.loading}
            value={large ? <Count value={large.count} /> : "—"}
            detail={large ? `${fmt(large.bytes)} in files over the large-file size` : suggestions.error ? "Couldn’t load large files." : "Available after a scan."}
            action="Review" onAction={() => go("scan")} />
          <Insight icon={Sparkles} tone="ok" title="Potential savings" loading={suggestions.loading}
            value={<Count value={savings} format={fmt} />}
            detail="Duplicates plus large files you could remove or archive." action="See suggestions" onAction={() => go("categories")} />
          <Insight icon={FolderInput} tone="info" title="Files to organise" loading={organisable.loading}
            value={organisable.data !== undefined ? <Count value={organisable.data} /> : "—"}
            detail={organisable.error ? "Couldn’t prepare a preview." : organisable.data ? "Could be sorted into category folders." : "Everything is already in place."}
            action="Organise" onAction={() => go("categories")} />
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
              [FileStack, "Review large files", "Biggest files first", "scan"],
              [Send, "Share files", "Send to a nearby computer", "send"],
            ] as const).map(([Icon, label, hint, page]) => (
              <button key={label} type="button" className="ov-action" onClick={() => go(page)}>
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
