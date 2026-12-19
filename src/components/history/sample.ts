import type { HistoryEntry, Transfer } from "../../types";
import type { DetailItem } from "./DetailPanel";
import { fmtBytes, type EntryIcon, type HistoryEntryView } from "./feed";
import { inferFileKind } from "../../lib/categoryFiles";

/* Sample data for the browser prototype only. The desktop app never shows it. */

const DAY = 86_400_000;

const KIND_MAP: Record<string, { filter: HistoryEntryView["filter"]; icon: EntryIcon }> = {
  "rule applied": { filter: "organize", icon: "rule" },
  rule: { filter: "organize", icon: "rule" },
  categorize: { filter: "organize", icon: "organize" },
  organize: { filter: "organize", icon: "organize" },
  rename: { filter: "organize", icon: "organize" },
  copy: { filter: "organize", icon: "organize" },
  move: { filter: "organize", icon: "organize" },
  duplicates: { filter: "cleanup", icon: "duplicates" },
  "clean-up": { filter: "cleanup", icon: "cleanup" },
  "clean up": { filter: "cleanup", icon: "cleanup" },
  cleanup: { filter: "cleanup", icon: "cleanup" },
  scan: { filter: "scans", icon: "scan" },
};

export interface SampleOperation extends HistoryEntryView {
  /** Prototype-only: sample files and how many of them were skipped. */
  sample: { kind: string; count: number; skipped: number };
}

/** Turns an entry from the prototype's shared state into a History row. */
export function sampleOperation(h: HistoryEntry, at: number): SampleOperation {
  const kind = KIND_MAP[h.kind.toLowerCase()] ?? { filter: "other" as const, icon: "other" as const };
  const reason = !h.undo && h.status === "completed" ? h.detail.replace(/^Undo window closed:\s*/i, "") : undefined;
  const skipped = /(\d+) skipped/i.exec(h.detail);
  const detail = reason ? `${h.n.toLocaleString()} ${h.n === 1 ? "file" : "files"}` : h.detail.replace(/\.$/, "");
  return {
    key: `op:${h.id}`, source: "operation", id: h.id, filter: kind.filter, icon: kind.icon, title: h.title, detail, at,
    undoable: h.undo, undone: h.status === "undone", undoReason: reason, itemCount: h.n,
    status: h.undo ? undefined : h.status === "undone" ? { tone: "mut", icon: "undo", label: "Undone" }
      : h.status === "failed" ? { tone: "err", icon: "err", label: "Failed" }
      : h.status === "cancelled" ? { tone: "mut", icon: "x", label: "Cancelled" }
      : { tone: "mut", icon: "info", label: "Can’t undo" },
    sample: { kind: h.kind.toLowerCase(), count: h.n, skipped: skipped ? Number(skipped[1]) : 0 },
  };
}

export function sampleTransfer(t: Transfer, at: number): HistoryEntryView {
  const sent = t.dir === "sent";
  const folder = /(\d+) files/.exec(t.what);
  const count = folder ? Number(folder[1]) : t.what.split(",").length;
  const parts = [`${sent ? "To" : "From"} ${t.peer}`, `${count} ${count === 1 ? "file" : "files"}`, fmtBytes(t.size)];
  if (t.status === "completed" && t.verified) parts.push("Verified");
  if (t.status === "failed" && t.err) parts.push(t.err.replace(/\s+[–—-]\s+/g, ", ").replace(/\.$/, ""));
  return {
    key: `tx:${t.id}`, source: "transfer", id: t.id, filter: "transfers", icon: sent ? "sent" : "received", title: t.what,
    detail: parts.join(" · "), at, undoable: false, undone: false, itemCount: count, deviceId: t.peer,
    status: t.status === "completed" ? { tone: "ok", icon: "ok", label: "Completed" }
      : t.status === "failed" ? { tone: "err", icon: "err", label: "Failed" }
      : { tone: "mut", icon: "x", label: "Cancelled" },
    ...(sent && t.status !== "completed" ? { retryLabel: "Retry" } : {}),
  };
}

/** Extra rows so every kind of entry can be tried in the prototype. */
export function extraSamples(now: number): SampleOperation[] {
  const base = { source: "operation" as const, undone: false, undoable: false };
  return [
    { ...base, key: "op:sample-scan", id: "sample-scan", filter: "scans", icon: "scan", title: "Scanned Downloads", detail: "4,812 files checked · 9.6 GB", at: now - 26 * 60_000, itemCount: 0, status: { tone: "ok", icon: "ok", label: "Done" }, sample: { kind: "scan", count: 0, skipped: 0 } },
    { ...base, key: "op:sample-cache", id: "sample-cache", filter: "cleanup", icon: "cleanup", title: "Cleared 3.2 GB of app caches", detail: "182 files moved to the Trash, then emptied", at: now - 3 * DAY - 2 * 3_600_000, itemCount: 182, undoReason: "The Trash was emptied, so these files can’t be put back.", status: { tone: "mut", icon: "info", label: "Can’t undo" }, sample: { kind: "cleanup", count: 182, skipped: 0 } },
    { ...base, key: "op:sample-old", id: "sample-old", filter: "organize", icon: "organize", title: "Sorted Desktop into folders", detail: "58 files", at: now - 96 * DAY, itemCount: 58, undoReason: "This is older than 90 days, so its undo details were cleared.", status: { tone: "mut", icon: "info", label: "Can’t undo" }, sample: { kind: "categorize", count: 0, skipped: 0 } },
  ];
}

