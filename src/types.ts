import type { ComponentType } from "react";

export type Platform = "mac" | "win";
export type PathMode = "friendly" | "short" | "full";
export type FileType = "doc" | "img" | "vid" | "aud" | "zip" | "code" | "other";

export type PageKey =
  | "overview"
  | "review"
  | "apps"
  | "scan"
  | "categories"
  | "duplicates"
  | "rules"
  | "history"
  | "devices"
  | "send"
  | "transfers"
  | "storage"
  | "ai"
  | "search"
  | "qr"
  | "settings";

export interface FileItem {
  id: number;
  name: string;
  t: FileType;
  size: number;
  mod: string;
  dir: string[];
  hash: string;
}

export interface Category {
  k: FileType;
  n: string;
  ext: string;
  c: string;
}

export type OpStatus = "completed" | "partial" | "undone" | "failed" | "cancelled";

export interface HistoryEntry {
  id: string;
  when: string;
  kind: string;
  title: string;
  n: number;
  status: OpStatus;
  undo: boolean;
  detail: string;
}

export interface Rule {
  id: number;
  name: string;
  on: boolean;
  cond: string;
  act: string;
  match: (f: FileItem) => boolean;
  dest: string[];
}

export type DeviceState = "trusted" | "new" | "unavailable" | "pairing" | "failed";

export interface Device {
  id: string;
  name: string;
  os: string;
  ip: string;
  state: DeviceState;
  icon: string;
  last: string;
}

export interface Transfer {
  id: string;
  dir: "sent" | "received";
  what: string;
  size: number;
  peer: string;
  when: string;
  status: OpStatus;
  verified?: boolean;
  err?: string;
}

export interface SendItem {
  n: string;
  size: number;
  t: FileType | "folder";
  c?: number;
}

export interface SendState {
  step: number;
  items: SendItem[];
  device: string | null;
  pct: number;
}

export interface Incoming {
  from: string;
  items: string[];
  size: number;
}

export type ScanState = "idle" | "scanning" | "results";
export type CollisionPolicy = "keep" | "skip" | "replace";

export interface PageSpec {
  purpose: string;
  avail: string[];
  flow: string[] | null;
  cmds: string[];
  states: string[];
}

export interface PageDef {
  title: string;
  sub: string;
  future?: boolean;
  /** The page renders its own h1, so the shell skips its title header. */
  ownHeading?: boolean;
  spec: PageSpec;
  /** Optional header slot, used for the "Preview state" switcher. */
  Head?: ComponentType;
  Body: ComponentType;
}
