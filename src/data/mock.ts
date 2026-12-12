import type {
  Category,
  Device,
  FileItem,
  FileType,
  HistoryEntry,
  PageKey,
  Rule,
  SendItem,
  Transfer,
} from "../types";
import {
  AppWindow,
  ArrowLeftRight,
  ChartPie,
  Copy,
  FileSearch,
  FolderCog,
  FolderOpen,
  History,
  House,
  LayoutDashboard,
  Lightbulb,
  QrCode,
  Radar,
  ScanSearch,
  Send,
  Settings,
  Shapes,
  Share2,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export const ICON: Record<FileType | "folder", string> = {
  doc: "📄",
  img: "🖼️",
  vid: "🎞️",
  aud: "🎵",
  zip: "🗜️",
  code: "💻",
  other: "📦",
  folder: "📁",
};

export const CATS: Category[] = [
  { k: "doc", n: "Documents", ext: "pdf, docx, pptx, xlsx, txt", c: "#0f766e" },
  { k: "img", n: "Images", ext: "jpg, png, heic, svg", c: "#2563eb" },
  { k: "vid", n: "Videos", ext: "mp4, mov, mkv", c: "#9333ea" },
  { k: "aud", n: "Audio", ext: "mp3, wav, m4a", c: "#db2777" },
  { k: "zip", n: "Archives", ext: "zip, rar, 7z, dmg", c: "#ea580c" },
  { k: "code", n: "Code", ext: "js, py, json, sh", c: "#475569" },
  { k: "other", n: "Other", ext: "anything else", c: "#a3a3a3" },
];

export const catName = (k: FileType) => CATS.find((c) => c.k === k)!.n;

function f(id: number, name: string, t: FileType, size: number, mod: string, dir: string[], hash: string): FileItem {
  return { id, name, t, size, mod, dir, hash };
}

export const SEED: FileItem[] = [
  f(1, "Invoice_March_2026.pdf", "doc", 284e3, "2026-03-14", ["Downloads"], "a1f3"),
  f(2, "Invoice_March_2026 (1).pdf", "doc", 284e3, "2026-03-14", ["Downloads"], "a1f3"),
  f(3, "Q3 Board Deck.pptx", "doc", 8.4e6, "2026-09-30", ["Downloads", "Work"], "b77c"),
  f(4, "Q3 Board Deck - copy.pptx", "doc", 8.4e6, "2026-10-01", ["Desktop"], "b77c"),
  f(5, "IMG_4412.HEIC", "img", 3.1e6, "2026-11-02", ["Downloads", "Phone import"], "c09e"),
  f(6, "IMG_4412 copy.HEIC", "img", 3.1e6, "2026-11-02", ["Downloads"], "c09e"),
  f(7, "IMG_4413.HEIC", "img", 2.9e6, "2026-11-02", ["Downloads", "Phone import"], "c0aa"),
  f(8, "Screenshot 2026-12-01 at 10.22.png", "img", 640e3, "2026-12-01", ["Desktop"], "d211"),
  f(9, "Screenshot 2026-12-03 at 18.04.png", "img", 712e3, "2026-12-03", ["Desktop"], "d2f0"),
  f(10, "team-offsite.mp4", "vid", 412e6, "2026-08-21", ["Downloads"], "e001"),
  f(11, "standup-recording.mov", "vid", 96e6, "2026-12-05", ["Downloads"], "e002"),
  f(12, "podcast-ep12.mp3", "aud", 48e6, "2026-07-11", ["Downloads"], "f310"),
  f(13, "project-assets.zip", "zip", 122e6, "2026-10-18", ["Downloads"], "g001"),
  f(14, "project-assets (2).zip", "zip", 122e6, "2026-10-18", ["Downloads"], "g001"),
  f(15, "FilePorterSetup-0.9.dmg", "zip", 88e6, "2026-12-02", ["Downloads"], "g002"),
  f(16, "deploy.sh", "code", 4e3, "2026-11-28", ["Downloads", "scripts"], "h001"),
  f(17, "config.json", "code", 2e3, "2026-11-28", ["Downloads", "scripts"], "h002"),
  f(18, "Tax_Return_2025.pdf", "doc", 1.2e6, "2026-07-30", ["Downloads"], "a900"),
  f(19, "meeting-notes.txt", "doc", 9e3, "2026-12-10", ["Desktop"], "a901"),
  f(20, "unknown_file.bin", "other", 2.2e6, "2026-06-01", ["Downloads"], "z001"),
];

export const INITIAL_RULES: Rule[] = [
  { id: 1, name: "Invoices to Finance", on: true, cond: 'Name contains "invoice"', act: "Move to Documents › Finance", match: (f) => /invoice/i.test(f.name), dest: ["Documents", "Finance"] },
  { id: 2, name: "Screenshots to Pictures", on: true, cond: 'Name starts with "Screenshot"', act: "Move to Pictures › Screenshots", match: (f) => /^screenshot/i.test(f.name), dest: ["Pictures", "Screenshots"] },
  { id: 3, name: "Old installers", on: false, cond: "Extension is dmg / exe / msi", act: "Move to Downloads › Installers", match: (f) => /\.(dmg|exe|msi)$/i.test(f.name), dest: ["Downloads", "Installers"] },
];

export const INITIAL_HISTORY: HistoryEntry[] = [
  { id: "op-7f21", when: "Today, 11:42", kind: "Rule applied", title: "Screenshots to Pictures", n: 6, status: "completed", undo: true, detail: "6 files moved from Desktop to Pictures › Screenshots." },
  { id: "op-7e90", when: "Yesterday, 17:05", kind: "Duplicates", title: "Removed duplicate photos", n: 14, status: "partial", undo: true, detail: "12 moved to Trash. 2 skipped: file in use by another app." },
  { id: "op-7d11", when: "8 Dec, 09:30", kind: "Categorize", title: "Organized Downloads by type", n: 212, status: "completed", undo: false, detail: "Undo window closed: 34 files have since been changed by other apps. Undo is only offered when every file is still where FilePorter left it." },
  { id: "op-7c02", when: "6 Dec, 14:11", kind: "Rename", title: "Batch rename “IMG_” → “Trip_”", n: 40, status: "undone", undo: false, detail: "Undone on 6 Dec, 14:15. All 40 names restored." },
  { id: "op-7b55", when: "5 Dec, 10:00", kind: "Copy", title: "Copy Projects to external drive", n: 0, status: "failed", undo: false, detail: "Failed: destination drive was disconnected (E_DEST_UNAVAILABLE). Nothing was changed." },
];

export const INITIAL_DEVICES: Device[] = [
  { id: "d1", name: "Pavan's MacBook Pro", os: "macOS 15", ip: "192.168.1.24", state: "trusted", icon: "💻", last: "Seen now" },
  { id: "d2", name: "DESKTOP-OPS-02", os: "Windows 11", ip: "192.168.1.31", state: "trusted", icon: "🖥️", last: "Seen now" },
  { id: "d3", name: "Naman's ThinkPad", os: "Windows 11", ip: "192.168.1.40", state: "new", icon: "💻", last: "Discovered 1 min ago" },
  { id: "d4", name: "Studio iMac", os: "macOS 14", ip: "192.168.1.52", state: "new", icon: "🖥️", last: "Discovered just now" },
  { id: "d5", name: "Meeting-Room-PC", os: "Windows 10", ip: "—", state: "unavailable", icon: "🖥️", last: "Last seen 3 days ago" },
];

export const INITIAL_TRANSFERS: Transfer[] = [
  { id: "tx-1a2", dir: "sent", what: "Q3 Board Deck.pptx", size: 8.4e6, peer: "Pavan's MacBook Pro", when: "Today, 10:12", status: "completed", verified: true },
  { id: "tx-19f", dir: "received", what: "Design assets (folder, 48 files)", size: 310e6, peer: "DESKTOP-OPS-02", when: "Yesterday, 16:40", status: "completed", verified: true },
  { id: "tx-18c", dir: "sent", what: "team-offsite.mp4", size: 412e6, peer: "DESKTOP-OPS-02", when: "Yesterday, 12:03", status: "cancelled", verified: false },
  { id: "tx-17b", dir: "received", what: "logs.zip", size: 22e6, peer: "Pavan's MacBook Pro", when: "9 Dec, 18:22", status: "failed", verified: false, err: "Integrity check failed – file was re-requested" },
];

export const SEND_POOL: SendItem[] = [
  { n: "Q3 Board Deck.pptx", size: 8.4e6, t: "doc" },
  { n: "Design assets", size: 310e6, t: "folder", c: 48 },
  { n: "standup-recording.mov", size: 96e6, t: "vid" },
  { n: "meeting-notes.txt", size: 9e3, t: "doc" },
];

export interface NavGroup {
  g: string;
  icon: LucideIcon;
  future?: boolean;
  items: [PageKey, LucideIcon, string][];
}

export const NAV: NavGroup[] = [
  { g: "Start", icon: House, items: [["overview", LayoutDashboard, "Overview"]] },
  { g: "Organize", icon: FolderOpen, items: [["scan", ScanSearch, "Scan & Organize"], ["categories", Shapes, "Categories"], ["duplicates", Copy, "Duplicates"], ["rules", FolderCog, "Folder Rules"], ["history", History, "History & Undo"]] },
  { g: "Share", icon: Share2, items: [["devices", Radar, "Nearby Devices"], ["send", Send, "Send Files"], ["transfers", ArrowLeftRight, "Transfers & Inbox"]] },
  { g: "Insights", icon: Lightbulb, future: true, items: [["storage", ChartPie, "Storage Analytics"], ["ai", Sparkles, "AI Suggestions"], ["search", FileSearch, "Document Search"], ["qr", QrCode, "QR Pairing"]] },
  { g: "App", icon: AppWindow, items: [["settings", Settings, "Settings"]] },
];
