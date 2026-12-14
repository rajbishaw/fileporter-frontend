import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppError } from "@bindings/AppError";
import type { Device } from "@bindings/Device";
import type { InterruptReason } from "@bindings/InterruptReason";
import type { PairIncoming } from "@bindings/PairIncoming";
import type { PickedItems } from "@bindings/PickedItems";
import type { TransferConflict } from "@bindings/TransferConflict";
import type { TransferIncoming } from "@bindings/TransferIncoming";
import type { TransferProgress } from "@bindings/TransferProgress";
import type { TransferState } from "@bindings/TransferState";
import { api } from "../backend/api";
import { isDesktop, toAppError } from "../backend/call";
import { onAppWideEvent, track } from "../backend/events";
import { FINAL_TRANSFER_STATES } from "../lib/transfers";
import { useApp } from "./AppContext";

export interface Pairing {
  pairingId: string;
  deviceId: string;
  deviceName: string;
  code: string;
  expiresAt: string;
  incoming: boolean;
  approved: boolean;
}

export interface OutgoingTransfer {
  selection: PickedItems | null;
  deviceId: string | null;
  transferId: string | null;
  state: TransferState | null;
  progress: TransferProgress | null;
  error: AppError | null;
  reason: InterruptReason | null;
}

const emptySend = (): OutgoingTransfer => ({ selection: null, deviceId: null, transferId: null, state: null, progress: null, error: null, reason: null });
const terminal = (state: TransferState) => FINAL_TRANSFER_STATES.includes(state);

interface SharingValue {
  devices: Device[];
  refreshDevices: () => Promise<void>;
  addDevice: (device: Device) => void;
  pair: (device: Device) => Promise<void>;
  pairings: Pairing[];
  respondPair: (pairing: Pairing, accept: boolean) => Promise<void>;
  incoming: TransferIncoming[];
  conflicts: TransferConflict[];
  accept: (transferId: string, folderId?: string) => Promise<void>;
  decline: (transferId: string) => Promise<void>;
  resolve: (conflict: TransferConflict, choice: "keepBoth" | "replace" | "skip", applyToAll: boolean) => Promise<void>;
  transferVersion: number;
  transferProgress: Record<string, TransferProgress>;
  send: OutgoingTransfer;
  selectItems: (mode: "files" | "folder") => Promise<void>;
  selectDevice: (id: string) => void;
  startSend: () => Promise<void>;
  cancelSend: () => Promise<void>;
  retrySend: () => Promise<void>;
  resumeTransfer: (transferId: string) => Promise<void>;
  retryTransfer: (transferId: string, deviceId: string) => Promise<void>;
  resetSend: () => void;
}

const SharingContext = createContext<SharingValue | null>(null);

