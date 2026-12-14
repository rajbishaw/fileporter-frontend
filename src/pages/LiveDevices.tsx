import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { DeviceSelf } from "@bindings/DeviceSelf";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";

export function LiveDevices() {
  const { state, go } = useApp();
  const { devices, refreshDevices, addDevice, pair, selectDevice } = useSharing();
  const [selected, setSelected] = useState<string | null>(null);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [forget, setForget] = useState(false);
  const [searching, setSearching] = useState(false);
  const [self, setSelf] = useState<DeviceSelf | null>(null);
  const device = devices.find((item) => item.deviceId === selected) ?? devices[0];

  const discover = async () => {
    setSearching(true);
    setError(null);
    try { await api.devicesDiscoverStart(); await refreshDevices(); }
    catch (e) { setError(toAppError(e)); }
    finally { setSearching(false); }
  };
  useEffect(() => {
    let active = true;
    setSearching(true);
    api.devicesDiscoverStart().then(() => active ? refreshDevices() : api.devicesDiscoverStop())
      .catch((e: unknown) => { if (active) setError(toAppError(e)); })
      .finally(() => { if (active) setSearching(false); });
    return () => {
      active = false;
      void api.devicesDiscoverStop().catch((e: unknown) => console.error("Could not stop discovery.", e));
    };
  }, [refreshDevices]);

  useEffect(() => {
    if (!hasCommand(state.backend?.ping, "device_self")) return;
    let active = true;
    api.deviceSelf().then((value) => { if (active) setSelf(value); })
      .catch((e: unknown) => console.error("Could not load this computer's address.", e));
    return () => { active = false; };
  }, [state.backend?.ping]);

  const manual = async () => {
    const clean = host.trim();
    const parsedPort = port.trim() ? Number(port) : undefined;
    if (!clean || (parsedPort !== undefined && (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535))) {
      setError({ code: "E_INVALID_INPUT", message: "Enter a host and a port between 1 and 65535.", retryable: false });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const added = await api.devicesAddManual({ host: clean, ...(parsedPort === undefined ? {} : { port: parsedPort }) });
      addDevice(added);
      setSelected(added.deviceId);
    } catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const startPair = async () => {
    if (!device) return;
    setBusy(true);
    setError(null);
    try { await pair(device); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const forgetDevice = async () => {
    if (!device) return;
    setBusy(true);
    setError(null);
    try { await api.devicesForget({ deviceId: device.deviceId }); await refreshDevices(); setSelected(null); setForget(false); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };

  return (
    <>
      {error && <div className="banner err" role="alert"><div>{error.code === "E_INTERNAL" ? "Could not access nearby devices." : error.message} ({error.code}) {error.code === "E_DISCOVERY_BLOCKED" && "You can add a computer by address below."} {error.retryable && error.code === "E_DISCOVERY_BLOCKED" && <button className="btn sm" onClick={() => { void discover(); }}>Try again</button>}</div></div>}
      {state.backend && !state.backend.capabilities.lanDiscovery && <div className="banner warn">Automatic discovery is unavailable on this platform. Add a computer by address.</div>}
      <div className="row mb-3"><span className="small muted">{searching ? "Searching for nearby computers…" : "Nearby computers"}</span><span className="flex-1"></span><button className="btn sm" disabled={searching} onClick={() => { void discover(); }}>Search again</button></div>
      <div className="card mb-3">
        <b>Add a computer by address</b>
        {self && <p className="small muted">This computer: <b>{self.name}</b> · {self.addresses.length
          ? <>address <span className="path">{self.addresses[0]}{self.port !== 47800 && `:${self.port}`}</span>{self.addresses.length > 1 && <> · Other addresses: {self.addresses.slice(1).join(", ")}</>}</>
          : "no network address right now"}. Type this on the other computer to add it.</p>}
        <form className="row mt-2" onSubmit={(e) => { e.preventDefault(); void manual(); }}>
          <input type="text" aria-label="Host or IP address" placeholder="Host or IP address" value={host} onChange={(e) => setHost(e.target.value)} />
          <input type="text" inputMode="numeric" aria-label="Port" placeholder="Port (47800)" value={port} onChange={(e) => setPort(e.target.value)} />
          <button className="btn" disabled={busy}>Add</button>
        </form>
      </div>
      {!device ? <div className="empty">{searching ? "Looking for nearby computers…" : "No computers found yet."}</div> : (
        <div className="grid responsive-split">
          <div className="grid content-start gap-2">
            {devices.map((item) => <button key={item.deviceId} className={cx("dev", item.deviceId === device.deviceId && "sel")} onClick={() => { setSelected(item.deviceId); setForget(false); }}><span className="av">💻</span><span className="flex-1"><b>{item.name}</b><span className="small muted block">{item.os}</span></span><span className="chip mute">{item.state}</span></button>)}
          </div>
          <div className="card self-start">
            <h3>{device.name}</h3>
            <table><tbody><tr><td className="muted">System</td><td>{device.os}{device.osVersion && ` ${device.osVersion}`}</td></tr><tr><td className="muted">Address</td><td>{device.address ?? "Unavailable"}</td></tr><tr><td className="muted">Fingerprint</td><td className="path">{device.fingerprint}</td></tr><tr><td className="muted">Status</td><td>{device.state}</td></tr></tbody></table>
            <div className="row mt-2">
              {device.state === "trusted" ? <><button className="btn pri" onClick={() => { selectDevice(device.deviceId); go("send"); }}>Send files</button><button className="btn" onClick={() => setForget(true)}>Forget</button></> :
                device.state === "new" ? <button className="btn pri" disabled={busy} onClick={() => { void startPair(); }}>Pair with this device</button> :
                  <span className="small muted">{device.state === "pairing" ? "Pairing is in progress." : "This device is unavailable."}</span>}
            </div>
            {forget && <div className="banner warn mt-2"><div>Forget {device.name}? You will need to pair again.<div className="row mt-2"><button className="btn sm" onClick={() => setForget(false)}>Cancel</button><button className="btn sm dan" disabled={busy} onClick={() => { void forgetDevice(); }}>Forget device</button></div></div></div>}
          </div>
        </div>
      )}
    </>
  );
}
