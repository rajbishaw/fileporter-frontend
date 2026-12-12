import type { ReactNode } from "react";
import { EmptyBox, FutureChip, StateSwitch } from "../components/ui";
import { SHOW_FUTURE } from "../config";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";
import type { DeviceState, PageDef } from "../types";

const LABEL: Record<DeviceState, ReactNode> = {
  trusted: <span className="chip ok">Trusted</span>,
  new: <span className="chip info">New</span>,
  unavailable: <span className="chip mute">Unavailable</span>,
  pairing: <span className="chip warn">Pairing…</span>,
  failed: <span className="chip err">Pairing failed</span>,
};

function Devices() {
  const { state, update, go, setPreviewState, openModal } = useApp();
  const { pair } = useActions();
  const mac = state.plat === "mac";
  const st = state.states.devices;

  if (st === "searching")
    return (
      <EmptyBox
        icon={<span className="pulse">📡</span>}
        title="Looking for nearby computers…"
        text="Make sure FilePorter is open on the other computer and both are on the same Wi-Fi or network."
      >
        <span className="spin"></span>
      </EmptyBox>
    );

  if (st === "none")
    return (
      <EmptyBox
        icon="📡"
        title="No computers found yet"
        text="Open FilePorter on the other computer and keep it on the same network. Guest Wi-Fi and VPNs often block discovery."
      >
        <div className="row justify-center">
          <button className="btn pri">Search again</button>
          {SHOW_FUTURE && (
            <button className="btn" onClick={() => go("qr")}>
              Pair with QR code <FutureChip />
            </button>
          )}
        </div>
      </EmptyBox>
    );

  if (st === "blocked")
    return (
      <div className="banner err">
        🧱{" "}
        <div>
          <b>Your {mac ? "Mac’s firewall" : "Windows Defender Firewall"} is blocking FilePorter.</b>
          <br />
          Other computers can’t see this one.{" "}
          {mac
            ? "Allow incoming connections for FilePorter in System Settings › Network › Firewall."
            : "When Windows asks, allow FilePorter on Private networks, or add it in Windows Security › Firewall."}
          <div className="row mt-2">
            <button className="btn sm">Open settings</button>
            <button className="btn sm" onClick={() => setPreviewState("devices", "live")}>
              Try again
            </button>
          </div>
          <div className="small opacity-80 mt-[5px]">E_DISCOVERY_BLOCKED · retryable</div>
        </div>
      </div>
    );

  const d = state.devices.find((x) => x.id === state.selDevice) || state.devices[0];

  const sendTo = () => {
    update((s) => {
      s.send.device = d.id;
      s.send.step = s.send.items.length ? 3 : 1;
    });
    go("send");
  };

  return (
    <>
      <div className="row mb-3.5">
        <span className="spin"></span>
        <span className="small muted">Searching continuously on this network</span>
        <span className="flex-1"></span>
        <button className="btn sm" onClick={() => openModal({ type: "incomingPair" })}>
          {state.mode === "development" ? "Simulate incoming pairing request" : "Incoming pairing request"}
        </button>
      </div>
      <div className="grid responsive-split">
        <div className="grid content-start gap-2">
          {state.devices.map((x) => (
            <div
              key={x.id}
              className={cx("dev", x.id === d.id && "sel", x.state === "unavailable" && "dis")}
              tabIndex={0}
              onClick={() =>
                update((s) => {
                  s.selDevice = x.id;
                })
              }
            >
              <div className="av">{x.icon}</div>
              <div className="flex-1">
                <b>{x.name}</b>
                <div className="small muted">
                  {x.os} · {x.last}
                </div>
              </div>
              {LABEL[x.state]}
            </div>
          ))}
        </div>
        <div className="card self-start">
          <div className="row">
            <div className="av w-12 h-12 rounded-xl text-[24px]">{d.icon}</div>
            <div>
              <h3 className="m-0">{d.name}</h3>
              {LABEL[d.state]}
            </div>
          </div>
          <table className="my-3.5">
            <tbody>
              <tr>
                <td className="muted">System</td>
                <td>{d.os}</td>
              </tr>
              <tr>
                <td className="muted">Address</td>
                <td>{d.ip}</td>
              </tr>
              <tr>
                <td className="muted">Status</td>
                <td>{d.last}</td>
              </tr>
              <tr>
                <td className="muted">Fingerprint</td>
                <td className="path">{d.state === "trusted" ? "7F:A2:19:C4:…:0B" : "Shown after pairing"}</td>
              </tr>
            </tbody>
          </table>
          {d.state === "trusted" ? (
            <div className="row">
              <button className="btn pri" onClick={sendTo}>
                Send files to this device
              </button>
              <button className="btn" onClick={() => openModal({ type: "forget", id: d.id })}>
                Forget device
              </button>
            </div>
          ) : d.state === "unavailable" ? (
            <div className="banner info m-0">
              This computer hasn’t been seen for a while. It may be off, asleep, or on another network.
            </div>
          ) : d.state === "failed" ? (
            <>
              <div className="banner err mt-0 mb-2.5">
                The other person declined, or the codes didn’t match. Nothing was shared.
              </div>
              <button className="btn pri" onClick={() => pair(d.id)}>
                Try pairing again
              </button>
            </>
          ) : (
            <>
              <p className="small muted">
                Pairing lets you send and receive files with this computer. You’ll both confirm the same 6-digit code.
              </p>
              <button className="btn pri" onClick={() => pair(d.id)}>
                Pair with this device
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export const devicesPage: PageDef = {
  title: "Nearby Devices",
  sub: "Computers running FilePorter on the same network. Pair once to send files securely.",
  spec: {
    purpose: "Discovery and secure pairing. Pairing creates a trusted, encrypted link; both users compare a 6-digit code.",
    avail: [
      "Live discovery list with Trusted / New / Unavailable",
      "Device details: name, OS, network address, last seen, fingerprint",
      "Pair: compare code on both screens → waiting for approval → trusted / failed",
      "Incoming pairing request from another device",
      "Forget (un-trust) a device",
      "Future: QR pairing link (hidden)",
    ],
    flow: ["Discovery", "Device details", "Pairing request / approval", "Trusted / failed / unavailable"],
    cmds: [
      "devices_discover_start / stop",
      "event device://found, device://lost",
      "pair_request(deviceId) → pairingId, code",
      "event pair://approved | rejected | timeout",
      "devices_forget(deviceId)",
    ],
    states: [
      "Searching",
      "No devices found",
      "List",
      "Pairing (waiting)",
      "Trusted",
      "Failed / rejected",
      "Unavailable",
      "Firewall / network blocked",
    ],
  },
  Head: () => (
    <StateSwitch
      page="devices"
      options={[
        ["searching", "Searching"],
        ["none", "None found"],
        ["blocked", "Network blocked"],
      ]}
    />
  ),
  Body: Devices,
};
