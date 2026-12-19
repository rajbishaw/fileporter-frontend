import { useMemo, useRef, useState, type ReactNode } from "react";
import { AppWindow, ArrowDownWideNarrow, ArrowUpNarrowWide, Search, X } from "lucide-react";
import { AppRow, removesOf, reviewOf } from "../components/apps/AppRow";
import { AppIcon, plural } from "../components/apps/parts";
import { RemoveAppsDialog, type RemoveResult } from "../components/apps/RemoveAppsDialog";
import { StartupList, logIn } from "../components/apps/StartupList";
import { setAppsState, useAppsState, type AppsSort, type AppsState, type AppsView } from "../components/apps/store";
import { SAMPLE_STARTUP, sampleApps, type SampleApp } from "../data/apps";
import { binName, fmt, sum } from "../lib/format";
import { useRemoveShortcut } from "../lib/removeShortcut";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";
import "../styles/apps.css";

const SORTS: [AppsSort, string, string][] = [
  ["size", "App size", "Biggest first"],
  ["name", "Name", "A to Z"],
  ["used", "Last used", "Longest ago first"],
  ["installed", "Installed", "Newest first"],
];

const compare: Record<AppsSort, (a: SampleApp, b: SampleApp) => number> = {
  size: (a, b) => b.size - a.size,
  name: (a, b) => a.name.localeCompare(b.name),
  used: (a, b) => b.usedDaysAgo - a.usedDaysAgo,
  installed: (a, b) => a.installedDaysAgo - b.installedDaysAgo,
};

const set = (recipe: (s: AppsState) => Partial<AppsState>) => setAppsState((s) => ({ ...s, ...recipe(s) }));

function Heading({ children }: { children?: ReactNode }) {
  return (
    <header className="apps-head">
      <div>
        <h1 tabIndex={-1} id="apps-title">Apps</h1>
        <p>Uninstall apps you no longer use, along with the files they leave behind.</p>
      </div>
      {children}
    </header>
  );
}

