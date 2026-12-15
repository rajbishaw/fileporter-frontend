import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "@bindings/AppError";
import type { DeviceSelf } from "@bindings/DeviceSelf";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { hasCommand } from "../backend/features";
import { cx } from "../lib/cx";
import { useApp } from "../state/AppContext";
import { useSharing } from "../state/SharingContext";
import { DeviceIcon, DeviceStatus, osText } from "../components/ShareVisuals";
import type { Device } from "@bindings/Device";
import { Check, Copy, Info, Laptop, Link2, Monitor, Plus, Radar, RefreshCw, Send, Wifi } from "lucide-react";

const MIN_SEARCH_MS = 1800;

export function LiveDevices() {
  const { state, go } = useApp();
  const { devices, refreshDevices, addDevice, pair, selectDevice } = useSharing();
  const [highlight, setHighlight] = useState<string | null>(null);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgetId, setForgetId] = useState<string | null>(null);
  const [formError, setFormError] = useState<AppError | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [self, setSelf] = useState<DeviceSelf | null>(null);

  // Discovery starts almost instantly; keep "Searching…" up for a steady moment so the panel doesn't flicker,
  // and ignore repeat clicks while a search is already running.
  const searchingRef = useRef(false);
  const mounted = useRef(true);
  const runSearch = useCallback(async () => {
    if (searchingRef.current) return;
    searchingRef.current = true;
    setSearching(true);
    setError(null);
    const started = Date.now();
    try { await api.devicesDiscoverStart(); if (mounted.current) await refreshDevices(); }
    catch (e) { if (mounted.current) setError(toAppError(e)); }
    finally {
      window.setTimeout(() => {
        searchingRef.current = false;
        if (mounted.current) setSearching(false);
      }, Math.max(0, MIN_SEARCH_MS - (Date.now() - started)));
    }
  }, [refreshDevices]);
  const discover = runSearch;
  useEffect(() => {
    mounted.current = true;
    void runSearch();
    return () => {
      mounted.current = false;
      void api.devicesDiscoverStop().catch((e: unknown) => console.error("Could not stop discovery.", e));
    };
  }, [runSearch]);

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
      setFormError({ code: "E_INVALID_INPUT", message: "Enter a host and a port between 1 and 65535.", retryable: false });
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const added = await api.devicesAddManual({ host: clean, ...(parsedPort === undefined ? {} : { port: parsedPort }) });
      addDevice(added);
      setHighlight(added.deviceId);
      setHost("");
      setPort("");
    } catch (e) { setFormError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const startPair = async (device: Device) => {
    setBusy(true);
    setError(null);
    try { await pair(device); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };
  const forgetDevice = async (device: Device) => {
    setBusy(true);
    setError(null);
    try { await api.devicesForget({ deviceId: device.deviceId }); await refreshDevices(); setForgetId(null); }
    catch (e) { setError(toAppError(e)); }
    finally { setBusy(false); }
  };

  const copyAddress = async (address: string) => {
    try { await navigator.clipboard.writeText(address); setCopied(address); window.setTimeout(() => setCopied((value) => value === address ? null : value), 2000); }
    catch (e) { console.error("Could not copy the address.", e); }
  };

  const nearby = devices.filter((item) => item.state === "new" || item.state === "pairing");
  const paired = devices.filter((item) => item.state === "trusted" || item.state === "unavailable");
  const online = paired.filter((item) => item.state === "trusted").length;
  const selfAddress = self?.addresses[0] ? `${self.addresses[0]}${self.port !== 47800 ? `:${self.port}` : ""}` : null;
  const details = (item: Device) => <details className="nd-details">
    <summary>Details</summary>
    <dl>
      <div><dt>System</dt><dd>{osText(item.os, item.osVersion)}</dd></div>
      {item.address && <div><dt>Address</dt><dd className="path">{item.address}</dd></div>}
      {item.lastSeenAt && <div><dt>Last seen</dt><dd>{new Date(item.lastSeenAt).toLocaleString()}</dd></div>}
      <div><dt>Fingerprint</dt><dd className="path" title={item.fingerprint}>{item.fingerprint}</dd></div>
    </dl>
  </details>;

  return (
    <div className="nd-page">
      {error && <div className="op-banner err" role="alert"><div className="op-banner-body"><b>{error.code === "E_DISCOVERY_BLOCKED" ? "Can’t search the network" : "Couldn’t reach nearby computers"}</b><span>{error.code === "E_INTERNAL" ? "Something unexpected went wrong." : error.message}{error.code === "E_DISCOVERY_BLOCKED" && " You can still add a computer by address."}</span></div>
        {error.retryable && <button className="btn sm" onClick={() => { void discover(); }}>Try again</button>}</div>}
      {state.backend && !state.backend.capabilities.lanDiscovery && <div className="op-banner warn"><div className="op-banner-body"><span>Automatic discovery isn’t available on this computer. Add one by address.</span></div></div>}
      <div className="nd-top">
        <section className="nd-panel nd-discovery" aria-labelledby="nd-nearby-title">
          <header className="nd-head">
            <span className={cx("nd-radar-mini", searching && "on")} aria-hidden="true"><Radar size={16} /></span>
            <div className="nd-head-text">
              <h2 id="nd-nearby-title">Nearby computers</h2>
              <p>FilePorter finds computers running FilePorter on the same network.</p>
            </div>
            <span className={cx("nd-status", searching && "on")} role="status">{searching ? "Searching for devices…" : `${nearby.length} found`}</span>
            <button className="btn sm" disabled={searching} onClick={() => { void discover(); }}><RefreshCw size={12} aria-hidden="true" className={searching ? "nd-spin" : undefined} /> Search again</button>
          </header>
          {!nearby.length ? <div key={searching ? "searching" : "empty"} className="nd-empty">
            {searching ? <span className="nd-radar" aria-hidden="true"><i /><i /><i /><Wifi size={22} /></span>
              : <span className="nd-empty-art" aria-hidden="true"><Laptop size={26} strokeWidth={1.5} /><span className="nd-empty-link" /><Monitor size={26} strokeWidth={1.5} /></span>}
            <b>{searching ? "Searching for devices…" : "No devices found yet"}</b>
            <p>{searching ? "Looking for computers running FilePorter on this network." : "Make sure both computers are running FilePorter and connected to the same network."}</p>
            {!searching && <button className="btn sm pri" onClick={() => { void discover(); }}><RefreshCw size={12} aria-hidden="true" /> Search again</button>}
            {paired.length > 0 && !searching && <span className="nd-empty-note">Paired computers are listed below.</span>}
          </div> : <ul className="nd-grid">
            {nearby.map((item) => <li key={item.deviceId} className={cx("nd-card", item.deviceId === highlight && "is-new")}>
              <div className="nd-card-main">
                <DeviceIcon os={item.os} size={20} />
                <span className="nd-card-text"><b title={item.name}>{item.name}</b><span>{osText(item.os, item.osVersion)}</span></span>
                <DeviceStatus state={item.state} />
              </div>
              <div className="nd-card-foot">
                {details(item)}
                {item.state === "new" ? <button className="btn sm pri" disabled={busy} onClick={() => { void startPair(item); }}><Link2 size={12} aria-hidden="true" /> Pair</button>
                  : <span className="nd-hint">Compare the code on both computers.</span>}
              </div>
            </li>)}
          </ul>}
        </section>

        <div className="nd-side">
          <section className="nd-panel" aria-labelledby="nd-add-title">
            <header className="nd-head compact">
              <div className="nd-head-text"><h2 id="nd-add-title">Add a computer manually</h2></div>
              <span className="nd-tip" tabIndex={0} role="note" aria-label="Use this when the other computer doesn’t appear automatically, for example on networks that block discovery or across subnets. Enter the address shown under This computer on the other machine."
                data-tip="Use this when the other computer doesn’t appear automatically, for example on networks that block discovery or across subnets. Enter the address shown under This computer on the other machine."><Info size={13} aria-hidden="true" /></span>
            </header>
            <form className="nd-form" noValidate onSubmit={(e) => { e.preventDefault(); void manual(); }}>
              <label className="nd-field nd-field-host">IP address or host name
                <input type="text" placeholder="e.g. 192.168.1.24" value={host} aria-invalid={!!formError && (formError.code !== "E_INVALID_INPUT" || !host.trim())} aria-describedby={formError ? "nd-form-error" : undefined}
                  onChange={(e) => { setHost(e.target.value); setFormError(null); }} />
              </label>
              <label className="nd-field nd-field-port">Port
                <input type="text" inputMode="numeric" placeholder="47800" value={port} aria-invalid={formError?.code === "E_INVALID_INPUT" && !!host.trim()}
                  onChange={(e) => { setPort(e.target.value); setFormError(null); }} />
              </label>
              <button className="btn pri nd-add-btn" disabled={busy || !host.trim()}><Plus size={13} aria-hidden="true" /> Add device</button>
              {formError && <p id="nd-form-error" className="nd-form-error" role="alert">{formError.message}</p>}
              <p className="nd-form-hint">Leave the port empty to use the default (47800).</p>
            </form>
          </section>

          <section className="nd-panel" aria-labelledby="nd-self-title">
            <header className="nd-head compact"><div className="nd-head-text"><h2 id="nd-self-title">This computer</h2></div></header>
            {self ? <>
              <div className="nd-self">
                <DeviceIcon os={state.backend?.capabilities.os} online size={18} />
                <span className="nd-card-text"><b title={self.name}>{self.name}</b><span>{selfAddress ? <span className="path">{selfAddress}</span> : "No network address right now"}</span></span>
                {selfAddress && <button type="button" className="btn sm ghost" onClick={() => { void copyAddress(selfAddress); }} aria-label={`Copy address ${selfAddress}`}>
                  {copied === selfAddress ? <><Check size={12} aria-hidden="true" /> Copied</> : <><Copy size={12} aria-hidden="true" /> Copy</>}</button>}
              </div>
              <details className="nd-details nd-connection">
                <summary>Connection details</summary>
                <dl>
                  <div><dt>Port</dt><dd>{self.port}</dd></div>
                  {self.addresses.slice(0, 1).map((address) => <div key={address}><dt>Address</dt><dd className="path">{address}
                    <button type="button" className="nd-copy" onClick={() => { void copyAddress(address); }} aria-label={`Copy ${address}`}>{copied === address ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}</button></dd></div>)}
                </dl>
              </details>
            </> : <p className="nd-muted">{hasCommand(state.backend?.ping, "device_self") ? "Loading…" : "Not available in this version."}</p>}
          </section>
        </div>
      </div>

      <section className="nd-panel" aria-labelledby="nd-paired-title">
        <header className="nd-head">
          <div className="nd-head-text"><h2 id="nd-paired-title">Paired computers</h2><p>Computers you can send files to.</p></div>
          {paired.length > 0 && <span className="nd-status">{online} of {paired.length} online</span>}
        </header>
        {!paired.length ? <p className="nd-paired-empty">No paired computers yet. Pair one from Nearby computers to start sending files.</p> : <ul className="nd-grid">
          {paired.map((item) => <li key={item.deviceId} className={cx("nd-card", item.state === "trusted" && "online", item.deviceId === highlight && "is-new")}>
            <div className="nd-card-main">
              <DeviceIcon os={item.os} online={item.state === "trusted"} size={20} />
              <span className="nd-card-text"><b title={item.name}>{item.name}</b><span>{osText(item.os, item.osVersion)}{item.lastSeenAt && <> · {item.state === "trusted" ? "seen" : "last seen"} {ago(item.lastSeenAt)}</>}</span></span>
              <span className={cx("share-pill", item.state === "trusted" ? "ok" : "mute")}>{item.state === "trusted" ? "Online" : "Offline"}</span>
            </div>
            {forgetId === item.deviceId ? <div className="nd-confirm" role="alert"><span><b>Forget {item.name}?</b> You’ll need to pair again to send files.</span>
              <button className="btn sm" onClick={() => setForgetId(null)}>Cancel</button><button className="btn sm dan" disabled={busy} onClick={() => { void forgetDevice(item); }}>Forget</button></div>
              : <div className="nd-card-foot">
                {details(item)}
                <button className="btn sm ghost" onClick={() => setForgetId(item.deviceId)}>Forget</button>
                {item.state === "trusted" && <button className="btn sm pri" onClick={() => { selectDevice(item.deviceId); go("send"); }}><Send size={12} aria-hidden="true" /> Send files</button>}
              </div>}
          </li>)}
        </ul>}
      </section>
    </div>
  );
}

function ago(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