export function extraTransfers(now: number): HistoryEntryView[] {
  return [{
    key: "tx:sample-declined", source: "transfer", id: "sample-declined", filter: "transfers", icon: "sent", title: "Holiday-video.mp4",
    detail: "To Studio iMac · 1 file · 880.0 MB", at: now - 4 * DAY, undoable: false, undone: false, itemCount: 1, deviceId: "Studio iMac",
    status: { tone: "mut", icon: "x", label: "Declined" }, retryLabel: "Send again",
  }];
}

const NAMES: Record<string, string[]> = {
  "rule applied": ["Screenshot 2026-12-18 at 09.14.02.png", "Screenshot 2026-12-18 at 11.40.51.png", "Screenshot 2026-12-17 at 16.03.19.png", "Screenshot 2026-12-16 at 10.22.47.png", "Screenshot 2026-12-15 at 14.55.08.png", "Screenshot 2026-12-14 at 08.31.36.png"],
  duplicates: ["IMG_4021 (1).jpg", "IMG_4022 copy.jpg", "Beach panorama (2).jpg", "IMG_3980 copy.heic", "Family dinner (1).jpg", "IMG_4107 (1).jpg"],
  categorize: ["Invoice-2026-11.pdf", "Quarterly report.docx", "setup-installer.dmg", "holiday-playlist.mp3", "budget.xlsx", "brochure.pdf", "project-files.zip"],
  rename: ["Trip_0001.jpg", "Trip_0002.jpg", "Trip_0003.jpg", "Trip_0004.jpg", "Trip_0005.jpg"],
  cleanup: ["Cache.db", "thumbnails.cache", "update-log.txt", "temp-download.part", "crash-report.log"],
};
const ROUTES: Record<string, [string, string | undefined]> = {
  "rule applied": ["Desktop", "Pictures › Screenshots"],
  duplicates: ["Pictures › Holiday", undefined],
  categorize: ["Downloads", "Downloads › Sorted"],
  rename: ["Pictures › Trip", "Pictures › Trip"],
  cleanup: ["Library › Caches", undefined],
};

/** Files for an operation's detail view, `limit` at a time. */
export function sampleOperationItems(entry: SampleOperation, putBack: Set<string>, limit: number): DetailItem[] {
  const { kind, count, skipped } = entry.sample;
  const names = NAMES[kind] ?? NAMES.categorize;
  const [from, to] = ROUTES[kind] ?? ["Documents", "Documents › Sorted"];
  const total = Math.min(count, limit);
  return Array.from({ length: total }, (_, index) => {
    const base = names[index % names.length];
    const name = index < names.length ? base : base.replace(/(\.[^.]+)$/, ` ${Math.floor(index / names.length) + 1}$1`);
    const id = `${entry.id}-${index}`;
    const isSkipped = index >= count - skipped;
    const removed = kind === "duplicates" || kind === "cleanup";
    const done = entry.undone || putBack.has(id);
    return {
      id, name, kind: inferFileKind(name), path: to ? `${from} → ${to}` : from,
      status: done ? { tone: "mut", icon: "undo", label: "Put back" }
        : isSkipped ? { tone: "warn", icon: "warn", label: "Skipped: in use by another app" }
        : { tone: "mut", icon: "ok", label: removed ? "Moved to the Trash" : kind === "rename" ? "Renamed" : "Moved" },
      selectable: entry.undoable && !done && !isSkipped,
    } satisfies DetailItem;
  });
}

export function sampleTransferItems(entry: HistoryEntryView, limit: number): DetailItem[] {
  const folder = /^(.*?) \(folder, (\d+) files\)$/.exec(entry.title);
  if (!folder) return entry.title.split(",").map((name, index) => ({ id: `${entry.id}-${index}`, name: name.trim(), kind: inferFileKind(name.trim()) }));
  const pool = ["hero-banner.png", "logo-dark.svg", "icon-set.zip", "brand-guide.pdf", "photo-shoot-01.jpg", "photo-shoot-02.jpg", "mockup.fig", "readme.txt"];
  const count = Math.min(Number(folder[2]), limit);
  return Array.from({ length: count }, (_, index) => {
    const name = index < pool.length ? pool[index] : pool[index % pool.length].replace(/(\.[^.]+)$/, `-${index}$1`);
    return { id: `${entry.id}-${index}`, name, path: folder[1], kind: inferFileKind(name), size: fmtBytes(1.2e6 + ((index * 7919) % 9) * 0.8e6) };
  });
}
