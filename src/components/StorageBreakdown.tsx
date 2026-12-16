import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { CategorySummary } from "@bindings/CategorySummary";
import type { FileKind } from "@bindings/FileKind";
import type { GrantedFolder } from "@bindings/GrantedFolder";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { forgetScan, useKnownScans } from "../backend/knownScans";
import { CATEGORY_LABELS, KIND_COLORS } from "../lib/categoryFiles";
import { cx } from "../lib/cx";
import { fmt } from "../lib/format";
import type { DiskInfo } from "./ComputerAccess";
import { Count, reducedMotion } from "./CountUp";

const pathKey = (path: string) => path.replace(/[\\/]+$/, "").normalize("NFC").toLowerCase();
const isInside = (child: string, parent: string) => { const c = pathKey(child); const p = pathKey(parent); return c !== p && (c.startsWith(`${p}/`) || c.startsWith(`${p}\\`)); };

export interface Breakdown {
  key: string;
  /** All indexed locations combined (nested ones counted once, through their parent). */
  categories: CategorySummary[];
  /** File types per indexed location, by folder id. */
  byFolder: Map<string, CategorySummary[]>;
  /** Every indexed location (nested ones too), for the location switcher. */
  indexed: GrantedFolder[];
  /** Top-level indexed locations, the ones summed into `categories`. */
  locations: GrantedFolder[];
  pending: GrantedFolder[];
  loading: boolean;
}

/**
 * File types across every authorised location FilePorter has indexed (the newest scan of each). A location inside
 * another indexed one is counted once, through its parent. Authorised locations without an index are returned as
 * `pending`, never guessed.
 */
