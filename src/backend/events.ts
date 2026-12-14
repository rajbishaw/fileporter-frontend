import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { DeviceEvent } from "@bindings/DeviceEvent";
import type { DeviceLost } from "@bindings/DeviceLost";
import type { FolderChanged } from "@bindings/FolderChanged";
import type { OpCompleted } from "@bindings/OpCompleted";
import type { OpProgress } from "@bindings/OpProgress";
import type { PairIncoming } from "@bindings/PairIncoming";
import type { PairResult } from "@bindings/PairResult";
import type { RuleSuggested } from "@bindings/RuleSuggested";
import type { ScanCompleted } from "@bindings/ScanCompleted";
import type { ScanProgress } from "@bindings/ScanProgress";
import type { TransferConflict } from "@bindings/TransferConflict";
import type { TransferIncoming } from "@bindings/TransferIncoming";
import type { TransferProgress } from "@bindings/TransferProgress";
import type { TransferStateChanged } from "@bindings/TransferStateChanged";
import { isDesktop } from "./call.ts";

export interface EventPayloads {
  "scan://progress": ScanProgress;
  "scan://completed": ScanCompleted;
  "op://progress": OpProgress;
  "op://completed": OpCompleted;
  "transfer://state": TransferStateChanged;
  "transfer://progress": TransferProgress;
  "transfer://conflict": TransferConflict;
  "transfer://incoming": TransferIncoming;
  "pair://result": PairResult;
  "pair://incoming": PairIncoming;
  "device://found": DeviceEvent;
  "device://updated": DeviceEvent;
  "device://lost": DeviceLost;
  "folder://changed": FolderChanged;
  "rule://suggested": RuleSuggested;
}

export type BackendEvent = {
  [K in keyof EventPayloads]: { name: K; payload: EventPayloads[K] };
}[keyof EventPayloads];

type Handler = (event: BackendEvent) => void;
const names: (keyof EventPayloads)[] = [
  "scan://progress", "scan://completed", "op://progress", "op://completed",
  "transfer://state", "transfer://progress", "transfer://conflict", "transfer://incoming",
  "pair://result", "pair://incoming", "device://found", "device://updated", "device://lost", "folder://changed", "rule://suggested",
];
const handlers = new Map<string, Set<Handler>>();
const globals = new Set<Handler>();
const appWideHandlers = new Set<Handler>();
const appWideEarly: { event: BackendEvent; at: number }[] = [];
const early = new Map<string, { event: BackendEvent; at: number }[]>();
const ttl = 60_000;
let started: Promise<UnlistenFn> | undefined;

function route(event: BackendEvent) {
  const payload = event.payload;
  const id = "operationId" in payload ? payload.operationId
    : "transferId" in payload ? payload.transferId
    : "pairingId" in payload ? payload.pairingId : undefined;
  globals.forEach((handler) => handler(event));
  if (event.name === "pair://incoming" || event.name === "transfer://incoming" ||
      event.name === "transfer://conflict" || event.name === "transfer://state" || event.name === "transfer://progress" ||
      event.name === "device://found" || event.name === "device://updated" || event.name === "device://lost") {
    if (appWideHandlers.size) appWideHandlers.forEach((handler) => handler(event));
    else appWideEarly.push({ event, at: Date.now() });
  }
  if (!id) return;
  const tracked = handlers.get(id);
  if (tracked?.size) tracked.forEach((handler) => handler(event));
  else {
    const list = early.get(id) ?? [];
    list.push({ event, at: Date.now() });
    early.set(id, list);
  }
}

export function startEventRouter(): Promise<UnlistenFn> {
  if (started) return started;
  started = (async () => {
    if (!isDesktop()) return () => {};
    const subscriptions = await Promise.allSettled(names.map((name) =>
      listen<EventPayloads[typeof name]>(name, ({ payload }) => {
        route({ name, payload } as BackendEvent);
      }),
    ));
    const offs = subscriptions.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const failure = subscriptions.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") {
      offs.forEach((off) => off());
      started = undefined;
      throw failure.reason;
    }
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - ttl;
      for (const [id, list] of early) {
        const remaining = list.filter((item) => item.at >= cutoff);
        if (remaining.length) early.set(id, remaining);
        else early.delete(id);
      }
      while (appWideEarly.length && appWideEarly[0].at < cutoff) appWideEarly.shift();
    }, ttl);
    return () => {
      offs.forEach((off) => off());
      clearInterval(timer);
      handlers.clear();
      early.clear();
      globals.clear();
      appWideHandlers.clear();
      appWideEarly.length = 0;
      started = undefined;
    };
  })();
  return started;
}

export function track(id: string, handler: Handler): () => void {
  const list = handlers.get(id) ?? new Set<Handler>();
  list.add(handler);
  handlers.set(id, list);
  const buffered = early.get(id);
  early.delete(id);
  buffered?.filter((item) => item.at >= Date.now() - ttl).forEach(({ event }) => handler(event));
  return () => {
    list.delete(handler);
    if (!list.size && handlers.get(id) === list) handlers.delete(id);
  };
}

export function onBackendEvent(handler: Handler): () => void {
  globals.add(handler);
  return () => { globals.delete(handler); };
}

export function onAppWideEvent(handler: Handler): () => void {
  appWideHandlers.add(handler);
  const pending = appWideEarly.splice(0);
  for (const item of pending) {
    if (item.at >= Date.now() - ttl) handler(item.event);
  }
  return () => { appWideHandlers.delete(handler); };
}
