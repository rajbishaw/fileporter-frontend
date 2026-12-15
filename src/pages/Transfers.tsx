import { StatusChip } from "../components/ui";
import { fileManager, fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import type { PageDef } from "../types";

function Transfers() {
  const { state, update, openModal, toast, pathOf } = useApp();
  const inc = state.incoming;

  const simulateIncoming = () =>
    update((s) => {
      s.incoming = { from: "DESKTOP-OPS-02", items: ["Q3 Board Deck.pptx", "budget-2027.xlsx", "logo.svg"], size: 9.1e6 };
    });

  const decline = () => {
    update((s) => {
      s.incoming = null;
    });
    toast("Declined. The sender was told.");
  };

  return (
    <>
      <div className="row mb-3.5">
        <button className="btn sm" onClick={simulateIncoming}>
          {state.mode === "development" ? "Simulate incoming transfer" : "Incoming transfer"}
        </button>
      </div>
      {inc && (
        <div className="card border-[color:var(--focus)] shadow-[0_0_0_3px_var(--ring)] mb-4">
          <div className="row">
            <span className="text-[26px]">📥</span>
            <div className="flex-1">
              <b>
                {inc.from} wants to send you {inc.items.length} files
              </b>{" "}
              <span className="chip ok">Trusted</span>
              <div className="small muted">
                {fmt(inc.size)} · {inc.items.join(", ")}
              </div>
            </div>
          </div>
          <div className="row mt-3">
            <span className="small">Save to</span>
            <select>
              <option>{pathOf(["Downloads", "FilePorter"], "")}</option>
              <option>Desktop</option>
              <option>Choose…</option>
            </select>
            <span className="flex-1"></span>
            <button className="btn" onClick={decline}>
              Decline
            </button>
            <button className="btn pri" onClick={() => openModal({ type: "incomingConflict" })}>
              Accept
            </button>
          </div>
        </div>
      )}
      <div className="card table-card p-0">
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Items</th>
              <th>Device</th>
              <th>Size</th>
              <th>When</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {state.transfers.map((t, i) => (
              <tr key={`${t.id}-${i}`}>
                <td>{t.dir === "sent" ? "📤" : "📥"}</td>
                <td>
                  {t.what}
                  {t.err && <div className="small text-err">{t.err}</div>}
                </td>
                <td className="small">{t.peer}</td>
                <td>{fmt(t.size)}</td>
                <td className="small">{t.when}</td>
                <td>
                  <StatusChip status={t.status} />{" "}
                  {t.verified && (
                    <span className="chip info" title="Checksum verified">
                      ✔ verified
                    </span>
                  )}
                </td>
                <td>
                  {t.status === "completed" ? (
                    <button className="btn sm">Show in {fileManager(state.plat)}</button>
                  ) : (
                    t.status === "failed" && <button className="btn sm">Retry</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export const transfersPage: PageDef = {
  title: "Transfers",
  sub: "Send files, accept incoming requests, follow active transfers and review what was sent or received.",
  spec: {
    purpose:
      "Receive side of sharing plus transfer history. Receiving always needs approval; name conflicts need an explicit choice.",
    avail: [
      "Incoming request card: sender, items, size, save location, Accept / Decline",
      "Filename conflict dialog: Keep both / Replace / Skip (Replace needs confirmation)",
      "Apply-to-all for multiple conflicts",
      "Transfer history: direction, items, device, status, verified",
      "Retry / reveal in Finder/Explorer",
    ],
    flow: ["Incoming request", "Choose save location", "Accept", "Conflict? keep both / replace / skip", "Receiving", "Verified"],
    cmds: [
      "event transfer://incoming {transferId, from, items, size}",
      "transfer_accept(transferId, destFolder) / transfer_decline",
      "event transfer://conflict {name, existing}",
      "transfer_resolve_conflict(transferId, choice, applyToAll)",
      "transfers_list()",
    ],
    states: ["No incoming", "Incoming request", "Conflict", "Receiving", "History (completed / failed / cancelled)"],
  },
  Body: Transfers,
};
