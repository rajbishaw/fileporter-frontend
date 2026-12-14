import { ArrowRight, Laptop, Monitor, Server, type LucideIcon } from "lucide-react";
import type { DeviceState } from "@bindings/DeviceState";
import type { InterruptReason } from "@bindings/InterruptReason";
import type { Os } from "@bindings/Os";
import type { TransferState } from "@bindings/TransferState";
import { cx } from "../lib/cx";
import { transferStateLabel } from "../lib/transfers";

const OS_ICONS: Record<Os, LucideIcon> = { macos: Laptop, windows: Monitor, linux: Server };
export const OS_LABELS: Record<Os, string> = { macos: "macOS", windows: "Windows", linux: "Linux" };

/** "macOS 15"; avoids repeating the OS name when the version string already has it. */
export function osText(os: Os, version?: string): string {
  if (!version) return OS_LABELS[os];
  return /mac|windows|linux/i.test(version) ? version : `${OS_LABELS[os]} ${version}`;
}

export function DeviceIcon({ os, online = false, size = 18 }: { os?: Os; online?: boolean; size?: number }) {
  const Icon = os ? OS_ICONS[os] : Laptop;
  return <span className={cx("dev-icon", online && "online")}>
    <Icon size={size} strokeWidth={1.7} aria-hidden="true" />
    <span className="dev-dot" aria-hidden="true" />
  </span>;
}

const DEVICE_STATES: Record<DeviceState, { label: string; tone: string }> = {
  trusted: { label: "Paired · online", tone: "ok" },
  unavailable: { label: "Paired · offline", tone: "mute" },
  new: { label: "Not paired", tone: "info" },
  pairing: { label: "Pairing…", tone: "warn" },
};

export function DeviceStatus({ state }: { state: DeviceState }) {
  const status = DEVICE_STATES[state];
  return <span className={`share-pill ${status.tone}`}>{status.label}</span>;
}

const STATE_TONES: Record<TransferState, string> = {
  queued: "mute", connecting: "info", awaitingApproval: "info", transferring: "acc", verifying: "acc",
  interrupted: "warn", resuming: "info", completed: "ok", failed: "err", cancelled: "mute", declined: "mute",
};

export function TransferStatus({ state, reason }: { state: TransferState; reason?: InterruptReason }) {
  return <span className={`share-pill ${STATE_TONES[state]}`}>{transferStateLabel(state, reason)}</span>;
}

/** "This computer → Studio iMac", with a moving marker only while data flows. */
export function TransferRoute({ from, to, active }: { from: string; to: string; active: boolean }) {
  return <span className="share-route">
    <span className="share-route-end" title={from}>{from}</span>
    <span className={cx("share-route-line", active && "active")} aria-hidden="true"><i /><ArrowRight size={12} /></span>
    <span className="share-route-end" title={to}>{to}</span>
  </span>;
}

/** A real percentage when known; otherwise an indeterminate bar. Never invents progress. */
export function TransferBar({ done, total, tone = "acc", label }: { done?: number; total?: number; tone?: string; label: string }) {
  const percent = total ? Math.min(100, Math.round(((done ?? 0) / total) * 100)) : undefined;
  return <div className={cx("share-bar", tone, percent === undefined && "indeterminate")} role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <i style={percent === undefined ? undefined : { width: `${percent}%` }} />
  </div>;
}
