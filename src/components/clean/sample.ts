// Browser prototype data for Clean: built from the shared sample files (src/data/mock.ts) plus a few sample
// leftovers, shaped exactly like the live results. Never used in the desktop app.
import { useSyncExternalStore } from "react";
import { SEED } from "../../data/mock";
import { dupGroups } from "../../lib/format";
import { PROTOTYPE_FILE_KINDS, inferFileKind } from "../../lib/categoryFiles";
import type { Platform } from "../../types";
import { CATEGORY_BY_ID, displayFolder, preselection, type CleanCategoryId, type CleanData, type CleanItem } from "./model";

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

interface Extra { category: CleanCategoryId; name: string; dir: string; size: number; days: number; reason: string; folder?: number; preselect?: boolean }

function extras(plat: Platform): Extra[] {
  const mac = plat === "mac";
  return [
    { category: "temporary", name: "Unconfirmed 482913.crdownload", dir: "Downloads", size: 380e6, days: 150, reason: "Unfinished download, untouched for 5 months" },
    { category: "temporary", name: "render-cache.tmp", dir: "Movies/Exports", size: 1.24e9, days: 40, reason: "Temporary file left behind by a video app" },
    { category: "temporary", name: "~$Q3 Board Deck.pptx", dir: "Desktop", size: 162e3, days: 80, reason: "Lock file left behind by an office app" },
    { category: "developer", name: ".next", dir: "Projects/website", size: 620e6, days: 12, reason: "In website. Restore it with “npm run build”.", folder: 4_812, preselect: true },
    { category: "developer", name: "node_modules", dir: "Projects/website", size: 1.42e9, days: 12, reason: "In website. Restore it with “npm install”.", folder: 38_204, preselect: false },
    { category: "installer", name: mac ? "Zoom.pkg" : "ZoomInstaller.exe", dir: "Downloads", size: 140e6, days: 120, reason: "Installer file for an app" },
    { category: "installer", name: mac ? "GoogleChrome.dmg" : "ChromeSetup.exe", dir: "Downloads", size: 210e6, days: 95, reason: "Installer file for an app" },
    { category: "large", name: "Photos Library backup.zip", dir: "Documents/Backups", size: 21.3e9, days: 300, reason: "Larger than 500 MB" },
    { category: "large", name: "Wedding_Highlights_4K.mov", dir: "Movies", size: 12.4e9, days: 220, reason: "Larger than 500 MB" },
    { category: "large", name: "ubuntu-24.04-desktop-amd64.iso", dir: "Downloads", size: 6.1e9, days: 210, reason: "Larger than 500 MB" },
    { category: "old", name: "Thesis draft v3.docx", dir: "Documents/University", size: 2.1e6, days: 1_460, reason: "Not changed in 4 years" },
    { category: "old", name: "Scans 2021.pdf", dir: "Documents", size: 48e6, days: 1_200, reason: "Not changed in 3 years" },
  ];
}

const pathOf = (plat: Platform, dir: string, name: string) => plat === "mac"
  ? `/Users/you/${dir}/${name}`
  : `C:\\Users\\you\\${dir.replace(/\//g, "\\")}\\${name}`;

export function sampleData(plat: Platform, hidden: ReadonlySet<string>): CleanData {
  const items: CleanItem[] = [];
  // Identical copies among the shared sample files: the first of each set is kept.
  for (const group of dupGroups(SEED)) {
    const [keep, ...copies] = group;
    for (const file of copies) {
      const path = pathOf(plat, file.dir.join("/"), file.name);
      items.push({
        key: `sample:${file.id}`, category: "duplicates", scanId: "sample", target: { type: "file", fileId: String(file.id) },
        suggestionId: `sample-dup-${file.id}`, name: file.name, path, folder: displayFolder(path), sizeBytes: file.size,
        modifiedAt: new Date(`${file.mod}T12:00:00`).toISOString(),
        reason: `Identical copy of the one in ${displayFolder(pathOf(plat, keep.dir.join("/"), keep.name))}`,
        proof: true, preselect: true, fileKind: PROTOTYPE_FILE_KINDS[file.t],
      });
    }
  }
  const installer = SEED.find((file) => /\.(dmg|exe|msi|pkg)$/i.test(file.name));
  const list = [...extras(plat), ...(installer ? [{ category: "installer" as const, name: installer.name, dir: installer.dir.join("/"), size: installer.size, days: 17, reason: "Installer file for an app" }] : [])];
  list.forEach((extra, index) => {
    const path = pathOf(plat, extra.dir, extra.name);
    const def = CATEGORY_BY_ID[extra.category];
    items.push({
      key: `sample:x${index}`, category: extra.category, scanId: "sample",
      target: extra.folder ? { type: "folder", relPath: `${extra.dir}/${extra.name}` } : { type: "file", fileId: `x${index}` },
      ...(extra.folder ? {} : { suggestionId: `sample-x${index}` }),
      name: extra.name, path, folder: displayFolder(path), sizeBytes: extra.size, modifiedAt: daysAgo(extra.days), reason: extra.reason,
      proof: extra.category === "temporary" || extra.category === "developer", preselect: extra.preselect ?? def.preselect,
      fileKind: extra.folder ? "other" : inferFileKind(extra.name), ...(extra.folder ? { fileCount: extra.folder } : {}),
    });
  });
  const visible = items.filter((item) => !hidden.has(item.key));
  const categories = Object.values(CATEGORY_BY_ID).map((def) => ({
    ...def, items: visible.filter((item) => item.category === def.id).sort((a, b) => b.sizeBytes - a.sizeBytes), more: { count: 0, bytes: 0 },
  })).filter((category) => category.items.length);
  return {
    categories,
    totalBytes: visible.reduce((sum, item) => sum + item.sizeBytes, 0),
    itemCount: visible.length,
    scannedAt: sampleState.scannedAt,
    duplicatesUnchecked: [],
  };
}

/* Sample session state: items cleaned up or set aside, the selection, and when the sample scan last ran. */
interface SampleState { hidden: ReadonlySet<string>; selection: ReadonlySet<string> | null; scannedAt: string }
let sampleState: SampleState = { hidden: new Set(), selection: null, scannedAt: new Date(Date.now() - 2 * 3_600_000).toISOString() };
const listeners = new Set<() => void>();
const set = (patch: Partial<SampleState>) => { sampleState = { ...sampleState, ...patch }; listeners.forEach((listener) => listener()); };

export const useSampleState = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => sampleState);

export const sampleSelection = (data: CleanData) => sampleState.selection ?? preselection(data);
export const setSampleSelection = (selection: ReadonlySet<string>) => set({ selection });
export function hideSample(keys: ReadonlySet<string>) {
  const selection = sampleState.selection && new Set([...sampleState.selection].filter((key) => !keys.has(key)));
  set({ hidden: new Set([...sampleState.hidden, ...keys]), selection });
}
export const showSample = (keys: ReadonlySet<string>) => set({ hidden: new Set([...sampleState.hidden].filter((key) => !keys.has(key))) });
/** A finished sample scan brings every item back and resets the selection. */
export const resetSample = () => set({ hidden: new Set(), selection: null, scannedAt: new Date().toISOString() });
