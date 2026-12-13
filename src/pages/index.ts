import type { PageKey } from "../types";

/** Title and one-line description shown above each screen. */
export const PAGES: Record<PageKey, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Organize files safely and share them with nearby computers. Every change is previewed first and can be undone." },
  scan: { title: "Scan & Organize", sub: "Choose a folder to scan. FilePorter reads metadata only and never changes files during a scan." },
  categories: { title: "Categories", sub: "Files grouped automatically by type. Organize a whole folder by category with one reviewed step." },
  duplicates: { title: "Duplicates", sub: "Exact duplicates are files with identical content (same checksum), even if their names differ." },
  rules: { title: "Folder Rules", sub: "Rules describe where files should go. Every rule is previewed before it changes anything." },
  history: { title: "History & Undo", sub: "Every change FilePorter makes is recorded here. Undo puts files back where they were." },
  devices: { title: "Nearby Devices", sub: "Computers running FilePorter on the same network. Pair once to send files securely." },
  send: { title: "Send Files", sub: "Send files or a whole folder to a paired computer nearby. Transfers are encrypted and verified." },
  transfers: { title: "Transfers & Inbox", sub: "Incoming requests, files arriving now and the history of everything sent or received." },
  settings: { title: "Settings", sub: "Preferences and folder access." },
};
