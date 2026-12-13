import {
  AppWindow, ArrowLeftRight, Copy, FolderCog, FolderOpen, History, House, LayoutDashboard, Radar, ScanSearch, Send,
  Settings, Shapes, Share2, type LucideIcon,
} from "lucide-react";
import type { PageKey } from "../types";

export interface NavGroup {
  g: string;
  icon: LucideIcon;
  items: [PageKey, LucideIcon, string][];
}

export const NAV: NavGroup[] = [
  { g: "Start", icon: House, items: [["overview", LayoutDashboard, "Overview"]] },
  { g: "Organize", icon: FolderOpen, items: [["scan", ScanSearch, "Scan & Organize"], ["categories", Shapes, "Categories"], ["duplicates", Copy, "Duplicates"], ["rules", FolderCog, "Folder Rules"], ["history", History, "History & Undo"]] },
  { g: "Share", icon: Share2, items: [["devices", Radar, "Nearby Devices"], ["send", Send, "Send Files"], ["transfers", ArrowLeftRight, "Transfers & Inbox"]] },
  { g: "App", icon: AppWindow, items: [["settings", Settings, "Settings"]] },
];
