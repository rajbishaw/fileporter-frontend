import type { Platform } from "../types";

/** Sample data for the Apps page in the browser prototype only. The desktop app never shows it. */

const GB = 1e9;

export interface SampleAppFile {
  /** Unique across all apps: `${appId}:${index}`. */
  key: string;
  kind: string;
  path: string;
  size: number;
  /** Safe to remove with the app (caches, preferences). False means "Review first" (settings, sign-in data). */
  ready: boolean;
}

export interface SampleApp {
  id: string;
  name: string;
  version: string;
  /** Size of the app itself. */
  size: number;
  /** Days since last opened. */
  usedDaysAgo: number;
  /** Days since installed. */
  installedDaysAgo: number;
  color: string;
  running: boolean;
  files: SampleAppFile[];
}

export interface SampleStartupItem {
  id: string;
  name: string;
  /** What it does when you log in. */
  what: "opens" | "services" | "helper";
  on: boolean;
  impact: "Low" | "Medium" | "High";
}

// name, version, size in GB, days since used, days since installed, tile colour, open now
const APP_SEED: [string, string, number, number, number, string, boolean?][] = [
  ["Xcode", "16.2", 38.2, 40, 900, "#5b8def"],
  ["Adobe Premiere Pro", "25.1", 8.6, 200, 700, "#9b6bd8"],
  ["Final Cut Pro", "11.0", 6.1, 150, 820, "#8f9aa8"],
  ["Adobe Photoshop", "26.3", 3.9, 310, 640, "#4f9fd1"],
  ["Microsoft Word", "16.9", 2.3, 12, 500, "#4b78c9"],
  ["Docker", "4.36", 2.8, 3, 430, "#4aa3df"],
  ["GarageBand", "10.4", 1.6, 400, 900, "#c98a52"],
  ["Google Chrome", "131.0", 1.1, 0, 880, "#d0695f"],
  ["Steam", "1.0", 0.9, 95, 360, "#6f8ba8"],
  ["Visual Studio Code", "1.96", 0.913, 2, 600, "#4b9be0"],
  ["Slack", "4.41", 0.62, 0, 540, "#b86bb0", true],
  ["Dropbox", "215.4", 0.5, 6, 780, "#4f86d9"],
  ["Figma", "124.3", 0.42, 1, 300, "#c4775e"],
  ["Spotify", "1.2", 0.41, 4, 820, "#5aa869"],
  ["Discord", "0.0.8", 0.38, 70, 410, "#7a84d6"],
  ["Zoom", "6.3", 0.35, 22, 500, "#4a8ee0"],
  ["Notion", "4.2", 0.31, 8, 260, "#8a8f96"],
  ["VLC", "3.0.21", 0.21, 260, 700, "#d49a45"],
];

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "");

function sampleFiles(plat: Platform, id: string, name: string, size: number): SampleAppFile[] {
  const slug = slugOf(name);
  const mac: [string, string, number, boolean][] = [
    ["Application", `/Applications/${name}.app`, size, true],
    ["Temporary cache", `~/Library/Caches/com.${slug}`, Math.round(size * 0.03) + 2e5, true],
    ["HTTP storage", `~/Library/HTTPStorages/com.${slug}`, 5e5, true],
    ["Saved window state", `~/Library/Saved Application State/com.${slug}.savedState`, 3e5, true],
    ["Preferences", `~/Library/Preferences/com.${slug}.plist`, 12e3, true],
    ["Settings and local data", `~/Library/Application Support/${name}`, Math.round(size * 0.09) + 2e6, false],
    ["Sign-in and license data", `~/Library/Group Containers/${slug}`, 4e5, false],
  ];
  const win: [string, string, number, boolean][] = [
    ["Application", `C:\\Program Files\\${name}`, size, true],
    ["Temporary cache", `%LOCALAPPDATA%\\${name}\\Cache`, Math.round(size * 0.03) + 2e5, true],
    ["HTTP storage", `%LOCALAPPDATA%\\${name}\\Network`, 5e5, true],
    ["Saved window state", `%LOCALAPPDATA%\\${name}\\Session`, 3e5, true],
    ["Preferences", `%APPDATA%\\${name}\\settings.json`, 12e3, true],
    ["Settings and local data", `%APPDATA%\\${name}`, Math.round(size * 0.09) + 2e6, false],
    ["Sign-in and license data", `%PROGRAMDATA%\\${name}\\License`, 4e5, false],
  ];
  return (plat === "win" ? win : mac).map(([kind, path, bytes, ready], i) => ({ key: `${id}:${i}`, kind, path, size: bytes, ready }));
}

export function sampleApps(plat: Platform): SampleApp[] {
  return APP_SEED.map(([name, version, gb, usedDaysAgo, installedDaysAgo, color, running]) => {
    const id = slugOf(name);
    const size = Math.round(gb * GB);
    return { id, name, version, size, usedDaysAgo, installedDaysAgo, color, running: !!running, files: sampleFiles(plat, id, name, size) };
  });
}

export const SAMPLE_STARTUP: SampleStartupItem[] = [
  { id: "dropbox", name: "Dropbox", what: "opens", on: true, impact: "Low" },
  { id: "spotify", name: "Spotify", what: "opens", on: true, impact: "Medium" },
  { id: "slack", name: "Slack", what: "opens", on: true, impact: "Medium" },
  { id: "docker", name: "Docker", what: "services", on: true, impact: "High" },
  { id: "zoom", name: "Zoom", what: "helper", on: false, impact: "Low" },
  { id: "discord", name: "Discord", what: "opens", on: false, impact: "Medium" },
];

/** Tile colour for an app name, for startup items that aren't in the installed list. */
export function sampleAppColor(name: string): string {
  const seed = APP_SEED.find(([n]) => n === name);
  return seed ? seed[5] : "#8a8f96";
}