export function useIndexedBreakdown(folders: GrantedFolder[] | null, revision: unknown): Breakdown {
  const known = useKnownScans();
  const available = (folders ?? []).filter((folder) => folder.available);
  const indexed = available.filter((folder) => known[folder.id]);
  // A folder inside another indexed one normally counts through its parent. But the parent's scan may have been
  // unable to read it (macOS privacy can block Desktop, Documents or Pictures), so check with real files first.
  const parentOf = (folder: GrantedFolder) => indexed.filter((other) => other !== folder && isInside(folder.path, other.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const nested = indexed.flatMap((folder) => {
    const parent = parentOf(folder);
    return parent ? [`${folder.id}>${known[folder.id].scanId}>${known[parent.id].scanId}`] : [];
  }).join(",");
  const [missing, setMissing] = useState<{ key: string; ids: Set<string> }>({ key: "", ids: new Set() });
  useEffect(() => {
    if (!nested) { setMissing({ key: nested, ids: new Set() }); return; }
    let active = true;
    Promise.all(nested.split(",").map(async (entry) => {
      const [folderId, childScan, parentScan] = entry.split(">");
      try {
        const sample = (await api.filesList({ scanId: childScan, limit: 1 })).items[0];
        if (!sample) return null;
        const inParent = (await api.filesList({ scanId: parentScan, query: sample.name, limit: 100 })).items.some((item) => item.path === sample.path);
        return inParent ? null : folderId;
      } catch { return null; }
    })).then((ids) => { if (active) setMissing({ key: nested, ids: new Set(ids.filter((id): id is string => !!id)) }); });
    return () => { active = false; };
  }, [nested, revision]);
  const notCovered = missing.key === nested ? missing.ids : new Set<string>();
  const roots = indexed.filter((folder) => !parentOf(folder) || notCovered.has(folder.id));
  const pending = available.filter((folder) => !known[folder.id] && !roots.some((root) => isInside(folder.path, root.path)));
  const key = indexed.map((folder) => `${folder.id}=${known[folder.id].scanId}`).join(",");
  const rootIds = roots.map((folder) => folder.id).join(",");
  const [loaded, setLoaded] = useState<{ key: string; byFolder: Map<string, CategorySummary[]> }>({ key: "", byFolder: new Map() });
  useEffect(() => {
    if (!key) { setLoaded({ key, byFolder: new Map() }); return; }
    let active = true;
    const pairs = key.split(",").map((pair) => pair.split("=") as [string, string]);
    Promise.all(pairs.map(([folderId, scanId]) => api.categoriesSummary({ scanId }).then((rows) => [folderId, rows] as const).catch((e: unknown) => {
      if (toAppError(e).code === "E_NOT_FOUND") forgetScan(scanId);
      return [folderId, [] as CategorySummary[]] as const;
    }))).then((rows) => { if (active) setLoaded({ key, byFolder: new Map(rows) }); });
    return () => { active = false; };
  }, [key, revision]);
  const byFolder = loaded.key === key ? loaded.byFolder : new Map<string, CategorySummary[]>();
  const categories = useMemo(() => {
    const totals = new Map<FileKind, CategorySummary>();
    for (const id of rootIds.split(",")) for (const row of byFolder.get(id) ?? []) {
      const sum = totals.get(row.kind) ?? { kind: row.kind, fileCount: 0, totalBytes: 0 };
      totals.set(row.kind, { kind: row.kind, fileCount: sum.fileCount + row.fileCount, totalBytes: sum.totalBytes + row.totalBytes });
    }
    return [...totals.values()];
  }, [byFolder, rootIds]);
  return { key, categories, byFolder, indexed, locations: roots, pending, loading: !!key && loaded.key !== key };
}

// Disks whose storage reveal has played, so returning to Overview doesn't replay it.
const revealedDisks = new Set<string>();
const REVEAL_DELAY = 250;
const REVEAL_DURATION = 1700;
/** Inverse of the reveal's ease-out (1 - (1 - t)^3): when the sweep reaches a given fraction of the bar. */
const sweepTime = (fraction: number) => 1 - Math.cbrt(1 - Math.min(1, Math.max(0, fraction)));

/**
 * Overview → Storage · Entire computer. The bar is the whole disk: scanned file types as coloured segments,
 * the rest of the used space as "Other used space", and the empty track as available space.
 */
export function DiskStorage({ disk, others, breakdown, onCategories, onRefresh, onIndex, indexing, emptyText }: {
  disk: DiskInfo | null; others: DiskInfo[]; breakdown: Breakdown; onCategories: (kind: FileKind) => void; onRefresh: () => Promise<void>;
  onIndex: (folders: GrantedFolder[]) => void; indexing: boolean; emptyText: string;
}) {
  const panel = useRef<HTMLElement>(null);
  // "all" = every indexed location combined; otherwise one location's own files.
  const [focusId, setFocusId] = useState<string>("all");
  const focused = focusId === "all" ? null : breakdown.indexed.find((folder) => folder.id === focusId) ?? null;
  const revealKey = `${disk?.key ?? ""}:${breakdown.key}:${breakdown.loading}:${focused?.id ?? "all"}`;
  const [phase, setPhase] = useState<"idle" | "reveal" | "done">(() => revealedDisks.has(revealKey) || reducedMotion() ? "done" : "idle");
  const [replay, setReplay] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!disk) return;
    if (reducedMotion()) { setPhase("done"); return; }
    if (revealedDisks.has(revealKey) && replay === 0) { setPhase("done"); return; }
    setPhase("idle");
    let timer = 0;
    const start = () => {
      revealedDisks.add(revealKey);
      setPhase("reveal");
      timer = window.setTimeout(() => setPhase("done"), REVEAL_DELAY + REVEAL_DURATION + 100);
    };
    const element = panel.current;
    if (!element || !("IntersectionObserver" in window)) { start(); return () => window.clearTimeout(timer); }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); start(); } }, { threshold: 0.3 });
    observer.observe(element);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [revealKey, replay, !!disk]);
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
      setRefreshError(toAppError(e).code === "E_INTERNAL" ? "Couldn’t refresh disk space. The figures shown may be out of date." : toAppError(e).message);
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  };

  const total = disk?.total ?? 0;
  const free = disk?.free ?? 0;
  const used = Math.max(0, total - free);
  const base = Math.max(total, 1);
  // The colourful bar is the indexed files by type (latest scan), scaled to those files. Scaled to the whole disk,
  // a folder's few MB would vanish next to hundreds of GB; the disk itself is the figures and meter on the left.
  const categories = [...(focused ? breakdown.byFolder.get(focused.id) ?? [] : breakdown.categories)].filter((c) => c.totalBytes > 0).sort((a, b) => b.totalBytes - a.totalBytes);
  const names = focused ? [focused.displayName] : breakdown.locations.map((folder) => folder.displayName);
  const where = names.length <= 2 ? names.join(" and ") : `${names.length} locations`;
  const indexedBytes = Math.max(1, categories.reduce((sum, c) => sum + c.totalBytes, 0));
  const indexedFiles = categories.reduce((sum, c) => sum + c.fileCount, 0);
  let cumulative = 0;
  const segments = categories.map((c) => {
    const start = cumulative / indexedBytes;
    cumulative += c.totalBytes;
    const width = (c.totalBytes / indexedBytes) * 100;
    return { key: c.kind as string, kind: c.kind as FileKind, label: CATEGORY_LABELS[c.kind], bytes: c.totalBytes, files: c.fileCount, color: KIND_COLORS[c.kind],
      width, center: start * 100 + width / 2, share: c.totalBytes / indexedBytes, delay: REVEAL_DELAY + sweepTime(start) * REVEAL_DURATION };
  });
  const hovered = segments.find((c) => c.key === hover);
  const instant = phase === "done";
  const counting = phase === "reveal";
  const countProps = { instant, delay: counting ? REVEAL_DELAY : 0, duration: counting ? REVEAL_DURATION : 650 };
  const value = (n: number) => (phase === "idle" ? 0 : n);
  const pct = (n: number) => (n > 0 && n < 0.01 ? "<1%" : `${Math.round(n * 100)}%`);

  const selector = breakdown.indexed.length > 1 && (breakdown.indexed.length <= 3
    ? <div className="seg sto-loc" role="tablist" aria-label="Show files by type for">
        <button type="button" role="tab" aria-selected={!focused} className={cx(!focused && "on")} onClick={() => setFocusId("all")}>All locations</button>
        {breakdown.indexed.map((folder) => <button key={folder.id} type="button" role="tab" aria-selected={focused?.id === folder.id} className={cx(focused?.id === folder.id && "on")} title={folder.path} onClick={() => setFocusId(folder.id)}>{folder.displayName}</button>)}
      </div>
    : <label className="dup-select sto-loc-select" htmlFor="sto-loc"><span>Location</span>
        <select id="sto-loc" value={focused?.id ?? "all"} onChange={(e) => setFocusId(e.target.value)}>
          <option value="all">All locations</option>
          {breakdown.indexed.map((folder) => <option key={folder.id} value={folder.id}>{folder.displayName}</option>)}
        </select>
      </label>);

  return <section ref={panel} className={`sto storage-${disk ? phase : "done"}`} aria-labelledby="ov-storage-title" aria-busy={refreshing}>
    {refreshError && <div className="op-banner err ov-refresh-error" role="alert"><div className="op-banner-body"><span>{refreshError}</span></div>
      <button className="btn sm" disabled={refreshing} onClick={() => { void refresh(); }}>Try again</button>
      <button className="op-dismiss" aria-label="Dismiss" onClick={() => setRefreshError(null)}>×</button></div>}
    <div className="sto-head">
      <h2 id="ov-storage-title">Storage{disk && <span>{disk.label}</span>}</h2>
      <span className="ov-refresh-status" role="status">{refreshing ? "Refreshing…" : refreshedAt ? "Updated" : ""}</span>
      <button type="button" className={`ov-refresh${refreshing ? " spinning" : ""}`} onClick={() => { void refresh(); }} disabled={refreshing}
        aria-label={refreshing ? "Refreshing storage" : "Refresh disk space and indexed files"} title="Refresh disk space and indexed files"><RefreshCw size={13} aria-hidden="true" /></button>
    </div>
    <div className="sto-grid">
      <div className="sto-disk">
        {disk ? <>
          <div className="sto-files-head"><span className="sto-label">Disk usage</span></div>
          <p className="sto-files-sum"><b><Count value={value(used)} format={fmt} {...countProps} /></b><span>used of {fmt(total)}</span></p>
          <div className="sto-meter" role="img" aria-label={`${pct(used / base)} of the disk used, ${pct(free / base)} available`}>
            <i className="used" style={{ width: `${phase === "idle" ? 0 : (used / base) * 100}%` }} /><i className="free" />
          </div>
          <dl className="sto-figs">
            <div><dt><span className="sto-dot used" />Used</dt><dd>{pct(used / base)}</dd></div>
            <div><dt><span className="sto-dot free" />Available</dt><dd><Count value={value(free)} format={fmt} {...countProps} /></dd></div>
          </dl>
          {others.length > 0 && <p className="sto-others">{others.map((other) => <span key={other.key}><b>{other.label}</b> {fmt(other.free)} free of {fmt(other.total)}</span>)}</p>}
        </> : <p className="sto-note">{emptyText}</p>}
      </div>

      <div className="sto-files">
        <div className="sto-files-head">
          <span className="sto-label">Indexed files</span>
          {selector}
        </div>
        {segments.length ? <>
          <p className="sto-files-sum" title={(focused ? [focused] : breakdown.locations).map((folder) => folder.path).join("\n")}>
            <b>{fmt(indexedBytes)}</b><span>{indexedFiles.toLocaleString()} files{used > 0 && !focused && ` · ${pct(Math.min(1, indexedBytes / used))} of used space`}{focused && ` · ${focused.displayName}`}</span>
          </p>
          <div className="ov-bar-track sto-bar" onMouseLeave={() => setHover(null)}>
            <div className={`ov-bar${hover ? " has-hover" : ""}`} role="group" aria-label="Indexed files by type" style={{ animationDuration: `${REVEAL_DURATION}ms`, animationDelay: `${REVEAL_DELAY}ms` }}>
              {segments.map((c) => <button key={c.key} type="button" className={`ov-seg${hover === c.key ? " on" : ""}`} style={{ width: `${c.width}%`, background: c.color }}
                aria-label={`${c.label}: ${fmt(c.bytes)}, ${c.files.toLocaleString()} files in ${where}`}
                onMouseEnter={() => setHover(c.key)} onFocus={() => setHover(c.key)} onBlur={() => setHover(null)} onClick={() => onCategories(c.kind)} title={`Show ${c.label.toLowerCase()} in Clean up`} />)}
            </div>
            {hovered && phase !== "idle" && <div key={hovered.key} className={`ov-seg-tip${hovered.center < 30 ? " start" : hovered.center > 70 ? " end" : ""}`} role="tooltip" style={hovered.center < 30 ? { left: 0 } : hovered.center > 70 ? { right: 0 } : { left: `${hovered.center}%` }}>
              <span className="ov-swatch" style={{ background: hovered.color }} /><b>{hovered.label}</b>
              <span>{fmt(hovered.bytes)} · {pct(hovered.share)}</span><span className="muted">{hovered.files.toLocaleString()} {hovered.files === 1 ? "file" : "files"}</span>
            </div>}
          </div>
          <ul className="ov-legend sto-legend">
            {segments.map((c) => <li key={c.key} style={counting ? { animationDelay: `${Math.round(c.delay)}ms` } : undefined}>
              <button type="button" className={cx(hover === c.key && "on")} title={`Show ${c.label.toLowerCase()} in Clean up`} onClick={() => onCategories(c.kind)}
                onMouseEnter={() => setHover(c.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(c.key)} onBlur={() => setHover(null)}>
                <span className="ov-swatch" style={{ background: c.color }} /><span className="sto-legend-name">{c.label}</span>
                <b>{fmt(c.bytes)}</b><span className="sto-legend-n">{c.files.toLocaleString()}</span>
              </button>
            </li>)}
          </ul>
        </> : <p className="sto-note">{breakdown.loading ? "Loading file types…" : "File types appear once an authorised location is indexed."}</p>}
      </div>
    </div>

    <footer className="sto-foot">
      <span className={cx("sto-coverage", breakdown.pending.length ? "warn" : breakdown.locations.length ? "ok" : "")}>
        <span className="sto-dot" />{breakdown.pending.length ? "Partly indexed" : breakdown.locations.length ? "All authorised locations indexed" : "Nothing indexed yet"}
      </span>
      {breakdown.pending.length > 0 && <span className="sto-pending">Not indexed: {breakdown.pending.map((folder) => folder.displayName).join(", ")}</span>}
      <span className="sto-foot-note">{focused ? `Only ${focused.displayName} and its subfolders` : "File types cover indexed locations only, not the whole disk"}</span>
      {breakdown.pending.length > 0 && <button type="button" className="btn sm sto-index" disabled={indexing} onClick={() => onIndex(breakdown.pending)}>
        <RefreshCw size={12} aria-hidden="true" className={indexing ? "dup-spin" : undefined} /> {indexing ? "Indexing…" : breakdown.pending.length === 1 ? "Index remaining location" : `Index ${breakdown.pending.length} remaining locations`}</button>}
    </footer>
  </section>;
}

