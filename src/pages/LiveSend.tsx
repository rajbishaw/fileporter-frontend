import { useState } from "react";
import type { AppError } from "@bindings/AppError";
import { toAppError } from "../backend/call";
import { FileListView } from "../components/FileListView";
import { inferFileKind } from "../lib/categoryFiles";
import { cx } from "../lib/cx";
import { fmt } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";

const steps = ["Choose files", "Choose device", "Receiver approval", "Transfer", "Verify", "Done"];
const finalStates = ["completed", "failed", "cancelled", "declined"];

export function LiveSend() {
  const { go } = useApp();
  const { devices, send, selectItems, selectDevice, startSend, cancelSend, retrySend, resetSend } = useSharing();
  const [step, setStep] = useState(send.selection ? 2 : 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const device = devices.find((item) => item.deviceId === send.deviceId);
  const activeStep = !send.transferId ? step : send.state === "transferring" ? 4 : send.state === "verifying" ? 5 : finalStates.includes(send.state ?? "") ? 6 : 3;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const percentage = send.progress?.totalBytes ? Math.min(100, (send.progress.bytesDone / send.progress.totalBytes) * 100) : 0;
  const finished = send.state && finalStates.includes(send.state);
  return (
    <>
      <div className="stepper">{steps.map((label, index) => <div key={label} data-n={index + 1} className={index + 1 < activeStep ? "done" : index + 1 === activeStep ? "cur" : ""}>{label}</div>)}</div>
      {error && <div className="banner err" role="alert">{error.code === "E_INTERNAL" ? "Could not complete the request." : error.message} ({error.code})</div>}
      {!send.transferId && step === 1 && <div className="card">
        <div className="row"><b className="flex-1">What do you want to send?</b><button className="btn sm" disabled={busy} onClick={() => { void run(() => selectItems("files")); }}>Choose files…</button><button className="btn sm" disabled={busy} onClick={() => { void run(() => selectItems("folder")); }}>Choose folder…</button></div>
        {send.selection?.items.length ? <><FileListView revision={send.selection.selectionId ?? "selection"} items={send.selection.items.map((item, index) => ({
          file: { id: String(index), name: item.name, kind: inferFileKind(item.name), size: item.sizeBytes, path: "" },
          folder: item.isFolder, description: item.isFolder ? `${item.fileCount} files` : undefined,
        }))} /><p className="small muted">{fmt(send.selection.totalBytes)} selected</p></> : <p className="small muted">Choose files or a folder with the native picker.</p>}
        <button className="btn pri" disabled={!send.selection?.selectionId || busy} onClick={() => setStep(2)}>Next: choose device →</button>
      </div>}
      {!send.transferId && step === 2 && <div className="card">
        <b>Send to a trusted computer</b>
        <div className="grid gap-2 mt-2">{devices.map((item) => <button key={item.deviceId} className={cx("dev", item.deviceId === send.deviceId && "sel", item.state !== "trusted" && "dis")} disabled={item.state !== "trusted"} onClick={() => selectDevice(item.deviceId)}><span className="av">💻</span><span className="flex-1"><b>{item.name}</b><span className="small muted block">{item.state}</span></span></button>)}</div>
        {!devices.some((item) => item.state === "trusted") && <p className="small muted">No trusted computers found. Pair one in Nearby Devices first.</p>}
        <div className="row mt-3"><button className="btn" onClick={() => setStep(1)}>← Back</button><button className="btn" onClick={() => go("devices")}>Nearby Devices</button><span className="flex-1"></span><button className="btn pri" disabled={busy || device?.state !== "trusted" || !send.selection?.selectionId} onClick={() => { void run(startSend); }}>Send request</button></div>
      </div>}
      {send.transferId && !finished && <div className="card">
        <div className="row"><b className="flex-1">{send.state === "transferring" ? "Transferring" : send.state === "verifying" ? "Verifying" : "Waiting for receiver approval"}{device && ` · ${device.name}`}</b><span className="spin"></span></div>
        {send.progress && <><div className="bar my-3" role="progressbar" aria-valuenow={Math.round(percentage)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percentage}%` }}></i></div><p className="small muted">{fmt(send.progress.bytesDone)} of {fmt(send.progress.totalBytes)} · {send.progress.filesDone} of {send.progress.fileCount} files{send.progress.bytesPerSecond ? ` · ${fmt(send.progress.bytesPerSecond)}/s` : ""}{send.progress.currentItem && ` · ${send.progress.currentItem}`}</p></>}
        <button className="btn" disabled={busy} onClick={() => { void run(cancelSend); }}>Cancel transfer</button>
      </div>}
      {send.transferId && finished && <div className={`banner ${send.state === "completed" ? "ok" : send.state === "failed" ? "err" : "warn"}`} role="status"><div><b>Transfer {send.state}.</b>{send.state === "completed" && " Files were verified."}{send.error && <p>{send.error.code === "E_INTERNAL" ? "An unexpected error occurred." : send.error.message} ({send.error.code})</p>}<div className="row mt-2">{(send.state === "cancelled" || send.state === "declined" || (send.state === "failed" && send.error?.retryable)) && <button className="btn sm pri" disabled={busy} onClick={() => { void run(retrySend); }}>{send.state === "declined" ? "Send again" : "Retry from start"}</button>}<button className="btn sm" onClick={() => { resetSend(); setStep(1); }}>Start new transfer</button><button className="btn sm" onClick={() => go("transfers")}>View transfers</button></div></div></div>}
    </>
  );
}
