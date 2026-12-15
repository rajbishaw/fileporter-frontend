import { useState } from "react";
import { FileUp, FolderUp, ShieldCheck } from "lucide-react";
import type { AppError } from "@bindings/AppError";
import { toAppError } from "../backend/call";
import { FileListView } from "../components/FileListView";
import { KeepAwakeNote } from "../components/KeepAwakeNote";
import { inferFileKind } from "../lib/categoryFiles";
import { cx } from "../lib/cx";
import { fmt } from "../lib/format";
import { FINAL_TRANSFER_STATES, INTERRUPT_LABELS, resumeErrorMessage, resumeNeedsRetry, transferSpeed } from "../lib/transfers";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import { DeviceIcon, DeviceStatus, osText, TransferBar, TransferRoute, TransferStatus } from "../components/ShareVisuals";

const steps = ["Choose files", "Choose device", "Receiver approval", "Transfer", "Verify", "Done"];

export function LiveSend() {
  const { go } = useApp();
  const { devices, send, selectItems, selectDevice, startSend, cancelSend, retrySend, resumeTransfer, resetSend } = useSharing();
  const [step, setStep] = useState(send.selection ? 2 : 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [resumeError, setResumeError] = useState<AppError | null>(null);
  const device = devices.find((item) => item.deviceId === send.deviceId);
  const activeStep = !send.transferId ? step : ["transferring", "interrupted", "resuming"].includes(send.state ?? "") ? 4 : send.state === "verifying" ? 5 : send.state && FINAL_TRANSFER_STATES.includes(send.state) ? 6 : 3;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const percentage = send.progress?.totalBytes ? Math.min(100, (send.progress.bytesDone / send.progress.totalBytes) * 100) : 0;
  const finished = send.state && FINAL_TRANSFER_STATES.includes(send.state);
  const paused = send.state === "interrupted";
  const resume = async () => {
    if (!send.transferId) return;
    setBusy(true);
    setResumeError(null);
    try { await resumeTransfer(send.transferId); }
    catch (e) { setResumeError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const heading = send.state === "transferring" ? "Transferring" : send.state === "verifying" ? "Verifying"
    : send.state === "resuming" ? "Reconnecting…" : paused ? `Paused${send.reason ? ` · ${INTERRUPT_LABELS[send.reason]}` : ""}` : "Waiting for receiver approval";
  const selection = send.selection;
  const trusted = devices.filter((item) => item.state === "trusted");
  const others = devices.filter((item) => item.state !== "trusted");
  const flowing = send.state === "transferring" || send.state === "verifying";
  const tone = paused ? "warn" : "acc";
  return (
    <div className="share-page">
      <div className="stepper">{steps.map((label, index) => <div key={label} data-n={index + 1} className={index + 1 < activeStep ? "done" : index + 1 === activeStep ? "cur" : ""}>{label}</div>)}</div>
      {error && <div className="op-banner err" role="alert"><div className="op-banner-body"><b>Couldn’t continue</b><span>{error.code === "E_INTERNAL" ? "Something unexpected went wrong." : error.message}</span></div><button className="op-dismiss" aria-label="Dismiss" onClick={() => setError(null)}>×</button></div>}

      {!send.transferId && step === 1 && <section className="share-panel suggestions-fade" aria-label="Choose files">
        <div className="share-panel-head"><b>What do you want to send?</b><span className="flex-1"></span>
          {selection?.items.length ? <>
            <button className="btn sm" disabled={busy} onClick={() => { void run(() => selectItems("files")); }}><FileUp size={13} aria-hidden="true" /> Choose files…</button>
            <button className="btn sm" disabled={busy} onClick={() => { void run(() => selectItems("folder")); }}><FolderUp size={13} aria-hidden="true" /> Choose folder…</button>
          </> : null}</div>
        {selection?.items.length ? <>
          <div className="share-selection-summary"><b>{selection.items.length.toLocaleString()} {selection.items.length === 1 ? "item" : "items"}</b><span>{fmt(selection.totalBytes)}</span></div>
          <FileListView revision={selection.selectionId ?? "selection"} selector={false} items={selection.items.map((item, index) => ({
            file: { id: String(index), name: item.name, kind: inferFileKind(item.name), size: item.sizeBytes, path: "" },
            folder: item.isFolder, description: item.isFolder ? `${item.fileCount} files` : undefined,
          }))} />
        </> : <div className="send-pick">
          <button type="button" className="send-pick-tile" disabled={busy} onClick={() => { void run(() => selectItems("files")); }}>
            <span className="send-pick-icon"><FileUp size={22} strokeWidth={1.8} aria-hidden="true" /></span>
            <b>Choose files</b><span>Pick one or more files</span>
          </button>
          <button type="button" className="send-pick-tile" disabled={busy} onClick={() => { void run(() => selectItems("folder")); }}>
            <span className="send-pick-icon"><FolderUp size={22} strokeWidth={1.8} aria-hidden="true" /></span>
            <b>Choose a folder</b><span>Send a whole folder</span>
          </button>
          <p className="send-pick-note"><ShieldCheck size={12} aria-hidden="true" /> Sent encrypted and checked on arrival.</p>
        </div>}
        <div className="share-panel-foot"><span className="flex-1"></span><button className="btn pri" disabled={!selection?.selectionId || busy} onClick={() => setStep(2)}>Next: choose a computer →</button></div>
      </section>}

      {!send.transferId && step === 2 && <section className="share-panel suggestions-fade" aria-label="Choose a computer">
        <div className="share-panel-head"><b>Send to</b>{selection && <span className="muted small">{selection.items.length} {selection.items.length === 1 ? "item" : "items"} · {fmt(selection.totalBytes)}</span>}</div>
        {trusted.length ? <ul className="dev-list" role="radiogroup" aria-label="Paired computers">
          {trusted.map((item) => <li key={item.deviceId}>
            <button role="radio" aria-checked={item.deviceId === send.deviceId} className={cx("dev-row", item.deviceId === send.deviceId && "sel")} onClick={() => selectDevice(item.deviceId)}>
              <DeviceIcon os={item.os} online />
              <span className="dev-row-main"><b>{item.name}</b><span>{osText(item.os, item.osVersion)}</span></span>
              <DeviceStatus state={item.state} />
            </button>
          </li>)}
        </ul> : <div className="share-empty"><b>No paired computers online</b><p>Pair a computer in Nearby Devices, then come back.</p><button className="btn sm" onClick={() => go("devices")}>Nearby Devices</button></div>}
        {others.length > 0 && <p className="small muted mt-2">{others.length} other {others.length === 1 ? "computer isn’t" : "computers aren’t"} paired or online.</p>}
        <div className="share-panel-foot"><button className="btn" onClick={() => setStep(1)}>← Back</button><span className="flex-1"></span>
          <button className="btn pri" disabled={busy || device?.state !== "trusted" || !selection?.selectionId} onClick={() => { void run(startSend); }}>{busy ? "Sending request…" : `Send to ${device?.state === "trusted" ? device.name : "…"}`}</button></div>
      </section>}

      {send.transferId && !finished && <section className={`share-panel share-live${paused ? " paused" : ""}`} aria-live="polite" aria-label="Transfer in progress">
        <div className="share-panel-head">
          <TransferStatus state={send.state ?? "queued"} reason={send.reason ?? undefined} />
          <b>{heading}</b>
          <span className="flex-1"></span>
          {send.progress && <span className="op-percent">{Math.round(percentage)}%</span>}
        </div>
        <TransferRoute from="This computer" to={device?.name ?? "Other computer"} active={flowing} />
        <TransferBar done={send.progress?.bytesDone} total={send.progress?.totalBytes || undefined} tone={tone} label="Transfer progress" />
        {send.progress ? <p className="share-meta">{fmt(send.progress.bytesDone)} of {fmt(send.progress.totalBytes)} · {send.progress.filesDone} of {send.progress.fileCount} files
          {send.state === "transferring" && <> · <b>{transferSpeed(send.progress)}</b></>}
          {send.progress.resumedFromBytes ? ` · Resumed at ${fmt(send.progress.resumedFromBytes)}` : ""}
          {send.progress.currentItem && <span className="share-current" title={send.progress.currentItem}> · {send.progress.currentItem}</span>}</p>
          : <p className="share-meta">{send.state === "awaitingApproval" ? `Waiting for ${device?.name ?? "the other computer"} to accept…` : "Getting ready…"}</p>}
        {paused && <p className="share-meta warn">{send.error ? send.error.message : "The transfer stopped. It can continue where it left off."} FilePorter keeps retrying for 10 minutes.</p>}
        {resumeError && <div className="op-banner err" role="alert"><div className="op-banner-body"><span>{resumeErrorMessage(resumeError)}</span></div></div>}
        <div className="share-panel-foot">
          <KeepAwakeNote />
          <span className="flex-1"></span>
          {paused && resumeError && resumeNeedsRetry(resumeError) && <button className="btn sm" disabled={busy} onClick={() => { setResumeError(null); void run(retrySend); }}>Retry from start</button>}
          {paused && <button className="btn sm pri" disabled={busy} onClick={() => { void resume(); }}>Resume</button>}
          <button className="btn sm" disabled={busy} onClick={() => { void run(cancelSend); }}>Cancel</button>
        </div>
      </section>}

      {send.transferId && finished && <div className={`op-banner ${send.state === "completed" ? "ok" : send.state === "failed" ? "err" : "warn"}`} role="status">
        <div className="op-banner-body">
          <b>{send.state === "completed" ? `Sent to ${device?.name ?? "the other computer"}` : send.state === "declined" ? "The other computer declined" : send.state === "cancelled" ? "Transfer cancelled" : "Transfer failed"}</b>
          <span>{send.state === "completed" ? "Every file arrived and was verified." : send.error ? (send.error.code === "E_INTERNAL" ? "Something unexpected went wrong." : send.error.message) : ""}</span>
        </div>
        {(send.state === "cancelled" || send.state === "declined" || (send.state === "failed" && send.error?.retryable)) && <button className="btn sm pri" disabled={busy} onClick={() => { void run(retrySend); }}>{send.state === "declined" ? "Send again" : "Retry"}</button>}
        <button className="btn sm" onClick={() => { resetSend(); setStep(1); }}>New transfer</button>
        <button className="btn sm ghost" onClick={() => go("transfers")}>View transfers</button>
      </div>}
    </div>
  );
}