/** Browser prototype: the full Apps page on sample data. */
function AppsBody() {
  const { state: { plat }, toast } = useApp();
  const s = useAppsState();
  const apps = useMemo(() => sampleApps(plat), [plat]);
  const [confirming, setConfirming] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useRemoveShortcut(() => { if (s.view === "uninstall" && s.sel.length) setConfirming(true); });
  const bin = binName(plat);

  const installed = apps.filter((a) => !s.gone[a.id]);
  const q = s.q.trim().toLowerCase();
  const shown = installed
    .filter((a) => !q || a.name.toLowerCase().includes(q))
    .sort((a, b) => s.dir * compare[s.sort](a, b));
  const selected = s.sel.map((id) => installed.find((a) => a.id === id)).filter((a): a is SampleApp => !!a);
  const total = sum(selected.flatMap((a) => removesOf(a, s.chk)));
  const dataLeft = selected.some((a) => reviewOf(a, s.chk).length > 0);

  const toggleSelect = (app: SampleApp) => set((p) => {
    const chk = { ...p.chk };
    if (p.sel.includes(app.id)) {
      app.files.forEach((f) => { delete chk[f.key]; });
      return { sel: p.sel.filter((id) => id !== app.id), chk };
    }
    app.files.forEach((f) => { if (f.ready) chk[f.key] = true; });
    return { sel: [...p.sel, app.id], chk, open: { ...p.open, [app.id]: true } };
  });

  const toggleFile = (app: SampleApp, key: string) => set((p) => {
    const chk = { ...p.chk, [key]: !p.chk[key] };
    // Nothing left to remove: the app is no longer selected.
    if (!app.files.some((f) => chk[f.key])) return { chk, sel: p.sel.filter((id) => id !== app.id) };
    return { chk };
  });

  const toggleData = () => set((p) => {
    const chk = { ...p.chk };
    selected.forEach((a) => a.files.forEach((f) => { if (!f.ready) chk[f.key] = dataLeft; }));
    return { chk };
  });
  const clearSelection = () => set(() => ({ sel: [], chk: {} }));

  const undo = (ids: string[]) => {
    set((p) => {
      const gone = { ...p.gone };
      ids.forEach((id) => { delete gone[id]; });
      return { gone };
    });
    toast(`${plural(ids.length, "app")} put back`);
  };

  const commit = (): RemoveResult => {
    const ok = selected.filter((a) => !a.running);
    const fail = selected.filter((a) => a.running);
    const freed = sum(ok.flatMap((a) => removesOf(a, s.chk)));
    set((p) => {
      const gone = { ...p.gone };
      const chk = { ...p.chk };
      ok.forEach((a) => { gone[a.id] = true; a.files.forEach((f) => { delete chk[f.key]; }); });
      return { gone, chk, sel: p.sel.filter((id) => !gone[id]) };
    });
    if (!fail.length) {
      const ids = ok.map((a) => a.id);
      toast(`${plural(ok.length, "app")} removed · ${fmt(freed)} freed`, "Undo", () => undo(ids), 8000,
        { tone: "ok", detail: `Moved to the ${bin}. You can put ${ok.length === 1 ? "it" : "them"} back until you empty the ${bin}.` });
    }
    return { ok, fail, freed };
  };

  const closeDialog = () => {
    setConfirming(false);
    // The Remove button may be gone after a removal; keep focus on the page.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById("apps-title")?.focus();
    });
  };

  const setView = (view: AppsView) => set(() => ({ view }));
  const sortLabel = SORTS.find(([k]) => k === s.sort)!;
  const reversed = s.dir === -1;

  const seg = (
    <div className="seg apps-seg" role="group" aria-label="Apps view">
      {([["uninstall", "Uninstall"], ["startup", "Startup"]] as [AppsView, string][]).map(([k, l]) => (
        <button key={k} type="button" className={s.view === k ? "on" : ""} aria-pressed={s.view === k} onClick={() => setView(k)}>{l}</button>
      ))}
    </div>
  );

  return (
    <section className="apps-page" aria-labelledby="apps-title">
      <Heading>{seg}</Heading>

      {s.view === "startup" ? (
        <StartupList items={SAMPLE_STARTUP} on={s.startup} plat={plat} onToggle={(item) => {
          const next = !s.startup[item.id];
          set((p) => ({ startup: { ...p.startup, [item.id]: next } }));
          toast(`${item.name} ${next ? "will open" : "won’t open"} when you ${logIn(plat)}`);
        }} />
      ) : (
        <>
          <div className="apps-tools">
            <label className="apps-search">
              <Search size={14} aria-hidden="true" />
              <input ref={searchRef} type="search" value={s.q} placeholder="Search apps" aria-label="Search apps"
                onChange={(e) => set(() => ({ q: e.target.value }))} />
              {s.q && (
                <button type="button" className="apps-search-clear" aria-label="Clear search"
                  onClick={() => { set(() => ({ q: "" })); searchRef.current?.focus(); }}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>
            <label className="apps-sort">
              <span className="sr">Sort by</span>
              <select value={s.sort} onChange={(e) => set(() => ({ sort: e.target.value as AppsSort, dir: 1 }))}>
                {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <button type="button" className="btn apps-dir" onClick={() => set((p) => ({ dir: p.dir === 1 ? -1 : 1 }))}
              aria-label={`Sort order: ${reversed ? "reversed" : sortLabel[2]}. Change order`} title="Change order">
              {reversed ? <ArrowUpNarrowWide size={15} aria-hidden="true" /> : <ArrowDownWideNarrow size={15} aria-hidden="true" />}
            </button>
          </div>

          <div className="apps-sectionhead">
            <h2>Installed apps</h2>
            <span className="apps-total">{plural(installed.length, "app")} · {fmt(sum(installed))}</span>
            <span className="apps-hint">Removing an app also finds its leftover files</span>
          </div>

          {!installed.length ? (
            <div className="apps-empty">
              <AppWindow size={32} aria-hidden="true" />
              <b>No apps to show</b>
              <span>Every app here has been moved to the {bin}.</span>
            </div>
          ) : !shown.length ? (
            <div className="apps-empty" role="status">
              <Search size={32} aria-hidden="true" />
              <b>No matching apps</b>
              <span>Nothing is called “{s.q.trim()}”. Try a different name.</span>
              <button type="button" className="btn" onClick={() => { set(() => ({ q: "" })); searchRef.current?.focus(); }}>Clear search</button>
            </div>
          ) : (
            <ul className="apps-list">
              {shown.map((a) => (
                <AppRow key={a.id} app={a} selected={s.sel.includes(a.id)} open={!!s.open[a.id]} chk={s.chk}
                  onToggleOpen={() => set((p) => ({ open: { ...p.open, [a.id]: !p.open[a.id] } }))}
                  onToggleSelect={() => toggleSelect(a)}
                  onToggleFile={(key) => toggleFile(a, key)} />
              ))}
            </ul>
          )}

          {selected.length > 0 && (
            <div className="apps-bar" role="region" aria-label="Selected apps">
              <span className="apps-logos" aria-hidden="true">
                {selected.slice(0, 4).map((a) => <AppIcon key={a.id} name={a.name} color={a.color} size="sm" />)}
                {selected.length > 4 && <span className="apps-logos-more">+{selected.length - 4}</span>}
              </span>
              <span className="apps-bar-info">
                <b>{plural(selected.length, "app")} · {fmt(total)}</b>
                <span>
                  <button type="button" className="apps-link" onClick={toggleData}>{dataLeft ? "Also remove data" : "Keep data"}</button>
                  {" · "}
                  <button type="button" className="apps-link" onClick={clearSelection}>Clear selection</button>
                </span>
              </span>
              <button type="button" className="btn pri apps-remove" onClick={() => setConfirming(true)}>Remove {selected.length}</button>
            </div>
          )}

          {confirming && selected.length > 0 && (
            <RemoveAppsDialog apps={selected} chk={s.chk} plat={plat} onCommit={commit} onUndo={undo} onClose={closeDialog} />
          )}
        </>
      )}
    </section>
  );
}

/** Desktop: this version of the backend can't list or uninstall apps, so say so plainly. */
export function LiveApps() {
  const { state: { plat } } = useApp();
  const computer = plat === "mac" ? "Mac" : "PC";
  return (
    <section className="apps-page" aria-labelledby="apps-title">
      <Heading />
      <div className="apps-unavailable" role="status">
        <AppWindow size={28} aria-hidden="true" />
        <b>Removing apps isn’t available in this version yet</b>
        <p>
          Finding your installed apps, the files they leave behind and what opens when you {logIn(plat)} needs a FilePorter update.
          Nothing on your {computer} is checked or changed here.
        </p>
      </div>
    </section>
  );
}

export const appsPage: PageDef = {
  title: "Apps",
  sub: "Installed apps and the files they leave behind.",
  ownHeading: true,
  spec: {
    purpose: "Uninstall apps you no longer use, along with the files they leave behind, and choose what opens at login.",
    avail: [],
    flow: ["Select apps", "Review related files", "Confirm", "Move to the Trash", "Undo"],
    cmds: [],
    states: ["list", "selected", "confirm", "removing", "partial failure", "no match", "startup"],
  },
  Body: AppsBody,
};
