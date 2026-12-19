import { HeroCanvas } from "../components/hero/HeroCanvas";
import { FutureChip, StatusChip } from "../components/ui";
import { DashboardCard } from "../components/DashboardCard";
import { SHOW_FUTURE } from "../config";
import { dupGroups } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

function Overview() {
  const { state, go } = useApp();
  const { files, devices, history, transfers } = state;
  const trusted = devices.filter((d) => d.state === "trusted");
  const last = transfers[0];

  return (
    <>
      <div className="hero-vis"><HeroCanvas scene="clean" aria-label="FilePorter clean-up" /></div>
      <div className="dashboard-grid">
        <DashboardCard title="Files scanned" value={files.length || "—"}
          description={files.length ? `Last scan: ${state.scan.folder}` : "No folder scanned yet"}
          action={<button className="btn sm pri" onClick={() => go("scan")}>{files.length ? "Browse files" : "Scan a folder"}</button>} />
        <DashboardCard title="Duplicate groups" value={files.length ? dupGroups(files).length : "—"}
          description={files.length ? "Review matching files" : "Scan a folder first"}
          action={<button className="btn sm" onClick={() => go("duplicates")}>Review duplicates</button>} />
        <DashboardCard title="Paired computers" value={trusted.length}
          description={trusted.length ? `${trusted.length} trusted nearby` : "None paired yet"}
          action={<button className="btn sm pri" onClick={() => go("send")}>Send files</button>} />
        <DashboardCard title="Last transfer" value={last ? (last.dir === "sent" ? "Sent" : "Received") : "—"}
          description={last ? `${last.what} · ${last.status}` : "No transfers yet"}
          action={<button className="btn sm" onClick={() => go("transfers")}>View transfers</button>} />
      </div>

      {SHOW_FUTURE && (
        <>
          <h2 className="sect">
            Suggestions <FutureChip />
          </h2>
          <div className="grid g2 futwrap">
            <div className="card">
              <b>Free up 137 MB</b>
              <p className="small muted">4 groups of duplicates and 2 old installers can be cleared. You'll see a preview first.</p>
              <button className="btn sm" onClick={() => go("duplicates")}>
                Review
              </button>
            </div>
            <div className="card">
              <b>Create “Finance › 2026”</b>
              <p className="small muted">3 invoices and a tax return look related.</p>
              <button className="btn sm" onClick={() => go("ai")}>
                See suggestion
              </button>
            </div>
          </div>
        </>
      )}

      <h2 className="sect">Recent activity</h2>
      <div className="card p-0">
        {history.slice(0, 4).map((h) => (
          <div key={h.id} className="flex gap-2.5 py-[11px] px-3.5 border-b border-line">
            <span>
              <StatusChip status={h.status} />
            </span>
            <span className="flex-1">
              {h.title} <span className="muted small">· {h.kind}</span>
            </span>
            <span className="muted small">{h.when}</span>
          </div>
        ))}
        <div className="py-2.5 px-3.5">
          <button className="btn sm ghost" onClick={() => go("history")}>
            See full history →
          </button>
        </div>
      </div>
    </>
  );
}

export const overviewPage: PageDef = {
  title: "Overview",
  sub: "Your computer at a glance: access, disk space and what to tidy next.",
  spec: {
    purpose: "Home dashboard. Shows key metrics and the most recent operations.",
    avail: [
      "Files scanned, with a shortcut to scan or browse",
      "Duplicate groups found in the last scan",
      "Trusted devices currently nearby",
      "Most recent transfer",
      "Recent activity from the operation history",
      "Future: AI suggestions for storage clean-up and duplicates (hidden)",
    ],
    flow: null,
    cmds: ["history_list(limit: 3)", "devices_list(state: trusted)"],
    states: ["First run (no folder scanned)", "Returning user"],
  },
  Body: Overview,
};
