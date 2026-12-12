import type { Draft } from "immer";
import { SEED } from "../data/mock";
import { dupGroups, isDupSelected, sum } from "../lib/format";
import type { CollisionPolicy, DeviceState, FileItem, HistoryEntry, OpStatus } from "../types";
import { initialSend, useApp, type AppState } from "./AppContext";

// Mock timers stand in for backend progress events (scan://progress, op://progress, transfer://progress).
const timers: { scan?: number; send?: number; verify?: number; op?: number; opCancelled: boolean } = {
  opCancelled: false,
};

export interface ApplyOpArgs {
  kind: string;
  title: string;
  n: number;
  policy?: CollisionPolicy;
  partial?: string;
  after?: (s: Draft<AppState>, status: OpStatus) => void;
}

export function selectedDuplicates(files: FileItem[], sel: Record<number, boolean>) {
  return dupGroups(files).flatMap((g) => g.filter((x, i) => isDupSelected(sel, x.id, i)));
}

export function useActions() {
  const { state, update, go, openModal, closeModal, toast, announce } = useApp();

  /* ---------- Scan ---------- */
  const pickFolder = () => openModal({ type: "pickFolder" });

  const startScan = (folder?: string) => {
    update((s) => {
      s.scan.folder = folder || s.scan.folder || "Downloads";
      s.scan.state = "scanning";
      s.scan.pct = 0;
      delete s.states.scan;
    });
    clearInterval(timers.scan);
    let pct = 0;
    timers.scan = window.setInterval(() => {
      pct = Math.min(100, pct + 4 + Math.random() * 7);
      if (pct >= 100) {
        clearInterval(timers.scan);
        update((s) => {
          s.scan.pct = 100;
          s.scan.state = "results";
          s.files = SEED.map((x) => ({ ...x }));
        });
        announce("Scan complete. " + SEED.length + " files.");
      } else {
        update((s) => {
          s.scan.pct = pct;
        });
      }
    }, 180);
  };

  const cancelScan = () => {
    clearInterval(timers.scan);
    update((s) => {
      s.scan.state = "idle";
      s.states.scan = "cancelled";
    });
  };

  /* ---------- Operations (preview → apply → history/undo) ---------- */
  const undoOp = (id: string) => openModal({ type: "undo", id });

  const applyOp = (a: ApplyOpArgs) => {
    if (a.kind === "Duplicates" || a.kind === "Rule applied") {
      closeModal();
      toast("Sample preview only. No files were changed.");
      return;
    }
    if (a.policy === "replace") {
      openModal({ type: "confirmReplace", onConfirm: () => applyOp({ ...a, policy: undefined }) });
      return;
    }
    const id = "op-" + Math.random().toString(16).slice(2, 6);
    let p = 0;
    timers.opCancelled = false;
    update((s) => {
      s.op = { title: a.title, n: a.n, p: 0, done: null };
    });
    openModal({ type: "operation" });
    clearInterval(timers.op);
    timers.op = window.setInterval(() => {
      p += 12;
      const done = Math.min(a.n, Math.round((a.n * p) / 100));
      const cancelled = timers.opCancelled;
      if (!cancelled && p < 100) {
        update((s) => {
          s.op = { title: a.title, n: a.n, p, done };
        });
        return;
      }
      clearInterval(timers.op);
      closeModal();
      const status: OpStatus = cancelled ? "cancelled" : a.partial ? "partial" : "completed";
      const entry: HistoryEntry = {
        id,
        when: "Just now",
        kind: a.kind,
        title: a.title,
        n: cancelled ? done : a.n,
        status,
        undo: !cancelled || done > 0,
        detail: cancelled
          ? `Cancelled after ${done} of ${a.n}. Files already moved can be undone.`
          : a.partial || `${a.n} files changed.`,
      };
      update((s) => {
        s.op = null;
        s.history.unshift(entry);
        a.after?.(s, status);
      });
      if (cancelled) toast(`Cancelled. ${done} of ${a.n} files were already changed.`, "Undo those", () => undoOp(id), 8000);
      else toast(a.partial ? `⚠️ Done with issues: ${a.partial}` : `✅ ${a.title} – ${a.n} files.`, "Undo", () => undoOp(id), 8000);
    }, 220);
  };

  const cancelOp = () => {
    timers.opCancelled = true;
  };

  const doUndo = (id: string) => {
    update((s) => {
      const h = s.history.find((x) => x.id === id)!;
      h.status = "undone";
      h.undo = false;
      h.detail = "Undone just now. All files restored.";
      if (h.kind === "Duplicates" && s.removedDuplicates) {
        s.files.push(...s.removedDuplicates);
        s.removedDuplicates = null;
      }
    });
    toast("↩️ Undone. Files restored.");
  };

  /* ---------- Duplicates ---------- */
  const dupConfirm = (mode: "trash" | "folder") => {
    const allSelected = dupGroups(state.files).some((g) => g.every((x, i) => isDupSelected(state.dupSel, x.id, i)));
    openModal(allSelected ? { type: "keepOneCopy" } : { type: "duplicatesConfirm", mode });
  };

  const runDup = (mode: "trash" | "folder") => {
    const sel = selectedDuplicates(state.files, state.dupSel);
    const ids = new Set(sel.map((x) => x.id));
    applyOp({
      kind: "Duplicates",
      title: (mode === "trash" ? "Removed " : "Moved ") + sel.length + " duplicate files",
      n: sel.length,
      after: (s, st) => {
        if (st === "cancelled") return;
        s.removedDuplicates = sel;
        s.files = s.files.filter((x) => !ids.has(x.id));
        ids.forEach((id) => delete s.dupSel[id]);
      },
    });
  };

  const selectSuggestedDuplicates = (v: boolean) =>
    update((s) => {
      dupGroups(s.files).forEach((g) => g.forEach((x, i) => (s.dupSel[x.id] = v ? i > 0 : false)));
    });

  /* ---------- Rules ---------- */
  const rulePreview = (id: number) => {
    const r = state.rules.find((x) => x.id === id)!;
    const matches = (state.files.length ? state.files : SEED).filter(r.match);
    openModal(matches.length ? { type: "rulePreview", id } : { type: "ruleNoMatch", name: r.name });
  };

  /* ---------- Devices ---------- */
  const pair = (id: string) => {
    const code = String(100000 + Math.floor(Math.random() * 899999));
    update((s) => {
      s.devices.find((x) => x.id === id)!.state = "pairing";
    });
    openModal({ type: "pair", id, code });
  };

  const pairEnd = (id: string, st: DeviceState) => {
    const name = state.devices.find((x) => x.id === id)!.name;
    update((s) => {
      const d = s.devices.find((x) => x.id === id)!;
      d.state = st;
      if (st === "trusted") d.last = "Seen now";
    });
    closeModal();
    toast(st === "trusted" ? `✅ ${name} is now trusted. Transfers are end-to-end encrypted.` : `Pairing with ${name} didn’t complete.`);
  };

  /* ---------- Send ---------- */
  const resetSend = () => {
    clearInterval(timers.send);
    clearTimeout(timers.verify);
    update((s) => {
      s.send = initialSend();
      delete s.states.send;
    });
  };

  const startTransfer = () => {
    update((s) => {
      s.send.step = 4;
      s.send.pct = 0;
    });
    clearInterval(timers.send);
    let pct = 0;
    timers.send = window.setInterval(() => {
      pct = Math.min(100, pct + 5 + Math.random() * 6);
      if (pct < 100) {
        update((s) => {
          s.send.pct = pct;
        });
        return;
      }
      clearInterval(timers.send);
      update((s) => {
        s.send.pct = 100;
        s.send.step = 5;
      });
      timers.verify = window.setTimeout(() => {
        const txId = "tx-" + Math.random().toString(16).slice(2, 5);
        update((s) => {
          s.send.step = 6;
          s.transfers.unshift({
            id: txId,
            dir: "sent",
            what: s.send.items.map((x) => x.n).join(", "),
            size: sum(s.send.items),
            peer: s.devices.find((x) => x.id === s.send.device)!.name,
            when: "Just now",
            status: "completed",
            verified: true,
          });
        });
        announce("Transfer completed and verified");
      }, 1400);
    }, 200);
  };

  const confirmCancelTransfer = () => {
    clearInterval(timers.send);
    closeModal();
    update((s) => {
      s.transfers.unshift({
        id: "tx-c",
        dir: "sent",
        what: s.send.items.map((x) => x.n).join(", "),
        size: sum(s.send.items),
        peer: "—",
        when: "Just now",
        status: "cancelled",
      });
      s.states.send = "cancelled";
    });
  };

  return {
    go,
    pickFolder,
    startScan,
    cancelScan,
    applyOp,
    cancelOp,
    undoOp,
    doUndo,
    dupConfirm,
    runDup,
    selectSuggestedDuplicates,
    rulePreview,
    pair,
    pairEnd,
    resetSend,
    startTransfer,
    confirmCancelTransfer,
  };
}
