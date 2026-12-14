import { useEffect, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { DeviceSelf } from "@bindings/DeviceSelf";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import { DeviceIcon, DeviceStatus, osText } from "../components/ShareVisuals";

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

  const online = devices.filter((item) => item.state === "trusted").length;
  return (
    <div className="share-page">
      {error && <div className="op-banner err" role="alert"><div className="op-banner-body"><b>{error.code === "E_DISCOVERY_BLOCKED" ? "Can’t search the network" : "Couldn’t reach nearby computers"}</b><span>{error.code === "E_INTERNAL" ? "Something unexpected went wrong." : error.message}{error.code === "E_DISCOVERY_BLOCKED" && " You can still add a computer by address below."}</span></div>
        {error.retryable && <button className="btn sm" onClick={() => { void discover(); }}>Try again</button>}</div>}
      {state.backend && !state.backend.capabilities.lanDiscovery && <div className="op-banner warn"><div className="op-banner-body"><span>Automatic discovery isn’t available on this computer. Add one by address.</span></div></div>}
      <div className="share-toolbar">
        <span className={`share-scan${searching ? " on" : ""}`}><span className="share-scan-dot" aria-hidden="true" />{searching ? "Searching your network…" : `${devices.length} ${devices.length === 1 ? "computer" : "computers"} found · ${online} paired online`}</span>
        <span className="flex-1"></span>
        <button className="btn sm" disabled={searching} onClick={() => { void discover(); }}>Search again</button>
      </div>
      <div className="share-layout">
        <section className="share-panel" aria-label="Nearby computers">
          {!devices.length ? <div className="share-empty">
            <b>{searching ? "Looking for computers…" : "No computers found yet"}</b>
            <p>Open FilePorter on the other computer and keep both on the same network, or add it by address.</p>
          </div> : <ul className="dev-list">
            {devices.map((item) => <li key={item.deviceId}>
              <button className={cx("dev-row", item.deviceId === device?.deviceId && "sel")} aria-current={item.deviceId === device?.deviceId ? "true" : undefined}
                onClick={() => { setSelected(item.deviceId); setForget(false); }}>
                <DeviceIcon os={item.os} online={item.state === "trusted"} />
                <span className="dev-row-main"><b>{item.name}</b><span>{osText(item.os, item.osVersion)}</span></span>
                <DeviceStatus state={item.state} />
              </button>
            </li>)}
          </ul>}
          <form className="share-add" onSubmit={(e) => { e.preventDefault(); void manual(); }}>
            <b>Add by address</b>
            <div className="row">
              <input type="text" aria-label="Host or IP address" placeholder="192.168.1.24" value={host} onChange={(e) => setHost(e.target.value)} />
              <input type="text" inputMode="numeric" aria-label="Port" placeholder="47800" className="w-[80px]" value={port} onChange={(e) => setPort(e.target.value)} />
              <button className="btn sm" disabled={busy}>Add</button>
            </div>
            {self && <p className="small muted">This computer: <b>{self.name}</b> · {self.addresses.length
              ? <span className="path">{self.addresses[0]}{self.port !== 47800 && `:${self.port}`}</span> : "no network address right now"}
              {self.addresses.length > 1 && <> · also {self.addresses.slice(1).join(", ")}</>}</p>}
          </form>
        </section>
        {device && <section key={device.deviceId} className="share-panel share-detail suggestions-fade" aria-label={device.name}>
          <div className="share-detail-head">
            <DeviceIcon os={device.os} online={device.state === "trusted"} size={22} />
            <div><h3>{device.name}</h3><DeviceStatus state={device.state} /></div>
          </div>
          <dl className="set-facts">
            <dt>System</dt><dd>{osText(device.os, device.osVersion)}</dd>
            {device.address && <><dt>Address</dt><dd className="path">{device.address}</dd></>}
            {device.lastSeenAt && <><dt>Last seen</dt><dd>{new Date(device.lastSeenAt).toLocaleString()}</dd></>}
            <dt>Fingerprint</dt><dd className="path">{device.fingerprint}</dd>
          </dl>
          <div className="row mt-3">
            {device.state === "trusted" ? <><button className="btn pri" onClick={() => { selectDevice(device.deviceId); go("send"); }}>Send files</button><button className="btn" onClick={() => setForget(true)}>Forget</button></> :
              device.state === "new" ? <button className="btn pri" disabled={busy} onClick={() => { void startPair(); }}>Pair with this computer</button> :
                device.state === "unavailable" ? <><span className="small muted">Paired, but not reachable right now.</span><button className="btn sm" onClick={() => setForget(true)}>Forget</button></> :
                  <span className="small muted">Pairing is in progress. Compare the code on both computers.</span>}
          </div>
          {forget && <div className="op-banner warn mt-3"><div className="op-banner-body"><b>Forget {device.name}?</b><span>You’ll need to pair again to send files.</span></div>
            <button className="btn sm" onClick={() => setForget(false)}>Cancel</button><button className="btn sm dan" disabled={busy} onClick={() => { void forgetDevice(); }}>Forget</button></div>}
        </section>}
      </div>
    </div>
  );
}
