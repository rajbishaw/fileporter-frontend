import type { AppError } from "@bindings/AppError";
import type { InterruptReason } from "@bindings/InterruptReason";
import type { TransferProgress } from "@bindings/TransferProgress";
import type { TransferState } from "@bindings/TransferState";
import { fmt } from "./format.ts";

export const ACTIVE_TRANSFER_STATES: readonly TransferState[] = [
  "queued", "connecting", "awaitingApproval", "transferring", "verifying", "interrupted", "resuming",
];
export const FINAL_TRANSFER_STATES: readonly TransferState[] = ["completed", "failed", "cancelled", "declined"];

export const INTERRUPT_LABELS: Record<InterruptReason, string> = {
  connectionLost: "Connection lost",
  networkLost: "Wi-Fi or network lost",
  peerQuit: "The other computer closed FilePorter",
  slept: "This computer slept",
  appClosed: "FilePorter was closed",
};

const STATE_LABELS: Record<TransferState, string> = {
  queued: "Queued",
  connecting: "Connecting",
  awaitingApproval: "Waiting for approval",
  transferring: "Transferring",
  verifying: "Verifying",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  declined: "Declined",
  interrupted: "Paused",
  resuming: "Reconnecting…",
};

export function transferStateLabel(state: TransferState, reason?: InterruptReason): string {
  return state === "interrupted" && reason ? `Paused · ${INTERRUPT_LABELS[reason]}` : STATE_LABELS[state];
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return "less than a minute";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `about ${hours} h ${rest} min` : `about ${hours} h`;
}

/** "48 MB/s · about 3 min left"; "Starting…" until the backend reports a speed. */
export function transferSpeed(progress: TransferProgress): string {
  if (!progress.bytesPerSecond) return "Starting…";
  const speed = `${fmt(progress.bytesPerSecond)}/s`;
  return progress.secondsLeft === undefined ? speed : `${speed} · ${formatDuration(progress.secondsLeft)} left`;
}

/** Resume can no longer continue from where it stopped; the user should send everything again. */
export function resumeNeedsRetry(error: AppError): boolean {
  return error.code === "E_NOT_FOUND" || error.code === "E_PROTOCOL_MISMATCH";
}

export function resumeErrorMessage(error: AppError): string {
  if (error.code === "E_NOT_FOUND") return "This transfer can't be resumed any more. Retry to send everything again.";
  if (error.code === "E_PROTOCOL_MISMATCH") return "The other computer runs an older FilePorter that can't resume. Retry to send everything again.";
  if (error.code === "E_PEER_DISCONNECTED") return "The other computer isn't reachable right now. Try again when it's back on the network.";
  return error.message;
}

export function kbpsToMegabytesPerSecond(kbps: number): number {
  return kbps / 8000;
}

export function megabytesPerSecondToKbps(megabytes: number): number {
  return Math.max(0, Math.round(megabytes * 8000));
}
