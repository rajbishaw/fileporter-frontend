import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { TransferConflict } from "@bindings/TransferConflict";
import { toAppError } from "../backend/call";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useSharing, type Pairing } from "../state/SharingContext";

function PairDialog({ pairing }: { pairing: Pairing }) {
  const { respondPair } = useSharing();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil((Date.parse(pairing.expiresAt) - now) / 1000));
  const reply = async (accept: boolean) => {
    setBusy(true);
    setError(null);
    try { await respondPair(pairing, accept); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="scrim on">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pair-title">
        <div className="mh"><h2 id="pair-title">Pair with {pairing.deviceName}</h2></div>
        <div className="mb">
          <p>Compare this code on both computers. Both people must approve the match.</p>
          <div className="code">{pairing.code.replace(/^(\d{3})(\d{3})$/, "$1 $2")}</div>
          <p>{pairing.approved ? "Waiting for the other computer…" : `Code expires in ${Number.isFinite(remaining) ? remaining : 0} seconds.`}</p>
          {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Pairing failed." : error.message} ({error.code})</div>}
        </div>
        <div className="mf">
          <button className="btn" disabled={busy} onClick={() => { void reply(false); }}>{pairing.incoming && !pairing.approved ? "Decline" : "Cancel"}</button>
          {!pairing.approved && <button className="btn pri" disabled={busy || !Number.isFinite(remaining) || remaining <= 0} onClick={() => { void reply(true); }}>Codes match</button>}
        </div>
      </div>
    </div>
  );
}

function ConflictDialog({ conflict }: { conflict: TransferConflict }) {
  const { state } = useApp();
  const { resolve } = useSharing();
  const [choice, setChoice] = useState<"keepBoth" | "replace" | "skip">("keepBoth");
  const [all, setAll] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const submit = async () => {
    if (choice === "replace" && !confirmed) return;
    setBusy(true);
    setError(null);
    try { await resolve(conflict, choice, all); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="scrim on">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
        <div className="mh"><h2 id="conflict-title">A file already exists</h2></div>
        <div className="mb">
          <p><b>{conflict.name}</b></p>
          <p>Incoming: {fmt(conflict.incomingSizeBytes)} · Existing: {fmt(conflict.existingSizeBytes)}</p>
          <label className="fld">Choose an action
            <select value={choice} onChange={(e) => { setChoice(e.target.value as typeof choice); setConfirmed(false); }}>
              <option value="keepBoth">Keep both</option><option value="replace">Replace existing file</option><option value="skip">Skip incoming file</option>
            </select>
          </label>
          {choice === "replace" && <label className="row"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I understand the existing file will be moved to {state.backend?.capabilities.trashLabel ?? "the system trash"}.</label>}
          <label className="row mt-2"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Apply this choice to all conflicts in this transfer</label>
          {error && <div className="banner err mt-2" role="alert">{error.code === "E_INTERNAL" ? "Could not resolve the conflict." : error.message} ({error.code})</div>}
        </div>
        <div className="mf"><button className="btn pri" disabled={busy || (choice === "replace" && !confirmed)} onClick={() => { void submit(); }}>Continue</button></div>
      </div>
    </div>
  );
}

export function SharingOverlays() {
  const { pairings, conflicts } = useSharing();
  if (pairings[0]) return <PairDialog key={pairings[0].pairingId} pairing={pairings[0]} />;
  if (conflicts[0]) return <ConflictDialog key={`${conflicts[0].transferId}:${conflicts[0].itemId}`} conflict={conflicts[0]} />;
  return null;
}
