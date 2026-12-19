import { Info } from "lucide-react";
import { sampleAppColor, type SampleStartupItem } from "../../data/apps";
import type { Platform } from "../../types";
import { AppIcon } from "./parts";

interface Props {
  items: SampleStartupItem[];
  on: Record<string, boolean>;
  plat: Platform;
  onToggle: (item: SampleStartupItem) => void;
}

export const logIn = (plat: Platform) => (plat === "mac" ? "log in" : "sign in");

function whatText(item: SampleStartupItem, plat: Platform) {
  if (item.what === "services") return "Starts background services";
  if (item.what === "helper") return "Keeps a helper running";
  return `Opens when you ${logIn(plat)}`;
}

const IMPACT: Record<SampleStartupItem["impact"], string> = {
  Low: "Barely slows startup",
  Medium: "Slows startup a little",
  High: "Slows startup noticeably",
};

export function StartupList({ items, on, plat, onToggle }: Props) {
  if (!items.length) {
    return (
      <div className="apps-empty">
        <b>Nothing opens at {logIn(plat)}</b>
        <span>No apps are set to start by themselves.</span>
      </div>
    );
  }
  return (
    <>
      <p className="apps-note">
        <Info size={16} aria-hidden="true" />
        <span>These apps open by themselves when you {logIn(plat)}. Turning one off doesn’t uninstall it.</span>
      </p>
      <ul className="apps-list">
        {items.map((item) => {
          const enabled = !!on[item.id];
          return (
            <li key={item.id} className="apps-item">
              <div className="apps-row apps-startup-row">
                <AppIcon name={item.name} color={sampleAppColor(item.name)} />
                <span className="apps-row-text">
                  <b>{item.name}</b>
                  <span>{whatText(item, plat)} · {IMPACT[item.impact]} ({item.impact.toLowerCase()} impact)</span>
                </span>
                <span className="apps-startup-state" aria-hidden="true">{enabled ? "On" : "Off"}</span>
                <button type="button" role="switch" aria-checked={enabled} aria-label={`Open ${item.name} when you ${logIn(plat)}`}
                  className={enabled ? "toggle on" : "toggle"} onClick={() => onToggle(item)} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