export function SharingProvider({ children }: { children: ReactNode }) {
  const { toast, go } = useApp();
  const [devices, setDevices] = useState<Device[]>([]);
  const [pairings, setPairings] = useState<Pairing[]>([]);
  const [incoming, setIncoming] = useState<TransferIncoming[]>([]);
  const [conflicts, setConflicts] = useState<TransferConflict[]>([]);
  const [transferVersion, setTransferVersion] = useState(0);
  const [transferProgress, setTransferProgress] = useState<Record<string, TransferProgress>>({});
  const [send, setSend] = useState<OutgoingTransfer>(emptySend);
  const deviceRevision = useRef(0);
  const pairStops = useRef(new Map<string, () => void>());
  const sendStop = useRef<(() => void) | null>(null);
  const applyAll = useRef(new Set<string>());

  const addDevice = useCallback((device: Device) => {
    deviceRevision.current++;
    setDevices((items) => [...items.filter((item) => item.deviceId !== device.deviceId), device]);
  }, []);

  const refreshDevices = useCallback(async () => {
    const revision = deviceRevision.current;
    const items = await api.devicesList();
    if (revision !== deviceRevision.current) return refreshDevices();
    setDevices(items);
  }, []);

  const followPair = useCallback((pairingId: string) => {
    if (pairStops.current.has(pairingId)) return;
    let stop = () => {};
    stop = track(pairingId, (event) => {
      if (event.name !== "pair://result") return;
      setPairings((items) => items.filter((item) => item.pairingId !== pairingId));
      const { outcome, error } = event.payload;
      toast(outcome === "approved" ? "Pairing approved on both computers." : error?.message ?? `Pairing ${outcome}.`);
      void refreshDevices().catch((e: unknown) => toast(toAppError(e).message));
      queueMicrotask(() => { stop(); pairStops.current.delete(pairingId); });
    });
    pairStops.current.set(pairingId, stop);
  }, [refreshDevices, toast]);

  useEffect(() => {
    if (!isDesktop()) return;
    const onIncomingPair = (payload: PairIncoming) => {
      setPairings((items) => items.some((item) => item.pairingId === payload.pairingId) ? items : [
        ...items,
        { pairingId: payload.pairingId, deviceId: payload.device.deviceId, deviceName: payload.device.name, code: payload.code, expiresAt: payload.expiresAt, incoming: true, approved: false },
      ]);
      followPair(payload.pairingId);
    };
    const off = onAppWideEvent((event) => {
      if (event.name === "device://found" || event.name === "device://updated") addDevice(event.payload.device);
      else if (event.name === "device://lost") {
        deviceRevision.current++;
        setDevices((items) => items.filter((item) => item.deviceId !== event.payload.deviceId));
      } else if (event.name === "pair://incoming") onIncomingPair(event.payload);
      else if (event.name === "transfer://incoming") {
        setIncoming((items) => items.some((item) => item.transferId === event.payload.transferId) ? items : [...items, event.payload]);
        toast(`Incoming transfer from ${event.payload.device.name}.`, "Open", () => go("transfers"), 10000);
      } else if (event.name === "transfer://conflict") {
        if (!applyAll.current.has(event.payload.transferId)) {
          setConflicts((items) => items.some((item) => item.transferId === event.payload.transferId && item.itemId === event.payload.itemId) ? items : [...items, event.payload]);
        }
      } else if (event.name === "transfer://progress") {
        setTransferProgress((items) => ({ ...items, [event.payload.transferId]: event.payload }));
      } else if (event.name === "transfer://state") {
        setTransferVersion((value) => value + 1);
        if (["transferring", "verifying", "completed", "failed", "cancelled", "declined"].includes(event.payload.state)) {
          setIncoming((items) => items.filter((item) => item.transferId !== event.payload.transferId));
        }
        if (terminal(event.payload.state)) {
          setConflicts((items) => items.filter((item) => item.transferId !== event.payload.transferId));
          setTransferProgress((items) => {
            const next = { ...items };
            delete next[event.payload.transferId];
            return next;
          });
          applyAll.current.delete(event.payload.transferId);
        }
      }
    });
    void refreshDevices().catch((e: unknown) => toast(toAppError(e).message));
    return () => { off(); };
  }, [addDevice, followPair, refreshDevices, toast, go]);

  const pair = async (device: Device) => {
    const started = await api.pairRequest({ deviceId: device.deviceId });
    setPairings((items) => [...items, { ...started, deviceName: device.name, incoming: false, approved: false }]);
    followPair(started.pairingId);
  };
  const respondPair = async (pairing: Pairing, accept: boolean) => {
    if (accept) {
      await api.pairRespond({ pairingId: pairing.pairingId, accept: true });
      setPairings((items) => items.map((item) => item.pairingId === pairing.pairingId ? { ...item, approved: true } : item));
    } else {
      if (pairing.incoming && !pairing.approved) await api.pairRespond({ pairingId: pairing.pairingId, accept: false });
      else await api.pairCancel({ pairingId: pairing.pairingId });
      setPairings((items) => items.filter((item) => item.pairingId !== pairing.pairingId));
    }
  };
  const accept = async (transferId: string, folderId?: string) => {
    await api.transferAccept({ transferId, ...(folderId ? { destFolderId: folderId } : {}) });
    setIncoming((items) => items.filter((item) => item.transferId !== transferId));
  };
  const decline = async (transferId: string) => {
    await api.transferDecline({ transferId });
    setIncoming((items) => items.filter((item) => item.transferId !== transferId));
  };
  const resolve = async (conflict: TransferConflict, choice: "keepBoth" | "replace" | "skip", all: boolean) => {
    await api.transferResolveConflict({ transferId: conflict.transferId, itemId: conflict.itemId, choice, applyToAll: all });
    if (all) applyAll.current.add(conflict.transferId);
    setConflicts((items) => items.filter((item) => item.transferId !== conflict.transferId || (!all && item.itemId !== conflict.itemId)));
  };
  const followSend = (transferId: string) => {
    sendStop.current?.();
    setSend((previous) => ({ ...previous, transferId, state: "queued", progress: null, error: null, reason: null }));
    let stop = () => {};
    stop = track(transferId, (event) => {
      if (event.name === "transfer://state") {
        setSend((previous) => previous.transferId === transferId ? { ...previous, state: event.payload.state, error: event.payload.error ?? null, reason: event.payload.reason ?? null } : previous);
        if (terminal(event.payload.state)) queueMicrotask(() => { stop(); if (sendStop.current === stop) sendStop.current = null; });
      } else if (event.name === "transfer://progress") {
        setSend((previous) => previous.transferId === transferId ? { ...previous, progress: event.payload } : previous);
      }
    });
    sendStop.current = stop;
  };
  const selectItems = async (mode: "files" | "folder") => {
    const selection = await api.transferPickItems({ mode });
    if (selection.selectionId) setSend((previous) => ({ ...emptySend(), deviceId: previous.deviceId, selection }));
  };
  const selectDevice = (id: string) => setSend((previous) => ({ ...previous, deviceId: id }));
  const startSend = async () => {
    if (!send.deviceId || !send.selection?.selectionId) return;
    const device = devices.find((item) => item.deviceId === send.deviceId);
    if (device?.state !== "trusted") throw { code: "E_NOT_PAIRED", message: "Choose a trusted device.", retryable: false } satisfies AppError;
    const started = await api.transferSend({ deviceId: send.deviceId, selectionId: send.selection.selectionId });
    followSend(started.transferId);
  };
  const cancelSend = async () => {
    if (send.transferId) await api.transferCancel({ transferId: send.transferId });
  };
  const retrySend = async () => {
    if (!send.transferId) return;
    const started = await api.transferRetry({ transferId: send.transferId });
    followSend(started.transferId);
  };
  const resumeTransfer = async (transferId: string) => {
    await api.transferResume({ transferId });
  };
  const retryTransfer = async (transferId: string, deviceId: string) => {
    if (send.transferId && send.state && !terminal(send.state)) {
      throw { code: "E_INVALID_INPUT", message: "Finish or cancel the current transfer before retrying another.", retryable: false } satisfies AppError;
    }
    const started = await api.transferRetry({ transferId });
    setSend({ ...emptySend(), deviceId });
    followSend(started.transferId);
  };
  const resetSend = () => {
    if (send.transferId && send.state && !terminal(send.state)) return;
    sendStop.current?.();
    sendStop.current = null;
    setSend(emptySend());
  };

  return <SharingContext.Provider value={{ devices, refreshDevices, addDevice, pair, pairings, respondPair, incoming, conflicts, accept, decline, resolve, transferVersion, transferProgress, send, selectItems, selectDevice, startSend, cancelSend, retrySend, resumeTransfer, retryTransfer, resetSend }}>{children}</SharingContext.Provider>;
}

export function useSharing() {
  const value = useContext(SharingContext);
  if (!value) throw new Error("useSharing must be used inside SharingProvider");
  return value;
}
