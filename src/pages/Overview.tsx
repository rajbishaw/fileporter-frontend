import { FutureChip, StatusChip } from "../components/ui";
import { SHOW_FUTURE } from "../config";
import { dupGroups } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

function Overview() {
  const { state, go } = useApp();
  const { files, devices, history } = state;

  return (
    <>
      <div className="grid g3">
        <div className="card">
          <div className="muted small">Files scanned</div>
          <div className="stat">{files.length || "—"}</div>
          <button className="btn sm pri mt-2" onClick={() => go("scan")}>
            {files.length ? "Browse files" : "Scan a folder"}
          </button>
        </div>
        <div className="card">
          <div className="muted small">Duplicate groups</div>
          <div className="stat">{files.length ? dupGroups(files).length : "—"}</div>
          <button className="btn sm pri mt-2" onClick={() => go("duplicates")}>
            Review duplicates
          </button>
        </div>
        <div className="card">
          <div className="muted small">Trusted devices nearby</div>
          <div className="stat">{devices.filter((d) => d.state === "trusted").length}</div>
          <button className="btn sm pri mt-2" onClick={() => go("send")}>
            Send files
          </button>
        </div>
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
  sub: "Organize files safely and share them with nearby computers. Every change is previewed first and can be undone.",
  spec: {
    purpose: "Home dashboard. Shows the three headline counts and the most recent operations.",
    avail: [
      "Files scanned, with a shortcut to scan or browse",
      "Duplicate groups found in the last scan",
      "Trusted devices currently nearby",
      "Recent activity from the operation history",
      "Future: AI suggestions for storage clean-up and duplicates (hidden)",
    ],
    flow: null,
    cmds: ["history_list(limit: 3)", "devices_list(state: trusted)"],
    states: ["First run (no folder scanned)", "Returning user"],
  },
  Body: Overview,
};
