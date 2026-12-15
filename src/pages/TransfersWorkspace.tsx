import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, History, Send } from "lucide-react";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import { LiveSend } from "./LiveSend";
import { LiveTransfers, type TransfersView } from "./LiveTransfers";

type Tab = "send" | TransfersView;
const TABS: [Tab, string, typeof Send][] = [["send", "Send", Send], ["incoming", "Incoming", ArrowDownToLine], ["outgoing", "Outgoing", ArrowUpFromLine], ["history", "History", History]];
// Kept across visits so returning to Transfers shows the same tab.
let lastTab: Tab | null = null;

/**
 * Transfers: one place to send, receive, follow and review transfers. The Send tab is the existing send flow and
 * the other tabs are views of the existing transfer list; all state and events live in SharingContext, so switching
 * tabs never interrupts a transfer. `?page=send` still opens the Send tab.
 */
export function TransfersWorkspace() {
  const { state } = useApp();
  const { incoming } = useSharing();
  const [tab, setTab] = useState<Tab>(() => state.page === "send" ? "send" : lastTab ?? (incoming.length ? "incoming" : "send"));
  useEffect(() => { if (state.page === "send") setTab("send"); }, [state.page, state.navTick]);
  useEffect(() => { lastTab = tab; }, [tab]);
  // A new request shows up where the user will look for it.
  const requests = incoming.length;
  useEffect(() => { if (requests > 0 && tab === "send" && state.page !== "send") setTab("incoming"); }, [requests]);

  return <div className="xfer-ws">
    <div className="seg xfer-tabs" role="tablist" aria-label="Transfers">
      {TABS.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "on" : ""} onClick={() => setTab(key)}>
        <Icon size={14} aria-hidden="true" /> {label}
        {key === "incoming" && requests > 0 && <span className="org-tab-n">{requests}</span>}
      </button>)}
    </div>
    <div key={tab} className="xfer-pane" role="tabpanel">
      {tab === "send" ? <LiveSend /> : <LiveTransfers view={tab} />}
    </div>
  </div>;
}
