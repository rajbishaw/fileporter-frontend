import type { ReactNode } from "react";
import { FutureChip, StateSwitch } from "../components/ui";
import { SHOW_FUTURE } from "../config";
import { ICON, SEND_POOL } from "../data/mock";
import { cx } from "../lib/cx";
import { fmt, sum } from "../lib/format";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { PageDef, SendItem } from "../types";

const STEPS = ["Choose files", "Choose device", "Receiver approval", "Transfer", "Verify", "Done"];

function Send() {
  const { state, update, go, setPreviewState, openModal } = useApp();
  const { resetSend, startTransfer } = useActions();
  const forced = state.states.send;
  const s = state.send;
  const cur = forced ? 6 : s.step;
  const deviceName = state.devices.find((x) => x.id === s.device)?.name ?? "";
  const total = sum(s.items);
  const plural = s.items.length > 1 ? "s" : "";

  const setStep = (step: number) =>
    update((d) => {
      d.send.step = step;
    });

  const toggleItem = (p: SendItem) =>
    update((d) => {
      const i = d.send.items.findIndex((x) => x.n === p.n);
      if (i >= 0) d.send.items.splice(i, 1);
      else d.send.items.push(p);
    });

  const stepper = (
    <div className="stepper">
      {STEPS.map((t, i) => (
        <div key={t} data-n={i + 1} className={i + 1 < cur ? "done" : i + 1 === cur ? "cur" : ""}>
          {t}
        </div>
      ))}
    </div>
  );

  let body: ReactNode = null;

  if (forced === "declined")
    body = (
      <div className="banner err">
        🚫{" "}
        <div>
          <b>Pavan’s MacBook Pro declined the transfer.</b> Nothing was sent. You can ask them and try again.
          <div className="row mt-2">
            <button
              className="btn sm pri"
              onClick={() => {
                setPreviewState("send", "live");
                setStep(3);
              }}
            >
              Send again
            </button>
          </div>
        </div>
      </div>
    );
  else if (forced === "failed")
    body = (
      <div className="banner err">
        ⚠️{" "}
        <div>
          <b>Transfer failed at 62%.</b> The connection to DESKTOP-OPS-02 was lost. The partial file was removed on their side.
          <div className="row mt-2">
            <button className="btn sm pri">Retry from start</button>
            {SHOW_FUTURE && (
              <button className="btn sm" disabled>
                Resume <FutureChip />
              </button>
            )}
          </div>
          <div className="small opacity-80 mt-[5px]">E_PEER_DISCONNECTED · retryable</div>
        </div>
      </div>
    );
  else if (forced === "cancelled")
    body = (
      <div className="banner warn">
        ⏹{" "}
        <div>
          <b>You cancelled the transfer.</b> Files that already arrived completely were kept on the other computer; the
          unfinished one was removed.
          <div className="row mt-2">
            <button className="btn sm pri" onClick={resetSend}>
              Start new transfer
            </button>
          </div>
        </div>
      </div>
    );
  else if (s.step === 1)
    body = (
      <div className="card">
        <div className="row mb-3">
          <b>What do you want to send?</b>
          <span className="flex-1"></span>
          <button className="btn sm">Choose files…</button>
          <button className="btn sm">Choose folder…</button>
        </div>
        <p className="small muted">Or drag files here. For the demo, tick items below:</p>
        {SEND_POOL.map((p) => {
          const on = s.items.some((i) => i.n === p.n);
          return (
            <label key={p.n} className={cx("optc items-center", on && "sel")}>
              <input type="checkbox" checked={on} onChange={() => toggleItem(p)} /> {ICON[p.t]}{" "}
              <span className="flex-1">
                {p.n}
                {p.c && (
                  <>
                    {" "}
                    <span className="muted small">({p.c} files)</span>
                  </>
                )}
              </span>
              <span className="muted small">{fmt(p.size)}</span>
            </label>
          );
        })}
        <div className="row mt-2.5">
          <span className="muted small">
            {s.items.length} selected · {fmt(total)}
          </span>
          <span className="flex-1"></span>
          <button className="btn pri" disabled={!s.items.length} onClick={() => setStep(2)}>
            Next: choose device →
          </button>
        </div>
      </div>
    );
  else if (s.step === 2)
    body = (
      <div className="card">
        <b>Send to…</b>
        <div className="grid gap-2 mt-2.5">
          {state.devices.map((d) => {
            const ok = d.state === "trusted";
            return (
              <div
                key={d.id}
                className={cx("dev", s.device === d.id && "sel", !ok && "dis")}
                onClick={
                  ok
                    ? () =>
                        update((x) => {
                          x.send.device = d.id;
                        })
                    : undefined
                }
              >
                <div className="av">{d.icon}</div>
                <div className="flex-1">
                  <b>{d.name}</b>
                  <div className="small muted">
                    {ok ? d.os + " · ready" : d.state === "new" ? "Not paired yet – pair first in Nearby Devices" : "Unavailable"}
                  </div>
                </div>
                {ok ? (
                  <span className="chip ok">Trusted</span>
                ) : (
                  d.state === "new" && (
                    <button
                      className="btn sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        update((x) => {
                          x.selDevice = d.id;
                        });
                        go("devices");
                      }}
                    >
                      Pair
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
        <div className="row mt-3.5">
          <button className="btn" onClick={() => setStep(1)}>
            ← Back
          </button>
          <span className="flex-1"></span>
          <button className="btn pri" disabled={!s.device} onClick={() => setStep(3)}>
            Send request
          </button>
        </div>
      </div>
    );
  else if (s.step === 3)
    body = (
      <div className="card text-center p-[30px]">
        <div className="pulse text-[40px]">⏳</div>
        <h3>Waiting for {deviceName} to accept</h3>
        <p className="muted">
          They’ll see what you’re sending ({s.items.length} item{plural}, {fmt(total)}) and choose where to save it.
        </p>
        <div className="row justify-center">
          <button className="btn" onClick={resetSend}>
            Cancel request
          </button>
          <button className="btn" onClick={() => setPreviewState("send", "declined")}>
            Simulate: declined
          </button>
          <button className="btn pri" onClick={startTransfer}>
            Simulate: accepted
          </button>
        </div>
      </div>
    );
  else if (s.step === 4 || s.step === 5) {
    const sending = s.step === 4;
    body = (
      <div className="card">
        <div className="row">
          <b>{sending ? "Sending to " + deviceName : "Verifying files on " + deviceName}</b>
          <span className="chip ok">🔒 End-to-end encrypted</span>
          <span className="flex-1"></span>
          {sending ? (
            <span className="small muted">
              {fmt((total * s.pct) / 100)} of {fmt(total)} · 42 MB/s · ~{Math.max(1, Math.round((100 - s.pct) / 12))} s left
            </span>
          ) : (
            <span className="spin"></span>
          )}
        </div>
        <div className="bar my-3.5" role="progressbar" aria-valuenow={Math.round(s.pct)}>
          <i style={{ width: `${sending ? s.pct : 100}%` }}></i>
        </div>
        {s.items.map((it, i) => {
          const p = sending ? Math.max(0, Math.min(100, s.pct * s.items.length - i * 100)) : 100;
          return (
            <div key={it.n} className="row small py-1">
              {ICON[it.t]} <span className="flex-1">{it.n}</span>
              {!sending ? (
                <span className="chip info">checking checksum…</span>
              ) : p >= 100 ? (
                <span className="chip ok">sent</span>
              ) : p > 0 ? (
                Math.round(p) + "%"
              ) : (
                <span className="muted">queued</span>
              )}
            </div>
          );
        })}
        <div className="row mt-2.5">
          <span className="flex-1"></span>
          {sending && (
            <button className="btn" onClick={() => openModal({ type: "cancelTransfer" })}>
              Cancel transfer
            </button>
          )}
        </div>
      </div>
    );
  } else if (s.step === 6)
    body = (
      <div className="card text-center p-[30px]">
        <div className="text-[44px]">✅</div>
        <h3>Sent and verified</h3>
        <p className="muted">
          {s.items.length} item{plural} arrived on {deviceName}. Checksums match, so the files are identical to yours.
        </p>
        <div className="row justify-center">
          <button className="btn" onClick={() => go("transfers")}>
            View in Transfers
          </button>
          <button className="btn pri" onClick={resetSend}>
            Send more
          </button>
        </div>
      </div>
    );

  return (
    <>
      {stepper}
      {body}
    </>
  );
}

export const sendPage: PageDef = {
  title: "Send Files",
  sub: "Send files or a whole folder to a paired computer nearby. Transfers are encrypted and verified.",
  spec: {
    purpose:
      "Desktop-to-desktop transfer wizard. The receiver must approve; the file is checked with a checksum after it arrives.",
    avail: [
      "Step 1 – pick files or a folder (native picker), see total size",
      "Step 2 – choose a trusted device (others disabled with reason)",
      "Step 3 – wait for receiver to approve or decline",
      "Step 4 – encrypted transfer progress, speed, time left, cancel",
      "Step 5 – integrity verification",
      "Result – completed / failed (retry) / cancelled",
    ],
    flow: ["Select files/folder", "Choose device", "Receiver approval", "Transfer progress", "Verify", "Completed / failed / cancelled"],
    cmds: [
      "transfer_send(deviceId, items[]) → transferId",
      "event transfer://awaiting_approval | accepted | declined",
      "event transfer://progress {transferId, bytes, total}",
      "event transfer://verifying | completed | failed",
      "transfer_cancel(transferId)",
      "transfer_retry(transferId) – resumable transfers are a future release",
    ],
    states: ["Nothing selected", "Selected", "Awaiting approval", "Declined", "Transferring", "Verifying", "Completed", "Failed", "Cancelled"],
  },
  Head: () => (
    <StateSwitch
      page="send"
      options={[
        ["declined", "Declined"],
        ["failed", "Failed"],
        ["cancelled", "Cancelled"],
      ]}
    />
  ),
  Body: Send,
};
